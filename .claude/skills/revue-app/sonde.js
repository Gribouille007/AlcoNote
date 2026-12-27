// Sonde de /revue-app : ouvre la vraie app dans Chromium et actionne une fois
// chaque contrôle atteignable, puis liste ce qui est anormal à l'écran.
// Un constat de la sonde est une PISTE à reproduire, pas encore un bug.
// Usage : npm run build && node .claude/skills/revue-app/sonde.js [secondes = 45] [départ, ex. Historique]
'use strict';
const { startServer, openApp, seed, chromium } = require('../../../tools/e2e/helpers');

const SEUL = process.argv[3];
const BUDGET_MS = (Number(process.argv[2]) || 45) * 1000;
const day = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const drink = (o) => ({ name: 'Pils fictive', category: 'Bière', quantity: 25, unit: 'cL', alcoholContent: 5, date: day(-1), time: '20:00', ...o });

// Valeurs limites que l'app accepte : minuit, changements d'heure, 29 février,
// degré nul, prix nul, nom très long, texte ressemblant à du HTML.
const LIMITES = {
  categories: ['Bière', 'Vin', 'Une catégorie au nom vraiment très long pour un petit écran'],
  drinks: [
    drink({ time: '23:59' }), drink({ date: day(0), time: '00:00' }), drink({ date: day(0), time: '00:00', name: 'Même minute' }),
    drink({ date: '2026-03-29', time: '02:30' }), drink({ date: '2026-10-25', time: '02:30' }), drink({ date: '2024-02-29' }),
    drink({ name: 'Sans alcool', alcoholContent: 0, price: 0 }), drink({ name: 'Note et prix en mL', quantity: 330, unit: 'mL', price: 3.5 }),
    drink({ name: 'Une boisson au nom interminable '.repeat(4).trim(), category: 'Vin', price: 1234.5 }),
    drink({ name: 'Été & <b>gras</b> 🍺', unit: 'mL', quantity: 1, alcoholContent: 96 }), drink({ name: 'Fût', unit: 'L', quantity: 5 }),
    drink({ category: 'Une catégorie au nom vraiment très long pour un petit écran', price: 3 }),
  ],
};
const PROFILS = [
  { nom: 'vide · 320 · sombre · fr', width: 320, theme: 'dark', data: { categories: [], drinks: [] } },
  { nom: 'limites · 320 · clair · fr · mouvement réduit', width: 320, theme: 'light', data: LIMITES, reduced: true },
  { nom: 'limites · 430 · sombre · en · New York', width: 430, theme: 'dark', data: LIMITES, locale: 'en-US', tz: 'America/New_York' },
];

const barre = 'nav:has(> div > [role="tablist"])'; // les catégories ont aussi leur <nav>
const onglet = `${barre} [role="tab"]`;
const DEPARTS = [
  { nom: 'Catégories', css: onglet, n: 0 }, { nom: 'Historique', css: onglet, n: 1 },
  { nom: 'Stats', css: onglet, n: 2 }, { nom: 'Amis', css: onglet, n: 3 },
  { nom: 'Paramètres', css: 'header button', n: 0, panneau: true },
  { nom: 'Ajouter', css: `${barre} button:not([role="tab"])`, n: 0, panneau: true },
];

