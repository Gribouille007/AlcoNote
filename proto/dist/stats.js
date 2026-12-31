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

// Temps passé avec un taux > 0 entre deux instants (ms).
function bourreBetween(sessions, startMs, endMs) {
  let total = 0;
  for (const s of sessions || []) {
    if (s.light) continue; // taux resté à 0 : pas « bourré »
    const a = Math.max(s.startTs, startMs);
    const b = Math.min(s.endTs, endMs);
    if (b > a) total += b - a;
  }
  return total;
}

// Idem sur une période : `range.end` = minuit du dernier jour, qui compte en
// entier ; jamais au-delà de `nowMs` (la fin d'une session en cours n'a pas
// encore été vécue).
function computeBourreTime(sessions, range, nowMs = Date.now()) {
  if (!range) return 0;
  return bourreBetween(sessions, range.start.getTime(), Math.min(_addDays(range.end, 1).getTime(), nowMs));
}

// Jours (date saisie, donc de minuit à minuit) avec au moins une boisson
// alcoolisée. Les boissons à 0 % restent dans les volumes, les prix et les
// sessions.
function alcoholDates(drinks) {
  const dates = new Set();
  for (const d of drinks || []) {
    if (d.date && Number(d.alcoholContent) > 0) dates.add(d.date);
  }
  return dates;
}

// Consecutive-day drinking streak. Tolerant: streak is still valid if
// the user drank yesterday but not yet today (avoids resetting at
// midnight). Returns 0 when the most recent drink is older than
// yesterday.
function computeStreak(drinks, now = Date.now()) {
  if (!drinks || drinks.length === 0) return 0;
  const drinkDays = alcoholDates(drinks);
  if (drinkDays.size === 0) return 0;
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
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

// Heure de début d'une boisson, en ms.
function drinkStartMs(d) {
  return new Date(`${d.date}T${d.time || '00:00'}`).getTime();
}

// Écart relatif en %, null sans base de comparaison.
function pctChange(cur, prev) {
  return prev == null || prev === 0 ? null : (cur - prev) / prev * 100;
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
  if (h === 24) return t('joursCompact', {
    n: days + 1
  });
  const d = t('joursCompact', {
    n: days
  });
  return h === 0 ? d : `${d} ${h}h`;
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
  focusRequest,
  sessionOwnerName = null,
  onDirectAdd = null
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
  const [view, setViewState] = React.useState(() => {
    try {
      return localStorage.getItem(_statsKey('alconote.stats.view', storageScope)) || 'general';
    } catch {
      return 'general';
    }
  });
  const setView = React.useCallback(v => {
    setViewState(v);
    try {
      localStorage.setItem(_statsKey('alconote.stats.view', storageScope), v);
    } catch {}
  }, [storageScope]);
  // Une seule horloge : tick minute et retour au premier plan. Le jour en
  // cours en découle, une page laissée ouverte à minuit change donc de jour.
  const minuteMs = useMinuteTick(true);
  const dayMs = new Date(minuteMs).setHours(0, 0, 0, 0);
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
  // période éventuelle, vue de la section, sortie du mode réorganisation,
  // section dépliée puis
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
    const section = STATS_SECTIONS.find(s => s.id === id);
    if (section) setView(section.tab);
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
  }, [focusRequest, storageScope, setView]);
  const toggleSection = id => {
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);else next.add(id);
      saveCollapsedSections(next, storageScope);
      return next;
    });
  };

  // « Tout » finit aujourd'hui, pas au jour où l'onglet a été ouvert.
  const rangeDay = period === 'all' ? dayMs : anchor;
  const range = React.useMemo(() => getPeriodRange(period, rangeDay), [period, rangeDay]);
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
  const prevRange = React.useMemo(() => comparisonRange(range, prevFullRange, dayMs), [range, prevFullRange, dayMs]);
  const inRange = React.useMemo(() => filterDrinksInRange(drinks, allRange.start, allRange.end), [drinks, allRange]);
  const inPrevRange = React.useMemo(() => prevRange ? filterDrinksInRange(drinks, prevRange.start, prevRange.end) : null, [drinks, prevRange]);
  const inPrevFullRange = React.useMemo(() => prevFullRange ? filterDrinksInRange(drinks, prevFullRange.start, prevFullRange.end) : null, [drinks, prevFullRange]);

  // Hoisted aggregations: every section reads from the same memo so we
  // never recompute the same sum/session in three places. The Widmark
  // params come from settings and feed `computeBACSessions` so a
  // session reflects the user's real elimination rate.
  const {
    weight,
    gender
  } = widmarkParams(settings);
  // Profil Watson + repas (fiche d'un ami : ceux qu'il a publiés).
  const bacOpts = useBacOpts();
  const agg = React.useMemo(() => aggregateGeneral(inRange), [inRange]);
  const prevAgg = React.useMemo(() => inPrevRange ? aggregateGeneral(inPrevRange) : null, [inPrevRange]);
  // Sessions calculées UNE fois sur tout l'historique (le modèle Widmark a
  // besoin de la continuité : une soirée à cheval sur minuit reste UNE
  // session), puis sélectionnées par période via sessionsForRange.
  // Cache commun (cachedBACSessions, clé = tableau de boissons) : l'Historique
  // et la page d'une session lisent les MÊMES objets.
  const allSessions = React.useMemo(() => cachedBACSessions(drinks, weight, gender, bacOpts), [drinks, weight, gender, bacOpts]);
  const sessions = React.useMemo(() => sessionsForRange(allSessions, allRange), [allSessions, allRange]);
  const prevSessions = React.useMemo(() => prevRange ? sessionsForRange(allSessions, prevRange) : null, [allSessions, prevRange]);
  const nowMs = useSessionEndTick(allSessions, minuteMs);
  const streak = React.useMemo(() => computeStreak(drinks, dayMs), [drinks, dayMs]);
  const streakRecord = React.useMemo(() => computeStreakRecord(drinks), [drinks]);
  // Temps BAC>0 clampé aux bornes de la période (computeBourreTime clampe).
  // `nowMs` vient du tick minute des sessions : sans lui le compteur restait
  // figé sur sa valeur du montage pendant toute la soirée.
  const bourreMs = React.useMemo(() => computeBourreTime(allSessions, allRange, nowMs), [allSessions, allRange, nowMs]);
  const prevBourreMs = React.useMemo(() => prevRange ? computeBourreTime(allSessions, prevRange, nowMs) : null, [allSessions, prevRange, nowMs]);

  // Jours sobres : lus par Statistiques générales, Bilan et Calendrier. Les
  // jours à venir ne comptent pas (`clampEnd`), et `prevRange` s'arrête déjà
  // au même nombre de jours écoulés (comparisonRange) : les deux plages
  // couvrent donc la même durée.
  const sober = React.useMemo(() => soberDaysInRange(drinks, allRange, dayMs), [drinks, allRange, dayMs]);
  const prevSober = React.useMemo(() => prevRange ? soberDaysInRange(drinks, prevRange) : null, [drinks, prevRange]);

  // Tap sur une case du Calendrier : ouvre ce jour (ou ce mois) et remonte
  // en haut de l'onglet pour montrer les stats correspondantes.
  const scrollToTop = React.useCallback(() => {
    const root = scrollRef.current;
    if (!root) return;
    try {
      root.scrollTo({
        top: 0,
        behavior: 'smooth'
      });
    } catch {
      root.scrollTop = 0;
    }
  }, []);
  const pickPeriod = React.useCallback((p, date) => {
    setReorderMode(false);
    setPeriod(p);
    setAnchor(new Date(date));
    scrollToTop();
  }, [scrollToTop]);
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
    sober,
    prevSober,
    nowMs,
    dayMs,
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
  // Une vue sans aucune section (ami qui ne partage pas son alcoolémie)
  // n'a pas d'onglet.
  const tabs = STATS_TABS.filter(tb => availableSections.some(s => s.tab === tb.id));
  const activeTab = tabs.some(tb => tb.id === view) ? view : 'general';
  const inTab = s => s.tab === activeTab;
  const hiddenCount = availableSections.filter(inTab).length - visibleSections.filter(inTab).length;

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
        padding: '0 16px 22px'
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
        padding: '0 16px 22px'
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
    }, t('glisseUneSectionParSa')), tabs.map(tb => {
      const list = availableSections.filter(s => s.tab === tb.id);
      return /*#__PURE__*/React.createElement("div", {
        key: tb.id,
        role: "group",
        "aria-label": tb.label,
        style: {
          marginBottom: 18
        }
      }, /*#__PURE__*/React.createElement("div", {
        style: {
          color: T.muted,
          fontSize: 10,
          letterSpacing: 0.3,
          textTransform: 'uppercase',
          fontWeight: 500,
          padding: '0 4px 8px'
        }
      }, tb.label), /*#__PURE__*/React.createElement(SectionReorderList, {
        sections: list,
        onChange: ids => saveSectionOrder(reorderWithin(sectionOrder, ids)),
        hidden: hiddenSections,
        onToggleHidden: id => saveHiddenSections(toggleHiddenSection(hiddenSections, id))
      }));
    })));
  }

  // Période sélectionnée vide : le sélecteur et la navigation restent
  // (pour aller voir ailleurs), seules les sections `keepWhenEmpty` (le BAC
  // en direct) restent rendues, et le message « Pas de données » vient EN
  // BAS de page, sous elles.
  const hasPeriodData = inRange.length > 0;
  const shownSections = visibleSections.filter(inTab).filter(s => (s.periods || ALL_PERIODS).includes(period)).filter(s => hasPeriodData || (s.keepWhenEmpty || []).includes(period));
  sp.hasPeriodData = hasPeriodData;
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      height: '100%'
    }
  }, /*#__PURE__*/React.createElement(StatsTabBar, {
    tabs: tabs,
    active: activeTab,
    onChange: id => {
      setView(id);
      scrollToTop();
    }
  }), /*#__PURE__*/React.createElement(PeriodSwitcher, {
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
      padding: '0 16px 22px',
      position: 'relative'
    }
  }, /*#__PURE__*/React.createElement(PeriodNav, {
    period: period,
    anchor: anchor,
    onShift: d => setAnchor(shiftAnchor(period, anchor, d)),
    onReset: () => setAnchor(new Date())
  }), canReorder && activeTab === 'general' && WRAPPED_PERIODS.includes(period) && /*#__PURE__*/React.createElement(WrappedEntry, {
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
  }), /*#__PURE__*/React.createElement(CustomizeButton, {
    hiddenCount: hiddenCount,
    onOpen: canReorder ? openCustomize : null
  })), wrappedOpen && /*#__PURE__*/React.createElement(WrappedPortal, {
    period: period,
    anchor: anchor,
    onClose: () => setWrappedOpen(false)
  }), openSessionId && /*#__PURE__*/React.createElement(SessionStatsPortal, {
    key: openSessionId,
    sessionId: openSessionId,
    onClose: () => setOpenSessionId(null),
    canEdit: storageScope === '',
    onDirectAdd: onDirectAdd,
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

// Bas de page : ouvre « Personnaliser » et rappelle les sections masquées
// (sinon elles « disparaissent » sans explication). Vue d'un ami : simple
// mention, elle suit mes préférences.
function CustomizeButton({
  hiddenCount,
  onOpen
}) {
  const hidden = hiddenCount > 0 ? tn('sectionMasquee', hiddenCount) : null;
  const style = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    margin: '4px auto 0',
    minHeight: 40,
    padding: '0 12px',
    color: T.ink2,
    fontSize: 12
  };
  if (!onOpen) {
    return hidden && /*#__PURE__*/React.createElement("div", {
      style: style
    }, /*#__PURE__*/React.createElement(SvgIcon, {
      icon: Ic.eyeOff,
      size: 14
    }), " ", hidden);
  }
  return /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onOpen,
    "aria-label": hidden ? t('personnaliserLesSections2', {
      label: hidden
    }) : t('personnaliserLesSectionsOrdreMasquag'),
    style: {
      ...ghostButton,
      ...style
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: hidden ? Ic.eyeOff : Ic.grip,
    size: 14
  }), " ", t('personnaliser'), hidden ? ` · ${hidden}` : '');
}

