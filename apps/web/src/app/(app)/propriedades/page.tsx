'use client';
import { formatarNumero } from '@cafe/shared';
import { MapPin } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { camposPropriedade } from '@/components/campos';
import { Formulario } from '@/components/Formulario';
import { Paisagem } from '@/components/Marca';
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
          <h1 className="text-3xl font-bold text-mata">{arquivadas ? 'Propriedades arquivadas' : 'Propriedades'}</h1>
          <p className="text-gray-600">Escolha a fazenda para ver custos, serviços e produção.</p>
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
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {dados.map((p) => (
            <li key={p.id}>
              <Link href={`/propriedades/${p.id}`} className="block overflow-hidden rounded-2xl border border-linha bg-white shadow-sm shadow-torra/5 transition hover:-translate-y-0.5 hover:border-folha hover:shadow-lg">
                <Paisagem className="h-28 w-full" />
                <span className="block p-4">
                  <span className="block font-titulo text-xl font-bold text-mata">{p.nome}</span>
                  <span className="flex items-center gap-1 text-sm text-gray-600"><MapPin className="size-4" aria-hidden="true" />{p.municipio} – {p.uf}</span>
                  <span className="mt-3 inline-block rounded-full bg-broto px-3 py-1 text-sm font-medium text-mata">
                    {p.areaCafe && `${formatarNumero(p.areaCafe)} ha de café · `}{NOMES.perfil[p.perfil]}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
