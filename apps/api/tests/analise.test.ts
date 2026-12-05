import { unzipSync, strFromU8 } from 'fflate';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { RELATORIOS } from '../src/modules/relatorios';
import { esquecerTentativas } from '../src/shared/cotacoes';
import { db } from '../src/shared/db';
import { contaComLavoura, convidar, respostasDeFora } from './apoio';

afterAll(() => db.$disconnect());
beforeEach(async () => {
  esquecerTentativas();
  await db.cotacao.deleteMany();
  respostasDeFora.resposta = async () => {
    throw new Error('sem rede');
  };
});

// Datas no fuso da propriedade: à noite, o dia em UTC já é o seguinte.
const noBrasil = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);
const hoje = () => noBrasil(new Date());
const diasAtras = (n: number) => noBrasil(new Date(Date.now() - n * 86_400_000));
const bcb = (data: string, valor: string) => ({ data: data.split('-').reverse().join('/'), valor });

async function cenario() {
  const c = await contaComLavoura();
  await c.nav.put(`/api/safras/${c.s.id}/talhoes/${c.t.id}`, { area: '30', variedade: '=HYPERLINK("x")', situacao: 'PRODUCAO', estimativaSacas: '1200' }).expect(200);
  const despesa = (extra: object = {}) =>
    c.nav.post(`/api/safras/${c.s.id}/despesas`, { descricao: 'Adubação', categoria: 'FERTILIZANTES', valor: '180000', data: '2026-10-01', ...extra }).expect(201);
  await despesa();
  await c.nav.post(`/api/safras/${c.s.id}/colheitas`, { talhaoId: c.t.id, data: '2026-11-01', quantidade: '1200', unidade: 'SACA_BENEFICIADA' }).expect(201);
  await c.nav.post(`/api/safras/${c.s.id}/colheita/concluir`).expect(204);
  const mercado = async () => (await c.nav.get(`/api/propriedades/${c.p.id}/mercado?dias=30`).expect(200)).body;
  return { ...c, despesa, mercado };
}

describe('cotações', () => {
  it('guarda o dólar do Banco Central com fonte e data e não consulta de novo em seguida', async () => {
    let consultas = 0;
    respostasDeFora.resposta = async (url) => {
      consultas++;
      expect(url).toContain('api.bcb.gov.br');
      return [bcb(diasAtras(1), '5.50'), bcb(hoje(), '5.61')];
    };
    const c = await cenario();
    const r = await c.mercado();
    await c.mercado();
    expect(consultas).toBe(1);
    expect(r.dolar).toMatchObject({ variacao: '0.11', variacaoPercentual: '2', desatualizada: false });
    expect(r.dolar.atual.fonte).toContain('Banco Central');
    expect(r.dolar.atual.data).toBe(hoje());
    expect(r.cafe.atual).toBeNull();
  });

  it('o botão traz o dólar do momento, sem repetir a consulta a cada clique', async () => {
    const consultas = { agora: 0, ptax: 0 };
    const instante = Date.now();
    let preco = '5.7039';
    respostasDeFora.resposta = async (url) => {
      if (url.includes('awesomeapi')) {
        consultas.agora++;
        return { USDBRL: { bid: '5.7034', ask: preco, timestamp: String(Math.floor(instante / 1000)) } };
      }
      consultas.ptax++;
      return [bcb(diasAtras(1), '5.50')];
    };
    const c = await cenario();
    const atualizar = async () => (await c.nav.post(`/api/propriedades/${c.p.id}/mercado/atualizar-dolar`).expect(200)).body;
    // Abrir a tela não consulta o valor do momento: só o botão.
    expect((await c.mercado()).dolarAgora).toBeNull();
    expect(consultas.agora).toBe(0);

    expect(await atualizar()).toMatchObject({ aviso: null, agora: { valor: '5.7039', data: noBrasil(new Date(instante)) } });
    preco = '5.7100';
    expect((await atualizar()).agora.valor).toBe('5.7039');
    expect(consultas.agora).toBe(1);

    esquecerTentativas();
    expect((await atualizar()).agora.valor).toBe('5.71');
    const r = await c.mercado();
    expect(r.dolarAgora.valor).toBe('5.71');
    // A PTAX e o histórico não se misturam com o valor do momento.
    expect(r.dolar.atual.valor).toBe('5.5');
    expect(r.dolar.historico).toHaveLength(1);

    for (const ruim of [{}, { USDBRL: { ask: '0', timestamp: '1' } }, { USDBRL: { ask: 'abc', timestamp: 'x' } }]) {
      esquecerTentativas();
      respostasDeFora.resposta = async () => ruim;
      const falha = await atualizar();
      expect(falha.aviso).toContain('Não foi possível consultar');
      expect(falha.agora.valor).toBe('5.71');
    }
    // Quem não participa da propriedade não dispara consultas.
    const outro = await cenario();
    await outro.nav.post(`/api/propriedades/${c.p.id}/mercado/atualizar-dolar`).expect(404);
  });

  it('se a fonte falha, mostra o último valor marcado como velho; nunca inventa', async () => {
    const c = await cenario();
    await db.cotacao.create({ data: { escopo: 'global', ativo: 'DOLAR', data: new Date(diasAtras(20)), valor: 5, fonte: 'BCB', obtidaEm: new Date(0) } });
    const r = await c.mercado();
    expect(r.avisos).toHaveLength(1);
    expect(r.dolar).toMatchObject({ desatualizada: true, atual: { valor: '5' } });
    expect(r.cafe.atual).toBeNull();
  });

  it('lançamento manual é identificado, fica só na própria propriedade e converte o futuro', async () => {
    const a = await cenario();
    const b = await cenario();
    const url = `/api/propriedades/${a.p.id}/cotacoes`;
    await a.nav.post(url, { ativo: 'CAFE_FISICO', data: hoje(), valor: '2000', fonte: 'Cooperativa' }).expect(201);
    await a.nav.post(url, { ativo: 'CAFE_FUTURO', data: hoje(), valor: '300', fonte: 'Corretora' }).expect(201);
    await a.nav.post(url, { ativo: 'DOLAR', data: hoje(), valor: '5', fonte: 'Banco' }).expect(201);
    await a.nav.post(url, { ativo: 'CAFE_FISICO', data: '2999-01-01', valor: '1', fonte: 'x' }).expect(400);
    const r = await a.mercado();
    expect(r.cafe.atual).toMatchObject({ valor: '2000', fonte: 'Cooperativa', manual: true });
    expect(r.futuroEmReais).toBe('1984.16');
    expect((await b.mercado()).cafe.atual).toBeNull();
    await b.nav.delete(`/api/cotacoes/${r.cafe.atual.id}`).expect(404);
  });
});

