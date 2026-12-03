'use client';
import type { Acao } from '@cafe/shared';
import { createContext, useContext } from 'react';
import type { Propriedade } from '@/lib/tipos';

interface Contexto {
  propriedade: Propriedade;
  recarregar: () => Promise<void>;
  permitido: (acao: Acao) => boolean;
}
export const ContextoPropriedade = createContext<Contexto | null>(null);
export const usePropriedade = () => useContext(ContextoPropriedade)!;
