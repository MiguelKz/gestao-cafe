import type { Request } from 'express';
import type { Transacao } from './db';
import { ErroApp } from './erros';

/** O envio já tinha sido aplicado: responde sucesso sem repetir nada. */
export class JaAplicada extends Error {}

/**
 * Deve ser o primeiro passo da transação. O aplicativo de campo manda `x-operacao`;
 * se a conexão cair depois de gravar, a nova tentativa não duplica o registro.
 */
export async function umaVezSo(tx: Transacao, req: Request) {
  const id = req.get('x-operacao');
  if (!id) return;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ErroApp(400, 'Identificador de envio inválido.');
  const { count } = await tx.operacaoSincronizada.createMany({
    data: [{ usuarioId: req.usuarioId, id }],
    skipDuplicates: true,
  });
  if (!count) throw new JaAplicada();
}
