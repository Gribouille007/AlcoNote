/* AUTO-GENERATED from proto/wrapped.jsx — do not edit by hand. */
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
// wrapped.jsx — AlcoNote Wrapped : bilan d'un mois ou d'une année en cartes
// plein écran façon « stories » (Stats › Mois / Année › « Wrapped »).
//
// Trois couches, à garder séparées :
//   1. WRAPPED_STYLE — TOUTE la DA du Wrapped (écran ET image exportée).
//      Changer l'apparence = éditer cet objet, rien d'autre.
//   2. Constructeurs PURS (buildWrapped + build*Card) — chaque carte rend un
//      modèle neutre { id, kicker, title, figure, unit, lines, rows, bars,
//      note, sensitive } : aucun style, aucun JSX. Testés sous stub-globals.
//   3. Deux rendus du même modèle : WrappedCard (écran) et
//      layoutWrappedPoster → paintWrappedPoster (canvas de l'export).

// ── 1. DA du Wrapped : source unique ──────────────────────────────
// Couleurs = NOMS de tokens `T` (résolus au rendu → suivent le thème, jamais
// de littéral). Polices = rôles fontSans / fontSerif / fontNum. Tailles en px
// CSS ; l'export les multiplie par `export.scale`.
const WRAPPED_STYLE = Object.freeze({
  color: Object.freeze({
    bg: 'bg',
    card: 'surface2',
    ink: 'ink',
    ink2: 'ink2',
    muted: 'muted',
    rule: 'rule',
    accent: 'accent',
    track: 'surface3',
    progress: 'ink'
  }),
  font: Object.freeze({
    kicker: 'sans',
    title: 'serif',
    figure: 'serif',
    unit: 'sans',
    text: 'sans',
    num: 'num'
  }),
  size: Object.freeze({
    kicker: 10,
    title: 30,
    figure: 72,
    unit: 16,
    line: 14,
    row: 13,
    note: 11
  }),
  tracking: Object.freeze({
    kicker: 1.4,
    title: -0.6,
    figure: -1.5
  }),
  // Échelles DESIGN.md § 5 : espacements pairs, rayons de la liste.
  space: Object.freeze({
    page: 22,
    block: 18,
    gap: 10
  }),
  radius: Object.freeze({
    card: 14,
    progress: 99
  }),
  progressHeight: 3,
  // Défilement automatique : durée d'une carte, seuil d'appui long (pause).
  story: Object.freeze({
    ms: 6500,
    holdMs: 260
  }),
  // Transition entre cartes : keyframes existantes de shared.jsx + MOTION.
  motion: Object.freeze({
    next: 'slideLeft',
    prev: 'slideRight',
    duration: 'base',
    curve: 'easeOut'
  }),
  // Image exportée : largeur fixe (verticale, hauteur selon les cartes).
  export: Object.freeze({
    width: 1080,
    scale: 3,
    pad: 72,
    cardPad: 54,
    gap: 36,
    barsHeight: 300
  })
});
function wrappedColor(role) {
  return T[WRAPPED_STYLE.color[role]];
}
function wrappedFont(role) {
  const f = WRAPPED_STYLE.font[role];
  return f === 'serif' ? fontSerif : f === 'num' ? fontNum : fontSans;
}

// ── 2. Constructeurs purs ─────────────────────────────────────────
const WRAPPED_PERIODS = ['month', 'year'];
const WRAPPED_MAX_ROWS = 4;
function _wDay(d) {
  const r = new Date(d);
  r.setHours(0, 0, 0, 0);
  return r;
}
function _wAddDays(d, n) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}
function _wDayLabel(d) {
  return `${d.getDate() === 1 ? '1er' : d.getDate()} ${FR_MONTHS_LONG[d.getMonth()]}`;
}
const _wPlural = (n, one, many) => n > 1 ? many : one;

// Plage du bilan + fenêtre OBSERVÉE : du premier jour connu du journal (ou du
// début de période) jusqu'à aujourd'hui (ou la fin de période). `partial`
// = période en cours ou journal commencé pendant la période.
function wrappedRange(period, anchor, firstDate, now = new Date()) {
  const range = getPeriodRange(period, anchor);
  const today = _wDay(now);
  let start = range.start;
  if (firstDate) {
    const f = _wDay(new Date(`${firstDate}T00:00`));
    if (f > start) start = f;
  }
  const end = range.end < today ? range.end : today;
  const running = today >= range.start && today <= range.end;
  const lateStart = start > range.start;
  return {
    range,
    observed: {
      start,
      end
    },
    running,
    lateStart,
    partial: running || lateStart
  };
}

// Phrase de portée affichée sur la carte d'ouverture (et l'export).
function wrappedScopeNote(w) {
  if (w.observed.end < w.observed.start) return null;
  if (!w.partial) return null;
  const from = _wDayLabel(w.observed.start),
    to = _wDayLabel(w.observed.end);
  if (w.running && w.lateStart) return `Journal commencé le ${from}, période en cours : bilan du ${from} au ${to}.`;
  if (w.running) return `Période en cours : bilan du ${from} au ${to}.`;
  return `Journal commencé le ${from} : bilan à partir de cette date.`;
}
function _firstDrinkDate(drinks) {
  let min = null;
  for (const d of drinks || []) if (d.date && (min == null || d.date < min)) min = d.date;
  return min;
}

// Carte d'ouverture : volume de la période (mêmes agrégats que Stats).
function buildIntroCard(w, drinks, sessions) {
  const agg = aggregateGeneral(drinks);
  const days = alcoholDates(drinks).size;
  const empty = drinks.length === 0;
  return {
    id: 'intro',
    kicker: 'AlcoNote Wrapped',
    title: w.label,
    figure: String(agg.count),
    unit: _wPlural(agg.count, 'boisson', 'boissons'),
    lines: empty ? ['Aucune boisson enregistrée sur cette période.'] : [],
    rows: empty ? [] : [{
      label: 'Alcool pur',
      value: `${Math.round(agg.grams)} g`
    }, {
      label: 'Sessions',
      value: String(sessions.length)
    }, {
      label: 'Jours avec alcool',
      value: String(days)
    }, {
      label: 'Boissons différentes',
      value: String(agg.uniqueCount)
    }],
    note: w.scopeNote
  };
}

