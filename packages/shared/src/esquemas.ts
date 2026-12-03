import { z } from 'zod';
import { PERMISSOES_EXTRAS } from './permissoes';

export const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const;

export const FUSOS = ['America/Sao_Paulo', 'America/Cuiaba', 'America/Manaus', 'America/Rio_Branco'] as const;

const texto = (max = 120) => z.string().trim().min(1, 'Preencha este campo').max(max);
const textoOpcional = (max = 2000) =>
  z.string().trim().max(max).nullish().transform((v) => v || null);

const decimal = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().regex(/^\d{1,9}(\.\d{1,4})?$/, 'Informe um número válido, sem sinal'));
const decimalPositivo = decimal.refine((v) => Number(v) > 0, 'Deve ser maior que zero');
const decimalOpcional = decimal.nullish().transform((v) => v ?? null);
const inteiroOpcional = z.coerce.number().int('Use um número inteiro').min(0).max(100_000_000)
  .nullish().transform((v) => v ?? null);
const coordenada = (limite: number) =>
  z.coerce.number().min(-limite).max(limite).nullish().transform((v) => v ?? null);

const data = z.iso.date('Data inválida');
const dataOpcional = data.nullish().transform((v) => v ?? null);

const email = z.string().trim().toLowerCase().pipe(z.email('E-mail inválido'));
const senha = z
  .string()
  .min(8, 'A senha precisa de ao menos 8 caracteres')
  .refine((v) => new TextEncoder().encode(v).length <= 72, 'Senha longa demais');

export const cadastroSchema = z.object({ nome: texto(), email, senha });
export const loginSchema = z.object({ email, senha: z.string().min(1).max(200) });
export const esqueciSenhaSchema = z.object({ email });
export const redefinirSenhaSchema = z.object({ token: texto(200), senha });
export const perfilSchema = z.object({ nome: texto(), telefone: textoOpcional(30) });
export const trocarSenhaSchema = z.object({ senhaAtual: z.string().min(1).max(200), senha });

export const propriedadeSchema = z
  .object({
    nome: texto(),
    nomeProprietario: texto(),
    municipio: texto(),
    uf: z.enum(UFS, 'Escolha o estado'),
    latitude: coordenada(90),
    longitude: coordenada(180),
    areaTotal: decimalPositivo,
    areaCafe: decimal,
    pesInformados: inteiroOpcional,
    caracteristicas: textoOpcional(),
    observacoes: textoOpcional(),
    fuso: z.enum(FUSOS).default('America/Sao_Paulo'),
  })
  .refine((p) => Number(p.areaCafe) <= Number(p.areaTotal), {
    path: ['areaCafe'],
    message: 'A área de café não pode ser maior que a área total',
  });

export const talhaoSchema = z.object({
  nome: texto(),
  codigo: texto(20),
  area: decimalPositivo,
  variedade: texto(80),
  pes: inteiroOpcional,
  espacamentoLinhas: decimalOpcional,
  espacamentoPlantas: decimalOpcional,
  anoPlantio: z.coerce.number().int().min(1900).max(2100).nullish().transform((v) => v ?? null),
  sistemaCultivo: textoOpcional(80),
  irrigacao: textoOpcional(80),
  observacoes: textoOpcional(),
});

const safraBase = z.object({
  nome: texto(20),
  inicio: data,
  fim: data,
  inicioColheita: dataOpcional,
  fimColheita: dataOpcional,
  status: z.enum(['PLANEJADA', 'ABERTA']).default('PLANEJADA'),
  observacoes: textoOpcional(),
});
export const safraSchema = safraBase
  .refine((s) => s.fim > s.inicio, { path: ['fim'], message: 'O fim deve ser depois do início' })
  .refine((s) => !s.inicioColheita || !s.fimColheita || s.fimColheita >= s.inicioColheita, {
    path: ['fimColheita'],
    message: 'O fim da colheita não pode ser antes do início',
  });

export const safraTalhaoSchema = z.object({
  area: decimalPositivo,
  variedade: texto(80),
  pes: inteiroOpcional,
  situacao: z.enum(['FORMACAO', 'PRODUCAO', 'RECEPA']),
  estimativaSacas: decimalOpcional,
});

export const reabrirSafraSchema = z.object({ motivo: z.string().trim().min(5, 'Explique o motivo').max(500) });

const extras = z.array(z.enum(PERMISSOES_EXTRAS)).default([]);
export const conviteSchema = z.object({ email, perfil: z.enum(['GERENTE', 'OPERADOR']), permissoes: extras });
export const membroSchema = z.object({ perfil: z.enum(['GERENTE', 'OPERADOR']), permissoes: extras });
export const aceitarConviteSchema = z.object({ token: texto(200) });
