import { reabrirSafraSchema, resumirSafra, safraSchema, safraTalhaoSchema, type Acao } from '@cafe/shared';
import { Router } from 'express';
import type { SafraTalhao } from '../generated/prisma/client';
import { exigirAcesso } from '../shared/acesso';
import { auditar } from '../shared/auditoria';
import { exigirLogin } from '../shared/auth';
import { db, type Transacao } from '../shared/db';
import { ErroApp, naoEncontrado } from '../shared/erros';

const resumo = (talhoes: SafraTalhao[]) =>
  resumirSafra(
    talhoes.map((t) => ({
      area: t.area.toString(),
      pes: t.pes,
      situacao: t.situacao,
      estimativaSacas: t.estimativaSacas?.toString() ?? null,
    })),
  );

function lerSafra(corpo: unknown) {
  const d = safraSchema.parse(corpo);
  return {
    ...d,
    inicio: new Date(d.inicio),
    fim: new Date(d.fim),
    inicioColheita: d.inicioColheita ? new Date(d.inicioColheita) : null,
    fimColheita: d.fimColheita ? new Date(d.fimColheita) : null,
  };
}

/**
 * Trava a linha da safra até o fim da transação, para que um encerramento simultâneo
 * não deixe passar uma alteração em safra encerrada.
 */
async function travarSafra(tx: Transacao, safraId: string) {
  await tx.$queryRaw`SELECT id FROM "Safra" WHERE id = ${safraId} FOR UPDATE`;
  return tx.safra.findUniqueOrThrow({ where: { id: safraId } });
}

async function travarSafraAberta(tx: Transacao, safraId: string) {
  const safra = await travarSafra(tx, safraId);
  if (safra.status === 'ENCERRADA') {
    throw new ErroApp(409, 'Safra encerrada. O proprietário precisa reabri-la antes de alterar.');
  }
  return safra;
}

async function safraComAcesso(usuarioId: string, safraId: string, acao: Acao) {
  const safra = await db.safra.findUnique({ where: { id: safraId } });
  if (!safra) throw naoEncontrado();
  const membro = await exigirAcesso(usuarioId, safra.propriedadeId, acao);
  return { safra, membro };
}

