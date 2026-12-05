/** Os 14 relatórios, com os mesmos números das telas, em tela, PDF e Excel. */
import {
  CATEGORIAS, CONTRATACOES, formatarData, MODALIDADES, NIVEIS, pode, STATUS_ATIVIDADE, TIPOS_ATIVIDADE, TIPOS_MAQUINA,
  custoDeUso, type Acao, type Categoria,
  data as dataValida,
} from '@cafe/shared';
import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '../generated/prisma/client';
import { exigirAcesso } from '../shared/acesso';
import { exigirLogin } from '../shared/auth';
import { db } from '../shared/db';
import { naoEncontrado } from '../shared/erros';
import { permitido, veValores, type Acesso } from '../shared/operacao';
import { paraPdf, paraXlsx, type Coluna, type Relatorio } from '../shared/exportar';
import { calcular } from './analise';
import { parametros } from './maquinas';


const FILTROS = ['safraId', 'talhaoId', 'de', 'ate', 'categoria', 'funcionarioId', 'maquinaId', 'tipo'] as const;
type Filtro = (typeof FILTROS)[number];
type Filtros = Partial<Record<Filtro, string>>;
type Linha = Record<string, string | number | null>;

const filtrosSchema = z.object({
  safraId: z.string().max(60).optional(),
  talhaoId: z.string().max(60).optional(),
  de: dataValida.optional(),
  ate: dataValida.optional(),
  categoria: z.string().max(40).optional(),
  funcionarioId: z.string().max(60).optional(),
  maquinaId: z.string().max(60).optional(),
  tipo: z.string().max(40).optional(),
});

interface Definicao {
  titulo: string;
  acao: Acao;
  filtros: readonly Filtro[];
  metodologia: string;
  gerar: (acesso: Acesso, f: Filtros) => Promise<{ colunas: Coluna[]; linhas: Linha[] }>;
}

const t = (chave: string, titulo: string): Coluna => ({ chave, titulo, tipo: 'texto' });
const n = (chave: string, titulo: string): Coluna => ({ chave, titulo, tipo: 'numero' });
const m = (chave: string, titulo: string): Coluna => ({ chave, titulo, tipo: 'moeda' });
const d = (chave: string, titulo: string): Coluna => ({ chave, titulo, tipo: 'data' });
const data = (v: Date | null | undefined) => (v ? v.toISOString().slice(0, 10) : null);
const texto = (v: { toString(): string } | null | undefined) => (v === null || v === undefined ? null : v.toString());
const nome = <T extends Record<string, string>>(mapa: T, chave: string) => mapa[chave as keyof T] ?? chave;

const periodo = (f: Filtros) =>
  f.de || f.ate ? { gte: f.de ? new Date(`${f.de}T00:00:00Z`) : undefined, lte: f.ate ? new Date(`${f.ate}T23:59:59Z`) : undefined } : undefined;

const safras = async (acesso: Acesso, f: Filtros) => (await calcular(acesso)).filter((s) => !f.safraId || s.safra.id === f.safraId);

/** Uma linha por talhão de cada safra. */
async function porTalhao(acesso: Acesso, f: Filtros) {
  return (await safras(acesso, f)).flatMap(({ safra, indicadores }) =>
    indicadores.porTalhao
      .filter((x) => !f.talhaoId || x.talhaoId === f.talhaoId)
      .map((x) => {
        const st = safra.talhoes.find((s) => s.talhaoId === x.talhaoId)!;
        return { safra, x, st };
      }),
  );
}

const atividades = (acesso: Acesso, f: Filtros) =>
  db.atividade.findMany({
    where: {
      propriedadeId: acesso.propriedadeId, safraId: f.safraId, talhaoId: f.talhaoId, responsavelId: f.funcionarioId,
      tipo: f.tipo, data: periodo(f), maquinaId: f.maquinaId,
    },
    include: {
      talhao: true, responsavel: true, maquina: true, safra: true,
      apontamentos: { where: { canceladoEm: null } },
    },
    orderBy: { data: 'asc' },
  });

