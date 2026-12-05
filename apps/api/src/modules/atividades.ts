/** Atividades agrícolas, área do operador, resumo da operação e produtividade da equipe. */
import { atividadeSchema, atrasada, data as dataValida, conclusaoSchema, custoDeUso, emAberto, statusSchema, type StatusAtividade } from '@cafe/shared';
import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '../generated/prisma/client';
import { exigirAcesso } from '../shared/acesso';
import { auditar } from '../shared/auditoria';
import { exigirLogin } from '../shared/auth';
import { db, type Transacao } from '../shared/db';
import { ErroApp, naoEncontrado } from '../shared/erros';
import {
  acessoComEscrita,
  criarApontamento,
  criarUso,
  dia,
  encontrar,
  funcionarioDa,
  hojeNo,
  maquinaDa,
  ocultar,
  permitido,
  talhaoDaSafra,
  veValores,
  type Acesso,
} from '../shared/operacao';
import { umaVezSo } from '../shared/operacoes';
import { safraComAcesso, travarSafraAberta } from '../shared/safra';
import { manutencaoVencida, parametros } from './maquinas';

/** Gastos que já chegam à atividade pelas horas e pelo uso; somá-los de novo duplicaria o custo. */
const APROPRIADAS = ['MAO_DE_OBRA', 'COMBUSTIVEIS', 'DEPRECIACAO'];

const incluir = {
  talhao: { select: { codigo: true, nome: true } },
  responsavel: { select: { nome: true, usuarioId: true } },
  maquina: { select: { nome: true } },
  safra: { select: { nome: true, inicioColheita: true } },
  produtos: true,
  fotos: { select: { id: true }, orderBy: { criadaEm: 'asc' } },
  apontamentos: { where: { canceladoEm: null } },
  usos: { where: { canceladoEm: null }, include: { maquina: true } },
  despesas: { where: { canceladaEm: null, tipo: 'REALIZADO' } },
} satisfies Prisma.AtividadeInclude;
type AtividadeCompleta = Prisma.AtividadeGetPayload<{ include: typeof incluir }>;

const maisDias = (d: Date, dias: number) => dia(new Date(d.getTime() + dias * 86_400_000));

/** Alertas de carência e reentrada. São avisos: quem decide o manejo é o produtor e seu agrônomo. */
function avisos(a: AtividadeCompleta, todas: AtividadeCompleta[]) {
  if (a.status === 'CANCELADA') return [];
  const lista: string[] = [];
  const base = a.concluidaEm ?? a.data;
  const mesmoLugar = (o: AtividadeCompleta) =>
    o.id !== a.id && o.status !== 'CANCELADA' && (!o.talhaoId || !a.talhaoId || o.talhaoId === a.talhaoId);
  const carencia = Math.max(0, ...a.produtos.map((p) => p.carenciaDias ?? 0));
  if (carencia) {
    const liberada = maisDias(base, carencia);
    const inicioColheita = a.safra.inicioColheita;
    const conflitaSafra = !!inicioColheita && inicioColheita >= base && dia(inicioColheita) < liberada;
    const conflitaServico = todas.some(
      (o) => o.tipo === 'COLHEITA' && mesmoLugar(o) && o.data >= base && dia(o.data) < liberada,
    );
    if (conflitaSafra || conflitaServico) lista.push(`Carência até ${liberada.split('-').reverse().join('/')}: há colheita prevista antes disso.`);
  }
  const reentrada = Math.max(0, ...a.produtos.map((p) => p.reentradaHoras ?? 0));
  if (reentrada) {
    const liberada = maisDias(base, Math.ceil(reentrada / 24));
    if (todas.some((o) => mesmoLugar(o) && emAberto(o.status as StatusAtividade) && o.data >= base && dia(o.data) < liberada)) {
      lista.push(`Reentrada de ${reentrada} h: há outro serviço marcado nesta área antes do prazo.`);
    }
  }
  return lista;
}

