import { Decimal } from 'decimal.js';
import { z } from 'zod';
import { decimal, decimalOpcional, dinheiro, texto } from './esquemas';

const D = (v: Decimal.Value) => new Decimal(v);
const dividir = (a: Decimal, b: Decimal) => (b.isZero() ? null : a.div(b));
const f = (v: Decimal | null) => (v === null ? null : v.toDecimalPlaces(2).toString());

export const PRECOS_EXEMPLO = ['1000', '1100', '1200', '1300'];

/** Cenários de venda: o que já foi vendido mantém o preço real; o restante usa o preço do cenário. */
export function simularVenda(e: {
  custo: string;
  sacas: string;
  areaProdutiva: string;
  receitaRealizada: string;
  sacasVendidas: string;
  precos: readonly string[];
}) {
  const sacas = D(e.sacas);
  const restantes = Decimal.max(sacas.minus(e.sacasVendidas), 0);
  return e.precos.map((preco) => {
    const receita = D(e.receitaRealizada).plus(restantes.times(preco));
    const lucro = receita.minus(e.custo);
    return {
      preco,
      receita: f(receita)!,
      custo: f(D(e.custo))!,
      lucro: f(lucro)!,
      lucroPorHectare: f(dividir(lucro, D(e.areaProdutiva))),
      lucroPorSaca: f(dividir(lucro, sacas)),
      margem: f(dividir(lucro.times(100), receita)),
    };
  });
}

export const simularVendaSchema = z.object({
  precos: z.array(dinheiro).min(1, 'Informe ao menos um preço').max(8),
});

const percentual = z.coerce.number().min(0).max(90);
export const simularSafraSchema = z.object({
  area: decimal.refine((v) => Number(v) > 0, 'Informe a área'),
  producao: decimalOpcional,
  produtividade: decimalOpcional,
  custoPorHectare: dinheiro,
  custosAdicionais: dinheiro.nullish().transform((v) => v ?? '0'),
  preco: dinheiro.refine((v) => Number(v) > 0, 'Informe o preço esperado'),
  sacasVendidas: decimalOpcional.transform((v) => v ?? '0'),
  precoVendidas: dinheiro.nullish().transform((v) => v ?? null),
  quedaPercentual: percentual.default(20),
  altaPercentual: percentual.default(20),
  talhoes: z.array(z.object({ nome: texto(160), area: decimal, producao: decimalOpcional })).max(500).default([]),
})
  .refine((s) => s.producao !== null || s.produtividade !== null, {
    path: ['producao'],
    message: 'Informe a produção estimada ou a produtividade média',
  })
  .refine((s) => Number(s.sacasVendidas) === 0 || s.precoVendidas !== null, {
    path: ['precoVendidas'],
    message: 'Informe o preço das sacas já vendidas',
  });
export type EntradaSimulacao = z.infer<typeof simularSafraSchema>;

export function simularSafra(e: EntradaSimulacao) {
  const area = D(e.area);
  const base = e.producao !== null ? D(e.producao) : area.times(e.produtividade!);
  const investimento = area.times(e.custoPorHectare).plus(e.custosAdicionais);
  const vendidas = D(e.sacasVendidas);
  const receitaVendida = vendidas.times(e.precoVendidas ?? 0);

  const cenario = (nome: 'Baixa' | 'Média' | 'Alta', fator: Decimal) => {
    const sacas = base.times(fator);
    const receita = receitaVendida.plus(Decimal.max(sacas.minus(vendidas), 0).times(e.preco));
    const lucro = receita.minus(investimento);
    return {
      nome,
      sacas: f(sacas)!,
      produtividade: f(dividir(sacas, area)),
      investimento: f(investimento)!,
      custoPorHectare: f(dividir(investimento, area)),
      custoPorSaca: f(dividir(investimento, sacas)),
      receita: f(receita)!,
      lucro: f(lucro)!,
      margem: f(dividir(lucro.times(100), receita)),
      precoEquilibrio: f(dividir(investimento, sacas)),
      /** Sacas vendidas antecipadamente que a produção do cenário não cobre. */
      faltaEntregar: f(Decimal.max(vendidas.minus(sacas), 0))!,
    };
  };

  const areaTalhoes = e.talhoes.reduce((s, t) => s.plus(t.area), D(0));
  return {
    cenarios: [
      cenario('Baixa', D(1).minus(D(e.quedaPercentual).div(100))),
      cenario('Média', D(1)),
      cenario('Alta', D(1).plus(D(e.altaPercentual).div(100))),
    ],
    // Por talhão, na produção média: custos adicionais rateados por área e todo o café ao preço esperado.
    talhoes: e.talhoes.map((t) => {
      const sacas = t.producao !== null ? D(t.producao) : D(t.area).times(dividir(base, area) ?? 0);
      const parte = dividir(D(t.area), areaTalhoes) ?? D(0);
      const custo = D(t.area).times(e.custoPorHectare).plus(D(e.custosAdicionais).times(parte));
      const receita = sacas.times(e.preco);
      return {
        nome: t.nome,
        area: t.area,
        sacas: f(sacas)!,
        custo: f(custo)!,
        receita: f(receita)!,
        lucro: f(receita.minus(custo))!,
      };
    }),
  };
}
