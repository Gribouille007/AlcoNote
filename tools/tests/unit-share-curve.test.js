// « Tout le monde voit exactement la même courbe » : le téléphone d'une
// personne et ceux de ses amis doivent calculer le MÊME taux, au bit près.
// Vrai moteur de partage, un contexte par téléphone, faux serveur Supabase
// (helpers/share-lab.js). Bug d'origine : l'ami ne recevait ni la taille, ni
// l'âge, ni l'heure de fin des boissons, ni les repas, ni le β calibré.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeServer, phone, ownView, friendView, drink } = require('./helpers/share-lab');

const H = 3600_000, MIN = 60_000;
const NOW = new Date(2026, 11, 25, 21, 33, 20).getTime();
const at = (h, m, day = 25) => new Date(2026, 11, day, h, m).getTime();
const PROFILE = { userWeight: 75, userGender: 'male', userHeight: 185, userBirthDate: '2004-03-01' };

// La soirée de la capture d'écran : quatre boissons, un repas, une soirée passée.
const evening = () => [
  drink(at(19, 0, 20), 50, 8, 40), drink(at(20, 10, 20), 50, 8, 30), drink(at(21, 30, 20), 33, 9, 45),
  drink(at(13, 44), 12, 11, 35), drink(at(14, 20), 12, 13, 40), drink(at(14, 45), 12, 13, 35), drink(at(16, 58), 15, 13.5, 45),
];
const meal = (ts, type = 'meal') => ({ id: ts, uid: `e-${ts}`, type, at: new Date(ts).toISOString() });
const BAC_ON = { 'share.shareBac': true, 'share.bacConsent': true };

async function group(phones) {
  for (const p of phones) await p.engine.joinGroup('ABCD-EFGH');
  await settle(phones);
}
async function settle(phones, rounds = 2) {
  for (let i = 0; i < rounds; i++) for (const p of phones) await p.sync();
}
const owner = (srv, data = {}) => phone(srv, 'girad', {
  drinks: evening(), events: [meal(at(14, 15))], ...data, settings: { ...PROFILE, ...BAC_ON, ...data.settings },
});

test('la soirée de la capture : deux amis voient la courbe de la personne, au bit près', async () => {
  const srv = fakeServer();
  const [me, a, b] = [await owner(srv), await phone(srv, 'a'), await phone(srv, 'b')];
  await group([me, a, b]);
  const mine = ownView(me, NOW);
  assert.ok(mine.points.length > 100 && mine.sessions.length === 2, 'une vraie courbe est comparée');
  assert.deepEqual(await friendView(a, 'girad', NOW), mine);
  assert.deepEqual(await friendView(b, 'girad', NOW), mine);
});

// Compare ce que chacun voit de `who` : lui-même, puis tous les autres.
async function assertSame(who, others, nowMs = NOW, label = '') {
  const mine = ownView(who, nowMs);
  for (const o of others) same(await friendView(o, who.id, nowMs), mine, `${o.id} voit ${who.id} ${label}`);
  return mine;
}
// deepEqual champ par champ : le diff d'assert sur deux courbes entières de
// plusieurs milliers de points épuise la mémoire au lieu d'expliquer l'écart.
function same(seen, mine, label) {
  for (const k of Object.keys(mine)) {
    if (JSON.stringify(seen[k]) === JSON.stringify(mine[k])) continue;
    const i = Array.isArray(mine[k]) ? mine[k].findIndex((x, j) => JSON.stringify(x) !== JSON.stringify(seen[k][j])) : -1;
    const cut = (v) => JSON.stringify(i < 0 ? v : v[i]).slice(0, 300);
    assert.fail(`${label} : ${k}${i < 0 ? '' : `[${i}]`} diffère\n  lui-même : ${cut(mine[k])}\n  son ami  : ${cut(seen[k])}`);
  }
}
const rows = (srv, id) => [...srv.tables.shared_drinks.values()].filter(r => r.author_id === id && !r.deleted);

