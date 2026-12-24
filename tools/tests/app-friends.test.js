// Partage entre amis (transport mock Léa/Tom) : activation, groupe, liste,
// régression « pull partiel ne vide pas les membres », stats d'un ami
// (carte masquée, sections BAC conditionnées), Paramètres › Partage.
// Migration de la phase B de l'ancien tools/smoke-test.js.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/boot-app');

let ctx;
test.before(async () => {
  ctx = await bootApp();
  await ctx.waitFor(() => ctx.text().includes('Bière'), { label: 'seed' });
});
test.after(() => ctx && ctx.cleanup());

const engine = () => ctx.window.shareEngine;

test('onglet Amis : CTA d’activation quand le partage est off', async () => {
  await ctx.clickAria(/Amis/, 300);
  assert.match(ctx.text(), /Active le partage|Partage entre amis/);
});

test('création de groupe (mock) : Léa et Tom listés, pied de page', async () => {
  await ctx.act(async () => {
    await engine().setDisplayName('Moi');
    await engine().setEnabled(true);
    await engine().createGroup();
    await ctx.sleep(450);
  });
  const t = ctx.text();
  assert.ok(t.includes('Léa'), 'Léa visible');
  assert.ok(t.includes('Tom'), 'Tom visible');
  assert.ok(t.includes('Quitter le groupe'), 'action de sortie présente');
  const members = engine().state.members.filter((m) => m.userId !== engine().state.userId);
  assert.equal(members.length, 2, '2 membres hors moi');
  // Léa partage son BAC, Tom non — la liste l'affiche.
  assert.ok(t.includes('Alcoolémie en direct'));
  assert.ok(t.includes('BAC non partagé'));
});

test('RÉGRESSION : un pull partiellement en échec CONSERVE les membres', async () => {
  const tr = ctx.window.getTransport();
  const realPull = tr.pullSince.bind(tr);
  tr.pullSince = async (cursor) => {
    const r = await realPull(cursor);
    return { ...r, drinks: [], error: { code: '42501', message: 'permission denied for table shared_drinks' } };
  };
  await ctx.act(async () => { await engine().refreshNow(); await ctx.sleep(250); });
  const still = engine().state.members.filter((m) => m.userId !== engine().state.userId);
  assert.equal(still.length, 2, 'membres conservés malgré l’erreur');
  assert.match(engine().state.errorDetail || '', /droits manquants|permission/i, 'erreur diagnostique exposée');

  tr.pullSince = realPull;
  await ctx.act(async () => { await engine().refreshNow(); await ctx.sleep(250); });
  assert.ok(!engine().state.errorDetail, 'erreur effacée après réparation');
});

test('stats de Léa : mêmes sections, carte masquée, BAC visible (opt-in)', async () => {
  await ctx.clickAria(/Voir les statistiques de Léa/, 450);
  // Les boissons partagées arrivent en async (useSharedDrinks) — on attend
  // que les stats dérivées du BAC apparaissent.
  await ctx.waitFor(() => ctx.text().includes('Temps bourré'), { label: 'stats BAC de Léa' });
  const t = ctx.text();
  assert.ok(t.includes('Statistiques partagées'), 'en-tête de la vue ami');
  assert.ok(t.includes('Statistiques générales'), 'StatsTab réutilisé');
  assert.ok(!t.includes('Carte des consommations'), 'carte MASQUÉE (pas de GPS partagé)');
  // La vue ami SUIT l'ordre personnel des sections mais ne l'édite pas.
  // (L'onglet Stats perso n'est jamais monté dans ce fichier — le seul
  // StatsTab du DOM est celui de la vue ami, qui doit masquer le bouton.)
  const reorderBtn = ctx.qa('button').find(
    (b) => (b.getAttribute('aria-label') || '') === 'Personnaliser les sections (ordre, masquage)'
  );
  assert.ok(!reorderBtn, 'pas de bouton Personnaliser dans la vue ami');
  await ctx.clickAria(/^Retour$/, 300);
});

