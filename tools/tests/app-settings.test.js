// Tiroir Paramètres : poids (NumberField virgule, suppression de la clé),
// sexe, thème clair/sombre, export/import présents.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
test.before(async () => {
  ctx = await bootApp();
  await ctx.waitFor(() => ctx.text().includes('Bière'), { label: 'seed' });
  await ctx.clickAria(/Ouvrir les paramètres/, 350);
  await ctx.waitFor(() => ctx.text().includes('Poids (kg)'), { label: 'tiroir ouvert' });
});
test.after(() => ctx && ctx.cleanup());

const db = () => ctx.window.dbManager;

test('poids : virgule acceptée, sauvegardé au blur', async () => {
  assert.match(ctx.text(), /par défaut 70 kg et le coefficient masculin/);
  const input = ctx.findInputByAria(/^Poids \(kg\)$/);
  assert.ok(input, 'champ poids présent (NumberField)');
  assert.equal(input.getAttribute('inputmode'), 'decimal', 'pavé numérique mobile');
  await ctx.setInput(input, '72,5');
  await ctx.blurInput(input, 250);
  await ctx.waitFor(async () => (await db().getSetting('userWeight')) === 72.5,
    { label: 'poids sauvegardé' }).catch(() => {});
  assert.equal(await db().getSetting('userWeight'), 72.5, 'virgule → 72.5');
  await ctx.waitFor(() => ctx.text().includes('par défaut le coefficient masculin'));
});

test('poids vidé : la clé est SUPPRIMÉE (pas de 0 fantôme)', async () => {
  const input = ctx.findInputByAria(/^Poids \(kg\)$/);
  // Attendre que le rechargement des settings ait resynchronisé le champ
  // (sinon la resync écraserait le clear — délai inhumain de quelques ms).
  await ctx.waitFor(() => input.value === '72.5', { label: 'champ resynchronisé' });
  await ctx.setInput(input, '');
  await ctx.blurInput(input, 250);
  assert.equal(await db().getSetting('userWeight'), null);
  const all = await db().getAllSettings();
  assert.ok(!('userWeight' in all), 'clé réellement supprimée');
});

test('taille « 1,80 » (en mètres) : jamais enregistrée comme 2 cm', async () => {
  const input = ctx.findInputByAria(/^Taille \(cm\)$/);
  await ctx.setInput(input, '1,80');
  await ctx.blurInput(input, 250);
  const height = await db().getSetting('userHeight');
  await ctx.act(() => ctx.window.saveSetting('userHeight', null));
  assert.ok(height == null || height === 180, `enregistrée : ${height} cm`);
});

// Voisins de donnees-I6 : bornes incluses acceptées, au-delà l'ancienne valeur
// reste et l'écran le dit.
test('poids et taille hors bornes : refusés avec un message, l’ancienne valeur reste', async () => {
  const type = async (re, value) => {
    const input = ctx.findInputByAria(re);
    await ctx.setInput(input, value);
    await ctx.blurInput(input, 250);
    return input;
  };
  for (const [re, key, label, min, max] of [
    [/^Poids \(kg\)$/, 'userWeight', 'Poids (kg)', 30, 200],
    [/^Taille \(cm\)$/, 'userHeight', 'Taille (cm)', 50, 250],
  ]) {
    for (const ok of [min, max]) {
      const input = await type(re, `${ok},0`);
      await ctx.waitFor(() => input.value === String(ok), { label: 'champ resynchronisé' });
      assert.equal(await db().getSetting(key), ok);
    }
    for (const bad of [String(min - 1), String(max + 1), '0', ',']) {
      const input = await type(re, bad);
      assert.equal(await db().getSetting(key), max, `${key} « ${bad} »`);
      assert.equal(input.value, String(max), 'le champ montre la valeur gardée');
      assert.ok(ctx.text().includes(`${label} : entre ${min} et ${max}`), 'message affiché');
    }
    await type(re, '');
    assert.equal(await db().getSetting(key), null, 'champ vidé : valeur retirée');
  }
});

test('sexe : sélection persistée', async () => {
  const femme = ctx.qa('[role="radio"]').find((b) => b.textContent === 'Femme');
  assert.ok(femme, 'radio Femme');
  await ctx.act(async () => { ctx.click(femme); await ctx.sleep(250); });
  assert.equal(await db().getSetting('userGender'), 'female');
  await ctx.waitFor(() => ctx.text().includes('par défaut 70 kg.'));
  assert.doesNotMatch(ctx.text(), /coefficient masculin/);
});

test('thème : bascule Sombre ↔ Clair appliquée au document', async () => {
  await ctx.clickText(/Sombre/, 300);
  assert.equal(ctx.window.T._name, 'dark');
  assert.equal(ctx.document.documentElement.getAttribute('data-theme'), 'dark');
  await ctx.clickText(/Clair/, 300);
  assert.equal(ctx.window.T._name, 'light');
  assert.equal(ctx.document.documentElement.getAttribute('data-theme'), 'light');
});

test('export / import : actions présentes dans le tiroir', () => {
  const t = ctx.text();
  assert.ok(t.includes('Exporter'));
  assert.ok(t.includes('Importer'));
});

test('section Partage entre amis présente (désactivée par défaut)', () => {
  assert.ok(ctx.text().includes('Partage entre amis'));
});

