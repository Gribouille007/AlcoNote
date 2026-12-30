/* AUTO-GENERATED from proto/data.jsx — do not edit by hand. */
// data.jsx — real data adapter (wraps the legacy IndexedDB layer in
// `js/database.js`). The proto components were originally fed by a static
// mock; here we expose React-friendly hooks that load from the real DB and
// re-render on writes.

// Canonical rating key — the single source of truth for associating a
// rating with a drink. Ratings live in the `drinkRatings` table keyed by
// name; normalizing (trim + lowercase) matches the name component of the
// `buildFamilies` grouping key so a family and its rating always align,
// and "Pilsner" / "pilsner" / "Pilsner " can never drift into separate,
// out-of-sync ratings. EVERY read and write of a rating goes through this.
function ratingKey(name) {
  return String(name == null ? '' : name).trim().toLowerCase();
}

// Bus -- listeners are notified when DB writes happen so any component can
// re-fetch. Each `bump(channel)` carries an optional channel name
// (`drinks` / `ratings` / `categories` / `settings`); subscribers may
// filter by channel via `useDataVersion(['drinks'])`. Calling `bump()`
// without a channel fans out to everyone (used by `clearAllData` and
// any legacy caller). Components should call `dataBus.bump(channel)`
// after writes; the channels prevent a rating write from forcing
// every drinks/categories/settings provider to re-fetch.
const dataBus = (() => {
  const subs = new Set();
  return {
    sub(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    bump(channel) {
      subs.forEach(fn => {
        try {
          fn(channel);
        } catch (e) {}
      });
    }
  };
})();
function useDataVersion(channels) {
  const [v, setV] = React.useState(0);
  React.useEffect(() => dataBus.sub(ch => {
    // Channel-less bumps (clearAllData, legacy callers) fan out to
    // everyone. A subscriber with no `channels` arg also accepts all.
    if (channels && ch && !channels.includes(ch)) return;
    setV(x => x + 1);
  }), [channels && channels.join(',')]);
  return v;
}

// ── Wait for DB ──
async function waitForDb() {
  let tries = 0;
  while (!window.dbManager && tries < 80) {
    await new Promise(r => setTimeout(r, 50));
    tries++;
  }
  return window.dbManager;
}

// Plus AUCUNE catégorie créée d'office : un nouvel utilisateur part d'une
// grille vide et crée les siennes (« Nouvelle catégorie », ou à la volée
// depuis l'ajout d'une boisson). L'ancien seed des 5 catégories par défaut
// (gardé par le setting `cat._initialized`) imposait une organisation que
// chacun devait ensuite défaire. Les bases existantes ne sont pas touchées.

// ── Contexts for hoisted data ────────────────────────────────────
// App-level providers fetch once per dataBus.bump and broadcast to
// every child. Each `useX()` hook just reads its context — no per-
// consumer DB round-trip. Without an outer provider the default value
// is returned (empty list / empty map), which only matters during the
// transient ReactDOM bootstrap before <App/> commits.
// `drinks` : les boissons qui COMPTENT (sessions, stats, taux) ; `all` : tout
// mon journal (familles, scan, boissons en cours). Elles ne diffèrent que par
// les boissons à 0 % décochées (UNCOUNTED_KEY).
const DrinksContext = React.createContext({
  drinks: [],
  all: [],
  loading: true
});
const RatingsContext = React.createContext({});
const CategoriesContext = React.createContext({
  categories: [],
  loading: true
});
const SettingsContext = React.createContext({});
// Families are derived from drinks + ratings — hoisted once at App
// level so HistoryTab / CategoriesTab / DrinkDetailSheet share the same
// memo instead of each rebuilding the grouping on every dataBus bump.
const FamiliesContext = React.createContext([]);
// Événements (repas, grignotage, vomi) triés par `at` croissant — lus par le
// moteur d'alcoolémie (repas) et l'Historique / les Stats (vomis).
const EventsContext = React.createContext({
  events: [],
  loading: true
});
// Compagnons de soirée (table `people`), triés par nom.
const PeopleContext = React.createContext({
  people: [],
  loading: true
});

// Channels each provider listens to. Hoisted to module scope so the
// useDataVersion dep `channels.join(',')` stays a stable string and
// the effect doesn't re-subscribe on every render.
const _CH_DRINKS = ['drinks'];
const _CH_RATINGS = ['ratings'];
// Categories react to direct writes AND to renames that cascade into
// the drinks table — `drinkCount` per category is recomputed there.
const _CH_CATEGORIES = ['categories', 'drinks'];
const _CH_SETTINGS = ['settings'];
const _CH_EVENTS = ['events'];
const _CH_PEOPLE = ['people'];
// Dedicated channel for category icon overrides. Used by
// CategoryIconsProvider — avoids re-fetching the entire settings table
// on every theme toggle or unrelated setting write.
const _CH_CAT_ICONS = ['cat-icons'];
// Dedicated channel for category color (hue) overrides, sibling of icons.
const _CH_CAT_COLORS = ['cat-colors'];
// Le provider d'apparence des catégories réagit aux deux canaux (icône +
// couleur) — un seul bump repeint la grille.
const _CH_CAT_APPEARANCE = ['cat-icons', 'cat-colors'];
// Settings-key prefix for id-based icon overrides: `cat.icon.id.<id>`.
const _ICON_ID_PREFIX = 'cat.icon.id.';
// Settings-key prefix for id-based color (hue 0-359) overrides.
const _COLOR_ID_PREFIX = 'cat.color.id.';

// Single DB fetch per relevant dataBus.bump. The four providers below
// each own one async load + one state cell; their children read via
// context. With per-channel subscriptions, a rating write no longer
// forces drinks/categories/settings to re-fetch — cuts the bump
// fan-out from 4 fetches to 1 in the common case.
function DrinksProvider({
  children
}) {
  const v = useDataVersion(_CH_DRINKS);
  const [state, setState] = React.useState({
    drinks: [],
    loading: true
  });
  React.useEffect(() => {
    let alive = true;
    (async () => {
      const db = await waitForDb();
      if (!db) return;
      const list = await db.getAllDrinks();
      if (alive) setState({
        drinks: list,
        loading: false
      });
    })();
    return () => {
      alive = false;
    };
  }, [v]);
  const uncounted = useSettings()[UNCOUNTED_KEY];
  const value = React.useMemo(() => ({
    drinks: countedDrinks(state.drinks, parseJsonList(uncounted)),
    all: state.drinks,
    loading: state.loading
  }), [state, uncounted]);
  return React.createElement(DrinksContext.Provider, {
    value
  }, children);
}
function RatingsProvider({
  children
}) {
  const v = useDataVersion(_CH_RATINGS);
  const [map, setMap] = React.useState({});
  React.useEffect(() => {
    let alive = true;
    (async () => {
      const db = await waitForDb();
      if (!db) return;
      // Clean up any legacy non-canonical rows once, then read. The fold
      // below also guarantees a consistent map even before the migration
      // has run (or if it failed) — readers never see drifted keys.
      await canonicalizeRatings();
      const all = await db.getAllRatings();
      if (!alive) return;
      const out = Object.create(null); // canonical key → rating
      const at = Object.create(null); // canonical key → updatedAt (ms) for tie-breaks
      for (const r of all) {
        const k = ratingKey(r.drinkName);
        const t = +r.updatedAt || 0;
        // Newest write wins; if timestamps are absent/equal keep the
        // larger rating so a real score never loses to a stray 0.
        if (out[k] == null || t > at[k] || t === at[k] && (r.rating || 0) > (out[k] || 0)) {
          out[k] = r.rating;
          at[k] = t;
        }
      }
      setMap(out);
    })();
    return () => {
      alive = false;
    };
  }, [v]);
  return React.createElement(RatingsContext.Provider, {
    value: map
  }, children);
}
function CategoriesProvider({
  children
}) {
  const v = useDataVersion(_CH_CATEGORIES);
  const [state, setState] = React.useState({
    categories: [],
    loading: true
  });
  React.useEffect(() => {
    let alive = true;
    (async () => {
      const db = await waitForDb();
      if (!db) return;
      // Normalise les noms hérités (NFC + trim, fusion des doublons) AVANT
      // la migration d'icônes, qui matche par nom canonique.
      await normalizeCategoryNamesOnce();
      await migrateCategoryIconsToId();
      const list = await db.getAllCategories();
      if (alive) setState({
        categories: list,
        loading: false
      });
    })();
    return () => {
      alive = false;
    };
  }, [v]);
  return React.createElement(CategoriesContext.Provider, {
    value: state
  }, children);
}
function SettingsProvider({
  children
}) {
  const v = useDataVersion(_CH_SETTINGS);
  const [s, setS] = React.useState({});
  React.useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const out = await loadSettings();
        if (alive) setS(out);
      } catch {/* lecture ratée : garder les réglages déjà chargés */}
    })();
    return () => {
      alive = false;
    };
  }, [v]);
  return React.createElement(SettingsContext.Provider, {
    value: s
  }, children);
}
function EventsProvider({
  children
}) {
  const v = useDataVersion(_CH_EVENTS);
  const [state, setState] = React.useState({
    events: [],
    loading: true
  });
  React.useEffect(() => {
    let alive = true;
    (async () => {
      const db = await waitForDb();
      if (!db || typeof db.getAllEvents !== 'function') return;
      const list = await db.getAllEvents();
      if (alive) setState({
        events: list,
        loading: false
      });
    })();
    return () => {
      alive = false;
    };
  }, [v]);
  return React.createElement(EventsContext.Provider, {
    value: state
  }, React.createElement(CalibrationProvider, null, children));
}
function useEvents() {
  return React.useContext(EventsContext);
}
function PeopleProvider({
  children
}) {
  const v = useDataVersion(_CH_PEOPLE);
  const [state, setState] = React.useState({
    people: [],
    loading: true
  });
  React.useEffect(() => {
    let alive = true;
    (async () => {
      const db = await waitForDb();
      if (!db || typeof db.getAllPeople !== 'function') return;
      const list = await db.getAllPeople();
      if (alive) setState({
        people: list,
        loading: false
      });
    })();
    return () => {
      alive = false;
    };
  }, [v]);
  return React.createElement(PeopleContext.Provider, {
    value: state
  }, children);
}
function usePeople() {
  return React.useContext(PeopleContext);
}

// Calibration de β (cahier v4 § 5) : mesures d'éthylotest croisées avec le
// journal, calculée UNE fois ici. { points, series, calibration } ; la vue
// d'un ami n'a que son β retenu ({ beta }), jamais ses mesures.
const CALIB_EMPTY = Object.freeze({
  points: [],
  series: [],
  calibration: null
});
const CalibrationContext = React.createContext(CALIB_EMPTY);
function CalibrationProvider({
  children
}) {
  const {
    all: drinks
  } = useDrinks(); // comme le β publié aux amis (_expectedProfile)
  const {
    events
  } = useEvents();
  const value = React.useMemo(() => events && events.some(e => e.type === 'breath') ? calibrationFromData(events, drinks) : CALIB_EMPTY, [events, drinks]);
  return React.createElement(CalibrationContext.Provider, {
    value
  }, children);
}
function useCalibration() {
  return React.useContext(CalibrationContext);
}

