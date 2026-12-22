/* AUTO-GENERATED from proto/stats.jsx — do not edit by hand. */
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
// stats.jsx — Tab 3: Statistiques
// Sections: Général, Temporel, Catégorie, Top, BAC, Évolution mensuelle,
// Avancées (la Carte vit dans stats-map.jsx). All sections are collapsible (state persisted in
// localStorage) and read from the real IndexedDB layer via the
// `useDrinks` hook. BAC records are derived client-side from drinks
// (one peak per Widmark session) — no DB writes — so they always stay
// in sync with the underlying data.
//
// Aggregations and sessions are computed once in StatsTab and passed to
// every section via `sp` to avoid recomputing the same sums in three
// places.

const STATS_COLLAPSED_KEY = 'alconote.stats.collapsed';

// `scope` namespaces the persisted key so a friend's StatsTab (storageScope
// 'friend:<id>') keeps its own collapsed/period state without clobbering the
// user's own Stats tab. Empty scope → the original key (unchanged behaviour).
function _statsKey(base, scope) {
  return scope ? `${base}.${scope}` : base;
}
function loadCollapsedSections(scope) {
  try {
    return new Set(JSON.parse(localStorage.getItem(_statsKey(STATS_COLLAPSED_KEY, scope)) || '[]'));
  } catch {
    return new Set();
  }
}
function saveCollapsedSections(set, scope) {
  try {
    localStorage.setItem(_statsKey(STATS_COLLAPSED_KEY, scope), JSON.stringify([...set]));
  } catch {}
}

// One-time cleanup: the BAC-records masking feature was removed (records
// are now read-only), so drop its orphaned localStorage key.
try {
  localStorage.removeItem('alconote.stats.hiddenBacRecords');
} catch {}
const PERIODS = [{
  id: 'today',
  get label() {
    return t('jour');
  }
}, {
  id: 'week',
  get label() {
    return t('semaine');
  }
}, {
  id: 'month',
  get label() {
    return t('mois');
  }
}, {
  id: 'school',
  get label() {
    return t('aScol');
  }
}, {
  id: 'year',
  get label() {
    return t('annee');
  }
}, {
  id: 'all',
  get label() {
    return t('tout');
  }
}];

// BAC level classification — mirrors the legacy app --> never change the messages under no circumstances
const BAC_LEVELS = [{
  max: 500,
  cls: 'caution',
  get text() {
    return t('bacLevel.1');
  },
  color: 'oklch(75% 0.14 95)'
}, {
  max: 1000,
  cls: 'warning',
  get text() {
    return t('bacLevel.2');
  },
  color: 'oklch(68% 0.14 50)'
}, {
  max: 1999,
  cls: 'warning',
  get text() {
    return t('bacLevel.3');
  },
  color: 'oklch(65% 0.15 35)'
}, {
  max: 2999,
  cls: 'danger',
  get text() {
    return t('bacLevel.4');
  },
  color: 'oklch(60% 0.18 25)'
}, {
  max: Infinity,
  cls: 'danger',
  get text() {
    return t('bacLevel.5');
  },
  color: 'oklch(55% 0.20 20)'
}];
function bacLevel(bac) {
  return BAC_LEVELS.find(l => bac <= l.max) || BAC_LEVELS[BAC_LEVELS.length - 1];
}

// ── Period helpers ────────────────────────────────────────────────
function _fmtIso(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function _addDays(d, n) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}
function getPeriodRange(period, anchor) {
  const a = new Date(anchor);
  a.setHours(0, 0, 0, 0);
  const start = new Date(a),
    end = new Date(a);
  switch (period) {
    case 'today':
      break;
    case 'week':
      {
        const dow = a.getDay();
        const monDiff = dow === 0 ? -6 : 1 - dow;
        start.setDate(start.getDate() + monDiff);
        end.setTime(start.getTime());
        end.setDate(end.getDate() + 6);
        break;
      }
    case 'month':
      start.setDate(1);
      end.setMonth(end.getMonth() + 1, 0);
      break;
    case 'year':
      start.setMonth(0, 1);
      end.setMonth(11, 31);
      break;
    case 'school':
      if (a.getMonth() >= 8) {
        start.setMonth(8, 1);
        end.setFullYear(end.getFullYear() + 1, 7, 31);
      } else {
        start.setFullYear(start.getFullYear() - 1, 8, 1);
        end.setMonth(7, 31);
      }
      break;
    case 'all':
      start.setFullYear(2000, 0, 1);
      break;
  }
  return {
    start,
    end
  };
}

// Navigation de période : on ne va JAMAIS dans le futur (une semaine
// prochaine est forcément vide). `canShiftForward` = la période suivante
// commence au plus tard aujourd'hui ; `isCurrentPeriod` = la période affichée
// contient aujourd'hui (sinon on propose « Revenir à aujourd'hui »).
function canShiftForward(period, anchor, now = new Date()) {
  if (period === 'all') return false;
  const next = getPeriodRange(period, shiftAnchor(period, anchor, 1));
  return next.start.getTime() <= now.getTime();
}
function isCurrentPeriod(period, anchor, now = new Date()) {
  if (period === 'all') return true;
  const a = getPeriodRange(period, anchor),
    b = getPeriodRange(period, now);
  return a.start.getTime() === b.start.getTime();
}
function shiftAnchor(period, anchor, dir) {
  const a = new Date(anchor);
  // Décalage mois/année sans débordement de jour : depuis le 31 janvier,
  // +1 mois doit donner février (jour re-clampé), pas le 3 mars — sinon la
  // navigation « mois suivant » saute les mois courts.
  const shiftClamped = apply => {
    const day = a.getDate();
    a.setDate(1);
    apply();
    const last = new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate();
    a.setDate(Math.min(day, last));
  };
  switch (period) {
    case 'today':
      a.setDate(a.getDate() + dir);
      break;
    case 'week':
      a.setDate(a.getDate() + dir * 7);
      break;
    case 'month':
      shiftClamped(() => a.setMonth(a.getMonth() + dir));
      break;
    case 'year':
      shiftClamped(() => a.setFullYear(a.getFullYear() + dir));
      break;
    case 'school':
      shiftClamped(() => a.setFullYear(a.getFullYear() + dir));
      break;
    case 'all':
      break;
  }
  return a;
}
function periodLabel(period, anchor) {
  const {
    start,
    end
  } = getPeriodRange(period, anchor);
  const sM = FR_MONTHS_LONG[start.getMonth()];
  const eM = FR_MONTHS_LONG[end.getMonth()];
  if (period === 'today') {
    return `${FR_DAYS_LONG[start.getDay()]} ${start.getDate()} ${sM}`;
  }
  if (period === 'week') {
    if (start.getMonth() === end.getMonth()) {
      return `${start.getDate()} – ${end.getDate()} ${sM} ${end.getFullYear()}`;
    }
    return `${start.getDate()} ${sM.slice(0, 4)}. – ${end.getDate()} ${eM.slice(0, 4)}. ${end.getFullYear()}`;
  }
  if (period === 'month') {
    return `${sM[0].toUpperCase() + sM.slice(1)} ${start.getFullYear()}`;
  }
  if (period === 'year') {
    return `${start.getFullYear()}`;
  }
  if (period === 'school') {
    return t('annee2', {
      v: start.getFullYear(),
      v2: end.getFullYear()
    });
  }
  return t('depuisLeDebut');
}

// ── Aggregation helpers (used by sections) ────────────────────────
function filterDrinksInRange(drinks, start, end) {
  const sIso = _fmtIso(start),
    eIso = _fmtIso(end);
  return drinks.filter(d => d.date >= sIso && d.date <= eIso);
}

// Clé canonique d'un nom de boisson (trim + lowercase, comme familyKey/
// ratingKey) : TOUT regroupement par nom dans les stats (unicité, Top
// boissons, favori par catégorie) passe par elle — sinon « Pilsner » et
// « pilsner  » divergent d'une section à l'autre.
function drinkNameKey(name) {
  return (name || '').trim().toLowerCase();
}

// Index du max d'un histogramme, ou null si tout est à zéro — évite de
// désigner « 0h » / « Dimanche » comme pointe en l'absence de données
// exploitables (indexOf(0) === 0 mentait).
function peakIndex(arr) {
  let best = null,
    bestV = 0;
  for (let i = 0; i < (arr || []).length; i++) {
    if (arr[i] > bestV) {
      bestV = arr[i];
      best = i;
    }
  }
  return best;
}

// Gate de pertinence : une card/section ne se rend que pour les périodes
// où elle a du sens (cf. matrice « Pertinence par période », docs/stats.md).
function inPeriods(period, list) {
  return list.includes(period);
}

// Roll up totals (drink count, cL of liquid, grams of pure alcohol,
// unique-name set) plus per-category / per-hour / per-day-of-week
// histograms used by every section above the BAC block.
function aggregateGeneral(drinks) {
  const stats = {
    count: drinks.length,
    volumeCl: 0,
    grams: 0,
    unique: new Set(),
    byCategory: {},
    byHour: Array(24).fill(0),
    byDow: [0, 0, 0, 0, 0, 0, 0]
  };
  for (const d of drinks) {
    const cl = toCl(d.quantity, d.unit);
    stats.volumeCl += cl;
    stats.grams += ethanolGrams(cl, d.alcoholContent); // réutilise `cl` déjà calculé
    // Même normalisation que familyKey/ratingKey (trim + lowercase) : une
    // « Pilsner » saisie avec un espace parasite ne compte pas double.
    stats.unique.add(drinkNameKey(d.name));
    const cat = canonicalCat(d.category) || 'Autre';
    stats.byCategory[cat] = (stats.byCategory[cat] || 0) + 1;
    const hour = parseInt((d.time || '00:00').split(':')[0], 10);
    if (!isNaN(hour) && hour >= 0 && hour < 24) stats.byHour[hour] = (stats.byHour[hour] || 0) + 1;
    const dow = new Date((d.date || '') + 'T00:00:00').getDay();
    if (!isNaN(dow)) stats.byDow[dow] += 1;
  }
  stats.uniqueCount = stats.unique.size;
  return stats;
}

// Sessions avec alcoolémie (taux > 0) — exclut les sessions « légères ».
function bacSessionsOnly(sessions) {
  return (sessions || []).filter(s => s && !s.light);
}

// Total time within `range` where BAC > 0 (= sum of session intervals
// clamped to the period bounds and to `nowMs`: the tail still ahead of an
// ongoing session has not been lived yet). Returns milliseconds.
function computeBourreTime(sessions, range, nowMs = Date.now()) {
  if (!sessions || sessions.length === 0 || !range) return 0;
  const startMs = range.start.getTime();
  // `range.end` is set to 00:00 of the last day in the period; expand
  // to "end of that day" so a session that finishes at 23:59 still
  // counts within the period.
  const endMs = Math.min(_addDays(range.end, 1).getTime(), nowMs);
  let total = 0;
  for (const s of sessions) {
    if (s.light) continue; // taux resté à 0 : pas « bourré »
    const a = Math.max(s.startTs, startMs);
    const b = Math.min(s.endTs, endMs);
    if (b > a) total += b - a;
  }
  return total;
}

// Jour auquel une boisson appartient pour les séries et les jours sobres : un
// verre bu avant 6 h prolonge la soirée de la veille. Les autres stats
// (volumes, dépenses, calendrier) gardent la date saisie.
const DAY_CUTOFF = '06:00';
function drinkDay(d) {
  return d.time && d.time < DAY_CUTOFF ? _fmtIso(_addDays(new Date(`${d.date}T00:00`), -1)) : d.date;
}
// « Aujourd'hui » au même sens : à 2 h du matin, on est encore hier soir.
function currentDrinkDay(now = new Date()) {
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  return localTime(new Date(now)) < DAY_CUTOFF ? _addDays(day, -1) : day;
}

// Les boissons à 0 % restent dans les volumes, les prix et les sessions.
// Avec `range`, passer TOUT le journal : un verre bu dans la nuit qui suit la
// plage appartient à son dernier jour.
function alcoholDates(drinks, range = null) {
  const lo = range && _fmtIso(range.start),
    hi = range && _fmtIso(range.end);
  const dates = new Set();
  for (const d of drinks || []) {
    if (!d.date || !(Number(d.alcoholContent) > 0)) continue;
    const day = drinkDay(d);
    if (!range || day >= lo && day <= hi) dates.add(day);
  }
  return dates;
}

