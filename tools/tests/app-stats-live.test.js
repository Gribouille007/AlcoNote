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

test('Calendrier : la grille s’affiche avec seulement des boissons à 0 %, pas « Aucune donnée »', async () => {
  const day = (alcoholContent) => ({ drinks: [{ date: '2026-06-16', time: '12:00', quantity: 25, unit: 'cL', alcoholContent }],
    period: 'week', range: ctx.window.getPeriodRange('week', at(16, 12)), anchor: at(16, 12), dayMs: at(16, 0), sober: 2, collapsed: new Set() });
  const Comp = ctx.window.STATS_SECTIONS.find((s) => s.id === 'heatmap').Comp;
  const show = async (props) => {
    const host = ctx.document.body.appendChild(ctx.document.createElement('div'));
    const root = ctx.window.ReactDOM.createRoot(host);
    await ctx.act(async () => root.render(ctx.window.React.createElement(Comp, props)));
    const out = [!!host.querySelector('svg[role="img"]'), /Aucune donnée/.test(host.textContent)];
    await ctx.act(async () => { root.unmount(); host.remove(); });
    return out;
  };
  assert.deepEqual(await show(day(0)), [true, false]);
  assert.deepEqual(await show({ ...day(0), drinks: [] }), [false, true], 'aucune boisson : le message reste');
});

test('minuit page ouverte : les deux périodes comparées gagnent un jour', async () => {
  const row = () => [...section('recap').querySelectorAll('[role="group"]')].slice(-2)
    .map((el) => el.getAttribute('aria-label'));
  assert.deepEqual(row(), ['Actuelle : 1', 'Précédente : 2'], 'mardi : lundi sobre, contre lundi et mardi derniers');
  await wakeAt(at(17, 0, 1));
  assert.deepEqual(row(), ['Actuelle : 2', 'Précédente : 3'], 'mercredi : un jour de plus des deux côtés');
});

