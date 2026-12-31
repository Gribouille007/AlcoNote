# Cahier des charges : AlcoNote v4

Alcoolémie personnalisée, repas et vomissements, durée de consommation,
calibration par éthylotest, sauvegarde différentielle, version anglaise et
compagnons de soirée.

Statut : **revu par le propriétaire** (décembre 2026). Les décisions
tranchées et celles qui restent ouvertes sont au § 10.

Convention : **[F]** = fait établi, **[C]** = consensus de la littérature,
**[H]** = hypothèse de travail à vérifier avant d'implémenter.

---

## 0. Principes transverses

1. **Pessimisme là où l'incertitude est réelle.** On prend la meilleure
   estimation disponible (Watson par exemple), sans marge ajoutée pour le
   principe. Le moteur ne choisit la valeur la plus défavorable (alcoolémie
   haute, sobriété tardive) que pour ce qu'on ne peut ni mesurer ni
   estimer correctement :
   - $\beta$ tant qu'il n'est pas calibré, puis sa borne basse ;
   - la boisson en cours ;
   - $k_a$.
2. **Une seule valeur affichée.** Aucune fourchette, aucun « entre … et … ».
   La valeur affichée est l'enveloppe pessimiste.
3. **Un seul moteur.** Aujourd'hui trois fonctions recalculent le taux
   chacune de leur côté (`computeBACSessions`, `computeBacOverTime`,
   `computeBacForecast` dans `proto/stats.jsx`). Elles sont remplacées par
   un moteur unique `simulateBac(...)` ; les trois API publiques deviennent
   des adaptateurs fins, pour que les appelants ne changent pas.
4. **Compatibilité ascendante.** Les anciennes entrées (sans heure de fin,
   sans repas) gardent un comportement défini, proche de l'actuel.
5. **Formules gelées.** Ce lot change volontairement les formules : les
   deux verrous (`unit-formulas.test.js` et le gel textuel de
   `static-checks.test.js`) sont mis à jour **dans le même commit**, avec le
   pourquoi dans le message.

---

## 1. Modèle d'alcoolémie

### 1.1 Notations

| Symbole | Sens | Unité |
|---|---|---|
| $m$ | poids | kg |
| $h$ | taille | cm |
| $a$ | âge **à la date de la boisson**, calculé depuis la date de naissance | années |
| $A_i$ | éthanol de la boisson $i$ : $V \cdot \mathrm{ABV} \cdot 0{,}789$ | g |
| $G(t)$ | éthanol dans l'estomac, pas encore absorbé | g |
| $C(t)$ | alcoolémie sanguine | mg/L |
| $r$ | coefficient de diffusion de Widmark | – |
| $k_a$ | constante d'absorption (premier ordre) | h⁻¹ |
| $\beta$ | vitesse d'élimination (ordre zéro) | mg/L/h |

Contrôle d'unités : $A/(r\,m)$ est en g/kg ; pour l'eau corporelle on
assimile 1 kg à 1 L, et ×1000 donne des mg/L, l'unité actuelle de l'app.

### 1.2 Coefficient $r$ : Watson plutôt que Widmark

**Recommandation : remplacer automatiquement, sans réglage.** Si la date de
naissance et la taille sont renseignées, on utilise Watson ; sinon, on retombe sur Widmark,
qui reste le comportement actuel. Un sélecteur « Widmark / Watson » dans les
Paramètres n'apporte rien : personne ne choisira sciemment le modèle le
moins précis, et il double les tests. Le profil gagne deux champs, **date de
naissance** (saisie une seule fois) et **taille**. L'âge est recalculé pour
chaque boisson : une soirée d'il y a trois ans utilise l'âge de l'époque.

Eau corporelle totale selon Watson et al. (1980) [C] (en litres, $h$ en cm,
$m$ en kg) :

$$\mathrm{TBW}_{\text{homme}} = 2{,}447 - 0{,}09516\,a + 0{,}1074\,h + 0{,}3362\,m$$

$$\mathrm{TBW}_{\text{femme}} = -2{,}097 + 0{,}1069\,h + 0{,}2466\,m$$

On rapporte l'éthanol à l'eau du sang (fraction d'eau du sang
$w_b \approx 0{,}80$ [C]). Le taux est alors $C = A\,w_b/\mathrm{TBW}$, soit :

$$r_{\text{W}} = \frac{\mathrm{TBW}}{w_b\, m}$$

Exemples :

| Profil | TBW | $r_{\text{W}}$ | $r$ Widmark actuel |
|---|---|---|---|
| Homme, 30 ans, 180 cm, 75 kg | 44,1 L | 0,736 | 0,68 |
| Femme, 30 ans, 165 cm, 60 kg | 30,3 L | 0,632 | 0,55 |

Watson est **plus précis** que Widmark, car il tient compte de l'âge, de la
taille et de la corpulence [C]. Pour un profil mince, il donne un taux plus
bas que Widmark, et c'est la valeur la plus juste. **Décision (D1) :**
$r = r_{\text{W}}$, sans marge.

Le genre « non précisé » utilise l'équation femme : l'information manque
vraiment, et c'est l'équation la plus prudente des deux.

### 1.3 Absorption du premier ordre, repas

On remplace la fenêtre linéaire de 30 min (`BAC_ABSORPTION_H`) par un
compartiment « estomac » :

$$\frac{dG}{dt} = I(t) - k_a(t)\, G, \qquad
\frac{dC}{dt} = \frac{1000\, k_a(t)\, G}{r\, m} - \beta\, \mathbb{1}_{C>0}$$

