'use client';
import { CATEGORIAS, formatarNumero, type IndicadoresSafra, NIVEIS, numeroBrParaApi } from '@cafe/shared';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { CORES, Grafico } from '@/components/Grafico';
import { usePropriedade } from '@/components/propriedade';
import { ComSafra } from '@/components/safra';
import { Aviso, Botao, Carregando, Cartao, Indicador, Tabela, Vazio } from '@/components/ui';
import { mes, reais } from '@/lib/formatos';
import type { SafraDetalhe } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';

type Indicadores = Omit<IndicadoresSafra, 'porTalhao'> & {
  amortizacaoAnos: number;
  porTalhao: (IndicadoresSafra['porTalhao'][number] & { nome: string })[];
  porMes: { mes: string; valor: string }[];
  maoDeObraPendente: string;
};
interface Comparativo {
  mediaProdutividade: { duas: string | null; quatro: string | null };
  safras: {
    id: string; nome: string; colheitaConcluida: boolean; custo: string | null; custoPorHa: string | null;
    sacas: string | null; produtividade: string | null; custoPorSaca: string | null; receita: string | null;
    resultado: string | null; custoDefinitivo: boolean; resultadoDefinitivo: boolean;
  }[];
}

const numero = (v: string | null) => (v === null ? null : Number(v));
const sacas = (v: number) => formatarNumero(v);

export default function Pagina() {
  return <ComSafra>{(safra) => <Painel safra={safra} />}</ComSafra>;
}

