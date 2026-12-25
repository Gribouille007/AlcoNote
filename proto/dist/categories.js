/* AUTO-GENERATED from proto/categories.jsx — do not edit by hand. */
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
// categories.jsx — Tab 1: Catégories (rail de filtres + liste des boissons)

function CategoriesTab({
  onOpenFamily,
  onDirectAdd,
  onAddInCategory,
  query,
  setQuery,
  openCat,
  setOpenCat
}) {
  const [editCat, setEditCat] = React.useState(null);
  const [creatingCat, setCreatingCat] = React.useState(false);
  const {
    categories,
    loading
  } = useCategories();
  // Families are built once at App root and broadcast via FamiliesContext
  // — no per-tab rebuild on every dataBus bump.
  const families = useFamilies();
  // Favoris (variantes épinglées depuis leur fiche) — setting `fav.families`.
  const settings = useSettings();
  const favorites = React.useMemo(() => resolveFavorites(families, parseFavorites(settings)), [families, settings]);
  // Icon overrides re-render <CategoryGlyph> via CategoryIconsContext
  // (provided at App root) — no need for this tab to subscribe.

  // If the open category was just deleted, drop back to « Toutes » so the
  // user isn't stranded inside an empty list for a missing cat.
  // IMPORTANT : la vérification ne court QUE quand une NOUVELLE liste de
  // catégories arrive (deps [categories] ; openCat/editCat lus via ref),
  // jamais quand openCat/editCat changent. Sinon, re-pointer le filtre
  // vers le nouveau nom pendant un rename (cf. onCatRenamed) éjecterait
  // aussitôt : le nouveau nom n'est pas encore dans la liste pas encore
  // rafraîchie.
  const openCatRef = React.useRef(openCat);
  openCatRef.current = openCat;
  const editCatRef = React.useRef(editCat);
  editCatRef.current = editCat;
  React.useEffect(() => {
    const o = openCatRef.current;
    if (o && categories.length > 0 && !categories.some(c => canonicalCat(c.name) === canonicalCat(o))) {
      // Compare à l'état courant : un tap arrivé avant cet effet a pu choisir
      // une autre catégorie, que la ref ne connaît pas encore.
      setOpenCat(cur => cur === o ? null : cur);
    }
  }, [categories, setOpenCat]);

  // A rename is NOT a delete: re-point the filter (and the edit sheet)
  // at the new name so the user stays inside the renamed category instead
  // of being kicked back to « Toutes » by the watcher effects above/below.
  // Called synchronously by EditCategorySheet right after renameCategory
  // succeeds — before the refreshed categories list lands.
  const onCatRenamed = React.useCallback((oldName, newName) => {
    setOpenCat(o => o && canonicalCat(o) === canonicalCat(oldName) ? newName : o);
    setEditCat(e => e && canonicalCat(e) === canonicalCat(oldName) ? newName : e);
  }, [setOpenCat]);

  // Same idea for the edit sheet — close it if the underlying category
  // vanished (deleted from elsewhere) so it doesn't operate on stale data.
  React.useEffect(() => {
    const e = editCatRef.current;
    if (e && categories.length > 0 && !categories.some(c => canonicalCat(c.name) === canonicalCat(e))) {
      setEditCat(cur => cur === e ? null : cur);
    }
  }, [categories]);
  const cats = React.useMemo(() => computeCategoryStats(categories, families), [categories, families]);

  // Frappe fluide : le champ suit la saisie immédiatement, les listes
  // filtrées suivent en priorité basse (interruptible par la touche suivante).
  const deferredQuery = React.useDeferredValue(query || '');
  const reducedMotion = useReducedMotion();

  // Recherche tolérante (cf. searchFamilies, data.jsx), une ligne par boisson.
  // Les approchés s'affichent en section à part dans « Toutes », et seulement
  // s'il n'y a aucun exact dans une catégorie.
  const {
    active,
    exact,
    approx
  } = React.useMemo(() => {
    const r = searchFamilies(families, deferredQuery, {
      category: openCat
    });
    return {
      active: r.active,
      exact: groupFamilies(r.exact, {
        keepOrder: r.active,
        favorites
      }),
      approx: groupFamilies(r.approx, {
        keepOrder: true,
        favorites
      })
    };
  }, [openCat, families, favorites, deferredQuery]);

  // Changer de catégorie vide la recherche : « dans Bière » n'a plus de sens
  // ailleurs (elle deviendrait une recherche fantôme).
  const pick = React.useCallback(name => {
    setOpenCat(name);
    setQuery('');
  }, [setOpenCat, setQuery]);
  const createCat = React.useCallback(() => setCreatingCat(true), []);
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      height: '100%'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '4px 18px 14px'
    }
  }, /*#__PURE__*/React.createElement(SearchInput, {
    value: query || '',
    onChange: setQuery,
    placeholder: openCat ? t('rechercherDans', {
      openCat: openCat
    }) : t('rechercherBoissonOuCategorie')
  })), cats.length > 0 && /*#__PURE__*/React.createElement(CategoryRail, {
    cats: cats,
    openCat: openCat,
    onPick: pick,
    onCreate: createCat
  }), /*#__PURE__*/React.createElement("div", {
    key: openCat || '',
    "data-tab-scroll": true,
    onAnimationEnd: e => {
      if (e.target === e.currentTarget) e.currentTarget.style.animation = 'none';
    },
    style: {
      flex: 1,
      minHeight: 0,
      overflow: 'auto',
      padding: '0 18px 22px',
      animation: reducedMotion ? undefined : `fade ${MOTION.base}ms ${MOTION.easeOut}`
    }
  }, cats.length === 0 ? !loading && /*#__PURE__*/React.createElement(EmptyList, {
    title: t('aucuneCategoriePourLeMoment'),
    text: t('creeLesTiennesCiDessous'),
    label: t('nouvelleCategorie'),
    ariaLabel: t('creerUneNouvelleCategorie'),
    onAction: createCat
  }) : active ? /*#__PURE__*/React.createElement(SearchResults, {
    category: openCat,
    query: deferredQuery.trim(),
    exact: exact,
    approx: approx,
    favorites: favorites,
    onOpen: onOpenFamily,
    onDirectAdd: onDirectAdd
  }) : openCat ? /*#__PURE__*/React.createElement(CategoryDrinks, {
    category: openCat,
    groups: exact,
    favorites: favorites,
    onOpen: onOpenFamily,
    onDirectAdd: onDirectAdd,
    onEditCat: setEditCat,
    onAddInCategory: onAddInCategory
  }) : /*#__PURE__*/React.createElement(AllDrinks, {
    groups: exact,
    favorites: favorites,
    onOpen: onOpenFamily,
    onDirectAdd: onDirectAdd,
    onAdd: onAddInCategory
  })), editCat && /*#__PURE__*/React.createElement(EditCategorySheet, {
    category: editCat,
    onClose: () => setEditCat(null),
    onRenamed: onCatRenamed
  }), creatingCat && /*#__PURE__*/React.createElement(EditCategorySheet, {
    mode: "create",
    onClose: () => setCreatingCat(false),
    onCreated: pick
  }));
}

