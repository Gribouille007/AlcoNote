// Wrapped (proto/wrapped.jsx) : constructeurs purs des cartes + mise en page
// de l'image exportée. Données fictives, horloge fixe.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { installStubs, loadDist } = require('./helpers/stub-globals');

installStubs();
loadDist('shared', 'data', 'stats-charts', 'bac-engine', 'stats-map', 'companions', 'stats', 'wrapped');

const {
  buildWrapped, wrappedRange, buildFavoriteCard, buildDiscoveriesCard, buildBudgetCard,
  placeZoneLabel, buildPlacesCard, buildHabitsCard, buildSoberCard, soberRuns,
  topDrinksByName, defaultExportCards, maskWrappedCard, wrapPosterText, layoutWrappedPoster,
  wrappedFileName, WRAPPED_STYLE, computeBACSessions,
} = global;

const NOW = new Date(2026, 11, 20, 15, 0); // 20 décembre 2026
let uid = 0;
const drink = (date, o = {}) => ({
  id: ++uid, uid: `uid-${uid}`, name: 'Jupiler', category: 'Bière', quantity: 25, unit: 'cL',
  alcoholContent: 5.2, date, time: '21:00', ...o,
});
const card = (w, id) => w.cards.find(c => c.id === id);
// Mesure factice : 0,55 em par caractère.
const measure = (text, font) => String(text).length * Number(/(\d+)px/.exec(font)[1]) * 0.55;

test('période vide : une seule carte, qui le dit', () => {
  const w = buildWrapped({ allDrinks: [drink('2026-10-02')], period: 'month', anchor: new Date(2026, 10, 5), now: NOW });
  assert.equal(w.empty, true);
  assert.deepEqual(w.cards.map(c => c.id), ['intro']);
  assert.equal(w.cards[0].figure, '0');
  assert.match(w.cards[0].lines[0], /Aucune boisson/);
  assert.equal(w.label, 'Novembre 2026');
});

test('aucune boisson du tout : pas de plantage', () => {
  const w = buildWrapped({ allDrinks: [], period: 'year', anchor: NOW, now: NOW });
  assert.deepEqual(w.cards.map(c => c.id), ['intro']);
});

test('période incomplète : bornes observées et phrase de portée', () => {
  const r = wrappedRange('month', NOW, '2026-01-01', NOW);
  assert.equal(r.running, true);
  assert.equal(r.observed.end.getDate(), 20);
  const w = buildWrapped({ allDrinks: [drink('2026-11-02'), drink('2026-12-05')], period: 'month', anchor: NOW, now: NOW });
  assert.match(w.cards[0].note, /^Période en cours : bilan du 1er décembre au 20 décembre/);
  const late = buildWrapped({ allDrinks: [drink('2026-12-05')], period: 'month', anchor: NOW, now: NOW });
  assert.match(late.cards[0].note, /Journal commencé le 5 décembre, période en cours/);
  // Journal commencé pendant une période passée.
  const w2 = buildWrapped({ allDrinks: [drink('2026-03-12')], period: 'month', anchor: new Date(2026, 2, 1), now: NOW });
  assert.match(w2.cards[0].note, /Journal commencé le 12 mars/);
  const past = buildWrapped({ allDrinks: [drink('2026-01-01'), drink('2026-03-12')], period: 'month', anchor: new Date(2026, 2, 1), now: NOW });
  assert.equal(past.cards[0].note, null);
});

