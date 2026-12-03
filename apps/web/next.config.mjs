import { fileURLToPath } from 'node:url';

const api = process.env.API_URL ?? 'http://127.0.0.1:4100';

/** @type {import('next').NextConfig} */
export default {
  // Não gerar arquivos de instruções para agentes de IA no repositório.
  agentRules: false,
  experimental: { agentUpgrade: false },
  transpilePackages: ['@cafe/shared'],
  turbopack: { root: fileURLToPath(new URL('../..', import.meta.url)) },
  // A API fica na mesma origem do site, então os cookies não atravessam domínios.
  rewrites: async () => [{ source: '/api/:path*', destination: `${api}/api/:path*` }],
  headers: async () => [
    { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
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
