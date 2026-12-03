'use client';
import type { Acao } from '@cafe/shared';
import { createContext, useContext } from 'react';
import type { Propriedade } from '@/lib/tipos';

interface Contexto {
  propriedade: Propriedade;
  recarregar: () => Promise<void>;
  permitido: (acao: Acao) => boolean;
  /** Safra escolhida, mantida ao trocar de aba. */
  safraId: string;
  escolherSafra: (id: string) => void;
}
export const ContextoPropriedade = createContext<Contexto | null>(null);
export const usePropriedade = () => useContext(ContextoPropriedade)!;
