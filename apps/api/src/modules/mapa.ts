/** Mapa da propriedade: geometrias, área calculada no PostGIS, situação dos talhões e exportação. */
import {
  areaMapaSchema,
  atrasada,
  emAberto,
  paraGeoJson,
  paraKml,
  situacaoNoMapa,
  type Geometria,
  type StatusAtividade,
  type TipoArea,
} from '@cafe/shared';
import { Router } from 'express';
import { z } from 'zod';
import { Prisma, type AreaMapa } from '../generated/prisma/client';
import { exigirAcesso } from '../shared/acesso';
import { auditar } from '../shared/auditoria';
import { exigirLogin } from '../shared/auth';
import { db, type Transacao } from '../shared/db';
import { ErroApp } from '../shared/erros';
import { acessoComEscrita, dia, encontrar, hojeNo, permitido } from '../shared/operacao';
import { calcularPropriedade } from './indicadores';

/** Valida a geometria e mede sobre o elipsoide (geography), em hectares e metros. */
async function medir(tx: Transacao, geometria: Geometria) {
  const json = JSON.stringify(geometria);
  const [r] = await tx.$queryRaw<{ valida: boolean; area: number; comprimento: number }[]>`
    SELECT ST_IsValid(g) AS valida, ST_Area(g::geography) / 10000 AS area, ST_Length(g::geography) AS comprimento
    FROM (SELECT ST_SetSRID(ST_GeomFromGeoJSON(${json}), 4326) AS g) AS t`;
  if (!r!.valida) throw new ErroApp(400, 'O contorno se cruza. Ajuste os pontos para que as linhas não se atravessem.');
  const linha = geometria.type === 'LineString';
  if (!linha && r!.area <= 0) throw new ErroApp(400, 'A área desenhada é nula.');
  return {
    areaHa: linha ? null : new Prisma.Decimal(r!.area).toDecimalPlaces(4),
    comprimentoM: linha ? new Prisma.Decimal(r!.comprimento).toDecimalPlaces(2) : null,
  };
}

const publica = (a: AreaMapa) => ({
  id: a.id, tipo: a.tipo as TipoArea, nome: a.nome, talhaoId: a.talhaoId, geometria: a.geometria as unknown as Geometria,
  areaHa: a.areaHa, comprimentoM: a.comprimentoM,
});

/** Talhões que o operador enxerga: os atribuídos e os de serviços abertos dele. */
async function talhoesDoOperador(propriedadeId: string, usuarioId: string) {
  const f = await db.funcionario.findFirst({
    where: { propriedadeId, usuarioId, arquivadoEm: null },
    include: {
      atribuicoes: { where: { fim: null } },
      atividades: { where: { status: { in: ['PENDENTE', 'EM_ANDAMENTO', 'IMPEDIDA'] } } },
    },
  });
  const ids = [...(f?.atribuicoes ?? []), ...(f?.atividades ?? [])].flatMap((x) => (x.talhaoId ? [x.talhaoId] : []));
  return { funcionarioId: f?.id ?? null, ids: new Set(ids) };
}

const filtroSchema = z.object({
  safraId: z.string().max(60).optional(),
  funcionarioId: z.string().max(60).optional(),
  tipo: z.string().max(30).optional(),
  talhaoId: z.string().max(60).optional(),
});

