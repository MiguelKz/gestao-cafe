import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { config } from '../src/shared/config';
import { db } from '../src/shared/db';
import { caixaDeSaida, contaComLavoura, navegador, novaConta, tokenDoUltimoEmail } from './apoio';

const confirmacaoOriginal = config.exigirEmailConfirmado;
const cotaOriginal = config.cotaArquivos;
afterEach(() => {
  config.exigirEmailConfirmado = confirmacaoOriginal;
  config.cotaArquivos = cotaOriginal;
});
afterAll(() => db.$disconnect());

const SENHA = 'senha-de-teste-1';
const renovacaoDe = (r: { headers: Record<string, unknown> }) =>
  (r.headers['set-cookie'] as string[]).find((c) => c.startsWith('renovacao='))!.split(';')[0]!;

describe('links de senha', () => {
  async function doisLinks() {
    const conta = await novaConta();
    await navegador().post('/api/auth/esqueci-senha', { email: conta.email }).expect(200);
    const antigo = tokenDoUltimoEmail(conta.email);
    return { ...conta, antigo };
  }

  it('redefinir a senha anula os links pedidos antes', async () => {
    const { email, antigo } = await doisLinks();
    await navegador().post('/api/auth/esqueci-senha', { email }).expect(200);
    await navegador().post('/api/auth/redefinir-senha', { token: tokenDoUltimoEmail(email), senha: 'senha-nova-123' }).expect(204);
    await navegador().post('/api/auth/redefinir-senha', { token: antigo, senha: 'senha-do-intruso' }).expect(400);
  });

  it('trocar a senha pela conta também anula', async () => {
    const { nav, antigo } = await doisLinks();
    await nav.post('/api/eu/senha', { senhaAtual: SENHA, senha: 'senha-nova-123' }).expect(204);
    await navegador().post('/api/auth/redefinir-senha', { token: antigo, senha: 'senha-do-intruso' }).expect(400);
  });
});

describe('cadastro com confirmação de e-mail', () => {
  it('responde igual para e-mail novo e já cadastrado, sem abrir sessão', async () => {
    const { email } = await novaConta();
    config.exigirEmailConfirmado = true;
    const novo = await navegador().post('/api/auth/cadastro', { nome: 'N', email: `novo-${Date.now()}@exemplo.test`, senha: SENHA }).expect(202);
    const antes = caixaDeSaida.length;
    const repetido = await navegador().post('/api/auth/cadastro', { nome: 'N', email, senha: 'outra-senha-1' }).expect(202);
    expect(repetido.body).toEqual(novo.body);
    expect(repetido.headers['set-cookie']).toBeUndefined();
    expect(novo.headers['set-cookie']).toBeUndefined();
    expect(caixaDeSaida.slice(antes)).toMatchObject([{ para: email, assunto: 'Você já tem uma conta' }]);
    // A conta existente não mudou.
    await navegador().post('/api/auth/login', { email, senha: SENHA }).expect(200);
  });
});

describe('token de renovação', () => {
  async function renovada() {
    const { email } = await novaConta();
    const login = await navegador().post('/api/auth/login', { email, senha: SENHA }).expect(200);
    const velho = renovacaoDe(login);
    const troca = await navegador().post('/api/auth/renovar').set('cookie', velho).expect(204);
    return { velho, novo: renovacaoDe(troca), email };
  }

  it('reapresentado logo em seguida (duas abas) não derruba a sessão', async () => {
    const { velho, novo } = await renovada();
    await navegador().post('/api/auth/renovar').set('cookie', velho).expect(401);
    await navegador().post('/api/auth/renovar').set('cookie', novo).expect(204);
  });

  it('reapresentado depois encerra a sessão', async () => {
    const { velho, novo, email } = await renovada();
    await db.sessao.updateMany({ where: { usuario: { email } }, data: { expiraEm: new Date(Date.now() + 29 * 86_400_000) } });
    await navegador().post('/api/auth/renovar').set('cookie', velho).expect(401);
    await navegador().post('/api/auth/renovar').set('cookie', novo).expect(401);
  });

  it('inventado com o número da sessão não derruba ninguém', async () => {
    const { novo, email } = await renovada();
    await db.sessao.updateMany({ where: { usuario: { email } }, data: { expiraEm: new Date(Date.now() + 29 * 86_400_000) } });
    const id = decodeURIComponent(novo.slice('renovacao='.length)).split('.')[0];
    await navegador().post('/api/auth/renovar').set('cookie', `renovacao=${id}.falso.falso`).expect(401);
    await navegador().post('/api/auth/renovar').set('cookie', novo).expect(204);
  });
});

describe('entradas que o banco recusa', () => {
  it('respondem 400 em vez de erro interno', async () => {
    const c = await contaComLavoura();
    await c.nav.put('/api/eu', { nome: 'a\u0000b' }).expect(400);
    await c.nav.get(`/api/propriedades/${c.p.id}/relatorios/despesas?safraId=%00`).expect(400);
    const despesa = { descricao: 'x', categoria: 'FERTILIZANTES', valor: '1', data: '2026-10-02' };
    await c.nav.post(`/api/safras/${c.s.id}/despesas`, { ...despesa, data: '0000-01-01' }).expect(400);
    await c.nav.get(`/api/propriedades/${c.p.id}/relatorios/despesas?de=0000-01-01`).expect(400);
  });
});

describe('espaço para arquivos', () => {
  it('é somado entre as propriedades do dono e tem limite', async () => {
    const c = await contaComLavoura();
    const d = await c.nav.post(`/api/safras/${c.s.id}/despesas`, { descricao: 'x', categoria: 'FERTILIZANTES', valor: '1', data: '2026-10-02' }).expect(201);
    const enviar = () =>
      c.nav.post(`/api/despesas/${d.body.id}/anexos?nome=n.pdf`)
        .set('content-type', 'application/pdf').send(Buffer.from('%PDF-1.4 teste') as never);
    config.cotaArquivos = 20;
    await enviar().expect(201);
    const cheio = await enviar().expect(409);
    expect(cheio.body.erro).toMatch(/espaço/);
  });
});
