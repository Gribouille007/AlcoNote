// Page d'une session : boissons sans prix vs gratuites, à côté de la dépense,
// suivies à l'ajout, à l'édition, au prix de famille et à l'annulation.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx, page;
const daysAgo = (n) => ctx.window.localDate(new Date(Date.now() - n * 24 * 3600_000));
const dialog = (re) => ctx.qa('[role="dialog"]').find((d) => re.test(d.getAttribute('aria-label') || ''));
const add = (p) => ctx.window.addDrink({ category: 'Bière', quantity: 50, unit: 'cL', alcoholContent: 5, date: daysAgo(1), ...p });
const mutate = async (fn) => { await ctx.act(async () => { await fn(); await ctx.sleep(350); }); };
const summary = () => page.querySelector('[data-stats-section="general"]').textContent;
const spending = () => page.querySelector('[data-stats-section="spending"]').textContent;

test.before(async () => {
  ctx = await bootApp();
  await ctx.waitFor(() => ctx.text().includes('Bière'), { label: 'seed' });
  await mutate(async () => {
    await add({ name: 'Payée', time: '20:00', price: 5 });
    await add({ name: 'Offerte', time: '20:30', price: 0, priceIsCustom: true });
    await add({ name: 'Sans prix', time: '21:00' });
  });
  await ctx.clickAria(/^Historique$/, 350);
  const tab = ctx.tabs().find((t) => (t.textContent || '').trim() === 'Par session');
  await ctx.act(async () => { ctx.click(tab); await ctx.sleep(300); });
  const open = ctx.buttons().find((b) => /^Statistiques de la session/.test(b.getAttribute('aria-label') || ''));
  await ctx.act(async () => { ctx.click(open); await ctx.sleep(400); });
  page = await ctx.waitFor(() => dialog(/^Session /), { label: 'page de session' });
});
test.after(() => ctx && ctx.cleanup());

test('prix manquant distingué d’une boisson gratuite, cohérent avec Dépenses', () => {
  assert.match(summary(), /5 €Dépense/);
  assert.match(summary(), /Prix1 boisson sans prix · 1 gratuite/);
  assert.match(spending(), /5 €Total dépensé/);
  assert.match(spending(), /1 boisson sans prix n’est pas comptée dans le total/);
});

// Le rendu suit le bus de données en différé : attendre l'état, puis vérifier.
const until = async (read, re, label) => {
  await ctx.waitFor(() => re.test(read()), { label }).catch(() => {});
  assert.match(read(), re, label);
};

test('le compte suit ajout, édition, prix de famille et annulation', async () => {
  await mutate(() => add({ name: 'Sans prix', time: '21:30' }));
  await until(summary, /2 boissons sans prix · 1 gratuite/, 'ajout');
  assert.match(spending(), /2 boissons sans prix ne sont pas comptées/);

  const later = (await ctx.window.dbManager.getAllDrinks()).find(d => d.time === '21:30');
  await mutate(() => ctx.window.updateDrink(later.id, { price: 4, priceIsCustom: true }));
  await until(summary, /9 €DépensePrix1 boisson sans prix · 1 gratuite/, 'édition');

  const fam = ctx.window.buildFamilies(await ctx.window.dbManager.getAllDrinks())
    .find(f => f.name === 'Sans prix');
  await mutate(() => ctx.window.applyReferenceToFamily(fam, 3));
  await until(summary, /12 €DépensePrix1 gratuite/, 'prix de référence appliqué à la famille');
  assert.doesNotMatch(spending(), /sans prix/);

  const paid = (await ctx.window.dbManager.getAllDrinks()).find(d => d.name === 'Payée');
  let snap;
  await mutate(async () => { snap = await ctx.window.deleteDrinkWithSnapshot(paid.id); });
  await until(summary, /7 €Dépense/, 'suppression');
  await mutate(() => ctx.window.restoreDrinks([snap]));
  await until(summary, /12 €DépensePrix1 gratuite/, 'annulation : retour à l’état précédent');
});
