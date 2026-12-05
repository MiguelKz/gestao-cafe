import cookieParser from 'cookie-parser';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { rotasAnalise } from './modules/analise';
import { rotasAnexos } from './modules/anexos';
import { rotasAtividades } from './modules/atividades';
import { rotasAuth } from './modules/auth';
import { rotasEquipe } from './modules/equipe';
import { rotasFotos } from './modules/fotos';
import { rotasIndicadores } from './modules/indicadores';
import { rotasLancamentos } from './modules/lancamentos';
import { rotasMapa } from './modules/mapa';
import { rotasMensagens } from './modules/mensagens';
import { rotasMaoDeObra } from './modules/mao-de-obra';
import { rotasMaquinas } from './modules/maquinas';
import { rotasMercado } from './modules/mercado';
import { rotasNotificacoes } from './modules/notificacoes';
import { rotasPrivacidade } from './modules/privacidade';
import { rotasPush } from './modules/push';
import { rotasRelatorios } from './modules/relatorios';
import { rotasPropriedades } from './modules/propriedades';
import { rotasSafras } from './modules/safras';
import { protegerCsrf } from './shared/auth';
import { db } from './shared/db';
import { buscarJsonHttp, type BuscarJson } from './shared/cotacoes';
import type { Enviar } from './shared/email';
import { enviarPushReal, type EnviarPush } from './shared/push';
import { naoEncontrado, tratarErros } from './shared/erros';

export function criarApp({ enviar, limiteAuth = 30, buscarJson = buscarJsonHttp, enviarPush = enviarPushReal }: { enviar: Enviar; limiteAuth?: number; buscarJson?: BuscarJson; enviarPush?: EnviarPush }) {
  const app = express();
  app.set('trust proxy', ['loopback', 'uniquelocal']);
  app.use(helmet());
  app.get('/health', async (_req, res) => {
    await db.$queryRaw`SELECT 1`;
    res.json({ status: 'ok' });
  });
  app.use(rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: 'draft-8', legacyHeaders: false }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use('/api', protegerCsrf, rotasAuth(enviar, limiteAuth), rotasEquipe(enviar), rotasPropriedades(), rotasSafras(), rotasLancamentos(), rotasAnexos(), rotasIndicadores(),
    rotasMaoDeObra(), rotasMaquinas(), rotasAtividades(), rotasFotos(), rotasMapa(),
    rotasMercado(buscarJson), rotasAnalise(), rotasRelatorios(), rotasNotificacoes(), rotasPrivacidade(), rotasMensagens(enviarPush), rotasPush());
  app.use(() => {
    throw naoEncontrado();
  });
  app.use(tratarErros);
  return app;
}
