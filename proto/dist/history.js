/* AUTO-GENERATED from proto/history.jsx — do not edit by hand. */
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
// history.jsx — Tab 2: Historique. Deux vues d'une même liste : « Sessions »
// (une carte par soirée, cf. SessionCard dans sessions.jsx) et « Journal »
// (chaque boisson, jour par jour), plus une recherche et un calendrier.
// Pourquoi et valeurs : docs/historique-refonte.md.

// Vue mémorisée : 'session' (défaut) | 'day'.
const HIST_MODE_KEY = 'alconote.hist.mode';

// Clé de stockage PAR PORTÉE : l'historique d'un ami (FriendStatsView) garde
// sa vue séparément de la mienne. Portée vide = ma clé.
function _histKey(base, scope) {
  return scope ? `${base}.${scope}` : base;
}
function loadHistMode(scope = '') {
  try {
    return localStorage.getItem(_histKey(HIST_MODE_KEY, scope)) === 'day' ? 'day' : 'session';
  } catch {
    return 'session';
  }
}

// Rendu au défilement : on ne monte que les jours (ou sessions) proches de
// l'écran. Les suivants arrivent par paquets quand la sentinelle de fin de
// liste approche du bas de la zone visible (IntersectionObserver, marge
// d'avance). Monter TOUT l'historique laissait des dizaines de milliers de
// nœuds dans le DOM → chaque retour sur l'onglet (display:none → flex)
// re-layoutait tout : plusieurs secondes sur téléphone.
const HIST_INITIAL_DAYS = 8;
const HIST_PAGE_DAYS = 12;
const HIST_PREFETCH_PX = 1200;

// Jour du Journal → session de ce jour (la dernière s'il y en a plusieurs),
// de la première à la dernière boisson : le calendrier relie ces jours et sait
// quoi ouvrir. `sessions` par date croissante. Helper pur.
function sessionsByDay(sessions) {
  const out = new Map();
  for (const s of sessions || []) {
    const last = localDate(new Date(s.lastDrinkTs)),
      d = new Date(s.startTs);
    for (d.setHours(12); localDate(d) <= last; d.setDate(d.getDate() + 1)) {
      out.set(localDate(d), s);
    }
  }
  return out;
}

// Totaux par mois 'AAAA-MM' → { sessions, count, cl }. Helper pur.
function historyMonthSums(drinks, sessions) {
  const out = new Map();
  const of = day => {
    const k = String(day).slice(0, 7); // date manquante (ligne d'un ami) : ne pas planter
    if (!out.has(k)) out.set(k, {
      sessions: 0,
      count: 0,
      cl: 0
    });
    return out.get(k);
  };
  for (const d of drinks) {
    const m = of(d.date);
    m.count++;
    m.cl += toCl(d.quantity, d.unit);
  }
  for (const s of sessions || []) of(localDate(new Date(s.startTs))).sessions++;
  return out;
}
function monthSumsLabel(m) {
  if (!m) return '';
  return [m.sessions > 0 && tn('nSessions', m.sessions), tn('nVerres', m.count), `${fmtDecimal(m.cl / 100, 1)} L`].filter(Boolean).join(' · ');
}

// « Décembre », avec l'année si demandée ou hors année courante.
function monthTitle(ym, withYear = false) {
  const [y, m] = ym.split('-').map(Number);
  const name = _capFirst(FR_MONTHS_LONG[m - 1]);
  return withYear || y !== new Date().getFullYear() ? `${name} ${y}` : name;
}

