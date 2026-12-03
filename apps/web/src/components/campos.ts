import { CATEGORIAS, CRITERIOS, FORMAS_VENDA, FUSOS, NATUREZAS, UFS, UNIDADES_COLHEITA } from '@cafe/shared';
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
  { nome: 'amortizacaoAnos', rotulo: 'Amortizar a formação em (anos)', tipo: 'inteiro', ajuda: 'O custo da lavoura em formação ou recepa é dividido entre as safras seguintes. Vazio: não amortiza.' },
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

const opcoes = <T extends Record<string, string>>(o: T) => Object.entries(o) as [string, string][];

export const camposDespesa = (talhoes: [string, string][]): Campo[] => [
  { nome: 'descricao', rotulo: 'Descrição', obrigatorio: true },
  { nome: 'categoria', rotulo: 'Categoria *', tipo: 'selecao', opcoes: opcoes(CATEGORIAS) },
  { nome: 'tipo', rotulo: 'Lançamento', tipo: 'selecao', obrigatorio: true, opcoes: [['REALIZADO', 'Realizado'], ['PREVISTO', 'Previsto (orçamento)']] },
  { nome: 'valor', rotulo: 'Valor total (R$)', tipo: 'decimal', obrigatorio: true },
  { nome: 'data', rotulo: 'Data da despesa', tipo: 'data', obrigatorio: true },
  { nome: 'talhaoId', rotulo: 'Talhão', tipo: 'selecao', opcoes: talhoes, ajuda: 'Vazio: custo da safra toda, rateado entre os talhões' },
  { nome: 'criterio', rotulo: 'Rateio (sem talhão)', tipo: 'selecao', obrigatorio: true, opcoes: opcoes(CRITERIOS) },
  { nome: 'vencimento', rotulo: 'Vencimento', tipo: 'data' },
  { nome: 'pagamento', rotulo: 'Data do pagamento', tipo: 'data', ajuda: 'Vazio: fica em contas a pagar' },
  { nome: 'natureza', rotulo: 'Natureza do custo', tipo: 'selecao', obrigatorio: true, opcoes: opcoes(NATUREZAS), ajuda: 'Define o nível de custo em que entra' },
  { nome: 'apropriacao', rotulo: 'Custo direto ou indireto', tipo: 'selecao', obrigatorio: true, opcoes: [['DIRETO', 'Direto'], ['INDIRETO', 'Indireto']] },
  { nome: 'comportamento', rotulo: 'Custo fixo ou variável', tipo: 'selecao', obrigatorio: true, opcoes: [['VARIAVEL', 'Variável'], ['FIXO', 'Fixo']] },
  { nome: 'quantidade', rotulo: 'Quantidade', tipo: 'decimal' },
  { nome: 'unidade', rotulo: 'Unidade de medida' },
  { nome: 'fornecedor', rotulo: 'Fornecedor' },
  { nome: 'formaPagamento', rotulo: 'Forma de pagamento' },
  { nome: 'observacoes', rotulo: 'Observações', tipo: 'area' },
];

export const camposColheita = (talhoes: [string, string][]): Campo[] => [
  { nome: 'talhaoId', rotulo: 'Talhão', tipo: 'selecao', obrigatorio: true, opcoes: talhoes },
  { nome: 'data', rotulo: 'Data', tipo: 'data', obrigatorio: true },
  { nome: 'quantidade', rotulo: 'Quantidade colhida', tipo: 'decimal', obrigatorio: true },
  { nome: 'unidade', rotulo: 'Unidade', tipo: 'selecao', obrigatorio: true, opcoes: opcoes(UNIDADES_COLHEITA) },
  { nome: 'rendimento', rotulo: 'Rendimento', tipo: 'decimal', ajuda: 'Quantas sacas em coco, litros ou medidas fazem 1 saca beneficiada. Ex.: 480 litros' },
  { nome: 'observacoes', rotulo: 'Observações', tipo: 'area' },
];

export const camposVenda: Campo[] = [
  { nome: 'data', rotulo: 'Data da venda', tipo: 'data', obrigatorio: true },
  { nome: 'comprador', rotulo: 'Comprador', obrigatorio: true },
  { nome: 'sacas', rotulo: 'Sacas de 60 kg', tipo: 'decimal', obrigatorio: true },
  { nome: 'precoSaca', rotulo: 'Preço por saca (R$)', tipo: 'decimal', obrigatorio: true },
  { nome: 'forma', rotulo: 'Forma', tipo: 'selecao', obrigatorio: true, opcoes: opcoes(FORMAS_VENDA) },
  { nome: 'tipoCafe', rotulo: 'Tipo ou qualidade' },
  { nome: 'descontos', rotulo: 'Descontos (R$)', tipo: 'decimal' },
  { nome: 'impostos', rotulo: 'Impostos (R$)', tipo: 'decimal' },
  { nome: 'recebimentoPrevisto', rotulo: 'Previsão de recebimento', tipo: 'data' },
  { nome: 'recebidoEm', rotulo: 'Recebido em', tipo: 'data' },
  { nome: 'observacoes', rotulo: 'Observações', tipo: 'area' },
];
