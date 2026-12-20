/* AUTO-GENERATED from proto/friends.jsx — do not edit by hand. */
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
// friends.jsx — Onglet « Amis » + vue des stats d'un ami.
//
// La liste montre chaque membre du groupe (pseudo + pastille d'alcoolémie en
// direct). Au tap, on réaffiche le StatsTab existant pour cet ami via des
// Context.Provider surchargés (ses boissons partagées au lieu des miennes) —
// la carte (pas de GPS) et le BAC (si non partagé) sont masqués.

// Ligne d'un ami : étoile favori (si BAC partagé) + pseudo + pastille BAC.
// Deux boutons FRÈRES dans un conteneur non-interactif — l'étoile (toggle
// favori) et le bouton « ouvrir la fiche » — au lieu d'imbriquer l'étoile dans
// la ligne. Plus de button-in-button ni d'élément focusable dans un
// `role="button"` (a11y propre), et plus besoin de garde-fou clavier ni de
// stopPropagation : un clic/Entrée sur l'étoile ne remonte pas au bouton voisin.
// `favorite`/`onToggleFav` viennent de FriendsTab (piloté par props → aucun
// abonnement share par ligne).
// Contexte d'événements d'un ami : vide (repas et vomis jamais publiés).
const FRIEND_NO_EVENTS = {
  events: [],
  loading: false
};
function FriendRow({
  member,
  bac,
  onOpen,
  favorite,
  onToggleFav,
  index = 0
}) {
  const press = usePressScale();
  const reduced = useReducedMotion();
  const name = member.displayName || 'Anonyme';
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'stretch',
      borderBottom: `1px solid ${T.rule}`,
      ...staggerStyle(index, {
        reduced
      })
    }
  }, member.shareBac && /*#__PURE__*/React.createElement("button", {
    type: "button",
    "aria-label": favorite ? `Retirer ${name} des favoris` : `Mettre ${name} en favori`,
    "aria-pressed": !!favorite,
    onClick: () => onToggleFav && onToggleFav(),
    style: {
      ...ghostButton,
      padding: '0 4px 0 14px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      color: favorite ? T.accent : T.muted
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: favorite ? Ic.star : Ic.starOutline,
    size: 17
  })), /*#__PURE__*/React.createElement("button", _extends({
    type: "button"
  }, press.handlers, {
    onClick: () => onOpen(member),
    "aria-label": `Voir les statistiques de ${name}, ${member.shareBac ? 'Alcoolémie en direct' : 'BAC non partagé'}`,
    style: {
      flex: 1,
      minWidth: 0,
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      paddingTop: 14,
      paddingBottom: 14,
      paddingRight: 16,
      paddingLeft: member.shareBac ? 6 : 16,
      background: 'transparent',
      border: 'none',
      cursor: 'pointer',
      fontFamily: 'inherit',
      textAlign: 'left',
      color: T.ink,
      ...press.style
    }
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 15,
      fontWeight: 600,
      color: T.ink,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, name), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 9.5,
      color: T.muted,
      letterSpacing: 0.3,
      textTransform: 'uppercase',
      marginTop: 2,
      fontWeight: 500
    }
  }, member.shareHistory === false ? 'Historique non partagé' : member.shareBac ? 'Alcoolémie en direct' : 'BAC non partagé')), /*#__PURE__*/React.createElement(BacPill, {
    bac: bac,
    ariaLabel: `Alcoolémie de ${name}`
  }), /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'flex',
      color: T.muted,
      marginLeft: 2
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.chevR,
    size: 18
  }))));
}

