/* AUTO-GENERATED from proto/app.jsx — do not edit by hand. */
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
// app.jsx — Top-level App: header, bottom nav (« + » included), tab routing.

// Catches render-time errors anywhere below it. Without this, a thrown
// error during a delete-driven re-render would unmount the whole tree
// and expose the splash again. We render a minimal recovery panel and
// keep the React subtree alive.
class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      error: null
    };
  }
  static getDerivedStateFromError(error) {
    return {
      error
    };
  }
  componentDidCatch(error) {
    try {
      console.error('AlcoNote runtime error:', error);
    } catch {}
  }
  render() {
    if (!this.state.error) return this.props.children;
    return /*#__PURE__*/React.createElement("div", {
      style: {
        position: 'fixed',
        inset: 0,
        display: 'grid',
        placeItems: 'center',
        padding: 24,
        background: T.bg,
        color: T.ink,
        zIndex: 9999,
        fontFamily: 'Geist, system-ui, sans-serif'
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        maxWidth: 360,
        textAlign: 'center'
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        fontFamily: '"Instrument Serif", serif',
        fontStyle: 'italic',
        fontSize: 28,
        marginBottom: 12
      }
    }, t('uneErreurEstSurvenue')), /*#__PURE__*/React.createElement("div", {
      style: {
        fontSize: 13,
        opacity: 0.7,
        marginBottom: 18,
        lineHeight: 1.5
      }
    }, t('lApplicationARencontreUn')), /*#__PURE__*/React.createElement("button", {
      type: "button",
      onClick: () => location.reload(),
      style: {
        padding: '12px 22px',
        borderRadius: 12,
        fontSize: 13,
        fontWeight: 600,
        background: T.accent,
        color: T.accentInk,
        border: 'none',
        cursor: 'pointer',
        fontFamily: 'inherit'
      }
    }, t('recharger'))));
  }
}

// Ombre du toast — constante nommée (identique en thème clair/sombre).
const TOAST_SHADOW = '0 10px 30px rgba(0,0,0,0.3)';