// `readOnly` (historique d'un ami, monté dans FriendStatsView sous ses
// contextes de données) : mêmes vues, recherche et calendrier, mais aucune
// écriture — ni suppression (balayage), ni édition, ni ajout rapide, ni
// modification de session. `allowSessions={false}` ne garde que le Journal
// (ami qui ne partage pas son BAC : pas de poids → pas de session inventée).
function HistoryTab({
  onDirectAdd,
  readOnly = false,
  storageScope = '',
  allowSessions = true
}) {
  const [query, setQuery] = React.useState('');
  const [searching, setSearching] = React.useState(false);
  const [calOpen, setCalOpen] = React.useState(false);
  // Jour choisi dans le calendrier : { day, sid } — sa carte est cerclée.
  const [sel, setSel] = React.useState(null);
  const [editEntry, setEditEntry] = React.useState(null);
  const [visibleCount, setVisibleCount] = React.useState(HIST_INITIAL_DAYS);
  const [modeState, setModeState] = React.useState(() => loadHistMode(storageScope));
  const bySession = allowSessions && modeState === 'session';
  const setMode = m => {
    setModeState(m);
    setSel(null);
    try {
      localStorage.setItem(_histKey(HIST_MODE_KEY, storageScope), m);
    } catch {}
  };
  // Page de stats d'une session / feuille « Modifier la session ».
  const [openSessionId, setOpenSessionId] = React.useState(null);
  const [editSession, setEditSession] = React.useState(null);
  const openSession = React.useCallback(sess => setOpenSessionId(sess.id), []);
  const startEditSession = React.useCallback((sess, name) => setEditSession({
    session: sess,
    name
  }), []);
  const scrollRef = React.useRef(null);
  const sentinelRef = React.useRef(null);
  // Frappe fluide : le champ se met à jour tout de suite, le filtrage de la
  // liste suit en priorité basse (interruptible par la frappe suivante).
  const deferredQuery = React.useDeferredValue(query);

  // Single shared families memo from the App-level FamiliesContext —
  // avoids re-building (drinks × ratings) per tab on every bump.
  const families = useFamilies();
  // Références stables d'un rendu à l'autre (cf. stabilizeEntries) : après
  // un ajout, seules les lignes réellement changées se re-rendent.
  const entryCacheRef = React.useRef(null);
  const dayCacheRef = React.useRef(null);
  const allEntries = React.useMemo(() => {
    const r = stabilizeEntries(flattenEntries(families), entryCacheRef.current);
    entryCacheRef.current = r.cache;
    return r.entries;
  }, [families]);

  // Delete immediately, no modal — surface an "Annuler" toast for 5s
  // so a mistaken swipe is reversible. Mirrors the legacy bar-app UX
  // and avoids a confirmation dialog stalling the swipe gesture.
  const onDeleteEntry = React.useCallback(async entry => {
    try {
      const row = await deleteDrinkWithSnapshot(entry.id);
      Toast.show(t('boissonSupprimee'), {
        undo: async () => {
          try {
            await restoreDrinks([row]);
            Toast.show(t('suppressionAnnulee'));
          } catch (err) {
            console.warn('AlcoNote: restoreDrinks failed', err);
            Toast.show(t('erreurLorsDeLAnnulation'));
          }
        }
      });
    } catch (err) {
      console.warn('AlcoNote: deleteDrinkWithSnapshot failed', err);
      Toast.show(t('erreurLorsDeLaSuppression'));
    }
  }, []);

  // Sessions : moteur UNIQUE via le cache partagé avec Stats, le bandeau du
  // lendemain et la page d'une session (mêmes objets, aucun recalcul).
  const {
    drinks
  } = useDrinks();
  const settings = useSettings();
  const {
    weight,
    gender
  } = widmarkParams(settings);
  const bacOpts = useBacOpts();
  const sessions = React.useMemo(() => allowSessions ? cachedBACSessions(drinks, weight, gender, bacOpts) : [], [allowSessions, drinks, weight, gender, bacOpts]);
  const sessionIndex = React.useMemo(() => sessionIndexByDrinkId(sessions), [sessions]);
  const daySessions = React.useMemo(() => sessionsByDay(sessions), [sessions]);
  const names = useSessionNames();
  const {
    people
  } = usePeople();
  // Re-rendu pile au retour à 0 de la session en cours (« en cours »).
  const now = useSessionEndTick(sessions);
  // Recherche : le NOM de la session et les personnes présentes s'ajoutent aux
  // mots cherchables de chaque boisson (« anniv » → toute la session).
  const extraWords = React.useMemo(() => {
    const byUid = peopleByUid(people);
    const cache = new Map();
    return e => {
      const sess = sessionIndex.get(e.id);
      if (!sess) return null;
      if (!cache.has(sess.id)) {
        cache.set(sess.id, searchTokens([resolveSessionName(sess, names) || '', ...companionNames(sessionCompanionUids(sess), byUid)].join(' ')));
      }
      return cache.get(sess.id);
    };
  }, [sessionIndex, names, people]);

  // Recherche tolérante (casse, accents, fautes, multi-mots, catégorie, lieu —
  // cf. filterHistoryEntries, data.jsx) puis groupement, mémoïsés : chaque
  // jour garde sa référence tant que rien ne bouge → JournalDay (React.memo)
  // saute son rendu.
  const allDays = React.useMemo(() => groupEntriesByDay(allEntries), [allEntries]);
  const sums = React.useMemo(() => historyMonthSums(drinks, sessions), [drinks, sessions]);
  // Calendrier de la vue Sessions : seulement les boissons d'une session (pas
  // celles décochées dans leur fiche, que seul le Journal montre).
  const calDays = React.useMemo(() => calOpen && bySession ? groupEntriesByDay(allEntries.filter(e => sessionIndex.has(e.id))) : allDays, [calOpen, bySession, allEntries, sessionIndex, allDays]);
  const filtered = React.useMemo(() => filterHistoryEntries(allEntries, {
    query: deferredQuery,
    extraWords
  }), [allEntries, deferredQuery, extraWords]);
  const active = !!deferredQuery.trim();
  // Événements (repas, vomis) mêlés aux boissons, par jour — hors recherche
  // (ils n'ont ni catégorie ni nom à chercher).
  const {
    events
  } = useEvents();
  const eventsByDay = React.useMemo(() => active || bySession ? null : groupEventsByDay(events), [events, active, bySession]);
  // [{ key, month, … }] : jours, ou sessions qui ont au moins une boisson trouvée.
  const groups = React.useMemo(() => {
    if (bySession) {
      const hit = new Set(filtered.entries.map(e => sessionIndex.get(e.id)));
      return sessions.filter(s => hit.has(s)).reverse().map(s => ({
        key: s.id,
        month: localDate(new Date(s.startTs)).slice(0, 7),
        session: s
      }));
    }
    // Un vomi à 1 h du matin tombe souvent un jour sans boisson : ce jour existe aussi.
    const drunk = new Set(allDays.map(d => d.day));
    const days = active ? groupEntriesByDay(filtered.entries) : [...allDays, ...[...eventsByDay.keys()].filter(d => !drunk.has(d)).map(day => ({
      day,
      entries: []
    }))].sort((a, b) => b.day.localeCompare(a.day));
    const g = stabilizeDayGroups(days, dayCacheRef.current);
    dayCacheRef.current = g.byDay;
    return g.groups.map(d => ({
      key: d.day,
      month: d.day.slice(0, 7),
      day: d
    }));
  }, [filtered, bySession, sessions, sessionIndex, active, allDays, eventsByDay]);
  const groupCount = groups.length;

  // Recherche ou vue changée → on repart des premiers groupes, en haut.
  React.useLayoutEffect(() => {
    setVisibleCount(HIST_INITIAL_DAYS);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [deferredQuery, bySession]);

  // Jour touché dans le calendrier : sa carte arrive en haut de l'écran.
  // shortcut: monte tous les groupes plus récents qu'elle, à fenêtrer si
  // quelqu'un remonte souvent de plusieurs années.
  const selKey = sel && (bySession ? sel.sid : sel.day);
  const scrollTo = React.useRef(null);
  React.useLayoutEffect(() => {
    if (!scrollTo.current || active) return;
    const i = groups.findIndex(g => g.key === scrollTo.current);
    const el = i >= 0 && [...scrollRef.current.querySelectorAll('[data-hist-key]')].find(x => x.dataset.histKey === scrollTo.current);
    if (i >= 0 && !el) {
      setVisibleCount(c => Math.max(c, i + HIST_PAGE_DAYS));
      return;
    }
    scrollTo.current = null;
    if (!el) return;
    setVisibleCount(c => Math.max(c, i + HIST_PAGE_DAYS));
    const align = () => {
      scrollRef.current.scrollTop = el.offsetTop - 8;
    };
    align();
    // Les cartes voisines, montées à une hauteur estimée (content-visibility),
    // prennent leur vraie taille à la frame suivante : on recale.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (el.isConnected) align();
    }));
  }, [sel, active, groups, visibleCount]);
  const pickDay = day => {
    const s = daySessions.get(day);
    // Milieu d'une session, sans boisson ce jour-là : le jour où elle commence.
    const jour = allDays.some(g => g.day === day) || !s ? day : localDate(new Date(s.startTs));
    scrollTo.current = bySession ? s && s.id : jour;
    setSel({
      day: jour,
      sid: s ? s.id : null
    });
    setCalOpen(false);
    setSearching(false);
    setQuery('');
  };

  // flushSync : le champ existe (et a le curseur) avant la fin du tap, seule
  // façon d'ouvrir le clavier d'un iPhone dans la foulée.
  const toggleSearch = () => ReactDOM.flushSync(() => {
    setSearching(!searching);
    setQuery('');
    setCalOpen(false);
    setSel(null);
  });

  // Extension au défilement. L'observer est recréé à chaque extension :
  // observe() livre toujours un premier état, donc si la sentinelle est
  // ENCORE dans la marge, on enchaîne un paquet de plus sans attendre un
  // nouveau défilement.
  const hasMore = visibleCount < groupCount;
  React.useEffect(() => {
    if (!hasMore) return;
    const root = scrollRef.current,
      target = sentinelRef.current;
    if (typeof window.IntersectionObserver === 'function' && root && target) {
      const io = new window.IntersectionObserver(items => {
        // Transition : le rendu du paquet est découpé et interruptible —
        // le défilement en cours ne saccade pas pendant le montage.
        if (items.some(it => it.isIntersecting)) {
          React.startTransition(() => setVisibleCount(c => Math.min(groupCount, c + HIST_PAGE_DAYS)));
        }
      }, {
        root,
        rootMargin: `0px 0px ${HIST_PREFETCH_PX}px 0px`
      });
      io.observe(target);
      return () => io.disconnect();
    }
    // Repli sans IntersectionObserver : extension progressive en idle.
    const ric = typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback : null;
    const grow = () => setVisibleCount(c => Math.min(groupCount, c + HIST_PAGE_DAYS));
    const h = ric ? ric(grow, {
      timeout: 500
    }) : setTimeout(grow, 80);
    return () => {
      if (ric && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(h);else clearTimeout(h);
    };
  }, [hasMore, visibleCount, groupCount]);
  const toolButton = (icon, label, on, onClick) => /*#__PURE__*/React.createElement("button", {
    type: "button",
    "aria-label": label,
    "aria-pressed": on,
    onClick: onClick,
    style: {
      width: 44,
      minHeight: 44,
      borderRadius: 12,
      padding: 0,
      flexShrink: 0,
      cursor: 'pointer',
      fontFamily: 'inherit',
      display: 'grid',
      placeItems: 'center',
      background: on ? T.ink : T.surface2,
      border: `1px solid ${on ? T.ink : T.rule}`,
      color: on ? T.bg : T.ink2
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: icon,
    size: 17
  }));
  const canAdd = readOnly ? null : onDirectAdd;
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      height: '100%'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 8,
      padding: '4px 18px 12px',
      justifyContent: 'flex-end'
    }
  }, allowSessions && /*#__PURE__*/React.createElement(Segmented, {
    ariaLabel: t('affichageDeLHistorique'),
    value: bySession ? 'session' : 'day',
    onChange: setMode,
    style: {
      flex: 1
    },
    options: [{
      id: 'session',
      label: t('sessions')
    }, {
      id: 'day',
      label: t('journal')
    }]
  }), toolButton(Ic.search, t('rechercher'), searching, toggleSearch), toolButton(Ic.cal, t('calendrier'), calOpen, () => {
    setCalOpen(!calOpen);
    setSearching(false);
    setQuery('');
  })), searching && /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '0 18px 12px'
    }
  }, /*#__PURE__*/React.createElement(SearchInput, {
    autoFocus: true,
    value: query,
    onChange: setQuery,
    placeholder: readOnly ? t('rechercherDansLHistorique') : t('boissonSessionOuAmi')
  })), calOpen && /*#__PURE__*/React.createElement(HistoryCalendar, {
    days: calDays,
    daySessions: daySessions,
    sums: sums,
    sel: sel,
    onPick: pickDay
  }), /*#__PURE__*/React.createElement("div", {
    ref: scrollRef,
    "data-tab-scroll": true,
    style: {
      flex: 1,
      overflow: 'auto',
      position: 'relative',
      // Place pour amener en haut même le dernier jour choisi.
      padding: `0 18px ${sel ? '70vh' : '22px'}`
    }
  }, filtered.approx && groupCount > 0 && /*#__PURE__*/React.createElement("div", {
    role: "status",
    style: {
      color: T.muted,
      fontSize: 12,
      fontFamily: fontSerif,
      fontStyle: 'italic',
      padding: '0 2px 6px'
    }
  }, t('aucuneCorrespondanceExacteResultatsA', {
    q: deferredQuery.trim()
  })), groupCount === 0 && /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 13,
      padding: '60px 0',
      textAlign: 'center'
    }
  }, active ? t('aucunResultatPour2', {
    v: deferredQuery.trim()
  }) : t('aucuneEntreeTrouvee')), groups.slice(0, visibleCount).map((g, i) => /*#__PURE__*/React.createElement(React.Fragment, {
    key: g.key
  }, (i === 0 || groups[i - 1].month !== g.month) && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: 12,
      padding: `${i ? 14 : 0}px 0 10px`
    }
  }, /*#__PURE__*/React.createElement("h2", {
    style: {
      margin: 0,
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontWeight: 400,
      fontSize: 22,
      letterSpacing: -0.3,
      lineHeight: 1.1,
      color: T.ink
    }
  }, monthTitle(g.month)), /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: fontNum,
      fontSize: 11,
      color: T.ink2
    }
  }, active ? i === 0 ? tn('nResultats', bySession ? groupCount : filtered.entries.length) : '' : monthSumsLabel(sums.get(g.month)))), g.session ? /*#__PURE__*/React.createElement(SessionCard, {
    session: g.session,
    name: readOnly ? null : resolveSessionName(g.session, names),
    ongoing: isSessionOngoing(g.session, now),
    selected: g.key === selKey,
    onOpen: openSession,
    onEdit: readOnly ? null : startEditSession,
    index: i
  }) : /*#__PURE__*/React.createElement(JournalDay, {
    group: g.day,
    sessionIndex: sessionIndex,
    names: readOnly ? null : names,
    events: eventsByDay ? eventsByDay.get(g.key) : null,
    selected: g.key === selKey,
    readOnly: readOnly,
    onOpenSession: openSession,
    onOpenEntry: readOnly ? null : setEditEntry,
    onDirectAdd: canAdd,
    onDelete: readOnly ? null : onDeleteEntry,
    index: i
  }))), hasMore && /*#__PURE__*/React.createElement("div", {
    ref: sentinelRef,
    "aria-hidden": "true",
    style: {
      height: 1
    }
  })), editEntry && /*#__PURE__*/React.createElement(EditEntrySheet, {
    key: editEntry.id,
    entry: editEntry,
    onClose: () => setEditEntry(null)
  }), editSession && /*#__PURE__*/React.createElement(EditSessionSheet, {
    key: editSession.session.id,
    session: editSession.session,
    name: editSession.name,
    onClose: () => setEditSession(null)
  }), openSessionId && /*#__PURE__*/React.createElement(SessionStatsPortal, {
    key: openSessionId,
    sessionId: openSessionId,
    canEdit: !readOnly,
    onDirectAdd: canAdd,
    hideMap: readOnly,
    hidePrice: readOnly,
    onClose: () => setOpenSessionId(null)
  }));
}

