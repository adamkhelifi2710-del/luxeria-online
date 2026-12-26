# Luxeria — guide de développement pour Claude Code

## But du dépôt

Luxeria est un jeu de plateau tactique tour par tour, jouable localement, contre l'IA et en ligne. L'interface et les règles sont en français. Le client est une application navigateur sans étape de compilation ; le serveur Node sert les fichiers, tient les salons WebSocket et arbitre les parties en ligne.

Base préparée : commit public `a69ada7` (branche `main` au moment de la préparation). Toute évolution doit préserver les règles de jeu existantes avant d'ajouter une fonction.

## Démarrage rapide

Prérequis : Node.js 18 ou plus récent et npm.

```bash
npm ci
npm test
npm start
```

Ouvrir ensuite `http://localhost:3000`. Ne pas ouvrir `index.html` avec `file://` : le serveur WebSocket et certains comportements en ligne ne fonctionneraient pas.

Commandes utiles :

```bash
npm run check       # syntaxe de toutes les sources JS
npm run test:smoke  # contrats structurels sans navigateur
npm run test:online # vrai serveur, vrais WebSocket : parties complètes, triche, coupures
npm test            # tout
```

Le déploiement Render est décrit par `render.yaml` : `npm install`, puis `npm start`. Le port est fourni par `PORT` et vaut `3000` en local.

## Architecture à ne pas casser

| Fichier | Responsabilité |
| --- | --- |
| `index.html` | DOM de l'accueil, plateau 3D et son interface (`#hud`), dialogues, ordre de chargement des scripts. |
| `data.js` | Objet global `GAME` : catalogue des champions et cartes de base. |
| `maps.js` | Enrichit `GAME.maps` avec les murs, cases spéciales et l'arène 4 équipes officielle. |
| `app.js` | Moteur des règles, état, cartes, IA, client des parties en ligne, sauvegarde locale et statistiques. |
| `board3d.js` | Décor 3D : ambiance de chaque carte, île, ciel, cases, murs, effets de terrain et objectifs. Visuel seulement, aucun état lu. |
| `camera3d.js` | `LuxCamera` : vues tactique, rapprochée et subjective, transitions, profondeur de champ des cinématiques. |
| `play3d.js` | `LuxPlay` : cases colorées, trajet, survol, clics, éditeur de terrain. Transmet les choix à `app.js`. |
| `flask3d.js` | `LuxFlask` : fioles (carrure du rôle, liquide, emblème et objet propres), repli d'un champion dont le modèle manque ou échoue. |
| `game3d.js` | Vue 3D : rend l'état, anime, joue les cinématiques ; elle ne possède aucune règle. Expose `LuxView`. |
| `hud3d.js` | `LuxHud` : interface de jeu (tour, équipes, actions, messages, journal, réglages, raccourcis). |
| `anim3d.js` | Moteur d'animation squelettique (visuel seulement) : poses, contact au sol, transitions, matière cartoon. |
| `heroes3d.js` | Définition de chaque héros animé : posture, vitesse, animations, instants d'impact. |
| `tools/rig/` | Outils hors jeu : peinture (`repeindre.py`), sculpture depuis une planche (`facettes.py`, `pieces.py`, un fichier par héros : `ark.py`…), visages, squelette (`rig.mjs`, `assembler.mjs`), portraits et allègement (`light.mjs`) des GLB. Dépendances séparées. |
| `style.css` / `style3d.css` | Accueil, bibliothèque, terrains, dialogues / plateau 3D, interface de jeu. |
| `device.js` | `LuxDevice` : téléphone, tablette ou ordinateur, reconnu tout seul dans `<head>` ; pose `data-device` et `.phone` sur `<html>`. |
| `phone.css` · `phone.js` | Interface téléphone de tout le jeu. N'agit que sous `.phone` ; toujours chargés en dernier. Affichage seulement. |
| `menu.css` · `menu3d.js` | Menu principal, Terrains, Champions et Réglages ; champion animé sur le podium. Visuel seulement. |
| `showcase.js` · `showcase.css` | `LuxShowcase` : menu Champions, carrousel (héros 3D au centre, voisins en figurines, bande de visages, fiche). Affichage seulement. |
| `terrains.js` · `terrains.css` | `LuxTerrains` : menu Terrains, continent animé et analyse d'un terrain en 3D. Affichage seulement. |
| `monde*.webp` · `terrain-*.webp` · `tools/monde/` | Images du continent (paysage, portrait, nuages), photos des terrains (secours sans 3D) et les outils qui les fabriquent. |
| `worlds.js` | `LuxWorlds` : monde peint derrière chaque champion (canvas 2D) et ses particules. Visuel seulement. |
| `figurines/` · `tools/figurines/` | Photos des champions (carrousel, versus) (origine, or, magenta) et l'outil qui les prend. |
| `menufx.js` | Décor animé du menu et des Réglages : cubes, cristaux, anneaux et particules (canvas 2D). Visuel seulement. |
| `draft.js` · `draft.css` | `LuxDraft` : écran de draft (équipes, champion consulté, liste par classe). Affichage seulement. |
| `decks.js` · `decks.css` | `LuxDecks` : colonne du menu Champions, une équipe préparée par mode. Affichage seulement. |
| `versus.js` · `versus.css` | `LuxVersus` : écran d'avant-match, équipe contre équipe, et ses boutons « Prêt ». Affichage seulement. |
| `victory.js` · `victory.css` | `LuxVictory` : textes de la cinématique de victoire et bilan de la partie. Affichage seulement. |
| `tuto.js` · `tuto.css` | `LuxTuto` : « Apprendre à jouer », six leçons guidées, repère doré, fenêtres et photo de profil à gagner. |
| `story.js` · `story.css` | `LuxStory` : mode Histoire, grimoire, choix de l'équipe, recrues, progression et récompenses. Les règles du mode sont dans `app.js`. |
| `fonts/` · `tools/font/` | Police Luxeria (400 et 700) et l'outil qui la fabrique depuis `alphabet.png`. Dans le CSS, toujours `var(--font)`. |
| `server.js` | Démarrage : HTTP, WebSocket, limites de débit, arrêt propre. |
| `server/rooms.js` | Salons : places, jetons de reprise, absences, bots, liste publique, partie rapide, revanche. |
| `server/engine.js` · `server/dom.js` | Exécute `data.js`, `maps.js` et `app.js` dans un contexte isolé par partie, avec un faux DOM. |
| `server/host.js` | Arbitre : contrôle chaque intention reçue, l'applique avec les règles de `app.js`, diffuse l'état. |
| `server/static.js` | Fichiers autorisés, compression, cache et empreintes. |
| `vendor/` | GLTFLoader et Meshopt servis par le jeu : aucun CDN nécessaire pour jouer. |
| `models/*.glb` | Vingt modèles de champions pour le rendu 3D, avec repli en fiole quand un modèle manque ou échoue. |

