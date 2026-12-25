/* AUTO-GENERATED from proto/bac-engine.jsx — do not edit by hand. */
// bac-engine.jsx — Moteur d'alcoolémie UNIQUE (cahier des charges v4, § 1).
// Chargé AVANT stats.js. Toute courbe d'alcoolémie de l'app (sessions,
// jauge temps réel, prévision) passe par la même simulation `simulateBac` ;
// les trois API historiques (computeBACSessions, computeBacOverTime,
// computeBacForecast) en sont des adaptateurs.
// Seul drinkAlcoholGrams (shared.jsx) est lu, et uniquement à l'appel.
//
// Modèle (pessimiste : on surestime, on ne sous-estime jamais) :
//   • diffusion r : Watson (date de naissance + taille + poids), sinon Widmark ;
//   • estomac du 1er ordre : dG/dt = I(t) − k_a·G, k_a selon les repas ;
//   • ingestion uniforme du début à la fin d'une boisson (bolus sans fin) ;
//     boisson EN COURS = max point par point de deux scénarios (a : tout bu
//     au début ; b : bu uniformément jusqu'à maintenant) ;
//   • élimination β0 = 100 mg/L/h, traîne de Michaelis-Menten sous C_réf,
//     plafonnée à β au-dessus ; « sobre » = C < BAC_SOBER.
// Le vomi n'a AUCUN effet sur le taux (décision D2).

const HOUR_MS = 3600_000;
const BAC_STEP_MS = 60_000; // pas d'intégration : 1 min
const BAC_BETA0 = 100; // mg/L/h, β sans calibration (bas de la plage adulte)
const BAC_KA_FASTED = 7; // h⁻¹, absorption à jeun (t½ ≈ 6 min)
const BAC_KA_SNACK = 4; // h⁻¹, après un grignotage
const BAC_KA_MEAL = 2; // h⁻¹, après un repas
const SNACK_EFFECT_H = 1.5; // h, durée d'effet d'un grignotage
const MEAL_EFFECT_H = 3; // h, durée d'effet d'un repas
const BAC_KM = 100; // mg/L, constante de Michaelis (haut de 50–100 : traîne lente)
const BAC_CREF = 500; // mg/L, taux où l'élimination vaut β
const BAC_SOBER = 50; // mg/L, sous ce taux on est « sobre » (fin de session)
const BLOOD_WATER = 0.8; // fraction d'eau du sang (Watson → r)
const DRINK_MAX_OPEN_H = 4; // h, une boisson en cours est close au plus à début + 4 h
const SESSION_MIN_TAIL_H = 0.5; // h, une session reste ouverte ≥ 30 min après sa dernière ingestion
const FORECAST_MIN_ELAPSED_H = 1; // h, plancher du temps occupé par les verres : une tournée notée d'un coup n'est pas un rythme
const FORECAST_DEFAULT_GAP_H = 1; // h, écart supposé entre deux verres au 1er verre, sans session passée
const FORECAST_MAX_RATE_GPH = 60; // cap on the projected drinking pace (~6 standard drinks/h)
const LIVE_TAIL_H = 0.5; // h, la courbe en direct continue après la fin de session
const LIVE_DISPLAY_H = 48; // h, au-delà la dernière session n'est plus affichée en direct
// shortcut: une semaine sans jamais revenir à zéro perdrait son début, passer aux sessions complètes si ça arrive
const LIVE_LOOKBACK_H = 7 * 24;
const DEFAULT_WEIGHT_KG = 70; // poids supposé quand le profil ne renseigne rien
const WIDMARK_R_MALE = 0.68; // facteur de distribution de Widmark (homme)
const WIDMARK_R_FEMALE = 0.55; // facteur de distribution de Widmark (femme)
// Repère historique du modèle, en mg/L.
const BAC_LEGAL_LIMIT = 500;
const CURVE_BEND = 0.5; // mg/L par min², pliure au-delà de laquelle la courbe garde chaque minute
const G_EPS = 1; // mg/L-équivalent : estomac considéré vide en dessous

// Facteur de distribution de Widmark selon le genre (repli sans profil complet).
function widmarkR(gender) {
  return gender === 'female' ? WIDMARK_R_FEMALE : WIDMARK_R_MALE;
}
const _ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

// Âge en années révolues à l'instant `atMs` ; null si date invalide ou future.
function ageAt(birthDate, atMs) {
  const m = _ISO_DAY.exec(String(birthDate || ''));
  if (!m) return null;
  const by = +m[1],
    bm = +m[2],
    bd = +m[3];
  const d = new Date(atMs);
  let age = d.getFullYear() - by;
  if (d.getMonth() + 1 < bm || d.getMonth() + 1 === bm && d.getDate() < bd) age--;
  return age >= 0 ? age : null;
}

// Eau corporelle totale de Watson (1980), en litres (h en cm, m en kg).
// Genre non précisé → équation femme (la plus prudente des deux).
function watsonTBW(gender, age, heightCm, weightKg) {
  return gender === 'male' ? 2.447 - 0.09516 * age + 0.1074 * heightCm + 0.3362 * weightKg : -2.097 + 0.1069 * heightCm + 0.2466 * weightKg;
}

