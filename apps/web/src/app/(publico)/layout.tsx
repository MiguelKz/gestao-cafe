import { Calculator, Map, Smartphone } from 'lucide-react';
import type { ReactNode } from 'react';
import { Marca, Paisagem } from '@/components/Marca';

const DESTAQUES = [
  { icone: Calculator, texto: 'Saiba quanto custa produzir cada saca' },
  { icone: Map, texto: 'Veja os talhões e os serviços no mapa' },
  { icone: Smartphone, texto: 'A equipe registra no campo, mesmo sem internet' },
];

export default function Publico({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[1.15fr_1fr]">
      <aside className="relative hidden overflow-hidden lg:block">
        <Paisagem className="absolute inset-0 size-full" />
        <div className="relative p-12 text-torra">
          <Marca />
          <p className="mt-10 max-w-md font-titulo text-4xl font-bold leading-tight">
            Do talhão à saca vendida, as contas da sua lavoura em um só lugar.
          </p>
          <ul className="mt-6 space-y-3">
            {DESTAQUES.map(({ icone: Icone, texto }) => (
              <li key={texto} className="flex items-center gap-3 text-lg">
                <span className="rounded-full bg-white/70 p-2"><Icone className="size-5" aria-hidden="true" /></span>
                {texto}
              </li>
            ))}
          </ul>
        </div>
      </aside>
      <main className="flex min-h-screen flex-col lg:justify-center">
        <div className="relative h-36 overflow-hidden lg:hidden">
          <Paisagem className="absolute inset-0 size-full" />
          <div className="relative p-4 text-torra"><Marca /></div>
        </div>
        <div className="mx-auto w-full max-w-md p-4">
          <div className="rounded-2xl border border-linha bg-white p-6 shadow-lg shadow-torra/10 [&_form>div:first-child]:!grid-cols-1 [&_form_button[type=submit]]:w-full">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
