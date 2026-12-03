'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Aviso, Botao, Carregando } from '@/components/ui';
import { api } from '@/lib/api';
import type { Usuario } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';

function Convite() {
  const token = useSearchParams().get('token') ?? '';
  const rota = useRouter();
  // Sem sessão, o cliente da API leva ao login e volta para este link.
  const { dados: usuario, erro, recarregar } = useDados<Usuario>('/eu');
  const [falha, setFalha] = useState('');
  if (!usuario) return <Carregando erro={erro} tentar={recarregar} />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Convite para a equipe</h1>
      <p>Você está na conta <strong>{usuario.email}</strong>.</p>
      {falha && <Aviso>{falha}</Aviso>}
      <div className="flex flex-wrap gap-2">
        <Botao
          onClick={async () => {
            setFalha('');
            try {
              const { propriedadeId } = await api<{ propriedadeId: string }>('/convites/aceitar', 'POST', { token });
              rota.replace(`/propriedades/${propriedadeId}`);
            } catch (e) {
              setFalha((e as Error).message);
            }
          }}
        >
          Aceitar convite
        </Botao>
        <Botao
          tipo="secundario"
          onClick={async () => {
            await api('/auth/sair', 'POST');
            rota.replace(`/entrar?voltar=${encodeURIComponent(`/convite?token=${token}`)}`);
          }}
        >
          Usar outra conta
        </Botao>
      </div>
    </div>
  );
}

export default function Pagina() {
  return <Suspense><Convite /></Suspense>;
}
