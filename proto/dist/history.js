/* AUTO-GENERATED from proto/history.jsx — do not edit by hand. */
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
// history.jsx — Tab 2: Historique (chronological list grouped by day, or by
// drinking session — cf. sessions.jsx)

const HIST_COLLAPSED_KEY = 'alconote.hist.collapsed';
// Mode d'affichage mémorisé : 'day' (par jour, défaut) | 'session'.
const HIST_MODE_KEY = 'alconote.hist.mode';
const HIST_MODES = [{
  id: 'day',
  get label() {
    return t('parJour');
  },
  icon: 'cal'
}, {
  id: 'session',
  get label() {
    return t('parSession');
  },
  icon: 'hourglass'
}];

// Clés localStorage « scopées » : l'historique d'un ami (storageScope
// 'friend:<id>') garde ses propres jours repliés / son mode, sans toucher aux
// miens. Scope vide = mes clés historiques, inchangées.
function _histKey(base, scope) {
  return scope ? `${base}.${scope}` : base;
}
function loadHistMode(scope = '') {
  try {
    return localStorage.getItem(_histKey(HIST_MODE_KEY, scope)) === 'session' ? t('session') : 'day';
  } catch {
    return 'day';
  }
}
function loadCollapsedDays(scope = '') {
  try {
    return new Set(JSON.parse(localStorage.getItem(_histKey(HIST_COLLAPSED_KEY, scope)) || '[]'));
  } catch {
    return new Set();
  }
}
function saveCollapsedDays(set, scope = '') {
  try {
    localStorage.setItem(_histKey(HIST_COLLAPSED_KEY, scope), JSON.stringify([...set]));
  } catch {}
}

// Rendu au défilement : on ne monte que les jours proches de l'écran. Les
// suivants arrivent par paquets quand la sentinelle de fin de liste approche
// du bas de la zone visible (IntersectionObserver, marge d'avance). Monter
// TOUT l'historique (ancien comportement : extension en idle jusqu'au bout)
// laissait des dizaines de milliers de nœuds dans le DOM → chaque retour sur
// l'onglet (display:none → flex) re-layoutait tout : plusieurs secondes sur
// téléphone.
const HIST_INITIAL_DAYS = 8;
const HIST_PAGE_DAYS = 12;
const HIST_PREFETCH_PX = 1200;

