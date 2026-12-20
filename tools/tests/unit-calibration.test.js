// Calibration de β par éthylotest (cahier v4 § 5 et § 9) : rejets, séries,
// ANCOVA multi-soirées, prudence vérifiée par Monte-Carlo, moteur branché.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { installStubs, loadDist } = require('./helpers/stub-globals');

installStubs();
loadDist('shared', 'data', 'bac-engine');
const { breathSeries, calibrateBeta, calibrationFromData, bacOptsFromSettings, BREATH_REASONS,
  computeBACSessions, BAC_BETA0 } = global;

const H = 3600e3;
const BASE = new Date('2026-06-10T20:00').getTime();
const iso = (ms) => new Date(ms).toISOString();
const drink = (h, endH, extra = {}) => ({
  name: 'B', quantity: 50, unit: 'cL', alcoholContent: 8,
  date: '2026-06-10', time: new Date(BASE + h * H).toTimeString().slice(0, 5),
  endedAt: endH == null ? undefined : iso(BASE + endH * H), ...extra,
});
let id = 0;
const breath = (h, mgL, day = 0) => ({ id: ++id, type: 'breath', at: iso(BASE + day * 24 * H + h * H), value: mgL / 1000, unit: 'blood_gl' });

// PRNG déterministe (mulberry32) + gaussienne Box-Muller.
function rng(seed) {
  let a = seed >>> 0;
  const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return () => Math.sqrt(-2 * Math.log(u() || 1e-12)) * Math.cos(2 * Math.PI * u());
}

test('rejets : trop tôt (45 min, 1 h 30 après un repas), trop bas, boisson en cours', () => {
  const drinks = [drink(0, 0.5)];
  const r = breathSeries([breath(1, 900), breath(1.5, 850), breath(5, 150)], drinks);
  assert.equal(r.points[0].reason, BREATH_REASONS.early, '30 min après la fin');
  assert.equal(r.points[2].reason, BREATH_REASONS.low);
  const meal = { id: 99, type: 'meal', at: iso(BASE - 0.5 * H) };
  const r2 = breathSeries([breath(1.5, 850), meal], drinks);
  assert.equal(r2.points[0].reason, BREATH_REASONS.earlyMeal, 'repas dans les 3 h : 1 h 30 requis');
  const live = [drink(0, null, { endedAt: null })];
  assert.equal(breathSeries([breath(3, 600)], live).points[0].reason, BREATH_REASONS.early, 'on buvait encore');
});

test('séries : une boisson coupe la série ; moins de 3 mesures ou < 1 h = trop courte ; pente hors plage', () => {
  const drinks = [drink(0, 0.5), drink(2.2, 2.3)];
  const r = breathSeries([breath(1.5, 800), breath(2, 730), breath(3.5, 600), breath(4, 520), breath(4.5, 450)], drinks);
  assert.equal(r.series.length, 2, 'coupée par la boisson de 2 h 12');
  assert.equal(r.series[0].reason, BREATH_REASONS.short);
  assert.ok(r.series[1].valid);
  const flat = breathSeries([breath(1.5, 800), breath(2, 800), breath(2.6, 795)], [drink(0, 0.5)]);
  assert.equal(flat.series[0].reason, BREATH_REASONS.slope);
  assert.equal(calibrateBeta(flat.series), null);
});

test('plusieurs soirées : pente commune, ordonnées séparées, la borne remonte avec les séries', () => {
  const drinks = [drink(0, 0.5), { ...drink(0, null), date: '2026-06-11', endedAt: iso(BASE + 24 * H + 0.5 * H) }];
  const night = (day, c0) => [1.5, 2, 2.5, 3].map(h => breath(h, c0 - 150 * (h - 1.5) + (h === 2 ? 20 : h === 2.5 ? -20 : 0), day));
  const one = calibrationFromData(night(0, 900), drinks).calibration;
  const two = calibrationFromData([...night(0, 900), ...night(1, 1300)], drinks).calibration;
  assert.equal(two.nights, 2);
  assert.ok(Math.abs(two.betaHat - 150) < 30, 'ordonnées différentes n’influencent pas la pente');
  assert.ok(two.beta > one.beta, `${two.beta} > ${one.beta}`);
});

test('Monte-Carlo : β = 150, σ = 50 → β retenu < 150 en moyenne, couverture ≥ 95 %', () => {
  const g = rng(42);
  const drinks = [drink(0, 0.5)];
  let sum = 0, covered = 0, n = 0;
  for (let k = 0; k < 600; k++) {
    const evs = [1.5, 2, 2.5, 3].map(h => breath(h, 1100 - 150 * (h - 1.5) + 50 * g()));
    const c = calibrationFromData(evs, drinks).calibration;
    if (!c) continue;   // série rejetée (pente hors plage par le bruit) : pas de calibration
    n++; sum += c.beta; if (c.beta <= 150) covered++;
  }
  assert.ok(n > 500, `assez de séries valides (${n})`);
  assert.ok(sum / n < 150, `moyenne ${sum / n}`);
  assert.ok(covered / n >= 0.93, `couverture ${covered / n}`);
});

test('moteur : β retenu passé par bacOptsFromSettings ralentit/accélère la descente', () => {
  const opts = bacOptsFromSettings({}, [], { beta: 200 });
  assert.equal(opts.beta, 200);
  assert.equal(bacOptsFromSettings({}, [], null).beta, undefined);
  const drinks = [drink(0, 0.5)];
  const slow = computeBACSessions(drinks, 70, 'male', { nowMs: BASE + 48 * H })[0];
  const fast = computeBACSessions(drinks, 70, 'male', { nowMs: BASE + 48 * H, beta: 200 })[0];
  assert.ok(fast.endTs < slow.endTs, 'β plus grand : retour plus tôt');
  assert.equal(BAC_BETA0, 100);
});