// Inner shell — wrapped by the data providers in <App/> so every
// `useDrinks/useRatings/useCategories/useSettings` call inside reads
// from a single shared subscription instead of each spawning its own
// IndexedDB round-trip on every dataBus.bump.
function AppShell() {
  const themeName = useTheme();
  const reducedMotion = useReducedMotion();
  // Sync the <html>/<body> theme hooks only when the theme actually
  // changes — without a dep array this fired on every AppShell render
  // (60s BAC tick, every sheet open/close, toasts…) re-writing the same
  // attributes redundantly.
  React.useEffect(() => {
    syncThemeToDocument();
  }, [themeName]);

  // Once React has rendered for the first time, drop the splash element
  // entirely so a future render error or transient empty-root state can
  // never expose the "AlcoNote" splash on top of the UI.
  React.useEffect(() => {
    const splash = document.getElementById('alco-splash');
    if (splash && splash.parentNode) splash.parentNode.removeChild(splash);
  }, []);
  const [shortcut] = React.useState(() => new URLSearchParams(window.location.search).get('action'));
  const [tab, setTab] = React.useState(() => {
    if (shortcut === 'stats') return 'stats';
    try {
      const saved = localStorage.getItem('alconote.tab');
      if (['categories', 'history', 'stats', 'friends'].includes(saved)) return saved;
    } catch {}
    return 'categories';
  });
  // Lazy-sticky mount: only the active tab is rendered on launch, then
  // every tab the user visits stays mounted (display:none when hidden)
  // so subsequent switches don't pay the StatsTab remount cost.
  const [activated, setActivated] = React.useState(() => new Set([tab]));
  React.useEffect(() => {
    setActivated(prev => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
  }, [tab]);

  // Pré-monte l'onglet Historique en idle après le 1er rendu : il reste en
  // display:none, donc le premier tap devient un simple toggle CSS — ouverture
  // instantanée au lieu de payer le mount synchrone à ce moment-là.
  React.useEffect(() => {
    let cancelled = false;
    const warm = () => {
      if (!cancelled) setActivated(prev => prev.has('history') ? prev : new Set(prev).add('history'));
    };
    const ric = typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback : null;
    const handle = ric ? ric(warm, {
      timeout: 2500
    }) : setTimeout(warm, 1500);
    return () => {
      cancelled = true;
      if (ric && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(handle);else clearTimeout(handle);
    };
  }, []);

  // Filet « plus jamais d'adresse manquante » : en idle, complète les adresses
  // des boissons qui ont des coordonnées mais pas de libellé (cf. data.jsx ›
  // backfillMissingAddresses — sans nouvelle acquisition GPS).
  React.useEffect(() => {
    const run = () => {
      try {
        backfillMissingAddresses();
      } catch (e) {}
    };
    const ric = typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback : null;
    const handle = ric ? ric(run, {
      timeout: 6000
    }) : setTimeout(run, 4000);
    return () => {
      if (ric && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(handle);else clearTimeout(handle);
    };
  }, []);

  // Snapshot automatique quotidien des tables perso dans `backups` (rétention
  // gérée côté DB, cf. maybeAutoBackup) — filet « zéro perte de données »
  // même si l'utilisateur n'exporte jamais manuellement. En idle, une fois
  // par lancement ; le garde-fou d'intervalle vit dans la DB.
  React.useEffect(() => {
    const run = () => {
      try {
        if (window.dbManager && typeof window.dbManager.maybeAutoBackup === 'function') {
          window.dbManager.maybeAutoBackup();
        }
      } catch (e) {}
    };
    const ric = typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback : null;
    const handle = ric ? ric(run, {
      timeout: 10000
    }) : setTimeout(run, 6000);
    return () => {
      if (ric && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(handle);else clearTimeout(handle);
    };
  }, []);
  const [adding, setAdding] = React.useState(shortcut === 'add-drink' || shortcut === 'scan');
  const [startScan, setStartScan] = React.useState(shortcut === 'scan');
  React.useLayoutEffect(() => {
    if (!['add-drink', 'scan', 'stats'].includes(shortcut)) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('action');
    try {
      history.replaceState(history.state, '', url.href);
    } catch {}
  }, [shortcut]);
  const [prefill, setPrefill] = React.useState(null);
  // Catégorie IMPOSÉE au formulaire d'ajout quand le « + » est pressé depuis
  // l'intérieur d'une catégorie : la boisson y va d'office.
  const [addCategory, setAddCategory] = React.useState(null);
  const [settings, setSettings] = React.useState(false);
  const [openFamily, setOpenFamily] = React.useState(null);
  const [editFamily, setEditFamily] = React.useState(null);
  const [toast, setToast] = React.useState(null);
  const [catQuery, setCatQuery] = React.useState('');
  const [catOpen, setCatOpen] = React.useState(null);
  const [openFriend, setOpenFriend] = React.useState(null);
  // Mode « Comparer » : { a, b } (ids de personne, COMPARE_ME = moi). Monté
  // AU-DESSUS de la fiche ami (ouvert depuis elle, Retour y revient).
  const [openCompare, setOpenCompare] = React.useState(null);
  // Classement du groupe (page plein écran). Monté SOUS la fiche ami : taper
  // un ami du classement ouvre sa fiche par-dessus, Retour y revient.
  const [openLeaderboard, setOpenLeaderboard] = React.useState(false);
  // Résumé du lendemain : page de la session ouverte depuis le bandeau.
  const [recapSession, setRecapSession] = React.useState(null);
  // Feuille d'événement (repas / vomi) : { type } ou la ligne à modifier.
  const [eventSheet, setEventSheet] = React.useState(null);
  React.useEffect(() => {
    EventEditor.open = initial => setEventSheet(initial || {
      type: 'meal'
    });
  }, []);
  // Panneau du « + » de la barre : Boisson · Repas · Vomi · Éthylotest.
  const [addMenu, setAddMenu] = React.useState(false);
  const [addMenuClosing, closeAddMenu] = useSheetClose(() => setAddMenu(false), addMenu);
  useBackButton(addMenu, closeAddMenu);
  // Demande de focus d'une section Stats (tap sur la pastille BAC). Un objet
  // neuf à chaque demande → l'effet de StatsTab re-court même pour la même
  // section ; passé en prop (et non via ref) car l'onglet Stats peut ne pas
  // être encore monté au moment du tap.
  const [statsFocus, setStatsFocus] = React.useState(null);
  // Conteneurs des onglets — cibles du « remonter en haut » au re-tap.
  const tabRefs = React.useRef({});
  const {
    all: drinks
  } = useDrinks();
  const ratings = useRatings();
  // NB: `settings` (boolean) est déjà l'état d'ouverture du tiroir Paramètres
  // plus haut — d'où `userSettings` pour la map de réglages (prix de réf.).
  const userSettings = useSettings();
  // Langue : le réglage `lang` (base, export/import) prime sur le cache
  // localStorage lu au chargement — seulement une fois chargé (sinon le
  // premier rendu, réglages encore vides, basculerait sur « auto »). Une
  // bascule re-monte l'en-tête et les onglets (texte des composants
  // mémoïsés) ; le tiroir ouvert reste.
  const lang = useLang();
  const langPref = userSettings[LANG_SETTING_KEY];
  React.useEffect(() => {
    if (langPref && langPref !== I18N.pref) setLang(langPref);
  }, [langPref]);
  // Réglages illisibles : la décision est remise au prochain lancement.
  React.useEffect(() => {
    initLangSetting().catch(() => {});
  }, []);
  // BAC (header pill + Stats gauge) is owned by <BacProvider> above, so its
  // 60s decay tick no longer re-renders this shell or the tabs.
  // Category-icon overrides are owned by <CategoryIconsProvider> which
  // wraps <AppShell/> (see <App/> below) — every <CategoryGlyph>
  // re-renders from the context when a single mutation bumps
  // 'cat-icons'. AppShell no longer needs to subscribe directly.
  // Families: hoisted from the legacy "build per-tab" pattern to a
  // single memo here. HistoryTab / CategoriesTab / DrinkDetailSheet
  // all consume the same array, so a drinks bump rebuilds the grouping
  // exactly once instead of once per visible tab.
  // Prix de référence par famille, dérivés des settings (price.ref.*) puis
  // passés à buildFamilies pour peupler `family.referencePrice` (repris par
  // le « + » et « Ajouter à nouveau »).
  const priceRefs = React.useMemo(() => priceRefsFromSettings(userSettings), [userSettings]);
  const families = React.useMemo(() => buildFamilies(drinks, ratings, priceRefs), [drinks, ratings, priceRefs]);
  React.useEffect(() => {
    window.__alcoToastSetter = (msg, opts) => {
      clearTimeout(window.__aToast);
      clearTimeout(window.__aToastOut);
      setToast({
        msg,
        opts: opts || null,
        leaving: false
      });
      // Undo toasts stay visible longer so the user has time to react.
      const ttl = opts && typeof opts.undo === 'function' ? 5000 : 1800;
      // Sortie en deux temps : phase `leaving` (animation toastOut) puis
      // démontage — le toast s'efface au lieu de disparaître brutalement.
      window.__aToast = setTimeout(() => {
        setToast(t => t ? {
          ...t,
          leaving: true
        } : t);
        window.__aToastOut = setTimeout(() => setToast(null), MOTION.fast);
      }, ttl);
    };
  }, []);
  React.useEffect(() => {
    try {
      localStorage.setItem('alconote.tab', tab);
    } catch {}
  }, [tab]);

  // Geste/bouton Retour système, du plus profond au plus superficiel :
  // les sheets/dialogs/vue ami enregistrent leur propre handler (SheetOverlay,
  // ConfirmHost, FriendStatsView) ; ici on couvre les deux niveaux de
  // navigation du shell. Un seul piège « onglet » vit à la fois : Retour
  // depuis n'importe quel onglet secondaire ramène aux Catégories (pattern
  // Android standard), au lieu de quitter/recharger l'app — c'est ce qui rend
  // le « glisser pour revenir en arrière » utilisable depuis l'onglet Amis.
  useBackButton(tab !== 'categories', React.useCallback(() => setTab('categories'), []));
  // Android Back leaves the open category for « Toutes » instead of
  // leaving the app.
  useBackButton(!!catOpen, React.useCallback(() => setCatOpen(null), []));
  const manualEnd = userSettings[MANUAL_END_KEY] !== false;
  const directAdd = React.useCallback(async family => {
    try {
      const n = new Date();
      const date = localDate(n),
        time = localTime(n);
      const created = await addDrink({
        name: family.name,
        category: family.category,
        quantity: family.quantity,
        unit: family.unit,
        alcoholContent: family.alcohol || 0,
        // Reprend le prix de référence de la famille (modifiable ensuite par
        // entrée via « Modifier l'entrée »). N'altère jamais la référence.
        price: family.referencePrice != null ? family.referencePrice : null,
        // Ajout « + » = au prix de référence (suit les futures cascades de réf.).
        priceIsCustom: false,
        // Local date/time pair so BAC's 24h window stays consistent
        // (UTC date + local time used to drop drinks added late at
        // night in positive-UTC zones).
        date,
        time,
        // Comme « Je commence » : la boisson est EN COURS jusqu'au bouton
        // « Fini » du bandeau (cahier v4 § 3.1) — sauf si l'on a choisi de ne
        // pas terminer ses boissons soi-même (MANUAL_END_KEY).
        endedAt: manualEnd ? null : drinkEndedAtFor(date, time, time)
      });
      // Ajout en UN tap (« + », favori, « Ajouter » de la fiche) : un tap
      // accidentel doit rester réversible → toast avec « Annuler ».
      Toast.show(manualEnd ? t('enCours2', {
        name: family.name
      }) : t('ajoutee', {
        drinkName: family.name
      }), created && created.id != null ? {
        undo: async () => {
          try {
            await deleteDrink(created.id);
            Toast.show(t('ajoutAnnule'));
          } catch (err) {
            Toast.show(t('erreurLorsDeLAnnulation'));
          }
        }
      } : undefined);
      // Capture de lieu fiable et non bloquante (centralisée dans data.jsx :
      // survit à la fermeture, reverse-geocode borné + retry).
      if (created && created.id != null) attachLocationToDrink(created.id, created.uid);
    } catch (e) {
      Toast.show(t('erreurLorsDeLAjout'));
    }
  }, [manualEnd]);
  const onAddAgain = React.useCallback(f => {
    setPrefill(f);
    setAddCategory(null);
    setAdding(true);
    setOpenFamily(null);
  }, []);

  // « + » de la barre : depuis l'intérieur d'une catégorie, la boisson y va
  // d'office (catégorie imposée) ; ailleurs, formulaire libre (catégorie par
  // défaut = dernière utilisée, cf. AddDrinkSheet).
  const openAdd = React.useCallback(category => {
    setPrefill(null);
    setAddCategory(category || null);
    setAdding(true);
  }, []);

  // Re-tap sur l'onglet ACTIF (pattern iOS/Material) : revient à la racine de
  // l'onglet — Catégories revient à « Toutes » et vide la recherche — puis
  // remonte en haut de la liste. Tap sur un autre onglet : bascule simple,
  // l'état de navigation de chaque onglet est conservé.
  const onTabPress = React.useCallback(id => {
    setAddMenu(false);
    if (id !== tab) {
      setTab(id);
      return;
    }
    if (id === 'categories') {
      setCatOpen(null);
      setCatQuery('');
    }
    scrollTabToTop(tabRefs.current[id], reducedMotion);
  }, [tab, reducedMotion]);

  // Tap sur ma pastille BAC : onglet Stats, section Alcoolémie.
  const openBacStats = React.useCallback(() => {
    setTab('stats');
    setStatsFocus({
      id: 'bac',
      period: 'today'
    });
  }, []);
  const onEdit = React.useCallback(f => {
    setEditFamily(f);
    setOpenFamily(null);
  }, []);

  // Inactive tabs render with display:none so React keeps their subtree
  // alive but the browser skips layout / paint. Combined with the
  // shared data context above, switching tabs becomes a CSS toggle
  // instead of a full unmount + remount + refetch.
  // Inactive tabs keep `animation` set but `display:none` suspends it ;
  // when a tab becomes visible (display:none → flex) the spec restarts
  // its animation, so `alcoRise` rejoue à chaque activation sans démonter
  // le sous-arbre (on garde la persistance/perf du StatsTab).
  // Éléments d'onglet MÉMOÏSÉS : ouvrir/fermer un overlay (Comparer,
  // Classement, fiche, sheet…) ou afficher un toast change l'état de ce shell
  // — sans mémo, chaque onglet monté (dont StatsTab et ses graphiques) était
  // re-rendu dans le MÊME commit que l'ouverture, d'où la latence au tap.
  // Même référence d'élément ⇒ React saute le sous-arbre. Les données
  // traversent le mémo par les contexts ; le thème (T muté en place) est
  // dans les deps pour garder le repaint complet à la bascule.
  const categoriesEl = React.useMemo(() => /*#__PURE__*/React.createElement(CategoriesTab, {
    onOpenFamily: setOpenFamily,
    onDirectAdd: directAdd,
    onAddInCategory: openAdd,
    query: catQuery,
    setQuery: setCatQuery,
    openCat: catOpen,
    setOpenCat: setCatOpen
  }), [directAdd, openAdd, catQuery, catOpen, themeName]);
  const historyEl = React.useMemo(() => /*#__PURE__*/React.createElement(HistoryTab, {
    onDirectAdd: directAdd
  }), [directAdd, themeName]);
  const statsEl = React.useMemo(() => /*#__PURE__*/React.createElement(StatsTab, {
    focusRequest: statsFocus,
    onDirectAdd: directAdd
  }), [statsFocus, directAdd, themeName]);
  const friendsEl = React.useMemo(() => /*#__PURE__*/React.createElement(FriendsTab, {
    onOpenFriend: setOpenFriend,
    onOpenCompare: setOpenCompare,
    onOpenLeaderboard: setOpenLeaderboard
  }), [themeName]);
  const tabContainer = id => ({
    flex: 1,
    minHeight: 0,
    display: tab === id ? 'flex' : 'none',
    flexDirection: 'column',
    animation: reducedMotion ? undefined : `alcoRise ${MOTION.base}ms ${MOTION.ease}`
  });
  return /*#__PURE__*/React.createElement(FamiliesContext.Provider, {
    value: families
  }, /*#__PURE__*/React.createElement("div", {
    className: "alco-shell",
    style: {
      minHeight: '100dvh',
      height: '100dvh',
      display: 'flex',
      flexDirection: 'column',
      background: T.bg,
      color: T.ink,
      position: 'relative',
      overflow: 'hidden'
    }
  }, /*#__PURE__*/React.createElement(React.Fragment, {
    key: lang
  }, /*#__PURE__*/React.createElement(AppHeader, {
    tab: tab,
    onMenu: () => setSettings(true),
    onOpenBac: openBacStats,
    onOpenFriend: setOpenFriend
  }), /*#__PURE__*/React.createElement(BirthdayBanner, null), /*#__PURE__*/React.createElement(InProgressBanner, null), /*#__PURE__*/React.createElement(BacConsentBanner, null), /*#__PURE__*/React.createElement(NearbyBanner, null), /*#__PURE__*/React.createElement(LastSessionRecap, {
    onOpen: setRecapSession
  }), /*#__PURE__*/React.createElement(MemoryBanner, {
    onOpen: setRecapSession
  }), /*#__PURE__*/React.createElement("main", {
    style: {
      flex: 1,
      overflow: 'hidden',
      display: 'flex',
      flexDirection: 'column'
    }
  }, activated.has('categories') && /*#__PURE__*/React.createElement("div", {
    ref: el => {
      tabRefs.current.categories = el;
    },
    style: tabContainer('categories')
  }, categoriesEl), activated.has('history') && /*#__PURE__*/React.createElement("div", {
    ref: el => {
      tabRefs.current.history = el;
    },
    style: tabContainer('history')
  }, historyEl), activated.has('stats') && /*#__PURE__*/React.createElement("div", {
    ref: el => {
      tabRefs.current.stats = el;
    },
    style: tabContainer('stats')
  }, statsEl), activated.has('friends') && /*#__PURE__*/React.createElement("div", {
    ref: el => {
      tabRefs.current.friends = el;
    },
    style: tabContainer('friends')
  }, friendsEl))), /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'relative',
      zIndex: 30,
      flexShrink: 0
    },
    onKeyDown: e => {
      if (addMenu && e.key === 'Escape') closeAddMenu();
    }
  }, addMenu && /*#__PURE__*/React.createElement(AddMenu, {
    category: tab === 'categories' ? catOpen : null,
    closing: addMenuClosing,
    onClose: closeAddMenu,
    onDrink: () => {
      setAddMenu(false);
      openAdd(tab === 'categories' ? catOpen : null);
    },
    onEvent: type => {
      setAddMenu(false);
      setEventSheet({
        type
      });
    }
  }), /*#__PURE__*/React.createElement(BottomNav, {
    tab: tab,
    onChange: onTabPress,
    addOpen: addMenu && !addMenuClosing,
    onAdd: () => {
      if (addMenu) closeAddMenu();else setAddMenu(true);
    }
  })), adding && /*#__PURE__*/React.createElement(AddDrinkSheet, {
    open: true,
    startScan: startScan,
    prefill: prefill,
    lockedCategory: addCategory,
    onClose: () => {
      setAdding(false);
      setStartScan(false);
      setPrefill(null);
      setAddCategory(null);
    }
  }), /*#__PURE__*/React.createElement(SettingsDrawer, {
    open: settings,
    onClose: () => setSettings(false)
  }), openFamily && /*#__PURE__*/React.createElement(DrinkDetailSheet, {
    key: openFamily.id,
    family: openFamily,
    onClose: () => setOpenFamily(null),
    onAddAgain: onAddAgain,
    onAddNow: directAdd,
    onEdit: onEdit
  }), editFamily && /*#__PURE__*/React.createElement(EditFamilySheet, {
    key: editFamily.id,
    family: editFamily,
    onClose: () => setEditFamily(null)
  }), eventSheet && /*#__PURE__*/React.createElement(EventSheet, {
    key: eventSheet.id != null ? 'e' + eventSheet.id : 'new-' + eventSheet.type,
    initial: eventSheet,
    onClose: () => setEventSheet(null)
  }), recapSession && /*#__PURE__*/React.createElement(SessionStatsPortal, {
    sessionId: recapSession,
    canEdit: true,
    onDirectAdd: directAdd,
    onClose: () => setRecapSession(null)
  }), openLeaderboard && /*#__PURE__*/React.createElement(LeaderboardView, {
    onClose: () => setOpenLeaderboard(false),
    onOpenFriend: setOpenFriend
  }), openFriend && /*#__PURE__*/React.createElement(FriendStatsView, {
    key: openFriend.userId,
    friend: openFriend,
    onClose: () => setOpenFriend(null),
    onCompare: setOpenCompare
  }), openCompare && /*#__PURE__*/React.createElement(CompareView, {
    key: `${openCompare.a}|${openCompare.b}`,
    initialA: openCompare.a,
    initialB: openCompare.b,
    onClose: () => setOpenCompare(null)
  }), /*#__PURE__*/React.createElement(ConfirmHost, null), /*#__PURE__*/React.createElement(StatusBarEdge, null), toast && /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'fixed',
      // Au-dessus de la barre (72), ou du panneau du « + » (72 + 173) :
      // « Annuler » reste possible sans couvrir ses boutons.
      bottom: `calc(${addMenu ? 257 : 84}px + env(safe-area-inset-bottom))`,
      left: '50%',
      transform: 'translateX(-50%)',
      background: T.ink,
      color: T.bg,
      padding: '10px 14px 10px 18px',
      borderRadius: 99,
      fontSize: 13,
      fontWeight: 500,
      letterSpacing: -0.1,
      zIndex: 9999,
      boxShadow: TOAST_SHADOW,
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      // Montée + fondu à l'arrivée, fondu descendant au départ (les
      // keyframes toast* embarquent le translateX(-50%) du centrage).
      animation: reducedMotion ? undefined : toast.leaving ? `toastOut ${MOTION.fast}ms ${MOTION.ease} forwards` : `toastIn ${MOTION.base}ms ${MOTION.ease}`,
      maxWidth: 'calc(100vw - 24px)'
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'flex',
      color: T.accent
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.check,
    size: 14
  })), /*#__PURE__*/React.createElement("span", {
    style: {
      minWidth: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, toast.msg), toast.opts && typeof toast.opts.undo === 'function' && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => {
      const fn = toast.opts.undo;
      clearTimeout(window.__aToast);
      clearTimeout(window.__aToastOut);
      setToast(null);
      // Surface synchronous undo failures rather than swallow
      // them silently — async errors are reported by the
      // callback via a follow-up Toast.show.
      try {
        fn();
      } catch (err) {
        console.warn('AlcoNote: undo failed', err);
      }
    },
    style: {
      marginLeft: 4,
      padding: '6px 12px',
      borderRadius: 99,
      background: T.accent,
      color: T.accentInk,
      border: 'none',
      fontSize: 12,
      fontWeight: 600,
      fontFamily: 'inherit',
      cursor: 'pointer',
      flexShrink: 0,
      letterSpacing: 0.1
    }
  }, t('annuler')))));
}

