/** Simuladores e indicação de onde o custo está alto. */
import { custoDeUso, simularSafra, simularSafraSchema, simularVenda, simularVendaSchema } from '@cafe/shared';
import { Router } from 'express';
import { Prisma } from '../generated/prisma/client';
import { exigirAcesso } from '../shared/acesso';
import { exigirLogin } from '../shared/auth';
import { db } from '../shared/db';
import { ErroApp } from '../shared/erros';
import type { Acesso } from '../shared/operacao';
import { safraComAcesso } from '../shared/safra';
import { calcularPropriedade } from './indicadores';
import { parametros } from './maquinas';

const D = (v: Prisma.Decimal | number | string) => new Prisma.Decimal(v);

export const calcular = (acesso: Acesso) =>
  calcularPropriedade(acesso.propriedadeId, acesso.propriedade.amortizacaoAnos ?? 0, { nivel: 'CT', excluir: [] });

const INSUMOS = ['FERTILIZANTES', 'DEFENSIVOS', 'FUNGICIDAS', 'HERBICIDAS', 'INSETICIDAS', 'PULVERIZACAO', 'COMBUSTIVEIS', 'LUBRIFICANTES', 'CORRECAO_SOLO'];

function maiores<T>(itens: T[], valor: (t: T) => Prisma.Decimal | number | string, quantos = 5) {
  return [...itens].sort((a, b) => D(valor(b)).cmp(valor(a))).slice(0, quantos);
}

function somarPor<T>(itens: T[], chave: (t: T) => string | null, valor: (t: T) => Prisma.Decimal | number | string) {
  const m = new Map<string, Prisma.Decimal>();
  for (const i of itens) {
    const k = chave(i);
    if (k !== null) m.set(k, (m.get(k) ?? D(0)).plus(valor(i)));
  }
  return maiores([...m].map(([nome, total]) => ({ nome, total })), (x) => x.total).map((x) => ({
    nome: x.nome,
    valor: x.total.toFixed(2),
  }));
}

