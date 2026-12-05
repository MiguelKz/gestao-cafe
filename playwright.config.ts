import { defineConfig } from '@playwright/test';
import './apps/api/src/shared/carregar-env';

// Banco separado, apagado a cada execução.
const banco = new URL(process.env.DATABASE_URL!);
banco.pathname = '/cafe_e2e';
// E2E_PORTA permite rodar com a 3100 ocupada pelo `npm run dev`.
const porta = Number(process.env.E2E_PORTA ?? 3100);
const site = `http://localhost:${porta}`;
const env = { DATABASE_URL: banco.toString(), EXIGIR_EMAIL_CONFIRMADO: 'nao', WEB_URL: site, UPLOAD_DIR: 'uploads/e2e' };

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  // Usa um navegador já instalado; nada é baixado. Troque por "chrome" se preferir.
  use: { actionTimeout: 15_000, baseURL: site, channel: process.env.E2E_NAVEGADOR ?? 'msedge', locale: 'pt-BR', trace: 'retain-on-failure' },
  webServer: [
    { command: 'node e2e/preparar.mjs && npm start -w apps/api', url: 'http://127.0.0.1:4100/health', env, reuseExistingServer: false },
    { command: `npm exec -w apps/web -- next start -p ${porta}`, url: `${site}/entrar`, reuseExistingServer: false },
  ],
});