export const RELATORIOS: Record<string, Definicao> = {
  producao: {
    titulo: 'Produção por safra', acao: 'ver_lavoura', filtros: ['safraId'],
    metodologia: 'Sacas de 60 kg beneficiadas. Diferença = colhido - estimado.',
    gerar: async (a, f) => ({
      colunas: [t('safra', 'Safra'), n('area', 'Área produtiva (ha)'), n('estimada', 'Estimada'), n('colhida', 'Colhida'), n('diferenca', 'Diferença'), n('percentual', 'Variação (%)'), t('situacao', 'Colheita')],
      linhas: (await safras(a, f)).map(({ safra, indicadores: i }) => {
        const dif = i.sacasColhidas && i.sacasEstimadas ? new Prisma.Decimal(i.sacasColhidas).minus(i.sacasEstimadas) : null;
        return {
          safra: safra.nome, area: i.areaProdutiva, estimada: i.sacasEstimadas, colhida: i.sacasColhidas, diferenca: texto(dif),
          percentual: dif && Number(i.sacasEstimadas) > 0 ? dif.div(i.sacasEstimadas!).times(100).toFixed(1) : null,
          situacao: i.colheitaConcluida ? 'Concluída' : 'Em aberto',
        };
      }),
    }),
  },
  produtividade: {
    titulo: 'Produtividade por hectare', acao: 'ver_lavoura', filtros: ['safraId'],
    metodologia: 'Sacas colhidas ÷ área em produção. Sacas por pé usa os pés dos talhões em produção.',
    gerar: async (a, f) => ({
      colunas: [t('safra', 'Safra'), n('area', 'Área produtiva (ha)'), n('sacas', 'Sacas colhidas'), n('porHa', 'Sacas/ha'), n('porPe', 'Sacas por mil pés')],
      linhas: (await safras(a, f)).map(({ safra, indicadores: i }) => {
        const pes = safra.talhoes.filter((x) => x.situacao === 'PRODUCAO').reduce((s, x) => s + (x.pes ?? 0), 0);
        return {
          safra: safra.nome, area: i.areaProdutiva, sacas: i.sacasColhidas, porHa: i.produtividade,
          porPe: i.sacasColhidas && pes ? new Prisma.Decimal(i.sacasColhidas).times(1000).div(pes).toFixed(2) : null,
        };
      }),
    }),
  },
  talhoes: {
    titulo: 'Relatório por talhão', acao: 'ver_lavoura', filtros: ['safraId', 'talhaoId'],
    metodologia: 'Situação, área e variedade como registradas em cada safra.',
    gerar: async (a, f) => ({
      colunas: [t('safra', 'Safra'), t('talhao', 'Talhão'), t('variedade', 'Variedade'), n('area', 'Área (ha)'), n('pes', 'Pés'), n('estimada', 'Estimada'), n('colhida', 'Colhida'), n('porHa', 'Sacas/ha')],
      linhas: (await porTalhao(a, f)).map(({ safra, x, st }) => ({
        safra: safra.nome, talhao: `${st.talhao.codigo} — ${st.talhao.nome}`, variedade: st.variedade, area: x.area, pes: st.pes,
        estimada: texto(st.estimativaSacas), colhida: x.sacas,
        porHa: x.sacas && Number(x.area) > 0 ? new Prisma.Decimal(x.sacas).div(x.area).toFixed(2) : null,
      })),
    }),
  },
  custo_hectare: {
    titulo: 'Custos por hectare', acao: 'ver_financeiro', filtros: ['safraId', 'talhaoId'],
    metodologia: `${NIVEIS.CT.nome}: despesas realizadas, rateadas conforme cada lançamento. Sem a amortização de formação.`,
    gerar: async (a, f) => ({
      colunas: [t('safra', 'Safra'), t('talhao', 'Talhão'), n('area', 'Área (ha)'), m('custo', 'Custo'), m('porHa', 'Custo/ha')],
      linhas: (await porTalhao(a, f)).map(({ safra, x, st }) => ({
        safra: safra.nome, talhao: `${st.talhao.codigo} — ${st.talhao.nome}`, area: x.area, custo: x.custo, porHa: x.custoPorHa,
      })),
    }),
  },
  custo_saca: {
    titulo: 'Custo real por saca', acao: 'ver_financeiro', filtros: ['safraId'],
    metodologia: 'Custo de produção ÷ sacas colhidas (real) e custo previsto ÷ sacas estimadas (estimado). Formação à parte, com amortização.',
    gerar: async (a, f) => ({
      colunas: [t('safra', 'Safra'), m('coe', 'Custo efetivo'), m('cot', 'Operacional total'), m('ct', 'Custo total'), n('sacas', 'Sacas'), m('real', 'Real por saca'), m('estimado', 'Estimado por saca'), t('situacao', 'Situação')],
      linhas: (await safras(a, f)).map(({ safra, indicadores: i }) => ({
        safra: safra.nome, coe: i.porNivel.COE, cot: i.porNivel.COT, ct: i.porNivel.CT, sacas: i.sacasColhidas, real: i.custoPorSaca,
        estimado: i.custoEstimadoPorSaca, situacao: i.custoDefinitivo ? 'Definitivo' : 'Parcial ou estimado',
      })),
    }),
  },
  funcionarios: {
    titulo: 'Funcionários', acao: 'ver_operacao', filtros: ['funcionarioId'],
    metodologia: 'Cadastro atual. Valores aparecem só para quem vê o financeiro. Não substitui a folha de pagamento.',
    gerar: async (a, f) => {
      const lista = await db.funcionario.findMany({
        where: { propriedadeId: a.propriedadeId, id: f.funcionarioId },
        include: { remuneracoes: { orderBy: { vigenteDe: 'desc' } } },
        orderBy: { nome: 'asc' },
      });
      return {
        colunas: [t('nome', 'Nome'), t('funcao', 'Função'), t('contratacao', 'Contratação'), d('desde', 'Desde'), t('situacao', 'Situação'), ...(veValores(a) ? [t('modalidade', 'Modalidade'), m('valor', 'Valor vigente')] : [])],
        linhas: lista.map((x) => ({
          nome: x.nome, funcao: x.funcao, contratacao: nome(CONTRATACOES, x.contratacao), desde: data(x.dataContratacao),
          situacao: x.arquivadoEm ? 'Arquivado' : 'Ativo',
          modalidade: x.remuneracoes[0] ? nome(MODALIDADES, x.remuneracoes[0].modalidade) : null,
          valor: veValores(a) ? texto(x.remuneracoes[0]?.valor) : null,
        })),
      };
    },
  },
  horas: {
    titulo: 'Horas trabalhadas', acao: 'ver_operacao', filtros: ['safraId', 'talhaoId', 'de', 'ate', 'funcionarioId', 'maquinaId'],
    metodologia: 'Lançamentos não cancelados. O valor é o apropriado pelas horas; no mensalista, só adicionais.',
    gerar: async (a, f) => {
      const lista = await db.apontamento.findMany({
        where: {
          safra: { propriedadeId: a.propriedadeId }, safraId: f.safraId, talhaoId: f.talhaoId, funcionarioId: f.funcionarioId,
          maquinaId: f.maquinaId, inicioEm: periodo(f), canceladoEm: null,
        },
        include: { funcionario: true, atividade: true, talhao: true, maquina: true },
        orderBy: { inicioEm: 'asc' },
      });
      return {
        colunas: [d('data', 'Data'), t('funcionario', 'Funcionário'), t('inicio', 'Início'), t('fim', 'Fim'), n('horas', 'Horas'), t('atividade', 'Atividade'), t('talhao', 'Talhão'), t('maquina', 'Máquina'), ...(veValores(a) ? [m('valor', 'Valor')] : [])],
        linhas: lista.map((x) => ({
          data: data(x.inicioEm), funcionario: x.funcionario.nome, inicio: x.inicioEm.toISOString().slice(11, 16),
          fim: x.fimEm.toISOString().slice(11, 16), horas: texto(x.horas), atividade: x.atividade?.nome ?? null,
          talhao: x.talhao?.codigo ?? null, maquina: x.maquina?.nome ?? null, valor: veValores(a) ? texto(x.total) : null,
        })),
      };
    },
  },
  maquinas: {
    titulo: 'Maquinários', acao: 'ver_operacao', filtros: ['safraId', 'talhaoId', 'de', 'ate', 'maquinaId'],
    metodologia: 'Soma dos usos registrados. O custo é uma análise (combustível, manutenção, peças e depreciação, sem operador) e não é um novo gasto.',
    gerar: async (a, f) => {
      const maquinas = await db.maquina.findMany({
        where: { propriedadeId: a.propriedadeId, id: f.maquinaId },
        include: { usos: { where: { canceladoEm: null, safraId: f.safraId, talhaoId: f.talhaoId, inicioEm: periodo(f) } } },
        orderBy: { nome: 'asc' },
      });
      return {
        colunas: [t('nome', 'Máquina'), t('tipo', 'Tipo'), n('horimetro', 'Horímetro'), n('usos', 'Usos'), n('horas', 'Horas'), n('area', 'Hectares'), n('combustivel', 'Combustível (L)'), ...(veValores(a) ? [m('custo', 'Custo')] : [])],
        linhas: maquinas.map((x) => {
          const soma = (v: (u: (typeof x.usos)[number]) => Prisma.Decimal | number | string) =>
            x.usos.reduce((s, u) => s.plus(v(u)), new Prisma.Decimal(0)).toDecimalPlaces(2).toString();
          return {
            nome: x.nome, tipo: nome(TIPOS_MAQUINA, x.tipo), horimetro: texto(x.horimetro), usos: x.usos.length,
            horas: soma((u) => u.horas), area: soma((u) => u.area ?? 0), combustivel: soma((u) => u.combustivel ?? 0),
            custo: veValores(a)
              ? soma((u) => custoDeUso(parametros(x), { horas: u.horas.toString(), combustivel: texto(u.combustivel), precoLitro: texto(u.precoLitro), operador: null }).total)
              : null,
          };
        }),
      };
    },
  },
  despesas: {
    titulo: 'Despesas', acao: 'ver_financeiro', filtros: ['safraId', 'talhaoId', 'de', 'ate', 'categoria'],
    metodologia: 'Lançamentos não cancelados, previstos e realizados identificados. Com talhão escolhido, só as despesas lançadas direto nele.',
    gerar: async (a, f) => {
      const lista = await db.despesa.findMany({
        where: { propriedadeId: a.propriedadeId, safraId: f.safraId, talhaoId: f.talhaoId, categoria: f.categoria, data: periodo(f), canceladaEm: null },
        include: { safra: true, talhao: true },
        orderBy: { data: 'asc' },
      });
      return {
        colunas: [d('data', 'Data'), t('safra', 'Safra'), t('descricao', 'Descrição'), t('categoria', 'Categoria'), t('tipo', 'Lançamento'), t('talhao', 'Talhão'), m('valor', 'Valor'), d('pagamento', 'Pago em'), t('fornecedor', 'Fornecedor')],
        linhas: lista.map((x) => ({
          data: data(x.data), safra: x.safra.nome, descricao: x.descricao, categoria: CATEGORIAS[x.categoria as Categoria],
          tipo: x.tipo === 'PREVISTO' ? 'Previsto' : 'Realizado', talhao: x.talhao?.codigo ?? 'Rateada', valor: texto(x.valor),
          pagamento: data(x.pagamento), fornecedor: x.fornecedor,
        })),
      };
    },
  },
  financeiro: {
    titulo: 'Financeiro da safra', acao: 'ver_financeiro', filtros: ['safraId'],
    metodologia: 'Receita realizada = vendas líquidas. Estimada = café por vender ao preço médio das vendas.',
    gerar: async (a, f) => ({
      colunas: [t('safra', 'Safra'), m('custo', 'Custo de produção'), m('formacao', 'Formação'), m('realizada', 'Receita realizada'), m('estimada', 'Receita estimada'), m('total', 'Receita total'), m('resultado', 'Resultado'), t('situacao', 'Situação')],
      linhas: (await safras(a, f)).map(({ safra, indicadores: i }) => ({
        safra: safra.nome, custo: i.custoRealizado, formacao: i.custoFormacao, realizada: i.receitaRealizada, estimada: i.receitaEstimada,
        total: i.receitaTotal, resultado: i.resultado, situacao: i.resultadoDefinitivo ? 'Definitivo' : 'Estimado',
      })),
    }),
  },
  lucro: {
    titulo: 'Lucro estimado', acao: 'ver_financeiro', filtros: ['safraId'],
    metodologia: 'Preço considerado = média das vendas da safra. Resultado por saca = preço - custo por saca. Margem sobre o preço.',
    gerar: async (a, f) => ({
      colunas: [t('safra', 'Safra'), m('preco', 'Preço considerado'), m('custo', 'Custo por saca'), m('porSaca', 'Resultado por saca'), n('margem', 'Margem (%)'), n('equilibrio', 'Produção de equilíbrio'), m('resultado', 'Resultado'), t('situacao', 'Situação')],
      linhas: (await safras(a, f)).map(({ safra, indicadores: i }) => ({
        safra: safra.nome, preco: i.precoConsiderado, custo: i.precoEquilibrio, porSaca: i.resultadoPorSaca, margem: i.margem,
        equilibrio: i.producaoEquilibrio, resultado: i.resultado, situacao: i.resultadoDefinitivo ? 'Definitivo' : 'Estimado',
      })),
    }),
  },
  comparativo: {
    titulo: 'Comparativo entre safras', acao: 'ver_financeiro', filtros: [],
    metodologia: 'Variação do custo só entre safras com colheita concluída. O arábica tem bienalidade: compare mais de um ano.',
    gerar: async (a) => {
      const todas = await calcular(a);
      return {
        colunas: [t('safra', 'Safra'), n('sacas', 'Sacas'), n('porHa', 'Sacas/ha'), m('custo', 'Custo'), m('custoHa', 'Custo/ha'), m('custoSaca', 'Custo/saca'), n('variacao', 'Variação do custo (%)'), m('receita', 'Receita'), m('resultado', 'Resultado')],
        linhas: todas.map(({ safra, indicadores: i }, k) => {
          const antes = todas[k - 1]?.indicadores;
          const variacao = antes?.colheitaConcluida && i.colheitaConcluida && Number(antes.custoRealizado) > 0 && i.custoRealizado
            ? new Prisma.Decimal(i.custoRealizado).div(antes.custoRealizado!).minus(1).times(100).toFixed(1) : null;
          return {
            safra: safra.nome, sacas: i.sacasColhidas, porHa: i.produtividade, custo: i.custoRealizado, custoHa: i.custoPorHa,
            custoSaca: i.custoPorSaca, variacao, receita: i.receitaTotal, resultado: i.resultado,
          };
        }),
      };
    },
  },
  atividades_tratorista: {
    titulo: 'Atividades por tratorista', acao: 'ver_operacao', filtros: ['safraId', 'de', 'ate', 'funcionarioId', 'maquinaId', 'tipo'],
    metodologia: 'Atividades pelo responsável. Período pela data programada.',
    gerar: async (a, f) => ({
      colunas: [t('funcionario', 'Responsável'), d('data', 'Data'), t('atividade', 'Atividade'), t('tipo', 'Serviço'), t('talhao', 'Talhão'), t('status', 'Status'), d('concluida', 'Concluída em'), n('horas', 'Horas'), n('hectares', 'Hectares')],
      linhas: (await atividades(a, f))
        .map((x) => ({
          funcionario: x.responsavel?.nome ?? 'Sem responsável', data: data(x.data), atividade: x.nome, tipo: nome(TIPOS_ATIVIDADE, x.tipo),
          talhao: x.talhao?.codigo ?? null, status: nome(STATUS_ATIVIDADE, x.status), concluida: data(x.concluidaEm),
          horas: x.apontamentos.reduce((s, h) => s.plus(h.horas), new Prisma.Decimal(0)).toString(), hectares: texto(x.hectares),
        }))
        .sort((p, q) => p.funcionario.localeCompare(q.funcionario)),
    }),
  },
  servicos_talhao: {
    titulo: 'Serviços por talhão', acao: 'ver_operacao', filtros: ['safraId', 'talhaoId', 'de', 'ate', 'maquinaId', 'tipo'],
    metodologia: 'Atividades pelo talhão. Período pela data programada.',
    gerar: async (a, f) => ({
      colunas: [t('talhao', 'Talhão'), d('data', 'Data'), t('servico', 'Atividade'), t('tipo', 'Serviço'), t('status', 'Status'), t('responsavel', 'Responsável'), t('maquina', 'Máquina'), t('safra', 'Safra')],
      linhas: (await atividades(a, f))
        .map((x) => ({
          talhao: x.talhao ? `${x.talhao.codigo} — ${x.talhao.nome}` : 'Sem talhão', data: data(x.data), servico: x.nome,
          tipo: nome(TIPOS_ATIVIDADE, x.tipo), status: nome(STATUS_ATIVIDADE, x.status), responsavel: x.responsavel?.nome ?? null,
          maquina: x.maquina?.nome ?? null, safra: x.safra.nome,
        }))
        .sort((p, q) => p.talhao.localeCompare(q.talhao)),
    }),
  },
};

