// Réinstallation : l'identité de partage est un compte ANONYME (session dans
// le stockage du navigateur). Désinstaller l'app la détruit ; sans la clé de
// récupération, la réinstallation repartait d'une identité neuve — groupe,
// rôle de créateur et historique partagé perdus. Ces tests rejouent les deux
// chemins de retour : clé saisie à la main, et import d'une sauvegarde.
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

const engine = () => ctx.window.shareEngine;
const db = () => ctx.window.dbManager;
const transport = () => ctx.window.getTransport();

// « Désinstallation » : la session anonyme (uid mock) et TOUS les réglages
// share.* disparaissent ; le « serveur » (mock) survit, comme Supabase.
async function uninstall() {
  ctx.window.localStorage.removeItem('alconote.mock.uid');
  const all = await db().getAllSettings();
  for (const k of Object.keys(all)) if (k.startsWith('share.')) await db().setSetting(k, null);
  await ctx.act(async () => { await engine().reload(); await ctx.sleep(100); });
}

const password = 'Exemple de mot de passe';
let key, groupId, firstUid, backup;

test('création de groupe : je suis admin et ma clé est enregistrée', async () => {
  await ctx.act(async () => {
    await engine().setDisplayName('Moi');
    await engine().setEnabled(true);
    await engine().createGroup();
    await ctx.sleep(400);
  });
  const s = engine().state;
  firstUid = s.userId;
  groupId = s.groupId;
  key = s.recoveryKey;
  assert.ok(groupId, 'groupe créé');
  assert.equal(s.creatorId, firstUid, 'créateur = moi');
  assert.ok(ctx.window.isRecoveryKeyComplete(key), `clé complète (${key})`);
  assert.equal(await db().getSetting('share.recoveryKey'), key, 'clé persistée (donc exportée)');
  assert.equal(await db().getSetting('share.recoveryKeyUid'), firstUid, 'clé présentée pour mon uid');
  const plain = JSON.parse(await db().exportData());
  assert.ok(!plain.settings.some(row => row.key.startsWith('share.')));
  backup = await db().exportData({ password });
  assert.ok(!backup.includes(key), 'clé protégée dans le fichier chiffré');
});

test('réinstallation + clé saisie : groupe ET rôle d’admin retrouvés', async () => {
  await uninstall();
  assert.equal(engine().state.groupId, null, 'plus de groupe après désinstallation');
  await ctx.act(async () => { await engine().setEnabled(true); await ctx.sleep(150); });
  const s = engine().state;
  assert.notEqual(s.userId, firstUid, 'nouvelle identité anonyme');
  assert.notEqual(s.recoveryKey, key, 'une clé neuve a été générée');

  let r;
  await ctx.act(async () => {
    // Saisie « à la main » : minuscules, sans tirets.
    r = await engine().restoreWithKey(key.toLowerCase().replace(/-/g, ' '));
    await ctx.sleep(300);
  });
  assert.equal(r.status, 'restored');
  assert.equal(r.isCreator, true, 'rôle d’admin rendu');
  assert.equal(s.groupId, groupId, 'même groupe');
  assert.equal(s.creatorId, s.userId, 'créateur = ma nouvelle identité');
  assert.equal(s.recoveryKey, key, 'je garde mon ancienne clé');
  assert.ok(s.members.some((m) => m.userId === s.userId), 'membre, pas exclu');
  assert.ok(s.members.some((m) => m.displayName === 'Léa'), 'amis toujours là');
});

test('réinstallation + import de sauvegarde : restauration AUTOMATIQUE', async () => {
  const beforeUid = engine().state.userId;
  await uninstall();
  await ctx.act(async () => {
    await db().importData(backup, password);   // sauvegarde prise AVANT la 1re réinstallation
    await engine().reload();
    await ctx.sleep(400);
  });
  const s = engine().state;
  assert.notEqual(s.userId, beforeUid, 'encore une nouvelle identité');
  assert.equal(s.groupId, groupId, 'groupe retrouvé sans rien saisir');
  assert.equal(s.creatorId, s.userId, 'toujours admin');
  assert.equal(await db().getSetting('share.recoveryKeyUid'), s.userId, 'clé rattachée au nouvel uid');
  assert.ok(s.members.some((m) => m.userId === s.userId), 'le pull ne m’a pas pris pour un exclu');
});

test('appareil inchangé : la clé n’est PAS re-présentée à chaque lancement', async () => {
  const tr = transport();
  const real = tr.claimIdentity.bind(tr);
  let calls = 0;
  tr.claimIdentity = async (...a) => { calls++; return real(...a); };
  try {
    await ctx.act(async () => { await engine().reload(); await ctx.sleep(200); });
  } finally { tr.claimIdentity = real; }
  assert.equal(calls, 0, 'aucun claim (deux appareils ne se volent pas l’identité)');
});

test('clé inconnue : refusée avec un message clair, rien ne change', async () => {
  const before = { ...engine().state };
  await assert.rejects(() => engine().restoreWithKey('AAAAA-AAAAA-AAAAA-AAAAA'),
    (e) => ctx.window.shareErrorMessage(e).includes('Clé de récupération inconnue'));
  await assert.rejects(() => engine().restoreWithKey('ABCD-EFGH'), /invalid recovery key/);
  const s = engine().state;
  assert.equal(s.groupId, before.groupId);
  assert.equal(s.creatorId, before.creatorId);
  assert.equal(s.recoveryKey, before.recoveryKey, 'clé locale intacte');
});
