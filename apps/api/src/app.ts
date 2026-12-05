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
import { rotasGoogle } from './modules/google';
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
import { trocarCodigoNoGoogle, type TrocarCodigo } from './shared/google';
import { ErroApp, naoEncontrado, tratarErros } from './shared/erros';

export function criarApp({ enviar, limiteAuth = 30, buscarJson = buscarJsonHttp, enviarPush = enviarPushReal, trocarCodigo = trocarCodigoNoGoogle }: { enviar: Enviar; limiteAuth?: number; buscarJson?: BuscarJson; enviarPush?: EnviarPush; trocarCodigo?: TrocarCodigo }) {
  const app = express();
  app.set('trust proxy', ['loopback', 'uniquelocal']);
  app.use(helmet());
  app.get('/health', async (_req, res) => {
    await db.$queryRaw`SELECT 1`;
    res.json({ status: 'ok' });
  });
  app.use(rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: 'draft-8', legacyHeaders: false }));
  // Acima de 12 MB o repasse do site corta o corpo, e os leitores abaixo aguardariam para sempre o
  // restante. Recusa já pelo tamanho declarado; até 12 MB, o limite normal de cada leitor responde.
  app.use((req, _res, next) => {
    if (Number(req.get('content-length')) > 12 * 1024 * 1024) {
      req.resume(); // descarta o que ainda chegar, para a resposta alcançar quem está enviando
      throw new ErroApp(413, 'O envio é grande demais. Arquivos podem ter até 10 MB.');
    }
    next();
  });
  // O banco não aceita o caractere nulo: é recusado na entrada, no endereço e no corpo.
  app.use((req, _res, next) => {
    if (req.originalUrl.includes('%00')) throw new ErroApp(400, 'Requisição inválida.');
    next();
  });
  app.use(express.json({
    limit: '100kb',
    reviver: (chave, valor) => {
      if (chave.includes('\0') || (typeof valor === 'string' && valor.includes('\0'))) throw new SyntaxError('caractere nulo');
      return valor;
    },
  }));
  app.use(cookieParser());
  app.use('/api', protegerCsrf, rotasAuth(enviar, limiteAuth), rotasGoogle(trocarCodigo, limiteAuth), rotasEquipe(enviar), rotasPropriedades(), rotasSafras(), rotasLancamentos(), rotasAnexos(), rotasIndicadores(),
    rotasMaoDeObra(), rotasMaquinas(), rotasAtividades(), rotasFotos(), rotasMapa(),
    rotasMercado(buscarJson), rotasAnalise(), rotasRelatorios(), rotasNotificacoes(), rotasPrivacidade(), rotasMensagens(enviarPush), rotasPush());
  app.use(() => {
    throw naoEncontrado();
  });
  app.use(tratarErros);
  return app;
}