// S'exécute dans la page. Contrôles visibles du dialogue du dessus, sinon de
// l'écran (hors en-tête et barre du bas, qui sont des départs) ; `clic` = index à actionner avant de lire.
async function etatPage({ clic, attente, barre }) {
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const nom = (el) => (el.getAttribute('aria-label') || el.textContent || el.title || '').trim().replace(/\s+/g, ' ');
  const defile = (el) => { for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX)) return true; return false; };
  const lire = () => {
    const dialogs = [...document.querySelectorAll('[role="dialog"], [role="menu"]')].filter(visible);
    const top = dialogs[dialogs.length - 1] || null;
    const els = [...(top || document.getElementById('root')).querySelectorAll('button, [role="button"], [role="tab"], [role="radio"], [role="switch"], [role="menuitem"]')]
      .filter((el) => visible(el) && !el.disabled && (top || !el.closest(`header, ${barre}`)));
    return { top, els };
  };
  if (clic != null) { lire().els[clic]?.click(); await new Promise((r) => setTimeout(r, attente)); }
  // Une page qui glisse encore dépasse de l'écran : relire une fois posée.
  const depasse = ({ top, els }) => (!!top && top.getBoundingClientRect().right > innerWidth + 1) || els.some((el) => el.getBoundingClientRect().right > innerWidth + 1 && !defile(el));
  for (let k = 0; k < 4 && depasse(lire()); k++) await new Promise((r) => setTimeout(r, 300));
  const { top, els } = lire();
  return {
    dialog: top ? (top.getAttribute('aria-label') || top.getAttribute('aria-labelledby') || 'sans nom') : '',
    noms: els.map(nom),
    sansNom: els.filter((el) => !nom(el)).map((el) => el.outerHTML.slice(0, 120)),
    suspects: document.body.innerText.split('\n').filter((l) => /\b(undefined|NaN|Infinity|Invalid Date|null)\b|\[object |\{\w+\}/i.test(l)).map((l) => l.slice(0, 120)),
    deborde: document.documentElement.scrollWidth > innerWidth || (!!top && top.getBoundingClientRect().right > innerWidth + 1),
    horsEcran: els.filter((el) => el.getBoundingClientRect().right > innerWidth + 1 && !defile(el)).map(nom),
    vide: document.getElementById('root').children.length === 0,
  };
}

