import { pode, type Acao } from '@cafe/shared';
import { db } from './db';
import { ErroApp, naoEncontrado } from './erros';

/**
 * Porta única do isolamento entre contas. Quem não é membro recebe 404,
 * para não revelar que a propriedade existe.
 */
export async function exigirAcesso(usuarioId: string, propriedadeId: string, acao: Acao) {
  const membro = await db.membro.findUnique({
    where: { usuarioId_propriedadeId: { usuarioId, propriedadeId } },
    include: { propriedade: true },
  });
  if (!membro) throw naoEncontrado();
  if (!pode(membro.perfil, membro.permissoes, acao)) {
    throw new ErroApp(403, 'Seu perfil não permite essa ação.');
  }
  if (membro.propriedade.arquivadaEm && ['editar_lavoura', 'encerrar_safra', 'editar_financeiro', 'editar_operacao'].includes(acao)) {
    throw new ErroApp(409, 'A propriedade está arquivada. Restaure-a para fazer alterações.');
  }
  return membro;
}