// Consecutive-day drinking streak. Tolerant: streak is still valid if
// the user drank yesterday but not yet today (avoids resetting at
// midnight). Returns 0 when the most recent drink is older than
// yesterday.
function computeStreak(drinks, now = new Date()) {
  if (!drinks || drinks.length === 0) return 0;
  const drinkDays = alcoholDates(drinks);
  if (drinkDays.size === 0) return 0;
  const today = currentDrinkDay(now);
  const yesterday = _addDays(today, -1);
  let cursor;
  if (drinkDays.has(_fmtIso(today))) cursor = new Date(today);else if (drinkDays.has(_fmtIso(yesterday))) cursor = new Date(yesterday);else return 0;
  let streak = 0;
  while (drinkDays.has(_fmtIso(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

// All-time best: the longest run of consecutive calendar days that each
// had at least one alcoholic drink, anywhere in the history.
function computeStreakRecord(drinks) {
  if (!drinks || drinks.length === 0) return 0;
  const days = [...alcoholDates(drinks)].sort();
  if (days.length === 0) return 0;
  let best = 1,
    run = 1;
  for (let i = 1; i < days.length; i++) {
    const prev = new Date(days[i - 1] + 'T00:00');
    const expected = _fmtIso(_addDays(prev, 1));
    run = days[i] === expected ? run + 1 : 1;
    if (run > best) best = run;
  }
  return best;
}

// Durée moyenne d'une session (h) et écart moyen entre sessions consécutives
// (jours) : Σ (start[i] − end[i−1]) / (N−1) — le par-paire, pas l'étendue
// totale (qui dérive dès que l'espacement varie). Helper pur, testable.
function sessionGapStats(sessions) {
  const xs = sessions || [];
  const avgDurationH = xs.length ? xs.reduce((s, x) => s + (x.endTs - x.startTs), 0) / xs.length / 3600_000 : 0;
  let meanGapDays = 0;
  if (xs.length >= 2) {
    let totalGap = 0;
    for (let i = 1; i < xs.length; i++) totalGap += xs[i].startTs - xs[i - 1].endTs;
    meanGapDays = totalGap / (xs.length - 1) / 86400_000;
  }
  return {
    avgDurationH,
    meanGapDays
  };
}

// Nombre de jours SANS alcool enregistré dans [range.start, min(range.end, clampEnd)].
// `clampEnd` (minuit local) évite de compter les jours futurs de la période
// courante ; null = couvrir la période entière (période déjà passée).
// `drinks` = tout le journal (cf. alcoholDates : la nuit qui suit la plage).
function soberDaysInRange(drinks, range, clampEnd = null) {
  const drinkDays = alcoholDates(drinks);
  let last = range.end;
  if (clampEnd != null && clampEnd < last) last = clampEnd;
  if (last < range.start) return 0;
  let count = 0;
  for (let d = new Date(range.start); d <= last; d = _addDays(d, 1)) {
    if (!drinkDays.has(_fmtIso(d))) count++;
  }
  return count;
}

// Part de vie passée bourré depuis la première boisson (%) : temps BAC>0
// strictement jusqu'à `nowMs` (pas la queue projetée) sur (now − first).
function pctBourreAllTime(sessions, firstTs, nowMs) {
  if (firstTs == null) return 0;
  let bourreToNow = 0;
  for (const s of sessions || []) {
    if (s.light) continue; // taux resté à 0 : pas « bourré »
    const a = Math.max(s.startTs, firstTs);
    const b = Math.min(s.endTs, nowMs);
    if (b > a) bourreToNow += b - a;
  }
  const span = nowMs - firstTs;
  return span > 0 ? Math.min(100, bourreToNow / span * 100) : 0;
}

// Taux moyen PAR SESSION : moyenne des taux intra-session (∫ bac dt / durée,
// `avgBac` de computeBACSessions) sur les sessions fournies. En mg/L.
// null quand aucune session exploitable. Helper pur, testable.
function meanSessionBac(sessions) {
  const xs = (sessions || []).filter(s => s.avgBac > 0);
  return xs.length ? xs.reduce((s, x) => s + x.avgBac, 0) / xs.length : null;
}

// Sessions d'une période (helper pur, testable) : les sessions COMPLÈTES
// (calculées sur tout l'historique) ayant au moins une boisson datée dans
// [range.start, range.end]. Recalculer les sessions sur les seules boissons
// de la période coupait une soirée à cheval sur minuit (ou sur dimanche →
// lundi) en deux : pic, durée et nombre de sessions faux.
function sessionsForRange(allSessions, range) {
  if (!range) return [];
  const sIso = _fmtIso(range.start),
    eIso = _fmtIso(range.end);
  return (allSessions || []).filter(s => (s.drinks || []).some(d => d.date >= sIso && d.date <= eIso));
}

// Nombre de jours ÉCOULÉS d'une période : de range.start à min(range.end,
// aujourd'hui) inclus (≥ 1). Une période passée → sa durée complète. Les
// moyennes « /jour » et « /sem. » d'une période en cours se divisent par ce
// nombre (et non par la durée totale du mois, qui les sous-estimait).
function elapsedDays(range, now = new Date()) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const last = range.end < today ? range.end : today;
  return Math.max(1, Math.round((last - range.start) / 86400000) + 1);
}

// Plage de comparaison « à date » (helper pur) : quand la période affichée
// contient aujourd'hui, la période précédente est TRONQUÉE au même nombre de
// jours écoulés (10 premiers jours d'août vs 10 premiers jours de septembre)
// — comparer une période entamée à une période complète affichait une baisse
// systématique. Période passée → période précédente complète.
function comparisonRange(range, prevRange, now = new Date()) {
  if (!prevRange) return null;
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  if (!(today >= range.start && today <= range.end)) return prevRange;
  const n = elapsedDays(range, now);
  const end = _addDays(prevRange.start, n - 1);
  return {
    start: prevRange.start,
    end: end < prevRange.end ? end : prevRange.end
  };
}

// Render a duration in ms as "Xj Yh", "Xh Ymm", "Xm" — picks the
// largest unit that gives a non-trivial number. Returns "—" for ≤ 0.
function fmtBourreTime(ms) {
  if (!ms || ms <= 0) return '—';
  const totalMin = Math.round(ms / 60_000);
  if (totalMin < 60) return `${totalMin}m`;
  const totalH = totalMin / 60;
  if (totalH < 24) {
    const h = Math.floor(totalH);
    const m = totalMin - h * 60;
    return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
  }
  const days = Math.floor(totalMin / 1440);
  const h = Math.round((totalMin - days * 1440) / 60);
  // The rounded hour can hit 24 (e.g. 1j 23h45 → "1j 24h"); carry it.
  if (h === 24) return `${days + 1}j`;
  return h === 0 ? `${days}j` : `${days}j ${h}h`;
}

// Durée en heures → "2h16" (formateur UNIQUE des contextes BAC : cellules
// Retour à zéro, mini-stats de prévision). Arrondi à la minute d'abord
// pour éviter "3h60" (3.999 h → "4h00"). "—" si ≤ 0 (déjà à zéro).
// Distinct de fmtH (TemporalSection, style "2h 16") et fmtBourreTime (jours).
function fmtDurationHM(h) {
  if (!h || h <= 0) return '—';
  const totalMin = Math.round(h * 60);
  const hh = Math.floor(totalMin / 60),
    mm = totalMin % 60;
  return `${hh}h${String(mm).padStart(2, '0')}`;
}
// ── Main StatsTab ─────────────────────────────────────────────────
// `storageScope` namespaces the persisted period/collapsed state; `hideMap` /
// `hideBac` drop the sections that have no shared data for a friend's view
// (no GPS shared → no map; BAC only when the friend opted in to share body
// params). Defaults keep the user's own Stats tab identical.
// `bacAvailable` (défaut true = vue perso) : passé à false par FriendStatsView
// pour un ami qui ne partage pas son poids/sexe — on masque alors les cellules
// dérivées du modèle Widmark (Sessions / Temps bourré / % bourré) qui seraient
// sinon calculées avec un poids par défaut (70 kg) donc fausses.
function StatsTab({
  storageScope = '',
  hideMap = false,
  hideBac = false,
  hidePrice = false,
  bacAvailable = true,
  reorderRef,
  focusRequest,
  sessionOwnerName = null
} = {}) {
  const {
    drinks,
    loading
  } = useDrinks();
  const settings = useSettings();
  // Plusieurs sections peignent des couleurs de catégorie (donut, sessions,
  // spotlight…) : l'abonnement palette au niveau du tab re-rend toutes les
  // sections (non memoïsées) quand une teinte change (cf. useCatPalette).
  useCatPalette();
  const [period, setPeriod] = React.useState(() => {
    try {
      const saved = localStorage.getItem(_statsKey('alconote.stats.period', storageScope));
      if (PERIODS.some(p => p.id === saved)) return saved;
    } catch {}
    return 'week';
  });
  const [anchor, setAnchor] = React.useState(() => new Date());
  const [collapsed, setCollapsed] = React.useState(() => loadCollapsedSections(storageScope));
  const [sectionOrder, saveSectionOrder] = useSectionOrder();
  const [hiddenSections, saveHiddenSections] = useHiddenSections();
  const [reorderMode, setReorderMode] = React.useState(false);
  // Section demandée explicitement (focusRequest : tap sur la pastille BAC)
  // affichée même si masquée — jusqu'au prochain passage par Personnaliser,
  // où le choix « masquée » de l'utilisateur reprend la main.
  const [forcedId, setForcedId] = React.useState(null);
  const openCustomize = React.useCallback(() => {
    setForcedId(null);
    setReorderMode(true);
  }, []);
  if (reorderRef) reorderRef.current = openCustomize;
  // Page de stats d'UNE session (tap dans la liste « Sessions »). Montée ICI
  // (sous les contextes de la vue : mes boissons, ou celles d'un ami).
  const [openSessionId, setOpenSessionId] = React.useState(null);
  const onOpenSession = React.useCallback(s => setOpenSessionId(s.id), []);
  // Wrapped (bilan en cartes) : Mois / Année, sur MA vue uniquement.
  const [wrappedOpen, setWrappedOpen] = React.useState(false);
  React.useEffect(() => {
    try {
      localStorage.setItem(_statsKey('alconote.stats.period', storageScope), period);
    } catch {}
  }, [period, storageScope]);

  // Demande de focus externe (tap sur la pastille BAC de l'en-tête) :
  // période éventuelle, sortie du mode réorganisation, section dépliée puis
  // amenée à l'écran. La section peut ne pas exister encore (onglet tout
  // juste monté, données en chargement) → quelques essais espacés.
  const scrollRef = React.useRef(null);
  React.useEffect(() => {
    if (!focusRequest || !focusRequest.id) return;
    const {
      id
    } = focusRequest;
    if (focusRequest.period) {
      setPeriod(focusRequest.period);
      setAnchor(new Date());
    }
    setReorderMode(false);
    setForcedId(id);
    setCollapsed(prev => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      saveCollapsedSections(next, storageScope);
      return next;
    });
    let tries = 0,
      timer = null;
    const attempt = () => {
      const root = scrollRef.current;
      const el = root && root.querySelector(`[data-stats-section="${id}"]`);
      if (el) {
        const top = el.offsetTop - 8;
        if (typeof root.scrollTo === 'function') {
          try {
            root.scrollTo({
              top,
              behavior: 'smooth'
            });
            return;
          } catch {}
        }
        root.scrollTop = top;
        return;
      }
      if (++tries < 20) timer = setTimeout(attempt, 60);
    };
    timer = setTimeout(attempt, 60);
    return () => clearTimeout(timer);
  }, [focusRequest, storageScope]);
  const toggleSection = id => {
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);else next.add(id);
      saveCollapsedSections(next, storageScope);
      return next;
    });
  };
  const range = React.useMemo(() => getPeriodRange(period, anchor), [period, anchor]);
  const allRange = React.useMemo(() => {
    if (period !== 'all') return range;
    if (drinks.length === 0) return range;
    const sorted = [...drinks].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const start = new Date(sorted[0].date + 'T00:00');
    return {
      start,
      end: range.end
    };
  }, [period, range, drinks]);

  // Période précédente COMPLÈTE (courbe « Cumul vs période précédente ») et
  // plage de comparaison « à date » (badges Δ%) — cf. comparisonRange. Pour
  // 'all' il n'y a pas de période précédente.
  const prevFullRange = React.useMemo(() => {
    if (period === 'all') return null;
    const prevAnchor = shiftAnchor(period, anchor, -1);
    return getPeriodRange(period, prevAnchor);
  }, [period, anchor]);
  const prevRange = React.useMemo(() => comparisonRange(range, prevFullRange), [range, prevFullRange]);
  const inRange = React.useMemo(() => filterDrinksInRange(drinks, allRange.start, allRange.end), [drinks, allRange]);
  const inPrevRange = React.useMemo(() => prevRange ? filterDrinksInRange(drinks, prevRange.start, prevRange.end) : null, [drinks, prevRange]);
  const inPrevFullRange = React.useMemo(() => prevFullRange ? filterDrinksInRange(drinks, prevFullRange.start, prevFullRange.end) : null, [drinks, prevFullRange]);

  // Hoisted aggregations: every section reads from the same memo so we
  // never recompute the same sum/session in three places. The Widmark
  // params come from settings and feed `computeBACSessions` so a
  // session reflects the user's real elimination rate.
  const weight = Number(settings.userWeight) || DEFAULT_WEIGHT_KG;
  const gender = settings.userGender || 'male';
  // Profil Watson + repas (vide pour la fiche d'un ami : EventsContext neutre).
  const bacOpts = useBacOpts();
  const agg = React.useMemo(() => aggregateGeneral(inRange), [inRange]);
  const prevAgg = React.useMemo(() => inPrevRange ? aggregateGeneral(inPrevRange) : null, [inPrevRange]);
  // Sessions calculées UNE fois sur tout l'historique (le modèle Widmark a
  // besoin de la continuité : une soirée à cheval sur minuit reste UNE
  // session), puis sélectionnées par période via sessionsForRange.
  // Cache commun (cachedBACSessions, clé = tableau de boissons) : l'Historique
  // « Par session » et la page d'une session lisent les MÊMES objets.
  const allSessions = React.useMemo(() => cachedBACSessions(drinks, weight, gender, bacOpts), [drinks, weight, gender, bacOpts]);
  const sessions = React.useMemo(() => sessionsForRange(allSessions, allRange), [allSessions, allRange]);
  const prevSessions = React.useMemo(() => prevRange ? sessionsForRange(allSessions, prevRange) : null, [allSessions, prevRange]);
  const streak = React.useMemo(() => computeStreak(drinks), [drinks]);
  const streakRecord = React.useMemo(() => computeStreakRecord(drinks), [drinks]);
  // Temps BAC>0 clampé aux bornes de la période (computeBourreTime clampe).
  const bourreMs = React.useMemo(() => computeBourreTime(allSessions, allRange), [allSessions, allRange]);
  const prevBourreMs = React.useMemo(() => prevRange ? computeBourreTime(allSessions, prevRange) : null, [allSessions, prevRange]);

  // Tap sur une case du Calendrier : ouvre ce jour (ou ce mois) et remonte
  // en haut de l'onglet pour montrer les stats correspondantes.
  const pickPeriod = React.useCallback((p, date) => {
    setReorderMode(false);
    setPeriod(p);
    setAnchor(new Date(date));
    const root = scrollRef.current;
    if (root) {
      try {
        root.scrollTo({
          top: 0,
          behavior: 'smooth'
        });
      } catch {
        root.scrollTop = 0;
      }
    }
  }, []);
  const sp = {
    collapsed,
    toggleSection,
    period,
    drinks: inRange,
    allDrinks: drinks,
    prevDrinks: inPrevRange,
    prevRange,
    prevFullDrinks: inPrevFullRange,
    prevFullRange,
    settings,
    range: allRange,
    anchor,
    onPickPeriod: pickPeriod,
    agg,
    prevAgg,
    sessions,
    prevSessions,
    allSessions,
    streak,
    streakRecord,
    bourreMs,
    prevBourreMs,
    weight,
    gender,
    bacOpts,
    bacAvailable,
    hidePrice,
    onOpenSession
  };

  // Sections disponibles, dans l'ordre personnalisé (les flags de la vue
  // ami continuent de filtrer APRÈS l'ordre — l'ordre reste global).
  const availableSections = React.useMemo(() => {
    const flags = {
      hideBac,
      hideMap,
      hidePrice,
      hideCompanions: storageScope !== ''
    };
    return sectionOrder.map(id => STATS_SECTIONS.find(s => s.id === id)).filter(s => s && !(s.hide && s.hide(flags)));
  }, [sectionOrder, hideBac, hideMap, hidePrice, storageScope]);
  // … moins celles que l'utilisateur a masquées (sauf `forcedId`).
  const visibleSections = React.useMemo(() => visibleStatsSections(availableSections, hiddenSections, forcedId), [availableSections, hiddenSections, forcedId]);
  const hiddenCount = availableSections.length - visibleSections.length;

  // La réorganisation n'est proposée que sur MA vue (la vue ami suit
  // l'ordre personnel, sans l'éditer).
  const canReorder = storageScope === '';

  // Pas encore chargé : ne rien afficher plutôt que de flasher l'état
  // vide une frame avant l'arrivée des données IndexedDB.
  if (loading) return null;

  // Aucune boisson nulle part : un seul message, pas de sélecteur de
  // période (il n'y a rien à parcourir) ni de sections vides.
  if (drinks.length === 0) {
    return /*#__PURE__*/React.createElement("div", {
      style: {
        display: 'flex',
        flexDirection: 'column',
        height: '100%'
      }
    }, /*#__PURE__*/React.createElement("div", {
      "data-tab-scroll": true,
      style: {
        flex: 1,
        overflow: 'auto',
        padding: '0 16px 120px'
      }
    }, /*#__PURE__*/React.createElement(StatsEmptyState, {
      scope: "global"
    })));
  }

  // Mode « Réorganiser » : les sections deviennent des lignes compactes
  // à glisser ; le sélecteur de période s'efface pour donner la place.
  if (reorderMode && canReorder) {
    return /*#__PURE__*/React.createElement("div", {
      style: {
        display: 'flex',
        flexDirection: 'column',
        height: '100%'
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        flex: 1,
        overflow: 'auto',
        padding: '0 16px 120px'
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        padding: '4px 4px 16px'
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        fontFamily: fontSerif,
        fontSize: 18,
        color: T.ink,
        fontStyle: 'italic',
        letterSpacing: -0.3
      }
    }, t('personnaliserLesSections')), /*#__PURE__*/React.createElement("button", {
      type: "button",
      onClick: () => setReorderMode(false),
      style: {
        border: 'none',
        fontFamily: 'inherit',
        cursor: 'pointer',
        background: T.accent,
        color: T.accentInk,
        fontWeight: 600,
        fontSize: 12,
        padding: '8px 14px',
        borderRadius: 10,
        flexShrink: 0
      }
    }, t('termine'))), /*#__PURE__*/React.createElement("div", {
      style: {
        color: T.muted,
        fontSize: 10.5,
        padding: '0 4px 14px',
        lineHeight: 1.5
      }
    }, t('glisseUneSectionParSa')), /*#__PURE__*/React.createElement(SectionReorderList, {
      sections: availableSections,
      onChange: saveSectionOrder,
      hidden: hiddenSections,
      onToggleHidden: id => saveHiddenSections(toggleHiddenSection(hiddenSections, id))
    })));
  }

  // Période sélectionnée vide : le sélecteur et la navigation restent
  // (pour aller voir ailleurs), seules les sections `keepWhenEmpty` (le BAC
  // en direct) restent rendues, et le message « Pas de données » vient EN
  // BAS de page, sous elles.
  const hasPeriodData = inRange.length > 0;
  const shownSections = visibleSections.filter(s => (s.periods || ALL_PERIODS).includes(period)).filter(s => hasPeriodData || (s.keepWhenEmpty || []).includes(period));
  sp.hasPeriodData = hasPeriodData;
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      height: '100%'
    }
  }, /*#__PURE__*/React.createElement(PeriodSwitcher, {
    period: period,
    onChange: p => {
      setPeriod(p);
      setAnchor(new Date());
    }
  }), /*#__PURE__*/React.createElement("div", {
    ref: scrollRef,
    "data-tab-scroll": true,
    style: {
      flex: 1,
      overflow: 'auto',
      padding: '0 16px 120px',
      position: 'relative'
    }
  }, /*#__PURE__*/React.createElement(PeriodNav, {
    period: period,
    anchor: anchor,
    onShift: d => setAnchor(shiftAnchor(period, anchor, d)),
    onReset: () => setAnchor(new Date())
  }), canReorder && WRAPPED_PERIODS.includes(period) && /*#__PURE__*/React.createElement(WrappedEntry, {
    label: periodLabel(period, anchor),
    onOpen: () => setWrappedOpen(true)
  }), shownSections.map(({
    id,
    Comp
  }) => /*#__PURE__*/React.createElement(Comp, _extends({
    key: id
  }, sp))), !hasPeriodData && /*#__PURE__*/React.createElement(StatsEmptyState, {
    scope: "period"
  }), hasPeriodData && shownSections.length === 0 && hiddenCount > 0 && /*#__PURE__*/React.createElement(StatsEmptyState, {
    scope: "hidden"
  }), hiddenCount > 0 && /*#__PURE__*/React.createElement(HiddenSectionsNote, {
    count: hiddenCount,
    onCustomize: canReorder ? openCustomize : null
  })), wrappedOpen && /*#__PURE__*/React.createElement(WrappedPortal, {
    period: period,
    anchor: anchor,
    onClose: () => setWrappedOpen(false)
  }), openSessionId && /*#__PURE__*/React.createElement(SessionStatsPortal, {
    key: openSessionId,
    sessionId: openSessionId,
    onClose: () => setOpenSessionId(null),
    canEdit: storageScope === '',
    hideMap: hideMap,
    hidePrice: hidePrice,
    ownerName: sessionOwnerName || null
  }));
}

// État vide de l'onglet Stats — remplace les sections quand il n'y a
// rien à agréger (aucune boisson au global, ou période sans donnée).
function StatsEmptyState({
  scope
}) {
  return /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '48px 22px',
      textAlign: 'center'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      justifyContent: 'center',
      marginBottom: 14,
      color: T.muted
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: scope === 'hidden' ? Ic.eyeOff : Ic.bars,
    size: 30
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: 18,
      color: T.ink,
      letterSpacing: -0.3,
      marginBottom: 8
    }
  }, scope === 'hidden' ? t('sectionsMasquees') : t('pasDeDonneesDisponibles')), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: T.muted,
      lineHeight: 1.6,
      maxWidth: 260,
      margin: '0 auto'
    }
  }, scope === 'global' ? t('ajouteTaPremiereBoissonAvec') : scope === 'hidden' ? t('toutesLesSectionsDeCette') : t('aucuneBoissonEnregistreeSurCette')));
}

// Rappel discret en bas de page : des sections sont masquées (sinon elles
// « disparaissent » sans explication). Lien vers le mode Personnaliser sur
// ma vue ; simple mention dans la vue ami (qui suit mes préférences).
function HiddenSectionsNote({
  count,
  onCustomize
}) {
  const label = tn('sectionMasquee', count);
  const style = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    margin: '4px auto 0',
    color: T.muted,
    fontSize: 10,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    fontWeight: 500
  };
  if (!onCustomize) {
    return /*#__PURE__*/React.createElement("div", {
      style: style
    }, /*#__PURE__*/React.createElement(SvgIcon, {
      icon: Ic.eyeOff,
      size: 12
    }), " ", label);
  }
  return /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onCustomize,
    "aria-label": t('personnaliserLesSections2', {
      label: label
    }),
    style: {
      ...ghostButton,
      ...style,
      padding: '6px 10px'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.eyeOff,
    size: 12
  }), " ", label, ' ', t('personnaliser2'));
}
function PeriodSwitcher({
  period,
  onChange
}) {
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      padding: '4px 16px 14px',
      overflowX: 'auto',
      scrollbarWidth: 'none'
    }
  }, /*#__PURE__*/React.createElement("div", {
    role: "tablist",
    "aria-label": t('periode'),
    style: {
      display: 'flex',
      gap: 2,
      padding: 3,
      background: T.surface2,
      borderRadius: 12,
      border: `1px solid ${T.rule}`,
      flexShrink: 0
    }
  }, PERIODS.map(p => /*#__PURE__*/React.createElement("button", {
    key: p.id,
    type: "button",
    role: "tab",
    "aria-selected": period === p.id,
    onClick: () => onChange(p.id),
    style: {
      padding: '6px 12px',
      borderRadius: 9,
      cursor: 'pointer',
      background: period === p.id ? T.accent : 'transparent',
      color: period === p.id ? T.accentInk : T.ink2,
      fontSize: 12,
      fontWeight: period === p.id ? 600 : 400,
      letterSpacing: -0.1,
      whiteSpace: 'nowrap',
      border: 'none',
      fontFamily: 'inherit'
    }
  }, p.label))));
}
function PeriodNav({
  period,
  anchor,
  onShift,
  onReset
}) {
  const label = periodLabel(period, anchor);
  const now = new Date();
  const canBack = period !== 'all';
  const canFwd = canShiftForward(period, anchor, now);
  const current = isCurrentPeriod(period, anchor, now);
  const arrowBtn = (icon, dir, label, enabled) => /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => enabled && onShift(dir),
    disabled: !enabled,
    "aria-label": label,
    style: {
      width: 32,
      height: 32,
      borderRadius: 10,
      background: T.surface2,
      display: 'grid',
      placeItems: 'center',
      color: T.ink2,
      border: `1px solid ${T.rule}`,
      cursor: enabled ? 'pointer' : 'not-allowed',
      opacity: enabled ? 1 : 0.4,
      padding: 0,
      fontFamily: 'inherit',
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: icon,
    size: 14
  }));
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '0 4px 18px',
      gap: 8
    }
  }, arrowBtn(Ic.chevL, -1, t('periodePrecedente'), canBack), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0,
      textAlign: 'center'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 18,
      color: T.ink,
      fontStyle: 'italic',
      letterSpacing: -0.3,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis'
    }
  }, label), !current && onReset && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onReset,
    style: {
      ...ghostButton,
      marginTop: 4,
      color: T.accent,
      fontSize: 10,
      letterSpacing: 0.3,
      textTransform: 'uppercase',
      fontWeight: 500,
      display: 'inline-flex',
      alignItems: 'center',
      gap: 4
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.refresh,
    size: 10
  }), ' ', t('revenirAAujourdHui'))), arrowBtn(Ic.chevR, 1, t('periodeSuivante'), canFwd));
}
function StatSection({
  id,
  title,
  action,
  children,
  sub,
  collapsed,
  toggleSection
}) {
  const isOpen = !collapsed.has(id);
  return /*#__PURE__*/React.createElement("section", {
    "data-stats-section": id,
    style: {
      marginBottom: 14,
      background: T.surface,
      borderRadius: 16,
      border: `1px solid ${T.rule}`,
      overflow: 'hidden'
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => toggleSection(id),
    "aria-expanded": isOpen,
    "aria-controls": `alco-section-${id}`,
    style: {
      width: '100%',
      textAlign: 'left',
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      cursor: 'pointer',
      padding: '12px 14px',
      background: 'transparent',
      borderTop: 'none',
      borderLeft: 'none',
      borderRight: 'none',
      borderBottom: isOpen ? `1px solid ${T.rule}` : 'none',
      fontFamily: 'inherit',
      color: 'inherit'
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted,
      transition: 'transform 0.2s ease',
      transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
      display: 'flex',
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.chev,
    size: 12
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      letterSpacing: 0.2,
      fontWeight: 500
    }
  }, title), sub && /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10.5,
      marginTop: 2,
      letterSpacing: 0.1,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, sub)), action), /*#__PURE__*/React.createElement(Collapse, {
    open: isOpen
  }, /*#__PURE__*/React.createElement("div", {
    id: `alco-section-${id}`,
    style: {
      padding: 12
    }
  }, children)));
}

// ── Registry des sections + ordre personnalisé ────────────────────
// Source unique de vérité pour les sections de l'onglet : id stable
// (= clé localStorage du collapse, NE PAS renommer), titre (mode
// réorganisation) et flag de masquage contextuel (vue ami). Ajouter une
// section = ajouter une entrée ici — l'ordre par défaut suit ce tableau.
// Les déclarations `function` plus bas sont hoistées : les références
// sont valides dès l'évaluation du module.
//
// Pertinence par période (cf. docs/stats.md § « Pertinence par période ») :
// - `periods`  : périodes où la section se rend (absent = toutes).
// - `keepWhenEmpty` : périodes où la section reste rendue MÊME quand la
//   période sélectionnée est vide. Seul le BAC en direct le fait : sur une
//   période vide l'onglet n'affiche que l'Alcoolémie, puis le message
//   « Pas de données » en bas de page.
const ALL_PERIODS = ['today', 'week', 'month', 'year', 'school', 'all'];
const GLOBAL_CHART_PERIODS = ['month', 'year', 'school', 'all'];
const STATS_SECTIONS = [{
  id: 'general',
  get title() {
    return t('statistiquesGenerales');
  },
  Comp: GeneralSection
},
// Bilan rédigé : compare à la période précédente, donc sans objet sur « Tout ».
{
  id: 'recap',
  get title() {
    return t('bilan');
  },
  Comp: RecapSection,
  periods: ['today', 'week', 'month', 'year', 'school']
}, {
  id: 'temporal',
  get title() {
    return t('analyseTemporelle');
  },
  Comp: TemporalSection
}, {
  id: 'heatmap',
  get title() {
    return t('calendrier');
  },
  Comp: HeatmapSection
}, {
  id: 'category',
  get title() {
    return t('analyseParCategorie');
  },
  Comp: CategorySection
}, {
  id: 'top',
  get title() {
    return t('topBoissons');
  },
  Comp: TopDrinksSection
}, {
  id: 'bac',
  get title() {
    return t('alcoolemie');
  },
  Comp: BACSection,
  hide: f => f.hideBac,
  keepWhenEmpty: ALL_PERIODS
}, {
  id: 'sessions',
  get title() {
    return t('sessions');
  },
  Comp: SessionsSection,
  hide: f => f.hideBac
},
// Chart mensuel, moyenne mobile et cumul : sans objet sur « Jour » (un
// seul jour de données, déjà couvert par les sections du dessus).
{
  id: 'trends',
  get title() {
    return t('tendances');
  },
  Comp: TrendsSection,
  periods: ['week', 'month', 'year', 'school', 'all']
}, {
  id: 'spending',
  get title() {
    return t('depenses');
  },
  Comp: SpendingSection,
  hide: f => f.hidePrice
},
// Compagnons : locaux, jamais publiés → sans objet dans la vue d'un ami.
{
  id: 'companions',
  get title() {
    return t('compagnons');
  },
  Comp: CompanionsSection,
  hide: f => f.hideCompanions
},
// La carte ferme la page : c'est la seule figure qui capte des gestes.
{
  id: 'map',
  get title() {
    return t('carteDesConsommations');
  },
  Comp: MapSection,
  hide: f => f.hideMap
}];
// Matrice exportée pour les tests : id → { periods, keepWhenEmpty }.
const STATS_PERIOD_MATRIX = Object.fromEntries(STATS_SECTIONS.map(s => [s.id, {
  periods: s.periods || ALL_PERIODS,
  keepWhenEmpty: s.keepWhenEmpty || []
}]));
const DEFAULT_SECTION_ORDER = STATS_SECTIONS.map(s => s.id);
const SECTION_ORDER_KEY = 'stats.sectionOrder';

