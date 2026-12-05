/**
 * Direitos do titular (LGPD): levar os próprios dados e excluir a conta.
 * Registros financeiros de propriedades de terceiros são mantidos, com o autor anonimizado.
 */
import bcrypt from 'bcrypt';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { apagarArquivo } from '../shared/arquivos';
import { exigirAcesso } from '../shared/acesso';
import { auditar } from '../shared/auditoria';
import { encerrarSessao, exigirSessao } from '../shared/auth';
import { db } from '../shared/db';
import { ErroApp } from '../shared/erros';
import { exigirLogin } from '../shared/auth';
import { encontrar } from '../shared/operacao';
import { novoToken } from '../shared/tokens';
import { Prisma } from '../generated/prisma/client';

const excluirSchema = z.object({
  senha: z.string().min(1, 'Informe a senha').max(200),
  confirmacao: z.literal('EXCLUIR', 'Digite EXCLUIR para confirmar'),
  excluirPropriedades: z.boolean().default(false),
});

/** Propriedades em que a pessoa é a única proprietária. */
async function somenteMinhas(usuarioId: string) {
  const minhas = await db.membro.findMany({
    where: { usuarioId, perfil: 'PROPRIETARIO' },
    include: { propriedade: { include: { membros: { where: { perfil: 'PROPRIETARIO' } } } } },
  });
  return minhas.filter((m) => m.propriedade.membros.length === 1).map((m) => m.propriedade);
}

async function dadosDaConta(usuarioId: string) {
  const usuario = await db.usuario.findUniqueOrThrow({
    where: { id: usuarioId },
    select: { nome: true, email: true, telefone: true, criadoEm: true, emailConfirmadoEm: true },
  });
  const membros = await db.membro.findMany({
    where: { usuarioId },
    include: { propriedade: { select: { id: true, nome: true } } },
  });
  // O que se refere à pessoa como trabalhadora, mesmo em propriedades de terceiros.
  const comoFuncionario = await db.funcionario.findMany({
    where: { usuarioId },
    include: {
      propriedade: { select: { nome: true } },
      remuneracoes: true,
      apontamentos: true,
      pagamentos: true,
      atribuicoes: { include: { talhao: { select: { codigo: true } } } },
      atividades: true,
    },
  });
  const acoes = await db.auditoria.findMany({
    where: { usuarioId },
    select: { entidade: true, acao: true, criadaEm: true },
    orderBy: { criadaEm: 'asc' },
  });
  // A própria conversa com o proprietário e o que a pessoa escreveu em outras.
  const mensagens = await db.mensagem.findMany({
    where: { OR: [{ integranteId: usuarioId }, { autorId: usuarioId }] },
    select: { texto: true, criadaEm: true, autor: { select: { nome: true } }, propriedade: { select: { nome: true } } },
    orderBy: { criadaEm: 'asc' },
  });
  // Para o proprietário, o conteúdo completo das propriedades também.
  const propriedades = await db.propriedade.findMany({
    where: { membros: { some: { usuarioId, perfil: 'PROPRIETARIO' } } },
    include: {
      talhoes: true,
      safras: { include: { talhoes: true, colheitas: true } },
      despesas: { include: { rateio: true, anexos: true } },
      vendas: { include: { anexos: true } },
      funcionarios: { include: { remuneracoes: true, apontamentos: true, pagamentos: true } },
      maquinas: { include: { usos: true } },
      atividades: { include: { produtos: true, fotos: true } },
      areas: true,
    },
  });
  return {
    geradoEm: new Date(),
    observacao: 'Anexos e fotos aparecem listados; baixe os arquivos pelas telas antes de excluir a conta.',
    conta: usuario,
    equipes: membros.map((m) => ({ propriedade: m.propriedade.nome, perfil: m.perfil, permissoes: m.permissoes })),
    comoFuncionario,
    minhasAcoes: acoes,
    mensagens,
    propriedades,
  };
}

