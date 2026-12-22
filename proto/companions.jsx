// companions.jsx — Compagnons de soirée (cahier des charges v4 § 8, V1).
//
// Stockage : `drinks.with` = uid de la table `people` (contact libre ou ami du
// partage via `friendAuthorId`), jamais la session (son id n'est pas stable).
// Tout reste LOCAL : rien n'est publié dans le partage (localDrinkToShared ne
// copie pas `with`), donc un ami n'est jamais « tagué » chez les autres.
//
// Chargé AVANT stats.jsx (STATS_SECTIONS référence CompanionsSection au
// chargement). Les globaux des fichiers suivants (sessions, share, wrapped…)
// ne sont lus qu'à l'exécution.

// ── Helpers purs (testables sous stub-globals) ────────────────────

function drinkCompanions(d) { return (d && Array.isArray(d.with)) ? d.with : []; }

// Union des compagnons des boissons d'une session, dans l'ordre d'apparition.
function sessionCompanionUids(session) {
  const out = [];
  for (const d of (session && session.drinks) || []) {
    for (const u of drinkCompanions(d)) if (!out.includes(u)) out.push(u);
  }
  return out;
}

// La boisson suivante reprend les compagnons de la précédente tant que la
// session est ouverte (cahier v4 § 8.1) ; [] sinon.
function companionsCarryOver(sessions, nowMs = Date.now()) {
  const open = (sessions || []).find(s => s.startTs <= nowMs && s.endTs > nowMs);
  if (!open || !(open.drinks || []).length) return [];
  const last = open.drinks.reduce((a, d) => ((d._ts || 0) >= (a._ts || 0) ? d : a));
  return drinkCompanions(last).slice();
}

function peopleByUid(people) {
  return new Map((people || []).map(p => [p.uid, p]));
}

// « Paul, Léa » — les uid inconnus (personne supprimée ailleurs) sont ignorés.
function companionNames(uids, people) {
  const byUid = people instanceof Map ? people : peopleByUid(people);
  return (uids || []).map(u => byUid.get(u)).filter(Boolean).map(p => p.name);
}

function _mostFrequent(values) {
  const n = new Map();
  for (const v of values) if (v) n.set(v, (n.get(v) || 0) + 1);
  let best = null;
  for (const [v, c] of n) if (!best || c > best.c || (c === best.c && v.localeCompare(best.v) < 0)) best = { v, c };
  return best ? best.v : null;
}

// Stats « Compagnons » (§ 8.2, point 1). Par personne : sessions communes,
// alcool pur moyen par session, dépenses (prix saisis), lieu le plus fréquent
// (ville, comme le Wrapped). `solo` : la même moyenne sans aucun compagnon.
// Corrélation seulement : l'écran le rappelle.
function companionStats(sessions, people) {
  const byUid = peopleByUid(people);
  const rows = new Map();
  const solo = { sessions: 0, grams: 0 };
  for (const s of sessions || []) {
    if (s.light) continue;
    const drinks = s.drinks || [];
    const grams = drinks.reduce((a, d) => a + drinkAlcoholGrams(d), 0);
    const uids = sessionCompanionUids(s).filter(u => byUid.has(u));
    if (!uids.length) { solo.sessions++; solo.grams += grams; continue; }
    const spend = computeSpendingSummary(drinks);
    const places = drinks.map(d => placeZoneLabel(d.location && d.location.address));
    for (const u of uids) {
      const r = rows.get(u) || { uid: u, name: byUid.get(u).name, sessions: 0, grams: 0, spend: 0, priced: 0, places: [] };
      r.sessions++;
      r.grams += grams;
      if (spend.count) { r.spend += spend.total; r.priced++; }
      r.places.push(...places);
      rows.set(u, r);
    }
  }
  const list = [...rows.values()].map(r => ({
    uid: r.uid, name: r.name, sessions: r.sessions,
    avgGrams: r.grams / r.sessions,
    spend: r.priced ? r.spend : null,
    place: _mostFrequent(r.places),
  })).sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name));
  return { rows: list, solo: { sessions: solo.sessions, avgGrams: solo.sessions ? solo.grams / solo.sessions : null } };
}

