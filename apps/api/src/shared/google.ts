/** Troca o código devolvido pelo Google pelo documento de identidade (OpenID Connect). */
export interface TrocaDeCodigo {
  codigo: string;
  verificador: string;
  clientId: string;
  clientSecret: string;
  retorno: string;
}

export type TrocarCodigo = (t: TrocaDeCodigo) => Promise<string>;

export const trocarCodigoNoGoogle: TrocarCodigo = async (t) => {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: t.codigo,
      code_verifier: t.verificador,
      client_id: t.clientId,
      client_secret: t.clientSecret,
      redirect_uri: t.retorno,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const dados = (await r.json().catch(() => null)) as { id_token?: string; error?: string } | null;
  if (!r.ok || !dados?.id_token) throw new Error(`Google respondeu ${r.status} ${dados?.error ?? ''}`);
  return dados.id_token;
};
