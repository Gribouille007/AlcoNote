// Comptes : connexion, liaison de l'ancienne identité anonyme (groupe et rôle
// conservés), sauvegarde en ligne automatique et restauration sur un nouveau
// téléphone. Transport mock (comptes, liens et sauvegardes en localStorage).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
test.before(async () => {
  ctx = await bootApp({ account: false });
  await ctx.waitFor(() => ctx.text().includes('Bière'), { label: 'seed' });
});
test.after(() => ctx && ctx.cleanup());

const W = () => ctx.window;
const share = () => W().shareEngine;
const account = () => W().accountEngine;
const db = () => W().dbManager;
const ls = () => W().localStorage;
const backups = () => JSON.parse(ls().getItem('alconote.mock.backups') || '{}');
const confirmButtons = () => ctx.qa('[aria-labelledby="alco-confirm-title"] button');
async function answerConfirm(confirm) {
  await ctx.waitFor(() => confirmButtons().length >= 2, { label: 'dialogue' });
  const [cancel, ok] = confirmButtons();
  await ctx.act(async () => { ctx.click(confirm ? ok : cancel); await ctx.sleep(400); });
}

test('helpers purs : session stockée, retour OAuth, messages, fournisseurs', () => {
  const { storedAuthUser, urlHasAuthCallback, accountErrorMessage, authProviders, randomTicket } = W();
  const cfg = { SUPABASE_URL: 'https://abcd.supabase.co' };
  const store = { getItem: (k) => k === 'sb-abcd-auth-token'
    ? JSON.stringify({ user: { id: 'u1', email: 'a@b.c', is_anonymous: false, app_metadata: { provider: 'google' } } }) : null };
  assert.deepEqual({ ...storedAuthUser(cfg, store) }, { userId: 'u1', email: 'a@b.c', anonymous: false, provider: 'google' });
  assert.equal(storedAuthUser(cfg, { getItem: () => '{pas du json' }), null);
  assert.equal(storedAuthUser({}, store), null);
  assert.ok(urlHasAuthCallback({ hash: '#access_token=x&type=recovery', search: '' }));
  assert.ok(urlHasAuthCallback({ hash: '', search: '?code=abc' }));
  assert.ok(!urlHasAuthCallback({ hash: '', search: '?tab=stats' }));
  assert.match(accountErrorMessage(new Error('Invalid login credentials')), /incorrect/);
  assert.match(accountErrorMessage(new Error('User already registered')), /existe déjà/);
  assert.match(accountErrorMessage(new Error('Unsupported provider: provider is not enabled')), /pas encore activée/);
  assert.match(accountErrorMessage(new TypeError('Failed to fetch')), /Internet/);
  assert.deepEqual([...authProviders({ AUTH_PROVIDERS: ['google', 'apple', 'inconnu'] })], ['google', 'apple']);
  assert.deepEqual([...authProviders({})], ['google']);
  const t = randomTicket();
  assert.match(t, /^[0-9a-f]{64}$/);
  assert.notEqual(t, randomTicket());
});

test('sans compte : l’onglet Amis propose de se connecter, le partage refuse', async () => {
  await ctx.clickAria(/^Amis$/, 300);
  assert.match(ctx.text(), /Continuer avec Google/);
  assert.match(ctx.text(), /Créer un compte/);
  assert.doesNotMatch(ctx.text(), /Activer le partage/);
  await assert.rejects(() => share().setEnabled(true).then(() => share().createGroup()), /account required/);
});

let anonId, groupId;
test('ancienne identité anonyme dans un groupe : bandeau d’invitation à créer un compte', async () => {
  // Installation d'avant les comptes : session anonyme, groupe créé avec elle.
  anonId = 'anon-legacy-1';
  ls().setItem('alconote.mock.uid', anonId);
  await ctx.act(async () => {
    await share().setDisplayName('Moi');
    await share().setEnabled(true);
    await share().createGroup();
    await ctx.sleep(400);
  });
  groupId = share().state.groupId;
  assert.ok(groupId);
  assert.equal(share().state.creatorId, anonId);
  await ctx.act(async () => { await account().reload(); await ctx.sleep(200); });
  assert.equal(W().accountState.user.anonymous, true);
  assert.match(ctx.text(), /Crée ton compte pour garder ton groupe/);
});

test('création du compte : même groupe, toujours admin, sauvegarde envoyée', async () => {
  await db().addDrink({ name: 'Pils', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 5, date: '2026-03-01', time: '20:00' });
  await ctx.act(async () => {
    await account().signUp('moi@exemple.test', 'motdepasse');
    await ctx.sleep(400);
  });
  const s = share().state;
  const me = W().accountState.user;
  assert.equal(me.anonymous, false);
  assert.notEqual(me.userId, anonId, 'vrai compte, nouvel uid');
  assert.equal(s.userId, me.userId);
  assert.equal(s.groupId, groupId, 'groupe conservé');
  assert.equal(s.creatorId, me.userId, 'rôle d’admin transféré');
  assert.ok(s.members.some((m) => m.displayName === 'Léa'), 'amis toujours là');
  assert.equal(ls().getItem('alconote.account.linkTicket'), null, 'ticket consommé');
  const b = backups()[me.userId];
  assert.ok(b, 'sauvegarde en ligne créée');
  assert.deepEqual(b.data.drinks.map((d) => d.name), ['Pils']);
  assert.ok(!b.data.settings.some((r) => r.key.startsWith('share.')), 'sans l’état de partage de l’appareil');
  assert.doesNotMatch(ctx.text(), /Crée ton compte pour garder ton groupe/);
});

