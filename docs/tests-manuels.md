# Tests manuels avant push

Parcours à vérifier à la main (idéalement sur téléphone réel, iOS ET
Android) quand on touche la zone concernée. Les tests automatisés
(`npm test`) restent obligatoires dans tous les cas.

## Navigateur réel (Playwright)

`npm run test:e2e` rejoue six parcours dans Chromium (`tools/e2e/`) :
premier lancement et zoom verrouillé, ajout puis édition d'une boisson,
Historique (recherche, calendrier, session modifiée),
Catégories et « + » de la barre, Statistiques et Wrapped, export puis import dans un contexte vierge. Chacun
tourne en contexte isolé, à 320 et 430 px, en thème sombre et clair, avec des
données fictives ; le réseau est coupé hors serveur local et polices, et le
partage passe sur le transport simulé. S'y ajoutent, à 320 px, la version
anglaise, les stories du Wrapped, la carte des Stats (rond touché, « Tout »), la
fiche d'une boisson en mL avec prix (cinq étoiles à l'écran), et un poids tapé
puis Retour système. Première fois sur une machine :
`npx playwright install chromium`. C'est une **émulation mobile** (viewport,
tactile) : clavier virtuel, barre d'état iOS, retour haptique, partage
système et gestes réels restent à vérifier sur téléphone avec la liste
ci-dessous.

`node .claude/skills/revue-app/sonde.js` (outil de `/revue-app`, ~1 min)
actionne chaque contrôle atteignable, sans parcours écrit, sur une app vide puis
avec des valeurs limites. Il liste des pistes (exception, `undefined` affiché,
contrôle coupé ou sans nom) à reproduire ; il ne remplace pas ces parcours.

## Parcours manuels

- Add drink avec / sans prefill, chaque unité, chaque catégorie.
- **v4 — boisson en cours** : « + » → menu → « Ajouter une boisson » →
  « Je commence » ; le bandeau « En cours » montre la boisson, « Fini » la
  clôt ; après 1 h 30 la question « Tu as fini ta X ? » apparaît ; Retour
  système depuis le panneau du « + » le referme sans quitter l'app.
- **v4 — « Déjà finie ? »** : dater d'hier 21:00 → la fin proposée suit (vers
  21:30), pas l'heure actuelle ; Début / Fin saisis, fin avant le début = le
  lendemain ; l'entrée affiche sa fin dans « Modifier l'entrée ».
- **Terminer soi-même** : Paramètres › Boissons › couper « Terminer mes boissons
  moi-même » → « + » et formulaire (« Enregistrer ») ajoutent sans bandeau « En
  cours » ; réactiver → « Je commence » revient. Corriger le début d'une boisson
  ajoutée ainsi : la fin affichée suit.
