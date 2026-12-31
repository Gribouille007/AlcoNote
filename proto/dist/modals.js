/* AUTO-GENERATED from proto/modals.jsx — do not edit by hand. */
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
// modals.jsx — Add drink, drink detail, settings drawer, scanner overlay

function _now() {
  const d = new Date();
  return {
    date: localDate(d),
    time: localTime(d)
  };
}

// `inputS` (input base style), `FieldGroup`, `NumberField`, `CategoryChips`,
// `UnitToggle` and `RatingField` now live in shared.jsx (loaded first) and are
// available as globals here — see docs/ui.md › Formulaires.

function ImpactStat({
  big,
  unit,
  accent
}) {
  return /*#__PURE__*/React.createElement("div", {
    style: {
      textAlign: 'center'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 22,
      color: accent ? T.accent : T.ink,
      letterSpacing: -0.3,
      lineHeight: 1
    }
  }, big), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 10,
      color: T.muted,
      marginTop: 4,
      letterSpacing: 0.3,
      textTransform: 'uppercase'
    }
  }, unit));
}

// Le zéro doit être explicite. Un résultat de scan incomplet reste à saisir.
function alcoholError(value) {
  if (!String(value ?? '').trim()) return t('indiqueLeDegreDAlcool');
  const n = parseDecimal(value);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? '' : t('degreDAlcoolInvalide0');
}

// `lockedCategory` : catégorie IMPOSÉE (« + » pressé depuis l'intérieur d'une
// catégorie) — le sélecteur est remplacé par une étiquette, la boisson y va
// d'office et l'autocomplétion ne propose que les boissons de cette catégorie.
// Sinon la catégorie par défaut est la DERNIÈRE UTILISÉE (lastUsedCategory).
// `endedAt` d'une nouvelle entrée (helper pur, testé). Sans heure de fin, la
// boisson est EN COURS (null) — sauf si elle a commencé il y a plus de
// DRINK_MAX_OPEN_H : saisie après coup, finie à son début (bolus). Une fin
// antérieure au début passe au lendemain (soirée à cheval sur minuit).
function drinkEndedAtFor(date, time, endTime, nowMs = Date.now()) {
  const start = new Date(`${date}T${time}`).getTime();
  if (!Number.isFinite(start)) return null;
  if (endTime == null) {
    return nowMs - start > DRINK_MAX_OPEN_H * 3600_000 ? new Date(start).toISOString() : null;
  }
  let end = new Date(`${date}T${endTime}`).getTime();
  if (!Number.isFinite(end)) end = start;
  // Un jour de calendrier, pas 24 h : la nuit du changement d'heure en a 23 ou 25.
  if (end < start) end = new Date(end).setDate(new Date(end).getDate() + 1);
  return new Date(end).toISOString();
}

