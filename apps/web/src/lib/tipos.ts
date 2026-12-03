import type { Perfil, ResumoSafra } from '@cafe/shared';

export interface Usuario { id: string; nome: string; email: string; telefone: string | null; demonstracao: boolean }

export interface Propriedade {
  id: string; nome: string; municipio: string; uf: string; demonstracao: boolean; arquivadaEm: string | null;
  perfil: Perfil; permissoes: string[];
  nomeProprietario?: string; latitude?: number | null; longitude?: number | null; areaTotal?: string; areaCafe?: string;
  pesInformados?: number | null; caracteristicas?: string | null; observacoes?: string | null; fuso?: string;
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
  resumo: ResumoSafra;
}

export type SafraDetalhe = Safra & { talhoes: SafraTalhao[]; perfil: Perfil; permissoes: string[] };

export const NOMES = {
  perfil: { PROPRIETARIO: 'Proprietário', GERENTE: 'Gerente agrícola', OPERADOR: 'Tratorista / operador' },
  status: { PLANEJADA: 'Planejada', ABERTA: 'Aberta', ENCERRADA: 'Encerrada' },
  situacao: { FORMACAO: 'Em formação', PRODUCAO: 'Em produção', RECEPA: 'Recepa' },
} as const;
