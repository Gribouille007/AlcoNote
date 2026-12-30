/* AUTO-GENERATED from proto/shared.jsx — do not edit by hand. */
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
// shared.jsx — tokens, icons, shared primitives
// Two themes: warm dark (espresso/ivory) and warm light (cream/ink).
// T is a mutable global; call setTheme(name) then notify themeListeners to re-render.

const THEMES = {
  dark: {
    bg: 'oklch(16% 0.008 50)',
    surface: 'oklch(20% 0.01 55)',
    surface2: 'oklch(24% 0.012 55)',
    surface3: 'oklch(28% 0.014 55)',
    ink: 'oklch(96% 0.008 85)',
    ink2: 'oklch(78% 0.008 80)',
    muted: 'oklch(55% 0.008 70)',
    rule: 'oklch(30% 0.01 55)',
    accent: 'oklch(72% 0.15 65)',
    accent2: 'oklch(68% 0.14 30)',
    good: 'oklch(72% 0.10 155)',
    shadow: '0 60px 120px rgba(0,0,0,0.5)',
    accentSoft: 'oklch(30% 0.04 65)',
    accentSoftBorder: 'oklch(38% 0.05 65)',
    // Variante « bonne » (verte, hue 155) du couple accentSoft : mêmes L/C que
    // l'ambre → poids visuel identique. Sert la pastille BAC d'un ami favori.
    goodSoft: 'oklch(30% 0.04 155)',
    goodSoftBorder: 'oklch(38% 0.05 155)',
    accentInk: 'oklch(16% 0.008 50)',
    scrim: 'rgba(0,0,0,0.65)',
    dangerBg: 'oklch(45% 0.18 25)',
    dangerBtn: 'oklch(55% 0.20 25)',
    // Encart d'erreur / bouton « soft-danger » (fond + bordure translucides).
    dangerSoftBg: 'oklch(35% 0.10 25 / 0.15)',
    dangerSoftBorder: 'oklch(45% 0.15 25 / 0.4)',
    // Encre blanche fixe sur bouton rouge plein : contraste garanti dans les
    // deux thèmes (accentInk virerait sombre en dark = illisible sur rouge).
    dangerBtnInk: 'oklch(100% 0 0)',
    deltaPos: 'oklch(78% 0.16 155)',
    deltaNeg: 'oklch(74% 0.20 30)',
    deltaPosBg: 'oklch(28% 0.05 155)',
    deltaNegBg: 'oklch(28% 0.06 30)',
    // Zones BAC des charts (léger / au-delà du seuil légal) — consommées via
    // `bacZoneColor` (stats-charts). `T.good` fournit la zone sobre.
    bacWarn: 'oklch(72% 0.16 60)',
    bacDanger: 'oklch(68% 0.20 25)',
    // Médailles du Classement (podium 1/2/3) : or, argent, bronze — texte
    // et pastille (`*`), fond doux (`*Soft`).
    medalGold: 'oklch(80% 0.14 85)',
    medalGoldSoft: 'oklch(30% 0.05 85)',
    medalSilver: 'oklch(80% 0.01 250)',
    medalSilverSoft: 'oklch(30% 0.01 250)',
    medalBronze: 'oklch(70% 0.11 50)',
    medalBronzeSoft: 'oklch(29% 0.05 50)',
    // Équivalent sRGB de `bg`, pour <meta name="theme-color"> : la barre
    // système est peinte par le moteur du navigateur/de l'OS, dont les
    // parseurs les plus anciens ignorent oklch() (et retomberaient alors sur
    // une barre blanche au-dessus d'une app sombre). Garder synchronisé avec
    // `bg` — c'est la MÊME couleur, exprimée pour un parseur minimal.
    metaColor: '#100c0a',
    isDark: true
  },
  light: {
    bg: 'oklch(98% 0.006 85)',
    surface: 'oklch(100% 0 0)',
    surface2: 'oklch(96% 0.006 85)',
    surface3: 'oklch(93% 0.008 80)',
    ink: 'oklch(22% 0.012 55)',
    ink2: 'oklch(38% 0.01 60)',
    muted: 'oklch(52% 0.008 65)',
    rule: 'oklch(90% 0.008 80)',
    // accent / accent2 / muted assombris (vs leurs équivalents dark) pour
    // garantir un contraste WCAG AA (≥ 4.5:1) sur surfaces claires, qu'ils
    // servent de texte (label d'onglet actif, rouge soft-danger) ou de fond
    // sous l'encre blanche `accentInk`. Valeurs vérifiées sur bg/surface2/accentSoft.
    accent: 'oklch(50% 0.15 50)',
    accent2: 'oklch(48% 0.18 30)',
    good: 'oklch(55% 0.12 155)',
    shadow: '0 20px 60px rgba(60,40,20,0.12)',
    accentSoft: 'oklch(95% 0.04 65)',
    accentSoftBorder: 'oklch(85% 0.08 65)',
    // Variante « bonne » (verte, hue 155) du couple accentSoft : mêmes L/C que
    // l'ambre → poids visuel identique. Sert la pastille BAC d'un ami favori.
    goodSoft: 'oklch(95% 0.04 155)',
    goodSoftBorder: 'oklch(85% 0.08 155)',
    accentInk: 'oklch(100% 0 0)',
    scrim: 'rgba(40,30,20,0.35)',
    dangerBg: 'oklch(45% 0.18 25)',
    dangerBtn: 'oklch(55% 0.20 25)',
    // Encart d'erreur / bouton « soft-danger » (fond + bordure translucides).
    dangerSoftBg: 'oklch(35% 0.10 25 / 0.15)',
    dangerSoftBorder: 'oklch(45% 0.15 25 / 0.4)',
    // Encre blanche fixe sur bouton rouge plein : contraste garanti dans les
    // deux thèmes (accentInk virerait sombre en dark = illisible sur rouge).
    dangerBtnInk: 'oklch(100% 0 0)',
    deltaPos: 'oklch(42% 0.14 155)',
    deltaNeg: 'oklch(48% 0.20 30)',
    deltaPosBg: 'oklch(95% 0.04 155)',
    deltaNegBg: 'oklch(95% 0.04 30)',
    // Zones BAC des charts (léger / au-delà du seuil légal) — consommées via
    // `bacZoneColor` (stats-charts). `T.good` fournit la zone sobre.
    bacWarn: 'oklch(58% 0.16 55)',
    bacDanger: 'oklch(54% 0.20 25)',
    // Médailles du Classement (cf. thème sombre) — assombries pour rester
    // lisibles en texte sur fond clair.
    medalGold: 'oklch(58% 0.13 85)',
    medalGoldSoft: 'oklch(95% 0.05 90)',
    medalSilver: 'oklch(55% 0.01 250)',
    medalSilverSoft: 'oklch(94% 0.006 250)',
    medalBronze: 'oklch(52% 0.11 50)',
    medalBronzeSoft: 'oklch(94% 0.03 55)',
    // Équivalent sRGB de `bg` (cf. thème sombre).
    metaColor: '#faf8f4',
    isDark: false
  }
};
const T = {
  ...THEMES.dark
};
T._name = 'dark';
function setTheme(name) {
  const next = THEMES[name] || THEMES.dark;
  for (const k of Object.keys(T)) delete T[k];
  Object.assign(T, next);
  T._name = name;
}
window.__themeListeners = window.__themeListeners || new Set();
function useTheme() {
  const [, force] = React.useReducer(n => n + 1, 0);
  React.useEffect(() => {
    window.__themeListeners.add(force);
    return () => window.__themeListeners.delete(force);
  }, []);
  return T._name;
}

// Reflète le thème courant sur le DOCUMENT (hors arbre React) : attribut
// `data-theme` (fond dégradé + `color-scheme` d'index.html, qui repeint les
// widgets NATIFS — date/heure, scrollbars, autofill), classe body héritée, et
// `<meta name="theme-color">` (barre système du navigateur / de la PWA).
// SOURCE UNIQUE : appelée au boot, à chaque applyTheme et par AppShell — sans
// quoi une bascule laisserait des surfaces hors-React sur l'ancien thème.
function syncThemeToDocument() {
  if (typeof document === 'undefined') return;
  const name = T._name;
  document.documentElement.setAttribute('data-theme', name);
  if (document.body) document.body.className = `theme-${name}`;
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta && document.head) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);
  }
  if (meta) meta.setAttribute('content', T.metaColor);
  // Anneau de focus clavier (cf. injectBaseStyles) aux couleurs du thème.
  try {
    document.documentElement.style.setProperty('--alco-focus', T.accent);
  } catch (e) {}
}

// ── Barre d'état iOS (PWA installée, iOS 26+) ─────────────────────────
// Même en status-bar-style `default`, iOS 26+ voile la barre d'état d'un
// flou « Liquid Glass » (qui déborde sous elle) TANT QUE la page n'expose pas
// un élément `position: fixed` pleine largeur, sous le point (centre, 4 px),
// avec une couleur de fond : WebKit en lit alors le `background-color`
// calculé et peint la barre d'état de cette couleur, opaque, sans flou.
// `theme-color` n'y joue AUCUN rôle. L'en-tête de l'app étant dans le flux,
// rien ne qualifiait : barre floutée, coupée de l'app, et un tiroir ou un
// voile s'y arrêtait net.
// `<StatusBarEdge/>` est cet élément : une bande fixe tout en haut, au-dessus
// de toutes les couches, INVISIBLE (`background-clip: text` sans texte — la
// couleur est déclarée, rien n'est peint) et transparente aux pointeurs. Sa
// couleur suit une pile : le fond de l'app (`T.bg`) par défaut, et chaque
// overlay monté pousse la teinte de ce qui couvre le haut de l'écran
// (`scrimEdgeColor()` sous un voile, `T.bg` sous un tiroir…). Cf.
// docs/plateforme.md § Barre d'état iOS.
const STATUS_EDGE_HEIGHT = 11; // > 10 px : WebKit lit alors le fond calculé (chemin rapide)
const _statusTints = []; // pile de { color }
const _statusListeners = new Set();
function statusTintColor() {
  const top = _statusTints[_statusTints.length - 1];
  return top ? top.color : T.bg;
}
function _notifyStatusTint() {
  _statusListeners.forEach(f => f());
}
// Teinte opaque du haut de l'écran sous le voile `T.scrim` : composite du
// voile (rgba) sur le fond de l'app. Opaque = la barre d'état prend
// exactement la teinte du voile au lieu de rester claire au-dessus.
function scrimEdgeColor() {
  const m = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)/.exec(T.scrim || '');
  if (!m) return T.bg;
  const a = m[4] == null ? 1 : Math.max(0, Math.min(1, parseFloat(m[4])));
  const pct = Math.round(a * 1000) / 10;
  return `color-mix(in srgb, rgb(${m[1]} ${m[2]} ${m[3]}) ${pct}%, ${T.bg})`;
}
// Pousse `color` sur la pile tant que `active` (le dernier monté gagne).
function useStatusBarTint(color, active = true) {
  const useLayout = React.useLayoutEffect || React.useEffect;
  useLayout(() => {
    if (!active || !color) return undefined;
    const entry = {
      color
    };
    _statusTints.push(entry);
    _notifyStatusTint();
    return () => {
      const i = _statusTints.lastIndexOf(entry);
      if (i >= 0) _statusTints.splice(i, 1);
      _notifyStatusTint();
    };
  }, [color, active]);
}
function StatusBarEdge() {
  useTheme(); // `T.bg` (teinte par défaut) suit la bascule de thème
  const [, force] = React.useReducer(x => x + 1, 0);
  React.useEffect(() => {
    _statusListeners.add(force);
    return () => {
      _statusListeners.delete(force);
    };
  }, []);
  return /*#__PURE__*/React.createElement("div", {
    "aria-hidden": "true",
    "data-status-edge": "",
    style: {
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      height: STATUS_EDGE_HEIGHT,
      zIndex: 2147483647,
      pointerEvents: 'none',
      backgroundColor: statusTintColor(),
      backgroundClip: 'text',
      WebkitBackgroundClip: 'text',
      color: 'transparent'
    }
  });
}
function applyTheme(name) {
  const run = () => {
    setTheme(name);
    try {
      localStorage.setItem('alconote.theme', name);
    } catch {}
    // Persist to dbManager too so legacy code stays in sync
    try {
      window.dbManager.setSetting('theme', name).catch(() => {});
    } catch {}
    syncThemeToDocument();
    window.__themeListeners.forEach(f => f());
  };
  // Bascule en FONDU ENCHAÎNÉ (View Transitions) : l'ancien thème se fond
  // dans le nouveau au lieu d'un flash clair↔sombre — un saut de luminosité
  // brutal est précisément ce qu'on évite la nuit. Le navigateur fige une
  // capture, on repeint TOUT en synchrone (flushSync), il fond les deux.
  // Sans l'API (ou en reduced-motion, ou avant le montage) : bascule sèche.
  let animated = false;
  try {
    animated = typeof document !== 'undefined' && typeof document.startViewTransition === 'function' && name !== T._name && !!document.querySelector('.alco-shell') && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) {
    animated = false;
  }
  if (!animated) {
    run();
    return;
  }
  let done = false;
  const once = () => {
    if (!done) {
      done = true;
      run();
    }
  };
  try {
    document.startViewTransition(() => {
      if (window.ReactDOM && typeof window.ReactDOM.flushSync === 'function') window.ReactDOM.flushSync(once);else once();
    });
  } catch (e) {
    once();
  }
}
(function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem('alconote.theme');
  } catch {}
  if (!saved) {
    // auto -> follows system
    saved = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  if (THEMES[saved]) setTheme(saved);
  syncThemeToDocument();
})();
const fontSans = '"Geist", ui-sans-serif, system-ui, sans-serif';
const fontSerif = '"Instrument Serif", "Times New Roman", serif';
const fontNum = '"Geist Mono", ui-monospace, monospace';

// ── Motion : source unique de vérité des durées/easing ─────────────
// Aucun composant ne code une durée en dur : tout passe par MOTION
// (cf. CLAUDE.md › DA). Registre sobre, sans rebond.
const MOTION = Object.freeze({
  fast: 180,
  base: 220,
  // Trajets LONGS (une sheet traverse sa propre hauteur, un tiroir sa
  // largeur, une page pousse depuis la droite) : plus de distance ⇒ plus de
  // temps, sinon le mouvement « claque ». Les sorties restent à `fast`.
  sheet: 340,
  page: 300,
  stagger: 38,
  // ms entre deux items d'une liste
  pulse: 1000,
  // un battement d'attente (localisation en cours)
  ease: 'cubic-bezier(.2,.6,.2,1)',
  // calme, sans overshoot
  // Décélération longue des surfaces qui ARRIVENT (sheets, tiroir, pages) :
  // départ vif, pose douce — la courbe des feuilles iOS, sans rebond.
  easeOut: 'cubic-bezier(.32,.72,0,1)',
  // Accélération des surfaces qui PARTENT : elles quittent l'écran en
  // prenant de la vitesse au lieu de ralentir avant de disparaître.
  easeIn: 'cubic-bezier(.4,0,1,1)',
  press: 0.97,
  // scale au tap
  pressIn: 90,
  // enfoncement quasi instantané…
  pressOut: 260 // …relâchement plus souple
});

