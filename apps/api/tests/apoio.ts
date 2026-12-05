import request from 'supertest';
import { criarApp } from '../src/app';
import type { Mensagem } from '../src/shared/email';
import type { AvisoPush } from '../src/shared/push';

export const caixaDeSaida: Mensagem[] = [];
export const pushes: (AvisoPush & { endpoint: string })[] = [];
export const respostasDePush = new Map<string, number>();
export const google = {
  documento: async (_pedido: { codigo: string; verificador: string }): Promise<string> => {
    throw new Error('sem Google nos testes');
  },
};
export const respostasDeFora = {
  resposta: async (_url: string): Promise<unknown> => {
    throw new Error('sem rede nos testes');
  },
};
export const app = criarApp({
  enviar: async (m) => {
    caixaDeSaida.push(m);
  },
  limiteAuth: 10_000,
  trocarCodigo: async (pedido) => google.documento(pedido),
  enviarPush: async (inscricao, aviso) => {
    pushes.push({ endpoint: inscricao.endpoint, ...aviso });
    const erro = respostasDePush.get(inscricao.endpoint);
    if (erro) throw Object.assign(new Error('recusado'), { statusCode: erro });
  },
  buscarJson: async (url) => respostasDeFora.resposta(url),
});

export const tokenDoUltimoEmail = (para: string) =>
  [...caixaDeSaida].reverse().find((m) => m.para === para)!.texto.match(/token=([\w-]+)/)![1]!;

/** Cliente com cookies próprios, como um navegador. */
export function navegador() {
  const agente = request.agent(app);
  const enviar = (metodo: 'post' | 'put' | 'delete', url: string, corpo?: object) =>
    agente[metodo](url).set('x-requisicao', 'web').send(corpo);
  return {
    get: (url: string) => agente.get(url),
    post: (url: string, corpo?: object) => enviar('post', url, corpo),
    put: (url: string, corpo?: object) => enviar('put', url, corpo),
    delete: (url: string) => enviar('delete', url),
  };
}

let contador = 0;
export async function novaConta(nome = 'Pessoa') {
  const email = `${nome.toLowerCase()}${++contador}-${Date.now()}@exemplo.test`;
  const nav = navegador();
  const r = await nav.post('/api/auth/cadastro', { nome, email, senha: 'senha-de-teste-1' });
  // Com confirmação de e-mail, o cadastro não abre sessão: é preciso entrar.
  if (r.status === 202) await nav.post('/api/auth/login', { email, senha: 'senha-de-teste-1' }).expect(200);
  else if (r.status !== 201) throw new Error('cadastro falhou: ' + r.status);
  return { nav, email };
}

export const propriedade = {
  nome: 'Fazenda de Teste', nomeProprietario: 'Teste', municipio: 'Patrocínio', uf: 'MG',
  areaTotal: '50', areaCafe: '30',
};
export const talhao = { nome: 'Talhão 01', codigo: 'T01', area: '10', variedade: 'Mundo Novo', pes: 40000 };
export const safra = { nome: '2026/27', inicio: '2026-09-01', fim: '2027-08-31', status: 'ABERTA' };

export async function contaComLavoura() {
  const dono = await novaConta('Dono');
  const p = (await dono.nav.post('/api/propriedades', propriedade).expect(201)).body;
  const t = (await dono.nav.post(`/api/propriedades/${p.id}/talhoes`, talhao).expect(201)).body;
  const s = (await dono.nav.post(`/api/propriedades/${p.id}/safras`, safra).expect(201)).body;
  return { ...dono, p, t, s };
}

export async function convidar(
  dono: Awaited<ReturnType<typeof contaComLavoura>>,
  perfil: 'GERENTE' | 'OPERADOR',
  permissoes: string[] = [],
) {
  const pessoa = await novaConta(perfil);
  await dono.nav.post(`/api/propriedades/${dono.p.id}/convites`, { email: pessoa.email, perfil, permissoes }).expect(201);
  await pessoa.nav.post('/api/convites/aceitar', { token: tokenDoUltimoEmail(pessoa.email) }).expect(200);
  return pessoa;
}
