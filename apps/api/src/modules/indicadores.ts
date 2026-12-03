/** Todos os indicadores são calculados aqui, no servidor, a partir dos lançamentos. */
import {
  calcularSafra,
  CATEGORIAS,
  NIVEIS,
  type Categoria,
  type EntradaSafra,
  type Lancamento,
  type Nivel,
} from '@cafe/shared';
import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '../generated/prisma/client';
import { exigirAcesso } from '../shared/acesso';
import { exigirLogin } from '../shared/auth';
import { db } from '../shared/db';
import { safraComAcesso } from '../shared/safra';

const opcoesSchema = z.object({
  preco: z.string().regex(/^\d{1,9}(\.\d{1,2})?$/, 'Preço inválido').optional(),
  nivel: z.enum(['COE', 'COT', 'CT']).default('CT'),
  excluir: z
    .string()
    .max(600)
    .default('')
    .transform((s) => s.split(',').filter((c): c is Categoria => Object.hasOwn(CATEGORIAS, c))),
});
type Opcoes = z.infer<typeof opcoesSchema>;

const incluir = {
  talhoes: { include: { talhao: { select: { codigo: true, nome: true } } }, orderBy: { talhao: { codigo: 'asc' } } },
  despesas: { where: { canceladaEm: null }, include: { rateio: true } },
  colheitas: { where: { canceladaEm: null } },
  vendas: { where: { canceladaEm: null } },
  // Horas com valor que ainda não viraram despesa.
  apontamentos: { where: { canceladoEm: null, pagamentoId: null, total: { gt: 0 } } },
} satisfies Prisma.SafraInclude;
type SafraCompleta = Prisma.SafraGetPayload<{ include: typeof incluir }>;

function entradaDe(safra: SafraCompleta): EntradaSafra {
  const colhido = new Map<string, Prisma.Decimal>();
  for (const c of safra.colheitas) {
    colhido.set(c.talhaoId, (colhido.get(c.talhaoId) ?? new Prisma.Decimal(0)).plus(c.sacas));
  }
  return {
    talhoes: safra.talhoes.map((t) => ({
      talhaoId: t.talhaoId,
      area: t.area.toString(),
      situacao: t.situacao,
      estimativaSacas: t.estimativaSacas?.toString() ?? null,
      sacasColhidas: colhido.get(t.talhaoId)?.toString() ?? null,
    })),
    lancamentos: safra.despesas.map((d) => ({
      valor: d.valor.toString(),
      categoria: d.categoria as Categoria,
      natureza: d.natureza as Lancamento['natureza'],
      tipo: d.tipo as Lancamento['tipo'],
      talhaoId: d.talhaoId,
      criterio: d.criterio as Lancamento['criterio'],
      rateio: d.rateio.map((r) => ({ talhaoId: r.talhaoId, percentual: r.percentual.toString() })),
    })),
    vendas: safra.vendas.map((v) => ({
      sacas: v.sacas.toString(),
      precoSaca: v.precoSaca.toString(),
      descontos: v.descontos.toString(),
      impostos: v.impostos.toString(),
    })),
    colheitaConcluida: !!safra.colheitaConcluidaEm,
    encerrada: safra.status === 'ENCERRADA',
  };
}

/**
 * Calcula todas as safras da propriedade, em ordem. O custo de formação de cada uma
 * é dividido por `anos` e somado às safras seguintes.
 */
