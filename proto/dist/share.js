/* AUTO-GENERATED from proto/share.jsx — do not edit by hand. */
// share.jsx — Partage entre amis (local-first).
//
// Principe : la PWA reste la source de vérité locale (Dexie, intact). Ce module
//  1) publie un sous-ensemble MINIMISÉ des boissons de l'utilisateur (sans GPS)
//     vers un backend de groupe, et
//  2) recopie les boissons partagées des autres membres dans la table Dexie
//     `sharedPool` (LECTURE SEULE) — jamais dans les tables locales.
// Les stats / le BAC d'un ami sont recalculés EN LOCAL depuis ce pool.
//
// Pas de socket permanente : pull à l'ouverture + auto toutes les 10 min au
// premier plan + bouton « rafraîchir ». Le « live » du BAC est un recalcul
// local contre l'horloge (cf. useFriendsBac, tick 60 s).
//
// Le backend est isolé derrière l'interface `ShareTransport` : MockShareTransport
// (local, pour développer/tester sans réseau) ou SupabaseShareTransport (réel).

const SHARE_CFG = Object.assign({
  TRANSPORT: 'mock',
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',
  PULL_INTERVAL_MS: 10 * 60 * 1000,
  PULL_INTERVAL_ACTIVE_MS: 2 * 60 * 1000
}, typeof window !== 'undefined' && window.SHARE_CONFIG || {});

// ── petit bus de notification pour l'UI de partage ────────────────────────
const shareBus = (() => {
  const subs = new Set();
  return {
    sub(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    bump() {
      subs.forEach(fn => {
        try {
          fn();
        } catch (e) {}
      });
    }
  };
})();
function _uid() {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  } catch (e) {}
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

// Alphabet des codes d'invitation : ni I, ni O, ni 0, ni 1 (ambigus à l'oral
// comme à l'écrit). Miroir exact de gen_invite_code() dans supabase/schema.sql.
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// Forme CANONIQUE d'un code : majuscules, aucun séparateur. Un code circule à
// l'oral, par SMS, en copier-coller depuis une conversation : « ab12-cd34 »,
// « AB12 CD34 » et « AB12CD34 » désignent le MÊME code. Toute comparaison
// passe par ici, et la MÊME normalisation existe côté serveur
// (public.normalize_invite_code, supabase/schema.sql) — un tiret oublié ne
// doit jamais valoir « code invalide ».
function normalizeInviteCode(raw) {
  return String(raw == null ? '' : raw).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// Forme AFFICHÉE : XXXX-XXXX (groupée, donc lisible et dictable). Ne tronque
// jamais — un code plus long resterait entièrement visible plutôt que mutilé.
function formatInviteCode(raw) {
  const n = normalizeInviteCode(raw);
  return n.length > 4 ? `${n.slice(0, 4)}-${n.slice(4)}` : n;
}

// Code d'invitation court et lisible (évite I/O/0/1).
function _inviteCode() {
  const A = INVITE_ALPHABET;
  let s = '';
  for (let i = 0; i < 8; i++) s += A[Math.floor(Math.random() * A.length)];
  return s.slice(0, 4) + '-' + s.slice(4);
}

// Liste de groupes renvoyée par my_groups / finish_account_link → forme
// moteur (pur, testable). Accepte aussi l'ancienne enveloppe `{ groups }`.
function parseGroupsResult(data) {
  const groups = Array.isArray(data) ? data : data && Array.isArray(data.groups) ? data.groups : [];
  return groups.filter(g => g && (g.group_id || g.groupId)).map(g => ({
    groupId: g.group_id || g.groupId,
    createdBy: g.created_by || g.createdBy || null,
    inviteCode: g.invite_code || g.inviteCode || null,
    displayName: g.display_name || g.displayName || '',
    shareBac: !!(g.share_bac != null ? g.share_bac : g.shareBac)
  }));
}

// Groupe à adopter à la connexion (pur) : celui où je suis déjà (localement)
// s'il en fait partie, sinon le plus ancien du compte (le serveur trie par
// date d'arrivée).
function pickRestoredGroup(groups, currentGroupId) {
  if (!Array.isArray(groups) || !groups.length) return null;
  return groups.find(g => g.groupId === currentGroupId) || groups[0];
}

// Instant absolu (epoch ms) depuis la date/heure murale locale d'une boisson.
function tsFromDateTime(date, time) {
  const t = new Date(`${date}T${time || '00:00'}`).getTime();
  return Number.isFinite(t) ? t : Date.now();
}

// ── État partagé (lu par l'UI via useShare) ───────────────────────────────
const shareState = {
  ready: false,
  available: SHARE_CFG.TRANSPORT === 'mock' || SHARE_CFG.TRANSPORT === 'supabase' && !!SHARE_CFG.SUPABASE_URL,
  transportKind: SHARE_CFG.TRANSPORT,
  userId: null,
  displayName: '',
  enabled: false,
  shareBac: false,
  // Données publiées (absent = partagé, comportement historique). Sans
  // historique détaillé, aucune boisson n'est publiée : alcoolémie, Comparer
  // et classement n'ont plus de données pour moi chez les autres.
  shareRatings: true,
  shareHistory: true,
  // Partage de l'alcoolémie : `bacConsent` = liste complète des données
  // acceptée (taille, naissance, fins de boisson, repas, β) ; `bacColumns` =
  // le serveur a les colonnes correspondantes (schema.sql ré-exécuté).
  bacConsent: false,
  bacColumns: false,
  // Proximité (désactivée par défaut) : `nearby` = rencontres signalées par le
  // serveur, [{ userId, at }] — jamais une position. En mémoire seulement.
  proximity: false,
  nearby: [],
  groupId: null,
  inviteCode: null,
  creatorId: null,
  // créateur du groupe (groups.created_by) | null = inconnu → tout membre peut retirer
  members: [],
  // [{ userId, displayName, shareBac, shareHistory, bacWeight, bacGender, bacHeight, bacBirthDate, bacBeta }]
  favoriteId: null,
  // userId de l'ami favori (pastille verte du header) | null
  lastPullAt: 0,
  lastLocalDrinkTs: 0,
  // instant de ma dernière boisson (cadence du pull en soirée)
  online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  syncing: false,
  error: null,
  // 'pull' | 'sync' | null (catégorie)
  errorDetail: null // message humain de la dernière erreur (diagnostic UI)
};
function _emit() {
  shareBus.bump();
}

// Traduit une erreur de transport (souvent Supabase) en message court et
// ACTIONNABLE pour l'utilisateur, et log l'erreur complète en console pour le
// debug. Les deux pièges classiques après setup : auth anonyme non activée et
// schéma SQL non exécuté (fonctions RPC absentes).
function shareErrorMessage(e) {
  try {
    console.error('[AlcoNote partage]', e);
  } catch (_) {}
  const msg = String(e && (e.message || e.error_description || e.error) || e || '').toLowerCase();
  const code = (e && (e.code || e.status)) != null ? String(e.code || e.status) : '';
  if (e && [t('ecritureImpossible'), t('lectureImpossible')].includes(e.message)) return e.message;
  if (/account required/.test(msg)) return t('connecteToiATonCompte');
  if (/could not find the function|function .*does not exist|pgrst202|schema cache/.test(msg) || code === '404') return t('executeSupabaseSchemaSqlDans');
  if (/violates row-level security|new row violates/.test(msg)) return t('rlsReExecuteSupabaseSchema');
  if (/permission denied|must be owner|insufficient privilege/.test(msg) || code === '42501') return t('droitsManquantsReExecuteSupabase');
  if (/relation .*does not exist|undefined table|pgrst205|column .*does not exist|pgrst204/.test(msg) || code === '42p01' || code === '42703') return t('tablesColonnesManquantesReExecute');
  if (/sdk supabase|chargement sdk/.test(msg)) return t('sdkSupabaseInjoignableVerifieTa');
  if (/failed to fetch|networkerror|network request failed|load failed/.test(msg)) return t('reseauIndisponibleReessaie');
  if (/invalid api key|jwt|apikey|401/.test(msg) || code === '401') return t('cleSupabaseInvalideVerifieShare');
  // Codes d'invitation : messages DISTINCTS et actionnables. « invalide » sur
  // une invitation périmée envoyait chercher une faute de frappe dans un code
  // pourtant correct (bug historique « rejoindre ne marche plus »).
  if (/expired invite/.test(msg)) return t('invitationExpireeDemandeUnNouveau');
  if (/invite exhausted/.test(msg)) return t('invitationEpuiseeDemandeUnNouveau');
  if (/invalid invite/.test(msg)) return t('codeDInvitationInvalide8');
  if (/not a member/.test(msg)) return t('tuNeFaisPasPartie');
  if (/banned from group/.test(msg)) return t('tuAsEteBanniDe');
  if (/only the group creator/.test(msg)) return t('reserveALaPersonneQui');
  if (/cannot ban yourself/.test(msg)) return t('tuNePeuxPasTe');
  if (/not authenticated|offline: identité/.test(msg)) return t('sessionDePartageARetablir');
  if (/invite/.test(msg)) return t('codeDInvitationInvalide');
  return t('echecPartageVoirLaConsole');
}

// ── helpers DB settings (écriture directe, sans bump global 'settings') ────
async function _sget(key) {
  const db = await waitForDb();
  return db ? db.getSetting(key) : null;
}
// CHOIX de l'utilisateur : une écriture ratée remonte et rien ne change, sinon
// l'ancien choix reviendrait en silence au prochain lancement.
async function _ssetChoice(key, val) {
  const db = await waitForDb();
  if (db) await db.setSetting(key, val);
}
// État interne du moteur : ratée, elle est refaite à la passe suivante.
async function _sset(key, val) {
  try {
    await _ssetChoice(key, val);
  } catch {/* cf. ci-dessus */}
}

// Index des enregistrements déjà publiés : uid → { u: updatedAt(ms), h: empreinte
// du contenu publié (sharedFingerprint), r: rating }.
// Permet de ne ré-émettre que ce qui a changé et de détecter les suppressions.
// Lecture hors du try : ratée, elle arrête la passe (refaite au prochain
// changement ou passage en arrière-plan) au lieu de passer pour un index vide,
// qui oublierait les suppressions à publier.
async function _loadPubIndex() {
  const raw = await _sget('share.pubindex');
  try {
    return JSON.parse(raw || '{}') || {};
  } catch {
    return {};
  }
}
async function _savePubIndex(idx) {
  await _sset('share.pubindex', JSON.stringify(idx));
}

// uid local → uid PARTAGÉ, pour les boissons dont l'uid local est déjà pris
// côté serveur par un AUTRE auteur (import de l'export d'un ami…). Le moteur
// n'écrit jamais dans `drinks` : la boisson garde son uid local (journal,
// sauvegarde en ligne), seul le partage publie sous l'uid de remplacement.
async function _loadUidMap() {
  const raw = await _sget('share.uidmap'); // ratée : idem _loadPubIndex
  try {
    return JSON.parse(raw || '{}') || {};
  } catch {
    return {};
  }
}
async function _saveUidMap(map) {
  await _sset('share.uidmap', JSON.stringify(map));
}
const _sharedUid = (map, localUid) => map[localUid] || localUid;

// uid locaux publiés, retraits encore en file compris (l'index les a oubliés).
const SIGNED_OUT_KEY = 'share.signedOut';
async function _publishedUids() {
  const map = await _loadUidMap();
  const localOf = Object.fromEntries(Object.entries(map).map(([local, shared]) => [shared, local]));
  const waiting = (await (await waitForDb()).getOutbox()).filter(it => it.op === 'tomb').flatMap(it => it.uids || []);
  return [...new Set([...Object.keys(await _loadPubIndex()), ...waiting.map(uid => localOf[uid] || uid)])];
}

// Carte canonique nom→note (comme RatingsProvider, mais one-shot).
async function _ratingsMap(db) {
  const out = {};
  for (const r of await db.getAllRatings()) {
    const k = ratingKey(r.drinkName);
    const t = +r.updatedAt || 0;
    if (out[k] == null || t >= (out[k]._t || 0)) out[k] = {
      v: r.rating,
      _t: t
    };
  }
  const flat = {};
  for (const k in out) flat[k] = out[k].v;
  return flat;
}

// Ce qui façonne la courbe d'alcoolémie en plus de la boisson : son heure de
// fin (null = en cours, absente = ancienne entrée) et les repas qui peuvent
// ralentir son absorption (heure et type, rien d'autre ; un repas pris loin de
// toute boisson ne part jamais). `meals` : [{ type, at (ms) }].
// Estomac vide au bout de 8 h même après un repas ; 12 h couvrent aussi la
// prévision d'une longue soirée encore en cours.
const MEALS_AFTER_DRINK_H = 12;
function drinkBacExtras(d, meals) {
  const start = new Date(`${d.date}T${d.time}`).getTime();
  const end = isDrinkInProgress(d) ? start + DRINK_MAX_OPEN_H * 3600_000 : drinkEndTs(d, start);
  return {
    endedAt: d.endedAt,
    meals: (meals || []).filter(m => m.at + MEAL_EFFECT_H * 3600_000 > start && m.at < end + MEALS_AFTER_DRINK_H * 3600_000)
  };
}
function publishableMeals(events) {
  return (events || []).filter(e => e && (e.type === 'meal' || e.type === 'snack')).map(e => ({
    type: e.type,
    at: eventTs(e)
  })).filter(m => Number.isFinite(m.at)).sort((a, b) => a.at - b.at || (a.type < b.type ? -1 : 1));
}

// Boisson locale → enregistrement partagé minimisé (sans GPS / barcode).
// `extras` (drinkBacExtras) : seulement si je partage mon alcoolémie.
function localDrinkToShared(d, rating, extras = null) {
  return {
    ...extras,
    uid: d.uid,
    groupId: shareState.groupId,
    authorId: shareState.userId,
    tsUtc: tsFromDateTime(d.date, d.time),
    date: d.date,
    time: d.time,
    name: d.name,
    quantity: d.quantity,
    unit: d.unit,
    quantityInCL: d.quantityInCL,
    alcoholContent: d.alcoholContent || 0,
    category: d.category || 'Autre',
    rating: rating || 0,
    // Watermark d'ENVOI, jamais le updatedAt du drink : au re-join, la
    // republication du back-catalog doit dépasser le cursor `updated_at`
    // des autres membres — des timestamps anciens la rendraient invisible
    // à leur pull incrémental pour toujours. La détection de delta locale
    // reste basée sur drink.updatedAt (share.pubindex), et les tombstones
    // posent déjà Date.now() : même convention partout.
    updatedAt: Date.now(),
    deleted: false
  };
}

// Empreinte du CONTENU publié d'une boisson (pur, testable) : tout ce que
// `localDrinkToShared` envoie et qui change le calcul chez les amis. La
// détection de delta de `reconcile` compare cette empreinte, PAS
// `drink.updatedAt` seul : le hook Dexie `updating` ne posait pas updatedAt
// (bug corrigé dans js/database.js), si bien qu'une correction (20 EcoCup →
// 20 cL) n'était JAMAIS republiée — le taux énorme restait chez les amis.
// Comparer le contenu rend le moteur auto-réparateur : toute boisson dont la
// version publiée diffère (ou dont l'index ne connaît pas l'empreinte) part
// au prochain reconcile.
// Sans fin ni repas, l'empreinte est celle d'avant leur publication : une mise
// à jour de l'app ne republie que les boissons concernées, pas tout le journal.
function sharedFingerprint(d, extras = null) {
  if (!d) return '';
  const base = [d.date, d.time, d.name, d.quantity, d.unit, d.quantityInCL, d.alcoholContent || 0, d.category || 'Autre'].map(v => v == null ? '' : String(v)).join('\u001f');
  if (!extras || extras.endedAt === undefined && !extras.meals.length) return base;
  return base + '\u001f' + JSON.stringify([extras.endedAt === undefined ? '' : extras.endedAt, extras.meals.map(m => [m.type, m.at])]);
}

// Faut-il (re)publier cette boisson ? (pur) — `prev` = entrée de pubindex.
function sharedNeedsPublish(prev, fingerprint, rating) {
  return !prev || prev.h !== fingerprint || prev.r !== rating;
}

// Tombstone (pur) : le serveur ne garde que l'identité de la ligne (uid,
// groupe, auteur) et le drapeau `deleted` — ni nom, ni quantité, ni date, ni
// note. Une suppression ou un retrait d'historique ne laisse donc aucun
// contenu côté serveur.
const TOMBSTONE_CLEARED = ['tsUtc', 'date', 'time', 'name', 'quantity', 'unit', 'quantityInCL', 'alcoholContent', 'category', 'rating', 'endedAt', 'meals'];
function scrubTombstone(r, now = Date.now()) {
  const out = {
    ...r,
    deleted: true,
    updatedAt: now
  };
  for (const k of TOMBSTONE_CLEARED) out[k] = null;
  return out;
}
function scrubTombstoneRow(now, bacColumns = false) {
  return {
    deleted: true,
    updated_at: now,
    ts_utc: null,
    date: null,
    time: null,
    name: null,
    quantity: null,
    unit: null,
    quantity_in_cl: null,
    alcohol_content: null,
    category: null,
    rating: null,
    ...(bacColumns ? {
      ended_at: null,
      meals: null
    } : null)
  };
}

// ── Lignes Supabase ↔ enregistrements (purs) ──────────────────────────────
// `ended_at` : ms ; 0 = boisson en cours ; NULL = heure de fin inconnue ou non
// partagée. `bacColumns` faux : le serveur n'a pas ces colonnes, on ne les
// nomme pas (PostgREST refuserait tout le lot).
function sharedDrinkToRow(r, bacColumns = false) {
  return {
    uid: r.uid,
    group_id: r.groupId,
    author_id: r.authorId,
    ts_utc: r.tsUtc,
    date: r.date,
    time: r.time,
    name: r.name,
    quantity: r.quantity,
    unit: r.unit,
    quantity_in_cl: r.quantityInCL,
    alcohol_content: r.alcoholContent,
    category: r.category,
    rating: r.rating,
    updated_at: r.updatedAt,
    deleted: false,
    ...(bacColumns ? {
      ended_at: r.endedAt === undefined ? null : r.endedAt === null ? 0 : Date.parse(r.endedAt) || null,
      meals: r.meals && r.meals.length ? r.meals : null
    } : null)
  };
}
function rowToSharedDrink(r) {
  const out = {
    uid: r.uid,
    groupId: r.group_id,
    authorId: r.author_id,
    tsUtc: r.ts_utc,
    date: r.date,
    time: r.time,
    name: r.name,
    quantity: r.quantity,
    unit: r.unit,
    quantityInCL: r.quantity_in_cl,
    alcoholContent: r.alcohol_content,
    category: r.category,
    rating: r.rating,
    updatedAt: r.updated_at,
    deleted: !!r.deleted
  };
  if (r.ended_at === 0) out.endedAt = null;else {
    const end = new Date(Number(r.ended_at));
    if (end > 0) out.endedAt = end.toISOString(); // aberrante (Invalid Date) : inconnue
  }
  if (Array.isArray(r.meals)) out.meals = r.meals;
  return out;
}

// ── Alcoolémie d'un ami ───────────────────────────────────────────────────
// Repas reçus avec les boissons, sans doublon. Même référence tant que le
// tableau de boissons ne change pas (clé du cache des sessions).
const _mealsOf = new WeakMap();
function sharedMeals(drinks) {
  if (!drinks || !drinks.length) return EMPTY_POOL;
  let out = _mealsOf.get(drinks);
  if (!out) {
    const seen = new Map();
    for (const d of drinks) {
      for (const m of Array.isArray(d.meals) ? d.meals : []) {
        if (m && (m.type === 'meal' || m.type === 'snack') && Number.isFinite(m.at)) seen.set(`${m.type}|${m.at}`, {
          type: m.type,
          at: m.at
        });
      }
    }
    out = [...seen.values()];
    _mealsOf.set(drinks, out);
  }
  return out;
}
// Profil publié → réglages lus par le moteur (mêmes clés que les miens).
function memberSettings(m) {
  const s = m || {};
  return {
    userWeight: s.bacWeight != null ? s.bacWeight : undefined,
    userGender: s.bacGender || undefined,
    userHeight: s.bacHeight != null ? s.bacHeight : undefined,
    userBirthDate: s.bacBirthDate || undefined
  };
}
// SEULE façon de calculer le taux d'un ami : { weight, gender, opts } avec
// tout ce que son propre téléphone utilise.
function memberBac(m, drinks) {
  const s = memberSettings(m);
  return {
    ...widmarkParams(s),
    opts: bacOptsFromSettings(s, sharedMeals(drinks), m && m.bacBeta ? {
      beta: m.bacBeta
    } : null)
  };
}
// Clé d'un membre pour les mémos : change dès que son taux peut changer.
function memberBacKey(m) {
  return [m.userId, m.shareBac ? 1 : 0, m.bacWeight, m.bacGender, m.bacHeight, m.bacBirthDate, m.bacBeta].map(v => v || '').join(':');
}

// ── Pagination du pull ────────────────────────────────────────────────────
// Clé de tri d'une ligne partagée : (updated_at, uid). Paginer sur
// `updated_at > curseur` seul PERDAIT des lignes : une republication pose le
// MÊME updated_at sur des centaines de boissons, et la page suivante (gt)
// sautait toutes celles de même horodatage restées au-delà des 1000
// premières — dont, parfois, les verres du soir (le BAC vu par les amis
// différait alors du mien). La suite d'une page reprend APRÈS la dernière
// clé vue (keyset), égalités comprises.
function _byPullKey(a, b) {
  const d = (a.updatedAt || 0) - (b.updatedAt || 0);
  if (d) return d;
  return a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0;
}
function _afterKey(r, ts, afterUid) {
  const t = r.updatedAt || 0;
  if (t > ts) return true;
  return afterUid != null && t === ts && r.uid > afterUid;
}
// Filtre PostgREST équivalent. Un uid hors alphabet sûr (jamais produit par
// genUid) retombe sur le filtre simple plutôt que de casser la requête.
const SAFE_UID_RE = /^[A-Za-z0-9_-]+$/;
function _drinksPage(q, cursor, afterUid) {
  const ts = Math.max(0, Math.floor(Number(cursor) || 0));
  if (afterUid && SAFE_UID_RE.test(afterUid)) {
    return q.or(`updated_at.gt.${ts},and(updated_at.eq.${ts},uid.gt.${afterUid})`);
  }
  return q.gt('updated_at', ts);
}
// Recouvrement du pull incrémental : chaque pull relit les lignes des 10
// dernières minutes AVANT le curseur. Le curseur est un horodatage posé par
// l'APPAREIL qui publie (ou par le serveur, trigger de supabase/schema.sql) :
// une horloge de téléphone en retard, ou un envoi lent qui se termine après
// un pull plus récent, laissait sa boisson SOUS le curseur des autres —
// invisible à jamais, et le taux d'alcoolémie affiché chez les amis restait
// faux. Les upserts par uid rendent la relecture idempotente (coût : les
// quelques lignes des 10 dernières minutes).
const PULL_OVERLAP_MS = 10 * 60 * 1000;

// ════════════════════════════════════════════════════════════════════════
//  Transports
// ════════════════════════════════════════════════════════════════════════

// ── Comptes : API d'authentification des transports ─────────────────────
// Consommée par le moteur de compte (account.jsx). Utilisateur normalisé :
// { userId, email, provider, anonymous }. `anonymous` = ancienne identité
// de partage sans compte (à lier à un vrai compte, cf. start_account_link).
function authUserFromSupabase(u) {
  if (!u || !u.id) return null;
  return {
    userId: u.id,
    email: u.email || null,
    anonymous: !!u.is_anonymous,
    provider: u.app_metadata && u.app_metadata.provider || null
  };
}
function supabaseAccountApi(ensureClient) {
  const back = () => location.origin + location.pathname;
  const must = ({
    data,
    error
  }) => {
    if (error) throw error;
    return data;
  };
  const me = async sb => {
    const {
      data
    } = await sb.auth.getSession();
    const u = data && data.session && data.session.user;
    if (!u) throw new Error('not authenticated');
    return u.id;
  };
  return {
    async session() {
      const sb = await ensureClient();
      const {
        data
      } = await sb.auth.getSession();
      return authUserFromSupabase(data && data.session && data.session.user);
    },
    // Redirige vers le fournisseur : la page part, la session revient dans
    // l'URL au retour (traitée par le SDK, cf. initAccount).
    async signInOAuth(provider) {
      const sb = await ensureClient();
      must(await sb.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: back()
        }
      }));
      return {
        redirected: true
      };
    },
    async signInPassword(email, password) {
      const sb = await ensureClient();
      return authUserFromSupabase(must(await sb.auth.signInWithPassword({
        email,
        password
      })).user);
    },
    // Sans session au retour : le projet exige la confirmation de l'e-mail.
    async signUp(email, password) {
      const sb = await ensureClient();
      const data = must(await sb.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: back()
        }
      }));
      return {
        user: authUserFromSupabase(data.user),
        needsConfirm: !data.session
      };
    },
    async resetPassword(email) {
      const sb = await ensureClient();
      must(await sb.auth.resetPasswordForEmail(email, {
        redirectTo: back()
      }));
    },
    async updatePassword(password) {
      const sb = await ensureClient();
      must(await sb.auth.updateUser({
        password
      }));
    },
    async signOut() {
      const sb = await ensureClient();
      await sb.auth.signOut({
        scope: 'local'
      });
    },
    async startLink(ticket) {
      const sb = await ensureClient();
      must(await sb.rpc('start_account_link', {
        p_ticket: ticket
      }));
    },
    async finishLink(ticket) {
      const sb = await ensureClient();
      return parseGroupsResult(must(await sb.rpc('finish_account_link', {
        p_ticket: ticket
      })));
    },
    async myGroups() {
      const sb = await ensureClient();
      return parseGroupsResult(must(await sb.rpc('my_groups')));
    },
    async deleteAccount() {
      const sb = await ensureClient();
      must(await sb.rpc('delete_my_account'));
      await sb.auth.signOut({
        scope: 'local'
      });
    },
    async backupMeta() {
      const sb = await ensureClient();
      const row = must(await sb.from('personal_backups').select('drinks, updated_at').maybeSingle());
      return row ? {
        drinks: row.drinks || 0,
        updatedAt: Date.parse(row.updated_at) || 0
      } : null;
    },
    async pullBackup() {
      const sb = await ensureClient();
      const row = must(await sb.from('personal_backups').select('data, drinks, updated_at').maybeSingle());
      return row ? {
        data: row.data,
        drinks: row.drinks || 0,
        updatedAt: Date.parse(row.updated_at) || 0
      } : null;
    },
    async pushBackup(data, drinks) {
      const sb = await ensureClient();
      const user_id = await me(sb);
      must(await sb.from('personal_backups').upsert({
        user_id,
        data,
        drinks
      }, {
        onConflict: 'user_id'
      }));
    },
    // Sauvegarde différentielle (cahier v4 § 6) : un enregistrement par ligne.
    async pushRecords(rows) {
      const sb = await ensureClient();
      const user_id = await me(sb);
      must(await sb.from('personal_backup_records').upsert(rows.map(r => ({
        user_id,
        ...r
      })), {
        onConflict: 'user_id,kind,uid'
      }));
    },
    // Pages de 1000 (limite PostgREST), suppressions exclues.
    async pullRecords({
      withPayload = true
    } = {}) {
      const sb = await ensureClient();
      const cols = withPayload ? 'kind, uid, payload, hash, deleted' : 'kind, uid, hash, deleted';
      const out = [];
      for (let from = 0;; from += 1000) {
        const page = must(await sb.from('personal_backup_records').select(cols).eq('deleted', false).order('kind').order('uid').range(from, from + 999)) || [];
        out.push(...page);
        if (page.length < 1000) break;
      }
      return out;
    },
    async recordsSummary() {
      const sb = await ensureClient();
      return must(await sb.rpc('backup_summary')) || null;
    }
  };
}

