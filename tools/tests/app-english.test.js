// Version anglaise (cahier des charges v4 § 7) : navigateur en anglais →
// app en anglais (réglage « Automatique »), aucun mot français sur les
// écrans principaux, bascule à chaud depuis Paramètres › Apparence, réglage
// `lang` persisté, <html lang> suivi.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
const pad2 = (n) => String(n).padStart(2, '0');
const isoToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

test.before(async () => {
  ctx = await bootApp({ languages: ['en-US', 'en'], categories: ['Beer', 'Wine', 'Spirits', 'Cocktail', 'Other'] });
  await ctx.waitFor(() => ctx.text().includes('Beer'), { label: 'seed' });
  await ctx.act(async () => {
    await ctx.window.addDrink({
      name: 'Pale Ale', category: 'Beer', quantity: 33, unit: 'cL',
      alcoholContent: 5, date: isoToday(), time: '18:00', price: 4.5,
    });
    await ctx.window.addDrink({
      name: 'Red wine', category: 'Wine', quantity: 12, unit: 'cL',
      alcoholContent: 13, date: isoToday(), time: '20:30',
    });
    await ctx.sleep(350);
  });
});
test.after(() => ctx && ctx.cleanup());

// Mots qui n'existent que dans le dictionnaire français (cf. static-checks).
function frenchOnlyWords() {
  const { STRINGS, LISTS } = ctx.window;
  const words = (s) => (s.toLowerCase().replace(/\{\w+\}/g, ' ').match(/[\p{L}’']+/gu) || [])
    .flatMap((w) => w.split(/[’']/)).filter((w) => w.length >= 3);
  // Jours et mois anglais inclus : « Mon » (lundi) n'est pas le « mon » français.
  const en = new Set([...Object.values(STRINGS.en), ...Object.values(LISTS.en).flat()].flatMap(words));
  return { words, fr: new Set(Object.values(STRINGS.fr).flatMap(words).filter((w) => !en.has(w))) };
}
function frenchLeftovers() {
  const { words, fr } = frenchOnlyWords();
  const labels = ctx.qa('[aria-label]').map((el) => el.getAttribute('aria-label')).join(' ');
  return [...new Set(words(`${ctx.text()} ${labels}`).filter((w) => fr.has(w)))];
}

test('navigateur anglais : app en anglais, <html lang="en">', async () => {
  assert.equal(ctx.window.I18N.lang, 'en');
  assert.equal(await ctx.window.dbManager.getSetting('lang'), 'auto', 'nouvel utilisateur : réglage « Automatique »');
  assert.equal(ctx.document.documentElement.getAttribute('lang'), 'en');
  const tabs = ctx.tabs().map((t) => t.textContent.trim()).slice(-4);
  assert.deepEqual(tabs, ['Categories', 'History', 'Stats', 'Friends']);
});

test('aucun mot français sur les quatre onglets', async () => {
  for (const name of ['Categories', 'History', 'Stats', 'Friends']) {
    const tab = ctx.tabs().filter((t) => t.textContent.trim() === name).pop();
    await ctx.act(async () => { ctx.click(tab); await ctx.sleep(400); });
    assert.deepEqual(frenchLeftovers(), [], `onglet ${name}`);
  }
});

test('Stats : jours de la semaine et écarts en anglais', async () => {
  const open = (name) => ctx.act(async () => {
    ctx.click(ctx.qa('[role="tab"], [role="radio"]').filter((b) => b.textContent.trim() === name).pop());
    await ctx.sleep(300);
  });
  const section = (id) => ctx.q(`[data-stats-section="${id}"]`);
  await open('Stats');
  await open('Month');
  await open('Trends');
  const days = section('temporal').textContent.match(/(Dim|Lun|Mer|Jeu|Ven|Sam)\./g);
  await open('General');
  const letters = [...section('heatmap').querySelectorAll('svg text')].map((x) => x.textContent).filter((x) => /^[A-Z]$/.test(x));
  const host = ctx.document.body.appendChild(ctx.document.createElement('div'));
  const root = ctx.window.ReactDOM.createRoot(host);
  await ctx.act(async () => root.render(ctx.window.React.createElement(ctx.window.DeltaBadge, { delta: 12, vs: 'last month' })));
  const label = host.querySelector('[aria-label]').getAttribute('aria-label');
  await ctx.act(async () => { root.unmount(); host.remove(); });
  assert.deepEqual({ days, letters: letters.join(''), delta: label.match(/hausse|baisse/g) }, { days: null, letters: 'MTWTFSS', delta: null });
});

test('catégorie anglaise « Beer » : icône et teinte de « Bière »', () => {
  const { catColor, defaultCatHue } = ctx.window;
  assert.equal(defaultCatHue('Beer'), defaultCatHue('Bière'));
  assert.equal(catColor('Beer'), catColor('Bière'));
});

test('Paramètres › Langue : bascule à chaud vers le français, réglage persisté', async () => {
  await ctx.clickAria(/^Open settings$/, 400);
  assert.deepEqual(frenchLeftovers(), [], 'tiroir Paramètres');
  await ctx.clickText(/^Français$/, 400);
  assert.equal(ctx.window.I18N.lang, 'fr');
  assert.equal(ctx.document.documentElement.getAttribute('lang'), 'fr');
  await ctx.waitFor(() => ctx.tabs().map((t) => t.textContent.trim()).join().endsWith('Catégories,Historique,Stats,Amis'),
    { label: 'onglets en français' });
  assert.ok(ctx.qa('[aria-label]').some((el) => el.getAttribute('aria-label') === 'Fermer les paramètres'),
    'le tiroir ouvert suit la langue');
  assert.equal(await ctx.window.dbManager.getSetting('lang'), 'fr');
  assert.equal(ctx.window.localStorage.getItem('alconote.lang'), 'fr');
  await ctx.clickText(/^Automatique$/, 400);
  // Le réglage relu de la base converge vers le dernier choix.
  await ctx.waitFor(() => ctx.window.I18N.lang === 'en' && ctx.window.I18N.pref === 'auto',
    { label: 'Automatique = langue du navigateur' });
  assert.equal(await ctx.window.dbManager.getSetting('lang'), 'auto');
});

test('ce que l\u2019utilisateur a saisi n\u2019est jamais traduit (catégories, boissons)', async () => {
  assert.equal(ctx.window.I18N.lang, 'en');
  // Noms qui sont aussi des textes des dictionnaires français.
  await ctx.act(async () => {
    await ctx.window.ensureCategory('Bière');
    await ctx.window.addDrink({
      name: 'Historique', category: 'Bière', quantity: 25, unit: 'cL',
      alcoholContent: 5, date: isoToday(), time: '21:00',
    });
    await ctx.sleep(350);
  });
  const tab = ctx.tabs().filter((t) => t.textContent.trim() === 'Categories').pop();
  await ctx.act(async () => { ctx.click(tab); await ctx.sleep(400); });
  assert.ok(ctx.text().includes('Bière'), 'catégorie « Bière » affichée telle quelle');
  const hist = ctx.tabs().filter((t) => t.textContent.trim() === 'History').pop();
  await ctx.act(async () => { ctx.click(hist); await ctx.sleep(400); });
  assert.ok(ctx.text().includes('Historique'), 'boisson « Historique » affichée telle quelle');
  const drinks = await ctx.window.dbManager.getAllDrinks();
  assert.ok(drinks.some((d) => d.name === 'Historique' && d.category === 'Bière'), 'base inchangée');
});

test('Comparer : la phrase de résumé est entièrement en anglais', async () => {
  const { compareVerdict, setLang } = ctx.window;
  await ctx.act(async () => { await setLang('en'); await ctx.sleep(200); });
  const tom = { name: 'Tom', isMe: false }, me = { name: 'You', isMe: true };
  assert.equal(compareVerdict({ grams: 15, count: 1 }, { grams: 10, count: 1 }, me, tom), 'You drank 50% more pure alcohol than Tom.');
  assert.equal(compareVerdict({ grams: 10, count: 1 }, { grams: 15, count: 1 }, me, tom), 'Tom drank 50% more pure alcohol than you.');
  assert.equal(ctx.window.STRINGS.en.envoi, 'Sending…');
});

test('journal existant sans réglage de langue (avant 3.56) : reste en français', async () => {
  await ctx.window.dbManager.setSetting('lang', null);
  await ctx.act(async () => { await ctx.window.initLangSetting(); await ctx.sleep(350); });
  assert.equal(await ctx.window.dbManager.getSetting('lang'), 'fr');
  await ctx.waitFor(() => ctx.window.I18N.lang === 'fr', { label: 'français conservé' });
  // Décision prise une fois : relancer ne change plus rien.
  await ctx.act(async () => { await ctx.window.initLangSetting(); });
  assert.equal(await ctx.window.dbManager.getSetting('lang'), 'fr');
});

test('« Automatique » en anglais, journal réinitialisé puis repris : pas de français au lancement suivant', async () => {
  const W = ctx.window;
  await ctx.act(async () => {
    W.setLang('auto');
    await W.saveSetting('lang', 'auto');   // comme Paramètres › Langue
    await ctx.sleep(350);
  });
  assert.equal(W.I18N.lang, 'en');
  await ctx.act(async () => {
    await W.clearAllData();
    await W.addDrink({ name: 'Stout', category: 'Beer', quantity: 33, unit: 'cL', alcoholContent: 5, date: isoToday(), time: '19:00' });
    await W.initLangSetting();   // ce que fait chaque lancement
    await ctx.sleep(350);
  });
  assert.notEqual(await W.dbManager.getSetting('lang'), 'fr');
  assert.equal(W.I18N.lang, 'en');
});

test('langue choisie : réinitialiser le journal ne la change pas, ni tout de suite ni au lancement suivant', async () => {
  const W = ctx.window;
  for (const lang of ['fr', 'en']) {
    await ctx.act(async () => {
      W.setLang(lang);
      await W.saveSetting('lang', lang);
      await W.clearAllData();
      await ctx.sleep(350);
    });
    assert.equal(W.I18N.lang, lang, `${lang} : juste après`);
    await ctx.act(async () => {
      await W.addDrink({ name: 'Stout', category: 'Beer', quantity: 33, unit: 'cL', alcoholContent: 5, date: isoToday(), time: '19:00' });
      await W.initLangSetting();
      await ctx.sleep(350);
    });
    assert.equal(await W.dbManager.getSetting('lang'), lang, `${lang} : lancement suivant`);
  }
});