// Souvenir (§ 8.2, point 3) : session avec compagnons commencée le même jour
// du calendrier il y a N ans (la plus récente). null sinon.
function companionMemory(sessions, people, now = new Date()) {
  const byUid = peopleByUid(people);
  let best = null;
  for (const s of sessions || []) {
    const d = new Date(s.startTs);
    const years = now.getFullYear() - d.getFullYear();
    if (years < 1 || d.getMonth() !== now.getMonth() || d.getDate() !== now.getDate()) continue;
    const names = companionNames(sessionCompanionUids(s), byUid);
    if (!names.length || (best && best.years <= years)) continue;
    best = { years, names, count: (s.drinks || []).length, sessionId: s.id };
  }
  return best;
}

// Binôme (§ 8.2, point 4) : la personne la plus souvent présente sur des
// sessions de la période, avec le lieu (ville) le plus fréquent ensemble.
function companionDuo(sessions, people) {
  const top = companionStats(sessions, people).rows[0];
  return top || null;
}

// Suggestion (§ 8.2, point 2) : un ami qui partage son historique a une
// session qui recouvre la mienne dans le temps, et il n'est ni déjà compagnon
// ni écarté. `friendSessions` : Map authorId → sessions. Rien n'est écrit
// sans confirmation.
function companionSuggestions(session, members, friendSessions, people, dismissed = []) {
  if (!session) return [];
  const mine = new Set(sessionCompanionUids(session));
  const linked = new Map((people || []).filter(p => p.friendAuthorId).map(p => [p.friendAuthorId, p.uid]));
  const skip = new Set(dismissed || []);
  return (members || []).filter(m => {
    if (!m || !m.userId || m.shareHistory === false) return false;
    if (linked.has(m.userId) && mine.has(linked.get(m.userId))) return false;
    if (skip.has(suggestionKey(session, m.userId))) return false;
    const list = (friendSessions && friendSessions.get(m.userId)) || [];
    return list.some(fs => !fs.light && fs.startTs < session.endTs && fs.endTs > session.startTs);
  });
}

// Clé d'un refus : liée à la première boisson de la session (son id bouge).
function suggestionKey(session, authorId) {
  const first = ((session && session.drinks) || [])[0];
  return `${(first && (first.uid || first.id)) || (session && session.id)}|${authorId}`;
}

const COMPANION_DISMISSED_KEY = 'companions.dismissed';
const MEMORIES_ENABLED_KEY = 'companions.memories';
const MEMORY_SEEN_KEY = 'companions.memorySeen';

function parseJsonList(raw) {
  try { const v = JSON.parse(raw || '[]'); return Array.isArray(v) ? v : []; }
  catch (e) { return []; }
}