// Le profil permet-il Watson ? (date de naissance + taille valides)
function bacUsesWatson(profile, atMs = Date.now()) {
  const p = profile || {};
  const h = Number(p.height);
  return Number.isFinite(h) && h > 0 && ageAt(p.birthDate, atMs) != null;
}

// Coefficient r du profil à l'instant `atMs` (l'âge est celui de la boisson).
function bacR(profile, atMs) {
  const p = profile || {};
  const m = Number(p.weight) || DEFAULT_WEIGHT_KG;
  if (bacUsesWatson(p, atMs)) {
    const r = watsonTBW(p.gender, ageAt(p.birthDate, atMs), Number(p.height), m) / (BLOOD_WATER * m);
    // Garde-fou contre une saisie aberrante (taille/poids incohérents).
    if (Number.isFinite(r)) return Math.min(1.2, Math.max(0.3, r));
  }
  return widmarkR(p.gender);
}

// Vitesse d'élimination (mg/L/h) au taux C. `mm` : traîne de Michaelis-Menten
// calée sur β à C_réf, plafonnée à β au-dessus (jamais plus rapide que β).
function bacElimRate(C, beta = BAC_BETA0, mm = true) {
  if (C <= 0) return 0;
  if (!mm) return beta;
  const vmax = beta * (BAC_KM + BAC_CREF) / BAC_CREF;
  return Math.min(beta, vmax * C / (BAC_KM + C));
}

// Instant (ms) d'un événement (`at` ISO ou ms).
function eventTs(e) {
  if (!e) return NaN;
  return typeof e.at === 'number' ? e.at : Date.parse(e.at);
}

// Fenêtres d'effet des repas triées { t0, t1, k } (vomis et mesures ignorés).
function mealWindows(events) {
  const out = [];
  for (const e of events || []) {
    if (!e || e.type !== 'meal' && e.type !== 'snack') continue;
    const t0 = eventTs(e);
    if (!Number.isFinite(t0)) continue;
    const meal = e.type === 'meal';
    out.push({
      t0,
      t1: t0 + (meal ? MEAL_EFFECT_H : SNACK_EFFECT_H) * HOUR_MS,
      k: meal ? BAC_KA_MEAL : BAC_KA_SNACK
    });
  }
  return out.sort((a, b) => a.t0 - b.t0);
}

// k_a à l'instant t : le plus faible des repas actifs, sinon à jeun.
// `cursor` { lo } : parcours en temps croissant (O(1) amorti).
function kaAt(meals, t, cursor = {
  lo: 0
}) {
  let k = BAC_KA_FASTED;
  while (cursor.lo < meals.length && meals[cursor.lo].t0 + MEAL_EFFECT_H * HOUR_MS <= t) cursor.lo++;
  for (let i = cursor.lo; i < meals.length && meals[i].t0 <= t; i++) {
    if (t < meals[i].t1 && meals[i].k < k) k = meals[i].k;
  }
  return k;
}

// Boissons datées valides, avec `_ts` (ms), triées. `tsUtc` (boisson reçue d'un
// ami) est l'instant exact calculé sur SON téléphone : il prime sur l'heure
// murale, ambiguë dans un autre fuseau au changement d'heure. À heure égale,
// l'uid départage : même ordre, donc mêmes arrondis, sur tous les téléphones.
function timedDrinks(drinks) {
  return (drinks || []).filter(d => d.date && d.time).map(d => {
    const wall = new Date(`${d.date}T${d.time}`).getTime();
    return {
      ...d,
      _ts: Number.isFinite(wall) && Number(d.tsUtc) > 0 ? Number(d.tsUtc) : wall
    };
  }).filter(d => Number.isFinite(d._ts)).sort((a, b) => a._ts - b._ts || (String(a.uid) < String(b.uid) ? -1 : 1));
}

// Boisson en cours : `endedAt === null` (champ absent = ancienne entrée, bolus).
function isDrinkInProgress(d) {
  return !!d && d.endedAt === null;
}

// Fin effective (ms) d'une boisson terminée ; = début si absente/incohérente.
function drinkEndTs(d, startTs) {
  const e = d && d.endedAt ? Date.parse(d.endedAt) : NaN;
  return Number.isFinite(e) && e > startTs ? e : startTs;
}

// Ingestions { start, endA, endB, endMax, dose (mg/L), drink } triées. Une
// boisson en cours : scénario a = bolus au début, b = uniforme jusqu'à
// maintenant (borné à DRINK_MAX_OPEN_H).
function buildIntakes(drinks, profile, nowMs) {
  const m = Number(profile.weight) || DEFAULT_WEIGHT_KG;
  return timedDrinks(drinks).map(d => {
    d._grams = drinkAlcoholGrams(d);
    const start = d._ts;
    let endA, endB;
    if (isDrinkInProgress(d)) {
      d._live = true;
      endA = start;
      endB = Math.max(start, Math.min(nowMs, start + DRINK_MAX_OPEN_H * HOUR_MS));
    } else {
      endA = endB = drinkEndTs(d, start);
    }
    d._endTs = endB;
    return {
      start,
      endA,
      endB,
      endMax: Math.max(endA, endB),
      dose: 1000 * d._grams / (m * bacR(profile, start)),
      drink: d
    };
  });
}

