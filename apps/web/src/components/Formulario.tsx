'use client';
import { numeroBrParaApi } from '@cafe/shared';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { ErroApi } from '@/lib/api';
import { Aviso, Botao } from './ui';

export interface Campo {
  nome: string;
  rotulo: string;
  tipo?: 'texto' | 'email' | 'senha' | 'data' | 'decimal' | 'inteiro' | 'coordenada' | 'selecao' | 'area' | 'marcar';
  obrigatorio?: boolean;
  opcoes?: readonly (readonly [string, string])[];
  ajuda?: string;
  autoComplete?: string;
}

type Valores = Record<string, unknown>;

function paraTela(campo: Campo, valor: unknown): string {
  if (valor === null || valor === undefined) {
    return campo.tipo === 'selecao' && campo.obrigatorio ? (campo.opcoes?.[0]?.[0] ?? '') : '';
  }
  if (campo.tipo === 'data') return String(valor).slice(0, 10);
  if (campo.tipo === 'decimal') return String(valor).replace('.', ',');
  return String(valor);
}

function paraApi(campo: Campo, texto: string): unknown {
  if (campo.tipo === 'marcar') return texto === 'true';
  if (campo.tipo === 'senha') return texto;
  if (!texto.trim()) return campo.obrigatorio ? '' : null;
  if (campo.tipo === 'decimal') return numeroBrParaApi(texto);
  if (campo.tipo === 'inteiro') return texto.replace(/\./g, '').trim();
  // Coordenadas costumam ser coladas com ponto decimal; só a vírgula é convertida.
  if (campo.tipo === 'coordenada') return texto.trim().replace(',', '.');
  return texto;
}

export function Formulario({
  campos,
  inicial = {},
  enviar,
  rotulo = 'Salvar',
  cancelar,
  limpar = false,
  extra,
}: {
  campos: Campo[];
  inicial?: Valores;
  enviar: (dados: Valores) => Promise<unknown>;
  rotulo?: string;
  cancelar?: () => void;
  limpar?: boolean;
  /** Conteúdo adicional que depende do que já foi preenchido. */
  extra?: (valores: Record<string, string>) => ReactNode;
}) {
  const id = useId();
  const montar = () => Object.fromEntries(campos.map((c) => [c.nome, paraTela(c, inicial[c.nome])]));
  const [valores, setValores] = useState<Record<string, string>>(montar);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [geral, setGeral] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function aoEnviar(evento: FormEvent) {
    evento.preventDefault();
    setEnviando(true);
    setErros({});
    setGeral('');
    try {
      await enviar(Object.fromEntries(campos.map((c) => [c.nome, paraApi(c, valores[c.nome] ?? '')])));
      if (limpar) setValores(montar());
    } catch (erro) {
      setGeral((erro as Error).message);
      if (erro instanceof ErroApi) setErros(erro.campos);
    } finally {
      setEnviando(false);
    }
  }

  const classe = 'mt-1 w-full rounded-xl border bg-white px-3 py-2 min-h-11';

  return (
    <form onSubmit={aoEnviar} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {campos.map((campo) => {
          const erro = erros[campo.nome];
          const comum = {
            id: `${id}-${campo.nome}`,
            name: campo.nome,
            value: valores[campo.nome] ?? '',
            'aria-invalid': !!erro,
            className: `${classe} ${erro ? 'border-red-500' : 'border-linha'}`,
            onChange: (e: { target: { value: string } }) => setValores((v) => ({ ...v, [campo.nome]: e.target.value })),
          };
          if (campo.tipo === 'marcar') {
            return (
              <label key={campo.nome} className="flex min-h-11 items-center gap-2 sm:col-span-2">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={valores[campo.nome] === 'true'}
                  onChange={(e) => setValores((v) => ({ ...v, [campo.nome]: String(e.target.checked) }))}
                />
                {campo.rotulo}
              </label>
            );
          }
          return (
            <div key={campo.nome} className={campo.tipo === 'area' ? 'sm:col-span-2' : ''}>
              <label htmlFor={comum.id} className="text-sm font-medium">
                {campo.rotulo}
                {campo.obrigatorio && <span className="text-terra"> *</span>}
              </label>
              {campo.tipo === 'selecao' ? (
                <select {...comum}>
                  {!campo.obrigatorio && <option value="">—</option>}
                  {campo.opcoes?.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select>
              ) : campo.tipo === 'area' ? (
                <textarea {...comum} rows={3} />
              ) : (
                <input
                  {...comum}
                  autoComplete={campo.autoComplete}
                  type={campo.tipo === 'senha' ? 'password' : campo.tipo === 'data' ? 'date' : campo.tipo === 'email' ? 'email' : 'text'}
                  inputMode={campo.tipo === 'decimal' ? 'decimal' : campo.tipo === 'inteiro' ? 'numeric' : undefined}
                />
              )}
              {erro ? <p className="mt-1 text-sm text-red-800">{erro}</p>
                : campo.ajuda && <p className="mt-1 text-xs text-gray-500">{campo.ajuda}</p>}
            </div>
          );
        })}
      </div>
      {extra?.(valores)}
      {geral && <Aviso>{geral}</Aviso>}
      <div className="flex flex-wrap gap-2">
        <Botao type="submit" disabled={enviando}>{enviando ? 'Enviando…' : rotulo}</Botao>
        {cancelar && <Botao tipo="secundario" onClick={cancelar}>Cancelar</Botao>}
      </div>
    </form>
  );
}
