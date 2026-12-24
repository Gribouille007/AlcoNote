// Onglet Stats : états vides (global / période) et réorganisation des
// sections (ordre persisté en setting `stats.sectionOrder`).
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

const pad2 = (n) => String(n).padStart(2, '0');
const isoToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

test('état vide GLOBAL : message seul, ni sections ni sélecteur de période', async () => {
  await ctx.clickAria(/^Stats$/, 350);
  const t = ctx.text();
  assert.ok(t.includes('Pas de données disponibles'), 'message d’état vide');
  assert.ok(t.includes('Ajoute ta première boisson'), 'sous-texte global');
  assert.ok(!t.includes('Statistiques générales'), 'aucune section rendue');
  const periodTablist = ctx.qa('[role="tablist"]')
    .find((el) => (el.getAttribute('aria-label') || '') === 'Période');
  assert.ok(!periodTablist, 'sélecteur de période masqué sans aucune donnée');
});

test('avec une boisson aujourd’hui : sections et sélecteur de période visibles', async () => {
  await ctx.act(async () => {
    await ctx.window.addDrink({
      name: 'Bière test', category: 'Bière', quantity: 33, unit: 'cL',
      alcoholContent: 5, date: isoToday(), time: '18:00',
    });
    await ctx.sleep(300);
  });
  await ctx.waitFor(() => ctx.text().includes('Statistiques générales'), { label: 'sections visibles' });
  const t = ctx.text();
  assert.ok(!t.includes('Pas de données disponibles'), 'message d’état vide retiré');
  const periodTablist = ctx.qa('[role="tablist"]')
    .find((el) => (el.getAttribute('aria-label') || '') === 'Période');
  assert.ok(periodTablist, 'sélecteur de période de retour');
});

test('Statistiques générales : une tuile touchée pilote le graphique', async () => {
  // 33 cL à 5 % = 13,0185 g d'éthanol × 7 = 91,13 kcal.
  const general = () => ctx.q('[data-stats-section="general"]');
  assert.match(general().textContent, /13 gAlcool pur/);
  assert.match(general().textContent, /91kcal éthanol/);
  assert.ok(general().textContent.includes('Alcool pur par jour'), 'mesure par défaut');
  assert.doesNotMatch(general().textContent, /sucres et autres ingrédients exclus/);
  const tile = [...general().querySelectorAll('button[aria-pressed]')].find((b) => /kcal/.test(b.textContent));
  await ctx.act(async () => { ctx.click(tile); await ctx.sleep(150); });
  assert.equal(tile.getAttribute('aria-pressed'), 'true');
  assert.ok(general().textContent.includes('kcal éthanol par jour'), 'graphique de la tuile');
  assert.match(general().textContent, /sucres et autres ingrédients exclus/);
  // Les autres chiffres sont à un tap.
  assert.ok(!general().textContent.includes('Boissons diff.'));
  await ctx.clickText(/^Voir tout \(\d+\)$/, 150);
  assert.ok(general().textContent.includes('Boissons diff.'));
  await ctx.clickText(/^Réduire$/, 150);
});

test('bilan : actuelle et précédente côte à côte', () => {
  const t = ctx.q('[data-stats-section="recap"]').textContent;
  assert.match(t, /Alcool pur13 g0 g/);
  assert.match(t, /Jours sobres.*\d+.*Actuelle.*Précédente/);
  assert.doesNotMatch(t, /Dépenses/, 'aucun prix : pas de ligne');
  assert.doesNotMatch(ctx.text(), /% par rapport/, 'aucun % affiché : pas de légende');
});

test('quatre vues : chaque section dans la sienne, choix mémorisé', async () => {
  const shown = () => ctx.qa('[data-stats-section]').map((el) => el.getAttribute('data-stats-section'));
  assert.deepEqual(shown(), ['general', 'recap', 'heatmap']);
  await ctx.statsView('Boissons');
  assert.deepEqual(shown(), ['category', 'top', 'spending']);
  assert.match(ctx.text(), /0,33 L · 91 kcal/, 'détail par boisson');
  await ctx.statsView('Tendances');
  assert.deepEqual(shown(), ['trends', 'temporal', 'companions', 'map']);
  await ctx.statsView('Alcoolémie');
  assert.ok(shown().includes('bac') && shown().includes('sessions'));
  assert.equal(ctx.window.localStorage.getItem('alconote.stats.view'), 'bac');
  await ctx.statsView('Général');
});