// Simulation numérique (pas de 1 min). L'estomac décroît exactement
// (G·e^{−k·dt} + entrée constante du pas), le sang par Euler sur le flux
// absorbé (élimination évaluée au point milieu). Deux états avancent de
// front (scénarios a et b, identiques sans boisson en cours) ; le taux rendu
// est leur max. Les périodes à zéro sont sautées : le coût suit la durée des
// sessions, pas l'historique.
//
// Options : events, beta, mm (traîne MM, défaut true), scenario ('max' |
// 'a' | 'b'), t0 / C0 (état de départ), until (ms : simuler au moins
// jusque-là), tailMs (prolonger après la dernière clôture), onSample(ts, bac).
// Retourne { sessions, endT }.
function simulateBac(intakes, opts = {}) {
  const beta = opts.beta || BAC_BETA0;
  const mm = opts.mm !== false;
  const scen = opts.scenario || 'max';
  const meals = mealWindows(opts.events);
  const cursor = {
    lo: 0
  };
  const until = opts.until != null ? opts.until : -Infinity;
  const tailMs = opts.tailMs || 0;
  const onSample = opts.onSample || null;
  const dt = BAC_STEP_MS,
    dtH = dt / HOUR_MS;
  const n = intakes.length;
  const sessions = [];
  if (n === 0) return {
    sessions,
    endT: opts.t0 || 0
  };
  let t = intakes[0].start;
  if (opts.t0 != null && opts.t0 < t) t = opts.t0;
  let Ga = 0,
    Gb = 0,
    Ca = opts.C0 || 0,
    Cb = opts.C0 || 0;
  let next = 0;
  let active = [];
  let cur = null,
    lastClose = -Infinity;
  const pick = (a, b) => scen === 'a' ? a : scen === 'b' ? b : Math.max(a, b);
  let Cd = pick(Ca, Cb);
  if (onSample) onSample(t, Cd);

  // Un pas pour un état (bolus ajouté en début de pas, `cont` = quantité
  // ingérée uniformément pendant le pas). Écrit dans `out` (pas d'allocation).
  const out = {
    G: 0,
    C: 0
  };
  let kPrev = -1,
    E = 0;
  const step = (G, C, bolus, cont, k) => {
    if (k !== kPrev) {
      kPrev = k;
      E = Math.exp(-k * dtH);
    }
    G += bolus;
    const G1 = G * E + cont / (k * dtH) * (1 - E);
    const absorbed = G + cont - G1;
    const elim = Math.min(C + absorbed, bacElimRate(C + absorbed / 2, beta, mm) * dtH);
    out.G = G1;
    out.C = Math.max(0, C + absorbed - elim);
  };
  const closeSession = endTs => {
    const s = cur;
    s.endTs = endTs;
    s.avgBac = s.area / Math.max(1e-9, (endTs - s.startTs) / HOUR_MS);
    const raw = s._raw,
      pk = s._peakIdx;
    // Un point par 5 min suffit là où la courbe est droite ; là où elle se
    // plie (début d'un verre, absorption), on garde chaque minute.
    s.curve = raw.filter((p, i) => i % 5 === 0 || i === pk || i === raw.length - 1 || Math.abs(raw[i - 1].bac - 2 * p.bac + raw[i + 1].bac) > CURVE_BEND);
    delete s._raw;
    delete s._peakIdx;
    s.light = s.peakBac < BAC_SOBER;
    lastClose = endTs;
    cur = null;
  };
  let guard = 0;
  while (guard++ < 5_000_000) {
    // Activation des ingestions qui commencent dans ce pas.
    while (next < n && intakes[next].start < t + dt) {
      const it = intakes[next++];
      active.push(it);
      if (!cur) {
        cur = {
          id: 'sess::' + it.start,
          startTs: it.start,
          endTs: it.start,
          startBac: Cd,
          lastDrinkTs: it.start,
          lastEndTs: it.endMax,
          drinks: [],
          grams: 0,
          peakBac: Cd,
          peakTs: it.start,
          area: 0,
          avgBac: 0,
          curve: [],
          light: false,
          _raw: [{
            ts: t,
            bac: Cd
          }],
          _peakIdx: 0
        };
        sessions.push(cur);
      }
      if (it.drink) {
        cur.drinks.push(it.drink);
        cur.grams += it.drink._grams || 0;
      }
      cur.lastDrinkTs = Math.max(cur.lastDrinkTs, it.start);
      cur.lastEndTs = Math.max(cur.lastEndTs, it.endMax);
    }
    if (!cur && active.length === 0) {
      const stopAt = Math.max(until, lastClose + tailMs);
      const nextStart = next < n ? intakes[next].start : Infinity;
      // Quiescence (sang < 1 mg/L, estomac vide) : saut au prochain événement.
      if (Cd < 1 && pick(Ga, Gb) < 0.01) {
        if (nextStart === Infinity && t >= stopAt) break;
        const land = nextStart === Infinity ? stopAt : nextStart;
        Ga = Gb = Ca = Cb = Cd = 0;
        t = land;
        if (onSample) onSample(t, 0);
        continue;
      }
      if (nextStart === Infinity && t >= stopAt) break;
    }

    // Ingestion du pas, par scénario.
    let bolA = 0,
      contA = 0,
      bolB = 0,
      contB = 0,
      ends = false;
    const t1 = t + dt;
    for (const it of active) {
      if (it.endA <= it.start) {
        if (it.start >= t) bolA += it.dose;
      } else {
        const ov = Math.min(it.endA, t1) - Math.max(it.start, t);
        if (ov > 0) contA += it.dose * ov / (it.endA - it.start);
      }
      if (it.endB <= it.start) {
        if (it.start >= t) bolB += it.dose;
      } else {
        const ov = Math.min(it.endB, t1) - Math.max(it.start, t);
        if (ov > 0) contB += it.dose * ov / (it.endB - it.start);
      }
      if (it.endMax < t1) ends = true;
    }
    // Un bolus (endMax = start < t1) sort de la liste après son pas : compté une fois.
    if (ends) active = active.filter(it => it.endMax >= t1);
    const k = kaAt(meals, t, cursor);
    step(Ga, Ca, bolA, contA, k);
    if (Ga === Gb && Ca === Cb && bolA === bolB && contA === contB) {
      Ga = Gb = out.G;
      Ca = Cb = out.C; // sans boisson en cours : a ≡ b
    } else {
      Ga = out.G;
      Ca = out.C;
      step(Gb, Cb, bolB, contB, k);
      Gb = out.G;
      Cb = out.C;
    }
    const prev = Cd;
    t = t1;
    Cd = pick(Ca, Cb);
    if (onSample) onSample(t, Cd);
    if (cur) {
      cur.area += (prev + Cd) / 2 * dtH;
      cur._raw.push({
        ts: t,
        bac: Cd
      });
      if (Cd > cur.peakBac) {
        cur.peakBac = Cd;
        cur.peakTs = t;
        cur._peakIdx = cur._raw.length - 1;
      }
      const nextStart = next < n ? intakes[next].start : Infinity;
      if (active.length === 0 && nextStart >= t1 && t >= cur.lastEndTs + SESSION_MIN_TAIL_H * HOUR_MS && pick(Ga, Gb) < G_EPS && Cd < BAC_SOBER) {
        closeSession(t);
      }
    }
  }
  if (cur) closeSession(t);
  return {
    sessions,
    endT: t
  };
}

