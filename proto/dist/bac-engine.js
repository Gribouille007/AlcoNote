/* AUTO-GENERATED from proto/bac-engine.jsx — do not edit by hand. */
// bac-engine.jsx — Moteur d'alcoolémie UNIQUE (cahier des charges v4, lot 1).
// Chargé AVANT stats.js. Toute courbe d'alcoolémie de l'app (sessions,
// jauge temps réel, prévision) passe par la même marche exacte `walkBac` ;
// les trois API historiques (computeBACSessions, computeBacOverTime,
// computeBacForecast) en sont des adaptateurs, à comportement identique.
// Seul drinkAlcoholGrams (shared.jsx) est lu, et uniquement à l'appel.
//
// Modèle : Widmark, absorption linéaire sur BAC_ABSORPTION_H, élimination
// constante BAC_ELIM_RATE, clamp à zéro (l'élimination s'arrête quand le
// taux touche 0). La courbe est affine par morceaux : sa pente ne change
// qu'aux points de rupture (début/fin d'absorption d'une boisson) et au
// passage par zéro, que la marche place exactement.

const BAC_ELIM_RATE = 150; // mg/L/h, standard Widmark β
const BAC_ABSORPTION_H = 0.5; // h, linear absorption window (alcohol fully absorbed 30 min after a drink)
const FORECAST_MAX_RATE_GPH = 60; // cap on the projected drinking pace (~6 standard drinks/h)
const FORECAST_HORIZON_H = 12; // h, max projected horizon rendered
const DEFAULT_WEIGHT_KG = 70; // poids supposé quand le profil ne renseigne rien
const WIDMARK_R_MALE = 0.68; // facteur de distribution de Widmark (homme)
const WIDMARK_R_FEMALE = 0.55; // facteur de distribution de Widmark (femme)
// Repère historique du modèle, en mg/L.
const BAC_LEGAL_LIMIT = 500;

// Facteur de distribution de Widmark selon le genre. Source unique : la valeur
// vivait en dur dans les trois fonctions BAC.
function widmarkR(gender) {
  return gender === 'female' ? WIDMARK_R_FEMALE : WIDMARK_R_MALE;
}

// Contribution totale d'une boisson au taux, en mg/L (avant élimination).
function drinkPeakBac(grams, weight, gender) {
  return grams * 1000 / ((weight || DEFAULT_WEIGHT_KG) * widmarkR(gender));
}

// Marche exacte du modèle linéaire. `bps` : points de rupture triés
// { t, dr, … } (dr = variation du débit d'absorption, mg/L/h). Le temps est
// dans l'unité de l'appelant : `scale` = unités de t par heure (3 600 000
// pour des ms, 1 pour des heures). Départ en `t` avec `bac` et `rate`.
//
// Chaque morceau de courbe est remis à `onSegment(t0, t1, b0, b1, kind, dh)`
// (dh = durée en heures, telle qu'utilisée pour l'intégration) :
//   'idle'  : à zéro sans montée (b0 = b1 = 0) ;
//   'rise'  : montée depuis zéro ;
//   'zero'  : descente jusqu'à zéro, en t1 exact ;
//   'slope' : morceau affine quelconque.
// `onBreakpoint(bp, bac)` est appelé après chaque point de rupture (débit à
// jour). Après le dernier, la décroissance jusqu'à 0 est émise ('zero').
// Retourne l'état final { t, bac, rate }.
function walkBac(bps, {
  t,
  bac = 0,
  rate = 0,
  elim = BAC_ELIM_RATE,
  scale = 1,
  onSegment,
  onBreakpoint
} = {}) {
  const seg = onSegment || (() => {});
  for (const bp of bps) {
    while (t < bp.t) {
      const net = rate - elim; // mg/L/h
      const dh = (bp.t - t) / scale;
      if (bac <= 1e-9) {
        if (net <= 0) {
          seg(t, bp.t, 0, 0, 'idle', dh);
          bac = 0;
          t = bp.t;
          break;
        }
        const end = net * dh; // à zéro, l'absorption dépasse l'élimination : le taux monte
        seg(t, bp.t, 0, end, 'rise', dh);
        bac = end;
        t = bp.t;
        break;
      }
      if (net < 0) {
        const hZero = bac / -net; // heures avant le retour à 0
        if (hZero <= dh) {
          const tz = t + hZero * scale;
          seg(t, tz, bac, 0, 'zero', hZero);
          bac = 0;
          t = tz;
          continue; // le reste du segment s'écoule à zéro
        }
      }
      const end = Math.max(0, bac + net * dh);
      seg(t, bp.t, bac, end, 'slope', dh);
      bac = end;
      t = bp.t;
    }
    rate += bp.dr;
    if (rate < 1e-9) rate = 0;
    if (onBreakpoint) onBreakpoint(bp, bac);
  }
  // Après le dernier point de rupture il ne reste que l'élimination.
  if (bac > 1e-9) {
    const hZero = bac / elim;
    const tz = t + hZero * scale;
    seg(t, tz, bac, 0, 'zero', hZero);
    bac = 0;
    t = tz;
  }
  return {
    t,
    bac,
    rate
  };
}

