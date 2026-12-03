import { z } from 'zod';
import { data, dataOpcional, decimalOpcional, dinheiro, idOpcional, inteiroOpcional, texto, textoOpcional } from './esquemas';
import { CONTRATACOES, MODALIDADES, PRIORIDADES, TIPOS_ATIVIDADE, TIPOS_MAQUINA } from './operacao';

const chaves = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const hora = z.string('Informe o horário').regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use o formato HH:MM');
const horaOpcional = hora.nullish().transform((v) => v ?? null);
const dinheiroOpcional = dinheiro.nullish().transform((v) => v ?? null);
const id = z.string('Escolha uma opção').min(1, 'Escolha uma opção').max(60);

export const funcionarioSchema = z.object({
  nome: texto(),
  funcao: texto(80),
  contratacao: z.enum(chaves(CONTRATACOES), 'Escolha a contratação'),
  dataContratacao: dataOpcional,
  usuarioId: idOpcional,
  observacoes: textoOpcional(),
});

export const remuneracaoSchema = z.object({
  modalidade: z.enum(chaves(MODALIDADES), 'Escolha a modalidade'),
  valor: dinheiro,
  maquinaId: idOpcional,
  tipoServico: z.enum(chaves(TIPOS_ATIVIDADE)).nullish().transform((v) => v ?? null),
  vigenteDe: data,
});

export const atribuicaoSchema = z.object({ talhaoId: id, funcionarioId: id, inicio: data });
export const encerrarAtribuicaoSchema = z.object({ fim: data });

export const apontamentoSchema = z.object({
  funcionarioId: id,
  data,
  inicio: hora,
  fim: hora,
  talhaoId: idOpcional,
  atividadeId: idOpcional,
  maquinaId: idOpcional,
  modalidade: z.enum(chaves(MODALIDADES)).nullish().transform((v) => v ?? null),
  valorUnitario: dinheiroOpcional,
  adicionais: dinheiroOpcional,
  observacoes: textoOpcional(),
});

export const pagamentoSchema = z.object({
  funcionarioId: id,
  data,
  de: data,
  ate: data,
  salario: dinheiroOpcional,
  pagoEm: dataOpcional,
  observacoes: textoOpcional(),
});

export const maquinaSchema = z.object({
  nome: texto(),
  tipo: z.enum(chaves(TIPOS_MAQUINA), 'Escolha o tipo'),
  marca: textoOpcional(60),
  modelo: textoOpcional(60),
  ano: inteiroOpcional,
  horimetro: decimalOpcional,
  consumoMedio: decimalOpcional,
  precoCombustivel: dinheiroOpcional,
  manutencaoHora: dinheiroOpcional,
  lubrificanteHora: dinheiroOpcional,
  pecasHora: dinheiroOpcional,
  valorAquisicao: dinheiroOpcional,
  valorResidual: dinheiroOpcional,
  vidaUtilHoras: inteiroOpcional,
  ultimaManutencao: dataOpcional,
  intervaloManutencaoHoras: inteiroOpcional,
  intervaloManutencaoDias: inteiroOpcional,
});

export const manutencaoSchema = z.object({ data, horimetro: decimalOpcional });

const camposDeUso = {
  horimetroInicial: decimalOpcional,
  horimetroFinal: decimalOpcional,
  area: decimalOpcional,
  combustivel: decimalOpcional,
};
const horimetroCoerente = (u: { horimetroInicial: string | null; horimetroFinal: string | null }) =>
  u.horimetroInicial === null || u.horimetroFinal === null || Number(u.horimetroFinal) >= Number(u.horimetroInicial);
const erroHorimetro = { path: ['horimetroFinal'], message: 'O horímetro final não pode ser menor que o inicial' };

export const usoSchema = z
  .object({
    maquinaId: id,
    implementoId: idOpcional,
    funcionarioId: idOpcional,
    talhaoId: idOpcional,
    atividadeId: idOpcional,
    data,
    inicio: hora,
    fim: hora,
    ...camposDeUso,
    observacoes: textoOpcional(),
  })
  .refine(horimetroCoerente, erroHorimetro);

export const produtoSchema = z.object({
  nome: texto(120),
  quantidade: decimalOpcional,
  unidade: textoOpcional(30),
  dose: textoOpcional(60),
  carenciaDias: inteiroOpcional,
  reentradaHoras: inteiroOpcional,
});

export const atividadeSchema = z
  .object({
    nome: texto(120),
    descricao: textoOpcional(),
    tipo: z.enum(chaves(TIPOS_ATIVIDADE), 'Escolha o tipo de serviço'),
    talhaoId: idOpcional,
    data,
    horario: horaOpcional,
    prazo: dataOpcional,
    prioridade: z.enum(chaves(PRIORIDADES)).default('MEDIA'),
    responsavelId: idOpcional,
    maquinaId: idOpcional,
    custoPrevisto: dinheiroOpcional,
    observacoes: textoOpcional(),
    produtos: z.array(produtoSchema).max(30).default([]),
  })
  .transform((a) => ({ ...a, prazo: a.prazo ?? a.data }))
  .refine((a) => a.prazo >= a.data, { path: ['prazo'], message: 'O prazo não pode ser antes da data programada' });

export const statusSchema = z
  .object({
    status: z.enum(['PENDENTE', 'EM_ANDAMENTO', 'IMPEDIDA', 'CANCELADA']),
    motivo: textoOpcional(500),
  })
  .refine((s) => s.status !== 'IMPEDIDA' || !!s.motivo, { path: ['motivo'], message: 'Explique o que impediu' });

/** O que o operador informa ao terminar um serviço. */
export const conclusaoSchema = z
  .object({
    data,
    inicio: hora,
    fim: hora,
    maquinaId: idOpcional,
    ...camposDeUso,
    observacoes: textoOpcional(),
  })
  .refine(horimetroCoerente, erroHorimetro);