// Réconcilie un ordre sauvegardé avec le registry actuel : les ids
// inconnus (section supprimée d'une version) sont ignorés, les ids
// manquants (nouvelle section) sont appendés dans l'ordre par défaut.
function normalizeSectionOrder(saved, defaults = DEFAULT_SECTION_ORDER) {
  const valid = Array.isArray(saved) ? saved.filter(id => defaults.includes(id)) : [];
  const seen = new Set(valid);
  return valid.concat(defaults.filter(id => !seen.has(id)));
}

// Déplacement immuable d'un élément (drag & drop / flèches clavier).
function moveInArray(arr, from, to) {
  if (from === to || from < 0 || from >= arr.length || to < 0 || to >= arr.length) return arr;
  const next = arr.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

// Index cible d'une ligne draguée : position de départ + déplacement
// vertical, arrondi à la ligne la plus proche, clampé aux bornes.
function dragTargetIndex(fromIndex, dy, step, count) {
  return Math.max(0, Math.min(count - 1, Math.round((fromIndex * step + dy) / step)));
}

// Ordre des sections persisté en setting Dexie `stats.sectionOrder`
// (JSON array) : suit l'export/import de données, contrairement au
// localStorage du collapse. Hook autonome (lecture DB directe + dataBus)
// plutôt que `useSettings()` : FriendStatsView surcharge SettingsContext
// avec le profil de l'ami, ce qui rendrait l'ordre invisible — ici la
// vue ami suit automatiquement l'ordre personnel.
function useSectionOrder() {
  return _useSectionListSetting(SECTION_ORDER_KEY, normalizeSectionOrder, DEFAULT_SECTION_ORDER);
}

// Sections MASQUÉES par l'utilisateur (mode « Personnaliser » → œil).
// Setting Dexie `stats.hiddenSections` (JSON array d'ids) : comme l'ordre,
// suit l'export/import et s'applique aussi à la vue ami et aux sections
// réutilisées de la page d'une session. Un id inconnu est ignoré.
const SECTION_HIDDEN_KEY = 'stats.hiddenSections';
const NO_HIDDEN_SECTIONS = Object.freeze([]);
// Sections à rendre (pur) : `sections` (déjà ordonnées/filtrées par les
// flags de vue) moins les masquées, sauf `forcedId` (focus explicite).
function visibleStatsSections(sections, hidden, forcedId = null) {
  if (!hidden || hidden.length === 0) return sections;
  return sections.filter(s => s.id === forcedId || !hidden.includes(s.id));
}
function normalizeHiddenSections(saved, defaults = DEFAULT_SECTION_ORDER) {
  if (!Array.isArray(saved)) return NO_HIDDEN_SECTIONS;
  const out = [];
  for (const id of saved) if (defaults.includes(id) && !out.includes(id)) out.push(id);
  return out.length ? out : NO_HIDDEN_SECTIONS;
}
// Bascule pure masquée ↔ affichée d'une section.
function toggleHiddenSection(hidden, id) {
  const list = hidden || NO_HIDDEN_SECTIONS;
  return list.includes(id) ? list.filter(x => x !== id) : list.concat(id);
}
function useHiddenSections() {
  return _useSectionListSetting(SECTION_HIDDEN_KEY, normalizeHiddenSections, NO_HIDDEN_SECTIONS);
}

// Liste d'ids persistée en setting Dexie (lecture DB directe + dataBus, cf.
// useSectionOrder pour le pourquoi). `[value, save]`, sauvegarde optimiste.
function _useSectionListSetting(key, normalize, initial) {
  const [value, setValue] = React.useState(initial);
  React.useEffect(() => {
    let alive = true;
    const load = async () => {
      const db = await waitForDb();
      if (!db || !alive) return;
      let saved = null;
      try {
        saved = JSON.parse((await db.getSetting(key)) || 'null');
      } catch {}
      if (alive) setValue(normalize(saved));
    };
    load();
    const unsub = dataBus.sub(ch => {
      if (ch === 'settings' || ch == null) load();
    });
    return () => {
      alive = false;
      unsub();
    };
  }, [key]);
  const save = React.useCallback(next => {
    setValue(next); // optimiste — le bump 'settings' resynchronise les autres instances
    saveSetting(key, JSON.stringify(next));
  }, [key]);
  return [value, save];
}

// ── Mode « Réorganiser » ──────────────────────────────────────────
// Les sections deviennent des lignes compactes à poignée : drag vertical
// au pointeur (capture sur la poignée seule, le scroll de page reste
// libre ailleurs) ou flèches ↑/↓ au clavier. La liste committe l'ordre
// au relâchement ; les autres lignes glissent en aperçu pendant le drag.
const REORDER_ROW = 48;
const REORDER_GAP = 8;
const REORDER_STEP = REORDER_ROW + REORDER_GAP;
function SectionReorderList({
  sections,
  onChange,
  hidden = NO_HIDDEN_SECTIONS,
  onToggleHidden
}) {
  const ids = sections.map(s => s.id);
  // L'état pilote le rendu ; la ref porte la valeur À JOUR pour les
  // handlers (au pointerup, l'état peut accuser une frame de retard sur
  // le dernier move — la ref non).
  const [drag, setDrag] = React.useState(null); // { id, from, dy, pointerId }
  const dragRef = React.useRef(null);
  const startYRef = React.useRef(0);
  const setDragBoth = d => {
    dragRef.current = d;
    setDrag(d);
  };
  const targetIndex = drag ? dragTargetIndex(drag.from, drag.dy, REORDER_STEP, ids.length) : -1;
  const displayIds = drag ? moveInArray(ids, drag.from, targetIndex) : ids;
  const commit = () => {
    const d = dragRef.current;
    if (!d) return;
    const to = dragTargetIndex(d.from, d.dy, REORDER_STEP, ids.length);
    setDragBoth(null);
    if (to !== d.from) onChange(moveInArray(ids, d.from, to));
  };
  return /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'relative',
      height: sections.length * REORDER_STEP - REORDER_GAP
    }
  }, sections.map((s, i) => {
    const isDragged = drag != null && drag.id === s.id;
    const isHidden = hidden.includes(s.id);
    const y = isDragged ? drag.from * REORDER_STEP + drag.dy : displayIds.indexOf(s.id) * REORDER_STEP;
    return /*#__PURE__*/React.createElement("div", {
      key: s.id,
      style: {
        position: 'absolute',
        left: 0,
        right: 0,
        height: REORDER_ROW,
        transform: `translateY(${y}px) scale(${isDragged ? 1.02 : 1})`,
        transition: isDragged ? 'none' : 'transform 0.18s ease',
        zIndex: isDragged ? 2 : 1,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        background: T.surface2,
        border: `1px solid ${T.rule}`,
        borderRadius: 12,
        padding: '0 4px 0 14px',
        boxShadow: isDragged ? `0 6px 20px ${T.scrim}` : 'none'
      }
    }, /*#__PURE__*/React.createElement("span", {
      style: {
        color: T.muted,
        fontSize: 10,
        fontFamily: fontNum,
        width: 14,
        textAlign: 'center',
        flexShrink: 0
      }
    }, displayIds.indexOf(s.id) + 1), /*#__PURE__*/React.createElement("div", {
      style: {
        flex: 1,
        minWidth: 0,
        fontSize: 13,
        letterSpacing: -0.1,
        color: isHidden ? T.muted : T.ink,
        textDecoration: isHidden ? 'line-through' : 'none',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap'
      }
    }, s.title), isHidden && /*#__PURE__*/React.createElement("span", {
      style: {
        color: T.muted,
        fontSize: 9.5,
        letterSpacing: 0.3,
        textTransform: 'uppercase',
        flexShrink: 0
      }
    }, t('masquee')), onToggleHidden && /*#__PURE__*/React.createElement("button", {
      type: "button",
      onClick: () => onToggleHidden(s.id),
      "aria-pressed": isHidden,
      "aria-label": isHidden ? t('afficher', {
        title: s.title
      }) : t('masquer', {
        title: s.title
      }),
      style: {
        ...ghostButton,
        width: 38,
        height: 38,
        flexShrink: 0,
        display: 'grid',
        placeItems: 'center',
        borderRadius: 10,
        color: isHidden ? T.muted : T.ink2
      }
    }, /*#__PURE__*/React.createElement(SvgIcon, {
      icon: isHidden ? Ic.eyeOff : Ic.eye,
      size: 16
    })), /*#__PURE__*/React.createElement("button", {
      type: "button",
      "aria-label": t('deplacerGlisserOuFlechesHaut', {
        title: s.title
      }),
      onPointerDown: e => {
        e.preventDefault();
        try {
          if (e.currentTarget.setPointerCapture) e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
        startYRef.current = e.clientY;
        setDragBoth({
          id: s.id,
          from: i,
          dy: 0,
          pointerId: e.pointerId
        });
      },
      onPointerMove: e => {
        const d = dragRef.current;
        if (!d || d.id !== s.id || e.pointerId !== d.pointerId) return;
        if (e.cancelable) e.preventDefault();
        setDragBoth({
          ...d,
          dy: e.clientY - startYRef.current
        });
      },
      onPointerUp: commit,
      onPointerCancel: () => setDragBoth(null),
      onKeyDown: e => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        const to = e.key === 'ArrowUp' ? i - 1 : i + 1;
        if (to < 0 || to >= ids.length) return;
        onChange(moveInArray(ids, i, to));
      },
      style: {
        ...ghostButton,
        width: 38,
        height: 38,
        flexShrink: 0,
        display: 'grid',
        placeItems: 'center',
        color: T.muted,
        touchAction: 'none',
        cursor: isDragged ? 'grabbing' : 'grab',
        borderRadius: 10
      }
    }, /*#__PURE__*/React.createElement(SvgIcon, {
      icon: Ic.grip,
      size: 16
    })));
  }));
}
function Card({
  children,
  style,
  ...rest
}) {
  return /*#__PURE__*/React.createElement("div", _extends({
    style: {
      background: T.surface2,
      borderRadius: 14,
      padding: 14,
      border: `1px solid ${T.rule}`,
      ...style
    }
  }, rest), children);
}

// Étiquette de portée : signale qu'une card affiche un contenu « en direct »
// ou « tout l'historique », indépendant de la période sélectionnée — l'onglet
// est période-scopé, ces cards ne le sont pas, et doivent le DIRE.
function ScopeChip({
  label
}) {
  return /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted,
      fontSize: 9.5,
      letterSpacing: 0.3,
      textTransform: 'uppercase',
      fontWeight: 600,
      border: `1px solid ${T.rule}`,
      borderRadius: 99,
      padding: '2px 8px',
      background: T.surface3,
      flexShrink: 0,
      whiteSpace: 'nowrap'
    }
  }, label);
}

// ── Helpers Calendrier / Sessions (purs, testables) ───────────────
// Somme d'alcool pur (g) et nombre de boissons par jour ISO.
function bucketDailyAlcohol(drinks) {
  const map = new Map();
  for (const d of drinks || []) {
    if (!d.date) continue;
    const cur = map.get(d.date) || {
      grams: 0,
      count: 0
    };
    cur.grams += drinkAlcoholGrams(d);
    cur.count += 1;
    map.set(d.date, cur);
  }
  return map;
}

// Échelle d'intensité d'un calendrier : p90 des valeurs non nulles (un gros
// soir n'écrase pas l'échelle) dès 5 valeurs, sinon le max ; jamais < 1.
function heatmapScaleMax(values) {
  const nonZero = values.filter(v => v > 0);
  if (!nonZero.length) return 1;
  let scale = Math.max(...nonZero);
  if (nonZero.length >= 5) {
    const sorted = nonZero.slice().sort((a, b) => a - b);
    scale = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))];
  }
  return Math.max(1, scale);
}

