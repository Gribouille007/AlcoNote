// Résumé du lendemain : bandeau de la dernière session terminée, ouverture de
// sa page, et plus jamais affiché pour la même session (même corrigée).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
const recap = () => ctx.q('[aria-label="Résumé de la dernière session"]');
const dialog = (re) => ctx.qa('[role="dialog"]').find((d) => re.test(d.getAttribute('aria-label') || ''));
const mutate = async (fn) => { await ctx.act(async () => { await fn(); await ctx.sleep(400); }); };
const until = (cond, label) => ctx.waitFor(cond, { label });
// Session à cheval sur minuit, terminée hier matin : 23:00 l'avant-veille → ~05:00 hier.
const midnight = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() - 24 * 3600_000; };
const at = (ms) => ({ date: ctx.window.localDate(new Date(ms)), time: ctx.window.localTime(new Date(ms)) });

test.before(async () => {
  ctx = await bootApp();
  await ctx.waitFor(() => ctx.text().includes('Bière'), { label: 'seed' });
  await mutate(async () => {
    const add = (p) => ctx.window.addDrink({ category: 'Bière', quantity: 50, unit: 'cL', alcoholContent: 5, ...p });
    await add({ name: 'Recap A', price: 6, ...at(midnight() - 3600_000) });
    await add({ name: 'Recap B', price: 6, ...at(midnight() + 30 * 60_000) });
  });
});
test.after(() => ctx && ctx.cleanup());

test('session finie après minuit : horaires, boissons, alcool pur et dépense', async () => {
  await until(() => recap(), 'bandeau affiché');
  assert.match(recap().textContent, /23:00 → \w{3}\. \d+ 0\d:\d\d2 consos · 39 g d’alcool pur · 12 €/);
});

test('correction après l’affichage : les chiffres suivent', async () => {
  const b = (await ctx.window.dbManager.getAllDrinks()).find(d => d.name === 'Recap B');
  await mutate(() => ctx.window.updateDrink(b.id, { price: 4, priceIsCustom: true }));
  await until(() => /· 10 €/.test(recap().textContent), 'dépense corrigée');
});

test('session encore ouverte : aucun résumé', async () => {
  let live;
  await mutate(async () => { live = await ctx.window.addDrink({ name: 'Recap Live', category: 'Bière',
    quantity: 50, unit: 'cL', alcoholContent: 5, ...at(Date.now() - 10 * 60_000) }); });
  await until(() => !recap(), 'masqué pendant la session');
  await mutate(() => ctx.window.deleteDrink(live.id));
  await until(() => recap(), 'revient une fois la session supprimée');
});

test('un toucher ouvre la page de la session ; le résumé ne revient pas', async () => {
  const open = recap().querySelector('button');
  await ctx.act(async () => { ctx.click(open); await ctx.sleep(400); });
  const page = await until(() => dialog(/^Session /), 'page de session');
  assert.match(page.textContent, /Statistiques générales/);
  await until(() => !recap(), 'résumé fermé');
  const seen = JSON.parse(await ctx.window.dbManager.getSetting('session.recapSeen'));
  assert.equal(seen.length, 2, 'mémorisé par les boissons de la session');
  await ctx.act(async () => {
    ctx.click([...page.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Retour'));
    await ctx.sleep(400);
  });
  // Correction après fermeture (ajout dans la même session) : il ne revient pas.
  await mutate(() => ctx.window.addDrink({ name: 'Recap C', category: 'Bière', quantity: 25, unit: 'cL',
    alcoholContent: 5, ...at(midnight() + 60 * 60_000) }));
  await ctx.sleep(300);
  assert.equal(recap(), null);
});
