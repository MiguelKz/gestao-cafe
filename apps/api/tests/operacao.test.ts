import { afterAll, describe, expect, it } from 'vitest';
import { db } from '../src/shared/db';
import { contaComLavoura, convidar, talhao } from './apoio';

afterAll(() => db.$disconnect());

async function equipe(contratacao = 'HORISTA', valor = '25') {
  const c = await contaComLavoura();
  await c.nav.put(`/api/safras/${c.s.id}/talhoes/${c.t.id}`, { area: '10', variedade: 'Mundo Novo', situacao: 'PRODUCAO' }).expect(200);
  const operador = await convidar(c, 'OPERADOR');
  const usuario = await db.usuario.findUniqueOrThrow({ where: { email: operador.email } });
  const f = (
    await c.nav
      .post(`/api/propriedades/${c.p.id}/funcionarios`, { nome: 'João', funcao: 'Tratorista', contratacao, usuarioId: usuario.id })
      .expect(201)
  ).body;
  const modalidade = contratacao === 'HORISTA' ? 'HORA' : contratacao === 'DIARISTA' ? 'DIARIA' : 'MENSAL';
  await c.nav.post(`/api/funcionarios/${f.id}/remuneracoes`, { modalidade, valor, vigenteDe: '2026-01-01' }).expect(201);
  const horas = (inicio: string, fim: string, extra: object = {}, nav = c.nav) =>
    nav.post(`/api/safras/${c.s.id}/apontamentos`, { funcionarioId: f.id, data: '2026-10-05', inicio, fim, talhaoId: c.t.id, ...extra });
  const pagar = (extra: object = {}) =>
    c.nav.post(`/api/safras/${c.s.id}/pagamentos`, { funcionarioId: f.id, data: '2026-10-31', de: '2026-10-01', ate: '2026-10-31', ...extra });
  const despesas = async () => (await c.nav.get(`/api/safras/${c.s.id}/despesas`).expect(200)).body;
  const indicadores = async () => (await c.nav.get(`/api/safras/${c.s.id}/indicadores`).expect(200)).body;
  const maquina = async (extra: object = {}) =>
    (await c.nav.post(`/api/propriedades/${c.p.id}/maquinas`, { nome: 'Trator', tipo: 'TRATOR', ...extra }).expect(201)).body as { id: string };
  return { ...c, operador, f, horas, pagar, despesas, indicadores, maquina };
}

