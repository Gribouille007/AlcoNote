// modals.jsx — Add drink, drink detail, settings drawer, scanner overlay

function _now() {
  const d = new Date();
  return { date: localDate(d), time: localTime(d) };
}

// `inputS` (input base style), `FieldGroup`, `NumberField`, `CategoryChips`,
// `UnitToggle` and `RatingField` now live in shared.jsx (loaded first) and are
// available as globals here — see docs/ui.md › Formulaires.

function ImpactStat({ big, unit, accent }) {
  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{
        fontFamily: fontSerif, fontSize: 22, color: accent ? T.accent : T.ink,
        letterSpacing: -0.3, lineHeight: 1,
      }}>{big}</div>
      <div style={{
        fontSize: 10, color: T.muted, marginTop: 4, letterSpacing: 0.3,
        textTransform: 'uppercase',
      }}>{unit}</div>
    </div>
  );
}

// Le zéro doit être explicite. Un résultat de scan incomplet reste à saisir.
function alcoholError(value) {
  if (!String(value ?? '').trim()) return 'Indique le degré d’alcool ou saisis 0 pour une boisson sans alcool.';
  const n = parseDecimal(value);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? '' : 'Degré d’alcool invalide (0–100 %)';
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
  if (end < start) end += 86400_000;
  return new Date(end).toISOString();
}