async function sonder(browser, url, profil, depart) {
  const { context, page } = await openApp(browser, url, profil);
  page.setDefaultTimeout(10000);
  const constats = new Map(); // piste → premier chemin
  let chemin = [];
  const noter = (m) => { if (!constats.has(m)) constats.set(m, [chemin[0], ...(chemin.length > 7 ? ['…'] : []), ...chemin.slice(1).slice(-6)].join(' › ')); };
  page.on('crash', () => noter('onglet du navigateur planté'));
  page.on('pageerror', (e) => noter(`exception : ${e.message}`));
  // Bruit voulu par le harnais : réseau coupé, service worker bloqué.
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/Failed to load resource|ERR_FAILED|Service Worker|enregistrement hors ligne/.test(m.text())) noter(`console : ${m.text().slice(0, 200)}`); });
  if (profil.reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
  if (profil.tz) await (await context.newCDPSession(page)).send('Emulation.setTimezoneOverride', { timezoneId: profil.tz });
  await seed(page, profil.data);
  await page.evaluate(() => localStorage.setItem('alconote.geoConsent', 'denied'));

  const lire = async (clic) => {
    let minuteur;
    const fige = new Promise((_, rej) => { minuteur = setTimeout(() => rej(new Error('figée')), 8000); });
    try { return await Promise.race([page.evaluate(etatPage, { clic, attente: 300, barre }), fige]); } finally { clearTimeout(minuteur); }
  };
  const vus = new Set(), essais = new Map();
  let actions = 0, etat = null, epuise = false;
  const repartir = async () => {
    await page.reload();
    await page.waitForFunction(() => window.addDrink && document.querySelector('nav [role="tablist"]'));
    await page.locator(depart.css).nth(depart.n).click();
    if (depart.panneau) await page.locator('[role="dialog"], [role="menu"]').first().waitFor();
    await page.waitForTimeout(400);
    chemin = [depart.nom];
    return lire();
  };
  // Écran = premier mot de son titre (« Session Dimanche 29 mars » → « Session »),
  // deux en anglais pour « New event » / « New drink ».
  const ecran = (e) => (e.dialog.match(/^New \S+|^\S+/) || [''])[0];
  // Un essai par nom exact, deux par nom qui ne diffère que par ses chiffres.
  // Dernier contrôle d'abord : le contenu est épuisé avant les filtres du haut.
  // Une confirmation est toujours annulée : les données doivent durer.
  const inedits = (e) => e.dialog === 'alco-confirm-title' || (depart.panneau && !e.dialog) ? []
    : e.noms.map((nom, i) => { const cle = `${ecran(e)}|${nom}`; return { nom, i, cle, modele: cle.replace(/\d+/g, '#') }; })
      .filter((c) => c.nom && !vus.has(c.cle) && (essais.get(c.modele) || 0) < 2);
  // « Enregistrer » ferme un écran avant qu'il soit épuisé : on retient les
  // contrôles qui l'ouvrent pour y revenir tant qu'il reste de l'inédit.
  const ouvreurs = new Map([['', []]]), aReprendre = new Set();
  const cliquer = async (c) => {
    const avant = ecran(etat);
    chemin.push(c.nom.slice(0, 50));
    etat = await lire(c.i);
    if (ecran(etat) !== avant && !ouvreurs.has(ecran(etat))) ouvreurs.set(ecran(etat), [...(ouvreurs.get(avant) || []), c.nom]);
  };
  const fin = Date.now() + BUDGET_MS;
  while (Date.now() < fin) {
    try {
      etat = etat || await repartir();
      if (depart.panneau && chemin.length === 1) ouvreurs.set(ecran(etat), []);
      if (etat.vide) noter('écran vide (racine React démontée)');
      if (etat.deborde) noter('débordement horizontal');
      etat.horsEcran.forEach((n) => noter(`contrôle coupé par le bord droit : ${n}`));
      etat.suspects.forEach((l) => noter(`texte suspect : ${l}`));
      etat.sansNom.forEach((h) => noter(`contrôle sans nom accessible : ${h}`));
      const restants = inedits(etat), choix = restants.pop();
      if (restants.length) aReprendre.add(ecran(etat)); else aReprendre.delete(ecran(etat));
      if (choix) {
        if (etat.dialog) for (const champ of await page.locator('[role="dialog"] input:not([type]):visible, [role="dialog"] input[type="text"]:visible').all()) await champ.inputValue({ timeout: 500 }).then((v) => v || champ.fill('7', { timeout: 500 })).catch(() => {});
        vus.add(choix.cle); essais.set(choix.modele, (essais.get(choix.modele) || 0) + 1); actions++;
        await cliquer(choix);
      } else if (etat.dialog && !depart.panneau && chemin[chemin.length - 1] !== 'Échap') {
        await page.keyboard.press('Escape'); chemin.push('Échap');
        await page.waitForTimeout(300); etat = await lire();
      } else if (aReprendre.size) {
        const cible = [...aReprendre].pop(); aReprendre.delete(cible);
        etat = await repartir();
        for (const nom of ouvreurs.get(cible) || []) { const i = etat.noms.indexOf(nom); if (i < 0) break; await cliquer({ nom, i }); }
      } else if (chemin.length === 1) { epuise = true; break; } else etat = null;
    } catch (e) {
      noter(`page bloquée ou perdue : ${e.message.split('\n')[0]}`);
      if (!etat) break; // même un nouveau départ échoue : garder ce qui est trouvé
      etat = null;
    }
  }
  await context.close();
  return { titre: `${profil.nom} · ${depart.nom}`, actions, epuise, constats };
}

(async () => {
  const server = await startServer();
  const browser = await chromium.launch();
  try {
    const jobs = PROFILS.flatMap((p) => DEPARTS.filter((d) => !SEUL || d.nom === SEUL).map((d) => [p, d]));
    if (!jobs.length) throw new Error(`départ inconnu : ${SEUL} (${DEPARTS.map((d) => d.nom).join(', ')})`);
    const res = await Promise.all(jobs.map(([p, d]) => sonder(browser, server.url, p, d)));
    const pistes = new Map(); // la même piste vue dans plusieurs profils = une ligne
    for (const r of res) for (const [m, chemin] of r.constats) pistes.set(m, [...(pistes.get(m) || []), `${r.titre.split(' · ').slice(0, 3).join(' · ')} : ${chemin}`]);
    console.log('Couverture (actions ; « épuisé » = plus aucun contrôle inédit) :');
    for (const r of res) console.log(`  ${String(r.actions).padStart(4)}  ${r.epuise ? 'épuisé ' : 'partiel'}  ${r.titre}`);
    console.log(`\n${pistes.size} piste(s)`);
    for (const [m, ou] of pistes) console.log(`- ${m}\n    ${ou[0]}${ou.length > 1 ? `\n    (+ ${ou.length - 1} autre(s) parcours)` : ''}`);
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
