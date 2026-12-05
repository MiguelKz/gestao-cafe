'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { EntrarComGoogle } from '@/components/EntrarComGoogle';
import { Formulario } from '@/components/Formulario';
import { Aviso } from '@/components/ui';
import { api } from '@/lib/api';
import { destinoSeguro } from '@/lib/destino';

const ERROS: Record<string, string> = {
  google: 'Não foi possível entrar com o Google. Tente de novo ou use e-mail e senha.',
  'google-email': 'Já existe uma conta com esse e-mail. Entre com a senha, ou use "Esqueci a senha".',
};

function Entrar() {
  const rota = useRouter();
  const parametros = useSearchParams();
  const voltar = parametros.get('voltar');
  const erro = ERROS[parametros.get('erro') ?? ''];
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Entrar</h1>
      {erro && <Aviso>{erro}</Aviso>}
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
      <EntrarComGoogle voltar={voltar} />
      <p className="flex flex-wrap justify-between gap-2 text-sm">
        <Link className="text-cafe underline" href={voltar ? `/cadastro?voltar=${encodeURIComponent(voltar)}` : '/cadastro'}>Criar conta</Link>
        <Link className="text-cafe underline" href="/esqueci-senha">Esqueci a senha</Link>
      </p>
    </div>
  );
}

export default function Pagina() {
  return <Suspense><Entrar /></Suspense>;
}
