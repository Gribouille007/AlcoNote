'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

for (const action of ['scan', 'add-drink', 'stats']) {
  test('raccourci consommé une fois : ' + action, async () => {
    const ctx = await bootApp({ categories: [], url: 'http://localhost/?action=' + action + '&other=1#test' });
    try {
      assert.equal(ctx.window.location.search, '?other=1');
      assert.equal(ctx.window.location.hash, '#test');
      if (action === 'stats') {
        assert.equal(ctx.window.localStorage.getItem('alconote.tab'), 'stats');
        assert.equal(ctx.q('header h1').textContent, 'Statistiques');
      } else {
        assert.ok(ctx.q('[aria-label="Nouvelle boisson"]'));
        assert.equal(!!ctx.q('#scanner-viewport'), action === 'scan');
        if (action === 'scan') {
          await ctx.clickAria(/^Fermer le scanner$/);
          await ctx.waitFor(() => !ctx.q('#scanner-viewport'), { label: 'fermeture du scanner' });
          assert.ok(ctx.q('[aria-label="Nouvelle boisson"]'), 'le formulaire reste ouvert');
          assert.equal(ctx.window.cameraScanner.isScanning, false);
        }
      }
    } finally { ctx.cleanup(); }
  });
}
