// js/database.js (DatabaseManager + Dexie) sur IndexedDB en mémoire.
// Scénario séquentiel : fake-indexeddb est un singleton par process, la base
// vit pour toute la durée du fichier (node --test = un process par fichier).
'use strict';
require('fake-indexeddb/auto');
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { installStubs, ROOT } = require('./helpers/stub-globals');

installStubs();
global.Dexie = require('dexie');
require(path.join(ROOT, 'js', 'database.js'));
const dbManager = global.window.dbManager;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('ouverture + settings par défaut initialisés', async () => {
  await dbManager.db.open();
  await sleep(80); // initializeDefaultData est async non-await dans le constructeur
  const settings = await dbManager.getAllSettings();
  assert.equal(settings.theme, 'light');
  assert.equal(settings.language, 'fr');
  assert.ok('userWeight' in settings);
});

test('genUid — unicité et format', () => {
  const genUid = global.genUid;
  assert.equal(typeof genUid, 'function');
  const uids = new Set(Array.from({ length: 1000 }, () => genUid()));
  assert.equal(uids.size, 1000, '1000 uids distincts');
  const u = genUid();
  assert.match(u, /^([0-9a-f-]{36}|uid-[a-z0-9]+-[a-z0-9]+)$/i, 'UUID ou fallback uid-…');
});

test('addCategory — trim + doublon refusé', async () => {
  const cat = await dbManager.addCategory({ name: '  Bière  ' });
  assert.equal(cat.name, 'Bière');
  assert.equal(cat.drinkCount, 0);
  await assert.rejects(
    () => dbManager.addCategory({ name: 'Bière' }),
    /existe déjà/
  );
  await assert.rejects(() => dbManager.addCategory({ name: '   ' }), /invalide/);
});

test('addDrink — conversion quantityInCL par unité, uid auto, prix', async () => {
  const cl = await dbManager.addDrink({
    name: 'Pils', category: 'Bière', quantity: 33, unit: 'cL',
    alcoholContent: 5, date: '2026-06-01', time: '20:00',
  });
  assert.equal(cl.quantityInCL, 33);
  assert.ok(cl.uid, 'uid généré automatiquement');
  assert.equal(cl.price, null);
  assert.equal(cl.priceIsCustom, false);

  const litre = await dbManager.addDrink({
    name: 'Pinte double', category: 'Bière', quantity: 0.5, unit: 'L',
    alcoholContent: 5, date: '2026-06-01', time: '21:00', price: 12, priceIsCustom: true,
  });
  assert.equal(litre.quantityInCL, 50);
  assert.equal(litre.price, 12);
  assert.equal(litre.priceIsCustom, true);

  const cup = await dbManager.addDrink({
    name: 'Bière pression', category: 'Bière', quantity: 2, unit: 'EcoCup',
    alcoholContent: 5, date: '2026-06-02', time: '22:00',
  });
  assert.equal(cup.quantityInCL, 50);

  // mL : même conversion que toCl (÷10) — régression : le champ stocké
  // restait non converti (330 au lieu de 33).
  const ml = await dbManager.addDrink({
    name: 'Canette', category: 'Bière', quantity: 330, unit: 'mL',
    alcoholContent: 5, date: '2026-06-02', time: '23:00',
  });
  assert.equal(ml.quantityInCL, 33);

  // drinkCount de la catégorie mis à jour.
  const cat = await dbManager.getCategoryByName('Bière');
  assert.equal(cat.drinkCount, 4);
});

test('getDrinkByUid — retrouve une boisson par uid stable', async () => {
  const all = await dbManager.getAllDrinks();
  const target = all[0];
  const found = await dbManager.getDrinkByUid(target.uid);
  assert.equal(found.id, target.id);
});