describe('horas e mão de obra sem duplicar', () => {
  it('apontar não cria despesa; pagar cria uma única vez', async () => {
    const c = await equipe();
    expect((await c.horas('08:00', '14:00').expect(201)).body).toMatchObject({ horas: '6', total: '150' });
    expect(await c.despesas()).toHaveLength(0);
    expect(await c.indicadores()).toMatchObject({ custoRealizado: null, maoDeObraPendente: '150.00' });

    const p = (await c.pagar().expect(201)).body;
    await c.pagar().expect(409);
    const [d] = await c.despesas();
    expect(d).toMatchObject({ valor: '150', categoria: 'MAO_DE_OBRA', origem: 'PAGAMENTO', talhaoId: c.t.id });
    expect(await c.indicadores()).toMatchObject({ custoRealizado: '150', maoDeObraPendente: '0.00' });

    await c.nav.put(`/api/despesas/${d.id}`, { descricao: 'x', categoria: 'MAO_DE_OBRA', valor: '1', data: '2026-10-31' }).expect(409);
    await c.nav.delete(`/api/despesas/${d.id}`).expect(409);
    const [apontamento] = (await c.nav.get(`/api/safras/${c.s.id}/apontamentos`)).body;
    await c.nav.delete(`/api/apontamentos/${apontamento.id}`).expect(409);

    await c.nav.delete(`/api/pagamentos/${p.id}`).expect(204);
    expect(await c.despesas()).toHaveLength(0);
    await c.nav.delete(`/api/apontamentos/${apontamento.id}`).expect(204);
  });

  it('salário do mensalista é rateado pelas horas e não é somado de novo', async () => {
    const c = await equipe('MENSALISTA', '3000');
    const outro = (await c.nav.post(`/api/propriedades/${c.p.id}/talhoes`, { ...talhao, codigo: 'T02' })).body;
    await c.nav.put(`/api/safras/${c.s.id}/talhoes/${outro.id}`, { area: '10', variedade: 'Arara', situacao: 'PRODUCAO' }).expect(200);
    expect((await c.horas('08:00', '14:00').expect(201)).body.total).toBe('0');
    await c.horas('15:00', '17:00', { talhaoId: outro.id }).expect(201);
    await c.pagar({ salario: '3000' }).expect(201);
    expect((await c.despesas()).map((d: { valor: string }) => d.valor).sort()).toEqual(['2250', '750']);
    await c.pagar({ salario: '3000' }).expect(409);
  });

  it('recusa turnos sobrepostos, aceita o que passa da meia-noite e conta uma diária por dia', async () => {
    const c = await equipe('DIARISTA', '120');
    expect((await c.horas('22:00', '02:00').expect(201)).body).toMatchObject({ horas: '4', total: '120' });
    await c.horas('23:00', '23:30').expect(409);
    await c.horas('01:00', '03:00', { data: '2026-10-06' }).expect(409);
    expect((await c.horas('08:00', '10:00').expect(201)).body.total).toBe('0');
  });

  it('safra encerrada bloqueia horas e pagamento', async () => {
    const c = await equipe();
    await c.horas('08:00', '10:00').expect(201);
    await c.nav.post(`/api/safras/${c.s.id}/encerrar`).expect(204);
    await c.horas('11:00', '12:00').expect(409);
    await c.pagar().expect(409);
  });
});

describe('máquinas', () => {
  it('calcula o custo do uso sem criar despesa e gera a depreciação uma só vez', async () => {
    const c = await equipe();
    const m = await c.maquina({
      precoCombustivel: '6', manutencaoHora: '12', lubrificanteHora: '3', pecasHora: '5',
      valorAquisicao: '200000', valorResidual: '50000', vidaUtilHoras: '10000', horimetro: '100',
    });
    await c.horas('08:00', '14:00', { maquinaId: m.id }).expect(201);
    const uso = {
      maquinaId: m.id, talhaoId: c.t.id, data: '2026-10-05', inicio: '08:00', fim: '14:00',
      combustivel: '40', area: '5', horimetroInicial: '100', horimetroFinal: '106',
    };
    await c.nav.post(`/api/safras/${c.s.id}/usos`, uso).expect(201);
    await c.nav.post(`/api/safras/${c.s.id}/usos`, uso).expect(409);
    expect(await c.despesas()).toHaveLength(0);
    const [custo] = (await c.nav.get(`/api/safras/${c.s.id}/custos-maquinas`).expect(200)).body.maquinas;
    expect(custo).toMatchObject({ operador: '150.00', depreciacao: '90.00', total: '600.00', custoPorHora: '100.00', custoPorHectare: '120.00' });

    await c.nav.post(`/api/safras/${c.s.id}/depreciacao`).expect(201);
    await c.nav.post(`/api/safras/${c.s.id}/depreciacao`).expect(201);
    expect(await c.despesas()).toMatchObject([{ valor: '90', natureza: 'DEPRECIACAO' }]);
    expect((await c.nav.get(`/api/propriedades/${c.p.id}/maquinas`)).body[0].horimetro).toBe('106');
  });

  it('avisa manutenção vencida por horas', async () => {
    const c = await equipe();
    const m = await c.maquina({ horimetro: '0', intervaloManutencaoHoras: '250' });
    await c.nav.put(`/api/maquinas/${m.id}`, { nome: 'Trator', tipo: 'TRATOR', horimetro: '260', intervaloManutencaoHoras: '250' }).expect(204);
    const resumo = async () => (await c.nav.get(`/api/propriedades/${c.p.id}/resumo-operacao`)).body;
    expect((await resumo()).manutencoesVencidas).toEqual(['Trator']);
    await c.nav.post(`/api/maquinas/${m.id}/manutencao`, { data: '2026-12-01' }).expect(204);
    expect((await resumo()).manutencoesVencidas).toEqual([]);
  });
});