// ── Calendrier ────────────────────────────────────────────────────
// Un mois : un point par boisson (couleur de sa catégorie), les jours d'une
// même session reliés. Toucher un jour ferme le calendrier et amène sa carte
// en haut de la liste (`onPick`).
const CALENDAR_DOTS = 6;
function HistoryCalendar({
  days,
  daySessions,
  sums,
  sel,
  onPick
}) {
  useCatPalette();
  const today = localDate(new Date());
  const [ym, setYm] = React.useState((sel ? sel.day : today).slice(0, 7));
  const byDay = React.useMemo(() => new Map(days.map(g => [g.day, g.entries])), [days]);
  const [y, m] = ym.split('-').map(Number);
  const shift = n => setYm(localDate(new Date(y, m - 1 + n, 1)).slice(0, 7));
  const dayAt = i => localDate(new Date(y, m - 1, i));
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // lundi d'abord
  const nav = (label, icon, n, disabled) => /*#__PURE__*/React.createElement("button", {
    type: "button",
    "aria-label": label,
    disabled: disabled,
    onClick: () => shift(n),
    style: {
      ...ghostButton,
      width: 44,
      height: 40,
      display: 'grid',
      placeItems: 'center',
      color: T.ink,
      opacity: disabled ? 0.25 : 1,
      cursor: disabled ? 'default' : 'pointer'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: icon,
    size: 16
  }));
  return /*#__PURE__*/React.createElement("div", {
    role: "group",
    "aria-label": t('calendrier'),
    style: {
      padding: '0 18px 12px',
      borderBottom: `1px solid ${T.rule}`,
      marginBottom: 12
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between'
    }
  }, nav(t('moisPrecedent'), Ic.chevL, -1, false), /*#__PURE__*/React.createElement("div", {
    "aria-live": "polite",
    style: {
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: 22,
      letterSpacing: -0.3,
      color: T.ink
    }
  }, monthTitle(ym, true)), nav(t('moisSuivant'), Ic.chevR, 1, ym >= today.slice(0, 7))), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
      rowGap: 2
    }
  }, [1, 2, 3, 4, 5, 6, 0].map(d => /*#__PURE__*/React.createElement("div", {
    key: d,
    "aria-hidden": "true",
    style: {
      textAlign: 'center',
      fontSize: 10,
      fontWeight: 500,
      color: T.muted,
      textTransform: 'uppercase',
      padding: '4px 0'
    }
  }, FR_DAYS_SHORT[d].charAt(0))), Array.from({
    length: new Date(y, m, 0).getDate()
  }, (_, k) => {
    const day = dayAt(k + 1),
      col = (lead + k) % 7;
    const s = daySessions.get(day),
      entries = byDay.get(day) || [];
    const on = !!s || entries.length > 0;
    const picked = !!sel && (s ? s.id === sel.sid : day === sel.day);
    // Même session la veille / le lendemain, sur la même semaine : bloc continu.
    const from = !!s && col > 0 && k > 0 && daySessions.get(dayAt(k)) === s;
    const to = !!s && col < 6 && daySessions.get(dayAt(k + 2)) === s && dayAt(k + 2).startsWith(ym);
    const rL = from ? 0 : 12,
      rR = to ? 0 : 12,
      ring = `2px solid ${picked ? T.ink : 'transparent'}`;
    return /*#__PURE__*/React.createElement("button", {
      key: day,
      type: "button",
      disabled: !on,
      onClick: () => onPick(day),
      "aria-label": `${fmtDayHeader(new Date(y, m - 1, k + 1))}${entries.length ? `, ${tn('nVerres', entries.length)}` : ''}`,
      style: {
        gridColumnStart: k === 0 ? lead + 1 : undefined,
        boxSizing: 'border-box',
        minWidth: 0,
        height: 44,
        padding: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        fontFamily: fontNum,
        fontSize: 13,
        cursor: on ? 'pointer' : 'default',
        background: on ? T.surface2 : 'transparent',
        borderRadius: `${rL}px ${rR}px ${rR}px ${rL}px`,
        borderTop: ring,
        borderBottom: ring,
        borderLeft: from ? 'none' : ring,
        borderRight: to ? 'none' : ring,
        marginLeft: from ? 0 : 2,
        marginRight: to ? 0 : 2,
        color: day === today ? T.accent : day > today ? T.muted : on ? T.ink : T.ink2,
        fontWeight: on || day === today ? 600 : 400
      }
    }, k + 1, /*#__PURE__*/React.createElement("span", {
      "aria-hidden": "true",
      style: {
        display: 'flex',
        gap: 2,
        height: 5
      }
    }, entries.slice(0, CALENDAR_DOTS).map(e => /*#__PURE__*/React.createElement("span", {
      key: e.id,
      style: {
        width: 5,
        height: 5,
        borderRadius: 99,
        background: catColor(e.family.category, 70)
      }
    })).reverse()));
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      textAlign: 'center',
      fontFamily: fontNum,
      fontSize: 11,
      color: T.ink2,
      marginTop: 10,
      minHeight: 14
    }
  }, monthSumsLabel(sums.get(ym))));
}

