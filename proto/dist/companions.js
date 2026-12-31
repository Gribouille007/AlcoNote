/* AUTO-GENERATED from proto/companions.jsx — do not edit by hand. */
// companions.jsx — Compagnons de soirée (cahier des charges v4 § 8, V1).
//
// Stockage : `drinks.with` = uid de la table `people` (contact libre ou ami du
// partage via `friendAuthorId`), jamais la session (son id n'est pas stable).
// Tout reste LOCAL : rien n'est publié dans le partage (localDrinkToShared ne
// copie pas `with`), donc un ami n'est jamais « tagué » chez les autres.
//
// Chargé AVANT stats.jsx (STATS_SECTIONS référence CompanionsSection au
// chargement). Les globaux des fichiers suivants (sessions, share, wrapped…)
// ne sont lus qu'à l'exécution.

// ── Helpers purs (testables sous stub-globals) ────────────────────

function drinkCompanions(d) {
  return d && Array.isArray(d.with) ? d.with : [];
}

// Union des compagnons des boissons d'une session, dans l'ordre d'apparition.
function sessionCompanionUids(session) {
  const out = [];
  for (const d of session && session.drinks || []) {
    for (const u of drinkCompanions(d)) if (!out.includes(u)) out.push(u);
  }
  return out;
}

// La boisson suivante reprend les compagnons de la précédente tant que la
// session est ouverte (cahier v4 § 8.1) ; [] sinon.
function companionsCarryOver(sessions, nowMs = Date.now()) {
  const open = (sessions || []).find(s => s.startTs <= nowMs && s.endTs > nowMs);
  if (!open || !(open.drinks || []).length) return [];
  const last = open.drinks.reduce((a, d) => (d._ts || 0) >= (a._ts || 0) ? d : a);
  return drinkCompanions(last).slice();
}
function peopleByUid(people) {
  return new Map((people || []).map(p => [p.uid, p]));
}

// « Paul, Léa » — les uid inconnus (personne supprimée ailleurs) sont ignorés.
function companionNames(uids, people) {
  const byUid = people instanceof Map ? people : peopleByUid(people);
  return (uids || []).map(u => byUid.get(u)).filter(Boolean).map(p => p.name);
}
function _mostFrequent(values) {
  const n = new Map();
  for (const v of values) if (v) n.set(v, (n.get(v) || 0) + 1);
  let best = null;
  for (const [v, c] of n) if (!best || c > best.c || c === best.c && v.localeCompare(best.v) < 0) best = {
    v,
    c
  };
  return best ? best.v : null;
}

// Stats « Compagnons » (§ 8.2, point 1). Par personne : sessions communes,
// alcool pur moyen par session, dépenses (prix saisis), lieu le plus fréquent
// (ville, comme le Wrapped). `solo` : la même moyenne sans aucun compagnon.
// Corrélation seulement : l'écran le rappelle.
function companionStats(sessions, people) {
  const byUid = peopleByUid(people);
  const rows = new Map();
  const solo = {
    sessions: 0,
    grams: 0
  };
  for (const s of sessions || []) {
    if (s.light) continue;
    const drinks = s.drinks || [];
    const grams = drinks.reduce((a, d) => a + drinkAlcoholGrams(d), 0);
    const uids = sessionCompanionUids(s).filter(u => byUid.has(u));
    if (!uids.length) {
      solo.sessions++;
      solo.grams += grams;
      continue;
    }
    const spend = computeSpendingSummary(drinks);
    const places = drinks.map(d => placeZoneLabel(d.location && d.location.address));
    for (const u of uids) {
      const r = rows.get(u) || {
        uid: u,
        name: byUid.get(u).name,
        sessions: 0,
        grams: 0,
        spend: 0,
        priced: 0,
        places: []
      };
      r.sessions++;
      r.grams += grams;
      if (spend.count) {
        r.spend += spend.total;
        r.priced++;
      }
      r.places.push(...places);
      rows.set(u, r);
    }
  }
  const list = [...rows.values()].map(r => ({
    uid: r.uid,
    name: r.name,
    sessions: r.sessions,
    avgGrams: r.grams / r.sessions,
    spend: r.priced ? r.spend : null,
    place: _mostFrequent(r.places)
  })).sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name));
  return {
    rows: list,
    solo: {
      sessions: solo.sessions,
      avgGrams: solo.sessions ? solo.grams / solo.sessions : null
    }
  };
}

