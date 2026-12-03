/** Funcionários, remuneração, responsabilidades por talhão, horas e pagamentos. */
import {
  apontamentoSchema,
  atribuicaoSchema,
  distribuir,
  encerrarAtribuicaoSchema,
  funcionarioSchema,
  pagamentoSchema,
  remuneracaoSchema,
} from '@cafe/shared';
import { Router } from 'express';
import { Prisma } from '../generated/prisma/client';
import { exigirAcesso } from '../shared/acesso';
import { auditar } from '../shared/auditoria';
import { exigirLogin } from '../shared/auth';
import { db, type Transacao } from '../shared/db';
import { ErroApp } from '../shared/erros';
import {
  acessoComEscrita,
  criarApontamento,
  dia,
  encontrar,
  funcionarioDa,
  maquinaDa,
  ocultar,
  permitido,
  veValores,
} from '../shared/operacao';
import { umaVezSo } from '../shared/operacoes';
import { safraComAcesso, travarSafraAberta } from '../shared/safra';

const VALORES = ['valorUnitario', 'adicionais', 'total'];
const data = (v: string | null) => (v ? new Date(v) : null);

/** A conta vinculada precisa já fazer parte da equipe desta propriedade. */
async function exigirContaDaEquipe(tx: Transacao, propriedadeId: string, usuarioId: string | null) {
  if (!usuarioId) return;
  const membro = await tx.membro.findUnique({ where: { usuarioId_propriedadeId: { usuarioId, propriedadeId } } });
  if (!membro) throw new ErroApp(400, 'A conta escolhida não faz parte da equipe desta propriedade.');
}