- **v4 — repas / vomi** : depuis le « + » ; la
  ligne apparaît dans l'Historique › Journal, se modifie d'un tap, se
  supprime par balayage avec « Annuler » ; la courbe de la session porte un
  trait vertical ; un vomi montre les consignes 15 / 112 (liens d'appel).
- **v4 — éthylotest** : 3 mesures ou plus, 45 min après la dernière boisson
  et au-dessus de 0,10 mg/L d'air, sur plus d'1 h ⇒ « Élimination retenue :
  N mg/L/h · 1 soirée, k mesures » dans Paramètres ; une mesure trop tôt
  affiche son motif dans l'Historique › Journal ; les points apparaissent sur la
  courbe de la session.
- **v4 — sauvegarde différentielle** (après avoir ré-exécuté
  `supabase/schema.sql`) : supprimer une boisson, attendre l'envoi, se
  déconnecter, effacer, se reconnecter ⇒ journal restauré SANS la boisson
  supprimée ; mode avion pendant un envoi puis retour en ligne ⇒ l'envoi
  reprend.
- **v4 — profil** : taille + date de naissance → « Modèle : Watson » dans
  Paramètres ; date future refusée ; taille « 1,80 » refusée avec un message ;
  un poids tapé puis Retour (ou la croix, sur iPhone) est gardé ; le jour J, « Joyeux anniversaire »
  une seule fois.
- **v4 — compagnons** : « Avec… » → « Autre » → Léa → « Je commence »
  (sans toucher « Ajouter » : Léa est gardée) ; page d'une session passée →
  « Avec qui ? » → « Autre » → Marc → « Enregistrer » ;
  la boisson suivante de la même soirée propose Léa d'office, une nouvelle
  soirée non ; page de session : pastille « Léa » ; avec un ami du
  groupe qui partage son historique et a bu en même temps : « Tu étais avec
  … ? » (Oui ajoute, Non ne revient plus) ; Stats › Compagnons ; Wrapped de
  l'année : carte « Ton binôme » décochée à l'export ; le même jour un an
  après : bandeau Souvenir, refermable ; Paramètres › Compagnons › supprimer.
- **v4 — langue anglaise** : téléphone en anglais, premier lancement →
  app en anglais ; Paramètres › Apparence › Français / English / Automatique
  bascule tout (en-tête, onglets, tiroir ouvert, dates « Monday 3 March »,
  décimales « 0.25 » / « 0,25 », ordinaux du Classement « 1st ») sans
  recharger ; le choix survit à un redémarrage et à un export/import ;
  Wrapped exporté en image : texte en anglais ; à 320 px aucun libellé
  anglais ne déborde (boutons, puces, onglets) ; une catégorie « Beer »
  a l'icône de la bière ; scanner : nom du produit en anglais si
  OpenFoodFacts l'a.
  Réinitialiser le journal, ajouter une boisson, relancer : la langue ne
  change pas.
- **Recherche Catégories** : taper le « + » sur un résultat de recherche
  ajoute bien la boisson (régression historique).
- **Recherche tolérante** : « BIERE », « biere » et « Bière » donnent la même
  chose ; « chardonay » trouve Chardonnay (section « Résultats approchants »
  à la racine, mention « Aucune correspondance exacte » dans l'Historique et
  dans une catégorie) ; « jup 50 » trouve la Jupiler 50 cL ; le nom d'un bar
  retrouve les entrées bues là-bas (Historique) ; « vin » ne propose pas le Gin.
- **Historique rapide** : avec un gros historique, l'onglet s'ouvre sans
  délai ; en défilant, les sessions (ou jours) suivants arrivent avant d'atteindre le bas ;
  une recherche ramène en haut de liste.
- **Champs numériques** : qty, degré et poids ouvrent le pavé numérique ;
  la virgule **et** le point sont acceptés ; vider le champ ne laisse pas
  un « 0 » fantôme.
- **Créer une catégorie** (nom, couleur, icône) : elle s'ouvre aussitôt ; renommer ; doublon (casse /
  accent) refusé avec message avant mutation.
- **Premier lancement** (données effacées / nouvel appareil) : aucune
  catégorie n'apparaît ; « + » propose de nommer la première catégorie,
  créée à l'enregistrement de la boisson.
- **Renommer une session** (iPhone ET Android) : dialogue en haut de l'écran,
  qui ne bouge PAS quand le clavier s'ouvre/se ferme ; glisser le doigt sur le
  dialogue ou le voile ne déplace rien ; sans texte d'exemple dans le champ.
- **Sheets + clavier** (ajout, édition de catégorie) : la sheet remonte
  au-dessus du clavier en glissant ; la page derrière ne défile jamais.
- **Stats › quatre vues** : Général, Alcoolémie, Boissons, Tendances ; la vue
  choisie est retrouvée au retour. Dans Général, toucher une tuile change le
  graphique dessous (sa somme = la tuile). Un ami qui ne partage pas son
  alcoolémie n'a pas l'onglet Alcoolémie.
- **Stats › Personnaliser** (bas de page) : l'œil masque une section (barrée
  dans la liste), « N sections masquées » en bas de sa vue ; ré-afficher la
  remet. Déplacer une section ne la sort pas de sa vue.