// Les quatre vues de l'onglet, toujours en haut.
function StatsTabBar({
  tabs,
  active,
  onChange,
  label = t('vueStats')
}) {
  return /*#__PURE__*/React.createElement("div", {
    role: "tablist",
    "aria-label": label,
    style: {
      display: 'flex',
      padding: '0 16px',
      flexShrink: 0,
      borderBottom: `1px solid ${T.rule}`
    }
  }, tabs.map(tb => {
    const on = tb.id === active;
    return /*#__PURE__*/React.createElement("button", {
      key: tb.id,
      type: "button",
      role: "tab",
      "aria-selected": on,
      onClick: () => onChange(tb.id),
      style: {
        ...ghostButton,
        flex: '1 1 auto',
        height: 44,
        textAlign: 'center',
        whiteSpace: 'nowrap',
        fontSize: 13,
        letterSpacing: -0.1,
        color: on ? T.ink : T.muted,
        fontWeight: on ? 600 : 400,
        boxShadow: on ? `inset 0 -2px 0 ${T.accent}` : 'none'
      }
    }, tb.label);
  }));
}
function PeriodSwitcher({
  period,
  onChange
}) {
  return /*#__PURE__*/React.createElement("div", {
    role: "tablist",
    "aria-label": t('periode'),
    style: {
      display: 'flex',
      gap: 2,
      padding: '8px 14px 4px',
      flexShrink: 0
    }
  }, PERIODS.map(p => {
    const on = period === p.id;
    return /*#__PURE__*/React.createElement("button", {
      key: p.id,
      type: "button",
      role: "tab",
      "aria-selected": on,
      onClick: () => onChange(p.id),
      style: {
        flex: '1 1 auto',
        minHeight: 40,
        padding: '0 4px',
        borderRadius: 12,
        cursor: 'pointer',
        background: on ? T.accent : 'transparent',
        color: on ? T.accentInk : T.ink2,
        fontSize: 12,
        fontWeight: on ? 600 : 400,
        letterSpacing: -0.1,
        whiteSpace: 'nowrap',
        textAlign: 'center',
        border: 'none',
        fontFamily: 'inherit'
      }
    }, p.label);
  }));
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
      ...ghostButton,
      width: 40,
      height: 40,
      display: 'grid',
      placeItems: 'center',
      color: T.ink2,
      cursor: enabled ? 'pointer' : 'not-allowed',
      opacity: enabled ? 1 : 0.4,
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
      padding: '0 0 8px',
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
      minHeight: 28,
      color: T.accent,
      fontSize: 12,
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
  const reduced = useReducedMotion();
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
      minHeight: 46,
      padding: '6px 14px',
      background: 'transparent',
      borderTop: 'none',
      borderLeft: 'none',
      borderRight: 'none',
      borderBottom: 'none',
      fontFamily: 'inherit',
      color: 'inherit'
    }
  }, /*#__PURE__*/React.createElement("div", {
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
  }, sub)), action, /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted,
      transition: reduced ? undefined : `transform ${MOTION.base}ms ${MOTION.ease}`,
      transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
      display: 'flex',
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.chev,
    size: 12
  }))), /*#__PURE__*/React.createElement(Collapse, {
    open: isOpen
  }, /*#__PURE__*/React.createElement("div", {
    id: `alco-section-${id}`,
    style: {
      padding: '4px 14px 14px'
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
// `tab` : la vue (STATS_TABS) où la section se range.
//
// Pertinence par période (cf. docs/stats.md § « Pertinence par période ») :
// - `periods`  : périodes où la section se rend (absent = toutes).
// - `keepWhenEmpty` : périodes où la section reste rendue MÊME quand la
//   période sélectionnée est vide : seules les cartes en direct (Alcoolémie,
//   Projection), suivies du message « Pas de données ».
const ALL_PERIODS = ['today', 'week', 'month', 'year', 'school', 'all'];
const STATS_TABS = [{
  id: 'general',
  get label() {
    return t('ongletGeneral');
  }
}, {
  id: 'bac',
  get label() {
    return t('alcoolemie');
  }
}, {
  id: 'drinks',
  get label() {
    return t('boissons');
  }
}, {
  id: 'trends',
  get label() {
    return t('tendances');
  }
}];
const STATS_SECTIONS = [{
  id: 'general',
  tab: 'general',
  get title() {
    return t('statistiquesGenerales');
  },
  Comp: GeneralSection
},
// Bilan : compare à la période précédente, donc sans objet sur « Tout ».
{
  id: 'recap',
  tab: 'general',
  get title() {
    return t('bilan');
  },
  Comp: RecapSection,
  periods: ['today', 'week', 'month', 'year', 'school']
}, {
  id: 'heatmap',
  tab: 'general',
  get title() {
    return t('calendrier');
  },
  Comp: HeatmapSection
}, {
  id: 'bac',
  tab: 'bac',
  get title() {
    return t('alcoolemie');
  },
  Comp: BACSection,
  hide: f => f.hideBac,
  keepWhenEmpty: ALL_PERIODS
}, {
  id: 'projection',
  tab: 'bac',
  get title() {
    return t('projectionDAlcoolemie');
  },
  Comp: ProjectionSection,
  hide: f => f.hideBac,
  keepWhenEmpty: ALL_PERIODS
}, {
  id: 'sessions',
  tab: 'bac',
  get title() {
    return t('sessions');
  },
  Comp: SessionsSection,
  hide: f => f.hideBac
}, {
  id: 'distribution',
  tab: 'bac',
  get title() {
    return t('distribution');
  },
  Comp: DistributionSection,
  hide: f => f.hideBac
}, {
  id: 'category',
  tab: 'drinks',
  get title() {
    return t('analyseParCategorie');
  },
  Comp: CategorySection
}, {
  id: 'top',
  tab: 'drinks',
  get title() {
    return t('top10DesBoissons');
  },
  Comp: TopDrinksSection
}, {
  id: 'spending',
  tab: 'drinks',
  get title() {
    return t('depenses');
  },
  Comp: SpendingSection,
  hide: f => f.hidePrice
},
// Mois, moyenne mobile et cumul : sans objet sur « Jour ».
{
  id: 'trends',
  tab: 'trends',
  get title() {
    return t('tendances');
  },
  Comp: TrendsSection,
  periods: ['week', 'month', 'year', 'school', 'all']
}, {
  id: 'temporal',
  tab: 'trends',
  get title() {
    return t('analyseTemporelle');
  },
  Comp: TemporalSection
},
// Compagnons : locaux, jamais publiés → sans objet dans la vue d'un ami.
{
  id: 'companions',
  tab: 'trends',
  get title() {
    return t('compagnons');
  },
  Comp: CompanionsSection,
  hide: f => f.hideCompanions
},
// La carte ferme la page : c'est la seule figure qui capte des gestes.
{
  id: 'map',
  tab: 'trends',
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
// inconnus (section supprimée d'une version) sont ignorés, une nouvelle
// section se place juste après sa voisine de l'ordre par défaut.
function normalizeSectionOrder(saved, defaults = DEFAULT_SECTION_ORDER) {
  const out = Array.isArray(saved) ? saved.filter(id => defaults.includes(id)) : [];
  defaults.forEach((id, i) => {
    if (!out.includes(id)) out.splice(i ? out.indexOf(defaults[i - 1]) + 1 : 0, 0, id);
  });
  return out;
}

// Ordre complet après un déplacement DANS une vue : `ids` (les sections de
// cette vue, réordonnées) reprennent les places qu'elles occupaient déjà.
function reorderWithin(order, ids) {
  const next = ids.slice();
  return order.map(id => ids.includes(id) ? next.shift() : id);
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
  const loadedRef = React.useRef(false);
  React.useEffect(() => {
    let alive = true;
    const load = async () => {
      const db = await waitForDb();
      if (!db || !alive) return;
      let raw,
        saved = null;
      try {
        raw = await db.getSetting(key);
      } catch {
        return;
      } // garder la liste affichée
      try {
        saved = JSON.parse(raw || 'null');
      } catch {}
      loadedRef.current = true;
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
    // Jamais lue : `next` part des défauts et écraserait les choix enregistrés.
    if (!loadedRef.current) {
      Toast.show(t('lectureImpossible'));
      dataBus.bump('settings');
      return;
    }
    setValue(next); // optimiste — le bump 'settings' resynchronise les autres instances
    // Ratée : le bump fait relire la liste enregistrée.
    saveSetting(key, JSON.stringify(next)).catch(e => {
      toastError(e);
      dataBus.bump('settings');
    });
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
  const reduced = useReducedMotion();
  // La ref suit le doigt (écrit le transform de la ligne) ; l'état ne change
  // qu'au début, à chaque place franchie et à la fin.
  const [drag, setDrag] = React.useState(null); // { id, from, to }
  const dragRef = React.useRef(null); // { id, from, to, dy, pointerId, startY, row }
  const heldTransform = d => `translateY(${d.from * REORDER_STEP + d.dy}px) scale(1.02)`;
  const endDrag = () => {
    dragRef.current = null;
    setDrag(null);
  };
  const displayIds = drag ? moveInArray(ids, drag.from, drag.to) : ids;
  const commit = () => {
    const d = dragRef.current;
    if (!d) return;
    endDrag();
    if (d.to !== d.from) onChange(moveInArray(ids, d.from, d.to));
  };
  return /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'relative',
      height: sections.length * REORDER_STEP - REORDER_GAP
    }
  }, sections.map((s, i) => {
    const isDragged = drag != null && drag.id === s.id;
    const isHidden = hidden.includes(s.id);
    return /*#__PURE__*/React.createElement("div", {
      key: s.id,
      style: {
        position: 'absolute',
        left: 0,
        right: 0,
        height: REORDER_ROW,
        transform: isDragged && dragRef.current ? heldTransform(dragRef.current) : `translateY(${displayIds.indexOf(s.id) * REORDER_STEP}px) scale(1)`,
        transition: isDragged || reduced ? 'none' : `transform ${MOTION.fast}ms ${MOTION.ease}`,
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
        dragRef.current = {
          id: s.id,
          from: i,
          to: i,
          dy: 0,
          pointerId: e.pointerId,
          startY: e.clientY,
          row: e.currentTarget.parentElement
        };
        setDrag({
          id: s.id,
          from: i,
          to: i
        });
      },
      onPointerMove: e => {
        const d = dragRef.current;
        if (!d || d.id !== s.id || e.pointerId !== d.pointerId) return;
        if (e.cancelable) e.preventDefault();
        d.dy = e.clientY - d.startY;
        d.row.style.transform = heldTransform(d);
        const to = dragTargetIndex(d.from, d.dy, REORDER_STEP, ids.length);
        if (to !== d.to) {
          d.to = to;
          setDrag({
            id: d.id,
            from: d.from,
            to
          });
        }
      },
      onPointerUp: commit,
      onPointerCancel: endDrag,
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
  label,
  icon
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
      whiteSpace: 'nowrap',
      display: 'inline-flex',
      alignItems: 'center',
      gap: 4
    }
  }, icon && /*#__PURE__*/React.createElement(SvgIcon, {
    icon: icon,
    size: 11,
    color: T.accent
  }), label);
}

// « Voir tout (n) » / « Réduire », ou l'intitulé d'un détail à déplier.
function MoreButton({
  open,
  onToggle,
  label
}) {
  return /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onToggle(!open),
    "aria-expanded": open,
    style: {
      ...ghostButton,
      width: '100%',
      minHeight: 44,
      marginTop: 6,
      marginBottom: -8,
      color: T.accent,
      fontSize: 12,
      fontWeight: 500,
      textAlign: 'center'
    }
  }, open ? t('reduire') : label);
}

// Barre de proportion (0 → 1) d'un classement ou d'une comparaison.
function Meter({
  frac,
  color
}) {
  return /*#__PURE__*/React.createElement("div", {
    "aria-hidden": "true",
    style: {
      height: 6,
      borderRadius: 99,
      background: T.surface3,
      overflow: 'hidden'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: `${Math.max(0, Math.min(1, frac)) * 100}%`,
      height: '100%',
      borderRadius: 99,
      background: color || T.accent
    }
  }));
}
function SectionEmpty({
  children
}) {
  return /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 12,
      padding: '8px 0',
      textAlign: 'center',
      fontStyle: 'italic',
      fontFamily: fontSerif
    }
  }, children);
}

// Note sous une figure.
function SectionNote({
  children
}) {
  return /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10.5,
      letterSpacing: 0.1,
      lineHeight: 1.4,
      marginTop: 8
    }
  }, children);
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
  const weekLetters = [1, 2, 3, 4, 5, 6, 0].map(i => FR_DAYS_SHORT[i][0].toUpperCase());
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
const SESSION_LIST_PREVIEW = 4;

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
  sober,
  dayMs,
  collapsed,
  toggleSection,
  onPickPeriod
}) {
  // « Jour » affiche le mois entier de l'ancre : il lui faut tout
  // l'historique — les drinks de la période ne couvrent qu'UN jour.
  const source = period === 'today' ? allDrinks || drinks : drinks;
  const model = React.useMemo(() => buildCalendarModel(source, period, range, anchor, new Date(dayMs)), [source, period, range, anchor, dayMs]);
  const [active, setActive] = React.useState(null);
  // Nouvelle période / ancre → la sélection ne pointe plus rien de visible.
  React.useEffect(() => {
    setActive(null);
  }, [model]);
  const pick = React.useCallback(cell => {
    if (cell && cell.pick && onPickPeriod) onPickPeriod(cell.pick.period, cell.pick.anchor);
  }, [onPickPeriod]);
  const hasData = model.cells.some(c => c.count > 0);
  // Hauteur réservée avant la 1re mesure = hauteur réelle à la largeur
  // de repli (la grille dérive sa hauteur de la largeur) : pas de vide sous
  // une grille courte (« Tout » avec peu d'années).
  const reserveH = Math.floor(calendarGeometry(model, 280).height);
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "heatmap",
    title: t('calendrier'),
    collapsed: collapsed,
    toggleSection: toggleSection,
    action: model.scopeLabel && /*#__PURE__*/React.createElement(ScopeChip, {
      label: model.scopeLabel
    })
  }, period !== 'today' && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: 10
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.ink2,
      fontSize: 12
    }
  }, t('joursSobres')), /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: 22,
      color: T.ink,
      lineHeight: 1
    }
  }, sober)), hasData ? /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(ChartAutoWidth, {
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
  }, model.layout === 'years' || model.layout === 'months' ? t('touchezUnMoisPourLe') : t('touchezUnJourPourLe')), /*#__PURE__*/React.createElement(HeatmapLegend, null))) : /*#__PURE__*/React.createElement(SectionEmpty, null, t('aucuneDonneePourCettePeriode')));
}