// Panneau d'administration du groupe — VISIBLE UNIQUEMENT pour le créateur
// (groups.created_by, persisté dans shareState.creatorId). La sécurité ne
// repose PAS sur cet affichage : le serveur re-vérifie les droits dans les
// RPC remove_member / ban_member / unban_member / list_bans quoi que fasse
// l'UI — un non-créateur qui forgerait l'appel reçoit une erreur.
//   · Expulser : la personne sort du groupe et peut revenir avec le code.
//   · Bannir   : elle ne peut plus revenir, et le code du groupe change.
//   · Bannis   : liste des bannis, chacun débannissable.
// Expulser `member` après confirmation. Partagée par le panneau admin et la
// fiche ami : un seul texte, une seule gestion d'erreur. Renvoie true si
// l'expulsion a eu lieu.
async function confirmAndExpel(member) {
  const name = member.displayName || 'Anonyme';
  const ok = await Confirm.ask({
    title: `Expulser ${name} du groupe ?`,
    message: "Son profil et ses boissons partagées seront supprimés du groupe pour tout le monde. Ses données personnelles sur son appareil ne sont pas touchées. Cette personne pourra revenir avec le code d'invitation.",
    confirmText: 'Expulser',
    danger: true
  });
  if (!ok) return false;
  try {
    await shareEngine.removeMember(member.userId);
    Toast.show(`${name} expulsé du groupe`);
    return true;
  } catch (e) {
    Toast.show(shareErrorMessage(e));
    return false;
  }
}
function GroupAdminPanel({
  members
}) {
  const s = useShare();
  const isCreator = !!s.groupId && !!s.userId && s.creatorId === s.userId;
  const sorted = React.useMemo(() => sortGroupMembers(members), [members]);
  const [bans, setBans] = React.useState([]);
  const reloadBans = React.useCallback(async () => {
    try {
      setBans(await shareEngine.listBans());
    } catch (e) {
      setBans([]);
    }
  }, []);
  React.useEffect(() => {
    if (isCreator) reloadBans();else setBans([]);
  }, [isCreator, s.groupId, reloadBans]);
  if (!isCreator || sorted.length === 0 && bans.length === 0) return null;
  const ban = async m => {
    const name = m.displayName || 'Anonyme';
    const ok = await Confirm.ask({
      title: `Bannir ${name} ?`,
      message: "Cette personne sera expulsée et ne pourra plus revenir, même avec le code d'invitation. Le code du groupe change : les membres actuels reçoivent le nouveau automatiquement, mais un code déjà envoyé à quelqu'un d'autre ne marchera plus.",
      confirmText: 'Bannir',
      danger: true
    });
    if (!ok) return;
    try {
      await shareEngine.banMember(m.userId);
      Toast.show(`${name} banni du groupe`);
    } catch (e) {
      Toast.show(shareErrorMessage(e));
    }
    reloadBans();
  };
  const unban = async b => {
    const name = b.displayName || 'Anonyme';
    const ok = await Confirm.ask({
      title: `Débannir ${name} ?`,
      message: "Cette personne pourra de nouveau rejoindre le groupe avec le code d'invitation actuel.",
      confirmText: 'Débannir'
    });
    if (!ok) return;
    try {
      await shareEngine.unbanMember(b.userId);
      Toast.show(`${name} débanni`);
    } catch (e) {
      Toast.show(shareErrorMessage(e));
    }
    reloadBans();
  };
  const rowStyle = last => ({
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '12px 14px',
    borderBottom: last ? 'none' : `1px solid ${T.rule}`
  });
  const nameStyle = {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    color: T.ink,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  };
  const btnStyle = danger => ({
    ...ghostButton,
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    padding: '0 12px',
    borderRadius: 10,
    flexShrink: 0,
    background: danger ? T.dangerSoftBg : T.surface,
    border: `1px solid ${danger ? T.dangerSoftBorder : T.rule}`,
    color: danger ? T.accent2 : T.ink,
    fontSize: 11.5,
    fontWeight: 500
  });
  const listStyle = {
    marginTop: 10,
    background: T.surface2,
    border: `1px solid ${T.rule}`,
    borderRadius: 14,
    overflow: 'hidden'
  };
  return /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 18
    }
  }, /*#__PURE__*/React.createElement(SectionHead, null, "Administration du groupe"), sorted.length > 0 && /*#__PURE__*/React.createElement("div", {
    style: listStyle
  }, sorted.map((m, i) => {
    const name = m.displayName || 'Anonyme';
    return /*#__PURE__*/React.createElement("div", {
      key: m.userId,
      style: rowStyle(i === sorted.length - 1)
    }, /*#__PURE__*/React.createElement("div", {
      style: nameStyle
    }, name), /*#__PURE__*/React.createElement("button", {
      type: "button",
      onClick: () => confirmAndExpel(m),
      "aria-label": `Expulser ${name} du groupe`,
      style: btnStyle(false)
    }, /*#__PURE__*/React.createElement(SvgIcon, {
      icon: Ic.userMinus,
      size: 13
    }), " Expulser"), /*#__PURE__*/React.createElement("button", {
      type: "button",
      onClick: () => ban(m),
      "aria-label": `Bannir ${name} du groupe`,
      style: btnStyle(true)
    }, /*#__PURE__*/React.createElement(SvgIcon, {
      icon: Ic.ban,
      size: 13
    }), " Bannir"));
  })), bans.length > 0 && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 14,
      color: T.muted,
      fontSize: 10.5,
      letterSpacing: 0.5,
      textTransform: 'uppercase',
      fontWeight: 500
    }
  }, "Bannis"), /*#__PURE__*/React.createElement("div", {
    style: listStyle
  }, bans.map((b, i) => {
    const name = b.displayName || 'Anonyme';
    return /*#__PURE__*/React.createElement("div", {
      key: b.userId,
      style: rowStyle(i === bans.length - 1)
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        ...nameStyle,
        color: T.muted
      }
    }, name), /*#__PURE__*/React.createElement("button", {
      type: "button",
      onClick: () => unban(b),
      "aria-label": `Débannir ${name}`,
      style: btnStyle(false)
    }, "D\xE9bannir"));
  }))), /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 8,
      color: T.muted,
      fontSize: 10.5,
      lineHeight: 1.5,
      letterSpacing: 0.1
    }
  }, "Visible uniquement par la personne qui a cr\xE9\xE9 le groupe \u2014 le serveur re-v\xE9rifie ce droit \xE0 chaque action."));
}

