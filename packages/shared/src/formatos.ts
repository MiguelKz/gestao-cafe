/** "1.234,56" (digitado no Brasil) -> "1234.56" (formato da API). Vazio -> null. */
export function numeroBrParaApi(texto: string): string | null {
  const limpo = texto.trim().replace(/\s/g, '');
  if (!limpo) return null;
  return limpo.replace(/\./g, '').replace(',', '.');
}

export function formatarNumero(valor: string | number | null | undefined, casas = 2): string {
  if (valor === null || valor === undefined || valor === '') return 'sem dados';
  return Number(valor).toLocaleString('pt-BR', { maximumFractionDigits: casas });
}

/** Datas sem hora ("2026-09-01") são exibidas sem conversão de fuso. */
export function formatarData(valor: string | null | undefined): string {
  if (!valor) return 'sem dados';
  const [ano, mes, dia] = valor.slice(0, 10).split('-');
  return `${dia}/${mes}/${ano}`;
}