test('updateDrink — recalcul quantityInCL et drinkCounts croisés', async () => {
  const all = await dbManager.getAllDrinks();
  const pils = all.find((d) => d.name === 'Pils');
  const upd = await dbManager.updateDrink(pils.id, { quantity: 1, unit: 'L' });
  assert.equal(upd.quantityInCL, 100, 'changement d’unité → recalcul');

  await dbManager.addCategory({ name: 'Vin' });
  await dbManager.updateDrink(pils.id, { category: 'Vin' });
  const biere = await dbManager.getCategoryByName('Bière');
  const vin = await dbManager.getCategoryByName('Vin');
  assert.equal(biere.drinkCount, 3, 'l’ancienne catégorie décrémente');
  assert.equal(vin.drinkCount, 1, 'la nouvelle incrémente');
  await assert.rejects(() => dbManager.updateDrink(99999, { quantity: 1 }), /non trouvée/);
});

test('RÉGRESSION : toute modification avance updatedAt (boissons, catégories)', async () => {
  // Le hook Dexie 'updating' ne posait JAMAIS updatedAt (mutation de
  // l'argument ignorée par Dexie 3) : une correction de boisson n'était pas
  // republiée au groupe — les amis gardaient l'ancien taux.
  const wait = () => new Promise((r) => setTimeout(r, 5));
  const d0 = (await dbManager.getAllDrinks())[0];
  await wait();
  await dbManager.updateDrink(d0.id, { unit: 'EcoCup' });
  const d1 = await dbManager.getDrinkById(d0.id);
  assert.ok(+new Date(d1.updatedAt) > +new Date(d0.updatedAt), 'drink.updatedAt avancé');
  const c0 = await dbManager.getCategoryByName('Bière');
  await wait();
  await dbManager.db.categories.update(c0.id, { drinkCount: c0.drinkCount + 1 });
  const c1 = await dbManager.getCategoryByName('Bière');
  assert.ok(+new Date(c1.updatedAt) > +new Date(c0.updatedAt), 'category.updatedAt avancé');
  await dbManager.updateCategoryDrinkCount('Bière');
});

test('deleteDrink — retire la ligne, compteur de catégorie juste, id inconnu refusé', async () => {
  const before = (await dbManager.getCategoryByName('Bière')).drinkCount;
  const d = await dbManager.addDrink({ name: 'À retirer', category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, date: '2026-06-03', time: '20:00' });
  assert.equal((await dbManager.getCategoryByName('Bière')).drinkCount, before + 1);
  await dbManager.deleteDrink(d.id);
  assert.equal(await dbManager.getDrinkById(d.id), undefined);
  assert.equal((await dbManager.getCategoryByName('Bière')).drinkCount, before);
  await assert.rejects(() => dbManager.deleteDrink(d.id), /non trouvée/);
});

test('modification : updatedAt avance aussi pour événements, compagnons, notes et réglages', async () => {
  const old = new Date('2024-01-01T00:00:00Z');
  const { events, people, drinkRatings, settings } = dbManager.db;
  const ev = await events.add({ uid: 'e', type: 'meal', at: '2026-06-01T19:00:00.000Z', updatedAt: old });
  const pe = await people.add({ uid: 'p', name: 'Léa', updatedAt: old });
  await drinkRatings.add({ drinkName: 'datée', rating: 3, updatedAt: old });
  await settings.add({ key: 'tmp.date', value: 1, updatedAt: old });
  await dbManager.updateEvent(ev, { type: 'snack' });
  await dbManager.updatePerson(pe, { name: 'Léa B.' });
  await dbManager.setRating('datée', 4);
  await dbManager.setSetting('tmp.date', 2);
  const rows = { events: await events.get(ev), people: await people.get(pe), notes: await drinkRatings.get('datée'), réglages: await settings.get('tmp.date') };
  assert.deepEqual([rows.events.type, rows.people.name, rows.notes.rating, rows.réglages.value], ['snack', 'Léa B.', 4, 2]);
  for (const [table, row] of Object.entries(rows)) assert.ok(row.updatedAt > old, table);
  await events.delete(ev); await people.delete(pe);
  await dbManager.deleteRating('datée'); await dbManager.setSetting('tmp.date', null);
});

