// Onglet Catégories : recherche + « + » (régression historique), CRUD
// catégorie (création / doublon / renommage cascade / suppression avec
// réassignation), liste d'une catégorie.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
test.before(async () => {
  ctx = await bootApp();
  await ctx.waitFor(() => ctx.text().includes('Bière'), { label: 'seed' });
  // Une famille existante pour la recherche.
  await ctx.act(async () => {
    await ctx.window.addDrink({
      name: 'Chouffe', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 8,
      date: ctx.window.localDate(new Date()), time: '20:00',
    });
    await ctx.sleep(300);
  });
});
test.after(() => ctx && ctx.cleanup());

const db = () => ctx.window.dbManager;
const tile = (name = 'Bière') => ctx.buttons().find((b) =>
  (b.getAttribute('aria-label') || '').startsWith(`Ouvrir la catégorie ${name} `));

test('RÉGRESSION : le « + » d’un résultat de recherche ajoute la boisson', async () => {
  const search = ctx.findInputByAria(/Rechercher/);
  assert.ok(search, 'champ de recherche présent');
  await ctx.setInput(search, 'chouffe', 250);
  await ctx.waitFor(
    () => ctx.buttons().some((b) => /^Ajouter Chouffe/.test(b.getAttribute('aria-label') || '')),
    { label: 'résultat de recherche avec +' }
  );
  const before = (await db().getAllDrinks()).length;
  const plus = ctx.buttons().find((b) => /^Ajouter Chouffe/.test(b.getAttribute('aria-label') || ''));
  // QuickAddButton écoute les pointer events, pas click (régression connue).
  await ctx.pointerTap(plus, 350);
  const drinks = await db().getAllDrinks();
  assert.equal(drinks.length, before + 1, 'une entrée ajoutée');
  assert.match(ctx.text(), /« Chouffe » en cours/, 'toast de confirmation');
  await ctx.setInput(search, '', 250); // reset recherche
});

test('créer une catégorie (nom) via EditCategorySheet mode create', async () => {
  await ctx.clickAria(/Créer une nouvelle catégorie/, 300);
  await ctx.waitFor(() => ctx.findInputByAria(/Nom de la catégorie/), { label: 'sheet création' });
  await ctx.setInput(ctx.findInputByAria(/Nom de la catégorie/), 'Hydromel');
  await ctx.clickText(/Créer la catégorie/, 400);
  const cat = await db().getCategoryByName('Hydromel');
  assert.ok(cat, 'catégorie créée en DB');
  await ctx.waitFor(() => tile('Hydromel'), { label: 'vignette visible' });
  assert.equal(tile('Hydromel').getAttribute('aria-pressed'), 'true', 'la nouvelle catégorie est ouverte');
});

test('doublon (casse / espace) refusé AVANT mutation', async () => {
  await ctx.clickAria(/Créer une nouvelle catégorie/, 300);
  await ctx.setInput(ctx.findInputByAria(/Nom de la catégorie/), 'bière ');
  const before = (await db().getAllCategories()).length;
  await ctx.clickText(/Créer la catégorie/, 300);
  assert.match(ctx.text(), /existe déjà/, 'message d’erreur affiché');
  assert.equal((await db().getAllCategories()).length, before, 'aucune mutation');
  // Referme la sheet (Annuler ou Fermer).
  const cancel = ctx.buttons().find((b) => /^(Annuler|Fermer)$/.test(b.textContent || '')
    || /Fermer/.test(b.getAttribute('aria-label') || ''));
  if (cancel) await ctx.act(async () => { ctx.click(cancel); await ctx.sleep(250); });
});

test('renommer une catégorie cascade sur ses boissons', async () => {
  await ctx.act(async () => {
    await ctx.window.addDrink({
      name: 'Mielée', category: 'Hydromel', quantity: 25, unit: 'cL', alcoholContent: 12,
      date: ctx.window.localDate(new Date()), time: '21:00',
    });
    await ctx.sleep(300);
  });
  await ctx.clickAria(/Modifier.*Hydromel/, 300);
  await ctx.waitFor(() => ctx.findInputByAria(/Nom de la catégorie/), { label: 'sheet édition' });
  await ctx.setInput(ctx.findInputByAria(/Nom de la catégorie/), 'Mead');
  await ctx.clickText(/^Enregistrer$/, 450);

  assert.ok(await db().getCategoryByName('Mead'), 'catégorie renommée');
  assert.equal(await db().getCategoryByName('Hydromel'), undefined, 'ancien nom disparu');
  const drink = (await db().getAllDrinks()).find((d) => d.name === 'Mielée');
  assert.equal(drink.category, 'Mead', 'boisson cascadée');
});