$I(t)$ est le débit d'ingestion en g/h (§ 1.5). La biodisponibilité est
fixée à $F = 1$, c'est-à-dire sans effet de premier passage. C'est le choix
prudent : en réalité, un repas réduit aussi la quantité absorbée [C].

Valeurs de $k_a$ proposées [H] (choisies **à l'extrémité rapide** de chaque
état, donc pic haut) :

| État de l'estomac | $k_a$ | $t_{1/2}$ d'absorption | Absorbé à 95 % en |
|---|---|---|---|
| À jeun (défaut) | 7 h⁻¹ | ≈ 6 min | ≈ 26 min |
| Grignotage | 4 h⁻¹ | ≈ 10 min | ≈ 45 min |
| Repas | 2 h⁻¹ | ≈ 21 min | ≈ 1 h 30 |

Avec $k_a = 7$, l'absorption reste proche du modèle actuel (fenêtre de
30 min) : les anciennes données ne bougent presque pas.

**Événement « J'ai mangé ».** Il est horodaté, de type `snack` ou `meal`,
et fixe $k_a(t)$ pendant une durée d'effet [H] : 1 h 30 pour un grignotage,
3 h pour un repas, à partir de l'heure saisie. Si les effets se recouvrent,
on garde le $k_a$ le plus faible. L'événement peut précéder la session (« j'ai
dîné à 20 h, je bois à 21 h ») : il est pris en compte s'il tombe dans les
3 h qui précèdent.

**Les modèles sont-ils assez précis ?** La forme du modèle (absorption du
premier ordre, ralentie par un repas) est consensuelle [C]. Ses paramètres
varient beaucoup d'une personne à l'autre : à jeun, le pic arrive entre 30
et 90 min [C]. C'est pourquoi on choisit des valeurs pessimistes et non
moyennes. L'app reste un **indicateur**, jamais une mesure.

### 1.4 Vomissement

**Décision (D2) : le vomi est un événement affiché et compté, sans effet sur
l'alcoolémie.**

Pourquoi on ne vide pas l'estomac dans le modèle ($G \leftarrow 0$) :

- **Fait [C] :** vomir ne retire que l'alcool encore dans l'estomac.
  L'alcool déjà absorbé reste dans le sang. À jeun, il ne reste presque
  rien dans l'estomac 30 min après une boisson, et vider l'estomac ne
  changerait rien.
- **Le seul cas où l'effet serait notable** est un vomi dans les minutes qui
  suivent une boisson. C'est justement là que « estomac entièrement vidé »
  est faux : un vomissement ne vide l'estomac qu'en partie, et de façon
  très variable. Le modèle **sous-estimerait** alors le taux, à l'heure où
  on regarde l'heure de conduite.
- Le bouton reste donc une donnée de vie (historique, stats, fun stat),
  sans faire baisser la jauge.

Le bouton peut servir plusieurs fois par session, à des heures différentes.

**Sécurité.** À l'appui, une carte sobre s'affiche (sans alerte bloquante) :
« Ne reste pas seul·e · position latérale de sécurité si quelqu'un est
inconscient · 15 / 112 ». S'y ajoute un lien direct vers l'appel (`tel:`).

### 1.5 Durée de consommation (début → fin)

Une boisson porte désormais `startedAt` (le `date` + `time` actuels) et
`endedAt`, qui peut être vide. On suppose une ingestion **uniforme** sur
l'intervalle :

$$I_i(t) = \frac{A_i}{t_{\text{fin}} - t_{\text{début}}}\ \ \text{sur } [t_{\text{début}}, t_{\text{fin}}]$$

| Cas | Traitement |
|---|---|
| Ancienne entrée (`endedAt` absent) | Bolus à $t_{\text{début}}$ (comportement actuel). |
| « Cul sec » / « déjà finie » | `endedAt = startedAt`, donc un bolus. |
| Boisson **en cours** (fin pas encore indiquée) | Enveloppe pessimiste (ci-dessous). |
| Saisie après coup | Champs « Début » et « Fin » dans le formulaire (`TimeField` ×2). |

**Boisson en cours : enveloppe pessimiste.** On ne sait pas quand elle
finira. On calcule deux scénarios, puis on retient point par point le
maximum :

- (a) tout bu au début (bolus en $t_{\text{début}}$), qui maximise le pic
  proche ;
- (b) ingestion uniforme de $t_{\text{début}}$ à maintenant, puis fin
  maintenant, qui retarde la sobriété.

$$C_{\text{affiché}}(t) = \max\big(C_a(t),\, C_b(t)\big)$$

Le même principe vaut pour toute incertitude à scénarios discrets.

### 1.6 Élimination $\beta$ : pessimiste, calibrable

- **Sans calibration** : $\beta_0 = 100$ mg/L/h [H], contre 150 aujourd'hui.
  Chez l'adulte, $\beta$ est couramment situé entre 100 et 250 mg/L/h
  (moyenne autour de 150 à 190 selon les populations [C], Jones 2010, à
  vérifier). 100 correspond au bas de la plage, donc à une sobriété
  tardive.
- **Avec calibration** : $\beta$ = borne basse unilatérale à 95 % de
  l'estimation (§ 5.4), bornée à $[80,\ 250]$ mg/L/h.
- Une seule valeur est affichée dans les Paramètres : « Élimination retenue :
  128 mg/L/h · 4 soirées, 15 mesures ».

**Effet visible** : passer de 150 à 100 rallonge d'environ 50 % le temps de
retour à zéro, $t_0 = C/\beta$. C'est voulu (principe 0.1) ; voir D3 pour
l'effet sur l'historique.

