import type { Categoria, Criterio, FormaVenda, Natureza, Perfil, ResumoSafra, UnidadeColheita } from '@cafe/shared';

export interface Usuario { id: string; nome: string; email: string; telefone: string | null; demonstracao: boolean; antecedenciaDias: number; avisosPorEmail: boolean; precisaConfirmarEmail?: boolean }

export interface Propriedade {
  id: string; nome: string; municipio: string; uf: string; demonstracao: boolean; arquivadaEm: string | null;
  perfil: Perfil; permissoes: string[];
  nomeProprietario?: string; latitude?: number | null; longitude?: number | null; areaTotal?: string; areaCafe?: string;
  pesInformados?: number | null; amortizacaoAnos?: number | null; caracteristicas?: string | null; observacoes?: string | null; fuso?: string;
  resumo?: { talhoes: number; areaTalhoes: string | null; pesTalhoes: number | null };
}

export interface Talhao {
  id: string; nome: string; codigo: string; area: string; variedade: string; pes: number | null;
  espacamentoLinhas: string | null; espacamentoPlantas: string | null; anoPlantio: number | null;
  sistemaCultivo: string | null; irrigacao: string | null; observacoes: string | null; arquivadoEm: string | null;
}

export type Situacao = 'FORMACAO' | 'PRODUCAO' | 'RECEPA';
export interface SafraTalhao {
  id: string; talhaoId: string; area: string; variedade: string; pes: number | null; situacao: Situacao;
  estimativaSacas: string | null; talhao: { nome: string; codigo: string };
}

export interface Safra {
  id: string; propriedadeId: string; nome: string; inicio: string; fim: string; inicioColheita: string | null;
  fimColheita: string | null; status: 'PLANEJADA' | 'ABERTA' | 'ENCERRADA'; observacoes: string | null;
  resumo: ResumoSafra; colheitaConcluidaEm: string | null;
}

export type SafraDetalhe = Safra & { talhoes: SafraTalhao[]; perfil: Perfil; permissoes: string[]; sacasColhidas: string | null };

export interface Anexo { id: string; nome: string; tamanho: number }
export interface Despesa {
  id: string; descricao: string; categoria: Categoria; natureza: Natureza; tipo: 'PREVISTO' | 'REALIZADO';
  apropriacao: 'DIRETO' | 'INDIRETO'; comportamento: 'FIXO' | 'VARIAVEL'; criterio: Criterio; valor: string; data: string;
  vencimento: string | null; pagamento: string | null; talhaoId: string | null; talhao: { codigo: string; nome: string } | null;
  rateio: { talhaoId: string; percentual: string }[]; quantidade: string | null; unidade: string | null;
  fornecedor: string | null; formaPagamento: string | null; observacoes: string | null; anexos: Anexo[];
  atividadeId: string | null; origem: 'PAGAMENTO' | 'DEPRECIACAO' | null;
}
export interface Colheita {
  id: string; talhaoId: string; data: string; quantidade: string; unidade: UnidadeColheita; rendimento: string | null;
  sacas: string; observacoes: string | null; talhao: { codigo: string; nome: string };
}
export interface Venda {
  id: string; data: string; comprador: string; sacas: string; tipoCafe: string | null; precoSaca: string; descontos: string;
  impostos: string; forma: FormaVenda; recebimentoPrevisto: string | null; recebidoEm: string | null;
  observacoes: string | null; anexos: Anexo[];
}

export const NOMES = {
  perfil: { PROPRIETARIO: 'Proprietário', GERENTE: 'Gerente agrícola', OPERADOR: 'Tratorista / operador' },
  status: { PLANEJADA: 'Planejada', ABERTA: 'Aberta', ENCERRADA: 'Encerrada' },
  situacao: { FORMACAO: 'Em formação', PRODUCAO: 'Em produção', RECEPA: 'Recepa' },
} as const;
