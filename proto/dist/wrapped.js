/* AUTO-GENERATED from proto/wrapped.jsx — do not edit by hand. */
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
// wrapped.jsx — AlcoNote Wrapped : bilan d'un mois ou d'une année en cartes
// plein écran façon « stories » (Stats › Mois / Année › « Wrapped »).
//
// Trois couches, à garder séparées :
//   1. WRAPPED_STYLE — TOUTE la DA du Wrapped (écran ET image exportée).
//      Palette et échelles communes aux deux rendus.
//   2. Constructeurs PURS (buildWrapped + build*Card) — chaque carte rend un
//      modèle neutre { id, kicker, title, figure, unit, lines, rows, bars,
//      note, sensitive } : aucun style, aucun JSX. Testés sous stub-globals.
//   3. Deux rendus du même modèle : WrappedCard (écran) et
//      layoutWrappedPoster → renderWrappedPoster (canvas de l'export).

// ── 1. DA du Wrapped : source unique ──────────────────────────────
// Couleurs = NOMS de tokens `T` (résolus au rendu → suivent le thème, jamais
// de littéral). Polices = rôles fontSans / fontSerif / fontNum. Tailles en px
// CSS ; l'export les multiplie par `export.scale`.
const WRAPPED_STYLE = Object.freeze({
  color: Object.freeze({
    bg: 'bg',
    ink: 'ink',
    ink2: 'ink2',
    muted: 'ink2',
    rule: 'rule',
    accent: 'accent',
    track: 'surface3',
    progress: 'accent'
  }),
  font: Object.freeze({
    kicker: 'num',
    title: 'serif',
    figure: 'serif',
    unit: 'sans',
    text: 'sans',
    num: 'num'
  }),
  size: Object.freeze({
    kicker: 10,
    title: 52,
    figure: 84,
    unit: 16,
    line: 14,
    row: 13,
    note: 11
  }),
  tracking: Object.freeze({
    kicker: 2,
    title: -1.2,
    figure: -1.5
  }),
  // Échelles DESIGN.md § 5 : espacements pairs, rayons de la liste.
  space: Object.freeze({
    page: 22,
    block: 18,
    gap: 10
  }),
  radius: Object.freeze({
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
  // Image exportée : story verticale 9:16.
  export: Object.freeze({
    width: 1080,
    height: 1920,
    scale: 3,
    pad: 72,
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

// ── Binôme : la personne la plus présente (compagnons, cahier v4 § 8.2) ──
// Noms de tiers : carte PRIVÉE (hors export par défaut, comme les lieux).
function buildDuoCard(sessions, people) {
  const duo = people && people.length ? companionDuo(sessions, people) : null;
  if (!duo) return null;
  const rows = [{
    label: 'Alcool pur moyen / session',
    value: `${Math.round(duo.avgGrams)} g`
  }];
  if (duo.place) rows.push({
    label: 'Lieu favori ensemble',
    value: duo.place
  });
  return {
    id: 'duo',
    kicker: 'Ton binôme',
    title: duo.name,
    sensitive: 'people',
    figure: String(duo.sessions),
    unit: _wPlural(duo.sessions, 'session ensemble', 'sessions ensemble'),
    lines: [],
    rows,
    note: 'Compagnons notés avec « Avec… ». Reste sur ton appareil.'
  };
}

// Cartes exclues par défaut de l'export et du récap : lieux, noms de tiers.
function wrappedIsPrivate(c) {
  return c.sensitive === 'places' || c.sensitive === 'people';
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
  people = [],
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
    cards.push(buildFavoriteCard(drinks, favKeys), buildDiscoveriesCard(allDrinks, w.range), buildHabitsCard(drinks, p, w), buildSoberCard(drinks, w), buildBudgetCard(drinks), buildPlacesCard(drinks), buildDuoCard(sessions, people));
  }
  w.cards = cards.filter(Boolean);
  return w;
}

// ── 3a. Rendu écran ───────────────────────────────────────────────
// Gravure commune à la couverture, aux chapitres et au PNG. Repère 360 × 180.
function drawWrappedPrint(ctx, id, x, y, width, height) {
  const scale = Math.min(width / 360, height / 180);
  ctx.save();
  ctx.translate(x + width / 2, y + height / 2);
  ctx.scale(scale, scale);
  ctx.lineJoin = ctx.lineCap = 'round';
  const ink = wrappedColor('ink'),
    paper = wrappedColor('bg'),
    gold = wrappedColor('accent');
  const paint = (fill, stroke, weight) => {
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = weight;
      ctx.stroke();
    }
  };
  const oval = (a, b, rx, ry, fill, stroke, weight = 1) => {
    ctx.beginPath();
    ctx.ellipse(a, b, rx, ry, 0, 0, Math.PI * 2);
    paint(fill, stroke, weight);
  };
  const path = (d, fill, stroke, weight = 1) => {
    const p = new Path2D(d);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(p);
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = weight;
      ctx.stroke(p);
    }
  };
  const star = (a, b, r, color) => {
    ctx.save();
    ctx.translate(a, b);
    ctx.scale(r, r);
    path('M0 -1 Q.06 -.08 .7 0 Q.06 .08 0 1 Q-.06 .08 -.7 0 Q-.06 -.08 0 -1', color);
    ctx.restore();
  };
  // Soleil rayé, reflets sur l'eau et constellation.
  oval(0, -12, 72, 72, gold);
  for (let i = 0; i < 21; i++) {
    const h = -53 + i * 5;
    path(`M-75 ${h} H75`, null, paper, .35 + i * .15);
  }
  ctx.fillStyle = paper;
  ctx.fillRect(-76, 37, 152, 26);
  for (let i = 0; i < 10; i++) {
    const a = 166 - 10 * i,
      b = 39 + i * 4.8;
    oval(0, b, a, .65, gold);
    oval(Math.sin(i * 5) * 9, b, 60 - i * 5, 1.6, gold);
  }
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 21; i++) {
      const t = i * .06 - .35,
        r = i % 4 === 0 ? 102 : 91;
      path(`M${sign * 78 * Math.cos(t)} ${-12 - 78 * Math.sin(t)} L${sign * r * Math.cos(t)} ${-12 - r * Math.sin(t)}`, null, gold, .8);
    }
    star(sign * 126, sign * 18 - 12, 17, ink);
    star(sign * 151, -sign * 15 - 8, 8, gold);
    star(sign * 106, 23, 6, ink);
    oval(sign * 142, 20, 2, 2, gold);
  }
  if (id === 'sober') {
    path('M12 -65 A49 49 0 1 0 48 10 A49 49 0 0 1 12 -65', paper, ink, 2);
    star(21, -28, 22, ink);
    star(42, -44, 9, paper);
  } else if (id === 'discoveries') {
    oval(0, -6, 48, 48, paper, ink, 2);
    oval(0, -6, 43, 43, null, gold, 1.5);
    ctx.save();
    ctx.translate(0, -6);
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? 32 : 63;
      path(`M-9 -9 L0 -${r} L9 -9 L0 0Z`, ink);
      path(`M0 -${r - 5} L7 -10 L0 0Z`, gold);
      ctx.rotate(Math.PI / 4);
    }
    ctx.restore();
    oval(0, -6, 6, 6, paper, ink, 2);
  } else if (id === 'favorite') {
    // Coupe à anses.
    path('M-34 -40 H-60 Q-60 0 -18 0 M34 -40 H60 Q60 0 18 0', null, paper, 8);
    path('M-34 -40 H-60 Q-60 0 -18 0 M34 -40 H60 Q60 0 18 0', null, ink, 3);
    path('M-39 -53 H39 Q36 4 5 10 V28 L25 36 V43 H-25 V36 L-5 28 V10 Q-36 4 -39 -53Z', paper, ink, 3);
    path('M-35 -45 H35 Q30 -4 0 5 Q-30 -4 -35 -45', ink);
    star(0, -23, 19, gold);
  } else if (id === 'budget') {
    for (let i = 0; i < 5; i++) {
      oval(-21, 33 - i * 8, 38, 11, paper, ink, 2);
    }
    oval(19, -6, 44, 44, paper, ink, 3);
    oval(19, -6, 37, 37, null, gold, 2);
    path('M34 -24 C5 -43 -3 34 34 13 M-1 -10 H26 M-1 -3 H23', null, ink, 4);
  } else if (id === 'places') {
    path('M-100 39 L-44 -25 L-22 -6 L12 -52 L95 39Z', paper, ink, 2);
    path('M-100 39 L-44 -25 L-60 12 L-22 -6 L12 -52 L-3 0 L23 -14 L95 39Z', ink);
    path('M-54 39 L12 3 L-11 38 L48 19 L95 39Z', gold);
    path('M0 20 Q-58 -50 0 -56 Q58 -50 0 20Z', ink, paper, 2);
    oval(0, -30, 11, 11, gold);
  } else {
    // Coupe à pied, cerise et pic.
    oval(0, 70, 42, 6, paper, ink, 2);
    path('M-34 70 Q-2 68 -3 51 V1 H3 V51 Q2 68 34 70Z', ink);
    path('M-74 -34 Q-50 13 0 13 Q50 13 74 -34Z', paper, ink, 2);
    path('M-62 -24 Q0 37 62 -24Z', ink);
    oval(0, -34, 74, 9, paper, ink, 2);
    oval(0, -32, 63, 5, gold);
    path('M-18 -16 L62 -77', null, ink, 2);
    oval(62, -77, 3, 3, ink);
    oval(30, -53, 14, 14, ink, paper, 1.5);
    path('M20 -54 Q21 -61 28 -62', null, paper, 2);
    star(-37, -37, 23, ink);
    star(-37, -37, 17, paper);
  }
  ctx.restore();
}
function WrappedPrint({
  id,
  height
}) {
  const ref = React.useRef(null);
  const theme = useTheme();
  React.useLayoutEffect(() => {
    if (typeof Path2D === 'undefined') return;
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawWrappedPrint(ctx, id, 0, 0, canvas.width, canvas.height);
  }, [id, theme]);
  return /*#__PURE__*/React.createElement("canvas", {
    "aria-hidden": "true",
    ref: ref,
    width: 1080,
    height: 540,
    style: {
      display: 'block',
      width: '100%',
      height,
      objectFit: 'contain'
    }
  });
}
function WrappedCard({
  card
}) {
  const S = WRAPPED_STYLE;
  const dense = !!card.bars || card.rows?.length > 2;
  const figureSize = Math.min(S.size.figure, 440 / Math.max(1, card.figure?.length || 0));
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      gap: S.space.gap,
      textAlign: 'center',
      overflowWrap: 'anywhere'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 12,
      alignItems: 'center',
      color: wrappedColor('accent'),
      fontFamily: wrappedFont('kicker'),
      fontSize: S.size.kicker,
      letterSpacing: S.tracking.kicker,
      textTransform: 'uppercase'
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      flex: 1,
      height: 1,
      background: T.accentSoftBorder
    }
  }), card.kicker, /*#__PURE__*/React.createElement("span", {
    style: {
      flex: 1,
      height: 1,
      background: T.accentSoftBorder
    }
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: wrappedFont('title'),
      fontStyle: 'italic',
      textWrap: 'balance',
      fontSize: card.title.length > 18 ? 36 : S.size.title,
      letterSpacing: S.tracking.title,
      lineHeight: 1.06,
      display: '-webkit-box',
      WebkitLineClamp: 2,
      WebkitBoxOrient: 'vertical',
      overflow: 'hidden',
      padding: '0 6px 6px'
    }
  }, card.title), !card.bars && /*#__PURE__*/React.createElement(WrappedPrint, {
    id: card.id,
    height: dense ? 'clamp(96px, 20dvh, 204px)' : 'clamp(128px, 26dvh, 220px)'
  }), card.figure != null && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'baseline',
      gap: 10,
      flexWrap: 'wrap'
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: wrappedColor('accent'),
      fontFamily: wrappedFont('figure'),
      fontStyle: 'italic',
      fontSize: figureSize,
      letterSpacing: S.tracking.figure,
      lineHeight: 1
    }
  }, card.figure), card.unit && /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: wrappedFont('unit'),
      fontSize: S.size.unit
    }
  }, card.unit)), card.lines?.map(l => /*#__PURE__*/React.createElement("div", {
    key: l,
    style: {
      color: T.ink2,
      fontSize: S.size.line,
      lineHeight: 1.4,
      textWrap: 'balance'
    }
  }, l)), card.bars && /*#__PURE__*/React.createElement(ChartAutoWidth, {
    minHeight: 150
  }, wd => /*#__PURE__*/React.createElement(SvgBarChart, {
    data: card.bars.data,
    width: wd,
    height: 150,
    color: wrappedColor('accent'),
    formatTooltip: d => [d.fullLabel, `${d.v} ${card.bars.unit}`],
    ariaLabel: card.title
  })), card.id === 'intro' && card.rows.length > 0 ? /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: '1fr 1fr',
      marginTop: 6
    }
  }, card.rows.map((r, i) => /*#__PURE__*/React.createElement("div", {
    key: r.label,
    style: {
      padding: 8,
      borderTop: `1px solid ${T.rule}`,
      borderLeft: i % 2 ? `1px solid ${T.rule}` : undefined
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontNum,
      fontSize: 16
    }
  }, r.value), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink2,
      fontSize: S.size.note
    }
  }, r.label)))) : card.rows?.length > 0 && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gap: 8,
      textAlign: 'left'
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
      lineHeight: 1.45,
      textWrap: 'balance'
    }
  }, card.note));
}