- **Amis — taux identique** : mon taux sur mon appareil = celui que voit un
  ami (même après un verre noté juste avant de fermer l'app, ≤ 2 min en
  soirée) ; ré-exécuter `supabase/schema.sql` après mise à jour.
- **Déplacer une boisson** via « Déplacer vers… » (fiche détail) et via
  « Modifier la boisson » : TOUTES ses contenances quittent l'ancienne
  catégorie et apparaissent dans la nouvelle ; la fiche reste ouverte avec la
  nouvelle couleur.
- **Renommer une boisson** à plusieurs contenances de même degré : une seule
  ligne ensuite ; prix et étoile de chaque contenance gardés. Même nom à deux
  degrés (8° et 10°) : seul le degré ouvert change de nom, sauf
  correction de majuscules (tous les degrés).
- **Renommer vers une boisson existante** (« Orvall » → « Orval »), par la
  boisson ou par une entrée : une seule ligne ; prix et note d'« Orval » gardés.
- Edit d'une entrée : la famille doit rester (autres entrées
  intactes). Changer seulement l'heure d'un verre qui a un prix ne le marque pas
  « perso » ; changer le prix, oui.
- Edit d'une famille : toutes les entrées migrées d'un coup ; quantité, degré
  et prix ne changent que pour la contenance ouverte.
- Suppression d'une entrée depuis le détail : timeline mise à jour ; dernière
  d'une contenance ⇒ la fiche passe à une autre ; dernière de la boisson ⇒ elle
  se ferme.
- Swipe gauche dans Historique › Journal → suppression.
- BAC : ajouter une bière maintenant et vérifier que la pilule
  d'en-tête monte, que la projection se courbe, que le scrubber suit
  le doigt.
