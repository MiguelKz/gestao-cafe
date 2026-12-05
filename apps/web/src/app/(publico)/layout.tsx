import type { ReactNode } from 'react';
import { Marca } from '@/components/Marca';

export default function Publico({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-sm px-4 py-10 sm:py-20">
      <Marca />
      <p className="text-sm text-gray-600">Custos, serviços e produção da lavoura de café.</p>
      <div className="mt-6 rounded border border-linha bg-white p-5 [&_form>div:first-child]:!grid-cols-1 [&_form_button[type=submit]]:w-full">
        {children}
      </div>
    </main>
  );
}