// ── Sessions ──────────────────────────────────────────────────────
// Nombre et taux moyen, puis la liste : les plus récentes, ou les records de
// la période (3 pics les plus hauts ≥ BAC_RECORD_MIN). Un tap ouvre la page
// de la session (`onOpenSession`, monté par StatsTab).
function SessionsSection({
  sessions,
  prevSessions,
  period,
  range,
  collapsed,
  toggleSection,
  onOpenSession
}) {
  const [mode, setMode] = React.useState('recent');
  const [showAll, setShowAll] = React.useState(false);
  const total = (sessions || []).length;
  const list = React.useMemo(() => mode === 'recent' ? buildSessionList(sessions, showAll ? Infinity : SESSION_LIST_PREVIEW).map(it => it.session) : topSessionsByPeak(sessions), [sessions, mode, showAll]);
  // Taux moyen PAR SESSION : moyenne intra-session, puis moyenne sur la période.
  const mean = React.useMemo(() => meanSessionBac(sessions), [sessions]);
  const prevMean = React.useMemo(() => meanSessionBac(prevSessions), [prevSessions]);
  const names = useSessionNames();
  const nowMs = useSessionEndTick(sessions);
  const {
    events
  } = useEvents();
  const vomit = React.useMemo(() => vomitSessionStats(events, sessions), [events, sessions]);
  const breath = React.useMemo(() => breathStats(events, sessions, period === 'all' ? null : range), [events, sessions, period, range]);
  const detail = (title, rows) => /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 14
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      marginBottom: 8,
      letterSpacing: -0.1
    }
  }, title), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(2, 1fr)',
      gap: '6px 14px'
    }
  }, rows));
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "sessions",
    title: t('sessions'),
    collapsed: collapsed,
    toggleSection: toggleSection
  }, total === 0 ? /*#__PURE__*/React.createElement(SectionEmpty, null, t('aucuneSessionSurCettePeriode')) : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(2, 1fr)',
      gap: 8,
      marginBottom: 10
    }
  }, /*#__PURE__*/React.createElement(StatCell, {
    value: total,
    label: t('sessions'),
    index: 0,
    period: period,
    delta: pctChange(total, prevSessions ? prevSessions.length : null)
  }), /*#__PURE__*/React.createElement(StatCell, {
    value: mean == null ? '—' : Math.round(mean),
    unit: "mg/L",
    label: t('tauxMoyenParSession'),
    index: 1,
    period: period,
    delta: mean == null ? null : pctChange(mean, prevMean)
  })), /*#__PURE__*/React.createElement(Segmented, {
    ariaLabel: t('sessions'),
    value: mode,
    onChange: setMode,
    options: [{
      id: 'recent',
      label: t('recentes')
    }, {
      id: 'records',
      label: t('records')
    }]
  }), list.length === 0 && /*#__PURE__*/React.createElement(SectionEmpty, null, t('aucunRecord', {
    min: BAC_RECORD_MIN
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      margin: '4px -12px 0'
    }
  }, list.map((s, i) => /*#__PURE__*/React.createElement(SessionListRow, {
    key: s.id,
    session: s,
    name: resolveSessionName(s, names),
    ongoing: isSessionOngoing(s, nowMs),
    onOpen: onOpenSession,
    last: i === list.length - 1
  }))), mode === 'recent' && total > SESSION_LIST_PREVIEW && /*#__PURE__*/React.createElement(MoreButton, {
    open: showAll,
    onToggle: setShowAll,
    label: t('voirTout', {
      total: total
    })
  }), vomit && detail(t('vomis'), /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(StatRow, {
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
  }))), breath && detail(t('ethylotest'), /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(StatRow, {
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

// Records d'une période : ses `n` sessions au pic le plus haut, à partir de
// BAC_RECORD_MIN (une bière seule n'est pas un record).
function topSessionsByPeak(sessions, n = 3) {
  return (sessions || []).filter(s => s.peakBac >= BAC_RECORD_MIN).sort((a, b) => b.peakBac - a.peakBac).slice(0, n);
}

// Pics ou durées des sessions de la période. Ne vaut que sur plusieurs
// sessions : une seule barre à 1 n'apprend rien que la liste ne dise déjà.
function DistributionSection({
  sessions,
  collapsed,
  toggleSection
}) {
  const [mode, setMode] = React.useState('peaks');
  const peaks = mode === 'peaks';
  const buckets = React.useMemo(() => peaks ? buildSessionPeakHistogram(sessions) : computeSessionDurationBuckets(sessions), [sessions, peaks]);
  if ((sessions || []).length < 2) return null;
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "distribution",
    title: peaks ? t('distributionDesPics') : t('distributionDesDurees'),
    collapsed: collapsed,
    toggleSection: toggleSection
  }, /*#__PURE__*/React.createElement(Segmented, {
    ariaLabel: t('distribution'),
    value: mode,
    onChange: setMode,
    style: {
      marginBottom: 10
    },
    options: [{
      id: 'peaks',
      label: t('pics')
    }, {
      id: 'durations',
      label: t('durees')
    }]
  }), /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 140
  }, w => /*#__PURE__*/React.createElement(SvgHistogram, {
    buckets: buckets,
    width: w,
    height: 140,
    color: T.accent,
    ariaLabel: peaks ? t('distributionDesPicsDAlcoolemie') : t('distributionDesDureesDeSession')
  })), /*#__PURE__*/React.createElement(SectionNote, null, peaks ? t('picDAlcoolemieParSession') : t('dureeParSessionDeLa')));
}

