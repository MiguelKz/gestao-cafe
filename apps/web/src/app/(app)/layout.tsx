'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { Botao, Carregando } from '@/components/ui';
import { api } from '@/lib/api';
import { limparPacote } from '@/lib/campo';
import type { Usuario } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';

// O menu cresce a cada fase; só entra o que já funciona.
const MENU = [
  { href: '/propriedades', rotulo: 'Propriedades' },
  { href: '/perfil', rotulo: 'Minha conta' },
];

export default function Aplicacao({ children }: { children: ReactNode }) {
  const caminho = usePathname();
  const rota = useRouter();
  const { dados: usuario, erro, recarregar } = useDados<Usuario>('/eu');
  if (!usuario) return <div className="p-4"><Carregando erro={erro} tentar={recarregar} /></div>;

  return (
    <div className="min-h-screen md:flex">
      <nav className="bg-mata-escura p-3 text-white md:min-h-screen md:w-56 md:shrink-0 md:p-4">
        <p className="mb-2 text-lg font-bold md:mb-6">Gestão do Café</p>
        <ul className="flex gap-1 md:flex-col">
          {MENU.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={caminho.startsWith(item.href) ? 'page' : undefined}
                className="block rounded-lg px-3 py-2 hover:bg-mata aria-[current=page]:bg-folha"
              >
                {item.rotulo}
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex items-center justify-between gap-2 md:mt-8 md:block">
          <p className="truncate text-sm text-green-100">{usuario.nome}</p>
          <Botao
            tipo="secundario"
            className="md:mt-2"
            onClick={async () => {
              await api('/auth/sair', 'POST');
              await limparPacote().catch(() => {});
              rota.replace('/entrar');
            }}
          >
            Sair
          </Botao>
        </div>
      </nav>
      <div className="min-w-0 flex-1">
        {usuario.demonstracao && (
          <p className="bg-amber-300 px-4 py-2 text-center font-bold text-amber-950">
            DEMONSTRAÇÃO — todos os dados são fictícios
          </p>
        )}
        <main className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