export function rotasMaoDeObra() {
  const rotas = Router();

  rotas.get('/propriedades/:id/funcionarios', exigirLogin, async (req, res) => {
    const membro = await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_operacao');
    const funcionarios = await db.funcionario.findMany({
      where: { propriedadeId: membro.propriedadeId, arquivadoEm: req.query.arquivados === '1' ? { not: null } : null },
      include: {
        remuneracoes: { orderBy: { vigenteDe: 'desc' }, include: { maquina: { select: { nome: true } } } },
        usuario: { select: { email: true } },
      },
      orderBy: { nome: 'asc' },
    });
    res.json(funcionarios.map((f) => (veValores(membro) ? f : ocultar(f, ['remuneracoes', 'observacoes']))));
  });

  /** Contas da equipe que podem ser vinculadas a um funcionário. */
  rotas.get('/propriedades/:id/contas', exigirLogin, async (req, res) => {
    const { propriedadeId } = await exigirAcesso(req.usuarioId, String(req.params.id), 'editar_operacao');
    const membros = await db.membro.findMany({
      where: { propriedadeId, perfil: { not: 'PROPRIETARIO' } },
      include: { usuario: { select: { id: true, nome: true, email: true } } },
    });
    res.json(membros.map((m) => m.usuario));
  });

  async function salvarFuncionario(propriedadeId: string, usuarioId: string, corpo: unknown, id?: string) {
    const { dataContratacao, ...dados } = funcionarioSchema.parse(corpo);
    return db.$transaction(async (tx) => {
      await exigirContaDaEquipe(tx, propriedadeId, dados.usuarioId);
      const antes = id ? await tx.funcionario.findUnique({ where: { id } }) : null;
      const campos = { ...dados, dataContratacao: data(dataContratacao) };
      const salvo = id
        ? await tx.funcionario.update({ where: { id }, data: campos })
        : await tx.funcionario.create({ data: { ...campos, propriedadeId } });
      await auditar(tx, {
        propriedadeId, usuarioId, entidade: 'funcionario', registroId: salvo.id, acao: id ? 'editar' : 'criar', antes, depois: salvo,
      });
      return salvo;
    });
  }

  rotas.post('/propriedades/:id/funcionarios', exigirLogin, async (req, res) => {
    const { propriedadeId } = await acessoComEscrita(req.usuarioId, String(req.params.id), 'editar_operacao');
    res.status(201).json(await salvarFuncionario(propriedadeId, req.usuarioId, req.body));
  });

  async function funcionarioComAcesso(usuarioId: string, id: string, acao: 'editar_operacao' | 'editar_financeiro') {
    const f = encontrar(await db.funcionario.findUnique({ where: { id } }));
    await acessoComEscrita(usuarioId, f.propriedadeId, acao);
    return f;
  }

  rotas.put('/funcionarios/:id', exigirLogin, async (req, res) => {
    const f = await funcionarioComAcesso(req.usuarioId, String(req.params.id), 'editar_operacao');
    res.json(await salvarFuncionario(f.propriedadeId, req.usuarioId, req.body, f.id));
  });

  for (const acao of ['arquivar', 'restaurar'] as const) {
    rotas.post(`/funcionarios/:id/${acao}`, exigirLogin, async (req, res) => {
      const f = await funcionarioComAcesso(req.usuarioId, String(req.params.id), 'editar_operacao');
      await db.$transaction(async (tx) => {
        await tx.funcionario.update({ where: { id: f.id }, data: { arquivadoEm: acao === 'arquivar' ? new Date() : null } });
        if (acao === 'arquivar') {
          await tx.atribuicao.updateMany({ where: { funcionarioId: f.id, fim: null }, data: { fim: new Date() } });
        }
        await auditar(tx, { propriedadeId: f.propriedadeId, usuarioId: req.usuarioId, entidade: 'funcionario', registroId: f.id, acao });
      });
      res.status(204).end();
    });
  }

  rotas.post('/funcionarios/:id/remuneracoes', exigirLogin, async (req, res) => {
    const f = await funcionarioComAcesso(req.usuarioId, String(req.params.id), 'editar_financeiro');
    const { vigenteDe, ...dados } = remuneracaoSchema.parse(req.body);
    const criada = await db.$transaction(async (tx) => {
      if (dados.maquinaId) await maquinaDa(tx, f.propriedadeId, dados.maquinaId);
      const r = await tx.remuneracao.create({ data: { ...dados, vigenteDe: new Date(vigenteDe), funcionarioId: f.id } });
      await auditar(tx, { propriedadeId: f.propriedadeId, usuarioId: req.usuarioId, entidade: 'remuneracao', registroId: r.id, acao: 'criar', depois: r });
      return r;
    });
    res.status(201).json(criada);
  });

  // Excluir uma regra não altera horas já lançadas: cada apontamento guarda o próprio valor.
  rotas.delete('/remuneracoes/:id', exigirLogin, async (req, res) => {
    const r = encontrar(await db.remuneracao.findUnique({ where: { id: String(req.params.id) } }));
    const f = await funcionarioComAcesso(req.usuarioId, r.funcionarioId, 'editar_financeiro');
    await db.$transaction(async (tx) => {
      await tx.remuneracao.delete({ where: { id: r.id } });
      await auditar(tx, { propriedadeId: f.propriedadeId, usuarioId: req.usuarioId, entidade: 'remuneracao', registroId: r.id, acao: 'excluir', antes: r });
    });
    res.status(204).end();
  });

  // ---------- Responsabilidades por talhão ----------
  rotas.get('/propriedades/:id/atribuicoes', exigirLogin, async (req, res) => {
    const { propriedadeId } = await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_operacao');
    res.json(
      await db.atribuicao.findMany({
        where: { talhao: { propriedadeId } },
        include: { talhao: { select: { codigo: true, nome: true } }, funcionario: { select: { nome: true } } },
        orderBy: [{ talhao: { codigo: 'asc' } }, { inicio: 'desc' }],
      }),
    );
  });

  rotas.post('/propriedades/:id/atribuicoes', exigirLogin, async (req, res) => {
    const { propriedadeId } = await acessoComEscrita(req.usuarioId, String(req.params.id), 'editar_operacao');
    const { talhaoId, funcionarioId, inicio } = atribuicaoSchema.parse(req.body);
    const criada = await db.$transaction(async (tx) => {
      await funcionarioDa(tx, propriedadeId, funcionarioId);
      if (!(await tx.talhao.count({ where: { id: talhaoId, propriedadeId } }))) {
        throw new ErroApp(400, 'Talhão não encontrado nesta propriedade.');
      }
      if (await tx.atribuicao.count({ where: { talhaoId, funcionarioId, fim: null } })) {
        throw new ErroApp(409, 'Essa pessoa já é responsável por esse talhão.');
      }
      const a = await tx.atribuicao.create({ data: { talhaoId, funcionarioId, inicio: new Date(inicio) } });
      await auditar(tx, { propriedadeId, usuarioId: req.usuarioId, entidade: 'atribuicao', registroId: a.id, acao: 'criar', depois: a });
      return a;
    });
    res.status(201).json(criada);
  });

  // A responsabilidade é encerrada, nunca apagada: o histórico fica.
  rotas.post('/atribuicoes/:id/encerrar', exigirLogin, async (req, res) => {
    const a = encontrar(await db.atribuicao.findUnique({ where: { id: String(req.params.id) }, include: { talhao: true } }));
    const { propriedadeId } = await acessoComEscrita(req.usuarioId, a.talhao.propriedadeId, 'editar_operacao');
    const { fim } = encerrarAtribuicaoSchema.parse(req.body);
    if (fim < dia(a.inicio)) throw new ErroApp(400, 'O fim não pode ser antes do início.');
    await db.$transaction(async (tx) => {
      const { count } = await tx.atribuicao.updateMany({ where: { id: a.id, fim: null }, data: { fim: new Date(fim) } });
      if (!count) throw new ErroApp(409, 'Essa responsabilidade já foi encerrada.');
      await auditar(tx, { propriedadeId, usuarioId: req.usuarioId, entidade: 'atribuicao', registroId: a.id, acao: 'encerrar', depois: { fim } });
    });
    res.status(204).end();
  });

  // ---------- Horas ----------
  rotas.get('/safras/:id/apontamentos', exigirLogin, async (req, res) => {
    const { safra, membro } = await safraComAcesso(req.usuarioId, String(req.params.id), 'ver_operacao');
    const lista = await db.apontamento.findMany({
      where: { safraId: safra.id, canceladoEm: null },
      include: {
        funcionario: { select: { nome: true } },
        talhao: { select: { codigo: true } },
        maquina: { select: { nome: true } },
        atividade: { select: { nome: true } },
      },
      orderBy: { inicioEm: 'desc' },
    });
    res.json(lista.map((a) => (veValores(membro) ? a : ocultar(a, VALORES))));
  });

  rotas.post('/safras/:id/apontamentos', exigirLogin, async (req, res) => {
    const { safra, membro } = await safraComAcesso(req.usuarioId, String(req.params.id), 'campo');
    if (membro.propriedade.arquivadaEm) throw new ErroApp(409, 'A propriedade está arquivada.');
    const dados = apontamentoSchema.parse(req.body);
    const criado = await db.$transaction(async (tx) => {
      await umaVezSo(tx, req);
      await travarSafraAberta(tx, safra.id);
      if (!permitido(membro, 'editar_operacao')) {
        // Sem permissão de gestão, cada pessoa lança apenas as próprias horas.
        const proprio = await tx.funcionario.count({ where: { id: dados.funcionarioId, usuarioId: req.usuarioId } });
        if (!proprio) throw new ErroApp(403, 'Você só pode lançar as suas próprias horas.');
      }
      return criarApontamento(tx, membro, req.usuarioId, safra.id, dados);
    });
    res.status(201).json(veValores(membro) ? criado : ocultar(criado, VALORES));
  });

  rotas.delete('/apontamentos/:id', exigirLogin, async (req, res) => {
    const a = encontrar(await db.apontamento.findFirst({ where: { id: String(req.params.id), canceladoEm: null } }));
    const { safra, membro } = await safraComAcesso(req.usuarioId, a.safraId, 'editar_operacao');
    await db.$transaction(async (tx) => {
      await travarSafraAberta(tx, safra.id);
      const { count } = await tx.apontamento.updateMany({
        where: { id: a.id, pagamentoId: null, canceladoEm: null },
        data: { canceladoEm: new Date() },
      });
      if (!count) throw new ErroApp(409, 'Essas horas já entraram em um pagamento. Cancele o pagamento primeiro.');
      // Se a diária do dia estava neste registro, ela passa para outro lançamento do mesmo dia.
      if (a.modalidade === 'DIARIA' && a.valorUnitario?.gt(0)) {
        const mesmoDia = await tx.apontamento.findFirst({
          where: {
            funcionarioId: a.funcionarioId, modalidade: 'DIARIA', canceladoEm: null, pagamentoId: null,
            inicioEm: { gte: new Date(`${dia(a.inicioEm)}T00:00:00Z`), lte: new Date(`${dia(a.inicioEm)}T23:59:59Z`) },
          },
        });
        if (mesmoDia) {
          await tx.apontamento.update({
            where: { id: mesmoDia.id },
            data: { valorUnitario: a.valorUnitario, total: a.valorUnitario.plus(mesmoDia.adicionais) },
          });
        }
      }
      await auditar(tx, { propriedadeId: membro.propriedadeId, usuarioId: req.usuarioId, entidade: 'apontamento', registroId: a.id, acao: 'cancelar', antes: a });
    });
    res.status(204).end();
  });

  // ---------- Pagamentos ----------
  // O pagamento é o ÚNICO momento em que as horas viram despesa. Assim a mão de obra não é contada duas vezes.
  rotas.get('/safras/:id/pagamentos', exigirLogin, async (req, res) => {
    const { safra } = await safraComAcesso(req.usuarioId, String(req.params.id), 'ver_financeiro');
    res.json(
      await db.pagamento.findMany({
        where: { safraId: safra.id, canceladoEm: null },
        include: {
          funcionario: { select: { nome: true } },
          despesas: { where: { canceladaEm: null }, select: { id: true, pagamento: true } },
        },
        orderBy: { data: 'desc' },
      }),
    );
  });

  rotas.post('/safras/:id/pagamentos', exigirLogin, async (req, res) => {
    const { safra, membro } = await safraComAcesso(req.usuarioId, String(req.params.id), 'editar_financeiro');
    const dados = pagamentoSchema.parse(req.body);
    if (dados.ate < dados.de) throw new ErroApp(400, 'O fim do período não pode ser antes do início.');
    const criado = await db.$transaction(async (tx) => {
      await travarSafraAberta(tx, safra.id);
      const funcionario = await funcionarioDa(tx, membro.propriedadeId, dados.funcionarioId);
      await tx.$queryRaw`SELECT id FROM "Funcionario" WHERE id = ${funcionario.id} FOR UPDATE`;
      const horas = await tx.apontamento.findMany({
        where: {
          safraId: safra.id, funcionarioId: funcionario.id, canceladoEm: null, pagamentoId: null,
          inicioEm: { gte: new Date(`${dados.de}T00:00:00Z`), lte: new Date(`${dados.ate}T23:59:59Z`) },
        },
      });
      if (horas.some((h) => h.total === null)) {
        throw new ErroApp(409, 'Há horas sem valor definido. Cadastre a remuneração e lance essas horas de novo.');
      }
      const salario = funcionario.contratacao === 'MENSALISTA' ? dados.salario : null;
      if (salario) {
        const repetido = await tx.pagamento.findFirst({
          where: {
            funcionarioId: funcionario.id, canceladoEm: null, de: { lte: new Date(dados.ate) }, ate: { gte: new Date(dados.de) },
          },
        });
        if (repetido) throw new ErroApp(409, 'Já existe pagamento para este mensalista em parte desse período.');
      }

      // Valor por talhão: o das horas, mais o salário dividido na proporção das horas.
      const grupos = new Map<string | null, { valor: Prisma.Decimal; horas: Prisma.Decimal }>();
      for (const h of horas) {
        const g = grupos.get(h.talhaoId) ?? { valor: new Prisma.Decimal(0), horas: new Prisma.Decimal(0) };
        grupos.set(h.talhaoId, { valor: g.valor.plus(h.total!), horas: g.horas.plus(h.horas) });
      }
      if (salario) {
        if (!grupos.size) grupos.set(null, { valor: new Prisma.Decimal(0), horas: new Prisma.Decimal(1) });
        const chaves = [...grupos.keys()];
        const partes = distribuir(salario, chaves.map((k) => grupos.get(k)!.horas.toString()))!;
        chaves.forEach((k, i) => (grupos.get(k)!.valor = grupos.get(k)!.valor.plus(partes[i]!)));
      }
      const total = [...grupos.values()].reduce((s, g) => s.plus(g.valor), new Prisma.Decimal(0));
      if (total.lte(0)) throw new ErroApp(409, 'Não há valor a pagar nesse período.');

      const pagamento = await tx.pagamento.create({
        data: {
          safraId: safra.id, funcionarioId: funcionario.id, data: new Date(dados.data), de: new Date(dados.de),
          ate: new Date(dados.ate), total, observacoes: dados.observacoes,
        },
      });
      for (const [talhaoId, g] of grupos) {
        if (g.valor.lte(0)) continue;
        await tx.despesa.create({
          data: {
            propriedadeId: membro.propriedadeId, safraId: safra.id, talhaoId, categoria: 'MAO_DE_OBRA',
            descricao: `Mão de obra — ${funcionario.nome}`, natureza: 'DESEMBOLSO', tipo: 'REALIZADO', apropriacao: 'DIRETO',
            comportamento: 'VARIAVEL', criterio: 'AREA', valor: g.valor, data: new Date(dados.data),
            vencimento: new Date(dados.data), pagamento: data(dados.pagoEm), origem: 'PAGAMENTO', pagamentoId: pagamento.id,
          },
        });
      }
      await tx.apontamento.updateMany({ where: { id: { in: horas.map((h) => h.id) } }, data: { pagamentoId: pagamento.id } });
      await auditar(tx, { propriedadeId: membro.propriedadeId, usuarioId: req.usuarioId, entidade: 'pagamento', registroId: pagamento.id, acao: 'criar', depois: pagamento });
      return pagamento;
    });
    res.status(201).json(criado);
  });

  rotas.delete('/pagamentos/:id', exigirLogin, async (req, res) => {
    const p = encontrar(await db.pagamento.findFirst({ where: { id: String(req.params.id), canceladoEm: null } }));
    const { safra, membro } = await safraComAcesso(req.usuarioId, p.safraId, 'editar_financeiro');
    await db.$transaction(async (tx) => {
      await travarSafraAberta(tx, safra.id);
      const agora = new Date();
      await tx.pagamento.update({ where: { id: p.id }, data: { canceladoEm: agora } });
      await tx.despesa.updateMany({ where: { pagamentoId: p.id, canceladaEm: null }, data: { canceladaEm: agora } });
      await tx.apontamento.updateMany({ where: { pagamentoId: p.id }, data: { pagamentoId: null } });
      await auditar(tx, { propriedadeId: membro.propriedadeId, usuarioId: req.usuarioId, entidade: 'pagamento', registroId: p.id, acao: 'cancelar', antes: p });
    });
    res.status(204).end();
  });

  return rotas;
}