// Boisson favorite = n° 1 de Top boissons (topDrinksByName : même clé de nom,
// même tri). Variantes = familles (familyKey) de ce nom dans la période.
// Les favoris ÉPINGLÉS (fav.families) ne comptent pas : on le dit.
function buildFavoriteCard(drinks, favKeys = []) {
  const top = topDrinksByName(drinks);
  if (top.length === 0) return null;
  const max = top[0].count;
  const tied = top.filter(t => t.count === max);
  const pinnedNames = new Set((favKeys || []).map(k => String(k).split('::')[0]));
  const criterion = 'Critère : nombre de saisies sur la période, toutes contenances confondues — tes favoris épinglés n’entrent pas en compte.';
  if (tied.length > 1) {
    const shown = tied.slice(0, WRAPPED_MAX_ROWS);
    const more = tied.length - shown.length;
    return {
      id: 'favorite',
      kicker: 'Boisson favorite',
      title: 'Ex æquo',
      figure: String(max),
      unit: 'fois chacune',
      lines: [`${tied.length} boissons à égalité.`],
      rows: shown.map(t => ({
        label: t.name || 'Sans nom',
        value: `${t.count}×`
      })),
      note: more > 0 ? `+ ${more} autre${more > 1 ? 's' : ''}. ${criterion}` : criterion
    };
  }
  const win = top[0];
  const fam = new Map();
  for (const d of drinks) {
    if (drinkNameKey(d.name) !== win.key) continue;
    const k = familyKey(d.name, d.quantity, d.unit, d.alcoholContent);
    const e = fam.get(k) || {
      quantity: d.quantity,
      unit: d.unit,
      abv: d.alcoholContent,
      count: 0
    };
    e.count++;
    fam.set(k, e);
  }
  const variants = [...fam.values()].sort((a, b) => b.count - a.count);
  const fmtVariant = v => {
    const abv = Number(v.abv);
    return `${v.quantity != null ? v.quantity : '—'} ${v.unit || ''} · ${Number.isFinite(abv) ? String(abv).replace('.', ',') : '—'} %`.replace(/\s+·/, ' ·');
  };
  const lines = [];
  if (variants.length > 1) lines.push(`${variants.length} variantes (contenance ou degré).`);
  if (pinnedNames.has(win.key)) lines.push('Elle fait aussi partie de tes favoris épinglés.');
  return {
    id: 'favorite',
    kicker: 'Boisson favorite',
    title: win.name || 'Sans nom',
    figure: String(win.count),
    unit: _wPlural(win.count, 'saisie', 'saisies'),
    lines,
    rows: variants.length > 1 ? variants.slice(0, WRAPPED_MAX_ROWS).map(v => ({
      label: fmtVariant(v),
      value: `${v.count}×`
    })) : [],
    note: criterion
  };
}

// Clé de découverte : casse, accents, ligatures et espaces repliés — « Rosé »,
// « rose » et « ROSÉ  » sont UNE boisson.
function discoveryKey(name) {
  return foldSearchText(name).trim().replace(/\s+/g, ' ');
}

// Découvertes = boissons dont la PREMIÈRE saisie connue de tout le journal
// (date + heure, pas l'ordre d'import) tombe dans la période. null si aucune.
function buildDiscoveriesCard(allDrinks, range) {
  const first = new Map();
  for (const d of allDrinks || []) {
    const k = discoveryKey(d.name);
    if (!k || !d.date) continue;
    const at = `${d.date}T${d.time || '00:00'}`;
    const cur = first.get(k);
    if (!cur || at < cur.at) first.set(k, {
      at,
      date: d.date,
      name: (d.name || '').trim()
    });
  }
  const sIso = localDate(range.start),
    eIso = localDate(range.end);
  const found = [...first.values()].filter(f => f.date >= sIso && f.date <= eIso).sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0);
  if (found.length === 0) return null;
  const shown = found.slice(0, WRAPPED_MAX_ROWS);
  const more = found.length - shown.length;
  return {
    id: 'discoveries',
    kicker: 'Découvertes',
    title: _wPlural(found.length, 'Une nouvelle boisson', 'Nouvelles boissons'),
    figure: String(found.length),
    unit: _wPlural(found.length, 'découverte', 'découvertes'),
    lines: ['Première saisie connue dans ton journal (casse et accents ignorés).'],
    rows: shown.map(f => ({
      label: f.name || 'Sans nom',
      value: fmtDateMedium(f.date)
    })),
    note: more > 0 ? `+ ${more} autre${more > 1 ? 's' : ''}.` : null
  };
}

// Budget : même calcul que la section Dépenses (prix saisis sur chaque
// entrée uniquement ; le prix de référence d'une famille n'est pas un prix).
function buildBudgetCard(drinks) {
  if (!drinks || drinks.length === 0) return null;
  const s = computeSpendingSummary(drinks);
  const cov = priceCoverage(drinks);
  const rows = [];
  if (s.count) rows.push({
    label: 'Prix moyen',
    value: fmtPrice(s.avg),
    sensitive: 'amount'
  });
  rows.push({
    label: 'Entrées tarifées',
    value: String(s.count)
  });
  rows.push({
    label: 'Sans prix',
    value: String(cov.missing)
  });
  if (cov.free) rows.push({
    label: 'Gratuites',
    value: String(cov.free)
  });
  return {
    id: 'budget',
    kicker: 'Budget',
    title: s.count ? 'Dépensé sur la période' : 'Aucun prix saisi',
    figure: s.count ? fmtPrice(s.total) : null,
    unit: null,
    sensitive: 'amount',
    lines: cov.missing > 0 && s.count ? [`${cov.missing} ${_wPlural(cov.missing, 'entrée sans prix n’est pas comptée', 'entrées sans prix ne sont pas comptées')}.`] : [],
    rows,
    note: 'Seuls les prix saisis sur chaque entrée comptent, comme dans la section Dépenses.'
  };
}

// ── Lieux : zones larges (ville), jamais une adresse ─────────────
const WRAPPED_ZONE_RADIUS_KM = 3; // une position sans libellé rejoint la zone la plus proche à moins de 3 km
const _ROAD_WORD = /^(rue|avenue|av\.?|boulevard|bd|chaussée|place|chemin|allée|impasse|quai|route|square|passage|drève|street|road)\b/i;

