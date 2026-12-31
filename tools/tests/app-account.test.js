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
// Sauvegarde différentielle (mock de personal_backup_records).
const records = (uid) => Object.values(JSON.parse(ls().getItem('alconote.mock.records') || '{}')[uid] || {});
const liveDrinkNames = (uid) => records(uid).filter((r) => r.kind === 'drink' && !r.deleted).map((r) => r.payload.name).sort();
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
  const before = records(me).find((r) => r.kind === 'drink' && r.payload.name === 'Pils');
  await ctx.act(async () => { await account().backupNow(); });
  assert.deepEqual(liveDrinkNames(me), ['Leffe', 'Pils'], 'enregistrements à jour');
  assert.deepEqual(backups()[me].data.drinks.map((d) => d.name), ['Pils'],
    'après le premier envoi complet, l’ancienne ligne unique n’est plus réécrite');
  assert.equal(records(me).find((r) => r.uid === before.uid).updatedAt, before.updatedAt,
    'différentiel : la boisson inchangée n’est pas renvoyée');
  assert.equal(ls().getItem('alconote.account.dirty'), '0');
});

test('suppression : la pierre tombale part, la restauration ne fait pas revenir la boisson', async () => {
  const me = W().accountState.user.userId;
  const leffe = (await db().getAllDrinks()).find((d) => d.name === 'Leffe');
  await ctx.act(async () => { await W().deleteDrink(leffe.id); await ctx.sleep(50); });
  await ctx.act(async () => { await account().backupNow(); });
  assert.ok(records(me).find((r) => r.uid === leffe.uid).deleted, 'suppression envoyée');
  assert.deepEqual(liveDrinkNames(me), ['Pils']);
  assert.equal((await db().getBackupOutbox()).length, 0, 'outbox vidée après l’accusé');
  await ctx.act(async () => { await account().restoreFromAccount(); await ctx.sleep(100); });
  assert.deepEqual((await db().getAllDrinks()).map((d) => d.name), ['Pils'], 'restaurée sans la Leffe');
  // Remise en état pour la suite du parcours.
  await ctx.act(async () => {
    await W().addDrink({ name: 'Leffe', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 6.6, date: '2026-03-02', time: '21:00' });
    await account().backupNow();
  });
  assert.deepEqual(liveDrinkNames(me), ['Leffe', 'Pils']);
});

test('coupure réseau : l’outbox garde le lot, la reprise l’envoie', async () => {
  const me = W().accountState.user.userId;
  const t = W().getTransport();
  const real = t.pushRecords;
  t.pushRecords = async () => { throw new Error('Failed to fetch'); };
  try {
    await ctx.act(async () => {
      await W().addDrink({ name: 'Kwak', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 8.4, date: '2026-03-04', time: '22:00' });
      await assert.rejects(() => account().backupNow(), /fetch/);
    });
  } finally { t.pushRecords = real; }
  const queued = await db().getBackupOutbox();
  assert.ok(queued.some((o) => o.kind === 'drink' && o.op === 'upsert'), 'en file');
  assert.deepEqual(liveDrinkNames(me), ['Leffe', 'Pils'], 'rien n’est parti');
  await ctx.act(async () => { await account().backupNow(); });
  assert.deepEqual(liveDrinkNames(me), ['Kwak', 'Leffe', 'Pils'], 'reprise');
  assert.equal((await db().getBackupOutbox()).length, 0);
});

test('contrôle de cohérence : un écart avec le serveur déclenche une resynchronisation', async () => {
  const me = W().accountState.user.userId;
  // Le serveur perd un enregistrement (restauration de base, bug…).
  const all = JSON.parse(ls().getItem('alconote.mock.records'));
  const kwak = Object.keys(all[me]).find((k) => all[me][k].payload && all[me][k].payload.name === 'Kwak');
  delete all[me][kwak];
  ls().setItem('alconote.mock.records', JSON.stringify(all));
  await ctx.act(async () => { await account().reload(); await ctx.sleep(300); });
  assert.deepEqual(liveDrinkNames(me), ['Kwak', 'Leffe', 'Pils'], 'renvoyé après l’écart');
});

