'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Aviso, Botao } from '@/components/ui';
import { api } from '@/lib/api';

function Confirmar() {
  const token = useSearchParams().get('token') ?? '';
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string }>();
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Confirmar e-mail</h1>
      {resultado && <Aviso tom={resultado.ok ? 'ok' : 'erro'}>{resultado.texto}</Aviso>}
      {!resultado?.ok && (
        // Exige um toque: programas de e-mail que abrem links sozinhos não confirmam a conta.
        <Botao onClick={async () => {
          try {
            await api('/auth/confirmar-email', 'POST', { token });
            setResultado({ ok: true, texto: 'E-mail confirmado.' });
          } catch (e) {
            setResultado({ ok: false, texto: (e as Error).message });
          }
        }}>
          Confirmar meu e-mail
        </Botao>
      )}
      <Link className="block text-sm text-mata underline" href="/propriedades">Ir para o sistema</Link>
    </div>
  );
}

export default function Pagina() {
  return <Suspense><Confirmar /></Suspense>;
}
