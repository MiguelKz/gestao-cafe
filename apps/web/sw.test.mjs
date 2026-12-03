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
