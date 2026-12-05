import { createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { config } from '../src/shared/config';
import { db } from '../src/shared/db';
import { app, google, navegador, novaConta } from './apoio';

const original = config.google;
beforeEach(() => {
  config.google = { clientId: 'cliente-de-teste', clientSecret: 'segredo-de-teste' };
});
afterAll(async () => {
  config.google = original;
  await db.$disconnect();
});

let n = 0;
const unico = () => `${Date.now()}-${++n}`;

/** Faz o caminho completo, respondendo no lugar do Google. */
async function entrar(identidade: object, { voltar = '', mudar = {} as Record<string, unknown>, estado = '' } = {}) {
  const agente = request.agent(app);
  const ida = await agente.get(`/api/auth/google${voltar ? `?voltar=${encodeURIComponent(voltar)}` : ''}`).expect(302);
  const pedido = new URL(ida.headers.location!);
  google.documento = async ({ verificador }) => {
    expect(createHash('sha256').update(verificador).digest('base64url')).toBe(pedido.searchParams.get('code_challenge'));
    return jwt.sign(
      {
        iss: 'https://accounts.google.com', aud: 'cliente-de-teste', exp: Math.floor(Date.now() / 1000) + 600,
        nonce: pedido.searchParams.get('nonce'), email_verified: true, ...identidade, ...mudar,
      },
      'qualquer',
    );
  };
  const volta = await agente.get(`/api/auth/google/retorno?code=abc&state=${estado || pedido.searchParams.get('state')}`).expect(302);
  return { agente, pedido, para: volta.headers.location! };
}

const pessoa = (dominio = 'gmail.com') => ({ sub: `sub-${unico()}`, email: `pessoa${unico()}@${dominio}`, name: 'Pessoa do Google' });

describe('entrar com Google', () => {
  it('só se anuncia quando configurado', async () => {
    await request(app).get('/api/auth/provedores').expect(200, { google: true });
    config.google = null;
    await request(app).get('/api/auth/provedores').expect(200, { google: false });
    const r = await request(app).get('/api/auth/google').expect(302);
    expect(r.headers.location).toBe(`${config.webUrl}/entrar?erro=google`);
  });

  it('cria a conta, abre a sessão e na vez seguinte entra na mesma', async () => {
    const g = pessoa();
    const primeira = await entrar(g, { voltar: '/convite?token=abc' });
    expect(primeira.pedido.origin).toBe('https://accounts.google.com');
    expect(primeira.pedido.searchParams.get('redirect_uri')).toBe(`${config.webUrl}/api/auth/google/retorno`);
    expect(primeira.para).toBe(`${config.webUrl}/convite?token=abc`);
    const eu = (await primeira.agente.get('/api/eu').expect(200)).body;
    expect(eu).toMatchObject({ email: g.email, nome: 'Pessoa do Google' });
    expect(eu.emailConfirmadoEm).toBeTruthy();
    // Mesmo que o e-mail da conta Google mude, o identificador continua o mesmo.
    const segunda = await entrar({ ...g, email: `outro${unico()}@gmail.com` });
    expect((await segunda.agente.get('/api/eu')).body.id).toBe(eu.id);
  });

  it('não redireciona para outro site', async () => {
    for (const voltar of ['https://outro.site', '//outro.site']) {
      const { para } = await entrar(pessoa(), { voltar });
      expect(new URL(para).origin).toBe(new URL(config.webUrl).origin);
    }
  });

  it('recusa volta forjada, documento de outro pedido e e-mail não verificado', async () => {
    for (const opcoes of [
      { estado: 'outro' }, { mudar: { nonce: 'outro' } }, { mudar: { aud: 'outro-sistema' } },
      { mudar: { iss: 'https://falso.example' } }, { mudar: { exp: 1 } }, { mudar: { email_verified: false } },
    ]) {
      const g = pessoa();
      const r = await entrar(g, opcoes);
      expect(r.para, JSON.stringify(opcoes)).toBe(`${config.webUrl}/entrar?erro=google`);
      await r.agente.get('/api/eu').expect(401);
      expect(await db.usuario.findUnique({ where: { email: g.email } })).toBeNull();
    }
    // Sem o cookie do começo, o endereço de volta não serve para nada.
    const sozinho = await request(app).get('/api/auth/google/retorno?code=abc&state=x').expect(302);
    expect(sozinho.headers.location).toContain('erro=google');
  });

  it('vincula à conta já confirmada, mantendo a senha', async () => {
    const { email: antigo } = await novaConta();
    const email = antigo.replace('@exemplo.test', '@gmail.com');
    await db.usuario.update({ where: { email: antigo }, data: { email, emailConfirmadoEm: new Date() } });
    const { agente } = await entrar({ ...pessoa(), email });
    expect((await agente.get('/api/eu')).body.email).toBe(email);
    await navegador().post('/api/auth/login', { email, senha: 'senha-de-teste-1' }).expect(200);
  });

  it('em conta nunca confirmada, quem a criou perde a senha e a sessão', async () => {
    const { nav, email: antigo } = await novaConta('Intruso');
    const email = antigo.replace('@exemplo.test', '@gmail.com');
    await db.usuario.update({ where: { email: antigo }, data: { email } });
    const { agente } = await entrar({ ...pessoa(), email });
    await agente.get('/api/eu').expect(200);
    await nav.get('/api/eu').expect(401);
    await navegador().post('/api/auth/login', { email, senha: 'senha-de-teste-1' }).expect(401);
  });

  it('não entrega conta de e-mail que o Google não administra', async () => {
    const { email } = await novaConta();
    const r = await entrar({ ...pessoa(), email });
    expect(r.para).toBe(`${config.webUrl}/entrar?erro=google-email`);
    await r.agente.get('/api/eu').expect(401);
  });
});
