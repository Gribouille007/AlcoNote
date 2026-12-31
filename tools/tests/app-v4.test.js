// Parcours v4 (lots 2-4) : boisson en cours → « Fini », « Déjà finie »,
// panneau du « + » (repas / vomi), événements dans l'Historique, profil Watson,
// message d'anniversaire.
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

test('« Je commence » : boisson en cours (endedAt null), bandeau puis « Fini »', async () => {
  await addDrink('Pils live');
  await ctx.clickText(/^Je commence$/, 450);
  const d = (await db().getAllDrinks()).find((x) => x.name === 'Pils live');
  assert.ok(d, 'enregistrée');
  assert.equal(d.endedAt, null, 'en cours');
  await ctx.waitFor(() => ctx.qa('[aria-label="Pils live : fini"]').length === 1, { label: 'bandeau En cours' });
  await ctx.clickAria(/^Pils live : fini$/, 400);
  const after = (await db().getAllDrinks()).find((x) => x.name === 'Pils live');
  assert.ok(typeof after.endedAt === 'string' && Date.parse(after.endedAt) >= Date.parse(`${after.date}T${after.time}`));
  await ctx.waitFor(() => ctx.qa('[aria-label="Pils live : fini"]').length === 0, { label: 'bandeau refermé' });
});

test('ajout rapide « + » : la boisson est EN COURS, le bandeau propose « Fini »', async () => {
  const plus = ctx.buttons().find((b) => /^Ajouter Pils live.*à nouveau$/.test(b.getAttribute('aria-label') || ''));
  assert.ok(plus, 'bouton « + » de la famille');
  const before = (await db().getAllDrinks()).length;
  await ctx.pointerTap(plus, 400);
  const all = await db().getAllDrinks();
  assert.equal(all.length, before + 1);
  const added = all.sort((a, b) => b.id - a.id)[0];
  assert.equal(added.endedAt, null, 'en cours, pas bue d’un trait');
  assert.match(ctx.text(), /« Pils live » en cours/);
  await ctx.waitFor(() => ctx.qa('[aria-label="Pils live : fini"]').length === 1, { label: 'bandeau En cours' });
  await ctx.clickAria(/^Pils live : fini$/, 400);
  const done = (await db().getAllDrinks()).find((x) => x.id === added.id);
  assert.equal(typeof done.endedAt, 'string', 'terminée par « Fini »');

  // Deux boissons en cours : « Fini » chacune et « Tout fini », rien d'autre
  // (repas, vomi et éthylotest passent par le « + » de la barre).
  await ctx.pointerTap(plus, 300);
  await ctx.pointerTap(plus, 300);
  const labels = () => ctx.qa('[aria-label="Boissons en cours"] button').map((b) => b.textContent);
  await ctx.waitFor(() => labels().length === 3, { label: 'deux boissons en cours' });
  assert.deepEqual(labels(), ['Fini', 'Fini', 'Tout fini']);
  await ctx.clickText(/^Tout fini$/, 400);
  assert.ok((await db().getAllDrinks()).every((x) => x.endedAt !== null), 'toutes terminées');
  await ctx.clickAria(/^Catégories$/, 250);
});

test('« Déjà finie ? » : saisie début / fin, enregistrée terminée', async () => {
  await addDrink('Pils finie');
  await ctx.clickText(/^Déjà finie \?$/, 150);
  const end = ctx.findInputByAria(/^Heure de fin$/);
  assert.ok(end, 'champ Fin');
  await ctx.clickText(/^Enregistrer$/, 450);
  const d = (await db().getAllDrinks()).find((x) => x.name === 'Pils finie');
  assert.ok(d && typeof d.endedAt === 'string', 'endedAt ISO');
});

