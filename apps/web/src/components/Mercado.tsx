'use client';
import { ATIVOS, type Ativo, formatarData, formatarNumero, type Ponto, PERIODOS, type resumirCotacao } from '@cafe/shared';
import { RefreshCw } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Line, LineChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '@/lib/api';
import { reais } from '@/lib/formatos';
import { CORES } from './Grafico';
import { Botao } from './ui';

export type Resumo = Omit<ReturnType<typeof resumirCotacao>, 'historico'> & { historico: (Ponto & { id?: string })[] };
export interface Panorama {
  cafe: Resumo; futuro: Resumo; dolar: Resumo; futuroEmReais: string | null; avisos: string[]; cafeAutomatico: boolean;
  consultadoEm: Partial<Record<Ativo, string>>;
}

export const valorDe = (ativo: Ativo, v: string | null) =>
  v === null ? 'sem dados'
    : ativo === 'CAFE_FUTURO' ? `${formatarNumero(v)} ¢/lb`
      : ativo === 'DOLAR' ? Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 4 })
        : reais(v);

/** Valor atual com variação, fonte e data. Nunca é apresentado como tempo real. */
export function CartaoCotacao({ ativo, resumo: r, acao }: { ativo: Ativo; resumo: Resumo; acao?: ReactNode }) {
  const sinal = Number(r.variacao ?? 0) > 0 ? '▲ +' : Number(r.variacao ?? 0) < 0 ? '▼ ' : '';
  return (
    <div className="rounded border border-linha bg-white p-3">
      <p className="text-sm text-gray-600">{ATIVOS[ativo].nome}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {r.atual ? <p className="text-2xl font-semibold text-cafe">{valorDe(ativo, r.atual.valor)}</p>
          : <p className="text-lg font-semibold">sem dados</p>}
        {acao}
      </div>
      {r.atual && (
        <>
          <p className="text-sm">
            {r.variacao === null ? 'sem valor anterior' : `${sinal}${formatarNumero(r.variacao, 4)} (${sinal ? sinal.slice(2) : ''}${formatarNumero(r.variacaoPercentual)}%)`}
          </p>
          <p className="mt-1 text-xs text-gray-600">
            Data: {formatarData(r.atual.data)} · Fonte: {r.atual.fonte}{r.atual.manual && ' (lançado à mão)'}
          </p>
          {r.desatualizada && <p className="mt-1 text-xs font-semibold text-amber-800">Desatualizada</p>}
        </>
      )}
    </div>
  );
}

export function HistoricoCotacao({ ativo, resumo: r, dias }: { ativo: Ativo; resumo: Resumo; dias: keyof typeof PERIODOS }) {
  if (r.historico.length === 0) return <p className="text-sm text-gray-600">Sem valores nos últimos {PERIODOS[dias]}.</p>;
  const dados = r.historico.map((p) => ({ data: formatarData(p.data), valor: Number(p.valor) }));
  const eixo = { fontSize: 12, fill: '#4b5563' };
  return (
    <figure>
      <figcaption className="mb-1 text-sm">
        Cotação anterior {valorDe(ativo, r.anterior?.valor ?? null)} · máxima {valorDe(ativo, r.maxima)} · mínima {valorDe(ativo, r.minima)} no período
      </figcaption>
      <div className="h-56" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={dados} margin={{ left: 0, right: 8 }}>
            <CartesianGrid stroke="#e8dccb" vertical={false} />
            <XAxis dataKey="data" tick={eixo} minTickGap={32} />
            <YAxis tick={eixo} width={60} domain={['auto', 'auto']} tickFormatter={(v: number) => v.toLocaleString('pt-BR')} />
            <Tooltip formatter={(v) => valorDe(ativo, String(v))} />
            <Line type="linear" dataKey="valor" name="Valor" stroke={CORES.principal} strokeWidth={2} dot={dados.length < 15} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-cafe">Ver em tabela</summary>
        <ul className="mt-1 max-h-48 overflow-y-auto">
          {[...r.historico].reverse().map((p) => <li key={p.data}>{formatarData(p.data)}: {valorDe(ativo, p.valor)}</li>)}
        </ul>
      </details>
    </figure>
  );
}

/**
 * Consulta o dólar no Banco Central sem recarregar a página.
 * `compacto`: botão pequeno para ficar ao lado do valor, com a mensagem na linha de baixo.
 */
export function AtualizarDolar({ propriedadeId, aoAtualizar, compacto = false }: {
  propriedadeId: string; aoAtualizar: () => Promise<unknown>; compacto?: boolean;
}) {
  const [enviando, setEnviando] = useState(false);
  const [mensagem, setMensagem] = useState('');

  async function atualizar() {
    setEnviando(true);
    setMensagem('');
    try {
      const r = await api<{ aviso: string | null; data: string | null; consultadoEm: string | null }>(
        `/propriedades/${propriedadeId}/mercado/atualizar-dolar`, 'POST');
      await aoAtualizar();
      if (r.aviso) setMensagem(r.aviso);
      else if (r.data && r.consultadoEm) {
        const hora = new Date(r.consultadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        setMensagem(`Consultado às ${hora}. Último dólar publicado: ${formatarData(r.data)}.`);
      }
    } catch (erro) {
      setMensagem((erro as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  if (compacto) {
    return (
      <>
        <button type="button" onClick={atualizar} disabled={enviando} aria-label="Atualizar dólar" title="Atualizar dólar"
          className="inline-flex min-h-8 items-center gap-1 rounded border border-linha bg-areia px-2 text-xs font-medium text-cafe hover:bg-crema disabled:opacity-60">
          <RefreshCw className={`size-3.5 ${enviando ? 'animate-spin' : ''}`} aria-hidden="true" />
          Atualizar
        </button>
        <p role="status" className="basis-full text-xs text-gray-600 empty:hidden">{mensagem}</p>
      </>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Botao tipo="secundario" onClick={atualizar} disabled={enviando}>
        {enviando ? 'Atualizando…' : 'Atualizar dólar'}
      </Botao>
      <p role="status" className="text-sm text-gray-600">{mensagem}</p>
    </div>
  );
}
