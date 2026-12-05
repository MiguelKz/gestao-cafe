'use client';
import { useEffect, useRef, useState } from 'react';
import { inscricaoAtual } from './push';
import { useDados } from './useDados';

export interface Conversa {
  propriedadeId: string;
  propriedade: string;
  integranteId: string;
  nome: string;
  detalhe: string;
  ultima: { id: string; texto: string; criadaEm: string; minha: boolean } | null;
  naoLidas: number;
}

/** Recarrega de tempos em tempos enquanto a tela está visível, e ao voltar para ela. */
export function useAtualizacao(recarregar: () => unknown, segundos: number) {
  useEffect(() => {
    const atualizar = () => document.visibilityState === 'visible' && void recarregar();
    const intervalo = setInterval(atualizar, segundos * 1000);
    document.addEventListener('visibilitychange', atualizar);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', atualizar);
    };
  }, [recarregar, segundos]);
}

/** Aviso do próprio aparelho para quem não tem as notificações push ligadas. */
async function avisarAparelho(titulo: string, corpo: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    // Com o push ligado, o service worker já avisa.
    if (await inscricaoAtual()) return;
    const registro = await navigator.serviceWorker?.getRegistration();
    // No celular, o navegador só aceita avisos emitidos pelo service worker.
    if (registro) await registro.showNotification(titulo, { body: corpo, icon: '/icone-192.png', tag: 'mensagens' });
    else new Notification(titulo, { body: corpo, icon: '/icone-192.png', tag: 'mensagens' });
  } catch {
    /* O contador na tela continua valendo. */
  }
}

/** Conversas com o total de mensagens novas, avisando o aparelho quando chega mais uma. */
export function useConversas(segundos: number) {
  const consulta = useDados<Conversa[]>('/mensagens/conversas');
  const [avisada, setAvisada] = useState<string>();
  const primeira = useRef(true);
  const novas = consulta.dados?.reduce((s, c) => s + c.naoLidas, 0) ?? 0;
  useAtualizacao(consulta.recarregar, segundos);

  useEffect(() => {
    if (!consulta.dados) return;
    const recente = consulta.dados
      .filter((c) => c.naoLidas > 0 && c.ultima)
      .sort((a, b) => b.ultima!.criadaEm.localeCompare(a.ultima!.criadaEm))[0];
    // O que já estava pendente ao abrir o sistema não dispara aviso de novo.
    if (!primeira.current && recente && recente.ultima!.id !== avisada) {
      void avisarAparelho(`Mensagem de ${recente.nome}`, recente.ultima!.texto.slice(0, 120));
    }
    primeira.current = false;
    if (recente) setAvisada(recente.ultima!.id);
  }, [consulta.dados, avisada]);

  return { ...consulta, novas };
}
