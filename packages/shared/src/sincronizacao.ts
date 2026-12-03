/** Fila de envios do aplicativo de campo. Sem dependência de navegador, para poder ser testada. */

export interface Operacao {
  /** Identificador gerado no aparelho: o servidor usa para não aplicar duas vezes. */
  id: string;
  /** Operações do mesmo grupo (a mesma atividade) são enviadas em ordem. */
  grupo: string;
  url: string;
  rotulo: string;
  criadaEm: number;
  estado: 'pendente' | 'recusada';
  mensagem?: string;
}

export type Resposta =
  | { tipo: 'ok' }
  | { tipo: 'sem-conexao' }
  | { tipo: 'sem-sessao' }
  | { tipo: 'recusada'; mensagem: string };

/** Traduz o status HTTP: o que vale tentar de novo e o que exige decisão da pessoa. */
export function classificar(status: number, mensagem = 'O servidor recusou este envio.'): Resposta {
  if (status >= 200 && status < 300) return { tipo: 'ok' };
  if (status === 401) return { tipo: 'sem-sessao' };
  if (status === 0 || status === 408 || status === 429 || status >= 500) return { tipo: 'sem-conexao' };
  return { tipo: 'recusada', mensagem };
}

/**
 * Envia em ordem. Sem rede ou sem sessão, para tudo e mantém a fila.
 * Um envio recusado fica marcado e segura os próximos do mesmo grupo.
 */
export async function processarFila<T extends Operacao>(
  fila: readonly T[],
  enviar: (op: T) => Promise<Resposta>,
  guardar: { remover: (id: string) => Promise<void>; atualizar: (op: T) => Promise<void> },
) {
  const travados = new Set<string>();
  let enviadas = 0;
  for (const op of [...fila].sort((a, b) => a.criadaEm - b.criadaEm)) {
    if (op.estado === 'recusada') {
      travados.add(op.grupo);
      continue;
    }
    if (travados.has(op.grupo)) continue;
    const r = await enviar(op);
    if (r.tipo === 'sem-conexao' || r.tipo === 'sem-sessao') return { enviadas, parou: r.tipo };
    if (r.tipo === 'ok') {
      await guardar.remover(op.id);
      enviadas++;
    } else {
      travados.add(op.grupo);
      await guardar.atualizar({ ...op, estado: 'recusada', mensagem: r.mensagem });
    }
  }
  return { enviadas, parou: null };
}