function AddDrinkSheet({ open, prefill, startScan = false, lockedCategory = null, onClose }) {
  const { categories } = useCategories();
  const { drinks } = useDrinks();
  const families = useFamilies();
  // Catégorie verrouillée affichée → teinte de catégorie (repaint palette).
  useCatPalette();
  // Autocomplétion du nom : visible pendant la frappe, masquée dès qu'une
  // suggestion est appliquée (ré-affichée à la frappe suivante).
  const [suggestOpen, setSuggestOpen] = React.useState(false);
  const [scan, setScan] = React.useState(false);
  const [barcode, setBarcode] = React.useState(null);
  // Enregistrer le Retour du scanner après celui du formulaire sous-jacent.
  React.useEffect(() => { if (startScan) setScan(true); }, [startScan]);
  const [name, setName] = React.useState('');
  const [cat, setCat] = React.useState('');
  const [qty, setQty] = React.useState('');
  const [unit, setUnit] = React.useState('cL');
  const [alc, setAlc] = React.useState('');
  const [date, setDate] = React.useState(() => _now().date);
  const [time, setTime] = React.useState(() => _now().time);
  // « Déjà finie » : saisie après coup avec une heure de fin. Sinon la boisson
  // est EN COURS (endedAt = null) jusqu'au bouton « Fini » du bandeau.
  const [already, setAlready] = React.useState(false);
  const [endTime, setEndTime] = React.useState(() => _now().time);
  const [rating, setRating] = React.useState(0);
  // Compagnons (uid de `people`) : repris de la boisson précédente tant que
  // la session est ouverte (cf. companionsCarryOver).
  const [companions, setCompanions] = React.useState([]);
  const settingsForBac = useSettings();
  const bacOptsForCarry = useBacOpts();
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
    setDate(n.date); setTime(n.time); setErr(''); setBusy(false);
    setAlready(false); setEndTime(n.time);
    submittingRef.current = false;
    setLoc(null); setLocTouched(false);
    setBarcode(null);
    setPriceAuto(true);
    setSuggestOpen(false);
    {
      const { weight, gender } = widmarkParams(settingsForBac);
      setCompanions(companionsCarryOver(cachedBACSessions(drinks, weight, gender, bacOptsForCarry)));
    }
    if (prefill) {
      // NumberField state stays a string — coerce prefilled numbers so the
      // controlled input never flips number↔string mid-edit.
      setName(prefill.name || '');
      setCat(prefill.category || '');
      setQty(prefill.quantity != null ? String(prefill.quantity) : '');
      setUnit(prefill.unit || 'cL');
      setAlc(prefill.alcohol != null ? String(prefill.alcohol)
            : prefill.alcoholContent != null ? String(prefill.alcoholContent) : '');
      setRating(prefill.rating || 0);
      setPrice(prefill.referencePrice != null ? String(prefill.referencePrice) : '');
      setPriceIsReference(true);
    } else {
      setName(''); setQty(''); setUnit('cL'); setAlc(''); setRating(0);
      setCat(lockedCategory || '');
      setPrice(''); setPriceIsReference(true);
    }
  }, [open, prefill, lockedCategory]);

  // Backfill the category from the loaded categories list as soon as it
  // becomes available (handles the case where the sheet opens before the
  // first useCategories() resolution). Only applied when the user has not
  // chosen one yet.
  React.useEffect(() => {
    if (!open || prefill) return;
    if (lockedCategory) { if (cat !== lockedCategory) setCat(lockedCategory); return; }
    if (!cat && categories.length > 0) setCat(lastUsedCategory(drinks, categories));
  }, [open, prefill, lockedCategory, categories, drinks, cat]);

  // Variantes connues correspondant au nom tapé (cf. suggestFamiliesForName).
  // Masquées quand la saisie désigne déjà exactement le formulaire courant.
  const nameSuggestions = React.useMemo(() => {
    if (!open || !suggestOpen) return [];
    const list = suggestFamiliesForName(families, name, { category: lockedCategory });
    const q = parseDecimal(qty), a = parseDecimal(alc);
    const same = (f) => (f.name || '').trim().toLowerCase() === name.trim().toLowerCase()
      && f.quantity === q && f.unit === unit && (f.alcohol || 0) === a;
    return list.length === 1 && same(list[0]) ? [] : list;
  }, [open, suggestOpen, families, name, lockedCategory, qty, unit, alc]);

  // Applique une variante connue : remplit tout (catégorie sauf si imposée,
  // contenance, degré, note) ; le prix repasse en auto → prix habituel exact.
  const applySuggestion = (f) => {
    setBarcode(null);
    setName(f.name || '');
    if (!lockedCategory && f.category) {
      const hit = categories.find(c => canonicalCat(c.name) === canonicalCat(f.category));
      setCat(hit ? hit.name : f.category);
    }
    setQty(f.quantity != null ? String(f.quantity) : '');
    setUnit(f.unit || 'cL');
    setAlc(f.alcohol != null ? String(f.alcohol) : '');
    if (f.rating) setRating(f.rating);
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

  if (!open) return null;

  // parseDecimal accepts a comma OR a dot (see shared.jsx) — `Number()`
  // returned NaN on "5,5" typed with a French keypad.
  const qtyNum = parseDecimal(qty) || 0;
  const alcNum = parseDecimal(alc);
  // Use the shared toCl so non-canonical units (e.g. "ml" coming from
  // a scanner result) are converted correctly instead of being treated
  // as cL by a local case-sensitive ternary.
  const volCl = toCl(qtyNum, unit);
  const g = +(ethanolGrams(volCl, alcNum)).toFixed(1);

  const submit = async () => {
    if (submittingRef.current) return;
    setErr('');
    if (!name.trim()) { setErr('Le nom de la boisson est requis'); return; }
    if (!cat) { setErr('Choisissez une catégorie'); return; }
    if (!qtyNum || qtyNum <= 0) { setErr('Quantité invalide'); return; }
    if (barcode && !Number.isFinite(parseDecimal(alc))) {
      setErr('Vérifie le degré sur l’étiquette. Indique 0 pour une boisson sans alcool.');
      return;
    }
    const degreeError = alcoholError(alc);
    if (degreeError) { setErr(degreeError); return; }
    submittingRef.current = true;
    setBusy(true);
    try {
      const drinkName = name.trim();
      const priceNum = parseDecimal(price);   // NaN si vide
      const hasPrice = Number.isFinite(priceNum);
      // Catégorie nommée dans le formulaire (« + Nouvelle », ou proposée par
      // le scan) : créée maintenant, au moment où l'utilisateur enregistre.
      const category = await ensureCategory(cat);
      const startDate = date || _now().date, startTime = time || _now().time;
      const endedAt = drinkEndedAtFor(startDate, startTime, already ? (endTime || startTime) : null);
      const created = await addDrink({
        endedAt,
        name: drinkName, category, quantity: qtyNum, barcode,
        unit, alcoholContent: alcNum,
        // Les champs natifs date/heure peuvent être VIDÉS par l'utilisateur
        // ('' remonté par l'input) : on retombe sur l'instant courant plutôt
        // que d'écrire une date/heure fantôme (BAC et historique faussés).
        date: date || _now().date, time: time || _now().time,
        location: locTouched ? loc : null,
        price: hasPrice ? priceNum : null,
        // « Prix habituel » coché ⇒ au prix de référence (suit les cascades) ;
        // décoché ⇒ prix personnalisé (jamais écrasé par un changement de réf.).
        priceIsCustom: hasPrice && !priceIsReference,
        with: companions,
      });
      if (rating > 0) await saveRating(drinkName, rating);
      // « Prix habituel » coché + valide ⇒ (re)définit la référence de la
      // famille (reprise par le « + »). Décoché ⇒ entrée seule, réf. inchangée.
      if (priceIsReference && hasPrice) {
        await setReferencePrice({ name: drinkName, quantity: qtyNum, unit, alcohol: alcNum }, priceNum);
      }
      Toast.show(endedAt === null ? `« ${drinkName} » en cours` : `« ${drinkName} » ajoutée`);
      close();
      // Géolocalisation fiable et non bloquante (centralisée dans data.jsx :
      // survit à la fermeture, reverse-geocode borné + retry). Un lieu
      // choisi/retiré explicitement (`locTouched`) est respecté.
      if (!locTouched && created && created.id != null) attachLocationToDrink(created.id, created.uid);
    } catch (e) {
      setErr(e && e.message ? e.message : 'Erreur lors de l\'ajout');
    } finally {
      setBusy(false);
      submittingRef.current = false;
    }
  };

  return (
    <SheetOverlay onClose={close} closing={closing} label="Nouvelle boisson">
      <div style={{
        background: T.bg, borderRadius: '22px 22px 0 0', padding: '10px 0 0',
        maxHeight: '92dvh', display: 'flex', flexDirection: 'column',
        borderTop: `1px solid ${T.rule}`,
        borderLeft: `1px solid ${T.rule}`,
        borderRight: `1px solid ${T.rule}`,
        overflowX: 'hidden',
      }}>
        <div style={{ display: 'grid', placeItems: 'center', padding: '6px 0 4px' }}>
          <div style={{ width: 42, height: 4, borderRadius: 99, background: T.rule }}/>
        </div>
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '8px 18px 14px',
        }}>
          <div style={{ width: 30 }}/>
          <div style={{
            fontFamily: fontSerif, fontSize: 22, color: T.ink,
            letterSpacing: -0.3, fontStyle: 'italic',
          }}>Nouvelle boisson</div>
          <button type="button" onClick={close} aria-label="Fermer" style={{
            width: 30, height: 30, borderRadius: 99, background: T.surface2,
            display: 'grid', placeItems: 'center', color: T.ink2, cursor: 'pointer',
            border: 'none', padding: 0, fontFamily: 'inherit',
          }}>
            <SvgIcon icon={Ic.close} size={14} />
          </button>
        </div>

        <div style={{ overflowY: 'auto', overflowX: 'hidden', padding: '0 18px 20px', flex: 1 }}>
          <button type="button" onClick={() => setScan(true)} aria-label="Scanner un code-barres" style={{
            ...ghostButton, width: '100%', textAlign: 'left',
            background: `linear-gradient(135deg, ${T.accentSoft}, ${T.surface})`,
            border: `1px solid ${T.rule}`, borderRadius: 16, padding: 16,
            display: 'flex', alignItems: 'center', gap: 14,
            cursor: 'pointer', marginBottom: 18, position: 'relative', overflow: 'hidden',
          }}>
            <div style={{
              width: 48, height: 48, borderRadius: 14, background: T.accent,
              display: 'grid', placeItems: 'center', color: T.accentInk, flexShrink: 0,
            }}>
              <SvgIcon icon={Ic.scan} size={22} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ color: T.ink, fontSize: 14, fontWeight: 500, letterSpacing: -0.1 }}>
                Scanner un code-barres
              </div>
              <div style={{ color: T.muted, fontSize: 11.5, marginTop: 3, letterSpacing: 0.1 }}>
                {barcode ? 'Code associé · ' + barcode : 'Caméra ou saisie du numéro'}
              </div>
            </div>
            <SvgIcon icon={Ic.chevR} size={14} color={T.muted} />
          </button>

          {barcode && <button type="button" onClick={() => setBarcode(null)} style={{
            ...ghostButton, color: T.ink2, minHeight: 40, marginBottom: 8, fontSize: 13,
          }}>Détacher le code-barres</button>}
          <FieldGroup label="Boisson">
            <input value={name} onChange={e => { setName(e.target.value); setSuggestOpen(true); }}
              placeholder="Ex. Pilsner Urquell" aria-label="Boisson"
              autoComplete="off" style={inputS()} />
            {nameSuggestions.length > 0 && (
              <div role="listbox" aria-label="Boissons connues" style={{
                marginTop: 6, background: T.surface2, border: `1px solid ${T.rule}`,
                borderRadius: 12, overflow: 'hidden',
              }}>
                {nameSuggestions.map((f, i) => (
                  <button key={f.id} type="button" role="option" aria-selected={false}
                    onClick={() => applySuggestion(f)}
                    aria-label={`Utiliser ${f.name}, ${f.quantity} ${f.unit}, ${f.alcohol}°`}
                    style={{
                      ...ghostButton, width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                      padding: '10px 12px', textAlign: 'left',
                      borderBottom: i === nameSuggestions.length - 1 ? 'none' : `1px solid ${T.rule}`,
                    }}>
                    <div style={{
                      width: 28, height: 28, borderRadius: 8, background: catBg(f.category),
                      display: 'grid', placeItems: 'center', color: catColor(f.category, 70), flexShrink: 0,
                    }}><CategoryGlyph name={f.category} size={16} /></div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{
                        fontSize: 13.5, color: T.ink, fontWeight: 500, letterSpacing: -0.1,
                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                      }}>{f.name}</div>
                      <div style={{ fontSize: 11, color: T.muted, marginTop: 2, fontFamily: fontNum }}>
                        {f.quantity} {f.unit} · {f.alcohol}°{f.referencePrice != null ? ` · ${fmtPrice(f.referencePrice)}` : ''}
                      </div>
                    </div>
                    <span style={{ fontSize: 10, color: T.muted, fontFamily: fontNum, flexShrink: 0 }}>
                      ×{f.entries ? f.entries.length : 0}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </FieldGroup>

          <FieldGroup label="Catégorie">
            {lockedCategory ? (
              // Catégorie imposée (ajout depuis une catégorie) : étiquette fixe.
              <div aria-label={`Catégorie : ${lockedCategory}`} style={{
                display: 'inline-flex', alignItems: 'center', gap: 8,
                padding: '6px 12px 6px 6px', borderRadius: 10,
                background: T.surface2, border: `1px solid ${T.rule}`,
                color: T.ink, fontSize: 13,
              }}>
                <span style={{
                  width: 24, height: 24, borderRadius: 7, background: catBg(lockedCategory),
                  display: 'grid', placeItems: 'center', color: catColor(lockedCategory, 70),
                }}><CategoryGlyph name={lockedCategory} size={14} /></span>
                {lockedCategory}
              </div>
            ) : (
              <CategoryChips categories={categories} value={cat} onChange={setCat} allowCreate />
            )}
          </FieldGroup>

          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <FieldGroup label="Quantité">
                <NumberField value={qty} onChange={setQty} ariaLabel="Quantité" />
              </FieldGroup>
            </div>
            <div style={{ minWidth: 0 }}>
              <FieldGroup label="Unité">
                <UnitToggle value={unit} onChange={setUnit} />
              </FieldGroup>
            </div>
          </div>

          <FieldGroup label="Degré d'alcool">
            <NumberField value={alc} onChange={setAlc} step="0.1" suffix="%"
              placeholder="0 si sans alcool" ariaLabel="Degré d'alcool" />
          </FieldGroup>

          <FieldGroup label="Prix (optionnel)">
            <NumberField value={price}
              onChange={(v) => { setPriceAuto(false); setPrice(v); }}
              step="0.1" suffix="€" ariaLabel="Prix" />
            {priceAuto && suggestion && price !== '' && (
              <div style={{
                marginTop: 6, color: T.muted, fontSize: 11, lineHeight: 1.4,
                display: 'flex', alignItems: 'center', gap: 5,
              }}>
                <SvgIcon icon={Ic.check} size={11} color={T.accent} />
                {suggestion.exact
                  ? 'Prix habituel de cette boisson'
                  : <>Suggéré d'après {suggestion.source.quantity} {suggestion.source.unit} à {fmtPrice(suggestion.source.referencePrice)} · <span style={{ fontFamily: fontNum }}>{fmtPrice(suggestion.perLiter)}/L</span></>}
              </div>
            )}
            {/* Après une saisie manuelle, la suggestion reste à un tap : ce
                bouton ré-active le prix auto (le champ suit alors à nouveau
                les changements de quantité). Une saisie manuelle n'est JAMAIS
                écrasée sans ce geste explicite. */}
            {!priceAuto && suggestion && parseDecimal(price) !== suggestion.price && (
              <button type="button"
                onClick={() => setPriceAuto(true)}
                aria-label={`Appliquer le prix suggéré ${fmtPrice(suggestion.price)}`}
                style={{
                  ...ghostButton, marginTop: 6, display: 'flex', alignItems: 'center',
                  gap: 5, color: T.accent, fontSize: 11, lineHeight: 1.4,
                }}>
                <SvgIcon icon={Ic.refresh} size={11} />
                Suggestion : <span style={{ fontFamily: fontNum }}>{fmtPrice(suggestion.price)}</span>
                {!suggestion.exact && <span style={{ fontFamily: fontNum, color: T.muted }}>· {fmtPrice(suggestion.perLiter)}/L</span>}
                — appliquer
              </button>
            )}
            <div style={{
              marginTop: 8, background: T.surface, border: `1px solid ${T.rule}`,
              borderRadius: 12, overflow: 'hidden',
            }}>
              <ToggleRow label="Prix habituel pour cette boisson"
                sub="Le « + », les favoris et « Ajouter » reprendront ce prix"
                on={priceIsReference} onToggle={() => setPriceIsReference(v => !v)} last />
            </div>
          </FieldGroup>

          <div style={{
            display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
            gap: 10, width: '100%',
          }}>
            <FieldGroup label="Date">
              <input type="date" value={date} onChange={e => setDate(e.target.value)} aria-label="Date"
                style={{
                  ...inputS(), padding: '10px 12px', minWidth: 0, maxWidth: '100%',
                  width: '100%', minHeight: PICKER_MIN_H, WebkitAppearance: 'none', appearance: 'none',
                }}/>
            </FieldGroup>
            <FieldGroup label={already ? 'Début' : 'Heure'}>
              <TimeField value={time} onChange={setTime} ariaLabel="Heure" />
            </FieldGroup>
          </div>
          {already && (
            <FieldGroup label="Fin">
              <TimeField value={endTime} onChange={setEndTime} ariaLabel="Heure de fin" />
            </FieldGroup>
          )}
          <button type="button" onClick={() => setAlready(v => !v)} aria-pressed={already} style={{
            ...ghostButton, color: T.accent, fontSize: 13, minHeight: 40, marginBottom: 8,
          }}>{already ? 'Je la bois encore' : 'Déjà finie ?'}</button>

          <FieldGroup label="Note (optionnelle)">
            <RatingField value={rating} onChange={setRating} />
          </FieldGroup>

          <FieldGroup label="Avec…">
            <CompanionsField value={companions} onChange={setCompanions} />
          </FieldGroup>

          <FieldGroup label="Lieu (optionnel)">
            <LocationField value={loc} onChange={(v) => { setLoc(v); setLocTouched(true); }} />
          </FieldGroup>

          <div style={{
            marginTop: 8, padding: 14, background: T.surface, borderRadius: 14,
            border: `1px solid ${T.rule}`, display: 'flex', justifyContent: 'space-around',
          }}>
            <ImpactStat big={`${volCl} cL`} unit="volume" />
            <ImpactStat big={alcoholError(alc) ? '—' : g + 'g'} unit="alcool pur" accent />
          </div>

          {err && (
            <div style={{
              marginTop: 14,
              color: T.accent2, background: T.dangerSoftBg,
              border: `1px solid ${T.dangerSoftBorder}`,
              padding: '8px 12px', borderRadius: 10, fontSize: 12,
            }}>{err}</div>
          )}
        </div>

        <div style={{
          padding: '12px 18px calc(22px + env(safe-area-inset-bottom))',
          borderTop: `1px solid ${T.rule}`, display: 'flex', gap: 10,
        }}>
          <button type="button" onClick={close} style={{
            flex: 1, padding: '14px', textAlign: 'center', borderRadius: 12,
            background: T.surface2, color: T.ink2, fontSize: 13, cursor: 'pointer',
            border: `1px solid ${T.rule}`, fontFamily: 'inherit',
          }}>Annuler</button>
          <button type="button" onClick={busy ? undefined : submit} disabled={busy} style={{
            flex: 2, padding: '14px', textAlign: 'center', borderRadius: 12,
            background: T.accent, color: T.accentInk, fontSize: 13, fontWeight: 600,
            cursor: busy ? 'wait' : 'pointer', letterSpacing: 0.1, opacity: busy ? 0.5 : 1,
            border: 'none', fontFamily: 'inherit',
            boxShadow: `0 4px 18px ${withAlpha(T.accent, 0.4)}`,
          }}>{busy ? 'Enregistrement…' : already ? 'Enregistrer' : 'Je commence'}</button>
        </div>
      </div>

      {scan && <ScannerSheet onClose={() => setScan(false)} onScanned={product => {
        setScan(false);
        setBarcode(product.barcode);
        setErr('');
        setSuggestOpen(false);
        if (product.source === 'unknown') {
          if (barcode && barcode !== product.barcode) {
            setName(''); setQty(''); setAlc(''); setUnit('cL'); setRating(0); setPriceAuto(true);
          }
          return;
        }
        setName(product.name);
        if (!lockedCategory && product.category) {
          const key = canonicalCat(product.category).toLowerCase();
          setCat(categories.find(c => canonicalCat(c.name).toLowerCase() === key)?.name || product.category);
        }
        setAlc(product.alcoholContent == null ? '' : String(product.alcoholContent));
        setQty(String(product.servingQuantity));
        setUnit(product.servingUnit);
        setRating(0);
        setPriceAuto(true);
      }} />}
    </SheetOverlay>
  );
}

const VIEWFINDER_BG = '#000';
const VIEWFINDER_MASK = 'rgba(0,0,0,0.42)';
const VIEWFINDER_INK = '#fff';

function scannerError(error) {
  if (!window.isSecureContext && location.protocol !== 'https:') return 'La caméra nécessite une connexion HTTPS.';
  switch (error?.name) {
    case 'NotAllowedError':
    case 'SecurityError': return 'Accès refusé. Autorise la caméra dans les réglages du site, puis réessaie.';
    case 'NotReadableError': return 'Caméra interrompue ou occupée. Ferme les autres applications qui l’utilisent.';
    case 'NotFoundError': return 'Aucune caméra détectée.';
    case 'TimeoutError': return 'La caméra ne répond pas. Vérifie son autorisation ou saisis le numéro.';
    default: return 'Caméra indisponible sur ce navigateur. Tu peux saisir le numéro.';
  }
}

function ScannerSheet({ onClose, onScanned }) {
  const { drinks } = useDrinks();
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
      if (document.hidden || event?.type === 'pagehide') interrupt('Caméra en pause.');
    };
    setReady(false);
    cam.onReady = () => setReady(true);
    cam.onError = e => interrupt(scannerError(e));
    cam.onInactivity = () => interrupt('Lecture en pause après une minute.');
    cam.onBarcodeConfirmed = lookup;
    document.addEventListener('visibilitychange', pause);
    window.addEventListener('pagehide', pause);
    if (document.hidden) pause();
    else cam.start(video.current);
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
        barcode: code, source: 'local', name: known.name, category: known.category,
        alcoholContent: known.alcoholContent, servingQuantity: known.quantity, servingUnit: known.unit,
      } : await window.productLookup.lookup(code, ctrl.signal);
      if (!ctrl.signal.aborted) {
        setProduct(result);
        setMode('result');
      }
    };
    search();
    return () => ctrl.abort();
  }, [mode, closing, code, drinks]);

  const retry = () => { setError(''); setCode(''); setMode('camera'); };
  const submit = e => {
    e.preventDefault();
    const reader = window.retailBarcode;
    const value = reader.valid(code) ? code : reader.expandUpce(code);
    if (!value) {
      setError('Numéro incorrect. Vérifie les chiffres sous les barres, y compris les zéros au début.');
      return;
    }
    lookup(value);
  };
  const found = product && product.source !== 'unknown';
  const button = {
    ...ghostButton, width: '100%', minHeight: 46, borderRadius: 12, padding: '12px 16px',
    fontWeight: 600, fontSize: 14, color: T.ink, background: T.surface2,
  };
  const primary = { ...button, background: T.accent, color: T.accentInk };
  const detail = { fontSize: 14, color: T.ink2, lineHeight: 1.5, textAlign: 'center' };

  return ReactDOM.createPortal(
    <SheetOverlay onClose={close} closing={closing} label="Scanner un code-barres">
      <div id="scanner-viewport" data-sheet-nodrag="" style={{
        display: 'flex', flexDirection: 'column', minHeight: 0, overflowY: 'auto',
        background: T.bg, color: T.ink, borderRadius: '22px 22px 0 0',
        padding: '16px 18px calc(18px + env(safe-area-inset-bottom))',
        gap: 16, fontFamily: fontSans,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ fontFamily: fontSerif, fontStyle: 'italic', fontSize: 26 }}>Code-barres</div>
          <button type="button" onClick={close} aria-label="Fermer le scanner" style={{
            ...ghostButton, width: 44, height: 44, borderRadius: 99, background: T.surface2,
            color: T.ink, display: 'grid', placeItems: 'center',
          }}><SvgIcon icon={Ic.close} size={18} /></button>
        </div>

        {mode === 'camera' && <>
          <div style={{
            position: 'relative', height: 'min(42dvh, 360px)', minHeight: 180, flexShrink: 0,
            background: VIEWFINDER_BG, overflow: 'hidden', borderRadius: 16,
          }}>
            <video ref={video} muted playsInline autoPlay aria-label="Aperçu de la caméra"
              style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}/>
            <div aria-hidden="true" style={{
              position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
              width: '90%', aspectRatio: '2.5', borderRadius: 12, border: '2px solid ' + VIEWFINDER_INK,
              boxShadow: '0 0 0 100vmax ' + VIEWFINDER_MASK,
            }}/>
          </div>
          <div role="status" style={detail}>{ready
            ? 'Centre toutes les barres dans le cadre. Recule un peu si l’image est floue.'
            : 'Autorise l’accès à la caméra pour commencer.'}</div>
          <button type="button" style={button} onClick={() => setMode('manual')}>Saisir le numéro</button>
        </>}

        {mode === 'manual' && <>
          {error && <div role="alert" style={detail}>{error}</div>}
          <form onSubmit={submit}>
            <FieldGroup label="Numéro sous les barres">
              <NumberField value={code} allowDecimal={false} ariaLabel="Numéro du code-barres"
                onChange={value => { setError(''); setCode(value); }} placeholder="8, 12, 13 ou 14 chiffres"
                style={{ fontFamily: fontNum, fontSize: 16 }} />
            </FieldGroup>
            <button type="submit" style={primary}>Rechercher</button>
          </form>
          <button type="button" style={button} onClick={retry}>Réessayer la caméra</button>
        </>}

        {(mode === 'lookup' || mode === 'result') && <>
          <div role="status" style={{ ...detail, overflowWrap: 'anywhere' }}>
            <div style={{ color: T.muted, fontFamily: fontNum, fontSize: 13 }}>{code}</div>
            <div style={{ fontFamily: fontSerif, fontSize: 24, color: T.ink, margin: '8px 0' }}>
              {mode === 'lookup' ? 'Recherche en cours…' : found ? product.name : 'Code lu'}
            </div>
            {found && <>
              {product.source === 'local' && <div>Dans ton historique</div>}
              {product.brand && !product.name.toLowerCase().includes(product.brand.toLowerCase()) &&
                <div>{product.brand}</div>}
              <div>{product.alcoholContent == null ? 'Degré à renseigner' : product.alcoholContent + ' %'}
                {' · '}{product.servingQuantity} {product.servingUnit} proposés</div>
              <div>Vérifie le degré et la quantité consommée.</div>
            </>}
            {mode === 'result' && !found && (product.unavailable
              ? (navigator.onLine === false
                ? 'Hors ligne : le catalogue de produits demande Internet. Tu peux compléter la fiche à la main.'
                : 'Recherche indisponible. Tu peux compléter la fiche à la main.')
              : 'Produit inconnu. Renseigne la boisson pour la retrouver au prochain scan.')}
          </div>
          <button type="button" style={primary} onClick={() => {
            selection.current = product || { barcode: code, source: 'unknown' };
            close();
          }}>
            {found ? 'Utiliser ce produit' : 'Compléter à la main'}
          </button>
          <button type="button" style={button} onClick={retry}>Scanner à nouveau</button>
        </>}
      </div>
    </SheetOverlay>, document.body
  );
}