// ── Journal : un jour ─────────────────────────────────────────────
// Boissons et événements dans l'ordre où ils sont arrivés ; l'en-tête reste en
// haut pendant qu'on fait défiler le jour et mène à la session.
const JournalDay = React.memo(function JournalDay({
  group,
  sessionIndex,
  names,
  events = null,
  selected = false,
  readOnly = false,
  onOpenSession,
  onOpenEntry,
  onDirectAdd,
  onDelete,
  index = 0
}) {
  useTheme(); // repaint sur bascule de thème malgré React.memo (cf. shared.jsx)
  useLang(); // idem pour la langue (I18N muté en place)
  const reduced = useReducedMotion();
  const d = new Date(group.day + 'T12:00');
  const dayName = `${FR_DAYS_LONG[d.getDay()]} ${d.getDate()}`;
  const items = mergeTimeline(group.entries, events).reverse();
  const sessions = [...new Set(group.entries.map(e => sessionIndex.get(e.id)).filter(Boolean))].reverse();
  return /*#__PURE__*/React.createElement("section", {
    "data-hist-key": group.day,
    "aria-label": dayName,
    style: {
      margin: '0 -11px 10px',
      padding: '0 10px 2px',
      borderRadius: 16,
      border: `1px solid ${selected ? T.ink : 'transparent'}`,
      // Jours hors écran : le navigateur saute leur layout/paint (y compris
      // au retour sur l'onglet) ; `auto` mémorise la hauteur réelle une fois
      // rendue → pas de saut de défilement.
      contentVisibility: 'auto',
      containIntrinsicSize: `auto ${46 + 45 * items.length}px`,
      ...staggerStyle(index, {
        reduced
      })
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'sticky',
      top: 0,
      zIndex: 2,
      background: T.bg,
      minHeight: 44,
      borderRadius: selected ? 16 : 0,
      // épouse le contour ; sinon les lignes passeraient dans les coins
      display: 'flex',
      alignItems: 'center',
      gap: 12
    }
  }, /*#__PURE__*/React.createElement("h3", {
    style: {
      margin: 0,
      flex: '1 0 auto',
      fontSize: 14,
      fontWeight: 500,
      letterSpacing: -0.1,
      color: T.ink
    }
  }, dayName), sessions.map(s => {
    const name = names && resolveSessionName(s, names);
    const label = name || (sessions.length > 1 ? `${t('session3')} ${localTime(new Date(s.startTs))}` : t('session3'));
    return /*#__PURE__*/React.createElement("button", {
      key: s.id,
      type: "button",
      onClick: () => onOpenSession(s),
      "aria-label": t('statistiquesDeLaSession2', {
        title: sessionTitle(s, name),
        sub: sessionTimeRange(s)
      }),
      style: {
        ...ghostButton,
        minHeight: 44,
        minWidth: 0,
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        color: T.ink2,
        fontFamily: fontSerif,
        fontStyle: 'italic',
        fontSize: 16,
        letterSpacing: -0.2
      }
    }, /*#__PURE__*/React.createElement("span", {
      style: {
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap'
      }
    }, label), /*#__PURE__*/React.createElement("span", {
      style: {
        display: 'flex',
        flexShrink: 0
      }
    }, /*#__PURE__*/React.createElement(SvgIcon, {
      icon: Ic.chevR,
      size: 12
    })));
  })), items.map(it => it.kind === 'drink' ? /*#__PURE__*/React.createElement(EntryRow, {
    key: it.entry.id,
    entry: it.entry,
    onOpenEntry: onOpenEntry,
    onDirectAdd: onDirectAdd,
    onDelete: onDelete
  }) : /*#__PURE__*/React.createElement(EventRow, {
    key: 'ev' + it.event.id,
    event: it.event,
    readOnly: readOnly
  })));
});