// Ville extraite de l'adresse géocodée (« 12 Rue X, Ville » ou « Ville »).
// shortcut: le display_name brut de Nominatim (≥ 3 segments) est ignoré faute
// de savoir quel segment est la ville — lire `address.city` au géocodage si besoin.
function placeZoneLabel(address) {
  if (!address) return null;
  const parts = String(address).split(',').map(s => s.trim()).filter(Boolean);
  if (parts.length < 1 || parts.length > 2) return null;
  const city = parts[parts.length - 1];
  if (/\d/.test(city)) return null;
  if (parts.length === 1 && _ROAD_WORD.test(city)) return null;
  return city;
}
function _haversineKm(a, b) {
  const r = x => x * Math.PI / 180;
  const dLat = r(b.lat - a.lat),
    dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// Zones les plus fréquentes, calculées sur l'appareil à partir des entrées
// DÉJÀ géolocalisées (aucune nouvelle position demandée). null sans zone.
function buildPlacesCard(drinks) {
  const zones = new Map();
  const loose = [];
  for (const d of drinks || []) {
    const c = getDrinkCoords(d);
    const label = placeZoneLabel(d.location && d.location.address);
    if (label) {
      const k = discoveryKey(label);
      const z = zones.get(k) || {
        label,
        count: 0,
        lat: 0,
        lng: 0,
        n: 0
      };
      z.count++;
      if (c) {
        z.lat += c.lat;
        z.lng += c.lng;
        z.n++;
      }
      zones.set(k, z);
    } else if (c) loose.push(c);
  }
  if (zones.size === 0) return null;
  let unlabeled = 0;
  const list = [...zones.values()];
  for (const c of loose) {
    let best = null,
      bestKm = Infinity;
    for (const z of list) {
      if (!z.n) continue;
      const km = _haversineKm(c, {
        lat: z.lat / z.n,
        lng: z.lng / z.n
      });
      if (km < bestKm) {
        bestKm = km;
        best = z;
      }
    }
    if (best && bestKm <= WRAPPED_ZONE_RADIUS_KM) best.count++;else unlabeled++;
  }
  list.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const total = list.reduce((s, z) => s + z.count, 0);
  return {
    id: 'places',
    kicker: 'Lieux préférés',
    title: list[0].label,
    sensitive: 'places',
    figure: String(list.length),
    unit: _wPlural(list.length, 'zone', 'zones'),
    lines: [`${total} ${_wPlural(total, 'entrée localisée', 'entrées localisées')}, regroupées par ville.`],
    rows: list.slice(0, WRAPPED_MAX_ROWS).map(z => ({
      label: z.label,
      value: `${z.count}×`
    })),
    note: unlabeled > 0 ? `${unlabeled} ${_wPlural(unlabeled, 'position sans nom de ville n’est pas comptée', 'positions sans nom de ville ne sont pas comptées')}. Calculé sur l’appareil, sans adresse précise.` : 'Calculé sur l’appareil, sans adresse précise.'
  };
}

// ── Évolution : une seule série par carte ────────────────────────
// Année → alcool pur par mois ; mois → par semaine (lundi → dimanche, coupée
// aux bords du mois). Départ / arrivée = premier et dernier seau COMPLET
// (entièrement dans la fenêtre observée) — un seau entamé ne sert jamais de
// référence. Pas de % quand le départ vaut 0.
function wrappedBuckets(period, w) {
  const {
    start,
    end
  } = w.observed;
  const out = [];
  if (end < start) return out;
  // Seau entièrement observé ; celui qui contient aujourd'hui n'est pas fini.
  const isComplete = (a, b) => a >= start && b <= end && !(w.running && b >= end);
  if (period === 'year') {
    for (let m = start.getMonth(); m <= end.getMonth(); m++) {
      const y = start.getFullYear();
      const bStart = new Date(y, m, 1),
        bEnd = new Date(y, m + 1, 0);
      const name = FR_MONTHS_SHORT[m];
      out.push({
        start: bStart,
        end: bEnd,
        label: name.charAt(0).toUpperCase() + name.slice(1),
        fullLabel: `${FR_MONTHS_LONG[m]} ${y}`,
        complete: isComplete(bStart, bEnd)
      });
    }
    return out;
  }
  // Semaines du mois.
  let cur = new Date(w.range.start);
  let i = 1;
  while (cur <= w.range.end) {
    const dow = cur.getDay();
    const toSunday = dow === 0 ? 0 : 7 - dow;
    let bEnd = _wAddDays(cur, toSunday);
    if (bEnd > w.range.end) bEnd = new Date(w.range.end);
    if (bEnd >= start && cur <= end) {
      out.push({
        start: new Date(cur),
        end: bEnd,
        label: `S${i}`,
        fullLabel: `Semaine du ${_wDayLabel(cur)}`,
        // Complète = 7 jours, tous observés.
        complete: Math.round((bEnd - cur) / 86400000) === 6 && isComplete(cur, bEnd)
      });
    }
    cur = _wAddDays(bEnd, 1);
    i++;
  }
  return out;
}
function buildHabitsCard(drinks, period, w) {
  const buckets = wrappedBuckets(period, w);
  if (buckets.length < 2) return null;
  const vals = buckets.map(() => 0);
  for (const d of drinks || []) {
    if (!d.date) continue;
    const t = new Date(`${d.date}T00:00`);
    const i = buckets.findIndex(b => t >= b.start && t <= b.end);
    if (i >= 0) vals[i] += drinkAlcoholGrams(d);
  }
  const bars = buckets.map((b, i) => ({
    label: b.label,
    fullLabel: b.fullLabel,
    v: Math.round(vals[i]),
    complete: b.complete
  }));
  const complete = bars.filter(b => b.complete);
  const unitWords = period === 'year' ? 'mois complets' : 'semaines complètes';
  const only = period === 'year' ? 'Seuls' : 'Seules';
  const rows = [];
  const lines = [];
  let figure = null,
    unit = null;
  if (complete.length >= 2) {
    const a = complete[0],
      b = complete[complete.length - 1];
    rows.push({
      label: `Départ · ${a.fullLabel}`,
      value: `${a.v} g`
    });
    rows.push({
      label: `Arrivée · ${b.fullLabel}`,
      value: `${b.v} g`
    });
    if (a.v === 0) {
      lines.push(b.v === 0 ? 'Zéro au départ comme à l’arrivée.' : 'Départ à 0 g : pas de pourcentage d’évolution.');
    } else {
      const pct = (b.v - a.v) / a.v * 100;
      if (Math.abs(pct) < 0.5) {
        figure = 'Stable';
      } else {
        figure = `${pct > 0 ? '+' : '−'}${Math.abs(pct).toFixed(0)} %`;
        unit = 'du départ à l’arrivée';
      }
    }
  } else {
    lines.push(`Pas encore deux ${unitWords} : pas de comparaison.`);
  }
  return {
    id: 'habits',
    kicker: 'Évolution',
    title: period === 'year' ? 'Alcool pur par mois' : 'Alcool pur par semaine',
    figure,
    unit,
    lines,
    rows,
    bars: {
      data: bars.map(({
        label,
        fullLabel,
        v
      }) => ({
        label,
        fullLabel,
        v
      })),
      unit: 'g'
    },
    note: `En grammes d’alcool pur. ${only} les ${unitWords} servent de départ et d’arrivée.`
  };
}

// Jours sans alcool : `alcoholDates` (seul un degré > 0 rend un jour
// alcoolisé), limité à la fenêtre observée. Une journée sans saisie n'est pas
// une journée sobre confirmée : le libellé reste « sans alcool enregistré ».
function soberRuns(drinks, observed) {
  const days = alcoholDates(drinks);
  let sober = 0,
    withAlcohol = 0;
  let run = 0,
    runStart = null;
  let best = {
    len: 0,
    start: null,
    end: null
  };
  let drinkRun = 0,
    bestDrink = 0;
  for (let d = new Date(observed.start); d <= observed.end; d = _wAddDays(d, 1)) {
    if (days.has(localDate(d))) {
      withAlcohol++;
      run = 0;
      runStart = null;
      drinkRun++;
      if (drinkRun > bestDrink) bestDrink = drinkRun;
    } else {
      sober++;
      drinkRun = 0;
      if (run === 0) runStart = new Date(d);
      run++;
      if (run > best.len) best = {
        len: run,
        start: runStart,
        end: new Date(d)
      };
    }
  }
  return {
    sober,
    withAlcohol,
    total: sober + withAlcohol,
    best,
    bestDrink
  };
}
function buildSoberCard(drinks, w) {
  if (w.observed.end < w.observed.start) return null;
  const r = soberRuns(drinks, w.observed);
  const rows = [{
    label: 'Jours observés',
    value: String(r.total)
  }, {
    label: 'Avec alcool',
    value: String(r.withAlcohol)
  }];
  if (r.best.len > 0) {
    rows.push({
      label: 'Plus longue suite sans alcool',
      value: `${r.best.len} j`
    });
  }
  if (r.bestDrink > 0) rows.push({
    label: 'Plus longue suite avec alcool',
    value: `${r.bestDrink} j`
  });
  const lines = [];
  if (r.best.len > 1) lines.push(`Du ${_wDayLabel(r.best.start)} au ${_wDayLabel(r.best.end)}.`);else if (r.best.len === 1) lines.push(`Le ${_wDayLabel(r.best.start)}.`);
  return {
    id: 'sober',
    kicker: 'Jours sans alcool',
    title: 'Sans alcool enregistré',
    figure: String(r.sober),
    unit: _wPlural(r.sober, 'jour', 'jours'),
    lines,
    rows,
    note: 'Un jour compte s’il n’a aucune boisson alcoolisée enregistrée (0 % compris) ; un jour sans saisie n’est pas un jour sobre confirmé.'
  };
}

// Bilan complet (pur). `allDrinks` = tout le journal, `allSessions` = sessions
// calculées une fois sur tout l'historique (cachedBACSessions).
function buildWrapped({
  allDrinks,
  period,
  anchor,
  allSessions = [],
  favKeys = [],
  now = new Date()
}) {
  const p = WRAPPED_PERIODS.includes(period) ? period : 'month';
  const w = wrappedRange(p, anchor, _firstDrinkDate(allDrinks), now);
  w.period = p;
  w.label = periodLabel(p, anchor);
  w.scopeNote = wrappedScopeNote(w);
  const drinks = w.observed.end < w.observed.start ? [] : filterDrinksInRange(allDrinks || [], w.range.start, w.range.end);
  const sessions = sessionsForRange(allSessions, w.range);
  w.empty = drinks.length === 0;
  const cards = [buildIntroCard(w, drinks, sessions)];
  if (!w.empty) {
    cards.push(buildFavoriteCard(drinks, favKeys), buildDiscoveriesCard(allDrinks, w.range), buildHabitsCard(drinks, p, w), buildSoberCard(drinks, w), buildBudgetCard(drinks), buildPlacesCard(drinks));
  }
  w.cards = cards.filter(Boolean);
  return w;
}

// ── 3a. Rendu écran ───────────────────────────────────────────────
function WrappedCard({
  card
}) {
  const S = WRAPPED_STYLE;
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      gap: S.space.block,
      minHeight: 0
    }
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      color: wrappedColor('accent'),
      fontFamily: wrappedFont('kicker'),
      fontSize: S.size.kicker,
      letterSpacing: S.tracking.kicker,
      textTransform: 'uppercase',
      fontWeight: 500,
      marginBottom: 8
    }
  }, card.kicker), /*#__PURE__*/React.createElement("div", {
    style: {
      color: wrappedColor('ink'),
      fontFamily: wrappedFont('title'),
      fontStyle: 'italic',
      fontSize: S.size.title,
      letterSpacing: S.tracking.title,
      lineHeight: 1.1,
      display: '-webkit-box',
      WebkitLineClamp: 2,
      WebkitBoxOrient: 'vertical',
      overflow: 'hidden',
      overflowWrap: 'anywhere'
    }
  }, card.title)), card.figure != null && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'baseline',
      gap: S.space.gap,
      flexWrap: 'wrap'
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: wrappedColor('accent'),
      fontFamily: wrappedFont('figure'),
      fontStyle: 'italic',
      fontSize: S.size.figure,
      letterSpacing: S.tracking.figure,
      lineHeight: 1
    }
  }, card.figure), card.unit && /*#__PURE__*/React.createElement("span", {
    style: {
      color: wrappedColor('ink2'),
      fontFamily: wrappedFont('unit'),
      fontSize: S.size.unit
    }
  }, card.unit)), card.lines && card.lines.map(l => /*#__PURE__*/React.createElement("div", {
    key: l,
    style: {
      color: wrappedColor('ink2'),
      fontSize: S.size.line,
      lineHeight: 1.5
    }
  }, l)), card.bars && /*#__PURE__*/React.createElement(Card, null, /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 150
  }, wd => /*#__PURE__*/React.createElement(SvgBarChart, {
    data: card.bars.data,
    width: wd,
    height: 150,
    color: wrappedColor('accent'),
    formatTooltip: d => [d.fullLabel, `${d.v} ${card.bars.unit}`],
    ariaLabel: card.title
  }))), card.rows && card.rows.length > 0 && /*#__PURE__*/React.createElement(Card, {
    style: {
      display: 'grid',
      gap: 6
    }
  }, card.rows.map(r => /*#__PURE__*/React.createElement(StatRow, {
    key: r.label,
    label: r.label,
    value: r.value,
    truncateLabel: true
  }))), card.note && /*#__PURE__*/React.createElement("div", {
    style: {
      color: wrappedColor('muted'),
      fontSize: S.size.note,
      lineHeight: 1.5
    }
  }, card.note));
}