**Option O1 (recommandée), traîne de Michaelis-Menten.** Sous environ
0,2 g/L, l'élimination ralentit [C] (cinétique de Michaelis-Menten,
$K_m \approx 0{,}05$ à $0{,}1$ g/L [H]). Le modèle d'ordre zéro sous-estime
donc la durée de la fin de session, ce qui contredit 0.1. Si O1 est
retenue :

$$\frac{dC}{dt}\Big|_{\text{élim}} = -V_{\max}\,\frac{C}{K_m + C},
\qquad V_{\max} = \beta\,\frac{K_m + C_{\text{réf}}}{C_{\text{réf}}},\quad C_{\text{réf}} = 500\ \text{mg/L}$$

On cale donc le modèle sur $\beta$ à 500 mg/L ; en dessous, il élimine plus
lentement. « Sobre » devient alors $C < 50$ mg/L, car la
courbe ne touche plus jamais exactement zéro. Voir D4.

### 1.7 Moteur unique : implémentation

- Fichier dédié `proto/bac-engine.jsx`, chargé avant `stats.jsx` (c'est aussi
  une étape de la fiche « Découper `stats.jsx` »).
- `simulateBac({ drinks, events, profile, params, from, to, nowMs })` →
  `{ points, sessions, peak, soberAt, legalAt }`.
- Intégration à pas fixe $\Delta t = 1$ min. L'estomac décroît exactement
  ($G \leftarrow G\,e^{-k_a \Delta t}$, plus l'ingestion du pas) et le sang
  par un schéma d'Euler sur le flux absorbé (erreur < 1 mg/L, à vérifier par
  test contre la solution analytique à une boisson). Les intervalles où
  $C = 0$ et $G \approx 0$ sont sautés : le coût est proportionnel à la
  durée des sessions, pas à l'historique.
- Courbes renvoyées décimées (sommets + un point par 5 min) pour les charts.
- Une **session** commence à la première ingestion et se clôt quand $C$ et
  $G$ reviennent à zéro (ou passent sous le seuil O1).
- Les boissons à 0 % gardent le comportement actuel de session « légère ».

---

## 2. Données (Dexie v6)

Nouvelle version de schéma **6** (jamais réutiliser ni baisser), avec un
snapshot `backups` **avant** la migration, comme pour v5.

