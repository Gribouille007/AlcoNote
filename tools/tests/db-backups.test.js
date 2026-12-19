// Sauvegardes locales (table `backups`) : liste, validation et restauration.
'use strict';
require('fake-indexeddb/auto');
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { installStubs, ROOT } = require('./helpers/stub-globals');

installStubs();
global.Dexie = require('dexie');
require(path.join(ROOT, 'js', 'database.js'));
const dbm = global.window.dbManager;
const names = async () => (await dbm.getAllDrinks()).map(d => d.name).sort();

test.before(async () => {
  await dbm.db.open();
  await new Promise(r => setTimeout(r, 80));
  await dbm.addCategory({ name: 'Bière' });
  await dbm.addDrink({ name: 'Pils', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 5, date: '2026-03-01', time: '20:00' });
  await dbm.setRating('Pils', 4);
  await dbm.setSetting('share.recoveryKey', 'identite-courante');
});

test('liste : résumé par sauvegarde, plus récente d’abord, illisible signalée', async () => {
  assert.equal(await dbm.maybeAutoBackup(), true);
  await dbm.db.backups.add({ createdAt: new Date(), label: 'auto', json: '{pas du json' });
  const [corrupt, auto] = await dbm.listBackups();
  assert.equal(corrupt.valid, false);
  assert.equal(auto.valid, true);
  assert.equal(auto.label, 'auto');
  assert.deepEqual([auto.drinks, auto.categories, auto.ratings], [1, 1, 1]);
  assert.equal(auto.firstDate, '2026-03-01');
  assert.equal(auto.lastDate, '2026-03-01');
  await assert.rejects(dbm.restoreBackup(corrupt.id), /illisible/);
  await assert.rejects(dbm.restoreBackup(9999), /illisible/);
  assert.deepEqual(await names(), ['Pils'], 'sauvegarde corrompue : rien touché');
});

test('restauration réussie : copie de l’état courant, identité de partage conservée', async () => {
  const [, auto] = await dbm.listBackups();
  await dbm.addDrink({ name: 'Ajout récent', category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, date: '2026-03-02', time: '21:00' });
  await dbm.setSetting('share.recoveryKey', 'identite-nouvelle');
  await dbm.setSetting('backup.lastAutoAt', 123);
  const before = await dbm.db.backups.count();
  assert.equal(await dbm.restoreBackup(auto.id), true);
  assert.deepEqual(await names(), ['Pils']);
  assert.equal((await dbm.getAllRatings()).length, 1);
  assert.equal(await dbm.getSetting('share.recoveryKey'), 'identite-nouvelle');
  assert.equal(await dbm.getSetting('backup.lastAutoAt'), 123, 'horloge des snapshots de l’appareil');
  assert.equal(await dbm.db.backups.count(), before + 1);
  const [safety] = await dbm.listBackups();
  assert.equal(safety.label, 'pre-restore');
  assert.equal(safety.drinks, 2, 'la copie contient l’état remplacé');
});

test('ancienne sauvegarde (pré-v5, sans uid ni réglages) : uid rétro-rempli, réglages gardés', async () => {
  await dbm.setSetting('userWeight', 64);
  const { id } = await dbm.db.backups.get(await dbm.db.backups.add({
    createdAt: new Date('2024-01-01T10:00:00'), label: 'pre-normalize-categories',
    json: JSON.stringify({ version: '1.0', categories: [{ name: 'Vin' }],
      drinks: [{ name: 'Rouge', category: 'Vin', quantity: 12, unit: 'cL', alcoholContent: 13, date: '2023-12-31', time: '22:00' }] }),
  }));
  await dbm.restoreBackup(id);
  const [d] = await dbm.getAllDrinks();
  assert.equal(d.name, 'Rouge');
  assert.ok(d.uid, 'uid rétro-rempli');
  assert.equal(await dbm.getSetting('userWeight'), 64, 'table absente de la sauvegarde : conservée');
  assert.equal((await dbm.getAllRatings()).length, 1);
});

test('copie de sécurité impossible : restauration abandonnée, données intactes', async () => {
  const [, , target] = (await dbm.listBackups()).filter(b => b.valid);
  const add = dbm.db.backups.add;
  try {
    dbm.db.backups.add = async () => { throw new Error('quota'); };
    await assert.rejects(dbm.restoreBackup(target.id), /quota/);
  } finally { dbm.db.backups.add = add; }
  assert.deepEqual(await names(), ['Rouge']);
});
