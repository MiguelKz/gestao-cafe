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
    {
      source: '/:path*',
      headers: [
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        // Links de convite e de senha levam o token na URL.
        { key: 'Referrer-Policy', value: 'no-referrer' },
      ],
    },
  ],
};