test('setSetting(key, null) — SUPPRIME la clé (pas de null fantôme)', async () => {
  await dbManager.setSetting('share.favoriteId', 'user-1');
  assert.equal(await dbManager.getSetting('share.favoriteId'), 'user-1');
  await dbManager.setSetting('share.favoriteId', null);
  assert.equal(await dbManager.getSetting('share.favoriteId'), null);
  const all = await dbManager.getAllSettings();
  assert.ok(!('share.favoriteId' in all), 'la clé a réellement disparu');
  // undefined suit la même convention.
  await dbManager.setSetting('tmp.key', 'x');
  await dbManager.setSetting('tmp.key', undefined);
  assert.ok(!('tmp.key' in (await dbManager.getAllSettings())));
});

test('ratings — set / getAll / delete', async () => {
  await dbManager.setRating('pils', 4);
  let ratings = await dbManager.getAllRatings();
  assert.ok(ratings.some((r) => r.drinkName === 'pils' && r.rating === 4));
  await dbManager.deleteRating('pils');
  ratings = await dbManager.getAllRatings();
  assert.ok(!ratings.some((r) => r.drinkName === 'pils'));
});

test('renameCategory — cascade transactionnelle sur les boissons', async () => {
  await dbManager.renameCategory('Bière', 'Bières');
  const drinks = await dbManager.getAllDrinks();
  assert.ok(drinks.filter((d) => d.category === 'Bières').length >= 2, 'drinks cascadés');
  assert.equal(drinks.filter((d) => d.category === 'Bière').length, 0);
  const renamed = await dbManager.getCategoryByName('Bières');
  assert.ok(renamed);
  // Doublon refusé.
  await assert.rejects(() => dbManager.renameCategory('Vin', 'Bières'), /existe déjà/);
  // old === new → no-op silencieux.
  assert.equal(await dbManager.renameCategory('Vin', 'Vin'), true);
});

test('deleteCategory — refuse si des boissons y vivent encore', async () => {
  const biere = await dbManager.getCategoryByName('Bières');
  await assert.rejects(() => dbManager.deleteCategory(biere.id), /contient des boissons/);
  const vide = await dbManager.addCategory({ name: 'Éphémère' });
  assert.equal(await dbManager.deleteCategory(vide.id), true);
  assert.equal(await dbManager.getCategoryByName('Éphémère'), undefined);
});

test('export / import — round-trip complet, import invalide → rollback', async () => {
  const before = {
    drinks: await dbManager.getAllDrinks(),
    cats: await dbManager.getAllCategories(),
  };
  const json = await dbManager.exportData();
  const parsed = JSON.parse(json);
  assert.equal(parsed.version, '1.0');
  assert.equal(parsed.drinks.length, before.drinks.length);

  // Import d'un JSON invalide → throw, données INTACTES.
  await assert.rejects(() => dbManager.importData('not json'));
  await assert.rejects(() => dbManager.importData('{}'), /invalide/);
  // JSON structurellement cassé (drinks non-array) → la transaction rollback.
  const broken = JSON.stringify({ version: '1.0', categories: [], drinks: 'oops' });
  await assert.rejects(() => dbManager.importData(broken));
  assert.equal((await dbManager.getAllDrinks()).length, before.drinks.length,
    'rollback : aucune boisson perdue');
  assert.equal((await dbManager.getAllCategories()).length, before.cats.length);

  // Round-trip valide.
  assert.equal(await dbManager.importData(json), true);
  assert.equal((await dbManager.getAllDrinks()).length, before.drinks.length);
});

test('import d’un export pré-v5 (sans uid) — uid rétro-rempli sur chaque boisson', async () => {
  // Un export d'avant la v5 n'a pas de uid sur les drinks ; sans backfill,
  // le moteur de partage saute ces lignes pour toujours (reconcile ignore
  // les boissons sans uid).
  const legacy = JSON.stringify({
    version: '1.0',
    categories: [{ name: 'Bière', drinkCount: 2 }],
    drinks: [
      { name: 'Vieille pils', category: 'Bière', quantity: 33, unit: 'cL',
        quantityInCL: 33, alcoholContent: 5, date: '2020-01-01', time: '20:00' },
      { name: 'Vieille blonde', category: 'Bière', quantity: 25, unit: 'cL',
        quantityInCL: 25, alcoholContent: 6, date: '2020-01-02', time: '21:00' },
    ],
  });
  assert.equal(await dbManager.importData(legacy), true);
  const drinks = await dbManager.getAllDrinks();
  assert.equal(drinks.length, 2);
  for (const d of drinks) {
    assert.ok(d.uid, `uid rétro-rempli sur ${d.name}`);
  }
  assert.notEqual(drinks[0].uid, drinks[1].uid, 'uids distincts');
});