test('cas limites des boissons : en cours, sans fin, sans alcool, à cheval sur minuit, très longue', async () => {
  const srv = fakeServer();
  const me = await owner(srv, { drinks: [
    drink(at(18, 0), 50, 5),                 // ancienne entrée : fin inconnue
    drink(at(19, 0), 25, 0, 20),             // sans alcool
    drink(at(19, 30), 4, 40, 0),             // shot : fin = début
    drink(at(20, 0), 100, 8, 239),           // un litre en presque 4 h
    drink(at(21, 5), 33, 5, null),           // en cours
    drink(at(23, 40, 24), 50, 6, 45),        // finie après minuit
    drink(at(12, 0), 0, 5, 10),              // quantité nulle
  ] });
  const a = await phone(srv, 'a');
  await group([me, a]);
  // Une boisson en cours fait bouger la courbe avec l'heure : à chaque seconde, la même.
  for (const s of [0, 1, 20, 59, 61, 3600, 5 * 3600]) await assertSame(me, [a], NOW + s * 1000, `à +${s} s`);
  assert.equal(rows(srv, 'girad').filter(r => r.ended_at === 0).length, 1, 'une seule boisson « en cours »');
  assert.equal(rows(srv, 'girad').filter(r => r.ended_at == null).length, 1, 'fin inconnue ≠ en cours');
});

test('l’heure du pic ne dépend pas de la seconde où l’on regarde', async () => {
  const srv = fakeServer();
  const [me, a] = [await owner(srv), await phone(srv, 'a')];
  await group([me, a]);
  const peaks = new Set();
  for (let s = 0; s < 120; s += 7) {
    const v = await assertSame(me, [a], NOW + s * 1000 + 137);
    peaks.add(`${v.peak.bac} à ${v.peak.ms}`);
  }
  assert.equal(peaks.size, 1, `un seul pic affiché, pas ${[...peaks]}`);
});

test('profils : absent, incomplet, aberrant — même repli des deux côtés', async () => {
  const cases = [
    {}, { userGender: 'female' }, { userWeight: 60 }, { userWeight: 58, userGender: 'female', userHeight: 165, userBirthDate: '1961-02-28' },
    { userWeight: 75, userGender: 'male', userHeight: 185 }, { userWeight: 5000, userGender: 'male', userHeight: 9999, userBirthDate: '2000-01-01' },
    { userWeight: 75.55, userGender: 'male', userHeight: 181, userBirthDate: '2090-01-01' }, { userWeight: -4, userGender: 'autre', userBirthDate: 'n’importe quoi' },
  ];
  for (const profile of cases) {
    const srv = fakeServer();
    const me = await phone(srv, 'girad', { drinks: evening(), events: [meal(at(14, 15))], settings: { ...profile, ...BAC_ON } });
    const a = await phone(srv, 'a');
    await group([me, a]);
    await assertSame(me, [a], NOW, JSON.stringify(profile));
  }
});

test('repas : proches publiés (heure et type), lointains jamais ; vomis et éthylotests jamais', async () => {
  const srv = fakeServer();
  const events = [meal(at(14, 15)), meal(at(16, 50), 'snack'), meal(at(12, 30)), meal(at(8, 0, 10)), meal(at(13, 0, 15)),
    { id: 1, type: 'vomit', at: new Date(at(17, 30)).toISOString() }];
  const [me, a] = [await owner(srv, { events }), await phone(srv, 'a')];
  await group([me, a]);
  await assertSame(me, [a]);
  const sent = new Set(rows(srv, 'girad').flatMap(r => r.meals || []).map(m => m.at));
  assert.deepEqual([...sent].sort(), [at(12, 30), at(14, 15), at(16, 50)]);
  const wire = JSON.stringify([...srv.tables.shared_drinks.values(), ...srv.tables.shared_profiles.values()]);
  assert.ok(!/vomit|breath/.test(wire));
  assert.deepEqual([...new Set(rows(srv, 'girad').flatMap(r => r.meals || []).flatMap(m => Object.keys(m)))].sort(), ['at', 'type']);
  // Repas déplacé, ajouté, supprimé : la courbe des amis suit.
  me.db.st.events = [meal(at(16, 30)), meal(at(16, 30)), meal(at(16, 30), 'snack'), meal(at(19, 0, 20))];
  await settle([me, a]);
  await assertSame(me, [a], NOW, 'repas modifiés');
  me.db.st.events = [];
  await settle([me, a]);
  await assertSame(me, [a], NOW, 'repas supprimés');
});

