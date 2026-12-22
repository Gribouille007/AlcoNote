/* AUTO-GENERATED from proto/sessions.jsx — do not edit by hand. */
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
// sessions.jsx — Sessions de consommation : Historique « Par session »,
// renommage, et page de statistiques d'UNE session.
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
// plus trois sections propres : résumé (écarts vs la session moyenne),
// courbe d'alcoolémie DE la session, liste des boissons.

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

// « Sam. 12 oct. » (+ année hors année courante).
function sessionShortDate(startTs, now = new Date()) {
  const d = new Date(startTs);
  const base = `${_capFirst(FR_DAYS_SHORT[d.getDay()])}. ${d.getDate()} ${FR_MONTHS_DOTTED[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

// « 21:30 → 03:10 » ; « 21:30 → en cours » ; « (+N j) » quand la session
// dure 24 h ou plus (sinon « 21:00 → 22:00 » serait ambigu).
function sessionTimeRange(s, {
  ongoing = false
} = {}) {
  const a = localTime(new Date(s.startTs));
  if (ongoing) return `${a} → ${t('enCoursMin')}`;
  const b = localTime(new Date(s.endTs));
  const days = Math.floor((s.endTs - s.startTs) / 86400_000);
  return days >= 1 ? `${a} → ${b} (+${days} j)` : `${a} → ${b}`;
}
function sessionCountsLabel(s) {
  const n = (s.drinks || []).length;
  if (s.light) return t('consoSansAlcoolemie', {
    consos: tn('nConsos', n)
  });
  return t('consoPicMgL', {
    consos: tn('nConsos', n),
    v2: Math.round(s.peakBac || 0)
  });
}

// Titre : le nom s'il existe, sinon la date (toujours unique : deux sessions
// ne commencent jamais au même instant, et le sous-titre porte l'heure).
function sessionTitle(s, name, now = new Date()) {
  return name || sessionDateLabel(s.startTs, now);
}

// Sous-titre : (date courte si nommée) · plage horaire · consos · pic.
function sessionSubtitle(s, name, {
  ongoing = false,
  now = new Date()
} = {}) {
  const parts = [];
  if (name) parts.push(sessionShortDate(s.startTs, now));
  parts.push(sessionTimeRange(s, {
    ongoing
  }));
  parts.push(sessionCountsLabel(s));
  return parts.join(' · ');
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

// Courbe d'une session pour SvgBACProjection : t en heures relatives à
// `refMs` (maintenant pour une session en cours, sa fin sinon).
// Repas / grignotages / vomis de la session → marqueurs de la courbe.
// Les mesures d'éthylotest deviennent des POINTS (taux mesuré, plein si
// retenu pour la calibration, creux sinon) ; `calibPoints` : useCalibration().points.
function sessionEventMarkers(s, events, refMs, calibPoints = []) {
  if (!s || !events || !events.length) return [];
  return events.filter(e => {
    const ts = eventTs(e);
    return ts >= s.startTs && ts <= s.endTs;
  }).map(e => {
    const t = (eventTs(e) - refMs) / 3600_000;
    if (e.type === 'breath') {
      const p = calibPoints.find(x => x.event.id === e.id);
      const bac = breathToBlood(e.value, e.unit);
      return {
        t,
        bac: Number.isFinite(bac) ? bac : 0,
        ok: !!(p && p.ok),
        color: T.ink,
        label: I18N.t('ethylotestMgL', {
          v: Math.round(bac),
          v2: p && !p.ok ? I18N.t('nonRetenue2') : ''
        })
      };
    }
    return {
      t,
      color: e.type === 'vomit' ? T.bacDanger : T.good,
      label: (EVENT_TYPES[e.type] || EVENT_TYPES.meal).label
    };
  });
}
function sessionCurvePoints(s, refMs) {
  return (s && s.curve || []).map(p => ({
    t: (p.ts - refMs) / 3600_000,
    bac: p.bac
  }));
}

// Boissons par heure DE LA SESSION, dans l'ordre chronologique (une soirée
// qui passe minuit reste continue : 22h, 23h, 0h, 1h…), de l'heure de la 1re
// boisson à celle de la dernière. Borné à 96 tranches (garde-fou).
function sessionHourlyBuckets(s) {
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
    out[i].v += 1;
  }
  return out;
}

// id de boisson → session (lookup O(1) pour l'Historique).
function sessionIndexByDrinkId(sessions) {
  const m = new Map();
  for (const s of sessions || []) for (const d of s.drinks || []) m.set(d.id, s);
  return m;
}

// Regroupe des entrées d'Historique (triées, plus récente d'abord) par
// session : [{ key, session, entries, totalCl }]. Les boissons hors de toute
// session (taux resté à 0 : sans alcool bue à jeun…) forment des groupes
// « hors session » CONSÉCUTIFS (clé = 1re entrée) — jamais déplacés au-dessus
// d'une session qu'ils ne chevauchent pas.
function groupEntriesBySession(entries, sessions, byDrinkId = null) {
  const index = byDrinkId || sessionIndexByDrinkId(sessions);
  const groups = [];
  const bySession = new Map();
  let lastLoose = null;
  for (const e of entries || []) {
    const s = index.get(e.id) || null;
    let g;
    if (s) {
      g = bySession.get(s.id);
      if (!g) {
        g = {
          key: s.id,
          session: s,
          entries: [],
          totalCl: 0
        };
        bySession.set(s.id, g);
        groups.push(g);
      }
      lastLoose = null;
    } else {
      if (!lastLoose) {
        lastLoose = {
          key: 'hors::' + e.ts + '::' + e.id,
          session: null,
          entries: [],
          totalCl: 0
        };
        groups.push(lastLoose);
      }
      g = lastLoose;
    }
    g.entries.push(e);
    g.totalCl += toCl(e.family.quantity, e.family.unit);
  }
  return groups;
}

// Même session « en valeur » pour l'affichage d'un en-tête de groupe.
function _sameSessionSummary(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.id === b.id && a.startTs === b.startTs && a.endTs === b.endTs && a.peakBac === b.peakBac && a.lastDrinkTs === b.lastDrinkTs && (a.drinks || []).length === (b.drinks || []).length;
}

// Références stables des groupes (cf. stabilizeDayGroups) : un groupe est
// réutilisé tel quel quand ses entrées (mêmes objets), son nom, son état
// « en cours » et les chiffres de sa session n'ont pas bougé — les SessionGroup
// (React.memo) sautent alors leur rendu. → { groups, byKey }.
function stabilizeSessionGroups(groups, prevByKey) {
  const byKey = new Map();
  const out = (groups || []).map(g => {
    const p = prevByKey && prevByKey.get(g.key);
    const same = p && p.name === g.name && p.ongoing === g.ongoing && _sameSessionSummary(p.session, g.session) && p.entries.length === g.entries.length && p.entries.every((e, i) => e === g.entries[i]);
    const keep = same ? p : g;
    byKey.set(g.key, keep);
    return keep;
  });
  return {
    groups: out,
    byKey
  };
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

// ── Historique « Par session » : en-tête de groupe ────────────────
// Carte d'une session : le nom (ou la date) en grand titre serif, la pastille
// couleur du pic, la plage horaire et les chiffres. Toute la ligne ouvre la
// page de stats de la session ; le crayon (frère, pas imbriqué) la renomme.
const SessionGroup = React.memo(function SessionGroup({
  group,
  name,
  ongoing = false,
  onOpenSession,
  onRenameSession,
  onOpenEntry,
  onDirectAdd,
  onDelete,
  first,
  index = 0,
  events = null,
  readOnly = false
}) {
  useTheme(); // repaint sur bascule de thème malgré React.memo (cf. shared.jsx)
  useLang(); // idem pour la langue (I18N muté en place)
  const reduced = useReducedMotion();
  const s = group.session;
  const entries = group.entries;
  const lvl = s ? bacLevel(s.peakBac) : null;
  const title = s ? sessionTitle(s, name) : _capFirst(fmtDayHeader(new Date(entries[0].ts.slice(0, 10) + 'T00:00')));
  // Deux lignes explicites : quand/combien de temps, puis combien — une seule
  // ligne se tronquait en plein milieu des chiffres (« 5 con… »).
  const when = s ? `${name ? sessionShortDate(s.startTs) + ' · ' : ''}${sessionTimeRange(s, {
    ongoing
  })}` : t('horsSessionTauxResteA');
  const what = s ? sessionCountsLabel(s) : tn('nBoissons', entries.length);
  const sub = `${when} · ${what}`;
  const headerBox = {
    display: 'flex',
    alignItems: 'stretch',
    background: T.surface,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    borderTop: `1px solid ${T.rule}`,
    borderLeft: `1px solid ${T.rule}`,
    borderRight: `1px solid ${T.rule}`,
    position: 'relative',
    zIndex: 2
  };
  const titleBlock = /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: s && name ? 20 : 18,
      color: s ? T.ink : T.ink2,
      fontStyle: s && name ? 'italic' : 'normal',
      letterSpacing: -0.3,
      lineHeight: 1.05,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis'
    }
  }, title), [when, what].map((line, i) => /*#__PURE__*/React.createElement("div", {
    key: i,
    style: {
      fontSize: 10,
      color: T.muted,
      letterSpacing: 0.4,
      marginTop: i === 0 ? 4 : 2,
      fontFamily: fontNum,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis'
    }
  }, line)));
  return /*#__PURE__*/React.createElement("div", {
    "data-session-group": s ? s.id : 'hors',
    style: {
      marginTop: first ? 4 : 14,
      marginBottom: 4,
      position: 'relative',
      contentVisibility: 'auto',
      containIntrinsicSize: 'auto 200px',
      ...staggerStyle(index, {
        reduced
      })
    }
  }, s ? /*#__PURE__*/React.createElement("div", {
    style: headerBox
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onOpenSession && onOpenSession(s),
    "aria-label": t('statistiquesDeLaSession', {
      title: title,
      sub: sub,
      v: ongoing ? t('enCoursSuffixe') : ''
    }),
    style: {
      ...ghostButton,
      flex: 1,
      minWidth: 0,
      textAlign: 'left',
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      padding: '12px 4px 12px 12px'
    }
  }, /*#__PURE__*/React.createElement("span", {
    "aria-hidden": "true",
    style: {
      width: 10,
      height: 10,
      borderRadius: 99,
      background: lvl.color,
      flexShrink: 0,
      boxShadow: `0 0 8px ${withAlpha(lvl.color, 0.5)}`
    }
  }), titleBlock, ongoing && /*#__PURE__*/React.createElement("span", {
    style: {
      flexShrink: 0,
      fontSize: 9.5,
      letterSpacing: 0.3,
      textTransform: 'uppercase',
      fontWeight: 600,
      color: T.accent,
      background: T.accentSoft,
      border: `1px solid ${T.accentSoftBorder}`,
      borderRadius: 99,
      padding: '2px 8px'
    }
  }, t('enCours3')), /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'flex',
      color: T.muted,
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.chevR,
    size: 16
  }))), onRenameSession && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onRenameSession(s, name),
    "aria-label": t('laSession', {
      v: name ? t('renommer') : t('nommer'),
      title: title
    }),
    style: {
      ...ghostButton,
      flexShrink: 0,
      padding: '0 12px 0 6px',
      display: 'flex',
      alignItems: 'center',
      color: name ? T.accent : T.muted
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      width: 30,
      height: 30,
      borderRadius: 10,
      background: T.surface2,
      border: `1px solid ${T.rule}`,
      display: 'grid',
      placeItems: 'center'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.edit,
    size: 14
  })))) : /*#__PURE__*/React.createElement("div", {
    style: {
      ...headerBox,
      alignItems: 'center',
      gap: 10,
      padding: '10px 12px'
    }
  }, /*#__PURE__*/React.createElement("span", {
    "aria-hidden": "true",
    style: {
      width: 10,
      height: 10,
      borderRadius: 99,
      flexShrink: 0,
      border: `1px dashed ${T.muted}`
    }
  }), titleBlock), /*#__PURE__*/React.createElement("div", {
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
      borderTop: `1px solid ${T.rule}`,
      marginLeft: -24,
      overflow: 'hidden'
    }
  }, /*#__PURE__*/React.createElement(TimelineRows, {
    entries: entries,
    events: events,
    readOnly: readOnly,
    onOpenEntry: onOpenEntry,
    onDirectAdd: onDirectAdd,
    onDelete: onDelete
  }))));
});

// ── Renommer une session ──────────────────────────────────────────
function RenameSessionSheet({
  session,
  name: initialName,
  onClose
}) {
  const [name, setName] = React.useState(initialName || '');
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState('');
  const savingRef = React.useRef(false);
  const [closing, close] = useSheetClose(onClose);
  const ongoing = isSessionOngoing(session);
  const commit = async value => {
    if (savingRef.current) return;
    savingRef.current = true;
    setBusy(true);
    setErr('');
    try {
      const n = normalizeSessionName(value);
      await setSessionName(session, n);
      Toast.show(n ? t('sessionRenommee') : t('nomDeLaSessionRetire'));
      close();
    } catch (e) {
      setErr(e && e.message ? e.message : t('erreur'));
    } finally {
      setBusy(false);
      savingRef.current = false;
    }
  };

  // Dialogue compact posé dans le HAUT de l'écran (`side="top"`) : le champ
  // est déjà au-dessus du clavier, donc rien ne bouge quand celui-ci s'ouvre,
  // change de hauteur ou se ferme. (L'ancienne sheet ancrée en bas devait
  // être ré-épinglée à chaque mouvement du clavier : tout le bloc sautait.)
  return /*#__PURE__*/React.createElement(SheetOverlay, {
    onClose: close,
    closing: closing,
    side: "top",
    label: t('nommerLaSession')
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.bg,
      color: T.ink,
      borderRadius: 18,
      border: `1px solid ${T.rule}`,
      boxShadow: DIALOG_SHADOW,
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '18px 18px 12px'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'flex-start',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0,
      fontFamily: fontSerif,
      fontSize: 22,
      color: T.ink,
      letterSpacing: -0.3,
      fontStyle: 'italic',
      lineHeight: 1.1
    }
  }, initialName ? t('renommerLaSession') : t('nommerLaSession')), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    "aria-label": t('fermer'),
    style: {
      width: 30,
      height: 30,
      borderRadius: 99,
      background: T.surface2,
      flexShrink: 0,
      display: 'grid',
      placeItems: 'center',
      color: T.ink2,
      cursor: 'pointer',
      border: 'none',
      padding: 0,
      fontFamily: 'inherit'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.close,
    size: 14
  }))), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10.5,
      fontFamily: fontNum,
      letterSpacing: 0.3,
      marginTop: 6,
      lineHeight: 1.5
    }
  }, /*#__PURE__*/React.createElement("div", null, sessionShortDate(session.startTs), " \xB7 ", sessionTimeRange(session, {
    ongoing
  })), /*#__PURE__*/React.createElement("div", null, sessionCountsLabel(session)))), /*#__PURE__*/React.createElement("div", {
    style: {
      overflowY: 'auto',
      padding: '0 18px 16px',
      flex: 1
    }
  }, /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('nomDeLaSession')
  }, /*#__PURE__*/React.createElement("input", {
    value: name,
    autoFocus: true,
    maxLength: SESSION_NAME_MAX,
    onChange: e => setName(e.target.value),
    onKeyDown: e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (!busy) commit(name);
      }
    },
    enterKeyHint: "done",
    autoCapitalize: "sentences",
    autoComplete: "off",
    "aria-label": t('nomDeLaSession'),
    style: {
      ...inputBaseStyle(),
      fontSize: 17,
      padding: '12px 14px',
      border: `1px solid ${T.accent}`,
      boxShadow: `0 0 0 3px ${T.accentSoft}`
    }
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: 12,
      color: T.muted,
      fontSize: 10.5,
      lineHeight: 1.5,
      marginTop: -4
    }
  }, /*#__PURE__*/React.createElement("span", null, t('leNomSuitLesBoissons')), initialName && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: busy ? undefined : () => commit(''),
    disabled: busy,
    style: {
      ...ghostButton,
      flexShrink: 0,
      color: T.ink2,
      fontSize: 12,
      textDecoration: 'underline',
      textUnderlineOffset: 3,
      cursor: busy ? 'wait' : 'pointer',
      opacity: busy ? 0.5 : 1
    }
  }, t('retirerLeNom'))), err && /*#__PURE__*/React.createElement("div", {
    role: "alert",
    style: {
      color: T.accent2,
      background: T.dangerSoftBg,
      border: `1px solid ${T.dangerSoftBorder}`,
      padding: '8px 12px',
      borderRadius: 10,
      fontSize: 12,
      marginTop: 10
    }
  }, err)), /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '0 18px 18px',
      display: 'flex',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    style: {
      flex: 1,
      padding: '12px',
      textAlign: 'center',
      borderRadius: 12,
      background: T.surface2,
      color: T.ink2,
      fontSize: 13,
      cursor: 'pointer',
      border: `1px solid ${T.rule}`,
      fontFamily: 'inherit'
    }
  }, t('annuler')), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: busy ? undefined : () => commit(name),
    disabled: busy,
    style: {
      flex: 1.4,
      padding: '12px',
      textAlign: 'center',
      borderRadius: 12,
      background: T.accent,
      color: T.accentInk,
      fontSize: 13,
      fontWeight: 600,
      cursor: busy ? 'wait' : 'pointer',
      opacity: busy ? 0.5 : 1,
      border: 'none',
      fontFamily: 'inherit',
      boxShadow: `0 4px 18px ${withAlpha(T.accent, 0.4)}`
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
  const n = (s.drinks || []).length;
  const sub = t('conso', {
    v: name ? sessionShortDate(s.startTs) : sessionTimeRange(s, {
      ongoing
    }),
    consos: tn('nConsos', n)
  });
  const Tag = onOpen ? 'button' : 'div';
  return /*#__PURE__*/React.createElement(Tag, _extends({}, onOpen ? {
    type: 'button',
    onClick: () => onOpen(s),
    'aria-label': t('statistiquesDeLaSession2', {
      title: title,
      sub: sub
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
      color: T.muted,
      fontSize: 10.5,
      fontFamily: fontNum,
      marginTop: 2,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, sub)), ongoing && /*#__PURE__*/React.createElement("span", {
    style: {
      flexShrink: 0,
      fontSize: 9.5,
      letterSpacing: 0.3,
      textTransform: 'uppercase',
      fontWeight: 600,
      color: T.accent
    }
  }, t('enCours3')), /*#__PURE__*/React.createElement("div", {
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

// Résumé (remplace « Statistiques générales ») : chiffres de la session et
// écart à la session moyenne (badges Δ%).
function SessionSummarySection({
  session,
  metrics,
  baseline,
  collapsed,
  toggleSection,
  hidePrice
}) {
  const m = metrics,
    b = baseline;
  const d = k => b ? pctVsBaseline(m[k], b[k]) : null;
  const cells = [m.ongoing ? {
    v: fmtDurationHM(m.elapsedMs / 3600_000),
    l: t('ecoule'),
    icon: Ic.hourglass
  } : {
    v: fmtDurationHM(m.durationMs / 3600_000),
    l: t('duree'),
    delta: d('durationMs'),
    icon: Ic.hourglass
  }, {
    v: Math.round(m.peakBac),
    l: t('picMgL'),
    delta: d('peakBac')
  }, {
    v: m.count,
    l: t('consos'),
    delta: d('count')
  }, {
    v: `${(m.volumeCl / 100).toFixed(1)}L`,
    l: t('volume'),
    delta: d('volumeCl')
  }, {
    v: `${Math.round(m.grams)}g`,
    l: t('alcoolPur'),
    delta: d('grams')
  }, {
    v: Math.round(m.avgBac),
    l: t('tauxMoyMgL'),
    delta: d('avgBac')
  }, {
    v: m.aboveLegalMs > 0 ? fmtDurationHM(m.aboveLegalMs / 3600_000) : '—',
    l: t('auDela05G'),
    delta: d('aboveLegalMs')
  }, {
    v: m.uniqueCount,
    l: t('boissonsDiff'),
    delta: d('uniqueCount')
  }];
  if (!hidePrice && m.spend != null) cells.push({
    v: fmtPrice(m.spend),
    l: t('depense'),
    delta: d('spend')
  });
  const pricesNote = priceCoverageLabel(m.prices);
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "general",
    title: t('resumeDeLaSession'),
    sub: t('lesChiffresClesDeCette'),
    collapsed: collapsed,
    toggleSection: toggleSection
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(3, 1fr)',
      gap: 8
    }
  }, cells.map((c, i) => /*#__PURE__*/React.createElement(StatCell, {
    key: c.l,
    value: c.v,
    label: c.l,
    icon: c.icon,
    delta: c.delta,
    deltaVs: t('laSessionMoyenne'),
    period: "session",
    index: i
  }))), (m.ongoing || !hidePrice && pricesNote) && /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 10,
      display: 'grid',
      gap: 6
    }
  }, !hidePrice && pricesNote && /*#__PURE__*/React.createElement(StatRow, {
    label: m.spend == null ? t('depense') : t('prix'),
    value: m.spend == null ? t('aucunPrix', {
      pricesNote: pricesNote
    }) : pricesNote
  }), m.ongoing && /*#__PURE__*/React.createElement(StatRow, {
    label: t('derniereBoissonAlcoolisee'),
    value: m.lastAlcoholTs == null ? t('aucune2') : `${localTime(new Date(m.lastAlcoholTs))} · ${fmtElapsedSince(m.nowMs - m.lastAlcoholTs)}`
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10.5,
      marginTop: 10,
      fontStyle: 'italic',
      fontFamily: fontSerif,
      lineHeight: 1.5
    }
  }, b ? tn('ecartsParRapportALa', b.n) : t('premiereSessionPasEncoreDe')));
}

// Courbe d'alcoolémie DE la session (sommets exacts du moteur) — pas le
// taux en direct : une session passée se rejoue, une session en cours montre
// le réalisé (plein) et la descente projetée (pointillés).
function SessionBacSection({
  session: s,
  metrics,
  collapsed,
  toggleSection
}) {
  const ongoing = metrics.ongoing;
  const refMs = ongoing ? metrics.nowMs : s.endTs;
  const points = React.useMemo(() => sessionCurvePoints(s, refMs), [s, refMs]);
  const legalTs = React.useMemo(() => curveLastDropBelow(s.curve, BAC_LEGAL_LIMIT), [s]);
  const clock = ts => localTime(new Date(ts));
  const peakT = (s.peakTs - refMs) / 3600_000;
  const {
    events
  } = useEvents();
  const calib = useCalibration();
  const markers = React.useMemo(() => sessionEventMarkers(s, events, refMs, calib.points), [s, events, refMs, calib]);
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "bac",
    title: t('alcoolemie'),
    sub: t('courbeDeLaSessionModele'),
    collapsed: collapsed,
    toggleSection: toggleSection
  }, /*#__PURE__*/React.createElement(Card, null, ongoing && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      justifyContent: 'flex-end',
      marginBottom: 8
    }
  }, /*#__PURE__*/React.createElement(ScopeChip, {
    label: t('enCours3')
  })), s.light ?
  /*#__PURE__*/
  // Session « légère » (sans alcool / très peu alcoolisée) : le taux
  // est resté à 0 — pas de courbe plate trompeuse, une phrase.
  React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 12,
      padding: '14px 4px',
      textAlign: 'center',
      fontStyle: 'italic',
      fontFamily: fontSerif,
      lineHeight: 1.45
    }
  }, t('tauxDAlcoolemieResteA')) : /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 180
  }, width => /*#__PURE__*/React.createElement(SvgBACProjection, {
    points: points,
    width: width,
    height: bacChartHeight(width),
    nowMs: refMs,
    showNow: ongoing,
    focusDefaultT: ongoing ? 0 : peakT,
    markers: markers,
    ariaLabel: t('alcoolemieAuCoursDeLa')
  })), !s.light && /*#__PURE__*/React.createElement("div", {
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
    value: `${clock(s.peakTs)}${s.peakTs > refMs ? t('prevu') : ''}`
  }), /*#__PURE__*/React.createElement(StatRow, {
    label: t('sous05GL'),
    value: legalTs == null ? t('jamaisAuDela') : clock(legalTs)
  }), /*#__PURE__*/React.createElement(StatRow, {
    label: t('retourA0'),
    value: `${clock(s.endTs)}${ongoing ? t('prevu') : ''}`
  })), /*#__PURE__*/React.createElement("button", {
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
  }), ' ', t('ajouterUneMesureDEthylotest'))));
}

// Boissons bues pendant la session, dans l'ordre. Mes sessions : un tap
// ouvre l'édition de CETTE entrée.
function SessionDrinksSection({
  session: s,
  collapsed,
  toggleSection,
  onEditDrink,
  hidePrice
}) {
  useCatPalette(); // pastilles de catégorie (repaint sur changement de teinte)
  const drinks = s.drinks || [];
  const multiDay = drinks.some(d => d.date !== drinks[0].date);
  const n = drinks.length;
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "session-drinks",
    title: t('boissonsDeLaSession'),
    sub: t('consoDeA', {
      consos: tn('nConsos', n),
      localTime: localTime(new Date(s.startTs)),
      localTime2: localTime(new Date(s.lastDrinkTs))
    }),
    collapsed: collapsed,
    toggleSection: toggleSection
  }, /*#__PURE__*/React.createElement(Card, {
    style: {
      padding: '4px 4px'
    }
  }, drinks.map((d, i) => {
    const place = drinkPlaceLabel(d);
    const dt = new Date(d._ts != null ? d._ts : `${d.date}T${d.time}`);
    const row = /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
      style: {
        width: multiDay ? 72 : 40,
        flexShrink: 0,
        fontFamily: fontNum,
        fontSize: 11,
        color: T.ink2,
        whiteSpace: 'nowrap'
      }
    }, multiDay ? `${FR_DAYS_SHORT[dt.getDay()]}. ` : '', localTime(dt)), /*#__PURE__*/React.createElement("div", {
      style: {
        width: 8,
        height: 8,
        borderRadius: 99,
        background: catColor(d.category, 70),
        flexShrink: 0
      }
    }), /*#__PURE__*/React.createElement("div", {
      style: {
        flex: 1,
        minWidth: 0
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        fontSize: 14,
        color: T.ink,
        fontWeight: 500,
        letterSpacing: -0.1,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis'
      }
    }, d.name), /*#__PURE__*/React.createElement("div", {
      style: {
        color: T.muted,
        fontSize: 11.5,
        marginTop: 2,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis'
      }
    }, d.quantity, " ", d.unit, " \xB7 ", d.alcoholContent || 0, "\xB0", place ? ` · ${place}` : '')), !hidePrice && isPricedDrink(d) && /*#__PURE__*/React.createElement("div", {
      style: {
        fontFamily: fontNum,
        fontSize: 11,
        color: T.ink2,
        flexShrink: 0
      }
    }, fmtPrice(d.price)));
    const rowStyle = {
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      padding: '12px 10px',
      borderBottom: i === n - 1 ? 'none' : `1px solid ${T.rule}`
    };
    return onEditDrink ? /*#__PURE__*/React.createElement("button", {
      key: d.id || i,
      type: "button",
      onClick: () => onEditDrink(d),
      "aria-label": t('modifier5', {
        name: d.name,
        localTime: localTime(dt)
      }),
      style: {
        ...ghostButton,
        ...rowStyle,
        width: '100%',
        textAlign: 'left'
      }
    }, row) : /*#__PURE__*/React.createElement("div", {
      key: d.id || i,
      style: rowStyle
    }, row);
  })));
}

// ── Registre des sections de la page d'une session ────────────────
// `lead` : sections propres à la session, toujours en tête (résumé, courbe,
// boissons) ; les autres sont des sections de Stats réutilisées TELLES
// QUELLES (bag `sp` scopé à la session, `period: 'session'`) et suivent
// l'ordre personnalisé de l'onglet Stats.
const SESSION_PAGE_SECTIONS = [{
  id: 'general',
  Comp: SessionSummarySection,
  lead: true
}, {
  id: 'bac',
  Comp: SessionBacSection,
  lead: true
}, {
  id: 'session-drinks',
  Comp: SessionDrinksSection,
  lead: true
}, {
  id: 'temporal',
  Comp: TemporalSection
}, {
  id: 'category',
  Comp: CategorySection
}, {
  id: 'top',
  Comp: TopDrinksSection
}, {
  id: 'spending',
  Comp: SpendingSection,
  hide: f => f.hidePrice
}, {
  id: 'map',
  Comp: MapSection,
  hide: f => f.hideMap
}];
// Sections de Stats SANS objet sur une seule session — décision consciente,
// testée : toute section de STATS_SECTIONS figure dans l'une des deux listes.
const SESSION_EXCLUDED_SECTIONS = {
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
// `canEdit` : renommer + éditer les boissons (mes sessions uniquement).
function SessionStatsView({
  sessionId,
  onClose,
  canEdit = false,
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
  const [collapsed, setCollapsed] = React.useState(() => loadCollapsedSections(t('session')));
  const toggleSection = React.useCallback(id => {
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);else next.add(id);
      saveCollapsedSections(next, t('session'));
      return next;
    });
  }, []);
  const [statsOrder] = useSectionOrder();
  const [hiddenSections] = useHiddenSections();
  const sections = React.useMemo(() => sessionPageSectionOrder(statsOrder, {
    hideMap,
    hidePrice
  }, hiddenSections), [statsOrder, hideMap, hidePrice, hiddenSections]);
  const [renaming, setRenaming] = React.useState(false);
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
      onEditDrink: canEdit ? setEditDrink : null
    };
  }, [session, name, collapsed, toggleSection, drinks, settings, allSessions, weight, gender, hidePrice, hideMap, metrics, baseline, canEdit]);
  const title = session ? sessionTitle(session, name) : '';
  const sub = session ? [ownerName, name ? sessionShortDate(session.startTs) : null, sessionTimeRange(session, {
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
      padding: 'calc(env(safe-area-inset-top) + 14px) 16px 12px',
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      flexShrink: 0,
      borderBottom: `1px solid ${T.rule}`
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    "aria-label": t('retour'),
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
      fontSize: 19,
      color: T.ink,
      letterSpacing: -0.3,
      lineHeight: 1.1,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, title), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 9.5,
      color: ongoing ? T.accent : T.muted,
      letterSpacing: 0.5,
      textTransform: 'uppercase',
      marginTop: 2,
      fontWeight: 500,
      fontFamily: fontNum,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, sub)), canEdit && session && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setRenaming(true),
    "aria-label": name ? t('renommerLaSession') : t('nommerLaSession'),
    style: {
      width: 38,
      height: 38,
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
  }))), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      overflow: 'auto',
      padding: '14px 16px calc(40px + env(safe-area-inset-bottom))'
    }
  }, sp && canEdit && /*#__PURE__*/React.createElement(SessionCompanionsRow, {
    session: session
  }), sp && sections.map(({
    id,
    Comp
  }) => /*#__PURE__*/React.createElement(Comp, _extends({
    key: id
  }, sp)))), renaming && session && /*#__PURE__*/React.createElement(RenameSessionSheet, {
    key: session.id,
    session: session,
    name: name,
    onClose: () => setRenaming(false)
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
  sessionDateLabel,
  sessionShortDate,
  sessionTimeRange,
  sessionCountsLabel,
  sessionTitle,
  sessionSubtitle,
  curveTimeAbove,
  curveLastDropBelow,
  sessionMetrics,
  lastAlcoholTs,
  fmtElapsedSince,
  sessionBaseline,
  SESSION_BASELINE_KEYS,
  pctVsBaseline,
  sessionCurvePoints,
  sessionEventMarkers,
  sessionHourlyBuckets,
  sessionIndexByDrinkId,
  groupEntriesBySession,
  stabilizeSessionGroups,
  findSessionForView,
  useSessionEndTick,
  useMinuteTick,
  SessionGroup,
  RenameSessionSheet,
  SessionListRow,
  SessionSummarySection,
  SessionBacSection,
  SessionDrinksSection,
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