// Souvenir (§ 8.2, point 3) : session avec compagnons commencée le même jour
// du calendrier il y a N ans (la plus récente). null sinon.
function companionMemory(sessions, people, now = new Date()) {
  const byUid = peopleByUid(people);
  let best = null;
  for (const s of sessions || []) {
    const d = new Date(s.startTs);
    const years = now.getFullYear() - d.getFullYear();
    if (years < 1 || d.getMonth() !== now.getMonth() || d.getDate() !== now.getDate()) continue;
    const names = companionNames(sessionCompanionUids(s), byUid);
    if (!names.length || best && best.years <= years) continue;
    best = {
      years,
      names,
      count: (s.drinks || []).length,
      sessionId: s.id
    };
  }
  return best;
}

// Binôme (§ 8.2, point 4) : la personne la plus souvent présente sur des
// sessions de la période, avec le lieu (ville) le plus fréquent ensemble.
function companionDuo(sessions, people) {
  const top = companionStats(sessions, people).rows[0];
  return top || null;
}

// Suggestion (§ 8.2, point 2) : un ami qui partage son historique a une
// session qui recouvre la mienne dans le temps, et il n'est ni déjà compagnon
// ni écarté. `friendSessions` : Map authorId → sessions. Rien n'est écrit
// sans confirmation.
function companionSuggestions(session, members, friendSessions, people, dismissed = []) {
  if (!session) return [];
  const mine = new Set(sessionCompanionUids(session));
  const linked = new Map((people || []).filter(p => p.friendAuthorId).map(p => [p.friendAuthorId, p.uid]));
  const skip = new Set(dismissed || []);
  return (members || []).filter(m => {
    if (!m || !m.userId || m.shareHistory === false) return false;
    if (linked.has(m.userId) && mine.has(linked.get(m.userId))) return false;
    if (skip.has(suggestionKey(session, m.userId))) return false;
    const list = friendSessions && friendSessions.get(m.userId) || [];
    return list.some(fs => !fs.light && fs.startTs < session.endTs && fs.endTs > session.startTs);
  });
}

// Clé d'un refus : liée à la première boisson de la session (son id bouge).
function suggestionKey(session, authorId) {
  const first = (session && session.drinks || [])[0];
  return `${first && (first.uid || first.id) || session && session.id}|${authorId}`;
}

// Ma session à laquelle rattacher une rencontre signalée par la proximité :
// celle en cours à cet instant (une heure de marge après sa fin).
function nearbySession(sessions, at) {
  return [...(sessions || [])].reverse().find(s => s.startTs <= at + 5 * 60_000 && at <= s.endTs + 3600_000) || null;
}
const COMPANION_DISMISSED_KEY = 'companions.dismissed';
const MEMORIES_ENABLED_KEY = 'companions.memories';
const MEMORY_SEEN_KEY = 'companions.memorySeen';

// « Non » à une suggestion, mémorisé. Relu en base avant d'écrire : la liste
// du contexte peut être vide (réglages pas encore lus) et effacerait les autres.
async function dismissSuggestion(session, authorId) {
  try {
    const db = await waitForDb();
    const list = parseJsonList(await db.getSetting(COMPANION_DISMISSED_KEY));
    await saveSetting(COMPANION_DISMISSED_KEY, JSON.stringify([...list, suggestionKey(session, authorId)].slice(-200)));
  } catch (e) {
    toastError(e);
  }
}

// ── « Avec qui ? » : les personnes qu'on met souvent ──────────────
// Une personne est désignée par une clé : son uid, 'friend:<userId>' (ami du
// partage pas encore lié) ou 'new:<nom>' (nom tapé). Rien n'est écrit avant
// l'enregistrement : `resolveCompanionKeys` crée alors les personnes manquantes.
const COMPANIONS_SHOWN = 4;

