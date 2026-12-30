// Supprimer une catégorie en déplaçant ses boissons : tout ou rien, et sans
// relire tout le journal pour chaque boisson (88 s mesurées dans Chromium pour
// 500 boissons sur 2 000, app figée).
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
const w = global.window;
const N = 60;
const names = async () => (await dbm.db.categories.toArray()).map((c) => c.name).sort();
const countIn = async (cat) => (await dbm.db.drinks.toArray()).filter((d) => d.category === cat).length;
const cached = async (cat) => (await dbm.getCategoryByName(cat)).drinkCount;
let rhum;

test.before(async () => {
  await dbm.db.open();
  await new Promise((r) => setTimeout(r, 80)); // réglages par défaut, non attendus
  rhum = await dbm.addCategory({ name: 'Rhum' });
  await dbm.addCategory({ name: 'Autre' });
  await w.setCategoryIcon(rhum.id, 'Vin');
  await w.setCategoryColor(rhum.id, 120);
  await dbm.db.drinks.bulkAdd(Array.from({ length: N }, (_, i) => ({ uid: `r${i}`, name: 'Rhum X', category: 'Rhum',
    quantity: 4, unit: 'cL', quantityInCL: 4, alcoholContent: 40, date: '2026-03-01', time: '21:00' })));
  await dbm.updateCategoryDrinkCount('Rhum');
});

test('interrompue au milieu : aucune boisson déplacée, la catégorie reste', async () => {
  const real = dbm.updateDrink;
  let n = 0;
  dbm.updateDrink = function (...a) { return ++n > N / 2 ? Promise.reject(new Error('interrompu')) : real.apply(this, a); };
  try { await assert.rejects(w.deleteCategory(rhum.id, { reassignTo: 'Autre' }), /interrompu/); }
  finally { delete dbm.updateDrink; }
  assert.equal(await countIn('Rhum'), N);
  assert.equal(await countIn('Autre'), 0);
  assert.deepEqual(await names(), ['Autre', 'Rhum']);
});

test('sans destination : refusée, rien ne change', async () => {
  await assert.rejects(w.deleteCategory(rhum.id), /contient des boissons/);
  assert.equal(await countIn('Rhum'), N);
});

test('toutes les boissons déplacées, compteurs justes, quelques lectures du journal et pas deux par boisson', async () => {
  const t = dbm.db.drinks, real = t.toArray;
  let reads = 0;
  t.toArray = function (...a) { reads++; return real.apply(t, a); };
  try { await w.deleteCategory(rhum.id, { reassignTo: 'Autre' }); } finally { delete t.toArray; }
  assert.ok(reads < 10, `${reads} lectures complètes`);
  assert.equal(await countIn('Autre'), N);
  assert.deepEqual(await names(), ['Autre']);
  assert.equal(await cached('Autre'), N);
  const left = Object.keys(await dbm.getAllSettings()).filter((k) => k.endsWith(`.id.${rhum.id}`));
  assert.deepEqual(left, [], 'icône et couleur retirées avec la catégorie');
});