// Fin d'une entrée dont on corrige le début sans toucher à la fin (helper pur,
// testé) : la durée ne change pas. Sinon un début passé après la fin voulait
// dire « finie le lendemain » : 23 h 30 de dégustation et un taux presque nul.
function shiftedEndedAt(raw, date, time) {
  const from = new Date(`${raw.date}T${raw.time}`).getTime(),
    to = new Date(`${date}T${time}`).getTime();
  if (!raw.endedAt || !Number.isFinite(from) || !Number.isFinite(to)) return raw.endedAt;
  return new Date(to + drinkEndTs(raw, from) - from).toISOString();
}
function AddDrinkSheet({
  open,
  prefill,
  startScan = false,
  lockedCategory = null,
  onClose
}) {
  const {
    categories
  } = useCategories();
  const {
    drinks,
    all
  } = useDrinks();
  const families = useFamilies();
  // Catégorie verrouillée affichée → teinte de catégorie (repaint palette).
  useCatPalette();
  // Autocomplétion du nom : visible pendant la frappe, masquée dès qu'une
  // suggestion est appliquée (ré-affichée à la frappe suivante).
  const [suggestOpen, setSuggestOpen] = React.useState(false);
  const [scan, setScan] = React.useState(false);
  const [barcode, setBarcode] = React.useState(null);
  // Enregistrer le Retour du scanner après celui du formulaire sous-jacent.
  React.useEffect(() => {
    if (startScan) setScan(true);
  }, [startScan]);
  const [name, setName] = React.useState('');
  const [cat, setCat] = React.useState('');
  const [qty, setQty] = React.useState('');
  const [unit, setUnit] = React.useState('cL');
  const [alc, setAlc] = React.useState('');
  const [date, setDate] = React.useState(() => _now().date);
  const [time, setTime] = React.useState(() => _now().time);
  // « Déjà finie » : saisie après coup avec une heure de fin. Sinon la boisson
  // est EN COURS (endedAt = null) jusqu'au bouton « Fini » du bandeau.
  // Option « Terminer mes boissons moi-même » coupée : finie à son début.
  const [already, setAlready] = React.useState(false);
  // `endEdit` null = fin pas touchée : elle suit le début (suggestDrinkEnd).
  const [endEdit, setEndTime] = React.useState(null);
  // `ratingTouched` : note choisie à la main, qu'une suggestion sans note garde.
  const [rating, setRating] = React.useState(0);
  const [ratingTouched, setRatingTouched] = React.useState(false);
  // Compagnons (uid de `people`) : repris de la boisson précédente tant que
  // la session est ouverte (cf. companionsCarryOver).
  const [companions, setCompanions] = React.useState([]);
  const companionsCommitRef = React.useRef(null);
  const settingsForBac = useSettings();
  const bacOptsForCarry = useBacOpts();
  const manualEnd = settingsForBac[MANUAL_END_KEY] !== false;
  // Prix de CETTE entrée (string, parsé au submit). `priceIsReference` coché ⇒
  // ce prix devient/maj le prix de référence de la famille (repris par le
  // « + »). Décoché ⇒ prix exceptionnel, la référence ne bouge pas.
  const [price, setPrice] = React.useState('');
  const [priceIsReference, setPriceIsReference] = React.useState(true);
  // Prix intelligent : tant que `priceAuto` est vrai, le champ Prix suit la
  // suggestion dérivée du €/L de la famille homonyme (suggestPriceForVolume) —
  // changer la quantité re-calcule le prix au prorata. La première saisie
  // MANUELLE dans le champ coupe l'auto pour le reste de la session de la
  // sheet (on n'écrase jamais un prix tapé par l'utilisateur).
  const [priceAuto, setPriceAuto] = React.useState(true);
  // `loc` = position attachée à la boisson (objet location | null). `locTouched`
  // distingue « non touché » (→ auto-capture non bloquante à l'ajout, comme
  // avant) de « choisi/retiré explicitement via le champ Lieu » (→ on respecte
  // ce choix et on saute l'auto-capture).
  const [loc, setLoc] = React.useState(null);
  const [locTouched, setLocTouched] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState('');
  // Synchronous re-entry guard: `busy` is applied a render later, so a fast
  // double-tap on Enregistrer would fire `submit` twice and create the same
  // drink twice before the button disables. Mirrors EditCategorySheet.
  const submittingRef = React.useRef(false);
  // Fermeture animée (sortie de sheet) — ré-armée à chaque ouverture.
  const [closing, close] = useSheetClose(onClose, open);

  // Reset on open / prefill changes.
  React.useEffect(() => {
    if (!open) return;
    const n = _now();
    setDate(n.date);
    setTime(n.time);
    setErr('');
    setBusy(false);
    setAlready(false);
    setEndTime(null);
    submittingRef.current = false;
    setLoc(null);
    setLocTouched(false);
    setBarcode(null);
    setPriceAuto(true);
    setRatingTouched(false);
    setSuggestOpen(false);
    {
      const {
        weight,
        gender
      } = widmarkParams(settingsForBac);
      setCompanions(companionsCarryOver(cachedBACSessions(drinks, weight, gender, bacOptsForCarry)));
    }
    if (prefill) {
      // NumberField state stays a string — coerce prefilled numbers so the
      // controlled input never flips number↔string mid-edit.
      setName(prefill.name || '');
      setCat(prefill.category || '');
      setQty(prefill.quantity != null ? String(prefill.quantity) : '');
      setUnit(prefill.unit || 'cL');
      setAlc(prefill.alcohol != null ? String(prefill.alcohol) : prefill.alcoholContent != null ? String(prefill.alcoholContent) : '');
      setRating(prefill.rating || 0);
      setPrice(prefill.referencePrice != null ? String(prefill.referencePrice) : '');
      setPriceIsReference(true);
    } else {
      setName('');
      setQty('');
      setUnit('cL');
      setAlc('');
      setRating(0);
      setCat(lockedCategory || '');
      setPrice('');
      setPriceIsReference(true);
    }
  }, [open, prefill, lockedCategory]);

  // Backfill the category from the loaded categories list as soon as it
  // becomes available (handles the case where the sheet opens before the
  // first useCategories() resolution). Only applied when the user has not
  // chosen one yet.
  React.useEffect(() => {
    if (!open || prefill) return;
    if (lockedCategory) {
      if (cat !== lockedCategory) setCat(lockedCategory);
      return;
    }
    if (!cat && categories.length > 0) setCat(lastUsedCategory(all, categories));
  }, [open, prefill, lockedCategory, categories, all, cat]);

  // Variantes connues correspondant au nom tapé (cf. suggestFamiliesForName).
  // Masquées quand la saisie désigne déjà exactement le formulaire courant.
  const nameSuggestions = React.useMemo(() => {
    if (!open || !suggestOpen) return [];
    const list = suggestFamiliesForName(families, name, {
      category: lockedCategory
    });
    const q = parseDecimal(qty),
      a = parseDecimal(alc);
    const same = f => (f.name || '').trim().toLowerCase() === name.trim().toLowerCase() && f.quantity === q && f.unit === unit && (f.alcohol || 0) === a;
    return list.length === 1 && same(list[0]) ? [] : list;
  }, [open, suggestOpen, families, name, lockedCategory, qty, unit, alc]);

  // Applique une variante connue : remplit tout (catégorie sauf si imposée,
  // contenance, degré, note) ; le prix repasse en auto → prix habituel exact.
  const applySuggestion = f => {
    setBarcode(null);
    setName(f.name || '');
    if (!lockedCategory && f.category) {
      const hit = categories.find(c => canonicalCat(c.name) === canonicalCat(f.category));
      setCat(hit ? hit.name : f.category);
    }
    setQty(f.quantity != null ? String(f.quantity) : '');
    setUnit(f.unit || 'cL');
    setAlc(f.alcohol != null ? String(f.alcohol) : '');
    if (f.rating || !ratingTouched) {
      setRating(f.rating || 0);
      setRatingTouched(false);
    }
    setPriceAuto(true);
    setSuggestOpen(false);
  };

  // Suggestion de prix au prorata du volume (cf. suggestPriceForVolume).
  // Recalculée à chaque frappe sur nom / quantité / unité / degré ; appliquée
  // au champ uniquement tant que `priceAuto` tient.
  const suggestion = React.useMemo(() => {
    const q = parseDecimal(qty) || 0;
    const a = alcoholError(alc) ? null : parseDecimal(alc);
    return suggestPriceForVolume(families, name, toCl(q, unit), a);
  }, [families, name, qty, unit, alc]);
  React.useEffect(() => {
    if (!open || !priceAuto) return;
    setPrice(suggestion ? String(suggestion.price) : '');
  }, [open, priceAuto, suggestion]);
  const proposedEnd = React.useMemo(() => already ? localTime(new Date(suggestDrinkEnd({
    date: date || _now().date,
    time: time || _now().time,
    category: cat
  }, all))) : '', [already, date, time, cat, all]);
  const endTime = endEdit != null ? endEdit : proposedEnd;
  if (!open) return null;

  // parseDecimal accepts a comma OR a dot (see shared.jsx) — `Number()`
  // returned NaN on "5,5" typed with a French keypad.
  const qtyNum = parseDecimal(qty) || 0;
  const alcNum = parseDecimal(alc);
  // Use the shared toCl so non-canonical units (e.g. "ml" coming from
  // a scanner result) are converted correctly instead of being treated
  // as cL by a local case-sensitive ternary.
  const volCl = toCl(qtyNum, unit);
  const submit = async () => {
    if (submittingRef.current) return;
    setErr('');
    if (!name.trim()) {
      setErr(t('leNomDeLaBoisson'));
      return;
    }
    if (!cat) {
      setErr(t('choisissezUneCategorie'));
      return;
    }
    if (!qtyNum || qtyNum <= 0) {
      setErr(t('quantiteInvalide'));
      return;
    }
    if (barcode && !Number.isFinite(parseDecimal(alc))) {
      setErr(t('verifieLeDegreSurL'));
      return;
    }
    const degreeError = alcoholError(alc);
    if (degreeError) {
      setErr(degreeError);
      return;
    }
    submittingRef.current = true;
    setBusy(true);
    try {
      // D'abord : un nom à préciser arrête tout avant la moindre écriture.
      const companionUids = await companionsCommitRef.current();
      const drinkName = name.trim();
      const priceNum = parseDecimal(price); // NaN si vide
      const hasPrice = Number.isFinite(priceNum);
      // Catégorie nommée dans le formulaire (« + Nouvelle », ou proposée par
      // le scan) : créée maintenant, au moment où l'utilisateur enregistre.
      const category = await ensureCategory(cat);
      // Note et prix AVANT la boisson : si leur écriture échoue, réessayer ne
      // crée pas de doublon.
      if (rating > 0) await saveRating(drinkName, rating);
      // « Prix habituel » coché + valide ⇒ (re)définit la référence de la
      // famille (reprise par le « + »). Décoché ⇒ entrée seule, réf. inchangée.
      if (priceIsReference && hasPrice) {
        await setReferencePrice({
          name: drinkName,
          quantity: qtyNum,
          unit,
          alcohol: alcNum
        }, priceNum);
      }
      const startDate = date || _now().date,
        startTime = time || _now().time;
      const endedAt = drinkEndedAtFor(startDate, startTime, already ? endTime || startTime : manualEnd ? null : startTime);
      const created = await addDrink({
        endedAt,
        name: drinkName,
        category,
        quantity: qtyNum,
        barcode,
        unit,
        alcoholContent: alcNum,
        // Les champs natifs date/heure peuvent être VIDÉS par l'utilisateur
        // ('' remonté par l'input) : on retombe sur l'instant courant plutôt
        // que d'écrire une date/heure fantôme (BAC et historique faussés).
        date: date || _now().date,
        time: time || _now().time,
        location: locTouched ? loc : null,
        price: hasPrice ? priceNum : null,
        // « Prix habituel » coché ⇒ au prix de référence (suit les cascades) ;
        // décoché ⇒ prix personnalisé (jamais écrasé par un changement de réf.).
        priceIsCustom: hasPrice && !priceIsReference,
        with: companionUids
      });
      Toast.show(endedAt === null ? t('enCours5', {
        drinkName: drinkName
      }) : t('ajoutee', {
        drinkName: drinkName
      }));
      close();
      // Géolocalisation fiable et non bloquante (centralisée dans data.jsx :
      // survit à la fermeture, reverse-geocode borné + retry). Un lieu
      // choisi/retiré explicitement (`locTouched`) est respecté.
      if (!locTouched && created && created.id != null) attachLocationToDrink(created.id, created.uid);
    } catch (e) {
      setErr(e && e.message ? e.message : t('erreurLorsDeLAjout'));
    } finally {
      setBusy(false);
      submittingRef.current = false;
    }
  };
  return /*#__PURE__*/React.createElement(SheetOverlay, {
    onClose: close,
    closing: closing,
    label: t('nouvelleBoisson')
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.bg,
      borderRadius: '22px 22px 0 0',
      padding: '10px 0 0',
      maxHeight: '92dvh',
      display: 'flex',
      flexDirection: 'column',
      borderTop: `1px solid ${T.rule}`,
      borderLeft: `1px solid ${T.rule}`,
      borderRight: `1px solid ${T.rule}`,
      overflowX: 'hidden'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      placeItems: 'center',
      padding: '6px 0 4px'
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
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '8px 18px 14px'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 30
    }
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 22,
      color: T.ink,
      letterSpacing: -0.3,
      fontStyle: 'italic'
    }
  }, t('nouvelleBoisson')), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    "aria-label": t('fermer'),
    style: {
      width: 30,
      height: 30,
      borderRadius: 99,
      background: T.surface2,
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
      overflowY: 'auto',
      overflowX: 'hidden',
      padding: '0 18px 20px',
      flex: 1
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setScan(true),
    "aria-label": t('scannerUnCodeBarres'),
    style: {
      ...ghostButton,
      width: '100%',
      textAlign: 'left',
      background: `linear-gradient(135deg, ${T.accentSoft}, ${T.surface})`,
      border: `1px solid ${T.rule}`,
      borderRadius: 16,
      padding: 16,
      display: 'flex',
      alignItems: 'center',
      gap: 14,
      cursor: 'pointer',
      marginBottom: 18,
      position: 'relative',
      overflow: 'hidden'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 48,
      height: 48,
      borderRadius: 14,
      background: T.accent,
      display: 'grid',
      placeItems: 'center',
      color: T.accentInk,
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.scan,
    size: 22
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 14,
      fontWeight: 500,
      letterSpacing: -0.1
    }
  }, t('scannerUnCodeBarres')), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 11.5,
      marginTop: 3,
      letterSpacing: 0.1
    }
  }, barcode ? t('codeAssocie') + barcode : t('cameraOuSaisieDuNumero'))), /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.chevR,
    size: 14,
    color: T.muted
  })), barcode && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setBarcode(null),
    style: {
      ...ghostButton,
      color: T.ink2,
      minHeight: 40,
      marginBottom: 8,
      fontSize: 13
    }
  }, t('detacherLeCodeBarres')), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('boisson2')
  }, /*#__PURE__*/React.createElement("input", {
    value: name,
    onChange: e => {
      setName(e.target.value);
      setSuggestOpen(true);
    },
    placeholder: t('exPilsnerUrquell'),
    "aria-label": t('boisson2'),
    autoComplete: "off",
    style: inputS()
  }), nameSuggestions.length > 0 && /*#__PURE__*/React.createElement("div", {
    role: "listbox",
    "aria-label": t('boissonsConnues'),
    style: {
      marginTop: 6,
      background: T.surface2,
      border: `1px solid ${T.rule}`,
      borderRadius: 12,
      overflow: 'hidden'
    }
  }, nameSuggestions.map((f, i) => /*#__PURE__*/React.createElement("button", {
    key: f.id,
    type: "button",
    role: "option",
    "aria-selected": false,
    onClick: () => applySuggestion(f),
    "aria-label": t('utiliser', {
      name: f.name,
      quantity: fmtDecimal(f.quantity, 2),
      unit: f.unit,
      alcohol: fmtDecimal(f.alcohol, 2)
    }),
    style: {
      ...ghostButton,
      width: '100%',
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      padding: '10px 12px',
      textAlign: 'left',
      borderBottom: i === nameSuggestions.length - 1 ? 'none' : `1px solid ${T.rule}`
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 28,
      height: 28,
      borderRadius: 8,
      background: catBg(f.category),
      display: 'grid',
      placeItems: 'center',
      color: catColor(f.category, 70),
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(CategoryGlyph, {
    name: f.category,
    size: 16
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 13.5,
      color: T.ink,
      fontWeight: 500,
      letterSpacing: -0.1,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis'
    }
  }, f.name), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 11,
      color: T.muted,
      marginTop: 2,
      fontFamily: fontNum
    }
  }, fmtDecimal(f.quantity, 2), " ", f.unit, " \xB7 ", fmtDecimal(f.alcohol, 2), "\xB0", f.referencePrice != null ? ` · ${fmtPrice(f.referencePrice)}` : '')), /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 10,
      color: T.muted,
      fontFamily: fontNum,
      flexShrink: 0
    }
  }, "\xD7", f.entries ? f.entries.length : 0))))), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('categorie')
  }, lockedCategory ?
  /*#__PURE__*/
  // Catégorie imposée (ajout depuis une catégorie) : étiquette fixe.
  React.createElement("div", {
    "aria-label": t('categorie2', {
      lockedCategory: lockedCategory
    }),
    style: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: 8,
      padding: '6px 12px 6px 6px',
      borderRadius: 10,
      background: T.surface2,
      border: `1px solid ${T.rule}`,
      color: T.ink,
      fontSize: 13
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      width: 24,
      height: 24,
      borderRadius: 7,
      background: catBg(lockedCategory),
      display: 'grid',
      placeItems: 'center',
      color: catColor(lockedCategory, 70)
    }
  }, /*#__PURE__*/React.createElement(CategoryGlyph, {
    name: lockedCategory,
    size: 14
  })), lockedCategory) : /*#__PURE__*/React.createElement(CategoryChips, {
    categories: categories,
    value: cat,
    onChange: setCat,
    allowCreate: true
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: '1.2fr 1fr',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('quantite')
  }, /*#__PURE__*/React.createElement(NumberField, {
    value: qty,
    onChange: setQty,
    ariaLabel: t('quantite')
  }))), /*#__PURE__*/React.createElement("div", {
    style: {
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('unite')
  }, /*#__PURE__*/React.createElement(UnitToggle, {
    value: unit,
    onChange: setUnit
  })))), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('degreDAlcool')
  }, /*#__PURE__*/React.createElement(NumberField, {
    value: alc,
    onChange: setAlc,
    step: "0.1",
    suffix: "%",
    placeholder: t('n0SiSansAlcool'),
    ariaLabel: t('degreDAlcool')
  })), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('prixOptionnel')
  }, /*#__PURE__*/React.createElement(NumberField, {
    value: price,
    onChange: v => {
      setPriceAuto(false);
      setPrice(v);
    },
    step: "0.1",
    suffix: "\u20AC",
    ariaLabel: t('prix')
  }), priceAuto && suggestion && price !== '' && /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 6,
      color: T.muted,
      fontSize: 11,
      lineHeight: 1.4,
      display: 'flex',
      alignItems: 'center',
      gap: 5
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.check,
    size: 11,
    color: T.accent
  }), suggestion.exact ? t('prixHabituelDeCetteBoisson') : /*#__PURE__*/React.createElement(React.Fragment, null, t('suggereDApres', {
    quantity: fmtDecimal(suggestion.source.quantity, 2),
    unit: suggestion.source.unit,
    price: fmtPrice(suggestion.source.referencePrice)
  }), " \xB7 ", /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: fontNum
    }
  }, fmtPrice(suggestion.perLiter), "/L"))), !priceAuto && suggestion && parseDecimal(price) !== suggestion.price && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setPriceAuto(true),
    "aria-label": t('appliquerLePrixSuggere', {
      price: fmtPrice(suggestion.price)
    }),
    style: {
      ...ghostButton,
      marginTop: 6,
      display: 'flex',
      alignItems: 'center',
      gap: 5,
      color: T.accent,
      fontSize: 11,
      lineHeight: 1.4
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.refresh,
    size: 11
  }), t('suggestion2'), ' ', /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: fontNum
    }
  }, fmtPrice(suggestion.price)), !suggestion.exact && /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: fontNum,
      color: T.muted
    }
  }, "\xB7 ", fmtPrice(suggestion.perLiter), "/L"), t('appliquer')), /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 8,
      background: T.surface,
      border: `1px solid ${T.rule}`,
      borderRadius: 12,
      overflow: 'hidden'
    }
  }, /*#__PURE__*/React.createElement(ToggleRow, {
    label: t('prixHabituelPourCetteBoisson'),
    sub: t('leLesFavorisEtAjouter'),
    on: priceIsReference,
    onToggle: () => setPriceIsReference(v => !v),
    last: true
  }))), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
      gap: 10,
      width: '100%'
    }
  }, /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('date')
  }, /*#__PURE__*/React.createElement("input", {
    type: "date",
    value: date,
    onChange: e => setDate(e.target.value),
    "aria-label": t('date'),
    style: {
      ...inputS(),
      padding: '10px 12px',
      minWidth: 0,
      maxWidth: '100%',
      width: '100%',
      minHeight: PICKER_MIN_H,
      WebkitAppearance: 'none',
      appearance: 'none'
    }
  })), /*#__PURE__*/React.createElement(FieldGroup, {
    label: already ? t('debut') : t('heure')
  }, /*#__PURE__*/React.createElement(TimeField, {
    value: time,
    onChange: setTime,
    ariaLabel: t('heure')
  }))), already && /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('fin')
  }, /*#__PURE__*/React.createElement(TimeField, {
    value: endTime,
    onChange: setEndTime,
    ariaLabel: t('heureDeFin')
  })), manualEnd && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setAlready(v => !v),
    "aria-pressed": already,
    style: {
      ...ghostButton,
      color: T.accent,
      fontSize: 13,
      minHeight: 40,
      marginBottom: 8
    }
  }, already ? t('jeLaBoisEncore') : t('dejaFinie')), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('noteOptionnelle')
  }, /*#__PURE__*/React.createElement(RatingField, {
    value: rating,
    onChange: v => {
      setRating(v);
      setRatingTouched(true);
    }
  })), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('avec2')
  }, /*#__PURE__*/React.createElement(CompanionPicker, {
    value: companions,
    onChange: setCompanions,
    commitRef: companionsCommitRef
  })), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('lieuOptionnel')
  }, /*#__PURE__*/React.createElement(LocationField, {
    value: loc,
    onChange: v => {
      setLoc(v);
      setLocTouched(true);
    }
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 8,
      padding: 14,
      background: T.surface,
      borderRadius: 14,
      border: `1px solid ${T.rule}`,
      display: 'flex',
      justifyContent: 'space-around'
    }
  }, /*#__PURE__*/React.createElement(ImpactStat, {
    big: t('cl', {
      volCl: fmtDecimal(volCl, 2)
    }),
    unit: t('volume2')
  }), /*#__PURE__*/React.createElement(ImpactStat, {
    big: alcoholError(alc) ? '—' : fmtDecimal(ethanolGrams(volCl, alcNum)) + 'g',
    unit: t('alcoolPur2'),
    accent: true
  })), err && /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 14,
      color: T.accent2,
      background: T.dangerSoftBg,
      border: `1px solid ${T.dangerSoftBorder}`,
      padding: '8px 12px',
      borderRadius: 10,
      fontSize: 12
    }
  }, err)), /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '12px 18px calc(22px + env(safe-area-inset-bottom))',
      borderTop: `1px solid ${T.rule}`,
      display: 'flex',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    style: {
      flex: 1,
      padding: '14px',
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
    onClick: busy ? undefined : submit,
    disabled: busy,
    style: {
      flex: 2,
      padding: '14px',
      textAlign: 'center',
      borderRadius: 12,
      background: T.accent,
      color: T.accentInk,
      fontSize: 13,
      fontWeight: 600,
      cursor: busy ? 'wait' : 'pointer',
      letterSpacing: 0.1,
      opacity: busy ? 0.5 : 1,
      border: 'none',
      fontFamily: 'inherit',
      boxShadow: `0 4px 18px ${withAlpha(T.accent, 0.4)}`
    }
  }, busy ? t('enregistrement') : already || !manualEnd ? t('enregistrer') : t('jeCommence')))), scan && /*#__PURE__*/React.createElement(ScannerSheet, {
    onClose: () => setScan(false),
    onScanned: product => {
      setScan(false);
      setBarcode(product.barcode);
      setErr('');
      setSuggestOpen(false);
      if (product.source === 'unknown') {
        if (barcode && barcode !== product.barcode) {
          setName('');
          setQty('');
          setAlc('');
          setUnit('cL');
          setRating(0);
          setPriceAuto(true);
        }
        return;
      }
      setName(product.name);
      if (!lockedCategory && product.category) {
        const key = catDefaultKey(product.category).toLowerCase();
        setCat(categories.find(c => catDefaultKey(c.name).toLowerCase() === key)?.name || localCatName(product.category));
      }
      setAlc(product.alcoholContent == null ? '' : String(product.alcoholContent));
      setQty(String(product.servingQuantity));
      setUnit(product.servingUnit);
      setRating(0);
      setPriceAuto(true);
    }
  }));
}
const VIEWFINDER_BG = '#000';
const VIEWFINDER_MASK = 'rgba(0,0,0,0.42)';
const VIEWFINDER_INK = '#fff';
function scannerError(error) {
  if (!window.isSecureContext && location.protocol !== 'https:') return t('laCameraNecessiteUneConnexion');
  switch (error?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return t('accesRefuseAutoriseLaCamera');
    case 'NotReadableError':
      return t('cameraInterrompueOuOccupeeFerme');
    case 'NotFoundError':
      return t('aucuneCameraDetectee');
    case 'TimeoutError':
      return t('laCameraNeRepondPas');
    default:
      return t('cameraIndisponibleSurCeNavigateur');
  }
}
function ScannerSheet({
  onClose,
  onScanned
}) {
  const {
    all: drinks
  } = useDrinks();
  const video = React.useRef(null);
  const [mode, setMode] = React.useState('camera');
  const [ready, setReady] = React.useState(false);
  const [error, setError] = React.useState('');
  const [code, setCode] = React.useState('');
  const [product, setProduct] = React.useState(null);
  const selection = React.useRef(null);
  const [closing, close] = useSheetClose(() => selection.current ? onScanned(selection.current) : onClose());
  useStatusBarTint(scrimEdgeColor(), !closing);
  const lookup = React.useCallback(value => {
    setError('');
    setCode(value);
    setProduct(null);
    setMode('lookup');
  }, []);
  React.useEffect(() => {
    if (closing || mode !== 'camera') return;
    const cam = window.cameraScanner;
    const interrupt = message => {
      cam.stop();
      setError(message);
      setMode('manual');
    };
    const pause = event => {
      if (document.hidden || event?.type === 'pagehide') interrupt(t('cameraEnPause'));
    };
    setReady(false);
    cam.onReady = () => setReady(true);
    cam.onError = e => interrupt(scannerError(e));
    cam.onInactivity = () => interrupt(t('lectureEnPauseApresUne'));
    cam.onBarcodeConfirmed = lookup;
    document.addEventListener('visibilitychange', pause);
    window.addEventListener('pagehide', pause);
    if (document.hidden) pause();else cam.start(video.current);
    return () => {
      document.removeEventListener('visibilitychange', pause);
      window.removeEventListener('pagehide', pause);
      cam.onBarcodeConfirmed = cam.onError = cam.onInactivity = cam.onReady = null;
      cam.stop();
    };
  }, [mode, closing, lookup]);
  React.useEffect(() => {
    if (closing || mode !== 'lookup') return;
    const ctrl = new AbortController();
    const search = async () => {
      const known = drinks.find(d => d.barcode && String(d.barcode).padStart(14, '0') === code.padStart(14, '0'));
      const result = known ? {
        barcode: code,
        source: 'local',
        name: known.name,
        category: known.category,
        alcoholContent: known.alcoholContent,
        servingQuantity: known.quantity,
        servingUnit: known.unit
      } : await window.productLookup.lookup(code, ctrl.signal);
      if (!ctrl.signal.aborted) {
        setProduct(result);
        setMode('result');
      }
    };
    search();
    return () => ctrl.abort();
  }, [mode, closing, code, drinks]);
  const retry = () => {
    setError('');
    setCode('');
    setMode('camera');
  };
  const submit = e => {
    e.preventDefault();
    const reader = window.retailBarcode;
    const value = reader.valid(code) ? code : reader.expandUpce(code);
    if (!value) {
      setError(t('numeroIncorrectVerifieLesChiffres'));
      return;
    }
    lookup(value);
  };
  const found = product && product.source !== 'unknown';
  const button = {
    ...ghostButton,
    width: '100%',
    minHeight: 46,
    borderRadius: 12,
    padding: '12px 16px',
    fontWeight: 600,
    fontSize: 14,
    color: T.ink,
    background: T.surface2
  };
  const primary = {
    ...button,
    background: T.accent,
    color: T.accentInk
  };
  const detail = {
    fontSize: 14,
    color: T.ink2,
    lineHeight: 1.5,
    textAlign: 'center'
  };
  return ReactDOM.createPortal(/*#__PURE__*/React.createElement(SheetOverlay, {
    onClose: close,
    closing: closing,
    label: t('scannerUnCodeBarres')
  }, /*#__PURE__*/React.createElement("div", {
    id: "scanner-viewport",
    "data-sheet-nodrag": "",
    style: {
      display: 'flex',
      flexDirection: 'column',
      minHeight: 0,
      overflowY: 'auto',
      background: T.bg,
      color: T.ink,
      borderRadius: '22px 22px 0 0',
      padding: '16px 18px calc(18px + env(safe-area-inset-bottom))',
      gap: 16,
      fontFamily: fontSans
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: 26
    }
  }, t('codeBarres')), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    "aria-label": t('fermerLeScanner'),
    style: {
      ...ghostButton,
      width: 44,
      height: 44,
      borderRadius: 99,
      background: T.surface2,
      color: T.ink,
      display: 'grid',
      placeItems: 'center'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.close,
    size: 18
  }))), mode === 'camera' && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'relative',
      height: 'min(42dvh, 360px)',
      minHeight: 180,
      flexShrink: 0,
      background: VIEWFINDER_BG,
      overflow: 'hidden',
      borderRadius: 16
    }
  }, /*#__PURE__*/React.createElement("video", {
    ref: video,
    muted: true,
    playsInline: true,
    autoPlay: true,
    "aria-label": t('apercuDeLaCamera'),
    style: {
      display: 'block',
      width: '100%',
      height: '100%',
      objectFit: 'cover'
    }
  }), /*#__PURE__*/React.createElement("div", {
    "aria-hidden": "true",
    style: {
      position: 'absolute',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      width: '90%',
      aspectRatio: '2.5',
      borderRadius: 12,
      border: '2px solid ' + VIEWFINDER_INK,
      boxShadow: '0 0 0 100vmax ' + VIEWFINDER_MASK
    }
  })), /*#__PURE__*/React.createElement("div", {
    role: "status",
    style: detail
  }, ready ? t('centreToutesLesBarresDans') : t('autoriseLAccesALa')), /*#__PURE__*/React.createElement("button", {
    type: "button",
    style: button,
    onClick: () => setMode('manual')
  }, t('saisirLeNumero'))), mode === 'manual' && /*#__PURE__*/React.createElement(React.Fragment, null, error && /*#__PURE__*/React.createElement("div", {
    role: "alert",
    style: detail
  }, error), /*#__PURE__*/React.createElement("form", {
    onSubmit: submit
  }, /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('numeroSousLesBarres')
  }, /*#__PURE__*/React.createElement(NumberField, {
    value: code,
    allowDecimal: false,
    ariaLabel: t('numeroDuCodeBarres'),
    onChange: value => {
      setError('');
      setCode(value);
    },
    placeholder: t('n81213Ou14'),
    style: {
      fontFamily: fontNum,
      fontSize: 16
    }
  })), /*#__PURE__*/React.createElement("button", {
    type: "submit",
    style: primary
  }, t('rechercher'))), /*#__PURE__*/React.createElement("button", {
    type: "button",
    style: button,
    onClick: retry
  }, t('reessayerLaCamera'))), (mode === 'lookup' || mode === 'result') && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    role: "status",
    style: {
      ...detail,
      overflowWrap: 'anywhere'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontFamily: fontNum,
      fontSize: 13
    }
  }, code), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 24,
      color: T.ink,
      margin: '8px 0'
    }
  }, mode === 'lookup' ? t('rechercheEnCours') : found ? product.name : t('codeLu')), found && /*#__PURE__*/React.createElement(React.Fragment, null, product.source === 'local' && /*#__PURE__*/React.createElement("div", null, t('dansTonHistorique')), product.brand && !product.name.toLowerCase().includes(product.brand.toLowerCase()) && /*#__PURE__*/React.createElement("div", null, product.brand), /*#__PURE__*/React.createElement("div", null, product.alcoholContent == null ? t('degreARenseigner') : fmtDecimal(product.alcoholContent, 2) + ' %', ' · ', fmtDecimal(product.servingQuantity, 2), " ", product.servingUnit, ' ', t('proposes')), /*#__PURE__*/React.createElement("div", null, t('verifieLeDegreEtLa'))), mode === 'result' && !found && (product.unavailable ? navigator.onLine === false ? t('horsLigneLeCatalogueDe') : t('rechercheIndisponibleTuPeuxCompleter') : t('produitInconnuRenseigneLaBoisson'))), /*#__PURE__*/React.createElement("button", {
    type: "button",
    style: primary,
    onClick: () => {
      selection.current = product || {
        barcode: code,
        source: 'unknown'
      };
      close();
    }
  }, found ? t('utiliserCeProduit') : t('completerALaMain')), /*#__PURE__*/React.createElement("button", {
    type: "button",
    style: button,
    onClick: retry
  }, t('scannerANouveau'))))), document.body);
}
function FactCell({
  label,
  value,
  last
}) {
  return /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      padding: '0 6px',
      borderRight: last ? 'none' : `1px solid ${T.rule}`,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      textAlign: 'center'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 9,
      letterSpacing: 1,
      textTransform: 'uppercase',
      color: T.muted,
      fontWeight: 500,
      marginBottom: 4
    }
  }, label), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 17,
      color: T.ink,
      letterSpacing: -0.2,
      display: 'flex',
      justifyContent: 'center'
    }
  }, value));
}