| Table / champ | Contenu |
|---|---|
| `drinks.endedAt` | ISO, nullable. Index non requis. |
| `drinks.with` | tableau d'ids de `people` (§ 8). |
| `events` (nouvelle) | `++id, uid, type, at, updatedAt` ; `type` ∈ `meal`, `snack`, `vomit`, `breath` ; `value` + `unit` pour `breath` (mesure d'éthylotest) ; `note` facultative. |
| `people` (nouvelle) | `++id, uid, name, friendAuthorId, updatedAt` (ami du partage ou contact libre). |
| `backupOutbox` (nouvelle) | `++id, kind, uid, op, queuedAt` (§ 6). |
| `settings` | `profile.birthDate` (AAAA-MM-JJ), `profile.height`, `profile.birthdayShownYear`, `bac.breathUnit`, `lang`. |

Export/import JSON : les nouvelles tables sont incluses. Un import ancien
(sans ces tables) reste accepté, avec des tables vides.

---

## 3. Interface

### 3.1 Boisson en cours

- **Ajout** : le bouton principal devient « Je commence » (boisson en cours).
  Un lien secondaire « Déjà finie » ouvre les champs Début / Fin, préremplis
  avec maintenant / maintenant. (Depuis la 3.61.13, la fin suit le début tant
  qu'on n'y touche pas : `docs/ui.md`.)
- **Bandeau « En cours »** sous l'en-tête, persistant, sur tous les onglets :
  « Pinte Leffe · depuis 21:14 · 23 min » avec un bouton **Fini**. Avec
  plusieurs boissons en cours, une ligne par boisson, plus un bouton
  « Tout fini ».
- **Badge d'icône** (Badging API, PWA installée) : le nombre de boissons en
  cours.
- **Pas de notification système planifiée** : une PWA ne peut pas planifier
  de notification locale fiable sur iOS quand l'app est fermée [F]. À
  l'ouverture de l'app, si une boisson est en cours depuis plus de 90 min :
  « Tu as fini ta Leffe ? » avec les choix [Oui, à 22:05] / [Encore en
  cours] / [Choisir l'heure].
- **Fermeture automatique** : au-delà de 4 h, la boisson est considérée
  finie à $t_{\text{début}} + 4$ h, avec un toast annulable à l'ouverture
  suivante.
- Les heures de début et de fin restent modifiables dans `EditEntrySheet`.

### 3.2 Boutons « J'ai mangé » et « Vomi »

- Dans le panneau du « + » : Boisson · Repas · Vomi · Éthylotest. (Retirés du
  bandeau « En cours » en 3.58.0 : ils y doublaient le « + ».)
- Les deux acceptent une heure passée (« il y a 20 min »), et le repas un
  type (grignotage / repas).
- Chaque événement est annulable par toast, modifiable et supprimable par
  balayage, comme une boisson.

### 3.3 Historique et page de session

- **Par jour** et **Par session** : les événements apparaissent dans la
  liste, en ligne compacte avec icône (`Ic.meal`, `Ic.vomit` à ajouter),
  triés par heure avec les boissons.
- **Page de session** : des marqueurs verticaux sur la courbe d'alcoolémie
  (repas, vomi). Les boissons sont tracées en segments début → fin sur la
  chronologie.

### 3.4 Statistiques

- **Général** : tuile « Vomis » (nombre sur la période, Δ%).
- **Sessions** : part des sessions avec vomissement ; taux moyen au moment
  du vomissement ; délai moyen entre la dernière boisson et le vomi.
- **Temporel** : durée moyenne de consommation par catégorie (par exemple
  « une pinte te dure 24 min »), vitesse en cL/min.
- **Wrapped** : carte « Vomis » **désactivée par défaut** (option).
- **Partage** : les vomissements et les repas ne sont **jamais publiés**
  par défaut ; un réglage séparé permet de les publier. *(Levé en 3.60.0 pour
  les repas : ils partent avec « Partager mon alcoolémie », cf. D6.)*

### 3.5 Profil

Les Paramètres gagnent les champs Date de naissance et Taille. Une ligne
indique le modèle utilisé (« Watson » / « Widmark : renseigne ta date de
naissance et ta taille pour plus de précision ») et le $\beta$ retenu, avec
un lien vers la calibration.

- **Date de naissance** : un sélecteur de date natif, sans limite d'âge
  (seule une date dans le futur est refusée). La
  date reste sur l'appareil, suit l'export/import et la sauvegarde du
  compte, et n'est **jamais publiée** dans le partage. *(Levé en 3.60.0 :
  publiée avec « Partager mon alcoolémie », sinon jamais.)*
- **Anniversaire** : le jour J, à la première ouverture de l'app, un message
  « Joyeux anniversaire, 27 ans ! 🎂 » s'affiche une fois (bandeau sous
  l'en-tête, refermable), avec l'entrée `alcoRise` existante. Il est noté
  dans `profile.birthdayShownYear` pour ne plus s'afficher de l'année. Pour
  une naissance un 29 février, le message s'affiche le 28 février des
  années non bissextiles.
- **Migration** : il n'y avait pas de champ âge avant, donc rien à
  convertir.

---

## 4. Affichage des prévisions

- La jauge, la prévision et l'heure de conduite utilisent le moteur
  pessimiste (§ 1). Les messages de `BAC_LEVELS` restent verbatim.
- Une boisson en cours est intégrée à la prévision **comme si elle était
  finie maintenant** (scénario b) et dans l'enveloppe max (§ 1.5).
- Aucune fourchette n'est affichée nulle part.

---

## 5. Calibration de $\beta$ par éthylotest

### 5.1 Principe : des mesures prises pendant tes soirées

Il n'y a pas de test dédié. Pendant ou après une soirée enregistrée, tu
saisis tes mesures d'éthylotest au fil de l'eau : une valeur, une heure. Les
boissons sont celles de l'historique. L'app retient les mesures
exploitables, estime $\beta$ et accumule soirée après soirée.

**Pourquoi la pente suffit.** Une fois l'alcool absorbé, et tant que rien
n'est bu entre deux mesures, le taux baisse en ligne droite :

$$C(t_k) \approx c - \beta\, t_k$$

La pente $\beta$ ne dépend alors **ni de $r$, ni du poids, ni des quantités
bues** : les mesures seules la donnent. L'historique sert à vérifier que
chaque mesure tombe dans la phase de descente.

### 5.2 Quelles mesures sont exploitables (contrôlé par l'app)

Pour une série, c'est-à-dire les mesures d'une même session :

1. **Absorption terminée** : la mesure tombe au moins **45 min** après la
   fin de la dernière boisson, ou au moins **1 h 30** si un repas a été
   saisi dans les 3 h précédentes (§ 1.3).
2. **Rien bu entre la première et la dernière mesure** retenues. Une
   boisson ajoutée coupe la série en deux.
3. **Zone linéaire** : la valeur est au-dessus de 200 mg/L de sang, soit
   0,10 mg/L d'air. En dessous, l'élimination ralentit (§ 1.6, O1).
4. **Au moins 3 mesures** couvrant **au moins 1 h**. Avec 2 mesures, l'erreur
   est trop grande (voir le tableau ci-dessous). Une série plus courte est
   gardée dans l'historique mais n'entre pas dans le calcul.
5. Pente plausible : dans $[50,\ 300]$ mg/L/h. Une série hors plage est
   ignorée et signalée.

Les mesures rejetées restent visibles dans l'historique et sur la courbe de
la session, avec le motif du rejet (« trop tôt après ta dernière boisson »,
« trop bas »…).

**Précision attendue [H]** pour une erreur d'éthylotest de
$\sigma \approx 50$ mg/L de sang par mesure :

| Mesures dans une série | Durée couverte | Erreur sur $\beta$ (mg/L/h) |
|---|---|---|
| 2 | 1 h | ≈ 70 |
| 3 | 1 h | ≈ 70 |
| 4 (toutes les 30 min) | 1 h 30 | ≈ 45 |
| 7 (toutes les 15 min) | 1 h 30 | ≈ 38 |
| 3 (toutes les heures) | 2 h | ≈ 35 |

On gagne surtout en **étalant** les mesures dans le temps, plus qu'en les
multipliant. Chaque soirée ajoutée améliore l'estimation : avec 3 soirées
de 4 mesures sur 1 h 30, l'erreur tombe vers 26 mg/L/h.

### 5.3 Conditions de mesure (rappelées à l'écran de saisie)

- **Ne pas souffler moins de 20 min après une gorgée**, quelle qu'elle soit.
  L'alcool resté en bouche fausse fortement la mesure pendant environ 15 à
  20 min [C].
- Rien manger, fumer, vapoter ni de bain de bouche dans les 15 min
  précédentes ; de l'eau est possible jusqu'à 5 min avant.
- Toujours le **même appareil**, chargé, à température ambiante, après sa
  chauffe. Souffle long et régulier selon la notice.
- Si l'appareil le permet, deux souffles à 2 min d'intervalle ; l'app garde
  la moyenne.
- L'idéal : 3 à 5 mesures **espacées de 20 à 30 min**, en fin de soirée,
  après la dernière boisson.

### 5.4 Saisie et calcul

- **Où saisir** : sur la page de session et dans le panneau du « + » (plus
  dans le bandeau « En cours » : une mesure pendant une boisson est refusée). La saisie est
  possible après coup, avec l'heure modifiable.
- **Unité de l'appareil**, choisie une fois dans les Paramètres :
  - mg/L d'air, × 2000 [F, rapport légal français] ;
  - g/L de sang, × 1000 ;
  - ‰ (g/kg), × 1055 ;
  - % BAC (g/dL), × 10 000.

  Le rapport sang/air réel est en moyenne plus élevé (≈ 2100 à 2300 [C]).
  Utiliser 2000 sous-estime légèrement $\beta$, ce qui va dans le sens
  prudent.
- **Estimation** : pente commune à toutes les séries valides, avec une
  ordonnée propre à chaque série (ANCOVA), par moindres carrés :

$$\beta_{\text{retenu}} = \hat\beta - t_{0{,}95;\,\nu}\cdot \mathrm{SE}(\hat\beta),\quad \nu = N - S - 1,\quad \text{borné à } [80,\ 250]$$

  avec $N$ mesures retenues et $S$ séries. Peu de mesures donnent une borne
  basse, donc prudente ; elle remonte vers la vraie valeur à mesure que les
  soirées s'accumulent.
- **Affichage** : une seule valeur dans les Paramètres, par exemple
  « Élimination retenue : 128 mg/L/h · 4 soirées, 15 mesures ». Les mesures
  apparaissent aussi en points sur la courbe d'alcoolémie de la page de
  session.
- Le moteur utilise $\beta_{\text{retenu}}$ dès qu'une série est valide ;
  sinon, $\beta_0 = 100$ (§ 1.6).
- **Bonus** : les mesures sont aussi une stat (« ton record mesuré »,
  « écart moyen entre l'app et l'éthylotest »).

**Option O2 (plus tard)** : estimer aussi $r$ à partir des ordonnées et des
quantités de l'historique. Elle est sensible aux erreurs de saisie des
volumes et à l'absorption incomplète ; on ne l'implémente qu'avec assez de
soirées.

---

## 6. Sauvegarde en ligne différentielle

**Aujourd'hui.** `backupNow()` (`proto/account.jsx`) exporte tout le journal
et l'envoie dans **une** ligne `personal_backups.data` (≤ 20 Mo) à chaque
modification, avec un délai d'attente avant envoi.

**Cible**

- Table `personal_backup_records(user_id, kind, uid, payload jsonb,
  deleted bool, updated_at timestamptz default now())`, avec la clé
  primaire `(user_id, kind, uid)`.
  - RLS : chacun ne voit que ses lignes.
  - `payload` borné (16 Ko).
  - Horodatage posé par le serveur (trigger, comme `personal_backups_stamp`).
- `kind` ∈ `drink`, `category`, `rating`, `setting`, `event`, `person`,
  `calibration`.
- **Côté client** :
  - chaque mutation écrit une ligne dans `backupOutbox` (upsert ou
    delete) ;
  - l'envoi se fait par lots de 500, une ligne de l'outbox étant supprimée
    seulement après l'accusé de réception ;
  - l'envoi fonctionne hors ligne, avec reprise.
- **Première bascule** :
  - envoi complet, découpé en lots ;
  - l'ancienne ligne `personal_backups` est conservée tant que cet envoi
    n'est pas confirmé ;
  - la restauration lit les enregistrements s'il y en a, sinon l'ancienne
    ligne.
- **Contrôle de cohérence** :
  - une RPC `backup_summary()` renvoie le nombre d'enregistrements et un
    hachage par `kind` ;
  - à chaque lancement connecté, on compare avec le local ; en cas d'écart,
    on fait une resynchronisation complète.
- **Garde-fous conservés** :
  - un journal local vide n'envoie jamais de suppressions ;
  - un lot qui supprimerait plus de 50 % des enregistrements distants
    demande une confirmation.
- **Hors périmètre** : synchronisation multi-appareils en temps réel. Le
  modèle « un téléphone est la copie du compte » est conservé.
- **Tests** :
  - scénarios SQL (RLS, bornage, idempotence) ;
  - unitaires (ordre de l'outbox, reprise après coupure) ;
  - intégration (supprimer, restaurer, retrouver la suppression).

---

## 7. Version anglaise

### 7.1 Réglage

Paramètres › Langue : **Automatique** (langue du navigateur) · Français ·
English. Le choix est enregistré dans `settings.lang` et suit
l'export/import.

### 7.2 Mécanisme

- `proto/i18n.jsx`, chargé **avant** `shared.jsx` : dictionnaires
  `STRINGS.fr` / `STRINGS.en`, `t(key, params)`, pluriels via
  `Intl.PluralRules`, `useLang()`.
- Comme `T` et `CAT`, la langue est un état global muté en place. **Tout
  composant `React.memo` qui affiche du texte appelle `useLang()`**, avec
  une vérification statique comme pour `useTheme()`.
- **Constantes évaluées au chargement** : les textes calculés une seule
  fois au chargement deviennent des clés résolues à l'affichage
  (`STATS_SECTIONS[].title`, `BAC_LEVELS`, onglets, Wrapped…).
- **Dates, heures et nombres** : `Intl.DateTimeFormat` et
  `Intl.NumberFormat` avec la locale active. Virgule en français, point en
  anglais ; `parseDecimal` accepte déjà les deux.

### 7.3 Inventaire à traduire (rien ne doit être oublié)

| Zone | Remarque |
|---|---|
| Tout le texte des `proto/*.jsx` | Environ 3 000 chaînes françaises repérées (estimation par grep). |
| `aria-label`, `title`, textes alternatifs | Accessibilité incluse. |
| `Toast.show`, `Confirm.ask` | Messages et libellés des boutons. |
| `BAC_LEVELS` | Messages gelés : la version anglaise est gelée elle aussi. |
| Wrapped et export image | Texte dessiné par le canvas depuis le code : il passe par `t()`. Aucune image ne contient de texte figé, et toute future illustration à texte doit être dessinée par le code. |
| Catégories | Les noms créés par l'utilisateur ne sont pas traduits. `canonicalCat` doit reconnaître les alias anglais (Beer, Wine, Spirits…) pour garder icônes et teintes. |
| Recherche tolérante | Alias anglais. |
| Unités | cL / L / EcoCup restent ; mg/L reste. Option O3 : afficher en ‰ ou en % BAC. |
| Scanner / OpenFoodFacts | Paramètre `lc` de la requête, messages d'erreur. |
| `index.html`, `sw.js` | Écrans hors ligne, réponses de repli JSON, `<html lang>` dynamique, `document.title`. |
| `manifest.json` | Statique : il ne peut pas suivre le réglage. Le nom reste « AlcoNote » et la description passe en neutre. Les raccourcis restent en français (limite connue). |
| Partage / compte | Les erreurs Supabase sont associées à des codes, puis traduites côté client. Les textes d'invitation passent par `t()`. |
| Docs | `README.md` reste en français. Une section courte en anglais est facultative. |

### 7.4 Vérifications

- Vérification statique : aucun littéral français dans le JSX hors des
  dictionnaires (heuristique sur les accents et une liste de mots
  courants), avec une liste blanche des noms propres.
- Test de parité : les clés `fr` et `en` sont identiques, avec les mêmes
  paramètres `{x}`.
- Parcours e2e en anglais, à 320 px, dans les deux thèmes. Pseudo-locale
  facultative (textes allongés de 30 %) pour repérer les débordements.

---

## 8. Compagnons de soirée

### 8.1 Socle

- Le formulaire d'ajout reçoit un champ **« Avec… »** : des pastilles avec
  les amis du partage et les contacts libres, plus « + Nouveau ».
- **Persistance dans la session** : la boisson suivante reprend les
  compagnons de la précédente tant que la session est ouverte.
- **Page de session** : « Avec : Paul, Léa · modifier », qui s'applique à
  toutes les boissons de la session.
- **Stockage** : la liste est stockée sur les boissons (`drinks.with`) et
  non sur la session, dont l'id n'est pas stable (même raison que pour les
  noms de session).
- **Confidentialité** : les compagnons sont locaux par défaut. Rien n'est
  publié sans un réglage dédié. Un ami du partage n'est jamais visible
  comme « tagué » par les autres sans son accord (§ 8.2, point 2).

### 8.2 Idées autour des compagnons

Priorité proposée : **V1** = 1, 2, 3, 4 ; **V2** = 5 à 9.

1. **Stats « Compagnons »** : top des personnes par nombre de sessions,
   dépenses et lieux communs, alcool moyen par session avec chacun et
   seul·e. Il faudra rappeler que c'est une corrélation : on boit plus avec
   Paul parce qu'on le voit le samedi, pas forcément à cause de lui.
2. **Suggestion automatique** : si un ami partage son historique et qu'une
   de ses sessions recouvre la tienne dans le temps, l'app propose « Tu
   étais avec Paul ? ». Rien ne se fait sans confirmation, et la
   confirmation peut être demandée des deux côtés.
3. **Souvenirs** : « Il y a un an : soirée avec Léa, 4 consos », dans le
   bandeau de l'accueil (discret, désactivable).
4. **Wrapped** : carte « Ton binôme de l'année » (sessions communes, lieu
   favori ensemble).
5. **Soirée commune** : si les deux partagent, la page de session superpose
   les deux courbes.
6. **Qui ramène qui** : désigner un compagnon conducteur (« Sam ») et
   rappeler d'afficher son taux s'il le partage.
7. **Tournées** : « payé par » sur une boisson, solde par personne (« Paul
   te doit 2 tournées »).
8. **Vomi + compagnon** : à l'appui sur Vomi, proposer « Prévenir Paul ? »
   (partage de position par le menu de partage du système).
9. **Mini-classement de la soirée** entre les compagnons qui partagent.

---

## 9. Tests et critères d'acceptation

### Moteur

- Solution analytique à une boisson bolus : écart avec le moteur
  < 1 mg/L.
- Avec $k_a = 7$ et Widmark, l'écart avec l'ancien moteur reste
  < 5 % du pic sur les scénarios en or (preuve de continuité).
- Un vomi ne change jamais la courbe ; il apparaît dans l'historique et les
  stats.
- Plusieurs repas dans la même session : ordre chronologique respecté.
- Boisson en cours : la valeur affichée est ≥ chacun des deux scénarios.
- β pessimiste : sobriété toujours ≥ celle du modèle central, sur un
  échantillon aléatoire de journaux (test de propriété).

### Calibration

- Série synthétique $\beta = 150$ avec un bruit $\sigma = 50$ : en moyenne,
  $\beta_{\text{retenu}} < 150$ (prudent), et la couverture de la borne
  à 95 % est vérifiée par simulation Monte-Carlo.
- Rejets : mesure moins de 45 min après la fin d'une boisson (1 h 30 après
  un repas), boisson entre deux mesures (série coupée), valeur sous
  200 mg/L, moins de 3 mesures ou moins d'1 h couverte, pente hors plage.