// Rail de filtres : « Toutes », une vignette par catégorie (la plus bue
// d'abord), « Nouvelle ». Il reste affiché pendant qu'on parcourt une
// catégorie : passer de Bière à Vin prend un tap, sans page intermédiaire.
function CategoryRail({
  cats,
  openCat,
  onPick,
  onCreate
}) {
  const railRef = React.useRef(null);
  // Garde la vignette choisie visible (création, ouverture depuis ailleurs).
  React.useEffect(() => {
    const el = railRef.current && railRef.current.querySelector('[aria-pressed="true"]');
    if (el && el.scrollIntoView) el.scrollIntoView({
      block: 'nearest',
      inline: 'nearest'
    });
  }, [openCat, cats.length]);
  return /*#__PURE__*/React.createElement("nav", {
    ref: railRef,
    "aria-label": t('categories'),
    style: {
      flexShrink: 0,
      display: 'flex',
      gap: 6,
      padding: '2px 13px 14px',
      overflowX: 'auto',
      scrollbarWidth: 'none',
      borderBottom: `1px solid ${T.rule}`
    }
  }, /*#__PURE__*/React.createElement(RailTile, {
    label: t('toutes'),
    ariaLabel: t('toutesLesCategories'),
    selected: !openCat,
    color: T.ink,
    bg: T.surface2,
    onClick: () => onPick(null)
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.layers,
    size: 22
  })), cats.map(c => /*#__PURE__*/React.createElement(CategoryTile, {
    key: c.id || c.name,
    cat: c,
    onPick: onPick,
    selected: !!openCat && canonicalCat(openCat) === canonicalCat(c.name)
  })), /*#__PURE__*/React.createElement(RailTile, {
    label: t('nouvelle2'),
    ariaLabel: t('creerUneNouvelleCategorie'),
    dashed: true,
    color: T.ink2,
    onClick: onCreate
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.plus,
    size: 18
  })));
}
function RailTile({
  label,
  ariaLabel,
  selected,
  color,
  bg = 'transparent',
  dashed = false,
  onClick,
  children
}) {
  const press = usePressScale();
  return /*#__PURE__*/React.createElement("button", _extends({
    type: "button"
  }, press.handlers, {
    onClick: onClick,
    "aria-label": ariaLabel,
    "aria-pressed": dashed ? undefined : selected,
    style: {
      ...ghostButton,
      flex: '0 0 62px',
      minWidth: 0,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: 6,
      color: selected ? T.ink : T.ink2,
      ...press.style
    }
  }), /*#__PURE__*/React.createElement("span", {
    style: {
      width: 52,
      height: 52,
      boxSizing: 'border-box',
      borderRadius: 14,
      display: 'grid',
      placeItems: 'center',
      background: bg,
      color,
      border: dashed ? `1px dashed ${T.muted}` : `2px solid ${selected ? color : 'transparent'}`
    }
  }, children), /*#__PURE__*/React.createElement("span", {
    style: {
      maxWidth: 62,
      fontSize: 11,
      lineHeight: '14px',
      fontWeight: selected ? 600 : 400,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis'
    }
  }, label));
}
const CategoryTile = React.memo(function CategoryTile({
  cat,
  selected,
  onPick
}) {
  useTheme(); // repaint sur bascule de thème malgré React.memo (cf. shared.jsx)
  useLang(); // idem pour la langue (I18N muté en place)
  // Repaint garanti quand une teinte de catégorie change : le contexte
  // traverse React.memo (cf. useCatPalette, shared.jsx).
  useCatPalette();
  return /*#__PURE__*/React.createElement(RailTile, {
    label: cat.name,
    selected: selected,
    color: catColor(cat.name),
    bg: catBg(cat.name),
    ariaLabel: t('ouvrirLaCategorieEntreeType', {
      name: cat.name,
      entries: tn('nEntrees', cat.entries),
      families: tn('nTypes', cat.families)
    }),
    onClick: () => onPick(cat.name)
  }, /*#__PURE__*/React.createElement(CategoryGlyph, {
    name: cat.name,
    size: 24
  }));
});