// Le récap suit les mêmes choix que les images individuelles, dans l'ordre du journal.
function wrappedStories(w, ids) {
  const chapters = w.cards.filter(c => ids.includes(c.id));
  const stories = chapters.map(c => ({
    id: c.id,
    label: c.kicker,
    cardIds: [c.id]
  }));
  if (chapters.length > 1) stories.push({
    id: 'recap',
    label: 'Récap',
    cardIds: chapters.map(c => c.id)
  });
  return stories;
}
function wrappedRecapRow(c) {
  const label = c.id === 'intro' ? 'Journal' : c.kicker;
  const title = c.id === 'intro' ? 'Sur la période' : c.id === 'habits' && !c.figure ? c.lines[0] : c.title;
  const value = c.unit && ['intro', 'favorite', 'places', 'sober', 'duo'].includes(c.id) ? `${c.figure} ${c.unit}` : c.figure || '';
  return {
    label,
    title,
    value
  };
}
function WrappedRecap({
  wrapped
}) {
  const S = WRAPPED_STYLE;
  return /*#__PURE__*/React.createElement("div", {
    style: {
      textAlign: 'center'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontNum,
      fontSize: S.size.kicker,
      letterSpacing: S.tracking.kicker,
      color: T.accent
    }
  }, "ALCONOTE WRAPPED"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: S.size.title,
      lineHeight: 1.15
    }
  }, "Ton r\xE9cap"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: S.size.line,
      color: T.ink2,
      marginBottom: 10
    }
  }, wrapped.label), /*#__PURE__*/React.createElement(WrappedPrint, {
    id: "intro",
    height: "clamp(96px, 17dvh, 180px)"
  }), wrapped.cards.filter(c => !wrappedIsPrivate(c)).map(c => {
    const {
      label,
      title,
      value
    } = wrappedRecapRow(c);
    return /*#__PURE__*/React.createElement("div", {
      key: c.id,
      style: {
        display: 'flex',
        alignItems: 'center',
        textAlign: 'left',
        gap: 10,
        padding: '8px 0',
        borderBottom: `1px solid ${T.rule}`
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        flex: 1,
        minWidth: 0
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        color: T.accent,
        fontSize: S.size.kicker,
        textTransform: 'uppercase',
        fontFamily: fontNum
      }
    }, label), /*#__PURE__*/React.createElement("div", {
      style: {
        fontSize: S.size.row,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap'
      }
    }, title)), /*#__PURE__*/React.createElement("div", {
      style: {
        fontFamily: fontSerif,
        fontStyle: 'italic',
        fontSize: 22,
        maxWidth: '46%',
        overflowWrap: 'anywhere'
      }
    }, value));
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: S.size.note,
      color: T.ink2,
      marginTop: 10
    }
  }, wrapped.scopeNote));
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
  const bacOpts = useBacOpts();
  const allSessions = React.useMemo(() => cachedBACSessions(drinks, weight, gender, bacOpts), [drinks, weight, gender, bacOpts]);
  const favKeys = React.useMemo(() => parseFavorites(settings), [settings]);
  const {
    people
  } = usePeople();
  const wrapped = React.useMemo(() => buildWrapped({
    allDrinks: drinks,
    period,
    anchor,
    allSessions,
    favKeys,
    people
  }), [drinks, period, anchor, allSessions, favKeys, people]);
  const cards = React.useMemo(() => defaultExportCards(wrapped).length > 1 ? [...wrapped.cards, {
    id: 'recap',
    kicker: 'Récap'
  }] : wrapped.cards, [wrapped]);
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
      borderRadius: 99,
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
      overflow: 'hidden',
      animation: pageAnimation(closing, reduced),
      pointerEvents: closing ? 'none' : undefined
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: '100%',
      maxWidth: 480,
      margin: '0 auto',
      boxSizing: 'border-box',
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
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: 20,
      color: T.ink
    }
  }, "AlcoNote"), i + 1, " / ", cards.length), iconBtn(paused ? 'Reprendre le défilement' : 'Mettre en pause', paused ? Ic.play : Ic.pause, () => setPaused(p => !p)), iconBtn('Exporter en image', Ic.share, () => setExporting(true)), iconBtn('Fermer le Wrapped', Ic.close, close))), /*#__PURE__*/React.createElement("div", {
    onPointerDown: onPointerDown,
    onPointerUp: onPointerUp,
    onPointerCancel: onPointerCancel,
    onPointerLeave: onPointerCancel,
    style: {
      flex: 1,
      minHeight: 0,
      overflowY: 'auto',
      overflowX: 'hidden',
      padding: `12px ${S.space.page}px`,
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
      animation: anim,
      minHeight: '100%',
      display: 'grid',
      alignContent: 'center',
      maxWidth: 436,
      margin: '0 auto'
    }
  }, card.id === 'recap' ? /*#__PURE__*/React.createElement(WrappedRecap, {
    wrapped: wrapped
  }) : /*#__PURE__*/React.createElement(WrappedCard, {
    card: card
  }))), /*#__PURE__*/React.createElement("div", {
    style: {
      width: '100%',
      boxSizing: 'border-box',
      maxWidth: 480,
      margin: '0 auto',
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
      borderRadius: 99,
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
    size: 18
  })), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: card.id === 'recap' ? () => setExporting(true) : atEnd ? close : () => go(1),
    "aria-label": card.id === 'recap' ? 'Partager mes stories' : atEnd ? 'Terminer le Wrapped' : 'Carte suivante',
    style: {
      flex: 2,
      padding: 12,
      borderRadius: 99,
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
  }, card.id === 'recap' ? /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.share,
    size: 16
  }), " Partager mes stories") : atEnd ? 'Terminer' : /*#__PURE__*/React.createElement(React.Fragment, null, "Suivante ", /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.chevR,
    size: 14
  })))), exporting && /*#__PURE__*/React.createElement(WrappedExportSheet, {
    initialId: card.id,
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
      background: T.bg,
      border: `1px solid ${T.accentSoftBorder}`,
      color: T.ink,
      fontFamily: 'inherit',
      ...press.style
    }
  }), /*#__PURE__*/React.createElement("span", {
    style: {
      width: '32%'
    }
  }, /*#__PURE__*/React.createElement(WrappedPrint, {
    id: "intro",
    height: 56
  })), /*#__PURE__*/React.createElement("span", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'block',
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: 30
    }
  }, "Wrapped"), /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'block',
      fontFamily: fontNum,
      fontSize: 11,
      color: T.ink2
    }
  }, label)), /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.accentInk,
      background: T.accent,
      borderRadius: 99,
      padding: 12,
      display: 'flex'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.play,
    size: 16
  })));
}