const ROTULOS: Record<Filtro, string> = {
  safraId: 'Safra', talhaoId: 'Talhão', de: 'De', ate: 'Até', categoria: 'Categoria', funcionarioId: 'Funcionário',
  maquinaId: 'Máquina', tipo: 'Tipo de atividade',
};

/** Descreve os filtros aplicados e recusa ids de outra propriedade. */
async function descrever(propriedadeId: string, aceitos: readonly Filtro[], f: Filtros) {
  const textos: string[] = [];
  for (const chave of aceitos) {
    const v = f[chave];
    if (!v) continue;
    let valor: string | null | undefined = v;
    if (chave === 'safraId') valor = (await db.safra.findFirst({ where: { id: v, propriedadeId } }))?.nome;
    if (chave === 'talhaoId') valor = (await db.talhao.findFirst({ where: { id: v, propriedadeId } }))?.codigo;
    if (chave === 'funcionarioId') valor = (await db.funcionario.findFirst({ where: { id: v, propriedadeId } }))?.nome;
    if (chave === 'maquinaId') valor = (await db.maquina.findFirst({ where: { id: v, propriedadeId } }))?.nome;
    if (chave === 'categoria') valor = nome(CATEGORIAS, v);
    if (chave === 'tipo') valor = nome(TIPOS_ATIVIDADE, v);
    if (chave === 'de' || chave === 'ate') valor = formatarData(v);
    if (!valor) throw naoEncontrado();
    textos.push(`${ROTULOS[chave]}: ${valor}`);
  }
  return textos;
}

