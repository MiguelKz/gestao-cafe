import { FUSOS, UFS } from '@cafe/shared';
import type { Campo } from './Formulario';

export const camposPropriedade: Campo[] = [
  { nome: 'nome', rotulo: 'Nome da propriedade', obrigatorio: true },
  { nome: 'nomeProprietario', rotulo: 'Proprietário', obrigatorio: true },
  { nome: 'municipio', rotulo: 'Município', obrigatorio: true },
  { nome: 'uf', rotulo: 'Estado', tipo: 'selecao', obrigatorio: true, opcoes: UFS.map((u) => [u, u] as const) },
  { nome: 'areaTotal', rotulo: 'Área total (ha)', tipo: 'decimal', obrigatorio: true },
  { nome: 'areaCafe', rotulo: 'Área de café (ha)', tipo: 'decimal', obrigatorio: true },
  { nome: 'pesInformados', rotulo: 'Pés de café (aproximado)', tipo: 'inteiro' },
  { nome: 'fuso', rotulo: 'Fuso horário', tipo: 'selecao', obrigatorio: true, opcoes: FUSOS.map((f) => [f, f.replace('America/', '').replace('_', ' ')] as const) },
  { nome: 'latitude', rotulo: 'Latitude', tipo: 'coordenada', ajuda: 'Exemplo: -18,9441' },
  { nome: 'longitude', rotulo: 'Longitude', tipo: 'coordenada', ajuda: 'Exemplo: -46,9925' },
  { nome: 'caracteristicas', rotulo: 'Características', tipo: 'area' },
  { nome: 'observacoes', rotulo: 'Observações', tipo: 'area' },
];

export const camposTalhao: Campo[] = [
  { nome: 'codigo', rotulo: 'Código', obrigatorio: true, ajuda: 'Exemplo: T01' },
  { nome: 'nome', rotulo: 'Nome do talhão', obrigatorio: true },
  { nome: 'area', rotulo: 'Área (ha)', tipo: 'decimal', obrigatorio: true },
  { nome: 'variedade', rotulo: 'Variedade', obrigatorio: true },
  { nome: 'pes', rotulo: 'Quantidade de pés', tipo: 'inteiro' },
  { nome: 'anoPlantio', rotulo: 'Ano de plantio', tipo: 'inteiro' },
  { nome: 'espacamentoLinhas', rotulo: 'Espaçamento entre linhas (m)', tipo: 'decimal' },
  { nome: 'espacamentoPlantas', rotulo: 'Espaçamento entre plantas (m)', tipo: 'decimal' },
  { nome: 'sistemaCultivo', rotulo: 'Sistema de cultivo' },
  { nome: 'irrigacao', rotulo: 'Irrigação' },
  { nome: 'observacoes', rotulo: 'Observações', tipo: 'area' },
];

export const camposSafra: Campo[] = [
  { nome: 'nome', rotulo: 'Safra', obrigatorio: true, ajuda: 'Exemplo: 2026/27' },
  { nome: 'status', rotulo: 'Situação', tipo: 'selecao', obrigatorio: true, opcoes: [['PLANEJADA', 'Planejada'], ['ABERTA', 'Aberta']] },
  { nome: 'inicio', rotulo: 'Início', tipo: 'data', obrigatorio: true },
  { nome: 'fim', rotulo: 'Fim', tipo: 'data', obrigatorio: true },
  { nome: 'inicioColheita', rotulo: 'Início da colheita', tipo: 'data' },
  { nome: 'fimColheita', rotulo: 'Fim da colheita', tipo: 'data' },
  { nome: 'observacoes', rotulo: 'Observações', tipo: 'area' },
];

export const camposSafraTalhao: Campo[] = [
  { nome: 'area', rotulo: 'Área nesta safra (ha)', tipo: 'decimal', obrigatorio: true },
  { nome: 'variedade', rotulo: 'Variedade', obrigatorio: true },
  { nome: 'pes', rotulo: 'Quantidade de pés', tipo: 'inteiro' },
  { nome: 'situacao', rotulo: 'Situação da lavoura', tipo: 'selecao', obrigatorio: true, opcoes: [['PRODUCAO', 'Em produção'], ['FORMACAO', 'Em formação'], ['RECEPA', 'Recepa']] },
  { nome: 'estimativaSacas', rotulo: 'Estimativa (sacas de 60 kg beneficiadas)', tipo: 'decimal' },
];