// Saisie d'un code d'invitation — chemin UNIQUE pour rejoindre un groupe,
// partagé par l'état d'amorçage et le pied de page « rejoindre un autre
// groupe ». Le champ affiche/normalise le code en direct (XXXX-XXXX) : casse,
// tirets et espaces d'un copier-coller n'ont aucune importance, et le bouton
// ne s'active qu'avec un code plausible.
// Champ de code + bouton (code d'invitation) : la
// saisie est re-formatée à la volée (casse, tirets) et validée par `isReady`.
function CodeForm({
  label,
  busyLabel = '…',
  placeholder,
  ariaLabel,
  format,
  isReady,
  onSubmit
}) {
  const [code, setCode] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const ready = isReady(code) && !busy;
  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      if ((await onSubmit(code)) !== false) setCode('');
    } finally {
      setBusy(false);
    }
  };
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 8
    }
  }, /*#__PURE__*/React.createElement("input", {
    value: code,
    onChange: e => setCode(format(e.target.value)),
    onKeyDown: e => {
      if (e.key === 'Enter') submit();
    },
    placeholder: placeholder,
    "aria-label": ariaLabel,
    autoCapitalize: "characters",
    autoCorrect: "off",
    spellCheck: false,
    style: {
      flex: 1,
      minWidth: 0,
      padding: '12px 14px',
      borderRadius: 12,
      background: T.surface3,
      border: `1px solid ${T.rule}`,
      color: T.ink,
      fontFamily: fontNum,
      fontSize: 14,
      letterSpacing: 1,
      textTransform: 'uppercase'
    }
  }), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: submit,
    disabled: !ready,
    style: {
      padding: '12px 18px',
      borderRadius: 12,
      fontSize: 14,
      fontWeight: 600,
      background: T.surface2,
      color: T.ink,
      border: `1px solid ${T.rule}`,
      cursor: ready ? 'pointer' : 'default',
      fontFamily: 'inherit',
      opacity: ready ? 1 : 0.5,
      flexShrink: 0
    }
  }, busy ? busyLabel : label));
}
function JoinGroupForm({
  label = 'Rejoindre'
}) {
  return /*#__PURE__*/React.createElement(CodeForm, {
    label: label,
    placeholder: "ABCD-EFGH",
    ariaLabel: "Code d'invitation",
    format: formatInviteCode,
    isReady: c => normalizeInviteCode(c).length >= 4,
    onSubmit: async code => {
      try {
        await shareEngine.joinGroup(code);
        Toast.show('Groupe rejoint');
        return true;
      } catch (e) {
        Toast.show(shareErrorMessage(e));
        return false;
      }
    }
  });
}

// Pied de l'onglet quand on est dans un groupe : « Quitter le groupe » et,
// replié derrière un lien, la saisie d'un autre code. Sans cette seconde
// entrée, un membre coincé dans un groupe périmé n'avait AUCUN moyen d'en
// rejoindre un autre sans quitter le sien d'abord (l'écran d'amorçage, seul
// porteur du champ, ne s'affiche que hors groupe).
function GroupFooter() {
  const s = useShare();
  const [joinOpen, setJoinOpen] = React.useState(false);
  // Le code du groupe est affiché ICI, là où on regarde ses amis — c'est de
  // cet écran qu'on invite quelqu'un. S'il manque (réinstallation, adhésion
  // depuis un autre appareil), on le redemande au serveur une fois.
  React.useEffect(() => {
    if (s.groupId && !s.inviteCode) shareEngine.ensureInviteCode().catch(() => {});
  }, [s.groupId, s.inviteCode]);
  const onCopy = async () => {
    const code = s.inviteCode || (await shareEngine.ensureInviteCode({
      force: true
    }).catch(() => null));
    if (!code) {
      Toast.show("Code d'invitation indisponible — réessaie en ligne");
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      Toast.show('Code copié');
    } catch (e) {
      Toast.show(code);
    }
  };
  const onLeave = async () => {
    const ok = await Confirm.ask({
      title: 'Quitter le groupe ?',
      message: 'Tes données partagées seront retirées du groupe et tu ne verras plus celles des autres membres.',
      confirmText: 'Quitter',
      danger: true
    });
    if (!ok) return;
    try {
      await shareEngine.leaveGroup();
      Toast.show('Groupe quitté');
    } catch (e) {
      Toast.show(shareErrorMessage(e));
    }
  };
  return /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 18,
      display: 'flex',
      flexDirection: 'column',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onCopy,
    "aria-label": `Copier le code d'invitation ${s.inviteCode || ''}`.trim(),
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      padding: '12px 14px',
      borderRadius: 14,
      cursor: 'pointer',
      background: T.surface2,
      border: `1px solid ${T.rule}`,
      fontFamily: 'inherit',
      textAlign: 'left'
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 10,
      letterSpacing: 1.4,
      textTransform: 'uppercase',
      color: T.muted,
      fontWeight: 500
    }
  }, "Code d'invitation"), /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      fontFamily: fontNum,
      fontSize: 14,
      letterSpacing: 1,
      color: s.inviteCode ? T.ink : T.muted
    }
  }, s.inviteCode || '—', /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.copy,
    size: 13,
    color: T.muted
  }))), joinOpen ? /*#__PURE__*/React.createElement(JoinGroupForm, null) : /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setJoinOpen(true),
    style: {
      ...ghostButton,
      padding: '10px 12px',
      cursor: 'pointer',
      color: T.ink2,
      fontSize: 13,
      alignSelf: 'center'
    }
  }, "Rejoindre un autre groupe"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onLeave,
    style: {
      ...ghostButton,
      padding: '10px 12px',
      cursor: 'pointer',
      color: T.accent2,
      fontSize: 13,
      fontWeight: 600,
      alignSelf: 'center'
    }
  }, "Quitter le groupe"));
}