// Profil du moteur depuis les arguments historiques + options. Mêmes bornes
// que clean_shared_profile (schema.sql) : une saisie aberrante donne le même
// taux chez moi et chez mes amis.
const _bounded = v => Number(v) > 0 ? Math.min(1000, Number(v)) : null;
function _bacProfile(weight, gender, opts) {
  const o = opts || {};
  return {
    weight: _bounded(weight) || DEFAULT_WEIGHT_KG,
    gender,
    birthDate: o.birthDate || null,
    height: _bounded(o.height)
  };
}

// Paramètres (poids, genre) depuis les réglages — même lecture partout.
function widmarkParams(settings) {
  const s = settings || {};
  return {
    weight: Number(s.userWeight) || DEFAULT_WEIGHT_KG,
    gender: s.userGender || 'male'
  };
}

// Options moteur (profil Watson + événements) depuis les réglages.
// ── Calibration de β par éthylotest (cahier v4 § 5) ──────────────────
// Mesures saisies pendant les soirées (événements `breath` : value + unit de
// l'appareil). En phase de descente, rien bu entre deux mesures, C(t) ≈ c − βt :
// la pente ne dépend ni de r, ni du poids, ni des quantités bues.
// Facteurs vers mg/L de SANG. Air : rapport légal français 2000 (le rapport
// réel ≈ 2100–2300 : 2000 sous-estime légèrement β, sens prudent).
const BREATH_UNITS = Object.freeze({
  air_mgl: Object.freeze({
    label: 'mg/L d’air',
    factor: 2000
  }),
  // i18n-ignore : libellé affiché via breathUnitLabel()
  blood_gl: Object.freeze({
    label: 'g/L de sang',
    factor: 1000
  }),
  // i18n-ignore
  permille: Object.freeze({
    label: '‰ (g/kg)',
    factor: 1055
  }),
  pct: Object.freeze({
    label: '% BAC (g/dL)',
    factor: 10000
  })
});
const BREATH_DEFAULT_UNIT = 'air_mgl';
// Libellé affiché d'une unité, dans la langue active.
function breathUnitLabel(unit) {
  const k = BREATH_UNITS[unit] ? unit : BREATH_DEFAULT_UNIT;
  return t(`breathUnit.${k}`);
}
const CALIB_MIN_AFTER_DRINK_H = 0.75; // 45 min après la fin de la dernière boisson
const CALIB_MIN_AFTER_MEAL_H = 1.5; // 1 h 30 si un repas dans les 3 h
const CALIB_MEAL_LOOKBACK_H = 3;
const CALIB_MIN_BAC = 200; // zone linéaire (sous : traîne MM)
const CALIB_MIN_POINTS = 3;
const CALIB_MIN_SPAN_H = 1;
const CALIB_SERIES_GAP_H = 6; // deux mesures plus espacées : séries distinctes
const CALIB_SLOPE_MIN = 50; // pente plausible d'une série (mg/L/h)
const CALIB_SLOPE_MAX = 300;
const BETA_CALIB_MIN = 80; // borne de β retenu
const BETA_CALIB_MAX = 250;