// Miroir local de l'API ci-dessus (développement, tests) : comptes, liens et
// sauvegardes dans localStorage. La session courante = `alconote.mock.uid`
// (+ `alconote.mock.session` pour un vrai compte, absent = anonyme).
function mockAccountApi(read, write) {
  const get = (k, d) => {
    try {
      return JSON.parse(localStorage.getItem(k) || 'null') || d;
    } catch (e) {
      return d;
    }
  };
  const put = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {}
  };
  const ACC = 'alconote.mock.accounts',
    SES = 'alconote.mock.session';
  const BK = 'alconote.mock.backups',
    LK = 'alconote.mock.links',
    RK = 'alconote.mock.records';
  const uid = () => localStorage.getItem('alconote.mock.uid');
  function login(key, email, provider, password) {
    const accs = get(ACC, {});
    if (!accs[key]) accs[key] = {
      uid: _uid(),
      email,
      provider,
      password
    };
    put(ACC, accs);
    localStorage.setItem('alconote.mock.uid', accs[key].uid);
    put(SES, {
      email,
      provider,
      key
    });
    return {
      userId: accs[key].uid,
      email,
      provider,
      anonymous: false
    };
  }
  const api = {
    async session() {
      const id = uid();
      if (!id) return null;
      const ses = get(SES, null);
      return {
        userId: id,
        email: ses ? ses.email : null,
        provider: ses ? ses.provider : null,
        anonymous: !ses
      };
    },
    async signInOAuth(provider) {
      return {
        redirected: false,
        user: login(`${provider}:demo`, `demo@${provider}.test`, provider)
      };
    },
    async signInPassword(email, password) {
      const a = get(ACC, {})[String(email).toLowerCase()];
      if (!a || a.password !== password) throw new Error('Invalid login credentials');
      return login(String(email).toLowerCase(), a.email, 'email', password);
    },
    async signUp(email, password) {
      const key = String(email).toLowerCase();
      if (get(ACC, {})[key]) throw new Error('User already registered');
      if (String(password).length < 6) throw new Error('Password should be at least 6 characters');
      return {
        user: login(key, email, 'email', password),
        needsConfirm: false
      };
    },
    async resetPassword() {},
    async updatePassword(password) {
      const ses = get(SES, null);
      const accs = get(ACC, {});
      if (ses && accs[ses.key]) {
        accs[ses.key].password = password;
        put(ACC, accs);
      }
    },
    async signOut() {
      localStorage.removeItem('alconote.mock.uid');
      localStorage.removeItem(SES);
    },
    async startLink(ticket) {
      const s = await api.session();
      if (!s) throw new Error('not authenticated');
      if (!s.anonymous) throw new Error('already an account');
      put(LK, {
        ...get(LK, {}),
        [ticket]: s.userId
      });
    },
    // Miroir de merge_user : rôle de créateur, membre et boissons passent au compte.
    async finishLink(ticket) {
      const links = get(LK, {});
      const anon = links[ticket];
      const id = uid();
      delete links[ticket];
      put(LK, links);
      if (!anon) throw new Error('invalid ticket');
      const srv = read();
      if (srv && anon !== id) {
        if (srv.creatorId === anon) srv.creatorId = id;
        srv.uids = (srv.uids || []).map(u => u === anon ? id : u);
        srv.mine = (srv.mine || []).map(r => r.authorId === anon ? {
          ...r,
          authorId: id
        } : r);
        write(srv);
      }
      return api.myGroups();
    },
    async myGroups() {
      const srv = read();
      return srv && !srv.kickedSelf && (srv.uids || []).includes(uid()) ? [{
        groupId: srv.groupId,
        createdBy: srv.creatorId || null,
        inviteCode: srv.inviteCode || null,
        displayName: '',
        shareBac: false
      }] : [];
    },
    async deleteAccount() {
      const ses = get(SES, null);
      const accs = get(ACC, {});
      const bk = get(BK, {});
      delete bk[uid()];
      put(BK, bk);
      const rk = get(RK, {});
      delete rk[uid()];
      put(RK, rk);
      if (ses) {
        delete accs[ses.key];
        put(ACC, accs);
      }
      await api.signOut();
    },
    async backupMeta() {
      const b = get(BK, {})[uid()];
      return b ? {
        drinks: b.drinks,
        updatedAt: b.updatedAt
      } : null;
    },
    async pullBackup() {
      return get(BK, {})[uid()] || null;
    },
    // Miroir de personal_backup_records / backup_summary().
    async pushRecords(rows) {
      if (!get(SES, null)) throw new Error('new row violates row-level security policy');
      const all = get(RK, {});
      const mine = all[uid()] || {};
      const at = new Date().toISOString();
      for (const r of rows) {
        if (r.payload && JSON.stringify(r.payload).length > 16 * 1024) throw new Error('personal_backup_records_size');
        mine[`${r.kind}|${r.uid}`] = {
          ...r,
          updatedAt: at
        };
      }
      all[uid()] = mine;
      put(RK, all);
    },
    async pullRecords({
      withPayload = true
    } = {}) {
      return Object.values(get(RK, {})[uid()] || {}).filter(r => !r.deleted).map(r => withPayload ? r : {
        kind: r.kind,
        uid: r.uid,
        hash: r.hash,
        deleted: r.deleted
      });
    },
    async recordsSummary() {
      const rows = Object.values(get(RK, {})[uid()] || {});
      if (!rows.length) return {
        complete: false,
        updatedAt: null,
        kinds: {}
      };
      const live = rows.filter(r => !r.deleted);
      return {
        complete: live.some(r => r.kind === 'setting' && r.uid === '__complete'),
        updatedAt: rows.map(r => r.updatedAt).sort().pop(),
        kinds: backupSummaryOf(live)
      };
    },
    async pushBackup(data, drinks) {
      if (!get(SES, null)) throw new Error('new row violates row-level security policy');
      put(BK, {
        ...get(BK, {}),
        [uid()]: {
          data,
          drinks,
          updatedAt: Date.now()
        }
      });
    }
  };
  return api;
}

