// Sessions dans l'app : Historique (cartes, calendrier, recherche par nom et
// par ami), « Modifier la session », page de stats d'une session (depuis
// l'Historique ET depuis Stats › Sessions), retour, persistance du mode.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
const NOW = new Date(2026, 5, 17, 15, 0).getTime();   // mercredi 17 juin 2026
const daysAgo = (n) => ctx.window.localDate(new Date(NOW - n * 24 * 3600_000));
const db = () => ctx.window.dbManager;
const dialog = (re) => ctx.qa('[role="dialog"]').find((d) => re.test(d.getAttribute('aria-label') || ''));
const visible = (el) => {
  for (let n = el; n && n.style; n = n.parentElement) if (n.style.display === 'none') return false;
  return true;
};
// Bouton VISIBLE (les onglets restent montés en display:none).
const visibleButton = (re) => ctx.buttons()
  .find((b) => re.test(b.getAttribute('aria-label') || '') && visible(b));

const cards = () => ctx.qa('[data-session-card]');
const pageTab = (page, name) => ctx.act(async () => {
  ctx.click([...page.querySelectorAll('[role="tab"]')].find((b) => b.textContent === name));
  await ctx.sleep(300);
});
const sectionIds = (page) => [...page.querySelectorAll('[data-stats-section]')].map((el) => el.getAttribute('data-stats-section'));

test.before(async () => {
  ctx = await bootApp({ now: NOW });
  await ctx.waitFor(() => ctx.text().includes('Bière'), { label: 'seed' });
  await ctx.act(async () => {
    const add = (p) => ctx.window.addDrink({ category: 'Bière', quantity: 50, unit: 'cL', alcoholContent: 5, ...p });
    // Session A (hier soir) : deux bières.
    await add({ name: 'Sess Pils', date: daysAgo(1), time: '20:00', price: 5 });
    await add({ name: 'Sess Pils', date: daysAgo(1), time: '21:00', price: 5 });
    // Session B (il y a 3 jours) : une IPA.
    await add({ name: 'Sess IPA', date: daysAgo(3), time: '20:00' });
    // Sans alcool à jeun (il y a 5 jours) : session « légère » (taux resté à
    // 0) — et ne doit PAS avaler la session B (bug historique).
    await add({ name: 'Sess Zéro', date: daysAgo(5), time: '19:00', alcoholContent: 0 });
    await ctx.sleep(350);
  });
  await ctx.clickAria(/^Historique$/, 350);
  await ctx.waitFor(() => cards().length === 3, { label: 'historique peuplé' });
});
test.after(() => ctx && ctx.cleanup());

test('vue « Sessions » par défaut : une carte par session, sans-alcool compris', async () => {
  const [a, b, light] = cards().map((c) => c.textContent);
  assert.match(a, /2 verres.*pic \d+ mg\/L/, 'chiffres de la session A');
  assert.match(a, /\w{3}\. \d+ 20:00 → \w{3}\. \d+ \d\d:\d\d/, 'les deux jours de la session');
  assert.match(b, /1 verre.*pic/);
  assert.match(light, /1 verre.*sans alcoolémie/, 'session légère étiquetée');
  assert.ok(cards()[0].querySelector('svg[viewBox="0 0 320 44"]'), 'courbe de la session');
  // Deux pics différents, chacun en haut de SA carte (échelle propre).
  for (const c of cards().slice(0, 2)) {
    assert.equal(Number(c.querySelector('svg[viewBox="0 0 320 44"] circle').getAttribute('cy')), 4, 'la courbe remplit la hauteur');
  }
  assert.ok(cards().every((c) => c.textContent.includes('Avec qui ?')), 'de quoi dire avec qui, bien en vue');
});