// Options du moteur d'alcoolémie de l'utilisateur (profil Watson + repas),
// mémoïsées : la même référence tant que profil et événements ne bougent pas.
// `meals` (fiche d'un ami) : repas reçus, comptés dans le taux, jamais affichés.
function useBacOpts() {
  const settings = useSettings();
  const {
    events: mine,
    meals
  } = useEvents();
  const events = meals || mine;
  const {
    calibration
  } = useCalibration();
  const beta = calibration ? calibration.beta : null;
  return React.useMemo(() => bacOptsFromSettings(settings, events, beta ? {
    beta
  } : null), [settings.userBirthDate, settings.userHeight, events, beta]);
}
function useCategories() {
  return React.useContext(CategoriesContext);
}
function useDrinks() {
  return React.useContext(DrinksContext);
}
function useRatings() {
  return React.useContext(RatingsContext);
}
function useFamilies() {
  return React.useContext(FamiliesContext);
}
// ── Family aggregation ───────────────────────────────────────────
// A "family" groups distinct drinks by (name + quantity + unit + alcohol).
// Each family carries a sorted entries list (newest first) and aggregate
// counts for the UI.
// Clé d'identité d'une famille : (nom + quantité + unité + degré), catégorie
// EXCLUE (déplacer une famille de catégorie garde la même clé). Source unique,
// partagée par buildFamilies / familyPriceKey / le prédicat sameFamily.
function familyKey(name, quantity, unit, alcohol) {
  return `${(name || '').trim().toLowerCase()}::${quantity}::${(unit || '').toLowerCase()}::${alcohol || 0}`;
}
function buildFamilies(drinks, ratings = {}, priceRefs = {}) {
  const map = new Map();
  for (const d of drinks) {
    const key = familyKey(d.name, d.quantity, d.unit, d.alcoholContent);
    if (!map.has(key)) {
      map.set(key, {
        id: 'fam::' + key,
        name: d.name,
        category: d.category || 'Autre',
        quantity: d.quantity,
        unit: d.unit,
        alcohol: d.alcoholContent || 0,
        rating: ratings[ratingKey(d.name)] || 0,
        // Prix de référence stocké (setting `price.ref.<clé>`) repris par le
        // « + » et « Ajouter à nouveau ». À défaut, on retombe (plus bas) sur
        // le prix de l'entrée la plus récente qui en porte un.
        referencePrice: priceRefs[key] != null ? priceRefs[key] : null,
        entries: []
      });
    }
    const f = map.get(key);
    f.entries.push({
      id: d.id,
      ts: `${d.date}T${d.time || '00:00'}`,
      place: drinkPlaceLabel(d),
      raw: d
    });
  }
  for (const f of map.values()) {
    f.entries.sort((a, b) => b.ts.localeCompare(a.ts));
    if (f.referencePrice == null) {
      // Fallback : la dernière entrée NON personnalisée qui porte un prix
      // (un prix perso ne doit pas devenir la référence implicite de la famille).
      const priced = f.entries.find(e => e.raw && e.raw.price != null && !e.raw.priceIsCustom);
      if (priced) f.referencePrice = priced.raw.price;
    }
  }
  return Array.from(map.values()).sort((a, b) => b.entries.length - a.entries.length);
}

// True quand un drink brut appartient à `family` : même tuple d'identité que la
// clé de `buildFamilies` (name + quantity + unit + abv, catégorie exclue).
// Source unique du prédicat, partagé par `updateFamily` et `deleteFamily`.
function sameFamily(drink, family) {
  return (drink.name || '').trim().toLowerCase() === (family.name || '').trim().toLowerCase() && drink.quantity === family.quantity && (drink.unit || '').toLowerCase() === (family.unit || '').toLowerCase() && (drink.alcoholContent || 0) === (family.alcohol || 0);
}

// Stats per category
function computeCategoryStats(categories, families) {
  // Index by canonical name so a drink whose category string differs only
  // by whitespace/accent-normalization folds into its real category row
  // instead of spawning a duplicate "synthetic" card. A genuinely unknown
  // category (no matching row) still gets a synthetic entry.
  const byKey = new Map();
  for (const c of categories) {
    byKey.set(canonicalCat(c.name), {
      id: c.id,
      name: c.name,
      families: 0,
      entries: 0
    });
  }
  for (const f of families) {
    const key = canonicalCat(f.category);
    if (!byKey.has(key)) {
      byKey.set(key, {
        id: 'cat-' + f.category,
        name: f.category,
        families: 0,
        entries: 0
      });
    }
    const e = byKey.get(key);
    e.families += 1;
    e.entries += f.entries.length;
  }
  return Array.from(byKey.values()).sort((a, b) => b.entries - a.entries);
}

// Une ligne par BOISSON (nom + catégorie) au lieu d'une par variante : les
// contenances (et degrés) d'un même nom deviennent les boutons d'ajout de la
// ligne. `families` est déjà filtré par l'appelant ; `keepOrder` garde l'ordre
// reçu (résultats de recherche triés par pertinence), sinon la plus bue d'abord.
// `favorites` (variantes épinglées) : la fiche s'ouvre sur celle-là.
function groupFamilies(families, {
  keepOrder = false,
  favorites = []
} = {}) {
  const map = new Map();
  for (const f of families || []) {
    const key = `${canonicalCat(f.name).toLowerCase()}::${canonicalCat(f.category)}`;
    if (!map.has(key)) map.set(key, {
      key,
      name: f.name,
      category: f.category,
      count: 0,
      variants: []
    });
    const g = map.get(key);
    g.count += f.entries.length;
    g.variants.push(f);
  }
  const groups = [...map.values()];
  for (const g of groups) {
    // Variante que la fiche ouvre en premier : l'épinglée, sinon la plus bue.
    const pinned = g.variants.filter(v => favorites.includes(v));
    g.main = (pinned.length ? pinned : g.variants).reduce((a, b) => b.entries.length > a.entries.length ? b : a);
    g.degrees = [...new Set(g.variants.map(v => v.alcohol || 0))].sort((a, b) => a - b);
    g.variants.sort((a, b) => toCl(a.quantity, a.unit) - toCl(b.quantity, b.unit) || (a.alcohol || 0) - (b.alcohol || 0));
  }
  return keepOrder ? groups : groups.sort((a, b) => b.count - a.count);
}

// Les AUTRES contenances de la même boisson (même ligne dans Catégories) qui
// suivent quand on la déplace ou, avec `newName`, quand on la renomme. Même nom à
// un autre degré = souvent une autre bière : elle garde alors son nom, sauf simple
// correction de majuscules (pour l'app, c'est toujours la même boisson).
function siblingFamilies(families, family, newName = family.name) {
  const g = groupFamilies(families).find(x => x.variants.some(v => v.id === family.id));
  if (!g) return [];
  const sameDrink = canonicalCat(newName).toLowerCase() === canonicalCat(family.name).toLowerCase();
  return g.variants.filter(v => v.id !== family.id && (sameDrink || v.alcohol === family.alcohol));
}

// « 25 cL », ou « 33 cL · 8° » quand le même nom existe à plusieurs degrés
// (deux boutons « 33 cL » seraient indiscernables).
function variantLabel(f, withDegree) {
  const size = `${fmtDecimal(f.quantity, 2)} ${f.unit}`;
  return withDegree ? `${size} · ${fmtDecimal(f.alcohol || 0)}°` : size;
}

// Flat entries list for History tab
function flattenEntries(families) {
  const out = [];
  for (const f of families) {
    for (const e of f.entries) {
      out.push({
        ...e,
        family: f
      });
    }
  }
  return out.sort((a, b) => b.ts.localeCompare(a.ts));
}
// ── Settings (weight, gender, theme) ──────────────────────────────
async function loadSettings() {
  const db = await waitForDb();
  if (!db) return {};
  return await db.getAllSettings();
}

// Réglage stocké en liste JSON → tableau ([] si absent ou illisible).
function parseJsonList(raw) {
  try {
    const v = JSON.parse(raw || '[]');
    return Array.isArray(v) ? v : [];
  } catch (e) {
    return [];
  }
}
async function saveSetting(key, value) {
  const db = await waitForDb();
  if (!db) return;
  await db.setSetting(key, value);
  dataBus.bump('settings');
}

// Langue au premier lancement de la 3.56 : l'app n'existait qu'en français,
// un journal déjà rempli sans réglage `lang` le reste, quelle que soit la
// langue du téléphone. Un nouvel utilisateur reçoit 'auto'. Le réglage
// écrit, la décision n'est jamais reprise.
async function initLangSetting() {
  const db = await waitForDb();
  if (!db) return;
  const s = await db.getAllSettings();
  if (s[LANG_SETTING_KEY]) return;
  const existing = (await db.db.drinks.count()) > 0; // lève si illisible, contrairement à getAllDrinks
  await saveSetting(LANG_SETTING_KEY, existing ? 'fr' : 'auto');
}

// ── Prix de référence par famille ─────────────────────────────────
// Le prix d'UNE entrée vit sur le drink (`drink.price`). Le prix de
// RÉFÉRENCE (repris par le « + » / « Ajouter à nouveau ») est stocké en
// settings sous `price.ref.<clé famille>` (clé = nom+qté+unité+degré, stable
// au changement de catégorie). `value == null` SUPPRIME la clé
// (setSetting(null), cf. convention « zéro perte »).
const PRICE_REF_PREFIX = 'price.ref.';
function familyPriceKey(family) {
  const abv = family.alcohol != null ? family.alcohol : family.alcoholContent;
  return PRICE_REF_PREFIX + familyKey(family.name, family.quantity, family.unit, abv);
}
// Extrait { clé famille → prix } depuis la map settings, pour la passer à
// buildFamilies (chaque famille reçoit alors son `referencePrice`).
function priceRefsFromSettings(settings) {
  const out = {};
  if (!settings) return out;
  for (const k in settings) {
    if (k.indexOf(PRICE_REF_PREFIX) === 0) {
      const v = Number(settings[k]);
      if (Number.isFinite(v)) out[k.slice(PRICE_REF_PREFIX.length)] = v;
    }
  }
  return out;
}
async function setReferencePrice(family, value) {
  const n = Number(value);
  const ok = value != null && value !== '' && Number.isFinite(n);
  await saveSetting(familyPriceKey(family), ok ? n : null);
}

// Contenance renommée avec sa boisson : son prix de référence ENREGISTRÉ et son
// épingle suivent (un prix déjà posé sur la nouvelle identité est gardé), et son
// « ne pas compter » (carryUncounted).
async function moveFamilyKeys(oldFamily, newLike) {
  const db = await waitForDb();
  const oldKey = familyPriceKey(oldFamily),
    newKey = familyPriceKey(newLike);
  if (!db || oldKey === newKey) return;
  const price = await db.getSetting(oldKey);
  if (price != null) {
    if ((await db.getSetting(newKey)) == null) await setReferencePrice(newLike, price);
    await saveSetting(oldKey, null);
  }
  await renameFavoriteFamily(oldFamily, newLike);
  await carryUncounted({
    name: oldFamily.name,
    alcoholContent: oldFamily.alcohol
  }, {
    name: newLike.name,
    alcoholContent: newLike.alcohol
  });
}

