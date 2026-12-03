import { describe, expect, it } from 'vitest';
import { resumirSafra, type TalhaoDaSafra } from './calculos';
import { propriedadeSchema } from './esquemas';
import { formatarData, formatarNumero, numeroBrParaApi } from './formatos';
import { pode } from './permissoes';

const talhao = (parcial: Partial<TalhaoDaSafra>): TalhaoDaSafra => ({
  area: '10', pes: 1000, situacao: 'PRODUCAO', estimativaSacas: '300', ...parcial,
});

describe('resumo da safra', () => {
  it('calcula 40 sacas/ha para 1.200 sacas em 30 ha', () => {
    const r = resumirSafra([talhao({ area: '30', estimativaSacas: '1200' })]);
    expect(r.sacasPorHectare).toBe('40');
  });

  it('soma decimais sem erro de ponto flutuante', () => {
    const r = resumirSafra([talhao({ area: '0.1' }), talhao({ area: '0.2' })]);
    expect(r.areaTotal).toBe('0.3');
  });

  it('não conta formação e recepa na área produtiva', () => {
    const r = resumirSafra([talhao({}), talhao({ situacao: 'FORMACAO' }), talhao({ situacao: 'RECEPA' })]);
    expect(r.areaTotal).toBe('30');
    expect(r.areaProdutiva).toBe('10');
    expect(r.estimativaSacas).toBe('300');
  });

  it('não dilui a produtividade com talhão sem estimativa e avisa', () => {
    const r = resumirSafra([talhao({}), talhao({ estimativaSacas: null })]);
    expect(r.sacasPorHectare).toBe('30');
    expect(r.talhoesSemEstimativa).toBe(1);
  });

  it('devolve null, e não zero, quando não há dados', () => {
    const r = resumirSafra([]);
    expect(r.estimativaSacas).toBeNull();
    expect(r.sacasPorHectare).toBeNull();
    expect(r.pes).toBeNull();
  });
});

describe('formatos brasileiros', () => {
  it('converte o número digitado', () => {
    expect(numeroBrParaApi('1.234,5')).toBe('1234.5');
    expect(numeroBrParaApi('180.000')).toBe('180000');
    expect(numeroBrParaApi('  ')).toBeNull();
  });
  it('exibe números e datas', () => {
    expect(formatarNumero('1234.5')).toBe('1.234,5');
    expect(formatarNumero(null)).toBe('sem dados');
    expect(formatarData('2026-09-01')).toBe('01/09/2026');
  });
});

describe('permissões', () => {
  it('gerente só edita a lavoura quando liberado', () => {
    expect(pode('GERENTE', [], 'editar_lavoura')).toBe(false);
    expect(pode('GERENTE', ['EDITAR_LAVOURA'], 'editar_lavoura')).toBe(true);
    expect(pode('GERENTE', ['EDITAR_LAVOURA'], 'gerir_equipe')).toBe(false);
  });
  it('operador não vê a lavoura inteira', () => {
    expect(pode('OPERADOR', ['EDITAR_LAVOURA'], 'ver_lavoura')).toBe(false);
    expect(pode('OPERADOR', ['EDITAR_LAVOURA'], 'editar_lavoura')).toBe(false);
  });
});

describe('validação', () => {
  it('recusa área de café maior que a área total', () => {
    const r = propriedadeSchema.safeParse({
      nome: 'A', nomeProprietario: 'B', municipio: 'C', uf: 'MG', areaTotal: '10', areaCafe: '11',
    });
    expect(r.success).toBe(false);
  });
});
