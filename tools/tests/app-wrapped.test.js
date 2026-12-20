// Wrapped dans l'app : entrée depuis Stats (Mois / Année seulement),
// navigation stories (boutons, clavier, pause), Retour système, export.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
const pad2 = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

test.before(async () => {
  ctx = await bootApp();
  await ctx.waitFor(() => ctx.text().includes('Bière'), { label: 'seed' });
  const today = iso(new Date());
  await ctx.act(async () => {
    await ctx.window.addDrink({ name: 'Jupiler', category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5.2, date: today, time: '20:00', price: 3 });
    await ctx.window.addDrink({ name: 'Jupiler', category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5.2, date: today, time: '21:00' });
    await ctx.sleep(300);
  });
  await ctx.clickAria(/^Stats$/, 350);
  await ctx.waitFor(() => ctx.text().includes('Statistiques générales'), { label: 'stats' });
});
test.after(() => ctx && ctx.cleanup());

const dialog = () => ctx.qa('[role="dialog"]').find(d => /^Wrapped /.test(d.getAttribute('aria-label') || ''));
const key = (k) => ctx.act(async () => {
  ctx.document.dispatchEvent(new ctx.window.KeyboardEvent('keydown', { key: k, bubbles: true }));
  await ctx.sleep(80);
});

test('entrée absente sur Semaine, présente sur Mois', async () => {
  assert.ok(!ctx.buttons().some(b => /Ouvrir le Wrapped/.test(b.getAttribute('aria-label') || '')));
  await ctx.clickText(/^Mois$/, 250);
  assert.ok(ctx.buttons().some(b => /Ouvrir le Wrapped/.test(b.getAttribute('aria-label') || '')));
});

test('ouverture : carte d’ouverture, progression, période en cours', async () => {
  await ctx.clickAria(/Ouvrir le Wrapped/, 300);
  const d = dialog();
  assert.ok(d, 'vue Wrapped montée');
  assert.match(d.textContent, /AlcoNote Wrapped/);
  assert.match(d.textContent, /2boissons/);
  assert.match(d.textContent, /1 \/ \d/);
});

test('navigation : suivante / précédente / clavier, pause', async () => {
  await ctx.clickAria(/^Carte suivante$/, 150);
  assert.match(dialog().textContent, /Boisson favorite/);
  assert.match(dialog().textContent, /Jupiler/);
  await key('ArrowRight');
  assert.match(dialog().textContent, /3 \/ /);
  await key('ArrowLeft');
  await key('ArrowLeft');
  assert.match(dialog().textContent, /1 \/ /);
  await key('ArrowLeft');
  assert.match(dialog().textContent, /1 \/ /, 'jamais avant la première carte');
  await ctx.clickAria(/^Mettre en pause$/, 80);
  assert.ok(ctx.buttons().some(b => b.getAttribute('aria-label') === 'Reprendre le défilement'));
  await key(' ');
  assert.ok(ctx.buttons().some(b => b.getAttribute('aria-label') === 'Mettre en pause'));
});

test('export : lieux exclus par défaut, masquage du montant proposé, Échap ne ferme que la sheet', async () => {
  // Aller jusqu'à la carte Budget pour vérifier le chiffre.
  for (let i = 0; i < 8 && !/Budget/.test(dialog().textContent); i++) await key('ArrowRight');
  assert.match(dialog().textContent, /3 €/);
  await ctx.clickAria(/^Exporter en image$/, 300);
  const sheet = ctx.qa('[role="dialog"]').find(x => x.getAttribute('aria-label') === 'Exporter le Wrapped en image');
  assert.ok(sheet, 'sheet d’export');
  const sw = (re) => [...sheet.querySelectorAll('[role="switch"]')].find(s => re.test(s.getAttribute('aria-label')));
  assert.equal(sw(/^Budget$/).getAttribute('aria-checked'), 'true');
  assert.ok(sw(/^Masquer le montant$/), 'masquage proposé');
  assert.match(sheet.textContent, /ni identifiant, ni adresse, ni coordonnées/);
  await key('Escape');
  await ctx.sleep(250);
  assert.ok(!ctx.qa('[role="dialog"]').some(x => x.getAttribute('aria-label') === 'Exporter le Wrapped en image'));
  assert.ok(dialog(), 'le Wrapped reste ouvert');
});

test('dernière carte : le récap ouvre le partage des stories', async () => {
  for (let i = 0; i < 8 && !dialog().textContent.includes('Ton récap'); i++) await key('ArrowRight');
  assert.match(dialog().textContent, /Ton récap/);
  assert.match(dialog().textContent, /Jupiler/);
  await ctx.clickAria(/^Partager mes stories$/, 300);
  assert.match(ctx.text(), /Instagram/);
  await key('Escape');
  await ctx.sleep(250);
});

test('Retour système : referme le Wrapped', async () => {
  await ctx.act(async () => { ctx.window.history.back(); await ctx.sleep(400); });
  assert.ok(!dialog(), 'Wrapped fermé');
  assert.ok(ctx.text().includes('Statistiques générales'));
});
