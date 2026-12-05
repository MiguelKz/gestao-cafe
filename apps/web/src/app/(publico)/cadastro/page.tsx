'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { EntrarComGoogle } from '@/components/EntrarComGoogle';
import { Formulario } from '@/components/Formulario';
import { api } from '@/lib/api';
import { destinoSeguro } from '@/lib/destino';

function Cadastro() {
  const rota = useRouter();
  const voltar = useSearchParams().get('voltar');
  const [enviadoPara, setEnviadoPara] = useState('');
  const entrar = voltar ? `/entrar?voltar=${encodeURIComponent(voltar)}` : '/entrar';

  if (enviadoPara) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">Confira o seu e-mail</h1>
        <p>Enviamos uma mensagem para <strong>{enviadoPara}</strong>. Siga o que está escrito nela e depois entre na sua conta.</p>
        <Link className="text-cafe underline" href={entrar}>Entrar</Link>
      </div>
    );
  }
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
          const resposta = await api<{ confirmarEmail?: boolean }>('/auth/cadastro', 'POST', dados);
          if (resposta.confirmarEmail) setEnviadoPara(String(dados.email));
          else rota.replace(destinoSeguro(voltar));
        }}
      />
      <EntrarComGoogle voltar={voltar} />
      <Link className="text-sm text-cafe underline" href={entrar}>Já tenho conta</Link>
    </div>
  );
}

export default function Pagina() {
  return <Suspense><Cadastro /></Suspense>;
}