export function rotasMapa() {
  const rotas = Router();

  rotas.get('/propriedades/:id/mapa', exigirLogin, async (req, res) => {
    const acesso = await exigirAcesso(req.usuarioId, String(req.params.id), 'campo');
    const { propriedade, propriedadeId } = acesso;
    const filtro = filtroSchema.parse(req.query);
    const operador = !permitido(acesso, 'ver_lavoura');
    const proprio = operador ? await talhoesDoOperador(propriedadeId, req.usuarioId) : null;
    const safras = await db.safra.findMany({ where: { propriedadeId }, orderBy: { inicio: 'desc' } });
    const safra =
      safras.find((s) => s.id === filtro.safraId) ?? safras.find((s) => s.status === 'ABERTA') ?? safras[0] ?? null;

    const [areas, talhoes, atividades] = await Promise.all([
      db.areaMapa.findMany({ where: { propriedadeId }, orderBy: { nome: 'asc' } }),
      db.talhao.findMany({
        where: { propriedadeId, arquivadoEm: null },
        include: {
          atribuicoes: { where: { fim: null }, include: { funcionario: { select: { id: true, nome: true } } } },
          safras: { include: { safra: { select: { id: true, nome: true, inicio: true } } } },
        },
        orderBy: { codigo: 'asc' },
      }),
      db.atividade.findMany({
        where: {
          propriedadeId,
          safraId: safra?.id ?? '',
          status: { not: 'CANCELADA' },
          responsavelId: proprio ? (proprio.funcionarioId ?? '') : undefined,
        },
        include: { responsavel: { select: { id: true, nome: true } } },
        orderBy: { data: 'desc' },
      }),
    ]);
    const colheitas = await db.colheita.groupBy({
      by: ['safraId', 'talhaoId'],
      where: { safra: { propriedadeId }, canceladaEm: null },
      _sum: { sacas: true },
    });
    const custos = new Map<string, Prisma.Decimal>();
    if (!operador && permitido(acesso, 'ver_financeiro')) {
      const calculadas = await calcularPropriedade(propriedadeId, propriedade.amortizacaoAnos ?? 0, { nivel: 'CT', excluir: [] });
      for (const { indicadores } of calculadas) {
        for (const t of indicadores.porTalhao) {
          if (t.custo !== null) custos.set(t.talhaoId, (custos.get(t.talhaoId) ?? new Prisma.Decimal(0)).plus(t.custo));
        }
      }
    }

    const hoje = hojeNo(propriedade.fuso);
    const filtrando = !!(filtro.funcionarioId || filtro.tipo);
    const lista = talhoes
      .filter((t) => (!proprio || proprio.ids.has(t.id)) && (!filtro.talhaoId || t.id === filtro.talhaoId))
      .map((t) => {
        const todas = atividades.filter((a) => a.talhaoId === t.id);
        const doFiltro = todas
          .filter(
            (a) =>
              (!filtro.tipo || a.tipo === filtro.tipo) &&
              (!filtro.funcionarioId || a.responsavelId === filtro.funcionarioId),
          )
          .map((a) => ({
            id: a.id, nome: a.nome, tipo: a.tipo, data: a.data, status: a.status as StatusAtividade,
            atrasada: atrasada(a.status as StatusAtividade, dia(a.prazo), hoje), responsavel: a.responsavel?.nome ?? null,
          }));
        const fixos = t.atribuicoes.map((a) => a.funcionario);
        const temporarios = todas
          .filter((a) => emAberto(a.status as StatusAtividade) && a.responsavel && !fixos.some((f) => f.id === a.responsavelId))
          .map((a) => a.responsavel!.nome);
        const corresponde =
          !filtrando ||
          doFiltro.length > 0 ||
          (!filtro.tipo && fixos.some((f) => f.id === filtro.funcionarioId));
        const basico = {
          id: t.id, codigo: t.codigo, nome: t.nome, area: t.area, variedade: t.variedade, pes: t.pes,
          anoPlantio: t.anoPlantio,
          situacao: situacaoNoMapa(doFiltro),
          corresponde,
          responsaveis: fixos.map((f) => f.nome),
          temporarios: [...new Set(temporarios)],
          pendentes: doFiltro.filter((a) => emAberto(a.status)),
          historico: doFiltro.filter((a) => a.status === 'CONCLUIDA').slice(0, 10),
        };
        if (operador) return basico;
        const participacao = t.safras.find((s) => s.safraId === safra?.id);
        return {
          ...basico,
          estimativaSacas: participacao?.estimativaSacas ?? null,
          produtividade: t.safras
            .map((s) => {
              const sacas = colheitas.find((c) => c.safraId === s.safraId && c.talhaoId === t.id)?._sum.sacas ?? null;
              return {
                safra: s.safra.nome, inicio: s.safra.inicio, sacas,
                sacasPorHa: sacas && s.area.gt(0) ? sacas.div(s.area).toDecimalPlaces(2) : null,
              };
            })
            .filter((p) => p.sacas !== null)
            .sort((a, b) => b.inicio.getTime() - a.inicio.getTime()),
          ...(permitido(acesso, 'ver_financeiro') ? { custoAcumulado: custos.get(t.id)?.toFixed(2) ?? null } : {}),
        };
      });

    const visiveis = new Set(lista.map((t) => t.id));
    res.json({
      centro: propriedade.latitude !== null && propriedade.longitude !== null ? [propriedade.latitude, propriedade.longitude] : null,
      safra: safra && { id: safra.id, nome: safra.nome, status: safra.status },
      safras: safras.map((s) => ({ id: s.id, nome: s.nome })),
      talhoes: lista,
      areas: areas
        .filter((a) => (a.talhaoId ? visiveis.has(a.talhaoId) : !operador || a.tipo === 'PERIMETRO'))
        .map(publica),
    });
  });

  async function exigirDono(tx: Transacao, propriedadeId: string, dados: ReturnType<typeof areaMapaSchema.parse>, id?: string) {
    if (dados.talhaoId && !(await tx.talhao.count({ where: { id: dados.talhaoId, propriedadeId } }))) {
      throw new ErroApp(400, 'Talhão não encontrado nesta propriedade.');
    }
    const repetida = await tx.areaMapa.findFirst({
      where: {
        propriedadeId,
        id: id ? { not: id } : undefined,
        ...(dados.talhaoId ? { talhaoId: dados.talhaoId } : { tipo: dados.tipo === 'PERIMETRO' ? 'PERIMETRO' : '-' }),
      },
    });
    if (repetida) {
      throw new ErroApp(409, dados.talhaoId ? 'Este talhão já está desenhado. Edite o contorno existente.' : 'O perímetro já está desenhado. Edite o existente.');
    }
  }

  async function salvar(propriedadeId: string, usuarioId: string, corpo: unknown, antes?: AreaMapa) {
    const dados = areaMapaSchema.parse(corpo);
    return db.$transaction(async (tx) => {
      await exigirDono(tx, propriedadeId, dados, antes?.id);
      const campos = { ...dados, ...(await medir(tx, dados.geometria)) };
      const salva = antes
        ? await tx.areaMapa.update({ where: { id: antes.id }, data: campos })
        : await tx.areaMapa.create({ data: { ...campos, propriedadeId } });
      await auditar(tx, {
        propriedadeId, usuarioId, entidade: 'areaMapa', registroId: salva.id, acao: antes ? 'editar' : 'criar',
        antes: antes && { nome: antes.nome, areaHa: antes.areaHa, geometria: antes.geometria as object },
        depois: { nome: salva.nome, areaHa: salva.areaHa, geometria: salva.geometria as object },
      });
      return publica(salva);
    });
  }

  rotas.post('/propriedades/:id/areas', exigirLogin, async (req, res) => {
    const { propriedadeId } = await acessoComEscrita(req.usuarioId, String(req.params.id), 'editar_lavoura');
    res.status(201).json(await salvar(propriedadeId, req.usuarioId, req.body));
  });

  async function areaComAcesso(usuarioId: string, id: string) {
    const area = encontrar(await db.areaMapa.findUnique({ where: { id } }));
    await acessoComEscrita(usuarioId, area.propriedadeId, 'editar_lavoura');
    return area;
  }

  rotas.put('/areas/:id', exigirLogin, async (req, res) => {
    const area = await areaComAcesso(req.usuarioId, String(req.params.id));
    res.json(await salvar(area.propriedadeId, req.usuarioId, req.body, area));
  });

  rotas.delete('/areas/:id', exigirLogin, async (req, res) => {
    const area = await areaComAcesso(req.usuarioId, String(req.params.id));
    await db.$transaction(async (tx) => {
      await tx.areaMapa.delete({ where: { id: area.id } });
      await auditar(tx, { propriedadeId: area.propriedadeId, usuarioId: req.usuarioId, entidade: 'areaMapa', registroId: area.id, acao: 'excluir', antes: { nome: area.nome, geometria: area.geometria as object } });
    });
    res.status(204).end();
  });

  // A área informada só muda se o usuário escolher a desenhada. Safras já lançadas não mudam.
  rotas.post('/areas/:id/usar-area', exigirLogin, async (req, res) => {
    const area = await areaComAcesso(req.usuarioId, String(req.params.id));
    if (!area.talhaoId || !area.areaHa) throw new ErroApp(400, 'Este desenho não é de um talhão.');
    await db.$transaction(async (tx) => {
      const antes = await tx.talhao.findUniqueOrThrow({ where: { id: area.talhaoId! } });
      const depois = await tx.talhao.update({ where: { id: antes.id }, data: { area: area.areaHa! } });
      await auditar(tx, { propriedadeId: area.propriedadeId, usuarioId: req.usuarioId, entidade: 'talhao', registroId: antes.id, acao: 'editar', antes: { area: antes.area }, depois: { area: depois.area }, motivo: 'Área desenhada no mapa' });
    });
    res.status(204).end();
  });

  rotas.get('/propriedades/:id/mapa/exportar', exigirLogin, async (req, res) => {
    const { propriedadeId } = await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_lavoura');
    const formato = z.enum(['kml', 'geojson']).parse(req.query.formato);
    const areas = (await db.areaMapa.findMany({ where: { propriedadeId }, orderBy: { nome: 'asc' } })).map(publica);
    res.set({
      'content-type': formato === 'kml' ? 'application/vnd.google-earth.kml+xml' : 'application/geo+json',
      'content-disposition': `attachment; filename="mapa.${formato}"`,
      'cache-control': 'private, no-store',
    });
    res.send(formato === 'kml' ? paraKml(areas) : JSON.stringify(paraGeoJson(areas)));
  });

  return rotas;
}