describe('atividades e área do operador', () => {
  const servico = { nome: 'Pulverizar', tipo: 'PULVERIZACAO', data: '2020-01-10' };

  it('operador conclui o próprio serviço: horas e uso entram juntos e o custo aparece uma vez', async () => {
    const c = await equipe();
    const m = await c.maquina({ precoCombustivel: '6' });
    const { id } = (
      await c.nav
        .post(`/api/safras/${c.s.id}/atividades`, { ...servico, talhaoId: c.t.id, responsavelId: c.f.id, maquinaId: m.id, custoPrevisto: '500' })
        .expect(201)
    ).body;
    const minhas = (await c.operador.nav.get(`/api/propriedades/${c.p.id}/minhas`).expect(200)).body;
    expect(minhas.atividades[0]).toMatchObject({ nome: 'Pulverizar', atrasada: true });
    expect(minhas.atividades[0]).not.toHaveProperty('custoPrevisto');
    expect(minhas.atividades[0]).not.toHaveProperty('custoRealizado');

    await c.operador.nav.post(`/api/atividades/${id}/status`, { status: 'IMPEDIDA' }).expect(400);
    await c.operador.nav.post(`/api/atividades/${id}/status`, { status: 'EM_ANDAMENTO' }).expect(204);
    await c.operador.nav.post(`/api/atividades/${id}/status`, { status: 'CANCELADA' }).expect(403);
    const fim = { data: '2026-10-05', inicio: '08:00', fim: '14:00', maquinaId: m.id, area: '4', combustivel: '30' };
    await c.operador.nav.post(`/api/atividades/${id}/concluir`, fim).expect(204);
    await c.operador.nav.post(`/api/atividades/${id}/concluir`, fim).expect(409);

    const [a] = (await c.nav.get(`/api/safras/${c.s.id}/atividades`)).body;
    expect(a).toMatchObject({ status: 'CONCLUIDA', atrasada: false, horas: '6', hectares: '4', custoRealizado: '330.00' });
    await c.nav
      .post(`/api/safras/${c.s.id}/despesas`, { descricao: 'Diesel', categoria: 'COMBUSTIVEIS', valor: '999', data: '2026-10-05', atividadeId: id })
      .expect(201);
    expect((await c.nav.get(`/api/safras/${c.s.id}/atividades`)).body[0].custoRealizado).toBe('330.00');

    const [p] = (await c.nav.get(`/api/propriedades/${c.p.id}/produtividade?de=2026-10-01&ate=2026-10-31`)).body;
    expect(p).toMatchObject({ horas: '6', hectares: '4', servicos: 1, custo: '150' });
  });

  it('alerta colheita dentro da carência', async () => {
    const c = await equipe();
    const base = { ...servico, data: '2027-05-01', talhaoId: c.t.id };
    await c.nav.post(`/api/safras/${c.s.id}/atividades`, { ...base, produtos: [{ nome: 'Produto X', carenciaDias: '30', reentradaHoras: '48' }] }).expect(201);
    await c.nav.post(`/api/safras/${c.s.id}/atividades`, { ...base, nome: 'Colher', tipo: 'COLHEITA', data: '2027-05-02' }).expect(201);
    const [a] = (await c.nav.get(`/api/safras/${c.s.id}/atividades`)).body;
    expect(a.avisos).toHaveLength(2);
  });

  it('mantém o histórico das responsabilidades', async () => {
    const c = await equipe();
    const base = `/api/propriedades/${c.p.id}/atribuicoes`;
    const a = (await c.nav.post(base, { talhaoId: c.t.id, funcionarioId: c.f.id, inicio: '2026-09-01' }).expect(201)).body;
    await c.nav.post(base, { talhaoId: c.t.id, funcionarioId: c.f.id, inicio: '2026-09-02' }).expect(409);
    expect((await c.operador.nav.get(`/api/propriedades/${c.p.id}/minhas`)).body.talhoes).toHaveLength(1);
    await c.nav.post(`/api/atribuicoes/${a.id}/encerrar`, { fim: '2026-10-01' }).expect(204);
    expect((await c.operador.nav.get(`/api/propriedades/${c.p.id}/minhas`)).body.talhoes).toHaveLength(0);
    expect((await c.nav.get(base)).body).toMatchObject([{ fim: expect.stringContaining('2026-10-01') }]);
  });
});

