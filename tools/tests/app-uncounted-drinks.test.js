// « Compter dans les stats et les sessions » (fiche d'une boisson à 0 %) :
// décochée, elle reste au Journal et dans Catégories mais sort des sessions,
// des Stats et du partage (transport mock, jamais la production).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
const NOW = new Date(2026, 5, 17, 15, 0).getTime();
const daysAgo = (n) => ctx.window.localDate(new Date(NOW - n * 86_400_000));
const db = () => ctx.window.dbManager;
const act = (fn, ms = 400) => ctx.act(async () => { await fn(); await ctx.sleep(ms); });
const add = (p) => ctx.window.addDrink({ category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 0, time: '20:00', ...p });
const cards = () => ctx.qa('[data-session-card]');
const sheet = () => ctx.q('[role="dialog"]');
const toggle = () => sheet().querySelector('[role="switch"][aria-label="Compter dans les stats et les sessions"]');
const openSheet = async (name) => {
  await ctx.clickAria(/^Catégories$/, 300);
  await ctx.clickAria(new RegExp(`Voir les détails de ${name}`), 350);
};
const closeSheet = () => act(() => ctx.click(sheet().querySelector('[aria-label="Fermer"]')));
const published = () => JSON.parse(ctx.window.localStorage.getItem('alconote.mock.server')).mine
  .filter((r) => !r.deleted).map((r) => r.name).sort();

test.before(async () => {
  ctx = await bootApp({ now: NOW });
  await act(async () => {
    await add({ name: 'Pils', alcoholContent: 5, date: daysAgo(1) });
    await add({ name: 'Zéro', date: daysAgo(1), time: '20:30' });               // pendant la soirée
    await add({ name: 'Zéro', date: daysAgo(4), quantity: 50 });                // seule, autre contenance
    await add({ name: 'Cola', date: daysAgo(6) });
    await ctx.window.shareEngine.setDisplayName('Moi');
    await ctx.window.shareEngine.setEnabled(true);
    await ctx.window.shareEngine.createGroup();
  }, 900);
  await act(() => ctx.window.shareEngine.refreshNow());
});
test.after(() => ctx && ctx.cleanup());

test('par défaut tout compte ; l’option n’existe que sur une boisson à 0 %', async () => {
  assert.deepEqual(published(), ['Cola', 'Pils', 'Zéro', 'Zéro']);
  await ctx.clickAria(/^Historique$/, 350);
  await ctx.waitFor(() => cards().length === 3, { label: 'trois sessions' });
  assert.match(cards()[0].textContent, /2 verres/);
  await openSheet('Pils');
  assert.equal(toggle(), null, 'jamais sur une boisson alcoolisée : le taux serait faux');
  await closeSheet();
});

test('décochée : hors des sessions, des Stats et du partage, pas du Journal', async () => {
  await openSheet('Zéro');
  assert.equal(toggle().getAttribute('aria-checked'), 'true');
  await act(() => ctx.click(toggle()), 1200);
  await ctx.waitFor(() => toggle().getAttribute('aria-checked') === 'false', { label: 'interrupteur éteint' });
  await closeSheet();
  assert.deepEqual(published(), ['Cola', 'Pils'], 'retirée chez les amis');

  await ctx.clickAria(/^Historique$/, 350);
  await ctx.waitFor(() => cards().length === 2, { label: 'sa session a disparu' });
  assert.match(cards()[0].textContent, /1 verre(?!s)/, 'elle sort aussi de la soirée alcoolisée');
  assert.match(ctx.tabText(), /2 sessions · 2 verres · 0[.,]5 L/, 'total du mois d’accord avec les cartes');

  await ctx.clickAria(/^Stats$/, 500);
  await ctx.clickText(/^Tout$/, 500);
  const general = ctx.q('[data-stats-section="general"]');
  assert.match(general.textContent, /Boissons\s*2(?!\d)|2\s*Boissons/, 'nombre de boissons');
});

test('calendrier, vue Sessions : un jour sans session s’ouvre dans le Journal', async () => {
  await ctx.clickAria(/^Historique$/, 350);
  await ctx.clickAria(/^Calendrier$/, 300);
  const day = String(new Date(`${daysAgo(4)}T12:00`).getDate());
  const cell = [...ctx.qa('[role="group"][aria-label="Calendrier"] button')].find((b) => b.textContent === day);
  await act(() => ctx.click(cell));
  assert.ok(ctx.q(`[data-hist-key="${daysAgo(4)}"]`), 'le jour est à l’écran');
  assert.match(ctx.tabText(), /Zéro/);
  await ctx.clickText(/^Sessions$/, 300);
});

test('un nouvel ajout reste non compté ; renommer garde le choix, sauf vers une boisson existante', async () => {
  await act(() => add({ name: 'zéro', quantity: 33, date: daysAgo(2) }), 900);
  assert.equal(cards().length, 2);
  assert.deepEqual(published(), ['Cola', 'Pils']);
  const fam = (name) => ({ name, quantity: 50, unit: 'cL', alcohol: 0 });
  const uncounted = async () => JSON.parse(await db().getSetting('stats.uncounted') || '[]');
  await act(() => ctx.window.moveFamilyKeys(fam('Zéro'), fam('Cola')));
  assert.deepEqual(await uncounted(), ['zéro'], 'Cola, déjà au journal, continue de compter');
  await act(() => ctx.window.moveFamilyKeys({ ...fam('Zéro'), alcohol: 5 }, fam('Blonde')));
  assert.deepEqual(await uncounted(), ['zéro'], 'une homonyme alcoolisée n’emporte pas le réglage');
  await act(() => ctx.window.moveFamilyKeys(fam('Zéro'), fam('Zéro bio')));
  assert.ok((await uncounted()).includes('zéro bio'));
});

test('recochée : tout revient, chez les amis aussi', async () => {
  await openSheet('Zéro');
  await act(() => ctx.click(toggle()), 1200);
  await closeSheet();
  assert.equal(published().filter((n) => /zéro/i.test(n)).length, 3);
  await ctx.clickAria(/^Historique$/, 350);
  await ctx.waitFor(() => cards().length === 4, { label: 'sessions revenues' });
});
