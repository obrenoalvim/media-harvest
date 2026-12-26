import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const listener = { addListener() {} };
const context = vm.createContext({ chrome: { runtime: { onMessage: listener, onInstalled: listener } } });
vm.runInContext(readFileSync(new URL('../public/extension/background.js', import.meta.url), 'utf8'), context);
const { sanitizeFilename } = context;

test('adds the extension from the content type, with or without parameters', () => {
  assert.equal(sanitizeFilename('photo', 'image/png'), 'photo.png');
  assert.equal(sanitizeFilename('photo', 'image/svg+xml; charset=utf-8'), 'photo.svg');
  assert.equal(sanitizeFilename('photo', ''), 'photo.bin');
  assert.equal(sanitizeFilename('photo.webp', 'image/png'), 'photo.webp');
});

test('an address that ends in a script extension still opens as media', () => {
  assert.equal(sanitizeFilename('photo.php', 'image/jpeg'), 'photo.php.jpg');
  assert.equal(sanitizeFilename('clip.v2', 'video/mp4'), 'clip.v2.mp4');
  assert.equal(sanitizeFilename('photo.JPG', 'image/webp'), 'photo.JPG');
  assert.equal(sanitizeFilename('photo.php', ''), 'photo.php');
});

test('names are safe on Windows', () => {
  assert.equal(sanitizeFilename('a%2Fb:c?.png'), 'a_b_c_.png');
  assert.equal(sanitizeFilename('con.png'), 'media_con.png');
  const long = sanitizeFilename(`${'a'.repeat(300)}.jpeg`);
  assert.equal(long.length, 180);
  assert.ok(long.endsWith('.jpeg'));
});