// ── Boissons à 0 % qui ne comptent pas ────────────────────────────
// Choix de la fiche (« Compter dans les stats et les sessions »), par NOM : il
// vaut pour toutes les contenances et les ajouts futurs. Setting = JSON array de
// `ratingKey`. Jamais une boisson alcoolisée : le taux serait sous-estimé.
const UNCOUNTED_KEY = 'stats.uncounted';
function isUncounted(drink, uncounted) {
  return !(Number(drink.alcoholContent) > 0) && uncounted.includes(ratingKey(drink.name));
}
// Rien d'exclu : même référence (clé du cache des sessions).
function countedDrinks(drinks, uncounted) {
  return uncounted.length ? drinks.filter(d => !isUncounted(d, uncounted)) : drinks;
}
async function setDrinkCounted(name, counted) {
  const db = await waitForDb();
  if (!db) throw new Error(t('baseDeDonneesIndisponible'));
  const key = ratingKey(name);
  const keys = parseJsonList(await db.getSetting(UNCOUNTED_KEY)).filter(k => k !== key);
  if (!counted) keys.push(key);
  await saveSetting(UNCOUNTED_KEY, keys.length ? JSON.stringify(keys) : null);
}
// Boisson (ou une seule entrée) renommée, AVANT de l'écrire : le « ne pas compter »
// suit le nouveau nom, sauf vers une boisson à 0 % existante, qui garde son choix.
async function carryUncounted(from, to) {
  const db = await waitForDb();
  if (!db) return;
  const key = [ratingKey(to.name)];
  if (isUncounted(from, parseJsonList(await db.getSetting(UNCOUNTED_KEY))) && isUncounted(to, key) && !(await db.db.drinks.toArray()).some(d => isUncounted(d, key))) {
    await setDrinkCounted(to.name, false);
  }
}

// ── Prix intelligent ──────────────────────────────────────────────
// Les familles homonymes (même nom, contenants différents — « différentes
// Jupiler ») partagent un prix AU LITRE : la première boisson tarifée impose
// le €/L, toute autre quantité est suggérée au prorata, arrondie au centime.
// Sélection de la source, par priorité :
//   1. même contenant (volume identique en cL) ET même degré → son prix de
//      référence TEL QUEL (pas de re-arrondi) ;
//   2. même contenant ; 3. même degré ; 4. n'importe quelle homonyme —
//   à rang égal, la famille tarifée la plus ANCIENNE gagne (« la première
//   boisson mise impose le prix par litre »).
// Retourne { price, perLiter, exact, source } ou null (aucune référence).
function suggestPriceForVolume(families, name, volCl, alcohol) {
  const key = (name || '').trim().toLowerCase();
  if (!key || !(volCl > 0)) return null;
  const cands = [];
  for (const f of families || []) {
    if ((f.name || '').trim().toLowerCase() !== key) continue;
    const ref = Number(f.referencePrice);
    if (f.referencePrice == null || !Number.isFinite(ref) || ref < 0) continue;
    const vol = toCl(f.quantity, f.unit);
    if (!(vol > 0)) continue;
    cands.push({
      f,
      vol,
      ref,
      // entries triées du plus récent au plus ancien → le dernier élément
      // est la première entrée jamais saisie pour cette famille.
      firstTs: f.entries && f.entries.length ? f.entries[f.entries.length - 1].ts : ''
    });
  }
  if (cands.length === 0) return null;
  const abv = alcohol == null ? null : alcohol || 0;
  const rank = c => {
    const exactVol = Math.abs(c.vol - volCl) < 1e-9;
    const sameAbv = abv == null || (c.f.alcohol || 0) === abv;
    return exactVol && sameAbv ? 0 : exactVol ? 1 : sameAbv ? 2 : 3;
  };
  cands.sort((a, b) => rank(a) - rank(b) || a.firstTs.localeCompare(b.firstTs));
  const src = cands[0];
  const exact = Math.abs(src.vol - volCl) < 1e-9;
  const perCl = src.ref / src.vol;
  const price = exact ? src.ref : Math.round(perCl * volCl * 100) / 100;
  if (!Number.isFinite(price)) return null;
  return {
    price,
    perLiter: Math.round(perCl * 100 * 100) / 100,
    exact,
    source: {
      name: src.f.name,
      quantity: src.f.quantity,
      unit: src.f.unit,
      referencePrice: src.ref
    }
  };
}
function useSettings() {
  return React.useContext(SettingsContext);
}

// « Terminer mes boissons moi-même » (Paramètres, actif par défaut). `false` :
// une boisson ajoutée est finie tout de suite (fin = début), rien à fermer.
const MANUAL_END_KEY = 'drinks.manualEnd';

// ── Favoris (variantes épinglées) ─────────────────────────────────
// L'utilisateur épingle une VARIANTE précise (« Jupiler 25 cL 5,2° ») depuis
// sa fiche ; elle apparaît en tête de l'onglet Catégories et s'ajoute en un
// tap. Stocké en setting Dexie `fav.families` (JSON array de `familyKey`,
// dans l'ordre d'épinglage) → suit l'export/import. Clé = identité de famille
// (catégorie EXCLUE) : déplacer une famille garde son épingle ; la renommer
// passe par `renameFavoriteFamily` (EditFamilySheet).
const FAVORITES_KEY = 'fav.families';
function _famKeyOf(f) {
  const abv = f.alcohol != null ? f.alcohol : f.alcoholContent;
  return familyKey(f.name, f.quantity, f.unit, abv);
}
// settings map → string[] (tolérant : JSON invalide / non-tableau → []).
function parseFavorites(settings) {
  const raw = settings ? settings[FAVORITES_KEY] : null;
  if (!raw) return [];
  let arr = raw;
  if (typeof raw === 'string') {
    try {
      arr = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(arr)) return [];
  return [...new Set(arr.filter(k => typeof k === 'string' && k))];
}
function isFavoriteFamily(favKeys, family) {
  return !!family && (favKeys || []).includes(_famKeyOf(family));
}
// Familles épinglées dans l'ordre d'épinglage ; une épingle dont la famille
// n'existe plus (toutes ses entrées supprimées) est ignorée sans être effacée
// (elle revient si la boisson est ré-ajoutée).
function resolveFavorites(families, favKeys) {
  const byKey = new Map((families || []).map(f => [_famKeyOf(f), f]));
  return (favKeys || []).map(k => byKey.get(k)).filter(Boolean);
}
async function _writeFavorites(keys) {
  await saveSetting(FAVORITES_KEY, keys.length ? JSON.stringify(keys) : null);
}
async function _readFavorites() {
  const db = await waitForDb();
  if (!db) throw new Error(t('baseDeDonneesIndisponible'));
  return parseFavorites({
    [FAVORITES_KEY]: await db.getSetting(FAVORITES_KEY)
  });
}
// Bascule l'épingle d'une variante ; renvoie le nouvel état (true = épinglée).
async function toggleFavoriteFamily(family) {
  const key = _famKeyOf(family);
  const keys = await _readFavorites();
  const on = !keys.includes(key);
  await _writeFavorites(on ? [...keys, key] : keys.filter(k => k !== key));
  return on;
}
// Renommage / changement de contenance d'une famille : l'épingle suit la
// nouvelle identité (même position), sans doublon.
async function renameFavoriteFamily(oldFamily, newLike) {
  const oldKey = _famKeyOf(oldFamily);
  const newKey = _famKeyOf(newLike);
  if (oldKey === newKey) return;
  const keys = await _readFavorites();
  if (!keys.includes(oldKey)) return;
  const next = [];
  for (const k of keys) {
    const v = k === oldKey ? newKey : k;
    if (!next.includes(v)) next.push(v);
  }
  await _writeFavorites(next);
}

// ── Noms de session ───────────────────────────────────────────────
// Une session (épisode BAC > 0, cf. computeBACSessions) n'a pas d'identité
// en base : elle est RECALCULÉE à chaque écriture et peut fusionner (boisson
// ajoutée entre deux soirées), se scinder (boisson supprimée) ou bouger
// (changement de poids). Son nom est donc accroché à SES BOISSONS : setting
// Dexie `session.names` = JSON { uid de boisson → nom }, écrit sur TOUTES les
// boissons de la session au renommage (suit l'export/import, comme les
// favoris). Résolution : le nom de la boisson la plus ANCIENNE qui en porte
// un — une fusion garde le nom de la session la plus ancienne, une scission
// laisse le nom aux deux morceaux, une boisson ajoutée hérite du nom de sa
// session. Purement local : jamais publié au groupe.
const SESSION_NAMES_KEY = 'session.names';
const SESSION_NAME_MAX = 60;
const _NO_SESSION_NAMES = new Map();
let _sessionNamesCache = {
  raw: null,
  map: _NO_SESSION_NAMES
};
// Clé d'une boisson : son uid stable (rétro-rempli en v5) ; repli sur l'id
// local pour une boisson qui n'en aurait pas.
function sessionDrinkKey(d) {
  if (!d) return null;
  if (d.uid) return d.uid;
  return d.id != null ? 'id:' + d.id : null;
}
// Nom saisi → forme stockée (espaces repliés, borné) ; '' = pas de nom.
function normalizeSessionName(name) {
  return String(name == null ? '' : name).replace(/\s+/g, ' ').trim().slice(0, SESSION_NAME_MAX);
}
// settings → Map clé de boisson → nom. Tolérant (JSON invalide → vide) et
// mémoïsé sur la chaîne brute : même référence tant que rien ne change
// (dépendance de useMemo stable d'un rendu à l'autre).
function parseSessionNames(settings) {
  const raw = settings ? settings[SESSION_NAMES_KEY] : null;
  if (!raw) return _NO_SESSION_NAMES;
  if (raw === _sessionNamesCache.raw) return _sessionNamesCache.map;
  let obj = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      obj = null;
    }
  }
  const map = new Map();
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    for (const [k, v] of Object.entries(obj)) {
      const n = normalizeSessionName(v);
      if (k && n) map.set(k, n);
    }
  }
  _sessionNamesCache = {
    raw,
    map
  };
  return map;
}
// Nom d'une session (null = sans nom) : celui de sa boisson la plus ancienne
// qui en porte un (session.drinks est chronologique).
function resolveSessionName(session, names) {
  if (!session || !names || names.size === 0) return null;
  for (const d of session.drinks || []) {
    const n = names.get(sessionDrinkKey(d));
    if (n) return n;
  }
  return null;
}
// Pur : objet { clé → nom } après (re)nommage de `session`. Retire d'abord
// le nom de TOUTES ses boissons (une session fusionnée porte parfois deux
// noms), puis pose le nouveau partout ; '' retire le nom.
function applySessionName(namesObj, session, name) {
  const next = {
    ...(namesObj || {})
  };
  const keys = (session && session.drinks ? session.drinks : []).map(sessionDrinkKey).filter(Boolean);
  for (const k of keys) delete next[k];
  const n = normalizeSessionName(name);
  if (n) for (const k of keys) next[k] = n;
  return next;
}
// Renomme une session (lecture fraîche du setting : jamais d'écrasement d'un
// renommage concurrent). Setting supprimé quand plus aucun nom ne reste.
async function setSessionName(session, name) {
  const db = await waitForDb();
  if (!db) throw new Error(t('dbIndisponible'));
  const current = parseSessionNames({
    [SESSION_NAMES_KEY]: await db.getSetting(SESSION_NAMES_KEY)
  });
  const next = applySessionName(Object.fromEntries(current), session, name);
  await saveSetting(SESSION_NAMES_KEY, Object.keys(next).length ? JSON.stringify(next) : null);
}
// Noms de MES sessions. Dans la vue d'un ami, SettingsContext porte son
// profil (sans noms) : ses sessions s'affichent donc par leur date.
function useSessionNames() {
  return parseSessionNames(useSettings());
}

