import cookieParser from 'cookie-parser';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { rotasAnexos } from './modules/anexos';
import { rotasAtividades } from './modules/atividades';
import { rotasAuth } from './modules/auth';
import { rotasEquipe } from './modules/equipe';
import { rotasFotos } from './modules/fotos';
import { rotasIndicadores } from './modules/indicadores';
import { rotasLancamentos } from './modules/lancamentos';
import { rotasMapa } from './modules/mapa';
import { rotasMaoDeObra } from './modules/mao-de-obra';
import { rotasMaquinas } from './modules/maquinas';
import { rotasPropriedades } from './modules/propriedades';
import { rotasSafras } from './modules/safras';
import { protegerCsrf } from './shared/auth';
import { db } from './shared/db';
import type { Enviar } from './shared/email';
import { naoEncontrado, tratarErros } from './shared/erros';

export function criarApp({ enviar, limiteAuth = 30 }: { enviar: Enviar; limiteAuth?: number }) {
  const app = express();
  app.set('trust proxy', 'loopback');
  app.use(helmet());
  app.get('/health', async (_req, res) => {
    await db.$queryRaw`SELECT 1`;
    res.json({ status: 'ok' });
  });
  app.use(rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: 'draft-8', legacyHeaders: false }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use('/api', protegerCsrf, rotasAuth(enviar, limiteAuth), rotasEquipe(enviar), rotasPropriedades(), rotasSafras(), rotasLancamentos(), rotasAnexos(), rotasIndicadores(),
    rotasMaoDeObra(), rotasMaquinas(), rotasAtividades(), rotasFotos(), rotasMapa());
  app.use(() => {
    throw naoEncontrado();
  });
  app.use(tratarErros);
  return app;
}