test('« Modifier la session » : nom et personnes, écrits ensemble sur ses boissons', async () => {
  await ctx.act(async () => {
    await ctx.window.addPerson({ name: 'Clara' });
    await ctx.sleep(300);
  });
  await ctx.act(async () => { ctx.click(visibleButton(/^Modifier la session /)); await ctx.sleep(300); });
  const input = await ctx.waitFor(() => ctx.findInputByAria(/^Nom de la session$/), { label: 'feuille' });
  assert.equal(input.closest('[role="dialog"]').getAttribute('aria-label'), 'Modifier la session');
  assert.equal(input.getAttribute('placeholder'), ctx.window.sessionDateLabel(new Date(`${daysAgo(1)}T20:00`).getTime()),
    'sans nom, le champ montre le titre actuel : la date');
  await ctx.setInput(input, '  Anniv de  Lucas ');
  await ctx.clickAria(/^Clara$/);
  assert.equal(await db().getSetting('session.names'), null, 'rien n’est écrit avant Enregistrer');
  await ctx.clickText(/^Enregistrer$/, 500);
  await ctx.waitFor(() => /Anniv de Lucas.*Clara/.test(cards()[0].textContent), { label: 'nom et personne affichés' });
  const names = JSON.parse(await db().getSetting('session.names'));
  const [clara] = await db().getAllPeople();
  const pils = (await db().getAllDrinks()).filter((d) => d.name === 'Sess Pils');
  assert.equal(pils.length, 2);
  for (const d of pils) {
    assert.equal(names[d.uid], 'Anniv de Lucas', 'nom normalisé sur chaque boisson');
    assert.deepEqual(d.with, [clara.uid]);
  }
});

test('recherche : le champ s’ouvre prêt à écrire, trouve le nom, l’ami ou la boisson', async () => {
  await ctx.clickAria(/^Rechercher$/);
  const search = ctx.document.activeElement;
  assert.match(search.getAttribute('placeholder') || '', /session ou ami/, 'curseur déjà dans le champ');
  for (const q of ['anniv', 'clara', 'sess pils']) {
    await ctx.setInput(search, q, 400);
    await ctx.waitFor(() => cards().length === 1, { label: `« ${q} » ne garde que sa session` });
    assert.ok(cards()[0].textContent.includes('Anniv de Lucas'), q);
  }
  assert.ok(ctx.tabText().includes('1 résultat'));
  await ctx.setInput(search, 'introuvable', 400);
  assert.ok(ctx.tabText().includes('Aucun résultat'));
  await ctx.clickAria(/^Rechercher$/, 300);
  await ctx.waitFor(() => cards().length === 3, { label: 'refermer vide la recherche' });
});

test('calendrier : toucher un jour le referme et cerne sa session', async () => {
  await ctx.clickAria(/^Calendrier$/, 300);
  const cal = () => ctx.q('[role="group"][aria-label="Calendrier"]');
  const day = new Date(`${daysAgo(3)}T12:00`);
  const cell = [...cal().querySelectorAll('button')].find((b) => b.textContent === String(day.getDate()));
  assert.equal(cell.disabled, false);
  assert.match(cell.getAttribute('aria-label'), /1 verre$/);
  await ctx.act(async () => { ctx.click(cell); await ctx.sleep(300); });
  assert.equal(cal(), null, 'calendrier refermé');
  const ring = (c) => c.style.borderColor || c.style.border;
  assert.notEqual(ring(cards()[1]), ring(cards()[2]), 'la session touchée est cernée');
  assert.equal(ring(cards()[0]), ring(cards()[2]), 'elle seule');
  // Vue suivante : la sélection est levée.
  await ctx.clickText(/^Journal$/, 300);
  assert.equal(ctx.window.localStorage.getItem('alconote.hist.mode'), 'day', 'vue mémorisée');
  await ctx.clickText(/^Sessions$/, 300);
  assert.equal(ring(cards()[1]), ring(cards()[2]));
});