// ── Catégorie par défaut du formulaire d'ajout ────────────────────
// « Dernière utilisée » : catégorie de la dernière boisson ENREGISTRÉE (plus
// grand id auto-incrémenté), si elle existe encore ; sinon la première de la
// liste. En soirée, c'est presque toujours la bonne.
function lastUsedCategory(drinks, categories) {
  const cats = categories || [];
  let last = null;
  for (const d of drinks || []) {
    if (d && d.id != null && (last == null || d.id > last.id)) last = d;
  }
  if (last) {
    const hit = cats.find(c => canonicalCat(c.name) === canonicalCat(last.category));
    if (hit) return hit.name;
  }
  return cats.length ? cats[0].name : '';
}

// ── Autocomplétion du nom (formulaire d'ajout) ────────────────────
// Variantes connues dont le nom correspond à la saisie : insensible à la
// casse ET aux accents ; les noms qui COMMENCENT par la saisie d'abord, puis
// ceux qui la contiennent ; à rang égal, la plus bue. `category` (optionnel)
// restreint aux familles de cette catégorie (ajout depuis une catégorie).
function _foldText(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
}
function suggestFamiliesForName(families, query, {
  category = null,
  limit = 5
} = {}) {
  const q = _foldText(query);
  if (!q) return [];
  const catKey = category ? canonicalCat(category) : null;
  const out = [];
  for (const f of families || []) {
    if (catKey && canonicalCat(f.category) !== catKey) continue;
    const n = _foldText(f.name);
    const pos = n.indexOf(q);
    if (pos < 0) continue;
    out.push({
      f,
      rank: pos === 0 ? 0 : 1
    });
  }
  out.sort((a, b) => a.rank - b.rank || (b.f.entries ? b.f.entries.length : 0) - (a.f.entries ? a.f.entries.length : 0) || _foldText(a.f.name).localeCompare(_foldText(b.f.name)) || (a.f.quantity || 0) - (b.f.quantity || 0));
  return out.slice(0, limit).map(x => x.f);
}

// ── Recherche tolérante (Catégories + Historique) ─────────────────
// Source UNIQUE de la recherche des listes : jamais de `.toLowerCase()
// .includes()` local dans un onglet. Règles :
//   • casse, accents (NFKD), ligatures (œ, æ, ß) ignorés ; « 5,2 » = « 5.2 » ;
//   • multi-mots : CHAQUE mot tapé doit correspondre à un mot de la fiche
//     (nom, catégorie, contenance, unité, degré — et lieu dans l'Historique),
//     dans n'importe quel ordre (« 50 jup » = « jupiler 50 ») ;
//   • mot EXACT (0) > début de mot (1) > contenu dans un mot (2, dès 2
//     lettres) > faute de frappe (3 + nb d'erreurs) ;
//   • fautes : 1 tolérée dès 4 lettres, 2 dès 8 (distance OSA : insertion,
//     suppression, substitution, inversion de deux lettres voisines), sur le
//     mot entier OU son début (« jupli » → « jupiler ») ;
//   • un nombre ne se compare qu'exactement ou en début (« 5 » trouve « 5.2 »
//     et « 50 », jamais « 25 ») et jamais en approché (25 ≠ 35) ;
//   • les CARACTÉRISTIQUES (contenance, unité, degré) ne se comparent
//     qu'exactement ou en début de mot dès 2 caractères — sinon le « c » de
//     « Histo C » trouverait toutes les boissons en « cl ».
const SEARCH_FUZZY_BASE = 3;
const SEARCH_FUZZY_MIN_LEN = 4; // 1 faute tolérée dès 4 lettres
const SEARCH_FUZZY_LONG_LEN = 8; // 2 fautes tolérées dès 8 lettres

function foldSearchText(s) {
  return String(s == null ? '' : s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/ß/g, 'ss').replace(/(\d),(?=\d)/g, '$1.');
}

// Mots repliés d'un texte libre (ponctuation = séparateur, « . » conservé
// DANS un nombre : « 5.2 »).
function searchTokens(s) {
  const out = [];
  for (const raw of foldSearchText(s).split(/[^\p{L}\p{N}.]+/u)) {
    const t = raw.replace(/^\.+|\.+$/g, '');
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

// Distance « optimal string alignment » BORNÉE : renvoie max + 1 dès qu'on
// sait dépasser `max` (sortie anticipée — la recherche l'appelle beaucoup).
function boundedEditDistance(a, b, max) {
  const m = a.length,
    n = b.length;
  if (Math.abs(m - n) > max) return max + 1;
  if (!m || !n) return Math.max(m, n);
  let prev2 = null,
    prev = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    const cur = new Array(n + 1);
    cur[0] = i;
    let rowMin = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, prev2[j - 2] + 1);
      }
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[n];
}

// Score d'UN mot tapé face à UN mot de la fiche (plus bas = meilleur ;
// Infinity = aucune correspondance). Cf. règles en tête de section.
function searchTokenScore(token, word) {
  if (word === token) return 0;
  if (word.startsWith(token)) return 1;
  if (/\d/.test(token)) return Infinity;
  if (token.length >= 2 && word.includes(token)) return 2;
  if (token.length < SEARCH_FUZZY_MIN_LEN || /\d/.test(word)) return Infinity;
  const max = token.length >= SEARCH_FUZZY_LONG_LEN ? 2 : 1;
  let best = boundedEditDistance(token, word, max);
  // Début de mot approché : la saisie est souvent un préfixe en cours de
  // frappe (« jupli » ≈ « jupil|er »).
  for (let L = Math.max(SEARCH_FUZZY_MIN_LEN, token.length - max); L <= token.length + max && L < word.length && best > 1; L++) {
    best = Math.min(best, boundedEditDistance(token, word.slice(0, L), max));
  }
  return best <= max ? SEARCH_FUZZY_BASE + best : Infinity;
}

// Score d'un mot tapé face à une CARACTÉRISTIQUE (contenance, unité, degré).
function searchSpecScore(token, word) {
  if (word === token) return 0;
  if ((token.length >= 2 || /\d/.test(token)) && word.startsWith(token)) return 1;
  return Infinity;
}

// Compile une requête → `match(textLists, specWords)` → { score, fuzzy } |
// null (null = un mot tapé ne correspond à rien ; `textLists` = tableaux de
// mots « texte » : nom, catégorie, lieu). `null` pour une requête vide.
// Les scores mot tapé × mot de fiche sont mémorisés : le vocabulaire d'un
// historique est petit (quelques centaines de mots) même sur des milliers
// d'entrées, donc chaque distance n'est calculée qu'une fois par requête.
function createSearcher(query) {
  const tokens = searchTokens(query);
  if (!tokens.length) return null;
  const memoText = tokens.map(() => new Map());
  const memoSpec = tokens.map(() => new Map());
  return function match(textLists, specWords) {
    let score = 0,
      fuzzy = false;
    for (let ti = 0; ti < tokens.length; ti++) {
      const t = tokens[ti];
      let best = Infinity;
      for (const list of textLists || []) {
        if (!list) continue;
        const m = memoText[ti];
        for (const w of list) {
          let s = m.get(w);
          if (s === undefined) {
            s = searchTokenScore(t, w);
            m.set(w, s);
          }
          if (s < best) best = s;
          if (best === 0) break;
        }
        if (best === 0) break;
      }
      if (best > 0 && specWords) {
        const m = memoSpec[ti];
        for (const w of specWords) {
          let s = m.get(w);
          if (s === undefined) {
            s = searchSpecScore(t, w);
            m.set(w, s);
          }
          if (s < best) best = s;
          if (best === 0) break;
        }
      }
      if (best === Infinity) return null;
      if (best >= SEARCH_FUZZY_BASE) fuzzy = true;
      score += best;
    }
    return {
      score,
      fuzzy
    };
  };
}

// Alias de recherche d'une catégorie connue (cahier v4 § 7) : sa clé
// française et ses alias anglais (CAT_ALIASES) — « beer » trouve les boissons
// de « Bière » et « bière » celles de « Beer ». '' pour une catégorie libre.
function categorySearchAliases(category) {
  const key = catDefaultKey(category);
  const names = Object.keys(CAT_ALIASES).filter(a => CAT_ALIASES[a] === key);
  return names.length ? [key, ...names].join(' ') : '';
}

// Mots cherchables d'une famille → { text: nom + catégorie, spec :
// contenance, unité, « 50cl », degré }. Mis en cache par OBJET famille :
// buildFamilies en recrée à chaque écriture, le cache s'invalide tout seul.
const _familyWordsCache = new WeakMap();
function familySearchWords(f) {
  let w = _familyWordsCache.get(f);
  if (!w) {
    const q = f.quantity != null ? String(f.quantity) : '';
    w = {
      text: searchTokens(`${f.name || ''} ${f.category || ''} ${categorySearchAliases(f.category)}`),
      spec: searchTokens([q, f.unit, q && f.unit ? q + f.unit : '', f.alcohol != null ? String(f.alcohol) : ''].join(' '))
    };
    _familyWordsCache.set(f, w);
  }
  return w;
}

// Familles correspondant à `query` (catégorie optionnelle, comparée
// canoniquement). → { exact, approx, active } : `exact` sans aucune faute,
// `approx` trouvées seulement en tolérant une faute ; chacune triée par
// pertinence puis dans l'ordre reçu (buildFamilies : la plus bue d'abord).
// Requête vide → toutes les familles (de la catégorie) dans `exact`.
function searchFamilies(families, query, {
  category = null
} = {}) {
  const catKey = category ? canonicalCat(category) : null;
  const base = catKey ? (families || []).filter(f => canonicalCat(f.category) === catKey) : families || [];
  const match = createSearcher(query);
  if (!match) return {
    exact: base,
    approx: [],
    active: false
  };
  const exact = [],
    approx = [];
  base.forEach((f, i) => {
    const w = familySearchWords(f);
    const r = match([w.text], w.spec);
    if (r) (r.fuzzy ? approx : exact).push({
      f,
      s: r.score,
      i
    });
  });
  const bySc = (a, b) => a.s - b.s || a.i - b.i;
  return {
    exact: exact.sort(bySc).map(x => x.f),
    approx: approx.sort(bySc).map(x => x.f),
    active: true
  };
}

