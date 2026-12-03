/** Aceita só caminhos internos, para o link de login não levar a outro site. */
export function destinoSeguro(valor: string | null) {
  return valor && /^\/(?![/\\])/.test(valor) ? valor : '/propriedades';
}