// ── Icons ──────────────────────────────────────────────────────────
const Ic = {
  menu: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round"
  }, /*#__PURE__*/React.createElement("line", {
    x1: "4",
    y1: "7",
    x2: "20",
    y2: "7"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "4",
    y1: "13",
    x2: "20",
    y2: "13"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "4",
    y1: "19",
    x2: "14",
    y2: "19"
  })),
  search: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("circle", {
    cx: "11",
    cy: "11",
    r: "7"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "21",
    y1: "21",
    x2: "16.5",
    y2: "16.5"
  })),
  close: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round"
  }, /*#__PURE__*/React.createElement("line", {
    x1: "6",
    y1: "6",
    x2: "18",
    y2: "18"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "18",
    y1: "6",
    x2: "6",
    y2: "18"
  })),
  plus: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round"
  }, /*#__PURE__*/React.createElement("line", {
    x1: "12",
    y1: "5",
    x2: "12",
    y2: "19"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "5",
    y1: "12",
    x2: "19",
    y2: "12"
  })),
  scan: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M4 8V5a1 1 0 0 1 1-1h3"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M16 4h3a1 1 0 0 1 1 1v3"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M20 16v3a1 1 0 0 1-1 1h-3"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M8 20H5a1 1 0 0 1-1-1v-3"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "7",
    y1: "8",
    x2: "7",
    y2: "16"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "10",
    y1: "8",
    x2: "10",
    y2: "16"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "13",
    y1: "8",
    x2: "13",
    y2: "16"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "17",
    y1: "8",
    x2: "17",
    y2: "16"
  })),
  chev: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("polyline", {
    points: "6 9 12 15 18 9"
  })),
  chevL: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("polyline", {
    points: "15 18 9 12 15 6"
  })),
  chevR: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("polyline", {
    points: "9 18 15 12 9 6"
  })),
  back: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("line", {
    x1: "19",
    y1: "12",
    x2: "5",
    y2: "12"
  }), /*#__PURE__*/React.createElement("polyline", {
    points: "12 19 5 12 12 5"
  })),
  trash: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("polyline", {
    points: "3 6 5 6 21 6"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"
  })),
  pin: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "10",
    r: "3"
  })),
  star: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "currentColor"
  }, /*#__PURE__*/React.createElement("polygon", {
    points: "12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"
  })),
  starOutline: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("polygon", {
    points: "12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"
  })),
  filter: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("polygon", {
    points: "22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"
  })),
  cal: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("rect", {
    x: "3",
    y: "4",
    width: "18",
    height: "18",
    rx: "2"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "16",
    y1: "2",
    x2: "16",
    y2: "6"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "8",
    y1: "2",
    x2: "8",
    y2: "6"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "3",
    y1: "10",
    x2: "21",
    y2: "10"
  })),
  clock: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "12",
    r: "9"
  }), /*#__PURE__*/React.createElement("polyline", {
    points: "12 7 12 12 15 14"
  })),
  // Repas (fourchette + couteau), vomi (goutte), téléphone (appel d'urgence).
  meal: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M5 3v5a2 2 0 0 0 4 0V3"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "7",
    y1: "3",
    x2: "7",
    y2: "21"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M17 21V3c-1.9 1.2-3 3.4-3 6.5V13h3"
  })),
  vomit: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M12 3s-5.5 6.2-5.5 10.5a5.5 5.5 0 0 0 11 0C17.5 9.2 12 3 12 3z"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M14.5 14a2.5 2.5 0 0 1-2.5 2.5"
  })),
  breath: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("rect", {
    x: "8",
    y: "2",
    width: "8",
    height: "20",
    rx: "3"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "12",
    y1: "2",
    x2: "12",
    y2: "5"
  }), /*#__PURE__*/React.createElement("rect", {
    x: "10",
    y: "9",
    width: "4",
    height: "5",
    rx: "1"
  })),
  phone: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"
  })),
  edit: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M12 20h9"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"
  })),
  check: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "2",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("polyline", {
    points: "20 6 9 17 4 12"
  })),
  download: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"
  }), /*#__PURE__*/React.createElement("polyline", {
    points: "7 10 12 15 17 10"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "12",
    y1: "15",
    x2: "12",
    y2: "3"
  })),
  upload: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"
  }), /*#__PURE__*/React.createElement("polyline", {
    points: "17 8 12 3 7 8"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "12",
    y1: "3",
    x2: "12",
    y2: "15"
  })),
  copy: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("rect", {
    x: "9",
    y: "9",
    width: "13",
    height: "13",
    rx: "2",
    ry: "2"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"
  })),
  car: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "2",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M14 16H9m10 0h3v-3.15a1 1 0 00-.84-.99L16 11l-2.7-3.6a1 1 0 00-.8-.4H5.24a2 2 0 00-1.8 1.1l-.8 1.63A6 6 0 002 12.42V16h2"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "6.5",
    cy: "16.5",
    r: "2.5"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "16.5",
    cy: "16.5",
    r: "2.5"
  })),
  sun: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "12",
    r: "4"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
  })),
  moon: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"
  })),
  auto: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "12",
    r: "9"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M12 3v18"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M12 12a9 9 0 0 0 0-9"
  })),
  home: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"
  }), /*#__PURE__*/React.createElement("polyline", {
    points: "9 22 9 12 15 12 15 22"
  })),
  map: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("polygon", {
    points: "3 6 9 4 15 6 21 4 21 18 15 20 9 18 3 20 3 6"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "9",
    y1: "4",
    x2: "9",
    y2: "18"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "15",
    y1: "6",
    x2: "15",
    y2: "20"
  })),
  crosshair: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "12",
    r: "7"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "12",
    y1: "1.5",
    x2: "12",
    y2: "5"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "12",
    y1: "19",
    x2: "12",
    y2: "22.5"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "1.5",
    y1: "12",
    x2: "5",
    y2: "12"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "19",
    y1: "12",
    x2: "22.5",
    y2: "12"
  })),
  expand: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("polyline", {
    points: "15 3 21 3 21 9"
  }), /*#__PURE__*/React.createElement("polyline", {
    points: "9 21 3 21 3 15"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "21",
    y1: "3",
    x2: "14",
    y2: "10"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "3",
    y1: "21",
    x2: "10",
    y2: "14"
  })),
  layers: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("polygon", {
    points: "12 2 2 7 12 12 22 7 12 2"
  }), /*#__PURE__*/React.createElement("polyline", {
    points: "2 17 12 22 22 17"
  }), /*#__PURE__*/React.createElement("polyline", {
    points: "2 12 12 17 22 12"
  })),
  flame: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"
  })),
  hourglass: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M6 2h12v3a6 6 0 0 1-3.5 5.45L13 11l1.5.55A6 6 0 0 1 18 17v3H6v-3a6 6 0 0 1 3.5-5.45L11 11l-1.5-.55A6 6 0 0 1 6 5V2z"
  })),
  refresh: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("polyline", {
    points: "3 4 3 10 9 10"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M3.51 15a9 9 0 1 0 2.13-9.36L3 10"
  })),
  grid: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("rect", {
    x: "3",
    y: "3",
    width: "7",
    height: "7",
    rx: "1.5"
  }), /*#__PURE__*/React.createElement("rect", {
    x: "14",
    y: "3",
    width: "7",
    height: "7",
    rx: "1.5"
  }), /*#__PURE__*/React.createElement("rect", {
    x: "3",
    y: "14",
    width: "7",
    height: "7",
    rx: "1.5"
  }), /*#__PURE__*/React.createElement("rect", {
    x: "14",
    y: "14",
    width: "7",
    height: "7",
    rx: "1.5"
  })),
  clockArrow: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M3 12a9 9 0 1 0 3-6.7"
  }), /*#__PURE__*/React.createElement("polyline", {
    points: "3 4 3 10 9 10"
  }), /*#__PURE__*/React.createElement("polyline", {
    points: "12 7 12 12 15 14"
  })),
  bars: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("line", {
    x1: "18",
    y1: "20",
    x2: "18",
    y2: "10"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "12",
    y1: "20",
    x2: "12",
    y2: "4"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "6",
    y1: "20",
    x2: "6",
    y2: "14"
  })),
  trendUp: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 12 12",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "2",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("line", {
    x1: "6",
    y1: "10",
    x2: "6",
    y2: "2"
  }), /*#__PURE__*/React.createElement("polyline", {
    points: "3 5 6 2 9 5"
  })),
  trendDown: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 12 12",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "2",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("line", {
    x1: "6",
    y1: "2",
    x2: "6",
    y2: "10"
  }), /*#__PURE__*/React.createElement("polyline", {
    points: "3 7 6 10 9 7"
  })),
  trendFlat: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 12 12",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "2",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("line", {
    x1: "2",
    y1: "6",
    x2: "10",
    y2: "6"
  }), /*#__PURE__*/React.createElement("polyline", {
    points: "7 3 10 6 7 9"
  })),
  users: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "9",
    cy: "7",
    r: "4"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M23 21v-2a4 4 0 0 0-3-3.87"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M16 3.13a4 4 0 0 1 0 7.75"
  })),
  // Œil ouvert / barré (section Stats affichée / masquée).
  eye: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "12",
    r: "3"
  })),
  eyeOff: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M10.6 5.1A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-2.9 3.8"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 5.4-1.6"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M9.9 9.9a3 3 0 0 0 4.2 4.2"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "3",
    y1: "3",
    x2: "21",
    y2: "21"
  })),
  grip: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "currentColor",
    stroke: "none"
  }, /*#__PURE__*/React.createElement("circle", {
    cx: "9",
    cy: "6",
    r: "1.6"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "15",
    cy: "6",
    r: "1.6"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "9",
    cy: "12",
    r: "1.6"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "15",
    cy: "12",
    r: "1.6"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "9",
    cy: "18",
    r: "1.6"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "15",
    cy: "18",
    r: "1.6"
  })),
  // Bannir (cercle barré : accès interdit au groupe).
  ban: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "12",
    r: "9"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "5.6",
    y1: "5.6",
    x2: "18.4",
    y2: "18.4"
  })),
  userMinus: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "8.5",
    cy: "7",
    r: "4"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "17",
    y1: "11",
    x2: "23",
    y2: "11"
  })),
  // Comparaison (deux colonnes face à face de part et d'autre d'un axe).
  compare: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("line", {
    x1: "12",
    y1: "3",
    x2: "12",
    y2: "21"
  }), /*#__PURE__*/React.createElement("rect", {
    x: "4",
    y: "11",
    width: "5",
    height: "9",
    rx: "1"
  }), /*#__PURE__*/React.createElement("rect", {
    x: "15",
    y: "6",
    width: "5",
    height: "14",
    rx: "1"
  })),
  // Échange gauche ↔ droite (inverser les deux personnes comparées).
  swap: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("polyline", {
    points: "17 3 21 7 17 11"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "21",
    y1: "7",
    x2: "7",
    y2: "7"
  }), /*#__PURE__*/React.createElement("polyline", {
    points: "7 13 3 17 7 21"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "3",
    y1: "17",
    x2: "17",
    y2: "17"
  })),
  // Lecture / pause (Wrapped : défilement automatique des cartes).
  play: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("polygon", {
    points: "7 4 19 12 7 20 7 4"
  })),
  pause: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round"
  }, /*#__PURE__*/React.createElement("line", {
    x1: "8",
    y1: "5",
    x2: "8",
    y2: "19"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "16",
    y1: "5",
    x2: "16",
    y2: "19"
  })),
  // Partage système (flèche qui sort d'une boîte ouverte).
  share: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"
  }), /*#__PURE__*/React.createElement("polyline", {
    points: "16 6 12 2 8 6"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "12",
    y1: "2",
    x2: "12",
    y2: "15"
  })),
  // Étincelle (entrée du Wrapped, bilan de la période).
  sparkle: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"
  })),
  // Trophée (Classement du groupe).
  trophy: /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M8 4h8v5a4 4 0 0 1-8 0V4z"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M16 5h3v2a3 3 0 0 1-3 3"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M8 5H5v2a3 3 0 0 0 3 3"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "12",
    y1: "13",
    x2: "12",
    y2: "17"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M8.5 20.5h7"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M9.5 17h5l1 3.5h-7z"
  }))
};
function SvgIcon({
  icon,
  size = 18,
  color,
  ariaHidden = true
}) {
  return /*#__PURE__*/React.createElement("span", {
    "aria-hidden": ariaHidden ? 'true' : undefined,
    style: {
      display: 'inline-flex',
      width: size,
      height: size,
      color: color || 'currentColor'
    }
  }, React.cloneElement(icon, {
    width: size,
    height: size
  }));
}
// ── Category palette — change here to reskin the whole app ────────
const CAT_DEFAULT = {
  'Bière': {
    hue: 80,
    c: 0.16,
    light_l: 55,
    dark_l: 72,
    bg_l: 32
  },
  'Vin': {
    hue: 15,
    c: 0.18,
    light_l: 52,
    dark_l: 70,
    bg_l: 30
  },
  'Spiritueux': {
    hue: 300,
    c: 0.14,
    light_l: 55,
    dark_l: 72,
    bg_l: 32
  },
  'Cocktail': {
    hue: 180,
    c: 0.13,
    light_l: 48,
    dark_l: 72,
    bg_l: 32
  },
  'Autre': {
    hue: 240,
    c: 0.10,
    light_l: 52,
    dark_l: 70,
    bg_l: 30
  }
};

// CAT is mutable and may be augmented at runtime when users create custom
// categories. We assign deterministic hues to unknown names by hashing.
const CAT = {
  ...CAT_DEFAULT
};

// Deterministic hue per name so a custom category always gets the
// same tint across reloads (no random palette flicker).
function _hashHue(name) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = h * 31 + name.charCodeAt(i) >>> 0;
  return h % 360;
}

// Alias anglais (et variantes) des catégories connues → clé française de
// CAT_DEFAULT / GLYPHS (cahier v4 § 7) : une catégorie « Beer » créée en
// anglais garde l'icône et la teinte de « Bière ». Les noms ne sont jamais
// traduits ni fusionnés : surcharges et stats restent par nom réel.
// i18n-ignore-start : clés de données (noms de catégories), pas du texte
const CAT_ALIASES = {
  beer: 'Bière',
  beers: 'Bière',
  biere: 'Bière',
  wine: 'Vin',
  wines: 'Vin',
  spirits: 'Spiritueux',
  spirit: 'Spiritueux',
  liquor: 'Spiritueux',
  cocktails: 'Cocktail',
  other: 'Autre',
  others: 'Autre',
  whiskey: 'Whisky',
  shots: 'Shot',
  cider: 'Cidre',
  sake: 'Saké',
  coffee: 'Café',
  pint: 'Pinte',
  aperitif: 'Apéritif'
};
// i18n-ignore-end
function catDefaultKey(name) {
  const key = canonicalCat(name);
  return CAT_ALIASES[key.toLowerCase()] || key;
}

// Nom d'une catégorie connue dans la langue active (« Bière » → « Beer »),
// pour PROPOSER un nom (scanner) — jamais pour renommer l'existant.
function localCatName(name) {
  const k = `catName.${catDefaultKey(name)}`;
  return Object.prototype.hasOwnProperty.call(STRINGS.fr, k) ? t(k) : name;
}
function _ensureCat(name) {
  // Clé TOUJOURS canonique (trim + NFC) : les surcharges de teinte sont posées
  // sous canonicalCat(name) par applyCatHueOverrides — un nom brut divergent
  // (« Bière » en NFD, espace parasite venu d'un import) doit résoudre la
  // MÊME palette, sinon la couleur perso « ne marche pas » pour cette
  // catégorie-là (bug historique : couleur/teinte ignorée pour certaines
  // catégories seulement).
  const key = canonicalCat(name);
  const alias = catDefaultKey(key);
  if (!CAT[key] && alias !== key && CAT_DEFAULT[alias]) CAT[key] = {
    ...CAT_DEFAULT[alias]
  };
  if (!CAT[key]) {
    CAT[key] = {
      hue: _hashHue(key),
      c: 0.12,
      light_l: 52,
      dark_l: 70,
      bg_l: 30
    };
  }
  return CAT[key];
}
function catColor(name, l) {
  const c = _ensureCat(name);
  const L = l !== undefined ? l : T.isDark ? c.dark_l : c.light_l;
  return `oklch(${L}% ${c.c} ${c.hue})`;
}

// Apply an alpha to any color string. oklch() supports `/ alpha` natively;
// other formats fall back to the input unchanged. Replaces the legacy
// `${color}NN` hex-alpha trick which is invalid CSS for non-hex colors.
function withAlpha(color, a) {
  if (typeof color !== 'string') return color;
  const m = color.match(/^(\s*)oklch\((.*?)\)(\s*)$/i);
  if (m) return `${m[1]}oklch(${m[2].trim()} / ${a})${m[3]}`;
  return color;
}
function catBg(name) {
  const c = _ensureCat(name);
  return T.isDark ? `oklch(${c.bg_l}% ${c.c * 0.5} ${c.hue})` : `oklch(94% ${c.c * 0.25} ${c.hue})`;
}

// Teinte (hue 0-359) qu'aurait une catégorie SANS surcharge utilisateur :
// défaut nommé si connu, sinon hash déterministe. Sert d'aperçu « Auto » et
// de valeur de repli quand l'utilisateur efface sa couleur perso.
function defaultCatHue(name) {
  // Même canonicalisation que _ensureCat : « Bière  » et « Bière » (NFC/NFD)
  // partagent le même défaut ET le même hash de repli.
  const key = canonicalCat(name);
  const def = CAT_DEFAULT[key] || CAT_DEFAULT[catDefaultKey(key)];
  return def ? def.hue : _hashHue(key);
}

