// Une lecture IndexedDB ratée n'est PAS « zéro boisson » : le partage en
// déduisait la suppression de tout le catalogue publié (tombes chez les amis),
// et des notes ou des repas perdus. Transport mock.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
const engine = () => ctx.window.shareEngine;
const db = () => ctx.window.dbManager;
const mine = () => {
  const srv = JSON.parse(ctx.window.localStorage.getItem('alconote.mock.server') || 'null');
  return ((srv && srv.mine) || []).filter((r) => !r.deleted);
};
const lost = () => Promise.reject(new Error('Connection to Indexed Database server lost'));
// Toutes les lectures de `table` échouent pendant une passe de publication.
async function publishWithout(table) {
  const t = db().db[table];
  t.toArray = lost;
  try { await ctx.act(() => engine().refreshNow()); }
  finally { delete t.toArray; }
}

test.before(async () => {
  ctx = await bootApp();
  await ctx.waitFor(() => ctx.text().includes('Bière'), { label: 'boot' });
  await ctx.act(async () => {
    for (const name of ['A', 'B']) {
      await ctx.window.addDrink({ name, category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, date: '2026-12-05', time: '20:00' });
    }
    await ctx.window.saveRating('A', 4);
    await db().addEvent({ type: 'meal', at: new Date('2026-12-05T19:30').toISOString() });
    await db().setSetting('userWeight', 70);
    await engine().setEnabled(true);
    await engine().createGroup();
    await engine().refreshNow();
    await engine().setShareBac(true);
    await engine().refreshNow();
  });
  await ctx.waitFor(() => mine().length === 2, { label: '2 boissons publiées' });
});
test.after(() => ctx && ctx.cleanup());

test('RÉGRESSION boissons illisibles : aucune tombe publiée', async () => {
  await publishWithout('drinks');
  assert.equal(mine().length, 2, 'mes boissons restent visibles chez les amis');
});

test('notes ou repas illisibles : ce qui est publié ne change pas', async () => {
  const before = JSON.stringify(mine());
  const a = mine().find((r) => r.name === 'A');
  assert.equal(a.rating, 4);
  assert.ok(a.meals && a.meals.length, 'repas publié avec la boisson');
  await publishWithout('drinkRatings');
  await publishWithout('events');
  assert.equal(JSON.stringify(mine()), before);
});