// Boissons montrées d'emblée dans « Toutes » : le DOM de l'onglet est
// re-layouté à chaque retour dessus (cf. docs/ui.md § Onglets persistants).
const ALL_DRINKS_INITIAL = 30;

// « Toutes » : les favoris (dans l'ordre d'épinglage), puis les plus bues.
function AllDrinks({
  groups,
  favorites,
  onOpen,
  onDirectAdd,
  onAdd
}) {
  const [showAll, setShowAll] = React.useState(false);
  const {
    favs,
    others
  } = React.useMemo(() => {
    const favs = [...new Set(favorites.map(f => groups.find(g => g.variants.includes(f))))].filter(Boolean);
    return {
      favs,
      others: groups.filter(g => !favs.includes(g))
    };
  }, [groups, favorites]);
  if (!groups.length) {
    return /*#__PURE__*/React.createElement(EmptyList, {
      title: t('aucuneBoissonIci'),
      label: t('ajouterUneBoisson'),
      onAction: () => onAdd(null)
    });
  }
  const shown = showAll ? others : others.slice(0, ALL_DRINKS_INITIAL);
  return /*#__PURE__*/React.createElement(React.Fragment, null, favs.length > 0 && /*#__PURE__*/React.createElement(DrinkSection, {
    title: t('favoris'),
    groups: favs,
    showIcon: true,
    onOpen: onOpen,
    onDirectAdd: onDirectAdd
  }), others.length > 0 && /*#__PURE__*/React.createElement(DrinkSection, {
    title: t('lesPlusBues'),
    groups: shown,
    showIcon: true,
    onOpen: onOpen,
    onDirectAdd: onDirectAdd
  }), others.length > ALL_DRINKS_INITIAL && /*#__PURE__*/React.createElement(MoreButton, {
    open: showAll,
    onToggle: setShowAll,
    label: t('voirTout', {
      total: others.length
    })
  }), favs.length === 0 && /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 12,
      lineHeight: 1.5,
      padding: '14px 2px 0'
    }
  }, t('epingleTesBoissonsHabituellesAvec')));
}
function CategoryDrinks({
  category,
  groups,
  favorites,
  onOpen,
  onDirectAdd,
  onEditCat,
  onAddInCategory
}) {
  return /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      padding: '14px 0 4px'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("h2", {
    style: {
      margin: 0,
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontWeight: 400,
      fontSize: 22,
      lineHeight: 1.1,
      letterSpacing: -0.3,
      color: T.ink,
      wordBreak: 'break-word'
    }
  }, category), /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 4,
      fontSize: 12,
      color: T.ink2
    }
  }, tn('nSortes', groups.length), " \xB7 ", tn('nVerres', groups.reduce((n, g) => n + g.count, 0)))), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onEditCat(category),
    "aria-label": t('modifierLaCategorie', {
      category
    }),
    style: {
      width: 40,
      height: 40,
      padding: 0,
      flexShrink: 0,
      borderRadius: 12,
      display: 'grid',
      placeItems: 'center',
      background: T.surface2,
      border: `1px solid ${T.rule}`,
      color: T.ink2,
      cursor: 'pointer',
      fontFamily: 'inherit'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.edit,
    size: 16
  }))), groups.length > 0 ? /*#__PURE__*/React.createElement(DrinkSection, {
    groups: groups,
    favorites: favorites,
    onOpen: onOpen,
    onDirectAdd: onDirectAdd
  }) :
  /*#__PURE__*/
  // Catégorie vide : on dit pourquoi et on propose l'action logique
  // (ajouter directement DANS cette catégorie).
  React.createElement(EmptyList, {
    title: t('aucuneBoissonIci'),
    text: t('lesBoissonsAjouteesDepuisCette', {
      category
    }),
    label: t('ajouterUneBoisson'),
    ariaLabel: t('ajouterUneBoissonDans', {
      category
    }),
    onAction: () => onAddInCategory(category)
  }));
}
function SearchResults({
  category,
  query,
  exact,
  approx,
  favorites,
  onOpen,
  onDirectAdd
}) {
  const rows = {
    favorites,
    showIcon: !category,
    onOpen,
    onDirectAdd
  };
  if (!exact.length && !approx.length) {
    return /*#__PURE__*/React.createElement("div", {
      style: {
        color: T.muted,
        fontSize: 13,
        padding: '40px 0',
        textAlign: 'center'
      }
    }, t('aucunResultatPour', {
      q: query
    }));
  }
  if (category && !exact.length) {
    return /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
      role: "status",
      style: {
        color: T.muted,
        fontSize: 12,
        fontFamily: fontSerif,
        fontStyle: 'italic',
        padding: '14px 2px 0'
      }
    }, t('aucuneCorrespondanceExacteResultatsA', {
      q: query
    })), /*#__PURE__*/React.createElement(DrinkSection, _extends({
      groups: approx
    }, rows)));
  }
  return /*#__PURE__*/React.createElement(React.Fragment, null, exact.length > 0 && /*#__PURE__*/React.createElement(DrinkSection, _extends({
    title: tn('nResultats', exact.length),
    groups: exact
  }, rows)), !category && approx.length > 0 && /*#__PURE__*/React.createElement(DrinkSection, _extends({
    title: t('resultatsApprochants'),
    groups: approx
  }, rows)));
}
function EmptyList({
  title,
  text,
  label,
  ariaLabel,
  onAction
}) {
  return /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '40px 0',
      textAlign: 'center'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: 18,
      color: T.ink,
      letterSpacing: -0.3,
      marginBottom: 6
    }
  }, title), text && /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 12,
      lineHeight: 1.6
    }
  }, text), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onAction,
    "aria-label": ariaLabel,
    style: {
      marginTop: 16,
      minHeight: 44,
      padding: '0 18px',
      borderRadius: 12,
      border: 'none',
      background: T.accent,
      color: T.accentInk,
      fontFamily: 'inherit',
      fontSize: 13,
      fontWeight: 600,
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      gap: 6
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.plus,
    size: 14
  }), ' ', label));
}

