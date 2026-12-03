/** Armazenamento no aparelho (IndexedDB) e envio da fila do aplicativo de campo. */
import { classificar, type Operacao, processarFila, type Resposta } from '@cafe/shared';
import type { Atividade, Maquina } from './tipos-operacao';

export interface PropriedadeCampo {
  id: string;
  nome: string;
  safraId: string | null;
  funcionario: { id: string; nome: string };
  atividades: Atividade[];
  talhoes: { id: string; codigo: string; nome: string; area: string; variedade: string }[];
  maquinas: Pick<Maquina, 'id' | 'nome' | 'horimetro'>[];
}
export interface Pacote {
  usuario: { id: string; nome: string; demonstracao: boolean };
  propriedades: PropriedadeCampo[];
  geradoEm: string;
}
export interface Envio extends Operacao {
  usuarioId: string;
  corpo?: object;
  arquivo?: Blob;
  /** Efeito mostrado na tela antes de o servidor confirmar. */
  efeito?: { atividadeId: string; status?: Atividade['status'] };
}

function abrir() {
  return new Promise<IDBDatabase>((resolver, rejeitar) => {
    const pedido = indexedDB.open('cafe-campo', 1);
    pedido.onupgradeneeded = () => {
      pedido.result.createObjectStore('pacote');
      pedido.result.createObjectStore('fila', { keyPath: 'id' });
    };
    pedido.onsuccess = () => resolver(pedido.result);
    pedido.onerror = () => rejeitar(new Error('Não foi possível guardar dados neste aparelho.'));
  });
}

async function transacao<T>(loja: 'pacote' | 'fila', modo: IDBTransactionMode, acao: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await abrir();
  try {
    return await new Promise<T>((resolver, rejeitar) => {
      const t = db.transaction(loja, modo);
      const pedido = acao(t.objectStore(loja));
      // Só confirma depois que a transação terminou de gravar.
      t.oncomplete = () => resolver(pedido.result);
      t.onerror = t.onabort = () => rejeitar(new Error('Não foi possível guardar no aparelho. Verifique o espaço livre.'));
    });
  } finally {
    db.close();
  }
}

export const lerPacote = () => transacao<Pacote | undefined>('pacote', 'readonly', (s) => s.get('atual'));
export const guardarPacote = (p: Pacote) => transacao('pacote', 'readwrite', (s) => s.put(p, 'atual'));
/** Ao sair, os dados baixados são apagados; o que ainda não foi enviado fica, preso à conta que registrou. */
export const limparPacote = () => transacao('pacote', 'readwrite', (s) => s.delete('atual'));
export const lerFila = async (usuarioId: string) =>
  (await transacao<Envio[]>('fila', 'readonly', (s) => s.getAll()))
    .filter((e) => e.usuarioId === usuarioId)
    .sort((a, b) => a.criadaEm - b.criadaEm);
export const guardarEnvio = (e: Envio) => transacao('fila', 'readwrite', (s) => s.put(e));
export const removerEnvio = (id: string) => transacao('fila', 'readwrite', (s) => s.delete(id));

async function requisitar(url: string, opcoes: RequestInit = {}): Promise<Response | null> {
  try {
    const chamar = () => fetch(`/api${url}`, { ...opcoes, headers: { 'x-requisicao': 'web', ...opcoes.headers } });
    let r = await chamar();
    if (r.status === 401) {
      await fetch('/api/auth/renovar', { method: 'POST', headers: { 'x-requisicao': 'web' } });
      r = await chamar();
    }
    return r;
  } catch {
    return null;
  }
}

export async function baixarPacote(): Promise<{ pacote?: Pacote; semSessao?: boolean }> {
  const r = await requisitar('/campo');
  if (r?.status === 401) return { semSessao: true };
  if (!r?.ok) return {};
  const pacote = (await r.json()) as Pacote;
  await guardarPacote(pacote);
  return { pacote };
}

async function enviar(e: Envio): Promise<Resposta> {
  const r = await requisitar(e.url, {
    method: 'POST',
    headers: { 'content-type': e.arquivo ? e.arquivo.type : 'application/json', 'x-operacao': e.id },
    body: e.arquivo ?? JSON.stringify(e.corpo ?? {}),
  });
  if (!r) return { tipo: 'sem-conexao' };
  const corpo = r.ok ? null : await r.json().catch(() => null);
  return classificar(r.status, corpo?.erro);
}

let emAndamento: Promise<unknown> | null = null;
async function esvaziar(usuarioId: string) {
  // Confirma de quem é a sessão: a fila de uma pessoa não sai pela conta de outra.
  const eu = await requisitar('/eu');
  if (!eu) return { enviadas: 0, parou: 'sem-conexao' as const };
  if (!eu.ok || (await eu.json()).id !== usuarioId) return { enviadas: 0, parou: 'sem-sessao' as const };
  return processarFila(await lerFila(usuarioId), enviar, {
    remover: async (id) => void (await removerEnvio(id)),
    atualizar: async (e) => void (await guardarEnvio(e)),
  });
}

/** Uma sincronização por vez, mesmo com vários gatilhos ou abas. */
export function sincronizar(usuarioId: string) {
  const rodar = () => esvaziar(usuarioId);
  emAndamento ??= (navigator.locks ? navigator.locks.request('cafe-sincronizar', rodar) : rodar()).finally(() => (emAndamento = null));
  return emAndamento as ReturnType<typeof esvaziar>;
}

/** Reduz a foto antes de guardar: ocupa menos espaço e envia mais rápido no sinal fraco. */
export async function comprimirFoto(arquivo: File): Promise<Blob> {
  const imagem = await createImageBitmap(arquivo);
  const escala = Math.min(1, 1600 / Math.max(imagem.width, imagem.height));
  const tela = document.createElement('canvas');
  tela.width = Math.round(imagem.width * escala);
  tela.height = Math.round(imagem.height * escala);
  tela.getContext('2d')!.drawImage(imagem, 0, 0, tela.width, tela.height);
  return new Promise((resolver, rejeitar) =>
    tela.toBlob((b) => (b ? resolver(b) : rejeitar(new Error('Não foi possível ler a foto.'))), 'image/jpeg', 0.8),
  );
}
