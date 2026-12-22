// ── VERROU DES FORMULES ────────────────────────────────────────────
// Ce fichier GÈLE les méthodes de calcul de l'onglet Stats : constantes
// physiologiques, formule d'éthanol, moteur Widmark (sessions + prévision)
// et helpers de sections, via des valeurs en or capturées sur des scénarios
// fixes. Si un test échoue ici, une formule a changé : c'est soit un bug à
// corriger, soit un changement VOULU — auquel cas mettre à jour ce fichier
// ET le gel textuel de static-checks.test.js dans le même commit
// (cf. CLAUDE.md § « Formules gelées »).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { installStubs, loadDist } = require('./helpers/stub-globals');

installStubs();
loadDist('shared', 'data', 'bac-engine', 'stats-map', 'companions', 'stats');

const {
  // shared
  toCl, ethanolGrams, drinkAlcoholGrams, ETHANOL_DENSITY_G_PER_ML,
  ETHANOL_KCAL_PER_G, ethanolKcal,
  localDate, localTime,
  // stats — moteur BAC
  computeBACSessions, computeBacForecast, computeBacOverTime, widmarkR,
  bacR, watsonTBW, ageAt, bacElimRate, simulateBac, birthdayToday,
  BAC_BETA0, BAC_KA_FASTED, BAC_KA_SNACK, BAC_KA_MEAL, SNACK_EFFECT_H, MEAL_EFFECT_H,
  BAC_KM, BAC_CREF, BAC_SOBER, BLOOD_WATER, BAC_STEP_MS, DRINK_MAX_OPEN_H, SESSION_MIN_TAIL_H,
  BAC_LEGAL_LIMIT, BAC_RECORD_MIN,
  DEFAULT_WEIGHT_KG, bacLevel, BAC_LEVELS,
  // stats — helpers de sections
  peakIndex, drinkNameKey, meanSessionBac, sessionGapStats,
  soberDaysInRange, pctBourreAllTime, isPricedDrink, computeSpendingSummary,
  inPeriods,
  // calibration (cahier v4 § 5)
  calibrationFromData, studentT95, breathToBlood, BREATH_UNITS,
  CALIB_MIN_AFTER_DRINK_H, CALIB_MIN_AFTER_MEAL_H, CALIB_MIN_BAC, CALIB_MIN_POINTS, CALIB_MIN_SPAN_H,
  CALIB_SLOPE_MIN, CALIB_SLOPE_MAX, BETA_CALIB_MIN, BETA_CALIB_MAX,
} = global;