// Évaluation par interpolation linéaire entre sommets { h, bac } triés.
// `outside` : valeur hors de la courbe ('zero' → 0, 'clamp' → bord).
function bacAtVerts(verts, x, outside = 'zero') {
  const first = verts[0],
    last = verts[verts.length - 1];
  if (x <= first.h) return outside === 'clamp' ? first.bac : 0;
  if (x >= last.h) return outside === 'clamp' ? last.bac : 0;
  let lo = 0,
    hi = verts.length - 1;
  while (hi - lo > 1) {
    const mid = lo + hi >> 1;
    if (verts[mid].h <= x) lo = mid;else hi = mid;
  }
  const a = verts[lo],
    b = verts[hi];
  const f = (x - a.h) / Math.max(1e-12, b.h - a.h);
  return a.bac + (b.bac - a.bac) * f;
}

// Sommets { h, bac } d'une marche, sans doublon consécutif.
function vertsCollector(h0, bac0) {
  const verts = [{
    h: h0,
    bac: bac0
  }];
  const onSegment = (_t0, t1, _b0, b1) => {
    const last = verts[verts.length - 1];
    if (Math.abs(last.h - t1) < 1e-9 && Math.abs(last.bac - b1) < 1e-9) return;
    verts.push({
      h: t1,
      bac: b1
    });
  };
  return {
    verts,
    onSegment
  };
}

// Boissons datées valides, avec `_ts` (ms), triées.
function timedDrinks(drinks) {
  return drinks.filter(d => d.date && d.time).map(d => ({
    ...d,
    _ts: new Date(`${d.date}T${d.time}`).getTime()
  })).filter(d => Number.isFinite(d._ts)).sort((a, b) => a._ts - b._ts);
}

