// Dados FICTÍCIOS, em contas próprias e marcadas como demonstração.
// Pode ser executado de novo: apaga e recria apenas o que é de demonstração.
import bcrypt from 'bcrypt';
import { db } from '../src/shared/db';

const senha = process.env.DEMO_SENHA;
if (!senha || senha.length < 8) throw new Error('Defina DEMO_SENHA (mínimo 8 caracteres) no .env.');

const contas = [
  { email: 'demo@exemplo.test', nome: 'Produtor Demonstração', perfil: 'PROPRIETARIO' },
  { email: 'gerente.demo@exemplo.test', nome: 'Gerente Demonstração', perfil: 'GERENTE' },
  { email: 'joao.demo@exemplo.test', nome: 'João (demonstração)', perfil: 'OPERADOR' },
] as const;

const existentes = await db.usuario.findMany({ where: { email: { in: contas.map((c) => c.email) } } });
if (existentes.some((u) => !u.demonstracao)) {
  throw new Error('Há uma conta real usando um e-mail de demonstração. Nada foi alterado.');
}
await db.propriedade.deleteMany({ where: { demonstracao: true } });
await db.usuario.deleteMany({ where: { demonstracao: true } });

const senhaHash = await bcrypt.hash(senha, 12);
const usuarios = [];
for (const { email, nome, perfil } of contas) {
  usuarios.push({ perfil, ...(await db.usuario.create({ data: { email, nome, senhaHash, demonstracao: true } })) });
}

const propriedade = await db.propriedade.create({
  data: {
    nome: 'Fazenda Modelo (fictícia)',
    nomeProprietario: 'Produtor Demonstração',
    municipio: 'Patrocínio',
    uf: 'MG',
    areaTotal: '52',
    areaCafe: '30',
    pesInformados: 120000,
    amortizacaoAnos: 4,
    caracteristicas: 'Dados inventados para demonstração.',
    demonstracao: true,
    membros: {
      create: usuarios.map((u) => ({
        usuarioId: u.id,
        perfil: u.perfil,
        permissoes: u.perfil === 'GERENTE' ? ['EDITAR_LAVOURA'] : [],
      })),
    },
  },
});

const lavoura = [
  { codigo: 'T01', variedade: 'Mundo Novo', area: '9', pes: 36000, anoPlantio: 2015, estimativas: ['360', '270', '342'] },
  { codigo: 'T02', variedade: 'Catuaí', area: '8', pes: 34000, anoPlantio: 2017, estimativas: ['336', '248', '320'] },
  { codigo: 'T03', variedade: 'Arara', area: '7', pes: 28000, anoPlantio: 2020, estimativas: ['266', '231', '280'] },
  { codigo: 'T04', variedade: 'Bourbon', area: '6', pes: 22000, anoPlantio: 2025, estimativas: [null, null, null] },
];
const talhoes = [];
for (const [i, { estimativas, ...dados }] of lavoura.entries()) {
  const talhao = await db.talhao.create({
    data: {
      ...dados,
      propriedadeId: propriedade.id,
      nome: `Talhão 0${i + 1} – ${dados.variedade}`,
      espacamentoLinhas: '3.5',
      espacamentoPlantas: '0.7',
    },
  });
  talhoes.push({ talhao, estimativas });
}

const safras = [
  { nome: '2024/25', ano: 2024, status: 'ENCERRADA' },
  { nome: '2025/26', ano: 2025, status: 'ENCERRADA' },
  { nome: '2026/27', ano: 2026, status: 'ABERTA' },
] as const;
for (const [i, s] of safras.entries()) {
  await db.safra.create({
    data: {
      propriedadeId: propriedade.id,
      nome: s.nome,
      status: s.status,
      inicio: new Date(`${s.ano}-09-01`),
      fim: new Date(`${s.ano + 1}-08-31`),
      inicioColheita: new Date(`${s.ano + 1}-05-15`),
      fimColheita: new Date(`${s.ano + 1}-08-15`),
      talhoes: {
        // O talhão plantado em 2025 só aparece depois do plantio, ainda em formação.
        create: talhoes
          .filter(({ talhao }) => talhao.anoPlantio! <= s.ano)
          .map(({ talhao, estimativas }) => ({
            talhaoId: talhao.id,
            area: talhao.area,
            variedade: talhao.variedade,
            pes: talhao.pes,
            situacao: s.ano - talhao.anoPlantio! < 3 ? ('FORMACAO' as const) : ('PRODUCAO' as const),
            estimativaSacas: estimativas[i],
          })),
      },
    },
  });
}

