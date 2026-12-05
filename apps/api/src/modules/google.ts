/**
 * Entrar com Google: fluxo de código de autorização com PKCE, todo pelo servidor.
 * Nenhum script do Google é carregado nas páginas.
 */
import bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import { Router, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { abrirSessao } from '../shared/auth';
import { config } from '../shared/config';
import { db } from '../shared/db';
import type { TrocarCodigo } from '../shared/google';
import { novoToken } from '../shared/tokens';

const COOKIE = 'google';
const retorno = () => `${config.webUrl}/api/auth/google/retorno`;
// "lax" e não "strict": a volta do Google é uma navegação vinda de outro site.
const opcoesCookie = { httpOnly: true, sameSite: 'lax' as const, secure: config.producao, path: '/api/auth/google' };
// Chave própria, para este cookie nunca valer como token de acesso.
const chave = () => `google:${config.jwtSecret}`;

const identidadeSchema = z.object({
  iss: z.enum(['https://accounts.google.com', 'accounts.google.com']),
  aud: z.string(),
  exp: z.number(),
  nonce: z.string(),
  sub: z.string().min(1),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  email_verified: z.literal(true),
  name: z.string().optional(),
  hd: z.string().optional(),
});
type Identidade = z.infer<typeof identidadeSchema>;

/** Caminho dentro do sistema. Como vai sempre depois do endereço do site, não leva a outro. */
const caminho = (v: unknown) => (typeof v === 'string' && v.startsWith('/') && v.length <= 300 ? v : '/propriedades');

/**
 * Conta da pessoa identificada pelo Google, criando se preciso.
 * Devolve null quando o e-mail já tem conta e o Google não garante quem é o dono dele hoje.
 */
async function contaDe(g: Identidade): Promise<string | null> {
  const vinculada = await db.usuario.findUnique({ where: { googleId: g.sub } });
  if (vinculada) return vinculada.id;

  const existente = await db.usuario.findUnique({ where: { email: g.email } });
  if (!existente) {
    const criada = await db.usuario.create({
      data: {
        nome: g.name?.trim().slice(0, 120) || g.email.split('@')[0]!,
        email: g.email,
        googleId: g.sub,
        // Sem senha conhecida; "Esqueci a senha" cria uma quando a pessoa quiser.
        senhaHash: await bcrypt.hash(novoToken(), 12),
        emailConfirmadoEm: new Date(),
      },
    });
    return criada.id;
  }

  // O Google só é a autoridade sobre endereços @gmail.com e de domínios que ele administra.
  const garantido = g.email.endsWith('@gmail.com') || !!g.hd;
  if (!garantido || existente.demonstracao || existente.googleId) return null;

  if (existente.emailConfirmadoEm) {
    await db.usuario.update({ where: { id: existente.id }, data: { googleId: g.sub } });
  } else {
    // Quem criou a conta nunca provou ser dono do e-mail, e pode não ser a pessoa que entrou agora:
    // a senha antiga, as sessões e os links pendentes deixam de valer.
    const senhaHash = await bcrypt.hash(novoToken(), 12);
    await db.$transaction([
      db.usuario.update({ where: { id: existente.id }, data: { googleId: g.sub, senhaHash, emailConfirmadoEm: new Date() } }),
      db.sessao.updateMany({ where: { usuarioId: existente.id, revogadaEm: null }, data: { revogadaEm: new Date() } }),
      db.inscricaoPush.deleteMany({ where: { sessao: { usuarioId: existente.id } } }),
      db.tokenSenha.updateMany({ where: { usuarioId: existente.id, usadoEm: null }, data: { usadoEm: new Date() } }),
    ]);
  }
  return existente.id;
}

export function rotasGoogle(trocar: TrocarCodigo, limite: number) {
  const rotas = Router();
  const limitar = rateLimit({
    windowMs: 15 * 60_000, limit: limite, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { erro: 'Muitas tentativas. Aguarde alguns minutos.' },
  });
  const falhar = (res: Response, motivo: 'google' | 'google-email') => res.redirect(`${config.webUrl}/entrar?erro=${motivo}`);

  rotas.get('/auth/provedores', (_req, res) => {
    res.json({ google: !!config.google });
  });

  rotas.get('/auth/google', limitar, (req, res) => {
    if (!config.google) return falhar(res, 'google');
    const estado = novoToken();
    const nonce = novoToken();
    const verificador = novoToken();
    res.cookie(COOKIE, jwt.sign({ estado, nonce, verificador, voltar: caminho(req.query.voltar) }, chave(), { expiresIn: '10m' }), {
      ...opcoesCookie,
      maxAge: 10 * 60_000,
    });
    const destino = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    destino.search = new URLSearchParams({
      response_type: 'code',
      client_id: config.google.clientId,
      redirect_uri: retorno(),
      scope: 'openid email profile',
      state: estado,
      nonce,
      code_challenge: createHash('sha256').update(verificador).digest('base64url'),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();
    res.redirect(destino.toString());
  });

  rotas.get('/auth/google/retorno', limitar, async (req, res) => {
    res.clearCookie(COOKIE, opcoesCookie);
    try {
      if (!config.google) throw new Error('não configurado');
      const pedido = jwt.verify(req.cookies?.[COOKIE] ?? '', chave(), { algorithms: ['HS256'] }) as jwt.JwtPayload;
      // O estado amarra a volta ao navegador que começou: ninguém entra com o código de outra pessoa.
      if (typeof req.query.code !== 'string' || req.query.state !== pedido.estado) throw new Error('volta inválida');
      const documento = await trocar({
        codigo: req.query.code,
        verificador: String(pedido.verificador),
        retorno: retorno(),
        ...config.google,
      });
      // Veio direto do Google por HTTPS, em troca do nosso segredo: dispensa conferir a assinatura
      // (OpenID Connect Core, 3.1.3.7). Destinatário, validade e nonce são conferidos.
      const g = identidadeSchema.parse(jwt.decode(documento));
      if (g.aud !== config.google.clientId || g.exp * 1000 < Date.now() || g.nonce !== pedido.nonce) {
        throw new Error('documento não é para este pedido');
      }
      const usuarioId = await contaDe(g);
      if (!usuarioId) return falhar(res, 'google-email');
      await abrirSessao(res, usuarioId);
      res.redirect(config.webUrl + caminho(pedido.voltar));
    } catch (erro) {
      console.error('Falha no login com Google:', (erro as Error).message);
      falhar(res, 'google');
    }
  });

  return rotas;
}
