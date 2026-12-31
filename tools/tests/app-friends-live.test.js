// Comparer et Classement laissés ouverts : « Tout » suit le jour en cours, le
// Classement suit l'horloge (transport mock Léa/Tom, horloge fixée).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
const at = (d, h, m = 0) => new Date(2026, 5, d, h, m).getTime();
// L'app revient au premier plan à `ms` : aucun minuteur n'a tourné entre-temps.
const wakeAt = (ms) => ctx.act(async () => {
  ctx.setClock(ms);
  ctx.document.dispatchEvent(new ctx.window.Event('visibilitychange'));
  await ctx.sleep(300);
});
const drink = (day, extra = {}) => ctx.act(async () => {
  await ctx.window.addDrink({ name: 'Orval', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 6.2,
    date: `2026-06-${day}`, time: '12:00', ...extra });
  await ctx.sleep(400);
});
const view = (label) => ctx.q(`[aria-label="${label}"]`);
const pick = (root, text) => ctx.act(async () => {
  ctx.click([...root.querySelectorAll('button')].find((b) => b.textContent.trim() === text));
  await ctx.sleep(300);
});

test.before(async () => {
  ctx = await bootApp({ now: at(16, 20) });
  await ctx.act(async () => {
    await ctx.window.shareEngine.setDisplayName('Moi');
    await ctx.window.shareEngine.setEnabled(true);
    await ctx.window.shareEngine.createGroup();
  });
  await drink(16);
  await ctx.clickAria(/^Amis$/, 300);
  await ctx.waitFor(() => ctx.text().includes('Léa'), { label: 'liste amis' });
});
test.after(() => ctx && ctx.cleanup());

test('Comparer, « Tout », ouvert depuis hier : la boisson du jour est comptée', async () => {
  await ctx.clickAria(/^Comparer mes statistiques avec un ami$/, 500);
  const root = view('Comparaison des statistiques');
  await pick(root, 'Tout');
  const mine = () => root.querySelector('[aria-label^="Boissons :"]').getAttribute('aria-label').match(/Toi (\d+)/)[1];
  assert.equal(mine(), '1');
  await wakeAt(at(17, 13));
  await drink(17);
  await ctx.waitFor(() => mine() === '2', { label: 'boisson du 17' });
  await ctx.clickAria(/^Retour$/, 500);
});

test('Classement, « Tout », ouvert depuis hier : la boisson du jour est comptée', async () => {
  await ctx.clickAria(/^Voir le classement du groupe$/, 500);
  const root = view('Classement du groupe');
  await pick(root, 'Tout');
  await pick(root, 'Boissons');
  const mine = () => root.textContent.match(/Toi(\d+)Depuis/)[1];
  assert.equal(mine(), '2');
  await wakeAt(at(18, 13));
  await drink(18);
  await ctx.waitFor(() => mine() === '3', { label: 'boisson du 18' });
});
