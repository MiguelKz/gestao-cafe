/**
 * Inscrição deste aparelho nas notificações, que chegam mesmo com o sistema fechado.
 * Depende do service worker, registrado só na versão de produção.
 */
import { api } from './api';

/** Quem ligou os avisos neste navegador: outra pessoa que entrar aqui não os herda. */
const CHAVE_DONO = 'push-usuario';
const ESPERA_MS = 30_000;

export const podePush = () =>
  process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function inscricaoAtual(): Promise<PushSubscription | null> {
  if (!podePush()) return null;
  const registro = await navigator.serviceWorker.getRegistration();
  return (await registro?.pushManager.getSubscription()) ?? null;
}

async function enviarAoServidor(inscricao: PushSubscription) {
  const { endpoint, keys } = inscricao.toJSON();
  await api('/push/inscricao', 'POST', { endpoint, keys });
}

const paraBytes = (base64: string) =>
  Uint8Array.from(atob(base64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Chamar só depois que a pessoa permitiu as notificações. */
export async function ligarPush(usuarioId: string) {
  await navigator.serviceWorker.register('/sw.js');
  // Se a instalação do service worker falhar, "ready" nunca termina.
  const registro = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, falhar) => setTimeout(() => falhar(new Error('O navegador demorou demais. Tente de novo.')), ESPERA_MS)),
  ]);
  const { chave } = await api<{ chave: string }>('/push/chave');
  const bytes = paraBytes(chave);
  let inscricao = await registro.pushManager.getSubscription();
  // Inscrição feita com outra chave (servidor reinstalado) não serve mais.
  const usada = inscricao?.options.applicationServerKey;
  if (inscricao && usada && new Uint8Array(usada).join() !== bytes.join()) {
    await inscricao.unsubscribe();
    inscricao = null;
  }
  try {
    inscricao ??= await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
  } catch {
    throw new Error('O navegador não conseguiu ativar os avisos. Confira a internet e as permissões.');
  }
  await enviarAoServidor(inscricao);
  localStorage.setItem(CHAVE_DONO, usuarioId);
}

/** Só no navegador, sem depender de a sessão ainda valer. */
export async function esquecerPush() {
  localStorage.removeItem(CHAVE_DONO);
  await (await inscricaoAtual())?.unsubscribe();
}

export async function desligarPush() {
  const inscricao = await inscricaoAtual();
  if (inscricao) await api('/push/inscricao', 'DELETE', { endpoint: inscricao.endpoint });
  await esquecerPush();
}

/** Depois de um novo login, liga a inscrição existente à sessão atual. */
export async function retomarPush(usuarioId: string) {
  const inscricao = await inscricaoAtual();
  if (!inscricao) return;
  if (localStorage.getItem(CHAVE_DONO) === usuarioId && Notification.permission === 'granted') await enviarAoServidor(inscricao);
  else await esquecerPush();
}
