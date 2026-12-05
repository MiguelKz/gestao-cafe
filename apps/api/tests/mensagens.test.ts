import { afterAll, describe, expect, it } from 'vitest';
import { db } from '../src/shared/db';
import { contaComLavoura, convidar } from './apoio';

afterAll(() => db.$disconnect());

async function cenario() {
  const c = await contaComLavoura();
  const operador = await convidar(c, 'OPERADOR');
  const id = (await db.usuario.findUniqueOrThrow({ where: { email: operador.email } })).id;
  const url = `/api/propriedades/${c.p.id}/conversas/${id}`;
  const conversas = async (nav: typeof c.nav) => (await nav.get('/api/mensagens/conversas').expect(200)).body;
  const avisos = async (nav: typeof c.nav) =>
    (await nav.get('/api/notificacoes').expect(200)).body.filter((a: { chave: string }) => a.chave.startsWith('mensagem:'));
  return { ...c, operador, id, url, conversas, avisos };
}

describe('mensagens entre o dono e a equipe', () => {
  it('o dono envia, o funcionário é avisado e responde, e o dono é avisado', async () => {
    const c = await cenario();
    await c.nav.post(c.url, { texto: '  Consegue roçar o T01 amanhã?  ' }).expect(201);

    expect((await c.conversas(c.operador.nav))[0]).toMatchObject({ naoLidas: 1, detalhe: 'Proprietário' });
    expect((await c.conversas(c.nav))[0].naoLidas).toBe(0);
    const [aviso] = await c.avisos(c.operador.nav);
    expect(aviso.titulo).toContain('Nova mensagem');
    expect(aviso.link).toBe(`/mensagens?propriedade=${c.p.id}&com=${c.id}`);
    expect(await c.avisos(c.nav)).toHaveLength(0);

    await c.operador.nav.post(`${c.url}/lidas`).expect(204);
    expect((await c.conversas(c.operador.nav))[0].naoLidas).toBe(0);
    expect(await c.avisos(c.operador.nav)).toHaveLength(0);

    await c.operador.nav.post(c.url, { texto: 'Consigo sim.' }).expect(201);
    expect((await c.conversas(c.nav))[0].naoLidas).toBe(1);
    expect(await c.avisos(c.nav)).toHaveLength(1);

    const lista = (await c.nav.get(c.url).expect(200)).body;
    expect(lista.map((m: { texto: string; minha: boolean }) => [m.texto, m.minha])).toEqual([
      ['Consegue roçar o T01 amanhã?', true],
      ['Consigo sim.', false],
    ]);
  });

  it('abrir a própria conversa não marca como lidas as mensagens que a pessoa enviou', async () => {
    const c = await cenario();
    await c.nav.post(c.url, { texto: 'Oi' }).expect(201);
    await c.nav.post(`${c.url}/lidas`).expect(204);
    expect((await c.conversas(c.operador.nav))[0].naoLidas).toBe(1);
  });

  it('ninguém lê nem escreve na conversa dos outros', async () => {
    const c = await cenario();
    await c.nav.post(c.url, { texto: 'Assunto particular' }).expect(201);
    const colega = await convidar(c, 'OPERADOR');
    const gerente = await convidar(c, 'GERENTE', ['EDITAR_OPERACAO', 'EDITAR_FINANCEIRO']);
    const estranho = await contaComLavoura();
    for (const nav of [colega.nav, gerente.nav, estranho.nav]) {
      await nav.get(c.url).expect(404);
      await nav.post(c.url, { texto: 'intruso' }).expect(404);
      await nav.post(`${c.url}/lidas`).expect(404);
      expect(JSON.stringify(await c.conversas(nav))).not.toContain('Assunto particular');
    }
    // Cada integrante tem a própria conversa; o dono vê todas.
    expect(await c.conversas(colega.nav)).toHaveLength(1);
    expect(await c.conversas(c.nav)).toHaveLength(3);
  });

  it('valida o texto, e quem sai da equipe perde o acesso', async () => {
    const c = await cenario();
    await c.nav.post(c.url, { texto: '   ' }).expect(400);
    await c.nav.post(c.url, { texto: 'a'.repeat(2001) }).expect(400);
    const equipe = (await c.nav.get(`/api/propriedades/${c.p.id}/equipe`)).body;
    const membro = equipe.membros.find((m: { perfil: string }) => m.perfil === 'OPERADOR');
    await c.nav.delete(`/api/propriedades/${c.p.id}/membros/${membro.id}`).expect(204);
    await c.operador.nav.get(c.url).expect(404);
    await c.nav.get(c.url).expect(404);
  });

  it('a conversa entra na exportação e sai quando a pessoa exclui a conta', async () => {
    const c = await cenario();
    await c.operador.nav.post(c.url, { texto: 'Meu recado' }).expect(201);
    expect((await c.operador.nav.get('/api/eu/exportar')).text).toContain('Meu recado');
    await c.operador.nav.post('/api/eu/excluir', { senha: 'senha-de-teste-1', confirmacao: 'EXCLUIR' }).expect(204);
    expect(await db.mensagem.count({ where: { integranteId: c.id } })).toBe(0);
  });
});
