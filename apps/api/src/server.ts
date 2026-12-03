import { criarApp } from './app';
import { config } from './shared/config';
import { criarEnvioSmtp } from './shared/email';

// Só escuta localmente: o acesso passa pelo servidor web, que repassa /api.
criarApp({ enviar: criarEnvioSmtp() }).listen(config.porta, process.env.API_HOST ?? '127.0.0.1', () => {
  console.log(`API em http://localhost:${config.porta}`);
});