// Modèle du Calendrier (helper pur, DOM-free) — une disposition PLEINE
// LARGEUR par période :
//  - 'month' (Jour, Mois) : le mois de l'ancre en vrai calendrier, 7 colonnes
//    (lun→dim), une ligne par semaine ; jours hors du mois = `blank`. Sur
//    « Jour », le jour affiché est `selected` et la portée est le mois.
//  - 'week'  (Semaine) : la semaine seule, une ligne de 7 jours.
//  - 'months' (Année, A. scol.) : 12 grandes cases (4 × 3), une par mois de
//    la plage (nom + nombre de boissons dedans) ; 2e tap = ouvrir le mois.
//  - 'years' (Tout) : par année, deux lignes de 6 mois (`groupSize: 2`), une
//    case = un mois (cases assez grandes pour le doigt, nom du mois dedans).
// Toutes les cases visent ≥ ~44 px de large sur un téléphone (cible tactile).
// Cellule : { key, row, col, label, date (ISO jour ou 'YYYY-MM'), grams,
// count, blank, future, selected, pick }. `pick` = { period, anchor } pour
// ouvrir la cellule (null si future/vide de sens). `rowLabels`/`colLabels`
// = libellés d'axes (le rendu les passe par l'anti-collision).
function buildCalendarModel(drinks, period, range, anchor, now = new Date()) {
  const midnight = d => {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
  };
  const today = midnight(now);
  const todayIso = _fmtIso(today);
  const mondayIdx = d => (d.getDay() + 6) % 7; // 0 = lundi
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const cells = [];
  if (period === 'all') {
    const byMonth = new Map();
    let firstKey = null;
    for (const d of drinks || []) {
      if (!d.date) continue;
      const k = d.date.slice(0, 7);
      const cur = byMonth.get(k) || {
        grams: 0,
        count: 0
      };
      cur.grams += drinkAlcoholGrams(d);
      cur.count += 1;
      byMonth.set(k, cur);
      if (!firstKey || k < firstKey) firstKey = k;
    }
    const curKey = todayIso.slice(0, 7);
    const y0 = firstKey ? Number(firstKey.slice(0, 4)) : today.getFullYear();
    const y1 = today.getFullYear();
    // Une année = DEUX lignes de 6 mois (janv.→juin, juil.→déc.) : des cases
    // ~2× plus larges que l'ancienne ligne de 12 (≈ 24 px, intapables), avec
    // le nom du mois écrit dedans. L'année est libellée sur sa 1re ligne.
    const rowLabels = [];
    for (let y = y0; y <= y1; y++) {
      const base = (y - y0) * 2;
      rowLabels.push(String(y), '');
      for (let m = 0; m < 12; m++) {
        const key = `${y}-${String(m + 1).padStart(2, '0')}`;
        const rec = byMonth.get(key) || {
          grams: 0,
          count: 0
        };
        const blank = firstKey != null && key < firstKey;
        const future = key > curKey;
        cells.push({
          key,
          row: base + Math.floor(m / 6),
          col: m % 6,
          label: FR_MONTHS_DOTTED[m],
          date: key,
          grams: rec.grams,
          count: rec.count,
          blank,
          future,
          selected: false,
          pick: blank || future ? null : {
            period: 'month',
            anchor: new Date(y, m, 1)
          }
        });
      }
    }
    return {
      layout: 'years',
      rows: (y1 - y0 + 1) * 2,
      cols: 6,
      groupSize: 2,
      cells,
      rowLabels,
      colLabels: [],
      scaleMax: heatmapScaleMax(cells.filter(c => !c.blank).map(c => c.grams)),
      scopeLabel: null
    };
  }
  const byDay = bucketDailyAlcohol(drinks);
  const dayCell = (d, row, col, label, extra = {}) => {
    const iso = _fmtIso(d);
    const rec = byDay.get(iso) || {
      grams: 0,
      count: 0
    };
    const future = d > today;
    return {
      key: iso,
      row,
      col,
      label,
      date: iso,
      grams: rec.grams,
      count: rec.count,
      blank: false,
      future,
      selected: false,
      pick: future ? null : {
        period: 'today',
        anchor: new Date(d)
      },
      ...extra
    };
  };
  if (period === 'year' || period === 'school') {
    // Année / A. scol. : 12 GRANDES cases (une par mois, 4 × 3), nom du mois
    // et nombre de boissons écrits dedans. L'ancienne grille 12 × 31 jours
    // donnait des cases de ~9 px, impossibles à viser au doigt ; le détail
    // par jour est à un tap (2e tap = ouvrir le mois, en vrai calendrier).
    const start = midnight(range.start);
    const curKey = todayIso.slice(0, 7);
    const byMonth = new Map();
    for (const d of drinks || []) {
      if (!d.date) continue;
      const k = d.date.slice(0, 7);
      const cur = byMonth.get(k) || {
        grams: 0,
        count: 0
      };
      cur.grams += drinkAlcoholGrams(d);
      cur.count += 1;
      byMonth.set(k, cur);
    }
    for (let i = 0; i < 12; i++) {
      const first = new Date(start.getFullYear(), start.getMonth() + i, 1);
      const key = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}`;
      const rec = byMonth.get(key) || {
        grams: 0,
        count: 0
      };
      const future = key > curKey;
      cells.push({
        key,
        row: Math.floor(i / 4),
        col: i % 4,
        label: FR_MONTHS_DOTTED[first.getMonth()],
        date: key,
        grams: rec.grams,
        count: rec.count,
        blank: false,
        future,
        selected: false,
        pick: future ? null : {
          period: 'month',
          anchor: first
        }
      });
    }
    return {
      layout: 'months',
      rows: 3,
      cols: 4,
      cells,
      rowLabels: [],
      colLabels: [],
      scaleMax: heatmapScaleMax(cells.map(c => c.grams)),
      scopeLabel: null
    };
  }
  const weekLetters = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  if (period === 'week') {
    const start = midnight(range.start);
    for (let col = 0; col < 7; col++) {
      const d = _addDays(start, col);
      cells.push(dayCell(d, 0, col, String(d.getDate())));
    }
    return {
      layout: 'week',
      rows: 1,
      cols: 7,
      cells,
      rowLabels: [],
      colLabels: weekLetters,
      scaleMax: heatmapScaleMax(cells.map(c => c.grams)),
      scopeLabel: null
    };
  }

  // 'month' et 'today' : le mois de l'ancre.
  const a = midnight(anchor || now);
  const first = new Date(a.getFullYear(), a.getMonth(), 1);
  const nDays = new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate();
  const lead = mondayIdx(first);
  const rows = Math.ceil((lead + nDays) / 7);
  const selIso = period === 'today' ? _fmtIso(a) : null;
  for (let i = 0; i < rows * 7; i++) {
    const row = Math.floor(i / 7),
      col = i % 7;
    const day = i - lead + 1;
    if (day < 1 || day > nDays) {
      cells.push({
        key: `b-${i}`,
        row,
        col,
        label: '',
        date: null,
        grams: 0,
        count: 0,
        blank: true,
        future: false,
        selected: false,
        pick: null
      });
      continue;
    }
    const d = new Date(a.getFullYear(), a.getMonth(), day);
    cells.push(dayCell(d, row, col, String(day), {
      selected: _fmtIso(d) === selIso
    }));
  }
  return {
    layout: 'month',
    rows,
    cols: 7,
    cells,
    rowLabels: [],
    colLabels: weekLetters,
    scaleMax: heatmapScaleMax(cells.filter(c => !c.blank).map(c => c.grams)),
    // Sur « Jour », le calendrier montre le MOIS entier : il le dit.
    scopeLabel: period === 'today' ? `${cap(FR_MONTHS_LONG[a.getMonth()])} ${a.getFullYear()}` : null
  };
}

// Les N sessions les plus récentes (plus récente d'abord), aplaties pour
// l'affichage : { id, startTs, durationMs, drinkCount, peakBac, session }
// (`session` = l'objet complet, pour ouvrir sa page). n = Infinity → toutes.
function buildSessionList(sessions, n = 8) {
  return (sessions || []).slice().sort((a, b) => b.startTs - a.startTs).slice(0, n).map(s => ({
    id: s.id,
    startTs: s.startTs,
    durationMs: Math.max(0, s.endTs - s.startTs),
    drinkCount: s.drinks ? s.drinks.length : 0,
    peakBac: s.peakBac || 0,
    session: s
  }));
}
// Nombre de sessions listées avant « Voir tout ».
const SESSION_LIST_PREVIEW = 8;

// Distribution des pics d'alcoolémie par session (mg/L), prête pour
// SvgHistogram : { label, v }[].
function buildSessionPeakHistogram(sessions) {
  const buckets = [{
    label: '<200',
    v: 0
  }, {
    label: '200-400',
    v: 0
  }, {
    label: '400-600',
    v: 0
  }, {
    label: '600-800',
    v: 0
  }, {
    label: '800-1k',
    v: 0
  }, {
    label: '1k+',
    v: 0
  }];
  for (const s of sessions || []) {
    const p = s.peakBac || 0;
    const idx = p < 200 ? 0 : p < 400 ? 1 : p < 600 ? 2 : p < 800 ? 3 : p < 1000 ? 4 : 5;
    buckets[idx].v++;
  }
  return buckets;
}

// Libellé d'une cellule du calendrier pour le lien « Voir … » : un jour
// (« 12 sept. 2026 ») ou un mois (« Mars 2025 »).
function calendarCellTitle(cell) {
  if (!cell || !cell.date) return '';
  const [y, m, d] = cell.date.split('-').map(Number);
  if (d == null) {
    const mo = FR_MONTHS_LONG[m - 1];
    return `${mo.charAt(0).toUpperCase() + mo.slice(1)} ${y}`;
  }
  return `${d} ${FR_MONTHS_DOTTED[m - 1]} ${y}`;
}

// ── Calendrier (heatmap des grammes d'alcool par jour) ────────────
// Premier tap sur une case : infobulle (date, boissons, grammes) + lien
// « Voir … » sous la grille ; second tap sur la même case (ou le lien) :
// ouvre ce jour (ou ce mois, en « Tout ») dans l'onglet.
function HeatmapSection({
  drinks,
  allDrinks,
  period,
  range,
  anchor,
  collapsed,
  toggleSection,
  onPickPeriod
}) {
  // « Jour » affiche le mois entier de l'ancre : il lui faut tout
  // l'historique — les drinks de la période ne couvrent qu'UN jour.
  const source = period === 'today' ? allDrinks || drinks : drinks;
  const model = React.useMemo(() => buildCalendarModel(source, period, range, anchor), [source, period, range, anchor]);
  const [active, setActive] = React.useState(null);
  // Nouvelle période / ancre → la sélection ne pointe plus rien de visible.
  React.useEffect(() => {
    setActive(null);
  }, [model]);
  const pick = React.useCallback(cell => {
    if (cell && cell.pick && onPickPeriod) onPickPeriod(cell.pick.period, cell.pick.anchor);
  }, [onPickPeriod]);
  const hasData = model.cells.some(c => c.grams > 0);
  // Hauteur réservée avant la 1re mesure = hauteur réelle à la largeur
  // de repli (la grille dérive sa hauteur de la largeur) : pas de vide sous
  // une grille courte (« Tout » avec peu d'années).
  const reserveH = Math.floor(calendarGeometry(model, 280).height);
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "heatmap",
    title: t('calendrier'),
    collapsed: collapsed,
    toggleSection: toggleSection,
    sub: model.layout === 'months' || model.layout === 'years' ? t('grammesDAlcoolPurPar') : t('grammesDAlcoolPurPar2')
  }, /*#__PURE__*/React.createElement(Card, null, model.scopeLabel && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      justifyContent: 'flex-end',
      marginBottom: 8
    }
  }, /*#__PURE__*/React.createElement(ScopeChip, {
    label: model.scopeLabel
  })), hasData ? /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: reserveH
  }, w => /*#__PURE__*/React.createElement(SvgCalendarHeatmap, {
    model: model,
    width: w,
    activeKey: active ? active.key : null,
    onActiveChange: setActive,
    onPick: pick
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      marginTop: 10,
      minHeight: 22
    }
  }, active && active.pick && onPickPeriod ? /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => pick(active),
    style: {
      ...ghostButton,
      color: T.accent,
      fontSize: 10,
      letterSpacing: 0.3,
      textTransform: 'uppercase',
      fontWeight: 600,
      display: 'inline-flex',
      alignItems: 'center',
      gap: 4,
      minWidth: 0
    }
  }, t('voir'), ' ', calendarCellTitle(active), " ", /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.chevR,
    size: 10
  })) : /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted,
      fontSize: 10,
      fontStyle: 'italic',
      fontFamily: fontSerif
    }
  }, model.layout === 'years' || model.layout === 'months' ? t('touchezUnMoisPourLe') : t('touchezUnJourPourLe')), /*#__PURE__*/React.createElement(HeatmapLegend, null))) : /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 12,
      padding: '8px 0',
      textAlign: 'center',
      fontStyle: 'italic',
      fontFamily: fontSerif
    }
  }, t('aucuneDonneePourCettePeriode'))));
}

// ── Historique des sessions (liste + distribution des pics) ───────
// Liste de TOUTES les sessions de la période (les 8 plus récentes, puis
// « Voir tout »), chacune par son nom (ou sa date) ; un tap ouvre la page de
// stats de la session (`onOpenSession`, monté par StatsTab).
function SessionsSection({
  sessions,
  collapsed,
  toggleSection,
  onOpenSession
}) {
  const [showAll, setShowAll] = React.useState(false);
  const total = (sessions || []).length;
  const list = React.useMemo(() => buildSessionList(sessions, showAll ? Infinity : SESSION_LIST_PREVIEW), [sessions, showAll]);
  const hist = React.useMemo(() => buildSessionPeakHistogram(sessions), [sessions]);
  const durations = React.useMemo(() => computeSessionDurationBuckets(sessions), [sessions]);
  const names = useSessionNames();
  const nowMs = useSessionEndTick(sessions);
  const {
    events
  } = useEvents();
  const vomit = React.useMemo(() => vomitSessionStats(events, sessions), [events, sessions]);
  const breath = React.useMemo(() => breathStats(events, sessions), [events, sessions]);
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "sessions",
    title: t('sessions'),
    collapsed: collapsed,
    toggleSection: toggleSection,
    sub: total > 0 ? t('sessionTouchezEnUnePour', {
      sessions: tn('nSessions', total)
    }) : t('vosSessionsPicsDurees')
  }, total === 0 ? /*#__PURE__*/React.createElement(Card, null, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 12,
      padding: '8px 0',
      textAlign: 'center',
      fontStyle: 'italic',
      fontFamily: fontSerif
    }
  }, t('aucuneSessionSurCettePeriode'))) : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(Card, {
    style: {
      padding: '4px 4px',
      marginBottom: total >= 2 ? 10 : 0
    }
  }, list.map((it, i) => /*#__PURE__*/React.createElement(SessionListRow, {
    key: it.id,
    session: it.session,
    name: resolveSessionName(it.session, names),
    ongoing: isSessionOngoing(it.session, nowMs),
    onOpen: onOpenSession,
    last: i === list.length - 1
  })), total > SESSION_LIST_PREVIEW && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setShowAll(v => !v),
    "aria-expanded": showAll,
    style: {
      ...ghostButton,
      width: '100%',
      padding: '12px',
      color: T.accent,
      fontSize: 10,
      letterSpacing: 0.3,
      textTransform: 'uppercase',
      fontWeight: 600,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      borderTop: `1px solid ${T.rule}`
    }
  }, showAll ? t('reduire') : t('voirTout', {
    total: total
  }), /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'flex',
      transform: showAll ? 'rotate(180deg)' : 'none',
      transition: 'transform 0.2s ease'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.chev,
    size: 10
  })))), total >= 2 && /*#__PURE__*/React.createElement(Card, {
    style: {
      marginBottom: 10
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      marginBottom: 3,
      letterSpacing: -0.1
    }
  }, t('distributionDesPics')), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10,
      marginBottom: 12,
      fontStyle: 'italic',
      fontFamily: fontSerif
    }
  }, t('picDAlcoolemieParSession')), /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 150
  }, w => /*#__PURE__*/React.createElement(SvgHistogram, {
    buckets: hist,
    width: w,
    height: 150,
    color: T.accent,
    ariaLabel: t('distributionDesPicsDAlcoolemie')
  }))), total >= 2 && /*#__PURE__*/React.createElement(Card, null, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      marginBottom: 3,
      letterSpacing: -0.1
    }
  }, t('distributionDesDurees')), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10,
      marginBottom: 12,
      fontStyle: 'italic',
      fontFamily: fontSerif
    }
  }, t('dureeParSessionDeLa')), /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 150
  }, w => /*#__PURE__*/React.createElement(SvgHistogram, {
    buckets: durations,
    width: w,
    height: 150,
    color: T.accent,
    ariaLabel: t('distributionDesDureesDeSession')
  }))), vomit && /*#__PURE__*/React.createElement(Card, {
    style: {
      marginTop: 10
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      marginBottom: 10,
      letterSpacing: -0.1
    }
  }, t('vomis')), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(2, 1fr)',
      gap: '6px 14px'
    }
  }, /*#__PURE__*/React.createElement(StatRow, {
    label: t('sessionsConcernees'),
    value: `${vomit.sessionsWithVomit} (${Math.round(vomit.pctSessions)} %)`
  }), /*#__PURE__*/React.createElement(StatRow, {
    label: t('tauxMoyenAuVomi'),
    value: t('mgL4', {
      v: Math.round(vomit.meanBac)
    })
  }), /*#__PURE__*/React.createElement(StatRow, {
    label: t('delaiDepuisLaDerniereBoisson'),
    value: vomit.meanDelayH == null ? '—' : fmtDurationHM(vomit.meanDelayH)
  }))), breath && /*#__PURE__*/React.createElement(Card, {
    style: {
      marginTop: 10
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      marginBottom: 10,
      letterSpacing: -0.1
    }
  }, t('ethylotest')), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(2, 1fr)',
      gap: '6px 14px'
    }
  }, /*#__PURE__*/React.createElement(StatRow, {
    label: t('mesures'),
    value: String(breath.count)
  }), /*#__PURE__*/React.createElement(StatRow, {
    label: t('recordMesure'),
    value: t('mgL4', {
      v: Math.round(breath.record)
    })
  }), /*#__PURE__*/React.createElement(StatRow, {
    label: t('ecartAppMesure'),
    value: breath.meanGap == null ? '—' : t('mgL5', {
      v: breath.meanGap >= 0 ? '+' : '−',
      v2: Math.abs(Math.round(breath.meanGap))
    })
  })))));
}
// ── Bilan de la période (helper pur) ─────────────────────────────
// Trois règles, rien d'autre : alcool pur, dépenses, jours sobres, chacun
// comparé à la plage de comparaison des badges Δ% (même durée, « à date »
// pour une période en cours). Chaque phrase reprend les chiffres affichés
// avec le même arrondi (g entiers, fmtPrice) et le même % que DeltaBadge
// (écart relatif sur les valeurs brutes). Aucune interprétation ni cause.
//   cur / prev : { grams, count, spend: computeSpendingSummary(), sober }
//   partialDays : jours écoulés d'une période en cours (null sinon)
//   showSpend   : false quand les prix ne sont pas visibles (vue ami)
function recapTrend(cur, prev, fmt) {
  if (prev === 0) return cur === 0 ? t('commeSurLaPeriodePrecedente', {
    v: fmt(0)
  }) : t('contreSurLaPeriodePrecedente', {
    v: fmt(cur),
    v2: fmt(0)
  });
  const pct = (cur - prev) / prev * 100;
  if (Math.abs(pct) < 0.5) return t('stableParRapportALa', {
    v: fmt(cur),
    v2: fmt(prev)
  });
  return t('contreSurLaPeriodePrecedente2', {
    v: fmt(cur),
    v2: fmt(prev),
    v3: pct > 0 ? '+' : '−',
    v4: Math.abs(pct).toFixed(0)
  });
}
function buildPeriodRecap({
  cur,
  prev,
  partialDays = null,
  showSpend = true
}) {
  if (!cur || !prev) return [];
  const lines = [];
  if (partialDays != null) {
    lines.push(partialDays === 1 ? t('periodeEnCoursComparaisonAvec') : t('periodeEnCoursComparaisonAvec2', {
      partialDays: partialDays
    }));
  }
  lines.push(t('alcoolPur3', {
    recapTrend: recapTrend(cur.grams, prev.grams, g => `${Math.round(g)} g`)
  }));
  if (showSpend) {
    const missing = cur.count - cur.spend.count;
    const note = missing > 0 ? t('boissonSansPrix', {
      boissons: tn('nBoissons', missing),
      v2: missing > 1 ? t('neSontPasComptees') : t('nEstPasComptee')
    }) : '';
    if (cur.spend.count === 0) lines.push(t('depensesAucunPrixSaisiSur'));else if (prev.spend.count === 0) lines.push(t('depensesAucunPrixSaisiSur2', {
      price: fmtPrice(cur.spend.total),
      note: note
    }));else lines.push(t('depenses2', {
      recapTrend: recapTrend(cur.spend.total, prev.spend.total, fmtPrice),
      note: note
    }));
  }
  lines.push(t('joursSobres2', {
    recapTrend: recapTrend(cur.sober, prev.sober, n => String(n))
  }));
  return lines;
}
function RecapSection({
  drinks,
  prevDrinks,
  allDrinks,
  range,
  prevRange,
  period,
  agg,
  prevAgg,
  hidePrice,
  collapsed,
  toggleSection
}) {
  const lines = React.useMemo(() => {
    if (!prevDrinks || !prevRange || !prevAgg) return [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const running = period !== 'today' && today >= range.start && today <= range.end;
    return buildPeriodRecap({
      cur: {
        grams: agg.grams,
        count: agg.count,
        spend: computeSpendingSummary(drinks),
        sober: soberDaysInRange(allDrinks, range, currentDrinkDay())
      },
      prev: {
        grams: prevAgg.grams,
        count: prevAgg.count,
        spend: computeSpendingSummary(prevDrinks),
        sober: soberDaysInRange(allDrinks, prevRange)
      },
      partialDays: running ? elapsedDays(range) : null,
      showSpend: !hidePrice
    });
  }, [drinks, prevDrinks, allDrinks, range, prevRange, period, agg, prevAgg, hidePrice]);
  if (lines.length === 0) return null;
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "recap",
    title: t('bilan'),
    sub: t('calculeSurLAppareilA'),
    collapsed: collapsed,
    toggleSection: toggleSection
  }, /*#__PURE__*/React.createElement(Card, null, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gap: 8
    }
  }, lines.map(line => /*#__PURE__*/React.createElement("div", {
    key: line,
    style: {
      color: T.ink2,
      fontSize: 13,
      lineHeight: 1.5,
      letterSpacing: -0.1
    }
  }, line)))));
}

// ── 1. Général ────────────────────────────────────────────────────
// ── Événements (repas / vomis) — helpers purs (cahier v4 lot 4) ───
// Nombre d'événements d'un type dans une plage { start, end } (Dates).
function countEventsInRange(events, type, range) {
  if (!events || !range) return 0;
  // range.end = minuit du dernier jour : ce jour compte en entier.
  const a = range.start.getTime(),
    b = _addDays(range.end, 1).getTime();
  return events.filter(e => e.type === type && eventTs(e) >= a && eventTs(e) < b).length;
}

// Vomis rapportés aux sessions : part des sessions avec ≥ 1 vomi, taux
// moyen au moment du vomi (courbe de la session) et délai moyen depuis la
// dernière boisson commencée avant lui. null si aucun vomi en session.
function vomitSessionStats(events, sessions) {
  const vomits = (events || []).filter(e => e.type === 'vomit').map(eventTs).filter(Number.isFinite);
  if (!vomits.length || !sessions || !sessions.length) return null;
  let withVomit = 0,
    n = 0,
    bacSum = 0,
    delaySum = 0,
    delayN = 0;
  for (const s of sessions) {
    const inS = vomits.filter(t => t >= s.startTs && t <= s.endTs);
    if (!inS.length) continue;
    withVomit++;
    for (const t of inS) {
      n++;
      bacSum += curveBacAt(s.curve, t);
      const before = (s.drinks || []).filter(d => d._ts <= t);
      if (before.length) {
        delaySum += (t - before[before.length - 1]._ts) / 3600_000;
        delayN++;
      }
    }
  }
  if (!n) return null;
  return {
    count: n,
    sessionsWithVomit: withVomit,
    pctSessions: withVomit / sessions.length * 100,
    meanBac: bacSum / n,
    meanDelayH: delayN ? delaySum / delayN : null
  };
}

// Mesures d'éthylotest (cahier v4 § 5.4, bonus) : record mesuré et écart
// moyen app − éthylotest (> 0 : l'app surestime, le sens voulu) sur les
// mesures tombées dans une session. null sans mesure.
function breathStats(events, sessions) {
  const pts = (events || []).filter(e => e.type === 'breath').map(e => ({
    ts: eventTs(e),
    bac: breathToBlood(e.value, e.unit)
  })).filter(p => Number.isFinite(p.ts) && Number.isFinite(p.bac));
  if (!pts.length) return null;
  let gap = 0,
    n = 0;
  for (const p of pts) {
    const s = (sessions || []).find(x => p.ts >= x.startTs && p.ts <= x.endTs);
    if (s) {
      gap += curveBacAt(s.curve, p.ts) - p.bac;
      n++;
    }
  }
  return {
    count: pts.length,
    record: Math.max(...pts.map(p => p.bac)),
    meanGap: n ? gap / n : null,
    compared: n
  };
}

// Durée moyenne de consommation par catégorie, sur les seules boissons
// terminées avec une durée réelle (endedAt > début). cL/min = débit moyen.
function drinkDurationByCategory(drinks) {
  const by = new Map();
  for (const d of drinks || []) {
    if (!d.endedAt || !d.date || !d.time) continue;
    const start = new Date(`${d.date}T${d.time}`).getTime();
    const min = (Date.parse(d.endedAt) - start) / 60_000;
    if (!Number.isFinite(min) || min <= 0) continue;
    const k = d.category || 'Autre';
    const acc = by.get(k) || {
      category: k,
      n: 0,
      min: 0,
      cl: 0
    };
    acc.n++;
    acc.min += min;
    acc.cl += toCl(d.quantity, d.unit) || 0;
    by.set(k, acc);
  }
  return [...by.values()].map(a => ({
    category: a.category,
    n: a.n,
    meanMin: a.min / a.n,
    clPerMin: a.cl / a.min
  })).sort((x, y) => y.n - x.n);
}
function GeneralSection({
  drinks,
  prevDrinks,
  prevRange,
  period,
  range,
  collapsed,
  toggleSection,
  agg,
  prevAgg,
  sessions,
  prevSessions,
  streak,
  streakRecord,
  bourreMs,
  prevBourreMs,
  bacAvailable = true
}) {
  const hasPrev = prevDrinks != null && prevRange != null;
  // Jours ÉCOULÉS (période en cours → jusqu'à aujourd'hui) : « Boissons/jour »
  // d'un mois entamé ne se divise plus par 30. `prevRange` est déjà la plage
  // de comparaison « à date » (même nombre de jours), cf. comparisonRange.
  const days = elapsedDays(range);
  const prevDays = hasPrev ? elapsedDays(prevRange) : 0;
  // Sober-day count: only consider days from `range.start` up to `min(today, range.end)`,
  // so future days within the period don't inflate the count.
  const today = React.useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);
  // The current streak is a "right now" metric (consecutive days up to
  // today), so it's only meaningful when the viewed period contains
  // today — hide it when navigating to a past/future period.
  const periodIncludesToday = today >= range.start && today <= range.end;
  const sober = React.useMemo(() => soberDaysInRange(drinks, range, today), [drinks, range, today]);
  // Same calculation, but the previous period's window is fully past
  // so we always go to its real end.
  const prevSober = React.useMemo(() => hasPrev ? soberDaysInRange(prevDrinks, prevRange) : null, [prevDrinks, prevRange, hasPrev]);

  // Δ% helper — `null` baseline means we don't show a badge (e.g. no
  // previous period or it had zero of this metric).
  const pctChange = (cur, prev) => {
    if (prev == null || prev === 0) return null;
    return (cur - prev) / prev * 100;
  };
  const {
    events
  } = useEvents();
  const vomits = React.useMemo(() => countEventsInRange(events, 'vomit', range), [events, range]);
  const prevVomits = React.useMemo(() => hasPrev ? countEventsInRange(events, 'vomit', prevRange) : null, [events, prevRange, hasPrev]);
  const cards = React.useMemo(() => {
    // « Sessions » et « Temps bourré » dérivent du modèle BAC (poids/sexe) :
    // masquées quand `bacAvailable` est faux (ami qui ne partage pas son BAC),
    // sinon elles seraient calculées avec un poids par défaut donc trompeuses.
    const out = [{
      v: agg.count,
      l: t('boissons'),
      delta: pctChange(agg.count, prevAgg ? prevAgg.count : null)
    }, ...(bacAvailable ? [{
      v: sessions.length,
      l: t('sessions'),
      delta: pctChange(sessions.length, prevSessions ? prevSessions.length : null)
    }] : []), {
      v: `${(agg.volumeCl / 100).toFixed(1)}L`,
      l: t('volume'),
      delta: pctChange(agg.volumeCl, prevAgg ? prevAgg.volumeCl : null)
    }, {
      v: `${Math.round(agg.grams)}g`,
      l: t('alcoolPur'),
      delta: pctChange(agg.grams, prevAgg ? prevAgg.grams : null)
    }, {
      v: Math.round(agg.grams * ETHANOL_KCAL_PER_G),
      l: t('kcalEthanol'),
      delta: pctChange(agg.grams, prevAgg ? prevAgg.grams : null)
    }, {
      v: agg.uniqueCount,
      l: t('boissonsDiff'),
      delta: pctChange(agg.uniqueCount, prevAgg ? prevAgg.uniqueCount : null)
    }, ...(bacAvailable ? [{
      v: fmtBourreTime(bourreMs),
      l: t('tempsBourre'),
      delta: pctChange(bourreMs, prevBourreMs),
      icon: Ic.hourglass
    }] : [])];
    // "Tout" only: share of life spent drunk since the very first drink.
    // Counts BAC>0 time strictly up to "now" (not the projected
    // elimination tail) over (now − first drink), so it reads as a true
    // elapsed share. Pushed right after "Temps bourré" to pair the two.
    // Dérivé du BAC → masqué aussi quand `bacAvailable` est faux.
    if (period === 'all' && bacAvailable) {
      const now = Date.now();
      const firstTs = drinks.reduce((min, d) => {
        const t = new Date(`${d.date}T${d.time || '00:00'}`).getTime();
        if (!Number.isFinite(t)) return min;
        return min == null || t < min ? t : min;
      }, null);
      const pct = pctBourreAllTime(sessions, firstTs, now);
      out.push({
        v: `${pct.toFixed(1)}%`,
        l: t('bourre'),
        icon: Ic.hourglass
      });
    }
    // 'all' joins week/month/year/school: the day/week denominators come
    // from `range` (first drink → today), so these rates are meaningful.
    if (period !== 'today') {
      out.push({
        v: sober,
        l: t('joursSobres'),
        delta: pctChange(sober, prevSober)
      });
      out.push({
        v: (agg.count / days).toFixed(1),
        l: t('boissonsJour'),
        delta: pctChange(agg.count / days, prevDays && prevAgg ? prevAgg.count / prevDays : null)
      });
    }
    // Vomis : seulement s'il y en a eu (sur la période ou la précédente).
    if (vomits > 0 || prevVomits > 0) {
      out.push({
        v: vomits,
        l: t('vomis'),
        delta: pctChange(vomits, prevVomits),
        icon: Ic.vomit
      });
    }
    if (period === 'month' || period === 'year' || period === 'school' || period === 'all') {
      const weeks = Math.max(1, days / 7);
      const prevWeeks = prevDays ? Math.max(1, prevDays / 7) : 0;
      out.push({
        v: (agg.count / weeks).toFixed(1),
        l: t('boissonsSem'),
        delta: pctChange(agg.count / weeks, prevWeeks && prevAgg ? prevAgg.count / prevWeeks : null)
      });
    }
    return out;
  }, [agg, prevAgg, sessions, prevSessions, sober, prevSober, bourreMs, prevBourreMs, days, prevDays, period, drinks, bacAvailable, vomits, prevVomits]);
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "general",
    title: t('statistiquesGenerales'),
    sub: t('vueDEnsembleDeVotre'),
    collapsed: collapsed,
    toggleSection: toggleSection
  }, streak > 0 && periodIncludesToday && /*#__PURE__*/React.createElement(HeroStatCard, {
    icon: Ic.flame,
    label: t('streak'),
    value: streak,
    suffix: tn('jourDAffilee', streak)
  }), period === 'all' && streakRecord > 0 && !(streak > 0 && streakRecord === streak) && /*#__PURE__*/React.createElement(HeroStatCard, {
    icon: Ic.flame,
    label: t('record'),
    value: streakRecord,
    suffix: tn('jourDAffilee', streakRecord)
  }), drinks.length > 0 && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(3, 1fr)',
      gap: 8
    }
  }, cards.map((c, i) => /*#__PURE__*/React.createElement(StatCell, {
    key: c.l,
    value: c.v,
    label: c.l,
    icon: c.icon,
    delta: c.delta,
    period: period,
    index: i
  }))), drinks.length > 0 && /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10.5,
      letterSpacing: 0.1,
      lineHeight: 1.4,
      marginTop: 8
    }
  }, t('caloriesEstimationDeLEthanol'), ' ', ETHANOL_KCAL_PER_G, ' ', t('kcalGSucresEtAutres')), drinks.length === 0 && /*#__PURE__*/React.createElement(Card, null, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 12,
      padding: '12px 0',
      textAlign: 'center',
      fontStyle: 'italic',
      fontFamily: fontSerif
    }
  }, t('aucuneDonneePourCettePeriode'))));
}

// Stat tile in the headline grid. Optional `icon` prints a small glyph
// to the left of the value (used by "Temps bourré" — others stay
// number-only to preserve the dense 3-column rhythm). Memoized so a
// re-render of the parent doesn't ripple through every tile when only
// one of them actually changed.
const StatCell = React.memo(function StatCell({
  value,
  label,
  icon,
  delta,
  deltaVs,
  period,
  index = 0
}) {
  useTheme(); // repaint sur bascule de thème malgré React.memo (cf. shared.jsx)
  const reduced = useReducedMotion();
  return /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.surface2,
      borderRadius: 12,
      padding: '12px 10px',
      border: `1px solid ${T.rule}`,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-start',
      minHeight: 64,
      minWidth: 0,
      ...staggerStyle(index, {
        reduced
      })
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'baseline',
      gap: 6,
      fontFamily: fontSerif,
      fontSize: 22,
      color: T.ink,
      letterSpacing: -0.4,
      lineHeight: 1
    }
  }, icon && /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted,
      display: 'flex',
      alignSelf: 'center'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: icon,
    size: 13
  })), /*#__PURE__*/React.createElement("span", {
    style: {
      minWidth: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, value)), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 9.5,
      marginTop: 5,
      letterSpacing: 0.3,
      textTransform: 'uppercase',
      lineHeight: 1.2
    }
  }, label), delta != null && isFinite(delta) && period !== 'all' && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      marginTop: 6
    }
  }, /*#__PURE__*/React.createElement(DeltaBadge, {
    delta: delta,
    vs: deltaVs
  })));
});

// Full-width "hero" stat card: large accent-tinted icon badge on the
// left, label + serif value on the right. Used for the streak to give
// it visual weight matching the BAC gauge below; same primitive could
// host future hero metrics (longest sober streak, …) without dupe.
const HeroStatCard = React.memo(function HeroStatCard({
  icon,
  label,
  value,
  suffix
}) {
  useTheme(); // repaint sur bascule de thème malgré React.memo (cf. shared.jsx)
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 12,
      background: T.accentSoft,
      border: `1px solid ${T.accentSoftBorder}`,
      borderRadius: 14,
      padding: '12px 14px',
      marginBottom: 10
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 36,
      height: 36,
      borderRadius: 12,
      display: 'grid',
      placeItems: 'center',
      background: withAlpha(T.accent, 0.18),
      color: T.accent,
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: icon,
    size: 20
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 9.5,
      letterSpacing: 0.4,
      textTransform: 'uppercase',
      marginBottom: 2
    }
  }, label), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 22,
      color: T.ink,
      letterSpacing: -0.3,
      lineHeight: 1,
      fontStyle: 'italic'
    }
  }, value, suffix && /*#__PURE__*/React.createElement("span", {
    style: {
      fontStyle: 'normal',
      fontFamily: fontSans,
      fontSize: 12,
      color: T.ink2,
      marginLeft: 6,
      letterSpacing: 0
    }
  }, suffix))));
});

// Show every 4th hour label on the hourly bar chart, blank for the
// rest — declared at module level so the reference stays stable
// across renders (React.memo on SvgBarChart relies on it).
const hourlyFormatX = (d, i) => i % 4 === 0 ? d.label : '';
const weekdayTooltip = d => [d.fullLabel, tn('nBoissons', d.v)];
const sessionHourTooltip = weekdayTooltip;

// ── 2. Analyse temporelle ─────────────────────────────────────────
function TemporalSection({
  drinks,
  period,
  collapsed,
  toggleSection,
  agg,
  sessions,
  session = null,
  bacAvailable = true
}) {
  const dayNames = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'];
  // Sur « Jour », les métriques multi-jours n'ont pas de sens (un seul jour
  // de données) : jour de pointe, écart entre sessions et radar hebdo sont
  // masqués — restent l'heure de pointe, la durée de session et le bar horaire.
  // Page d'UNE session (`period: 'session'`) : idem, et le bar horaire suit
  // les heures DE la session dans l'ordre (22h, 23h, 0h…) au lieu de 0h→23h.
  const inSession = period === 'session' && !!session;
  const multiDay = period !== 'today' && period !== 'session';
  // `peakIndex` renvoie null quand l'histogramme est entièrement à zéro
  // (heures/dates invalides) — la cellule affiche alors « — » au lieu de
  // désigner faussement « 0h » / « Dim. ».
  const {
    peakHour,
    peakDow
  } = React.useMemo(() => ({
    peakHour: peakIndex(agg.byHour),
    peakDow: peakIndex(agg.byDow)
  }), [agg]);
  const {
    avgDurationH: avgDuration,
    meanGapDays: between
  } = React.useMemo(() => sessionGapStats(sessions), [sessions]);
  const durationsByCat = React.useMemo(() => drinkDurationByCategory(drinks), [drinks]);
  const fmtH = h => {
    if (!h) return '—';
    // Round to whole minutes first so e.g. 0.999h → "1h", not "0h 60".
    const totalMin = Math.round(h * 60);
    const hh = Math.floor(totalMin / 60);
    const mm = totalMin % 60;
    return mm === 0 ? `${hh}h` : `${hh}h ${String(mm).padStart(2, '0')}`;
  };

  // Barres lun→dim (l'ancien radar 7 branches se lisait mal : aires
  // trompeuses, comparaisons de longueurs radiales difficiles).
  const dailyData = React.useMemo(() => {
    return [1, 2, 3, 4, 5, 6, 0].map(dow => {
      const short = FR_DAYS_SHORT[dow];
      return {
        label: short.charAt(0).toUpperCase() + short.slice(1),
        fullLabel: FR_DAYS_LONG[dow],
        v: agg.byDow[dow]
      };
    });
  }, [agg.byDow]);

  // Pre-shape hourly data so a parent re-render doesn't allocate a
  // fresh array; React.memo on SvgBarChart relies on reference equality.
  const hourlyData = React.useMemo(() => inSession ? sessionHourlyBuckets(session) : agg.byHour.map((v, h) => ({
    v,
    label: `${h}h`
  })), [agg.byHour, inSession, session]);

  // Session : pointe lue sur les heures CHRONOLOGIQUES de la session (à
  // égalité, la plus tôt de la soirée — pas « 0h » parce que 0 < 20).
  const sessionPeakLabel = React.useMemo(() => {
    if (!inSession) return null;
    const i = peakIndex(hourlyData.map(d => d.v));
    return i != null ? hourlyData[i].label : '—';
  }, [inSession, hourlyData]);
  if (drinks.length === 0) {
    return /*#__PURE__*/React.createElement(StatSection, {
      id: "temporal",
      title: t('analyseTemporelle'),
      collapsed: collapsed,
      toggleSection: toggleSection,
      sub: t('repartitionParHeuresEtJours')
    }, /*#__PURE__*/React.createElement(Card, null, /*#__PURE__*/React.createElement("div", {
      style: {
        color: T.muted,
        fontSize: 12,
        padding: '8px 0',
        textAlign: 'center',
        fontStyle: 'italic',
        fontFamily: fontSerif
      }
    }, t('aucuneDonneePourCettePeriode'))));
  }
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "temporal",
    title: t('analyseTemporelle'),
    collapsed: collapsed,
    toggleSection: toggleSection,
    sub: inSession ? t('rythmeDeLaSessionHeure') : t('repartitionParHeuresEtJours')
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(2, 1fr)',
      gap: 8,
      marginBottom: 10
    }
  }, /*#__PURE__*/React.createElement(MiniStat, {
    big: inSession ? sessionPeakLabel : peakHour != null ? `${peakHour}h` : '—',
    label: t('heureDePointe')
  }), multiDay && /*#__PURE__*/React.createElement(MiniStat, {
    big: peakDow != null ? dayNames[peakDow] : '—',
    label: t('jourDePointe')
  }), bacAvailable && !inSession && /*#__PURE__*/React.createElement(MiniStat, {
    big: fmtH(avgDuration),
    label: t('dureeMoySession')
  }), inSession && /*#__PURE__*/React.createElement(MiniStat, {
    big: fmtH((session.lastDrinkTs - session.startTs) / 3600_000),
    label: t('n1reDerniere')
  }), bacAvailable && multiDay && /*#__PURE__*/React.createElement(MiniStat, {
    big: between > 0 ? `${between.toFixed(1)}j` : '—',
    label: t('entreSessions')
  })), /*#__PURE__*/React.createElement(Card, {
    style: {
      marginBottom: 10
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      marginBottom: 10,
      letterSpacing: -0.1
    }
  }, inSession ? t('parHeureDeLaSession') : t('parHeure')), /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 150
  }, w => /*#__PURE__*/React.createElement(SvgBarChart, {
    data: hourlyData,
    width: w,
    height: 150,
    color: T.accent,
    formatX: inSession ? null : hourlyFormatX,
    formatTooltip: inSession ? sessionHourTooltip : undefined,
    valueLabel: t('boissonS'),
    ariaLabel: inSession ? t('boissonsParHeureDeLa') : t('boissonsParHeureDeLa2')
  }))), multiDay && /*#__PURE__*/React.createElement(Card, null, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      marginBottom: 10,
      letterSpacing: -0.1
    }
  }, t('parJourDeLaSemaine')), /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 150
  }, w => /*#__PURE__*/React.createElement(SvgBarChart, {
    data: dailyData,
    width: w,
    height: 150,
    color: T.accent,
    formatTooltip: weekdayTooltip,
    ariaLabel: t('boissonsParJourDeLa')
  }))), durationsByCat.length > 0 && /*#__PURE__*/React.createElement(Card, {
    style: {
      marginTop: 10
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      marginBottom: 10,
      letterSpacing: -0.1
    }
  }, t('dureeDeConsommation')), durationsByCat.map(c => /*#__PURE__*/React.createElement(StatRow, {
    key: c.category,
    label: c.category,
    value: t('minClMin', {
      v: Math.round(c.meanMin),
      v2: fmtDecimal(c.clPerMin, 1, 1)
    })
  }))));
}

// Pure direction badge: green when the metric rises vs the previous
// period, red when it falls, neutral when essentially flat (< 0.5 %).
// Pastille EN LIGNE (jamais en position absolue) : c'est au parent de lui
// réserver sa place, pour qu'elle ne recouvre jamais la valeur qu'elle qualifie.
// `vs` nomme la référence pour les lecteurs d'écran (« la session moyenne »
// sur la page d'une session).
function DeltaBadge({
  delta,
  vs = t('periodePrecedente2')
}) {
  if (delta == null || !isFinite(delta)) return null;
  const rising = delta > 0;
  const flat = Math.abs(delta) < 0.5;
  const positive = flat ? null : rising;
  const fg = positive == null ? T.muted : positive ? T.deltaPos : T.deltaNeg;
  const bg = positive == null ? T.surface2 : positive ? T.deltaPosBg : T.deltaNegBg;
  const value = `${Math.abs(delta).toFixed(0)}%`;
  const arrowIcon = flat ? Ic.trendFlat : rising ? Ic.trendUp : Ic.trendDown;
  const ariaDir = flat ? 'stable' : rising ? 'hausse' : 'baisse';
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: 3,
      flexShrink: 0,
      whiteSpace: 'nowrap',
      color: fg,
      fontSize: 9.5,
      fontFamily: fontNum,
      fontWeight: 600,
      background: bg,
      padding: '2px 6px',
      borderRadius: 99,
      border: `1px solid ${withAlpha(fg, 0.18)}`,
      letterSpacing: 0,
      lineHeight: 1
    },
    "aria-label": t('deVs', {
      ariaDir: ariaDir,
      value: value,
      vs: vs
    })
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: arrowIcon,
    size: 9
  }), value);
}
function MiniStat({
  big,
  label
}) {
  return /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.surface2,
      borderRadius: 12,
      padding: '14px 10px',
      border: `1px solid ${T.rule}`,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      textAlign: 'center'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 22,
      color: T.ink,
      letterSpacing: -0.3,
      lineHeight: 1
    }
  }, big), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10,
      marginTop: 6,
      letterSpacing: 0.3,
      textTransform: 'uppercase'
    }
  }, label));
}
// ── 3. Analyse par catégorie ─────────────────────────────────────
function CategorySection({
  drinks,
  collapsed,
  toggleSection
}) {
  const byCat = React.useMemo(() => {
    const map = {};
    for (const d of drinks) {
      const cat = canonicalCat(d.category) || 'Autre';
      if (!map[cat]) map[cat] = {
        name: cat,
        count: 0,
        volumeCl: 0,
        abvSum: 0,
        abvN: 0,
        names: {}
      };
      const e = map[cat];
      e.count++;
      const cl = toCl(d.quantity, d.unit);
      e.volumeCl += cl;
      if (d.alcoholContent) {
        e.abvSum += d.alcoholContent;
        e.abvN++;
      }
      // Clé normalisée (comme Top boissons / « Boissons diff. ») : la
      // favorite ne se scinde pas sur une variante de casse/espaces.
      const k = drinkNameKey(d.name);
      const rec = e.names[k] || (e.names[k] = {
        name: (d.name || '').trim(),
        count: 0
      });
      rec.count++;
    }
    // Precompute each category's most-logged drink here (once per data
    // change) instead of re-sorting `names` inside the render loop below.
    const out = Object.values(map);
    for (const e of out) {
      e.fav = Object.values(e.names).sort((a, b) => b.count - a.count)[0];
    }
    return out.sort((a, b) => b.count - a.count);
  }, [drinks]);
  // Donut : catégories par nombre décroissant (arcs et légende dans le même
  // ordre « la plus bue d'abord »).
  const catDist = React.useMemo(() => byCat.map(c => ({
    name: c.name,
    v: c.count
  })), [byCat]);
  const catTotal = React.useMemo(() => catDist.reduce((s, x) => s + x.v, 0), [catDist]);
  if (byCat.length === 0) {
    return /*#__PURE__*/React.createElement(StatSection, {
      id: "category",
      title: t('analyseParCategorie'),
      collapsed: collapsed,
      toggleSection: toggleSection,
      sub: t('statistiquesParTypeDeBoisson')
    }, /*#__PURE__*/React.createElement(Card, null, /*#__PURE__*/React.createElement("div", {
      style: {
        color: T.muted,
        fontSize: 12,
        padding: '8px 0',
        textAlign: 'center',
        fontStyle: 'italic',
        fontFamily: fontSerif
      }
    }, t('aucuneDonnee'))));
  }
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "category",
    title: t('analyseParCategorie'),
    collapsed: collapsed,
    toggleSection: toggleSection,
    sub: t('statistiquesParTypeDeBoisson')
  }, /*#__PURE__*/React.createElement(Card, {
    style: {
      marginBottom: 8
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      marginBottom: 12,
      letterSpacing: -0.1
    }
  }, t('repartition')), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 18
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgDonut, {
    data: catDist,
    size: CHART.donut.size,
    thickness: CHART.donut.thickness
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0,
      display: 'flex',
      flexDirection: 'column',
      gap: 7
    }
  }, catDist.map(d => {
    const pct = catTotal > 0 ? Math.round(d.v / catTotal * 100) : 0;
    return /*#__PURE__*/React.createElement("div", {
      key: d.name,
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        fontSize: 11
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        width: 8,
        height: 8,
        borderRadius: 99,
        background: catColor(d.name, 65),
        flexShrink: 0
      }
    }), /*#__PURE__*/React.createElement("span", {
      style: {
        color: T.ink,
        flex: 1,
        minWidth: 0,
        letterSpacing: -0.1,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap'
      }
    }, d.name), /*#__PURE__*/React.createElement("span", {
      style: {
        color: T.muted,
        fontFamily: fontNum
      }
    }, pct, "%"));
  })))), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gap: 8
    }
  }, byCat.map(c => {
    const fav = c.fav;
    const avgVol = c.count ? c.volumeCl / c.count / 100 : 0;
    const avgAbv = c.abvN ? c.abvSum / c.abvN : 0;
    return /*#__PURE__*/React.createElement(Card, {
      key: c.name,
      style: {
        padding: 14
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        marginBottom: 10
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        width: 10,
        height: 10,
        borderRadius: 99,
        background: catColor(c.name, 65)
      }
    }), /*#__PURE__*/React.createElement("div", {
      style: {
        flex: 1,
        color: T.ink,
        fontSize: 14,
        fontWeight: 500
      }
    }, c.name), /*#__PURE__*/React.createElement("div", {
      style: {
        fontFamily: fontNum,
        fontSize: 13,
        color: T.accent,
        fontWeight: 500
      }
    }, c.count, "\xD7")), /*#__PURE__*/React.createElement("div", {
      style: {
        display: 'grid',
        gridTemplateColumns: 'repeat(2, 1fr)',
        gap: '5px 14px'
      }
    }, /*#__PURE__*/React.createElement(StatRow, {
      label: t('volume'),
      value: `${(c.volumeCl / 100).toFixed(1)}L`
    }), /*#__PURE__*/React.createElement(StatRow, {
      label: t('volumeMoyen'),
      value: `${avgVol.toFixed(2)}L`
    }), /*#__PURE__*/React.createElement(StatRow, {
      label: t('degreMoyen'),
      value: `${avgAbv.toFixed(1)}%`
    }), /*#__PURE__*/React.createElement(StatRow, {
      label: t('favorite'),
      value: fav ? fav.name : '—',
      truncate: true
    })));
  })));
}

// `truncate` coupe la VALEUR (nom long à droite) ; `truncateLabel` coupe le
// LIBELLÉ et garde la valeur entière (liste de noms → compteur).
function StatRow({
  label,
  value,
  truncate,
  truncateLabel
}) {
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      justifyContent: 'space-between',
      gap: 8,
      fontSize: 11,
      borderTop: `1px dashed ${T.rule}`,
      paddingTop: 5
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted,
      letterSpacing: 0.1,
      ...(truncateLabel ? {
        minWidth: 0,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap'
      } : {})
    }
  }, label), /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.ink2,
      fontFamily: fontNum,
      ...(truncateLabel ? {
        flexShrink: 0
      } : {}),
      ...(truncate ? {
        maxWidth: 120,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap'
      } : {})
    }
  }, value));
}

// ── 4. Top 10 des boissons ────────────────────────────────────────
// Classement des boissons par nombre de saisies (helper pur, partagé par
// Top boissons et la carte « Boisson favorite » du Wrapped : même clé, même
// tri, donc même n° 1). Même clé normalisée que `aggregateGeneral`
// (« Boissons diff. ») : « Pilsner » et « pilsner  » forment UNE ligne ; le
// nom affiché est la première casse rencontrée. Tri stable : à égalité,
// l'ordre de première apparition dans `drinks`.
function topDrinksByName(drinks) {
  const map = {};
  for (const d of drinks || []) {
    const key = drinkNameKey(d.name);
    if (!map[key]) {
      map[key] = {
        key,
        name: (d.name || '').trim(),
        count: 0,
        volumeCl: 0,
        kcal: 0,
        lastDate: null
      };
    }
    const e = map[key];
    e.count++;
    e.kcal += drinkAlcoholGrams(d) * ETHANOL_KCAL_PER_G;
    e.volumeCl += toCl(d.quantity, d.unit);
    if (!e.lastDate || (d.date || '') > e.lastDate) e.lastDate = d.date;
  }
  return Object.values(map).sort((a, b) => b.count - a.count);
}
function TopDrinksSection({
  drinks,
  collapsed,
  toggleSection
}) {
  const ratings = useRatings();
  const top = React.useMemo(() => topDrinksByName(drinks).slice(0, 10), [drinks]);
  if (top.length === 0) {
    return /*#__PURE__*/React.createElement(StatSection, {
      id: "top",
      title: t('top10DesBoissons'),
      collapsed: collapsed,
      toggleSection: toggleSection,
      sub: t('vosBoissonsLesPlusConsommees')
    }, /*#__PURE__*/React.createElement(Card, null, /*#__PURE__*/React.createElement("div", {
      style: {
        color: T.muted,
        fontSize: 12,
        padding: '8px 0',
        textAlign: 'center',
        fontStyle: 'italic',
        fontFamily: fontSerif
      }
    }, t('aucuneDonnee'))));
  }
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "top",
    title: t('top10DesBoissons'),
    collapsed: collapsed,
    toggleSection: toggleSection,
    sub: t('vosBoissonsLesPlusConsommees')
  }, /*#__PURE__*/React.createElement(Card, {
    style: {
      padding: '4px 4px'
    }
  }, top.map((d, i) => /*#__PURE__*/React.createElement("div", {
    key: d.name,
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 12,
      padding: '12px 12px',
      borderBottom: i === top.length - 1 ? 'none' : `1px solid ${T.rule}`
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 24,
      height: 24,
      borderRadius: 8,
      background: i < 3 ? T.accent : T.surface3,
      color: i < 3 ? T.accentInk : T.ink2,
      display: 'grid',
      placeItems: 'center',
      flexShrink: 0,
      fontSize: 11,
      fontWeight: 600,
      fontFamily: fontNum
    }
  }, i + 1), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      marginBottom: 2
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 13,
      letterSpacing: -0.1,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      flex: 1,
      minWidth: 0
    }
  }, d.name), /*#__PURE__*/React.createElement(Stars, {
    n: ratings[ratingKey(d.name)] || 0,
    size: 10
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10.5,
      letterSpacing: 0.1,
      fontFamily: fontNum
    }
  }, d.count, ' ', t('fois'), ' ', (d.volumeCl / 100).toFixed(2), "L \xB7 ", Math.round(d.kcal), ' ', t('kcal'), ' ', fmtDateMedium(d.lastDate))), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontNum,
      color: T.accent,
      fontSize: 13,
      fontWeight: 500
    }
  }, d.count)))));
}
// ── 5. Alcoolémie (BAC + records) ────────────────────────────────
// Toggle state for the secondary "Prévision de session" chart. The
// calculations always run (so other panels could re-use them); the
// toggle only governs visibility of the chart + mini-stats.
const FORECAST_ENABLED_KEY = 'alconote.stats.bacForecast.enabled';
function loadForecastEnabled() {
  try {
    const v = localStorage.getItem(FORECAST_ENABLED_KEY);
    return v == null ? true : v === '1';
  } catch {
    return true;
  }
}
function saveForecastEnabled(enabled) {
  try {
    localStorage.setItem(FORECAST_ENABLED_KEY, enabled ? '1' : '0');
  } catch {}
}

// Single source of truth for BAC. Both the header pill and the Stats
// section read from this context so they always show the exact same
// rounded mg/L value, recomputed on the same 60s tick.
const BacContext = React.createContext({
  current: 0,
  points: [],
  drinks: []
});
function useBacInfo() {
  return React.useContext(BacContext);
}

// Owns the single BAC computation and the 60s decay tick. Kept in its own
// provider (instead of inline in AppShell) so the tick re-renders ONLY the
// BacContext consumers — the header pill and the BAC stat section. <App/>
// passes a stable `children` element, so React bails out of re-rendering
// the rest of the shell (the three tabs) on every tick.
function BacProvider({
  children
}) {
  const {
    drinks
  } = useDrinks();
  const settings = useSettings();
  const bacOpts = useBacOpts();
  const [bacTick, setBacTick] = React.useState(0);
  React.useEffect(() => {
    const id = setInterval(() => setBacTick(t => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);
  const bacInfo = React.useMemo(() => {
    const w = Number(settings.userWeight) || DEFAULT_WEIGHT_KG;
    const g = settings.userGender || 'male';
    if (typeof computeBacOverTime !== 'function') return {
      current: 0,
      points: [],
      drinks: []
    };
    return computeBacOverTime(drinks, w, g, bacOpts);
    // bacTick is an intentional dep: it keeps the value decaying live even
    // when neither the drinks nor the Widmark settings change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drinks, settings.userWeight, settings.userGender, bacOpts, bacTick]);
  return /*#__PURE__*/React.createElement(BacContext.Provider, {
    value: bacInfo
  }, children);
}

// Wraps SvgBACProjection in a width-measured container so the viewBox
// matches actual pixel dimensions. Eliminates preserveAspectRatio
// whitespace and prevents truncation of axis/threshold labels.
//
// `minHeight` reserves space before the first measurement so the chart
// never collapses to 0 px during the initial frame and the surrounding
// card doesn't reflow when the SVG mounts.
// Slightly taller ratio + higher min height: the curve should be
// legible end-to-end, including thresholds and labels, on the
// narrowest phone screens we support.
const bacChartHeight = width => Math.max(180, Math.min(240, Math.round(width * 0.6)));

// Pic de la courbe affichée (helper pur, testable) : la courbe de
// computeBacOverTime démarre au DERNIER épisode, son maximum est donc le pic
// de la session en cours (ou de la dernière) — y compris un pic encore À
// VENIR (absorption en cours des verres déjà bus). → { bac, t, ms, future }
// (t en heures relatives à `nowMs`), ou null sans taux > 0.
function bacCurvePeak(points, nowMs = Date.now()) {
  let best = null;
  for (const p of points || []) {
    if (!p || !(p.bac > 0)) continue;
    if (!best || p.bac > best.bac) best = p;
  }
  if (!best) return null;
  return {
    bac: best.bac,
    t: best.t,
    ms: nowMs + best.t * 3600_000,
    future: best.t > 1 / 120
  };
}

// En-tête du pic de session (carte « Projection d'alcoolémie ») : chiffre
// serif + heure d'horloge, aligné à droite du titre — hors du graphe, il ne
// masque jamais la courbe ni la tooltip.
function BacPeakBadge({
  peak,
  live
}) {
  if (!peak) return null;
  const clock = localTime(new Date(peak.ms));
  const lvl = bacLevel(Math.round(peak.bac));
  const title = live || peak.future ? t('picDeLaSession') : t('picDeLaDerniereSession');
  const when = peak.future ? t('prevuA', {
    clock: clock
  }) : t('atteintA', {
    clock: clock
  });
  return /*#__PURE__*/React.createElement("div", {
    role: "group",
    "aria-label": t('mgL6', {
      title: title,
      v: Math.round(peak.bac),
      when: when
    }),
    style: {
      textAlign: 'right',
      flexShrink: 0,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 9.5,
      letterSpacing: 0.3,
      textTransform: 'uppercase',
      whiteSpace: 'nowrap'
    }
  }, title), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'baseline',
      justifyContent: 'flex-end',
      gap: 6,
      marginTop: 4
    }
  }, /*#__PURE__*/React.createElement("span", {
    "aria-hidden": "true",
    style: {
      width: 8,
      height: 8,
      borderRadius: 99,
      background: lvl.color,
      alignSelf: 'center'
    }
  }), /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: 22,
      color: T.ink,
      letterSpacing: -0.4,
      lineHeight: 1
    }
  }, Math.round(peak.bac)), /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 10,
      color: T.ink2
    }
  }, "mg/L")), /*#__PURE__*/React.createElement("div", {
    style: {
      color: peak.future ? T.accent : T.muted,
      fontSize: 10.5,
      fontFamily: fontNum,
      marginTop: 4,
      whiteSpace: 'nowrap'
    }
  }, when));
}
function BACProjectionResponsive({
  points,
  peak
}) {
  return /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 180
  }, width => /*#__PURE__*/React.createElement(SvgBACProjection, {
    points: points,
    width: width,
    height: bacChartHeight(width),
    nowMs: Date.now(),
    peakT: peak ? peak.t : null
  }));
}
function BACForecastResponsive({
  realPoints,
  projectedPoints,
  meanPeakBac,
  etaPeakHours,
  truncated
}) {
  return /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 180
  }, width => /*#__PURE__*/React.createElement(SvgBACForecast, {
    realPoints: realPoints,
    projectedPoints: projectedPoints,
    meanPeakBac: meanPeakBac,
    etaPeakHours: etaPeakHours,
    truncated: truncated,
    width: width,
    height: bacChartHeight(width),
    nowMs: Date.now()
  }));
}

// Records below this BAC aren't surfaced as "records" — a single
// pint shouldn't sit alongside actual milestones. Mirrors the legacy
// `recordBACIfPeak` 200 mg/L threshold.
const BAC_RECORD_MIN = 200;

// Two-segment pill toggle for the "Prévision de session" card. Mirrors
// the visual contract of PeriodSwitcher at a smaller scale so the
// section header stays uncluttered. Uppercase labels match the
// "secondary label" treatment from the design system.
function ForecastToggle({
  enabled,
  onChange
}) {
  const pill = (active, label, onClick) => /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onClick,
    "aria-pressed": active,
    style: {
      ...ghostButton,
      padding: '4px 9px',
      borderRadius: 7,
      background: active ? T.accent : 'transparent',
      color: active ? T.accentInk : T.muted,
      fontSize: 9.5,
      letterSpacing: 0.3,
      textTransform: 'uppercase',
      fontWeight: active ? 600 : 500,
      transition: 'background 0.18s ease, color 0.18s ease'
    }
  }, label);
  return /*#__PURE__*/React.createElement("div", {
    role: "group",
    "aria-label": t('affichageDeLaPrevision'),
    style: {
      display: 'flex',
      gap: 2,
      padding: 2,
      background: T.surface3,
      borderRadius: 9,
      border: `1px solid ${T.rule}`,
      flexShrink: 0
    }
  }, pill(enabled, t('affichee'), () => onChange(true)), pill(!enabled, t('masquee'), () => onChange(false)));
}

// 2×2 grid of small stats summarising the forecast: current g/h rate,
// mean historical session duration, mean historical peak BAC, ETA peak.
// Missing values render as "—" so the grid layout stays stable when
// the user has no past sessions yet.
function ForecastMiniStats({
  forecast,
  fmtTime
}) {
  const rate = forecast.hasCurrentSession ? `${forecast.currentRateGph.toFixed(1)} g/h` : '—';
  const duration = forecast.meanDrinkingMs != null ? fmtTime(forecast.meanDrinkingMs / 3600_000) : '—';
  const peak = forecast.meanPeakBac != null ? `${Math.round(forecast.meanPeakBac)}` : '—';
  const eta = forecast.etaPeakHours === 0 ? I18N.t('maintenant') : forecast.etaPeakHours != null ? fmtTime(forecast.etaPeakHours) : forecast.meanPeakBac != null && forecast.hasCurrentSession ? '∞' : '—';
  const item = (icon, label, value, unit) => /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.surface3,
      borderRadius: 12,
      padding: '10px 8px',
      border: `1px solid ${T.rule}`,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      textAlign: 'center'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 5,
      marginBottom: 6
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: icon,
    size: 11,
    color: T.muted
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 9.5,
      letterSpacing: 0.3,
      textTransform: 'uppercase'
    }
  }, label)), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 18,
      color: T.ink,
      letterSpacing: -0.3,
      lineHeight: 1
    }
  }, value), unit && /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 9,
      marginTop: 3,
      fontFamily: fontNum,
      letterSpacing: 0.2
    }
  }, unit));
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(4, 1fr)',
      gap: 6,
      marginBottom: 10
    }
  }, item(Ic.flame, t('rythme'), rate, null), item(Ic.hourglass, t('dureeMoy'), duration, null), item(Ic.star, t('peakMoy'), peak, 'mg/L'), item(Ic.clock, t('etaPeak'), eta, null));
}
function BACSection({
  collapsed,
  toggleSection,
  allSessions,
  sessions,
  prevSessions,
  period,
  weight,
  gender,
  bacOpts,
  onOpenSession
}) {
  const bacInfo = useBacInfo();
  const currentBAC = bacInfo.current || 0;
  const level = bacLevel(currentBAC);

  // Taux moyen PAR SESSION sur la période — helper module `meanSessionBac`
  // (moyenne des `avgBac` intra-session, mg/L), partagé et testé.
  const periodAvgSession = React.useMemo(() => meanSessionBac(sessions), [sessions]);
  const periodAvgDelta = React.useMemo(() => {
    const cur = meanSessionBac(sessions),
      prev = meanSessionBac(prevSessions);
    if (cur == null || prev == null || prev === 0) return null;
    return (cur - prev) / prev * 100;
  }, [sessions, prevSessions]);
  const [forecastEnabled, setForecastEnabledState] = React.useState(loadForecastEnabled);
  const setForecastEnabled = v => {
    setForecastEnabledState(v);
    saveForecastEnabled(v);
  };

  // Forecast is always computed (the toggle only governs visibility),
  // so other panels could reuse the same memo without forcing the user
  // to enable display. Seeded with the REAL future curve of already-logged
  // drinks (bacInfo.points, t ≥ 0) so the projection follows the genuine
  // in-flight absorption instead of plunging right after a drink is logged.
  const forecast = React.useMemo(() => computeBacForecast(currentBAC, allSessions, weight, gender, Date.now(), (bacInfo.points || []).filter(p => p.t >= -1e-9), bacOpts), [currentBAC, allSessions, weight, gender, bacInfo.points, bacOpts]);
  // Clip the realized curve to the ongoing session so "Prévision de
  // session" shows only the current episode + its projection, not the
  // last 24 h of unrelated (already-sober) sessions.
  const realPastPoints = React.useMemo(() => {
    const startRelH = (forecast.sessionStartMs - Date.now()) / 3600_000;
    return (bacInfo.points || []).filter(p => p.t <= 0 && p.t >= startRelH - 1e-6);
  }, [bacInfo.points, forecast.sessionStartMs]);

  // Heures exactes issues de la courbe (computeBacOverTime) : elles intègrent
  // l'absorption en cours — le taux peut encore MONTER avant de redescendre,
  // ce que l'ancienne division `currentBAC / élimination` ignorait (sobriété
  // sous-estimée de toute la montée restante juste après une boisson).
  const hoursToSober = bacInfo.soberInH != null ? bacInfo.soberInH : currentBAC / BAC_BETA0;
  const hoursToLegal = bacInfo.legalInH != null ? bacInfo.legalInH : Math.max(0, (currentBAC - BAC_LEGAL_LIMIT) / BAC_BETA0);

  // Pic de la session en cours (ou de la dernière) et son heure — atteint
  // ou encore à venir (absorption en cours).
  const curvePeak = React.useMemo(() => bacCurvePeak(bacInfo.points), [bacInfo.points]);
  const fmtTime = fmtDurationHM;
  // Heure d'horloge cible (« → 23:45 ») sous la durée : lève l'ambiguïté entre
  // une DURÉE restante ("2h16") et une heure ("2h16" se lit comme 02:16).
  // null quand déjà sobre/légal (la cellule affiche alors "—").
  const fmtEtaClock = h => h > 0 ? localTime(new Date(Date.now() + h * 3600_000)) : null;
  const relevantDrinks = React.useMemo(() => {
    const now = Date.now();
    return bacInfo.drinks.slice(-3).reverse().map(d => ({
      name: d.name,
      qty: `${d.quantity} ${d.unit}`,
      abv: d.alcoholContent || 0,
      hoursAgo: ((now - new Date(`${d.date}T${d.time}`).getTime()) / 3600_000).toFixed(1)
    }));
  }, [bacInfo.drinks]);

  // One record per drinking session above the 200 mg/L threshold:
  // peak BAC of that session, timestamped at the moment of the peak.
  // Records are derived from drinks (no DB writes) and stay read-only —
  // they update automatically when the underlying drinks change.
  // Records DE LA PÉRIODE sélectionnée (`sessions` = sessions complètes
  // touchant la période) — « Tout » = records absolus. Top 3 : des jalons,
  // pas un journal.
  const sortedRecords = React.useMemo(() => {
    return (sessions || []).filter(s => s.peakBac >= BAC_RECORD_MIN).map(s => ({
      id: s.id,
      session: s,
      // tap → page de CETTE session
      bacValue: Math.round(s.peakBac),
      timestamp: new Date(s.peakTs),
      date: _fmtIso(new Date(s.peakTs)),
      drinkCount: s.drinks.length
    })).sort((a, b) => b.bacValue - a.bacValue).slice(0, 3);
  }, [sessions]);
  const totalRecords = React.useMemo(() => (sessions || []).filter(s => s.peakBac >= BAC_RECORD_MIN).length, [sessions]);
  const highest = sortedRecords[0];
  const others = sortedRecords.slice(1);
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "bac",
    title: t('alcoolemie'),
    collapsed: collapsed,
    toggleSection: toggleSection,
    sub: t('estimationBacFormuleDeWidmark')
  }, /*#__PURE__*/React.createElement(Card, {
    style: {
      padding: 16,
      marginBottom: 10
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      justifyContent: 'flex-end',
      marginBottom: 4
    }
  }, /*#__PURE__*/React.createElement(ScopeChip, {
    label: t('enDirect')
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 18,
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement(BACGauge, {
    bac: currentBAC,
    level: level
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      textAlign: 'center',
      color: level.color,
      fontSize: 13,
      fontWeight: 500,
      letterSpacing: 0.1,
      marginBottom: 14
    }
  }, level.text), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: '1fr 1fr',
      gap: 8
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.surface3,
      borderRadius: 12,
      padding: '12px 12px',
      border: `1px solid ${T.rule}`,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      textAlign: 'center'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      marginBottom: 6,
      justifyContent: 'center'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.clock,
    size: 12,
    color: T.muted
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 9.5,
      letterSpacing: 0.5,
      textTransform: 'uppercase'
    }
  }, t('sobriete'))), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 20,
      color: T.ink,
      letterSpacing: -0.3
    }
  }, fmtTime(hoursToSober)), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10.5,
      fontFamily: fontNum,
      marginTop: 3
    }
  }, fmtEtaClock(hoursToSober) ? `→ ${fmtEtaClock(hoursToSober)}` : '—')), /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.surface3,
      borderRadius: 12,
      padding: '12px 12px',
      border: `1px solid ${T.rule}`,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      textAlign: 'center'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      marginBottom: 6,
      justifyContent: 'center'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.car,
    size: 12,
    color: T.muted
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 9.5,
      letterSpacing: 0.5,
      textTransform: 'uppercase'
    }
  }, t('conduite500'))), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 20,
      color: T.ink,
      letterSpacing: -0.3
    }
  }, fmtTime(hoursToLegal)), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10.5,
      fontFamily: fontNum,
      marginTop: 3
    }
  }, fmtEtaClock(hoursToLegal) ? `→ ${fmtEtaClock(hoursToLegal)}` : '—')))), periodAvgSession != null && /*#__PURE__*/React.createElement(Card, {
    style: {
      padding: 14,
      marginBottom: 10
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 9.5,
      letterSpacing: 0.5,
      textTransform: 'uppercase',
      marginBottom: 4
    }
  }, t('tauxMoyenParSession')), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink2,
      fontSize: 11,
      lineHeight: 1.4
    }
  }, t('moyenneIntraSessionPuisMoyenne')), periodAvgDelta != null && period !== 'all' && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      marginTop: 6
    }
  }, /*#__PURE__*/React.createElement(DeltaBadge, {
    delta: periodAvgDelta
  }))), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 24,
      color: T.ink,
      letterSpacing: -0.3,
      lineHeight: 1,
      whiteSpace: 'nowrap',
      flexShrink: 0
    }
  }, Math.round(periodAvgSession), /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: fontSans,
      fontSize: 12,
      color: T.ink2,
      marginLeft: 5
    }
  }, "mg/L")))), bacInfo.points.length > 0 && /*#__PURE__*/React.createElement(Card, {
    style: {
      marginBottom: 10
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 12,
      marginBottom: 10
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      letterSpacing: -0.1,
      minWidth: 0
    }
  }, t('projectionDAlcoolemie')), /*#__PURE__*/React.createElement(BacPeakBadge, {
    peak: curvePeak,
    live: currentBAC > 0
  })), /*#__PURE__*/React.createElement(BACProjectionResponsive, {
    points: bacInfo.points,
    peak: curvePeak
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10,
      marginTop: 6,
      fontStyle: 'italic',
      fontFamily: fontSerif
    }
  }, t('glissezLeDoigtSurLe'))), forecast.hasCurrentSession && /*#__PURE__*/React.createElement(Card, {
    style: {
      marginBottom: 10
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      marginBottom: forecastEnabled ? 8 : 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      letterSpacing: -0.1
    }
  }, t('previsionDeSession')), /*#__PURE__*/React.createElement(ForecastToggle, {
    enabled: forecastEnabled,
    onChange: setForecastEnabled
  })), forecastEnabled && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(ForecastMiniStats, {
    forecast: forecast,
    fmtTime: fmtTime
  }), /*#__PURE__*/React.createElement(BACForecastResponsive, {
    realPoints: realPastPoints,
    projectedPoints: forecast.projectedPoints,
    meanPeakBac: forecast.meanPeakBac,
    etaPeakHours: forecast.etaPeakHours,
    truncated: forecast.truncated
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10,
      marginTop: 6,
      fontStyle: 'italic',
      fontFamily: fontSerif
    }
  }, forecast.hasHistory ? t('extrapolationAuRythmeActuelJusqu') : t('rythmeActuelPasEncoreDe')))), relevantDrinks.length > 0 && /*#__PURE__*/React.createElement(Card, {
    style: {
      marginBottom: 10
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      marginBottom: 10,
      letterSpacing: -0.1
    }
  }, t('consommationsPrisesEnCompte'), bacInfo.drinks.length, ")", bacInfo.drinks.length > relevantDrinks.length ? t('plusRecentes', {
    length: relevantDrinks.length
  }) : ''), relevantDrinks.map((d, i) => /*#__PURE__*/React.createElement("div", {
    key: i,
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      padding: '8px 0',
      borderTop: i === 0 ? 'none' : `1px dashed ${T.rule}`
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12,
      flex: 1,
      letterSpacing: -0.1,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, d.name), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink2,
      fontSize: 10.5,
      fontFamily: fontNum
    }
  }, d.qty, " \xB7 ", d.abv, "%"), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10,
      fontFamily: fontNum,
      minWidth: 52,
      textAlign: 'right'
    }
  }, t('ilYA'), ' ', d.hoursAgo, "h")))), sortedRecords.length > 0 && /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: 8,
      padding: '0 2px 8px'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 13,
      fontWeight: 500,
      letterSpacing: -0.1
    }
  }, period === 'all' ? t('recordsDAlcoolemie') : t('recordsDeLaPeriode')), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 6
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10.5,
      fontFamily: fontNum,
      background: T.surface2,
      padding: '2px 8px',
      borderRadius: 99,
      border: `1px solid ${T.rule}`
    }
  }, totalRecords))), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      gap: 6
    }
  }, highest && /*#__PURE__*/React.createElement(BACRecordRow, {
    record: highest,
    isHighest: true,
    onOpen: onOpenSession
  }), others.map(r => /*#__PURE__*/React.createElement(BACRecordRow, {
    key: r.id,
    record: r,
    onOpen: onOpenSession
  })))));
}
function BACGauge({
  bac,
  level
}) {
  const {
    size,
    thickness
  } = CHART.gauge;
  const cx = size / 2,
    cy = size / 2;
  const r = size / 2 - thickness / 2 - 2;
  const circ = 2 * Math.PI * r;
  // Fixed full-scale: a level-relative cap makes the ring shrink when BAC
  // crosses a band boundary upward (e.g. 480→96 %, 520→52 %), which reads
  // as "drinking more empties the gauge". BAC_CHART_CAP (= le plafond des
  // charts BAC) keeps the arc monotonic and the family consistent.
  const frac = Math.min(1, bac / BAC_CHART_CAP);
  return /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'relative',
      width: size,
      height: size
    }
  }, /*#__PURE__*/React.createElement("svg", {
    viewBox: `0 0 ${size} ${size}`,
    width: size,
    height: size,
    role: "img",
    "aria-label": t('alcoolemieEstimeeMilligrammesParLitr', {
      bac: bac
    })
  }, /*#__PURE__*/React.createElement("circle", {
    cx: cx,
    cy: cy,
    r: r,
    fill: "none",
    stroke: T.rule,
    strokeWidth: thickness
  }), /*#__PURE__*/React.createElement("circle", {
    cx: cx,
    cy: cy,
    r: r,
    fill: "none",
    stroke: level.color,
    strokeWidth: thickness,
    strokeLinecap: "round",
    strokeDasharray: `${frac * circ} ${circ}`,
    transform: `rotate(-90 ${cx} ${cy})`
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'absolute',
      inset: 0,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 36,
      color: T.ink,
      letterSpacing: -1,
      lineHeight: 1
    }
  }, bac), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10,
      letterSpacing: 1,
      marginTop: 2
    }
  }, t('mgL7'))));
}

// Read-only record row. Records are derived automatically from the
// Widmark sessions, so there's no manual delete — to remove a record
// the user deletes the underlying drink in the Historique tab.
// Tap (si `onOpen`) → ouvre la page de la session du record.
function BACRecordRow({
  record,
  isHighest,
  onOpen
}) {
  const level = bacLevel(record.bacValue);
  const d = new Date(record.timestamp || record.date);
  // Compare calendar days (midnight to midnight) so a peak logged late
  // last night isn't labelled "Aujourd'hui" just after midnight.
  const dMid = new Date(d);
  dMid.setHours(0, 0, 0, 0);
  const todayMid = new Date();
  todayMid.setHours(0, 0, 0, 0);
  const daysAgo = Math.round((todayMid - dMid) / 86400_000);
  const dateLabel = daysAgo === 0 ? t('aujourdHuiAH', {
    v: d.getHours(),
    v2: String(d.getMinutes()).padStart(2, '0')
  }) : daysAgo === 1 ? t('hierAH', {
    v: d.getHours(),
    v2: String(d.getMinutes()).padStart(2, '0')
  }) : daysAgo < 7 ? t('joursH', {
    daysAgo: daysAgo,
    v: d.getHours(),
    v2: String(d.getMinutes()).padStart(2, '0')
  }) : `${d.getDate()} ${FR_MONTHS_DOTTED[d.getMonth()]} · ${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`;
  const press = usePressScale();
  const canOpen = !!(onOpen && record.session);
  const Tag = canOpen ? 'button' : 'div';
  const btnProps = canOpen ? {
    type: 'button',
    onClick: () => onOpen(record.session),
    'aria-label': t('recordMgLOuvrirLa', {
      bacValue: record.bacValue,
      dateLabel: dateLabel
    }),
    ...press.handlers
  } : {};
  return /*#__PURE__*/React.createElement(Tag, _extends({}, btnProps, {
    style: {
      background: T.surface2,
      borderRadius: 14,
      border: `1px solid ${isHighest ? level.color : T.rule}`,
      padding: '10px 12px',
      display: 'flex',
      alignItems: 'center',
      gap: 12,
      boxShadow: isHighest ? `0 0 0 1px ${withAlpha(level.color, 0.25)}, 0 4px 12px ${withAlpha(level.color, 0.12)}` : 'none',
      ...(canOpen ? {
        width: '100%',
        textAlign: 'left',
        fontFamily: 'inherit',
        color: 'inherit',
        cursor: 'pointer',
        margin: 0
      } : null)
    }
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      width: 10,
      height: 10,
      borderRadius: 99,
      background: level.color,
      flexShrink: 0,
      boxShadow: `0 0 8px ${withAlpha(level.color, 0.5)}`
    }
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      marginBottom: 2
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: fontSerif,
      fontSize: 17,
      color: T.ink,
      letterSpacing: -0.3,
      fontStyle: isHighest ? 'italic' : 'normal'
    }
  }, record.bacValue, /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 10,
      color: T.muted,
      fontStyle: 'normal',
      fontFamily: fontSans,
      marginLeft: 2
    }
  }, "mg/L")), isHighest && /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 8.5,
      color: T.accent,
      background: T.accentSoft,
      padding: '2px 6px',
      borderRadius: 99,
      border: `1px solid ${T.accentSoftBorder}`,
      letterSpacing: 0.8,
      textTransform: 'uppercase',
      fontWeight: 600
    }
  }, t('record'))), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10.5,
      letterSpacing: 0.1,
      fontFamily: fontNum
    }
  }, dateLabel, " \xB7 ", tn('nConsos', record.drinkCount || 0))), canOpen && /*#__PURE__*/React.createElement("span", {
    "aria-hidden": "true",
    style: {
      display: 'flex',
      color: T.muted,
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.chevR,
    size: 16
  })));
}
// ── 7. Évolution mensuelle ────────────────────────────────────────
// Évolution mensuelle (helper pur, testable) : les 12 derniers mois au plus,
// jusqu'au mois EN COURS (sinon une pause de deux mois disparaît) ; les mois
// vides valent 0. `meanG` = moyenne des mois complets (le mois en cours la
// tirerait vers le bas). Journal commencé ce mois-ci → séries vides (la
// section affiche son état partiel).
const TREND_MONTHS = 12;
function computeMonthlyTrends(allDrinks, now = new Date()) {
  const buckets = {};
  for (const d of allDrinks) {
    if (!d.date) continue;
    const k = d.date.slice(0, 7);
    if (!buckets[k]) buckets[k] = {
      drinks: 0,
      alcohol: 0
    };
    buckets[k].drinks++;
    buckets[k].alcohol += drinkAlcoholGrams(d);
  }
  const dataMonths = Object.keys(buckets).sort();
  const none = {
    labels: [],
    fullLabels: [],
    drinks: [],
    alcoholG: [],
    meanG: null
  };
  if (!dataMonths.length) return none;
  const parse = k => {
    const [y, m] = k.split('-').map(Number);
    return new Date(y, m - 1, 1);
  };
  const endD = new Date(now.getFullYear(), now.getMonth(), 1);
  const firstD = parse(dataMonths[0]);
  if (firstD >= endD) return none;
  const startD = new Date(endD);
  startD.setMonth(startD.getMonth() - (TREND_MONTHS - 1));
  if (startD < firstD) startD.setTime(firstD.getTime());
  const keys = [];
  for (let d = new Date(startD); d <= endD; d.setMonth(d.getMonth() + 1)) {
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  // Douze mois au plus : chaque nom n'apparaît qu'une fois, l'année va dans
  // l'infobulle (`fullLabels`).
  const name = k => {
    const s = FR_MONTHS_SHORT[Number(k.slice(5)) - 1];
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const past = keys.slice(0, -1);
  return {
    labels: keys.map(name),
    fullLabels: keys.map(k => `${name(k)} ${k.slice(0, 4)}`),
    meanG: past.reduce((s, k) => s + (buckets[k] ? buckets[k].alcohol : 0), 0) / past.length,
    drinks: keys.map(k => buckets[k] ? buckets[k].drinks : 0),
    alcoholG: keys.map(k => buckets[k] ? Math.round(buckets[k].alcohol) : 0)
  };
}

// Comparaison cumulée période courante vs précédente (helper pur, testable).
// Cumule jour par jour (alcool pur en g, plus honnête que le nombre de verres)
// le long de chaque plage, ALIGNÉ par index de jour (J1, J2, …) — pas par date
// calendaire — pour répondre à « suis-je au-dessus de mon rythme d'avant ? ».
// Les deux séries ont la même longueur ; chacune vaut null après sa fin (la
// période en cours s'arrête à aujourd'hui : un plat futur se lisait comme
// « plus rien bu »). Les libellés d'axe X sont éclaircis (≈ 8 visibles).
function buildCumulativeComparison(curDrinks, prevDrinks, range, prevRange, metric = 'grams', now = new Date()) {
  const valOf = d => metric === 'count' ? 1 : drinkAlcoholGrams(d);
  const daySpan = rg => rg ? Math.max(1, Math.round((rg.end - rg.start) / 86400_000) + 1) : 0;
  const cumulate = (drinks, rg, len) => {
    const per = new Array(len).fill(0);
    if (rg) {
      const startMid = new Date(rg.start);
      startMid.setHours(0, 0, 0, 0);
      for (const d of drinks || []) {
        if (!d.date) continue;
        const dt = new Date(d.date + 'T00:00:00');
        const idx = Math.round((dt - startMid) / 86400_000);
        if (idx >= 0 && idx < len) per[idx] += valOf(d);
      }
    }
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const lived = rg ? Math.min(daySpan(rg), Math.round((today - rg.start) / 86400_000) + 1) : 0;
    const cum = [];
    let acc = 0;
    for (let i = 0; i < len; i++) {
      acc += per[i];
      cum.push(i >= lived ? null : metric === 'grams' ? Math.round(acc) : acc);
    }
    return cum;
  };
  const len = Math.max(daySpan(range), daySpan(prevRange), 1);
  const cur = cumulate(curDrinks, range, len);
  const prev = cumulate(prevDrinks, prevRange, len);
  const everyN = Math.max(1, Math.ceil(len / 8));
  const labels = Array.from({
    length: len
  }, (_, i) => i % everyN === 0 || i === len - 1 ? `J${i + 1}` : '');
  return {
    labels,
    cur,
    prev
  };
}
function TrendsSection({
  allDrinks,
  drinks,
  prevFullDrinks,
  range,
  prevFullRange,
  period,
  collapsed,
  toggleSection
}) {
  const trends = React.useMemo(() => computeMonthlyTrends(allDrinks), [allDrinks]);
  // Moyenne mobile 7 j / 30 j (ex-« Analyses avancées ») : lit les 30
  // derniers jours de TOUT l'historique → réservée aux périodes ≥ 1 mois.
  const showRolling = inPeriods(period, GLOBAL_CHART_PERIODS);
  const rolling = React.useMemo(() => showRolling ? computeRollingDaily(allDrinks) : [], [showRolling, allDrinks]);
  const rollingHasData = rolling.some(r => r.daily > 0);
  // Le cumul jour par jour n'a de sens que sur une période multi-jours avec
  // une période précédente comparable : sur « Aujourd'hui » la courbe se
  // réduit à 1-2 points ('all' est déjà exclu via prevRange null).
  const cumRelevant = inPeriods(period, ['week', 'month', 'year', 'school']);
  // Période précédente COMPLÈTE : la courbe montre où elle a fini (les
  // badges Δ%, eux, comparent « à date »).
  const cum = React.useMemo(() => cumRelevant && prevFullDrinks && prevFullRange ? buildCumulativeComparison(drinks, prevFullDrinks, range, prevFullRange, 'grams') : null, [cumRelevant, drinks, prevFullDrinks, range, prevFullRange]);
  // Ne pas montrer la comparaison cumulée si les deux périodes sont vides.
  const cumHasData = cum && (cum.cur.some(v => v > 0) || cum.prev.some(v => v > 0));

  // Le chart mensuel lit TOUT l'historique : sur « Semaine » il ferait
  // doublon avec le libellé de période — seul le cumul y est proposé.
  const monthlyRelevant = inPeriods(period, GLOBAL_CHART_PERIODS);
  const enoughTrend = trends.labels.length >= 2;
  const showMonthly = monthlyRelevant && enoughTrend;
  if (!showMonthly && !cumHasData && !rollingHasData) {
    // Rien de pertinent pour cette période : pas de section plutôt qu'un
    // message hors sujet (le cas « pas assez d'historique » ne concerne
    // que les périodes où le chart mensuel est proposé).
    if (!monthlyRelevant) return null;
    return /*#__PURE__*/React.createElement(StatSection, {
      id: "trends",
      title: t('tendances'),
      collapsed: collapsed,
      toggleSection: toggleSection,
      sub: t('parMoisMoyenneMobileCumul')
    }, /*#__PURE__*/React.createElement(Card, null, /*#__PURE__*/React.createElement("div", {
      style: {
        color: T.muted,
        fontSize: 12,
        padding: '8px 0',
        textAlign: 'center',
        fontStyle: 'italic',
        fontFamily: fontSerif
      }
    }, t('pasAssezDHistoriqueAu'))));
  }
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "trends",
    title: t('tendances'),
    collapsed: collapsed,
    toggleSection: toggleSection,
    sub: t('parMoisMoyenneMobileCumul')
  }, showMonthly && /*#__PURE__*/React.createElement(Card, {
    style: cumHasData || rollingHasData ? {
      marginBottom: 10
    } : undefined
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: 8
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      letterSpacing: -0.1
    }
  }, t('parMois')), /*#__PURE__*/React.createElement(ScopeChip, {
    label: t('n6DerniersMois')
  })), /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 170
  }, w => /*#__PURE__*/React.createElement(SvgLineChart, {
    labels: trends.labels,
    series: [{
      data: trends.alcoholG.map(v => Math.round(v))
    }],
    tooltipUnits: [t('gDAlcool2')],
    extraLines: i => [tn('nVerres', trends.drinks[i])],
    ariaLabel: t('alcoolPurParMoisSix'),
    width: w,
    height: 170
  }))), rollingHasData && /*#__PURE__*/React.createElement(Card, {
    style: cumHasData ? {
      marginBottom: 10
    } : undefined
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: 3
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      letterSpacing: -0.1
    }
  }, t('moyenneMobile')), /*#__PURE__*/React.createElement(ScopeChip, {
    label: t('n30DerniersJours')
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10,
      marginBottom: 10,
      fontStyle: 'italic',
      fontFamily: fontSerif
    }
  }, t('alcoolQuotidienLisseSur7')), /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 160
  }, w => /*#__PURE__*/React.createElement(RollingChart, {
    data: rolling,
    width: w
  })), /*#__PURE__*/React.createElement(ChartLegend, {
    items: [{
      label: t('brut'),
      color: withAlpha(T.accent, 0.25)
    }, {
      label: '7j',
      color: T.accent
    }, {
      label: '30j',
      color: T.ink2,
      dashed: true
    }]
  })), cumHasData && /*#__PURE__*/React.createElement(Card, null, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      marginBottom: 3,
      letterSpacing: -0.1
    }
  }, t('cumulVsPeriodePrecedente')), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10,
      marginBottom: 10,
      fontStyle: 'italic',
      fontFamily: fontSerif
    }
  }, t('grammesDAlcoolCumulesJour')), /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 170
  }, w => /*#__PURE__*/React.createElement(SvgLineChart, {
    labels: cum.labels,
    series: [{
      data: cum.cur
    }, {
      data: cum.prev
    }],
    width: w,
    height: 170,
    tooltipUnits: [t('gActuel'), t('gPrecedent')],
    ariaLabel: t('grammesDAlcoolCumulesPeriode')
  })), /*#__PURE__*/React.createElement(ChartLegend, {
    items: [{
      label: t('actuelle'),
      color: T.accent
    }, {
      label: t('precedente'),
      color: T.accent2,
      dashed: true
    }]
  })));
}

// ── Moyennes mobiles (carte de Tendances) ─────────────────────────
// Moyennes mobiles 7 j / 30 j de l'alcool quotidien (helper pur, testable).
// Accumulateur glissant : chaque somme courante gagne le jour courant et perd
// le jour qui sort de sa fenêtre → O(jours) au lieu de O(jours × 30). Renvoie
// les 30 derniers jours `{ date, daily, r7, r30 }`.
function computeRollingDaily(allDrinks) {
  const byDay = {};
  for (const d of allDrinks) {
    if (!d.date) continue;
    byDay[d.date] = (byDay[d.date] || 0) + drinkAlcoholGrams(d);
  }
  const days = Object.keys(byDay).sort();
  if (days.length === 0) return [];
  // 'T00:00' : `new Date('YYYY-MM-DD')` parse en UTC minuit — dans un
  // fuseau négatif la série démarrait la veille.
  const start = new Date(days[0] + 'T00:00:00');
  const end = new Date();
  end.setHours(0, 0, 0, 0);
  const out = [];
  for (let d = new Date(start); d <= end; d = _addDays(d, 1)) {
    const k = _fmtIso(d);
    out.push({
      date: `${d.getDate()}/${d.getMonth() + 1}`,
      daily: byDay[k] || 0
    });
  }
  let sum7 = 0,
    sum30 = 0;
  for (let i = 0; i < out.length; i++) {
    sum7 += out[i].daily;
    sum30 += out[i].daily;
    if (i >= 7) sum7 -= out[i - 7].daily;
    if (i >= 30) sum30 -= out[i - 30].daily;
    out[i].r7 = sum7 / Math.min(i + 1, 7);
    out[i].r30 = sum30 / Math.min(i + 1, 30);
  }
  return out.slice(-30);
}

// Répartition des sessions par tranche de durée (helper pur, testable).
// Bornes ouvertes à droite : 0.99 h → "<1h", 1.0 h → "1-2h", 6.0 h → "6h+".
function computeSessionDurationBuckets(sessions) {
  const buckets = [{
    label: '<1h',
    v: 0
  }, {
    label: '1-2h',
    v: 0
  }, {
    label: '2-3h',
    v: 0
  }, {
    label: '3-4h',
    v: 0
  }, {
    label: '4-5h',
    v: 0
  }, {
    label: '5-6h',
    v: 0
  }, {
    label: '6h+',
    v: 0
  }];
  for (const s of sessions || []) {
    const h = (s.endTs - s.startTs) / 3600_000;
    const idx = h < 1 ? 0 : h < 2 ? 1 : h < 3 ? 2 : h < 4 ? 3 : h < 5 ? 4 : h < 6 ? 5 : 6;
    buckets[idx].v++;
  }
  return buckets;
}
function RollingChart({
  data,
  width = 320
}) {
  const height = 160;
  const pad = {
    t: 12,
    r: 10,
    b: 26,
    l: 32
  };
  const w = width - pad.l - pad.r;
  const h = height - pad.t - pad.b;
  const yT = chartTicks(Math.max(1, ...data.flatMap(r => [r.daily, r.r7, r.r30])), 2);
  const max = yT.max;
  const n = data.length;
  const xs = i => pad.l + i / Math.max(1, n - 1) * w;
  const ys = v => pad.t + h * (1 - v / max);
  const bw = w / n;
  const pathR7 = data.map((r, i) => `${i === 0 ? 'M' : 'L'}${xs(i)},${ys(r.r7)}`).join(' ');
  const pathR30 = data.map((r, i) => `${i === 0 ? 'M' : 'L'}${xs(i)},${ys(r.r30)}`).join(' ');
  const svgRef = React.useRef(null);
  const [hover, setHover] = React.useState(null);
  const scr = useChartScrubber(svgRef, null, p => {
    if (!p) {
      setHover(null);
      return;
    }
    const rel = (p.x - pad.l) / w;
    const i = Math.max(0, Math.min(n - 1, Math.round(rel * (n - 1))));
    setHover(i);
  });

  // Labels X anti-collision (l'ancien triplet fixe premier/milieu/dernier
  // en anchor middle clippait aux bords).
  const xLabels = data.map((r, i) => i === 0 || i === Math.floor(n / 2) || i === n - 1 ? r.date : '');
  const xCenters = data.map((_, i) => xs(i));
  const shownLabels = thinnedAxisLabels(xLabels, xCenters, {
    lo: pad.l,
    hi: width - pad.r
  });
  return /*#__PURE__*/React.createElement("svg", _extends({
    ref: svgRef,
    viewBox: `0 0 ${width} ${height}`,
    width: "100%",
    height: height,
    role: "img",
    "aria-label": t('moyenneMobileDeLAlcool'),
    className: CHART.anim.className,
    style: {
      display: 'block',
      touchAction: CHART.touchAction
    }
  }, scr.handlers), /*#__PURE__*/React.createElement("rect", {
    x: "0",
    y: "0",
    width: width,
    height: height,
    fill: "transparent"
  }), yT.values.map((v, i) => /*#__PURE__*/React.createElement("g", {
    key: i
  }, /*#__PURE__*/React.createElement("line", {
    x1: pad.l,
    x2: pad.l + w,
    y1: pad.t + h * (1 - v / max),
    y2: pad.t + h * (1 - v / max),
    stroke: T.rule,
    strokeDasharray: CHART.grid.dash,
    strokeWidth: CHART.grid.width
  }), /*#__PURE__*/React.createElement("text", {
    x: pad.l - 4,
    y: pad.t + h * (1 - v / max) + 3,
    fontSize: CHART.font.tick,
    fill: T.muted,
    textAnchor: "end",
    fontFamily: fontNum
  }, fmtTick(v), "g"))), data.map((r, i) => {
    const bh = r.daily / max * h;
    return /*#__PURE__*/React.createElement("rect", {
      key: i,
      x: xs(i) - bw * 0.35,
      y: pad.t + h - bh,
      width: bw * 0.7,
      height: bh,
      fill: T.accent,
      opacity: hover === i ? 0.55 : 0.25,
      rx: 1
    });
  }), /*#__PURE__*/React.createElement("path", {
    d: pathR7,
    fill: "none",
    stroke: T.accent,
    strokeWidth: 2,
    strokeLinejoin: "round"
  }), /*#__PURE__*/React.createElement("path", {
    d: pathR30,
    fill: "none",
    stroke: T.ink2,
    strokeWidth: 1.4,
    strokeDasharray: CHART.dash.secondary,
    strokeLinejoin: "round"
  }), shownLabels.map(({
    i,
    x,
    anchor
  }) => /*#__PURE__*/React.createElement("text", {
    key: `xl-${i}`,
    x: x,
    y: height - 8,
    fontSize: CHART.font.tick,
    fill: T.muted,
    textAnchor: anchor,
    fontFamily: fontNum
  }, xLabels[i])), hover != null && (() => {
    const r = data[hover];
    const tx = xs(hover);
    const cy7 = ys(r.r7);
    return /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("line", {
      x1: tx,
      x2: tx,
      y1: pad.t,
      y2: pad.t + h,
      stroke: T.ink2,
      strokeDasharray: CHART.dash.hair,
      strokeWidth: CHART.stroke.hair,
      opacity: 0.7
    }), /*#__PURE__*/React.createElement("circle", {
      cx: tx,
      cy: ys(r.daily),
      r: 3,
      fill: T.accent
    }), /*#__PURE__*/React.createElement("circle", {
      cx: tx,
      cy: cy7,
      r: 3,
      fill: T.accent,
      stroke: T.bg,
      strokeWidth: 1
    }), /*#__PURE__*/React.createElement("circle", {
      cx: tx,
      cy: ys(r.r30),
      r: 3,
      fill: T.ink2,
      stroke: T.bg,
      strokeWidth: 1
    }), /*#__PURE__*/React.createElement(ChartTooltip, {
      x: tx,
      y: cy7,
      width: width,
      height: height,
      lines: [`${r.date}`, t('gBrut', {
        v: Math.round(r.daily)
      }), t('gSurJours', {
        v: fmtDecimal(r.r7),
        d: 7
      }), t('gSurJours', {
        v: fmtDecimal(r.r30),
        d: 30
      })]
    }));
  })());
}

// ── 8. Dépenses ───────────────────────────────────────────────────
// Une entrée « tarifée » porte un prix saisi exploitable.
function isPricedDrink(d) {
  return d != null && d.price != null && Number.isFinite(Number(d.price));
}

// Couverture des prix (helper pur) : `missing` = entrées sans prix saisi
// (exclues des totaux), `free` = entrées tarifées à 0 € (comptées, gratuites).
function priceCoverage(drinks) {
  let missing = 0,
    free = 0;
  for (const d of drinks || []) {
    if (!isPricedDrink(d)) missing++;else if (Number(d.price) === 0) free++;
  }
  return {
    missing,
    free
  };
}

// « 2 boissons sans prix · 1 gratuite » ; '' quand tout est tarifé et payant.
function priceCoverageLabel({
  missing,
  free
}) {
  const parts = [];
  if (missing) parts.push(t('boissonSansPrix2', {
    boissons: tn('nBoissons', missing)
  }));
  if (free) parts.push(tn('nGratuites', free));
  return parts.join(' · ');
}

// Résumé Dépenses (helper pur, testable) : n'agrège QUE les entrées tarifées.
// → { total, avg (null si aucune), count, byCat: [{ name, total, count }] }
// trié par total décroissant. Le composant ne fait plus que du rendu.
function computeSpendingSummary(drinks) {
  let total = 0,
    count = 0;
  const map = {};
  for (const d of drinks || []) {
    if (!isPricedDrink(d)) continue;
    const p = Number(d.price);
    total += p;
    count++;
    const cat = canonicalCat(d.category) || 'Autre';
    if (!map[cat]) map[cat] = {
      name: cat,
      total: 0,
      count: 0
    };
    map[cat].total += p;
    map[cat].count++;
  }
  return {
    total,
    count,
    avg: count ? total / count : null,
    byCat: Object.values(map).sort((a, b) => b.total - a.total)
  };
}

// Regroupe les prix réellement saisis par entrée (drink.price) en buckets
// temporels adaptés à la période : heure (Aujourd'hui), jour (Semaine/Mois),
// mois (Année/Année scolaire) ou année (Tout). Renvoie un tableau prêt pour
// SvgBarChart + un libellé d'unité + un éventuel formatX.
function bucketSpend(priced, period, range) {
  const round2 = x => Math.round(x * 100) / 100;
  const sum = {};
  const add = (k, v) => {
    sum[k] = (sum[k] || 0) + v;
  };
  if (period === 'today') {
    for (const d of priced) {
      const h = parseInt((d.time || '00:00').split(':')[0], 10);
      if (h >= 0 && h < 24) add(String(h), Number(d.price));
    }
    const data = [];
    for (let h = 0; h < 24; h++) data.push({
      label: `${h}h`,
      fullLabel: `${h}h`,
      v: round2(sum[String(h)] || 0)
    });
    return {
      data,
      unitLabel: t('parHeure2'),
      formatX: (d, i) => i % 3 === 0 ? d.label : ''
    };
  }
  const granularity = period === 'year' || period === 'school' ? 'month' : period === 'all' ? 'year' : 'day';
  if (granularity === 'day') {
    for (const d of priced) {
      if (d.date) add(d.date, Number(d.price));
    }
    const start = new Date(range.start);
    start.setHours(0, 0, 0, 0);
    const end = new Date(range.end);
    end.setHours(0, 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const last = end < today ? end : today; // pas de jours futurs vides
    const data = [];
    for (let dt = new Date(start); dt <= last; dt = _addDays(dt, 1)) {
      const k = _fmtIso(dt);
      data.push({
        label: `${dt.getDate()}/${dt.getMonth() + 1}`,
        fullLabel: `${dt.getDate()} ${FR_MONTHS_SHORT[dt.getMonth()]}`,
        v: round2(sum[k] || 0)
      });
    }
    return {
      data,
      unitLabel: t('parJour2'),
      formatX: null
    };
  }
  if (granularity === 'month') {
    for (const d of priced) {
      if (d.date) add(d.date.slice(0, 7), Number(d.price));
    }
    const start = new Date(range.start.getFullYear(), range.start.getMonth(), 1);
    const end = new Date(range.end.getFullYear(), range.end.getMonth(), 1);
    const multiYear = start.getFullYear() !== end.getFullYear();
    const data = [];
    for (let dt = new Date(start); dt <= end; dt.setMonth(dt.getMonth() + 1)) {
      const y = dt.getFullYear(),
        m = dt.getMonth();
      const k = `${y}-${String(m + 1).padStart(2, '0')}`;
      const base = FR_MONTHS_SHORT[m].replace(/^[a-zà]/, c => c.toUpperCase());
      data.push({
        label: multiYear ? `${base} ${String(y).slice(2)}` : base,
        fullLabel: `${base} ${y}`,
        v: round2(sum[k] || 0)
      });
    }
    return {
      data,
      unitLabel: t('parMois2'),
      formatX: (d, i) => i % 2 === 0 ? d.label : ''
    };
  }

  // année (Tout)
  for (const d of priced) {
    if (d.date) add(d.date.slice(0, 4), Number(d.price));
  }
  const years = Object.keys(sum).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  const data = [];
  for (let y = years.length ? years[0] : 0; years.length && y <= years[years.length - 1]; y++) {
    data.push({
      label: `'${String(y).slice(2)}`,
      fullLabel: String(y),
      v: round2(sum[String(y)] || 0)
    });
  }
  return {
    data,
    unitLabel: t('parAnnee'),
    formatX: null
  };
}

