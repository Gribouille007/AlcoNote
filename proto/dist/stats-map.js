/* AUTO-GENERATED from proto/stats-map.jsx — do not edit by hand. */
// stats-map.jsx — Section « Carte des consommations » de l'onglet Stats.
// Extraite de stats.jsx (fiche « Découper stats.jsx »). Chargée AVANT
// stats.js : STATS_SECTIONS y référence MapSection au chargement. Le reste
// (Card, StatSection, ScopeChip, filterDrinksInRange…) n'est lu qu'au rendu.

// ── 6. Carte des lieux ────────────────────────────────────────────
// Carte Leaflet des consommations géolocalisées (tuiles OpenStreetMap).
// Refonte : la carte est construite UNE fois à l'ouverture de la section
// puis mise à jour en place (clearLayers), ses couleurs étant pilotées par
// des variables CSS — aucune reconstruction au changement de données ni de
// thème. Tuiles claires/sombres suivant le thème, recentrage sur les
// données ou sur la position GPS (sans marqueur), taper un rond (point ou
// cluster) ouvre la liste regroupée de ses boissons, bascule points/heatmap
// et bascule Période/Tout. Leaflet, markercluster et leaflet.heat sont
// hébergés dans assets/vendor/leaflet/ (précachés par le SW) et chargés à la
// demande au premier affichage ; seules les tuiles demandent Internet.
//
// Tuiles : serveur standard d'OpenStreetMap, SANS clé d'API. Les fonds CARTO
// utilisés auparavant exigent désormais une clé : sans elle chaque tuile
// arrive filigranée « API KEY REQUIRED ». OSM n'a qu'un style clair : le
// thème sombre est obtenu en CSS (filtre d'inversion sur la seule couche de
// tuiles, classe .alco-tiles-dark de shared.jsx) — marqueurs et contrôles
// gardent leurs vraies couleurs. Politique d'usage OSM : attribution
// visible, pas de préchargement massif (le SW ne met en cache que les
// tuiles réellement affichées).
const MAP_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const MAP_TILE_MAX_ZOOM = 19;
const MAP_ATTR = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
const MAP_TILES_DARK_CLASS = 'alco-tiles-dark';
// Rethème la couche de tuiles (pur DOM, aucune reconstruction de la carte).
function applyTileTheme(layer) {
  const el = layer && typeof layer.getContainer === 'function' ? layer.getContainer() : null;
  if (el && el.classList) el.classList.toggle(MAP_TILES_DARK_CLASS, !!T.isDark);
}

// Pose les variables CSS de thème sur le conteneur de carte. Lues par les
// règles .alco-* (shared.jsx), elles rethèment marqueurs, clusters et
// contrôles sans toucher au DOM Leaflet.
function applyMapThemeVars(el) {
  if (!el) return;
  const set = (k, v) => el.style.setProperty(k, v);
  set('--alco-accent', T.accent);
  set('--alco-accent-ink', T.accentInk);
  set('--alco-surface', T.surface);
  set('--alco-surface2', T.surface2);
  set('--alco-ink', T.ink);
  set('--alco-rule', T.rule);
  set('--alco-muted', T.muted);
}

// SVG bruts (chaîne) pour les boutons de contrôle Leaflet, qui sont des
// nœuds DOM et non du JSX — mêmes tracés que Ic.expand / Ic.crosshair.
const _mapSvg = inner => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const MAP_ICON_RECENTER = _mapSvg('<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>');
const MAP_ICON_LOCATE = _mapSvg('<circle cx="12" cy="12" r="7"/><line x1="12" y1="1.5" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22.5"/><line x1="1.5" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22.5" y2="12"/>');

