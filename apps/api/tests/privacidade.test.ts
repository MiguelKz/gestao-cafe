import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { s3 } from '../src/shared/arquivos';
import { config } from '../src/shared/config';
import { db } from '../src/shared/db';
import type { Mensagem } from '../src/shared/email';
import { enviarResumos } from '../src/shared/resumo';
import { contaComLavoura, convidar, navegador, novaConta, tokenDoUltimoEmail } from './apoio';

afterAll(() => db.$disconnect());
afterEach(() => {
  config.exigirEmailConfirmado = false;
});

const senha = 'senha-de-teste-1';

describe('confirmação de e-mail', () => {
  it('quando exigida, só libera o sistema depois de abrir o link', async () => {
    config.exigirEmailConfirmado = true;
    const { nav, email } = await novaConta('Nova');
    expect((await nav.get('/api/eu').expect(200)).body.precisaConfirmarEmail).toBe(true);
    await nav.get('/api/propriedades').expect(403);
    await nav.get('/api/eu/exportar').expect(200);
    const token = tokenDoUltimoEmail(email);
    await navegador().post('/api/auth/confirmar-email', { token }).expect(204);
    await navegador().post('/api/auth/confirmar-email', { token }).expect(400);
    await nav.get('/api/propriedades').expect(200);
  });

  it('aceitar um convite também comprova o endereço', async () => {
    const c = await contaComLavoura();
    config.exigirEmailConfirmado = true;
    await db.usuario.updateMany({ where: { email: c.email }, data: { emailConfirmadoEm: new Date() } });
    const gerente = await convidar(c, 'GERENTE');
    await gerente.nav.get(`/api/propriedades/${c.p.id}`).expect(200);
  });
});

describe('dados pessoais', () => {
  it('exporta o que é da pessoa, sem a senha e sem dados de terceiros', async () => {
    const c = await contaComLavoura();
    const outro = await contaComLavoura();
    const r = await c.nav.get('/api/eu/exportar').expect(200);
    expect(r.headers['content-disposition']).toContain('meus-dados.json');
    expect(r.body.conta.email).toBe(c.email);
    expect(r.body.propriedades).toHaveLength(1);
    expect(r.text).not.toContain('senhaHash');
    expect(r.text).not.toContain(outro.email);
    const gerente = await convidar(c, 'GERENTE');
    expect((await gerente.nav.get('/api/eu/exportar')).body.propriedades).toHaveLength(0);
  });

  it('excluir a conta exige senha e confirmação, apaga as propriedades próprias e anonimiza', async () => {
    const c = await contaComLavoura();
    const gerente = await convidar(c, 'GERENTE', ['EDITAR_LAVOURA']);
    const base = { senha, confirmacao: 'EXCLUIR' };
    await c.nav.post('/api/eu/excluir', { ...base, senha: 'errada-1234' }).expect(400);
    await c.nav.post('/api/eu/excluir', { ...base, confirmacao: 'sim' }).expect(400);
    expect((await c.nav.get('/api/eu/exclusao')).body.propriedadesQueSeraoApagadas).toHaveLength(1);
    await c.nav.post('/api/eu/excluir', base).expect(409);
    const id = (await db.usuario.findUniqueOrThrow({ where: { email: c.email } })).id;
    await c.nav.post('/api/eu/excluir', { ...base, excluirPropriedades: true }).expect(204);

    expect(await db.propriedade.findUnique({ where: { id: c.p.id } })).toBeNull();
    const restou = await db.usuario.findUniqueOrThrow({ where: { id } });
    expect(restou).toMatchObject({ nome: 'Conta excluída', telefone: null });
    expect(restou.email).not.toBe(c.email);
    await navegador().post('/api/auth/login', { email: c.email, senha }).expect(401);
    await gerente.nav.get(`/api/propriedades/${c.p.id}`).expect(404);
  });

  it('quem não é dono sai sem apagar a propriedade dos outros', async () => {
    const c = await contaComLavoura();
    const gerente = await convidar(c, 'GERENTE', ['EDITAR_LAVOURA']);
    await gerente.nav.put(`/api/safras/${c.s.id}/talhoes/${c.t.id}`, { area: '5', variedade: 'X', situacao: 'PRODUCAO' }).expect(200);
    await gerente.nav.post('/api/eu/excluir', { senha, confirmacao: 'EXCLUIR' }).expect(204);
    await c.nav.get(`/api/propriedades/${c.p.id}`).expect(200);
    const historico = (await c.nav.get(`/api/propriedades/${c.p.id}/historico`)).body.itens;
    expect(JSON.stringify(historico)).not.toContain(gerente.email);
    expect(historico.some((h: { usuario: { nome: string } }) => h.usuario.nome === 'Conta excluída')).toBe(true);
  });

  it('remove a identificação de um funcionário, inclusive do histórico', async () => {
    const c = await contaComLavoura();
    const f = (await c.nav.post(`/api/propriedades/${c.p.id}/funcionarios`, { nome: 'Fulano de Tal', funcao: 'Tratorista', contratacao: 'HORISTA' })).body;
    await c.nav.post(`/api/funcionarios/${f.id}/anonimizar`).expect(409);
    await c.nav.post(`/api/funcionarios/${f.id}/arquivar`).expect(204);
    await (await convidar(c, 'GERENTE', ['EDITAR_OPERACAO'])).nav.post(`/api/funcionarios/${f.id}/anonimizar`).expect(403);
    await c.nav.post(`/api/funcionarios/${f.id}/anonimizar`).expect(204);
    const tudo = JSON.stringify([
      (await c.nav.get(`/api/propriedades/${c.p.id}/historico`)).body,
      (await c.nav.get(`/api/propriedades/${c.p.id}/funcionarios?arquivados=1`)).body,
    ]);
    expect(tudo).not.toContain('Fulano');
  });
});

