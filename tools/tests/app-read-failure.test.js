// Lecture IndexedDB ratée, vue de l'utilisateur : l'action s'annule, un
// message le dit, rien n'est réécrit, et le second essai marche.
// Au niveau des fonctions : db-read-failure.test.js.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
const db = () => ctx.window.dbManager;
const fam = (name) => ({ name, quantity: 25, unit: 'cL', alcohol: 5 });
const keyOf = (name) => ctx.window.familyKey(name, 25, 'cL', 5);
const favs = async () => JSON.parse(await db().getSetting('fav.families'));
const CANCELLED = /Lecture impossible.*annulée/;

// La PROCHAINE lecture de `table` échoue (`key` : celle-là seulement).
function failOnce(method, key, table = 'settings') {
  const t = db().db[table], real = t[method];
  t[method] = function (k) {
    if (key !== undefined && k !== key) return real.apply(t, arguments);
    delete t[method];
    const lost = new Error('Connection to Indexed Database server lost');
    if (method === 'orderBy') throw lost;   // synchrone : le code y enchaîne
    return Promise.reject(lost);
  };
}

// Fait relire un canal et attend le résultat : `act` ne lance les effets (donc
// la lecture) qu'à sa sortie, d'où le second tour.
const reread = async (channel) => {
  await ctx.act(async () => { ctx.window.dataBus.bump(channel); });
  await ctx.flush(300);
};

test.before(async () => {
  ctx = await bootApp();
  await ctx.act(async () => {
    const date = ctx.window.localDate(new Date(Date.now() - 2 * 86_400_000));
    for (const name of ['Alpha', 'Bravo', 'Charlie']) {
      await ctx.window.addDrink({ name, category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, date, time: '20:00' });
    }
    await ctx.window.setReferencePrice(fam('Alpha'), 3);
    await ctx.window.toggleFavoriteFamily(fam('Alpha'));
    await ctx.window.toggleFavoriteFamily(fam('Bravo'));
    await ctx.sleep(350);
  });
  await ctx.waitFor(() => ctx.q('[role="list"][aria-label="Favoris"]'), { label: 'favoris listés' });
});
test.after(() => ctx && ctx.cleanup());

test('épingler : message, liste intacte, puis second essai réussi', async () => {
  await ctx.clickAria(/Voir les détails de Charlie/, 300);
  failOnce('get', 'fav.families');
  await ctx.clickAria(/Épingler Charlie en favori/, 300);
  assert.match(ctx.text(), CANCELLED);
  assert.deepEqual(await favs(), [keyOf('Alpha'), keyOf('Bravo')]);
  await ctx.clickAria(/Épingler Charlie en favori/, 300);
  assert.deepEqual(await favs(), ['Alpha', 'Bravo', 'Charlie'].map(keyOf));
  await ctx.clickAria(/^Fermer$/, 400);
});

test('renommer un favori : lecture ratée = rien de renommé, puis tout suit', async () => {
  await ctx.clickAria(/Voir les détails de Alpha/, 300);
  await ctx.clickText(/^\s*Modifier$/, 300);
  await ctx.waitFor(() => ctx.findInputByAria(/^Nom$/), { label: 'EditFamilySheet' });
  await ctx.setInput(ctx.findInputByAria(/^Nom$/), 'Delta');
  failOnce('get', 'fav.families');
  await ctx.clickText(/^Enregistrer$/, 500);
  assert.match(ctx.text(), CANCELLED);
  const names = async () => (await db().getAllDrinks()).map((d) => d.name).sort();
  assert.deepEqual(await names(), ['Alpha', 'Bravo', 'Charlie'], 'boisson pas renommée sans son épingle');
  await ctx.clickText(/^Enregistrer$/, 600);
  assert.deepEqual(await names(), ['Bravo', 'Charlie', 'Delta']);
  assert.deepEqual(await favs(), ['Delta', 'Bravo', 'Charlie'].map(keyOf), 'épingle suivie, même place');
  assert.equal(await db().getSetting(ctx.window.familyPriceKey(fam('Delta'))), 3, 'prix suivi');
});