// Entrées d'Historique filtrées (recherche sur la famille, sa catégorie ET le
// lieu). L'ordre chronologique reçu est conservé. Politique
// « exact d'abord » : dès qu'une entrée correspond sans faute, les entrées
// seulement approchées sont écartées (elles pollueraient une liste
// chronologique) ; sinon on renvoie les approchées avec `approx: true`.
// `extraWords(entry)` (optionnel) ajoute des mots cherchables par entrée —
// l'Historique y passe le NOM et les compagnons de la session de l'entrée
// (« anniv » → toute la session, « anniv jup » → ses Jupiler).
function filterHistoryEntries(entries, {
  query = '',
  extraWords = null
} = {}) {
  const match = createSearcher(query);
  const placeWords = new Map();
  const exact = [],
    approx = [];
  for (const e of entries || []) {
    if (!match) {
      exact.push(e);
      continue;
    }
    let pw = null;
    if (e.place) {
      pw = placeWords.get(e.place);
      if (!pw) {
        pw = searchTokens(e.place);
        placeWords.set(e.place, pw);
      }
    }
    const w = familySearchWords(e.family);
    const r = match([w.text, pw, extraWords ? extraWords(e) : null], w.spec);
    if (r) (r.fuzzy ? approx : exact).push(e);
  }
  if (exact.length || !approx.length) return {
    entries: exact,
    approx: false
  };
  return {
    entries: approx,
    approx: true
  };
}

// Regroupe des entrées (déjà triées, plus récente d'abord) par jour local
// « AAAA-MM-JJ » → [{ day, entries }] du plus récent au plus ancien.
function groupEntriesByDay(entries) {
  const byDay = new Map();
  for (const e of entries || []) {
    const day = e.ts.slice(0, 10);
    let g = byDay.get(day);
    if (!g) {
      g = {
        day,
        entries: []
      };
      byDay.set(day, g);
    }
    g.entries.push(e);
  }
  return Array.from(byDay.values()).sort((a, b) => b.day.localeCompare(a.day));
}

// ── Stabilité des références (Historique) ─────────────────────────
// buildFamilies recrée TOUS les objets à chaque écriture : sans ce filet,
// ajouter une boisson re-rendait chaque ligne montée de l'Historique (les
// JournalDay/EntryRow sont React.memo mais recevaient des objets neufs).
// On réutilise l'objet d'entrée précédent quand il est ÉGAL EN VALEUR sur
// tout ce que la ligne affiche ET ce que ses callbacks transmettent (famille
// dont prix de réf./note, drink brut entier) — une entrée réutilisée n'est
// donc jamais périmée.
// Égalité de valeur d'un drink brut (champs de premier niveau ; `location`
// et autres objets comparés par valeur). Pas de JSON.stringify de chaque
// entrée : sur 5 000 boissons, le coût se voyait à chaque ajout.
function _sameRaw(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) {
    const x = a[k],
      y = b[k];
    if (x === y) continue;
    if (x && y && typeof x === 'object' && typeof y === 'object') {
      if (JSON.stringify(x) !== JSON.stringify(y)) return false;
    } else if (!(Number.isNaN(x) && Number.isNaN(y))) return false;
  }
  return true;
}
// Une entrée précédente peut être réutilisée telle quelle ?
function sameHistoryEntry(p, e) {
  const a = p.family,
    b = e.family;
  return p.ts === e.ts && p.place === e.place && a.name === b.name && a.category === b.category && a.quantity === b.quantity && a.unit === b.unit && a.alcohol === b.alcohol && a.referencePrice === b.referencePrice && a.rating === b.rating && _sameRaw(p.raw, e.raw);
}
// → { entries, cache } : `cache` (Map id → entrée) est à repasser au
// prochain appel ; il ne garde que les entrées courantes.
function stabilizeEntries(entries, prevCache) {
  const cache = new Map();
  const out = (entries || []).map(e => {
    const prev = prevCache && prevCache.get(e.id);
    const keep = prev && sameHistoryEntry(prev, e) ? prev : e;
    cache.set(e.id, keep);
    return keep;
  });
  return {
    entries: out,
    cache
  };
}
// Réutilise un groupe de jour précédent (même référence) quand il contient
// exactement les mêmes objets d'entrée, dans le même ordre.
// → { groups, byDay } (byDay à repasser au prochain appel).
function stabilizeDayGroups(groups, prevByDay) {
  const byDay = new Map();
  const out = (groups || []).map(g => {
    const p = prevByDay && prevByDay.get(g.day);
    const same = p && p.entries.length === g.entries.length && p.entries.every((e, i) => e === g.entries[i]);
    const keep = same ? p : g;
    byDay.set(g.day, keep);
    return keep;
  });
  return {
    groups: out,
    byDay
  };
}

// ── Mutations ─────────────────────────────────────────────────────
// Each mutation bumps only the channels its write actually touches —
// providers subscribed to other channels won't refetch. updateDrink
// and friends bump 'drinks' (the row table) AND 'categories' when the
// category field changes, because the legacy DB layer recomputes
// `drinkCount` on the affected categories.
async function addDrink(payload) {
  const db = await waitForDb();
  if (!db) throw new Error(t('dbIndisponible'));
  const r = await db.addDrink(payload);
  dataBus.bump('drinks');
  // addDrink updates the target category's drinkCount.
  dataBus.bump('categories');
  return r;
}
async function updateDrink(id, updates) {
  const db = await waitForDb();
  if (!db) throw new Error(t('dbIndisponible'));
  const r = await db.updateDrink(id, updates);
  dataBus.bump('drinks');
  // Category drinkCount is recomputed when `category` changes; safest
  // to always bump (cheap) so the categories grid stays accurate.
  dataBus.bump('categories');
  return r;
}
async function deleteDrink(id) {
  const db = await waitForDb();
  if (!db) throw new Error(t('dbIndisponible'));
  const r = await db.deleteDrink(id);
  dataBus.bump('drinks');
  dataBus.bump('categories');
  return r;
}

// ── Événements ──
// Types affichés (libellé + icône). Ordre = celui du menu et des filtres.
const EVENT_TYPES = {
  snack: {
    get label() {
      return t('grignotage');
    },
    icon: Ic.meal
  },
  meal: {
    get label() {
      return t('repas');
    },
    icon: Ic.meal
  },
  vomit: {
    get label() {
      return t('vomi');
    },
    icon: Ic.vomit
  },
  breath: {
    get label() {
      return t('ethylotest');
    },
    icon: Ic.breath
  }
};

// Valeur d'une mesure dans l'unité de l'appareil (« 0,25 mg/L d’air »).
function fmtBreath(value, unit) {
  const v = Number(value);
  return Number.isFinite(v) ? `${fmtDecimal(v, 4)} ${breathUnitLabel(unit)}` : '—';
}
async function addEvent(payload) {
  const db = await waitForDb();
  if (!db) throw new Error(t('dbIndisponible'));
  const r = await db.addEvent(payload);
  dataBus.bump('events');
  return r;
}
async function updateEvent(id, updates) {
  const db = await waitForDb();
  if (!db) throw new Error(t('dbIndisponible'));
  const r = await db.updateEvent(id, updates);
  dataBus.bump('events');
  return r;
}

// Retourne la ligne supprimée (annulation : `addEvent(row)` garde son uid).
async function deleteEvent(id) {
  const db = await waitForDb();
  if (!db) throw new Error(t('dbIndisponible'));
  const r = await db.deleteEvent(id);
  dataBus.bump('events');
  return r;
}

// ── Compagnons ────────────────────────────────────────────────────
async function addPerson(payload) {
  const db = await waitForDb();
  if (!db) throw new Error(t('dbIndisponible'));
  const r = await db.addPerson(payload);
  dataBus.bump('people');
  return r;
}

// La personne liée à un ami du partage, créée au premier choix.
async function ensurePersonForFriend(member, people) {
  const hit = (people || []).find(p => p.friendAuthorId && p.friendAuthorId === member.userId);
  return hit || addPerson({
    name: member.displayName || t('ami'),
    friendAuthorId: member.userId
  });
}

// Supprime la personne et la retire de toutes les boissons.
async function deletePerson(id) {
  const db = await waitForDb();
  if (!db) throw new Error(t('dbIndisponible'));
  const r = await db.deletePerson(id);
  dataBus.bump('people');
  dataBus.bump('drinks');
  return r;
}

// Même liste de compagnons sur toutes les boissons d'une session.
async function setDrinksCompanions(drinkIds, uids) {
  const db = await waitForDb();
  if (!db) throw new Error(t('dbIndisponible'));
  await db.setDrinksCompanions(drinkIds, uids);
  dataBus.bump('drinks');
}

// Boisson en cours → finie à `endMs` (jamais avant son début).
async function finishDrink(drink, endMs = Date.now()) {
  const start = new Date(`${drink.date}T${drink.time}`).getTime();
  const end = Number.isFinite(start) ? Math.max(start, endMs) : endMs;
  return updateDrink(drink.id, {
    endedAt: new Date(end).toISOString()
  });
}

// Always writes under the canonical key so a rating set from any view
// (add / detail / edit-entry / edit-family) lands on the same row and
// stays in sync everywhere.
async function saveRating(drinkName, rating) {
  const db = await waitForDb();
  if (!db) return;
  await db.setRating(ratingKey(drinkName), rating);
  dataBus.bump('ratings');
}
// Après une édition : `name` peut être celui d'une boisson EXISTANTE, dont la
// note n'est remplacée que si l'utilisateur a touché le champ (≠ `initial`).
async function saveEditedRating(name, rating, initial, ratings) {
  const current = ratings[ratingKey(name)] || 0;
  if (rating !== current && (rating !== initial || !current)) await saveRating(name, rating);
}

// One-time cleanup of legacy rating rows stored under non-canonical
// names ("Pilsner" vs "pilsner " …). Folds duplicates to a single
// canonical row (freshest updatedAt wins, else the higher score), then
// drops the stragglers. Idempotent and best-effort — gated by both a
// module flag and a persisted setting, mirroring migrateCategoryIconsToId.
// Correctness does not depend on it (RatingsProvider folds on read); it
// just keeps the table clean.
let _ratingCanonDone = false;
let _ratingCanonPromise = null;
async function canonicalizeRatings() {
  if (_ratingCanonDone) return;
  if (_ratingCanonPromise) return _ratingCanonPromise;
  _ratingCanonPromise = (async () => {
    try {
      const db = await waitForDb();
      if (!db) return;
      if (await db.getSetting('rating._canonicalized')) {
        _ratingCanonDone = true;
        return;
      }
      // Lecture directe : getAllRatings rend [] si elle échoue, et la
      // migration serait marquée faite sans l'être.
      const all = await db.db.drinkRatings.toArray();
      const best = new Map(); // canonical key → { rating, at }
      for (const r of all) {
        const k = ratingKey(r.drinkName);
        const at = +r.updatedAt || 0;
        const cur = best.get(k);
        if (!cur || at > cur.at || at === cur.at && (r.rating || 0) > cur.rating) {
          best.set(k, {
            rating: r.rating,
            at
          });
        }
      }
      // Write the folded canonical rows FIRST, then drop the
      // non-canonical stragglers. Doing it in this order means a partial
      // failure (or the page closing mid-migration) can never lose a
      // rating: the canonical row is already persisted before its source
      // row is removed, and the flag stays unset so the next mount retries
      // the leftover deletes. Freshly-written canonical rows also carry a
      // newer updatedAt, so fold-on-read prefers them over any orphan.
      for (const [k, val] of best) {
        try {
          await db.setRating(k, val.rating);
        } catch (e) {}
      }
      for (const r of all) {
        if (r.drinkName !== ratingKey(r.drinkName)) {
          try {
            await db.deleteRating(r.drinkName);
          } catch (e) {}
        }
      }
      await db.setSetting('rating._canonicalized', true);
      _ratingCanonDone = true;
    } catch (e) {
      // best-effort; retry on next mount
    } finally {
      if (!_ratingCanonDone) _ratingCanonPromise = null;
    }
  })();
  return _ratingCanonPromise;
}
async function addCategory(name) {
  const db = await waitForDb();
  if (!db) return;
  const r = await db.addCategory({
    name
  });
  dataBus.bump('categories');
  return r;
}