// ── Champ « Avec… » ───────────────────────────────────────────────
// Pastilles : personnes connues, amis du partage pas encore liés, « + Nouveau
// compagnon ». `commitRef.current()` → liste finale, nom encore en cours de
// saisie compris : le parent l'attend AVANT d'enregistrer, sinon un nom tapé
// sans « Ajouter » serait perdu.
function CompanionsField({ value, onChange, commitRef }) {
  const { people } = usePeople();
  const members = useGroupMembers();
  const [creating, setCreating] = React.useState(false);
  const [draft, setDraft] = React.useState('');
  const [err, setErr] = React.useState('');
  const selected = value || [];
  const friends = members.filter(m => !people.some(p => p.friendAuthorId === m.userId));
  const toggle = (uid) => onChange(selected.includes(uid) ? selected.filter(u => u !== uid) : [...selected, uid]);
  const chip = (on) => ({
    padding: '8px 12px', borderRadius: 10, fontSize: 12, minHeight: 40,
    border: `1px solid ${on ? T.accent : T.rule}`,
    background: on ? T.accentSoft : 'transparent',
    color: on ? T.accent : T.ink2,
    cursor: 'pointer', letterSpacing: -0.1, fontFamily: 'inherit',
  });
  const pickFriend = async (m) => {
    try { const p = await ensurePersonForFriend(m, people); onChange([...selected, p.uid]); }
    catch (e) { setErr(e && e.message ? e.message : t('erreur')); }
  };
  const commit = async () => {
    const n = creating ? draft.trim() : '';
    if (!n) return selected;
    const p = people.find(x => x.name.trim().toLowerCase() === n.toLowerCase()) || await addPerson({ name: n });
    const next = selected.includes(p.uid) ? selected : [...selected, p.uid];
    onChange(next);
    setDraft(''); setCreating(false);
    return next;
  };
  if (commitRef) commitRef.current = commit;
  const confirm = () => {
    setErr('');
    return commit().catch(e => setErr(e && e.message ? e.message : t('erreur')));
  };
  return (
    <div>
      <div role="group" aria-label={t('compagnons')} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {people.map(p => {
          const on = selected.includes(p.uid);
          return (
            <button key={p.uid} type="button" aria-pressed={on} onClick={() => toggle(p.uid)} style={chip(on)}>
              {p.name}
            </button>
          );
        })}
        {friends.map(m => (
          <button key={m.userId} type="button" aria-pressed={false} onClick={() => pickFriend(m)}
            aria-label={t('amiDuPartage', { v: m.displayName || t('ami') })} style={chip(false)}>
            {m.displayName || t('ami')}
          </button>
        ))}
        {!creating && (
          <button type="button" onClick={() => { setDraft(''); setCreating(true); }}
            aria-label={t('nouveauCompagnon')} style={{
              ...chip(false), border: `1px dashed ${T.rule}`,
              display: 'inline-flex', alignItems: 'center', gap: 4,
            }}>
            <SvgIcon icon={Ic.plus} size={12} />{' '}{t('nouveauCompagnon')}
          </button>
        )}
      </div>
      {creating && (
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <input value={draft} autoFocus maxLength={40}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') { e.preventDefault(); confirm(); }
              if (e.key === 'Escape') { e.stopPropagation(); setCreating(false); }
            }}
            enterKeyHint="done" autoComplete="off" autoCapitalize="words"
            aria-label={t('nomDuCompagnon')}
            style={{ ...inputBaseStyle(), flex: 1, minWidth: 0 }} />
          <button type="button" onClick={confirm} disabled={!draft.trim()} style={{
            border: 'none', fontFamily: 'inherit', cursor: draft.trim() ? 'pointer' : 'default',
            background: T.accent, color: T.accentInk, fontWeight: 600, fontSize: 12.5,
            padding: '0 14px', borderRadius: 12, flexShrink: 0, minHeight: 40,
            opacity: draft.trim() ? 1 : 0.5,
          }}>{t('ajouter')}</button>
        </div>
      )}
      {err && <div role="alert" style={{ color: T.accent2, fontSize: 11, marginTop: 6 }}>{err}</div>}
    </div>
  );
}

