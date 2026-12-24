// Banc de performance (fiche « Mesurer les performances ») — HORS PWA : les
// données synthétiques sont générées ici, en mémoire du navigateur de test,
// jamais livrées. Usage :
//   npm run build && node tools/perf/bench.js [tailles…] [--runs=3] [--cpu=4] [--profile]
// Sortie : médiane (ms) par opération et par taille, + empreinte des chiffres
// affichés (pour comparer avant/après une optimisation sur les MÊMES données).
'use strict';
const { startServer, openApp, chromium } = require('../e2e/helpers');

const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find(x => x.startsWith(`--${k}=`)); return a ? Number(a.split('=')[1]) : d; };
const SIZES = args.filter(a => /^\d+$/.test(a)).map(Number);
const RUNS = opt('runs', 3), CPU = opt('cpu', 4), PROFILE = args.includes('--profile');

// Journal synthétique déterministe : ~3 boissons par soirée, 4 soirs sur 7,
// 40 noms, 5 catégories, des prix et des lieux, en remontant depuis hier.
function makeDrinks(n) {
  const names = Array.from({ length: 40 }, (_, i) => `Boisson ${String.fromCharCode(65 + (i % 26))}${i}`);
  const cats = ['Bière', 'Vin', 'Spiritueux', 'Cocktail', 'Autre'];
  const out = [];
  let seed = 42;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const day = new Date(); day.setHours(0, 0, 0, 0); day.setDate(day.getDate() - 1);
  while (out.length < n) {
    if (rnd() < 4 / 7) {
      const k = 1 + Math.floor(rnd() * 5);
      for (let j = 0; j < k && out.length < n; j++) {
        const i = Math.floor(rnd() * names.length);
        const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
        out.push({
          uid: `perf-${out.length}`, name: names[i], category: cats[i % 5], quantity: [25, 33, 50, 12][i % 4], unit: 'cL',
          alcoholContent: 4 + (i % 9), date: iso, time: `${String(19 + j).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}`,
          price: i % 3 ? 2 + (i % 7) : null,
          location: i % 2 ? { latitude: 50.6 + (i % 10) / 100, longitude: 4.6, address: `${i} Rue Fictive, Ville ${i % 4}` } : null,
          createdAt: day.toISOString(), updatedAt: day.toISOString(),
        });
      }
    }
    day.setDate(day.getDate() - 1);
  }
  return out;
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

// Mesure page-side : de l'action jusqu'à la condition vraie + 2 frames (peinture).
async function timed(page, action, conditionSrc) {
  return page.evaluate(async ({ action, conditionSrc }) => {
    const cond = new Function(`return (${conditionSrc})`);
    const t0 = performance.now();
    new Function(action)();
    await new Promise((resolve, reject) => {
      const deadline = t0 + 120000;
      const poll = () => {
        if (cond()) return requestAnimationFrame(() => requestAnimationFrame(resolve));
        if (performance.now() > deadline) return reject(new Error('timeout'));
        setTimeout(poll, 4);
      };
      poll();
    });
    return performance.now() - t0;
  }, { action, conditionSrc });
}

const clickTab = (label) => `[...document.querySelectorAll('[role=tab], [role=radio], [aria-pressed]')].find(b => b.getAttribute('aria-label') === '${label}' || b.textContent.trim() === '${label}').click()`;

async function runOnce(browser, url, drinks, cdpProfile) {
  const { context, page } = await openApp(browser, url, { width: 390, theme: 'dark' });
  await page.evaluate(async (ds) => {
    for (const c of ['Bière', 'Vin', 'Spiritueux', 'Cocktail', 'Autre']) await window.addCategory(c);
    await window.dbManager.db.drinks.bulkAdd(ds);
    localStorage.setItem('alconote.geoConsent', 'denied');
  }, drinks);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  const r = {};
  // Démarrage : rechargement → grille des catégories peinte.
  const t0 = Date.now();
  await page.reload();
  await page.waitForFunction(() => document.querySelector('[data-tab-scroll]') && /Bière/.test(document.body.textContent));
  r.boot = await page.evaluate(() => performance.now()) ;
  r.bootWall = Date.now() - t0;
  if (cdpProfile) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.start'); }
  r.history = await timed(page, clickTab('Historique'), `document.querySelector('[data-session-card]')`);
  r.journal = await timed(page, clickTab('Journal'), `document.querySelector('[aria-label^="Modifier Boisson"]')`);
  await page.evaluate(() => document.querySelector('[aria-label="Rechercher"]').click());
  r.search = await timed(page,
    `const i = document.querySelector('input[aria-label^="Boisson, session"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'zzzz introuvable'); i.dispatchEvent(new Event('input', { bubbles: true }));`,
    `!document.querySelector('[aria-label^="Modifier Boisson"]')`);
  await page.evaluate(() => { const i = document.querySelector('input[aria-label^="Boisson, session"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction(() => document.querySelector('[aria-label^="Modifier Boisson"]'));
  r.sessions = await timed(page, clickTab('Sessions'), `document.querySelector('[aria-label^="Statistiques de la session"]')`);
  r.statsOpen = await timed(page, clickTab('Stats'), `document.querySelector('[data-stats-section="general"]')`);
  r.period = await timed(page, clickTab('Année'), `[...document.querySelectorAll('[role=tab]')].some(b => b.textContent.trim() === 'Année' && b.getAttribute('aria-selected') === 'true') && document.querySelector('[data-stats-section="general"]')`);
  r.periodAll = await timed(page, clickTab('Tout'), `[...document.querySelectorAll('[role=tab]')].some(b => b.textContent.trim() === 'Tout' && b.getAttribute('aria-selected') === 'true') && document.querySelector('[data-stats-section="general"]')`);
  // Empreinte des chiffres affichés (comparaison avant/après).
  r.fingerprint = await page.evaluate(() => [...document.querySelectorAll('[data-stats-section="general"] div')].map(d => d.textContent).filter(t => /^\d/.test(t)).slice(0, 12).join('|'));
  let profile = null;
  if (cdpProfile) profile = (await cdp.send('Profiler.stop')).profile;
  await context.close();
  return { r, profile };
}

function topSelf(profile, n = 12) {
  const byId = new Map(profile.nodes.map(x => [x.id, x]));
  const self = new Map();
  const dt = profile.timeDeltas; const samples = profile.samples;
  for (let i = 0; i < samples.length; i++) {
    const node = byId.get(samples[i]); const f = node.callFrame;
    const key = `${f.functionName || '(anonyme)'} ${(f.url || '').split('/').pop()}:${f.lineNumber + 1}`;
    self.set(key, (self.get(key) || 0) + (dt[i] || 0) / 1000);
  }
  return [...self.entries()].filter(([k]) => !/^\((idle|program|garbage collector)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, n);
}

(async () => {
  const server = await startServer();
  const browser = await chromium.launch();
  const sizes = SIZES.length ? SIZES : [1000, 10000, 50000];
  console.log(`CPU ×${CPU}, ${RUNS} passes, médiane en ms (Chromium ${browser.version()})`);
  for (const n of sizes) {
    const drinks = makeDrinks(n);
    const all = [];
    let fp = null, profile = null;
    for (let k = 0; k < RUNS; k++) {
      const { r, profile: p } = await runOnce(browser, server.url, drinks, PROFILE && k === RUNS - 1);
      all.push(r); fp = r.fingerprint; if (p) profile = p;
    }
    const keys = Object.keys(all[0]).filter(x => x !== 'fingerprint');
    console.log(`\n## ${n} entrées`);
    for (const key of keys) console.log(`${key.padEnd(10)} ${String(Math.round(median(all.map(r => r[key])))).padStart(7)}   (${all.map(r => Math.round(r[key])).join(', ')})`);
    console.log(`chiffres  ${fp}`);
    if (profile) { console.log('Top temps propre (ms, pendant Historique → Tout) :'); for (const [k, v] of topSelf(profile)) console.log(`  ${v.toFixed(0).padStart(6)}  ${k}`); }
  }
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
