// Banc d'essai du partage : plusieurs TÉLÉPHONES (un contexte vm chacun, avec
// les vrais bundles et le vrai moteur de partage) face à UN faux serveur
// Supabase. Tout passe par du JSON, comme sur le réseau. Le serveur applique
// l'horodatage et rejette une colonne inconnue (PGRST204) : `migrated: false`
// reproduit un backend où supabase/schema.sql n'a pas été ré-exécuté.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { ROOT } = require('./stub-globals');

const BUNDLES = ['i18n', 'shared', 'data', 'stats-charts', 'bac-engine', 'stats-map', 'companions', 'stats', 'sessions', 'share', 'compare'];
const SCRIPTS = BUNDLES.map(n => new vm.Script(
  fs.readFileSync(path.join(ROOT, 'proto', 'dist', `${n}.js`), 'utf8'), { filename: `${n}.js` }));

const BASE = {
  shared_drinks: ['uid', 'group_id', 'author_id', 'ts_utc', 'date', 'time', 'name', 'quantity', 'unit',
    'quantity_in_cl', 'alcohol_content', 'category', 'rating', 'updated_at', 'deleted'],
  shared_profiles: ['user_id', 'group_id', 'display_name', 'share_enabled', 'share_bac', 'bac_weight',
    'bac_gender', 'share_history', 'updated_at'],
};
const ADDED = {
  shared_drinks: ['ended_at', 'meals'],
  shared_profiles: ['bac_height', 'bac_birth_date', 'bac_beta', 'share_ratings'],
};
const KEYS = { shared_drinks: ['uid'], shared_profiles: ['user_id', 'group_id'] };

function fakeServer({ migrated = true, latency = () => 0 } = {}) {
  const tables = { shared_drinks: new Map(), shared_profiles: new Map() };
  const srv = {
    tables, members: new Set(), migrated, offline: new Set(), requests: [], clock: 0,
    migrate() { srv.migrated = true; },
    row: (table, ...key) => tables[table].get(key.join('|')),
  };
  const columns = (t) => (srv.migrated ? [...BASE[t], ...ADDED[t]] : BASE[t]);
  // Horodatage serveur strictement croissant (trigger stamp_shared_drink).
  const stamp = () => (srv.clock = Math.max(srv.clock + 1, Date.now()));
  const view = (t, r) => Object.fromEntries(columns(t).map(c => [c, r[c] === undefined ? null : r[c]]));

  function client(userId) {
    const run = async (label, fn) => {
      await new Promise(r => setTimeout(r, latency()));
      srv.requests.push({ userId, label });
      if (srv.offline.has(userId)) throw new TypeError('Failed to fetch');
      return fn();
    };
    const from = (table) => {
      const q = { filters: [], order: [], limit: Infinity, range: null, single: false };
      const keep = (r) => q.filters.every(f => f(r));
      const read = () => {
        if (table === 'group_members') return { data: [...srv.members].map(user_id => ({ user_id, display_name: null })), error: null };
        if (table === 'groups') return { data: { created_by: null }, error: null };
        if (table === 'invites') return { data: { token: 'ABCD-EFGH' }, error: null };
        let rows = [...tables[table].values()].filter(keep);
        rows.sort((a, b) => { for (const k of q.order) if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1; return 0; });
        if (q.range) rows = rows.slice(q.range[0], q.range[1] + 1);
        const data = JSON.parse(JSON.stringify(rows.slice(0, Math.min(q.limit, 1000)).map(r => view(table, r))));
        return { data: q.single ? data[0] || null : data, error: null };
      };
      const unknown = (row) => Object.keys(row).find(c => !columns(table).includes(c));
      const refuse = (c) => ({ data: null, error: { code: 'PGRST204', message: `Could not find the '${c}' column of '${table}' in the schema cache` } });
      let exec = () => run(`select ${table}`, read);
      const b = {
        select: () => b,
        eq: (c, v) => { q.filters.push(r => r[c] === v); return b; },
        gt: (c, v) => { q.filters.push(r => r[c] > v); return b; },
        in: (c, vs) => { const s = new Set(vs); q.filters.push(r => s.has(r[c])); srv.maxIn = Math.max(srv.maxIn || 0, vs.length); return b; },
        or: (expr) => {
          const m = /^updated_at\.gt\.(\d+),and\(updated_at\.eq\.\d+,uid\.gt\.(.+)\)$/.exec(expr);
          q.filters.push(r => r.updated_at > +m[1] || (r.updated_at === +m[1] && r.uid > m[2])); return b;
        },
        order: (c) => { q.order.push(c); return b; },
        limit: (n) => { q.limit = n; return b; },
        range: (a, z) => { q.range = [a, z]; return b; },
        maybeSingle: () => { q.single = true; return b; },
        upsert: (body) => {
          const rows = JSON.parse(JSON.stringify([].concat(body)));
          srv.maxRows = Math.max(srv.maxRows || 0, rows.length);
          exec = () => run(`upsert ${table}`, () => {
            // PostgREST exige les mêmes clés sur toutes les lignes d'un lot.
            if (new Set(rows.map(r => Object.keys(r).sort().join())).size > 1) return { error: { code: 'PGRST102', message: 'All object keys must match' } };
            for (const r of rows) { const c = unknown(r); if (c) return refuse(c); }
            for (const r of rows) {
              const k = KEYS[table].map(c => r[c]).join('|');
              tables[table].set(k, { ...(tables[table].get(k) || {}), ...r, updated_at: stamp() });
            }
            return { data: null, error: null };
          });
          return b;
        },
        update: (patch) => {
          exec = () => run(`update ${table}`, () => {
            const c = unknown(patch); if (c) return refuse(c);
            for (const [k, r] of tables[table]) if (keep(r)) tables[table].set(k, { ...r, ...patch, updated_at: stamp() });
            return { data: null, error: null };
          });
          return b;
        },
        then: (ok, ko) => exec().then(ok, ko),
      };
      return b;
    };
    return {
      from,
      auth: { getSession: async () => ({ data: { session: { user: { id: userId } } } }) },
      rpc: async (name) => run(`rpc ${name}`, () => {
        if (name === 'join_group') { srv.members.add(userId); return { data: { group_id: 'g1', invite_code: 'ABCD-EFGH' }, error: null }; }
        return { data: null, error: null };
      }),
    };
  }
  return Object.assign(srv, { client });
}

