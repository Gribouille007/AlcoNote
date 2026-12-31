// Logique stats/BAC de proto/stats.jsx : périodes, agrégats, moteur Widmark
// (sessions + courbe temps réel), streaks, formatage de durées.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { installStubs, loadDist } = require('./helpers/stub-globals');

installStubs();
loadDist('shared', 'data', 'bac-engine', 'stats-map', 'companions', 'stats');

const {
  getPeriodRange, shiftAnchor, periodLabel, filterDrinksInRange,
  aggregateGeneral, computeBACSessions, pctBourreAllTime, computeBacOverTime, computeBacForecast,
  computeBourreTime, computeStreak, computeStreakRecord, fmtBourreTime, fmtDurationHM,
  computeMonthlyTrends, computeRollingDaily, computeSessionDurationBuckets,
  bucketDailyAlcohol, buildCalendarModel, heatmapScaleMax, calendarCellTitle,
  buildSessionList, buildSessionPeakHistogram,
  buildCumulativeComparison, bucketDrinks, periodBuckets, sessionsForRange, elapsedDays, comparisonRange,
  BAC_BETA0, BAC_SOBER, SESSION_MIN_TAIL_H, BAC_LEGAL_LIMIT, DEFAULT_WEIGHT_KG, widmarkR,
  simulateBac, buildIntakes,
  localDate, localTime, drinkAlcoholGrams, FORECAST_MAX_RATE_GPH, FORECAST_MIN_ELAPSED_H,
} = global;

const HOUR = 3600_000;
const ymd = (d) => [d.getFullYear(), d.getMonth(), d.getDate()];

// ── Périodes ───────────────────────────────────────────────────────

test('getPeriodRange — today / week (lundi) / month / year / school / all', () => {
  // today : start = end = minuit de l'ancre.
  const t = getPeriodRange('today', new Date(2026, 5, 9, 15, 30));
  assert.deepEqual(ymd(t.start), [2026, 5, 9]);
  assert.deepEqual(ymd(t.end), [2026, 5, 9]);
  assert.equal(t.start.getHours(), 0);

  // week : commence le lundi — y compris quand l'ancre est un dimanche.
  const wSun = getPeriodRange('week', new Date(2026, 5, 7)); // dimanche 7 juin
  assert.deepEqual(ymd(wSun.start), [2026, 5, 1], 'dimanche → lundi précédent');
  assert.deepEqual(ymd(wSun.end), [2026, 5, 7]);
  const wTue = getPeriodRange('week', new Date(2026, 5, 9)); // mardi 9 juin
  assert.deepEqual(ymd(wTue.start), [2026, 5, 8]);
  assert.deepEqual(ymd(wTue.end), [2026, 5, 14]);

  // month : 1er → dernier jour.
  const m = getPeriodRange('month', new Date(2026, 5, 9));
  assert.deepEqual(ymd(m.start), [2026, 5, 1]);
  assert.deepEqual(ymd(m.end), [2026, 5, 30]);

  // year.
  const y = getPeriodRange('year', new Date(2026, 5, 9));
  assert.deepEqual(ymd(y.start), [2026, 0, 1]);
  assert.deepEqual(ymd(y.end), [2026, 11, 31]);

  // school : des deux côtés du pivot septembre.
  const sJune = getPeriodRange('school', new Date(2026, 5, 9)); // juin → année 2025-2026
  assert.deepEqual(ymd(sJune.start), [2025, 8, 1]);
  assert.deepEqual(ymd(sJune.end), [2026, 7, 31]);
  const sOct = getPeriodRange('school', new Date(2026, 9, 1)); // octobre → année 2026-2027
  assert.deepEqual(ymd(sOct.start), [2026, 8, 1]);
  assert.deepEqual(ymd(sOct.end), [2027, 7, 31]);

  // all : démarre en 2000.
  const all = getPeriodRange('all', new Date(2026, 5, 9));
  assert.deepEqual(ymd(all.start), [2000, 0, 1]);
});

test('shiftAnchor — ±1 par période, sans débordement de jour (régression)', () => {
  assert.deepEqual(ymd(shiftAnchor('today', new Date(2026, 5, 9), 1)), [2026, 5, 10]);
  assert.deepEqual(ymd(shiftAnchor('week', new Date(2026, 5, 9), -1)), [2026, 5, 2]);
  assert.deepEqual(ymd(shiftAnchor('month', new Date(2026, 5, 9), 1)), [2026, 6, 9]);
  assert.deepEqual(ymd(shiftAnchor('year', new Date(2026, 5, 9), 1)), [2027, 5, 9]);
  assert.deepEqual(ymd(shiftAnchor('school', new Date(2026, 5, 9), 1)), [2027, 5, 9]);
  assert.deepEqual(ymd(shiftAnchor('all', new Date(2026, 5, 9), 1)), [2026, 5, 9]);
  // RÉGRESSION : 31 janvier +1 mois doit donner février (jour clampé),
  // pas le 3 mars (sinon « mois suivant » saute février).
  assert.deepEqual(ymd(shiftAnchor('month', new Date(2026, 0, 31), 1)), [2026, 1, 28]);
  assert.deepEqual(ymd(shiftAnchor('month', new Date(2026, 2, 31), -1)), [2026, 1, 28]);
  // 29 février + 1 an → 28 février (pas le 1er mars).
  assert.deepEqual(ymd(shiftAnchor('year', new Date(2024, 1, 29), 1)), [2025, 1, 28]);
});

test('periodLabel — libellés français', () => {
  assert.equal(periodLabel('today', new Date(2026, 5, 9)), 'Mardi 9 juin');
  assert.equal(periodLabel('week', new Date(2026, 5, 9)), '8 – 14 juin 2026');
  assert.equal(periodLabel('month', new Date(2026, 5, 9)), 'Juin 2026');
  assert.equal(periodLabel('year', new Date(2026, 5, 9)), '2026');
  assert.equal(periodLabel('school', new Date(2026, 5, 9)), 'Année 2025-2026');
  assert.equal(periodLabel('all', new Date(2026, 5, 9)), 'Depuis le début');
});

test('filterDrinksInRange — bornes ISO inclusives', () => {
  const drinks = [
    { date: '2026-06-01' }, { date: '2026-06-09' }, { date: '2026-06-15' },
  ];
  const r = filterDrinksInRange(drinks, new Date(2026, 5, 1), new Date(2026, 5, 9));
  assert.deepEqual(r.map((d) => d.date), ['2026-06-01', '2026-06-09']);
});

// ── Agrégats généraux ──────────────────────────────────────────────

test('aggregateGeneral — totaux + histogrammes, catégories canonicalisées', () => {
  const drinks = [
    { name: 'Chouffe', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 8, date: '2026-06-08', time: '20:30' },
    // RÉGRESSION : « Bière » avec espace final doit replier dans la même clé.
    { name: 'chouffe', category: 'Bière ', quantity: 0.5, unit: 'L', alcoholContent: 8, date: '2026-06-09', time: '21:15' },
    { name: 'Spritz', category: undefined, quantity: 1, unit: 'EcoCup', alcoholContent: 11, date: 'invalid', time: 'xx:yy' },
  ];
  const s = aggregateGeneral(drinks);
  assert.equal(s.count, 3);
  assert.equal(s.volumeCl, 33 + 50 + 25);
  assert.equal(s.uniqueCount, 2, 'noms insensibles à la casse');
  assert.deepEqual(Object.keys(s.byCategory).sort(), ['Autre', 'Bière']);
  assert.equal(s.byCategory['Bière'], 2, 'graphies repliées (canonicalCat)');
  assert.equal(s.byCategory['Autre'], 1, 'catégorie absente → Autre');
  assert.equal(s.byHour[20], 1);
  assert.equal(s.byHour[21], 1);
  assert.equal(s.byHour.reduce((a, b) => a + b, 0), 2, 'heure malformée ignorée');
  assert.equal(s.byDow.reduce((a, b) => a + b, 0), 2, 'date invalide ignorée');
  assert.equal(s.byDow[1], 1, 'lundi 8 juin');
  assert.equal(s.byDow[2], 1, 'mardi 9 juin');
  const empty = aggregateGeneral([]);
  assert.equal(empty.count, 0);
  assert.equal(empty.volumeCl, 0);
});

// ── Moteur Widmark : sessions ──────────────────────────────────────

// 1 bière 50 cL à 5 % pour 70 kg homme : 19,725 g d'alcool pur,
// pic théorique P = 19725 / (70 × 0,68) ≈ 414,39 mg/L.
const beer = (date, time, extra = {}) => ({
  name: 'Pils', category: 'Bière', quantity: 50, unit: 'cL', alcoholContent: 5, date, time, ...extra,
});
const P = (19.725 * 1000) / (70 * 0.68);

test('computeBACSessions — pic, fin de session et bornes', () => {
  const sessions = computeBACSessions([beer('2026-06-01', '20:00')], 70, 'male');
  assert.equal(sessions.length, 1);
  const s = sessions[0];
  const t0 = new Date('2026-06-01T20:00').getTime();
  assert.equal(s.startTs, t0);
  // Absorption du 1er ordre (k_a = 7) : pic sous la dose totale P, à moins
  // de 40 min, et au-dessus de P − β·(fenêtre d'absorption).
  assert.ok(s.peakBac < P && s.peakBac > P - BAC_BETA0 * 0.75, `peakBac ${s.peakBac}`);
  assert.ok(s.peakTs > t0 && s.peakTs - t0 <= 40 * 60_000);
  // Fin = retour sous BAC_SOBER ; la traîne MM est plus lente que β : au plus
  // tôt (pic − seuil)/β après le pic.
  assert.ok(s.endTs >= s.peakTs + ((s.peakBac - BAC_SOBER) / BAC_BETA0) * HOUR);
  assert.ok(s.endTs - t0 < 8 * HOUR);
  assert.ok(s.avgBac > 0 && s.avgBac < s.peakBac, 'moyenne entre 0 et le pic');
  assert.ok(Math.abs(s.grams - 19.725) < 1e-9);
  assert.equal(s.drinks.length, 1);
  assert.match(s.id, /^sess::/);
});

test('computeBACSessions — 2 boissons espacées de 12 h → 2 sessions', () => {
  const sessions = computeBACSessions(
    [beer('2026-06-01', '20:00'), beer('2026-06-02', '08:00')], 70, 'male'
  );
  assert.equal(sessions.length, 2);
  assert.ok(sessions[0].endTs < sessions[1].startTs, 'la 1re session se clôt avant la 2e');
});

