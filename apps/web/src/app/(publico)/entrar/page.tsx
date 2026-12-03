'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Formulario } from '@/components/Formulario';
import { api } from '@/lib/api';
import { destinoSeguro } from '@/lib/destino';

function Entrar() {
  const rota = useRouter();
  const voltar = useSearchParams().get('voltar');
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Entrar</h1>
      <Formulario
        rotulo="Entrar"
        campos={[
          { nome: 'email', rotulo: 'E-mail', tipo: 'email', obrigatorio: true, autoComplete: 'email' },
          { nome: 'senha', rotulo: 'Senha', tipo: 'senha', obrigatorio: true, autoComplete: 'current-password' },
        ]}
        enviar={async (dados) => {
          await api('/auth/login', 'POST', dados);
          rota.replace(destinoSeguro(voltar));
        }}
      />
      <p className="flex flex-wrap justify-between gap-2 text-sm">
        <Link className="text-mata underline" href={voltar ? `/cadastro?voltar=${encodeURIComponent(voltar)}` : '/cadastro'}>Criar conta</Link>
        <Link className="text-mata underline" href="/esqueci-senha">Esqueci a senha</Link>
      </p>
    </div>
  );
}

export default function Pagina() {
  return <Suspense><Entrar /></Suspense>;
}
