// Helpers purs des lots 2-4 du cahier v4 : durée de consommation, repas /
// vomis (historique, stats, courbe de session), ligne « modèle » du profil.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { installStubs, loadDist } = require('./helpers/stub-globals');

installStubs();
global.React.Component = class {};   // app.jsx : AppErrorBoundary au chargement
global.ReactDOM = { createRoot: () => ({ render: () => {} }) };
loadDist('shared', 'data', 'stats-charts', 'categories', 'history', 'bac-engine', 'stats-map', 'companions',
  'stats', 'sessions', 'share', 'account', 'friends', 'compare', 'leaderboard', 'modals', 'wrapped', 'app');

const {
  drinkEndedAtFor, shiftedEndedAt, suggestDrinkEnd, liveDrinks, groupEventsByDay, mergeTimeline, bacModelLine,
  countEventsInRange, vomitSessionStats, drinkDurationByCategory, sessionEventMarkers,
  computeBACSessions, DRINK_MAX_OPEN_H, breathStats, curveBacAt,
} = global;
const H = 3600_000;

test('shiftedEndedAt — début corrigé : la fin suit, la durée ne change pas', () => {
  const iso = (s) => new Date(s).toISOString();
  const raw = { date: '2026-06-10', time: '20:00', endedAt: iso('2026-06-10T20:00') };
  assert.equal(shiftedEndedAt(raw, '2026-06-10', '20:30'), iso('2026-06-10T20:30'), 'finie à l’ajout : le reste');
  assert.equal(shiftedEndedAt(raw, '2026-06-10', '19:00'), iso('2026-06-10T19:00'));
  const pint = { ...raw, time: '23:40', endedAt: iso('2026-06-11T00:10') };
  assert.equal(shiftedEndedAt(pint, '2026-06-10', '23:40'), pint.endedAt, 'rien changé');
  assert.equal(shiftedEndedAt(pint, '2026-06-10', '21:00'), iso('2026-06-10T21:30'));
  assert.equal(shiftedEndedAt(pint, '2026-06-12', '23:50'), iso('2026-06-13T00:20'), 'autre jour, après minuit');
  assert.equal(shiftedEndedAt({ ...raw, endedAt: null }, '2026-06-10', '20:30'), null, 'en cours : le reste');
  assert.equal(shiftedEndedAt({ ...raw, endedAt: undefined }, '2026-06-10', '20:30'), undefined, 'ancienne entrée');
});

test('drinkEndedAtFor — en cours, fin saisie, passage de minuit, ouverture > 4 h', () => {
  const now = new Date('2026-06-10T22:00').getTime();
  assert.equal(drinkEndedAtFor('2026-06-10', '21:30', null, now), null, 'en cours');
  assert.equal(drinkEndedAtFor('2026-06-10', '21:30', '21:50', now), new Date('2026-06-10T21:50').toISOString());
  assert.equal(drinkEndedAtFor('2026-06-10', '23:40', '00:10', now), new Date('2026-06-11T00:10').toISOString(), 'minuit');
  // Commencée il y a plus de DRINK_MAX_OPEN_H : jamais « en cours », bolus.
  const old = drinkEndedAtFor('2026-06-10', '12:00', null, now);
  assert.equal(old, new Date('2026-06-10T12:00').toISOString());
  assert.equal(DRINK_MAX_OPEN_H, 4);
});

