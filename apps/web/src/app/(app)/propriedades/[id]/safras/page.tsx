'use client';
import { formatarData, formatarNumero } from '@cafe/shared';
import Link from 'next/link';
import { useState } from 'react';
import { camposSafra } from '@/components/campos';
import { Formulario } from '@/components/Formulario';
import { usePropriedade } from '@/components/propriedade';
import { Botao, Carregando, Cartao, Tabela, Vazio } from '@/components/ui';
import { api } from '@/lib/api';
import { NOMES, type Safra } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';

export default function Safras() {
  const { propriedade, permitido } = usePropriedade();
  const url = `/propriedades/${propriedade.id}/safras`;
  const { dados, erro, recarregar } = useDados<Safra[]>(url);
  const [criando, setCriando] = useState(false);

  return (
    <>
      {criando && (
        <Cartao titulo="Nova safra">
          <Formulario
            campos={camposSafra}
            cancelar={() => setCriando(false)}
            enviar={async (campos) => {
              await api(url, 'POST', campos);
              setCriando(false);
              await recarregar();
            }}
          />
        </Cartao>
      )}
      <Cartao titulo="Safras" acoes={permitido('editar_lavoura') && !criando && <Botao onClick={() => setCriando(true)}>Nova safra</Botao>}>
        {!dados ? <Carregando erro={erro} tentar={recarregar} /> : dados.length === 0 ? <Vazio>Nenhuma safra cadastrada.</Vazio> : (
          <Tabela colunas={['Safra', 'Situação', 'Período', 'Área produtiva (ha)', 'Estimativa (sacas)', 'Sacas/ha']}>
            {dados.map((s) => (
              <tr key={s.id}>
                <td><Link className="font-medium text-mata underline" href={`/propriedades/${propriedade.id}/safras/${s.id}`}>{s.nome}</Link></td>
                <td>{NOMES.status[s.status]}</td>
                <td className="whitespace-nowrap">{formatarData(s.inicio)} a {formatarData(s.fim)}</td>
                <td>{formatarNumero(s.resumo.areaProdutiva)}</td>
                <td>{formatarNumero(s.resumo.estimativaSacas)}{s.resumo.talhoesSemEstimativa > 0 && ' (parcial)'}</td>
                <td>{formatarNumero(s.resumo.sacasPorHectare)}</td>
              </tr>
            ))}
          </Tabela>
        )}
      </Cartao>
    </>
  );
}