// Motifs de rejet, dans la langue active (getters : lus au calcul).
const BREATH_REASONS = Object.freeze({
  get early() {
    return t('breathReason.early');
  },
  get earlyMeal() {
    return t('breathReason.earlyMeal');
  },
  get low() {
    return t('breathReason.low');
  },
  get short() {
    return t('breathReason.short');
  },
  get slope() {
    return t('breathReason.slope');
  },
  get value() {
    return t('breathReason.value');
  }
});
function breathToBlood(value, unit) {
  const u = BREATH_UNITS[unit] || BREATH_UNITS[BREATH_DEFAULT_UNIT];
  const v = Number(value);
  return Number.isFinite(v) && v >= 0 ? v * u.factor : NaN;
}

// Quantile unilatéral à 95 % de Student (table ν ≤ 30, puis Cornish-Fisher).
const _T95 = [6.314, 2.920, 2.353, 2.132, 2.015, 1.943, 1.895, 1.860, 1.833, 1.812, 1.796, 1.782, 1.771, 1.761, 1.753, 1.746, 1.740, 1.734, 1.729, 1.725, 1.721, 1.717, 1.714, 1.711, 1.708, 1.706, 1.703, 1.701, 1.699, 1.697];
function studentT95(nu) {
  if (!(nu >= 1)) return Infinity;
  if (nu <= 30) return _T95[Math.floor(nu) - 1];
  const z = 1.6448536269514722;
  return z + (z ** 3 + z) / (4 * nu) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * nu * nu);
}

// Pente (positive = décroissance) et ordonnée par moindres carrés d'une série.
function _fit(points) {
  const n = points.length;
  const mt = points.reduce((a, p) => a + p.h, 0) / n;
  const mc = points.reduce((a, p) => a + p.bac, 0) / n;
  let sxy = 0,
    sxx = 0;
  for (const p of points) {
    sxy += (p.h - mt) * (p.bac - mc);
    sxx += (p.h - mt) ** 2;
  }
  return {
    slope: sxx > 0 ? -sxy / sxx : NaN,
    mt,
    mc,
    sxx
  };
}

// Classe chaque mesure : { event, ts, bac, ok, reason, series } et les séries
// { id, points, slope, valid, reason }. Boissons : celles du journal.
function breathSeries(events, drinks) {
  const breaths = (events || []).filter(e => e && e.type === 'breath').map(e => ({
    event: e,
    ts: eventTs(e),
    bac: breathToBlood(e.value, e.unit)
  })).filter(p => Number.isFinite(p.ts)).sort((a, b) => a.ts - b.ts);
  if (!breaths.length) return {
    points: [],
    series: []
  };
  const timed = timedDrinks(drinks);
  const meals = (events || []).filter(e => e && (e.type === 'meal' || e.type === 'snack')).map(eventTs).filter(Number.isFinite);
  for (const p of breaths) {
    if (!Number.isFinite(p.bac)) {
      p.ok = false;
      p.reason = BREATH_REASONS.value;
      continue;
    }
    let lastEnd = -Infinity;
    for (const d of timed) {
      if (d._ts > p.ts) break;
      // Boisson encore en cours à l'instant de la mesure : on buvait encore.
      const end = isDrinkInProgress(d) ? Infinity : drinkEndTs(d, d._ts);
      if (end > lastEnd) lastEnd = end;
    }
    const meal = meals.some(t => t <= p.ts && p.ts - t <= CALIB_MEAL_LOOKBACK_H * 3600_000);
    const wait = (meal ? CALIB_MIN_AFTER_MEAL_H : CALIB_MIN_AFTER_DRINK_H) * 3600_000;
    if (p.ts - lastEnd < wait) {
      p.ok = false;
      p.reason = meal ? BREATH_REASONS.earlyMeal : BREATH_REASONS.early;
      continue;
    }
    if (p.bac < CALIB_MIN_BAC) {
      p.ok = false;
      p.reason = BREATH_REASONS.low;
      continue;
    }
    p.ok = true;
    p.reason = null;
  }
  // Séries : mesures retenues consécutives, sans boisson commencée entre deux.
  const series = [];
  let cur = null;
  for (const p of breaths.filter(x => x.ok)) {
    const prev = cur && cur.points[cur.points.length - 1];
    const cut = !prev || p.ts - prev.ts > CALIB_SERIES_GAP_H * 3600_000 || timed.some(d => d._ts > prev.ts && d._ts <= p.ts);
    if (cut) {
      cur = {
        id: series.length,
        points: []
      };
      series.push(cur);
    }
    cur.points.push(p);
  }
  for (const s of series) {
    const t0 = s.points[0].ts;
    const span = (s.points[s.points.length - 1].ts - t0) / 3600_000;
    for (const p of s.points) {
      p.series = s.id;
      p.h = (p.ts - t0) / 3600_000;
    }
    s.slope = s.points.length >= 2 ? _fit(s.points).slope : NaN;
    if (s.points.length < CALIB_MIN_POINTS || span < CALIB_MIN_SPAN_H) s.reason = BREATH_REASONS.short;else if (!(s.slope >= CALIB_SLOPE_MIN && s.slope <= CALIB_SLOPE_MAX)) s.reason = BREATH_REASONS.slope;else s.reason = null;
    s.valid = !s.reason;
    if (!s.valid) for (const p of s.points) {
      p.ok = false;
      p.reason = s.reason;
    }
  }
  return {
    points: breaths,
    series
  };
}

