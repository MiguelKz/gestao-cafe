import type { Acao } from '@cafe/shared';
import { exigirAcesso } from './acesso';
import { db, type Transacao } from './db';
import { ErroApp, naoEncontrado } from './erros';

export async function safraComAcesso(usuarioId: string, safraId: string, acao: Acao) {
  const safra = await db.safra.findUnique({ where: { id: safraId } });
  if (!safra) throw naoEncontrado();
  const membro = await exigirAcesso(usuarioId, safra.propriedadeId, acao);
  return { safra, membro };
}

/**
 * Trava a linha da safra até o fim da transação, para que um encerramento simultâneo
 * não deixe passar uma alteração em safra encerrada.
 */
export async function travarSafra(tx: Transacao, safraId: string) {
  await tx.$queryRaw`SELECT id FROM "Safra" WHERE id = ${safraId} FOR UPDATE`;
  return tx.safra.findUniqueOrThrow({ where: { id: safraId } });
}

export async function travarSafraAberta(tx: Transacao, safraId: string) {
  const safra = await travarSafra(tx, safraId);
  if (safra.status === 'ENCERRADA') {
    throw new ErroApp(409, 'Safra encerrada. O proprietário precisa reabri-la antes de alterar.');
  }
  return safra;
}