// Drink detail sheet - shows family info and entries timeline
// Pastilles posées sur l'en-tête coloré (dégradé `catBg`) de la fiche détail :
// assombrissement volontairement hors thème — un `T.surface` casserait l'effet
// de teinte catégorie. Nommées pour documenter l'intention.
const DETAIL_HEADER_TILE_BG = 'rgba(0,0,0,0.18)';
const DETAIL_HEADER_CLOSE_BG = 'rgba(0,0,0,0.25)';

// `onAddNow(f)` : ajout DIRECT (même chemin que le « + » des listes, toast avec
// « Annuler ») ; `onAddAgain(f)` : formulaire prérempli (« Personnaliser »).
function DrinkDetailSheet({
  family,
  onClose,
  onAddAgain,
  onAddNow,
  onEdit
}) {
  const ratings = useRatings();
  const settings = useSettings();
  // Entrée précise ouverte en édition (tap sur une ligne de l'historique).
  const [editEntry, setEditEntry] = React.useState(null);
  const {
    categories
  } = useCategories();
  const {
    loading
  } = useDrinks();
  // En-tête teinté par catégorie → abonnement palette (repaint si la teinte
  // change pendant que la sheet est ouverte, cf. useCatPalette).
  useCatPalette();
  // Fermeture animée. `onEdit` / `onAddAgain` restent des bascules
  // instantanées : la sheet est REMPLACÉE par la suivante, pas fermée.
  const [closing, close] = useSheetClose(onClose);
  // Inline "move to another category" affordance (applies to the whole
  // family via updateFamily).
  const [moving, setMoving] = React.useState(false);
  // Guards the per-entry trash buttons against a double-tap deleting the
  // same row twice (the second call would throw "Boisson introuvable").
  const deletingRef = React.useRef(false);
  // Read the shared families memo from FamiliesContext instead of
  // rebuilding the grouping locally — `buildFamilies(drinks, ratings)`
  // ran on every bump and produced a brand-new array each time, which
  // forced this sheet through the same recompute that HistoryTab and
  // CategoriesTab were already doing.
  const families = useFamilies();
  // Pin the drink-family identity from props once: we want to keep
  // showing the same family even after a single entry inside it gets
  // deleted (so the timeline updates instead of the sheet closing).
  const seedRef = React.useRef(family);
  // Contenance choisie dans la fiche (l'onglet Catégories n'ouvre qu'une fiche
  // par boisson) : change la variante affichée sans rouvrir la feuille.
  const [picked, setPicked] = React.useState(null);
  // Dernière version vue en base : sa catégorie est à jour après un déplacement.
  const lastRef = React.useRef(null);
  React.useEffect(() => {
    seedRef.current = family || seedRef.current;
  }, [family]);
  // Re-derive the live family from the current drinks list, so deletes
  // and edits propagate without keeping a stale entries[] reference.
  // Fall back to the seed's own entries on initial mount (before the DB
  // load finishes) so the sheet renders the timeline immediately instead
  // of an empty shell.
  const liveFamily = React.useMemo(() => {
    const seed = picked || seedRef.current;
    if (!seed) return null;
    const match = families.find(x => x.id === seed.id) || families.find(x => x.name === seed.name && x.quantity === seed.quantity && (x.unit || '').toLowerCase() === (seed.unit || '').toLowerCase() && (x.alcohol || 0) === (seed.alcohol || 0));
    if (match) {
      lastRef.current = match;
      return match;
    }
    // No match yet: while drinks are still loading, reuse the seed's
    // entries (they came from the caller's already-loaded list) instead
    // of returning an empty array — otherwise the auto-close below would
    // fire on mount and the sheet would disappear instantly.
    if (loading) return {
      ...seed,
      entries: seed.entries || []
    };
    // Dernière entrée supprimée : une autre contenance de la boisson prend le
    // relais ; s'il n'y en a pas, la fiche se ferme (effet ci-dessous).
    const {
      key
    } = groupFamilies([lastRef.current || seed])[0];
    const rest = groupFamilies(families).find(g => g.key === key);
    return rest ? rest.main : {
      ...seed,
      entries: []
    };
  }, [families, picked, loading]);
  // Close automatically when the family no longer has any entries — but
  // only once drinks have loaded, so we don't close before the data
  // arrives.
  React.useEffect(() => {
    if (loading) return;
    if (liveFamily && liveFamily.entries && liveFamily.entries.length === 0) {
      close();
    }
  }, [liveFamily, loading, close]);
  const f = liveFamily || family;
  const group = React.useMemo(() => f && groupFamilies(families).find(g => g.variants.some(v => v.id === f.id)), [families, f]);
  if (!f) return null;
  const color = catColor(f.category, 70);
  const isFav = isFavoriteFamily(parseFavorites(settings), f);
  const toggleFav = async () => {
    try {
      const on = await toggleFavoriteFamily(f);
      Toast.show(on ? t('ajouteeAuxFavoris') : t('retireeDesFavoris'));
    } catch (e) {
      toastError(e);
    }
  };
  const counted = !isUncounted({
    name: f.name,
    alcoholContent: f.alcohol
  }, parseJsonList(settings[UNCOUNTED_KEY]));
  const toggleCounted = async () => {
    try {
      await setDrinkCounted(f.name, !counted);
    } catch (e) {
      toastError(e);
    }
  };
  const myRating = ratings[ratingKey(f.name)] ?? f.rating ?? 0;
  const rate = async n => {
    try {
      await saveRating(f.name, n);
      Toast.show(t('noteEnregistree'));
    } catch (e) {
      toastError(e);
    }
  };
  return /*#__PURE__*/React.createElement(SheetOverlay, {
    onClose: close,
    closing: closing,
    label: t('detailDeLaBoisson')
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.bg,
      borderRadius: '22px 22px 0 0',
      maxHeight: '90dvh',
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
      padding: '20px 22px 22px',
      background: `linear-gradient(160deg, ${catBg(f.category)}, transparent 90%)`,
      borderBottom: `1px solid ${T.rule}`,
      position: 'relative'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 14
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 54,
      height: 54,
      borderRadius: 16,
      background: DETAIL_HEADER_TILE_BG,
      display: 'grid',
      placeItems: 'center',
      color,
      flexShrink: 0,
      border: `1px solid ${T.rule}`
    }
  }, /*#__PURE__*/React.createElement(CategoryGlyph, {
    name: f.category
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 10.5,
      letterSpacing: 1.4,
      textTransform: 'uppercase',
      color,
      fontWeight: 500,
      marginBottom: 4
    }
  }, f.category), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 24,
      color: T.ink,
      letterSpacing: -0.4,
      lineHeight: 1.1,
      wordBreak: 'break-word'
    }
  }, f.name)), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 8,
      alignSelf: 'flex-start',
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: toggleFav,
    "aria-pressed": isFav,
    "aria-label": isFav ? t('retirerDesFavoris', {
      name: f.name
    }) : t('epinglerEnFavori', {
      name: f.name
    }),
    style: {
      width: 32,
      height: 32,
      borderRadius: 99,
      background: DETAIL_HEADER_CLOSE_BG,
      display: 'grid',
      placeItems: 'center',
      color: isFav ? T.accent : T.ink,
      cursor: 'pointer',
      border: 'none',
      padding: 0,
      fontFamily: 'inherit'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: isFav ? Ic.star : Ic.starOutline,
    size: 15
  })), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    "aria-label": t('fermer'),
    style: {
      width: 32,
      height: 32,
      borderRadius: 99,
      background: DETAIL_HEADER_CLOSE_BG,
      display: 'grid',
      placeItems: 'center',
      color: T.ink,
      cursor: 'pointer',
      border: 'none',
      padding: 0,
      fontFamily: 'inherit'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.close,
    size: 14
  })))), group && group.variants.length > 1 && /*#__PURE__*/React.createElement("div", {
    role: "group",
    "aria-label": t('contenances'),
    style: {
      display: 'flex',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 14
    }
  }, group.variants.map(v => /*#__PURE__*/React.createElement(Pill, {
    key: v.id,
    active: v.id === f.id,
    onClick: () => setPicked(v)
  }, variantLabel(v, group.degrees.length > 1)))), /*#__PURE__*/React.createElement("div", {
    className: "alco-facts",
    style: {
      display: 'flex',
      marginTop: 18
    }
  }, /*#__PURE__*/React.createElement(FactCell, {
    label: t('quantite'),
    value: `${fmtDecimal(f.quantity, 2)} ${f.unit}`
  }), /*#__PURE__*/React.createElement(FactCell, {
    label: t('alcool'),
    value: `${fmtDecimal(f.alcohol, 2)}°`
  }), String(f.unit || '').toLowerCase() !== 'cl' && /*#__PURE__*/React.createElement(FactCell, {
    label: "cL",
    value: fmtDecimal(toCl(f.quantity, f.unit))
  }), f.referencePrice != null && /*#__PURE__*/React.createElement(FactCell, {
    label: t('prix'),
    value: fmtPrice(f.referencePrice)
  }), /*#__PURE__*/React.createElement(FactCell, {
    label: t('note'),
    value: /*#__PURE__*/React.createElement(Stars, {
      n: myRating,
      size: 11,
      interactive: true,
      onChange: rate
    }),
    last: true
  })), myRating > 0 && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      justifyContent: 'center',
      marginTop: 10
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => rate(0),
    style: {
      ...ghostButton,
      color: T.muted,
      fontSize: 11,
      cursor: 'pointer'
    }
  }, t('effacerLaNote')))), /*#__PURE__*/React.createElement("div", {
    style: {
      overflow: 'auto',
      padding: '16px 22px 20px',
      flex: 1
    }
  }, !(f.alcohol > 0) && /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.surface,
      borderRadius: 14,
      border: `1px solid ${T.rule}`,
      marginBottom: 16
    }
  }, /*#__PURE__*/React.createElement(ToggleRow, {
    label: t('compterDansLesStats'),
    sub: t('compterDansLesStatsAide'),
    on: counted,
    onToggle: toggleCounted,
    last: true
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10.5,
      letterSpacing: 1.4,
      textTransform: 'uppercase',
      fontWeight: 500,
      marginBottom: 10
    }
  }, t('historique2'), ' ', tn('nEntrees', f.entries.length)), /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.surface,
      borderRadius: 14,
      border: `1px solid ${T.rule}`,
      overflow: 'hidden'
    }
  }, f.entries.map((e, i) => {
    const d = new Date(e.ts);
    return /*#__PURE__*/React.createElement("div", {
      key: e.id || i,
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '12px 14px',
        borderBottom: i === f.entries.length - 1 ? 'none' : `1px solid ${T.rule}`
      }
    }, /*#__PURE__*/React.createElement("button", {
      type: "button",
      onClick: () => setEditEntry(e),
      "aria-label": t('modifierLEntreeDuA', {
        v: d.getDate(),
        v2: FR_MONTHS_SHORT[d.getMonth()],
        v3: e.ts.slice(11, 16)
      }),
      style: {
        ...ghostButton,
        flex: 1,
        minWidth: 0,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        textAlign: 'left'
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        fontFamily: fontSerif,
        fontSize: 14,
        color: T.ink2,
        fontStyle: 'italic',
        width: 60,
        flexShrink: 0
      }
    }, d.getDate(), " ", FR_MONTHS_SHORT[d.getMonth()]), /*#__PURE__*/React.createElement("div", {
      style: {
        flex: 1,
        minWidth: 0
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        fontFamily: fontNum,
        fontSize: 13,
        color: T.ink,
        fontWeight: 500
      }
    }, e.ts.slice(11, 16)), e.place && /*#__PURE__*/React.createElement("div", {
      style: {
        color: T.muted,
        fontSize: 11,
        marginTop: 2,
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis'
      }
    }, /*#__PURE__*/React.createElement(SvgIcon, {
      icon: Ic.pin,
      size: 10
    }), " ", e.place)), e.raw && e.raw.price != null && /*#__PURE__*/React.createElement("div", {
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: 5,
        flexShrink: 0,
        fontFamily: fontNum,
        fontSize: 12,
        color: T.ink2
      }
    }, e.raw.priceIsCustom && /*#__PURE__*/React.createElement("span", {
      style: {
        fontFamily: fontSans,
        fontSize: 8.5,
        color: T.muted,
        letterSpacing: 0.3,
        textTransform: 'uppercase'
      }
    }, t('perso')), fmtPrice(e.raw.price))), /*#__PURE__*/React.createElement("button", {
      type: "button",
      "aria-label": t('supprimerCetteEntree'),
      onClick: async () => {
        if (deletingRef.current) return;
        deletingRef.current = true;
        try {
          const row = await deleteDrinkWithSnapshot(e.id);
          Toast.show(t('boissonSupprimee'), {
            undo: async () => {
              try {
                await restoreDrinks([row]);
                Toast.show(t('suppressionAnnulee'));
              } catch (err) {
                console.warn('AlcoNote: restoreDrinks failed', err);
                Toast.show(t('erreurLorsDeLAnnulation'));
              }
            }
          });
        } catch (err) {
          console.warn('AlcoNote: deleteDrinkWithSnapshot failed', err);
          Toast.show(t('erreurLorsDeLaSuppression'));
        } finally {
          deletingRef.current = false;
        }
      },
      style: {
        color: T.muted,
        display: 'flex',
        cursor: 'pointer',
        padding: 4,
        background: 'transparent',
        border: 'none'
      }
    }, /*#__PURE__*/React.createElement(SvgIcon, {
      icon: Ic.trash,
      size: 14
    })));
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 16
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setMoving(v => !v),
    "aria-expanded": moving,
    style: {
      ...ghostButton,
      width: '100%',
      padding: '10px 0',
      cursor: 'pointer',
      color: T.ink2,
      fontSize: 12.5,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.grid,
    size: 13
  }), ' ', t('deplacerVersUneAutreCategorie')), moving && /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 10,
      padding: 12,
      background: T.surface,
      border: `1px solid ${T.rule}`,
      borderRadius: 14
    }
  }, /*#__PURE__*/React.createElement(CategoryChips, {
    categories: categories,
    value: f.category,
    ariaLabel: t('deplacerVersLaCategorie'),
    onChange: async nextCat => {
      if (!nextCat || nextCat === f.category) {
        setMoving(false);
        return;
      }
      try {
        await updateFamily(f, {
          category: nextCat
        }, siblingFamilies(families, f));
        Toast.show(t('deplaceVers', {
          nextCat: nextCat
        }));
        setMoving(false);
      } catch (err) {
        console.warn('AlcoNote: move family failed', err);
        Toast.show(t('erreurLorsDuDeplacement'));
      }
    }
  })))), /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '12px 22px calc(22px + env(safe-area-inset-bottom))',
      borderTop: `1px solid ${T.rule}`,
      display: 'flex',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onEdit && onEdit(f),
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
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      fontFamily: 'inherit'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.edit,
    size: 14
  }), ' ', t('modifier2')), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onAddNow ? onAddNow(f) : onAddAgain && onAddAgain(f),
    "aria-label": t('ajouterMaintenant', {
      name: f.name
    }),
    style: {
      flex: 2,
      padding: '12px',
      textAlign: 'center',
      borderRadius: 12,
      background: T.accent,
      color: T.accentInk,
      fontSize: 13,
      fontWeight: 600,
      cursor: 'pointer',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      border: 'none',
      fontFamily: 'inherit',
      boxShadow: `0 4px 18px ${withAlpha(T.accent, 0.4)}`
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.plus,
    size: 14
  }), ' ', t('ajouter'))), onAddNow && onAddAgain && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      justifyContent: 'center',
      padding: '0 22px calc(14px + env(safe-area-inset-bottom))',
      marginTop: -10
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onAddAgain(f),
    style: {
      ...ghostButton,
      color: T.muted,
      fontSize: 11.5,
      padding: '4px 8px',
      display: 'flex',
      alignItems: 'center',
      gap: 5
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.edit,
    size: 11
  }), ' ', t('personnaliserLAjoutHeurePrix')))), editEntry && ReactDOM.createPortal(/*#__PURE__*/React.createElement(EditEntrySheet, {
    key: editEntry.id,
    entry: editEntry,
    onClose: () => setEditEntry(null)
  }), document.body));
}

