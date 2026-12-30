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

// ── Écritures en plusieurs fois : tout ou rien ──────────────────────
// Rejeté par la base elle-même au Nᵉ enregistrement modifié (hook Dexie),
// comme un stockage plein au milieu d'une cascade.
async function failingAt(table, n, act) {
  let seen = 0;
  const boom = () => { if (++seen === n) throw new Error('QuotaExceededError'); };
  dbm.db[table].hook('updating', boom);
  try { await assert.rejects(act); } finally { dbm.db[table].hook('updating').unsubscribe(boom); }
  assert.ok(seen >= n, 'la panne a bien eu lieu en cours de route');
}
const drinkRow = (over) => ({ uid: over.uid, name: 'X', quantity: 25, unit: 'cL', quantityInCL: 25,
  alcoholContent: 5, date: '2026-03-01', time: '20:00', ...over });
const catOf = async (uids) => Promise.all(uids.map(async (u) => (await dbm.getDrinkByUid(u)).category));

test('renommer une catégorie, panne à la 2e boisson : ni la catégorie ni la 1re ne changent', async () => {
  await dbm.addCategory({ name: 'Porto' });
  await dbm.db.drinks.bulkAdd(['p1', 'p2', 'p3'].map((uid) => drinkRow({ uid, category: 'Porto' })));
  await failingAt('drinks', 2, () => dbm.renameCategory('Porto', 'Madère'));
  assert.deepEqual(await catOf(['p1', 'p2', 'p3']), ['Porto', 'Porto', 'Porto']);
  assert.ok(await dbm.getCategoryByName('Porto'));
  assert.equal(await dbm.getCategoryByName('Madère'), undefined);
  await dbm.renameCategory('Porto', 'Madère');
  assert.deepEqual(await catOf(['p1', 'p2', 'p3']), ['Madère', 'Madère', 'Madère']);
});

test('fusion des catégories en double : sans copie, ou en panne au milieu, rien n’est fusionné', async () => {
  const [a, b] = [await dbm.db.categories.add({ name: 'Gin', drinkCount: 0 }), await dbm.db.categories.add({ name: 'Gin ', drinkCount: 0 })];
  await dbm.db.drinks.bulkAdd(['g1', 'g2'].map((uid) => drinkRow({ uid, category: 'Gin ' })));
  const untouched = async (why) => {
    assert.deepEqual(await catOf(['g1', 'g2']), ['Gin ', 'Gin '], why);
    assert.deepEqual((await dbm.db.categories.bulkGet([a, b])).map((c) => c && c.name), ['Gin', 'Gin '], why);
  };
  failOnce('backups', 'add');
  assert.equal((await dbm.normalizeCategoryData()).error, true, 'l’échec est dit, la fusion sera retentée');
  await untouched('copie impossible');
  let seen = 0;
  const boom = () => { if (++seen === 2) throw new Error('QuotaExceededError'); };
  dbm.db.drinks.hook('updating', boom);
  try { assert.equal((await dbm.normalizeCategoryData()).error, true); }
  finally { dbm.db.drinks.hook('updating').unsubscribe(boom); }
  await untouched('panne à la 2e boisson');
  assert.equal((await dbm.normalizeCategoryData()).merged, 1);
  assert.deepEqual(await catOf(['g1', 'g2']), ['Gin', 'Gin']);
});

test('supprimer un compagnon, panne à la 2e boisson : il reste, et reste sur toutes', async () => {
  const p = await dbm.addPerson({ name: 'Paul' });
  await dbm.db.drinks.bulkAdd(['c1', 'c2'].map((uid) => drinkRow({ uid, category: 'Madère', with: [p.uid, 'autre'] })));
  await failingAt('drinks', 2, () => dbm.deletePerson(p.id));
  const withOf = async () => Promise.all(['c1', 'c2'].map(async (u) => (await dbm.getDrinkByUid(u)).with));
  assert.deepEqual(await withOf(), [[p.uid, 'autre'], [p.uid, 'autre']]);
  assert.equal((await dbm.getAllPeople()).length, 1);
  await dbm.deletePerson(p.id);
  assert.deepEqual(await withOf(), [['autre'], ['autre']], 'les autres compagnons restent');
});

test('sauvegarde en ligne : accusé interrompu = le lot reste en file, il repartira', async () => {
  await dbm.queueBackupOutbox([{ key: 'drink|a', kind: 'drink', uid: 'a', op: 'upsert' }]);
  const [row] = await dbm.getBackupOutbox();
  const sent = [{ key: 'drink|a', kind: 'drink', uid: 'a', hash: 'ab' }];
  failOnce('backupSent', 'bulkPut');
  await assert.rejects(dbm.ackBackupBatch([row.id], sent, []));
  assert.deepEqual((await dbm.getBackupOutbox()).map((o) => o.key), ['drink|a']);
  assert.equal((await dbm.getBackupManifest()).size, 0);
  await dbm.ackBackupBatch([row.id], sent, []);
  assert.deepEqual([(await dbm.getBackupOutbox()).length, (await dbm.getBackupManifest()).size], [0, 1]);
});
