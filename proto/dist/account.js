/* AUTO-GENERATED from proto/account.jsx — do not edit by hand. */
// AlcoNote — Compte : connexion (Google & co., e-mail + mot de passe),
// liaison de l'ancienne identité de partage anonyme, sauvegarde en ligne
// automatique du journal et restauration sur un nouvel appareil.
//
// Local-first : sans compte (ou hors ligne) l'app fonctionne exactement comme
// avant ; le compte n'est exigé que pour le partage et la sauvegarde en ligne.
// L'API réseau vit dans les transports (share.jsx : supabaseAccountApi /
// mockAccountApi) ; ce fichier n'écrit dans les tables perso QUE via
// dbManager.importData (restauration demandée par l'utilisateur).

const ACCOUNT_KEYS = {
  owner: 'alconote.account.owner',
  // uid du compte dont ce journal est la copie
  dirty: 'alconote.account.dirty',
  // journal modifié depuis le dernier envoi
  ticket: 'alconote.account.linkTicket',
  // liaison anonyme → compte en cours
  backupAt: 'alconote.account.backupAt' // dernier envoi réussi (ms)
};
const BACKUP_DEBOUNCE_MS = 60 * 1000;
// Fournisseurs reconnus (ids Supabase). Chacun s'active dans Supabase puis
// dans SHARE_CONFIG.AUTH_PROVIDERS (js/share-config.js).
const AUTH_PROVIDER_LABELS = {
  google: 'Google',
  apple: 'Apple',
  azure: 'Microsoft',
  facebook: 'Facebook',
  github: 'GitHub',
  discord: 'Discord'
};
function authProviders(cfg) {
  const list = cfg && Array.isArray(cfg.AUTH_PROVIDERS) ? cfg.AUTH_PROVIDERS : ['google'];
  return list.filter(p => AUTH_PROVIDER_LABELS[p]);
}

// Session enregistrée par le SDK Supabase, lue SANS le charger : l'état du
// compte s'affiche hors ligne et au boot sans réseau (pur, testable).
function storedAuthUser(cfg, storage) {
  try {
    if (!cfg || !cfg.SUPABASE_URL || !storage) return null;
    const ref = new URL(cfg.SUPABASE_URL).hostname.split('.')[0];
    const raw = JSON.parse(storage.getItem(`sb-${ref}-auth-token`) || 'null');
    return authUserFromSupabase(raw && (raw.user || raw.currentSession && raw.currentSession.user));
  } catch (e) {
    return null;
  }
}

// Retour d'un fournisseur ou d'un lien e-mail : la session est dans l'URL.
function urlHasAuthCallback(loc) {
  const h = loc && loc.hash || '',
    q = loc && loc.search || '';
  return /access_token=|error_description=/.test(h) || /[?&](code|error_description)=/.test(q);
}

// Erreur d'authentification → message court et actionnable (pur).
function accountErrorMessage(e) {
  const msg = String(e && (e.message || e.error_description || e.msg) || e || '').toLowerCase();
  if (/invalid login credentials/.test(msg)) return t('eMailOuMotDe');
  if (/already registered|already been registered|user already exists/.test(msg)) return t('unCompteExisteDejaAvec');
  if (/email not confirmed/.test(msg)) return t('confirmeTonEMailLien');
  if (/password should be|password is too short|weak password/.test(msg)) return t('motDePasseTropCourt');
  if (/unable to validate email|invalid email|email address .* is invalid/.test(msg)) return t('adresseEMailInvalide');
  if (/provider is not enabled|unsupported provider/.test(msg)) return t('cetteConnexionNEstPas');
  if (/rate limit|too many/.test(msg)) return t('tropDEssaisReessaieDans');
  if (/failed to fetch|network|load failed|offline|sdk supabase|chargement sdk/.test(msg)) return t('pasDeConnexionInternetReessaie');
  return t('connexionImpossibleReessaie');
}

// 256 bits aléatoires en hexadécimal (ticket de liaison, usage unique).
function randomTicket() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
}
function _lsGet(k) {
  try {
    return localStorage.getItem(k);
  } catch (e) {
    return null;
  }
}
function _lsSet(k, v) {
  try {
    if (v == null) localStorage.removeItem(k);else localStorage.setItem(k, String(v));
  } catch (e) {}
}
const accountState = {
  available: !!shareEngine.state.available,
  user: null,
  // { userId, email, provider, anonymous } | null
  backupAt: Number(_lsGet(ACCOUNT_KEYS.backupAt)) || 0,
  backingUp: false,
  backupError: false,
  recovering: false // retour d'un lien « mot de passe oublié »
};
function _accountEmit() {
  shareBus.bump();
}
// Vrai compte connecté (une session anonyme héritée n'en est pas un).
function hasAccount() {
  return !!(accountState.user && !accountState.user.anonymous);
}

