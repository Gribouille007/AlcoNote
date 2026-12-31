// Une boisson = une ligne, plusieurs contenances : ce qui vaut pour toute la
// boisson (nom, catégorie), la fiche d'un favori, la suppression de la
// dernière entrée d'une contenance ; panneau du « + » (focus, « Annuler »).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
test.before(async () => {
  ctx = await bootApp();
  await ctx.act(async () => {
    const day = (n) => ctx.window.localDate(new Date(Date.now() - n * 86_400_000));
    const add = (name, quantity, n) => ctx.window.addDrink({
      name, category: 'Bière', quantity, unit: 'cL', alcoholContent: 5, date: day(n), time: '20:00',
    });
    await add('Pils', 25, 2); await add('Pils', 25, 3); await add('Pils', 25, 4);
    await add('Pils', 50, 5);
    await add('Pils', 25, 6);
    await add('Rousse', 33, 7);
    await ctx.window.setReferencePrice({ name: 'Pils', quantity: 50, unit: 'cL', alcohol: 5 }, 6);
    await ctx.window.toggleFavoriteFamily({ name: 'Pils', quantity: 50, unit: 'cL', alcohol: 5 });
    await ctx.sleep(350);
  });
  await ctx.waitFor(() => ctx.q('[role="list"][aria-label="Favoris"]'), { label: 'favori listé' });
});
test.after(() => ctx && ctx.cleanup());

const db = () => ctx.window.dbManager;
const sheet = () => ctx.q('[role="dialog"]');
const picked = () => sheet().querySelector('[aria-label="Contenances"] [aria-pressed="true"]').textContent;
const pils = async (name = 'Pils') => (await db().getAllDrinks()).filter((d) => d.name === name);
const inSheet = async (pick, ms = 350) => {
  const el = [...sheet().querySelectorAll('button, [role="radio"]')].find(pick);
  assert.ok(el, 'contrôle présent dans la fiche');
  await ctx.act(async () => { ctx.click(el); await ctx.sleep(ms); });
};

test('favori : la fiche s’ouvre sur la contenance ÉPINGLÉE, pas sur la plus bue', async () => {
  await ctx.clickAria(/Voir les détails de Pils/, 300);
  assert.equal(picked(), '50 cL');
  assert.ok(sheet().querySelector('[aria-label="Retirer Pils des favoris"]'), 'étoile pleine');
});

test('déplacer une boisson : toutes ses contenances changent de catégorie', async () => {
  await inSheet((b) => /Déplacer vers une autre catégorie/.test(b.textContent));
  await inSheet((b) => b.getAttribute('role') === 'radio' && b.textContent === 'Autre', 450);
  assert.deepEqual([...new Set((await pils()).map((d) => d.category))], ['Autre']);
  assert.equal((await db().getAllDrinks()).find((d) => d.name === 'Rousse').category, 'Bière', 'les autres boissons restent');
});

