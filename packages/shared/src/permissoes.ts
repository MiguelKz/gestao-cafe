export const PERFIS = ['PROPRIETARIO', 'GERENTE', 'OPERADOR'] as const;
export type Perfil = (typeof PERFIS)[number];

/** Permissões que o proprietário pode conceder a um gerente. */
export const PERMISSOES_EXTRAS = ['EDITAR_LAVOURA'] as const;
export type PermissaoExtra = (typeof PERMISSOES_EXTRAS)[number];

export type Acao =
  | 'ver_propriedade'
  | 'ver_lavoura'
  | 'editar_lavoura'
  | 'editar_propriedade'
  | 'encerrar_safra'
  | 'gerir_equipe'
  | 'ver_historico';

export function pode(perfil: Perfil, extras: readonly string[], acao: Acao): boolean {
  if (perfil === 'PROPRIETARIO') return true;
  if (acao === 'ver_propriedade') return true;
  if (perfil === 'GERENTE') {
    if (acao === 'ver_lavoura') return true;
    if (acao === 'editar_lavoura') return extras.includes('EDITAR_LAVOURA');
  }
  // OPERADOR: só verá os talhões atribuídos, quando houver atribuições (Fase 3).
  return false;
}