// BAC-driven sessions: a session begins at the first drink that pushes
// BAC from 0 to >0 and ends exactly when BAC returns to 0. Replaces the
// legacy 4-hour gap heuristic so a "session" reflects a real drinking
// episode (matches the BAC projection curve and the "Temps bourré" /
// records-per-session features).
//
// Each session carries its own deterministic id (`sess::<startTs>`) —
// clé de rendu / d'ouverture de sa page. Son NOM ne s'y accroche pas (l'id
// bouge si une boisson s'insère avant) : il vit sur les uid de ses boissons
// (cf. sessions.jsx › resolveSessionName).
function computeBACSessions(drinks, weight = DEFAULT_WEIGHT_KG, gender = 'male') {
  const hour = 3600_000;
  const T = BAC_ABSORPTION_H;
  const valid = timedDrinks(drinks);
  if (valid.length === 0) return [];
  for (const d of valid) {
    d._grams = drinkAlcoholGrams(d);
    d._peak = drinkPeakBac(d._grams, weight, gender);
  }
  const bps = [];
  for (const d of valid) {
    bps.push({
      t: d._ts,
      dr: d._peak / T,
      d
    }); // absorption begins
    bps.push({
      t: d._ts + T * hour,
      dr: -d._peak / T
    }); // absorption ends
  }
  bps.sort((a, b) => a.t - b.t);
  const sessions = [];
  let cur = null;

  // Sommets exacts { ts, bac } de la courbe de la session ouverte : la courbe
  // est affine par morceaux, `curve` la restitue donc EXACTEMENT (page d'une
  // session), sans second moteur ni échantillonnage.
  const knot = (ts, b) => {
    const c = cur.curve,
      last = c[c.length - 1];
    if (last && Math.abs(last.ts - ts) < 1e-6) {
      last.bac = b;
      return;
    }
    c.push({
      ts,
      bac: b
    });
  };
  const close = endTs => {
    cur.endTs = endTs;
    cur.avgBac = cur.area / Math.max(1e-9, (endTs - cur.startTs) / hour);
    knot(endTs, 0);
    cur = null;
  };
  const onSegment = (t0, t1, b0, b1, kind, dh) => {
    if (kind === 'idle') {
      // Session « légère » : une boisson sans alcool (ou trop faible pour
      // dépasser l'élimination) bue à jeun n'élève JAMAIS le taux, mais
      // c'est bien une session (l'utilisateur a bu) — elle reste ouverte
      // pendant la fenêtre d'absorption de ses boissons (`absorbEndTs`),
      // puis se clôt. Sans clôture, elle restait ouverte et avalait la
      // suivante, même des jours plus tard (bug historique) ; avec une
      // clôture immédiate, elle était écartée (« Hors session », bug
      // signalé : bière sans alcool / très peu alcoolisée sans session).
      if (cur && !(cur.peakBac <= 1e-6 && t1 <= cur.absorbEndTs)) close(t0);
      return;
    }
    if (!cur) return;
    cur.area += (b0 + b1) / 2 * dh; // aire (trapèze), mg/L·h
    if (kind === 'zero') close(t1);else knot(t1, b1);
  };
  const onBreakpoint = (bp, bac) => {
    // A drink-start breakpoint opens or extends a session.
    if (bp.d) {
      if (!cur) {
        cur = {
          id: 'sess::' + bp.d._ts,
          startTs: bp.d._ts,
          endTs: bp.d._ts,
          // provisional, set when the session closes
          lastDrinkTs: bp.d._ts,
          drinks: [bp.d],
          grams: bp.d._grams,
          absorbEndTs: bp.d._ts + T * hour,
          // fin d'absorption de la dernière boisson
          peakBac: bac,
          peakTs: bp.d._ts,
          area: 0,
          // ∫ bac dt sur la session (mg/L·h)
          avgBac: 0,
          // = area / durée (mg/L), posé à la clôture
          curve: [] // sommets exacts { ts, bac } (cf. knot)
        };
        sessions.push(cur);
        knot(bp.t, bac);
      } else {
        cur.drinks.push(bp.d);
        cur.lastDrinkTs = bp.d._ts;
        cur.grams += bp.d._grams;
        cur.absorbEndTs = Math.max(cur.absorbEndTs, bp.d._ts + T * hour);
      }
    }
    // The session peak always sits on a breakpoint, so re-check after each.
    if (cur && bac > cur.peakBac) {
      cur.peakBac = bac;
      cur.peakTs = bp.t;
    }
  };
  const end = walkBac(bps, {
    t: bps[0].t,
    scale: hour,
    onSegment,
    onBreakpoint
  });
  if (cur) close(end.t); // session « légère » encore ouverte en fin de journal

  // Session dont le taux n'a jamais quitté 0 (boisson sans alcool ou très
  // peu alcoolisée) : c'est une session « légère » (`light: true`) — elle
  // compte comme session (liste, Historique, nombre de sessions) mais JAMAIS
  // dans le temps bourré, les moyennes de pic/taux ni la prévision (taux 0).
  for (const s of sessions) {
    s.light = s.peakBac <= 1e-6;
    if (s.light) {
      s.peakBac = 0;
      s.peakTs = s.startTs;
      s.avgBac = 0;
    }
  }
  return sessions;
}