test('computeBACSessions — femme (r=0.55) > homme, entrées invalides exclues', () => {
  const m = computeBACSessions([beer('2026-06-01', '20:00')], 70, 'male')[0];
  const f = computeBACSessions([beer('2026-06-01', '20:00')], 70, 'female')[0];
  assert.ok(f.peakBac > m.peakBac, 'facteur de distribution plus faible → pic plus haut');
  assert.equal(widmarkR('female'), 0.55);
  assert.equal(widmarkR('male'), 0.68);
  assert.deepEqual(computeBACSessions([], 70, 'male'), []);
  assert.deepEqual(computeBACSessions([{ name: 'X', quantity: 33 }], 70, 'male'), [],
    'sans date/heure → exclu');
});

test('computeBACSessions — une boisson sans alcool à jeun ouvre une session « légère » qui n’avale pas la suivante', () => {
  // Bug historique : la boisson à 0 % ouvrait une session jamais refermée
  // (taux bloqué à 0), qui absorbait la vraie session 4 jours plus tard.
  // Puis : elle était écartée (« Hors session ») — bug signalé, une bière
  // sans alcool est bien une session (légère, taux resté à 0).
  const zero = { ...beer('2026-06-01', '20:00'), name: 'Sans alcool', alcoholContent: 0 };
  const sessions = computeBACSessions([zero, beer('2026-06-05', '21:00')], 70, 'male');
  assert.equal(sessions.length, 2, 'session légère + vraie session');
  const [l, s] = sessions;
  assert.equal(l.light, true);
  assert.equal(l.peakBac, 0);
  assert.equal(l.drinks.length, 1);
  assert.equal(l.startTs, new Date('2026-06-01T20:00').getTime());
  assert.equal(l.endTs - l.startTs, SESSION_MIN_TAIL_H * HOUR, 'reste ouverte 30 min');
  assert.equal(s.light, false);
  assert.equal(s.startTs, new Date('2026-06-05T21:00').getTime());
  assert.equal(s.drinks.length, 1);
  assert.ok(s.endTs - s.startTs < 8 * HOUR, 'durée d’une soirée, pas de 4 jours');
  // Seule : une session légère.
  const alone = computeBACSessions([zero], 70, 'male');
  assert.equal(alone.length, 1);
  assert.equal(alone[0].light, true);
  // Pendant une session : rattachée à cette session.
  const during = { ...zero, time: '20:20' };
  const inSess = computeBACSessions([beer('2026-06-01', '20:00'), during], 70, 'male');
  assert.equal(inSess.length, 1);
  assert.equal(inSess[0].drinks.length, 2);
  assert.equal(inSess[0].light, false);
  // Deux sans-alcool à 20 min d’écart : UNE session légère (fenêtres jointes).
  const two = computeBACSessions([zero, { ...zero, time: '20:20' }], 70, 'male');
  assert.equal(two.length, 1);
  assert.equal(two[0].drinks.length, 2);
  assert.equal(two[0].endTs, new Date('2026-06-01T20:50').getTime());
});

test('computeBACSessions — boisson trop faible pour dépasser l’élimination : session légère', () => {
  // 25 cL à 0,5 % : pic ≈ 20,7 mg/L, absorbé à 41 mg/L/h < 150 → taux à 0.
  const light = { name: 'Panaché', category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 0.5,
    date: '2026-06-01', time: '19:00' };
  const sessions = computeBACSessions([light, beer('2026-06-02', '21:00')], 70, 'male');
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].light, true);
  assert.equal(sessions[0].drinks.length, 1);
  assert.ok(sessions[0].grams > 0, 'ses grammes restent comptés');
  assert.equal(sessions[1].startTs, new Date('2026-06-02T21:00').getTime());
  assert.equal(sessions.filter(s => !s.light).length, 1);
  // Jamais dans le temps « bourré » (taux resté à 0).
  const range = { start: new Date('2026-06-01T00:00'), end: new Date('2026-06-02T00:00') };
  assert.equal(computeBourreTime([sessions[0]], range), 0);
  assert.equal(pctBourreAllTime([sessions[0]], sessions[0].startTs, sessions[0].startTs + 10 * HOUR), 0);
});

test('computeBACSessions — courbe : du début à la fin, pic inclus, aire cohérente', () => {
  const sessions = computeBACSessions(
    [beer('2026-06-01', '20:00'), beer('2026-06-01', '20:45'), beer('2026-06-01', '22:00')], 70, 'male');
  assert.equal(sessions.length, 1);
  const s = sessions[0];
  const c = s.curve;
  assert.ok(c.length >= 4);
  assert.equal(c[0].ts, s.startTs);
  assert.ok(c[0].bac < 1e-6, 'démarre à 0');
  assert.equal(c[c.length - 1].ts, s.endTs);
  assert.ok(c[c.length - 1].bac < BAC_SOBER, 'finit sous le seuil « sobre »');
  for (let i = 1; i < c.length; i++) assert.ok(c[i].ts > c[i - 1].ts, 'ts strictement croissants');
  const top = c.reduce((a, b) => (b.bac > a.bac ? b : a));
  assert.ok(Math.abs(top.bac - s.peakBac) < 1e-9, 'le pic est un point de la courbe');
  assert.equal(top.ts, s.peakTs);
  // Courbe décimée (un point / 5 min) : son aire reste à 1 % de l'intégrale.
  let area = 0;
  for (let i = 1; i < c.length; i++) area += (c[i].bac + c[i - 1].bac) / 2 * (c[i].ts - c[i - 1].ts) / HOUR;
  assert.ok(Math.abs(area - s.area) / s.area < 0.01, `aire ${area} ≈ ${s.area}`);
});

// ── Moteur Widmark : courbe temps réel ─────────────────────────────

test('computeBacOverTime — pas d’élimination avant la 1re boisson, courbe bornée', () => {
  const now = Date.now();
  const twoHoursAgo = new Date(now - 2 * HOUR);
  const d = beer(localDate(twoHoursAgo), localTime(twoHoursAgo));
  const out = computeBacOverTime([d], 70, 'male', { nowMs: now });
  assert.equal(out.points[0].bac, 0, 'la courbe démarre à 0 à la 1re boisson');
  assert.ok(Math.abs(out.points[0].t + 2) < 0.02, 'la courbe démarre à la 1re boisson');
  const peakPt = out.points.reduce((a, b) => (b.bac > a.bac ? b : a));
  assert.ok(peakPt.t + 2 < 0.7 && peakPt.t > -2);
  // Même moteur que les sessions : le taux courant suit la courbe de session.
  const s = computeBACSessions([d], 70, 'male')[0];
  assert.ok(Math.abs(peakPt.bac - s.peakBac) < 2, `pic ${peakPt.bac} ≈ ${s.peakBac}`);
  assert.ok(out.current > 0 && out.current < s.peakBac);
  assert.ok(out.points[out.points.length - 1].t >= 0.5 - 1e-6);
  assert.ok(Math.abs(out.soberInH - (s.endTs - now) / HOUR) < 2 / 60, 'sobriété = fin de la session');
});

test('computeBacOverTime — lookback 48 h et boissons futures exclues', () => {
  // Fenêtre 48 h : une boisson à 50 h (hors fenêtre) ET une boisson future
  // sont toutes deux exclues → aucune donnée.
  const tooOld = new Date(Date.now() - 50 * HOUR);
  const future = new Date(Date.now() + 2 * HOUR);
  const out = computeBacOverTime(
    [beer(localDate(tooOld), localTime(tooOld)), beer(localDate(future), localTime(future))],
    70, 'male'
  );
  assert.equal(out.drinks.length, 0);
  assert.equal(out.current, 0);
  assert.deepEqual(out.points, []);
  const empty = computeBacOverTime([], 70, 'male');
  assert.equal(empty.current, 0);
  assert.deepEqual(empty.points, []);
});

test('computeBacOverTime — une session de plus de 48 h garde sa montée', () => {
  // Festival : un verre toutes les 2 h 30 pendant 3 jours, jamais sobre.
  const start = new Date(2026, 5, 18, 12).getTime();
  const all = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(start + i * 2.5 * HOUR);
    return beer(global.localDate(d), global.localTime(d), { quantity: 60, alcoholContent: 7 });
  });
  const now = start + 74 * HOUR;
  const [session, ...rest] = computeBACSessions(all, 70, 'male', { nowMs: now });
  assert.equal(rest.length, 0, 'une seule session');
  const live = computeBacOverTime(all, 70, 'male', { nowMs: now });
  assert.ok(Math.abs(live.points[0].t + 74) < 0.02, 'la courbe part du premier verre');
  assert.ok(Math.abs(live.current - global.curveBacAt(session.curve, now)) < 2);
});

test('session.curve — suit la simulation à la minute, même dans les montées', () => {
  const all = [beer('2026-06-20', '19:00'), beer('2026-06-20', '19:40'), beer('2026-06-20', '20:15'), beer('2026-06-20', '21:20')];
  const now = new Date(2026, 5, 20, 22).getTime();
  const [{ curve }] = computeBACSessions(all, 70, 'male', { nowMs: now });
  const { points } = computeBacOverTime(all, 70, 'male', { nowMs: now });
  const gap = Math.max(...points.filter(p => now + p.t * HOUR <= curve[curve.length - 1].ts)
    .map(p => Math.abs(p.bac - global.curveBacAt(curve, now + p.t * HOUR))));
  assert.ok(gap < 3, `écart max ${gap.toFixed(1)} mg/L`);
});

test('computeBacOverTime — lookback 48 h : une boisson à 30 h est incluse', () => {
  // À 30 h elle dépasserait l'ancienne fenêtre de 24 h ; avec 48 h elle est
  // bien prise en compte (drinks length = 1). Le taux courant est 0 (déjà
  // éliminée) mais la boisson reste comptée dans la fenêtre.
  const at30h = new Date(Date.now() - 30 * HOUR);
  const out = computeBacOverTime([beer(localDate(at30h), localTime(at30h))], 70, 'male');
  assert.equal(out.drinks.length, 1, 'boisson à 30 h incluse dans la fenêtre 48 h');
});

