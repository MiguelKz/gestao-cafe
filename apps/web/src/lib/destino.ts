/**
 * Aceita só caminhos internos, para o link de login não levar a outro site.
 * Quem decide é o mesmo leitor de endereços do navegador: ele ignora tabulações e quebras de linha,
 * então "/<tab>/outro.site" vira "//outro.site".
 */
export function destinoSeguro(valor: string | null) {
  const padrao = '/propriedades';
  if (!valor?.startsWith('/')) return padrao;
  const interno = 'http://interno.invalid';
  const url = new URL(valor, interno);
  const caminho = url.pathname + url.search + url.hash;
  return url.origin === interno && !caminho.startsWith('//') ? caminho : padrao;
}