// ── Sauvegarde en ligne différentielle (cahier v4 § 6) ──────────────────
// Un enregistrement par ligne du journal (`personal_backup_records`) : seuls
// ceux qui ont changé partent. L'outbox est remplie par DIFFÉRENCE entre le
// journal et l'empreinte de ce que le serveur a reçu (`backupSent`) — toute
// écriture (ajout, import, fusion de catégories…) est donc couverte sans
// crochet par mutation — puis vidée par lots de 500, chaque ligne n'étant
// retirée qu'après l'accusé du serveur (reprise après coupure).
const BACKUP_BATCH = 500;
const BACKUP_RECORD_KINDS = ['category', 'drink', 'rating', 'setting', 'event'];
// Marqueur « premier envoi complet terminé » : tant qu'il manque, l'ancienne
// ligne unique `personal_backups` reste la référence (et reste envoyée).
const BACKUP_COMPLETE_UID = '__complete';
const BACKUP_COMPLETE_KEY = `setting|${BACKUP_COMPLETE_UID}`;
const BACKUP_DELETE_CONFIRM_RATIO = 0.5;
// Table ou RPC absente côté serveur (schema.sql pas encore ré-exécuté) :
// codes PostgREST (fonction / table introuvable) et Postgres. Toute AUTRE
// erreur (jeton expiré, 5xx…) est une vraie erreur : jamais de repli
// silencieux sur l'ancienne ligne, qui n'est plus à jour après la bascule.
const BACKUP_BACKEND_MISSING_CODES = ['PGRST202', 'PGRST205', '42883', '42P01'];
function backupBackendMissing(e) {
  return !!e && BACKUP_BACKEND_MISSING_CODES.includes(e.code);
}

// JSON à clés triées (même contenu ⇒ même texte ⇒ même empreinte).
function stableStringify(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  return `{${Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${stableStringify(v[k])}`).join(',')}}`;
}

// Empreinte 2 × 53 bits (cyrb53, non cryptographique : on détecte un
// changement, on ne protège rien) → 28 caractères hexadécimaux.
function _cyrb53(str, seed) {
  let h1 = 0xdeadbeef ^ seed,
    h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ h1 >>> 16, 2246822507) ^ Math.imul(h2 ^ h2 >>> 13, 3266489909);
  h2 = Math.imul(h2 ^ h2 >>> 16, 2246822507) ^ Math.imul(h1 ^ h1 >>> 13, 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}
function recordHash(payload) {
  const s = stableStringify(payload);
  return _cyrb53(s, 1) + _cyrb53(s, 2);
}

// Export JSON (dbManager.exportData) → Map key → { key, kind, uid, payload, hash }.
// L'`id` local n'est pas sauvegardé. Seuls l'icône et la couleur d'une catégorie
// le référencent : leur réglage part avec le NOM de la catégorie. Les réglages
// propres à l'appareil (`share.*`, `backup.*`) restent hors ligne.
const CAT_SETTING_RE = /^(cat\.(?:icon|color)\.id\.)(\d+)$/;
// Le serveur refuse un enregistrement de plus de 16 Ko, et tout son lot avec.
// Un réglage long (noms de sessions) part donc en morceaux `clé#1`… ; la clé
// elle-même n'en dit que le nombre. En caractères entiers (un emoji coupé en
// deux serait refusé), 4 octets au plus chacun.
const SETTING_PART_CHARS = 3500;
function backupRecordsFromExport(data) {
  const out = new Map();
  const catName = new Map((data.categories || []).map(c => [String(c.id), c.name]));
  const add = (kind, uid, row) => {
    if (uid == null || String(uid) === '') return;
    const {
      id,
      ...payload
    } = row;
    const key = `${kind}|${uid}`;
    out.set(key, {
      key,
      kind,
      uid: String(uid),
      payload,
      hash: recordHash(payload)
    });
  };
  for (const c of data.categories || []) add('category', c.name, c);
  for (const d of data.drinks || []) add('drink', d.uid, d);
  for (const r of data.drinkRatings || []) add('rating', r.drinkName, r);
  for (const st of data.settings || []) {
    if (/^(share|backup)\./.test(st.key) || st.key.startsWith('__')) continue;
    const m = CAT_SETTING_RE.exec(st.key);
    const text = Array.from(JSON.stringify(st.value) || '');
    if (text.length > SETTING_PART_CHARS) {
      const parts = chunk(text, SETTING_PART_CHARS);
      parts.forEach((p, i) => add('setting', `${st.key}#${i + 1}`, {
        key: `${st.key}#${i + 1}`,
        part: p.join('')
      }));
      add('setting', st.key, {
        key: st.key,
        value: null,
        parts: parts.length
      });
    } else add('setting', st.key, m ? {
      ...st,
      category: catName.get(m[2])
    } : st);
  }
  for (const e of data.events || []) add('event', e.uid, e);
  for (const p of data.people || []) add('person', p.uid, p);
  return out;
}

// Opérations à mettre en file : upsert si absent du serveur ou modifié,
// delete si le serveur l'a et le journal non. Un journal local VIDE
// n'envoie jamais de suppression (base évincée par le navigateur).
function planBackupDiff(records, manifest, {
  localEmpty = false
} = {}) {
  const ops = [];
  for (const r of records.values()) {
    const m = manifest.get(r.key);
    if (!m || m.hash !== r.hash) ops.push({
      key: r.key,
      kind: r.kind,
      uid: r.uid,
      op: 'upsert'
    });
  }
  if (!localEmpty) {
    for (const m of manifest.values()) {
      if (m.key === BACKUP_COMPLETE_KEY || records.has(m.key)) continue;
      ops.push({
        key: m.key,
        kind: m.kind,
        uid: m.uid,
        op: 'delete'
      });
    }
  }
  return ops;
}

