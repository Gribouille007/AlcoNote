// Partage de l'alcoolémie dans la vraie app : un « jumeau » dont les données
// sont EXACTEMENT celles que j'ai publiées doit afficher mes chiffres partout
// (fiche, Comparer, Classement, pastille). Puis les bandeaux d'accord et de
// proximité, et leurs réglages.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

const NOW = new Date(2026, 5, 20, 21, 33, 20).getTime();
const KEY = 'alconote.mock.server';
let ctx;
const engine = () => ctx.window.shareEngine;
const server = () => JSON.parse(ctx.window.localStorage.getItem(KEY));
const act = (fn, ms = 400) => ctx.act(async () => { await fn(); await ctx.sleep(ms); });
const twin = (drinks) => { // mes lignes publiées, sous un autre auteur
  const srv = server();
  const { userId: _me, ...profile } = srv.myProfile;
  srv.members = [...srv.members.filter(m => m.userId !== 'twin'), { ...profile, userId: 'twin', displayName: 'Jumeau' }];
  srv.drinks = [...srv.drinks.filter(d => d.authorId !== 'twin'),
    ...srv.mine.filter(r => !r.deleted).map(r => ({ ...r, uid: 't-' + r.uid, authorId: 'twin', updatedAt: Date.now() + 1 }))];
  ctx.window.localStorage.setItem(KEY, JSON.stringify(srv));
  return drinks;
};
const add = (time, quantity, alcoholContent, end, date = '2026-06-20') => ctx.window.addDrink({ name: 'Rouge', category: 'Vin', quantity, unit: 'cL',
  alcoholContent, date, time, ...(end === undefined ? null : { endedAt: end && new Date(`${date}T${end}`).toISOString() }) });

test.before(async () => {
  ctx = await bootApp({ now: NOW });
  const { saveSetting } = ctx.window;
  await act(async () => {
    for (const [k, v] of Object.entries({ userWeight: 75, userGender: 'male', userHeight: 185, userBirthDate: '2004-03-01' })) await saveSetting(k, v);
    await add('20:00', 50, 8, '20:40', '2026-06-13'); await add('21:00', 50, 8, '21:50', '2026-06-13');
    await add('13:44', 12, 11, '14:19'); await add('14:20', 12, 13, '15:00'); await add('14:45', 12, 13, '15:20');
    await add('16:58', 15, 13.5, '17:43'); await add('20:50', 33, 6, null);
    await ctx.window.dbManager.addEvent({ type: 'meal', at: new Date(2026, 5, 20, 14, 15).toISOString() });
    ctx.window.dataBus.bump('events');
    await engine().setDisplayName('Moi');
    await engine().setEnabled(true);
    await engine().createGroup();
    await engine().setShareBac(true);
    await engine().refreshNow();
  }, 900);
  twin();
  await act(() => engine().refreshNow());
});
test.after(() => ctx && ctx.cleanup());

test('fiche d’un ami : mêmes taux, pic, prévision et sessions que dans mes Stats', async () => {
  const read = (root) => root.textContent.slice(root.textContent.indexOf('AlcoolémieEn direct')).replace(/\s*Personnaliser$/, '');
  await ctx.clickAria(/^Stats$/, 350);
  await ctx.statsView('Alcoolémie', 500);
  const mine = read(ctx.qa('main > div').find(d => d.style.display !== 'none'));
  assert.match(mine, /Pic de la session · atteint à 17:55539mg\/L/, 'la vue montre une vraie courbe');
  await ctx.clickAria(/^Amis$/, 400);
  await ctx.clickAria(/Voir les statistiques de Jumeau/, 500);
  await ctx.statsView('Alcoolémie', 500);
  const sheet = () => ctx.qa('button').find(b => b.getAttribute('aria-label') === 'Retour').parentElement.parentElement;
  assert.equal(read(sheet()), mine);
  assert.ok(!sheet().textContent.includes('Courbe approchée'));
  assert.ok(!sheet().textContent.includes('Repas'), 'ses repas comptent dans la courbe, sans être affichés');
  await ctx.clickAria(/^Retour$/, 300);
});

