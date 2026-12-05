'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { Anexo } from '@/lib/tipos';
import { Aviso } from './ui';

export function Anexos({ url, anexos, podeEnviar, podeExcluir, aoMudar }: {
  url: string; anexos: Anexo[]; podeEnviar: boolean; podeExcluir: boolean; aoMudar: () => Promise<void>;
}) {
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function executar(acao: () => Promise<unknown>) {
    setErro('');
    try {
      await acao();
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  return (
    <div className="space-y-1 text-sm">
      {anexos.map((a) => (
        <div key={a.id} className="flex items-center gap-2">
          <button
            type="button"
            className="max-w-48 truncate text-cafe underline"
            // Renova a sessão, se preciso, antes de baixar.
            onClick={() => executar(async () => { await api('/eu'); location.assign(`/api/anexos/${a.id}`); })}
          >
            {a.nome}
          </button>
          {podeExcluir && (
            <button type="button" aria-label={`Excluir ${a.nome}`} className="text-red-800"
              onClick={() => confirm(`Excluir o anexo ${a.nome}?`) && executar(async () => { await api(`/anexos/${a.id}`, 'DELETE'); await aoMudar(); })}>
              ✕
            </button>
          )}
        </div>
      ))}
      {podeEnviar && (
        <label className="inline-block cursor-pointer text-cafe underline focus-within:outline">
          {enviando ? 'Enviando…' : 'Anexar nota'}
          <input
            type="file"
            className="sr-only"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            disabled={enviando}
            onChange={(e) => {
              const arquivo = e.target.files?.[0];
              e.target.value = '';
              if (!arquivo) return;
              setEnviando(true);
              void executar(async () => {
                await api(`${url}?nome=${encodeURIComponent(arquivo.name)}`, 'POST', arquivo);
                await aoMudar();
              }).finally(() => setEnviando(false));
            }}
          />
        </label>
      )}
      {erro && <Aviso>{erro}</Aviso>}
    </div>
  );
}