test('computeBacOverTime — poids/genre par défaut', () => {
  const oneHourAgo = new Date(Date.now() - 1 * HOUR);
  const d = beer(localDate(oneHourAgo), localTime(oneHourAgo));
  const def = computeBacOverTime([d], null, undefined); // → 70 kg homme
  const heavy = computeBacOverTime([d], 100, 'male');
  assert.ok(def.current > heavy.current, 'poids plus élevé → BAC plus bas');
  assert.equal(DEFAULT_WEIGHT_KG, 70);
});

// RÉGRESSION (clamp à zéro) : deux épisodes dans la fenêtre de 24 h. L'ancienne
// forme fermée `max(0, Σ absorbé − elim·(t − t_première))` continuait
// d'éliminer pendant le creux à zéro : la bière de la veille (−20 h) générait
// 20 h × 150 = 3000 mg/L de « dette » virtuelle et écrasait le taux du soir à 0.
test('computeBacOverTime — deux épisodes : l\'élimination s\'arrête à zéro', () => {
  const now = Date.now();
  const lastNight = new Date(now - 20 * HOUR);
  const oneHourAgo = new Date(now - 1 * HOUR);
  const old = beer(localDate(lastNight), localTime(lastNight));
  const fresh = beer(localDate(oneHourAgo), localTime(oneHourAgo));
  const out = computeBacOverTime([old, fresh], 70, 'male', { nowMs: now });
  const alone = computeBacOverTime([fresh], 70, 'male', { nowMs: now });
  // Le taux courant ne dépend QUE de l'épisode en cours (la veille est éliminée).
  assert.ok(alone.current > 200, 'précondition : l\'épisode du soir est bien actif');
  assert.equal(out.current, alone.current);
  assert.equal(out.drinks.length, 2, 'les deux boissons restent comptées');
  assert.ok(Math.abs(out.soberInH - alone.soberInH) < 1e-9);
  assert.equal(out.legalInH, 0, 'une bière ne dépasse jamais 500 mg/L');
  assert.ok(out.points[0].t > -1.5, `points[0].t ${out.points[0].t} > -1.5`);
  assert.equal(out.points[0].bac, 0, 'départ à zéro au début de l\'épisode');
});

// La sobriété intègre l'absorption EN COURS : juste après une boisson le taux
// va encore monter — l'ancienne division `current / élim` sous-estimait le
// temps de toute la montée restante.
test('computeBacOverTime — soberInH compte la montée d\'absorption restante', () => {
  const justNow = new Date(Date.now() - 6 * 60_000); // il y a ~6 min
  const d = beer(localDate(justNow), localTime(justNow));
  const out = computeBacOverTime([d], 70, 'male');
  const naive = out.current / BAC_BETA0;
  assert.ok(out.soberInH > naive + 0.3,
    `soberInH ${out.soberInH} doit dépasser largement la division naïve ${naive}`);
  // Retour sous le seuil = fin de session (à un pas près).
});

// legalInH : heures avant de repasser sous BAC_LEGAL_LIMIT (500 mg/L).
test('computeBacOverTime — legalInH au-dessus du seuil légal', () => {
  assert.equal(BAC_LEGAL_LIMIT, 500);
  const twoHoursAgo = new Date(Date.now() - 2 * HOUR);
  const d1 = beer(localDate(twoHoursAgo), localTime(twoHoursAgo));
  const d2 = beer(localDate(twoHoursAgo), localTime(twoHoursAgo));
  const out = computeBacOverTime([d1, d2], 70, 'male');
  assert.ok(out.current > BAC_LEGAL_LIMIT, 'précondition : au-dessus du seuil');
  // Au-dessus de C_réf l'élimination vaut exactement β : descente linéaire.
  assert.ok(Math.abs(out.legalInH - (out.current - BAC_LEGAL_LIMIT) / BAC_BETA0) < 0.03,
    `legalInH ${out.legalInH}`);
  // Sous C_réf, la traîne MM est plus lente que β : sobriété au plus tôt
  // (current − seuil)/β.
  assert.ok(out.soberInH >= (out.current - BAC_SOBER) / BAC_BETA0);
});

// Épisode terminé depuis longtemps : sobre, et la courbe n'étire plus une
// ligne plate de plusieurs heures jusqu'à « maintenant ».
test('computeBacOverTime — sobre depuis longtemps : courbe bornée à l\'épisode', () => {
  const tenHoursAgo = new Date(Date.now() - 10 * HOUR);
  const d = beer(localDate(tenHoursAgo), localTime(tenHoursAgo));
  const out = computeBacOverTime([d], 70, 'male');
  assert.equal(out.current, 0);
  assert.equal(out.soberInH, 0);
  assert.equal(out.legalInH, 0);
  const lastT = out.points[out.points.length - 1].t;
  assert.ok(lastT < 0, `la courbe s'arrête après l'épisode (${lastT}), pas à maintenant`);
  const s = computeBACSessions([d], 70, 'male')[0];
  assert.ok(Math.abs(lastT - ((s.endTs - Date.now()) / HOUR + 0.5)) < 0.05,
    '≈ 30 min après la fin de session');
});

// ── Temps bourré / streaks / formats ───────────────────────────────

test('computeBourreTime — clamp aux bornes de la période', () => {
  const sessions = [{ startTs: new Date(2026, 5, 8, 22).getTime(), endTs: new Date(2026, 5, 9, 2).getTime() }];
  // Période = le 8 juin uniquement (end à minuit, étendu à fin de journée).
  const range = { start: new Date(2026, 5, 8), end: new Date(2026, 5, 8) };
  assert.equal(computeBourreTime(sessions, range), 2 * HOUR, 'clampé à minuit (fin de journée du 8)');
  // Période couvrant tout → durée complète.
  const wide = { start: new Date(2026, 5, 1), end: new Date(2026, 5, 30) };
  assert.equal(computeBourreTime(sessions, wide), 4 * HOUR);
  assert.equal(computeBourreTime([], wide), 0);
  assert.equal(computeBourreTime(sessions, null), 0);
});

test('computeStreak — jours consécutifs, tolérance « hier »', () => {
  const today = new Date();
  const day = (n) => localDate(new Date(today.getTime() - n * 24 * HOUR));
  assert.equal(computeStreak([{ date: day(0), alcoholContent: 5 }, { date: day(1), alcoholContent: 5 }, { date: day(2), alcoholContent: 5 }]), 3);
  assert.equal(computeStreak([{ date: day(1), alcoholContent: 5 }]), 1, 'hier sans aujourd’hui → streak vivant');
  assert.equal(computeStreak([{ date: day(2), alcoholContent: 5 }]), 0, 'avant-hier seulement → cassé');
  assert.equal(computeStreak([]), 0);
});

// Un nouveau jour commence à minuit : un verre à 0 h 30 compte pour ce jour-là.
test('jour à minuit — streak, jours sobres et jours avec alcool', () => {
  const { alcoholDates, soberDaysInRange } = global;
  const night = [beer('2026-06-05', '23:59'), beer('2026-06-06', '00:00'), beer('2026-06-06', '01:00')];
  assert.deepEqual([...alcoholDates(night)], ['2026-06-05', '2026-06-06']);
  assert.equal(computeStreakRecord(night), 2);
  assert.equal(soberDaysInRange(night, { start: new Date(2026, 5, 1), end: new Date(2026, 5, 7) }), 5);
});

test('computeStreakRecord — plus longue série all-time, doublons dédupliqués', () => {
  const drinks = ['2026-01-01', '2026-01-02', '2026-01-02', '2026-01-05', '2026-01-06', '2026-01-07']
    .map((date) => ({ date, alcoholContent: 5 }));
  drinks.push({ date: '2026-01-04', alcoholContent: 0 });
  assert.equal(computeStreakRecord(drinks), 3);
  assert.equal(computeStreakRecord([{ date: '2026-01-01', alcoholContent: 5 }]), 1);
  assert.equal(computeStreakRecord([]), 0);
});

test('fmtBourreTime — unités lisibles et retenue des heures', () => {
  assert.equal(fmtBourreTime(0), '—');
  assert.equal(fmtBourreTime(-5), '—');
  assert.equal(fmtBourreTime(45 * 60_000), '45m');
  assert.equal(fmtBourreTime(125 * 60_000), '2h05');
  assert.equal(fmtBourreTime(2 * HOUR), '2h');
  assert.equal(fmtBourreTime(24 * HOUR), '1j');
  assert.equal(fmtBourreTime(25 * HOUR), '1j 1h');
  // 1j 23h45 : l'heure arrondie atteint 24 → retenue sur le jour.
  assert.equal(fmtBourreTime((47 * 60 + 45) * 60_000), '2j');
  const { I18N } = global, lang = I18N.lang;
  I18N.lang = 'en';
  try { assert.deepEqual([24, 25, 47.75].map((h) => fmtBourreTime(h * HOUR)), ['1d', '1d 1h', '2d']); } finally { I18N.lang = lang; }
});

test('drinkAlcoholGrams — cohérence avec le moteur BAC', () => {
  assert.ok(Math.abs(drinkAlcoholGrams(beer('2026-06-01', '20:00')) - 19.725) < 1e-9);
});

// ── Ordre des sections (registry + réorganisation) ─────────────────

test('normalizeSectionOrder — défaut, ids inconnus ignorés, nouveaux à leur place', () => {
  const { normalizeSectionOrder, DEFAULT_SECTION_ORDER } = global;
  // null / non-array → ordre par défaut complet.
  assert.deepEqual(normalizeSectionOrder(null), DEFAULT_SECTION_ORDER);
  assert.deepEqual(normalizeSectionOrder('garbage'), DEFAULT_SECTION_ORDER);

  // Permutation complète conservée telle quelle.
  const reversed = [...DEFAULT_SECTION_ORDER].reverse();
  assert.deepEqual(normalizeSectionOrder(reversed), reversed);

  // Id inconnu (section supprimée d'une vieille version) → ignoré ;
  // ids manquants (nouvelles sections) → juste après leur voisine par défaut.
  const norm = normalizeSectionOrder(['bac', 'ghost-section', 'general']);
  assert.deepEqual(norm.filter((id) => id === 'bac' || id === 'general'), ['bac', 'general'], 'choix conservé');
  assert.equal(norm[norm.indexOf('bac') + 1], 'projection', 'nouvelle section à côté de l’Alcoolémie');
  assert.equal(norm.length, DEFAULT_SECTION_ORDER.length, 'rien de perdu, rien de doublé');
  for (const id of DEFAULT_SECTION_ORDER) assert.ok(norm.includes(id), `id ${id} présent`);
});

