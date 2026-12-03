'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Formulario } from '@/components/Formulario';
import { api } from '@/lib/api';
import { destinoSeguro } from '@/lib/destino';

function Cadastro() {
  const rota = useRouter();
  const voltar = useSearchParams().get('voltar');
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Criar conta</h1>
      <Formulario
        rotulo="Criar conta"
        campos={[
          { nome: 'nome', rotulo: 'Seu nome', obrigatorio: true, autoComplete: 'name' },
          { nome: 'email', rotulo: 'E-mail', tipo: 'email', obrigatorio: true, autoComplete: 'email' },
          { nome: 'senha', rotulo: 'Senha', tipo: 'senha', obrigatorio: true, autoComplete: 'new-password', ajuda: 'Pelo menos 8 caracteres' },
        ]}
        enviar={async (dados) => {
          await api('/auth/cadastro', 'POST', dados);
          rota.replace(destinoSeguro(voltar));
        }}
      />
      <Link className="text-sm text-mata underline" href={voltar ? `/entrar?voltar=${encodeURIComponent(voltar)}` : '/entrar'}>Já tenho conta</Link>
    </div>
  );
}

export default function Pagina() {
  return <Suspense><Cadastro /></Suspense>;
}
