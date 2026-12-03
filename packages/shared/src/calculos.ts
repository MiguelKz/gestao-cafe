import { Decimal } from 'decimal.js';

export interface TalhaoDaSafra {
  area: string;
  pes: number | null;
  situacao: 'FORMACAO' | 'PRODUCAO' | 'RECEPA';
  estimativaSacas: string | null;
}

export interface ResumoSafra {
  areaTotal: string;
  areaProdutiva: string;
  pes: number | null;
  estimativaSacas: string | null;
  sacasPorHectare: string | null;
  /** Talhões em produção ainda sem estimativa: o total acima é parcial. */
  talhoesSemEstimativa: number;
}

/** Dados ausentes e divisão por zero resultam em null ("sem dados"), nunca em zero. */
export function resumirSafra(talhoes: readonly TalhaoDaSafra[]): ResumoSafra {
  const soma = (valores: string[]) => valores.reduce((s, v) => s.plus(v), new Decimal(0));
  const produtivos = talhoes.filter((t) => t.situacao === 'PRODUCAO');
  const estimados = produtivos.filter((t) => t.estimativaSacas !== null);
  const areaProdutiva = soma(produtivos.map((t) => t.area));
  const estimativa = estimados.length ? soma(estimados.map((t) => t.estimativaSacas!)) : null;
  // A produtividade considera só a área que tem estimativa, para não diluir o resultado.
  const areaEstimada = soma(estimados.map((t) => t.area));
  const comPes = talhoes.filter((t) => t.pes !== null);

  return {
    areaTotal: soma(talhoes.map((t) => t.area)).toString(),
    areaProdutiva: areaProdutiva.toString(),
    pes: comPes.length ? comPes.reduce((s, t) => s + t.pes!, 0) : null,
    estimativaSacas: estimativa?.toString() ?? null,
    sacasPorHectare:
      estimativa && areaEstimada.gt(0) ? estimativa.div(areaEstimada).toDecimalPlaces(2).toString() : null,
    talhoesSemEstimativa: produtivos.length - estimados.length,
  };
}
