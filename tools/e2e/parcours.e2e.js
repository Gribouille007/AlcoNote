// Parcours dans un vrai navigateur (Chromium via Playwright), en complément
// des tests Node/jsdom. Six parcours × largeurs 320 / 430 px × thèmes
// sombre / clair, chacun dans un contexte isolé (stockage vierge).
// Lancer : npm run test:e2e   (cf. docs/tests-manuels.md § Navigateur réel)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { startServer, MATRIX, openApp, seed, assertNoHorizontalOverflow, chromium } = require('./helpers');

let server, browser;
test.before(async () => { server = await startServer(); browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); server?.close(); });

const pad2 = (n) => String(n).padStart(2, '0');
const isoToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const sample = (o = {}) => ({ name: 'Pils fictive', category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, date: isoToday(), time: '20:00', ...o });

for (const { width, theme } of MATRIX) {
  const tag = `${width}px ${theme}`;

  test(`premier lancement + zoom verrouillé (${tag})`, async () => {
    const { context, page, errors } = await openApp(browser, server.url, { width, theme });
    try {
      await page.getByText('Nouvelle catégorie').first().waitFor();
      assert.equal(await page.evaluate(() => T._name), theme, 'thème appliqué');
      assert.equal(await page.evaluate(() => window.dbManager.getAllCategories().then(c => c.length)), 0, 'aucune catégorie créée d’office');
      // Zoom : meta viewport, touch-action et Ctrl+molette bloqués.
      const zoom = await page.evaluate(() => {
        const meta = document.querySelector('meta[name="viewport"]').content;
        const ev = new WheelEvent('wheel', { ctrlKey: true, deltaY: -100, bubbles: true, cancelable: true });
        document.body.dispatchEvent(ev);
        const key = new KeyboardEvent('keydown', { key: '+', ctrlKey: true, bubbles: true, cancelable: true });
        document.dispatchEvent(key);
        return { meta, touch: getComputedStyle(document.documentElement).touchAction, wheel: ev.defaultPrevented, key: key.defaultPrevented };
      });
      assert.match(zoom.meta, /maximum-scale=1/);
      assert.match(zoom.meta, /user-scalable=no/);
      assert.match(zoom.touch, /pan-x pan-y/);
      assert.ok(zoom.wheel, 'Ctrl+molette empêché');
      assert.ok(zoom.key, 'Ctrl + « + » empêché');
      await assertNoHorizontalOverflow(page, assert);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });

  test(`ajout puis édition d’une boisson (${tag})`, async () => {
    const { context, page, errors } = await openApp(browser, server.url, { width, theme });
    try {
      await seed(page, { categories: ['Bière', 'Vin'] });
      await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Ajouter une boisson' }).click();
      await page.getByLabel('Boisson', { exact: true }).fill('Blonde fictive');
      await page.getByLabel('Quantité', { exact: true }).fill('33');
      await page.getByLabel('Degré d\'alcool', { exact: true }).fill('6,5');
      await assertNoHorizontalOverflow(page, assert);
      await page.getByRole('button', { name: 'Je commence', exact: true }).click();
      // Premier ajout : la demande de géolocalisation (une seule fois) — refusée.
      await page.getByRole('button', { name: 'Non merci' }).click();
      await page.waitForFunction(() => window.dbManager.getAllDrinks().then(d => d.length === 1));
      const added = await page.evaluate(() => window.dbManager.getAllDrinks().then(d => d[0]));
      assert.equal(added.name, 'Blonde fictive');
      assert.equal(added.alcoholContent, 6.5, 'la virgule est acceptée');

      // Édition depuis l'Historique.
      await page.getByRole('tab', { name: 'Historique' }).click();
      await page.getByRole('radio', { name: 'Journal' }).click();
      await page.getByRole('button', { name: /^Modifier Blonde fictive/ }).click();
      const qty = page.getByLabel('Quantité', { exact: true });
      await qty.fill('50');
      await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
      await page.waitForFunction(() => window.dbManager.getAllDrinks().then(d => d[0].quantity === 50));
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });

  test(`Historique : recherche, calendrier, session modifiée (${tag})`, async () => {
    const { context, page, errors } = await openApp(browser, server.url, { width, theme });
    try {
      const ago = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
      const iso = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
      await seed(page, { categories: ['Bière'], drinks: Array.from({ length: 24 }, (_, i) =>
        sample({ name: `Pils ${i}`, date: iso(ago(1 + 2 * i)), time: '20:00' })) });
      await page.getByRole('tab', { name: 'Historique' }).click();
      await page.locator('[data-session-card]').first().waitFor();
      await assertNoHorizontalOverflow(page, assert);

      // Rechercher : on tape sans toucher le champ.
      await page.getByRole('button', { name: 'Rechercher', exact: true }).click();
      await page.keyboard.type('Pils 7');
      await page.waitForFunction(() => document.querySelectorAll('[data-session-card]').length === 1);

      // Calendrier : une session lointaine, pas encore montée, arrive en haut, cernée.
      await page.getByRole('button', { name: 'Calendrier', exact: true }).click();
      await assertNoHorizontalOverflow(page, assert);
      const target = ago(41), today = new Date();
      for (let m = (today.getFullYear() - target.getFullYear()) * 12 + today.getMonth() - target.getMonth(); m > 0; m--) {
        await page.getByRole('button', { name: 'Mois précédent' }).click();
      }
      const cal = page.getByRole('group', { name: 'Calendrier' });
      await cal.locator('button:not([disabled])').filter({ hasText: new RegExp(`^${target.getDate()}$`) }).click();
      await cal.waitFor({ state: 'detached' });
      await page.waitForTimeout(100);   // hauteurs réelles des cartes voisines, puis recalage
      const top = await page.evaluate(() => {
        const zone = [...document.querySelectorAll('[data-tab-scroll]')].find(z => z.offsetParent);
        const ink = document.createElement('i'); ink.style.color = T.ink; document.body.append(ink);
        const c = getComputedStyle(ink).color; ink.remove();
        const card = [...document.querySelectorAll('[data-session-card]')].find(x => getComputedStyle(x).borderTopColor === c);
        return { dy: card.getBoundingClientRect().top - zone.getBoundingClientRect().top, label: card.textContent };
      });
      assert.ok(Math.abs(top.dy - 8) < 2, `carte à ${top.dy}px du haut`);
      assert.ok(top.label.includes(` ${target.getDate()} `), top.label);

      // Modifier la session : nom + une nouvelle personne.
      await page.locator('[data-session-card]').first().scrollIntoViewIfNeeded();
      await page.getByRole('button', { name: /^Modifier la session / }).first().click();
      await page.getByLabel('Nom de la session').fill('Soirée fictive');
      await page.getByRole('button', { name: 'Quelqu’un d’autre' }).click();
      await page.keyboard.type('Ami fictif');
      await assertNoHorizontalOverflow(page, assert);
      await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
      await page.getByRole('button', { name: 'Avec Ami fictif, modifier' }).waitFor();

      // Sa page : trois vues, sans débordement.
      await page.getByRole('button', { name: /^Statistiques de la session Soirée fictive/ }).click();
      const dlg = page.getByRole('dialog', { name: 'Session Soirée fictive' });
      for (const tab of ['Général', 'Alcoolémie', 'Boissons']) {
        await dlg.getByRole('tab', { name: tab }).click();
        await assertNoHorizontalOverflow(page, assert);
      }
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });

  test(`Catégories : rail, ajout par contenance, personnalisation, « + » (${tag})`, async () => {
    const { context, page, errors } = await openApp(browser, server.url, { width, theme });
    try {
      await seed(page, { categories: ['Bière', 'Vin'], drinks: [
        sample(), sample({ quantity: 50 }), sample({ quantity: 33 }),
        sample({ name: 'Brune fictive', quantity: 33, alcoholContent: 8 }), sample({ name: 'Brune fictive', quantity: 33, alcoholContent: 10 }),
        ...Array.from({ length: 14 }, (_, i) => sample({ name: `Boisson fictive au nom très long numéro ${i}` })),
        sample({ name: 'Rouge fictif', category: 'Vin', quantity: 12, alcoholContent: 13 }),
      ] });
      await page.getByText('Les plus bues').waitFor();
      await assertNoHorizontalOverflow(page, assert);
      // Rien ne flotte : en bas de liste, la dernière ligne est au-dessus de la barre.
      const gap = await page.evaluate(() => {
        const zone = document.querySelector('[data-tab-scroll]'); zone.scrollTop = zone.scrollHeight;
        const btn = document.querySelector('[aria-haspopup="menu"]');
        const nav = btn.closest('nav').getBoundingClientRect(), plus = btn.getBoundingClientRect();
        return { row: nav.top - [...document.querySelectorAll('[role="listitem"]')].pop().getBoundingClientRect().bottom, plus: plus.top - nav.top };
      });
      assert.ok(gap.row > 0 && gap.plus > 0, `liste et « + » hors de portée l’un de l’autre (${JSON.stringify(gap)})`);

      await page.getByRole('button', { name: /^Ouvrir la catégorie Bière/ }).click();
      await page.getByRole('button', { name: /^Ajouter Pils fictive \(50 cL/ }).click();
      await page.getByRole('button', { name: 'Non merci' }).click();
      await page.waitForFunction(() => window.dbManager.getAllDrinks().then(d => d.filter(x => x.quantity === 50).length === 2));
      assert.equal(await page.getByRole('button', { name: /^Ajouter Brune fictive \(33 cL, 10°/ }).textContent(), '33 cL · 10°');
      await assertNoHorizontalOverflow(page, assert);

      await page.getByRole('button', { name: 'Modifier la catégorie Bière' }).click();
      await page.getByRole('radio', { name: 'Bleu', exact: true }).click();
      await assertNoHorizontalOverflow(page, assert);
      await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
      await page.waitForFunction(() => window.catColor('Bière').includes(' 240'));
      await page.getByRole('dialog').waitFor({ state: 'detached' });

      // Le panneau du « + » : Retour système le referme, un onglet aussi.
      const menu = page.getByRole('menu');
      await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Ajouter une boisson dans Bière' }).waitFor();
      await assertNoHorizontalOverflow(page, assert);
      await page.goBack();
      await menu.waitFor({ state: 'detached' });
      await page.getByRole('heading', { name: 'Bière' }).waitFor();
      await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
      await page.getByRole('tab', { name: 'Historique' }).click();
      await menu.waitFor({ state: 'detached' });
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });

  test(`Statistiques et Wrapped (${tag})`, async () => {
    const { context, page, errors } = await openApp(browser, server.url, { width, theme, tab: 'stats' });
    try {
      await seed(page, { drinks: [sample({ price: 3.2 }), sample({ name: 'Rouge fictif', category: 'Vin', quantity: 12, alcoholContent: 13, time: '21:00' })] });
      await page.getByText('Statistiques générales').waitFor();
      await assertNoHorizontalOverflow(page, assert);
      for (const p of ['Jour', 'Mois', 'Année', 'Tout']) {
        await page.getByRole('tab', { name: p, exact: true }).click();
        await page.getByText('Statistiques générales').waitFor();
      }
      for (const [view, section] of [['Alcoolémie', 'sessions'], ['Boissons', 'category'], ['Tendances', 'temporal'], ['Général', 'general']]) {
        await page.getByRole('tab', { name: view, exact: true }).click();
        await page.locator(`[data-stats-section="${section}"]`).waitFor();
        await assertNoHorizontalOverflow(page, assert);
      }
      await page.getByRole('tab', { name: 'Mois', exact: true }).click();
      await page.getByRole('button', { name: /Ouvrir le Wrapped/ }).click();
      // Barre de progression : celle d'une carte quittée en arrière repart de zéro.
      await page.getByRole('button', { name: 'Carte suivante' }).click();
      await page.waitForTimeout(800);
      await page.getByRole('button', { name: 'Carte précédente' }).click();
      const fills = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] [aria-hidden="true"] > div > div')].map((e) => e.style.transform));
      assert.equal(fills[1], 'scaleX(0)', `barre de la carte 2 vidée au retour (${fills})`);
      await page.getByRole('button', { name: 'Mettre en pause' }).click();
      await page.getByRole('button', { name: 'Carte suivante' }).click();
      await page.getByText('Boisson favorite').waitFor();
      await assertNoHorizontalOverflow(page, assert);
      await page.keyboard.press('Escape');
      await page.getByRole('dialog', { name: /^Wrapped/ }).waitFor({ state: 'detached' });
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });

  test(`export puis import (${tag})`, async () => {
    const { context, page, errors } = await openApp(browser, server.url, { width, theme });
    let file;
    try {
      await seed(page, { drinks: [sample(), sample({ name: 'Été fictif à Liège', time: '22:00' })] });
      await page.getByRole('button', { name: 'Ouvrir les paramètres' }).click();
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Exporter', exact: true }).click(),
      ]);
      file = require('path').join(require('os').tmpdir(), `alconote-e2e-${width}-${theme}.json`);
      await download.saveAs(file);
      const json = JSON.parse(fs.readFileSync(file, 'utf8'));
      assert.equal(json.drinks.length, 2);
      assert.ok(json.drinks.some(d => d.name === 'Été fictif à Liège'), 'accents conservés');
    } finally { await context.close(); }

    // Import dans un contexte vierge (autre « appareil »).
    const fresh = await openApp(browser, server.url, { width, theme });
    try {
      await fresh.page.getByRole('button', { name: 'Ouvrir les paramètres' }).click();
      const [chooser] = await Promise.all([
        fresh.page.waitForEvent('filechooser'),
        fresh.page.getByRole('button', { name: 'Importer', exact: true }).click(),
      ]);
      await chooser.setFiles(file);
      await fresh.page.locator('[aria-labelledby="alco-confirm-title"]').getByRole('button', { name: 'Importer', exact: true }).click();
      await fresh.page.waitForFunction(() => window.dbManager.getAllDrinks().then(d => d.length === 2));
      assert.deepEqual([...errors, ...fresh.errors], []);
    } finally { await fresh.context.close(); }
  });
}

test('Wrapped : PNG individuels, récap final, partage natif et ZIP', async () => {
  const { context, page, errors } = await openApp(browser, server.url, { width: 320, theme: 'dark', tab: 'stats' });
  try {
    await page.evaluate(() => {
      window.sent = [];
      Object.defineProperties(navigator, {
        canShare: { configurable: true, value: ({ files }) => files.every(f => f.type === 'image/png') },
        share: { configurable: true, value: async ({ files }) => { window.sent.push(files.map(f => f.name)); } },
      });
    });
    await seed(page, { drinks: [sample({ price: 4.5 })] });
    const button = name => page.getByRole('button', { name });
    await page.getByRole('tab', { name: 'Mois', exact: true }).click();
    await button(/Ouvrir le Wrapped/).click();
    await button('Mettre en pause').click();
    for (let i = 0; i < 8 && await button('Carte suivante').count(); i++) await page.keyboard.press('ArrowRight');
    await button('Partager mes stories').click();
    await page.getByRole('img', { name: /Story Récap/ }).waitFor();
    await assertNoHorizontalOverflow(page, assert);
    assert.deepEqual(await page.evaluate(() => window.sent), []);
    await button('Partager cette story').click();
    await button(/Partager les .* stories/).click();
    const [single, all] = await page.evaluate(() => window.sent);
    assert.deepEqual(single, [all.at(-1)]);
    assert.match(single[0], /-recap.png$/);
    assert.match(all[0], /-01-intro.png$/);
    assert.ok(all.some(n => n.endsWith('-budget.png')));
    await button('Choisir les cartes').click();
    await page.getByRole('switch', { name: 'Budget', exact: true }).click();
    await button(/Partager les .* stories/).click();
    assert.equal(await page.evaluate(() => window.sent.at(-1).some(n => n.endsWith('-budget.png'))), false);
    await button('Story précédente').click();
    const image = page.getByRole('img', { name: /^Story / });
    assert.deepEqual(await image.evaluate(async el => { await el.decode(); return [el.naturalWidth, el.naturalHeight]; }), [1080, 1920]);
    const [download] = await Promise.all([page.waitForEvent('download'), button('Tout (.zip)').click()]);
    assert.match(download.suggestedFilename(), /\.zip$/);
    const bytes = fs.readFileSync(await download.path());
    assert.equal(bytes.readUInt32LE(0), 0x04034b50);
    assert.equal(bytes.readUInt16LE(bytes.length - 12), all.length - 1);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

// La feuille est en `overflow: hidden` : `assertNoHorizontalOverflow` ne voit pas
// un débordement DANS la fiche, d'où la mesure de chaque étoile.
for (const theme of ['dark', 'light']) {
  test(`fiche d’une boisson : cinq étoiles à l’écran (320px ${theme})`, async () => {
    const { context, page, errors } = await openApp(browser, server.url, { width: 320, theme });
    try {
      await seed(page, { drinks: [sample({ quantity: 330, unit: 'mL', alcoholContent: 5.2, price: 3.5 })] });
      await page.getByText('Pils fictive', { exact: true }).first().click();
      const stars = page.getByRole('dialog').getByRole('radio');
      await stars.first().waitFor();
      const m = await stars.evaluateAll((els) => {
        const row = els[0].closest('.alco-facts').getBoundingClientRect();
        return { row: [row.left, row.right], stars: els.map(e => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.width]; }) };
      });
      assert.equal(m.stars.length, 5);
      for (const [left, right, w] of m.stars) {
        assert.ok(left >= m.row[0] && right <= m.row[1] && w >= 22, `étoile hors de la rangée ou rétrécie : ${JSON.stringify(m)}`);
      }
      await page.getByRole('radio', { name: '5 étoiles' }).click();
      await page.getByRole('radio', { name: '5 étoiles', checked: true }).waitFor();

      // À partir de 360 px, la Note reste à côté des autres valeurs.
      await page.setViewportSize({ width: 360, height: 760 });
      const tops = await page.evaluate(() => [...document.querySelector('.alco-facts').children].map(c => c.getBoundingClientRect().top));
      assert.equal(new Set(tops).size, 1, `une seule ligne à 360 px (${tops})`);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });
}

// Version anglaise (cahier v4 § 7) : navigateur en anglais, 320 px, deux thèmes.
for (const theme of ['dark', 'light']) {
  test(`version anglaise : onglets, ajout, Stats (320px ${theme})`, async () => {
    const { context, page, errors } = await openApp(browser, server.url, { width: 320, theme, locale: 'en-US' });
    try {
      await seed(page, { categories: ['Beer', 'Wine'], drinks: [sample({ name: 'Pale Ale', category: 'Beer' })] });
      assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
      for (const name of ['Categories', 'History', 'Stats', 'Friends']) {
        await page.getByRole('tab', { name, exact: true }).click();
        await assertNoHorizontalOverflow(page, assert);
      }
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Add a drink' }).click();
      await page.getByLabel('Drink', { exact: true }).fill('Stout');
      await page.getByLabel('Amount', { exact: true }).fill('33');
      await page.getByLabel('ABV', { exact: true }).fill('4.2');
      await assertNoHorizontalOverflow(page, assert);
      await page.getByRole('button', { name: 'Start drinking', exact: true }).click();
      await page.getByRole('button', { name: 'No thanks' }).click();
      await page.waitForFunction(() => window.dbManager.getAllDrinks().then(d => d.some(x => x.name === 'Stout')));
      const stout = await page.evaluate(() => window.dbManager.getAllDrinks().then(d => d.find(x => x.name === 'Stout')));
      assert.equal(stout.alcoholContent, 4.2, 'le point décimal est accepté');
      await page.getByRole('button', { name: 'Open settings' }).click();
      await page.getByRole('radio', { name: 'Français' }).click();
      await page.getByRole('tab', { name: 'Historique', exact: true }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.lang), 'fr');
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });
}

// Carte des Stats : Leaflet ne tourne que dans un vrai navigateur.
test('carte : toucher un rond liste ses boissons regroupées, « Tout » ajoute les anciennes (320px light)', async () => {
  const { context, page, errors } = await openApp(browser, server.url, { width: 320, theme: 'light', tab: 'stats' });
  try {
    const bar = { latitude: 50.8466, longitude: 4.3528 };
    await seed(page, { drinks: [
      sample({ time: '00:01', quantity: 12.5, alcoholContent: 4.75, location: bar }), sample({ time: '00:02', location: bar }),
      sample({ name: 'Rouge fictif', category: 'Vin', time: '00:03', location: bar }),
      sample({ name: 'Ancienne fictive', date: '2020-01-15', location: bar }),
    ] });
    await page.getByRole('tab', { name: 'Tendances', exact: true }).click();
    const map = page.locator('[data-stats-section="map"]');
    const open = async (n) => {
      // Pendant l'animation de zoom, l'ancien rond et le nouveau coexistent.
      await page.waitForFunction((n) => {
        const c = [...document.querySelectorAll('.alco-cluster')];
        return c.length === 1 && c[0].textContent === String(n);
      }, n);
      await map.locator('.alco-cluster').click();
      const list = page.getByRole('dialog').last();
      await list.waitFor();
      return list;
    };
    await map.scrollIntoViewIfNeeded();
    let list = await open(3);
    assert.match(await list.textContent(), /Pils fictive.*Rouge fictif/);
    assert.match(await list.textContent(), /12,5 cL · 4,75%/);
    assert.doesNotMatch(await list.textContent(), /Ancienne/);
    await list.getByRole('button', { name: 'Fermer' }).click();
    await list.waitFor({ state: 'hidden' });
    await map.getByRole('radio', { name: 'Tout', exact: true }).click();
    list = await open(4);
    assert.match(await list.textContent(), /Ancienne fictive/);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

// Retour système (Android) : le champ garde le focus, rien ne le « valide ».
test('profil : un poids tapé puis Retour système est enregistré (320px)', { todo: 'donnees-I7' }, async () => {
  const { context, page } = await openApp(browser, server.url, { width: 320, theme: 'light' });
  try {
    await page.getByRole('button', { name: 'Ouvrir les paramètres' }).click();
    await page.getByLabel('Poids (kg)', { exact: true }).fill('82');
    await page.goBack();
    await page.getByLabel('Poids (kg)', { exact: true }).waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => window.dbManager.getSetting('userWeight')), 82);
  } finally { await context.close(); }
});