export function rotasAnalise() {
  const rotas = Router();

  rotas.post('/safras/:id/simular-venda', exigirLogin, async (req, res) => {
    const { safra, membro } = await safraComAcesso(req.usuarioId, String(req.params.id), 'ver_financeiro');
    const { precos } = simularVendaSchema.parse(req.body);
    const { indicadores: i } = (await calcular(membro)).find((t) => t.safra.id === safra.id)!;
    const real = i.base === 'REAL';
    const custo = real ? i.custoRealizado : i.custoPrevisto;
    const sacas = real ? i.sacasColhidas : i.sacasEstimadas;
    if (custo === null || sacas === null) {
      throw new ErroApp(409, real
        ? 'Faltam despesas ou colheita para simular.'
        : 'Para simular antes da colheita, lance as despesas previstas e a estimativa dos talhões.');
    }
    res.json({
      base: i.base,
      custo,
      sacas,
      sacasVendidas: i.sacasVendidas,
      cenarios: simularVenda({
        custo, sacas, areaProdutiva: i.areaProdutiva, receitaRealizada: i.receitaRealizada,
        sacasVendidas: i.sacasVendidas, precos,
      }),
    });
  });

  /** Ponto de partida do simulador: os talhões e o que a última safra mostrou. */
  rotas.get('/propriedades/:id/simulador', exigirLogin, async (req, res) => {
    const acesso = await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_financeiro');
    const todas = await calcular(acesso);
    const ultima = todas.at(-1);
    const talhoes = ultima?.indicadores.porTalhao.filter((t) => t.situacao === 'PRODUCAO') ?? [];
    const estimativa = (id: string) => ultima!.safra.talhoes.find((t) => t.talhaoId === id)?.estimativaSacas?.toString() ?? null;
    const comCusto = [...todas].reverse().find((t) => t.indicadores.colheitaConcluida && t.indicadores.custoPorHa);
    res.json({
      area: ultima?.indicadores.areaProdutiva ?? null,
      producao: ultima?.indicadores.sacasEstimadas ?? null,
      custoPorHectare: comCusto?.indicadores.custoPorHa ?? null,
      custoDaSafra: comCusto?.safra.nome ?? null,
      talhoes: talhoes.map((t) => {
        const info = ultima!.safra.talhoes.find((x) => x.talhaoId === t.talhaoId)!.talhao;
        return { nome: `${info.codigo} — ${info.nome}`, area: t.area, producao: estimativa(t.talhaoId) };
      }),
    });
  });

  rotas.post('/propriedades/:id/simular', exigirLogin, async (req, res) => {
    await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_financeiro');
    res.json(simularSafra(simularSafraSchema.parse(req.body)));
  });

  rotas.get('/safras/:id/eficiencia', exigirLogin, async (req, res) => {
    const { safra, membro } = await safraComAcesso(req.usuarioId, String(req.params.id), 'ver_financeiro');
    const todas = await calcular(membro);
    const posicao = todas.findIndex((t) => t.safra.id === safra.id);
    const atual = todas[posicao]!;
    const anterior = todas[posicao - 1];

    const [horas, usos] = await Promise.all([
      db.apontamento.findMany({
        where: { safraId: safra.id, canceladoEm: null },
        include: { funcionario: { select: { nome: true } }, atividade: { select: { tipo: true } } },
      }),
      db.usoMaquina.findMany({
        where: { safraId: safra.id, canceladoEm: null },
        include: { maquina: true, atividade: { select: { tipo: true } } },
      }),
    ]);
    const custoDo = (u: (typeof usos)[number]) =>
      custoDeUso(parametros(u.maquina), {
        horas: u.horas.toString(), combustivel: u.combustivel?.toString() ?? null,
        precoLitro: u.precoLitro?.toString() ?? null, operador: null,
      }).total;

    const despesas = atual.safra.despesas;
    const total = (lista: typeof despesas, categoria: string, tipo: string) =>
      lista.filter((d) => d.categoria === categoria && d.tipo === tipo).reduce((s, d) => s.plus(d.valor), D(0));
    const categorias = [...new Set(despesas.map((d) => d.categoria))];

    res.json({
      talhoes: maiores(atual.indicadores.porTalhao.filter((t) => t.custoPorHa !== null), (t) => t.custoPorHa!).map((t) => {
        const info = atual.safra.talhoes.find((x) => x.talhaoId === t.talhaoId)!.talhao;
        return { nome: `${info.codigo} — ${info.nome}`, valor: t.custoPorHa, formacao: t.situacao !== 'PRODUCAO' };
      }),
      atividades: somarPor(
        [
          ...horas.map((h) => ({ tipo: h.atividade?.tipo ?? null, valor: h.total ?? D(0) })),
          ...usos.map((u) => ({ tipo: u.atividade?.tipo ?? null, valor: D(custoDo(u)) })),
        ],
        (x) => x.tipo,
        (x) => x.valor,
      ),
      maquinas: somarPor(usos, (u) => u.maquina.nome, custoDo),
      funcionarios: somarPor(horas, (h) => h.funcionario.nome, (h) => h.total ?? 0),
      insumos: anterior
        ? categorias
            .filter((c) => INSUMOS.includes(c))
            .map((categoria) => {
              const agora = total(despesas, categoria, 'REALIZADO');
              const antes = total(anterior.safra.despesas, categoria, 'REALIZADO');
              return {
                categoria, antes: antes.toFixed(2), agora: agora.toFixed(2),
                variacao: antes.gt(0) ? agora.div(antes).minus(1).times(100).toFixed(1) : null,
              };
            })
            .filter((x) => x.variacao !== null && Number(x.variacao) > 0)
        : [],
      comparadaCom: anterior?.safra.nome ?? null,
      // Comparação do orçamento com o realizado, só onde houve previsão.
      previstoRealizado: maiores(
        categorias
          .map((categoria) => {
            const previsto = total(despesas, categoria, 'PREVISTO');
            const realizado = total(despesas, categoria, 'REALIZADO');
            return { categoria, previsto, realizado, diferenca: realizado.minus(previsto) };
          })
          .filter((x) => x.previsto.gt(0)),
        (x) => x.diferenca,
        8,
      ),
    });
  });

  return rotas;
}