// Garantit l'existence de la catégorie `name` (créée À LA DEMANDE, à
// l'enregistrement d'une boisson dont la catégorie a été nommée dans le
// formulaire) et rend son nom réel — l'existante si un nom équivalent
// (casse, composition des accents, espaces) existe déjà. Plus aucune catégorie n'est créée
// d'office (cf. CategoriesProvider).
async function ensureCategory(name) {
  const n = canonicalCat(String(name || ''));
  if (!n) throw new Error(t('choisissezUneCategorie'));
  const db = await waitForDb();
  if (!db) throw new Error(t('baseDeDonneesIndisponible'));
  // Doublon = même nom à la casse près (règle d'EditCategorySheet).
  const key = n.toLowerCase();
  const hit = (await db.getAllCategories()).find(c => canonicalCat(c.name).toLowerCase() === key);
  if (hit) return hit.name;
  await db.addCategory({
    name: n
  });
  dataBus.bump('categories');
  return n;
}
async function renameCategory(oldName, newName) {
  const db = await waitForDb();
  if (!db) throw new Error(t('baseDeDonneesIndisponible'));
  await db.renameCategory(oldName, newName);
  // Icon overrides are keyed by the immutable category id, so a rename
  // needs no icon migration: the id↔glyph mapping is untouched and the
  // grid repaints from the refreshed categories list (the icon provider
  // re-joins id→name on the 'categories' bump below).
  dataBus.bump('categories');
  dataBus.bump('drinks');
}
async function deleteCategory(id, options = {}) {
  const db = await waitForDb();
  if (!db) throw new Error(t('baseDeDonneesIndisponible'));
  // Resolve the category first — without it we can't fetch its drinks
  // or clean up its icon override. Refusing here surfaces stale ids
  // (e.g. the row vanished between the user opening the sheet and
  // tapping Delete) instead of pressing on with a half-broken delete.
  const cat = await db.getCategoryById(id);
  if (!cat) throw new Error(t('categorieIntrouvable'));

  // Use the real drinks count from the DB, not the cached drinkCount
  // on the category row — that counter can drift out of sync if drinks
  // were added through a legacy code path that skipped
  // updateCategoryDrinkCount. The EditCategorySheet shows the user the
  // count it read from the cache; we authoritatively re-check here so a
  // stale 0 doesn't let us call db.deleteCategory on a non-empty
  // category (which would throw "Impossible de supprimer une catégorie
  // qui contient des boissons").
  const drinksOfCat = await db.getDrinksByCategory(cat.name);
  if (drinksOfCat.length > 0) {
    if (!options.reassignTo) {
      throw new Error(t('cetteCategorieContientDesBoissons'));
    }
    for (const d of drinksOfCat) {
      await db.updateDrink(d.id, {
        category: options.reassignTo
      });
    }
    // Re-sync the cached counter so the legacy delete path sees zero.
    await db.updateCategoryDrinkCount(cat.name);
  }
  await db.deleteCategory(id);

  // Drop the id-keyed icon override. A future category reusing the same
  // name gets a fresh id, so it correctly does NOT inherit this glyph.
  await db.setSetting(`${_ICON_ID_PREFIX}${id}`, null);
  dataBus.bump('categories');
  if (drinksOfCat.length > 0) dataBus.bump('drinks');
  dataBus.bump('cat-icons');
}

// ── Category icon overrides ───────────────────────────────────────
// Custom glyphs are persisted as `cat.icon.<name>` settings. The
// CategoryIconsProvider below owns the in-memory map and broadcasts
// it via CategoryIconsContext — every <CategoryGlyph> reads from the
// context, so a single dataBus subscription refreshes every glyph in
// the tree without each instance owning its own subscription.
async function loadCategoryIcons() {
  const db = await waitForDb();
  if (!db) return {};
  const settings = await db.getAllSettings();
  const out = {};
  for (const [k, v] of Object.entries(settings)) {
    if (k.startsWith(_ICON_ID_PREFIX) && v) {
      const id = Number(k.slice(_ICON_ID_PREFIX.length));
      // `Number('')` is 0 (not NaN), so an empty/whitespace suffix would
      // otherwise claim category id 0. Dexie `++id` starts at 1, so only
      // accept a positive integer id.
      if (Number.isInteger(id) && id > 0) out[id] = v;
    }
  }
  return out;
}

// One-time migration of legacy name-keyed overrides (`cat.icon.<name>`)
// to the id-keyed format (`cat.icon.id.<id>`). Idempotent: gated by both
// a module flag and a persisted `cat._iconMigratedToId` setting, so it is
// a cheap no-op after the first successful run. Orphan legacy keys (whose
// name no longer matches any category) are dropped — they could never
// resolve under the old scheme either.
let _iconMigrateDone = false;
let _iconMigratePromise = null;
async function migrateCategoryIconsToId() {
  if (_iconMigrateDone) return;
  if (_iconMigratePromise) return _iconMigratePromise;
  _iconMigratePromise = (async () => {
    try {
      const db = await waitForDb();
      if (!db) return;
      if (await db.getSetting('cat._iconMigratedToId')) {
        _iconMigrateDone = true;
        return;
      }
      const settings = await db.getAllSettings();
      // Lecture directe : getAllCategories rend [] si elle échoue, et la boucle
      // ci-dessous effacerait toutes les anciennes icônes.
      const cats = await db.db.categories.toArray();
      const byCanon = new Map();
      for (const c of cats) byCanon.set(canonicalCat(c.name), c.id);
      // First legacy key wins deterministically if two names collapse to
      // the same id (e.g. "Bière" and "Bière ") — `claimed` guards against
      // a later one overwriting it.
      const claimed = new Set();
      for (const k of Object.keys(settings)) {
        if (!k.startsWith('cat.icon.') || k.startsWith(_ICON_ID_PREFIX)) continue;
        const glyph = settings[k];
        const id = byCanon.get(canonicalCat(k.slice('cat.icon.'.length)));
        if (id != null && glyph) {
          const idKey = `${_ICON_ID_PREFIX}${id}`;
          if (settings[idKey] == null && !claimed.has(id)) {
            await db.setSetting(idKey, glyph);
            claimed.add(id);
          }
        }
        await db.setSetting(k, null);
      }
      await db.setSetting('cat._iconMigratedToId', true);
      _iconMigrateDone = true;
    } catch (e) {
      // best-effort; retry on next mount
    } finally {
      if (!_iconMigrateDone) _iconMigratePromise = null;
    }
  })();
  return _iconMigratePromise;
}

// One-time : normalise les noms de catégorie (lignes + boissons) en forme
// canonique et fusionne les doublons via db.normalizeCategoryData() —
// snapshot + transaction côté DB (cf. js/database.js). Gatée par un setting
// pour ne pas re-scanner à chaque boot ; le flag n'est posé QUE si la
// normalisation a réussi (sinon retentée au prochain mount). Même schéma
// mémo/promesse que migrateCategoryIconsToId.
let _catNormDone = false;
let _catNormPromise = null;
async function normalizeCategoryNamesOnce() {
  if (_catNormDone) return;
  if (_catNormPromise) return _catNormPromise;
  _catNormPromise = (async () => {
    try {
      const db = await waitForDb();
      if (!db) return;
      if (await db.getSetting('cat._namesNormalized.v1')) {
        _catNormDone = true;
        return;
      }
      if (typeof db.normalizeCategoryData === 'function') {
        const res = await db.normalizeCategoryData();
        if (res && res.error) return; // réessaie au prochain mount
      }
      await db.setSetting('cat._namesNormalized.v1', true);
      _catNormDone = true;
    } catch (e) {
      // best-effort ; retentée au prochain mount
    } finally {
      if (!_catNormDone) _catNormPromise = null;
    }
  })();
  return _catNormPromise;
}

// Throws on any failure so the EditCategorySheet's catch block can
// surface a real error message instead of silently displaying "mis à
// jour" when the write never made it to disk. Three failure modes are
// covered: DB never initialized, Dexie returning falsy from setSetting
// (its current contract on quota / serialization errors), or anything
// else thrown up the stack.
async function setCategoryIcon(id, glyph) {
  const db = await waitForDb();
  if (!db) throw new Error(t('baseDeDonneesIndisponible'));
  if (id == null || id === '') throw new Error(t('categorieInvalide'));
  const ok = await db.setSetting(`${_ICON_ID_PREFIX}${id}`, glyph || null);
  if (ok === false) throw new Error(t('echecDeLaSauvegardeDe'));
  dataBus.bump('cat-icons');
}

// id → hue (0-359), persisté en `cat.color.id.<id>`. Miroir exact de
// loadCategoryIcons : même garde d'id positif, valeurs parsées en entier.
async function loadCategoryColors() {
  const db = await waitForDb();
  if (!db) return {};
  const settings = await db.getAllSettings();
  const out = {};
  for (const [k, v] of Object.entries(settings)) {
    if (k.startsWith(_COLOR_ID_PREFIX) && v != null && v !== '') {
      const id = Number(k.slice(_COLOR_ID_PREFIX.length));
      const hue = Number(v);
      if (Number.isInteger(id) && id > 0 && Number.isFinite(hue)) {
        out[id] = (Math.round(hue) % 360 + 360) % 360;
      }
    }
  }
  return out;
}

// Surcharge de teinte d'une catégorie (id-keyée, donc rename-safe comme les
// icônes). `hue == null` SUPPRIME la clé → retour à la teinte par défaut/hash
// (option « Auto »). Throw en cas d'échec d'écriture (même contrat que
// setCategoryIcon) pour que EditCategorySheet affiche une vraie erreur.
async function setCategoryColor(id, hue) {
  const db = await waitForDb();
  if (!db) throw new Error(t('baseDeDonneesIndisponible'));
  if (id == null || id === '') throw new Error(t('categorieInvalide'));
  const val = hue == null || !Number.isFinite(Number(hue)) ? null : String((Math.round(Number(hue)) % 360 + 360) % 360);
  const ok = await db.setSetting(`${_COLOR_ID_PREFIX}${id}`, val);
  if (ok === false) throw new Error(t('echecDeLaSauvegardeDe2'));
  dataBus.bump('cat-colors');
}

