// Migration Dexie v5 → v6 (cahier des charges v4, § 2) : additive, zéro
// perte. Base pré-seedée au schéma v5, puis js/database.js (v6) migre :
// snapshot `pre-v6` AVANT, table `events` créée, boissons intactes (sans
// `endedAt` : bolus, comportement historique).
'use strict';
require('fake-indexeddb/auto');
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { installStubs, ROOT } = require('./helpers/stub-globals');

const Dexie = require('dexie');

test('v5 → v6 : snapshot pre-v6, table events, boissons inchangées', async () => {
  const pre = new Dexie('AlcoNoteDB');
  pre.version(1).stores({
    categories: '++id, name, drinkCount, createdAt, updatedAt',
    drinks: '++id, name, category, quantity, unit, alcoholContent, date, time, location, barcode, createdAt, updatedAt',
    settings: 'key, value, updatedAt',
  });
  pre.version(2).stores({ bacRecords: '++id, bacValue, timestamp, date, drinkCount, createdAt' });
  pre.version(3).stores({ drinkRatings: 'drinkName, rating, updatedAt' });
  pre.version(4).stores({ bacRecords: null });
  pre.version(5).stores({
    drinks: '++id, uid, name, category, quantity, unit, alcoholContent, date, time, location, barcode, createdAt, updatedAt',
    sharedPool: 'uid, groupId, authorId, tsUtc, updatedAt, deleted',
    shareOutbox: '++id, uid, op, queuedAt',
    backups: '++id, createdAt',
  });
  await pre.open();
  await pre.table('drinks').add({
    uid: 'u1', name: 'Pils', category: 'Bière', quantity: 33, unit: 'cL', quantityInCL: 33,
    alcoholContent: 5, date: '2026-06-01', time: '20:00', createdAt: new Date(), updatedAt: new Date(),
  });
  await pre.close();

  installStubs();
  global.Dexie = Dexie;
  require(path.join(ROOT, 'js', 'database.js'));
  const dbm = global.window.dbManager;
  await dbm.db.open();

  assert.equal(dbm.db.verno, 8, 'v6, v7 (outbox de la sauvegarde différentielle) puis v8 (compagnons)');
  const drinks = await dbm.getAllDrinks();
  assert.equal(drinks.length, 1);
  assert.equal(drinks[0].uid, 'u1');
  assert.equal('endedAt' in drinks[0], false, 'ancienne entrée : pas de endedAt (bolus)');
  const backup = await dbm.getLatestBackup();
  assert.equal(backup.label, 'pre-v6');
  assert.equal(JSON.parse(backup.json).drinks[0].name, 'Pils');

  // La table events fonctionne : ajout, lecture triée, mise à jour, suppression.
  const a = await dbm.addEvent({ type: 'vomit', at: '2026-06-01T23:00:00.000Z' });
  await dbm.addEvent({ type: 'meal', at: '2026-06-01T19:00:00.000Z' });
  assert.ok(a.uid && a.updatedAt);
  assert.deepEqual((await dbm.getAllEvents()).map(e => e.type), ['meal', 'vomit']);
  await dbm.updateEvent(a.id, { type: 'snack' });
  assert.equal((await dbm.getAllEvents())[1].type, 'snack');
  const gone = await dbm.deleteEvent(a.id);
  assert.equal(gone.uid, a.uid);
  assert.equal((await dbm.getAllEvents()).length, 1);

  // endedAt : null (en cours) puis ISO (finie) sont stockés tels quels.
  const live = await dbm.addDrink({ name: 'IPA', category: 'Bière', quantity: 50, unit: 'cL',
    alcoholContent: 6, date: '2026-06-02', time: '21:00', endedAt: null });
  assert.equal(live.endedAt, null);
  const done = await dbm.updateDrink(live.id, { endedAt: '2026-06-02T19:30:00.000Z' });
  assert.equal(done.endedAt, '2026-06-02T19:30:00.000Z');

  // Export / import aller-retour : les événements suivent ; un ancien fichier
  // (sans `events`) reste accepté, avec une table vide.
  const json = await dbm.exportData();
  assert.equal(JSON.parse(json).events.length, 1);
  await dbm.importData(json);
  assert.equal((await dbm.getAllEvents()).length, 1);
  const old = JSON.parse(json); delete old.events;
  await dbm.importData(JSON.stringify(old));
  assert.equal((await dbm.getAllEvents()).length, 0);
  assert.equal((await dbm.getAllDrinks()).length, 2);

  // Mesure d'éthylotest (lot 5) : valeur brute + unité de l'appareil.
  const b = await dbm.addEvent({ type: 'breath', at: '2026-06-02T23:00:00.000Z', value: 0.25, unit: 'air_mgl' });
  assert.deepEqual([b.value, b.unit], [0.25, 'air_mgl']);
  assert.equal(JSON.parse(await dbm.exportData()).events.find(e => e.type === 'breath').value, 0.25);
});