// `readOnly` (historique d'un ami, monté dans FriendStatsView sous ses
// contextes de données) : mêmes vues, recherche, filtres et sessions, mais
// aucune écriture — ni suppression (balayage), ni édition, ni ajout rapide,
// ni renommage de session. `allowSessions={false}` masque « Par session »
// (ami qui ne partage pas son BAC : pas de poids → pas de session inventée).
function HistoryTab({
  onOpenEntry,
  onDirectAdd,
  readOnly = false,
  storageScope = '',
  allowSessions = true
}) {
  const [query, setQuery] = React.useState('');
  const [filter, setFilter] = React.useState('all');
  const [collapsed, setCollapsed] = React.useState(() => loadCollapsedDays(storageScope));
  const [editEntry, setEditEntry] = React.useState(null);
  const [visibleCount, setVisibleCount] = React.useState(HIST_INITIAL_DAYS);
  const [modeState, setModeState] = React.useState(() => loadHistMode(storageScope));
  const mode = allowSessions ? modeState : 'day';
  const bySession = mode === 'session';
  const setMode = React.useCallback(m => {
    setModeState(m);
    try {
      localStorage.setItem(_histKey(HIST_MODE_KEY, storageScope), m);
    } catch {}
  }, [storageScope]);
  // Page de stats d'une session / sheet de renommage (mode « Par session »).
  const [openSessionId, setOpenSessionId] = React.useState(null);
  const [renameTarget, setRenameTarget] = React.useState(null);
  const openSession = React.useCallback(sess => setOpenSessionId(sess.id), []);
  const renameSession = React.useCallback((sess, name) => setRenameTarget({
    session: sess,
    name
  }), []);
  const scrollRef = React.useRef(null);
  const sentinelRef = React.useRef(null);
  // Frappe fluide : le champ se met à jour tout de suite, le filtrage de la
  // liste suit en priorité basse (interruptible par la frappe suivante).
  const deferredQuery = React.useDeferredValue(query);
  const {
    categories
  } = useCategories();
  // Pilules de filtre teintées par catégorie → abonnement palette
  // (repaint sur changement de couleur, cf. useCatPalette dans shared.jsx).
  useCatPalette();
  // Single shared families memo from the App-level FamiliesContext —
  // avoids re-building (drinks × ratings) per tab on every bump.
  const families = useFamilies();
  // Références stables d'un rendu à l'autre (cf. stabilizeEntries) : après
  // un ajout, seules les lignes réellement changées se re-rendent.
  const entryCacheRef = React.useRef(null);
  const dayCacheRef = React.useRef(null);
  const sessCacheRef = React.useRef(null);
  const allEntries = React.useMemo(() => {
    const r = stabilizeEntries(flattenEntries(families), entryCacheRef.current);
    entryCacheRef.current = r.cache;
    return r.entries;
  }, [families]);

  // Un filtre pointant une catégorie renommée/supprimée devient orphelin :
  // plus aucune pilule active et « Aucune entrée trouvée » sans explication.
  // On retombe sur « Tous » dès que la catégorie filtrée n'existe plus
  // (guard sur la liste chargée pour ne pas reset pendant le boot).
  React.useEffect(() => {
    if (filter !== 'all' && categories.length > 0 && !categories.some(c => canonicalCat(c.name) === canonicalCat(filter))) {
      setFilter('all');
    }
  }, [filter, categories]);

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
  const toggleDay = React.useCallback(day => {
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(day)) next.delete(day);else next.add(day);
      saveCollapsedDays(next, storageScope);
      return next;
    });
  }, [storageScope]);

  // Sessions (mode « Par session » uniquement) : moteur Widmark UNIQUE via le
  // cache partagé avec Stats et la page d'une session (même tableau de
  // boissons → mêmes objets, aucun recalcul). Rien n'est calculé en mode jour.
  const {
    drinks
  } = useDrinks();
  const settings = useSettings();
  const {
    weight,
    gender
  } = widmarkParams(settings);
  const bacOpts = useBacOpts();
  const sessions = React.useMemo(() => bySession ? cachedBACSessions(drinks, weight, gender, bacOpts) : null, [bySession, drinks, weight, gender, bacOpts]);
  const sessionIndex = React.useMemo(() => sessions ? sessionIndexByDrinkId(sessions) : null, [sessions]);
  const names = useSessionNames();
  // Re-rendu pile au retour à 0 de la session en cours (badge « En cours »).
  const tickNow = useSessionEndTick(sessions);
  const ongoingKey = sessions ? sessions.filter(x => isSessionOngoing(x, tickNow)).map(x => x.id).join('|') : '';
  // Recherche « Par session » : les mots du NOM de la session s'ajoutent aux
  // mots cherchables de chaque boisson (« anniv » → toute la session).
  const extraWords = React.useMemo(() => {
    if (!sessionIndex || names.size === 0) return null;
    const cache = new Map();
    return e => {
      const sess = sessionIndex.get(e.id);
      if (!sess) return null;
      let w = cache.get(sess.id);
      if (w === undefined) {
        const n = resolveSessionName(sess, names);
        w = n ? searchTokens(n) : null;
        cache.set(sess.id, w);
      }
      return w;
    };
  }, [sessionIndex, names]);

  // Filtre (catégorie canonique) + recherche tolérante (casse, accents,
  // fautes, multi-mots, lieu — cf. filterHistoryEntries, data.jsx) puis
  // groupement par jour OU par session, mémoïsés : chaque groupe garde sa
  // référence tant que données/filtre ne bougent pas → les DayGroup /
  // SessionGroup (React.memo) sautent leur rendu.
  const filtered = React.useMemo(() => filterHistoryEntries(allEntries, {
    query: deferredQuery,
    category: filter,
    extraWords: bySession ? extraWords : null
  }), [allEntries, filter, deferredQuery, bySession, extraWords]);
  const approx = filtered.approx;
  const dayGroups = React.useMemo(() => {
    if (bySession) return [];
    const g = stabilizeDayGroups(groupEntriesByDay(filtered.entries), dayCacheRef.current);
    dayCacheRef.current = g.byDay;
    return g.groups;
  }, [filtered, bySession]);
  const sessionGroups = React.useMemo(() => {
    if (!bySession) return [];
    const nowMs = Date.now();
    const raw = groupEntriesBySession(filtered.entries, sessions, sessionIndex).map(g => g.session ? {
      ...g,
      name: resolveSessionName(g.session, names),
      ongoing: isSessionOngoing(g.session, nowMs)
    } : {
      ...g,
      name: null,
      ongoing: false
    });
    const r = stabilizeSessionGroups(raw, sessCacheRef.current);
    sessCacheRef.current = r.byKey;
    return r.groups;
  }, [filtered, bySession, sessions, sessionIndex, names, ongoingKey]);
  const groupCount = bySession ? sessionGroups.length : dayGroups.length;
  // Événements (repas, vomis) mêlés aux boissons, par jour — seulement sans
  // filtre ni recherche (ils n'ont ni catégorie ni nom à chercher).
  const {
    events
  } = useEvents();
  const showEvents = filter === 'all' && !deferredQuery.trim();
  const eventsByDay = React.useMemo(() => showEvents ? groupEventsByDay(events) : null, [events, showEvents]);
  // Par session : événements de [début, fin] de chaque session (tableaux
  // stables tant que sessions et événements ne bougent pas → memo intact).
  const sessionEvents = React.useMemo(() => {
    const m = new Map();
    if (!showEvents || !sessions || !(events || []).length) return m;
    for (const sess of sessions) {
      const out = events.filter(ev => {
        const t = eventTs(ev);
        return t >= sess.startTs && t <= sess.endTs;
      });
      if (out.length) m.set(sess.id, out);
    }
    return m;
  }, [events, showEvents, sessions]);

  // Recherche/filtre changé → on repart des premiers jours, en haut de liste
  // (sinon on garderait une grande fenêtre déjà étendue sur un nouveau
  // résultat, ou une position de défilement au milieu de nulle part).
  React.useEffect(() => {
    setVisibleCount(HIST_INITIAL_DAYS);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [filter, deferredQuery, mode]);

  // Extension au défilement. L'observer est recréé à chaque extension :
  // observe() livre toujours un premier état, donc si la sentinelle est
  // ENCORE dans la marge (écran haut, jours repliés), on enchaîne un paquet
  // de plus sans attendre un nouveau défilement.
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
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      height: '100%'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '4px 18px 10px'
    }
  }, /*#__PURE__*/React.createElement(SearchInput, {
    value: query,
    onChange: setQuery,
    placeholder: bySession ? t('boissonLieuOuNomDe') : t('rechercherDansLHistorique')
  })), allowSessions && /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '0 18px 10px'
    }
  }, /*#__PURE__*/React.createElement("div", {
    role: "tablist",
    "aria-label": t('affichageDeLHistorique'),
    style: {
      display: 'flex',
      gap: 2,
      padding: 3,
      background: T.surface2,
      borderRadius: 12,
      border: `1px solid ${T.rule}`
    }
  }, HIST_MODES.map(m => {
    const on = mode === m.id;
    return /*#__PURE__*/React.createElement("button", {
      key: m.id,
      type: "button",
      role: "tab",
      "aria-selected": on,
      onClick: () => setMode(m.id),
      style: {
        flex: 1,
        padding: '6px 10px',
        borderRadius: 9,
        cursor: 'pointer',
        background: on ? T.accent : 'transparent',
        color: on ? T.accentInk : T.ink2,
        fontSize: 12,
        fontWeight: on ? 600 : 400,
        letterSpacing: -0.1,
        whiteSpace: 'nowrap',
        border: 'none',
        fontFamily: 'inherit',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        transition: 'background 0.18s ease, color 0.18s ease'
      }
    }, /*#__PURE__*/React.createElement(SvgIcon, {
      icon: Ic[m.icon],
      size: 13
    }), m.label);
  }))), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 8,
      padding: '2px 18px 14px',
      overflowX: 'auto',
      scrollbarWidth: 'none'
    }
  }, /*#__PURE__*/React.createElement(Pill, {
    active: filter === 'all',
    onClick: () => setFilter('all')
  }, t('tous')), categories.map(c => /*#__PURE__*/React.createElement(Pill, {
    key: c.id,
    active: filter === c.name,
    onClick: () => setFilter(c.name),
    color: catColor(c.name, 70)
  }, c.name))), /*#__PURE__*/React.createElement("div", {
    ref: scrollRef,
    "data-tab-scroll": true,
    style: {
      flex: 1,
      overflow: 'auto',
      padding: '0 18px 120px'
    }
  }, approx && groupCount > 0 && /*#__PURE__*/React.createElement("div", {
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
  }, deferredQuery.trim() ? t('aucunResultatPour2', {
    v: deferredQuery.trim()
  }) : t('aucuneEntreeTrouvee')), bySession ? sessionGroups.slice(0, visibleCount).map((g, i) => /*#__PURE__*/React.createElement(SessionGroup, {
    key: g.key,
    group: g,
    name: g.name,
    ongoing: g.ongoing,
    events: g.session ? sessionEvents.get(g.session.id) || null : null,
    readOnly: readOnly,
    onOpenSession: openSession,
    onRenameSession: readOnly ? null : renameSession,
    onOpenEntry: readOnly ? null : setEditEntry,
    onDirectAdd: readOnly ? null : onDirectAdd,
    onDelete: readOnly ? null : onDeleteEntry,
    index: i,
    first: i === 0
  })) : dayGroups.slice(0, visibleCount).map((g, i) => /*#__PURE__*/React.createElement(DayGroup, {
    key: g.day,
    day: g.day,
    entries: g.entries,
    totalCl: g.totalCl,
    events: eventsByDay ? eventsByDay.get(g.day) : null,
    readOnly: readOnly,
    isCollapsed: collapsed.has(g.day),
    onToggle: toggleDay,
    onOpenEntry: readOnly ? null : setEditEntry,
    onDirectAdd: readOnly ? null : onDirectAdd,
    onDelete: readOnly ? null : onDeleteEntry,
    index: i,
    first: i === 0
  })), hasMore && /*#__PURE__*/React.createElement("div", {
    ref: sentinelRef,
    "aria-hidden": "true",
    style: {
      height: 1
    }
  })), editEntry && !readOnly && /*#__PURE__*/React.createElement(EditEntrySheet, {
    key: editEntry.id,
    entry: editEntry,
    onClose: () => setEditEntry(null)
  }), renameTarget && !readOnly && /*#__PURE__*/React.createElement(RenameSessionSheet, {
    key: renameTarget.session.id,
    session: renameTarget.session,
    name: renameTarget.name,
    onClose: () => setRenameTarget(null)
  }), openSessionId && /*#__PURE__*/React.createElement(SessionStatsPortal, {
    key: openSessionId,
    sessionId: openSessionId,
    canEdit: !readOnly,
    hideMap: readOnly,
    hidePrice: readOnly,
    onClose: () => setOpenSessionId(null)
  }));
}
const DayGroup = React.memo(function DayGroup({
  day,
  entries,
  events = null,
  readOnly = false,
  totalCl = 0,
  isCollapsed,
  onToggle,
  onOpenEntry,
  onDirectAdd,
  onDelete,
  first,
  index = 0
}) {
  useTheme(); // repaint sur bascule de thème malgré React.memo (cf. shared.jsx)
  useLang(); // idem pour la langue (I18N muté en place)
  const reduced = useReducedMotion();
  const d = new Date(day + 'T00:00');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today - d) / 86400000);
  let rel = null;
  if (diff === 0) rel = t('aujourdHui');else if (diff === 1) rel = t('hier');else if (diff >= 2 && diff < 7) rel = t('ilYAJours', {
    diff: diff
  });
  return /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: first ? 4 : 14,
      marginBottom: 4,
      position: 'relative',
      // Jours hors écran : le navigateur saute leur layout/paint (y compris
      // au retour sur l'onglet) ; `auto` mémorise la hauteur réelle une fois
      // rendue → pas de saut de défilement.
      contentVisibility: 'auto',
      containIntrinsicSize: 'auto 180px',
      ...staggerStyle(index, {
        reduced
      })
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onToggle(day),
    "aria-expanded": !isCollapsed,
    "aria-label": t('boissonCl', {
      v: isCollapsed ? t('deplier') : t('replier'),
      dayHeader: fmtDayHeader(d),
      length: entries.length,
      v2: entries.length > 1 ? 's' : '',
      v3: totalCl.toFixed(0),
      v4: rel ? `, ${rel}` : ''
    }),
    style: {
      width: '100%',
      textAlign: 'left',
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      padding: '10px 12px',
      background: T.surface,
      borderTopLeftRadius: 12,
      borderTopRightRadius: 12,
      borderBottomLeftRadius: isCollapsed ? 12 : 0,
      borderBottomRightRadius: isCollapsed ? 12 : 0,
      borderTop: `1px solid ${T.rule}`,
      borderLeft: `1px solid ${T.rule}`,
      borderRight: `1px solid ${T.rule}`,
      borderBottom: isCollapsed ? `1px solid ${T.rule}` : 'none',
      cursor: 'pointer',
      position: 'relative',
      zIndex: 2,
      fontFamily: 'inherit',
      color: 'inherit'
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted,
      transition: 'transform 0.2s ease',
      transform: isCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
      display: 'flex'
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
      fontFamily: fontSerif,
      fontSize: 18,
      color: T.ink,
      letterSpacing: -0.2,
      lineHeight: 1.05,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis'
    }
  }, fmtDayHeader(d)), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 10,
      color: T.muted,
      letterSpacing: 0.6,
      marginTop: 3,
      fontFamily: fontNum
    }
  }, entries.length, ' ', t('boisson3'), entries.length > 1 ? 's' : '', " \xB7 ", totalCl.toFixed(0), " cL", rel && /*#__PURE__*/React.createElement("span", null, " \xB7 ", rel)))), /*#__PURE__*/React.createElement(Collapse, {
    open: !isCollapsed
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'relative',
      paddingLeft: 24
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'absolute',
      left: 22,
      top: 0,
      bottom: 14,
      width: 2,
      background: T.rule
    }
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.surface,
      borderBottomLeftRadius: 12,
      borderBottomRightRadius: 12,
      borderLeft: `1px solid ${T.rule}`,
      borderRight: `1px solid ${T.rule}`,
      borderBottom: `1px solid ${T.rule}`,
      marginLeft: -24,
      // Les fonds (carrés) des lignes ne débordent plus des coins
      // arrondis du bas de la carte.
      overflow: 'hidden'
    }
  }, /*#__PURE__*/React.createElement(TimelineRows, {
    entries: entries,
    events: events,
    readOnly: readOnly,
    onOpenEntry: onOpenEntry,
    onDirectAdd: onDirectAdd,
    onDelete: onDelete
  })))));
});
const EntryRow = React.memo(function EntryRow({
  entry: e,
  onOpenEntry,
  onDirectAdd,
  onDelete,
  first,
  last
}) {
  useTheme(); // repaint sur bascule de thème malgré React.memo (cf. shared.jsx)
  useLang(); // idem pour la langue (I18N muté en place)
  // Abonnement palette : repaint sur changement de teinte de catégorie
  // malgré React.memo (cf. useCatPalette dans shared.jsx).
  useCatPalette();
  const color = catColor(e.family.category, 70);
  const t = e.ts.slice(11, 16);
  const swipe = useSwipeToDelete(() => onDelete && onDelete(e));
  // Lecture seule (historique d'un ami) : ni balayage, ni édition, ni « + ».
  const canDelete = !!onDelete;
  const label = /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 14,
      color: T.ink,
      fontWeight: 500,
      letterSpacing: -0.1,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis'
    }
  }, e.family.name), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 11.5,
      marginTop: 2,
      letterSpacing: 0.1
    }
  }, e.family.quantity, " ", e.family.unit, " \xB7 ", e.family.alcohol, "\xB0", e.raw && e.raw.endedAt === null && /*#__PURE__*/React.createElement("span", null, ' ', I18N.t('enCours4')), e.place && /*#__PURE__*/React.createElement("span", null, " \xB7 ", e.place)));
  return /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'relative',
      overflow: 'hidden',
      borderBottom: last ? 'none' : `1px solid ${T.rule}`
    }
  }, canDelete && /*#__PURE__*/React.createElement("div", {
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
    },
    onClick: () => onDelete && onDelete(e)
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.trash,
    size: 15
  }), /*#__PURE__*/React.createElement("span", null, I18N.t('supprimer'))), /*#__PURE__*/React.createElement("div", _extends({}, canDelete ? swipe.handlers : null, {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 12,
      padding: '12px 10px 12px 18px',
      position: 'relative',
      background: T.surface,
      touchAction: 'pan-y'
    }
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'absolute',
      left: -2,
      top: 0,
      bottom: 0,
      width: 20
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'absolute',
      left: 0,
      top: '50%',
      width: 14,
      height: 2,
      background: T.rule
    }
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      width: 8,
      height: 8,
      borderRadius: 99,
      background: color,
      flexShrink: 0,
      boxShadow: `0 0 0 3px ${T.surface}`,
      zIndex: 1
    }
  }), onOpenEntry ? /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onOpenEntry(e),
    "aria-label": I18N.t('modifier4', {
      name: e.family.name,
      quantity: e.family.quantity,
      unit: e.family.unit,
      alcohol: e.family.alcohol,
      v: e.place ? `, ${e.place}` : ''
    }),
    style: {
      ...ghostButton,
      flex: 1,
      minWidth: 0,
      cursor: 'pointer',
      display: 'block',
      textAlign: 'left'
    }
  }, label) : /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, label), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontNum,
      fontSize: 11,
      color: T.ink2
    }
  }, t), onDirectAdd && /*#__PURE__*/React.createElement(QuickAddButton, {
    size: 30,
    onAdd: () => onDirectAdd(e.family),
    label: I18N.t('ajouterANouveau2', {
      name: e.family.name
    })
  })));
});

