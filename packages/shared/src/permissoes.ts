export const PERFIS = ['PROPRIETARIO', 'GERENTE', 'OPERADOR'] as const;
export type Perfil = (typeof PERFIS)[number];

/** Permissões que o proprietário pode conceder a um gerente. */
export const PERMISSOES_EXTRAS = ['EDITAR_LAVOURA', 'EDITAR_OPERACAO', 'VER_FINANCEIRO', 'EDITAR_FINANCEIRO'] as const;
export type PermissaoExtra = (typeof PERMISSOES_EXTRAS)[number];

export type Acao =
  | 'ver_propriedade'
  | 'ver_lavoura'
  | 'editar_lavoura'
  | 'editar_propriedade'
  | 'encerrar_safra'
  | 'gerir_equipe'
  | 'ver_historico'
  | 'ver_financeiro'
  | 'editar_financeiro'
  | 'ver_operacao'
  | 'editar_operacao'
  /** Área do próprio trabalhador: só o que é dele. */
  | 'campo';

export function pode(perfil: Perfil, extras: readonly string[], acao: Acao): boolean {
  if (perfil === 'PROPRIETARIO') return true;
  if (acao === 'ver_propriedade' || acao === 'campo') return true;
  if (perfil === 'GERENTE') {
    if (acao === 'ver_lavoura' || acao === 'ver_operacao') return true;
    if (acao === 'editar_operacao') return extras.includes('EDITAR_OPERACAO');
    if (acao === 'editar_lavoura') return extras.includes('EDITAR_LAVOURA');
    // Financeiro é fechado para o gerente, salvo liberação.
    if (acao === 'editar_financeiro') return extras.includes('EDITAR_FINANCEIRO');
    if (acao === 'ver_financeiro') return extras.includes('VER_FINANCEIRO') || extras.includes('EDITAR_FINANCEIRO');
  }
  // OPERADOR: só verá os talhões atribuídos, quando houver atribuições (Fase 3).
  return false;
}