// ── 3b. Export en image (canvas, aucune dépendance) ──────────────
// Cartes proposées à l'export et état par défaut : les lieux sont EXCLUS
// tant que l'utilisateur ne les coche pas.
function defaultExportCards(w) {
  return w.cards.filter(c => !wrappedIsPrivate(c)).map(c => c.id);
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
  const {
      width,
      height,
      pad
    } = E,
    cw = width - 2 * pad,
    cx = pad;
  const chosen = w.cards.filter(c => (cardIds || []).includes(c.id)).map(c => maskWrappedCard(c, {
    hideAmount
  }));
  const solo = chosen.length === 1 ? chosen[0] : null;
  const ops = [{
    t: 'rect',
    x: 0,
    y: 0,
    w: width,
    h: height,
    r: 0,
    color: 'bg'
  }];
  const text = (str, color, font, x, y, {
    align = 'left'
  } = {}) => ops.push({
    t: 'text',
    text: str,
    color,
    font,
    x,
    y,
    align
  });
  const serif = size => _posterFont('title', size, {
    italic: true
  });
  const mono = size => _posterFont('num', size);
  const body = size => _posterFont('text', size);
  const fit = (str, font, maxW) => wrapPosterText(str, font, maxW, measure, 1)[0] || '';
  const center = (str, color, font, y) => text(str, color, font, width / 2, y, {
    align: 'center'
  });
  const rule = y => ops.push({
    t: 'rect',
    x: cx,
    y,
    w: cw,
    h: 3,
    r: 0,
    color: 'rule'
  });
  const print = (id, y, h) => ops.push({
    t: 'print',
    id,
    x: 0,
    y,
    w: width,
    h
  });
  const intro = solo?.id === 'intro';
  center('ALCONOTE WRAPPED', 'accent', mono(36), 164);
  center(w.label, 'ink', serif(Math.min(162, Math.floor(100 * cw / measure(w.label, serif(100))))), 326);
  const scope = wrapPosterText(w.scopeNote || '', body(30), cw, measure, 3);
  const bottom = 1750 - scope.length * 38;
  scope.forEach((line, i) => center(line, 'ink2', body(30), bottom + 54 + i * 38));
  if (!solo) {
    // Une ligne par chapitre : le titre précise ce que mesure le chiffre.
    const step = Math.min(224, (bottom - 805) / Math.max(1, chosen.length));
    const top = Math.min(960, bottom - step * chosen.length);
    print('intro', 365, Math.min(510, top - 390));
    chosen.forEach((c, i) => {
      const y = top + step * i;
      rule(y);
      const {
        label,
        title,
        value
      } = wrappedRecapRow(c);
      const fs = Math.min(86, Math.floor(100 * cw * .43 / Math.max(1, measure(value, serif(100)))));
      const room = cw - measure(value, serif(fs)) - 24;
      const dy = y + step / 2;
      text(label.toUpperCase(), 'accent', mono(27), cx, dy - 14);
      text(fit(title, body(38), room), 'ink', body(38), cx, dy + 36);
      text(value, 'ink', serif(fs), cx + cw, dy + fs * .32, {
        align: 'right'
      });
    });
    rule(top + chosen.length * step);
  } else {
    const card = solo;
    // Composer les détails avant de dimensionner la gravure. Le bloc reste
    // centré entre le titre de période et la note de portée.
    const start = ops.length;
    let y = 0;
    const para = (str, size, lines, color = 'ink2') => {
      for (const l of wrapPosterText(str, body(size), cw, measure, lines)) {
        y += size * 1.28;
        center(l, color, body(size), y);
      }
    };
    if (!intro) {
      y += 38;
      center(card.kicker.toUpperCase(), 'accent', mono(32), y);
      const ts = card.title.length > 18 ? 76 : 100;
      for (const line of wrapPosterText(card.title, serif(ts), cw, measure, 2)) {
        y += ts * 1.1;
        center(line, 'ink', serif(ts), y);
      }
      y += 24;
    }
    if (card.figure != null) {
      const fs = Math.min(210, Math.floor(100 * (cw - 20) / Math.max(1, measure(card.figure, serif(100)))));
      y += fs;
      center(card.figure, 'accent', serif(fs), y);
      if (card.unit) {
        y += 62;
        center(card.unit, 'ink', body(44), y);
      }
      y += 20;
    }
    for (const l of card.lines || []) para(l, 36, 3);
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
    if (card.rows?.length) {
      y += 38;
      for (const row of card.rows) {
        rule(y);
        y += 56;
        const valFont = mono(38),
          labelFont = body(S.size.row * k);
        text(fit(row.label, labelFont, cw - measure(row.value, valFont) - 24), 'ink2', labelFont, cx, y);
        text(row.value, 'ink', valFont, cx + cw, y, {
          align: 'right'
        });
        y += 28;
      }
    }
    if (card.note && !intro) {
      y += 14;
      para(card.note, 30, 5);
    }
    const available = bottom - 380;
    const artH = card.bars ? 0 : Math.min(510, Math.max(0, available - y - 36));
    const offset = 380 + (available - artH - y) / 2;
    // Les variantes et les notes longues peuvent remplir toute la hauteur.
    const ratio = Math.min(1, available / Math.max(1, y));
    for (const op of ops.slice(start)) {
      if (ratio < 1) {
        op.y = 380 + op.y * ratio;
        if (op.font) op.font = op.font.replace(/(\d+)px/, (_, px) => Math.floor(px * ratio) + 'px');
        if (op.h) op.h *= ratio;
      } else op.y += offset + artH;
    }
    if (artH) print(card.id, offset - 18, artH);
  }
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
    if (op.t === 'print') {
      drawWrappedPrint(ctx, op.id, op.x, op.y, op.w, op.h);
    } else if (op.t === 'rect') {
      ctx.fillStyle = wrappedColor(op.color);
      _roundRect(ctx, op.x, op.y, op.w, op.h, op.r);
      ctx.fill();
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

// ZIP sans compression supplémentaire : PNG déjà comprimés, noms ASCII courts.
// En-têtes locaux puis répertoire central (ZIP32), sans dépendance ni serveur.
async function wrappedArchive(files) {
  const local = [],
    central = [];
  let offset = 0,
    directorySize = 0;
  for (const file of files) {
    const name = new TextEncoder().encode(file.name);
    const bytes = new Uint8Array(await file.arrayBuffer());
    let crc = -1;
    for (const byte of bytes) {
      crc ^= byte;
      for (let b = 0; b < 8; b++) crc = crc >>> 1 ^ (crc & 1 ? 0xedb88320 : 0);
    }
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(12, 33, true); // 1er janvier 1980 (date DOS minimale)
    header.setUint32(14, ~crc, true);
    header.setUint32(18, file.size, true);
    header.setUint32(22, file.size, true);
    header.setUint16(26, name.length, true);
    local.push(header, name, file);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    new Uint8Array(entry.buffer, 6, 26).set(new Uint8Array(header.buffer, 4));
    entry.setUint32(42, offset, true);
    central.push(entry, name);
    offset += header.byteLength + name.length + file.size;
    directorySize += entry.byteLength + name.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...local, ...central, end], {
    type: 'application/zip'
  });
}
function canShareStories(files) {
  try {
    return !!files.length && !!navigator.share && !!navigator.canShare?.({
      files
    });
  } catch {
    return false;
  }
}
function WrappedExportSheet({
  wrapped,
  initialId,
  onClose
}) {
  const [closing, close] = useSheetClose(onClose);
  const [cardIds, setCardIds] = React.useState(() => defaultExportCards(wrapped));
  const [hideAmount, setHideAmount] = React.useState(false);
  const [active, setActive] = React.useState(initialId);
  const optionsRef = React.useRef(null);
  const [result, setResult] = React.useState(null);
  const theme = useTheme();
  const stories = React.useMemo(() => wrappedStories(wrapped, cardIds), [wrapped, cardIds]);
  const index = Math.max(0, stories.findIndex(s => s.id === active));
  const story = stories[index];
  const toggle = id => setCardIds(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
  const hasBudget = cardIds.includes('budget');
  const base = wrappedFileName(wrapped).slice(0, -4);
  // Invalider immédiatement les anciens fichiers, y compris pendant un masquage.
  const preview = result?.stories === stories && result.hideAmount === hideAmount && result.theme === theme ? result : null;
  const files = preview?.files || [];
  const current = files[index];
  const canShareOne = current && canShareStories([current]);
  const canShareAll = files.length > 1 && canShareStories(files);
  React.useEffect(() => {
    if (!stories.length) return;
    let cancelled = false;
    const urls = [],
      images = [];
    (async () => {
      try {
        // Un seul canvas haute résolution à la fois sur mobile.
        for (const [i, item] of stories.entries()) {
          const canvas = await renderWrappedPoster(wrapped, {
            cardIds: item.cardIds,
            hideAmount
          });
          try {
            if (cancelled) return;
            const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
            if (cancelled) return;
            if (!blob) throw new Error('PNG');
            const name = `${base}-${String(i + 1).padStart(2, '0')}-${item.id}.png`;
            images.push(new File([blob], name, {
              type: 'image/png'
            }));
            urls.push(URL.createObjectURL(blob));
          } finally {
            canvas.width = canvas.height = 0;
          }
        }
        setResult({
          stories,
          hideAmount,
          theme,
          files: images,
          urls
        });
      } catch {
        if (!cancelled) setResult({
          stories,
          hideAmount,
          theme,
          error: 'Aperçu impossible sur ce navigateur.'
        });
      }
    })();
    return () => {
      cancelled = true;
      urls.forEach(url => URL.revokeObjectURL(url));
    };
  }, [wrapped, stories, hideAmount, theme, base]);
  const download = (url, name) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  const downloadAll = async () => {
    try {
      const url = URL.createObjectURL(await wrappedArchive(files));
      download(url, base + '.zip');
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch {
      Toast.show('Archive indisponible. Télécharge les cartes séparément.');
    }
  };
  const share = async selection => {
    try {
      await navigator.share({
        files: selection
      });
    } catch (e) {
      if (e.name !== 'AbortError') Toast.show('Partage indisponible. Télécharge les images pour Instagram.');
    }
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
  }, "Mes stories"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => optionsRef.current?.scrollIntoView({
      block: 'start'
    }),
    style: {
      ...ghostButton,
      minHeight: 40,
      fontSize: 13,
      color: T.accent
    }
  }, "Choisir les cartes"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    "aria-label": "Fermer",
    style: {
      width: 40,
      height: 40,
      borderRadius: 99,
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
      textAlign: 'center',
      marginBottom: 14
    }
  }, story ? /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    "aria-live": "polite",
    style: {
      fontSize: 12,
      marginBottom: 10,
      color: T.ink2
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: fontNum
    }
  }, index + 1, " / ", stories.length), " \xB7 ", story.label), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 10
    }
  }, [-1, 0, 1].map(d => d === 0 ? /*#__PURE__*/React.createElement("div", {
    key: d,
    style: {
      width: 'min(60%, 22vh, 220px)',
      aspectRatio: '9 / 16',
      borderRadius: 14,
      border: `1px solid ${T.rule}`,
      overflow: 'hidden',
      display: 'grid',
      placeItems: 'center'
    }
  }, current ? /*#__PURE__*/React.createElement("img", {
    src: preview.urls[index],
    alt: `Story ${story.label} · ${wrapped.label}`,
    style: {
      display: 'block',
      width: '100%'
    }
  }) : /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 12,
      color: T.ink2
    }
  }, preview?.error || 'Préparation…')) : /*#__PURE__*/React.createElement("button", {
    key: d,
    type: "button",
    "aria-label": d < 0 ? 'Story précédente' : 'Story suivante',
    disabled: !stories[index + d],
    onClick: () => setActive(stories[index + d].id),
    style: {
      ...btn(false, !stories[index + d]),
      flex: '0 0 40px',
      height: 40,
      padding: 0,
      borderRadius: 99
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: d < 0 ? Ic.chevL : Ic.chevR,
    size: 18
  })))), stories.length > 1 && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 4,
      margin: '12px auto 0',
      maxWidth: 220
    }
  }, stories.map((item, i) => /*#__PURE__*/React.createElement("span", {
    key: item.id,
    style: {
      height: 3,
      borderRadius: 99,
      flex: 1,
      background: index === i ? T.accent : T.surface3
    }
  })))) : /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 13
    }
  }, "Choisis au moins une carte.")), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink2,
      fontSize: 13,
      lineHeight: 1.4,
      marginBottom: 10
    }
  }, "Une story par th\xE8me. D\xE8s deux th\xE8mes, le r\xE9cap termine la s\xE9rie."), /*#__PURE__*/React.createElement("div", {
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
    sub: c.sensitive === 'places' ? 'Exclue par défaut · villes seulement, jamais d’adresse ni de coordonnées' : c.sensitive === 'people' ? 'Exclue par défaut · contient le prénom d’une autre personne' : null,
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
      fontSize: 10.5,
      lineHeight: 1.5,
      marginTop: 8
    }
  }, "Les images sont g\xE9n\xE9r\xE9es sur l\u2019appareil, sans r\xE9seau. Elles ne contiennent ni identifiant, ni adresse, ni coordonn\xE9es.")), /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '10px 18px 16px',
      display: 'grid',
      gap: 8,
      borderTop: `1px solid ${T.rule}`
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink2,
      fontSize: 12,
      lineHeight: 1.4
    }
  }, canShareOne || canShareAll ? 'Dans le menu de partage, choisis Instagram puis Story si proposé. Sinon, importe les images depuis ta galerie.' : 'Pour Instagram, télécharge les images puis sélectionne-les dans Story.'), canShareAll && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => share(files),
    style: btn(true, false)
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.share,
    size: 16
  }), " Partager les ", files.length, " stories"), canShareOne && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => share([current]),
    style: btn(!canShareAll, false)
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.share,
    size: 16
  }), " Partager cette story"), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 8
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    "aria-label": "T\xE9l\xE9charger cette image",
    onClick: () => download(preview.urls[index], current.name),
    disabled: !current,
    style: {
      ...btn(!canShareOne && !canShareAll, !current),
      flex: 1,
      padding: 10
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.download,
    size: 15
  }), " Cette image"), stories.length > 1 && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: downloadAll,
    disabled: !current,
    style: {
      ...btn(false, !current),
      flex: 1,
      padding: 10
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.download,
    size: 15
  }), " Tout (.zip)")))));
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
  buildDuoCard,
  wrappedIsPrivate,
  wrappedBuckets,
  buildHabitsCard,
  soberRuns,
  buildSoberCard,
  WrappedCard,
  WrappedView,
  WrappedPortal,
  WrappedEntry,
  defaultExportCards,
  wrappedStories,
  maskWrappedCard,
  wrapPosterText,
  layoutWrappedPoster,
  renderWrappedPoster,
  wrappedFileName,
  WrappedExportSheet
});