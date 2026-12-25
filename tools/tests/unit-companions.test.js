// Compagnons de soirée (cahier v4 § 8, V1) : helpers purs de companions.jsx
// et carte « Binôme » du Wrapped.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { installStubs, loadDist } = require('./helpers/stub-globals');

installStubs();
loadDist('shared', 'data', 'stats-charts', 'bac-engine', 'stats-map', 'companions', 'stats', 'share', 'compare', 'sessions', 'wrapped');

const {
  companionChoices, sessionCompanionUids, companionsCarryOver, companionNames, companionStats, companionMemory,
  companionSuggestions, suggestionKey, nearbySession, buildDuoCard, defaultExportCards, wrappedIsPrivate,
  computeBACSessions,
} = global;

const people = [
  { uid: 'p-lea', name: 'Léa' },
  { uid: 'p-paul', name: 'Paul', friendAuthorId: 'auth-paul' },
];
const drink = (date, time, extra = {}) => ({
  id: Math.random(), uid: `${date}T${time}`, name: 'Pils', category: 'Bière',
  quantity: 50, unit: 'cL', alcoholContent: 5, date, time, ...extra,
});

test('sessionCompanionUids / companionNames — union ordonnée, uid inconnus ignorés', () => {
  const s = { drinks: [{ with: ['p-lea'] }, {}, { with: ['p-paul', 'p-lea', 'gone'] }] };
  assert.deepEqual(sessionCompanionUids(s), ['p-lea', 'p-paul', 'gone']);
  assert.deepEqual(companionNames(sessionCompanionUids(s), people), ['Léa', 'Paul']);
});

test('companionChoices — les plus fréquents d’abord (en jours), puis les amis pas encore liés', () => {
  const drinks = [
    ...['20:00', '21:00', '22:00'].map(h => drink('2026-06-01', h, { with: ['p-paul'] })),
    drink('2026-06-02', '20:00', { with: ['p-lea'] }), drink('2026-06-03', '20:00', { with: ['p-lea', 'gone'] }),
  ];
  const members = [{ userId: 'auth-paul', displayName: 'Paulo' }, { userId: 'auth-zoe', displayName: 'Zoé' }];
  const all = [{ uid: 'p-ana', name: 'Ana' }, ...people];
  assert.deepEqual(companionChoices(drinks, all, members), [
    { key: 'p-lea', name: 'Léa' },      // 2 jours, même avec moins de boissons que Paul
    { key: 'p-paul', name: 'Paul' },
    { key: 'p-ana', name: 'Ana' },
    { key: 'friend:auth-zoe', name: 'Zoé' },
  ]);
});

test('companionsCarryOver — reprend la dernière boisson tant que la session est ouverte', () => {
  const sessions = [{ startTs: 0, endTs: 100, drinks: [{ _ts: 0, with: ['p-lea'] }, { _ts: 10, with: ['p-paul'] }] }];
  assert.deepEqual(companionsCarryOver(sessions, 50), ['p-paul']);
  assert.deepEqual(companionsCarryOver(sessions, 100), [], 'session close : rien');
  assert.deepEqual(companionsCarryOver([], 50), []);
});

test('companionStats — sessions communes, moyenne, dépenses, lieu ; solo séparé', () => {
  const drinks = [
    drink('2026-06-01', '20:00', { with: ['p-lea'], price: 5, location: { address: 'Rue X 1, Liège' } }),
    drink('2026-06-01', '21:00', { with: ['p-lea', 'p-paul'], price: 5, location: { address: 'Liège' } }),
    drink('2026-06-05', '20:00', { with: ['p-lea'] }),
    drink('2026-06-09', '20:00'),
  ];
  const sessions = computeBACSessions(drinks, 70, 'male');
  assert.equal(sessions.length, 3);
  const st = companionStats(sessions, people);
  assert.deepEqual(st.rows.map(r => [r.name, r.sessions]), [['Léa', 2], ['Paul', 1]]);
  const lea = st.rows[0];
  // 2 × 50 cL à 5 % = 2 × 19,725 g la première soirée, 19,725 g la seconde.
  assert.ok(Math.abs(lea.avgGrams - (3 * 19.725) / 2) < 0.01);
  assert.equal(lea.spend, 10, 'seule la session tarifée compte');
  assert.equal(lea.place, 'Liège');
  assert.equal(st.solo.sessions, 1);
  assert.ok(Math.abs(st.solo.avgGrams - 19.725) < 0.01);
  assert.deepEqual(companionStats(sessions, []).rows, [], 'personne connue : aucune ligne');
});