test('erreur serveur passagère : jamais de restauration depuis l’ancienne ligne', async () => {
  const t = W().getTransport();
  const real = t.recordsSummary;
  const names = async () => (await db().getAllDrinks()).map((d) => d.name).sort();
  const before = await names();
  // Jeton expiré, 5xx… : l'erreur remonte, le journal local n'est pas touché.
  t.recordsSummary = async () => { throw Object.assign(new Error('JWT expired'), { code: 'PGRST301' }); };
  try {
    await ctx.act(async () => { await assert.rejects(() => account().restoreFromAccount(), /JWT expired/); });
  } finally { t.recordsSummary = real; }
  assert.deepEqual(await names(), before, 'journal intact, ancienne ligne (périmée) non restaurée');
  // Seule une table / RPC absente (schema.sql pas ré-exécuté) fait lire l'ancienne ligne.
  t.recordsSummary = async () => { throw Object.assign(new Error('Could not find the function'), { code: 'PGRST202' }); };
  try {
    await ctx.act(async () => { assert.equal(await account().restoreFromAccount(), true); await ctx.sleep(100); });
  } finally { t.recordsSummary = real; }
  assert.deepEqual(await names(), ['Pils'], 'repli sur l’ancienne ligne');
  await ctx.act(async () => { await account().restoreFromAccount(); await ctx.sleep(100); });
  assert.deepEqual(await names(), before, 'retour à la sauvegarde différentielle');
});

test('serveur pas encore migré : l’ancienne ligne part et la sauvegarde est réussie', async () => {
  const me = W().accountState.user.userId;
  const t = W().getTransport();
  const real = t.pushRecords;
  // Appareil encore avant la bascule (pas de marqueur de premier envoi complet).
  await db().rebaseBackupManifest([]);
  t.pushRecords = async () => { throw Object.assign(new Error('relation does not exist'), { code: '42P01' }); };
  try {
    await ctx.act(async () => { assert.equal(await account().backupNow({ force: true }), true); });
  } finally { t.pushRecords = real; }
  assert.equal(W().accountState.backupError, false, 'pas d’« Échec, réessaie »');
  assert.equal(ls().getItem('alconote.account.dirty'), '0');
  assert.deepEqual(backups()[me].data.drinks.map((d) => d.name).sort(), ['Kwak', 'Leffe', 'Pils'], 'ancienne ligne à jour');
  // Une fois la bascule faite, la même erreur n'est plus masquée.
  await ctx.act(async () => { await account().backupNow({ force: true }); });
  t.pushRecords = async () => { throw Object.assign(new Error('relation does not exist'), { code: '42P01' }); };
  try {
    await ctx.act(async () => {
      await W().addDrink({ name: 'Orval', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 6.2, date: '2026-03-05', time: '21:00' });
      await assert.rejects(() => account().backupNow(), /relation/);
    });
  } finally { t.pushRecords = real; }
  assert.equal(W().accountState.backupError, true);
  await ctx.act(async () => {
    await W().deleteDrink((await db().getAllDrinks()).find((d) => d.name === 'Orval').id);
    await account().backupNow({ force: true });
  });
  assert.deepEqual(liveDrinkNames(me), ['Kwak', 'Leffe', 'Pils']);
});

