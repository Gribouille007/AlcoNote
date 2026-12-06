// « Tout effacer » en étant membre d'un groupe (constat I1, revue 2026-12-06).
// Choix produit : mes boissons sont RETIRÉES chez les amis (tombes) et le
// partage est coupé sur l'appareil, SANS quitter le groupe côté serveur
// (adhésion et rôle de créateur conservés) ; restaurer une sauvegarde me remet
// dans le groupe, avec mon rôle, et republie mes boissons.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx, backup, groupId, userId;
const engine = () => ctx.window.shareEngine;
const db = () => ctx.window.dbManager;
const srv = () => JSON.parse(ctx.window.localStorage.getItem('alconote.mock.server') || 'null');

async function pickFile(content) {
  const input = ctx.q('input[type="file"]');
  const file = new ctx.window.File([content], 'alconote.json', { type: 'application/json' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await ctx.act(async () => {
    input.dispatchEvent(new ctx.window.Event('change', { bubbles: true }));
    await ctx.sleep(300);
  });
}

test.before(async () => {
  ctx = await bootApp();
  await ctx.waitFor(() => ctx.text().includes('Bière'), { label: 'boot' });
  for (const name of ['A', 'B', 'C']) {
    await ctx.window.addDrink({ name, category: 'Bière', quantity: 25, unit: 'cL',
      alcoholContent: 5, date: '2026-12-05', time: '20:00' });
  }
  await ctx.act(async () => {
    await engine().setDisplayName('Moi');
    await engine().setEnabled(true);
    await engine().createGroup();
    await ctx.sleep(900);
  });
  await ctx.waitFor(() => (srv() && srv().mine || []).filter((r) => !r.deleted).length === 3,
    { label: '3 boissons publiées' });
  groupId = engine().state.groupId;
  userId = engine().state.userId;
  assert.ok(groupId && engine().state.creatorId === userId, 'créateur du groupe');
  backup = await db().exportData();
  await ctx.clickAria(/Ouvrir les paramètres/, 350);
  await ctx.waitFor(() => ctx.text().includes('Tout effacer'), { label: 'tiroir' });
});
test.after(() => ctx && ctx.cleanup());

test('serveur injoignable : seconde confirmation ; Annuler ne touche à rien', async () => {
  const tr = ctx.window.getTransport();
  const real = tr.pushTombstones;
  await db().addOutbox({ op: 'upsert', records: [] });
  tr.pushTombstones = async () => { throw new Error('offline'); };
  try {
    await ctx.clickText(/^Tout effacer$/, 300);
    await ctx.waitFor(() => /Effacer toutes les données \?/.test(ctx.text()), { label: 'Confirm' });
    const btn = ctx.qa('button').filter((b) => /^Tout effacer$/.test((b.textContent || '').trim())).pop();
    await ctx.act(async () => { ctx.click(btn); await ctx.sleep(400); });
    await ctx.waitFor(() => /Groupe injoignable/.test(ctx.text()), { label: '2e Confirm' });
    await ctx.clickText(/^Annuler$/, 400);
  } finally { tr.pushTombstones = real; }
  assert.equal((await db().getAllDrinks()).length, 3, 'rien effacé');
  assert.equal(engine().state.groupId, groupId, 'toujours dans le groupe');
  assert.ok((await db().getOutbox()).length >= 1, 'publications en attente conservées');
});

test('snapshot impossible (quota) : rien effacé, raison affichée, boissons republiées chez les amis', async () => {
  const realAdd = db().db.backups.add;
  db().db.backups.add = () => Promise.reject(new Error('QuotaExceededError'));
  try {
    await ctx.clickText(/^Tout effacer$/, 300);
    await ctx.waitFor(() => /Effacer toutes les données \?/.test(ctx.text()), { label: 'Confirm' });
    const btn = ctx.qa('button').filter((b) => /^Tout effacer$/.test((b.textContent || '').trim())).pop();
    await ctx.act(async () => { ctx.click(btn); await ctx.sleep(600); });
    await ctx.waitFor(() => /Sauvegarde de sécurité impossible/.test(ctx.text()), { label: 'toast explicite' });
  } finally { db().db.backups.add = realAdd; }
  assert.equal((await db().getAllDrinks()).length, 3, 'rien effacé');
  await ctx.waitFor(() => srv().mine.filter((r) => !r.deleted).length === 3,
    { label: 'republiées après l’échec', timeout: 8000 });
});

test('Tout effacer : le dialogue prévient que mes boissons seront retirées du groupe', async () => {
  await ctx.clickText(/^Tout effacer$/, 300);
  await ctx.waitFor(() => /Effacer toutes les données \?/.test(ctx.text()), { label: 'Confirm' });
  assert.match(ctx.text(), /retirées chez tes amis/);
});

test('confirmé : tombes pour toutes mes boissons, partage coupé, adhésion serveur conservée', async () => {
  const btn = ctx.qa('button').filter((b) => /^Tout effacer$/.test((b.textContent || '').trim())).pop();
  await ctx.act(async () => { ctx.click(btn); await ctx.sleep(900); });
  await ctx.waitFor(async () => (await db().getAllDrinks()).length === 0, { label: 'données effacées' });
  const mine = srv().mine;
  assert.equal(mine.length, 3);
  assert.ok(mine.every((r) => r.deleted), 'toutes mes boissons retirées chez les amis');
  assert.equal(engine().state.enabled, false, 'partage coupé sur l’appareil');
  assert.equal(engine().state.groupId, null);
  assert.equal(srv().groupId, groupId, 'groupe toujours là côté serveur (pas de leave)');
  assert.equal((await db().getAllSharedDrinks()).length, 0, 'pool des amis purgé');
  assert.equal((await db().getOutbox()).length, 0, 'file d’envoi vide');
});

test('restaurer la sauvegarde : retour dans le groupe avec mon rôle, boissons republiées', async () => {
  await ctx.clickAria(/Ouvrir les paramètres/, 350).catch(() => {});
  await ctx.waitFor(() => ctx.q('input[type="file"]'), { label: 'tiroir' });
  await pickFile(backup);
  await ctx.waitFor(() => /Remplacer toutes les données \?/.test(ctx.text()), { label: 'Confirm import' });
  await ctx.clickText(/^Remplacer$/, 900);
  await ctx.waitFor(() => engine().state.groupId === groupId, { label: 'groupe retrouvé' });
  assert.equal(engine().state.enabled, true);
  assert.equal(engine().state.creatorId, userId, 'rôle de créateur conservé');
  await ctx.waitFor(() => srv().mine.filter((r) => !r.deleted).length === 3,
    { label: 'boissons republiées', timeout: 8000 });
});