test('clearAllData — ne touche PAS sharedPool / shareOutbox / backups', async () => {
  // Seed des tables de partage + backup.
  await dbManager.upsertSharedDrinks([{
    uid: 'shared-1', groupId: 'g1', authorId: 'a1', tsUtc: 1, updatedAt: 1, deleted: 0,
  }]);
  await dbManager.addOutbox({ uid: 'out-1', op: 'upsert' });
  await dbManager.db.backups.add({ createdAt: new Date(), label: 'test', json: '{}' });

  assert.equal(await dbManager.clearAllData(), true);

  assert.equal((await dbManager.getAllDrinks()).length, 0);
  assert.equal((await dbManager.getAllCategories()).length, 0);
  assert.equal((await dbManager.getAllRatings()).length, 0);
  const settings = await dbManager.getAllSettings();
  assert.equal(settings.language, 'fr', 'defaults ré-initialisés');

  assert.equal((await dbManager.getAllSharedDrinks()).length, 1, 'sharedPool intact');
  assert.equal((await dbManager.getOutbox()).length, 1, 'shareOutbox intact');
  assert.ok(await dbManager.getLatestBackup(), 'backups intacts');
});

// ── Canonicalisation des catégories (NFC + trim) ────────────────────
// La table est vide après clearAllData — on reconstruit un état « hérité »
// où les chaînes de catégorie ont dérivé (NFD, espaces parasites).

const NFD_BIERE = 'Bière'; // « Bière » avec accent combinant (NFD)

test('getCategoryByName — repli canonique (NFD / espaces), undefined sinon', async () => {
  const row = await dbManager.addCategory({ name: 'Bière' });
  const viaNfd = await dbManager.getCategoryByName(NFD_BIERE);
  assert.ok(viaNfd && viaNfd.id === row.id, 'trouvée via la forme NFD');
  const viaSpaces = await dbManager.getCategoryByName('  Bière ');
  assert.ok(viaSpaces && viaSpaces.id === row.id, 'trouvée avec espaces parasites');
  assert.equal(await dbManager.getCategoryByName('Inexistante'), undefined,
    'contrat historique : undefined quand absente');
});

test('RÉGRESSION : renameCategory cascade CANONIQUE (boissons NFD / espaces)', async () => {
  // Deux boissons dont la chaîne catégorie a dérivé : elles doivent suivre le
  // renommage au lieu de rester orphelines sous l'ancien nom (ce qui faisait
  // « réapparaître » la catégorie renommée — bug historique).
  await dbManager.addDrink({
    name: 'Blonde', category: NFD_BIERE, quantity: 33, unit: 'cL',
    alcoholContent: 5, date: '2026-06-05', time: '20:00',
  });
  await dbManager.addDrink({
    name: 'Ambrée', category: 'Bière ', quantity: 25, unit: 'cL',
    alcoholContent: 6, date: '2026-06-05', time: '21:00',
  });
  await dbManager.renameCategory('Bière', 'Mousse');

  const all = await dbManager.getAllDrinks();
  for (const d of all.filter((x) => ['Blonde', 'Ambrée'].includes(x.name))) {
    assert.equal(d.category, 'Mousse', `${d.name} suit le renommage`);
  }
  const mousse = await dbManager.getCategoryByName('Mousse');
  assert.equal(mousse.drinkCount, 2, 'compteur recalculé canoniquement');
});