// Edit a single drink entry — touches `db.drinks[id]` only and does
// NOT cascade to its sibling entries. After save, IndexedDB rebucketing
// happens naturally because `buildFamilies` keys on (name+qty+unit+abv).
// ── Événements : repas, grignotage, vomi (cahier des charges v4 § 3.2) ──
// Ajout ou modification d'un événement horodaté. `initial` : { type } pour
// un ajout, ou la ligne complète { id, uid, type, at } pour une modification.
// L'heure peut être passée (« il y a 20 min »). Le vomi affiche une carte de
// sécurité sobre (D2 : sans effet sur le taux).

function EventSheet({
  initial,
  onClose
}) {
  const editing = !!(initial && initial.id != null);
  const startAt = editing ? new Date(initial.at) : new Date();
  const [type, setType] = React.useState(initial && initial.type || 'meal');
  const [date, setDate] = React.useState(localDate(startAt));
  const [time, setTime] = React.useState(localTime(startAt));
  const [busy, setBusy] = React.useState(false);
  const busyRef = React.useRef(false);
  const [closing, close] = useSheetClose(onClose);
  const isMealish = type === 'meal' || type === 'snack';
  // Mesure d'éthylotest (§ 5.4) : unité de l'appareil choisie dans les
  // Paramètres, figée sur la mesure ; deux souffles → la moyenne.
  const settings = useSettings();
  const unit = editing && initial.unit || settings['bac.breathUnit'] || BREATH_DEFAULT_UNIT;
  const [breath1, setBreath1] = React.useState(editing && initial.value != null ? String(initial.value) : '');
  const [breath2, setBreath2] = React.useState('');
  const [error, setError] = React.useState('');
  const atIso = () => {
    const ms = new Date(`${date || localDate(new Date())}T${time || localTime(new Date())}`).getTime();
    return new Date(Number.isFinite(ms) ? ms : Date.now()).toISOString();
  };
  const label = EVENT_TYPES[type].label;
  const save = async () => {
    if (busyRef.current) return;
    let extra = {};
    if (type === 'breath') {
      const vals = [breath1, breath2].map(parseDecimal).filter(v => Number.isFinite(v) && v >= 0);
      if (!Number.isFinite(parseDecimal(breath1))) {
        setError(t('indiqueLaValeurAfficheePar'));
        return;
      }
      extra = {
        value: Math.round(vals.reduce((a, v) => a + v, 0) / vals.length * 10000) / 10000,
        unit
      };
    }
    setError('');
    busyRef.current = true;
    setBusy(true);
    try {
      if (editing) {
        await updateEvent(initial.id, {
          type,
          at: atIso(),
          ...extra
        });
        Toast.show(t('modifie', {
          label: label
        }));
      } else {
        const row = await addEvent({
          type,
          at: atIso(),
          ...extra
        });
        Toast.show(t('note2', {
          label: label
        }), row && row.id != null ? {
          undo: async () => {
            try {
              await deleteEvent(row.id);
            } catch (e) {
              Toast.show(t('erreurLorsDeLAnnulation'));
            }
          }
        } : undefined);
      }
      close();
    } catch (e) {
      Toast.show(t('erreurLorsDeLEnregistrement'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const remove = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      const row = await deleteEvent(initial.id);
      Toast.show(t('supprime2', {
        label: label
      }), row ? {
        undo: () => addEvent(row)
      } : undefined);
      close();
    } catch (e) {
      Toast.show(t('erreurLorsDeLaSuppression'));
    } finally {
      busyRef.current = false;
    }
  };
  const segBtn = on => ({
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    fontSize: 13,
    cursor: 'pointer',
    border: `1px solid ${on ? T.accent : T.rule}`,
    fontFamily: 'inherit',
    background: on ? T.accentSoft : T.surface,
    color: on ? T.ink : T.ink2,
    fontWeight: on ? 600 : 400,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6
  });
  return /*#__PURE__*/React.createElement(SheetOverlay, {
    onClose: close,
    closing: closing,
    label: editing ? t('modifierLEvenement') : t('nouvelEvenement')
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.bg,
      borderRadius: '22px 22px 0 0',
      padding: '10px 0 0',
      maxHeight: '92dvh',
      display: 'flex',
      flexDirection: 'column',
      borderTop: `1px solid ${T.rule}`,
      borderLeft: `1px solid ${T.rule}`,
      borderRight: `1px solid ${T.rule}`,
      overflowX: 'hidden'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      placeItems: 'center',
      padding: '6px 0 4px'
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
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '8px 18px 14px'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 30
    }
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 22,
      color: T.ink,
      letterSpacing: -0.3,
      fontStyle: 'italic'
    }
  }, isMealish ? t('jAiMange') : type === 'breath' ? t('ethylotest') : t('vomi')), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    "aria-label": t('fermer'),
    style: {
      width: 30,
      height: 30,
      borderRadius: 99,
      background: T.surface2,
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
      overflowY: 'auto',
      overflowX: 'hidden',
      padding: '0 18px 20px',
      flex: 1
    }
  }, /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('type2')
  }, /*#__PURE__*/React.createElement("div", {
    role: "radiogroup",
    "aria-label": t('typeDEvenement'),
    style: {
      display: 'grid',
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
      gap: 8
    }
  }, ['snack', 'meal', 'vomit', 'breath'].map(k => /*#__PURE__*/React.createElement("button", {
    key: k,
    type: "button",
    role: "radio",
    "aria-checked": type === k,
    onClick: () => setType(k),
    style: segBtn(type === k)
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: EVENT_TYPES[k].icon,
    size: 14
  }), " ", EVENT_TYPES[k].label)))), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('quand')
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("input", {
    type: "date",
    value: date,
    onChange: e => setDate(e.target.value),
    "aria-label": t('date'),
    style: {
      ...inputS(),
      padding: '10px 12px',
      minWidth: 0,
      maxWidth: '100%',
      width: '100%',
      minHeight: PICKER_MIN_H,
      WebkitAppearance: 'none',
      appearance: 'none'
    }
  }), /*#__PURE__*/React.createElement(TimeField, {
    value: time,
    onChange: setTime,
    ariaLabel: t('heure')
  }))), isMealish ? /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 12,
      lineHeight: 1.5
    }
  }, type === 'meal' ? t('unRepasRalentitLAbsorption') : t('unGrignotageRalentitLAbsorption')) : type === 'breath' ? /*#__PURE__*/React.createElement(BreathFields, {
    unit: unit,
    value: breath1,
    onChange: v => {
      setBreath1(v);
      setError('');
    },
    value2: breath2,
    onChange2: setBreath2,
    error: error
  }) : /*#__PURE__*/React.createElement(VomitSafetyCard, null)), /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '12px 18px calc(22px + env(safe-area-inset-bottom))',
      borderTop: `1px solid ${T.rule}`,
      display: 'flex',
      gap: 10
    }
  }, editing ? /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: remove,
    style: {
      flex: 1,
      padding: '14px',
      textAlign: 'center',
      borderRadius: 12,
      background: T.dangerSoftBg,
      color: T.accent2,
      fontSize: 13,
      cursor: 'pointer',
      border: `1px solid ${T.dangerSoftBorder}`,
      fontFamily: 'inherit'
    }
  }, t('supprimer')) : /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    style: {
      flex: 1,
      padding: '14px',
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
    onClick: busy ? undefined : save,
    disabled: busy,
    style: {
      flex: 2,
      padding: '14px',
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
  }, editing ? t('enregistrer') : t('noter')))));
}

