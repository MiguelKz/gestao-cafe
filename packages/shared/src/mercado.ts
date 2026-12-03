import { Decimal } from 'decimal.js';
import { z } from 'zod';
import { data, dinheiro, texto } from './esquemas';

/** Os três preços do mercado nunca se confundem com o preço negociado pelo produtor. */
export const ATIVOS = {
  CAFE_FISICO: { nome: 'Café arábica — referência física', unidade: 'R$ por saca de 60 kg' },
  CAFE_FUTURO: { nome: 'Café arábica — futuro ICE', unidade: 'centavos de US$ por libra-peso' },
  DOLAR: { nome: 'Dólar — PTAX (venda)', unidade: 'R$ por US$' },
} as const;
export type Ativo = keyof typeof ATIVOS;
export const PERIODOS = { 7: '7 dias', 30: '30 dias', 180: '6 meses', 365: '12 meses' } as const;

export interface Ponto {
  data: string;
  valor: string;
  fonte: string;
  manual: boolean;
}

const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
/** Fins de semana e um feriado cabem em 4 dias; além disso o valor é considerado velho. */
export const DIAS_PARA_DESATUALIZAR = 4;

export function resumirCotacao(pontos: readonly Ponto[], hoje: string, dias: number) {
  const ordenados = [...pontos].filter((p) => p.data <= hoje).sort((a, b) => a.data.localeCompare(b.data));
  const atual = ordenados.at(-1) ?? null;
  const anterior = ordenados.at(-2) ?? null;
  const periodo = ordenados.filter((p) => diasEntre(p.data, hoje) <= dias);
  const valores = periodo.map((p) => new Decimal(p.valor));
  const variacao = atual && anterior ? new Decimal(atual.valor).minus(anterior.valor) : null;
  return {
    atual,
    anterior,
    variacao: variacao?.toDecimalPlaces(4).toString() ?? null,
    variacaoPercentual:
      variacao && !new Decimal(anterior!.valor).isZero()
        ? variacao.div(anterior!.valor).times(100).toDecimalPlaces(2).toString()
        : null,
    maxima: valores.length ? Decimal.max(...valores).toString() : null,
    minima: valores.length ? Decimal.min(...valores).toString() : null,
    desatualizada: !!atual && diasEntre(atual.data, hoje) > DIAS_PARA_DESATUALIZAR,
    historico: periodo,
  };
}

/** 1 saca de 60 kg = 132,277 libras-peso. */
export function futuroEmReaisPorSaca(centavosPorLibra: string, ptax: string): string {
  return new Decimal(centavosPorLibra).div(100).times('132.2774').times(ptax).toFixed(2);
}

export const cotacaoManualSchema = z.object({
  ativo: z.enum(['CAFE_FISICO', 'CAFE_FUTURO', 'DOLAR']),
  data,
  valor: dinheiro.refine((v) => Number(v) > 0, 'Deve ser maior que zero'),
  fonte: texto(120),
});