// Custos, colheitas e vendas inventados. Os preços NÃO são cotações.
const gastos = [
  { categoria: 'FERTILIZANTES', descricao: 'Adubação', valor: 68000, mes: '10' },
  { categoria: 'FUNGICIDAS', descricao: 'Controle de ferrugem', valor: 21000, mes: '12' },
  { categoria: 'COMBUSTIVEIS', descricao: 'Diesel', valor: 17000, mes: '11' },
  { categoria: 'MAO_DE_OBRA', descricao: 'Equipe da fazenda', valor: 46000, mes: '01' },
  { categoria: 'COLHEITA', descricao: 'Colheita terceirizada', valor: 39000, mes: '06' },
  { categoria: 'ENERGIA', descricao: 'Energia elétrica', valor: 7000, mes: '03' },
  { categoria: 'DEPRECIACAO', descricao: 'Depreciação de máquinas', valor: 14000, mes: '08' },
];
const criadas = await db.safra.findMany({
  where: { propriedadeId: propriedade.id },
  include: { talhoes: true },
  orderBy: { inicio: 'asc' },
});
for (const [i, safra] of criadas.entries()) {
  const ano = safra.inicio.getUTCFullYear();
  const colhida = safra.status === 'ENCERRADA';
  const quando = (mes: string) => new Date(`${Number(mes) >= 9 ? ano : ano + 1}-${mes}-10`);
  const fator = 1 + i * 0.07;
  const lancamento = (g: (typeof gastos)[number], tipo: 'REALIZADO' | 'PREVISTO') => ({
    propriedadeId: propriedade.id,
    safraId: safra.id,
    categoria: g.categoria,
    descricao: g.descricao,
    natureza: g.categoria === 'DEPRECIACAO' ? 'DEPRECIACAO' : 'DESEMBOLSO',
    tipo,
    apropriacao: 'DIRETO',
    comportamento: 'VARIAVEL',
    criterio: 'AREA',
    valor: Math.round(g.valor * fator),
    data: quando(g.mes),
  });
  // Na safra aberta, só o que já teria acontecido até dezembro; o restante fica no orçamento.
  const realizados = gastos.filter((g) => colhida || Number(g.mes) >= 9);
  for (const g of realizados) {
    const pago = g.categoria !== 'DEPRECIACAO' && (colhida || g.mes === '10');
    await db.despesa.create({
      data: {
        ...lancamento(g, 'REALIZADO'),
        vencimento: g.categoria === 'DEPRECIACAO' ? null : quando(g.mes),
        pagamento: pago ? quando(g.mes) : null,
      },
    });
  }
  for (const g of gastos) await db.despesa.create({ data: lancamento(g, 'PREVISTO') });
  const formacao = safra.talhoes.find((t) => t.situacao === 'FORMACAO');
  if (formacao) {
    await db.despesa.create({
      data: {
        ...lancamento({ categoria: 'CORRECAO_SOLO', descricao: 'Formação da lavoura nova', valor: 24000, mes: '10' }, 'REALIZADO'),
        talhaoId: formacao.talhaoId,
        pagamento: quando('10'),
      },
    });
  }
  if (!colhida) continue;

  let total = 0;
  for (const t of safra.talhoes.filter((t) => t.situacao === 'PRODUCAO')) {
    const sacas = Math.round(Number(t.estimativaSacas) * (i === 0 ? 1.03 : 0.96));
    total += sacas;
    await db.colheita.create({
      data: { safraId: safra.id, talhaoId: t.talhaoId, data: quando('07'), quantidade: sacas, unidade: 'SACA_BENEFICIADA', sacas },
    });
  }
  await db.safra.update({ where: { id: safra.id }, data: { colheitaConcluidaEm: quando('08') } });
  // Na primeira safra tudo foi vendido; na segunda ainda há café em estoque.
  await db.venda.create({
    data: {
      propriedadeId: propriedade.id,
      safraId: safra.id,
      data: quando('08'),
      comprador: 'Cooperativa Fictícia',
      sacas: i === 0 ? total : Math.round(total * 0.6),
      precoSaca: i === 0 ? 900 : 1100,
      forma: 'A_VISTA',
      recebidoEm: quando('08'),
    },
  });
}

console.log(`Demonstração criada. Contas: ${contas.map((c) => c.email).join(', ')}. Senha: valor de DEMO_SENHA no .env.`);
await db.$disconnect();
