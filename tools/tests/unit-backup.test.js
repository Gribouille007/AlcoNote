// Sauvegarde différentielle (cahier v4 § 6) : helpers purs de account.jsx —
// enregistrements, empreintes, différentiel, résumé (même formule que la RPC
// backup_summary, cf. supabase/tests/scenarios.sql), reconstruction.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { installStubs, loadDist } = require('./helpers/stub-globals');

installStubs();
global.React.Component = class {};
global.ReactDOM = { createRoot: () => ({ render: () => {} }) };
loadDist('shared', 'data', 'stats-charts', 'categories', 'history', 'bac-engine', 'stats-map', 'companions',
  'stats', 'sessions', 'share', 'account');
const {
  stableStringify, recordHash, backupRecordsFromExport, planBackupDiff, backupSummaryOf,
  backupSummaryMismatch, backupExportFromRecords, chunk, needsDeleteConfirm, BACKUP_COMPLETE_KEY, BACKUP_BATCH,
} = global;

const data = {
  version: '1.0',
  categories: [{ id: 1, name: 'Bière', drinkCount: 2 }],
  drinks: [{ id: 7, uid: 'd1', name: 'Pils', category: 'Bière' }, { id: 8, uid: 'd2', name: 'Leffe', category: 'Bière' }],
  drinkRatings: [{ id: 3, drinkName: 'Pils', rating: 4 }],
  settings: [{ key: 'userWeight', value: 70 }, { key: 'share.enabled', value: true }, { key: 'backup.lastAutoAt', value: 1 }],
  events: [{ id: 2, uid: 'e1', type: 'meal', at: '2026-06-01T19:00:00Z' }],
  people: [{ id: 4, uid: 'p1', name: 'Léa', friendAuthorId: null }],
};

test('stableStringify / recordHash : ordre des clés indifférent, hexadécimal 28 car.', () => {
  assert.equal(stableStringify({ b: 1, a: [2, { d: 3, c: null }] }), '{"a":[2,{"c":null,"d":3}],"b":1}');
  assert.equal(recordHash({ a: 1, b: 2 }), recordHash({ b: 2, a: 1 }));
  assert.notEqual(recordHash({ a: 1 }), recordHash({ a: 2 }));
  assert.match(recordHash({}), /^[0-9a-f]{28}$/);
});

test('enregistrements : clé kind|uid, id local retiré, réglages de l’appareil exclus', () => {
  const r = backupRecordsFromExport(data);
  assert.deepEqual([...r.keys()].sort(),
    ['category|Bière', 'drink|d1', 'drink|d2', 'event|e1', 'person|p1', 'rating|Pils', 'setting|userWeight']);
  assert.equal('id' in r.get('drink|d1').payload, false);
});

test('différentiel : nouveau/modifié = upsert, disparu = delete ; journal vide ⇒ jamais de delete', () => {
  const recs = backupRecordsFromExport(data);
  const manifest = new Map([...recs.values()].map(r => [r.key, { ...r }]));
  assert.deepEqual(planBackupDiff(recs, manifest), [], 'rien à envoyer');
  manifest.get('drink|d1').hash = 'old';
  manifest.set('drink|gone', { key: 'drink|gone', kind: 'drink', uid: 'gone', hash: 'x' });
  manifest.set(BACKUP_COMPLETE_KEY, { key: BACKUP_COMPLETE_KEY, kind: 'setting', uid: '__complete', hash: '' });
  assert.deepEqual(planBackupDiff(recs, manifest).map(o => `${o.op} ${o.key}`), ['upsert drink|d1', 'delete drink|gone'],
    'le marqueur de bascule n’est jamais supprimé');
  assert.deepEqual(planBackupDiff(new Map(), manifest, { localEmpty: true }), []);
});

test('résumé : même somme que la RPC SQL (scénario de référence)', () => {
  const s = backupSummaryOf([
    { kind: 'drink', hash: 'aaaaaaaaaaaa0000' }, { kind: 'drink', hash: '000000000001ffff' },
    { kind: 'category', hash: 'ffffffffffff' },
  ]);
  assert.deepEqual(s, { drink: { count: 2, sum: '187649984473771' }, category: { count: 1, sum: '281474976710655' } });
  assert.deepEqual(backupSummaryOf([{ kind: 'x', hash: 'ffffffffffff' }, { kind: 'x', hash: '000000000002' }]).x.sum, '1', 'modulo 2^48');
  assert.deepEqual(backupSummaryMismatch(s, { ...s }), []);
  assert.deepEqual(backupSummaryMismatch(s, { drink: { count: 2, sum: '1' } }), ['drink', 'category']);
});

