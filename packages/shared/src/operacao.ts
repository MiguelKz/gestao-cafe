import { Decimal } from 'decimal.js';

export const TIPOS_ATIVIDADE = {
  PULVERIZACAO: 'Pulverização',
  ADUBACAO: 'Adubação',
  FERTILIZANTES: 'Aplicação de fertilizantes',
  HERBICIDAS: 'Aplicação de herbicidas',
  PRAGAS: 'Controle de pragas',
  DOENCAS: 'Controle de doenças',
  ROCAGEM: 'Roçagem',
  CAPINA: 'Capina',
  PODA: 'Poda',
  DESBROTA: 'Desbrota',
  ANALISE_SOLO: 'Análise de solo',
  CORRECAO_SOLO: 'Correção do solo',
  IRRIGACAO: 'Irrigação',
  COLHEITA: 'Colheita',
  MANUTENCAO: 'Manutenção de equipamentos',
  OUTRO: 'Outro serviço',
} as const;
export type TipoAtividade = keyof typeof TIPOS_ATIVIDADE;

/** "Atrasada" não é um status que se escolhe: é calculada pelo prazo. */
export const STATUS_ATIVIDADE = {
  PENDENTE: 'Pendente',
  EM_ANDAMENTO: 'Em andamento',
  CONCLUIDA: 'Concluída',
  IMPEDIDA: 'Impedida',
  CANCELADA: 'Cancelada',
} as const;
export type StatusAtividade = keyof typeof STATUS_ATIVIDADE;

export const PRIORIDADES = { BAIXA: 'Baixa', MEDIA: 'Média', ALTA: 'Alta' } as const;
export const CONTRATACOES = { HORISTA: 'Por hora', DIARISTA: 'Por diária', MENSALISTA: 'Mensalista' } as const;
export type Contratacao = keyof typeof CONTRATACOES;
export const MODALIDADES = { HORA: 'Hora', DIARIA: 'Diária', MENSAL: 'Mensal' } as const;
export type Modalidade = keyof typeof MODALIDADES;
export const MODALIDADE_DE: Record<Contratacao, Modalidade> = { HORISTA: 'HORA', DIARISTA: 'DIARIA', MENSALISTA: 'MENSAL' };

export const TIPOS_MAQUINA = {
  TRATOR: 'Trator',
  PULVERIZADOR: 'Pulverizador',
  ROCADEIRA: 'Roçadeira',
  ADUBADORA: 'Distribuidor de adubo',
  COLHEITADEIRA: 'Colheitadeira',
  IMPLEMENTO: 'Implemento',
  CAMINHAO: 'Caminhão',
  OUTRO: 'Outro equipamento',
} as const;

/** Horas entre dois horários "HH:MM". Fim menor que o início significa que o turno passou da meia-noite. */
export function horasEntre(inicio: string, fim: string): string {
  const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  let total = minutos(fim) - minutos(inicio);
  if (total === 0) throw new Error('O fim precisa ser diferente do início.');
  if (total < 0) total += 24 * 60;
  return new Decimal(total).div(60).toDecimalPlaces(4).toString();
}

/** Início e fim como instantes, para detectar sobreposição de turnos. */
export function intervalo(data: string, inicio: string, fim: string) {
  const inicioEm = new Date(`${data}T${inicio}:00.000Z`);
  const fimEm = new Date(`${data}T${fim}:00.000Z`);
  if (fimEm <= inicioEm) fimEm.setUTCDate(fimEm.getUTCDate() + 1);
  return { inicioEm, fimEm };
}

/**
 * Valor de um apontamento. No mensalista o salário não é recalculado por hora:
 * aqui entram só os adicionais, para não pagar duas vezes.
 */
export function valorApontamento(modalidade: Modalidade, horas: string, valorUnitario: string | null, adicionais = '0') {
  if (modalidade === 'MENSAL') return new Decimal(adicionais).toFixed(2);
  if (valorUnitario === null) return null;
  const base = modalidade === 'HORA' ? new Decimal(horas).times(valorUnitario) : new Decimal(valorUnitario);
  return base.plus(adicionais).toFixed(2);
}

export interface Remuneracao {
  modalidade: Modalidade;
  valor: string;
  maquinaId: string | null;
  tipoServico: string | null;
  vigenteDe: string;
}

/** A regra mais específica vence (máquina e serviço, máquina, serviço, geral); empate, a vigência mais recente. */
export function escolherRemuneracao(
  regras: readonly Remuneracao[],
  alvo: { modalidade: Modalidade; data: string; maquinaId: string | null; tipoServico: string | null },
): Remuneracao | null {
  const peso = (r: Remuneracao) => (r.maquinaId ? 2 : 0) + (r.tipoServico ? 1 : 0);
  return (
    regras
      .filter(
        (r) =>
          r.modalidade === alvo.modalidade &&
          r.vigenteDe <= alvo.data &&
          (!r.maquinaId || r.maquinaId === alvo.maquinaId) &&
          (!r.tipoServico || r.tipoServico === alvo.tipoServico),
      )
      .sort((a, b) => peso(b) - peso(a) || b.vigenteDe.localeCompare(a.vigenteDe))[0] ?? null
  );
}

export interface ParametrosMaquina {
  valorAquisicao: string | null;
  valorResidual: string | null;
  vidaUtilHoras: number | null;
  manutencaoHora: string | null;
  lubrificanteHora: string | null;
  pecasHora: string | null;
}

export function depreciacaoPorHora(m: ParametrosMaquina): string | null {
  if (!m.valorAquisicao || !m.vidaUtilHoras) return null;
  return Decimal.max(new Decimal(m.valorAquisicao).minus(m.valorResidual ?? 0), 0).div(m.vidaUtilHoras).toFixed(4);
}

/** Custo de um uso, para análise. Não é um novo gasto: o diesel comprado já está nas despesas. */
export function custoDeUso(
  m: ParametrosMaquina,
  uso: { horas: string; combustivel: string | null; precoLitro: string | null; operador: string | null },
) {
  const porHora = (v: string | null) => new Decimal(v ?? 0).times(uso.horas);
  const partes = {
    combustivel: new Decimal(uso.combustivel ?? 0).times(uso.precoLitro ?? 0),
    manutencao: porHora(m.manutencaoHora),
    lubrificantes: porHora(m.lubrificanteHora),
    pecas: porHora(m.pecasHora),
    depreciacao: porHora(depreciacaoPorHora(m)),
    operador: new Decimal(uso.operador ?? 0),
  };
  const total = Object.values(partes).reduce((s, v) => s.plus(v), new Decimal(0));
  return {
    ...(Object.fromEntries(Object.entries(partes).map(([k, v]) => [k, v.toFixed(2)])) as Record<keyof typeof partes, string>),
    total: total.toFixed(2),
  };
}

export const emAberto = (status: StatusAtividade) => status !== 'CONCLUIDA' && status !== 'CANCELADA';
export const atrasada = (status: StatusAtividade, prazo: string, hoje: string) => emAberto(status) && prazo < hoje;