describe('simuladores e eficiência', () => {
  it('simula a venda com o custo real e a próxima safra com três cenários', async () => {
    const c = await cenario();
    const venda = (await c.nav.post(`/api/safras/${c.s.id}/simular-venda`, { precos: ['1000'] }).expect(200)).body;
    expect(venda).toMatchObject({ base: 'REAL', custo: '180000', sacas: '1200' });
    expect(venda.cenarios[0]).toMatchObject({ lucro: '1020000', lucroPorSaca: '850' });
    const base = (await c.nav.get(`/api/propriedades/${c.p.id}/simulador`).expect(200)).body;
    expect(base).toMatchObject({ area: '30', custoPorHectare: '6000' });
    const safra = (await c.nav.post(`/api/propriedades/${c.p.id}/simular`, { area: '30', producao: '1200', custoPorHectare: '6000', preco: '1000' }).expect(200)).body;
    expect(safra.cenarios).toHaveLength(3);
  });

  it('compara previsto com realizado', async () => {
    const c = await cenario();
    await c.nav.post(`/api/safras/${c.s.id}/colheita/reabrir`).expect(204);
    await c.despesa({ tipo: 'PREVISTO', valor: '100000' });
    const r = (await c.nav.get(`/api/safras/${c.s.id}/eficiencia`).expect(200)).body;
    expect(r.previstoRealizado[0]).toMatchObject({ categoria: 'FERTILIZANTES', diferenca: '80000' });
    expect(r.talhoes[0].valor).toBe('6000');
  });
});