// Résumé { kind: { count, sum } } : nombre d'enregistrements et somme des
// 48 premiers bits des empreintes modulo 2⁴⁸ — même calcul que la RPC
// `backup_summary()` (indépendant de l'ordre, pas de collation à aligner).
function backupSummaryOf(entries) {
  const acc = {};
  for (const e of entries) {
    const a = acc[e.kind] || (acc[e.kind] = {
      count: 0,
      sum: 0n
    });
    a.count++;
    a.sum = (a.sum + BigInt('0x' + (String(e.hash || '').slice(0, 12) || '0'))) % (1n << 48n);
  }
  return Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, {
    count: v.count,
    sum: v.sum.toString()
  }]));
}

// Types dont le résumé local (empreinte envoyée) diffère du serveur.
function backupSummaryMismatch(local, remote) {
  const kinds = new Set([...Object.keys(local || {}), ...Object.keys(remote || {})]);
  return [...kinds].filter(k => {
    const a = (local || {})[k],
      b = (remote || {})[k];
    return !a || !b || Number(a.count) !== Number(b.count) || String(a.sum) !== String(b.sum);
  });
}

// Enregistrements du serveur → export JSON restaurable (importData).
function backupExportFromRecords(rows) {
  const data = {
    version: '1.0',
    exportDate: new Date().toISOString(),
    personalOnly: true,
    categories: [],
    drinks: [],
    settings: [],
    drinkRatings: [],
    events: [],
    people: []
  };
  const table = {
    category: 'categories',
    drink: 'drinks',
    rating: 'drinkRatings',
    setting: 'settings',
    event: 'events',
    person: 'people'
  };
  for (const r of rows || []) {
    if (r.deleted || !r.payload || !table[r.kind]) continue;
    if (r.kind === 'setting' && String(r.uid).startsWith('__')) continue;
    data[table[r.kind]].push(r.payload);
  }
  // Nouveaux id, et icônes / couleurs rattachées par le nom. Sans nom (envoyée
  // par une ancienne version) ou sans catégorie, une surcharge est écartée :
  // son ancien id désignerait une autre catégorie.
  const idOf = new Map();
  data.categories = data.categories.map((c, i) => {
    idOf.set(c.name, i + 1);
    return {
      ...c,
      id: i + 1
    };
  });
  const settings = new Map();
  const partOf = new Map(data.settings.filter(st => st.part != null).map(st => [st.key, st.part]));
  for (const st of data.settings) {
    if (st.part != null) continue;
    const m = CAT_SETTING_RE.exec(st.key);
    if (st.parts) {
      // Morceau manquant (envoi coupé) : réglage écarté, le journal se restaure.
      const text = Array.from({
        length: st.parts
      }, (_, i) => partOf.get(`${st.key}#${i + 1}`)).join('');
      try {
        settings.set(st.key, {
          key: st.key,
          value: JSON.parse(text)
        });
      } catch (e) {}
    } else if (!m) settings.set(st.key, st);else if (idOf.has(st.category)) {
      const key = m[1] + idOf.get(st.category);
      settings.set(key, {
        key,
        value: st.value
      });
    }
  }
  data.settings = [...settings.values()];
  return data;
}

// Garde-fou : un envoi qui supprimerait plus de la moitié des
// enregistrements distants se confirme.
function needsDeleteConfirm(deletes, remote) {
  return deletes > 0 && remote > 0 && deletes > BACKUP_DELETE_CONFIRM_RATIO * remote;
}
function chunk(list, n) {
  const out = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
}

// shortcut: l'ancienne ligne `personal_backups` n'est plus mise à jour une
// fois le premier envoi complet confirmé, mais elle n'est pas supprimée
// (repli de restauration) ; la purger quand plus aucun client ne la lit.
let _backupTimer = null,
  _backupPromise = null,
  _restoring = false;
// « Garder en ligne » répondu au garde-fou des suppressions : vaut jusqu'au
// prochain lancement (ou recalage sur le serveur), sans reposer la question
// à chaque envoi.
let _keepRemoteDeletes = false;
// Compte les changements du journal : un changement survenu PENDANT un envoi
// n'y est pas, `dirty` doit donc survivre à la fin de cet envoi.
let _changes = 0;
function markBackupDirty() {
  _changes++;
  if (_restoring) return;
  _lsSet(ACCOUNT_KEYS.dirty, 1);
  if (!hasAccount()) return;
  clearTimeout(_backupTimer);
  _backupTimer = setTimeout(() => {
    backupNow().catch(() => {});
  }, BACKUP_DEBOUNCE_MS);
}

// Met l'empreinte locale à l'état RÉEL du serveur (et vide l'outbox).
async function _rebaseBackupManifest() {
  _keepRemoteDeletes = false;
  const rows = await getTransport().pullRecords({
    withPayload: false
  });
  const db = await waitForDb();
  await db.rebaseBackupManifest(rows.filter(r => !r.deleted).map(r => ({
    key: `${r.kind}|${r.uid}`,
    kind: r.kind,
    uid: r.uid,
    hash: r.hash
  })));
}

