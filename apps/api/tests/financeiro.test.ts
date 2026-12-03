import { afterAll, describe, expect, it } from 'vitest';
import { db } from '../src/shared/db';
import { contaComLavoura, convidar, novaConta, propriedade, safra, talhao } from './apoio';

afterAll(() => db.$disconnect());

const despesa = { descricao: 'Adubo', categoria: 'FERTILIZANTES', valor: '180000', data: '2026-10-01' };
const venda = { data: '2027-09-01', comprador: 'Cooperativa', sacas: '100', precoSaca: '1000' };

/** Cenário da especificação: 30 ha em produção e 1.200 sacas estimadas. */
async function cenario() {
  const c = await contaComLavoura();
  await c.nav
    .put(`/api/safras/${c.s.id}/talhoes/${c.t.id}`, {
      area: '30', variedade: 'Mundo Novo', situacao: 'PRODUCAO', estimativaSacas: '1200',
    })
    .expect(200);
  const colher = (quantidade = '1200') =>
    c.nav.post(`/api/safras/${c.s.id}/colheitas`, {
      talhaoId: c.t.id, data: '2027-07-01', quantidade, unidade: 'SACA_BENEFICIADA',
    });
  const lancar = (extra: object = {}) => c.nav.post(`/api/safras/${c.s.id}/despesas`, { ...despesa, ...extra });
  const indicadores = async (consulta = '') =>
    (await c.nav.get(`/api/safras/${c.s.id}/indicadores${consulta}`).expect(200)).body;
  return { ...c, colher, lancar, indicadores };
}

describe('custo por saca', () => {
  it('reproduz o caso da especificação e só vira definitivo com a safra encerrada', async () => {
    const c = await cenario();
    await c.lancar().expect(201);
    await c.colher().expect(201);
    let r = await c.indicadores();
    expect(r).toMatchObject({ custoPorHa: '6000', custoPorSaca: '150', produtividade: '40', base: 'ESTIMADO', custoDefinitivo: false });

    await c.nav.post(`/api/safras/${c.s.id}/colheita/concluir`).expect(204);
    r = await c.indicadores('?preco=1000');
    expect(r).toMatchObject({ base: 'REAL', resultadoPorSaca: '850', margem: '85', custoDefinitivo: false });

    await c.nav.post(`/api/safras/${c.s.id}/encerrar`).expect(204);
    expect((await c.indicadores()).custoDefinitivo).toBe(true);
  });

  it('despesa prevista nunca é somada à realizada; pagar não cria outro gasto', async () => {
    const c = await cenario();
    const { id } = (await c.lancar({ valor: '1000' }).expect(201)).body;
    await c.lancar({ valor: '5000', tipo: 'PREVISTO' }).expect(201);
    await c.nav.post(`/api/despesas/${id}/pagar`, { data: '2026-10-05' }).expect(204);
    await c.nav.post(`/api/despesas/${id}/pagar`, { data: '2026-10-06' }).expect(409);
    expect(await c.indicadores()).toMatchObject({ custoRealizado: '1000', custoPrevisto: '5000' });
  });

  it('cancela sem apagar e registra o valor anterior', async () => {
    const c = await cenario();
    const { id } = (await c.lancar().expect(201)).body;
    await c.nav.put(`/api/despesas/${id}`, { ...despesa, valor: '90000' }).expect(200);
    await c.nav.delete(`/api/despesas/${id}`).expect(204);
    expect((await c.indicadores()).custoRealizado).toBeNull();
    expect(await db.despesa.findUnique({ where: { id } })).not.toBeNull();
    const [cancelar, editar] = (await c.nav.get(`/api/propriedades/${c.p.id}/historico`)).body.itens;
    expect(cancelar.acao).toBe('cancelar');
    expect(editar).toMatchObject({ entidade: 'despesa', antes: { valor: '180000' }, depois: { valor: '90000' } });
  });

  it('rateia por área e por percentual, e recusa percentuais que não somam 100', async () => {
    const c = await cenario();
    const outro = (await c.nav.post(`/api/propriedades/${c.p.id}/talhoes`, { ...talhao, codigo: 'T02' }).expect(201)).body;
    await c.nav.put(`/api/safras/${c.s.id}/talhoes/${outro.id}`, { area: '10', variedade: 'Arara', situacao: 'PRODUCAO' }).expect(200);
    const rateio = [{ talhaoId: c.t.id, percentual: '70' }, { talhaoId: outro.id, percentual: '20' }];
    await c.lancar({ criterio: 'MANUAL', rateio }).expect(400);
    await c.lancar({ valor: '400' }).expect(201);
    await c.lancar({ valor: '1000', criterio: 'MANUAL', rateio: [rateio[0], { talhaoId: outro.id, percentual: '30' }] }).expect(201);
    const porTalhao = (await c.indicadores()).porTalhao;
    expect(porTalhao.map((t: { custo: string }) => t.custo)).toEqual(['1000', '400']);
    await c.nav.delete(`/api/safras/${c.s.id}/talhoes/${outro.id}`).expect(409);
  });

  it('converte litros em sacas e guarda os dois valores', async () => {
    const c = await cenario();
    const base = { talhaoId: c.t.id, data: '2027-07-01', quantidade: '4800', unidade: 'LITRO' };
    await c.nav.post(`/api/safras/${c.s.id}/colheitas`, base).expect(400);
    const r = await c.nav.post(`/api/safras/${c.s.id}/colheitas`, { ...base, rendimento: '480' }).expect(201);
    expect(r.body).toMatchObject({ quantidade: '4800', rendimento: '480', sacas: '10' });
  });

  it('soma às safras seguintes a parcela da lavoura em formação', async () => {
    const c = await cenario();
    await c.nav.put(`/api/propriedades/${c.p.id}`, { ...propriedade, amortizacaoAnos: 4 }).expect(200);
    const novo = (await c.nav.post(`/api/propriedades/${c.p.id}/talhoes`, { ...talhao, codigo: 'T09' }).expect(201)).body;
    await c.nav.put(`/api/safras/${c.s.id}/talhoes/${novo.id}`, { area: '5', variedade: 'Arara', situacao: 'FORMACAO' }).expect(200);
    await c.lancar({ valor: '8000', talhaoId: novo.id }).expect(201);
    expect(await c.indicadores()).toMatchObject({ custoFormacao: '8000', custoRealizado: '0' });

    const seguinte = (
      await c.nav
        .post(`/api/propriedades/${c.p.id}/safras`, { ...safra, nome: '2027/28', inicio: '2027-09-01', fim: '2028-08-31' })
        .expect(201)
    ).body;
    const r = (await c.nav.get(`/api/safras/${seguinte.id}/indicadores`).expect(200)).body;
    expect(r).toMatchObject({ amortizacao: '2000', custoRealizado: '2000' });
  });
});