// Mock : « serveur » en localStorage. Sur un seul navigateur il ne synchronise
// pas réellement entre appareils, mais il SEED des amis fictifs pour développer
// et tester l'onglet Amis (liste, pastilles BAC live, vue stats d'un ami).
function MockShareTransport() {
  const KEY = 'alconote.mock.server';
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || 'null');
    } catch {
      return null;
    }
  };
  const write = v => {
    try {
      localStorage.setItem(KEY, JSON.stringify(v));
    } catch {}
  };
  function seed(groupId) {
    const now = Date.now();
    const min = 60000,
      hr = 3600000,
      day = 24 * hr;
    let n = 0;
    const mk = (author, name, qty, unit, cl, abv, cat, rating, ms) => {
      const d = new Date(ms);
      return {
        uid: `mock-${author}-${ms}-${(n++).toString(36)}`,
        groupId,
        authorId: author,
        tsUtc: ms,
        date: localDate(d),
        time: localTime(d),
        name,
        quantity: qty,
        unit,
        quantityInCL: cl,
        alcoholContent: abv,
        category: cat,
        rating,
        updatedAt: ms,
        deleted: false
      };
    };
    // i18n-ignore-start : données fictives du transport mock (noms propres)
    const lea = [mk('mock-lea', 'La Chouffe', 33, 'cL', 33, 8, 'Bière', 5, now - 35 * min), mk('mock-lea', 'La Chouffe', 33, 'cL', 33, 8, 'Bière', 5, now - 75 * min), mk('mock-lea', 'Spritz', 1, 'EcoCup', 25, 11, 'Cocktail', 4, now - 2 * hr - 20 * min), mk('mock-lea', 'Côtes du Rhône', 12, 'cL', 12, 13, 'Vin', 4, now - 2 * day), mk('mock-lea', 'Mojito', 1, 'EcoCup', 25, 10, 'Cocktail', 3, now - 5 * day), mk('mock-lea', 'La Chouffe', 33, 'cL', 33, 8, 'Bière', 5, now - 6 * day - 2 * hr)];
    const tom = [mk('mock-tom', 'IPA Brewdog', 50, 'cL', 50, 6.5, 'Bière', 4, now - 18 * min), mk('mock-tom', 'Whisky', 4, 'cL', 4, 40, 'Spiritueux', 5, now - 3 * hr), mk('mock-tom', 'IPA Brewdog', 50, 'cL', 50, 6.5, 'Bière', 4, now - 1 * day - 1 * hr), mk('mock-tom', 'Heineken', 25, 'cL', 25, 5, 'Bière', 2, now - 4 * day), mk('mock-tom', 'Rhum', 4, 'cL', 4, 40, 'Spiritueux', 3, now - 8 * day)];
    return {
      groupId,
      members: [{
        userId: 'mock-lea',
        displayName: 'Léa',
        shareBac: true,
        bacWeight: 62,
        bacGender: 'female',
        bacBeta: 100
      }, {
        userId: 'mock-tom',
        displayName: 'Tom',
        shareBac: false,
        bacWeight: null,
        bacGender: null
      }],
      // i18n-ignore-end
      drinks: [...lea, ...tom],
      mine: [],
      // Code d'invitation du « serveur » mock : mémorisé pour qu'ensureInvite
      // rende toujours un code (comme la RPC ensure_invite réelle).
      inviteCode: _inviteCode(),
      // Renseigné par createGroup (moi) / laissé null par joinGroup (groupe
      // de démo au créateur inconnu → tout membre peut retirer).
      creatorId: null,
      // Posé par removeMember(moi) : le prochain pull ne me liste plus →
      // le moteur détecte l'exclusion (même signal que Supabase/RLS).
      kickedSelf: false,
      // Miroir de group_bans : [{ userId, displayName, bannedAt }].
      bans: []
    };
  }
  return {
    kind: 'mock',
    // Session = `alconote.mock.uid` (posée par la connexion mock, cf.
    // mockAccountApi). Sans session : compte requis, comme Supabase.
    async ensureIdentity() {
      const id = localStorage.getItem('alconote.mock.uid');
      if (!id) throw new Error('account required');
      return {
        userId: id
      };
    },
    async setProfile(p) {
      // Miroir de shared_profiles : ce que le groupe voit de moi.
      const srv = read();
      if (!srv) return;
      srv.myProfile = {
        shareBac: !!p.shareBac,
        shareHistory: p.shareHistory !== false,
        shareRatings: p.shareRatings !== false,
        bacWeight: p.bacWeight,
        bacGender: p.bacGender,
        bacHeight: p.bacHeight,
        bacBirthDate: p.bacBirthDate,
        bacBeta: p.bacBeta
      };
      srv.shareEnabled = p.shareEnabled !== false;
      write(srv);
    },
    async myProfile() {
      const srv = read();
      return srv && srv.myProfile ? {
        ...srv.myProfile,
        shareEnabled: srv.shareEnabled
      } : null;
    },
    async stopSharing() {
      const srv = read();
      if (srv) {
        srv.shareEnabled = false;
        write(srv);
      }
    },
    async createGroup() {
      const groupId = 'grp-' + _uid().slice(0, 8);
      const srv = seed(groupId);
      srv.creatorId = shareState.userId; // je suis le créateur du groupe mock
      srv.uids = [shareState.userId]; // miroir de group_members (my_groups)
      write(srv);
      return {
        groupId,
        inviteCode: srv.inviteCode
      };
    },
    // Le mock accepte DÉLIBÉRÉMENT n'importe quel code : c'est un fixture de
    // développement (amis fictifs Léa/Tom), pas une barrière de sécurité — la
    // validation réelle vit dans la RPC join_group (supabase/schema.sql). Il
    // mémorise en revanche le code fourni, pour qu'ensureInvite le rende.
    async joinGroup(code) {
      // En mock on (re)seed le même groupe de démonstration (créateur inconnu).
      let srv = read();
      if (!srv) {
        srv = seed('grp-demo');
      }
      srv.kickedSelf = false; // revenir dans le groupe ré-active ma membership
      srv.uids = [...new Set([...(srv.uids || []), shareState.userId])];
      srv.inviteCode = formatInviteCode(code) || srv.inviteCode || _inviteCode();
      write(srv);
      return {
        groupId: srv.groupId,
        inviteCode: srv.inviteCode
      };
    },
    async ensureInvite() {
      const srv = read();
      if (!srv) return {
        inviteCode: null
      };
      if (!srv.inviteCode) {
        srv.inviteCode = _inviteCode();
        write(srv);
      }
      return {
        groupId: srv.groupId,
        inviteCode: srv.inviteCode
      };
    },
    async leaveGroup() {
      try {
        localStorage.removeItem(KEY);
      } catch {}
    },
    // Miroir du RPC remove_member : purge serveur du retiré (drinks +
    // membership). Se retirer soi-même = être exclu (kickedSelf).
    async removeMember(_groupId, userId) {
      const srv = read();
      if (!srv) return;
      if (userId === shareState.userId) {
        srv.kickedSelf = true;
        srv.mine = [];
      } else {
        srv.members = srv.members.filter(m => m.userId !== userId);
        srv.drinks = srv.drinks.filter(d => d.authorId !== userId);
      }
      write(srv);
    },
    // Miroir de ban_member : expulsion + ban + NOUVEAU code d'invitation.
    async banMember(groupId, userId) {
      const srv = read();
      if (!srv) return {
        inviteCode: null
      };
      const m = srv.members.find(mm => mm.userId === userId);
      srv.bans = (srv.bans || []).filter(b => b.userId !== userId);
      srv.bans.unshift({
        userId,
        displayName: m && m.displayName || null,
        bannedAt: new Date().toISOString()
      });
      srv.inviteCode = _inviteCode();
      write(srv);
      await this.removeMember(groupId, userId);
      return {
        groupId,
        inviteCode: srv.inviteCode
      };
    },
    async unbanMember(_groupId, userId) {
      const srv = read();
      if (!srv) return;
      srv.bans = (srv.bans || []).filter(b => b.userId !== userId);
      write(srv);
    },
    async listBans() {
      const srv = read();
      return srv && srv.bans || [];
    },
    async pushUpserts(records) {
      const srv = read();
      if (!srv) return;
      const byUid = new Map(srv.mine.map(r => [r.uid, r]));
      for (const r of records) byUid.set(r.uid, r);
      srv.mine = [...byUid.values()];
      write(srv);
    },
    async listMyUids(groupId) {
      const srv = read();
      if (!srv) return [];
      return srv.mine.filter(r => !r.deleted && (!r.groupId || r.groupId === groupId)).map(r => r.uid);
    },
    async pushTombstones(uids) {
      const srv = read();
      if (!srv) return;
      const set = new Set(uids);
      srv.mine = srv.mine.map(r => set.has(r.uid) ? scrubTombstone(r) : r);
      write(srv);
    },
    async pullSince(cursor, {
      withMeta = true,
      afterUid = null
    } = {}) {
      const srv = read();
      if (!srv) {
        return {
          drinks: [],
          profiles: [],
          members: withMeta ? [] : undefined,
          creatorId: withMeta ? null : undefined,
          authUserId: shareState.userId,
          cursor: cursor || 0,
          error: null
        };
      }
      // Même pagination « keyset » que Supabase : (updated_at, uid) croissants,
      // pages de 1000.
      const all = [...srv.drinks, ...srv.mine];
      const fresh = all.filter(r => _afterKey(r, cursor || 0, afterUid)).sort(_byPullKey).slice(0, 1000);
      const newCursor = fresh.reduce((m, r) => Math.max(m, r.updatedAt || 0), cursor || 0);
      // Comme Supabase (group_members contient ma row), la liste inclut MOI —
      // sauf si j'ai été retiré : le moteur s'appuie sur cette absence pour
      // détecter l'exclusion.
      const selfRow = srv.kickedSelf ? [] : [{
        userId: shareState.userId,
        displayName: shareState.displayName || '',
        shareBac: effectiveShareBac(),
        shareHistory: shareState.shareHistory,
        bacWeight: null,
        bacGender: null,
        ...(srv.myProfile || {})
      }];
      const members = [...srv.members, ...selfRow];
      return {
        drinks: fresh,
        profiles: members,
        members: withMeta ? members : undefined,
        creatorId: withMeta ? srv.creatorId || null : undefined,
        inviteCode: withMeta ? srv.inviteCode || null : undefined,
        authUserId: shareState.userId,
        cursor: newCursor,
        bacColumns: true,
        error: null
      };
    },
    ...mockAccountApi(read, write),
    async touchMember() {/* no-op en mock */},
    // Mock : Léa est toujours au même endroit que moi.
    async nearby(_groupId, pos) {
      const srv = read();
      if (!srv) return [];
      if (pos) {
        srv.nearby = [{
          userId: 'mock-lea',
          at: Date.now()
        }];
        write(srv);
      }
      return srv.nearby || [];
    },
    async nearbyStop() {
      const srv = read();
      if (srv) {
        srv.nearby = [];
        write(srv);
      }
    }
  };
}

// Charge le SDK Supabase à la demande (zéro coût en mode mock). Hébergé avec
// l'app (2.121.0) : ce script voit tout le journal, sa version se choisit ici.
let _sdkPromise = null;
function ensureSupabaseSdk() {
  if (window.supabase && window.supabase.createClient) return Promise.resolve();
  if (_sdkPromise) return _sdkPromise;
  _sdkPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'assets/vendor/supabase.js';
    s.async = true;
    const timer = setTimeout(fail, 20000);
    function fail() {
      clearTimeout(timer);
      s.onload = s.onerror = null;
      s.remove();
      _sdkPromise = null;
      reject(new Error(t('chargementSdkSupabaseEchoue')));
    }
    s.onload = () => {
      if (!window.supabase?.createClient) return fail();
      clearTimeout(timer);
      resolve();
    };
    s.onerror = fail;
    document.head.appendChild(s);
  });
  return _sdkPromise;
}

// Supabase : REST/PostgREST + auth anonyme via le SDK officiel (chargé à la
// demande). N'active PAS le Realtime — on reste en pull (sobriété batterie).
// fetch borné pour le SDK Supabase : sur un wifi mourant une requête peut
// pendre une minute — le pull en vol bloquait alors « Rafraîchir » et les
// retries. Au-delà du délai on abandonne ; le moteur réessaie (backoff).
const SHARE_FETCH_TIMEOUT_MS = 20000;
function _timedFetch(input, init = {}) {
  if (typeof AbortController === 'undefined') return fetch(input, init);
  const ctrl = new AbortController();
  const outer = init.signal;
  const abort = () => ctrl.abort();
  if (outer) {
    if (outer.aborted) ctrl.abort();else outer.addEventListener('abort', abort, {
      once: true
    });
  }
  const t = setTimeout(() => ctrl.abort(), SHARE_FETCH_TIMEOUT_MS);
  return fetch(input, {
    ...init,
    signal: ctrl.signal
  }).finally(() => {
    clearTimeout(t);
    outer?.removeEventListener('abort', abort);
  });
}
const PUSH_BATCH = 500,
  TOMB_BATCH = 100;
