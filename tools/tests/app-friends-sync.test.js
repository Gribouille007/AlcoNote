// Moteur de partage — régressions de synchronisation (app réelle, transport
// mock) : pull sérialisé (« Télécharger tout l'historique » pendant un pull
// en vol), départ du groupe PENDANT un pull, file d'envoi d'un ancien groupe,
// cache du pool (pas de relecture IndexedDB sur un bump anodin).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
test.before(async () => {
  ctx = await bootApp();
  await ctx.waitFor(() => ctx.text().includes('Bière'), { label: 'seed' });
  await ctx.act(async () => {
    await ctx.window.shareEngine.setDisplayName('Moi');
    await ctx.window.shareEngine.setEnabled(true);
    await ctx.window.shareEngine.createGroup();
    await ctx.sleep(450);
  });
});
test.after(() => ctx && ctx.cleanup());

const engine = () => ctx.window.shareEngine;
const dbm = () => ctx.window.dbManager;
const cursorKey = () => `share.cursor.${engine().state.groupId}`;

// Enveloppe pullSince : trace les curseurs demandés et peut retarder la réponse.
function spyPull(delayMs = 0) {
  const tr = ctx.window.getTransport();
  const real = tr.pullSince.bind(tr);
  const calls = [];
  tr.pullSince = async (cursor, opts) => {
    const call = { cursor, startedAt: Date.now(), endedAt: null };
    calls.push(call);
    // Lecture « serveur » D'ABORD, latence ENSUITE (réponse en transit) :
    // c'est pendant ce transit que l'utilisateur peut quitter le groupe.
    const r = await real(cursor, opts);
    if (delayMs) await ctx.sleep(delayMs);
    call.endedAt = Date.now();
    return r;
  };
  return { calls, restore: () => { tr.pullSince = real; } };
}

test('pull sérialisé : un 2e appel attend le 1er au lieu de rendre la main à vide', async () => {
  const spy = spyPull(150);
  let secondDone = false;
  await ctx.act(async () => {
    const p1 = engine().refreshNow();
    await ctx.sleep(20);
    const p2 = engine().refreshNow().then(() => { secondDone = true; });
    await ctx.sleep(40);
    assert.equal(secondDone, false, 'le 2e appel ne se résout pas avant la fin du pull en vol');
    await Promise.all([p1, p2]);
  });
  spy.restore();
  assert.ok(spy.calls.length >= 2, 'une passe supplémentaire a bien eu lieu');
  // Jamais deux pulls en parallèle.
  for (let i = 1; i < spy.calls.length; i++) {
    assert.ok(spy.calls[i].startedAt >= spy.calls[i - 1].endedAt, 'pulls strictement successifs');
  }
});

test('RÉGRESSION : « Télécharger tout l’historique » pendant un pull en vol repart bien de 0', async () => {
  // Curseur non nul (des pulls ont déjà eu lieu).
  assert.ok((await dbm().getSetting(cursorKey())) > 0, 'curseur avancé');
  const spy = spyPull(150);
  let err;
  await ctx.act(async () => {
    const inflight = engine().refreshNow();
    await ctx.sleep(20);
    err = await engine().pullFullHistory();
    await inflight;
  });
  spy.restore();
  assert.equal(err, null, 'pas d’erreur');
  const zero = spy.calls.find((c) => c.cursor === 0);
  assert.ok(zero, 'un pull est reparti du curseur 0');
  const first = spy.calls[0];
  assert.ok(zero.startedAt >= first.endedAt, 'APRÈS la fin du pull en vol (qui aurait réécrit le curseur)');
});

