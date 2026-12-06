// Réorganisation des sections Stats au doigt (constat I6, revue 2026-12-06) :
// le geste suit le doigt en écrivant le transform dans le style — JAMAIS un
// setState par pointermove (avant : un re-rendu de toute la liste à chaque
// événement). L'état React ne bouge que quand la place cible change.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
test.before(async () => { ctx = await bootApp(); });
test.after(() => ctx && ctx.cleanup());

test('drag : ≤ 3 commits pour 20 pointermove, ordre committé au relâcher', async () => {
  const { window: w, act } = ctx;
  const R = w.React;
  const sections = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, title: `Section ${id}` }));
  let commits = 0;
  let result = null;
  const host = w.document.createElement('div');
  w.document.body.appendChild(host);
  const root = w.ReactDOM.createRoot(host);
  await act(async () => {
    root.render(R.createElement(R.Profiler, { id: 'reorder', onRender: () => { commits++; } },
      R.createElement(w.SectionReorderList, { sections, onChange: (ids) => { result = ids; } })));
  });
  const grip = [...host.querySelectorAll('button')].find((b) => /Déplacer « Section a »/.test(b.getAttribute('aria-label')));
  assert.ok(grip, 'poignée de la 1re section');
  const fire = (type, clientY) => {
    const ev = new w.PointerEvent(type, { bubbles: true, cancelable: true, clientY, pointerId: 1 });
    grip.dispatchEvent(ev);
  };
  const REORDER_STEP = 56; // ligne 48 + écart 8 (stats.jsx)
  await act(async () => { fire('pointerdown', 100); });
  const before = commits;
  // 20 pas jusqu'à 2 places plus bas (2 × 56 px + marge), un act() par
  // événement : sur téléphone chaque pointermove arrive dans sa frame.
  for (let k = 1; k <= 20; k++) {
    await act(async () => { fire('pointermove', 100 + Math.round((2 * REORDER_STEP + 4) * k / 20)); });
  }
  const during = commits - before;
  assert.ok(during <= 3, `${during} commits pendant le geste (attendu ≤ 3 : un par changement de place)`);
  const row = grip.closest('div[style*="translateY"]');
  assert.match(row.style.transform, /translateY\(116px\)/, 'la ligne suit le doigt (transform écrit en direct)');
  await act(async () => { fire('pointerup', 100 + 2 * REORDER_STEP + 4); });
  assert.deepEqual(result, ['b', 'c', 'a', 'd', 'e'], 'ordre committé au relâcher');
  await act(async () => { root.unmount(); });
});
