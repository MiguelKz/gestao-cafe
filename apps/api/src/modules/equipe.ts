import { aceitarConviteSchema, conviteSchema, membroSchema } from '@cafe/shared';
import { Router } from 'express';
import { exigirAcesso } from '../shared/acesso';
import { auditar } from '../shared/auditoria';
import { exigirLogin, exigirSessao } from '../shared/auth';
import { config } from '../shared/config';
import { db } from '../shared/db';
import type { Enviar } from '../shared/email';
import { ErroApp, naoEncontrado } from '../shared/erros';
import { hashToken, novoToken } from '../shared/tokens';

const DIAS_CONVITE = 7;

export function rotasEquipe(enviar: Enviar) {
  const rotas = Router();

  rotas.get('/propriedades/:id/equipe', exigirLogin, async (req, res) => {
    const propriedadeId = String(req.params.id);
    await exigirAcesso(req.usuarioId, propriedadeId, 'gerir_equipe');
    const [membros, convites] = await Promise.all([
      db.membro.findMany({
        where: { propriedadeId },
        select: { id: true, perfil: true, permissoes: true, usuario: { select: { nome: true, email: true } } },
        orderBy: { usuario: { nome: 'asc' } },
      }),
      db.convite.findMany({
        where: { propriedadeId, aceitoEm: null, canceladoEm: null, expiraEm: { gt: new Date() } },
        select: { id: true, email: true, perfil: true, expiraEm: true },
        orderBy: { criadoEm: 'desc' },
      }),
    ]);
    res.json({ membros, convites });
  });

  rotas.post('/propriedades/:id/convites', exigirLogin, async (req, res) => {
    const propriedadeId = String(req.params.id);
    const { propriedade } = await exigirAcesso(req.usuarioId, propriedadeId, 'gerir_equipe');
    if (propriedade.demonstracao) throw new ErroApp(400, 'A propriedade de demonstração não envia convites.');
    const dados = conviteSchema.parse(req.body);
    if (await db.membro.findFirst({ where: { propriedadeId, usuario: { email: dados.email } } })) {
      throw new ErroApp(409, 'Essa pessoa já faz parte da equipe.');
    }
    const token = novoToken();
    const convite = await db.$transaction(async (tx) => {
      // Um convite novo invalida os anteriores para o mesmo e-mail.
      await tx.convite.updateMany({
        where: { propriedadeId, email: dados.email, aceitoEm: null, canceladoEm: null },
        data: { canceladoEm: new Date() },
      });
      const criado = await tx.convite.create({
        data: {
          ...dados,
          propriedadeId,
          tokenHash: hashToken(token),
          expiraEm: new Date(Date.now() + DIAS_CONVITE * 86_400_000),
        },
      });
      await auditar(tx, {
        propriedadeId, usuarioId: req.usuarioId, entidade: 'convite', registroId: criado.id, acao: 'criar', depois: dados,
      });
      return criado;
    });
    let enviado = true;
    try {
      await enviar({
        para: dados.email,
        assunto: `Convite para a propriedade ${propriedade.nome}`,
        texto: `Você foi convidado para acessar a propriedade ${propriedade.nome}.\n\nAbra o link e entre (ou crie a conta) com este e-mail:\n${config.webUrl}/convite?token=${token}\n\nO convite vale por ${DIAS_CONVITE} dias.`,
      });
    } catch (erro) {
      console.error('Falha ao enviar convite:', (erro as Error).message);
      enviado = false;
    }
    res.status(201).json({ id: convite.id, enviado });
  });

  rotas.delete('/propriedades/:id/convites/:conviteId', exigirLogin, async (req, res) => {
    const propriedadeId = String(req.params.id);
    await exigirAcesso(req.usuarioId, propriedadeId, 'gerir_equipe');
    const id = String(req.params.conviteId);
    await db.$transaction(async (tx) => {
      const { count } = await tx.convite.updateMany({
        where: { id, propriedadeId, aceitoEm: null, canceladoEm: null },
        data: { canceladoEm: new Date() },
      });
      if (!count) throw naoEncontrado();
      await auditar(tx, { propriedadeId, usuarioId: req.usuarioId, entidade: 'convite', registroId: id, acao: 'cancelar' });
    });
    res.status(204).end();
  });

  rotas.post('/convites/aceitar', exigirSessao, async (req, res) => {
    const { token } = aceitarConviteSchema.parse(req.body);
    const usuario = await db.usuario.findUniqueOrThrow({ where: { id: req.usuarioId } });
    const propriedadeId = await db.$transaction(async (tx) => {
      const invalido = new ErroApp(400, 'Convite inválido, usado ou expirado. Peça um novo.');
      const convite = await tx.convite.findUnique({ where: { tokenHash: hashToken(token) } });
      if (!convite) throw invalido;
      if (convite.email !== usuario.email) {
        throw new ErroApp(403, 'Este convite foi enviado para outro e-mail. Entre com a conta convidada.');
      }
      const { count } = await tx.convite.updateMany({
        where: { id: convite.id, aceitoEm: null, canceladoEm: null, expiraEm: { gt: new Date() } },
        data: { aceitoEm: new Date() },
      });
      if (!count) throw invalido;
      // O convite chegou por e-mail e é para este endereço: está comprovado.
      await tx.usuario.update({ where: { id: usuario.id }, data: { emailConfirmadoEm: usuario.emailConfirmadoEm ?? new Date() } });
      const membro = await tx.membro.create({
        data: {
          usuarioId: usuario.id,
          propriedadeId: convite.propriedadeId,
          perfil: convite.perfil,
          permissoes: convite.permissoes,
        },
      });
      await auditar(tx, {
        propriedadeId: convite.propriedadeId, usuarioId: usuario.id, entidade: 'membro', registroId: membro.id,
        acao: 'aceitar', depois: membro,
      });
      return convite.propriedadeId;
    });
    res.json({ propriedadeId });
  });

  async function membroEditavel(propriedadeId: string, membroId: string) {
    const membro = await db.membro.findFirst({ where: { id: membroId, propriedadeId } });
    if (!membro) throw naoEncontrado();
    if (membro.perfil === 'PROPRIETARIO') throw new ErroApp(400, 'O proprietário não pode ser alterado nem removido.');
    return membro;
  }

  rotas.put('/propriedades/:id/membros/:membroId', exigirLogin, async (req, res) => {
    const propriedadeId = String(req.params.id);
    await exigirAcesso(req.usuarioId, propriedadeId, 'gerir_equipe');
    const antes = await membroEditavel(propriedadeId, String(req.params.membroId));
    const dados = membroSchema.parse(req.body);
    await db.$transaction(async (tx) => {
      const depois = await tx.membro.update({ where: { id: antes.id }, data: dados });
      await auditar(tx, {
        propriedadeId, usuarioId: req.usuarioId, entidade: 'membro', registroId: antes.id, acao: 'editar', antes, depois,
      });
    });
    res.status(204).end();
  });

  rotas.delete('/propriedades/:id/membros/:membroId', exigirLogin, async (req, res) => {
    const propriedadeId = String(req.params.id);
    await exigirAcesso(req.usuarioId, propriedadeId, 'gerir_equipe');
    const antes = await membroEditavel(propriedadeId, String(req.params.membroId));
    await db.$transaction(async (tx) => {
      await tx.membro.delete({ where: { id: antes.id } });
      await auditar(tx, {
        propriedadeId, usuarioId: req.usuarioId, entidade: 'membro', registroId: antes.id, acao: 'excluir', antes,
      });
    });
    res.status(204).end();
  });

  return rotas;
}
