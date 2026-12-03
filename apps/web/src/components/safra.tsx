'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Safra, SafraDetalhe } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';
import { usePropriedade } from './propriedade';
import { Carregando, Vazio } from './ui';

/** Escolhe a safra (por padrão a aberta mais recente) e entrega o detalhe dela à página. */
export function ComSafra({ children }: { children: (safra: SafraDetalhe, recarregar: () => Promise<void>) => ReactNode }) {
  const { propriedade, safraId, escolherSafra } = usePropriedade();
  const lista = useDados<Safra[]>(`/propriedades/${propriedade.id}/safras`);
  if (!lista.dados) return <Carregando erro={lista.erro} tentar={lista.recarregar} />;
  const atual = lista.dados.find((s) => s.id === safraId) ?? lista.dados.find((s) => s.status === 'ABERTA') ?? lista.dados[0];
  if (!atual) {
    return (
      <Vazio>
        Cadastre uma safra primeiro, na aba <Link className="underline" href={`/propriedades/${propriedade.id}/safras`}>Safras</Link>.
      </Vazio>
    );
  }
  return (
    <>
      <label className="flex flex-wrap items-center gap-2 font-medium">
        Safra
        <select className="min-h-11 rounded-lg border border-linha bg-white px-3" value={atual.id} onChange={(e) => escolherSafra(e.target.value)}>
          {lista.dados.map((s) => (
            <option key={s.id} value={s.id}>{s.nome}{s.status === 'ENCERRADA' ? ' (encerrada)' : ''}</option>
          ))}
        </select>
      </label>
      <Detalhe key={atual.id} id={atual.id}>{children}</Detalhe>
    </>
  );
}

function Detalhe({ id, children }: { id: string; children: (safra: SafraDetalhe, recarregar: () => Promise<void>) => ReactNode }) {
  const { dados, erro, recarregar } = useDados<SafraDetalhe>(`/safras/${id}`);
  if (!dados) return <Carregando erro={erro} tentar={recarregar} />;
  return <>{children(dados, recarregar)}</>;
}