// Applique des surcharges de teinte par catégorie (couleur perso choisie dans
// EditCategorySheet). `byName` = { nomCanonique: hue 0-359 }. On NE touche QUE la teinte
// (`hue`) — chroma/clarté restent ceux du défaut/hash pour préserver
// l'harmonie de la DA. Idempotent et indépendant de l'ordre : on repart
// toujours d'une base propre (purge des entrées runtime non-défaut → repli
// hash/défaut pour toute catégorie dont la surcharge a été retirée), puis on
// pose les teintes. MUTE le registre module `CAT` ; le repaint est piloté par
// le re-render React (bump 'cat-colors'/'categories'), `catColor`/`catBg`
// relisant `CAT` à chaque appel.
function applyCatHueOverrides(byName) {
  // Repart d'une base PROPRE : on vide CAT puis on re-CLONE chaque palette de
  // CAT_DEFAULT. Le clone est crucial — `const CAT = { ...CAT_DEFAULT }` copie
  // les RÉFÉRENCES des objets palette, donc muter `CAT['Bière'].hue` muterait
  // aussi CAT_DEFAULT['Bière'] (défaut corrompu à jamais). Les catégories
  // runtime (teinte hashée) seront recréées paresseusement par _ensureCat.
  for (const k of Object.keys(CAT)) delete CAT[k];
  for (const k of Object.keys(CAT_DEFAULT)) CAT[k] = {
    ...CAT_DEFAULT[k]
  };
  const map = byName || {};
  for (const name of Object.keys(map)) {
    const hue = map[name];
    if (hue == null || !Number.isFinite(hue)) continue;
    const c = _ensureCat(name); // clone (défaut) ou nouvelle entrée (hash)
    c.hue = (Math.round(hue) % 360 + 360) % 360;
  }
}

// ── Toast helper (global so any component can fire one) ───────────
// `show(msg)` prints a transient confirmation. `show(msg, opts)` accepts
// an `undo` callback rendered as an "Annuler" button — used by every
// delete path so the user can revert a destructive action without a
// modal confirmation up front.
//
// Only ONE toast lives at a time: a second `show()` replaces the first
// and its undo callback is dropped on the floor. Mirrors the legacy
// bar-app UX — quick successive deletes commit irreversibly, the user
// keeps the most-recent undo affordance only.
const Toast = {
  show(msg, opts) {
    if (typeof window !== 'undefined' && window.__alcoToastSetter) {
      window.__alcoToastSetter(msg, opts || null);
    }
  }
};
// Échec d'une action sans formulaire où l'afficher : `action().catch(toastError)`.
function toastError(e) {
  Toast.show(e && e.message ? e.message : t('erreur'));
}

// Build YYYY-MM-DD / HH:MM strings from the LOCAL calendar fields, not
// UTC ones. Pairing a UTC date with a local time previously shifted
// late-night drinks (e.g. 01h in CEST) backward by 24h once
// `computeBacOverTime` re-parsed `${date}T${time}` as local — they fell
// outside the 24h lookback and BAC silently stayed at 0.
function localDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function localTime(d = new Date()) {
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

// ── Date formatting helpers (French) ──────────────────────────────
// Listes résolues dans la langue ACTIVE à chaque accès (langList, i18n.jsx) :
// les noms historiques FR_* restent, leur contenu suit la langue.
const FR_DAYS_LONG = langList('daysLong');
const FR_DAYS_SHORT = langList('daysShort');
const FR_MONTHS_SHORT = langList('monthsShort');
const FR_MONTHS_LONG = langList('monthsLong');
const FR_MONTHS_DOTTED = langList('monthsDotted');
function fmtDateMedium(iso) {
  if (!iso) return '—';
  // `new Date('YYYY-MM-DD')` parse en UTC minuit : dans un fuseau négatif la
  // date rendue recule d'un jour. Découper les champs garde le jour calendaire.
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
    return `${Number(m[3])} ${FR_MONTHS_DOTTED[Number(m[2]) - 1]}`;
  }
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return `${d.getDate()} ${FR_MONTHS_DOTTED[d.getMonth()]}`;
}
function fmtDayHeader(d) {
  return `${FR_DAYS_SHORT[d.getDay()]}. ${d.getDate()} ${FR_MONTHS_SHORT[d.getMonth()]}.`;
}

// ── Quantity helpers (cL conversion mirrors the legacy DB layer) ──
function toCl(qty, unit) {
  const u = (unit || '').toLowerCase();
  if (u === 'ecocup') return qty * 25;
  if (u === 'l') return qty * 100;
  if (u === 'ml') return qty / 10;
  return qty;
}

// ── Alcool pur (grammes d'éthanol) ────────────────────────────────
// Source unique de la conversion volume → grammes d'alcool pur, partagée par
// l'add-drink (stat « impact ») et toutes les sections stats/BAC. Évite que la
// formule Widmark de base soit recopiée à six endroits.
//   volume(cL) ×10 = mL ; ×(°/100) = mL d'éthanol ; ×densité = grammes.
const ETHANOL_DENSITY_G_PER_ML = 0.789; // densité de l'éthanol (g/mL)

function ethanolGrams(volCl, abvPct) {
  return volCl * 10 * ((abvPct || 0) / 100) * ETHANOL_DENSITY_G_PER_ML;
}
function drinkAlcoholGrams(drink) {
  return ethanolGrams(toCl(drink.quantity, drink.unit), drink.alcoholContent);
}

// Calories de l'éthanol seul (facteur approximatif) : sucres, glucides et autres
// ingrédients exclus. Sommées SANS arrondi intermédiaire ; on n'arrondit qu'à
// l'affichage.
const ETHANOL_KCAL_PER_G = 7;
function ethanolKcal(drinks) {
  let kcal = 0;
  for (const d of drinks) kcal += drinkAlcoholGrams(d) * ETHANOL_KCAL_PER_G;
  return kcal;
}

// Formatage prix (€) — jusqu'à 2 décimales sans zéros inutiles, séparateur
// virgule (FR) ; null/vide/NaN → « — ». Source unique, réutilisée par les
// feuilles (DrinkDetailSheet) et les stats (section Dépenses).
function fmtPrice(v) {
  const n = Number(v);
  if (v == null || v === '' || !Number.isFinite(n)) return '—';
  return `${fmtDecimal(n, 2)} €`;
}

// ── Search input ──────────────────────────────────────────────────
// `autoFocus` : champ ouvert pour écrire tout de suite (Historique) — contour
// à l'encre, curseur dedans. À monter sous `flushSync` dans le tap : iOS
// n'ouvre le clavier que si le champ prend le focus pendant le geste.
function SearchInput({
  value,
  onChange,
  placeholder,
  autoFocus = false
}) {
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      background: T.surface2,
      borderRadius: 14,
      padding: '12px 14px',
      border: `1px solid ${autoFocus ? T.ink : T.rule}`
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted,
      display: 'flex'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.search,
    size: 16
  })), /*#__PURE__*/React.createElement("input", {
    value: value || '',
    onChange: e => onChange(e.target.value),
    placeholder: placeholder,
    autoFocus: autoFocus,
    enterKeyHint: "search",
    onKeyDown: e => {
      if (e.key === 'Enter') e.currentTarget.blur();
    },
    "aria-label": placeholder || t('rechercher'),
    style: {
      flex: 1,
      background: 'transparent',
      border: 'none',
      outline: 'none',
      color: T.ink,
      fontFamily: fontSans,
      fontSize: 14,
      letterSpacing: -0.1,
      minWidth: 0
    }
  }), value && /*#__PURE__*/React.createElement("span", {
    onClick: () => onChange(''),
    style: {
      color: T.muted,
      display: 'flex',
      cursor: 'pointer'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.close,
    size: 14
  })));
}

// ── Section head ──────────────────────────────────────────────────
function SectionHead({
  children,
  right
}) {
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      color: T.muted,
      fontSize: 11,
      letterSpacing: 1.4,
      textTransform: 'uppercase',
      fontWeight: 500,
      padding: '6px 2px'
    }
  }, /*#__PURE__*/React.createElement("span", null, children), right);
}

// ── Pill ──────────────────────────────────────────────────────────
function Pill({
  active,
  onClick,
  children,
  color
}) {
  return /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onClick,
    "aria-pressed": active ? 'true' : 'false',
    style: {
      padding: '8px 12px',
      borderRadius: 99,
      cursor: 'pointer',
      background: active ? T.ink : 'transparent',
      color: active ? T.bg : T.ink2,
      border: active ? `1px solid ${T.ink}` : `1px solid ${T.rule}`,
      fontSize: 12,
      fontWeight: active ? 500 : 400,
      letterSpacing: -0.1,
      whiteSpace: 'nowrap',
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      flexShrink: 0,
      fontFamily: 'inherit'
    }
  }, color && !active && /*#__PURE__*/React.createElement("span", {
    style: {
      color,
      fontSize: 10
    }
  }, "\u25CF"), children);
}

// ── Stars (rating) ────────────────────────────────────────────────
// `value` reads `n` first (explicit prop wins over the named alias `rating`)
// so a 0 is preserved (?? not ||).  Interactive mode: clicking star i always
// sets the rating to i (including 1). Clearing is done via an explicit
// "Effacer" control next to the stars, never by re-tapping star 1 — the old
// toggle made a 1-star rating impossible to set right after clearing it.
function Stars({
  rating,
  n,
  size = 13,
  interactive,
  onChange
}) {
  const raw = typeof n === 'number' ? n : rating;
  const value = typeof raw === 'number' ? raw : 0;
  const cells = [1, 2, 3, 4, 5];
  const handle = i => e => {
    if (!interactive) return;
    e.preventDefault();
    e.stopPropagation();
    onChange && onChange(i);
  };
  // Pad each cell so the touch target is large enough on small icons
  const pad = Math.max(0, Math.ceil((22 - size) / 2));
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 1
    },
    role: interactive ? 'radiogroup' : undefined,
    "aria-label": interactive ? t('note') : undefined
  }, cells.map(i => /*#__PURE__*/React.createElement("span", {
    key: i,
    role: interactive ? 'radio' : undefined,
    "aria-checked": interactive ? i === value : undefined,
    "aria-label": interactive ? tn('nEtoiles', i) : undefined,
    onPointerDown: interactive ? handle(i) : undefined,
    onClick: interactive ? handle(i) : undefined,
    style: {
      color: i <= value ? T.accent : T.rule,
      display: 'flex',
      cursor: interactive ? 'pointer' : 'default',
      padding: interactive ? `${pad}px ${Math.max(1, pad)}px` : 0,
      margin: interactive ? `-${pad}px 0` : 0,
      touchAction: 'manipulation'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.star,
    size: size
  }))));
}

// ── Category glyphs ───────────────────────────────────────────────
// `glyph` lets a category override its icon by referencing another
// category's name (e.g. an "IPA" category styled like "Bière"). When
// omitted, the lookup falls back to the category name and finally to
// the generic glass icon.
//
// Each entry is a render function returning an SVG with the canonical
// 24x24 viewBox + stroke="currentColor" line style. Keep new icons
// visually consistent (1.5 stroke, no fill) so the picker stays even.
const GLYPHS = {
  'Bière': s => /*#__PURE__*/React.createElement("svg", _extends({}, s, {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M7 6h8v14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V6z"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M15 9h2a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "9",
    y1: "10",
    x2: "9",
    y2: "18"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "12",
    y1: "10",
    x2: "12",
    y2: "18"
  })),
  'Vin': s => /*#__PURE__*/React.createElement("svg", _extends({}, s, {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M8 3h8l-1 7a3 3 0 0 1-6 0L8 3z"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "12",
    y1: "13",
    x2: "12",
    y2: "20"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "8",
    y1: "21",
    x2: "16",
    y2: "21"
  })),
  'Spiritueux': s => /*#__PURE__*/React.createElement("svg", _extends({}, s, {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5"
  }), /*#__PURE__*/React.createElement("rect", {
    x: "8",
    y: "8",
    width: "8",
    height: "13",
    rx: "1"
  }), /*#__PURE__*/React.createElement("rect", {
    x: "9.5",
    y: "3",
    width: "5",
    height: "5",
    rx: "0.5"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "8",
    y1: "13",
    x2: "16",
    y2: "13"
  })),
  'Cocktail': s => /*#__PURE__*/React.createElement("svg", _extends({}, s, {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M4 4h16l-8 9-8-9z"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "12",
    y1: "13",
    x2: "12",
    y2: "20"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "8",
    y1: "21",
    x2: "16",
    y2: "21"
  })),
  'Champagne': s => /*#__PURE__*/React.createElement("svg", _extends({}, s, {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M9.5 3h5l-0.5 9a2 2 0 0 1-4 0L9.5 3z"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "12",
    y1: "14",
    x2: "12",
    y2: "20"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "9",
    y1: "21",
    x2: "15",
    y2: "21"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "11",
    cy: "7",
    r: "0.4",
    fill: "currentColor"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "13",
    cy: "9",
    r: "0.4",
    fill: "currentColor"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "11.5",
    cy: "11",
    r: "0.4",
    fill: "currentColor"
  })),
  'Whisky': s => /*#__PURE__*/React.createElement("svg", _extends({}, s, {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M6 8h12l-1 12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 8z"
  }), /*#__PURE__*/React.createElement("rect", {
    x: "8.5",
    y: "11",
    width: "3.2",
    height: "3.2",
    rx: "0.5"
  }), /*#__PURE__*/React.createElement("rect", {
    x: "13",
    y: "14.5",
    width: "2.8",
    height: "2.8",
    rx: "0.5"
  })),
  'Shot': s => /*#__PURE__*/React.createElement("svg", _extends({}, s, {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M9 8h6l-0.5 11a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2L9 8z"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "9",
    y1: "13",
    x2: "15",
    y2: "13"
  })),
  'Cidre': s => /*#__PURE__*/React.createElement("svg", _extends({}, s, {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M12 7c-3-2-7-1-7 4 0 5 3 11 7 11s7-6 7-11c0-5-4-6-7-4z"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M12 7v-2c0-1 1-2 2-2"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M14 3.5c0.5-0.3 1-0.3 1.5 0"
  })),
  'Saké': s => /*#__PURE__*/React.createElement("svg", _extends({}, s, {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M10 3h4v3c0 1 1 2 2 3 1 1 2 2 2 4v7a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-7c0-2 1-3 2-4 1-1 2-2 2-3V3z"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "7",
    y1: "13",
    x2: "17",
    y2: "13"
  })),
  'Café': s => /*#__PURE__*/React.createElement("svg", _extends({}, s, {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M5 9h12v7a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V9z"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M17 11h2a2 2 0 0 1 2 2v1a2 2 0 0 1-2 2h-2"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M8 4c0 1 0 2 1 3"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M11 4c0 1 0 2 1 3"
  })),
  'Liqueur': s => /*#__PURE__*/React.createElement("svg", _extends({}, s, {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M10 3h4v4l1.2 2v9a2 2 0 0 1-2 2h-2.4a2 2 0 0 1-2-2v-9L10 7V3z"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "9",
    y1: "13",
    x2: "15",
    y2: "13"
  }), /*#__PURE__*/React.createElement("rect", {
    x: "10.5",
    y: "15",
    width: "3",
    height: "2.8",
    rx: "0.3"
  })),
  'Pinte': s => /*#__PURE__*/React.createElement("svg", _extends({}, s, {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M7 4h10l-1 17a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1L7 4z"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "8",
    y1: "9",
    x2: "16",
    y2: "9"
  })),
  'Punch': s => /*#__PURE__*/React.createElement("svg", _extends({}, s, {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M3 11h18l-1 8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2L3 11z"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "2",
    y1: "11",
    x2: "22",
    y2: "11"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M14 4l-1 7"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "15",
    cy: "3.5",
    r: "1.5"
  })),
  'Apéritif': s => /*#__PURE__*/React.createElement("svg", _extends({}, s, {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M7 4c0 6 3 9 5 9s5-3 5-9z"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "12",
    y1: "13",
    x2: "12",
    y2: "20"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "9",
    y1: "21",
    x2: "15",
    y2: "21"
  })),
  'Autre': s => /*#__PURE__*/React.createElement("svg", _extends({}, s, {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "12",
    r: "8"
  }), /*#__PURE__*/React.createElement("line", {
    x1: "12",
    y1: "8",
    x2: "12",
    y2: "12"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "16",
    r: "0.5",
    fill: "currentColor"
  }))
};
const GLYPH_OPTIONS = Object.keys(GLYPHS);