// ── Bilan de la période (helper pur) ─────────────────────────────
// Trois lignes, rien d'autre : alcool pur, dépenses, jours sobres, chacune
// face à la plage de comparaison des badges Δ% (même durée, « à date » pour
// une période en cours). Aucune interprétation ni cause.
//   cur / prev : { grams, spend: computeSpendingSummary(), sober }
//   showSpend  : false quand les prix ne sont pas visibles (vue ami)
// → [{ id, cur, prev, delta }] ; dépenses null = aucun prix saisi, et pas de
// ligne du tout s'il n'y en a dans aucune des deux périodes.
function buildPeriodRecap({
  cur,
  prev,
  showSpend = true
}) {
  if (!cur || !prev) return [];
  const spent = x => x.spend.count ? x.spend.total : null;
  const rows = [{
    id: 'grams',
    cur: cur.grams,
    prev: prev.grams
  }];
  if (showSpend && (cur.spend.count || prev.spend.count)) rows.push({
    id: 'spend',
    cur: spent(cur),
    prev: spent(prev)
  });
  rows.push({
    id: 'sober',
    cur: cur.sober,
    prev: prev.sober
  });
  return rows.map(x => ({
    ...x,
    delta: x.cur == null ? null : pctChange(x.cur, x.prev)
  }));
}
const RECAP_FORMAT = {
  grams: {
    get label() {
      return t('alcoolPur');
    },
    fmt: v => `${Math.round(v)} g`
  },
  spend: {
    get label() {
      return t('depenses');
    },
    fmt: v => fmtPrice(v)
  },
  sober: {
    get label() {
      return t('joursSobres');
    },
    fmt: String
  }
};

// Deux barres par ligne, « ceci » contre « cela » (période actuelle et
// précédente, session et session moyenne), et leur légende.
//   rows : [{ id, label, cur, prev, fmt, delta?, note? }] · names : [ceci, cela]
function PairedMeters({
  rows,
  names,
  color = T.accent
}) {
  return /*#__PURE__*/React.createElement(React.Fragment, null, rows.map((x, i) => {
    const max = Math.max(x.cur || 0, x.prev || 0) || 1;
    const line = (v, name, fill, ink) => /*#__PURE__*/React.createElement("div", {
      style: {
        display: 'grid',
        gridTemplateColumns: '1fr 72px',
        alignItems: 'center',
        gap: 10
      },
      role: "group",
      "aria-label": `${name} : ${v == null ? '—' : x.fmt(v)}`
    }, /*#__PURE__*/React.createElement(Meter, {
      frac: (v || 0) / max,
      color: fill
    }), /*#__PURE__*/React.createElement("span", {
      style: {
        fontFamily: fontNum,
        fontSize: 11,
        color: ink,
        textAlign: 'right'
      }
    }, v == null ? '—' : x.fmt(v)));
    return /*#__PURE__*/React.createElement("div", {
      key: x.id,
      style: {
        display: 'grid',
        gap: 6,
        padding: i ? '12px 0 0' : 0,
        marginTop: i ? 12 : 0,
        borderTop: i ? `1px solid ${T.rule}` : 'none'
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        minHeight: 16
      }
    }, /*#__PURE__*/React.createElement("span", {
      style: {
        color: T.ink,
        fontSize: 12.5
      }
    }, x.label), /*#__PURE__*/React.createElement(DeltaBadge, {
      delta: x.delta
    })), line(x.cur, names[0], color, T.ink), line(x.prev, names[1], T.muted, T.muted), x.note && /*#__PURE__*/React.createElement(SectionNote, null, x.note));
  }), /*#__PURE__*/React.createElement(ChartLegend, {
    items: [{
      label: names[0],
      color,
      dot: true
    }, {
      label: names[1],
      color: T.muted,
      dot: true
    }]
  }));
}
function RecapSection({
  drinks,
  prevDrinks,
  agg,
  prevAgg,
  sober,
  prevSober,
  hidePrice,
  collapsed,
  toggleSection
}) {
  const rows = React.useMemo(() => !prevDrinks || !prevAgg ? [] : buildPeriodRecap({
    cur: {
      grams: agg.grams,
      spend: computeSpendingSummary(drinks),
      sober
    },
    prev: {
      grams: prevAgg.grams,
      spend: computeSpendingSummary(prevDrinks),
      sober: prevSober
    },
    showSpend: !hidePrice
  }), [drinks, prevDrinks, agg, prevAgg, sober, prevSober, hidePrice]);
  const missing = priceCoverage(drinks).missing;
  if (rows.length === 0) return null;
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "recap",
    title: t('bilan'),
    collapsed: collapsed,
    toggleSection: toggleSection
  }, /*#__PURE__*/React.createElement(PairedMeters, {
    names: [t('actuelle'), t('precedente')],
    rows: rows.map(x => ({
      ...x,
      ...RECAP_FORMAT[x.id],
      note: x.id === 'spend' && missing > 0 ? missingPriceNote(missing) : null
    }))
  }));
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
// mesures tombées dans une session. null sans mesure. `range` : garde les
// mesures de ces jours, plus celles de `sessions` prises après minuit.
function breathStats(events, sessions, range = null) {
  const a = range && range.start.getTime(),
    b = range && _addDays(range.end, 1).getTime();
  const sessionAt = ts => (sessions || []).find(x => ts >= x.startTs && ts <= x.endTs);
  const pts = (events || []).filter(e => e.type === 'breath').map(e => ({
    ts: eventTs(e),
    bac: breathToBlood(e.value, e.unit)
  })).filter(p => Number.isFinite(p.ts) && Number.isFinite(p.bac)).filter(p => !range || p.ts >= a && p.ts < b || sessionAt(p.ts));
  if (!pts.length) return null;
  let gap = 0,
    n = 0;
  for (const p of pts) {
    const s = sessionAt(p.ts);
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

// Mesures de Statistiques générales. `of` = valeur d'UNE boisson (barres
// empilées par catégorie) ; sans `of`, la mesure se lit sur les sessions.
const GENERAL_MEASURES = [{
  id: 'count',
  get label() {
    return t('boissons');
  },
  of: () => 1,
  fmt: v => String(v)
}, {
  id: 'grams',
  get label() {
    return t('alcoolPur');
  },
  of: d => drinkAlcoholGrams(d),
  fmt: v => `${Math.round(v)} g`
}, {
  id: 'volume',
  get label() {
    return t('volume');
  },
  of: d => toCl(d.quantity, d.unit) / 100,
  fmt: v => `${fmtDecimal(v, 1, 1)} L`
}, {
  id: 'sessions',
  get label() {
    return t('sessions');
  },
  bac: true,
  fmt: v => String(v)
}, {
  id: 'bourre',
  get label() {
    return t('tempsBourre');
  },
  bac: true,
  fmt: v => fmtBourreTime(v * 3600_000)
}, {
  id: 'kcal',
  get label() {
    return t('kcalEthanol');
  },
  of: d => drinkAlcoholGrams(d) * ETHANOL_KCAL_PER_G,
  fmt: v => String(Math.round(v))
}];

// Barres d'une mesure sur la période → { data, cats, unitLabel, formatX }.
function measureBuckets(measure, {
  period,
  range,
  drinks,
  sessions,
  allSessions,
  nowMs = Date.now()
}) {
  if (measure.of) return bucketDrinks(drinks, period, range, measure.of);
  const {
    buckets,
    ...axis
  } = periodBuckets(period, range);
  const first = buckets[0].start;
  const valueOf = measure.id === 'bourre' ? b => bourreBetween(allSessions, b.start, Math.min(b.end, nowMs)) / 3600_000
  // Une session commencée la veille compte dans la première barre.
  : b => sessions.filter(s => Math.max(s.startTs, first) >= b.start && Math.max(s.startTs, first) < b.end).length;
  return {
    ...axis,
    cats: [],
    data: buckets.map(b => ({
      ...b,
      v: valueOf(b)
    }))
  };
}
function GeneralSection({
  drinks,
  period,
  range,
  anchor,
  prevRange,
  collapsed,
  toggleSection,
  agg,
  prevAgg,
  sessions,
  prevSessions,
  allSessions,
  sober,
  prevSober,
  streak,
  streakRecord,
  bourreMs,
  prevBourreMs,
  nowMs,
  bacAvailable = true
}) {
  const [measureId, setMeasureId] = React.useState('grams');
  const [showAll, setShowAll] = React.useState(false);
  const {
    events
  } = useEvents();
  // Jours ÉCOULÉS : « Boissons/jour » d'un mois entamé ne se divise pas par 30.
  // `prevRange` est déjà la plage de comparaison « à date » (comparisonRange).
  const days = elapsedDays(range, nowMs);
  const prevDays = prevRange ? elapsedDays(prevRange, nowMs) : 0;
  const current = isCurrentPeriod(period, anchor);

  // Sessions et temps bourré dérivent du modèle BAC (poids/sexe) : masqués
  // pour un ami qui ne partage pas le sien (poids par défaut = chiffres faux).
  const measures = GENERAL_MEASURES.filter(m => bacAvailable || !m.bac);
  const measure = measures.find(m => m.id === measureId);
  const cur = {
    count: agg.count,
    grams: agg.grams,
    volume: agg.volumeCl / 100,
    kcal: agg.grams * ETHANOL_KCAL_PER_G,
    sessions: sessions.length,
    bourre: bourreMs / 3600_000
  };
  const prev = prevAgg && {
    count: prevAgg.count,
    grams: prevAgg.grams,
    volume: prevAgg.volumeCl / 100,
    kcal: prevAgg.grams * ETHANOL_KCAL_PER_G,
    sessions: prevSessions ? prevSessions.length : null,
    bourre: prevBourreMs == null ? null : prevBourreMs / 3600_000
  };
  const more = React.useMemo(() => {
    const out = [{
      v: agg.uniqueCount,
      l: t('boissonsDiff'),
      delta: pctChange(agg.uniqueCount, prevAgg && prevAgg.uniqueCount)
    }];
    if (period !== 'today') {
      out.push({
        v: sober,
        l: t('joursSobres'),
        delta: pctChange(sober, prevSober)
      });
      out.push({
        v: fmtDecimal(agg.count / days, 1, 1),
        l: t('boissonsJour'),
        delta: pctChange(agg.count / days, prevAgg && prevAgg.count / prevDays)
      });
    }
    if (period !== 'today' && period !== 'week') {
      const perWeek = (a, n) => a.count / Math.max(1, n / 7);
      out.push({
        v: fmtDecimal(perWeek(agg, days), 1, 1),
        l: t('boissonsSem'),
        delta: pctChange(perWeek(agg, days), prevAgg && perWeek(prevAgg, prevDays))
      });
    }
    // « Tout » : part du temps passé bourré depuis la première boisson.
    if (period === 'all' && bacAvailable) {
      const firstTs = Math.min(...drinks.map(drinkStartMs).filter(Number.isFinite));
      out.push({
        v: `${fmtDecimal(pctBourreAllTime(sessions, Number.isFinite(firstTs) ? firstTs : null, nowMs), 1, 1)}%`,
        l: t('bourre'),
        icon: Ic.hourglass
      });
    }
    // Vomis : seulement s'il y en a eu (sur la période ou la précédente).
    const vomits = countEventsInRange(events, 'vomit', range);
    const prevVomits = prevRange ? countEventsInRange(events, 'vomit', prevRange) : null;
    if (vomits > 0 || prevVomits > 0) out.push({
      v: vomits,
      l: t('vomis'),
      delta: pctChange(vomits, prevVomits),
      icon: Ic.vomit
    });
    return out;
  }, [agg, prevAgg, sober, prevSober, days, prevDays, period, drinks, sessions, bacAvailable, events, range, prevRange, nowMs]);
  const chart = React.useMemo(() => measureBuckets(measure, {
    period,
    range,
    drinks,
    sessions,
    allSessions,
    nowMs
  }), [measure, period, range, drinks, sessions, allSessions, nowMs]);
  const formatTooltip = React.useCallback(d => [d.fullLabel, measure.fmt(d.v), ...(d.parts && d.parts.length > 1 ? d.parts.map(p => `${p.name} ${measure.fmt(p.v)}`) : [])], [measure]);
  const legend = chart.cats.map(name => ({
    label: name,
    color: catColor(name, 65),
    dot: true
  }));
  const chip = streak > 0 && current && period !== 'all' ? t('streakJours', {
    n: streak
  }) : period === 'all' && streakRecord > 0 ? t('recordJours', {
    n: streakRecord
  }) : null;
  const partial = current && period !== 'today';
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "general",
    title: t('statistiquesGenerales'),
    collapsed: collapsed,
    toggleSection: toggleSection,
    action: chip && /*#__PURE__*/React.createElement(ScopeChip, {
      icon: Ic.flame,
      label: chip
    })
  }, /*#__PURE__*/React.createElement("div", {
    role: "group",
    "aria-label": t('statistiquesGenerales'),
    style: {
      display: 'grid',
      gridTemplateColumns: `repeat(${measures.length === 4 ? 2 : 3}, 1fr)`,
      gap: 8
    }
  }, measures.map((m, i) => /*#__PURE__*/React.createElement(StatCell, {
    key: m.id,
    value: m.fmt(cur[m.id]),
    label: m.label,
    index: i,
    period: period,
    delta: pctChange(cur[m.id], prev && prev[m.id]),
    selected: m.id === measureId,
    onSelect: () => setMeasureId(m.id)
  }))), prev && measures.some(m => pctChange(cur[m.id], prev[m.id]) != null) && /*#__PURE__*/React.createElement(SectionNote, null, partial ? tn('pctPremiersJours', days) : t('pctPeriodePrecedente')), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      letterSpacing: -0.1,
      margin: '14px 0 6px'
    }
  }, measure.label, " ", chart.unitLabel), /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 140
  }, w => /*#__PURE__*/React.createElement(SvgBarChart, {
    data: chart.data,
    width: w,
    height: 140,
    color: T.accent,
    formatX: chart.formatX,
    formatTooltip: formatTooltip,
    ariaLabel: `${measure.label} ${chart.unitLabel}`
  })), legend.length > 0 && /*#__PURE__*/React.createElement(ChartLegend, {
    items: legend
  }), measure.id === 'kcal' && /*#__PURE__*/React.createElement(SectionNote, null, t('caloriesEstimationDeLEthanol'), ' ', ETHANOL_KCAL_PER_G, ' ', t('kcalGSucresEtAutres')), showAll && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(3, 1fr)',
      gap: 8,
      marginTop: 12
    }
  }, more.map((c, i) => /*#__PURE__*/React.createElement(StatCell, {
    key: c.l,
    value: c.v,
    label: c.l,
    icon: c.icon,
    delta: c.delta,
    period: period,
    index: i
  }))), /*#__PURE__*/React.createElement(MoreButton, {
    open: showAll,
    onToggle: setShowAll,
    label: t('voirTout', {
      total: measures.length + more.length
    })
  }));
}

