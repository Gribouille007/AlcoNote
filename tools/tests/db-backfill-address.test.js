// Rattrapage des adresses : une requête Nominatim par LIEU. Dix verres au même
// bar envoyaient dix fois la même position, une seconde d'écart entre deux.
'use strict';
require('fake-indexeddb/auto');
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { installStubs, loadDist, ROOT } = require('./helpers/stub-globals');

installStubs();
global.Dexie = require('dexie');
require(path.join(ROOT, 'js', 'database.js'));
loadDist('shared', 'data');
const dbm = global.window.dbManager;

test('même bar : une seule requête, toutes les boissons reçoivent l’adresse', async () => {
  await dbm.db.open();
  await new Promise((r) => setTimeout(r, 80)); // réglages par défaut, non attendus
  const at = (latitude, longitude) => ({ latitude, longitude, address: null });
  const row = (i, location) => ({ uid: `d${i}`, name: 'Bière', category: 'Bière', quantity: 25, unit: 'cL',
    quantityInCL: 25, alcoholContent: 5, date: '2026-03-01', time: '21:00', location });
  await dbm.db.drinks.bulkAdd([
    ...Array.from({ length: 10 }, (_, i) => row(i, at(10.00001 + i * 1e-6, 20))),
    row('loin', at(11, 20)),
  ]);
  const asked = [];
  const real = global.fetch;
  global.fetch = async (url) => {
    asked.push(new URL(url).searchParams.get('lat'));
    return { ok: true, json: async () => ({ address: { road: 'Rue Fictive', city: 'Ville' } }) };
  };
  try { await global.window.backfillMissingAddresses({ cap: 2, spacingMs: 0 }); }
  finally { global.fetch = real; }
  assert.equal(asked.length, 2, `positions demandées : ${asked.join(', ')}`);
  const rows = await dbm.db.drinks.toArray();
  assert.deepEqual([...new Set(rows.map((d) => d.location.address))], ['Rue Fictive, Ville']);
  assert.equal(rows[9].location.latitude, 10.00001 + 9e-6, 'chaque boisson garde sa position exacte');
});