function SupabaseShareTransport(cfg) {
  let client = null;
  async function ensureClient() {
    if (!client) {
      await ensureSupabaseSdk();
      client = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true
        },
        global: {
          fetch: _timedFetch
        }
      });
    }
    return client;
  }
  return {
    kind: 'supabase',
    async stopRefresh() {
      if (client) await client.auth.stopAutoRefresh();
    },
    async ensureIdentity() {
      const sb = await ensureClient();
      const {
        data
      } = await sb.auth.getSession();
      if (data && data.session && data.session.user) return {
        userId: data.session.user.id
      };
      // Aucune session : le partage exige un compte (connexion dans
      // Paramètres › Compte). Plus de compte anonyme créé en silence.
      throw new Error('account required');
    },
    async setProfile(p) {
      const sb = await ensureClient();
      const row = {
        user_id: p.userId,
        group_id: p.groupId,
        display_name: p.displayName,
        share_enabled: p.shareEnabled,
        share_bac: p.shareBac,
        bac_weight: p.bacWeight,
        bac_gender: p.bacGender,
        share_history: p.shareHistory !== false,
        share_ratings: p.shareRatings !== false,
        updated_at: Date.now(),
        ...(shareState.bacColumns ? {
          bac_height: p.bacHeight,
          bac_birth_date: p.bacBirthDate,
          bac_beta: p.bacBeta
        } : null)
      };
      const send = () => sb.from('shared_profiles').upsert(row, {
        onConflict: 'user_id,group_id'
      });
      let {
        error
      } = await send();
      // Backend pas encore migré (colonne absente, PGRST204, une par réponse) :
      // on publie le reste du profil plutôt que rien.
      for (const col of ['share_ratings', 'share_history']) {
        if (error && (error.message || '').includes(col)) {
          delete row[col];
          ({
            error
          } = await send());
        }
      }
      if (error) throw error;
    },
    // Ma ligne dans ce groupe (null = jamais publiée).
    async myProfile(groupId, userId) {
      const sb = await ensureClient();
      const {
        data,
        error
      } = await sb.from('shared_profiles').select('*').eq('group_id', groupId).eq('user_id', userId).maybeSingle();
      if (error) throw error;
      return data && {
        shareEnabled: data.share_enabled !== false,
        shareHistory: data.share_history !== false,
        shareRatings: data.share_ratings !== false
      };
    },
    async stopSharing(groupId) {
      const sb = await ensureClient();
      const {
        error
      } = await sb.from('shared_profiles').update({
        share_enabled: false,
        updated_at: Date.now()
      }).eq('group_id', groupId).eq('user_id', shareState.userId);
      if (error) throw error;
    },
    async createGroup() {
      const sb = await ensureClient();
      const {
        data,
        error
      } = await sb.rpc('create_group');
      if (error) throw error;
      return {
        groupId: data.group_id,
        inviteCode: data.invite_code
      };
    },
    async joinGroup(code) {
      const sb = await ensureClient();
      // Le code part sous sa forme TRANSMISSIBLE (XXXX-XXXX) : c'est celle
      // stockée dans `invites.token`, donc la seule qu'un backend pas encore
      // migré (comparaison brute `token = upper(...)`) sait reconnaître. Un
      // backend à jour re-normalise de toute façon les deux côtés.
      const {
        data,
        error
      } = await sb.rpc('join_group', {
        invite_token: formatInviteCode(code)
      });
      if (error) throw error;
      return {
        groupId: data.group_id,
        inviteCode: data.invite_code || code
      };
    },
    // Code d'invitation courant du groupe (créé côté serveur s'il n'en existe
    // plus de valide). Un backend pas encore migré ne connaît pas cette RPC :
    // l'appelant traite l'échec comme « pas de code », sans casser le partage.
    async ensureInvite(groupId) {
      const sb = await ensureClient();
      const {
        data,
        error
      } = await sb.rpc('ensure_invite', {
        p_group_id: groupId
      });
      if (error) throw error;
      return {
        groupId: data.group_id,
        inviteCode: data.invite_code
      };
    },
    async leaveGroup() {
      const sb = await ensureClient();
      const {
        error
      } = await sb.rpc('leave_group', {
        p_group_id: shareState.groupId
      });
      if (error) throw error;
    },
    // Le serveur re-vérifie les droits (créateur, ou tout membre si
    // created_by est NULL) et purge drinks + profil + membership du retiré.
    async removeMember(groupId, userId) {
      const sb = await ensureClient();
      const {
        error
      } = await sb.rpc('remove_member', {
        p_group_id: groupId,
        p_user_id: userId
      });
      if (error) throw error;
    },
    // Bannir (créateur uniquement, re-vérifié côté serveur) : expulsion +
    // interdiction de revenir + nouveau code d'invitation, renvoyé ici.
    async banMember(groupId, userId) {
      const sb = await ensureClient();
      const {
        data,
        error
      } = await sb.rpc('ban_member', {
        p_group_id: groupId,
        p_user_id: userId
      });
      if (error) throw error;
      return {
        groupId: data.group_id,
        inviteCode: data.invite_code
      };
    },
    async unbanMember(groupId, userId) {
      const sb = await ensureClient();
      const {
        error
      } = await sb.rpc('unban_member', {
        p_group_id: groupId,
        p_user_id: userId
      });
      if (error) throw error;
    },
    async listBans(groupId) {
      const sb = await ensureClient();
      const {
        data,
        error
      } = await sb.rpc('list_bans', {
        p_group_id: groupId
      });
      if (error) throw error;
      return (data || []).map(b => ({
        userId: b.user_id,
        displayName: b.display_name || null,
        bannedAt: b.banned_at
      }));
    },
    async pushUpserts(records) {
      const sb = await ensureClient();
      const rows = records.map(r => sharedDrinkToRow(r, shareState.bacColumns));
      // Par lots : un gros journal d'un coup dépasserait le délai du réseau.
      for (let i = 0; i < rows.length; i += PUSH_BATCH) {
        const {
          error
        } = await sb.from('shared_drinks').upsert(rows.slice(i, i + PUSH_BATCH), {
          onConflict: 'uid'
        });
        if (error) throw error;
      }
    },
    async listMyUids(groupId) {
      const sb = await ensureClient();
      const out = [];
      for (let from = 0;; from += 1000) {
        const {
          data,
          error
        } = await sb.from('shared_drinks').select('uid').eq('group_id', groupId).eq('author_id', shareState.userId).eq('deleted', false).order('uid').range(from, from + 999);
        if (error) throw error;
        for (const r of data || []) out.push(r.uid);
        if (!data || data.length < 1000) return out;
      }
    },
    async pushTombstones(uids) {
      const sb = await ensureClient();
      // Les uid voyagent dans l'URL : au-delà de ~8 Ko la requête est refusée
      // et le retrait d'un gros historique bloquait la file pour toujours.
      for (let i = 0; i < uids.length; i += TOMB_BATCH) {
        const {
          error
        } = await sb.from('shared_drinks').update(scrubTombstoneRow(Date.now(), shareState.bacColumns)).in('uid', uids.slice(i, i + TOMB_BATCH));
        if (error) throw error;
      }
    },
    async pullSince(cursor, {
      withMeta = true,
      afterUid = null
    } = {}) {
      const sb = await ensureClient();
      const gid = shareState.groupId;
      // Méta (profils + membres + créateur) une seule fois par pull : la
      // boucle de drainage multi-pages repasse ici avec withMeta=false et
      // n'interroge alors QUE les boissons (sobriété données mobiles).
      const metaQueries = withMeta ? [
      // `*` : share_history et share_ratings manquent sur un backend pas encore migré.
      sb.from('shared_profiles').select('*').eq('group_id', gid), sb.from('group_members').select('user_id, display_name').eq('group_id', gid), sb.from('groups').select('created_by').eq('id', gid).maybeSingle(),
      // Code d'invitation courant : un ban le change, les membres doivent
      // afficher le nouveau (le plus récent = le seul valide après un ban).
      sb.from('invites').select('token').eq('group_id', gid).order('created_at', {
        ascending: false
      }).limit(1).maybeSingle()] : [];
      const [d, p, m, g, inv] = await Promise.all([_drinksPage(sb.from('shared_drinks').select('*').eq('group_id', gid), cursor, afterUid).order('updated_at', {
        ascending: true
      }).order('uid', {
        ascending: true
      }).limit(1000), ...metaQueries]);
      // On NE jette PAS sur la seule erreur des boissons : sinon une erreur de
      // lecture de shared_drinks effacerait aussi la liste des membres (bug :
      // « l'autre ne me voit pas »). On loggue chaque erreur et on renvoie ce
      // qui a réussi ; pull() relance un retry si une erreur subsiste.
      if (d.error) console.warn('[AlcoNote partage] lecture shared_drinks', d.error);
      if (p && p.error) console.warn('[AlcoNote partage] lecture shared_profiles', p.error);
      if (m && m.error) console.warn('[AlcoNote partage] lecture group_members', m.error);
      if (g && g.error) console.warn('[AlcoNote partage] lecture groups', g.error);
      const drinks = (d.data || []).map(rowToSharedDrink);
      const profById = {};
      for (const pr of p && p.data || []) profById[pr.user_id] = pr;
      // `members: null` quand la requête membres a ÉCHOUÉ : le moteur doit
      // distinguer « liste saine (peut-être sans moi → exclu) » d'une simple
      // erreur réseau/RLS — un [] sur erreur déclencherait un faux « kick ».
      const members = m && !m.error && Array.isArray(m.data) ? m.data.map(mm => {
        const pr = profById[mm.user_id] || {};
        return {
          // Le pseudo vit dans shared_profiles (l'utilisateur le change) ;
          // group_members.display_name reste vide (rempli par aucune RPC).
          userId: mm.user_id,
          displayName: pr.display_name || mm.display_name || '',
          shareBac: !!pr.share_bac,
          shareHistory: pr.share_history !== false,
          shareRatings: pr.share_ratings !== false,
          bacWeight: pr.bac_weight,
          bacGender: pr.bac_gender,
          bacHeight: pr.bac_height,
          bacBirthDate: pr.bac_birth_date,
          bacBeta: pr.bac_beta
        };
      }) : null;
      // uid de la session locale (aucun appel réseau) : garde-fou du moteur
      // contre un faux « exclu » si la session anonyme a changé entre-temps.
      let authUserId = null;
      try {
        const {
          data: sess
        } = await sb.auth.getSession();
        authUserId = sess && sess.session && sess.session.user ? sess.session.user.id : null;
      } catch (e) {}
      const newCursor = drinks.reduce((mx, r) => Math.max(mx, r.updatedAt || 0), cursor || 0);
      return {
        drinks,
        profiles: members || [],
        members: withMeta ? members : undefined,
        creatorId: withMeta && g && !g.error ? g.data && g.data.created_by || null : undefined,
        // undefined = inconnu (requête échouée / page suivante) : on garde le
        // code en cache, jamais effacé sur une erreur.
        inviteCode: withMeta && inv && !inv.error && inv.data ? inv.data.token : undefined,
        // `select *` : la présence de la clé dit si le serveur est migré.
        bacColumns: !!(p && p.data && p.data.some(r => 'bac_beta' in r)),
        authUserId,
        cursor: newCursor,
        error: d.error || m && m.error || p && p.error || null
      };
    },
    ...supabaseAccountApi(ensureClient),
    async nearby(groupId, pos) {
      const sb = await ensureClient();
      const {
        data,
        error
      } = await sb.rpc('nearby_friends', {
        p_group_id: groupId,
        p_lat: pos ? pos.lat : null,
        p_lng: pos ? pos.lng : null
      });
      if (error) throw error;
      return (data || []).map(x => ({
        userId: x.user_id,
        at: x.met_at
      }));
    },
    async nearbyStop(groupId) {
      const sb = await ensureClient();
      const {
        error
      } = await sb.rpc('nearby_stop', {
        p_group_id: groupId
      });
      if (error) throw error;
    },
    async touchMember(groupId) {
      const sb = await ensureClient();
      const {
        error
      } = await sb.rpc('touch_member', {
        p_group_id: groupId
      });
      if (error) throw error;
    }
  };
}
let transport = null;
function getTransport() {
  if (transport) return transport;
  if (SHARE_CFG.TRANSPORT === 'supabase' && SHARE_CFG.SUPABASE_URL) transport = SupabaseShareTransport(SHARE_CFG);else transport = MockShareTransport();
  return transport;
}

// ════════════════════════════════════════════════════════════════════════
//  Moteur de sync
// ════════════════════════════════════════════════════════════════════════
let _recTimer = null,
  _flushTimer = null,
  _pullRetry = null,
  _timer = null;
let _flushing = false,
  _flushAgain = false;
// Pull SÉRIALISÉ : un seul pull en vol (`_pullPromise`). Un appel pendant ce
// temps ne repart pas en parallèle ni ne rend la main à vide : il demande une
// passe de plus (`_pullRerun`) et attend la même promesse. Avant, un
// « Rafraîchir » ou « Télécharger tout l'historique » pendant un pull auto
// rendait la main tout de suite (toast « à jour » mensonger) et le pull en vol
// réécrivait ensuite le curseur remis à zéro (historique jamais retéléchargé).
let _pullPromise = null,
  _pullRerun = false;

// ── Cache du pool partagé (sharedPool) ────────────────────────────────────
// Chaque bump du shareBus (syncing on/off, online, favori…) relisait TOUTE la
// table sharedPool, dans chaque hook abonné (fiche ami ×2, liste ×1, header ×1)
// puis recalculait les stats/BAC de chacun. Le pool ne change pourtant qu'à
// quelques écritures bien identifiées (pull, retrait, reset) : elles
// incrémentent `_poolVersion`, et la lecture est mise en cache par version,
// groupée par auteur. Les tableaux par auteur sont RÉUTILISÉS tant que leur
// contenu n'a pas bougé (uid + updatedAt ; fin et repas aussi, qu'une relecture
// peut compléter à updatedAt égal) → références stables → les useMemo
// de StatsTab / comparaison ne recalculent rien pour un ami inchangé.
let _poolVersion = 0;
let _poolCache = null; // { version, byAuthor: Map<authorId, drink[]> }
let _poolLoading = null; // { version, promise }
const EMPTY_POOL = Object.freeze([]);
function _touchPool() {
  _poolVersion++;
}
function _samePoolList(a, b) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].uid !== b[i].uid || a[i].updatedAt !== b[i].updatedAt || a[i].endedAt !== b[i].endedAt || !a[i].meals !== !b[i].meals) return false;
  }
  return true;
}

// La date/heure d'une boisson partagée est l'heure MURALE de son auteur ; le
// moteur BAC (computeBacOverTime) la relit dans le fuseau de CET appareil.
// Si les deux fuseaux diffèrent (voyage, réglage manuel du téléphone), l'ami
// voyait mon verre décalé d'autant d'heures — et un autre taux que le mien.
// `tsUtc` (instant absolu publié) fait foi : on ré-exprime date/heure dans le
// fuseau local. Même fuseau ⇒ objet rendu tel quel.
function localizeSharedDrink(d) {
  const ts = Number(d && d.tsUtc);
  // Sans heure, elle ne compte pas dans le taux de son auteur : ici non plus.
  if (!Number.isFinite(ts) || ts <= 0 || !d.date || !d.time) return d;
  const wall = new Date(`${d.date}T${d.time}`).getTime();
  if (!Number.isFinite(wall) || wall === ts) return d;
  const at = new Date(ts);
  return {
    ...d,
    date: localDate(at),
    time: localTime(at)
  };
}

// Groupement pur (testable) : lignes du pool → Map auteur → boissons vivantes
// au format StatsTab (`id` = uid). `prev` permet de réutiliser les tableaux
// inchangés (stabilité référentielle).
function groupSharedPool(rows, prev = null) {
  const groups = new Map();
  for (const r of rows || []) {
    if (!r || r.deleted || !r.authorId) continue;
    let list = groups.get(r.authorId);
    if (!list) {
      list = [];
      groups.set(r.authorId, list);
    }
    list.push(localizeSharedDrink({
      ...r,
      id: r.uid
    }));
  }
  const out = new Map();
  for (const [author, list] of groups) {
    list.sort((x, y) => x.uid < y.uid ? -1 : x.uid > y.uid ? 1 : 0);
    const old = prev && prev.get(author);
    out.set(author, old && _samePoolList(old, list) ? old : list);
  }
  return out;
}

// Map auteur → boissons, SI le cache est à jour (sinon null) — lecture
// synchrone pour initialiser un hook sans flash « vide ».
function peekPoolByAuthor() {
  return _poolCache && _poolCache.version === _poolVersion ? _poolCache.byAuthor : null;
}
async function loadPoolByAuthor() {
  const hit = peekPoolByAuthor();
  if (hit) return hit;
  if (_poolLoading && _poolLoading.version === _poolVersion) return _poolLoading.promise;
  const version = _poolVersion;
  const promise = (async () => {
    const db = await waitForDb();
    const rows = db ? await db.getAllSharedDrinks() : [];
    const byAuthor = groupSharedPool(rows, _poolCache ? _poolCache.byAuthor : null);
    // Une écriture survenue pendant la lecture rend ce résultat caduc : on
    // ne le met pas en cache (le bump suivant relira la bonne version).
    if (version === _poolVersion) _poolCache = {
      version,
      byAuthor
    };
    return byAuthor;
  })();
  _poolLoading = {
    version,
    promise
  };
  try {
    return await promise;
  } finally {
    if (_poolLoading && _poolLoading.promise === promise) _poolLoading = null;
  }
}
function scheduleReconcile() {
  clearTimeout(_recTimer);
  _recTimer = setTimeout(reconcile, 600);
}