// Outer App: hosts the data providers so AppShell's hooks read from
// a single subscription rather than N parallel ones.
function App() {
  return /*#__PURE__*/React.createElement(SettingsProvider, null, /*#__PURE__*/React.createElement(CategoriesProvider, null, /*#__PURE__*/React.createElement(RatingsProvider, null, /*#__PURE__*/React.createElement(DrinksProvider, null, /*#__PURE__*/React.createElement(EventsProvider, null, /*#__PURE__*/React.createElement(PeopleProvider, null, /*#__PURE__*/React.createElement(CategoryIconsProvider, null, /*#__PURE__*/React.createElement(BacProvider, null, /*#__PURE__*/React.createElement(AppShell, null)))))))));
}

// Remonte en haut chaque zone défilante d'un onglet (marquée
// `data-tab-scroll`) — utilisé par le re-tap sur l'onglet actif.
function scrollTabToTop(container, reduced) {
  if (!container || !container.querySelectorAll) return;
  container.querySelectorAll('[data-tab-scroll]').forEach(el => {
    if (typeof el.scrollTo === 'function') {
      try {
        el.scrollTo({
          top: 0,
          behavior: reduced ? 'auto' : 'smooth'
        });
        return;
      } catch {}
    }
    el.scrollTop = 0;
  });
}
function AppHeader({
  tab,
  onMenu,
  onOpenBac,
  onOpenFriend
}) {
  const titles = {
    categories: t('categories'),
    history: t('historique'),
    stats: t('statistiques'),
    friends: t('amis')
  };
  const today = new Date();
  const dateStr = `${FR_DAYS_LONG[today.getDay()]} ${today.getDate()} ${FR_MONTHS_LONG[today.getMonth()]}`;
  return /*#__PURE__*/React.createElement("header", {
    style: {
      padding: 'calc(env(safe-area-inset-top) + 14px) 18px 14px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onMenu,
    "aria-label": t('ouvrirLesParametres'),
    style: {
      width: 38,
      height: 38,
      borderRadius: 12,
      background: T.surface2,
      display: 'grid',
      placeItems: 'center',
      color: T.ink,
      cursor: 'pointer',
      border: `1px solid ${T.rule}`,
      padding: 0,
      fontFamily: 'inherit'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.menu,
    size: 18
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      textAlign: 'center',
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("h1", {
    style: {
      fontFamily: fontSerif,
      fontSize: 20,
      color: T.ink,
      letterSpacing: -0.3,
      lineHeight: 1,
      fontStyle: 'italic',
      margin: 0,
      fontWeight: 400
    }
  }, titles[tab]), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 10,
      color: T.muted,
      letterSpacing: 1,
      marginTop: 3,
      textTransform: 'uppercase',
      fontWeight: 500,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis'
    }
  }, dateStr)), /*#__PURE__*/React.createElement(HeaderBacStack, {
    onOpenMine: onOpenBac,
    onOpenFriend: onOpenFriend
  }));
}