// ── Page de session : « Avec : Paul, Léa · modifier » + suggestions ──
function CompanionsSheet({ session, onClose }) {
  const [value, setValue] = React.useState(() => sessionCompanionUids(session));
  const commitRef = React.useRef(null);
  const [busy, setBusy] = React.useState(false);
  const [closing, close] = useSheetClose(onClose);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await setDrinksCompanions((session.drinks || []).map(d => d.id), await commitRef.current());
      Toast.show(t('compagnonsEnregistres'));
      close();
    } catch (e) {
      Toast.show(e && e.message ? e.message : t('erreur'));
      setBusy(false);
    }
  };
  return (
    <SheetOverlay onClose={close} closing={closing} side="top" label={t('compagnonsDeLaSession')}>
      <div style={{
        background: T.bg, color: T.ink, borderRadius: 18, border: `1px solid ${T.rule}`,
        boxShadow: DIALOG_SHADOW, display: 'flex', flexDirection: 'column', overflow: 'hidden',
      }}>
        <div style={{ padding: '18px 18px 12px', display: 'flex', alignItems: 'flex-start', gap: 10 }}>
          <div style={{
            flex: 1, minWidth: 0, fontFamily: fontSerif, fontSize: 22, color: T.ink,
            letterSpacing: -0.3, fontStyle: 'italic', lineHeight: 1.1,
          }}>{t('avecQui')}</div>
          <button type="button" onClick={close} aria-label={t('fermer')} style={{
            width: 30, height: 30, borderRadius: 99, background: T.surface2, flexShrink: 0,
            display: 'grid', placeItems: 'center', color: T.ink2, cursor: 'pointer',
            border: 'none', padding: 0, fontFamily: 'inherit',
          }}><SvgIcon icon={Ic.close} size={14} /></button>
        </div>
        <div style={{ overflowY: 'auto', padding: '0 18px 12px' }}>
          <CompanionsField value={value} onChange={setValue} commitRef={commitRef} />
          <div style={{ color: T.muted, fontSize: 10.5, lineHeight: 1.5, marginTop: 10 }}>
            {t('sAppliqueAToutesLes')}
          </div>
        </div>
        <div style={{ padding: '0 18px 18px', display: 'flex', gap: 10 }}>
          <button type="button" onClick={close} style={{
            flex: 1, padding: '12px', textAlign: 'center', borderRadius: 12,
            background: T.surface2, color: T.ink2, fontSize: 13, cursor: 'pointer',
            border: `1px solid ${T.rule}`, fontFamily: 'inherit',
          }}>{t('annuler')}</button>
          <button type="button" onClick={save} disabled={busy} style={{
            flex: 1.4, padding: '12px', textAlign: 'center', borderRadius: 12,
            background: T.accent, color: T.accentInk, fontSize: 13, fontWeight: 600,
            cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.5 : 1,
            border: 'none', fontFamily: 'inherit',
            boxShadow: `0 4px 18px ${withAlpha(T.accent, 0.4)}`,
          }}>{busy ? t('enregistrement') : t('enregistrer')}</button>
        </div>
      </div>
    </SheetOverlay>
  );
}

// Sessions des amis qui partagent leur historique (même moteur, même cache).
function useFriendSessions(members) {
  const { byAuthor } = usePoolByAuthor();
  return React.useMemo(() => {
    const out = new Map();
    for (const m of members || []) {
      const ds = byAuthor.get(m.userId);
      if (!ds || !ds.length || m.shareHistory === false) continue;
      out.set(m.userId, cachedBACSessions(ds, Number(m.bacWeight) || DEFAULT_WEIGHT_KG, m.bacGender || 'male'));
    }
    return out;
  }, [members, byAuthor]);
}

function SessionCompanionsRow({ session }) {
  const { people } = usePeople();
  const settings = useSettings();
  const members = useGroupMembers();
  const friendSessions = useFriendSessions(members);
  const [editing, setEditing] = React.useState(false);
  const uids = sessionCompanionUids(session);
  const names = companionNames(uids, people);
  const dismissed = parseJsonList(settings[COMPANION_DISMISSED_KEY]);
  const suggestions = companionSuggestions(session, members, friendSessions, people, dismissed);
  const accept = async (m) => {
    const p = await ensurePersonForFriend(m, people);
    await setDrinksCompanions((session.drinks || []).map(d => d.id), [...uids, p.uid]);
    Toast.show(t('ajouteALaSession', { v: m.displayName || t('ami') }));
  };
  const refuse = (m) => saveSetting(COMPANION_DISMISSED_KEY,
    JSON.stringify([...dismissed, suggestionKey(session, m.userId)].slice(-200)));
  return (
    <div style={{ marginBottom: 14 }}>
      <button type="button" onClick={() => setEditing(true)}
        aria-label={names.length ? t('avecModifier', { v: names.join(', ') }) : t('ajouterDesCompagnons')}
        style={{
          ...ghostButton, width: '100%', minHeight: 44, display: 'flex', alignItems: 'center', gap: 8,
          padding: '10px 14px', textAlign: 'left', borderRadius: 14,
          background: T.surface, border: `1px solid ${T.rule}`, color: T.ink,
        }}>
        <SvgIcon icon={Ic.users} size={15} color={T.muted} />
        <span style={{ flex: 1, minWidth: 0, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {names.length ? <>{t('avec')}{' '}{names.join(', ')}</> : <span style={{ color: T.muted }}>{t('avecQui')}</span>}
        </span>
        <span style={{ color: T.accent, fontSize: 12, flexShrink: 0 }}>{names.length ? t('modifier3') : t('ajouter3')}</span>
      </button>
      {suggestions.map(m => (
        <div key={m.userId} role="group" aria-label={t('suggestion', { v: m.displayName || t('ami') })} style={{
          marginTop: 8, display: 'flex', alignItems: 'center', gap: 8,
          padding: '6px 6px 6px 14px', borderRadius: 14,
          background: T.accentSoft, border: `1px solid ${T.accentSoftBorder}`,
        }}>
          <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: T.ink }}>
            {t('tuEtaisAvec')}{' '}{m.displayName || t('cetAmi')} ?
          </span>
          <button type="button" onClick={() => accept(m)} style={{
            border: 'none', fontFamily: 'inherit', cursor: 'pointer', minHeight: 40,
            background: T.accent, color: T.accentInk, fontWeight: 600, fontSize: 12,
            padding: '0 14px', borderRadius: 10,
          }}>{t('oui')}</button>
          <button type="button" onClick={() => refuse(m)} style={{
            ...ghostButton, minHeight: 40, padding: '0 12px', color: T.ink2, fontSize: 12,
          }}>{t('non')}</button>
        </div>
      ))}
      {editing && <CompanionsSheet session={session} onClose={() => setEditing(false)} />}
    </div>
  );
}