// Une ligne « heure · repère · nom · détail · + » : boisson du Journal, boisson
// de la page d'une session, événement.
const LINE_STYLE = {
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  minHeight: 44,
  width: '100%',
  textAlign: 'left'
};
function TimeLine({
  time,
  timeWidth = 36,
  mark,
  name,
  soft = false,
  meta,
  note,
  onOpen,
  openLabel,
  onAdd,
  addLabel
}) {
  const Tag = onOpen ? 'button' : 'div';
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center'
    }
  }, /*#__PURE__*/React.createElement(Tag, _extends({}, onOpen ? {
    type: 'button',
    onClick: onOpen,
    'aria-label': openLabel
  } : null, {
    style: {
      ...(onOpen ? ghostButton : null),
      ...LINE_STYLE,
      flex: 1,
      minWidth: 0
    }
  }), /*#__PURE__*/React.createElement("span", {
    style: {
      width: timeWidth,
      flexShrink: 0,
      fontFamily: fontNum,
      fontSize: 11,
      color: T.ink2,
      whiteSpace: 'nowrap'
    }
  }, time), /*#__PURE__*/React.createElement("span", {
    "aria-hidden": "true",
    style: {
      width: 12,
      flexShrink: 0,
      display: 'grid',
      placeItems: 'center',
      color: T.ink2
    }
  }, mark), /*#__PURE__*/React.createElement("span", {
    style: {
      flex: 1,
      minWidth: 0,
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      columnGap: 12
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      flex: '1 1 96px',
      minWidth: 0,
      fontSize: 14,
      fontWeight: soft ? 400 : 500,
      letterSpacing: -0.1,
      color: soft ? T.ink2 : T.ink,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, name), meta && /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: fontNum,
      fontSize: 11,
      color: T.ink2
    }
  }, meta), note && /*#__PURE__*/React.createElement("span", {
    style: {
      flexBasis: '100%',
      color: T.muted,
      fontSize: 11
    }
  }, note))), onAdd && /*#__PURE__*/React.createElement(QuickAddButton, {
    size: 30,
    touch: true,
    onAdd: onAdd,
    label: addLabel
  }));
}
const drinkMark = category => /*#__PURE__*/React.createElement("span", {
  style: {
    width: 8,
    height: 8,
    borderRadius: 99,
    background: catColor(category, 70)
  }
});