// Courbe BAC temps réel (fenêtre 48 h), par la même marche walkBac.
// L'ancienne forme fermée max(0, Σ absorbé(t) − elim·(t − t_première))
// continuait d'« éliminer » virtuellement pendant les périodes à zéro : avec
// deux épisodes dans la fenêtre (la veille + ce soir), la dette accumulée
// écrasait le taux du soir à 0 — taux courant, sobriété et projection faux.
//
// Retourne :
//   points    : échantillons {t (h, rel. maintenant), bac} à la minute, du
//               début du DERNIER épisode au retour à 0 (+30 min de marge) —
//               un épisode de la veille déjà éliminé n'écrase plus l'échelle.
//   current   : taux maintenant (mg/L, arrondi).
//   soberInH  : heures avant le retour FINAL à 0 (tient compte de
//               l'absorption en cours : le taux peut encore monter) ; 0 si sobre.
//   legalInH  : heures avant de repasser définitivement sous BAC_LEGAL_LIMIT.
//   sobrietyT : instant (h, rel. maintenant) du retour final à 0 ; firstT :
//               première boisson de la fenêtre.
function computeBacOverTime(drinks, weight, gender) {
  const elimRate = BAC_ELIM_RATE;
  const now = Date.now();
  // 48 h (et non 24) : une session marathon à cheval sur plus d'une journée
  // (festival…) serait tronquée par une fenêtre de 24 h — l'épisode courant
  // perdrait ses premières boissons et le taux/la sobriété seraient faux.
  // Le coût reste négligeable : l'échantillonnage démarre au DERNIER épisode.
  const lookback = 48 * 3600_000;
  const recent = timedDrinks(drinks).filter(d => d._ts <= now && now - d._ts <= lookback);
  if (recent.length === 0) {
    return {
      points: [],
      current: 0,
      drinks: [],
      elimRate,
      nowT: 0,
      soberInH: 0,
      legalInH: 0
    };
  }
  const bps = [];
  for (const d of recent) {
    const peak = drinkPeakBac(drinkAlcoholGrams(d), weight, gender);
    const h0 = (d._ts - now) / 3600_000; // heures relatives à maintenant (≤ 0)
    bps.push({
      t: h0,
      dr: peak / BAC_ABSORPTION_H
    });
    bps.push({
      t: h0 + BAC_ABSORPTION_H,
      dr: -peak / BAC_ABSORPTION_H
    });
  }
  bps.sort((a, b) => a.t - b.t);
  const firstT = bps[0].t;
  const {
    verts,
    onSegment
  } = vertsCollector(firstT, 0);
  walkBac(bps, {
    t: firstT,
    onSegment
  });
  const bacAtH = x => bacAtVerts(verts, x);

  // Dernier passage (depuis la fin) au-dessus de `limit` → instant exact du
  // crossing descendant vers le sommet suivant (la courbe se clôt à 0, donc
  // le successeur existe et est ≤ limit).
  const lastDropBelow = limit => {
    for (let i = verts.length - 1; i >= 0; i--) {
      if (verts[i].bac > limit + 1e-9) {
        const a = verts[i],
          b = verts[i + 1];
        const f = (a.bac - limit) / Math.max(1e-12, a.bac - b.bac);
        return a.h + (b.h - a.h) * f;
      }
    }
    return null;
  };
  const zeroH = lastDropBelow(0);
  const legalH = lastDropBelow(BAC_LEGAL_LIMIT);
  const soberInH = zeroH != null ? Math.max(0, zeroH) : 0;
  const legalInH = legalH != null ? Math.max(0, legalH) : 0;

  // Début du DERNIER épisode (≤ maintenant) : dernier sommet à 0 suivi d'une
  // montée. La courbe affichée démarre là — un épisode de la veille déjà
  // éliminé reste compté (drinks/current) mais n'aplatit plus le graphe.
  let chartStartH = firstT;
  for (let i = 0; i < verts.length - 1; i++) {
    if (verts[i].h > 1e-9) break;
    if (verts[i].bac <= 1e-9 && verts[i + 1].bac > 1e-9) chartStartH = verts[i].h;
  }

  // Échantillonnage à la minute (scrub fluide), borné à la vraie session :
  // du début d'épisode à 30 min après le retour à zéro, prolongé à 30 min
  // après « maintenant » tant que la sobriété est récente. Si elle date de
  // plus d'une heure, on n'étire plus jusqu'au présent — des heures de ligne
  // plate écraseraient l'épisode (le marqueur « maintenant » des charts est
  // conditionnel et sort proprement de la fenêtre).
  const endH = verts[verts.length - 1].h;
  const tMax = endH > -1 ? Math.max(0.5, endH + 0.5) : endH + 0.5;
  const step = 1 / 60;
  const pts = [];
  for (let t = chartStartH; t <= tMax + 1e-6; t += step) {
    pts.push({
      t: +t.toFixed(4),
      bac: bacAtH(t)
    });
  }
  return {
    points: pts,
    current: Math.round(bacAtH(0)),
    drinks: recent,
    elimRate,
    nowT: 0,
    sobrietyT: endH,
    firstT,
    soberInH,
    legalInH
  };
}

