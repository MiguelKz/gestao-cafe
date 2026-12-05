/** Limite de espaço em anexos e fotos, somado entre todas as propriedades do mesmo proprietário. */
import { config } from './config';
import { db } from './db';
import { ErroApp } from './erros';

export async function exigirEspaco(propriedadeId: string, novos: number) {
  const dono = await db.membro.findFirstOrThrow({ where: { propriedadeId, perfil: 'PROPRIETARIO' } });
  const doDono = { membros: { some: { usuarioId: dono.usuarioId, perfil: 'PROPRIETARIO' as const } } };
  const [anexos, fotos] = await Promise.all([
    db.anexo.aggregate({ _sum: { tamanho: true }, where: { propriedade: doDono } }),
    db.foto.aggregate({ _sum: { tamanho: true }, where: { atividade: { propriedade: doDono } } }),
  ]);
  if ((anexos._sum.tamanho ?? 0) + (fotos._sum.tamanho ?? 0) + novos > config.cotaArquivos) {
    throw new ErroApp(409, 'O espaço para arquivos desta conta acabou. Exclua anexos ou fotos antigos.');
  }
}
