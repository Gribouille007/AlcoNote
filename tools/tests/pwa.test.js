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
      window: { addEventListener() {} }, setInterval() {}, console, t: (k) => k,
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

test('lecture locale EAN-13, EAN-8 et UPC-A dans les deux sens, contrôle des chiffres', () => {
  const window = {};
  vm.runInNewContext(read('js/scanner/camera-scanner.js'), { window });
  const reader = window.retailBarcode;
  // Symboles de référence générés indépendamment du lecteur.
  for (const [code, bars] of [
    ['4006381333931', '10100011010100111010111101111010001001011001101010100001010000101000010111010010000101100110101'],
    ['96385074', '1010001011010111101111010110111010101001110111001010001001011100101'],
    ['0036000291452', '10100011010111101010111100011010001101000110101010110110011101001100110101110010011101101100101'],
  ]) {
    const line = [...'0000000000' + bars + '0000000000'].flatMap((bit, i) =>
      Array(4).fill((bit === '1' ? 16 : 130) + i));
    assert.equal(reader.readLine(line), code);
    assert.equal(reader.readLine(line.reverse()), code);
    assert.equal(reader.valid(code.slice(0, -1) + '0'), false);
  }
  assert.equal(reader.expandUpce('04252614'), '042100005264');
  assert.equal(reader.readLine(Array(500).fill(127)), null);
  assert.equal(reader.valid('00000000'), false);
});

test('scanner fermé pendant la permission puis rouvert : aucune caméra ou écoute résiduelle', async () => {
  const pending = [];
  const window = {};
  vm.runInNewContext(read('js/scanner/camera-scanner.js'), {
    window, DOMException, setTimeout, clearTimeout,
    navigator: { mediaDevices: { getUserMedia: () => new Promise(resolve => pending.push(resolve)) } },
    document: { createElement: () => ({ getContext: () => ({}) }) },
  });
  const stream = () => {
    const track = { stopped: false, stop() { this.stopped = true; } };
    return { track, getTracks: () => [track], getVideoTracks: () => [track] };
  };
  const cam = window.cameraScanner;
  const video = { play: async () => {}, readyState: 0 };
  const first = cam.start(video);
  cam.stop();
  const second = cam.start(video);
  const stale = stream(), live = stream();
  pending[1](live);
  await second;
  pending[0](stale);
  await first;
  assert.equal(stale.track.stopped, true);
  assert.equal(video.srcObject, live);
  assert.equal(cam.isScanning, true);
  cam.stop();
  assert.equal(live.track.stopped, true);
  assert.equal(live.track.onended, null);
  assert.equal(video.srcObject, null);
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

test('fiche produit — marque conservée, degré explicite ou absent et interruption des requêtes', async () => {
  const window = {};
  let calls = 0;
  vm.runInNewContext(read('js/scanner/product-lookup.js'), {
    window, AbortController, setTimeout, clearTimeout,
    fetch: async (url, { signal }) => {
      calls++;
      if (calls === 1) return Response.json({ status: 1, product: {
        product_name_fr: 'Domaine Test Rouge 75 cl', brands: 'Domaine Test',
        categories: 'Vins rouges', nutriments: { alcohol_value: '12,5', alcohol_unit: '% vol' },
      } });
      return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    },
  });
  const lookup = window.productLookup;
  const product = await lookup.lookup('4006381333931');
  assert.equal(product.name, 'Domaine Test Rouge');
  assert.equal(product.category, 'Vin');
  assert.equal(product.alcoholContent, 12.5);
  assert.equal(lookup._extractAlcoholFromTitle('100 % jus'), null);
  assert.equal(lookup._extractAlcoholFromTitle('Bière 30 % de réduction'), null);
  assert.equal(lookup._extractAlcoholFromTitle('Bière 0,0 %'), 0);
  assert.equal(lookup._extractAlcoholContent({ nutriments: { alcohol_value: 6, alcohol_unit: 'g' } }), null);
  const controller = new AbortController();
  const next = lookup.lookup('96385074', controller.signal);
  controller.abort();
  await next;
  assert.equal(calls, 2, 'annulation sans appel au service suivant');
});

test('caméra — deux lecteurs sur une même image ne suffisent pas à confirmer', async () => {
  const window = {
    BarcodeDetector: class {
      async detect() { return [{ format: 'upc_a', rawValue: '036000291452' }]; }
    },
  };
  let nextFrame;
  const canvas = { getContext: () => ({ drawImage() {} }) };
  vm.runInNewContext(read('js/scanner/camera-scanner.js'), {
    window, document: { createElement: () => canvas },
    setTimeout(fn) { nextFrame = fn; }, clearTimeout() {},
  });
  const reader = window.cameraScanner;
  const results = [];
  reader.onBarcodeConfirmed = code => results.push(code);
  const video = { currentTime: 1, readyState: 3, videoWidth: 640, videoHeight: 480, clientWidth: 300, clientHeight: 300 };
  reader.session = { video };
  window.retailBarcode.readFrame = () => '0036000291452';
  reader.scanFrames(reader.session, assert.fail);
  await new Promise(resolve => setImmediate(resolve));
  nextFrame();
  assert.deepEqual(results, []);
  video.currentTime = 1.2;
  nextFrame();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(results, ['0036000291452']);
  assert.equal(reader.session, null);
});

test('UPC-E : les quatre règles d’abréviation du fabricant (GS1)', () => {
  const window = {};
  vm.runInNewContext(read('js/scanner/camera-scanner.js'), { window });
  // Développées à la main d'après la règle, clé de contrôle comprise.
  for (const [short, full] of [
    ['04252614', '042100005264'], ['01234531', '012300000451'],
    ['01234543', '012340000053'], ['01234565', '012345000065'],
  ]) assert.equal(window.retailBarcode.expandUpce(short), full);
  assert.equal(window.retailBarcode.expandUpce('01234532'), null, 'clé fausse');
});

test('catalogue : le second service prend le relais ; « indisponible » seulement en cas de panne', async () => {
  const lookup = async (first, second) => {
    const window = {};
    vm.runInNewContext(read('js/scanner/product-lookup.js'), {
      window, AbortController, setTimeout, clearTimeout,
      fetch: async (url) => (url.includes('openfoodfacts') ? first() : second()),
    });
    return window.productLookup.lookup('96385074');
  };
  const down = () => new Response('', { status: 500 }), absent = () => new Response('', { status: 404 });
  const found = await lookup(down, () => Response.json({ items: [{ title: 'Test Vodka 70 cl 40% vol' }] }));
  assert.deepEqual([found.source, found.name, found.category, found.alcoholContent],
    ['upcitemdb', 'Test Vodka', 'Spiritueux', 40]);
  const broken = await lookup(down, down);
  assert.deepEqual([broken.source, broken.unavailable, broken.alcoholContent], ['unknown', true, null]);
  const unknown = await lookup(absent, absent);
  assert.deepEqual([unknown.source, unknown.unavailable], ['unknown', false]);
});
