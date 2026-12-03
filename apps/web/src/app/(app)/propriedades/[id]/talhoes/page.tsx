'use client';
import { formatarNumero } from '@cafe/shared';
import Link from 'next/link';
import { useState } from 'react';
import { camposTalhao } from '@/components/campos';
import { Formulario } from '@/components/Formulario';
import { usePropriedade } from '@/components/propriedade';
import { Botao, Carregando, Cartao, Tabela, Vazio } from '@/components/ui';
import { api } from '@/lib/api';
import type { Talhao } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';

export default function Talhoes() {
  const { propriedade, recarregar: recarregarPropriedade, permitido } = usePropriedade();
  const [arquivados, setArquivados] = useState(false);
  const [criando, setCriando] = useState(false);
  const url = `/propriedades/${propriedade.id}/talhoes`;
  const { dados, erro, recarregar } = useDados<Talhao[]>(arquivados ? `${url}?arquivados=1` : url);

  return (
    <>
      {criando && (
        <Cartao titulo="Novo talhão">
          <Formulario
            campos={camposTalhao}
            cancelar={() => setCriando(false)}
            enviar={async (campos) => {
              await api(url, 'POST', campos);
              setCriando(false);
              await Promise.all([recarregar(), recarregarPropriedade()]);
            }}
          />
        </Cartao>
      )}
      <Cartao
        titulo={arquivados ? 'Talhões arquivados' : 'Talhões'}
        acoes={
          <>
            <Botao tipo="secundario" onClick={() => setArquivados(!arquivados)}>
              {arquivados ? 'Ver ativos' : 'Ver arquivados'}
            </Botao>
            {permitido('editar_lavoura') && !criando && <Botao onClick={() => setCriando(true)}>Novo talhão</Botao>}
          </>
        }
      >
        {!dados ? <Carregando erro={erro} tentar={recarregar} /> : dados.length === 0 ? (
          <Vazio>{arquivados ? 'Nenhum talhão arquivado.' : 'Nenhum talhão cadastrado.'}</Vazio>
        ) : (
          <Tabela colunas={['Código', 'Nome', 'Variedade', 'Área (ha)', 'Pés']}>
            {dados.map((t) => (
              <tr key={t.id}>
                <td>{t.codigo}</td>
                <td><Link className="font-medium text-mata underline" href={`/propriedades/${propriedade.id}/talhoes/${t.id}`}>{t.nome}</Link></td>
                <td>{t.variedade}</td>
                <td>{formatarNumero(t.area, 4)}</td>
                <td>{formatarNumero(t.pes)}</td>
              </tr>
            ))}
          </Tabela>
        )}
      </Cartao>
    </>
  );
}