function Painel({ safra }: { safra: SafraDetalhe }) {
  const { propriedade } = usePropriedade();
  const [precoDigitado, setPrecoDigitado] = useState('');
  const [opcoes, setOpcoes] = useState({ preco: '', nivel: 'CT', excluir: [] as string[] });
  const consulta = new URLSearchParams({ nivel: opcoes.nivel, excluir: opcoes.excluir.join(',') });
  if (opcoes.preco) consulta.set('preco', opcoes.preco);
  const { dados: r, erro, recarregar } = useDados<Indicadores>(`/safras/${safra.id}/indicadores?${consulta}`);
  const comparativo = useDados<Comparativo>(`/propriedades/${propriedade.id}/comparativo?${consulta}`);

  function aplicarPreco(e: FormEvent) {
    e.preventDefault();
    setOpcoes((o) => ({ ...o, preco: numeroBrParaApi(precoDigitado) ?? '' }));
  }

  const filtros = (
    <Cartao titulo="Como calcular">
      <div className="flex flex-wrap items-end gap-4">
        <form onSubmit={aplicarPreco} className="flex items-end gap-2">
          <label className="text-sm font-medium">
            Preço de venda por saca (R$)
            <input className="mt-1 block min-h-11 w-40 rounded-lg border border-linha px-3" inputMode="decimal" value={precoDigitado} onChange={(e) => setPrecoDigitado(e.target.value)} placeholder="média das vendas" />
          </label>
          <Botao tipo="secundario" type="submit">Aplicar</Botao>
        </form>
        <label className="text-sm font-medium">
          Nível de custo
          <select className="mt-1 block min-h-11 rounded-lg border border-linha bg-white px-3" value={opcoes.nivel} onChange={(e) => setOpcoes((o) => ({ ...o, nivel: e.target.value }))}>
            {Object.entries(NIVEIS).map(([v, n]) => <option key={v} value={v}>{n.nome}</option>)}
          </select>
        </label>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-mata">Incluir ou excluir categorias{opcoes.excluir.length > 0 && ` (${opcoes.excluir.length} fora)`}</summary>
        <div className="mt-2 grid gap-1 sm:grid-cols-3">
          {Object.entries(CATEGORIAS).map(([v, nome]) => (
            <label key={v} className="flex items-center gap-2">
              <input type="checkbox" className="size-5" checked={!opcoes.excluir.includes(v)}
                onChange={(e) => setOpcoes((o) => ({ ...o, excluir: e.target.checked ? o.excluir.filter((c) => c !== v) : [...o.excluir, v] }))} />
              {nome}
            </label>
          ))}
        </div>
      </details>
    </Cartao>
  );

  if (!r) return <>{filtros}<Carregando erro={erro} tentar={recarregar} /></>;

  const real = r.base === 'REAL';
  const selo = real ? (r.custoDefinitivo ? 'definitivo' : 'parcial: safra ainda aberta') : 'estimado: custo previsto ÷ produção estimada';
  const preco = r.origemPreco === 'INFORMADO' ? 'informado por você (não é cotação)' : r.origemPreco === 'MEDIA_VENDAS' ? 'média das suas vendas' : 'informe um preço acima';
  const resultadoNota = r.resultadoDefinitivo ? 'Definitivo' : 'Estimado: há custos ou café por vender';

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Indicador
          rotulo={real ? 'Custo real por saca' : 'Custo estimado por saca'}
          valor={reais(real ? r.custoPorSaca : r.custoEstimadoPorSaca)}
          ajuda={(real ? r.custoPorSaca : r.custoEstimadoPorSaca) ? selo : real ? 'Faltam despesas ou colheita' : 'Lance despesas previstas e a estimativa dos talhões'}
        />
        <Indicador rotulo="Preço considerado" valor={reais(r.precoConsiderado)} ajuda={preco} />
        <Indicador rotulo="Resultado da safra" valor={reais(r.resultado)} ajuda={resultadoNota} />
      </div>
      {!real && r.custoPorSaca && (
        <Aviso tom="info">
          Colheita não concluída. Até agora: {reais(r.custoRealizado)} gastos ÷ {formatarNumero(r.sacasColhidas)} sacas colhidas = {reais(r.custoPorSaca)} por saca (parcial, não é o custo final).
        </Aviso>
      )}
      {Number(r.maoDeObraPendente) > 0 && (
        <Aviso tom="info">
          Há {reais(r.maoDeObraPendente)} em horas ainda não lançadas como despesa. Feche o pagamento em <Link className="underline" href={`/propriedades/${propriedade.id}/horas`}>Horas</Link>; até lá o custo é parcial.
        </Aviso>
      )}
      {Number(r.semRateio) > 0 && <Aviso tom="info">{reais(r.semRateio)} não puderam ser rateados entre os talhões (falta área ou produção). Estão no custo da safra.</Aviso>}
      {filtros}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Indicador rotulo="Custo realizado" valor={reais(r.custoRealizado)} ajuda="Produção da safra, com amortização" />
        <Indicador rotulo="Custo previsto" valor={reais(r.custoPrevisto)} />
        <Indicador rotulo="Custo por hectare" valor={reais(r.custoPorHa)} ajuda={`${formatarNumero(r.areaProdutiva)} ha em produção`} />
        <Indicador rotulo="Produtividade" valor={formatarNumero(r.produtividade)} ajuda="Sacas colhidas por hectare" />
        <Indicador rotulo="Produção colhida" valor={formatarNumero(r.sacasColhidas)} ajuda={`Estimada: ${formatarNumero(r.sacasEstimadas)}`} />
        <Indicador rotulo="Resultado por saca" valor={reais(r.resultadoPorSaca)} ajuda="Preço − custo por saca" />
        <Indicador rotulo="Margem" valor={r.margem === null ? 'sem dados' : `${formatarNumero(r.margem)}%`} />
        <Indicador rotulo="Preço de equilíbrio" valor={reais(r.precoEquilibrio)} ajuda="Mínimo por saca para cobrir o custo" />
        <Indicador rotulo="Produção de equilíbrio" valor={formatarNumero(r.producaoEquilibrio)} ajuda="Sacas, ao preço considerado" />
        <Indicador rotulo="Receita total" valor={reais(r.receitaTotal)} ajuda={`Realizada ${reais(r.receitaRealizada)} · estimada ${reais(r.receitaEstimada)}`} />
        <Indicador rotulo="Sacas vendidas" valor={formatarNumero(r.sacasVendidas)} ajuda={Number(r.estoqueSacas) < 0 ? `${formatarNumero(Math.abs(Number(r.estoqueSacas)))} vendidas além do colhido` : `${formatarNumero(r.estoqueSacas)} em estoque`} />
        <Indicador rotulo="Talhões na safra" valor={safra.talhoes.length} ajuda={`${formatarNumero(safra.resumo.pes)} pés · ${formatarNumero(safra.resumo.areaTotal)} ha`} />
      </div>

      <Cartao titulo="Metodologia">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Nível aplicado: <strong>{NIVEIS[r.nivel].nome}</strong>. Efetivo {reais(r.porNivel.COE)} · operacional total {reais(r.porNivel.COT)} · total {reais(r.porNivel.CT)}.</li>
          <li>Custo por saca = custo de produção da safra ÷ sacas de 60 kg beneficiadas.</li>
          <li>Custo de lavoura em formação ou recepa fica à parte: {reais(r.custoFormacao)}. {r.amortizacaoAnos ? `Amortizado em ${r.amortizacaoAnos} anos; parcela de safras anteriores nesta: ${reais(r.amortizacao)}.` : 'Sem amortização configurada.'}</li>
          <li>Despesas sem talhão são rateadas pelo critério de cada lançamento (por área, se não alterado).</li>
          <li>Categorias fora do cálculo: {r.categoriasExcluidas.length ? r.categoriasExcluidas.map((c) => CATEGORIAS[c]).join(', ') : 'nenhuma'}.</li>
        </ul>
      </Cartao>

      <Cartao titulo="Composição do custo" acoes={<Link className="text-mata underline" href={`/propriedades/${propriedade.id}/despesas`}>Ver cada lançamento</Link>}>
        {r.porCategoria.length === 0 ? <Vazio>Nenhuma despesa realizada nesta safra.</Vazio> : (
          <div className="space-y-6">
            <Grafico deitado titulo="Despesas por categoria" formato={reais}
              dados={r.porCategoria.map((c) => ({ rotulo: CATEGORIAS[c.categoria], valor: Number(c.valor) }))}
              series={[{ chave: 'valor', nome: 'Valor', cor: CORES.custo }]} />
            <Grafico titulo="Lançamentos por mês" formato={reais}
              dados={r.porMes.map((m) => ({ rotulo: mes(m.mes), valor: Number(m.valor) }))}
              series={[{ chave: 'valor', nome: 'Valor', cor: CORES.custo }]} />
          </div>
        )}
      </Cartao>

      <Cartao titulo="Por talhão">
        {r.porTalhao.length === 0 ? <Vazio>Nenhum talhão nesta safra.</Vazio> : (
          <div className="space-y-4">
            <Grafico deitado titulo="Produção colhida por talhão (sacas)" formato={sacas}
              dados={r.porTalhao.map((t) => ({ rotulo: t.nome, sacas: numero(t.sacas) }))}
              series={[{ chave: 'sacas', nome: 'Sacas', cor: CORES.principal }]} />
            <Tabela colunas={['Talhão', 'Área (ha)', 'Custo', 'Custo/ha', 'Sacas', 'Custo/saca']}>
              {r.porTalhao.map((t) => (
                <tr key={t.talhaoId}>
                  <td className="whitespace-nowrap">{t.nome}{t.situacao !== 'PRODUCAO' && <span className="text-xs text-gray-500"> (formação ou recepa)</span>}</td>
                  <td>{formatarNumero(t.area)}</td><td>{reais(t.custo)}</td><td>{reais(t.custoPorHa)}</td>
                  <td>{formatarNumero(t.sacas)}</td><td>{reais(t.custoPorSaca)}</td>
                </tr>
              ))}
            </Tabela>
          </div>
        )}
      </Cartao>

      <Cartao titulo="Comparativo entre safras">
        {!comparativo.dados ? <Carregando erro={comparativo.erro} tentar={comparativo.recarregar} /> : (
          <div className="space-y-6">
            <p className="text-sm">
              Produtividade média das safras colhidas (sacas/ha): 2 últimas {formatarNumero(comparativo.dados.mediaProdutividade.duas)} · 4 últimas {formatarNumero(comparativo.dados.mediaProdutividade.quatro)}. O arábica tem bienalidade, então compare médias, não um ano só.
            </p>
            <Grafico titulo="Custo e receita por safra" formato={reais}
              dados={comparativo.dados.safras.map((s) => ({ rotulo: s.nome, custo: numero(s.custo), receita: numero(s.receita) }))}
              series={[{ chave: 'custo', nome: 'Custo', cor: CORES.custo }, { chave: 'receita', nome: 'Receita', cor: CORES.receita }]} />
            <Grafico titulo="Produtividade por safra (sacas/ha)" formato={sacas}
              dados={comparativo.dados.safras.map((s) => ({ rotulo: s.nome, produtividade: numero(s.produtividade) }))}
              series={[{ chave: 'produtividade', nome: 'Sacas/ha', cor: CORES.principal }]} />
            <Tabela colunas={['Safra', 'Custo', 'Custo/ha', 'Sacas', 'Custo/saca', 'Variação do custo', 'Receita', 'Resultado']}>
              {comparativo.dados.safras.map((s, i, todas) => {
                // Só compara safras colhidas: uma safra em andamento ainda não gastou tudo.
                const antes = todas[i - 1];
                const anterior = antes?.colheitaConcluida ? Number(antes.custo ?? 0) : 0;
                const variacao = s.colheitaConcluida && s.custo !== null && anterior > 0 ? (Number(s.custo) / anterior - 1) * 100 : null;
                return (
                  <tr key={s.id}>
                    <td className="whitespace-nowrap">{s.nome}{!s.resultadoDefinitivo && <span className="text-xs text-gray-500"> ({s.custoDefinitivo ? 'resultado estimado' : 'parcial'})</span>}</td>
                    <td>{reais(s.custo)}</td><td>{reais(s.custoPorHa)}</td><td>{formatarNumero(s.sacas)}</td><td>{reais(s.custoPorSaca)}</td>
                    <td>{variacao === null ? 'sem dados' : `${variacao > 0 ? '+' : ''}${formatarNumero(variacao, 1)}%`}</td>
                    <td>{reais(s.receita)}</td><td>{reais(s.resultado)}</td>
                  </tr>
                );
              })}
            </Tabela>
          </div>
        )}
      </Cartao>
    </>
  );
}