// Tous les choix possibles, les plus souvent présents d'abord (nombre de
// JOURS avec une boisson en commun). Helper pur : [{ key, name }].
function companionChoices(drinks, people, members) {
  const days = new Map();
  for (const d of drinks || []) {
    for (const u of drinkCompanions(d)) {
      if (!days.has(u)) days.set(u, new Set());
      days.get(u).add(d.date);
    }
  }
  const n = p => days.has(p.uid) ? days.get(p.uid).size : 0;
  const known = (people || []).slice().sort((x, y) => n(y) - n(x) || x.name.localeCompare(y.name));
  const linked = new Set(known.map(p => p.friendAuthorId).filter(Boolean));
  return [...known.map(p => ({
    key: p.uid,
    name: p.name
  })), ...(members || []).filter(m => !linked.has(m.userId)).map(m => ({
    key: 'friend:' + m.userId,
    name: m.displayName || t('ami')
  }))];
}

// Clés → uids, en créant les personnes qui n'existent pas encore.
async function resolveCompanionKeys(keys, people, members) {
  const out = [];
  for (const k of keys) {
    let uid = k;
    if (k.startsWith('friend:')) {
      const m = members.find(x => x.userId === k.slice(7));
      uid = m ? (await ensurePersonForFriend(m)).uid : null;
    } else if (k.startsWith('new:')) {
      // Déjà créée par un enregistrement qui a échoué ensuite : reprise.
      const same = people.find(p => foldSearchText(p.name) === foldSearchText(k.slice(4)));
      uid = (same || (await addPerson({
        name: k.slice(4)
      }))).uid;
    }
    if (uid && !out.includes(uid)) out.push(uid);
  }
  return out;
}

