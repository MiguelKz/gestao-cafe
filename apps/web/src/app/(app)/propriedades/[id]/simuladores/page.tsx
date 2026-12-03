'use client';
import { formatarNumero, numeroBrParaApi, PRECOS_EXEMPLO, type simularSafra, type simularVenda } from '@cafe/shared';
import { type FormEvent, useState } from 'react';
import { Formulario } from '@/components/Formulario';
import { usePropriedade } from '@/components/propriedade';
import { ComSafra } from '@/components/safra';
import { Aviso, Botao, Carregando, Cartao, Tabela } from '@/components/ui';
import { api } from '@/lib/api';
import { reais } from '@/lib/formatos';
import type { SafraDetalhe } from '@/lib/tipos';
import { useDados } from '@/lib/useDados';

interface Venda { base: 'REAL' | 'ESTIMADO'; custo: string; sacas: string; sacasVendidas: string; cenarios: ReturnType<typeof simularVenda> }
interface Base {
  area: string | null; producao: string | null; custoPorHectare: string | null; custoDaSafra: string | null;
  talhoes: { nome: string; area: string; producao: string | null }[];
}
type Resultado = ReturnType<typeof simularSafra>;
const percentual = (v: string | null) => (v === null ? 'sem dados' : `${formatarNumero(v)}%`);

export default function Simuladores() {
  return (
    <>
      <ComSafra>{(safra) => <Comercializacao safra={safra} />}</ComSafra>
      <ProximaSafra />
    </>
  );
}

function Comercializacao({ safra }: { safra: SafraDetalhe }) {
  const [precos, setPrecos] = useState(PRECOS_EXEMPLO);
  const [r, setR] = useState<Venda>();
  const [erro, setErro] = useState('');

  async function simular(e: FormEvent) {
    e.preventDefault();
    setErro('');
    try {
      const lista = precos.map(numeroBrParaApi).filter(Boolean);
      setR(await api<Venda>(`/safras/${safra.id}/simular-venda`, 'POST', { precos: lista }));
    } catch (x) {
      setR(undefined);
      setErro((x as Error).message);
    }
  }

  return (
    <Cartao titulo="Simulador de venda">
      <p className="mb-2 text-sm text-gray-600">Os preços são exemplos que você pode trocar. Não são cotações.</p>
      <form onSubmit={simular} className="mb-3 flex flex-wrap items-end gap-2">
        {precos.map((p, i) => (
          <label key={i} className="text-sm">
            Preço {i + 1} (R$)
            <input className="mt-1 block min-h-11 w-28 rounded-lg border border-linha px-2" inputMode="decimal" value={p}
              onChange={(e) => setPrecos((l) => l.map((x, j) => (j === i ? e.target.value : x)))} />
          </label>
        ))}
        <Botao type="submit">Simular</Botao>
      </form>
      {erro && <Aviso>{erro}</Aviso>}
      {r && (
        <>
          <p className="mb-2 text-sm">
            Base: custo {r.base === 'REAL' ? 'real' : 'estimado (previsto)'} de {reais(r.custo)} e {formatarNumero(r.sacas)} sacas
            {Number(r.sacasVendidas) > 0 && `; ${formatarNumero(r.sacasVendidas)} sacas já vendidas mantêm o preço real`}.
          </p>
          <Tabela colunas={['Preço/saca', 'Receita total', 'Custo total', 'Lucro bruto', 'Lucro/ha', 'Lucro/saca', 'Margem']}>
            {r.cenarios.map((c) => (
              <tr key={c.preco}>
                <td>{reais(c.preco)}</td><td>{reais(c.receita)}</td><td>{reais(c.custo)}</td><td className="font-semibold">{reais(c.lucro)}</td>
                <td>{reais(c.lucroPorHectare)}</td><td>{reais(c.lucroPorSaca)}</td><td>{percentual(c.margem)}</td>
              </tr>
            ))}
          </Tabela>
        </>
      )}
    </Cartao>
  );
}