test('RÉGRESSION lancement : une lecture ratée du journal ne le fait pas remplacer par la sauvegarde', async () => {
  const names = async () => (await db().db.drinks.toArray()).map((d) => d.name).sort();
  await ctx.act(async () => {
    await W().addDrink({ name: 'Westmalle', category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 7, date: '2026-03-06', time: '21:00' });
    await ctx.sleep(300);   // affichée, pas encore envoyée (envoi différé)
  });
  const { drinks } = db().db, real = drinks.toArray;
  let failed = 0;
  drinks.toArray = () => { failed++; delete drinks.toArray; return Promise.reject(new Error('Connection to Indexed Database server lost')); };
  try { await ctx.act(async () => { await account().reload(); await ctx.sleep(300); }); }
  finally { delete drinks.toArray; }
  assert.equal(drinks.toArray, real);
  assert.equal(failed, 1, 'la lecture du lancement a bien échoué');
  assert.deepEqual(await names(), ['Kwak', 'Leffe', 'Pils', 'Westmalle'], 'journal gardé');
  // Relancée, l'app envoie la boisson en attente, puis on la retire pour la suite.
  await ctx.act(async () => { await account().reload(); await ctx.sleep(300); });
  assert.ok(liveDrinkNames(W().accountState.user.userId).includes('Westmalle'));
  await ctx.act(async () => {
    await W().deleteDrink((await db().getAllDrinks()).find((d) => d.name === 'Westmalle').id);
    await account().backupNow({ force: true });
  });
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
  assert.deepEqual((await db().getAllDrinks()).map((d) => d.name).sort(), ['Kwak', 'Leffe', 'Pils'], 'journal restauré (depuis les enregistrements)');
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
  const beforeRecords = JSON.stringify(records(me));
  assert.deepEqual(backups()[me], before[me], 'sauvegarde en ligne intacte');
  assert.notEqual(ls().getItem('alconote.account.owner'), me, 'ce téléphone n’est pas la copie du compte');
  await ctx.act(async () => { await account().backupNow(); });
  assert.deepEqual(backups()[me], before[me], 'même un envoi manuel n’écrase pas');
  assert.equal(JSON.stringify(records(me)), beforeRecords, 'enregistrements intacts');

  // Lancement suivant : la question revient ; confirmer le remplacement envoie ce journal.
  await ctx.act(async () => { done = account().reload(); await ctx.sleep(300); });
  await answerConfirm(false);
  await answerConfirm(true);
  await ctx.act(async () => { await done; });
  assert.equal(ls().getItem('alconote.account.owner'), me);
  assert.equal(liveDrinkNames(me).length, local, 'sauvegarde remplacée par ce téléphone (suppressions comprises)');
});

test('« Garder en ligne » : la question ne revient pas à chaque envoi', async () => {
  const me = W().accountState.user.userId;
  const liveBefore = records(me).filter((r) => !r.deleted).length;
  await ctx.act(async () => {
    await W().clearAllData();
    await W().addDrink({ name: 'Seule', category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, date: '2026-03-06', time: '20:00' });
    await ctx.sleep(50);
  });
  let done;
  await ctx.act(async () => { done = account().backupNow(); await ctx.sleep(200); });
  assert.match(ctx.text(), /Supprimer de la sauvegarde en ligne \?/);
  await answerConfirm(false);   // « Garder en ligne »
  await ctx.act(async () => { await done; });
  // Envoi suivant (nouvelle boisson) : pas de nouvelle question, suppressions toujours retenues.
  await ctx.act(async () => {
    await W().addDrink({ name: 'Encore', category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, date: '2026-03-06', time: '21:00' });
    done = account().backupNow();
    await ctx.sleep(200);
  });
  assert.equal(confirmButtons().length, 0, 'aucun dialogue');
  await ctx.act(async () => { await done; });
  assert.ok(liveDrinkNames(me).includes('Encore'), 'les ajouts partent');
  assert.ok(records(me).filter((r) => !r.deleted).length >= liveBefore, 'rien n’a été supprimé en ligne');
});