// Ronds à initiale : les 4 personnes les plus fréquentes, celles déjà
// choisies, puis « Autre » qui ouvre une recherche dans toutes les autres.
// `commitRef.current()` → uids finaux, nom encore dans la recherche compris :
// le parent l'attend AVANT d'enregistrer.
function CompanionPicker({
  value,
  onChange,
  commitRef
}) {
  const {
    people
  } = usePeople();
  const members = useGroupMembers();
  const {
    drinks
  } = useDrinks();
  const [draft, setDraft] = React.useState(null); // null = recherche fermée
  const all = React.useMemo(() => companionChoices(drinks, people, members), [drinks, people, members]);
  const top = all.slice(0, COMPANIONS_SHOWN);
  // Une personne choisie reste affichée si on la retire (sinon elle disparaît
  // sous le doigt).
  const seen = React.useRef(new Set());
  value.forEach(k => seen.current.add(k));
  const byKey = new Map(all.map(c => [c.key, c]));
  const shown = [...top, ...[...seen.current].filter(k => !top.some(c => c.key === k)).map(k => byKey.get(k) || (k.startsWith('new:') ? {
    key: k,
    name: k.slice(4)
  } : null)).filter(Boolean)];
  const typed = (draft || '').trim();
  const fold = foldSearchText(typed);
  const known = [...all, ...shown.filter(c => !byKey.has(c.key))];
  // Tapé : aussi les personnes déjà choisies (les toucher ferme la recherche).
  const hits = draft == null ? [] : known.filter(c => typed ? foldSearchText(c.name).includes(fold) : !shown.includes(c)).slice(0, COMPANIONS_SHOWN);
  const exact = typed ? known.find(c => foldSearchText(c.name) === fold) : null;
  const toggle = k => onChange(value.includes(k) ? value.filter(x => x !== k) : [...value, k]);
  const add = k => {
    if (!value.includes(k)) onChange([...value, k]);
    setDraft(null);
  };
  // Valider la recherche : la personne de ce nom, sinon un nouveau nom.
  const addTyped = () => {
    if (typed) add(exact ? exact.key : 'new:' + typed);
  };
  if (commitRef) commitRef.current = async () => {
    // Nom tapé sans être ajouté : gardé, sauf s'il ressemble à quelqu'un
    // (« Max », et Maxime existe). Deviner perdrait un nom ou ferait un doublon.
    if (typed && !exact && hits.length) throw new Error(t('choisisLaPersonne', {
      name: typed
    }));
    const extra = exact ? exact.key : typed ? 'new:' + typed : null;
    return resolveCompanionKeys(extra ? [...value, extra] : value, people, members);
  };
  const cell = {
    ...ghostButton,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 8,
    padding: '4px 0'
  };
  const round = {
    width: 52,
    height: 52,
    borderRadius: 99,
    position: 'relative',
    display: 'grid',
    placeItems: 'center',
    boxSizing: 'border-box',
    fontFamily: fontSerif,
    fontStyle: 'italic',
    fontSize: 22
  };
  const nameStyle = {
    maxWidth: '100%',
    fontSize: 12,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  };
  return /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    role: "group",
    "aria-label": t('compagnons'),
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
      rowGap: 8
    }
  }, shown.map(c => {
    const on = value.includes(c.key);
    return /*#__PURE__*/React.createElement("button", {
      key: c.key,
      type: "button",
      "aria-pressed": on,
      "aria-label": c.name,
      onClick: () => toggle(c.key),
      style: cell
    }, /*#__PURE__*/React.createElement("span", {
      "aria-hidden": "true",
      style: {
        ...round,
        background: on ? T.ink : T.surface2,
        color: on ? T.bg : T.ink2,
        border: `1px solid ${on ? T.ink : T.rule}`
      }
    }, c.name.trim().charAt(0).toUpperCase(), on && /*#__PURE__*/React.createElement("span", {
      style: {
        position: 'absolute',
        right: -4,
        bottom: -4,
        width: 20,
        height: 20,
        borderRadius: 99,
        boxSizing: 'border-box',
        background: T.accent,
        color: T.accentInk,
        border: `2px solid ${T.bg}`,
        display: 'grid',
        placeItems: 'center'
      }
    }, /*#__PURE__*/React.createElement(SvgIcon, {
      icon: Ic.check,
      size: 10
    }))), /*#__PURE__*/React.createElement("span", {
      style: {
        ...nameStyle,
        color: on ? T.ink : T.ink2
      }
    }, c.name));
  }), /*#__PURE__*/React.createElement("button", {
    type: "button",
    "aria-label": t('quelquUnDAutre'),
    "aria-expanded": draft != null,
    onClick: () => ReactDOM.flushSync(() => setDraft(draft == null ? '' : null)),
    style: cell
  }, /*#__PURE__*/React.createElement("span", {
    "aria-hidden": "true",
    style: {
      ...round,
      border: `1px dashed ${T.muted}`,
      color: T.ink2
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.plus,
    size: 18
  })), /*#__PURE__*/React.createElement("span", {
    style: {
      ...nameStyle,
      color: T.ink2
    }
  }, t('autrePersonne')))), draft != null && /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 12
    }
  }, /*#__PURE__*/React.createElement("input", {
    value: draft,
    autoFocus: true,
    maxLength: 40,
    onChange: e => setDraft(e.target.value),
    onKeyDown: e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addTyped();
      }
      if (e.key === 'Escape') {
        e.stopPropagation();
        setDraft(null);
      }
    },
    enterKeyHint: "done",
    autoComplete: "off",
    autoCapitalize: "words",
    placeholder: t('chercherOuAjouterUnNom'),
    "aria-label": t('chercherOuAjouterUnNom'),
    style: inputBaseStyle()
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 8
    }
  }, hits.map(c => /*#__PURE__*/React.createElement(Pill, {
    key: c.key,
    onClick: () => add(c.key)
  }, c.name)), typed && !exact && /*#__PURE__*/React.createElement(Pill, {
    onClick: addTyped
  }, t('ajouterCeNom', {
    name: typed
  })))));
}

// Ligne « avec qui » d'une session (carte de l'Historique, page) : un nom par
// pastille, ou l'invitation à en mettre. Un tap ouvre « Modifier la session ».
function CompanionPills({
  names,
  onEdit,
  style
}) {
  const pill = {
    padding: '6px 10px',
    borderRadius: 99,
    fontSize: 12,
    flexShrink: 0
  };
  return /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onEdit,
    "aria-label": names.length ? t('avecModifier', {
      v: names.join(', ')
    }) : t('ajouterDesCompagnons'),
    style: {
      ...ghostButton,
      width: '100%',
      minHeight: 44,
      display: 'flex',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
      textAlign: 'left',
      ...style
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'flex',
      color: T.ink2,
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.users,
    size: 15
  })), names.map(n => /*#__PURE__*/React.createElement("span", {
    key: n,
    style: {
      ...pill,
      background: T.surface3,
      color: T.ink
    }
  }, n)), !names.length && /*#__PURE__*/React.createElement("span", {
    style: {
      ...pill,
      border: `1px dashed ${T.muted}`,
      color: T.ink2
    }
  }, t('avecQui')));
}

