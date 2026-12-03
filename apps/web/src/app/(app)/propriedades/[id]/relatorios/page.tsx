'use client';
import { CATEGORIAS, formatarData, formatarNumero, TIPOS_ATIVIDADE } from '@cafe/shared';
import { useState } from 'react';
import { usePropriedade } from '@/components/propriedade';
import { Aviso, Botao, Carregando, Cartao, Tabela, Vazio } from '@/components/ui';
import { api } from '@/lib/api';
import { reais } from '@/lib/formatos';
import type { Safra, Talhao } from '@/lib/tipos';
import type { Funcionario, Maquina } from '@/lib/tipos-operacao';
import { useDados } from '@/lib/useDados';

interface Item { id: string; titulo: string; filtros: string[] }
interface Relatorio {
  titulo: string; filtros: string[]; metodologia: string; geradoEm: string;
  colunas: { chave: string; titulo: string; tipo: 'texto' | 'numero' | 'moeda' | 'data' }[];
  linhas: Record<string, string | number | null>[];
}

export default function Relatorios() {
  const { propriedade, permitido } = usePropriedade();
  const base = `/propriedades/${propriedade.id}`;
  const lista = useDados<Item[]>(`${base}/relatorios`);
  const [escolhido, setEscolhido] = useState('');
  const [filtros, setFiltros] = useState<Record<string, string>>({});
  const [consulta, setConsulta] = useState<string | null>(null);
  const [falha, setFalha] = useState('');
  if (!lista.dados) return <Carregando erro={lista.erro} tentar={lista.recarregar} />;
  const atual = lista.dados.find((r) => r.id === escolhido) ?? lista.dados[0]!;

  const parametros = () => new URLSearchParams(atual.filtros.flatMap((f) => (filtros[f] ? [[f, filtros[f]!]] : [])));
  const url = `${base}/relatorios/${atual.id}`;

  async function baixar(formato: 'pdf' | 'xlsx') {
    setFalha('');
    try {
      await api('/eu');
      const p = parametros();
      p.set('formato', formato);
      location.assign(`/api${url}?${p}`);
    } catch (e) {
      setFalha((e as Error).message);
    }
  }

  return (
    <>
      <Cartao titulo="Relatórios">
        <label className="block text-sm font-medium">
          Relatório
          <select className="mt-1 block min-h-11 w-full rounded-lg border border-linha bg-white px-3 sm:w-96" value={atual.id}
            onChange={(e) => { setEscolhido(e.target.value); setConsulta(null); }}>
            {lista.dados.map((r) => <option key={r.id} value={r.id}>{r.titulo}</option>)}
          </select>
        </label>
        <div className="mt-3 flex flex-wrap gap-3">
          {atual.filtros.map((f) => (
            <FiltroCampo key={f} nome={f} base={base} operacao={permitido('ver_operacao')} valor={filtros[f] ?? ''}
              mudar={(v) => { setFiltros((x) => ({ ...x, [f]: v })); setConsulta(null); }} />
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Botao onClick={() => setConsulta(`${url}?${parametros()}`)}>Ver na tela</Botao>
          <Botao tipo="secundario" onClick={() => baixar('pdf')}>Baixar PDF</Botao>
          <Botao tipo="secundario" onClick={() => baixar('xlsx')}>Baixar Excel</Botao>
        </div>
        {falha && <div className="mt-3"><Aviso>{falha}</Aviso></div>}
      </Cartao>
      {consulta && <Resultado key={consulta} url={consulta} />}
    </>
  );
}

function Resultado({ url }: { url: string }) {
  const { dados: r, erro, recarregar } = useDados<Relatorio>(url);
  if (!r) return <Carregando erro={erro} tentar={recarregar} />;
  const exibir = (tipo: string, v: string | number | null | undefined) =>
    v === null || v === undefined || v === '' ? 'sem dados'
      : tipo === 'moeda' ? reais(v) : tipo === 'numero' ? formatarNumero(v) : tipo === 'data' ? formatarData(String(v)) : String(v);
  return (
    <Cartao titulo={r.titulo}>
      <p className="text-sm text-gray-600">Filtros: {r.filtros.join('; ') || 'nenhum'}</p>
      <p className="text-sm text-gray-600">Metodologia: {r.metodologia}</p>
      <p className="mb-3 text-sm text-gray-600">Gerado em {r.geradoEm}</p>
      {r.linhas.length === 0 ? <Vazio>Nenhum registro com esses filtros.</Vazio> : (
        <Tabela colunas={r.colunas.map((c) => c.titulo)}>
          {r.linhas.map((linha, i) => (
            <tr key={i}>{r.colunas.map((c) => <td key={c.chave} className={c.tipo === 'texto' ? '' : 'whitespace-nowrap text-right'}>{exibir(c.tipo, linha[c.chave])}</td>)}</tr>
          ))}
        </Tabela>
      )}
    </Cartao>
  );
}

function FiltroCampo({ nome, base, valor, mudar, operacao }: { nome: string; base: string; valor: string; mudar: (v: string) => void; operacao: boolean }) {
  const classe = 'mt-1 block min-h-11 rounded-lg border border-linha bg-white px-3';
  if (nome === 'de' || nome === 'ate') {
    return <label className="text-sm">{nome === 'de' ? 'De' : 'Até'}<input type="date" className={classe} value={valor} onChange={(e) => mudar(e.target.value)} /></label>;
  }
  const rotulos: Record<string, string> = { safraId: 'Safra', talhaoId: 'Talhão', categoria: 'Categoria', funcionarioId: 'Funcionário', maquinaId: 'Máquina', tipo: 'Tipo de atividade' };
  const select = (opcoes: [string, string][]) => (
    <label className="text-sm">
      {rotulos[nome]}
      <select className={classe} value={valor} onChange={(e) => mudar(e.target.value)}>
        <option value="">Todos</option>
        {opcoes.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
  if (nome === 'categoria') return select(Object.entries(CATEGORIAS));
  if (nome === 'tipo') return select(Object.entries(TIPOS_ATIVIDADE));
  if (nome === 'safraId') return <Remoto url={`${base}/safras`} rotulo={(s: Safra) => s.nome}>{select}</Remoto>;
  if (nome === 'talhaoId') return <Remoto url={`${base}/talhoes`} rotulo={(t: Talhao) => `${t.codigo} — ${t.nome}`}>{select}</Remoto>;
  if (!operacao) return null;
  if (nome === 'funcionarioId') return <Remoto url={`${base}/funcionarios`} rotulo={(f: Funcionario) => f.nome}>{select}</Remoto>;
  return <Remoto url={`${base}/maquinas`} rotulo={(m: Maquina) => m.nome}>{select}</Remoto>;
}

function Remoto<T extends { id: string }>({ url, rotulo, children }: {
  url: string; rotulo: (item: T) => string; children: (opcoes: [string, string][]) => React.ReactNode;
}) {
  const { dados } = useDados<T[]>(url);
  return <>{children((dados ?? []).map((i) => [i.id, rotulo(i)]))}</>;
}
