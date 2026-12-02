# Plateforme — zoom, barre d'état iOS, portrait

Contraintes d'affichage liées aux navigateurs mobiles et aux PWA installées.

**Zoom** : le zoom de page est définitivement désactivé (meta viewport +
`touch-action: pan-x pan-y` sur html/body + guards `gesture*` /
double-tap / Ctrl+molette dans `installZoomGuards()`, shared.jsx). Ne
jamais réintroduire un mécanisme qui en dépend ; le zoom interne de la
carte Leaflet reste fonctionnel.

**Barre d'état iOS** : `apple-mobile-web-app-status-bar-style` = `default`,
JAMAIS `black-translucent`. En translucide la page passe sous la barre
d'état et, depuis iOS 26, le système y superpose un flou « Liquid Glass »
qui déborde de ~35–40 pt et floutait l'en-tête (titre, pastille BAC, menu) —
aucun CSS ne le désactive. En `default`, la vue web démarre sous une barre
opaque teintée par `theme-color` (syncThemeToDocument) et
`env(safe-area-inset-top)` vaut 0. iOS lit ce meta à l'installation : une
PWA déjà installée doit être ré-ajoutée à l'écran d'accueil. Vérifié par
static-checks.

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