test('Comparer, Classement, pastille : mêmes chiffres pour lui et pour moi', async () => {
  const w = ctx.window;
  const now = w.computeBacOverTime(await w.dbManager.getAllDrinks(), 75, 'male',
    w.bacOptsFromSettings(await w.dbManager.getAllSettings(), await w.dbManager.getAllEvents())).current;
  const pill = Number(/JumeauAlcoolémie en direct(\d+)/.exec(ctx.tabText())[1]);
  assert.ok(Math.abs(pill - now) <= 2, `pastille ${pill}, moi ${now} (une minute d'écart au plus)`);
  await ctx.clickAria(/^Comparer/, 600);
  const row = await ctx.waitFor(() => ctx.qa('[role="dialog"]').map(d => d.textContent).find(x => /Taux/.test(x) && /Jumeau/.test(x)), { label: 'Comparer' });
  assert.match(row, /En direct(\d{3}) mg\/L=\1 mg\/LHabitudes/, 'même taux en direct des deux côtés');
  await ctx.clickAria(/^Retour$/, 300);
  // Les deux vues tirent leurs chiffres de cachedCompareProfile : comparé à la source.
  const members = engine().state.members, period = 'all', at = new Date();
  const pool = (await w.loadPoolByAuthor()).get('twin');
  const my = await w.dbManager.getAllDrinks(), settings = await w.dbManager.getAllSettings();
  const me = w.resolveComparePerson(w.COMPARE_ME, members, settings, w.bacOptsFromSettings(settings, await w.dbManager.getAllEvents()));
  const him = w.resolveComparePerson('twin', members, settings);
  const [a, b] = [w.cachedCompareProfile(my, w.compareProfileOpts(me, null, my), period, at), w.cachedCompareProfile(pool, w.compareProfileOpts(him, null, pool), period, at)];
  // Une boisson est en cours : quelques secondes séparent les deux calculs.
  const round = (x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, Math.round(v / (k === 'bourreMs' ? 60_000 : 1))]));
  assert.deepEqual(round(b.bac), round(a.bac));
  assert.ok(a.bac.peakBac > 500 && a.bac.sessions === 2);
});

test('ami sans profil complet : la fiche annonce une courbe approchée', async () => {
  const srv = server();
  Object.assign(srv.members.find(m => m.userId === 'twin'), { bacBeta: null, bacHeight: null });
  ctx.window.localStorage.setItem(KEY, JSON.stringify(srv));
  await act(() => engine().refreshNow());
  await ctx.clickAria(/Voir les statistiques de Jumeau/, 500);
  assert.match(ctx.text(), /Courbe approchée : Jumeau ne partage pas encore/);
  await ctx.clickAria(/^Retour$/, 300);
});

test('accord « poids et sexe » d’avant : bandeau, puis publication complète', async () => {
  await act(async () => { engine().state.bacConsent = false; await engine().setDisplayName('Moi'); await engine().refreshNow(); });
  assert.equal(server().myProfile.bacHeight, null, 'rien de plus sans réponse');
  assert.match(ctx.text(), /Tes amis voient une courbe différente de la tienne/);
  await ctx.clickText(/^Partager$/, 500);
  assert.doesNotMatch(ctx.text(), /Tes amis voient une courbe différente/);
  assert.equal(server().myProfile.bacHeight, 185);
  assert.equal(await ctx.window.dbManager.getSetting('share.bacConsent'), true);
  // Refuser coupe le partage du taux : poids et sexe partent aussi.
  await act(async () => { engine().state.bacConsent = false; await engine().refreshNow(); });
  await ctx.clickText(/^Ne plus partager mon taux$/, 500);
  assert.equal(server().myProfile.shareBac, false);
  assert.equal(server().myProfile.bacWeight, null);
});