test('boisson favorite : concorde avec Top boissons, variantes, épingles', () => {
  const ds = [
    drink('2026-12-01'), drink('2026-12-02', { name: 'jupiler ', quantity: 12.5 }), drink('2026-12-03'),
    drink('2026-12-03', { name: 'Orval', alcoholContent: 6.2 }),
  ];
  const c = buildFavoriteCard(ds, []);
  assert.equal(c.title, topDrinksByName(ds)[0].name);
  assert.equal(c.figure, '3');
  assert.equal(c.rows.length, 2, 'deux variantes (25 cL / 12,5 cL)');
  assert.match(c.rows[1].label, /^12,5 cL/);
  assert.match(c.lines.join(' '), /2 variantes/);
  assert.match(c.note, /favoris épinglés n’entrent pas/);
  assert.doesNotMatch(c.lines.join(' '), /aussi partie/);
  const pinned = buildFavoriteCard(ds, ['jupiler::25::cl::5.2']);
  assert.match(pinned.lines.join(' '), /aussi partie de tes favoris épinglés/);
  // Une épingle sur une autre boisson ne change pas le gagnant.
  assert.equal(buildFavoriteCard(ds, ['orval::33::cl::6.2']).title, 'Jupiler');
});

test('boisson favorite : ex æquo et nom long', () => {
  const long = 'Bière de saison brassée à l’ancienne par la brasserie du village d’à côté';
  const ds = [drink('2026-12-01', { name: long }), drink('2026-12-02'), drink('2026-12-03', { name: long }), drink('2026-12-04')];
  const c = buildFavoriteCard(ds, []);
  assert.equal(c.title, 'Ex æquo');
  assert.equal(c.figure, '2');
  assert.deepEqual(c.rows.map(r => r.label).sort(), ['Jupiler', long].sort());
  assert.equal(buildFavoriteCard([drink('2026-12-01', { name: long })], []).title, long, 'nom complet dans le modèle');
  assert.equal(buildFavoriteCard([], []), null);
});

test('découvertes : première saisie connue, casse/accents, import antérieur', () => {
  const range = { start: new Date(2026, 11, 1), end: new Date(2026, 11, 31) };
  const all = [
    drink('2026-12-03', { name: 'Rosé de Provence' }),
    drink('2026-12-09', { name: 'ROSE DE PROVENCE ' }),     // même boisson
    drink('2026-12-10', { name: 'Chimay Bleue' }),
    // Importé APRÈS (id plus grand) mais daté avant : Chimay n'est pas une découverte.
    drink('2025-06-01', { name: 'chimay bleue' }),
    drink('2026-12-12', { name: 'Orval' }),
  ];
  const c = buildDiscoveriesCard(all, range);
  assert.equal(c.figure, '2');
  assert.deepEqual(c.rows.map(r => r.label), ['Rosé de Provence', 'Orval']);
  assert.match(c.lines[0], /Première saisie connue/);
  assert.equal(buildDiscoveriesCard([drink('2025-06-01')], range), null, 'masquée sans découverte');
});

test('budget : prix saisis, prix de référence non comptés, gratuites, aucun prix', () => {
  const ds = [
    drink('2026-12-01', { price: 3.5 }),
    drink('2026-12-02', { price: 4, priceIsCustom: true }),   // tarif personnel
    drink('2026-12-03', { price: 0 }),                        // gratuite
    drink('2026-12-04'),                                      // famille avec prix de réf. en setting : pas de prix sur l'entrée
  ];
  const c = buildBudgetCard(ds);
  assert.equal(c.figure, '7,5 €');
  const row = (l) => c.rows.find(r => r.label === l).value;
  assert.equal(row('Sans prix'), '1');
  assert.equal(row('Gratuites'), '1');
  assert.equal(row('Entrées tarifées'), '3');
  assert.match(c.lines[0], /1 entrée sans prix n’est pas comptée/);
  const none = buildBudgetCard([drink('2026-12-01'), drink('2026-12-02')]);
  assert.equal(none.figure, null);
  assert.equal(none.title, 'Aucun prix saisi');
  assert.equal(none.rows.find(r => r.label === 'Sans prix').value, '2');
});