/** Custo apropriado: mão de obra e máquina vêm dos registros; produtos e terceiros, das despesas ligadas. */
function custoRealizado(a: AtividadeCompleta) {
  let total = new Prisma.Decimal(0);
  for (const h of a.apontamentos) total = total.plus(h.total ?? 0);
  for (const u of a.usos) {
    total = total.plus(
      custoDeUso(parametros(u.maquina), {
        horas: u.horas.toString(), combustivel: u.combustivel?.toString() ?? null,
        precoLitro: u.precoLitro?.toString() ?? null, operador: null,
      }).total,
    );
  }
  for (const d of a.despesas) if (!APROPRIADAS.includes(d.categoria)) total = total.plus(d.valor);
  return a.apontamentos.length || a.usos.length || a.despesas.length ? total.toFixed(2) : null;
}

function apresentar(a: AtividadeCompleta, todas: AtividadeCompleta[], acesso: Acesso) {
  const { apontamentos, usos, despesas, safra, responsavel, ...campos } = a;
  const valores = veValores(acesso);
  return {
    ...(valores ? campos : ocultar(campos, ['custoPrevisto'])),
    safraNome: safra.nome,
    responsavel: responsavel && { nome: responsavel.nome },
    atrasada: atrasada(a.status as StatusAtividade, dia(a.prazo), hojeNo(acesso.propriedade.fuso)),
    avisos: avisos(a, todas),
    horas: apontamentos.reduce((s, h) => s.plus(h.horas), new Prisma.Decimal(0)),
    ...(valores ? { custoRealizado: custoRealizado(a) } : {}),
  };
}

async function listar(acesso: Acesso, where: Prisma.AtividadeWhereInput) {
  const atividades = await db.atividade.findMany({
    where: { ...where, propriedadeId: acesso.propriedadeId },
    include: incluir,
    orderBy: [{ data: 'asc' }, { horario: 'asc' }],
  });
  return atividades.map((a) => apresentar(a, atividades, acesso));
}

async function lerAtividade(tx: Transacao, acesso: Acesso, safraId: string, corpo: unknown) {
  const { produtos, data, prazo, ...d } = atividadeSchema.parse(corpo);
  await talhaoDaSafra(tx, safraId, d.talhaoId);
  if (d.responsavelId) await funcionarioDa(tx, acesso.propriedadeId, d.responsavelId);
  if (d.maquinaId) await maquinaDa(tx, acesso.propriedadeId, d.maquinaId);
  const campos = { ...d, data: new Date(data), prazo: new Date(prazo) };
  return {
    campos: permitido(acesso, 'editar_financeiro') ? campos : ocultar(campos, ['custoPrevisto']),
    produtos,
  };
}

/** Gestores alteram qualquer atividade; o operador, só aquela em que é o responsável. */
async function atividadeDoUsuario(usuarioId: string, id: string) {
  const atividade = encontrar(await db.atividade.findUnique({ where: { id }, include: { responsavel: true } }));
  const acesso = await acessoComEscrita(usuarioId, atividade.propriedadeId, 'campo');
  const gestor = permitido(acesso, 'editar_operacao');
  if (!gestor && atividade.responsavel?.usuarioId !== usuarioId) throw naoEncontrado();
  return { atividade, acesso, gestor };
}

const periodoSchema = z.object({ de: dataValida, ate: dataValida });