function FactCell({ label, value, last }) {
  return (
    <div style={{
      flex: 1, padding: '0 6px', borderRight: last ? 'none' : `1px solid ${T.rule}`,
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      textAlign: 'center',
    }}>
      <div style={{
        fontSize: 9, letterSpacing: 1, textTransform: 'uppercase',
        color: T.muted, fontWeight: 500, marginBottom: 4,
      }}>{label}</div>
      <div style={{
        fontFamily: fontSerif, fontSize: 17, color: T.ink, letterSpacing: -0.2,
        display: 'flex', justifyContent: 'center',
      }}>{value}</div>
    </div>
  );
}

// Drink detail sheet - shows family info and entries timeline
// Pastilles posées sur l'en-tête coloré (dégradé `catBg`) de la fiche détail :
// assombrissement volontairement hors thème — un `T.surface` casserait l'effet
// de teinte catégorie. Nommées pour documenter l'intention.
const DETAIL_HEADER_TILE_BG = 'rgba(0,0,0,0.18)';
const DETAIL_HEADER_CLOSE_BG = 'rgba(0,0,0,0.25)';

// `onAddNow(f)` : ajout DIRECT (même chemin que le « + » des listes, toast avec
// « Annuler ») ; `onAddAgain(f)` : formulaire prérempli (« Personnaliser »).
function DrinkDetailSheet({ family, entry, onClose, onAddAgain, onAddNow, onEdit }) {
  const ratings = useRatings();
  const settings = useSettings();
  // Entrée précise ouverte en édition (tap sur une ligne de l'historique).
  const [editEntry, setEditEntry] = React.useState(null);
  const { categories } = useCategories();
  const { loading } = useDrinks();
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
  const seedRef = React.useRef(family || (entry && entry.family));
  React.useEffect(() => {
    seedRef.current = family || (entry && entry.family) || seedRef.current;
  }, [family, entry]);
  // Re-derive the live family from the current drinks list, so deletes
  // and edits propagate without keeping a stale entries[] reference.
  // Fall back to the seed's own entries on initial mount (before the DB
  // load finishes) so the sheet renders the timeline immediately instead
  // of an empty shell.
  const liveFamily = React.useMemo(() => {
    const seed = seedRef.current;
    if (!seed) return null;
    const match = families.find(x => x.id === seed.id) ||
                  families.find(x =>
                    x.name === seed.name &&
                    x.quantity === seed.quantity &&
                    (x.unit || '').toLowerCase() === (seed.unit || '').toLowerCase() &&
                    (x.alcohol || 0) === (seed.alcohol || 0));
    if (match) return match;
    // No match yet: while drinks are still loading, reuse the seed's
    // entries (they came from the caller's already-loaded list) instead
    // of returning an empty array — otherwise the auto-close below would
    // fire on mount and the sheet would disappear instantly.
    return { ...seed, entries: seed.entries || [] };
  }, [families]);
  // Close automatically when the family no longer has any entries — but
  // only once drinks have loaded, so we don't close before the data
  // arrives.
  React.useEffect(() => {
    if (loading) return;
    if (liveFamily && liveFamily.entries && liveFamily.entries.length === 0) {
      close();
    }
  }, [liveFamily, loading, close]);
  const f = liveFamily || family || (entry && entry.family);
  if (!f) return null;
  const color = catColor(f.category, 70);
  const isFav = isFavoriteFamily(parseFavorites(settings), f);
  const toggleFav = async () => {
    try {
      const on = await toggleFavoriteFamily(f);
      Toast.show(on ? 'Ajoutée aux favoris' : 'Retirée des favoris');
    } catch { Toast.show('Erreur'); }
  };
  const myRating = ratings[ratingKey(f.name)] ?? f.rating ?? 0;

  const rate = async (n) => {
    try { await saveRating(f.name, n); Toast.show('Note enregistrée'); } catch {}
  };

  return (
    <SheetOverlay onClose={close} closing={closing} label="Détail de la boisson">
      <div style={{
        background: T.bg, borderRadius: '22px 22px 0 0',
        maxHeight: '90dvh', display: 'flex', flexDirection: 'column',
        borderTop: `1px solid ${T.rule}`,
        borderLeft: `1px solid ${T.rule}`,
        borderRight: `1px solid ${T.rule}`,
        overflow: 'hidden',
      }}>
        <div style={{ display: 'grid', placeItems: 'center', padding: '10px 0 4px' }}>
          <div style={{ width: 42, height: 4, borderRadius: 99, background: T.rule }}/>
        </div>

        <div style={{
          padding: '20px 22px 22px',
          background: `linear-gradient(160deg, ${catBg(f.category)}, transparent 90%)`,
          borderBottom: `1px solid ${T.rule}`, position: 'relative',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{
              width: 54, height: 54, borderRadius: 16, background: DETAIL_HEADER_TILE_BG,
              display: 'grid', placeItems: 'center', color, flexShrink: 0,
              border: `1px solid ${T.rule}`,
            }}>
              <CategoryGlyph name={f.category} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{
                fontSize: 10.5, letterSpacing: 1.4, textTransform: 'uppercase',
                color, fontWeight: 500, marginBottom: 4,
              }}>{f.category}</div>
              <div style={{
                fontFamily: fontSerif, fontSize: 24, color: T.ink,
                letterSpacing: -0.4, lineHeight: 1.1,
                wordBreak: 'break-word',
              }}>{f.name}</div>
            </div>
            <div style={{ display: 'flex', gap: 8, alignSelf: 'flex-start', flexShrink: 0 }}>
              {/* Épingler cette VARIANTE en favori (bandeau de l'onglet Catégories). */}
              <button type="button" onClick={toggleFav} aria-pressed={isFav}
                aria-label={isFav ? `Retirer ${f.name} des favoris` : `Épingler ${f.name} en favori`}
                style={{
                  width: 32, height: 32, borderRadius: 99, background: DETAIL_HEADER_CLOSE_BG,
                  display: 'grid', placeItems: 'center', color: isFav ? T.accent : T.ink,
                  cursor: 'pointer', border: 'none', padding: 0, fontFamily: 'inherit',
                }}><SvgIcon icon={isFav ? Ic.star : Ic.starOutline} size={15} /></button>
              <button type="button" onClick={close} aria-label="Fermer" style={{
                width: 32, height: 32, borderRadius: 99, background: DETAIL_HEADER_CLOSE_BG,
                display: 'grid', placeItems: 'center', color: T.ink, cursor: 'pointer',
                border: 'none', padding: 0, fontFamily: 'inherit',
              }}><SvgIcon icon={Ic.close} size={14} /></button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 0, marginTop: 18 }}>
            <FactCell label="Quantité" value={`${f.quantity} ${f.unit}`} />
            <FactCell label="Alcool" value={`${f.alcohol}°`} />
            {/* Conversion en cL seulement quand l'unité n'est pas déjà le cL
                (sinon « 25 cL » puis « 25 » : doublon sans information). */}
            {String(f.unit || '').toLowerCase() !== 'cl' && (
              <FactCell label="cL" value={toCl(f.quantity, f.unit).toFixed(0)} />
            )}
            {f.referencePrice != null && <FactCell label="Prix" value={fmtPrice(f.referencePrice)} />}
            <FactCell label="Note" value={<Stars n={myRating} size={11} interactive onChange={rate}/>} last />
          </div>
          {myRating > 0 && (
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}>
              <button type="button" onClick={() => rate(0)} style={{
                ...ghostButton, color: T.muted, fontSize: 11, cursor: 'pointer',
              }}>Effacer la note</button>
            </div>
          )}
        </div>

        <div style={{ overflow: 'auto', padding: '16px 22px 20px', flex: 1 }}>
          <div style={{
            color: T.muted, fontSize: 10.5, letterSpacing: 1.4,
            textTransform: 'uppercase', fontWeight: 500, marginBottom: 10,
          }}>Historique · {f.entries.length} entrée{f.entries.length !== 1 ? 's' : ''}</div>

          <div style={{
            background: T.surface, borderRadius: 14, border: `1px solid ${T.rule}`, overflow: 'hidden',
          }}>
            {f.entries.map((e, i) => {
              const d = new Date(e.ts);
              return (
                <div key={e.id || i} style={{
                  display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px',
                  borderBottom: i === f.entries.length - 1 ? 'none' : `1px solid ${T.rule}`,
                }}>
                  <button type="button" onClick={() => setEditEntry(e)}
                    aria-label={`Modifier l'entrée du ${d.getDate()} ${FR_MONTHS_SHORT[d.getMonth()]} à ${e.ts.slice(11, 16)}`}
                    style={{
                      ...ghostButton, flex: 1, minWidth: 0, display: 'flex',
                      alignItems: 'center', gap: 12, textAlign: 'left',
                    }}>
                  <div style={{
                    fontFamily: fontSerif, fontSize: 14, color: T.ink2,
                    fontStyle: 'italic', width: 60, flexShrink: 0,
                  }}>{d.getDate()} {FR_MONTHS_SHORT[d.getMonth()]}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{
                      fontFamily: fontNum, fontSize: 13, color: T.ink, fontWeight: 500,
                    }}>{e.ts.slice(11, 16)}</div>
                    {e.place && (
                      <div style={{
                        color: T.muted, fontSize: 11, marginTop: 2,
                        display: 'flex', alignItems: 'center', gap: 4,
                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                      }}>
                        <SvgIcon icon={Ic.pin} size={10} /> {e.place}
                      </div>
                    )}
                  </div>
                  {e.raw && e.raw.price != null && (
                    <div style={{
                      display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0,
                      fontFamily: fontNum, fontSize: 12, color: T.ink2,
                    }}>
                      {e.raw.priceIsCustom && (
                        <span style={{
                          fontFamily: fontSans, fontSize: 8.5, color: T.muted,
                          letterSpacing: 0.3, textTransform: 'uppercase',
                        }}>perso</span>
                      )}
                      {fmtPrice(e.raw.price)}
                    </div>
                  )}
                  </button>
                  <button type="button" aria-label="Supprimer cette entrée"
                    onClick={async () => {
                      if (deletingRef.current) return;
                      deletingRef.current = true;
                      try {
                        const row = await deleteDrinkWithSnapshot(e.id);
                        Toast.show('Boisson supprimée', {
                          undo: async () => {
                            try {
                              await restoreDrinks([row]);
                              Toast.show('Suppression annulée');
                            } catch (err) {
                              console.warn('AlcoNote: restoreDrinks failed', err);
                              Toast.show('Erreur lors de l\'annulation');
                            }
                          },
                        });
                      } catch (err) {
                        console.warn('AlcoNote: deleteDrinkWithSnapshot failed', err);
                        Toast.show('Erreur lors de la suppression');
                      } finally {
                        deletingRef.current = false;
                      }
                    }} style={{
                      color: T.muted, display: 'flex', cursor: 'pointer',
                      padding: 4, background: 'transparent', border: 'none',
                    }}>
                    <SvgIcon icon={Ic.trash} size={14} />
                  </button>
                </div>
              );
            })}
          </div>

          <div style={{ marginTop: 16 }}>
            <button type="button" onClick={() => setMoving(v => !v)} aria-expanded={moving}
              style={{
                ...ghostButton, width: '100%', padding: '10px 0', cursor: 'pointer',
                color: T.ink2, fontSize: 12.5, display: 'flex', alignItems: 'center',
                justifyContent: 'center', gap: 6,
              }}>
              <SvgIcon icon={Ic.grid} size={13} /> Déplacer vers une autre catégorie
            </button>
            {moving && (
              <div style={{
                marginTop: 10, padding: 12, background: T.surface,
                border: `1px solid ${T.rule}`, borderRadius: 14,
              }}>
                <CategoryChips categories={categories} value={f.category}
                  ariaLabel="Déplacer vers la catégorie"
                  onChange={async (nextCat) => {
                    if (!nextCat || nextCat === f.category) { setMoving(false); return; }
                    try {
                      await updateFamily(f, { category: nextCat });
                      Toast.show(`Déplacé vers « ${nextCat} »`);
                      setMoving(false);
                    } catch (err) {
                      console.warn('AlcoNote: move family failed', err);
                      Toast.show('Erreur lors du déplacement');
                    }
                  }} />
              </div>
            )}
          </div>
        </div>

        <div style={{
          padding: '12px 22px calc(22px + env(safe-area-inset-bottom))',
          borderTop: `1px solid ${T.rule}`,
          display: 'flex', gap: 10,
        }}>
          <button type="button" onClick={() => onEdit && onEdit(f)} style={{
            flex: 1, padding: '12px', textAlign: 'center', borderRadius: 12,
            background: T.surface2, color: T.ink2, fontSize: 13, cursor: 'pointer',
            border: `1px solid ${T.rule}`, display: 'flex', alignItems: 'center',
            justifyContent: 'center', gap: 6, fontFamily: 'inherit',
          }}>
            <SvgIcon icon={Ic.edit} size={14} /> Modifier
          </button>
          {/* Même geste que le « + » des listes : ajout IMMÉDIAT (toast avec
              « Annuler »), la fiche reste ouverte et l'historique se met à
              jour. Le formulaire prérempli vit sous « Personnaliser ». */}
          <button type="button"
            onClick={() => (onAddNow ? onAddNow(f) : onAddAgain && onAddAgain(f))}
            aria-label={`Ajouter ${f.name} maintenant`}
            style={{
            flex: 2, padding: '12px', textAlign: 'center', borderRadius: 12,
            background: T.accent, color: T.accentInk, fontSize: 13, fontWeight: 600,
            cursor: 'pointer', display: 'flex', alignItems: 'center',
            justifyContent: 'center', gap: 6,
            border: 'none', fontFamily: 'inherit',
            boxShadow: `0 4px 18px ${withAlpha(T.accent, 0.4)}`,
          }}>
            <SvgIcon icon={Ic.plus} size={14} /> Ajouter
          </button>
        </div>
        {onAddNow && onAddAgain && (
          <div style={{
            display: 'flex', justifyContent: 'center',
            padding: '0 22px calc(14px + env(safe-area-inset-bottom))', marginTop: -10,
          }}>
            <button type="button" onClick={() => onAddAgain(f)} style={{
              ...ghostButton, color: T.muted, fontSize: 11.5, padding: '4px 8px',
              display: 'flex', alignItems: 'center', gap: 5,
            }}>
              <SvgIcon icon={Ic.edit} size={11} /> Personnaliser l'ajout (heure, prix…)
            </button>
          </div>
        )}
      </div>
      {/* Portail vers <body> : la sheet d'édition s'empile PAR-DESSUS la
          fiche sans hériter du transform d'animation de son dialog (qui
          ferait d'un position:fixed un positionnement relatif). */}
      {editEntry && ReactDOM.createPortal(
        <EditEntrySheet key={editEntry.id} entry={editEntry} onClose={() => setEditEntry(null)} />,
        document.body
      )}
    </SheetOverlay>
  );
}

