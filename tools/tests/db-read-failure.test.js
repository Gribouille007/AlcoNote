// Une lecture ratée (connexion IndexedDB perdue au retour d'arrière-plan,
// fréquent sur Safari) n'est PAS une liste vide : l'action s'annule, rien
// n'est réécrit. Vraie base (fake-indexeddb) + vraies fonctions de data.jsx.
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

const LOST = 'Connection to Indexed Database server lost. Refresh the page to try again';
const CANCELLED = /Lecture impossible.*annulée/;
// La PROCHAINE lecture `method` de `table` échoue (pour `key` seulement si donnée).
function failOnce(table, method, key) {
  const t = dbm.db[table], real = t[method];
  t[method] = function (k) {
    if (key !== undefined && k !== key) return real.apply(t, arguments);
    delete t[method];
    return Promise.reject(new Error(LOST));
  };
}
const raw = async (key) => { const row = await dbm.db.settings.get(key); return row && row.value; };
const fam = (name, quantity = 25) => ({ name, quantity, unit: 'cL', alcohol: 5 });
const keyOf = (f) => w.familyKey(f.name, f.quantity, f.unit, f.alcohol);

test.before(async () => {
  await dbm.db.open();
  await new Promise((r) => setTimeout(r, 80)); // réglages par défaut, non attendus
});

test('getSetting / getAllSettings : une lecture ratée lève, une clé absente rend null', async () => {
  failOnce('settings', 'get');
  await assert.rejects(dbm.getSetting('theme'), CANCELLED);
  assert.equal(await dbm.getSetting('theme'), 'light');
  assert.equal(await dbm.getSetting('jamais.écrite'), null);
  failOnce('settings', 'toArray');
  await assert.rejects(dbm.getAllSettings(), CANCELLED);
  assert.equal((await dbm.getAllSettings()).theme, 'light');
});

test('RÉGRESSION favoris : épingler pendant une lecture ratée ne vide pas la liste', async () => {
  const [a, b, c] = ['A', 'B', 'C'].map((n) => fam(n));
  await w.toggleFavoriteFamily(a);
  await w.toggleFavoriteFamily(b);
  failOnce('settings', 'get', 'fav.families');
  await assert.rejects(w.toggleFavoriteFamily(c), CANCELLED);
  assert.deepEqual(JSON.parse(await raw('fav.families')), [keyOf(a), keyOf(b)], 'A et B toujours là');
  assert.equal(await w.toggleFavoriteFamily(c), true);
  assert.deepEqual(JSON.parse(await raw('fav.families')), [a, b, c].map(keyOf), 'le second essai passe');
  failOnce('settings', 'get', 'fav.families');
  await assert.rejects(w.renameFavoriteFamily(a, fam('A2')), CANCELLED);
  assert.deepEqual(JSON.parse(await raw('fav.families')), [a, b, c].map(keyOf));
});

test('« ne pas compter » : une lecture ratée ne fait pas recompter les autres boissons', async () => {
  await w.setDrinkCounted('Tourtel', false);
  failOnce('settings', 'get', 'stats.uncounted');
  await assert.rejects(w.setDrinkCounted('Cola', false), CANCELLED);
  assert.deepEqual(JSON.parse(await raw('stats.uncounted')), ['tourtel']);
  await w.setDrinkCounted('Tourtel', true);
  assert.equal(await raw('stats.uncounted'), undefined, 'liste vide = clé supprimée');
});

test('RÉGRESSION noms de session : une lecture ratée garde les noms existants', async () => {
  const [d1, d2] = [{ uid: 'd1' }, { uid: 'd2' }];
  await w.setSessionName({ drinks: [d1] }, 'Anniv');
  failOnce('settings', 'get', 'session.names');
  await assert.rejects(w.setSessionName({ drinks: [d2] }, 'Pot'), CANCELLED);
  assert.deepEqual(JSON.parse(await raw('session.names')), { d1: 'Anniv' });
  await w.setSessionName({ drinks: [d2] }, 'Pot');
  assert.deepEqual(JSON.parse(await raw('session.names')), { d1: 'Anniv', d2: 'Pot' });
});

test('prix de référence : le prix d’une boisson existante n’est pas écrasé', async () => {
  const [from, to] = [fam('Orvall', 33), fam('Orval', 33)];
  await w.setReferencePrice(from, 3);
  await w.setReferencePrice(to, 5);
  failOnce('settings', 'get', w.familyPriceKey(to));
  await assert.rejects(w.moveFamilyKeys(from, to), CANCELLED);
  assert.equal(await raw(w.familyPriceKey(to)), 5);
  assert.equal(await raw(w.familyPriceKey(from)), 3);
});

test('langue : une lecture ratée au lancement ne remplace pas la langue choisie', async () => {
  await dbm.setSetting('lang', 'en');
  failOnce('settings', 'toArray');
  await w.initLangSetting().catch(() => {});
  assert.equal(await raw('lang'), 'en');
});

