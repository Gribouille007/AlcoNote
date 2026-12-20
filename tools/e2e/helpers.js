// Harnais Playwright : serveur statique local + contexte isolé par parcours.
// Aucune donnée réelle, aucun réseau tiers requis (le partage reste sur le
// transport mock, les CDN optionnels peuvent échouer sans casser l'app).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.css': 'text/css', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};

function startServer() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = path.normalize(path.join(ROOT, url === '/' ? 'index.html' : url));
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(buf);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({
    url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close(),
  })));
}

// Matrice imposée par la fiche : 320 et 430 px, thèmes sombre et clair.
const MATRIX = [];
for (const width of [320, 430]) for (const theme of ['dark', 'light']) MATRIX.push({ width, theme });

async function openApp(browser, baseUrl, { width, theme, tab = 'categories', share = 'mock' } = {}) {
  const context = await browser.newContext({
    viewport: { width, height: 760 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true,
    serviceWorkers: 'block', acceptDownloads: true, locale: 'fr-FR',
  });
  await context.addInitScript(({ theme, tab }) => {
    localStorage.setItem('alconote.theme', theme);
    localStorage.setItem('alconote.tab', tab);
  }, { theme, tab });
  // Réseau : seul le serveur local (et les polices) répond. Le partage passe
  // sur le transport simulé — jamais la production pendant les tests.
  await context.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === '127.0.0.1') {
      if (u.pathname === '/js/share-config.js') {
        return route.fulfill({ contentType: 'text/javascript',
          body: `window.SHARE_CONFIG = { TRANSPORT: '${share}', SUPABASE_URL: '', SUPABASE_ANON_KEY: '', PULL_INTERVAL_MS: 600000 };` });
      }
      return route.continue();
    }
    if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) return route.continue();
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(baseUrl);
  await page.waitForFunction(() => window.addDrink && document.getElementById('root').children.length > 0);
  return { context, page, errors };
}

// Données fictives, écrites par l'API de l'app (comme un utilisateur).
async function seed(page, { categories = ['Bière', 'Vin'], drinks = [] } = {}) {
  await page.evaluate(async ({ categories, drinks }) => {
    for (const c of categories) await window.addCategory(c);
    for (const d of drinks) await window.addDrink(d);
  }, { categories, drinks });
}

// Aucun débordement horizontal (petit écran).
async function assertNoHorizontalOverflow(page, assert) {
  const { sw, w } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }));
  assert.ok(sw <= w, `débordement horizontal : ${sw} > ${w}`);
}

module.exports = { startServer, MATRIX, openApp, seed, assertNoHorizontalOverflow, chromium, ROOT };