test('changement de compte + erreur serveur passagère : rien n’est envoyé sur une empreinte périmée', async () => {
  const me = W().accountState.user.userId;
  const t = W().getTransport();
  const real = t.pullRecords;
  await ctx.act(async () => { await account().signOut(); await ctx.sleep(100); });
  t.pullRecords = async () => { throw Object.assign(new Error('JWT expired'), { code: 'PGRST301' }); };
  let done, other, before;
  try {
    await ctx.act(async () => { done = account().signIn('autre@exemple.test', 'motdepasse2'); await ctx.sleep(300); });
    other = W().accountState.user.userId;
    before = { records: JSON.stringify(records(other)), legacy: JSON.stringify(backups()[other]) };
    await answerConfirm(false);   // « Garder ce téléphone »
    await answerConfirm(true);    // « Remplacer » : le recalage échoue ensuite
    await ctx.act(async () => { await done; await account().backupNow({ force: true }); });
  } finally { t.pullRecords = real; }
  assert.equal(ls().getItem('alconote.account.owner'), me, 'ce téléphone ne devient pas la copie du nouveau compte');
  assert.equal(JSON.stringify(records(other)), before.records, 'aucun envoi différentiel sur l’empreinte de l’ancien compte');
  assert.equal(JSON.stringify(backups()[other]), before.legacy, 'ancienne ligne intacte');
  // Lancement suivant, serveur rétabli : la question revient et le remplacement est complet.
  const local = (await db().getAllDrinks()).map((d) => d.name).sort();
  await ctx.act(async () => { done = account().reload(); await ctx.sleep(300); });
  await answerConfirm(false);
  await answerConfirm(true);
  await ctx.act(async () => { await done; });
  assert.equal(ls().getItem('alconote.account.owner'), other);
  assert.deepEqual(liveDrinkNames(other), local, 'toutes les boissons envoyées, pas seulement les modifiées');
  // Retour au compte principal pour la suite.
  await ctx.act(async () => { await account().signOut(); await ctx.sleep(100); });
  await ctx.act(async () => { done = account().signIn('moi@exemple.test', 'motdepasse'); await ctx.sleep(300); });
  await answerConfirm(true);    // « Restaurer »
  await ctx.act(async () => { await done; });
  assert.equal(ls().getItem('alconote.account.owner'), me);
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
  assert.equal(records(me).length, 0, 'enregistrements supprimés');
  assert.ok((await db().getAllDrinks()).length > 0, 'journal local intact');
  assert.match(ctx.text(), /Se connecter ou créer un compte/);
});

const past = (name) => ({ name, category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 5, date: '2026-03-08', time: '20:00' });

test('gros journal, coupure entre deux lots : la reprise envoie le reste, et seulement le reste', async () => {
  await ctx.act(async () => { await account().signUp('lots@exemple.test', 'motdepasse'); await ctx.sleep(300); });
  const me = W().accountState.user.userId;
  await db().db.drinks.bulkAdd(Array.from({ length: 700 }, (_, i) => ({ ...past(`Lot ${i}`), quantityInCL: 33, uid: `lot-${i}` })));
  const t = W().getTransport();
  const real = t.pushRecords;
  const sent = [];
  let calls = 0;
  t.pushRecords = async (rows) => {
    if (++calls === 2) throw new TypeError('Failed to fetch');
    sent.push(...rows.map((r) => r.uid));
    return real.call(t, rows);
  };
  try {
    await ctx.act(async () => { await assert.rejects(() => account().backupNow(), /fetch/); });
    const first = sent.length;
    assert.ok(first > 0 && first < 700, 'coupé au milieu');
    await ctx.act(async () => { await account().backupNow(); });
  } finally { t.pushRecords = real; }
  assert.equal(new Set(sent).size, sent.length, 'aucun enregistrement envoyé deux fois');
  assert.equal(liveDrinkNames(me).filter((n) => n.startsWith('Lot ')).length, 700, 'tout est en ligne');
  assert.equal((await db().getBackupOutbox()).length, 0);
});

