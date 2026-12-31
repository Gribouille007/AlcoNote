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
  assert.deepEqual(server().myProfile, { shareBac: false, shareHistory: false, shareRatings: true, bacWeight: null, bacGender: null,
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

// Lancement avec un compte connecté : réglages relus, puis compte réconcilié.
const relaunch = () => act(async () => { await engine().reload(); await ctx.window.accountEngine.reload(); }, 1500);
const addPast = (name) => ctx.window.addDrink({ name, category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 5,
  date: '2026-03-01', time: '20:00' });

test('partage coupé : il le reste au lancement suivant, rien de nouveau ne part', async () => {
  await act(() => engine().setEnabled(false));
  try {
    await act(() => addPast('Privée'), 900);
    assert.ok(!mine().some(r => r.name === 'Privée'), 'coupé : rien ne part');
    await relaunch();
    assert.ok(!mine().some(r => r.name === 'Privée'), 'boisson notée partage coupé : jamais publiée');
    assert.equal(engine().state.enabled, false, 'le choix tient après un lancement');
  } finally { await act(() => engine().setEnabled(true), 900); }
});

test('partage coupé : il le reste après une déconnexion puis une reconnexion', async () => {
  await act(() => engine().setEnabled(false));
  const before = mine().length;
  try {
    await act(() => ctx.window.accountEngine.signOut());
    await act(() => addPast('Entre deux connexions'), 900);
    await act(() => ctx.window.accountEngine.signIn('moi@exemple.test', 'motdepasse'), 1500);
    assert.equal(engine().state.enabled, false);
    assert.equal(mine().length, before, 'rien ne part');
    assert.ok(engine().state.groupId, 'le groupe du compte est retrouvé, prêt à être rallumé');
  } finally { await act(() => engine().setEnabled(true), 900); }
  assert.ok(mine().some(r => r.name === 'Entre deux connexions'), 'rallumé : tout repart');
});

test('boisson supprimée pendant que je suis déconnecté : elle disparaît aussi chez les amis', async () => {
  await act(() => addPast('Supprimée déconnecté'), 900);
  assert.ok(mine().some(r => r.name === 'Supprimée déconnecté'));
  await act(() => ctx.window.accountEngine.signOut());
  await act(async () => ctx.window.deleteDrink((await ctx.window.dbManager.getAllDrinks()).find(d => d.name === 'Supprimée déconnecté').id));
  await act(() => ctx.window.accountEngine.signIn('moi@exemple.test', 'motdepasse'), 1500);
  await act(() => engine().refreshNow());
  assert.ok(!mine().some(r => r.name === 'Supprimée déconnecté'));
});

// Réinstallation : plus rien sur l'appareil, réglages de partage compris.
async function newPhone() {
  const { window: w } = ctx;
  await act(() => w.accountEngine.backupNow());
  await act(() => w.accountEngine.signOut());
  for (const k of Object.keys(w.localStorage)) if (k.startsWith('alconote.account.')) w.localStorage.removeItem(k);
  await act(async () => {
    await w.clearAllData();
    await w.dbManager.db.settings.filter(r => r.key.startsWith('share.')).delete();
    await engine().reload();
  });
}
const signIn = () => act(() => ctx.window.accountEngine.signIn('moi@exemple.test', 'motdepasse'), 1500);

test('nouveau téléphone, partage coupé sur l’ancien : il reste coupé', async () => {
  const { window: w } = ctx;
  await act(() => engine().setEnabled(false));
  await act(() => addPast('Jamais partagée'), 900);
  await newPhone();
  await signIn();
  assert.ok((await w.dbManager.getAllDrinks()).some(d => d.name === 'Jamais partagée'), 'journal restauré');
  assert.equal(engine().state.enabled, false);
  assert.ok(!mine().some(r => r.name === 'Jamais partagée'), 'rien ne part');
  await relaunch();
  assert.equal(engine().state.enabled, false, 'ni au lancement suivant');
  await act(() => engine().setEnabled(true), 900);
  assert.equal(server().shareEnabled, true);
  assert.ok(mine().some(r => r.name === 'Jamais partagée'), 'rallumé par l’utilisateur : tout part');
});

test('nouveau téléphone : historique et notes retirés ne repartent pas à la connexion', async () => {
  const { window: w } = ctx;
  await act(() => w.saveRating('Pils', 4));
  await act(() => engine().setShareRatings(false));
  await act(() => engine().setShareHistory(false), 900);
  assert.equal(mine().length, 0, 'historique retiré du serveur');
  assert.equal(server().myProfile.shareHistory, false);
  await newPhone();
  // Première connexion : mon profil ne se lit pas. Rien ne part dans le doute.
  const tr = w.getTransport();
  const real = tr.myProfile;
  tr.myProfile = async () => { throw new TypeError('Failed to fetch'); };
  try { await signIn(); } finally { tr.myProfile = real; }
  assert.ok((await w.dbManager.getAllDrinks()).length > 0, 'journal restauré');
  assert.equal(mine().length, 0, 'choix illisibles : rien n’est publié');
  await relaunch();
  assert.ok(engine().state.groupId, 'groupe retrouvé au lancement suivant');
  assert.equal(mine().length, 0, 'aucune boisson republiée sans nouvel accord');
  assert.equal(server().myProfile.shareHistory, false, 'toujours « Historique non partagé » chez les amis');
  await act(() => engine().setShareHistory(true), 900);
  assert.ok(mine().length > 0 && mine().every(r => r.rating === 0), 'historique rendu : les notes restent retirées');
});

test('nouveau téléphone : notes retirées seules, elles le restent et l’historique repart', async () => {
  const { window: w } = ctx;
  await act(() => w.saveRating('Pils', 4));
  await act(() => engine().setShareRatings(false), 900);
  assert.equal(server().myProfile.shareRatings, false, 'le serveur retient le choix');
  await newPhone();
  await signIn();
  assert.equal(engine().state.shareRatings, false);
  assert.equal(engine().state.shareHistory, true);
  assert.ok(mine().length > 0 && mine().every(r => r.rating === 0));
  await act(() => engine().setShareRatings(true), 900);
  assert.equal(server().myProfile.shareRatings, true);
  assert.ok(mine().some(r => r.rating === 4), 'rallumées par l’utilisateur');
});

const signOut = () => act(() => ctx.window.accountEngine.signOut());
const remove = (name) => act(async () => ctx.window.deleteDrink((await ctx.window.dbManager.getAllDrinks()).find(d => d.name === name).id));

test('suppression hors ligne pas encore partie, puis déconnexion : retirée à la reconnexion', async () => {
  const tr = ctx.window.getTransport();
  await act(() => addPast('Retrait en attente'), 900);
  const real = tr.pushTombstones;
  tr.pushTombstones = async () => { throw new TypeError('Failed to fetch'); };
  try { await remove('Retrait en attente'); await act(() => engine().refreshNow()); await signOut(); }
  finally { tr.pushTombstones = real; }
  assert.ok(mine().some(r => r.name === 'Retrait en attente'));
  await signIn();
  await act(() => engine().refreshNow());
  assert.ok(!mine().some(r => r.name === 'Retrait en attente'));
  assert.equal(await ctx.window.dbManager.getSetting('share.signedOut'), null, 'une seule fois');
});

test('base vidée par le navigateur pendant la déconnexion : rien n’est retiré chez les amis', async () => {
  const { window: w } = ctx;
  const before = mine().map(r => r.uid).sort();
  assert.ok(before.length > 1);
  await signOut();
  await act(async () => { await Promise.all(w.dbManager.db.tables.map(t => t.clear())); await engine().reload(); });
  await act(() => addPast('Seule après la purge'));
  // Pas de restauration : la sauvegarde en ligne est illisible.
  const tr = w.getTransport();
  const real = tr.recordsSummary;
  tr.recordsSummary = async () => { throw new TypeError('Failed to fetch'); };
  try {
    await signIn();
    await act(async () => { if (!engine().state.enabled) await engine().setEnabled(true); await engine().refreshNow(); }, 900);
    const now = new Set(mine().map(r => r.uid));
    assert.deepEqual(before.filter(uid => !now.has(uid)), []);
  } finally { tr.recordsSummary = real; }
});