test('élimination calibrée par éthylotest : les amis utilisent le même β, sans voir les mesures', async () => {
  const srv = fakeServer();
  const events = [];
  const drinks = [];
  for (let d = 1; d <= 4; d++) {
    drinks.push(drink(at(18, 0, d), 50, 8, 20), drink(at(18, 30, d), 50, 8, 20), drink(at(19, 0, d), 50, 8, 20));
    [[21, 0.95], [22, 0.78], [23, 0.61]].forEach(([h, v]) => events.push({ id: events.length, type: 'breath',
      at: new Date(at(h, 30, d)).toISOString(), value: v, unit: 'blood_gl' }));
  }
  const [me, a] = [await owner(srv, { drinks: [...drinks, ...evening()], events }), await phone(srv, 'a')];
  await group([me, a]);
  const beta = a.member('girad').bacBeta;
  assert.ok(beta && beta !== 100, `β calibré publié (${beta})`);
  await assertSame(me, [a]);
  assert.ok(!JSON.stringify([...srv.tables.shared_drinks.values()]).includes('blood_gl'));
  // Nouvelle mesure : β bouge, le profil est republié sans rien toucher d'autre.
  me.db.st.events = events.map(e => ({ ...e, value: e.value * 0.93 }));
  await settle([me, a]);
  assert.notEqual(a.member('girad').bacBeta, beta);
  await assertSame(me, [a], NOW, 'β recalibré');
});

test('corrections : boisson modifiée, terminée, supprimée, ajoutée, profil changé', async () => {
  const srv = fakeServer();
  const [me, a, b] = [await owner(srv, { drinks: [...evening(), drink(at(20, 30), 33, 6, null)] }), await phone(srv, 'a'), await phone(srv, 'b')];
  await group([me, a, b]);
  const st = me.db.st;
  const steps = {
    'boisson terminée': () => { st.drinks[7].endedAt = new Date(at(21, 10)).toISOString(); },
    'début corrigé': () => { Object.assign(st.drinks[5], { time: '15:05', quantity: 18, quantityInCL: 18, alcoholContent: 14 }); },
    'fin corrigée': () => { st.drinks[6].endedAt = new Date(at(17, 5)).toISOString(); },
    'boisson supprimée': () => { st.drinks.splice(3, 1); },
    'boisson ajoutée après coup': () => { st.drinks.push(drink(at(16, 0), 33, 9, 25)); },
    'poids et taille changés': () => { Object.assign(st.settings, { userWeight: 81.5, userHeight: 179 }); },
    'date de naissance retirée': () => { delete st.settings.userBirthDate; },
  };
  let prev = JSON.stringify(await assertSame(me, [a, b]));
  for (const [label, change] of Object.entries(steps)) {
    change();
    await settle([me, a, b]);
    const now = JSON.stringify(await assertSame(me, [a, b], NOW, label));
    assert.notEqual(now, prev, `${label} : la courbe a bougé`);
    prev = now;
  }
});

test('hors ligne : tout ce qui change est rattrapé au retour du réseau, profil compris', async () => {
  const srv = fakeServer();
  const [me, a] = [await owner(srv), await phone(srv, 'a')];
  await group([me, a]);
  srv.offline.add('girad');
  Object.assign(me.db.st.settings, { userWeight: 68 });
  await me.engine.setShareBac(true);                     // publication du profil : échoue
  me.db.st.drinks.push(drink(at(18, 0), 50, 7, 30));
  me.db.st.events.push(meal(at(17, 40)));
  await me.sync(); await a.sync();
  assert.notDeepEqual(await friendView(a, 'girad', NOW), ownView(me, NOW), 'hors ligne : l’ami a l’ancienne version');
  srv.offline.delete('girad');
  await settle([me, a]);
  await assertSame(me, [a]);
});