// Edit a single drink entry — touches `db.drinks[id]` only and does
// NOT cascade to its sibling entries. After save, IndexedDB rebucketing
// happens naturally because `buildFamilies` keys on (name+qty+unit+abv).
// ── Événements : repas, grignotage, vomi (cahier des charges v4 § 3.2) ──
// Ajout ou modification d'un événement horodaté. `initial` : { type } pour
// un ajout, ou la ligne complète { id, uid, type, at } pour une modification.
// L'heure peut être passée (« il y a 20 min »). Le vomi affiche une carte de
// sécurité sobre (D2 : sans effet sur le taux).

function EventSheet({ initial, onClose }) {
  const editing = !!(initial && initial.id != null);
  const startAt = editing ? new Date(initial.at) : new Date();
  const [type, setType] = React.useState((initial && initial.type) || 'meal');
  const [date, setDate] = React.useState(localDate(startAt));
  const [time, setTime] = React.useState(localTime(startAt));
  const [busy, setBusy] = React.useState(false);
  const busyRef = React.useRef(false);
  const [closing, close] = useSheetClose(onClose);
  const isMealish = type === 'meal' || type === 'snack';
  // Mesure d'éthylotest (§ 5.4) : unité de l'appareil choisie dans les
  // Paramètres, figée sur la mesure ; deux souffles → la moyenne.
  const settings = useSettings();
  const unit = (editing && initial.unit) || settings['bac.breathUnit'] || BREATH_DEFAULT_UNIT;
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
      if (!Number.isFinite(parseDecimal(breath1))) { setError('Indique la valeur affichée par l’éthylotest'); return; }
      extra = { value: Math.round((vals.reduce((a, v) => a + v, 0) / vals.length) * 10000) / 10000, unit };
    }
    setError('');
    busyRef.current = true; setBusy(true);
    try {
      if (editing) {
        await updateEvent(initial.id, { type, at: atIso(), ...extra });
        Toast.show(`${label} modifié`);
      } else {
        const row = await addEvent({ type, at: atIso(), ...extra });
        Toast.show(`${label} noté`, row && row.id != null ? {
          undo: async () => { try { await deleteEvent(row.id); } catch (e) { Toast.show('Erreur lors de l\'annulation'); } },
        } : undefined);
      }
      close();
    } catch (e) {
      Toast.show('Erreur lors de l\'enregistrement');
    } finally {
      busyRef.current = false; setBusy(false);
    }
  };
  const remove = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      const row = await deleteEvent(initial.id);
      Toast.show(`${label} supprimé`, row ? { undo: () => addEvent(row) } : undefined);
      close();
    } catch (e) {
      Toast.show('Erreur lors de la suppression');
    } finally { busyRef.current = false; }
  };

  const segBtn = (on) => ({
    flex: 1, minHeight: 40, borderRadius: 10, fontSize: 13, cursor: 'pointer',
    border: `1px solid ${on ? T.accent : T.rule}`, fontFamily: 'inherit',
    background: on ? T.accentSoft : T.surface, color: on ? T.ink : T.ink2,
    fontWeight: on ? 600 : 400, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
  });

  return (
    <SheetOverlay onClose={close} closing={closing} label={editing ? 'Modifier l\'événement' : 'Nouvel événement'}>
      <div style={{
        background: T.bg, borderRadius: '22px 22px 0 0', padding: '10px 0 0',
        maxHeight: '92dvh', display: 'flex', flexDirection: 'column',
        borderTop: `1px solid ${T.rule}`, borderLeft: `1px solid ${T.rule}`, borderRight: `1px solid ${T.rule}`,
        overflowX: 'hidden',
      }}>
        <div style={{ display: 'grid', placeItems: 'center', padding: '6px 0 4px' }}>
          <div style={{ width: 42, height: 4, borderRadius: 99, background: T.rule }}/>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 18px 14px' }}>
          <div style={{ width: 30 }}/>
          <div style={{ fontFamily: fontSerif, fontSize: 22, color: T.ink, letterSpacing: -0.3, fontStyle: 'italic' }}>
            {isMealish ? 'J\'ai mangé' : type === 'breath' ? 'Éthylotest' : 'Vomi'}
          </div>
          <button type="button" onClick={close} aria-label="Fermer" style={{
            width: 30, height: 30, borderRadius: 99, background: T.surface2,
            display: 'grid', placeItems: 'center', color: T.ink2, cursor: 'pointer',
            border: 'none', padding: 0, fontFamily: 'inherit',
          }}>
            <SvgIcon icon={Ic.close} size={14} />
          </button>
        </div>

        <div style={{ overflowY: 'auto', overflowX: 'hidden', padding: '0 18px 20px', flex: 1 }}>
          <FieldGroup label="Type">
            <div role="radiogroup" aria-label="Type d'événement" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              {['snack', 'meal', 'vomit', 'breath'].map(k => (
                <button key={k} type="button" role="radio" aria-checked={type === k}
                  onClick={() => setType(k)} style={segBtn(type === k)}>
                  <SvgIcon icon={EVENT_TYPES[k].icon} size={14} /> {EVENT_TYPES[k].label}
                </button>
              ))}
            </div>
          </FieldGroup>

          <FieldGroup label="Quand">
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 10 }}>
              <input type="date" value={date} onChange={e => setDate(e.target.value)} aria-label="Date"
                style={{ ...inputS(), padding: '10px 12px', minWidth: 0, maxWidth: '100%', width: '100%',
                  minHeight: PICKER_MIN_H, WebkitAppearance: 'none', appearance: 'none' }}/>
              <TimeField value={time} onChange={setTime} ariaLabel="Heure" />
            </div>
          </FieldGroup>

          {isMealish ? (
            <div style={{ color: T.muted, fontSize: 12, lineHeight: 1.5 }}>
              {type === 'meal'
                ? 'Un repas ralentit l\'absorption pendant 3 h.'
                : 'Un grignotage ralentit l\'absorption pendant 1 h 30.'}
            </div>
          ) : type === 'breath' ? (
            <BreathFields unit={unit} value={breath1} onChange={(v) => { setBreath1(v); setError(''); }}
              value2={breath2} onChange2={setBreath2} error={error} />
          ) : (
            <VomitSafetyCard />
          )}
        </div>

        <div style={{
          padding: '12px 18px calc(22px + env(safe-area-inset-bottom))',
          borderTop: `1px solid ${T.rule}`, display: 'flex', gap: 10,
        }}>
          {editing ? (
            <button type="button" onClick={remove} style={{
              flex: 1, padding: '14px', textAlign: 'center', borderRadius: 12,
              background: T.dangerSoftBg, color: T.accent2, fontSize: 13, cursor: 'pointer',
              border: `1px solid ${T.dangerSoftBorder}`, fontFamily: 'inherit',
            }}>Supprimer</button>
          ) : (
            <button type="button" onClick={close} style={{
              flex: 1, padding: '14px', textAlign: 'center', borderRadius: 12,
              background: T.surface2, color: T.ink2, fontSize: 13, cursor: 'pointer',
              border: `1px solid ${T.rule}`, fontFamily: 'inherit',
            }}>Annuler</button>
          )}
          <button type="button" onClick={busy ? undefined : save} disabled={busy} style={{
            flex: 2, padding: '14px', textAlign: 'center', borderRadius: 12,
            background: T.accent, color: T.accentInk, fontSize: 13, fontWeight: 600,
            cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.5 : 1,
            border: 'none', fontFamily: 'inherit',
            boxShadow: `0 4px 18px ${withAlpha(T.accent, 0.4)}`,
          }}>{editing ? 'Enregistrer' : 'Noter'}</button>
        </div>
      </div>
    </SheetOverlay>
  );
}