// Progression d'une story : le remplissage est écrit DIRECTEMENT dans le style
// (rAF), jamais un setState par frame ; la pause fige le temps écoulé.
function useStoryClock({
  index,
  count,
  paused,
  onDone,
  fillRef
}) {
  const elapsedRef = React.useRef(0);
  const onDoneRef = React.useRef(onDone);
  onDoneRef.current = onDone;
  React.useEffect(() => {
    elapsedRef.current = 0;
  }, [index]);
  React.useEffect(() => {
    const el = fillRef.current;
    const paint = () => {
      if (el) el.style.transform = `scaleX(${Math.min(1, elapsedRef.current / WRAPPED_STYLE.story.ms)})`;
    };
    paint();
    if (paused || count === 0 || typeof requestAnimationFrame !== 'function') return undefined;
    let raf = 0,
      last = null;
    const tick = ts => {
      if (last != null) elapsedRef.current += ts - last;
      last = ts;
      paint();
      if (elapsedRef.current >= WRAPPED_STYLE.story.ms) {
        onDoneRef.current();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [index, paused, count, fillRef]);
}
function WrappedView({
  period,
  anchor,
  onClose
}) {
  useTheme();
  useCatPalette();
  const reduced = useReducedMotion();
  const [closing, close] = useSheetClose(onClose);
  useBackButton(true, close);
  const {
    drinks
  } = useDrinks();
  const settings = useSettings();
  const {
    weight,
    gender
  } = widmarkParams(settings);
  const allSessions = React.useMemo(() => cachedBACSessions(drinks, weight, gender), [drinks, weight, gender]);
  const favKeys = React.useMemo(() => parseFavorites(settings), [settings]);
  const wrapped = React.useMemo(() => buildWrapped({
    allDrinks: drinks,
    period,
    anchor,
    allSessions,
    favKeys
  }), [drinks, period, anchor, allSessions, favKeys]);
  const cards = wrapped.cards;
  const [index, setIndex] = React.useState(0);
  const [dir, setDir] = React.useState(1);
  // Réduction des animations : aucun défilement automatique (navigation manuelle).
  const [paused, setPaused] = React.useState(reduced);
  const [held, setHeld] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const fillRef = React.useRef(null);
  const i = Math.min(index, cards.length - 1);
  const card = cards[i];
  const atEnd = i >= cards.length - 1;
  const go = React.useCallback(d => {
    setIndex(cur => {
      const next = Math.max(0, Math.min(cards.length - 1, cur + d));
      if (next !== cur) setDir(d);
      return next;
    });
  }, [cards.length]);
  // Fin de la dernière carte : on s'arrête (pas de fermeture surprise).
  const onDone = React.useCallback(() => {
    if (atEnd) setPaused(true);else go(1);
  }, [atEnd, go]);
  useStoryClock({
    index: i,
    count: cards.length,
    paused: paused || held || exporting || closing,
    onDone,
    fillRef
  });
  React.useEffect(() => {
    if (exporting) return undefined; // la sheet d'export garde le clavier
    const onKey = e => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        go(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        go(-1);
      } else if (e.key === ' ' || e.key === 'k') {
        e.preventDefault();
        setPaused(p => !p);
      } else if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [go, close, exporting]);

  // Appui court = carte précédente (tiers gauche) / suivante ; appui long = pause.
  const holdRef = React.useRef({
    timer: 0,
    long: false
  });
  const onPointerDown = e => {
    if (e.button != null && e.button !== 0) return;
    const h = holdRef.current;
    h.long = false;
    clearTimeout(h.timer);
    h.timer = setTimeout(() => {
      h.long = true;
      setHeld(true);
    }, WRAPPED_STYLE.story.holdMs);
  };
  const onPointerUp = e => {
    const h = holdRef.current;
    clearTimeout(h.timer);
    if (h.long) {
      h.long = false;
      setHeld(false);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    go(rect.width > 0 && x < rect.width / 3 ? -1 : 1);
  };
  const onPointerCancel = () => {
    clearTimeout(holdRef.current.timer);
    holdRef.current.long = false;
    setHeld(false);
  };
  React.useEffect(() => () => clearTimeout(holdRef.current.timer), []);
  const S = WRAPPED_STYLE;
  const iconBtn = (label, icon, onClick, extra) => /*#__PURE__*/React.createElement("button", {
    type: "button",
    "aria-label": label,
    onClick: onClick,
    style: {
      width: 40,
      height: 40,
      borderRadius: 12,
      background: T.surface2,
      color: T.ink,
      border: `1px solid ${T.rule}`,
      display: 'grid',
      placeItems: 'center',
      cursor: 'pointer',
      padding: 0,
      fontFamily: 'inherit',
      flexShrink: 0,
      ...extra
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: icon,
    size: 18
  }));
  const anim = reduced ? undefined : `${dir > 0 ? S.motion.next : S.motion.prev} ${MOTION[S.motion.duration]}ms ${MOTION[S.motion.curve]}`;
  return /*#__PURE__*/React.createElement("div", {
    role: "dialog",
    "aria-modal": "true",
    "aria-label": `Wrapped ${wrapped.label}`,
    style: {
      position: 'fixed',
      inset: 0,
      zIndex: 62,
      background: wrappedColor('bg'),
      color: wrappedColor('ink'),
      display: 'flex',
      flexDirection: 'column',
      animation: pageAnimation(closing, reduced),
      pointerEvents: closing ? 'none' : undefined
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: `calc(env(safe-area-inset-top) + 12px) ${S.space.page}px 0`,
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    "aria-hidden": "true",
    style: {
      display: 'flex',
      gap: 4
    }
  }, cards.map((c, k) => /*#__PURE__*/React.createElement("div", {
    key: c.id,
    style: {
      flex: 1,
      height: S.progressHeight,
      borderRadius: S.radius.progress,
      background: wrappedColor('track'),
      overflow: 'hidden'
    }
  }, /*#__PURE__*/React.createElement("div", {
    key: k < i ? 'fait' : k === i ? 'en-cours' : 'a-venir',
    ref: k === i ? fillRef : null,
    style: {
      height: '100%',
      background: wrappedColor('progress'),
      transformOrigin: 'left center',
      transform: `scaleX(${k < i ? 1 : 0})`
    }
  })))), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      padding: '12px 0 0'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0,
      color: wrappedColor('muted'),
      fontSize: S.size.note,
      fontFamily: fontNum
    }
  }, i + 1, " / ", cards.length), iconBtn(paused ? 'Reprendre le défilement' : 'Mettre en pause', paused ? Ic.play : Ic.pause, () => setPaused(p => !p)), iconBtn('Exporter en image', Ic.download, () => setExporting(true)), iconBtn('Fermer le Wrapped', Ic.close, close))), /*#__PURE__*/React.createElement("div", {
    onPointerDown: onPointerDown,
    onPointerUp: onPointerUp,
    onPointerCancel: onPointerCancel,
    onPointerLeave: onPointerCancel,
    style: {
      flex: 1,
      minHeight: 0,
      overflow: 'auto',
      padding: `${S.space.page}px ${S.space.page}px`,
      touchAction: 'pan-y',
      userSelect: 'none'
    }
  }, /*#__PURE__*/React.createElement("div", {
    key: card.id,
    role: "group",
    "aria-roledescription": "carte",
    "aria-live": "polite",
    "aria-label": `Carte ${i + 1} sur ${cards.length} : ${card.kicker}`,
    style: {
      animation: anim
    }
  }, /*#__PURE__*/React.createElement(WrappedCard, {
    card: card
  }))), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 10,
      padding: `10px ${S.space.page}px calc(env(safe-area-inset-bottom) + 14px)`,
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => go(-1),
    disabled: i === 0,
    "aria-label": "Carte pr\xE9c\xE9dente",
    style: {
      flex: 1,
      padding: 12,
      borderRadius: 12,
      background: T.surface2,
      color: T.ink2,
      border: `1px solid ${T.rule}`,
      fontFamily: 'inherit',
      fontSize: 13,
      cursor: i === 0 ? 'default' : 'pointer',
      opacity: i === 0 ? 0.4 : 1,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.chevL,
    size: 14
  }), " Pr\xE9c\xE9dente"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: atEnd ? close : () => go(1),
    "aria-label": atEnd ? 'Terminer le Wrapped' : 'Carte suivante',
    style: {
      flex: 2,
      padding: 12,
      borderRadius: 12,
      background: T.accent,
      color: T.accentInk,
      border: 'none',
      fontFamily: 'inherit',
      fontSize: 13,
      fontWeight: 600,
      cursor: 'pointer',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6
    }
  }, atEnd ? 'Terminer' : /*#__PURE__*/React.createElement(React.Fragment, null, "Suivante ", /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.chevR,
    size: 14
  })))), exporting && /*#__PURE__*/React.createElement(WrappedExportSheet, {
    wrapped: wrapped,
    onClose: () => setExporting(false)
  }));
}
function WrappedPortal(props) {
  if (typeof document === 'undefined' || !document.body) return null;
  return ReactDOM.createPortal(/*#__PURE__*/React.createElement(WrappedView, props), document.body);
}

