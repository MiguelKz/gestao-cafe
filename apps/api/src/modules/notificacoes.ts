/**
 * Avisos calculados na hora, a partir dos dados. Só o "já li" é guardado.
 * Ponto de extensão para e-mail e WhatsApp: um `CanalDeAviso` pode receber a mesma lista de `avisosDe`.
 */
import { formatarData, TIPOS_ATIVIDADE } from '@cafe/shared';
import { Router } from 'express';
import { z } from 'zod';
import { exigirLogin } from '../shared/auth';
import { db } from '../shared/db';
import { dia, hojeNo, permitido, veValores, type Acesso } from '../shared/operacao';
import { manutencaoVencida } from './maquinas';
import { conversasDe } from './mensagens';
import { panorama } from './mercado';

export interface Aviso {
  chave: string;
  titulo: string;
  detalhe: string;
  data: string;
  urgente: boolean;
  /** Caminho dentro da propriedade; com `geral`, um caminho do sistema. */
  pagina: string;
  geral?: boolean;
}
export type CanalDeAviso = (destinatario: { email: string; telefone: string | null }, avisos: Aviso[]) => Promise<void>;

const somarDias = (data: string, n: number) => dia(new Date(Date.parse(data) + n * 86_400_000));
const reais = (v: unknown) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export async function avisosDe(acesso: Acesso, usuarioId: string, antecedencia: number): Promise<Aviso[]> {
  const { propriedadeId, propriedade } = acesso;
  const hoje = hojeNo(propriedade.fuso);
  const limite = somarDias(hoje, antecedencia);
  const avisos: Aviso[] = [];
  const gestor = permitido(acesso, 'ver_operacao');

  // Atividades: o gestor vê todas; o operador, só as dele.
  const abertas = await db.atividade.findMany({
    where: {
      propriedadeId,
      status: { in: ['PENDENTE', 'EM_ANDAMENTO', 'IMPEDIDA'] },
      responsavel: gestor ? undefined : { usuarioId },
      OR: [{ data: { lte: new Date(limite) } }, { status: 'IMPEDIDA' }],
    },
    include: { talhao: { select: { codigo: true } }, responsavel: { select: { nome: true } } },
  });
  for (const a of abertas) {
    const onde = [a.talhao?.codigo, a.responsavel?.nome].filter(Boolean).join(' · ');
    const tipo = TIPOS_ATIVIDADE[a.tipo as keyof typeof TIPOS_ATIVIDADE] ?? a.tipo;
    const pagina = gestor ? '/atividades' : '/minhas';
    const comum = { detalhe: `${tipo}${onde && ` · ${onde}`}`, data: dia(a.data), pagina };
    if (a.status === 'IMPEDIDA') {
      avisos.push({ ...comum, chave: `impedida:${a.id}`, titulo: `Impedida: ${a.nome}`, detalhe: a.motivo ?? comum.detalhe, urgente: true });
    } else if (dia(a.prazo) < hoje) {
      avisos.push({ ...comum, chave: `atrasada:${a.id}:${dia(a.prazo)}`, titulo: `Atrasada: ${a.nome}`, urgente: true });
    } else {
      avisos.push({ ...comum, chave: `proxima:${a.id}:${dia(a.data)}`, titulo: `${formatarData(dia(a.data))}: ${a.nome}`, urgente: false });
    }
  }

  if (gestor) {
    const recentes = await db.atividade.findMany({
      where: { propriedadeId, status: 'CONCLUIDA', concluidaEm: { gte: new Date(somarDias(hoje, -3)) } },
      include: { responsavel: { select: { nome: true } } },
    });
    for (const a of recentes) {
      avisos.push({ chave: `concluida:${a.id}`, titulo: `Concluída: ${a.nome}`, detalhe: a.responsavel?.nome ?? '', data: dia(a.concluidaEm!), urgente: false, pagina: '/atividades' });
    }
    const maquinas = await db.maquina.findMany({ where: { propriedadeId, arquivadaEm: null } });
    for (const m of maquinas.filter((x) => manutencaoVencida(x, hoje))) {
      avisos.push({ chave: `manutencao:${m.id}:${m.horimetroManutencao ?? ''}`, titulo: `Manutenção preventiva: ${m.nome}`, detalhe: 'Vencida por horas ou por tempo', data: hoje, urgente: true, pagina: '/maquinas' });
    }
    const safras = await db.safra.findMany({ where: { propriedadeId, status: 'ABERTA' } });
    for (const s of safras) {
      if (s.inicioColheita && dia(s.inicioColheita) >= hoje && dia(s.inicioColheita) <= limite) {
        avisos.push({ chave: `colheita:${s.id}`, titulo: `Colheita da safra ${s.nome} prevista para ${formatarData(dia(s.inicioColheita))}`, detalhe: 'Prepare equipe e máquinas', data: dia(s.inicioColheita), urgente: false, pagina: '/producao' });
      }
      if (s.fimColheita && dia(s.fimColheita) < hoje && !s.colheitaConcluidaEm) {
        avisos.push({ chave: `colheita-aberta:${s.id}`, titulo: `Safra ${s.nome}: conclua a colheita`, detalhe: 'O período previsto já passou e o custo por saca segue estimado', data: dia(s.fimColheita), urgente: false, pagina: '/producao' });
      }
    }
  }

  if (veValores(acesso)) {
    const [despesas, vendas, horas] = await Promise.all([
      db.despesa.findMany({
        where: { propriedadeId, canceladaEm: null, tipo: 'REALIZADO', natureza: 'DESEMBOLSO', pagamento: null, vencimento: { lte: new Date(limite) } },
      }),
      db.venda.findMany({
        where: { propriedadeId, canceladaEm: null, recebidoEm: null, forma: { not: 'TROCA' }, recebimentoPrevisto: { lte: new Date(limite) } },
      }),
      db.apontamento.aggregate({
        where: { safra: { propriedadeId, status: { not: 'ENCERRADA' } }, canceladoEm: null, pagamentoId: null, total: { gt: 0 } },
        _sum: { total: true },
        _min: { inicioEm: true },
      }),
    ]);
    for (const d of despesas) {
      const vencida = dia(d.vencimento!) < hoje;
      avisos.push({ chave: `despesa:${d.id}:${vencida}`, titulo: `${vencida ? 'Conta vencida' : 'Conta a vencer'}: ${d.descricao}`, detalhe: `${reais(d.valor)} · ${formatarData(dia(d.vencimento!))}`, data: dia(d.vencimento!), urgente: vencida, pagina: '/caixa' });
    }
    for (const v of vendas) {
      avisos.push({ chave: `receber:${v.id}`, titulo: `A receber: ${v.comprador}`, detalhe: formatarData(dia(v.recebimentoPrevisto!)), data: dia(v.recebimentoPrevisto!), urgente: dia(v.recebimentoPrevisto!) < hoje, pagina: '/caixa' });
    }
    if (horas._sum.total) {
      const desde = dia(horas._min.inicioEm!);
      avisos.push({ chave: `pagamento:${propriedadeId}:${desde}:${horas._sum.total}`, titulo: 'Há horas de funcionários sem pagamento', detalhe: `${reais(horas._sum.total)} desde ${formatarData(desde)}`, data: desde, urgente: false, pagina: '/horas' });
    }
  }

  if (permitido(acesso, 'ver_lavoura')) {
    // Usa o que já está guardado; consultar a fonte é papel da tela de mercado.
    const mercado = await panorama(propriedadeId, propriedade.fuso, 30);
    for (const [chave, nome, r] of [['cafe', 'café', mercado.cafe], ['dolar', 'dólar', mercado.dolar]] as const) {
      if (!r.atual) continue;
      if (r.desatualizada) {
        avisos.push({ chave: `velha:${chave}:${r.atual.data}`, titulo: `Cotação do ${nome} desatualizada`, detalhe: `Último valor em ${formatarData(r.atual.data)}`, data: r.atual.data, urgente: false, pagina: '/mercado' });
      } else if (Math.abs(Number(r.variacaoPercentual ?? 0)) >= 2) {
        avisos.push({ chave: `variacao:${chave}:${r.atual.data}`, titulo: `O ${nome} variou ${r.variacaoPercentual!.replace('.', ',')}%`, detalhe: r.atual.fonte, data: r.atual.data, urgente: false, pagina: '/mercado' });
      }
    }
  }

  const conversas = (await conversasDe(usuarioId)).filter((c) => c.propriedadeId === propriedadeId && c.naoLidas > 0);
  for (const c of conversas) {
    avisos.push({
      chave: `mensagem:${c.ultima!.id}`,
      titulo: `${c.naoLidas === 1 ? 'Nova mensagem' : `${c.naoLidas} mensagens novas`} de ${c.nome}`,
      detalhe: c.ultima!.texto.slice(0, 80),
      data: dia(c.ultima!.criadaEm),
      urgente: false,
      pagina: `/mensagens?propriedade=${propriedadeId}&com=${c.integranteId}`,
      geral: true,
    });
  }

  return avisos;
}