test('reconstruction : enregistrements → export restaurable, suppressions et marqueur ignorés', () => {
  const rows = [...backupRecordsFromExport(data).values()].map(r => ({ ...r, deleted: false }));
  rows.push({ kind: 'drink', uid: 'zz', payload: null, deleted: true });
  rows.push({ kind: 'setting', uid: '__complete', payload: { at: 'x' }, deleted: false });
  const out = backupExportFromRecords(rows);
  assert.deepEqual(out.drinks.map(d => d.name).sort(), ['Leffe', 'Pils']);
  assert.deepEqual(out.settings.map(s => s.key), ['userWeight']);
  assert.equal(out.events.length, 1);
  assert.deepEqual(out.people.map(p => p.name), ['Léa'], 'les compagnons sont restaurés');
  assert.equal(out.personalOnly, true);
});

test('icône et couleur de catégorie : rattachées par le nom, jamais à une autre catégorie', () => {
  const rows = [...backupRecordsFromExport({
    drinks: [], categories: [{ id: 9, name: 'Vin' }, { id: 4, name: 'Bière' }],
    settings: [{ key: 'cat.icon.id.9', value: 'Cocktail' }, { key: 'cat.color.id.4', value: '0' }, { key: 'cat.icon.id.77', value: 'Vin' }],
  }).values()];
  // Envoyés par une ancienne version (sans nom), ou gardés en ligne d'un autre journal.
  const old = (uid, payload) => ({ kind: 'setting', uid, payload: { key: uid, ...payload } });
  rows.unshift(old('cat.color.id.1', { value: '200' }), old('cat.icon.id.3', { value: 'Pinte', category: 'Vin' }));
  const out = backupExportFromRecords(rows);
  const idOf = Object.fromEntries(out.categories.map(c => [c.name, c.id]));
  assert.notEqual(idOf.Vin, idOf['Bière']);
  assert.deepEqual(out.settings, [{ key: `cat.icon.id.${idOf.Vin}`, value: 'Cocktail' }, { key: `cat.color.id.${idOf['Bière']}`, value: '0' }]);
});

test('lots de 500, ordre conservé', () => {
  const parts = chunk([...Array(1201).keys()], BACKUP_BATCH);
  assert.deepEqual(parts.map(p => p.length), [500, 500, 201]);
  assert.equal(parts[1][0], 500);
});

test('garde-fou des suppressions : au-delà de 50 % des enregistrements distants', () => {
  assert.equal(needsDeleteConfirm(5, 10), false, 'exactement la moitié : pas de question');
  assert.equal(needsDeleteConfirm(6, 10), true);
  assert.equal(needsDeleteConfirm(0, 10), false);
  assert.equal(needsDeleteConfirm(3, 0), false, 'rien en ligne');
});

test('réglage trop long : en morceaux de moins de 16 Ko, recomposé à l’identique', () => {
  const value = JSON.stringify(Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`uid-${i}`, `Soirée 🍻 "${i}"`])));
  const recs = [...backupRecordsFromExport({ drinks: [], categories: [], settings: [{ key: 'session.names', value }] }).values()];
  assert.ok(recs.length > 2);
  for (const r of recs) {
    assert.ok(Buffer.byteLength(JSON.stringify(r.payload)) < 16 * 1024);
    assert.ok(JSON.stringify(r.payload).isWellFormed(), 'aucun emoji coupé');
  }
  assert.deepEqual(backupExportFromRecords(recs).settings, [{ key: 'session.names', value }]);
  // Raccourci depuis : la clé fait foi, un vieux morceau gardé en ligne est ignoré.
  const short = { kind: 'setting', uid: 'session.names', payload: { key: 'session.names', value: '{}' } };
  assert.deepEqual(backupExportFromRecords([...recs.filter(r => /#/.test(r.uid)), short]).settings, [{ key: 'session.names', value: '{}' }]);
  // Envoi coupé : réglage écarté, sans faire échouer la restauration.
  assert.deepEqual(backupExportFromRecords(recs.filter(r => !r.uid.endsWith('#1'))).settings, []);
});
