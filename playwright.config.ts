import { defineConfig } from '@playwright/test';
import './apps/api/src/shared/carregar-env';

// Banco separado, apagado a cada execução.
const banco = new URL(process.env.DATABASE_URL!);
banco.pathname = '/cafe_e2e';
const env = { DATABASE_URL: banco.toString(), EXIGIR_EMAIL_CONFIRMADO: 'nao', WEB_URL: 'http://localhost:3100', UPLOAD_DIR: 'uploads/e2e' };

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use_: undefined,
  // Usa um navegador já instalado; nada é baixado. Troque por "chrome" se preferir.
  use: { actionTimeout: 15_000, baseURL: 'http://localhost:3100', channel: process.env.E2E_NAVEGADOR ?? 'msedge', locale: 'pt-BR', trace: 'retain-on-failure' },
  webServer: [
    { command: 'node e2e/preparar.mjs && npm start -w apps/api', url: 'http://127.0.0.1:4100/health', env, reuseExistingServer: false },
    { command: 'npm run start -w apps/web', url: 'http://localhost:3100/entrar', reuseExistingServer: false },
  ],
});