// Base locale d'un téléphone (mémoire) : la surface de dbManager lue par le moteur.
function memoryDb({ drinks = [], settings = {}, events = [], pool = [] } = {}) {
  let seq = 0;
  const st = { drinks: drinks.slice(), settings: { ...settings }, events: events.slice(), outbox: [], pool: new Map(pool.map(r => [r.uid, r])) };
  const copy = (v) => JSON.parse(JSON.stringify(v));
  return {
    st,
    getSetting: async (k) => (k in st.settings ? st.settings[k] : null),
    setSetting: async (k, v) => { if (v == null) delete st.settings[k]; else st.settings[k] = v; },
    getAllSettings: async () => ({ ...st.settings }),
    getAllDrinks: async () => copy(st.drinks),
    getAllEvents: async () => copy(st.events),
    getAllRatings: async () => [],
    getAllCategories: async () => [],
    addOutbox: async (e) => { st.outbox.push(copy({ ...e, id: ++seq })); },
    getOutbox: async () => copy(st.outbox),
    clearOutbox: async (ids) => { st.outbox = st.outbox.filter(o => !ids.includes(o.id)); },
    upsertSharedDrinks: async (rs) => { for (const r of rs) st.pool.set(r.uid, copy(r)); },
    getAllSharedDrinks: async () => [...st.pool.values()].map(copy),
    deleteSharedByUids: async (us) => { for (const u of us) st.pool.delete(u); },
    clearSharedPool: async () => { st.pool.clear(); },
  };
}