// Un seul bouton de nav (hook usePressScale → impossible dans un .map).
function NavButton({
  item,
  active,
  onChange
}) {
  const reduced = useReducedMotion();
  const press = usePressScale();
  return /*#__PURE__*/React.createElement("button", _extends({
    type: "button",
    role: "tab",
    "aria-selected": active,
    "aria-label": item.label
  }, press.handlers, {
    onClick: () => onChange(item.id),
    style: {
      gridColumn: item.col,
      minWidth: 0,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: 4,
      padding: '10px 0',
      cursor: 'pointer',
      position: 'relative',
      color: active ? T.accent : T.muted,
      background: 'transparent',
      border: 'none',
      fontFamily: 'inherit',
      // `transform` (retour tactile) est piloté par la règle [data-press] :
      // on la recopie ici car une transition inline remplace celle du CSS.
      ...(reduced ? null : {
        transition: `transform ${MOTION.pressOut}ms ${MOTION.easeOut}, color ${MOTION.fast}ms ${MOTION.ease}`
      })
    }
  }), /*#__PURE__*/React.createElement(SvgIcon, {
    icon: item.icon,
    size: 22
  }), /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 10,
      letterSpacing: 0.2,
      fontWeight: active ? 600 : 400
    }
  }, item.label));
}

// Quatre onglets et, au milieu, le « + » : il fait partie de la barre, rien ne
// flotte au-dessus du contenu. `col` = colonne (1-5), la 3 est celle du « + »
// (hors du tablist, qui ne contient que des onglets).
function BottomNav({
  tab,
  onChange,
  addOpen = false,
  onAdd
}) {
  const reduced = useReducedMotion();
  const press = usePressScale();
  const items = [{
    id: 'categories',
    label: t('categories'),
    icon: Ic.grid,
    col: 1
  }, {
    id: 'history',
    label: t('historique'),
    icon: Ic.clockArrow,
    col: 2
  }, {
    id: 'stats',
    label: t('stats'),
    icon: Ic.bars,
    col: 4
  }, {
    id: 'friends',
    label: t('amis'),
    icon: Ic.users,
    col: 5
  }];
  const active = items.find(it => it.id === tab) || items[0];
  return /*#__PURE__*/React.createElement("nav", {
    style: {
      position: 'relative',
      padding: '6px 8px calc(4px + env(safe-area-inset-bottom))',
      background: T.bg,
      borderTop: `1px solid ${T.rule}`,
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'relative'
    }
  }, /*#__PURE__*/React.createElement("div", {
    role: "tablist",
    "aria-label": t('navigationPrincipale'),
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
      paddingBottom: 2,
      position: 'relative'
    }
  }, /*#__PURE__*/React.createElement("div", {
    "aria-hidden": "true",
    style: {
      position: 'absolute',
      top: 2,
      left: 0,
      height: 3,
      width: '20%',
      display: 'flex',
      justifyContent: 'center',
      transform: `translateX(${(active.col - 1) * 100}%)`,
      transition: reduced ? undefined : `transform ${MOTION.page}ms ${MOTION.easeOut}`,
      pointerEvents: 'none'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 20,
      height: 3,
      borderRadius: 99,
      background: T.accent,
      boxShadow: `0 0 8px ${T.accent}`
    }
  })), items.map(it => /*#__PURE__*/React.createElement(NavButton, {
    key: it.id,
    item: it,
    active: tab === it.id,
    onChange: onChange
  }))), /*#__PURE__*/React.createElement("button", _extends({
    type: "button",
    onClick: onAdd,
    "aria-label": addOpen ? t('fermer') : t('ajouter'),
    "aria-haspopup": "menu",
    "aria-expanded": addOpen
  }, press.handlers, {
    style: {
      position: 'absolute',
      left: 'calc(50% - 28px)',
      top: 'calc(50% - 23px)',
      width: 56,
      height: 46,
      borderRadius: 14,
      padding: 0,
      display: 'grid',
      placeItems: 'center',
      cursor: 'pointer',
      fontFamily: 'inherit',
      background: addOpen ? T.surface2 : T.accent,
      color: addOpen ? T.ink : T.accentInk,
      border: `1px solid ${addOpen ? T.rule : T.accent}`,
      ...press.style
    }
  }), /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'grid',
      transform: addOpen ? 'rotate(45deg)' : 'none',
      transition: reduced ? undefined : `transform ${MOTION.base}ms ${MOTION.easeOut}`
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.plus,
    size: 24
  })))));
}
// Panneau d'ajout, posé juste au-dessus de la barre d'onglets : Boisson (dans
// la catégorie ouverte, s'il y en a une) · Repas · Vomi · Éthylotest.
function AddMenu({
  category,
  closing,
  onDrink,
  onEvent,
  onClose
}) {
  const reduced = useReducedMotion();
  // Clavier : le focus entre dans le panneau et revient au « + ». Rien si le
  // « + » n'a pas le focus (tap iOS) : pas d'anneau de focus au doigt.
  const firstRef = React.useRef(null);
  React.useEffect(() => {
    const opener = document.activeElement;
    if (!opener || opener === document.body) return undefined;
    firstRef.current.focus({
      preventScroll: true
    });
    // Fermé par un onglet : le focus y est déjà, on le laisse.
    return () => {
      if (document.activeElement === document.body) opener.focus({
        preventScroll: true
      });
    };
  }, []);
  const item = (label, aria, icon, type) => /*#__PURE__*/React.createElement("button", {
    type: "button",
    role: "menuitem",
    "aria-label": aria,
    onClick: () => onEvent(type),
    style: {
      height: 72,
      padding: 0,
      borderRadius: 14,
      border: `1px solid ${T.rule}`,
      background: T.surface2,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      color: T.ink,
      fontSize: 12,
      fontFamily: 'inherit',
      cursor: 'pointer'
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'grid',
      color: T.ink2
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: icon,
    size: 20
  })), label);
  return /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    "aria-hidden": "true",
    onClick: onClose,
    style: {
      position: 'fixed',
      inset: 0,
      background: T.scrim,
      animation: reduced ? undefined : closing ? `scrimOut ${MOTION.fast}ms ${MOTION.ease} forwards` : `fade ${MOTION.base}ms ${MOTION.easeOut}`
    }
  }), /*#__PURE__*/React.createElement("div", {
    role: "menu",
    "aria-label": t('ajouter'),
    style: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: '100%',
      padding: 18,
      display: 'flex',
      flexDirection: 'column',
      gap: 10,
      background: T.bg,
      borderTop: `1px solid ${T.rule}`,
      borderRadius: '22px 22px 0 0',
      animation: reduced ? undefined : closing ? `sheetOutDown ${MOTION.fast}ms ${MOTION.easeIn} forwards` : `sheetInUp ${MOTION.sheet}ms ${MOTION.easeOut}`
    }
  }, /*#__PURE__*/React.createElement("button", {
    ref: firstRef,
    type: "button",
    role: "menuitem",
    onClick: onDrink,
    "aria-label": category ? t('ajouterUneBoissonDans', {
      category
    }) : t('ajouterUneBoisson'),
    style: {
      height: 54,
      padding: '0 16px',
      borderRadius: 14,
      border: 'none',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      background: T.accent,
      color: T.accentInk,
      fontSize: 14,
      fontWeight: 600,
      fontFamily: 'inherit',
      cursor: 'pointer'
    }
  }, /*#__PURE__*/React.createElement(CategoryGlyph, {
    name: category,
    glyph: category ? undefined : 'Bière',
    size: 20
  }), /*#__PURE__*/React.createElement("span", {
    style: {
      minWidth: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, category ? t('boissonDans', {
    category
  }) : t('boisson2'))), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
      gap: 10
    }
  }, item(t('repas'), t('noterUnRepas'), Ic.meal, 'meal'), item(t('vomi'), t('noterUnVomi'), Ic.vomit, 'vomit'), item(t('ethylotest'), t('noterUneMesureDEthylotest'), Ic.breath, 'breath'))));
}

