import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Gestão do Café — Campo',
    short_name: 'Café Campo',
    description: 'Atividades da lavoura, mesmo sem internet',
    start_url: '/campo',
    scope: '/',
    display: 'standalone',
    background_color: '#f5f6f5',
    theme_color: '#1f5c3d',
    lang: 'pt-BR',
    icons: [192, 512].map((t) => ({ src: `/icone-${t}.png`, sizes: `${t}x${t}`, type: 'image/png', purpose: 'any' })),
  };
}
