import assert from 'node:assert/strict';
import { test } from 'node:test';
import { destinoSeguro } from './src/lib/destino.ts';

test('mantém caminhos internos', () => {
  assert.equal(destinoSeguro('/convite?token=abc'), '/convite?token=abc');
  assert.equal(destinoSeguro('/propriedades/1#mapa'), '/propriedades/1#mapa');
});

test('recusa tudo que levaria a outro site', () => {
  const ruins = [null, '', 'https://outro.site', '//outro.site', '/\\outro.site', '/\t/outro.site', '/\n/outro.site',
    '/\r/outro.site', '/.//outro.site', '/..//outro.site', 'javascript:alert(1)'];
  for (const valor of ruins) assert.equal(destinoSeguro(valor), '/propriedades', JSON.stringify(valor));
});
