/** Vocabulário do módulo financeiro, usado pela API e pelas telas. */
export const CATEGORIAS = {
  FERTILIZANTES: 'Adubos e fertilizantes',
  DEFENSIVOS: 'Outros defensivos',
  FUNGICIDAS: 'Fungicidas',
  HERBICIDAS: 'Herbicidas',
  INSETICIDAS: 'Inseticidas',
  PULVERIZACAO: 'Produtos para pulverização',
  COMBUSTIVEIS: 'Combustíveis',
  LUBRIFICANTES: 'Lubrificantes',
  PECAS: 'Peças e equipamentos',
  MANUTENCAO: 'Manutenção de máquinas',
  MAO_DE_OBRA: 'Mão de obra',
  TERCEIROS: 'Serviços terceirizados',
  ENERGIA: 'Energia elétrica',
  IRRIGACAO: 'Irrigação',
  ANALISE_SOLO: 'Análise de solo',
  CORRECAO_SOLO: 'Correção do solo',
  COLHEITA: 'Colheita',
  TRANSPORTE: 'Transporte',
  BENEFICIAMENTO: 'Beneficiamento',
  ARMAZENAMENTO: 'Armazenamento',
  DEPRECIACAO: 'Depreciação',
  REMUNERACAO_CAPITAL_TERRA: 'Remuneração do capital e da terra',
  OUTROS: 'Outros custos',
} as const;
export type Categoria = keyof typeof CATEGORIAS;

export const NATUREZAS = {
  DESEMBOLSO: 'Desembolso (saiu do caixa)',
  DEPRECIACAO: 'Depreciação',
  TRABALHO_PROPRIO: 'Trabalho do proprietário',
  REMUNERACAO_CAPITAL_TERRA: 'Remuneração do capital e da terra',
} as const;
export type Natureza = keyof typeof NATUREZAS;

export const NIVEIS = {
  COE: { nome: 'Custo operacional efetivo', naturezas: ['DESEMBOLSO'] },
  COT: { nome: 'Custo operacional total', naturezas: ['DESEMBOLSO', 'DEPRECIACAO', 'TRABALHO_PROPRIO'] },
  CT: {
    nome: 'Custo total',
    naturezas: ['DESEMBOLSO', 'DEPRECIACAO', 'TRABALHO_PROPRIO', 'REMUNERACAO_CAPITAL_TERRA'],
  },
} as const satisfies Record<string, { nome: string; naturezas: readonly Natureza[] }>;
export type Nivel = keyof typeof NIVEIS;

export const CRITERIOS = { AREA: 'Por área', PRODUCAO: 'Por produção colhida', MANUAL: 'Percentual manual' } as const;
export type Criterio = keyof typeof CRITERIOS;

export const UNIDADES_COLHEITA = {
  SACA_BENEFICIADA: 'Sacas beneficiadas (60 kg)',
  SACA_COCO: 'Sacas em coco',
  LITRO: 'Litros (café da roça)',
  MEDIDA: 'Medidas (café da roça)',
} as const;
export type UnidadeColheita = keyof typeof UNIDADES_COLHEITA;

export const FORMAS_VENDA = { A_VISTA: 'À vista', ENTREGA_FUTURA: 'Entrega futura', TROCA: 'Troca por insumos' } as const;
export type FormaVenda = keyof typeof FORMAS_VENDA;
