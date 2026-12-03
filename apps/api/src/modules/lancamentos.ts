/** Despesas, colheitas e vendas de uma safra. Nada é apagado: o registro é cancelado e auditado. */
import { baixaSchema, colheitaSchema, converterColheita, despesaSchema, vendaSchema, type Acao } from '@cafe/shared';
import { Router } from 'express';
import { Prisma } from '../generated/prisma/client';
import { exigirAcesso } from '../shared/acesso';
import { auditar } from '../shared/auditoria';
import { exigirLogin } from '../shared/auth';
import { db, type Transacao } from '../shared/db';
import { ErroApp, naoEncontrado } from '../shared/erros';
import { safraComAcesso, travarSafra, travarSafraAberta } from '../shared/safra';

const dia = (v: string | null) => (v ? new Date(v) : null);

function lerDespesa(corpo: unknown) {
  const { rateio, data, vencimento, pagamento, ...d } = despesaSchema.parse(corpo);
  return { rateio, campos: { ...d, data: new Date(data), vencimento: dia(vencimento), pagamento: dia(pagamento) } };
}

function lerVenda(corpo: unknown) {
  const { data, recebimentoPrevisto, recebidoEm, ...v } = vendaSchema.parse(corpo);
  return { ...v, data: new Date(data), recebimentoPrevisto: dia(recebimentoPrevisto), recebidoEm: dia(recebidoEm) };
}

/** Todo talhão citado num lançamento precisa participar da safra (e, portanto, da mesma propriedade). */
async function exigirParticipantes(tx: Transacao, safraId: string, ids: string[]) {
  if (!ids.length) return;
  const total = await tx.safraTalhao.count({ where: { safraId, talhaoId: { in: ids } } });
  if (total !== new Set(ids).size) throw new ErroApp(400, 'Há um talhão que não participa desta safra.');
}

async function travarColheitaAberta(tx: Transacao, safraId: string) {
  const safra = await travarSafraAberta(tx, safraId);
  if (safra.colheitaConcluidaEm) {
    throw new ErroApp(409, 'A colheita foi concluída. Reabra a colheita antes de alterar.');
  }
}

/** Venda à vista ou troca não pode passar do que foi colhido e ainda não vendido. */
async function exigirEstoque(tx: Transacao, safraId: string, sacas: string, forma: string, ignorarId?: string) {
  if (forma === 'ENTREGA_FUTURA') return;
  const colhido = await tx.colheita.aggregate({ where: { safraId, canceladaEm: null }, _sum: { sacas: true } });
  const vendido = await tx.venda.aggregate({
    where: { safraId, canceladaEm: null, id: ignorarId ? { not: ignorarId } : undefined },
    _sum: { sacas: true },
  });
  const saldo = new Prisma.Decimal(colhido._sum.sacas ?? 0).minus(vendido._sum.sacas ?? 0);
  if (new Prisma.Decimal(sacas).gt(saldo)) {
    throw new ErroApp(409, `Há ${Prisma.Decimal.max(saldo, 0).toString().replace('.', ',')} sacas disponíveis nesta safra. Para vender café ainda não colhido, use “Entrega futura”.`);
  }
}

async function exigirAtividade(tx: Transacao, safraId: string, id: string | null) {
  if (id && !(await tx.atividade.count({ where: { id, safraId } }))) {
    throw new ErroApp(400, 'Atividade não encontrada nesta safra.');
  }
}

function exigirManual(origem: string | null) {
  if (origem) {
    throw new ErroApp(409, origem === 'PAGAMENTO'
      ? 'Esta despesa veio de um pagamento. Cancele o pagamento na tela de horas.'
      : 'Esta despesa foi calculada pelas máquinas. Gere a depreciação de novo na tela de máquinas.');
  }
}

const incluirDespesa = {
  rateio: { select: { talhaoId: true, percentual: true } },
  anexos: { select: { id: true, nome: true, tamanho: true } },
  talhao: { select: { codigo: true, nome: true } },
} satisfies Prisma.DespesaInclude;