test('boisson ajoutée PENDANT l’envoi : elle part ensuite', async () => {
  const me = W().accountState.user.userId;
  const t = W().getTransport();
  const real = t.pushRecords;
  t.pushRecords = async (rows) => {
    t.pushRecords = real;
    await W().addDrink(past('Pendant'));
    return real.call(t, rows);
  };
  try {
    await ctx.act(async () => { await W().addDrink(past('Avant')); await account().backupNow(); await ctx.sleep(100); });
  } finally { t.pushRecords = real; }
  assert.ok(liveDrinkNames(me).includes('Avant'));
  assert.equal(ls().getItem('alconote.account.dirty'), '1', 'il reste du travail');
  // Ce que fait le lancement suivant (et l'envoi différé) : envoyer s'il reste du travail.
  await ctx.act(async () => { await account().reload(); await ctx.sleep(300); });
  assert.ok(liveDrinkNames(me).includes('Pendant'), 'sauvegardée au plus tard au lancement suivant');
  assert.equal(ls().getItem('alconote.account.dirty'), '0');
});

test('boisson ajoutée pendant la fin d’une restauration : elle part aussi', async () => {
  const me = W().accountState.user.userId;
  const t = W().getTransport();
  const real = t.pullRecords;
  t.pullRecords = async (o) => { if (!o.withPayload) await W().addDrink(past('Pendant la restauration')); return real.call(t, o); };
  try { await ctx.act(async () => { await account().restoreFromAccount(); }); }
  finally { t.pullRecords = real; }
  await ctx.act(async () => { await account().reload(); await ctx.sleep(300); });
  assert.ok(liveDrinkNames(me).includes('Pendant la restauration'));
});

test('envoi en cours : le travail reste noté « à faire » jusqu’à l’accusé (app fermée au milieu)', async () => {
  const t = W().getTransport();
  const real = t.pushRecords;
  let during;
  t.pushRecords = async (rows) => { during = ls().getItem('alconote.account.dirty'); return real.call(t, rows); };
  try { await ctx.act(async () => { await W().addDrink(past('Coupée')); await account().backupNow(); }); }
  finally { t.pushRecords = real; }
  assert.equal(during, '1');
  assert.equal(ls().getItem('alconote.account.dirty'), '0');
});

test('un réglage trop gros pour le serveur n’empêche pas les boissons de partir', async () => {
  const me = W().accountState.user.userId;
  await db().setSetting('session.names', JSON.stringify(Object.fromEntries(
    Array.from({ length: 420 }, (_, i) => [`session-${i}`, `Anniversaire de Camille ${i}`]))));
  try {
    await ctx.act(async () => { await W().addDrink(past('Après le gros réglage')); await account().backupNow().catch(() => {}); });
    assert.ok(liveDrinkNames(me).includes('Après le gros réglage'));
    const names = await db().getSetting('session.names');
    await ctx.act(async () => { await account().restoreFromAccount(); await ctx.sleep(300); });
    assert.equal(await db().getSetting('session.names'), names, 'restauré à l’identique');
  } finally {
    await db().setSetting('session.names', null);
    await ctx.act(async () => { await account().backupNow(); });
  }
});

test('liaison coupée par le réseau : le ticket est gardé, le lancement suivant rend groupe et rôle', async () => {
  await ctx.act(async () => { await account().signOut(); await ctx.sleep(100); });
  ls().setItem('alconote.mock.uid', 'anon-legacy-2');
  await ctx.act(async () => {
    await account().reload();
    await share().setEnabled(true);
    await share().createGroup();
    await ctx.sleep(300);
  });
  const gid = share().state.groupId;
  const t = W().getTransport();
  const real = t.finishLink;
  t.finishLink = async () => { throw new TypeError('Failed to fetch'); };
  try { await ctx.act(async () => { await account().signUp('liaison@exemple.test', 'motdepasse'); await ctx.sleep(300); }); }
  finally { t.finishLink = real; }
  assert.ok(ls().getItem('alconote.account.linkTicket'), 'ticket gardé');
  await ctx.act(async () => { await account().reload(); await ctx.sleep(300); });
  const s = share().state;
  assert.notEqual(s.userId, 'anon-legacy-2');
  assert.equal(s.groupId, gid, 'groupe retrouvé');
  assert.equal(s.creatorId, s.userId, 'rôle conservé');
  assert.equal(ls().getItem('alconote.account.linkTicket'), null, 'ticket consommé');
});

