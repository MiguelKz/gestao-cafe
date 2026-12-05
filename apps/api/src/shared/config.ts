import { fileURLToPath } from 'node:url';
import './carregar-env';

function obrigatoria(nome: string): string {
  const valor = process.env[nome];
  if (!valor) throw new Error(`Variável de ambiente ${nome} não definida. Rode "npm run preparar".`);
  return valor;
}

const jwtSecret = obrigatoria('JWT_SECRET');
if (jwtSecret.length < 32) throw new Error('JWT_SECRET precisa ter ao menos 32 caracteres.');

export const config = {
  databaseUrl: obrigatoria('DATABASE_URL'),
  jwtSecret,
  porta: Number(process.env.API_PORT ?? 4100),
  webUrl: (process.env.WEB_URL ?? 'http://localhost:3100').replace(/\/$/, ''),
  smtpUrl: process.env.SMTP_URL ?? 'smtp://127.0.0.1:1035',
  remetente: process.env.EMAIL_REMETENTE ?? 'nao-responda@gestao-cafe.test',
  pastaAnexos: process.env.UPLOAD_DIR ?? fileURLToPath(new URL('../../../../uploads', import.meta.url)),
  /** Em produção, contas novas só usam o sistema depois de confirmar o e-mail. */
  exigirEmailConfirmado: (process.env.EXIGIR_EMAIL_CONFIRMADO ?? (process.env.NODE_ENV === 'production' ? 'sim' : 'nao')) === 'sim',
  /** Espaço total para anexos e fotos de cada proprietário. */
  cotaArquivos: (Number(process.env.COTA_ARQUIVOS_MB) || 2048) * 1024 * 1024,
  /** "Entrar com Google" só aparece com as duas variáveis definidas. */
  google:
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET }
      : null,
  s3: process.env.S3_BUCKET
    ? {
        endpoint: obrigatoria('S3_ENDPOINT'),
        bucket: process.env.S3_BUCKET,
        accessKey: obrigatoria('S3_ACCESS_KEY'),
        secretKey: obrigatoria('S3_SECRET_KEY'),
        region: process.env.S3_REGION || 'us-east-1',
      }
    : null,
  /** Opcional: sem isto, as chaves são criadas e guardadas no banco. */
  vapid:
    process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
      ? { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY }
      : null,
  producao: process.env.NODE_ENV === 'production',
};