// Calcule le sortant depuis la DB locale (déclenché par dataBus 'drinks' /
// 'ratings' / 'events' / 'settings'). Aucune mutation locale n'est modifiée : on lit l'état
// et on enfile les deltas. SÉRIALISÉ comme pull() : deux passes en parallèle
// pouvaient envoyer l'ancienne version d'une boisson APRÈS la nouvelle tout en
// notant la nouvelle comme publiée — les amis gardaient l'ancienne.
let _recPromise = null,
  _recRerun = false;
function reconcile() {
  if (_recPromise) {
    _recRerun = true;
    return _recPromise;
  }
  _recPromise = (async () => {
    try {
      do {
        _recRerun = false;
        await _reconcileOnce();
      } while (_recRerun);
    } finally {
      _recPromise = null;
    }
  })();
  return _recPromise;
}
async function _reconcileOnce() {
  if (!shareState.enabled || !shareState.groupId) return;
  try {
    const db = await waitForDb();
    if (!db) return;
    const drinks = await db.getAllDrinks();
    const uncounted = parseJsonList(await db.getSetting(UNCOUNTED_KEY));
    const ratings = await _ratingsMap(db);
    const idx = await _loadPubIndex();
    const map = await _loadUidMap();
    const onServer = await _verifyPublished(idx, map);
    // uid déjà porté par la boisson d'un AUTRE membre (visible dans le pool) :
    // uid de remplacement AVANT d'envoyer, sinon la RLS refuserait la ligne.
    const foreign = new Set();
    for (const [author, list] of await loadPoolByAuthor()) {
      if (author !== shareState.userId) for (const r of list) foreign.add(r.uid);
    }
    let remapped = false;
    for (const d of drinks) {
      if (d.uid && foreign.has(_sharedUid(map, d.uid))) {
        map[d.uid] = window.genUid();
        delete idx[d.uid]; // republiée sous le nouvel uid
        remapped = true;
      }
    }
    if (remapped) await _saveUidMap(map);
    // Fins de boisson et repas : publiés avec l'alcoolémie, sinon jamais.
    const meals = fullBacShare() ? publishableMeals(await db.getAllEvents()) : null;
    const upserts = [];
    const seen = new Set();
    let lastTs = 0;
    for (const d of drinks) {
      if (!d.uid) continue;
      const ts = tsFromDateTime(d.date, d.time);
      if (ts <= Date.now() && ts > lastTs) lastTs = ts;
      // Historique retiré : rien n'est « vu », tout ce qui a été publié part
      // en tombstone (vidée de son contenu côté serveur, cf. pushTombstones).
      // Pareil pour une boisson qui ne compte pas : mêmes chiffres chez les amis.
      if (!shareState.shareHistory || isUncounted(d, uncounted)) continue;
      seen.add(d.uid);
      const rating = shareState.shareRatings ? ratings[ratingKey(d.name)] || 0 : 0;
      const u = +new Date(d.updatedAt || d.createdAt || 0) || 0;
      const extras = meals ? drinkBacExtras(d, meals) : null;
      const h = sharedFingerprint(d, extras);
      const prev = idx[d.uid];
      if (sharedNeedsPublish(prev, h, rating)) {
        upserts.push({
          ...localDrinkToShared(d, rating, extras),
          uid: _sharedUid(map, d.uid)
        });
        idx[d.uid] = {
          u,
          h,
          r: rating
        };
      }
    }
    shareState.lastLocalDrinkTs = lastTs;
    const tombs = [];
    for (const uid of Object.keys(idx)) {
      if (!seen.has(uid)) {
        tombs.push(_sharedUid(map, uid));
        delete idx[uid];
      }
    }
    if (onServer) {
      const kept = new Set([...seen].map(uid => _sharedUid(map, uid)).concat(tombs));
      tombs.push(...[...onServer].filter(uid => !kept.has(uid)));
    }
    if (upserts.length) await db.addOutbox({
      op: 'upsert',
      records: upserts
    });
    if (tombs.length) await db.addOutbox({
      op: 'tomb',
      uids: tombs
    });
    if (onServer) await _sset(CLAIM_KEY, null);
    await _savePubIndex(idx);
    if (upserts.length || tombs.length) await flushOutbox();
    // β calibré : il suit les mesures d'éthylotest et les boissons.
    if (_publishedSig && JSON.stringify(await _expectedProfile(db)) !== _publishedSig) await publishMyProfile();
  } catch (e) {
    try {
      console.error('[AlcoNote partage] reconcile', e);
    } catch (_) {}
  }
}
function _isRlsError(e) {
  return !!e && (String(e.code) === '42501' || /row-level security/i.test(String(e.message || '')));
}

// Un lot refusé par la RLS bloquait TOUTE la file pour toujours (bug « ça ne
// part pas » : session iOS perdue puis nouvelle identité / liaison de compte).
// 1) L'auteur est celui d'AUJOURD'HUI : ces enregistrements sont toujours les
//    miens, l'authorId figé à l'enfilage peut être une ancienne identité.
// 2) Si le lot reste refusé, envoi ligne à ligne. Une ligne refusée qui passe
//    sous un uid NEUF prouve que son uid était pris par un AUTRE auteur
//    (import de l'export d'un ami, ancienne identité) : la boisson est
//    désormais partagée sous ce nouvel uid (share.uidmap) — rien n'est
//    abandonné. Refusée même sous un uid neuf ⇒ vrai problème de droits : on
//    relance l'erreur (la file réessaiera) plutôt que de perdre la boisson.
async function _pushUpsertsResilient(records) {
  const tr = getTransport();
  // uid remappé par un lot précédent de la même file : le réutiliser, sinon
  // chaque lot créerait son propre doublon chez les amis.
  const map = await _loadUidMap();
  const mine = records.map(r => ({
    ...r,
    uid: _sharedUid(map, r.uid),
    authorId: shareState.userId
  }));
  try {
    await tr.pushUpserts(mine);
    return;
  } catch (e) {
    if (!_isRlsError(e)) throw e;
  }
  const localOf = {};
  for (const k of Object.keys(map)) localOf[map[k]] = k;
  for (const r of mine) {
    try {
      await tr.pushUpserts([r]);
      continue;
    } catch (e) {
      if (!_isRlsError(e)) throw e;
    }
    const uid = window.genUid();
    await tr.pushUpserts([{
      ...r,
      uid
    }]);
    map[localOf[r.uid] || r.uid] = uid;
    await _saveUidMap(map);
  }
}

// Auto-vérification, une fois par (groupe, identité) : une boisson marquée
// « publiée » dans share.pubindex mais absente du serveur sous MON auteur
// (lot jadis abandonné, changement d'identité, purge) est republiée.
// Aucun résidu : ce que je crois partagé l'est vraiment, sous le bon compte.
//
// Renvoie, une fois après `claimJournal`, tout ce que le serveur a sous mon
// nom (sinon null) : ce que CE journal ne contient pas en sera retiré.
const VERIFY_TAG = 'v1',
  CLAIM_KEY = 'share.claim';
async function _verifyPublished(idx, map) {
  const key = `share.verified.${shareState.groupId}.${shareState.userId}`;
  const claimed = (await _sget(CLAIM_KEY)) === shareState.userId;
  if (!claimed && (await _sget(key)) === VERIFY_TAG) return null;
  const tr = getTransport();
  if (!tr.listMyUids) return null;
  let onServer;
  try {
    onServer = new Set(await tr.listMyUids(shareState.groupId));
  } catch (e) {
    return null;
  } // hors-ligne : on réessaiera au prochain reconcile
  for (const uid of Object.keys(idx)) {
    if (!onServer.has(_sharedUid(map, uid))) delete idx[uid];
  }
  await _sset(key, VERIFY_TAG);
  return claimed ? onServer : null;
}
async function flushOutbox(attempt) {
  attempt = attempt || 0;
  // Un envoi est en vol : il refera un tour, sinon le verre enfilé à l'instant
  // attendrait le prochain pull (jusqu'à 10 min).
  if (_flushing) {
    _flushAgain = true;
    return;
  }
  if (!shareState.enabled || !shareState.groupId) return;
  _flushing = true;
  _flushAgain = false;
  try {
    const db = await waitForDb();
    const items = await db.getOutbox();
    const done = [];
    for (const it of items) {
      // Enregistrements préparés pour un AUTRE groupe (file restée d'avant un
      // changement de groupe) : le serveur les refuserait (RLS) à chaque essai
      // et bloquerait toute la file. On les abandonne — reconcile() a déjà
      // republié tout le catalogue pour le groupe courant.
      if (it.op === 'upsert' && it.records && it.records.some(r => r.groupId !== shareState.groupId)) {
        done.push(it.id);
        continue;
      }
      if (it.op === 'upsert' && it.records && it.records.length) await _pushUpsertsResilient(it.records);else if (it.op === 'tomb' && it.uids && it.uids.length) {
        const map = await _loadUidMap(); // retrait enfilé avant le remappage
        await getTransport().pushTombstones(it.uids.map(u => _sharedUid(map, u)));
      }
      done.push(it.id);
    }
    if (done.length) await db.clearOutbox(done);
    // La file est vide : seule sa propre erreur s'efface, et l'écran le sait
    // (ce réessai peut venir d'une minuterie).
    if (shareState.error === 'sync') {
      shareState.error = shareState.errorDetail = null;
      _emit();
    }
  } catch (e) {
    try {
      console.error('[AlcoNote partage] envoi (push) échoué', e);
    } catch (_) {}
    shareState.error = 'sync';
    shareState.errorDetail = shareErrorMessage(e);
    const delay = Math.min(16000, 2000 * Math.pow(2, attempt));
    clearTimeout(_flushTimer);
    _flushTimer = setTimeout(() => {
      _flushing = false;
      flushOutbox(attempt + 1);
    }, delay);
    _emit();
    _flushing = false;
    return;
  }
  _flushing = false;
  if (_flushAgain) await flushOutbox();
}
function pull(attempt) {
  if (_pullPromise) {
    _pullRerun = true;
    return _pullPromise;
  }
  _pullPromise = (async () => {
    let a = attempt || 0;
    try {
      do {
        _pullRerun = false;
        await _pullOnce(a);
        a = 0;
      } while (_pullRerun && shareState.enabled && shareState.groupId);
    } finally {
      _pullPromise = null;
    }
  })();
  return _pullPromise;
}
function _schedulePullRetry(attempt) {
  const delay = Math.min(16000, 2000 * Math.pow(2, attempt));
  clearTimeout(_pullRetry);
  _pullRetry = setTimeout(() => pull(attempt + 1), delay);
}
async function _pullOnce(attempt) {
  if (!shareState.enabled || !shareState.groupId) return;
  // Hors-ligne : inutile de tenter un fetch (timeouts longs). On signale
  // l'état ; l'event 'online' relancera le pull automatiquement.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    if (shareState.online !== false) {
      shareState.online = false;
      _emit();
    }
    return;
  }
  // Groupe AU DÉPART du pull. Chaque await peut voir l'utilisateur quitter ou
  // changer de groupe (leaveGroup / joinGroup / exclusion) : sans ce garde, le
  // pull en vol ré-écrivait dans le sharedPool fraîchement purgé les boissons
  // des ANCIENS amis, et le curseur de l'ancien groupe.
  const gid = shareState.groupId;
  const stale = () => shareState.groupId !== gid;
  let touched = false;
  shareState.syncing = true;
  _emit();
  try {
    await flushOutbox();
    const db = await waitForDb();
    // Boucle de drainage : on enchaîne les pages tant qu'elles sont PLEINES
    // (le transport plafonne à 1000/req). Au 1er sync d'un groupe ⇒ télécharge
    // TOUT l'historique de chacun ; ensuite une seule itération suffit (delta).
    // Plafonnée (MAX_PAGES) pour écarter toute boucle pathologique.
    const PAGE = 1000,
      MAX_PAGES = 100;
    // Jamais un curseur dans le futur (horloge d'un membre en avance, avant
    // l'horodatage serveur) : il masquerait les écritures à venir.
    const stored = Math.min(Number(await _sget(`share.cursor.${gid}`)) || 0, Date.now());
    // 1re page : on recule de PULL_OVERLAP_MS (rattrape les boissons arrivées
    // « dans le passé », cf. PULL_OVERLAP_MS) ; les suivantes reprennent
    // juste après la dernière clé (updated_at, uid) reçue.
    let since = Math.max(0, stored - PULL_OVERLAP_MS),
      afterUid = null;
    let maxSeen = stored;
    let members = null,
      creatorId,
      inviteCode,
      authUserId = null,
      partialErr = null,
      pages = 0;
    for (;;) {
      // Méta (profils / membres / créateur) sur la PREMIÈRE page seulement :
      // les pages suivantes du drainage ne re-téléchargent que les boissons.
      const res = await getTransport().pullSince(since, {
        withMeta: pages === 0,
        afterUid
      });
      if (stale()) return;
      const incoming = (res.drinks || []).filter(r => r.authorId !== shareState.userId);
      const live = incoming.filter(r => !r.deleted);
      const dead = incoming.filter(r => r.deleted).map(r => r.uid);
      if (live.length) {
        await db.upsertSharedDrinks(live);
        touched = true;
      }
      if (dead.length) {
        await db.deleteSharedByUids(dead);
        touched = true;
      }
      // TOUJOURS mémoriser la dernière liste de membres reçue (appliquée plus
      // bas même en cas d'erreur partielle — sinon une erreur sur
      // shared_drinks ferait « disparaître » les autres membres).
      if (Array.isArray(res.members)) members = res.members;
      if (res.creatorId !== undefined) creatorId = res.creatorId;
      if (res.inviteCode) inviteCode = formatInviteCode(res.inviteCode);
      if (res.authUserId) authUserId = res.authUserId;
      // Colonnes du calcul vues pour la 1re fois (serveur migré ou app mise à
      // jour) : fins de boisson, repas et profil complet peuvent partir (le
      // profil est réparé plus bas). Et tout le pool est relu, une fois :
      // l'ancienne app a pu recevoir ces boissons en ignorant fins et repas.
      // Curseur remis à zéro AVANT le drapeau : une coupure ne fait rien perdre.
      if (res.bacColumns && !res.error && !shareState.bacColumns) {
        await _sset(`share.cursor.${gid}`, 0);
        shareState.bacColumns = true;
        await _sset('share.bacColumns', true);
        scheduleReconcile();
        if (since > 0) {
          since = 0;
          maxSeen = 0;
          pages++;
          continue;
        }
      }
      const rows = res.drinks || [];
      for (const r of rows) if ((r.updatedAt || 0) > maxSeen) maxSeen = r.updatedAt || 0;
      if (stale()) return;
      await _sset(`share.cursor.${gid}`, maxSeen);
      pages++;
      if (res.error) {
        partialErr = res.error;
        break;
      }
      if (rows.length < PAGE || pages >= MAX_PAGES) break;
      const last = rows[rows.length - 1];
      const nextSince = last && last.updatedAt || 0;
      const nextUid = last ? last.uid : null;
      if (nextSince === since && nextUid === afterUid) break; // aucune progression
      since = nextSince;
      afterUid = nextUid;
    }
    if (stale()) return;
    // Détection d'exclusion + purge des partants — UNIQUEMENT sur une liste
    // de membres SAINE (`members === null` ⇒ la requête membres a échoué :
    // erreur réseau/RLS, on ne touche à rien).
    if (Array.isArray(members)) {
      const memberIds = new Set(members.map(mm => mm.userId));
      // Exclu du groupe ? Sous RLS un non-membre reçoit 0 ligne SANS erreur,
      // alors qu'un membre sain se voit toujours lui-même (sa row est insérée
      // par create_group/join_group). `authUserId` (session locale du
      // transport) confirme l'identité pour écarter le faux positif « la
      // session anonyme a changé entre-temps ».
      const me = shareState.userId;
      if (me && authUserId === me && !memberIds.has(me)) {
        await _resetGroupLocal();
        try {
          if (typeof Toast !== 'undefined' && Toast.show) Toast.show(t('tuNeFaisPlusPartie'));
        } catch (e) {}
        return;
      }
      // Boissons d'un membre PARTI (leave volontaire ou retrait) : le serveur
      // a supprimé ses lignes, mais le pull incrémental ne voit jamais un
      // DELETE — sans purge, elles resteraient en cache pour toujours.
      const pool = await db.getAllSharedDrinks();
      if (stale()) return;
      const staleUids = pool.filter(r => !memberIds.has(r.authorId)).map(r => r.uid);
      if (staleUids.length) {
        await db.deleteSharedByUids(staleUids);
        touched = true;
      }
      // Créateur du groupe (droits « Retirer ») : persisté pour l'UI.
      if (creatorId !== undefined && creatorId !== shareState.creatorId) {
        shareState.creatorId = creatorId;
        await _sset('share.creatorId', creatorId);
      }
      // Code d'invitation changé côté serveur (ban) : on affiche le nouveau.
      if (inviteCode && inviteCode !== shareState.inviteCode) {
        shareState.inviteCode = inviteCode;
        await _sset('share.inviteCode', inviteCode);
      }
      shareState.members = members;
      // Mon profil tel que le GROUPE le voit (poids/sexe servent au calcul de
      // mon taux chez les amis) : s'il diffère du mien — publication passée
      // échouée hors-ligne, jamais retentée —, on le republie.
      const selfRow = members.find(mm => mm.userId === me);
      if (selfRow) await _healMyProfile(selfRow);
      if (selfRow) {
        _touchMembership(gid);
        _refreshNearby();
      }
    }
    shareState.lastPullAt = Date.now();
    shareState.online = true;
    if (partialErr) {
      // Erreur partielle : on a appliqué ce qui a réussi, on signale + retry.
      try {
        console.error('[AlcoNote partage] lecture partielle', partialErr);
      } catch (_) {}
      shareState.error = 'pull';
      shareState.errorDetail = shareErrorMessage(partialErr);
      _schedulePullRetry(attempt);
      return;
    }
    // Lecture réussie : un échec d'ENVOI, lui, reste affiché (flushOutbox l'efface).
    if (shareState.error !== 'sync') shareState.error = shareState.errorDetail = null;
    clearTimeout(_pullRetry);
  } catch (e) {
    if (stale()) return;
    try {
      console.error('[AlcoNote partage] pull', e);
    } catch (_) {}
    shareState.error = 'pull';
    shareState.errorDetail = shareErrorMessage(e);
    _schedulePullRetry(attempt);
  } finally {
    // Pool modifié ⇒ nouvelle version : les hooks relisent au bump ci-dessous.
    if (touched) _touchPool();
    shareState.syncing = false;
    _emit();
  }
}