// Balayage-suppression sous une ligne (`onDelete` absent = lecture seule).
function SwipeRow({
  onDelete,
  children
}) {
  const swipe = useSwipeToDelete(onDelete);
  return /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'relative',
      overflow: 'hidden',
      borderTop: `1px solid ${T.rule}`
    }
  }, onDelete && /*#__PURE__*/React.createElement("div", {
    onClick: onDelete,
    style: {
      position: 'absolute',
      inset: 0,
      background: T.dangerBg,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'flex-end',
      paddingRight: 18,
      color: T.dangerBtnInk,
      fontSize: 12,
      fontWeight: 500,
      gap: 8,
      cursor: 'pointer'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.trash,
    size: 15
  }), /*#__PURE__*/React.createElement("span", null, t('supprimer'))), /*#__PURE__*/React.createElement("div", _extends({}, onDelete ? swipe.handlers : null, {
    style: {
      position: 'relative',
      background: T.bg,
      touchAction: 'pan-y'
    }
  }), children));
}
const EntryRow = React.memo(function EntryRow({
  entry: e,
  onOpenEntry,
  onDirectAdd,
  onDelete
}) {
  useTheme(); // repaint sur bascule de thème malgré React.memo (cf. shared.jsx)
  useLang(); // idem pour la langue (I18N muté en place)
  useCatPalette(); // idem pour la teinte de catégorie
  const f = e.family;
  return /*#__PURE__*/React.createElement(SwipeRow, {
    onDelete: onDelete ? () => onDelete(e) : null
  }, /*#__PURE__*/React.createElement(TimeLine, {
    time: e.ts.slice(11, 16),
    mark: drinkMark(f.category),
    name: f.name,
    meta: /*#__PURE__*/React.createElement(React.Fragment, null, variantLabel(f, true), e.raw && e.raw.endedAt === null && ` ${t('enCours4')}`),
    onOpen: onOpenEntry ? () => onOpenEntry(e) : null,
    openLabel: t('modifier4', {
      name: f.name,
      quantity: f.quantity,
      unit: f.unit,
      alcohol: f.alcohol,
      v: e.place ? `, ${e.place}` : ''
    }),
    onAdd: onDirectAdd ? () => onDirectAdd(f) : null,
    addLabel: t('ajouterANouveau2', {
      name: f.name
    })
  }));
});