test('lieux : ville seulement, positions proches, refus, sans localisation', () => {
  assert.equal(placeZoneLabel('12 Rue de la Station, Louvain-la-Neuve'), 'Louvain-la-Neuve');
  assert.equal(placeZoneLabel('Rue de la Station'), null, 'une rue seule n’est pas une zone');
  assert.equal(placeZoneLabel('Bar, 12, Rue X, Ville, Brabant, 1348, Belgique'), null);
  const loc = (lat, lng, address = null) => ({ location: { latitude: lat, longitude: lng, address } });
  const ds = [
    drink('2026-12-01', loc(50.6681, 4.6118, '3 Grand-Place, Louvain-la-Neuve')),
    drink('2026-12-02', loc(50.6702, 4.6150, '8 Rue des Wallons, Louvain-la-Neuve')),
    drink('2026-12-03', loc(50.6690, 4.6130)),               // hors ligne : sans libellé, à 100 m
    drink('2026-12-04', loc(50.8467, 4.3525, '1 Grand-Place, Bruxelles')),
    drink('2026-12-05', loc(48.85, 2.35)),                    // loin, sans libellé
    drink('2026-12-06'),                                       // refus de permission : pas de lieu
  ];
  const c = buildPlacesCard(ds);
  assert.equal(c.title, 'Louvain-la-Neuve');
  assert.deepEqual(c.rows.map(r => [r.label, r.value]), [['Louvain-la-Neuve', '3×'], ['Bruxelles', '1×']]);
  assert.match(c.note, /1 position sans nom de ville/);
  const txt = JSON.stringify(c);
  assert.doesNotMatch(txt, /Rue|Grand-Place|50\.6|4\.61|48\.85/, 'ni adresse ni coordonnées');
  assert.equal(buildPlacesCard([drink('2026-12-01'), drink('2026-12-02', loc(50.6, 4.6))]), null);
});

test('évolution année : mois complets, historique court, départ à zéro', () => {
  const now = new Date(2026, 11, 20);
  // Journal commencé en septembre : la série démarre en septembre.
  const ds = [drink('2026-09-10'), drink('2026-10-02'), drink('2026-10-03'), drink('2026-11-05'), drink('2026-12-01')];
  const w = buildWrapped({ allDrinks: ds, period: 'year', anchor: now, now });
  const c = card(w, 'habits');
  assert.deepEqual(c.bars.data.map(b => b.label), ['Sep', 'Oct', 'Nov', 'Déc']);
  // Septembre entamé (journal commencé le 10) et décembre en cours : ni départ ni arrivée.
  assert.match(c.rows[0].label, /octobre 2026/);
  assert.match(c.rows[1].label, /novembre 2026/);
  const g = 25 * 10 * 5.2 / 100 * 0.789; // g d'une Jupiler 25 cL
  assert.equal(c.rows[0].value, `${Math.round(2 * g)} g`);
  assert.equal(c.rows[1].value, `${Math.round(g)} g`);
  assert.equal(c.figure, '−52 %', '% sur les valeurs affichées (21 → 10 g)');
  // Départ à zéro : pas de pourcentage.
  const z = buildWrapped({ allDrinks: [drink('2026-01-15', { alcoholContent: 0 }), drink('2026-11-01')], period: 'year', anchor: new Date(2026, 5, 1), now });
  const cz = card(z, 'habits');
  assert.equal(cz.figure, null);
  assert.match(cz.lines.join(' '), /Départ à 0 g/);
  assert.equal(cz.bars.unit, 'g');
});

test('évolution mois : semaines, moins de deux complètes', () => {
  const now = new Date(2026, 11, 9); // mardi 9 décembre : S1 (1–6) entamée, S2 en cours
  const w = buildWrapped({ allDrinks: [drink('2026-11-01'), drink('2026-12-02'), drink('2026-12-08')], period: 'month', anchor: now, now });
  const c = card(w, 'habits');
  assert.deepEqual(c.bars.data.map(b => b.label), ['S1', 'S2']);
  assert.equal(c.rows.length, 0);
  assert.match(c.lines[0], /Pas encore deux semaines complètes/);
});