// Provided at the App root by <CategoryIconsProvider> (proto/data.jsx)
// with the current icon-overrides map. Every <CategoryGlyph> reads
// from this context so a single dataBus subscription (provider-level)
// re-renders every glyph on the screen instead of N per-instance
// subscriptions.
const CategoryIconsContext = React.createContext({});

// Surcharges de teinte par catégorie : { nomCanonique: hue 0-359 }. Fournie
// par CategoryIconsProvider (même provider que les icônes) ; lue par
// EditCategorySheet pour cocher la pastille « Couleur ». Le repaint des
// cards passe par `CAT` (muté par applyCatHueOverrides), pas par ce context.
const CategoryColorsContext = React.createContext({});

// Canonical category key: trim + NFC-normalize so icon overrides survive
// stray whitespace and accent-normalization differences (a drink saved as
// "Bière " resolves to the same key as the "Bière" category row).
function canonicalCat(name) {
  return String(name == null ? '' : name).trim().normalize('NFC');
}

// Abonnement à la palette de catégories. La palette vit dans le registre
// module `CAT` (muté par applyCatHueOverrides) — une mutation y est INVISIBLE
// pour React : un composant `React.memo` dont les props n'ont pas bougé ne se
// re-rend pas, et sa carte garde l'ancienne couleur jusqu'à un bump étranger
// (bug historique : « je change la couleur, rien ne se passe »). Ce hook lit
// CategoryColorsContext (nouvelle référence à chaque changement de couleur),
// ce qui traverse React.memo et force le repaint.
// RÈGLE : tout composant qui appelle catColor()/catBg() appelle AUSSI
// useCatPalette() — vérifié par static-checks pour les composants React.memo.
function useCatPalette() {
  return React.useContext(CategoryColorsContext);
}
function CategoryGlyph({
  name,
  glyph,
  size = 22
}) {
  const customIcons = React.useContext(CategoryIconsContext);
  // Fall back to the canonical name (not the raw one) so a default glyph
  // still resolves for a drink stored as e.g. "Bière " with no override.
  const key = glyph || customIcons[canonicalCat(name)] || canonicalCat(name);
  const s = {
    width: size,
    height: size
  };
  const draw = GLYPHS[key] || GLYPHS[catDefaultKey(key)] || GLYPHS['Autre'];
  return draw(s);
}

// ── Clickable card props (for divs that contain inner buttons) ────
// Rendering a real <button> around a card with sub-buttons is invalid
// HTML, so cards stay as <div> but get role/tabIndex/keyboard handling.
function clickable(onClick, label) {
  return {
    onClick,
    role: 'button',
    tabIndex: 0,
    'aria-label': label,
    onKeyDown: e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onClick && onClick(e);
      }
    }
  };
}

// Reusable "ghost" button reset for clickable surfaces that want a
// transparent background and inherit fonts.
const ghostButton = {
  background: 'transparent',
  border: 'none',
  padding: 0,
  fontFamily: 'inherit',
  color: 'inherit',
  cursor: 'pointer',
  textAlign: 'inherit'
};

// ── Quick-add ("+") button ────────────────────────────────────────
// Re-adds a family in one tap from the Catégories / Historique lists.
// It fires on `pointerup`, NOT `click`: when the soft keyboard is open
// (the user just typed in a search field), the first tap blurs the
// input, the keyboard collapses and the list reflows — the trailing
// synthetic `click` then misses this small target and the add never
// happens. A touch pointer is *implicitly captured* by its pointerdown
// target, so `pointerup` always lands here regardless of any layout
// shift. `click` stays wired purely as the keyboard-activation path
// (Enter/Space on a focused button emits a click but no pointer events);
// the ghost click that browsers synthesize right after a pointer gesture
// is swallowed by the recency check so the add never double-fires.
// A few px of finger travel is treated as a scroll, not a tap.
// `text` (contenance) : pastille « 25 cL + » de 40 px, une par variante
// dans les lignes de l'onglet Catégories. `touch` : la zone de tap fait 44 px
// autour du carré (bord transparent), sans grossir la ligne.
function QuickAddButton({
  onAdd,
  label,
  size = 32,
  text,
  touch = false
}) {
  const start = React.useRef(null);
  const lastPointerTs = React.useRef(0);
  // Feedback tactile composé avec les handlers pointer existants (on
  // appelle press/release, on n'écrase rien — la logique d'ajout reste).
  const press = usePressScale();
  return /*#__PURE__*/React.createElement("button", {
    type: "button",
    onPointerDown: e => {
      e.stopPropagation();
      start.current = {
        x: e.clientX,
        y: e.clientY,
        moved: false
      };
      press.press(e.currentTarget);
    },
    onPointerMove: e => {
      const s = start.current;
      if (s && (Math.abs(e.clientX - s.x) > 10 || Math.abs(e.clientY - s.y) > 10)) {
        s.moved = true;
        press.release(e.currentTarget);
      }
    },
    onPointerUp: e => {
      e.stopPropagation();
      const s = start.current;
      start.current = null;
      lastPointerTs.current = e.timeStamp;
      press.release(e.currentTarget);
      if (s && !s.moved) onAdd && onAdd();
    },
    onPointerCancel: e => {
      start.current = null;
      press.release(e.currentTarget);
    },
    onPointerLeave: e => press.release(e.currentTarget),
    "data-press": "",
    onKeyDown: e => {
      // Keep Enter/Space from bubbling to a parent `clickable` row
      // (Historique), whose onKeyDown would otherwise open the detail
      // sheet — and preventDefault the button's own activation. The
      // button still fires its native click → onClick → onAdd.
      if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
    },
    onClick: e => {
      e.stopPropagation();
      // Swallow the ghost click that follows a real pointer gesture
      // (already handled in pointerup); only a keyboard-driven click,
      // which has no recent pointer, falls through to fire the add.
      if (e.timeStamp - lastPointerTs.current < 700) return;
      onAdd && onAdd();
    },
    style: {
      width: size,
      height: size,
      borderRadius: 10,
      background: T.accentSoft,
      border: `1px solid ${T.accentSoftBorder}`,
      display: 'grid',
      placeItems: 'center',
      color: T.accent,
      cursor: 'pointer',
      flexShrink: 0,
      padding: 0,
      fontFamily: 'inherit',
      touchAction: 'manipulation',
      ...(text ? {
        flex: '1 0 auto',
        width: 'auto',
        height: 40,
        padding: '0 10px',
        borderRadius: 12,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        background: T.surface2,
        border: `1px solid ${T.rule}`
      } : null),
      ...(touch ? {
        width: 44,
        height: 44,
        borderRadius: 10 + (44 - size) / 2,
        backgroundClip: 'padding-box',
        border: `${(44 - size) / 2}px solid transparent`,
        boxShadow: `inset 0 0 0 1px ${T.accentSoftBorder}`
      } : null)
    },
    title: t('ajouterANouveau3'),
    "aria-label": label
  }, text && /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: fontNum,
      fontSize: 12,
      letterSpacing: -0.2,
      color: T.ink,
      whiteSpace: 'nowrap'
    }
  }, text), /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.plus,
    size: text ? 13 : 14
  }));
}

// ── Back button / overlay back-stack ─────────────────────────────
// Au chargement : si l'entrée d'historique COURANTE est un piège `__alcoBack`
// hérité d'une session précédente (app tuée/rechargée avec une feuille ou une
// vue ouverte), on le consomme immédiatement. Sans cette purge, le premier
// geste « retour » du système navigue vers l'entrée morte de la même URL —
// la page se recharge — puis l'historique est vide et le geste ne fait plus
// rien (symptôme : « ça me remet sur la page et je ne peux plus glisser »).
(function dropStaleBackTrap() {
  if (typeof window === 'undefined' || typeof history === 'undefined') return;
  try {
    if (history.state && history.state.__alcoBack) history.back();
  } catch {}
})();

// Makes the Android system Back button (and browser back) close the
// top-most open overlay instead of leaving the app. Each open layer
// pushes one synthetic history entry; a Back press pops it and closes
// that layer. When nothing is registered, Back falls through to the
// default (exit the PWA / TWA), which is the expected root behaviour.
//
// The `closedByPop` flag — set *synchronously* in the popstate handler,
// read later in the React effect cleanup — is what keeps the history
// depth correct whether a layer is dismissed by Back or by a button /
// backdrop / Escape, including nested layers.
const BackStack = (() => {
  const stack = [];
  let installed = false;
  // Count (not bool) of programmatic history.back() calls awaiting their
  // popstate, so N layers closing in the same tick each get their own
  // entry consumed instead of one resetting the flag for all the others.
  let suppress = 0;
  // Entrées libérées dans ce tick, pas encore « back »-ées : une couche qui
  // se ferme pendant qu'une autre s'ouvre (menu « + » → feuille) passe son
  // entrée à la nouvelle au lieu d'un back() asynchrone qui, résolu APRÈS le
  // pushState, dépilerait l'entrée de la nouvelle couche.
  let released = 0;
  const install = () => {
    if (installed || typeof window === 'undefined') return;
    installed = true;
    window.addEventListener('popstate', () => {
      if (suppress > 0) {
        suppress--;
        return;
      }
      const top = stack[stack.length - 1];
      if (!top) return; // nothing open → let the browser do the default
      top.closedByPop = true;
      try {
        top.close();
      } catch {}
    });
  };
  return {
    push(close) {
      install();
      const entry = {
        close,
        pushed: false
      };
      stack.push(entry);
      if (released > 0) {
        released--;
        entry.pushed = true;
        return entry;
      }
      // `pushed` records whether we actually added a history entry, so a
      // swallowed pushState (e.g. sandboxed iframe) doesn't make remove()
      // fire an unmatched history.back() and desync the counter.
      try {
        history.pushState({
          __alcoBack: true
        }, '');
        entry.pushed = true;
      } catch {}
      return entry;
    },
    remove(entry) {
      const i = stack.lastIndexOf(entry);
      if (i < 0) return;
      stack.splice(i, 1);
      if (entry.closedByPop) return; // Back already consumed the trap entry
      if (!entry.pushed) return; // never added an entry → nothing to undo
      released++;
      Promise.resolve().then(() => {
        if (released <= 0) return; // reprise par un push du même tick
        released--;
        suppress++;
        try {
          history.back();
        } catch {
          suppress--;
        }
      });
    }
  };
})();

// Register `onClose` as the back-button handler while `active` is true.
// `onClose` is read through a ref so a changing handler identity doesn't
// re-push history entries.
function useBackButton(active, onClose) {
  const ref = React.useRef(onClose);
  ref.current = onClose;
  React.useEffect(() => {
    if (!active) return;
    const entry = BackStack.push(() => {
      if (ref.current) ref.current();
    });
    return () => BackStack.remove(entry);
  }, [active]);
}

// ── Sheet overlay (bottom sheet / left or right drawer) ──────────
// L'animation d'ENTRÉE (slideUp / slideRight / slideLeft selon `side`) vit
// ici, sur le wrapper du dialog — les sheets n'ont plus d'`animation:` à
// poser sur leur racine. La SORTIE est pilotée par la prop `closing`
// (fournie par useSheetClose) : scrim en fadeOut + sheet en sheetOut*,
// `forwards` pour tenir l'état final jusqu'au démontage. Reduced-motion :
// aucune animation, ni entrée ni sortie.
// Pile des overlays montés : Échap ne ferme que celui du DESSUS (une fiche
// d'édition empilée sur la fiche détail ne doit pas emporter les deux).
const _overlayStack = [];

// ── Clavier virtuel ───────────────────────────────────────────────
// Sur mobile le clavier ne rétrécit PAS le viewport de mise en page (iOS
// Safari/PWA, Chrome Android ≥ 108 en `resizes-visual`) : seul le
// `visualViewport` rapetisse. Une sheet `position: fixed` ancrée en bas
// restait donc SOUS le clavier, avec le champ en cours de saisie (bug : le
// nom d'une session se tapait à l'aveugle). Tant que le clavier couvre une
// part notable de l'écran, l'overlay est épinglé sur le viewport VISIBLE
// (top = offsetTop, hauteur = visualViewport.height) : la sheet remonte
// au-dessus du clavier et se réduit si besoin (son contenu défile).
// Pur (testable) : `win` = { innerHeight, visualViewport }.
const KEYBOARD_MIN_PX = 120; // en dessous : barre d'URL qui bouge, pas un clavier
function keyboardViewportBox(win) {
  const vv = win && win.visualViewport;
  if (!vv || !(win.innerHeight > 0) || !(vv.height > 0)) return null;
  // Le pincement réduit aussi visualViewport. Ne pas déplacer la feuille
  // quand la personne agrandit ou parcourt la page.
  if (vv.scale > 1 || win.innerHeight - vv.height < KEYBOARD_MIN_PX) return null;
  return {
    top: Math.max(0, Math.round(vv.offsetTop || 0)),
    height: Math.round(vv.height)
  };
}
function _sameBox(a, b) {
  return a === b || !!a && !!b && a.top === b.top && a.height === b.height;
}
// Marges (px) à réserver en haut/bas d'un overlay PLEIN ÉCRAN pour que son
// contenu tienne dans le viewport visible. Le scrim, lui, ne bouge jamais
// (inset: 0) : seul le contenu est repoussé — plus de voile qui saute quand
// le clavier s'ouvre, change de hauteur (barre de suggestions) ou se ferme.
// Pur (testable).
function keyboardInsets(box, innerHeight) {
  if (!box) return {
    top: 0,
    bottom: 0
  };
  return {
    top: box.top,
    bottom: Math.max(0, Math.round(innerHeight) - box.top - box.height)
  };
}

