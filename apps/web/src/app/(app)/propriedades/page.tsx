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
        <div>
          <h1 className="text-2xl font-bold">{arquivadas ? 'Propriedades arquivadas' : 'Propriedades'}</h1>
        </div>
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
        <ul className="divide-y divide-linha rounded border border-linha border-t-[3px] border-t-cafe bg-white">
          {dados.map((p) => (
            <li key={p.id}>
              <Link href={`/propriedades/${p.id}`} className="flex flex-wrap items-baseline gap-x-6 gap-y-1 px-4 py-3 hover:bg-crema">
                <span className="min-w-52 flex-1 font-titulo text-xl font-bold text-cafe underline">{p.nome}</span>
                <span className="text-sm">{p.municipio} – {p.uf}</span>
                <span className="text-sm text-gray-600">{p.areaCafe && `${formatarNumero(p.areaCafe)} ha de café`}</span>
                <span className="text-sm text-gray-600">{NOMES.perfil[p.perfil]}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