describe('permissões da operação', () => {
  it('operador só mexe no que é dele e não vê gestão nem valores', async () => {
    const c = await equipe();
    const outro = (await c.nav.post(`/api/propriedades/${c.p.id}/funcionarios`, { nome: 'Pedro', funcao: 'Tratorista', contratacao: 'HORISTA' })).body;
    const { id } = (await c.nav.post(`/api/safras/${c.s.id}/atividades`, { nome: 'Roçar', tipo: 'ROCAGEM', data: '2026-10-05', responsavelId: outro.id })).body;
    const { nav } = c.operador;
    await nav.post(`/api/atividades/${id}/status`, { status: 'EM_ANDAMENTO' }).expect(404);
    await c.horas('08:00', '09:00', { funcionarioId: outro.id }, nav).expect(403);
    const proprio = (await c.horas('08:00', '09:00', { valorUnitario: '999' }, nav).expect(201)).body;
    expect(proprio).not.toHaveProperty('total');
    expect((await db.apontamento.findUniqueOrThrow({ where: { id: proprio.id } })).total?.toString()).toBe('25');
    for (const url of [
      `/api/propriedades/${c.p.id}/funcionarios`,
      `/api/propriedades/${c.p.id}/maquinas`,
      `/api/safras/${c.s.id}/atividades`,
      `/api/safras/${c.s.id}/apontamentos`,
      `/api/safras/${c.s.id}/pagamentos`,
    ]) {
      expect((await nav.get(url)).status, url).toBe(403);
    }
  });

  it('gerente sem financeiro não vê salários; outra conta não alcança nada', async () => {
    const c = await equipe();
    const gerente = await convidar(c, 'GERENTE', ['EDITAR_OPERACAO']);
    const [f] = (await gerente.nav.get(`/api/propriedades/${c.p.id}/funcionarios`).expect(200)).body;
    expect(f).not.toHaveProperty('remuneracoes');
    await gerente.nav.post(`/api/funcionarios/${c.f.id}/remuneracoes`, { modalidade: 'HORA', valor: '1', vigenteDe: '2026-01-01' }).expect(403);
    await gerente.nav.get(`/api/safras/${c.s.id}/pagamentos`).expect(403);

    const intruso = await equipe();
    const m = await c.maquina();
    for (const t of [
      intruso.nav.get(`/api/propriedades/${c.p.id}/funcionarios`),
      intruso.nav.get(`/api/safras/${c.s.id}/atividades`),
      intruso.nav.put(`/api/funcionarios/${c.f.id}`, { nome: 'x', funcao: 'y', contratacao: 'HORISTA' }),
      intruso.nav.put(`/api/maquinas/${m.id}`, { nome: 'x', tipo: 'TRATOR' }),
    ]) {
      expect((await t).status).toBe(404);
    }
    await intruso.horas('08:00', '09:00', { funcionarioId: c.f.id }).expect(400);
    await intruso.nav.post(`/api/safras/${intruso.s.id}/usos`, { maquinaId: m.id, data: '2026-10-05', inicio: '08:00', fim: '09:00' }).expect(400);
  });
});
