// Checks statiques sur les SOURCES : lint de direction artistique (couleurs
// en dur, <input type="number">, <svg> inline, window.confirm) et cohérence
// du service worker (triple version, STATIC_FILES ⊇ scripts d'index.html).
// Opérationnalise les règles du CLAUDE.md — un nouvel écart casse le build.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./helpers/stub-globals');

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const jsxFiles = fs.readdirSync(path.join(ROOT, 'proto'))
  .filter((f) => f.endsWith('.jsx'))
  .sort();

// Plages de lignes appartenant à un bloc système nommé (THEMES, BAC_LEVELS,
// CSS Leaflet…) où les littéraux de couleur sont la SOURCE des tokens.
function blockRanges(lines, startRe, endRe) {
  const ranges = [];
  let open = null;
  lines.forEach((l, i) => {
    if (open == null && startRe.test(l)) open = i;
    else if (open != null && endRe.test(l)) { ranges.push([open, i]); open = null; }
  });
  if (open != null) ranges.push([open, lines.length - 1]);
  return ranges;
}
const inRanges = (ranges, i) => ranges.some(([a, b]) => i >= a && i <= b);

test('DA : aucune couleur en dur hors tokens/constantes nommées', () => {
  // Littéraux uniquement : #hex, rgb(a)( ou oklch( suivi d'un chiffre —
  // les templates `oklch(${…}` construits depuis les tokens ne matchent pas.
  const colorRe = /#[0-9a-fA-F]{3,8}\b|rgba?\(\s*[\d.]|oklch\(\s*[\d.]/;
  const offenders = [];
  for (const f of jsxFiles) {
    const src = read(path.join('proto', f));
    const lines = src.split('\n');
    // Blocs système où les littéraux sont légitimes (définition des tokens).
    const allowed = [];
    if (f === 'shared.jsx') {
      allowed.push(...blockRanges(lines, /^const THEMES = \{/, /^\};/));
      // CSS Leaflet injecté : fallbacks var(--alco-…, #hex).
      allowed.push(...blockRanges(lines, /MAP_CSS|leaflet|\.alco-map/i, /^\s*`;\s*$/));
    }
    if (f === 'stats.jsx') {
      allowed.push(...blockRanges(lines, /^const BAC_LEVELS = \[/, /^\];/));
    }
    lines.forEach((line, i) => {
      if (!colorRe.test(line)) return;
      if (inRanges(allowed, i)) return;
      // Commentaires (ex. « React error #310 » matcherait le motif #hex).
      if (/^\s*(\/\/|\*)/.test(line)) return;
      // oklch dynamique construit depuis les tokens (catColor/catBg : `${…}`).
      if (/oklch\([^)]*\$\{/.test(line)) return;
      // Constante système nommée top-level (TOAST_SHADOW, VIEWFINDER_*, …).
      if (/^\s*const [A-Z][A-Z0-9_]* = /.test(line)) return;
      // CSS Leaflet ligne à ligne (var(--alco-…)) si hors bloc détecté.
      if (f === 'shared.jsx' && line.includes('var(--alco-')) return;
      offenders.push(`proto/${f}:${i + 1}  ${line.trim().slice(0, 90)}`);
    });
  }
  assert.deepEqual(offenders, [], `Couleurs en dur hors système :\n${offenders.join('\n')}`);
});

test('DA : durées d’animation via MOTION, aucune propriété de mise en page animée', () => {
  // Deux exceptions voulues : Collapse (grid-template-rows) et la feuille qui
  // laisse la place au clavier (padding-bottom).
  const offenders = [];
  for (const f of jsxFiles) {
    for (const [decl, value] of read(path.join('proto', f)).matchAll(/\b(?:transition|animation):[^\n,]*?(['"`][^\n]*)/g)) {
      const bare = value.replace(/\$\{[^}]*\}/g, 'X');
      if (/(^|[^\w])\d*\.?\d+m?s\b/.test(bare)
        || /(^|['"`\s,])(width|height|top|left|right|bottom|padding(?!-bottom X)|margin|flex|border-radius)\b/.test(bare)) {
        offenders.push(`proto/${f} : ${decl.trim().slice(0, 90)}`);
      }
    }
  }
  assert.deepEqual(offenders, []);
});

