'use client';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

const estilos = {
  principal: 'bg-mata text-white shadow-sm hover:bg-mata-escura',
  secundario: 'border border-linha bg-white text-mata hover:border-folha hover:bg-broto',
  perigo: 'border border-red-200 bg-white text-cereja hover:bg-red-50',
};

export function Botao({
  tipo = 'principal',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tipo?: keyof typeof estilos }) {
  return (
    <button
      type="button"
      {...props}
      className={`min-h-11 rounded-xl px-4 font-semibold transition-colors disabled:opacity-60 ${estilos[tipo]} ${className}`}
    />
  );
}

export function Cartao({ titulo, acoes, children }: { titulo?: string; acoes?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-linha bg-white p-4 shadow-sm shadow-torra/5 sm:p-6">
      {(titulo || acoes) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {titulo && <h2 className="text-xl font-bold text-mata">{titulo}</h2>}
          {acoes && <div className="flex flex-wrap gap-2">{acoes}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Indicador({ rotulo, valor, ajuda }: { rotulo: string; valor: ReactNode; ajuda?: string }) {
  return (
    <div className="rounded-2xl border border-linha bg-white p-4 shadow-sm shadow-torra/5">
      <p className="text-sm font-medium text-gray-600">{rotulo}</p>
      <p className="mt-1 text-2xl font-bold text-mata">{valor}</p>
      {ajuda && <p className="mt-1 text-xs text-gray-500">{ajuda}</p>}
    </div>
  );
}

export function Aviso({ tom = 'erro', children }: { tom?: 'erro' | 'ok' | 'info'; children: ReactNode }) {
  const cores = {
    erro: 'border-red-300 bg-red-50 text-red-900',
    ok: 'border-green-300 bg-green-50 text-green-900',
    info: 'border-amber-300 bg-amber-50 text-amber-900',
  };
  return (
    <p role={tom === 'erro' ? 'alert' : 'status'} className={`rounded-lg border p-3 ${cores[tom]}`}>
      {children}
    </p>
  );
}

/** Estados de carregamento e erro de uma consulta. */
export function Carregando({ erro, tentar }: { erro?: string; tentar?: () => void }) {
  if (!erro) return <p role="status" className="p-4 text-gray-600">Carregando…</p>;
  return (
    <div className="space-y-3">
      <Aviso>{erro}</Aviso>
      {tentar && <Botao tipo="secundario" onClick={tentar}>Tentar de novo</Botao>}
    </div>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl border-2 border-dashed border-linha bg-areia/60 p-8 text-center text-gray-600">{children}</p>;
}

export function Tabela({ colunas, children }: { colunas: string[]; children: ReactNode }) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b-2 border-linha text-xs uppercase tracking-wide text-terra">
            {colunas.map((c) => <th key={c} className="whitespace-nowrap px-2 py-2 font-medium">{c}</th>)}
          </tr>
        </thead>
        <tbody className="[&_td]:px-2 [&_td]:py-3 [&_tr]:border-b [&_tr]:border-linha [&_tr:hover]:bg-areia/70">{children}</tbody>
      </table>
    </div>
  );
}