// Sessions des amis qui partagent leur historique (même moteur, même cache).
function useFriendSessions(members) {
  const {
    byAuthor
  } = usePoolByAuthor();
  return React.useMemo(() => {
    const out = new Map();
    for (const m of members || []) {
      const ds = byAuthor.get(m.userId);
      if (!ds || !ds.length || m.shareHistory === false) continue;
      const {
        weight,
        gender,
        opts
      } = memberBac(m, ds);
      out.set(m.userId, cachedBACSessions(ds, weight, gender, opts));
    }
    return out;
  }, [members, byAuthor]);
}

// Les erreurs de ces écritures sont celles du navigateur, illisibles : un seul message.
const companionWriteFailed = () => Toast.show(t('ecritureImpossible'));
function SessionCompanionsRow({
  session,
  onEdit
}) {
  const {
    people
  } = usePeople();
  const settings = useSettings();
  const members = useGroupMembers();
  const friendSessions = useFriendSessions(members);
  const uids = sessionCompanionUids(session);
  const dismissed = parseJsonList(settings[COMPANION_DISMISSED_KEY]);
  const suggestions = companionSuggestions(session, members, friendSessions, people, dismissed);
  const accept = async m => {
    const p = await ensurePersonForFriend(m);
    await setDrinksCompanions((session.drinks || []).map(d => d.id), [...uids, p.uid]);
    Toast.show(t('ajouteALaSession', {
      v: m.displayName || t('ami')
    }));
  };
  return /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement(CompanionPills, {
    names: companionNames(uids, people),
    onEdit: onEdit,
    style: {
      padding: '4px 14px',
      borderRadius: 14,
      background: T.surface,
      border: `1px solid ${T.rule}`
    }
  }), suggestions.map(m => /*#__PURE__*/React.createElement("div", {
    key: m.userId,
    role: "group",
    "aria-label": t('suggestion', {
      v: m.displayName || t('ami')
    }),
    style: {
      marginTop: 8,
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      padding: '6px 6px 6px 14px',
      borderRadius: 14,
      background: T.accentSoft,
      border: `1px solid ${T.accentSoftBorder}`
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      flex: 1,
      minWidth: 0,
      fontSize: 13,
      color: T.ink
    }
  }, t('tuEtaisAvec'), ' ', m.displayName || t('cetAmi'), " ?"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => accept(m).catch(companionWriteFailed),
    style: {
      border: 'none',
      fontFamily: 'inherit',
      cursor: 'pointer',
      minHeight: 40,
      background: T.accent,
      color: T.accentInk,
      fontWeight: 600,
      fontSize: 12,
      padding: '0 14px',
      borderRadius: 10
    }
  }, t('oui')), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => dismissSuggestion(session, m.userId),
    style: {
      ...ghostButton,
      minHeight: 40,
      padding: '0 12px',
      color: T.ink2,
      fontSize: 12
    }
  }, t('non')))));
}

// ── Stats : section « Compagnons » ────────────────────────────────
function CompanionsSection({
  sessions,
  hidePrice,
  collapsed,
  toggleSection
}) {
  const {
    people
  } = usePeople();
  const {
    rows,
    solo
  } = React.useMemo(() => companionStats(sessions, people), [sessions, people]);
  return /*#__PURE__*/React.createElement(StatSection, {
    id: "companions",
    title: t('compagnons'),
    collapsed: collapsed,
    toggleSection: toggleSection
  }, rows.length === 0 && /*#__PURE__*/React.createElement(SectionEmpty, null, t('aucunCompagnonSurCettePeriode')), rows.slice(0, 5).map(r => /*#__PURE__*/React.createElement("div", {
    key: r.uid,
    style: {
      display: 'grid',
      gap: 4,
      padding: '8px 0'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      justifyContent: 'space-between',
      gap: 8
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.ink,
      fontSize: 13,
      minWidth: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, r.name), /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.ink,
      fontSize: 11,
      fontFamily: fontNum,
      flexShrink: 0
    }
  }, tn('nSessions', r.sessions))), /*#__PURE__*/React.createElement(Meter, {
    frac: r.sessions / rows[0].sessions
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10.5,
      fontFamily: fontNum,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, [t('gParSession', {
    n: Math.round(r.avgGrams)
  }), !hidePrice && r.spend != null && fmtPrice(r.spend), r.place].filter(Boolean).join(' · ')))), rows.length > 0 && /*#__PURE__*/React.createElement(SectionNote, null, solo.sessions > 0 && `${t('sansCompagnon', {
    grams: t('gParSession', {
      n: Math.round(solo.avgGrams)
    })
  })} `, t('cEstUneCorrelationOn')));
}