test('taux non partagé : ni profil, ni fins, ni repas ; activé puis coupé, tout est retiré', async () => {
  const srv = fakeServer();
  const [me, a] = [await owner(srv, { settings: { 'share.shareBac': false } }), await phone(srv, 'a')];
  await group([me, a]);
  const bare = () => rows(srv, 'girad').every(r => r.ended_at == null && r.meals == null)
    && ['bac_weight', 'bac_gender', 'bac_height', 'bac_birth_date', 'bac_beta'].every(c => srv.row('shared_profiles', 'girad', 'g1')[c] == null);
  assert.ok(bare() && rows(srv, 'girad').length === 7);
  await me.engine.setShareBac(true);
  await settle([me, a]);
  await assertSame(me, [a]);
  await me.engine.setShareBac(false);
  await settle([me, a]);
  assert.ok(bare(), 'coupé : données du calcul retirées du serveur');
  assert.ok((await a.pool('girad')).every(d => !('endedAt' in d) && !('meals' in d)), 'et du téléphone des amis');
});

test('ancien accord « poids et sexe » : rien de plus ne part avant la réponse', async () => {
  const srv = fakeServer();
  const [me, a] = [await owner(srv, { settings: { 'share.bacConsent': false } }), await phone(srv, 'a')];
  await group([me, a]);
  const prof = srv.row('shared_profiles', 'girad', 'g1');
  assert.equal(prof.bac_weight, 75);
  assert.ok(prof.bac_height == null && prof.bac_birth_date == null && prof.bac_beta == null);
  assert.ok(rows(srv, 'girad').every(r => r.ended_at == null && r.meals == null));
  assert.equal(a.member('girad').bacBeta, null, 'la fiche peut signaler une courbe approchée');
  await me.engine.setShareBac(true);
  await settle([me, a]);
  await assertSame(me, [a]);
});

test('serveur pas encore migré : rien ne casse ; migré plus tard, tout se répare seul', async () => {
  const srv = fakeServer({ migrated: false });
  const [me, a] = [await owner(srv), await phone(srv, 'a')];
  await group([me, a]);
  assert.equal(rows(srv, 'girad').length, 7, 'boissons publiées comme avant');
  assert.equal(me.engine.state.error, null);
  srv.migrate();
  await settle([me, a], 3);
  await assertSame(me, [a]);
});

test('mise à jour de l’app : seules les boissons avec une fin ou un repas repartent', async () => {
  const srv = fakeServer({ migrated: false });
  const old = Array.from({ length: 30 }, (_, i) => drink(at(20, 0, 1) - i * 86400_000, 33, 5));
  const me = await owner(srv, { drinks: [...old, ...evening()], events: [] });
  await group([me]);
  const stamps = new Map(rows(srv, 'girad').map(r => [r.uid, r.updated_at]));
  srv.migrate();
  await settle([me], 3);
  assert.equal(rows(srv, 'girad').filter(r => r.updated_at !== stamps.get(r.uid)).length, 7);
});

// Téléphone de `p` tel que l'ANCIENNE app l'a laissé : boissons déjà reçues,
// sans fins ni repas, et curseur au-delà (reçues il y a plus de 10 min).
function leftByOldApp(srv, p) {
  for (const r of srv.tables.shared_drinks.values()) r.updated_at -= H;
  const { 'share.bacColumns': _, ...settings } = p.db.st.settings;
  return {
    settings: { ...settings, 'share.cursor.g1': Date.now() - MIN },
    pool: [...p.db.st.pool.values()].map(({ endedAt, meals, ...r }) => ({ ...r, updatedAt: r.updatedAt - H })),
  };
}

test('ami qui met l’app à jour APRÈS moi : il relit tout une fois et voit ma courbe', async () => {
  const srv = fakeServer();
  const [me, old] = [await owner(srv), await phone(srv, 'a')];
  await group([me, old]);
  const a = await phone(srv, 'a', leftByOldApp(srv, old));
  await a.sync();
  await assertSame(me, [a]);
  const reads = () => srv.requests.filter(r => r.userId === 'a' && r.label === 'select shared_drinks').length;
  const before = reads(), kept = await a.pool('girad');
  await a.sync();
  assert.equal(await a.pool('girad'), kept, 'une seule fois : ensuite, plus rien ne change');
  assert.ok(reads() - before <= 2, 'retour au téléchargement incrémental');
});