test('sessions de Léa : cliquables, page en lecture seule (ni nom ni carte ni prix)', async () => {
  await ctx.clickAria(/Voir les statistiques de Léa/, 450);
  await ctx.waitFor(() => ctx.text().includes('Temps bourré'), { label: 'stats de Léa' });
  const all = ctx.tabs().find((t) => (t.textContent || '').trim() === 'Tout');
  await ctx.act(async () => { ctx.click(all); await ctx.sleep(350); });
  await ctx.statsView('Alcoolémie');
  const section = await ctx.waitFor(() => ctx.q('[data-stats-section="sessions"]'), { label: 'Sessions de Léa' });
  const row = [...section.querySelectorAll('button')]
    .find((b) => /^Statistiques de la session /.test(b.getAttribute('aria-label') || ''));
  assert.ok(row, 'session de l’ami cliquable');
  await ctx.act(async () => { ctx.click(row); await ctx.sleep(400); });
  const page = await ctx.waitFor(() => ctx.qa('[role="dialog"]')
    .find((d) => /^Session /.test(d.getAttribute('aria-label') || '')), { label: 'page session ami' });
  assert.ok(page.textContent.includes('Léa'), 'la page nomme la personne');
  assert.ok(page.textContent.includes('Statistiques générales'));
  assert.ok(!page.textContent.includes('Dépense') && !page.textContent.includes('Avec qui ?'));
  const ids = [];
  for (const name of ['Général', 'Alcoolémie', 'Boissons']) {
    await ctx.act(async () => {
      ctx.click([...page.querySelectorAll('[role="tab"]')].find((b) => b.textContent === name));
      await ctx.sleep(200);
    });
    assert.ok(!page.textContent.includes('Ajouter une mesure'), 'une mesure irait dans MON journal');
    ids.push(...[...page.querySelectorAll('[data-stats-section]')].map((el) => el.getAttribute('data-stats-section')));
  }
  assert.ok(ids.includes('session-drinks') && !ids.includes('map') && !ids.includes('spending'), 'ni carte ni dépenses (non partagées)');
  assert.ok(![...page.querySelectorAll('button')].some((b) => /^(Modifier|Ajouter .* à nouveau)/.test(b.getAttribute('aria-label') || '')),
    'rien à modifier ni à ajouter chez un ami');
  await ctx.act(async () => {
    ctx.click([...page.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Retour'));
    await ctx.sleep(400);
  });
  await ctx.waitFor(() => !ctx.qa('[role="dialog"]').some((d) => /^Session /.test(d.getAttribute('aria-label') || '')),
    { label: 'page refermée' });
  assert.ok(ctx.text().includes('Statistiques partagées'), 'retour sur la fiche de Léa');
  await ctx.clickAria(/^Retour$/, 300);
});

test('historique de Léa : même Historique, Sessions ET Journal, en lecture seule', async () => {
  await ctx.clickAria(/Voir les statistiques de Léa/, 450);
  await ctx.waitFor(() => ctx.text().includes('Statistiques partagées'), { label: 'fiche de Léa' });
  // Onglets DE LA FICHE (la barre d'onglets de l'app a aussi « Historique »).
  const viewTab = (label) => ctx.qa('[aria-label="Vue de Léa"] [role="tab"]')
    .find((t) => (t.textContent || '').trim() === label);
  const histTab = viewTab('Historique');
  assert.ok(histTab, 'onglet Historique dans la fiche ami');
  await ctx.act(async () => { ctx.click(histTab); await ctx.sleep(350); });
  assert.equal(histTab.getAttribute('aria-selected'), 'true');
  await ctx.waitFor(() => ctx.text().includes('Historique partagé'), { label: 'en-tête historique' });
  const overlay = ctx.q('[aria-label="Vue de Léa"]').closest('div[style*="position: fixed"]');
  const inside = (sel, re) => [...overlay.querySelectorAll(sel)].find((b) => re.test(b.getAttribute('aria-label') || b.textContent || ''));
  const tap = (el, ms = 350) => ctx.act(async () => { ctx.click(el); await ctx.sleep(ms); });
  await tap(inside('[role="radio"]', /^Journal$/));
  await ctx.waitFor(() => overlay.textContent.includes('La Chouffe'), { label: 'boissons de Léa listées' });
  assert.ok(overlay.textContent.includes('Spritz'), 'toutes ses boissons');
  // Lecture seule : ni « + », ni édition, ni suppression.
  const btns = [...overlay.querySelectorAll('button')];
  assert.ok(!btns.some((b) => /^Ajouter .* à nouveau$/.test(b.getAttribute('aria-label') || '')), 'pas d’ajout rapide');
  assert.ok(!btns.some((b) => /^Modifier /.test(b.getAttribute('aria-label') || '')), 'pas d’édition');
  assert.ok(!overlay.textContent.includes('Supprimer'), 'pas de balayage-suppression');
  // Recherche : même moteur tolérant que le mien.
  await tap(inside('button', /^Rechercher$/));
  const search = [...overlay.querySelectorAll('input')].find((i) => /historique/i.test(i.placeholder || ''));
  const histRoot = search.closest('div[style*="height: 100%"]');
  await ctx.setInput(search, 'chouf', 300);
  assert.ok(histRoot.textContent.includes('La Chouffe'));
  assert.ok(!histRoot.textContent.includes('Mojito'), 'filtré');
  await ctx.setInput(search, '', 300);
  // Sessions : cartes ouvrables, sans crayon.
  await tap(inside('[role="radio"]', /^Sessions$/));
  assert.ok(overlay.querySelectorAll('[data-session-card]').length >= 2, 'sessions de Léa');
  assert.ok(!inside('button', /^Modifier la session/), 'pas de modification');
  assert.equal(ctx.window.localStorage.getItem('alconote.hist.mode'), null, 'ma propre vue n’est pas touchée');
  const open = [...overlay.querySelectorAll('button')]
    .find((b) => /^Statistiques de la session /.test(b.getAttribute('aria-label') || ''));
  await ctx.act(async () => { ctx.click(open); await ctx.sleep(400); });
  const page = await ctx.waitFor(() => ctx.qa('[role="dialog"]')
    .find((d) => /^Session /.test(d.getAttribute('aria-label') || '')), { label: 'page session depuis l’historique ami' });
  assert.ok(page.textContent.includes('Statistiques générales'));
  await ctx.act(async () => {
    ctx.click([...page.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Retour'));
    await ctx.sleep(400);
  });
  await ctx.waitFor(() => !ctx.qa('[role="dialog"]').some((d) => /^Session /.test(d.getAttribute('aria-label') || '')),
    { label: 'page refermée' });
  // Retour aux statistiques : l'onglet est conservé (pas de remontage).
  const statsTab = viewTab('Statistiques');
  await ctx.act(async () => { ctx.click(statsTab); await ctx.sleep(250); });
  assert.ok(ctx.q('[data-stats-section="sessions"]'), 'la vue choisie est conservée');
  await ctx.clickAria(/^Retour$/, 300);
});

test('stats de Tom (BAC non partagé) : sections Widmark masquées', async () => {
  await ctx.clickAria(/Voir les statistiques de Tom/, 450);
  await ctx.waitFor(() => ctx.text().includes('Statistiques générales'), { label: 'vue de Tom' });
  await ctx.flush(400); // settle complet avant d'asserter une ABSENCE
  const t = ctx.text();
  assert.ok(t.includes('Statistiques partagées'));
  assert.ok(!t.includes('Temps bourré'), 'pas de poids partagé → pas de chiffre inventé');
  const views = ctx.qa('[role="tablist"][aria-label="Vue des statistiques"]').pop();
  assert.deepEqual([...views.children].map((b) => b.textContent), ['Général', 'Boissons', 'Tendances'], 'pas de vue Alcoolémie vide');
  // Son historique : Journal seulement (pas de session sans poids partagé).
  const histTab = ctx.qa('[aria-label="Vue de Tom"] [role="tab"]')
    .find((x) => (x.textContent || '').trim() === 'Historique');
  await ctx.act(async () => { ctx.click(histTab); await ctx.sleep(350); });
  const overlay = ctx.q('[aria-label="Vue de Tom"]').closest('div[style*="position: fixed"]');
  await ctx.waitFor(() => overlay.textContent.includes('Historique partagé'), { label: 'historique de Tom' });
  assert.equal(overlay.querySelectorAll('[aria-label="Affichage de l\'historique"]').length, 0, 'pas de choix de vue');
  assert.ok(overlay.querySelector('section[data-hist-key]'), 'ses boissons, jour par jour');
  await ctx.clickAria(/^Retour$/, 300);
});

test('Paramètres › Partage : pseudo, code d’invitation, toggles', async () => {
  await ctx.clickAria(/Ouvrir les paramètres/, 350);
  const t = ctx.text();
  assert.ok(t.includes('Partage entre amis'), 'section présente');
  assert.ok(t.includes('Pseudo'), 'pseudo affiché (partage actif)');
  assert.ok(t.includes('Quitter le groupe'), 'sortie disponible aussi ici');
  assert.ok(t.includes('Partager mon alcoolémie'), 'toggle BAC');
  // Relocalisée depuis le pied de l'onglet Amis (ancien smoke-test) : le code
  // d'invitation vit désormais dans Paramètres › Partage.
  assert.ok(t.includes("Code d'invitation"), 'code d’invitation dans le tiroir');
});