// ── Souvenir dans le bandeau d'accueil (discret, désactivable) ─────
function MemoryBanner({
  onOpen
}) {
  const {
    drinks
  } = useDrinks();
  const settings = useSettings();
  const {
    people
  } = usePeople();
  const reduced = useReducedMotion();
  const {
    weight,
    gender
  } = widmarkParams(settings);
  const bacOpts = useBacOpts();
  const enabled = settings[MEMORIES_ENABLED_KEY] !== false;
  const today = localDate(new Date());
  const memory = React.useMemo(() => enabled && people.length ? companionMemory(cachedBACSessions(drinks, weight, gender, bacOpts), people) : null, [enabled, drinks, weight, gender, bacOpts, people, today]);
  if (!memory || settings[MEMORY_SEEN_KEY] === today) return null;
  const seen = () => saveSetting(MEMORY_SEEN_KEY, today).catch(toastError);
  const when = memory.years === 1 ? t('ilYAUnAn') : t('ilYANAns', {
    n: memory.years
  });
  const text = t('soireeAvecConso', {
    when: when,
    v: memory.names.join(', '),
    consos: tn('nConsos', memory.count)
  });
  return /*#__PURE__*/React.createElement("div", {
    role: "region",
    "aria-label": t('souvenir'),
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
      onOpen(memory.sessionId);
    },
    "aria-label": t('ouvrirLaSession', {
      text: text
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
  }, t('souvenir')), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12.5,
      color: T.ink2,
      marginTop: 3
    }
  }, text)), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: seen,
    "aria-label": t('fermerLeSouvenir'),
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

// ── Bandeau-question (accueil) : deux réponses, aucune par défaut ──
function AskBanner({
  label,
  text,
  yes,
  no,
  onYes,
  onNo
}) {
  const reduced = useReducedMotion();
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
  return /*#__PURE__*/React.createElement("div", {
    role: "region",
    "aria-label": label,
    style: {
      margin: '0 18px 10px',
      padding: '10px 14px',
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
      fontWeight: 500
    }
  }, label), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12.5,
      color: T.ink2,
      marginTop: 3,
      lineHeight: 1.5
    }
  }, text), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 6,
      flexWrap: 'wrap',
      marginTop: 8
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onYes,
    style: {
      ...small,
      background: T.accent,
      color: T.accentInk,
      border: 'none',
      fontWeight: 600
    }
  }, yes), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onNo,
    style: small
  }, no)));
}

// Qui partageait déjà son taux n'avait accepté que « poids et sexe » : le reste
// du calcul ne part qu'après cette réponse.
function BacConsentBanner() {
  const s = useShare();
  if (!s.enabled || !s.groupId || !s.shareBac || !s.shareHistory || s.bacConsent) return null;
  return /*#__PURE__*/React.createElement(AskBanner, {
    label: t('partagerMonAlcoolemie'),
    text: t('courbeExacteQuestion'),
    yes: t('toutPartager'),
    no: t('nePlusPartagerMonTaux'),
    onYes: () => shareEngine.setShareBac(true).catch(toastError),
    onNo: () => shareEngine.setShareBac(false).catch(toastError)
  });
}

