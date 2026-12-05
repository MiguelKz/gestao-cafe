import { fileURLToPath } from 'node:url';

const api = process.env.API_URL ?? 'http://127.0.0.1:4100';

// Segunda barreira contra script injetado: nada carrega de outro site, só os desenhos do mapa.
// 'unsafe-inline' é necessário porque as páginas são geradas prontas, com scripts embutidos.
const dev = process.env.NODE_ENV === 'development';
const satelite = process.env.NEXT_PUBLIC_MAPA_SATELITE_URL;
const origensDoMapa = ['https://tile.openstreetmap.org', satelite && /^https?:\/\/[^/]+/.exec(satelite)?.[0].replace('{s}', '*')]
  .filter(Boolean)
  .join(' ');
const politica = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${origensDoMapa}`,
  `connect-src 'self'${dev ? ' ws:' : ''}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** @type {import('next').NextConfig} */
export default {
  // Não gerar arquivos de instruções para agentes de IA no repositório.
  agentRules: false,
  poweredByHeader: false,
  // O repasse de /api guarda no máximo este tanto do corpo (10 MB se omitido). Precisa ficar acima
  // do limite da API (10 MB), para ela recusar com resposta em vez de esperar o que foi cortado.
  experimental: { agentUpgrade: false, proxyClientMaxBodySize: '12mb' },
  transpilePackages: ['@cafe/shared'],
  turbopack: { root: fileURLToPath(new URL('../..', import.meta.url)) },
  // A API fica na mesma origem do site, então os cookies não atravessam domínios.
  rewrites: async () => [{ source: '/api/:path*', destination: `${api}/api/:path*` }],
  headers: async () => [
    { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
    // Só nas páginas: as respostas de /api já trazem a política da própria API.
    { source: '/((?!api/).*)', headers: [{ key: 'Content-Security-Policy', value: politica }] },
    {
      source: '/:path*',
      headers: [
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        // Links de convite e de senha levam o token na URL: para outros sites vai só a origem.
        // O OpenStreetMap exige a origem para entregar o mapa.
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ],
    },
  ],
};