// Différentiel → outbox → envoi par lots. Renvoie le nombre d'envois.
async function _syncRecords(data, {
  confirmed = false
} = {}) {
  const db = await waitForDb();
  const t = getTransport();
  const records = backupRecordsFromExport(data);
  const manifest = await db.getBackupManifest();
  await db.queueBackupOutbox(planBackupDiff(records, manifest, {
    localEmpty: !data.drinks.length
  }));
  let outbox = await db.getBackupOutbox();
  // Garde-fou : un envoi qui supprimerait plus de la moitié de la sauvegarde
  // se confirme (sauf remplacement déjà confirmé par l'utilisateur).
  const deletes = outbox.filter(o => o.op === 'delete' || !records.has(o.key));
  const remote = [...manifest.keys()].filter(k => k !== BACKUP_COMPLETE_KEY).length;
  // Après « Garder en ligne », plus aucune suppression ne part de la session,
  // même si des ajouts ont fait passer le ratio sous le seuil.
  if (!confirmed && (_keepRemoteDeletes || needsDeleteConfirm(deletes.length, remote))) {
    const ok = !_keepRemoteDeletes && (await Confirm.ask({
      title: I18N.t('supprimerDeLaSauvegardeEn'),
      message: I18N.t('desElementsDeTaSauvegarde', {
        length: deletes.length,
        remote: remote
      }) + I18N.t('commeSurCeTelephone'),
      confirmText: I18N.t('supprimer'),
      cancelText: I18N.t('garderEnLigne'),
      danger: true
    }));
    if (!ok) {
      _keepRemoteDeletes = true;
      outbox = outbox.filter(o => !deletes.includes(o));
    }
  }
  let sent = 0;
  for (const batch of chunk(outbox, BACKUP_BATCH)) {
    const rows = batch.map(o => {
      const r = o.op === 'upsert' ? records.get(o.key) : null;
      return r ? {
        kind: r.kind,
        uid: r.uid,
        payload: r.payload,
        hash: r.hash,
        deleted: false
      } : {
        kind: o.kind,
        uid: o.uid,
        payload: null,
        hash: '',
        deleted: true
      };
    });
    await t.pushRecords(rows);
    await db.ackBackupBatch(batch.map(o => o.id), rows.filter(r => !r.deleted).map(r => ({
      key: `${r.kind}|${r.uid}`,
      kind: r.kind,
      uid: r.uid,
      hash: r.hash
    })), rows.filter(r => r.deleted).map(r => `${r.kind}|${r.uid}`));
    sent += rows.length;
  }
  if (!(await db.getBackupManifest()).has(BACKUP_COMPLETE_KEY)) {
    const payload = {
      at: new Date().toISOString()
    };
    const mark = {
      kind: 'setting',
      uid: BACKUP_COMPLETE_UID,
      payload,
      hash: recordHash(payload),
      deleted: false
    };
    await t.pushRecords([mark]);
    await db.ackBackupBatch([], [{
      key: BACKUP_COMPLETE_KEY,
      kind: 'setting',
      uid: BACKUP_COMPLETE_UID,
      hash: mark.hash
    }], []);
  }
  return sent;
}

// Envoie le journal si ce téléphone est bien la copie du compte connecté.
// Un journal VIDE n'est jamais envoyé : une base évincée par le navigateur
// n'écrase pas la sauvegarde.
function backupNow({
  force = false,
  confirmed = false
} = {}) {
  if (_backupPromise) return _backupPromise;
  _backupPromise = (async () => {
    clearTimeout(_backupTimer);
    const u = accountState.user;
    if (!hasAccount() || _lsGet(ACCOUNT_KEYS.owner) !== u.userId) return false;
    if (!force && _lsGet(ACCOUNT_KEYS.dirty) !== '1') return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (force) throw new Error('offline'); // demandé par l'utilisateur : il doit le savoir
      return false;
    }
    const db = await waitForDb();
    const changes = _changes;
    const data = JSON.parse(await db.exportData());
    if (!data.drinks.length) return false;
    accountState.backingUp = true;
    _accountEmit();
    try {
      // Bascule : tant que le premier envoi complet n'est pas confirmé,
      // l'ancienne ligne unique reste à jour (c'est elle qu'on restaure).
      const legacy = !(await db.getBackupManifest()).has(BACKUP_COMPLETE_KEY);
      if (legacy) await getTransport().pushBackup(data, data.drinks.length);
      try {
        await _syncRecords(data, {
          confirmed
        });
      } catch (e) {
        // Serveur pas encore migré : l'ancienne ligne vient de partir, c'est
        // une sauvegarde réussie (pas d'« Échec » affiché).
        if (!legacy || !backupBackendMissing(e)) throw e;
      }
      if (changes === _changes) _lsSet(ACCOUNT_KEYS.dirty, 0);
      accountState.backupAt = Date.now();
      accountState.backupError = false;
      _lsSet(ACCOUNT_KEYS.backupAt, accountState.backupAt);
      return true;
    } catch (e) {
      accountState.backupError = true;
      throw e;
    } finally {
      accountState.backingUp = false;
      _accountEmit();
    }
  })().finally(() => {
    _backupPromise = null;
  });
  return _backupPromise;
}

// Résumé des enregistrements, null si le serveur ne les connaît pas encore
// (schema.sql pas ré-exécuté) : on retombe alors sur l'ancienne ligne.
async function _recordsSummary() {
  try {
    return await getTransport().recordsSummary();
  } catch (e) {
    if (backupBackendMissing(e)) return null;
    throw e;
  }
}

