import { Decimal } from 'decimal.js';
import { NIVEIS, type Categoria, type Criterio, type Natureza, type Nivel, type UnidadeColheita } from './financeiro';

export interface Lancamento {
  valor: string;
  categoria: Categoria;
  natureza: Natureza;
  tipo: 'PREVISTO' | 'REALIZADO';
  talhaoId: string | null;
  criterio: Criterio;
  rateio: { talhaoId: string; percentual: string }[];
}

export interface TalhaoCusto {
  talhaoId: string;
  area: string;
  situacao: 'FORMACAO' | 'PRODUCAO' | 'RECEPA';
  estimativaSacas: string | null;
  sacasColhidas: string | null;
}

export interface VendaCalculo {
  sacas: string;
  precoSaca: string;
  descontos: string;
  impostos: string;
}

export interface EntradaSafra {
  talhoes: TalhaoCusto[];
  lancamentos: Lancamento[];
  vendas: VendaCalculo[];
  colheitaConcluida: boolean;
  encerrada: boolean;
  /** Parcela de formação de safras anteriores, por nível de custo. */
  amortizacao?: Partial<Record<Nivel, string>>;
  precoInformado?: string | null;
  nivel?: Nivel;
  excluir?: readonly Categoria[];
}

const ZERO = new Decimal(0);
const soma = (valores: Decimal.Value[]) => valores.reduce<Decimal>((s, v) => s.plus(v), ZERO);
const texto = (d: Decimal | null, casas = 2) => (d === null ? null : d.toDecimalPlaces(casas).toString());
/** Divisão por zero ou dado ausente resulta em "sem dados". */
const dividir = (a: Decimal | null, b: Decimal | null) => (a === null || b === null || b.isZero() ? null : a.div(b));

/** Converte o que foi colhido em sacas beneficiadas. `rendimento` = quantas unidades fazem 1 saca. */
export function converterColheita(quantidade: string, unidade: UnidadeColheita, rendimento: string | null): string {
  if (unidade === 'SACA_BENEFICIADA') return new Decimal(quantidade).toString();
  const r = new Decimal(rendimento ?? 0);
  if (r.lte(0)) throw new Error('Informe o rendimento para converter em sacas.');
  return new Decimal(quantidade).div(r).toDecimalPlaces(4).toString();
}

/** Divide um valor em centavos proporcionalmente aos pesos, sem perder nem criar centavos. */
export function distribuir(valor: string, pesos: readonly string[]): string[] | null {
  const total = soma([...pesos]);
  if (total.lte(0)) return null;
  const centavos = new Decimal(valor).times(100);
  const exatos = pesos.map((p) => centavos.times(p).div(total));
  const partes = exatos.map((e) => e.floor());
  let sobra = centavos.minus(soma(partes)).toNumber();
  const ordem = exatos
    .map((e, i) => ({ i, resto: e.minus(partes[i]!) }))
    .sort((a, b) => b.resto.cmp(a.resto) || a.i - b.i);
  for (const { i } of ordem) {
    if (sobra <= 0) break;
    partes[i] = partes[i]!.plus(1);
    sobra--;
  }
  return partes.map((p) => p.div(100).toFixed(2));
}

/** Parte de cada talhão em um lançamento. O que não puder ser rateado volta em `semRateio`. */
export function ratear(l: Lancamento, talhoes: readonly TalhaoCusto[]) {
  const partes = new Map<string, Decimal>();
  let alvos: { talhaoId: string; peso: string }[];
  if (l.talhaoId) alvos = [{ talhaoId: l.talhaoId, peso: '1' }];
  else if (l.criterio === 'MANUAL') alvos = l.rateio.map((r) => ({ talhaoId: r.talhaoId, peso: r.percentual }));
  else if (l.criterio === 'PRODUCAO') alvos = talhoes.map((t) => ({ talhaoId: t.talhaoId, peso: t.sacasColhidas ?? '0' }));
  else alvos = talhoes.map((t) => ({ talhaoId: t.talhaoId, peso: t.area }));

  const valores = distribuir(l.valor, alvos.map((a) => a.peso));
  if (!valores) return { partes, semRateio: new Decimal(l.valor) };
  alvos.forEach((a, i) => partes.set(a.talhaoId, new Decimal(valores[i]!)));
  return { partes, semRateio: ZERO };
}

