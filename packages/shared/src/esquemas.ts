import { z } from 'zod';
import { CATEGORIAS, CRITERIOS, FORMAS_VENDA, NATUREZAS, UNIDADES_COLHEITA } from './financeiro';
import { PERMISSOES_EXTRAS } from './permissoes';

export const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const;

export const FUSOS = ['America/Sao_Paulo', 'America/Cuiaba', 'America/Manaus', 'America/Rio_Branco'] as const;

export const texto = (max = 120) => z.string().trim().min(1, 'Preencha este campo').max(max);
export const textoOpcional = (max = 2000) =>
  z.string().trim().max(max).nullish().transform((v) => v || null);

export const decimal = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().regex(/^\d{1,9}(\.\d{1,4})?$/, 'Informe um número válido, sem sinal'));
const decimalPositivo = decimal.refine((v) => Number(v) > 0, 'Deve ser maior que zero');
export const decimalOpcional = decimal.nullish().transform((v) => v ?? null);
export const inteiroOpcional = z.coerce.number().int('Use um número inteiro').min(0).max(100_000_000)
  .nullish().transform((v) => v ?? null);
const coordenada = (limite: number) =>
  z.coerce.number().min(-limite).max(limite).nullish().transform((v) => v ?? null);

// O formato aceita o ano 0000, que o banco recusa.
export const data = z.iso.date('Data inválida').refine((v) => v >= '1900-01-01' && v <= '2200-12-31', 'Data fora do intervalo aceito');
export const dataOpcional = data.nullish().transform((v) => v ?? null);

const email = z.string().trim().toLowerCase().pipe(z.email('E-mail inválido'));
const senha = z
  .string()
  .min(8, 'A senha precisa de ao menos 8 caracteres')
  .refine((v) => new TextEncoder().encode(v).length <= 72, 'Senha longa demais');

export const cadastroSchema = z.object({ nome: texto(), email, senha });
export const loginSchema = z.object({ email, senha: z.string().min(1).max(200) });
export const esqueciSenhaSchema = z.object({ email });
export const redefinirSenhaSchema = z.object({ token: texto(200), senha });
export const perfilSchema = z.object({
  nome: texto(),
  telefone: textoOpcional(30),
  avisosPorEmail: z.boolean().optional(),
  antecedenciaDias: z.coerce.number().int('Use um número inteiro').min(0).max(60).nullish().transform((v) => v ?? undefined),
});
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
    amortizacaoAnos: inteiroOpcional.refine((v) => v === null || v <= 15, 'Use até 15 anos'),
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

const chaves = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
export const dinheiro = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().regex(/^\d{1,11}(\.\d{1,2})?$/, 'Informe um valor com até 2 casas'));
const dinheiroPositivo = dinheiro.refine((v) => Number(v) > 0, 'Deve ser maior que zero');
const dinheiroOuZero = dinheiro.nullish().transform((v) => v ?? '0');
export const idOpcional = z.string().max(60).nullish().transform((v) => v || null);

export const despesaSchema = z
  .object({
    descricao: texto(160),
    categoria: z.enum(chaves(CATEGORIAS), 'Escolha a categoria'),
    natureza: z.enum(chaves(NATUREZAS)).nullish(),
    tipo: z.enum(['PREVISTO', 'REALIZADO']).default('REALIZADO'),
    apropriacao: z.enum(['DIRETO', 'INDIRETO']).default('DIRETO'),
    comportamento: z.enum(['FIXO', 'VARIAVEL']).default('VARIAVEL'),
    valor: dinheiroPositivo,
    data,
    vencimento: dataOpcional,
    pagamento: dataOpcional,
    talhaoId: idOpcional,
    atividadeId: idOpcional,
    criterio: z.enum(chaves(CRITERIOS)).default('AREA'),
    rateio: z.array(z.object({ talhaoId: z.string().max(60), percentual: decimalPositivo })).max(500).default([]),
    quantidade: decimalOpcional,
    unidade: textoOpcional(30),
    fornecedor: textoOpcional(120),
    formaPagamento: textoOpcional(60),
    observacoes: textoOpcional(),
  })
  .transform((d) => ({
    ...d,
    // Depreciação e remuneração do capital definem sozinhas a natureza do custo.
    natureza:
      d.categoria === 'DEPRECIACAO' || d.categoria === 'REMUNERACAO_CAPITAL_TERRA'
        ? d.categoria
        : (d.natureza ?? 'DESEMBOLSO'),
    criterio: d.talhaoId ? ('AREA' as const) : d.criterio,
    rateio: !d.talhaoId && d.criterio === 'MANUAL' ? d.rateio : [],
  }))
  .superRefine((d, ctx) => {
    if (d.criterio !== 'MANUAL') return;
    const total = d.rateio.reduce((s, r) => s + Math.round(Number(r.percentual) * 10_000), 0);
    const repetido = new Set(d.rateio.map((r) => r.talhaoId)).size !== d.rateio.length;
    if (total !== 1_000_000 || repetido) {
      ctx.addIssue({ code: 'custom', path: ['rateio'], message: 'Os percentuais precisam somar 100%' });
    }
  });

export const colheitaSchema = z
  .object({
    talhaoId: z.string('Escolha o talhão').min(1, 'Escolha o talhão').max(60),
    data,
    quantidade: decimalPositivo,
    unidade: z.enum(chaves(UNIDADES_COLHEITA)),
    rendimento: decimalOpcional,
    observacoes: textoOpcional(),
  })
  .refine((c) => c.unidade === 'SACA_BENEFICIADA' || Number(c.rendimento) > 0, {
    path: ['rendimento'],
    message: 'Informe o rendimento para converter em sacas',
  });

export const vendaSchema = z
  .object({
    data,
    comprador: texto(120),
    sacas: decimalPositivo,
    tipoCafe: textoOpcional(80),
    precoSaca: dinheiroPositivo,
    descontos: dinheiroOuZero,
    impostos: dinheiroOuZero,
    forma: z.enum(chaves(FORMAS_VENDA)).default('A_VISTA'),
    recebimentoPrevisto: dataOpcional,
    recebidoEm: dataOpcional,
    observacoes: textoOpcional(),
  })
  .refine((v) => Number(v.descontos) + Number(v.impostos) <= Number(v.sacas) * Number(v.precoSaca), {
    path: ['descontos'],
    message: 'Descontos e impostos não podem passar do valor da venda',
  });

export const baixaSchema = z.object({ data });