// Méta de la sauvegarde du compte : enregistrements s'ils sont complets,
// sinon l'ancienne ligne. { drinks, updatedAt, records } | null.
async function _backupMeta() {
  const t = getTransport();
  const sum = await _recordsSummary();
  if (sum && sum.complete) {
    const d = sum.kinds && sum.kinds.drink;
    return {
      drinks: d ? Number(d.count) : 0,
      updatedAt: Date.parse(sum.updatedAt) || 0,
      records: true,
      summary: sum
    };
  }
  return t.backupMeta();
}

// Remplace le journal local par la sauvegarde du compte (snapshot local
// « Avant import » d'abord, cf. importData).
async function restoreFromAccount() {
  const u = accountState.user;
  if (!hasAccount()) throw new Error('account required');
  const t = getTransport();
  const sum = await _recordsSummary();
  let data = null;
  if (sum && sum.complete) data = backupExportFromRecords(await t.pullRecords({
    withPayload: true
  }));else {
    const b = await t.pullBackup();
    data = b && b.data;
  }
  if (!data) return false;
  const db = await waitForDb();
  _restoring = true;
  try {
    await db.importData(JSON.stringify(data));
    const changes = _changes;
    // Ce téléphone devient la copie : l'empreinte reprend l'état du serveur.
    if (sum) await _rebaseBackupManifest();
    _lsSet(ACCOUNT_KEYS.owner, u.userId);
    await shareEngine.claimJournal(u.userId);
    await shareEngine.reload();
    _lsSet(ACCOUNT_KEYS.dirty, changes === _changes ? 0 : 1); // boisson notée pendant ce temps
    dataBus.bump();
  } finally {
    _restoring = false;
  }
  return true;
}

// À la connexion (et à chaque lancement connecté) : la sauvegarde du compte
// remplace-t-elle ce journal ? Oui d'office si le téléphone est vide ; sinon
// on demande, sauf si ce journal EST déjà la copie de ce compte.
async function _reconcileBackup(u) {
  let replaced = false;
  const meta = await _backupMeta();
  const db = await waitForDb();
  const local = (await db.getAllDrinks()).length;
  const mine = _lsGet(ACCOUNT_KEYS.owner) === u.userId;
  if (meta && meta.drinks > 0 && (local === 0 || !mine)) {
    const n = k => tn('nBoissons', k);
    const ok = local === 0 || (await Confirm.ask({
      title: t('restaurerTaSauvegarde'),
      message: t('tonCompteAUneSauvegarde', {
        backupDate: fmtBackupDate(new Date(meta.updatedAt)),
        n: n(meta.drinks)
      }) + t('laRestaurerRemplaceLeJournal', {
        n: n(local)
      }),
      confirmText: t('restaurer'),
      cancelText: t('garderCeTelephone')
    }));
    if (ok && (await restoreFromAccount())) {
      Toast.show(t('sauvegardeDuCompteRestauree'));
      return;
    }
    // Le serveur ne garde qu'UNE version : l'écraser se confirme explicitement.
    // Refus ou fenêtre fermée → rien n'est envoyé, la question revient au
    // prochain lancement (ce téléphone ne devient pas la copie du compte).
    if (!ok && !(await Confirm.ask({
      title: t('remplacerLaSauvegardeEnLigne'),
      message: t('laSauvegardeDuCompteSera', {
        n: n(meta.drinks),
        n2: n(local)
      }),
      confirmText: t('remplacer'),
      cancelText: t('annuler'),
      danger: true
    }))) return;
    replaced = !ok;
  }
  if (!mine) {
    // Autre compte (ou premier) : l'empreinte reprend ce que CE compte a en ligne.
    // Erreur passagère (jeton, 5xx) : on s'arrête là — garder l'empreinte de
    // l'ANCIEN compte ferait croire que celui-ci a déjà tout reçu. Réessai
    // au prochain lancement (ce téléphone ne devient pas sa copie).
    try {
      await _rebaseBackupManifest();
    } catch (e) {
      if (!backupBackendMissing(e)) throw e;
      await db.rebaseBackupManifest([]); // serveur non migré : aucun enregistrement
    }
    _lsSet(ACCOUNT_KEYS.owner, u.userId);
    _lsSet(ACCOUNT_KEYS.dirty, 1);
    if (replaced) await shareEngine.claimJournal(u.userId);
  } else if (meta && meta.records) {
    // Contrôle de cohérence à chaque lancement : écart ⇒ resynchronisation.
    const local = backupSummaryOf([...(await db.getBackupManifest()).values()]);
    if (backupSummaryMismatch(local, meta.summary.kinds).length) {
      await _rebaseBackupManifest();
      _lsSet(ACCOUNT_KEYS.dirty, 1);
    }
  }
  if (!meta) _lsSet(ACCOUNT_KEYS.dirty, 1);
  if (_lsGet(ACCOUNT_KEYS.dirty) === '1') await backupNow({
    confirmed: replaced
  });
}

