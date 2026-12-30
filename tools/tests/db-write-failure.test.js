// Une écriture ratée (stockage plein, connexion IndexedDB perdue) n'est PAS
// une réussite : elle lève un message affichable, et ce qui dépend d'elle
// s'arrête. Vraie base (fake-indexeddb) + vraies fonctions de data.jsx.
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

const NOT_SAVED = /Enregistrement impossible/;
// La PROCHAINE écriture `method` de `table` échoue.
function failOnce(table, method) {
  const t = dbm.db[table];
  t[method] = () => { delete t[method]; return Promise.reject(new Error('QuotaExceededError')); };
}
const fam = (name) => ({ name, quantity: 25, unit: 'cL', alcohol: 5 });

test.before(async () => {
  await dbm.db.open();
  await new Promise((r) => setTimeout(r, 80)); // réglages par défaut, non attendus
});

test('réglage ou note : une écriture ratée lève', async () => {
  failOnce('settings', 'put');
  await assert.rejects(dbm.setSetting('x', 1), NOT_SAVED);
  failOnce('settings', 'delete');
  await assert.rejects(dbm.setSetting('x', null), NOT_SAVED);
  failOnce('drinkRatings', 'put');
  await assert.rejects(w.saveRating('Orval', 4), NOT_SAVED);
  assert.equal(await dbm.setSetting('x', 1), true);
});

test('favori, nom de session, « ne pas compter », prix : l’échec remonte à l’écran', async () => {
  for (const act of [
    () => w.toggleFavoriteFamily(fam('A')), () => w.setSessionName({ drinks: [{ uid: 'd1' }] }, 'Anniv'),
    () => w.setDrinkCounted('Cola', false), () => w.setReferencePrice(fam('A'), 3), () => w.setCategoryIcon(1, 'Vin'),
  ]) {
    failOnce('settings', 'put');
    await assert.rejects(act, NOT_SAVED, `${act}`);
  }
});

test('migration des notes : copie ratée = l’ancienne note n’est pas effacée', async () => {
  await dbm.db.drinkRatings.put({ drinkName: 'Pilsner ', rating: 4 });
  const useEffect = global.React.useEffect;
  global.React.useEffect = (f) => { f(); };
  const mount = async () => { w.RatingsProvider({}); await new Promise((r) => setTimeout(r, 120)); };
  const notes = async () => (await dbm.db.drinkRatings.toArray()).map((r) => [r.drinkName, r.rating]);
  try {
    failOnce('drinkRatings', 'put');
    await mount();
    assert.deepEqual(await notes(), [['Pilsner ', 4]]);
    await mount();
    assert.deepEqual(await notes(), [['pilsner', 4]]);
  } finally { global.React.useEffect = useEffect; }
});

test('migration des icônes : copie ratée = l’ancienne icône n’est pas effacée', async () => {
  const mead = await dbm.addCategory({ name: 'Hydromel' });
  await dbm.setSetting('cat.icon.Hydromel', 'Vin');
  failOnce('settings', 'put');
  await w.migrateCategoryIconsToId();
  assert.equal(await dbm.getSetting('cat.icon.Hydromel'), 'Vin');
  await w.migrateCategoryIconsToId();
  assert.equal(await dbm.getSetting(`cat.icon.id.${mead.id}`), 'Vin');
  assert.equal(await dbm.getSetting('cat.icon.Hydromel'), null);
});
