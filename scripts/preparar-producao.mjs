// Cria o .env.producao com segredos aleatórios. Complete o domínio e o e-mail antes de subir.
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';

const destino = new URL('../.env.producao', import.meta.url);
if (existsSync(destino)) {
  console.log('.env.producao já existe; nada foi alterado.');
} else {
  writeFileSync(
    destino,
    [
      '# Domínio apontado para este servidor (sem https://)',
      'DOMINIO=',
      'WEB_URL=https://',
      '# Servidor de e-mail, ex.: smtps://usuario:senha@smtp.provedor.com:465',
      'SMTP_URL=',
      'EMAIL_REMETENTE=',
      `POSTGRES_PASSWORD=${randomBytes(24).toString('hex')}`,
      `JWT_SECRET=${randomBytes(48).toString('hex')}`,
      '# Opcional: armazenamento compatível com S3 (vazio: volume local)',
      'S3_ENDPOINT=',
      'S3_BUCKET=',
      'S3_ACCESS_KEY=',
      'S3_SECRET_KEY=',
      'S3_REGION=',
      '',
    ].join('\n'),
    { mode: 0o600 },
  );
  console.log('.env.producao criado. Preencha DOMINIO, WEB_URL, SMTP_URL e EMAIL_REMETENTE.');
}
