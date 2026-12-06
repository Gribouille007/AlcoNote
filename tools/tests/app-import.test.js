// Import d'une sauvegarde : il ÉCRASE toutes les données, donc il passe par un
// Confirm destructif (constat B1 de la revue 2026-12-06 : un fichier choisi
// par erreur remplaçait tout, sans dialogue).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
const db = () => ctx.window.dbManager;
const names = async () => (await db().getAllDrinks()).map((d) => d.name).sort();

const BACKUP = JSON.stringify({
  version: '1.0', exportDate: '2025-01-02T10:00:00.000Z',
  categories: [{ id: 1, name: 'Vin', drinkCount: 1 }],
  drinks: [{ id: 1, uid: 'old1', name: 'Vieux', category: 'Vin', quantity: 12, unit: 'cL',
    alcoholContent: 12, date: '2025-01-01', time: '20:00' }],
  settings: [], drinkRatings: [],
});

async function pickFile(content) {
  const input = ctx.q('input[type="file"]');
  assert.ok(input, 'input fichier présent');
  const file = new ctx.window.File([content], 'alconote.json', { type: 'application/json' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await ctx.act(async () => {
    input.dispatchEvent(new ctx.window.Event('change', { bubbles: true }));
    await ctx.sleep(300);
  });
}

test.before(async () => {
  ctx = await bootApp();
  await ctx.waitFor(() => ctx.text().includes('Bière'), { label: 'seed' });
  for (const name of ['Récent A', 'Récent B']) {
    await ctx.window.addDrink({ name, category: 'Bière', quantity: 25, unit: 'cL',
      alcoholContent: 5, date: '2026-12-05', time: '20:00' });
  }
  await ctx.clickAria(/Ouvrir les paramètres/, 350);
  await ctx.waitFor(() => ctx.text().includes('Importer'), { label: 'tiroir ouvert' });
});
test.after(() => ctx && ctx.cleanup());

test('import : Confirm destructif AVANT toute écriture ; Annuler ne touche à rien', async () => {
  await pickFile(BACKUP);
  await ctx.waitFor(() => /Remplacer toutes les données \?/.test(ctx.text()), { label: 'Confirm affiché' });
  assert.match(ctx.text(), /2 boissons actuelles/, 'nombre actuel annoncé');
  assert.match(ctx.text(), /1 boisson du fichier/, 'nombre du fichier annoncé');
  assert.deepEqual(await names(), ['Récent A', 'Récent B'], 'rien d’écrit avant validation');
  await ctx.clickText(/^Annuler$/, 400);
  assert.deepEqual(await names(), ['Récent A', 'Récent B'], 'annulation : données intactes');
});

test('import : confirmé → données remplacées', async () => {
  await pickFile(BACKUP);
  await ctx.waitFor(() => /Remplacer toutes les données \?/.test(ctx.text()), { label: 'Confirm affiché' });
  await ctx.clickText(/^Remplacer$/, 500);
  await ctx.waitFor(async () => (await names()).join() === 'Vieux', { label: 'import appliqué' });
});

test('import : fichier illisible → refusé sans dialogue ni écriture', async () => {
  const before = await names();
  await pickFile('pas du json');
  assert.doesNotMatch(ctx.text(), /Remplacer toutes les données \?/);
  assert.deepEqual(await names(), before);
});
