import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../src/shared/db';
import { contaComLavoura, convidar, novaConta, propriedade, safra, talhao, tokenDoUltimoEmail } from './apoio';

type Conta = Awaited<ReturnType<typeof contaComLavoura>>;
let a: Conta;
let b: Conta;
beforeAll(async () => {
  a = await contaComLavoura();
  b = await contaComLavoura();
});
afterAll(() => db.$disconnect());

describe('isolamento entre contas', () => {
  it('lista só as próprias propriedades', async () => {
    const lista = (await b.nav.get('/api/propriedades').expect(200)).body;
    expect(lista.map((p: { id: string }) => p.id)).toEqual([b.p.id]);
  });

  it('responde 404 a toda leitura de dados de outra conta', async () => {
    const urls = [
      `/api/propriedades/${a.p.id}`,
      `/api/propriedades/${a.p.id}/talhoes`,
      `/api/propriedades/${a.p.id}/talhoes/${a.t.id}`,
      `/api/propriedades/${a.p.id}/safras`,
      `/api/propriedades/${a.p.id}/equipe`,
      `/api/propriedades/${a.p.id}/historico`,
      `/api/safras/${a.s.id}`,
    ];
    for (const url of urls) expect((await b.nav.get(url)).status, url).toBe(404);
  });

  it('responde 404 a toda alteração em dados de outra conta', async () => {
    const dados = { area: '1', variedade: 'X', situacao: 'PRODUCAO' };
    const tentativas = [
      b.nav.put(`/api/propriedades/${a.p.id}`, propriedade),
      b.nav.post(`/api/propriedades/${a.p.id}/arquivar`),
      b.nav.post(`/api/propriedades/${a.p.id}/talhoes`, talhao),
      b.nav.put(`/api/propriedades/${a.p.id}/talhoes/${a.t.id}`, talhao),
      b.nav.post(`/api/propriedades/${a.p.id}/safras`, safra),
      b.nav.put(`/api/safras/${a.s.id}`, safra),
      b.nav.post(`/api/safras/${a.s.id}/encerrar`),
      b.nav.put(`/api/safras/${a.s.id}/talhoes/${a.t.id}`, dados),
      b.nav.post(`/api/propriedades/${a.p.id}/convites`, { email: 'x@exemplo.test', perfil: 'GERENTE' }),
    ];
    for (const tentativa of tentativas) expect((await tentativa).status).toBe(404);
  });

  it('não mistura ids: talhão de outra conta dentro da própria propriedade ou safra', async () => {
    await b.nav.get(`/api/propriedades/${b.p.id}/talhoes/${a.t.id}`).expect(404);
    await b.nav.put(`/api/propriedades/${b.p.id}/talhoes/${a.t.id}`, talhao).expect(404);
    await b.nav
      .put(`/api/safras/${b.s.id}/talhoes/${a.t.id}`, { area: '1', variedade: 'X', situacao: 'PRODUCAO' })
      .expect(404);
  });
});

describe('perfis', () => {
  it('gerente consulta a lavoura, mas só edita se liberado', async () => {
    const gerente = await convidar(a, 'GERENTE');
    await gerente.nav.get(`/api/propriedades/${a.p.id}/talhoes`).expect(200);
    await gerente.nav.post(`/api/propriedades/${a.p.id}/talhoes`, { ...talhao, codigo: 'G1' }).expect(403);
    await gerente.nav.get(`/api/propriedades/${a.p.id}/equipe`).expect(403);
    await gerente.nav.get(`/api/propriedades/${a.p.id}/historico`).expect(403);

    const liberado = await convidar(a, 'GERENTE', ['EDITAR_LAVOURA']);
    await liberado.nav.post(`/api/propriedades/${a.p.id}/talhoes`, { ...talhao, codigo: 'G2' }).expect(201);
    await liberado.nav.put(`/api/propriedades/${a.p.id}`, propriedade).expect(403);
    await liberado.nav.post(`/api/safras/${a.s.id}/encerrar`).expect(403);
  });

  it('operador vê só a identificação da propriedade', async () => {
    const operador = await convidar(a, 'OPERADOR');
    const visao = (await operador.nav.get(`/api/propriedades/${a.p.id}`).expect(200)).body;
    expect(visao.nome).toBe(propriedade.nome);
    expect(visao).not.toHaveProperty('areaTotal');
    expect(visao).not.toHaveProperty('nomeProprietario');
    expect(visao).not.toHaveProperty('resumo');
    await operador.nav.get(`/api/propriedades/${a.p.id}/talhoes`).expect(403);
    await operador.nav.get(`/api/safras/${a.s.id}`).expect(403);
  });

  it('membro removido perde o acesso na hora', async () => {
    const gerente = await convidar(a, 'GERENTE');
    const equipe = (await a.nav.get(`/api/propriedades/${a.p.id}/equipe`)).body;
    const membro = equipe.membros.find((m: { usuario: { email: string } }) => m.usuario.email === gerente.email);
    await a.nav.delete(`/api/propriedades/${a.p.id}/membros/${membro.id}`).expect(204);
    await gerente.nav.get(`/api/propriedades/${a.p.id}`).expect(404);
  });

  it('o proprietário não pode ser removido', async () => {
    const equipe = (await a.nav.get(`/api/propriedades/${a.p.id}/equipe`)).body;
    const dono = equipe.membros.find((m: { perfil: string }) => m.perfil === 'PROPRIETARIO');
    await a.nav.delete(`/api/propriedades/${a.p.id}/membros/${dono.id}`).expect(400);
  });

  it('convite só vale para o e-mail convidado e uma única vez', async () => {
    const convidado = await novaConta('Convidado');
    const intruso = await novaConta('Intruso');
    await a.nav.post(`/api/propriedades/${a.p.id}/convites`, { email: convidado.email, perfil: 'GERENTE' }).expect(201);
    const token = tokenDoUltimoEmail(convidado.email);
    await intruso.nav.post('/api/convites/aceitar', { token }).expect(403);
    await convidado.nav.post('/api/convites/aceitar', { token }).expect(200);
    await convidado.nav.post('/api/convites/aceitar', { token }).expect(400);
  });
});