test('RÉGRESSION : quitter le groupe PENDANT un pull ne re-remplit pas le pool', async () => {
  // Curseur à 0 : le pull en vol va rapatrier TOUTES les boissons des amis.
  await dbm().setSetting(cursorKey(), 0);
  const spy = spyPull(150);
  await ctx.act(async () => {
    const inflight = engine().refreshNow();
    // Attendre que la requête soit PARTIE (refreshNow réconcilie d'abord).
    for (let i = 0; i < 100 && spy.calls.length === 0; i++) await ctx.sleep(5);
    assert.ok(spy.calls.length > 0, 'pull en vol');
    await engine().leaveGroup();
    await inflight;
    await ctx.sleep(50);
  });
  spy.restore();
  assert.equal(engine().state.groupId, null, 'groupe quitté');
  const pool = await dbm().getAllSharedDrinks();
  assert.equal(pool.length, 0, 'aucune boisson d’anciens amis réinjectée après la purge');
});

test('RÉGRESSION : la file d’envoi d’un ancien groupe est purgée / ignorée', async () => {
  // Élément résiduel visant un groupe qui n'est plus le mien.
  await dbm().addOutbox({ op: 'upsert', records: [{ uid: 'old-1', groupId: 'grp-ancien', authorId: 'x' }] });
  await ctx.act(async () => { await engine().createGroup(); await ctx.sleep(450); });
  assert.equal((await dbm().getOutbox()).length, 0, 'file vide après flush (élément étranger abandonné)');
  assert.ok(!engine().state.errorDetail, 'aucune erreur d’envoi bloquante');

  // Et un changement/départ de groupe purge la file restante.
  await dbm().addOutbox({ op: 'upsert', records: [{ uid: 'old-2', groupId: engine().state.groupId, authorId: 'x' }] });
  await ctx.act(async () => { await engine().leaveGroup(); await ctx.sleep(50); });
  assert.equal((await dbm().getOutbox()).length, 0, 'file purgée au départ du groupe');
});

test('cache du pool : un bump sans écriture ne relit PAS IndexedDB', async () => {
  await ctx.act(async () => { await engine().createGroup(); await ctx.sleep(450); });
  await ctx.clickAria(/Amis/, 300);
  await ctx.waitFor(() => ctx.text().includes('Léa'), { label: 'liste amis' });
  const real = dbm().getAllSharedDrinks.bind(dbm());
  let reads = 0;
  dbm().getAllSharedDrinks = async () => { reads++; return real(); };
  await ctx.act(async () => {
    // Bumps « anodins » : favori, pseudo… (aucune écriture du pool).
    await engine().toggleFavorite('mock-lea');
    await engine().toggleFavorite('mock-lea');
    ctx.window.shareBus.bump();
    await ctx.sleep(100);
  });
  dbm().getAllSharedDrinks = real;
  assert.equal(reads, 0, 'aucune relecture du sharedPool');
});

// ── BAC vu par les amis : aucune boisson d'un ami ne doit être perdue ──────

const MOCK_KEY = 'alconote.mock.server';
const readSrv = () => JSON.parse(ctx.window.localStorage.getItem(MOCK_KEY));
const writeSrv = (v) => ctx.window.localStorage.setItem(MOCK_KEY, JSON.stringify(v));
const leaRow = (uid, updatedAt, minsAgo = 600) => {
  const ms = Date.now() - minsAgo * 60000;
  const d = new Date(ms);
  return {
    uid, groupId: engine().state.groupId, authorId: 'mock-lea', tsUtc: ms,
    date: ctx.window.localDate(d), time: ctx.window.localTime(d),
    name: 'Pils', quantity: 25, unit: 'cL', quantityInCL: 25, alcoholContent: 5,
    category: 'Bière', rating: 0, updatedAt, deleted: false,
  };
};

test('RÉGRESSION : > 1000 boissons au MÊME updated_at (republication) — aucune perdue', async () => {
  await ctx.act(async () => { await engine().createGroup(); await ctx.sleep(450); });
  const srv = readSrv();
  const same = Date.now() - 3600000;
  // Lea republie tout son catalogue d'un coup : 1500 lignes au même watermark.
  for (let i = 0; i < 1500; i++) srv.drinks.push(leaRow(`bulk-${String(i).padStart(4, '0')}`, same, 2000 + i));
  writeSrv(srv);
  await ctx.act(async () => { await engine().pullFullHistory(); await ctx.sleep(200); });
  const pool = await dbm().getAllSharedDrinks();
  const bulk = pool.filter((r) => r.uid.startsWith('bulk-'));
  assert.equal(bulk.length, 1500, 'les 1500 lignes de même horodatage sont toutes rapatriées');
});