export function rotasLancamentos() {
  const rotas = Router();

  async function registro<T extends { safraId: string } | null>(
    usuarioId: string,
    buscar: Promise<T>,
    acao: Acao,
  ) {
    const item = await buscar;
    if (!item) throw naoEncontrado();
    const { safra } = await safraComAcesso(usuarioId, item.safraId, acao);
    return { item: item as NonNullable<T>, propriedadeId: safra.propriedadeId };
  }
  const despesaDe = (usuarioId: string, id: string, acao: Acao) =>
    registro(usuarioId, db.despesa.findFirst({ where: { id, canceladaEm: null }, include: { rateio: true } }), acao);
  const colheitaDe = (usuarioId: string, id: string, acao: Acao) =>
    registro(usuarioId, db.colheita.findFirst({ where: { id, canceladaEm: null } }), acao);
  const vendaDe = (usuarioId: string, id: string, acao: Acao) =>
    registro(usuarioId, db.venda.findFirst({ where: { id, canceladaEm: null } }), acao);

  // ---------- Despesas ----------
  rotas.get('/safras/:id/despesas', exigirLogin, async (req, res) => {
    const { safra } = await safraComAcesso(req.usuarioId, String(req.params.id), 'ver_financeiro');
    res.json(
      await db.despesa.findMany({
        where: { safraId: safra.id, canceladaEm: null },
        include: incluirDespesa,
        orderBy: [{ data: 'desc' }, { criadaEm: 'desc' }],
      }),
    );
  });

  rotas.post('/safras/:id/despesas', exigirLogin, async (req, res) => {
    const { safra } = await safraComAcesso(req.usuarioId, String(req.params.id), 'editar_financeiro');
    const { rateio, campos } = lerDespesa(req.body);
    const criada = await db.$transaction(async (tx) => {
      await travarSafraAberta(tx, safra.id);
      await exigirParticipantes(tx, safra.id, [...rateio.map((r) => r.talhaoId), ...(campos.talhaoId ? [campos.talhaoId] : [])]);
      await exigirAtividade(tx, safra.id, campos.atividadeId);
      const despesa = await tx.despesa.create({
        data: { ...campos, safraId: safra.id, propriedadeId: safra.propriedadeId, rateio: { create: rateio } },
        include: incluirDespesa,
      });
      await auditar(tx, {
        propriedadeId: safra.propriedadeId, usuarioId: req.usuarioId, entidade: 'despesa', registroId: despesa.id,
        acao: 'criar', depois: despesa,
      });
      return despesa;
    });
    res.status(201).json(criada);
  });

  rotas.put('/despesas/:id', exigirLogin, async (req, res) => {
    const { item, propriedadeId } = await despesaDe(req.usuarioId, String(req.params.id), 'editar_financeiro');
    exigirManual(item.origem);
    const { rateio, campos } = lerDespesa(req.body);
    const depois = await db.$transaction(async (tx) => {
      await exigirAtividade(tx, item.safraId, campos.atividadeId);
      await travarSafraAberta(tx, item.safraId);
      await exigirParticipantes(tx, item.safraId, [...rateio.map((r) => r.talhaoId), ...(campos.talhaoId ? [campos.talhaoId] : [])]);
      const despesa = await tx.despesa.update({
        where: { id: item.id },
        data: { ...campos, rateio: { deleteMany: {}, create: rateio } },
        include: incluirDespesa,
      });
      await auditar(tx, {
        propriedadeId, usuarioId: req.usuarioId, entidade: 'despesa', registroId: item.id, acao: 'editar',
        antes: item, depois: despesa,
      });
      return despesa;
    });
    res.json(depois);
  });

  rotas.delete('/despesas/:id', exigirLogin, async (req, res) => {
    const { item, propriedadeId } = await despesaDe(req.usuarioId, String(req.params.id), 'editar_financeiro');
    exigirManual(item.origem);
    await db.$transaction(async (tx) => {
      await travarSafraAberta(tx, item.safraId);
      await tx.despesa.update({ where: { id: item.id }, data: { canceladaEm: new Date() } });
      await auditar(tx, {
        propriedadeId, usuarioId: req.usuarioId, entidade: 'despesa', registroId: item.id, acao: 'cancelar', antes: item,
      });
    });
    res.status(204).end();
  });

  // Registrar o pagamento é movimento de caixa e não altera o custo: vale também em safra encerrada.
  rotas.post('/despesas/:id/pagar', exigirLogin, async (req, res) => {
    const { item, propriedadeId } = await despesaDe(req.usuarioId, String(req.params.id), 'editar_financeiro');
    const { data } = baixaSchema.parse(req.body);
    await db.$transaction(async (tx) => {
      const { count } = await tx.despesa.updateMany({
        where: { id: item.id, pagamento: null, canceladaEm: null, tipo: 'REALIZADO' },
        data: { pagamento: new Date(data) },
      });
      if (!count) throw new ErroApp(409, 'Essa despesa já está paga ou é apenas prevista.');
      await auditar(tx, {
        propriedadeId, usuarioId: req.usuarioId, entidade: 'despesa', registroId: item.id, acao: 'pagar',
        depois: { pagamento: data },
      });
    });
    res.status(204).end();
  });

  // ---------- Colheitas ----------
  rotas.get('/safras/:id/colheitas', exigirLogin, async (req, res) => {
    const { safra } = await safraComAcesso(req.usuarioId, String(req.params.id), 'ver_lavoura');
    res.json(
      await db.colheita.findMany({
        where: { safraId: safra.id, canceladaEm: null },
        include: { talhao: { select: { codigo: true, nome: true } } },
        orderBy: [{ data: 'desc' }, { criadaEm: 'desc' }],
      }),
    );
  });

  function lerColheita(corpo: unknown) {
    const { data, ...c } = colheitaSchema.parse(corpo);
    const rendimento = c.unidade === 'SACA_BENEFICIADA' ? null : c.rendimento;
    return { ...c, rendimento, data: new Date(data), sacas: converterColheita(c.quantidade, c.unidade, rendimento) };
  }

  rotas.post('/safras/:id/colheitas', exigirLogin, async (req, res) => {
    const { safra } = await safraComAcesso(req.usuarioId, String(req.params.id), 'editar_lavoura');
    const dados = lerColheita(req.body);
    const criada = await db.$transaction(async (tx) => {
      await travarColheitaAberta(tx, safra.id);
      await exigirParticipantes(tx, safra.id, [dados.talhaoId]);
      const colheita = await tx.colheita.create({ data: { ...dados, safraId: safra.id } });
      await auditar(tx, {
        propriedadeId: safra.propriedadeId, usuarioId: req.usuarioId, entidade: 'colheita', registroId: colheita.id,
        acao: 'criar', depois: colheita,
      });
      return colheita;
    });
    res.status(201).json(criada);
  });

  rotas.put('/colheitas/:id', exigirLogin, async (req, res) => {
    const { item, propriedadeId } = await colheitaDe(req.usuarioId, String(req.params.id), 'editar_lavoura');
    const dados = lerColheita(req.body);
    const salva = await db.$transaction(async (tx) => {
      await travarColheitaAberta(tx, item.safraId);
      await exigirParticipantes(tx, item.safraId, [dados.talhaoId]);
      const depois = await tx.colheita.update({ where: { id: item.id }, data: dados });
      await auditar(tx, {
        propriedadeId, usuarioId: req.usuarioId, entidade: 'colheita', registroId: item.id, acao: 'editar',
        antes: item, depois,
      });
      return depois;
    });
    res.json(salva);
  });

  rotas.delete('/colheitas/:id', exigirLogin, async (req, res) => {
    const { item, propriedadeId } = await colheitaDe(req.usuarioId, String(req.params.id), 'editar_lavoura');
    await db.$transaction(async (tx) => {
      await travarColheitaAberta(tx, item.safraId);
      await tx.colheita.update({ where: { id: item.id }, data: { canceladaEm: new Date() } });
      await auditar(tx, {
        propriedadeId, usuarioId: req.usuarioId, entidade: 'colheita', registroId: item.id, acao: 'cancelar', antes: item,
      });
    });
    res.status(204).end();
  });

  for (const acao of ['concluir', 'reabrir'] as const) {
    rotas.post(`/safras/:id/colheita/${acao}`, exigirLogin, async (req, res) => {
      const { safra } = await safraComAcesso(req.usuarioId, String(req.params.id), 'editar_lavoura');
      await db.$transaction(async (tx) => {
        const atual = await travarSafraAberta(tx, safra.id);
        if (!!atual.colheitaConcluidaEm === (acao === 'concluir')) {
          throw new ErroApp(409, acao === 'concluir' ? 'A colheita já está concluída.' : 'A colheita não está concluída.');
        }
        if (acao === 'concluir' && !(await tx.colheita.count({ where: { safraId: safra.id, canceladaEm: null } }))) {
          throw new ErroApp(409, 'Lance a produção colhida antes de concluir a colheita.');
        }
        await tx.safra.update({
          where: { id: safra.id },
          data: { colheitaConcluidaEm: acao === 'concluir' ? new Date() : null },
        });
        await auditar(tx, {
          propriedadeId: safra.propriedadeId, usuarioId: req.usuarioId, entidade: 'safra', registroId: safra.id,
          acao: acao === 'concluir' ? 'encerrar' : 'reabrir', motivo: 'Colheita',
        });
      });
      res.status(204).end();
    });
  }

  // ---------- Vendas ----------
  rotas.get('/safras/:id/vendas', exigirLogin, async (req, res) => {
    const { safra } = await safraComAcesso(req.usuarioId, String(req.params.id), 'ver_financeiro');
    res.json(
      await db.venda.findMany({
        where: { safraId: safra.id, canceladaEm: null },
        include: { anexos: { select: { id: true, nome: true, tamanho: true } } },
        orderBy: [{ data: 'desc' }, { criadaEm: 'desc' }],
      }),
    );
  });

  // Café colhido costuma ser vendido meses depois: vendas novas são aceitas em safra encerrada.
  rotas.post('/safras/:id/vendas', exigirLogin, async (req, res) => {
    const { safra } = await safraComAcesso(req.usuarioId, String(req.params.id), 'editar_financeiro');
    const dados = lerVenda(req.body);
    const criada = await db.$transaction(async (tx) => {
      await travarSafra(tx, safra.id);
      await exigirEstoque(tx, safra.id, dados.sacas, dados.forma);
      const venda = await tx.venda.create({
        data: { ...dados, safraId: safra.id, propriedadeId: safra.propriedadeId },
      });
      await auditar(tx, {
        propriedadeId: safra.propriedadeId, usuarioId: req.usuarioId, entidade: 'venda', registroId: venda.id,
        acao: 'criar', depois: venda,
      });
      return venda;
    });
    res.status(201).json(criada);
  });

  rotas.put('/vendas/:id', exigirLogin, async (req, res) => {
    const { item, propriedadeId } = await vendaDe(req.usuarioId, String(req.params.id), 'editar_financeiro');
    const dados = lerVenda(req.body);
    const salva = await db.$transaction(async (tx) => {
      await travarSafraAberta(tx, item.safraId);
      await exigirEstoque(tx, item.safraId, dados.sacas, dados.forma, item.id);
      const depois = await tx.venda.update({ where: { id: item.id }, data: dados });
      await auditar(tx, {
        propriedadeId, usuarioId: req.usuarioId, entidade: 'venda', registroId: item.id, acao: 'editar',
        antes: item, depois,
      });
      return depois;
    });
    res.json(salva);
  });

  rotas.delete('/vendas/:id', exigirLogin, async (req, res) => {
    const { item, propriedadeId } = await vendaDe(req.usuarioId, String(req.params.id), 'editar_financeiro');
    await db.$transaction(async (tx) => {
      await travarSafraAberta(tx, item.safraId);
      await tx.venda.update({ where: { id: item.id }, data: { canceladaEm: new Date() } });
      await auditar(tx, {
        propriedadeId, usuarioId: req.usuarioId, entidade: 'venda', registroId: item.id, acao: 'cancelar', antes: item,
      });
    });
    res.status(204).end();
  });

  rotas.post('/vendas/:id/receber', exigirLogin, async (req, res) => {
    const { item, propriedadeId } = await vendaDe(req.usuarioId, String(req.params.id), 'editar_financeiro');
    const { data } = baixaSchema.parse(req.body);
    await db.$transaction(async (tx) => {
      const { count } = await tx.venda.updateMany({
        where: { id: item.id, recebidoEm: null, canceladaEm: null },
        data: { recebidoEm: new Date(data) },
      });
      if (!count) throw new ErroApp(409, 'Essa venda já foi recebida.');
      await auditar(tx, {
        propriedadeId, usuarioId: req.usuarioId, entidade: 'venda', registroId: item.id, acao: 'receber',
        depois: { recebidoEm: data },
      });
    });
    res.status(204).end();
  });

  // ---------- Contas a pagar, a receber e fluxo de caixa ----------
  rotas.get('/propriedades/:id/caixa', exigirLogin, async (req, res) => {
    const { propriedade } = await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_financeiro');
    const filtro = { propriedadeId: propriedade.id, canceladaEm: null };
    const [despesas, vendas] = await Promise.all([
      // Só desembolsos passam pelo caixa; depreciação e valores imputados não.
      db.despesa.findMany({
        where: { ...filtro, tipo: 'REALIZADO', natureza: 'DESEMBOLSO' },
        orderBy: [{ vencimento: 'asc' }, { data: 'asc' }],
      }),
      // Troca por insumos não movimenta dinheiro.
      db.venda.findMany({
        where: { ...filtro, forma: { not: 'TROCA' } },
        orderBy: [{ recebimentoPrevisto: 'asc' }, { data: 'asc' }],
      }),
    ]);
    const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: propriedade.fuso }).format(new Date());
    const atrasado = (d: Date | null) => !!d && d.toISOString().slice(0, 10) < hoje;
    const liquido = (v: (typeof vendas)[number]) => v.sacas.times(v.precoSaca).minus(v.descontos).minus(v.impostos);

    const meses = new Map<string, { entradas: Prisma.Decimal; saidas: Prisma.Decimal }>();
    const somar = (data: Date, campo: 'entradas' | 'saidas', valor: Prisma.Decimal) => {
      const mes = data.toISOString().slice(0, 7);
      const atual = meses.get(mes) ?? { entradas: new Prisma.Decimal(0), saidas: new Prisma.Decimal(0) };
      atual[campo] = atual[campo].plus(valor);
      meses.set(mes, atual);
    };
    for (const d of despesas) if (d.pagamento) somar(d.pagamento, 'saidas', d.valor);
    for (const v of vendas) if (v.recebidoEm) somar(v.recebidoEm, 'entradas', liquido(v));

    res.json({
      aPagar: despesas
        .filter((d) => !d.pagamento)
        .map((d) => ({ id: d.id, descricao: d.descricao, valor: d.valor, vencimento: d.vencimento, vencida: atrasado(d.vencimento) })),
      aReceber: vendas
        .filter((v) => !v.recebidoEm)
        .map((v) => ({
          id: v.id, descricao: v.comprador, valor: liquido(v).toDecimalPlaces(2),
          vencimento: v.recebimentoPrevisto, vencida: atrasado(v.recebimentoPrevisto),
        })),
      fluxo: [...meses].sort().map(([mes, m]) => ({
        mes, entradas: m.entradas.toDecimalPlaces(2), saidas: m.saidas.toDecimalPlaces(2),
        saldo: m.entradas.minus(m.saidas).toDecimalPlaces(2),
      })),
    });
  });

  return rotas;
}