test('lignes cliquables : plus aucune flèche de déroulement à droite', () => {
  // Ces lignes déclenchent une action immédiate (exporter, importer, effacer,
  // copier le code…) : elles n'ouvrent aucun sous-menu, donc le chevron
  // n'annonçait rien. On vérifie qu'aucune ligne de réglage n'en porte plus.
  const rows = ctx.qa('button').filter((b) => /^(Exporter|Importer|Tout effacer|Créer un groupe)$/
    .test((b.textContent || '').trim()));
  assert.ok(rows.length >= 3, `lignes d'action trouvées (${rows.length})`);
  for (const row of rows) {
    assert.equal(row.querySelectorAll('svg').length <= 1, true,
      `« ${row.textContent.trim()} » : au plus l'icône de gauche, pas de chevron`);
    // Le chevron « déroulement » est le tracé de Ic.chev (« 6 9 12 15 18 9 ») :
    // il ne doit apparaître dans AUCUNE ligne de réglage.
    assert.doesNotMatch(row.innerHTML, /6 9 12 15 18 9/, 'aucun chevron de déroulement');
  }
});

test('export — un tap télécharge le JSON en clair, sans mot de passe', async () => {
  const created = [];
  const orig = ctx.window.URL.createObjectURL;
  ctx.window.URL.createObjectURL = (blob) => { created.push(blob); return 'blob:mock'; };
  await ctx.clickText(/^Exporter$/, 300);
  ctx.window.URL.createObjectURL = orig;
  assert.equal(created.length, 1, 'fichier produit directement');
  const json = JSON.parse(await created[0].text());
  assert.ok(Array.isArray(json.drinks) && json.personalOnly, 'JSON lisible');
  assert.doesNotMatch(ctx.text(), /mot de passe/i);
});

test('effacement définitif — annuler le dialogue conserve toutes les données', async () => {
  const before = await db().getAllCategories();
  await ctx.clickText(/^Tout effacer$/);
  await ctx.clickText(/^Tout effacer sur cet appareil$/);
  assert.match(ctx.text(), /seront supprimés de cet appareil/);
  const cancel = ctx.q('[aria-labelledby="alco-confirm-title"] button');
  await ctx.act(async () => { ctx.click(cancel); await ctx.sleep(350); });
  assert.deepEqual(await db().getAllCategories(), before);
  assert.ok(db().db.isOpen());
});

test('sauvegardes locales — liste, aperçu, annulation puis restauration confirmée', async () => {
  await db().addDrink({ name: 'Ancienne', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 5, date: '2026-02-01', time: '20:00' });
  await db().setSetting('backup.lastAutoAt', 0);
  assert.equal(await db().maybeAutoBackup(), true);
  await db().addDrink({ name: 'Récente', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 5, date: '2026-02-02', time: '20:00' });
  const names = async () => (await db().getAllDrinks()).map(d => d.name).sort();
  const before = await names();

  await ctx.clickText(/^Annuler$/); // sort du mode « Tout effacer » du test précédent
  await ctx.clickText(/^Sauvegardes locales$/, 300);
  await ctx.waitFor(() => /Quotidienne · \d+ boissons?/.test(ctx.text()), { label: 'liste' });
  const row = ctx.qa('button').find(b => /Quotidienne/.test(b.textContent));
  await ctx.act(async () => { ctx.click(row); await ctx.sleep(100); });
  assert.match(ctx.text(), /Du 1 févr\. 2026 au 1 févr\. 2026/);
  await ctx.clickText(/^Restaurer cette sauvegarde$/);
  assert.match(ctx.text(), /L’état actuel est d’abord sauvegardé/);
  let buttons = ctx.qa('[aria-labelledby="alco-confirm-title"] button');
  await ctx.act(async () => { ctx.click(buttons[0]); await ctx.sleep(350); });
  assert.deepEqual(await names(), before, 'annulation : rien changé');

  await ctx.clickText(/^Restaurer cette sauvegarde$/);
  buttons = ctx.qa('[aria-labelledby="alco-confirm-title"] button');
  await ctx.act(async () => { ctx.click(buttons[buttons.length - 1]); await ctx.sleep(350); });
  await ctx.waitFor(async () => !(await names()).includes('Récente'), { label: 'restaurée' });
  assert.ok((await names()).includes('Ancienne'));
  assert.equal((await db().listBackups())[0].label, 'pre-restore');
});

// donnees-I7, en dernier : ces tests ferment le tiroir.
test('Échap en cours de saisie : poids enregistré ; hors bornes, refusé avec un message', async () => {
  const escape = async (value) => {
    const input = ctx.findInputByAria(/^Poids \(kg\)$/);
    await ctx.act(async () => { input.focus(); });
    await ctx.setInput(input, value);
    await ctx.act(async () => {
      ctx.document.dispatchEvent(new ctx.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await ctx.sleep(500);
    });
    assert.ok(!ctx.findInputByAria(/^Poids \(kg\)$/), 'tiroir fermé');
  };
  await escape('82');
  assert.equal(await db().getSetting('userWeight'), 82);
  await ctx.clickAria(/Ouvrir les paramètres/, 350);
  await escape('7');
  assert.equal(await db().getSetting('userWeight'), 82, 'ancienne valeur gardée');
  assert.ok(ctx.text().includes('Poids (kg) : entre 30 et 200'), 'message visible tiroir fermé');
});