test('renameCategory — casse/normalisation seule (même ligne) acceptée, vrai doublon refusé', async () => {
  // Même ligne : « Mousse » → « mousse » ne doit PAS être bloqué en doublon.
  await dbManager.renameCategory('Mousse', 'mousse');
  const row = await dbManager.getCategoryByName('mousse');
  assert.equal(row.name, 'mousse', 'renommage de casse appliqué');
  // Vrai doublon (une AUTRE ligne canoniquement identique) : refusé.
  await dbManager.addCategory({ name: 'Cidre' });
  await assert.rejects(() => dbManager.renameCategory('Cidre', ' mousse '), /existe déjà/);
});

test('normalizeCategoryData — normalise, fusionne les doublons, snapshot AVANT', async () => {
  // État hérité fabriqué en écrivant directement dans Dexie (comme les
  // anciennes versions sans trim/normalisation) : deux lignes qui se replient
  // sur le même nom canonique + une surcharge couleur sur la ligne perdante.
  const keeperId = await dbManager.db.categories.add({ name: 'Rhum', drinkCount: 0 });
  const loserId = await dbManager.db.categories.add({ name: 'Rhum ', drinkCount: 0 });
  await dbManager.db.settings.put({ key: `cat.color.id.${loserId}`, value: '123' });
  await dbManager.addDrink({
    name: 'Vieux', category: 'Rhum ', quantity: 4, unit: 'cL',
    alcoholContent: 40, date: '2026-06-06', time: '22:00',
  });

  const backupsBefore = await dbManager.db.backups.count();
  const res = await dbManager.normalizeCategoryData();
  assert.equal(res.changed, true, 'des corrections ont été appliquées');

  const cats = await dbManager.getAllCategories();
  const rhums = cats.filter((c) => c.name.trim().normalize('NFC') === 'Rhum');
  assert.equal(rhums.length, 1, 'doublons fusionnés en une seule ligne');
  assert.equal(rhums[0].id, keeperId, 'la première ligne est conservée');
  assert.equal(rhums[0].name, 'Rhum', 'nom canonique');
  assert.equal(await dbManager.getSetting(`cat.color.id.${keeperId}`), '123',
    'surcharge couleur migrée vers la ligne conservée');
  assert.equal(await dbManager.getSetting(`cat.color.id.${loserId}`), null,
    'surcharge de la ligne perdante purgée');

  const drink = (await dbManager.getAllDrinks()).find((d) => d.name === 'Vieux');
  assert.equal(drink.category, 'Rhum', 'chaîne catégorie de la boisson réécrite');

  assert.equal(await dbManager.db.backups.count(), backupsBefore + 1,
    'snapshot pris avant toute écriture');
  const last = await dbManager.getLatestBackup();
  assert.equal(last.label, 'pre-normalize-categories');

  // Idempotent : un second appel ne trouve plus rien à faire (pas de snapshot).
  const res2 = await dbManager.normalizeCategoryData();
  assert.equal(res2.changed, false, 'second appel = no-op');
  assert.equal(await dbManager.db.backups.count(), backupsBefore + 1, 'pas de snapshot inutile');
});

// ── Durabilité : snapshots automatiques ─────────────────────────────

test('maybeAutoBackup — snapshot quotidien, rotation des « auto » seulement', async () => {
  // Intervalle échu (aucun lastAutoAt) + base non vide (drinks des tests
  // précédents) → un snapshot 'auto' est créé.
  await dbManager.setSetting('backup.lastAutoAt', null);
  const before = (await dbManager.db.backups.toArray()).length;
  assert.equal(await dbManager.maybeAutoBackup(), true, 'snapshot créé');
  const after1 = await dbManager.db.backups.toArray();
  assert.equal(after1.length, before + 1);
  const auto = after1[after1.length - 1];
  assert.equal(auto.label, 'auto');
  const parsed = JSON.parse(auto.json);
  assert.ok(Array.isArray(parsed.drinks) && parsed.drinks.length > 0, 'les boissons sont dedans');

  // Garde-fou d'intervalle : un second appel immédiat est un no-op.
  assert.equal(await dbManager.maybeAutoBackup(), false, 'intervalle non échu → no-op');

  // Rotation : keep=2 → seuls les 2 'auto' les plus récents survivent, les
  // snapshots de migration (labels non-'auto') ne sont JAMAIS purgés.
  const protectedCount = (await dbManager.db.backups.toArray())
    .filter((b) => b.label !== 'auto').length;
  for (let i = 0; i < 3; i++) {
    await dbManager.setSetting('backup.lastAutoAt', null);
    assert.equal(await dbManager.maybeAutoBackup({ keep: 2 }), true);
  }
  const all = await dbManager.db.backups.toArray();
  assert.equal(all.filter((b) => b.label === 'auto').length, 2, 'rotation à 2 snapshots auto');
  assert.equal(all.filter((b) => b.label !== 'auto').length, protectedCount,
    'les snapshots de migration survivent à la rotation');
});