// Un geste tactile parti de `target` peut-il faire défiler quelque chose À
// L'INTÉRIEUR de `root` ? Sinon le glisser est avalé (cf. SheetOverlay) :
// clavier ouvert, iOS laisse le doigt promener TOUTE la page (viewport
// visuel plus petit que la page) — l'overlay partait avec le doigt puis se
// recalait. Les champs de saisie gardent leurs gestes natifs (curseur), comme les zones marquées `data-allow-touch` (carte).
function touchCanScrollWithin(target, root) {
  let el = target;
  while (el && el !== root && el.nodeType === 1) {
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.hasAttribute && el.hasAttribute('data-allow-touch')) return true;
    if (el.classList && el.classList.contains('leaflet-container')) return true;
    const cs = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
    if (cs) {
      const oy = cs.overflowY,
        ox = cs.overflowX;
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1) return true;
      if ((ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth + 1) return true;
    }
    el = el.parentNode;
  }
  return false;
}
function useKeyboardViewport() {
  const [box, setBox] = React.useState(() => typeof window !== 'undefined' ? keyboardViewportBox(window) : null);
  React.useEffect(() => {
    const vv = typeof window !== 'undefined' && window.visualViewport;
    if (!vv || !vv.addEventListener) return;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const next = keyboardViewportBox(window);
        setBox(prev => _sameBox(prev, next) ? prev : next);
      });
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    update();
    return () => {
      cancelAnimationFrame(raf);
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return box;
}

// ── Glisser pour fermer ───────────────────────────────────────────
// Une sheet se referme en la tirant vers le bas, le tiroir en le repoussant
// vers son bord — le geste natif d'iOS comme d'Android. Trois helpers purs
// (testés dans unit-shared) portent toute la physique :
//   • projectMomentum : où le geste ATTERRIRAIT s'il continuait sur son élan
//     (décroissance exponentielle, celle du défilement natif) ;
//   • rubberBand : résistance progressive quand on tire à contresens ;
//   • shouldDismissSheet : la décision se prend sur le point d'atterrissage
//     PROJETÉ, pas sur la position au lâcher — un petit coup sec ferme, un
//     long glisser hésitant qu'on ramène ne ferme pas.
const SHEET_DRAG = Object.freeze({
  slop: 8,
  // px de course avant de trancher glisser / défilement
  axisBias: 1.2,
  // dominance exigée de l'axe du geste sur l'autre
  dismissRatio: 0.5,
  // part de la sheet à franchir (en projeté) pour fermer
  backVelocity: -120,
  // px/s : au-delà, le doigt REVENAIT — jamais de fermeture
  deceleration: 0.998,
  scrimFade: 0.7 // part du voile qui s'efface sur une course complète
});
function projectMomentum(velocity, deceleration = SHEET_DRAG.deceleration) {
  if (!Number.isFinite(velocity)) return 0;
  return velocity / 1000 * deceleration / (1 - deceleration);
}
function rubberBand(overshoot, dimension, constant = 0.55) {
  if (!(dimension > 0) || !Number.isFinite(overshoot)) return 0;
  return overshoot * dimension * constant / (dimension + constant * Math.abs(overshoot));
}
// `offset` : course dans le sens de la fermeture (px, ≥ 0) ; `velocity` : px/s
// dans ce même sens ; `size` : dimension de la sheet sur l'axe du geste.
function shouldDismissSheet({
  offset,
  velocity,
  size
}) {
  if (!(size > 0) || !(offset > 0)) return false;
  const v = Number.isFinite(velocity) ? velocity : 0;
  if (v < SHEET_DRAG.backVelocity) return false;
  return offset + projectMomentum(v) > size * SHEET_DRAG.dismissRatio;
}

// Balayage-suppression d'une ligne d'historique (useSwipeToDelete, history.jsx).
const SWIPE = Object.freeze({
  slop: 6,
  // px avant de trancher balayage / défilement
  flickVelocity: 550,
  // px/s vers la gauche : un coup sec suffit…
  flickMin: 24 // …à partir de cette course
});
// Pur (testé) : `offset` ≤ 0 (px), `velocity` en px/s (négatif = vers la gauche).
function swipeShouldCommit({
  offset,
  velocity,
  threshold
}) {
  if (!(offset < 0)) return false;
  if (offset <= -threshold) return !(velocity > SWIPE.flickVelocity); // on ne supprime pas un geste qui REVIENT
  return offset <= -SWIPE.flickMin && velocity <= -SWIPE.flickVelocity;
}

// Le toucher part-il d'un endroit où le geste appartient à AUTRE chose ?
// (champ de saisie, carte, figure à scrubber, zone qui peut encore défiler
// dans le sens du geste, overlay imbriqué.)
function _sheetDragBlocked(target, dialog, vertical) {
  if (!target || !target.closest) return true;
  if (target.closest('input, textarea, select, [contenteditable], [data-sheet-nodrag], [data-allow-touch], .leaflet-container, svg[role="img"]')) return true;
  if (target.closest('[role="dialog"]') !== dialog) return true;
  for (let el = target; el && el !== dialog; el = el.parentElement) {
    let cs;
    try {
      cs = window.getComputedStyle(el);
    } catch (e) {
      return true;
    }
    if (vertical) {
      // Tirer vers le bas : légitime seulement si la liste est déjà EN HAUT
      // (sinon le geste est un défilement), comme une feuille iOS.
      if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1 && el.scrollTop > 0) return true;
    } else if (/(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1) {
      return true;
    }
  }
  return false;
}

// Suivi 1:1 du doigt, écrit directement dans le style (aucun rendu React
// pendant le geste). Événements TOUCH natifs non passifs : seul un
// `preventDefault` sur le touchmove empêche le navigateur de réclamer le
// geste comme un pan (ce que les pointer events ne permettent pas).
function useSheetDrag(dialogRef, scrimRef, {
  side,
  onDismiss,
  disabled
}) {
  const live = React.useRef({});
  live.current = {
    side,
    onDismiss,
    disabled
  };
  React.useEffect(() => {
    const el = dialogRef.current;
    if (!el || !el.addEventListener) return;
    let g = null; // geste en cours
    let settle = 0; // timer de retour en place
    const noMotion = () => !!(_reducedMotion.mq && _reducedMotion.mq.matches);
    const apply = offset => {
      const {
        side: sd
      } = live.current;
      const sign = sd === 'left' ? -1 : 1;
      el.style.transform = sd === 'bottom' ? `translate3d(0, ${offset}px, 0)` : `translate3d(${sign * offset}px, 0, 0)`;
      const sc = scrimRef.current;
      if (sc) sc.style.opacity = String(1 - SHEET_DRAG.scrimFade * Math.min(1, Math.max(0, offset) / g.size));
    };
    const reset = () => {
      clearTimeout(settle);
      el.style.transition = '';
      el.style.transform = '';
      el.style.willChange = '';
      const sc = scrimRef.current;
      if (sc) {
        sc.style.transition = '';
        sc.style.opacity = '';
      }
    };
    const snapBack = () => {
      const sc = scrimRef.current;
      if (noMotion()) {
        reset();
        return;
      }
      const tr = `${MOTION.sheet}ms ${MOTION.easeOut}`;
      el.style.transition = `transform ${tr}`;
      el.style.transform = 'translate3d(0, 0, 0)';
      if (sc) {
        sc.style.transition = `opacity ${tr}`;
        sc.style.opacity = '1';
      }
      clearTimeout(settle);
      settle = setTimeout(reset, MOTION.sheet + 40);
    };
    const onStart = e => {
      const {
        disabled: off,
        side: sd
      } = live.current;
      g = null;
      if (off || window.visualViewport?.scale > 1 || e.touches.length !== 1) return;
      if (_sheetDragBlocked(e.target, el, sd === 'bottom')) return;
      const t = e.touches[0];
      g = {
        x: t.clientX,
        y: t.clientY,
        locked: false,
        origin: 0,
        offset: 0,
        size: 1,
        samples: []
      };
    };
    const onMove = e => {
      if (!g) return;
      if (e.touches.length !== 1) {
        if (g.locked) snapBack();
        g = null;
        return;
      }
      const {
        side: sd
      } = live.current;
      const t = e.touches[0];
      const dx = t.clientX - g.x,
        dy = t.clientY - g.y;
      // Course dans le sens de la FERMETURE, et course sur l'autre axe.
      const main = sd === 'bottom' ? dy : sd === 'left' ? -dx : dx;
      const cross = sd === 'bottom' ? dx : dy;
      if (!g.locked) {
        if (Math.abs(main) < SHEET_DRAG.slop && Math.abs(cross) < SHEET_DRAG.slop) return;
        if (main <= 0 || Math.abs(main) < Math.abs(cross) * SHEET_DRAG.axisBias) {
          g = null;
          return;
        }
        g.locked = true;
        g.origin = main; // la sheet ne saute pas de la course d'hystérésis
        const r = el.getBoundingClientRect();
        g.size = Math.max(1, sd === 'bottom' ? r.height : r.width);
        clearTimeout(settle);
        // L'entrée (keyframes) primerait sur le transform inline : on la
        // coupe. React ne la repose que si la valeur change — c.-à-d. à la
        // sortie (`closing`), qui part alors de la position du doigt.
        el.style.animation = 'none';
        el.style.transition = 'none';
        el.style.willChange = 'transform';
        const sc = scrimRef.current;
        if (sc) {
          sc.style.animation = 'none';
          sc.style.transition = 'none';
        }
      }
      if (e.cancelable) e.preventDefault();
      const raw = main - g.origin;
      g.offset = raw >= 0 ? raw : rubberBand(raw, g.size);
      const now = e.timeStamp || Date.now();
      g.samples.push({
        t: now,
        v: raw
      });
      while (g.samples.length > 2 && now - g.samples[0].t > 100) g.samples.shift();
      apply(g.offset);
    };
    const onEnd = e => {
      const cur = g;
      g = null;
      if (!cur || !cur.locked) return;
      if (e.type === 'touchcancel') {
        snapBack();
        return;
      }
      const a = cur.samples[0],
        b = cur.samples[cur.samples.length - 1];
      const dt = a && b ? b.t - a.t : 0;
      const velocity = dt > 0 ? (b.v - a.v) / dt * 1000 : 0;
      if (!shouldDismissSheet({
        offset: cur.offset,
        velocity,
        size: cur.size
      })) {
        snapBack();
        return;
      }
      // Fermeture : la sheet reste où le doigt l'a laissée ; `closing`
      // (useSheetClose) joue la sortie DEPUIS cette position.
      el.style.willChange = '';
      const {
        onDismiss: dismiss
      } = live.current;
      if (dismiss) dismiss();
      // Fermeture refusée/différée par le parent : on ne laisse jamais une
      // sheet à moitié tirée.
      clearTimeout(settle);
      settle = setTimeout(() => {
        if (el.isConnected && !el.hasAttribute('data-closing')) snapBack();
      }, MOTION.fast + 160);
    };
    el.addEventListener('touchstart', onStart, {
      passive: true
    });
    el.addEventListener('touchmove', onMove, {
      passive: false
    });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      clearTimeout(settle);
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, []);
}

// Ombre portée d'une surface flottante (sheet, tiroir) — constante nommée,
// volontairement identique en clair et en sombre, comme DIALOG_SHADOW.
const SHEET_SHADOW = '0 -12px 40px rgba(0,0,0,0.22)';
const DRAWER_SHADOW = '12px 0 40px rgba(0,0,0,0.22)';
function SheetOverlay({
  children,
  onClose,
  side = 'bottom',
  label,
  closing = false
}) {
  const reduced = useReducedMotion();
  const kb = useKeyboardViewport();
  const rootRef = React.useRef(null);
  const dialogRef = React.useRef(null);
  const scrimRef = React.useRef(null);
  // Clavier ouvert / redimensionné : le champ actif reste visible (la sheet
  // vient de rapetisser, il a pu passer sous le bord de sa zone défilante).
  React.useEffect(() => {
    if (!kb) return;
    const id = setTimeout(() => {
      const a = typeof document !== 'undefined' ? document.activeElement : null;
      const d = dialogRef.current;
      if (a && d && d.contains(a) && typeof a.scrollIntoView === 'function') {
        try {
          a.scrollIntoView({
            block: 'nearest'
          });
        } catch (e) {/* vieux moteurs */}
      }
    }, 60);
    return () => clearTimeout(id);
  }, [kb && kb.top, kb && kb.height]);
  // Verrou de défilement : un glisser qui ne peut rien faire défiler DANS
  // l'overlay est avalé (listener non passif obligatoire pour preventDefault).
  React.useEffect(() => {
    const root = rootRef.current;
    if (!root || !root.addEventListener) return undefined;
    const onMove = e => {
      if (window.visualViewport?.scale > 1 || e.touches?.length > 1) return;
      if (e.cancelable && !touchCanScrollWithin(e.target, root)) e.preventDefault();
    };
    root.addEventListener('touchmove', onMove, {
      passive: false
    });
    return () => root.removeEventListener('touchmove', onMove);
  }, []);
  const tokenRef = React.useRef(null);
  if (tokenRef.current == null) tokenRef.current = {};
  React.useEffect(() => {
    const me = tokenRef.current;
    _overlayStack.push(me);
    return () => {
      const i = _overlayStack.lastIndexOf(me);
      if (i >= 0) _overlayStack.splice(i, 1);
    };
  }, []);
  React.useEffect(() => {
    const onKey = e => {
      if (e.key !== 'Escape') return;
      if (_overlayStack[_overlayStack.length - 1] !== tokenRef.current) return;
      onClose && onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  // A sheet is only mounted while it's open, so register unconditionally:
  // mount = push a back-trap, unmount = remove it. Covers every sheet
  // (Add / Detail / EditEntry / EditFamily / Settings / EditCategory).
  useBackButton(true, onClose);
  // Glisser pour fermer — suspendu clavier ouvert (le doigt vise un champ).
  useSheetDrag(dialogRef, scrimRef, {
    side,
    onDismiss: onClose,
    disabled: closing || !!kb
  });
  // Barre d'état iOS : un tiroir latéral couvre le haut de l'écran de son
  // fond (`T.bg`), une feuille / un dialogue y laisse le voile. Relâchée dès
  // le début de la sortie, en même temps que le voile s'efface.
  useStatusBarTint(side === 'left' || side === 'right' ? T.bg : scrimEdgeColor(), !closing);
  const isSide = side === 'left' || side === 'right';
  const enter = side === 'left' ? 'sheetInLeft' : side === 'right' ? 'sheetInRight' : 'sheetInUp';
  const exit = side === 'left' ? 'sheetOutLeft' : side === 'right' ? 'sheetOutRight' : 'sheetOutDown';
  const inset = keyboardInsets(kb, typeof window !== 'undefined' ? window.innerHeight : 0);
  return /*#__PURE__*/React.createElement("div", {
    ref: rootRef,
    role: "presentation",
    onClick: onClose,
    style: {
      // La racine couvre TOUJOURS tout l'écran (comme le voile, couche
      // séparée ci-dessous) ; le clavier ne fait que repousser le contenu
      // (padding), en glissant plutôt qu'en sautant.
      position: 'fixed',
      inset: 0,
      boxSizing: 'border-box',
      paddingTop: inset.top,
      paddingBottom: inset.bottom,
      transition: reduced ? undefined : `padding-bottom ${MOTION.fast}ms ${MOTION.ease}`,
      zIndex: 100,
      display: 'flex',
      alignItems: side === 'bottom' ? 'flex-end' : 'stretch',
      justifyContent: side === 'right' ? 'flex-end' : side === 'left' ? 'flex-start' : 'stretch',
      // Plus aucune interaction pendant la sortie (évite un double-tap qui
      // relancerait une action sur une sheet déjà en train de partir).
      pointerEvents: closing ? 'none' : undefined
    }
  }, /*#__PURE__*/React.createElement("div", {
    ref: scrimRef,
    "aria-hidden": "true",
    style: {
      position: 'absolute',
      inset: 0,
      background: T.scrim,
      animation: reduced ? undefined : closing ? `scrimOut ${MOTION.fast}ms ${MOTION.ease} forwards` : `fade ${MOTION.sheet}ms ${MOTION.ease}`
    }
  }), /*#__PURE__*/React.createElement("div", {
    ref: dialogRef,
    role: "dialog",
    "aria-modal": "true",
    "aria-label": label,
    "data-closing": closing ? '' : undefined,
    className: "alco-sheet-dialog",
    onClick: e => e.stopPropagation(),
    style: {
      position: 'relative',
      width: isSide ? 'auto' : '100%',
      maxWidth: isSide ? '100%' : 'min(560px, 100%)',
      margin: side === 'bottom' ? '0 auto' : 0,
      height: isSide ? '100%' : 'auto',
      // Jamais plus haut que la zone visible (clavier ouvert compris) : la
      // racine de la sheet rétrécit (min-height 0, cf. .alco-sheet-dialog)
      // et sa zone défilante interne prend le relais.
      maxHeight: '100%',
      display: 'flex',
      flexDirection: 'column',
      boxShadow: side === 'bottom' ? SHEET_SHADOW : side === 'left' ? DRAWER_SHADOW : undefined,
      animation: reduced ? undefined : closing ? `${exit} ${MOTION.fast}ms ${MOTION.easeIn} forwards` : `${enter} ${MOTION.sheet}ms ${MOTION.easeOut}`
    }
  }, children));
}

// Animation d'une vue plein écran « page » (fiche ami, Comparer, Classement,
// page d'une session) : pousse depuis la droite, ressort par la droite.
// Source unique — les vues ne recomposent plus la chaîne à la main.
function pageAnimation(closing, reduced) {
  if (reduced) return undefined;
  return closing ? `pageOut ${MOTION.fast}ms ${MOTION.easeIn} forwards` : `pageIn ${MOTION.page}ms ${MOTION.easeOut}`;
}

// Fermeture animée d'une sheet / vue : retourne `[closing, close]`.
// `close()` déclenche l'animation de sortie (en passant `closing` à
// SheetOverlay, ou à toute racine qui mappe closing → animation `forwards`)
// puis appelle `onClose` après MOTION.fast — les sorties sont volontairement
// plus brèves que les entrées. Idempotent (un double-tap pendant la sortie ne
// referme pas deux fois) ; reduced-motion → fermeture immédiate. `open` ré-arme
// le hook pour les sheets montées en continu (AddDrinkSheet, SettingsDrawer) ;
// les sheets montées conditionnellement laissent le défaut `true`.
function useSheetClose(onClose, open = true) {
  const reduced = useReducedMotion();
  const [closing, setClosing] = React.useState(false);
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;
  const reducedRef = React.useRef(reduced);
  reducedRef.current = reduced;
  const armedRef = React.useRef(false);
  const timerRef = React.useRef(0);
  React.useEffect(() => {
    if (open) {
      armedRef.current = false;
      setClosing(false);
    }
  }, [open]);
  React.useEffect(() => () => clearTimeout(timerRef.current), []);
  const close = React.useCallback(() => {
    if (armedRef.current) return;
    armedRef.current = true;
    if (reducedRef.current) {
      if (onCloseRef.current) onCloseRef.current();
      return;
    }
    setClosing(true);
    timerRef.current = setTimeout(() => {
      if (onCloseRef.current) onCloseRef.current();
    }, MOTION.fast);
  }, []);
  return [closing, close];
}

// ── Styled confirmation dialog (replaces native confirm()) ────────
// Usage: open with `Confirm.ask({ title, message, confirmText, danger })`
// → returns a Promise<boolean>. The host component must mount <ConfirmHost/>
// once near the top of the tree.
const Confirm = (() => {
  let setter = null;
  // Track the active dialog's resolver so a second `ask()` invocation
  // — which replaces the dialog state — still resolves the first
  // promise (with `false`) instead of leaving it dangling forever.
  let pendingResolve = null;
  return {
    _bind(fn) {
      setter = fn;
    },
    available() {
      return !!setter && !pendingResolve;
    },
    ask(opts) {
      return new Promise(resolve => {
        if (!setter) {
          resolve(window.confirm(opts.message || ''));
          return;
        }
        if (pendingResolve) {
          try {
            pendingResolve(false);
          } catch {}
        }
        pendingResolve = resolve;
        const wrapped = ok => {
          if (pendingResolve === resolve) pendingResolve = null;
          resolve(ok);
        };
        setter({
          ...opts,
          _resolve: wrapped
        });
      });
    }
  };
})();

// Ombre du dialogue de confirmation — constante nommée (volontairement
// identique en thème clair/sombre, comme les scrims).
const DIALOG_SHADOW = '0 30px 60px rgba(0,0,0,0.5)';
function ConfirmHost() {
  const reduced = useReducedMotion();
  const [state, setState] = React.useState(null);
  // Sortie animée : `leaving` garde le dernier dialogue monté le temps de
  // dialogOut. La promesse, elle, est résolue IMMÉDIATEMENT (aucune latence
  // pour l'appelant) ; seul le démontage visuel est différé.
  const [leaving, setLeaving] = React.useState(null);
  const leaveTimer = React.useRef(0);
  const shownRef = React.useRef(null);
  shownRef.current = state;
  const bind = React.useCallback(next => {
    const prev = shownRef.current;
    clearTimeout(leaveTimer.current);
    if (!next && prev && !(_reducedMotion.mq && _reducedMotion.mq.matches)) {
      setLeaving(prev);
      leaveTimer.current = setTimeout(() => setLeaving(null), MOTION.fast);
    } else {
      setLeaving(null);
    }
    setState(next);
  }, []);
  React.useEffect(() => () => clearTimeout(leaveTimer.current), []);
  React.useEffect(() => {
    Confirm._bind(bind);
    return () => Confirm._bind(null);
  }, [bind]);
  // Barre d'état iOS teintée du voile tant que le dialogue est affiché.
  useStatusBarTint(scrimEdgeColor(), !!state);
  // All hooks must be called unconditionally on every render —
  // putting `useCallback`/`useEffect` after the `if (!state) return null`
  // early-return below changes the hook count when the dialog opens
  // and triggers React error #310 (rendered fewer hooks than expected),
  // which then bubbles up to AppErrorBoundary.
  const onKey = React.useCallback(e => {
    if (!state) return;
    // The dialog owns the keyboard while open. Stop propagation so a single
    // Escape/Enter doesn't ALSO reach the SheetOverlay sitting underneath
    // (both listen on `document`): cancelling a delete-confirmation used to
    // close the edit sheet behind it too.
    if (e.key === 'Escape') {
      e.stopPropagation();
      state._resolve(false);
      bind(null);
    }
    // Entrée active le bouton qui a le focus, y compris « Annuler ».
    if (e.key === 'Enter') {
      e.stopPropagation();
      if (e.repeat || !e.target.closest?.('[aria-labelledby="alco-confirm-title"] button')) {
        e.preventDefault();
      }
    }
  }, [state, bind]);
  React.useEffect(() => {
    if (!state) return;
    // Capture phase: `document` is first in the capture path, so this runs
    // before any sheet's bubble-phase Escape handler regardless of mount
    // order, letting stopPropagation above actually pre-empt it.
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onKey, state]);
  // Android Back cancels the dialog (same as Escape / backdrop).
  useBackButton(!!state, React.useCallback(() => {
    if (state) {
      state._resolve(false);
      bind(null);
    }
  }, [state, bind]));
  const shown = state || leaving;
  if (!shown) return null;
  const out = !state;
  const close = ok => {
    if (!state) return;
    state._resolve(ok);
    bind(null);
  };
  return /*#__PURE__*/React.createElement("div", {
    role: "dialog",
    "aria-modal": "true",
    "aria-labelledby": "alco-confirm-title",
    onClick: () => close(false),
    style: {
      position: 'fixed',
      inset: 0,
      background: T.scrim,
      display: 'grid',
      placeItems: 'center',
      zIndex: 200,
      animation: reduced ? undefined : out ? `fadeOut ${MOTION.fast}ms ${MOTION.ease} forwards` : `fade ${MOTION.fast}ms ${MOTION.ease}`,
      pointerEvents: out ? 'none' : undefined,
      padding: 16
    }
  }, /*#__PURE__*/React.createElement("div", {
    onClick: e => e.stopPropagation(),
    style: {
      background: T.bg,
      color: T.ink,
      borderRadius: 18,
      border: `1px solid ${T.rule}`,
      padding: '22px 22px 18px',
      maxWidth: 360,
      width: '100%',
      boxShadow: DIALOG_SHADOW,
      animation: reduced ? undefined : out ? `dialogOut ${MOTION.fast}ms ${MOTION.easeIn} forwards` : `scaleIn ${MOTION.base}ms ${MOTION.easeOut}`
    }
  }, /*#__PURE__*/React.createElement("div", {
    id: "alco-confirm-title",
    style: {
      fontFamily: fontSerif,
      fontSize: 22,
      fontStyle: 'italic',
      letterSpacing: -0.3,
      marginBottom: 10
    }
  }, shown.title || t('confirmer')), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink2,
      fontSize: 13.5,
      lineHeight: 1.45,
      letterSpacing: -0.05,
      marginBottom: 22
    }
  }, shown.message), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("button", {
    autoFocus: !!shown.danger,
    onClick: () => close(false),
    style: {
      flex: 1,
      padding: '12px',
      borderRadius: 12,
      background: T.surface2,
      color: T.ink2,
      border: `1px solid ${T.rule}`,
      fontSize: 13,
      fontFamily: fontSans,
      cursor: 'pointer'
    }
  }, shown.cancelText || t('annuler')), /*#__PURE__*/React.createElement("button", {
    onClick: () => close(true),
    autoFocus: !shown.danger,
    style: {
      flex: 1.4,
      padding: '12px',
      borderRadius: 12,
      background: shown.danger ? T.dangerBtn : T.accent,
      color: shown.danger ? T.dangerBtnInk : T.accentInk,
      border: 'none',
      fontSize: 13,
      fontWeight: 600,
      fontFamily: fontSans,
      cursor: 'pointer',
      letterSpacing: 0.1,
      boxShadow: `0 4px 18px ${withAlpha(shown.danger ? T.dangerBtn : T.accent, shown.danger ? 0.5 : 0.4)}`
    }
  }, shown.confirmText || t('confirmer')))));
}

// ── Service-worker version probe ─────────────────────────────────
// Reads whatever version the actually-running SW has cached. The
// SW echoes back its CACHE_NAME (`alconote-vX.Y.Z`) over a
// MessageChannel — we extract the `vX.Y.Z` suffix for display. The
// hook re-asks on `controllerchange` so a freshly-activated SW
// surfaces its new version without a manual reload.
//
// Returns `null` until the answer arrives, or if no SW is registered
// (file:// preview, browser without SW support, etc.). The caller is
// expected to render a fallback ("—") in that case.
function useSWVersion() {
  const [version, setVersion] = React.useState(null);
  // Mirror of `version` for the retry timeout. The effect closes
  // around the initial `null`, so reading `version` directly in the
  // setTimeout always sees null; a ref gives us the live value so
  // the retry skips when we already have an answer.
  const versionRef = React.useRef(null);
  React.useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    let cancelled = false;
    const apply = raw => {
      if (cancelled) return;
      // CACHE_NAME shape: "alconote-vX.Y.Z" — pluck the version
      // suffix, fall back to the raw value if the SW ever ships a
      // different format.
      const m = String(raw || '').match(/v[\d.]+/);
      const next = m ? m[0] : raw || null;
      versionRef.current = next;
      setVersion(next);
    };
    let port;
    const ask = () => {
      if (port) port.close();
      const ctrl = navigator.serviceWorker.controller;
      if (!ctrl) return;
      try {
        const ch = new MessageChannel();
        port = ch.port1;
        port.onmessage = e => {
          ch.port1.close();
          if (ctrl === navigator.serviceWorker.controller) apply(e.data?.version);
        };
        ctrl.postMessage({
          type: 'GET_VERSION'
        }, [ch.port2]);
      } catch {}
    };
    ask();
    const onChange = () => ask();
    navigator.serviceWorker.addEventListener('controllerchange', onChange);
    // Some browsers deliver the controller on a microtask after the
    // page loads; retry once after a short delay if we still don't
    // have an answer.
    const retry = setTimeout(() => {
      if (!versionRef.current) ask();
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(retry);
      if (port) port.close();
      navigator.serviceWorker.removeEventListener('controllerchange', onChange);
    };
  }, []);
  return version;
}