function apropriar(lancamentos: Lancamento[], talhoes: TalhaoCusto[]) {
  const porTalhao = new Map<string, Decimal>();
  let semRateio = ZERO;
  for (const l of lancamentos) {
    const r = ratear(l, talhoes);
    semRateio = semRateio.plus(r.semRateio);
    for (const [id, v] of r.partes) porTalhao.set(id, (porTalhao.get(id) ?? ZERO).plus(v));
  }
  const total = soma(lancamentos.map((l) => l.valor));
  const formacao = soma(talhoes.filter((t) => t.situacao !== 'PRODUCAO').map((t) => porTalhao.get(t.talhaoId) ?? ZERO));
  return { porTalhao, semRateio, total, formacao, producao: total.minus(formacao) };
}

export function calcularSafra(entrada: EntradaSafra) {
  const { talhoes, vendas, colheitaConcluida, encerrada } = entrada;
  const nivel = entrada.nivel ?? 'CT';
  const excluir = new Set(entrada.excluir ?? []);
  const doNivel = (n: Nivel, tipo: Lancamento['tipo']) => {
    const naturezas: readonly Natureza[] = NIVEIS[n].naturezas;
    return entrada.lancamentos.filter(
      (l) => l.tipo === tipo && naturezas.includes(l.natureza) && !excluir.has(l.categoria),
    );
  };
  const amortizacaoDe = (n: Nivel) => new Decimal(entrada.amortizacao?.[n] ?? 0);

  const produtivos = talhoes.filter((t) => t.situacao === 'PRODUCAO');
  const areaProdutiva = soma(produtivos.map((t) => t.area));
  const colhidos = talhoes.filter((t) => t.sacasColhidas !== null);
  const sacasColhidas = colhidos.length ? soma(colhidos.map((t) => t.sacasColhidas!)) : null;
  const estimados = produtivos.filter((t) => t.estimativaSacas !== null);
  const sacasEstimadas = estimados.length ? soma(estimados.map((t) => t.estimativaSacas!)) : null;

  const realizados = doNivel(nivel, 'REALIZADO');
  const previstos = doNivel(nivel, 'PREVISTO');
  const real = apropriar(realizados, talhoes);
  const amortizacao = amortizacaoDe(nivel);
  const temRealizado = realizados.length > 0 || amortizacao.gt(0);
  const custoRealizado = temRealizado ? real.producao.plus(amortizacao) : null;
  const custoPrevisto = previstos.length ? apropriar(previstos, talhoes).producao.plus(amortizacao) : null;

  const custoPorSaca = dividir(custoRealizado, sacasColhidas);
  const custoEstimadoPorSaca = dividir(custoPrevisto, sacasEstimadas);

  // Colheita concluída: vale o realizado. Antes disso: previsto sobre a produção estimada.
  const base = colheitaConcluida
    ? { tipo: 'REAL' as const, custo: custoRealizado, sacas: sacasColhidas }
    : { tipo: 'ESTIMADO' as const, custo: custoPrevisto, sacas: sacasEstimadas };
  const custoBasePorSaca = dividir(base.custo, base.sacas);

  const sacasVendidas = soma(vendas.map((v) => v.sacas));
  const bruto = soma(vendas.map((v) => new Decimal(v.sacas).times(v.precoSaca)));
  const receitaRealizada = bruto.minus(soma(vendas.flatMap((v) => [v.descontos, v.impostos])));

  const informado = entrada.precoInformado ? new Decimal(entrada.precoInformado) : null;
  const media = dividir(bruto, sacasVendidas);
  const preco = informado ?? media;
  const origemPreco = informado ? ('INFORMADO' as const) : media ? ('MEDIA_VENDAS' as const) : null;

  const referencia = colheitaConcluida
    ? (sacasColhidas ?? ZERO)
    : Decimal.max(sacasEstimadas ?? ZERO, sacasColhidas ?? ZERO);
  const aVender = Decimal.max(referencia.minus(sacasVendidas), 0);
  const semProducao = sacasColhidas === null && (colheitaConcluida || sacasEstimadas === null);
  const receitaEstimada = semProducao ? null : aVender.isZero() ? ZERO : preco ? aVender.times(preco) : null;
  const receitaTotal = receitaEstimada === null ? null : receitaRealizada.plus(receitaEstimada);

  const resultadoPorSaca = preco && custoBasePorSaca ? preco.minus(custoBasePorSaca) : null;
  const categorias = new Map<Categoria, Decimal>();
  for (const l of realizados) categorias.set(l.categoria, (categorias.get(l.categoria) ?? ZERO).plus(l.valor));

  const nivelProducao = (n: Nivel) => {
    const lancamentos = doNivel(n, 'REALIZADO');
    const parcela = amortizacaoDe(n);
    if (!lancamentos.length && parcela.isZero()) return null;
    return texto(apropriar(lancamentos, talhoes).producao.plus(parcela));
  };

  return {
    nivel,
    categoriasExcluidas: [...excluir],
    colheitaConcluida,
    areaProdutiva: areaProdutiva.toString(),
    sacasColhidas: texto(sacasColhidas, 4),
    sacasEstimadas: texto(sacasEstimadas, 4),
    custoRealizado: texto(custoRealizado),
    custoPrevisto: texto(custoPrevisto),
    custoFormacao: texto(real.formacao)!,
    amortizacao: texto(amortizacao)!,
    semRateio: texto(real.semRateio)!,
    porNivel: { COE: nivelProducao('COE'), COT: nivelProducao('COT'), CT: nivelProducao('CT') },
    porCategoria: [...categorias]
      .sort((a, b) => b[1].cmp(a[1]))
      .map(([categoria, valor]) => ({ categoria, valor: texto(valor)! })),
    porTalhao: talhoes.map((t) => {
      const custo = real.porTalhao.get(t.talhaoId) ?? null;
      const sacas = t.sacasColhidas === null ? null : new Decimal(t.sacasColhidas);
      return {
        talhaoId: t.talhaoId,
        situacao: t.situacao,
        area: t.area,
        custo: texto(custo),
        custoPorHa: texto(dividir(custo, new Decimal(t.area))),
        sacas: texto(sacas, 4),
        custoPorSaca: t.situacao === 'PRODUCAO' ? texto(dividir(custo, sacas)) : null,
      };
    }),
    custoPorHa: texto(dividir(custoRealizado, areaProdutiva)),
    produtividade: texto(dividir(sacasColhidas, areaProdutiva)),
    custoPorSaca: texto(custoPorSaca),
    custoDefinitivo: colheitaConcluida && encerrada,
    custoEstimadoPorSaca: texto(custoEstimadoPorSaca),
    base: base.tipo,
    precoConsiderado: texto(preco),
    origemPreco,
    resultadoPorSaca: texto(resultadoPorSaca),
    margem: texto(dividir(resultadoPorSaca?.times(100) ?? null, preco)),
    precoEquilibrio: texto(custoBasePorSaca),
    producaoEquilibrio: texto(dividir(base.custo, preco)),
    sacasVendidas: texto(sacasVendidas, 4)!,
    /** Colhido menos vendido. Negativo indica venda futura acima do colhido. */
    estoqueSacas: texto((sacasColhidas ?? ZERO).minus(sacasVendidas), 4)!,
    receitaRealizada: texto(receitaRealizada)!,
    receitaEstimada: texto(receitaEstimada),
    receitaTotal: texto(receitaTotal),
    resultado: texto(receitaTotal && base.custo ? receitaTotal.minus(base.custo) : null),
    resultadoDefinitivo: colheitaConcluida && encerrada && aVender.isZero(),
  };
}

export type IndicadoresSafra = ReturnType<typeof calcularSafra>;