function ProximaSafra() {
  const { propriedade } = usePropriedade();
  const url = `/propriedades/${propriedade.id}`;
  const base = useDados<Base>(`${url}/simulador`);
  const [r, setR] = useState<Resultado>();
  if (!base.dados) return <Carregando erro={base.erro} tentar={base.recarregar} />;
  const b = base.dados;

  return (
    <Cartao titulo="Simulador da próxima safra">
      <p className="mb-3 text-sm text-gray-600">
        Preenchido com os talhões em produção{b.custoDaSafra && ` e o custo por hectare da safra ${b.custoDaSafra}`}. Ajuste o que quiser; nada é gravado.
      </p>
      <Formulario
        rotulo="Simular"
        inicial={{ area: b.area, producao: b.producao, custoPorHectare: b.custoPorHectare, quedaPercentual: 20, altaPercentual: 20 }}
        campos={[
          { nome: 'area', rotulo: 'Área cultivada (ha)', tipo: 'decimal', obrigatorio: true },
          { nome: 'producao', rotulo: 'Produção estimada (sacas)', tipo: 'decimal', ajuda: 'Vazio: usa a produtividade' },
          { nome: 'produtividade', rotulo: 'Produtividade média (sacas/ha)', tipo: 'decimal' },
          { nome: 'custoPorHectare', rotulo: 'Custo estimado por hectare (R$)', tipo: 'decimal', obrigatorio: true },
          { nome: 'custosAdicionais', rotulo: 'Custos adicionais (R$)', tipo: 'decimal' },
          { nome: 'preco', rotulo: 'Preço esperado por saca (R$)', tipo: 'decimal', obrigatorio: true },
          { nome: 'sacasVendidas', rotulo: 'Sacas já comercializadas', tipo: 'decimal' },
          { nome: 'precoVendidas', rotulo: 'Preço dessas sacas (R$)', tipo: 'decimal' },
          { nome: 'quedaPercentual', rotulo: 'Cenário baixo: queda (%)', tipo: 'inteiro', obrigatorio: true },
          { nome: 'altaPercentual', rotulo: 'Cenário alto: aumento (%)', tipo: 'inteiro', obrigatorio: true },
        ]}
        enviar={async (c) => {
          // A produção por talhão só vale se o total não foi alterado.
          const original = String(c.producao ?? '') === String(b.producao ?? '');
          setR(await api<Resultado>(`${url}/simular`, 'POST', {
            ...c, talhoes: b.talhoes.map((t) => ({ ...t, producao: original ? t.producao : null })),
          }));
        }}
      />
      {r && (
        <div className="mt-5 space-y-4">
          <Tabela colunas={['', ...r.cenarios.map((c) => `Produção ${c.nome.toLowerCase()}`)]}>
            {([
              ['Sacas', (c) => formatarNumero(c.sacas)], ['Sacas/ha', (c) => formatarNumero(c.produtividade)],
              ['Investimento total', (c) => reais(c.investimento)], ['Custo por hectare', (c) => reais(c.custoPorHectare)],
              ['Custo por saca', (c) => reais(c.custoPorSaca)], ['Receita bruta', (c) => reais(c.receita)],
              ['Lucro bruto estimado', (c) => reais(c.lucro)], ['Margem', (c) => percentual(c.margem)],
              ['Preço de equilíbrio', (c) => reais(c.precoEquilibrio)],
              ['Falta para entregar o vendido', (c) => `${formatarNumero(c.faltaEntregar)} sacas`],
            ] as [string, (c: Resultado['cenarios'][number]) => string][]).map(([rotulo, valor]) => (
              <tr key={rotulo}><td className="font-medium">{rotulo}</td>{r.cenarios.map((c) => <td key={c.nome}>{valor(c)}</td>)}</tr>
            ))}
          </Tabela>
          {r.talhoes.length > 0 && (
            <>
              <h3 className="font-medium">Resultado por talhão (produção média, todo o café ao preço esperado)</h3>
              <Tabela colunas={['Talhão', 'Área (ha)', 'Sacas', 'Custo', 'Receita', 'Resultado']}>
                {r.talhoes.map((t) => (
                  <tr key={t.nome}><td>{t.nome}</td><td>{formatarNumero(t.area)}</td><td>{formatarNumero(t.sacas)}</td><td>{reais(t.custo)}</td><td>{reais(t.receita)}</td><td>{reais(t.lucro)}</td></tr>
                ))}
              </Tabela>
            </>
          )}
        </div>
      )}
    </Cartao>
  );
}