test('RÉGRESSION : boisson publiée « dans le passé » (horloge en retard / envoi lent) rattrapée', async () => {
  const cursor = await dbm().getSetting(cursorKey());
  assert.ok(cursor > 0, 'curseur avancé');
  // Écriture arrivée APRÈS le dernier pull mais horodatée 5 min AVANT le
  // curseur : un pull `updated_at > curseur` strict la ratait pour toujours.
  const srv = readSrv();
  srv.drinks.push(leaRow('late-1', cursor - 5 * 60000, 20));
  writeSrv(srv);
  await ctx.act(async () => { await engine().refreshNow(); await ctx.sleep(200); });
  const pool = await dbm().getAllSharedDrinks();
  assert.ok(pool.some((r) => r.uid === 'late-1'), 'boisson tardive présente dans le pool');
});

// ── Correction d'une boisson : republiée, et vue corrigée par les amis ──────
// Bug signalé : « 20 EcoCup » saisi au lieu de « 20 cL », corrigé — mais les
// amis gardaient le taux énorme. Cause : le hook Dexie `updating` ne posait
// jamais updatedAt, donc reconcile() (delta sur updatedAt) ne republiait pas.
test('RÉGRESSION : corriger une boisson (EcoCup → cL) la republie au groupe', async () => {
  let id;
  await ctx.act(async () => {
    const d = await ctx.window.addDrink({
      name: 'Erreur EcoCup', category: 'Bière', quantity: 20, unit: 'EcoCup', alcoholContent: 5,
      date: ctx.window.localDate(new Date()), time: ctx.window.localTime(new Date()),
    });
    id = d.id;
    await ctx.sleep(900); // debounce reconcile (600 ms) + flush
  });
  const mineOf = () => readSrv().mine.find((r) => r.name === 'Erreur EcoCup');
  assert.ok(mineOf(), 'boisson publiée');
  assert.equal(mineOf().unit, 'EcoCup');
  const before = await dbm().getDrinkById(id);
  await ctx.act(async () => {
    await ctx.sleep(5);
    await ctx.window.updateDrink(id, { unit: 'cL' });
    await ctx.sleep(900);
  });
  const after = await dbm().getDrinkById(id);
  assert.ok(+new Date(after.updatedAt) > +new Date(before.updatedAt), 'updatedAt avancé par la modification');
  const pub = mineOf();
  assert.equal(pub.unit, 'cL', 'la correction est republiée');
  assert.equal(pub.quantityInCL, 20, 'quantité recalculée publiée');
});

// Serveur simulé : RLS = auteur courant ET uid non pris par un autre auteur.
function rlsServer(taken) {
  const tr = ctx.window.getTransport();
  const real = tr.pushUpserts.bind(tr);
  const sent = [];
  tr.pushUpserts = async (records) => {
    if (records.some((r) => r.authorId !== engine().state.userId || taken.has(r.uid))) {
      throw { code: '42501', message: 'new row violates row-level security policy for table "shared_drinks"' };
    }
    sent.push(...records);
    return real(records);
  };
  return { sent, restore: () => { tr.pushUpserts = real; } };
}

