// Migration Dexie v4 → v5 : zéro perte de données. On pré-seed une base au
// schéma v4 (drink SANS uid), puis on laisse js/database.js (v5) migrer.
// Hérité de la phase A de l'ancien tools/smoke-test.js.
'use strict';
require('fake-indexeddb/auto');
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { installStubs, ROOT } = require('./helpers/stub-globals');

const Dexie = require('dexie');

test('v4 → v5 : drink conservé, uid backfillé, snapshot backups écrit', async () => {
  // ── Pré-seed v1..v4 (réplique du schéma historique) ──
  const pre = new Dexie('AlcoNoteDB');
  pre.version(1).stores({
    categories: '++id, name, drinkCount, createdAt, updatedAt',
    drinks: '++id, name, category, quantity, unit, alcoholContent, date, time, location, barcode, createdAt, updatedAt',
    settings: 'key, value, updatedAt',
  });
  pre.version(2).stores({ bacRecords: '++id, bacValue, timestamp, date, drinkCount, createdAt' });
  pre.version(3).stores({ drinkRatings: 'drinkName, rating, updatedAt' });
  pre.version(4).stores({ bacRecords: null });
  await pre.open();
  await pre.table('categories').add({ name: 'Bière', drinkCount: 1, createdAt: new Date(), updatedAt: new Date() });
  await pre.table('drinks').add({
    name: 'Vieille Pilsner', category: 'Bière', quantity: 33, unit: 'cL',
    quantityInCL: 33, alcoholContent: 5, date: '2026-06-01', time: '20:00',
    location: null, barcode: null, createdAt: new Date(), updatedAt: new Date(),
  });
  await pre.table('drinkRatings').add({ drinkName: 'vieille pilsner', rating: 4, updatedAt: new Date() });
  await pre.table('settings').put({ key: 'userWeight', value: 72, updatedAt: new Date() });
  await pre.close();

  // ── Boot de la vraie couche DB (v5) ──
  installStubs();
  global.Dexie = Dexie;
  require(path.join(ROOT, 'js', 'database.js'));
  const dbManager = global.window.dbManager;
  await dbManager.db.open();

  // Données conservées.
  const drinks = await dbManager.getAllDrinks();
  assert.equal(drinks.length, 1, 'la boisson v4 est conservée');
  assert.equal(drinks[0].name, 'Vieille Pilsner');
  assert.ok(drinks[0].uid, 'uid backfillé sur la boisson existante');
  assert.equal(await dbManager.getSetting('userWeight'), 72, 'settings conservés');
  const ratings = await dbManager.getAllRatings();
  assert.equal(ratings.length, 1, 'ratings conservés');

  // Snapshot de sécurité écrit AVANT la migration.
  // (v4 → v6 enchaîne les deux migrations : pre-v5 puis pre-v6.)
  const all = await dbManager.db.backups.orderBy('id').toArray();
  assert.deepEqual(all.map(b => b.label), ['pre-v5', 'pre-v6']);
  const backup = all[0];
  const snap = JSON.parse(backup.json);
  assert.equal(snap.reason, 'pre-v5-migration');
  assert.ok(snap.drinks.some((d) => d.name === 'Vieille Pilsner'), 'le snapshot contient les données');
  assert.ok(!snap.drinks[0].uid, 'le snapshot est bien l’état v4 (avant backfill)');

  // La table v5 sharedPool existe et est vide.
  assert.equal((await dbManager.getAllSharedDrinks()).length, 0);
});

test('v4 → v5 : copie de sécurité impossible = migration annulée, journal v4 intact, reprise ensuite', async () => {
  const file = path.join(ROOT, 'js', 'database.js');
  await global.window.dbManager.db.delete();
  const v4 = new Dexie('AlcoNoteDB');
  v4.version(4).stores({
    categories: '++id, name, drinkCount, createdAt, updatedAt',
    drinks: '++id, name, category, quantity, unit, alcoholContent, date, time, location, barcode, createdAt, updatedAt',
    settings: 'key, value, updatedAt',
    drinkRatings: 'drinkName, rating, updatedAt',
  });
  await v4.table('drinks').add({ name: 'Pils', category: 'Bière', quantity: 25, unit: 'cL', date: '2026-01-01', time: '20:00' });
  v4.close();

  // Rouvre la vraie couche ; `failOn` : la copie qui ne peut pas être écrite.
  const boot = async (failOn) => {
    delete require.cache[file];
    const stringify = JSON.stringify;
    JSON.stringify = (v, ...a) => {
      if (failOn && v && v.reason === failOn) throw new Error('QuotaExceededError');
      return stringify(v, ...a);
    };
    try { require(file); await global.window.dbManager.db.open(); }
    finally { JSON.stringify = stringify; }
    return global.window.dbManager;
  };
  for (const failOn of ['pre-v5-migration', 'pre-v6-migration']) {
    await assert.rejects(boot(failOn), /Quota/);
    global.window.dbManager.db.close();
    const raw = await new Dexie('AlcoNoteDB').open();
    assert.equal(raw.verno, 4, `${failOn} : version inchangée`);
    const rows = await raw.table('drinks').toArray();
    assert.deepEqual(rows.map(d => [d.name, 'uid' in d]), [['Pils', false]], 'pas de base à moitié migrée');
    raw.close();
  }
  const dbm = await boot();
  assert.equal(dbm.db.verno, 8);
  assert.equal((await dbm.getAllDrinks())[0].name, 'Pils');
});