test('renommer une boisson à deux contenances : la lecture échoue, un second « Enregistrer » garde les deux épingles', async () => {
  const w = ctx.window, pils = (quantity, name = 'Pils') => ({ ...fam(name), quantity });
  await ctx.act(async () => {
    for (const quantity of [25, 50]) {
      await w.addDrink({ name: 'Pils', category: 'Bière', quantity, unit: 'cL', alcoholContent: 5, date: w.localDate(new Date()), time: '11:00' });
      await w.toggleFavoriteFamily(pils(quantity));
    }
    await ctx.sleep(350);
  });
  await ctx.waitFor(() => ctx.q('[aria-label^="Voir les détails de Pils"]'), { label: 'Pils listée' });
  await ctx.clickAria(/Voir les détails de Pils/, 350);
  await ctx.clickText(/^\s*Modifier$/, 350);
  await ctx.waitFor(() => ctx.findInputByAria(/^Nom$/), { label: 'EditFamilySheet' });
  await ctx.setInput(ctx.findInputByAria(/^Nom$/), 'Pilsner');
  failOnce('get');
  await ctx.clickText(/^Enregistrer$/, 600);
  assert.match(ctx.text(), CANCELLED);
  const named = async (n) => (await db().getAllDrinks()).filter((d) => d.name === n).length;
  assert.equal(await named('Pils'), 2, 'échec : rien n’est encore renommé');
  await ctx.clickText(/^Enregistrer$/, 600);
  const keys = await favs();
  for (const quantity of [25, 50]) assert.ok(w.isFavoriteFamily(keys, pils(quantity, 'Pilsner')), `épingle ${quantity} cL suivie`);
  assert.equal(await named('Pilsner'), 2);
});

test('réglages relus en échec : l’app garde ceux qu’elle a déjà', async () => {
  failOnce('toArray');
  await reread('settings');
  assert.ok(ctx.q('[role="list"][aria-label="Favoris"]'), 'favoris toujours affichés');
});

test('RÉGRESSION journal relu en échec : l’app garde ce qu’elle affiche, puis relit d’elle-même', async () => {
  const shown = () => !!ctx.q('[aria-label^="Voir les détails de Bravo"]');
  assert.ok(shown());
  for (const [method, table, channel] of [['toArray', 'drinks', 'drinks'], ['orderBy', 'categories', 'categories'],
    ['toArray', 'drinkRatings', 'ratings'], ['toArray', 'events', 'events'], ['toArray', 'people', 'people']]) {
    failOnce(method, undefined, table);
    await reread(channel);
    assert.ok(shown(), `${table} illisible`);
  }
  // Écrit pendant la panne, sans autre signal : vu dès que la base répond.
  failOnce('toArray', undefined, 'drinks');
  await reread('drinks');
  await db().addDrink({ name: 'Tardive', category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, date: ctx.window.localDate(new Date()), time: '10:00' });
  await ctx.waitFor(() => ctx.q('[aria-label^="Voir les détails de Tardive"]'), { label: 'relecture', timeout: 5000 });
});

test('couleur de catégorie : relecture ratée après un choix, elle s’affiche quand même', async () => {
  const w = ctx.window, before = w.catColor('Bière');
  const { id } = (await db().getAllCategories()).find((c) => c.name === 'Bière');
  failOnce('toArray');
  await ctx.act(async () => { await w.setCategoryColor(id, 200); });
  await ctx.waitFor(() => w.catColor('Bière') !== before, { label: 'nouvelle couleur', timeout: 5000 });
});

test('renommer une famille : relecture des boissons ratée = la note de la contenance sœur reste', async () => {
  const w = ctx.window;
  await ctx.act(async () => {
    await w.addDrink({ name: 'Orval', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 6.2, date: w.localDate(new Date()), time: '09:00' });
    await w.addDrink({ name: 'Orval', category: 'Vin', quantity: 50, unit: 'cL', alcoholContent: 6.9, date: w.localDate(new Date()), time: '09:30' });
    await w.saveRating('Orval', 5);
    await ctx.sleep(350);
  });
  await ctx.waitFor(() => ctx.q('[aria-label^="Voir les détails de Orval"]'), { label: 'Orval listée' });
  await ctx.clickAria(/Voir les détails de Orval/, 350);
  await ctx.clickText(/^\s*Modifier$/, 350);
  await ctx.waitFor(() => ctx.findInputByAria(/^Nom$/), { label: 'EditFamilySheet' });
  await ctx.setInput(ctx.findInputByAria(/^Nom$/), 'Orval vieux');
  // La famille se renomme ; c'est la relecture qui SUIT qui échoue.
  db().runDrinkBatch = async function (write) {
    delete this.runDrinkBatch;
    const out = await this.runDrinkBatch(write);
    this.db.drinks.toArray = () => Promise.reject(new Error('Connection to Indexed Database server lost'));
    return out;
  };
  await ctx.clickText(/^Enregistrer$/, 700);
  delete db().db.drinks.toArray;
  assert.equal((await db().getAllDrinks()).filter((d) => d.name === 'Orval').length, 1, 'l’autre contenance garde son nom');
  assert.equal((await db().db.drinkRatings.get('orval')).rating, 5);
});

