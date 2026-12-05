'use client';
import { ATIVOS, type Ativo, formatarData, PERIODOS } from '@cafe/shared';
import { useState } from 'react';
import { Formulario } from '@/components/Formulario';
import { AtualizarDolar, CartaoCotacao, HistoricoCotacao, type Panorama, valorDe } from '@/components/Mercado';
import { usePropriedade } from '@/components/propriedade';
import { Aviso, Botao, Carregando, Cartao, Indicador } from '@/components/ui';
import { api } from '@/lib/api';
import { hoje, reais } from '@/lib/formatos';
import { useDados } from '@/lib/useDados';

export default function Mercado() {
  const { propriedade, permitido } = usePropriedade();
  const [dias, setDias] = useState<keyof typeof PERIODOS>(30);
  const base = `/propriedades/${propriedade.id}`;
  const { dados, erro, recarregar } = useDados<Panorama>(`${base}/mercado?dias=${dias}`);
  const [falha, setFalha] = useState('');
  if (!dados) return <Carregando erro={erro} tentar={recarregar} />;

  const series: [Ativo, Panorama['cafe']][] = [['CAFE_FISICO', dados.cafe], ['DOLAR', dados.dolar], ['CAFE_FUTURO', dados.futuro]];
  const manuais = series.flatMap(([ativo, r]) => r.historico.filter((p) => p.manual && p.id).map((p) => ({ ...p, ativo })));

  return (
    <>
      {dados.avisos.map((a) => <Aviso key={a} tom="info">{a}</Aviso>)}
      {falha && <Aviso>{falha}</Aviso>}
      <Aviso tom="info">
        Cotação de referência não é preço de venda. O preço que você negociou fica em <strong>Vendas</strong>. Os valores são diários; só o dólar pode ser consultado na hora, pelo botão <strong>Atualizar dólar</strong>. Cálculos e gráficos usam a PTAX.
      </Aviso>
      <AtualizarDolar propriedadeId={propriedade.id} aoAtualizar={recarregar} />
      <div className="grid gap-3 sm:grid-cols-3">
        {series.map(([ativo, r]) => <CartaoCotacao key={ativo} ativo={ativo} resumo={r} agora={ativo === 'DOLAR' ? dados.dolarAgora : null} />)}
      </div>
      {dados.futuroEmReais && (
        <Indicador rotulo="Futuro ICE convertido" valor={`${reais(dados.futuroEmReais)} por saca`} ajuda="Centavos de US$/lb × 132,2774 lb × PTAX. Não inclui diferencial, frete nem qualidade: não é preço ao produtor." />
      )}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Período do histórico">
        {(Object.keys(PERIODOS) as unknown as (keyof typeof PERIODOS)[]).map((p) => (
          <Botao key={p} tipo={Number(p) === Number(dias) ? 'principal' : 'secundario'} onClick={() => setDias(Number(p) as keyof typeof PERIODOS)}>
            {PERIODOS[p]}
          </Botao>
        ))}
      </div>
      {series.map(([ativo, r]) => (
        <Cartao key={ativo} titulo={ATIVOS[ativo].nome}>
          <HistoricoCotacao ativo={ativo} resumo={r} dias={dias} />
        </Cartao>
      ))}
      {permitido('editar_financeiro') && (
        <Cartao titulo="Lançar cotação">
          <p className="mb-3 text-sm text-gray-600">
            {dados.cafeAutomatico ? 'Há um provedor de café configurado; um lançamento seu vale por cima dele na mesma data.' : 'Não há fonte automática de café: os indicadores exigem licença para uso comercial. Informe o valor que você consultou e onde.'}
          </p>
          <Formulario
            limpar
            rotulo="Guardar cotação"
            inicial={{ ativo: 'CAFE_FISICO', data: hoje() }}
            campos={[
              { nome: 'ativo', rotulo: 'Cotação', tipo: 'selecao', obrigatorio: true, opcoes: Object.entries(ATIVOS).map(([v, a]) => [v, `${a.nome} (${a.unidade})`] as const) },
              { nome: 'data', rotulo: 'Data da cotação', tipo: 'data', obrigatorio: true },
              { nome: 'valor', rotulo: 'Valor', tipo: 'decimal', obrigatorio: true },
              { nome: 'fonte', rotulo: 'Fonte', obrigatorio: true, ajuda: 'Ex.: cooperativa, corretora, indicador consultado' },
            ]}
            enviar={async (c) => {
              await api(`${base}/cotacoes`, 'POST', c);
              await recarregar();
            }}
          />
          {manuais.length > 0 && (
            <ul className="mt-4 space-y-1 text-sm">
              {manuais.map((p) => (
                <li key={p.id}>
                  {formatarData(p.data)} · {ATIVOS[p.ativo].nome}: {valorDe(p.ativo, p.valor)}
                  <button type="button" className="ml-2 text-red-800 underline" onClick={async () => {
                    if (!confirm('Excluir este lançamento?')) return;
                    try {
                      await api(`/cotacoes/${p.id}`, 'DELETE');
                      await recarregar();
                    } catch (e) {
                      setFalha((e as Error).message);
                    }
                  }}>excluir</button>
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      )}
    </>
  );
}
