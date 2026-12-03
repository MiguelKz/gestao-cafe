'use client';
import { formatarNumero } from '@cafe/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { camposPropriedade } from '@/components/campos';
import { Formulario } from '@/components/Formulario';
import { Botao, Carregando, Cartao, Vazio } from '@/components/ui';
import { api } from '@/lib/api';
import { NOMES, type Propriedade } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';

export default function Propriedades() {
  const rota = useRouter();
  const [arquivadas, setArquivadas] = useState(false);
  const [criando, setCriando] = useState(false);
  const { dados, erro, recarregar } = useDados<Propriedade[]>(`/propriedades${arquivadas ? '?arquivadas=1' : ''}`);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-mata">{arquivadas ? 'Propriedades arquivadas' : 'Propriedades'}</h1>
        <div className="flex flex-wrap gap-2">
          <Botao tipo="secundario" onClick={() => setArquivadas(!arquivadas)}>
            {arquivadas ? 'Ver ativas' : 'Ver arquivadas'}
          </Botao>
          {!criando && <Botao onClick={() => setCriando(true)}>Nova propriedade</Botao>}
        </div>
      </div>

      {criando && (
        <Cartao titulo="Nova propriedade">
          <Formulario
            campos={camposPropriedade}
            cancelar={() => setCriando(false)}
            enviar={async (campos) => {
              const nova = await api<Propriedade>('/propriedades', 'POST', campos);
              rota.push(`/propriedades/${nova.id}`);
            }}
          />
        </Cartao>
      )}

      {!dados ? <Carregando erro={erro} tentar={recarregar} /> : dados.length === 0 ? (
        <Vazio>
          {arquivadas ? 'Nenhuma propriedade arquivada.' : 'Você ainda não tem propriedades. Toque em “Nova propriedade” para começar.'}
        </Vazio>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {dados.map((p) => (
            <li key={p.id}>
              <Link href={`/propriedades/${p.id}`} className="block rounded-xl border border-linha bg-white p-4 shadow-sm hover:border-folha">
                <p className="text-lg font-semibold text-mata">{p.nome}</p>
                <p className="text-sm text-gray-600">{p.municipio} – {p.uf}</p>
                <p className="mt-2 text-sm">
                  {p.areaCafe && `${formatarNumero(p.areaCafe)} ha de café · `}{NOMES.perfil[p.perfil]}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