export function rotasPrivacidade() {
  const rotas = Router();
  const limitar = rateLimit({
    windowMs: 15 * 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { erro: 'Muitas tentativas. Aguarde alguns minutos.' },
  });

  // Vale também para quem ainda não confirmou o e-mail: são direitos do titular.
  rotas.get('/eu/exportar', exigirSessao, limitar, async (req, res) => {
    res.set({
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': 'attachment; filename="meus-dados.json"',
      'cache-control': 'private, no-store',
    });
    res.send(JSON.stringify(await dadosDaConta(req.usuarioId), null, 2));
  });

  rotas.get('/eu/exclusao', exigirSessao, async (req, res) => {
    res.json({ propriedadesQueSeraoApagadas: (await somenteMinhas(req.usuarioId)).map((p) => p.nome) });
  });

  rotas.post('/eu/excluir', exigirSessao, limitar, async (req, res) => {
    const dados = excluirSchema.parse(req.body);
    const usuario = await db.usuario.findUniqueOrThrow({ where: { id: req.usuarioId } });
    if (usuario.demonstracao) throw new ErroApp(400, 'A conta de demonstração não pode ser excluída por aqui.');
    if (!(await bcrypt.compare(dados.senha, usuario.senhaHash))) throw new ErroApp(400, 'A senha não confere.');
    const apagar = (await somenteMinhas(usuario.id)).map((p) => p.id);
    if (apagar.length && !dados.excluirPropriedades) {
      throw new ErroApp(409, 'Você é a única pessoa proprietária de propriedades. Marque que elas também serão apagadas.');
    }
    const [anexos, fotos] = await Promise.all([
      db.anexo.findMany({ where: { propriedadeId: { in: apagar } }, select: { id: true } }),
      db.foto.findMany({ where: { atividade: { propriedadeId: { in: apagar } } }, select: { id: true } }),
    ]);
    const senhaHash = await bcrypt.hash(novoToken(), 12);

    await db.$transaction(
      async (tx) => {
        await tx.cotacao.deleteMany({ where: { escopo: { in: apagar } } });
        await tx.propriedade.deleteMany({ where: { id: { in: apagar } } });
        // Convites guardam o e-mail: saem das tabelas e do histórico.
        const convites = await tx.convite.findMany({ where: { email: usuario.email }, select: { id: true } });
        await tx.auditoria.updateMany({
          where: { entidade: 'convite', registroId: { in: convites.map((c) => c.id) } },
          data: { antes: Prisma.DbNull, depois: Prisma.DbNull },
        });
        await tx.convite.deleteMany({ where: { email: usuario.email } });
        await tx.funcionario.updateMany({ where: { usuarioId: usuario.id }, data: { usuarioId: null } });
        await tx.mensagem.deleteMany({ where: { integranteId: usuario.id } });
        await tx.membro.deleteMany({ where: { usuarioId: usuario.id } });
        await tx.sessao.deleteMany({ where: { usuarioId: usuario.id } });
        await tx.tokenSenha.deleteMany({ where: { usuarioId: usuario.id } });
        await tx.tokenEmail.deleteMany({ where: { usuarioId: usuario.id } });
        await tx.notificacaoLida.deleteMany({ where: { usuarioId: usuario.id } });
        await tx.operacaoSincronizada.deleteMany({ where: { usuarioId: usuario.id } });
        await tx.usuario.update({
          where: { id: usuario.id },
          data: {
            nome: 'Conta excluída', email: `excluida-${usuario.id}@removido.invalid`, telefone: null, senhaHash, googleId: null,
            avisosPorEmail: false, excluidoEm: new Date(),
          },
        });
      },
      { timeout: 60_000 },
    );
    // Os arquivos saem depois que o banco confirmou.
    await Promise.all([...anexos, ...fotos].map((a) => apagarArquivo(a.id).catch(() => {})));
    await encerrarSessao(req, res);
    res.status(204).end();
  });

  // Pedido de um trabalhador: o proprietário remove a identificação, mantendo horas e pagamentos.
  rotas.post('/funcionarios/:id/anonimizar', exigirLogin, async (req, res) => {
    const f = encontrar(await db.funcionario.findUnique({ where: { id: String(req.params.id) }, include: { remuneracoes: true } }));
    await exigirAcesso(req.usuarioId, f.propriedadeId, 'gerir_equipe');
    if (!f.arquivadoEm) throw new ErroApp(409, 'Arquive o funcionário antes de remover os dados pessoais.');
    await db.$transaction(async (tx) => {
      await tx.funcionario.update({
        where: { id: f.id },
        data: { nome: 'Funcionário removido', observacoes: null, usuarioId: null, dataContratacao: null },
      });
      await tx.auditoria.updateMany({
        where: { propriedadeId: f.propriedadeId, registroId: { in: [f.id, ...f.remuneracoes.map((r) => r.id)] } },
        data: { antes: Prisma.DbNull, depois: Prisma.DbNull },
      });
      await tx.despesa.updateMany({
        where: { pagamentoRef: { funcionarioId: f.id } },
        data: { descricao: 'Mão de obra — funcionário removido' },
      });
      await auditar(tx, { propriedadeId: f.propriedadeId, usuarioId: req.usuarioId, entidade: 'funcionario', registroId: f.id, acao: 'excluir', motivo: 'Dados pessoais removidos a pedido' });
    });
    res.status(204).end();
  });

  return rotas;
}
