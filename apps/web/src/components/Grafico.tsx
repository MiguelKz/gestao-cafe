'use client';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

// Pares conferidos para daltonismo e contraste sobre fundo branco.
export const CORES = { principal: '#2f7d3a', custo: '#b5651d', receita: '#3b6fb6' };

export interface Serie { chave: string; nome: string; cor: string }
type Linha = { rotulo: string } & Record<string, string | number | null>;

export function Grafico({ titulo, dados, series, formato, deitado = false }: {
  titulo: string; dados: Linha[]; series: Serie[]; formato: (v: number) => string; deitado?: boolean;
}) {
  const curto = (v: number) => v.toLocaleString('pt-BR', { notation: 'compact' });
  const altura = deitado ? Math.max(160, dados.length * 34 + 40) : 260;
  const eixoTexto = { fontSize: 12, fill: '#4b5563' };
  if (!dados.some((d) => series.some((s) => d[s.chave] !== null))) {
    return (
      <figure>
        <figcaption className="mb-1 font-medium">{titulo}</figcaption>
        <p className="text-sm text-gray-600">Sem dados para o gráfico.</p>
      </figure>
    );
  }

  return (
    <figure>
      <figcaption className="mb-2 font-medium">{titulo}</figcaption>
      <div style={{ height: altura }} aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={dados} layout={deitado ? 'vertical' : 'horizontal'} barGap={2} margin={{ left: 0, right: 8 }}>
            <CartesianGrid stroke="#e3e6e4" vertical={deitado} horizontal={!deitado} />
            {deitado ? (
              <>
                <XAxis type="number" tickFormatter={curto} tick={eixoTexto} />
                <YAxis type="category" dataKey="rotulo" width={130} tick={eixoTexto} />
              </>
            ) : (
              <>
                <XAxis dataKey="rotulo" tick={eixoTexto} />
                <YAxis tickFormatter={curto} tick={eixoTexto} width={55} />
              </>
            )}
            <Tooltip formatter={(v) => formato(Number(v))} cursor={{ fill: '#eef1ef' }} />
            {series.length > 1 && <Legend formatter={(v) => <span style={{ color: '#1f2420' }}>{v}</span>} />}
            {series.map((s) => (
              <Bar key={s.chave} dataKey={s.chave} name={s.nome} fill={s.cor} maxBarSize={28} isAnimationActive={false}
                radius={deitado ? [0, 4, 4, 0] : [4, 4, 0, 0]} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-1 text-sm">
        <summary className="cursor-pointer text-mata">Ver em tabela</summary>
        <table className="mt-1 w-full text-left">
          <thead>
            <tr><th className="pr-3 font-medium">Item</th>{series.map((s) => <th key={s.chave} className="pr-3 font-medium">{s.nome}</th>)}</tr>
          </thead>
          <tbody>
            {dados.map((d) => (
              <tr key={d.rotulo} className="border-t border-linha">
                <td className="pr-3">{d.rotulo}</td>
                {series.map((s) => <td key={s.chave} className="pr-3">{d[s.chave] === null ? 'sem dados' : formato(Number(d[s.chave]))}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