// Pente COMMUNE à toutes les séries valides, ordonnée propre à chacune
// (ANCOVA), puis borne basse unilatérale à 95 % : β = β̂ − t₀,₉₅;ν·SE(β̂),
// ν = N − S − 1, bornée à [80, 250]. null sans série valide.
function calibrateBeta(series) {
  const valid = (series || []).filter(s => s.valid && s.points.length >= CALIB_MIN_POINTS);
  if (!valid.length) return null;
  let sxy = 0,
    sxx = 0,
    n = 0;
  const fits = valid.map(s => _fit(s.points));
  valid.forEach((s, i) => {
    const f = fits[i];
    for (const p of s.points) {
      sxy += (p.h - f.mt) * (p.bac - f.mc);
      sxx += (p.h - f.mt) ** 2;
      n++;
    }
  });
  if (!(sxx > 0)) return null;
  const betaHat = -sxy / sxx;
  let rss = 0;
  valid.forEach((s, i) => {
    const f = fits[i];
    for (const p of s.points) rss += (p.bac - (f.mc - betaHat * (p.h - f.mt))) ** 2;
  });
  const nu = n - valid.length - 1;
  if (nu < 1) return null;
  const se = Math.sqrt(rss / nu / sxx);
  const raw = betaHat - studentT95(nu) * se;
  return {
    beta: Math.max(BETA_CALIB_MIN, Math.min(BETA_CALIB_MAX, raw)),
    betaHat,
    se,
    nu,
    nights: valid.length,
    points: n
  };
}

// Tout le calcul depuis le journal : { points, series, calibration }.
function calibrationFromData(events, drinks) {
  const r = breathSeries(events, drinks);
  return {
    ...r,
    calibration: calibrateBeta(r.series)
  };
}
function bacOptsFromSettings(settings, events, calibration = null) {
  const s = settings || {};
  return {
    birthDate: s.userBirthDate || null,
    height: Number(s.userHeight) || null,
    events: events || [],
    // β retenu par la calibration (sinon BAC_BETA0 dans le moteur).
    beta: calibration && calibration.beta ? calibration.beta : undefined
  };
}

// Sessions d'alcoolémie : une session commence à la première ingestion et
// se clôt quand le taux repasse sous BAC_SOBER, l'estomac vide, au moins
// SESSION_MIN_TAIL_H après la fin de sa dernière boisson. Session « légère »
// (`light`) : pic resté sous BAC_SOBER (boisson sans alcool, très faible…) —
// elle compte comme session mais jamais dans le temps bourré ni la prévision.
//
// Chaque session porte son id déterministe (`sess::<startTs>`) ; son NOM vit
// sur les uid de ses boissons (cf. sessions.jsx › resolveSessionName).
// `curve` : points { ts, bac } (un par 5 min, chaque minute dans les pliures, pic, fin) ; `startBac` : taux
// hérité de la session précédente au moment du début.
function computeBACSessions(drinks, weight = DEFAULT_WEIGHT_KG, gender = 'male', opts = {}) {
  const nowMs = opts.nowMs != null ? opts.nowMs : Date.now();
  const intakes = buildIntakes(drinks, _bacProfile(weight, gender, opts), nowMs);
  if (intakes.length === 0) return [];
  return simulateBac(intakes, {
    events: opts.events,
    beta: opts.beta,
    mm: opts.mm
  }).sessions;
}

// Interpolation linéaire sur des points triés ({ [key], bac }) ; hors bornes :
// 0 avant, dernière valeur après.
// Taux d'une courbe de session { ts, bac } à l'instant ts (interpolé).
function curveBacAt(curve, ts) {
  return _interpBac(curve || [], ts, 'ts');
}
function _interpBac(arr, x, key) {
  if (!arr.length || x < arr[0][key]) return 0;
  const last = arr[arr.length - 1];
  if (x >= last[key]) return last.bac;
  let lo = 0,
    hi = arr.length - 1;
  while (hi - lo > 1) {
    const mid = lo + hi >> 1;
    if (arr[mid][key] <= x) lo = mid;else hi = mid;
  }
  const a = arr[lo],
    b = arr[hi];
  return a.bac + (b.bac - a.bac) * ((x - a[key]) / Math.max(1e-12, b[key] - a[key]));
}

// Dernier passage descendant sous `limit` (h), null si jamais au-dessus.
function _lastDropBelow(samples, limit) {
  for (let i = samples.length - 1; i >= 0; i--) {
    if (samples[i].bac >= limit) {
      const a = samples[i],
        b = samples[i + 1];
      if (!b) return a.h;
      const f = (a.bac - limit) / Math.max(1e-12, a.bac - b.bac);
      return a.h + (b.h - a.h) * f;
    }
  }
  return null;
}