// État vide / d'amorçage : créer ou rejoindre un groupe.
function FriendsEmpty() {
  const s = useShare();
  const [busy, setBusy] = React.useState(false);
  if (!s.available) {
    return /*#__PURE__*/React.createElement("div", {
      style: {
        padding: '40px 20px',
        textAlign: 'center',
        color: T.muted,
        fontSize: 13,
        lineHeight: 1.6
      }
    }, "Le partage n'est pas configur\xE9 sur cette installation.");
  }
  const enable = async () => {
    const ok = await Confirm.ask({
      title: 'Activer le partage entre amis ?',
      message: "Tes boissons (sans localisation) et tes notes seront partagées avec les membres de ton groupe, qui pourront voir tes statistiques. Désactivable à tout moment dans les Paramètres.",
      confirmText: 'Activer'
    });
    if (!ok) return;
    setBusy(true);
    try {
      await shareEngine.setEnabled(true);
    } catch (e) {
      Toast.show(shareErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  // Le partage est lié au compte : sans compte, on se connecte ICI.
  if (!hasAccount()) {
    return /*#__PURE__*/React.createElement("div", {
      style: {
        padding: '28px 18px',
        display: 'flex',
        flexDirection: 'column',
        gap: 16
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        textAlign: 'center'
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        display: 'flex',
        justifyContent: 'center',
        marginBottom: 12,
        color: T.accent
      }
    }, /*#__PURE__*/React.createElement(SvgIcon, {
      icon: Ic.users,
      size: 32
    })), /*#__PURE__*/React.createElement("div", {
      style: {
        fontFamily: fontSerif,
        fontStyle: 'italic',
        fontSize: 22,
        color: T.ink,
        marginBottom: 6
      }
    }, "Partage entre amis"), /*#__PURE__*/React.createElement("div", {
      style: {
        fontSize: 13,
        color: T.muted,
        lineHeight: 1.5
      }
    }, "Connecte-toi pour rejoindre tes amis. Ton groupe et ton journal sont li\xE9s \xE0 ton compte : tu les retrouves sur n\u2019importe quel t\xE9l\xE9phone.")), /*#__PURE__*/React.createElement(AccountPanel, null));
  }
  if (!s.enabled) {
    return /*#__PURE__*/React.createElement("div", {
      style: {
        padding: '36px 22px',
        textAlign: 'center'
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        display: 'flex',
        justifyContent: 'center',
        marginBottom: 14,
        color: T.accent
      }
    }, /*#__PURE__*/React.createElement(SvgIcon, {
      icon: Ic.users,
      size: 34
    })), /*#__PURE__*/React.createElement("div", {
      style: {
        fontFamily: fontSerif,
        fontStyle: 'italic',
        fontSize: 22,
        color: T.ink,
        marginBottom: 8
      }
    }, "Partage entre amis"), /*#__PURE__*/React.createElement("div", {
      style: {
        fontSize: 13,
        color: T.muted,
        lineHeight: 1.6,
        maxWidth: 300,
        margin: '0 auto'
      }
    }, "Vois l'alcool\xE9mie et les statistiques de tes amis ici. Tes boissons (sans lieu) et tes notes seront partag\xE9es avec ton groupe."), /*#__PURE__*/React.createElement("button", {
      type: "button",
      onClick: enable,
      disabled: busy,
      style: {
        marginTop: 18,
        padding: '12px 22px',
        borderRadius: 12,
        background: T.accent,
        color: T.accentInk,
        border: 'none',
        fontFamily: 'inherit',
        fontSize: 13,
        fontWeight: 600,
        cursor: busy ? 'wait' : 'pointer',
        opacity: busy ? 0.5 : 1
      }
    }, "Activer le partage"));
  }
  const create = async () => {
    setBusy(true);
    try {
      await shareEngine.createGroup();
      Toast.show('Groupe créé');
    } catch (e) {
      Toast.show(shareErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '28px 18px',
      display: 'flex',
      flexDirection: 'column',
      gap: 18
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      textAlign: 'center'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      justifyContent: 'center',
      marginBottom: 12,
      color: T.accent
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.users,
    size: 32
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: 22,
      color: T.ink,
      marginBottom: 6
    }
  }, "Rejoins tes amis"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 13,
      color: T.muted,
      lineHeight: 1.5
    }
  }, "Cr\xE9e un groupe et partage le code, ou saisis le code d'un ami.")), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: create,
    disabled: busy,
    style: {
      padding: '13px 18px',
      borderRadius: 14,
      fontSize: 14,
      fontWeight: 600,
      background: T.accent,
      color: T.accentInk,
      border: 'none',
      cursor: busy ? 'default' : 'pointer',
      fontFamily: 'inherit',
      opacity: busy ? 0.6 : 1
    }
  }, "Cr\xE9er un groupe"), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      color: T.muted,
      fontSize: 11
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      height: 1,
      background: T.rule
    }
  }), "OU", /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      height: 1,
      background: T.rule
    }
  })), /*#__PURE__*/React.createElement(JoinGroupForm, null));
}

// Libellé d'état de synchro. Isolé pour porter son PROPRE tick (30 s) : sans
// lui « Mis à jour il y a 2 min » restait figé jusqu'au prochain bump du bus.
function SyncStatusLabel({
  syncing,
  lastPullAt
}) {
  const [, tick] = React.useReducer(x => x + 1, 0);
  React.useEffect(() => {
    if (!lastPullAt) return undefined;
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, [lastPullAt]);
  return /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 9.5,
      color: T.muted,
      letterSpacing: 0.3,
      textTransform: 'uppercase',
      fontWeight: 500
    }
  }, syncing ? 'Synchronisation…' : lastPullAt ? `Mis à jour ${fmtRelTime(lastPullAt)}` : 'Prêt');
}