// Ouvre la feuille d'événement depuis n'importe où (Historique, page de
// session) : branché par AppShell, comme Toast.
const EventEditor = {
  open: () => {}
};

// ── Boisson en cours (cahier des charges v4 § 3.1) ──────────────────

// Heure de fin proposée pour « Tu as fini ta X ? » (helper pur) : début +
// durée moyenne des boissons finies de la même catégorie (30 min à défaut),
// jamais après maintenant.
function suggestDrinkEnd(drink, drinks, nowMs = Date.now()) {
  const start = new Date(`${drink.date}T${drink.time}`).getTime();
  let sum = 0,
    n = 0;
  for (const d of drinks || []) {
    if (!d || !d.endedAt || canonicalCat(d.category) !== canonicalCat(drink.category)) continue;
    const s0 = new Date(`${d.date}T${d.time}`).getTime(),
      e = Date.parse(d.endedAt);
    if (Number.isFinite(s0) && Number.isFinite(e) && e > s0 && e - s0 <= DRINK_MAX_OPEN_H * 3600_000) {
      sum += e - s0;
      n++;
    }
  }
  const dur = n ? sum / n : 30 * 60_000;
  return Math.min(nowMs, start + dur);
}

// Boissons en cours triées par début : [{ drink, start }].
function liveDrinks(drinks, nowMs = Date.now()) {
  return (drinks || []).filter(isDrinkInProgress).map(d => ({
    drink: d,
    start: new Date(`${d.date}T${d.time}`).getTime()
  })).filter(x => Number.isFinite(x.start) && x.start <= nowMs + 60_000).sort((a, b) => a.start - b.start);
}
const LIVE_PROMPT_AFTER_MS = 90 * 60_000; // « Tu as fini ta X ? » après 1 h 30
// Réponses de cette ouverture de l'app : « Encore en cours », clôtures
// automatiques annulées (pas de nouvelle question / clôture d'ici la relance).
const _liveDismissed = new Set();
const _liveAutoKept = new Set();
function InProgressBanner() {
  const {
    all: drinks
  } = useDrinks();
  const reduced = useReducedMotion();
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    const wake = () => {
      if (document.visibilityState !== 'hidden') setNow(Date.now());
    };
    document.addEventListener('visibilitychange', wake);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', wake);
    };
  }, []);
  const [, rerender] = React.useReducer(x => x + 1, 0);
  const [picking, setPicking] = React.useState(null); // { id, time }
  const live = React.useMemo(() => liveDrinks(drinks, now), [drinks, now]);

  // Fermeture automatique au-delà de DRINK_MAX_OPEN_H : finie à début + 4 h.
  React.useEffect(() => {
    for (const {
      drink,
      start
    } of live) {
      if (now - start <= DRINK_MAX_OPEN_H * 3600_000 || _liveAutoKept.has(drink.id)) continue;
      _liveAutoKept.add(drink.id);
      finishDrink(drink, start + DRINK_MAX_OPEN_H * 3600_000).then(() => {
        Toast.show(t('closeA', {
          name: drink.name,
          localTime: localTime(new Date(start + DRINK_MAX_OPEN_H * 3600_000))
        }), {
          undo: () => updateDrink(drink.id, {
            endedAt: null
          })
        });
      }).catch(() => {});
    }
  }, [live, now]);

  // Badge d'icône (PWA installée) : nombre de boissons en cours.
  React.useEffect(() => {
    try {
      if (live.length && navigator.setAppBadge) navigator.setAppBadge(live.length);else if (!live.length && navigator.clearAppBadge) navigator.clearAppBadge();
    } catch (e) {/* Badging API absente : sans effet */}
  }, [live.length]);
  if (!live.length) return null;
  const finish = async (drink, endMs) => {
    setPicking(null);
    try {
      await finishDrink(drink, endMs);
      Toast.show(t('finieA', {
        name: drink.name,
        localTime: localTime(new Date(Math.max(endMs, 0)))
      }), {
        undo: () => updateDrink(drink.id, {
          endedAt: null
        })
      });
    } catch (e) {
      Toast.show(t('erreurLorsDeLEnregistrement'));
    }
  };
  const finishAll = async () => {
    const t = Date.now();
    try {
      for (const {
        drink
      } of live) await finishDrink(drink, t);
      Toast.show(I18N.t('boissonsFinies', {
        length: live.length
      }));
    } catch (e) {
      Toast.show(I18N.t('erreurLorsDeLEnregistrement'));
    }
  };
  const small = {
    ...ghostButton,
    minHeight: 40,
    padding: '0 12px',
    borderRadius: 10,
    fontSize: 12.5,
    background: T.surface,
    border: `1px solid ${T.rule}`,
    color: T.ink,
    fontWeight: 500
  };
  const primary = {
    ...small,
    background: T.accent,
    color: T.accentInk,
    border: 'none',
    fontWeight: 600
  };
  return /*#__PURE__*/React.createElement("div", {
    role: "region",
    "aria-label": t('boissonsEnCours'),
    style: {
      margin: '0 18px 10px',
      padding: '8px 10px 8px 14px',
      background: T.surface2,
      border: `1px solid ${T.rule}`,
      borderRadius: 14,
      animation: reduced ? undefined : `fade ${MOTION.base}ms ${MOTION.easeOut}`
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 10,
      letterSpacing: 0.3,
      textTransform: 'uppercase',
      color: T.muted,
      fontWeight: 500,
      paddingTop: 2
    }
  }, t('enCours3')), live.map(({
    drink,
    start
  }) => {
    const ask = now - start > LIVE_PROMPT_AFTER_MS && !_liveDismissed.has(drink.id);
    const proposal = suggestDrinkEnd(drink, drinks, now);
    const isPicking = picking && picking.id === drink.id;
    return /*#__PURE__*/React.createElement("div", {
      key: drink.id,
      style: {
        padding: '6px 0',
        borderTop: `1px solid ${T.rule}`,
        marginTop: 6
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: 8
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        flex: 1,
        minWidth: 0
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        color: T.ink,
        fontSize: 13.5,
        fontWeight: 500,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap'
      }
    }, ask ? t('tuAsFiniTa', {
      name: drink.name
    }) : drink.name), /*#__PURE__*/React.createElement("div", {
      style: {
        fontFamily: fontNum,
        fontSize: 11.5,
        color: T.ink2,
        marginTop: 2
      }
    }, t('depuis'), ' ', drink.time, " \xB7 ", fmtDurationHM(Math.max(0, now - start) / 3600_000))), !ask && !isPicking && /*#__PURE__*/React.createElement("button", {
      type: "button",
      onClick: () => finish(drink, Date.now()),
      "aria-label": t('fini', {
        name: drink.name
      }),
      style: primary
    }, t('fini2'))), ask && !isPicking && /*#__PURE__*/React.createElement("div", {
      style: {
        display: 'flex',
        gap: 6,
        flexWrap: 'wrap',
        marginTop: 8
      }
    }, /*#__PURE__*/React.createElement("button", {
      type: "button",
      onClick: () => finish(drink, proposal),
      style: primary
    }, t('ouiA'), ' ', localTime(new Date(proposal))), /*#__PURE__*/React.createElement("button", {
      type: "button",
      onClick: () => {
        _liveDismissed.add(drink.id);
        rerender();
      },
      style: small
    }, t('encoreEnCours')), /*#__PURE__*/React.createElement("button", {
      type: "button",
      onClick: () => setPicking({
        id: drink.id,
        time: localTime(new Date(proposal))
      }),
      style: small
    }, t('choisirLHeure'))), isPicking && /*#__PURE__*/React.createElement("div", {
      style: {
        display: 'flex',
        gap: 6,
        marginTop: 8,
        alignItems: 'center'
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        flex: 1
      }
    }, /*#__PURE__*/React.createElement(TimeField, {
      value: picking.time,
      onChange: t => setPicking({
        id: drink.id,
        time: t
      }),
      ariaLabel: t('heureDeFinDe', {
        name: drink.name
      })
    })), /*#__PURE__*/React.createElement("button", {
      type: "button",
      style: primary,
      onClick: () => {
        const iso = drinkEndedAtFor(drink.date, drink.time, picking.time || drink.time);
        finish(drink, Date.parse(iso));
      }
    }, t('valider'))));
  }), live.length > 1 && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      justifyContent: 'flex-end',
      marginTop: 6
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: finishAll,
    style: primary
  }, t('toutFini'))));
}