// Bouton d'entrée, sous la navigation de période de Stats (Mois / Année).
function WrappedEntry({
  label,
  onOpen
}) {
  const press = usePressScale();
  return /*#__PURE__*/React.createElement("button", _extends({
    type: "button",
    onClick: onOpen
  }, press.handlers, {
    "aria-label": `Ouvrir le Wrapped ${label}`,
    style: {
      width: '100%',
      display: 'flex',
      alignItems: 'center',
      gap: 12,
      marginBottom: 14,
      padding: '12px 14px',
      borderRadius: 14,
      cursor: 'pointer',
      textAlign: 'left',
      background: T.accentSoft,
      border: `1px solid ${T.accentSoftBorder}`,
      color: T.ink,
      fontFamily: 'inherit',
      ...press.style
    }
  }), /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.accent,
      display: 'flex'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.sparkle,
    size: 20
  })), /*#__PURE__*/React.createElement("span", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'block',
      fontSize: 13,
      fontWeight: 600
    }
  }, "Wrapped"), /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'block',
      fontSize: 10.5,
      color: T.muted,
      marginTop: 2
    }
  }, "Le bilan de ", label, " en quelques cartes")), /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted,
      display: 'flex'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.chevR,
    size: 14
  })));
}

// ── 3b. Export en image (canvas, aucune dépendance) ──────────────
// Cartes proposées à l'export et état par défaut : les lieux sont EXCLUS
// tant que l'utilisateur ne les coche pas.
function defaultExportCards(w) {
  return w.cards.filter(c => c.sensitive !== 'places').map(c => c.id);
}