test('supprimer avec réassignation : boissons migrées, icône purgée', async () => {
  const mead = await db().getCategoryByName('Mead');
  await ctx.act(async () => {
    await ctx.window.setCategoryIcon(mead.id, 'Vin');
    await ctx.sleep(150);
  });
  assert.equal(await db().getSetting(`cat.icon.id.${mead.id}`), 'Vin', 'icône override posée');

  await ctx.act(async () => {
    await ctx.window.deleteCategory(mead.id, { reassignTo: 'Autre' });
    await ctx.sleep(300);
  });
  assert.equal(await db().getCategoryByName('Mead'), undefined, 'catégorie supprimée');
  const drink = (await db().getAllDrinks()).find((d) => d.name === 'Mielée');
  assert.equal(drink.category, 'Autre', 'boisson réassignée');
  assert.equal(await db().getSetting(`cat.icon.id.${mead.id}`), null, 'icône override purgée');
});

test('RÉGRESSION : taper une autre catégorie juste après la suppression de celle ouverte garde ce choix', async (t) => {
  await ctx.act(async () => { await ctx.window.addCategory('Cidre'); await ctx.sleep(300); });
  await ctx.waitFor(() => tile('Cidre'), { label: 'vignette Cidre' });
  await ctx.act(async () => { ctx.click(tile('Cidre')); await ctx.sleep(100); });
  const { id } = await db().getCategoryByName('Cidre');
  // Hors act() : le tap doit tomber entre le rendu de la nouvelle liste et ses
  // effets (MutationObserver = microtâche), ce qu'act() rejouerait d'un bloc.
  // React n'y rend la main que si le rendu dépasse 5 ms (téléphone lent) :
  // l'horloge avance de 6 ms par lecture pour que ce soit toujours le cas.
  const realNow = performance.now.bind(performance);
  let extra = 0;
  t.mock.method(performance, 'now', () => realNow() + (extra += 6));
  ctx.window.IS_REACT_ACT_ENVIRONMENT = global.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    const tapped = new Promise((resolve) => {
      const obs = new ctx.window.MutationObserver(() => {
        if (tile('Cidre')) return;
        obs.disconnect();
        ctx.click(tile());
        resolve();
      });
      obs.observe(ctx.document.body, { childList: true, subtree: true });
    });
    await ctx.window.deleteCategory(id);
    await tapped;
    await ctx.sleep(200);
  } finally {
    ctx.window.IS_REACT_ACT_ENVIRONMENT = global.IS_REACT_ACT_ENVIRONMENT = true;
  }
  assert.equal(tile().getAttribute('aria-pressed'), 'true', 'Bière reste ouverte');
  await ctx.clickAria(/^Toutes les catégories$/, 100);
});

test('couleur : pastille → setting cat.color.id.<id> + vignette recolorée', async () => {
  const biere = await db().getCategoryByName('Bière');
  assert.ok(biere, 'catégorie Bière présente');

  await ctx.clickAria(/Ouvrir la catégorie Bière/, 300);
  await ctx.clickAria(/Modifier la catégorie Bière/, 300);
  const swatch = (name) => ctx.q(`[role="radiogroup"][aria-label="Couleur"] [aria-label="${name}"]`);
  assert.equal(swatch('Doré').getAttribute('aria-checked'), 'true', 'teinte par défaut de Bière');
  assert.ok(!/Remettre par défaut/.test(ctx.text()), 'rien à remettre tant que rien n’a changé');
  await ctx.act(async () => { ctx.click(swatch('Rose')); await ctx.sleep(120); });
  assert.equal(swatch('Rose').getAttribute('aria-checked'), 'true');
  // L'icône choisie se peint dans la couleur choisie, pas dans celle de sa
  // catégorie d'origine.
  const icon = ctx.q('[role="radiogroup"][aria-label="Icône de catégorie"] [aria-checked="true"]');
  assert.match(icon.getAttribute('style'), / 340\)/);

  await ctx.clickText(/^Enregistrer$/, 450);
  assert.equal(await db().getSetting(`cat.color.id.${biere.id}`), '340', 'teinte persistée en setting');
  // La carte se repeint : catColor lit le CAT muté par applyCatHueOverrides.
  await ctx.waitFor(() => (ctx.window.catColor('Bière', 60) || '').includes('340'),
    { label: 'CAT recoloré' });
  // RÉGRESSION : le DOM de la vignette (React.memo) se repeint AUSSI — sans
  // l'abonnement useCatPalette, le memo bloquait le re-render et la carte
  // gardait l'ancienne couleur (« je change la couleur, rien ne se passe »).
  await ctx.waitFor(() => {
    const card = tile();
    return card && / 340\)/.test(card.innerHTML);
  }, { label: 'vignette recolorée dans le DOM (repaint malgré React.memo)' });
});

