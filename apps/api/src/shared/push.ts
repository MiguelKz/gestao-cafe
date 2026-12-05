/**
 * Notificações push (Web Push): chegam mesmo com o sistema fechado.
 * O conteúdo vai criptografado até o navegador; o serviço do fabricante só o entrega.
 */
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { config } from './config';
import { db } from './db';

export interface Inscricao {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}
export interface AvisoPush {
  titulo: string;
  corpo: string;
  /** Caminho aberto ao tocar na notificação. */
  url: string;
  /** Avisos com a mesma etiqueta substituem o anterior. */
  etiqueta: string;
}
export type EnviarPush = (inscricao: Inscricao, aviso: AvisoPush) => Promise<void>;

/** O servidor faz POST no endereço informado pelo cliente: só aceita os serviços de push conhecidos. */
const SERVICOS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /\.push\.apple\.com$/];
export function enderecoDePushValido(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.port && SERVICOS.some((s) => s.test(url.hostname));
  } catch {
    return false;
  }
}

/**
 * Par de chaves que identifica este servidor. Vem do ambiente ou é criado uma vez e guardado no banco:
 * trocar as chaves invalida todas as inscrições.
 */
export async function chavesVapid(): Promise<{ publicKey: string; privateKey: string }> {
  if (config.vapid) return config.vapid;
  const ler = () => db.configuracao.findUnique({ where: { chave: 'vapid' } });
  let guardada = await ler();
  if (!guardada) {
    await db.configuracao.createMany({
      data: [{ chave: 'vapid', valor: JSON.stringify(generateVAPIDKeys()) }],
      skipDuplicates: true,
    });
    guardada = await ler();
  }
  return JSON.parse(guardada!.valor);
}

export const enviarPushReal: EnviarPush = async (inscricao, aviso) => {
  const { publicKey, privateKey } = await chavesVapid();
  // O remetente pode vir como "Nome <endereco>"; o contato do push é só o endereço.
  const contato = config.remetente.match(/<(.+)>/)?.[1] ?? config.remetente;
  await sendNotification(inscricao, JSON.stringify(aviso), {
    vapidDetails: { subject: `mailto:${contato}`, publicKey, privateKey },
    TTL: 24 * 3600,
    urgency: 'high',
    timeout: 10_000,
  });
};

/** Envia a todos os aparelhos dos usuários em que ainda há sessão aberta. Falhas não interrompem nada. */
export async function notificar(enviar: EnviarPush, usuarioIds: string[], aviso: AvisoPush) {
  const inscricoes = await db.inscricaoPush.findMany({
    where: { sessao: { usuarioId: { in: usuarioIds }, revogadaEm: null, expiraEm: { gt: new Date() } } },
  });
  await Promise.all(
    inscricoes.map(async (i) => {
      try {
        await enviar({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, aviso);
      } catch (erro) {
        const status = (erro as { statusCode?: number }).statusCode;
        // O navegador cancelou a inscrição: não adianta tentar de novo.
        if (status === 404 || status === 410) await db.inscricaoPush.deleteMany({ where: { id: i.id } });
        else console.error('Falha no push:', status ?? (erro as Error).message);
      }
    }),
  );
}