async function reunir(usuarioId: string) {
  const [usuario, membros, lidas] = await Promise.all([
    db.usuario.findUniqueOrThrow({ where: { id: usuarioId } }),
    db.membro.findMany({ where: { usuarioId, propriedade: { arquivadaEm: null } }, include: { propriedade: true } }),
    db.notificacaoLida.findMany({ where: { usuarioId } }),
  ]);
  const jaLidas = new Set(lidas.map((l) => l.chave));
  const listas = await Promise.all(
    membros.map(async (m) =>
      (await avisosDe(m, usuarioId, usuario.antecedenciaDias)).map((a) => ({
        ...a,
        propriedade: m.propriedade.nome,
        link: a.geral ? a.pagina : `/propriedades/${m.propriedadeId}${a.pagina}`,
        lida: jaLidas.has(a.chave),
      })),
    ),
  );
  return listas.flat().sort((a, b) => Number(a.lida) - Number(b.lida) || Number(b.urgente) - Number(a.urgente) || a.data.localeCompare(b.data));
}

export function rotasNotificacoes() {
  const rotas = Router();

  rotas.get('/notificacoes', exigirLogin, async (req, res) => {
    res.json(await reunir(req.usuarioId));
  });

  rotas.post('/notificacoes/lidas', exigirLogin, async (req, res) => {
    const { chaves } = z.object({ chaves: z.array(z.string().max(200)).max(500) }).parse(req.body);
    await db.notificacaoLida.createMany({
      data: chaves.map((chave) => ({ usuarioId: req.usuarioId, chave })),
      skipDuplicates: true,
    });
    res.status(204).end();
  });

  return rotas;
}