// ── Événements dans l'Historique (cahier des charges v4 § 3.3) ──────

// Événements groupés par jour local, chacun avec sa clé `ts` locale
// 'AAAA-MM-JJTHH:MM' (même format que les entrées). Helper pur.
function groupEventsByDay(events) {
  const byDay = new Map();
  for (const ev of events || []) {
    const t = eventTs(ev);
    if (!Number.isFinite(t) || !EVENT_TYPES[ev.type]) continue;
    const d = new Date(t);
    const ts = `${localDate(d)}T${localTime(d)}`;
    const day = ts.slice(0, 10);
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
  for (const ev of events || []) {
    const ts = ev.ts || (() => {
      const d = new Date(eventTs(ev));
      return `${localDate(d)}T${localTime(d)}`;
    })();
    out.push({
      kind: 'event',
      event: ev,
      ts
    });
  }
  return events && events.length ? out.sort((a, b) => b.ts.localeCompare(a.ts)) : out;
}
function TimelineRows({
  entries,
  events,
  readOnly,
  onOpenEntry,
  onDirectAdd,
  onDelete
}) {
  const items = mergeTimeline(entries, events);
  return items.map((it, i) => it.kind === 'drink' ? /*#__PURE__*/React.createElement(EntryRow, {
    key: it.entry.id || i,
    entry: it.entry,
    onOpenEntry: onOpenEntry,
    onDirectAdd: onDirectAdd,
    onDelete: onDelete,
    first: i === 0,
    last: i === items.length - 1
  }) : /*#__PURE__*/React.createElement(EventRow, {
    key: 'ev' + it.event.id,
    event: it.event,
    readOnly: readOnly,
    last: i === items.length - 1
  }));
}

// Ligne compacte d'un événement : icône, libellé, heure. Tap = modifier,
// balayage = supprimer (annulable), comme une boisson.
const EventRow = React.memo(function EventRow({
  event: ev,
  readOnly = false,
  last
}) {
  useTheme();
  useLang(); // idem pour la langue (I18N muté en place)
  const calib = useCalibration();
  const meta = EVENT_TYPES[ev.type] || EVENT_TYPES.meal;
  const t = new Date(eventTs(ev));
  // Mesure d'éthylotest : valeur + motif du rejet éventuel (cahier v4 § 5.2).
  const breath = ev.type === 'breath' ? breathRowNote(ev, calib) : null;
  const remove = async () => {
    try {
      const row = await deleteEvent(ev.id);
      Toast.show(I18N.t('supprime2', {
        label: meta.label
      }), row ? {
        undo: () => addEvent(row)
      } : undefined);
    } catch (e) {
      Toast.show(I18N.t('erreurLorsDeLaSuppression'));
    }
  };
  const swipe = useSwipeToDelete(remove);
  const body = /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'flex',
      color: ev.type === 'vomit' ? T.accent2 : T.ink2
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: meta.icon,
    size: 14
  })), /*#__PURE__*/React.createElement("span", {
    style: {
      flex: 1,
      minWidth: 0,
      color: T.ink2,
      fontSize: 13
    }
  }, meta.label, breath && /*#__PURE__*/React.createElement(React.Fragment, null, " \xB7 ", /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: fontNum
    }
  }, breath.value)), breath && breath.note && /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'block',
      color: T.muted,
      fontSize: 11
    }
  }, breath.note)), /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: fontNum,
      fontSize: 11,
      color: T.ink2
    }
  }, localTime(t)));
  return /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'relative',
      overflow: 'hidden',
      borderBottom: last ? 'none' : `1px solid ${T.rule}`
    }
  }, !readOnly && /*#__PURE__*/React.createElement("div", {
    onClick: remove,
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
  }), /*#__PURE__*/React.createElement("span", null, I18N.t('supprimer'))), /*#__PURE__*/React.createElement("div", _extends({}, readOnly ? null : swipe.handlers, {
    style: {
      position: 'relative',
      background: T.surface,
      touchAction: 'pan-y'
    }
  }), readOnly ? /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 12,
      padding: '10px 10px 10px 18px',
      minHeight: 40
    }
  }, body) : /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => EventEditor.open(ev),
    "aria-label": I18N.t('modifierDe', {
      v: meta.label.toLowerCase(),
      localTime: localTime(t)
    }),
    style: {
      ...ghostButton,
      width: '100%',
      display: 'flex',
      alignItems: 'center',
      gap: 12,
      padding: '10px 10px 10px 18px',
      minHeight: 40,
      textAlign: 'left'
    }
  }, body)));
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
  HistoryTab,
  DayGroup,
  EntryRow,
  useSwipeToDelete,
  groupEventsByDay,
  mergeTimeline,
  TimelineRows,
  EventRow
});