// ── Événements dans l'Historique (cahier des charges v4 § 3.3) ──────

// Événements groupés par jour local, chacun avec sa clé `ts` locale (même
// format que les entrées). Helper pur.
function groupEventsByDay(events) {
  const byDay = new Map();
  for (const ev of events || []) {
    const ms = eventTs(ev);
    if (!Number.isFinite(ms) || !EVENT_TYPES[ev.type]) continue;
    const d = new Date(ms),
      day = localDate(d);
    const ts = `${day}T${localTime(d)}`;
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push({
      ...ev,
      ts
    });
  }
  return byDay;
}

// Boissons + événements triés par heure décroissante (comme les entrées).
// → [{ kind: 'drink', entry } | { kind: 'event', event }]. Helper pur.
function mergeTimeline(entries, events) {
  const out = (entries || []).map(e => ({
    kind: 'drink',
    entry: e,
    ts: e.ts
  }));
  for (const ev of events || []) out.push({
    kind: 'event',
    event: ev,
    ts: ev.ts
  });
  return events && events.length ? out.sort((a, b) => b.ts.localeCompare(a.ts)) : out;
}

// Ligne d'un événement : tap = modifier, balayage = supprimer (annulable),
// comme une boisson.
const EventRow = React.memo(function EventRow({
  event: ev,
  readOnly = false
}) {
  useTheme();
  useLang(); // idem pour la langue (I18N muté en place)
  const calib = useCalibration();
  const meta = EVENT_TYPES[ev.type] || EVENT_TYPES.meal;
  const time = localTime(new Date(eventTs(ev)));
  // Mesure d'éthylotest : valeur + motif du rejet éventuel (cahier v4 § 5.2).
  const breath = ev.type === 'breath' ? breathRowNote(ev, calib) : null;
  const remove = async () => {
    try {
      const row = await deleteEvent(ev.id);
      Toast.show(t('supprime2', {
        label: meta.label
      }), row ? {
        undo: () => addEvent(row)
      } : undefined);
    } catch (e) {
      Toast.show(t('erreurLorsDeLaSuppression'));
    }
  };
  return /*#__PURE__*/React.createElement(SwipeRow, {
    onDelete: readOnly ? null : remove
  }, /*#__PURE__*/React.createElement(TimeLine, {
    soft: true,
    time: time,
    name: breath ? `${meta.label} · ${breath.value}` : meta.label,
    note: breath && breath.note,
    mark: /*#__PURE__*/React.createElement("span", {
      style: {
        display: 'flex',
        color: ev.type === 'vomit' ? T.accent2 : undefined
      }
    }, /*#__PURE__*/React.createElement(SvgIcon, {
      icon: meta.icon,
      size: 12
    })),
    onOpen: readOnly ? null : () => EventEditor.open(ev),
    openLabel: t('modifierDe', {
      v: meta.label.toLowerCase(),
      localTime: time
    })
  }));
});

// Libellé d'une mesure dans l'Historique : { value, note } (helper pur).
function breathRowNote(ev, calib) {
  const p = (calib && calib.points || []).find(x => x.event.id === ev.id);
  const note = !p ? null : p.ok ? t('retenuePourLaCalibration') : t('nonRetenue', {
    reason: p.reason
  });
  return {
    value: fmtBreath(ev.value, ev.unit),
    note
  };
}