test('drinkEndedAtFor — nuit du changement d’heure : la fin reste l’heure saisie', () => {
  const tz = process.env.TZ;
  process.env.TZ = 'Europe/Brussels';
  try {
    // Heure d'été la nuit du 28 au 29 mars 2026 : 3 h 30 (UTC+2) = 1 h 30 UTC.
    assert.equal(drinkEndedAtFor('2026-03-28', '23:30', '03:30'), '2026-03-29T01:30:00.000Z');
    // Heure d'hiver la nuit du 24 au 25 octobre : 3 h 30 (UTC+1) = 2 h 30 UTC.
    assert.equal(drinkEndedAtFor('2026-10-24', '23:30', '03:30'), '2026-10-25T02:30:00.000Z');
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
});

test('suggestDrinkEnd — durée moyenne de la catégorie, 30 min par défaut, bornée à maintenant', () => {
  const drink = { date: '2026-06-10', time: '21:00', category: 'Bière' };
  const start = new Date('2026-06-10T21:00').getTime();
  assert.equal(suggestDrinkEnd(drink, [], start + 5 * H), start + 30 * 60_000);
  assert.equal(suggestDrinkEnd(drink, [], start - H), start, 'début à venir : jamais une fin avant le début');
  const hist = [
    { date: '2026-06-01', time: '20:00', category: 'Bière', endedAt: new Date('2026-06-01T20:20').toISOString() },
    { date: '2026-06-02', time: '20:00', category: 'Bière', endedAt: new Date('2026-06-02T20:40').toISOString() },
    { date: '2026-06-02', time: '20:00', category: 'Vin', endedAt: new Date('2026-06-02T22:00').toISOString() },
  ];
  assert.equal(suggestDrinkEnd(drink, hist, start + 5 * H), start + 30 * 60_000, 'moyenne 20/40 min = 30');
  assert.equal(suggestDrinkEnd(drink, hist, start + 10 * 60_000), start + 10 * 60_000, 'jamais dans le futur');
});

test('liveDrinks — seules les boissons endedAt === null, triées', () => {
  const now = new Date('2026-06-10T22:00').getTime();
  const out = liveDrinks([
    { id: 1, date: '2026-06-10', time: '21:30', endedAt: null },
    { id: 2, date: '2026-06-10', time: '21:00', endedAt: null },
    { id: 3, date: '2026-06-10', time: '21:00' },
    { id: 4, date: '2026-06-10', time: '20:00', endedAt: '2026-06-10T20:30:00Z' },
  ], now);
  assert.deepEqual(out.map(x => x.drink.id), [2, 1]);
});

test('groupEventsByDay / mergeTimeline — jour local, ordre décroissant, types inconnus ignorés', () => {
  const at = (s) => new Date(s).toISOString();
  const by = groupEventsByDay([
    { id: 1, type: 'meal', at: at('2026-06-10T20:00') },
    { id: 2, type: 'vomit', at: at('2026-06-11T01:00') },
    { id: 3, type: 'measure', at: at('2026-06-10T21:00') },
  ]);
  assert.deepEqual([...by.keys()].sort(), ['2026-06-10', '2026-06-11']);
  assert.equal(by.get('2026-06-10').length, 1);
  const entries = [{ id: 'a', ts: '2026-06-10T21:00' }, { id: 'b', ts: '2026-06-10T19:00' }];
  const tl = mergeTimeline(entries, by.get('2026-06-10'));
  assert.deepEqual(tl.map(x => x.kind), ['drink', 'event', 'drink']);
  assert.deepEqual(mergeTimeline(entries, []).map(x => x.entry.id), ['a', 'b'], 'sans événement : inchangé');
});

test('bacModelLine — Watson si profil complet, sinon invitation', () => {
  assert.match(bacModelLine({ userBirthDate: '1995-03-01', userHeight: 180 }), /^Modèle : Watson\. Élimination retenue : 100 mg\/L\/h\.$/);
  assert.match(bacModelLine({}), /^Modèle : Widmark — /);
});

test('stats événements — comptage par plage, vomis par session, marqueurs de courbe', () => {
  const at = (s) => new Date(s).toISOString();
  const drinks = [
    { date: '2026-06-10', time: '20:00', quantity: 50, unit: 'cL', alcoholContent: 5, category: 'Bière' },
    { date: '2026-06-10', time: '21:00', quantity: 50, unit: 'cL', alcoholContent: 5, category: 'Bière' },
  ];
  const sessions = computeBACSessions(drinks, 70, 'male', { nowMs: new Date('2026-06-12T00:00').getTime() });
  assert.equal(sessions.length, 1);
  const events = [
    { id: 1, type: 'vomit', at: at('2026-06-10T22:30') },
    { id: 2, type: 'meal', at: at('2026-06-10T19:30') },
    { id: 3, type: 'vomit', at: at('2026-06-01T22:30') },
  ];
  // Fin de plage à minuit, comme getPeriodRange : le dernier jour compte en entier.
  const range = { start: new Date('2026-06-10T00:00'), end: new Date('2026-06-10T00:00') };
  assert.equal(countEventsInRange(events, 'vomit', range), 1);
  assert.equal(countEventsInRange(events, 'meal', range), 1);
  const v = vomitSessionStats(events, sessions);
  assert.equal(v.count, 1);
  assert.equal(v.pctSessions, 100);
  assert.equal(v.meanDelayH, 1.5);
  assert.ok(v.meanBac > 0);
  assert.equal(vomitSessionStats([], sessions), null);
  const mk = sessionEventMarkers(sessions[0], events);
  assert.deepEqual(mk.map(m => m.label), ['Vomi'], 'le repas de 19 h 30 précède la session');
});

test('drinkDurationByCategory — boissons terminées seulement, débit cL/min', () => {
  const out = drinkDurationByCategory([
    { date: '2026-06-10', time: '20:00', quantity: 50, unit: 'cL', category: 'Bière', endedAt: new Date('2026-06-10T20:25').toISOString() },
    { date: '2026-06-10', time: '21:00', quantity: 25, unit: 'cL', category: 'Bière', endedAt: new Date('2026-06-10T21:25').toISOString() },
    { date: '2026-06-10', time: '21:00', quantity: 25, unit: 'cL', category: 'Bière', endedAt: null },
    { date: '2026-06-10', time: '21:00', quantity: 25, unit: 'cL', category: 'Vin' },
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].n, 2);
  assert.equal(out[0].meanMin, 25);
  assert.equal(out[0].clPerMin, 75 / 50);
});

test('breathStats — record mesuré, écart app − mesure, mesures hors session comptées sans écart', () => {
  const at = (s) => new Date(s).toISOString();
  const breath = (s, value, unit = 'air_mgl') => ({ type: 'breath', at: at(s), value, unit });
  assert.equal(breathStats([{ type: 'meal', at: at('2026-06-10T20:00') }], []), null);
  // Courbe plate à 300 mg/L de 20 h à 23 h.
  const t0 = new Date('2026-06-10T20:00').getTime();
  const flat = { startTs: t0, endTs: t0 + 3 * H, curve: [{ ts: t0, bac: 300 }, { ts: t0 + 3 * H, bac: 300 }] };
  assert.equal(curveBacAt(flat.curve, t0 + H), 300);
  const out = breathStats([
    breath('2026-06-10T21:00', 0.1),          // 200 mg/L : l'app est 100 au-dessus
    breath('2026-06-10T22:00', 0.24, 'blood_gl'),   // 240 mg/L : 60 au-dessus
    breath('2026-06-12T12:00', 0.45),         // 900 mg/L, hors session
  ], [flat]);
  assert.equal(out.count, 3);
  assert.equal(out.compared, 2);
  assert.ok(Math.abs(out.record - 900) < 1e-9);
  assert.ok(Math.abs(out.meanGap - 80) < 1e-9, `écart ${out.meanGap}`);
});

test('breathStats — période : mesures de ses jours et de ses sessions, rien d’autre', () => {
  const breath = (s, value) => ({ type: 'breath', at: new Date(s).toISOString(), value, unit: 'air_mgl' });
  const day = (s) => new Date(`${s}T00:00`);
  const t0 = new Date('2026-06-13T22:00').getTime();
  const night = { startTs: t0, endTs: t0 + 6 * H, curve: [{ ts: t0, bac: 500 }, { ts: t0 + 6 * H, bac: 500 }] };
  const events = [
    breath('2026-06-01T21:00', 1),       // autre semaine
    breath('2026-06-13T12:00', 0.1),     // samedi, hors session
    breath('2026-06-14T01:00', 0.2),     // dimanche 1 h, session de samedi soir
    breath('2026-06-14T23:59', 0.05),    // dernière minute du dimanche
  ];
  const on = (a, b, sessions) => { const r = breathStats(events, sessions, { start: day(a), end: day(b) }); return r && [r.count, Math.round(r.record), r.compared]; };
  assert.deepEqual(on('2026-06-13', '2026-06-13', [night]), [2, 400, 1], 'samedi : la mesure d’après minuit suit sa session');
  assert.deepEqual(on('2026-06-08', '2026-06-14', [night]), [3, 400, 1], 'semaine : le dernier jour compte en entier');
  assert.equal(on('2026-06-15', '2026-06-21', []), null, 'semaine sans mesure');
  assert.equal(breathStats(events, [night]).count, 4, 'sans période : tout');
});

test('groupDrinksForMap — même boisson regroupée, contenance et degré distingués, la plus fréquente d’abord', () => {
  const d = (o) => ({ name: 'Pils', category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, ...o });
  const out = global.groupDrinksForMap([d({ quantity: 50 }), d(), d({ name: ' PILS ', unit: 'CL' }), d({ alcoholContent: 6 })]);
  assert.deepEqual(out.map((g) => [g.name, g.quantity, g.alcohol, g.count]), [['Pils', 25, 5, 2], ['Pils', 50, 5, 1], ['Pils', 25, 6, 1]]);
  assert.deepEqual(global.groupDrinksForMap(null), []);
});
