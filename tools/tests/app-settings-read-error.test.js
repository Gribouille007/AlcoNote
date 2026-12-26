// Une lecture IndexedDB en échec n'est PAS « réglage absent » : getSetting
// rend null dans les deux cas, et le code qui relit une liste avant de la
// réécrire effaçait tout le reste. Il lit par readSetting, qui propage.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx, drinks;
const db = () => ctx.window.dbManager;
const fam = (name) => ({ name, quantity: 25, unit: 'cL', alcohol: 5 });
const favs = async () => JSON.parse(await db().getSetting('fav.families'));
const names = async () => Object.values(JSON.parse(await db().getSetting('session.names'))).sort();

// La PREMIÈRE lecture de `table` échoue (Safari au retour d'arrière-plan :
// « Connection to Indexed Database server lost »), les suivantes passent.
async function withOneFailedRead(table, method, fn) {
  const t = db().db[table], real = t[method];
  let failed = false;
  t[method] = function (...args) {
    if (failed) return real.apply(this, args);
    failed = true;
    return Promise.reject(new Error('Connection to Indexed Database server lost'));
  };
  try { return await ctx.act(fn); }
  finally { t[method] = real; assert.ok(failed, 'la lecture visée a bien eu lieu'); }
}

test.before(async () => {
  ctx = await bootApp();
  const w = ctx.window, date = w.localDate(new Date());
  await ctx.act(async () => {
    for (const name of ['Alpha', 'Beta', 'Gamma']) {
      await w.addDrink({ name, category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, date, time: '10:00' });
    }
    drinks = await db().getAllDrinks();
    await w.toggleFavoriteFamily(fam('Alpha'));
    await w.toggleFavoriteFamily(fam('Beta'));
    await w.setSessionName({ drinks: [drinks[0]] }, 'Anniversaire');
    await w.setSessionName({ drinks: [drinks[1]] }, 'Mariage');
    await ctx.sleep(350);
  });
  await ctx.waitFor(() => ctx.q('[aria-label^="Voir les détails de Gamma"]'), { label: 'Gamma listée' });
});
test.after(() => ctx && ctx.cleanup());

test('épingler depuis la fiche : la lecture échoue, les autres favoris restent et l’erreur s’affiche', async () => {
  const before = await favs();
  assert.equal(before.length, 2);
  await ctx.clickAria(/Voir les détails de Gamma/, 350);
  await withOneFailedRead('settings', 'get', async () => {
    ctx.click(ctx.q('[aria-label="Épingler Gamma en favori"]'));
    await ctx.sleep(350);
  });
  assert.deepEqual(await favs(), before);
  assert.match(ctx.text(), /Erreur/);
  assert.doesNotMatch(ctx.text(), /Ajoutée aux favoris/);
});

test('nommer une session : la lecture échoue, les autres noms restent et l’appelant reçoit l’erreur', async () => {
  let err = null;
  await withOneFailedRead('settings', 'get', () =>
    ctx.window.setSessionName({ drinks: [drinks[2]] }, 'Pot').catch((e) => { err = e; }));
  assert.deepEqual(await names(), ['Anniversaire', 'Mariage']);
  assert.match(String(err), /Base de données indisponible/);
});

test('renommer vers une boisson déjà tarifée : la lecture échoue, son prix de référence reste', async () => {
  const w = ctx.window, get = (f) => db().getSetting(w.familyPriceKey(f));
  await ctx.act(async () => {
    await w.setReferencePrice(fam('Alpha'), 3);
    await w.setReferencePrice(fam('Beta'), 7);
  });
  // Seule la lecture du prix d'arrivée échoue.
  const real = db().db.settings.get;
  db().db.settings.get = function (key) {
    return key === w.familyPriceKey(fam('Beta'))
      ? Promise.reject(new Error('Connection to Indexed Database server lost')) : real.call(this, key);
  };
  let err = null;
  try { await ctx.act(() => w.moveFamilyKeys(fam('Alpha'), fam('Beta')).catch((e) => { err = e; })); }
  finally { db().db.settings.get = real; }
  assert.equal(await get(fam('Beta')), 7, 'prix d’arrivée intact');
  assert.equal(await get(fam('Alpha')), 3, 'prix de départ intact');
  assert.ok(err, 'l’appelant reçoit l’erreur');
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
  await ctx.act(async () => { w.document.querySelectorAll('[aria-label="Fermer"]').forEach((b) => ctx.click(b)); await ctx.sleep(400); });
  await ctx.clickAria(/Voir les détails de Pils/, 350);
  await ctx.clickText(/^\s*Modifier$/, 350);
  await ctx.waitFor(() => ctx.findInputByAria(/^Nom$/), { label: 'EditFamilySheet' });
  await ctx.setInput(ctx.findInputByAria(/^Nom$/), 'Pilsner');
  await withOneFailedRead('settings', 'get', () => ctx.clickText(/^Enregistrer$/, 600));
  assert.match(ctx.text(), /Base de données indisponible/);
  const named = async (n) => (await db().getAllDrinks()).filter((d) => d.name === n).length;
  assert.equal(await named('Pils'), 2, 'échec : rien n’est encore renommé');
  await ctx.clickText(/^Enregistrer$/, 600);
  const keys = await favs();
  for (const quantity of [25, 50]) assert.ok(w.isFavoriteFamily(keys, pils(quantity, 'Pilsner')), `épingle ${quantity} cL suivie`);
  assert.equal(await named('Pilsner'), 2);
});

test('langue choisie : la lecture au lancement échoue, le choix reste', async () => {
  const w = ctx.window;
  await ctx.act(() => w.saveSetting('lang', 'en'));
  for (const method of ['get', 'toArray']) {
    const t = db().db.settings, real = t[method];
    t[method] = () => Promise.reject(new Error('Connection to Indexed Database server lost'));
    try { await ctx.act(() => w.initLangSetting()); } finally { t[method] = real; }
    assert.equal(await db().getSetting('lang'), 'en');
  }
});

test('langue jamais décidée : la lecture des boissons échoue, rien n’est écrit (réessayé au prochain lancement)', async () => {
  const w = ctx.window, t = db().db.drinks, real = t.toArray, realCount = t.count;
  await ctx.act(() => w.saveSetting('lang', null));
  t.toArray = t.count = () => Promise.reject(new Error('Connection to Indexed Database server lost'));
  try { await ctx.act(() => w.initLangSetting()); } finally { t.toArray = real; t.count = realCount; }
  assert.equal(await db().getSetting('lang'), null, 'un journal rempli n’est pas pris pour un nouvel utilisateur');
});
