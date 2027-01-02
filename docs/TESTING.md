# Vérification de Luxeria

## Avant chaque changement

```bash
npm ci
npm test
npm start
```

Ouvrir `http://localhost:3000` dans un navigateur Chromium récent. Les tests automatiques vérifient la syntaxe, les données essentielles, l'ordre de chargement, les ressources GLB et la configuration. `tests/online.test.js` démarre le vrai serveur et joue des parties complètes en WebSocket (Objectif, Rampage, 4 joueurs), avec triche, coupures et reprises. Ils ne remplacent pas la vérification visuelle et interactive ci-dessous.

## Parcours manuel minimal

1. Accueil : changer Local/IA/En ligne, version V0.1 (V1 et V1.X refusées sans le code, demandées à nouveau après un retour en V0.1), difficulté et côté droitier/gaucher ; recharger la page et vérifier la persistance attendue.
2. Terrains : ouvrir Vallée, Royaume, Forêt et Arène ; vérifier l'aperçu, les zones de départ et les cases spéciales. Créer puis exporter/importer une carte utilisateur sans altérer une carte officielle.
3. Objectif : créer deux équipes de 5 classes distinctes, choisir trois titulaires, placer objectifs et champions, se déplacer, attaquer, annuler, remplacer un champion tombé et terminer un tour.
4. Rampage : vérifier l'absence de réserve/objectifs, l'élimination d'équipe et le premier palier de feu.
5. 4 Joueurs : vérifier les équipes A/B/C/D, les deux activations, le saut d'une équipe éliminée, le soin de cohésion et le feu carré.
6. Capacités : vérifier au moins une capacité à cible, une à effet différé, une à soin et une passive ; contrôler cooldown, journal, dégâts/soins, élimination et undo.
7. Plateau : sélectionner, se déplacer, attaquer, utiliser une capacité ; passer par les vues tactique, proche, « Ses yeux » et dessus, puis revenir.
8. En ligne : dans deux profils de navigateur distincts, créer/rejoindre un salon Objectif ; vérifier A/B, la composition, le draft ou l'aléatoire, le placement, une action distante et le départ d'un joueur. Chaque joueur voit le pseudo et la photo des autres dans le salon, puis les pseudos pendant la partie (tour, colonnes, victoire). Pour le mode Quad, répéter avec quatre profils ou compléter les places par IA.

