import { describe, expect, it } from 'vitest';
import { futuroEmReaisPorSaca, resumirCotacao, type Ponto } from './mercado';
import { simularSafra, simularSafraSchema, simularVenda } from './simulacao';

const p = (data: string, valor: string): Ponto => ({ data, valor, fonte: 'teste', manual: false });

describe('cotações', () => {
  const pontos = [p('2026-12-02', '5.50'), p('2026-11-30', '5.00'), p('2026-12-01', '5.40'), p('2026-01-01', '9')];

  it('calcula variação, máxima e mínima só dentro do período', () => {
    const r = resumirCotacao(pontos, '2026-12-03', 30);
    expect(r).toMatchObject({
      variacao: '0.1', variacaoPercentual: '1.85', maxima: '5.5', minima: '5', desatualizada: false,
    });
    expect(r.atual?.data).toBe('2026-12-02');
    expect(r.historico).toHaveLength(3);
  });

  it('marca como desatualizado e não inventa quando não há dados', () => {
    expect(resumirCotacao(pontos, '2026-12-10', 30).desatualizada).toBe(true);
    expect(resumirCotacao([], '2026-12-03', 30)).toMatchObject({ atual: null, variacao: null, maxima: null });
  });

  it('converte o futuro de centavos por libra para reais por saca', () => {
    expect(futuroEmReaisPorSaca('300', '5')).toBe('1984.16');
  });
});

describe('simulador de venda', () => {
  it('mantém o preço do que já foi vendido', () => {
    const [r] = simularVenda({
      custo: '180000', sacas: '1200', areaProdutiva: '30', receitaRealizada: '200000', sacasVendidas: '200', precos: ['1000'],
    });
    expect(r).toMatchObject({
      receita: '1200000', lucro: '1020000', lucroPorHectare: '34000', lucroPorSaca: '850', margem: '85',
    });
  });
});

describe('simulador da próxima safra', () => {
  const entrada = (extra: object = {}) =>
    simularSafraSchema.parse({ area: '30', produtividade: '40', custoPorHectare: '6000', preco: '1000', ...extra });

  it('calcula os três cenários', () => {
    const { cenarios } = simularSafra(entrada());
    expect(cenarios.map((c) => c.sacas)).toEqual(['960', '1200', '1440']);
    expect(cenarios[1]).toMatchObject({ investimento: '180000', custoPorSaca: '150', precoEquilibrio: '150', lucro: '1020000' });
  });

  it('considera venda antecipada e avisa quando a produção não cobre', () => {
    const [baixa] = simularSafra(entrada({ sacasVendidas: '1000', precoVendidas: '900', quedaPercentual: 50 })).cenarios;
    expect(baixa).toMatchObject({ sacas: '600', receita: '900000', faltaEntregar: '400' });
  });

  it('divide o resultado por talhão', () => {
    const { talhoes } = simularSafra(
      entrada({ custosAdicionais: '3000', talhoes: [{ nome: 'A', area: '10' }, { nome: 'B', area: '20' }] }),
    );
    expect(talhoes.map((t) => t.custo)).toEqual(['61000', '122000']);
    expect(talhoes.map((t) => t.sacas)).toEqual(['400', '800']);
  });

  it('exige produção ou produtividade, e o preço das vendas antecipadas', () => {
    const base = { area: '1', custoPorHectare: '1', preco: '1' };
    expect(simularSafraSchema.safeParse(base).success).toBe(false);
    expect(simularSafraSchema.safeParse({ ...base, producao: '1', sacasVendidas: '5' }).success).toBe(false);
  });
});