test('reorderWithin — réordonner une vue ne déplace pas les sections des autres', () => {
  const { reorderWithin } = global;
  assert.deepEqual(reorderWithin(['a', 'x', 'b', 'y', 'c'], ['c', 'a', 'b']), ['c', 'x', 'a', 'y', 'b']);
});

test('moveInArray — déplacement immuable + bornes', () => {
  const { moveInArray } = global;
  const a = ['a', 'b', 'c', 'd'];
  assert.deepEqual(moveInArray(a, 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveInArray(a, 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(a, ['a', 'b', 'c', 'd'], 'source intacte');
  assert.equal(moveInArray(a, 1, 1), a, 'no-op → même référence');
  assert.equal(moveInArray(a, -1, 2), a, 'from hors bornes → no-op');
  assert.equal(moveInArray(a, 0, 9), a, 'to hors bornes → no-op');
});

test('dragTargetIndex — arrondi à la ligne la plus proche, clamp', () => {
  const { dragTargetIndex } = global;
  const STEP = 56, N = 9;
  assert.equal(dragTargetIndex(3, 0, STEP, N), 3, 'dy nul → même index');
  assert.equal(dragTargetIndex(3, STEP * 0.6, STEP, N), 4, '+0.6 ligne → suivante');
  assert.equal(dragTargetIndex(3, -STEP * 1.4, STEP, N), 2, '−1.4 ligne → arrondi −1');
  assert.equal(dragTargetIndex(0, -500, STEP, N), 0, 'clamp haut');
  assert.equal(dragTargetIndex(8, 500, STEP, N), 8, 'clamp bas');
});

// ── fmtDurationHM (formateur unique des contextes BAC) ──────────────

test('fmtDurationHM — "—" si ≤ 0, arrondi minute, pas de "h60"', () => {
  assert.equal(fmtDurationHM(0), '—');
  assert.equal(fmtDurationHM(-1), '—');
  assert.equal(fmtDurationHM(2 + 16 / 60), '2h16');
  assert.equal(fmtDurationHM(3.999), '4h00', '3.999 h → 4h00 (pas 3h60)');
  assert.equal(fmtDurationHM(1), '1h00');
});

// ── ETA d'horloge (heure cible sous Sobriété/Conduite) ──────────────

test('ETA horloge = localTime(now + soberInH) — cohérence sobriété', () => {
  // Une bière maintenant → soberInH > 0 ; l'heure cible doit correspondre à
  // localTime(now + soberInH h) à la minute près.
  const now = new Date();
  const d = beer(localDate(now), localTime(now));
  const out = computeBacOverTime([d], 70, 'male');
  assert.ok(out.soberInH > 0, 'pas encore sobre');
  const eta = new Date(Date.now() + out.soberInH * HOUR);
  // Reconstruit comme le composant : localTime(new Date(now + h*3600_000)).
  assert.equal(localTime(eta).length, 5, 'format HH:MM');
});

// ── computeBourreTime — clamp sur la période ────────────────────────

test('computeBourreTime — clamp aux bornes + session hors plage = 0', () => {
  const range = { start: new Date(2026, 5, 8, 0, 0, 0), end: new Date(2026, 5, 8, 0, 0, 0) };
  const dayStart = range.start.getTime();
  // Session entièrement le lendemain (hors plage, même avec +24 h de marge) → 0.
  const far = [{ startTs: dayStart + 3 * 24 * HOUR, endTs: dayStart + 3 * 24 * HOUR + HOUR }];
  assert.equal(computeBourreTime(far, range), 0, 'session hors plage → 0');
  // Session à cheval sur le début : seule la partie dans la plage compte.
  const straddle = [{ startTs: dayStart - HOUR, endTs: dayStart + HOUR }];
  assert.equal(computeBourreTime(straddle, range), HOUR, 'partie avant le début exclue');
  assert.equal(computeBourreTime([], range), 0, 'pas de session → 0');
  assert.equal(computeBourreTime(null, range), 0, 'sessions null → 0');
  // Session en cours : la queue pas encore vécue ne compte pas.
  assert.equal(computeBourreTime(straddle, range, straddle[0].endTs - HOUR / 2), HOUR / 2, 'borné à maintenant');
});

// ── DST : un jour de changement d'heure garde minuit + bon index ────

test('getPeriodRange — jour de changement d’heure (DST) : start à minuit', () => {
  // Dernier dimanche d'octobre 2026 (recul d'heure en Europe) = 25 oct.
  const dst = new Date(2026, 9, 25, 12, 0);
  const r = getPeriodRange('today', dst);
  assert.equal(r.start.getHours(), 0, 'start ramené à minuit local malgré la journée de 25 h');
  assert.deepEqual(ymd(r.start), [2026, 9, 25]);
});

test('changement d’heure à Bruxelles : ni jour perdu, ni verre perdu', () => {
  const tz = process.env.TZ;
  process.env.TZ = 'Europe/Brussels';
  try {
    assert.equal(new Date(2026, 2, 30) - new Date(2026, 2, 29), 23 * HOUR, 'fuseau bien appliqué');
    // Mars 2026 perd une heure le 29, octobre en gagne une le 25.
    for (const [month, day] of [[2, 29], [9, 25]]) {
      const range = getPeriodRange('month', new Date(2026, month, day, 12));
      const iso = (d) => localDate(new Date(2026, month, d));
      const drinks = [beer(iso(day), '00:10'), beer(iso(day), '02:30'), beer(iso(day), '23:50'), beer(iso(day + 1), '00:10'), beer(iso(31), '23:59')];
      assert.equal(elapsedDays(range, new Date(2026, month + 1, 15)), 31);
      const perDay = bucketDrinks(drinks, 'month', range, () => 1).data.map(b => b.v);
      assert.equal(perDay.length, 31);
      assert.deepEqual([perDay[day - 1], perDay[day], perDay[30]], [3, 1, 1]);
      const cum = buildCumulativeComparison(drinks, [], range, null, 'count', new Date(2026, month + 1, 15)).cur;
      assert.deepEqual([cum[day - 2], cum[day - 1], cum[day], cum[30]], [0, 3, 4, 5]);
      const one = getPeriodRange('today', new Date(2026, month, day, 12));
      const hours = bucketDrinks(drinks.slice(0, 3), 'today', one, () => 1).data;
      assert.equal(hours.length, 24);
      assert.equal(hours.reduce((s, b) => s + b.v, 0), 3);
    }
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
});

// ── Barres d'une période ────────────────────────────────────────────

test('periodBuckets — la période entière, à la bonne granularité', () => {
  const on = (period, d) => periodBuckets(period, getPeriodRange(period, d));
  const june = new Date(2026, 5, 9);
  const shape = (p) => [on(p, june).buckets.length, on(p, june).unitLabel];
  assert.deepEqual(shape('today'), [24, 'par heure']);
  assert.deepEqual(shape('week'), [7, 'par jour']);
  assert.deepEqual(shape('month'), [30, 'par jour']);
  assert.deepEqual(shape('year'), [12, 'par mois']);
  assert.deepEqual(shape('school'), [12, 'par mois']);
  // Les barres se touchent : aucune minute perdue ni comptée deux fois.
  for (const p of ['today', 'week', 'month', 'year', 'school']) {
    const { buckets } = on(p, june);
    for (let i = 1; i < buckets.length; i++) assert.equal(buckets[i].start, buckets[i - 1].end, p);
  }
  // « Tout » : jours, mois puis années selon la durée du journal.
  const all = (a) => periodBuckets('all', { start: a, end: new Date(2026, 5, 9) });
  assert.equal(all(new Date(2026, 4, 20)).buckets.length, 21);
  assert.equal(all(new Date(2025, 5, 1)).buckets.length, 13);
  assert.deepEqual(all(new Date(2023, 0, 1)).buckets.map(b => b.label), ['2023', '2024', '2025', '2026']);
});

test('bucketDrinks — somme par barre et par catégorie, la plus grosse d’abord', () => {
  const priced = [
    { date: '2026-06-09', time: '18:30', price: 3, category: 'Vin' },
    { date: '2026-06-09', time: '18:45', price: 2, category: 'Bière' },
    { date: '2026-06-09', time: '20:00', price: 5, category: 'Bière' },
    { date: '2026-06-10', time: '00:30', price: 9, category: 'Bière' }, // lendemain
  ];
  const { data, cats } = bucketDrinks(priced, 'today', getPeriodRange('today', new Date(2026, 5, 9)), d => d.price);
  assert.deepEqual(cats, ['Bière', 'Vin']);
  assert.equal(data[18].v, 5);
  assert.deepEqual(data[18].parts, [{ name: 'Bière', v: 2 }, { name: 'Vin', v: 3 }]);
  assert.equal(data[20].v, 5);
  assert.equal(data.reduce((x, d) => x + d.v, 0), 10, 'le verre du lendemain est hors période');
});

test('measureBuckets — la somme des barres égale la tuile, pour chaque mesure', () => {
  const { measureBuckets, GENERAL_MEASURES } = global;
  const now = new Date(2026, 5, 20, 12).getTime();
  const all = [beer('2026-05-31', '23:30'), beer('2026-06-01', '00:15'), beer('2026-06-05', '21:00'), beer('2026-06-05', '22:00')];
  const range = getPeriodRange('month', new Date(2026, 5, 9));
  const drinks = filterDrinksInRange(all, range.start, range.end);
  const allSessions = computeBACSessions(all, 70, 'male');
  const sessions = sessionsForRange(allSessions, range);
  const agg = aggregateGeneral(drinks);
  const want = {
    count: agg.count, grams: agg.grams, volume: agg.volumeCl / 100, kcal: agg.grams * 7,
    sessions: sessions.length, bourre: computeBourreTime(allSessions, range, now) / HOUR,
  };
  for (const m of GENERAL_MEASURES) {
    const { data } = measureBuckets(m, { period: 'month', range, drinks, sessions, allSessions, nowMs: now });
    const sum = data.reduce((x, d) => x + d.v, 0);
    assert.ok(Math.abs(sum - want[m.id]) < 1e-6, `${m.id} : barres ${sum}, tuile ${want[m.id]}`);
  }
});

test('categoryTotals / topSessionsByPeak — totaux par catégorie, records', () => {
  const { categoryTotals, topSessionsByPeak } = global;
  const [b, v] = categoryTotals([
    beer('2026-06-01', '20:00', { price: 3 }), beer('2026-06-02', '20:00'),
    { name: 'Rouge', category: 'Vin', quantity: 100, unit: 'mL', alcoholContent: 12, date: '2026-06-02', time: '21:00' },
  ]);
  assert.deepEqual([b.name, b.count, b.spend, b.volume], ['Bière', 2, 3, 1]);
  assert.deepEqual([v.name, v.count, v.avgAbv, v.fav], ['Vin', 1, 12, 'Rouge']);
  assert.deepEqual(categoryTotals([]), []);
  // Degré moyen pondéré par le volume, 0 % compris : 25 cL à 5 % + 50 cL à 8 % + 25 cL à 0 %.
  const mix = [[25, 5], [50, 8], [25, 0]].map(([quantity, alcoholContent]) => beer('2026-06-01', '20:00', { quantity, alcoholContent }));
  assert.equal(categoryTotals(mix.slice(0, 2))[0].avgAbv, 7);
  assert.equal(categoryTotals(mix)[0].avgAbv, 5.25);
  assert.equal(categoryTotals([beer('2026-06-01', '20:00', { quantity: 0 })])[0].avgAbv, 0, 'volume nul');
  const S = (peakBac) => ({ peakBac });
  assert.deepEqual(topSessionsByPeak([S(300), S(199), S(900), S(200), S(500)]).map(s => s.peakBac), [900, 500, 300]);
});

// ── computeMonthlyTrends ────────────────────────────────────────────

test('computeMonthlyTrends — finit au mois en cours, trous à 0, moyenne des mois complets', () => {
  const now = new Date(2026, 5, 10);
  assert.deepEqual(computeMonthlyTrends([beer('2026-06-01', '20:00')], now).labels, [], '1 mois → vide');
  assert.deepEqual(computeMonthlyTrends([], now).labels, []);
  const drinks = [
    beer('2026-01-10', '20:00'),
    beer('2026-04-10', '20:00'), // trou février/mars, puis plus rien depuis avril
    beer('2026-04-12', '20:00'),
  ];
  const t = computeMonthlyTrends(drinks, now);
  assert.equal(t.labels.length, 6, 'jan→juin (mois en cours), pas jan→avr');
  assert.deepEqual(t.drinks, [1, 0, 0, 2, 0, 0]);
  // 3 bières sur 5 mois complets (juin, en cours, exclu).
  assert.ok(Math.abs(t.meanG - 3 * 19.725 / 5) < 1e-9);
});

test('computeMonthlyTrends — 12 derniers mois au plus', () => {
  const drinks = [beer('2024-03-10', '20:00'), beer('2026-06-01', '20:00')];
  const t = computeMonthlyTrends(drinks, new Date(2026, 5, 10));
  assert.equal(t.labels.length, 12);
  assert.equal(t.drinks[11], 1, 'dernier mois = mois en cours');
});

// ── computeRollingDaily ─────────────────────────────────────────────

test('computeRollingDaily — moyennes 7/30 j et slice(-30)', () => {
  const out = computeRollingDaily([beer(localDate(new Date()), '20:00')]);
  assert.ok(out.length >= 1);
  const last = out[out.length - 1];
  assert.ok(last.r7 > 0, 'moyenne 7 j > 0 le jour de la boisson');
  assert.ok(last.daily > 0, 'brut > 0');
  assert.ok(out.length <= 30, 'au plus 30 jours');
  assert.deepEqual(computeRollingDaily([]), [], 'aucune donnée → []');
});

// ── computeSessionDurationBuckets ───────────────────────────────────

test('computeSessionDurationBuckets — bornes ouvertes à droite', () => {
  const S = (h) => ({ startTs: 0, endTs: h * HOUR });
  const b = computeSessionDurationBuckets([S(1.99), S(2.0), S(5), S(6.0), S(9), S(26)]);
  assert.deepEqual(b.map(x => x.v), [1, 1, 1, 1, 1, 1]);
  assert.deepEqual(b.map(x => x.label), ['<2h', '2-4h', '4-6h', '6-8h', '8-10h', '10h+']);
});

// ── bucketDailyAlcohol / buildHeatmapCells ──────────────────────────

test('bucketDailyAlcohol — somme grammes + nombre par jour', () => {
  const map = bucketDailyAlcohol([
    beer('2026-06-09', '18:00'), beer('2026-06-09', '20:00'), beer('2026-06-10', '21:00'),
  ]);
  assert.equal(map.get('2026-06-09').count, 2);
  assert.ok(map.get('2026-06-09').grams > map.get('2026-06-10').grams, 'deux verres > un verre');
});

// Calendrier : une disposition pleine largeur par période (cf. stats.jsx).
const NOW_CAL = new Date(2026, 8, 26, 16, 0); // samedi 26 septembre 2026

test('buildCalendarModel — Mois : vrai calendrier 7 colonnes, blancs hors mois', () => {
  const anchor = new Date(2026, 5, 15);
  const range = getPeriodRange('month', anchor);
  const drinks = [beer('2026-06-09', '18:00'), beer('2026-06-09', '20:00'), beer('2026-06-12', '21:00')];
  const m = buildCalendarModel(drinks, 'month', range, anchor, NOW_CAL);
  assert.equal(m.layout, 'month');
  assert.equal(m.cols, 7);
  // Juin 2026 : le 1er est un lundi, 30 jours → 5 semaines.
  assert.equal(m.rows, 5);
  const days = m.cells.filter(c => !c.blank);
  assert.equal(days.length, 30, 'un jour par case');
  assert.equal(days[0].date, '2026-06-01');
  assert.equal(days[0].col, 0, '1er juin 2026 = lundi → colonne 0');
  assert.equal(days[0].label, '1', 'n° du jour affiché');
  const c9 = days.find(c => c.date === '2026-06-09');
  assert.equal(c9.count, 2);
  assert.equal(c9.col, 1, 'mardi');
  assert.deepEqual(c9.pick.period, 'today', 'une case ouvre ce jour');
  assert.equal(localDate(c9.pick.anchor), '2026-06-09');
  assert.equal(m.cells.filter(c => c.blank).length, 5, '35 cases − 30 jours');
  assert.equal(m.scopeLabel, null, 'Mois : pas de chip (le calendrier EST la période)');
});

test('buildCalendarModel — Jour : mois de l’ancre, jour sélectionné, futurs non cliquables', () => {
  const anchor = new Date(2026, 8, 20);
  const range = getPeriodRange('today', anchor);
  const m = buildCalendarModel([beer('2026-09-03', '20:00')], 'today', range, anchor, NOW_CAL);
  assert.equal(m.layout, 'month');
  assert.equal(m.scopeLabel, 'Septembre 2026', 'la chip dit que tout le mois est montré');
  const sel = m.cells.filter(c => c.selected);
  assert.equal(sel.length, 1);
  assert.equal(sel[0].date, '2026-09-20');
  const d3 = m.cells.find(c => c.date === '2026-09-03');
  assert.equal(d3.count, 1, 'une boisson hors du jour affiché est comptée');
  const d27 = m.cells.find(c => c.date === '2026-09-27');
  assert.ok(d27.future, 'demain et après = futurs');
  assert.equal(d27.pick, null, 'jamais de navigation vers le futur');
  assert.ok(!m.cells.find(c => c.date === '2026-09-26').future, 'aujourd’hui n’est pas futur');
});

test('buildCalendarModel — Semaine : une ligne de 7 jours, lundi → dimanche', () => {
  const anchor = new Date(2026, 8, 23);
  const range = getPeriodRange('week', anchor);
  const m = buildCalendarModel([beer('2026-09-26', '20:00')], 'week', range, anchor, NOW_CAL);
  assert.equal(m.layout, 'week');
  assert.equal(m.rows, 1);
  assert.equal(m.cells.length, 7);
  assert.equal(m.cells[0].date, '2026-09-21');
  assert.equal(m.cells[6].date, '2026-09-27');
  assert.equal(m.cells[5].count, 1);
  assert.ok(m.cells[6].future);
});

test('buildCalendarModel — Année / A. scol. : 12 grandes cases mois (4 × 3), ouvrables', () => {
  const anchor = new Date(2026, 5, 15);
  const yr = buildCalendarModel([beer('2026-02-10', '20:00'), beer('2026-02-11', '20:00')],
    'year', getPeriodRange('year', anchor), anchor, NOW_CAL);
  assert.equal(yr.layout, 'months');
  assert.equal(yr.rows, 3);
  assert.equal(yr.cols, 4);
  assert.equal(yr.cells.length, 12);
  assert.equal(yr.cells[0].date, '2026-01');
  assert.equal(yr.cells[0].label, 'janv.');
  const feb = yr.cells.find(c => c.date === '2026-02');
  assert.equal(feb.count, 2, 'boissons du mois cumulées');
  assert.equal(feb.row, 0);
  assert.equal(feb.col, 1);
  assert.equal(feb.pick.period, 'month', 'une case ouvre ce mois');
  assert.equal(localDate(feb.pick.anchor), '2026-02-01');
  const oct = yr.cells.find(c => c.date === '2026-10');
  assert.ok(oct.future, 'octobre 2026 futur (maintenant = septembre)');
  assert.equal(oct.pick, null, 'jamais de navigation vers le futur');
  const sc = buildCalendarModel([], 'school', getPeriodRange('school', anchor), anchor, NOW_CAL);
  assert.equal(sc.cells[0].label, 'sept.', 'année scolaire : commence en septembre');
  assert.equal(sc.cells[11].label, 'août');
});

test('buildCalendarModel — Tout : années × 12 mois, avant la 1re boisson = blanc', () => {
  const range = getPeriodRange('all', NOW_CAL);
  const drinks = [beer('2024-03-10', '20:00'), beer('2024-03-12', '20:00'), beer('2026-01-05', '20:00')];
  const m = buildCalendarModel(drinks, 'all', range, NOW_CAL, NOW_CAL);
  assert.equal(m.layout, 'years');
  // Une année = deux lignes de 6 mois ; l'année libelle sa 1re ligne.
  assert.deepEqual(m.rowLabels, ['2024', '', '2025', '', '2026', '']);
  assert.equal(m.rows, 6);
  assert.equal(m.cols, 6);
  assert.equal(m.groupSize, 2);
  assert.equal(m.cells.length, 36);
  const mar24 = m.cells.find(c => c.date === '2024-03');
  assert.equal(mar24.count, 2, 'une case = un mois');
  assert.equal(mar24.row, 0);
  assert.equal(mar24.col, 2);
  assert.equal(mar24.label, 'mars');
  const jul25 = m.cells.find(c => c.date === '2025-07');
  assert.equal(jul25.row, 3, '2e ligne de 2025');
  assert.equal(jul25.col, 0);
  assert.equal(mar24.pick.period, 'month', 'une case ouvre ce mois');
  assert.ok(m.cells.find(c => c.date === '2024-02').blank, 'avant la 1re boisson');
  assert.ok(m.cells.find(c => c.date === '2026-10').future, 'mois futur');
  assert.ok(!m.cells.find(c => c.date === '2026-09').future, 'mois courant');
  assert.equal(calendarCellTitle(mar24), 'Mars 2024');
  assert.equal(calendarCellTitle({ date: '2026-09-03' }), '3 sept. 2026');
});

test('heatmapScaleMax — p90 dès 5 valeurs, max sinon, jamais < 1', () => {
  assert.equal(heatmapScaleMax([]), 1);
  assert.equal(heatmapScaleMax([0, 0]), 1);
  assert.equal(heatmapScaleMax([10, 40]), 40, 'peu de valeurs → max');
  const vals = [1, 2, 3, 4, 5, 6, 7, 8, 9, 100];
  assert.equal(heatmapScaleMax(vals), 100, 'p90 de 10 valeurs = la 10e');
  assert.ok(heatmapScaleMax(vals.concat(Array(20).fill(5))) < 100, 'un gros soir n’écrase pas l’échelle');
});

// ── Sessions d'une période / jours écoulés / comparaison « à date » ──

test('sessionsForRange — une soirée à cheval sur minuit reste UNE session complète', () => {
  const drinks = [beer('2026-06-08', '22:00'), beer('2026-06-08', '23:30'), beer('2026-06-09', '00:45')];
  const all = computeBACSessions(drinks, 70, 'male');
  assert.equal(all.length, 1, 'une seule soirée');
  const d8 = sessionsForRange(all, getPeriodRange('today', new Date(2026, 5, 8)));
  const d9 = sessionsForRange(all, getPeriodRange('today', new Date(2026, 5, 9)));
  assert.equal(d8.length, 1);
  assert.equal(d9.length, 1, 'le lendemain voit la même soirée (verre après minuit)');
  assert.equal(d9[0].peakBac, all[0].peakBac, 'pic de la soirée ENTIÈRE, pas recalculé depuis 0 à minuit');
  // L'ancien calcul (sessions sur les seules boissons du jour) sous-estimait le pic.
  const cut = computeBACSessions(filterDrinksInRange(drinks, new Date(2026, 5, 9), new Date(2026, 5, 9)), 70, 'male');
  assert.ok(cut[0].peakBac < all[0].peakBac);
  assert.equal(sessionsForRange(all, getPeriodRange('today', new Date(2026, 5, 10))).length, 0);
  assert.deepEqual(sessionsForRange(all, null), []);
});

test('elapsedDays — période en cours clampée à aujourd’hui, période passée complète', () => {
  const now = new Date(2026, 8, 10, 15, 0);
  assert.equal(elapsedDays(getPeriodRange('month', now), now), 10, '10 septembre → 10 jours');
  assert.equal(elapsedDays(getPeriodRange('month', new Date(2026, 7, 5)), now), 31, 'août passé → 31');
  assert.equal(elapsedDays(getPeriodRange('today', now), now), 1);
});

test('comparisonRange — « à date » pour la période en cours, complète sinon', () => {
  const now = new Date(2026, 8, 10, 15, 0);
  const cur = getPeriodRange('month', now);
  const prev = getPeriodRange('month', new Date(2026, 7, 10));
  const cmp = comparisonRange(cur, prev, now);
  assert.equal(localDate(cmp.start), '2026-08-01');
  assert.equal(localDate(cmp.end), '2026-08-10', 'mêmes 10 premiers jours');
  // Période passée : comparaison complète.
  const aug = getPeriodRange('month', new Date(2026, 7, 10));
  const jul = getPeriodRange('month', new Date(2026, 6, 10));
  assert.equal(localDate(comparisonRange(aug, jul, now).end), '2026-07-31');
  // Mois précédent plus court : jamais au-delà de sa fin.
  const now31 = new Date(2026, 2, 31, 12, 0);
  const cmpFeb = comparisonRange(getPeriodRange('month', now31), getPeriodRange('month', new Date(2026, 1, 10)), now31);
  assert.equal(localDate(cmpFeb.end), '2026-02-28');
  assert.equal(comparisonRange(cur, null, now), null);
});

// ── buildSessionList / buildSessionPeakHistogram ────────────────────

test('buildSessionList — plus récente d’abord, cap n, champs aplatis', () => {
  const sess = [
    { id: 'a', startTs: 1000, endTs: 1000 + 2 * HOUR, drinks: [1, 2], peakBac: 300 },
    { id: 'b', startTs: 5000, endTs: 5000 + HOUR, drinks: [1], peakBac: 150 },
  ];
  const list = buildSessionList(sess, 8);
  assert.equal(list[0].id, 'b', 'plus récente (startTs plus grand) en premier');
  assert.equal(list[0].drinkCount, 1);
  assert.equal(list[1].durationMs, 2 * HOUR);
  assert.equal(buildSessionList(sess, 1).length, 1, 'cap n');
});

test('buildSessionPeakHistogram — tranches de pic', () => {
  const sess = [
    { peakBac: 150 }, { peakBac: 250 }, { peakBac: 250 }, { peakBac: 1200 },
  ];
  const h = buildSessionPeakHistogram(sess);
  assert.equal(h[0].v, 1, '<200');
  assert.equal(h[1].v, 2, '200-400');
  assert.equal(h[5].v, 1, '1k+');
});

// ── buildCumulativeComparison ───────────────────────────────────────

test('buildCumulativeComparison — cumul monotone, longueurs égales, alignement', () => {
  const range = { start: new Date(2026, 5, 8), end: new Date(2026, 5, 10) };       // 3 jours
  const prevRange = { start: new Date(2026, 5, 1), end: new Date(2026, 5, 3) };    // 3 jours
  const cur = [beer('2026-06-08', '20:00'), beer('2026-06-10', '20:00')];
  const prev = [beer('2026-06-01', '20:00')];
  const c = buildCumulativeComparison(cur, prev, range, prevRange, 'grams');
  assert.equal(c.cur.length, c.prev.length, 'longueurs égales');
  assert.equal(c.cur.length, 3, '3 jours');
  // Cumul monotone non décroissant.
  for (let i = 1; i < c.cur.length; i++) {
    assert.ok(c.cur[i] >= c.cur[i - 1], 'cur monotone');
    assert.ok(c.prev[i] >= c.prev[i - 1], 'prev monotone');
  }
  assert.ok(c.cur[2] > c.prev[2], 'période actuelle (2 verres) > précédente (1 verre)');
  // Période en cours : la courbe s'arrête à aujourd'hui, pas de plat futur.
  const live = buildCumulativeComparison(cur, prev, range, prevRange, 'grams', new Date(2026, 5, 9, 15));
  assert.deepEqual(live.cur.map(v => v == null), [false, false, true]);
  assert.ok(live.prev.every(v => v != null), 'la précédente reste entière');
  // Mois de longueurs différentes : rien n'est prolongé au-delà de sa fin.
  const feb = buildCumulativeComparison([], [], { start: new Date(2026, 1, 1), end: new Date(2026, 1, 28) },
    { start: new Date(2026, 0, 1), end: new Date(2026, 0, 31) });
  assert.equal(feb.labels.length, 31);
  assert.equal(feb.cur[27], 0);
  assert.equal(feb.cur[28], null);
});

// ── computeBacForecast (forme 6-args, courbe réelle en baseline) ─────

const mkNow = (msAgo, qty = 50, abv = 5) => {
  const d = new Date(Date.now() - msAgo);
  return { name: 'Pils', category: 'Bière', quantity: qty, unit: 'cL', alcoholContent: abv,
           date: localDate(d), time: localTime(d) };
};

test('computeBacForecast — continuité à t=0 avec la courbe de projection', () => {
  const drinks = [mkNow(2 * HOUR), mkNow(1 * HOUR), mkNow(10 * 60 * 1000)];
  const bac = computeBacOverTime(drinks, 70, 'male');
  const sessions = computeBACSessions(drinks, 70, 'male');
  const fc = computeBacForecast(bac.current, sessions, 70, 'male', bac.nowMs);
  assert.ok(fc.hasCurrentSession, 'session en cours');
  assert.ok(fc.projectedPoints.length > 0);
  // Le 1er point projeté = taux courant (continuité avec la jauge / projection).
  assert.ok(Math.abs(fc.projectedPoints[0].bac - bac.current) <= 2, 'projection démarre à current');
});

test('computeBacForecast — verre récent : la courbe MONTE d’abord (absorption en vol)', () => {
  // Un seul verre il y a 4 min : l'absorption (30 min) n'est pas finie → la
  // prévision doit d'abord grimper au-dessus du taux courant, pas plonger.
  const drinks = [mkNow(4 * 60 * 1000)];
  const bac = computeBacOverTime(drinks, 70, 'male');
  const sessions = computeBACSessions(drinks, 70, 'male');
  const fc = computeBacForecast(bac.current, sessions, 70, 'male', bac.nowMs);
  const maxProj = Math.max(...fc.projectedPoints.map(p => p.bac));
  assert.ok(maxProj > bac.current + 5, 'la projection grimpe (absorption restante comptée)');
});

test('computeBacForecast — la courbe redescend sous le seuil « sobre »', () => {
  // Heure ronde : les deux courbes ont les mêmes minutes (avec l'heure réelle,
  // on comparait des points distants de quelques secondes).
  const now = new Date(2026, 5, 20, 22).getTime();
  const drinks = [beer('2026-06-20', '21:30'), beer('2026-06-20', '21:50')];
  const bac = computeBacOverTime(drinks, 70, 'male', { nowMs: now });
  const sessions = computeBACSessions(drinks, 70, 'male', { nowMs: now });
  const fc = computeBacForecast(bac.current, sessions, 70, 'male', now);
  const last = fc.projectedPoints[fc.projectedPoints.length - 1];
  assert.ok(last.bac <= BAC_SOBER + 1, `fin de courbe ≈ seuil (obtenu ${last.bac.toFixed(2)})`);
  // Jamais plus optimiste que la courbe réalisée (elle en est le plancher).
  for (const p of bac.points.filter(p => p.t >= -1e-9)) {
    const q = fc.projectedPoints.find(x => Math.abs(x.t - p.t) < 1e-3);
    assert.ok(q && q.bac >= p.bac - 1e-6);
  }
});

// n verres occupent n intervalles, pas n − 1 : à un verre par heure, le
// rythme prévu est UN verre par heure, quel que soit l'instant de la mesure.
test('computeBacForecast — rythme : pas de verre en trop, plancher de 20 min', () => {
  const now = new Date(2026, 5, 1, 23, 0).getTime();
  const at = (minAgo) => { const d = new Date(now - minAgo * 60_000);
    return { ...beer(localDate(d), localTime(d)) }; };
  const run = (drinks, past = []) => {
    const all = [...past, ...drinks];
    const cur = computeBacOverTime(all, 70, 'male', { nowMs: now });
    return computeBacForecast(cur.current, computeBACSessions(all, 70, 'male', { nowMs: now }), 70, 'male', now);
  };
  const G = 19.725;
  // 4 verres espacés d'une heure, le dernier il y a 5 min.
  assert.ok(Math.abs(run([at(185), at(125), at(65), at(5)]).currentRateGph - G) < 1e-6);
  // Deux heures sans boire : le rythme retombe.
  assert.ok(run([at(300), at(240), at(180), at(120)]).currentRateGph < G);
  // Premier verre, sans historique : supposé tenir une heure.
  assert.ok(Math.abs(run([at(5)]).currentRateGph - G) < 1e-6);
  // Une tournée notée d'un coup n'est pas un rythme : le plancher d'une heure
  // la ramène à 3 verres/h (sinon 3 verres en 20 min = 59 g/h, et un pic
  // prévu de 3700 mg/L).
  assert.equal(FORECAST_MIN_ELAPSED_H, 1);
  assert.ok(Math.abs(run([at(5), at(5), at(5)]).currentRateGph - 3 * G) < 1e-6);
  assert.ok(run([at(5), at(5), at(5)]).currentRateGph < FORECAST_MAX_RATE_GPH);
});

test('computeBacForecast — arrêt estimé sur les sessions au moins aussi longues', () => {
  const now = new Date(2026, 5, 20, 23, 0).getTime();
  const night = (day, hours) => [0, hours / 2, hours].map(h => {
    const d = new Date(new Date(2026, 5, day, 18, 0).getTime() + h * HOUR);
    return beer(localDate(d), localTime(d));
  });
  const past = [...night(2, 1), ...night(6, 5)];
  const cur = [beer('2026-06-20', '20:30'), beer('2026-06-20', '22:00')];
  const all = [...past, ...cur];
  const sessions = computeBACSessions(all, 70, 'male', { nowMs: now });
  const bac = computeBacOverTime(all, 70, 'male', { nowMs: now });
  const fc = computeBacForecast(bac.current, sessions, 70, 'male', now);
  // En cours depuis 2 h 30 : la soirée d'1 h ne renseigne plus, reste celle de 5 h.
  const start = new Date(2026, 5, 20, 20, 30).getTime();
  assert.equal(fc.estStopMs, start + 5 * HOUR);
  // Plus longue que toutes les autres : on ne suppose aucun verre de plus.
  const late = new Date(2026, 5, 21, 2, 0).getTime();
  const more = [...all, beer('2026-06-21', '01:50')];
  const b2 = computeBacOverTime(more, 70, 'male', { nowMs: late });
  const f2 = computeBacForecast(b2.current, computeBACSessions(more, 70, 'male', { nowMs: late }), 70, 'male', late);
  assert.equal(f2.estStopMs, late);
});

test('computeBacForecast — sans verre de plus, la prévision EST la courbe en direct', () => {
  const now = new Date(2026, 5, 20, 23, 0).getTime();
  const all = [beer('2026-06-20', '20:30'), beer('2026-06-20', '22:00'), beer('2026-06-20', '22:50')];
  const live = computeBacOverTime(all, 70, 'male', { nowMs: now });
  const fc = computeBacForecast(live.current, computeBACSessions(all, 70, 'male', { nowMs: now }), 70, 'male', now);
  assert.equal(fc.estStopMs, now, 'première session : aucun verre supposé');
  const future = live.points.filter(p => p.t >= 0);
  assert.ok(future.length > 10);
  for (const p of future) {
    const i = fc.projectedPoints.findIndex(q => q.t >= p.t - 1e-6);
    if (i < 0) { assert.ok(p.bac < BAC_SOBER, 'au-delà : déjà sobre'); continue; }
    const b = fc.projectedPoints[i], a = fc.projectedPoints[Math.max(0, i - 1)];
    const y = b.t === a.t ? b.bac : a.bac + (b.bac - a.bac) * (p.t - a.t) / (b.t - a.t);
    assert.ok(Math.abs(y - p.bac) < 1, `t=${p.t} : prévision ${y}, direct ${p.bac}`);
  }
});

test('computeBacForecast — une session restée à 0 ne compte pas dans les habitudes', () => {
  const now = new Date(2026, 5, 20, 21, 0).getTime();
  const water = { ...beer('2026-06-05', '12:00'), alcoholContent: 0 };
  const all = [water, beer('2026-06-02', '20:00'), beer('2026-06-02', '22:00'), beer('2026-06-20', '20:30')];
  const run = (drinks) => computeBacForecast(computeBacOverTime(drinks, 70, 'male', { nowMs: now }).current,
    computeBACSessions(drinks, 70, 'male', { nowMs: now }), 70, 'male', now);
  const withWater = run(all), without = run(all.slice(1));
  assert.ok(without.meanPeakBac > 0);
  assert.equal(withWater.meanPeakBac, without.meanPeakBac);
  assert.equal(withWater.meanDrinkingMs, without.meanDrinkingMs);
});

test('computeBacForecast — pas de session en cours → vide', () => {
  const fc = computeBacForecast(0, [], 70, 'male', Date.now());
  assert.equal(fc.hasCurrentSession, false);
  assert.deepEqual(fc.projectedPoints, []);
});

// ── Matrice de pertinence par période ────────────────────────────────
// (cf. docs/stats.md § « Pertinence par période ») : chaque section déclare où
// elle se rend (`periods`) et où elle survit à une période vide
// (`keepWhenEmpty`). Ce test fige les décisions structurantes.
test('STATS_PERIOD_MATRIX — couverture, validité et décisions clés', () => {
  const { STATS_PERIOD_MATRIX, ALL_PERIODS } = global;
  const ids = Object.keys(STATS_PERIOD_MATRIX);
  assert.equal(ids.length, 14, 'les 14 sections déclarées');
  assert.ok(!STATS_PERIOD_MATRIX.recap.periods.includes('all'), 'bilan : pas de période précédente sur « Tout »');
  const valid = new Set(['today', 'week', 'month', 'year', 'school', 'all']);
  for (const [id, m] of Object.entries(STATS_PERIOD_MATRIX)) {
    assert.ok(m.periods.length > 0, `${id} : au moins une période`);
    for (const p of m.periods) assert.ok(valid.has(p), `${id} : période inconnue « ${p} »`);
    for (const p of m.keepWhenEmpty) {
      assert.ok(m.periods.includes(p), `${id} : keepWhenEmpty ⊆ periods (« ${p} »)`);
    }
  }
  // Les charts globaux (historique complet) ne s'affichent pas sur « Jour ».
  assert.ok(!STATS_PERIOD_MATRIX.trends.periods.includes('today'));
  // « Analyses avancées » a été dissoute (horloge = doublon, durées →
  // Sessions, moyenne mobile → Tendances).
  assert.ok(!('advanced' in STATS_PERIOD_MATRIX));
  // Chaque section est rangée dans une vue existante, aucune vue n'est vide.
  const { STATS_SECTIONS, STATS_TABS } = global;
  assert.deepEqual([...new Set(STATS_SECTIONS.map(s => s.tab))], STATS_TABS.map(x => x.id));
  // Période vide : SEUL le BAC en direct survit (ni carte ni charts globaux).
  const live = ['bac', 'projection'];
  for (const id of live) assert.deepEqual(STATS_PERIOD_MATRIX[id].keepWhenEmpty, ALL_PERIODS);
  for (const id of ids.filter(x => !live.includes(x))) {
    assert.deepEqual(STATS_PERIOD_MATRIX[id].keepWhenEmpty, [], `${id} : période-scopée`);
  }
});

test('canShiftForward / isCurrentPeriod — jamais de navigation vers le futur', () => {
  const { canShiftForward, isCurrentPeriod } = global;
  const now = new Date(2026, 8, 26, 16, 0); // samedi 26 septembre 2026
  // Période courante : pas de « suivante ».
  for (const p of ['today', 'week', 'month', 'year', 'school']) {
    assert.equal(canShiftForward(p, now, now), false, `${p} courant → flèche suivante désactivée`);
    assert.equal(isCurrentPeriod(p, now, now), true, `${p} courant`);
  }
  // Une période passée peut avancer, et n'est pas « courante ».
  const lastWeek = shiftAnchor('week', now, -1);
  assert.equal(canShiftForward('week', lastWeek, now), true);
  assert.equal(isCurrentPeriod('week', lastWeek, now), false);
  const yesterday = shiftAnchor('today', now, -1);
  assert.equal(canShiftForward('today', yesterday, now), true, 'hier → aujourd’hui autorisé');
  // « Tout » : ni suivante ni « revenir ».
  assert.equal(canShiftForward('all', now, now), false);
  assert.equal(isCurrentPeriod('all', now, now), true);
});

// ── Sections masquées (mode « Personnaliser ») ─────────────────────

test('normalizeHiddenSections — ids valides seulement, sans doublon', () => {
  const { normalizeHiddenSections } = global;
  assert.deepEqual(normalizeHiddenSections(null), []);
  assert.deepEqual(normalizeHiddenSections('garbage'), []);
  assert.deepEqual(normalizeHiddenSections(['map', 'ghost', 'map', 'trends']), ['map', 'trends']);
});

test('toggleHiddenSection — bascule immuable masquée ↔ affichée', () => {
  const { toggleHiddenSection } = global;
  const a = ['map'];
  assert.deepEqual(toggleHiddenSection(a, 'trends'), ['map', 'trends']);
  assert.deepEqual(toggleHiddenSection(a, 'map'), []);
  assert.deepEqual(a, ['map'], 'source intacte');
  assert.deepEqual(toggleHiddenSection(null, 'bac'), ['bac']);
});

test('visibleStatsSections — retire les masquées, garde l’ordre, focus explicite prioritaire', () => {
  const { visibleStatsSections, STATS_SECTIONS } = global;
  const all = STATS_SECTIONS;
  assert.equal(visibleStatsSections(all, []), all, 'rien de masqué → même référence');
  const v = visibleStatsSections(all, ['map', 'bac']);
  assert.ok(!v.some(s => s.id === 'map' || s.id === 'bac'));
  assert.equal(v.length, all.length - 2);
  assert.deepEqual(v.map(s => s.id), all.map(s => s.id).filter(id => id !== 'map' && id !== 'bac'));
  // Tap sur la pastille BAC : l'Alcoolémie demandée s'affiche même masquée.
  const f = visibleStatsSections(all, ['map', 'bac'], 'bac');
  assert.ok(f.some(s => s.id === 'bac'));
  assert.ok(!f.some(s => s.id === 'map'));
});

// ── Pic de la session sur la courbe BAC ─────────────────────────────

test('bacCurvePeak — pic atteint (passé) ou prévu (absorption en cours), null si 0', () => {
  const { bacCurvePeak } = global;
  const now = new Date(2026, 5, 1, 23, 0).getTime();
  assert.equal(bacCurvePeak([], now), null);
  assert.equal(bacCurvePeak([{ t: -1, bac: 0 }, { t: 0, bac: 0 }], now), null, 'taux nul → pas de pic');
  const past = bacCurvePeak([{ t: -2, bac: 0 }, { t: -1, bac: 640 }, { t: 0, bac: 490 }, { t: 3, bac: 0 }], now);
  assert.equal(past.bac, 640);
  assert.equal(past.future, false);
  assert.equal(past.ms, now - HOUR, 'heure d’horloge du pic');
  const fut = bacCurvePeak([{ t: -0.2, bac: 0 }, { t: 0, bac: 100 }, { t: 0.3, bac: 180 }, { t: 1.5, bac: 0 }], now);
  assert.equal(fut.bac, 180);
  assert.equal(fut.future, true, 'pic encore à venir');
  // Égalité : le PREMIER instant où le pic est atteint.
  const tie = bacCurvePeak([{ t: -1, bac: 300 }, { t: -0.5, bac: 300 }], now);
  assert.equal(tie.t, -1);
});

test('buildPeriodRecap — trois lignes, écart sur les chiffres exacts', () => {
  const { buildPeriodRecap, computeSpendingSummary } = global;
  const spend = (...prices) => computeSpendingSummary(prices.map(price => ({ price, category: 'Bière' })));
  const rows = buildPeriodRecap({
    cur: { grams: 40, spend: spend(5, 4), sober: 7 }, prev: { grams: 50, spend: spend(6, 6, 6, 0), sober: 7 },
  });
  assert.deepEqual(rows, [
    { id: 'grams', cur: 40, prev: 50, delta: -20 },
    { id: 'spend', cur: 9, prev: 18, delta: -50 },
    { id: 'sober', cur: 7, prev: 7, delta: 0 },
  ]);
  // Précédente à zéro : pas de pourcentage. Aucun prix avant : pas un 0 €.
  const first = buildPeriodRecap({
    cur: { grams: 13, spend: spend(4), sober: 6 }, prev: { grams: 0, spend: spend(), sober: 0 },
  });
  assert.deepEqual(first.map(r => [r.prev, r.delta]), [[0, null], [null, null], [0, null]]);
  // Aucun prix des deux côtés, ou prix masqués (vue ami) : pas de ligne Dépenses.
  const ids = (o) => buildPeriodRecap({
    cur: { grams: 1, spend: spend(...o.p), sober: 1 }, prev: { grams: 1, spend: spend(), sober: 1 }, showSpend: o.show,
  }).map(r => r.id);
  assert.deepEqual(ids({ p: [], show: true }), ['grams', 'sober']);
  assert.deepEqual(ids({ p: [5], show: false }), ['grams', 'sober']);
  assert.deepEqual(buildPeriodRecap({ cur: { grams: 1 }, prev: null }), [], '« Tout » : aucun bilan');
});

test('priceCoverage — prix manquant ≠ boisson gratuite', () => {
  const { priceCoverage, priceCoverageLabel, computeSpendingSummary } = global;
  const drinks = [{ price: 5 }, { price: 0 }, { price: null }, {}, { price: 'abc' }, { price: '2.5' }];
  assert.deepEqual(priceCoverage(drinks), { missing: 3, free: 1 });
  assert.equal(computeSpendingSummary(drinks).count, drinks.length - 3, 'mêmes règles que Dépenses');
  assert.equal(priceCoverageLabel(priceCoverage(drinks)), '3 boissons sans prix · 1 gratuite');
  assert.equal(priceCoverageLabel({ missing: 1, free: 0 }), '1 boisson sans prix');
  assert.equal(priceCoverageLabel({ missing: 0, free: 2 }), '2 gratuites');
  assert.equal(priceCoverageLabel(priceCoverage([{ price: 3 }])), '');
});

// Moteur unique (bac-engine.jsx) — critères d'acceptation du cahier des
// charges v4 § 9.
const at = (h, m = 0) => new Date(2026, 5, 1, h, m).getTime();
const drinkAt = (h, m, extra = {}) => ({
  name: 'Pils', category: 'Bière', quantity: 50, unit: 'cL', alcoholContent: 5,
  date: '2026-06-01', time: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`, ...extra,
});
const curveOf = (drinks, opts = {}) => {
  const out = new Map();
  simulateBac(buildIntakes(drinks, { weight: 70, gender: 'male' }, opts.nowMs || at(23)), {
    ...opts, onSample: (t, c) => out.set(t, c),
  });
  return out;
};

test('moteur — boisson en cours : la valeur affichée ≥ chacun des deux scénarios', () => {
  const live = [drinkAt(21, 0, { endedAt: null }), drinkAt(20, 0)];
  const nowMs = at(21, 40);
  const a = curveOf(live, { nowMs, scenario: 'a' });
  const b = curveOf(live, { nowMs, scenario: 'b' });
  const m = curveOf(live, { nowMs });
  let strictA = false, strictB = false;
  for (const [t, c] of m) {
    assert.ok(c >= (a.get(t) || 0) - 1e-9 && c >= (b.get(t) || 0) - 1e-9);
    if (c > (a.get(t) || 0) + 1) strictA = true;
    if (c > (b.get(t) || 0) + 1) strictB = true;
  }
  assert.ok(strictA && strictB, 'chaque scénario domine sur une partie de la courbe');
  // Ingestion uniforme : une boisson finie en 1 h monte moins haut qu'un bolus.
  const spread = computeBACSessions([drinkAt(21, 0, { endedAt: new Date(at(22)).toISOString() })], 70, 'male')[0];
  const bolus = computeBACSessions([drinkAt(21, 0)], 70, 'male')[0];
  assert.ok(spread.peakBac < bolus.peakBac);
  assert.ok(spread.peakTs > bolus.peakTs);
  // Boisson en cours depuis plus de 4 h : scénario b borné à début + 4 h.
  const old = buildIntakes([drinkAt(12, 0, { endedAt: null })], { weight: 70 }, at(23))[0];
  assert.equal(old.endB, at(16));
});

test('moteur — repas : absorption ralentie, pic plus bas ; ordre chronologique', () => {
  const d = [drinkAt(21, 0)];
  const fasted = computeBACSessions(d, 70, 'male')[0];
  const meal = computeBACSessions(d, 70, 'male', { events: [{ type: 'meal', at: new Date(at(20, 30)).toISOString() }] })[0];
  const snack = computeBACSessions(d, 70, 'male', { events: [{ type: 'snack', at: at(20, 30) }] })[0];
  assert.ok(meal.peakBac < snack.peakBac && snack.peakBac < fasted.peakBac);
  assert.ok(meal.peakTs > fasted.peakTs);
  // Repas trop ancien (effet fini avant la boisson) : aucun effet.
  const stale = computeBACSessions(d, 70, 'male', { events: [{ type: 'meal', at: at(17, 0) }] })[0];
  assert.equal(stale.peakBac, fasted.peakBac);
  // Plusieurs repas : l'ordre de saisie n'importe pas (tri chronologique).
  const e1 = { type: 'snack', at: at(20, 0) }, e2 = { type: 'meal', at: at(21, 30) };
  const s12 = computeBACSessions([drinkAt(20, 30), drinkAt(21, 45)], 70, 'male', { events: [e1, e2] })[0];
  const s21 = computeBACSessions([drinkAt(20, 30), drinkAt(21, 45)], 70, 'male', { events: [e2, e1] })[0];
  assert.equal(s12.peakBac, s21.peakBac);
});

test('moteur — un vomi ne change jamais la courbe (D2)', () => {
  const d = [drinkAt(21, 0), drinkAt(21, 30)];
  const base = computeBACSessions(d, 70, 'male')[0];
  const v = computeBACSessions(d, 70, 'male', { events: [{ type: 'vomit', at: at(21, 35) }] })[0];
  assert.deepEqual(v.curve, base.curve);
  assert.equal(v.endTs, base.endTs);
});

test('moteur — β pessimiste : sobriété toujours ≥ modèle central (propriété, journaux aléatoires)', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 40; k++) {
    const drinks = [];
    const n = 1 + Math.floor(rnd() * 6);
    for (let i = 0; i < n; i++) {
      const m = Math.floor(rnd() * 300);
      drinks.push(drinkAt(19 + Math.floor(m / 60), m % 60, { quantity: 10 + Math.floor(rnd() * 50) }));
    }
    const nowMs = at(19) - HOUR; // tout est à venir : seule la courbe compte
    const pess = computeBACSessions(drinks, 70, 'male', { nowMs });
    const central = computeBACSessions(drinks, 70, 'male', { nowMs, beta: 150, mm: false });
    const lastEnd = (ss) => Math.max(...ss.map(x => x.endTs));
    assert.ok(lastEnd(pess) >= lastEnd(central), `journal ${k}`);
    assert.ok(Math.max(...pess.map(x => x.peakBac)) >= Math.max(...central.map(x => x.peakBac)) - 1e-9);
  }
});