test('v7 : outbox FIFO dédupliquée, accusé atomique, empreinte remplaçable — hors export', async () => {
  const dbm = global.window.dbManager;
  await dbm.queueBackupOutbox([
    { key: 'drink|a', kind: 'drink', uid: 'a', op: 'upsert' },
    { key: 'drink|b', kind: 'drink', uid: 'b', op: 'upsert' },
  ]);
  await dbm.queueBackupOutbox([{ key: 'drink|a', kind: 'drink', uid: 'a', op: 'delete' }]);
  let box = await dbm.getBackupOutbox();
  assert.deepEqual(box.map(o => [o.key, o.op]), [['drink|a', 'delete'], ['drink|b', 'upsert']], 'a garde sa place, op mise à jour');
  await dbm.ackBackupBatch([box[1].id], [{ key: 'drink|b', kind: 'drink', uid: 'b', hash: 'ab' }], []);
  box = await dbm.getBackupOutbox();
  assert.deepEqual(box.map(o => o.key), ['drink|a']);
  assert.equal((await dbm.getBackupManifest()).get('drink|b').hash, 'ab');
  await dbm.ackBackupBatch([box[0].id], [], ['drink|b']);
  assert.equal((await dbm.getBackupManifest()).size, 0);
  await dbm.queueBackupOutbox([{ key: 'drink|c', kind: 'drink', uid: 'c', op: 'upsert' }]);
  await dbm.rebaseBackupManifest([{ key: 'drink|z', kind: 'drink', uid: 'z', hash: 'ff' }]);
  assert.equal((await dbm.getBackupOutbox()).length, 0, 'rebase vide l’outbox');
  assert.deepEqual([...(await dbm.getBackupManifest()).keys()], ['drink|z']);
  const exported = JSON.parse(await dbm.exportData());
  assert.ok(!('backupOutbox' in exported) && !('backupSent' in exported), 'propres à l’appareil');
});

test('v8 : compagnons — CRUD, suppression qui nettoie drinks.with, export/import', async () => {
  const dbm = global.window.dbManager;
  const lea = await dbm.addPerson({ name: '  Léa ' });
  const paul = await dbm.addPerson({ name: 'Paul', friendAuthorId: 'auth-paul' });
  assert.equal(lea.name, 'Léa');
  assert.ok(lea.uid && lea.updatedAt);
  assert.deepEqual((await dbm.getAllPeople()).map(p => p.name), ['Léa', 'Paul']);
  await assert.rejects(dbm.addPerson({ name: ' ' }), /Nom requis/);
  const d = await dbm.addDrink({ name: 'Pils', category: 'Bière', quantity: 25, unit: 'cL',
    alcoholContent: 5, date: '2026-07-01', time: '20:00', with: [lea.uid, paul.uid] });
  assert.deepEqual(d.with, [lea.uid, paul.uid]);
  const solo = await dbm.addDrink({ name: 'Pils', category: 'Bière', quantity: 25, unit: 'cL',
    alcoholContent: 5, date: '2026-07-01', time: '21:00', with: [] });
  assert.equal('with' in solo, false, 'seul·e : pas de champ');
  await dbm.setDrinksCompanions([d.id, solo.id], [paul.uid, paul.uid]);
  assert.deepEqual((await dbm.getDrinkById(solo.id)).with, [paul.uid], 'dédupliqué');
  const json = await dbm.exportData();
  assert.equal(JSON.parse(json).people.length, 2);
  await dbm.deletePerson(paul.id);
  assert.deepEqual((await dbm.getDrinkById(d.id)).with, [], 'plus aucun uid orphelin');
  await dbm.importData(json);
  assert.deepEqual((await dbm.getAllPeople()).map(p => p.friendAuthorId), [null, 'auth-paul']);
  const old = JSON.parse(json); delete old.people;
  await dbm.importData(JSON.stringify(old));
  assert.equal((await dbm.getAllPeople()).length, 0, 'ancien fichier : table vide');
});
