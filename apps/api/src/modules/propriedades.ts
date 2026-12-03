import { pode, propriedadeSchema, talhaoSchema } from '@cafe/shared';
import { Router } from 'express';
import type { Perfil, Propriedade } from '../generated/prisma/client';
import { exigirAcesso } from '../shared/acesso';
import { auditar } from '../shared/auditoria';
import { exigirLogin } from '../shared/auth';
import { db } from '../shared/db';
import { ErroApp, naoEncontrado } from '../shared/erros';

/** O operador recebe só a identificação da propriedade, sem dados administrativos. */
function visaoDaPropriedade(p: Propriedade, perfil: Perfil, permissoes: string[]) {
  const identificacao = {
    id: p.id,
    nome: p.nome,
    municipio: p.municipio,
    uf: p.uf,
    demonstracao: p.demonstracao,
    arquivadaEm: p.arquivadaEm,
  };
  return { ...(perfil === 'OPERADOR' ? identificacao : p), perfil, permissoes };
}

export function rotasPropriedades() {
  const rotas = Router();

  rotas.get('/propriedades', exigirLogin, async (req, res) => {
    const arquivadas = req.query.arquivadas === '1';
    const membros = await db.membro.findMany({
      where: { usuarioId: req.usuarioId, propriedade: { arquivadaEm: arquivadas ? { not: null } : null } },
      include: { propriedade: true },
      orderBy: { propriedade: { nome: 'asc' } },
    });
    res.json(membros.map((m) => visaoDaPropriedade(m.propriedade, m.perfil, m.permissoes)));
  });

  rotas.post('/propriedades', exigirLogin, async (req, res) => {
    const dados = propriedadeSchema.parse(req.body);
    const usuario = await db.usuario.findUniqueOrThrow({ where: { id: req.usuarioId } });
    const criada = await db.$transaction(async (tx) => {
      const propriedade = await tx.propriedade.create({
        data: {
          ...dados,
          // Conta de demonstração nunca cria dados que pareçam reais.
          demonstracao: usuario.demonstracao,
          membros: { create: { usuarioId: usuario.id, perfil: 'PROPRIETARIO' } },
        },
      });
      await auditar(tx, {
        propriedadeId: propriedade.id, usuarioId: usuario.id, entidade: 'propriedade', registroId: propriedade.id,
        acao: 'criar', depois: propriedade,
      });
      return propriedade;
    });
    res.status(201).json(visaoDaPropriedade(criada, 'PROPRIETARIO', []));
  });

  rotas.get('/propriedades/:id', exigirLogin, async (req, res) => {
    const membro = await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_propriedade');
    const visao = visaoDaPropriedade(membro.propriedade, membro.perfil, membro.permissoes);
    if (!pode(membro.perfil, membro.permissoes, 'ver_lavoura')) return void res.json(visao);
    const resumo = await db.talhao.aggregate({
      where: { propriedadeId: membro.propriedadeId, arquivadoEm: null },
      _count: true,
      _sum: { area: true, pes: true },
    });
    res.json({
      ...visao,
      resumo: { talhoes: resumo._count, areaTalhoes: resumo._sum.area, pesTalhoes: resumo._sum.pes },
    });
  });

  rotas.put('/propriedades/:id', exigirLogin, async (req, res) => {
    const { propriedade: antes } = await exigirAcesso(req.usuarioId, String(req.params.id), 'editar_propriedade');
    if (antes.arquivadaEm) throw new ErroApp(409, 'Restaure a propriedade antes de editar.');
    const dados = propriedadeSchema.parse(req.body);
    const depois = await db.$transaction(async (tx) => {
      const atualizada = await tx.propriedade.update({ where: { id: antes.id }, data: dados });
      await auditar(tx, {
        propriedadeId: antes.id, usuarioId: req.usuarioId, entidade: 'propriedade', registroId: antes.id,
        acao: 'editar', antes, depois: atualizada,
      });
      return atualizada;
    });
    res.json(depois);
  });

  for (const acao of ['arquivar', 'restaurar'] as const) {
    rotas.post(`/propriedades/:id/${acao}`, exigirLogin, async (req, res) => {
      const { propriedadeId } = await exigirAcesso(req.usuarioId, String(req.params.id), 'editar_propriedade');
      await db.$transaction(async (tx) => {
        await tx.propriedade.update({
          where: { id: propriedadeId },
          data: { arquivadaEm: acao === 'arquivar' ? new Date() : null },
        });
        await auditar(tx, {
          propriedadeId, usuarioId: req.usuarioId, entidade: 'propriedade', registroId: propriedadeId, acao,
        });
      });
      res.status(204).end();
    });
  }

  rotas.get('/propriedades/:id/talhoes', exigirLogin, async (req, res) => {
    const { propriedadeId } = await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_lavoura');
    res.json(
      await db.talhao.findMany({
        where: { propriedadeId, arquivadoEm: req.query.arquivados === '1' ? { not: null } : null },
        orderBy: { codigo: 'asc' },
      }),
    );
  });

  rotas.post('/propriedades/:id/talhoes', exigirLogin, async (req, res) => {
    const { propriedadeId } = await exigirAcesso(req.usuarioId, String(req.params.id), 'editar_lavoura');
    const dados = talhaoSchema.parse(req.body);
    const talhao = await db.$transaction(async (tx) => {
      const criado = await tx.talhao.create({ data: { ...dados, propriedadeId } });
      await auditar(tx, {
        propriedadeId, usuarioId: req.usuarioId, entidade: 'talhao', registroId: criado.id, acao: 'criar', depois: criado,
      });
      return criado;
    });
    res.status(201).json(talhao);
  });

  /** O talhão é sempre buscado junto com a propriedade: um id de outra conta não é encontrado. */
  async function talhaoDa(propriedadeId: string, id: string) {
    const talhao = await db.talhao.findFirst({ where: { id, propriedadeId } });
    if (!talhao) throw naoEncontrado();
    return talhao;
  }

  rotas.get('/propriedades/:id/talhoes/:talhaoId', exigirLogin, async (req, res) => {
    const { propriedadeId } = await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_lavoura');
    const talhao = await talhaoDa(propriedadeId, String(req.params.talhaoId));
    const historico = await db.safraTalhao.findMany({
      where: { talhaoId: talhao.id },
      include: { safra: { select: { id: true, nome: true, status: true } } },
      orderBy: { safra: { inicio: 'desc' } },
    });
    res.json({ ...talhao, historico });
  });

  rotas.put('/propriedades/:id/talhoes/:talhaoId', exigirLogin, async (req, res) => {
    const { propriedadeId } = await exigirAcesso(req.usuarioId, String(req.params.id), 'editar_lavoura');
    const antes = await talhaoDa(propriedadeId, String(req.params.talhaoId));
    const dados = talhaoSchema.parse(req.body);
    const depois = await db.$transaction(async (tx) => {
      const atualizado = await tx.talhao.update({ where: { id: antes.id }, data: dados });
      await auditar(tx, {
        propriedadeId, usuarioId: req.usuarioId, entidade: 'talhao', registroId: antes.id, acao: 'editar', antes,
        depois: atualizado,
      });
      return atualizado;
    });
    res.json(depois);
  });

  for (const acao of ['arquivar', 'restaurar'] as const) {
    rotas.post(`/propriedades/:id/talhoes/:talhaoId/${acao}`, exigirLogin, async (req, res) => {
      const { propriedadeId } = await exigirAcesso(req.usuarioId, String(req.params.id), 'editar_lavoura');
      const { id } = await talhaoDa(propriedadeId, String(req.params.talhaoId));
      await db.$transaction(async (tx) => {
        await tx.talhao.update({ where: { id }, data: { arquivadoEm: acao === 'arquivar' ? new Date() : null } });
        await auditar(tx, { propriedadeId, usuarioId: req.usuarioId, entidade: 'talhao', registroId: id, acao });
      });
      res.status(204).end();
    });
  }

  rotas.get('/propriedades/:id/historico', exigirLogin, async (req, res) => {
    const { propriedadeId } = await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_historico');
    const pagina = Math.max(1, Math.trunc(Number(req.query.pagina)) || 1);
    const itens = await db.auditoria.findMany({
      where: { propriedadeId },
      include: { usuario: { select: { nome: true } } },
      orderBy: [{ criadaEm: 'desc' }, { id: 'desc' }],
      skip: (pagina - 1) * 50,
      take: 51,
    });
    res.json({ itens: itens.slice(0, 50), temMais: itens.length > 50 });
  });

  return rotas;
}