// Fréquence du pull automatique (app au premier plan) : 10 min au repos,
// 2 min pendant une SOIRÉE — dès qu'une boisson (la mienne ou celle d'un
// ami) date de moins de ACTIVE_WINDOW_MS. Le taux d'un ami est recalculé en
// local depuis ses boissons : avec un pull toutes les 10 min, ses derniers
// verres manquaient et son taux différait de celui affiché sur SON appareil.
const ACTIVE_WINDOW_MS = 12 * 3600 * 1000;
function _lastPoolDrinkTs() {
  const byAuthor = peekPoolByAuthor();
  let last = 0;
  if (byAuthor) {
    for (const list of byAuthor.values()) {
      for (const d of list) if ((d.tsUtc || 0) > last) last = d.tsUtc || 0;
    }
  }
  return last;
}
// Pur (testable) : délai voulu entre deux pulls automatiques.
function pullIntervalMs(nowMs, lastActivityTs, cfg = SHARE_CFG) {
  const idle = cfg.PULL_INTERVAL_MS || 600000;
  const active = Math.min(idle, cfg.PULL_INTERVAL_ACTIVE_MS || idle);
  return lastActivityTs && nowMs - lastActivityTs <= ACTIVE_WINDOW_MS ? active : idle;
}
function startTimer() {
  stopTimer();
  if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
    const idle = SHARE_CFG.PULL_INTERVAL_MS || 600000;
    const tick = Math.min(idle, SHARE_CFG.PULL_INTERVAL_ACTIVE_MS || idle);
    _timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      const activity = Math.max(shareState.lastLocalDrinkTs || 0, _lastPoolDrinkTs());
      // Marge d'une seconde : le tick et lastPullAt ne tombent jamais pile.
      if (now - (shareState.lastPullAt || 0) >= pullIntervalMs(now, activity) - 1000) pull();
    }, tick);
  }
}
function stopTimer() {
  if (_timer) {
    clearInterval(_timer);
    _timer = null;
  }
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      startTimer();
      if (shareState.enabled && shareState.groupId) {
        scheduleReconcile();
        pull();
      }
    } else {
      stopTimer();
      // L'app passe en arrière-plan (souvent juste après avoir noté un verre) :
      // on publie TOUT DE SUITE au lieu d'attendre le debounce de reconcile —
      // le système peut suspendre la page avant, et les amis ne verraient ce
      // verre qu'au prochain lancement.
      if (shareState.enabled && shareState.groupId) {
        clearTimeout(_recTimer);
        reconcile();
      }
    }
  });
}

// État réseau : alimente la bannière « pas de connexion » de l'onglet Amis et
// relance un pull dès le retour en ligne (rattrapage delta + drainage).
if (typeof window !== 'undefined') {
  const syncOnline = () => {
    const on = navigator.onLine !== false;
    if (shareState.online === on) return;
    shareState.online = on;
    _emit();
    if (on && shareState.enabled && shareState.groupId) pull();
  };
  window.addEventListener('online', syncOnline);
  window.addEventListener('offline', syncOnline);
}

// Purge LOCALE de tout l'état de groupe : sharedPool, cursor, clés share.*
// de groupe, index de publication, state — sans aucun appel serveur.
// Écho local d'une expulsion / d'un ban, sans attendre le prochain pull :
// liste des membres, pool partagé et favori.
async function _dropMemberLocal(userId) {
  const db = await waitForDb();
  if (db) {
    try {
      const pool = await db.getAllSharedDrinks();
      const uids = pool.filter(r => r.authorId === userId).map(r => r.uid);
      if (uids.length) {
        await db.deleteSharedByUids(uids);
        _touchPool();
      }
    } catch {/* déjà retiré côté serveur : le prochain pull purge ses boissons */}
  }
  shareState.members = shareState.members.filter(m => m.userId !== userId);
  if (shareState.favoriteId === userId) {
    shareState.favoriteId = null;
    await _sset('share.favoriteId', null);
  }
  _emit();
}

// Utilisée par leaveGroup() et par la détection d'exclusion du pull.
// Ne touche JAMAIS aux tables perso (drinks/categories/ratings/settings
// hors clés share.*) — règle d'or du moteur de partage.
async function _resetGroupLocal() {
  // Plus aucun retry/flush programmé pour l'ancien groupe.
  clearTimeout(_pullRetry);
  clearTimeout(_flushTimer);
  const db = await waitForDb();
  if (db) {
    await db.clearSharedPool(); // purge des données des amis
    _touchPool();
    if (shareState.groupId) await _sset(`share.cursor.${shareState.groupId}`, null);
    // File d'envoi : ses enregistrements visent l'ANCIEN groupe (groupId figé
    // à la préparation). Rejoués après un changement de groupe, ils étaient
    // refusés (RLS) et bloquaient la file pour toujours. Rien n'est perdu :
    // la file est DÉRIVÉE des boissons locales, et l'index de publication
    // remis à zéro ci-dessous fait tout republier au prochain groupe.
    try {
      const pending = await db.getOutbox();
      if (pending && pending.length) await db.clearOutbox(pending.map(it => it.id));
    } catch (e) {/* best-effort : flushOutbox filtre aussi par groupe */}
  }
  await _sset('share.groupId', null);
  await _sset('share.inviteCode', null);
  await _sset('share.favoriteId', null); // le favori quitte avec le groupe
  await _sset('share.creatorId', null);
  await _savePubIndex({});
  shareState.groupId = null;
  shareState.inviteCode = null;
  shareState.members = [];
  shareState.favoriteId = null;
  shareState.creatorId = null;
  shareState.nearby = [];
  stopTimer();
  _emit();
}

// Nouvelle identité : tout est republié sous elle, et le groupe relu depuis
// zéro (mes anciennes boissons peuvent être celles d'un autre membre).
async function _setIdentity(userId) {
  if (userId === shareState.userId) return;
  shareState.userId = userId;
  await _sset('share.userId', userId);
  await _savePubIndex({});
  if (shareState.groupId) await _sset(`share.cursor.${shareState.groupId}`, 0);
  _emit();
}

// VÉRIFIE l'identité (session du compte) à la demande — jamais au boot si le
// partage est désactivé, pour ne pas créer un compte anonyme inutile à chaque
// ouverture.
//
// On interroge le transport à CHAQUE appel, même quand un userId est déjà en
// mémoire : `share.userId` n'est qu'un cache Dexie, qui survit à la perte de
// la session d'authentification (jeton périmé non rafraîchissable, stockage
// du navigateur purgé, déconnexion). Se fier
// au cache laissait alors partir les RPC SANS jeton — `auth.uid()` NULL côté
// serveur, donc « rejoindre un groupe » échouait pour toujours avec une
// erreur opaque. Côté Supabase la vérification est locale (getSession) : ce
// n'est un aller-retour réseau qu'à la (re)création de l'identité.
async function ensureIdentityNow() {
  let userId = null;
  try {
    const res = await getTransport().ensureIdentity();
    userId = res && res.userId || null;
  } catch (e) {
    // Backend injoignable : on retombe sur l'identité connue plutôt que de
    // bloquer, et on laisse remonter si on n'en a aucune (l'UI affichera un
    // message actionnable au lieu d'un échec muet).
    if (shareState.userId) return shareState.userId;
    throw e;
  }
  if (!userId) {
    if (shareState.userId) return shareState.userId;
    throw new Error('not authenticated');
  }
  await _setIdentity(userId);
  return userId;
}

// Choix de confidentialité faits sur un AUTRE téléphone, relus dans mon profil
// publié avant d'envoyer quoi que ce soit : ici, tout vaut « partagé » par
// défaut. Ils ne font que restreindre. Historique retiré : les notes le sont
// aussi, un serveur sans la colonne share_ratings ne dit rien d'elles.
async function _applyPublishedChoices(profile) {
  if (!profile || profile.shareHistory && profile.shareRatings) return;
  if (!profile.shareHistory) {
    await _ssetChoice('share.shareHistory', false);
    shareState.shareHistory = false;
  }
  await _ssetChoice('share.shareRatings', false);
  shareState.shareRatings = false;
}

// À la connexion : adopte le groupe et le rôle du compte, reprend son
// pseudo/BAC si cet appareil n'en a pas (installation neuve). Groupe nouveau
// pour l'appareil : republie TOUT mon historique et retélécharge celui des amis.
async function _adoptRestored(g, profile, published) {
  const known = shareState.groupId === g.groupId;
  await _applyPublishedChoices(profile);
  if (shareState.groupId && !known) {
    // Le compte n'est pas membre du groupe local : rien à quitter côté serveur.
    await _resetGroupLocal();
  }
  if (!shareState.displayName && g.displayName) {
    shareState.displayName = g.displayName;
    await _sset('share.displayName', g.displayName);
    if (g.shareBac && !shareState.shareBac) {
      shareState.shareBac = true;
      await _sset('share.shareBac', true);
    }
  }
  // Partage jamais réglé sur cet appareil (installation neuve) : allumé avec le
  // groupe. Coupé par l'utilisateur, il le reste, à chaque lancement et connexion.
  if (!shareState.enabled && (await _sget('share.enabled')) == null) {
    shareState.enabled = !profile || profile.shareEnabled;
    await _sset('share.enabled', shareState.enabled);
  }
  // Groupe déjà connu d'ici : index et curseur restent justes. Les effacer à
  // chaque lancement renvoyait tout le journal, et oubliait une suppression pas
  // encore publiée (la boisson restait chez les amis).
  // `published` : envoyées avant une déconnexion. Sans empreinte, celles que le
  // journal a encore repartent, les autres sont retirées.
  // Écrit AVANT le groupe : app fermée entre les deux, tout est refait.
  if (!known) {
    await _sset(`share.cursor.${g.groupId}`, 0);
    await _savePubIndex(Object.fromEntries((published || []).map(uid => [uid, {}])));
  }
  shareState.groupId = g.groupId;
  shareState.creatorId = g.createdBy || null;
  if (g.inviteCode) shareState.inviteCode = formatInviteCode(g.inviteCode);
  await _sset('share.groupId', g.groupId);
  await _sset('share.creatorId', shareState.creatorId);
  if (shareState.inviteCode) await _sset('share.inviteCode', shareState.inviteCode);
  _emit();
  scheduleReconcile();
  if (shareState.enabled) {
    publishMyProfile();
    startTimer();
  } else _publishSharingOff();
}

// « Je suis encore là » (admin : vue admin.members) — au plus toutes les 6 h
// par appareil, sans jamais bloquer le pull.
const TOUCH_INTERVAL_MS = 6 * 3600 * 1000;
let _touchedAt = 0;
// Rencontres en attente ; avec `pos`, dépose d'abord ma position arrondie.
// Best-effort : un échec est rattrapé au pull suivant.
async function _refreshNearby(pos = null) {
  const gid = shareState.groupId;
  if (!shareState.enabled || !shareState.proximity || !gid) return;
  try {
    const list = await getTransport().nearby(gid, pos);
    if (shareState.groupId !== gid || !shareState.proximity) return;
    if (JSON.stringify(list) !== JSON.stringify(shareState.nearby)) {
      shareState.nearby = list;
      _emit();
    }
  } catch (e) {
    try {
      console.warn('[AlcoNote partage] proximité', e);
    } catch (_) {}
  }
}
function _touchMembership(gid) {
  const t = getTransport();
  if (typeof t.touchMember !== 'function' || !gid) return;
  if (Date.now() - _touchedAt < TOUCH_INTERVAL_MS) return;
  _touchedAt = Date.now();
  t.touchMember(gid).catch(() => {/* best-effort : retenté dans 6 h */});
}

// Code d'invitation COURANT du groupe, garanti tant qu'on en est membre.
// Le code stocké localement n'est qu'un CACHE : il disparaît à la
// réinstallation, et il est absent d'un appareil qui a rejoint sans jamais
// créer de groupe. Sans lui plus personne ne peut être invité — et un groupe
// dont l'invitation avait péri devenait définitivement fermé. On le redemande
// donc au serveur, qui en crée un si aucune invitation valide ne subsiste.
// Best-effort : un backend pas encore migré (RPC ensure_invite absente)
// laisse simplement le code local en place.
async function ensureInviteCode({
  force = false
} = {}) {
  if (!shareState.groupId) return null;
  if (shareState.inviteCode && !force) return shareState.inviteCode;
  const t = getTransport();
  if (typeof t.ensureInvite !== 'function') return shareState.inviteCode || null;
  let code = null;
  try {
    const res = await t.ensureInvite(shareState.groupId);
    code = res && res.inviteCode ? formatInviteCode(res.inviteCode) : null;
  } catch (e) {
    try {
      console.warn('[AlcoNote partage] code d’invitation indisponible', e);
    } catch (_) {}
    return shareState.inviteCode || null;
  }
  if (code && code !== shareState.inviteCode) {
    shareState.inviteCode = code;
    await _sset('share.inviteCode', code);
    _emit();
  }
  return shareState.inviteCode || null;
}