// Après toute connexion réussie : fusion de l'ancienne identité anonyme
// (ticket), adoption des groupes du compte, puis sauvegarde.
let _afterPromise = null;
function _afterSignIn() {
  if (_afterPromise) return _afterPromise;
  _afterPromise = (async () => {
    const t = getTransport();
    const u = await t.session();
    accountState.user = u;
    _accountEmit();
    if (!u || u.anonymous) return;
    let groups = null;
    const ticket = _lsGet(ACCOUNT_KEYS.ticket);
    if (ticket) {
      try {
        groups = await t.finishLink(ticket);
        _lsSet(ACCOUNT_KEYS.ticket, null);
      } catch (e) {
        if (!/fetch|network|load failed|offline|timeout|abort/i.test(String(e && e.message))) _lsSet(ACCOUNT_KEYS.ticket, null);
      }
    }
    if (!groups) {
      try {
        groups = await t.myGroups();
      } catch (e) {
        groups = null;
      } // au prochain lancement
    }
    if (groups) {
      try {
        await shareEngine.adoptAccount(u.userId, groups, {
          sameJournal: _lsGet(ACCOUNT_KEYS.owner) === u.userId
        });
      } catch (e) {/* idem */}
    }
    try {
      await _reconcileBackup(u);
    } catch (e) {/* hors ligne : au prochain lancement */}
  })().finally(() => {
    _afterPromise = null;
  });
  return _afterPromise;
}

// Une session anonyme (ancienne identité de partage) dépose un ticket AVANT
// de céder la place au compte : finish_account_link y raccroche ses groupes.
async function _prepareLink() {
  const s = await getTransport().session();
  if (!s || !s.anonymous) return;
  const ticket = randomTicket();
  await getTransport().startLink(ticket);
  _lsSet(ACCOUNT_KEYS.ticket, ticket);
}
const accountEngine = {
  state: accountState,
  providers: () => authProviders(window.SHARE_CONFIG),
  // OAuth : la page part chez le fournisseur et revient connectée (initAccount).
  async signInWith(provider) {
    await _prepareLink();
    const res = await getTransport().signInOAuth(provider);
    if (!res.redirected) await _afterSignIn();
  },
  async signIn(email, password) {
    await _prepareLink();
    await getTransport().signInPassword(email.trim(), password);
    await _afterSignIn();
  },
  // { needsConfirm } : le serveur attend la confirmation de l'e-mail.
  async signUp(email, password) {
    await _prepareLink();
    const res = await getTransport().signUp(email.trim(), password);
    if (res.needsConfirm) return {
      needsConfirm: true
    };
    await _afterSignIn();
    return {
      needsConfirm: false
    };
  },
  resetPassword: email => getTransport().resetPassword(email.trim()),
  async updatePassword(password) {
    await getTransport().updatePassword(password);
    accountState.recovering = false;
    _accountEmit();
  },
  // Le journal reste sur le téléphone ; le groupe, lié au compte, le quitte.
  async signOut() {
    try {
      await backupNow();
    } catch (e) {}
    await getTransport().signOut();
    accountState.user = null;
    _lsSet(ACCOUNT_KEYS.ticket, null);
    await shareEngine.signedOut();
    _accountEmit();
  },
  async deleteAccount() {
    await getTransport().deleteAccount();
    accountState.user = null;
    _lsSet(ACCOUNT_KEYS.owner, null);
    _lsSet(ACCOUNT_KEYS.backupAt, null);
    accountState.backupAt = 0;
    await shareEngine.signedOut();
    _accountEmit();
  },
  backupNow: () => backupNow({
    force: true
  }),
  restoreFromAccount,
  reload: () => initAccount()
};
let _accountWired = false;
async function initAccount() {
  if (!accountState.available) return;
  const t = getTransport();
  const cfg = window.SHARE_CONFIG || {};
  try {
    const callback = urlHasAuthCallback(window.location);
    // Lien « mot de passe oublié » : lu AVANT que le SDK ne vide l'URL.
    if (callback && /type=recovery/.test(window.location.hash + window.location.search)) {
      accountState.recovering = true;
      Toast.show(I18N.t('choisisTonNouveauMotDe'));
    }
    accountState.user = t.kind === 'supabase' && !callback ? storedAuthUser(cfg, window.localStorage) : await t.session();
    _accountEmit();
    if (!_accountWired) {
      _accountWired = true;
      dataBus.sub(() => markBackupDirty());
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') backupNow().catch(() => {});
      });
    }
    if (callback) {
      // Le SDK a lu la session dans l'URL : on la retire de la barre d'adresse.
      try {
        window.history.replaceState(null, '', window.location.pathname);
      } catch (e) {}
    }
    if (hasAccount() && (typeof navigator === 'undefined' || navigator.onLine !== false)) await _afterSignIn();
  } catch (e) {/* hors ligne / SDK injoignable : l'app reste locale */}
}
initAccount();
function useAccount() {
  const [, force] = React.useReducer(x => x + 1, 0);
  React.useEffect(() => shareBus.sub(force), []);
  return accountState;
}

// ════════════════════════════════════════════════════════════════════════
//  UI
// ════════════════════════════════════════════════════════════════════════
const accountButton = primary => ({
  ...ghostButton,
  width: '100%',
  minHeight: 44,
  padding: '12px 14px',
  borderRadius: 12,
  fontSize: 14,
  fontWeight: 600,
  textAlign: 'center',
  background: primary ? T.accent : T.surface2,
  color: primary ? T.accentInk : T.ink,
  border: primary ? 'none' : `1px solid ${T.rule}`
});