test('RÉGRESSION : un lot refusé par la RLS ne bloque plus la file et ne perd rien (auteur périmé, uid pris)', async () => {
  const gid = engine().state.groupId;
  const base = { category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 5, date: '2026-12-01' };
  const a = await dbm().addDrink({ ...base, name: 'Collision A', time: '20:00' });
  const b = await dbm().addDrink({ ...base, name: 'Collision B', time: '21:00' });
  // Lot enfilé sous une ANCIENNE identité ; l'uid de b est déjà pris côté serveur.
  await dbm().addOutbox({ op: 'upsert', records: [
    { uid: a.uid, groupId: gid, authorId: 'ancienne-identite', name: a.name },
    { uid: b.uid, groupId: gid, authorId: 'ancienne-identite', name: b.name },
  ] });
  const srv = rlsServer(new Set([b.uid]));
  await ctx.act(async () => { await engine().refreshNow(); await ctx.sleep(900); });
  srv.restore();
  const sentUids = srv.sent.map((r) => r.uid);
  assert.ok(sentUids.includes(a.uid), 'la ligne valide part');
  assert.ok(srv.sent.every((r) => r.authorId === engine().state.userId), 'toujours sous l’auteur courant');
  const b2 = (await dbm().getAllDrinks()).find((d) => d.id === b.id);
  assert.equal(b2.uid, b.uid, 'le journal n’est pas touché (uid local inchangé)');
  const map = JSON.parse(await dbm().getSetting('share.uidmap'));
  assert.ok(map[b.uid] && map[b.uid] !== b.uid, 'uid de partage de remplacement');
  assert.ok(sentUids.includes(map[b.uid]), 'partagée sous ce nouvel uid (rien d’abandonné)');
  assert.equal((await dbm().getOutbox()).length, 0, 'file débloquée');
  assert.ok(!engine().state.errorDetail, 'plus d’erreur d’envoi');
});

test('RÉGRESSION : uid en collision présent dans plusieurs lots : un seul uid de remplacement, retrait compris', async () => {
  const gid = engine().state.groupId;
  const rec = (name) => ({ uid: 'collision-multi', groupId: gid, authorId: engine().state.userId, name });
  await dbm().addOutbox({ op: 'upsert', records: [rec('v1')] });
  await dbm().addOutbox({ op: 'upsert', records: [rec('v2')] });
  await dbm().addOutbox({ op: 'tomb', uids: ['collision-multi'] });
  const tr = ctx.window.getTransport();
  const realTomb = tr.pushTombstones.bind(tr);
  const tombs = [];
  tr.pushTombstones = async (uids) => { tombs.push(...uids); return realTomb(uids); };
  const srv = rlsServer(new Set(['collision-multi']));
  await ctx.act(async () => { await engine().refreshNow(); await ctx.sleep(300); });
  srv.restore(); tr.pushTombstones = realTomb;
  const sent = srv.sent.filter((r) => r.name === 'v1' || r.name === 'v2').map((r) => r.uid);
  assert.equal(sent.length, 2);
  assert.equal(new Set(sent).size, 1, 'pas de doublon chez les amis');
  assert.ok(tombs.includes(sent[0]), 'le retrait vise l’uid réellement partagé');
});

test('un VRAI refus de droits (même sous un uid neuf) garde le lot en file au lieu de le perdre', async () => {
  const gid = engine().state.groupId;
  const tr = ctx.window.getTransport();
  const real = tr.pushUpserts.bind(tr);
  tr.pushUpserts = async () => { throw { code: '42501', message: 'new row violates row-level security policy' }; };
  await dbm().addOutbox({ op: 'upsert', records: [{ uid: 'perm-1', groupId: gid, authorId: 'x' }] });
  await ctx.act(async () => { await engine().refreshNow(); await ctx.sleep(100); });
  tr.pushUpserts = real;
  assert.equal((await dbm().getOutbox()).length, 1, 'lot conservé (rien de perdu)');
  await ctx.act(async () => { await engine().refreshNow(); await ctx.sleep(100); });
  assert.equal((await dbm().getOutbox()).length, 0, 'parti une fois les droits revenus');
});

