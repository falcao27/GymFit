import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const sw = read('sw.js');
const js = readdirSync(new URL('..', import.meta.url)).filter((f) => f.endsWith('.js') && f !== 'sw.js');

test('tudo que o app carrega está guardado para abrir sem internet', () => {
  const shell = sw.slice(sw.indexOf('SHELL = ['), sw.indexOf('];'));
  for (const f of js) assert.ok(shell.includes(`'./${f}'`), `falta ./${f} no SHELL do sw.js`);
  for (const [, f] of read('index.html').matchAll(/(?:src|href)="([\w./-]+\.(?:js|css|svg|json))"/g)) assert.ok(shell.includes(`'./${f}'`), f);
});

test('a versão do Firebase no sw.js é a mesma do app', () => {
  const base = sw.match(/FIREBASE = '([^']+)'/)[1];
  const files = sw.match(/FB_FILES = \[([^\]]+)\]/)[1];
  assert.ok(base.includes(sw.match(/FB_CACHE = 'firebase-([^']+)'/)[1]));
  const used = js.flatMap((f) => [...read(f).matchAll(/from 'https:\/\/www\.gstatic\.com\/([^']+)'/g)].map((m) => m[1]));
  assert.ok(used.length > 0);
  for (const u of used) { const full = 'https://www.gstatic.com/' + u; assert.ok(full.startsWith(base) && files.includes(`'${full.slice(base.length)}'`), full); }
});