export function rotasSafras() {
  const rotas = Router();

  rotas.get('/propriedades/:id/safras', exigirLogin, async (req, res) => {
    const { propriedadeId } = await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_lavoura');
    const safras = await db.safra.findMany({
      where: { propriedadeId },
      include: { talhoes: true },
      orderBy: { inicio: 'desc' },
    });
    res.json(safras.map(({ talhoes, ...s }) => ({ ...s, resumo: resumo(talhoes) })));
  });

  rotas.post('/propriedades/:id/safras', exigirLogin, async (req, res) => {
    const { propriedadeId } = await exigirAcesso(req.usuarioId, String(req.params.id), 'editar_lavoura');
    const dados = lerSafra(req.body);
    const safra = await db.$transaction(async (tx) => {
      const criada = await tx.safra.create({ data: { ...dados, propriedadeId } });
      await auditar(tx, {
        propriedadeId, usuarioId: req.usuarioId, entidade: 'safra', registroId: criada.id, acao: 'criar', depois: criada,
      });
      return criada;
    });
    res.status(201).json(safra);
  });

  rotas.get('/safras/:id', exigirLogin, async (req, res) => {
    const { safra, membro } = await safraComAcesso(req.usuarioId, String(req.params.id), 'ver_lavoura');
    const talhoes = await db.safraTalhao.findMany({
      where: { safraId: safra.id },
      include: { talhao: { select: { nome: true, codigo: true } } },
      orderBy: { talhao: { codigo: 'asc' } },
    });
    res.json({ ...safra, talhoes, resumo: resumo(talhoes), perfil: membro.perfil, permissoes: membro.permissoes });
  });

  rotas.put('/safras/:id', exigirLogin, async (req, res) => {
    const { safra } = await safraComAcesso(req.usuarioId, String(req.params.id), 'editar_lavoura');
    const dados = lerSafra(req.body);
    const depois = await db.$transaction(async (tx) => {
      const antes = await travarSafraAberta(tx, safra.id);
      const atualizada = await tx.safra.update({ where: { id: safra.id }, data: dados });
      await auditar(tx, {
        propriedadeId: safra.propriedadeId, usuarioId: req.usuarioId, entidade: 'safra', registroId: safra.id,
        acao: 'editar', antes, depois: atualizada,
      });
      return atualizada;
    });
    res.json(depois);
  });

  rotas.post('/safras/:id/encerrar', exigirLogin, async (req, res) => {
    const { safra } = await safraComAcesso(req.usuarioId, String(req.params.id), 'encerrar_safra');
    await db.$transaction(async (tx) => {
      const atual = await travarSafra(tx, safra.id);
      if (atual.status !== 'ABERTA') throw new ErroApp(409, 'Só uma safra aberta pode ser encerrada.');
      await tx.safra.update({ where: { id: safra.id }, data: { status: 'ENCERRADA' } });
      await auditar(tx, {
        propriedadeId: safra.propriedadeId, usuarioId: req.usuarioId, entidade: 'safra', registroId: safra.id,
        acao: 'encerrar', antes: { status: atual.status }, depois: { status: 'ENCERRADA' },
      });
    });
    res.status(204).end();
  });

  rotas.post('/safras/:id/reabrir', exigirLogin, async (req, res) => {
    const { safra } = await safraComAcesso(req.usuarioId, String(req.params.id), 'encerrar_safra');
    const { motivo } = reabrirSafraSchema.parse(req.body);
    await db.$transaction(async (tx) => {
      const atual = await travarSafra(tx, safra.id);
      if (atual.status !== 'ENCERRADA') throw new ErroApp(409, 'A safra não está encerrada.');
      await tx.safra.update({ where: { id: safra.id }, data: { status: 'ABERTA' } });
      await auditar(tx, {
        propriedadeId: safra.propriedadeId, usuarioId: req.usuarioId, entidade: 'safra', registroId: safra.id,
        acao: 'reabrir', antes: { status: 'ENCERRADA' }, depois: { status: 'ABERTA' }, motivo,
      });
    });
    res.status(204).end();
  });

  rotas.put('/safras/:id/talhoes/:talhaoId', exigirLogin, async (req, res) => {
    const { safra } = await safraComAcesso(req.usuarioId, String(req.params.id), 'editar_lavoura');
    // O talhão precisa ser da mesma propriedade da safra.
    const talhao = await db.talhao.findFirst({
      where: { id: String(req.params.talhaoId), propriedadeId: safra.propriedadeId },
    });
    if (!talhao) throw naoEncontrado();
    const dados = safraTalhaoSchema.parse(req.body);
    const chave = { safraId_talhaoId: { safraId: safra.id, talhaoId: talhao.id } };
    const salvo = await db.$transaction(async (tx) => {
      await travarSafraAberta(tx, safra.id);
      const antes = await tx.safraTalhao.findUnique({ where: chave });
      if (!antes && talhao.arquivadoEm) throw new ErroApp(409, 'O talhão está arquivado.');
      const depois = await tx.safraTalhao.upsert({
        where: chave,
        create: { ...dados, safraId: safra.id, talhaoId: talhao.id },
        update: dados,
      });
      await auditar(tx, {
        propriedadeId: safra.propriedadeId, usuarioId: req.usuarioId, entidade: 'safraTalhao', registroId: depois.id,
        acao: antes ? 'editar' : 'criar', antes, depois,
      });
      return depois;
    });
    res.json(salvo);
  });

  rotas.delete('/safras/:id/talhoes/:talhaoId', exigirLogin, async (req, res) => {
    const { safra } = await safraComAcesso(req.usuarioId, String(req.params.id), 'editar_lavoura');
    await db.$transaction(async (tx) => {
      await travarSafraAberta(tx, safra.id);
      const antes = await tx.safraTalhao.findUnique({
        where: { safraId_talhaoId: { safraId: safra.id, talhaoId: String(req.params.talhaoId) } },
      });
      if (!antes) throw naoEncontrado();
      await tx.safraTalhao.delete({ where: { id: antes.id } });
      await auditar(tx, {
        propriedadeId: safra.propriedadeId, usuarioId: req.usuarioId, entidade: 'safraTalhao', registroId: antes.id,
        acao: 'excluir', antes,
      });
    });
    res.status(204).end();
  });

  return rotas;
}