// Carte de sécurité du vomi : sobre, jamais bloquante, appel direct.
// Saisie d'une mesure + conditions de mesure (cahier v4 § 5.3).
const BREATH_TIPS = [
  'Pas de souffle moins de 20 min après une gorgée (l’alcool en bouche fausse la mesure).',
  'Rien manger, fumer, vapoter ni bain de bouche dans les 15 min ; de l’eau jusqu’à 5 min avant.',
  'Toujours le même appareil, chargé, à température ambiante, après sa chauffe.',
  'L’idéal : 3 à 5 mesures espacées de 20 à 30 min, après la dernière boisson.',
];
function BreathFields({ unit, value, onChange, value2, onChange2, error }) {
  const u = BREATH_UNITS[unit] || BREATH_UNITS[BREATH_DEFAULT_UNIT];
  return (
    <div>
      <FieldGroup label={`Mesure (${u.label})`}>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 10 }}>
          <NumberField value={value} onChange={onChange} ariaLabel="Valeur mesurée" placeholder="1ᵉʳ souffle" />
          <NumberField value={value2} onChange={onChange2} ariaLabel="Deuxième souffle (facultatif)" placeholder="2ᵉ souffle" />
        </div>
        {error && <div role="alert" style={{ color: T.accent2, fontSize: 12, marginTop: 6 }}>{error}</div>}
      </FieldGroup>
      <div role="note" aria-label="Conditions de mesure" style={{
        padding: 14, borderRadius: 14, background: T.surface, border: `1px solid ${T.rule}`,
        color: T.ink2, fontSize: 12, lineHeight: 1.5,
      }}>
        {BREATH_TIPS.map((t, i) => <div key={i} style={{ marginTop: i ? 6 : 0 }}>· {t}</div>)}
        <div style={{ color: T.muted, marginTop: 8 }}>
          Unité de l’appareil : Paramètres › Profil. Les mesures prises en descente règlent l’élimination retenue.
        </div>
      </div>
    </div>
  );
}

function VomitSafetyCard() {
  const link = {
    display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 40, padding: '0 14px',
    borderRadius: 10, background: T.surface2, color: T.ink, fontSize: 13, fontWeight: 600,
    textDecoration: 'none', border: `1px solid ${T.rule}`,
  };
  return (
    <div role="note" aria-label="Sécurité" style={{
      padding: 14, borderRadius: 14, background: T.surface, border: `1px solid ${T.rule}`,
    }}>
      <div style={{ color: T.ink, fontSize: 13, lineHeight: 1.5 }}>
        Ne reste pas seul·e · position latérale de sécurité si quelqu'un est inconscient · 15 / 112
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <a href="tel:15" aria-label="Appeler le 15" style={link}><SvgIcon icon={Ic.phone} size={14} /> 15</a>
        <a href="tel:112" aria-label="Appeler le 112" style={link}><SvgIcon icon={Ic.phone} size={14} /> 112</a>
      </div>
      <div style={{ color: T.muted, fontSize: 11.5, marginTop: 8 }}>
        Noté dans l'historique, sans effet sur l'alcoolémie affichée.
      </div>
    </div>
  );
}

function EditEntrySheet({ entry, onClose }) {
  const { categories } = useCategories();
  const ratings = useRatings();
  const raw = entry.raw || entry;
  const [name, setName] = React.useState(raw.name || '');
  const [qty, setQty] = React.useState(raw.quantity != null ? String(raw.quantity) : '');
  const [unit, setUnit] = React.useState(raw.unit || 'cL');
  const [alc, setAlc] = React.useState(raw.alcoholContent != null ? String(raw.alcoholContent) : '');
  const [cat, setCat] = React.useState(raw.category || '');
  const [date, setDate] = React.useState(raw.date || _now().date);
  const [time, setTime] = React.useState(raw.time || _now().time);
  // Heure de fin (v6) : '' = en cours (endedAt null) ou ancienne entrée sans fin.
  const [endTime, setEndTime] = React.useState(() => {
    const e = raw.endedAt ? new Date(raw.endedAt) : null;
    return e && Number.isFinite(e.getTime()) ? localTime(e) : '';
  });
  // Ratings are keyed by the canonical drink name; editing an entry's
  // rating moves the value to whatever name the user saves under.
  const [rating, setRating] = React.useState(
    ratings[ratingKey(raw.name)] != null ? ratings[ratingKey(raw.name)] : 0
  );
  // Lieu de CETTE entrée (par entrée, pas par famille). Rend la position
  // éditable depuis l'Historique : définir / re-localiser / retirer.
  const [loc, setLoc] = React.useState(raw.location || null);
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

  const save = async () => {
    if (savingRef.current || removingRef.current) return;
    setErr('');
    if (!name.trim()) { setErr('Le nom est requis'); return; }
    const qtyNum = parseDecimal(qty) || 0;
    if (qtyNum <= 0) { setErr('Quantité invalide'); return; }
    if (!cat) { setErr('Choisissez une catégorie'); return; }
    const degreeError = alcoholError(alc);
    if (degreeError) { setErr(degreeError); return; }
    savingRef.current = true;
    setBusy(true);
    try {
      const finalName = name.trim();
      const priceNum = parseDecimal(price);
      const hasPrice = Number.isFinite(priceNum);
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
        // Fin saisie → recalculée sur le (nouveau) début ; vide → inchangée.
        ...(endTime ? { endedAt: drinkEndedAtFor(date || raw.date, time || raw.time, endTime) } : null),
        location: loc,
        price: hasPrice ? priceNum : null,
        // Saisir un prix sur UNE entrée la rend personnalisée (protégée des
        // cascades de prix de référence). Vider le champ la remet « au prix
        // de référence » (price:null, suivra de nouveau la réf.).
        priceIsCustom: hasPrice,
      });
      // Renaming the entry only changes this row's name; siblings in
      // the family keep theirs. The old-name rating stays valid as
      // long as ANY drink keeps that name, so we never wipe it here.
      if (rating !== (ratings[ratingKey(finalName)] || 0)) {
        await saveRating(finalName, rating);
      }
      Toast.show('Boisson modifiée');
      close();
    } catch (e) {
      setErr(e && e.message ? e.message : 'Erreur');
    } finally { setBusy(false); savingRef.current = false; }
  };

  // Immediate delete + undo toast. Closing the sheet right away keeps
  // the user on the page they came from instead of navigating elsewhere.
  const remove = async () => {
    if (removingRef.current || savingRef.current) return;
    removingRef.current = true;
    setBusy(true);
    try {
      const row = await deleteDrinkWithSnapshot(raw.id);
      Toast.show('Boisson supprimée', {
        undo: async () => {
          try {
            await restoreDrinks([row]);
            Toast.show('Suppression annulée');
          } catch (err) {
            console.warn('AlcoNote: restoreDrinks failed', err);
            Toast.show('Erreur lors de l\'annulation');
          }
        },
      });
      close();
    } catch (e) {
      console.warn('AlcoNote: deleteDrinkWithSnapshot failed', e);
      setErr(e && e.message ? e.message : 'Erreur');
    } finally { setBusy(false); removingRef.current = false; }
  };

  return (
    <SheetOverlay onClose={close} closing={closing} label="Modifier l'entrée">
      <div style={{
        background: T.bg, borderRadius: '22px 22px 0 0',
        maxHeight: '92dvh', display: 'flex', flexDirection: 'column',
        borderTop: `1px solid ${T.rule}`,
        borderLeft: `1px solid ${T.rule}`,
        borderRight: `1px solid ${T.rule}`,
        overflowX: 'hidden',
      }}>
        <div style={{ display: 'grid', placeItems: 'center', padding: '10px 0 4px' }}>
          <div style={{ width: 42, height: 4, borderRadius: 99, background: T.rule }}/>
        </div>
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '8px 18px 14px',
        }}>
          <div style={{ width: 30 }}/>
          <div style={{
            fontFamily: fontSerif, fontSize: 22, color: T.ink,
            letterSpacing: -0.3, fontStyle: 'italic',
          }}>Modifier l'entrée</div>
          <button type="button" onClick={close} aria-label="Fermer" style={{
            width: 30, height: 30, borderRadius: 99, background: T.surface2,
            display: 'grid', placeItems: 'center', color: T.ink2, cursor: 'pointer',
            border: 'none', padding: 0, fontFamily: 'inherit',
          }}><SvgIcon icon={Ic.close} size={14} /></button>
        </div>
        <div style={{ overflowY: 'auto', overflowX: 'hidden', padding: '0 18px 20px', flex: 1 }}>
          <FieldGroup label="Nom"><input value={name} onChange={e => setName(e.target.value)} aria-label="Nom" style={inputS()} /></FieldGroup>
          <FieldGroup label="Catégorie">
            <CategoryChips categories={categories} value={cat} onChange={setCat} />
          </FieldGroup>
          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <FieldGroup label="Quantité">
                <NumberField value={qty} onChange={setQty} ariaLabel="Quantité" />
              </FieldGroup>
            </div>
            <div style={{ minWidth: 0 }}>
              <FieldGroup label="Unité">
                <UnitToggle value={unit} onChange={setUnit} />
              </FieldGroup>
            </div>
          </div>
          <FieldGroup label="Degré d'alcool (%)">
            <NumberField value={alc} onChange={setAlc} step="0.1" placeholder="0 si sans alcool" ariaLabel="Degré d'alcool" />
          </FieldGroup>

          <FieldGroup label="Prix de cette entrée (optionnel)">
            <NumberField value={price} onChange={setPrice} step="0.1" suffix="€" ariaLabel="Prix de l'entrée" />
          </FieldGroup>

          <div style={{
            display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
            gap: 10, width: '100%',
          }}>
            <FieldGroup label="Date">
              <input type="date" value={date} onChange={e => setDate(e.target.value)} aria-label="Date"
                style={{
                  ...inputS(), padding: '10px 12px', minWidth: 0, maxWidth: '100%',
                  width: '100%', minHeight: PICKER_MIN_H, WebkitAppearance: 'none', appearance: 'none',
                }}/>
            </FieldGroup>
            <FieldGroup label="Début">
              <TimeField value={time} onChange={setTime} ariaLabel="Heure" />
            </FieldGroup>
          </div>
          <FieldGroup label={raw.endedAt === null && !endTime ? 'Fin (en cours)' : 'Fin'}>
            <TimeField value={endTime} onChange={setEndTime} ariaLabel="Heure de fin" />
          </FieldGroup>

          <FieldGroup label="Note">
            <RatingField value={rating} onChange={setRating} />
          </FieldGroup>

          <FieldGroup label="Lieu">
            <LocationField value={loc} onChange={setLoc} />
          </FieldGroup>

          {err && (
            <div style={{
              color: T.accent2, background: T.dangerSoftBg,
              border: `1px solid ${T.dangerSoftBorder}`,
              padding: '8px 12px', borderRadius: 10, fontSize: 12, marginBottom: 10,
            }}>{err}</div>
          )}

          <button type="button" onClick={busy ? undefined : remove} disabled={busy} style={{
            width: '100%',
            marginTop: 18, padding: '12px', textAlign: 'center', borderRadius: 12,
            background: T.dangerSoftBg,
            color: T.accent2,
            border: `1px solid ${T.dangerSoftBorder}`,
            fontSize: 12.5, fontWeight: 500, cursor: busy ? 'wait' : 'pointer',
            opacity: busy ? 0.5 : 1,
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            fontFamily: 'inherit',
          }}>
            <SvgIcon icon={Ic.trash} size={13} />
            Supprimer cette entrée
          </button>
        </div>
        <div style={{
          padding: '12px 18px calc(22px + env(safe-area-inset-bottom))',
          borderTop: `1px solid ${T.rule}`, display: 'flex', gap: 10,
        }}>
          <button type="button" onClick={close} style={{
            flex: 1, padding: '14px', textAlign: 'center', borderRadius: 12,
            background: T.surface2, color: T.ink2, fontSize: 13, cursor: 'pointer',
            border: `1px solid ${T.rule}`, fontFamily: 'inherit',
          }}>Annuler</button>
          <button type="button" onClick={busy ? undefined : save} disabled={busy} style={{
            flex: 2, padding: '14px', textAlign: 'center', borderRadius: 12,
            background: T.accent, color: T.accentInk, fontSize: 13, fontWeight: 600,
            cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.5 : 1,
            border: 'none', fontFamily: 'inherit',
            boxShadow: `0 4px 18px ${withAlpha(T.accent, 0.4)}`,
          }}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
        </div>
      </div>
    </SheetOverlay>
  );
}

