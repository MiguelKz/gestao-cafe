import type { Contratacao, Modalidade, StatusAtividade, TipoAtividade } from '@cafe/shared';

export interface Remuneracao {
  id: string; modalidade: Modalidade; valor: string; vigenteDe: string; maquinaId: string | null;
  tipoServico: TipoAtividade | null; maquina: { nome: string } | null;
}
export interface Funcionario {
  id: string; nome: string; funcao: string; contratacao: Contratacao; dataContratacao: string | null; usuarioId: string | null;
  usuario: { email: string } | null; observacoes?: string | null; remuneracoes?: Remuneracao[]; arquivadoEm: string | null;
}
export interface Maquina {
  id: string; nome: string; tipo: string; marca: string | null; modelo: string | null; ano: number | null; horimetro: string | null;
  consumoMedio: string | null; ultimaManutencao: string | null; intervaloManutencaoHoras: number | null;
  intervaloManutencaoDias: number | null; vidaUtilHoras: number | null; arquivadaEm: string | null; manutencaoVencida: boolean;
}
export interface Atividade {
  id: string; safraId: string; safraNome: string; nome: string; descricao: string | null; tipo: TipoAtividade;
  talhaoId: string | null; talhao: { codigo: string; nome: string } | null; data: string; horario: string | null; prazo: string;
  prioridade: 'BAIXA' | 'MEDIA' | 'ALTA'; status: StatusAtividade; motivo: string | null; responsavelId: string | null;
  responsavel: { nome: string } | null; maquinaId: string | null; maquina: { nome: string } | null; custoPrevisto?: string | null;
  custoRealizado?: string | null; observacoes: string | null; conclusao: string | null; concluidaEm: string | null;
  hectares: string | null; horas: string; atrasada: boolean; avisos: string[]; fotos: { id: string }[];
  produtos: { nome: string; quantidade: string | null; unidade: string | null; dose: string | null; carenciaDias: number | null; reentradaHoras: number | null }[];
}