// ── Inject base animations once ────────────────────────────────────
(function injectBaseStyles() {
  if (document.getElementById('alco-base-anim')) return;
  const s = document.createElement('style');
  s.id = 'alco-base-anim';
  // i18n-ignore : CSS (commentaires en français)
  s.textContent = `
    @keyframes fade { from { opacity: 0 } to { opacity: 1 } }
    @keyframes slideUp { from { transform: translateY(16px); opacity: 0 } to { transform: translateY(0); opacity: 1 } }
    @keyframes slideRight { from { transform: translateX(-16px); opacity: 0 } to { transform: translateX(0); opacity: 1 } }
    @keyframes slideLeft { from { transform: translateX(16px); opacity: 0 } to { transform: translateX(0); opacity: 1 } }
    @keyframes scaleIn { from { transform: scale(.96); opacity: 0 } to { transform: scale(1); opacity: 1 } }
    @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:.4} }
    /* Entrée par défaut listes & onglets : montée courte + fondu, sans rebond. */
    @keyframes alcoRise { from { opacity: 0; transform: translateY(8px) } to { opacity: 1; transform: translateY(0) } }
    /* Sorties miroir des entrées de sheet (jouées par SheetOverlay quand
       \`closing\` est vrai, cf. useSheetClose) : même distance, même easing. */
    @keyframes fadeOut { from { opacity: 1 } to { opacity: 0 } }
    /* Sheets & tiroirs : la surface parcourt TOUTE sa dimension (elle sort
       du bord de l'écran, comme une feuille native) au lieu d'un fondu sur
       16px. Les sorties n'ont PAS de \`from\` : elles partent de la position
       COURANTE — celle où le doigt a lâché la sheet après un glisser
       (cf. useSheetDrag) — sans saut. Idem pour le voile (\`scrimOut\`). */
    @keyframes sheetInUp { from { transform: translate3d(0, 100%, 0) } to { transform: translate3d(0, 0, 0) } }
    @keyframes sheetInLeft { from { transform: translate3d(-100%, 0, 0) } to { transform: translate3d(0, 0, 0) } }
    @keyframes sheetInRight { from { transform: translate3d(100%, 0, 0) } to { transform: translate3d(0, 0, 0) } }
    @keyframes sheetOutDown { to { transform: translate3d(0, 100%, 0) } }
    @keyframes sheetOutLeft { to { transform: translate3d(-100%, 0, 0) } }
    @keyframes sheetOutRight { to { transform: translate3d(100%, 0, 0) } }
    @keyframes scrimOut { to { opacity: 0 } }
    /* Dialogue de confirmation : sortie miroir de scaleIn. */
    @keyframes dialogOut { from { transform: scale(1); opacity: 1 } to { transform: scale(.96); opacity: 0 } }
    /* Transition « page » (vue plein écran type fiche ami) : pousse depuis la
       droite à l'ouverture, ressort vers la droite au retour — cohérent avec
       le geste système « revenir en arrière ». */
    @keyframes pageIn { from { transform: translate3d(36px, 0, 0); opacity: 0 } to { transform: translate3d(0, 0, 0); opacity: 1 } }
    @keyframes pageOut { from { transform: translate3d(0, 0, 0); opacity: 1 } to { transform: translate3d(36px, 0, 0); opacity: 0 } }
    /* Toast : montée + fondu (le translateX(-50%) du centrage doit vivre DANS
       les keyframes, sinon l'animation de transform écrase le centrage). */
    @keyframes toastIn { from { transform: translate(-50%, 10px); opacity: 0 } to { transform: translate(-50%, 0); opacity: 1 } }
    @keyframes toastOut { from { transform: translate(-50%, 0); opacity: 1 } to { transform: translate(-50%, 8px); opacity: 0 } }
    /* Balayage du viseur scanner (rapatrié de modals.jsx : plus aucun @keyframes inline). */

    /* Entrée des figures (stats-charts) : fondu + légère montée, CSS pur —
       rejouée au (re)montage d'un chart (ouverture de section). Pas
       d'animation de tracé : elle brouillerait les pointillés sémantiques
       (futur/seuils). Durée/easing = MOTION. */
    @keyframes alcoChartIn { from { opacity: 0; transform: translateY(4px) } to { opacity: 1; transform: translateY(0) } }
    .alco-chart-in { animation: alcoChartIn ${MOTION.base}ms ${MOTION.ease}; }
    @media (prefers-reduced-motion: reduce) {
      .alco-chart-in { animation: none; }
    }

    /* Bascule de thème (applyTheme) : fondu enchaîné de la page entière. */
    ::view-transition-old(root), ::view-transition-new(root) {
      animation-duration: ${MOTION.page}ms;
      animation-timing-function: ${MOTION.ease};
    }

    /* Retour tactile (usePressScale) : piloté par un ATTRIBUT posé au
       pointerdown — aucun re-rendu React par tap. Enfoncement quasi
       instantané (${MOTION.pressIn} ms), relâchement plus souple
       (${MOTION.pressOut} ms) : l'asymétrie d'un vrai bouton. */
    [data-press] { transition: transform ${MOTION.pressOut}ms ${MOTION.easeOut}; }
    [data-press][data-pressed] {
      transform: scale(${MOTION.press});
      transition-duration: ${MOTION.pressIn}ms;
    }
    /* Boutons hors usePressScale : un retour d'état discret et immédiat
       (opacité, compositeur seul) pour que plus aucun tap ne reste muet. */
    button:not([data-press]):not(:disabled):active { opacity: 0.72; }
    button:not([data-press]) { transition: opacity ${MOTION.pressOut}ms ${MOTION.easeOut}; }
    button:not([data-press]):active { transition-duration: ${MOTION.pressIn}ms; }
    @media (prefers-reduced-motion: reduce) {
      [data-press], [data-press][data-pressed] { transform: none; transition: none; }
      button:not([data-press]) { transition: none; }
    }

    /* Focus clavier : anneau net aux couleurs du thème, jamais au tap. */
    button:focus-visible, a:focus-visible, [role="button"]:focus-visible, [role="tab"]:focus-visible {
      outline: 2px solid var(--alco-focus, currentColor); outline-offset: 2px;
    }

    /* Zones défilantes : inertie native iOS, et le défilement d'une liste
       ne se propage jamais à ce qu'il y a derrière (sheet → page). */
    [data-tab-scroll], .alco-sheet-dialog * { -webkit-overflow-scrolling: touch; }

    /* Racine d'une sheet : autorisée à rétrécir sous sa hauteur de contenu
       quand le dialog est plafonné (clavier ouvert) — sa zone interne
       overflow:auto défile alors au lieu de déborder hors écran. */
    .alco-sheet-dialog > * { min-height: 0; }
    /* Fin de défilement d'une zone interne : ne se propage pas à la page. */
    .alco-sheet-dialog, .alco-sheet-dialog * { overscroll-behavior: contain; }

    /* Fiche d'une boisson (FactCell) : sous 360 px, ce qui ne tient pas passe
       à la ligne au lieu de sortir de l'écran. Le filet de droite de la
       cellule qui finit une ligne tombe dans le pixel rogné ; -6px en
       hauteur : la zone tactile des étoiles dépasse de la rangée. */
    @media (max-width: 359.98px) {
      .alco-facts { flex-wrap: wrap; row-gap: 12px; margin-right: -1px; clip-path: inset(-6px 1px -6px 0); }
    }

    /* Carte (StatsTab › MapSection). Les couleurs sont pilotées par des
       variables CSS posées sur le conteneur, ce qui permet de rethémer la
       carte sans reconstruire le DOM Leaflet. Le halo blanc et les ombres
       sont du chrome de marqueur conventionnel, pas des couleurs de palette. */
    .alco-pin {
      width: 14px; height: 14px; border-radius: 50%; box-sizing: border-box;
      background: var(--alco-accent, #c98a3a);
      border: 2px solid rgba(255,255,255,0.85);
      box-shadow: 0 2px 6px rgba(0,0,0,0.25);
    }
    /* Le cercle ET le chiffre sont tracés en SVG dans le divIcon : le
       chiffre, centré via text-anchor:middle + dominant-baseline:central,
       tombe pile au milieu du rond quelles que soient les métriques de la
       police (le précédent <span>+line-height laissait un décalage de ligne
       de base visible). Le halo blanc reste du chrome de marqueur. */
    .alco-cluster {
      border-radius: 50%; box-sizing: border-box;
      box-shadow: 0 2px 8px rgba(0,0,0,0.28);
    }
    .alco-cluster svg { display: block; overflow: visible; }
    .alco-cluster circle {
      fill: var(--alco-accent, #c98a3a);
      stroke: rgba(255,255,255,0.85); stroke-width: 2;
    }
    .alco-cluster text {
      fill: var(--alco-accent-ink, #1a1a1a);
      font-family: "Geist Mono", ui-monospace, monospace; font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    /* Tuiles OpenStreetMap (style clair uniquement) en thème sombre :
       inversion + rotation de teinte (l'eau reste bleue, les routes
       sombres), contraste adouci. Appliqué à la SEULE couche de tuiles. */
    .alco-tiles-dark { filter: invert(1) hue-rotate(180deg) brightness(0.92) contrast(0.88) saturate(0.6); }
    .alco-map-ctrl {
      display: flex; align-items: center; justify-content: center;
      width: 34px; height: 34px; padding: 0; cursor: pointer;
      background: var(--alco-surface, #fff);
      color: var(--alco-ink, #222);
      border: 1px solid var(--alco-rule, #ddd);
      border-radius: 9px; margin-bottom: 8px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.18);
      font-family: inherit;
    }
    .alco-map-ctrl:hover { background: var(--alco-surface2, #f0f0f0); }
    .alco-map-ctrl[aria-pressed="true"] {
      background: var(--alco-accent, #c98a3a);
      color: var(--alco-accent-ink, #1a1a1a);
      border-color: var(--alco-accent, #c98a3a);
    }
  `;
  document.head.appendChild(s);
})();

