// Une lecture IndexedDB en échec n'est PAS « zéro boisson » (constat I2, revue
// 2026-12-06) : getAllDrinks avalait l'erreur et rendait [], et reconcile en
// déduisait la suppression de tout le catalogue publié (tombes chez les amis).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
const engine = () => ctx.window.shareEngine;
const db = () => ctx.window.dbManager;
const srv = () => JSON.parse(ctx.window.localStorage.getItem('alconote.mock.server') || 'null');
const live = () => ((srv() && srv().mine) || []).filter((r) => !r.deleted).length;

test.before(async () => {
  ctx = await bootApp();
  await ctx.waitFor(() => ctx.text().includes('Bière'), { label: 'boot' });
  for (const name of ['A', 'B']) {
    await ctx.window.addDrink({ name, category: 'Bière', quantity: 25, unit: 'cL',
      alcoholContent: 5, date: '2026-12-05', time: '20:00' });
  }
  await ctx.act(async () => {
    await engine().setEnabled(true);
    await engine().createGroup();
    await ctx.sleep(900);
  });
  await ctx.waitFor(() => live() === 2, { label: '2 boissons publiées' });
});
test.after(() => ctx && ctx.cleanup());

test('lecture des boissons en échec : aucune tombe publiée', async () => {
  const table = db().db.drinks;
  const real = table.toArray;
  table.toArray = () => Promise.reject(new Error('InvalidStateError: connexion perdue'));
  try {
    await ctx.act(async () => { ctx.window.dataBus.bump('drinks'); await ctx.sleep(1000); });
  } finally { table.toArray = real; }
  assert.equal(live(), 2, 'mes boissons restent visibles chez les amis');
});
