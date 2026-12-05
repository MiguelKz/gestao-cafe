/** Cadastro dos aparelhos que querem receber notificações. Cada inscrição pertence a uma sessão. */
import { Router } from 'express';
import { z } from 'zod';
import { exigirLogin } from '../shared/auth';
import { db } from '../shared/db';
import { chavesVapid, enderecoDePushValido } from '../shared/push';

const endpoint = z.string().max(1000).refine(enderecoDePushValido, 'Serviço de notificação não reconhecido');
const inscricaoSchema = z.object({
  endpoint,
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{80,100}=?$/, 'Chave inválida'),
    auth: z.string().regex(/^[A-Za-z0-9_-]{16,32}=*$/, 'Chave inválida'),
  }),
});
const MAXIMO_POR_PESSOA = 10;

export function rotasPush() {
  const rotas = Router();

  rotas.get('/push/chave', exigirLogin, async (_req, res) => {
    res.json({ chave: (await chavesVapid()).publicKey });
  });

  rotas.post('/push/inscricao', exigirLogin, async (req, res) => {
    const { endpoint: endereco, keys } = inscricaoSchema.parse(req.body);
    const dados = { sessaoId: req.sessaoId, p256dh: keys.p256dh, auth: keys.auth };
    // O mesmo navegador usado por outra pessoa passa a avisar só quem está logado agora.
    await db.inscricaoPush.upsert({ where: { endpoint: endereco }, create: { endpoint: endereco, ...dados }, update: dados });
    const antigas = await db.inscricaoPush.findMany({
      where: { sessao: { usuarioId: req.usuarioId } },
      orderBy: { criadaEm: 'desc' },
      skip: MAXIMO_POR_PESSOA,
      select: { id: true },
    });
    if (antigas.length) await db.inscricaoPush.deleteMany({ where: { id: { in: antigas.map((a) => a.id) } } });
    res.status(204).end();
  });

  rotas.delete('/push/inscricao', exigirLogin, async (req, res) => {
    const dados = z.object({ endpoint: z.string().max(1000) }).parse(req.body);
    await db.inscricaoPush.deleteMany({ where: { endpoint: dados.endpoint, sessao: { usuarioId: req.usuarioId } } });
    res.status(204).end();
  });

  return rotas;
}
