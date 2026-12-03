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

console.log(`Demonstração criada. Contas: ${contas.map((c) => c.email).join(', ')}. Senha: valor de DEMO_SENHA no .env.`);
await db.$disconnect();
