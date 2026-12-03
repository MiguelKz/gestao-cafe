'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Formulario } from '@/components/Formulario';
import { Aviso } from '@/components/ui';
import { api } from '@/lib/api';

function Redefinir() {
  const token = useSearchParams().get('token') ?? '';
  const [feito, setFeito] = useState(false);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Nova senha</h1>
      {feito ? <Aviso tom="ok">Senha alterada. Entre com a nova senha.</Aviso> : !token ? (
        <Aviso>Link incompleto. Abra o link recebido por e-mail.</Aviso>
      ) : (
        <Formulario
          campos={[{ nome: 'senha', rotulo: 'Nova senha', tipo: 'senha', obrigatorio: true, autoComplete: 'new-password', ajuda: 'Pelo menos 8 caracteres' }]}
          enviar={async (dados) => {
            await api('/auth/redefinir-senha', 'POST', { ...dados, token });
            setFeito(true);
          }}
        />
      )}
      <Link className="text-sm text-mata underline" href="/entrar">Ir para a entrada</Link>
    </div>
  );
}

export default function Pagina() {
  return <Suspense><Redefinir /></Suspense>;
}
