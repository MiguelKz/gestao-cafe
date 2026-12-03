import { createHash, randomBytes } from 'node:crypto';

export const novoToken = () => randomBytes(32).toString('base64url');
/** Só o hash vai para o banco: um vazamento não expõe links nem sessões válidas. */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
