/** Máquinas, registro de uso, custo operacional, manutenção e depreciação. */
import { custoDeUso, depreciacaoPorHora, manutencaoSchema, maquinaSchema, usoSchema, type ParametrosMaquina } from '@cafe/shared';
import { Router } from 'express';
import { Prisma, type Maquina } from '../generated/prisma/client';
import { exigirAcesso } from '../shared/acesso';
import { auditar } from '../shared/auditoria';
import { exigirLogin } from '../shared/auth';
import { db } from '../shared/db';
import { ErroApp } from '../shared/erros';
import {
  acessoComEscrita,
  criarUso,
  dia,
  encontrar,
  hojeNo,
  ocultar,
  permitido,
  veValores,
} from '../shared/operacao';
import { safraComAcesso, travarSafraAberta } from '../shared/safra';

const CUSTOS = [
  'precoCombustivel', 'manutencaoHora', 'lubrificanteHora', 'pecasHora', 'valorAquisicao', 'valorResidual',
] as const;

export const parametros = (m: Maquina): ParametrosMaquina => ({
  valorAquisicao: m.valorAquisicao?.toString() ?? null,
  valorResidual: m.valorResidual?.toString() ?? null,
  vidaUtilHoras: m.vidaUtilHoras,
  manutencaoHora: m.manutencaoHora?.toString() ?? null,
  lubrificanteHora: m.lubrificanteHora?.toString() ?? null,
  pecasHora: m.pecasHora?.toString() ?? null,
});

/** Manutenção preventiva vencida por horas de uso ou por tempo. */
export function manutencaoVencida(m: Maquina, hoje: string) {
  const porHoras =
    !!m.intervaloManutencaoHoras && !!m.horimetro &&
    m.horimetro.minus(m.horimetroManutencao ?? 0).gte(m.intervaloManutencaoHoras);
  const porData =
    !!m.intervaloManutencaoDias && !!m.ultimaManutencao &&
    dia(new Date(m.ultimaManutencao.getTime() + m.intervaloManutencaoDias * 86_400_000)) <= hoje;
  return porHoras || porData;
}