test('taper une session ouvre sa page de stats, en trois vues ; Retour la referme', async () => {
  await ctx.act(async () => {
    ctx.click(visibleButton(/^Statistiques de la session Anniv de Lucas/));
    await ctx.sleep(400);
  });
  const page = await ctx.waitFor(() => dialog(/^Session Anniv de Lucas$/), { label: 'page de session' });
  assert.match(page.textContent, /20:00 → \w{3}\. \d+ /, 'plage avec les deux jours');
  assert.deepEqual(sectionIds(page), ['general', 'map']);
  for (const l of ['Pic (mg/L)', 'Durée', 'Au-delà 0,5 g/L', 'Boissons', 'Alcool pur', 'Volume', 'Dépense', 'kcal éthanol']) {
    assert.ok(page.textContent.includes(l), `tuile ${l}`);
  }
  assert.ok(page.textContent.includes('1 autre session terminée'), 'référence = la session moyenne (hors elle-même)');
  assert.ok(page.textContent.includes('Pic atteint'), 'la courbe d’abord');
  // Une tuile commande la figure : des barres heure par heure pour un compte.
  await ctx.act(async () => {
    ctx.click([...page.querySelectorAll('button[aria-pressed]')].find((b) => /Volume/.test(b.textContent)));
    await ctx.sleep(200);
  });
  assert.ok(page.textContent.includes('Volume par heure'));
  assert.ok(page.querySelector('svg[aria-label="Volume par heure"]'));

  await pageTab(page, 'Alcoolémie');
  assert.deepEqual(sectionIds(page), ['bac', 'session-versus', 'session-peaks']);
  assert.ok(!page.textContent.includes('De la sortie de 0'), 'sans sous-titre');
  assert.ok(page.textContent.includes('Comparée à ta session moyenne'));

  await pageTab(page, 'Boissons');
  assert.deepEqual(new Set(sectionIds(page)), new Set(['session-drinks', 'category', 'top', 'spending']));
  assert.ok(!page.textContent.includes('tape une ligne'), 'sans sous-titre');
  assert.ok(page.textContent.includes('Total dépensé') && page.textContent.includes('10 €'), 'dépenses de la session');
  assert.ok(!page.textContent.includes('Sess IPA'), 'seules les boissons de la session');
  // « + » : la même boisson, maintenant, annulable.
  const before = (await db().getAllDrinks()).length;
  const plus = [...page.querySelectorAll('button')].find((b) => /^Ajouter Sess Pils à nouveau$/.test(b.getAttribute('aria-label') || ''));
  await ctx.pointerTap(plus, 500);
  assert.equal((await db().getAllDrinks()).length, before + 1);
  await ctx.clickText(/^Annuler$/, 500);
  assert.equal((await db().getAllDrinks()).length, before);

  assert.ok([...page.querySelectorAll('button')].some((b) => b.getAttribute('aria-label') === 'Modifier la session'));
  await ctx.act(async () => {
    ctx.click([...page.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Retour'));
    await ctx.sleep(400);
  });
  await ctx.waitFor(() => !dialog(/^Session /), { label: 'page refermée' });
});

test('Stats › Sessions : noms, et un tap ouvre la page de la session', async () => {
  await ctx.clickAria(/^Stats$/, 350);
  const all = ctx.tabs().find((t) => (t.textContent || '').trim() === 'Tout');
  await ctx.act(async () => { ctx.click(all); await ctx.sleep(350); });
  await ctx.statsView('Alcoolémie');
  const section = await ctx.waitFor(() => ctx.q('[data-stats-section="sessions"]'), { label: 'section Sessions' });
  assert.ok(section.textContent.includes('Anniv de Lucas'), 'session nommée par son nom');
  assert.ok(/^Sessions3Sessions/.test(section.textContent), 'la boisson sans alcool est une session (légère) et n’a rien fusionné');
  const row = [...section.querySelectorAll('button')]
    .find((b) => /^Statistiques de la session Anniv de Lucas/.test(b.getAttribute('aria-label') || ''));
  assert.ok(row, 'ligne cliquable');
  await ctx.act(async () => { ctx.click(row); await ctx.sleep(400); });
  const page = await ctx.waitFor(() => dialog(/^Session Anniv de Lucas$/), { label: 'page depuis Stats' });
  assert.ok(page.textContent.includes('Statistiques générales'));
  await ctx.act(async () => {
    ctx.click([...page.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Retour'));
    await ctx.sleep(400);
  });
  await ctx.waitFor(() => !dialog(/^Session /), { label: 'page refermée' });
});

test('vider le nom : la session redevient datée, ses personnes restent', async () => {
  await ctx.clickAria(/^Historique$/, 350);
  await ctx.act(async () => { ctx.click(visibleButton(/^Modifier la session Anniv de Lucas/)); await ctx.sleep(300); });
  const input = await ctx.waitFor(() => ctx.findInputByAria(/^Nom de la session$/), { label: 'feuille' });
  assert.equal(input.value, 'Anniv de Lucas');
  await ctx.setInput(input, '');
  await ctx.clickText(/^Enregistrer$/, 500);
  await ctx.waitFor(() => !ctx.tabText().includes('Anniv de Lucas'), { label: 'nom retiré' });
  assert.ok(cards()[0].textContent.includes('Clara'));
  assert.equal(await db().getSetting('session.names'), null, 'setting supprimé quand plus aucun nom');
  const all = await db().getAllSettings();
  assert.ok(!('session.names' in all), 'aucune clé fantôme');
});

test('session EN COURS : temps écoulé, courbe en direct', async () => {
  await ctx.act(async () => {
    const now = new Date(ctx.window.Date.now() - 20 * 60_000);
    await ctx.window.addDrink({ name: 'Sess Live', category: 'Bière', quantity: 50, unit: 'cL',
      alcoholContent: 5, date: ctx.window.localDate(now), time: ctx.window.localTime(now) });
    await ctx.sleep(400);
  });
  const btn = await ctx.waitFor(() => visibleButton(/^Statistiques de la session .*→ en cours/), { label: 'carte « en cours »' });
  await ctx.act(async () => { ctx.click(btn); await ctx.sleep(400); });
  const page = await ctx.waitFor(() => dialog(/^Session /), { label: 'page en cours' });
  const t = page.textContent;
  assert.ok(t.includes('Écoulé'), 'durée écoulée au lieu de la durée finale');
  assert.match(t, /→ en cours/i, 'en-tête « → en cours »');
  assert.match(t, /Pic prévu /, 'un pic à venir n’est pas « atteint »');
  const live = new Date(ctx.window.Date.now() - 20 * 60_000);
  assert.match(t, new RegExp(`Dernière boisson alcoolisée${ctx.window.localTime(live)} · il y a (19|20|21) min`));
  assert.doesNotMatch(t, /prochain|suivant/i, 'aucune incitation');
  // Retour de veille : l'horloge avance, le compteur suit sans attendre le tick.
  const realNow = ctx.window.Date.now;
  try {
    ctx.window.Date.now = () => realNow() + 45 * 60_000;
    await ctx.act(async () => { ctx.document.dispatchEvent(new ctx.window.Event('visibilitychange')); await ctx.sleep(50); });
    assert.match(page.textContent, /il y a 1h0[4-6]/);
  } finally { ctx.window.Date.now = realNow; }
  await pageTab(page, 'Alcoolémie');
  assert.ok(page.textContent.includes('(prévu)'), 'retour à 0 projeté');
  const versus = page.querySelector('[data-stats-section="session-versus"]').textContent;
  assert.match(versus, /Durée \(prévu\)/, 'la comparaison dit ce qui est projeté');
  await ctx.act(async () => {
    ctx.click([...page.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Retour'));
    await ctx.sleep(400);
  });
  await ctx.waitFor(() => !dialog(/^Session /), { label: 'page refermée' });
});