### Ordre d'exécution obligatoire

`index.html` charge, dans cet ordre : `data.js` → `maps.js` → `app.js` → `anim3d.js` → `heroes3d.js` → `board3d.js` → `camera3d.js` → `flask3d.js` → `play3d.js` → `game3d.js` → `hud3d.js` → `menu3d.js` → `worlds.js` → `showcase.js` → `terrains.js` → `menufx.js` → `draft.js` → `decks.js` → `versus.js` → `victory.js` → `tuto.js` → `story.js` → `phone.js`. `device.js` passe avant tout, dans `<head>` ; `phone.css` est la dernière feuille de style.

Ces fichiers partagent volontairement des globals (`GAME`, `state`, `cellClick`, `useAbility`, `activeTeams`, etc.). Ne les convertir ni en modules ni en fichiers réordonnés dans une petite modification : cela casserait les vues et la synchronisation. Si une modularisation est souhaitée, elle doit être une migration dédiée, testée intégralement.

### État et persistance

`app.js` conserve l'état de partie dans `localStorage` sous `boardgame_tracker_v2`. Les cartes utilisateur et les réglages utilisent notamment :

- `boardgame_map_fixed_v1`, `boardgame_map_custom_v1`, `boardgame_map_new_v1` ;
- `luxeriaVersion`, `luxeriaDifficulty`, `luxeriaMode`, `luxeriaGameMode`, `luxeriaProfile` (pseudo et photo, propres à l'appareil), `luxeria.prefer3D` ;
- les statistiques sont gérées par `loadGameStats` / `saveGameStats` (dernière partie) ;
- `luxeriaStory` : progression du mode Histoire, `{ runs: { art, bete }, done, title }` ;
- `luxeriaCareer` : statistiques du joueur, affichées depuis « Mon profil ». `careerStart()` note l'équipe du joueur au début, `careerFinish()` compte la partie une seule fois à la fin ; sans équipe identifiable (plusieurs joueurs sur le même écran), ni victoire ni défaite.

L'état central contient les decks, titulaires, réserve, pions, objectifs, murs, zones de GUARD, cases spéciales, tours, cooldowns, phase de placement et victoire. Pour une nouvelle propriété persistante, prévoir une valeur par défaut dans `defaultState()` et une migration tolérante dans `load()`/la normalisation de l'état. Une sauvegarde ancienne ne doit jamais empêcher l'ouverture du jeu.

## Règles et flux de jeu

### Règles transversales

- Classes : `assassin`, `colosse`, `expert`, `ravageur`, `soutien`. Une équipe ne peut avoir qu'un champion de chaque classe ; les doublons entre équipes sont autorisés.
- Attaque normale : ligne horizontale ou verticale, portée du champion, ligne de vue non obstruée. `hasClearLoS`, les murs de bord, les murs d'ARK, les zones de GUARD et les occupants sont les références à conserver.
- Une activation mélange déplacement, attaque ou capacité selon les validations de `moveToken`, `attackAt` et `useAbility`. Le mode 4 équipes autorise deux activations par tour.
- `applyDamageToToken`, `healToken`, `checkTeamWipe` et `endPlayerTurn` sont les points critiques : ne dupliquer ni les dégâts, ni les soins, ni les éliminations ailleurs.
- Le feu inflige 1 dégât par case traversée et au début du tour si le pion y reste ; une case soin rend 1 PV à l'arrêt ; la vitesse double le mouvement restant de ce tour ; le vide est impraticable. Tout soin réussi dissipe le poison de RANIUM, sauf les restrictions explicites.
- Un champion venu de la réserve (changement ou remplacement après une élimination) se pose toujours dans la zone de départ de son équipe, jamais sur la case du sortant si elle est ailleurs (`spawnChoiceAt`, demande de l'utilisateur).
- Purple Rain bloque les soins. Les dégâts de feu et poison ne sont pas des soins et restent actifs.

### Modes

| Mode | Équipes / deck | Objectif de victoire | Particularités |
| --- | --- | --- | --- |
| `classic` (Objectif) | A contre B, 5 champions, 3 titulaires et une réserve | Détruire l'objectif adverse à 20 PV ou éliminer l'équipe | Feu de bordure : paliers aux manches 7, 14, 21, 28, 35 et 42. |
| `rampage` | A contre B, 3 champions, sans réserve ni objectif | Éliminer tous les adversaires | Feu dès la manche 3 puis toutes les 3 manches. Lors d'une élimination, le code applique actuellement +3 PV aux alliés vivants (le commentaire historique mentionne 75 % : ne pas « corriger » sans validation produit). |
| `quad` | A/B/C/D, 4 champions par équipe, sans réserve ni objectif | Dernière équipe vivante | Arène 15×15 obligatoire, deux activations par tour, équipes éliminées sautées, +2 PV aux alliés lors de la mort d'un coéquipier si les soins ne sont pas bloqués. Le feu rétrécit le carré aux manches 3, 7, 11… |

Les modes Objectif et Rampage en ligne ont exactement 2 joueurs ; `quad` en a exactement 4. Le client **et** `server/rooms.js` doivent conserver cette validation.

### Cartes

- `map1` : Vallée, 15×10.
- `map2` : Royaume, 15×10.
- `user-1790786227257` : Forêt, ajoutée dans `maps.js`.
- `map4` : Arène officielle, 15×15, 4 zones de départ de 5×3 (A en haut, B à droite, C en bas, D à gauche).

Les cartes officielles ne doivent pas dépendre de surcharges locales : la migration actuelle les purge pour garantir que tous les appareils utilisent la même géométrie. Les cartes créées/importées par l'utilisateur restent locales et sont synchronisées dans le snapshot de partie en ligne. Toute nouvelle carte doit avoir des tuiles valides, des zones de départ adaptées au mode et des objectifs A/B si elle est jouable en Objectif.

## Champions (V1.X)

Les valeurs ci-dessous sont une carte de lecture ; `data.js` et les branches de `useAbility`/`resolvePendingOnCell` restent la source de vérité. Les valeurs sont `PV / Attaque / Mouvement / Portée`.

| Champion | Classe · stats | Capacité implémentée |
| --- | --- | --- |
| ARK | Colosse · 14/3/2/2 | Mur, Cd 5 : pose un mur de bord adjacent avec 1 PV, bloquant trajet, vue et attaque. |
| FAKIE | Expert · 10/3/3/3 | Permutation, Cd 6 : paie 2 PV, échange avec un ennemi et lui inflige 2 dégâts ; ignore les murs, pas le dôme de GUARD. |
| KOGA | Assassin · 10/2/4/2 | Passif Saccage : +1 PV après une attaque ; à sa mort crée au hasard vide/soin/feu. |
| JAY | Soutien · 9/2/3/2 | Aura de soin : 8 tours, soigne les alliés dans un rayon Chebyshev 2, puis Cd 3. |
| BRAUT | Ravageur · 11/4/3/1 | Frappe dévastatrice : prépare la prochaine attaque ; 7 dégâts à un Colosse, 6 sinon ; Cd 4 à la consommation. |
| SCRAB | Assassin · 8/3/4/2 | Gel, Cd 3 : cible dans un carré 7×7, 1 dégât et gel du prochain tour adverse. |
| A.D. | Soutien · 9/2/4/3 | Soin, Cd 5 : +4 PV à soi ou un allié en ligne, portée 4, vue dégagée. |
| BETTA | Soutien · 8/2/5/2 | Enchantement : 2 charges, soin de 1 au début du tour de la cible pendant 8 manches ; charge rendue à l'échéance, perdue à la mort de la cible. |
| ABYSS | Colosse · 13/4/2/1 | Solidification, Cd 6 : réduit de moitié la prochaine attaque reçue. |
| CAZOU | Expert · 10/3/3/1 | Manipulation, Cd 6 : paie 3 PV, prend un ennemi dans 5×5 et le dépose librement dans 9×9. |
| PRINCE | Expert · 10/3/3/2 | Purple Rain : bloque les soins jusqu'à une élimination ; le Cd 7 démarre alors. |
| DICRUM | Assassin · 8/3/4/2 | Tir précis, Cd 6 : 8 dégâts exactement à 5 cases en ligne avec vue dégagée. |
| VINI | Ravageur · 10/4/3/1 | Reflet, Cd 5 : la prochaine attaque reçue est répercutée à l'attaquant. |
| GUARD | Colosse · 14/4/2/1 | Dôme de Verre, Cd 5 : 3×3 imperméable pendant 3 manches ; GUARD est immobilisé. |
| RAPIDO | Ravageur · 9/3/3/1 | Déferlement, Cd 6 : deux attaques de 3 ; doit être lancé avant le mouvement, se redéplace entre les attaques, la seconde paralyse. |
| CALIX | Expert · 11/3/4/2 | Création, Cd 4 : pose à portée une case vide/feu/soin/vitesse, avec quotas 1/2/1/1 ; ses cases disparaissent à sa mort. |
| RANIUM | Assassin · 8/3/3/1 | Empoisonnement, Cd 4 : cible adjacente en ligne, ajoute une couche de 1 dégât au début de son tour. |
| MOM'S | Soutien · 13/2/3/2 | Transfusion, Cd 4 : donne 1 à 8 PV à un allié blessé à portée 2. Passif : se régénère jusqu'à 10 PV si ses alliés sont au maximum. |
| SE7EN | Ravageur · 11/4/3/1 | Le Dé, Cd 4 : 1–2 se blesse, 3–4 attaque à 4, 5 à 6, 6 à 7 ; 1 % de chance de 30 dégâts. |
| XIXZ | Colosse · 12/3/2/2 | Pacif passif : alliés (pas XIXZ) dans son carré 3×3 reçoivent 1 dégât d'attaque de moins. |

**La V0.1 est le jeu : V1 et V1.X sont mises de côté (demande de l’utilisateur).** Elles sont verrouillées par un code (`VERSION_CODE` dans `app.js`, `server/rooms.js` et `server/engine.js`), contrôlé aussi par le serveur ; `getGameVersion()` rend `v0.1` sans lui. IA, équilibrage et nouveautés ne visent que les 10 champions de la V0.1.

Versions de roster : V0.1 contient les 10 champions initiaux ; V1 ajoute SE7EN, MOM'S, ARK, CALIX et DICRUM ; V1.X ajoute RAPIDO, BETTA, FAKIE, GUARD et RANIUM. Le choix de version filtre `GAME.characters` au chargement ; une modification du roster doit mettre à jour les listes `VERSION_*_CHAMPIONS` et les tests si le nombre attendu change.

IA (demandes de l'utilisateur) : deux niveaux, `intermediaire` (`aiGeneratePlans`, `aiEvaluate`, avec des erreurs) et `confirme` (`aiBestPlan` : tous les coups simulés, moins le pire coup adverse possible). Les conseils de l'utilisateur sont dans `AI_TRAITS` (protecteur, chasseur, soutien, farceur), `aiAdvice` (quand lancer chaque capacité), `aiJudge` (placement) et `aiKogaTile` ; `AI_W` a été réglé par parties entre IA : remesurer avant d'y toucher. `aiReadTempo` rend le Confirmé plus audacieux quand plus personne ne frappe ; `aiReadFire` compte les pas pour sortir du feu, murs compris. Le Confirmé se déplace d'après de vrais chemins (`aiWalk` : murs, feu, passages bouchés) ; `aiPressure` mesure la menace sur chaque objectif, ce qui lui fait tenir les accès au sien (demande de l'utilisateur). L'Intermédiaire défend son objectif (`guard`, `hurt` dans `AI_DIFF`). `facile` ne sert qu'à la leçon 6. En ligne et à 4 équipes sur le même écran, les bots jouent en Intermédiaire : le contexte isolé du serveur est bien plus lent.

## Interfaces et animations

- Accueil : sélection Local/IA/En ligne, accessibilité droitier/gaucher, difficulté (30 s débutant ou 15 s expert), versions de roster, aperçu des cartes et fiches champion.
- Plateau : uniquement en 3D (le plateau 2D a été retiré ; dernière version avec lui : commit `20d7859`). Sélection, trajet, zones, équipes, journal, annulation, plein écran, chronomètre, éditeur et import/export JSON des cartes.
- Bibliothèque : recherche et filtre de rôle, construction libre ou draft.
- Dialogue en ligne : création/rejoindre un code de 5 caractères, liste des salons ouverts, partie rapide, lien d'invitation, joueurs présents, remplissage IA et démarrage par le meneur.
- `renderBoard()` ne dessine rien : c'est le point unique de rafraîchissement. Il émet `luxeria:state` et diffuse l'état en ligne. `app.js` émet aussi `luxeria:anim` ; en ligne, le serveur joint les animations à l'état. `luxeria:online` signale l'état de la liaison et `luxeria:sent` une action envoyée. Ne jamais faire dépendre une règle de la fin d'une animation.

### Téléphone

Demande de l'utilisateur : l'interface suit l'appareil toute seule (ni option, ni bouton, ni « mode »), et celle de l'ordinateur reste telle quelle. `device.js` décide : pas de doigt → `pc` ; petit côté d'écran d'au moins 600 px → `tablet` (interface d'ordinateur) ; « version pour ordinateur » demandée → `pc` ; sinon `phone`. Il recommence quand l'écran change (téléphone pliant) et émet `luxeria:device`. Ne jamais tester la largeur de la fenêtre pour cela : une petite fenêtre d'ordinateur garde l'interface d'ordinateur.

- Tout style propre au téléphone va dans `phone.css`, chaque règle commençant par `.phone` (un test le vérifie) ; les règles « petit écran » des autres feuilles servent aux petites fenêtres d'ordinateur. Dans la page : `.p-only` (téléphone), `.t-only` (doigt), `.m-only` (souris). Dans le code : `LuxDevice.phone`.
- Debout et couché sont deux dispositions complètes : onglets en bas ou sur le côté, actions sous les pouces, 44 px au moins à toucher, aucun texte utile sous 12 px, marges `--sat`/`--sar`/`--sab`/`--sal` pour les encoches, `100dvh`. Penser aussi au mode gaucher couché et aux écrans de 320 px.
- `phone.js` déplace quelques éléments (en-têtes de page, icônes) et les remet en place si l'appareil change ; il ne possède ni règle ni état de partie.
- Partie : barre d'équipes en haut, plateau, puis plateau de commandes de hauteur constante. Sans champion choisi il montre les siens (`squad()`), sinon la fiche et les actions ; un seul bouton ☰ (Partie, Journal, Aide) et un bouton de caméra. `LuxHud.safe()` a une branche téléphone ; `frameZone()` rapproche la caméra des cases utiles (`play.area()`), sauf si le joueur l'a bougée. Couché, la vue de dessus couche aussi le plateau (`topTheta()`).
- Doigt : `touchPick()` (`play3d.js`) choisit le champion touché plutôt que la case qu'il cache, et tolère 9 px à côté d'une case utile ; l'appui long (340 ms) montre trajet et dégâts sans jouer.

### Vue 3D

`game3d.js` est une projection de l'état : elle lit `state` et `GAME`, et `play3d.js` transfère les choix au moteur via `cellClick` / `handleTokenClick`.

Interface : `hud3d.js` ne réécrit un panneau que si son contenu change (`put`). Toute disponibilité vient de `app.js` : `abilityStatus`, `swapStatus`, `previewDamage`, `previewPath`. Une règle modifiée (dégâts, conditions d'une capacité, cible) doit l'être aussi dans ces fonctions et dans `pendingZones` (`play3d.js`). Un bouton se déclare avec `data-act="…"` et une entrée de `ACT` ; un test le vérifie. Les refus passent par `alert()` : affiché en message non bloquant sur le plateau, et renvoyé au joueur en ligne (`notice`). Ne jamais appeler `cellClick` sur un allié à portée d'attaque : la règle le frapperait ; `play3d.js` passe par `handleTokenClick`. Pour poser un champion, la seule condition est `canPlaceSpawn()` : un bot attend sans limite le remplaçant du joueur, même pendant son propre tour, donc la vue ne doit jamais refuser ce clic.

Caméra : `LuxView.set("tactical" | "close" | "first" | "top" | "recenter")`. Toute commande manuelle suspend le cadrage assisté. La hauteur des yeux est lue sur l'os de la tête ; une fiole utilise une hauteur équivalente. Le cadrage tactique calcule la distance qui montre tout le plateau hors de l'interface (`LuxHud.safe()`).

Three.js est `three.min.js` ; `vendor/boot.js` y ajoute `GLTFLoader` et `MeshoptDecoder`, servis localement. Un modèle est redemandé deux fois avant de laisser place à une fiole.

Fluidité : `govern()` (`game3d.js`) mesure les images et ajuste par paliers (`STEPS`) la résolution, la cadence des ombres et le flou ; le joueur peut le couper (`luxeriaQuality`). De loin, un héros est dessiné avec le quart de ses triangles (`syncLod`, calculé au chargement par `vendor/meshopt_simplifier.js`) ; le modèle complet revient dès qu'il occupe un cinquième de l'écran. `prepare()` garde les programmes graphiques en vie et précompile la passe de flou : sans cela, la première cinématique saccade.

Plateau : `buildStatic` (`game3d.js`) lit `state`/`GAME` et décrit chaque case à `LuxBoard` (`board3d.js`), qui la dessine. `THEMES` et `BY_MAP` fixent l'ambiance des cartes ; une carte personnelle en reçoit une d'après son identifiant. Le décor n'est reconstruit que si `computeStaticSig` change : y ajouter toute nouvelle donnée affichée. Garder le sol à y = 0,10, des cases de 1 unité, les couleurs de code (feu orange, soin vert, vitesse bleue, vide violet) et des lampes en nombre fixe. `blockers` contient les volumes simples que la caméra des cinématiques contourne.

Modèles GLB présents : ABYSS, A.D., ARK, BETTA, BRAUT, CALIX, CAZOU, DICRUM, FAKIE, GUARD, JAY, KOGA, MOM'S, PRINCE, RANIUM, RAPIDO, SCRAB, SE7EN, VINI et XIXZ. Les vingt champions ne sont réunis que dans la version V1.X (`v1x`) : le filtre de `app.js` vaut pour tous les écrans. Leur correspondance est `MODEL_MAP` dans `game3d.js`; incrémenter `MODEL_VERSION` seulement lors du remplacement volontaire de modèles afin d'invalider le cache. Trois familles de fichiers : `*-tripo.glb` (sources haute définition, jamais chargées en jeu), `*-light.glb` (allégés, animés par une simple enveloppe) et `*-rig.glb` (articulés, animés par `anim3d.js`).

Repeindre un héros (`tools/rig/`, le modèle reste le même) : `node brut.mjs <id>` lit la source, `node visages.mjs <dossier> [id]` dessine yeux et visage, `python repeindre.py <id> <dossier>` nettoie la surface (`surface.py` ; `bras.py` détache bras et tresses soudés), l'allège à 25 000 triangles et repose la peinture d'origine en 2048 (`peinture.py` : matières, couleurs d'équipe, bavures à effacer), puis `node rig.mjs <id> <dossier>` pose le squelette. Python : numpy, scipy, numba, xatlas, meshoptimizer, embreex, pillow. La texture de base porte dans son alpha la part de couleur d'équipe (1 = garde sa couleur, 0,5 = prend celle de l'équipe) ; la seconde image porte le ton de cette part (luminance) et la rugosité (écart du bleu ; sous 0,3 : lumière propre des yeux). `heroMaterial` (`anim3d.js`) ne sait lire que ce format. Ne jamais lisser les formes ni remplacer la peinture par des aplats. Sur téléphone, `fit()` ramène les textures à 1024. Puis refaire les portraits : `node portraits.mjs`, jeu lancé ; l'ordre de `FACES` est le même dans `draft.js`, `showcase.js` et `portraits.mjs`, et la largeur de la bande est écrite dans `draft.css`.

Sculpter un héros depuis sa planche (ARK, BETTA, CALIX, DICRUM, FAKIE, GUARD, MOM'S, RANIUM, RAPIDO, SE7EN ; demande de l'utilisateur : fidèle à la planche, le visage d'abord) : `python <id>.py <dossier> <planche.png> <planche agrandie ×4.png>` taille le héros en volumes exacts, un par os et par matière, aux cotes relevées sur les quatre vues, puis le peint. `facettes.py` (`Atelier`) donne cailloux, coques et blocs, l'atlas, la peinture facette par facette avec les teintes prélevées sur la planche (`Planche.teintes`), les ombres et les poids. `pieces.py` ajoute vêtements, étoffes, mèches et rubans, et surtout `Vues` et `projection` : la peinture de la planche est reposée sur le modèle, matière par matière, là où une vue montre bien la même forme (`filtre`, `decale`, `sauf` et `clair` l'écartent ailleurs ; sinon elle bave). Ordre : `node visages.mjs <dossier> <id>` (yeux tracés dans `regards.mjs`), le fichier du héros, `node yeux.mjs <dossier> <id>` (yeux mobiles), pour SE7EN `node emoji.mjs <dossier>` (huit visages, `material.extras.visages`, choisis par `u.uFace`), puis `node assembler.mjs <id> <dossier>` écrit le GLB au même format que `rig.mjs`. Unités : hauteur 1, regard +z, main gauche +x, pose en T, rotations de repos nulles. Python en plus : manifold3d, opencv, scipy, numba, xatlas, embreex. MOM'S (`moms.py`) montre la méthode à reprendre pour tout nouveau héros (retour de l'utilisateur : la planche projetée partout faisait « brouillon ») : seule la peau du visage reprend la peinture de la planche (planche en perspective `Vues.oeil`, une pose par vue `GARDES`, repères `champ`) ; le reste est peint facette par facette aux teintes de la planche (`vif`), sur des volumes bien taillés (`galet` : bloc coupé par des plans ; `chair` : bras, jambes et buste d'une seule peau ; `froisse` : étoffe). `montre` colore chaque surface selon la vue qui l'a peinte ; `RAYONS=56` donne un brouillon rapide. Les planches ne sont pas dans le dépôt. Vérifier toujours à côté de la planche, puis bras baissés, course et capacité.

Yeux animés : `node yeux.mjs <dossier> <id>` dessine une planche (blanc, iris, reflets, paupière, cils ; `EYES` décrit chaque héros : `lueur` pour un œil lumineux, `fente` pour une pupille fendue, `plisse` pour des yeux fermés) que `rig.mjs` range dans l'emplacement « émission » du GLB, son cadre dans `material.extras.yeux`. `EYE_GLSL` (`anim3d.js`) la pose sur le visage et `live()` règle regard et clignements selon l'animation (`LIDS`) ; `syncLod` la coupe de loin. Un héros sans planche garde ses yeux peints, sans coût.

Tailles des héros (demande de l'utilisateur) : `height: tall(mètres)` dans `heroes3d.js`, seule source pour les parties, les menus et les figurines. BRAUT 2,05 ; ABYSS et XIXZ 2 ; KOGA 1,91 ; A.D. 1,78 ; VINI 1,60 ; PRINCE 1,57 ; CAZOU et SCRAB 1,50 ; JAY 1,40. Les dix de V1 et V1.X, réglés d'après leurs planches et pas encore choisis par l'utilisateur : GUARD 2,02 ; ARK 1,99 ; CALIX et SE7EN 1,90 ; DICRUM 1,76 ; MOM'S 1,74 ; RAPIDO 1,70 ; BETTA 1,67 ; FAKIE 1,65 ; RANIUM 1,48. `tall` adoucit les écarts. Après un changement : ajuster `stride` dans la même proportion et refaire les figurines.

Animer un nouveau héros : 1) `node profile.mjs <id> vue.png` puis placer ses articulations dans `tools/rig/heroes.mjs` ; 2) le peindre comme ci-dessus, `node rig.mjs` compris ; 3) `LuxAnim.define("<id>", …)` dans `heroes3d.js` ; 4) `<id>-rig.glb` dans `MODEL_MAP` et `MODEL_VERSION` + 1 ; 5) ses fonctions `attack` et `special` (même fichier) choisissent l'animation, la caméra et les effets de `KIT` (`game3d.js`), et appellent `k.land(a)` à l'instant de l'impact ; `aimed: true` si la capacité demande de choisir une cible. `reflect` décrit une riposte (VINI). `drain` retarde l'affichage du soin reçu en attaquant jusqu'à `k.absorb(m)`, et `legacy` joue une capacité à l'élimination, en révélant la case laissée avec `k.reveal(m)` (KOGA). `defeat` ajoute des effets à la chute. Un soin lancé sur une cible (A.D.) suit la même attente que les coups : `a.gentle = true` évite la réaction de choc, `a.wait.healed` dit si des PV ont été rendus. `k.hold(m, …)` affiche l'objet tenu en main. `carries: true` (CAZOU) garde la cible déplacée sur sa case de départ jusqu'à ce que `k.puppet` l'emporte ; `cine.follow` donne alors un plan large qui suit la cible. Un modèle aux bras le long du corps se redresse avec `hang` dans `tools/rig/heroes.mjs` ; `locks.rest` libère les tresses posées sur les épaules. `shell: true` (ABYSS) affiche une carapace de cristal qui suit `buffs.abyss` (`syncArmor`) : elle ne décide rien, éclate quand la règle l'a consommée, et le héros joue alors `block` au lieu de `hit`. `cine.tall` recule et surélève la caméra pour un grand gabarit. `cine.duo: [t2, t3]` (MOM'S) filme trois plans : le visage de qui donne, les deux de profil, puis qui reçoit, du côté le plus dégagé. Une capacité sans `luxAnim("special", …)` dans `app.js` ne joue ni geste ni cinématique (oubli de MOM'S) : un test lance les vingt pour le vérifier. `borrowLamp` prête une lampe de la carte à un effet, `lids` joue les paupières d'un geste. Dans `heroes.mjs`, `peg` fait une jambe de bois sans cheville, `locks`/`antenna`/`extra` ajoutent tresses, antennes et leurs os. La pluie de PRINCE (`syncRain`) suit `state.healingBlocked` : elle ne décide rien et ne cesse qu'une fois l'élimination vue. `axe` (PRINCE) dit quand sa guitare est visible et comment il la tient. Le modèle de la guitare est `LuxAnim.guitar` (`heroes3d.js`), commun à la partie, aux menus et aux figurines ; dans les menus il la garde toujours en main (animation `solo`). `field: true` (XIXZ) affiche le champ 3×3 de Pacif (`syncField`), qui suit ses pas ; quand la règle amortit un coup, `app.js` émet `guarded` (affichage seulement) et XIXZ joue `guard`. Le jardin de JAY (`syncGarden`) lit `jayAura`/`jayAuraTurns` : il montre la zone de soin réelle et ne décide rien. Pour une robe ou une cape : `skirt` dans `tools/rig/heroes.mjs` crée les os, `cloth` dans `heroes3d.js` règle leurs ressorts. `push(cuisse, genou, écart)` donne l'ouverture d'un pan, `inward` (degrés) lui interdit de rentrer dans le corps, `arch` l'écarte quand le dos se cambre. `foulee(p, u)` fait suivre le tibia au pied levé des dix héros sculptés. Un héros animé rejoue les événements en file : les PV, la réaction et la chute de la cible attendent l'impact visible, mais la règle, elle, est déjà résolue.

Couleurs : passer par `lin()` ou `std()`. Three r149 prend les codes hexadécimaux pour des valeurs linéaires et les délave.

Démarrage : il n'y a pas d'écran d'introduction. `bootHome()` (`app.js`) ouvre l'accueil derrière l'écran de chargement (`#home-screen.booting`, inerte) et ne le découvre que quand la page, la police, le décor et le champion (`LuxMenu.ready`) sont prêts, 15 s au plus.

Menu principal : `setHomeMenu(0|1|2)` affiche Terrains, Accueil ou Champions et pose `.on-main` ; il pose aussi `data-menu-at` (onglet choisi, pastille glissante) et `data-go` (sens du mouvement), lus par `menu.css` ; `setGameMode()` choisit local, IA ou en ligne. Dans `menu.css`, les tailles s'écrivent en `--u` (maquette 1920 × 1080) et `--s` suit l'image `menu-bg.webp` : `FRAME_H`, `FEET` et `PX` de `menu3d.js` doivent rester accordés à `.menu-stage` pour que le héros tienne sur le podium. L'accueil montre le champion préféré. Les formes ne sont pas dans l'image (fond et podium seuls) : `menufx.js` les dessine en coordonnées 1920 × 1080, calées par `.fx-frame`, et passe derrière le contour `PODIUM`. Le menu Champions (`.on-champs`, `.show-open`) est un carrousel : `fit()` (`showcase.js`) mesure la place libre entre la fiche et le deck et y pose le héros (`--pod`, `--hs`, `--spot`). Nouveau héros 3D : prendre ses figurines (`node tools/figurines/studio.mjs`) et lui ajouter une entrée dans `TINT`, `SCENES` et `AIR` (`worlds.js`) ; un test le vérifie. À refaire aussi quand ses textures changent. Le jeu n'a aucun son pour l'instant (retirés à la demande de l'utilisateur, qui s'en occupera). Un seul rendu 3D (`follow()`) sert aux deux et s'arrête ailleurs. Accès par `LuxMenu.view(id)`. Fluidité du menu Champions : `menu3d.js` garde les héros déjà vus (`kept`) au lieu de les détruire, `worlds.js` garde ses décors et n'utilise pas de filtre de flou, les cases n'ont ni filtre ni mouvement lié à la souris ; ne pas réintroduire ces effets sans mesurer. Tout héros défini par `LuxAnim.define` peut devenir le préféré. Les versions de couleur (`SKINS` dans `anim3d.js` : `or`, `magenta`, `violet`) repeignent la matière du même modèle, sans GLB en plus : `LuxAnim.create(THREE, scène, id, skin)` ou `actor.setSkin(skin)`. Seules les parties désignées par `eq` dans `peinture.py` changent : peau, yeux, blancs et métaux gardent leurs couleurs. Le préféré est gardé dans `luxeriaMenuHero` et `luxeriaMenuSkin`. En partie, `TEAM_SKIN` (`game3d.js`) habille A en or et B en violet (`magenta` ne sert qu'au menu Champions). Couleurs d'équipe : A or, B violet `#9b55ff` (jamais rose), C vert, D bleu, à garder identiques dans `TEAM_COLORS` (`app.js`), `COL` (`game3d.js`), `TEAM` (`hud3d.js`) et `--team-*` (`style.css`). Vérifier les formats PC, téléphone couché, téléphone debout et le mode gaucher.

Menu Terrains (`.on-monde`, choix de l'utilisateur) : un continent peint, un lieu emblématique par terrain, une plongée dans les nuages, puis l'analyse. Il ne sert qu'à analyser : aucun bouton pour jouer ou choisir (le terrain se choisit au lancement d'une partie). Seuls les quatre terrains officiels y sont (`LIEUX`, `terrains.js`) ; ceux des joueurs s'ouvrent par « Mes créations ». Continent : `node tools/monde/studio.mjs`, puis recopier les repères affichés dans `IMAGES` ; `paint()` y pose moulin, drapeaux, feux et nuages. L'analyse emprunte `LuxMenu.renderer` et dessine avec `LuxBoard` ; `close()` rend ses réglages. `LuxMenu.ensure()` démarre la 3D à la demande ; si elle manque, `showPhoto()` montre `terrain-<lieu>.webp` (cases touchables, caméra décrite par `PHOTO`) et la redemande quelques fois. Refaire ces photos (`node tools/monde/photos.mjs`, jeu lancé) si une carte officielle, son décor ou `PHOTO` change. Les nombres viennent de la carte (`facts`), mais les phrases et `conseils` (V0.1 seulement) sont écrits à la main : les relire si une carte officielle ou une règle de case change.

Draft : `renderBuildBanner()` appelle `LuxDraft.render()`, seul rafraîchissement de l'écran, ouvert tant que `buildMode.draft` existe. Toute disponibilité vient de `draftStatus()` (`app.js`) et un choix passe par `pickForBuild()`. Le rendu 3D du menu (`menu3d.js`) se déplace dans `#draft-stage` et montre `LuxDraft.shown`. Les visages sont dans `portraits.png`, `portraits-or.png` et `portraits-violet.png` (192 px chacun, ordre de `FACES`) : à refaire quand un héros reçoit un modèle 3D. Titulaires (`#starter-dialog`, styles dans `draft.css`) : `showStarterTeams()` crée les cartes en local comme en ligne ; `.picked` et `data-id` portent le choix, lu par `starterPicks()`.

Menu Champions sur petit écran : `LuxShowcase.side("sheet" | "deck")` choisit le panneau visible (`.on-deck`), les deux occupant la même place ; la condition d'écran est la même dans `showcase.css` et `decks.css`.

Mes decks : `luxeriaDecks` garde par mode `team` et, en Objectif, `starters`. Les règles sont dans `app.js` (`loadDecks`, `deckStatus`, `changeDeck`, `savedDeck`) ; `decks.js` affiche, dans le menu Champions. `DECK_CHAMPIONS` (`app.js`) liste les seuls champions admis, ceux qui ont un modèle 3D (demande de l'utilisateur) : y ajouter tout nouveau héros 3D. « Mon deck » passe par `withDeck()` (un deck incomplet s'ouvre d'abord) puis `startWithDeck()` ; `presetStarters()` coche les titulaires. En ligne, le bouton est dans le bandeau de composition et le serveur contrôle l'équipe reçue.

Soins : l'événement `heal` porte `by` (origine affichée sous le « +1 »), car JAY, BETTA et les cases soin rendent tous 1 PV. Le liseré de l'aura de JAY prend la couleur de son équipe.

Versus : toute partie locale commence par `presentMatch()` (`app.js`), qui montre `LuxVersus` puis appelle `startGame()` ; ne pas appeler `startGame()` directement. En ligne, `server/host.js` a une phase `versus` (message `versus`, réponse `ready`, 20 s au plus, équipes de l'IA prêtes d'office). Les figurines `-or` et `-violet` y servent aux équipes A et B ; C et D gardent les couleurs d'origine. Champions vivants (demande de l'utilisateur, « sans faire laguer ») : `film()` (`versus.js`) remplace la photo par une boucle animée, `*-repos.webp`, puis `*-joie.webp` quand l'équipe est prête ; elles sont filmées sur les vrais modèles par `tools/figurines/film.html` (champions de la V0.1). Pas de 3D en direct ici : essayée, elle gelait l'écran jusqu'à 1,8 s. À refilmer quand un modèle, sa taille ou ses animations changent.

Apprendre à jouer : `LESSONS` (`tuto.js`) décrit chaque leçon (`set` pose la scène, `steps` donne le texte, le geste attendu et `until`). Les règles restent celles d’`app.js` : `guard()` refuse seulement les gestes non demandés. `tutorial` (`app.js`) coupe sauvegarde, statistiques, chronomètre et écran de victoire ; `leave()` rend la partie du joueur. Progression dans `luxeriaTuto` (`seen`, `done`) ; `done` à 6 débloque la photo « Guide » (`guidePhotoWon`). Leçon 6 (demandes de l’utilisateur) : seulement des champions vus dans les leçons (BRAUT, SCRAB et PRINCE côté joueur), objectif affaibli (8 PV) mais à sa vraie place, deux adversaires (XIXZ, KOGA), départ du milieu de la carte pour rester courte (4 manches en médiane entre IA, 8 avant), coup de pouce à la manche 5 ; perdue, elle recommence. Elle montre d’abord les deux façons de gagner (`ask`), qui restent affichées (`#tuto-goal`), puis `advise()` conseille chaque geste, fin du tour comprise, d’après le champion choisi par le joueur (demande de l’utilisateur : des joueurs ne savaient pas quoi faire) ; après la manche 2, le repère n’apparaît que si le joueur hésite. Le nom du champion est écrit sous le repère. D’un trait (demande de l’utilisateur) : `onward()` enchaîne les leçons après le temps de lire, sans écran de titre ; `NEXT` charge d’avance les héros suivants ; `enter()` démarre, propose de reprendre, ou montre la liste une fois tout réussi. Le bouton « Apprendre à jouer » est à l’accueil jusqu’à la sixième leçon réussie, puis dans les Réglages (`entries`). Leçons : seulement des champions de la V0.1 (un test le vérifie). Affichage allégé (demande de l’utilisateur) : `data-tuto` sur `body` dit à `tuto.css` ce que la leçon montre (1 plateau seul, 2 attaque et PV, 3 capacité, 4 tour, 5 objectifs sans la capacité, 6 tout) ; `calm()` retire feu et cases spéciales de la carte en mémoire jusqu’à la leçon 6 et les rend en sortant. Le guide parle clairement, sans blagues (demande de l’utilisateur : l’humour embrouillait les joueurs) : une consigne par phrase, avec le nom du champion ou du bouton. Le guide est une fiole (`#guide-bottle`, `index.html`) en attendant le robot à créer avec l’utilisateur. Pas de badge.

Mode Histoire (décidé avec l'utilisateur) : 4 chapitres de 3 combats (`FIGHTS`, `story.js`), même route pour l'équipe Artiste (PRINCE, KOGA, VINI ; la paix) et l'équipe Bestiale (BRAUT, ABYSS, JAY ; la bagarre), textes et adversaires propres à chacune. Rampage ; puis 4 équipes, Rampage, 4 équipes ; puis trois Objectif ; puis un tournoi dans les trois modes. À la fin des chapitres 1 à 3, une recrue parmi deux vaincus, d'une classe manquante (`choices`) ; elle ne se bat plus contre le joueur (`stand` met l'autre champion de sa classe, `{koga}` et `{chef}` dans les textes suivent). Seulement les 10 champions de la V0.1 (`CAST`). Défaite : on recommence le combat, rien n'est perdu. Textes courts, clairs et sans blagues. `startStory()` (`app.js`) lance le combat et pose `state.story` (`side`, `fight`, `hard`, `plus`, `mods`, `names`, puis `walls`, `rev`, `next`) ; toute autre partie l'efface dans `presentMatch()`. `storyRound()` joue les mods du seul combat 3 (`STORY_MODS` : pluie de feu, grand échange, murs mouvants), annoncés une manche avant. PV maximum : toujours `hpMax(pion)`, jamais `charById(…).hp` (la finale et le mode difficile donnent +1 PV aux adversaires). Murs : toujours `mapWalls()`. Niveau `extreme` : `aiDeepPlan`, qui prolonge les meilleurs coups du Confirmé ; réglé à environ 70 % de victoires contre lui (`AI_DEEP`), remesurer avant d'y toucher ; à 4 équipes le mode difficile garde le Confirmé, avec +1 PV. `LuxStory.ended()` compte le résultat une seule fois. Récompenses : photo de profil par équipe, mode difficile, page secrète quand les deux équipes ont fini, titre sous le nom (« Merci Luxeria » à la première histoire finie, « Trop facile » à la deuxième).

Reprise d'une partie locale : `startGame()` note dans `state.session` qui joue (IA, humains, niveau, numéros des bots) ; `canResumeGame()` montre « Reprendre la partie » à l'accueil et `resumeGame()` rétablit tout. Un choix en suspens (case de KOGA, remplaçant, cible) est écrit par `save()` dans `waiting` et redemandé à la reprise.

Capacités sans cible : `abilityObstacle()` (`app.js`) refuse SCRAB, CAZOU et A.D. avant toute dépense, dans `abilityStatus` comme dans `useAbility`. Renoncer à viser (`dropAbility`, liste `REFUNDED`) rend le tour, les PV et la recharge. CAZOU ne peut pas se tuer en lançant la sienne.

Noms : `teamIdentity(équipe)` (`app.js`) est la seule source (pseudo en ligne ; sur le même écran l'hôte puis « Invité » ; « Bot 1 » à « Bot 10 »), `teamLabel` y ajoute la lettre. Les numéros viennent de `numberBots` en local et de `server/rooms.js` (`botNumbers`) en ligne.

Victoire : `renderBoard()` appelle `LuxVictory.show(matchSummary())` quand `state.winner` existe, `LuxVictory.close()` sinon. `game3d.js` joue la cinématique (`startFinale` : `blow`, `fall`, `fly`, `hero`, `team`, `rest`) sur une scène posée au-dessus des murs, avec toute l'équipe gagnante, et rend le décor à la fin (`endFinale`). Une partie déjà finie au chargement, le mouvement réduit ou les cinématiques coupées montrent directement le bilan. Même écran pour tous, sans « Défaite ». `state.score` (`tally`, clé `équipe:champion`, `d` dégâts, `h` soins, `k` éliminations) ne sert qu'à ce bilan : nouvelle capacité qui soigne → passer le soigneur à `healToken` ; coup sur un objectif → `strikeObjective`.

L'ancien accueil 3D (`home3d.js`, bouton « Mode 3D ») a été retiré à la demande de l'utilisateur ; dernière version avec lui : commit `c1d2a0f`. Ne pas réintroduire les anciens identifiants `home-play`, `home-online`, `home-create` ou `home-maps`.

## Multijoueur et serveur

- **Le serveur est l'arbitre.** Chaque partie exécute `app.js` côté serveur, dans son propre contexte. Un navigateur n'envoie que des intentions (case choisie, attaque, capacité, fin de tour…) ; `server/host.js` vérifie l'équipe, le tour et la forme du message, applique la règle, puis diffuse l'état et les animations. Modifier l'état depuis la console n'a donc aucun effet.
- Les règles restent écrites une seule fois, dans `app.js`. Il doit pouvoir s'exécuter sans vrai DOM : une nouvelle API du navigateur utilisée par une règle se déclare dans `server/dom.js`. Après une modification de `app.js`, `data.js` ou `maps.js`, redémarrer le serveur.
- Le serveur tient aussi le chronomètre et joue les IA. Les fonctions de jeu du client sont remplacées en ligne par un envoi (`onlineRelay`) : toute nouvelle action de joueur doit y passer **et** être contrôlée dans `server/host.js`.
- Un choix demandé pendant la résolution (case de KOGA, montant de MOM'S…) passe par `askChoicePrompt` / `lanAskTarget` avec l'équipe concernée ; il expire et se résout seul si le joueur ne répond pas, pour ne jamais bloquer la partie.
- Reprise : chaque place a un jeton, gardé par le navigateur (`luxeriaOnlineSession`). Une coupure, un rechargement ou un changement de réseau rend la même place. Après 60 s d'absence en partie, l'IA joue à la place du joueur jusqu'à son retour ; un salon vide est supprimé après 4 minutes.
- Les salons sont en mémoire : un redémarrage du serveur (donc chaque publication) interrompt les parties en cours.
- `server/static.js` n'autorise que les extensions et fichiers connus. Dans `index.html`, `?v=…` est remplacé par l'empreinte du fichier : inutile de changer les numéros à la main. Les GLB gardent `MODEL_VERSION`.
- Variables facultatives : `LUX_GAME_GRACE` (délai d'absence) et `LUX_SPEED` (accélère le temps, tests seulement).
- Aucun secret, clé API, base de données ou compte payant n'est nécessaire. Ne jamais ajouter de secret dans le dépôt ; `.env` est ignoré.

## Procédure sûre pour une modification

1. Lire les fonctions existantes et identifier le point d'entrée de règle unique.
2. Modifier le minimum de fichiers : règles dans `app.js`, données dans `data.js`/`maps.js`, rendu dans les vues, jamais l'inverse.
3. Si la donnée est persistante ou synchronisée, traiter valeur par défaut, anciennes sauvegardes, snapshot en ligne, IA et vue 3D.
4. Ajouter ou adapter un test structurel si le contrat est vérifiable sans navigateur ; compléter la checklist manuelle de `docs/TESTING.md` si nécessaire.
5. Exécuter `npm test`, puis faire les scénarios manuels concernés. Tester à deux sessions séparées tout changement en ligne.

### Checklist spécialisée

| Changement | Points obligatoires |
| --- | --- |
| Champion | `data.js`, versions du roster, validations dans `useAbility`/`resolvePendingOnCell`, cooldowns, dégâts/soins, IA, fiches, effets, mapping/animation 3D éventuel, test de roster. |
| Règle de combat | État, annulation, tours, élimination, journal, IA, synchronisation en ligne, aperçus (`previewDamage`, `abilityStatus`, `pendingZones`). |
| Carte | Dimensions, tuiles, murs, zones de départ, objectifs, compatibilité de mode, aperçu/éditeur, snapshot en ligne et rendu 3D. |
| Interface | IDs utilisés par les scripts, navigation droitier/gaucher, clavier, mobile, mode plein écran et la vue 3D si l'action y est exposée. |
| Serveur/protocole | Validation côté serveur, `npm run test:online`, deux navigateurs réels, reconnexion/départ et aucun fichier sensible servi. |

## Interdits pour éviter les régressions

- Ne pas déplacer de règles vers `game3d.js`, `play3d.js` ou `hud3d.js`, ni ajouter une seconde vérité de l'état.
- Ne pas modifier les cartes officielles avec `localStorage` ; garder le contenu livré identique pour tous.
- Ne pas supprimer les protections de ligne de vue, d'activation, de réserve, de zones de GUARD ou de rôle unique pour contourner un cas particulier.
- Ne pas exposer `server.js`, `server/`, `package*.json`, `.env`, `node_modules` ou un fichier hors liste par le serveur statique.
- Ne pas changer les tailles autorisées des salons (2 pour Objectif/Rampage, 4 pour Quad) uniquement dans le client ou uniquement dans le serveur.
- Ne pas changer les versions de Three.js et de `vendor/` sans vérifier le chargement des GLB dans un navigateur réel.
- `app.js` et les tests sont la référence des règles : ne jamais corriger une règle dans la vue ou l'interface.

Consulter `docs/TESTING.md` pour les scénarios manuels de non-régression.
