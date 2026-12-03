import { describe, expect, it } from 'vitest';
import { calcularSafra, converterColheita, distribuir, type Lancamento, type TalhaoCusto } from './custos';

const talhao = (p: Partial<TalhaoCusto> = {}): TalhaoCusto => ({
  talhaoId: 'a', area: '30', situacao: 'PRODUCAO', estimativaSacas: '1200', sacasColhidas: '1200', ...p,
});
const lanc = (p: Partial<Lancamento> = {}): Lancamento => ({
  valor: '180000', categoria: 'FERTILIZANTES', natureza: 'DESEMBOLSO', tipo: 'REALIZADO', talhaoId: null,
  criterio: 'AREA', rateio: [], ...p,
});
const base = { talhoes: [talhao()], lancamentos: [lanc()], vendas: [], colheitaConcluida: true, encerrada: false };

describe('casos de teste da especificação', () => {
  it('30 ha, R$ 180.000 e 1.200 sacas: R$ 6.000/ha, R$ 150/saca, 40 sacas/ha', () => {
    const r = calcularSafra(base);
    expect(r).toMatchObject({ custoPorHa: '6000', custoPorSaca: '150', produtividade: '40', precoEquilibrio: '150' });
  });

  it('resultado, margem e equilíbrio com preço informado', () => {
    const r = calcularSafra({ ...base, precoInformado: '1000' });
    expect(r).toMatchObject({
      origemPreco: 'INFORMADO', resultadoPorSaca: '850', margem: '85', producaoEquilibrio: '180',
      receitaEstimada: '1200000', resultado: '1020000',
    });
  });
});

describe('dados ausentes', () => {
  it('sem colheita nem despesa é "sem dados", nunca zero', () => {
    const r = calcularSafra({ ...base, talhoes: [talhao({ sacasColhidas: null })], lancamentos: [] });
    expect(r).toMatchObject({ custoRealizado: null, custoPorSaca: null, custoPorHa: null, produtividade: null });
  });

  it('sem preço não há resultado nem receita estimada', () => {
    const r = calcularSafra(base);
    expect(r).toMatchObject({ resultadoPorSaca: null, receitaEstimada: null, resultado: null });
  });
});

describe('estimado e real não se misturam', () => {
  it('antes de concluir a colheita usa o previsto sobre a produção estimada', () => {
    const r = calcularSafra({
      ...base,
      colheitaConcluida: false,
      talhoes: [talhao({ sacasColhidas: '100' })],
      lancamentos: [lanc({ valor: '50000' }), lanc({ tipo: 'PREVISTO', valor: '240000' })],
      precoInformado: '1000',
    });
    expect(r).toMatchObject({
      base: 'ESTIMADO', custoEstimadoPorSaca: '200', custoPorSaca: '500', custoRealizado: '50000',
      resultadoPorSaca: '800', custoDefinitivo: false,
    });
  });

  it('só é definitivo com colheita concluída, safra encerrada e tudo vendido', () => {
    const venda = { sacas: '1200', precoSaca: '1000', descontos: '500', impostos: '1500' };
    const r = calcularSafra({ ...base, encerrada: true, vendas: [venda] });
    expect(r).toMatchObject({
      custoDefinitivo: true, resultadoDefinitivo: true, origemPreco: 'MEDIA_VENDAS',
      receitaRealizada: '1198000', receitaEstimada: '0', resultado: '1018000', estoqueSacas: '0',
    });
    expect(calcularSafra({ ...base, encerrada: true }).resultadoDefinitivo).toBe(false);
  });
});

describe('níveis de custo e categorias', () => {
  const lancamentos = [
    lanc({ valor: '1000' }),
    lanc({ valor: '200', categoria: 'DEPRECIACAO', natureza: 'DEPRECIACAO' }),
    lanc({ valor: '300', categoria: 'REMUNERACAO_CAPITAL_TERRA', natureza: 'REMUNERACAO_CAPITAL_TERRA' }),
  ];
  it('separa efetivo, operacional total e total', () => {
    expect(calcularSafra({ ...base, lancamentos }).porNivel).toEqual({ COE: '1000', COT: '1200', CT: '1500' });
  });
  it('permite excluir categoria e informa a metodologia', () => {
    const r = calcularSafra({ ...base, lancamentos, excluir: ['FERTILIZANTES'], nivel: 'COT' });
    expect(r).toMatchObject({ custoRealizado: '200', nivel: 'COT', categoriasExcluidas: ['FERTILIZANTES'] });
  });
});

describe('rateio', () => {
  it('não perde nem cria centavos', () => {
    expect(distribuir('100', ['1', '1', '1'])).toEqual(['33.34', '33.33', '33.33']);
    expect(distribuir('0.01', ['1', '2'])).toEqual(['0.00', '0.01']);
    expect(distribuir('10', ['0', '0'])).toBeNull();
  });

  const talhoes = [
    talhao({ talhaoId: 'a', area: '10', sacasColhidas: '300' }),
    talhao({ talhaoId: 'b', area: '30', sacasColhidas: '100' }),
  ];
  const custos = (l: Lancamento) => calcularSafra({ ...base, talhoes, lancamentos: [l] }).porTalhao.map((t) => t.custo);

  it('rateia por área, produção, percentual ou direto no talhão', () => {
    expect(custos(lanc({ valor: '400' }))).toEqual(['100', '300']);
    expect(custos(lanc({ valor: '400', criterio: 'PRODUCAO' }))).toEqual(['300', '100']);
    const rateio = [{ talhaoId: 'a', percentual: '60' }, { talhaoId: 'b', percentual: '40' }];
    expect(custos(lanc({ valor: '400', criterio: 'MANUAL', rateio }))).toEqual(['240', '160']);
    expect(custos(lanc({ valor: '400', talhaoId: 'b' }))).toEqual([null, '400']);
  });

  it('mostra o que não pôde ser rateado, sem tirar do custo da safra', () => {
    const r = calcularSafra({
      ...base,
      talhoes: [talhao({ sacasColhidas: null })],
      lancamentos: [lanc({ valor: '500', criterio: 'PRODUCAO' })],
    });
    expect(r).toMatchObject({ semRateio: '500', custoRealizado: '500' });
  });
});

describe('lavoura em formação', () => {
  it('fica fora do custo de produção e da área produtiva; a amortização entra', () => {
    const r = calcularSafra({
      ...base,
      talhoes: [
        talhao({ talhaoId: 'a', area: '30' }),
        talhao({ talhaoId: 'b', area: '10', situacao: 'FORMACAO', sacasColhidas: null, estimativaSacas: null }),
      ],
      lancamentos: [lanc({ valor: '40000' })],
      amortizacao: { CT: '3000' },
    });
    expect(r).toMatchObject({
      custoFormacao: '10000', amortizacao: '3000', custoRealizado: '33000', areaProdutiva: '30', custoPorHa: '1100',
    });
  });
});

describe('conversão da colheita', () => {
  it('converte litros, medidas e coco pelo rendimento informado', () => {
    expect(converterColheita('4800', 'LITRO', '480')).toBe('10');
    expect(converterColheita('80', 'MEDIDA', '8')).toBe('10');
    expect(converterColheita('25', 'SACA_COCO', '2.5')).toBe('10');
    expect(converterColheita('10', 'SACA_BENEFICIADA', null)).toBe('10');
    expect(() => converterColheita('10', 'LITRO', null)).toThrow();
  });
});
