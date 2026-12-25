// Onglet Historique, vue « Journal » : groupement par jour, recherche, édition d'une ENTRÉE vs édition de FAMILLE, suppression + undo.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
const NOW = new Date(2026, 5, 17, 18, 0).getTime();
const today = () => '2026-06-17';
const yesterday = () => '2026-06-16';

test.before(async () => {
  ctx = await bootApp({ now: NOW });
  await ctx.waitFor(() => ctx.text().includes('Bière'), { label: 'seed' });
  await ctx.act(async () => {
    // Famille A : deux entrées (aujourd'hui + hier).
    await ctx.window.addDrink({ name: 'Histo A', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 5, date: today(), time: '12:00' });
    await ctx.window.addDrink({ name: 'Histo A', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 5, date: yesterday(), time: '13:00' });
    // Catégorie avec espace final (legacy) : doit suivre le filtre « Bière ».
    await ctx.window.addDrink({ name: 'Histo B', category: 'Bière ', quantity: 25, unit: 'cL', alcoholContent: 6, date: today(), time: '14:00' });
    // Témoin dans une autre catégorie.
    await ctx.window.addDrink({ name: 'Histo C', category: 'Vin', quantity: 12, unit: 'cL', alcoholContent: 13, date: today(), time: '15:00' });
    await ctx.sleep(350);
  });
  await ctx.clickAria(/^Historique$/, 350);
  await ctx.clickText(/^Journal$/, 300);
  await ctx.waitFor(() => ctx.tabText().includes('Histo A'), { label: 'journal peuplé' });
});
test.after(() => ctx && ctx.cleanup());

const db = () => ctx.window.dbManager;

test('groupement par jour, dans l’ordre des heures ; chaque jour mène à sa session', async () => {
  const days = ctx.qa('section[data-hist-key]');
  assert.deepEqual(days.map((d) => d.dataset.histKey), [today(), yesterday()]);
  const text = days[0].textContent;
  assert.ok(text.indexOf('12:00') < text.indexOf('14:00') && text.indexOf('14:00') < text.indexOf('15:00'));
  const link = [...days[1].querySelectorAll('button')].find((b) => /^Statistiques de la session/.test(b.getAttribute('aria-label') || ''));
  await ctx.act(async () => { ctx.click(link); await ctx.sleep(400); });
  assert.ok(ctx.qa('[role="dialog"]').some((d) => /^Session /.test(d.getAttribute('aria-label') || '')), 'page de la session');
  await ctx.clickAria(/^Retour$/, 400);
});

test('« + » d’une ligne : la boisson est ajoutée maintenant, annulable', async () => {
  const before = (await db().getAllDrinks()).length;
  const plus = ctx.buttons().find((b) => b.getAttribute('aria-label') === 'Ajouter Histo C à nouveau');
  await ctx.pointerTap(plus, 500);
  assert.equal((await db().getAllDrinks()).length, before + 1);
  await ctx.clickText(/^Annuler$/, 500);
  assert.equal((await db().getAllDrinks()).length, before);
});

test('recherche : une catégorie ou un nom, espace final « Bière  » compris', async () => {
  await ctx.clickAria(/^Rechercher$/);
  const search = ctx.document.activeElement;
  await ctx.setInput(search, 'biere', 400);
  assert.ok(ctx.tabText().includes('Histo A') && ctx.tabText().includes('Histo B'), 'toute la catégorie');
  assert.ok(!ctx.tabText().includes('Histo C'), 'le vin est masqué');
  await ctx.setInput(search, 'Histo C', 400);
  assert.ok(ctx.tabText().includes('Histo C') && !ctx.tabText().includes('Histo A'));
  await ctx.clickAria(/^Rechercher$/, 300);
  assert.ok(ctx.tabText().includes('Histo A'), 'refermée : tout revient');
});

