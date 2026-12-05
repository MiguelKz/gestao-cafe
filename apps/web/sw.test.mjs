// Confere que a instalação do aplicativo de campo guarda todos os arquivos da página.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

test('o service worker guarda todos os scripts e estilos da página', async () => {
  const html = [
    '<link rel="stylesheet" href="/_next/static/chunks/3hsidtgpsi_x5.css"/>',
    '<script src="/_next/static/chunks/31r1mlm7oxtix.js" async=""></script>',
    '<script src="/_next/static/chunks/turbopack-s~s.s.js"></script>',
    '<script>self.__next_f.push([1,"[\\"static/chunks/aaa-s.js\\"]"])</script>',
  ].join('');
  const guardados = [];
  let instalar;
  const contexto = {
    self: { addEventListener: (nome, f) => nome === 'install' && (instalar = f), skipWaiting: async () => {} },
    caches: { open: async () => ({ put: async () => {}, addAll: async (l) => guardados.push(...l) }) },
    fetch: async () => ({ ok: true, clone: () => ({}), text: async () => html }),
  };
  vm.runInNewContext(readFileSync(new URL('./public/sw.js', import.meta.url), 'utf8'), contexto);
  let espera;
  instalar({ waitUntil: (p) => (espera = p) });
  await espera;
  for (const arquivo of [
    '/_next/static/chunks/3hsidtgpsi_x5.css',
    '/_next/static/chunks/31r1mlm7oxtix.js',
    '/_next/static/chunks/turbopack-s~s.s.js',
    '/_next/static/chunks/aaa-s.js',
    '/manifest.webmanifest',
  ]) {
    assert.ok(guardados.includes(arquivo), `faltou ${arquivo}`);
  }
});

function carregar(extra) {
  const ouvintes = {};
  const contexto = { URL, location: { origin: 'https://fazenda.test' }, ...extra };
  contexto.self = { addEventListener: (nome, f) => (ouvintes[nome] = f), ...extra.self };
  vm.runInNewContext(readFileSync(new URL('./public/sw.js', import.meta.url), 'utf8'), contexto);
  return async (nome, evento) => {
    let espera;
    ouvintes[nome]({ ...evento, waitUntil: (p) => (espera = p) });
    await espera;
  };
}

test('o push vira uma notificação com o destino da conversa', async () => {
  const mostradas = [];
  const disparar = carregar({ self: { registration: { showNotification: async (titulo, opcoes) => mostradas.push({ titulo, ...opcoes }) } } });
  const aviso = { titulo: 'João · Sítio', corpo: 'Acabou o adubo', url: '/mensagens?com=1', etiqueta: 'conversa-1' };
  await disparar('push', { data: { json: () => aviso } });
  assert.equal(mostradas.length, 1);
  assert.equal(mostradas[0].titulo, 'João · Sítio');
  assert.equal(mostradas[0].body, 'Acabou o adubo');
  assert.equal(mostradas[0].tag, 'conversa-1');
  assert.equal(mostradas[0].data.url, '/mensagens?com=1');
});

test('o toque na notificação abre apenas telas do próprio sistema', async () => {
  const abertas = [];
  const disparar = carregar({ self: { clients: { matchAll: async () => [], openWindow: async (u) => abertas.push(u) } } });
  const tocar = (url) => disparar('notificationclick', { notification: { close: () => {}, data: { url } } });
  await tocar('/mensagens?com=1');
  await tocar('https://outro.test/golpe');
  await tocar('//outro.test/golpe');
  assert.deepEqual(abertas, ['https://fazenda.test/mensagens?com=1']);
});