test('même mise à jour, réseau coupé en plein milieu : la suite est relue au retour', async () => {
  const srv = fakeServer();
  const many = Array.from({ length: 1500 }, (_, i) => drink(at(20, 0, 1) - i * 3 * H, 33, 5, 30));
  const [me, old] = [await owner(srv, { drinks: many, events: [] }), await phone(srv, 'a')];
  await group([me, old]);
  const state = leftByOldApp(srv, old);
  const known = srv.requests.length;
  let pages = 0;
  const push = srv.requests.push.bind(srv.requests);
  srv.requests.push = (r) => {   // coupe après la première page relue depuis zéro
    if (r.userId === 'a' && r.label === 'select shared_drinks' && ++pages === 3) srv.offline.add('a');
    return push(r);
  };
  const a = await phone(srv, 'a', state);
  await a.sync();
  const ended = async () => (await a.pool('girad')).filter(d => d.endedAt).length;
  assert.ok(srv.requests.length > known && srv.offline.has('a'), 'coupure bien provoquée');
  assert.ok(await ended() < 1500, 'incomplet');
  srv.offline.clear();
  await settle([a], 2);
  assert.equal(await ended(), 1500);
});

test('ami dans un autre fuseau horaire, soirée du changement d’heure', async () => {
  const tz = process.env.TZ;
  try {
    process.env.TZ = 'Europe/Brussels';
    const dst = (h, m) => new Date(2026, 9, 24, h, m).getTime();   // nuit du 24 au 25 octobre 2026
    const srv = fakeServer();
    const me = await owner(srv, { drinks: [drink(dst(22, 0), 50, 8, 40), drink(dst(23, 30), 50, 8, 50), drink(dst(25, 30), 33, 8, 30), drink(dst(28, 0), 25, 5, 20)],
      events: [meal(dst(21, 0))] });
    const a = await phone(srv, 'a');
    await group([me, a]);
    const now = dst(29, 0);
    const mine = ownView(me, now);
    for (const zone of ['America/New_York', 'Asia/Kolkata', 'Pacific/Auckland', 'UTC']) {
      process.env.TZ = zone;
      a.w.dataBus.bump('noop');
      const seen = await friendView(a, 'girad', now);
      same(seen, mine, zone);
    }
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
});

test('rafale de modifications pendant un envoi lent : la dernière version gagne', async () => {
  let slow = true;
  const srv = fakeServer({ latency: () => (slow ? Math.random() * 25 : 0) });
  const [me, a] = [await owner(srv), await phone(srv, 'a')];
  await group([me, a]);
  const jobs = [];
  for (let i = 0; i < 25; i++) {
    me.db.st.drinks[6] = { ...me.db.st.drinks[6], quantity: 10 + i, quantityInCL: 10 + i, endedAt: new Date(at(17, 10 + i)).toISOString() };
    me.db.st.settings.userWeight = 70 + i;
    me.w.dataBus.bump('settings');
    jobs.push(i % 3 ? me.engine.refreshNow() : me.w.reconcile());
    if (i % 4 === 0) jobs.push(a.sync());
    await new Promise(r => setTimeout(r, 4));
  }
  await Promise.all(jobs);
  slow = false;
  await settle([me, a]);
  const v = await assertSame(me, [a]);
  assert.ok(v.points.length > 100);
  assert.equal(srv.row('shared_drinks', me.db.st.drinks[6].uid).quantity, 34);
  assert.equal(srv.row('shared_profiles', 'girad', 'g1').bac_weight, 94);
});

test('charge : 10 téléphones, 1 200 boissons, tous en même temps — 90 vues identiques', async () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const srv = fakeServer({ latency: () => rnd() * 15 });
  const people = await Promise.all(Array.from({ length: 10 }, (_, i) => {
    const drinks = Array.from({ length: 120 }, (_, k) => {
      const ts = k < 10 ? at(12, 0) + Math.floor(rnd() * 9 * 60) * MIN : at(12, 0) - Math.floor(rnd() * 120 * 24 * 60) * MIN;
      const end = rnd();
      return drink(ts, [25, 33, 50, 12, 4][k % 5], [0, 5, 8.5, 13, 40][Math.floor(rnd() * 5)], k === 9 ? null : end < 0.2 ? undefined : Math.floor(end * 90));
    });
    const events = Array.from({ length: 40 }, (_, k) => meal(k < 3 ? at(12 + 3 * k, 10) : at(12, 0) - Math.floor(rnd() * 40 * 24 * 60) * MIN, k % 3 ? 'meal' : 'snack'));
    return phone(srv, `p${i}`, { drinks, events, settings: { ...BAC_ON, userWeight: 50 + 4 * i, userGender: i % 2 ? 'male' : 'female',
      ...(i % 3 ? { userHeight: 155 + 3 * i, userBirthDate: `${1960 + 4 * i}-06-15` } : null) } });
  }));
  await Promise.all(people.map(p => p.engine.joinGroup('ABCD-EFGH')));
  for (let r = 0; r < 3; r++) {
    await Promise.all(people.map(async (p) => {
      p.db.st.drinks.push(drink(at(20, 0) + r * 20 * MIN, 33, 6, 15));   // chacun ajoute pendant que tous synchronisent
      await p.sync();
    }));
  }
  await Promise.all(people.map(p => p.sync()));
  for (const p of people) await assertSame(p, people.filter(o => o !== p));
});

