// DESIGN.md ↔ code : le document de DA ne peut pas diverger des tokens.
//
// DESIGN.md recopie les VALEURS de la DA (THEMES, MOTION, polices,
// CAT_DEFAULT) pour les agents de design ; la source de vérité reste
// proto/shared.jsx. Ce test transforme la règle « toute évolution d'un token
// est reportée dans DESIGN.md dans le même commit » en verrou : changer un
// token sans mettre le document à jour (ou l'inverse) casse le build.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ROOT, installStubs, loadDist } = require('./helpers/stub-globals');

installStubs();
loadDist('shared');
const { THEMES, MOTION, fontSans, fontSerif, fontNum } = global;

const design = fs.readFileSync(path.join(ROOT, 'DESIGN.md'), 'utf8');
const sharedSrc = fs.readFileSync(path.join(ROOT, 'proto/shared.jsx'), 'utf8');

// Lignes de tableau Markdown → tableau de cellules (sans les `|` de bord).
const tableRows = design.split('\n')
  .filter((l) => /^\|.*\|\s*$/.test(l) && !/^\|\s*-/.test(l))
  .map((l) => l.trim().slice(1, -1).split('|').map((c) => c.trim()));

const unquote = (cell) => {
  const m = /^`([^`]+)`$/.exec(cell);
  return m ? m[1] : null;
};
const isFullColour = (v) => /^(oklch|rgba?)\(.*\)$|^#[0-9a-f]{3,8}$/i.test(v);

// Clés de THEMES qui ne sont pas des couleurs à documenter.
const NON_COLOUR_KEYS = new Set(['isDark']);

test('DESIGN.md : chaque token de THEMES est documenté', () => {
  const keys = new Set([...Object.keys(THEMES.dark), ...Object.keys(THEMES.light)]);
  const missing = [...keys].filter((k) => !NON_COLOUR_KEYS.has(k))
    .filter((k) => !new RegExp('`' + k + '`').test(design));
  assert.deepEqual(missing, [],
    `token(s) absent(s) de DESIGN.md § 2 : ${missing.join(', ')} — documenter le rôle du token`);
});

test('DESIGN.md : les valeurs complètes des tables de tokens = THEMES', () => {
  let checked = 0;
  for (const cells of tableRows) {
    if (cells.length < 3) continue;
    const token = unquote(cells[0]);
    if (!token || !(token in THEMES.dark)) continue;
    const dark = unquote(cells[1]);
    const light = unquote(cells[2]);
    // Seules les cellules écrites en valeur COMPLÈTE sont comparées ; les
    // abréviations (« 30% 0.04 65 / 38% … ») restent descriptives.
    if (dark && isFullColour(dark)) {
      assert.equal(dark, THEMES.dark[token], `DESIGN.md : ${token} (dark) ≠ THEMES.dark`);
      checked++;
    }
    if (light && isFullColour(light)) {
      assert.equal(light, THEMES.light[token], `DESIGN.md : ${token} (light) ≠ THEMES.light`);
      checked++;
    }
  }
  assert.ok(checked >= 20, `trop peu de valeurs comparées (${checked}) — tables de DESIGN.md illisibles ?`);
});

test('DESIGN.md : table Motion = MOTION', () => {
  const row = (k) => tableRows.find((c) => unquote(c[0]) === k);
  for (const k of ['fast', 'base', 'page', 'sheet', 'stagger', 'pulse']) {
    const r = row(k);
    assert.ok(r, `DESIGN.md § 7 : ligne \`${k}\` manquante`);
    assert.equal(r[1], `${MOTION[k]} ms`, `DESIGN.md § 7 : ${k}`);
  }
  for (const k of ['ease', 'easeOut', 'easeIn']) {
    const r = row(k);
    assert.ok(r, `DESIGN.md § 7 : ligne \`${k}\` manquante`);
    assert.equal(unquote(r[1]), MOTION[k], `DESIGN.md § 7 : ${k}`);
  }
  const press = row('press');
  assert.ok(press, 'DESIGN.md § 7 : ligne `press` manquante');
  assert.equal(press[1],
    `scale ${MOTION.press}, in ${MOTION.pressIn} ms / out ${MOTION.pressOut} ms`);
});

test('DESIGN.md : piles de polices = fontSans / fontSerif / fontNum', () => {
  const stacks = { fontSans, fontSerif, fontNum };
  for (const [k, v] of Object.entries(stacks)) {
    const r = tableRows.find((c) => unquote(c[0]) === k);
    assert.ok(r, `DESIGN.md § 3 : ligne \`${k}\` manquante`);
    assert.ok(r[1].includes('`' + v + '`'), `DESIGN.md § 3 : pile ${k} ≠ ${v}`);
  }
});

test('DESIGN.md : palette de catégories = CAT_DEFAULT', () => {
  // CAT_DEFAULT n'est pas exposé sur window : lecture du littéral source.
  const block = /const CAT_DEFAULT = \{([\s\S]*?)\n\};/.exec(sharedSrc);
  assert.ok(block, 'CAT_DEFAULT introuvable dans shared.jsx');
  const entries = [...block[1].matchAll(/'([^']+)':\s*\{\s*hue:\s*(\d+),\s*c:\s*([\d.]+)/g)];
  assert.ok(entries.length >= 5);
  for (const [, name, hue, c] of entries) {
    const r = tableRows.find((cells) => cells[0] === name);
    assert.ok(r, `DESIGN.md § 2.3 : catégorie ${name} manquante`);
    assert.match(r[1], new RegExp('^' + hue + '\\b'), `DESIGN.md § 2.3 : teinte de ${name}`);
    assert.equal(Number(r[2]), Number(c), `DESIGN.md § 2.3 : chroma de ${name}`);
  }
});

test('DESIGN.md § 11 : la table du Wrapped = WRAPPED_STYLE', () => {
  loadDist('data', 'stats-charts', 'bac-engine', 'stats-map', 'companions', 'stats', 'wrapped');
  const S = global.WRAPPED_STYLE;
  const flat = {};
  for (const group of ['color', 'size', 'story', 'export']) {
    for (const [k, v] of Object.entries(S[group])) flat[`${group}.${k}`] = String(v);
  }
  const rows = new Map(tableRows.filter((c) => c.length >= 3).map((c) => [unquote(c[0]), unquote(c[1])]));
  const documented = ['color', 'size', 'story.ms', 'story.holdMs', 'export.width', 'export.scale'];
  for (const [key, val] of Object.entries(flat)) {
    if (!documented.some((p) => key === p || key.startsWith(`${p}.`))) continue;
    assert.equal(rows.get(key), val, `DESIGN.md § 11 : ${key} doit valoir ${val}`);
  }
  for (const v of Object.values(S.color)) assert.ok(v in THEMES.dark, `WRAPPED_STYLE.color → token inconnu ${v}`);
});