test('jours sans alcool : 0 %, journée mixte, 31 décembre, période en cours', () => {
  const now = new Date(2027, 0, 10);
  const dec = [
    drink('2026-12-01'),
    drink('2026-12-02', { alcoholContent: 0 }),               // 0 % : jour sans alcool
    drink('2026-12-03', { alcoholContent: 0 }), drink('2026-12-03'), // mixte : jour avec alcool
    drink('2026-12-10'), drink('2027-01-05'),
  ];
  const w = buildWrapped({ allDrinks: dec, period: 'month', anchor: new Date(2026, 11, 1), now });
  const c = card(w, 'sober');
  assert.equal(c.figure, String(31 - 3));
  // La plus longue suite traverse le 31 décembre : coupée au bord de la période.
  assert.equal(c.rows.find(r => r.label === 'Plus longue suite sans alcool').value, '21 j');
  assert.match(c.lines[0], /11 décembre au 31 décembre/);
  assert.match(c.note, /pas un jour sobre confirmé/);
  // Janvier en cours : de 1er au 10 seulement.
  const r = soberRuns(dec, { start: new Date(2027, 0, 1), end: new Date(2027, 0, 10) });
  assert.equal(r.total, 10);
  assert.equal(r.withAlcohol, 1);
  assert.equal(r.best.len, 5);
});

test('ordre et sessions de l’ouverture', () => {
  const ds = [drink('2026-12-05'), drink('2026-12-05', { time: '22:00' })];
  const w = buildWrapped({ allDrinks: ds, period: 'month', anchor: NOW, now: NOW, allSessions: computeBACSessions(ds) });
  assert.deepEqual(w.cards.map(c => c.id), ['intro', 'favorite', 'discoveries', 'habits', 'sober', 'budget']);
  assert.equal(w.cards[0].rows.find(r => r.label === 'Sessions').value, '1');
});

test('export : lieux exclus par défaut, montant masquable, aucun identifiant ni coordonnée', () => {
  const ds = [
    drink('2026-12-01', { price: 12.5, location: { latitude: 50.6681, longitude: 4.6118, address: '3 Grand-Place, Louvain-la-Neuve' } }),
    drink('2026-12-02', { name: 'Bière au nom vraiment très très long qui ne tient pas sur une ligne', price: 3 }),
  ];
  const w = buildWrapped({ allDrinks: ds, period: 'month', anchor: NOW, now: NOW });
  const ids = defaultExportCards(w);
  assert.ok(!ids.includes('places'));
  assert.ok(ids.includes('budget'));
  const texts = (l) => l.ops.filter(o => o.t === 'text').map(o => o.text).join('\n');
  const plain = layoutWrappedPoster(w, { cardIds: ids, measure });
  assert.match(texts(plain), /15,5 €/);
  assert.doesNotMatch(texts(plain), /Louvain|uid-|50\.66|4\.61/);
  const masked = layoutWrappedPoster(w, { cardIds: ids, hideAmount: true, measure });
  assert.doesNotMatch(texts(masked), /15,5 €|7,75 €/);
  assert.match(texts(masked), /Montant masqué/);
  const withPlaces = layoutWrappedPoster(w, { cardIds: [...ids, 'places'], measure });
  assert.match(texts(withPlaces), /Louvain-la-Neuve/);
  assert.doesNotMatch(texts(withPlaces), /Grand-Place|50\.66/);
  // Aucun texte ne déborde de l'image ; image verticale.
  const W = WRAPPED_STYLE.export.width;
  for (const o of plain.ops.filter(op => op.t === 'text' && op.align === 'left')) {
    assert.ok(o.x + measure(o.text, o.font) <= W - WRAPPED_STYLE.export.pad + 1, `déborde : ${o.text}`);
  }
  assert.ok(plain.height > plain.width);
  assert.equal(wrappedFileName(w), 'alconote-wrapped-2026-12.png');
  // Sans la carte d'ouverture, l'en-tête porte la période ; avec, pas de doublon.
  assert.equal((texts(plain).match(/Décembre 2026/g) || []).length, 1);
  const noIntro = layoutWrappedPoster(w, { cardIds: ['favorite'], measure });
  assert.match(texts(noIntro), /ALCONOTE WRAPPED\nDécembre 2026/);
});

