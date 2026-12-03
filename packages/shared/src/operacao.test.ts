import { describe, expect, it } from 'vitest';
import {
  atrasada,
  custoDeUso,
  escolherRemuneracao,
  horasEntre,
  intervalo,
  valorApontamento,
  type Remuneracao,
} from './operacao';

describe('horas', () => {
  it('conta o turno, inclusive quando passa da meia-noite', () => {
    expect(horasEntre('08:00', '14:00')).toBe('6');
    expect(horasEntre('22:00', '02:30')).toBe('4.5');
    expect(() => horasEntre('08:00', '08:00')).toThrow();
    const { fimEm } = intervalo('2026-12-31', '22:00', '02:00');
    expect(fimEm.toISOString()).toBe('2027-01-01T02:00:00.000Z');
  });

  it('R$ 25,00 por 6 horas são R$ 150,00', () => {
    expect(valorApontamento('HORA', '6', '25')).toBe('150.00');
    expect(valorApontamento('HORA', '6', '25', '10.50')).toBe('160.50');
    expect(valorApontamento('DIARIA', '9', '120')).toBe('120.00');
    expect(valorApontamento('MENSAL', '8', '3000')).toBe('0.00');
    expect(valorApontamento('HORA', '6', null)).toBeNull();
  });
});

describe('remuneração', () => {
  const regra = (p: Partial<Remuneracao>): Remuneracao => ({
    modalidade: 'HORA', valor: '20', maquinaId: null, tipoServico: null, vigenteDe: '2026-01-01', ...p,
  });
  const regras = [
    regra({}),
    regra({ valor: '22', vigenteDe: '2026-06-01' }),
    regra({ valor: '25', maquinaId: 'trator' }),
    regra({ valor: '30', maquinaId: 'trator', tipoServico: 'PULVERIZACAO' }),
  ];
  const valor = (data: string, maquinaId: string | null = null, tipoServico: string | null = null) =>
    escolherRemuneracao(regras, { modalidade: 'HORA', data, maquinaId, tipoServico })?.valor ?? null;

  it('respeita a vigência e a regra mais específica', () => {
    expect(valor('2026-03-01')).toBe('20');
    expect(valor('2026-07-01')).toBe('22');
    expect(valor('2026-07-01', 'trator')).toBe('25');
    expect(valor('2026-07-01', 'trator', 'PULVERIZACAO')).toBe('30');
    expect(valor('2025-01-01')).toBeNull();
  });
});

describe('custo de máquina', () => {
  it('soma combustível, manutenção, depreciação e operador', () => {
    const r = custoDeUso(
      { valorAquisicao: '200000', valorResidual: '50000', vidaUtilHoras: 10000, manutencaoHora: '12', lubrificanteHora: '3', pecasHora: '5' },
      { horas: '6', combustivel: '40', precoLitro: '6', operador: '150' },
    );
    expect(r).toMatchObject({ combustivel: '240.00', manutencao: '72.00', depreciacao: '90.00', operador: '150.00', total: '600.00' });
  });
});

describe('atraso', () => {
  it('é calculado pelo prazo e não vale para o que terminou ou foi cancelado', () => {
    expect(atrasada('PENDENTE', '2026-01-01', '2026-01-02')).toBe(true);
    expect(atrasada('IMPEDIDA', '2026-01-01', '2026-01-02')).toBe(true);
    expect(atrasada('PENDENTE', '2026-01-02', '2026-01-02')).toBe(false);
    expect(atrasada('CONCLUIDA', '2026-01-01', '2026-01-02')).toBe(false);
  });
});