test('DA : aucun <input type="number"> (rejette la virgule) — NumberField partout', () => {
  const offenders = [];
  for (const f of jsxFiles) {
    const src = read(path.join('proto', f));
    src.split('\n').forEach((line, i) => {
      if (/<input[^>]*type="number"/.test(line)) offenders.push(`proto/${f}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, []);
});

test('DA : window.confirm/alert interdits (Confirm.ask / Toast.show)', () => {
  const offenders = [];
  for (const f of jsxFiles) {
    const src = read(path.join('proto', f));
    src.split('\n').forEach((line, i) => {
      if (!/window\.(confirm|alert)\(/.test(line)) return;
      // Unique exception : le fallback de Confirm quand aucun host n'est monté.
      if (f === 'shared.jsx' && line.includes('resolve(window.confirm(')) return;
      offenders.push(`proto/${f}:${i + 1}  ${line.trim().slice(0, 90)}`);
    });
  }
  assert.deepEqual(offenders, []);
});

test('DA : pas de <svg> inline hors fichiers système (Ic/SvgIcon, charts, map)', () => {
  // shared.jsx (banque d'icônes Ic), stats-charts.jsx (primitives SVG) et
  // stats.jsx (jauge BAC) et stats-map.jsx (carte) SONT le système — les autres consomment.
  const consumers = jsxFiles.filter((f) => !['shared.jsx', 'stats-charts.jsx', 'stats.jsx', 'stats-map.jsx'].includes(f));
  const offenders = [];
  for (const f of consumers) {
    const src = read(path.join('proto', f));
    src.split('\n').forEach((line, i) => {
      if (/<svg[\s>]/.test(line)) offenders.push(`proto/${f}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, []);
});

test('DA : composant React.memo qui peint catColor/catBg → useCatPalette() obligatoire', () => {
  // La palette de catégories vit dans le registre module `CAT`, muté par
  // applyCatHueOverrides — une mutation y est INVISIBLE pour React. Un
  // composant React.memo dont les props n'ont pas bougé ne se re-rend pas et
  // garde l'ancienne couleur (bug historique « je change la couleur, rien ne
  // se passe »). Le hook useCatPalette() (contexte → traverse React.memo)
  // garantit le repaint : tout composant memoïsé qui appelle catColor()/
  // catBg() doit l'appeler aussi.
  // Les DEUX formes de memo (inline et `X = React.memo(X);` en fin de
  // fichier) : le donut, memoïsé à l'export, gardait l'ancienne teinte.
  const offenders = [];
  for (const f of jsxFiles) {
    const src = read(path.join('proto', f));
    for (const name of memoComponentNames(src)) {
      const body = functionBody(src, name);
      if (/\bcatColor\(|\bcatBg\(/.test(body) && !body.includes('useCatPalette()')) {
        offenders.push(`proto/${f} › ${name}`);
      }
    }
  }
  assert.deepEqual(offenders, [],
    'composants memoïsés peignant une couleur de catégorie sans abonnement palette');
});

// Corps d'une fonction nommée (équilibrage d'accolades depuis la `{` qui
// suit la liste de paramètres). Retourne '' si la fonction est absente.
function functionBody(src, name) {
  const m = new RegExp(`function\\s+${name}\\s*\\(`).exec(src);
  if (!m) return '';
  const open = src.indexOf('{', src.indexOf(')', m.index));
  if (open === -1) return '';
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(open, i + 1); }
  }
  return src.slice(open);
}

// Noms des composants memoïsés, DEUX formes : `React.memo(function X` (inline)
// et `X = React.memo(X);` (memoïsation en fin de fichier, cf. stats-charts).
function memoComponentNames(src) {
  const names = new Set();
  for (const m of src.matchAll(/React\.memo\(function\s+(\w+)/g)) names.add(m[1]);
  for (const m of src.matchAll(/^\s*(\w+)\s*=\s*React\.memo\(\1\)\s*;/gm)) names.add(m[1]);
  return [...names];
}

test('DA : composant React.memo qui lit un token T → useTheme() obligatoire', () => {
  // Même piège que la palette de catégories : `T` est un objet MUTÉ en place
  // par setTheme() — une bascule de thème est invisible pour React. Un
  // composant React.memo dont les props n'ont pas bougé ne se re-rend pas et
  // garde les couleurs de l'ANCIEN thème (bug historique « le mode sombre
  // laisse des éléments clairs »). useTheme() abonne le composant au bus de
  // thème, ce qui force son repaint quoi qu'en dise le memo.
  const offenders = [];
  for (const f of jsxFiles) {
    const src = read(path.join('proto', f));
    for (const name of memoComponentNames(src)) {
      const body = functionBody(src, name);
      if (/\bT\.\w+/.test(body) && !body.includes('useTheme()')) {
        offenders.push(`proto/${f} › ${name}`);
      }
    }
  }
  assert.deepEqual(offenders, [],
    'composants memoïsés peignant des tokens de thème sans abonnement useTheme()');
});

test('portrait verrouillé : manifest + verrou écran + repli CSS paysage', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(String(manifest.orientation || ''), /^portrait/,
    'manifest.json : orientation portrait (PWA installée)');
  const shared = read('proto/shared.jsx');
  assert.ok(shared.includes('installOrientationLock'), 'installOrientationLock présent dans shared.jsx');
  assert.match(shared, /orientation\.lock\('portrait'\)|so\.lock\('portrait'\)/,
    "verrou screen.orientation.lock('portrait')");
  const html = read('index.html');
  assert.match(html, /id="alco-rotate"/, 'voile de repli #alco-rotate dans index.html');
  assert.match(html, /@media \(orientation: landscape\)[^{]*\{/,
    'media query paysage qui active le voile');
});

test('thème : color-scheme posé sur les DEUX thèmes (widgets natifs)', () => {
  // Sans `color-scheme`, les contrôles natifs (input date/heure, scrollbars,
  // autofill) restent peints par le thème du SYSTÈME : autant d'« éléments
  // clairs » qui survivent au passage en mode sombre, et inversement.
  const html = read('index.html');
  assert.match(html, /html\[data-theme="dark"\][^{]*\{[^}]*color-scheme:\s*dark/,
    'color-scheme: dark sur le thème sombre');
  assert.match(html, /html\[data-theme="light"\][^{]*\{[^}]*color-scheme:\s*light/,
    'color-scheme: light sur le thème clair');
});

test('conventions : chaque proto/*.jsx expose ses symboles via Object.assign(window', () => {
  for (const f of jsxFiles) {
    const src = read(path.join('proto', f));
    assert.ok(src.includes('Object.assign(window'), `proto/${f} n'expose rien sur window`);
  }
});

test('conventions : aucun nom global déclaré dans deux fichiers', () => {
  // Pas de modules : la seconde déclaration écrase la première en silence.
  const owner = {};
  for (const f of jsxFiles) {
    const names = read(path.join('proto', f)).matchAll(/^(?:async )?(?:function|const|let|class) ([A-Za-z_$][\w$]*)/gm);
    for (const [, name] of names) {
      assert.ok(!owner[name] || owner[name] === f, `« ${name} » déclaré dans ${owner[name]} et ${f}`);
      owner[name] = f;
    }
  }
});

test('build : chaque proto/X.jsx a son proto/dist/X.js', () => {
  for (const f of jsxFiles) {
    const dist = path.join(ROOT, 'proto', 'dist', f.replace(/\.jsx$/, '.js'));
    assert.ok(fs.existsSync(dist), `dist manquant pour proto/${f} — lancer npm run build`);
  }
});

// ── Partage : invariants du backend (supabase/schema.sql) ──────────
// Le schéma SQL est appliqué à la main dans le SQL Editor : rien ne le
// compile ni ne l'exécute en CI. Ces checks gèlent les invariants dont
// dépend « rejoindre un groupe », pour qu'une régression se voie ici.

const schemaSql = read('supabase/schema.sql');

test('partage : une invitation ne périme JAMAIS et ne s’épuise pas', () => {
  // Régression majeure : les invitations expiraient à 30 jours et l'app
  // n'offrait aucun moyen d'en régénérer une — passé ce délai, le groupe
  // devenait DÉFINITIVEMENT impossible à rejoindre.
  assert.doesNotMatch(schemaSql, /expires_at\s*\)?\s*\n?\s*values[^;]*interval/i,
    'create_group ne doit plus poser d’expiration');
  assert.doesNotMatch(schemaSql, /now\(\)\s*\+\s*interval\s+'30 days'/,
    "plus d'invitation à 30 jours");
  assert.match(schemaSql, /update public\.invites\s*\n\s*set expires_at = null/,
    'migration : les invitations existantes sont dépérimées');
  assert.match(schemaSql, /max_uses\s*=\s*greatest\(max_uses, 1000000000\)/,
    'migration : le compteur d’usages ne peut plus être épuisé');
});

test('partage : join_group compare des codes NORMALISÉS', () => {
  // Un code se transmet à l'oral / par SMS : tiret, espaces et casse ne
  // doivent jamais valoir « code invalide ». La normalisation existe des DEUX
  // côtés (client : normalizeInviteCode).
  assert.match(schemaSql, /create or replace function public\.normalize_invite_code/,
    'helper de normalisation côté serveur');
  assert.match(schemaSql, /public\.normalize_invite_code\(token\)\s*=\s*v_norm/,
    'join_group matche sur le code normalisé');
  assert.doesNotMatch(schemaSql, /where token = upper\(invite_token\)/,
    'plus de comparaison brute (un tiret oublié suffisait à échouer)');
  const shareSrc = read('proto/share.jsx');
  assert.ok(shareSrc.includes('function normalizeInviteCode('), 'normalizeInviteCode côté client');
  assert.ok(shareSrc.includes('function formatInviteCode('), 'formatInviteCode côté client');
});

test('partage : RPC ensure_invite exposée (un groupe garde toujours un code)', () => {
  assert.match(schemaSql, /create or replace function public\.ensure_invite\(p_group_id uuid\)/,
    'RPC ensure_invite définie');
  assert.match(schemaSql, /grant execute on function public\.ensure_invite\(uuid\)\s+to anon, authenticated;/,
    'ensure_invite exécutable par les clients (sans GRANT : PostgREST 404)');
  assert.ok(read('proto/share.jsx').includes("sb.rpc('ensure_invite'"), 'transport câblé sur ensure_invite');
});

test('partage : toute RPC appelée par le client est définie ET grantée', () => {
  const shareSrc = read('proto/share.jsx');
  const called = [...shareSrc.matchAll(/sb\.rpc\('(\w+)'/g)].map((m) => m[1]);
  assert.ok(called.length >= 4, 'au moins les RPC de cycle de vie du groupe');
  for (const fn of new Set(called)) {
    assert.match(schemaSql, new RegExp(`create or replace function public\\.${fn}\\(`),
      `RPC ${fn} appelée par le client mais absente de schema.sql`);
    assert.match(schemaSql, new RegExp(`grant execute on function public\\.${fn}\\(`),
      `RPC ${fn} sans GRANT (PostgREST répondrait 404 « function not found »)`);
  }
});

test('partage : administration et tickets de liaison hors d’atteinte des clients', () => {
  // Le schéma admin (purge, fusion d'identités, vue des membres) ne doit
  // JAMAIS être appelable avec la clé anon/publishable.
  assert.match(schemaSql, /revoke all on schema admin from public, anon, authenticated;/);
  assert.match(schemaSql, /revoke all on all functions in schema admin from public, anon, authenticated;/);
  assert.match(schemaSql, /revoke all on all tables\s+in schema admin from public, anon, authenticated;/);
  assert.doesNotMatch(schemaSql, /grant [^;]* on function admin\./, 'aucune fonction admin grantée');
  // Tickets de liaison : RLS sans policy + aucun privilège client.
  assert.match(schemaSql, /alter table public\.account_links enable row level security;/);
  assert.match(schemaSql, /revoke all on public\.account_links from anon, authenticated;/);
  assert.doesNotMatch(schemaSql, /create policy [^;]* on public\.account_links/, 'aucune policy sur account_links');
  assert.ok(!/public\.account_links,/.test(schemaSql.split('-- ── Helper')[0]),
    'account_links absente du GRANT global des tables');
  // Seul le HASH du ticket est stocké ; l'ancien mécanisme de clé est retiré.
  assert.match(schemaSql, /encode\(sha256\(convert_to\(p_ticket, 'UTF8'\)\), 'hex'\)/);
  assert.match(schemaSql, /drop table if exists public\.member_recovery;/);
  assert.doesNotMatch(schemaSql, /create or replace function public\.claim_identity/);
});

test('comptes : sauvegarde personnelle lisible par son seul propriétaire, vrai compte', () => {
  assert.match(schemaSql, /alter table public\.personal_backups enable row level security;/);
  assert.match(schemaSql, /revoke all on public\.personal_backups from anon, authenticated;/);
  assert.match(schemaSql, /create policy personal_backups_own on public\.personal_backups for all to authenticated\s+using \(user_id = \(select auth\.uid\(\)\) and public\.account_is_permanent\(\)\)\s+with check \(user_id = \(select auth\.uid\(\)\) and public\.account_is_permanent\(\)\)/);
  assert.match(schemaSql, /references auth\.users\(id\) on delete cascade/, 'supprimée avec le compte');
  // Le moteur de compte n'appelle que des RPC définies et grantées.
  const src = read('proto/account.jsx') + read('proto/share.jsx');
  for (const fn of new Set([...src.matchAll(/sb\.rpc\('(\w+)'/g)].map((m) => m[1]))) {
    assert.match(schemaSql, new RegExp(`grant execute on function public\\.${fn}\\(`), `RPC ${fn} sans GRANT`);
  }
});

test('partage : RLS — appartenance re-vérifiée à l’UPDATE, pas de DELETE direct des membres', () => {
  // Sans is_member dans le WITH CHECK, un auteur réécrivait group_id vers
  // un groupe dont il n'est pas membre (injection chez des inconnus).
  assert.match(schemaSql, /create policy drinks_update[^;]*with check \(author_id = \(select auth\.uid\(\)\) and public\.is_member\(group_id\)\)/);
  assert.match(schemaSql, /create policy profiles_update[^;]*with check \(user_id = \(select auth\.uid\(\)\) and public\.is_member\(group_id\)\)/);
  // Quitter passe par leave_group (purge + rôle de créateur transmis).
  assert.doesNotMatch(schemaSql, /create policy members_delete_self/);
  assert.match(schemaSql, /drop policy if exists members_delete_self on public\.group_members;/);
});

test('partage : expulser ≠ bannir (le banni ne revient pas, l’expulsé si)', () => {
  // Bans : comme account_links, RLS sans policy + aucun privilège client.
  assert.match(schemaSql, /alter table public\.group_bans enable row level security;/);
  assert.match(schemaSql, /revoke all on public\.group_bans from anon, authenticated;/);
  assert.doesNotMatch(schemaSql, /create policy [^;]* on public\.group_bans/);
  // join_group refuse un banni.
  const join = schemaSql.slice(schemaSql.indexOf('create or replace function public.join_group'));
  assert.match(join.slice(0, join.indexOf('$$;')), /from public\.group_bans[\s\S]*raise exception 'banned from group'/);
  // ban_member change le code ; le ban suit la personne (merge_user).
  const ban = schemaSql.slice(schemaSql.indexOf('create or replace function public.ban_member'));
  assert.match(ban.slice(0, ban.indexOf('$$;')), /delete from public\.invites where group_id = p_group_id/);
  assert.match(schemaSql, /insert into public\.group_bans[^;]*p_new/);
  // L'expulsé garde son compte et sa sauvegarde (il peut revenir).
  const rm = schemaSql.slice(schemaSql.indexOf('create or replace function public.remove_member'));
  assert.doesNotMatch(rm.slice(0, rm.indexOf('$$;')), /personal_backups|auth\.users/);
});

test('partage : codes tirés au hasard cryptographique, données bornées sans rejet', () => {
  const gen = schemaSql.slice(schemaSql.indexOf('create or replace function public.gen_invite_code'));
  const body = gen.slice(0, gen.indexOf('$$;'));
  assert.match(body, /gen_random_bytes/);
  assert.doesNotMatch(body, /random\(\)/, 'random() est prévisible');
  // Un envoi rejeté bloque toute la file d'envoi du membre : on borne dans
  // le trigger, jamais de CHECK sur les tables partagées.
  assert.match(schemaSql, /new\.alcohol_content := public\.clamp\(new\.alcohol_content, 0, 100\);/);
  // least/greatest ignorent NULL : greatest(NULL, 0) = 0. Tout bornage passe
  // par public.clamp, qui laisse NULL intact.
  assert.doesNotMatch(schemaSql, /:= least\(greatest\(new\./, 'bornage sans clamp : NULL deviendrait 0');
  assert.match(schemaSql, /new\.name\s+:= left\(new\.name, 200\);/);
  assert.doesNotMatch(schemaSql, /alter table public\.shared_\w+\s+add (constraint|check)/i);
});

// ── Service worker ─────────────────────────────────────────────────

const sw = read('sw.js');

test('sw.js : CACHE_NAME / STATIC_CACHE / DYNAMIC_CACHE sur la MÊME version', () => {
  const v = (name) => {
    const m = sw.match(new RegExp(`const ${name} = '[a-z-]+-(v[\\d.]+)'`));
    assert.ok(m, `${name} introuvable dans sw.js`);
    return m[1];
  };
  const cache = v('CACHE_NAME');
  assert.equal(v('STATIC_CACHE'), cache, 'STATIC_CACHE désynchronisé');
  assert.equal(v('DYNAMIC_CACHE'), cache, 'DYNAMIC_CACHE désynchronisé');
});

function staticFiles() {
  const m = sw.match(/const STATIC_FILES = \[([\s\S]*?)\];/);
  assert.ok(m, 'STATIC_FILES introuvable');
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}

test('sw.js : STATIC_FILES couvre tous les <script src> locaux d’index.html', () => {
  const html = read('index.html');
  const files = staticFiles();
  const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((s) => !/^https?:/.test(s));
  for (const s of scripts) {
    const norm = '/' + s.replace(/^\.?\//, '');
    assert.ok(files.includes(norm), `script ${s} absent de STATIC_FILES (cache SW cassé)`);
  }
});

test('sw.js : toutes les entrées locales de STATIC_FILES existent sur disque', () => {
  for (const f of staticFiles()) {
    if (/^https?:/.test(f)) continue;
    const p = path.join(ROOT, f.replace(/^\//, ''));
    assert.ok(fs.existsSync(p), `${f} listé dans STATIC_FILES mais absent du disque`);
  }
});

test('sw.js : tous les bundles proto/dist/*.js sont précachés', () => {
  const files = staticFiles();
  const dist = fs.readdirSync(path.join(ROOT, 'proto', 'dist')).filter((f) => f.endsWith('.js'));
  for (const d of dist) {
    assert.ok(files.includes(`/proto/dist/${d}`), `/proto/dist/${d} manque dans STATIC_FILES`);
  }
});

test('index.html : chaque bundle proto/dist/*.js est chargé (sinon ses globaux n’existent pas)', () => {
  const html = read('index.html');
  const dist = fs.readdirSync(path.join(ROOT, 'proto', 'dist')).filter((f) => f.endsWith('.js'));
  for (const d of dist) {
    assert.ok(html.includes(`src="proto/dist/${d}"`), `proto/dist/${d} n’est pas chargé par index.html`);
  }
});

test('sw.js : lancement depuis le shell en CACHE (jamais bloqué par un wifi faible)', () => {
  assert.match(sw, /function shellFirst\(/, 'stratégie shellFirst présente');
  assert.match(sw, /isShellNavigation\(url\) \? shellFirst\(request\)/,
    'les navigations vers le shell passent par shellFirst');
  assert.ok(staticFiles().includes('/index.html'), 'shell précaché');
});

test('dépendances hébergées : aucun script venu d’ailleurs, SDK Supabase compris', () => {
  // Un script tiers voit tout le journal. `@2` sur un CDN = une version choisie
  // par le CDN, différente d'un téléphone à l'autre et jamais testée ici.
  const csp = read('index.html').match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(csp, /(^|; )script-src 'self';/);
  for (const f of ['index.html', 'sw.js', ...jsxFiles.map((n) => `proto/${n}`)]) {
    assert.doesNotMatch(read(f), /cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.|esm\.sh/, f);
  }
  const path_ = read('proto/share.jsx').match(/s\.src = '(assets\/vendor\/[\w.-]+\.js)'/)[1];
  // Précaché : l'app en cache garde le SDK livré avec elle, jamais un plus récent.
  assert.ok(staticFiles().includes(`/${path_}`), 'SDK précaché avec le shell');
  const sdk = new Function(`${read(path_)};return supabase;`)();
  assert.equal(typeof sdk.createClient, 'function');
});

test('dépendances hébergées : polices et Leaflet servis et précachés localement', () => {
  const html = read('index.html');
  const src = [html, read('sw.js'), ...jsxFiles.map((f) => read(path.join('proto', f)))].join('\n');
  assert.ok(!/unpkg\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/.test(src), 'plus aucun CDN pour polices/Leaflet');
  assert.match(html, /href="assets\/fonts\/fonts\.css"/);
  const css = read('assets/fonts/fonts.css');
  for (const fam of ['Geist', 'Geist Mono', 'Instrument Serif']) assert.ok(css.includes(`font-family: '${fam}'`), fam);
  const woff2 = [...css.matchAll(/url\(\.\/([\w-]+\.woff2)\)/g)].map((m) => `/assets/fonts/${m[1]}`);
  const files = staticFiles();
  for (const f of ['/assets/fonts/fonts.css', ...woff2, '/assets/vendor/leaflet/leaflet.js',
    '/assets/vendor/leaflet/leaflet.css', '/assets/vendor/leaflet/leaflet.markercluster.js',
    '/assets/vendor/leaflet/MarkerCluster.css', '/assets/vendor/leaflet/leaflet-heat.js']) {
    assert.ok(files.includes(f), `${f} précaché`);
  }
  for (const l of ['fonts/geist', 'fonts/geist-mono', 'fonts/instrument-serif', 'vendor/leaflet/leaflet',
    'vendor/leaflet/leaflet.markercluster', 'vendor/leaflet/leaflet.heat', 'vendor/supabase']) {
    assert.ok(fs.existsSync(path.join(ROOT, 'assets', `${l}.LICENSE`)), `avis de licence ${l}`);
  }
});

test('carte : tuiles sans clé d’API (jamais CARTO, filigrané « API KEY REQUIRED »)', () => {
  const stats = read('proto/stats-map.jsx');
  assert.ok(!/cartocdn\.com/.test(stats), 'aucune tuile CARTO');
  assert.match(stats, /tile\.openstreetmap\.org/, 'tuiles OpenStreetMap');
  assert.ok(!/[?&](api_?key|key|access_token)=/i.test(stats.match(/const MAP_TILE_URL = '([^']+)'/)[1]),
    'URL de tuiles sans paramètre de clé');
});

test('partage : le taux d’un ami ne se calcule qu’avec memberBac / memberSettings', () => {
  // Un écran qui lisait lui-même `bacWeight` oubliait taille, âge, β et repas :
  // chacun voyait alors une courbe différente pour la même personne.
  for (const f of fs.readdirSync(path.join(ROOT, 'proto')).filter(f => f.endsWith('.jsx') && f !== 'share.jsx')) {
    const src = fs.readFileSync(path.join(ROOT, 'proto', f), 'utf8');
    const lines = src.split('\n').filter(l => /\.bac(Weight|Gender|Height|BirthDate)\b/.test(l) && !/^\s*\[friend\.bac.*\]\);$/.test(l));
    assert.deepEqual(lines, [], `${f} : profil d’un ami lu hors de share.jsx`);
  }
});

test('partage : la proximité ne rend jamais une position', () => {
  const fn = /create or replace function public\.nearby_friends[\s\S]*?\n\$\$;/.exec(schemaSql)[0];
  const ret = fn.slice(fn.indexOf('return coalesce'));
  assert.doesNotMatch(ret, /lat|lng|distance/);
  assert.match(schemaSql, /revoke all on public\.proximity_positions, public\.proximity_pairs from anon, authenticated;/);
  assert.doesNotMatch(schemaSql, /policy \w+ on public\.proximity_/, 'aucune policy : illisibles depuis l’app');
});

test('partage : horodatage SERVEUR des boissons partagées (curseur du pull fiable)', () => {
  assert.match(schemaSql, /create or replace function public\.stamp_shared_drink\(\)/);
  assert.match(schemaSql, /create trigger shared_drinks_stamp\s+before insert or update on public\.shared_drinks/);
  assert.match(schemaSql, /clock_timestamp\(\)/, 'horloge du serveur');
});

test('zoom verrouillé : meta viewport + touch-action + guards gesture*', () => {
  const html = read('index.html');
  const viewport = (html.match(/<meta name="viewport" content="([^"]+)"/) || [])[1] || '';
  assert.ok(viewport.includes('maximum-scale=1.0'), 'meta viewport : maximum-scale=1.0');
  assert.ok(viewport.includes('user-scalable=no'), 'meta viewport : user-scalable=no');
  assert.match(html, /touch-action:\s*pan-x pan-y/, 'CSS html/body : touch-action pan-x pan-y');
  const shared = read('proto/shared.jsx');
  assert.ok(shared.includes("'gesturestart'"), 'guard gesturestart (pinch Safari iOS)');
  assert.ok(shared.includes('installZoomGuards'), 'installZoomGuards présent dans shared.jsx');
  assert.doesNotMatch(read('proto/shared.jsx'), /≈\$\{bac\}/, 'BacPill : pas de « ≈ » devant le taux');
});

test('alcoolémie — délais calculés sur la courbe', () => {
  assert.match(read('proto/stats.jsx'), /const hoursToLegal = bacInfo\.legalInH/);
  assert.match(read('proto/stats.jsx'), /fmtEtaClock\(hoursToLegal\)/);
  assert.doesNotMatch(read('proto/stats-charts.jsx'), /\} légal/);
  assert.match(read('proto/stats.jsx'), /Number\(d.alcoholContent\) > 0/);
});

// ── Gel textuel des formules (cf. CLAUDE.md § « Formules gelées ») ──
// Deuxième verrou (avec unit-formulas.test.js) : les déclarations littérales
// des constantes du modèle doivent exister VERBATIM dans les sources. Toute
// modification échoue ici — si le changement est voulu, mettre à jour les
// deux verrous dans le même commit.
test('gel — déclarations littérales des constantes de formules', () => {
  const statsSrc = read('proto/stats.jsx');
  const engineSrc = read('proto/bac-engine.jsx');
  const sharedSrc = read('proto/shared.jsx');
  const i18nSrc = read('proto/i18n.jsx');
  const frozen = [
    // Modèle v4 (cahier des charges § 1) : regelé sur les nouvelles valeurs.
    [engineSrc, 'proto/bac-engine.jsx', /const BAC_BETA0 = 100;/],
    [engineSrc, 'proto/bac-engine.jsx', /const BAC_KA_FASTED = 7;/],
    [engineSrc, 'proto/bac-engine.jsx', /const BAC_KA_SNACK = 4;/],
    [engineSrc, 'proto/bac-engine.jsx', /const BAC_KA_MEAL = 2;/],
    [engineSrc, 'proto/bac-engine.jsx', /const SNACK_EFFECT_H = 1\.5;/],
    [engineSrc, 'proto/bac-engine.jsx', /const MEAL_EFFECT_H = 3;/],
    [engineSrc, 'proto/bac-engine.jsx', /const BAC_KM = 100;/],
    [engineSrc, 'proto/bac-engine.jsx', /const BAC_CREF = 500;/],
    [engineSrc, 'proto/bac-engine.jsx', /const BAC_SOBER = 50;/],
    [engineSrc, 'proto/bac-engine.jsx', /const BLOOD_WATER = 0\.8;/],
    [engineSrc, 'proto/bac-engine.jsx', /const BAC_STEP_MS = 60_000;/],
    [engineSrc, 'proto/bac-engine.jsx', /const DRINK_MAX_OPEN_H = 4;/],
    [engineSrc, 'proto/bac-engine.jsx', /const SESSION_MIN_TAIL_H = 0\.5;/],
    [engineSrc, 'proto/bac-engine.jsx', /2\.447 - 0\.09516 \* age \+ 0\.1074 \* heightCm \+ 0\.3362 \* weightKg/],
    [engineSrc, 'proto/bac-engine.jsx', /-2\.097 \+ 0\.1069 \* heightCm \+ 0\.2466 \* weightKg/],
    [engineSrc, 'proto/bac-engine.jsx', /const DEFAULT_WEIGHT_KG = 70;/],
    [engineSrc, 'proto/bac-engine.jsx', /const WIDMARK_R_MALE = 0\.68;/],
    [engineSrc, 'proto/bac-engine.jsx', /const WIDMARK_R_FEMALE = 0\.55;/],
    [engineSrc, 'proto/bac-engine.jsx', /const BAC_LEGAL_LIMIT = 500;/],
    [statsSrc, 'proto/stats.jsx', /const BAC_RECORD_MIN = 200;/],
    [engineSrc, 'proto/bac-engine.jsx', /const FORECAST_MAX_RATE_GPH = 60;/],
    [engineSrc, 'proto/bac-engine.jsx', /const LIVE_TAIL_H = 0\.5;/],
    [engineSrc, 'proto/bac-engine.jsx', /const LIVE_DISPLAY_H = 48;/],
    [engineSrc, 'proto/bac-engine.jsx', /const LIVE_LOOKBACK_H = 7 \* 24;/],
    [engineSrc, 'proto/bac-engine.jsx', /const CURVE_BEND = 0\.5;/],
    // Rythme de la prévision : n verres sur n intervalles (backtest 2026-12).
    [engineSrc, 'proto/bac-engine.jsx', /const FORECAST_MIN_ELAPSED_H = 1;/],
    [engineSrc, 'proto/bac-engine.jsx', /const FORECAST_DEFAULT_GAP_H = 1;/],
    // Calibration par éthylotest (cahier v4 § 5).
    [engineSrc, 'proto/bac-engine.jsx', /const CALIB_MIN_AFTER_DRINK_H = 0\.75;/],
    [engineSrc, 'proto/bac-engine.jsx', /const CALIB_MIN_AFTER_MEAL_H = 1\.5;/],
    [engineSrc, 'proto/bac-engine.jsx', /const CALIB_MIN_BAC = 200;/],
    [engineSrc, 'proto/bac-engine.jsx', /const CALIB_MIN_POINTS = 3;/],
    [engineSrc, 'proto/bac-engine.jsx', /const CALIB_MIN_SPAN_H = 1;/],
    [engineSrc, 'proto/bac-engine.jsx', /const CALIB_SLOPE_MIN = 50;/],
    [engineSrc, 'proto/bac-engine.jsx', /const CALIB_SLOPE_MAX = 300;/],
    [engineSrc, 'proto/bac-engine.jsx', /const BETA_CALIB_MIN = 80;/],
    [engineSrc, 'proto/bac-engine.jsx', /const BETA_CALIB_MAX = 250;/],
    [engineSrc, 'proto/bac-engine.jsx', /air_mgl:  Object\.freeze\(\{ label: 'mg\/L d’air', factor: 2000 \}\)/],
    [engineSrc, 'proto/bac-engine.jsx', /blood_gl: Object\.freeze\(\{ label: 'g\/L de sang', factor: 1000 \}\)/],
    [engineSrc, 'proto/bac-engine.jsx', /permille: Object\.freeze\(\{ label: '‰ \(g\/kg\)', factor: 1055 \}\)/],
    [engineSrc, 'proto/bac-engine.jsx', /pct:      Object\.freeze\(\{ label: '% BAC \(g\/dL\)', factor: 10000 \}\)/],
    [sharedSrc, 'proto/shared.jsx', /const ETHANOL_DENSITY_G_PER_ML = 0\.789;/],
    [sharedSrc, 'proto/shared.jsx', /const ETHANOL_KCAL_PER_G = 7;/],
    // Messages de la jauge (décision propriétaire : verbatim), fr ET en.
    ...[
      "'bacLevel.1': 'OK GARMIN, trouve mes clés de voiture',",
      "'bacLevel.2': 'On nage dans le lac du BDC ?',",
      "'bacLevel.3': '1 millions de bières svp',",
      "'bacLevel.4': 'Brieuc t\\'abuses',",
      "'bacLevel.5': 'Y a qu\\'une personne pour arriver ici',",
      "'bacLevel.1': 'OK GARMIN, find my car keys',",
      "'bacLevel.2': 'Fancy a swim in the BDC lake?',",
      "'bacLevel.3': '1 million beers please',",
      "'bacLevel.4': 'Brieuc, you’re overdoing it',",
      "'bacLevel.5': 'Only one person could make it this far',",
    ].map((line) => [i18nSrc, 'proto/i18n.jsx', new RegExp(line.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))]),
  ];
  for (const [src, file, re] of frozen) {
    assert.match(src, re,
      `${file} : ${re} introuvable — FORMULE GELÉE (CLAUDE.md § Formules gelées). ` +
      'Changement voulu ? Mettre à jour CE test ET unit-formulas.test.js dans le même commit.');
  }
});

// ── Tokens de figures : géométrie/typo des charts via CHART uniquement ──
// (cf. docs/stats.md § « Charts — construire une figure parfaite ») : dans stats-charts.jsx, les
// tailles de police et les pointillés sont des tokens `CHART.*` — un
// littéral `fontSize={9}` ou `strokeDasharray="2 3"` hors du bloc CHART est
// une régression du système de figures.
test('figures : aucune taille/dash en dur dans stats-charts.jsx (tokens CHART)', () => {
  const src = read('proto/stats-charts.jsx');
  const lines = src.split('\n');
  const chartBlock = blockRanges(lines, /^const CHART = Object\.freeze\(\{/, /^\}\);/);
  const offenders = [];
  lines.forEach((line, i) => {
    if (inRanges(chartBlock, i)) return;
    if (/^\s*(\/\/|\*)/.test(line)) return;
    if (/fontSize=\{[0-9]/.test(line)) offenders.push(`fontSize littéral — proto/stats-charts.jsx:${i + 1}`);
    if (/strokeDasharray="[0-9]/.test(line)) offenders.push(`dash littéral — proto/stats-charts.jsx:${i + 1}`);
  });
  assert.deepEqual(offenders, [], `Littéraux hors CHART :\n${offenders.join('\n')}`);
});

test('DA : DeltaBadge reste dans le flux (jamais en surimpression de la valeur)', () => {
  // Bug historique : le badge Δ% en `position: absolute` (coin haut-droit)
  // recouvrait les valeurs larges des cellules (« 12.4L », « 1j 4h »).
  const src = read('proto/stats.jsx');
  const body = functionBody(src, 'DeltaBadge');
  assert.ok(body, 'DeltaBadge présent');
  assert.ok(!/position:\s*'absolute'/.test(body), 'DeltaBadge sans position absolue');
});

test('perf : onglets mémoïsés dans AppShell (un overlay ne re-rend pas StatsTab)', () => {
  // Latence historique du mode Comparer : chaque ouverture d'overlay (et
  // chaque toast) re-rendait TOUS les onglets montés, StatsTab compris.
  const src = read('proto/app.jsx');
  for (const el of ['categoriesEl', 'historyEl', 'statsEl', 'friendsEl']) {
    assert.ok(new RegExp(`const ${el} = React\\.useMemo\\(`).test(src), `${el} mémoïsé`);
    assert.ok(src.includes(`{${el}}`), `${el} rendu tel quel`);
  }
  assert.ok(!/<StatsTab focusRequest=\{statsFocus\} \/>\s*\n\s*<\/div>/.test(src),
    'StatsTab jamais instancié directement dans le JSX du shell');
});

test('iOS : barre d’état non translucide (pas de flou Liquid Glass sur l’en-tête)', () => {
  const html = read('index.html');
  assert.ok(/name="apple-mobile-web-app-status-bar-style" content="default"/.test(html),
    'status-bar-style = default');
  assert.ok(!/content="black-translucent"/.test(html), 'jamais black-translucent');
});

test('iOS : barre d’état teintée par <StatusBarEdge/> (sinon flou Liquid Glass)', () => {
  // iOS 26+ floute la barre d'état tant qu'aucun élément fixe pleine largeur
  // ne lui donne sa couleur (theme-color n'y fait rien) — docs/plateforme.md.
  const app = read('proto/app.jsx');
  const shared = read('proto/shared.jsx');
  const modals = read('proto/modals.jsx');
  assert.ok(/<StatusBarEdge \/>/.test(app), 'StatusBarEdge monté dans AppShell');
  const sheet = shared.slice(shared.indexOf('function SheetOverlay('));
  assert.ok(/useStatusBarTint\(/.test(sheet.slice(0, sheet.indexOf('\n}\n'))), 'SheetOverlay teinte la barre');
  const confirm = shared.slice(shared.indexOf('function ConfirmHost('));
  assert.ok(/useStatusBarTint\(/.test(confirm.slice(0, confirm.indexOf('\n}\n'))), 'Confirm teinte la barre');
  const scan = modals.slice(modals.indexOf('function ScannerSheet('));
  assert.ok(/useStatusBarTint\(/.test(scan.slice(0, scan.indexOf('\n}\n'))), 'Scanner teinte la barre');
});

// ── Documentation : CLAUDE.md = noyau court + index des docs ─────────
// CLAUDE.md est chargé à CHAQUE session d'agent : le détail vit dans docs/,
// routé par la table d'index en tête de CLAUDE.md.
test('docs : tout docs/*.md cité existe, et tout docs/*.md est indexé par CLAUDE.md', () => {
  const claude = read('CLAUDE.md');
  const sources = ['CLAUDE.md', 'DESIGN.md', 'README.md',
    ...fs.readdirSync(path.join(ROOT, 'docs')).filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`),
    ...jsxFiles.map((f) => `proto/${f}`),
    ...fs.readdirSync(path.join(ROOT, 'tools', 'tests')).filter((f) => f.endsWith('.js')).map((f) => `tools/tests/${f}`)];
  for (const src of sources) {
    for (const [, ref] of read(src).matchAll(/\b(docs\/[A-Za-z0-9_-]+\.md)\b/g)) {
      assert.ok(fs.existsSync(path.join(ROOT, ref)), `${src} cite ${ref}, introuvable`);
    }
  }
  const docs = fs.readdirSync(path.join(ROOT, 'docs')).filter((f) => f.endsWith('.md'));
  for (const d of docs) {
    assert.ok(claude.includes('`docs/' + d + '`'), `docs/${d} n’est pas indexé dans CLAUDE.md (doc orphelin)`);
  }
});

test('docs : CLAUDE.md reste un noyau court (le détail va dans docs/)', () => {
  const bytes = Buffer.byteLength(read('CLAUDE.md'), 'utf8');
  assert.ok(bytes <= 26000,
    `CLAUDE.md fait ${bytes} octets (> 26 000) : déplacer le détail d’un domaine dans docs/ au lieu de l’ajouter ici`);
});

test('conventions : aucun nom const/let/class déclaré au niveau racine de deux .jsx', () => {
  // Scripts classiques = portée lexicale globale partagée : un doublon fait
  // rejeter TOUT le second fichier par le navigateur (jsdom ne le voit pas).
  const seen = new Map();
  const dups = [];
  for (const f of fs.readdirSync(path.join(ROOT, 'proto')).filter((n) => n.endsWith('.jsx'))) {
    for (const m of read(`proto/${f}`).matchAll(/^(?:const|let|class)\s+([A-Za-z_$][\w$]*)/gm)) {
      if (seen.has(m[1]) && seen.get(m[1]) !== f) dups.push(`${m[1]} : ${seen.get(m[1])} et ${f}`);
      else seen.set(m[1], f);
    }
  }
  assert.deepEqual(dups, []);
});

// ── Langue (cahier v4 § 7) ─────────────────────────────────────────────
// `I18N.lang` est MUTÉ en place par setLang() — invisible pour React, comme
// `T` et `CAT`. Un composant React.memo qui affiche du texte sans
// useLang() garderait l'ancienne langue après une bascule.
test('langue : composant React.memo qui appelle t()/tn() → useLang() obligatoire', () => {
  const offenders = [];
  for (const f of jsxFiles) {
    const src = read(path.join('proto', f));
    for (const name of memoComponentNames(src)) {
      const body = functionBody(src, name);
      if (/\b(?:I18N\.)?tn?\(\s*['`]/.test(body) && !body.includes('useLang()')) offenders.push(`proto/${f} › ${name}`);
    }
  }
  assert.deepEqual(offenders, [], 'composants memoïsés affichant du texte sans abonnement useLang()');
});

// Pluriel : jamais un « s » ajouté selon la règle française (`n > 1 ? 's' : ''`)
// — en anglais 0 et les décimaux prennent le pluriel. Toujours tn(clé, n) et
// des clés `.one` / `.other`.
test('langue : aucun pluriel câblé sur la règle française (tn obligatoire)', () => {
  const offenders = [];
  for (const f of jsxFiles) {
    read(path.join('proto', f)).split('\n').forEach((line, i) => {
      if (/\?\s*'(?:s|x|es)'\s*:\s*''/.test(line)) offenders.push(`proto/${f}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, [], 'pluriels à convertir en tn()');
});

// Aucun texte français hors des dictionnaires de proto/i18n.jsx. Heuristique
// (vérifiée sur l'AST, commentaires ignorés) : un littéral est de la prose
// s'il contient un mot qui n'existe QUE dans STRINGS.fr (absent de
// STRINGS.en), ou « il y a », ou une lettre accentuée française — et qu'il
// ressemble à une phrase (espace, majuscule initiale, texte JSX). Exemptés :
// la clé passée à t()/tn(), les clés d'objet, les arguments de console.*,
// les piles de polices, les noms canoniques des catégories (données), et
// les lignes marquées `i18n-ignore` (sur la ligne ou celle d'avant ; un
// gabarit entier si le marqueur précède son ouverture) ou les blocs
// `i18n-ignore-start` … `i18n-ignore-end`.
test('langue : aucun texte français hors des dictionnaires (proto/i18n.jsx)', () => {
  const babel = require('@babel/core');
  const { installStubs } = require('./helpers/stub-globals');
  installStubs();
  const { STRINGS } = global;
  const words = (s) => (s.toLowerCase().replace(/\{\w+\}/g, ' ').match(/[\p{L}’']+/gu) || [])
    .flatMap((w) => w.split(/[’']/)).filter((w) => w.length >= 3);
  const enWords = new Set(Object.values(STRINGS.en).flatMap(words));
  const frOnly = new Set(Object.values(STRINGS.fr).flatMap(words).filter((w) => !enWords.has(w)));
  const CANONICAL = new Set(['Bière', 'Vin', 'Spiritueux', 'Cocktail', 'Autre']);
  const isProse = (v, jsx) => {
    const s = v.trim();
    if (!s || CANONICAL.has(s) || /sans-serif|system-ui/.test(s)) return false;
    if (!jsx && !/\s/.test(s) && !/^[A-ZÀ-Ý]/.test(s)) return false; // identifiant, clé
    return /\bil y a\b/i.test(s) || /[àâçéèêëîïôûùüœæ]/i.test(s) || words(s).some((w) => frOnly.has(w));
  };
  const files = [...jsxFiles.filter((f) => f !== 'i18n.jsx').map((f) => `proto/${f}`), 'js/database.js', 'js/pwa.js'];
  const offenders = [];
  for (const file of files) {
    const src = read(file);
    const lines = src.split('\n');
    const ignored = new Set();
    let open = false;
    lines.forEach((l, i) => {
      if (/i18n-ignore-start/.test(l)) open = true;
      if (open || /i18n-ignore(?!-)/.test(l)) { ignored.add(i + 1); if (!open) ignored.add(i + 2); }
      if (/i18n-ignore-end/.test(l)) open = false;
    });
    const ast = babel.parseSync(src, { filename: file, babelrc: false, configFile: false, parserOpts: { plugins: ['jsx'] } });
    const flag = (node, v, jsx) => {
      if (ignored.has(node.loc.start.line) || !isProse(v, jsx)) return;
      offenders.push(`${file}:${node.loc.start.line}  ${v.trim().replace(/\s+/g, ' ').slice(0, 70)}`);
    };
    const calleeName = (c) => (c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' ? (c.property.name || '') : '');
    babel.traverse(ast, {
      CallExpression(p) {
        const c = p.node.callee;
        if (c.type === 'MemberExpression' && c.object.type === 'Identifier' && c.object.name === 'console') p.skip();
      },
      JSXText(p) { flag(p.node, p.node.value, true); },
      StringLiteral(p) {
        const par = p.parent;
        if (par.type === 'CallExpression' && par.arguments[0] === p.node && ['t', 'tn'].includes(calleeName(par.callee))) return;
        if ((par.type === 'ObjectProperty' || par.type === 'ObjectMethod') && par.key === p.node) return;
        flag(p.node, p.node.value, false);
      },
      TemplateLiteral(p) {
        if (ignored.has(p.node.loc.start.line)) { p.skip(); return; }
        for (const q of p.node.quasis) flag(q, q.value.cooked || '', false);
      },
    });
  }
  assert.deepEqual(offenders, [], 'texte français en dur : passer par t() et ajouter la clé aux DEUX dictionnaires');
});