// Provider for category icon overrides. Seeds initial state from the
// optional one-shot global `window.__alcoCatIconsInitial` (populated
// by mountAlcoNote before the React mount, read exactly once at the
// useState initializer) so the first paint already shows custom
// glyphs — no flash of default icons. Subsequent updates come from
// the DB on every bump('cat-icons').
function CategoryIconsProvider({
  children
}) {
  const v = useDataVersion(_CH_CAT_APPEARANCE);
  const {
    categories
  } = useCategories();
  // id → glyph, persisted as `cat.icon.id.<id>`. Seeded once from the boot
  // preload (window.__alcoCatIconsInitial) to avoid a flash of default
  // glyphs, then refreshed from the DB on every dataBus.bump('cat-icons').
  const [idMap, setIdMap] = React.useState(() => {
    if (typeof window === 'undefined') return {};
    const seed = window.__alcoCatIconsInitial;
    return seed && typeof seed === 'object' ? seed : {};
  });
  // id → hue (0-359), persisted as `cat.color.id.<id>`. Same boot-preload
  // pattern so the first paint already shows custom hues (no flash).
  const [colorMap, setColorMap] = React.useState(() => {
    if (typeof window === 'undefined') return {};
    const seed = window.__alcoCatColorsInitial;
    return seed && typeof seed === 'object' ? seed : {};
  });
  React.useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [icons, colors] = await Promise.all([loadCategoryIcons(), loadCategoryColors()]);
        if (alive) {
          setIdMap(icons);
          setColorMap(colors);
        }
      } catch {/* lecture ratée : garder l'apparence déjà chargée */}
    })();
    return () => {
      alive = false;
    };
  }, [v]);
  // Join id→glyph with the live id→name list so <CategoryGlyph> keeps its
  // name-based API. Keyed by canonicalCat(name); recomputes whenever the
  // categories list changes (e.g. after a rename) — so renames repaint with
  // zero stored icon migration since the id↔glyph mapping never moves.
  const map = React.useMemo(() => {
    const out = {};
    for (const c of categories) {
      const g = idMap[c.id];
      if (g) out[canonicalCat(c.name)] = g;
    }
    return out;
  }, [idMap, categories]);
  // name → hue, joined the same way; consumed by EditCategorySheet to check
  // the current swatch. The actual card repaint goes through `CAT` (mutated below),
  // not this context.
  const colorByName = React.useMemo(() => {
    const out = {};
    for (const c of categories) {
      const hue = colorMap[c.id];
      if (hue != null) out[canonicalCat(c.name)] = hue;
    }
    return out;
  }, [colorMap, categories]);
  // Apply the hue overrides to the module `CAT` registry. `useMemo` runs
  // DURING render (before children paint) so the very first frame — seeded
  // from the boot preload — already shows custom hues without a flash.
  // applyCatHueOverrides is idempotent and resets to defaults first, so a
  // removed override falls back to the default/hash hue.
  React.useMemo(() => {
    applyCatHueOverrides(colorByName);
    return null;
  }, [colorByName]);
  return React.createElement(CategoryColorsContext.Provider, {
    value: colorByName
  }, React.createElement(CategoryIconsContext.Provider, {
    value: map
  }, children));
}

// Apply same updates to every drink that shares (name + qty + unit + abv).
// `siblings` (contenances choisies par l'appelant, cf. siblingFamilies) ne
// reçoivent que ce qui se partage : nom et catégorie. Sinon elle se couperait en deux lignes.
async function updateFamily(family, updates, siblings = []) {
  const db = await waitForDb();
  if (!db) return;
  const shared = {};
  for (const k of ['name', 'category']) if (updates[k] !== undefined) shared[k] = updates[k];
  await db.runDrinkBatch(async affected => {
    const all = await db.getAllDrinks();
    for (const d of all) {
      if (sameFamily(d, family)) await db.updateDrink(d.id, {
        ...updates
      }, affected);else if (siblings.some(s => sameFamily(d, s))) await db.updateDrink(d.id, {
        ...shared
      }, affected);
    }
  });
  dataBus.bump('drinks');
  // Category drinkCount may shift when `category` is part of `updates`.
  dataBus.bump('categories');
}

// Cascade un nouveau prix de référence sur les entrées de la famille qui sont
// AU PRIX DE RÉFÉRENCE (`!priceIsCustom`) — les prix personnalisés ne sont
// JAMAIS touchés. Utilisé par EditFamilySheet quand l'utilisateur choisit
// « appliquer aux boissons existantes » (inclut les entrées sans prix).
async function applyReferenceToFamily(family, value) {
  const db = await waitForDb();
  if (!db) return;
  const n = Number(value);
  const ok = value != null && value !== '' && Number.isFinite(n);
  await db.runDrinkBatch(async () => {
    const all = await db.getAllDrinks();
    for (const d of all) {
      if (sameFamily(d, family) && !d.priceIsCustom) await db.updateDrink(d.id, {
        price: ok ? n : null
      });
    }
  });
  dataBus.bump('drinks');
  dataBus.bump('categories');
}

// CONTRACT CHANGE (v3.5.0): now returns `{ count, snapshot }` instead of
// `Promise<number>` so callers can wire an undo path. Update every
// caller when modifying the shape — the legacy `js/app.js` does NOT
// invoke this function, only the proto layer does.
async function deleteFamily(family) {
  const db = await waitForDb();
  if (!db) throw new Error(t('dbIndisponible'));
  const snapshot = await db.deleteMatchingDrinks(d => sameFamily(d, family));
  dataBus.bump('drinks');
  dataBus.bump('categories');
  return {
    count: snapshot.length,
    snapshot
  };
}

// L’annulation conserve l’uid de partage, mais reçoit un nouvel id local.
async function restoreDrinks(drinks) {
  const db = await waitForDb();
  if (!db) throw new Error(t('dbIndisponible'));
  await db.runDrinkBatch(async affected => {
    for (const d of drinks) {
      const {
        id,
        createdAt,
        updatedAt,
        quantityInCL,
        ...payload
      } = d;
      await db.addDrink(payload, affected);
    }
  });
  dataBus.bump('drinks');
  dataBus.bump('categories');
}

// Single-drink delete that returns the original row, so callers can
// pass it straight to `restoreDrinks([row])` from the undo button.
// `getDrinkById` is read first to make the snapshot complete; if a
// concurrent writer already removed the row we surface a clear error
// instead of returning `undefined`.
async function deleteDrinkWithSnapshot(id) {
  const db = await waitForDb();
  if (!db) throw new Error(t('dbIndisponible'));
  const row = await db.getDrinkById(id);
  if (!row) throw new Error(t('boissonIntrouvable'));
  await db.deleteDrink(id);
  dataBus.bump('drinks');
  dataBus.bump('categories');
  return row;
}

// Wipe entire database (drinks, categories, settings). Caller is
// responsible for collecting an explicit user confirmation. The one-time
// migration memos are reset; no category is re-created (the grid starts
// empty, like a first launch). The icon Provider re-reads the empty
// settings table on the bump below.
async function clearAllData() {
  const db = await waitForDb();
  if (!db) throw new Error(t('dbIndisponible'));
  const r = await db.clearAllData();
  forgetLastPosition();
  _iconMigrateDone = false;
  _iconMigratePromise = null;
  _ratingCanonDone = false;
  _ratingCanonPromise = null;
  _catNormDone = false;
  _catNormPromise = null;
  dataBus.bump('cat-icons');
  dataBus.bump();
  return r;
}

// ── Géolocalisation ───────────────────────────────────────────────
// Capture optionnelle de la position au moment de l'ajout/édition d'une
// boisson, pour alimenter la carte des lieux (StatsTab › MapSection).
// L'objet renvoyé ({ latitude, longitude, accuracy, address, capturedAt })
// est stocké tel quel dans `drink.location`. Toute lecture de coordonnées
// ou de libellé passe par `getDrinkCoords` / `drinkPlaceLabel` ci-dessous —
// source unique, qui gère aussi l'ancien format à plat (drink.latitude/…).

// Coordonnées normalisées d'une boisson → { lat, lng } finis ou null.
// Gère le format imbriqué (drink.location.latitude/longitude) ET l'ancien
// format à plat (drink.latitude/longitude) sans accès non sûr.
function getDrinkCoords(d) {
  if (!d) return null;
  const loc = d.location || null;
  // Conversion stricte : Number('48.8abc') → NaN là où parseFloat acceptait
  // le préfixe ; null / '' / blancs → NaN aussi (Number(null) vaudrait 0).
  const num = v => v == null || String(v).trim() === '' ? NaN : Number(v);
  const lat = num(d.latitude != null ? d.latitude : loc ? loc.latitude : undefined);
  const lng = num(d.longitude != null ? d.longitude : loc ? loc.longitude : undefined);
  return Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180 ? {
    lat,
    lng
  } : null;
}

// Libellé de lieu lisible : libellé saisi (label/name) prioritaire, sinon
// l'adresse géocodée. null si la boisson n'a pas de lieu lisible.
function drinkPlaceLabel(d) {
  const loc = d && d.location;
  if (!loc) return null;
  return loc.label || loc.name || loc.address || null;
}
const GEO_CONSENT_KEY = 'alconote.geoConsent';
function getGeoConsent() {
  try {
    return localStorage.getItem(GEO_CONSENT_KEY) || null;
  } catch {
    return null;
  }
}
function forgetLastPosition() {
  _lastPosition = null;
  try {
    localStorage.removeItem(LAST_POS_KEY);
  } catch {}
}
function setGeoConsent(state) {
  if (state !== 'granted') forgetLastPosition();
  try {
    if (state) localStorage.setItem(GEO_CONSENT_KEY, state);else localStorage.removeItem(GEO_CONSENT_KEY);
  } catch {}
}

// État de la permission navigateur SANS déclencher d'invite (Permissions
// API). 'granted' | 'denied' | 'prompt' | 'unknown' (API absente — Safari
// iOS < 16). Sert à ne JAMAIS re-solliciter un utilisateur qui a déjà
// refusé au niveau navigateur, et à sauter le dialogue de consentement
// app quand la permission est déjà définitivement accordée.
async function geoPermissionState() {
  try {
    if (typeof navigator !== 'undefined' && navigator.permissions && navigator.permissions.query) {
      const st = await navigator.permissions.query({
        name: 'geolocation'
      });
      return st && st.state ? st.state : 'unknown';
    }
  } catch {}
  return 'unknown';
}

// Consentement applicatif demandé une seule fois (puis mémorisé), pour
// ne pas reposer la question à chaque ajout. La permission définitive
// reste gérée par l'invite native du navigateur, à l'acquisition.
// `_geoConsentPromise` déduplique deux ajouts rapprochés pour éviter
// d'empiler deux dialogues.
let _geoConsentPromise = null;
async function ensureGeoConsent() {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return false;
  // Permission navigateur déjà tranchée ? On s'aligne sans rien afficher :
  // refus navigateur = refus app (inutile de demander, l'acquisition
  // échouerait) ; accord navigateur = accord app (l'utilisateur a déjà
  // répondu OUI à l'invite système — ne pas re-demander en double).
  const perm = await geoPermissionState();
  if (perm === 'denied') {
    setGeoConsent('denied');
    return false;
  }
  if (perm === 'granted' && getGeoConsent() !== 'denied') {
    setGeoConsent('granted');
    return true;
  }
  const stored = getGeoConsent();
  if (stored === 'granted') return true;
  if (stored === 'denied') return false;
  if (_geoConsentPromise) return _geoConsentPromise;
  _geoConsentPromise = (async () => {
    const ok = await Confirm.ask({
      title: t('geolocaliserVosConsommations'),
      message: t('alconotePeutEnregistrerLeLieu'),
      confirmText: t('autoriser'),
      cancelText: t('nonMerci')
    });
    if (!ok) {
      setGeoConsent('denied');
      return false;
    }
    return true;
  })();
  try {
    return await _geoConsentPromise;
  } finally {
    _geoConsentPromise = null;
  }
}
function getPosition(timeout = 10000) {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      // maximumAge 5 min : plusieurs ajouts dans le même bar réutilisent le
      // fix GPS en cache (réponse instantanée, zéro nouvelle acquisition,
      // pas de spinner). Le GPS matériel fonctionne SANS réseau — seule
      // l'adresse (reverse-geocode) a besoin d'Internet, et elle est
      // rattrapée plus tard par backfillMissingAddresses.
      enableHighAccuracy: true,
      timeout,
      maximumAge: 300000
    });
  });
}