// ── Anniversaire (cahier des charges v4 § 3.5) ──────────────────────
// Le jour J, une fois par an (`profile.birthdayShownYear`), bandeau refermable.
const BIRTHDAY_SHOWN_KEY = 'profile.birthdayShownYear';
function BirthdayBanner() {
  const settings = useSettings();
  const reduced = useReducedMotion();
  const [age, setAge] = React.useState(null);
  React.useEffect(() => {
    if (age != null) return;
    const now = new Date();
    const a = birthdayToday(settings.userBirthDate, now);
    if (a == null || Number(settings[BIRTHDAY_SHOWN_KEY]) === now.getFullYear()) return;
    setAge(a);
    saveSetting(BIRTHDAY_SHOWN_KEY, now.getFullYear()).catch(() => {}); // reproposé au prochain lancement
  }, [settings.userBirthDate, settings[BIRTHDAY_SHOWN_KEY], age]);
  if (age == null || age === false) return null;
  return /*#__PURE__*/React.createElement("div", {
    role: "status",
    style: {
      margin: '0 18px 10px',
      display: 'flex',
      alignItems: 'center',
      gap: 4,
      background: T.accentSoft,
      border: `1px solid ${T.rule}`,
      borderRadius: 14,
      animation: reduced ? undefined : `alcoRise ${MOTION.base}ms ${MOTION.easeOut}`
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      padding: '12px 4px 12px 14px',
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: 18,
      color: T.ink
    }
  }, t('joyeuxAnniversaire'), ' ', age, ' ', t('ans')), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setAge(false),
    "aria-label": t('fermerLeMessageDAnniversaire'),
    style: {
      ...ghostButton,
      width: 40,
      height: 40,
      flexShrink: 0,
      display: 'grid',
      placeItems: 'center',
      color: T.muted,
      marginRight: 4
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.close,
    size: 14
  })));
}