test('« Remettre par défaut » supprime la surcharge', async () => {
  const biere = await db().getCategoryByName('Bière');
  await ctx.clickAria(/Modifier la catégorie Bière/, 300);
  await ctx.clickText(/^Remettre par défaut$/, 120);
  await ctx.clickText(/^Enregistrer$/, 450);
  assert.equal(await db().getSetting(`cat.color.id.${biere.id}`), null, 'surcharge supprimée');
  // Retour à la teinte par défaut de Bière (hue 80).
  await ctx.waitFor(() => (ctx.window.catColor('Bière', 60) || '').includes('80'),
    { label: 'teinte par défaut restaurée' });
  // Et le DOM de la carte suit (repaint malgré React.memo).
  await ctx.waitFor(() => {
    const card = tile();
    return card && / 80\)/.test(card.innerHTML) && !/ 340\)/.test(card.innerHTML);
  }, { label: 'vignette revenue à la teinte par défaut dans le DOM' });
});

test('ancienne teinte libre (curseur) : gardée telle quelle si on ne touche qu’à l’icône', async () => {
  const biere = await db().getCategoryByName('Bière');
  await ctx.act(async () => { await ctx.window.setCategoryColor(biere.id, 333); await ctx.sleep(200); });
  await ctx.clickAria(/Modifier la catégorie Bière/, 300);
  assert.equal(ctx.q('[role="radiogroup"][aria-label="Couleur"] [aria-checked="true"]'), null, 'aucune pastille cochée');
  await ctx.clickAria(/^Icône Pinte$/, 120);
  await ctx.clickText(/^Enregistrer$/, 450);
  assert.equal(await db().getSetting(`cat.color.id.${biere.id}`), '333');
  assert.equal(await db().getSetting(`cat.icon.id.${biere.id}`), 'Pinte');
});

test('rail : une catégorie filtre la liste, « Toutes » la rouvre', async () => {
  await ctx.clickAria(/Ouvrir la catégorie Vin/, 300);
  // Le bandeau « En cours » cite la Chouffe : on ne lit que la liste.
  const list = () => ctx.qa('[role="listitem"]').map((el) => el.textContent).join(' ');
  assert.ok(!list().includes('Chouffe'), 'filtrée');
  await ctx.clickAria(/^Toutes les catégories$/, 300);
  assert.ok(list().includes('Chouffe') && ctx.text().includes('Les plus bues'), 'toutes les boissons');
});

test('renommer la catégorie OUVERTE la garde ouverte (pas d’éjection vers « Toutes »)', async () => {
  await ctx.clickAria(/Ouvrir la catégorie Bière/, 300);
  assert.ok(ctx.text().includes('Chouffe'), 'catégorie ouverte');

  // Crayon de l'en-tête → feuille d'édition → rename.
  await ctx.clickAria(/Modifier la catégorie Bière/, 300);
  await ctx.waitFor(() => ctx.findInputByAria(/Nom de la catégorie/), { label: 'sheet édition' });
  await ctx.setInput(ctx.findInputByAria(/Nom de la catégorie/), 'Mousses');
  await ctx.clickText(/^Enregistrer$/, 500);

  assert.ok(await db().getCategoryByName('Mousses'), 'catégorie renommée en DB');
  // Toujours DANS la catégorie, désormais titrée du nouveau nom.
  await ctx.waitFor(() => ctx.text().includes('Mousses') && ctx.text().includes('Chouffe'),
    { label: 'catégorie gardée sous le nouveau nom' });
  await ctx.waitFor(() => tile('Mousses'), { label: 'vignette renommée' });
  assert.match(tile('Mousses').getAttribute('aria-pressed'), /true/, 'pas d’éjection vers « Toutes »');
});