describe('safra encerrada e colheita concluída', () => {
  it('bloqueia custos e produção, mas aceita venda e pagamento', async () => {
    const c = await cenario();
    const { id } = (await c.lancar().expect(201)).body;
    const colheita = (await c.colher().expect(201)).body;
    await c.nav.post(`/api/safras/${c.s.id}/colheita/concluir`).expect(204);
    await c.colher('1').expect(409);
    await c.nav.delete(`/api/colheitas/${colheita.id}`).expect(409);
    await c.nav.post(`/api/safras/${c.s.id}/encerrar`).expect(204);
    await c.lancar().expect(409);
    await c.nav.put(`/api/despesas/${id}`, despesa).expect(409);
    await c.nav.delete(`/api/despesas/${id}`).expect(409);
    await c.nav.post(`/api/despesas/${id}/pagar`, { data: '2027-09-02' }).expect(204);
    const v = (await c.nav.post(`/api/safras/${c.s.id}/vendas`, venda).expect(201)).body;
    await c.nav.delete(`/api/vendas/${v.id}`).expect(409);
  });
});

describe('vendas e caixa', () => {
  it('não vende à vista além do colhido; entrega futura pode', async () => {
    const c = await cenario();
    await c.colher('100').expect(201);
    await c.nav.post(`/api/safras/${c.s.id}/vendas`, { ...venda, sacas: '100.5' }).expect(409);
    const { id } = (await c.nav.post(`/api/safras/${c.s.id}/vendas`, venda).expect(201)).body;
    await c.nav.put(`/api/vendas/${id}`, venda).expect(200);
    await c.nav.post(`/api/safras/${c.s.id}/vendas`, { ...venda, sacas: '1' }).expect(409);
    await c.nav.post(`/api/safras/${c.s.id}/vendas`, { ...venda, sacas: '50', forma: 'ENTREGA_FUTURA' }).expect(201);
    expect((await c.indicadores()).estoqueSacas).toBe('-50');
  });

  it('caixa separa o que falta pagar e receber do que já movimentou', async () => {
    const c = await cenario();
    await c.colher().expect(201);
    await c.lancar({ valor: '500', vencimento: '2020-01-10' }).expect(201);
    await c.lancar({ valor: '300', pagamento: '2026-10-02' }).expect(201);
    await c.lancar({ valor: '999', categoria: 'DEPRECIACAO' }).expect(201);
    await c.nav.post(`/api/safras/${c.s.id}/vendas`, { ...venda, recebidoEm: '2026-10-20', descontos: '1000' }).expect(201);
    await c.nav.post(`/api/safras/${c.s.id}/vendas`, { ...venda, sacas: '10', forma: 'TROCA' }).expect(201);
    const caixa = (await c.nav.get(`/api/propriedades/${c.p.id}/caixa`).expect(200)).body;
    expect(caixa.aPagar).toHaveLength(1);
    expect(caixa.aPagar[0]).toMatchObject({ valor: '500', vencida: true });
    expect(caixa.aReceber).toHaveLength(0);
    expect(caixa.fluxo).toEqual([{ mes: '2026-10', entradas: '99000', saidas: '300', saldo: '98700' }]);
  });
});