test('ensurePersistentStorage — best-effort sans navigator.storage', async () => {
  const res = await dbManager.ensurePersistentStorage();
  assert.equal(typeof res.persisted, 'boolean', 'contrat de retour stable');
});

test('import / clearAllData — snapshot de sécurité AVANT l’étape destructive', async () => {
  // État courant non vide (les tests précédents ont peuplé la base).
  assert.ok((await dbManager.getAllDrinks()).length > 0, 'base non vide');
  const before = (await dbManager.db.backups.toArray()).length;

  // Import valide (round-trip de l'export courant) → snapshot 'pre-import'.
  const json = await dbManager.exportData();
  await dbManager.importData(json);
  let all = await dbManager.db.backups.toArray();
  assert.equal(all.length, before + 1, 'un snapshot ajouté par l’import');
  assert.equal(all[all.length - 1].label, 'pre-import');

  // « Tout effacer » → snapshot 'pre-clear' AVANT le wipe.
  await dbManager.clearAllData();
  all = await dbManager.db.backups.toArray();
  assert.equal(all.length, before + 2, 'un snapshot ajouté par le clear');
  assert.equal(all[all.length - 1].label, 'pre-clear');
  const parsed = JSON.parse(all[all.length - 1].json);
  assert.ok(parsed.drinks.length > 0, 'le snapshot contient bien les boissons effacées');
  assert.equal((await dbManager.getAllDrinks()).length, 0, 'le wipe a bien eu lieu');
});

test('getAllDrinks — même ordre que orderBy(date).reverse() (sans curseur)', async () => {
  // Égalités de date (départage par id), date absente (hors index → exclue
  // comme avant), formats de date mélangés.
  const rows = [
    { name: 'A', category: 'Bière', quantity: 25, unit: 'cL', date: '2026-01-02', time: '20:00' },
    { name: 'B', category: 'Bière', quantity: 25, unit: 'cL', date: '2026-01-03', time: '20:00' },
    { name: 'C', category: 'Bière', quantity: 25, unit: 'cL', date: '2026-01-02', time: '22:00' },
    { name: 'D', category: 'Vin', quantity: 12, unit: 'cL', date: '2025-12-31', time: '23:59' },
    { name: 'E', category: 'Vin', quantity: 12, unit: 'cL', date: '2026-01-03', time: '01:00' },
  ];
  for (const r of rows) await dbManager.addDrink(r);
  await dbManager.db.drinks.add({ name: 'SansDate', category: 'Vin', quantity: 12, unit: 'cL' });
  const legacy = await dbManager.db.drinks.orderBy('date').reverse().toArray();
  const fast = await dbManager.getAllDrinks();
  assert.deepEqual(fast.map((d) => d.id), legacy.map((d) => d.id));
  assert.ok(!fast.some((d) => d.name === 'SansDate'), 'date absente → hors index, exclue comme avant');
  assert.deepEqual(fast.map((d) => d.name), ['E', 'B', 'C', 'A', 'D']);
});

