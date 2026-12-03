import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { db } from '../src/shared/db';
import { app, navegador, novaConta, tokenDoUltimoEmail } from './apoio';

afterAll(() => db.$disconnect());

describe('autenticação', () => {
  it('responde em /health', async () => {
    await request(app).get('/health').expect(200, { status: 'ok' });
  });

  it('cadastra, guarda a senha com hash e usa cookies httpOnly', async () => {
    const resposta = await navegador().post('/api/auth/cadastro', {
      nome: 'Ana', email: 'ANA@exemplo.test', senha: 'senha-de-teste-1',
    });
    expect(resposta.status).toBe(201);
    expect(resposta.body.email).toBe('ana@exemplo.test');
    expect(resposta.body).not.toHaveProperty('senhaHash');
    const cookies = resposta.headers['set-cookie'] as unknown as string[];
    expect(cookies).toHaveLength(2);
    for (const cookie of cookies) expect(cookie).toMatch(/HttpOnly.*SameSite=Strict/);
    const salvo = await db.usuario.findUniqueOrThrow({ where: { email: 'ana@exemplo.test' } });
    expect(salvo.senhaHash).toMatch(/^\$2b\$12\$/);
  });

  it('não revela se o erro foi no e-mail ou na senha', async () => {
    const { email } = await novaConta();
    const a = await navegador().post('/api/auth/login', { email, senha: 'errada-errada' }).expect(401);
    const b = await navegador().post('/api/auth/login', { email: 'ninguem@exemplo.test', senha: 'x' }).expect(401);
    expect(a.body).toEqual(b.body);
  });

  it('exige login e recusa alteração sem o cabeçalho anti-CSRF ou de outra origem', async () => {
    await navegador().get('/api/propriedades').expect(401);
    await request(app).post('/api/auth/login').send({}).expect(403);
    await navegador().post('/api/auth/login', {}).set('origin', 'http://outro.site').expect(403);
  });

  it('renova a sessão e encerra ao sair', async () => {
    const { nav } = await novaConta();
    await nav.post('/api/auth/renovar').expect(204);
    await nav.get('/api/eu').expect(200);
    await nav.post('/api/auth/sair').expect(204);
    await nav.get('/api/eu').expect(401);
    await nav.post('/api/auth/renovar').expect(401);
  });

  it('redefine a senha uma única vez e derruba as sessões abertas', async () => {
    const { nav, email } = await novaConta();
    await navegador().post('/api/auth/esqueci-senha', { email }).expect(200);
    const token = tokenDoUltimoEmail(email);
    await navegador().post('/api/auth/redefinir-senha', { token, senha: 'senha-nova-123' }).expect(204);
    await nav.get('/api/eu').expect(401);
    await navegador().post('/api/auth/redefinir-senha', { token, senha: 'outra-senha-1' }).expect(400);
    await navegador().post('/api/auth/login', { email, senha: 'senha-nova-123' }).expect(200);
  });

  it('recusa link de senha expirado', async () => {
    const { email } = await novaConta();
    await navegador().post('/api/auth/esqueci-senha', { email }).expect(200);
    await db.tokenSenha.updateMany({ where: { usuario: { email } }, data: { expiraEm: new Date(0) } });
    await navegador()
      .post('/api/auth/redefinir-senha', { token: tokenDoUltimoEmail(email), senha: 'senha-nova-123' })
      .expect(400);
  });
});