describe('acesso ao financeiro', () => {
  it('gerente só vê com liberação, edita só com a liberação de edição; operador nunca', async () => {
    const c = await cenario();
    const rotas = [
      `/api/safras/${c.s.id}/despesas`,
      `/api/safras/${c.s.id}/vendas`,
      `/api/safras/${c.s.id}/indicadores`,
      `/api/propriedades/${c.p.id}/comparativo`,
      `/api/propriedades/${c.p.id}/caixa`,
    ];
    const semAcesso = [await convidar(c, 'GERENTE', ['EDITAR_LAVOURA']), await convidar(c, 'OPERADOR', ['VER_FINANCEIRO'])];
    for (const pessoa of semAcesso) {
      for (const url of rotas) expect((await pessoa.nav.get(url)).status, url).toBe(403);
    }
    const leitor = await convidar(c, 'GERENTE', ['VER_FINANCEIRO']);
    for (const url of rotas) expect((await leitor.nav.get(url)).status, url).toBe(200);
    await leitor.nav.post(`/api/safras/${c.s.id}/despesas`, despesa).expect(403);
    const editor = await convidar(c, 'GERENTE', ['EDITAR_FINANCEIRO']);
    await editor.nav.post(`/api/safras/${c.s.id}/despesas`, despesa).expect(201);
  });

  it('outra conta recebe 404 e não consegue usar talhão alheio', async () => {
    const a = await cenario();
    const b = await cenario();
    const d = (await a.lancar().expect(201)).body;
    const h = (await a.colher().expect(201)).body;
    const v = (await a.nav.post(`/api/safras/${a.s.id}/vendas`, venda).expect(201)).body;
    const tentativas = [
      b.nav.get(`/api/safras/${a.s.id}/indicadores`),
      b.nav.get(`/api/safras/${a.s.id}/despesas`),
      b.nav.get(`/api/propriedades/${a.p.id}/caixa`),
      b.nav.put(`/api/despesas/${d.id}`, despesa),
      b.nav.delete(`/api/despesas/${d.id}`),
      b.nav.delete(`/api/colheitas/${h.id}`),
      b.nav.delete(`/api/vendas/${v.id}`),
      b.nav.post(`/api/vendas/${v.id}/receber`, { data: '2027-01-01' }),
    ];
    for (const t of tentativas) expect((await t).status).toBe(404);
    await b.lancar({ talhaoId: a.t.id }).expect(400);
    await b.nav.post(`/api/safras/${b.s.id}/colheitas`, { talhaoId: a.t.id, data: '2027-07-01', quantidade: '1', unidade: 'SACA_BENEFICIADA' }).expect(400);
  });
});

describe('anexos', () => {
  const pdf = Buffer.from('%PDF-1.4\nconteudo de teste');
  const enviar = (c: Awaited<ReturnType<typeof cenario>>, id: string, corpo: Buffer, nome = 'nota fiscal.pdf') =>
    c.nav.post(`/api/despesas/${id}/anexos?nome=${encodeURIComponent(nome)}`).set('content-type', 'application/pdf').send(corpo as never);

  it('aceita PDF, devolve como download e só para quem pode ver', async () => {
    const c = await cenario();
    const { id } = (await c.lancar().expect(201)).body;
    const anexo = (await enviar(c, id, pdf, '../../nota fiscal.pdf').expect(201)).body;
    expect(anexo.nome).toBe('....nota fiscal.pdf');
    const baixado = await c.nav.get(`/api/anexos/${anexo.id}`).expect(200);
    expect(baixado.headers['content-disposition']).toMatch(/^attachment;/);
    expect(Buffer.from(baixado.body).equals(pdf)).toBe(true);
    await (await novaConta()).nav.get(`/api/anexos/${anexo.id}`).expect(404);
    await (await convidar(c, 'GERENTE')).nav.get(`/api/anexos/${anexo.id}`).expect(403);
    await c.nav.delete(`/api/anexos/${anexo.id}`).expect(204);
    await c.nav.get(`/api/anexos/${anexo.id}`).expect(404);
  });

  it('recusa conteúdo que não é PDF nem foto, e arquivo grande demais', async () => {
    const c = await cenario();
    const { id } = (await c.lancar().expect(201)).body;
    await enviar(c, id, Buffer.from('<script>alert(1)</script>')).expect(400);
    await enviar(c, id, Buffer.concat([pdf, Buffer.alloc(11 * 1024 * 1024)])).expect(413);
  });
});
