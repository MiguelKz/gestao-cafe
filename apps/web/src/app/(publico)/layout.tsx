import type { ReactNode } from 'react';

export default function Publico({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-4">
      <p className="text-center text-2xl font-bold text-mata">Gestão do Café</p>
      <div className="rounded-xl border border-linha bg-white p-5 shadow-sm [&_form>div:first-child]:!grid-cols-1">
        {children}
      </div>
    </main>
  );
}