// donnees-I8 (choix du propriétaire) : fin proposée = début + durée moyenne de la
// catégorie, tant qu'on n'y touche pas.
test('« Déjà finie ? » sur une boisson d’hier : la fin suit le début, puis reste celle saisie', async () => {
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return ctx.window.localDate(d); };
  const radio = (text) => ctx.act(async () => { ctx.click(ctx.qa('[role="radio"]').find((b) => b.textContent === text)); await ctx.sleep(60); });
  const end = () => ctx.findInputByAria(/^Heure de fin$/);
  await ctx.act(async () => {
    await ctx.window.addDrink({ name: 'Rouge lent', category: 'Vin', quantity: 12, unit: 'cL', alcoholContent: 12,
      date: day(5), time: '20:00', endedAt: new Date(`${day(5)}T20:50`).toISOString() });
    await ctx.sleep(350);
  });
  await addDrink('Rouge d’hier');
  await radio('Cocktail');
  await ctx.clickText(/^Déjà finie \?$/, 150);
  await ctx.setInput(ctx.findInputByAria(/^Date$/), day(1));
  await ctx.setInput(ctx.findInputByAria(/^Heure$/), '23:45');
  assert.equal(end().value, '00:15', '30 min à défaut');
  await radio('Vin');
  assert.equal(end().value, '00:35', 'durée moyenne du vin');
  await ctx.clickText(/^Enregistrer$/, 450);
  const saved = async (name) => (await db().getAllDrinks()).find((x) => x.name === name);
  assert.equal((await saved('Rouge d’hier')).endedAt, new Date(`${day(0)}T00:35`).toISOString());

  await addDrink('Rouge corrigé');
  await ctx.clickText(/^Déjà finie \?$/, 150);
  await ctx.setInput(ctx.findInputByAria(/^Date$/), day(1));
  await ctx.setInput(end(), '22:10');
  await ctx.setInput(ctx.findInputByAria(/^Heure$/), '21:00');
  assert.equal(end().value, '22:10', 'fin saisie : elle ne bouge plus');
  await ctx.clickText(/^Annuler$/, 400);
});

test('« Terminer mes boissons moi-même » coupé : ajoutée = finie, plus rien à fermer', async () => {
  await ctx.clickAria(/Ouvrir les paramètres/, 350);
  await ctx.clickAria(/^Terminer mes boissons moi-même$/, 300);
  await ctx.waitFor(() => ctx.q('[aria-label="Terminer mes boissons moi-même"]').getAttribute('aria-checked') === 'false', { label: 'interrupteur' });
  assert.equal(await db().getSetting('drinks.manualEnd'), false);
  await ctx.clickAria(/Fermer les paramètres/, 350);
  const start = (d) => new Date(`${d.date}T${d.time}`).toISOString();
  await addDrink('Pils directe');
  assert.ok(!ctx.buttons().some((b) => /^(Je commence|Déjà finie \?)$/.test(b.textContent)), 'ni « Je commence » ni « Déjà finie »');
  await ctx.clickText(/^Enregistrer$/, 450);
  assert.match(ctx.text(), /« Pils directe » ajoutée/);
  const d = (await db().getAllDrinks()).find((x) => x.name === 'Pils directe');
  assert.equal(d.endedAt, start(d));
  // Ajout en un tap : même règle.
  await ctx.clickAria(/^Catégories$/, 250);
  const plus = () => ctx.buttons().find((b) => /^Ajouter Pils directe.*à nouveau$/.test(b.getAttribute('aria-label') || ''));
  await ctx.waitFor(plus, { label: '« + » de la famille' });
  await ctx.pointerTap(plus(), 450);
  const two = (await db().getAllDrinks()).filter((x) => x.name === 'Pils directe');
  assert.equal(two.length, 2);
  assert.ok(two.every((x) => x.endedAt === start(x)));
  assert.equal(ctx.q('[aria-label="Boissons en cours"]'), null, 'aucun bandeau « En cours »');
  // Réactivé : retour au fonctionnement par défaut.
  await ctx.clickAria(/Ouvrir les paramètres/, 350);
  await ctx.clickAria(/^Terminer mes boissons moi-même$/, 300);
  await ctx.clickAria(/Fermer les paramètres/, 350);
  await addDrink('Pils suivie');
  await ctx.clickText(/^Je commence$/, 450);
  assert.equal((await db().getAllDrinks()).find((x) => x.name === 'Pils suivie').endedAt, null);
  await ctx.waitFor(() => ctx.buttons().some((b) => b.textContent === 'Fini'), { label: 'bandeau de retour' });
  await ctx.clickText(/^Fini$/, 400);
});

