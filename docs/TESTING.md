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

## Quand une règle évolue

Vérifier explicitement les trois surfaces :

- interface (`hud3d.js`) : disponibilité, messages, dégâts annoncés ;
- plateau 3D, qui doit rendre le même `state` sans implémenter la règle ;
- partie en ligne, où le serveur applique l'action avec le même `app.js` puis diffuse l'état.

Ajouter un test sans navigateur si une convention de données, un ordre de chargement, une ressource ou une configuration serveur peut être vérifié automatiquement. Documenter les essais manuels additionnels dans ce fichier.

## Limites connues de la couverture automatisée

Les tests actuels ne pilotent pas de navigateur WebGL : les parcours 3D et les animations restent à valider à la main.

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

- Il s'affiche avant chaque partie, revanche comprise : local, IA, en ligne, Objectif, Rampage et 4 équipes ; titulaires devant, réserve derrière, à la couleur de l'équipe.
- Même écran : un « Prêt » par équipe. Contre l'IA : l'ordinateur est prêt seul, le pseudo et la photo du joueur s'affichent. En ligne : chacun n'a que le sien, départ automatique après 20 s.
- Les champions bougent (repos), puis font la fête quand leur équipe est prête et que son camp s'éclaire ; sans réseau rapide, la photo respire en attendant. Mouvement réduit : photos fixes.
- « Quitter » et Échap demandent confirmation. Un rechargement en ligne pendant le versus y ramène.
- Pseudo de 16 lettres, téléphone vertical et horizontal, animations réduites.

## Héros animés (vue 3D)

- BRAUT : attente, marche avec virage, course (4 cases ou plus), griffe, frappe chargée, capacité, coup reçu, victoire, défaite.
- La barre de PV et la chute de la cible doivent coïncider avec l'impact visible.
- Cinématique : un clic la passe ; elle est désactivée si le système demande moins d'animations.
- Annuler pendant un déplacement : le héros revient sur sa case et reprend sa posture d'attente.
- SCRAB : éclat de glace à distance, pointes au contact, attente du choix de la cible de Gel (et annulation), cinématique, prison de glace tant que la cible est gelée, puis dégel.
- VINI : robe souple (marche, pirouette), coup de talon, cinématique Reflet, miroirs présents tant que l'effet est actif. Attaquée : les miroirs éclatent, le rayon part, et les PV de l'attaquant baissent à son arrivée. Vérifier aussi une VINI tuée par le coup qu'elle renvoie.
- KOGA : tranche en boomerang à 2 cases, gantelet au contact, PV rendu à la bouchée ou au retour des gouttes (aucun si ses PV sont au maximum ou sous Purple Rain). À son élimination : choix de la case, cinématique Saccage, case révélée au coup de poing ; la case vide doit être visible en 3D.
- JAY : rayon de l'œil à 2 cases, pirouette au contact. Aura de soin : le jardin fleurit sur le carré 5×5 (coupé aux bords), se replante après un déplacement, envoie une lueur aux alliés soignés au début de son tour et disparaît à la fin des 8 tours ou à sa mort.
- A.D. : fléchette à 2 ou 3 cases, piqûre au contact. Soin : seringue levée pendant le choix (rangée si on annule), PV de l'allié affichés à l'arrivée du sérum, simple bouffée grise si rien n'est soigné (PV au maximum ou Purple Rain) ; tester aussi sur A.D. en personne.
- CAZOU : glisse sans toucher le sol, fils au contact. Manipulation : 3 PV payés, fils tendus vers la cible choisie, puis main d'ombre qui l'emporte et la dépose sur la bonne case ; tester une case de feu, l'annulation avant et pendant le transport, un sacrifice mortel et une cible sans modèle animé.
- ABYSS : boite sur sa jambe de bois, vague au contact. Solidification : la carapace de cristal reste visible tant que la protection est active (déplacement et tours suivants compris), éclate au prochain dégât reçu et disparaît sans éclat si on annule ; tester aussi un dégât réduit à 0 et une attaque reçue pendant la cinématique.
- PRINCE : coup de guitare au contact, accord à distance. Purple Rain : la pluie violette tombe sur tout le plateau tant que les soins sont bloqués (sauvegarde rechargée et arène 15×15 comprises), s'arrête après la première élimination et disparaît si on annule ; vérifier qu'un soin est bien refusé pendant la pluie.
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
- Zones colorées d'une capacité : seules les cases réellement acceptées sont dorées, rouges ou vertes.
- « Ses yeux » avec un grand et un petit champion, près d'un mur : aucun corps traversé, hauteur stable en marchant, retour immédiat à la vue tactique, retour automatique si le champion tombe.
- Tourner ou zoomer pendant une action : la caméra obéit au joueur. Glisser ne joue jamais.
- Clavier : Tab, 1, 2, 3, R, U, Espace, Échap, T, C, V, G, H, J, F, en AZERTY.
- Écrans : ordinateur, téléphone vertical, téléphone horizontal ; les quatre coins du plateau restent visibles en vue tactique.
- En ligne : l'invité voit les attaques animées, reçoit ses propres messages de refus et ne peut rien jouer hors de son tour.
- Menu principal : identique, pixel pour pixel, avant et après une modification de `style.css`.

