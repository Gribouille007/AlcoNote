// Lieu d'une boisson, de l'ajout à la base (docs/donnees.md § Géolocalisation) :
// une seule demande, coordonnées gardées sans réseau, repli de 15 min quand le
// GPS se tait. Position, permission et géocodage simulés, horloge fixée.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

const NOW = new Date('2026-12-05T21:00:00').getTime();
const MIN = 60_000;
let ctx, gps, permission, online, asked, geocoder;
const W = () => ctx.window;
const db = () => W().dbManager;
const place = async (id) => (await db().getDrinkById(id)).location;
const found = async () => ({ ok: true, json: async () => ({ address: { road: 'Rue Fictive', city: 'Ville' } }) });
const fix = (latitude) => (ok) => ok({ coords: { latitude, longitude: 4, accuracy: 10 } });
const fail = (code) => (ok, ko) => ko({ code });
const dialogs = () => ctx.qa('button').filter((b) => b.textContent === 'Non merci').length;
// Ajoute une boisson et lance la capture de son lieu, comme le « + ».
async function addWithPlace(name, ms = 200) {
  let row;
  await ctx.act(async () => {
    row = await W().addDrink({ name, category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, date: '2026-12-05', time: '20:55' });
    W().attachLocationToDrink(row.id, row.uid);
    await ctx.sleep(ms);
  });
  return row.id;
}

test.before(async () => {
  ctx = await bootApp({ now: NOW });
  const nav = W().navigator;
  Object.defineProperty(nav, 'geolocation', { configurable: true, value: {
    getCurrentPosition: (ok, ko) => { asked++; setTimeout(() => gps(ok, ko), 5); },
  } });
  Object.defineProperty(nav, 'permissions', { configurable: true, value: { query: async () => ({ state: permission }) } });
  Object.defineProperty(nav, 'onLine', { configurable: true, get: () => online });
  W().fetch = (...a) => geocoder(...a);
  // Passe de rattrapage du lancement (4 s) : finie avant, sinon c'est elle qui
  // compléterait l'adresse à la place du retour du réseau.
  await ctx.flush(4200);
});
test.after(() => ctx && ctx.cleanup());
test.beforeEach(() => {
  W().localStorage.removeItem('alconote.geoConsent');
  W().forgetLastPosition();
  gps = fix(50); permission = 'granted'; online = true; asked = 0; geocoder = found;
  ctx.setClock(NOW);
});

test('deux ajouts rapprochés : un seul dialogue ; refusé, plus aucune demande ni position', async () => {
  permission = 'prompt';
  const a = await addWithPlace('Un');
  const b = await addWithPlace('Deux');
  assert.equal(dialogs(), 1);
  await ctx.clickText(/^Non merci$/, 300);
  const c = await addWithPlace('Trois');
  assert.equal(dialogs(), 0, 'la question n’est pas reposée');
  assert.equal(asked, 0, 'position jamais demandée au téléphone');
  for (const id of [a, b, c]) assert.equal(await place(id), null);
});

test('deux ajouts rapprochés, puis « Autoriser » : les deux boissons ont leur lieu', async () => {
  permission = 'prompt';
  const ids = [await addWithPlace('Quatre'), await addWithPlace('Cinq')];
  await ctx.clickText(/^Autoriser$/, 300);
  for (const id of ids) assert.equal((await place(id))?.latitude, 50);
});

test('hors ligne : coordonnées gardées sans adresse, complétées au retour du réseau', async () => {
  online = false;
  geocoder = async () => { throw new Error('aucune requête attendue hors ligne'); };
  const id = await addWithPlace('Cave');
  let loc = await place(id);
  assert.equal(loc.latitude, 50);
  assert.equal(loc.address, null);
  online = true; geocoder = found;
  await ctx.act(async () => { W().dispatchEvent(new (W().Event)('online')); await ctx.sleep(3400); });
  loc = await place(id);
  assert.equal(loc.address, 'Rue Fictive, Ville');
  assert.equal(loc.latitude, 50, 'position inchangée');
});

test('GPS muet : la dernière position sert 14 min, plus à 16 min', async () => {
  gps = fix(51);
  await addWithPlace('Position connue');
  gps = fail(3);
  ctx.setClock(NOW + 14 * MIN);
  assert.equal((await place(await addWithPlace('Juste après'))).latitude, 51);
  ctx.setClock(NOW + 16 * MIN);
  assert.equal(await place(await addWithPlace('Trop tard')), null);
});

test('refus du téléphone : la dernière position ne sert pas, et plus aucune tentative', async () => {
  gps = fix(52);
  await addWithPlace('Avant refus');
  gps = fail(1);
  assert.equal(await place(await addWithPlace('Refusée')), null);
  const before = asked;
  gps = fix(53);
  assert.equal(await place(await addWithPlace('Après')), null);
  assert.equal(asked, before);
});

test('réseau lent : les coordonnées sont enregistrées sans attendre l’adresse', async () => {
  geocoder = () => new Promise(() => {});
  const loc = await place(await addWithPlace('Bar au fond', 500));
  assert.ok(loc, 'app fermée maintenant : le lieu serait perdu');
  assert.equal(loc.latitude, 50);
});