// Masquage avant génération : montant → « Montant masqué », lignes sensibles
// → « ••• ». Les coordonnées n'entrent jamais dans un modèle de carte.
function maskWrappedCard(card, {
  hideAmount = false
} = {}) {
  if (!(hideAmount && card.sensitive === 'amount')) return card;
  return {
    ...card,
    figure: card.figure == null ? null : 'Montant masqué',
    unit: null,
    lines: [],
    rows: (card.rows || []).map(r => r.sensitive ? {
      ...r,
      value: '•••'
    } : r)
  };
}

// Découpe un texte en lignes ≤ maxW (mots, puis césure dure d'un mot trop
// long) ; la dernière ligne gardée finit par « … » si le texte déborde.
function wrapPosterText(text, font, maxW, measure, maxLines = Infinity) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  const push = l => {
    lines.push(l);
  };
  for (let word of words) {
    while (measure(word, font) > maxW && word.length > 1) {
      // Mot plus large que la ligne : césure au dernier caractère qui tient.
      let k = word.length - 1;
      while (k > 1 && measure(word.slice(0, k), font) > maxW) k--;
      if (cur) {
        push(cur);
        cur = '';
      }
      push(word.slice(0, k));
      word = word.slice(k);
    }
    const next = cur ? `${cur} ${word}` : word;
    if (measure(next, font) <= maxW) cur = next;else {
      if (cur) push(cur);
      cur = word;
    }
  }
  if (cur) push(cur);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last.length > 1 && measure(`${last}…`, font) > maxW) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last.replace(/\s+$/, '')}…`;
  return kept;
}
function _posterFont(role, sizePx, {
  italic = false,
  weight = 400
} = {}) {
  return `${italic ? 'italic ' : ''}${weight} ${Math.round(sizePx)}px ${wrappedFont(role)}`;
}

// Mise en page PURE de l'image : renvoie { width, height, ops } — opérations
// de dessin dont les couleurs sont des RÔLES de WRAPPED_STYLE (résolus au
// dessin). `measure(text, font)` est injecté (canvas réel ou faux en test).
function layoutWrappedPoster(w, {
  cardIds,
  hideAmount = false,
  measure
}) {
  const S = WRAPPED_STYLE,
    E = S.export,
    k = E.scale;
  const width = E.width,
    x0 = E.pad,
    innerW = width - 2 * E.pad;
  const ops = [];
  let y = E.pad;
  const text = (str, role, font, x, yy, opts = {}) => ops.push({
    t: 'text',
    text: str,
    color: role,
    font,
    x,
    y: yy,
    align: opts.align || 'left'
  });
  const para = (str, role, font, size, x, maxW, maxLines) => {
    for (const l of wrapPosterText(str, font, maxW, measure, maxLines)) {
      y += size * 1.3;
      text(l, role, font, x, y);
    }
  };
  ops.push({
    t: 'rect',
    x: 0,
    y: 0,
    w: width,
    h: 0,
    r: 0,
    color: 'bg',
    id: 'bg'
  });
  const chosen = w.cards.filter(c => (cardIds || []).includes(c.id)).map(c => maskWrappedCard(c, {
    hideAmount
  }));
  // En-tête (marque + période + portée) seulement si la carte d'ouverture,
  // qui porte déjà ces informations, n'est pas exportée.
  if (!chosen.some(c => c.id === 'intro')) {
    const ks0 = S.size.kicker * k * 1.4;
    y += ks0;
    text('ALCONOTE WRAPPED', 'accent', _posterFont('kicker', ks0, {
      weight: 500
    }), x0, y);
    const titleSize = S.size.title * k * 1.3;
    para(w.label, 'ink', _posterFont('title', titleSize, {
      italic: true
    }), titleSize, x0, innerW, 2);
    if (w.scopeNote) {
      const ns = S.size.note * k * 1.2;
      y += ns * 0.4;
      para(w.scopeNote, 'muted', _posterFont('text', ns), ns, x0, innerW, 3);
    }
    y += E.gap;
  }
  for (const card of chosen) {
    const rect = {
      t: 'rect',
      x: x0,
      y,
      w: innerW,
      h: 0,
      r: S.radius.card * k,
      color: 'card',
      stroke: 'rule'
    };
    ops.push(rect);
    const top = y;
    const cx = x0 + E.cardPad,
      cw = innerW - 2 * E.cardPad;
    y += E.cardPad;
    const ks = S.size.kicker * k;
    y += ks;
    text(String(card.kicker).toUpperCase(), 'accent', _posterFont('kicker', ks, {
      weight: 500
    }), cx, y);
    const ts = S.size.title * k;
    para(card.title, 'ink', _posterFont('title', ts, {
      italic: true
    }), ts, cx, cw, 2);
    const fs = card.figure && card.figure.length > 8 ? S.size.figure * k * 0.6 : S.size.figure * k;
    const figF = _posterFont('figure', fs, {
      italic: true
    });
    if (card.figure != null) {
      y += fs * 1.15;
      text(card.figure, 'accent', figF, cx, y);
    }
    if (card.figure != null && card.unit) {
      const us = S.size.unit * k;
      const ux = cx + measure(card.figure, figF) + S.space.gap * k;
      if (ux + measure(card.unit, _posterFont('unit', us)) <= cx + cw) text(card.unit, 'ink2', _posterFont('unit', us), ux, y);else {
        y += us * 1.4;
        text(card.unit, 'ink2', _posterFont('unit', us), cx, y);
      }
    }
    const ls = S.size.line * k;
    for (const l of card.lines || []) {
      y += ls * 0.5;
      para(l, 'ink2', _posterFont('text', ls), ls, cx, cw, 3);
    }
    if (card.bars && card.bars.data.length) {
      y += S.space.block * k * 0.6;
      const n = card.bars.data.length,
        h = E.barsHeight,
        max = Math.max(1, ...card.bars.data.map(b => b.v));
      const slot = cw / n,
        bw = slot * CHART.bar.widthFrac;
      const lab = S.size.note * k;
      card.bars.data.forEach((b, i) => {
        const bh = Math.max(b.v > 0 ? CHART.bar.minH * k : 0, b.v / max * (h - lab * 2));
        ops.push({
          t: 'rect',
          x: cx + i * slot + (slot - bw) / 2,
          y: y + (h - lab * 2) - bh,
          w: bw,
          h: bh,
          r: CHART.bar.rx * k,
          color: 'accent'
        });
      });
      // Deux libellés d'axe ne se chevauchent jamais (même helper que les charts).
      const labels = thinnedAxisLabels(card.bars.data.map(b => b.label), card.bars.data.map((_, i) => cx + i * slot + slot / 2), {
        lo: cx,
        hi: cx + cw,
        charW: lab * 0.62,
        minGap: CHART.label.minGapX * k
      });
      for (const l of labels) {
        text(card.bars.data[l.i].label, 'muted', _posterFont('num', lab), l.x, y + h - lab * 0.4, {
          align: l.anchor === 'middle' ? 'center' : l.anchor === 'start' ? 'left' : 'right'
        });
      }
      y += h;
    }
    if (card.rows && card.rows.length) {
      y += S.space.block * k * 0.5;
      const rs = S.size.row * k;
      const rowF = _posterFont('text', rs),
        valF = _posterFont('num', rs);
      for (const r of card.rows) {
        y += rs * 0.6;
        ops.push({
          t: 'line',
          x1: cx,
          x2: cx + cw,
          y: y,
          color: 'rule',
          dash: CHART.dash.hair
        });
        y += rs * 1.4;
        const vw = measure(r.value, valF);
        const lbl = wrapPosterText(r.label, rowF, cw - vw - S.space.gap * k, measure, 1)[0] || '';
        text(lbl, 'muted', rowF, cx, y);
        text(r.value, 'ink2', valF, cx + cw, y, {
          align: 'right'
        });
      }
    }
    if (card.note) {
      const ns = S.size.note * k;
      y += ns * 0.6;
      para(card.note, 'muted', _posterFont('text', ns), ns, cx, cw, 4);
    }
    y += E.cardPad;
    rect.h = y - top;
    y += E.gap;
  }
  const fs2 = S.size.note * k;
  y += fs2;
  text('Généré sur l’appareil par AlcoNote', 'muted', _posterFont('text', fs2), x0, y);
  y += E.pad;
  const height = Math.ceil(y);
  ops[0].h = height;
  return {
    width,
    height,
    ops
  };
}
function _roundRect(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

// Dessine la mise en page sur un <canvas> neuf (polices chargées d'abord).
async function renderWrappedPoster(w, opts) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext && canvas.getContext('2d');
  if (!ctx) throw new Error('canvas indisponible');
  const k = WRAPPED_STYLE.export.scale;
  if (document.fonts && document.fonts.load) {
    try {
      await Promise.all([document.fonts.load(_posterFont('title', 30 * k, {
        italic: true
      })), document.fonts.load(_posterFont('text', 14 * k)), document.fonts.load(_posterFont('kicker', 14 * k, {
        weight: 500
      })), document.fonts.load(_posterFont('num', 14 * k))]);
    } catch {/* police de repli */}
  }
  const measure = (str, font) => {
    ctx.font = font;
    return ctx.measureText(str).width;
  };
  const layout = layoutWrappedPoster(w, {
    ...opts,
    measure
  });
  canvas.width = layout.width;
  canvas.height = layout.height;
  for (const op of layout.ops) {
    if (op.t === 'rect') {
      ctx.fillStyle = wrappedColor(op.color);
      _roundRect(ctx, op.x, op.y, op.w, op.h, op.r);
      ctx.fill();
      if (op.stroke) {
        ctx.strokeStyle = wrappedColor(op.stroke);
        ctx.lineWidth = k;
        ctx.stroke();
      }
    } else if (op.t === 'line') {
      ctx.strokeStyle = wrappedColor(op.color);
      ctx.lineWidth = k;
      ctx.setLineDash(String(op.dash).split(/\s+/).map(n => Number(n) * k));
      ctx.beginPath();
      ctx.moveTo(op.x1, op.y);
      ctx.lineTo(op.x2, op.y);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (op.t === 'text') {
      ctx.font = op.font;
      ctx.fillStyle = wrappedColor(op.color);
      ctx.textAlign = op.align;
      ctx.fillText(op.text, op.x, op.y);
    }
  }
  return canvas;
}
function wrappedFileName(w) {
  return `alconote-wrapped-${localDate(w.range.start).slice(0, w.period === 'year' ? 4 : 7)}.png`;
}
function WrappedExportSheet({
  wrapped,
  onClose
}) {
  const [closing, close] = useSheetClose(onClose);
  const [cardIds, setCardIds] = React.useState(() => defaultExportCards(wrapped));
  const [hideAmount, setHideAmount] = React.useState(false);
  const [preview, setPreview] = React.useState({
    url: null,
    blob: null,
    error: null
  });
  const canShareFiles = typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && typeof File === 'function';
  const toggle = id => setCardIds(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
  const hasBudget = cardIds.includes('budget');
  React.useEffect(() => {
    let cancelled = false,
      url = null;
    if (cardIds.length === 0) {
      setPreview({
        url: null,
        blob: null,
        error: null
      });
      return undefined;
    }
    (async () => {
      try {
        const canvas = await renderWrappedPoster(wrapped, {
          cardIds,
          hideAmount
        });
        const blob = await new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('toBlob')), 'image/png'));
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setPreview({
          url,
          blob,
          error: null
        });
      } catch {
        if (!cancelled) setPreview({
          url: null,
          blob: null,
          error: 'Aperçu impossible sur ce navigateur.'
        });
      }
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [wrapped, cardIds, hideAmount]);
  const download = () => {
    if (!preview.url) return;
    const a = document.createElement('a');
    a.href = preview.url;
    a.download = wrappedFileName(wrapped);
    document.body.appendChild(a);
    a.click();
    a.remove();
    Toast.show('Image enregistrée');
  };
  const share = async () => {
    if (!preview.blob) return;
    const file = new File([preview.blob], wrappedFileName(wrapped), {
      type: 'image/png'
    });
    if (!navigator.canShare({
      files: [file]
    })) {
      Toast.show('Partage d’image indisponible : utilise « Télécharger »');
      return;
    }
    try {
      await navigator.share({
        files: [file],
        title: `AlcoNote Wrapped · ${wrapped.label}`
      });
    } catch {/* partage annulé */}
  };
  const btn = (primary, disabled) => ({
    flex: primary ? 2 : 1,
    padding: 14,
    borderRadius: 12,
    fontFamily: 'inherit',
    fontSize: 13,
    cursor: disabled ? 'default' : 'pointer',
    opacity: disabled ? 0.4 : 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    ...(primary ? {
      background: T.accent,
      color: T.accentInk,
      border: 'none',
      fontWeight: 600
    } : {
      background: T.surface2,
      color: T.ink2,
      border: `1px solid ${T.rule}`
    })
  });
  return /*#__PURE__*/React.createElement(SheetOverlay, {
    onClose: close,
    closing: closing,
    label: "Exporter le Wrapped en image"
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.bg,
      borderRadius: '22px 22px 0 0',
      display: 'flex',
      flexDirection: 'column',
      maxHeight: '92vh',
      paddingBottom: 'env(safe-area-inset-bottom)'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '18px 18px 10px',
      display: 'flex',
      alignItems: 'center',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: 20,
      color: T.ink
    }
  }, "Exporter en image"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    "aria-label": "Fermer",
    style: {
      width: 38,
      height: 38,
      borderRadius: 12,
      background: T.surface2,
      color: T.ink,
      border: `1px solid ${T.rule}`,
      display: 'grid',
      placeItems: 'center',
      cursor: 'pointer',
      padding: 0,
      fontFamily: 'inherit'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.close,
    size: 16
  }))), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minHeight: 0,
      overflow: 'auto',
      padding: '0 18px 12px'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10,
      letterSpacing: 1.4,
      textTransform: 'uppercase',
      fontWeight: 500,
      margin: '6px 0 7px'
    }
  }, "Cartes"), /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.surface2,
      border: `1px solid ${T.rule}`,
      borderRadius: 14,
      overflow: 'hidden'
    }
  }, wrapped.cards.map((c, idx) => /*#__PURE__*/React.createElement(ToggleRow, {
    key: c.id,
    label: c.kicker,
    on: cardIds.includes(c.id),
    onToggle: () => toggle(c.id),
    sub: c.sensitive === 'places' ? 'Exclue par défaut · villes seulement, jamais d’adresse ni de coordonnées' : null,
    last: idx === wrapped.cards.length - 1
  }))), hasBudget && /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.surface2,
      border: `1px solid ${T.rule}`,
      borderRadius: 14,
      overflow: 'hidden',
      marginTop: 10
    }
  }, /*#__PURE__*/React.createElement(ToggleRow, {
    label: "Masquer le montant",
    sub: "Le total et le prix moyen sont remplac\xE9s avant la g\xE9n\xE9ration",
    on: hideAmount,
    onToggle: () => setHideAmount(v => !v),
    last: true
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10,
      letterSpacing: 1.4,
      textTransform: 'uppercase',
      fontWeight: 500,
      margin: '14px 0 7px'
    }
  }, "Aper\xE7u"), /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.surface2,
      border: `1px solid ${T.rule}`,
      borderRadius: 14,
      padding: 10,
      display: 'flex',
      justifyContent: 'center',
      minHeight: 120,
      alignItems: 'center'
    }
  }, cardIds.length === 0 ? /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted,
      fontSize: 12,
      fontFamily: fontSerif,
      fontStyle: 'italic'
    }
  }, "Choisis au moins une carte.") : preview.error ? /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted,
      fontSize: 12
    }
  }, preview.error) : preview.url ? /*#__PURE__*/React.createElement("img", {
    src: preview.url,
    alt: `Aperçu de l’image du Wrapped ${wrapped.label}`,
    style: {
      width: '100%',
      maxWidth: 260,
      borderRadius: 12,
      display: 'block'
    }
  }) : /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted,
      fontSize: 12
    }
  }, "G\xE9n\xE9ration\u2026")), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10.5,
      lineHeight: 1.5,
      marginTop: 8
    }
  }, "L\u2019image est g\xE9n\xE9r\xE9e sur l\u2019appareil, sans r\xE9seau. Elle ne contient ni identifiant, ni adresse, ni coordonn\xE9es.")), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 10,
      padding: '10px 18px 16px'
    }
  }, canShareFiles && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: share,
    disabled: !preview.blob,
    style: btn(false, !preview.blob)
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.share,
    size: 15
  }), " Partager"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: download,
    disabled: !preview.url,
    style: btn(true, !preview.url)
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.download,
    size: 15
  }), " T\xE9l\xE9charger"))));
}
Object.assign(window, {
  WRAPPED_STYLE,
  WRAPPED_PERIODS,
  wrappedColor,
  wrappedFont,
  wrappedRange,
  wrappedScopeNote,
  buildWrapped,
  buildIntroCard,
  buildFavoriteCard,
  discoveryKey,
  buildDiscoveriesCard,
  buildBudgetCard,
  placeZoneLabel,
  buildPlacesCard,
  wrappedBuckets,
  buildHabitsCard,
  soberRuns,
  buildSoberCard,
  WrappedCard,
  WrappedView,
  WrappedPortal,
  WrappedEntry,
  defaultExportCards,
  maskWrappedCard,
  wrapPosterText,
  layoutWrappedPoster,
  renderWrappedPoster,
  wrappedFileName,
  WrappedExportSheet
});