// Carte d'entrée d'une page du groupe (Comparer, Classement), en tête de la
// liste d'amis — même gabarit pour les deux : icône, titre serif, sous-titre.
function FriendsEntryCard({
  icon,
  title,
  sub,
  ariaLabel,
  onOpen,
  last = false
}) {
  const press = usePressScale();
  return /*#__PURE__*/React.createElement("button", _extends({
    type: "button"
  }, press.handlers, {
    onClick: onOpen,
    "aria-label": ariaLabel,
    style: {
      width: '100%',
      display: 'flex',
      alignItems: 'center',
      gap: 12,
      padding: '12px 14px',
      marginBottom: last ? 12 : 8,
      borderRadius: 14,
      cursor: 'pointer',
      background: T.accentSoft,
      border: `1px solid ${T.accentSoftBorder}`,
      fontFamily: 'inherit',
      textAlign: 'left',
      color: T.ink,
      ...press.style
    }
  }), /*#__PURE__*/React.createElement("span", {
    style: {
      width: 36,
      height: 36,
      borderRadius: 12,
      flexShrink: 0,
      display: 'grid',
      placeItems: 'center',
      background: withAlpha(T.accent, 0.18),
      color: T.accent
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: icon,
    size: 20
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
      fontSize: 18,
      color: T.ink,
      letterSpacing: -0.3,
      lineHeight: 1.1
    }
  }, title), /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'block',
      fontSize: 9.5,
      color: T.muted,
      letterSpacing: 0.3,
      textTransform: 'uppercase',
      marginTop: 4,
      fontWeight: 500
    }
  }, sub)), /*#__PURE__*/React.createElement("span", {
    style: {
      display: 'flex',
      color: T.accent
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.chevR,
    size: 18
  })));
}

// Entrée « Comparer » : moi face à un ami.
function CompareEntry({
  onOpen,
  last
}) {
  return /*#__PURE__*/React.createElement(FriendsEntryCard, {
    icon: Ic.compare,
    title: "Comparer",
    sub: "Toi face \xE0 un ami, stat par stat",
    ariaLabel: "Comparer mes statistiques avec un ami",
    onOpen: onOpen,
    last: last
  });
}

// Entrée « Classement » : tout le groupe classé sur une stat.
function LeaderboardEntry({
  onOpen,
  last
}) {
  return /*#__PURE__*/React.createElement(FriendsEntryCard, {
    icon: Ic.trophy,
    title: "Classement",
    sub: "Le groupe, stat par stat",
    ariaLabel: "Voir le classement du groupe",
    onOpen: onOpen,
    last: last
  });
}

// Ancienne identité anonyme encore dans un groupe : sans compte, une
// réinstallation lui ferait perdre groupe et rôle. Créer le compte les garde.
function LinkAccountBanner() {
  const [open, setOpen] = React.useState(false);
  return /*#__PURE__*/React.createElement("div", {
    style: {
      margin: '0 16px 10px',
      padding: '12px 14px',
      borderRadius: 14,
      background: T.accentSoft,
      border: `1px solid ${T.accentSoftBorder}`,
      display: 'grid',
      gap: 10,
      gridTemplateColumns: 'minmax(0, 1fr)'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 13,
      color: T.ink,
      lineHeight: 1.5
    }
  }, /*#__PURE__*/React.createElement("strong", null, "Cr\xE9e ton compte pour garder ton groupe."), " Ton r\xF4le et tes boissons partag\xE9es passent sur ton compte, et ton journal est sauvegard\xE9 en ligne."), open ? /*#__PURE__*/React.createElement(AccountPanel, null) : /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setOpen(true),
    style: {
      ...ghostButton,
      minHeight: 40,
      padding: '10px 14px',
      borderRadius: 12,
      textAlign: 'center',
      background: T.accent,
      color: T.accentInk,
      fontSize: 13,
      fontWeight: 600
    }
  }, "Cr\xE9er mon compte ou me connecter"));
}
function FriendsTab({
  onOpenFriend,
  onOpenCompare,
  onOpenLeaderboard
}) {
  const s = useShare();
  const account = useAccount();
  const rawMembers = useGroupMembers();
  // Ordre STABLE (favori puis alphabétique) : l'ordre serveur variait d'un
  // pull à l'autre.
  const members = React.useMemo(() => sortGroupMembers(rawMembers, s.favoriteId), [rawMembers, s.favoriteId]);
  const bacMap = useFriendsBac(members);
  // Préchauffe en idle les profils de Comparer et du Classement : à
  // l'ouverture, tout est déjà calculé → affichage immédiat.
  useFriendsPrewarm(members, s.favoriteId);
  const hasGroup = s.enabled && !!s.groupId;
  const onRefresh = async () => {
    const err = await shareEngine.refreshNow();
    if (err) Toast.show(err);
  };
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      height: '100%'
    }
  }, hasGroup && /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '10px 16px',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement(SyncStatusLabel, {
    syncing: s.syncing,
    lastPullAt: s.lastPullAt
  }), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onRefresh,
    "aria-label": "Rafra\xEEchir",
    disabled: s.syncing,
    style: {
      ...ghostButton,
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      color: T.accent,
      fontSize: 12,
      fontWeight: 600,
      cursor: 'pointer',
      opacity: s.syncing ? 0.5 : 1,
      padding: '4px 6px'
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.refresh,
    size: 15
  }), " Rafra\xEEchir")), hasGroup && account.user && account.user.anonymous && /*#__PURE__*/React.createElement(LinkAccountBanner, null), hasGroup && !s.online && /*#__PURE__*/React.createElement("div", {
    style: {
      margin: '0 16px 8px',
      padding: '8px 12px',
      borderRadius: 10,
      background: T.surface2,
      border: `1px solid ${T.rule}`,
      color: T.ink2,
      fontSize: 11.5,
      lineHeight: 1.4,
      textAlign: 'center'
    }
  }, "Vous n'\xEAtes pas connect\xE9\xB7e \xE0 Internet"), hasGroup && s.online && s.errorDetail && /*#__PURE__*/React.createElement("div", {
    style: {
      margin: '0 16px 8px',
      padding: '8px 12px',
      borderRadius: 10,
      background: T.dangerSoftBg,
      border: `1px solid ${T.dangerSoftBorder}`,
      color: T.accent2,
      fontSize: 11.5,
      lineHeight: 1.4
    }
  }, s.errorDetail), /*#__PURE__*/React.createElement("div", {
    "data-tab-scroll": true,
    style: {
      flex: 1,
      overflow: 'auto',
      padding: hasGroup ? '0 16px 120px' : '0 0 120px'
    }
  }, !hasGroup && /*#__PURE__*/React.createElement(FriendsEmpty, null), hasGroup && members.length === 0 && /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '32px 22px 8px',
      textAlign: 'center'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 14,
      color: T.ink,
      marginBottom: 8
    }
  }, "Aucun ami pour l'instant"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12.5,
      color: T.muted,
      lineHeight: 1.6
    }
  }, "Partage ton code d'invitation ci-dessous pour que tes amis te rejoignent.")), hasGroup && members.length > 0 && onOpenCompare && /*#__PURE__*/React.createElement(CompareEntry, {
    last: !onOpenLeaderboard,
    onOpen: () => onOpenCompare({
      a: COMPARE_ME,
      b: defaultCompareTarget(members, s.favoriteId)
    })
  }), hasGroup && members.length > 0 && onOpenLeaderboard && /*#__PURE__*/React.createElement(LeaderboardEntry, {
    last: true,
    onOpen: () => onOpenLeaderboard(true)
  }), hasGroup && members.length > 0 && /*#__PURE__*/React.createElement("div", {
    style: {
      background: T.surface2,
      border: `1px solid ${T.rule}`,
      borderRadius: 14,
      overflow: 'hidden'
    }
  }, members.map((m, i) => /*#__PURE__*/React.createElement(FriendRow, {
    key: m.userId,
    member: m,
    bac: bacMap[m.userId],
    onOpen: onOpenFriend,
    index: i,
    favorite: s.favoriteId === m.userId,
    onToggleFav: () => shareEngine.toggleFavorite(m.userId)
  }))), hasGroup && /*#__PURE__*/React.createElement(GroupAdminPanel, {
    members: members
  }), hasGroup && /*#__PURE__*/React.createElement(GroupFooter, null)));
}

