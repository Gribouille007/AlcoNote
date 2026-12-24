// Langue (cahier des charges v4 § 7) : dictionnaires, t()/tn(), résolution
// de la préférence, listes de jours/mois, formatage des nombres.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { installStubs, loadDist } = require('./helpers/stub-globals');

installStubs();
loadDist('shared', 'data');
const { STRINGS, LISTS, resolveLang, t, tn, setLang, langList, langLocale, fmtDecimal, I18N } = global;

const params = (s) => [...new Set(s.match(/\{\w+\}/g) || [])].sort();

test('parité : mêmes clés et mêmes paramètres {x} en français et en anglais', () => {
  const fr = Object.keys(STRINGS.fr).sort();
  const en = Object.keys(STRINGS.en).sort();
  assert.deepEqual(en, fr, 'clés fr/en identiques');
  const bad = fr.filter((k) => params(STRINGS.fr[k]).join() !== params(STRINGS.en[k]).join());
  assert.deepEqual(bad, [], 'paramètres identiques');
  const empty = fr.filter((k) => !STRINGS.fr[k].trim() || !STRINGS.en[k].trim());
  assert.deepEqual(empty, [], 'aucun texte vide');
});

test('parité : pluriels — toute clé .one a sa .other', () => {
  for (const k of Object.keys(STRINGS.fr)) {
    if (k.endsWith('.one')) assert.ok(STRINGS.fr[k.replace(/\.one$/, '.other')], k);
  }
});

test('parité : listes de jours et mois de même longueur', () => {
  for (const name of Object.keys(LISTS.fr)) assert.equal(LISTS.en[name].length, LISTS.fr[name].length, name);
});

test('resolveLang — préférence explicite, langue du navigateur, repli', () => {
  assert.equal(resolveLang('fr', ['en-US']), 'fr');
  assert.equal(resolveLang('en', ['fr-BE']), 'en');
  assert.equal(resolveLang('auto', ['fr-BE', 'en']), 'fr');
  assert.equal(resolveLang('auto', ['de-DE', 'en-GB']), 'en', 'première langue connue');
  assert.equal(resolveLang('auto', ['de-DE']), 'en', 'langue inconnue → anglais');
  assert.equal(resolveLang('auto', []), 'fr', 'aucune information → français');
  assert.equal(resolveLang('xx', ['en-US']), 'en', 'préférence invalide = auto');
});

test('t / tn — paramètres, repli sur le français puis la clé, pluriel', () => {
  setLang('fr');
  assert.equal(I18N.lang, 'fr');
  assert.equal(t('aucunResultatPour', { q: 'IPA' }), 'Aucun résultat pour « IPA »');
  assert.equal(t('cleInexistante'), 'cleInexistante');
  assert.equal(tn('sectionMasquee', 1), '1 section masquée');
  assert.equal(tn('sectionMasquee', 0), '0 section masquée', 'français : 0 est singulier');
  assert.equal(tn('sectionMasquee', 3), '3 sections masquées');
  setLang('en');
  try {
    assert.equal(t('aucunResultatPour', { q: 'IPA' }), 'No results for “IPA”');
    assert.equal(tn('sectionMasquee', 0), '0 hidden sections', 'anglais : 0 est pluriel');
    assert.equal(tn('sectionMasquee', 1), '1 hidden section');
    STRINGS.fr.__seulementFr = 'repli';
    assert.equal(t('__seulementFr'), 'repli', 'clé absente en anglais → français');
  } finally {
    delete STRINGS.fr.__seulementFr;
    setLang('fr');
  }
});

test('tn — comptes affichés : 0, 1, 2 dans les deux langues', () => {
  setLang('fr');
  assert.equal(tn('nBoissons', 0), '0 boisson');
  assert.equal(tn('nBoissons', 1), '1 boisson');
  assert.equal(tn('nBoissons', 2), '2 boissons');
  assert.equal(tn('nGratuites', 2), '2 gratuites');
  assert.equal(t('statistiquesDeLaSession2', { title: 'Anniv', sub: tn('nConsos', 2) }), 'Statistiques de la session Anniv — 2 consos');
  setLang('en');
  try {
    assert.equal(tn('nBoissons', 0), '0 drinks', 'anglais : 0 est pluriel');
    assert.equal(tn('nBoissons', 1), '1 drink');
    assert.equal(tn('nBoissons', 2), '2 drinks');
    assert.equal(tn('pctPremiersJours', 1), '% compared with the first day of the previous period.');
    assert.equal(tn('pctPremiersJours', 3), '% compared with the first 3 days of the previous period.');
    assert.equal(t('statistiquesDeLaSession2', { title: 'Bday', sub: tn('nConsos', 1) }), 'Session statistics Bday — 1 drink');
  } finally { setLang('fr'); }
});

test('langList — suit la langue active à chaque accès', () => {
  const days = langList('daysLong');
  setLang('fr');
  assert.equal(days[1], 'Lundi');
  assert.equal(days.length, 7);
  setLang('en');
  try {
    assert.equal(days[1], 'Monday');
    assert.deepEqual(days.map((d) => d[0]), ['S', 'M', 'T', 'W', 'T', 'F', 'S']);
    assert.equal(langLocale(), 'en-GB');
    assert.equal(fmtDecimal(0.25, 2), '0.25');
  } finally { setLang('fr'); }
  assert.equal(langLocale(), 'fr-FR');
  assert.equal(fmtDecimal(0.25, 2), '0,25');
  assert.equal(fmtDecimal(NaN), '—');
});

test('alias anglais : icône et teinte de la catégorie connue, recherche croisée', () => {
  const { catDefaultKey, defaultCatHue, localCatName, categorySearchAliases, createSearcher, familySearchWords } = global;
  assert.equal(catDefaultKey(' Beer '), 'Bière');
  assert.equal(catDefaultKey('WINE'), 'Vin');
  assert.equal(catDefaultKey('Bière'), 'Bière');
  assert.equal(catDefaultKey('Craft'), 'Craft', 'catégorie libre inchangée');
  assert.equal(defaultCatHue('Spirits'), defaultCatHue('Spiritueux'));
  assert.equal(categorySearchAliases('Craft'), '');
  const match = (q, f) => createSearcher(q)([familySearchWords(f).text], familySearchWords(f).spec);
  assert.ok(match('beer', { name: 'Jupiler', category: 'Bière' }), '« beer » trouve une boisson de Bière');
  assert.ok(match('bière', { name: 'Pale Ale', category: 'Beer' }), '« bière » trouve une boisson de Beer');
  assert.equal(match('beer', { name: 'Bordeaux', category: 'Vin' }), null);
  setLang('en');
  try { assert.equal(localCatName('Bière'), 'Beer'); } finally { setLang('fr'); }
  assert.equal(localCatName('Bière'), 'Bière');
  assert.equal(localCatName('Craft'), 'Craft');
});