// Un téléphone : contexte vm isolé, moteur de partage branché sur `srv`.
async function phone(srv, userId, data = {}) {
  const noop = () => {};
  const el = () => ({ style: {}, setAttribute: noop, appendChild: noop, append: noop, insertBefore: noop,
    addEventListener: noop, removeEventListener: noop, remove: noop, classList: { add: noop, remove: noop, toggle: noop },
    querySelector: () => null, querySelectorAll: () => [] });
  const db = memoryDb({ ...data, settings: { 'share.enabled': true, 'share.displayName': userId, 'share.fullResync.v1': 1, ...data.settings } });
  // Minuteurs sans retenir le process (réessais, pull périodique).
  const unref = (f) => (...a) => { const t = f(...a); if (t && t.unref) t.unref(); return t; };
  const w = {
    console: { log: noop, warn: noop, error: noop }, setTimeout: unref(setTimeout), clearTimeout,
    setInterval: unref(setInterval), clearInterval, AbortController, crypto: globalThis.crypto,
    navigator: { onLine: true, userAgent: 'node', languages: ['fr-BE'] },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    addEventListener: noop, removeEventListener: noop, location: { origin: 'http://x', pathname: '/' },
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop, addListener: noop }),
    document: { ...el(), createElement: el, createElementNS: el, getElementById: () => null, head: el(), body: el(),
      documentElement: el(), readyState: 'complete', visibilityState: 'visible' },
    React: { createContext: (d) => ({ _d: d, Provider: noop }), createElement: () => ({}), memo: (f) => f, forwardRef: (f) => f,
      useState: (i) => [typeof i === 'function' ? i() : i, noop], useEffect: noop, useMemo: (f) => f(), useCallback: (f) => f,
      useContext: (c) => c && c._d, useRef: (i) => ({ current: i }), useReducer: (r, i) => [i, noop] },
    dbManager: db, waitForDb: async () => db, genUid: () => globalThis.crypto.randomUUID(),
    supabase: { createClient: () => srv.client(userId) },
    SHARE_CONFIG: { TRANSPORT: 'supabase', SUPABASE_URL: 'http://fake', SUPABASE_ANON_KEY: 'k' },
  };
  w.window = w; w.globalThis = w;
  vm.createContext(w);
  for (const s of SCRIPTS) s.runInContext(w);
  w.waitForDb = async () => db;
  const p = {
    w, db, id: userId, engine: w.shareEngine,
    sync: () => w.shareEngine.refreshNow(),
    member: (id) => w.shareEngine.state.members.find(m => m.userId === id),
    pool: async (id) => (await w.loadPoolByAuthor()).get(id) || [],
  };
  for (let i = 0; i < 200 && !p.engine.state.ready; i++) await new Promise(r => setTimeout(r, 5));
  return p;
}

// Ce que MOI je vois de moi (onglet Stats) : mêmes appels que BacProvider.
function ownView(p, nowMs) {
  const { w, db: { st } } = p;
  const { weight, gender } = w.widmarkParams(st.settings);
  const opts = w.bacOptsFromSettings(st.settings, st.events, w.calibrationFromData(st.events, st.drinks).calibration);
  return view(w, st.drinks, weight, gender, opts, nowMs);
}
// Ce que `p` voit de son ami `id` : pool téléchargé + profil publié.
async function friendView(p, id, nowMs) {
  const { w } = p;
  const drinks = await p.pool(id);
  const { weight, gender, opts } = w.memberBac(p.member(id), drinks);
  return view(w, drinks, weight, gender, opts, nowMs);
}
function view(w, drinks, weight, gender, opts, nowMs) {
  const sessions = w.computeBACSessions(drinks, weight, gender, { ...opts, nowMs });
  const live = w.computeBacOverTime(drinks, weight, gender, { ...opts, nowMs });
  const forecast = w.computeBacForecast(live.current, sessions, weight, gender, nowMs, opts);
  // Aller-retour JSON : comparaison bit à bit entre deux contextes vm.
  return JSON.parse(JSON.stringify({
    current: live.current, soberInH: live.soberInH, legalInH: live.legalInH, points: live.points,
    peak: w.bacCurvePeak(live.points, nowMs),
    sessions: sessions.map(s => ({ id: s.id, peak: s.peakBac, peakTs: s.peakTs, end: s.endTs, avg: s.avgBac, n: s.drinks.length, curve: s.curve })),
    forecast: { rate: forecast.currentRateGph, stop: forecast.estStopMs, peak: forecast.meanPeakBac, pts: forecast.projectedPoints, eta: forecast.etaPeakHours },
  }));
}

// Boissons d'une soirée déterministe ; `minutes` null = en cours, absent = ancienne entrée.
let _n = 0;
function drink(at, cl, abv, minutes, extra = {}) {
  const d = new Date(at), p = (n) => String(n).padStart(2, '0');
  const out = { id: ++_n, uid: `d-${_n}`, name: `Boisson ${_n % 7}`, category: 'Bière', quantity: cl, unit: 'cL', quantityInCL: cl, alcoholContent: abv,
    date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}`, ...extra };
  if (minutes === null) out.endedAt = null;
  else if (minutes !== undefined) out.endedAt = new Date(Math.floor(at / 60000) * 60000 + minutes * 60000).toISOString();
  return out;
}

module.exports = { fakeServer, phone, ownView, friendView, drink };
