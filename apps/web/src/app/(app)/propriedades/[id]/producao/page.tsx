'use client';
import { formatarData, formatarNumero, UNIDADES_COLHEITA } from '@cafe/shared';
import { useState } from 'react';
import { camposColheita } from '@/components/campos';
import { Formulario } from '@/components/Formulario';
import { usePropriedade } from '@/components/propriedade';
import { ComSafra } from '@/components/safra';
import { Aviso, Botao, Carregando, Cartao, Indicador, Tabela, Vazio } from '@/components/ui';
import { api } from '@/lib/api';
import { hoje } from '@/lib/formatos';
import type { Colheita, SafraDetalhe } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';

export default function Pagina() {
  return <ComSafra>{(safra, recarregar) => <Producao safra={safra} recarregarSafra={recarregar} />}</ComSafra>;
}

function Producao({ safra, recarregarSafra }: { safra: SafraDetalhe; recarregarSafra: () => Promise<void> }) {
  const { permitido } = usePropriedade();
  const url = `/safras/${safra.id}/colheitas`;
  const { dados, erro, recarregar } = useDados<Colheita[]>(url);
  const [editando, setEditando] = useState<Colheita | 'nova' | null>(null);
  const [falha, setFalha] = useState('');
  const aberta = permitido('editar_lavoura') && safra.status !== 'ENCERRADA';
  const concluida = !!safra.colheitaConcluidaEm;
  const talhoes = safra.talhoes.map((t) => [t.talhaoId, `${t.talhao.codigo} — ${t.talhao.nome}`] as [string, string]);
  const atualizar = () => Promise.all([recarregar(), recarregarSafra()]);

  async function executar(acao: () => Promise<unknown>) {
    setFalha('');
    try {
      await acao();
      await atualizar();
    } catch (e) {
      setFalha((e as Error).message);
    }
  }

  // O último lançamento sugere unidade e rendimento do próximo.
  const ultimo = dados?.[0];

  return (
    <>
      {falha && <Aviso>{falha}</Aviso>}
      {concluida && <Aviso tom="info">Colheita concluída: o custo por saca usa a produção colhida.</Aviso>}
      <div className="grid grid-cols-2 gap-3">
        <Indicador rotulo="Produção colhida" valor={formatarNumero(safra.sacasColhidas)} ajuda="Sacas de 60 kg beneficiadas" />
        <Indicador rotulo="Produção estimada" valor={formatarNumero(safra.resumo.estimativaSacas)} ajuda="Informada nos talhões da safra" />
      </div>
      {editando && (
        <Cartao titulo={editando === 'nova' ? 'Lançar colheita' : 'Editar colheita'}>
          <Formulario
            key={editando === 'nova' ? 'nova' : editando.id}
            campos={camposColheita(talhoes)}
            inicial={editando === 'nova' ? { data: hoje(), unidade: ultimo?.unidade ?? 'SACA_BENEFICIADA', rendimento: ultimo?.rendimento } : { ...editando }}
            cancelar={() => setEditando(null)}
            enviar={async (campos) => {
              if (editando === 'nova') await api(url, 'POST', campos);
              else await api(`/colheitas/${editando.id}`, 'PUT', campos);
              setEditando(null);
              await atualizar();
            }}
          />
        </Cartao>
      )}
      <Cartao
        titulo="Colheitas"
        acoes={aberta && (
          <>
            {!concluida && !editando && talhoes.length > 0 && <Botao onClick={() => setEditando('nova')}>Lançar colheita</Botao>}
            <Botao tipo="secundario" onClick={() => confirm(concluida ? 'Reabrir a colheita?' : 'Concluir a colheita? O custo por saca passa a usar a produção colhida.') && executar(() => api(`/safras/${safra.id}/colheita/${concluida ? 'reabrir' : 'concluir'}`, 'POST'))}>
              {concluida ? 'Reabrir colheita' : 'Concluir colheita'}
            </Botao>
          </>
        )}
      >
        {talhoes.length === 0 && <Aviso tom="info">Inclua talhões nesta safra para lançar a colheita.</Aviso>}
        {!dados ? <Carregando erro={erro} tentar={recarregar} /> : dados.length === 0 ? <Vazio>Nenhuma colheita lançada.</Vazio> : (
          <Tabela colunas={['Data', 'Talhão', 'Colhido', 'Rendimento', 'Sacas beneficiadas', '']}>
            {dados.map((c) => (
              <tr key={c.id}>
                <td>{formatarData(c.data)}</td>
                <td>{c.talhao.codigo} — {c.talhao.nome}</td>
                <td>{formatarNumero(c.quantidade)} <span className="text-xs text-gray-500">{UNIDADES_COLHEITA[c.unidade]}</span></td>
                <td>{c.rendimento ? formatarNumero(c.rendimento) : '—'}</td>
                <td>{formatarNumero(c.sacas)}</td>
                <td>
                  {aberta && !concluida && (
                    <div className="flex gap-2">
                      <Botao tipo="secundario" onClick={() => setEditando(c)}>Editar</Botao>
                      <Botao tipo="perigo" onClick={() => confirm('Cancelar este lançamento de colheita?') && executar(() => api(`/colheitas/${c.id}`, 'DELETE'))}>Cancelar</Botao>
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