test('période vide : seules les cartes en direct restent, le message « Pas de données » en bas', async () => {
  // Semaine précédente : aucune boisson — mais on doit pouvoir revenir.
  await ctx.clickAria(/Période précédente/, 300);
  const t = ctx.text();
  assert.ok(t.includes('Pas de données disponibles'), 'message sur période vide');
  assert.ok(t.includes('Aucune boisson enregistrée sur cette période'), 'sous-texte période');
  assert.ok(!t.includes('Statistiques générales'), 'sections période-scopées masquées');
  assert.deepEqual(ctx.qa('[data-stats-section]'), [], 'Général : rien d’autre que le message');
  // Seul le BAC en direct survit : ni carte ni charts globaux.
  await ctx.statsView('Tendances');
  assert.deepEqual(ctx.qa('[data-stats-section]'), []);
  await ctx.statsView('Alcoolémie');
  for (const el of ctx.qa('[data-stats-section]')) {
    assert.ok(['bac', 'projection'].includes(el.getAttribute('data-stats-section')));
  }
  // Le message vient EN BAS de page, après la section Alcoolémie.
  const bac = ctx.q('[data-stats-section="bac"]');
  const msg = ctx.qa('div').find((el) => el.textContent === 'Pas de données disponibles');
  assert.ok(bac && msg, 'section BAC et message présents');
  assert.ok(bac.compareDocumentPosition(msg) & ctx.window.Node.DOCUMENT_POSITION_FOLLOWING,
    'message placé après la section Alcoolémie');
  const periodTablist = ctx.qa('[role="tablist"]')
    .find((el) => (el.getAttribute('aria-label') || '') === 'Période');
  assert.ok(periodTablist, 'sélecteur de période TOUJOURS là (navigation possible)');

  // Retour sur la semaine courante : les sections réapparaissent.
  await ctx.clickAria(/Période suivante/, 300);
  await ctx.statsView('Général');
  assert.ok(ctx.text().includes('Statistiques générales'), 'sections de retour');
});

test('chips de portée : la jauge BAC est étiquetée « En direct »', async () => {
  await ctx.statsView('Alcoolémie');
  assert.ok(ctx.q('[data-stats-section="bac"]').textContent.includes('En direct'), 'chip de portée sur la jauge');
});

const sectionDomOrder = () =>
  ctx.qa('[id^="alco-section-"]').map((el) => el.id.replace('alco-section-', ''));

test('Tendances : un seul graphique à la fois, cumul quand la période précédente a des données', async () => {
  await ctx.statsView('Tendances');
  const mode = (name) => [...ctx.q('[data-stats-section="trends"]').querySelectorAll('[role="radio"]')]
    .find((b) => b.textContent === name);
  // Une boisson il y a 7 jours = même jour de la semaine précédente.
  const lastWeek = new Date(Date.now() - 7 * 24 * 3600_000);
  await ctx.act(async () => {
    await ctx.window.addDrink({
      name: 'Cumul Pils', category: 'Bière', quantity: 33, unit: 'cL',
      alcoholContent: 5, date: ctx.window.localDate(lastWeek), time: '19:00',
    });
    await ctx.sleep(300);
  });
  await ctx.act(async () => { ctx.click(mode('Cumul')); await ctx.sleep(150); });
  assert.equal(mode('Cumul').getAttribute('aria-checked'), 'true');
  assert.ok(ctx.q('svg[aria-label^="Grammes d’alcool cumulés"], svg[aria-label^="Grammes d\'alcool cumulés"]'), 'courbe du cumul');
  assert.equal(ctx.qa('[data-stats-section="trends"] svg[role="img"]').length, 1);
});

test('période « Jour » : les contenus multi-jours / globaux sont masqués', async () => {
  await ctx.clickText(/^Jour$/, 350);
  const t = ctx.text();
  assert.equal(ctx.q('[data-stats-section="trends"]'), null, 'pas de Tendances sur 1 jour');
  assert.ok(!t.includes('Jour de pointe'), 'pas de jour de pointe sur 1 jour');
  assert.ok(!t.includes('Entre sessions'), 'pas d\'écart inter-sessions sur 1 jour');
  assert.ok(!t.includes('Par jour de la semaine'), 'pas de radar hebdo sur 1 jour');
  assert.ok(t.includes('Heure de pointe'), 'l\'heure de pointe reste');
  // Retour sur « Semaine » pour les tests suivants.
  await ctx.clickText(/^Semaine$/, 350);
  await ctx.statsView('Général');
});

// ── Réorganisation des sections ─────────────────────────────────────

