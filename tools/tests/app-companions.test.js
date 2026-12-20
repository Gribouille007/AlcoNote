// Parcours compagnons (cahier v4 § 8) : champ « Avec… », reprise dans la
// session ouverte, réglage des souvenirs et suppression d'un compagnon.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
test.before(async () => {
  ctx = await bootApp();
  await ctx.waitFor(() => ctx.text().includes('Bière'), { label: 'seed' });
});
test.after(() => ctx && ctx.cleanup());

const db = () => ctx.window.dbManager;

async function addDrink(name) {
  await ctx.openAddDrink(250);
  await ctx.waitFor(() => ctx.findInputByAria(/^Boisson$/), { label: 'AddDrinkSheet' });
  await ctx.setInput(ctx.findInputByAria(/^Boisson$/), name);
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '25');
  await ctx.setInput(ctx.findInputByAria(/^Degré d'alcool$/), '5');
}

test('« Avec… » : nouveau compagnon, stocké sur la boisson, repris tant que la session est ouverte', async () => {
  await addDrink('Pils duo');
  await ctx.clickAria(/^Nouveau compagnon$/, 150);
  await ctx.setInput(ctx.findInputByAria(/^Nom du compagnon$/), 'Léa');
  await ctx.clickText(/^Ajouter$/, 300);
  const [lea] = await db().getAllPeople();
  assert.equal(lea.name, 'Léa');
  await ctx.waitFor(() => ctx.buttons().some(b => b.textContent === 'Léa' && b.getAttribute('aria-pressed') === 'true'),
    { label: 'pastille sélectionnée' });
  await ctx.clickText(/^Je commence$/, 450);
  const d = (await db().getAllDrinks()).find(x => x.name === 'Pils duo');
  assert.deepEqual(d.with, [lea.uid]);

  await addDrink('Pils duo 2');
  const chip = ctx.buttons().find(b => b.textContent === 'Léa');
  assert.equal(chip.getAttribute('aria-pressed'), 'true', 'repris de la boisson précédente');
  await ctx.clickText(/^Je commence$/, 450);
  const d2 = (await db().getAllDrinks()).find(x => x.name === 'Pils duo 2');
  assert.deepEqual(d2.with, [lea.uid]);
});

test('Paramètres › Compagnons : souvenirs désactivables, suppression qui nettoie les boissons', async () => {
  await ctx.clickAria(/^Ouvrir les paramètres$/, 300);
  await ctx.waitFor(() => ctx.text().includes('Compagnons'), { label: 'groupe Compagnons' });
  await ctx.clickAria(/^Souvenirs$/, 200);
  assert.equal(await db().getSetting('companions.memories'), false);
  await ctx.clickAria(/^Supprimer Léa$/, 250);
  await ctx.clickText(/^Supprimer$/, 400);
  assert.equal((await db().getAllPeople()).length, 0);
  const d = (await db().getAllDrinks()).find(x => x.name === 'Pils duo');
  assert.deepEqual(d.with, []);
});
