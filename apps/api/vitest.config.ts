import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';
import './src/shared/carregar-env';

// Os testes usam um banco separado, apagado a cada execução.
const url = new URL(process.env.DATABASE_URL ?? 'postgresql://cafe:cafe@127.0.0.1:5440/cafe');
url.pathname = '/cafe_teste';
process.env.DATABASE_URL = url.toString();
process.env.WEB_URL = 'http://localhost:3100';

export default defineConfig({
  test: {
    env: {
      DATABASE_URL: url.toString(),
      WEB_URL: 'http://localhost:3100',
      UPLOAD_DIR: join(tmpdir(), 'gestao-cafe-testes'),
      EXIGIR_EMAIL_CONFIRMADO: 'nao',
    },
    globalSetup: './tests/preparar-banco.ts',
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
