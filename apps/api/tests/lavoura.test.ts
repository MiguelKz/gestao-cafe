import { afterAll, describe, expect, it } from 'vitest';
import { db } from '../src/shared/db';
import { contaComLavoura, safra, talhao } from './apoio';

afterAll(() => db.$disconnect());

const participacao = { area: '10', variedade: 'Mundo Novo', pes: 40000, situacao: 'PRODUCAO', estimativaSacas: '350.5' };

describe('talhões e safras', () => {
  it('valida campos e recusa código repetido', async () => {
    const c = await contaComLavoura();
    const invalido = await c.nav.post(`/api/propriedades/${c.p.id}/talhoes`, { ...talhao, codigo: '', area: '0' });
    expect(invalido.status).toBe(400);
    expect(Object.keys(invalido.body.campos)).toEqual(expect.arrayContaining(['codigo', 'area']));
    await c.nav.post(`/api/propriedades/${c.p.id}/talhoes`, talhao).expect(409);
  });

  it('calcula o resumo no backend e preserva o histórico quando o talhão muda', async () => {
    const c = await contaComLavoura();
    await c.nav.put(`/api/safras/${c.s.id}/talhoes/${c.t.id}`, participacao).expect(200);
    await c.nav.put(`/api/propriedades/${c.p.id}/talhoes/${c.t.id}`, { ...talhao, area: '8', variedade: 'Arara' }).expect(200);
    const detalhe = (await c.nav.get(`/api/safras/${c.s.id}`).expect(200)).body;
    expect(detalhe.talhoes[0]).toMatchObject({ area: '10', variedade: 'Mundo Novo' });
    expect(detalhe.resumo).toMatchObject({ estimativaSacas: '350.5', sacasPorHectare: '35.05' });
  });

  it('safra encerrada bloqueia a edição e reabrir exige motivo registrado', async () => {
    const c = await contaComLavoura();
    await c.nav.put(`/api/safras/${c.s.id}/talhoes/${c.t.id}`, participacao).expect(200);
    await c.nav.post(`/api/safras/${c.s.id}/encerrar`).expect(204);
    await c.nav.put(`/api/safras/${c.s.id}`, safra).expect(409);
    await c.nav.put(`/api/safras/${c.s.id}/talhoes/${c.t.id}`, participacao).expect(409);
    await c.nav.delete(`/api/safras/${c.s.id}/talhoes/${c.t.id}`).expect(409);
    await c.nav.post(`/api/safras/${c.s.id}/reabrir`, {}).expect(400);
    await c.nav.post(`/api/safras/${c.s.id}/reabrir`, { motivo: 'Correção da estimativa' }).expect(204);
    await c.nav.put(`/api/safras/${c.s.id}/talhoes/${c.t.id}`, participacao).expect(200);
    const historico = (await c.nav.get(`/api/propriedades/${c.p.id}/historico`).expect(200)).body.itens;
    expect(historico.find((h: { acao: string }) => h.acao === 'reabrir')).toMatchObject({
      motivo: 'Correção da estimativa',
    });
  });

  it('registra o valor anterior na auditoria', async () => {
    const c = await contaComLavoura();
    await c.nav.put(`/api/propriedades/${c.p.id}/talhoes/${c.t.id}`, { ...talhao, nome: 'Novo nome' }).expect(200);
    const [ultimo] = (await c.nav.get(`/api/propriedades/${c.p.id}/historico`)).body.itens;
    expect(ultimo).toMatchObject({ acao: 'editar', antes: { nome: 'Talhão 01' }, depois: { nome: 'Novo nome' } });
  });

  it('arquiva sem apagar; talhão arquivado não entra em safra nova', async () => {
    const c = await contaComLavoura();
    await c.nav.post(`/api/propriedades/${c.p.id}/talhoes/${c.t.id}/arquivar`).expect(204);
    expect((await c.nav.get(`/api/propriedades/${c.p.id}/talhoes`)).body).toHaveLength(0);
    expect((await c.nav.get(`/api/propriedades/${c.p.id}/talhoes?arquivados=1`)).body).toHaveLength(1);
    await c.nav.put(`/api/safras/${c.s.id}/talhoes/${c.t.id}`, participacao).expect(409);
  });

  it('propriedade arquivada fica somente para leitura até ser restaurada', async () => {
    const c = await contaComLavoura();
    await c.nav.post(`/api/propriedades/${c.p.id}/arquivar`).expect(204);
    expect((await c.nav.get('/api/propriedades')).body).toHaveLength(0);
    await c.nav.post(`/api/propriedades/${c.p.id}/talhoes`, { ...talhao, codigo: 'T09' }).expect(409);
    await c.nav.post(`/api/propriedades/${c.p.id}/restaurar`).expect(204);
    await c.nav.post(`/api/propriedades/${c.p.id}/talhoes`, { ...talhao, codigo: 'T09' }).expect(201);
  });
});