// Edit drink family sheet (rename, change qty/unit/abv across all entries,
// change category, delete all entries). NOTE: no location field here — a
// location is per ENTRY (a family groups entries logged at different places),
// so the place is edited from EditEntrySheet, not at the family level.
function EditFamilySheet({ family, onClose }) {
  const { categories } = useCategories();
  const ratings = useRatings();
  const [name, setName] = React.useState(family.name);
  const [qty, setQty] = React.useState(family.quantity != null ? String(family.quantity) : '');
  const [unit, setUnit] = React.useState(family.unit);
  const [alc, setAlc] = React.useState(family.alcohol != null ? String(family.alcohol) : '');
  const [cat, setCat] = React.useState(family.category);
  // Ratings are keyed by the canonical drink name (not per family / per
  // entry), so we seed from the current name's value and persist under
  // whatever name the user ends up saving. Renaming the family migrates
  // the rating to the new key.
  const [rating, setRating] = React.useState(
    ratings[ratingKey(family.name)] != null ? ratings[ratingKey(family.name)] : (family.rating || 0)
  );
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
    if (!name.trim()) { setErr('Le nom est requis'); return; }
    const qtyNum = parseDecimal(qty) || 0;
    if (qtyNum <= 0) { setErr('Quantité invalide'); return; }
    if (!cat) { setErr('Choisissez une catégorie'); return; }
    const degreeError = alcoholError(alc);
    if (degreeError) { setErr(degreeError); return; }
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
        category: cat,
      });
      // La référence vit en settings : (ré)écrite sous la nouvelle identité de
      // famille ; l'ancienne clé est supprimée si l'identité (nom/qté/unité/
      // degré) a changé, pour ne pas l'orpheliner.
      const oldKey = familyPriceKey(family);
      const newLike = { name: finalName, quantity: qtyNum, unit, alcohol: abvNum };
      await setReferencePrice(newLike, hasRef ? refNum : null);
      if (familyPriceKey(newLike) !== oldKey) await saveSetting(oldKey, null);
      // Une variante épinglée en favori le reste sous sa nouvelle identité.
      await renameFavoriteFamily(family, newLike);
      // Migrate the rating to the new key when the family is renamed.
      // We previously zeroed `ratings[family.name]` unconditionally to
      // avoid resurrecting the old rating on a future re-add — but that
      // also clobbered the rating for any *other* family still sharing
      // the old name (e.g. "Pilsner" 25 cL vs "Pilsner" 50 cL). Now we
      // re-fetch the drinks list and only drop the orphan when no
      // sibling family keeps the old name.
      if (rating !== (ratings[ratingKey(finalName)] || 0)) {
        await saveRating(finalName, rating);
      }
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
      Toast.show('Boisson mise à jour');
      close();
    } catch (e) {
      setErr(e && e.message ? e.message : 'Erreur');
    } finally { setBusy(false); savingRef.current = false; }
  };

  // Wipe every entry of this family, surface an undo toast that can
  // re-add them all in one batch. Snapshot is captured before deletion
  // by `deleteFamily`, so the undo is fully reversible.
  const delAll = async () => {
    if (removingRef.current || savingRef.current) return;
    removingRef.current = true;
    setBusy(true);
    try {
      const { count, snapshot } = await deleteFamily(family);
      const label = count > 1 ? `${count} entrées supprimées` : 'Boisson supprimée';
      Toast.show(label, {
        undo: async () => {
          try {
            await restoreDrinks(snapshot);
            Toast.show('Suppression annulée');
          } catch (err) {
            console.warn('AlcoNote: restoreDrinks (family) failed', err);
            Toast.show('Erreur lors de l\'annulation');
          }
        },
      });
      close();
    } catch (e) {
      console.warn('AlcoNote: deleteFamily failed', e);
      setErr(e && e.message ? e.message : 'Erreur');
    }
    finally { setBusy(false); removingRef.current = false; }
  };

  // Impact live du prix de référence, affiché dans le toggle pour expliciter ce
  // qui sera modifié : entrées AU PRIX DE RÉFÉRENCE (mises à jour si le toggle
  // est actif) vs PERSONNALISÉES (toujours préservées). Le « dirty » compare la
  // saisie courante au prix de référence enregistré (même calcul qu'au submit).
  const plur = (n) => (n > 1 ? 's' : '');
  const refPricedCount = family.entries.filter(e => !(e.raw && e.raw.priceIsCustom)).length;
  const customCount = family.entries.length - refPricedCount;
  const liveRefNum = parseDecimal(refPrice);
  const liveNewVal = Number.isFinite(liveRefNum) ? liveRefNum : null;
  const liveOldVal = family.referencePrice != null ? family.referencePrice : null;
  const refDirty = liveNewVal !== liveOldVal;

  return (
    <SheetOverlay onClose={close} closing={closing} label="Modifier la boisson">
      <div style={{
        background: T.bg, borderRadius: '22px 22px 0 0',
        maxHeight: '92dvh', display: 'flex', flexDirection: 'column',
        borderTop: `1px solid ${T.rule}`,
        borderLeft: `1px solid ${T.rule}`,
        borderRight: `1px solid ${T.rule}`,
      }}>
        <div style={{ display: 'grid', placeItems: 'center', padding: '10px 0 4px' }}>
          <div style={{ width: 42, height: 4, borderRadius: 99, background: T.rule }}/>
        </div>
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '8px 18px 14px',
        }}>
          <div style={{ width: 30 }}/>
          <div style={{
            fontFamily: fontSerif, fontSize: 22, color: T.ink,
            letterSpacing: -0.3, fontStyle: 'italic',
          }}>Modifier la boisson</div>
          <button type="button" onClick={close} aria-label="Fermer" style={{
            width: 30, height: 30, borderRadius: 99, background: T.surface2,
            display: 'grid', placeItems: 'center', color: T.ink2, cursor: 'pointer',
            border: 'none', padding: 0, fontFamily: 'inherit',
          }}><SvgIcon icon={Ic.close} size={14} /></button>
        </div>
        <div style={{ overflow: 'auto', padding: '0 18px 20px', flex: 1 }}>
          <FieldGroup label="Nom"><input value={name} onChange={e => setName(e.target.value)} aria-label="Nom" style={inputS()} /></FieldGroup>
          <FieldGroup label="Catégorie">
            <CategoryChips categories={categories} value={cat} onChange={setCat} />
          </FieldGroup>
          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 10 }}>
            <FieldGroup label="Quantité">
              <NumberField value={qty} onChange={setQty} ariaLabel="Quantité" />
            </FieldGroup>
            <FieldGroup label="Unité">
              <UnitToggle value={unit} onChange={setUnit} />
            </FieldGroup>
          </div>
          <FieldGroup label="Degré d'alcool (%)">
            <NumberField value={alc} onChange={setAlc} step="0.1" placeholder="0 si sans alcool" ariaLabel="Degré d'alcool" />
          </FieldGroup>

          <FieldGroup label="Prix de référence (optionnel)">
            <NumberField value={refPrice} onChange={setRefPrice} step="0.1" suffix="€" ariaLabel="Prix de référence" />
            {refPricedCount > 0 ? (
              <div>
                <div style={{
                  marginTop: 8, background: T.surface, border: `1px solid ${T.rule}`,
                  borderRadius: 12, overflow: 'hidden',
                }}>
                  <ToggleRow label="Mettre à jour les boissons existantes"
                    sub={`${refPricedCount} au prix de référence${customCount > 0 ? ` · ${customCount} personnalisée${plur(customCount)} préservée${plur(customCount)}` : ''}`}
                    on={applyToExisting} onToggle={() => setApplyToExisting(v => !v)} last />
                </div>
                {refDirty && applyToExisting && (
                  <div style={{
                    marginTop: 6, color: T.accent, fontSize: 11, letterSpacing: 0.2,
                  }}>
                    {refPricedCount} boisson{plur(refPricedCount)} <span style={{ fontFamily: fontNum }}>→ {liveNewVal != null ? fmtPrice(liveNewVal) : 'sans prix'}</span>
                  </div>
                )}
              </div>
            ) : (
              <div style={{ marginTop: 6, color: T.muted, fontSize: 11, lineHeight: 1.4 }}>
                Toutes les entrées ont un prix personnalisé — ce prix ne sera repris que par les nouveaux ajouts.
              </div>
            )}
          </FieldGroup>

          <FieldGroup label="Note">
            <RatingField value={rating} onChange={setRating} />
          </FieldGroup>

          {err && (
            <div style={{
              color: T.accent2, background: T.dangerSoftBg,
              border: `1px solid ${T.dangerSoftBorder}`,
              padding: '8px 12px', borderRadius: 10, fontSize: 12, marginBottom: 10,
            }}>{err}</div>
          )}

          <button type="button" onClick={busy ? undefined : delAll} disabled={busy} style={{
            width: '100%',
            marginTop: 18, padding: '12px', textAlign: 'center', borderRadius: 12,
            background: T.dangerSoftBg,
            color: T.accent2,
            border: `1px solid ${T.dangerSoftBorder}`,
            fontSize: 12.5, fontWeight: 500, cursor: busy ? 'wait' : 'pointer',
            opacity: busy ? 0.5 : 1,
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            fontFamily: 'inherit',
          }}>
            <SvgIcon icon={Ic.trash} size={13} />
            Supprimer toutes les entrées
          </button>
        </div>
        <div style={{
          padding: '12px 18px calc(22px + env(safe-area-inset-bottom))',
          borderTop: `1px solid ${T.rule}`, display: 'flex', gap: 10,
        }}>
          <button type="button" onClick={close} style={{
            flex: 1, padding: '14px', textAlign: 'center', borderRadius: 12,
            background: T.surface2, color: T.ink2, fontSize: 13, cursor: 'pointer',
            border: `1px solid ${T.rule}`, fontFamily: 'inherit',
          }}>Annuler</button>
          <button type="button" onClick={busy ? undefined : save} disabled={busy} style={{
            flex: 2, padding: '14px', textAlign: 'center', borderRadius: 12,
            background: T.accent, color: T.accentInk, fontSize: 13, fontWeight: 600,
            cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.5 : 1,
            border: 'none', fontFamily: 'inherit',
            boxShadow: `0 4px 18px ${withAlpha(T.accent, 0.4)}`,
          }}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
        </div>
      </div>
    </SheetOverlay>
  );
}
// ── Settings drawer ────────────────────────────────────────────────
const BACKUP_KINDS = {
  auto: 'Quotidienne', 'pre-import': 'Avant import', 'pre-restore': 'Avant restauration',
  'pre-clear': 'Avant réinitialisation', 'pre-v5': 'Avant mise à jour',
  'pre-normalize-categories': 'Avant fusion des catégories',
};
function backupKind(label) { return BACKUP_KINDS[label] || 'Sauvegarde'; }
function fmtBackupDate(d) {
  return `${fmtDateMedium(localDate(d))} ${d.getFullYear()} · ${localTime(d)}`;
}