// Formulaire de connexion : fournisseurs (Google…) puis e-mail + mot de passe
// (connexion / création / mot de passe oublié). Utilisé dans Paramètres et
// dans l'onglet Amis.
function AccountPanel({
  intro
}) {
  const a = useAccount();
  const [mode, setMode] = React.useState('signin'); // signin | signup | reset
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [note, setNote] = React.useState('');
  const online = typeof navigator === 'undefined' || navigator.onLine !== false;
  const providers = accountEngine.providers();
  const run = async fn => {
    if (busy) return;
    setBusy(true);
    setNote('');
    try {
      await fn();
    } catch (e) {
      try {
        console.warn('[AlcoNote compte]', e);
      } catch (_) {}
      setNote(accountErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const submit = ev => {
    ev.preventDefault();
    if (!email.trim()) {
      setNote(t('indiqueTonEMail'));
      return;
    }
    if (mode === 'reset') {
      run(async () => {
        await accountEngine.resetPassword(email);
        setNote(t('siUnCompteExisteUn'));
      });
      return;
    }
    if (!password) {
      setNote(t('indiqueTonMotDePasse'));
      return;
    }
    run(async () => {
      if (mode === 'signin') {
        await accountEngine.signIn(email, password);
        Toast.show(t('connecteE'));
        return;
      }
      const r = await accountEngine.signUp(email, password);
      if (r.needsConfirm) setNote(t('compteCreeOuvreLeLien'));else Toast.show(t('compteCree'));
    });
  };
  if (!a.available) {
    return /*#__PURE__*/React.createElement("div", {
      style: {
        color: T.muted,
        fontSize: 13,
        lineHeight: 1.5
      }
    }, t('lesComptesNeSontPas'));
  }
  const hint = {
    color: T.ink2,
    fontSize: 13,
    lineHeight: 1.5
  };
  const link = {
    ...ghostButton,
    color: T.accent,
    fontSize: 13,
    fontWeight: 600,
    padding: '10px 4px',
    minHeight: 40
  };
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gap: 10,
      gridTemplateColumns: 'minmax(0, 1fr)'
    }
  }, intro && /*#__PURE__*/React.createElement("div", {
    style: hint
  }, intro), !online && /*#__PURE__*/React.createElement("div", {
    role: "status",
    style: {
      ...hint,
      color: T.muted
    }
  }, t('horsLigneLaConnexionDemande')), mode !== 'reset' && providers.map(p => /*#__PURE__*/React.createElement("button", {
    key: p,
    type: "button",
    disabled: busy || !online,
    style: {
      ...accountButton(false),
      opacity: online ? 1 : 0.5
    },
    onClick: () => run(() => accountEngine.signInWith(p))
  }, t('continuerAvec'), ' ', AUTH_PROVIDER_LABELS[p])), mode !== 'reset' && providers.length > 0 && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      color: T.muted,
      fontSize: 11
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      height: 1,
      background: T.rule
    }
  }), t('ouAvecTonEMail'), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      height: 1,
      background: T.rule
    }
  })), /*#__PURE__*/React.createElement("form", {
    onSubmit: submit,
    style: {
      display: 'grid',
      gap: 10,
      gridTemplateColumns: 'minmax(0, 1fr)'
    }
  }, /*#__PURE__*/React.createElement("input", {
    type: "email",
    value: email,
    onChange: e => setEmail(e.target.value),
    "aria-label": t('eMail'),
    placeholder: t('eMail'),
    autoComplete: "email",
    autoCapitalize: "off",
    spellCheck: false,
    style: {
      ...inputBaseStyle(),
      fontSize: 16
    }
  }), mode !== 'reset' && /*#__PURE__*/React.createElement("input", {
    type: "password",
    value: password,
    onChange: e => setPassword(e.target.value),
    "aria-label": t('motDePasse'),
    placeholder: mode === 'signup' ? t('motDePasse6Caracteres') : t('motDePasse'),
    autoComplete: mode === 'signup' ? 'new-password' : 'current-password',
    style: {
      ...inputBaseStyle(),
      fontSize: 16
    }
  }), /*#__PURE__*/React.createElement("button", {
    type: "submit",
    disabled: busy || !online,
    style: {
      ...accountButton(true),
      opacity: busy || !online ? 0.6 : 1
    }
  }, busy ? t('enCours') : mode === 'signin' ? t('seConnecter') : mode === 'signup' ? t('creerMonCompte') : t('recevoirUnLien'))), note && /*#__PURE__*/React.createElement("div", {
    role: "alert",
    style: {
      ...hint,
      color: T.accent2
    }
  }, note), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 4
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    style: link,
    onClick: () => {
      setNote('');
      setMode(mode === 'signin' ? 'signup' : 'signin');
    }
  }, mode === 'signin' ? t('creerUnCompte') : t('jAiDejaUnCompte')), mode === 'signin' && /*#__PURE__*/React.createElement("button", {
    type: "button",
    style: {
      ...link,
      color: T.ink2,
      fontWeight: 500
    },
    onClick: () => {
      setNote('');
      setMode('reset');
    }
  }, t('motDePasseOublie'))));
}