test('proximité : désactivée par défaut, réglage avec explication, question, réponse', async () => {
  const w = ctx.window;
  const here = { latitude: 50.84661, longitude: 4.35281, accuracy: 20 };
  const calls = [];
  const tr = w.getTransport(), real = tr.nearby;
  tr.nearby = (gid, pos) => { calls.push(pos); return real(gid, pos); };
  Object.defineProperty(w.navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: (ok) => ok({ coords: here }) } });
  w.localStorage.setItem('alconote.geoConsent', 'granted');
  await act(() => engine().refreshNow());
  assert.equal(calls.length, 0, 'éteinte : aucun appel');
  await ctx.clickAria(/^Ouvrir les paramètres$/, 400);
  await ctx.clickAria(/^Proposer les amis à moins d’1 km$/, 300);
  assert.match(ctx.text(), /Personne ne voit ta position ni la distance/);
  await ctx.clickText(/^Activer$/, 400);
  assert.equal(engine().state.proximity, true);
  await ctx.clickAria(/^Fermer les paramètres$/, 400);
  let id;
  await act(async () => { const d = await add('21:30', 25, 5, null); id = d.id; await w.attachLocationToDrink(d.id, d.uid); }, 600);
  assert.deepEqual({ ...calls.find(Boolean) }, { lat: 50.847, lng: 4.353 }, 'position arrondie avant de quitter le téléphone');
  await ctx.waitFor(() => /Tu es avec Léa \?/.test(ctx.text()) && /21:30/.test(ctx.text()), { label: 'question' });
  const real2 = w.dbManager.setDrinksCompanions;
  w.dbManager.setDrinksCompanions = () => Promise.reject(new Error('QuotaExceededError'));
  try { await ctx.clickText(/^Oui$/, 400); } finally { w.dbManager.setDrinksCompanions = real2; }
  assert.match(ctx.text(), /Enregistrement impossible/, 'échec dit');
  assert.match(ctx.text(), /Tu es avec Léa \?/, 'la question reste');
  await ctx.clickText(/^Oui$/, 300);
  await ctx.waitFor(() => !/Tu es avec Léa \?/.test(ctx.text()), { label: 'réponse prise en compte' });
  const [person, ...twice] = await w.dbManager.getAllPeople();
  assert.equal(twice.length, 0, 'réessayer ne crée pas une seconde Léa');
  assert.equal(person.friendAuthorId, 'mock-lea');
  assert.deepEqual([...(await w.dbManager.getDrinkById(id)).with], [person.uid]);
  // Boisson saisie après coup : la position actuelle ne dit rien d'hier.
  const n = calls.filter(Boolean).length;
  await act(async () => { const d = await add('18:00', 25, 5, null, '2026-06-19'); await w.attachLocationToDrink(d.id, d.uid); });
  assert.equal(calls.filter(Boolean).length, n);
  // Coupée : tout est effacé.
  await act(() => engine().setProximity(false));
  assert.deepEqual([...server().nearby], []);
  assert.equal(await w.dbManager.getSetting('share.proximity'), null);
});

test('double tap sur « Oui » : une seule personne pour un ami', async () => {
  const w = ctx.window, member = { userId: 'mock-double', displayName: 'Double' };
  const [a, b] = await Promise.all([w.ensurePersonForFriend(member), w.ensurePersonForFriend(member)]);
  assert.equal(a.uid, b.uid);
  assert.equal((await w.dbManager.getAllPeople()).filter((p) => p.friendAuthorId === 'mock-double').length, 1);
  await act(() => w.deletePerson(a.id));
});

test('page d’une session : « Tu étais avec… », l’échec est dit', async () => {
  const db = ctx.window.dbManager, real = db.setDrinksCompanions;
  await act(async () => { twin(); await engine().refreshNow(); });
  await ctx.clickText(/^Historique$/, 400);
  await act(() => ctx.click(ctx.buttons().find((b) => /^Statistiques de la session/.test(b.getAttribute('aria-label') || ''))), 600);
  const yes = () => ctx.qa('[aria-label="Suggestion : Jumeau"] button, [aria-label*="Jumeau"][role="group"] button').find((b) => b.textContent === 'Oui');
  assert.ok(yes(), 'suggestion affichée');
  await ctx.waitFor(() => !/Enregistrement impossible/.test(ctx.text()), { label: 'message précédent parti', timeout: 9000 });
  db.setDrinksCompanions = () => Promise.reject(new Error('QuotaExceededError'));
  try { await act(() => ctx.click(yes())); } finally { db.setDrinksCompanions = real; }
  assert.match(ctx.text(), /Enregistrement impossible/);
  assert.doesNotMatch(ctx.text(), /Jumeau ajouté/);
  assert.ok(yes(), 'la suggestion reste');
  await ctx.clickAria(/^Retour$/, 600);   // écritures et relectures finies avant la fermeture
});