test('modification du journal : la sauvegarde suit (envoi différé)', async () => {
  const me = W().accountState.user.userId;
  await ctx.act(async () => {
    await W().addDrink({ name: 'Leffe', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 6.6, date: '2026-03-02', time: '21:00' });
    await ctx.sleep(50);
  });
  assert.equal(ls().getItem('alconote.account.dirty'), '1');
  await ctx.act(async () => { await account().backupNow(); });
  assert.deepEqual(backups()[me].data.drinks.map((d) => d.name).sort(), ['Leffe', 'Pils']);
  assert.equal(ls().getItem('alconote.account.dirty'), '0');
});

test('nouveau téléphone : connexion ⇒ journal restauré et groupe retrouvé, sans rien saisir', async () => {
  // « Désinstallation » : session, journal et état de partage disparaissent ;
  // le serveur (mock) survit.
  await ctx.act(async () => { await account().signOut(); await ctx.sleep(100); });
  assert.equal(share().state.groupId, null, 'déconnecté : le groupe quitte l’appareil');
  for (const k of Object.keys(ls())) if (k.startsWith('alconote.account.')) ls().removeItem(k);
  await ctx.act(async () => { await W().clearAllData(); await ctx.sleep(100); });
  assert.equal((await db().getAllDrinks()).length, 0);

  await ctx.act(async () => { await account().signIn('moi@exemple.test', 'motdepasse'); await ctx.sleep(500); });
  assert.deepEqual((await db().getAllDrinks()).map((d) => d.name).sort(), ['Leffe', 'Pils'], 'journal restauré');
  const s = share().state;
  assert.equal(s.groupId, groupId, 'groupe retrouvé');
  assert.equal(s.creatorId, s.userId, 'toujours admin');
});

test('autre compte sur un téléphone déjà rempli : on demande avant d’écraser', async () => {
  await ctx.act(async () => { await account().signOut(); await ctx.sleep(100); });
  await ctx.act(async () => { await account().signUp('autre@exemple.test', 'motdepasse2'); await ctx.sleep(300); });
  const other = W().accountState.user.userId;
  assert.ok(backups()[other], 'le journal de ce téléphone devient la sauvegarde du nouveau compte');
  await ctx.act(async () => { await account().signOut(); await ctx.sleep(100); });
  await db().addDrink({ name: 'Locale', category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, date: '2026-03-03', time: '20:00' });

  const before = backups();
  let done;
  await ctx.act(async () => { done = account().signIn('moi@exemple.test', 'motdepasse'); await ctx.sleep(300); });
  assert.match(ctx.text(), /Restaurer ta sauvegarde \?/);
  await answerConfirm(false);   // « Garder ce téléphone »
  assert.match(ctx.text(), /Remplacer la sauvegarde en ligne \?/);
  await answerConfirm(false);   // annulé (ou fenêtre fermée) : rien n'est écrit
  await ctx.act(async () => { await done; });
  const me = W().accountState.user.userId;
  const local = (await db().getAllDrinks()).length;
  assert.ok((await db().getAllDrinks()).some((d) => d.name === 'Locale'), 'journal local gardé');
  assert.deepEqual(backups()[me], before[me], 'sauvegarde en ligne intacte');
  assert.notEqual(ls().getItem('alconote.account.owner'), me, 'ce téléphone n’est pas la copie du compte');
  await ctx.act(async () => { await account().backupNow(); });
  assert.deepEqual(backups()[me], before[me], 'même un envoi manuel n’écrase pas');

  // Lancement suivant : la question revient ; confirmer le remplacement envoie ce journal.
  await ctx.act(async () => { done = account().reload(); await ctx.sleep(300); });
  await answerConfirm(false);
  await answerConfirm(true);
  await ctx.act(async () => { await done; });
  assert.equal(ls().getItem('alconote.account.owner'), me);
  assert.equal(backups()[me].drinks, local, 'sauvegarde remplacée par ce téléphone');
});

test('Paramètres › Compte : e-mail affiché, suppression du compte confirmée', async () => {
  await ctx.clickAria(/Ouvrir les paramètres/, 350);
  assert.match(ctx.text(), /moi@exemple\.test/);
  assert.match(ctx.text(), /Dernière sauvegarde/);
  const me = W().accountState.user.userId;
  await ctx.clickText(/^Supprimer mon compte$/);
  await answerConfirm(true);
  assert.equal(W().hasAccount(), false);
  assert.equal(backups()[me], undefined, 'sauvegarde supprimée');
  assert.ok((await db().getAllDrinks()).length > 0, 'journal local intact');
  assert.match(ctx.text(), /Se connecter ou créer un compte/);
});
