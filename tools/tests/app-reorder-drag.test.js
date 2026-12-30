// Réordonner les sections Stats au doigt : la ligne suit le geste sans re-rendre
// la liste à chaque pointermove (règle « Gestes » de CLAUDE.md).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

const STEP = 56; // REORDER_ROW + REORDER_GAP
let ctx, host, root, renders, orders;

test.before(async () => {
  ctx = await bootApp();
  const { React, ReactDOM, SectionReorderList, document } = ctx.window;
  renders = 0; orders = [];
  host = document.body.appendChild(document.createElement('div'));
  root = ReactDOM.createRoot(host);
  const sections = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, title: `Section ${id}` }));
  await ctx.act(async () => {
    root.render(React.createElement(React.Profiler, { id: 'liste', onRender: () => { renders++; } },
      React.createElement(SectionReorderList, { sections, onChange: (ids) => orders.push(ids.join('')) })));
  });
});
test.after(() => ctx && ctx.cleanup());

const grip = (id) => [...host.querySelectorAll('button')].find((b) => b.getAttribute('aria-label').includes(`Section ${id}`));
const fire = (el, type, clientY) => ctx.act(async () => {
  el.dispatchEvent(new ctx.window.PointerEvent(type, { bubbles: true, cancelable: true, clientY, pointerId: 1 }));
});

test('glisser : un rendu par changement de place, pas par mouvement', async () => {
  const el = grip('a');
  await fire(el, 'pointerdown', 100);
  const before = renders;
  for (let k = 1; k <= 20; k++) await fire(el, 'pointermove', 100 + (2 * STEP + 4) * k / 20);
  assert.ok(renders - before <= 2, `${renders - before} rendus pour 20 mouvements et 2 places franchies`);
  assert.match(el.closest('div').style.transform, /translateY\(116px\)/, 'la ligne est sous le doigt');
  await fire(el, 'pointerup', 100 + 2 * STEP + 4);
  assert.deepEqual(orders, ['bcade']);
});

test('geste annulé par le système : la ligne revient à sa place, ordre inchangé', async () => {
  const el = grip('a'), before = orders.length;
  await fire(el, 'pointerdown', 100);
  await fire(el, 'pointermove', 130);
  await fire(el, 'pointercancel', 130);
  assert.match(el.closest('div').style.transform, /translateY\(0px\)/);
  assert.equal(orders.length, before, 'aucun nouvel ordre');
});
