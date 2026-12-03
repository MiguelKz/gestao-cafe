import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Variáveis já definidas no ambiente têm prioridade sobre o .env.
const arquivo = fileURLToPath(new URL('../../../../.env', import.meta.url));
if (existsSync(arquivo)) process.loadEnvFile(arquivo);
