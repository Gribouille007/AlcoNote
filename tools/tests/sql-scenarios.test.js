// Scénarios du backend de partage (supabase/schema.sql) exécutés sur un VRAI
// PostgreSQL jetable : expulser / bannir / débannir, liaison au compte (le ban
// suit), sauvegarde personnelle, RLS, écritures bornées (NULL intact). Les checks statiques ne
// voient que le texte du SQL ; ceux-ci vérifient qu'il FONCTIONNE.
// Ignoré (skip) si PostgreSQL n'est pas installé sur la machine.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

test('supabase : schema.sql rejouable + scénarios SQL', (t) => {
  const r = spawnSync('bash', [path.join(__dirname, '..', '..', 'supabase', 'tests', 'run.sh')],
    { encoding: 'utf8', timeout: 120000 });
  if (r.status === 77) { t.skip((r.stdout || '').trim()); return; }
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /scenarios SQL : OK/);
});