test('langue jamais décidée : boissons illisibles = rien d’écrit, un journal existant reste en français', async () => {
  await dbm.setSetting('lang', null);
  const id = await dbm.db.drinks.add({ name: 'Orval', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 6.2, date: '2026-01-02', time: '20:00' });
  const lost = () => Promise.reject(new Error(LOST));
  Object.assign(dbm.db.drinks, { toArray: lost, count: lost });
  await w.initLangSetting().catch(() => {});
  delete dbm.db.drinks.toArray; delete dbm.db.drinks.count;
  assert.equal(await raw('lang'), undefined);
  await w.initLangSetting();
  assert.equal(await raw('lang'), 'fr');
  await dbm.db.drinks.delete(id);
});

test('migration des icônes : lecture ratée = rien d’effacé, reprise au prochain passage', async () => {
  const mead = await dbm.addCategory({ name: 'Hydromel' });
  await dbm.setSetting('cat.icon.Hydromel', 'Vin');
  // Réglages, puis catégories illisibles, par clé primaire comme par index.
  const real = { all: dbm.db.categories.toArray, by: dbm.db.categories.orderBy };
  for (const breakReads of [
    () => failOnce('settings', 'toArray'),
    () => { dbm.db.categories.toArray = () => Promise.reject(new Error(LOST)); dbm.db.categories.orderBy = () => { throw new Error(LOST); }; },
  ]) {
    breakReads();
    await w.migrateCategoryIconsToId();
    Object.assign(dbm.db.categories, { toArray: real.all, orderBy: real.by });
    assert.equal(await raw('cat.icon.Hydromel'), 'Vin', 'ancienne icône gardée');
    assert.equal(await raw('cat._iconMigratedToId'), undefined, 'migration pas marquée faite');
  }
  await w.migrateCategoryIconsToId();
  assert.equal(await raw(`cat.icon.id.${mead.id}`), 'Vin');
  assert.equal(await raw('cat.icon.Hydromel'), undefined);
});

test('migration des notes : lecture ratée = pas marquée faite, reprise ensuite', async () => {
  await dbm.setRating('Pilsner ', 4);
  const useEffect = global.React.useEffect;
  global.React.useEffect = (f) => { f(); };
  // Monte le provider (sans React) et laisse sa migration finir.
  const mount = async () => { w.RatingsProvider({}); await new Promise((r) => setTimeout(r, 120)); };
  try {
    failOnce('drinkRatings', 'toArray');
    await mount();
    assert.equal(await raw('rating._canonicalized'), undefined);
    await mount();
    assert.equal(await raw('rating._canonicalized'), true);
    assert.deepEqual((await dbm.getAllRatings()).map((r) => [r.drinkName, r.rating]), [['pilsner', 4]]);
  } finally { global.React.useEffect = useEffect; }
});

test('tables entières : une lecture ratée lève, jamais une liste vide', async () => {
  for (const [table, read] of [
    ['drinks', () => dbm.getAllDrinks()], ['drinks', () => dbm.getDrinksByCategory('Bière')],
    ['drinkRatings', () => dbm.getAllRatings()], ['events', () => dbm.getAllEvents()],
    ['people', () => dbm.getAllPeople()], ['sharedPool', () => dbm.getAllSharedDrinks()],
  ]) {
    failOnce(table, 'toArray');
    await assert.rejects(read, CANCELLED, `${read}`);
    assert.ok(Array.isArray(await read()), `${read}`);
  }
  for (const [table, read] of [
    ['categories', () => dbm.getAllCategories()], ['shareOutbox', () => dbm.getOutbox()],
  ]) {
    const t = dbm.db[table], real = t.orderBy;
    t.orderBy = () => { throw new Error(LOST); };
    try { await assert.rejects(read, CANCELLED, `${read}`); } finally { t.orderBy = real; }
    assert.ok(Array.isArray(await read()), `${read}`);
  }
});

test('catégories : une lecture ratée ne crée pas de doublon', async () => {
  await dbm.addCategory({ name: 'Cidre' });
  const count = async () => (await dbm.db.categories.toArray()).filter((c) => c.name === 'Cidre').length;
  const t = dbm.db.categories, real = { where: t.where, toArray: t.toArray };
  t.where = () => { throw new Error(LOST); };
  t.toArray = () => Promise.reject(new Error(LOST));
  try { await assert.rejects(dbm.addCategory({ name: 'Cidre' }), CANCELLED); }
  finally { Object.assign(t, real); }
  assert.equal(await count(), 1);
});

test('modifier une famille ou son prix : lecture ratée = erreur, pas un faux succès', async () => {
  const id = (await dbm.addDrink({ name: 'Rochefort', category: 'Cidre', quantity: 25, unit: 'cL', alcoholContent: 5, date: '2026-01-02', time: '20:00' })).id;
  for (const act of [() => w.updateFamily(fam('Rochefort'), { name: 'Rochefort 8' }), () => w.applyReferenceToFamily(fam('Rochefort'), 4)]) {
    failOnce('drinks', 'toArray');
    await assert.rejects(act, CANCELLED);
  }
  const row = await dbm.db.drinks.get(id);
  assert.deepEqual([row.name, row.price], ['Rochefort', null]);
  await dbm.db.drinks.delete(id);
});