// Mount the React app once the DOM is ready and the database has been opened.
async function mountAlcoNote() {
  // Wait for dbManager
  await waitForDb();

  // Apply persisted theme from DB if no localStorage override
  try {
    const stored = await window.dbManager.getSetting('theme');
    if (stored && THEMES[stored] && !localStorage.getItem('alconote.theme')) {
      applyTheme(stored);
    }
  } catch {}

  // Normalise les noms de catégorie hérités (NFC + trim, fusion des
  // doublons — snapshot + transaction côté DB) AVANT la migration d'icônes
  // qui matche par nom canonique. Idempotent, no-op après le premier run.
  try {
    await normalizeCategoryNamesOnce();
  } catch {}

  // Migrate any legacy name-keyed icon overrides to the id-keyed format
  // BEFORE seeding, so the preload below already reflects migrated glyphs
  // (no flash). Idempotent — a cheap no-op once done.
  try {
    await migrateCategoryIconsToId();
  } catch {}

  // Preload custom category icon overrides so the first paint already
  // shows them. The Provider reads this one-shot seed in its useState
  // initializer (single read — not a long-lived global mutable), then
  // refreshes from the DB on every dataBus.bump('cat-icons').
  try {
    window.__alcoCatIconsInitial = await loadCategoryIcons();
  } catch {}
  // Same one-shot seed for custom category colors (hue overrides) so the
  // first paint already shows them — no flash of default tint.
  try {
    window.__alcoCatColorsInitial = await loadCategoryColors();
  } catch {}
  const root = document.getElementById('root');
  if (!root) {
    console.error('AlcoNote: #root not found');
    return;
  }
  ReactDOM.createRoot(root).render(/*#__PURE__*/React.createElement(AppErrorBoundary, null, /*#__PURE__*/React.createElement(App, null)));
}

// Kick off mount after Babel finishes
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountAlcoNote);
} else {
  mountAlcoNote();
}
Object.assign(window, {
  App,
  AppShell,
  AppErrorBoundary,
  AppHeader,
  BottomNav,
  AddMenu,
  mountAlcoNote,
  scrollTabToTop,
  EventEditor,
  suggestDrinkEnd,
  liveDrinks,
  InProgressBanner,
  BirthdayBanner,
  BIRTHDAY_SHOWN_KEY
});