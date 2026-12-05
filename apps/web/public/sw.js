// Mantém o aplicativo de campo abrindo sem internet e mostra as notificações.
// Dados da API nunca são guardados aqui.
const CACHE = 'campo-v3';

async function guardarAplicativo() {
  const cache = await caches.open(CACHE);
  const pagina = await fetch('/campo', { cache: 'no-store' });
  if (!pagina.ok) throw new Error('Página indisponível');
  await cache.put('/campo', pagina.clone());
  const arquivos = new Set(['/manifest.webmanifest', '/icone-192.png', '/icone-512.png']);
  for (const [caminho] of (await pagina.text()).matchAll(/static\/[A-Za-z0-9_.~/-]+\.(?:js|css|woff2)/g)) {
    arquivos.add(`/_next/${caminho}`);
  }
  // Tudo ou nada: com um arquivo faltando o aplicativo não abriria sem internet,
  // então a instalação falha e o navegador tenta de novo depois.
  await cache.addAll([...arquivos]);
}

self.addEventListener('install', (e) => e.waitUntil(guardarAplicativo().then(() => self.skipWaiting())));

self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  ),
);

self.addEventListener('push', (e) => {
  const aviso = e.data?.json();
  if (!aviso) return;
  e.waitUntil(
    self.registration.showNotification(aviso.titulo, {
      body: aviso.corpo,
      icon: '/icone-192.png',
      tag: aviso.etiqueta,
      // Outra mensagem na mesma conversa volta a tocar.
      renotify: true,
      data: { url: aviso.url },
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const destino = new URL(e.notification.data?.url ?? '/mensagens', location.origin);
  // Só abre telas do próprio sistema.
  if (destino.origin !== location.origin) return;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((janelas) => {
      const aberta = janelas.find((j) => j.url === destino.href);
      return aberta ? aberta.focus() : self.clients.openWindow(destino.href);
    }),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

  const guardar = async (chave, resposta) => {
    if (resposta.ok) await (await caches.open(CACHE)).put(chave, resposta.clone());
    return resposta;
  };

  if (e.request.mode === 'navigate' && url.pathname === '/campo') {
    // Rede primeiro, para receber atualizações; sem rede (ou com o servidor fora), a cópia guardada.
    e.respondWith(
      fetch(e.request)
        .then((r) => (r.ok ? guardar('/campo', r) : Promise.reject(new Error(String(r.status)))))
        .catch(() => caches.match('/campo')),
    );
  } else if (url.pathname.startsWith('/_next/static/') || /^\/(icone-\d+\.png|manifest\.webmanifest)$/.test(url.pathname)) {
    // Arquivos com nome versionado não mudam: o cache vale.
    e.respondWith(caches.match(e.request).then((c) => c ?? fetch(e.request).then((r) => guardar(e.request, r))));
  }
});