test('sortDrinksByDateDesc — types de clé IndexedDB (string > Date > number), invalides exclus', () => {
  const sort = global.window.sortDrinksByDateDesc;
  const out = sort([
    { id: 1, date: 5 }, { id: 2, date: new Date(10) }, { id: 3, date: '2026-01-01' },
    { id: 4, date: NaN }, { id: 5, date: null }, { id: 6, date: new Date('x') }, { id: 7, date: 5 },
  ]);
  assert.deepEqual(out.map((d) => d.id), [3, 2, 7, 1]);
});

test('drinkCount / getDrinksByCategory — comptage canonique inchangé (lecture rapide)', async () => {
  await dbManager.addCategory({ name: 'Cidre' });
  await dbManager.addDrink({ name: 'Cid1', category: 'Cidre', quantity: 25, unit: 'cL', date: '2026-01-05', time: '12:00' });
  await dbManager.addDrink({ name: 'Cid2', category: ' Cidre ', quantity: 25, unit: 'cL', date: '2026-01-05', time: '13:00' });
  const cat = await dbManager.getCategoryByName('Cidre');
  assert.equal(cat.drinkCount, 2, 'graphie legacy comptée');
  const list = await dbManager.getDrinksByCategory('Cidre');
  assert.deepEqual(list.map((d) => d.name), ['Cid1', 'Cid2'], 'ordre des id conservé');
  await assert.rejects(dbManager.deleteCategory(cat.id), /contient des boissons/);
});

test('snapshot impossible ou import mal formé : données conservées', async () => {
  await dbManager.addCategory({ name: 'À conserver' });
  const before = await dbManager.exportData();
  const backups = dbManager.db.backups;
  const add = backups.add;
  try {
    backups.add = async () => { throw new Error('quota'); };
    await assert.rejects(dbManager.clearAllData(), /quota/);
    await assert.rejects(dbManager.importData(before), /quota/);
  } finally { backups.add = add; }
  await assert.rejects(dbManager.importData(JSON.stringify({
    version: '1.0', categories: [], drinks: [{ name: {} }],
  })), /invalide/);
  const after = JSON.parse(await dbManager.exportData());
  assert.deepEqual(after, { ...JSON.parse(before), exportDate: after.exportDate });
});

test('géocodage tardif : ne remplace ni un autre uid ni un lieu modifié', async () => {
  const d = await dbManager.addDrink({ name: 'Test', category: 'À conserver', quantity: 25, unit: 'cL' });
  const location = { latitude: 48, longitude: 2 };
  assert.equal(await dbManager.updateLocationIfUnchanged(d.id, 'autre', null, location), false);
  assert.equal(await dbManager.updateLocationIfUnchanged(d.id, d.uid, null, location), true);
  assert.equal(await dbManager.updateLocationIfUnchanged(d.id, d.uid, null, {}), false);
  assert.deepEqual((await dbManager.getDrinkById(d.id)).location, location);
});

test('lot familial : échec partiel annulé, suppression groupée et compteurs cohérents', async () => {
  const snapshot = await dbManager.getDrinksByCategory('Cidre');
  assert.equal(snapshot.length, 2);
  await assert.rejects(dbManager.runDrinkBatch(async affected => {
    await dbManager.updateDrink(snapshot[0].id, { category: 'À conserver' }, affected);
    throw new Error('interruption');
  }), /interruption/);
  assert.equal((await dbManager.getDrinksByCategory('Cidre')).length, 2);
  const removed = await dbManager.deleteMatchingDrinks(d => d.category.trim() === 'Cidre');
  assert.equal(removed.length, 2);
  assert.equal((await dbManager.getCategoryByName('Cidre')).drinkCount, 0);
});

// Fichier au format de l'ancien export chiffré (AlcoNote-AES-GCM-v1),
// reproduit ici : l'app n'en produit plus mais doit toujours les relire.
async function legacyEncrypted(json, password) {
  const { subtle } = globalThis.crypto;
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const material = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(json)));
  const b64 = (u) => Buffer.from(u).toString('base64');
  return JSON.stringify({ format: 'AlcoNote-AES-GCM-v1', salt: b64(salt), iv: b64(iv), ciphertext: b64(ct) });
}

