import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const context = vm.createContext({});
vm.runInContext(readFileSync(new URL('../public/extension/panel-lib.js', import.meta.url), 'utf8'), context);
const { runLimited, uniqueNames, dismissItems, restoreItems, selectRange, contentRangeTotal, hasMediaBody } = context;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('never runs more than the limit at the same time', async () => {
  let inFlight = 0;
  let peak = 0;
  const items = Array.from({ length: 20 }, (_, i) => i);
  const results = await runLimited(items, 6, async (item) => {
    inFlight++;
    peak = Math.max(peak, inFlight);
    await sleep(5);
    inFlight--;
    return item * 2;
  });
  assert.equal(peak, 6);
  assert.deepEqual([...results].map((r) => r.value), items.map((i) => i * 2));
});

test('a failing item does not stop the others', async () => {
  const calls = [];
  const results = await runLimited([0, 1, 2, 3, 4], 2, async (item) => {
    calls.push(item);
    if (item === 2) throw new Error('boom');
    return item;
  });
  assert.equal(calls.length, 5);
  assert.equal(results[2].ok, false);
  assert.deepEqual([...results].filter((r) => r.ok).map((r) => r.value), [0, 1, 3, 4]);
});

test('reports each settled item by its index', async () => {
  const settled = [];
  await runLimited(['a', 'b', 'c'], 2, async (item) => {
    await sleep(item === 'a' ? 10 : 1);
    return item;
  }, (index) => settled.push(index));
  assert.equal(settled.length, 3);
  assert.deepEqual([...settled].sort(), [0, 1, 2]);
});

test('duplicate names are numbered in list order', () => {
  assert.deepEqual(uniqueNames(['a.png', 'a.png', 'A.png', 'b']), ['a.png', 'a_2.png', 'A_3.png', 'b']);
  assert.deepEqual(uniqueNames(['x', 'x']), ['x', 'x_2']);
  assert.deepEqual(uniqueNames(['a:b?.png']), ['a_b_.png']);
});

test('cleared items stay hidden, come back when restored', () => {
  const dismissed = new Set();
  const cleared = Object.create(null);
  const items = [
    { url: 'https://a.test/1.png', hash: 'h1', timestamp: 1 },
    { url: 'https://a.test/2.png', hash: 'h2', timestamp: 2 }
  ];

  dismissItems(items, dismissed, cleared);
  assert.deepEqual([...dismissed].sort(), ['h1', 'h2']);
  assert.equal(Object.keys(cleared).length, 2);

  const restored = restoreItems(dismissed, cleared);
  assert.deepEqual([...restored].map((i) => i.url).sort(), items.map((i) => i.url));
  assert.equal(dismissed.size, 0);
  assert.equal(Object.keys(cleared).length, 0);
  assert.equal(restoreItems(dismissed, cleared).length, 0);
});

test('shift range covers the items between anchor and current, in either direction', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual([...selectRange(ids, 'b', 'd')], ['b', 'c', 'd']);
  assert.deepEqual([...selectRange(ids, 'd', 'b')], ['b', 'c', 'd']);
  assert.deepEqual([...selectRange(ids, 'c', 'c')], ['c']);
});

test('shift range falls back to the current item when the anchor is gone', () => {
  assert.deepEqual([...selectRange(['a', 'b', 'c'], 'zz', 'c')], ['c']);
});

test('total size comes from Content-Range, ignoring header name case', () => {
  assert.equal(contentRangeTotal([{ name: 'Content-Type', value: 'video/mp4' }, { name: 'Content-Range', value: 'bytes 0-1023/5242880' }]), 5242880);
  assert.equal(contentRangeTotal([{ name: 'CONTENT-RANGE', value: 'bytes 0-1023/5242880' }]), 5242880);
});

test('no usable total in Content-Range gives 0 so the content size is kept', () => {
  assert.equal(contentRangeTotal([{ name: 'Content-Range', value: 'bytes 0-1023/*' }]), 0);
  assert.equal(contentRangeTotal([{ name: 'Content-Type', value: 'video/mp4' }]), 0);
  assert.equal(contentRangeTotal(undefined), 0);
});

test('only 2xx and 304 responses from http(s) keep their card', () => {
  for (const status of [200, 206, 304]) assert.equal(hasMediaBody('https://a.test/p.jpg', status), true);
  for (const status of [0, undefined, 301, 302, 404, 500]) assert.equal(hasMediaBody('https://a.test/p.jpg', status), false);
});

test('data URIs keep their card whatever the status', () => {
  assert.equal(hasMediaBody('data:image/png;base64,AAAA', 0), true);
  assert.equal(hasMediaBody('data:image/png;base64,AAAA', undefined), true);
});