// Courbe temps réel. Retourne :
//   nowMs     : l'instant du calcul (t = 0 de la courbe) — toute heure affichée
//               part de lui, jamais d'un `Date.now()` relu plus tard ;
//   points    : {t (h, rel. à nowMs), bac} à la minute, du début de la
//               DERNIÈRE session à 30 min après sa fin (vide si elle date de
//               plus de 48 h) ;
//   current   : taux maintenant (mg/L, arrondi) ;
//   drinks    : boissons des 48 dernières heures et de la dernière session ;
//   soberInH  : heures avant de repasser définitivement sous BAC_SOBER ;
//   legalInH  : heures avant de repasser définitivement sous BAC_LEGAL_LIMIT.
function computeBacOverTime(drinks, weight, gender, opts = {}) {
  const now = opts.nowMs != null ? opts.nowMs : Date.now();
  const inWindow = timedDrinks(drinks).filter(d => d._ts <= now && now - d._ts <= LIVE_LOOKBACK_H * HOUR_MS);
  const recentMs = now - LIVE_DISPLAY_H * HOUR_MS;
  if (!inWindow.length || inWindow[inWindow.length - 1]._ts < recentMs) {
    return {
      nowMs: now,
      points: [],
      current: 0,
      drinks: [],
      soberInH: 0,
      legalInH: 0
    };
  }
  const intakes = buildIntakes(inWindow, _bacProfile(weight, gender, opts), now);
  const samples = [];
  const {
    sessions
  } = simulateBac(intakes, {
    events: opts.events,
    beta: opts.beta,
    until: now + LIVE_TAIL_H * HOUR_MS,
    tailMs: LIVE_TAIL_H * HOUR_MS,
    onSample: (ts, bac) => samples.push({
      ts,
      h: (ts - now) / HOUR_MS,
      bac
    })
  });
  const last = sessions[sessions.length - 1];
  const endH = (last.endTs - now) / HOUR_MS;
  const tMax = endH > -1 ? Math.max(LIVE_TAIL_H, endH + LIVE_TAIL_H) : endH + LIVE_TAIL_H;
  // Les minutes exactes de la simulation, jamais ré-échantillonnées : la courbe
  // et l'heure du pic ne dépendent pas de la seconde où l'on regarde.
  const pts = [];
  for (let ts = last.startTs; (ts - now) / HOUR_MS <= tMax + 1e-6; ts += BAC_STEP_MS) {
    pts.push({
      t: (ts - now) / HOUR_MS,
      bac: _interpBac(samples, ts, 'ts')
    });
  }
  return {
    nowMs: now,
    points: pts,
    current: Math.round(_interpBac(samples, 0, 'h')),
    drinks: intakes.filter(it => it.start >= Math.min(recentMs, last.startTs)).map(it => it.drink),
    soberInH: Math.max(0, _lastDropBelow(samples, BAC_SOBER) || 0),
    legalInH: Math.max(0, _lastDropBelow(samples, BAC_LEGAL_LIMIT) || 0)
  };
}

// Prévision : la session en cours continue au rythme courant (g/h) jusqu'à
// la durée de consommation moyenne (1re → dernière boisson) des sessions
// passées au moins aussi longues que celle-ci, puis s'élimine.
// Rythme : n verres occupent n intervalles (chacun tient jusqu'au suivant),
// pas n − 1 — diviser par le temps écoulé juste après un verre en comptait
// un de trop. La projection est simulée par le MÊME moteur : boissons de
// la session (une boisson en cours garde l'enveloppe max a/b, b = finie
// maintenant) + une ingestion virtuelle uniforme [maintenant, arrêt estimé] :
// sans verre de plus, elle est identique à la courbe en direct.
//
// Retourne aussi le pic moyen historique et l'ETA à laquelle la projection
// l'atteint (null si jamais : marqueur « ∞ »).
function computeBacForecast(currentBac, allSessions, weight, gender, nowMs, opts = {}) {
  const sessions = (allSessions || []).filter(s => s && s.drinks && s.drinks.length > 0);
  // En cours : contient « maintenant », ou une boisson pas encore finie (une
  // session mémoïsée peut dater d'avant que le scénario b ne l'allonge).
  const ongoing = sessions.find(s => s.startTs <= nowMs && (s.endTs >= nowMs || s.drinks.some(isDrinkInProgress))) || null;
  const past = sessions.filter(s => s !== ongoing && s.endTs <= nowMs && !s.light);
  const hasHistory = past.length >= 1;
  const hasCurrentSession = !!ongoing && currentBac > 0;
  const meanPeakBac = hasHistory ? past.reduce((s, x) => s + (x.peakBac || 0), 0) / past.length : null;
  // Durée de consommation = 1re → dernière boisson, SANS la traîne
  // d'élimination (sinon la projection boirait longtemps après l'arrêt).
  const meanDrinkingMs = hasHistory ? past.reduce((s, x) => s + Math.max(0, (x.lastDrinkTs || x.startTs) - x.startTs), 0) / past.length : null;
  if (!hasCurrentSession) {
    return {
      currentRateGph: 0,
      meanDrinkingMs,
      estStopMs: null,
      meanPeakBac,
      projectedPoints: [],
      etaPeakHours: null,
      hasHistory,
      hasCurrentSession: false
    };
  }
  const sessionStartMs = ongoing.startTs;
  const poured = ongoing.drinks.filter(d => d._ts <= nowMs);
  const totalGrams = poured.reduce((s, d) => s + (d._grams || 0), 0);
  const elapsedMs = nowMs - sessionStartMs;
  const mean = xs => xs.reduce((s, x) => s + x, 0) / xs.length;
  const drinkingMs = s => Math.max(0, (s.lastDrinkTs || s.startTs) - s.startTs);
  const n = poured.length;
  let spanH;
  if (n > 1) {
    spanH = (poured[n - 1]._ts - poured[0]._ts) / HOUR_MS * n / (n - 1);
  } else {
    // Un seul verre : l'écart habituel entre deux verres.
    const gaps = past.filter(s => s.drinks.length > 1).map(s => drinkingMs(s) / HOUR_MS / (s.drinks.length - 1));
    spanH = gaps.length ? mean(gaps) : FORECAST_DEFAULT_GAP_H;
  }
  const occupiedH = Math.max(elapsedMs / HOUR_MS, spanH, FORECAST_MIN_ELAPSED_H);
  const currentRateGph = Math.min(totalGrams / occupiedH, FORECAST_MAX_RATE_GPH);
  const longer = past.map(drinkingMs).filter(ms => ms >= elapsedMs);
  const estStopMs = longer.length ? sessionStartMs + mean(longer) : nowMs;
  const profile = _bacProfile(weight, gender, opts);
  const intakes = buildIntakes(poured, profile, nowMs);
  const extraH = (estStopMs - nowMs) / HOUR_MS;
  if (extraH > 1e-9 && currentRateGph > 0) {
    intakes.push({
      start: nowMs,
      endA: estStopMs,
      endB: estStopMs,
      endMax: estStopMs,
      dose: 1000 * currentRateGph * extraH / (profile.weight * bacR(profile, nowMs)),
      drink: null
    });
    intakes.sort((a, b) => a.start - b.start);
  }
  const samples = [];
  simulateBac(intakes, {
    events: opts.events,
    beta: opts.beta,
    t0: sessionStartMs,
    C0: ongoing.startBac || 0,
    until: nowMs + LIVE_TAIL_H * HOUR_MS,
    tailMs: LIVE_TAIL_H * HOUR_MS,
    onSample: (ts, bac) => {
      if (ts >= nowMs - BAC_STEP_MS) samples.push({
        h: (ts - nowMs) / HOUR_MS,
        bac
      });
    }
  });
  const projectedPoints = [];
  for (let t = 0; t <= samples[samples.length - 1].h + 1e-6; t += 1 / 60) {
    projectedPoints.push({
      t: +t.toFixed(4),
      bac: _interpBac(samples, t, 'h')
    });
  }
  let etaPeakHours = null;
  if (meanPeakBac != null) {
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
    hasHistory,
    hasCurrentSession
  };
}

