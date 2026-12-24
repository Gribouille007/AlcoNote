/* AUTO-GENERATED from proto/sessions.jsx — do not edit by hand. */
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
// sessions.jsx — Sessions de consommation : carte d'une session (Historique),
// « Modifier la session » (nom, avec qui), et page de statistiques d'UNE session.
//
// Une session = un épisode d'alcoolémie (de la sortie de 0 au retour à 0),
// calculé par le moteur Widmark UNIQUE `computeBACSessions` (bac-engine.jsx), via
// le cache `cachedBACSessions` (compare.jsx) : l'Historique, Stats et la page
// d'une session lisent les MÊMES objets — aucune recomputation par écran.
// Le NOM d'une session est accroché à ses boissons (data.jsx › § Noms de
// session) : il survit aux fusions/scissions/déplacements de la session.
//
// La page d'une session réutilise les sections de Stats (mêmes composants,
// mêmes calculs) avec un bag `sp` scopé à la session (`period: 'session'`),
// plus les siennes : chiffres (écarts vs la session moyenne), courbe à
// l'encre, comparaison à la session moyenne, pics, liste des boissons.

// ── Helpers purs (testables sous stub-globals) ────────────────────

// Paramètres Widmark du profil courant (mêmes défauts que StatsTab).
function widmarkParams(settings) {
  const s = settings || {};
  return {
    weight: Number(s.userWeight) || DEFAULT_WEIGHT_KG,
    gender: s.userGender || 'male'
  };
}

// Session « en cours » : commencée et pas encore revenue à 0 (sa fin est
// alors une PROJECTION sans nouvelle boisson).
function isSessionOngoing(s, nowMs = Date.now()) {
  return !!s && s.startTs <= nowMs && s.endTs > nowMs;
}
const _capFirst = str => str ? str.charAt(0).toUpperCase() + str.slice(1) : str;

