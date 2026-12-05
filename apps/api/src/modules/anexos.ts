/** Notas fiscais e comprovantes. O arquivo só é entregue a quem pode ver o financeiro. */
import { randomUUID } from 'node:crypto';
import express, { Router, type Request } from 'express';
import type { Acao } from '@cafe/shared';
import { exigirAcesso } from '../shared/acesso';
import { apagarArquivo, lerArquivo, salvarArquivo } from '../shared/arquivos';
import { auditar } from '../shared/auditoria';
import { exigirLogin } from '../shared/auth';
import { exigirEspaco } from '../shared/cota';
import { db } from '../shared/db';
import { ErroApp, naoEncontrado } from '../shared/erros';
import { travarSafraAberta } from '../shared/safra';

const MAXIMO_POR_LANCAMENTO = 10;

/** O tipo vem do conteúdo, não do nome nem do cabeçalho enviado. */
function tipoReal(b: Buffer): string | null {
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

const corpoBinario = express.raw({ type: () => true, limit: '10mb' });

export function rotasAnexos() {
  const rotas = Router();

  function receber(origem: 'despesas' | 'vendas') {
    return async (req: Request, res: express.Response) => {
      const where = { id: String(req.params.id), canceladaEm: null };
      const dono = origem === 'despesas' ? await db.despesa.findFirst({ where }) : await db.venda.findFirst({ where });
      if (!dono) throw naoEncontrado();
      await exigirAcesso(req.usuarioId, dono.propriedadeId, 'editar_financeiro');

      const conteudo = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const tipo = tipoReal(conteudo);
      if (!tipo) throw new ErroApp(400, 'Envie um PDF ou uma foto (JPG, PNG ou WebP).');
      const nome = String(req.query.nome ?? '').replace(/[\x00-\x1f\\/]/g, '').trim().slice(-120) || 'anexo';
      const vinculo = origem === 'despesas' ? { despesaId: dono.id } : { vendaId: dono.id };
      if ((await db.anexo.count({ where: vinculo })) >= MAXIMO_POR_LANCAMENTO) {
        throw new ErroApp(409, `Cada lançamento aceita até ${MAXIMO_POR_LANCAMENTO} anexos.`);
      }

      await exigirEspaco(dono.propriedadeId, conteudo.length);

      const id = randomUUID();
      await salvarArquivo(id, conteudo);
      try {
        // Anexar um comprovante não muda valores: é permitido mesmo com a safra encerrada.
        await db.$transaction(async (tx) => {
          const anexo = await tx.anexo.create({
            data: { id, ...vinculo, propriedadeId: dono.propriedadeId, nome, tipo, tamanho: conteudo.length },
          });
          await auditar(tx, {
            propriedadeId: dono.propriedadeId, usuarioId: req.usuarioId, entidade: 'anexo', registroId: id,
            acao: 'criar', depois: anexo,
          });
        });
      } catch (erro) {
        await apagarArquivo(id);
        throw erro;
      }
      res.status(201).json({ id, nome, tamanho: conteudo.length });
    };
  }

  rotas.post('/despesas/:id/anexos', exigirLogin, corpoBinario, receber('despesas'));
  rotas.post('/vendas/:id/anexos', exigirLogin, corpoBinario, receber('vendas'));

  async function anexoDe(usuarioId: string, id: string, acao: Acao) {
    const anexo = await db.anexo.findUnique({ where: { id }, include: { despesa: true, venda: true } });
    if (!anexo) throw naoEncontrado();
    await exigirAcesso(usuarioId, anexo.propriedadeId, acao);
    return anexo;
  }

  rotas.get('/anexos/:id', exigirLogin, async (req, res) => {
    const anexo = await anexoDe(req.usuarioId, String(req.params.id), 'ver_financeiro');
    res.set({
      'content-type': anexo.tipo,
      // Sempre como download: um arquivo enviado nunca roda dentro da aplicação.
      'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(anexo.nome)}`,
      'cache-control': 'private, no-store',
    });
    res.send(await lerArquivo(anexo.id));
  });

  rotas.delete('/anexos/:id', exigirLogin, async (req, res) => {
    const anexo = await anexoDe(req.usuarioId, String(req.params.id), 'editar_financeiro');
    await db.$transaction(async (tx) => {
      await travarSafraAberta(tx, (anexo.despesa ?? anexo.venda)!.safraId);
      await tx.anexo.delete({ where: { id: anexo.id } });
      const { despesa, venda, ...antes } = anexo;
      await auditar(tx, {
        propriedadeId: anexo.propriedadeId, usuarioId: req.usuarioId, entidade: 'anexo', registroId: anexo.id,
        acao: 'excluir', antes,
      });
    });
    await apagarArquivo(anexo.id);
    res.status(204).end();
  });

  return rotas;
}