// Anniversaire aujourd'hui ? Naissance un 29 février → 28 février les années
// non bissextiles. Retourne l'âge atteint, ou null.
function birthdayToday(birthDate, now = new Date()) {
  const m = _ISO_DAY.exec(String(birthDate || ''));
  if (!m) return null;
  const by = +m[1],
    bm = +m[2],
    bd = +m[3];
  const y = now.getFullYear();
  if (y <= by) return null;
  const leap = y % 4 === 0 && y % 100 !== 0 || y % 400 === 0;
  const day = bm === 2 && bd === 29 && !leap ? 28 : bd;
  return now.getMonth() + 1 === bm && now.getDate() === day ? y - by : null;
}
Object.assign(window, {
  BAC_STEP_MS,
  BAC_BETA0,
  BAC_KA_FASTED,
  BAC_KA_SNACK,
  BAC_KA_MEAL,
  SNACK_EFFECT_H,
  MEAL_EFFECT_H,
  BAC_KM,
  BAC_CREF,
  BAC_SOBER,
  BLOOD_WATER,
  DRINK_MAX_OPEN_H,
  SESSION_MIN_TAIL_H,
  FORECAST_MIN_ELAPSED_H,
  FORECAST_DEFAULT_GAP_H,
  FORECAST_MAX_RATE_GPH,
  LIVE_LOOKBACK_H,
  CURVE_BEND,
  DEFAULT_WEIGHT_KG,
  WIDMARK_R_MALE,
  WIDMARK_R_FEMALE,
  BAC_LEGAL_LIMIT,
  widmarkR,
  ageAt,
  watsonTBW,
  bacUsesWatson,
  bacR,
  bacElimRate,
  eventTs,
  mealWindows,
  kaAt,
  timedDrinks,
  isDrinkInProgress,
  drinkEndTs,
  buildIntakes,
  simulateBac,
  bacOptsFromSettings,
  widmarkParams,
  computeBACSessions,
  computeBacOverTime,
  computeBacForecast,
  birthdayToday,
  curveBacAt,
  BREATH_UNITS,
  BREATH_DEFAULT_UNIT,
  breathUnitLabel,
  BREATH_REASONS,
  CALIB_MIN_AFTER_DRINK_H,
  CALIB_MIN_AFTER_MEAL_H,
  CALIB_MIN_BAC,
  CALIB_MIN_POINTS,
  CALIB_MIN_SPAN_H,
  CALIB_SLOPE_MIN,
  CALIB_SLOPE_MAX,
  BETA_CALIB_MIN,
  BETA_CALIB_MAX,
  breathToBlood,
  studentT95,
  breathSeries,
  calibrateBeta,
  calibrationFromData
});