export async function calcularPropriedade(propriedadeId: string, anos: number, opcoes: Opcoes) {
  const safras = await db.safra.findMany({ where: { propriedadeId }, include: incluir, orderBy: { inicio: 'asc' } });
  const niveis = Object.keys(NIVEIS) as Nivel[];
  const formacoes: Record<Nivel, Prisma.Decimal>[] = [];

  return safras.map((safra, i) => {
    const entrada = { ...entradaDe(safra), excluir: opcoes.excluir };
    formacoes.push(
      Object.fromEntries(
        niveis.map((nivel) => [nivel, new Prisma.Decimal(calcularSafra({ ...entrada, nivel }).custoFormacao)]),
      ) as Record<Nivel, Prisma.Decimal>,
    );
    const anteriores = anos > 0 ? formacoes.slice(Math.max(0, i - anos), i) : [];
    const amortizacao = Object.fromEntries(
      niveis.map((nivel) => [
        nivel,
        anteriores.reduce((s, f) => s.plus(f[nivel].div(anos || 1)), new Prisma.Decimal(0)).toFixed(2),
      ]),
    ) as Record<Nivel, string>;
    const indicadores = calcularSafra({
      ...entrada,
      amortizacao,
      nivel: opcoes.nivel,
      precoInformado: opcoes.preco,
    });
    const pendente = safra.apontamentos.reduce((s, h) => s.plus(h.total!), new Prisma.Decimal(0));
    if (pendente.gt(0)) {
      indicadores.custoDefinitivo = false;
      indicadores.resultadoDefinitivo = false;
    }
    return { safra, indicadores: { ...indicadores, maoDeObraPendente: pendente.toFixed(2) } };
  });
}

const cabecalho = (s: SafraCompleta) => ({ id: s.id, nome: s.nome, status: s.status, inicio: s.inicio });

export function rotasIndicadores() {
  const rotas = Router();

  rotas.get('/safras/:id/indicadores', exigirLogin, async (req, res) => {
    const { safra, membro } = await safraComAcesso(req.usuarioId, String(req.params.id), 'ver_financeiro');
    const opcoes = opcoesSchema.parse(req.query);
    const anos = membro.propriedade.amortizacaoAnos ?? 0;
    const todas = await calcularPropriedade(safra.propriedadeId, anos, opcoes);
    const atual = todas.find((t) => t.safra.id === safra.id)!;

    const naturezas: readonly string[] = NIVEIS[opcoes.nivel].naturezas;
    const meses = new Map<string, Prisma.Decimal>();
    for (const d of atual.safra.despesas) {
      if (d.tipo !== 'REALIZADO' || !naturezas.includes(d.natureza) || opcoes.excluir.includes(d.categoria as Categoria)) continue;
      const mes = d.data.toISOString().slice(0, 7);
      meses.set(mes, (meses.get(mes) ?? new Prisma.Decimal(0)).plus(d.valor));
    }
    const nomes = new Map(atual.safra.talhoes.map((t) => [t.talhaoId, `${t.talhao.codigo} — ${t.talhao.nome}`]));

    res.json({
      safra: cabecalho(atual.safra),
      amortizacaoAnos: anos,
      ...atual.indicadores,
      porTalhao: atual.indicadores.porTalhao.map((t) => ({ ...t, nome: nomes.get(t.talhaoId)! })),
      porMes: [...meses].sort().map(([mes, valor]) => ({ mes, valor: valor.toFixed(2) })),
    });
  });

  rotas.get('/propriedades/:id/comparativo', exigirLogin, async (req, res) => {
    const { propriedade } = await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_financeiro');
    const opcoes = opcoesSchema.parse(req.query);
    const todas = await calcularPropriedade(propriedade.id, propriedade.amortizacaoAnos ?? 0, opcoes);

    // Arábica tem bienalidade: a média de 2 e de 4 safras mostra a tendência melhor que um ano só.
    const produtividades = todas.filter((t) => t.safra.colheitaConcluidaEm && t.indicadores.produtividade);
    const media = (n: number) =>
      produtividades.length < n
        ? null
        : produtividades
            .slice(-n)
            .reduce((s, t) => s.plus(t.indicadores.produtividade!), new Prisma.Decimal(0))
            .div(n)
            .toDecimalPlaces(2)
            .toString();

    res.json({
      mediaProdutividade: { duas: media(2), quatro: media(4) },
      safras: todas.map(({ safra, indicadores: i }) => ({
        ...cabecalho(safra),
        colheitaConcluida: i.colheitaConcluida,
        custo: i.custoRealizado,
        custoPorHa: i.custoPorHa,
        sacas: i.sacasColhidas,
        produtividade: i.produtividade,
        custoPorSaca: i.custoPorSaca,
        receita: i.receitaTotal,
        resultado: i.resultado,
        custoDefinitivo: i.custoDefinitivo,
        resultadoDefinitivo: i.resultadoDefinitivo,
      })),
    });
  });

  return rotas;
}