// ── Profil (mon profil partagé : pseudo + paramètres BAC opt-in) ──────────
function effectiveShareBac() {
  return !!(shareState.shareBac && shareState.shareHistory);
}
// Toutes les données du calcul peuvent-elles partir ? (accord + serveur migré)
function fullBacShare() {
  return effectiveShareBac() && shareState.bacConsent && shareState.bacColumns;
}

// Mon profil tel que le groupe doit le voir. Sans historique ou sans partage
// du taux, aucun paramètre du calcul ne part. `bacBeta` est TOUJOURS renseigné
// quand le profil est complet (β par défaut sans calibration) : c'est ce qui
// dit aux amis que leur courbe est exactement la mienne.
async function _expectedProfile(db) {
  const s = await db.getAllSettings();
  const on = effectiveShareBac(),
    full = fullBacShare();
  let beta = null;
  if (full) {
    const events = await db.getAllEvents();
    const calib = events.some(e => e.type === 'breath') ? calibrationFromData(events, await db.getAllDrinks()).calibration : null;
    beta = calib ? calib.beta : BAC_BETA0;
  }
  return {
    displayName: shareState.displayName,
    shareBac: on,
    shareHistory: shareState.shareHistory,
    shareRatings: shareState.shareRatings,
    bacWeight: on ? Number(s.userWeight) || null : null,
    bacGender: on ? s.userGender || null : null,
    ...(shareState.bacColumns ? {
      bacHeight: full ? Number(s.userHeight) || null : null,
      bacBirthDate: full ? s.userBirthDate || null : null,
      bacBeta: beta
    } : null)
  };
}

// Dernier profil que le serveur connaît (JSON) ; null = inconnu ou échec.
let _publishedSig = null;
// Publications en file : deux réglages changés coup sur coup partaient en
// parallèle, et l'ancien pouvait arriver en dernier.
let _profileJob = Promise.resolve();
function publishMyProfile() {
  return _profileJob = _profileJob.then(_publishProfileNow);
}
// Partage coupé : le serveur le retient pour mon prochain téléphone. Redit à
// chaque lancement (coupé hors ligne) ; aucune autre donnée ne part.
function _publishSharingOff() {
  return _profileJob = _profileJob.then(async () => {
    if (shareState.enabled || !shareState.groupId) return;
    try {
      await getTransport().stopSharing(shareState.groupId);
    } catch (e) {/* au prochain lancement */}
  });
}
async function _publishProfileNow() {
  if (!shareState.enabled || !shareState.groupId) return;
  try {
    const expected = await _expectedProfile(await waitForDb());
    await getTransport().setProfile({
      ...expected,
      userId: shareState.userId,
      groupId: shareState.groupId,
      shareEnabled: shareState.enabled
    });
    _publishedSig = JSON.stringify(expected);
  } catch (e) {
    // best-effort, mais on trace : un échec ici = pseudo/BAC non publiés
    // (les amis te verraient « Anonyme »). Réessayé au prochain pull.
    _publishedSig = null;
    try {
      console.warn('[AlcoNote partage] publication du profil échouée', e);
    } catch (_) {}
  }
}

// Profil attendu côté serveur vs profil reçu au pull (pur, testable) : vrai
// si le groupe calcule mon taux avec d'autres paramètres que les miens.
function profileNeedsRepublish(serverRow, expected) {
  if (!serverRow || !expected) return false;
  if (!!serverRow.shareBac !== !!expected.shareBac) return true;
  if (['shareHistory', 'shareRatings'].some(k => serverRow[k] !== false !== (expected[k] !== false))) return true;
  if ((serverRow.displayName || '') !== (expected.displayName || '')) return true;
  if (!expected.shareBac) return false;
  const w = v => Number(v) > 0 ? Number(v) : null;
  return ['bacWeight', 'bacHeight', 'bacBeta'].some(k => k in expected && w(serverRow[k]) !== w(expected[k])) || ['bacGender', 'bacBirthDate'].some(k => k in expected && (serverRow[k] || null) !== (expected[k] || null));
}
// Un profil déjà publié avec succès n'est pas renvoyé en boucle (serveur qui
// borne une valeur) ; après un échec, si.
async function _healMyProfile(serverRow) {
  try {
    const expected = await _expectedProfile(await waitForDb());
    const sig = JSON.stringify(expected);
    if (!profileNeedsRepublish(serverRow, expected)) {
      _publishedSig = sig;
      return;
    }
    if (sig !== _publishedSig) await publishMyProfile();
  } catch (e) {/* best-effort */}
}

// ════════════════════════════════════════════════════════════════════════
//  API publique (consommée par friends.jsx et SettingsDrawer)
// ════════════════════════════════════════════════════════════════════════
const shareEngine = {
  state: shareState,
  isAvailable: () => shareState.available,
  // Avant l’effacement local uniquement. Aucune suppression sur le serveur.
  async stopForErase() {
    shareState.enabled = false;
    stopTimer();
    clearTimeout(_recTimer);
    clearTimeout(_pullRetry);
    clearTimeout(_flushTimer);
    await transport?.stopRefresh?.();
  },
  // Le bouton « Rafraîchir » pousse aussi les boissons locales pas encore
  // publiées (reconcile) avant de tirer celles des amis — auto-réparateur si
  // un push avait échoué. Retourne le détail d'erreur éventuel (pour un toast).
  refreshNow: async () => {
    await reconcile();
    await pull();
    return shareState.errorDetail;
  },
  // Ouverture de la fiche d'un ami : ses derniers verres, sans attendre le minuteur.
  refreshIfStale: () => {
    if (Date.now() - (shareState.lastPullAt || 0) > 30_000) pull();
  },
  // Re-télécharge TOUT l'historique partagé du groupe depuis zéro : on remet le
  // curseur à 0 puis on relance le pull (la boucle de drainage récupère toutes
  // les pages). Idempotent (upserts par `uid`). Utilisé par le bouton manuel
  // « Télécharger tout l'historique » sur la fiche d'un ami — utile quand le
  // curseur a déjà dépassé d'anciennes boissons d'un membre.
  pullFullHistory: async () => {
    if (!shareState.groupId) return shareState.errorDetail;
    // Hors-ligne, pull() sort immédiatement SANS poser d'errorDetail : le
    // bouton concluait « Historique à jour » alors que rien n'a été tiré.
    // On répond franchement (et on ne remet pas le cursor à zéro pour rien).
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      shareState.online = false;
      _emit();
      return t('vousNEtesPasConnecte');
    }
    clearTimeout(_pullRetry);
    // Un pull déjà en vol réécrirait le curseur APRÈS notre remise à zéro :
    // on le laisse d'abord se terminer.
    if (_pullPromise) {
      try {
        await _pullPromise;
      } catch (e) {}
    }
    if (!shareState.groupId) return shareState.errorDetail;
    await _sset(`share.cursor.${shareState.groupId}`, 0);
    await reconcile(); // pousse aussi mon back-catalog au passage (auto-réparateur)
    await pull();
    return shareState.errorDetail;
  },
  async setDisplayName(name) {
    // 100 = borne du serveur (clean_shared_profile) : au-delà, le pseudo
    // publié différerait du local et serait republié à chaque lancement.
    const next = (name || '').trim().slice(0, 100);
    await _ssetChoice('share.displayName', next);
    shareState.displayName = next;
    _emit();
    publishMyProfile();
  },
  async setEnabled(on) {
    await _ssetChoice('share.enabled', !!on);
    shareState.enabled = !!on;
    _emit();
    if (shareState.enabled) {
      await ensureIdentityNow();
      startTimer();
      await publishMyProfile();
      scheduleReconcile();
      pull();
    } else {
      stopTimer();
      _publishSharingOff();
      if (shareState.proximity) await this._stopNearby();
    }
  },
  // Proximité : position ARRONDIE (~100 m) déposée à l'ajout d'une boisson,
  // jamais en continu. Éteindre l'efface du serveur tout de suite.
  async setProximity(on) {
    await _ssetChoice('share.proximity', on ? true : null);
    shareState.proximity = !!on;
    if (!on) await this._stopNearby();
    _emit();
  },
  async _stopNearby() {
    shareState.nearby = [];
    try {
      if (shareState.groupId) await getTransport().nearbyStop(shareState.groupId);
    } catch (e) {/* hors ligne : la position ne sert plus au bout d'une heure */}
  },
  // `loc` : { latitude, longitude, accuracy (m) } au moment de l'ajout.
  reportPosition: loc => {
    if (loc.accuracy != null && loc.accuracy > 1000) return undefined; // trop flou pour « moins d'1 km »
    return _refreshNearby({
      lat: Number(loc.latitude.toFixed(3)),
      lng: Number(loc.longitude.toFixed(3))
    });
  },
  // Activer vaut accord sur la liste complète (affichée avant par l'UI).
  async setShareBac(on) {
    // Accord d'abord : coupée entre les deux, l'écriture laisse le partage du
    // taux tel qu'il était, jamais allumé alors que l'app a annoncé un échec.
    await _ssetChoice('share.bacConsent', !!on);
    await _ssetChoice('share.shareBac', !!on);
    shareState.shareBac = shareState.bacConsent = !!on;
    _emit();
    publishMyProfile();
    await reconcile(); // fins de boisson et repas : ajoutés ou retirés
  },
  // Notes / historique détaillé : `false` stocké, `true` = clé supprimée (défaut).
  // Le retrait passe par reconcile → file d'envoi persistante : appliqué au
  // retour du réseau même si l'appareil est hors ligne au moment du choix.
  async setShareRatings(on) {
    await _ssetChoice('share.shareRatings', on ? null : false);
    shareState.shareRatings = !!on;
    _emit();
    publishMyProfile();
    await reconcile();
  },
  async setShareHistory(on) {
    await _ssetChoice('share.shareHistory', on ? null : false);
    shareState.shareHistory = !!on;
    _emit();
    publishMyProfile();
    await reconcile();
  },
  // Favori = préférence PUREMENT LOCALE (rien n'est publié au groupe). Bascule
  // l'ami `userId` en favori (ou le retire si déjà favori). Stocké en setting
  // `share.favoriteId` (null ⇒ la clé est supprimée). La pastille verte du
  // header (HeaderBacStack) ré-affiche via le bump.
  async toggleFavorite(userId) {
    const next = shareState.favoriteId === userId ? null : userId || null;
    await _ssetChoice('share.favoriteId', next);
    shareState.favoriteId = next;
    _emit();
  },
  async createGroup() {
    await ensureIdentityNow();
    const {
      groupId,
      inviteCode
    } = await getTransport().createGroup();
    shareState.groupId = groupId;
    shareState.inviteCode = inviteCode ? formatInviteCode(inviteCode) : null;
    // Je viens de créer le groupe : j'en suis le créateur (le pull le
    // reconfirmera depuis groups.created_by).
    shareState.creatorId = shareState.userId;
    await _sset('share.groupId', groupId);
    if (shareState.inviteCode) await _sset('share.inviteCode', shareState.inviteCode);
    await _sset('share.creatorId', shareState.creatorId);
    _emit();
    await publishMyProfile();
    // Première publication de TOUT l'historique local (index vide). Synchrone
    // (await reconcile) AVANT le pull pour éviter la course où le 1er pull part
    // alors que le back-catalog n'est pas encore enfilé/poussé (sinon les autres
    // ne voient que mon delta). reconcile() enfile + flush.
    await _savePubIndex({});
    await reconcile();
    startTimer();
    pull();
    // Filet : si le backend n'a pas renvoyé de code, on en obtient un tout de
    // suite — un groupe sans code d'invitation est un groupe qu'on ne peut
    // rejoindre d'aucune façon.
    if (!shareState.inviteCode) ensureInviteCode({
      force: true
    }).catch(() => {});
    return {
      groupId,
      inviteCode: shareState.inviteCode
    };
  },
  // Rejoindre un groupe depuis un code d'invitation. Chemin le plus fragile du
  // partage : il combine identité, réseau et état local. Chaque étape est donc
  // explicitement blindée.
  async joinGroup(code) {
    // 1. Le code est normalisé AVANT tout appel : casse, tirets et espaces
    //    d'un copier-coller ne doivent jamais faire échouer une adhésion.
    const norm = normalizeInviteCode(code);
    if (!norm) throw new Error('invalid invite');
    // 2. Identité VÉRIFIÉE (pas seulement lue en cache) : sans jeton valide la
    //    RPC partirait anonyme et le serveur la refuserait (auth.uid() NULL).
    await ensureIdentityNow();
    const prevGroupId = shareState.groupId;
    // Le transport reçoit la forme TRANSMISSIBLE (XXXX-XXXX), celle qui est
    // stockée côté serveur — cf. SupabaseShareTransport.joinGroup.
    const res = await getTransport().joinGroup(formatInviteCode(norm));
    const groupId = res && res.groupId;
    if (!groupId) throw new Error('invalid invite');
    // Groupe retrouvé par son code sur un nouveau téléphone : lecture ratée ⇒
    // rien n'a changé ici, rien n'est publié, on peut réessayer.
    if (groupId !== prevGroupId) await _applyPublishedChoices(await getTransport().myProfile(groupId, shareState.userId));
    // 3. Changement de groupe : on quitte proprement l'ANCIEN (serveur puis
    //    purge locale) avant d'adopter le nouveau. Sans ça le sharedPool
    //    garderait les boissons des anciens amis, et le cursor de l'ancien
    //    groupe traînerait dans les settings.
    if (prevGroupId && prevGroupId !== groupId) {
      // Refusé ou sans réseau : on reste dans l'ancien et l'erreur s'affiche.
      // Avalée, elle laissait mes boissons aux anciens amis. Réessayer suffit.
      await getTransport().leaveGroup();
      await _resetGroupLocal();
    }
    shareState.groupId = groupId;
    shareState.inviteCode = formatInviteCode(res.inviteCode || norm);
    // Créateur INCONNU tant que le pull ne l'a pas reconfirmé depuis
    // groups.created_by : garder celui de l'ancien groupe afficherait à tort
    // le panneau d'administration.
    shareState.creatorId = null;
    await _sset('share.groupId', groupId);
    await _sset('share.creatorId', null);
    if (shareState.inviteCode) await _sset('share.inviteCode', shareState.inviteCode);
    _emit();
    await publishMyProfile();
    // 4. Le code accepté par le serveur EST désormais mon code à transmettre
    //    (pas de refresh forcé : il vient d'être validé, aller en chercher un
    //    autre ne ferait que remplacer un code valide par un autre).
    //    Publie TOUT mon historique au groupe (index vide ⇒ tout « nouveau »),
    //    synchrone AVANT le pull (cf. createGroup) — sinon les autres membres
    //    ne verraient que mon delta après l'arrivée.
    await _savePubIndex({});
    await reconcile();
    startTimer();
    pull();
    return {
      groupId
    };
  },
  ensureInviteCode,
  async leaveGroup() {
    // Le serveur supprime MES lignes (leave_group) ; les autres appareils
    // les purgent par diff de membres à leur prochain pull.
    // Échec ⇒ toujours membre : l'erreur remonte, rien ne change ici.
    await getTransport().leaveGroup();
    await _resetGroupLocal();
  },
  // Expulse `userId` du groupe (il pourra revenir) — créateur uniquement, ou tout membre quand le
  // créateur est inconnu (le serveur RE-vérifie ces droits dans tous les
  // cas). Purge serveur via RPC, puis écho local immédiat (liste + pool)
  // sans attendre le prochain pull. Laisse remonter l'erreur à l'UI (toast).
  async removeMember(userId) {
    if (!shareState.groupId || !userId) return;
    await getTransport().removeMember(shareState.groupId, userId);
    await _dropMemberLocal(userId);
  },
  // Bannir `userId` : comme removeMember (écho local immédiat), plus
  // l'interdiction de revenir et le NOUVEAU code d'invitation du groupe.
  // Créateur uniquement (le serveur re-vérifie). Erreurs remontées à l'UI.
  async banMember(userId) {
    if (!shareState.groupId || !userId) return;
    const res = await getTransport().banMember(shareState.groupId, userId);
    if (res && res.inviteCode) {
      shareState.inviteCode = formatInviteCode(res.inviteCode);
      await _sset('share.inviteCode', shareState.inviteCode);
    }
    await _dropMemberLocal(userId);
  },
  async unbanMember(userId) {
    if (!shareState.groupId || !userId) return;
    await getTransport().unbanMember(shareState.groupId, userId);
  },
  // Bannis du groupe [{ userId, displayName, bannedAt }] — créateur uniquement.
  async listBans() {
    if (!shareState.groupId) return [];
    return getTransport().listBans(shareState.groupId);
  },
  // Connexion à un compte (moteur de compte, account.jsx) : `groups` = mes
  // groupes côté serveur (après fusion éventuelle de l'ancienne identité
  // anonyme). Une identité qui change republie tout sous le nouveau uid ; un
  // groupe local qui n'appartient pas au compte est quitté localement.
  // `sameJournal` : ce journal est la copie de ce compte (account.jsx). Sinon,
  // ce qui avait été publié avant la déconnexion ne dit rien de lui.
  async adoptAccount(userId, groups, {
    sameJournal = false
  } = {}) {
    if (!userId) return;
    const g = pickRestoredGroup(groups, shareState.groupId);
    // Lu AVANT tout changement : ratée, l'adoption attend le prochain lancement.
    const profile = g && g.groupId !== shareState.groupId ? await getTransport().myProfile(g.groupId, userId) : null;
    const before = JSON.parse((await _sget(SIGNED_OUT_KEY)) || 'null');
    await _setIdentity(userId);
    if (g) await _adoptRestored(g, profile, sameJournal && before && before.userId === userId && before.groupId === g.groupId ? before.uids : null);else if (shareState.groupId) await _resetGroupLocal();
    if (before) await _sset(SIGNED_OUT_KEY, null);
    _emit();
    if (shareState.enabled && shareState.groupId) await pull();
  },
  // Ce journal est désormais LE journal du compte (question « Restaurer ? »
  // tranchée) : ce qu'un autre téléphone avait publié et qu'il ne contient pas
  // est retiré, sinon les amis additionnent les deux. Jamais avant la réponse :
  // un téléphone vide effacerait tout chez eux. Noté, donc fait même plus tard.
  async claimJournal(userId) {
    await _sset(CLAIM_KEY, userId);
    scheduleReconcile();
  },
  // Déconnexion : le groupe appartient au compte, il quitte CET appareil
  // (rien n'est supprimé côté serveur). Le journal local reste intact. Ce qui
  // était publié est noté : supprimé d'ici là, ce sera retiré à la reconnexion.
  // Rangé avec le journal : une base vidée par le navigateur perd aussi cette
  // liste, donc ne retire rien chez les amis.
  async signedOut() {
    const {
      userId,
      groupId
    } = shareState;
    const uids = groupId ? await _publishedUids().catch(() => []) : [];
    await _sset(SIGNED_OUT_KEY, uids.length ? JSON.stringify({
      userId,
      groupId,
      uids
    }) : null);
    await _resetGroupLocal();
    shareState.userId = null;
    await _sset('share.userId', null);
    _emit();
  },
  // Relit tout l'état depuis Dexie (après un import ou une restauration).
  reload: () => initShare()
};

