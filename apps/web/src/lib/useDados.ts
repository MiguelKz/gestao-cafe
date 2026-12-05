'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

export function useDados<T>(url: string) {
  const [estado, setEstado] = useState<{ url: string; dados?: T; erro?: string }>({ url });

  const recarregar = useCallback(async () => {
    try {
      const dados = await api<T>(url);
      setEstado({ url, dados });
    } catch (erro) {
      setEstado((e) => ({ url, dados: e.url === url ? e.dados : undefined, erro: (erro as Error).message }));
    }
  }, [url]);

  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  // Nunca mostra dados de uma URL anterior enquanto a nova carrega.
  const atual = estado.url === url ? estado : { url, dados: undefined, erro: undefined };
  return { dados: atual.dados, erro: atual.erro, recarregar };
}
