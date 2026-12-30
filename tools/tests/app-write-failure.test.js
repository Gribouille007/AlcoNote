// Écriture IndexedDB ratée, vue de l'utilisateur : un message le dit, aucun
// faux « enregistré », et le second essai ne crée pas de doublon.
// Au niveau des fonctions : db-write-failure.test.js.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
const db = () => ctx.window.dbManager;
const engine = () => ctx.window.shareEngine;
const NOT_SAVED = /Enregistrement impossible/;
const lost = () => Promise.reject(new Error('QuotaExceededError'));
// La PROCHAINE écriture `method` de `table` échoue.
function failOnce(table, method) {
  const t = db().db[table];
  t[method] = () => { delete t[method]; return lost(); };
}
// Un message précédent ne compte pas : attend qu'il ait disparu.
const noToast = () => ctx.waitFor(() => !NOT_SAVED.test(ctx.text()), { label: 'message parti', timeout: 9000 });

test.before(async () => {
  ctx = await bootApp();
  await ctx.act(async () => {
    await ctx.window.addDrink({ name: 'Alpha', category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, date: '2026-12-05', time: '20:00' });
    await ctx.sleep(350);
  });
  await ctx.waitFor(() => ctx.q('[aria-label^="Voir les détails de Alpha"]'), { label: 'Alpha listée' });
});
test.after(() => ctx && ctx.cleanup());

test('épingler et noter : le message dit l’échec, pas « Ajoutée » ni « Note enregistrée »', async () => {
  await ctx.clickAria(/Voir les détails de Alpha/, 300);
  failOnce('settings', 'put');
  await ctx.clickAria(/Épingler Alpha en favori/, 300);
  assert.match(ctx.text(), NOT_SAVED);
  assert.ok(ctx.q('[aria-label="Épingler Alpha en favori"]'), 'toujours pas favori');
  await noToast();
  failOnce('drinkRatings', 'put');
  await ctx.clickAria(/^4 étoiles$/, 300);
  assert.match(ctx.text(), NOT_SAVED);
  assert.doesNotMatch(ctx.text(), /Note enregistrée/);
  await ctx.clickAria(/^Fermer$/, 400);
});