export function rotasRelatorios() {
  const rotas = Router();

  rotas.get('/propriedades/:id/relatorios', exigirLogin, async (req, res) => {
    const acesso = await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_lavoura');
    res.json(
      Object.entries(RELATORIOS)
        .filter(([, r]) => pode(acesso.perfil, acesso.permissoes, r.acao))
        .map(([id, r]) => ({ id, titulo: r.titulo, filtros: r.filtros })),
    );
  });

  rotas.get('/propriedades/:id/relatorios/:relatorio', exigirLogin, async (req, res) => {
    const definicao = RELATORIOS[String(req.params.relatorio)];
    const acesso = await exigirAcesso(req.usuarioId, String(req.params.id), definicao?.acao ?? 'ver_lavoura');
    if (!definicao || !permitido(acesso, definicao.acao)) throw naoEncontrado();
    const formato = z.enum(['json', 'pdf', 'xlsx']).default('json').parse(req.query.formato);
    const todos = filtrosSchema.parse(req.query);
    // Só valem os filtros que o relatório declara, e é isso que ele informa.
    const filtros: Filtros = Object.fromEntries(definicao.filtros.flatMap((k) => (todos[k] ? [[k, todos[k]]] : [])));
    const descritos = await descrever(acesso.propriedadeId, definicao.filtros, filtros);
    const relatorio: Relatorio = {
      titulo: definicao.titulo,
      propriedade: acesso.propriedade.nome,
      demonstracao: acesso.propriedade.demonstracao,
      filtros: descritos,
      metodologia: definicao.metodologia,
      geradoEm: new Date().toLocaleString('pt-BR', { timeZone: acesso.propriedade.fuso }),
      ...(await definicao.gerar(acesso, filtros)),
    };
    if (formato === 'json') return void res.json(relatorio);

    const arquivo = formato === 'pdf' ? await paraPdf(relatorio) : await paraXlsx(relatorio);
    res.set({
      'content-type': formato === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="${String(req.params.relatorio)}.${formato}"`,
      'cache-control': 'private, no-store',
    });
    res.send(arquivo);
  });

  return rotas;
}