// Regroupe une liste de boissons (les feuilles d'un cluster, ou un point
// isolé) par famille — même clé que buildFamilies, catégorie exclue — et
// compte les occurrences. Trié par fréquence décroissante puis par nom.
function groupDrinksForMap(drinks) {
  const map = new Map();
  for (const d of drinks || []) {
    const key = `${(d.name || '').trim().toLowerCase()}::${d.quantity}::${(d.unit || '').toLowerCase()}::${d.alcoholContent || 0}`;
    if (!map.has(key)) {
      map.set(key, {
        key,
        name: d.name || 'Boisson',
        category: canonicalCat(d.category) || 'Autre',
        quantity: d.quantity,
        unit: d.unit,
        alcohol: d.alcoholContent || 0,
        count: 0
      });
    }
    map.get(key).count++;
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count || String(a.name).localeCompare(String(b.name)));
}

// navigator.onLine réactif (bandeau « Hors ligne » sous la carte).
function useOnline() {
  const [online, setOnline] = React.useState(() => navigator.onLine !== false);
  React.useEffect(() => {
    const sync = () => setOnline(navigator.onLine !== false);
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);
  return online;
}

// Liste déroulante (bottom sheet) des boissons d'un rond de la carte,
// regroupées par famille avec leur nombre. Remplace les anciennes popups
// Leaflet : un même geste — taper un rond — ouvre toujours cette liste,
// qu'il y ait une ou cinquante boissons dessous.
function MapDrinksSheet({
  drinks,
  onClose
}) {
  const groups = React.useMemo(() => groupDrinksForMap(drinks), [drinks]);
  const total = drinks ? drinks.length : 0;
  const [closing, close] = useSheetClose(onClose);
  // Si toutes les boissons partagent un même libellé de lieu, on le met en
  // titre ; sinon un titre générique (le rond couvre plusieurs endroits).
  const sharedPlace = React.useMemo(() => {
    const places = new Set((drinks || []).map(d => drinkPlaceLabel(d)).filter(Boolean));
    return places.size === 1 ? Array.from(places)[0] : null;
  }, [drinks]);
  return /*#__PURE__*/React.createElement(SheetOverlay, {
    onClose: close,
    closing: closing,
    label: sharedPlace || 'Consommations ici'
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.bg,
      borderRadius: '22px 22px 0 0',
      maxHeight: '85dvh',
      display: 'flex',
      flexDirection: 'column',
      borderTop: `1px solid ${T.rule}`,
      borderLeft: `1px solid ${T.rule}`,
      borderRight: `1px solid ${T.rule}`,
      overflow: 'hidden'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      placeItems: 'center',
      padding: '10px 0 4px'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 42,
      height: 4,
      borderRadius: 99,
      background: T.rule
    }
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '14px 22px 16px',
      borderBottom: `1px solid ${T.rule}`,
      display: 'flex',
      alignItems: 'flex-start',
      gap: 12
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: 22,
      color: T.ink,
      letterSpacing: -0.4,
      lineHeight: 1.15,
      wordBreak: 'break-word'
    }
  }, sharedPlace || 'Consommations ici'), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 9.5,
      letterSpacing: 0.3,
      textTransform: 'uppercase',
      marginTop: 6
    }
  }, total, " boisson", total !== 1 ? 's' : '', " \xB7 ", groups.length, " type", groups.length !== 1 ? 's' : '')), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    "aria-label": "Fermer",
    style: {
      width: 32,
      height: 32,
      borderRadius: 99,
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
    icon: Ic.close,
    size: 14
  }))), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minHeight: 0,
      overflowY: 'auto',
      overscrollBehavior: 'contain',
      WebkitOverflowScrolling: 'touch',
      padding: '14px 22px 20px',
      paddingBottom: 'calc(20px + env(safe-area-inset-bottom))'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.surface,
      borderRadius: 14,
      border: `1px solid ${T.rule}`,
      overflow: 'hidden'
    }
  }, groups.map((g, i) => /*#__PURE__*/React.createElement("div", {
    key: g.key,
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 12,
      padding: '12px 14px',
      borderBottom: i === groups.length - 1 ? 'none' : `1px solid ${T.rule}`
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 38,
      height: 38,
      borderRadius: 12,
      flexShrink: 0,
      background: catBg(g.category),
      color: catColor(g.category, 70),
      display: 'grid',
      placeItems: 'center',
      border: `1px solid ${T.rule}`
    }
  }, /*#__PURE__*/React.createElement(CategoryGlyph, {
    name: g.category,
    size: 20
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSans,
      fontSize: 14,
      color: T.ink,
      fontWeight: 500,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis'
    }
  }, g.name), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontNum,
      fontSize: 11,
      color: T.muted,
      marginTop: 2
    }
  }, g.quantity, " ", g.unit, " \xB7 ", g.alcohol, "%")), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'baseline',
      gap: 2,
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted,
      fontFamily: fontNum,
      fontSize: 12
    }
  }, "\xD7"), /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.ink,
      fontFamily: fontNum,
      fontSize: 17,
      letterSpacing: -0.3
    }
  }, g.count))))))));
}
function MapSection({
  drinks,
  allDrinks,
  period,
  collapsed,
  toggleSection
}) {
  // Abonnement explicite : l'effet « thème » plus bas dépend de `T._name`,
  // qui ne bouge QUE si ce composant se re-rend. Sans ce hook, le re-thème
  // de la carte reposerait sur un re-render de parent — fragile.
  useTheme();
  const isOpen = !collapsed.has('map');
  const containerRef = React.useRef(null);
  const mapRef = React.useRef(null);
  const clusterRef = React.useRef(null);
  const heatRef = React.useRef(null);
  const tileRef = React.useRef(null);
  const boundsRef = React.useRef(null); // bounds du jeu courant (recentrage)
  const [ready, setReady] = React.useState(typeof window !== 'undefined' && !!window.L && !!(window.L && window.L.markerClusterGroup));
  const [error, setError] = React.useState(null);
  const [scope, setScope] = React.useState('period'); // 'period' | 'all'
  const [mode, setMode] = React.useState('points'); // 'points' | 'heat'
  // Boissons du rond tapé (cluster ou point isolé) → liste déroulante.
  const [listDrinks, setListDrinks] = React.useState(null);
  const online = useOnline();
  const source = scope === 'all' ? allDrinks || drinks : drinks;
  const heatReady = ready && typeof window !== 'undefined' && !!window.L && typeof window.L.heatLayer === 'function';

  // Boissons géolocalisées (coordonnées normalisées via getDrinkCoords).
  const geoPoints = React.useMemo(() => {
    const out = [];
    for (const d of source || []) {
      const c = getDrinkCoords(d);
      if (c) out.push({
        lat: c.lat,
        lng: c.lng,
        d
      });
    }
    return out;
  }, [source]);

  // ── Lazy-load Leaflet + markercluster (+ leaflet.heat, optionnel) ──
  React.useEffect(() => {
    if (!isOpen || ready) return;
    let cancelled = false;
    const loadCss = (id, href) => {
      if (document.getElementById(id)) return;
      const css = document.createElement('link');
      css.onerror = () => css.remove();
      css.id = id;
      css.rel = 'stylesheet';
      css.href = href;
      document.head.appendChild(css);
    };
    const loadScript = (id, src) => {
      const existing = document.getElementById(id);
      if (existing) return existing._loaded;
      const s = document.createElement('script');
      s.id = id;
      s.src = src;
      s._loaded = new Promise((resolve, reject) => {
        const timer = setTimeout(fail, 12000);
        function fail() {
          clearTimeout(timer);
          s.remove();
          reject(new Error('Chargement de la carte impossible'));
        }
        s.onload = () => {
          clearTimeout(timer);
          resolve();
        };
        s.onerror = fail;
        document.head.appendChild(s);
      });
      return s._loaded;
    };
    setError(null);
    const load = async () => {
      try {
        loadCss('alco-leaflet-css', 'assets/vendor/leaflet/leaflet.css');
        loadCss('alco-cluster-css', 'assets/vendor/leaflet/MarkerCluster.css');
        if (!window.L) {
          await loadScript('alco-leaflet-js', 'assets/vendor/leaflet/leaflet.js');
        }
        if (!window.L.markerClusterGroup) {
          await loadScript('alco-cluster-js', 'assets/vendor/leaflet/leaflet.markercluster.js');
        }
        if (!window.L.heatLayer) {
          // Heatmap optionnelle : un échec ne doit pas casser la carte.
          try {
            await loadScript('alco-heat-js', 'assets/vendor/leaflet/leaflet-heat.js');
          } catch {}
        }
        if (!cancelled) setReady(true);
      } catch (e) {
        if (!cancelled) setError('Carte indisponible');
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [isOpen, ready]);

  // ── Construction de la carte (une fois par ouverture de section) ──
  // StatSection démonte ses enfants quand replié, donc on (re)construit à
  // l'ouverture et on détruit proprement au repli ; pendant qu'elle reste
  // ouverte, les données/le thème ne reconstruisent JAMAIS la carte.
  React.useEffect(() => {
    if (!isOpen || !ready || !containerRef.current || mapRef.current) return;
    const L = window.L;
    if (!L || typeof L.map !== 'function' || typeof L.markerClusterGroup !== 'function') return;
    applyMapThemeVars(containerRef.current);
    // Déplacement à UN doigt (comme une carte native), pinch pour zoomer.
    // L'ancien mode « coopératif » (un doigt = défilement de la page, deux
    // doigts = carte) a été retiré à la demande des utilisateurs. La carte
    // ne remplit jamais l'écran (hauteur ≤ 60 vh, cf. conteneur) : il reste
    // toujours de la page à toucher pour défiler. La molette ne zoome pas
    // (elle piégeait le défilement desktop) — boutons +/− à la place.
    const m = L.map(containerRef.current, {
      attributionControl: true,
      zoomControl: true,
      dragging: true,
      touchZoom: true,
      scrollWheelZoom: false
    });
    m.setView([46.6, 2.4], 5); // vue par défaut (France) avant le 1er cadrage
    tileRef.current = L.tileLayer(MAP_TILE_URL, {
      maxZoom: MAP_TILE_MAX_ZOOM,
      attribution: MAP_ATTR
    }).addTo(m);
    applyTileTheme(tileRef.current);
    const cluster = L.markerClusterGroup({
      showCoverageOnHover: false,
      spiderfyOnMaxZoom: false,
      // taper un rond ouvre la liste, pas d'éclatement
      zoomToBoundsOnClick: false,
      // … et ne zoome pas non plus dessus
      maxClusterRadius: 44,
      iconCreateFunction: c => {
        const n = c.getChildCount();
        // Cercle dimensionné par paliers, chiffre dimensionné en conséquence ;
        // l'ancre explicite (size/2) garantit le centrage sur la coordonnée.
        const size = n < 10 ? 34 : n < 100 ? 40 : 48;
        const fs = n >= 100 ? 14 : 15;
        const r = size / 2 - 1.5; // place pour le halo (stroke 2px, centré)
        // Cercle + chiffre entièrement en SVG : le chiffre est centré par
        // text-anchor:middle + dominant-baseline:central, donc parfaitement
        // au milieu du rond, sans dépendre de la ligne de base de la police.
        const cx = size / 2;
        return L.divIcon({
          html: `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">` + `<circle cx="${cx}" cy="${cx}" r="${r}"/>` + `<text x="${cx}" y="${cx}" text-anchor="middle" dominant-baseline="central" font-size="${fs}">${n}</text>` + `</svg>`,
          className: 'alco-cluster',
          iconSize: L.point(size, size),
          iconAnchor: L.point(cx, cx)
        });
      }
    });
    cluster.addTo(m);
    clusterRef.current = cluster;
    // Taper un cluster : ouvrir la liste regroupée de ses boissons.
    cluster.on('clusterclick', e => {
      const ds = e.layer.getAllChildMarkers().map(mk => mk.options.drink).filter(Boolean);
      setListDrinks(ds);
    });

    // Actions des contrôles : lisent les refs → toujours à jour.
    const recenter = () => {
      const b = boundsRef.current;
      if (b && b.isValid && b.isValid()) m.fitBounds(b, {
        padding: [28, 28],
        maxZoom: 15
      });
    };
    // Recentre la vue sur la position GPS de l'utilisateur, sans la
    // matérialiser : aucun marqueur n'est posé (recadrage seul, à la
    // demande explicite via le bouton).
    const locateMe = async btn => {
      btn && btn.setAttribute('aria-pressed', 'true');
      try {
        const pos = await getPosition(8000);
        const {
          latitude,
          longitude
        } = pos.coords;
        if (mapRef.current === m) m.setView([latitude, longitude], 15);
      } catch (e) {
        Toast.show('Position indisponible');
      } finally {
        btn && btn.setAttribute('aria-pressed', 'false');
      }
    };
    const mkBtn = (svg, title, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'alco-map-ctrl';
      b.title = title;
      b.setAttribute('aria-label', title);
      b.innerHTML = svg;
      L.DomEvent.disableClickPropagation(b);
      L.DomEvent.on(b, 'click', e => {
        L.DomEvent.stop(e);
        onClick(b);
      });
      return b;
    };
    const Ctrls = L.Control.extend({
      options: {
        position: 'topright'
      },
      onAdd() {
        const wrap = L.DomUtil.create('div', 'alco-map-ctrls');
        wrap.appendChild(mkBtn(MAP_ICON_RECENTER, 'Recentrer', () => recenter()));
        wrap.appendChild(mkBtn(MAP_ICON_LOCATE, 'Ma position', b => locateMe(b)));
        return wrap;
      }
    });
    m.addControl(new Ctrls());
    mapRef.current = m;

    // Leaflet calcule parfois sa taille avant que le conteneur ait sa
    // hauteur finale (section juste dépliée) : on le relance, puis on
    // recadre avec les bounds posés par l'effet « marqueurs ».
    const kick = setTimeout(() => {
      try {
        m.invalidateSize();
        if (boundsRef.current) recenter();
      } catch {}
    }, 80);
    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        try {
          m.invalidateSize();
        } catch {}
      });
      ro.observe(containerRef.current);
    }
    return () => {
      clearTimeout(kick);
      if (ro) {
        try {
          ro.disconnect();
        } catch {}
      }
      try {
        m.remove();
      } catch {}
      mapRef.current = null;
      clusterRef.current = null;
      heatRef.current = null;
      tileRef.current = null;
      boundsRef.current = null;
    };
  }, [isOpen, ready]);

  // ── Thème : variables CSS + filtre des tuiles, sans reconstruction ──
  React.useEffect(() => {
    if (!mapRef.current) return;
    applyMapThemeVars(containerRef.current);
    applyTileTheme(tileRef.current);
  }, [T._name]);

  // ── Marqueurs / heatmap : mise à jour EN PLACE (pas de rebuild) ──
  React.useEffect(() => {
    const m = mapRef.current,
      L = window.L;
    if (!m || !L || !clusterRef.current) return;
    clusterRef.current.clearLayers();
    if (heatRef.current) {
      try {
        m.removeLayer(heatRef.current);
      } catch {}
      heatRef.current = null;
    }
    if (geoPoints.length === 0) {
      boundsRef.current = null;
      return;
    }
    const latlngs = geoPoints.map(p => [p.lat, p.lng]);
    boundsRef.current = L.latLngBounds(latlngs);
    if (mode === 'heat' && typeof L.heatLayer === 'function') {
      heatRef.current = L.heatLayer(geoPoints.map(p => [p.lat, p.lng, 0.6]), {
        radius: 25,
        blur: 18,
        maxZoom: 16,
        minOpacity: 0.35
      }).addTo(m);
    } else {
      const dotIcon = L.divIcon({
        className: 'alco-pin',
        iconSize: L.point(14, 14),
        iconAnchor: L.point(7, 7)
      });
      for (const p of geoPoints) {
        // `drink` est relu via marker.options.drink à l'agrégation d'un cluster ;
        // taper un point isolé ouvre la même liste avec une seule boisson.
        const mk = L.marker([p.lat, p.lng], {
          icon: dotIcon,
          drink: p.d
        });
        mk.on('click', () => setListDrinks([p.d]));
        mk.addTo(clusterRef.current);
      }
    }
    if (geoPoints.length === 1) m.setView([geoPoints[0].lat, geoPoints[0].lng], 14);else m.fitBounds(boundsRef.current, {
      padding: [28, 28],
      maxZoom: 15
    });
  }, [geoPoints, mode, ready, isOpen]);
  const overlay = (txt, serif) => /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'absolute',
      inset: 0,
      display: 'grid',
      placeItems: 'center',
      background: T.surface2,
      color: T.muted,
      fontSize: 11,
      padding: 24,
      textAlign: 'center',
      zIndex: 1200,
      fontFamily: serif ? fontSerif : fontSans,
      fontStyle: serif ? 'italic' : 'normal'
    }
  }, txt);
  return /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(StatSection, {
    id: "map",
    title: "Carte des consommations",
    sub: `${geoPoints.length} consommation${geoPoints.length !== 1 ? 's' : ''} géolocalisée${geoPoints.length !== 1 ? 's' : ''}${scope === 'all' ? ' · tout l’historique' : ''}`,
    collapsed: collapsed,
    toggleSection: toggleSection
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 8,
      flexWrap: 'wrap',
      alignItems: 'center',
      marginBottom: 10
    }
  }, period !== 'session' && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 6
    }
  }, /*#__PURE__*/React.createElement(Pill, {
    active: scope === 'period',
    onClick: () => setScope('period')
  }, "P\xE9riode"), /*#__PURE__*/React.createElement(Pill, {
    active: scope === 'all',
    onClick: () => setScope('all')
  }, "Tout")), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1
    }
  }), heatReady && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 6
    }
  }, /*#__PURE__*/React.createElement(Pill, {
    active: mode === 'points',
    onClick: () => setMode('points')
  }, "Points"), /*#__PURE__*/React.createElement(Pill, {
    active: mode === 'heat',
    onClick: () => setMode('heat')
  }, "Chaleur"))), /*#__PURE__*/React.createElement("div", {
    ref: containerRef,
    style: {
      width: '100%',
      height: 'min(60vh, 440px)',
      borderRadius: 12,
      overflow: 'hidden',
      background: T.surface2,
      border: `1px solid ${T.rule}`,
      position: 'relative',
      // Confine la pile z-index de Leaflet (contrôles jusqu'à z-index 1000)
      // pour que la liste déroulante (SheetOverlay, z-index 100) passe bien
      // au-dessus de la carte au lieu d'être masquée par ses contrôles.
      isolation: 'isolate'
    }
  }, !ready && !error && overlay('Chargement de la carte…', true), error && overlay(error, false), ready && geoPoints.length === 0 && overlay(scope === 'all' ? 'Aucune consommation géolocalisée' : 'Aucune consommation géolocalisée sur cette période — essayez « Tout »', true)), ready && !online && /*#__PURE__*/React.createElement("div", {
    role: "status",
    style: {
      marginTop: 8,
      fontSize: 11,
      color: T.muted,
      textAlign: 'center'
    }
  }, "Hors ligne : le fond de carte demande Internet, les points restent affich\xE9s.")), listDrinks && /*#__PURE__*/React.createElement(MapDrinksSheet, {
    drinks: listDrinks,
    onClose: () => setListDrinks(null)
  }));
}
Object.assign(window, {
  MapSection,
  groupDrinksForMap
});