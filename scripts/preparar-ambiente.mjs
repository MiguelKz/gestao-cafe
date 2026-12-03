// Cria o .env local com segredos aleatórios. Não sobrescreve um .env existente.
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';

const destino = new URL('../.env', import.meta.url);
if (existsSync(destino)) {
  console.log('.env já existe; nada foi alterado.');
} else {
  const senhaBanco = randomBytes(18).toString('hex');
  writeFileSync(
    destino,
    [
      `POSTGRES_PASSWORD=${senhaBanco}`,
      `DATABASE_URL=postgresql://cafe:${senhaBanco}@127.0.0.1:5440/cafe`,
      `JWT_SECRET=${randomBytes(48).toString('hex')}`,
      'API_PORT=4100',
      'WEB_URL=http://localhost:3100',
      'SMTP_URL=smtp://127.0.0.1:1035',
      'EMAIL_REMETENTE=nao-responda@gestao-cafe.test',
      `DEMO_SENHA=${randomBytes(9).toString('base64url')}`,
      '',
    ].join('\n'),
  );
  console.log('.env criado. A senha das contas de demonstração está em DEMO_SENHA.');
}