// Libellé relatif court ("à l'instant", "il y a 8 min", "il y a 2 h").
function fmtRelTime(ts) {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 30) return "à l'instant";
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
  return `il y a ${Math.round(s / 86400)} j`;
}

// Vue plein écran : stats d'un ami via StatsTab + contextes surchargés.
// Transition « page » : pousse depuis la droite à l'ouverture (pageIn),
// ressort vers la droite à la fermeture (pageOut) — cohérent avec le geste
// système « revenir en arrière », qu'elle gère elle-même via useBackButton
// (montée = piège posé, fermée = piège retiré, comme une sheet).
// Onglets de la fiche d'un ami : ses statistiques et son historique.
const FRIEND_VIEWS = [{
  id: 'stats',
  label: 'Statistiques',
  icon: 'bars'
}, {
  id: 'history',
  label: 'Historique',
  icon: 'clockArrow'
}];

// Catégories d'un ami (pur) : dérivées de SES boissons (il n'a pas de table
// de catégories partagée) — une par nom canonique, la plus bue d'abord.
function friendCategoriesFromDrinks(drinks) {
  const byKey = new Map();
  for (const d of drinks || []) {
    const name = d.category || 'Autre';
    const k = canonicalCat(name);
    const cur = byKey.get(k);
    if (cur) cur.drinkCount++;else byKey.set(k, {
      id: 'fcat:' + k,
      name,
      drinkCount: 1
    });
  }
  return Array.from(byKey.values()).sort((a, b) => b.drinkCount - a.drinkCount || a.name.localeCompare(b.name, 'fr'));
}
function FriendStatsView({
  friend: initialFriend,
  onClose,
  onCompare
}) {
  const s = useShare();
  const reduced = useReducedMotion();
  const [closing, close] = useSheetClose(onClose);
  useBackButton(true, close);
  // Profil VIVANT : `initialFriend` n'est qu'un instantané pris à l'ouverture.
  // Pseudo, partage du BAC et poids/sexe republiés au pull suivant doivent se
  // refléter sans fermer la fiche.
  const members = useGroupMembers();
  const live = members.find(m => m.userId === initialFriend.userId) || null;
  const friend = live || initialFriend;
  // L'ami n'est plus dans le groupe (parti, retiré, ou c'est MOI qui ai été
  // exclu / ai quitté) : la fiche n'a plus de sens → on la referme. Une liste
  // vide transitoire n'arrive jamais ici (le moteur ne remplace `members`
  // que par une liste SAINE).
  const gone = !s.groupId || s.members.length > 0 && !live;
  React.useEffect(() => {
    if (gone) close();
  }, [gone, close]);
  const isFav = s.favoriteId === friend.userId;
  const pool = useSharedPool(friend.userId);
  const friendDrinks = pool.drinks;
  const friendRatings = React.useMemo(() => sharedRatingsMap(friendDrinks), [friendDrinks]);
  // « Expulser du groupe » : visible pour le CRÉATEUR du groupe, ou pour tout
  // membre quand le créateur est inconnu (created_by NULL) — le serveur
  // re-vérifie ces droits dans remove_member quoi qu'affiche l'UI. Bannir
  // reste dans le panneau d'administration (créateur uniquement).
  const canRemove = !!s.groupId && (s.creatorId == null || s.creatorId === s.userId);
  const name = friend.displayName || 'Anonyme';
  const onRemove = async () => {
    if (await confirmAndExpel(friend)) close();
  };
  const drinksValue = React.useMemo(() => ({
    drinks: friendDrinks,
    loading: pool.loading
  }), [friendDrinks, pool.loading]);
  // Historique de l'ami : le MÊME HistoryTab que le mien (jours, sessions,
  // recherche, filtres), en lecture seule, sous ses contextes de données —
  // familles et catégories dérivées de ses boissons (aucun recalcul dupliqué).
  const friendFamilies = React.useMemo(() => buildFamilies(friendDrinks, friendRatings), [friendDrinks, friendRatings]);
  const categoriesValue = React.useMemo(() => ({
    categories: friendCategoriesFromDrinks(friendDrinks),
    loading: pool.loading
  }), [friendDrinks, pool.loading]);
  // Onglet de la fiche : 'stats' | 'history'. Un onglet visité reste monté
  // (display:none), comme les onglets de l'app : retour instantané, état gardé.
  const [view, setView] = React.useState('stats');
  const [historyMounted, setHistoryMounted] = React.useState(false);
  const pickView = v => {
    setView(v);
    if (v === 'history') setHistoryMounted(true);
  };
  const settingsValue = React.useMemo(() => ({
    userWeight: friend.bacWeight != null ? friend.bacWeight : undefined,
    userGender: friend.bacGender || undefined
  }), [friend.bacWeight, friend.bacGender]);
  return /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'fixed',
      inset: 0,
      zIndex: 60,
      background: T.bg,
      color: T.ink,
      display: 'flex',
      flexDirection: 'column',
      animation: pageAnimation(closing, reduced),
      pointerEvents: closing ? 'none' : undefined
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: 'calc(env(safe-area-inset-top) + 14px) 16px 12px',
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      flexShrink: 0,
      borderBottom: `1px solid ${T.rule}`
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: close,
    "aria-label": "Retour",
    style: {
      width: 38,
      height: 38,
      borderRadius: 12,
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
    icon: Ic.back,
    size: 18
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontFamily: fontSerif,
      fontStyle: 'italic',
      fontSize: 19,
      color: T.ink,
      letterSpacing: -0.3,
      lineHeight: 1.1,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, name), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 9.5,
      color: T.muted,
      letterSpacing: 0.5,
      textTransform: 'uppercase',
      marginTop: 2,
      fontWeight: 500,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, view === 'history' ? 'Historique partagé' : 'Statistiques partagées')), onCompare && /*#__PURE__*/React.createElement("button", {
    type: "button",
    "aria-label": `Comparer mes statistiques avec ${name}`,
    onClick: () => onCompare({
      a: COMPARE_ME,
      b: friend.userId
    }),
    style: {
      width: 38,
      height: 38,
      borderRadius: 12,
      background: T.accentSoft,
      display: 'grid',
      placeItems: 'center',
      cursor: 'pointer',
      border: `1px solid ${T.accentSoftBorder}`,
      padding: 0,
      fontFamily: 'inherit',
      color: T.accent,
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.compare,
    size: 18
  })), /*#__PURE__*/React.createElement("button", {
    type: "button",
    "aria-label": "T\xE9l\xE9charger tout l'historique",
    disabled: s.syncing,
    onClick: async () => {
      const errDetail = await shareEngine.pullFullHistory();
      Toast.show(errDetail ? 'Échec du téléchargement' : 'Historique à jour');
    },
    style: {
      width: 38,
      height: 38,
      borderRadius: 12,
      background: T.surface2,
      display: 'grid',
      placeItems: 'center',
      cursor: s.syncing ? 'default' : 'pointer',
      border: `1px solid ${T.rule}`,
      padding: 0,
      fontFamily: 'inherit',
      color: T.ink,
      flexShrink: 0,
      opacity: s.syncing ? 0.6 : 1
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: s.syncing ? Ic.refresh : Ic.download,
    size: 18
  })), canRemove && /*#__PURE__*/React.createElement("button", {
    type: "button",
    "aria-label": `Expulser ${name} du groupe`,
    onClick: onRemove,
    style: {
      width: 38,
      height: 38,
      borderRadius: 12,
      background: T.surface2,
      display: 'grid',
      placeItems: 'center',
      cursor: 'pointer',
      border: `1px solid ${T.rule}`,
      padding: 0,
      fontFamily: 'inherit',
      color: T.accent2,
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: Ic.userMinus,
    size: 18
  })), friend.shareBac && /*#__PURE__*/React.createElement("button", {
    type: "button",
    "aria-label": isFav ? 'Retirer des favoris' : 'Mettre en favori',
    "aria-pressed": isFav,
    onClick: () => shareEngine.toggleFavorite(friend.userId),
    style: {
      width: 38,
      height: 38,
      borderRadius: 12,
      background: T.surface2,
      display: 'grid',
      placeItems: 'center',
      cursor: 'pointer',
      border: `1px solid ${T.rule}`,
      padding: 0,
      fontFamily: 'inherit',
      color: isFav ? T.accent : T.muted,
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(SvgIcon, {
    icon: isFav ? Ic.star : Ic.starOutline,
    size: 18
  }))), /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '10px 16px 4px',
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    role: "tablist",
    "aria-label": `Vue de ${name}`,
    style: {
      display: 'flex',
      gap: 2,
      padding: 3,
      background: T.surface2,
      borderRadius: 12,
      border: `1px solid ${T.rule}`
    }
  }, FRIEND_VIEWS.map(v => {
    const on = view === v.id;
    return /*#__PURE__*/React.createElement("button", {
      key: v.id,
      type: "button",
      role: "tab",
      "aria-selected": on,
      onClick: () => pickView(v.id),
      style: {
        flex: 1,
        padding: '6px 10px',
        borderRadius: 9,
        cursor: 'pointer',
        background: on ? T.accent : 'transparent',
        color: on ? T.accentInk : T.ink2,
        fontSize: 12,
        fontWeight: on ? 600 : 400,
        letterSpacing: -0.1,
        whiteSpace: 'nowrap',
        border: 'none',
        fontFamily: 'inherit',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        transition: `background ${MOTION.fast}ms ${MOTION.ease}, color ${MOTION.fast}ms ${MOTION.ease}`
      }
    }, /*#__PURE__*/React.createElement(SvgIcon, {
      icon: Ic[v.icon],
      size: 13
    }), v.label);
  }))), friend.shareHistory === false && /*#__PURE__*/React.createElement("div", {
    role: "note",
    style: {
      margin: '10px 16px 0',
      color: T.muted,
      fontSize: 12,
      lineHeight: 1.5,
      fontStyle: 'italic',
      fontFamily: fontSerif,
      textAlign: 'center'
    }
  }, name, " ne partage pas son historique d\xE9taill\xE9 : ni statistiques, ni historique, ni Comparer, ni classement pour ce membre."), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minHeight: 0,
      display: 'flex',
      flexDirection: 'column'
    }
  }, /*#__PURE__*/React.createElement(DrinksContext.Provider, {
    value: drinksValue
  }, /*#__PURE__*/React.createElement(SettingsContext.Provider, {
    value: settingsValue
  }, /*#__PURE__*/React.createElement(RatingsContext.Provider, {
    value: friendRatings
  }, /*#__PURE__*/React.createElement(CategoriesContext.Provider, {
    value: categoriesValue
  }, /*#__PURE__*/React.createElement(FamiliesContext.Provider, {
    value: friendFamilies
  }, /*#__PURE__*/React.createElement(EventsContext.Provider, {
    value: FRIEND_NO_EVENTS
  }, /*#__PURE__*/React.createElement(CalibrationContext.Provider, {
    value: CALIB_EMPTY
  }, /*#__PURE__*/React.createElement(BacProvider, null, /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minHeight: 0,
      flexDirection: 'column',
      display: view === 'stats' ? 'flex' : 'none'
    }
  }, /*#__PURE__*/React.createElement(StatsTab, {
    storageScope: 'friend:' + friend.userId,
    hideMap: true,
    hidePrice: true,
    hideBac: !friend.shareBac,
    bacAvailable: !!friend.shareBac,
    sessionOwnerName: name
  })), historyMounted && /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minHeight: 0,
      flexDirection: 'column',
      paddingTop: 8,
      display: view === 'history' ? 'flex' : 'none'
    }
  }, /*#__PURE__*/React.createElement(HistoryTab, {
    readOnly: true,
    storageScope: 'friend:' + friend.userId,
    allowSessions: !!friend.shareBac
  }))))))))))));
}

