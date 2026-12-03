'use client';
import { FORMAS_VENDA, formatarData, formatarNumero } from '@cafe/shared';
import { useState } from 'react';
import { Anexos } from '@/components/Anexos';
import { camposVenda } from '@/components/campos';
import { Formulario } from '@/components/Formulario';
import { usePropriedade } from '@/components/propriedade';
import { ComSafra } from '@/components/safra';
import { Aviso, Botao, Carregando, Cartao, Tabela, Vazio } from '@/components/ui';
import { api } from '@/lib/api';
import { hoje, reais } from '@/lib/formatos';
import type { SafraDetalhe, Venda } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';

export default function Pagina() {
  return <ComSafra>{(safra) => <Vendas safra={safra} />}</ComSafra>;
}

function Vendas({ safra }: { safra: SafraDetalhe }) {
  const { permitido } = usePropriedade();
  const url = `/safras/${safra.id}/vendas`;
  const { dados, erro, recarregar } = useDados<Venda[]>(url);
  const [editando, setEditando] = useState<Venda | 'nova' | null>(null);
  const [falha, setFalha] = useState('');
  const pode = permitido('editar_financeiro');
  const aberta = safra.status !== 'ENCERRADA';

  async function executar(acao: () => Promise<unknown>) {
    setFalha('');
    try {
      await acao();
      await recarregar();
    } catch (e) {
      setFalha((e as Error).message);
    }
  }

  return (
    <>
      {!aberta && <Aviso tom="info">Safra encerrada: novas vendas são aceitas, mas as já lançadas não mudam.</Aviso>}
      {falha && <Aviso>{falha}</Aviso>}
      {editando && (
        <Cartao titulo={editando === 'nova' ? 'Nova venda' : 'Editar venda'}>
          <Formulario
            key={editando === 'nova' ? 'nova' : editando.id}
            campos={camposVenda}
            inicial={editando === 'nova' ? { data: hoje() } : { ...editando }}
            cancelar={() => setEditando(null)}
            enviar={async (campos) => {
              if (editando === 'nova') await api(url, 'POST', campos);
              else await api(`/vendas/${editando.id}`, 'PUT', campos);
              setEditando(null);
              await recarregar();
            }}
          />
        </Cartao>
      )}
      <Cartao titulo="Vendas da safra" acoes={pode && !editando && <Botao onClick={() => setEditando('nova')}>Nova venda</Botao>}>
        {!dados ? <Carregando erro={erro} tentar={recarregar} /> : dados.length === 0 ? <Vazio>Nenhuma venda lançada.</Vazio> : (
          <Tabela colunas={['Data', 'Comprador', 'Sacas', 'Preço/saca', 'Descontos e impostos', 'Recebimento', 'Anexos', '']}>
            {dados.map((v) => (
              <tr key={v.id} className="align-top">
                <td>{formatarData(v.data)}</td>
                <td>{v.comprador}<span className="block text-xs text-gray-500">{FORMAS_VENDA[v.forma]}{v.tipoCafe && ` · ${v.tipoCafe}`}</span></td>
                <td>{formatarNumero(v.sacas)}</td>
                <td className="whitespace-nowrap">{reais(v.precoSaca)}</td>
                <td className="whitespace-nowrap text-sm">{reais(v.descontos)} + {reais(v.impostos)}</td>
                <td className="text-sm">
                  {v.forma === 'TROCA' ? '—' : v.recebidoEm ? `Recebido em ${formatarData(v.recebidoEm)}` : (
                    <>
                      {v.recebimentoPrevisto ? `Previsto ${formatarData(v.recebimentoPrevisto)}` : 'A receber'}
                      {pode && (
                        <button type="button" className="block text-mata underline"
                          onClick={() => confirm('Registrar o recebimento com a data de hoje?') && executar(() => api(`/vendas/${v.id}/receber`, 'POST', { data: hoje() }))}>
                          Receber hoje
                        </button>
                      )}
                    </>
                  )}
                </td>
                <td><Anexos url={`/vendas/${v.id}/anexos`} anexos={v.anexos} podeEnviar={pode} podeExcluir={pode && aberta} aoMudar={recarregar} /></td>
                <td>
                  {pode && aberta && (
                    <div className="flex gap-2">
                      <Botao tipo="secundario" onClick={() => setEditando(v)}>Editar</Botao>
                      <Botao tipo="perigo" onClick={() => confirm('Cancelar esta venda?') && executar(() => api(`/vendas/${v.id}`, 'DELETE'))}>Cancelar</Botao>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </Tabela>
        )}
      </Cartao>
    </>
  );
}
