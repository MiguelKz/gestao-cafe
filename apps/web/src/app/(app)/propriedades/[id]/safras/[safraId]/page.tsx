'use client';
import { formatarData, formatarNumero } from '@cafe/shared';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { camposSafra, camposSafraTalhao } from '@/components/campos';
import { Formulario } from '@/components/Formulario';
import { usePropriedade } from '@/components/propriedade';
import { Aviso, Botao, Carregando, Cartao, Indicador, Tabela, Vazio } from '@/components/ui';
import { api } from '@/lib/api';
import { NOMES, type SafraDetalhe, type Talhao } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';

export default function DetalheSafra() {
  const { safraId } = useParams<{ safraId: string }>();
  const { propriedade, permitido } = usePropriedade();
  const url = `/safras/${safraId}`;
  const { dados: safra, erro, recarregar } = useDados<SafraDetalhe>(url);
  const talhoes = useDados<Talhao[]>(`/propriedades/${propriedade.id}/talhoes`);
  const [editando, setEditando] = useState(false);
  const [reabrindo, setReabrindo] = useState(false);
  const [talhaoId, setTalhaoId] = useState('');
  const [falha, setFalha] = useState('');
  if (!safra) return <Carregando erro={erro} tentar={recarregar} />;
  // O link pode trazer o id de uma safra de outra propriedade do mesmo usuário.
  if (safra.propriedadeId !== propriedade.id) return <Aviso>Safra não encontrada nesta propriedade.</Aviso>;

  const encerrada = safra.status === 'ENCERRADA';
  const podeEditar = permitido('editar_lavoura') && !encerrada;
  const participantes = new Set(safra.talhoes.map((t) => t.talhaoId));
  const disponiveis = (talhoes.dados ?? []).filter((t) => !participantes.has(t.id));
  const existente = safra.talhoes.find((t) => t.talhaoId === talhaoId);
  const cadastro = talhoes.dados?.find((t) => t.id === talhaoId);
  const r = safra.resumo;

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
      {falha && <Aviso>{falha}</Aviso>}
      {encerrada && <Aviso tom="info">Safra encerrada: os dados estão bloqueados para preservar o histórico.</Aviso>}
      <Cartao
        titulo={`Safra ${safra.nome} · ${NOMES.status[safra.status]}`}
        acoes={
          <>
            {podeEditar && !editando && <Botao tipo="secundario" onClick={() => setEditando(true)}>Editar</Botao>}
            {permitido('encerrar_safra') && safra.status === 'ABERTA' && (
              <Botao tipo="perigo" onClick={() => confirm('Encerrar a safra? Os dados ficam bloqueados.') && executar(() => api(`${url}/encerrar`, 'POST'))}>
                Encerrar safra
              </Botao>
            )}
            {permitido('encerrar_safra') && encerrada && !reabrindo && <Botao tipo="secundario" onClick={() => setReabrindo(true)}>Reabrir</Botao>}
          </>
        }
      >
        {editando && podeEditar ? (
          <Formulario
            campos={camposSafra}
            inicial={{ ...safra }}
            cancelar={() => setEditando(false)}
            enviar={async (campos) => {
              await api(url, 'PUT', campos);
              await recarregar();
              setEditando(false);
            }}
          />
        ) : (
          <p className="text-sm">
            Período: {formatarData(safra.inicio)} a {formatarData(safra.fim)} · Colheita: {formatarData(safra.inicioColheita)} a {formatarData(safra.fimColheita)}
            {safra.observacoes && <span className="mt-2 block whitespace-pre-wrap">{safra.observacoes}</span>}
          </p>
        )}
        {reabrindo && encerrada && (
          <div className="mt-4">
            <Formulario
              rotulo="Reabrir safra"
              cancelar={() => setReabrindo(false)}
              campos={[{ nome: 'motivo', rotulo: 'Motivo da reabertura', tipo: 'area', obrigatorio: true }]}
              enviar={async (campos) => {
                await api(`${url}/reabrir`, 'POST', campos);
                setReabrindo(false);
                await recarregar();
              }}
            />
          </div>
        )}
      </Cartao>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Indicador rotulo="Área cultivada" valor={`${formatarNumero(r.areaTotal)} ha`} />
        <Indicador rotulo="Área produtiva" valor={`${formatarNumero(r.areaProdutiva)} ha`} ajuda="Só talhões em produção" />
        <Indicador rotulo="Produção estimada" valor={formatarNumero(r.estimativaSacas)} ajuda={r.talhoesSemEstimativa ? `Parcial: ${r.talhoesSemEstimativa} talhão(ões) sem estimativa` : 'Sacas de 60 kg'} />
        <Indicador rotulo="Estimativa por hectare" valor={formatarNumero(r.sacasPorHectare)} ajuda="Sacas ÷ área em produção com estimativa" />
      </div>

      <Cartao titulo="Talhões participantes">
        {safra.talhoes.length === 0 ? <Vazio>Nenhum talhão nesta safra.</Vazio> : (
          <Tabela colunas={['Talhão', 'Situação', 'Área (ha)', 'Variedade', 'Pés', 'Estimativa (sacas)', '']}>
            {safra.talhoes.map((t) => (
              <tr key={t.id}>
                <td className="whitespace-nowrap">{t.talhao.codigo} — {t.talhao.nome}</td>
                <td>{NOMES.situacao[t.situacao]}</td>
                <td>{formatarNumero(t.area, 4)}</td>
                <td>{t.variedade}</td>
                <td>{formatarNumero(t.pes)}</td>
                <td>{formatarNumero(t.estimativaSacas)}</td>
                <td>
                  {podeEditar && (
                    <div className="flex gap-2">
                      <Botao tipo="secundario" onClick={() => setTalhaoId(t.talhaoId)}>Editar</Botao>
                      <Botao tipo="perigo" onClick={() => confirm('Retirar o talhão desta safra?') && executar(() => api(`${url}/talhoes/${t.talhaoId}`, 'DELETE'))}>
                        Retirar
                      </Botao>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </Tabela>
        )}
        {podeEditar && disponiveis.length > 0 && (
          <label className="mt-4 block text-sm font-medium">
            Incluir talhão
            <select className="mt-1 block min-h-11 w-full rounded-lg border border-linha bg-white px-3 sm:w-80" value={existente ? '' : talhaoId} onChange={(e) => setTalhaoId(e.target.value)}>
              <option value="">Escolha…</option>
              {disponiveis.map((t) => <option key={t.id} value={t.id}>{t.codigo} — {t.nome}</option>)}
            </select>
          </label>
        )}
        {podeEditar && talhaoId && (existente || cadastro) && (
          <div className="mt-4 border-t border-linha pt-4">
            <Formulario
              key={talhaoId}
              campos={camposSafraTalhao}
              inicial={existente ? { ...existente } : { area: cadastro!.area, variedade: cadastro!.variedade, pes: cadastro!.pes, situacao: 'PRODUCAO' }}
              cancelar={() => setTalhaoId('')}
              enviar={async (campos) => {
                await api(`${url}/talhoes/${talhaoId}`, 'PUT', campos);
                setTalhaoId('');
                await recarregar();
              }}
            />
          </div>
        )}
      </Cartao>
    </>
  );
}
