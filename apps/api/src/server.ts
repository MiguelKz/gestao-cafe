import { criarApp } from './app';
import { config } from './shared/config';
import { criarEnvioSmtp } from './shared/email';
import { enviarResumos } from './shared/resumo';

const enviar = criarEnvioSmtp();
const resumos = () => enviarResumos(enviar).catch((erro) => console.error('Resumo diário:', erro.message));
setInterval(resumos, 15 * 60_000);

// Só escuta localmente: o acesso passa pelo servidor web, que repassa /api.
criarApp({ enviar }).listen(config.porta, process.env.API_HOST ?? '127.0.0.1', () => {
  console.log(`API em http://localhost:${config.porta}`);
});
