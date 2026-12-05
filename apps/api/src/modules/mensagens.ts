/**
 * Conversas particulares entre o proprietário e cada pessoa da equipe.
 * Uma conversa é (propriedade, integrante): só o próprio integrante e os proprietários a veem.
 */
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { exigirLogin } from '../shared/auth';
import { db } from '../shared/db';
import { ErroApp, naoEncontrado } from '../shared/erros';
import { notificar, type EnviarPush } from '../shared/push';

const mensagemSchema = z.object({
  texto: z.string().trim().min(1, 'Escreva a mensagem').max(2000, 'Mensagem longa demais'),
});

/** Quem pede precisa ser o próprio integrante ou um proprietário. Qualquer outro caso é 404. */
async function conversaDe(usuarioId: string, propriedadeId: string, integranteId: string) {
  const [eu, integrante] = await Promise.all(
    [usuarioId, integranteId].map((id) =>
      db.membro.findUnique({
        where: { usuarioId_propriedadeId: { usuarioId: id, propriedadeId } },
        include: { propriedade: true },
      }),
    ),
  );
  if (!eu || !integrante || integrante.perfil === 'PROPRIETARIO') throw naoEncontrado();
  const souDono = eu.perfil === 'PROPRIETARIO';
  if (!souDono && usuarioId !== integranteId) throw naoEncontrado();
  return { souDono, propriedade: eu.propriedade };
}

/** Mensagens que a pessoa recebeu e ainda não abriu, nesta conversa. */
const naoLidas = (propriedadeId: string, integranteId: string, souDono: boolean) => ({
  propriedadeId,
  integranteId,
  lidaEm: null,
  // O dono recebe o que o integrante escreveu; o integrante, o que veio do outro lado.
  autorId: souDono ? integranteId : { not: integranteId },
});

export async function conversasDe(usuarioId: string) {
  const membros = await db.membro.findMany({
    where: { usuarioId, propriedade: { arquivadaEm: null } },
    include: {
      propriedade: {
        include: {
          membros: { include: { usuario: { select: { id: true, nome: true } } } },
          funcionarios: { where: { usuarioId: { not: null } }, select: { usuarioId: true, nome: true, funcao: true } },
        },
      },
    },
  });
  const conversas = await Promise.all(
    membros.flatMap((eu) => {
      const { propriedade } = eu;
      const souDono = eu.perfil === 'PROPRIETARIO';
      const integrantes = propriedade.membros.filter(
        (m) => m.perfil !== 'PROPRIETARIO' && (souDono || m.usuarioId === usuarioId),
      );
      return integrantes.map(async (m) => {
        const onde = { propriedadeId: propriedade.id, integranteId: m.usuarioId };
        const [ultima, pendentes] = await Promise.all([
          db.mensagem.findFirst({ where: onde, orderBy: { criadaEm: 'desc' } }),
          db.mensagem.count({ where: naoLidas(propriedade.id, m.usuarioId, souDono) }),
        ]);
        const funcionario = propriedade.funcionarios.find((f) => f.usuarioId === m.usuarioId);
        const donos = propriedade.membros.filter((x) => x.perfil === 'PROPRIETARIO').map((x) => x.usuario.nome);
        return {
          propriedadeId: propriedade.id,
          propriedade: propriedade.nome,
          integranteId: m.usuarioId,
          nome: souDono ? (funcionario?.nome ?? m.usuario.nome) : donos.join(', '),
          detalhe: souDono ? (funcionario?.funcao ?? (m.perfil === 'GERENTE' ? 'Gerente agrícola' : 'Tratorista / operador')) : 'Proprietário',
          ultima: ultima && { id: ultima.id, texto: ultima.texto, criadaEm: ultima.criadaEm, minha: ultima.autorId === usuarioId },
          naoLidas: pendentes,
        };
      });
    }),
  );
  // Quem tem mensagem nova primeiro; depois, a conversa mais recente.
  return conversas.sort(
    (a, b) =>
      Number(b.naoLidas > 0) - Number(a.naoLidas > 0) ||
      (b.ultima?.criadaEm.getTime() ?? 0) - (a.ultima?.criadaEm.getTime() ?? 0) ||
      a.nome.localeCompare(b.nome),
  );
}

