# Plateforme — zoom, barre d'état iOS, portrait

Contraintes d'affichage liées aux navigateurs mobiles et aux PWA installées.

**Zoom** — Laisser le navigateur gérer le pincement, le double toucher sur le
texte et Ctrl + molette. Les graphiques et l’historique permettent le zoom
en plus du défilement vertical. À fort zoom, les feuilles ne doivent ni
interpréter un changement de taille comme une ouverture du clavier ni
intercepter le déplacement de la page. Leaflet garde ses propres gestes.

**Barre d'état iOS** : `apple-mobile-web-app-status-bar-style` = `default`,
JAMAIS `black-translucent`. En translucide la page passe sous la barre
d'état et, depuis iOS 26, le système y superpose un flou « Liquid Glass »
qui déborde de ~35–40 pt et floutait l'en-tête (titre, pastille BAC, menu) —
aucun CSS ne le désactive. En `default`, la vue web démarre sous la barre
d'état et `env(safe-area-inset-top)` vaut 0 (sa couleur : ci-dessous). iOS lit ce meta à l'installation : une
PWA déjà installée doit être ré-ajoutée à l'écran d'accueil. Vérifié par
static-checks.

**Couleur de la barre d'état (iOS 26+)** : `default` ne suffit PAS. iOS
voile encore la barre d'état d'un flou (qui déborde sous elle, et la coupe
visuellement de l'app) tant que la page n'expose pas, sous le point
(centre, 4 px du haut), un élément `position: fixed`/`sticky` d'au moins
~90 % de la largeur, avec un `background-color` (opacité ≥ 0,1, non
`visibility: hidden`). WebKit peint alors la barre de CE fond, opaque ;
`theme-color` n'y joue aucun rôle (il reste pour Android). L'en-tête de
l'app est dans le flux : il ne qualifie pas. D'où `<StatusBarEdge/>`
(shared.jsx, monté une fois dans `AppShell`) : bande fixe de
`STATUS_EDGE_HEIGHT` (11 px, > 10 px pour que WebKit lise le fond calculé
sans échantillonner de pixels), pleine largeur, `z-index` maximal,
`pointer-events: none`, INVISIBLE (`background-clip: text` sans texte : la
couleur est déclarée, rien n'est peint). Sa couleur suit une pile :
- `T.bg` par défaut (fond de l'app, et des pages plein écran) ;
- `useStatusBarTint(color, active)` : tout overlay qui change ce que l'on
  voit en haut de l'écran pousse sa teinte tant qu'il est affiché (le
  dernier monté gagne) — `SheetOverlay` (tiroir latéral → `T.bg` ; feuille
  / dialogue → `scrimEdgeColor()`, composite opaque de `T.scrim` sur
  `T.bg`), `ConfirmHost` (voile), `ScannerSheet` (noir du viseur). La
  teinte est relâchée dès le DÉBUT de la sortie (`closing`).
Un nouvel overlay plein écran dont le haut n'est pas `T.bg` DOIT appeler
`useStatusBarTint`. Ne jamais mettre de `backdrop-filter` sur un élément
fixe en haut de l'écran (WebKit retomberait sur le fond de page). Réf. :
analyse des règles WebKit, github.com/rexdotsh/ios-pwa-top-blur. Vérifié
par static-checks + `app-status-bar.test.js` ; validation finale sur
iPhone réel (parcours dans `docs/tests-manuels.md`).

**Portrait** : l'app n'est JAMAIS utilisable en paysage. Trois ceintures,
aucune ne couvrant seule tous les contextes :
1. `"orientation": "portrait-primary"` dans `manifest.json` (PWA installée) ;
2. `installOrientationLock()` (shared.jsx) : `screen.orientation.lock(
   'portrait')`, retenté au boot, à chaque rotation et au retour au premier
   plan — le verrou n'est accordé qu'en standalone/fullscreen, et jamais sur
   iOS ; un refus est un cas NORMAL, absorbé en silence ;
3. le voile `#alco-rotate` (index.html) : repli CSS pur, affiché par la media
   query `(orientation: landscape) and (max-height: 560px) and (pointer:
   coarse)` — donc téléphone couché uniquement, jamais tablette ni desktop
   (dont le cadre « téléphone » centré en écran large reste légitime).
Ne jamais concevoir un écran « qui a besoin de la largeur » : elle n'existe
pas.
