import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from './config';
import { db } from './db';
import { ErroApp } from './erros';
import { hashToken, novoToken } from './tokens';

const MINUTOS_ACESSO = 15;
const DIAS_SESSAO = 30;
const CAMINHO_RENOVACAO = '/api/auth';
const opcoesCookie = { httpOnly: true, sameSite: 'strict' as const, secure: config.producao };

declare global {
  namespace Express {
    interface Request {
      usuarioId: string;
      sessaoId: string;
      emailPendente: boolean;
    }
  }
}

const validade = () => new Date(Date.now() + DIAS_SESSAO * 86_400_000);
/** Duas abas podem renovar quase juntas: dentro deste prazo o token anterior não conta como cópia. */
const TOLERANCIA_MS = 30_000;

// O token de renovação leva o número da sessão, assinado. Assim um token já trocado ainda é
// reconhecido como nosso, e o reaparecimento dele denuncia que há duas cópias em uso.
const assinar = (dados: string) => createHmac('sha256', config.jwtSecret).update(`renovacao:${dados}`).digest('base64url');
function novoTokenDeRenovacao(sessaoId: string) {
  const dados = `${sessaoId}.${novoToken()}`;
  return `${dados}.${assinar(dados)}`;
}
function sessaoAssinada(token: string) {
  const [id, aleatorio, assinatura, ...resto] = token.split('.');
  if (!id || !aleatorio || !assinatura || resto.length) return null;
  const esperada = Buffer.from(assinar(`${id}.${aleatorio}`));
  const recebida = Buffer.from(assinatura);
  return esperada.length === recebida.length && timingSafeEqual(esperada, recebida) ? id : null;
}

function gravarCookies(res: Response, usuarioId: string, sessaoId: string, renovacao: string) {
  const acesso = jwt.sign({ sid: sessaoId }, config.jwtSecret, {
    subject: usuarioId,
    expiresIn: `${MINUTOS_ACESSO}m`,
    algorithm: 'HS256',
  });
  res.cookie('acesso', acesso, { ...opcoesCookie, path: '/', maxAge: MINUTOS_ACESSO * 60_000 });
  res.cookie('renovacao', renovacao, {
    ...opcoesCookie,
    path: CAMINHO_RENOVACAO,
    maxAge: DIAS_SESSAO * 86_400_000,
  });
}

export async function abrirSessao(res: Response, usuarioId: string) {
  const id = randomUUID();
  const renovacao = novoTokenDeRenovacao(id);
  const sessao = await db.sessao.create({
    data: { id, usuarioId, tokenHash: hashToken(renovacao), expiraEm: validade() },
  });
  gravarCookies(res, usuarioId, sessao.id, renovacao);
}

/** Um token já trocado reapareceu: a sessão foi copiada, então ela é encerrada. */
async function encerrarSeForReuso(token: string) {
  const id = sessaoAssinada(token);
  if (!id) return;
  // expiraEm é regravado a cada troca, então dele sai o momento da última.
  const trocadaAntesDe = new Date(Date.now() + DIAS_SESSAO * 86_400_000 - TOLERANCIA_MS);
  const { count } = await db.sessao.updateMany({
    where: { id, revogadaEm: null, expiraEm: { lt: trocadaAntesDe } },
    data: { revogadaEm: new Date() },
  });
  if (count) await db.inscricaoPush.deleteMany({ where: { sessaoId: id } });
}

/** Troca o token de renovação a cada uso. O token antigo deixa de valer. */
export async function renovarSessao(req: Request, res: Response) {
  const falha = new ErroApp(401, 'Sessão expirada. Entre novamente.');
  const atual: string | undefined = req.cookies?.renovacao;
  if (!atual) throw falha;
  const sessao = await db.sessao.findUnique({ where: { tokenHash: hashToken(atual) } });
  if (!sessao) {
    await encerrarSeForReuso(atual);
    throw falha;
  }
  if (sessao.revogadaEm || sessao.expiraEm < new Date()) throw falha;
  const proximo = novoTokenDeRenovacao(sessao.id);
  const { count } = await db.sessao.updateMany({
    where: { id: sessao.id, tokenHash: sessao.tokenHash, revogadaEm: null },
    data: { tokenHash: hashToken(proximo), expiraEm: validade() },
  });
  if (count !== 1) throw falha;
  gravarCookies(res, sessao.usuarioId, sessao.id, proximo);
}

export async function encerrarSessao(req: Request, res: Response) {
  const token: string | undefined = req.cookies?.renovacao;
  if (token) {
    // Sair também desliga as notificações deste aparelho.
    await db.inscricaoPush.deleteMany({ where: { sessao: { tokenHash: hashToken(token) } } });
    await db.sessao.updateMany({ where: { tokenHash: hashToken(token) }, data: { revogadaEm: new Date() } });
  }
  res.clearCookie('acesso', { ...opcoesCookie, path: '/' });
  res.clearCookie('renovacao', { ...opcoesCookie, path: CAMINHO_RENOVACAO });
}

/** Sessão válida, mesmo sem e-mail confirmado. */
export const exigirSessao: RequestHandler = async (req, _res, next) => {
  const falha = new ErroApp(401, 'Entre na sua conta para continuar.');
  let dados: jwt.JwtPayload;
  try {
    dados = jwt.verify(req.cookies?.acesso ?? '', config.jwtSecret, { algorithms: ['HS256'] }) as jwt.JwtPayload;
  } catch {
    throw falha;
  }
  const sessao = await db.sessao.findUnique({
    where: { id: String(dados.sid) },
    include: { usuario: { select: { emailConfirmadoEm: true, demonstracao: true } } },
  });
  if (!sessao || sessao.revogadaEm || sessao.usuarioId !== dados.sub) throw falha;
  req.usuarioId = sessao.usuarioId;
  req.sessaoId = sessao.id;
  req.emailPendente = !sessao.usuario.emailConfirmadoEm && !sessao.usuario.demonstracao;
  next();
};

export const exigirLogin: RequestHandler = async (req, res, next) => {
  await exigirSessao(req, res, () => {
    if (config.exigirEmailConfirmado && req.emailPendente) {
      throw new ErroApp(403, 'Confirme o seu e-mail para continuar. Veja o link que enviamos.');
    }
    next();
  });
};

/**
 * Proteção contra CSRF, além do cookie SameSite=Strict: alterações exigem um cabeçalho
 * que um formulário de outro site não consegue enviar e, se houver Origin, o da própria aplicação.
 */
export const protegerCsrf: RequestHandler = (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origem = req.get('origin');
  if (req.get('x-requisicao') !== 'web' || (origem && origem !== config.webUrl)) {
    throw new ErroApp(403, 'Requisição recusada.');
  }
  next();
};
