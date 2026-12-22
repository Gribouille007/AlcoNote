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

test('RÉGRESSION : un nom tapé sans « Ajouter » est gardé à l’enregistrement du formulaire', async () => {
  await addDrink('Pils brouillon');
  await ctx.clickAria(/^Nouveau compagnon$/, 150);
  await ctx.setInput(ctx.findInputByAria(/^Nom du compagnon$/), 'Zoé');
  await ctx.clickText(/^Je commence$/, 450);
  const people = await db().getAllPeople();
  const uid = (n) => people.find(p => p.name === n).uid;
  const d = (await db().getAllDrinks()).find(x => x.name === 'Pils brouillon');
  assert.deepEqual(d.with, [uid('Léa'), uid('Zoé')]);
  await db().deletePerson(people.find(p => p.name === 'Zoé').id);
});

test('RÉGRESSION : page de session, un nom tapé puis « Enregistrer » est ajouté à toute la session', async () => {
  const date = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
  for (const time of ['20:00', '21:00']) {
    await ctx.act(() => ctx.window.addDrink({ name: 'Soirée passée', category: 'Bière', quantity: 50, unit: 'cL', alcoholContent: 5, date, time }));
  }
  await ctx.clickText(/^Historique$/, 300);
  await ctx.clickText(/^Par session$/, 400);
  const past = ctx.buttons().filter(b => /^Statistiques de la session/.test(b.getAttribute('aria-label') || '')).pop();
  await ctx.act(async () => { past.click(); await ctx.sleep(500); });
  await ctx.clickAria(/^Ajouter des compagnons$/, 300);
  await ctx.clickAria(/^Nouveau compagnon$/, 150);
  await ctx.setInput(ctx.findInputByAria(/^Nom du compagnon$/), 'Marc');
  await ctx.clickText(/^Enregistrer$/, 500);
  const marc = (await db().getAllPeople()).find(p => p.name === 'Marc');
  assert.ok(marc, 'personne créée');
  const ds = (await db().getAllDrinks()).filter(x => x.name === 'Soirée passée');
  assert.deepEqual(ds.map(d => d.with), [[marc.uid], [marc.uid]]);
  await ctx.waitFor(() => ctx.buttons().some(b => /^Avec Marc/.test(b.getAttribute('aria-label') || '')), { label: 'ligne « Avec : Marc »' });
  await db().deletePerson(marc.id);
  await ctx.clickAria(/^Retour$/, 400);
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