// Les coordonnées précises restent hors des caches HTTP et du SW.
async function reverseGeocode(lat, lng, timeout = 9000) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  let data;
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json'
      },
      signal: ctrl.signal,
      cache: 'no-store'
    });
    if (!res.ok) throw new Error('reverse geocode failed');
    data = await res.json();
  } finally {
    clearTimeout(timer);
  }
  const a = data.address || {};
  const parts = [];
  if (a.house_number && a.road) parts.push(`${a.house_number} ${a.road}`);else if (a.road) parts.push(a.road);
  const city = a.city || a.town || a.village || a.municipality;
  if (city) parts.push(city);
  return parts.join(', ') || data.display_name || null;
}

// Reverse-geocode borné dans le temps + 1 retry, ne jette jamais. Le timeout
// précédent (4 s) laissait trop souvent l'adresse à `null` sur réseau lent —
// d'où des boissons sans libellé. On laisse plus de temps et on réessaie une
// fois ; on garde toujours les coordonnées même si le libellé n'arrive pas.
async function reverseGeocodeReliable(lat, lng, {
  timeout = 9000,
  retries = 1
} = {}) {
  for (let i = 0; i <= retries; i++) {
    try {
      const addr = await reverseGeocode(lat, lng, timeout);
      if (addr) return addr;
    } catch {}
    if (i < retries) await new Promise(r => setTimeout(r, 800));
  }
  return null;
}

// Dernière position GPS connue, pour ne pas perdre le lieu sur un timeout
// ponctuel d'un ajout rapide. Persistée en localStorage (forme minimale
// { lat, lng, accuracy, at }) pour survivre à un reload — un timeout GPS
// juste après la réouverture de l'app retombe ainsi sur le dernier fix
// plutôt que de perdre le lieu.
const LAST_POS_KEY = 'alconote.lastPos';
let _lastPosition = null;
function _loadLastPosition() {
  if (_lastPosition && Date.now() - _lastPosition.at < LAST_POS_MAX_AGE_MS) return _lastPosition;
  try {
    const raw = JSON.parse(localStorage.getItem(LAST_POS_KEY) || 'null');
    if (raw && Number.isFinite(raw.lat) && Number.isFinite(raw.lng) && Number.isFinite(raw.at) && raw.at <= Date.now() && Date.now() - raw.at < LAST_POS_MAX_AGE_MS) {
      _lastPosition = {
        at: raw.at,
        pos: {
          coords: {
            latitude: raw.lat,
            longitude: raw.lng,
            accuracy: raw.accuracy ?? null
          }
        }
      };
    }
  } catch {}
  if (!_lastPosition || Date.now() - _lastPosition.at >= LAST_POS_MAX_AGE_MS) forgetLastPosition();
  return _lastPosition;
}
function _saveLastPosition(pos) {
  _lastPosition = {
    pos,
    at: Date.now()
  };
  try {
    localStorage.setItem(LAST_POS_KEY, JSON.stringify({
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy ?? null,
      at: _lastPosition.at
    }));
  } catch {}
}

// Fenêtre de validité du repli « dernière position connue » (15 min : assez
// courte pour rester dans le même lieu, assez longue pour couvrir un GPS
// capricieux en intérieur).
const LAST_POS_MAX_AGE_MS = 15 * 60000;

// Acquiert la position courante pour l'attacher à une boisson. Retourne
// { latitude, longitude, accuracy, address } ou null (refus, indispo,
// timeout sans position de repli).
async function captureLocationForDrink() {
  try {
    if (!(await ensureGeoConsent())) return null;
    let pos;
    try {
      pos = await getPosition();
      _saveLastPosition(pos);
    } catch (e) {
      if (e && e.code === 1 /* PERMISSION_DENIED */) {
        setGeoConsent('denied');
        return null;
      }
      // Timeout / indispo ponctuel : repli sur la dernière position connue
      // (mémoire ou localStorage) plutôt que de perdre le lieu.
      const last = _loadLastPosition();
      if (last && Date.now() - last.at < LAST_POS_MAX_AGE_MS) pos = last.pos;else return null;
    }
    setGeoConsent('granted');
    const {
      latitude,
      longitude,
      accuracy
    } = pos.coords;
    // Hors-ligne : on garde TOUJOURS les coordonnées (le GPS marche sans
    // réseau) ; l'adresse est rattrapée plus tard par le backfill.
    const address = typeof navigator !== 'undefined' && navigator.onLine === false ? null : await reverseGeocodeReliable(latitude, longitude);
    return {
      latitude,
      longitude,
      accuracy: accuracy ?? null,
      address,
      capturedAt: Date.now()
    };
  } catch {
    return null;
  }
}

// Capture la position et l'attache à un drink DÉJÀ créé. Module-scope : la
// promesse n'est pas liée au cycle de vie d'un composant, donc elle aboutit
// même si la feuille d'ajout se ferme entre-temps. Utilisée par l'ajout via
// feuille ET l'ajout rapide (« + »).
async function attachLocationToDrink(drinkId, uid) {
  if (drinkId == null) return;
  try {
    const loc = await captureLocationForDrink();
    if (!loc) return;
    const db = await waitForDb();
    const drink = await db.getDrinkById(drinkId);
    if (uid == null) uid = drink?.uid;
    // Proximité entre amis (option) : seulement pour une boisson bue maintenant.
    if (drink && Date.now() - new Date(`${drink.date}T${drink.time}`) < 3600_000) shareEngine.reportPosition(loc);
    if (uid && (await db.updateLocationIfUnchanged(drinkId, uid, null, loc))) dataBus.bump('drinks');
  } catch {}
}

// Filet de sécurité « plus jamais d'adresse manquante » : complète en
// arrière-plan les adresses des boissons qui ont déjà des coordonnées mais
// pas de libellé (échec/timeout du reverse-geocode au moment de l'ajout).
// Espacé (~1.1 s) pour respecter la politique Nominatim, plafonné, et lancé
// une seule fois par session (idle au lancement). N'acquiert AUCUNE position
// GPS — il ne fait que rattraper le libellé de coordonnées déjà consenties.
let backfillRunning = false;
async function backfillMissingAddresses({
  cap = 25,
  spacingMs = 1100
} = {}) {
  if (backfillRunning) return;
  backfillRunning = true;
  try {
    if (getGeoConsent() === 'denied' || typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const db = await waitForDb();
    if (!db) return;
    const all = await db.getAllDrinks();
    const targets = [];
    for (const d of all) {
      const c = getDrinkCoords(d);
      const loc = d.location || null;
      if (c && loc && (loc.address == null || loc.address === '')) targets.push({
        d,
        c
      });
      if (targets.length >= cap) break;
    }
    let changed = false;
    for (const {
      d,
      c
    } of targets) {
      let address = null;
      try {
        address = await reverseGeocodeReliable(c.lat, c.lng, {
          timeout: 9000,
          retries: 0
        });
      } catch {}
      if (address) {
        const location = {
          ...d.location,
          latitude: c.lat,
          longitude: c.lng,
          address
        };
        if (await db.updateLocationIfUnchanged(d.id, d.uid, d.location, location)) changed = true;
      }
      await new Promise(r => setTimeout(r, spacingMs));
    }
    if (changed) dataBus.bump('drinks');
  } catch {
    // best-effort
  } finally {
    backfillRunning = false;
  }
}

// Retour du réseau → nouvelle passe de rattrapage : les coordonnées
// capturées hors-ligne reçoivent leur libellé dès que possible, sans
// attendre le prochain lancement de l'app.
if (typeof window !== 'undefined') {
  let onlineTimer;
  window.addEventListener('online', () => {
    clearTimeout(onlineTimer);
    onlineTimer = setTimeout(() => {
      try {
        backfillMissingAddresses();
      } catch {}
    }, 3000);
  });
}
Object.assign(window, {
  initLangSetting,
  categorySearchAliases,
  dataBus,
  waitForDb,
  useCategories,
  useDrinks,
  useRatings,
  useSettings,
  useFamilies,
  FamiliesContext,
  // Exposed so the friends feature can re-render the existing StatsTab for
  // another member by overriding these contexts with that member's shared
  // data (see proto/friends.jsx › FriendStatsView).
  DrinksContext,
  RatingsContext,
  SettingsContext,
  CategoriesContext,
  DrinksProvider,
  RatingsProvider,
  CategoriesProvider,
  SettingsProvider,
  EventsContext,
  EventsProvider,
  useEvents,
  useBacOpts,
  MANUAL_END_KEY,
  ensureGeoConsent,
  PeopleContext,
  PeopleProvider,
  usePeople,
  addPerson,
  ensurePersonForFriend,
  deletePerson,
  setDrinksCompanions,
  CalibrationContext,
  CalibrationProvider,
  useCalibration,
  CALIB_EMPTY,
  fmtBreath,
  EVENT_TYPES,
  addEvent,
  updateEvent,
  deleteEvent,
  finishDrink,
  CategoryIconsProvider,
  buildFamilies,
  sameFamily,
  computeCategoryStats,
  groupFamilies,
  siblingFamilies,
  variantLabel,
  flattenEntries,
  familyKey,
  familyPriceKey,
  priceRefsFromSettings,
  setReferencePrice,
  applyReferenceToFamily,
  suggestPriceForVolume,
  FAVORITES_KEY,
  parseFavorites,
  isFavoriteFamily,
  resolveFavorites,
  toggleFavoriteFamily,
  renameFavoriteFamily,
  moveFamilyKeys,
  UNCOUNTED_KEY,
  isUncounted,
  countedDrinks,
  setDrinkCounted,
  carryUncounted,
  SESSION_NAMES_KEY,
  SESSION_NAME_MAX,
  sessionDrinkKey,
  normalizeSessionName,
  parseSessionNames,
  resolveSessionName,
  applySessionName,
  setSessionName,
  useSessionNames,
  lastUsedCategory,
  suggestFamiliesForName,
  foldSearchText,
  searchTokens,
  boundedEditDistance,
  searchTokenScore,
  searchSpecScore,
  createSearcher,
  familySearchWords,
  searchFamilies,
  filterHistoryEntries,
  groupEntriesByDay,
  stabilizeEntries,
  stabilizeDayGroups,
  ratingKey,
  saveSetting,
  parseJsonList,
  addDrink,
  updateDrink,
  deleteDrink,
  deleteDrinkWithSnapshot,
  saveRating,
  saveEditedRating,
  addCategory,
  ensureCategory,
  renameCategory,
  deleteCategory,
  normalizeCategoryNamesOnce,
  updateFamily,
  deleteFamily,
  restoreDrinks,
  clearAllData,
  captureLocationForDrink,
  attachLocationToDrink,
  backfillMissingAddresses,
  getPosition,
  getDrinkCoords,
  drinkPlaceLabel,
  geoPermissionState,
  loadCategoryIcons,
  setCategoryIcon,
  migrateCategoryIconsToId,
  loadCategoryColors,
  setCategoryColor
});