// Pile des pastilles BAC du header, à droite du titre : ma pastille (ambre,
// même BacContext que la jauge Stats → même mg/L) et, si un ami favori est
// défini, la sienne (verte) juste en dessous. Le slot a une hauteur FIXE de
// 38px (= bouton menu) : le header ne change JAMAIS de hauteur, favori ou
// pas. Seule, ma pastille garde sa taille normale (centrée) ; à deux, les
// deux passent en variante `compact` empilée et `alignItems: stretch` leur
// donne la même largeur (bords alignés). Les abonnements (tick BAC 60 s,
// shareBus via useFavoriteFriend / useFriendsBac) sont confinés ICI : un pull
// ou un tick ne re-rend que la pile, pas tout le header.
// Les pastilles sont TAPABLES : la mienne ouvre Stats › Alcoolémie
// (`onOpenMine`), celle du favori ouvre sa fiche (`onOpenFriend`). Chaque
// pastille est enveloppée dans un bouton « ghost » (reset complet) : le
// rendu et la hauteur du slot ne changent pas.
function HeaderBacStack({
  onOpenMine,
  onOpenFriend
} = {}) {
  const bacInfo = useBacInfo();
  const fav = useFavoriteFriend();
  const bacMap = useFriendsBac(fav ? [fav] : []);
  const two = !!fav;
  const favName = fav ? fav.displayName || 'mon favori' : '';
  const pillBtn = {
    ...ghostButton,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch'
  };
  return /*#__PURE__*/React.createElement("div", {
    style: {
      height: 38,
      flexShrink: 0,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
      alignItems: two ? 'stretch' : 'flex-end',
      gap: two ? 4 : 0
    }
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onOpenMine && onOpenMine(),
    "aria-label": "Voir le d\xE9tail de mon taux",
    style: pillBtn
  }, /*#__PURE__*/React.createElement(BacPill, {
    bac: bacInfo.current || 0,
    compact: two
  })), two && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onOpenFriend && onOpenFriend(fav),
    "aria-label": `Voir les statistiques de ${favName}`,
    style: pillBtn
  }, /*#__PURE__*/React.createElement(BacPill, {
    bac: bacMap[fav.userId] == null ? null : bacMap[fav.userId],
    tone: "good",
    compact: true,
    ariaLabel: `Alcoolémie de ${favName}`
  })));
}
Object.assign(window, {
  FriendsTab,
  FriendStatsView,
  friendCategoriesFromDrinks,
  FRIEND_VIEWS,
  FriendRow,
  GroupFooter,
  GroupAdminPanel,
  HeaderBacStack,
  JoinGroupForm,
  LinkAccountBanner,
  SyncStatusLabel,
  CompareEntry,
  LeaderboardEntry,
  FriendsEntryCard,
  fmtRelTime
});