test('ajout avec une note : l’échec de la note, puis « Je commence » à nouveau = une seule boisson', async () => {
  await ctx.openAddDrink(250);
  await ctx.waitFor(() => ctx.findInputByAria(/^Boisson$/), { label: 'AddDrinkSheet' });
  await ctx.setInput(ctx.findInputByAria(/^Boisson$/), 'Notée');
  await ctx.act(async () => { ctx.click(ctx.qa('[role="radio"]').find((b) => b.textContent === 'Bière')); await ctx.sleep(60); });
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '33');
  await ctx.setInput(ctx.findInputByAria(/^Degré d'alcool$/), '5');
  await ctx.clickAria(/^4 étoiles$/, 100);
  failOnce('drinkRatings', 'put');
  await ctx.clickText(/^Je commence$/, 400);
  assert.match(ctx.text(), NOT_SAVED);
  await ctx.clickText(/^Je commence$/, 400);
  assert.equal((await db().getAllDrinks()).filter((d) => d.name === 'Notée').length, 1);
  assert.equal((await db().db.drinkRatings.get('notée')).rating, 4);
});

test('« Annuler » qui échoue le dit, au lieu de faire croire que c’est restauré', async () => {
  await ctx.act(() => ctx.window.addEvent({ type: 'meal', at: new Date('2026-12-05T19:30').toISOString() }));
  const [meal] = await db().getAllEvents();
  await ctx.act(async () => { ctx.window.EventEditor.open(meal); await ctx.sleep(300); });
  await ctx.clickText(/^Supprimer$/, 500);
  assert.equal((await db().getAllEvents()).length, 0);
  failOnce('events', 'add');
  await ctx.clickText(/^Annuler$/, 300);
  assert.match(ctx.text(), /Erreur lors de l'annulation/);
});

test('profil : un poids pas enregistré est signalé', async () => {
  await noToast();
  await ctx.clickAria(/^Ouvrir les paramètres$/, 350);
  const input = ctx.findInputByAria(/^Poids/);
  await ctx.setInput(input, '82');
  failOnce('settings', 'put');
  await ctx.act(async () => { input.dispatchEvent(new ctx.window.FocusEvent('focusout', { bubbles: true })); await ctx.sleep(200); });
  assert.match(ctx.text(), NOT_SAVED);
  await ctx.clickAria(/^Fermer les paramètres$/, 400);
});

test('partage : un choix pas enregistré ne prend pas effet, il reviendrait au prochain lancement', async () => {
  await ctx.act(async () => {
    await engine().setEnabled(true);
    await engine().createGroup();
    await engine().refreshNow();
  });
  for (const [set, key, value] of [['setShareHistory', 'shareHistory', false], ['setShareRatings', 'shareRatings', false],
    ['setShareBac', 'shareBac', true], ['setProximity', 'proximity', true], ['setEnabled', 'enabled', false],
    ['setDisplayName', 'displayName', 'Zoé'], ['toggleFavorite', 'favoriteId', 'u9']]) {
    const before = engine().state[key];
    assert.notEqual(before, value, `${set} change quelque chose`);
    failOnce('settings', 'put');
    await ctx.act(() => assert.rejects(() => engine()[set](value), NOT_SAVED, set));
    assert.equal(engine().state[key], before, set);
  }
});

test('partage du taux : choix écrit à moitié = il ne s’active pas tout seul au lancement suivant', async () => {
  const settings = db().db.settings, put = settings.put;
  const published = () => JSON.parse(ctx.window.localStorage.getItem('alconote.mock.server')).myProfile.shareBac;
  for (const key of ['share.shareBac', 'share.bacConsent']) {
    settings.put = function (row, ...rest) { return row.key === key ? lost() : put.call(this, row, ...rest); };
    try { await ctx.act(() => assert.rejects(() => engine().setShareBac(true), NOT_SAVED, key)); }
    finally { delete settings.put; }
    await ctx.act(async () => { await engine().reload(); await engine().refreshNow(); });
    assert.equal(engine().state.shareBac, false, `${key} ratée`);
    assert.equal(!!published(), false, `${key} ratée : rien de publié`);
  }
});

test('partage : envoi pas mis en file = la boisson part à la passe suivante', async () => {
  const mine = () => JSON.parse(ctx.window.localStorage.getItem('alconote.mock.server')).mine.filter((r) => !r.deleted).map((r) => r.name);
  db().db.shareOutbox.add = lost;
  try {
    await ctx.act(async () => {
      await ctx.window.addDrink({ name: 'Bravo', category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, date: '2026-12-05', time: '21:00' });
      await engine().refreshNow();
    });
  } finally { delete db().db.shareOutbox.add; }
  await ctx.act(() => engine().refreshNow());
  assert.ok(mine().includes('Bravo'), mine().join());
});

test('partage : boissons d’un ami pas enregistrées = le curseur n’avance pas, elles reviennent', async () => {
  const pool = async () => (await db().db.sharedPool.toArray()).length;
  const total = await pool();
  assert.ok(total > 0, 'amis simulés présents');
  await db().db.sharedPool.clear();
  const cursor = `share.cursor.${engine().state.groupId}`;
  await db().setSetting(cursor, 0);
  db().db.sharedPool.bulkPut = lost;
  try { await ctx.act(() => engine().refreshNow()); }
  finally { delete db().db.sharedPool.bulkPut; }
  assert.equal(Number(await db().getSetting(cursor)) || 0, 0);
  await ctx.act(() => engine().refreshNow());
  assert.equal(await pool(), total);
});

test('supprimer un compagnon : l’échec est dit', { todo: 'stats-C1' }, async () => {
  await ctx.act(async () => { await ctx.window.addPerson({ name: 'Léa' }); await ctx.sleep(300); });
  await noToast();
  await ctx.clickAria(/^Ouvrir les paramètres$/, 300);
  const real = db().deletePerson;
  db().deletePerson = () => Promise.reject(new Error('Stockage plein'));
  try {
    await ctx.clickAria(/^Supprimer Léa$/, 250);
    await ctx.clickText(/^Supprimer$/, 400);
  } finally { db().deletePerson = real; }
  assert.equal((await db().getAllPeople()).length, 1, 'toujours là');
  assert.match(ctx.text(), /Enregistrement impossible|Stockage plein/);
});