test('« + » → « Noter un repas » : événement créé, « Annuler » le retire', async () => {
  await ctx.clickAria(/^Ajouter$/, 150);
  await ctx.clickAria(/^Noter un repas$/, 300);
  await ctx.waitFor(() => ctx.qa('[aria-label="Type d\'événement"]').length === 1, { label: 'EventSheet' });
  // Quand : juste date + heure, sans raccourcis « Il y a 15 min »…
  assert.doesNotMatch(ctx.text(), /Il y a \d+ min|Il y a 1 h|Maintenant/);
  for (const re of [/^Date$/, /^Heure$/]) {
    const input = ctx.findInputByAria(re);
    assert.ok(input, `champ ${re}`);
    // Vide, un sélecteur natif s'écrase sous WebKit : hauteur minimale imposée.
    assert.equal(input.style.minHeight, `${ctx.window.PICKER_MIN_H}px`);
  }
  await ctx.clickText(/^Noter$/, 500);
  let evs = await db().getAllEvents();
  assert.equal(evs.length, 1);
  assert.ok(['meal', 'snack'].includes(evs[0].type));
  await ctx.clickText(/^Annuler$/, 400);
  evs = await db().getAllEvents();
  assert.equal(evs.length, 0, 'annulé');
});

test('« + » → « Noter un vomi » : consignes de sécurité, ligne dans l’Historique', async () => {
  await ctx.clickAria(/^Ajouter$/, 150);
  await ctx.clickAria(/^Noter un vomi$/, 300);
  await ctx.waitFor(() => /position latérale de sécurité/.test(ctx.text()), { label: 'consignes' });
  await ctx.clickText(/^Noter$/, 500);
  const evs = await db().getAllEvents();
  assert.equal(evs.length, 1);
  assert.equal(evs[0].type, 'vomit');
  await ctx.clickAria(/^Historique$/, 400);
  await ctx.clickText(/^Journal$/, 300);
  await ctx.waitFor(() => /Vomi/.test(ctx.text()), { label: 'vomi dans l’historique' });
  await ctx.clickAria(/^Catégories$/, 250);
});

test('« + » → « Éthylotest » : valeur obligatoire, moyenne de deux souffles, unité figée', async () => {
  await ctx.clickAria(/^Ajouter$/, 150);
  await ctx.clickAria(/^Noter une mesure d’éthylotest$/, 300);
  await ctx.waitFor(() => ctx.findInputByAria(/^Valeur mesurée$/), { label: 'champ mesure' });
  assert.equal(ctx.findInputByAria(/^Valeur mesurée$/).placeholder, '1ᵉʳ souffle');
  assert.equal(ctx.findInputByAria(/^Deuxième souffle/).placeholder, '2ᵉ souffle');
  assert.match(ctx.text(), /20 min après une gorgée/, 'conditions de mesure rappelées');
  await ctx.clickText(/^Noter$/, 200);
  assert.match(ctx.text(), /Indique la valeur/, 'valeur obligatoire');
  await ctx.setInput(ctx.findInputByAria(/^Valeur mesurée$/), '0,30');
  await ctx.setInput(ctx.findInputByAria(/^Deuxième souffle/), '0,20');
  await ctx.clickText(/^Noter$/, 500);
  const b = (await db().getAllEvents()).find((e) => e.type === 'breath');
  assert.ok(b, 'mesure enregistrée');
  assert.equal(b.value, 0.25, 'moyenne des deux souffles');
  assert.equal(b.unit, 'air_mgl', 'unité par défaut : mg/L d’air');
  await ctx.clickAria(/^Historique$/, 400);
  await ctx.clickText(/^Journal$/, 300);
  await ctx.waitFor(() => /Éthylotest · 0,25 mg\/L d’air/.test(ctx.text()), { label: 'ligne Historique' });
  assert.match(ctx.text(), /non retenue : trop tôt après ta dernière boisson/, 'motif du rejet affiché');
  await ctx.clickAria(/^Catégories$/, 250);
});

test('profil : date de naissance → message d’anniversaire le jour J, une fois par an', async () => {
  const now = new Date();
  const bd = `${now.getFullYear() - 30}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  await ctx.act(async () => {
    await ctx.window.saveSetting('userHeight', 180);
    await ctx.window.saveSetting('userBirthDate', bd);
    await ctx.sleep(300);
  });
  await ctx.waitFor(() => /Joyeux anniversaire, 30 ans/.test(ctx.text()), { label: 'anniversaire' });
  assert.equal(Number(await db().getSetting('profile.birthdayShownYear')), now.getFullYear(), 'une fois par an');
  await ctx.clickAria(/^Fermer le message d'anniversaire$/, 200);
  assert.doesNotMatch(ctx.text(), /Joyeux anniversaire/);
});