// Stat tile in the headline grid. Optional `icon` prints a small glyph
// before the label. `onSelect` makes the tile a toggle that drives
// the chart below it ; `ink` selects it in ink, like the session page's
// charts, instead of the accent. Memoized so a
// re-render of the parent doesn't ripple through every tile when only
// one of them actually changed.
const StatCell = React.memo(function StatCell({
  value,
  unit,
  label,
  icon,
  delta,
  deltaVs,
  period,
  index = 0,
  selected = false,
  onSelect,
  ink = false
}) {
  useTheme(); // repaint sur bascule de thème malgré React.memo (cf. shared.jsx)
  const reduced = useReducedMotion();
  const Tag = onSelect ? 'button' : 'div';
  return /*#__PURE__*/React.createElement(Tag, _extends({}, onSelect ? {
    type: 'button',
    onClick: onSelect,
    'aria-pressed': selected
  } : {}, {
    style: {
      background: !selected ? T.surface2 : ink ? T.surface3 : T.accentSoft,
      borderRadius: 12,
      padding: '12px 10px',
      border: `1px solid ${!selected ? T.rule : ink ? T.ink : T.accent}`,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-start',
      minHeight: 64,
      minWidth: 0,
      ...(onSelect ? {
        cursor: 'pointer',
        fontFamily: 'inherit',
        textAlign: 'left'
      } : null),
      ...staggerStyle(index, {
        reduced
      })
    }
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'baseline',
      gap: 6,
      maxWidth: '100%',
      fontFamily: fontSerif,
      fontSize: 22,
      color: T.ink,
      letterSpacing: -0.4,
      lineHeight: 1
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      minWidth: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, value), unit && /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: fontSans,
      fontSize: 10,
      color: T.ink2,
      letterSpacing: 0
    }
  }, unit)), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 9.5,
      overflowWrap: 'anywhere',
      marginTop: 5,
      letterSpacing: 0.3,
      textTransform: 'uppercase',
      lineHeight: 1.2
    }
  }, icon && /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'inline-flex',
      marginRight: 4,
      verticalAlign: '-1px'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: icon,
    size: 10
  })), label), delta != null && isFinite(delta) && period !== 'all' && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      marginTop: 6
    }
  }, /*#__PURE__*/React.createElement(DeltaBadge, {
    delta: delta,
    vs: deltaVs
  })));
});

// Show every 4th hour label on the hourly bar chart, blank for the
// rest — declared at module level so the reference stays stable
// across renders (React.memo on SvgBarChart relies on it).
const hourlyFormatX = (d, i) => i % 4 === 0 ? d.label : '';
const countTooltip = d => [d.fullLabel || d.label, tn('nBoissons', d.v)];