test('gros historique : envoyé par lots, téléchargé par pages, retiré sans bloquer la file', async () => {
  const srv = fakeServer();
  const drinks = Array.from({ length: 2600 }, (_, i) => drink(at(22, 0) - i * 5 * H, 33, 5, 20));
  const [me, a] = [await owner(srv, { drinks }), await phone(srv, 'a')];
  await group([me, a]);
  assert.equal((await a.pool('girad')).length, 2600);
  await assertSame(me, [a]);
  assert.ok(srv.maxRows <= 500, `lots de ${srv.maxRows} lignes`);
  await me.engine.setShareHistory(false);
  await settle([me, a], 3);
  assert.equal(rows(srv, 'girad').length, 0);
  assert.equal((await a.pool('girad')).length, 0);
  assert.ok(srv.maxIn <= 100, `${srv.maxIn} identifiants dans l’URL`);
});

test('lignes reçues : valeurs aberrantes ignorées, jamais une exception', () => {
  const srv = fakeServer();
  return phone(srv, 'a').then(({ w }) => {
    for (const ended_at of [9e18, -1, 'x', NaN]) assert.ok(!('endedAt' in w.rowToSharedDrink({ uid: 'u', ended_at })), String(ended_at));
    assert.equal(w.rowToSharedDrink({ uid: 'u', ended_at: 0 }).endedAt, null);
    assert.equal(w.rowToSharedDrink({ uid: 'u', ended_at: 1790000000000 }).endedAt, new Date(1790000000000).toISOString());
    assert.deepEqual(JSON.parse(JSON.stringify(w.sharedMeals([{ meals: [null, { type: 'x', at: 1 }, { type: 'meal', at: 'x' }, { type: 'meal', at: 5 }, { type: 'meal', at: 5 }] }, { meals: 'y' }]))), [{ type: 'meal', at: 5 }]);
  });
});

test('index de publication illisible : une boisson supprimée finit par disparaître chez les amis', async () => {
  const srv = fakeServer();
  const [me, a] = [await owner(srv), await phone(srv, 'a')];
  await group([me, a]);
  const gone = me.db.st.drinks[0].uid;
  assert.ok((await a.pool('girad')).some(d => d.uid === gone), 'reçue par l’ami');
  me.db.st.drinks.shift();
  // Une lecture ratée prise pour « rien n'a été publié » oubliait le retrait.
  const real = me.db.getSetting;
  me.db.getSetting = async (k) => {
    if (k !== 'share.pubindex') return real(k);
    me.db.getSetting = real;
    throw new Error('Connection to Indexed Database server lost');
  };
  await me.w.reconcile();
  assert.equal(me.db.getSetting, real, 'la lecture a bien échoué');
  await me.w.reconcile();
  await settle([me, a]);
  assert.ok(!(await a.pool('girad')).some(d => d.uid === gone));
});

