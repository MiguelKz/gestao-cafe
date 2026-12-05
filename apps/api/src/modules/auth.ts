import {
  cadastroSchema,
  esqueciSenhaSchema,
  loginSchema,
  perfilSchema,
  redefinirSenhaSchema,
  trocarSenhaSchema,
} from '@cafe/shared';
import bcrypt from 'bcrypt';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { abrirSessao, encerrarSessao, exigirLogin, exigirSessao, renovarSessao } from '../shared/auth';
import { config } from '../shared/config';
import { db } from '../shared/db';
import type { Enviar } from '../shared/email';
import { ErroApp } from '../shared/erros';
import { hashToken, novoToken } from '../shared/tokens';

const CUSTO = 12;
// Comparado quando o e-mail não existe, para o tempo de resposta não denunciar contas.
const HASH_FALSO = bcrypt.hashSync(novoToken(), CUSTO);
const publico = { id: true, nome: true, email: true, telefone: true, demonstracao: true, antecedenciaDias: true, avisosPorEmail: true, emailConfirmadoEm: true } as const;

export function rotasAuth(enviar: Enviar, limite: number) {
  /** Envia o link de confirmação. Falha de e-mail não impede o cadastro: dá para pedir de novo. */
  async function pedirConfirmacao(usuarioId: string, email: string) {
    const token = novoToken();
    await db.tokenEmail.create({
      data: { usuarioId, tokenHash: hashToken(token), expiraEm: new Date(Date.now() + 48 * 3_600_000) },
    });
    enviar({
      para: email,
      assunto: 'Confirme o seu e-mail',
      texto: `Para confirmar o seu e-mail, abra o link abaixo. Ele vale por 48 horas.\n\n${config.webUrl}/confirmar-email?token=${token}\n\nSe você não criou uma conta, ignore esta mensagem.`,
    }).catch((erro) => console.error('Falha ao enviar confirmação:', erro.message));
  }

  /** Trocada a senha, nenhum link pedido antes pode trocá-la de novo. */
  const anularLinksDeSenha = (tx: Pick<typeof db, 'tokenSenha'>, usuarioId: string) =>
    tx.tokenSenha.updateMany({ where: { usuarioId, usadoEm: null }, data: { usadoEm: new Date() } });

  function avisarContaExistente(email: string) {
    enviar({
      para: email,
      assunto: 'Você já tem uma conta',
      texto: `Alguém tentou criar uma conta com este e-mail, que já está cadastrado.\n\nSe foi você, entre em ${config.webUrl}/entrar ou crie uma senha nova em ${config.webUrl}/esqueci-senha\n\nSe não foi, ignore esta mensagem: nada mudou na sua conta.`,
    }).catch((erro) => console.error('Falha ao enviar aviso de conta existente:', erro.message));
  }

  const rotas = Router();
  const limitar = rateLimit({
    windowMs: 15 * 60_000,
    limit: limite,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { erro: 'Muitas tentativas. Aguarde alguns minutos.' },
  });

  rotas.post('/auth/cadastro', limitar, async (req, res) => {
    const { nome, email, senha } = cadastroSchema.parse(req.body);
    // A senha é processada antes da consulta, para o tempo de resposta não denunciar contas.
    const senhaHash = await bcrypt.hash(senha, CUSTO);
    const existente = await db.usuario.findUnique({ where: { email } });
    const usuario = existente
      ? null
      : await db.usuario.create({ data: { nome, email, senhaHash }, select: publico }).catch((erro) => {
          if (erro?.code === 'P2002') return null; // dois cadastros ao mesmo tempo
          throw erro;
        });
    if (usuario) await pedirConfirmacao(usuario.id, usuario.email);

    // Com confirmação de e-mail (produção), a resposta é a mesma exista ou não a conta:
    // quem tem o endereço descobre o resto na própria caixa de entrada.
    if (config.exigirEmailConfirmado) {
      if (!usuario) avisarContaExistente(email);
      return void res.status(202).json({ confirmarEmail: true });
    }
    if (!usuario) throw new ErroApp(409, 'Já existe uma conta com esse e-mail. Entre ou recupere a senha.');
    await abrirSessao(res, usuario.id);
    res.status(201).json(usuario);
  });

  rotas.post('/auth/login', limitar, async (req, res) => {
    const { email, senha } = loginSchema.parse(req.body);
    const usuario = await db.usuario.findUnique({ where: { email } });
    const confere = await bcrypt.compare(senha, usuario?.senhaHash ?? HASH_FALSO);
    if (!usuario || !confere) throw new ErroApp(401, 'E-mail ou senha incorretos.');
    await abrirSessao(res, usuario.id);
    res.json({ id: usuario.id, nome: usuario.nome, email: usuario.email });
  });

  rotas.post('/auth/renovar', async (req, res) => {
    await renovarSessao(req, res);
    res.status(204).end();
  });

  rotas.post('/auth/sair', async (req, res) => {
    await encerrarSessao(req, res);
    res.status(204).end();
  });

  rotas.post('/auth/esqueci-senha', limitar, async (req, res) => {
    const { email } = esqueciSenhaSchema.parse(req.body);
    const usuario = await db.usuario.findUnique({ where: { email } });
    if (usuario) {
      const token = novoToken();
      await db.tokenSenha.create({
        data: { usuarioId: usuario.id, tokenHash: hashToken(token), expiraEm: new Date(Date.now() + 3_600_000) },
      });
      // Sem esperar o envio: o tempo de resposta fica igual para e-mails cadastrados ou não.
      enviar({
        para: email,
        assunto: 'Redefinição de senha',
        texto: `Para criar uma nova senha, abra o link abaixo. Ele vale por 1 hora.\n\n${config.webUrl}/redefinir-senha?token=${token}\n\nSe você não pediu, ignore este e-mail.`,
      }).catch((erro) => console.error('Falha ao enviar e-mail de recuperação:', erro.message));
    }
    res.json({ mensagem: 'Se houver uma conta com esse e-mail, enviamos o link de redefinição.' });
  });

  rotas.post('/auth/redefinir-senha', limitar, async (req, res) => {
    const { token, senha } = redefinirSenhaSchema.parse(req.body);
    const senhaHash = await bcrypt.hash(senha, CUSTO);
    await db.$transaction(async (tx) => {
      const invalido = new ErroApp(400, 'Link inválido ou expirado. Peça um novo.');
      const registro = await tx.tokenSenha.findUnique({ where: { tokenHash: hashToken(token) } });
      if (!registro) throw invalido;
      const { count } = await tx.tokenSenha.updateMany({
        where: { id: registro.id, usadoEm: null, expiraEm: { gt: new Date() } },
        data: { usadoEm: new Date() },
      });
      if (count !== 1) throw invalido;
      // Quem abriu o link recebido por e-mail também comprovou o endereço.
      await tx.usuario.update({ where: { id: registro.usuarioId }, data: { senhaHash, emailConfirmadoEm: new Date() } });
      await anularLinksDeSenha(tx, registro.usuarioId);
      await tx.sessao.updateMany({
        where: { usuarioId: registro.usuarioId, revogadaEm: null },
        data: { revogadaEm: new Date() },
      });
    });
    res.status(204).end();
  });

  rotas.post('/auth/confirmar-email', limitar, async (req, res) => {
    const token = String(req.body?.token ?? '');
    await db.$transaction(async (tx) => {
      const registro = await tx.tokenEmail.findUnique({ where: { tokenHash: hashToken(token) } });
      const { count } = registro
        ? await tx.tokenEmail.updateMany({
            where: { id: registro.id, usadoEm: null, expiraEm: { gt: new Date() } },
            data: { usadoEm: new Date() },
          })
        : { count: 0 };
      if (!count) throw new ErroApp(400, 'Link inválido ou expirado. Entre na conta e peça um novo.');
      await tx.usuario.update({ where: { id: registro!.usuarioId }, data: { emailConfirmadoEm: new Date() } });
    });
    res.status(204).end();
  });

  rotas.post('/eu/reenviar-confirmacao', exigirSessao, limitar, async (req, res) => {
    const usuario = await db.usuario.findUniqueOrThrow({ where: { id: req.usuarioId } });
    if (!usuario.emailConfirmadoEm) await pedirConfirmacao(usuario.id, usuario.email);
    res.status(204).end();
  });

  rotas.get('/eu', exigirSessao, async (req, res) => {
    const usuario = await db.usuario.findUniqueOrThrow({ where: { id: req.usuarioId }, select: publico });
    res.json({ ...usuario, precisaConfirmarEmail: config.exigirEmailConfirmado && req.emailPendente });
  });

  rotas.put('/eu', exigirLogin, async (req, res) => {
    const dados = perfilSchema.parse(req.body);
    res.json(await db.usuario.update({ where: { id: req.usuarioId }, data: dados, select: publico }));
  });

  rotas.post('/eu/senha', exigirLogin, limitar, async (req, res) => {
    const { senhaAtual, senha } = trocarSenhaSchema.parse(req.body);
    const usuario = await db.usuario.findUniqueOrThrow({ where: { id: req.usuarioId } });
    // As contas de demonstração são compartilhadas; a senha delas não muda pela tela.
    if (usuario.demonstracao) throw new ErroApp(400, 'A conta de demonstração não troca a senha.');
    if (!(await bcrypt.compare(senhaAtual, usuario.senhaHash))) {
      throw new ErroApp(400, 'A senha atual não confere.');
    }
    await db.$transaction([
      db.usuario.update({ where: { id: usuario.id }, data: { senhaHash: await bcrypt.hash(senha, CUSTO) } }),
      anularLinksDeSenha(db, usuario.id),
      db.sessao.updateMany({
        where: { usuarioId: usuario.id, id: { not: req.sessaoId }, revogadaEm: null },
        data: { revogadaEm: new Date() },
      }),
    ]);
    res.status(204).end();
  });

  return rotas;
}