// ── 2. Analyse temporelle ─────────────────────────────────────────
function TemporalSection({
  drinks,
  period,
  collapsed,
  toggleSection,
  agg,
  sessions,
  bacAvailable = true
}) {
  const dayName = i => `${FR_DAYS_SHORT[i][0].toUpperCase()}${FR_DAYS_SHORT[i].slice(1)}.`;
  // Sur « Jour », les métriques multi-jours n'ont pas de sens (un seul jour
  // de données) : jour de pointe, écart entre sessions et radar hebdo sont
  // masqués — restent l'heure de pointe, la durée de session et le bar horaire.
  const multiDay = period !== 'today';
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
  const [byWeekday, setByWeekday] = React.useState(false);
  const [showDurations, setShowDurations] = React.useState(false);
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
  const hourlyData = React.useMemo(() => agg.byHour.map((v, h) => ({
    v,
    label: `${h}h`
  })), [agg.byHour]);
  const weekday = multiDay && byWeekday;
  const hourTitle = t('parHeure');
  const cells = [{
    v: peakHour != null ? `${peakHour}h` : '—',
    l: t('heureDePointe')
  }, ...(multiDay ? [{
    v: peakDow != null ? dayName(peakDow) : '—',
    l: t('jourDePointe')
  }] : []),
  // Durées de session = modèle BAC (poids/sexe) : masquées pour un ami qui
  // ne partage pas son BAC (sinon poids par défaut → valeurs fausses).
  ...(bacAvailable ? [{
    v: fmtH(avgDuration),
    l: t('dureeMoySession')
  }] : []), ...(bacAvailable && multiDay ? [{
    v: between > 0 ? t('joursCourt', {
      n: fmtDecimal(between, 1, 1)
    }) : '—',
    l: t('entreSessions')
  }] : [])];
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "temporal",
    title: t('analyseTemporelle'),
    collapsed: collapsed,
    toggleSection: toggleSection
  }, drinks.length === 0 ? /*#__PURE__*/React.createElement(SectionEmpty, null, t('aucuneDonneePourCettePeriode')) : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(2, 1fr)',
      gap: 8,
      marginBottom: 10
    }
  }, cells.map((c, i) => /*#__PURE__*/React.createElement(StatCell, {
    key: c.l,
    value: c.v,
    label: c.l,
    index: i
  }))), multiDay ? /*#__PURE__*/React.createElement(Segmented, {
    ariaLabel: t('repartition'),
    value: byWeekday ? 'dow' : 'hour',
    onChange: v => setByWeekday(v === 'dow'),
    style: {
      marginBottom: 10
    },
    options: [{
      id: 'hour',
      label: hourTitle
    }, {
      id: 'dow',
      label: t('parJourDeLaSemaine')
    }]
  }) : /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      margin: '14px 0 6px',
      letterSpacing: -0.1
    }
  }, hourTitle), /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 140
  }, w => /*#__PURE__*/React.createElement(SvgBarChart, {
    data: weekday ? dailyData : hourlyData,
    width: w,
    height: 140,
    color: T.accent,
    formatX: weekday ? null : hourlyFormatX,
    formatTooltip: countTooltip,
    ariaLabel: weekday ? t('boissonsParJourDeLa') : t('boissonsParHeureDeLa2')
  })), durationsByCat.length > 0 && /*#__PURE__*/React.createElement(React.Fragment, null, showDurations && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gap: 6,
      marginTop: 12
    }
  }, durationsByCat.map(c => /*#__PURE__*/React.createElement(StatRow, {
    key: c.category,
    label: c.category,
    value: t('minClMin', {
      v: Math.round(c.meanMin),
      v2: fmtDecimal(c.clPerMin, 1, 1)
    })
  }))), /*#__PURE__*/React.createElement(MoreButton, {
    open: showDurations,
    onToggle: setShowDurations,
    label: t('dureeDeConsommation')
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
  const ariaDir = flat ? 'stable' : rising ? t('enHausse') : t('enBaisse');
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

// ── 3. Analyse par catégorie ─────────────────────────────────────
const CATEGORY_MEASURES = [{
  id: 'count',
  get label() {
    return t('boissons');
  },
  fmt: v => String(v)
}, {
  id: 'volume',
  get label() {
    return t('volume');
  },
  fmt: v => `${fmtDecimal(v, 1, 1)} L`
}, {
  id: 'grams',
  get label() {
    return t('alcoolPur');
  },
  fmt: v => `${Math.round(v)} g`
}, {
  id: 'spend',
  get label() {
    return t('depenses');
  },
  fmt: v => fmtPrice(v)
}];

// Totaux par catégorie (helper pur), la plus bue d'abord.
// → [{ name, count, volume (L), grams, spend, avgVolume, avgAbv, fav }]
function categoryTotals(drinks) {
  const map = {};
  for (const d of drinks || []) {
    const cat = canonicalCat(d.category) || 'Autre';
    const e = map[cat] || (map[cat] = {
      name: cat,
      count: 0,
      volume: 0,
      grams: 0,
      spend: 0,
      clAbv: 0,
      names: {}
    });
    e.count++;
    const cl = toCl(d.quantity, d.unit);
    e.volume += cl / 100;
    // Degré moyen pondéré par le volume, 0 % compris, comme Comparer.
    e.clAbv += cl * (Number(d.alcoholContent) || 0);
    e.grams += drinkAlcoholGrams(d);
    if (isPricedDrink(d)) e.spend += Number(d.price);
    // Clé normalisée (comme Top boissons / « Boissons diff. ») : la
    // favorite ne se scinde pas sur une variante de casse/espaces.
    const k = drinkNameKey(d.name);
    const rec = e.names[k] || (e.names[k] = {
      name: (d.name || '').trim(),
      count: 0
    });
    rec.count++;
  }
  return Object.values(map).map(({
    names,
    clAbv,
    ...e
  }) => ({
    ...e,
    avgVolume: e.volume / e.count,
    avgAbv: e.volume ? clAbv / (e.volume * 100) : 0,
    fav: Object.values(names).sort((a, b) => b.count - a.count)[0].name
  })).sort((a, b) => b.count - a.count);
}
function CategorySection({
  drinks,
  hidePrice,
  collapsed,
  toggleSection
}) {
  const [measureId, setMeasureId] = React.useState('count');
  const [picked, setPicked] = React.useState(null);
  const cats = React.useMemo(() => categoryTotals(drinks), [drinks]);
  const priced = !hidePrice && cats.some(c => c.spend > 0);
  const measure = CATEGORY_MEASURES.find(m => m.id === (measureId === 'spend' && !priced ? 'count' : measureId));
  const dist = React.useMemo(() => cats.map(c => ({
    name: c.name,
    v: c[measure.id]
  })), [cats, measure]);
  const sel = cats.find(c => c.name === picked) || cats[0];
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "category",
    title: t('analyseParCategorie'),
    collapsed: collapsed,
    toggleSection: toggleSection
  }, !sel ? /*#__PURE__*/React.createElement(SectionEmpty, null, t('aucuneDonnee')) : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(Segmented, {
    ariaLabel: t('repartitionParCategorie'),
    value: measure.id,
    onChange: setMeasureId,
    style: {
      marginBottom: 12
    },
    options: CATEGORY_MEASURES.filter(m => m.id !== 'spend' || !hidePrice).map(m => ({
      id: m.id,
      label: m.label,
      disabled: m.id === 'spend' && !priced
    }))
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 14
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgDonut, {
    data: dist,
    activeName: sel.name
  })), /*#__PURE__*/React.createElement("div", {
    role: "radiogroup",
    "aria-label": t('categories'),
    style: {
      flex: 1,
      minWidth: 0
    }
  }, cats.map(c => /*#__PURE__*/React.createElement("button", {
    key: c.name,
    type: "button",
    role: "radio",
    "aria-checked": c === sel,
    onClick: () => setPicked(c.name),
    style: {
      ...ghostButton,
      width: '100%',
      minHeight: 40,
      padding: '0 8px',
      borderRadius: 12,
      background: c === sel ? T.surface2 : 'transparent',
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      fontSize: 12,
      textAlign: 'left'
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      width: 8,
      height: 8,
      borderRadius: 99,
      background: catColor(c.name, 65),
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
  }, c.name), /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.ink2,
      fontFamily: fontNum,
      fontSize: 11
    }
  }, measure.fmt(c[measure.id])))))), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(2, 1fr)',
      gap: '6px 14px',
      marginTop: 12
    }
  }, /*#__PURE__*/React.createElement(StatRow, {
    label: t('volume'),
    value: `${fmtDecimal(sel.volume, 1, 1)} L`
  }), /*#__PURE__*/React.createElement(StatRow, {
    label: t('volumeMoyen'),
    value: `${fmtDecimal(sel.avgVolume, 2, 2)} L`
  }), /*#__PURE__*/React.createElement(StatRow, {
    label: t('degreMoyen'),
    value: `${fmtDecimal(sel.avgAbv, 1, 1)}%`
  }), /*#__PURE__*/React.createElement(StatRow, {
    label: t('favorite'),
    value: sel.fav,
    truncate: true
  }))));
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
      ...(truncate ? {} : {
        flexShrink: 0
      }),
      ...(truncate ? {
        minWidth: 0,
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
        category: d.category,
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
const TOP_PREVIEW = 5;
function TopDrinksSection({
  drinks,
  collapsed,
  toggleSection
}) {
  const ratings = useRatings();
  const [showAll, setShowAll] = React.useState(false);
  const top = React.useMemo(() => topDrinksByName(drinks).slice(0, 10), [drinks]);
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "top",
    title: t('top10DesBoissons'),
    collapsed: collapsed,
    toggleSection: toggleSection
  }, top.length === 0 && /*#__PURE__*/React.createElement(SectionEmpty, null, t('aucuneDonnee')), top.slice(0, showAll ? 10 : TOP_PREVIEW).map((d, i) => /*#__PURE__*/React.createElement("div", {
    key: d.key,
    style: {
      display: 'grid',
      gridTemplateColumns: '16px 1fr',
      gap: 8,
      padding: '8px 0'
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted,
      fontSize: 11,
      fontFamily: fontNum,
      lineHeight: 1.5
    }
  }, i + 1), /*#__PURE__*/React.createElement("div", {
    style: {
      minWidth: 0,
      display: 'grid',
      gap: 4
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 6
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.ink,
      fontSize: 13,
      letterSpacing: -0.1,
      minWidth: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, d.name), ratings[ratingKey(d.name)] > 0 && /*#__PURE__*/React.createElement(Stars, {
    n: ratings[ratingKey(d.name)],
    size: 10
  }), /*#__PURE__*/React.createElement("span", {
    style: {
      marginLeft: 'auto',
      fontFamily: fontNum,
      color: T.ink,
      fontSize: 13,
      fontWeight: 500
    }
  }, d.count)), /*#__PURE__*/React.createElement(Meter, {
    frac: d.count / top[0].count,
    color: catColor(d.category, 65)
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10.5,
      letterSpacing: 0.1,
      fontFamily: fontNum
    }
  }, fmtDecimal(d.volumeCl / 100, 2, 2), " L \xB7 ", Math.round(d.kcal), ' ', t('kcal'), ' ', fmtDateMedium(d.lastDate))))), top.length > TOP_PREVIEW && /*#__PURE__*/React.createElement(MoreButton, {
    open: showAll,
    onToggle: setShowAll,
    label: t('voirTout', {
      total: top.length
    })
  }));
}

// ── 5. Alcoolémie (BAC + records) ────────────────────────────────
// Prévision de session affichée ou masquée (choix mémorisé).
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
  drinks: [],
  soberInH: 0,
  legalInH: 0,
  nowMs: 0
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
  // Tick minute + retour au premier plan : un téléphone suspend les minuteurs
  // en veille, le taux affiché à la réouverture serait sinon périmé.
  const nowMs = useMinuteTick(true);
  const {
    weight,
    gender
  } = widmarkParams(settings);
  const bacInfo = React.useMemo(() => computeBacOverTime(drinks, weight, gender, {
    ...bacOpts,
    nowMs
  }), [drinks, weight, gender, bacOpts, nowMs]);
  return /*#__PURE__*/React.createElement(BacContext.Provider, {
    value: bacInfo
  }, children);
}

// Hauteur de la courbe BAC. Slightly taller ratio + higher min height: the curve should be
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
  // Arrondi : 17:10:59,999… s'afficherait « 17:10 » au lieu de « 17:11 ».
  return {
    bac: best.bac,
    t: best.t,
    ms: Math.round(nowMs + best.t * 3600_000),
    future: best.t > 1 / 120
  };
}

// Pic de session (carte « Projection d'alcoolémie ») : son heure à gauche, le
// chiffre à droite, au-dessus du graphe — il ne masque jamais la courbe.
function BacPeakBadge({
  peak,
  live
}) {
  if (!peak) return null;
  const clock = localTime(new Date(peak.ms));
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
      display: 'flex',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: 8
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.ink2,
      fontSize: 12
    }
  }, title, " \xB7 ", when), /*#__PURE__*/React.createElement("span", {
    style: {
      whiteSpace: 'nowrap'
    }
  }, /*#__PURE__*/React.createElement("span", {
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
      color: T.ink2,
      marginLeft: 4
    }
  }, "mg/L")));
}

// Records below this BAC aren't surfaced as "records" — a single
// pint shouldn't sit alongside actual milestones. Mirrors the legacy
// `recordBACIfPeak` 200 mg/L threshold.
const BAC_RECORD_MIN = 200;