test('restauration : chaque catégorie retrouve SON icône et SA couleur', async () => {
  const looks = async () => {
    const st = await db().getAllSettings();
    return Object.fromEntries((await db().getAllCategories()).map((c) => [c.name, [st[`cat.icon.id.${c.id}`], st[`cat.color.id.${c.id}`]]])
      .filter(([, v]) => v[0] != null || v[1] != null));
  };
  const idOf = async (name) => (await db().getAllCategories()).find((c) => c.name === name).id;
  await ctx.act(async () => {
    await W().ensureCategory('Vin'); await W().ensureCategory('Hydromel'); await W().ensureCategory('Aquavit');
    await W().setCategoryIcon(await idOf('Vin'), 'Cocktail');
    await W().setCategoryColor(await idOf('Vin'), 120);
    await W().setCategoryColor(await idOf('Hydromel'), 0);
    await account().backupNow();
  });
  const before = await looks();
  assert.deepEqual(before, { Vin: ['Cocktail', '120'], Hydromel: [undefined, '0'] });
  for (let i = 0; i < 2; i++) {   // deux fois : les id d'une restauration resservent
    await ctx.act(async () => { assert.equal(await account().restoreFromAccount(), true); await ctx.sleep(100); });
    assert.deepEqual(await looks(), before);
    await ctx.act(async () => { await account().backupNow(); });
  }
});

test('« Garder ce téléphone » : les amis ne voient plus que ce journal, et pas avant la réponse', async () => {
  const published = () => JSON.parse(ls().getItem('alconote.mock.server')).mine.filter((r) => !r.deleted).map((r) => r.name).sort();
  await ctx.act(async () => { await account().backupNow(); await share().refreshNow(); });
  assert.ok(published().length > 1);
  // Second téléphone, même compte, autre journal.
  await ctx.act(async () => { await account().signOut(); await ctx.sleep(100); });
  for (const k of Object.keys(ls())) if (k.startsWith('alconote.account.')) ls().removeItem(k);
  await ctx.act(async () => {
    await W().clearAllData();
    await share().reload();
    await W().addDrink(past('Autre téléphone'));
    await ctx.sleep(100);
  });
  let done;
  await ctx.act(async () => { done = account().signIn('liaison@exemple.test', 'motdepasse'); await ctx.sleep(900); });
  await answerConfirm(false);   // « Garder ce téléphone »
  await answerConfirm(false);   // annulé : pas de réponse
  await ctx.act(async () => { await done; await share().refreshNow(); });
  assert.ok(published().length > 1, 'rien n’est retiré chez les amis');
  await ctx.act(async () => { done = account().reload(); await ctx.sleep(300); });
  await answerConfirm(false);
  await answerConfirm(true);    // « Remplacer »
  await ctx.act(async () => { await done; await ctx.sleep(900); });
  assert.deepEqual(published(), ['Autre téléphone']);
});

test('« Dernière sauvegarde » touché hors ligne : dit que le réseau manque', async () => {
  const nav = W().navigator;
  await ctx.act(async () => { await W().addDrink(past('Hors ligne')); await ctx.sleep(300); });
  await ctx.clickAria(/^Ouvrir les paramètres$/, 400);
  Object.defineProperty(nav, 'onLine', { value: false, configurable: true });
  try {
    await ctx.clickText(/^Dernière sauvegarde/, 300);
    assert.match(ctx.text(), /Pas de connexion Internet/);
    assert.ok(!/Rien à sauvegarder/.test(ctx.text()));
  } finally { delete nav.onLine; }
  await ctx.clickText(/^Dernière sauvegarde/, 400);
  assert.match(ctx.text(), /Sauvegarde envoyée/);
});