// ── Zoom verrouillé ────────────────────────────────────────────────
// L'app est une UI native, pas un document : le pinch-zoom et le
// double-tap-zoom de PAGE sont désactivés définitivement. Triple
// ceinture, aucun mécanisme ne couvrant seul tous les moteurs :
//   1. meta viewport `maximum-scale=1, user-scalable=no` (index.html)
//      — Chrome/Android ;
//   2. CSS `touch-action: pan-x pan-y` sur html/body (index.html) — le
//      geste de zoom est refusé au niveau viewport, le pan/scroll reste
//      libre (les touchAction inline des charts restent compatibles) ;
//   3. ici : les events propriétaires `gesture*` (pinch Safari iOS, qui
//      ignore user-scalable), une garde anti double-tap-zoom WebKit et
//      le Ctrl/⌘+molette et les raccourcis Ctrl/⌘ + « + » « - » « 0 » desktop.
// Le zoom INTERNE de la carte Leaflet n'est pas concerné : il vit dans
// `.leaflet-container` (exclu de la garde double-tap) et son pinch est
// géré par Leaflet en touch events sur son propre conteneur.
(function installZoomGuards() {
  if (typeof window === 'undefined' || window.__alcoZoomGuards) return;
  if (typeof window.addEventListener !== 'function') return; // stubs de test Node
  window.__alcoZoomGuards = true;
  const prevent = e => {
    e.preventDefault();
  };
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) {
    window.addEventListener(ev, prevent, {
      passive: false
    });
  }
  // Double-tap zoom des WebKit historiques : on neutralise le 2e tap
  // rapproché SAUF sur les cibles interactives (un double-clic rapide sur
  // « Période précédente » ou « + » doit rester deux clics) et la carte.
  let lastTouchEnd = 0;
  document.addEventListener('touchend', e => {
    const now = Date.now();
    const interactive = e.target && e.target.closest && e.target.closest('button, a, input, select, textarea, [role="button"], [role="tab"], [role="radio"], [contenteditable], .leaflet-container');
    if (now - lastTouchEnd <= 320 && !interactive && e.cancelable) e.preventDefault();
    lastTouchEnd = now;
  }, {
    passive: false,
    capture: true
  });
  // Pinch trackpad / Ctrl+molette : zoom de page desktop.
  window.addEventListener('wheel', e => {
    if (e.ctrlKey) e.preventDefault();
  }, {
    passive: false
  });
  // Raccourcis clavier de zoom (Ctrl/⌘ + « + », « - », « 0 ») : décision du
  // propriétaire, aucun raccourci n'agrandit la page (trouvé par la suite e2e).
  window.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && ['+', '=', '-', '_', '0'].includes(e.key)) e.preventDefault();
  });
})();

// ── Portrait verrouillé ────────────────────────────────────────────
// L'app ne se met JAMAIS en paysage. Trois ceintures, aucune ne
// couvrant seule tous les contextes :
//   1. `"orientation": "portrait-primary"` dans manifest.json — la PWA
//      installée est lancée et maintenue en portrait par l'OS ;
//   2. ici : `screen.orientation.lock('portrait')`, le seul verrou DUR
//      côté web. Il n'est accordé qu'en standalone/fullscreen (et jamais
//      sur iOS) : on le (re)tente au boot, à chaque rotation et au retour
//      au premier plan, car l'app peut entrer en standalone après le boot ;
//   3. le voile `#alco-rotate` (index.html) — repli CSS pur pour les
//      contextes où le verrou est refusé (onglet navigateur, iOS) : en
//      paysage sur un écran tactile court, il recouvre l'UI et demande de
//      remettre l'appareil droit. L'app n'est donc jamais UTILISABLE en
//      paysage, même quand l'OS refuse de la contraindre.
// Le repli ne cible ni les tablettes ni le desktop (cf. la media query) :
// leur cadre « téléphone » centré reste légitime en écran large.
(function installOrientationLock() {
  if (typeof window === 'undefined' || window.__alcoOrientationLock) return;
  if (typeof window.addEventListener !== 'function') return; // stubs de test Node
  window.__alcoOrientationLock = true;
  const lock = () => {
    try {
      const so = window.screen && window.screen.orientation;
      if (!so || typeof so.lock !== 'function') return;
      // `lock()` rejette (NotSupportedError / SecurityError) hors
      // standalone : c'est un cas NORMAL, absorbé silencieusement — le
      // voile CSS prend alors le relais.
      const p = so.lock('portrait');
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (e) {/* verrou non accordé : repli CSS */}
  };
  lock();
  window.addEventListener('orientationchange', lock);
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') lock();
    });
  }
})();

// ── Motion : hooks & primitives réutilisables ──────────────────────
// Une seule couche d'animation, consommée partout. Tout respecte
// prefers-reduced-motion et MOTION. Aucun keyframe par composant.

// prefers-reduced-motion partagé via UN seul listener global : une
// liste peut monter des centaines de lignes, un store unique évite
// autant d'abonnements matchMedia.
const _reducedMotion = {
  mq: typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null,
  subs: new Set()
};
if (_reducedMotion.mq) {
  const notify = () => _reducedMotion.subs.forEach(fn => fn());
  if (_reducedMotion.mq.addEventListener) _reducedMotion.mq.addEventListener('change', notify);else if (_reducedMotion.mq.addListener) _reducedMotion.mq.addListener(notify);
}
function useReducedMotion() {
  const [reduced, setReduced] = React.useState(() => !!(_reducedMotion.mq && _reducedMotion.mq.matches));
  React.useEffect(() => {
    const mq = _reducedMotion.mq;
    if (!mq) return;
    const fn = () => setReduced(mq.matches);
    _reducedMotion.subs.add(fn);
    fn();
    return () => {
      _reducedMotion.subs.delete(fn);
    };
  }, []);
  return reduced;
}

// Tick haptique discret (Android ; iOS n'expose pas l'API — no-op). Réservé
// aux moments qui COMPTENT (seuil d'un balayage franchi…) : trop de retours
// apprennent à tous les ignorer.
function haptic(ms = 8) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(ms);
  } catch (e) {/* refusé hors geste utilisateur : sans importance */}
}

// Entrée de liste en cascade. Fonction pure → à *spreader* dans le
// style racine d'un item mappé (aucune prop de layout : ne casse pas
// les bordures/marges de voisinage). Fill `backwards` : masque l'item
// pendant le délai (pas de flash) puis relâche la transform après l'anim
// (laisse un éventuel scale de tap reprendre la main).
// Au-delà de `max`, AUCUNE animation : ces items naissent hors écran, et une
// animation CSS rejoue à CHAQUE passage display:none → visible (onglets
// persistants) — sur une longue liste, des centaines d'animations relancées
// à chaque bascule d'onglet pour des éléments que personne ne voit.
function staggerStyle(index = 0, opts = {}) {
  const {
    name = 'alcoRise',
    duration = MOTION.base,
    step = MOTION.stagger,
    base = 0,
    max = 12,
    reduced = false
  } = opts;
  if (reduced || index > max) return null;
  const i = Math.max(index, 0);
  return {
    animation: `${name} ${duration}ms ${MOTION.ease}`,
    animationDelay: `${base + i * step}ms`,
    animationFillMode: 'backwards'
  };
}

// Feedback tactile réutilisable : léger scale au pointerdown. Piloté par
// l'attribut `data-pressed` + CSS (cf. injectBaseStyles) : AUCUN state React,
// donc aucun re-rendu de la carte/ligne à chaque tap (avant : deux rendus par
// pression, sur des composants parfois lourds). Un tap sur un contrôle
// IMBRIQUÉ (bouton « modifier » d'une carte, « + » d'une ligne) n'enfonce
// plus son conteneur. `press(el)` / `release(el)` restent exposés pour les
// éléments qui gèrent déjà leurs propres pointer events (QuickAddButton).
// prefers-reduced-motion est géré en CSS.
const _PRESS_NESTED = 'button, a, input, select, textarea, [role="button"], [data-press]';
function _pressOn(el) {
  if (el && el.setAttribute) el.setAttribute('data-pressed', '');
}
function _pressOff(el) {
  if (el && el.removeAttribute) el.removeAttribute('data-pressed');
}
const _PRESS = Object.freeze({
  press: _pressOn,
  release: _pressOff,
  style: null,
  // conservé pour compat (`...press.style`) : tout vit en CSS
  handlers: Object.freeze({
    'data-press': '',
    onPointerDown: e => {
      const el = e.currentTarget,
        t = e.target;
      const inner = t && t.closest ? t.closest(_PRESS_NESTED) : null;
      if (inner && inner !== el && el.contains(inner)) return;
      _pressOn(el);
    },
    onPointerUp: e => _pressOff(e.currentTarget),
    onPointerCancel: e => _pressOff(e.currentTarget),
    onPointerLeave: e => _pressOff(e.currentTarget)
  })
});
function usePressScale() {
  return _PRESS;
}

// Repli/dépli à hauteur animée via l'astuce grid-template-rows 0fr→1fr
// (aucune mesure JS). Le contenu est démonté une fois le repli terminé
// (perf : un jour d'historique replié ne garde pas ses lignes montées).
// `expanded` est décalé de deux frames à l'ouverture pour que la
// transition 0fr→1fr démarre bien avec le contenu déjà peint.
function Collapse({
  open,
  children,
  duration = MOTION.base,
  style
}) {
  const reduced = useReducedMotion();
  const [render, setRender] = React.useState(open);
  const [expanded, setExpanded] = React.useState(open);
  React.useEffect(() => {
    // Reduced-motion : pas d'anim, on synchronise l'état et on sort
    // (aucun rAF/timeout laissé en suspens).
    if (reduced) {
      setRender(open);
      setExpanded(open);
      return;
    }
    if (open) {
      // Monte le contenu, puis bascule en 1fr à la frame SUIVANTE : le
      // double rAF garantit que l'état 0fr (avec contenu) est peint avant
      // la transition, sinon le contenu peut « pop » sans animer.
      setRender(true);
      let r2 = 0;
      const r1 = requestAnimationFrame(() => {
        r2 = requestAnimationFrame(() => setExpanded(true));
      });
      return () => {
        cancelAnimationFrame(r1);
        cancelAnimationFrame(r2);
      };
    }
    setExpanded(false);
    const t = setTimeout(() => setRender(false), duration);
    return () => clearTimeout(t);
  }, [open, reduced, duration]);
  if (reduced) return open ? /*#__PURE__*/React.createElement("div", {
    style: style
  }, children) : null;
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateRows: expanded ? '1fr' : '0fr',
      transition: `grid-template-rows ${duration}ms ${MOTION.ease}`,
      ...style
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      overflow: 'hidden',
      minHeight: 0
    }
  }, render ? children : null));
}

// ── Form primitives (shared by every add/edit sheet) ──────────────
// Centralised so the add-drink / edit-entry / edit-family / settings
// sheets stop duplicating the same input markup. Anything here MUST stay
// token-only (T.*) and reuse the existing fonts — see CLAUDE.md › DA.

// Base style for text inputs. Was duplicated as `inputS()` in modals.jsx.
function inputBaseStyle() {
  return {
    width: '100%',
    background: T.surface2,
    border: `1px solid ${T.rule}`,
    borderRadius: 12,
    padding: '12px 14px',
    color: T.ink,
    fontSize: 14,
    fontFamily: fontSans,
    outline: 'none',
    letterSpacing: -0.1,
    boxSizing: 'border-box'
  };
}

// Labelled field wrapper (uppercase micro-label + control).
function FieldGroup({
  label,
  children
}) {
  return /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 10,
      letterSpacing: 1.4,
      textTransform: 'uppercase',
      color: T.muted,
      fontWeight: 500,
      marginBottom: 7
    }
  }, label), children);
}

// Parse a user-typed number accepting BOTH '.' and ',' as the decimal
// separator. Returns a Number, or NaN when empty/unparseable. The single
// source of truth for turning a NumberField string into a value.
function parseDecimal(str) {
  if (str == null) return NaN;
  const s = String(str).trim().replace(',', '.');
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  const value = Number(s);
  return Number.isFinite(value) ? value : NaN;
}

// Numeric text field that always surfaces the numeric keypad on mobile
// (inputMode) and accepts a comma OR a dot as the decimal separator —
// `type="number"` silently rejects commas in many locales, so we use a
// sanitised `type="text"`. State stays a string; callers parse with
// `parseDecimal` at submit time. Pass `suffix` (e.g. "%") to render the
// bordered container with a trailing unit; otherwise a plain input.
function NumberField({
  value,
  onChange,
  placeholder = '—',
  step,
  allowDecimal = true,
  style,
  ariaLabel,
  suffix,
  onBlur,
  min,
  max
}) {
  const sanitize = raw => {
    const s = String(raw == null ? '' : raw);
    if (!allowDecimal) return s.replace(/[^0-9]/g, '');
    let out = '',
      sepSeen = false;
    for (const ch of s) {
      if (ch >= '0' && ch <= '9') out += ch;else if ((ch === '.' || ch === ',') && !sepSeen) {
        out += ch;
        sepSeen = true;
      }
    }
    return out;
  };
  const inputEl = /*#__PURE__*/React.createElement("input", {
    type: "text",
    inputMode: allowDecimal ? 'decimal' : 'numeric',
    pattern: allowDecimal ? '[0-9]*[.,]?[0-9]*' : '[0-9]*',
    value: value == null ? '' : value,
    onChange: e => onChange(sanitize(e.target.value)),
    onBlur: onBlur,
    placeholder: placeholder,
    "aria-label": ariaLabel,
    "aria-valuemin": min,
    "aria-valuemax": max,
    autoComplete: "off",
    enterKeyHint: "done",
    style: suffix ? {
      flex: 1,
      background: 'transparent',
      border: 'none',
      outline: 'none',
      color: T.ink,
      fontSize: 15,
      fontFamily: fontSans,
      minWidth: 0
    } : {
      ...inputBaseStyle(),
      ...(style || {})
    }
  });
  if (!suffix) return inputEl;
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 12,
      background: T.surface2,
      border: `1px solid ${T.rule}`,
      borderRadius: 12,
      padding: '10px 14px',
      ...(style || {})
    }
  }, inputEl, /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted,
      fontSize: 13
    }
  }, suffix));
}

