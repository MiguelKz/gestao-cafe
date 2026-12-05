import type { ReactNode } from 'react';
import { Marca } from '@/components/Marca';

export default function Publico({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="bg-torra text-crema">
        <div className="mx-auto max-w-sm px-4 py-6">
          <Marca />
          <p className="mt-1 text-sm text-crema/80">Custos, serviços e produção da lavoura de café.</p>
        </div>
        <div className="faixa-maturacao" aria-hidden="true" />
      </header>
      <main className="mx-auto w-full max-w-sm px-4 py-8">
        <div className="rounded border border-linha border-t-[3px] border-t-cafe bg-white p-5 [&_form>div:first-child]:!grid-cols-1 [&_form_button[type=submit]]:w-full">
          {children}
        </div>
      </main>
    </>
  );
}