test('modifier le prix pendant la recherche du GPS ne l’efface pas', async () => {
  let answer;
  gps = (ok) => { answer = () => fix(50)(ok); };
  const id = await addWithPlace('Brune');
  await ctx.waitFor(() => ctx.q('[aria-label^="Voir les détails de Brune"]'), { label: 'Brune listée' });
  await ctx.clickAria(/^Voir les détails de Brune/, 300);
  await ctx.clickAria(/^Modifier l'entrée/, 300);
  await ctx.act(async () => { answer(); await ctx.sleep(300); });
  assert.equal((await place(id)).latitude, 50, 'le lieu arrive, feuille ouverte');
  await ctx.setInput(ctx.findInputByAria(/^Prix de l'entrée$/), '4');
  await ctx.clickText(/^Enregistrer$/, 500);
  assert.equal((await db().getDrinkById(id)).price, 4);
  assert.equal((await place(id))?.latitude, 50);
});

// donnees-I3 (choix du propriétaire) : le lieu d'aujourd'hui n'est pas celui d'hier.
test('boisson datée de plus d’une heure : pas de lieu automatique ni de demande', async () => {
  permission = 'prompt';
  ctx.setClock(NOW + 54 * MIN);   // bue à 20:55, il est 21:54
  await addWithPlace('Encore là');
  assert.equal(dialogs(), 1, 'moins d’une heure : la question est posée');
  await ctx.clickText(/^Autoriser$/, 300);
  assert.equal(asked, 1);
  ctx.setClock(NOW + 56 * MIN);
  assert.equal(await place(await addWithPlace('Après coup')), null);
  W().localStorage.removeItem('alconote.geoConsent');
  await addWithPlace('Après coup encore');
  assert.equal(dialogs(), 0, 'aucune question');
  assert.equal(asked, 1, 'position jamais demandée');
});

// donnees-I4 (choix du propriétaire) : « Localiser » est un geste volontaire.
test('« Localiser » après « Non merci » : la question revient, et « Autoriser » vaut pour la suite', async () => {
  permission = 'prompt';
  const id = await addWithPlace('Refusée');
  await ctx.clickText(/^Non merci$/, 300);
  permission = 'granted';   // même si le téléphone, lui, a déjà dit oui
  assert.equal(await place(await addWithPlace('Ajout automatique')), null);
  assert.equal(dialogs(), 0, 'jamais pour l’ajout automatique');
  await ctx.waitFor(() => ctx.q('[aria-label^="Voir les détails de Refusée"]'), { label: 'Refusée listée' });
  await ctx.clickAria(/^Voir les détails de Refusée/, 300);
  await ctx.clickAria(/^Modifier l'entrée/, 300);
  await ctx.clickAria(/^Localiser$/, 300);
  assert.equal(dialogs(), 1, 'question reposée');
  await ctx.clickText(/^Non merci$/, 300);
  assert.equal(asked, 0, 'deuxième refus respecté');
  gps = fail(3);
  await ctx.clickAria(/^Localiser$/, 300);
  await ctx.clickText(/^Autoriser$/, 300);
  gps = fix(50);
  await ctx.clickAria(/^Localiser$/, 300);
  assert.equal(dialogs(), 0, 'accord gardé même si le GPS s’est tu');
  await ctx.clickText(/^Enregistrer$/, 500);
  assert.equal((await place(id))?.latitude, 50);
  assert.equal((await place(await addWithPlace('Ensuite')))?.latitude, 50, 'ajout automatique réactivé');
});

test('« Localiser », refusé par le téléphone : aucune question, aucune tentative', async () => {
  permission = 'denied';
  assert.equal(await W().captureLocationForDrink(), null);
  assert.equal(dialogs(), 0);
  assert.equal(asked, 0);
});

// Voisins de donnees-I2 : l'adresse arrive en second, sans rien écraser.
test('réseau lent : l’adresse complète ensuite la position déjà enregistrée', async () => {
  let answer;
  geocoder = () => new Promise((ok) => { answer = () => ok(found()); });
  const id = await addWithPlace('Terrasse', 300);
  await ctx.act(async () => { answer(); await ctx.sleep(300); });
  const loc = await place(id);
  assert.equal(loc.address, 'Rue Fictive, Ville');
  assert.equal(loc.latitude, 50);
  assert.equal(loc.accuracy, 10);
});

test('réseau lent : un lieu retiré avant l’arrivée de l’adresse ne revient pas', async () => {
  let answer;
  geocoder = () => new Promise((ok) => { answer = () => ok(found()); });
  const id = await addWithPlace('Discrète', 300);
  await ctx.act(async () => {
    await W().updateDrink(id, { location: null });
    answer(); await ctx.sleep(300);
  });
  assert.equal(await place(id), null);
});

// Voisin de donnees-I1 : ne plus réécrire le lieu ne doit pas empêcher de le changer.
test('modifier une entrée : « Retirer le lieu » puis « Localiser » sont bien enregistrés', async () => {
  const id = await addWithPlace('Rousse');
  const edit = async (action) => {
    await ctx.waitFor(() => ctx.q('[aria-label^="Voir les détails de Rousse"]'), { label: 'Rousse listée' });
    await ctx.clickAria(/^Voir les détails de Rousse/, 300);
    await ctx.clickAria(/^Modifier l'entrée/, 300);
    await ctx.clickAria(action, 300);
    await ctx.clickText(/^Enregistrer$/, 500);
  };
  await edit(/^Retirer le lieu$/);
  assert.equal(await place(id), null);
  gps = fix(48);
  await edit(/^Localiser$/);
  assert.equal((await place(id))?.latitude, 48);
});