// Forecast: extrapolate the *current* session forward by assuming the
// user keeps drinking at the same g/h pace until their mean historical
// drinking span (first → last drink) is reached, then declines at the
// standard Widmark elimination rate down to 0.
//
//   currentRateGph  = grams_so_far / max(30min, elapsed_in_session)
//   estStopMs       = sessionStart + mean(past drinking spans)
//
// La courbe projetée est intégrée par la MÊME marche walkBac, en partant de
// `currentBac` à t=0 avec :
//   • l'absorption RESTANTE des verres déjà bus (fenêtres d'absorption qui
//     dépassent « maintenant ») — l'ancien modèle l'ignorait : juste après
//     l'ajout d'un verre, la prévision plongeait alors que la projection
//     montait encore (+300 mg/L d'absorption en vol) ;
//   • une injection constante au rythme courant jusqu'à `estStopMs`.
// La courbe va jusqu'à son retour à 0 ; FORECAST_HORIZON_H n'est plus
// qu'un garde-fou (flag `truncated` quand il tronque réellement).
//
// The function also returns the mean historical peak BAC and the ETA at
// which the projected curve first reaches that peak — `null` if the
// projection never gets there (which the chart renders as an "∞" marker
// pinned to the right edge).
function computeBacForecast(currentBac, allSessions, weight, gender, nowMs, futurePoints = []) {
  const sessions = (allSessions || []).filter(s => s && s.drinks && s.drinks.length > 0);
  // The ongoing session is the one whose BAC window contains "now"
  // (first drink ≤ now ≤ sober-up end). Sessions are chronological and
  // never overlap, so there is at most one.
  const ongoing = sessions.find(s => s.startTs <= nowMs && s.endTs >= nowMs) || null;
  // Sessions « légères » (taux resté à 0) exclues des références : elles
  // tireraient pic moyen et durée moyenne vers zéro.
  const past = sessions.filter(s => s !== ongoing && s.endTs <= nowMs && !s.light);
  const hasHistory = past.length >= 1;
  const hasCurrentSession = !!ongoing && currentBac > 0;
  const meanPeakBac = hasHistory ? past.reduce((s, x) => s + (x.peakBac || 0), 0) / past.length : null;
  // "Drinking span" = first drink → last drink, WITHOUT the sober-up
  // tail. Averaging `endTs − startTs` would bake the elimination tail
  // (peak / elimRate hours) into the duration and make the projection
  // assume the user keeps drinking long after they normally stop —
  // inflating the projected peak by hundreds of mg/L.
  const meanDrinkingMs = hasHistory ? past.reduce((s, x) => s + Math.max(0, (x.lastDrinkTs || x.startTs) - x.startTs), 0) / past.length : null;
  if (!hasCurrentSession) {
    return {
      currentRateGph: 0,
      meanDrinkingMs,
      estStopMs: null,
      meanPeakBac,
      projectedPoints: [],
      etaPeakHours: null,
      truncated: false,
      hasHistory,
      hasCurrentSession: false,
      sessionStartMs: nowMs
    };
  }
  const sessionStartMs = ongoing.startTs;
  // Pace = pure alcohol consumed so far / time since the session's first
  // drink. Reuse the grams computeBACSessions already attached (`_grams`);
  // only count drinks already poured (≤ now) so a future-dated entry can't
  // inflate the rate. Elapsed is floored at the absorption window so a single
  // just-logged drink (≈0 elapsed) doesn't blow the rate up. Capped at
  // FORECAST_MAX_RATE_GPH as a physical backstop.
  const poured = ongoing.drinks.filter(d => d._ts <= nowMs);
  const totalGrams = poured.reduce((s, d) => s + (d._grams || 0), 0);
  const elapsedH = Math.max(BAC_ABSORPTION_H, (nowMs - sessionStartMs) / 3600_000);
  const currentRateGph = Math.min(totalGrams / elapsedH, FORECAST_MAX_RATE_GPH);

  // Project drinking at the current pace until the user would normally
  // stop (current session start + mean historical drinking span). No
  // history → assume they stop now and only the elimination tail shows.
  const estStopMs = meanDrinkingMs != null ? Math.max(nowMs, sessionStartMs + meanDrinkingMs) : nowMs;

  // Injection rate of the EXTRA (still-to-come) drinking, at the current pace.
  const consumptionSlope = drinkPeakBac(currentRateGph, weight, gender); // mg/L/h
  const tStopH = Math.max(0, (estStopMs - nowMs) / 3600_000);

  // `futurePoints` (the realized curve) is accepted for API symmetry but the
  // walk rebuilds the baseline from the drink peaks for an exact t=0 continuity.
  void futurePoints;
  const fbps = [];
  let rate0 = 0; // active absorption rate at t=0 (mg/L/h)
  for (const d of poured) {
    const peak = drinkPeakBac(d._grams || 0, weight, gender);
    const endRelH = (d._ts - nowMs) / 3600_000 + BAC_ABSORPTION_H; // absorption end
    if (endRelH > 1e-9) {
      // still absorbing at now
      rate0 += peak / BAC_ABSORPTION_H;
      fbps.push({
        t: endRelH,
        dr: -peak / BAC_ABSORPTION_H
      });
    }
    // fully absorbed before now → already baked into currentBac.
  }
  if (tStopH > 1e-9 && consumptionSlope > 0) {
    rate0 += consumptionSlope;
    fbps.push({
      t: tStopH,
      dr: -consumptionSlope
    });
  }
  fbps.sort((a, b) => a.t - b.t);
  const bac0 = Math.max(0, currentBac);
  const {
    verts: fverts,
    onSegment
  } = vertsCollector(0, bac0);
  walkBac(fbps, {
    t: 0,
    bac: bac0,
    rate: rate0,
    onSegment
  });
  const tEndH = fverts[fverts.length - 1].h; // curve returns to 0 here
  // The whole curve (down to 0) should fit the chart; FORECAST_HORIZON_H is
  // only a safety so a pathological pace can't trail a multi-hour array.
  // `truncated` lets the chart flag that the tail was clipped.
  const truncated = tEndH > FORECAST_HORIZON_H;
  const tLastH = Math.min(Math.max(tEndH, 1 / 60), FORECAST_HORIZON_H);
  const projectedPoints = [];
  const step = 1 / 60; // 1-min resolution, matches SvgBACForecast scrub granularity
  for (let t = 0; t <= tLastH + 1e-6; t += step) {
    projectedPoints.push({
      t: +t.toFixed(4),
      bac: bacAtVerts(fverts, t, 'clamp')
    });
  }

  // ETA peak: first time the projection crosses the historical peak.
  // Scan the actual curve (it can rise even when netSlope ≤ 0, thanks to the
  // baseline's in-flight absorption), so a simple slope test would miss it.
  // null when the projection never reaches it (peak too high vs. the curve).
  let etaPeakHours = null;
  if (meanPeakBac != null && projectedPoints.length > 0) {
    if (currentBac >= meanPeakBac) {
      etaPeakHours = 0;
    } else {
      for (const p of projectedPoints) {
        if (p.bac >= meanPeakBac) {
          etaPeakHours = p.t;
          break;
        }
      }
    }
  }
  return {
    currentRateGph,
    meanDrinkingMs,
    estStopMs,
    meanPeakBac,
    projectedPoints,
    etaPeakHours,
    truncated,
    hasHistory,
    hasCurrentSession,
    sessionStartMs
  };
}
Object.assign(window, {
  BAC_ELIM_RATE,
  BAC_ABSORPTION_H,
  FORECAST_MAX_RATE_GPH,
  FORECAST_HORIZON_H,
  DEFAULT_WEIGHT_KG,
  WIDMARK_R_MALE,
  WIDMARK_R_FEMALE,
  BAC_LEGAL_LIMIT,
  widmarkR,
  drinkPeakBac,
  walkBac,
  bacAtVerts,
  computeBACSessions,
  computeBacOverTime,
  computeBacForecast
});