import { cotacaoManualSchema, futuroEmReaisPorSaca, resumirCotacao, type Ativo, type Ponto } from '@cafe/shared';
import { Router } from 'express';
import { z } from 'zod';
import { exigirAcesso } from '../shared/acesso';
import { auditar } from '../shared/auditoria';
import { exigirLogin } from '../shared/auth';
import { atualizarCotacoes, atualizarDolar, cafeAutomatico, type BuscarJson } from '../shared/cotacoes';
import { db } from '../shared/db';
import { ErroApp } from '../shared/erros';
import { acessoComEscrita, dia, encontrar, hojeNo } from '../shared/operacao';

/** Série de um ativo: a automática, e por cima dela o que a propriedade lançou à mão. */
export async function pontos(propriedadeId: string, ativo: Ativo): Promise<(Ponto & { id: string })[]> {
  const linhas = await db.cotacao.findMany({
    where: {
      ativo,
      escopo: { in: ['global', propriedadeId] },
      data: { gte: new Date(Date.now() - 400 * 86_400_000) },
    },
    orderBy: [{ data: 'asc' }, { manual: 'asc' }],
  });
  const porData = new Map(
    linhas.map((c) => [
      dia(c.data),
      { id: c.id, data: dia(c.data), valor: c.valor.toString(), fonte: c.fonte, manual: c.manual },
    ]),
  );
  return [...porData.values()];
}

export async function panorama(propriedadeId: string, fuso: string, dias: number) {
  const hoje = hojeNo(fuso);
  const [cafe, futuro, dolar] = await Promise.all(
    (['CAFE_FISICO', 'CAFE_FUTURO', 'DOLAR'] as const).map(async (ativo) =>
      resumirCotacao(await pontos(propriedadeId, ativo), hoje, dias),
    ),
  );
  return {
    cafe: cafe!,
    futuro: futuro!,
    dolar: dolar!,
    futuroEmReais:
      futuro!.atual && dolar!.atual ? futuroEmReaisPorSaca(futuro!.atual.valor, dolar!.atual.valor) : null,
  };
}

export function rotasMercado(buscarJson: BuscarJson) {
  const rotas = Router();

  rotas.get('/propriedades/:id/mercado', exigirLogin, async (req, res) => {
    const { propriedade } = await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_lavoura');
    const dias = z.coerce.number().int().min(1).max(400).default(30).parse(req.query.dias);
    const avisos = await atualizarCotacoes(buscarJson);
    const consulta = await db.cotacao.findMany({
      where: { escopo: 'global' },
      distinct: ['ativo'],
      orderBy: [{ ativo: 'asc' }, { obtidaEm: 'desc' }],
      select: { ativo: true, obtidaEm: true },
    });
    res.json({
      ...(await panorama(propriedade.id, propriedade.fuso, dias)),
      avisos,
      cafeAutomatico: cafeAutomatico(),
      consultadoEm: Object.fromEntries(consulta.map((c) => [c.ativo, c.obtidaEm])),
    });
  });

  rotas.post('/propriedades/:id/mercado/atualizar-dolar', exigirLogin, async (req, res) => {
    await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_lavoura');
    const avisos = await atualizarDolar(buscarJson);
    const ultima = await db.cotacao.findFirst({ where: { escopo: 'global', ativo: 'DOLAR' }, orderBy: { data: 'desc' } });
    res.json({
      aviso: avisos[0] ?? null,
      data: ultima ? dia(ultima.data) : null,
      consultadoEm: ultima?.obtidaEm ?? null,
    });
  });

  rotas.post('/propriedades/:id/cotacoes', exigirLogin, async (req, res) => {
    const { propriedade } = await acessoComEscrita(req.usuarioId, String(req.params.id), 'editar_financeiro');
    const { data, ...d } = cotacaoManualSchema.parse(req.body);
    if (data > hojeNo(propriedade.fuso)) throw new ErroApp(400, 'A data da cotação não pode ser no futuro.');
    const chave = { escopo_ativo_data: { escopo: propriedade.id, ativo: d.ativo, data: new Date(data) } };
    await db.$transaction(async (tx) => {
      const antes = await tx.cotacao.findUnique({ where: chave });
      const salva = await tx.cotacao.upsert({
        where: chave,
        create: { ...d, data: new Date(data), escopo: propriedade.id, manual: true },
        update: { valor: d.valor, fonte: d.fonte, obtidaEm: new Date() },
      });
      await auditar(tx, {
        propriedadeId: propriedade.id, usuarioId: req.usuarioId, entidade: 'cotacao', registroId: salva.id,
        acao: antes ? 'editar' : 'criar', antes, depois: salva,
      });
    });
    res.status(201).json({ ok: true });
  });

  rotas.delete('/cotacoes/:id', exigirLogin, async (req, res) => {
    const c = encontrar(await db.cotacao.findFirst({ where: { id: String(req.params.id), manual: true } }));
    const { propriedadeId } = await acessoComEscrita(req.usuarioId, c.escopo, 'editar_financeiro');
    await db.$transaction(async (tx) => {
      await tx.cotacao.delete({ where: { id: c.id } });
      await auditar(tx, { propriedadeId, usuarioId: req.usuarioId, entidade: 'cotacao', registroId: c.id, acao: 'excluir', antes: c });
    });
    res.status(204).end();
  });

  return rotas;
}