test('renommer une boisson : toutes ses contenances suivent, avec leur prix et leur épingle', async () => {
  // Depuis la 25 cL : la 50 cL, elle, porte le prix et l'épingle.
  await inSheet((b) => b.textContent === '25 cL', 150);
  await inSheet((b) => /^\s*Modifier$/.test(b.textContent));
  await ctx.waitFor(() => ctx.findInputByAria(/^Nom$/), { label: 'EditFamilySheet' });
  await ctx.setInput(ctx.findInputByAria(/^Nom$/), 'Pilsner');
  await ctx.setInput(ctx.findInputByAria(/^Degré d'alcool$/), '4.9');
  await ctx.clickText(/^Enregistrer$/, 600);
  assert.equal((await pils()).length, 0, 'plus aucune « Pils »');
  const sizes = (await pils('Pilsner')).map((d) => `${d.quantity}:${d.alcoholContent}`).sort();
  assert.deepEqual(sizes, ['25:4.9', '25:4.9', '25:4.9', '25:4.9', '50:5'], 'le degré ne change que pour la 25 cL');
  const key = ctx.window.familyKey('Pilsner', 50, 'cL', 5);
  assert.deepEqual(JSON.parse(await db().getSetting('fav.families')), [key]);
  const settings = await db().getAllSettings();
  assert.equal(settings[`price.ref.${key}`], 6, 'prix de référence de la 50 cL gardé');
  assert.ok(!(`price.ref.${ctx.window.familyKey('Pils', 50, 'cL', 5)}` in settings), 'ancienne clé effacée');
});

test('supprimer la dernière entrée d’une contenance : la fiche passe à une autre, puis se ferme', async () => {
  await ctx.clickAria(/Voir les détails de Pilsner/, 300);
  assert.match(sheet().textContent, /50 cL.*Historique · 1 entrée/);
  await inSheet((b) => b.getAttribute('aria-label') === 'Supprimer cette entrée', 450);
  await ctx.waitFor(() => /Historique · 4 entrées/.test(sheet().textContent), { label: 'la 25 cL prend le relais' });
  await inSheet((b) => b.getAttribute('aria-label') === 'Fermer', 400);
  await ctx.clickAria(/Voir les détails de Rousse/, 300);
  await inSheet((b) => b.getAttribute('aria-label') === 'Supprimer cette entrée', 600);
  await ctx.waitFor(() => !sheet(), { label: 'plus rien à montrer : fermée' });
});

test('panneau du « + » : focus sur « Boisson », rendu au « + » par Échap ; « Annuler » reste possible', async () => {
  const before = (await db().getAllDrinks()).length;
  await ctx.pointerTap(ctx.buttons().find((b) => /^Ajouter Pilsner \(25 cL/.test(b.getAttribute('aria-label') || '')), 350);
  const plus = ctx.q('[aria-haspopup="menu"]');
  plus.focus();
  await ctx.act(async () => { ctx.click(plus); await ctx.sleep(300); });
  assert.equal(ctx.document.activeElement.getAttribute('aria-label'), 'Ajouter une boisson');
  await ctx.act(async () => {
    ctx.document.activeElement.dispatchEvent(new ctx.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await ctx.sleep(300);
  });
  assert.ok(!ctx.q('[role="menu"]'), 'refermé');
  assert.ok(ctx.document.activeElement === plus, 'focus rendu');
  await ctx.act(async () => { ctx.click(plus); await ctx.sleep(300); });
  await ctx.clickText(/^Annuler$/, 400);
  assert.equal((await db().getAllDrinks()).length, before, 'ajout annulé, panneau ouvert');
  await ctx.act(async () => { ctx.click(plus); await ctx.sleep(300); });
});

test('panneau du « + » : changer d’onglet au clavier ne ramène pas le focus au « + »', async () => {
  const plus = ctx.q('[aria-haspopup="menu"]');
  plus.focus();
  await ctx.act(async () => { ctx.click(plus); await ctx.sleep(300); });
  assert.ok(ctx.q('[role="menu"]'), 'panneau ouvert');
  const tab = ctx.tabs().find((el) => el.getAttribute('aria-label') === 'Historique');
  tab.focus();
  await ctx.act(async () => { ctx.click(tab); await ctx.sleep(300); });
  assert.ok(!ctx.q('[role="menu"]'), 'refermé');
  assert.ok(ctx.document.activeElement === tab, 'focus resté sur l’onglet');
  await ctx.clickAria(/^Catégories$/, 250);
});

test('même nom, deux degrés : renommer l’une laisse l’autre ; déplacer emporte les deux', async () => {
  const date = ctx.window.localDate(new Date(Date.now() - 3 * 86_400_000));
  await ctx.act(async () => {
    for (const [quantity, alcoholContent, n] of [[33, 8, 1], [33, 10, 2], [75, 10, 1]]) {
      for (let i = 0; i < n; i++) await ctx.window.addDrink({ name: 'Chouffe', category: 'Bière', quantity, unit: 'cL', alcoholContent, date, time: `2${i}:00` });
    }
    await ctx.sleep(350);
  });
  await ctx.waitFor(() => ctx.buttons().some((b) => /Voir les détails de Chouffe/.test(b.getAttribute('aria-label') || '')), { label: 'Chouffe listée' });
  await ctx.clickAria(/Voir les détails de Chouffe/, 300);
  assert.equal(picked(), '33 cL · 10°');
  await inSheet((b) => /Déplacer vers une autre catégorie/.test(b.textContent));
  await inSheet((b) => b.getAttribute('role') === 'radio' && b.textContent === 'Autre', 450);
  assert.ok((await pils('Chouffe')).every((d) => d.category === 'Autre'), 'catégorie : toute la boisson');
  await inSheet((b) => /^\s*Modifier$/.test(b.textContent));
  await ctx.waitFor(() => ctx.findInputByAria(/^Nom$/), { label: 'EditFamilySheet' });
  await ctx.setInput(ctx.findInputByAria(/^Nom$/), "N'Ice Chouffe");
  await ctx.clickText(/^Enregistrer$/, 600);
  assert.deepEqual((await pils('Chouffe')).map((d) => d.alcoholContent), [8], 'la 8° garde son nom');
  assert.deepEqual((await pils("N'Ice Chouffe")).map((d) => `${d.quantity}:${d.alcoholContent}`).sort(),
    ['33:10', '33:10', '75:10'], 'la 75 cL de même degré suit');
});

test('déplacer puis supprimer la dernière entrée sans fermer : la fiche passe à l’autre contenance', async () => {
  await ctx.clickAria(/Voir les détails de N'Ice Chouffe/, 300);
  await inSheet((b) => b.textContent === '75 cL', 150);
  await inSheet((b) => /Déplacer vers une autre catégorie/.test(b.textContent));
  await inSheet((b) => b.getAttribute('role') === 'radio' && b.textContent === 'Vin', 450);
  await inSheet((b) => b.getAttribute('aria-label') === 'Supprimer cette entrée', 100);
  await ctx.waitFor(() => sheet() && /33 cL.*Historique · 2 entrées/.test(sheet().textContent), { label: 'la 33 cL prend le relais' });
});

// Édition de la contenance affichée : ouvre la fiche, puis « Modifier ».
const editDrink = async (name, pill) => {
  await ctx.waitFor(() => ctx.buttons().some((b) => b.getAttribute('aria-label') === `Voir les détails de ${name}`), { label: `${name} listée` });
  await ctx.clickAria(new RegExp(`^Voir les détails de ${name}$`), 300);
  if (pill) await inSheet((b) => b.textContent === pill, 150);
  await inSheet((b) => /^\s*Modifier$/.test(b.textContent));
  await ctx.waitFor(() => ctx.findInputByAria(/^Nom$/), { label: 'EditFamilySheet' });
};
const addAll = (rows) => ctx.act(async () => {
  for (const [name, quantity, alcoholContent] of rows) {
    await ctx.window.addDrink({ name, category: 'Bière', quantity, unit: 'cL', alcoholContent, date: '2026-01-05', time: '20:00' });
  }
  await ctx.sleep(350);
});
const like = (name, quantity, alcohol) => ({ name, quantity, unit: 'cL', alcohol });
const price = (f) => db().getSetting(ctx.window.familyPriceKey(f));
const rating = async (name) => (await db().db.drinkRatings.get(name) || {}).rating || 0;

test('corriger une majuscule vaut pour tous les degrés', async () => {
  await ctx.act(async () => { if (sheet()) ctx.click(sheet().querySelector('[aria-label="Fermer"]')); await ctx.sleep(400); });
  await addAll([['kwak', 33, 8], ['kwak', 33, 9]]);
  await editDrink('kwak', '33 cL · 9°');
  await ctx.setInput(ctx.findInputByAria(/^Nom$/), 'Kwak');
  await ctx.clickText(/^Enregistrer$/, 600);
  assert.equal((await pils('kwak')).length, 0);
  assert.equal((await pils('Kwak')).length, 2);
});

test('renommer vers une boisson existante : son prix et sa note restent', async () => {
  await addAll([['Orvall', 33, 6], ['Orval', 33, 6]]);
  await ctx.act(async () => {
    await ctx.window.setReferencePrice(like('Orval', 33, 6), 5);
    await ctx.window.saveRating('Orval', 4);
    await ctx.sleep(200);
  });
  await editDrink('Orvall');
  await ctx.setInput(ctx.findInputByAria(/^Nom$/), 'Orval');
  await ctx.clickText(/^Enregistrer$/, 600);
  assert.equal((await pils('Orval')).length, 2);
  assert.equal(await price(like('Orval', 33, 6)), 5);
  assert.equal(await rating('orval'), 4);
});

test('une entrée renommée vers une boisson existante garde la note de celle-ci', async () => {
  await addAll([['Orvall', 33, 6]]);
  await ctx.waitFor(() => ctx.buttons().some((b) => b.getAttribute('aria-label') === 'Voir les détails de Orvall'), { label: 'Orvall listée' });
  await ctx.clickAria(/^Voir les détails de Orvall$/, 300);
  await inSheet((b) => /^Modifier l'entrée/.test(b.getAttribute('aria-label') || ''));
  await ctx.waitFor(() => ctx.findInputByAria(/^Nom/), { label: 'EditEntrySheet' });
  await ctx.setInput(ctx.findInputByAria(/^Nom/), 'Orval');
  await ctx.clickText(/^Enregistrer$/, 600);
  assert.equal((await pils('Orval')).length, 3);
  assert.equal(await rating('orval'), 4);
});

test('nom et contenance changés ensemble : le prix de la contenance rejointe prime', async () => {
  await addAll([['Leffe', 25, 6], ['Leffe', 50, 6]]);
  await ctx.act(async () => {
    await ctx.window.setReferencePrice(like('Leffe', 25, 6), 3);
    await ctx.window.setReferencePrice(like('Leffe', 50, 6), 6);
    await ctx.sleep(200);
  });
  await editDrink('Leffe', '25 cL');
  await ctx.setInput(ctx.findInputByAria(/^Nom$/), 'Leffe blonde');
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '50');
  await ctx.clickText(/^Enregistrer$/, 600);
  assert.equal((await pils('Leffe blonde')).length, 2);
  assert.equal(await price(like('Leffe blonde', 50, 6)), 6);
  assert.equal(await price(like('Leffe', 25, 6)), null, 'pas de prix orphelin');
});

test('prix d’une entrée : « perso » seulement si on a modifié le PRIX', async () => {
  await ctx.act(async () => {
    await ctx.window.addDrink({ name: 'Duvel', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 8.5, date: '2026-01-06', time: '20:00', price: 4 });
    await ctx.sleep(350);
  });
  const duvel = async () => { const [d] = await pils('Duvel'); return [d.time, d.price, !!d.priceIsCustom]; };
  // `at` : heure affichée sur la ligne, donc fiche à jour avant de la rouvrir.
  const edit = async (at, label, value) => {
    const row = (b) => (b.getAttribute('aria-label') || '').startsWith("Modifier l'entrée") && b.textContent.includes(at);
    await ctx.waitFor(() => [...sheet().querySelectorAll('button')].some(row), { label: `entrée de ${at}` });
    await inSheet(row);
    await ctx.waitFor(() => ctx.findInputByAria(label), { label: 'EditEntrySheet' });
    await ctx.setInput(ctx.findInputByAria(label), value);
    await ctx.clickText(/^Enregistrer$/, 100);
    await ctx.waitFor(() => !ctx.findInputByAria(/^Heure$/), { label: 'enregistré et refermé' });
  };
  await ctx.waitFor(() => ctx.buttons().some((x) => x.getAttribute('aria-label') === 'Voir les détails de Duvel'), { label: 'Duvel listée' });
  await ctx.clickAria(/^Voir les détails de Duvel$/, 300);
  // La fiche reste ouverte sous la feuille d'édition.
  await edit('20:00', /^Heure$/, '21:00');
  assert.deepEqual(await duvel(), ['21:00', 4, false], 'heure seule : suit toujours la référence');
  await edit('21:00', /^Prix/, '5');
  assert.deepEqual(await duvel(), ['21:00', 5, true]);
  await edit('21:00', /^Heure$/, '22:00');
  assert.deepEqual(await duvel(), ['22:00', 5, true], 'un prix perso le reste');
  await edit('22:00', /^Prix/, '');
  assert.deepEqual(await duvel(), ['22:00', null, false], 'vidé : revient à la référence');
});

test('nouveau prix de référence : appliqué aux boissons sauf aux prix perso, ou à aucune si l’option est coupée', async () => {
  await ctx.act(async () => { if (sheet()) ctx.click(sheet().querySelector('[aria-label="Fermer"]')); await ctx.sleep(400); });
  await ctx.act(async () => {
    const add = (o) => ctx.window.addDrink({ name: 'Chimay', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 9, date: '2026-01-07', time: '20:00', ...o });
    await add({ price: 4 }); await add({ price: 9, priceIsCustom: true }); await add({ price: 7, quantity: 75 });
    await ctx.sleep(350);
  });
  const prices = async () => (await pils('Chimay')).map((d) => `${d.quantity}:${d.price}`).sort();
  await editDrink('Chimay', '33 cL');
  await ctx.setInput(ctx.findInputByAria(/^Prix de référence$/), '5');
  await ctx.clickText(/^Enregistrer$/, 600);
  assert.deepEqual(await prices(), ['33:5', '33:9', '75:7']);
  await editDrink('Chimay', '33 cL');
  await ctx.setInput(ctx.findInputByAria(/^Prix de référence$/), '6');
  await ctx.act(async () => { ctx.click(ctx.q('[role="switch"][aria-label="Mettre à jour les boissons existantes"]')); await ctx.sleep(80); });
  await ctx.clickText(/^Enregistrer$/, 600);
  assert.deepEqual(await prices(), ['33:5', '33:9', '75:7'], 'passé intact');
  assert.equal(await price(like('Chimay', 33, 9)), 6, 'les prochains ajouts à 6 €');
});

// donnees-C3 : le prix revient (repli de buildFamilies), l'écran le dit avant.
test('prix de référence vidé sans toucher aux boissons : l’écran prévient qu’il sera repris', async () => {
  const hint = /Laissé vide, le prix reste celui de la dernière boisson \(5 €\)/;
  await editDrink('Chimay', '33 cL');
  assert.doesNotMatch(ctx.text(), hint);
  await ctx.setInput(ctx.findInputByAria(/^Prix de référence$/), '');
  assert.doesNotMatch(ctx.text(), hint, 'option active : le prix part vraiment');
  await ctx.act(async () => { ctx.click(ctx.q('[role="switch"][aria-label="Mettre à jour les boissons existantes"]')); await ctx.sleep(80); });
  assert.match(ctx.text(), hint);
  await ctx.clickText(/^Enregistrer$/, 600);
  await editDrink('Chimay', '33 cL');
  assert.equal(ctx.findInputByAria(/^Prix de référence$/).value, '5', 'comme annoncé');
  await ctx.setInput(ctx.findInputByAria(/^Prix de référence$/), '');
  await ctx.clickText(/^Enregistrer$/, 600);
  await editDrink('Chimay', '33 cL');
  assert.equal(ctx.findInputByAria(/^Prix de référence$/).value, '', 'option active : enlevé');
  await ctx.clickText(/^Annuler$/, 400);
});

test('« Supprimer toutes les entrées » : la contenance affichée seulement ; « Annuler » rend tout', async () => {
  const lieu = { latitude: 50, longitude: 4, address: 'Rue Fictive' };
  await ctx.act(async () => {
    const add = (o) => ctx.window.addDrink({ name: 'Westmalle', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 9.5, date: '2026-01-08', time: '20:00', ...o });
    await add({ price: 9, priceIsCustom: true, location: lieu, with: ['p1'], barcode: '96385074', endedAt: '2026-01-08T20:30:00.000Z' });
    await add({ time: '22:00' }); await add({ quantity: 75 });
    await ctx.sleep(350);
  });
  // L'id local et les horodatages techniques changent au retour ; tout le reste, uid de partage compris, revient.
  const rows = async () => (await pils('Westmalle')).map(({ id, createdAt, updatedAt, ...d }) => d).sort((a, b) => a.uid.localeCompare(b.uid));
  const before = await rows();
  await editDrink('Westmalle', '33 cL');
  await ctx.clickText(/^Supprimer toutes les entrées$/, 600);
  assert.deepEqual((await rows()).map((d) => d.quantity), [75]);
  await ctx.clickText(/^Annuler$/, 600);
  assert.deepEqual(await rows(), before);
});

// donnees-I9 : le tap sur la ligne arrive avant que la liste se soit relue.
test('toucher une entrée pendant sa suppression : la modification se ferme, sans « non trouvée »', async () => {
  await addAll([['Fugace', 33, 6], ['Fugace', 33, 6]]);
  await ctx.waitFor(() => ctx.q('[aria-label="Voir les détails de Fugace"]'), { label: 'Fugace listée' });
  await ctx.clickAria(/^Voir les détails de Fugace$/, 300);
  const row = sheet().querySelector('[aria-label^="Modifier l\'entrée du"]');
  await ctx.act(async () => {
    ctx.click(sheet().querySelector('[aria-label="Supprimer cette entrée"]'));
    ctx.click(row);
    await ctx.sleep(700);
  });
  assert.equal((await pils('Fugace')).length, 1);
  await ctx.waitFor(() => !ctx.findInputByAria(/^Heure de fin$/), { label: 'plus rien à modifier : fermée' });
  assert.ok(sheet(), 'la fiche, elle, reste ouverte');
  await ctx.clickAria(/^Modifier l'entrée du/, 300);
  assert.ok(ctx.findInputByAria(/^Heure de fin$/), 'l’autre entrée se modifie toujours');
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '40');
  await ctx.clickText(/^Enregistrer$/, 600);
  assert.equal((await pils('Fugace'))[0].quantity, 40);
});
