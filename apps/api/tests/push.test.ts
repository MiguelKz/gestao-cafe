import { afterAll, describe, expect, it, vi } from 'vitest';
import { db } from '../src/shared/db';
import { enderecoDePushValido } from '../src/shared/push';
import { contaComLavoura, convidar, navegador, pushes, respostasDePush } from './apoio';

afterAll(() => db.$disconnect());

let contador = 0;
const inscricao = () => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/teste-${++contador}-${Date.now()}`,
  keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
});
const para = (endpoint: string) => pushes.filter((p) => p.endpoint === endpoint);

type Nav = ReturnType<typeof navegador>;
async function inscrever(nav: Nav) {
  const dados = inscricao();
  await nav.post('/api/push/inscricao', dados).expect(204);
  return dados.endpoint;
}
const remover = (nav: Nav, endpoint: string) =>
  nav.delete('/api/push/inscricao').send({ endpoint }).expect(204);
const existe = async (endpoint: string) => (await db.inscricaoPush.count({ where: { endpoint } })) === 1;

async function cenario() {
  const c = await contaComLavoura();
  const operador = await convidar(c, 'OPERADOR');
  const colega = await convidar(c, 'OPERADOR');
  const gerente = await convidar(c, 'GERENTE');
  const id = (await db.usuario.findUniqueOrThrow({ where: { email: operador.email } })).id;
  const url = `/api/propriedades/${c.p.id}/conversas/${id}`;
  return { ...c, operador, colega, gerente, id, url };
}

describe('notificações push', () => {
  it('só aceita endereços dos serviços de notificação conhecidos', async () => {
    const { nav } = await contaComLavoura();
    for (const endpoint of [
      'http://fcm.googleapis.com/fcm/send/x',
      'https://localhost/x',
      'https://169.254.169.254/latest',
      'https://fcm.googleapis.com.atacante.test/x',
      'https://atacante.test/fcm.googleapis.com',
      'https://fcm.googleapis.com:8443/x',
      'https://fcm.googleapis.com@atacante.test/x',
      'nada',
    ]) {
      expect(enderecoDePushValido(endpoint), endpoint).toBe(false);
      await nav.post('/api/push/inscricao', { ...inscricao(), endpoint }).expect(400);
    }
    for (const endpoint of [
      'https://updates.push.services.mozilla.com/wpush/v2/x',
      'https://wns2-by3p.notify.windows.com/w/?token=x',
      'https://web.push.apple.com/x',
    ]) {
      expect(enderecoDePushValido(endpoint), endpoint).toBe(true);
    }
  });

  it('exige login e devolve sempre a mesma chave pública', async () => {
    await navegador().get('/api/push/chave').expect(401);
    await navegador().post('/api/push/inscricao', inscricao()).expect(401);
    const { nav } = await contaComLavoura();
    const a = (await nav.get('/api/push/chave').expect(200)).body;
    const b = (await nav.get('/api/push/chave').expect(200)).body;
    expect(a.chave).toMatch(/^[A-Za-z0-9_-]{80,}$/);
    expect(b).toEqual(a);
    expect(Object.keys(a)).toEqual(['chave']);
  });

  it('avisa só o outro lado da conversa', async () => {
    const c = await cenario();
    const dono = await inscrever(c.nav);
    const operador = await inscrever(c.operador.nav);
    const colega = await inscrever(c.colega.nav);
    const gerente = await inscrever(c.gerente.nav);

    await c.nav.post(c.url, { texto: 'Pode começar pelo T01' }).expect(201);
    await vi.waitFor(() => expect(para(operador)).toHaveLength(1));
    expect(para(operador)[0]).toMatchObject({
      titulo: `Dono · ${c.p.nome}`,
      corpo: 'Pode começar pelo T01',
      url: `/mensagens?propriedade=${c.p.id}&com=${c.id}`,
    });

    await c.operador.nav.post(c.url, { texto: 'x'.repeat(500) }).expect(201);
    await vi.waitFor(() => expect(para(dono)).toHaveLength(1));
    expect(para(dono)[0]!.corpo).toHaveLength(120);

    expect(para(operador)).toHaveLength(1);
    expect(para(colega)).toHaveLength(0);
    expect(para(gerente)).toHaveLength(0);
  });

  it('apaga a inscrição que o navegador cancelou e mantém a que falhou por outro motivo', async () => {
    const c = await cenario();
    const cancelada = await inscrever(c.operador.nav);
    const instavel = await inscrever(c.operador.nav);
    respostasDePush.set(cancelada, 410);
    respostasDePush.set(instavel, 500);
    const erros = vi.spyOn(console, 'error').mockImplementation(() => {});

    await c.nav.post(c.url, { texto: 'Oi' }).expect(201);
    await vi.waitFor(async () => expect(await existe(cancelada)).toBe(false));
    await vi.waitFor(() => expect(erros).toHaveBeenCalled());
    expect(await existe(instavel)).toBe(true);
    erros.mockRestore();
  });

  it('ninguém remove a inscrição de outra pessoa; sair da conta remove a própria', async () => {
    const c = await cenario();
    const operador = await inscrever(c.operador.nav);
    await remover(c.colega.nav, operador);
    expect(await existe(operador)).toBe(true);
    await remover(c.operador.nav, operador);
    expect(await existe(operador)).toBe(false);

    const outra = await inscrever(c.operador.nav);
    await c.operador.nav.post('/api/auth/sair').expect(204);
    expect(await existe(outra)).toBe(false);
  });

  it('não avisa aparelho cuja sessão foi encerrada ou venceu', async () => {
    const c = await cenario();
    const antiga = await inscrever(c.operador.nav);
    await db.sessao.updateMany({ where: { usuarioId: c.id }, data: { expiraEm: new Date(0) } });
    // O colega prova que o envio já aconteceu.
    const idColega = (await db.usuario.findUniqueOrThrow({ where: { email: c.colega.email } })).id;
    const colega = await inscrever(c.colega.nav);

    await c.nav.post(c.url, { texto: 'Oi' }).expect(201);
    await c.nav.post(`/api/propriedades/${c.p.id}/conversas/${idColega}`, { texto: 'Oi' }).expect(201);
    await vi.waitFor(() => expect(para(colega)).toHaveLength(1));
    expect(para(antiga)).toHaveLength(0);
  });

  it('o aparelho usado por outra pessoa deixa de avisar a anterior', async () => {
    const c = await cenario();
    const dados = inscricao();
    await c.operador.nav.post('/api/push/inscricao', dados).expect(204);
    await c.colega.nav.post('/api/push/inscricao', dados).expect(204);

    const donoDaInscricao = await db.inscricaoPush.findUniqueOrThrow({
      where: { endpoint: dados.endpoint },
      include: { sessao: true },
    });
    expect(donoDaInscricao.sessao.usuarioId).not.toBe(c.id);
  });
});