test('export : découpe de texte avec accents et ellipse', () => {
  const lines = wrapPosterText('Été à Bruxelles, dégustation prolongée', '400 20px x', 120, measure, 2);
  assert.equal(lines.length, 2);
  assert.ok(lines[1].endsWith('…'));
  for (const l of lines) assert.ok(measure(l, '400 20px x') <= 120);
  assert.deepEqual(wrapPosterText('Court', '400 20px x', 500, measure), ['Court']);
  const hard = wrapPosterText('Supercalifragilisticexpialidocious', '400 20px x', 100, measure);
  assert.ok(hard.length > 1 && hard.every(l => measure(l, '400 20px x') <= 100));
  assert.equal(maskWrappedCard({ id: 'x', figure: '3' }, { hideAmount: true }).figure, '3');
  // Budget sans aucun prix : rien à masquer, pas de « Montant masqué » contradictoire.
  assert.equal(maskWrappedCard({ id: 'budget', sensitive: 'amount', figure: null, title: 'Aucun prix saisi' }, { hideAmount: true }).figure, null);
});

test('story 9:16 : chaque carte, synthèse et période vide gardent les marges', () => {
  const drinks = [drink('2026-01-01'), drink('2026-06-08', {
    name: 'Été'.repeat(42), price: 99, location: { latitude: 50, longitude: 4, address: 'Namur' },
  })];
  for (const allDrinks of [drinks, []]) {
    const w = buildWrapped({ allDrinks, period: 'year', anchor: NOW, now: NOW });
    const ids = w.cards.map(c => c.id);
    for (const cardIds of [ids, ...ids.map(id => [id]), ids.slice(0, 2)]) {
      const { width, height, ops } = layoutWrappedPoster(w, { cardIds, measure, hideAmount: true });
      assert.deepEqual([width, height], [1080, 1920]);
      for (const op of ops.filter(o => o.t === 'text')) {
        const size = measure(op.text, op.font);
        const left = op.x - (op.align === 'right' ? size : op.align === 'center' ? size / 2 : 0);
        assert.ok(left >= 0 && left + size <= width, op.text);
        assert.ok(op.y >= 120 && op.y <= height - 120, op.text);
        assert.doesNotMatch(op.text, /99 €/);
      }
    }
  }
});

test('série de stories : ordre du journal, récap limité à la sélection, aucun doublon', () => {
  const w = { cards: ['intro', 'favorite', 'budget', 'places'].map(id => ({ id, kicker: id })) };
  const series = global.wrappedStories(w, ['budget', 'intro', 'favorite']);
  assert.deepEqual(series.map(s => s.id), ['intro', 'favorite', 'budget', 'recap']);
  assert.deepEqual(series.map(s => s.cardIds), [['intro'], ['favorite'], ['budget'], ['intro', 'favorite', 'budget']]);
  assert.deepEqual(global.wrappedStories(w, []), []);
  assert.equal(global.wrappedStories(w, ['budget']).length, 1);
});

test('Wrapped en anglais : durées en jours et semaines sans abréviation française', () => {
  const { I18N } = global;
  const lang = I18N.lang;
  I18N.lang = 'en';
  try {
    const w = buildWrapped({ allDrinks: [drink('2026-12-02'), drink('2026-12-03'), drink('2026-12-12')], period: 'month', anchor: NOW, now: NOW });
    const shown = [...card(w, 'sober').rows.map(r => r.value), ...card(w, 'habits').bars.data.map(b => b.label)];
    assert.ok(shown.length > 5);
    assert.deepEqual(shown.filter(s => /\d j$|^S\d/.test(s)), []);
  } finally { I18N.lang = lang; }
});