// Balayage vers la gauche = suppression. Contrôleur 100 % IMPÉRATIF : la
// ligne suit le doigt en écrivant son transform directement dans le style —
// aucun state React, donc aucun re-rendu de la ligne par pointermove (avant :
// un rendu par événement, plus un à CHAQUE pointerdown, même pour un simple
// tap ou un défilement).
//   • suivi 1:1 vers la gauche, résistance élastique vers la droite ;
//   • décision au LÂCHER sur la position OU l'élan (`swipeShouldCommit`) :
//     un petit coup sec supprime, comme dans une liste native ;
//   • un tick haptique quand le doigt franchit le seuil (Android) ;
//   • suppression : la ligne FINIT sa course hors écran puis se replie en
//     hauteur — elle ne revient plus en place avant de disparaître.
// `onClickCapture` avale le clic fantôme qui suit un vrai balayage, pour ne
// jamais ouvrir la fiche d'édition sous le doigt.
// SWIPE / swipeShouldCommit : helpers purs dans shared.jsx (testés).
function useSwipeToDelete(onAction, actionThreshold = 64, tapSlop = 10) {
  const g = React.useRef(null); // geste en cours
  const swipedRef = React.useRef(false); // vrai balayage (≠ tap) → avale le clic
  const actionRef = React.useRef(onAction);
  actionRef.current = onAction;
  const handlers = React.useMemo(() => {
    const noMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const restore = el => {
      el.style.transition = '';
      el.style.transform = '';
      const row = el.parentElement;
      if (row) {
        row.style.transition = '';
        row.style.height = '';
        row.style.opacity = '';
      }
    };
    const snapBack = el => {
      if (noMotion()) {
        restore(el);
        return;
      }
      el.style.transition = `transform ${MOTION.base}ms ${MOTION.easeOut}`;
      el.style.transform = 'translate3d(0, 0, 0)';
    };
    const commit = async el => {
      const run = async () => {
        try {
          await (actionRef.current && actionRef.current());
        } catch (err) {/* signalé par l'appelant */}
        // Succès : la ligne est démontée par le re-rendu de la liste. Si elle
        // est toujours là (suppression échouée), on la remet en place.
        setTimeout(() => {
          if (el.isConnected) restore(el);
        }, 500);
      };
      if (noMotion()) {
        run();
        return;
      }
      el.style.transition = `transform ${MOTION.fast}ms ${MOTION.easeIn}`;
      el.style.transform = 'translate3d(-100%, 0, 0)';
      const row = el.parentElement;
      setTimeout(() => {
        if (row && el.isConnected) {
          row.style.height = `${row.getBoundingClientRect().height}px`;
          void row.offsetHeight; // fige la hauteur de départ avant la transition
          row.style.transition = `height ${MOTION.fast}ms ${MOTION.ease}, opacity ${MOTION.fast}ms ${MOTION.ease}`;
          row.style.height = '0px';
          row.style.opacity = '0';
        }
        setTimeout(run, MOTION.fast);
      }, MOTION.fast);
    };
    const end = (e, cancelled) => {
      const cur = g.current;
      g.current = null;
      if (!cur || cur.lock !== 'h') return;
      const el = cur.el;
      try {
        el.releasePointerCapture && el.releasePointerCapture(e.pointerId);
      } catch {}
      const a = cur.samples[0],
        b = cur.samples[cur.samples.length - 1];
      const dt = a && b ? b.t - a.t : 0;
      const velocity = dt > 0 ? (b.x - a.x) / dt * 1000 : 0;
      if (!cancelled && swipeShouldCommit({
        offset: cur.offset,
        velocity,
        threshold: actionThreshold
      })) commit(el);else snapBack(el);
    };
    return {
      onPointerDown: e => {
        // La capture du pointeur est différée jusqu'au verrou horizontal :
        // un simple tap (« + », édition) ne capture jamais, son clic passe.
        g.current = {
          x: e.clientX,
          y: e.clientY,
          lock: null,
          offset: 0,
          armed: false,
          samples: [],
          el: e.currentTarget
        };
        swipedRef.current = false;
      },
      onPointerMove: e => {
        const cur = g.current;
        if (!cur) return;
        const dx = e.clientX - cur.x,
          dy = e.clientY - cur.y;
        if (!cur.lock) {
          if (Math.abs(dx) < SWIPE.slop && Math.abs(dy) < SWIPE.slop) return;
          cur.lock = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
          if (cur.lock === 'h') {
            try {
              cur.el.setPointerCapture && cur.el.setPointerCapture(e.pointerId);
            } catch {}
            cur.el.style.transition = 'none';
            cur.width = cur.el.getBoundingClientRect().width || 1;
          }
        }
        if (cur.lock !== 'h') return;
        if (Math.abs(dx) > tapSlop) swipedRef.current = true;
        // Gauche : 1:1. Droite : rien à révéler → résistance élastique.
        cur.offset = dx <= 0 ? Math.max(dx, -cur.width) : rubberBand(dx, cur.width, 0.25);
        const now = e.timeStamp || Date.now();
        cur.samples.push({
          t: now,
          x: dx
        });
        while (cur.samples.length > 2 && now - cur.samples[0].t > 100) cur.samples.shift();
        cur.el.style.transform = `translate3d(${cur.offset}px, 0, 0)`;
        const armed = cur.offset <= -actionThreshold;
        if (armed !== cur.armed) {
          cur.armed = armed;
          if (armed) haptic();
        }
      },
      onPointerUp: e => end(e, false),
      onPointerCancel: e => end(e, true),
      onClickCapture: e => {
        if (swipedRef.current) {
          e.preventDefault();
          e.stopPropagation();
          swipedRef.current = false;
        }
      }
    };
  }, [actionThreshold, tapSlop]);
  return {
    handlers
  };
}
Object.assign(window, {
  breathRowNote,
  sessionsByDay,
  historyMonthSums,
  HistoryTab,
  HistoryCalendar,
  JournalDay,
  EntryRow,
  TimeLine,
  drinkMark,
  useSwipeToDelete,
  groupEventsByDay,
  mergeTimeline,
  EventRow
});