// ── Champ « Heure » ────────────────────────────────────────────────
// <input type="time"> natif : le sélecteur d'heure DU SYSTÈME (roue iOS,
// horloge Material sur Android, spinner desktop) — celui que l'utilisateur
// connaît déjà, qui suit ses réglages (12 h/24 h, langue) et son
// accessibilité. `value` reste 'HH:MM' (format normalisé de l'input natif,
// indépendant de l'affichage localisé), `onChange('HH:MM')`.
//
// Un champ vidé remonte '' : les appelants retombent sur l'heure courante au
// submit plutôt que d'écrire une heure fantôme.
// Sélecteurs natifs date / heure : VIDES, WebKit (iOS) les écrase à la seule
// hauteur du padding (aucune ligne de texte). Hauteur minimale = celle d'un
// champ rempli : 40 px (cible tactile) dans les formulaires, 30 px pour les
// lignes compactes du profil (alignées sur le champ Poids).
const PICKER_MIN_H = 40;
const PICKER_MIN_H_COMPACT = 30;
function TimeField({
  value,
  onChange,
  ariaLabel = t('heure')
}) {
  return /*#__PURE__*/React.createElement("input", {
    type: "time",
    value: value || '',
    "aria-label": ariaLabel,
    onChange: e => onChange(e.target.value),
    style: {
      ...inputBaseStyle(),
      padding: '10px 12px',
      minWidth: 0,
      maxWidth: '100%',
      width: '100%',
      minHeight: PICKER_MIN_H,
      fontFamily: fontNum,
      fontSize: 15,
      WebkitAppearance: 'none',
      appearance: 'none'
    }
  });
}

// Category picker rendered as a wrap of selectable chips. Replaces the
// markup duplicated across AddDrink / EditEntry / EditFamily / the move
// action. Uses real <button role="radio"> for keyboard accessibility.
//
// `allowCreate` (formulaire d'ajout) : chip « + Nouvelle » qui ouvre un champ
// en ligne — aucune catégorie n'existe d'office, l'utilisateur crée la sienne
// au moment d'ajouter sa boisson. Le nom choisi devient la VALEUR (chip
// « nouvelle » sélectionnée) ; la catégorie n'est écrite en base qu'à
// l'enregistrement de la boisson (ensureCategory, data.jsx). Sans aucune
// catégorie, le champ est ouvert d'emblée.
function CategoryChips({
  categories,
  value,
  onChange,
  ariaLabel = t('categorie'),
  allowCreate = false
}) {
  const list = categories || [];
  const [creating, setCreating] = React.useState(false);
  const [draft, setDraft] = React.useState('');
  const known = !!value && list.some(c => canonicalCat(c.name) === canonicalCat(value));
  const pending = allowCreate && !!value && !known;
  const showField = allowCreate && (creating || list.length === 0 && !value);
  const chip = on => ({
    padding: '8px 12px',
    borderRadius: 10,
    fontSize: 12,
    border: `1px solid ${on ? T.accent : T.rule}`,
    background: on ? T.accentSoft : 'transparent',
    color: on ? T.accent : T.ink2,
    cursor: 'pointer',
    letterSpacing: -0.1,
    fontFamily: 'inherit'
  });
  const confirm = () => {
    const n = (draft || '').trim();
    if (!n) return;
    // Nom déjà existant (casse / composition des accents / espaces) → on
    // sélectionne l'existante (même règle de doublon qu'EditCategorySheet).
    const key = canonicalCat(n).toLowerCase();
    const hit = list.find(c => canonicalCat(c.name).toLowerCase() === key);
    onChange(hit ? hit.name : n);
    setDraft('');
    setCreating(false);
  };
  return /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    role: "radiogroup",
    "aria-label": ariaLabel,
    style: {
      display: 'flex',
      gap: 6,
      flexWrap: 'wrap'
    }
  }, list.map(c => {
    const on = canonicalCat(value) === canonicalCat(c.name);
    return /*#__PURE__*/React.createElement("button", {
      key: c.id || c.name,
      type: "button",
      role: "radio",
      "aria-checked": on,
      onClick: () => onChange(c.name),
      style: chip(on)
    }, c.name);
  }), pending && /*#__PURE__*/React.createElement("button", {
    type: "button",
    role: "radio",
    "aria-checked": true,
    "aria-label": t('nouvelleCategorie2', {
      value: value
    }),
    onClick: () => {
      setDraft(value);
      setCreating(true);
    },
    style: chip(true)
  }, value, " ", /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 9.5,
      letterSpacing: 0.3,
      textTransform: 'uppercase',
      opacity: 0.8
    }
  }, t('nouvelle'))), allowCreate && !showField && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => {
      setDraft('');
      setCreating(true);
    },
    "aria-label": t('nouvelleCategoriePourCetteBoisson'),
    style: {
      ...chip(false),
      border: `1px dashed ${T.rule}`,
      display: 'inline-flex',
      alignItems: 'center',
      gap: 4
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.plus,
    size: 12
  }), ' ', t('nouvelle2'))), showField && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 8,
      marginTop: list.length || pending ? 8 : 0
    }
  }, /*#__PURE__*/React.createElement("input", {
    value: draft,
    autoFocus: creating,
    maxLength: 40,
    onChange: e => setDraft(e.target.value)
    // Nom tapé puis tap direct sur « Enregistrer » (sans « Choisir ») :
    // la perte de focus le valide, sinon l'ajout échouait sur
    // « Choisissez une catégorie ».
    ,
    onBlur: () => {
      if (draft.trim()) confirm();
    },
    onKeyDown: e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        confirm();
      }
      if (e.key === 'Escape' && creating) {
        e.stopPropagation();
        setCreating(false);
      }
    },
    enterKeyHint: "done",
    autoComplete: "off",
    "aria-label": t('nomDeLaNouvelleCategorie'),
    style: {
      ...inputBaseStyle(),
      flex: 1,
      minWidth: 0
    }
  }), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: confirm,
    disabled: !draft.trim(),
    style: {
      border: 'none',
      fontFamily: 'inherit',
      cursor: draft.trim() ? 'pointer' : 'default',
      background: T.accent,
      color: T.accentInk,
      fontWeight: 600,
      fontSize: 12.5,
      padding: '0 14px',
      borderRadius: 12,
      flexShrink: 0,
      opacity: draft.trim() ? 1 : 0.5
    }
  }, t('choisir'))), allowCreate && list.length === 0 && !value && /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10.5,
      lineHeight: 1.5,
      marginTop: 6
    }
  }, t('aucuneCategoriePourLInstant')));
}

// Bascule segmentée : un choix parmi quelques vues d'une même donnée.
// `options` : [{ id, label, disabled? }]. `dense` = hauteur d'un champ de
// formulaire (UnitToggle) ; par défaut, cible tactile de 40 px.
function Segmented({
  options,
  value,
  onChange,
  ariaLabel,
  dense = false,
  style
}) {
  return /*#__PURE__*/React.createElement("div", {
    role: "radiogroup",
    "aria-label": ariaLabel,
    style: {
      display: 'flex',
      gap: dense ? 4 : 2,
      padding: 3,
      background: T.surface2,
      borderRadius: dense ? 10 : 12,
      border: `1px solid ${T.rule}`,
      ...style
    }
  }, options.map(o => {
    const on = value === o.id;
    return /*#__PURE__*/React.createElement("button", {
      key: o.id,
      type: "button",
      role: "radio",
      "aria-checked": on,
      disabled: !!o.disabled,
      onClick: () => onChange(o.id),
      style: {
        flex: dense ? 1 : '1 1 auto',
        padding: dense ? '8px 0' : '0 6px',
        minHeight: dense ? undefined : 40,
        borderRadius: dense ? 7 : 9,
        textAlign: 'center',
        fontSize: 11.5,
        cursor: o.disabled ? 'default' : 'pointer',
        letterSpacing: -0.1,
        background: on ? T.ink : 'transparent',
        color: on ? T.bg : T.ink2,
        opacity: o.disabled ? 0.4 : 1,
        fontWeight: on ? 600 : 400,
        minWidth: 0,
        border: 'none',
        fontFamily: 'inherit'
      }
    }, o.label);
  }));
}

// Segmented unit toggle (cL / L / EcoCup …).
function UnitToggle({
  value,
  onChange,
  units = ['cL', 'L', 'EcoCup']
}) {
  return /*#__PURE__*/React.createElement(Segmented, {
    dense: true,
    ariaLabel: t('unite'),
    value: value,
    onChange: onChange,
    options: units.map(u => ({
      id: u,
      label: u
    }))
  });
}

// Rating field: interactive stars + an "Effacer" affordance when set.
function RatingField({
  value,
  onChange,
  size = 18
}) {
  return /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.surface2,
      border: `1px solid ${T.rule}`,
      borderRadius: 12,
      padding: '10px 14px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between'
    }
  }, /*#__PURE__*/React.createElement(Stars, {
    n: value,
    interactive: true,
    size: size,
    onChange: onChange
  }), value > 0 && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onChange(0),
    style: {
      ...ghostButton,
      color: T.muted,
      fontSize: 11,
      cursor: 'pointer'
    }
  }, t('effacer')));
}

// Champ « Lieu » : capture / affiche / retire la position d'une boisson.
// Réutilisé par AddDrinkSheet et EditEntrySheet — c'est ce qui rend la
// géolocalisation éditable depuis l'Historique. La capture vit dans data.jsx
// (`captureLocationForDrink`, global au runtime). `value` = objet location
// | null ; `onChange` reçoit le nouvel objet, ou null si le lieu est retiré.
function LocationField({
  value,
  onChange,
  ariaLabel = t('lieu')
}) {
  const [busy, setBusy] = React.useState(false);
  const reduced = useReducedMotion();
  const label = value && (value.label || value.name || value.address);
  const acc = value && Number.isFinite(value.accuracy) ? Math.round(value.accuracy) : null;
  const locate = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const loc = await captureLocationForDrink();
      if (loc) onChange(loc);else Toast.show(t('positionIndisponible'));
    } catch {
      Toast.show(t('positionIndisponible'));
    } finally {
      setBusy(false);
    }
  };
  return /*#__PURE__*/React.createElement("div", {
    "aria-label": ariaLabel,
    style: {
      background: T.surface2,
      border: `1px solid ${T.rule}`,
      borderRadius: 12,
      padding: '10px 14px',
      display: 'flex',
      alignItems: 'center',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: value ? T.accent : T.muted,
      display: 'flex',
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.pin,
    size: 16
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 13,
      color: value ? T.ink : T.muted,
      letterSpacing: -0.1,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis'
    }
  }, busy ? t('localisation') : label || (value ? t('positionEnregistree') : t('nonLocalise'))), acc != null && !busy && /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontNum,
      fontSize: 10.5,
      color: T.muted,
      marginTop: 2
    }
  }, "\xB1", acc, " m")), value && !busy && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onChange(null),
    "aria-label": t('retirerLeLieu'),
    style: {
      ...ghostButton,
      color: T.muted,
      cursor: 'pointer',
      display: 'flex',
      padding: 4
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.close,
    size: 14
  })), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: locate,
    disabled: busy,
    "aria-label": value ? t('mettreAJourLeLieu') : t('localiser'),
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      flexShrink: 0,
      padding: '8px 12px',
      borderRadius: 9,
      cursor: busy ? 'wait' : 'pointer',
      background: T.accentSoft,
      color: T.accent,
      border: `1px solid ${T.accentSoftBorder}`,
      fontSize: 12,
      fontWeight: 500,
      fontFamily: 'inherit',
      animation: busy && !reduced ? `pulse ${MOTION.pulse}ms ${MOTION.ease} infinite` : 'none'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.crosshair,
    size: 14
  }), value ? t('reessayer') : t('localiser')));
}

// Pastille d'alcoolémie réutilisable (header de l'app + lignes de l'onglet
// Amis). `bac` en mg/L ; `null` → non communiqué ("—" grisé). `tone='accent'`
// (ambre, défaut) pour ma pastille / les lignes ; `tone='good'` (vert) pour la
// pastille de l'ami favori. `compact` : variante dense (≈16px de haut, sans
// maxWidth pour permettre le `stretch`) utilisée quand deux pastilles doivent
// tenir dans le slot fixe de 38px du header (cf. HeaderBacStack). Pas de
// seuils colorés ici : la teinte vient uniquement du `tone`.
function BacPill({
  bac,
  ariaLabel,
  tone = 'accent',
  compact = false
}) {
  const known = bac != null && Number.isFinite(bac);
  const active = known && bac > 0;
  const isGood = tone === 'good';
  const bgSoft = isGood ? T.goodSoft : T.accentSoft;
  const brdSoft = isGood ? T.goodSoftBorder : T.accentSoftBorder;
  const fg = isGood ? T.good : T.accent;
  return /*#__PURE__*/React.createElement("div", {
    "aria-label": ariaLabel || t('tauxDAlcoolemie'),
    title: known ? t('mgL', {
      bac: bac
    }) : t('nonCommunique'),
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: compact ? 4 : 5,
      padding: compact ? '2px 8px 2px 6px' : '6px 10px 6px 8px',
      borderRadius: compact ? 8 : 12,
      background: bgSoft,
      border: `1px solid ${brdSoft}`,
      minWidth: 48,
      maxWidth: compact ? undefined : 86,
      justifyContent: 'center',
      opacity: known ? active ? 1 : 0.7 : 0.45
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: compact ? 5 : 6,
      height: compact ? 5 : 6,
      borderRadius: 99,
      background: fg,
      boxShadow: active ? `0 0 8px ${fg}` : 'none',
      flexShrink: 0
    }
  }), /*#__PURE__*/React.createElement("span", {
    style: {
      color: fg,
      fontSize: compact ? 10 : 11,
      fontWeight: 600,
      ...(compact ? {
        lineHeight: 1
      } : null),
      fontFamily: fontNum,
      letterSpacing: 0,
      fontVariantNumeric: 'tabular-nums',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      minWidth: 0,
      flex: '0 1 auto'
    }
  }, known ? bac : '—'));
}
Object.assign(window, {
  PICKER_MIN_H,
  PICKER_MIN_H_COMPACT,
  keyboardViewportBox,
  useKeyboardViewport,
  KEYBOARD_MIN_PX,
  keyboardInsets,
  touchCanScrollWithin,
  DIALOG_SHADOW,
  T,
  THEMES,
  applyTheme,
  useTheme,
  syncThemeToDocument,
  StatusBarEdge,
  useStatusBarTint,
  statusTintColor,
  scrimEdgeColor,
  STATUS_EDGE_HEIGHT,
  fontSans,
  fontSerif,
  fontNum,
  BacPill,
  Ic,
  SvgIcon,
  CAT,
  catColor,
  catBg,
  withAlpha,
  CategoryIconsContext,
  CategoryColorsContext,
  defaultCatHue,
  applyCatHueOverrides,
  useCatPalette,
  Toast,
  toastError,
  FR_DAYS_LONG,
  FR_DAYS_SHORT,
  FR_MONTHS_SHORT,
  FR_MONTHS_LONG,
  FR_MONTHS_DOTTED,
  fmtDateMedium,
  fmtDayHeader,
  localDate,
  localTime,
  toCl,
  ETHANOL_DENSITY_G_PER_ML,
  ethanolGrams,
  drinkAlcoholGrams,
  ETHANOL_KCAL_PER_G,
  ethanolKcal,
  fmtPrice,
  SearchInput,
  SectionHead,
  Pill,
  Stars,
  CategoryGlyph,
  GLYPH_OPTIONS,
  canonicalCat,
  CAT_ALIASES,
  catDefaultKey,
  localCatName,
  SheetOverlay,
  useSheetClose,
  useBackButton,
  Confirm,
  ConfirmHost,
  clickable,
  ghostButton,
  QuickAddButton,
  MOTION,
  useReducedMotion,
  staggerStyle,
  usePressScale,
  Collapse,
  haptic,
  SWIPE,
  swipeShouldCommit,
  SHEET_DRAG,
  projectMomentum,
  rubberBand,
  shouldDismissSheet,
  pageAnimation,
  useSWVersion,
  inputBaseStyle,
  inputS: inputBaseStyle,
  FieldGroup,
  parseDecimal,
  NumberField,
  CategoryChips,
  Segmented,
  UnitToggle,
  RatingField,
  LocationField,
  TimeField
});