## Menu principal

- Le héros se tient sur le podium ; glisser le tourne, cliquer l'anime ; c'est le champion préféré, choisi dans le menu Champions.
- Local, IA et En ligne lancent chacun le bon écran depuis JOUER ; Entrée fait de même.
- Les flèches du clavier et les onglets passent de Terrains à Accueil puis Champions ; un aperçu ouvert se ferme en changeant de menu.
- Espace, U ou F sur le menu n'agissent pas sur la partie en arrière-plan.
- Contrôler PC, téléphone horizontal, téléphone vertical, puis le réglage Gaucher.
- En partie 3D : champions de l'équipe A en or, de l'équipe B en violet (pas en rose), avec anneaux, barres de PV, zones et légende assortis, même si les deux équipes ont le même champion.

## Menu Champions : le carrousel et les decks

- Le menu s'ouvre sur le préféré, en 3D dans son monde, entre deux figurines ; il joue son attaque. Les figurines, la bande de visages et les flèches du clavier changent de champion ; Échap revient à l'accueil.
- « Plus d'infos » déplie la capacité et le passif sans sortir de l'écran (sur écran vertical, avec les couleurs et « Préférer ») ; « Son attaque » et un clic sur le héros le font attaquer ; glisser le tourne.
- Les trois pastilles changent la couleur ; elle reste jusqu'au rechargement. Pour le préféré, elle vaut aussi à l'accueil et reste enregistrée.
- Le bouton doré dit « Ajouter au deck », « Remplacer … » (même classe) ou « Retirer du deck » ; la colonne, la coche de la bande et le compte de l'onglet suivent aussitôt.
- Seuls les champions de la version choisie entrent dans un deck, même au hasard ; un ancien deck qui en contient d'autres les perd sans erreur.
- MOM'S (V1 et V1.X) : la main sur la hanche au repos, « Rappel à l'ordre » en attaque, puis Transfusion : trois battements, et l'allié n'est soigné qu'à l'arrivée du souffle.
- V0.1, V1 et V1.X montrent dix, quinze et vingt champions, dans le carrousel, les decks, la draft et l'accueil.
- Téléphone, vertical ou horizontal : « Fiche » et « Mon deck » se partagent la place, sans déplacer le héros ; la bande de visages défile au doigt et ramène au milieu le champion choisi ; compléter un deck pour jouer ouvre directement « Mon deck ».
- Contrôler PC, téléphone horizontal, vertical et Gaucher : le héros reste au-dessus du bouton, sans être coupé.

## Draft

