/** Regras comuns de equipe, horas e máquinas. */
import {
  escolherRemuneracao,
  horasEntre,
  intervalo,
  MODALIDADE_DE,
  pode,
  valorApontamento,
  type Acao,
  type Contratacao,
  type Modalidade,
} from '@cafe/shared';
import type { Membro, Propriedade } from '../generated/prisma/client';
import { exigirAcesso } from './acesso';
import { auditar } from './auditoria';
import type { Transacao } from './db';
import { ErroApp, naoEncontrado } from './erros';

export type Acesso = Membro & { propriedade: Propriedade };

export const permitido = (m: Membro, acao: Acao) => pode(m.perfil, m.permissoes, acao);
/** Salários, valores e custos só aparecem para quem vê o financeiro. */
export const veValores = (m: Membro) => permitido(m, 'ver_financeiro');

export function ocultar<T extends object>(registro: T, campos: readonly string[]): T {
  return Object.fromEntries(Object.entries(registro).filter(([c]) => !campos.includes(c))) as T;
}

export const hojeNo = (fuso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(new Date());
export const dia = (d: Date) => d.toISOString().slice(0, 10);

export async function acessoComEscrita(usuarioId: string, propriedadeId: string, acao: Acao) {
  const membro = await exigirAcesso(usuarioId, propriedadeId, acao);
  if (membro.propriedade.arquivadaEm) throw new ErroApp(409, 'A propriedade está arquivada.');
  return membro;
}

// Todo id recebido é conferido contra a propriedade: ids de outra conta não são encontrados.
export async function funcionarioDa(tx: Transacao, propriedadeId: string, id: string) {
  const f = await tx.funcionario.findFirst({ where: { id, propriedadeId }, include: { remuneracoes: true } });
  if (!f) throw new ErroApp(400, 'Funcionário não encontrado nesta propriedade.');
  return f;
}

export async function maquinaDa(tx: Transacao, propriedadeId: string, id: string) {
  const m = await tx.maquina.findFirst({ where: { id, propriedadeId } });
  if (!m) throw new ErroApp(400, 'Máquina não encontrada nesta propriedade.');
  return m;
}

export async function talhaoDaSafra(tx: Transacao, safraId: string, talhaoId: string | null) {
  if (talhaoId && !(await tx.safraTalhao.count({ where: { safraId, talhaoId } }))) {
    throw new ErroApp(400, 'O talhão não participa desta safra.');
  }
}

export async function atividadeDaSafra(tx: Transacao, safraId: string, id: string | null) {
  if (!id) return null;
  const a = await tx.atividade.findFirst({ where: { id, safraId } });
  if (!a) throw new ErroApp(400, 'Atividade não encontrada nesta safra.');
  return a;
}

export interface NovoApontamento {
  funcionarioId: string;
  data: string;
  inicio: string;
  fim: string;
  talhaoId: string | null;
  atividadeId: string | null;
  maquinaId: string | null;
  modalidade: Modalidade | null;
  valorUnitario: string | null;
  adicionais: string | null;
  observacoes: string | null;
}

export async function criarApontamento(
  tx: Transacao,
  acesso: Acesso,
  usuarioId: string,
  safraId: string,
  dados: NovoApontamento,
) {
  const { propriedadeId } = acesso;
  const funcionario = await funcionarioDa(tx, propriedadeId, dados.funcionarioId);
  if (funcionario.arquivadoEm) throw new ErroApp(409, 'O funcionário está arquivado.');
  await talhaoDaSafra(tx, safraId, dados.talhaoId);
  const atividade = await atividadeDaSafra(tx, safraId, dados.atividadeId);
  if (dados.maquinaId) await maquinaDa(tx, propriedadeId, dados.maquinaId);

  const { inicioEm, fimEm } = intervalo(dados.data, dados.inicio, dados.fim);
  const horas = horasEntre(dados.inicio, dados.fim);
  // A trava impede que dois envios simultâneos criem turnos sobrepostos.
  await tx.$queryRaw`SELECT id FROM "Funcionario" WHERE id = ${funcionario.id} FOR UPDATE`;
  const sobreposto = await tx.apontamento.findFirst({
    where: { funcionarioId: funcionario.id, canceladoEm: null, inicioEm: { lt: fimEm }, fimEm: { gt: inicioEm } },
  });
  if (sobreposto) throw new ErroApp(409, 'Este funcionário já tem horas lançadas nesse período.');

  const modalidade = dados.modalidade ?? MODALIDADE_DE[funcionario.contratacao as Contratacao];
  const digitaValor = permitido(acesso, 'editar_financeiro');
  const regra = escolherRemuneracao(
    funcionario.remuneracoes.map((r) => ({
      modalidade: r.modalidade as Modalidade,
      valor: r.valor.toString(),
      maquinaId: r.maquinaId,
      tipoServico: r.tipoServico,
      vigenteDe: dia(r.vigenteDe),
    })),
    { modalidade, data: dados.data, maquinaId: dados.maquinaId, tipoServico: atividade?.tipo ?? null },
  );
  let valorUnitario = (digitaValor ? dados.valorUnitario : null) ?? regra?.valor ?? null;
  if (modalidade === 'DIARIA') {
    const jaContada = await tx.apontamento.count({
      where: {
        funcionarioId: funcionario.id, canceladoEm: null, modalidade: 'DIARIA', valorUnitario: { gt: 0 },
        inicioEm: { gte: new Date(`${dados.data}T00:00:00Z`), lte: new Date(`${dados.data}T23:59:59Z`) },
      },
    });
    if (jaContada) valorUnitario = '0';
  }
  const adicionais = (digitaValor ? dados.adicionais : null) ?? '0';

  const apontamento = await tx.apontamento.create({
    data: {
      safraId, funcionarioId: funcionario.id, talhaoId: dados.talhaoId, atividadeId: dados.atividadeId,
      maquinaId: dados.maquinaId, inicioEm, fimEm, horas, modalidade, valorUnitario, adicionais,
      total: valorApontamento(modalidade, horas, valorUnitario, adicionais), observacoes: dados.observacoes,
    },
  });
  await auditar(tx, { propriedadeId, usuarioId, entidade: 'apontamento', registroId: apontamento.id, acao: 'criar', depois: apontamento });
  return apontamento;
}

export interface NovoUso {
  maquinaId: string;
  implementoId: string | null;
  funcionarioId: string | null;
  talhaoId: string | null;
  atividadeId: string | null;
  data: string;
  inicio: string;
  fim: string;
  horimetroInicial: string | null;
  horimetroFinal: string | null;
  area: string | null;
  combustivel: string | null;
  observacoes: string | null;
}

export async function criarUso(tx: Transacao, acesso: Acesso, usuarioId: string, safraId: string, dados: NovoUso) {
  const { propriedadeId } = acesso;
  const maquina = await maquinaDa(tx, propriedadeId, dados.maquinaId);
  if (maquina.arquivadaEm) throw new ErroApp(409, 'A máquina está arquivada.');
  if (dados.implementoId) await maquinaDa(tx, propriedadeId, dados.implementoId);
  if (dados.funcionarioId) await funcionarioDa(tx, propriedadeId, dados.funcionarioId);
  await talhaoDaSafra(tx, safraId, dados.talhaoId);
  await atividadeDaSafra(tx, safraId, dados.atividadeId);

  const { data, inicio, fim, ...resto } = dados;
  const { inicioEm, fimEm } = intervalo(data, inicio, fim);
  await tx.$queryRaw`SELECT id FROM "Maquina" WHERE id = ${maquina.id} FOR UPDATE`;
  const sobreposto = await tx.usoMaquina.findFirst({
    where: { maquinaId: maquina.id, canceladoEm: null, inicioEm: { lt: fimEm }, fimEm: { gt: inicioEm } },
  });
  if (sobreposto) throw new ErroApp(409, 'Esta máquina já tem uso lançado nesse período.');

  const uso = await tx.usoMaquina.create({
    // O preço do diesel é guardado no uso, para o histórico não mudar com o preço novo.
    data: { ...resto, safraId, inicioEm, fimEm, horas: horasEntre(inicio, fim), precoLitro: maquina.precoCombustivel },
  });
  if (dados.horimetroFinal && (!maquina.horimetro || maquina.horimetro.lt(dados.horimetroFinal))) {
    await tx.maquina.update({ where: { id: maquina.id }, data: { horimetro: dados.horimetroFinal } });
  }
  await auditar(tx, { propriedadeId, usuarioId, entidade: 'uso', registroId: uso.id, acao: 'criar', depois: uso });
  return uso;
}

export function encontrar<T>(valor: T | null): T {
  if (!valor) throw naoEncontrado();
  return valor;
}