- Plusieurs soirées : pente commune, ordonnées séparées ; la borne remonte
  quand on ajoute des séries.

### Données

- Migration v5 → v6 avec snapshot, export/import aller-retour, import d'un
  ancien fichier.

### Le reste

- Sauvegarde différentielle, i18n et compagnons : voir § 6, § 7.4 et § 8.1.
- `npm test` est vert, les e2e passent à 320 et 430 px dans les deux
  thèmes, et en anglais pour l'i18n.

---

## 10. Décisions

| # | Question | Statut |
|---|---|---|
| D1 | Marge sur Watson ? | **Tranché : aucune.** Watson est la meilleure estimation, on ne surestime pas par principe. |
| D2 | Effet d'un vomi sur l'alcoolémie ? | **Tranché : aucun.** Événement compté et affiché (historique, stats), sans effet sur le taux (§ 1.4). |
| D3 | L'historique (sessions, records, classement) est-il recalculé avec le modèle pessimiste ? | **Tranché : oui.** Un seul chiffre partout. Les pics deviennent plus hauts, les sessions plus longues, et certaines peuvent fusionner. |
| D4 | Traîne de Michaelis-Menten (O1), « sobre » = < 50 mg/L ? | **Tranché : oui.** O1 fait partie du lot 2. |
| D5 | Garder le choix Widmark / Watson dans les Paramètres ? | **Tranché : non**, bascule automatique selon le profil. |
| D6 | Publier repas et vomis dans le partage ? | **Tranché :** jamais par défaut, réglage séparé. **Révisé en 3.60.0 :** les repas proches d'une boisson partent avec « Partager mon alcoolémie », sans quoi les amis voient une autre courbe ; les vomis jamais. |
| D7 | Messages anglais de `BAC_LEVELS` | Rédigés et gelés en 3.56.0 ; à faire valider |
| D8 | Calibration | **Tranché :** mesures saisies pendant les soirées, croisées avec l'historique (§ 5), sans test dédié. |
| D9 | Compagnons | **Tranché :** les 9 idées du § 8.2 sont validées, dans l'ordre V1 puis V2. |