9. Boutique : ouvrir les cinq rayons et un article de chacun ; sans cristaux, le bouton dit ce qui manque. Avec `localStorage.luxeriaShop = '{"crystals":1200,"owned":[]}'` puis un rechargement : acheter une couleur (« Voir en 3D » l'ouvre dans Champions), un cadre et un titre, les porter, et les retrouver sur la bannière de l'accueil. Échap revient aux rayons, puis à l'accueil. À refaire en 568×320 et en mode gaucher.

## Anomalies corrigées, à ne pas revoir

- Contre l'IA, « Annuler » juste après son tour rend la main au joueur ; après une capacité et des clics ratés, un seul « Annuler » rend tout.
- Objectif : deux champions tombés ensemble sont remplacés l'un après l'autre. Sans personne sur le terrain, ni Échap ni un bouton ne permet de refuser.
- Le chronomètre continue pendant une visée ; viser puis renoncer, ouvrir le menu ou reprendre la partie ne rend pas de temps.
- JOUER, l'histoire et « Mes créations » préviennent avant d'effacer une partie en cours ; Échap ferme la fenêtre et garde la partie.
- Nouveau terrain : choisir le mode, mettre un départ en vide, terminer : le message dit quelle équipe est bloquée et le terrain n'est plus proposé.
- Contre l'IA et en Histoire, ni boutons de PV ni blocage des soins dans ☰.
- En ligne : demander la revanche, puis faire partir l'adversaire ; la partie repart contre l'ordinateur.
- Qualité Ultra, Élevé et Équilibré : aucune ligne pointillée noire et blanche dans le ciel, autour du faisceau des objectifs ou des effets ; aucune bande horizontale sur le sol.
- Écran 4K, qualité Auto puis Ultra : image nette et fluide ; passer en plein écran et en sortir garde la même netteté.
- Petits téléphones (568×320, 667×375) : « Recharge 4 tours » entier dans la fiche d'un champion, « Champions » à l'intérieur de son bouton, pancartes des lieux qui ne se recouvrent pas.

## Quand une règle évolue

Vérifier explicitement les trois surfaces :

- interface (`hud3d.js`) : disponibilité, messages, dégâts annoncés ;
- plateau 3D, qui doit rendre le même `state` sans implémenter la règle ;
- partie en ligne, où le serveur applique l'action avec le même `app.js` puis diffuse l'état.

Ajouter un test sans navigateur si une convention de données, un ordre de chargement, une ressource ou une configuration serveur peut être vérifié automatiquement. Documenter les essais manuels additionnels dans ce fichier.

## Limites connues de la couverture automatisée

Les tests actuels ne pilotent pas de navigateur WebGL : les parcours 3D et les animations restent à valider à la main.

## Autres navigateurs

Chromium sans carte graphique cache certains défauts d'image : après un changement de shader, regarder aussi un combat en Ultra dans WebKit (le moteur de Safari) et dans Firefox.

Regardé le 1er janvier 2027 avec WebKitGTK 2.52.6 et Firefox 162, sous Linux, sans carte graphique, fenêtre d'ordinateur :

- dans les deux, en Mobile : accueil, Champions, carte des Terrains, Réglages, profil, salon en ligne, introduction de l'Histoire, menu des leçons, draft, avant-match, combat en Vallée avec un déplacement et une attaque à la souris, victoire, résultats ; les 42 sons se décodent (pas écoutés) ;
- dans les deux, en Ultra : Champions, combat en Vallée et capacité de BRAUT ; Royaume et Arène dans WebKit seulement, Forêt dans Firefox seulement ;
- capacité de BRAUT aussi en Élevé (Vallée, Firefox), Équilibré (Royaume, Firefox) et Performance (Forêt, WebKit) ;
- analyse du Royaume, Mes créations, éditeur d'un terrain neuf, placement du premier combat d'Histoire : WebKit en Élevé, Firefox en Équilibré.

Pas essayé : une partie entière ou une partie en ligne dans ces deux navigateurs, le toucher, un vrai iPhone, iPad ou Mac.

## En ligne, avec deux navigateurs

- Créer un salon, le rejoindre par code, par lien d'invitation (`?salon=CODE`), par la liste et par « Partie rapide » ; arrivées et départs visibles tout de suite.
- Jouer une partie jusqu'à la victoire, puis la revanche : même plateau, mêmes PV et mêmes animations des deux côtés.
- L'action demandée répond aussitôt (anneau blanc sur la case), même avec 200 ms de latence.
- Couper le réseau, recharger la page, fermer l'onglet puis rouvrir le jeu : le joueur reprend sa place ; l'adversaire voit l'absence, puis l'IA prend le relais.
- Modifier `state` depuis la console : rien ne change chez l'adversaire, et l'état du serveur revient.
- Fin de partie hors ligne : « Rejouer » relance le placement avec les mêmes équipes.

## Écran de victoire

- Contre l'IA, à deux sur le même écran, en Rampage et à 4 : ralenti sur le dernier coup, gros plan du champion du match, équipe réunie, puis bilan (pseudo, photo, dégâts, soins, éliminations, manches).
- « Passer », un toucher ou Échap mène au bilan ; « Rejouer » et « Menu principal » rendent un plateau normal.
- En ligne : le perdant voit le même écran ; « Revanche » prévient les autres.
- Match nul : pas d'équipe réunie, bilan sur le plateau. Mouvement réduit ou cinématiques coupées : bilan direct.
- Les bots portent un numéro de 1 à 10, le même pour tous les joueurs ; sur le même écran, l'hôte a son pseudo et l'autre s'appelle « Invité ».

## Écran de versus

- Cliquer pour de vrai sur chaque bouton « Prêt », à deux comme à quatre équipes : chacun répond et la partie commence.
- Il s'affiche avant chaque partie, revanche comprise : local, IA, en ligne, Objectif, Rampage et 4 équipes ; titulaires devant, réserve derrière, à la couleur de l'équipe.
- Même écran : un « Prêt » par équipe. Contre l'IA : l'ordinateur est prêt seul, le pseudo et la photo du joueur s'affichent. En ligne : chacun n'a que le sien, départ automatique après 20 s.
- Les champions bougent (repos), puis font la fête quand leur équipe est prête et que son camp s'éclaire ; sans réseau rapide, la photo respire en attendant. Mouvement réduit : photos fixes.
- Vedette (champion préféré s'il est titulaire) au milieu et plus grande ; classe sous chaque nom ; monde du combat en fond, celui choisi dans l'éditeur pour une carte de joueur.
- « Quitter » et Échap demandent confirmation. Un rechargement en ligne pendant le versus y ramène.
- Pseudo de 16 lettres, téléphone horizontal, animations réduites.
- Quatre équipes de quatre titulaires, à 667 × 375 et 568 × 320 : seize noms lisibles, aucun n'en cache un autre.

## Héros animés (vue 3D)

- BRAUT : attente, marche avec virage, course (4 cases ou plus), griffe, frappe chargée, capacité, coup reçu, victoire, défaite.
- BRAUT, frappe dévastatrice : elle se joue contre un champion (aussi après un déplacement, par l'IA et en ligne), pas contre un objectif. Il tremble et aspire des braises, bondit, laisse une traînée de feu, l'image se fige à l'impact, puis secousse, rochers et flammes. Vérifier une cible éliminée (pour KOGA, la question sur sa case n'apparaît qu'après l'impact), le Reflet de VINI, les cinématiques coupées et le mouvement réduit.
- La barre de PV et la chute de la cible doivent coïncider avec l'impact visible.
- Cinématique : un clic la passe ; elle est désactivée si le système demande moins d'animations.
- Annuler pendant un déplacement : le héros revient sur sa case et reprend sa posture d'attente.
- SCRAB : éclat de glace à distance, pointes au contact, attente du choix de la cible de Gel (et annulation), cinématique, prison de glace tant que la cible est gelée, puis dégel.
- VINI : robe souple (marche, pirouette), coup de talon, cinématique Reflet, miroirs présents tant que l'effet est actif. Attaquée : les miroirs éclatent, le rayon part, et les PV de l'attaquant baissent à son arrivée. Vérifier aussi une VINI tuée par le coup qu'elle renvoie.
- KOGA : tranche en boomerang à 2 cases, gantelet au contact, PV rendu à la bouchée ou au retour des gouttes (aucun si ses PV sont au maximum ou sous Purple Rain). À son élimination : choix entre quatre cases, dont « Case de vide », cinématique Saccage, case révélée au coup de poing ; la case vide doit être visible en 3D.
- JAY : rayon de l'œil à 2 cases, pirouette au contact. Aura de soin : le jardin fleurit sur le carré 5×5 (coupé aux bords), se replante après un déplacement, envoie une lueur aux alliés soignés au début de son tour et disparaît à la fin des 8 tours ou à sa mort.
- A.D. : fléchette à 2 ou 3 cases, piqûre au contact. Soin : seringue levée pendant le choix (rangée si on annule), PV de l'allié affichés à l'arrivée du sérum, simple bouffée grise si rien n'est soigné (PV au maximum ou Purple Rain) ; tester aussi sur A.D. en personne.
- CAZOU : glisse sans toucher le sol, fils au contact. Manipulation : 3 PV payés, fils tendus vers la cible choisie, puis main d'ombre qui l'emporte et la dépose sur la bonne case ; tester une case de feu, l'annulation avant et pendant le transport, un sacrifice mortel et une cible sans modèle animé.
- ABYSS : boite sur sa jambe de bois, vague au contact. Solidification : la carapace de cristal reste visible tant que la protection est active (déplacement et tours suivants compris), éclate au prochain dégât reçu et disparaît sans éclat si on annule ; la recharge (6) ne démarre qu'à ce moment ; tester aussi un dégât réduit à 0 et une attaque reçue pendant la cinématique.
- PRINCE : coup de guitare au contact, accord à distance. Purple Rain : la pluie violette tombe sur tout le plateau tant que les soins et les changements avec la réserve sont bloqués (sauvegarde rechargée et arène 15×15 comprises), s'arrête après la première élimination et disparaît si on annule ; vérifier qu'un soin est bien refusé pendant la pluie.
- XIXZ : bouclier écrasé au contact, lancé à distance. Pacif : le champ violet 3×3 suit ses déplacements et s'arrête au bord du plateau ; un allié attaqué dedans reçoit 1 dégât de moins et un bouclier apparaît, même si le dégât tombe à 0. Rien ne doit apparaître hors de la zone, pour le poison, le feu, ni quand XIXZ est lui-même touché.
- RAPIDO : à deux cases ou plus il chausse sa planche. Déferlement : deux passages distincts, un par attaque, chacun avec son impact et ses PV.
- GUARD : coup de bouclier au contact. Dôme de Verre : bouclier planté, il reste campé derrière tant que le dôme est actif, puis le remet au dos.
- RANIUM : double entaille, le rat reste sur son épaule. Empoisonnement : lame levée pendant le choix de la cible (rangée si on annule), nuage vert tant que la cible est empoisonnée.
- FAKIE : tir du tube à 3 cases. Permutation : tube en joue pendant le choix, puis les deux champions échangent leurs cases, sans rester invisibles.
- DICRUM : tir à 2 cases, fusil rendu au dos ensuite. Tir précis : genou à terre pendant le choix, une seule balle, exactement à 5 cases.
- SE7EN : coup de pied, mains dans les poches. Le Dé : la tête défile, s'arrête sur le visage du résultat et en prend la couleur ; 1 et 2 le blessent, 7 donne le jackpot.
- BETTA : bille lancée à 2 cases. Enchantement : bille offerte à l'allié choisi, soin visible au début de ses tours.
- CALIX : étincelle à 2 cases. Création : index levé pendant le choix de la case, qui apparaît sous sa main.
- ARK : fémur abattu au contact, onde à 2 cases. Mur : il pointe le côté survolé, puis le mur sort du sol du bon côté.
- Couper `/models/<id>-rig.glb` (outils du navigateur) : le champion reste visible, en fiole, et se joue normalement.

## Plateau 3D

- Ouvrir les quatre cartes officielles et une carte personnelle : ambiance, murs et cases doivent correspondre à l'aperçu de l'onglet Terrains.
- Vue de haut et phase de placement : cases posables, feu, soin, vitesse et vide restent identifiables.
- Clics : la case choisie est celle visée, dans les coins comme au centre.
- En partie : feu qui avance, case laissée par KOGA, murs d'ARK, caisses, dôme de GUARD et PV des objectifs se mettent à jour.
- Cinématiques : ni mur ni flamme ne doit masquer le héros.
- Changer plusieurs fois de carte : `__lux3d.stats()` doit rester stable (environ 80 appels de dessin avec quatre héros).

## Interface et caméras

- Clic sur un allié à portée : on change de champion, on ne le frappe jamais. Clic sur un ennemi hors de portée : sa fiche s'ouvre, l'activation n'est pas consommée.
- Dégâts annoncés (étiquette rouge et info-bulle) identiques aux dégâts infligés : frappe de BRAUT, Solidification, Pacif, Reflet.
- Pendant le tour de l'adversaire (ordinateur ou en ligne), sa capacité n'apparaît jamais dans les actions ; celle du joueur revient dès qu'il choisit un des siens. Sur le même écran, chaque joueur voit les siens.
- Ordinateur et tablette : aucune barre en bas. À gauche, au-dessus des vues, « Fin du tour » et la capacité ne changent pas de place quand on choisit un champion ; « Remplacer » n'apparaît que s'il est possible. « Annuler » est en haut à droite. Rien ne se superpose à 4 équipes (1440×810, 1366×768, 1200×640, 1000×480) ni pendant les leçons.
- Téléphone, champion choisi : à droite, la capacité au-dessus de « Fin du tour », « Remplacer » seulement s'il est possible ; ni « Déplacer » ni « Attaquer ». La ligne sous « À vous de jouer » suit ce qu'il peut encore faire.
- Zones colorées d'une capacité : seules les cases réellement acceptées sont dorées, rouges ou vertes.
- « Ses yeux » avec un grand et un petit champion, près d'un mur : aucun corps traversé, hauteur stable en marchant, retour immédiat à la vue tactique, retour automatique si le champion tombe.
- Tourner ou zoomer pendant une action : la caméra obéit au joueur. Glisser ne joue jamais.
- Clavier : 1, 2, 3, R, U, Espace, Échap, T, C, V, G, H, J, F, en AZERTY.
- Écrans : ordinateur, téléphone horizontal ; les quatre coins du plateau restent visibles en vue tactique.
- En ligne : l'invité voit les attaques animées, reçoit ses propres messages de refus et ne peut rien jouer hors de son tour.
- Menu principal : identique, pixel pour pixel, avant et après une modification de `style.css`.

## Menu principal

- Le héros se tient sur le podium ; glisser le tourne, cliquer l'anime ; c'est le champion préféré, choisi dans le menu Champions.
- Local, IA et En ligne lancent chacun le bon écran depuis JOUER ; Entrée fait de même.
- Barre des menus : Accueil, Champions, Terrains, Histoire, Réglages au-dessus ; les flèches haut et bas suivent le même ordre. Champions et Terrains s'arrêtent au bord de la barre.
- Cliquer pour de vrai sur chaque bouton (un appel par script ne voit pas un élément posé par-dessus) : la liste des modes s'ouvre au-dessus de JOUER, un choix la referme et reste après un rechargement ; JOUER lance ce mode ; la bannière ouvre le profil, avec la dernière partie en bas.
- Rien ne se superpose : bannière, champion, commandes et barre, avec et sans « Apprendre à jouer » et « Reprendre la partie » ; 1366×768, 1024×768, 2560×1080, 1000×480, 768×1024, téléphones debout et couché, gaucher.
- En partie, « Quitter » demande confirmation puis revient à l'accueil, où « Reprendre la partie » la rend ; en ligne, il prévient que l'ordinateur jouera.
- Espace, U ou F sur le menu n'agissent pas sur la partie en arrière-plan.
- Contrôler PC, téléphone horizontal, puis le réglage Gaucher.
- En partie 3D : champions de l'équipe A en or, de l'équipe B en violet (pas en rose), C en vert, D en bleu, avec anneaux, barres de PV, zones et légende assortis, même si les deux équipes ont le même champion.

## Menu Champions : le carrousel et les decks

- Le menu s'ouvre sur le préféré, en 3D dans son monde, entre deux figurines ; il joue son attaque. Les figurines, la bande de visages et les flèches du clavier changent de champion ; Échap revient à l'accueil.
- La fiche a trois parties : « Capacité », « Zones » (cases atteintes depuis le centre d'un terrain vide) et « Conseils » (V0.1 : fort, attention, partenaires ; puis vos parties avec ce champion). « Son attaque » et un clic sur le héros le font attaquer.
- À la souris, glisser tourne le héros. Au doigt, glisser change de champion ; rester appuyé puis glisser le tourne.
- Champion de même classe que l'un du deck : l'écart (+1, −2) s'affiche à côté de chaque valeur.
- Toucher une place vide du deck ne montre que les champions qui peuvent la prendre ; « Tous », un ajout ou un changement de mode les remontre tous. Quatre barres résument l'équipe.
- Finir une partie contre l'IA : parties, victoires, éliminations et soins (ou dégâts) de chaque champion de l'équipe augmentent dans « Conseils ».
- Les trois pastilles changent la couleur ; elle reste jusqu'au rechargement. Pour le préféré, elle vaut aussi à l'accueil et reste enregistrée.
- Le bouton doré dit « Ajouter au deck », « Remplacer … » (même classe) ou « Retirer du deck » ; la colonne, la coche de la bande et le compte de l'onglet suivent aussitôt.
- Seuls les champions de la version choisie entrent dans un deck, même au hasard ; un ancien deck qui en contient d'autres les perd sans erreur.
- MOM'S (V1 et V1.X) : la main sur la hanche au repos, « Rappel à l'ordre » en attaque, puis Transfusion : trois battements, et l'allié n'est soigné qu'à l'arrivée du souffle.
- V0.1, V1 et V1.X montrent dix, quinze et vingt champions, dans le carrousel, les decks, la draft et l'accueil.
- Téléphone : « Fiche », « Zones », « Conseils » et « Mon deck » se partagent la place ; la bande de visages défile au doigt et ramène au milieu le champion choisi ; compléter un deck pour jouer ouvre directement « Mon deck ».
- Contrôler PC, téléphone horizontal et Gaucher : le héros reste au-dessus du bouton, sans être coupé.

## Draft

- Toucher un champion le montre (fiche, modèle 3D, aperçu dans l'équipe) sans le choisir ; « Choisir », Entrée ou un double-clic le valide.
- Une classe déjà prise par l'équipe est grisée ; un champion pris par l'autre équipe reste disponible et porte sa lettre.
- Contre l'IA : elle choisit après un court instant ; « Annuler le choix » reprend aussi ses choix et rend la main au joueur.
- En ligne : chacun voit les choix de l'autre, ne peut rien choisir hors de son tour, et l'écran disparaît chez tous au début de la partie ou si un joueur part.
- Objectif, Rampage et 4 équipes, sur PC, téléphone horizontal, et en mode gaucher.

## Préparation et choix libre

- JOUER ouvre un seul écran : mode, niveau (contre l'ordinateur) ou nombre de joueurs (4 équipes), terrain, façon de choisir. Les terrains et les façons changent avec le mode ; le dernier choix est repris la fois suivante.
- Choix libre : reprendre un champion le retire, un autre de la même classe prend sa place, « Annuler » enlève le dernier. « Valider l'équipe » n'apparaît qu'équipe complète ; contre l'ordinateur, il compose alors la sienne.
- Deux joueurs ou plus sur le même écran : après la première équipe, « Modifier » permet d'y revenir tant que tout n'est pas validé.
- En ligne : l'équipe adverse reste cachée (« ? ») jusqu'à ce que tout le monde ait validé ; après validation, l'écran attend.
- 844×390, 667×375 et 568×320, droitier et gaucher : aucun bouton ni nom coupé.

## Mes créations et éditeur

- Créer (deux tailles), renommer, copier un terrain du jeu (l'original ne change pas), exporter, importer (un faux texte est refusé avec une explication), supprimer.
- Murs, feu, soin, vitesse, vide : toucher de nouveau efface, une case en remplace une autre, « Miroir » pose en double, « Annuler » revient geste par geste. Changer de monde garde le tracé.
- « Jouer » depuis l'éditeur ouvre la préparation avec ce terrain. Un terrain injouable dit pourquoi.

## Titulaires (mode Objectif)

- Toucher un champion le passe de la réserve aux titulaires ; à 3, les autres sont bloqués tant qu'on n'en retire pas un. Le bouton annonce combien il en manque.
- Contre l'IA : ses titulaires sont choisis d'avance et ne peuvent pas être modifiés.
- En ligne : chacun ne voit que son équipe ; après validation, la fenêtre reste affichée et verrouillée jusqu'au début de la partie, et se ferme si un joueur part.
- « Quitter » et Échap demandent confirmation ; Espace et U n'agissent pas sur la partie derrière.

## Statistiques du joueur

- Bannière du menu → « Mon profil » : bannière, statistiques et « Changer ma bannière » ; l'aperçu suit chaque choix, un choix verrouillé dit comment le gagner, « Annuler » ne change rien.
- La bannière choisie apparaît dans le salon en ligne et avant le combat, chez l'adversaire aussi.
- Une partie finie contre l'IA ou en ligne compte une victoire, une défaite ou un nul, chez l'hôte comme chez l'invité ; sur le même écran, seulement un match joué.
- Recharger la page sur une partie finie, ou annuler puis gagner de nouveau, ne la compte pas deux fois. Une partie quittée n'est pas comptée.

## Démarrage

- Le chargement mène directement à l'accueil, champion déjà affiché et boutons utilisables ; aucun écran intermédiaire.
- Le chargement montre le logo LUXERIA ; sur téléphone, aucun texte de l'accueil n'est sous 12 px et chaque bouton fait environ 44 px.
- Avant la première partie, « Dernière partie » (dans le profil) invite à jouer ; ensuite, le vainqueur est en tête.
- Sans moteur 3D (CDN bloqué) ou avec un modèle absent, l'accueil s'ouvre quand même.
- Passer d'un onglet à l'autre : la pastille glisse, le menu quitté part d'un côté et le suivant arrive de l'autre, le champion glisse vers son nouveau podium. Vérifier aussi le mode gaucher et des appuis rapides.

## Mes decks et origine des soins

- Menu Champions, à côté du champion : choisir le mode, composer, remplacer un champion de même classe, vider, compléter au hasard ; recharger la page, les decks restent.
- « Mon deck » en local, contre l'IA et à 4 : l'équipe est prête, les autres joueurs humains composent la leur. Deck incomplet : le menu Champions s'ouvre, puis « Jouer avec ce deck ».
- Objectif : les 3 titulaires du deck sont déjà cochés et modifiables.
- En ligne, choix libre : « Mon deck », proposé tant que l'équipe est vide, la remplit ; « Valider l'équipe » l'envoie.
- Un soin affiche son origine (JAY, BETTA, Case soin…). À 2 joueurs, l'arène n'est proposée nulle part.
- Objectif contre l'IA : quand un bot élimine un de vos champions, choisir le remplaçant et le poser pendant le tour du bot ; le bot finit ensuite son tour.

## Apprendre à jouer

- Première visite (stockage vidé) : le guide propose les leçons une seule fois ; jamais avec un lien d’invitation.
- Jouer la partie guidée : une seule partie avec SCRAB, sans écran ni rechargement entre les passages ; un geste faux est refusé sans rien perdre ; une explication se ferme seule après le temps de lire (ou avec « Continuer »). XIXZ éliminé, KOGA, PRINCE et VINI arrivent, puis BRAUT et A.D. : le 3 contre 3 se joue en quatre à six manches ; perdu, lui seul recommence.
- Tant que Pat parle ou qu'un champion parle (combat de l'histoire, films), l'écran s'assombrit sauf ce qui est montré ; la lumière revient pendant les gestes, le tour adverse et en quittant une leçon ou un combat en pleine phrase.
- Le nom SCRAB est écrit sous le repère. Les deux façons de gagner sont montrées avant le 3 contre 3, puis restent affichées ; en suivant seulement les repères, la partie se gagne ; en choisissant un autre champion, le conseil le suit ; tour joué, « Fin du tour » est entouré.
- Quitter en cours de route puis « Apprendre à jouer » : « Reprendre » rouvre la partie au début du passage en cours (mêmes places, mêmes PV), « Recommencer » tout au début. Partie gagnée : les Réglages proposent de la refaire.
- Partie gagnée, puis « Menu principal » : le Sanctuaire en 3D est là (pas l'image peinte à cristaux) et le champion bouge, aussi sur un téléphone lent.
- Tant que la partie guidée n'est pas gagnée, « Apprendre à jouer » est à l’accueil ; après, seulement dans les Réglages.
- Pat, le robot : il montre quand il faut toucher quelque chose, réfléchit quand il explique, se réjouit d’une réussite, puis redevient calme ; il ne recouvre jamais sa bulle ni le plateau (ordinateur, téléphone couché) ; mouvement réduit : une image fixe par geste.
- Avant le 3 contre 3, seuls les boutons déjà expliqués sont affichés ; ni feu ni case spéciale de toute la partie. Quitter puis lancer une partie sur la Vallée : le feu et les cases sont revenus.
- Toucher le corps de XIXZ, et pas seulement ses pieds, compte ; aussi après la touche 2 sur ordinateur.
- Refaire la partie guidée avec la version V0.1 (Réglages) : elle s’ouvre, et la version choisie est rendue en sortant.
- Quitter pendant une leçon, y compris pendant le tour adverse : la partie commencée avant est intacte, les statistiques n’ont pas bougé.
- À la fin : la photo « Guide » se choisit dans « Mon profil » ; avant, elle est verrouillée.
- PC, téléphone horizontal, gaucher.
- Nouveau joueur (navigation privée) : Pat s'ouvre tout seul, sans « Plus tard » ni « Quitter » ; Échap ou un rechargement le ramènent au même endroit. Après la photo de profil, la visite du menu : chaque étape éclaire le bon bouton sans le cacher, et toucher ce qui est éclairé fait avancer. « Passer » l'arrête pour de bon.
- Ensuite, préparation, sélection, titulaires, placement, en ligne et Mes créations sont expliqués une seule fois chacun. Vérifier 844×390, 568×320, ordinateur et gaucher.
- Lien d'invitation ouvert par un nouveau joueur : il entre dans le salon sans didacticiel ; celui-ci l'attend quand il revient à l'accueil. Un joueur qui a déjà une partie ou une histoire sur l'appareil ne voit ni l'un ni l'autre.

## Mode Histoire

- Accueil : « Histoire » dans la barre des menus (PC, téléphone couché, gaucher).
- Première ouverture : le film du début se joue une fois ; un appui passe à la phrase suivante, « Passer » mène au choix. « Revoir le début » le rejoue.
- Salle du trône : survoler ou toucher une équipe l'éclaire et grise l'autre ; le choix la fait avancer, puis le chapitre commence. Fermer pendant l'animation ou un film ne lance rien ensuite.
- Grimoire : la carte reprend ses couleurs après chaque victoire ; toucher un combat gagné montre Avant, Le combat et Après ; les pages à venir sont scellées ; « Le roi disparu » gagne un indice par victoire.
- « Rejouer ce combat » : gagné ou perdu, la progression ne change pas et on revient au grimoire.
- Tourner les pages, préparer l'équipe : deux champions de même classe ne vont jamais ensemble ; en Objectif, trois titulaires.
- Combat 5 : pluie de feu, grand échange et murs mouvants sont annoncés une manche avant, puis visibles sur le plateau.
- Changements de terrain (combat 3) : une manche avant, flèches, murs dorés et bleus ou cases hachurées, avec une carte qui explique ; au changement, champions portés, murs qui s'enfoncent et poussent, boules de feu. L'annonce suivante attend la fin. Vérifier aussi avec le mouvement réduit.
- Victoire : « Continuer l'histoire » ouvre la suite ou le choix d'une recrue. Défaite : « Recommencer le combat ». Pas de « Rejouer » ici.
- Combat 3 : la porte (14 PV) est posée, le compte des manches descend, les gardiens jouent deux champions par tour ; tenir 7 manches gagne, porte détruite perd.
- Combats 7 à 9 : nom et couleur du cristal adverse, soin des gardiens, feu annoncé autour du cristal (au combat 8, les gardiens ne s'y posent que par nécessité, et il n'y a pas de défi), coup réduit près d'un gardien.
- Combat 12 : l'aperçu annonce la transformation ; le chef se relève une fois (cinématique, flammes, « Transformé »), puis peut être éliminé. Recharger la page après la transformation.
- Répliques : début, première élimination, chef presque battu ; un appui les passe, le chronomètre attend pendant le gros plan ; sans cinématiques, seule la bande s'affiche.
- Défi : étoile sur la carte et dans le chapitre, gagnée aussi en rejouant. Après les combats 3, 6 et 9, la page montre le cadre de bannière gagné ; « Le porter » le met sur la bannière.
- Avant la finale : choisir sa réponse sur le roi ; la page secrète la vérifie.
- Recharger la page pendant un combat : il reprend au même point.
- Finale : adversaires à +1 PV, dans leurs barres aussi. Puis film de fin, récompenses, photo et titre dans « Mon profil ».
- Lancer ensuite une partie normale : aucun mod, aucun PV en plus, noms habituels.

## Niveaux de l'IA

- Contre l'IA : seuls Intermédiaire et Confirmé sont proposés.
- Confirmé : jouer une partie entière en Objectif et en Rampage. Observer un repli après une attaque, le changement d'un titulaire blessé, l'aura de JAY lancée seulement quand un allié est blessé, et la case laissée par KOGA.

## Menu Terrains

- Le continent s'affiche sans bord vide sur ordinateur, téléphone horizontal ; moulin, drapeaux, feux et nuages bougent.
- Choisir un lieu : la vue plonge dans les nuages, puis le terrain apparaît. Tourner, zoomer (molette, deux doigts), toucher une case.
- Chaque élément de la fiche éclaire les bonnes cases ; un second appui éteint.
- « ← Continent », Échap et l'onglet Terrains ramènent au continent ; ‹ › et les flèches changent de terrain.
- Changer d'onglet pendant la plongée, puis revenir : aucun nuage ne reste, le champion de l'accueil est à sa place.
- Navigateur sans accélération graphique : la photo du terrain remplace la 3D, sans déformation ; la fiche éclaire les bonnes cases et toucher une case l'explique.
- « Mes créations » ouvre la page des terrains du joueur (voir plus haut).

## Même affichage partout

- Ordinateur et tablette : même disposition que sur téléphone, agrandie, nette, sans bande vide (1920×1080, 1366×657, 1024×768, 2560×1080) ; fenêtre étroite : bandes en haut et en bas, rien de coupé. Changer la taille de la fenêtre en pleine partie ne perd rien.
- Souris : clics justes jusqu'au bord du plateau, molette pour zoomer sur le plateau et glisser les listes, barres de défilement discrètes. Clavier actif sans avoir cliqué.
- « Plein écran » (Réglages et menu de partie) agrandit le jeu entier et le bouton suit ; Échap en sort.
- Lien d'invitation ouvert sur ordinateur : on rejoint le salon une seule fois, recharger ne recommence pas.

## Téléphone

Vérifier sur un vrai téléphone couché, et avec l'émulation tactile du navigateur (844×390, 750×342, 640×360, 568×320) :

- Debout, téléphone et tablette : « Tournez votre écran » couvre tout, même une fenêtre ouverte, sur chaque écran et en pleine partie ; couché, on retrouve exactement ce qu'on avait. Sur Android, « Plein écran » couche le jeu. Une fenêtre étroite d'ordinateur n'est pas concernée.

- Un téléphone pliant garde la partie en s'ouvrant et en se fermant.
- Tourner le téléphone sur chaque écran, partie en cours comprise : rien ne se perd, rien ne dépasse, aucune page ne glisse sur le côté.
- Accueil, Terrains et analyse, Champions (fiche et deck), Réglages, profil et statistiques, en ligne (accueil et salon), Mes créations et éditeur, Histoire : tout s'atteint au pouce, chaque page a son retour.
- Partie : choisir un champion par sa vignette ou en le touchant, même collé à un autre ; toucher une case verte, une cible ; appui long pour voir trajet et dégâts sans jouer ; glisser, pincer, puis revenir par le bouton caméra ; annuler ; finir le tour ; faire entrer un remplaçant ; ☰ → Partie, Journal, Aide.
- Aucune case de déplacement ou d'attaque n'est cachée par l'interface, à deux comme à quatre équipes.
- Placement, sur un petit téléphone (667 × 375) et en mode gaucher : consigne en haut, visages en colonne sur le côté, aucune case couverte ;
- Placement en ligne : les vignettes montrent sa propre équipe, même quand l'adversaire pose en même temps.
- La partie guidée se joue entièrement au doigt. Mode gaucher : actions à gauche une fois couché.
- Fiche d'un champion à 667 × 375 : la règle entière sans défiler, « Fermer » à l'intérieur de la fenêtre.
- Encoche, barre d'accueil et clavier virtuel ne couvrent aucun bouton.

## Défaite

- Perdre contre l'IA (Rampage, Objectif) : dernier coup, vainqueurs, équipe à genoux qui se relève, « Défaite » et bilan. « Passer », Entrée et Échap y mènent tout de suite.
- Histoire à 4 équipes : dès la dernière élimination, le combat s'arrête et propose de recommencer.
- 4 équipes contre l'IA : les ordinateurs attendent « Regarder la suite » ou « Quitter » ; après avoir regardé, la défaite ne se rejoue pas ; après avoir quitté, la partie compte comme perdue et n'est plus à reprendre.
- En ligne : le gagnant voit sa victoire, le perdant sa défaite ; à 4, les autres continuent sans attendre.
- Deux joueurs sur le même écran : seule la victoire est montrée.

## Spectacle

- Poser un champion : des éclats volent et le forment, puis il apparaît (moins d'une seconde) ; pareil pour un remplaçant.
- Placement terminé : la caméra passe devant chaque équipe, tous ses champions visibles, puis « Combat ! ». Un clic coupe le survol ; le chronomètre ne démarre qu'après ; l'ordinateur attend. Reprendre une partie ou recharger ne le rejoue pas.
- En ligne : même survol pour tous ; si l'adversaire joue avant la fin, la vue revient aussitôt.
- Élimination : étoile d'impact et éclats, caméra fixe ; en Objectif, la fenêtre « … est éliminé » (choix du remplaçant, avec son visage) s'ouvre juste après.
- Une équipe réduite à un champion, ou un objectif à 5 PV ou moins : le ciel vire à l'orange ; les cases restent lisibles. Victoire : nuit et feux d'artifice derrière les gagnants.
- Capacités, coup de grâce et champion du match : le haut de la tête reste sous la bande noire, même quand il saute. FAKIE : les deux cases échangées dans l'image ; CALIX : lui et la case qu'il crée.
- Plusieurs champions côte à côte, puis une alerte rouge en haut : aucune plaque de PV n'en cache une autre ni ne passe sous un panneau.
- Mouvement réduit ou cinématiques coupées : « Combat ! » sans survol.
