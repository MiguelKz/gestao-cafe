/** Fotos do serviço. Veem: quem acompanha a operação e o responsável pela atividade. */
import { randomUUID } from 'node:crypto';
import express, { Router } from 'express';
import { exigirAcesso } from '../shared/acesso';
import { apagarArquivo, lerArquivo, salvarArquivo } from '../shared/arquivos';
import { auditar } from '../shared/auditoria';
import { exigirLogin } from '../shared/auth';
import { exigirEspaco } from '../shared/cota';
import { db } from '../shared/db';
import { ErroApp, naoEncontrado } from '../shared/erros';
import { tipoDeImagem } from '../shared/imagem';
import { encontrar, permitido } from '../shared/operacao';
import { JaAplicada, umaVezSo } from '../shared/operacoes';

const MAXIMO = 8;

async function atividadeVisivel(usuarioId: string, atividadeId: string) {
  const atividade = encontrar(await db.atividade.findUnique({ where: { id: atividadeId }, include: { responsavel: true } }));
  const acesso = await exigirAcesso(usuarioId, atividade.propriedadeId, 'campo');
  const gestor = permitido(acesso, 'editar_operacao');
  const responsavel = atividade.responsavel?.usuarioId === usuarioId;
  if (!responsavel && !permitido(acesso, 'ver_operacao')) throw naoEncontrado();
  return { atividade, acesso, podeEnviar: gestor || responsavel, gestor };
}

export function rotasFotos() {
  const rotas = Router();

  rotas.post('/atividades/:id/fotos', exigirLogin, express.raw({ type: () => true, limit: '10mb' }), async (req, res) => {
    const { atividade, acesso, podeEnviar } = await atividadeVisivel(req.usuarioId, String(req.params.id));
    if (!podeEnviar) throw new ErroApp(403, 'Só o responsável pela atividade envia fotos.');
    if (acesso.propriedade.arquivadaEm) throw new ErroApp(409, 'A propriedade está arquivada.');
    const conteudo = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const tipo = tipoDeImagem(conteudo);
    if (!tipo) throw new ErroApp(400, 'Envie uma foto em JPG, PNG ou WebP.');

    await exigirEspaco(atividade.propriedadeId, conteudo.length);

    const id = randomUUID();
    await salvarArquivo(id, conteudo);
    try {
      await db.$transaction(async (tx) => {
        await umaVezSo(tx, req);
        if ((await tx.foto.count({ where: { atividadeId: atividade.id } })) >= MAXIMO) {
          throw new ErroApp(409, `Cada atividade aceita até ${MAXIMO} fotos.`);
        }
        await tx.foto.create({ data: { id, atividadeId: atividade.id, usuarioId: req.usuarioId, tipo, tamanho: conteudo.length } });
        await auditar(tx, { propriedadeId: atividade.propriedadeId, usuarioId: req.usuarioId, entidade: 'anexo', registroId: id, acao: 'criar', depois: { atividade: atividade.nome } });
      });
    } catch (erro) {
      await apagarArquivo(id);
      if (!(erro instanceof JaAplicada)) throw erro;
      return void res.status(204).end();
    }
    res.status(201).json({ id });
  });

  rotas.get('/fotos/:id', exigirLogin, async (req, res) => {
    const foto = encontrar(await db.foto.findUnique({ where: { id: String(req.params.id) } }));
    await atividadeVisivel(req.usuarioId, foto.atividadeId);
    res.set({ 'content-type': foto.tipo, 'cache-control': 'private, no-store', 'content-disposition': 'inline' });
    res.send(await lerArquivo(foto.id));
  });

  rotas.delete('/fotos/:id', exigirLogin, async (req, res) => {
    const foto = encontrar(await db.foto.findUnique({ where: { id: String(req.params.id) } }));
    const { atividade, gestor } = await atividadeVisivel(req.usuarioId, foto.atividadeId);
    if (!gestor && foto.usuarioId !== req.usuarioId) throw new ErroApp(403, 'Só quem enviou pode excluir.');
    await db.$transaction(async (tx) => {
      await tx.foto.delete({ where: { id: foto.id } });
      await auditar(tx, { propriedadeId: atividade.propriedadeId, usuarioId: req.usuarioId, entidade: 'anexo', registroId: foto.id, acao: 'excluir' });
    });
    await apagarArquivo(foto.id);
    res.status(204).end();
  });

  return rotas;
}
