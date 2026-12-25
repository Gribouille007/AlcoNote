// Partage : choix des données publiées (Notes, Historique détaillé) — ce qui
// est envoyé, ce que le serveur garde, ce que voient les autres, et le retrait
// appliqué après une période hors ligne (transport mock, jamais la production).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
const engine = () => ctx.window.shareEngine;
const server = () => JSON.parse(ctx.window.localStorage.getItem('alconote.mock.server'));
const mine = () => server().mine.filter(r => !r.deleted);
const act = async (fn, ms = 400) => { await ctx.act(async () => { await fn(); await ctx.sleep(ms); }); };

test.before(async () => {
  ctx = await bootApp();
  await ctx.waitFor(() => ctx.text().includes('Bière'), { label: 'seed' });
  await act(async () => {
    await engine().setDisplayName('Moi');
    await engine().setEnabled(true);
    await engine().createGroup();
    await ctx.window.addDrink({ name: 'Pils', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 5,
      date: ctx.window.localDate(), time: '12:00', price: 4, location: { latitude: 48.85, longitude: 2.35 } });
    await ctx.window.saveRating('Pils', 4);
  }, 900);
  await act(() => engine().refreshNow());
});
test.after(() => ctx && ctx.cleanup());

test('par défaut : boisson et note envoyées, jamais le prix ni la position', async () => {
  const [row] = mine();
  assert.equal(row.name, 'Pils');
  assert.equal(row.rating, 4);
  for (const k of ['price', 'location', 'latitude', 'priceIsCustom', 'barcode']) assert.ok(!(k in row), `${k} absent`);
});

test('Notes désactivées : la note publiée passe à 0, rien d’autre ne change', async () => {
  await act(() => engine().setShareRatings(false));
  assert.equal(await ctx.window.dbManager.getSetting('share.shareRatings'), false);
  const [row] = mine();
  assert.equal(row.rating, 0);
  assert.equal(row.name, 'Pils');
  assert.equal(Object.keys(ctx.window.sharedRatingsMap(mine())).length, 0, 'plus aucune note chez les autres');
  await act(() => engine().setShareRatings(true));
  assert.equal(mine()[0].rating, 4, 'réactivée : republiée');
  assert.equal(await ctx.window.dbManager.getSetting('share.shareRatings'), null, 'défaut = clé supprimée');
});

test('Historique retiré hors ligne : en file, puis appliqué au retour du réseau', async () => {
  await act(() => engine().setShareBac(true));
  const tr = ctx.window.getTransport();
  const real = tr.pushTombstones;
  tr.pushTombstones = async () => { throw new Error('offline'); };
  try {
    await act(() => engine().setShareHistory(false));
    assert.equal(mine().length, 1, 'hors ligne : encore sur le serveur');
    assert.ok((await ctx.window.dbManager.getOutbox()).some(it => it.op === 'tomb'), 'retrait en file d’envoi');
  } finally { tr.pushTombstones = real; }
  await act(() => engine().refreshNow(), 300);   // retour au premier plan : pull → vidage de la file
  assert.equal(mine().length, 0, 'retiré au retour du réseau');
  const [tomb] = server().mine;
  assert.equal(tomb.deleted, true);
  for (const k of ['name', 'date', 'time', 'quantity', 'alcoholContent', 'category', 'rating', 'tsUtc']) {
    assert.equal(tomb[k], null, `serveur : ${k} effacé`);
  }
  assert.deepEqual(server().myProfile, { shareBac: false, shareHistory: false, bacWeight: null, bacGender: null,
    bacHeight: null, bacBirthDate: null, bacBeta: null },
    'profil : ni historique, ni aucune donnée du calcul');
  // Une nouvelle boisson n'est pas publiée non plus.
  await act(() => ctx.window.addDrink({ name: 'Rouge', category: 'Vin', quantity: 12, unit: 'cL',
    alcoholContent: 13, date: ctx.window.localDate(), time: '13:00' }), 1000);
  assert.equal(mine().length, 0);
});

test('Historique réactivé : tout le catalogue repart', async () => {
  await act(() => engine().setShareHistory(true), 600);
  assert.deepEqual(mine().map(r => r.name).sort(), ['Pils', 'Rouge']);
  assert.equal(server().myProfile.shareHistory, true);
  assert.equal(server().myProfile.shareBac, true, 'préférence BAC conservée');
});

test('chez les autres : un membre sans historique est signalé, non classé', async () => {
  const srv = server();
  srv.members[0].shareHistory = false;   // Léa ne partage plus son historique
  ctx.window.localStorage.setItem('alconote.mock.server', JSON.stringify(srv));
  await act(() => engine().refreshNow());
  const lea = engine().state.members.find(m => m.displayName === 'Léa');
  assert.equal(lea.shareHistory, false);
  await ctx.clickAria(/^Amis$/, 400);
  await ctx.waitFor(() => ctx.text().includes('Historique non partagé'), { label: 'liste' });
  const { rankLeaderboard, LEADERBOARD_STATS, resolveComparePerson } = ctx.window;
  const person = resolveComparePerson(lea.userId, engine().state.members, {});
  assert.equal(person.historyHidden, true);
  const board = rankLeaderboard([{ id: 'x', name: 'Léa', historyHidden: true, profile: { grams: 10 } }],
    LEADERBOARD_STATS[0]);
  assert.equal(board.unranked[0].reason, 'Historique non partagé');
});