test('export en clair sans partage ; ancien fichier chiffré toujours importable', async () => {
  const password = 'Phrase secrète de test';
  await dbManager.setSetting('share.groupId', 'groupe-local');
  await dbManager.setSetting('userWeight', 66);
  const plain = await dbManager.exportData();
  assert.ok(!plain.includes('groupe-local'), 'réglages de partage exclus');
  assert.equal(JSON.parse(plain).personalOnly, true);
  const encrypted = await legacyEncrypted(plain, password);
  await dbManager.setSetting('userWeight', 75);
  const n = await dbManager.db.backups.count();
  await assert.rejects(dbManager.importData(encrypted, 'Erreur de mot de passe'));
  const forged = JSON.parse(encrypted);
  forged.ciphertext = (forged.ciphertext.startsWith('A') ? 'B' : 'A') + forged.ciphertext.slice(1);
  await assert.rejects(dbManager.importData(JSON.stringify(forged), password));
  assert.equal(await dbManager.getSetting('userWeight'), 75);
  assert.equal(await dbManager.db.backups.count(), n, 'aucun snapshot avant validation');
  await dbManager.importData(encrypted, password);
  assert.equal(await dbManager.getSetting('userWeight'), 66);
  assert.equal(await dbManager.getSetting('share.groupId'), 'groupe-local', 'partage local conservé');
  await dbManager.setSetting('userWeight', 75);
  await dbManager.importData(plain);
  assert.equal(await dbManager.getSetting('userWeight'), 66);
});

test('export → import : chaque ligne garde ses dates de création et de modification', async () => {
  const drink = { name: 'Datée', category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, date: '2026-01-01', time: '20:00' };
  const d = await dbManager.addDrink(drink);
  await dbManager.setRating('Datée', 4);
  const json = JSON.parse(await dbManager.exportData());
  const old = '2024-05-06T07:08:09.000Z';
  for (const rows of [json.drinks, json.categories, json.drinkRatings, json.settings]) {
    for (const row of rows) { row.updatedAt = old; if (row.createdAt) row.createdAt = old; }
  }
  await dbManager.importData(JSON.stringify(json));
  const back = await dbManager.getDrinkByUid(d.uid);
  const rows = [back, (await dbManager.getAllCategories())[0], (await dbManager.getAllRatings()).find((r) => r.drinkName === 'Datée'),
    await dbManager.db.settings.get('userWeight')];
  assert.deepEqual(rows.map((r) => r.updatedAt), rows.map(() => new Date(old)), 'vraies Dates, inchangées');
  assert.deepEqual(back.createdAt, new Date(old));
  // Une date illisible, ou une création ordinaire : maintenant.
  json.drinks[0].updatedAt = 'hier';
  await dbManager.importData(JSON.stringify(json));
  assert.ok(Date.now() - (await dbManager.getDrinkByUid(json.drinks[0].uid)).updatedAt < 5000);
  assert.ok(Date.now() - (await dbManager.addDrink(drink)).updatedAt < 5000);
});

test('effacement définitif — supprime la base et les caches locaux d’AlcoNote uniquement', async () => {
  global.localStorage = {
    'alconote.lastPos': 'coords', 'sb-demo-auth-token': 'session',
    'sb-autre-auth-token': 'conserver', unrelated: 'ok',
    removeItem(key) { delete this[key]; },
  };
  global.SHARE_CONFIG = { SUPABASE_URL: 'https://demo.supabase.co' };
  const names = new Set(['alconote-dynamic-v1', 'alconote-static-v1', 'autre']);
  global.caches = { keys: async () => [...names], delete: async k => names.delete(k) };
  assert.ok(await dbManager.db.backups.count());
  await dbManager.eraseDevice();
  assert.equal(await Dexie.exists('AlcoNoteDB'), false);
  assert.equal(localStorage['alconote.lastPos'], undefined);
  assert.equal(localStorage['sb-demo-auth-token'], undefined);
  assert.equal(localStorage['sb-autre-auth-token'], 'conserver');
  assert.equal(localStorage.unrelated, 'ok');
  assert.deepEqual([...names], ['alconote-static-v1', 'autre']);
});