// Rythme, durée et pic moyens, heure du pic moyen. « — » sans historique.
function ForecastMiniStats({
  forecast
}) {
  const eta = forecast.etaPeakHours === 0 ? t('maintenant') : forecast.etaPeakHours != null ? fmtDurationHM(forecast.etaPeakHours) : forecast.meanPeakBac != null ? '∞' : '—';
  const items = [[t('rythme'), `${fmtDecimal(forecast.currentRateGph, 1, 1)} g/h`], [t('dureeMoy'), forecast.meanDrinkingMs != null ? fmtDurationHM(forecast.meanDrinkingMs / 3600_000) : '—'], [t('peakMoy'), forecast.meanPeakBac != null ? Math.round(forecast.meanPeakBac) : '—'], [t('etaPeak'), eta]];
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(3, minmax(0, 1fr)) auto',
      gap: 6,
      marginTop: 10
    }
  }, items.map(([label, value]) => /*#__PURE__*/React.createElement("div", {
    key: label,
    style: {
      background: T.surface2,
      borderRadius: 12,
      padding: '10px 4px',
      border: `1px solid ${T.rule}`,
      textAlign: 'center',
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 16,
      color: T.ink,
      letterSpacing: -0.3,
      lineHeight: 1,
      whiteSpace: 'nowrap'
    }
  }, value), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 9.5,
      marginTop: 5
    }
  }, label))));
}

// Taux en direct : il ignore la période choisie, et le dit (« En direct »).
function BACSection({
  collapsed,
  toggleSection
}) {
  const bacInfo = useBacInfo();
  const currentBAC = bacInfo.current || 0;
  const level = bacLevel(currentBAC);
  // Heures exactes issues de la courbe (computeBacOverTime) : elles intègrent
  // l'absorption en cours — le taux peut encore MONTER avant de redescendre,
  // ce que l'ancienne division `currentBAC / élimination` ignorait (sobriété
  // sous-estimée de toute la montée restante juste après une boisson).
  const hoursToSober = bacInfo.soberInH;
  const hoursToLegal = bacInfo.legalInH;
  // Heure d'horloge cible (« → 23:45 ») à côté de la durée : « 2h16 » seul se
  // lirait aussi comme une heure. null quand déjà sobre / sous la limite.
  const fmtEtaClock = h => h > 0 ? localTime(new Date(bacInfo.nowMs + h * 3600_000)) : null;
  const eta = (icon, label, hours, clock) => /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.surface2,
      borderRadius: 12,
      padding: '10px 12px',
      border: `1px solid ${T.rule}`,
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: '6px 8px'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      flexBasis: '100%',
      display: 'flex',
      alignItems: 'center',
      gap: 6
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: icon,
    size: 12,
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
      fontSize: 22,
      color: T.ink,
      letterSpacing: -0.3,
      lineHeight: 1
    }
  }, fmtDurationHM(hours)), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink2,
      fontSize: 11,
      fontFamily: fontNum
    }
  }, clock ? `→ ${clock}` : '—'));
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "bac",
    title: t('alcoolemie'),
    collapsed: collapsed,
    toggleSection: toggleSection,
    action: /*#__PURE__*/React.createElement(ScopeChip, {
      label: t('enDirect')
    })
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 14
    }
  }, /*#__PURE__*/React.createElement(BACGauge, {
    bac: currentBAC,
    level: level
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0,
      display: 'grid',
      gap: 8
    }
  }, eta(Ic.clock, t('sobriete'), hoursToSober, fmtEtaClock(hoursToSober)), eta(Ic.car, t('conduite500'), hoursToLegal, fmtEtaClock(hoursToLegal)))), /*#__PURE__*/React.createElement("div", {
    style: {
      textAlign: 'center',
      color: level.color,
      fontSize: 13,
      fontWeight: 500,
      letterSpacing: 0.1,
      marginTop: 14
    }
  }, level.text), /*#__PURE__*/React.createElement("div", {
    style: {
      textAlign: 'center'
    }
  }, /*#__PURE__*/React.createElement(SectionNote, null, t('estimationConduire'))));
}

// Une seule courbe : le taux des boissons déjà notées et, posée dessus, la
// prévision si la session continue au même rythme (affichable ou masquable).
function ProjectionSection({
  collapsed,
  toggleSection,
  allSessions,
  weight,
  gender,
  bacOpts
}) {
  const bacInfo = useBacInfo();
  const currentBAC = bacInfo.current || 0;
  const [forecastEnabled, setForecastEnabled] = React.useState(loadForecastEnabled);
  const [showDrinks, setShowDrinks] = React.useState(false);
  const forecast = React.useMemo(() => computeBacForecast(currentBAC, allSessions, weight, gender, bacInfo.nowMs, bacOpts), [currentBAC, allSessions, weight, gender, bacInfo.nowMs, bacOpts]);
  const peak = React.useMemo(() => bacCurvePeak(bacInfo.points, bacInfo.nowMs), [bacInfo.points, bacInfo.nowMs]);
  if (!bacInfo.points.length) return null;
  const canForecast = forecast.hasCurrentSession;
  const shown = canForecast && forecastEnabled;
  const counted = bacInfo.drinks || [];
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "projection",
    title: t('projectionDAlcoolemie'),
    collapsed: collapsed,
    toggleSection: toggleSection,
    action: /*#__PURE__*/React.createElement(ScopeChip, {
      label: t('enDirect')
    })
  }, /*#__PURE__*/React.createElement(BacPeakBadge, {
    peak: peak,
    live: currentBAC > 0
  }), /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 180
  }, width => /*#__PURE__*/React.createElement(SvgBACProjection, {
    points: bacInfo.points,
    width: width,
    height: bacChartHeight(width),
    nowMs: bacInfo.nowMs,
    peakT: peak ? peak.t : null,
    forecast: shown ? forecast.projectedPoints : null
  })), /*#__PURE__*/React.createElement(ChartLegend, {
    items: [{
      label: t('sansNouvelleBoisson'),
      color: bacZoneColor(currentBAC),
      dashed: true
    }, ...(shown ? [{
      label: t('previsionDeSession'),
      color: T.ink2,
      dashed: true
    }] : [])]
  }), canForecast && /*#__PURE__*/React.createElement("div", {
    style: {
      borderTop: `1px solid ${T.rule}`,
      marginTop: 12,
      paddingTop: 12
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      letterSpacing: -0.1
    }
  }, t('previsionDeSession')), /*#__PURE__*/React.createElement(Segmented, {
    ariaLabel: t('affichageDeLaPrevision'),
    value: forecastEnabled,
    onChange: v => {
      setForecastEnabled(v);
      saveForecastEnabled(v);
    },
    options: [{
      id: true,
      label: t('affichee')
    }, {
      id: false,
      label: t('masquee')
    }]
  })), shown && /*#__PURE__*/React.createElement(ForecastMiniStats, {
    forecast: forecast
  }), shown && /*#__PURE__*/React.createElement(SectionNote, null, !forecast.hasHistory ? t('previsionSansHistorique') : forecast.estStopMs <= bacInfo.nowMs ? t('previsionArretMaintenant') : t('extrapolationAuRythmeActuelJusqu'))), counted.length > 0 && /*#__PURE__*/React.createElement(React.Fragment, null, showDrinks && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gap: 6,
      marginTop: 12
    }
  }, counted.slice().reverse().map((d, i) => /*#__PURE__*/React.createElement(StatRow, {
    key: d.id || i,
    truncateLabel: true,
    label: d.name,
    value: `${fmtDecimal(d.quantity, 3)} ${d.unit} · ${fmtDecimal(d.alcoholContent || 0)}% · ${fmtElapsedSince(bacInfo.nowMs - drinkStartMs(d))}`
  }))), /*#__PURE__*/React.createElement(MoreButton, {
    open: showDrinks,
    onToggle: setShowDrinks,
    label: t('consommationsPrisesEnCompte', {
      n: counted.length
    })
  })));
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
  }, (_, i) => i % everyN === 0 || i === len - 1 ? t('jourCourt', {
    n: i + 1
  }) : '');
  return {
    labels,
    fullLabels: labels.map((_, i) => t('jourCourt', {
      n: i + 1
    })),
    cur,
    prev
  };
}