test('boisson à 0 % décochée : mes amis comptent les mêmes sessions que moi, à chaque bascule', async () => {
  const srv = fakeServer();
  const zero = (ts, minutes) => drink(ts, 33, 0, minutes, { name: 'Zéro' });
  const me = await owner(srv, {
    // Seule, seule avec un repas, pendant une soirée, en cours.
    drinks: [...evening(), zero(at(20, 0, 10), 20), zero(at(12, 30, 15), 20), zero(at(20, 30, 20), 20), zero(at(21, 20), null)],
    events: [meal(at(14, 15)), meal(at(12, 0, 15))],
  });
  const a = await phone(srv, 'a');
  await group([me, a]);
  const st = me.db.st;
  const check = async (viewer, sessions, label) => {
    const counted = { ...me, db: { st: { ...st, drinks: me.w.countedDrinks(st.drinks, me.w.parseJsonList(st.settings['stats.uncounted'])) } } };
    const mine = await assertSame(counted, [viewer], NOW, label);
    assert.equal(mine.sessions.length, sessions, label);
  };
  const toggle = (on) => me.w.setDrinkCounted('Zéro', on);
  await check(a, 4, 'tout compte');
  await toggle(false);
  await settle([me, a]);
  await check(a, 2, 'décochée : plus de session pour elle seule');
  assert.ok(![...srv.tables.shared_drinks.values()].some(r => r.name === 'Zéro' || (r.deleted && (r.date || r.meals))), 'plus rien d’elle sur le serveur');
  await toggle(true);
  await settle([me, a]);
  await check(a, 4, 'recochée : tout revient');
  srv.offline.add('girad');
  for (const on of [false, true, false]) { await toggle(on); await me.sync(); }
  srv.offline.delete('girad');
  await settle([me, a]);
  await check(a, 2, 'bascules hors ligne : la dernière gagne');
  const b = await phone(srv, 'b');
  await b.engine.joinGroup('ABCD-EFGH');
  await b.sync();
  await check(b, 2, 'ami arrivé après');
});

test('autre compte du même groupe sur ce téléphone : journal republié sous lui, ancien compte vu comme un ami', async () => {
  const srv = fakeServer();
  const before = await phone(srv, 'avant', { drinks: [drink(at(20, 0, 20), 33, 5, 30, { name: 'À l’ancien compte' })] });
  await group([before]);
  const mine = drink(at(20, 0, 21), 33, 5, 30, { name: 'À moi' });
  srv.members.add('girad');
  // Retour de connexion : la session est déjà celle du nouveau compte au démarrage.
  const now = await phone(srv, 'girad', { drinks: [mine], settings: {
    'share.userId': 'avant', 'share.groupId': 'g1', 'share.cursor.g1': Date.now() + 3600_000,
    'share.pubindex': JSON.stringify({ [mine.uid]: { u: 0, h: before.w.sharedFingerprint(mine), r: 0 } }) } });
  await now.engine.adoptAccount('girad', [{ groupId: 'g1', createdBy: null }]);
  await settle([now]);
  assert.equal(srv.row('shared_drinks', mine.uid).author_id, 'girad');
  assert.deepEqual([...(await now.pool('avant'))].map(d => d.name), ['À l’ancien compte']);
});

test('groupe retrouvé par son code sur un nouveau téléphone : historique retiré, rien ne part', async () => {
  const srv = fakeServer();
  const drinks = [drink(at(20, 0, 20), 33, 5, 30)];
  const old = await phone(srv, 'girad', { drinks });
  await group([old]);
  await old.engine.setShareHistory(false);
  await settle([old]);
  const live = () => [...srv.tables.shared_drinks.values()].filter(r => !r.deleted).length;
  assert.equal(live(), 0);
  const now = await phone(srv, 'girad', { drinks });
  srv.offline.add('girad');
  await assert.rejects(() => now.engine.joinGroup('ABCD-EFGH'));
  srv.offline.delete('girad');
  await now.engine.joinGroup('ABCD-EFGH');
  await settle([now]);
  assert.equal(live(), 0);
  assert.equal(srv.row('shared_profiles', 'girad', 'g1').share_history, false);
  // Partage coupé : le serveur le retient, sans rien recevoir d'autre.
  await now.engine.setEnabled(false);
  await new Promise(r => setTimeout(r, 30));
  assert.equal(srv.row('shared_profiles', 'girad', 'g1').share_enabled, false);
});