test('collision visible dans le pool (uid d’un autre membre) : uid de remplacement AVANT envoi', async () => {
  const d = (await dbm().getAllDrinks()).find((x) => x.uid);
  // Un ami (membre seedé du mock) a publié une boisson portant le MÊME uid.
  const mock = JSON.parse(ctx.window.localStorage.getItem('alconote.mock.server'));
  mock.drinks.push({ ...mock.drinks[0], uid: d.uid, updatedAt: Date.now() });
  ctx.window.localStorage.setItem('alconote.mock.server', JSON.stringify(mock));
  await ctx.act(async () => { await engine().refreshNow(); await ctx.sleep(100); });   // le pull l'amène dans le pool
  const srv = rlsServer(new Set([d.uid]));
  await ctx.act(async () => { await engine().refreshNow(); await ctx.sleep(900); });
  srv.restore();
  const map = JSON.parse(await dbm().getSetting('share.uidmap'));
  assert.ok(map[d.uid] && map[d.uid] !== d.uid, 'uid de partage de remplacement');
  assert.ok(srv.sent.some((r) => r.uid === map[d.uid]), 'publiée sous le nouvel uid');
  assert.equal((await dbm().getAllDrinks()).find((x) => x.id === d.id).uid, d.uid, 'journal intact');
  assert.ok(!engine().state.errorDetail);
});

test('auto-vérification : une boisson « publiée » absente du serveur est republiée', async () => {
  const idx = JSON.parse((await dbm().getSetting('share.pubindex')) || '{}');
  const remapped = JSON.parse((await dbm().getSetting('share.uidmap')) || '{}');
  const uid = Object.keys(idx).find((k) => !remapped[k]);
  // Le serveur l'a perdue (lot jadis abandonné) ; la vérification n'a pas encore tourné.
  const srv = JSON.parse(ctx.window.localStorage.getItem('alconote.mock.server'));
  srv.mine = srv.mine.filter((r) => r.uid !== uid);
  ctx.window.localStorage.setItem('alconote.mock.server', JSON.stringify(srv));
  await dbm().setSetting(`share.verified.${engine().state.groupId}.${engine().state.userId}`, '');
  await ctx.act(async () => { await engine().refreshNow(); await ctx.sleep(200); });
  const back = JSON.parse(ctx.window.localStorage.getItem('alconote.mock.server')).mine;
  assert.ok(back.some((r) => r.uid === uid && !r.deleted), 'republiée');
});

test('auto-réparation : une entrée de pubindex sans empreinte (ancien format) est republiée', async () => {
  const idx = JSON.parse((await dbm().getSetting('share.pubindex')) || '{}');
  const remapped = JSON.parse((await dbm().getSetting('share.uidmap')) || '{}');
  const uid = Object.keys(idx).find((k) => !remapped[k]);
  assert.ok(uid, 'au moins une boisson publiée');
  // Ancien format { u, r } : la version publiée a pu rater une correction.
  idx[uid] = { u: idx[uid].u, r: idx[uid].r };
  await dbm().setSetting('share.pubindex', JSON.stringify(idx));
  const tr = ctx.window.getTransport();
  const real = tr.pushUpserts.bind(tr);
  const pushed = [];
  tr.pushUpserts = async (records) => { pushed.push(...records.map((r) => r.uid)); return real(records); };
  await ctx.act(async () => { await engine().refreshNow(); await ctx.sleep(200); });
  tr.pushUpserts = real;
  assert.ok(pushed.includes(uid), 'republiée');
  const healed = JSON.parse(await dbm().getSetting('share.pubindex'));
  assert.ok(healed[uid].h, 'empreinte désormais connue');
});

test('pull en échec : réessai tout seul, la boisson de l’ami arrive sans rien toucher', async () => {
  const tr = ctx.window.getTransport();
  const real = tr.pullSince;
  const srv = JSON.parse(ctx.window.localStorage.getItem('alconote.mock.server'));
  srv.drinks.push({ ...srv.drinks[0], uid: 'apres-panne', name: 'Après panne', updatedAt: Date.now() });
  ctx.window.localStorage.setItem('alconote.mock.server', JSON.stringify(srv));
  let failed = 0;
  tr.pullSince = async () => { failed++; tr.pullSince = real; throw new TypeError('Failed to fetch'); };
  await ctx.act(async () => { await engine().refreshNow(); });
  assert.equal(failed, 1);
  assert.match(engine().state.errorDetail, /Réseau indisponible/, 'la panne est dite');
  const has = async () => (await dbm().getAllSharedDrinks()).some((r) => r.uid === 'apres-panne');
  assert.equal(await has(), false);
  await ctx.flush(3000);   // premier réessai prévu 2 s après l'échec
  assert.equal(await has(), true, 'reçue au réessai');
  assert.equal(engine().state.errorDetail, null, 'message effacé');
});