const FROZEN = 'FORMULE GELÉE (CLAUDE.md § Formules gelées) — changement interdit sans mise à jour délibérée des deux verrous';
const closeTo = (a, b, eps = 1e-9) =>
  assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b} (±${eps}) — ${FROZEN}`);

const mk = (d, qty, unit, abv, extra = {}) => ({
  name: 'Test', quantity: qty, unit, alcoholContent: abv,
  date: localDate(d), time: localTime(d), ...extra,
});

// ── Constantes physiologiques ──────────────────────────────────────

test('gel — constantes du modèle v4 (Watson/Widmark, absorption, élimination, seuils)', () => {
  // Cahier des charges v4 § 1 : β0 = 100 mg/L/h (pessimiste), k_a selon
  // l'estomac, traîne de Michaelis-Menten, « sobre » < 50 mg/L.
  assert.equal(BAC_BETA0, 100, FROZEN);
  assert.equal(BAC_KA_FASTED, 7, FROZEN);
  assert.equal(BAC_KA_SNACK, 4, FROZEN);
  assert.equal(BAC_KA_MEAL, 2, FROZEN);
  assert.equal(SNACK_EFFECT_H, 1.5, FROZEN);
  assert.equal(MEAL_EFFECT_H, 3, FROZEN);
  assert.equal(BAC_KM, 100, FROZEN);
  assert.equal(BAC_CREF, 500, FROZEN);
  assert.equal(BAC_SOBER, 50, FROZEN);
  assert.equal(BLOOD_WATER, 0.8, FROZEN);
  assert.equal(BAC_STEP_MS, 60_000, FROZEN);
  assert.equal(DRINK_MAX_OPEN_H, 4, FROZEN);
  assert.equal(SESSION_MIN_TAIL_H, 0.5, FROZEN);
  assert.equal(BAC_LEGAL_LIMIT, 500, FROZEN);        // 0,5 g/L en mg/L
  assert.equal(BAC_RECORD_MIN, 200, FROZEN);
  assert.equal(DEFAULT_WEIGHT_KG, 70, FROZEN);
  assert.equal(ETHANOL_DENSITY_G_PER_ML, 0.789, FROZEN);
  assert.equal(ETHANOL_KCAL_PER_G, 7, FROZEN);
  assert.equal(widmarkR('male'), 0.68, FROZEN);
  assert.equal(widmarkR('female'), 0.55, FROZEN);
  assert.equal(widmarkR(undefined), 0.68, `genre inconnu → homme (repli Widmark) — ${FROZEN}`);
});

test('gel — Watson : TBW, r = TBW/(0,8·m), âge à la date de la boisson', () => {
  const at = new Date(2026, 5, 1).getTime();
  // Exemples du cahier des charges § 1.2.
  closeTo(watsonTBW('male', 30, 180, 75), 44.1392, 1e-9);
  closeTo(bacR({ weight: 75, gender: 'male', birthDate: '1996-01-01', height: 180 }, at), 44.1392 / 60, 1e-9);
  closeTo(bacR({ weight: 60, gender: 'female', birthDate: '1996-01-01', height: 165 }, at), 30.3375 / 48, 1e-9);
  // Genre non précisé → équation femme.
  closeTo(bacR({ weight: 60, birthDate: '1996-01-01', height: 165 }, at), 30.3375 / 48, 1e-9);
  // Profil incomplet → repli Widmark.
  assert.equal(bacR({ weight: 75, gender: 'male', height: 180 }, at), 0.68);
  assert.equal(bacR({ weight: 75, gender: 'female', birthDate: '1996-01-01' }, at), 0.55);
  // L'âge est celui de la boisson : 29 ans la veille de ses 30 ans.
  assert.equal(ageAt('1996-06-02', at), 29);
  assert.equal(ageAt('1996-06-01', at), 30);
  assert.equal(ageAt('2030-01-01', at), null, 'naissance future : invalide');
});

test('gel — élimination : β plafond, traîne de Michaelis-Menten calée sur C_réf', () => {
  assert.equal(bacElimRate(0), 0);
  assert.equal(bacElimRate(BAC_CREF), BAC_BETA0, 'β exactement à C_réf');
  assert.equal(bacElimRate(1500), BAC_BETA0, 'jamais plus rapide que β');
  closeTo(bacElimRate(50), (100 * 600 / 500) * 50 / 150, 1e-12); // 40 mg/L/h
  assert.equal(bacElimRate(50, 100, false), 100, 'ordre zéro sans traîne');
});

test('gel — calories de l’éthanol (7 kcal/g, sans arrondi intermédiaire)', () => {
  // 0 % → 0 kcal ; degré manquant → 0 kcal.
  assert.equal(ethanolKcal([{ quantity: 33, unit: 'cL', alcoholContent: 0 }]), 0, FROZEN);
  assert.equal(ethanolKcal([{ quantity: 33, unit: 'cL' }]), 0, FROZEN);
  // Exactement 10 g d'éthanol : 10 / (10 × 0,40 × 0,789) cL à 40 %.
  const tenGrams = { quantity: 10 / (10 * 0.4 * 0.789), unit: 'cL', alcoholContent: 40 };
  closeTo(drinkAlcoholGrams(tenGrams), 10);
  closeTo(ethanolKcal([tenGrams]), 70);
  // Somme : 25 cL à 5 % (69,0375 kcal) + 2 × 4 cL à 40 % (88,368 kcal) + un 0 %
  // → 245,7735 kcal, affiché 246. Arrondir chaque verre d'abord donnerait 245.
  const drinks = [
    { quantity: 25, unit: 'cL', alcoholContent: 5 },
    { quantity: 4, unit: 'cL', alcoholContent: 40 },
    { quantity: 4, unit: 'cL', alcoholContent: 40 },
    { quantity: 25, unit: 'cL', alcoholContent: 0 },
  ];
  closeTo(ethanolKcal(drinks), 245.7735);
  assert.equal(Math.round(ethanolKcal(drinks)), 246, FROZEN);
  assert.equal(ethanolKcal([]), 0, FROZEN);
});

test('gel — conversions de volume (toCl)', () => {
  assert.equal(toCl(1, 'EcoCup'), 25, FROZEN);
  assert.equal(toCl(2, 'ecocup'), 50, `insensible à la casse — ${FROZEN}`);
  assert.equal(toCl(0.5, 'L'), 50, FROZEN);
  assert.equal(toCl(330, 'mL'), 33, FROZEN);
  assert.equal(toCl(25, 'cL'), 25, FROZEN);
  assert.equal(toCl(25, undefined), 25, `défaut = cL — ${FROZEN}`);
});

test('gel — grammes d\'alcool pur (volCl ×10 ×°/100 ×0,789)', () => {
  assert.equal(ethanolGrams(50, 5), 19.725, FROZEN);
  closeTo(ethanolGrams(33, 5), 13.0185);
  assert.equal(ethanolGrams(50, 0), 0, FROZEN);
  assert.equal(ethanolGrams(50, null), 0, `degré absent → 0 g — ${FROZEN}`);
  closeTo(drinkAlcoholGrams({ quantity: 1, unit: 'EcoCup', alcoholContent: 5 }),
    ethanolGrams(25, 5));
});

// ── Moteur : solution analytique et continuité avec l'ancien modèle ─

test('gel — une boisson bolus : écart à la solution analytique < 1 mg/L', () => {
  // Ordre zéro (sans traîne) : C(t) = D·(1 − e^{−k t}) − β t tant que C > 0.
  const H = 3600_000, D = 300;
  const its = [{ start: 0, endA: 0, endB: 0, endMax: 0, dose: D, drink: null }];
  let maxErr = 0;
  simulateBac(its, {
    mm: false, until: 5 * H,
    onSample: (t, c) => {
      const h = t / H;
      const an = Math.max(0, D * (1 - Math.exp(-BAC_KA_FASTED * h)) - BAC_BETA0 * h);
      if (an > 0) maxErr = Math.max(maxErr, Math.abs(an - c));
    },
  });
  assert.ok(maxErr < 1, `écart ${maxErr} mg/L — ${FROZEN}`);
});

test('gel — continuité : k_a = 7, β = 150, sans traîne ≈ ancien moteur (< 5 % du pic)', () => {
  const d = new Date(2026, 0, 10, 20, 0);
  const one = computeBACSessions([mk(d, 50, 'cL', 5)], 70, 'male', { beta: 150, mm: false })[0];
  const oldPeak = (19.725 * 1000) / (70 * 0.68) - 150 * 0.5; // ancienne absorption linéaire 30 min
  assert.ok(Math.abs(one.peakBac - oldPeak) / oldPeak < 0.05, `${one.peakBac} vs ${oldPeak}`);
  const three = computeBACSessions([
    mk(new Date(2026, 0, 10, 20, 0), 50, 'cL', 5),
    mk(new Date(2026, 0, 10, 21, 0), 10, 'cL', 24),
    mk(new Date(2026, 0, 10, 22, 30), 33, 'cL', 8.5),
  ], 60, 'female', { beta: 150, mm: false })[0];
  const oldThree = 1392.1954545454546; // valeur en or de l'ancien moteur (3.52.1)
  assert.ok(Math.abs(three.peakBac - oldThree) / oldThree < 0.05, `${three.peakBac} vs ${oldThree}`);
});

// ── Session scriptée à 3 verres (valeurs en or, modèle v4) ─────────
// Scénario fixe : 10 janv. 2026, femme 60 kg — bière 50 cL 5 % à 20:00,
// négroni 10 cL 24 % à 21:00, IPA 33 cL 8,5 % à 22:30.

const THREE = () => [
  mk(new Date(2026, 0, 10, 20, 0), 50, 'cL', 5),
  mk(new Date(2026, 0, 10, 21, 0), 10, 'cL', 24),
  mk(new Date(2026, 0, 10, 22, 30), 33, 'cL', 8.5),
];

test('gel — session 3 verres : grammes, pic, durée, taux moyen', () => {
  const sessions = computeBACSessions(THREE(), 60, 'female');
  assert.equal(sessions.length, 1, `un seul épisode — ${FROZEN}`);
  const s = sessions[0];
  closeTo(s.grams, 60.79245, 1e-6);
  closeTo(s.peakBac, 1526.70925097875, 1e-6);
  closeTo((s.peakTs - s.startTs) / 3600_000, 3.05, 1e-9);
  // Fin = retour sous BAC_SOBER, estomac vide.
  closeTo((s.endTs - s.startTs) / 3600_000, 19.133333333333333, 1e-9);
  closeTo(s.avgBac, 767.2380198722635, 1e-6);
  assert.equal(s.startTs, new Date(2026, 0, 10, 20, 0).getTime());
  assert.equal(s.startBac, 0);
});

test('gel — même session avec Watson (née le 1er janv. 1996, 165 cm) : pic plus bas', () => {
  const s = computeBACSessions(THREE(), 60, 'female', { birthDate: '1996-01-01', height: 165 })[0];
  closeTo(s.peakBac, 1291.8687591361156, 1e-6);
  closeTo((s.endTs - s.startTs) / 3600_000, 16.766666666666666, 1e-9);
});

// ── Prévision de session (valeurs en or) ───────────────────────────
// Scénario fixe : session passée (2 bières le 3 janv.) + session en cours
// (2 bières 20:00 / 20:30), maintenant = 20:40, taux courant du moteur.

test('gel — computeBacForecast : peak moyen, ETA, continuité à t=0', () => {
  const past = [
    mk(new Date(2026, 0, 3, 20, 0), 50, 'cL', 5),
    mk(new Date(2026, 0, 3, 21, 0), 50, 'cL', 5),
  ];
  const ongoing = [
    mk(new Date(2026, 0, 10, 20, 0), 50, 'cL', 5),
    mk(new Date(2026, 0, 10, 20, 30), 50, 'cL', 5),
  ];
  const all = computeBACSessions([...past, ...ongoing], 70, 'male');
  assert.equal(all.length, 2);
  const nowMs = new Date(2026, 0, 10, 20, 40).getTime();
  const cur = computeBacOverTime([...past, ...ongoing], 70, 'male', { nowMs });
  assert.equal(cur.current, 637);
  const fc = computeBacForecast(cur.current, all, 70, 'male', nowMs, cur.points.filter(p => p.t >= 0));
  closeTo(fc.meanPeakBac, 677.7122213948636, 1e-6);
  // Regelé (2026-12) : 2 verres en 30 min tiennent 1 h, soit 39,45 g/h et
  // non 59 ; arrêt à la durée moyenne des sessions au moins aussi longues.
  closeTo(fc.currentRateGph, 39.45, 1e-9);
  closeTo(fc.etaPeakHours, 0.0667, 1e-9);
  assert.equal(fc.projectedPoints[0].t, 0);
  assert.equal(fc.projectedPoints[0].bac, 637, `continuité à t=0 — ${FROZEN}`);
  const maxBac = Math.max(...fc.projectedPoints.map(p => p.bac));
  closeTo(maxBac, 968.1316717859714, 1e-6);
  assert.equal(fc.truncated, false);
  assert.equal(fc.projectedPoints.length, 668);
});

test('gel — calibration : constantes, unités, quantile de Student', () => {
  assert.deepEqual([CALIB_MIN_AFTER_DRINK_H, CALIB_MIN_AFTER_MEAL_H, CALIB_MIN_BAC, CALIB_MIN_POINTS, CALIB_MIN_SPAN_H],
    [0.75, 1.5, 200, 3, 1], FROZEN);
  assert.deepEqual([CALIB_SLOPE_MIN, CALIB_SLOPE_MAX, BETA_CALIB_MIN, BETA_CALIB_MAX], [50, 300, 80, 250], FROZEN);
  assert.deepEqual(Object.fromEntries(Object.entries(BREATH_UNITS).map(([k, u]) => [k, u.factor])),
    { air_mgl: 2000, blood_gl: 1000, permille: 1055, pct: 10000 }, FROZEN);
  closeTo(breathToBlood(0.25, 'air_mgl'), 500);
  closeTo(studentT95(2), 2.920);
  closeTo(studentT95(30), 1.697);
  closeTo(studentT95(1e9), 1.6448536269514722, 1e-6);
});

test('gel — calibration : une série de 4 mesures → β̂ = 142, borne basse 95 %', () => {
  const base = new Date('2026-06-10T20:00').getTime();
  const drinks = [{ name: 'B', quantity: 50, unit: 'cL', alcoholContent: 8, date: '2026-06-10', time: '20:00',
    endedAt: new Date(base + 30 * 60e3).toISOString() }];
  const ev = (h, v) => ({ id: h, type: 'breath', at: new Date(base + h * 3600e3).toISOString(), value: v, unit: 'blood_gl' });
  const { calibration: c } = calibrationFromData([ev(1.5, 0.8), ev(2, 0.73), ev(2.5, 0.65), ev(3, 0.59)], drinks);
  closeTo(c.betaHat, 142);
  closeTo(c.se, 5.291502622129181);
  assert.equal(c.nu, 2);
  closeTo(c.beta, 142 - 2.920 * 5.291502622129181);
  assert.deepEqual([c.nights, c.points], [1, 4]);
});

test('gel — anniversaire : jour J, 29 février → 28 février hors année bissextile', () => {
  assert.equal(birthdayToday('1999-12-20', new Date(2026, 11, 20)), 27);
  assert.equal(birthdayToday('1999-12-20', new Date(2026, 11, 21)), null);
  assert.equal(birthdayToday('2000-02-29', new Date(2027, 1, 28)), 27);
  assert.equal(birthdayToday('2000-02-29', new Date(2028, 1, 28)), null);
  assert.equal(birthdayToday('2000-02-29', new Date(2028, 1, 29)), 28);
  assert.equal(birthdayToday('', new Date(2026, 11, 20)), null);
});

// ── Niveaux BAC (messages « never change ») ────────────────────────

test('gel — bacLevel : bornes et messages verbatim', () => {
  assert.equal(bacLevel(0).cls, 'caution');
  assert.equal(bacLevel(500).cls, 'caution');
  assert.equal(bacLevel(501).cls, 'warning');
  assert.equal(bacLevel(1000).cls, 'warning');
  assert.equal(bacLevel(1999).cls, 'warning');
  assert.equal(bacLevel(2000).cls, 'danger');
  assert.equal(bacLevel(2999).cls, 'danger');
  assert.equal(bacLevel(3000).cls, 'danger');
  assert.equal(bacLevel(99999).cls, 'danger');
  assert.deepEqual(BAC_LEVELS.map(l => l.text), [
    'OK GARMIN, trouve mes clés de voiture',
    'On nage dans le lac du BDC ?',
    '1 millions de bières svp',
    'Brieuc t\'abuses',
    'Y a qu\'une personne pour arriver ici',
  ], `messages BAC_LEVELS verbatim — ${FROZEN}`);
  // Version anglaise (cahier v4 § 7, D7) : gelée elle aussi.
  setLang('en');
  try {
    assert.deepEqual(BAC_LEVELS.map(l => l.text), [
      'OK GARMIN, find my car keys',
      'Fancy a swim in the BDC lake?',
      '1 million beers please',
      'Brieuc, you’re overdoing it',
      'Only one person could make it this far',
    ], `messages BAC_LEVELS (en) verbatim — ${FROZEN}`);
  } finally { setLang('fr'); }
});

// ── Helpers de sections (extraits pour être testables) ─────────────

test('peakIndex — null quand tout est à zéro, sinon index du max', () => {
  assert.equal(peakIndex([0, 0, 0]), null);
  assert.equal(peakIndex([]), null);
  assert.equal(peakIndex(null), null);
  assert.equal(peakIndex([1, 3, 2]), 1);
  assert.equal(peakIndex([5]), 0);
  assert.equal(peakIndex([2, 2, 1]), 0, 'premier max en cas d\'égalité');
});

test('drinkNameKey — trim + lowercase (aligné familyKey/ratingKey)', () => {
  assert.equal(drinkNameKey('  PilsNer '), 'pilsner');
  assert.equal(drinkNameKey(null), '');
  assert.equal(drinkNameKey(''), '');
});

test('meanSessionBac — moyenne des taux intra-session, null si vide', () => {
  assert.equal(meanSessionBac([{ avgBac: 100 }, { avgBac: 200 }, { avgBac: 0 }]), 150);
  assert.equal(meanSessionBac([]), null);
  assert.equal(meanSessionBac(null), null);
  assert.equal(meanSessionBac([{ avgBac: 0 }]), null);
});

test('sessionGapStats — durée moyenne (h) et écart moyen par paire (jours)', () => {
  const H = 3600_000;
  const empty = sessionGapStats([]);
  assert.equal(empty.avgDurationH, 0);
  assert.equal(empty.meanGapDays, 0);
  const one = sessionGapStats([{ startTs: 0, endTs: 2 * H }]);
  assert.equal(one.avgDurationH, 2);
  assert.equal(one.meanGapDays, 0);
  const three = sessionGapStats([
    { startTs: 0, endTs: 2 * H },
    { startTs: 26 * H, endTs: 27 * H },
    { startTs: 50 * H, endTs: 54 * H },
  ]);
  closeTo(three.avgDurationH, 7 / 3);
  closeTo(three.meanGapDays, 23.5 / 24); // (24 h + 23 h) / 2
});

test('soberDaysInRange — jours sans alcool, clamp au présent', () => {
  const range = { start: new Date(2026, 0, 5), end: new Date(2026, 0, 11) };
  const drinks = [
    { date: '2026-01-06', alcoholContent: 5 }, { date: '2026-01-09', alcoholContent: 7 },
    { date: '2026-01-06', alcoholContent: 0 }, { date: '2026-01-07', alcoholContent: '0' },
  ];
  assert.equal(soberDaysInRange(drinks, range), 5);
  assert.equal(soberDaysInRange(drinks, range, new Date(2026, 0, 8)), 3); // 5,7,8
  assert.equal(soberDaysInRange(drinks, range, new Date(2026, 0, 1)), 0); // clamp avant le début
  assert.equal(soberDaysInRange([], range), 7);
});

test('pctBourreAllTime — part de temps bourré depuis la première boisson', () => {
  const H = 3600_000;
  assert.equal(pctBourreAllTime([{ startTs: 0, endTs: H }], 0, 4 * H), 25);
  // La session en cours est tronquée à « maintenant ».
  assert.equal(pctBourreAllTime([{ startTs: 0, endTs: 10 * H }], 0, 2 * H), 100);
  assert.equal(pctBourreAllTime([], 0, 4 * H), 0);
  assert.equal(pctBourreAllTime([{ startTs: 0, endTs: H }], null, 4 * H), 0);
});

test('computeSpendingSummary — total / moyenne / par catégorie (prix saisis seulement)', () => {
  const drinks = [
    { price: 3.5, category: 'Bière' },
    { price: 12, category: 'Cocktail' },
    { price: 4.5, category: 'Bière' },
    { price: null, category: 'Bière' },
    { price: 'abc', category: 'Vin' },
    { category: 'Vin' },
  ];
  const s = computeSpendingSummary(drinks);
  assert.equal(s.total, 20);
  assert.equal(s.count, 3);
  closeTo(s.avg, 20 / 3);
  assert.deepEqual(s.byCat, [
    { name: 'Cocktail', total: 12, count: 1 },
    { name: 'Bière', total: 8, count: 2 },
  ]);
  const empty = computeSpendingSummary([]);
  assert.equal(empty.total, 0);
  assert.equal(empty.avg, null);
  assert.deepEqual(empty.byCat, []);
  assert.equal(isPricedDrink({ price: 0 }), true, 'un prix de 0 € est un prix saisi');
  assert.equal(isPricedDrink({ price: null }), false);
});

test('inPeriods — gate de pertinence par période', () => {
  assert.equal(inPeriods('week', ['week', 'month']), true);
  assert.equal(inPeriods('today', ['week', 'month']), false);
});
