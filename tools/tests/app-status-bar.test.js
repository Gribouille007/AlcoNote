// Barre d'état iOS (PWA, iOS 26+) : la bande fixe invisible <StatusBarEdge/>
// donne à WebKit la couleur de la barre d'état (sinon : flou Liquid Glass,
// barre coupée de l'app, tiroir/voile qui « s'arrête net » sous elle).
// Vérifie : bande présente, qualifiante (fixe, pleine largeur, > 10 px, en
// haut, au-dessus de tout, invisible), teinte = fond de l'app, voile sous une
// feuille, fond du tiroir sous les Paramètres, retour au fond à la fermeture.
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

const edges = () => ctx.window.document.querySelectorAll('[data-status-edge]');
const edge = () => edges()[0];
const tint = () => edge().style.backgroundColor;

test('bande unique, fixe en haut, pleine largeur, > 10 px, invisible, au-dessus de tout', () => {
  assert.equal(edges().length, 1, 'une seule bande');
  const s = edge().style;
  assert.equal(s.position, 'fixed');
  assert.equal(s.top, '0px');
  assert.equal(s.left, '0px');
  assert.equal(s.right, '0px');
  assert.ok(parseFloat(s.height) > 10, 'hauteur > 10 px (chemin rapide WebKit)');
  assert.equal(s.pointerEvents, 'none', 'ne capte aucun tap');
  assert.equal(s.zIndex, '2147483647', 'au-dessus de tous les overlays');
  assert.equal(edge().getAttribute('aria-hidden'), 'true');
});

test('teinte par défaut = fond de l’app (thème courant)', () => {
  assert.equal(ctx.window.statusTintColor(), ctx.window.T.bg);
});

test('feuille du bas : teinte du voile, puis retour au fond à la fermeture', async () => {
  await ctx.clickAria(/^Ajouter une boisson$/, 400);
  await ctx.waitFor(() => /color-mix/.test(ctx.window.statusTintColor()), { label: 'teinte voile' });
  assert.equal(ctx.window.statusTintColor(), ctx.window.scrimEdgeColor());
  await ctx.act(async () => {
    ctx.window.document.dispatchEvent(new ctx.window.KeyboardEvent('keydown', { key: 'Escape' }));
    await ctx.sleep(400);
  });
  await ctx.waitFor(() => ctx.window.statusTintColor() === ctx.window.T.bg, { label: 'retour fond' });
});

test('tiroir Paramètres : teinte du tiroir (fond de l’app), pas du voile', async () => {
  await ctx.clickAria(/Ouvrir les paramètres/, 400);
  await ctx.waitFor(() => ctx.text().includes('Poids (kg)'), { label: 'tiroir ouvert' });
  assert.equal(ctx.window.statusTintColor(), ctx.window.T.bg);
  await ctx.clickAria(/Fermer les paramètres/, 400);
});