// Carte de sécurité du vomi : sobre, jamais bloquante, appel direct.
// Saisie d'une mesure + conditions de mesure (cahier v4 § 5.3).
const BREATH_TIP_KEYS = ['pasDeSouffleMoinsDe', 'rienMangerFumerVapoterNi', 'toujoursLeMemeAppareilCharge', 'lIdeal3A5'];
function breathTips() {
  return BREATH_TIP_KEYS.map(k => t(k));
}
function BreathFields({
  unit,
  value,
  onChange,
  value2,
  onChange2,
  error
}) {
  return /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('mesure', {
      label: breathUnitLabel(unit)
    })
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement(NumberField, {
    value: value,
    onChange: onChange,
    ariaLabel: t('valeurMesuree'),
    placeholder: t('n1Souffle')
  }), /*#__PURE__*/React.createElement(NumberField, {
    value: value2,
    onChange: onChange2,
    ariaLabel: t('deuxiemeSouffleFacultatif'),
    placeholder: t('n2Souffle')
  })), error && /*#__PURE__*/React.createElement("div", {
    role: "alert",
    style: {
      color: T.accent2,
      fontSize: 12,
      marginTop: 6
    }
  }, error)), /*#__PURE__*/React.createElement("div", {
    role: "note",
    "aria-label": t('conditionsDeMesure'),
    style: {
      padding: 14,
      borderRadius: 14,
      background: T.surface,
      border: `1px solid ${T.rule}`,
      color: T.ink2,
      fontSize: 12,
      lineHeight: 1.5
    }
  }, breathTips().map((tip, i) => /*#__PURE__*/React.createElement("div", {
    key: i,
    style: {
      marginTop: i ? 6 : 0
    }
  }, "\xB7 ", tip)), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      marginTop: 8
    }
  }, t('uniteDeLAppareilParametres'))));
}
function VomitSafetyCard() {
  const link = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    padding: '0 14px',
    borderRadius: 10,
    background: T.surface2,
    color: T.ink,
    fontSize: 13,
    fontWeight: 600,
    textDecoration: 'none',
    border: `1px solid ${T.rule}`
  };
  return /*#__PURE__*/React.createElement("div", {
    role: "note",
    "aria-label": t('securite'),
    style: {
      padding: 14,
      borderRadius: 14,
      background: T.surface,
      border: `1px solid ${T.rule}`
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 13,
      lineHeight: 1.5
    }
  }, t('neRestePasSeulE')), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 8,
      marginTop: 10
    }
  }, /*#__PURE__*/React.createElement("a", {
    href: "tel:15",
    "aria-label": t('appelerLe15'),
    style: link
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.phone,
    size: 14
  }), " 15"), /*#__PURE__*/React.createElement("a", {
    href: "tel:112",
    "aria-label": t('appelerLe112'),
    style: link
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.phone,
    size: 14
  }), " 112")), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 11.5,
      marginTop: 8
    }
  }, t('noteDansLHistoriqueSans')));
}
function EditEntrySheet({
  entry,
  onClose
}) {
  const {
    categories
  } = useCategories();
  const ratings = useRatings();
  const raw = entry.raw || entry;
  const [name, setName] = React.useState(raw.name || '');
  const [qty, setQty] = React.useState(raw.quantity != null ? String(raw.quantity) : '');
  const [unit, setUnit] = React.useState(raw.unit || 'cL');
  const [alc, setAlc] = React.useState(raw.alcoholContent != null ? String(raw.alcoholContent) : '');
  const [cat, setCat] = React.useState(raw.category || '');
  const [date, setDate] = React.useState(raw.date || _now().date);
  const [time, setTime] = React.useState(raw.time || _now().time);
  // Heure de fin (v6) : '' = en cours (endedAt null) ou ancienne entrée sans
  // fin. `endEdit` null = pas touchée : elle suit le début (shiftedEndedAt).
  const [endEdit, setEndTime] = React.useState(null);
  const shifted = shiftedEndedAt(raw, date || raw.date, time || raw.time);
  const shiftedEnd = shifted ? new Date(shifted) : null;
  const endTime = endEdit != null ? endEdit : shiftedEnd && Number.isFinite(shiftedEnd.getTime()) ? localTime(shiftedEnd) : '';
  // Ratings are keyed by the canonical drink name; editing an entry's
  // rating moves the value to whatever name the user saves under.
  const [initialRating] = React.useState(ratings[ratingKey(raw.name)] || 0);
  const [rating, setRating] = React.useState(initialRating);
  // Lieu de CETTE entrée (par entrée, pas par famille). Rend la position
  // éditable depuis l'Historique : définir / re-localiser / retirer.
  // Écrite seulement si l'utilisateur y a touché : le GPS ou l'adresse peuvent
  // arriver pendant que la feuille est ouverte.
  const [loc, setLoc] = React.useState(raw.location || null);
  const [locTouched, setLocTouched] = React.useState(false);
  // Prix de CETTE entrée uniquement (ne touche jamais la référence de famille
  // ni les autres entrées).
  const [price, setPrice] = React.useState(raw.price != null ? String(raw.price) : '');
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState('');
  // Synchronous re-entry guards (save / delete) — `busy` disables the
  // buttons only a render later, so a fast double-tap would otherwise run
  // the mutation twice (e.g. delete → second call throws "introuvable").
  const savingRef = React.useRef(false);
  const removingRef = React.useRef(false);
  // Fermeture animée (sortie de sheet).
  const [closing, close] = useSheetClose(onClose);
  // Entrée touchée pendant sa suppression : la liste ne s'était pas encore
  // relue, il n'y a plus rien à modifier.
  const {
    all,
    loading
  } = useDrinks();
  const gone = !loading && !all.some(d => d.id === raw.id);
  React.useEffect(() => {
    if (gone) close();
  }, [gone, close]);
  const save = async () => {
    if (savingRef.current || removingRef.current) return;
    setErr('');
    if (!name.trim()) {
      setErr(t('leNomEstRequis'));
      return;
    }
    const qtyNum = parseDecimal(qty) || 0;
    if (qtyNum <= 0) {
      setErr(t('quantiteInvalide'));
      return;
    }
    if (!cat) {
      setErr(t('choisissezUneCategorie'));
      return;
    }
    const degreeError = alcoholError(alc);
    if (degreeError) {
      setErr(degreeError);
      return;
    }
    savingRef.current = true;
    setBusy(true);
    try {
      const finalName = name.trim();
      const priceNum = parseDecimal(price);
      const hasPrice = Number.isFinite(priceNum);
      await carryUncounted(raw, {
        name: finalName,
        alcoholContent: parseDecimal(alc)
      });
      await updateDrink(raw.id, {
        name: finalName,
        category: cat,
        quantity: qtyNum,
        unit,
        alcoholContent: parseDecimal(alc),
        // Champs natifs vidés ('') : on conserve la valeur d'origine de
        // l'entrée plutôt que d'écrire une date/heure fantôme.
        date: date || raw.date,
        time: time || raw.time,
        // Fin saisie → recalculée sur le (nouveau) début ; pas touchée → elle
        // le suit ; vide → inchangée.
        ...(endTime ? {
          endedAt: endEdit != null ? drinkEndedAtFor(date || raw.date, time || raw.time, endTime) : shifted
        } : null),
        ...(locTouched ? {
          location: loc
        } : null),
        price: hasPrice ? priceNum : null,
        // Saisir un AUTRE prix sur UNE entrée la rend personnalisée (protégée
        // des cascades de prix de référence) ; prix inchangé → statut inchangé.
        // Vider le champ la remet « au prix de référence » (price:null, suivra
        // de nouveau la réf.).
        priceIsCustom: hasPrice && (!!raw.priceIsCustom || String(raw.price) !== String(priceNum))
      });
      // Renaming the entry only changes this row's name; siblings in
      // the family keep theirs. The old-name rating stays valid as
      // long as ANY drink keeps that name, so we never wipe it here.
      await saveEditedRating(finalName, rating, initialRating, ratings);
      Toast.show(t('boissonModifiee'));
      close();
    } catch (e) {
      setErr(e && e.message ? e.message : t('erreur'));
    } finally {
      setBusy(false);
      savingRef.current = false;
    }
  };

  // Immediate delete + undo toast. Closing the sheet right away keeps
  // the user on the page they came from instead of navigating elsewhere.
  const remove = async () => {
    if (removingRef.current || savingRef.current) return;
    removingRef.current = true;
    setBusy(true);
    try {
      const row = await deleteDrinkWithSnapshot(raw.id);
      Toast.show(t('boissonSupprimee'), {
        undo: async () => {
          try {
            await restoreDrinks([row]);
            Toast.show(t('suppressionAnnulee'));
          } catch (err) {
            console.warn('AlcoNote: restoreDrinks failed', err);
            Toast.show(t('erreurLorsDeLAnnulation'));
          }
        }
      });
      close();
    } catch (e) {
      console.warn('AlcoNote: deleteDrinkWithSnapshot failed', e);
      setErr(e && e.message ? e.message : t('erreur'));
    } finally {
      setBusy(false);
      removingRef.current = false;
    }
  };
  return /*#__PURE__*/React.createElement(SheetOverlay, {
    onClose: close,
    closing: closing,
    label: t('modifierLEntree')
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.bg,
      borderRadius: '22px 22px 0 0',
      maxHeight: '92dvh',
      display: 'flex',
      flexDirection: 'column',
      borderTop: `1px solid ${T.rule}`,
      borderLeft: `1px solid ${T.rule}`,
      borderRight: `1px solid ${T.rule}`,
      overflowX: 'hidden'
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
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '8px 18px 14px'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 30
    }
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 22,
      color: T.ink,
      letterSpacing: -0.3,
      fontStyle: 'italic'
    }
  }, t('modifierLEntree')), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    "aria-label": t('fermer'),
    style: {
      width: 30,
      height: 30,
      borderRadius: 99,
      background: T.surface2,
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
      overflowY: 'auto',
      overflowX: 'hidden',
      padding: '0 18px 20px',
      flex: 1
    }
  }, /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('nom')
  }, /*#__PURE__*/React.createElement("input", {
    value: name,
    onChange: e => setName(e.target.value),
    "aria-label": t('nom'),
    style: inputS()
  })), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('categorie')
  }, /*#__PURE__*/React.createElement(CategoryChips, {
    categories: categories,
    value: cat,
    onChange: setCat
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: '1.2fr 1fr',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('quantite')
  }, /*#__PURE__*/React.createElement(NumberField, {
    value: qty,
    onChange: setQty,
    ariaLabel: t('quantite')
  }))), /*#__PURE__*/React.createElement("div", {
    style: {
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('unite')
  }, /*#__PURE__*/React.createElement(UnitToggle, {
    value: unit,
    onChange: setUnit
  })))), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('degreDAlcool2')
  }, /*#__PURE__*/React.createElement(NumberField, {
    value: alc,
    onChange: setAlc,
    step: "0.1",
    placeholder: t('n0SiSansAlcool'),
    ariaLabel: t('degreDAlcool')
  })), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('prixDeCetteEntreeOptionnel')
  }, /*#__PURE__*/React.createElement(NumberField, {
    value: price,
    onChange: setPrice,
    step: "0.1",
    suffix: "\u20AC",
    ariaLabel: t('prixDeLEntree')
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
      gap: 10,
      width: '100%'
    }
  }, /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('date')
  }, /*#__PURE__*/React.createElement("input", {
    type: "date",
    value: date,
    onChange: e => setDate(e.target.value),
    "aria-label": t('date'),
    style: {
      ...inputS(),
      padding: '10px 12px',
      minWidth: 0,
      maxWidth: '100%',
      width: '100%',
      minHeight: PICKER_MIN_H,
      WebkitAppearance: 'none',
      appearance: 'none'
    }
  })), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('debut')
  }, /*#__PURE__*/React.createElement(TimeField, {
    value: time,
    onChange: setTime,
    ariaLabel: t('heure')
  }))), /*#__PURE__*/React.createElement(FieldGroup, {
    label: raw.endedAt === null && !endTime ? t('finEnCours') : t('fin')
  }, /*#__PURE__*/React.createElement(TimeField, {
    value: endTime,
    onChange: setEndTime,
    ariaLabel: t('heureDeFin')
  })), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('note')
  }, /*#__PURE__*/React.createElement(RatingField, {
    value: rating,
    onChange: setRating
  })), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('lieu')
  }, /*#__PURE__*/React.createElement(LocationField, {
    value: loc,
    onChange: v => {
      setLoc(v);
      setLocTouched(true);
    }
  })), err && /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.accent2,
      background: T.dangerSoftBg,
      border: `1px solid ${T.dangerSoftBorder}`,
      padding: '8px 12px',
      borderRadius: 10,
      fontSize: 12,
      marginBottom: 10
    }
  }, err), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: busy ? undefined : remove,
    disabled: busy,
    style: {
      width: '100%',
      marginTop: 18,
      padding: '12px',
      textAlign: 'center',
      borderRadius: 12,
      background: T.dangerSoftBg,
      color: T.accent2,
      border: `1px solid ${T.dangerSoftBorder}`,
      fontSize: 12.5,
      fontWeight: 500,
      cursor: busy ? 'wait' : 'pointer',
      opacity: busy ? 0.5 : 1,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      fontFamily: 'inherit'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.trash,
    size: 13
  }), t('supprimerCetteEntree'))), /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '12px 18px calc(22px + env(safe-area-inset-bottom))',
      borderTop: `1px solid ${T.rule}`,
      display: 'flex',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    style: {
      flex: 1,
      padding: '14px',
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
    onClick: busy ? undefined : save,
    disabled: busy,
    style: {
      flex: 2,
      padding: '14px',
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

// Edit drink family sheet (change qty/unit/abv across all entries, delete all
// entries ; category applies to EVERY size of the drink, name to the sizes with
// the same degree). NOTE: no location field here — a
// location is per ENTRY (a family groups entries logged at different places),
// so the place is edited from EditEntrySheet, not at the family level.
function EditFamilySheet({
  family,
  onClose
}) {
  const {
    categories
  } = useCategories();
  const ratings = useRatings();
  const families = useFamilies();
  const [name, setName] = React.useState(family.name);
  const [qty, setQty] = React.useState(family.quantity != null ? String(family.quantity) : '');
  const [unit, setUnit] = React.useState(family.unit);
  const [alc, setAlc] = React.useState(family.alcohol != null ? String(family.alcohol) : '');
  const [cat, setCat] = React.useState(family.category);
  // Ratings are keyed by the canonical drink name (not per family / per
  // entry), so we seed from the current name's value and persist under
  // whatever name the user ends up saving. Renaming the family migrates
  // the rating to the new key.
  const [initialRating] = React.useState(ratings[ratingKey(family.name)] != null ? ratings[ratingKey(family.name)] : family.rating || 0);
  const [rating, setRating] = React.useState(initialRating);
  // Prix de référence de la famille (repris par le « + »). `applyToExisting` ⇒
  // au changement, applique aussi le nouveau prix aux boissons EXISTANTES qui
  // sont au prix de référence (les prix personnalisés sont toujours préservés).
  const [refPrice, setRefPrice] = React.useState(family.referencePrice != null ? String(family.referencePrice) : '');
  const [applyToExisting, setApplyToExisting] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState('');
  // Synchronous re-entry guards — a fast double-tap would otherwise run
  // updateFamily / deleteFamily twice before `busy` disables the buttons
  // (the second deleteFamily matches nothing → a misleading empty undo).
  const savingRef = React.useRef(false);
  const removingRef = React.useRef(false);
  // Fermeture animée (sortie de sheet).
  const [closing, close] = useSheetClose(onClose);
  const save = async () => {
    if (savingRef.current || removingRef.current) return;
    setErr('');
    if (!name.trim()) {
      setErr(t('leNomEstRequis'));
      return;
    }
    const qtyNum = parseDecimal(qty) || 0;
    if (qtyNum <= 0) {
      setErr(t('quantiteInvalide'));
      return;
    }
    if (!cat) {
      setErr(t('choisissezUneCategorie'));
      return;
    }
    const degreeError = alcoholError(alc);
    if (degreeError) {
      setErr(degreeError);
      return;
    }
    savingRef.current = true;
    setBusy(true);
    try {
      const finalName = name.trim();
      const renamed = finalName !== family.name;
      const abvNum = parseDecimal(alc);
      const refNum = parseDecimal(refPrice);
      const hasRef = Number.isFinite(refNum);
      // Le prix de référence a-t-il changé ? (null = pas de référence)
      const oldRefVal = family.referencePrice != null ? family.referencePrice : null;
      const newRefVal = hasRef ? refNum : null;
      const refChanged = newRefVal !== oldRefVal;
      const siblings = siblingFamilies(families, family, finalName);
      // Prix de référence et épingle suivent la nouvelle identité. Celle-ci peut
      // être une boisson EXISTANTE : son prix n'est remplacé que si le champ a été
      // modifié. `family` en dernier : sa nouvelle contenance peut être celle
      // d'une sœur, dont le prix prime. AVANT les boissons : ces clés se lisent
      // d'abord, et une lecture ratée doit tout annuler (réessayer reste possible).
      const newLike = {
        name: finalName,
        quantity: qtyNum,
        unit,
        alcohol: abvNum
      };
      for (const s of siblings) await moveFamilyKeys(s, {
        ...s,
        name: finalName
      });
      await moveFamilyKeys(family, newLike);
      // Toggle « Mettre à jour les boissons existantes » activé + prix changé ⇒
      // cascade sur les entrées AU PRIX DE RÉFÉRENCE uniquement (les prix
      // personnalisés sont préservés par `applyReferenceToFamily`). À faire AVANT
      // la cascade d'identité car l'appariement (`sameFamily`) se fait sur
      // l'identité d'origine.
      if (refChanged && applyToExisting) await applyReferenceToFamily(family, newRefVal);
      await updateFamily(family, {
        name: finalName,
        quantity: qtyNum,
        unit,
        alcoholContent: abvNum,
        category: cat
      }, siblings);
      if (refChanged) await setReferencePrice(newLike, newRefVal);
      // Migrate the rating to the new key when the family is renamed.
      // We previously zeroed `ratings[family.name]` unconditionally to
      // avoid resurrecting the old rating on a future re-add — but that
      // also clobbered the rating for any *other* family still sharing
      // the old name (e.g. "Pilsner" 25 cL vs "Pilsner" 50 cL). Now we
      // re-fetch the drinks list and only drop the orphan when no
      // sibling family keeps the old name.
      await saveEditedRating(finalName, rating, initialRating, ratings);
      if (renamed && ratings[ratingKey(family.name)] != null) {
        // Default to "still used" so a transient DB error doesn't
        // clobber the rating that a sibling family may still own. We
        // only wipe when we've positively confirmed no drink keeps
        // the old (canonical) name.
        let stillUsed = true;
        try {
          const all = await window.dbManager.getAllDrinks();
          stillUsed = all.some(d => ratingKey(d.name) === ratingKey(family.name));
        } catch (e) {
          console.warn('AlcoNote: orphan-rating check failed, keeping rating', e);
        }
        if (!stillUsed) await saveRating(family.name, 0);
      }
      Toast.show(t('boissonMiseAJour'));
      close();
    } catch (e) {
      setErr(e && e.message ? e.message : t('erreur'));
    } finally {
      setBusy(false);
      savingRef.current = false;
    }
  };

  // Wipe every entry of this family, surface an undo toast that can
  // re-add them all in one batch. Snapshot is captured before deletion
  // by `deleteFamily`, so the undo is fully reversible.
  const delAll = async () => {
    if (removingRef.current || savingRef.current) return;
    removingRef.current = true;
    setBusy(true);
    try {
      const {
        count,
        snapshot
      } = await deleteFamily(family);
      const label = count > 1 ? t('entreesSupprimees', {
        count: count
      }) : t('boissonSupprimee');
      Toast.show(label, {
        undo: async () => {
          try {
            await restoreDrinks(snapshot);
            Toast.show(t('suppressionAnnulee'));
          } catch (err) {
            console.warn('AlcoNote: restoreDrinks (family) failed', err);
            Toast.show(t('erreurLorsDeLAnnulation'));
          }
        }
      });
      close();
    } catch (e) {
      console.warn('AlcoNote: deleteFamily failed', e);
      setErr(e && e.message ? e.message : t('erreur'));
    } finally {
      setBusy(false);
      removingRef.current = false;
    }
  };

  // Impact live du prix de référence, affiché dans le toggle pour expliciter ce
  // qui sera modifié : entrées AU PRIX DE RÉFÉRENCE (mises à jour si le toggle
  // est actif) vs PERSONNALISÉES (toujours préservées). Le « dirty » compare la
  // saisie courante au prix de référence enregistré (même calcul qu'au submit).
  const refPricedCount = family.entries.filter(e => !(e.raw && e.raw.priceIsCustom)).length;
  const customCount = family.entries.length - refPricedCount;
  const liveRefNum = parseDecimal(refPrice);
  const liveNewVal = Number.isFinite(liveRefNum) ? liveRefNum : null;
  const liveOldVal = family.referencePrice != null ? family.referencePrice : null;
  const refDirty = liveNewVal !== liveOldVal;
  // Prix que `buildFamilies` reprendra si la référence est vidée sans toucher aux boissons.
  const fallback = family.entries.find(e => e.raw && e.raw.price != null && !e.raw.priceIsCustom);
  return /*#__PURE__*/React.createElement(SheetOverlay, {
    onClose: close,
    closing: closing,
    label: t('modifierLaBoisson')
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.bg,
      borderRadius: '22px 22px 0 0',
      maxHeight: '92dvh',
      display: 'flex',
      flexDirection: 'column',
      borderTop: `1px solid ${T.rule}`,
      borderLeft: `1px solid ${T.rule}`,
      borderRight: `1px solid ${T.rule}`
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
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '8px 18px 14px'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 30
    }
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 22,
      color: T.ink,
      letterSpacing: -0.3,
      fontStyle: 'italic'
    }
  }, t('modifierLaBoisson')), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    "aria-label": t('fermer'),
    style: {
      width: 30,
      height: 30,
      borderRadius: 99,
      background: T.surface2,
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
      overflow: 'auto',
      padding: '0 18px 20px',
      flex: 1
    }
  }, /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('nom')
  }, /*#__PURE__*/React.createElement("input", {
    value: name,
    onChange: e => setName(e.target.value),
    "aria-label": t('nom'),
    style: inputS()
  })), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('categorie')
  }, /*#__PURE__*/React.createElement(CategoryChips, {
    categories: categories,
    value: cat,
    onChange: setCat
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gridTemplateColumns: '1.2fr 1fr',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('quantite')
  }, /*#__PURE__*/React.createElement(NumberField, {
    value: qty,
    onChange: setQty,
    ariaLabel: t('quantite')
  })), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('unite')
  }, /*#__PURE__*/React.createElement(UnitToggle, {
    value: unit,
    onChange: setUnit
  }))), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('degreDAlcool2')
  }, /*#__PURE__*/React.createElement(NumberField, {
    value: alc,
    onChange: setAlc,
    step: "0.1",
    placeholder: t('n0SiSansAlcool'),
    ariaLabel: t('degreDAlcool')
  })), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('prixDeReferenceOptionnel')
  }, /*#__PURE__*/React.createElement(NumberField, {
    value: refPrice,
    onChange: setRefPrice,
    step: "0.1",
    suffix: "\u20AC",
    ariaLabel: t('prixDeReference')
  }), refPricedCount > 0 ? /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 8,
      background: T.surface,
      border: `1px solid ${T.rule}`,
      borderRadius: 12,
      overflow: 'hidden'
    }
  }, /*#__PURE__*/React.createElement(ToggleRow, {
    label: t('mettreAJourLesBoissons'),
    sub: t('auPrixDeReference', {
      refPricedCount: refPricedCount,
      v: customCount > 0 ? tn('personnaliseePreservee', customCount) : ''
    }),
    on: applyToExisting,
    onToggle: () => setApplyToExisting(v => !v),
    last: true
  })), refDirty && applyToExisting && /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 6,
      color: T.accent,
      fontSize: 11,
      letterSpacing: 0.2
    }
  }, tn('nBoissons', refPricedCount), " ", /*#__PURE__*/React.createElement("span", {
    style: {
      fontFamily: fontNum
    }
  }, "\u2192 ", liveNewVal != null ? fmtPrice(liveNewVal) : t('sansPrix'))), liveNewVal == null && !applyToExisting && fallback && /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 6,
      color: T.muted,
      fontSize: 11,
      lineHeight: 1.4
    }
  }, t('prixVideRepris', {
    price: fmtPrice(fallback.raw.price)
  }))) : /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 6,
      color: T.muted,
      fontSize: 11,
      lineHeight: 1.4
    }
  }, t('toutesLesEntreesOntUn'))), /*#__PURE__*/React.createElement(FieldGroup, {
    label: t('note')
  }, /*#__PURE__*/React.createElement(RatingField, {
    value: rating,
    onChange: setRating
  })), err && /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.accent2,
      background: T.dangerSoftBg,
      border: `1px solid ${T.dangerSoftBorder}`,
      padding: '8px 12px',
      borderRadius: 10,
      fontSize: 12,
      marginBottom: 10
    }
  }, err), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: busy ? undefined : delAll,
    disabled: busy,
    style: {
      width: '100%',
      marginTop: 18,
      padding: '12px',
      textAlign: 'center',
      borderRadius: 12,
      background: T.dangerSoftBg,
      color: T.accent2,
      border: `1px solid ${T.dangerSoftBorder}`,
      fontSize: 12.5,
      fontWeight: 500,
      cursor: busy ? 'wait' : 'pointer',
      opacity: busy ? 0.5 : 1,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      fontFamily: 'inherit'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.trash,
    size: 13
  }), t('supprimerToutesLesEntrees'))), /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '12px 18px calc(22px + env(safe-area-inset-bottom))',
      borderTop: `1px solid ${T.rule}`,
      display: 'flex',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    style: {
      flex: 1,
      padding: '14px',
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
    onClick: busy ? undefined : save,
    disabled: busy,
    style: {
      flex: 2,
      padding: '14px',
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
// ── Settings drawer ────────────────────────────────────────────────
const BACKUP_KINDS = {
  get auto() {
    return t('quotidienne');
  },
  get 'pre-import'() {
    return t('avantImport');
  },
  get 'pre-restore'() {
    return t('avantRestauration');
  },
  get 'pre-clear'() {
    return t('avantReinitialisation');
  },
  get 'pre-v5'() {
    return t('avantMiseAJour');
  },
  get 'pre-normalize-categories'() {
    return t('avantFusionDesCategories');
  }
};
function backupKind(label) {
  return BACKUP_KINDS[label] || t('sauvegarde');
}
function fmtBackupDate(d) {
  return `${fmtDateMedium(localDate(d))} ${d.getFullYear()} · ${localTime(d)}`;
}
function DataSettings({
  close
}) {
  const fileInput = React.useRef(null);
  const [mode, setMode] = React.useState('');
  const [file, setFile] = React.useState('');
  const [secret, setSecret] = React.useState('');
  const [problem, setProblem] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [backups, setBackups] = React.useState([]);
  const [picked, setPicked] = React.useState(null);
  const supported = !!window.crypto?.subtle;
  const change = (next = '', content = '') => {
    setMode(next);
    setPicked(null);
    setFile(content);
    setSecret('');
    setProblem('');
  };
  const run = async (action, failure) => {
    if (busy) return;
    setBusy(true);
    setProblem('');
    try {
      await action();
    } catch {
      setProblem(failure);
    } finally {
      setBusy(false);
    }
  };
  const download = () => run(async () => {
    const json = await window.dbManager.exportData();
    const url = URL.createObjectURL(new Blob([json], {
      type: 'application/json'
    }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `alconote-${localDate(new Date())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    Toast.show(t('donneesExportees'));
  }, t('exportImpossibleReessaieSansFermer'));
  const restore = async (text, password) => {
    const ok = await Confirm.ask({
      title: t('remplacerTesDonnees'),
      message: t('lImportRemplaceTonJournal'),
      confirmText: t('importer'),
      danger: true
    });
    if (!ok) return;
    await window.dbManager.importData(text, password);
    await window.shareEngine?.reload();
    window.dataBus.bump();
    change();
    Toast.show(t('donneesImportees'));
  };
  const onFile = ev => {
    const selected = ev.target.files[0];
    ev.target.value = '';
    if (!selected) return;
    change();
    run(async () => {
      const text = await selected.text();
      if (JSON.parse(text).format) change('import', text);else await restore(text);
    }, t('importImpossibleVerifieLeFichier'));
  };
  const erase = permanent => run(async () => {
    const ok = await Confirm.ask(permanent ? {
      title: t('effacerLesDonneesLocales'),
      message: t('leJournalLesSauvegardesLocales'),
      confirmText: t('effacerDefinitivement'),
      danger: true
    } : {
      title: t('reinitialiserLeJournal'),
      message: t('lesBoissonsCategoriesNotesEt'),
      confirmText: t('reinitialiser'),
      danger: true
    });
    if (!ok) return;
    if (permanent) {
      await window.shareEngine?.stopForErase();
      await window.dbManager.eraseDevice();
      window.location.reload();
    } else {
      await clearAllData();
      await window.shareEngine?.reload();
      Toast.show(t('journalReinitialise'));
      close();
    }
  }, t('effacementIncompletFermeLesAutres'));
  const openBackups = () => run(async () => {
    const list = await window.dbManager.listBackups();
    change('backups');
    setBackups(list);
  }, t('sauvegardesIllisiblesRechargeLApplic'));
  const restoreLocal = backup => run(async () => {
    const ok = await Confirm.ask({
      title: t('restaurerCetteSauvegarde'),
      message: t('tonJournalEtTesReglages', {
        backupDate: fmtBackupDate(backup.createdAt)
      }),
      confirmText: t('restaurer'),
      danger: true
    });
    if (!ok) return;
    await window.dbManager.restoreBackup(backup.id);
    await window.shareEngine?.reload();
    window.dataBus.bump();
    change();
    Toast.show(t('sauvegardeRestauree'));
  }, t('restaurationImpossibleTesDonneesN'));
  const hint = {
    color: T.ink2,
    fontSize: 13,
    lineHeight: 1.5
  };
  const action = {
    ...ghostButton,
    background: T.accent,
    color: T.accentInk,
    fontWeight: 600,
    width: '100%',
    padding: 12,
    borderRadius: 12,
    fontSize: 13,
    minHeight: 44,
    textAlign: 'center'
  };
  return /*#__PURE__*/React.createElement(SettingsGroup, {
    label: t('donnees')
  }, /*#__PURE__*/React.createElement("fieldset", {
    disabled: busy,
    style: {
      border: 0,
      padding: 0,
      margin: 0,
      minWidth: 0
    }
  }, !mode && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(SettingRow, {
    label: t('exporter'),
    icon: Ic.download,
    onClick: download
  }), /*#__PURE__*/React.createElement(SettingRow, {
    label: t('importer'),
    icon: Ic.upload,
    onClick: () => fileInput.current.click()
  }), /*#__PURE__*/React.createElement(SettingRow, {
    label: t('sauvegardesLocales'),
    icon: Ic.clockArrow,
    onClick: openBackups
  }), /*#__PURE__*/React.createElement(SettingRow, {
    label: t('toutEffacer'),
    danger: true,
    onClick: () => change('erase'),
    last: true
  })), mode === 'import' && /*#__PURE__*/React.createElement("div", {
    style: {
      padding: 14,
      display: 'grid',
      gap: 10,
      gridTemplateColumns: 'minmax(0, 1fr)'
    }
  }, /*#__PURE__*/React.createElement("strong", {
    style: hint
  }, t('fichierChiffre')), /*#__PURE__*/React.createElement("div", {
    style: hint
  }, t('ceFichierVientDUn')), supported ? /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("input", {
    type: "password",
    style: {
      ...inputS(),
      fontSize: 16
    },
    "aria-label": t('motDePasseDeSauvegarde'),
    autoComplete: "current-password",
    value: secret,
    onChange: e => setSecret(e.target.value),
    placeholder: t('motDePasse')
  }), /*#__PURE__*/React.createElement("button", {
    type: "button",
    style: action,
    onClick: () => run(() => restore(file, secret), t('motDePasseIncorrectOu'))
  }, busy ? t('enCours') : t('dechiffrerEtImporter'))) : /*#__PURE__*/React.createElement("div", {
    role: "alert",
    style: hint
  }, t('dechiffrementIndisponibleOuvreAlcono'))), mode === 'backups' && !picked && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    style: {
      ...hint,
      padding: 14
    }
  }, t('alconoteGardeSurCetAppareil')), backups.length === 0 && /*#__PURE__*/React.createElement("div", {
    style: {
      ...hint,
      color: T.muted,
      padding: '0 14px 14px'
    }
  }, t('aucuneSauvegardePourLInstant')), backups.map(b => /*#__PURE__*/React.createElement(SettingRow, {
    key: b.id,
    label: fmtBackupDate(b.createdAt),
    value: `${backupKind(b.label)} · ${b.valid ? tn('nBoissons', b.drinks) : t('illisible')}`,
    onClick: b.valid ? () => setPicked(b) : undefined
  }))), mode === 'backups' && picked && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: 14,
      display: 'grid',
      gap: 6
    }
  }, /*#__PURE__*/React.createElement("strong", {
    style: hint
  }, backupKind(picked.label), " \xB7 ", fmtBackupDate(picked.createdAt)), /*#__PURE__*/React.createElement("div", {
    style: hint
  }, tn('nBoissons', picked.drinks), ", ", tn('nCategories', picked.categories), ", ", tn('nNotes', picked.ratings), ".", picked.firstDate && t('duAu', {
    dateMedium: fmtDateMedium(picked.firstDate),
    v: picked.firstDate.slice(0, 4),
    dateMedium2: fmtDateMedium(picked.lastDate),
    v2: picked.lastDate.slice(0, 4)
  }))), /*#__PURE__*/React.createElement(SettingRow, {
    label: t('restaurerCetteSauvegarde2'),
    danger: true,
    onClick: () => restoreLocal(picked)
  }), /*#__PURE__*/React.createElement(SettingRow, {
    label: t('retourALaListe'),
    onClick: () => setPicked(null)
  })), mode === 'erase' && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    style: {
      ...hint,
      padding: 14
    }
  }, t('pourRetirerTesDonneesPartagees')), /*#__PURE__*/React.createElement(SettingRow, {
    label: t('reinitialiserEnGardantLesSauvegardes'),
    onClick: () => erase(false)
  }), /*#__PURE__*/React.createElement(SettingRow, {
    label: t('toutEffacerSurCetAppareil'),
    danger: true,
    onClick: () => erase(true)
  })), problem && /*#__PURE__*/React.createElement("div", {
    role: "alert",
    style: {
      ...hint,
      color: T.accent2,
      padding: 14
    }
  }, problem), mode && /*#__PURE__*/React.createElement(SettingRow, {
    label: t('annuler'),
    onClick: () => change(),
    last: true
  }), /*#__PURE__*/React.createElement("input", {
    ref: fileInput,
    type: "file",
    accept: ".json,application/json",
    style: {
      display: 'none'
    },
    onChange: onFile
  })));
}
function SettingsDrawer({
  open,
  onClose
}) {
  const settings = useSettings();
  const calib = useCalibration();
  // Read the running SW's reported version so the footer always
  // matches the cache actually shipping. Falls back to "—" when no
  // SW is registered (browser preview, file://).
  const swVersion = useSWVersion();
  // Fermeture animée (le tiroir repart vers la gauche) — ré-armée à l'ouverture.
  const [closing, startClose] = useSheetClose(onClose, open);
  // Retour système, Échap ou glisser : le champ disparaîtrait sans perdre le
  // focus, donc sans enregistrer (`ProfileRow`).
  const close = () => {
    document.activeElement?.blur();
    startClose();
  };
  if (!open) return null;
  const defaults = [];
  if (!Number(settings.userWeight)) defaults.push(`${DEFAULT_WEIGHT_KG} kg`);
  if (!['male', 'female'].includes(settings.userGender)) defaults.push(t('leCoefficientMasculin'));
  return /*#__PURE__*/React.createElement(SheetOverlay, {
    onClose: close,
    closing: closing,
    side: "left",
    label: t('parametres')
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.bg,
      width: 'min(360px, 100vw)',
      height: '100%',
      borderRight: `1px solid ${T.rule}`,
      display: 'flex',
      flexDirection: 'column'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: 'calc(36px + env(safe-area-inset-top)) 20px 18px',
      borderBottom: `1px solid ${T.rule}`,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontSize: 24,
      color: T.ink,
      letterSpacing: -0.4,
      fontStyle: 'italic'
    }
  }, t('parametres')), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    "aria-label": t('fermerLesParametres'),
    style: {
      width: 32,
      height: 32,
      borderRadius: 99,
      background: T.surface2,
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
      flex: 1,
      overflow: 'auto',
      padding: '14px 20px'
    }
  }, /*#__PURE__*/React.createElement(AccountSettings, null), /*#__PURE__*/React.createElement(SettingsGroup, {
    label: t('apparence')
  }, /*#__PURE__*/React.createElement(ThemePicker, null), /*#__PURE__*/React.createElement(LangPicker, {
    value: settings[LANG_SETTING_KEY] || 'auto',
    onChange: v => {
      setLang(v);
      saveSetting(LANG_SETTING_KEY, v).catch(toastError);
    }
  })), /*#__PURE__*/React.createElement(SettingsGroup, {
    label: t('profil')
  }, /*#__PURE__*/React.createElement(ProfileRow, {
    label: t('poidsKg'),
    numeric: true,
    min: 30,
    max: 200,
    step: 0.5,
    value: settings.userWeight != null ? String(settings.userWeight) : '',
    onSave: v => {
      const n = parseDecimal(v);
      saveSetting('userWeight', v && !isNaN(n) ? n : null).catch(toastError);
    }
  }), /*#__PURE__*/React.createElement(GenderPicker, {
    value: settings.userGender || '',
    onChange: v => saveSetting('userGender', v || null).catch(toastError)
  }), /*#__PURE__*/React.createElement(ProfileRow, {
    label: t('tailleCm'),
    numeric: true,
    min: 50,
    max: 250,
    step: 1,
    value: settings.userHeight != null ? String(settings.userHeight) : '',
    onSave: v => {
      const n = parseDecimal(v);
      saveSetting('userHeight', v && n > 0 ? Math.round(n) : null).catch(toastError);
    }
  }), /*#__PURE__*/React.createElement(BirthDateRow, {
    value: settings.userBirthDate || '',
    onSave: v => saveSetting('userBirthDate', v || null).catch(toastError)
  }), /*#__PURE__*/React.createElement(BreathUnitPicker, {
    value: settings['bac.breathUnit'] || BREATH_DEFAULT_UNIT,
    onChange: v => saveSetting('bac.breathUnit', v).catch(toastError),
    last: true
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink2,
      fontSize: 12,
      lineHeight: 1.5,
      padding: '0 14px 12px'
    }
  }, bacModelLine(settings, calib.calibration), defaults.length > 0 && /*#__PURE__*/React.createElement(React.Fragment, null, ' ', t('leCalculDAlcoolemieUtilise'), ' ', defaults.join(t('et')), "."))), /*#__PURE__*/React.createElement(SettingsGroup, {
    label: t('boissons')
  }, /*#__PURE__*/React.createElement(ToggleRow, {
    label: t('terminerMesBoissonsMoiMeme'),
    sub: t('terminerMesBoissonsMoiMemeSub'),
    on: settings[MANUAL_END_KEY] !== false,
    last: true,
    onToggle: () => saveSetting(MANUAL_END_KEY, settings[MANUAL_END_KEY] === false).catch(toastError)
  })), /*#__PURE__*/React.createElement(CompanionsSettings, null), /*#__PURE__*/React.createElement(DataSettings, {
    close: close
  }), /*#__PURE__*/React.createElement(SharingSection, null), /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 10,
      textAlign: 'center',
      padding: '24px 0',
      letterSpacing: 0.3
    }
  }, t('alconote'), ' ', swVersion || '—'))));
}
function ThemePicker() {
  useTheme();
  const current = T._name;
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 0
    },
    role: "radiogroup",
    "aria-label": t('theme')
  }, [['light', t('clair'), Ic.sun], ['dark', t('sombre'), Ic.moon]].map(([id, label, icon], i) => /*#__PURE__*/React.createElement("button", {
    key: id,
    type: "button",
    role: "radio",
    "aria-checked": current === id,
    onClick: () => applyTheme(id),
    style: {
      flex: 1,
      padding: '14px 0',
      textAlign: 'center',
      fontSize: 13,
      cursor: 'pointer',
      background: current === id ? T.accentSoft : 'transparent',
      color: current === id ? T.accent : T.ink2,
      fontWeight: current === id ? 600 : 400,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      borderTop: 'none',
      borderLeft: 'none',
      borderBottom: 'none',
      borderRight: i === 0 ? `1px solid ${T.rule}` : 'none',
      letterSpacing: -0.1,
      fontFamily: 'inherit'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: icon,
    size: 15
  }), label)));
}

// Langue de l'app (cahier v4 § 7) : Automatique (navigateur) · Français ·
// English — chaque langue écrite dans sa propre langue.
function LangPicker({
  value,
  onChange
}) {
  useTheme();
  useLang();
  const opts = [['auto', t('langAuto')], ['fr', t('langFr')], ['en', t('langEn')]];
  return /*#__PURE__*/React.createElement("div", {
    role: "radiogroup",
    "aria-label": t('langue'),
    style: {
      display: 'flex',
      borderTop: `1px solid ${T.rule}`
    }
  }, opts.map(([id, label], i) => /*#__PURE__*/React.createElement("button", {
    key: id,
    type: "button",
    role: "radio",
    "aria-checked": value === id,
    onClick: () => onChange(id),
    style: {
      flex: 1,
      padding: '14px 0',
      textAlign: 'center',
      fontSize: 13,
      cursor: 'pointer',
      background: value === id ? T.accentSoft : 'transparent',
      color: value === id ? T.accent : T.ink2,
      fontWeight: value === id ? 600 : 400,
      border: 'none',
      borderRight: i < opts.length - 1 ? `1px solid ${T.rule}` : 'none',
      letterSpacing: -0.1,
      fontFamily: 'inherit'
    }
  }, label)));
}

// Ligne « modèle utilisé » du profil (helper pur) : Watson si date de
// naissance et taille, sinon Widmark ; β retenu (sans calibration au lot 2).
function bacModelLine(settings, calibration = null) {
  const s = settings || {};
  const watson = bacUsesWatson({
    birthDate: s.userBirthDate,
    height: Number(s.userHeight)
  });
  const model = watson ? t('modeleWatson') : t('modeleWidmarkRenseigneTaDate');
  if (!calibration) return t('eliminationRetenueMgLH', {
    model: model,
    BAC_BETA0: BAC_BETA0
  });
  const {
    nights,
    points
  } = calibration;
  return t('eliminationRetenueMgLH2', {
    model: model,
    v: Math.round(calibration.beta)
  }) + t('soireeMesure', {
    nights: tn('nSoirees', nights),
    points: tn('nMesures', points)
  });
}

// Date de naissance : sélecteur natif, sans limite d'âge ; seule une date
// future est refusée. Publiée au groupe seulement avec le partage de l'alcoolémie.
function BirthDateRow({
  value,
  onSave,
  last
}) {
  const [v, setV] = React.useState(value);
  const [err, setErr] = React.useState('');
  React.useEffect(() => setV(value), [value]);
  const commit = next => {
    setV(next);
    if (next && next > localDate(new Date())) {
      setErr(t('dateDansLeFutur'));
      return;
    }
    setErr('');
    if (next !== value) onSave(next);
  };
  return /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '10px 14px',
      borderBottom: last ? 'none' : `1px solid ${T.rule}`
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.ink,
      fontSize: 13.5,
      letterSpacing: -0.1
    }
  }, t('dateDeNaissance')), /*#__PURE__*/React.createElement("input", {
    type: "date",
    value: v,
    max: localDate(new Date()),
    "aria-label": t('dateDeNaissance'),
    onChange: e => commit(e.target.value),
    style: {
      width: 150,
      minHeight: PICKER_MIN_H_COMPACT,
      boxSizing: 'border-box',
      background: T.surface2,
      border: `1px solid ${err ? T.accent2 : T.rule}`,
      borderRadius: 8,
      padding: '6px 10px',
      color: T.ink,
      fontSize: 13,
      fontFamily: fontNum,
      outline: 'none',
      WebkitAppearance: 'none',
      appearance: 'none'
    }
  })), err && /*#__PURE__*/React.createElement("div", {
    role: "alert",
    style: {
      color: T.accent2,
      fontSize: 12,
      marginTop: 6
    }
  }, err));
}
function ProfileRow({
  label,
  value,
  onSave,
  last,
  numeric,
  step,
  min,
  max,
  ...inputProps
}) {
  const [v, setV] = React.useState(value);
  React.useEffect(() => setV(value), [value]);
  // Hors bornes (taille « 1,80 ») : refusé, l'ancienne valeur revient. Un toast,
  // visible aussi quand c'est la fermeture du tiroir qui valide le champ.
  const commit = () => {
    const n = parseDecimal(v);
    if (numeric && v && !(n >= min && n <= max)) {
      setV(value);
      Toast.show(t('valeurHorsLimites', {
        label,
        min,
        max
      }));
      return;
    }
    onSave(v);
  };
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '10px 14px',
      borderBottom: last ? 'none' : `1px solid ${T.rule}`,
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.ink,
      fontSize: 13.5,
      letterSpacing: -0.1
    }
  }, label), numeric ?
  /*#__PURE__*/
  // Numeric profile fields (e.g. weight) get the decimal keypad and
  // accept a comma or a dot. Save on blur (the input's blur bubbles).
  React.createElement(NumberField, {
    value: v,
    onChange: setV,
    onBlur: commit,
    ariaLabel: label,
    step: step,
    min: min,
    max: max,
    placeholder: "",
    style: {
      width: 80,
      padding: '6px 10px',
      fontSize: 13,
      textAlign: 'right',
      borderRadius: 8
    }
  }) : /*#__PURE__*/React.createElement("input", _extends({
    value: v,
    onChange: e => setV(e.target.value),
    onBlur: commit,
    "aria-label": label
  }, inputProps, {
    style: {
      width: 80,
      background: T.surface2,
      border: `1px solid ${T.rule}`,
      borderRadius: 8,
      padding: '6px 10px',
      color: T.ink,
      fontSize: 13,
      fontFamily: fontSans,
      outline: 'none',
      textAlign: 'right'
    }
  })));
}
function GenderPicker({
  value,
  onChange,
  last
}) {
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '10px 14px',
      borderBottom: last ? 'none' : `1px solid ${T.rule}`,
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.ink,
      fontSize: 13.5,
      letterSpacing: -0.1
    }
  }, t('sexe')), /*#__PURE__*/React.createElement("div", {
    role: "radiogroup",
    "aria-label": t('sexe'),
    style: {
      display: 'flex',
      gap: 4,
      padding: 3,
      background: T.surface2,
      borderRadius: 10,
      border: `1px solid ${T.rule}`
    }
  }, [['', '—'], ['male', t('homme')], ['female', t('femme')]].map(([k, label]) => /*#__PURE__*/React.createElement("button", {
    key: k || 'none',
    type: "button",
    role: "radio",
    "aria-checked": value === k,
    onClick: () => onChange(k),
    style: {
      padding: '6px 10px',
      borderRadius: 7,
      textAlign: 'center',
      fontSize: 11,
      cursor: 'pointer',
      letterSpacing: -0.1,
      background: value === k ? T.ink : 'transparent',
      color: value === k ? T.bg : T.ink2,
      fontWeight: value === k ? 600 : 400,
      minWidth: 38,
      border: 'none',
      fontFamily: 'inherit'
    }
  }, label))));
}

// Unité affichée par l'éthylotest (cahier v4 § 5.4), réglage `bac.breathUnit`.
const BREATH_UNIT_SHORT = {
  get air_mgl() {
    return t('mgLAir');
  },
  blood_gl: 'g/L',
  permille: '‰',
  pct: '%'
};
function BreathUnitPicker({
  value,
  onChange,
  last
}) {
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '10px 14px',
      borderBottom: last ? 'none' : `1px solid ${T.rule}`,
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.ink,
      fontSize: 13.5,
      letterSpacing: -0.1
    }
  }, t('ethylotest')), /*#__PURE__*/React.createElement("div", {
    role: "radiogroup",
    "aria-label": t('uniteDeLEthylotest'),
    style: {
      display: 'flex',
      gap: 4,
      padding: 3,
      background: T.surface2,
      borderRadius: 10,
      border: `1px solid ${T.rule}`
    }
  }, Object.keys(BREATH_UNITS).map(k => /*#__PURE__*/React.createElement("button", {
    key: k,
    type: "button",
    role: "radio",
    "aria-checked": value === k,
    "aria-label": breathUnitLabel(k),
    onClick: () => onChange(k),
    style: {
      padding: '6px 8px',
      borderRadius: 7,
      textAlign: 'center',
      fontSize: 11,
      cursor: 'pointer',
      letterSpacing: -0.1,
      background: value === k ? T.ink : 'transparent',
      color: value === k ? T.bg : T.ink2,
      fontWeight: value === k ? 600 : 400,
      minWidth: 32,
      border: 'none',
      fontFamily: 'inherit'
    }
  }, BREATH_UNIT_SHORT[k]))));
}
function SettingsGroup({
  label,
  children
}) {
  return /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 20
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 10,
      letterSpacing: 1.4,
      textTransform: 'uppercase',
      color: T.muted,
      fontWeight: 500,
      marginBottom: 8,
      padding: '0 4px'
    }
  }, label), /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.surface,
      border: `1px solid ${T.rule}`,
      borderRadius: 14,
      overflow: 'hidden'
    }
  }, children));
}
function SettingRow({
  label,
  value,
  icon,
  danger,
  last,
  onClick
}) {
  const Tag = onClick ? 'button' : 'div';
  const extra = onClick ? {
    type: 'button'
  } : {};
  return /*#__PURE__*/React.createElement(Tag, _extends({}, extra, {
    onClick: onClick,
    style: {
      width: '100%',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '12px 14px',
      borderTop: 'none',
      borderLeft: 'none',
      borderRight: 'none',
      borderBottom: last ? 'none' : `1px solid ${T.rule}`,
      cursor: onClick ? 'pointer' : 'default',
      gap: 10,
      background: 'transparent',
      fontFamily: 'inherit',
      color: 'inherit',
      textAlign: 'left'
    }
  }), /*#__PURE__*/React.createElement("span", {
    style: {
      color: danger ? T.accent2 : T.ink,
      fontSize: 13.5,
      letterSpacing: -0.1,
      display: 'flex',
      alignItems: 'center',
      gap: 10
    }
  }, icon && /*#__PURE__*/React.createElement(SvgIcon, {
    icon: icon,
    size: 14,
    color: T.muted
  }), label), value !== undefined && /*#__PURE__*/React.createElement("span", {
    style: {
      color: T.muted,
      fontSize: 12.5
    }
  }, value));
}
// Interrupteur (switch) DA : options de partage, fiche d'une boisson à 0 %.
function ToggleRow({
  label,
  sub,
  on,
  onToggle,
  last
}) {
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '12px 14px',
      borderBottom: last ? 'none' : `1px solid ${T.rule}`,
      gap: 12
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.ink,
      fontSize: 13.5,
      letterSpacing: -0.1
    }
  }, label), sub && /*#__PURE__*/React.createElement("div", {
    style: {
      color: T.muted,
      fontSize: 11,
      marginTop: 2,
      lineHeight: 1.4
    }
  }, sub)), /*#__PURE__*/React.createElement("button", {
    type: "button",
    role: "switch",
    "aria-checked": on,
    "aria-label": label,
    onClick: onToggle,
    style: {
      width: 42,
      height: 25,
      borderRadius: 99,
      flexShrink: 0,
      position: 'relative',
      cursor: 'pointer',
      padding: 0,
      fontFamily: 'inherit',
      background: on ? T.accent : T.surface3,
      border: `1px solid ${on ? T.accent : T.rule}`,
      transition: `background ${MOTION.base}ms ${MOTION.ease}, border-color ${MOTION.base}ms ${MOTION.ease}`
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      position: 'absolute',
      top: 2,
      left: 2,
      width: 19,
      height: 19,
      borderRadius: 99,
      background: on ? T.accentInk : T.muted,
      transform: `translate3d(${on ? 17 : 0}px, 0, 0)`,
      transition: `transform ${MOTION.base}ms ${MOTION.easeOut}, background ${MOTION.base}ms ${MOTION.ease}`
    }
  })));
}

// Section « Partage entre amis » du tiroir Paramètres.
function SharingSection() {
  const s = useShare();
  if (!s.available) return null;
  const onToggleEnabled = async () => {
    if (!s.enabled) {
      const ok = await Confirm.ask({
        title: t('activerLePartageEntreAmis'),
        message: t('tesBoissonsSansLocalisationEt2'),
        confirmText: t('activer')
      });
      if (!ok) return;
    }
    await shareEngine.setEnabled(!s.enabled).catch(e => Toast.show(shareErrorMessage(e)));
  };
  const onToggleBac = async () => {
    if (!s.shareBac) {
      const ok = await Confirm.ask({
        title: t('partagerTonAlcoolemie'),
        message: t('pourEstimerTonTauxD'),
        confirmText: t('partager')
      });
      if (!ok) return;
    }
    await shareEngine.setShareBac(!s.shareBac).catch(toastError);
  };
  const onToggleProximity = async () => {
    if (!s.proximity) {
      const ok = await Confirm.ask({
        title: t('activerLaProximite'),
        message: t('proximiteExplication'),
        confirmText: t('activer')
      });
      if (!ok) return;
      if (!(await ensureGeoConsent())) {
        Toast.show(t('proximiteSansLocalisation'));
        return;
      }
    }
    await shareEngine.setProximity(!s.proximity).catch(toastError);
  };
  const onToggleHistory = async () => {
    if (s.shareHistory) {
      const ok = await Confirm.ask({
        title: t('nePlusPartagerTonHistorique'),
        message: t('tesBoissonsSerontRetireesDu'),
        confirmText: t('retirer'),
        danger: true
      });
      if (!ok) return;
    }
    await shareEngine.setShareHistory(!s.shareHistory).catch(toastError);
  };
  const onCreate = async () => {
    try {
      await shareEngine.createGroup();
      Toast.show(t('groupeCree'));
    } catch (e) {
      Toast.show(shareErrorMessage(e));
    }
  };
  const onLeave = async () => {
    const ok = await Confirm.ask({
      title: t('quitterLeGroupe'),
      message: t('tesDonneesPartageesSerontRetirees2'),
      confirmText: t('quitter'),
      danger: true
    });
    if (!ok) return;
    try {
      await shareEngine.leaveGroup();
      Toast.show(t('groupeQuitte'));
    } catch (e) {
      Toast.show(shareErrorMessage(e));
    }
  };
  // Copier le code d'invitation — en le RÉCUPÉRANT d'abord s'il manque. Le
  // code local n'est qu'un cache (perdu à la réinstallation, absent quand on a
  // rejoint depuis un autre appareil) : sans cette récupération, la ligne
  // affichait « — » et le groupe devenait impossible à faire rejoindre.
  const onCopyCode = async () => {
    let code = s.inviteCode;
    if (!code) {
      try {
        code = await shareEngine.ensureInviteCode({
          force: true
        });
      } catch (e) {
        code = null;
      }
      if (!code) {
        Toast.show(t('codeDInvitationIndisponibleReessaie'));
        return;
      }
    }
    try {
      await navigator.clipboard.writeText(code);
      Toast.show(t('codeCopie'));
    } catch (e) {
      Toast.show(code);
    }
  };
  const memberCount = (s.members || []).filter(m => m.userId !== s.userId).length;

  // Le partage exige un compte, sauf pour une ancienne identité déjà en groupe.
  if (!hasAccount() && !s.groupId) {
    return /*#__PURE__*/React.createElement(SettingsGroup, {
      label: t('partageEntreAmis')
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        color: T.ink2,
        fontSize: 13,
        lineHeight: 1.5,
        padding: '12px 14px'
      }
    }, t('connecteToiSectionCompteEn')));
  }
  return /*#__PURE__*/React.createElement(SettingsGroup, {
    label: t('partageEntreAmis')
  }, /*#__PURE__*/React.createElement(ToggleRow, {
    label: t('activerLePartage'),
    sub: t('boissonsSansLieuNiPrix'),
    on: s.enabled,
    onToggle: onToggleEnabled,
    last: !s.enabled
  }), s.enabled && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(ProfileRow, {
    label: t('pseudo'),
    value: s.displayName || '',
    onSave: v => shareEngine.setDisplayName(v).catch(toastError)
  }), /*#__PURE__*/React.createElement(ToggleRow, {
    label: t('historiqueDetaille'),
    sub: t('chaqueBoissonNomQuantiteDegre'),
    on: s.shareHistory,
    onToggle: onToggleHistory
  }), s.shareHistory && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(ToggleRow, {
    label: t('notes'),
    sub: t('tesEtoilesSurChaqueBoisson'),
    on: s.shareRatings,
    onToggle: () => shareEngine.setShareRatings(!s.shareRatings).catch(toastError)
  }), /*#__PURE__*/React.createElement(ToggleRow, {
    label: t('partagerMonAlcoolemie'),
    sub: t('partageToutLeCalcul'),
    on: s.shareBac,
    onToggle: onToggleBac
  })), s.groupId && s.bacColumns && /*#__PURE__*/React.createElement(ToggleRow, {
    label: t('proposerLesAmisProches'),
    sub: t('proposerLesAmisProchesSub'),
    on: s.proximity,
    onToggle: onToggleProximity
  }), !s.groupId ? /*#__PURE__*/React.createElement(SettingRow, {
    label: t('creerUnGroupe'),
    icon: Ic.users,
    onClick: onCreate,
    last: true
  }) : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(SettingRow, {
    label: t('codeDInvitation'),
    value: s.inviteCode || '—',
    onClick: onCopyCode
  }), /*#__PURE__*/React.createElement(SettingRow, {
    label: t('membres'),
    value: String(memberCount)
  }), /*#__PURE__*/React.createElement(SettingRow, {
    label: t('quitterLeGroupe2'),
    danger: true,
    onClick: onLeave,
    last: true
  }))));
}
Object.assign(window, {
  AddDrinkSheet,
  ScannerSheet,
  DrinkDetailSheet,
  EditFamilySheet,
  EditEntrySheet,
  SettingsDrawer,
  ImpactStat,
  FactCell,
  drinkEndedAtFor,
  shiftedEndedAt,
  bacModelLine,
  BirthDateRow,
  EventSheet,
  VomitSafetyCard,
  BreathFields,
  BreathUnitPicker,
  breathTips,
  ThemePicker,
  ProfileRow,
  GenderPicker,
  SettingsGroup,
  SettingRow,
  ToggleRow,
  SharingSection,
  backupKind,
  fmtBackupDate
});