// `favorites` fourni ⇒ étoile sur les favoris (inutile sous le titre « Favoris »).
function DrinkSection({
  title,
  groups,
  favorites,
  showIcon = false,
  onOpen,
  onDirectAdd
}) {
  return /*#__PURE__*/React.createElement("section", {
    style: {
      paddingTop: title ? 10 : 14
    }
  }, title && /*#__PURE__*/React.createElement(SectionHead, null, title), /*#__PURE__*/React.createElement("div", {
    role: "list",
    "aria-label": title,
    style: {
      marginTop: title ? 4 : 0,
      borderRadius: 16,
      border: `1px solid ${T.rule}`,
      background: T.surface,
      overflow: 'hidden'
    }
  }, groups.map((g, i) => /*#__PURE__*/React.createElement(DrinkRow, {
    key: g.key,
    group: g,
    first: i === 0,
    showIcon: showIcon,
    fav: !!favorites && g.variants.some(v => favorites.includes(v)),
    onOpen: onOpen,
    onDirectAdd: onDirectAdd
  }))));
}

// Une boisson : à gauche le nom (→ fiche), à droite une pastille d'ajout par
// contenance, sur leur propre ligne quand elles sont nombreuses.
const DrinkRow = React.memo(function DrinkRow({
  group: g,
  first,
  showIcon,
  fav,
  onOpen,
  onDirectAdd
}) {
  useTheme(); // repaint sur bascule de thème malgré React.memo (cf. shared.jsx)
  useLang(); // idem pour la langue (I18N muté en place)
  useCatPalette(); // idem pour la teinte de la catégorie
  const press = usePressScale();
  const lo = g.degrees[0],
    hi = g.degrees[g.degrees.length - 1];
  const wide = g.variants.length > (lo === hi ? 2 : 1); // le degré allonge la pastille
  return /*#__PURE__*/React.createElement("div", {
    role: "listitem",
    style: {
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: '10px 12px',
      padding: '10px 10px 10px 14px',
      borderTop: first ? 'none' : `1px solid ${T.rule}`
    }
  }, /*#__PURE__*/React.createElement("button", _extends({
    type: "button"
  }, press.handlers, {
    onClick: () => onOpen(g.main),
    "aria-label": t('voirLesDetailsDe', {
      name: g.name
    }),
    style: {
      ...ghostButton,
      flex: '1 1 0',
      minWidth: 120,
      minHeight: 40,
      textAlign: 'left',
      display: 'flex',
      alignItems: 'center',
      gap: 12,
      ...press.style
    }
  }), showIcon && /*#__PURE__*/React.createElement("span", {
    style: {
      color: catColor(g.category),
      display: 'grid',
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(CategoryGlyph, {
    name: g.category,
    size: 22
  })), /*#__PURE__*/React.createElement("span", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 6
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 14.5,
      lineHeight: '19px',
      fontWeight: 500,
      letterSpacing: -0.2,
      color: T.ink,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis'
    }
  }, g.name), fav && /*#__PURE__*/React.createElement("span", {
    role: "img",
    "aria-label": t('favori'),
    style: {
      color: T.accent,
      display: 'grid',
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.star,
    size: 11
  }))), /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'block',
      marginTop: 2,
      fontFamily: fontNum,
      fontSize: 11,
      lineHeight: '15px',
      color: T.ink2
    }
  }, lo === hi ? fmtDecimal(lo) : `${fmtDecimal(lo)}–${fmtDecimal(hi)}`, "\xB0 \xB7 ", tn('nVerres', g.count)))), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      flexWrap: 'wrap',
      gap: 6,
      ...(wide ? {
        flex: '1 0 100%'
      } : {
        marginLeft: 'auto'
      })
    }
  }, g.variants.map(v => /*#__PURE__*/React.createElement(QuickAddButton, {
    key: v.id,
    text: variantLabel(v, g.degrees.length > 1),
    onAdd: () => onDirectAdd(v),
    label: t('ajouterANouveau', {
      name: v.name,
      quantity: v.quantity,
      unit: v.unit,
      alcohol: v.alcohol
    })
  }))));
});