- Toucher un champion le montre (fiche, modèle 3D, aperçu dans l'équipe) sans le choisir ; « Choisir », Entrée ou un double-clic le valide.
- Une classe déjà prise par l'équipe est grisée ; un champion pris par l'autre équipe reste disponible et porte sa lettre.
- Contre l'IA : elle choisit après un court instant ; « Annuler le choix » reprend aussi ses choix et rend la main au joueur.
- En ligne : chacun voit les choix de l'autre, ne peut rien choisir hors de son tour, et l'écran disparaît chez tous au début de la partie ou si un joueur part.
- Objectif, Rampage et 4 équipes, sur PC, téléphone horizontal, téléphone vertical, et en mode gaucher.

## Titulaires (mode Objectif)

- Toucher un champion le passe de la réserve aux titulaires ; à 3, les autres sont bloqués tant qu'on n'en retire pas un. Le bouton annonce combien il en manque.
- Contre l'IA : ses titulaires sont choisis d'avance et ne peuvent pas être modifiés.
- En ligne : chacun ne voit que son équipe ; après validation, la fenêtre reste affichée et verrouillée jusqu'au début de la partie, et se ferme si un joueur part.
- « Quitter » et Échap demandent confirmation ; Espace et U n'agissent pas sur la partie derrière.

## Statistiques du joueur

- Mon profil → « Voir mes statistiques » ; « ← Mon profil » revient sans perdre un pseudo en cours de saisie.
- Une partie finie contre l'IA ou en ligne compte une victoire, une défaite ou un nul, chez l'hôte comme chez l'invité ; sur le même écran, seulement un match joué.
- Recharger la page sur une partie finie, ou annuler puis gagner de nouveau, ne la compte pas deux fois. Une partie quittée n'est pas comptée.

## Démarrage

- Le chargement mène directement à l'accueil, champion déjà affiché et boutons utilisables ; aucun écran intermédiaire.
- Le chargement montre le logo LUXERIA ; sur téléphone, aucun texte de l'accueil n'est sous 12 px et chaque bouton fait environ 44 px.
- Avant la première partie, « Dernière partie » invite à jouer ; ensuite, le vainqueur est en tête.
- Sans moteur 3D (CDN bloqué) ou avec un modèle absent, l'accueil s'ouvre quand même.
- Passer d'un onglet à l'autre : la pastille glisse, le menu quitté part d'un côté et le suivant arrive de l'autre, le champion glisse vers son nouveau podium. Vérifier aussi le mode gaucher et des appuis rapides.

## Mes decks et origine des soins

- Menu Champions, à côté du champion : choisir le mode, composer, remplacer un champion de même classe, vider, compléter au hasard ; recharger la page, les decks restent.
- « Mon deck » en local, contre l'IA et à 4 : l'équipe est prête, les autres joueurs humains composent la leur. Deck incomplet : le menu Champions s'ouvre, puis « Jouer avec ce deck ».
- Objectif : les 3 titulaires du deck sont déjà cochés et modifiables.
- En ligne, composition libre : « Mon deck » dans le bandeau envoie l'équipe.
- Un soin affiche son origine (JAY, BETTA, Case soin…). À 2 joueurs, l'arène n'est proposée nulle part.
- Objectif contre l'IA : quand un bot élimine un de vos champions, choisir le remplaçant et le poser pendant le tour du bot ; le bot finit ensuite son tour.

## Apprendre à jouer

- Première visite (stockage vidé) : le guide propose les leçons une seule fois ; jamais avec un lien d’invitation.
- Faire les six leçons : un geste faux est refusé sans rien perdre, la suite vient seule après le temps de lire (ou avec « Continuer »), sans écran de titre ; la sixième se joue en quatre manches environ ; perdue, elle recommence.
- Leçon 1 : le nom KOGA est écrit sous le repère. Leçon 6 : les deux façons de gagner sont montrées puis restent affichées ; en suivant seulement les repères, la partie se gagne ; en choisissant un autre champion, le conseil le suit ; tour joué, « Fin du tour » est entouré.
- Quitter à la troisième leçon puis « Apprendre à jouer » : « Reprendre » rouvre la troisième, « Recommencer » la première. Les six terminées : la liste, dans les Réglages, rouvre la leçon voulue.
- Avant la sixième leçon, « Apprendre à jouer » est à l’accueil ; après, seulement dans les Réglages.
- Leçons 1 à 5 : seuls les boutons déjà expliqués sont affichés, sans feu ni case spéciale ; la leçon 6 montre tout. Quitter une leçon puis lancer une partie sur la Vallée : le feu et les cases sont revenus.
- Leçons 2 et 3 : toucher le corps de XIXZ, et pas seulement ses pieds ; leçon 2 aussi après avoir choisi « Attaquer ».
- Refaire les leçons avec la version V0.1 (Réglages) : elles s’ouvrent toutes, et la version choisie est rendue en sortant.
- Quitter pendant une leçon, y compris pendant le tour adverse : la partie commencée avant est intacte, les statistiques n’ont pas bougé.
- À la fin : la photo « Guide » se choisit dans « Mon profil » ; avant, elle est verrouillée.
- PC, téléphone horizontal et vertical, gaucher.

## Mode Histoire

- Accueil : quatre modes visibles (PC, téléphone couché, vertical, gaucher), avec ou sans « Dernière partie » et « Reprendre la partie ».
- Choisir une équipe, tourner la page, préparer l'équipe : deux champions de même classe ne vont jamais ensemble ; en Objectif, trois titulaires.
- Combat 3 : pluie de feu, grand échange et murs mouvants sont annoncés une manche avant, puis visibles sur le plateau.
- Victoire : « Continuer l'histoire » ouvre la suite ou le choix d'une recrue. Défaite : « Recommencer le combat ». Pas de « Rejouer » ici.
- Recharger la page pendant un combat : il reprend au même point.
- Finale : adversaires à +1 PV, dans leurs barres aussi. Puis récompenses, photo et titre dans « Mon profil ».
- Lancer ensuite une partie normale : aucun mod, aucun PV en plus, noms habituels.

## Niveaux de l'IA

- Contre l'IA : seuls Intermédiaire et Confirmé sont proposés.
- Confirmé : jouer une partie entière en Objectif et en Rampage. Observer un repli après une attaque, le changement d'un titulaire blessé, l'aura de JAY lancée seulement quand un allié est blessé, et la case laissée par KOGA.

## Menu Terrains

- Le continent s'affiche sans bord vide sur ordinateur, téléphone horizontal et vertical ; moulin, drapeaux, feux et nuages bougent.
- Choisir un lieu : la vue plonge dans les nuages, puis le terrain apparaît. Tourner, zoomer (molette, deux doigts), toucher une case.
- Chaque élément de la fiche éclaire les bonnes cases ; un second appui éteint.
- « ← Continent », Échap et l'onglet Terrains ramènent au continent ; ‹ › et les flèches changent de terrain.
- Changer d'onglet pendant la plongée, puis revenir : aucun nuage ne reste, le champion de l'accueil est à sa place.
- Navigateur sans accélération graphique : la photo du terrain remplace la 3D, sans déformation ; la fiche éclaire les bonnes cases et toucher une case l'explique.
- « Mes créations » ouvre la galerie (créer, modifier, importer, exporter).

## Téléphone

Vérifier sur un vrai téléphone, debout puis couché, et avec l'émulation tactile du navigateur (390×664, 320×568, 750×342) :

- L'interface téléphone apparaît seule, sans option. Une petite fenêtre sur ordinateur, un ordinateur tactile et une tablette gardent l'interface d'ordinateur ; « version pour ordinateur » dans le navigateur aussi. Un téléphone pliant change d'interface en s'ouvrant.
- Tourner le téléphone sur chaque écran, partie en cours comprise : rien ne se perd, rien ne dépasse, aucune page ne glisse sur le côté.
- Accueil, Terrains et analyse, Champions (fiche et deck), Réglages, profil et statistiques, en ligne (accueil et salon), Mes créations et éditeur, Histoire : tout s'atteint au pouce, chaque page a son retour.
- Partie : choisir un champion par sa vignette ou en le touchant, même collé à un autre ; toucher une case verte, une cible ; appui long pour voir trajet et dégâts sans jouer ; glisser, pincer, puis revenir par le bouton caméra ; annuler ; finir le tour ; faire entrer un remplaçant ; ☰ → Partie, Journal, Aide.
- Aucune case de déplacement ou d'attaque n'est cachée par l'interface, à deux comme à quatre équipes.
- Placement en ligne : les vignettes montrent sa propre équipe, même quand l'adversaire pose en même temps.
- Les six leçons se jouent entièrement au doigt. Mode gaucher : actions à gauche une fois couché.
- Encoche, barre d'accueil et clavier virtuel ne couvrent aucun bouton.
