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
// Ao subir pelo Docker, não apaga o que já foi testado na demonstração.
if (process.env.DEMO_SE_NAO_EXISTIR === 'sim' && existentes.length) {
  console.log('A demonstração já existe; nada foi alterado.');
  await db.$disconnect();
  process.exit(0);
}
await db.propriedade.deleteMany({ where: { demonstracao: true } });
await db.usuario.deleteMany({ where: { demonstracao: true } });

const senhaHash = await bcrypt.hash(senha, 12);
const usuarios = [];
for (const { email, nome, perfil } of contas) {
  usuarios.push({ perfil, ...(await db.usuario.create({ data: { email, nome, senhaHash, demonstracao: true, emailConfirmadoEm: new Date() } })) });
}

const propriedade = await db.propriedade.create({
  data: {
    nome: 'Fazenda Modelo (fictícia)',
    nomeProprietario: 'Produtor Demonstração',
    municipio: 'Patrocínio',
    uf: 'MG',
    latitude: -18.9900,
    longitude: -47.0700,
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

// Equipe, máquinas e serviços inventados, na safra aberta. Datas em torno de hoje.
const emDias = (n: number) => new Date(new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10));
const aberta = criadas.at(-1)!;
const trator = await db.maquina.create({
  data: {
    propriedadeId: propriedade.id, nome: 'Trator 01', tipo: 'TRATOR', marca: 'Marca Fictícia', ano: 2021, horimetro: 1510,
    consumoMedio: 7, precoCombustivel: 6, manutencaoHora: 14, lubrificanteHora: 3, pecasHora: 6, valorAquisicao: 220000,
    valorResidual: 70000, vidaUtilHoras: 12000, horimetroManutencao: 1200, ultimaManutencao: emDias(-120), intervaloManutencaoHoras: 250,
  },
});
await db.maquina.create({ data: { propriedadeId: propriedade.id, nome: 'Pulverizador', tipo: 'PULVERIZADOR' } });

const operador = usuarios.find((u) => u.perfil === 'OPERADOR')!;
const pessoas = [];
for (const [i, [nome, contratacao, modalidade, valor]] of ([
  ['João', 'HORISTA', 'HORA', 25],
  ['Pedro', 'DIARISTA', 'DIARIA', 130],
  ['Carlos', 'MENSALISTA', 'MENSAL', 2800],
] as const).entries()) {
  pessoas.push(
    await db.funcionario.create({
      data: {
        propriedadeId: propriedade.id, nome, funcao: 'Tratorista', contratacao, usuarioId: i === 0 ? operador.id : null,
        remuneracoes: { create: { modalidade, valor, vigenteDe: new Date('2025-01-01') } },
      },
    }),
  );
}
for (const [i, indice] of [[0, 0], [1, 0], [2, 1], [3, 2]].map(([t, p]) => [t!, p!])) {
  await db.atribuicao.create({
    data: { talhaoId: talhoes[i!]!.talhao.id, funcionarioId: pessoas[indice!]!.id, inicio: new Date('2026-09-01') },
  });
}

const servicos = [
  { nome: 'Roçagem das entrelinhas', tipo: 'ROCAGEM', t: 0, p: 0, quando: -20, status: 'CONCLUIDA' },
  { nome: 'Adubação de cobertura', tipo: 'ADUBACAO', t: 1, p: 0, quando: -4, status: 'PENDENTE' },
  { nome: 'Pulverização contra ferrugem', tipo: 'PULVERIZACAO', t: 2, p: 1, quando: 0, status: 'EM_ANDAMENTO' },
  { nome: 'Desbrota', tipo: 'DESBROTA', t: 0, p: 0, quando: 6, status: 'PENDENTE' },
  { nome: 'Análise de solo', tipo: 'ANALISE_SOLO', t: 3, p: 2, quando: 15, status: 'PENDENTE' },
] as const;
for (const s of servicos) {
  const atividade = await db.atividade.create({
    data: {
      propriedadeId: propriedade.id, safraId: aberta.id, talhaoId: talhoes[s.t]!.talhao.id, responsavelId: pessoas[s.p]!.id,
      nome: s.nome, tipo: s.tipo, data: emDias(s.quando), prazo: emDias(s.quando), prioridade: 'MEDIA', status: s.status,
      maquinaId: s.tipo === 'ANALISE_SOLO' || s.tipo === 'DESBROTA' ? null : trator.id,
      concluidaEm: s.status === 'CONCLUIDA' ? emDias(s.quando) : null,
      hectares: s.status === 'CONCLUIDA' ? 9 : null,
    },
  });
  if (s.status !== 'CONCLUIDA') continue;
  const dia = emDias(s.quando).toISOString().slice(0, 10);
  const turno = { inicioEm: new Date(`${dia}T07:00:00Z`), fimEm: new Date(`${dia}T13:00:00Z`), horas: 6 };
  const comum = { safraId: aberta.id, talhaoId: atividade.talhaoId, atividadeId: atividade.id, funcionarioId: pessoas[s.p]!.id };
  await db.apontamento.create({
    data: { ...comum, ...turno, maquinaId: trator.id, modalidade: 'HORA', valorUnitario: 25, total: 150 },
  });
  await db.usoMaquina.create({
    data: { ...comum, ...turno, maquinaId: trator.id, area: 9, combustivel: 42, precoLitro: 6, horimetroInicial: 1504, horimetroFinal: 1510 },
  });
}

// Desenhos inventados: retângulos perto das coordenadas fictícias da fazenda.
const ponto = (leste: number, norte: number): [number, number] => [-47.0700 + leste / 105_300, -18.9900 + norte / 110_700];
const retangulo = (x: number, y: number, largura: number, altura: number) => ({
  type: 'Polygon' as const,
  coordinates: [[ponto(x, y), ponto(x + largura, y), ponto(x + largura, y + altura), ponto(x, y + altura), ponto(x, y)]],
});
async function desenhar(tipo: string, nome: string, geometria: object, talhaoId: string | null = null) {
  const [m] = await db.$queryRaw<{ area: number; comprimento: number }[]>`
    SELECT ST_Area(g::geography) / 10000 AS area, ST_Length(g::geography) AS comprimento
    FROM (SELECT ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(geometria)}), 4326) AS g) AS t`;
  const linha = tipo === 'CARREADOR';
  await db.areaMapa.create({
    data: {
      propriedadeId: propriedade.id, tipo, nome, talhaoId, geometria,
      areaHa: linha ? null : m!.area.toFixed(4), comprimentoM: linha ? m!.comprimento.toFixed(2) : null,
    },
  });
}
// Alturas de 300 m; a largura dá a área. O T02 sai um pouco menor de propósito, para mostrar a divergência.
for (const [i, [x, y, largura]] of ([[0, 0, 300], [320, 0, 255], [0, -320, 233], [253, -320, 200]] as const).entries()) {
  const { talhao } = talhoes[i]!;
  await desenhar('TALHAO', `${talhao.codigo} — ${talhao.nome}`, retangulo(x, y, largura, 300), talhao.id);
}
await desenhar('PERIMETRO', 'Perímetro da fazenda', retangulo(-80, -420, 900, 820));
await desenhar('RESERVA', 'Reserva', retangulo(600, -400, 200, 760));
await desenhar('CARREADOR', 'Carreador central', { type: 'LineString', coordinates: [ponto(-60, -10), ponto(590, -10)] });

const dono = usuarios.find((u) => u.perfil === 'PROPRIETARIO')!;
for (const [autorId, texto, minutos] of [
  [dono.id, 'João, consegue terminar a adubação do T02 esta semana?', 90],
  [operador.id, 'Consigo sim. O trator está precisando de revisão.', 60],
] as const) {
  await db.mensagem.create({
    data: {
      propriedadeId: propriedade.id, integranteId: operador.id, autorId, texto,
      criadaEm: new Date(Date.now() - minutos * 60_000),
    },
  });
}

console.log(`Demonstração criada. Contas: ${contas.map((c) => c.email).join(', ')}. Senha: valor de DEMO_SENHA no .env.`);
await db.$disconnect();