test('icônes relues en échec : l’app garde celles qu’elle a déjà', async () => {
  const wine = (await db().getAllCategories()).find((c) => c.name === 'Vin');
  const tile = () => ctx.q('nav[aria-label="Catégories"] [aria-label^="Ouvrir la catégorie Vin"] svg').outerHTML;
  const before = tile();
  await ctx.act(() => ctx.window.setCategoryIcon(wine.id, 'Pinte'));
  await ctx.waitFor(() => tile() !== before, { label: 'icône choisie affichée' });
  const custom = tile();
  failOnce('toArray');
  await reread('cat-icons');
  assert.equal(tile(), custom);
});

test('suggestion de compagnon refusée : les refus précédents restent', async () => {
  const session = (uid) => ({ drinks: [{ uid }] });
  const list = async () => JSON.parse(await db().getSetting('companions.dismissed'));
  await ctx.act(() => ctx.window.dismissSuggestion(session('d1'), 'léa'));
  failOnce('get', 'companions.dismissed');
  await ctx.act(async () => { await ctx.window.dismissSuggestion(session('d2'), 'léa'); await ctx.sleep(100); });
  assert.deepEqual(await list(), ['d1|léa']);
  assert.match(ctx.text(), CANCELLED);
  await ctx.act(() => ctx.window.dismissSuggestion(session('d2'), 'léa'));
  assert.deepEqual(await list(), ['d1|léa', 'd2|léa']);
});

test('sections de Stats masquées : une lecture ratée ne rend pas la liste vide', async () => {
  const hidden = async () => JSON.parse(await db().getSetting('stats.hiddenSections')).sort();
  await ctx.clickAria(/^Stats$/, 500);
  await ctx.statsView('Tendances');
  await ctx.clickAria(/Personnaliser les sections/, 300);
  await ctx.clickAria(/^Masquer « Analyse temporelle »$/, 200);
  failOnce('get', 'stats.hiddenSections');
  await reread('settings');
  await ctx.clickAria(/^Masquer « Tendances »$/, 300);
  assert.deepEqual(await hidden(), ['temporal', 'trends']);
});

test('sections de Stats jamais lues : pas d’enregistrement à l’aveugle, puis reprise', async () => {
  const { React, ReactDOM } = ctx.window;
  let hook;
  const Probe = () => { hook = ctx.window.useHiddenSections(); return null; };
  const saved = await db().getSetting('stats.hiddenSections');
  const root = ReactDOM.createRoot(ctx.document.createElement('div'));
  failOnce('get', 'stats.hiddenSections');
  await ctx.act(async () => { root.render(React.createElement(Probe)); await ctx.sleep(200); });
  await ctx.act(async () => { hook[1](['general']); await ctx.sleep(300); });
  assert.equal(await db().getSetting('stats.hiddenSections'), saved, 'rien d’écrasé');
  assert.deepEqual([...hook[0]].sort(), ['temporal', 'trends'], 'relu entre-temps');
  await ctx.act(async () => { hook[1](['general']); await ctx.sleep(300); });
  assert.deepEqual(JSON.parse(await db().getSetting('stats.hiddenSections')), ['general']);
  await ctx.act(() => root.unmount());
});

test('partage : une relecture ratée ne republie pas un historique retiré', async () => {
  const { state, reload } = ctx.window.shareEngine;
  await db().setSetting('share.shareHistory', false);
  await db().setSetting('share.displayName', 'Moi');
  await ctx.act(() => reload());
  assert.equal(state.shareHistory, false);
  const t = db().db.settings;
  t.get = t.toArray = () => Promise.reject(new Error('Connection to Indexed Database server lost'));
  await ctx.act(() => reload());
  delete t.get; delete t.toArray;
  assert.equal(state.shareHistory, false, 'choix gardé');
  assert.equal(state.displayName, 'Moi');
  // Et l'app relit d'elle-même : pas de partage éteint jusqu'au prochain lancement.
  await db().setSetting('share.displayName', 'Relu');
  await ctx.waitFor(() => state.displayName === 'Relu', { label: 'réessai' });
});