// Nouveau mot de passe, après le lien « mot de passe oublié ».
function NewPasswordForm() {
  const [password, setPassword] = React.useState('');
  const [note, setNote] = React.useState('');
  const save = async ev => {
    ev.preventDefault();
    try {
      await accountEngine.updatePassword(password);
      Toast.show(t('motDePasseModifie'));
    } catch (e) {
      setNote(accountErrorMessage(e));
    }
  };
  return /*#__PURE__*/React.createElement("form", {
    onSubmit: save,
    style: {
      padding: 14,
      display: 'grid',
      gap: 10,
      gridTemplateColumns: 'minmax(0, 1fr)'
    }
  }, /*#__PURE__*/React.createElement("input", {
    type: "password",
    value: password,
    onChange: e => setPassword(e.target.value),
    "aria-label": t('nouveauMotDePasse'),
    placeholder: t('nouveauMotDePasse'),
    autoComplete: "new-password",
    style: {
      ...inputBaseStyle(),
      fontSize: 16
    }
  }), /*#__PURE__*/React.createElement("button", {
    type: "submit",
    style: accountButton(true)
  }, t('enregistrerLeMotDePasse')), note && /*#__PURE__*/React.createElement("div", {
    role: "alert",
    style: {
      color: T.accent2,
      fontSize: 13
    }
  }, note));
}
function accountLabel(u) {
  if (!u) return '';
  if (u.email) return u.email;
  return AUTH_PROVIDER_LABELS[u.provider] ? t('compte', {
    v: AUTH_PROVIDER_LABELS[u.provider]
  }) : t('compte2');
}

// Groupe « Compte » du tiroir Paramètres.
function AccountSettings() {
  const a = useAccount();
  const [open, setOpen] = React.useState(false);
  if (!a.available) return null;
  const connected = hasAccount();
  const onBackup = async () => {
    try {
      Toast.show((await accountEngine.backupNow()) ? t('sauvegardeEnvoyee') : t('rienASauvegarderPourL'));
    } catch (e) {
      Toast.show(accountErrorMessage(e));
    }
  };
  const onRestore = async () => {
    const ok = await Confirm.ask({
      title: t('restaurerLaSauvegardeDuCompte'),
      message: t('leJournalDeCeTelephone'),
      confirmText: t('restaurer'),
      danger: true
    });
    if (!ok) return;
    try {
      Toast.show((await accountEngine.restoreFromAccount()) ? t('sauvegardeDuCompteRestauree') : t('aucuneSauvegardeSurCeCompte'));
    } catch (e) {
      Toast.show(accountErrorMessage(e));
    }
  };
  const onSignOut = async () => {
    const ok = await Confirm.ask({
      title: t('seDeconnecter'),
      message: t('tonJournalResteSurCe'),
      confirmText: t('seDeconnecter2')
    });
    if (ok) {
      await accountEngine.signOut();
      Toast.show(t('deconnecteE'));
    }
  };
  const onDelete = async () => {
    const ok = await Confirm.ask({
      title: t('supprimerTonCompte'),
      message: t('tonCompteSaSauvegardeEn'),
      confirmText: t('supprimerLeCompte'),
      danger: true
    });
    if (!ok) return;
    try {
      await accountEngine.deleteAccount();
      Toast.show(t('compteSupprime'));
    } catch (e) {
      Toast.show(accountErrorMessage(e));
    }
  };
  if (!connected) {
    return /*#__PURE__*/React.createElement(SettingsGroup, {
      label: t('compte2')
    }, /*#__PURE__*/React.createElement(SettingRow, {
      label: t('seConnecterOuCreerUn'),
      icon: Ic.users,
      onClick: () => setOpen(o => !o),
      last: !open
    }), open && /*#__PURE__*/React.createElement("div", {
      style: {
        padding: 14
      }
    }, /*#__PURE__*/React.createElement(AccountPanel, {
      intro: t('tonJournalEstSauvegardeEn')
    })));
  }
  const status = a.backingUp ? t('envoi') : a.backupError ? t('echecReessaie') : a.backupAt ? fmtBackupDate(new Date(a.backupAt)) : '—';
  return /*#__PURE__*/React.createElement(SettingsGroup, {
    label: t('compte2')
  }, /*#__PURE__*/React.createElement(SettingRow, {
    label: t('connecteE'),
    value: accountLabel(a.user)
  }), a.recovering && /*#__PURE__*/React.createElement(NewPasswordForm, null), /*#__PURE__*/React.createElement(SettingRow, {
    label: t('derniereSauvegarde'),
    value: status,
    icon: Ic.upload,
    onClick: onBackup
  }), /*#__PURE__*/React.createElement(SettingRow, {
    label: t('restaurerDepuisLeCompte'),
    icon: Ic.download,
    onClick: onRestore
  }), /*#__PURE__*/React.createElement(SettingRow, {
    label: t('seDeconnecter2'),
    onClick: onSignOut
  }), /*#__PURE__*/React.createElement(SettingRow, {
    label: t('supprimerMonCompte'),
    danger: true,
    onClick: onDelete,
    last: true
  }));
}
Object.assign(window, {
  accountEngine,
  accountState,
  useAccount,
  hasAccount,
  AccountPanel,
  AccountSettings,
  authProviders,
  storedAuthUser,
  urlHasAuthCallback,
  accountErrorMessage,
  randomTicket,
  AUTH_PROVIDER_LABELS,
  ACCOUNT_KEYS,
  BACKUP_BATCH,
  BACKUP_RECORD_KINDS,
  BACKUP_COMPLETE_KEY,
  stableStringify,
  recordHash,
  backupRecordsFromExport,
  planBackupDiff,
  backupBackendMissing,
  backupSummaryOf,
  backupSummaryMismatch,
  backupExportFromRecords,
  chunk,
  needsDeleteConfirm
});