describe('resumo por e-mail', () => {
  it('vai uma vez por dia, só para quem pediu', async () => {
    await db.usuario.updateMany({ data: { avisosPorEmail: false } });
    const c = await contaComLavoura();
    await c.nav.post(`/api/safras/${c.s.id}/atividades`, { nome: 'Roçar', tipo: 'ROCAGEM', data: '2020-01-01' }).expect(201);
    await db.usuario.updateMany({ where: { email: c.email }, data: { emailConfirmadoEm: new Date() } });
    const enviados: Mensagem[] = [];
    const enviar = async (m: Mensagem) => void enviados.push(m);
    const meioDia = new Date('2026-12-03T15:00:00Z');
    expect(await enviarResumos(enviar, meioDia)).toBe(0);
    await c.nav.put('/api/eu', { nome: 'Dono', avisosPorEmail: true }).expect(200);
    expect(await enviarResumos(enviar, new Date('2026-12-03T07:00:00Z'))).toBe(0);
    expect(await enviarResumos(enviar, meioDia)).toBe(1);
    expect(await enviarResumos(enviar, meioDia)).toBe(0);
    expect(enviados[0]).toMatchObject({ para: c.email });
    expect(enviados[0]!.texto).toContain('Atrasada: Roçar');
  });
});

// Só roda quando há um servidor S3 de teste (ver README).
describe.skipIf(!process.env.S3_TESTE_ENDPOINT)('armazenamento S3', () => {
  it('grava, lê e apaga com assinatura válida', async () => {
    const opcoes = {
      endpoint: process.env.S3_TESTE_ENDPOINT!, bucket: process.env.S3_TESTE_BUCKET!,
      accessKey: process.env.S3_TESTE_ACCESS_KEY!, secretKey: process.env.S3_TESTE_SECRET_KEY!, region: 'us-east-1',
    };
    const armazenamento = s3(opcoes);
    const id = randomUUID();
    const conteudo = Buffer.from([1, 2, 3, 0, 255]);
    await armazenamento.salvar(id, conteudo);
    expect((await armazenamento.ler(id)).equals(conteudo)).toBe(true);
    await expect(s3({ ...opcoes, secretKey: 'errada' }).ler(id)).rejects.toThrow('403');
    await armazenamento.apagar(id);
    await expect(armazenamento.ler(id)).rejects.toThrow('404');
  });
});