test('companionMemory — même jour, il y a N ans, le plus récent', () => {
  const now = new Date(2026, 5, 1, 12, 0);
  const s = (y, uids, n = 2) => ({ id: `s${y}`, startTs: new Date(y, 5, 1, 21, 0).getTime(),
    drinks: Array.from({ length: n }, () => ({ with: uids })) });
  assert.equal(companionMemory([s(2026, ['p-lea'])], people, now), null, 'cette année : pas un souvenir');
  assert.equal(companionMemory([s(2025, [])], people, now), null, 'sans compagnon : rien');
  const m = companionMemory([s(2023, ['p-paul'], 3), s(2025, ['p-lea'], 4)], people, now);
  assert.deepEqual([m.years, m.names, m.count, m.sessionId], [1, ['Léa'], 4, 's2025']);
});

test('companionSuggestions — chevauchement, historique partagé, déjà présent, refus', () => {
  const session = { id: 'x', startTs: 100, endTs: 200, drinks: [{ uid: 'd1', with: [] }] };
  const members = [
    { userId: 'auth-paul', displayName: 'Paul' },
    { userId: 'auth-zoe', displayName: 'Zoé' },
    { userId: 'auth-max', displayName: 'Max', shareHistory: false },
    { userId: 'auth-eve', displayName: 'Ève' },
  ];
  const friendSessions = new Map([
    ['auth-paul', [{ startTs: 150, endTs: 300 }]],
    ['auth-zoe', [{ startTs: 190, endTs: 250 }]],
    ['auth-max', [{ startTs: 150, endTs: 300 }]],
    ['auth-eve', [{ startTs: 200, endTs: 300 }]],   // commence à la fin : pas de recouvrement
  ]);
  const ids = (l) => l.map(m => m.userId);
  assert.deepEqual(ids(companionSuggestions(session, members, friendSessions, people)), ['auth-paul', 'auth-zoe']);
  const withPaul = { ...session, drinks: [{ uid: 'd1', with: ['p-paul'] }] };
  assert.deepEqual(ids(companionSuggestions(withPaul, members, friendSessions, people)), ['auth-zoe'], 'déjà compagnon');
  assert.deepEqual(ids(companionSuggestions(session, members, friendSessions, people,
    [suggestionKey(session, 'auth-zoe')])), ['auth-paul'], 'refus mémorisé');
  assert.equal(suggestionKey(session, 'a'), 'd1|a', 'clé liée à la première boisson');
});

test('Wrapped — carte Binôme privée, hors export par défaut', () => {
  const sessions = [{ startTs: 0, endTs: 1, drinks: [drink('2026-06-01', '20:00', { with: ['p-lea'] })] }];
  const card = buildDuoCard(sessions, people);
  assert.equal(card.id, 'duo');
  assert.equal(card.title, 'Léa');
  assert.equal(card.figure, '1');
  assert.ok(wrappedIsPrivate(card));
  assert.equal(buildDuoCard(sessions, []), null);
  assert.deepEqual(defaultExportCards({ cards: [{ id: 'intro' }, card] }), ['intro']);
});

test('nearbySession : la session en cours au moment de la rencontre, sinon rien', () => {
  const H = 3600e3, ss = [{ id: 'a', startTs: 0, endTs: 5 * H }, { id: 'b', startTs: 20 * H, endTs: 24 * H }];
  assert.equal(nearbySession(ss, 21 * H).id, 'b');
  assert.equal(nearbySession(ss, 20 * H - 60e3).id, 'b', 'horloge du serveur un peu en retard');
  assert.equal(nearbySession(ss, 24.5 * H).id, 'b', 'une heure de marge après la fin');
  assert.equal(nearbySession(ss, 4 * H).id, 'a');
  assert.equal(nearbySession(ss, 12 * H), null);
  assert.equal(nearbySession([], 0), null);
});