test('second téléphone avec un autre journal : les amis voient le journal de ce téléphone, pas les deux', async () => {
  const srv = fakeServer();
  const old = await phone(srv, 'girad', { drinks: [drink(at(20, 0, 20), 33, 5, 30, { name: 'Ancien journal' })] });
  const a = await phone(srv, 'a');
  await group([old, a]);
  // Même compte ailleurs, « Garder ce téléphone » : ce journal devient le mien.
  const now = await phone(srv, 'girad', { drinks: [drink(at(20, 0, 21), 33, 5, 30, { name: 'Nouveau journal' })] });
  await now.engine.adoptAccount('girad', [{ groupId: 'g1', createdBy: null }]);
  await settle([now, a]);
  const seen = async () => [...(await a.pool('girad'))].map(d => d.name).sort();
  assert.ok((await seen()).includes('Ancien journal'), 'question « Restaurer ? » sans réponse : rien n’est retiré');
  // Réponse donnée hors ligne : appliquée au retour du réseau.
  srv.offline.add('girad');
  await now.engine.claimJournal('girad');
  await now.sync();
  srv.offline.delete('girad');
  await settle([now, a]);
  assert.deepEqual(await seen(), ['Nouveau journal']);
  assert.equal(now.db.st.settings['share.claim'], undefined, 'une seule fois');
});

test('notes retirées seules : un serveur sans la colonne reçoit le reste du profil, puis le choix une fois migré', async () => {
  const srv = fakeServer({ migrated: false });
  const me = await phone(srv, 'girad', { drinks: [drink(at(20, 0, 20), 33, 5, 30)] });
  await group([me]);
  await me.engine.setShareRatings(false);
  await settle([me]);
  const row = () => srv.row('shared_profiles', 'girad', 'g1');
  assert.equal(row().share_history, true);
  assert.equal(row().share_ratings, undefined);
  srv.migrate();
  const relaunched = await phone(srv, 'girad', { drinks: me.db.st.drinks, settings: me.db.st.settings });
  await settle([relaunched]);
  assert.equal(row().share_ratings, false);
});

test('autre journal sur ce téléphone après une déconnexion : rien n’est retiré sans question', async () => {
  const srv = fakeServer();
  const mine = drink(at(20, 0, 20), 33, 5, 30, { name: 'À moi' });
  const me = await phone(srv, 'girad', { drinks: [mine] });
  await group([me]);
  await me.engine.signedOut();
  me.db.st.drinks = [drink(at(20, 0, 21), 33, 5, 30, { name: 'Autre journal' })];
  await me.engine.adoptAccount('girad', [{ groupId: 'g1', createdBy: null }], { sameJournal: false });
  await settle([me]);
  assert.ok(!srv.row('shared_drinks', mine.uid).deleted);
});

test('app fermée pendant la déconnexion ou la reconnexion : la suppression faite entre-temps part quand même', async () => {
  for (const [step, cut] of [['déconnexion', 'share.groupId'], ['reconnexion', 'share.creatorId']]) {
    const srv = fakeServer();
    const [kept, gone] = [20, 21].map(h => drink(at(20, 0, h), 33, 5, 30));
    let me = await phone(srv, 'girad', { drinks: [kept, gone] });
    await group([me]);
    // App tuée : plus aucune écriture n'aboutit une fois `cut` atteint et écrit.
    const killAt = async (fn) => {
      const real = me.db.setSetting;
      let dead = null;
      const died = new Promise(r => { dead = r; });
      me.db.setSetting = async (k, v) => { await real(k, v); if (k === cut) { dead(); me.db.setSetting = () => new Promise(() => {}); await new Promise(() => {}); } };
      fn();
      await died;
      me = await phone(srv, 'girad', { drinks: me.db.st.drinks, settings: me.db.st.settings });
    };
    if (step === 'déconnexion') await killAt(() => me.engine.signedOut());
    else await me.engine.signedOut();
    me.db.st.drinks = [kept];
    const adopt = () => me.engine.adoptAccount('girad', [{ groupId: 'g1', createdBy: null }], { sameJournal: true });
    if (step === 'reconnexion') await killAt(adopt);
    await adopt();
    await settle([me]);
    assert.equal(srv.row('shared_drinks', gone.uid).deleted, true, step);
    assert.equal(srv.row('shared_drinks', kept.uid).deleted, false, step);
  }
});