- **BAC — deux épisodes** : une boisson la veille + une maintenant →
  le taux courant et la sobriété ne dépendent QUE de l'épisode en
  cours ; la projection démarre à l'épisode du soir. « Sobriété »
  juste après une boisson > `taux/100` (montée d'absorption comptée).
- **Profil** — Vider le poids et le sexe, vérifier les valeurs par défaut
  dans les paramètres puis compléter chaque champ.
- **Alcoolémie** — Vérifier le message du niveau sous la jauge et les deux
  cases « Sobriété » et « Conduite (<500) ». Vérifier l’heure sous chaque
  durée et le tiret si le délai est nul.
- **Degré** — Tester une saisie vide puis 0 %. Le verre apparaît dans
  l’historique sans ajouter de jour avec alcool dans Comparer.
- **Zoom** — Agrandir la page à deux doigts dans l’historique et sur les
  graphiques, vérifier le défilement et le zoom interne de la carte.
- **Données fictives, dans un profil de test** — Exporter : le JSON se
  télécharge sans mot de passe et sans réglages de partage. Importer un
  ancien fichier chiffré avec un mauvais mot de passe puis le bon. Annuler
  la suppression puis tester l’effacement définitif et vérifier le
  redémarrage à vide.
- **Wrapped** — Stats › Mois puis Année › « Wrapped » : les cartes avancent
  seules, un appui long met en pause, tap à gauche/droite navigue, Retour
  ferme. Exporter : décocher/cocher des cartes, masquer le montant, aperçu
  puis « Télécharger » et « Partager » (feuille système). Vérifier les deux
  thèmes, un nom très long et le mode avion.
- **Résumé du lendemain** — Après une soirée terminée, rouvrir l’app : le
  bandeau « Dernière session » apparaît sous l’en-tête, ouvre la page de la
  session au toucher et ne revient plus (ni après un redémarrage, ni après
  une correction). Absent pendant une session en cours.
- **Sauvegardes locales** — Paramètres › Sauvegardes locales : la liste
  montre date, type et nombre de boissons. Ouvrir une sauvegarde, annuler la
  restauration (rien ne change), puis restaurer : le journal revient à cet
  état et une copie « Avant restauration » apparaît en tête de liste. Les repas,
  mesures d’éthylotest et compagnons sont encore là après avoir restauré une
  copie automatique.
- **BAC — prévision de session** : juste après un verre, le pointillé gris
  MONTE d'abord puis redescend, au-dessus de la courbe « Sans nouvelle
  boisson » ; rien n'est coupé au bord droit. « Masquée » le retire. Glisser
  le doigt après la fin de la courbe : seul « prévu : … » s'affiche. À la
  toute première session, la note dit qu'il n'y a pas encore de session passée.
- **BAC — retour de veille** : Stats › Alcoolémie ouvert, verrouiller le
  téléphone quelques minutes, revenir : taux, délais et pastille changent
  aussitôt, sans attendre la minute suivante.
- **BAC — couleurs** : la courbe passe à l'orange sur la ligne des 200 mg/L et
  au rouge sur celle des 500, dans les deux thèmes.
- **Calendrier / Sessions** : le calendrier occupe toute la largeur sur
  chaque période (Semaine = 7 jours, Mois/Jour = mois en 7 colonnes,
  Année = 12 grandes cases mois, Tout = années × 2 lignes de 6 mois) ; 1er tap → infobulle + « Voir … »,
  2e tap → ouvre ce jour/mois ; la liste Sessions montre date, durée, pic ;
  une soirée qui passe minuit a le même pic sur les deux jours.
- **Stats — app laissée ouverte une nuit** : ouvrir Stats le soir, rouvrir
  l'app le lendemain sans la fermer : la case du jour s'ouvre dans le
  Calendrier, « Tout » compte une boisson ajoutée, Tendances va jusqu'à
  aujourd'hui.
- **Stats — éthylotest** : la carte « Éthylotest » d'Alcoolémie ne montre que
  les mesures de la période ; celle d'après minuit reste avec sa soirée.
- **Badges Δ%** : jamais par-dessus la valeur ; sur une période en cours,
  la comparaison est « à date » (pas de fausse baisse en début de mois).
- **Période vide** : seule l'Alcoolémie s'affiche, puis « Pas de données
  disponibles » en bas ; les records d'alcoolémie suivent la période.
- **Heure (natif)** : le champ Heure ouvre le sélecteur DU SYSTÈME ; choisir
  une heure la pose ; vider le champ n'enregistre jamais d'heure vide.
- **Thème** : basculer Clair ↔ Sombre repeint TOUT du premier coup — cartes
  de catégories, lignes d'historique, figures, ET les widgets natifs
  (champs date/heure, barres de défilement) ; aucun élément ne reste sur
  l'ancien thème, dans les deux sens.
- **Paysage** : coucher le téléphone n'affiche jamais l'UI en horizontal
  (verrou d'orientation en PWA installée, voile « Tourne ton appareil »
  ailleurs) ; en portrait tout revient normalement.
- **Rejoindre un groupe** : saisir le code en minuscules, sans tiret ou avec
  des espaces fonctionne ; un mauvais code donne un message distinct d'une
  invitation expirée ; « Rejoindre un autre groupe » (pied de l'onglet Amis)
  bascule proprement de groupe (les amis de l'ancien disparaissent).
- **Couleur de catégorie** : crayon de la catégorie → une pastille ; l'aperçu
  et l'icône choisie se recolorent en direct ; « Remettre par défaut »
  n'apparaît que si quelque chose a changé et ramène couleur ET icône ; la
  couleur persiste au reload et survit à un renommage. **Changer
  UNIQUEMENT la couleur** (sans toucher au nom) : la vignette du rail,
  les lignes de boissons ET les points de l'Historique se recolorent
  immédiatement, sans reload ni autre action.
- **Prix intelligent** : saisir un prix sur Jupiler 25 cL, rouvrir
  l'ajout avec Jupiler 50 cL → champ prérempli au double (hint €/L
  affiché) ; modifier la quantité re-calcule ; taper un prix manuel
  puis changer la quantité ne l'écrase plus ; après la saisie manuelle
  le bouton « Suggestion : X € — appliquer » ré-active l'auto d'un tap.
- **Hors-ligne / réseau lent** : couper le réseau → l'app boote depuis
  le cache (installée) ; ajouter une boisson avec géoloc consentie →
  les coordonnées sont enregistrées sans adresse, et l'adresse se
  complète toute seule au retour du réseau. En wifi très faible (PWA
  déjà visitée), le lancement est immédiat : le shell vient du cache, sans
  attendre le réseau.
- **Boisson notée après coup** : datée d'hier, elle n'a pas de lieu ; datée de
  maintenant, elle en a un.
- **Permissions** : le dialogue de consentement géoloc n'apparaît
  qu'UNE fois à l'ajout, quel que soit le choix ; après « Non merci », seul
  « Localiser » (champ « Lieu ») la repose ; refuser la
  permission navigateur ne redéclenche plus aucune invite ; le scanner
  ne demande la caméra qu'à sa première ouverture.
- **Amis — admin** : le panneau « Administration du groupe » n'apparaît
  que pour le créateur du groupe ; « Expulser » et « Bannir » passent par
  une Confirm danger, purgent la liste et le pool ; un non-créateur ne voit
  PAS le panneau (et le serveur refuse de toute façon).
- **Amis — expulser / bannir** (2 téléphones) : expulser B → B voit « Tu ne
  fais plus partie du groupe » → B rejoint avec le code : il revient et son
  historique réapparaît chez A. Bannir B → le code change chez A (et chez
  les autres membres après un pull) ; B ne peut plus rejoindre, ni avec
  l'ancien code (« invalide ») ni avec le nouveau (« banni ») ; B apparaît
  dans « Bannis » → « Débannir » → B peut rejoindre avec le nouveau code.
- **Compte — Google** (téléphone réel, iOS ET Android, app installée sur
  l'écran d'accueil) : onglet Amis › « Continuer avec Google » → choisir le
  compte → retour DANS l'app installée (pas dans Safari/Chrome), connecté·e.
  Paramètres › Compte affiche l'e-mail et une date de dernière sauvegarde
  une minute après un ajout de boisson.
- **Compte — ancienne identité** : membre d'un groupe d'avant les comptes →
  bandeau « Crée ton compte pour garder ton groupe » → se connecter : même
  groupe, panneau d'administration toujours là pour le créateur, aucun
  « fantôme » chez les amis.
- **Compte — réinstallation** : désinstaller la PWA → réinstaller → se
  connecter : journal restauré sans question, groupe et rôle retrouvés. Sur
  un téléphone qui a déjà un journal, la question « Restaurer ta
  sauvegarde ? » apparaît ; « Garder ce téléphone » ouvre une 2e question
  (« Remplacer la sauvegarde en ligne ? ») : Annuler ou fermer n'envoie
  rien et la question revient au lancement suivant.
- **Compte — hors ligne** : mode avion → l'app s'ouvre et s'utilise
  normalement ; les boutons de connexion sont grisés avec l'explication.
- **Hors ligne — polices, carte, catalogue** : après un lancement en ligne,
  mode avion puis relancer l'app : polices Geist / Instrument Serif
  intactes (pas de police système) ; Stats › Carte affiche les points et
  « Hors ligne : le fond de carte demande Internet… » ; scanner un code
  inconnu → « Hors ligne : le catalogue de produits demande Internet… »,
  « Compléter à la main » fonctionne ; Amis → « Vous n'êtes pas
  connecté·e à Internet ».
- **Sheets** : chaque fermeture (X, Annuler, succès, backdrop, Escape,
  Retour système) glisse vers sa sortie au lieu de disparaître sec ;
  aucune interaction possible pendant la sortie.
- **Sheets — glisser** (téléphone réel, iOS ET Android) : une sheet monte
  depuis le bas de l'écran sur toute sa hauteur ; la tirer par l'en-tête la
  fait suivre le doigt (le voile s'éclaircit) ; petit glisser relâché =
  retour en place, coup sec vers le bas = fermeture ; faire défiler un
  formulaire long ne ferme jamais la sheet ; le tiroir Paramètres se
  repousse vers la gauche.
- **Historique — balayage** : la ligne suit le doigt ; relâchée au-delà du
  seuil (ou d'un coup sec) elle sort par la gauche puis la liste se
  referme ; « Annuler » la restaure ; un petit balayage la remet en place.
- **Thème** : la bascule Clair ↔ Sombre est un fondu enchaîné (pas de
  flash), et tout est repeint à la fin du fondu.
- **Confirmation** : « Annuler » / « Confirmer » font sortir le dialogue
  en fondu-réduction, sans disparition sèche.
- **Re-tap onglet** : dans Bière avec une recherche, re-taper « Catégories »
  ramène à « Toutes », recherche vidée ; re-taper Historique/Stats remonte en
  haut.
- **« + » dans une catégorie** : pas de sélecteur, étiquette de la catégorie ;
  la boisson y est enregistrée. Depuis la racine : dernière catégorie utilisée
  pré-cochée. Taper « jup » propose les variantes connues ; un tap remplit.
- **Ajout en un tap** (« + », favori, « Ajouter » de la fiche) : toast
  « … en cours » avec « Annuler » qui retire bien la boisson ; le bandeau
  « En cours » apparaît avec « Fini ».
- **Champs vides sur iPhone** : date de naissance vide (Profil), heure de
  fin vide (Modifier l'entrée d'une boisson en cours) gardent la hauteur
  d'un champ rempli.
- **Favoris** : étoile dans la fiche → la boisson passe dans « Favoris » en
  tête de « Toutes » ; tap sur une contenance = ajout ;
  taper le nom ouvre la contenance épinglée (étoile pleine) ; renommer la
  boisson garde l'épingle.
- **Pastille BAC** : tap → Stats › Alcoolémie (période Jour).
- **Sessions — Historique** : une carte par session (nom ou date, plage avec
  les deux jours, courbe, verres, pic) ; chaque courbe remplit sa hauteur, même
  pour un seul verre à côté d'une grosse soirée ; le nom tient après l'ajout d'une
  boisson (même avant la 1re) ; une bière sans alcool bue à jeun forme une
  session « sans alcoolémie » et ne fusionne rien.
- **Modifier la session** (crayon ou « Avec qui ? ») : taper le nom, toucher
  des ronds, « Autre » → le clavier s'ouvre, chercher ou ajouter un nom ;
  « Max » tapé quand Maxime existe → « Enregistrer » demande de préciser ;
  fermer sans « Enregistrer » n'écrit rien ; sur iPhone, le bas de la feuille
  reste visible au-dessus du clavier.
- **Rechercher** (iPhone) : un tap sur la loupe ouvre le clavier ; « anniv »,
  un ami, « vin » ou une boisson trouvent leurs sessions, puis le Journal.
- **Calendrier** : toucher un jour le referme, la session arrive en haut,
  cernée (blanc en sombre, noir en clair) ; une session sur deux jours forme
  un seul bloc ; mois précédents accessibles.
- **Journal** : « + » d'une ligne ajoute la boisson maintenant (« Annuler » la
  retire) ; un tap modifie ; l'en-tête du jour ouvre sa session.
- **Sessions — page** : taper une session (Historique ou Stats › Sessions)
  ouvre sa page en trois vues : tuiles avec écarts vs la session moyenne (la
  tuile touchée change la figure) et carte ; courbe à parcourir au doigt,
  comparaison et pics ; boissons avec « + », catégories, top, dépenses. Retour
  système la referme ; une session en cours affiche « Écoulé » et la descente
  prévue en pointillés.
- **Sessions — amis** : dans la fiche d'un ami qui partage son BAC, ses
  sessions s'ouvrent aussi (sans crayon, ni « + », ni carte, ni dépenses).
- Carte : un drink avec coordonnées doit apparaître ; sans coords,
  message vide. Aucune tuile filigranée « API KEY REQUIRED », en clair
  comme en sombre. Sur téléphone, UN doigt déplace la carte, pinch zoome ;
  la page défile en touchant hors de la carte. Taper un rond de plusieurs
  boissons : la liste défile au doigt jusqu'en bas.
- **Bière sans alcool / très peu alcoolisée** bue seule : une session
  « sans alcoolémie » apparaît (Historique, Stats ›
  Sessions) ; le temps bourré n'augmente pas.
- **Boisson à 0 % décochée** : dans sa fiche, éteindre « Compter dans les stats
  et les sessions » (l'interrupteur n'existe pas sur une boisson alcoolisée) :
  sa session disparaît, les Stats et le total du mois baissent, elle reste au
  Journal et dans Catégories ; rallumer remet tout. Un ami ne la voit plus.
  Calendrier de la vue Sessions : son jour est vide si elle y était seule.
  Renommer une de ses entrées depuis le Journal ne recrée pas de session.
- **Correction partagée** : corriger une boisson (ex. 20 EcoCup → 20 cL) ;
  après le prochain pull de l'ami, son appareil affiche le taux corrigé.
- **Graphe BAC** : avec un taux très élevé (> 1500 mg/L) la courbe garde sa
  forme (pas de plateau) ; en-tête « Pic de la session » avec la valeur et
  « prévu à / atteint à HH:MM ».
- **Records** (Stats › Alcoolémie › Sessions) : taper un record ouvre la page de sa session.
- **Calendrier** : Année = 12 grandes cases mois, Tout = 6 mois par ligne ;
  toutes se tapent facilement au doigt.
- **Historique d'un ami** : fiche ami › « Historique » : ses jours, ses
  sessions (si BAC partagé), recherche et calendrier ; aucune action
  d'écriture ; ma propre vue Sessions / Journal n'est pas touchée.
- Tiroir paramètres : ouvre depuis la gauche, slide animé.
- **« + » de la barre** : au milieu, entre Historique et Stats ; rien ne
  flotte sur les listes, la dernière ligne de chaque onglet reste visible et
  tapable en bas ; le panneau sort de derrière la barre, le « + » devient « × » ;
  « × », le voile, un onglet et Retour le referment ; depuis Vin, le bouton dit
  « Boisson dans Vin ». Ouvert juste après un ajout : « Annuler » reste visible
  au-dessus du panneau, sans couvrir ses boutons.
- **Catégories — liste** : Bière → Vin en un tap dans le rail ; une boisson à
  plusieurs contenances tient sur une ligne, chaque pastille ajoute la sienne ;
  taper le nom ouvre la fiche, les contenances y basculent l'historique ; même
  nom à deux degrés : le degré est sur les pastilles ; à 320 px les pastilles
  passent sous le nom.
- **Amis — favori** : l'étoile n'apparaît que sur un ami qui partage son
  BAC ; la mettre affiche une pastille **verte compacte** sous la mienne
  dans la pile à droite du titre, **sans changer la hauteur du header**
  (slot fixe 38 px) ; un seul favori à la fois ; persiste au reload ;
  disparaît au « Quitter le groupe ».
- **Amis — données partagées** (transport mock d’abord) : couper « Notes »
  puis rafraîchir chez un autre membre → plus d’étoiles ; couper « Historique
  détaillé » en mode avion, revenir en ligne → les boissons disparaissent
  chez l’autre, qui voit « Historique non partagé » (liste, fiche, Comparer,
  classement) ; réactiver → tout revient, le choix BAC aussi.
- **Compte — restauration** : icône et couleur changées sur deux catégories,
  « Dernière sauvegarde », puis « Restaurer depuis le compte » (ou un autre
  téléphone) → chaque catégorie garde les siennes.
- **Amis — second téléphone, autre journal** : se connecter au même compte,
  « Garder ce téléphone » puis « Remplacer » → les amis ne voient plus que les
  boissons de ce téléphone ; « Annuler » → rien ne disparaît chez eux.
- **Amis — quitter hors ligne** : mode avion, « Quitter le groupe » → message
  « Réseau indisponible », toujours dans le groupe ; idem pour « Rejoindre un
  autre groupe » ; en ligne, les deux passent.
- **Amis — partage coupé** : couper le partage, noter une boisson, fermer et
  rouvrir l'app → partage toujours coupé, boisson absente chez l'autre ; idem
  après « Se déconnecter » puis reconnexion. Même chose sur un second téléphone
  connecté au même compte : partage coupé, historique retiré, ou notes seules
  retirées (`schema.sql` relancé), il le reste.
- **Amis — supprimer déconnecté** : « Se déconnecter », supprimer une boisson
  partagée, se reconnecter → elle disparaît aussi chez l'autre, le reste non.
- **Compte — hors ligne** : mode avion, toucher « Dernière sauvegarde » → « Pas
  de connexion Internet », jamais « Rien à sauvegarder ».
- **Comparer, Classement — minuit** : « Tout », laisser l'app ouverte jusqu'au
  lendemain, noter une boisson → elle est comptée.
- **Amis — même courbe** (deux téléphones, `schema.sql` ré-exécuté) : A partage
  son alcoolémie, note un repas et des boissons avec une fin → chez B, la fiche
  de A donne le même pic, à la même heure, et les mêmes sessions. Mettre à jour
  un téléphone qui partageait déjà : bandeau « Tes amis voient une courbe
  différente » ; avant « Partager », la fiche dit « Courbe approchée ». B qui
  met l'app à jour après A voit quand même la bonne courbe.
- **Amis — proximité** (deux téléphones, option activée sur les deux) : chacun
  ajoute une boisson au même endroit → « Tu es avec … ? » chez les deux (après
  rafraîchissement chez le premier) ; Oui ajoute le compagnon à la session, Non
  ne revient plus ; aucune position ni distance affichée ; option coupée d'un
  côté → plus de question.
- **Amis — stats** : ouvrir un ami recalcule ses stats via le même
  `StatsTab` ; un ami qui ne partage pas son BAC masque Sessions / Temps
  bourré / % bourré (pas de poids → pas de chiffre inventé).
- **Amis — comparer** : carte « Comparer » → Toi (gauche) vs ami favori ou
  premier ami ; chaque ligne affiche les deux valeurs, le badge d'écart pointé
  vers le plus grand et la barre de parts ; inverser / changer une personne ;
  un ami sans BAC partagé masque l'Alcoolémie (message, aucun taux inventé) ;
  depuis la fiche ami, le bouton de comparaison met cet ami à droite et
  Retour revient à la fiche.
- **Amis — comparer (catégories)** : « Vin » chez l'un et « Vins » chez
  l'autre sont comparés sur une même ligne (« ≈ Vins » sous le nom) ; une
  catégorie que seule une personne a n'apparaît pas.
- **Amis — classement** : carte « Classement » → podium + liste, moi inclus ;
  famille Alcoolémie : un ami sans BAC partagé est en bas, « BAC non
  partagé », sans rang ; taper un ami ouvre sa fiche, Retour revient au
  classement ; « Fréquence » absente sur « Jour ».
- **Latence** : taper « Comparer » / « Classement » fait glisser la page
  immédiatement (le contenu arrive pendant l'animation), même avec l'onglet
  Stats déjà visité.
- **iPhone (PWA ré-installée)** : plus aucun flou sur le titre, la pastille
  BAC ni le bouton menu ; la barre d'état est OPAQUE, de la couleur du fond
  de l'app (aucune coupure visible entre elle et l'en-tête), dans les deux
  thèmes et après une bascule. Paramètres ouverts : la barre prend le fond
  du tiroir (le tiroir monte jusqu'en haut). Feuille du bas (ajout, détail)
  ou confirmation : la barre s'assombrit avec le voile, et redevient claire
  à la fermeture. Scanner : barre noire. Pages Comparer / Classement / ami /
  session : barre = fond de la page.
- **Amis — retour** : la fiche ami pousse depuis la droite ; le geste
  retour système la referme (sortie vers la droite) ; un autre geste
  retour ramène à l'onglet Catégories ; répétable à volonté (jamais de
  rechargement de page ni de geste « mort »).