/** Tudo o que a pessoa precisa em campo, só o que é dela e sem valores. */
async function dadosDoOperador(acesso: Acesso, usuarioId: string) {
  const funcionario = await db.funcionario.findFirst({
    where: { propriedadeId: acesso.propriedadeId, usuarioId, arquivadoEm: null },
  });
  if (!funcionario) return { funcionario: null };
  const semValores = { ...acesso, perfil: 'OPERADOR' as const, permissoes: [] };
  const [atividades, atribuicoes, horas, maquinas, safra] = await Promise.all([
    listar(semValores, { responsavelId: funcionario.id, status: { not: 'CANCELADA' } }),
    db.atribuicao.findMany({
      where: { funcionarioId: funcionario.id, fim: null },
      include: { talhao: { select: { codigo: true, nome: true, area: true, variedade: true } } },
    }),
    db.apontamento.findMany({
      where: { funcionarioId: funcionario.id, canceladoEm: null },
      select: { id: true, inicioEm: true, fimEm: true, horas: true, atividade: { select: { nome: true } } },
      orderBy: { inicioEm: 'desc' },
      take: 100,
    }),
    db.maquina.findMany({
      where: { propriedadeId: acesso.propriedadeId, arquivadaEm: null },
      select: { id: true, nome: true, horimetro: true },
      orderBy: { nome: 'asc' },
    }),
    db.safra.findFirst({
      where: { propriedadeId: acesso.propriedadeId, status: 'ABERTA' },
      select: { id: true },
      orderBy: { inicio: 'desc' },
    }),
  ]);
  return {
    safraId: safra?.id ?? null,
    funcionario: { id: funcionario.id, nome: funcionario.nome },
    atividades,
    talhoes: atribuicoes.map((a) => ({ id: a.talhaoId, ...a.talhao })),
    horas,
    maquinas,
  };
}