// Section Dépenses. N'agrège QUE les entrées portant un prix saisi
// (drink.price != null). Le prix de référence vit en settings ; il n'est
// jamais partagé → la section est masquée en vue ami (StatsTab hidePrice).
function SpendingSection({
  drinks,
  prevDrinks,
  period,
  range,
  collapsed,
  toggleSection
}) {
  const priced = React.useMemo(() => drinks.filter(isPricedDrink), [drinks]);
  const summary = React.useMemo(() => computeSpendingSummary(drinks), [drinks]);
  const {
    total,
    avg,
    byCat
  } = summary;
  const coverage = React.useMemo(() => priceCoverage(drinks), [drinks]);
  const prevSummary = React.useMemo(() => prevDrinks ? computeSpendingSummary(prevDrinks) : null, [prevDrinks]);
  const prevTotal = prevSummary && prevSummary.count ? prevSummary.total : null;
  const prevAvg = prevSummary ? prevSummary.avg : null;
  const pctChange = (cur, p) => p == null || p === 0 ? null : (cur - p) / p * 100;
  const catDonut = React.useMemo(() => byCat.map(c => ({
    name: c.name,
    v: Math.round(c.total * 100) / 100
  })), [byCat]);
  // Une session dure quelques heures : pas de barres par jour/mois (le total,
  // le prix moyen et la répartition par catégorie suffisent).
  const spend = React.useMemo(() => period === 'session' ? {
    data: []
  } : bucketSpend(priced, period, range), [priced, period, range]);
  if (priced.length === 0) {
    return /*#__PURE__*/React.createElement(StatSection, {
      id: "spending",
      title: t('depenses'),
      collapsed: collapsed,
      toggleSection: toggleSection,
      sub: t('coutDeLaConsommationPrix')
    }, /*#__PURE__*/React.createElement(Card, null, /*#__PURE__*/React.createElement("div", {
      style: {
        color: T.muted,
        fontSize: 12,
        padding: '8px 0',
        textAlign: 'center',
        fontStyle: 'italic',
        fontFamily: fontSerif
      }
    }, t('aucunPrixSaisiSurCette'), ' ', period === 'session' ? t('session') : t('periode2'))));
  }
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "spending",
    title: t('depenses'),
    collapsed: collapsed,
    toggleSection: toggleSection,
    sub: t('coutDeLaConsommationPrix')
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(2, 1fr)',
      gap: 8,
      marginBottom: 10
    }
  }, /*#__PURE__*/React.createElement(StatCell, {
    value: fmtPrice(total),
    label: t('totalDepense'),
    delta: pctChange(total, prevTotal),
    period: period,
    index: 0
  }), /*#__PURE__*/React.createElement(StatCell, {
    value: fmtPrice(avg),
    label: t('prixMoyenBoisson'),
    delta: avg != null ? pctChange(avg, prevAvg) : null,
    period: period,
    index: 1
  })), coverage.missing > 0 && /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10.5,
      letterSpacing: 0.1,
      lineHeight: 1.4,
      margin: '-2px 0 10px'
    }
  }, tn('nBoissons', coverage.missing), ' ', t('sansPrix'), ' ', coverage.missing > 1 ? t('neSontPasComptees') : t('nEstPasComptee'), ' ', t('dansLeTotal')), byCat.length > 0 && /*#__PURE__*/React.createElement(Card, {
    style: {
      marginBottom: 10
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      marginBottom: 12,
      letterSpacing: -0.1
    }
  }, t('parCategorie')), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 18
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgDonut, {
    data: catDonut,
    size: 120,
    thickness: 18
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      display: 'flex',
      flexDirection: 'column',
      gap: 7
    }
  }, byCat.map(c => /*#__PURE__*/React.createElement("div", {
    key: c.name,
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      fontSize: 11
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 8,
      height: 8,
      borderRadius: 99,
      background: catColor(c.name, 65)
    }
  }), /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.ink,
      flex: 1,
      letterSpacing: -0.1,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, c.name), /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted,
      fontFamily: fontNum
    }
  }, fmtPrice(c.total))))))), spend.data.length > 0 && /*#__PURE__*/React.createElement(Card, null, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      marginBottom: 10,
      letterSpacing: -0.1
    }
  }, t('depenses'), ' ', spend.unitLabel), /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 160
  }, w => /*#__PURE__*/React.createElement(SvgBarChart, {
    data: spend.data,
    width: w,
    height: 160,
    color: T.accent,
    formatX: spend.formatX,
    formatTooltip: d => [d.fullLabel || d.label, fmtPrice(d.v)]
  }))));
}
Object.assign(window, {
  StatsTab,
  PeriodSwitcher,
  PeriodNav,
  GeneralSection,
  TemporalSection,
  CategorySection,
  TopDrinksSection,
  topDrinksByName,
  BACSection,
  TrendsSection,
  HeatmapSection,
  SessionsSection,
  SpendingSection,
  bucketSpend,
  BACGauge,
  BACRecordRow,
  bacLevel,
  BAC_LEVELS,
  RollingChart,
  MiniStat,
  StatRow,
  Card,
  StatSection,
  DeltaBadge,
  StatCell,
  HeroStatCard,
  getPeriodRange,
  shiftAnchor,
  canShiftForward,
  isCurrentPeriod,
  periodLabel,
  bacSessionsOnly,
  bacCurvePeak,
  BacPeakBadge,
  computeBourreTime,
  computeStreak,
  fmtBourreTime,
  fmtDurationHM,
  aggregateGeneral,
  computeStreakRecord,
  filterDrinksInRange,
  drinkNameKey,
  peakIndex,
  inPeriods,
  sessionGapStats,
  drinkDay,
  currentDrinkDay,
  alcoholDates,
  soberDaysInRange,
  pctBourreAllTime,
  meanSessionBac,
  isPricedDrink,
  computeSpendingSummary,
  computeMonthlyTrends,
  computeRollingDaily,
  computeSessionDurationBuckets,
  bucketDailyAlcohol,
  buildCalendarModel,
  heatmapScaleMax,
  calendarCellTitle,
  buildSessionList,
  buildSessionPeakHistogram,
  buildCumulativeComparison,
  sessionsForRange,
  elapsedDays,
  comparisonRange,
  BAC_RECORD_MIN,
  BacContext,
  useBacInfo,
  BacProvider,
  BACProjectionResponsive,
  BACForecastResponsive,
  ForecastToggle,
  ForecastMiniStats,
  countEventsInRange,
  vomitSessionStats,
  drinkDurationByCategory,
  breathStats,
  STATS_SECTIONS,
  STATS_PERIOD_MATRIX,
  buildPeriodRecap,
  priceCoverage,
  priceCoverageLabel,
  RecapSection,
  ALL_PERIODS,
  GLOBAL_CHART_PERIODS,
  loadCollapsedSections,
  saveCollapsedSections,
  bacChartHeight,
  ScopeChip,
  DEFAULT_SECTION_ORDER,
  SECTION_ORDER_KEY,
  normalizeSectionOrder,
  moveInArray,
  dragTargetIndex,
  useSectionOrder,
  SectionReorderList,
  StatsEmptyState,
  normalizeHiddenSections,
  toggleHiddenSection,
  visibleStatsSections,
  useHiddenSections,
  SECTION_HIDDEN_KEY,
  HiddenSectionsNote
});