// Teintes proposées pour une catégorie : douze, réparties sur le cercle (nom
// lu par les lecteurs d'écran : clé `teinte.<hue>`).
const CAT_HUES = [15, 35, 55, 80, 110, 145, 180, 210, 240, 270, 300, 340];
function EditCategorySheet({
  category,
  onClose,
  mode = 'edit',
  onRenamed,
  onCreated
}) {
  const isCreate = mode === 'create';
  const {
    categories
  } = useCategories();
  // Read overrides from the App-level CategoryIconsContext rather than
  // re-subscribing locally — keeps the sheet in sync with whatever the
  // grid is painting without a second DB round-trip on every bump.
  const icons = React.useContext(CategoryIconsContext);
  const colors = React.useContext(CategoryColorsContext);
  const [name, setName] = React.useState(isCreate ? '' : category);
  // `glyph` holds the user's *explicit* choice in this sheet. `null`
  // means "no explicit pick yet" (use whatever's currently persisted)
  // and a string means the user actively selected that tile — including
  // the `'__reset__'` sentinel which means "drop the override".
  const [glyph, setGlyphState] = React.useState(() => isCreate ? null : icons[canonicalCat(category)] || null);
  const userTouchedRef = React.useRef(false);
  const setGlyph = g => {
    userTouchedRef.current = true;
    setGlyphState(g);
  };
  // `hue` : choix explicite de teinte (0-359) dans ce sheet ; `null` = pas de
  // choix → couleur persistée / défaut (« Auto »). Même schéma touched que
  // l'icône : une saisie utilisateur n'est jamais écrasée par un refresh.
  const [hue, setHueState] = React.useState(() => {
    if (isCreate) return null;
    const h = colors[canonicalCat(category)];
    return h == null ? null : h;
  });
  const userTouchedColorRef = React.useRef(false);
  const setHue = h => {
    userTouchedColorRef.current = true;
    setHueState(h);
  };
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState('');
  // Re-entry guards — protect against double-tap on Save/Supprimer
  // before React has flipped `busy` and disabled the buttons.
  const savingRef = React.useRef(false);
  const removingRef = React.useRef(false);
  // Fermeture animée (sortie de sheet).
  const [closing, close] = useSheetClose(onClose);

  // Nom dont on dérive la teinte et l'icône par défaut (le nom tapé en
  // création, la catégorie en édition).
  const baseName = ((isCreate ? name : category) || '').trim() || 'Autre';
  // Même repli que <CategoryGlyph> quand il n'y a pas de surcharge.
  const defGlyph = GLYPH_OPTIONS.includes(catDefaultKey(baseName)) ? catDefaultKey(baseName) : 'Autre';
  const displayedGlyph = glyph && glyph !== '__reset__' ? glyph : defGlyph;

  // Keep the form in sync if the sheet is reused for a different
  // category (rare in current routing, but cheap to guard against).
  // Skipped in create mode — there is no source category to mirror.
  React.useEffect(() => {
    if (!isCreate) setName(category);
  }, [category, isCreate]);

  // Adopt the persisted override once it loads (or is updated elsewhere)
  // — but never overwrite a pick the user has already made in this sheet.
  React.useEffect(() => {
    if (isCreate) return;
    if (!userTouchedRef.current) setGlyphState(icons[canonicalCat(category)] || null);
  }, [icons, category, isCreate]);

  // Adopte la couleur persistée au chargement / si modifiée ailleurs — sans
  // jamais écraser un choix déjà fait dans ce sheet.
  React.useEffect(() => {
    if (isCreate) return;
    if (!userTouchedColorRef.current) {
      const h = colors[canonicalCat(category)];
      setHueState(h == null ? null : h);
    }
  }, [colors, category, isCreate]);

  // Use the category row's maintained `drinkCount` instead of fetching
  // every drink and filtering — `useDrinks()` would re-run on every
  // dataBus bump and is overkill when all we need is one tally.
  const catObj = React.useMemo(() => categories.find(c => canonicalCat(c.name) === canonicalCat(category)), [categories, category]);
  const drinksInCat = catObj?.drinkCount || 0;
  const save = async () => {
    if (savingRef.current) return;
    setErr('');
    const trimmed = (name || '').trim();
    if (!trimmed) {
      setErr(t('leNomNePeutPas'));
      return;
    }

    // ── Create mode: add a brand-new category (+ optional icon) ──────
    if (isCreate) {
      const dup = categories.some(c => canonicalCat(c.name).toLowerCase() === canonicalCat(trimmed).toLowerCase());
      if (dup) {
        setErr(t('uneCategorieAvecCeNom'));
        return;
      }
      savingRef.current = true;
      setBusy(true);
      try {
        const row = await addCategory(trimmed);
        const pick = glyph && glyph !== '__reset__' ? glyph : null;
        if (row && row.id != null && pick) await setCategoryIcon(row.id, pick);
        // Persiste la teinte choisie (le cas « Auto »/null = pas d'écriture).
        if (row && row.id != null && userTouchedColorRef.current && hue != null) {
          await setCategoryColor(row.id, hue);
        }
        Toast.show(t('categorieCreee', {
          trimmed: trimmed
        }));
        if (onCreated) onCreated(trimmed);
        onClose && onClose();
      } catch (e) {
        setErr(e && e.message ? e.message : t('erreurLorsDeLaCreation'));
      } finally {
        setBusy(false);
        savingRef.current = false;
      }
      return;
    }

    // ── Edit mode ────────────────────────────────────────────────────
    // Capture override existence BEFORE any mutation: a rename below bumps
    // the bus and the refreshed `icons` map gets re-keyed by the new name.
    const hadOverride = !!icons[canonicalCat(category)];
    const hadColorOverride = colors[canonicalCat(category)] != null;
    const userTouched = userTouchedRef.current;
    const userTouchedColor = userTouchedColorRef.current;
    const nameChanged = trimmed !== category;
    // If neither the name, the icon nor the color was touched, this is a
    // no-op save. Surfacing a toast in that case used to mislead users into
    // thinking something changed when nothing did.
    if (!nameChanged && !userTouched && !userTouchedColor) {
      onClose && onClose();
      return;
    }
    // Pre-validate a rename against existing names (NFC + case-insensitive)
    // BEFORE mutating, so a collision surfaces a clean message instead of a
    // raw DB throw mid-flight.
    if (nameChanged) {
      const dup = categories.some(c => canonicalCat(c.name).toLowerCase() === canonicalCat(trimmed).toLowerCase() && canonicalCat(c.name) !== canonicalCat(category));
      if (dup) {
        setErr(t('uneCategorieAvecCeNom'));
        return;
      }
    }
    savingRef.current = true;
    setBusy(true);
    try {
      // Ensure a real DB row backs this category before mutating. A
      // "synthetic" card (a drink referencing a category with no row) is
      // materialized under its CURRENT name so a rename can cascade to its
      // drinks and the icon has a stable id to hang on. Reached only when
      // something actually changed (guarded by the early-return above), so
      // we never create spurious empty categories.
      let row = catObj || null;
      if (!row) {
        try {
          row = await addCategory(category);
        } catch {}
        if (!row) {
          const db = await waitForDb();
          row = db ? await db.getCategoryByName((category || '').trim()) : null;
        }
      }
      let finalName = category;
      if (nameChanged) {
        // renameCategory cascades to drinks. If it throws we abort before
        // touching the icon; the sheet stays open with the error. Sans ligne
        // résolue on THROW : jamais de toast « mise à jour » sur un rename
        // silencieusement sauté (bug historique).
        if (!row) throw new Error(t('categorieIntrouvableFermeEtRouvre'));
        await renameCategory(row.name, trimmed);
        finalName = trimmed;
        // Let the parent re-point its name-keyed state (open category,
        // this sheet's own key) at the new name BEFORE the refreshed
        // categories list lands — otherwise its watcher effects treat the
        // rename as a delete and kick the user back to the grid.
        if (onRenamed) {
          try {
            onRenamed(category, trimmed);
          } catch {}
        }
      }
      if (userTouched) {
        // '__reset__' wipes the override so the category falls back to its
        // default glyph; otherwise persist the picked glyph by stable id.
        const next = glyph === '__reset__' ? null : glyph;
        // Skip the write when the user picked Reset on a category that had
        // no override to begin with — nothing to delete.
        if (next || glyph === '__reset__' && hadOverride) {
          if (!row) throw new Error(t('categorieIntrouvablePourEnregistrerL'));
          await setCategoryIcon(row.id, next);
        }
      }
      if (userTouchedColor) {
        // `hue === null` = « Auto » → supprime la surcharge (repli défaut).
        // Skip si Auto sur une catégorie sans surcharge (rien à supprimer).
        if (hue != null || hadColorOverride) {
          if (!row) throw new Error(t('categorieIntrouvablePourEnregistrerL2'));
          await setCategoryColor(row.id, hue);
        }
      }
      Toast.show(t('categorieMiseAJour', {
        finalName: finalName
      }));
      close();
    } catch (e) {
      setErr(e && e.message ? e.message : t('erreurLorsDeLEnregistrement'));
    } finally {
      setBusy(false);
      savingRef.current = false;
    }
  };
  const remove = async () => {
    if (removingRef.current) return;
    setErr('');
    // Resolve fresh from the current categories array on click instead
    // of caching at render — if the list re-fetched (e.g. concurrent
    // delete elsewhere), the row id we'd otherwise hand to the DB might
    // already be stale. If the cat really is gone, bail visibly instead
    // of silently no-op'ing.
    const fresh = categories.find(c => canonicalCat(c.name) === canonicalCat(category));
    if (!fresh) {
      setErr(t('categorieIntrouvableElleAPeut'));
      return;
    }
    // `catObj.drinkCount` is a cached counter on the row and can drift
    // (e.g. drinks added through a legacy code path that didn't call
    // updateCategoryDrinkCount). Querying the drinks table directly
    // gives the authoritative count and prevents the "deleteCategory
    // refuses non-empty" error that used to surface when the cache
    // said 0 but real drinks existed.
    let realCount = 0;
    try {
      const db = await waitForDb();
      if (!db) throw new Error(t('baseDeDonneesIndisponible'));
      const drinksOfCat = await db.getDrinksByCategory(category);
      realCount = drinksOfCat.length;
    } catch (e) {
      setErr(e && e.message ? e.message : t('impossibleDeLireLesBoissons'));
      return;
    }
    let reassignTo = null;
    if (realCount > 0) {
      const others = categories.filter(c => canonicalCat(c.name) !== canonicalCat(category));
      const fallback = others.find(c => canonicalCat(c.name) === canonicalCat('Autre')) || others[0];
      if (!fallback) {
        setErr(t('impossibleCreezDAbordUne'));
        return;
      }
      const ok = await Confirm.ask({
        title: t('supprimer2', {
          category: category
        }),
        message: tn('boissonSeraDeplaceeDansCette', realCount, {
          name: fallback.name
        }),
        confirmText: t('supprimer'),
        danger: true
      });
      if (!ok) return;
      reassignTo = fallback.name;
    } else {
      const ok = await Confirm.ask({
        title: t('supprimer2', {
          category: category
        }),
        message: t('cetteActionEstIrreversible'),
        confirmText: t('supprimer'),
        danger: true
      });
      if (!ok) return;
    }
    removingRef.current = true;
    setBusy(true);
    try {
      await deleteCategory(fresh.id, {
        reassignTo,
        name: category
      });
      Toast.show(t('categorieSupprimee'));
      close();
    } catch (e) {
      setErr(e && e.message ? e.message : t('erreurLorsDeLaSuppression'));
    } finally {
      setBusy(false);
      removingRef.current = false;
    }
  };
  const defHue = defaultCatHue(baseName);
  // Une teinte libre (ancien curseur) reste affichée et enregistrée telle
  // quelle tant qu'aucune pastille n'est choisie.
  const effHue = hue != null ? hue : defHue;
  const canReset = effHue !== defHue || displayedGlyph !== defGlyph;
  const reset = () => {
    setGlyph('__reset__');
    setHue(null);
  };
  // L/C représentatifs de la palette (catColor utilise les vrais c/l du
  // défaut après enregistrement ; ici on n'a besoin que d'un aperçu fidèle).
  const pL = T.isDark ? 72 : 52;
  const pC = 0.14;
  const tint = h => `oklch(${pL}% ${pC} ${h})`;
  const previewColor = tint(effHue);
  const previewBg = T.isDark ? `oklch(32% ${pC * 0.5} ${effHue})` : `oklch(94% ${pC * 0.25} ${effHue})`;
  const title = isCreate ? t('nouvelleCategorie') : t('personnaliser');
  const micro = {
    margin: 0,
    fontFamily: fontSans,
    fontSize: 10,
    lineHeight: '14px',
    fontWeight: 500,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: T.ink2
  };
  return /*#__PURE__*/React.createElement(SheetOverlay, {
    onClose: close,
    closing: closing,
    label: title
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.bg,
      borderRadius: '22px 22px 0 0',
      padding: '10px 18px calc(14px + env(safe-area-inset-bottom))',
      borderTop: `1px solid ${T.rule}`,
      borderLeft: `1px solid ${T.rule}`,
      borderRight: `1px solid ${T.rule}`,
      overflowX: 'hidden',
      overflowY: 'auto',
      maxHeight: '92dvh',
      display: 'flex',
      flexDirection: 'column',
      gap: 18
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: 12
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 42,
      height: 4,
      borderRadius: 99,
      background: T.rule
    }
  }), /*#__PURE__*/React.createElement("h2", {
    style: micro
  }, title)), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 14
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 64,
      height: 64,
      borderRadius: 16,
      flexShrink: 0,
      display: 'grid',
      placeItems: 'center',
      background: previewBg,
      color: previewColor
    }
  }, /*#__PURE__*/React.createElement(CategoryGlyph, {
    glyph: displayedGlyph,
    size: 32
  })), /*#__PURE__*/React.createElement("input", {
    value: name,
    onChange: e => setName(e.target.value),
    "aria-label": t('nomDeLaCategorie'),
    placeholder: t('nomDeLaCategorie'),
    style: {
      ...inputBaseStyle(),
      flex: 1,
      minWidth: 0,
      height: 48,
      padding: '0 14px',
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: 22,
      letterSpacing: -0.3
    }
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      height: 20,
      marginBottom: 6
    }
  }, /*#__PURE__*/React.createElement("h3", {
    style: micro
  }, t('couleur')), canReset && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: reset,
    style: {
      ...ghostButton,
      height: 40,
      padding: '0 2px',
      color: T.ink2,
      fontSize: 12,
      textDecoration: 'underline',
      textUnderlineOffset: 3
    }
  }, t('remettreParDefaut'))), /*#__PURE__*/React.createElement("div", {
    role: "radiogroup",
    "aria-label": t('couleur'),
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
      rowGap: 4,
      margin: '0 -8px'
    }
  }, CAT_HUES.map(h => {
    const on = h === effHue;
    return /*#__PURE__*/React.createElement("button", {
      key: h,
      type: "button",
      role: "radio",
      "aria-checked": on,
      "aria-label": t(`teinte.${h}`),
      onClick: () => setHue(h),
      style: {
        ...ghostButton,
        height: 46,
        display: 'grid',
        placeItems: 'center'
      }
    }, /*#__PURE__*/React.createElement("span", {
      style: {
        width: 38,
        height: 38,
        boxSizing: 'border-box',
        borderRadius: 99,
        display: 'grid',
        placeItems: 'center',
        border: `2px solid ${on ? T.ink : 'transparent'}`
      }
    }, /*#__PURE__*/React.createElement("span", {
      style: {
        width: 28,
        height: 28,
        borderRadius: 99,
        background: tint(h)
      }
    })));
  }))), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("h3", {
    style: {
      ...micro,
      marginBottom: 10
    }
  }, t('icone')), /*#__PURE__*/React.createElement("div", {
    role: "radiogroup",
    "aria-label": t('iconeDeCategorie'),
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
      gap: 8
    }
  }, GLYPH_OPTIONS.map(g => {
    const on = displayedGlyph === g;
    return /*#__PURE__*/React.createElement("button", {
      key: g,
      type: "button",
      role: "radio",
      "aria-checked": on,
      "aria-label": t('icone2', {
        g: g
      }),
      onClick: () => setGlyph(g),
      style: {
        height: 52,
        padding: 0,
        borderRadius: 12,
        display: 'grid',
        placeItems: 'center',
        background: on ? previewBg : T.surface2,
        color: on ? previewColor : T.ink2,
        border: `2px solid ${on ? previewColor : 'transparent'}`,
        cursor: 'pointer',
        fontFamily: 'inherit'
      }
    }, /*#__PURE__*/React.createElement(CategoryGlyph, {
      glyph: g,
      size: 24
    }));
  }))), err && /*#__PURE__*/React.createElement("div", {
    role: "alert",
    style: {
      color: T.accent2,
      background: T.dangerSoftBg,
      border: `1px solid ${T.dangerSoftBorder}`,
      padding: '8px 12px',
      borderRadius: 12,
      fontSize: 12
    }
  }, err), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      gap: 4
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: busy ? undefined : save,
    disabled: busy,
    style: {
      minHeight: 48,
      padding: 0,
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
  }, busy ? isCreate ? t('creation') : t('enregistrement') : isCreate ? t('creerLaCategorie') : t('enregistrer')), !isCreate && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: busy ? undefined : remove,
    disabled: busy,
    style: {
      ...ghostButton,
      minHeight: 44,
      textAlign: 'center',
      color: T.accent2,
      fontSize: 13,
      cursor: busy ? 'wait' : 'pointer',
      opacity: busy ? 0.5 : 1
    }
  }, t('supprimerLaCategorie')))));
}
Object.assign(window, {
  CategoriesTab,
  CategoryRail,
  CategoryTile,
  AllDrinks,
  CategoryDrinks,
  SearchResults,
  DrinkSection,
  DrinkRow,
  EditCategorySheet,
  CAT_HUES
});