---

## 11. Découpage en lots

Ordre conseillé : chaque lot est livrable seul, testé, avec un commit
distinct.

1. ✅ **Moteur unique** (`bac-engine.jsx`), à comportement identique :
   refactorisation pure qui prépare le reste. **Livré en 3.52.1.**
2. ✅ **Profil date de naissance/taille + Watson + anniversaire** ; **β pessimiste** ; traîne de
   Michaelis-Menten (O1) ; gel des formules mis à jour. **Livré en 3.53.0.**
3. ✅ **Durée de consommation** : `endedAt`, bandeau « En cours », enveloppe
   pessimiste. **Livré en 3.53.0.**
4. ✅ **Repas et vomis** : table `events`, repas dans le moteur, vomis dans l'historique et les stats.
   **Livré en 3.53.0**, sans le réglage de publication D6 (rien n'est publié) ni la carte Wrapped « Vomis ».
5. ✅ **Calibration** : saisie des mesures (`events.breath`), sélection des points exploitables, régression, affichage.
   **Livré en 3.54.0.**
6. ✅ **Sauvegarde différentielle** : SQL, outbox, bascule. **Livré en 3.54.0** (Dexie v7 : `backupOutbox` +
   empreinte `backupSent`, l'outbox étant remplie par différence plutôt que par crochet sur chaque mutation).
7. ✅ **Compagnons, V1** (§ 8.2, points 1 à 4). **Livré en 3.55.0** (Dexie v8 : `people` ; la
   confirmation « des deux côtés » de la suggestion n'est pas faite : elle demanderait de publier).
8. ✅ **Version anglaise** : le lot le plus long, à faire **en dernier** pour
   traduire aussi les textes ajoutés par les lots 1 à 7. **Livré en 3.56.0** (messages anglais de la jauge
   rédigés, D7 reste à valider ; pseudo-locale non faite).

## 12. Règles du dépôt : celles qu'on lève, celles qu'on garde

Ce cahier des charges va **volontairement** à l'encontre de certaines
règles de `CLAUDE.md` et des documents qui en dépendent. Pour ces règles-là,
et **seulement** celles-là, l'agent ne s'arrête pas sur la restriction : il
implémente, puis met la règle et sa documentation à jour **dans le même
commit**, pour que le dépôt reste cohérent. Les vérifications statiques et
les tests correspondants sont adaptés à la nouvelle règle (c'est le
« changement de règle voulu » prévu par `CLAUDE.md`), jamais assouplis
au-delà.

**Toutes les autres règles restent en vigueur**, sans exception :
- direction artistique ;
- tokens et `T.*` ;
- `NumberField` ;
- icônes via `Ic` ;
- `MOTION` ;
- `useSheetClose` ;
- `Confirm` et `Toast` ;
- accessibilité ;
- `Object.assign(window, …)` ;
- pas de bundler ;
- rien dans `proto/dist/` à la main ;
- bump du SW ;
- pas de secret ;
- le moteur de partage n'écrit que dans `sharedPool` et `shareOutbox` ;
- snapshot avant migration ;
- `npm test` vert ;
- les décisions du propriétaire non citées ci-dessous (zoom interdit,
  classement inchangé, messages verbatim de la jauge).

### 12.1 Règles levées ou modifiées

| Règle actuelle | Où | Ce qui change |
|---|---|---|
| Formules gelées : `BAC_ELIM_RATE` 150, `BAC_ABSORPTION_H` 0,5, `widmarkR` 0,68/0,55 | `CLAUDE.md` § Formules gelées, `unit-formulas.test.js`, `static-checks.test.js` | Nouvelles constantes ($eta_0$ = 100, $k_a$ selon l'état de l'estomac, Watson, $K_m$, seuil « sobre » 50 mg/L). Les deux verrous sont regelés sur les **nouvelles** valeurs et de nouvelles valeurs en or. `BAC_ELIM_RATE` n'est plus une constante unique : il est remplacé par $eta_0$ et $eta_{	ext{retenu}}$. |
| Trois fonctions BAC indépendantes | `docs/stats.md` | Moteur unique `proto/bac-engine.jsx` (§ 1.7) ; les trois API deviennent des adaptateurs. |
| « Session = de la première boisson au retour à 0 » | `README.md`, `docs/stats.md` | Retour sous 50 mg/L (O1), avec l'estomac vide. |
| Heure de conduite / sobriété « exactes » | Décision « Heure de conduite » (`docs/AlcoNote-prompts.md`) | Toujours affichées, messages verbatim conservés ; le **calcul** devient pessimiste (§ 1.6). La décision est complétée, pas annulée. |
| Fiches abandonnées réintroduites : « Soirée de groupe, dépenses collectives » (en partie, via les compagnons § 8.2, points 5 et 7) et « une nouvelle table Dexie pour une fonction secondaire » (`events`, `people`) | `docs/AlcoNote-prompts.md` § Fiches abandonnées | Retirées du tableau des abandons, avec la mention « réintroduit par le propriétaire, cahier des charges v4 ». |
| App 100 % française | `CLAUDE.md` (accessibilité : « `aria-label` en français »), `README.md` | Textes et `aria-label` via `t()` en français **et** en anglais. Nouvelle règle : aucun littéral affiché hors des dictionnaires, et `useLang()` obligatoire dans les `React.memo` qui affichent du texte (vérification statique). |
| Sauvegarde en ligne = une seule ligne JSON | `docs/partage.md`, `docs/PARTAGE-SETUP.md`, `supabase/schema.sql` | Table `personal_backup_records`, outbox, bascule (§ 6). |
| Schéma Dexie v5 | `docs/base-de-donnees.md` | v6 : `drinks.endedAt`, `drinks.with`, tables `events`, `people`, `backupOutbox` (§ 2). |
| Ordre de chargement / carte des fichiers | `CLAUDE.md` (§ En 30 secondes) | Ajout de `i18n.jsx` (avant `shared`) et de `bac-engine.jsx` (avant `stats`) dans `index.html`, `STATIC_FILES`, la carte et l'ordre documenté. |

### 12.2 Documents à mettre à jour (même commit que le code concerné)

| Document | Mise à jour |
|---|---|
| `CLAUDE.md` | Carte des fichiers, ordre de chargement, § Formules gelées (nouvelles constantes), règle `useLang()`, règle i18n des textes et des `aria-label`, liste des vérifications statiques. |
| `docs/stats.md` | Modèle d'alcoolémie complet (§ 1), sessions, calibration (§ 5), nouvelles stats (vomis, durée de consommation, compagnons). |
| `docs/base-de-donnees.md` | Schéma v6, migration, export/import des nouvelles tables. |
| `docs/ui.md` | Bandeau « En cours », menu du FAB, saisie début/fin, repas/vomi/mesure, langue. |
| `docs/donnees.md` | `people`, compagnons, alias anglais de `canonicalCat` et de la recherche. |
| `docs/partage.md`, `docs/PARTAGE-SETUP.md` | Sauvegarde différentielle, publication des repas/vomis (réglage D6), compagnons partagés. |
| `DESIGN.md` | Nouvelles icônes et tout nouveau token éventuel (verrouillé par `unit-design-doc.test.js`). |
| `docs/tests-manuels.md` | Parcours : boisson en cours, repas, vomi, mesure d'éthylotest, langue anglaise, restauration différentielle. |
| `docs/AlcoNote-prompts.md` | Une fiche par lot du § 11, journal, tableau des abandons (§ 12.1), décision « Heure de conduite » complétée. |
| `README.md` | Fonctionnalités et description du calcul d'alcoolémie. |
| `sw.js` | Bump de version et `STATIC_FILES` à chaque lot qui touche un fichier statique. |

## 13. Références (à vérifier avant implémentation)

- Watson PE, Watson ID, Batt RD (1980). *Total body water volumes for adult
  males and females estimated from simple anthropometric measurements.* Am J
  Clin Nutr.
- Watson PE et al. (1981). *Prediction of blood alcohol concentrations in
  human subjects: updating the Widmark equation.* J Stud Alcohol.
- Jones AW (2010). *Evidence-based survey of the elimination rates of
  alcohol in humans.* Forensic Sci Int.
- Norberg Å et al. (2003). *Role of variability in explaining ethanol
  pharmacokinetics.* Clin Pharmacokinet.
- Ramchandani VA et al. (2001). *Effect of food and food composition on
  alcohol elimination rates in healthy men and women.* J Clin Pharmacol.