// ── Initialisation ────────────────────────────────────────────────────────
let _busSubscribed = false;
async function initShare() {
  try {
    const db = await waitForDb();
    if (!db) return;
    // Une seule lecture : ratée, l'état en mémoire ne bouge pas (clé par clé, un
    // `null` remettait en partage un historique retiré) et on réessaie.
    let s;
    try {
      s = await db.getAllSettings();
    } catch (e) {
      setTimeout(initShare, 2000);
      return;
    }
    stopTimer();
    shareState.userId = s['share.userId'] || null;
    shareState.displayName = s['share.displayName'] || '';
    shareState.enabled = !!s['share.enabled'];
    shareState.shareBac = !!s['share.shareBac'];
    shareState.bacConsent = !!s['share.bacConsent'];
    shareState.bacColumns = !!s['share.bacColumns'];
    shareState.proximity = !!s['share.proximity'];
    shareState.shareRatings = s['share.shareRatings'] !== false;
    shareState.shareHistory = s['share.shareHistory'] !== false;
    shareState.groupId = s['share.groupId'] || null;
    shareState.inviteCode = s['share.inviteCode'] || null;
    shareState.favoriteId = s['share.favoriteId'] || null;
    shareState.creatorId = s['share.creatorId'] || null;
    // N'amorce l'identité au boot que pour un utilisateur déjà actif ; sinon
    // on attend qu'il active le partage (évite un compte anonyme inutile).
    // Pour un utilisateur ACTIF on la VÉRIFIE à chaque boot, même si un
    // userId est en cache : c'est là qu'on répare une session perdue, avant
    // que le premier pull ou une adhésion ne parte sans jeton.
    if (shareState.enabled) {
      try {
        await ensureIdentityNow();
      } catch (e) {/* réessayé à l'activation */}
    }
    shareState.ready = true;
    _emit();

    // Re-pousse les paramètres du taux dès que l'un d'eux change ici.
    if (window.dataBus && window.dataBus.sub && !_busSubscribed) {
      _busSubscribed = true;
      window.dataBus.sub(ch => {
        if (ch === 'drinks' || ch === 'ratings' || ch === 'events' || ch === 'settings' || ch == null) scheduleReconcile();
        if (ch === 'settings' && shareState.enabled && shareState.shareBac) publishMyProfile();
      });
    }
    if (shareState.enabled && shareState.groupId) {
      startTimer();
      pull();
      scheduleReconcile();
      // Code d'invitation manquant (réinstallation, adhésion depuis un autre
      // appareil, groupe créé avant la RPC ensure_invite) : on le récupère en
      // silence, sinon l'utilisateur n'a plus rien à transmettre pour qu'on
      // le rejoigne.
      if (!shareState.inviteCode) ensureInviteCode().catch(() => {});
      // Cicatrisation « une seule fois » : les membres déjà dans un groupe AVANT
      // le correctif de publication n'avaient jamais poussé leur back-catalog.
      // On republie tout l'historique une fois (index vidé ⇒ tout « nouveau »),
      // avec des timestamps courants ⇒ remonte dans le delta des autres sans
      // action de leur part. Gardé par un flag setting pour ne le faire qu'une fois.
      (async () => {
        try {
          if (!(await _sget('share.fullResync.v1'))) {
            await _savePubIndex({});
            await reconcile();
            await _sset('share.fullResync.v1', 1);
          }
        } catch (_) {/* best-effort */}
      })();
    }
  } catch (e) {/* best-effort */}
}
initShare();

// ════════════════════════════════════════════════════════════════════════
//  Hooks React
// ════════════════════════════════════════════════════════════════════════
function useShare() {
  const [, force] = React.useReducer(x => x + 1, 0);
  React.useEffect(() => shareBus.sub(force), []);
  return shareState;
}

// Membres du groupe (hors moi).
function useGroupMembers() {
  const s = useShare();
  return React.useMemo(() => (s.members || []).filter(m => m.userId !== s.userId), [s.members, s.userId]);
}

// Ami favori résolu (objet membre) ou null. Résolution PARESSEUSE : on lit
// `favoriteId` et on le cherche dans les membres courants. Si l'ami a quitté le
// groupe (ou un pull partiel a momentanément vidé la liste), on renvoie null
// sans effacer le choix — il réapparaît dès qu'il revient. Seul `leaveGroup`
// (action volontaire) persiste l'effacement.
function useFavoriteFriend() {
  const s = useShare();
  const members = useGroupMembers();
  // On exige `shareBac` : la pastille verte montre un TAUX. Si l'ami favori
  // coupe le partage de son BAC, la pastille disparaît (plutôt que « — »), et
  // réapparaît s'il le réactive — le choix `favoriteId` n'est pas effacé.
  // On exige aussi `enabled && groupId` : couper le partage (sans quitter le
  // groupe) laisse `members` en mémoire ; sans ce garde-fou la pastille du
  // header survivrait alors que l'onglet Amis, lui, masque déjà la liste.
  return React.useMemo(() => s.enabled && s.groupId && s.favoriteId ? members.find(m => m.userId === s.favoriteId && m.shareBac) || null : null, [s.enabled, s.groupId, s.favoriteId, members]);
}

// Boissons partagées d'un membre (depuis le cache du sharedPool), forme
// compatible StatsTab, + `loading` tant que la 1re lecture n'est pas faite
// (la fiche ami ne flashe plus « aucune donnée » avant l'arrivée des boissons).
// Un bump du shareBus sans écriture du pool ne coûte RIEN : cache à jour →
// même tableau → setState identique → React n'effectue aucun rendu.
function useSharedPool(authorId) {
  const read = () => {
    const m = peekPoolByAuthor();
    return m ? {
      drinks: authorId && m.get(authorId) || EMPTY_POOL,
      loading: false
    } : {
      drinks: EMPTY_POOL,
      loading: true
    };
  };
  const [state, setState] = React.useState(read);
  React.useEffect(() => {
    let alive = true;
    const load = async () => {
      const m = await loadPoolByAuthor().catch(() => null);
      if (!alive || !m) return; // null : lecture ratée, refaite au signal suivant
      const drinks = authorId && m.get(authorId) || EMPTY_POOL;
      setState(prev => prev.drinks === drinks && !prev.loading ? prev : {
        drinks,
        loading: false
      });
    };
    load();
    const off = shareBus.sub(load);
    return () => {
      alive = false;
      off();
    };
  }, [authorId]);
  return state;
}

// Map auteur → boissons du pool ENTIER (Classement : tout le groupe d'un
// coup), + `loading` avant la 1re lecture. Même contrat que useSharedPool :
// init synchrone depuis le cache, et un bump sans écriture du pool renvoie la
// MÊME Map → aucun rendu.
function usePoolByAuthor() {
  const [state, setState] = React.useState(() => {
    const m = peekPoolByAuthor();
    return {
      byAuthor: m || new Map(),
      loading: !m
    };
  });
  React.useEffect(() => {
    let alive = true;
    const load = async () => {
      const m = await loadPoolByAuthor().catch(() => null);
      if (!alive || !m) return; // null : lecture ratée, refaite au signal suivant
      setState(prev => prev.byAuthor === m && !prev.loading ? prev : {
        byAuthor: m,
        loading: false
      });
    };
    load();
    const off = shareBus.sub(load);
    return () => {
      alive = false;
      off();
    };
  }, []);
  return state;
}
function useSharedDrinks(authorId) {
  return useSharedPool(authorId).drinks;
}

// Notes partagées → carte canonique nom→note (pour RatingsContext). Pur.
// La note publiée voyage avec CHAQUE boisson : on garde celle de l'entrée la
// plus récemment publiée (updatedAt), pas la dernière itérée au hasard.
function sharedRatingsMap(drinks) {
  const best = {};
  for (const d of drinks || []) {
    if (!d.rating) continue;
    const k = ratingKey(d.name);
    const t = +d.updatedAt || 0;
    if (!best[k] || t >= best[k].t) best[k] = {
      v: d.rating,
      t
    };
  }
  const out = {};
  for (const k in best) out[k] = best[k].v;
  return out;
}
function useSharedRatings(authorId) {
  const drinks = useSharedDrinks(authorId);
  return React.useMemo(() => sharedRatingsMap(drinks), [drinks]);
}

// Taux courant de chaque membre (pur) : null si le BAC n'est pas partagé.
function friendsBacMap(members, byAuthor) {
  const out = {};
  for (const m of members || []) {
    if (!m || !m.userId) continue;
    if (!m.shareBac) {
      out[m.userId] = null;
      continue;
    }
    const ds = byAuthor && byAuthor.get(m.userId) || EMPTY_POOL;
    if (ds.length === 0 || typeof computeBacOverTime !== 'function') {
      out[m.userId] = 0;
      continue;
    }
    const {
      weight,
      gender,
      opts
    } = memberBac(m, ds);
    const info = computeBacOverTime(ds, weight, gender, opts);
    out[m.userId] = info.current || 0;
  }
  return out;
}
function _sameBacMap(a, b) {
  const ka = Object.keys(a),
    kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (a[k] !== b[k]) return false;
  return true;
}

// BAC courant de chaque membre (recalcul local, tick 60 s). null si pas opt-in.
// Recalcule au tick (le temps passe), quand la liste/profil des membres change
// (clé), ou quand le POOL change (version) — plus à chaque bump anodin du bus.
// Initialisé de façon synchrone depuis le cache : la pastille n'affiche plus
// « — » une frame avant son taux.
function useFriendsBac(members) {
  // La clé encode aussi le profil : un ami qui le change (republié au pull)
  // doit recalculer son BAC, pas rester figé sur l'ancienne closure.
  const key = (members || []).map(memberBacKey).join(',');
  const membersRef = React.useRef(members);
  membersRef.current = members;
  const [map, setMap] = React.useState(() => {
    const cached = peekPoolByAuthor();
    return cached && members && members.length ? friendsBacMap(members, cached) : {};
  });
  React.useEffect(() => {
    // Aucun membre à évaluer (ex. header sans favori) : on évite le timer 60 s
    // et la lecture IndexedDB inutiles, et on repart d'une map vide.
    if (!membersRef.current || membersRef.current.length === 0) {
      setMap(prev => Object.keys(prev).length ? {} : prev);
      return;
    }
    let alive = true;
    let lastVersion = -1;
    const compute = async force => {
      if (!force && lastVersion === _poolVersion) return;
      const version = _poolVersion;
      const byAuthor = await loadPoolByAuthor().catch(() => null);
      if (!alive || !byAuthor) return;
      lastVersion = version;
      const next = friendsBacMap(membersRef.current, byAuthor);
      setMap(prev => _sameBacMap(prev, next) ? prev : next);
    };
    compute(true);
    const id = setInterval(() => compute(true), 60000);
    const off = shareBus.sub(() => compute(false));
    return () => {
      alive = false;
      clearInterval(id);
      off();
    };
  }, [key]);
  return map;
}

// Ordre d'affichage STABLE des membres (pur) : favori d'abord, puis ordre
// alphabétique (fr, sans casse/accents), userId en départage. L'ordre brut
// du serveur changeait d'un pull à l'autre — la liste « sautait ».
function sortGroupMembers(members, favoriteId = null) {
  const name = m => m.displayName || t('anonyme');
  return [...(members || [])].sort((a, b) => {
    const fa = a.userId === favoriteId ? 0 : 1;
    const fb = b.userId === favoriteId ? 0 : 1;
    if (fa !== fb) return fa - fb;
    const c = name(a).localeCompare(name(b), 'fr', {
      sensitivity: 'base'
    });
    if (c) return c;
    return String(a.userId).localeCompare(String(b.userId));
  });
}
Object.assign(window, {
  localizeSharedDrink,
  sharedFingerprint,
  sharedNeedsPublish,
  pullIntervalMs,
  profileNeedsRepublish,
  PULL_OVERLAP_MS,
  shareEngine,
  shareBus,
  getTransport,
  MockShareTransport,
  SupabaseShareTransport,
  useShare,
  useGroupMembers,
  useFavoriteFriend,
  useSharedPool,
  usePoolByAuthor,
  useSharedDrinks,
  useSharedRatings,
  useFriendsBac,
  groupSharedPool,
  sharedRatingsMap,
  scrubTombstone,
  scrubTombstoneRow,
  friendsBacMap,
  sortGroupMembers,
  peekPoolByAuthor,
  loadPoolByAuthor,
  localDrinkToShared,
  tsFromDateTime,
  shareErrorMessage,
  drinkBacExtras,
  publishableMeals,
  sharedDrinkToRow,
  rowToSharedDrink,
  sharedMeals,
  memberSettings,
  memberBac,
  memberBacKey,
  normalizeInviteCode,
  formatInviteCode,
  INVITE_ALPHABET,
  parseGroupsResult,
  pickRestoredGroup,
  authUserFromSupabase
});