// Flux d'ajout de boisson : AddDrinkSheet (NumberField virgule ET point,
// chips de catégorie, toggle d'unité) + prefill « Ajouter à nouveau ».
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

async function openAddSheet() {
  await ctx.openAddDrink(250);
  await ctx.waitFor(() => ctx.findInputByAria(/^Boisson$/), { label: 'AddDrinkSheet ouverte' });
}

async function pickRadio(text) {
  const el = ctx.qa('[role="radio"]').find((b) => b.textContent === text);
  assert.ok(el, `radio « ${text} » présent`);
  await ctx.act(async () => { ctx.click(el); await ctx.sleep(60); });
}

test('ajout — la VIRGULE décimale est acceptée (NumberField)', async () => {
  await openAddSheet();
  await ctx.setInput(ctx.findInputByAria(/^Boisson$/), 'Test Pils');
  await pickRadio('Bière');
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '33');
  await ctx.setInput(ctx.findInputByAria(/^Degré d'alcool$/), '5,5');
  await ctx.clickText(/^Je commence$/, 400);

  const d = (await db().getAllDrinks()).find((x) => x.name === 'Test Pils');
  assert.ok(d, 'boisson en DB');
  assert.equal(d.alcoholContent, 5.5, 'virgule parsée en 5.5');
  assert.equal(d.quantity, 33);
  assert.equal(d.quantityInCL, 33);
  assert.equal(d.category, 'Bière');
  assert.ok(d.uid, 'uid présent');
  assert.equal(ctx.findInputByAria(/^Boisson$/), undefined, 'sheet fermée après enregistrement');
});

test('ajout — le POINT décimal + unité L (conversion en cL)', async () => {
  await openAddSheet();
  await ctx.setInput(ctx.findInputByAria(/^Boisson$/), 'Test Litre');
  await pickRadio('Vin');
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '0.5');
  await pickRadio('L');
  await ctx.setInput(ctx.findInputByAria(/^Degré d'alcool$/), '8.5');
  await ctx.clickText(/^Je commence$/, 400);

  const d = (await db().getAllDrinks()).find((x) => x.name === 'Test Litre');
  assert.ok(d);
  assert.equal(d.alcoholContent, 8.5);
  assert.equal(d.quantityInCL, 50, '0,5 L → 50 cL');
  assert.equal(d.unit, 'L');
});

test('ajout — unité EcoCup (25 cL pièce)', async () => {
  await openAddSheet();
  await ctx.setInput(ctx.findInputByAria(/^Boisson$/), 'Test Cup');
  await pickRadio('Cocktail');
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '2');
  await pickRadio('EcoCup');
  await ctx.setInput(ctx.findInputByAria(/^Degré d'alcool$/), '11');
  await ctx.clickText(/^Je commence$/, 400);

  const d = (await db().getAllDrinks()).find((x) => x.name === 'Test Cup');
  assert.equal(d.quantityInCL, 50, '2 EcoCup → 50 cL');
});

test('heure — champ natif <input type="time"> (sélecteur du système)', async () => {
  await openAddSheet();
  await ctx.setInput(ctx.findInputByAria(/^Boisson$/), 'Clock Pils');
  await pickRadio('Bière');
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '33');
  await ctx.setInput(ctx.findInputByAria(/^Degré d'alcool$/), '5');

  // Le champ Heure est l'input natif du SYSTÈME : pas de sheet maison, pas de
  // roue — on écrit directement dedans comme le ferait le picker de l'OS.
  const timeInput = ctx.findInputByAria(/^Heure$/);
  assert.ok(timeInput, 'champ Heure présent');
  assert.equal(timeInput.tagName, 'INPUT', 'champ Heure = <input>, pas un bouton');
  assert.equal(timeInput.getAttribute('type'), 'time', 'type="time" → picker natif');
  await ctx.setInput(timeInput, '07:30');

  await ctx.clickText(/^Je commence$/, 400);
  const d = (await db().getAllDrinks()).find((x) => x.name === 'Clock Pils');
  assert.ok(d, 'boisson en DB');
  assert.equal(d.time, '07:30', 'heure du champ natif enregistrée');
});

test('heure — champ vidé : on retombe sur l’heure courante, jamais \'\'', async () => {
  await openAddSheet();
  await ctx.setInput(ctx.findInputByAria(/^Boisson$/), 'Empty Clock');
  await pickRadio('Bière');
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '33');
  await ctx.setInput(ctx.findInputByAria(/^Degré d'alcool$/), '5');
  await ctx.setInput(ctx.findInputByAria(/^Heure$/), '');

  await ctx.clickText(/^Je commence$/, 400);
  const d = (await db().getAllDrinks()).find((x) => x.name === 'Empty Clock');
  assert.ok(d, 'boisson en DB');
  assert.match(d.time, /^\d{2}:\d{2}$/, 'heure valide malgré le champ vidé');
  assert.match(d.date, /^\d{4}-\d{2}-\d{2}$/, 'date valide malgré un champ vidé');
});

test('« Personnaliser l\'ajout » depuis la fiche détail — prefill complet', async () => {
  // Catégories → Bière → détail de la famille Test Pils.
  await ctx.clickAria(/^Catégories$/, 250);
  await ctx.clickAria(/Ouvrir la catégorie Bière/, 300);
  await ctx.clickAria(/Voir les détails de Test Pils/, 300);
  // Le bouton principal « Ajouter » enregistre directement ; le formulaire
  // prérempli vit sous « Personnaliser l'ajout ».
  await ctx.clickText(/Personnaliser l'ajout/, 350);

  await ctx.waitFor(() => ctx.findInputByAria(/^Boisson$/), { label: 'sheet préremplie' });
  assert.equal(ctx.findInputByAria(/^Boisson$/).value, 'Test Pils', 'nom prérempli');
  assert.equal(ctx.findInputByAria(/^Quantité$/).value, '33', 'quantité préremplie');
  assert.equal(ctx.findInputByAria(/^Degré d'alcool$/).value, '5.5', 'degré prérempli');

  await ctx.clickText(/^Je commence$/, 400);
  const fam = (await db().getAllDrinks()).filter((x) => x.name === 'Test Pils');
  assert.equal(fam.length, 2, 'la famille compte 2 entrées');
  // L'identité de famille est intacte (mêmes tuples).
  assert.equal(fam[0].quantityInCL, fam[1].quantityInCL);
  assert.equal(fam[0].alcoholContent, fam[1].alcoholContent);
  // Re-tap sur l'onglet actif → retour à la grille (les tests suivants
  // ouvrent le « + » depuis la racine, catégorie libre).
  await ctx.clickAria(/^Catégories$/, 250);
});

test('prix intelligent — autre quantité préremplie au prorata du €/L, saisie manuelle respectée', async () => {
  // 1. Référence : Smart Pils 25 cL à 2 € (prix habituel coché par défaut).
  await openAddSheet();
  await ctx.setInput(ctx.findInputByAria(/^Boisson$/), 'Smart Pils');
  await pickRadio('Bière');
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '25');
  await ctx.setInput(ctx.findInputByAria(/^Degré d'alcool$/), '5');
  await ctx.setInput(ctx.findInputByAria(/^Prix$/), '2');
  await ctx.clickText(/^Je commence$/, 400);
  const first = (await db().getAllDrinks()).find((x) => x.name === 'Smart Pils');
  assert.equal(first.price, 2, 'prix de la 1re entrée en DB');

  // 2. Même nom, 50 cL → le champ Prix se préremplit à 4 € (8 €/L × 0,5 L).
  await openAddSheet();
  await ctx.setInput(ctx.findInputByAria(/^Boisson$/), 'Smart Pils');
  await pickRadio('Bière');
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '50');
  await ctx.setInput(ctx.findInputByAria(/^Degré d'alcool$/), '5');
  await ctx.waitFor(() => ctx.findInputByAria(/^Prix$/).value === '4',
    { label: 'prix suggéré 4 € pour 50 cL' });
  assert.match(ctx.text(), /Suggéré d'après 25 cL/, 'hint de suggestion affiché');

  // 3. La quantité change → la suggestion suit (33 cL → 2.64 €).
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '33');
  await ctx.waitFor(() => ctx.findInputByAria(/^Prix$/).value === '2.64',
    { label: 'prix re-suggéré au prorata' });

  // 4. Une saisie manuelle coupe l'auto : changer la quantité ne l'écrase plus.
  await ctx.setInput(ctx.findInputByAria(/^Prix$/), '3');
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '50');
  await ctx.sleep(150);
  assert.equal(ctx.findInputByAria(/^Prix$/).value, '3', 'prix manuel conservé');

  // 5. La suggestion reste à un tap après une saisie manuelle : le bouton
  //    « appliquer » ré-active l'auto (le champ suit de nouveau la quantité).
  const applyBtn = ctx.buttons().find((b) =>
    /Appliquer le prix suggéré/.test(b.getAttribute('aria-label') || ''));
  assert.ok(applyBtn, 'bouton « Suggestion — appliquer » visible après saisie manuelle');
  await ctx.act(async () => { ctx.click(applyBtn); await ctx.sleep(150); });
  assert.equal(ctx.findInputByAria(/^Prix$/).value, '4', 'suggestion ré-appliquée (50 cL → 4 €)');
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '33');
  await ctx.waitFor(() => ctx.findInputByAria(/^Prix$/).value === '2.64',
    { label: 'l’auto suit à nouveau la quantité' });

  // 6. Nouvelle saisie manuelle, puis enregistrement : le prix tapé gagne.
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '50');
  await ctx.setInput(ctx.findInputByAria(/^Prix$/), '3');
  await ctx.sleep(150);
  await ctx.clickText(/^Je commence$/, 400);
  const second = (await db().getAllDrinks()).find((x) => x.name === 'Smart Pils' && x.quantity === 50);
  assert.equal(second.price, 3, 'le prix saisi manuellement est enregistré');
});

test('degré vide refusé, zéro explicite accepté', async () => {
  await openAddSheet();
  await ctx.setInput(ctx.findInputByAria(/^Boisson$/), 'Sans alcool');
  await pickRadio('Bière');
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '25');
  await ctx.clickText(/^Je commence$/);
  assert.match(ctx.text(), /Indique le degré/);
  assert.ok(!(await db().getAllDrinks()).some(d => d.name === 'Sans alcool'));
  await ctx.setInput(ctx.findInputByAria(/^Degré d'alcool$/), '0');
  await ctx.clickText(/^Je commence$/, 400);
  assert.equal((await db().getAllDrinks()).find(d => d.name === 'Sans alcool').alcoholContent, 0);
});

test('scan — pas de degré inventé et conservation de 0 %', async () => {
  const lookup = ctx.window.productLookup;
  const previous = ctx.window.fetch;
  try {
    for (const degree of [undefined, 0, 5]) {
      ctx.window.fetch = async () => ({ ok: true, json: async () => ({
        status: 1, product: { product_name: 'Pils', categories: 'Beers', alcohol_by_volume: degree },
      }) });
      const result = await lookup._getFromOpenFoodFacts('123');
      assert.equal(result.alcoholContent, degree ?? null);
    }
  } finally { ctx.window.fetch = previous; }
});

test('scanner sans caméra — validation, confirmation, sauvegarde puis reconnaissance locale hors ligne', async () => {
  const previous = ctx.window.fetch;
  const requests = [];
  ctx.window.fetch = async url => {
    requests.push(url);
    return Response.json({ status: 1, product: { product_name_fr: 'Pils test', categories: 'en:beers' } });
  };
  try {
    await openAddSheet();
    await ctx.clickAria(/^Scanner un code-barres$/);
    const input = () => ctx.findInputByAria(/^Numéro du code-barres$/);
    await ctx.setInput(input(), '036000291450');
    await ctx.clickText(/^Rechercher$/);
    assert.match(ctx.text(), /Numéro incorrect/);
    assert.equal(requests.length, 0);
    await ctx.setInput(input(), '036000291452');
    await ctx.clickText(/^Rechercher$/);
    assert.match(ctx.text(), /Degré à renseigner/);
    assert.equal(requests.length, 1);
    assert.ok(requests[0].includes('036000291452'));
    await ctx.clickText(/^Utiliser ce produit$/);
    assert.equal(ctx.findInputByAria(/^Boisson$/).value, 'Pils test');
    assert.equal(ctx.findInputByAria(/^Degré d'alcool$/).value, '');
    await ctx.clickText(/^Je commence$/);
    assert.match(ctx.text(), /Vérifie le degré sur l’étiquette/);
    await ctx.setInput(ctx.findInputByAria(/^Degré d'alcool$/), '4,7');
    await ctx.clickText(/^Je commence$/, 400);
    const drinks = (await db().getAllDrinks()).filter(x => x.barcode === '036000291452');
    assert.equal(drinks.length, 1);
    assert.equal(drinks[0].alcoholContent, 4.7);
    assert.equal(drinks[0].category, 'Bière');

    await openAddSheet();
    await ctx.clickAria(/^Scanner un code-barres$/);
    await ctx.setInput(input(), '0036000291452');
    await ctx.clickText(/^Rechercher$/);
    assert.match(ctx.text(), /Dans ton historique/);
    assert.equal(requests.length, 1);
    await ctx.clickText(/^Utiliser ce produit$/);
    assert.equal(ctx.findInputByAria(/^Degré d'alcool$/).value, '4.7');
    assert.equal((await db().getAllDrinks()).filter(x => x.name === 'Pils test').length, 1);
  } finally { ctx.window.fetch = previous; }
});

test('scanner hors ligne — état explicite « catalogue demande Internet », saisie à la main possible', async () => {
  const previous = ctx.window.fetch;
  const nav = ctx.window.navigator;
  Object.defineProperty(nav, 'onLine', { configurable: true, get: () => false });
  ctx.window.fetch = async () => { throw new TypeError('Failed to fetch'); };
  try {
    await openAddSheet();
    await ctx.clickAria(/^Scanner un code-barres$/);
    await ctx.setInput(ctx.findInputByAria(/^Numéro du code-barres$/), '4006381333931');
    await ctx.clickText(/^Rechercher$/);
    await ctx.waitFor(() => /Hors ligne : le catalogue de produits demande Internet/.test(ctx.text()), { label: 'message hors ligne' });
    await ctx.clickText(/^Compléter à la main$/);
    assert.ok(ctx.findInputByAria(/^Boisson$/), 'retour au formulaire');
  } finally {
    ctx.window.fetch = previous;
    delete nav.onLine;
  }
});

test('scan inconnu : la saisie en cours reste ; un AUTRE code repart d’une fiche vide', async () => {
  const previous = ctx.window.fetch;
  ctx.window.fetch = async () => Response.json({ status: 0, items: [] });
  const scanAs = async (code) => {
    await ctx.clickAria(/^Scanner un code-barres$/);
    await ctx.setInput(ctx.findInputByAria(/^Numéro du code-barres$/), code);
    await ctx.clickText(/^Rechercher$/, 300);
    assert.match(ctx.text(), /Produit inconnu/);
    await ctx.clickText(/^Compléter à la main$/, 300);
  };
  const typed = () => [/^Boisson$/, /^Quantité$/, /^Degré d'alcool$/].map((re) => ctx.findInputByAria(re).value);
  try {
    // Le test précédent laisse le formulaire ouvert, avec son code.
    if (ctx.findInputByAria(/^Boisson$/)) await ctx.clickText(/^Annuler$/, 400);
    await openAddSheet();
    await ctx.setInput(ctx.findInputByAria(/^Boisson$/), 'Artisanale');
    await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '33');
    await ctx.setInput(ctx.findInputByAria(/^Degré d'alcool$/), '7,5');
    await scanAs('96385074');
    assert.deepEqual(typed(), ['Artisanale', '33', '7,5']);
    await scanAs('4006381333931');
    assert.deepEqual(typed(), ['', '', '']);
  } finally {
    ctx.window.fetch = previous;
    await ctx.clickText(/^Annuler$/, 400);
  }
});

test('double tap sur « Je commence » : une seule boisson', async () => {
  await openAddSheet();
  await ctx.setInput(ctx.findInputByAria(/^Boisson$/), 'Doublon');
  await pickRadio('Bière');
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '33');
  await ctx.setInput(ctx.findInputByAria(/^Degré d'alcool$/), '5');
  const save = ctx.buttons().find((b) => b.textContent === 'Je commence');
  await ctx.act(async () => { ctx.click(save); ctx.click(save); await ctx.sleep(500); });
  assert.equal((await db().getAllDrinks()).filter((d) => d.name === 'Doublon').length, 1);
});

test('volume affiché : 0,57 L = 57 cL, sans décimales parasites', async () => {
  await openAddSheet();
  await ctx.setInput(ctx.findInputByAria(/^Quantité$/), '0,57');
  await pickRadio('L');
  const shown = ctx.text().match(/([\d.,]+) cL\s*volume/i);
  await ctx.clickText(/^Annuler$/, 400);
  assert.equal(shown?.[1], '57');
});

test('suggestion changée : la note de la première ne passe pas à la seconde', async () => {
  await ctx.act(async () => {
    for (const name of ['Zythos A', 'Zythos B']) {
      await ctx.window.addDrink({ name, category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, date: '2026-01-05', time: '20:00' });
    }
    await ctx.window.saveRating('Zythos A', 4);
    await ctx.sleep(350);
  });
  await openAddSheet();
  for (const name of ['Zythos A', 'Zythos B']) {
    await ctx.setInput(ctx.findInputByAria(/^Boisson$/), 'zyth', 150);
    const option = ctx.qa('[role="option"]').find((o) => o.textContent.includes(name));
    assert.ok(option, `${name} proposée`);
    await ctx.act(async () => { ctx.click(option); await ctx.sleep(100); });
  }
  await ctx.clickText(/^Je commence$/, 500);
  assert.equal((await db().getAllDrinks()).filter((d) => d.name === 'Zythos B').length, 2, 'ajoutée');
  assert.equal((await db().db.drinkRatings.get('zythos b'))?.rating || 0, 0);
});

// Voisin de donnees-I5 : une note choisie à la main n'est pas effacée par une
// suggestion sans note.
test('note choisie avant la suggestion : gardée si la boisson n’en a pas', async () => {
  await ctx.act(async () => {
    await ctx.window.addDrink({ name: 'Yakima', category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, date: '2026-01-05', time: '20:00' });
    await ctx.sleep(350);
  });
  await openAddSheet();
  await ctx.setInput(ctx.findInputByAria(/^Boisson$/), 'yaki', 150);
  await ctx.clickAria(/^3 étoiles?$/, 100);
  const option = ctx.qa('[role="option"]').find((o) => o.textContent.includes('Yakima'));
  await ctx.act(async () => { ctx.click(option); await ctx.sleep(100); });
  await ctx.clickText(/^Je commence$/, 500);
  assert.equal((await db().db.drinkRatings.get('yakima'))?.rating, 3);
});

// donnees-C4 : nombres affichés dans la langue de l'app, de la suggestion à la fiche.
test('virgule décimale en français : suggestion, impact et fiche', async () => {
  await ctx.act(async () => {
    await ctx.window.addDrink({ name: 'Virgule', category: 'Bière', quantity: 0.125, unit: 'L', alcoholContent: 5.25, date: '2026-01-05', time: '20:00' });
    await ctx.sleep(350);
  });
  await openAddSheet();
  await ctx.setInput(ctx.findInputByAria(/^Boisson$/), 'virg', 150);
  const option = ctx.qa('[role="option"]').find((o) => o.textContent.includes('Virgule'));
  assert.match(option.textContent, /0,125 L · 5,25°/);
  assert.match(option.getAttribute('aria-label'), /0,125 L, 5,25°/);
  await ctx.act(async () => { ctx.click(option); await ctx.sleep(100); });
  assert.match(ctx.text(), /12,5 cL.*5,2g/s);   // 125 mL × 5,25 % × 0,789
  await ctx.clickText(/^Annuler$/, 400);
  await ctx.clickAria(/^Voir les détails de Virgule/, 300);
  const facts = ctx.q('.alco-facts').textContent;
  assert.match(facts, /0,125 L/);
  assert.match(facts, /5,25°/);
  assert.match(facts, /cL12,5/);
  await ctx.clickAria(/^Fermer$/, 400);
});