export function rotasAtividades() {
  const rotas = Router();

  rotas.get('/safras/:id/atividades', exigirLogin, async (req, res) => {
    const { safra, membro } = await safraComAcesso(req.usuarioId, String(req.params.id), 'ver_operacao');
    res.json(await listar(membro, { safraId: safra.id }));
  });

  rotas.get('/propriedades/:id/agenda', exigirLogin, async (req, res) => {
    const acesso = await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_operacao');
    const { de, ate } = periodoSchema.parse(req.query);
    res.json(await listar(acesso, { data: { gte: new Date(de), lte: new Date(ate) } }));
  });

  rotas.post('/safras/:id/atividades', exigirLogin, async (req, res) => {
    const { safra, membro } = await safraComAcesso(req.usuarioId, String(req.params.id), 'editar_operacao');
    const criada = await db.$transaction(async (tx) => {
      await travarSafraAberta(tx, safra.id);
      const { campos, produtos } = await lerAtividade(tx, membro, safra.id, req.body);
      const a = await tx.atividade.create({
        data: { ...campos, safraId: safra.id, propriedadeId: safra.propriedadeId, produtos: { create: produtos } },
      });
      await auditar(tx, { propriedadeId: safra.propriedadeId, usuarioId: req.usuarioId, entidade: 'atividade', registroId: a.id, acao: 'criar', depois: a });
      return a;
    });
    res.status(201).json({ id: criada.id });
  });

  rotas.put('/atividades/:id', exigirLogin, async (req, res) => {
    const antes = encontrar(await db.atividade.findUnique({ where: { id: String(req.params.id) } }));
    const { safra, membro } = await safraComAcesso(req.usuarioId, antes.safraId, 'editar_operacao');
    await db.$transaction(async (tx) => {
      await travarSafraAberta(tx, safra.id);
      const { campos, produtos } = await lerAtividade(tx, membro, safra.id, req.body);
      const depois = await tx.atividade.update({
        where: { id: antes.id },
        data: { ...campos, produtos: { deleteMany: {}, create: produtos } },
      });
      await auditar(tx, { propriedadeId: safra.propriedadeId, usuarioId: req.usuarioId, entidade: 'atividade', registroId: antes.id, acao: 'editar', antes, depois });
    });
    res.status(204).end();
  });

  rotas.post('/atividades/:id/status', exigirLogin, async (req, res) => {
    const { atividade, acesso, gestor } = await atividadeDoUsuario(req.usuarioId, String(req.params.id));
    const { status, motivo } = statusSchema.parse(req.body);
    if (!gestor && (status === 'CANCELADA' || atividade.status === 'CANCELADA')) {
      throw new ErroApp(403, 'Só quem distribui as atividades pode cancelar ou retomar.');
    }
    await db.$transaction(async (tx) => {
      await umaVezSo(tx, req);
      await travarSafraAberta(tx, atividade.safraId);
      const atual = await tx.atividade.findUniqueOrThrow({ where: { id: atividade.id } });
      if (atual.status === 'CONCLUIDA') throw new ErroApp(409, 'A atividade já foi concluída.');
      if (!gestor && atual.status === 'CANCELADA') throw new ErroApp(409, 'A atividade foi cancelada.');
      await tx.atividade.update({ where: { id: atividade.id }, data: { status, motivo: status === 'IMPEDIDA' ? motivo : null } });
      await auditar(tx, {
        propriedadeId: acesso.propriedadeId, usuarioId: req.usuarioId, entidade: 'atividade', registroId: atividade.id,
        acao: 'editar', antes: { status: atividade.status }, depois: { status }, motivo: motivo ?? undefined,
      });
    });
    res.status(204).end();
  });

  // Concluir registra, de uma só vez, as horas do responsável e o uso da máquina.
  rotas.post('/atividades/:id/concluir', exigirLogin, async (req, res) => {
    const { atividade, acesso } = await atividadeDoUsuario(req.usuarioId, String(req.params.id));
    const dados = conclusaoSchema.parse(req.body);
    await db.$transaction(async (tx) => {
      await umaVezSo(tx, req);
      await travarSafraAberta(tx, atividade.safraId);
      const { count } = await tx.atividade.updateMany({
        where: { id: atividade.id, status: { notIn: ['CONCLUIDA', 'CANCELADA'] } },
        data: {
          status: 'CONCLUIDA', motivo: null, concluidaEm: new Date(dados.data), hectares: dados.area,
          conclusao: dados.observacoes, maquinaId: dados.maquinaId ?? atividade.maquinaId,
        },
      });
      if (!count) throw new ErroApp(409, 'A atividade já foi concluída ou está cancelada.');
      const comum = {
        data: dados.data, inicio: dados.inicio, fim: dados.fim, talhaoId: atividade.talhaoId,
        atividadeId: atividade.id, observacoes: null,
      };
      if (atividade.responsavelId) {
        await criarApontamento(tx, acesso, req.usuarioId, atividade.safraId, {
          ...comum, funcionarioId: atividade.responsavelId, maquinaId: dados.maquinaId,
          modalidade: null, valorUnitario: null, adicionais: null,
        });
      }
      if (dados.maquinaId) {
        await criarUso(tx, acesso, req.usuarioId, atividade.safraId, {
          ...comum, maquinaId: dados.maquinaId, implementoId: null, funcionarioId: atividade.responsavelId,
          horimetroInicial: dados.horimetroInicial, horimetroFinal: dados.horimetroFinal, area: dados.area,
          combustivel: dados.combustivel,
        });
      }
      await auditar(tx, { propriedadeId: acesso.propriedadeId, usuarioId: req.usuarioId, entidade: 'atividade', registroId: atividade.id, acao: 'encerrar', depois: dados });
    });
    res.status(204).end();
  });

  // ---------- Área do operador: só o que é da própria pessoa, sem valores ----------
  rotas.get('/propriedades/:id/minhas', exigirLogin, async (req, res) => {
    const acesso = await exigirAcesso(req.usuarioId, String(req.params.id), 'campo');
    res.json(await dadosDoOperador(acesso, req.usuarioId));
  });

  // Um único pacote para o aparelho guardar e funcionar sem internet.
  rotas.get('/campo', exigirLogin, async (req, res) => {
    const [usuario, membros] = await Promise.all([
      db.usuario.findUniqueOrThrow({ where: { id: req.usuarioId }, select: { id: true, nome: true, demonstracao: true } }),
      db.membro.findMany({
        where: { usuarioId: req.usuarioId, propriedade: { arquivadaEm: null } },
        include: { propriedade: true },
      }),
    ]);
    const propriedades = [];
    for (const membro of membros) {
      const dados = await dadosDoOperador(membro, req.usuarioId);
      if (dados.funcionario) {
        propriedades.push({ id: membro.propriedadeId, nome: membro.propriedade.nome, ...dados });
      }
    }
    res.json({ usuario, propriedades, geradoEm: new Date().toISOString() });
  });

  rotas.get('/propriedades/:id/resumo-operacao', exigirLogin, async (req, res) => {
    const acesso = await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_operacao');
    const { propriedadeId } = acesso;
    const hoje = hojeNo(acesso.propriedade.fuso);
    const abertas = { propriedadeId, status: { in: ['PENDENTE', 'EM_ANDAMENTO', 'IMPEDIDA'] } };
    const [funcionarios, maquinas, pendentes, atrasadas, proximas] = await Promise.all([
      db.funcionario.count({ where: { propriedadeId, arquivadoEm: null } }),
      db.maquina.findMany({ where: { propriedadeId, arquivadaEm: null } }),
      db.atividade.count({ where: abertas }),
      db.atividade.count({ where: { ...abertas, prazo: { lt: new Date(hoje) } } }),
      db.atividade.findMany({
        where: { ...abertas, data: { gte: new Date(hoje) } },
        select: { id: true, nome: true, data: true, talhao: { select: { codigo: true } } },
        orderBy: { data: 'asc' },
        take: 5,
      }),
    ]);
    res.json({
      funcionarios,
      maquinas: maquinas.length,
      manutencoesVencidas: maquinas.filter((m) => manutencaoVencida(m, hoje)).map((m) => m.nome),
      pendentes,
      atrasadas,
      proximas,
    });
  });

  rotas.get('/propriedades/:id/produtividade', exigirLogin, async (req, res) => {
    const acesso = await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_operacao');
    const { de, ate } = periodoSchema.parse(req.query);
    const { propriedadeId } = acesso;
    const funcionarios = await db.funcionario.findMany({
      where: { propriedadeId },
      include: {
        apontamentos: {
          where: { canceladoEm: null, inicioEm: { gte: new Date(`${de}T00:00:00Z`), lte: new Date(`${ate}T23:59:59Z`) } },
          include: { atividade: { select: { tipo: true } }, talhao: { select: { codigo: true } } },
        },
        atividades: { include: { talhao: { select: { codigo: true } } } },
      },
      orderBy: { nome: 'asc' },
    });
    const zero = new Prisma.Decimal(0);
    res.json(
      funcionarios.map((f) => {
        const concluidas = f.atividades.filter(
          (a) => a.status === 'CONCLUIDA' && a.concluidaEm && dia(a.concluidaEm) >= de && dia(a.concluidaEm) <= ate,
        );
        // A comparação é por tipo de serviço: roçagem e pulverização têm rendimentos diferentes.
        const tipos = new Map<string, { horas: Prisma.Decimal; hectares: Prisma.Decimal; servicos: number }>();
        const tipo = (t: string) => {
          if (!tipos.has(t)) tipos.set(t, { horas: zero, hectares: zero, servicos: 0 });
          return tipos.get(t)!;
        };
        for (const h of f.apontamentos) {
          const t = tipo(h.atividade?.tipo ?? '');
          t.horas = t.horas.plus(h.horas);
        }
        for (const a of concluidas) {
          const t = tipo(a.tipo);
          t.hectares = t.hectares.plus(a.hectares ?? 0);
          t.servicos++;
        }
        const talhoes = [...f.apontamentos, ...concluidas].flatMap((x) => (x.talhao ? [x.talhao.codigo] : []));
        return {
          id: f.id,
          nome: f.nome,
          horas: f.apontamentos.reduce((s, h) => s.plus(h.horas), zero),
          hectares: concluidas.reduce((s, a) => s.plus(a.hectares ?? 0), zero),
          servicos: concluidas.length,
          pendentes: f.atividades.filter((a) => emAberto(a.status as StatusAtividade)).length,
          impedidas: f.atividades.filter((a) => a.status === 'IMPEDIDA').length,
          talhoes: [...new Set(talhoes)].sort(),
          porTipo: [...tipos].map(([t, v]) => ({ tipo: t || null, ...v })),
          ...(veValores(acesso) ? { custo: f.apontamentos.reduce((s, h) => s.plus(h.total ?? 0), zero) } : {}),
        };
      }),
    );
  });

  return rotas;
}
