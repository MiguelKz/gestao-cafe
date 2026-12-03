'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Formulario } from '@/components/Formulario';
import { Aviso } from '@/components/ui';
import { api } from '@/lib/api';

export default function EsqueciSenha() {
  const [mensagem, setMensagem] = useState('');
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Recuperar senha</h1>
      {mensagem ? <Aviso tom="ok">{mensagem}</Aviso> : (
        <Formulario
          rotulo="Enviar link"
          campos={[{ nome: 'email', rotulo: 'E-mail da conta', tipo: 'email', obrigatorio: true, autoComplete: 'email' }]}
          enviar={async (dados) => {
            const resposta = await api<{ mensagem: string }>('/auth/esqueci-senha', 'POST', dados);
            setMensagem(resposta.mensagem);
          }}
        />
      )}
      <Link className="text-sm text-mata underline" href="/entrar">Voltar para a entrada</Link>
    </div>
  );
}
