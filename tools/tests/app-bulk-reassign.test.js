// Réassignation en masse (constat B2 de la revue 2026-12-06) : supprimer une
// catégorie en réassignant ses boissons, ou déplacer une famille, recomptait
// TOUTE la table deux fois par boisson (88 s pour 500 boissons sur 2 000) et
// sans transaction : une interruption laissait une catégorie à moitié migrée.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
const db = () => ctx.window.dbManager;

async function seed(prefix, cat, n, name = 'Rhum X') {
  const rows = [];
  for (let i = 0; i < n; i++) {
    rows.push({ uid: `${prefix}${i}`, name, category: cat, quantity: 4, unit: 'cL', quantityInCL: 4,
      alcoholContent: 40, date: '2025-03-01', time: '21:00' });
  }
  await db().db.drinks.bulkAdd(rows);
}
// Nombre de relectures COMPLÈTES de la table drinks pendant `fn` (la cause
// du constat : 2 par boisson). fake-indexeddb écrit ~6 ms par ligne, un seuil
// en temps mesurerait le simulateur ; on borne donc le nombre de relectures.
async function fullReadsDuring(fn) {
  const table = db().db.drinks;
  const orig = table.toArray;
  let n = 0;
  table.toArray = function (...a) { n++; return orig.apply(this, a); };
  try { await fn(); } finally { table.toArray = orig; }
  return n;
}
const countIn = async (cat) => (await db().getAllDrinks()).filter((d) => d.category === cat).length;

test.before(async () => {
  ctx = await bootApp();
  await ctx.waitFor(() => ctx.text().includes('Bière'), { label: 'boot' });
  await db().addCategory({ name: 'Rhum' });
  await seed('r', 'Rhum', 400);
  await seed('b', 'Bière', 1200, 'Jupiler');
});
test.after(() => ctx && ctx.cleanup());

test('réassignation interrompue : RIEN n’est déplacé (transaction)', async () => {
  const rhum = await db().getCategoryByName('Rhum');
  let seen = 0;
  const boom = () => { if (++seen === 3) throw new Error('panne simulée'); };
  db().db.drinks.hook('updating', boom);
  try {
    await assert.rejects(() => ctx.window.deleteCategory(rhum.id, { reassignTo: 'Spiritueux' }));
  } finally {
    db().db.drinks.hook('updating').unsubscribe(boom);
  }
  assert.equal(await countIn('Rhum'), 400, 'aucune boisson déplacée');
  assert.ok(await db().getCategoryByName('Rhum'), 'catégorie toujours là');
});

test('supprimer une catégorie de 400 boissons : nb de relectures borné, compteurs justes', async () => {
  const rhum = await db().getCategoryByName('Rhum');
  const reads = await fullReadsDuring(() => ctx.window.deleteCategory(rhum.id, { reassignTo: 'Spiritueux' }));
  assert.ok(reads <= 8, `${reads} relectures complètes de la table (attendu ≤ 8, indépendant du nombre de boissons)`);
  assert.equal(await db().getCategoryByName('Rhum'), undefined);
  assert.equal(await countIn('Spiritueux'), 400);
  assert.equal((await db().getCategoryByName('Spiritueux')).drinkCount, 400, 'compteur cible');
});

test('déplacer une famille de 400 boissons : nb de relectures borné, compteurs justes', async () => {
  const fam = { name: 'Rhum X', quantity: 4, unit: 'cL', alcohol: 40 };
  const reads = await fullReadsDuring(() => ctx.window.updateFamily(fam, { category: 'Cocktail' }));
  assert.ok(reads <= 8, `${reads} relectures complètes de la table (attendu ≤ 8, indépendant du nombre de boissons)`);
  assert.equal(await countIn('Cocktail'), 400);
  assert.equal((await db().getCategoryByName('Cocktail')).drinkCount, 400, 'compteur cible');
  assert.equal((await db().getCategoryByName('Spiritueux')).drinkCount, 0, 'compteur source');
});

test('famille : changer la contenance recalcule quantityInCL de chaque entrée', async () => {
  await ctx.window.updateFamily({ name: 'Rhum X', quantity: 4, unit: 'cL', alcohol: 40 },
    { quantity: 2, unit: 'cL' });
  const rows = (await db().getAllDrinks()).filter((d) => d.name === 'Rhum X');
  assert.equal(rows.length, 400);
  assert.ok(rows.every((d) => d.quantity === 2 && d.quantityInCL === 2));
});
