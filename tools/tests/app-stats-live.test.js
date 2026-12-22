// Stats en direct : les chiffres suivent l'horloge (retour au premier plan,
// minuit) et la courbe d'alcoolémie dit vrai (couleurs, doigt, légende).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

const at = (day, h, m = 0) => new Date(2026, 5, day, h, m).getTime();
let ctx;
const section = (id) => ctx.q(`[data-stats-section="${id}"]`);
// L'app revient au premier plan à `ms` : aucun minuteur n'a tourné entre-temps.
const wakeAt = (ms) => ctx.act(async () => {
  ctx.setClock(ms);
  ctx.document.dispatchEvent(new ctx.window.Event('visibilitychange'));
  await ctx.sleep(200);
});

test.before(async () => {
  ctx = await bootApp({ now: at(16, 20, 30) });   // mardi 16 juin 2026
  await ctx.act(async () => {
    await ctx.window.addDrink({
      name: 'Triple', category: 'Bière', quantity: 50, unit: 'cL', alcoholContent: 8,
      date: '2026-06-16', time: '20:00',
    });
    await ctx.sleep(300);
  });
  await ctx.clickAria(/^Stats$/, 350);
  await ctx.clickText(/^Semaine$/, 200);
});
test.after(() => ctx && ctx.cleanup());

test('première session : la prévision ne parle pas de sessions précédentes', async () => {
  await ctx.statsView('Alcoolémie');
  const text = section('projection').textContent;
  assert.doesNotMatch(text, /toutes les précédentes/);
  assert.match(text, /[Pp]as encore de session passée/);
});

test('retour au premier plan : taux et délais recalculés aussitôt', async () => {
  const drinks = await ctx.window.dbManager.getAllDrinks();
  const expected = ctx.window.computeBacOverTime(drinks, 70, 'male', { nowMs: at(16, 22) }).current;
  await wakeAt(at(16, 22));
  assert.ok(expected > 0);
  assert.match(section('bac').textContent, new RegExp(`(^|\\D)${expected}(\\D|$)`));
});

test('temps bourré : suit l’horloge', async () => {
  await ctx.statsView('Général');
  const tile = () => [...section('general').querySelectorAll('button[aria-pressed]')]
    .find((b) => /bourré/i.test(b.textContent)).textContent;
  await wakeAt(at(16, 22));
  const before = tile();
  await wakeAt(at(16, 23));
  assert.notEqual(tile(), before);
});

test('minuit page ouverte : les deux périodes comparées gagnent un jour', async () => {
  const row = () => [...section('recap').querySelectorAll('[role="group"]')].slice(-2)
    .map((el) => el.getAttribute('aria-label'));
  assert.deepEqual(row(), ['Actuelle : 1', 'Précédente : 2'], 'mardi : lundi sobre, contre lundi et mardi derniers');
  await wakeAt(at(17, 0, 1));
  assert.deepEqual(row(), ['Actuelle : 2', 'Précédente : 3'], 'mercredi : un jour de plus des deux côtés');
});

// ── La courbe elle-même ────────────────────────────────────────────
async function mountChart(props) {
  const host = ctx.document.body.appendChild(ctx.document.createElement('div'));
  const root = ctx.window.ReactDOM.createRoot(host);
  await ctx.act(async () => root.render(ctx.window.React.createElement(ctx.window.SvgBACProjection, props)));
  return { svg: host.querySelector('svg'), done: () => ctx.act(async () => { root.unmount(); host.remove(); }) };
}

test('couleurs de la courbe : calées sur l’axe, pas sur la hauteur du trait', async () => {
  const { svg, done } = await mountChart({
    points: [{ t: -1, bac: 300 }, { t: 0, bac: 900 }, { t: 3, bac: 400 }, { t: 6, bac: 40 }],
  });
  const lineY = (color) => Number([...svg.querySelectorAll('line')]
    .find((l) => l.getAttribute('stroke') === color).getAttribute('y1'));
  const { T } = ctx.window;
  const gradients = [...svg.querySelectorAll('linearGradient')];
  assert.equal(gradients.length, 2);
  for (const g of gradients) {
    assert.equal(g.getAttribute('gradientUnits'), 'userSpaceOnUse');
    const y1 = Number(g.getAttribute('y1')), y2 = Number(g.getAttribute('y2'));
    const stop = (i) => y1 + (y2 - y1) * parseFloat(g.children[i].getAttribute('offset')) / 100;
    assert.ok(Math.abs(stop(0) - lineY(T.bacDanger)) < 0.05, 'rouge à 500 mg/L');
    assert.ok(Math.abs(stop(2) - lineY(T.bacWarn)) < 0.05, 'orange à 200 mg/L');
  }
  await done();
});

test('doigt après la fin de la courbe : seule la prévision est lue', async () => {
  const { svg, done } = await mountChart({
    points: [{ t: 0, bac: 500 }, { t: 4, bac: 32 }],
    forecast: [{ t: 0, bac: 500 }, { t: 4, bac: 700 }, { t: 10, bac: 100 }],
  });
  const [, , w, h] = svg.getAttribute('viewBox').split(' ').map(Number);
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: w, height: h });
  const pad = ctx.window.CHART.pad.cartesian;
  const touch = (t) => ctx.act(async () => {
    svg.dispatchEvent(new ctx.window.MouseEvent('pointerdown', {
      bubbles: true, clientX: pad.l + (w - pad.l - pad.r) * t / 10, clientY: 60,
    }));
  });
  await touch(2);
  assert.match(svg.textContent, /266 mg\/L.*prévu : 600 mg\/L/, 'avant la fin : les deux taux');
  await touch(7);
  assert.match(svg.textContent, /prévu : 400 mg\/L/);
  assert.doesNotMatch(svg.textContent, /32 mg\/L/, 'aucun taux inventé');
  const baseY = h - pad.b, legalY = Number([...svg.querySelectorAll('line')]
    .find((l) => l.getAttribute('stroke') === ctx.window.T.bacDanger).getAttribute('y1'));
  const ball = Number([...svg.querySelectorAll('circle')].pop().getAttribute('cy'));
  assert.ok(Math.abs((baseY - ball) / (baseY - legalY) * 500 - 400) < 1, 'la boule est sur la prévision');
  await done();
});