test('mode Réorganiser : flèche clavier déplace une section, ordre persisté en DB', async () => {
  assert.deepEqual(sectionDomOrder().slice(0, 3), ['general', 'recap', 'heatmap'], 'ordre par défaut au départ');

  await ctx.clickAria(/Personnaliser les sections/, 300);
  assert.ok(ctx.text().includes('Terminé'), 'mode édition actif');
  const handles = ctx.qa('button').filter((b) => /^Déplacer «/.test(b.getAttribute('aria-label') || ''));
  assert.equal(handles.length, 14, '14 lignes compactes (toutes les sections visibles)');

  // ↓ sur la première poignée : « Statistiques générales » passe en 2e.
  await ctx.act(async () => {
    handles[0].dispatchEvent(new ctx.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await ctx.sleep(250);
  });
  await ctx.clickText(/^Terminé$/, 300);

  assert.deepEqual(sectionDomOrder().slice(0, 2), ['recap', 'general'], 'ordre DOM mis à jour');
  const raw = await ctx.window.dbManager.getSetting('stats.sectionOrder');
  const saved = JSON.parse(raw);
  assert.deepEqual(saved.slice(0, 2), ['recap', 'general'], 'ordre persisté en setting Dexie');
});

test('mode Réorganiser : drag à la poignée (pointer events)', async () => {
  await ctx.clickAria(/Personnaliser les sections/, 300);
  const handles = ctx.qa('button').filter((b) => /^Déplacer «/.test(b.getAttribute('aria-label') || ''));
  // La 1re ligne est désormais « Bilan » ; on la glisse d'une
  // ligne (56 px) vers le bas → elle repasse 2e, retour à l'ordre d'origine.
  await ctx.act(async () => {
    handles[0].dispatchEvent(new ctx.window.MouseEvent('pointerdown', { bubbles: true, clientY: 120 }));
    await ctx.sleep(60);
    handles[0].dispatchEvent(new ctx.window.MouseEvent('pointermove', { bubbles: true, clientY: 120 + 56 }));
    await ctx.sleep(60);
    handles[0].dispatchEvent(new ctx.window.MouseEvent('pointerup', { bubbles: true, clientY: 120 + 56 }));
    await ctx.sleep(250);
  });
  await ctx.clickText(/^Terminé$/, 300);

  assert.deepEqual(sectionDomOrder().slice(0, 2), ['general', 'recap'], 'drag commité au relâchement');
  const saved = JSON.parse(await ctx.window.dbManager.getSetting('stats.sectionOrder'));
  assert.deepEqual(saved.slice(0, 2), ['general', 'recap'], 'persistance après drag');
});

// ── Masquer / afficher des sections ─────────────────────────────────

test('Personnaliser : l’œil masque une section (persisté), puis la ré-affiche', async () => {
  await ctx.statsView('Tendances');
  assert.ok(sectionDomOrder().includes('temporal'), 'Analyse temporelle visible au départ');
  await ctx.clickAria(/Personnaliser les sections/, 300);
  await ctx.clickAria(/^Masquer « Analyse temporelle »$/, 200);
  await ctx.clickAria(/^Masquer « Tendances »$/, 200);
  // Les lignes masquées restent dans la liste (pour pouvoir les ré-afficher).
  assert.ok(ctx.buttons().some((b) => b.getAttribute('aria-label') === 'Afficher « Analyse temporelle »'));
  assert.ok(ctx.text().includes('Masquée'), 'ligne marquée « Masquée »');
  await ctx.clickText(/^Terminé$/, 300);

  const shown = sectionDomOrder();
  assert.ok(!shown.includes('temporal') && !shown.includes('trends'), 'sections masquées non rendues');
  assert.ok(shown.includes('companions'), 'les autres restent');
  const saved = JSON.parse(await ctx.window.dbManager.getSetting('stats.hiddenSections'));
  assert.deepEqual(saved.sort(), ['temporal', 'trends'], 'masquage persisté en setting Dexie');
  // Rappel en bas de page, qui ramène au mode Personnaliser.
  assert.ok(ctx.text().includes('2 sections masquées'), 'mention des sections masquées');
  await ctx.statsView('Général');
  assert.ok(!ctx.text().includes('sections masquées'), 'mention propre à la vue concernée');
  await ctx.statsView('Tendances');

  await ctx.clickAria(/sections masquées — personnaliser/, 300);
  assert.ok(ctx.text().includes('Terminé'), 'mode Personnaliser rouvert');
  await ctx.clickAria(/^Afficher « Analyse temporelle »$/, 200);
  await ctx.clickAria(/^Afficher « Tendances »$/, 200);
  await ctx.clickText(/^Terminé$/, 300);
  assert.ok(sectionDomOrder().includes('temporal'), 'ré-affichée');
  assert.ok(!ctx.text().includes('sections masquées'), 'plus de mention');
  assert.deepEqual(JSON.parse(await ctx.window.dbManager.getSetting('stats.hiddenSections')), []);
  await ctx.statsView('Général');
});

// ── Badges Δ% : jamais en surimpression de la valeur ────────────────
test('badges Δ% dans le flux (jamais position absolue sur la valeur)', async () => {
  // La semaine courante et la précédente ont chacune une boisson (tests
  // précédents) → les cellules portent un badge de comparaison.
  await ctx.waitFor(() => ctx.qa('[aria-label$="vs période précédente"]').length > 0,
    { label: 'badges Δ% rendus' });
  assert.match(ctx.text(), /% par rapport (au premier jour|aux \d+ premiers jours) de la période précédente/);
  for (const b of ctx.qa('[aria-label$="vs période précédente"]')) {
    assert.notEqual(b.style.position, 'absolute', 'badge dans le flux');
  }
});

// ── Calendrier : tap → infobulle + « Voir … », second tap → ouvre le jour ─
test('calendrier : premier tap sélectionne un jour, second tap ouvre la période « Jour »', async () => {
  const svg = ctx.q('svg[aria-label="Calendrier de consommation"]');
  assert.ok(svg, 'calendrier rendu (semaine courante)');
  const [, , vbW, vbH] = svg.getAttribute('viewBox').split(/\s+/).map(Number);
  // jsdom ne mesure rien : on aligne la boîte rendue sur le viewBox.
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: vbW, height: vbH, right: vbW, bottom: vbH });
  const g = ctx.window.calendarGeometry({ layout: 'week', rows: 1, cols: 7, rowLabels: [],
    colLabels: ['L', 'M', 'M', 'J', 'V', 'S', 'D'] }, vbW);
  const col = (new Date().getDay() + 6) % 7; // aujourd'hui (lundi = 0)
  const x = g.padL + col * g.stepX + g.cellW / 2;
  const y = g.padT + g.cellH / 2;
  const tap = async () => ctx.act(async () => {
    svg.dispatchEvent(new ctx.window.MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y }));
    svg.dispatchEvent(new ctx.window.MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y }));
    await ctx.sleep(120);
  });

  await tap();
  const d = new Date();
  const months = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const title = `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
  assert.ok(ctx.text().includes(`Voir ${title}`), `lien « Voir ${title} » après le 1er tap`);
  assert.ok(ctx.text().includes("g d'alcool"), 'infobulle collante (grammes du jour)');

  await tap();
  const jour = ctx.qa('[role="tab"]').find((b) => b.textContent === 'Jour');
  assert.equal(jour.getAttribute('aria-selected'), 'true', 'période « Jour » ouverte');
  const days = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  assert.ok(ctx.text().includes(`${days[d.getDay()]} ${d.getDate()}`), 'libellé de période = le jour tapé');
  await ctx.clickText(/^Semaine$/, 350);
});

// ── Calendrier « Année » : 12 grandes cases mois, 2e tap = ouvrir le mois ──
test('calendrier Année : cases mois tapables (≥ 40 px), 2e tap ouvre le mois', async () => {
  await ctx.clickText(/^Année$/, 350);
  const svg = await ctx.waitFor(() => ctx.q('svg[aria-label="Calendrier de consommation"]'), { label: 'calendrier année' });
  const [, , vbW, vbH] = svg.getAttribute('viewBox').split(/\s+/).map(Number);
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: vbW, height: vbH, right: vbW, bottom: vbH });
  const model = { layout: 'months', rows: 3, cols: 4, rowLabels: [], colLabels: [] };
  const g = ctx.window.calendarGeometry(model, vbW);
  assert.ok(g.cellW >= 40, `case mois de ${g.cellW.toFixed(1)} px`);
  const m = new Date().getMonth();
  const x = g.padL + (m % 4) * g.stepX + g.cellW / 2;
  const y = g.rowY(Math.floor(m / 4)) + g.cellH / 2;
  const tap = async () => ctx.act(async () => {
    svg.dispatchEvent(new ctx.window.MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y }));
    svg.dispatchEvent(new ctx.window.MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y }));
    await ctx.sleep(120);
  });
  await tap();
  const months = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
  const title = `${months[m]} ${new Date().getFullYear()}`;
  assert.ok(ctx.text().includes(`Voir ${title}`), `lien « Voir ${title} »`);
  await tap();
  const mois = ctx.qa('[role="tab"]').find((b) => b.textContent === 'Mois');
  assert.equal(mois.getAttribute('aria-selected'), 'true', 'période « Mois » ouverte');
  await ctx.clickText(/^Semaine$/, 350);
});

// ── Alcoolémie : pic de la session + records qui ouvrent leur session ──────
test('projection : pic de la session affiché avec son heure', async () => {
  const now = new Date();
  await ctx.act(async () => {
    await ctx.window.addDrink({
      name: 'Pic test', category: 'Bière', quantity: 50, unit: 'cL', alcoholContent: 8,
      date: ctx.window.localDate(now), time: ctx.window.localTime(now),
    });
    await ctx.sleep(400);
  });
  await ctx.statsView('Alcoolémie');
  const sec = await ctx.waitFor(() => {
    const el = ctx.q('[data-stats-section="projection"]');
    // Attendre le pic À VENIR : à certaines heures, la bière de 18:00 du test
    // précédent affiche déjà un pic « atteint » avant que ce verre soit pris.
    return el && el.textContent.includes('Pic de la session') && el.textContent.includes('prévu à') ? el : null;
  }, { label: 'pic de session' });
  const badge = [...sec.querySelectorAll('[role="group"]')]
    .find((el) => /^Pic de la session : \d+ mg\/L, (prévu|atteint) à \d\d:\d\d$/.test(el.getAttribute('aria-label') || ''));
  assert.ok(badge, 'valeur + heure du pic');
  // Juste après un verre, le pic est encore À VENIR (absorption en cours).
  assert.ok(badge.textContent.includes('prévu à'), 'pic prévu');
});

test('prévision de session : masquable, le choix est mémorisé', async () => {
  const sec = () => ctx.q('[data-stats-section="projection"]');
  const radio = (name) => [...sec().querySelectorAll('[role="radio"]')].find((b) => b.textContent === name);
  assert.equal(radio('Affichée').getAttribute('aria-checked'), 'true');
  assert.ok(sec().textContent.includes('Rythme'));
  await ctx.act(async () => { ctx.click(radio('Masquée')); await ctx.sleep(150); });
  assert.ok(!sec().textContent.includes('Rythme'), 'estimations retirées');
  assert.ok(sec().querySelector('svg[role="img"]'), 'la courbe des boissons notées reste');
  await ctx.statsView('Général');
  await ctx.statsView('Alcoolémie');
  assert.equal(radio('Masquée').getAttribute('aria-checked'), 'true', 'choix gardé');
  await ctx.act(async () => { ctx.click(radio('Affichée')); await ctx.sleep(150); });
});

test('records de la période : un tap ouvre la session du record', async () => {
  await ctx.clickText(/^Tout$/, 350);
  const sec = ctx.q('[data-stats-section="sessions"]');
  await ctx.act(async () => {
    ctx.click([...sec.querySelectorAll('[role="radio"]')].find((b) => b.textContent === 'Records'));
    await ctx.sleep(200);
  });
  const rec = [...sec.querySelectorAll('button')]
    .find((b) => /^Statistiques de la session /.test(b.getAttribute('aria-label') || ''));
  assert.ok(rec, 'record cliquable');
  await ctx.act(async () => { ctx.click(rec); await ctx.sleep(400); });
  const page = await ctx.waitFor(() => ctx.qa('[role="dialog"]')
    .find((d) => /^Session /.test(d.getAttribute('aria-label') || '')), { label: 'page de la session du record' });
  await ctx.act(async () => {
    ctx.click([...page.querySelectorAll('[role="tab"]')].find((b) => b.textContent === 'Boissons'));
    await ctx.sleep(200);
  });
  assert.ok(page.textContent.includes('Pic test'), 'la session du record (boisson du pic)');
  await ctx.act(async () => {
    ctx.click([...page.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Retour'));
    await ctx.sleep(400);
  });
  await ctx.clickText(/^Semaine$/, 350);
});

test('alcoolémie — deux délais, heures et message du niveau sous la jauge', async () => {
  await ctx.clickAria(/Voir le détail de mon taux/, 350);
  const section = ctx.q('[data-stats-section="bac"]');
  const text = section.textContent;
  assert.match(text, /Sobriété.*Conduite \(<500\)/);
  assert.ok(ctx.window.BAC_LEVELS.some(l => text.includes(l.text)));
  assert.match(text, /ne suffit pas pour décider de conduire/);
  assert.doesNotMatch(text, /Profil incomplet/);
  const labels = [...section.querySelectorAll('div')].filter(el =>
    !el.childElementCount && ['Sobriété', 'Conduite (<500)'].includes(el.textContent));
  assert.equal(labels.length, 2);
  for (const label of labels) {
    assert.match(label.parentElement.parentElement.lastElementChild.textContent, /^(→ \d\d:\d\d|—)$/);
  }
});