// « Tu es avec Paul ? » : proximité signalée par le serveur (option).
function NearbyBanner() {
  const s = useShare();
  if (!s.enabled || !s.proximity || !s.nearby.length) return null;
  return /*#__PURE__*/React.createElement(NearbyQuestion, {
    nearby: s.nearby
  });
}
function NearbyQuestion({
  nearby
}) {
  const {
    drinks
  } = useDrinks();
  const {
    people
  } = usePeople();
  const settings = useSettings();
  const members = useGroupMembers();
  const bacOpts = useBacOpts();
  const {
    weight,
    gender
  } = widmarkParams(settings);
  const sessions = cachedBACSessions(drinks, weight, gender, bacOpts);
  const dismissed = parseJsonList(settings[COMPANION_DISMISSED_KEY]);
  let ask = null;
  for (const n of nearby) {
    const member = members.find(m => m.userId === n.userId);
    const session = member && nearbySession(sessions, n.at);
    if (!session || dismissed.includes(suggestionKey(session, n.userId))) continue;
    const linked = people.find(p => p.friendAuthorId === n.userId);
    const uids = sessionCompanionUids(session);
    if (!linked || !uids.includes(linked.uid)) {
      ask = {
        member,
        session,
        uids
      };
      break;
    }
  }
  if (!ask) return null;
  const {
    member,
    session,
    uids
  } = ask;
  const name = member.displayName || t('cetAmi');
  const yes = async () => {
    const p = await ensurePersonForFriend(member);
    await setDrinksCompanions((session.drinks || []).map(d => d.id), [...uids, p.uid]);
    Toast.show(t('ajouteALaSession', {
      v: name
    }));
  };
  return /*#__PURE__*/React.createElement(AskBanner, {
    label: t('proximite'),
    text: t('tuEsAvec', {
      v: name
    }),
    yes: t('oui'),
    no: t('non'),
    onYes: () => yes().catch(companionWriteFailed),
    onNo: () => dismissSuggestion(session, member.userId)
  });
}

// ── Paramètres : souvenirs + liste des compagnons ─────────────────
function CompanionsSettings() {
  const {
    people
  } = usePeople();
  const settings = useSettings();
  const on = settings[MEMORIES_ENABLED_KEY] !== false;
  const remove = async p => {
    const ok = await Confirm.ask({
      title: t('supprimer3', {
        name: p.name
      }),
      message: t('cettePersonneSeraRetireeDe'),
      confirmText: t('supprimer'),
      danger: true
    });
    if (!ok) return;
    await deletePerson(p.id);
    Toast.show(t('supprime', {
      name: p.name
    }));
  };
  return /*#__PURE__*/React.createElement(SettingsGroup, {
    label: t('compagnons')
  }, /*#__PURE__*/React.createElement(ToggleRow, {
    label: t('souvenirs'),
    sub: t('ilYAUnAn2'),
    on: on,
    onToggle: () => saveSetting(MEMORIES_ENABLED_KEY, !on).catch(toastError),
    last: !people.length
  }), people.map((p, i) => /*#__PURE__*/React.createElement("div", {
    key: p.uid,
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      padding: '4px 4px 4px 14px',
      borderTop: `1px solid ${T.rule}`
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      flex: 1,
      minWidth: 0,
      color: T.ink,
      fontSize: 13.5,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, p.name, p.friendAuthorId && /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted,
      fontSize: 11
    }
  }, ' ', t('amiDuPartage2'))), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => remove(p).catch(companionWriteFailed),
    "aria-label": t('supprimer4', {
      name: p.name
    }),
    style: {
      ...ghostButton,
      width: 40,
      height: 40,
      display: 'grid',
      placeItems: 'center',
      color: T.muted
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.trash,
    size: 15
  })))));
}
Object.assign(window, {
  drinkCompanions,
  sessionCompanionUids,
  companionsCarryOver,
  peopleByUid,
  companionNames,
  companionStats,
  companionMemory,
  companionDuo,
  companionSuggestions,
  suggestionKey,
  dismissSuggestion,
  COMPANION_DISMISSED_KEY,
  MEMORIES_ENABLED_KEY,
  MEMORY_SEEN_KEY,
  companionChoices,
  resolveCompanionKeys,
  CompanionPicker,
  CompanionPills,
  SessionCompanionsRow,
  useFriendSessions,
  CompanionsSection,
  MemoryBanner,
  CompanionsSettings,
  nearbySession,
  AskBanner,
  BacConsentBanner,
  NearbyBanner
});