test('corriger le début d’une boisson finie à l’ajout : la fin suit (pas 23 h 30 de dégustation)', async () => {
  const day = yesterday();
  let id;
  await ctx.act(async () => {
    ({ id } = await ctx.window.addDrink({ name: 'Finie direct', category: 'Bière', quantity: 50, unit: 'cL', alcoholContent: 6,
      date: day, time: '20:00', endedAt: new Date(`${day}T20:00`).toISOString() }));
    await ctx.sleep(300);
  });
  const open = async () => {
    await ctx.waitFor(() => ctx.buttons().some((b) => /^Modifier Finie direct/.test(b.getAttribute('aria-label') || '')), { label: 'ligne du Journal' });
    await ctx.clickAria(/^Modifier Finie direct/, 300);
    await ctx.waitFor(() => ctx.findInputByAria(/^Heure de fin$/), { label: 'EditEntrySheet' });
  };
  const saved = async () => (await db().getAllDrinks()).find((d) => d.id === id);
  await open();
  await ctx.setInput(ctx.findInputByAria(/^Heure$/), '20:30');
  assert.equal(ctx.findInputByAria(/^Heure de fin$/).value, '20:30', 'la fin affichée suit');
  await ctx.clickText(/^Enregistrer$/, 400);
  assert.equal((await saved()).time, '20:30');
  assert.equal((await saved()).endedAt, new Date(`${day}T20:30`).toISOString());
  await open();
  await ctx.setInput(ctx.findInputByAria(/^Heure de fin$/), '20:50');
  await ctx.setInput(ctx.findInputByAria(/^Heure$/), '20:40');
  await ctx.clickText(/^Enregistrer$/, 400);
  assert.equal((await saved()).endedAt, new Date(`${day}T20:50`).toISOString(), 'fin choisie à la main : gardée');
  await ctx.act(async () => { await ctx.window.deleteDrink(id); await ctx.sleep(300); });
});

test('éditer une ENTRÉE ne touche pas le reste de la famille', async () => {
  const entryBtn = ctx.buttons().find((b) => /^Modifier Histo A/.test(b.getAttribute('aria-label') || ''));
  assert.ok(entryBtn, 'entrée cliquable');
  await ctx.act(async () => { ctx.click(entryBtn); await ctx.sleep(300); });
  await ctx.waitFor(() => ctx.findInputByAria(/^Quantité$/), { label: 'EditEntrySheet' });
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '40');
  const degree = ctx.findInputByAria(/^Degré d'alcool$/);
  await ctx.setInput(degree, '');
  await ctx.clickText(/^Enregistrer$/);
  assert.match(ctx.text(), /Indique le degré/);
  await ctx.setInput(degree, '5');
  await ctx.clickText(/^Enregistrer$/, 400);

  const fam = (await db().getAllDrinks()).filter((d) => d.name === 'Histo A');
  assert.equal(fam.length, 2);
  const qtys = fam.map((d) => d.quantity).sort((a, b) => a - b);
  assert.deepEqual(qtys, [33, 40], 'une seule entrée modifiée, l’autre intacte');
  const edited = fam.find((d) => d.quantity === 40);
  assert.equal(edited.quantityInCL, 40, 'quantityInCL recalculé');
});

test('éditer une FAMILLE cascade sur toutes ses entrées (updateFamily)', async () => {
  const drinks = await db().getAllDrinks();
  const fams = ctx.window.buildFamilies(drinks, {}, {});
  const famB = fams.find((f) => f.name === 'Histo B');
  assert.ok(famB);
  await ctx.act(async () => {
    await ctx.window.updateFamily(famB, { category: 'Vin' });
    await ctx.sleep(300);
  });
  const moved = (await db().getAllDrinks()).filter((d) => d.name === 'Histo B');
  assert.ok(moved.every((d) => d.category === 'Vin'), 'toutes les entrées déplacées');
});

test('un événement noté un jour sans boisson (1 h du matin) a quand même sa ligne', async () => {
  await ctx.act(async () => {
    await ctx.window.addEvent({ type: 'vomit', at: new Date(2026, 5, 15, 1, 0).toISOString() });
  });
  const day = await ctx.waitFor(() => ctx.q('[data-hist-key="2026-06-15"]'), { label: 'jour créé pour l’événement' });
  assert.match(day.textContent, /Vomi/);
  assert.equal(ctx.qa('[data-hist-key]').at(-1), day, 'à sa place, après les jours plus récents');
});

test('suppression (couche danger) + undo via le toast', async () => {
  const before = await db().getAllDrinks();
  const del = ctx.qa('span').find((s) => s.textContent === 'Supprimer');
  assert.ok(del, 'couche de suppression présente');
  await ctx.act(async () => { ctx.click(del); await ctx.sleep(350); });

  const mid = await db().getAllDrinks();
  assert.equal(mid.length, before.length - 1, 'entrée supprimée');
  assert.match(ctx.text(), /Boisson supprimée/, 'toast avec undo');

  await ctx.clickText(/^Annuler$/, 350);
  const after = await db().getAllDrinks();
  assert.equal(after.length, before.length, 'restoreDrinks a restauré l’entrée');
  assert.match(ctx.text(), /Suppression annulée/);
  // Mêmes boissons (l'id peut changer, pas l'identité).
  const names = (arr) => arr.map((d) => `${d.name}|${d.date}|${d.time}`).sort();
  assert.deepEqual(names(after), names(before));
});
