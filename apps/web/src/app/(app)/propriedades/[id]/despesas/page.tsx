'use client';
import { CATEGORIAS, formatarData, NATUREZAS } from '@cafe/shared';
import { useState } from 'react';
import { Anexos } from '@/components/Anexos';
import { camposDespesa } from '@/components/campos';
import { Formulario } from '@/components/Formulario';
import { usePropriedade } from '@/components/propriedade';
import { ComSafra } from '@/components/safra';
import { Aviso, Botao, Carregando, Cartao, Tabela, Vazio } from '@/components/ui';
import { api } from '@/lib/api';
import { hoje, reais } from '@/lib/formatos';
import type { Despesa, SafraDetalhe } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';

export default function Pagina() {
  return <ComSafra>{(safra) => <Despesas safra={safra} />}</ComSafra>;
}

function Despesas({ safra }: { safra: SafraDetalhe }) {
  const { permitido } = usePropriedade();
  const url = `/safras/${safra.id}/despesas`;
  const { dados, erro, recarregar } = useDados<Despesa[]>(url);
  const atividades = useDados<{ id: string; nome: string }[]>(`/safras/${safra.id}/atividades`);
  const [editando, setEditando] = useState<Despesa | 'nova' | null>(null);
  const [rateio, setRateio] = useState<Record<string, string>>({});
  const [categoria, setCategoria] = useState('');
  const [falha, setFalha] = useState('');
  const encerrada = safra.status === 'ENCERRADA';
  const podeLancar = permitido('editar_financeiro') && !encerrada;
  const talhoes = safra.talhoes.map((t) => [t.talhaoId, `${t.talhao.codigo} — ${t.talhao.nome}`] as [string, string]);

  function abrir(d: Despesa | 'nova') {
    setEditando(d);
    setRateio(d === 'nova' ? {} : Object.fromEntries(d.rateio.map((r) => [r.talhaoId, r.percentual.replace('.', ',')])));
  }

  async function executar(acao: () => Promise<unknown>) {
    setFalha('');
    try {
      await acao();
      await recarregar();
    } catch (e) {
      setFalha((e as Error).message);
    }
  }

  const visiveis = dados?.filter((d) => !categoria || d.categoria === categoria);

  return (
    <>
      {encerrada && <Aviso tom="info">Safra encerrada: as despesas estão bloqueadas. Pagamentos ainda podem ser registrados.</Aviso>}
      {falha && <Aviso>{falha}</Aviso>}
      {editando && (
        <Cartao titulo={editando === 'nova' ? 'Nova despesa' : 'Editar despesa'}>
          <Formulario
            key={editando === 'nova' ? 'nova' : editando.id}
            campos={[
              ...camposDespesa(talhoes),
              { nome: 'atividadeId', rotulo: 'Atividade (opcional)', tipo: 'selecao', opcoes: (atividades.dados ?? []).map((a) => [a.id, a.nome] as const), ajuda: 'Para produtos e terceiros. Mão de obra e diesel já entram pelas horas e pelo uso' },
            ]}
            inicial={editando === 'nova' ? { data: hoje() } : { ...editando }}
            cancelar={() => setEditando(null)}
            extra={(v) => v.criterio === 'MANUAL' && !v.talhaoId && (
              <fieldset className="rounded-lg border border-linha p-3">
                <legend className="px-1 text-sm font-medium">Percentual por talhão (precisa somar 100)</legend>
                {talhoes.map(([id, nome]) => (
                  <label key={id} className="flex items-center justify-between gap-2 py-1">
                    {nome}
                    <input
                      className="min-h-11 w-24 rounded-lg border border-linha px-2 text-right"
                      inputMode="decimal"
                      value={rateio[id] ?? ''}
                      onChange={(e) => setRateio((r) => ({ ...r, [id]: e.target.value }))}
                    />
                  </label>
                ))}
              </fieldset>
            )}
            enviar={async (campos) => {
              const partes = Object.entries(rateio)
                .filter(([, p]) => p.trim() && p.trim() !== '0')
                .map(([talhaoId, p]) => ({ talhaoId, percentual: p.trim().replace(',', '.') }));
              const corpo = { ...campos, rateio: partes };
              if (editando === 'nova') await api(url, 'POST', corpo);
              else await api(`/despesas/${editando.id}`, 'PUT', corpo);
              setEditando(null);
              await recarregar();
            }}
          />
        </Cartao>
      )}
      <Cartao titulo="Despesas da safra" acoes={podeLancar && !editando && <Botao onClick={() => abrir('nova')}>Nova despesa</Botao>}>
        <label className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          Categoria
          <select className="min-h-11 rounded-lg border border-linha bg-white px-3" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            <option value="">Todas</option>
            {Object.entries(CATEGORIAS).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select>
        </label>
        {!visiveis ? <Carregando erro={erro} tentar={recarregar} /> : visiveis.length === 0 ? <Vazio>Nenhuma despesa lançada.</Vazio> : (
          <Tabela colunas={['Data', 'Descrição', 'Onde', 'Valor', 'Pagamento', 'Anexos', '']}>
            {visiveis.map((d) => (
              <tr key={d.id} className="align-top">
                <td>{formatarData(d.data)}</td>
                <td>
                  {d.descricao}
                  <span className="block text-xs text-gray-500">
                    {CATEGORIAS[d.categoria]}{d.natureza !== 'DESEMBOLSO' && ` · ${NATUREZAS[d.natureza]}`}{d.fornecedor && ` · ${d.fornecedor}`}
                  </span>
                  {d.tipo === 'PREVISTO' && <span className="rounded bg-amber-100 px-1 text-xs text-amber-900">Previsto</span>}
                </td>
                <td>{d.talhao ? d.talhao.codigo : 'Rateada'}</td>
                <td className="whitespace-nowrap text-right">{reais(d.valor)}</td>
                <td className="text-sm">
                  {d.tipo === 'PREVISTO' || d.natureza !== 'DESEMBOLSO' ? '—' : d.pagamento ? `Pago em ${formatarData(d.pagamento)}` : (
                    <>
                      {d.vencimento ? `Vence ${formatarData(d.vencimento)}` : 'A pagar'}
                      {permitido('editar_financeiro') && (
                        <button type="button" className="block text-cafe underline"
                          onClick={() => confirm('Registrar o pagamento com a data de hoje?') && executar(() => api(`/despesas/${d.id}/pagar`, 'POST', { data: hoje() }))}>
                          Pagar hoje
                        </button>
                      )}
                    </>
                  )}
                </td>
                <td>
                  <Anexos url={`/despesas/${d.id}/anexos`} anexos={d.anexos} podeEnviar={permitido('editar_financeiro')} podeExcluir={podeLancar} aoMudar={recarregar} />
                </td>
                <td>
                  {d.origem && <span className="text-xs text-gray-500">{d.origem === 'PAGAMENTO' ? 'Gerada pelo pagamento' : 'Gerada pelas máquinas'}</span>}
                  {podeLancar && !d.origem && (
                    <div className="flex gap-2">
                      <Botao tipo="secundario" onClick={() => abrir(d)}>Editar</Botao>
                      <Botao tipo="perigo" onClick={() => confirm(`Cancelar a despesa “${d.descricao}”? Ela sai dos cálculos e fica no histórico.`) && executar(() => api(`/despesas/${d.id}`, 'DELETE'))}>
                        Cancelar
                      </Botao>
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