function DataSettings({ close }) {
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
    try { await action(); }
    catch { setProblem(failure); }
    finally { setBusy(false); }
  };

  const download = () => run(async () => {
    const json = await window.dbManager.exportData();
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `alconote-${localDate(new Date())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    Toast.show('Données exportées');
  }, 'Export impossible. Réessaie sans fermer l’application.');

  const restore = async (text, password) => {
    const ok = await Confirm.ask({
      title: 'Remplacer tes données ?',
      message: 'L’import remplace ton journal et tes réglages. Si le partage est actif, le journal importé sera visible par ton groupe.',
      confirmText: 'Importer', danger: true,
    });
    if (!ok) return;
    await window.dbManager.importData(text, password);
    await window.shareEngine?.reload();
    window.dataBus.bump();
    change();
    Toast.show('Données importées');
  };
  const onFile = (ev) => {
    const selected = ev.target.files[0];
    ev.target.value = '';
    if (!selected) return;
    change();
    run(async () => {
      const text = await selected.text();
      if (JSON.parse(text).format) change('import', text);
      else await restore(text);
    }, 'Import impossible. Vérifie le fichier AlcoNote.');
  };

  const erase = (permanent) => run(async () => {
    const ok = await Confirm.ask(permanent ? {
      title: 'Effacer les données locales ?',
      message: 'Le journal, les sauvegardes locales et les données de partage locales seront supprimés de cet appareil. Les fichiers exportés, ton compte et sa sauvegarde en ligne restent intacts.',
      confirmText: 'Effacer définitivement', danger: true,
    } : {
      title: 'Réinitialiser le journal ?',
      message: 'Les boissons, catégories, notes et réglages seront effacés. Les sauvegardes et le cache de partage resteront sur cet appareil.',
      confirmText: 'Réinitialiser', danger: true,
    });
    if (!ok) return;
    if (permanent) {
      await window.shareEngine?.stopForErase();
      await window.dbManager.eraseDevice();
      window.location.reload();
    } else {
      await clearAllData();
      await window.shareEngine?.reload();
      Toast.show('Journal réinitialisé');
      close();
    }
  }, 'Effacement incomplet. Ferme les autres onglets AlcoNote et recharge l’application.');

  const openBackups = () => run(async () => {
    const list = await window.dbManager.listBackups();
    change('backups');
    setBackups(list);
  }, 'Sauvegardes illisibles. Recharge l’application.');
  const restoreLocal = (backup) => run(async () => {
    const ok = await Confirm.ask({
      title: 'Restaurer cette sauvegarde ?',
      message: `Ton journal et tes réglages seront remplacés par ceux du ${fmtBackupDate(backup.createdAt)}. L’état actuel est d’abord sauvegardé sur cet appareil. Les réglages de partage restent inchangés.`,
      confirmText: 'Restaurer', danger: true,
    });
    if (!ok) return;
    await window.dbManager.restoreBackup(backup.id);
    await window.shareEngine?.reload();
    window.dataBus.bump();
    change();
    Toast.show('Sauvegarde restaurée');
  }, 'Restauration impossible. Tes données n’ont pas été modifiées.');

  const hint = { color: T.ink2, fontSize: 13, lineHeight: 1.5 };
  const action = {
    ...ghostButton, background: T.accent, color: T.accentInk, fontWeight: 600,
    width: '100%', padding: 12, borderRadius: 12, fontSize: 13, minHeight: 44, textAlign: 'center',
  };
  return (
    <SettingsGroup label="Données">
      <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        {!mode && <>
          <SettingRow label="Exporter" icon={Ic.download} onClick={download} />
          <SettingRow label="Importer" icon={Ic.upload} onClick={() => fileInput.current.click()} />
          <SettingRow label="Sauvegardes locales" icon={Ic.clockArrow} onClick={openBackups} />
          <SettingRow label="Tout effacer" danger onClick={() => change('erase')} last />
        </>}
        {mode === 'import' && (
          <div style={{ padding: 14, display: 'grid', gap: 10, gridTemplateColumns: 'minmax(0, 1fr)' }}>
            <strong style={hint}>Fichier chiffré</strong>
            <div style={hint}>Ce fichier vient d’un ancien export protégé. Saisis le mot de passe choisi à ce moment-là.</div>
            {supported ? <>
              <input type="password" style={{ ...inputS(), fontSize: 16 }} aria-label="Mot de passe de sauvegarde"
                autoComplete="current-password" value={secret} onChange={e => setSecret(e.target.value)}
                placeholder="Mot de passe" />
              <button type="button" style={action}
                onClick={() => run(() => restore(file, secret), 'Mot de passe incorrect ou fichier illisible.')}>
                {busy ? 'En cours…' : 'Déchiffrer et importer'}
              </button>
            </> : <div role="alert" style={hint}>Déchiffrement indisponible. Ouvre AlcoNote en HTTPS dans un navigateur récent.</div>}
          </div>
        )}
        {mode === 'backups' && !picked && <>
          <div style={{ ...hint, padding: 14 }}>
            AlcoNote garde sur cet appareil une copie par jour (les 5 dernières) et une copie avant chaque import, restauration ou réinitialisation.
          </div>
          {backups.length === 0 && <div style={{ ...hint, color: T.muted, padding: '0 14px 14px' }}>Aucune sauvegarde pour l’instant.</div>}
          {backups.map(b => (
            <SettingRow key={b.id} label={fmtBackupDate(b.createdAt)}
              value={`${backupKind(b.label)} · ${b.valid ? `${b.drinks} boisson${b.drinks > 1 ? 's' : ''}` : 'illisible'}`}
              onClick={b.valid ? () => setPicked(b) : undefined} />
          ))}
        </>}
        {mode === 'backups' && picked && <>
          <div style={{ padding: 14, display: 'grid', gap: 6 }}>
            <strong style={hint}>{backupKind(picked.label)} · {fmtBackupDate(picked.createdAt)}</strong>
            <div style={hint}>
              {picked.drinks} boisson{picked.drinks > 1 ? 's' : ''}, {picked.categories} catégorie{picked.categories > 1 ? 's' : ''}, {picked.ratings} note{picked.ratings > 1 ? 's' : ''}.
              {picked.firstDate && ` Du ${fmtDateMedium(picked.firstDate)} ${picked.firstDate.slice(0, 4)} au ${fmtDateMedium(picked.lastDate)} ${picked.lastDate.slice(0, 4)}.`}
            </div>
          </div>
          <SettingRow label="Restaurer cette sauvegarde" danger onClick={() => restoreLocal(picked)} />
          <SettingRow label="Retour à la liste" onClick={() => setPicked(null)} />
        </>}
        {mode === 'erase' && <>
          <div style={{ ...hint, padding: 14 }}>
            Pour retirer tes données partagées du serveur, quitte ton groupe avant l’effacement.
            Ton compte et sa sauvegarde en ligne restent intacts : reconnecte-toi pour tout retrouver.
          </div>
          <SettingRow label="Réinitialiser en gardant les sauvegardes" onClick={() => erase(false)} />
          <SettingRow label="Tout effacer sur cet appareil" danger onClick={() => erase(true)} />
        </>}
        {problem && <div role="alert" style={{ ...hint, color: T.accent2, padding: 14 }}>{problem}</div>}
        {mode && <SettingRow label="Annuler" onClick={() => change()} last />}
        <input ref={fileInput} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={onFile} />
      </fieldset>
    </SettingsGroup>
  );
}

function SettingsDrawer({ open, onClose }) {
  const settings = useSettings();
  const calib = useCalibration();
  // Read the running SW's reported version so the footer always
  // matches the cache actually shipping. Falls back to "—" when no
  // SW is registered (browser preview, file://).
  const swVersion = useSWVersion();
  // Fermeture animée (le tiroir repart vers la gauche) — ré-armée à l'ouverture.
  const [closing, close] = useSheetClose(onClose, open);

  if (!open) return null;

  const defaults = [];
  if (!Number(settings.userWeight)) defaults.push(`${DEFAULT_WEIGHT_KG} kg`);
  if (!['male', 'female'].includes(settings.userGender)) defaults.push('le coefficient masculin');

  return (
    <SheetOverlay onClose={close} closing={closing} side="left" label="Paramètres">
      <div style={{
        background: T.bg, width: 'min(360px, 100vw)', height: '100%',
        borderRight: `1px solid ${T.rule}`,
        display: 'flex', flexDirection: 'column',
      }}>
        <div style={{
          padding: 'calc(36px + env(safe-area-inset-top)) 20px 18px',
          borderBottom: `1px solid ${T.rule}`,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <div style={{
            fontFamily: fontSerif, fontSize: 24, color: T.ink,
            letterSpacing: -0.4, fontStyle: 'italic',
          }}>Paramètres</div>
          <button type="button" onClick={close} aria-label="Fermer les paramètres" style={{
            width: 32, height: 32, borderRadius: 99, background: T.surface2,
            display: 'grid', placeItems: 'center', color: T.ink2, cursor: 'pointer',
            border: 'none', padding: 0, fontFamily: 'inherit',
          }}><SvgIcon icon={Ic.close} size={14} /></button>
        </div>

        <div style={{ flex: 1, overflow: 'auto', padding: '14px 20px' }}>
          <AccountSettings />

          <SettingsGroup label="Apparence">
            <ThemePicker />
          </SettingsGroup>

          <SettingsGroup label="Profil">
            <ProfileRow label="Poids (kg)" numeric min={30} max={200} step={0.5}
              value={settings.userWeight != null ? String(settings.userWeight) : ''}
              onSave={(v) => { const n = parseDecimal(v); saveSetting('userWeight', (v && !isNaN(n)) ? n : null); }} />
            <GenderPicker value={settings.userGender || ''} onChange={(v) => saveSetting('userGender', v || null)} />
            <ProfileRow label="Taille (cm)" numeric min={50} max={250} step={1}
              value={settings.userHeight != null ? String(settings.userHeight) : ''}
              onSave={(v) => { const n = parseDecimal(v); saveSetting('userHeight', (v && n > 0) ? Math.round(n) : null); }} />
            <BirthDateRow value={settings.userBirthDate || ''}
              onSave={(v) => saveSetting('userBirthDate', v || null)} />
            <BreathUnitPicker value={settings['bac.breathUnit'] || BREATH_DEFAULT_UNIT}
              onChange={(v) => saveSetting('bac.breathUnit', v)} last />
            <div style={{ color: T.ink2, fontSize: 12, lineHeight: 1.5, padding: '0 14px 12px' }}>
              {bacModelLine(settings, calib.calibration)}
              {defaults.length > 0 && <> Le calcul d’alcoolémie utilise par défaut {defaults.join(' et ')}.</>}
            </div>
          </SettingsGroup>

          <CompanionsSettings />

          <DataSettings close={close} />

          <SharingSection />

          <div style={{
            color: T.muted, fontSize: 10, textAlign: 'center',
            padding: '24px 0', letterSpacing: 0.3,
          }}>AlcoNote · {swVersion || '—'}</div>
        </div>
      </div>
    </SheetOverlay>
  );
}

function ThemePicker() {
  useTheme();
  const current = T._name;
  return (
    <div style={{ display: 'flex', gap: 0 }} role="radiogroup" aria-label="Thème">
      {[['light', 'Clair', Ic.sun], ['dark', 'Sombre', Ic.moon]].map(([id, label, icon], i) => (
        <button key={id} type="button" role="radio" aria-checked={current === id}
          onClick={() => applyTheme(id)} style={{
            flex: 1, padding: '14px 0', textAlign: 'center',
            fontSize: 13, cursor: 'pointer',
            background: current === id ? T.accentSoft : 'transparent',
            color: current === id ? T.accent : T.ink2,
            fontWeight: current === id ? 600 : 400,
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            borderTop: 'none', borderLeft: 'none', borderBottom: 'none',
            borderRight: i === 0 ? `1px solid ${T.rule}` : 'none',
            letterSpacing: -0.1, fontFamily: 'inherit',
          }}>
          <SvgIcon icon={icon} size={15} />
          {label}
        </button>
      ))}
    </div>
  );
}

// Ligne « modèle utilisé » du profil (helper pur) : Watson si date de
// naissance et taille, sinon Widmark ; β retenu (sans calibration au lot 2).
function bacModelLine(settings, calibration = null) {
  const s = settings || {};
  const watson = bacUsesWatson({ birthDate: s.userBirthDate, height: Number(s.userHeight) });
  const model = watson
    ? 'Modèle : Watson.'
    : 'Modèle : Widmark — renseigne ta date de naissance et ta taille pour plus de précision.';
  if (!calibration) return `${model} Élimination retenue : ${BAC_BETA0} mg/L/h.`;
  const { nights, points } = calibration;
  return `${model} Élimination retenue : ${Math.round(calibration.beta)} mg/L/h · `
    + `${nights} soirée${nights > 1 ? 's' : ''}, ${points} mesure${points > 1 ? 's' : ''}.`;
}

// Date de naissance : sélecteur natif, sans limite d'âge ; seule une date
// future est refusée. Reste sur l'appareil (jamais publiée dans le partage).
function BirthDateRow({ value, onSave, last }) {
  const [v, setV] = React.useState(value);
  const [err, setErr] = React.useState('');
  React.useEffect(() => setV(value), [value]);
  const commit = (next) => {
    setV(next);
    if (next && next > localDate(new Date())) { setErr('Date dans le futur'); return; }
    setErr('');
    if (next !== value) onSave(next);
  };
  return (
    <div style={{ padding: '10px 14px', borderBottom: last ? 'none' : `1px solid ${T.rule}` }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ color: T.ink, fontSize: 13.5, letterSpacing: -0.1 }}>Date de naissance</span>
        <input type="date" value={v} max={localDate(new Date())} aria-label="Date de naissance"
          onChange={(e) => commit(e.target.value)}
          style={{
            width: 150, minHeight: PICKER_MIN_H_COMPACT, boxSizing: 'border-box',
            background: T.surface2, border: `1px solid ${err ? T.accent2 : T.rule}`,
            borderRadius: 8, padding: '6px 10px', color: T.ink, fontSize: 13,
            fontFamily: fontNum, outline: 'none', WebkitAppearance: 'none', appearance: 'none',
          }}/>
      </div>
      {err && <div role="alert" style={{ color: T.accent2, fontSize: 12, marginTop: 6 }}>{err}</div>}
    </div>
  );
}

function ProfileRow({ label, value, onSave, last, numeric, step, min, max, ...inputProps }) {
  const [v, setV] = React.useState(value);
  React.useEffect(() => setV(value), [value]);
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '10px 14px', borderBottom: last ? 'none' : `1px solid ${T.rule}`,
      gap: 10,
    }}>
      <span style={{ color: T.ink, fontSize: 13.5, letterSpacing: -0.1 }}>{label}</span>
      {numeric ? (
        // Numeric profile fields (e.g. weight) get the decimal keypad and
        // accept a comma or a dot. Save on blur (the input's blur bubbles).
        <NumberField value={v} onChange={setV} onBlur={() => onSave(v)}
          ariaLabel={label} step={step} min={min} max={max} placeholder=""
          style={{ width: 80, padding: '6px 10px', fontSize: 13, textAlign: 'right', borderRadius: 8 }} />
      ) : (
        <input value={v} onChange={(e) => setV(e.target.value)} onBlur={() => onSave(v)}
          aria-label={label}
          {...inputProps}
          style={{
            width: 80, background: T.surface2, border: `1px solid ${T.rule}`,
            borderRadius: 8, padding: '6px 10px', color: T.ink, fontSize: 13,
            fontFamily: fontSans, outline: 'none', textAlign: 'right',
          }}/>
      )}
    </div>
  );
}

function GenderPicker({ value, onChange, last }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '10px 14px', borderBottom: last ? 'none' : `1px solid ${T.rule}`,
      gap: 10,
    }}>
      <span style={{ color: T.ink, fontSize: 13.5, letterSpacing: -0.1 }}>Sexe</span>
      <div role="radiogroup" aria-label="Sexe" style={{
        display: 'flex', gap: 4, padding: 3,
        background: T.surface2, borderRadius: 10, border: `1px solid ${T.rule}`,
      }}>
        {[['', '—'], ['male', 'Homme'], ['female', 'Femme']].map(([k, label]) => (
          <button key={k || 'none'} type="button" role="radio" aria-checked={value === k}
            onClick={() => onChange(k)} style={{
              padding: '6px 10px', borderRadius: 7, textAlign: 'center',
              fontSize: 11, cursor: 'pointer', letterSpacing: -0.1,
              background: value === k ? T.ink : 'transparent',
              color: value === k ? T.bg : T.ink2,
              fontWeight: value === k ? 600 : 400, minWidth: 38,
              border: 'none', fontFamily: 'inherit',
            }}>{label}</button>
        ))}
      </div>
    </div>
  );
}

// Unité affichée par l'éthylotest (cahier v4 § 5.4), réglage `bac.breathUnit`.
const BREATH_UNIT_SHORT = { air_mgl: 'mg/L air', blood_gl: 'g/L', permille: '‰', pct: '%' };
function BreathUnitPicker({ value, onChange, last }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '10px 14px', borderBottom: last ? 'none' : `1px solid ${T.rule}`, gap: 10,
    }}>
      <span style={{ color: T.ink, fontSize: 13.5, letterSpacing: -0.1 }}>Éthylotest</span>
      <div role="radiogroup" aria-label="Unité de l’éthylotest" style={{
        display: 'flex', gap: 4, padding: 3,
        background: T.surface2, borderRadius: 10, border: `1px solid ${T.rule}`,
      }}>
        {Object.keys(BREATH_UNITS).map(k => (
          <button key={k} type="button" role="radio" aria-checked={value === k}
            aria-label={BREATH_UNITS[k].label} onClick={() => onChange(k)} style={{
              padding: '6px 8px', borderRadius: 7, textAlign: 'center',
              fontSize: 11, cursor: 'pointer', letterSpacing: -0.1,
              background: value === k ? T.ink : 'transparent',
              color: value === k ? T.bg : T.ink2,
              fontWeight: value === k ? 600 : 400, minWidth: 32,
              border: 'none', fontFamily: 'inherit',
            }}>{BREATH_UNIT_SHORT[k]}</button>
        ))}
      </div>
    </div>
  );
}

function SettingsGroup({ label, children }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{
        fontSize: 10, letterSpacing: 1.4, textTransform: 'uppercase',
        color: T.muted, fontWeight: 500, marginBottom: 8, padding: '0 4px',
      }}>{label}</div>
      <div style={{
        background: T.surface, border: `1px solid ${T.rule}`, borderRadius: 14,
        overflow: 'hidden',
      }}>{children}</div>
    </div>
  );
}

function SettingRow({ label, value, icon, danger, last, onClick }) {
  const Tag = onClick ? 'button' : 'div';
  const extra = onClick ? { type: 'button' } : {};
  return (
    <Tag {...extra} onClick={onClick} style={{
      width: '100%',
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '12px 14px',
      borderTop: 'none', borderLeft: 'none', borderRight: 'none',
      borderBottom: last ? 'none' : `1px solid ${T.rule}`,
      cursor: onClick ? 'pointer' : 'default', gap: 10,
      background: 'transparent', fontFamily: 'inherit',
      color: 'inherit', textAlign: 'left',
    }}>
      <span style={{
        color: danger ? T.accent2 : T.ink, fontSize: 13.5, letterSpacing: -0.1,
        display: 'flex', alignItems: 'center', gap: 10,
      }}>
        {icon && <SvgIcon icon={icon} size={14} color={T.muted}/>}
        {label}
      </span>
      {/* Seule la valeur éventuelle est rendue à droite. */}
      {value !== undefined && <span style={{ color: T.muted, fontSize: 12.5 }}>{value}</span>}
    </Tag>
  );
}
// Interrupteur (switch) DA pour les options de partage.
function ToggleRow({ label, sub, on, onToggle, last }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '12px 14px', borderBottom: last ? 'none' : `1px solid ${T.rule}`, gap: 12,
    }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ color: T.ink, fontSize: 13.5, letterSpacing: -0.1 }}>{label}</div>
        {sub && <div style={{ color: T.muted, fontSize: 11, marginTop: 2, lineHeight: 1.4 }}>{sub}</div>}
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onToggle} style={{
        width: 42, height: 25, borderRadius: 99, flexShrink: 0, position: 'relative',
        cursor: 'pointer', padding: 0, fontFamily: 'inherit',
        background: on ? T.accent : T.surface3, border: `1px solid ${on ? T.accent : T.rule}`,
        transition: `background ${MOTION.base}ms ${MOTION.ease}, border-color ${MOTION.base}ms ${MOTION.ease}`,
      }}>
        {/* Le curseur glisse en transform (compositeur seul, pas de layout). */}
        <span style={{
          position: 'absolute', top: 2, left: 2, width: 19, height: 19,
          borderRadius: 99, background: on ? T.accentInk : T.muted,
          transform: `translate3d(${on ? 17 : 0}px, 0, 0)`,
          transition: `transform ${MOTION.base}ms ${MOTION.easeOut}, background ${MOTION.base}ms ${MOTION.ease}`,
        }} />
      </button>
    </div>
  );
}

// Section « Partage entre amis » du tiroir Paramètres.
function SharingSection() {
  const s = useShare();
  if (!s.available) return null;

  const onToggleEnabled = async () => {
    if (!s.enabled) {
      const ok = await Confirm.ask({
        title: 'Activer le partage entre amis ?',
        message: "Tes boissons (sans localisation) et tes notes seront partagées avec les membres de ton groupe, qui pourront voir tes statistiques. Désactivable à tout moment.",
        confirmText: 'Activer',
      });
      if (!ok) return;
    }
    await shareEngine.setEnabled(!s.enabled);
  };
  const onToggleBac = async () => {
    if (!s.shareBac) {
      const ok = await Confirm.ask({
        title: 'Partager ton alcoolémie ?',
        message: "Pour estimer ton taux d'alcoolémie en direct chez tes amis, ton poids et ton sexe seront partagés avec ton groupe.",
        confirmText: 'Partager',
      });
      if (!ok) return;
    }
    await shareEngine.setShareBac(!s.shareBac);
  };
  const onToggleHistory = async () => {
    if (s.shareHistory) {
      const ok = await Confirm.ask({
        title: 'Ne plus partager ton historique ?',
        message: 'Tes boissons seront retirées du serveur du groupe et de l’appareil de tes amis à la prochaine synchronisation, même si tu es hors ligne maintenant. Ton alcoolémie, Comparer et le classement n’auront plus de données pour toi.',
        confirmText: 'Retirer', danger: true,
      });
      if (!ok) return;
    }
    await shareEngine.setShareHistory(!s.shareHistory);
  };
  const onCreate = async () => {
    try { await shareEngine.createGroup(); Toast.show('Groupe créé'); }
    catch (e) { Toast.show(shareErrorMessage(e)); }
  };
  const onLeave = async () => {
    const ok = await Confirm.ask({
      title: 'Quitter le groupe ?',
      message: 'Tes données partagées seront retirées et tu ne verras plus celles des autres membres.',
      confirmText: 'Quitter', danger: true,
    });
    if (!ok) return;
    try { await shareEngine.leaveGroup(); Toast.show('Groupe quitté'); }
    catch (e) { Toast.show(shareErrorMessage(e)); }
  };
  // Copier le code d'invitation — en le RÉCUPÉRANT d'abord s'il manque. Le
  // code local n'est qu'un cache (perdu à la réinstallation, absent quand on a
  // rejoint depuis un autre appareil) : sans cette récupération, la ligne
  // affichait « — » et le groupe devenait impossible à faire rejoindre.
  const onCopyCode = async () => {
    let code = s.inviteCode;
    if (!code) {
      try { code = await shareEngine.ensureInviteCode({ force: true }); }
      catch (e) { code = null; }
      if (!code) { Toast.show("Code d'invitation indisponible — réessaie en ligne"); return; }
    }
    try { await navigator.clipboard.writeText(code); Toast.show('Code copié'); }
    catch (e) { Toast.show(code); }
  };
  const memberCount = (s.members || []).filter(m => m.userId !== s.userId).length;

  // Le partage exige un compte, sauf pour une ancienne identité déjà en groupe.
  if (!hasAccount() && !s.groupId) {
    return (
      <SettingsGroup label="Partage entre amis">
        <div style={{ color: T.ink2, fontSize: 13, lineHeight: 1.5, padding: '12px 14px' }}>
          Connecte-toi (section Compte, en haut) pour partager avec tes amis.
        </div>
      </SettingsGroup>
    );
  }

  return (
    <SettingsGroup label="Partage entre amis">
      <ToggleRow label="Activer le partage" sub="Boissons (sans lieu ni prix) + notes, au choix ci-dessous"
        on={s.enabled} onToggle={onToggleEnabled} last={!s.enabled} />
      {s.enabled && (
        <>
          <ProfileRow label="Pseudo" value={s.displayName || ''} onSave={(v) => shareEngine.setDisplayName(v)} />
          <ToggleRow label="Historique détaillé" sub="Chaque boisson : nom, quantité, degré, date. Jamais le prix ni le lieu"
            on={s.shareHistory} onToggle={onToggleHistory} />
          {s.shareHistory && <>
            <ToggleRow label="Notes" sub="Tes étoiles sur chaque boisson"
              on={s.shareRatings} onToggle={() => shareEngine.setShareRatings(!s.shareRatings)} />
            <ToggleRow label="Partager mon alcoolémie" sub="Partage poids + sexe (modèle Widmark)"
              on={s.shareBac} onToggle={onToggleBac} />
          </>}
          {!s.groupId ? (
            <SettingRow label="Créer un groupe" icon={Ic.users} onClick={onCreate} last />
          ) : (
            <>
              <SettingRow label="Code d'invitation" value={s.inviteCode || '—'} onClick={onCopyCode} />
              <SettingRow label="Membres" value={String(memberCount)} />
              <SettingRow label="Quitter le groupe" danger onClick={onLeave} last />
            </>
          )}
        </>
      )}
    </SettingsGroup>
  );
}

Object.assign(window, {
  AddDrinkSheet, ScannerSheet, DrinkDetailSheet, EditFamilySheet, EditEntrySheet,
  SettingsDrawer, ImpactStat, FactCell,
  drinkEndedAtFor, bacModelLine, BirthDateRow, EventSheet, VomitSafetyCard, BreathFields, BreathUnitPicker, BREATH_TIPS, ThemePicker, ProfileRow, GenderPicker, SettingsGroup, SettingRow,
  ToggleRow, SharingSection, backupKind, fmtBackupDate,
});