// Une carte, trois lectures : par mois et moyenne mobile (tout l'historique,
// quelle que soit la période), cumul face à la période précédente.
function TrendsSection({
  allDrinks,
  drinks,
  prevFullDrinks,
  range,
  prevFullRange,
  dayMs,
  collapsed,
  toggleSection
}) {
  const [picked, setPicked] = React.useState('month');
  const monthly = React.useMemo(() => {
    const m = computeMonthlyTrends(allDrinks, new Date(dayMs));
    return {
      ...m,
      data: m.labels.map((label, i) => ({
        label,
        fullLabel: m.fullLabels[i],
        v: m.alcoholG[i],
        count: m.drinks[i]
      }))
    };
  }, [allDrinks, dayMs]);
  const rolling = React.useMemo(() => computeRollingDaily(allDrinks, new Date(dayMs)), [allDrinks, dayMs]);
  // Période précédente COMPLÈTE : la courbe montre où elle a fini (les
  // badges Δ%, eux, comparent « à date »).
  const cum = React.useMemo(() => prevFullDrinks && prevFullRange ? buildCumulativeComparison(drinks, prevFullDrinks, range, prevFullRange, 'grams', new Date(dayMs)) : null, [drinks, prevFullDrinks, range, prevFullRange, dayMs]);
  const available = {
    month: monthly.data.length >= 2,
    rolling: rolling.some(x => x.daily > 0),
    cumul: !!cum && (cum.cur.some(v => v > 0) || cum.prev.some(v => v > 0))
  };
  const modes = [{
    id: 'month',
    label: t('parMois')
  }, {
    id: 'rolling',
    label: t('moyenneMobile')
  }, {
    id: 'cumul',
    label: t('cumul')
  }].map(o => ({
    ...o,
    disabled: !available[o.id]
  }));
  const mode = available[picked] ? picked : (modes.find(o => !o.disabled) || {}).id;
  const head = (title, chip) => /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      margin: '12px 0 6px',
      minHeight: 20
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.ink2,
      fontSize: 12
    }
  }, title), chip && /*#__PURE__*/React.createElement(ScopeChip, {
    label: chip
  }));
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "trends",
    title: t('tendances'),
    collapsed: collapsed,
    toggleSection: toggleSection
  }, !mode ? /*#__PURE__*/React.createElement(SectionEmpty, null, t('pasAssezDHistoriqueAu')) : /*#__PURE__*/React.createElement(Segmented, {
    ariaLabel: t('tendances'),
    value: mode,
    onChange: setPicked,
    options: modes
  }), mode === 'month' && /*#__PURE__*/React.createElement(React.Fragment, null, head(t('alcoolPur'), t('n12DerniersMois')), /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 160
  }, w => /*#__PURE__*/React.createElement(SvgBarChart, {
    data: monthly.data,
    width: w,
    height: 160,
    color: T.accent,
    mean: monthly.meanG,
    strongIndex: monthly.data.length - 1,
    formatTooltip: monthTooltip,
    ariaLabel: t('alcoolPurParMois12')
  })), /*#__PURE__*/React.createElement(ChartLegend, {
    items: [{
      label: t('moyenneParMois', {
        n: Math.round(monthly.meanG)
      }),
      color: T.ink2,
      dashed: true
    }]
  })), mode === 'rolling' && /*#__PURE__*/React.createElement(React.Fragment, null, head(t('alcoolQuotidienLisseSur7'), t('n30DerniersJours')), /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 160
  }, w => /*#__PURE__*/React.createElement(RollingChart, {
    data: rolling,
    width: w
  })), /*#__PURE__*/React.createElement(ChartLegend, {
    items: [{
      label: t('brut'),
      color: withAlpha(T.accent, 0.25),
      dot: true
    }, {
      label: t('joursCourt', {
        n: 7
      }),
      color: T.accent
    }, {
      label: t('joursCourt', {
        n: 30
      }),
      color: T.ink2,
      dashed: true
    }]
  })), mode === 'cumul' && /*#__PURE__*/React.createElement(React.Fragment, null, head(t('grammesDAlcoolCumulesJour')), /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 160
  }, w => /*#__PURE__*/React.createElement(SvgLineChart, {
    labels: cum.labels,
    tooltipLabels: cum.fullLabels,
    series: [{
      data: cum.cur
    }, {
      data: cum.prev
    }],
    width: w,
    height: 160,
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
const monthTooltip = d => [d.fullLabel, `${d.v} ${t('gDAlcool2')}`, tn('nVerres', d.count)];

// ── Moyennes mobiles (carte de Tendances) ─────────────────────────
// Moyennes mobiles 7 j / 30 j de l'alcool quotidien (helper pur, testable).
// Accumulateur glissant : chaque somme courante gagne le jour courant et perd
// le jour qui sort de sa fenêtre → O(jours) au lieu de O(jours × 30). Renvoie
// les 30 derniers jours `{ date, daily, r7, r30 }`.
function computeRollingDaily(allDrinks, now = new Date()) {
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
  const end = new Date(now);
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
// Durée = de la 1re boisson au retour à 0 : une soirée dure vite 6 h, d'où
// des tranches de deux heures. Bornes ouvertes à droite (2,0 h → « 2-4h »).
function computeSessionDurationBuckets(sessions) {
  const buckets = ['<2h', '2-4h', '4-6h', '6-8h', '8-10h', '10h+'].map(label => ({
    label,
    v: 0
  }));
  for (const s of sessions || []) {
    const h = (s.endTs - s.startTs) / 3600_000;
    buckets[Math.min(5, Math.floor(h / 2))].v++;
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

// « 2 boissons sans prix ne sont pas comptées dans le total. »
function missingPriceNote(n) {
  return `${tn('nBoissons', n)} ${t('sansPrix')} ${n > 1 ? t('neSontPasComptees') : t('nEstPasComptee')} ${t('dansLeTotal')}`;
}

// ── Barres d'une période ──────────────────────────────────────────
// Découpe une période en barres (helper pur) : heures (Jour), jours (Semaine,
// Mois), mois (années ; « Tout » jusqu'à deux ans, sinon une barre par année).
// La période entière est couverte, jours à venir compris : l'axe ne bouge pas
// d'un jour à l'autre. → { buckets: [{ label, fullLabel, start, end }] (ms),
// unitLabel, formatX }.
function periodBuckets(period, range) {
  const a = range.start,
    b = range.end;
  const y = a.getFullYear(),
    m = a.getMonth(),
    d = a.getDate();
  const months = (b.getFullYear() - y) * 12 + b.getMonth() - m + 1;
  const unit = period === 'today' ? 'hour' : period === 'week' || period === 'month' || period === 'all' && months <= 2 ? 'day' : period === 'all' && months > 24 ? 'year' : 'month';
  const count = {
    hour: 24,
    day: Math.round((b - a) / 86400_000) + 1,
    month: months,
    year: b.getFullYear() - y + 1
  }[unit];
  const at = {
    hour: i => new Date(y, m, d, i),
    day: i => new Date(y, m, d + i),
    month: i => new Date(y, m + i, 1),
    year: i => new Date(y + i, 0, 1)
  }[unit];
  const cap = x => x.charAt(0).toUpperCase() + x.slice(1);
  const name = {
    hour: x => [`${x.getHours()}h`, `${x.getHours()}h`],
    day: x => [period === 'week' ? cap(FR_DAYS_SHORT[x.getDay()]) : period === 'month' ? String(x.getDate()) : `${x.getDate()}/${x.getMonth() + 1}`, `${x.getDate()} ${FR_MONTHS_SHORT[x.getMonth()]}`],
    month: x => {
      const short = cap(FR_MONTHS_SHORT[x.getMonth()]);
      return [short, `${short} ${x.getFullYear()}`];
    },
    year: x => [String(x.getFullYear()), String(x.getFullYear())]
  }[unit];
  return {
    buckets: Array.from({
      length: count
    }, (_, i) => {
      const [label, fullLabel] = name(at(i));
      return {
        label,
        fullLabel,
        start: at(i).getTime(),
        end: at(i + 1).getTime()
      };
    }),
    unitLabel: {
      hour: t('parHeure2'),
      day: t('parJour2'),
      month: t('parMois2'),
      year: t('parAnnee')
    }[unit],
    formatX: unit === 'hour' ? hourlyFormatX : null
  };
}

// Barres empilées par catégorie d'une mesure `valueOf(boisson)` (helper pur).
// `cats` : catégories présentes, la plus grosse d'abord — même ordre dans
// toutes les barres. `v` d'une barre = somme de ses parts.
function bucketDrinks(drinks, period, range, valueOf) {
  const {
    buckets,
    ...axis
  } = periodBuckets(period, range);
  const totals = new Map();
  const sums = buckets.map(() => new Map());
  for (const d of drinks || []) {
    const ts = drinkStartMs(d);
    const i = buckets.findIndex(b => ts >= b.start && ts < b.end);
    const v = valueOf(d);
    if (i < 0 || !(v > 0)) continue;
    const cat = canonicalCat(d.category) || 'Autre';
    sums[i].set(cat, (sums[i].get(cat) || 0) + v);
    totals.set(cat, (totals.get(cat) || 0) + v);
  }
  const cats = [...totals.keys()].sort((x, y) => totals.get(y) - totals.get(x));
  return {
    ...axis,
    cats,
    data: buckets.map((b, i) => {
      const parts = cats.filter(c => sums[i].has(c)).map(c => ({
        name: c,
        v: sums[i].get(c)
      }));
      return {
        ...b,
        parts,
        v: parts.reduce((x, p) => x + p.v, 0)
      };
    })
  };
}
const spendTooltip = d => [d.fullLabel, fmtPrice(d.v), ...(d.parts.length > 1 ? d.parts.map(p => `${p.name} ${fmtPrice(p.v)}`) : [])];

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
  const {
    total,
    avg,
    count
  } = React.useMemo(() => computeSpendingSummary(drinks), [drinks]);
  const prev = React.useMemo(() => computeSpendingSummary(prevDrinks), [prevDrinks]);
  const missing = priceCoverage(drinks).missing;
  // Une session dure quelques heures : pas de barres par jour ou par mois.
  const chart = React.useMemo(() => period === 'session' ? null : bucketDrinks(drinks.filter(isPricedDrink), period, range, d => Number(d.price)), [drinks, period, range]);
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "spending",
    title: t('depenses'),
    collapsed: collapsed,
    toggleSection: toggleSection
  }, count === 0 ? /*#__PURE__*/React.createElement(SectionEmpty, null, t('aucunPrixSaisiSurCette'), ' ', period === 'session' ? t('session') : t('periode2')) : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(2, 1fr)',
      gap: 8
    }
  }, /*#__PURE__*/React.createElement(StatCell, {
    value: fmtPrice(total),
    label: t('totalDepense'),
    delta: prev.count ? pctChange(total, prev.total) : null,
    period: period,
    index: 0
  }), /*#__PURE__*/React.createElement(StatCell, {
    value: fmtPrice(avg),
    label: t('prixMoyenBoisson'),
    delta: pctChange(avg, prev.avg),
    period: period,
    index: 1
  })), chart && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      letterSpacing: -0.1,
      margin: '14px 0 6px'
    }
  }, t('depenses'), " ", chart.unitLabel), /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 140
  }, w => /*#__PURE__*/React.createElement(SvgBarChart, {
    data: chart.data,
    width: w,
    height: 140,
    formatX: chart.formatX,
    formatTooltip: spendTooltip,
    ariaLabel: `${t('depenses')} ${chart.unitLabel}`
  })), /*#__PURE__*/React.createElement(ChartLegend, {
    items: chart.cats.map(name => ({
      label: name,
      color: catColor(name, 65),
      dot: true
    }))
  })), missing > 0 && /*#__PURE__*/React.createElement(SectionNote, null, missingPriceNote(missing))));
}
Object.assign(window, {
  StatsTab,
  StatsTabBar,
  PairedMeters,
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
  DistributionSection,
  ProjectionSection,
  SpendingSection,
  periodBuckets,
  bucketDrinks,
  measureBuckets,
  GENERAL_MEASURES,
  BACGauge,
  bacLevel,
  BAC_LEVELS,
  RollingChart,
  StatRow,
  Card,
  StatSection,
  Meter,
  MoreButton,
  SectionEmpty,
  SectionNote,
  DeltaBadge,
  StatCell,
  pctChange,
  categoryTotals,
  topSessionsByPeak,
  getPeriodRange,
  shiftAnchor,
  canShiftForward,
  isCurrentPeriod,
  periodLabel,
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
  sessionGapStats,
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
  ForecastMiniStats,
  countEventsInRange,
  vomitSessionStats,
  drinkDurationByCategory,
  breathStats,
  STATS_TABS,
  STATS_SECTIONS,
  STATS_PERIOD_MATRIX,
  buildPeriodRecap,
  priceCoverage,
  priceCoverageLabel,
  RecapSection,
  ALL_PERIODS,
  loadCollapsedSections,
  saveCollapsedSections,
  bacChartHeight,
  ScopeChip,
  DEFAULT_SECTION_ORDER,
  SECTION_ORDER_KEY,
  normalizeSectionOrder,
  reorderWithin,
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
  CustomizeButton
});