// ── La courbe elle-même ────────────────────────────────────────────
async function mountChart(props, name = 'SvgBACProjection') {
  const host = ctx.document.body.appendChild(ctx.document.createElement('div'));
  const root = ctx.window.ReactDOM.createRoot(host);
  await ctx.act(async () => root.render(ctx.window.React.createElement(ctx.window[name], props)));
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

test('anneau : une catégorie à 100 % à côté d’une autre à 0 est dessinée', async () => {
  const { svg, done } = await mountChart({ data: [{ name: 'Vin', v: 0 }, { name: 'Bière', v: 3 }] }, 'SvgDonut');
  const color = ctx.window.catColor('Bière', 65);
  const drawn = [...svg.querySelectorAll('circle, path')].filter((el) => el.getAttribute('stroke') === color).some((el) => {
    if (el.tagName === 'circle') return true;
    // Un arc dont le début et la fin se confondent n'est pas dessiné (SVG 2 § 9.5.1).
    const n = el.getAttribute('d').match(/-?\d+(\.\d+)?(e-?\d+)?/g).map(Number);
    return Math.hypot(n[0] - n[n.length - 2], n[1] - n[n.length - 1]) > 0.01;
  });
  await done();
  assert.ok(drawn);
});

test('anneau : la catégorie choisie vaut 0 → son nom et 0 % au centre', async () => {
  const { svg, done } = await mountChart({ data: [{ name: 'Vin', v: 0 }, { name: 'Bière', v: 3 }], activeName: 'Vin' }, 'SvgDonut');
  const center = [...svg.querySelectorAll('text')].map((x) => x.textContent);
  await done();
  assert.deepEqual(center, ['VIN', '0%']);
});

test('en français : « Mar. », L M M J V S D, « hausse » et « baisse »', async () => {
  await ctx.statsView('Tendances');
  assert.match(section('temporal').textContent, /Mar\./);
  const cal = ctx.window.buildCalendarModel([], 'week', ctx.window.getPeriodRange('week', at(16, 12)), at(16, 12));
  assert.equal(cal.colLabels.join(''), 'LMMJVSD');
  for (const [delta, label] of [[12, 'hausse de 12% vs hier'], [-12, 'baisse de 12% vs hier'], [0, 'stable de 0% vs hier']]) {
    const host = ctx.document.body.appendChild(ctx.document.createElement('div'));
    const root = ctx.window.ReactDOM.createRoot(host);
    await ctx.act(async () => root.render(ctx.window.React.createElement(ctx.window.DeltaBadge, { delta, vs: 'hier' })));
    assert.equal(host.querySelector('[aria-label]').getAttribute('aria-label'), label);
    await ctx.act(async () => { root.unmount(); host.remove(); });
  }
});

// ── Page restée ouverte d'un jour à l'autre ─────────────────────────
const period = (name) => ctx.act(async () => {
  ctx.click(ctx.qa('[role="tablist"] [role="tab"], [role="radio"]').filter((b) => b.textContent === name).pop());
  await ctx.sleep(300);
});
const drink = async (o) => {
  await ctx.act(async () => {
    await ctx.window.addDrink({ name: 'Triple', category: 'Bière', quantity: 12.5, unit: 'cL', alcoholContent: 8, ...o });
    await ctx.sleep(300);
  });
  await ctx.act(() => ctx.sleep(300));   // le taux en direct suit au rendu d'après
};

test('pastille du taux : ouvre l’alcoolémie en direct même si l’utilisateur l’a masquée', async () => {
  await wakeAt(at(17, 0, 2));
  await ctx.act(async () => {
    await ctx.window.dbManager.setSetting(ctx.window.SECTION_HIDDEN_KEY, JSON.stringify(['bac']));
    ctx.window.dataBus.bump('settings');
    await ctx.sleep(300);
  });
  await ctx.statsView('Alcoolémie');
  assert.equal(section('bac'), null, 'masquée');
  await ctx.statsView('Boissons');
  await ctx.clickAria(/^Voir le détail de mon taux$/, 500);
  assert.ok(section('bac'), 'affichée sur demande');
  await ctx.act(async () => {
    await ctx.window.dbManager.setSetting(ctx.window.SECTION_HIDDEN_KEY, '[]');
    ctx.window.dataBus.bump('settings');
    await ctx.sleep(300);
  });
});

test('« Tout », page ouverte depuis hier : la boisson du jour est comptée', async () => {
  await ctx.statsView('Général');
  await period('Tout');
  const count = () => Number(section('general').querySelector('button[aria-pressed]').textContent.match(/\d+/)[0]);
  const before = count();
  await wakeAt(at(18, 12));
  await drink({ date: '2026-06-18', time: '11:00' });
  assert.equal(count(), before + 1);
});

test('« Moyenne mobile », page ouverte depuis hier : la courbe finit aujourd’hui', async () => {
  await ctx.statsView('Tendances');
  await ctx.clickText(/mobile/, 200);
  await wakeAt(at(19, 12));
  assert.equal([...section('trends').querySelectorAll('svg text')].pop().textContent, '19/6');
});

test('Calendrier, page ouverte depuis hier : aujourd’hui n’est plus un jour à venir', async () => {
  await ctx.statsView('Général');
  await period('Mois');
  const future = () => section('heatmap').querySelectorAll('g[opacity]').length;
  assert.equal(future(), 11, '20 → 30 juin');
  await wakeAt(at(20, 12));
  assert.equal(future(), 10);
});

test('Éthylotest : seules les mesures de la période comptent', async () => {
  await drink({ date: '2026-06-02', time: '20:00' });
  await ctx.act(async () => {
    const breath = (ms, value) => ctx.window.addEvent({ type: 'breath', at: new Date(ms).toISOString(), value, unit: 'air_mgl' });
    await breath(at(2, 21), 1);      // 2000 mg/L, il y a deux semaines
    await breath(at(16, 21), 0.2);   // 400 mg/L, cette semaine
    await ctx.sleep(300);
  });
  await period('Semaine');
  await ctx.statsView('Alcoolémie');
  assert.match(section('sessions').textContent, /Record mesuré400/);
  // « Tout » : même une mesure d'avant la première boisson du journal.
  await ctx.act(async () => {
    await ctx.window.addEvent({ type: 'breath', at: new Date(2026, 4, 1, 12).toISOString(), value: 1.5, unit: 'air_mgl' });
    await ctx.sleep(300);
  });
  assert.match(section('sessions').textContent, /Mesures1Record mesuré400/);
  await period('Tout');
  assert.match(section('sessions').textContent, /Mesures3Record mesuré3/);
});

test('liste des consommations : virgule décimale en français', async () => {
  await wakeAt(at(20, 12, 30));
  await drink({ date: '2026-06-20', time: '12:20' });
  await ctx.clickText(/prises en compte|consommations prises/i, 200);
  assert.match(section('projection').textContent, /12,5 cL/);
});

test('« Jour » choisi hier : reste sur hier, avec le retour à aujourd’hui', async () => {
  const back = () => ctx.qa('button').some((b) => /revenir à aujourd/i.test(b.textContent + (b.getAttribute('aria-label') || '')));
  await ctx.statsView('Général');
  await period('Jour');
  assert.equal(back(), false);
  const count = () => Number(section('general').querySelector('button[aria-pressed]').textContent.match(/\d+/)[0]);
  const before = count();
  await wakeAt(at(21, 0, 5));
  assert.equal(count(), before);
  assert.equal(back(), true);
});

test('« Cumul », page ouverte depuis hier : la courbe actuelle gagne un jour', async () => {
  await wakeAt(at(23, 12));
  await drink({ date: '2026-06-22', time: '20:00' });
  await ctx.statsView('Tendances');
  await period('Semaine');
  await ctx.clickText(/^Cumul$/, 200);
  const steps = () => Math.max(...[...section('trends').querySelectorAll('path')]
    .filter((p) => p.getAttribute('stroke') === ctx.window.T.accent)
    .map((p) => (p.getAttribute('d').match(/L/g) || []).length));
  assert.equal(steps(), 1, 'lundi → mardi');
  await wakeAt(at(24, 12));
  assert.equal(steps(), 2, 'lundi → mercredi');
});

test('Calendrier : la case choisie le reste au tick minute', async () => {
  await ctx.statsView('Général');
  await period('Mois');
  const svg = section('heatmap').querySelector('svg[role="img"]');
  const [, , w, h] = svg.getAttribute('viewBox').split(' ').map(Number);
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: w, height: h });
  const cell = [...svg.querySelectorAll('text')].find((x) => x.textContent === '16');
  const point = { bubbles: true, clientX: Number(cell.getAttribute('x')), clientY: Number(cell.getAttribute('y')) };
  for (const type of ['pointerdown', 'pointerup']) {
    await ctx.act(async () => { svg.dispatchEvent(new ctx.window.MouseEvent(type, point)); await ctx.sleep(50); });
  }
  assert.match(section('heatmap').textContent, /Voir 16 juin/);
  await wakeAt(at(24, 12, 1));
  assert.match(section('heatmap').textContent, /Voir 16 juin/);
});

test('« Par mois », page ouverte depuis le mois dernier : le nouveau mois apparaît', async () => {
  await drink({ date: '2026-05-10', time: '20:00' });
  await wakeAt(at(30, 12));
  await ctx.statsView('Tendances');
  await ctx.clickText(/^Par mois$/, 200);
  const last = () => [...section('trends').querySelectorAll('svg text')].map((x) => x.textContent).filter((x) => /^[A-Z]/.test(x)).pop();
  assert.equal(last(), 'Juin');
  await wakeAt(at(31, 12));   // 1er juillet
  assert.equal(last(), 'Jul');
});