describe('relatórios', () => {
  it('os 14 relatórios saem em tela, PDF e Excel', async () => {
    const c = await cenario();
    const lista = (await c.nav.get(`/api/propriedades/${c.p.id}/relatorios`).expect(200)).body;
    expect(lista).toHaveLength(14);
    expect(Object.keys(RELATORIOS)).toHaveLength(14);
    for (const { id } of lista) {
      const url = `/api/propriedades/${c.p.id}/relatorios/${id}`;
      const json = (await c.nav.get(url).expect(200)).body;
      expect(json.colunas.length, id).toBeGreaterThan(2);
      expect(json.metodologia, id).toBeTruthy();
      expect(json.geradoEm, id).toBeTruthy();
      const binario = (formato: string) =>
        c.nav.get(`${url}?formato=${formato}`).buffer(true).parse((res, fim) => {
          const partes: Buffer[] = [];
          res.on('data', (p: Buffer) => partes.push(p));
          res.on('end', () => fim(null, Buffer.concat(partes)));
        }).expect(200);
      expect((await binario('pdf')).body.subarray(0, 5).toString(), id).toBe('%PDF-');
      expect((await binario('xlsx')).body.subarray(0, 2).toString(), id).toBe('PK');
    }
  });

  it('informa os filtros aplicados, bate com a tela e não cria fórmulas no Excel', async () => {
    const c = await cenario();
    const base = `/api/propriedades/${c.p.id}/relatorios`;
    const custo = (await c.nav.get(`${base}/custo_saca?safraId=${c.s.id}&categoria=ENERGIA`).expect(200)).body;
    expect(custo.filtros).toEqual(['Safra: 2026/27']);
    expect(custo.linhas[0]).toMatchObject({ ct: '180000', real: '150' });
    const resposta = await c.nav.get(`${base}/talhoes?formato=xlsx`).buffer(true).parse((res, fim) => {
      const partes: Buffer[] = [];
      res.on('data', (p: Buffer) => partes.push(p));
      res.on('end', () => fim(null, Buffer.concat(partes)));
    });
    const planilha = unzipSync(new Uint8Array(resposta.body));
    expect(strFromU8(planilha['xl/sharedStrings.xml']!)).toContain('=HYPERLINK');
    expect(strFromU8(planilha['xl/worksheets/sheet1.xml']!)).not.toContain('<f>');
  });

  it('respeita as permissões e não aceita filtro de outra conta', async () => {
    const c = await cenario();
    const outro = await cenario();
    const base = `/api/propriedades/${c.p.id}/relatorios`;
    const gerente = await convidar(c, 'GERENTE');
    expect((await gerente.nav.get(base)).body.map((r: { id: string }) => r.id)).not.toContain('custo_saca');
    await gerente.nav.get(`${base}/custo_saca`).expect(403);
    const horas = (await gerente.nav.get(`${base}/horas`).expect(200)).body;
    expect(horas.colunas.map((x: { chave: string }) => x.chave)).not.toContain('valor');
    await (await convidar(c, 'OPERADOR')).nav.get(`${base}/producao`).expect(403);
    await outro.nav.get(`${base}/producao`).expect(404);
    await c.nav.get(`${base}/producao?safraId=${outro.s.id}`).expect(404);
  });
});

describe('notificações', () => {
  it('avisa o que importa a cada perfil e lembra o que já foi lido', async () => {
    const c = await cenario();
    await c.despesa({ valor: '50', vencimento: '2020-01-01' });
    const operador = await convidar(c, 'OPERADOR');
    const usuario = await db.usuario.findUniqueOrThrow({ where: { email: operador.email } });
    const f = (await c.nav.post(`/api/propriedades/${c.p.id}/funcionarios`, { nome: 'João', funcao: 'T', contratacao: 'HORISTA', usuarioId: usuario.id })).body;
    await c.nav.post(`/api/safras/${c.s.id}/colheita/reabrir`).expect(204);
    await c.nav.post(`/api/safras/${c.s.id}/atividades`, { nome: 'Pulverizar', tipo: 'PULVERIZACAO', data: '2020-01-01', responsavelId: f.id }).expect(201);

    const dono = (await c.nav.get('/api/notificacoes').expect(200)).body;
    const titulos = dono.map((a: { titulo: string }) => a.titulo);
    expect(titulos).toContain('Atrasada: Pulverizar');
    expect(titulos).toContain('Conta vencida: Adubação');
    const doOperador = (await operador.nav.get('/api/notificacoes')).body;
    expect(doOperador.map((a: { titulo: string }) => a.titulo)).toEqual(['Atrasada: Pulverizar']);
    expect(doOperador[0].link).toContain('/minhas');

    await c.nav.post('/api/notificacoes/lidas', { chaves: dono.map((a: { chave: string }) => a.chave) }).expect(204);
    expect((await c.nav.get('/api/notificacoes')).body.every((a: { lida: boolean }) => a.lida)).toBe(true);
  });
});