// Lancement avec un compte connecté.
const relaunch = () => ctx.act(async () => {
  await engine().reload(); await ctx.window.accountEngine.reload(); await ctx.sleep(1200);
});
const past = (name) => ({ name, category: 'Bière', quantity: 33, unit: 'cL', alcoholContent: 5, date: '2026-03-01', time: '20:00' });
const onServer = () => JSON.parse(ctx.window.localStorage.getItem('alconote.mock.server')).mine.filter((r) => !r.deleted).map((r) => r.name);

test('lancement sans changement : ni journal renvoyé, ni pool des amis retéléchargé', async () => {
  await ctx.act(async () => { await ctx.window.addDrink(past('Déjà partie')); await ctx.sleep(900); });
  assert.ok(onServer().includes('Déjà partie'));
  await relaunch();   // le tout premier lancement republie une fois (share.fullResync.v1) : voulu
  const tr = ctx.window.getTransport();
  const real = tr.pushUpserts;
  let sent = 0;
  tr.pushUpserts = async (records) => { sent += records.length; return real.call(tr, records); };
  const spy = spyPull();
  try { await relaunch(); } finally { spy.restore(); tr.pushUpserts = real; }
  assert.equal(sent, 0, 'aucune boisson déjà publiée n’est renvoyée');
  assert.ok(spy.calls.length && spy.calls.every((c) => c.cursor > 0), 'pull incrémental, pas depuis zéro');
});

test('boisson supprimée pendant que le compte se vérifie : elle disparaît aussi chez les amis', async () => {
  await ctx.act(async () => { await ctx.window.addDrink(past('Erreur de saisie')); await ctx.sleep(900); });
  assert.ok(onServer().includes('Erreur de saisie'));
  const tr = ctx.window.getTransport();
  const real = tr.myGroups;
  tr.myGroups = async () => { const g = await real.call(tr); await ctx.sleep(400); return g; };   // réseau lent
  try {
    await ctx.act(async () => {
      const boot = ctx.window.accountEngine.reload();
      await ctx.sleep(200);
      await ctx.window.deleteDrink((await dbm().getAllDrinks()).find((d) => d.name === 'Erreur de saisie').id);
      await boot;
      await ctx.sleep(1200);
    });
  } finally { tr.myGroups = real; }
  assert.ok(!onServer().includes('Erreur de saisie'), 'retirée du serveur');
});

test('envoi refusé mais lecture qui marche : « Rafraîchir » dit que mes boissons ne partent pas', async () => {
  const tr = ctx.window.getTransport();
  const real = tr.pushUpserts;
  tr.pushUpserts = async () => { throw { code: '42501', message: 'permission denied for table shared_drinks' }; };
  let shown;
  try {
    await ctx.act(async () => { await ctx.window.addDrink(past('Bloquée')); await ctx.sleep(900); shown = await engine().refreshNow(); });
    assert.equal((await dbm().getOutbox()).length, 1, 'toujours en file');
    assert.ok(shown && engine().state.errorDetail, 'l’échec d’envoi reste affiché après la lecture');
  } finally {
    tr.pushUpserts = real;
  }
  // Droits rétablis : le réessai programmé suffit, le message part tout seul.
  await ctx.flush(5000);
  assert.equal((await dbm().getOutbox()).length, 0, 'partie');
  assert.equal(engine().state.errorDetail, null, 'message effacé');
  assert.ok(!/Droits manquants/.test(ctx.text()));
});
