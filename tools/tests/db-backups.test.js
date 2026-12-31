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
  await dbm.setSetting('share.groupId', 'groupe-courant');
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
  await dbm.setSetting('share.groupId', 'groupe-nouveau');
  await dbm.setSetting('backup.lastAutoAt', 123);
  const before = await dbm.db.backups.count();
  assert.equal(await dbm.restoreBackup(auto.id), true);
  assert.deepEqual(await names(), ['Pils']);
  assert.equal((await dbm.getAllRatings()).length, 1);
  assert.equal(await dbm.getSetting('share.groupId'), 'groupe-nouveau');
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

// ── Zéro perte : contenu, panne et reprise ──────────────────────────
// Un journal qui remplit les six tables perso, avec les champs récents.
const NIGHT = '2026-06-01';
async function fullJournal() {
  await dbm.clearAllData();
  await dbm.addCategory({ name: 'Bière' });
  const lea = await dbm.addPerson({ name: 'Léa' });
  const drink = { name: 'Pils', category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, date: NIGHT };
  await dbm.addDrink({ ...drink, time: '20:00', with: [lea.uid], price: 0 });
  await dbm.addDrink({ ...drink, time: '21:00', endedAt: null });
  await dbm.addDrink({ ...drink, time: '19:00', endedAt: '2026-06-01T17:20:00.000Z' });
  await dbm.addEvent({ type: 'meal', at: '2026-06-01T17:00:00.000Z' });
  await dbm.addEvent({ type: 'breath', at: '2026-06-01T20:00:00.000Z', value: 0, unit: 'air_mgl' });
  await dbm.setRating('pils', 4);
  await dbm.setSetting('userWeight', 64);
  return lea;
}
// Contenu brut des six tables, dates comprises (JSON : comparable tel quel).
async function tables() {
  const rows = await Promise.all(['categories', 'drinks', 'settings', 'drinkRatings', 'events', 'people']
    .map(async n => [n, await dbm.db.table(n).toArray()]));
  return JSON.parse(JSON.stringify(Object.fromEntries(rows)));
}
const latest = async () => (await dbm.listBackups())[0];

test('réinitialiser puis restaurer la copie : les six tables reviennent à l’identique', async () => {
  await fullJournal();
  const before = await tables();
  for (const [name, rows] of Object.entries(before)) assert.ok(rows.length, `${name} rempli`);
  await dbm.clearAllData();
  assert.deepEqual([(await dbm.getAllDrinks()).length, (await dbm.getAllEvents()).length, (await dbm.getAllPeople()).length], [0, 0, 0]);
  const copy = await latest();
  assert.equal(copy.label, 'pre-clear');
  await dbm.restoreBackup(copy.id);
  assert.deepEqual(await tables(), before);
});

test('copie automatique puis restauration : repas, éthylotests et compagnons sont encore là', async () => {
  const lea = await fullJournal();
  await dbm.setSetting('backup.lastAutoAt', null);
  assert.equal(await dbm.maybeAutoBackup(), true);
  const copy = await latest();
  assert.equal(copy.label, 'auto');
  await dbm.restoreBackup(copy.id);
  assert.deepEqual((await dbm.getAllEvents()).map(e => e.type), ['meal', 'breath']);
  assert.deepEqual((await dbm.getAllPeople()).map(p => p.uid), [lea.uid]);
});

test('copie d’avant les repas et les compagnons : la restaurer garde ceux d’aujourd’hui', async () => {
  const lea = await fullJournal();
  // Forme exacte de la copie écrite par la migration v6 (`pre-v6`).
  const id = await dbm.db.backups.add({ createdAt: new Date('2026-05-01T10:00:00Z'), label: 'pre-v6',
    json: JSON.stringify({ version: '1.0', reason: 'pre-v6-migration', categories: [{ id: 1, name: 'Vin', drinkCount: 0 }],
      drinks: [], settings: [], drinkRatings: [] }) });
  await dbm.restoreBackup(id);
  assert.deepEqual((await dbm.getAllEvents()).map(e => e.type), ['meal', 'breath'], 'table absente de la copie : conservée');
  assert.deepEqual((await dbm.getAllPeople()).map(p => p.uid), [lea.uid]);
});

test('copie automatique : un journal qui n’a encore que des repas est copié', async () => {
  await dbm.clearAllData();
  await dbm.addEvent({ type: 'meal', at: '2026-06-01T17:00:00.000Z' });
  await dbm.setSetting('backup.lastAutoAt', null);
  assert.equal(await dbm.maybeAutoBackup(), true);
  assert.equal(JSON.parse((await dbm.db.backups.toArray()).pop().json).events.length, 1);
});

test('import interrompu en pleine écriture : les six tables intactes, pas de copie en trop', async () => {
  await fullJournal();
  const before = await tables();
  const copies = await dbm.db.backups.count();
  const file = JSON.parse(await dbm.exportData());
  file.drinks = [{ ...file.drinks[0], id: 1, name: 'Autre' }];
  file.people = [{ id: 7, uid: 'a', name: 'A' }, { id: 7, uid: 'b', name: 'B' }]; // même id : la DERNIÈRE table échoue
  await assert.rejects(dbm.importData(JSON.stringify(file)));
  assert.deepEqual(await tables(), before);
  assert.equal(await dbm.db.backups.count(), copies);
});

test('copie automatique ratée (stockage plein, lecture perdue) : retentée au lancement suivant, pas demain', async () => {
  await fullJournal();
  await dbm.setSetting('backup.lastAutoAt', null);
  const copies = await dbm.db.backups.count();
  for (const [table, method] of [['backups', 'add'], ['drinks', 'toArray']]) {
    const t = dbm.db[table];
    t[method] = () => { delete t[method]; return Promise.reject(new Error('QuotaExceededError')); };
    assert.equal(await dbm.maybeAutoBackup(), false, `${table}.${method}`);
    assert.equal(await dbm.db.backups.count(), copies);
  }
  assert.equal(await dbm.maybeAutoBackup(), true, 'l’échec n’a pas consommé la journée');
});

test('copie automatique : au plus une par 24 h, aucune pour une base vide', async (t) => {
  await fullJournal();
  const start = Date.parse('2026-06-02T08:00:00Z');
  let now = start;
  t.mock.method(Date, 'now', () => now);
  await dbm.setSetting('backup.lastAutoAt', null);
  assert.equal(await dbm.maybeAutoBackup(), true);
  now = start + 24 * 3600e3 - 1;
  assert.equal(await dbm.maybeAutoBackup(), false, 'une milliseconde trop tôt');
  now = start + 24 * 3600e3;
  assert.equal(await dbm.maybeAutoBackup(), true, '24 h pile');
  await dbm.clearAllData();
  const copies = await dbm.db.backups.count();
  assert.equal(await dbm.maybeAutoBackup(), false);
  assert.equal(await dbm.db.backups.count(), copies, 'une base vide ne pousse pas une vraie copie dehors');
});

test('horloge du téléphone un temps dans le futur, puis remise à l’heure : la copie quotidienne reprend', async () => {
  await fullJournal();
  await dbm.setSetting('backup.lastAutoAt', Date.now() + 365 * 24 * 3600e3);
  assert.equal(await dbm.maybeAutoBackup(), true);
  assert.equal(await dbm.maybeAutoBackup(), false, 'horloge recalée : pas une copie à chaque lancement');
});
