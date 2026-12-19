'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const origin = 'https://app.test';

function worker(overrides = {}) {
  const handlers = {};
  const deleted = [];
  const self = {
    location: { origin }, clients: { claim() {} },
    addEventListener(type, fn) { handlers[type] = fn; },
  };
  const caches = {
    keys: async () => ['other-app', 'alconote-static-v1.2.3', 'alconote-dynamic-v1.2.3', 'alconote-notes'],
    delete: async key => deleted.push(key),
    match: async () => undefined,
  };
  const context = {
    self, caches, URL, Response, setTimeout, clearTimeout, AbortController,
    Request: class extends Request {
      constructor(url, options) { super(new URL(url, origin), options); }
    },
    ...overrides,
  };
  vm.runInNewContext(read('sw.js'), context);
  function dispatch(type, data = {}) {
    let promise;
    const save = value => { promise = value; };
    handlers[type]({ ...data, waitUntil: save, respondWith: save });
    return promise;
  }
  return { dispatch, deleted, self, caches };
}

test('installation incomplète ou réponse HTML pour un script : activation refusée', async () => {
  const { dispatch, caches } = worker();
  caches.open = async () => ({ addAll: async () => { throw new Error('incomplet'); } });
  await assert.rejects(dispatch('install'), /incomplet/);
  caches.open = async () => ({
    addAll: async requests => assert.ok(requests.every(r => r.cache === 'reload')),
    match: async () => new Response('<html>', { headers: { 'Content-Type': 'text/html' } }),
  });
  await assert.rejects(dispatch('install'), /Script de démarrage invalide/);
});

test('activation ciblée et suppression manuelle limitée aux ressources facultatives', async () => {
  const { dispatch, deleted } = worker();
  await dispatch('activate');
  assert.deepEqual(deleted, ['alconote-static-v1.2.3', 'alconote-dynamic-v1.2.3']);
  await dispatch('message', { data: { type: 'CLEAR_CACHE' } });
  assert.match(deleted[2], /^alconote-dynamic-v/);
  assert.equal(deleted.length, 3);
});

test('raccourcis hors ligne : seul le shell de la version active répond', async () => {
  const { dispatch, caches } = worker();
  caches.match = async (key, options) => {
    assert.equal(key, '/index.html');
    assert.match(options.cacheName, /^alconote-static-v[\d.]+-[a-f0-9]{20}$/);
    return new Response('AlcoNote');
  };
  for (const { url } of JSON.parse(read('manifest.json')).shortcuts) {
    const request = { url: origin + url, method: 'GET', mode: 'navigate', headers: new Headers() };
    assert.equal(await (await dispatch('fetch', { request })).text(), 'AlcoNote');
  }
});

test('aucune interception des données privées ou domaines non autorisés', () => {
  const { dispatch } = worker();
  for (const url of [
    'https://example.supabase.co/rest/v1/drinks',
    'https://nominatim.openstreetmap.org/reverse?lat=1&lon=2',
    'https://example.test/?url=world.openfoodfacts.org',
    origin + '/api/private',
  ]) assert.equal(dispatch('fetch', { request: new Request(url) }), undefined);
  const request = new Request(origin + '/index.html', { headers: { Authorization: 'test' } });
  assert.equal(dispatch('fetch', { request }), undefined);
});

test('produit : réseau prioritaire, repli sur 503, quota sans perte de la réponse', async () => {
  let response = new Response('', { status: 503 });
  const { dispatch, caches } = worker({ fetch: async () => response });
  const request = new Request('https://world.openfoodfacts.org/api/v0/product/12345678.json');
  caches.match = async () => new Response('en cache');
  assert.equal(await (await dispatch('fetch', { request })).text(), 'en cache');
  let writes = 0;
  caches.open = async () => ({ put() { writes++; throw new Error('quota'); } });
  for (const status of [0, 1]) {
    response = Response.json({ status, product: {} });
    assert.equal((await (await dispatch('fetch', { request })).json()).status, status);
    assert.equal(writes, status);
  }
});

test('mise à jour : aucun rechargement sans accord, un seul après acceptation', async () => {
  for (const accepted of [false, true]) {
    let reloads = 0;
    let skips = 0;
    let change;
    const reg = {
      waiting: { postMessage(msg) { assert.equal(msg.type, 'SKIP_WAITING'); skips++; } },
      addEventListener() {},
    };
    const serviceWorker = {
      controller: {}, ready: Promise.resolve(reg), register: async () => reg,
      addEventListener(type, cb) { if (type === 'controllerchange') change = cb; },
    };
    vm.runInNewContext(read('js/pwa.js'), {
      navigator: { serviceWorker }, location: { reload() { reloads++; } },
      Confirm: { available: () => true, ask: async () => accepted },
      document: { getElementById: () => ({}), querySelector: () => null, addEventListener() {} },
      window: { addEventListener() {} }, setInterval() {}, console,
    });
    change();
    assert.equal(reloads, 0);
    await new Promise(resolve => setImmediate(resolve));
    change();
    change();
    assert.equal(skips, Number(accepted));
    assert.equal(reloads, Number(accepted));
  }
});

test('manifeste : dimensions PNG réelles et icônes séparées', () => {
  const manifest = JSON.parse(read('manifest.json'));
  for (const purpose of ['maskable', 'any']) {
    assert.ok(manifest.icons.some(icon => icon.sizes === '512x512' && icon.purpose === purpose));
  }
  assert.equal(manifest.id, manifest.start_url);
  assert.equal(manifest.scope, '/');
  for (const { src, sizes } of manifest.icons) {
    const png = fs.readFileSync(path.join(root, src));
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), sizes);
  }
});

test('scanner fermé pendant la permission puis rouvert : aucune caméra ou écoute résiduelle', async () => {
  const callbacks = [];
  const listeners = new Set();
  let starts = 0;
  const window = {};
  const listen = fn => listeners.add(fn);
  const remove = fn => listeners.delete(fn);
  vm.runInNewContext(read('js/scanner/camera-scanner.js'), {
    window, navigator: {}, console, setTimeout, clearTimeout,
    document: { getElementById: () => ({}), querySelectorAll: () => [] },
    Quagga: {
      init(config, cb) { callbacks.push(cb); }, start() { starts++; }, stop() {},
      onDetected: listen, onProcessed: listen, offDetected: remove, offProcessed: remove,
    },
  });
  const cam = window.cameraScanner;
  const first = cam.start();
  await new Promise(resolve => setImmediate(resolve));
  cam.stop();
  const second = cam.start();
  callbacks.shift()(null);
  await first;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(starts, 0);
  callbacks.shift()(null);
  await second;
  assert.equal(starts, 1);
  assert.equal(listeners.size, 2);
  cam.stop();
  assert.equal(listeners.size, 0);
  assert.equal(cam.isScanning, false);
});

test('lookup UPC : virgule décimale, bornes et code transmis comme valeur unique', async () => {
  const window = {};
  const urls = [];
  vm.runInNewContext(read('js/scanner/product-lookup.js'), {
    window, AbortController, setTimeout, clearTimeout, console,
    fetch: async url => {
      urls.push(url);
      return Response.json(urls.length === 1 ? { status: 0 } : { items: [{ title: 'Vin 12,5 %' }] });
    },
  });
  const result = await window.productLookup.lookup('123&other=1');
  assert.equal(result.alcoholContent, 12.5);
  assert.equal(window.productLookup._extractAlcoholFromTitle('150%'), null);
  assert.equal(new URL(urls[1]).searchParams.get('upc'), '123&other=1');
  assert.equal(new URL(urls[1]).searchParams.has('other'), false);
});