/** Avisa o outro lado da conversa: o integrante escreve para os donos, e vice-versa. */
async function avisarDestinatarios(enviarPush: EnviarPush, propriedadeId: string, integranteId: string, autorId: string, texto: string) {
  const [autor, propriedade, donos] = await Promise.all([
    db.usuario.findUniqueOrThrow({ where: { id: autorId }, select: { nome: true } }),
    db.propriedade.findUniqueOrThrow({ where: { id: propriedadeId }, select: { nome: true } }),
    db.membro.findMany({ where: { propriedadeId, perfil: 'PROPRIETARIO' }, select: { usuarioId: true } }),
  ]);
  const destinatarios = (autorId === integranteId ? donos.map((d) => d.usuarioId) : [integranteId]).filter((id) => id !== autorId);
  await notificar(enviarPush, destinatarios, {
    titulo: `${autor.nome} · ${propriedade.nome}`,
    corpo: texto.length > 120 ? `${texto.slice(0, 117)}...` : texto,
    url: `/mensagens?propriedade=${propriedadeId}&com=${integranteId}`,
    etiqueta: `conversa-${propriedadeId}-${integranteId}`,
  });
}

export function rotasMensagens(enviarPush: EnviarPush) {
  const rotas = Router();
  const limitarEnvio = rateLimit({
    windowMs: 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { erro: 'Muitas mensagens em pouco tempo. Aguarde um instante.' },
  });

  rotas.get('/mensagens/conversas', exigirLogin, async (req, res) => {
    res.json(await conversasDe(req.usuarioId));
  });

  rotas.get('/propriedades/:id/conversas/:integranteId', exigirLogin, async (req, res) => {
    const propriedadeId = String(req.params.id);
    const integranteId = String(req.params.integranteId);
    await conversaDe(req.usuarioId, propriedadeId, integranteId);
    const mensagens = await db.mensagem.findMany({
      where: { propriedadeId, integranteId },
      include: { autor: { select: { nome: true } } },
      orderBy: { criadaEm: 'desc' },
      take: 200,
    });
    res.json(
      mensagens.reverse().map((m) => ({
        id: m.id, texto: m.texto, criadaEm: m.criadaEm, lidaEm: m.lidaEm, autor: m.autor.nome,
        minha: m.autorId === req.usuarioId,
      })),
    );
  });

  rotas.post('/propriedades/:id/conversas/:integranteId', exigirLogin, limitarEnvio, async (req, res) => {
    const propriedadeId = String(req.params.id);
    const integranteId = String(req.params.integranteId);
    const { propriedade } = await conversaDe(req.usuarioId, propriedadeId, integranteId);
    if (propriedade.arquivadaEm) throw new ErroApp(409, 'A propriedade está arquivada.');
    const { texto } = mensagemSchema.parse(req.body);
    const m = await db.mensagem.create({ data: { propriedadeId, integranteId, autorId: req.usuarioId, texto } });
    res.status(201).json({ id: m.id });
    // Depois de responder: um serviço de push lento não atrasa quem escreveu.
    void avisarDestinatarios(enviarPush, propriedadeId, integranteId, req.usuarioId, texto).catch((erro) =>
      console.error('Falha ao notificar:', erro.message),
    );
  });

  rotas.post('/propriedades/:id/conversas/:integranteId/lidas', exigirLogin, async (req, res) => {
    const propriedadeId = String(req.params.id);
    const integranteId = String(req.params.integranteId);
    const { souDono } = await conversaDe(req.usuarioId, propriedadeId, integranteId);
    await db.mensagem.updateMany({
      where: naoLidas(propriedadeId, integranteId, souDono),
      data: { lidaEm: new Date() },
    });
    res.status(204).end();
  });

  return rotas;
}