// ── Stats : section « Compagnons » ────────────────────────────────
function CompanionsSection({ sessions, hidePrice, collapsed, toggleSection }) {
  const { people } = usePeople();
  const stats = React.useMemo(() => companionStats(sessions, people), [sessions, people]);
  const sub = t('avecQuiTuBoisSur');
  if (!stats.rows.length) {
    return (
      <StatSection id="companions" title={t('compagnons')} sub={sub} collapsed={collapsed} toggleSection={toggleSection}>
        <Card><div style={{
          color: T.muted, fontSize: 12, padding: '8px 0', textAlign: 'center',
          fontStyle: 'italic', fontFamily: fontSerif,
        }}>{t('aucunCompagnonSurCettePeriode')}</div></Card>
      </StatSection>
    );
  }
  const fmtG = (g) => (g == null ? '—' : `${Math.round(g)} g`);
  return (
    <StatSection id="companions" title={t('compagnons')} sub={sub} collapsed={collapsed} toggleSection={toggleSection}>
      <Card style={{ marginBottom: 10 }}>
        <div style={{ display: 'grid', gap: 10 }}>
          {stats.rows.slice(0, 5).map(r => (
            <div key={r.uid}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                <span style={{ color: T.ink, fontSize: 13, fontWeight: 500, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
                <span style={{ color: T.muted, fontSize: 11, fontFamily: fontNum, flexShrink: 0 }}>
                  {tn('nSessions', r.sessions)}
                </span>
              </div>
              <div style={{ display: 'grid', gap: 4 }}>
                <StatRow label={t('alcoolPurMoyenSession')} value={fmtG(r.avgGrams)} />
                {!hidePrice && r.spend != null && <StatRow label={t('depenseEnsemble')} value={fmtPrice(r.spend)} />}
                {r.place && <StatRow label={t('lieuLePlusFrequent')} value={r.place} truncate />}
              </div>
            </div>
          ))}
        </div>
      </Card>
      <Card>
        <StatRow label={t('sansCompagnonAlcoolPurMoyen')}
          value={stats.solo.sessions ? fmtG(stats.solo.avgGrams) : '—'} />
        <div style={{ color: T.muted, fontSize: 10.5, lineHeight: 1.5, marginTop: 8 }}>
          {t('cEstUneCorrelationOn')}
        </div>
      </Card>
    </StatSection>
  );
}

// ── Souvenir dans le bandeau d'accueil (discret, désactivable) ─────
function MemoryBanner({ onOpen }) {
  const { drinks } = useDrinks();
  const settings = useSettings();
  const { people } = usePeople();
  const reduced = useReducedMotion();
  const { weight, gender } = widmarkParams(settings);
  const bacOpts = useBacOpts();
  const enabled = settings[MEMORIES_ENABLED_KEY] !== false;
  const today = localDate(new Date());
  const memory = React.useMemo(() => (enabled && people.length
    ? companionMemory(cachedBACSessions(drinks, weight, gender, bacOpts), people) : null),
    [enabled, drinks, weight, gender, bacOpts, people, today]);
  if (!memory || settings[MEMORY_SEEN_KEY] === today) return null;
  const seen = () => saveSetting(MEMORY_SEEN_KEY, today);
  const when = memory.years === 1 ? t('ilYAUnAn') : t('ilYANAns', { n: memory.years });
  const text = t('soireeAvecConso', { when: when, v: memory.names.join(', '), consos: tn('nConsos', memory.count) });
  return (
    <div role="region" aria-label={t('souvenir')} style={{
      margin: '0 18px 10px', display: 'flex', alignItems: 'center', gap: 4,
      background: T.surface2, border: `1px solid ${T.rule}`, borderRadius: 14,
      animation: reduced ? undefined : `fade ${MOTION.base}ms ${MOTION.easeOut}`,
    }}>
      <button type="button" onClick={() => { seen(); onOpen(memory.sessionId); }}
        aria-label={t('ouvrirLaSession', { text: text })}
        style={{ ...ghostButton, flex: 1, minWidth: 0, textAlign: 'left', padding: '10px 4px 10px 14px', minHeight: 44 }}>
        <div style={{ fontSize: 10, letterSpacing: 0.3, textTransform: 'uppercase', color: T.muted, fontWeight: 500 }}>
          {t('souvenir')}
        </div>
        <div style={{ fontSize: 12.5, color: T.ink2, marginTop: 3 }}>{text}</div>
      </button>
      <button type="button" onClick={seen} aria-label={t('fermerLeSouvenir')} style={{
        ...ghostButton, width: 40, height: 40, flexShrink: 0, display: 'grid', placeItems: 'center',
        color: T.muted, marginRight: 4,
      }}><SvgIcon icon={Ic.close} size={14} /></button>
    </div>
  );
}

// ── Paramètres : souvenirs + liste des compagnons ─────────────────
function CompanionsSettings() {
  const { people } = usePeople();
  const settings = useSettings();
  const on = settings[MEMORIES_ENABLED_KEY] !== false;
  const remove = async (p) => {
    const ok = await Confirm.ask({
      title: t('supprimer3', { name: p.name }),
      message: t('cettePersonneSeraRetireeDe'),
      confirmText: t('supprimer'), danger: true,
    });
    if (!ok) return;
    await deletePerson(p.id);
    Toast.show(t('supprime', { name: p.name }));
  };
  return (
    <SettingsGroup label={t('compagnons')}>
      <ToggleRow label={t('souvenirs')} sub={t('ilYAUnAn2')}
        on={on} onToggle={() => saveSetting(MEMORIES_ENABLED_KEY, !on)} last={!people.length} />
      {people.map((p, i) => (
        <div key={p.uid} style={{
          display: 'flex', alignItems: 'center', gap: 10, padding: '4px 4px 4px 14px',
          borderTop: `1px solid ${T.rule}`,
        }}>
          <span style={{ flex: 1, minWidth: 0, color: T.ink, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {p.name}
            {p.friendAuthorId && <span style={{ color: T.muted, fontSize: 11 }}>{' '}{t('amiDuPartage2')}</span>}
          </span>
          <button type="button" onClick={() => remove(p)} aria-label={t('supprimer4', { name: p.name })} style={{
            ...ghostButton, width: 40, height: 40, display: 'grid', placeItems: 'center', color: T.muted,
          }}><SvgIcon icon={Ic.trash} size={15} /></button>
        </div>
      ))}
    </SettingsGroup>
  );
}

Object.assign(window, {
  drinkCompanions, sessionCompanionUids, companionsCarryOver, peopleByUid, companionNames,
  companionStats, companionMemory, companionDuo, companionSuggestions, suggestionKey,
  COMPANION_DISMISSED_KEY, MEMORIES_ENABLED_KEY, MEMORY_SEEN_KEY,
  CompanionsField, CompanionsSheet, SessionCompanionsRow, useFriendSessions,
  CompanionsSection, MemoryBanner, CompanionsSettings,
});