export function rotasMaquinas() {
  const rotas = Router();

  rotas.get('/propriedades/:id/maquinas', exigirLogin, async (req, res) => {
    const membro = await exigirAcesso(req.usuarioId, String(req.params.id), 'ver_operacao');
    const hoje = hojeNo(membro.propriedade.fuso);
    const lista = await db.maquina.findMany({
      where: { propriedadeId: membro.propriedadeId, arquivadaEm: req.query.arquivadas === '1' ? { not: null } : null },
      orderBy: { nome: 'asc' },
    });
    res.json(
      lista.map((m) => ({
        ...(veValores(membro) ? m : ocultar(m, CUSTOS)),
        manutencaoVencida: manutencaoVencida(m, hoje),
      })),
    );
  });

  function lerMaquina(corpo: unknown, podeCustos: boolean) {
    const { ultimaManutencao, ...d } = maquinaSchema.parse(corpo);
    const campos = { ...d, ultimaManutencao: ultimaManutencao ? new Date(ultimaManutencao) : null };
    // Quem não vê custos não os enxerga no formulário, então também não pode apagá-los.
    return podeCustos ? campos : ocultar(campos, CUSTOS);
  }

  rotas.post('/propriedades/:id/maquinas', exigirLogin, async (req, res) => {
    const membro = await acessoComEscrita(req.usuarioId, String(req.params.id), 'editar_operacao');
    const { propriedadeId } = membro;
    const campos = lerMaquina(req.body, permitido(membro, 'editar_financeiro'));
    const criada = await db.$transaction(async (tx) => {
      const m = await tx.maquina.create({ data: { ...campos, horimetroManutencao: campos.horimetro, propriedadeId } });
      await auditar(tx, { propriedadeId, usuarioId: req.usuarioId, entidade: 'maquina', registroId: m.id, acao: 'criar', depois: m });
      return m;
    });
    res.status(201).json({ id: criada.id });
  });

  async function maquinaComAcesso(usuarioId: string, id: string) {
    const maquina = encontrar(await db.maquina.findUnique({ where: { id } }));
    const membro = await acessoComEscrita(usuarioId, maquina.propriedadeId, 'editar_operacao');
    return { maquina, membro };
  }

  rotas.put('/maquinas/:id', exigirLogin, async (req, res) => {
    const { maquina, membro } = await maquinaComAcesso(req.usuarioId, String(req.params.id));
    const campos = lerMaquina(req.body, permitido(membro, 'editar_financeiro'));
    await db.$transaction(async (tx) => {
      const depois = await tx.maquina.update({ where: { id: maquina.id }, data: campos });
      await auditar(tx, { propriedadeId: maquina.propriedadeId, usuarioId: req.usuarioId, entidade: 'maquina', registroId: maquina.id, acao: 'editar', antes: maquina, depois });
    });
    res.status(204).end();
  });

  for (const acao of ['arquivar', 'restaurar'] as const) {
    rotas.post(`/maquinas/:id/${acao}`, exigirLogin, async (req, res) => {
      const { maquina } = await maquinaComAcesso(req.usuarioId, String(req.params.id));
      await db.$transaction(async (tx) => {
        await tx.maquina.update({ where: { id: maquina.id }, data: { arquivadaEm: acao === 'arquivar' ? new Date() : null } });
        await auditar(tx, { propriedadeId: maquina.propriedadeId, usuarioId: req.usuarioId, entidade: 'maquina', registroId: maquina.id, acao });
      });
      res.status(204).end();
    });
  }

  rotas.post('/maquinas/:id/manutencao', exigirLogin, async (req, res) => {
    const { maquina } = await maquinaComAcesso(req.usuarioId, String(req.params.id));
    const { data, horimetro } = manutencaoSchema.parse(req.body);
    await db.$transaction(async (tx) => {
      await tx.maquina.update({
        where: { id: maquina.id },
        data: {
          ultimaManutencao: new Date(data),
          horimetroManutencao: horimetro ?? maquina.horimetro,
          horimetro: horimetro && (!maquina.horimetro || maquina.horimetro.lt(horimetro)) ? horimetro : undefined,
        },
      });
      await auditar(tx, { propriedadeId: maquina.propriedadeId, usuarioId: req.usuarioId, entidade: 'maquina', registroId: maquina.id, acao: 'editar', depois: { manutencao: data, horimetro } });
    });
    res.status(204).end();
  });

  // ---------- Uso ----------
  rotas.get('/safras/:id/usos', exigirLogin, async (req, res) => {
    const { safra, membro } = await safraComAcesso(req.usuarioId, String(req.params.id), 'ver_operacao');
    const usos = await db.usoMaquina.findMany({
      where: { safraId: safra.id, canceladoEm: null },
      include: {
        maquina: { select: { nome: true } },
        implemento: { select: { nome: true } },
        funcionario: { select: { nome: true } },
        talhao: { select: { codigo: true } },
        atividade: { select: { nome: true } },
      },
      orderBy: { inicioEm: 'desc' },
    });
    res.json(usos.map((u) => (veValores(membro) ? u : ocultar(u, ['precoLitro']))));
  });

  rotas.post('/safras/:id/usos', exigirLogin, async (req, res) => {
    const { safra, membro } = await safraComAcesso(req.usuarioId, String(req.params.id), 'editar_operacao');
    const dados = usoSchema.parse(req.body);
    const uso = await db.$transaction(async (tx) => {
      await travarSafraAberta(tx, safra.id);
      return criarUso(tx, membro, req.usuarioId, safra.id, dados);
    });
    res.status(201).json({ id: uso.id });
  });

  rotas.delete('/usos/:id', exigirLogin, async (req, res) => {
    const uso = encontrar(await db.usoMaquina.findFirst({ where: { id: String(req.params.id), canceladoEm: null } }));
    const { safra, membro } = await safraComAcesso(req.usuarioId, uso.safraId, 'editar_operacao');
    await db.$transaction(async (tx) => {
      await travarSafraAberta(tx, safra.id);
      await tx.usoMaquina.update({ where: { id: uso.id }, data: { canceladoEm: new Date() } });
      await auditar(tx, { propriedadeId: membro.propriedadeId, usuarioId: req.usuarioId, entidade: 'uso', registroId: uso.id, acao: 'cancelar', antes: uso });
    });
    res.status(204).end();
  });

  // ---------- Custo operacional (análise; não cria despesa) ----------
  rotas.get('/safras/:id/custos-maquinas', exigirLogin, async (req, res) => {
    const { safra } = await safraComAcesso(req.usuarioId, String(req.params.id), 'ver_financeiro');
    const [usos, horas] = await Promise.all([
      db.usoMaquina.findMany({ where: { safraId: safra.id, canceladoEm: null }, include: { maquina: true, atividade: true } }),
      db.apontamento.findMany({ where: { safraId: safra.id, canceladoEm: null, maquinaId: { not: null } }, include: { atividade: true } }),
    ]);
    const somar = (valores: (Prisma.Decimal | number | string)[]) => valores.reduce<Prisma.Decimal>((s, v) => s.plus(v), new Prisma.Decimal(0));
    const custos = (lista: typeof usos, operador: Prisma.Decimal) => {
      const porUso = lista.map((u) =>
        custoDeUso(parametros(u.maquina), {
          horas: u.horas.toString(), combustivel: u.combustivel?.toString() ?? null,
          precoLitro: u.precoLitro?.toString() ?? null, operador: null,
        }),
      );
      const parte = (c: keyof (typeof porUso)[number]) => somar(porUso.map((p) => p[c]));
      const total = parte('total').plus(operador);
      const totalHoras = somar(lista.map((u) => u.horas));
      const area = somar(lista.map((u) => u.area ?? 0));
      return {
        horas: totalHoras.toDecimalPlaces(2),
        area: area.toDecimalPlaces(2),
        combustivel: parte('combustivel').toFixed(2),
        manutencao: parte('manutencao').toFixed(2),
        lubrificantes: parte('lubrificantes').toFixed(2),
        pecas: parte('pecas').toFixed(2),
        depreciacao: parte('depreciacao').toFixed(2),
        operador: operador.toFixed(2),
        total: total.toFixed(2),
        custoPorHora: totalHoras.gt(0) ? total.div(totalHoras).toFixed(2) : null,
        custoPorHectare: area.gt(0) ? total.div(area).toFixed(2) : null,
      };
    };
    const agrupar = <T,>(lista: T[], chave: (t: T) => string) => {
      const m = new Map<string, T[]>();
      for (const item of lista) m.set(chave(item), [...(m.get(chave(item)) ?? []), item]);
      return m;
    };
    const porMaquina = agrupar(usos, (u) => u.maquinaId);
    const porTipo = agrupar(usos, (u) => u.atividade?.tipo ?? '');
    res.json({
      maquinas: [...porMaquina].map(([id, lista]) => ({
        id,
        nome: lista[0]!.maquina.nome,
        ...custos(lista, somar(horas.filter((h) => h.maquinaId === id).map((h) => h.total ?? 0))),
      })),
      porAtividade: [...porTipo].map(([tipo, lista]) => ({
        tipo: tipo || null,
        ...custos(lista, somar(horas.filter((h) => (h.atividade?.tipo ?? '') === tipo).map((h) => h.total ?? 0))),
      })),
    });
  });

  // A depreciação não sai do caixa: vira despesa própria, e gerar de novo substitui a anterior.
  rotas.post('/safras/:id/depreciacao', exigirLogin, async (req, res) => {
    const { safra, membro } = await safraComAcesso(req.usuarioId, String(req.params.id), 'editar_financeiro');
    const resultado = await db.$transaction(async (tx) => {
      await travarSafraAberta(tx, safra.id);
      const usos = await tx.usoMaquina.findMany({ where: { safraId: safra.id, canceladoEm: null }, include: { maquina: true } });
      const grupos = new Map<string | null, Prisma.Decimal>();
      for (const u of usos) {
        const porHora = depreciacaoPorHora(parametros(u.maquina));
        if (porHora) grupos.set(u.talhaoId, (grupos.get(u.talhaoId) ?? new Prisma.Decimal(0)).plus(u.horas.times(porHora)));
      }
      if (!grupos.size) {
        throw new ErroApp(409, 'Não há o que depreciar: informe valor e vida útil das máquinas e registre o uso.');
      }
      await tx.despesa.updateMany({
        where: { safraId: safra.id, origem: 'DEPRECIACAO', canceladaEm: null },
        data: { canceladaEm: new Date() },
      });
      const data = new Date(hojeNo(membro.propriedade.fuso));
      let total = new Prisma.Decimal(0);
      for (const [talhaoId, valor] of grupos) {
        const arredondado = valor.toDecimalPlaces(2);
        total = total.plus(arredondado);
        await tx.despesa.create({
          data: {
            propriedadeId: membro.propriedadeId, safraId: safra.id, talhaoId, categoria: 'DEPRECIACAO',
            descricao: 'Depreciação de máquinas pelo uso', natureza: 'DEPRECIACAO', tipo: 'REALIZADO', apropriacao: 'DIRETO',
            comportamento: 'FIXO', criterio: 'AREA', valor: arredondado, data, origem: 'DEPRECIACAO',
          },
        });
      }
      await auditar(tx, { propriedadeId: membro.propriedadeId, usuarioId: req.usuarioId, entidade: 'despesa', registroId: safra.id, acao: 'criar', depois: { depreciacao: total.toFixed(2) } });
      return total.toFixed(2);
    });
    res.status(201).json({ total: resultado });
  });

  return rotas;
}