// « Samedi 12 octobre » (+ année hors année courante).
function sessionDateLabel(startTs, now = new Date()) {
  const d = new Date(startTs);
  const base = `${FR_DAYS_LONG[d.getDay()]} ${d.getDate()} ${FR_MONTHS_LONG[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

// « sam. 12 20:00 » : l'instant avec son jour.
function sessionInstant(ts) {
  const d = new Date(ts);
  return `${FR_DAYS_SHORT[d.getDay()]}. ${d.getDate()} ${localTime(d)}`;
}

// « sam. 12 20:00 → dim. 13 19:39 » ; « sam. 12 20:00 → en cours ». Toujours
// les deux jours : une session passe souvent minuit, parfois plusieurs fois.
function sessionTimeRange(s, {
  ongoing = false
} = {}) {
  return `${sessionInstant(s.startTs)} → ${ongoing ? t('enCoursMin') : sessionInstant(s.endTs)}`;
}

// Titre : le nom s'il existe, sinon la date.
function sessionTitle(s, name, now = new Date()) {
  return name || sessionDateLabel(s.startTs, now);
}

// Durée (ms) passée STRICTEMENT au-dessus de `thr` sur une courbe affine par
// morceaux [{ ts, bac }] (sommets exacts de computeBACSessions).
function curveTimeAbove(curve, thr) {
  const c = curve || [];
  let total = 0;
  for (let i = 1; i < c.length; i++) {
    const a = c[i - 1],
      b = c[i];
    const dt = b.ts - a.ts;
    if (dt <= 0) continue;
    const ia = a.bac > thr,
      ib = b.bac > thr;
    if (ia && ib) total += dt;else if (ia !== ib) {
      const f = (thr - a.bac) / (b.bac - a.bac); // instant du croisement
      total += ia ? dt * f : dt * (1 - f);
    }
  }
  return total;
}

// Instant (ms) du DERNIER passage sous `thr` (null si la courbe ne l'a jamais
// dépassé) pour un seuil donné.
function curveLastDropBelow(curve, thr) {
  const c = curve || [];
  for (let i = c.length - 1; i >= 0; i--) {
    if (c[i].bac > thr + 1e-9) {
      const a = c[i],
        b = c[i + 1];
      if (!b) return a.ts;
      const f = (a.bac - thr) / Math.max(1e-12, a.bac - b.bac);
      return a.ts + (b.ts - a.ts) * f;
    }
  }
  return null;
}

// Instant (ms) de la dernière boisson ALCOOLISÉE déjà bue : les 0 % et les
// saisies postérieures à `nowMs` sont ignorées. null s'il n'y en a aucune.
function lastAlcoholTs(drinks, nowMs = Date.now()) {
  let last = null;
  for (const d of drinks || []) {
    if (!(Number(d.alcoholContent) > 0)) continue;
    const ts = d._ts != null ? d._ts : new Date(`${d.date}T${d.time}`).getTime();
    if (Number.isFinite(ts) && ts <= nowMs && (last == null || ts > last)) last = ts;
  }
  return last;
}

// « à l'instant », « 42 min », « 1h05 » : durée écoulée, sans jugement.
function fmtElapsedSince(ms) {
  const min = Math.floor(Math.max(0, ms) / 60_000);
  if (min < 1) return t('aLInstant2');
  if (min < 60) return t('ilYAMin', {
    n: min
  });
  return t('ilYAPhrase', {
    phrase: fmtDurationHM(min / 60)
  });
}

// Chiffres d'une session (mêmes helpers que Stats : aggregateGeneral,
// computeSpendingSummary). `spend` null = aucun prix saisi.
function sessionMetrics(s, nowMs = Date.now()) {
  const drinks = s && s.drinks || [];
  const agg = aggregateGeneral(drinks);
  const spending = computeSpendingSummary(drinks);
  const ongoing = isSessionOngoing(s, nowMs);
  return {
    durationMs: Math.max(0, s.endTs - s.startTs),
    elapsedMs: ongoing ? Math.max(0, nowMs - s.startTs) : null,
    drinkingMs: Math.max(0, (s.lastDrinkTs || s.startTs) - s.startTs),
    peakBac: s.peakBac || 0,
    avgBac: s.avgBac || 0,
    count: agg.count,
    volumeCl: agg.volumeCl,
    grams: agg.grams,
    uniqueCount: agg.uniqueCount,
    aboveLegalMs: curveTimeAbove(s.curve, BAC_LEGAL_LIMIT),
    spend: spending.count ? spending.total : null,
    ongoing,
    prices: priceCoverage(drinks),
    lastAlcoholTs: lastAlcoholTs(drinks, nowMs),
    nowMs
  };
}

// « Session moyenne » : moyenne de chaque chiffre sur les AUTRES sessions
// terminées (la session affichée et une session en cours, partielle, sont
// exclues). La dépense moyenne ne compte que les sessions avec un prix.
// null quand il n'y a aucune autre session.
const SESSION_BASELINE_KEYS = ['durationMs', 'peakBac', 'avgBac', 'count', 'volumeCl', 'grams', 'uniqueCount', 'aboveLegalMs', 'spend'];
function sessionBaseline(allSessions, excludeId, nowMs = Date.now()) {
  // Sessions « légères » (taux resté à 0) exclues : la session moyenne est
  // celle d'un épisode d'alcoolémie.
  const others = (allSessions || []).filter(s => s.id !== excludeId && !s.light && s.startTs <= nowMs && !isSessionOngoing(s, nowMs));
  if (!others.length) return null;
  const sums = {},
    ns = {};
  for (const s of others) {
    const m = sessionMetrics(s, nowMs);
    for (const k of SESSION_BASELINE_KEYS) {
      if (m[k] == null) continue;
      sums[k] = (sums[k] || 0) + m[k];
      ns[k] = (ns[k] || 0) + 1;
    }
  }
  const mean = {
    n: others.length
  };
  for (const k of SESSION_BASELINE_KEYS) mean[k] = ns[k] ? sums[k] / ns[k] : null;
  return mean;
}

// Écart relatif (%) à une référence ; null sans référence exploitable.
function pctVsBaseline(cur, base) {
  if (cur == null || base == null || base === 0) return null;
  return (cur - base) / base * 100;
}

// Repas / grignotages / vomis de la session → marqueurs de la courbe.
// Les mesures d'éthylotest deviennent des POINTS (taux mesuré, plein si
// retenu pour la calibration, creux sinon) ; `calibPoints` : useCalibration().points.
function sessionEventMarkers(s, events, calibPoints = []) {
  if (!s || !events || !events.length) return [];
  return events.filter(e => {
    const ts = eventTs(e);
    return ts >= s.startTs && ts <= s.endTs;
  }).map(e => {
    const ts = eventTs(e);
    if (e.type === 'breath') {
      const p = calibPoints.find(x => x.event.id === e.id);
      const bac = breathToBlood(e.value, e.unit);
      return {
        ts,
        bac: Number.isFinite(bac) ? bac : 0,
        ok: !!(p && p.ok),
        color: T.ink,
        label: t('ethylotestMgL', {
          v: Math.round(bac),
          v2: p && !p.ok ? t('nonRetenue2') : ''
        })
      };
    }
    return {
      ts,
      color: e.type === 'vomit' ? T.bacDanger : T.good,
      label: (EVENT_TYPES[e.type] || EVENT_TYPES.meal).label
    };
  });
}

// Boissons par heure DE LA SESSION, dans l'ordre chronologique (une soirée
// qui passe minuit reste continue : 22h, 23h, 0h, 1h…), de l'heure de la 1re
// boisson à celle de la dernière. Borné à 96 tranches (garde-fou). `of` :
// mesure additionnée (par défaut, un par boisson).
function sessionHourlyBuckets(s, of = () => 1) {
  const drinks = s && s.drinks || [];
  if (!drinks.length) return [];
  const start = new Date(s.startTs);
  start.setMinutes(0, 0, 0);
  const out = [];
  for (let d = new Date(start); d.getTime() <= s.lastDrinkTs && out.length < 96; d.setHours(d.getHours() + 1)) {
    const h = d.getHours();
    out.push({
      label: `${h}h`,
      fullLabel: `${h}h – ${(h + 1) % 24}h`,
      v: 0,
      ts: d.getTime()
    });
  }
  for (const dr of drinks) {
    const ts = dr._ts != null ? dr._ts : new Date(`${dr.date}T${dr.time}`).getTime();
    let i = out.length - 1;
    while (i > 0 && out[i].ts > ts) i--;
    out[i].v += of(dr);
  }
  return out;
}

// id de boisson → session (lookup O(1) pour l'Historique).
function sessionIndexByDrinkId(sessions) {
  const m = new Map();
  for (const s of sessions || []) for (const d of s.drinks || []) m.set(d.id, s);
  return m;
}

// Les `n` sessions autour de `id` (elle au milieu, sauf au bord), pour
// comparer les pics : au-delà, les barres deviennent illisibles.
function sessionNeighbours(allSessions, id, n = 12) {
  const list = (allSessions || []).filter(s => !s.light);
  const i = list.findIndex(s => s.id === id);
  if (i < 0) return [];
  const from = Math.max(0, Math.min(i - Math.floor(n / 2), list.length - n));
  return list.slice(from, from + n);
}

// Retrouve la session d'une page ouverte après un recalcul : même id, sinon
// la session qui contient une des boissons connues (l'id change quand une
// boisson est ajoutée AVANT la première, ou quand la première est supprimée).
function findSessionForView(allSessions, id, knownKeys) {
  const list = allSessions || [];
  const exact = list.find(s => s.id === id);
  if (exact) return exact;
  if (!knownKeys || !knownKeys.length) return null;
  const keys = new Set(knownKeys);
  return list.find(s => (s.drinks || []).some(d => keys.has(sessionDrinkKey(d)))) || null;
}

// ── Hooks ─────────────────────────────────────────────────────────

// Re-rend au retour à 0 de la session en cours (sa fin projetée) : le
// badge « En cours » tombe pile au bon moment, sans tick périodique.
function useSessionEndTick(sessions, now = Date.now()) {
  const [, bump] = React.useReducer(x => x + 1, 0);
  let nextEnd = null;
  for (const s of sessions || []) {
    if (isSessionOngoing(s, now) && (nextEnd == null || s.endTs < nextEnd)) nextEnd = s.endTs;
  }
  React.useEffect(() => {
    if (nextEnd == null) return undefined;
    const h = setTimeout(bump, Math.min(2147483000, Math.max(0, nextEnd - Date.now()) + 500));
    return () => clearTimeout(h);
  }, [nextEnd]);
  return now;
}

// Tick minute (courbe « en direct » d'une session en cours uniquement), plus
// un re-rendu au retour au premier plan : après une veille, les durées sont
// recalculées depuis l'horloge réelle sans attendre le prochain tick.
// Retourne l'instant du rendu : les heures d'une même image en partent
// toutes, au lieu de relire `Date.now()` chacune de leur côté.
function useMinuteTick(active) {
  const [, bump] = React.useReducer(x => x + 1, 0);
  React.useEffect(() => {
    if (!active) return undefined;
    const h = setInterval(bump, 60_000);
    const wake = () => {
      if (document.visibilityState !== 'hidden') bump();
    };
    document.addEventListener('visibilitychange', wake);
    return () => {
      clearInterval(h);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [active]);
  return Date.now();
}

// ── Historique : carte d'une session ──────────────────────────────
// Tout ce qui raconte la soirée ouvre sa page de stats ; le crayon et la ligne
// « avec qui » ouvrent la feuille « Modifier la session ».
const CARD_DOTS = 14;
const SessionCard = React.memo(function SessionCard({
  session: s,
  name,
  ongoing = false,
  selected = false,
  maxBac,
  onOpen,
  onEdit,
  index = 0
}) {
  useTheme(); // repaint sur bascule de thème malgré React.memo (cf. shared.jsx)
  useLang(); // idem pour la langue (I18N muté en place)
  useCatPalette(); // idem pour la teinte de catégorie
  const reduced = useReducedMotion();
  const {
    people
  } = usePeople();
  const nowMs = useMinuteTick(ongoing);
  const title = sessionTitle(s, name);
  const range = sessionTimeRange(s, {
    ongoing
  });
  const count = tn('nVerres', s.drinks.length);
  const peak = s.light ? t('sansAlcoolemie') : t('picMgL2', {
    v: Math.round(s.peakBac)
  });
  const small = {
    fontFamily: fontNum,
    fontSize: 11,
    color: T.ink2,
    whiteSpace: 'nowrap'
  };
  return /*#__PURE__*/React.createElement("div", {
    "data-hist-key": s.id,
    "data-session-card": s.id,
    style: {
      position: 'relative',
      marginBottom: 14,
      background: T.surface,
      borderRadius: 16,
      border: `1px solid ${selected ? T.ink : ongoing ? T.accentSoftBorder : T.rule}`,
      contentVisibility: 'auto',
      containIntrinsicSize: `auto ${onEdit ? 184 : 148}px`,
      ...staggerStyle(index, {
        reduced
      })
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onOpen(s),
    "aria-label": t('statistiquesDeLaSession2', {
      title,
      sub: `${range}, ${count}, ${peak}`
    }),
    style: {
      ...ghostButton,
      display: 'block',
      width: '100%',
      textAlign: 'left',
      padding: `14px 16px ${onEdit ? 4 : 14}px`
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: 20,
      letterSpacing: -0.3,
      lineHeight: 1.15,
      color: T.ink,
      paddingRight: onEdit ? 34 : 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, title), /*#__PURE__*/React.createElement("div", {
    style: {
      ...small,
      color: ongoing ? T.accent : T.ink2,
      marginTop: 4,
      marginBottom: 10
    }
  }, range), !s.light && /*#__PURE__*/React.createElement(SvgSessionSpark, {
    curve: s.curve,
    maxBac: maxBac,
    nowMs: ongoing ? nowMs : null
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      marginTop: 8
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      ...small,
      color: T.ink
    }
  }, count), /*#__PURE__*/React.createElement("span", {
    "aria-hidden": "true",
    style: {
      flex: 1,
      minWidth: 0,
      display: 'flex',
      gap: 4,
      overflow: 'hidden'
    }
  }, s.drinks.slice(0, CARD_DOTS).map((d, i) => /*#__PURE__*/React.createElement("span", {
    key: d.id || i,
    style: {
      width: 7,
      height: 7,
      borderRadius: 99,
      flexShrink: 0,
      background: catColor(d.category, 70)
    }
  }))), /*#__PURE__*/React.createElement("span", {
    style: small
  }, peak))), onEdit && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onEdit(s, name),
    "aria-label": t('modifierLaSession2', {
      title
    }),
    style: {
      ...ghostButton,
      position: 'absolute',
      top: 0,
      right: 0,
      width: 48,
      height: 48,
      display: 'grid',
      placeItems: 'center',
      color: T.ink2
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.edit,
    size: 16
  })), /*#__PURE__*/React.createElement(CompanionPills, {
    names: companionNames(sessionCompanionUids(s), people),
    onEdit: () => onEdit(s, name),
    style: {
      padding: '0 16px 6px'
    }
  })));
});

// ── Modifier une session : son nom, et avec qui ───────────────────
// Le nom est le titre lui-même, à taper directement ; vide = la date, que le
// champ montre en attendant. Rien n'est écrit avant « Enregistrer ».
function EditSessionSheet({
  session,
  name: initialName,
  onClose
}) {
  const [name, setName] = React.useState(initialName || '');
  const [uids] = React.useState(() => sessionCompanionUids(session));
  const [companions, setCompanions] = React.useState(uids);
  const commitRef = React.useRef(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState('');
  const [closing, close] = useSheetClose(onClose);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    setErr('');
    try {
      // D'abord : un nom à préciser arrête tout avant la moindre écriture.
      const next = await commitRef.current();
      const n = normalizeSessionName(name);
      if (n !== (initialName || '')) await setSessionName(session, n);
      if (next.length !== uids.length || next.some(u => !uids.includes(u))) {
        await setDrinksCompanions(session.drinks.map(d => d.id), next);
      }
      Toast.show(t('sessionModifiee'));
      close();
    } catch (e) {
      setErr(e && e.message ? e.message : t('erreur'));
      setBusy(false);
    }
  };
  return /*#__PURE__*/React.createElement(SheetOverlay, {
    onClose: close,
    closing: closing,
    label: t('modifierLaSession')
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.bg,
      color: T.ink,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      borderTop: `1px solid ${T.rule}`,
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden'
    }
  }, /*#__PURE__*/React.createElement("div", {
    "aria-hidden": "true",
    style: {
      padding: '10px 0 14px',
      display: 'grid',
      placeItems: 'center',
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      width: 36,
      height: 4,
      borderRadius: 99,
      background: T.rule
    }
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      overflowY: 'auto',
      padding: '0 20px 16px',
      flex: 1
    }
  }, /*#__PURE__*/React.createElement("label", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      borderBottom: `1px solid ${T.rule}`,
      paddingBottom: 8
    }
  }, /*#__PURE__*/React.createElement("input", {
    value: name,
    maxLength: SESSION_NAME_MAX,
    onChange: e => setName(e.target.value),
    onKeyDown: e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.currentTarget.blur();
      }
    },
    enterKeyHint: "done",
    autoCapitalize: "sentences",
    autoComplete: "off",
    placeholder: sessionDateLabel(session.startTs),
    "aria-label": t('nomDeLaSession'),
    style: {
      flex: 1,
      minWidth: 0,
      background: 'transparent',
      border: 'none',
      outline: 'none',
      padding: 0,
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: 30,
      letterSpacing: -0.4,
      lineHeight: 1.2,
      color: T.ink
    }
  }), /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'flex',
      color: T.ink2
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.edit,
    size: 16
  }))), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontNum,
      fontSize: 11,
      color: T.ink2,
      marginTop: 10
    }
  }, sessionTimeRange(session, {
    ongoing: isSessionOngoing(session)
  })), /*#__PURE__*/React.createElement("h2", {
    style: {
      margin: '24px 0 12px',
      fontSize: 14,
      fontWeight: 500,
      letterSpacing: -0.1
    }
  }, t('avecQui')), /*#__PURE__*/React.createElement(CompanionPicker, {
    value: companions,
    onChange: setCompanions,
    commitRef: commitRef
  }), err && /*#__PURE__*/React.createElement("div", {
    role: "alert",
    style: {
      color: T.accent2,
      background: T.dangerSoftBg,
      border: `1px solid ${T.dangerSoftBorder}`,
      padding: '8px 12px',
      borderRadius: 10,
      fontSize: 12,
      marginTop: 14
    }
  }, err)), /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '4px 20px calc(20px + env(safe-area-inset-bottom))',
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: save,
    disabled: busy,
    style: {
      width: '100%',
      height: 50,
      borderRadius: 14,
      border: 'none',
      fontFamily: 'inherit',
      background: T.accent,
      color: T.accentInk,
      fontSize: 14,
      fontWeight: 600,
      cursor: busy ? 'wait' : 'pointer',
      opacity: busy ? 0.5 : 1
    }
  }, busy ? t('enregistrement') : t('enregistrer')))));
}

// ── Ligne de session (liste « Sessions » de Stats) ────────────────
function SessionListRow({
  session: s,
  name,
  ongoing = false,
  onOpen,
  last
}) {
  const lvl = bacLevel(s.peakBac);
  const title = sessionTitle(s, name);
  const range = sessionTimeRange(s, {
      ongoing
    }),
    count = tn('nConsos', s.drinks.length);
  const Tag = onOpen ? 'button' : 'div';
  return /*#__PURE__*/React.createElement(Tag, _extends({}, onOpen ? {
    type: 'button',
    onClick: () => onOpen(s),
    'aria-label': t('statistiquesDeLaSession2', {
      title,
      sub: `${range}, ${count}`
    })
  } : {}, {
    style: {
      ...(onOpen ? ghostButton : {}),
      width: '100%',
      textAlign: 'left',
      display: 'flex',
      alignItems: 'center',
      gap: 12,
      padding: '12px 12px',
      borderBottom: last ? 'none' : `1px solid ${T.rule}`
    }
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      width: 10,
      height: 10,
      borderRadius: 99,
      background: lvl.color,
      flexShrink: 0,
      boxShadow: `0 0 8px ${withAlpha(lvl.color, 0.5)}`
    }
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: name ? 15 : 13,
      letterSpacing: -0.1,
      fontFamily: name ? fontSerif : fontSans,
      fontStyle: name ? 'italic' : 'normal',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, title), /*#__PURE__*/React.createElement("div", {
    style: {
      color: ongoing ? T.accent : T.muted,
      fontSize: 10.5,
      lineHeight: 1.35,
      fontFamily: fontNum,
      marginTop: 2,
      display: 'flex',
      flexWrap: 'wrap',
      columnGap: 10
    }
  }, /*#__PURE__*/React.createElement("span", null, range), /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted
    }
  }, count))), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 17,
      color: T.ink,
      letterSpacing: -0.3,
      whiteSpace: 'nowrap',
      flexShrink: 0
    }
  }, Math.round(s.peakBac), /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 9.5,
      color: T.muted,
      fontFamily: fontSans,
      marginLeft: 2
    }
  }, "mg/L")), onOpen && /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'flex',
      color: T.muted,
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.chevR,
    size: 14
  })));
}

// ── Résumé du lendemain ──────────────────────────────────────────
// Dernière session TERMINÉE (taux revenu à 0) de moins de 48 h, proposée une
// seule fois : « vue » est mémorisé par les uid de ses boissons (setting
// `session.recapSeen`), donc une correction (édition, ajout, id de session
// qui bouge) ne la fait pas revenir. Rien tant qu'une session est en cours ;
// les sessions « légères » (taux resté à 0) ne sont pas résumées.
const RECAP_SEEN_KEY = 'session.recapSeen';
const RECAP_MAX_AGE_MS = 48 * 3600_000;
function pendingRecapSession(allSessions, seenKeys, nowMs = Date.now()) {
  let last = null;
  for (const s of allSessions || []) {
    if (isSessionOngoing(s, nowMs)) return null;
    if (!s.light && s.endTs <= nowMs && (!last || s.endTs > last.endTs)) last = s;
  }
  if (!last || nowMs - last.endTs > RECAP_MAX_AGE_MS) return null;
  const seen = new Set(seenKeys || []);
  return (last.drinks || []).some(d => seen.has(sessionDrinkKey(d))) ? null : last;
}
function parseRecapSeen(raw) {
  try {
    const v = JSON.parse(raw || '[]');
    return Array.isArray(v) ? v : [];
  } catch (e) {
    return [];
  }
}

// Bandeau discret sous l'en-tête : un toucher ouvre la page de la session.
function LastSessionRecap({
  onOpen
}) {
  const {
    drinks
  } = useDrinks();
  const settings = useSettings();
  const names = useSessionNames();
  const {
    weight,
    gender
  } = widmarkParams(settings);
  const bacOpts = useBacOpts();
  const allSessions = React.useMemo(() => cachedBACSessions(drinks, weight, gender, bacOpts), [drinks, weight, gender, bacOpts]);
  // Tick minute + retour au premier plan : réévalue « terminée ».
  const now = useSessionEndTick(allSessions, useMinuteTick(true));
  const s = pendingRecapSession(allSessions, parseRecapSeen(settings[RECAP_SEEN_KEY]), now);
  const reduced = useReducedMotion();
  if (!s) return null;
  const seen = () => saveSetting(RECAP_SEEN_KEY, JSON.stringify((s.drinks || []).map(sessionDrinkKey).filter(Boolean)));
  const m = sessionMetrics(s, now);
  const name = resolveSessionName(s, names);
  const facts = [tn('nConsos', m.count), t('gDAlcoolPur', {
    v: Math.round(m.grams)
  })];
  if (m.spend != null) facts.push(fmtPrice(m.spend));
  return /*#__PURE__*/React.createElement("div", {
    role: "region",
    "aria-label": t('resumeDeLaDerniereSession'),
    style: {
      margin: '0 18px 10px',
      display: 'flex',
      alignItems: 'center',
      gap: 4,
      background: T.surface2,
      border: `1px solid ${T.rule}`,
      borderRadius: 14,
      animation: reduced ? undefined : `fade ${MOTION.base}ms ${MOTION.easeOut}`
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => {
      seen();
      onOpen(s.id);
    },
    "aria-label": t('ouvrirLaSession2', {
      sessionTitle: sessionTitle(s, name)
    }),
    style: {
      ...ghostButton,
      flex: 1,
      minWidth: 0,
      textAlign: 'left',
      padding: '10px 4px 10px 14px',
      minHeight: 44
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 10,
      letterSpacing: 0.3,
      textTransform: 'uppercase',
      color: T.muted,
      fontWeight: 500
    }
  }, t('derniereSession'), ' ', sessionTitle(s, name)), [sessionTimeRange(s), facts.join(' · ')].map(line => /*#__PURE__*/React.createElement("div", {
    key: line,
    style: {
      fontFamily: fontNum,
      fontSize: 11.5,
      color: T.ink2,
      marginTop: 3
    }
  }, line))), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: seen,
    "aria-label": t('fermerLeResume'),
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

// ── Page d'une session : sections propres ─────────────────────────

// Courbe de la session : événements, éthylotests et boissons posés dessus.
// En cours : le réalisé en plein, la descente prévue en pointillé.
function SessionCurve({
  session: s,
  metrics,
  height,
  ...rest
}) {
  const {
    events
  } = useEvents();
  const calib = useCalibration();
  const markers = React.useMemo(() => sessionEventMarkers(s, events, calib.points), [s, events, calib]);
  return /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: height
  }, width => /*#__PURE__*/React.createElement(SvgSessionCurve, _extends({
    curve: s.curve,
    width: width,
    height: height,
    nowMs: metrics.ongoing ? metrics.nowMs : null,
    focusTs: s.peakTs,
    markers: markers,
    drinks: s.drinks.map(d => ({
      ts: d._ts,
      color: catColor(d.category, 70)
    }))
  }, rest)));
}

// Chiffres de la session et écart à la session moyenne. La tuile choisie
// commande la figure du dessous : la courbe pour ce qui se lit sur le taux,
// des barres heure par heure pour ce qui se compte.
function SessionSummarySection({
  session: s,
  metrics: m,
  baseline: b,
  collapsed,
  toggleSection,
  hidePrice
}) {
  const [picked, setPicked] = React.useState(null);
  const d = k => b ? pctVsBaseline(m[k], b[k]) : null;
  const dur = ms => fmtDurationHM(ms / 3600_000);
  // En cours : ces chiffres comptent la descente prévue, le titre le dit.
  const prevu = m.ongoing ? t('prevu') : '';
  const bars = (id, key, extra) => {
    const g = GENERAL_MEASURES.find(x => x.id === id);
    return {
      id,
      l: g.label,
      of: g.of,
      fmt: g.fmt,
      delta: d(key),
      ...extra
    };
  };
  const cells = [...(s.light ? [] : [{
    id: 'peak',
    v: Math.round(m.peakBac),
    l: t('picMgL'),
    delta: d('peakBac'),
    title: s.peakTs > m.nowMs ? t('picPrevu', {
      v: sessionInstant(s.peakTs)
    }) : t('picAtteint', {
      v: sessionInstant(s.peakTs)
    })
  }, m.ongoing ? {
    id: 'duration',
    v: dur(m.elapsedMs),
    l: t('ecoule'),
    title: sessionTimeRange(s, {
      ongoing: true
    })
  } : {
    id: 'duration',
    v: dur(m.durationMs),
    l: t('duree'),
    delta: d('durationMs'),
    title: sessionTimeRange(s)
  }, {
    id: 'above',
    v: m.aboveLegalMs > 0 ? dur(m.aboveLegalMs) : '—',
    l: t('auDela05G'),
    delta: d('aboveLegalMs'),
    title: m.aboveLegalMs > 0 ? t('tempsAuDelaDe05') + prevu : t('jamaisAuDela')
  }]), bars('count', 'count', {
    v: m.count
  }), bars('grams', 'grams', {
    v: `${Math.round(m.grams)} g`
  }), bars('volume', 'volumeCl', {
    v: `${fmtDecimal(m.volumeCl / 100, 1, 1)} L`,
    of: x => toCl(x.quantity, x.unit),
    fmt: v => `${fmtDecimal(v)} cL`
  }), ...(!hidePrice && m.spend != null ? [{
    id: 'spend',
    v: fmtPrice(m.spend),
    l: t('depense'),
    delta: d('spend'),
    of: x => isPricedDrink(x) ? Number(x.price) : 0,
    fmt: fmtPrice
  }] : []), ...(s.light ? [] : [{
    id: 'avg',
    v: Math.round(m.avgBac),
    l: t('tauxMoyMgL'),
    delta: d('avgBac'),
    title: t('tauxMoyenMgL', {
      v: Math.round(m.avgBac)
    }) + prevu
  }]), bars('kcal', 'grams', {
    v: Math.round(m.grams * ETHANOL_KCAL_PER_G)
  })];
  const sel = cells.find(c => c.id === picked) || cells[0];
  const data = sel.of && sessionHourlyBuckets(s, sel.of);
  const title = sel.of ? `${sel.l} ${t('parHeure2')}` : sel.title;
  const pricesNote = !hidePrice && priceCoverageLabel(m.prices);
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "general",
    title: t('statistiquesGenerales'),
    collapsed: collapsed,
    toggleSection: toggleSection
  }, /*#__PURE__*/React.createElement("div", {
    role: "group",
    "aria-label": t('statistiquesGenerales'),
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(3, 1fr)',
      gap: 8
    }
  }, cells.map((c, i) => /*#__PURE__*/React.createElement(StatCell, {
    key: c.id,
    value: c.v,
    label: c.l,
    delta: c.delta,
    deltaVs: t('laSessionMoyenne'),
    period: "session",
    index: i,
    ink: true,
    selected: c === sel,
    onSelect: () => setPicked(c.id)
  }))), /*#__PURE__*/React.createElement(SectionNote, null, b ? tn('ecartsParRapportALa', b.n) : t('premiereSessionPasEncoreDe')), (m.ongoing || pricesNote) && /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 10,
      display: 'grid',
      gap: 6
    }
  }, pricesNote && /*#__PURE__*/React.createElement(StatRow, {
    label: m.spend == null ? t('depense') : t('prix'),
    value: m.spend == null ? t('aucunPrix', {
      pricesNote: pricesNote
    }) : pricesNote
  }), m.ongoing && /*#__PURE__*/React.createElement(StatRow, {
    label: t('derniereBoissonAlcoolisee'),
    value: m.lastAlcoholTs == null ? t('aucune2') : `${localTime(new Date(m.lastAlcoholTs))} · ${fmtElapsedSince(m.nowMs - m.lastAlcoholTs)}`
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 12.5,
      fontWeight: 500,
      letterSpacing: -0.1,
      margin: '14px 0 6px'
    }
  }, title), data ? /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 140
  }, w => /*#__PURE__*/React.createElement(SvgBarChart, {
    data: data,
    width: w,
    height: 140,
    color: T.ink,
    strongIndex: peakIndex(data.map(x => x.v)),
    formatTooltip: x => [x.fullLabel, sel.fmt(x.v)],
    ariaLabel: title
  })) : /*#__PURE__*/React.createElement(SessionCurve, {
    session: s,
    metrics: m,
    height: 190,
    above: sel.id === 'above',
    refBac: sel.id === 'avg' ? m.avgBac : null
  }));
}

// Courbe d'alcoolémie DE la session (sommets exacts du moteur), jamais le
// taux en direct.
function SessionBacSection({
  session: s,
  metrics,
  collapsed,
  toggleSection,
  onEditDrink
}) {
  const ongoing = metrics.ongoing;
  const legalTs = React.useMemo(() => curveLastDropBelow(s.curve, BAC_LEGAL_LIMIT), [s]);
  const clock = ts => localTime(new Date(ts));
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "bac",
    title: t('alcoolemie'),
    collapsed: collapsed,
    toggleSection: toggleSection,
    action: ongoing ? /*#__PURE__*/React.createElement(ScopeChip, {
      label: t('enCours3')
    }) : !s.light && /*#__PURE__*/React.createElement("span", {
      style: {
        fontFamily: fontNum,
        fontSize: 11,
        color: T.ink2
      }
    }, t('picA', {
      v: sessionInstant(s.peakTs)
    }))
  }, s.light ?
  /*#__PURE__*/
  // Session « légère » (sans alcool / très peu alcoolisée) : le taux
  // est resté à 0 — pas de courbe plate trompeuse, une phrase.
  React.createElement(SectionEmpty, null, t('tauxDAlcoolemieResteA')) : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: 40,
      letterSpacing: -0.8,
      lineHeight: 1,
      color: T.ink
    }
  }, Math.round(s.peakBac), /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: fontNum,
      fontStyle: 'normal',
      fontSize: 11,
      letterSpacing: 0,
      color: T.ink2,
      marginLeft: 5
    }
  }, "mg/L")), /*#__PURE__*/React.createElement(SessionCurve, {
    session: s,
    metrics: metrics,
    height: 210
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(2, 1fr)',
      gap: '6px 14px',
      marginTop: 12
    }
  }, /*#__PURE__*/React.createElement(StatRow, {
    label: t('debut'),
    value: clock(s.startTs)
  }), /*#__PURE__*/React.createElement(StatRow, {
    label: t('pic'),
    value: `${clock(s.peakTs)}${s.peakTs > metrics.nowMs ? t('prevu') : ''}`
  }), /*#__PURE__*/React.createElement(StatRow, {
    label: t('sous05GL'),
    value: legalTs == null ? t('jamaisAuDela') : clock(legalTs)
  }), /*#__PURE__*/React.createElement(StatRow, {
    label: t('retourA0'),
    value: `${clock(s.endTs)}${ongoing ? t('prevu') : ''}`
  }))), onEditDrink && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => EventEditor.open({
      type: 'breath'
    }),
    style: {
      ...ghostButton,
      marginTop: 12,
      minHeight: 40,
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      color: T.accent,
      fontSize: 12,
      fontWeight: 600
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.breath,
    size: 14
  }), ' ', t('ajouterUneMesureDEthylotest')));
}

// Cette session contre la session moyenne, mesure par mesure.
function SessionVersusSection({
  session,
  metrics: m,
  baseline: b,
  collapsed,
  toggleSection
}) {
  if (!b || session.light) return null;
  const mgl = v => `${Math.round(v)} mg/L`,
    dur = v => v > 0 ? fmtDurationHM(v / 3600_000) : '0h';
  // En cours : ces chiffres comptent la descente à venir, comme dans Général.
  const prevu = m.ongoing ? t('prevu') : '';
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "session-versus",
    title: t('compareeALaSessionMoyenne'),
    collapsed: collapsed,
    toggleSection: toggleSection
  }, /*#__PURE__*/React.createElement(PairedMeters, {
    color: T.ink,
    names: [t('cetteSession'), t('sessionMoyenne')],
    rows: [{
      id: 'peak',
      label: t('pic') + (session.peakTs > m.nowMs ? t('prevu') : ''),
      cur: m.peakBac,
      prev: b.peakBac,
      fmt: mgl
    }, {
      id: 'avg',
      label: t('tauxMoyen') + prevu,
      cur: m.avgBac,
      prev: b.avgBac,
      fmt: mgl
    }, {
      id: 'duration',
      label: t('duree') + prevu,
      cur: m.durationMs,
      prev: b.durationMs,
      fmt: dur
    }, {
      id: 'above',
      label: t('auDela05G') + prevu,
      cur: m.aboveLegalMs,
      prev: b.aboveLegalMs,
      fmt: dur
    }]
  }));
}

// Pic de cette session au milieu de ses voisines.
function SessionPeaksSection({
  session,
  allSessions,
  collapsed,
  toggleSection
}) {
  const list = React.useMemo(() => sessionNeighbours(allSessions, session.id), [allSessions, session]);
  const data = React.useMemo(() => list.map(s => {
    const d = new Date(s.startTs);
    return {
      label: `${d.getDate()}/${d.getMonth() + 1}`,
      fullLabel: sessionDateLabel(s.startTs),
      v: Math.round(s.peakBac)
    };
  }), [list]);
  if (data.length < 2) return null;
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "session-peaks",
    title: t('picSessionParSession'),
    collapsed: collapsed,
    toggleSection: toggleSection
  }, /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 150
  }, w => /*#__PURE__*/React.createElement(SvgBarChart, {
    data: data,
    width: w,
    height: 150,
    color: T.ink,
    strongIndex: list.indexOf(session),
    mean: BAC_LEGAL_LIMIT,
    formatTooltip: x => [x.fullLabel, `${x.v} mg/L`],
    ariaLabel: t('picSessionParSession')
  })), /*#__PURE__*/React.createElement(ChartLegend, {
    items: [{
      label: t('cetteSession'),
      color: T.ink,
      dot: true
    }, {
      label: `${BAC_LEGAL_LIMIT} mg/L`,
      color: T.ink2,
      dashed: true
    }]
  }));
}

// Boissons bues pendant la session, dans l'ordre. Mes sessions : un tap
// ouvre l'édition de CETTE entrée, « + » la rajoute maintenant.
function SessionDrinksSection({
  session: s,
  collapsed,
  toggleSection,
  onEditDrink,
  onDirectAdd
}) {
  useCatPalette(); // pastilles de catégorie (repaint sur changement de teinte)
  const families = useFamilies();
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "session-drinks",
    title: t('boissonsDeLaSession'),
    collapsed: collapsed,
    toggleSection: toggleSection
  }, s.drinks.map((d, i) => {
    const time = localTime(new Date(d._ts));
    const family = onDirectAdd && families.find(f => sameFamily(d, f));
    return /*#__PURE__*/React.createElement("div", {
      key: d.id || i,
      style: {
        borderTop: `1px solid ${T.rule}`
      }
    }, /*#__PURE__*/React.createElement(TimeLine, {
      time: `${FR_DAYS_SHORT[new Date(d._ts).getDay()]}. ${time}`,
      timeWidth: 68,
      mark: drinkMark(d.category),
      name: d.name,
      meta: variantLabel({
        quantity: d.quantity,
        unit: d.unit,
        alcohol: d.alcoholContent
      }, true),
      onOpen: onEditDrink ? () => onEditDrink(d) : null,
      openLabel: t('modifier5', {
        name: d.name,
        localTime: time
      }),
      onAdd: family ? () => onDirectAdd(family) : null,
      addLabel: t('ajouterANouveau2', {
        name: d.name
      })
    }));
  }));
}

// ── Registre des sections de la page d'une session ────────────────
// `tab` : la vue (SESSION_TABS). `lead` : sections propres à la session,
// toujours en tête ; les autres sont des sections de Stats réutilisées TELLES
// QUELLES (bag `sp` scopé à la session, `period: 'session'`) et suivent
// l'ordre personnalisé de l'onglet Stats.
const SESSION_TABS = STATS_TABS.filter(x => x.id !== 'trends');
const SESSION_PAGE_SECTIONS = [{
  id: 'general',
  tab: 'general',
  Comp: SessionSummarySection,
  lead: true
}, {
  id: 'map',
  tab: 'general',
  Comp: MapSection,
  hide: f => f.hideMap
}, {
  id: 'bac',
  tab: 'bac',
  Comp: SessionBacSection,
  lead: true
}, {
  id: 'session-versus',
  tab: 'bac',
  Comp: SessionVersusSection,
  lead: true
}, {
  id: 'session-peaks',
  tab: 'bac',
  Comp: SessionPeaksSection,
  lead: true
}, {
  id: 'session-drinks',
  tab: 'drinks',
  Comp: SessionDrinksSection,
  lead: true
}, {
  id: 'category',
  tab: 'drinks',
  Comp: CategorySection
}, {
  id: 'top',
  tab: 'drinks',
  Comp: TopDrinksSection
}, {
  id: 'spending',
  tab: 'drinks',
  Comp: SpendingSection,
  hide: f => f.hidePrice
}];
// Sections de Stats SANS objet sur une seule session — décision consciente,
// testée : toute section de STATS_SECTIONS figure dans l'une des deux listes.
const SESSION_EXCLUDED_SECTIONS = {
  get temporal() {
    return t('heuresLaCourbeLesMontre');
  },
  get heatmap() {
    return t('calendrierUneSeuleSoireeUne');
  },
  get sessions() {
    return t('listeDeSessionsLaPage');
  },
  get trends() {
    return t('tendancesDesMoisDeDonnees');
  },
  get recap() {
    return t('bilanCompareDeuxPeriodesDe');
  },
  get companions() {
    return t('compagnonsLaLigneAvecEn');
  },
  get projection() {
    return t('projectionLaPageMontre');
  },
  get distribution() {
    return t('distributionUneSeuleSession');
  }
};

// Ordre des sections de la page : têtes fixes, puis l'ordre de Stats.
// Les sections de Stats masquées par l'utilisateur (`hidden`) le sont aussi
// ici ; les têtes fixes de la page (`lead`) restent toujours visibles.
function sessionPageSectionOrder(statsOrder, flags = {}, hidden = null) {
  const visible = SESSION_PAGE_SECTIONS.filter(s => !(s.hide && s.hide(flags)) && (s.lead || !(hidden && hidden.includes(s.id))));
  const lead = visible.filter(s => s.lead);
  const rest = visible.filter(s => !s.lead);
  const rank = new Map((statsOrder || []).map((id, i) => [id, i]));
  rest.sort((a, b) => (rank.has(a.id) ? rank.get(a.id) : 999) - (rank.has(b.id) ? rank.get(b.id) : 999));
  return lead.concat(rest);
}

// ── Page de statistiques d'une session ────────────────────────────
// Vue plein écran (transition « page » comme la fiche ami), montée en portail
// sur <body> par l'Historique ou par Stats : elle lit les contextes de son
// parent React (MES boissons, ou celles d'un ami dans FriendStatsView).
// `canEdit` : nom, compagnons et boissons modifiables (mes sessions
// uniquement) ; `onDirectAdd` : « + » à côté de chaque boisson.
function SessionStatsView({
  sessionId,
  onClose,
  canEdit = false,
  onDirectAdd = null,
  hideMap = false,
  hidePrice = false,
  ownerName = null
}) {
  const reduced = useReducedMotion();
  const [closing, close] = useSheetClose(onClose);
  useBackButton(true, close);
  useCatPalette();
  const {
    drinks
  } = useDrinks();
  const settings = useSettings();
  const {
    weight,
    gender
  } = widmarkParams(settings);
  const bacOpts = useBacOpts();
  const allSessions = React.useMemo(() => cachedBACSessions(drinks, weight, gender, bacOpts), [drinks, weight, gender, bacOpts]);
  // Suivi de la session à travers les recalculs (id puis boissons connues).
  const knownRef = React.useRef([]);
  const session = React.useMemo(() => findSessionForView(allSessions, sessionId, knownRef.current), [allSessions, sessionId]);
  if (session) knownRef.current = (session.drinks || []).map(sessionDrinkKey).filter(Boolean);
  // Session disparue (toutes ses boissons supprimées) → la page se referme.
  React.useEffect(() => {
    if (!session) close();
  }, [session, close]);
  const names = useSessionNames();
  const name = canEdit ? resolveSessionName(session, names) : null;
  const ongoing = !!session && isSessionOngoing(session);
  // Session en cours : les chiffres (écoulé…) suivent le tick minute.
  const nowMs = useMinuteTick(ongoing);
  const minuteKey = ongoing ? Math.floor(nowMs / 60_000) : 0;
  const metrics = React.useMemo(() => session ? sessionMetrics(session, nowMs) : null, [session, minuteKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const baseline = React.useMemo(() => session ? sessionBaseline(allSessions, session.id) : null, [allSessions, session]);
  const [collapsed, setCollapsed] = React.useState(() => loadCollapsedSections('session'));
  const toggleSection = React.useCallback(id => {
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);else next.add(id);
      saveCollapsedSections(next, 'session');
      return next;
    });
  }, []);
  const [statsOrder] = useSectionOrder();
  const [hiddenSections] = useHiddenSections();
  const sections = React.useMemo(() => sessionPageSectionOrder(statsOrder, {
    hideMap,
    hidePrice
  }, hiddenSections), [statsOrder, hideMap, hidePrice, hiddenSections]);
  const [tab, setTab] = React.useState('general');
  const scrollRef = React.useRef(null);
  const [editing, setEditing] = React.useState(false);
  const [editDrink, setEditDrink] = React.useState(null);
  const sp = React.useMemo(() => {
    if (!session) return null;
    const sDrinks = session.drinks || [];
    const day = ts => {
      const d = new Date(ts);
      d.setHours(0, 0, 0, 0);
      return d;
    };
    return {
      collapsed,
      toggleSection,
      period: 'session',
      session,
      sessionName: name,
      drinks: sDrinks,
      allDrinks: drinks,
      prevDrinks: null,
      prevRange: null,
      prevFullDrinks: null,
      prevFullRange: null,
      settings,
      range: {
        start: day(session.startTs),
        end: day(session.lastDrinkTs)
      },
      anchor: new Date(session.startTs),
      onPickPeriod: null,
      hasPeriodData: true,
      agg: aggregateGeneral(sDrinks),
      prevAgg: null,
      sessions: [session],
      prevSessions: null,
      allSessions,
      streak: 0,
      streakRecord: 0,
      bourreMs: Math.max(0, session.endTs - session.startTs),
      prevBourreMs: null,
      weight,
      gender,
      bacAvailable: true,
      hidePrice,
      hideMap,
      metrics,
      baseline,
      onEditDrink: canEdit ? setEditDrink : null,
      onDirectAdd: canEdit ? onDirectAdd : null
    };
  }, [session, name, collapsed, toggleSection, drinks, settings, allSessions, weight, gender, hidePrice, hideMap, metrics, baseline, canEdit, onDirectAdd]);
  const title = session ? sessionTitle(session, name) : '';
  const sub = session ? [ownerName, sessionTimeRange(session, {
    ongoing
  })].filter(Boolean).join(' · ') : '';
  return /*#__PURE__*/React.createElement("div", {
    role: "dialog",
    "aria-modal": "true",
    "aria-label": t('session2', {
      title: title
    }),
    style: {
      position: 'fixed',
      inset: 0,
      zIndex: 61,
      background: T.bg,
      color: T.ink,
      display: 'flex',
      flexDirection: 'column',
      animation: pageAnimation(closing, reduced),
      pointerEvents: closing ? 'none' : undefined
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: 'calc(env(safe-area-inset-top) + 14px) 16px 8px',
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    "aria-label": t('retour'),
    style: {
      width: 40,
      height: 40,
      borderRadius: 12,
      background: T.surface2,
      display: 'grid',
      placeItems: 'center',
      color: T.ink,
      cursor: 'pointer',
      border: `1px solid ${T.rule}`,
      padding: 0,
      fontFamily: 'inherit',
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.back,
    size: 18
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: 20,
      color: T.ink,
      letterSpacing: -0.3,
      lineHeight: 1.15,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, title), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 11,
      color: ongoing ? T.accent : T.ink2,
      marginTop: 2,
      fontFamily: fontNum,
      lineHeight: 1.3
    }
  }, sub)), canEdit && session && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setEditing(true),
    "aria-label": t('modifierLaSession'),
    style: {
      width: 40,
      height: 40,
      borderRadius: 12,
      background: T.accentSoft,
      display: 'grid',
      placeItems: 'center',
      cursor: 'pointer',
      border: `1px solid ${T.accentSoftBorder}`,
      padding: 0,
      fontFamily: 'inherit',
      color: T.accent,
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.edit,
    size: 17
  }))), /*#__PURE__*/React.createElement(StatsTabBar, {
    tabs: SESSION_TABS,
    active: tab,
    label: t('vueDeLaSession'),
    onChange: id => {
      setTab(id);
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
    }
  }), /*#__PURE__*/React.createElement("div", {
    ref: scrollRef,
    style: {
      flex: 1,
      overflow: 'auto',
      padding: '14px 16px calc(40px + env(safe-area-inset-bottom))'
    }
  }, sp && canEdit && tab === 'general' && /*#__PURE__*/React.createElement(SessionCompanionsRow, {
    session: session,
    onEdit: () => setEditing(true)
  }), sp && sections.filter(x => x.tab === tab).map(({
    id,
    Comp
  }) => /*#__PURE__*/React.createElement(Comp, _extends({
    key: id
  }, sp)))), editing && session && /*#__PURE__*/React.createElement(EditSessionSheet, {
    key: session.id,
    session: session,
    name: name,
    onClose: () => setEditing(false)
  }), editDrink && /*#__PURE__*/React.createElement(EditEntrySheet, {
    key: editDrink.id,
    entry: editDrink,
    onClose: () => setEditDrink(null)
  }));
}

// Monture en portail : la page est `position: fixed` et ne doit dépendre
// d'aucun ancêtre transformé (onglet animé, fiche ami en transition).
function SessionStatsPortal(props) {
  if (typeof document === 'undefined' || !document.body) return null;
  return ReactDOM.createPortal(/*#__PURE__*/React.createElement(SessionStatsView, props), document.body);
}
Object.assign(window, {
  widmarkParams,
  isSessionOngoing,
  _capFirst,
  sessionDateLabel,
  sessionInstant,
  sessionTimeRange,
  sessionTitle,
  curveTimeAbove,
  curveLastDropBelow,
  sessionMetrics,
  lastAlcoholTs,
  fmtElapsedSince,
  sessionBaseline,
  SESSION_BASELINE_KEYS,
  pctVsBaseline,
  sessionEventMarkers,
  sessionHourlyBuckets,
  sessionIndexByDrinkId,
  sessionNeighbours,
  findSessionForView,
  useSessionEndTick,
  useMinuteTick,
  SessionCard,
  EditSessionSheet,
  SessionListRow,
  SessionSummarySection,
  SessionBacSection,
  SessionVersusSection,
  SessionPeaksSection,
  SessionDrinksSection,
  SESSION_TABS,
  SESSION_PAGE_SECTIONS,
  SESSION_EXCLUDED_SECTIONS,
  sessionPageSectionOrder,
  SessionStatsView,
  SessionStatsPortal,
  pendingRecapSession,
  parseRecapSeen,
  LastSessionRecap,
  RECAP_SEEN_KEY
});