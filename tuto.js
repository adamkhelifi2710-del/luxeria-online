/* =========================================================================
   Luxeria — LuxTuto : « Apprendre à jouer », une seule partie guidée du début à la fin
   -------------------------------------------------------------------------
   La partie se joue avec les vraies règles de app.js : ce fichier installe
   le plateau, dit quoi faire et n'accepte que le geste demandé. Aucune
   règle ici. `tutorial` (app.js) coupe sauvegarde, statistiques, chronomètre
   et écran de victoire ; la partie du joueur est rendue en sortant.
   ========================================================================= */
(function () {
  "use strict";

  var KEY = "luxeriaTuto", COUNT = 6;
  var dialog = document.getElementById("tuto-dialog"), body = document.getElementById("tuto-body");
  var guide = document.getElementById("tuto-guide"), mark = document.getElementById("tuto-mark"), shade = document.getElementById("tuto-shade"), goal = document.getElementById("tuto-goal");
  if (!dialog || !guide || typeof setAiTeams !== "function") return;

  /* ---------- progression ---------- */

  function progress() {
    try { var p = JSON.parse(localStorage.getItem(KEY)) || {}; return { seen: !!p.seen, done: Math.max(0, Math.min(COUNT, p.done | 0)), must: p.must, tour: !!p.tour, vus: Array.isArray(p.vus) ? p.vus : [] }; }
    catch (e) { return { seen: false, done: 0, vus: [] }; }
  }
  function keep(p) { try { localStorage.setItem(KEY, JSON.stringify(Object.assign(progress(), p))); } catch (e) {} entries(); }
  /* Obligatoire pour un nouveau joueur (demande de l'utilisateur) : ni « Plus tard » ni « Quitter » tant que la partie
     guidée n'est pas gagnée. Décidé une fois, à la première ouverture ; qui a déjà joué sur cet appareil n'est jamais retenu. */
  (function () {
    var p = progress(), c = loadCareer(), story = null;
    if (typeof p.must === "boolean") return;
    try { story = localStorage.getItem("luxeriaStory"); } catch (e) {}
    keep({ must: p.done < COUNT && !c.played && !c.open && !state.session && !story });
  })();
  function owed() { var p = progress(); return p.must === true && p.done < COUNT; }
  /* Le bouton est à l'accueil jusqu'à la partie gagnée, puis dans les Réglages. */
  function entries() {
    var won = progress().done >= COUNT;
    document.getElementById("home-learn").hidden = won;
    document.getElementById("settings-learn").hidden = !won;
  }

  /* ---------- scènes ---------- */

  function tok(player, charId, x, y, hp) {
    return {
      id: player + "-" + charId, charId: charId, player: player, x: x, y: y, hp: hp || charById(charId).hp, dead: false, cd: 0,
      hasMoved: false, hasAttacked: false, abilityUsed: false, buffs: { abyss: false, braut: false }, scrabTaken: 0, poison: 0,
      jayAura: false, jayAuraTurns: 0, rainActive: false
    };
  }
  /* Ni feu ni case spéciale : ils ne sont pas expliqués ici. Rien n'est enregistré : la carte retrouve ses cases en sortant.
     Le muret placé entre SCRAB et XIXZ, et celui qui passe devant eux à l'écran, disparaissent aussi :
     ils faisaient croire que l'attaque était bloquée (retour de l'utilisateur). */
  var FIELD = "map1", CELLS = ["fireCells", "healCells", "speedCells", "voidCells", "edgesWalls"], BETWEEN = ["7,4-7,5", "5,6-6,6", "5,3-6,3", "6,2-6,3", "7,2-7,3", "8,2-8,3"], cells = null;
  function calm(on) {
    var m = GAME.maps[FIELD];
    if (on && !cells) { cells = {}; CELLS.forEach(function (k) { cells[k] = m[k]; m[k] = k === "edgesWalls" ? m[k].filter(function (w) { return BETWEEN.indexOf(w) < 0; }) : []; }); }
    if (!on && cells) { CELLS.forEach(function (k) { m[k] = cells[k]; }); cells = null; }
  }
  function scene(tokens, more) {
    calm(true);
    setActiveMap(FIELD);
    LuxView.vider();
    state = defaultState();
    state.mapName = GAME.activeMap;
    state.phase = "playing";
    state.placement = teamMap(true);
    state.tokens = tokens;
    ["A", "B"].forEach(function (p) { state.decks[p] = tokens.filter(function (t) { return t.player === p; }).map(function (t) { return t.charId; }); });
    Object.assign(state, more || {});
    selectedTokenId = null; reachable = []; attackCells = []; undoStack = [];
    pendingAbility = pendingSpawn = pendingReplaceChoice = pendingDeathTile = null; replaceQueue = [];
    busy = false; editMode = false;
  }

  function at(id, x, y) { var t = tokenById(id); return !!t && t.x === x && t.y === y; }
  function foeHp(id) { var t = tokenById(id); return t && !t.dead ? t.hp : 0; }
  var OK = "✓ Réussi";
  /* Champions du prochain passage : chargés pendant que le joueur lit, pour arriver sans attente. */
  var START = ["scrab", "xixz"], LATER = ["koga", "prince", "vini", "braut", "ad"];

  /* Des renforts entrent sur le plateau, sans toucher à ceux qui y sont. */
  function join(list) {
    state.tokens = state.tokens.filter(function (t) { return !t.dead; });
    list.forEach(function (t) { if (!tokenById(t.id)) state.tokens.push(t); });
    ["A", "B"].forEach(function (p) { state.decks[p] = state.tokens.filter(function (t) { return t.player === p; }).map(function (t) { return t.charId; }); });
    renderBoard();
  }
  function friends() { return [tok("A", "braut", 7, 5), tok("A", "ad", 6, 5)]; }
  function foes(kogaX) { return [tok("B", "koga", kogaX, 5, 5), tok("B", "prince", 10, 3, 5), tok("B", "vini", 11, 3, 5)]; }
  /* SCRAB a déjà joué ce tour-ci (reprise en milieu de tour). */
  function played(more) { return Object.assign({ activatedTokenId: "A-scrab", activatedTokenIds: ["A-scrab"], actionsLeft: 0 }, more); }
  function places() { return { objectivePos: Object.assign(teamMap(null), { A: { x: 2, y: 4 }, B: { x: 12, y: 4 } }), objectives: Object.assign(teamMap(20), { B: 6 }) }; }
  function scrab(x, y, more) { return Object.assign(tok("A", "scrab", x, y), more || {}); }
  function read() { return passed; }

  /* `ask` : une explication à lire, sans geste ; `group` éclaire plusieurs champions, `near` un de plus ; `wide` garde claires toutes les cases vertes.
     Une étape : texte, geste attendu (`cell`, `token`, `act`), case ou bouton éclairé, et `until`, vrai quand c'est fait.
     `keep` garde ce champion choisi ; `back` revient à l'étape précédente si elle est défaite. */
  /* Une seule partie, du premier pas à la victoire : SCRAB du début à la fin (demande de l'utilisateur).
     Un passage prend la suite du précédent sans rien recharger : `set` ne sert qu'à reprendre là après
     avoir quitté, et pose donc exactement ce que le joueur aurait laissé. `enter` : au début du passage ou de l'étape. */
  var LESSONS = [
    {
      name: "Se déplacer",
      set: function () { scene([scrab(5, 6), tok("B", "xixz", 8, 4, 5)], places()); },
      steps: [
        { say: "Voici SCRAB, ton champion. Il est entouré en doré : touche-le.", token: "A-scrab", until: function () { return selectedTokenId === "A-scrab"; } },
        { say: "Les cases vertes montrent où il peut aller. Touche celle qui est entourée.", wide: true, keep: "A-scrab", cell: [6, 6], until: function () { return at("A-scrab", 6, 6); } }
      ]
    },
    {
      name: "Attaquer",
      set: function () { scene([scrab(6, 6, { hasMoved: true, movLeft: 2 }), tok("B", "xixz", 8, 4, 5)], played(places())); },
      steps: [
        { say: "Bien joué ! Voici ton adversaire : XIXZ. Touche-le.", keep: "A-scrab", token: "B-xixz", until: function () { return touched === "B-xixz"; } },
        { say: "On n'attaque pas en diagonale, seulement en ligne droite.", note: "Déplace SCRAB sur la case entourée.", keep: "A-scrab", near: "B-xixz", cell: [6, 4], until: function () { return at("A-scrab", 6, 4); } },
        { say: "SCRAB est bien aligné. Touche XIXZ pour l'attaquer.", keep: "A-scrab", token: "B-xixz", until: function () { return foeHp("B-xixz") < 5; } }
      ]
    },
    {
      name: "Finir son tour",
      set: function () { scene([scrab(6, 4, { hasMoved: true, hasAttacked: true, movLeft: 0 }), tok("B", "xixz", 8, 4, 3)], played(places())); },
      steps: [
        { say: "Touché ! SCRAB a joué. Appuie sur «\u00a0Fin du tour\u00a0» pour passer la main.", act: "end", until: function () { return state.turn === "B"; } },
        { say: "C'est le tour de ton adversaire. Attends qu'il ait joué.", until: function () { return state.turn === "A"; } },
        { say: "XIXZ a attaqué : SCRAB perd 3 points de vie.", note: "À zéro, un champion est éliminé.", ask: true, token: "A-scrab", until: read }
      ]
    },
    {
      name: "Le coup spécial",
      set: function () { scene([scrab(6, 4, { hp: 5 }), tok("B", "xixz", 8, 4, 3)], Object.assign(places(), { turnCount: 2 })); },
      steps: [
        { say: "À toi ! Chaque champion a un coup spécial. Celui de SCRAB est Gel : appuie dessus.", keep: "A-scrab", act: "ability", until: function () { return !!pendingAbility; } },
        { say: "Touche XIXZ pour le geler.", token: "B-xixz", back: function () { return !pendingAbility && !busy && foeHp("B-xixz") === 3; }, until: function () { return foeHp("B-xixz") < 3; } },
        { say: "XIXZ est gelé : il ne pourra pas jouer. Appuie sur «\u00a0Fin du tour\u00a0».", act: "end", until: function () { return state.turn === "B"; } },
        { say: "XIXZ est gelé : il passe son tour.", until: function () { return state.turn === "A"; } },
        { say: "Profites-en ! Touche XIXZ pour l'attaquer encore.", keep: "A-scrab", token: "B-xixz", until: function () { return !foeHp("B-xixz"); } }
      ]
    },
    {
      name: "Comment gagner",
      set: function () { scene([scrab(6, 4, { hp: 5, cd: 2, hasAttacked: true })], played(Object.assign(places(), { turnCount: 3 }))); },
      steps: [
        { say: "XIXZ est éliminé ! Éliminer toute l'équipe adverse, c'est la première façon de gagner.", ask: true, until: read },
        { say: "La deuxième : détruire l'objectif adverse, le cristal violet.", note: "Une seule des deux suffit.", ask: true, cell: [12, 4], tag: "Objectif", until: read },
        { say: "SCRAB a déjà joué. Appuie sur «\u00a0Fin du tour\u00a0».", act: "end", until: function () { return state.turn === "B"; } },
        { say: "KOGA, PRINCE et VINI viennent défendre leur cristal.", until: function () { return state.turn === "A"; } },
        { say: "BRAUT et A.D. rejoignent SCRAB : 3 contre 3 !", note: "À chaque tour, tu choisis un seul de tes champions.", ask: true, group: ["A-scrab", "A-braut", "A-ad"], enter: function () { join(friends()); }, until: read }
      ]
    },
    {
      name: "3 contre 3",
      /* Adversaires et cristal affaiblis : gagné 47 fois sur 48 en parties simulées, cinq manches en médiane. */
      set: function () { scene([scrab(6, 4, { hp: 5, cd: 1 })].concat(friends(), foes(11)), places()); },
      enter: function () { aiDifficulty = "facile"; state.turnCount = 1; },      // les manches se comptent à partir d'ici
      steps: [
        { free: true, until: function () { return state.winner === "A"; } },
        { say: "Tu as gagné ta première partie !", note: OK, end: true, cheer: true }
      ]
    }
  ];
  var TOTAL = LESSONS.reduce(function (n, l) { return n + l.steps.length; }, 0) - 1;

  /* ---------- déroulement ---------- */

  var lesson = -1, step = -1, touched = null, run = 0, timer = 0, saved = null, own = false, leaving = false, rested = 0, helped = false, lost = false, foePlayed = 0, passed = false, hint = null, hintKey = "", dimmed = false, hintAt = 0, held = 0;
  function now() { return lesson >= 0 && step >= 0 ? LESSONS[lesson].steps[step] : null; }

  var OOPS = ["Ce n'est pas le bon endroit. Touche ce qui est entouré en doré."], oops = 0, quip = 0;
  function wrong() {
    var s = now(); if (!s || s.end) return;
    if (window.LuxSound) LuxSound.ui("refus");
    speak(OOPS[oops++ % OOPS.length], "", "montre");
    clearTimeout(quip);
    quip = setTimeout(function () { if (now() === s) speak(s.say, s.note, moveFor(s)); }, 2600);
  }

  /* ---------- Pat, le robot guide ----------
     Images filmées sur son modèle 3D (tools/figurines/pat.html) : deux lignes de douze par geste. Le geste
     part de la pose calme, tient de l'image 6 à la 18 (à répéter au besoin), puis revient au calme.
     Discret : un geste par consigne, jamais en boucle. */
  var ROW = { calme: 0, montre: 2, content: 4, pense: 6 }, FRAMES = 24, HOLD = 6, BACK = 18;
  var film = null, gesture = "calme", frame = 0, turnsLeft = 0, wish = null, beat = 0, STILL = matchMedia("(prefers-reduced-motion: reduce)");
  function pat(move, turns) {
    if (move === gesture && frame < BACK) { turnsLeft = turns; wish = null; } else wish = { move: move, turns: turns };
    wake();
  }
  /* Le geste qui accompagne une consigne : content si c'est réussi, pensif s'il explique, sinon il montre où toucher. */
  function moveFor(s) { return s.end ? "content" : s.ask ? "pense" : s.token || s.cell || s.act ? "montre" : "calme"; }
  function wake() {
    if (!film) { film = new Image(); film.src = "figurines/pat.webp"; film.onload = draw; }
    if (!beat) beat = setInterval(advance, 100);
    draw();
  }
  function advance() {
    if (guide.hidden && !dialog.open && !(window.LuxVisite && LuxVisite.isOpen)) { clearInterval(beat); beat = 0; gesture = "calme"; frame = 0; wish = null; return; }
    if (STILL.matches) { if (wish) { gesture = wish.move; wish = null; frame = gesture === "calme" ? 0 : 12; draw(); } return; }
    frame++;
    if (gesture === "calme") {
      if (wish && wish.move !== "calme") { gesture = wish.move; turnsLeft = wish.turns; frame = 0; }
      wish = null;
    } else if (wish && frame > HOLD && frame < BACK) frame = BACK;      // autre consigne : il termine vite
    else if (frame === BACK && turnsLeft > 0) { turnsLeft--; frame = HOLD; }
    if (frame >= FRAMES) { frame = 0; if (gesture !== "calme") gesture = "calme"; }
    draw();
  }
  function draw() {
    if (!film || !film.complete || !film.naturalWidth) return;
    document.querySelectorAll(".tuto-pat").forEach(function (c) {
      if (!c.offsetWidth) return;
      var pen = c.getContext("2d");
      pen.clearRect(0, 0, c.width, c.height);
      pen.drawImage(film, frame % 12 * c.width, (ROW[gesture] + Math.floor(frame / 12)) * c.height, c.width, c.height, 0, 0, c.width, c.height);
      c.classList.add("on");
    });
  }

  function speak(text, note, move) {
    guide.querySelector(".tuto-say").textContent = text;
    guide.querySelector(".tuto-note").textContent = note || "";
    pat(move || "calme", now() && now().free ? 0 : 1);
    guide.classList.remove("pop"); void guide.offsetWidth; guide.classList.add("pop");
  }

  /* ---------- mini-partie : le guide propose toujours le prochain geste ----------
     Un conseil, jamais une obligation. Il suit le champion choisi par le joueur, et ne lit que les
     fonctions de app.js (cases accessibles, cases visées) : aucune règle ici. */

  function nameOf(t) { return charById(t.charId).name; }
  /* Nombre de pas de chaque case jusqu'à l'objectif adverse, murs compris. */
  function steps(player) {
    var o = state.objectivePos.B, far = {}, queue = [[o.x, o.y]];
    far[o.x + "," + o.y] = 0;
    for (var i = 0; i < queue.length; i++) {
      var x = queue[i][0], y = queue[i][1];
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
        var nx = x + d[0], ny = y + d[1], k = nx + "," + ny;
        if (k in far || !isPassable(nx, ny, player) || edgeWalled(x, y, nx, ny)) return;
        far[k] = far[x + "," + y] + 1; queue.push([nx, ny]);
      });
    }
    return far;
  }
  /* Ce que ce champion a de mieux à faire : frapper l'objectif, frapper un adversaire, sinon avancer. */
  function bestFor(t, far) {
    var spent = t.hasAttacked || t.abilityUsed, home = [t.x, t.y], best = null, o = state.objectivePos.B;
    if (spent || t.stunned > 0 || championAlreadyActed(t)) return null;
    var here = far[t.x + "," + t.y];
    [home].concat(reachableFrom(t.x, t.y, movementBudget(t), t.player)).forEach(function (c) {
      var path = c === home ? [] : pathTo(t, c[0], c[1]) || [], target = null, worth = 0, atk = charById(t.charId).atk;
      var burns = path.slice(1).filter(function (p) { return isFire(p[0], p[1]); }).length;
      if (burns >= t.hp) return;
      t.x = c[0]; t.y = c[1];
      try {
        attackCellsOf(t).forEach(function (a) {
          var foe = state.tokens.find(function (f) { return !f.dead && f.player === "B" && f.x === a[0] && f.y === a[1]; }), w = 0;
          if (a[0] === o.x && a[1] === o.y) w = state.objectives.B <= atk ? 1000 : 70 + atk;
          else if (foe) w = foe.hp <= atk ? 60 : 30 + atk;
          if (w > worth) { worth = w; target = { x: a[0], y: a[1], foe: foe ? foe.id : null }; }
        });
      } finally { t.x = home[0]; t.y = home[1]; }
      if (!target) { worth = here - far[c[0] + "," + c[1]]; if (!(worth > 0)) return; }
      worth -= burns * 6 + path.length * 0.1;
      if (!best || worth > best.worth) best = { worth: worth, id: t.id, to: c === home ? null : c, target: target };
    });
    return best;
  }
  function advise() {
    if (state.turn !== "A") return { say: "C'est le tour de l'adversaire. Attends qu'il ait joué." };
    if (pendingAbility) return { say: "Touche une cible pour utiliser la capacité." };
    var far = steps("A"), mine = state.tokens.filter(function (t) { return t.player === "A" && !t.dead; });
    var chosen = mine.find(function (t) { return t.id === selectedTokenId; }), plan = chosen && bestFor(chosen, far);
    if (!plan) mine.forEach(function (t) { var p = bestFor(t, far); if (p && (!plan || p.worth > plan.worth)) plan = p; });
    if (!plan) return { say: "Ton tour est terminé. Appuie sur «\u00a0Fin du tour\u00a0».", act: "end" };
    var name = nameOf(tokenById(plan.id)), dot = name.slice(-1) === "." ? "" : ".";
    if (plan.id !== selectedTokenId) return { say: "À toi de jouer ! Choisis un champion. Je te conseille " + name + dot, token: plan.id };
    if (plan.to) return { say: "Déplace " + name + " sur la case entourée.", cell: plan.to };
    if (plan.target.foe) return { say: "Touche " + nameOf(tokenById(plan.target.foe)) + " pour l'attaquer avec " + name + dot, token: plan.target.foe };
    return { say: "Touche l'objectif pour l'attaquer avec " + name + dot, cell: [plan.target.x, plan.target.y], tag: "Objectif" };
  }
  function coach() {
    goals();
    if (moving() && state.turn === "A" || performance.now() < held) return;
    var key = [state.turn, state.turnCount, selectedTokenId, !!pendingAbility, state.objectives.B].concat(state.tokens.map(function (t) {
      return [t.x, t.y, t.hp, t.dead, t.hasMoved, t.hasAttacked, t.abilityUsed, t.movLeft];
    })).join("|");
    if (key === hintKey) return;
    hintKey = key; hint = advise(); hintAt = performance.now();
    if (guide.querySelector(".tuto-say").textContent !== hint.say) speak(hint.say, "", moveFor(hint));
  }
  /* Les deux façons de gagner restent affichées, avec ce qu'il reste à faire. */
  function goals() {
    var left = state.tokens.filter(function (t) { return t.player === "B" && !t.dead; }).length;
    var text = ["Détruis l'objectif (" + Math.max(0, state.objectives.B) + " PV)", "ou élimine l'équipe (" + left + " en vie)"];
    goal.hidden = false;
    goal.querySelectorAll("span").forEach(function (e, i) { if (e.textContent !== text[i]) e.textContent = text[i]; });
  }

  function setStep(n) {
    clearTimeout(quip);
    step = n; touched = null; rested = 0; passed = false; hint = null; hintKey = ""; held = 0; goal.hidden = true;
    var s = now(), next = document.getElementById("tuto-next");
    if (s.enter) s.enter();
    /* « Attaquer » resté choisi masquerait la case verte demandée */
    if (s.cell && LuxView.play && LuxView.play.focus) LuxView.play.setFocus(null);
    if (s.free) coach(); else speak(s.say, s.note, moveFor(s));
    next.hidden = !s.end && !s.ask;
    next.textContent = s.end ? "Terminer" : "Continuer";
    guide.style.setProperty("--done", LESSONS.slice(0, lesson).reduce(function (k, l) { return k + l.steps.length; }, step) / TOTAL);
    if (s.ask || s.end) next.focus({ preventScroll: true });
    if (s.end) keep({ done: COUNT });
    /* Une explication laisse le temps de lire, puis la partie continue seule. Le bouton permet d'aller plus vite. */
    if (s.ask) quip = setTimeout(function () { passed = true; }, 2600 + 60 * (s.say + (s.note || "")).length);
  }
  /* L'étape suivante, ou le passage suivant : même plateau, mêmes champions, aucune coupure. */
  function onward() {
    if (step + 1 < LESSONS[lesson].steps.length) { setStep(step + 1); return; }
    keep({ done: Math.max(progress().done, lesson + 1) });
    chapter(lesson + 1);
    setStep(0);
  }
  function chapter(n) {
    lesson = n;
    document.body.dataset.tuto = n + 1;     // ce que l'interface montre déjà (tuto.css)
    if (LESSONS[n].enter) LESSONS[n].enter();
    renderBoard();
  }
  function title(text) { shade.querySelector("b").textContent = text; }

  function moving() { return busy || aiRunning || LuxView.cine || window.LuxVictory && LuxVictory.open; }

  /* La bulle se tient sous ce qui est affiché en haut : rien, puis le tour, puis les équipes (tuto.css). */
  function place() {
    function end(id) { return document.getElementById(id).getBoundingClientRect().bottom; }
    var left = lesson < 2 ? 0 : lesson < 4 ? end("hud-banner") : end("hud-left");
    var foot = document.getElementById("hud-foot").getBoundingClientRect(), bar = document.getElementById("hud-bar").getBoundingClientRect();
    guide.style.setProperty("--foot", Math.round(innerHeight - (bar.height ? Math.min(foot.top, bar.top) : foot.top)) + "px");
    guide.style.setProperty("--left-end", Math.round(left) + "px");
    guide.style.setProperty("--teams-end", Math.round(lesson > 3 ? Math.max(left, end("hud-right")) : left) + "px");
  }

  function tick() {
    if (lesson < 0 || leaving) return;
    place();
    var s = now();
    if (s.end) return;
    if (LuxView.play && LuxView.play.inspected) touched = LuxView.play.inspected;
    if (s.back && s.back()) { setStep(step - 1); return; }
    if (s.until()) {
      if (s.ask) { onward(); return; }
      if (s.free && !rested) { rested = 1; cheer(); return; }
      /* laisser finir le geste à l'écran avant de parler */
      if (!moving() && ++rested > 3) { if (LuxView.play) LuxView.play.inspect(null); onward(); }
      return;
    }
    if (s.keep && !moving() && selectedTokenId !== s.keep && !tokenById(s.keep).dead) selectToken(s.keep);
    if (s.free && state.winner) { retry(); return; }
    if (s.free && !moving()) assist();
    if (s.free && !lost) coach();
  }

  /* Perdu (ou égalité) : la mini-partie recommence. */
  function retry() {
    if (moving() || lost) return;
    lost = true;
    clearTimeout(quip);
    var mine = run;
    speak("Perdu cette fois. La partie recommence.", "");
    setTimeout(function () { if (mine === run && !leaving) start(lesson, true); }, 3200);
  }

  /* La fin de partie ne doit pas traîner. */
  function assist() {
    if (!helped && state.turn === "A" && state.turnCount >= 5 && state.objectives.B > 3) {
      helped = true; state.objectives.B = 3; renderBoard();
      speak("Je t'aide : leur objectif est presque détruit. Attaque-le !", "", "montre");
      held = performance.now() + 4500;
    }
  }

  /* L'objectif explose : début de la vraie cinématique de victoire, puis retour au guide. */
  function cheer() {
    if (state.winner !== "A" || !LuxView.options.cine || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var mine = run, end = performance.now() + 3200;
    LuxVictory.show(matchSummary());
    (function wait() {
      if (mine === run && LuxVictory.open && LuxVictory.step === "blow" && performance.now() < end) { setTimeout(wait, 60); return; }
      LuxVictory.close();
    })();
  }

  /* Les tours adverses avant le 3 contre 3 sont écrits d'avance : XIXZ frappe, puis il est gelé, puis KOGA avance. */
  async function foeTurn() {
    var mine = run, round = state.turnCount, pause = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    var act = { 1: function () { selectToken("B-xixz"); attackAt(6, 4); }, 3: function () { selectToken("B-koga"); moveToken("B-koga", 11, 5); } }[round];
    if (foePlayed === round) return;
    foePlayed = round;
    if (round === 3) join(foes(12));
    for (var todo = [act, endPlayerTurn], i = 0; i < 2; i++) {
      if (!todo[i]) continue;
      await pause(round > 1 ? 2400 : 1700);
      while (mine === run && !leaving && moving()) await pause(100);
      if (mine !== run || leaving) return;
      own = true;
      try { todo[i](); } finally { own = false; }
    }
  }

  /* Seul le geste demandé passe ; le 3 contre 3 est libre. */
  function guard(name, allowed) {
    var orig = window[name];
    window[name] = function () {
      if (tutorial && !own && lesson >= 0) {
        if (leaving) return;
        var s = now();
        if (!s || s.end || s.ask) return;
        if (!s.free && !allowed.apply(null, [s].concat([].slice.call(arguments)))) { wrong(); return; }
      }
      return orig.apply(this, arguments);
    };
  }
  function onCell(s, x, y) { var t = s.token && tokenById(s.token); return t ? t.x === x && t.y === y : !!s.cell && s.cell[0] === x && s.cell[1] === y; }
  /* Ce champion est-il celui que l'étape demande de toucher ? (play3d.js) */
  function wants(x, y) { var s = asked(); return !!s && !!s.token && onCell(s, x, y); }
  /* Et cette case ? Un champion debout devant elle ne doit pas prendre le clic. */
  function wantsCell(x, y) { var s = asked(); return !!s && !s.token && onCell(s, x, y); }
  /* Rien n'est encore choisi : la caméra s'approche de celui que Pat présente. */
  function zone() { var s = asked(), t = s && s.token && tokenById(s.token); return tutorial && t && lesson < COUNT - 1 ? [t.x, t.y] : null; }
  function asked() { var s = now(); return !s || s.end || s.ask ? null : s.free ? hint : s; }
  guard("cellClick", onCell);
  guard("attackAt", onCell);
  guard("handleTokenClick", function (s, t) { return s.token === t.id; });
  guard("useAbility", function (s) { return s.act === "ability"; });
  guard("endPlayerTurn", function (s) { return s.act === "end"; });
  var schedule = aiScheduleTurn, wipe = checkTeamWipe, undo = pushUndo, identity = teamIdentity;
  aiScheduleTurn = function () { if (tutorial && lesson !== COUNT - 1) { foeTurn(); return; } return schedule(); };
  checkTeamWipe = function () { if (!tutorial || lesson === COUNT - 1 || leaving) wipe(); };      // XIXZ éliminé, la partie continue
  pushUndo = function () { if (!tutorial) undo(); };
  teamIdentity = function (team) { return tutorial && team === "B" ? { name: "Entraînement", avatar: null, bot: true, number: null } : identity(team); };

  /* Pose le plateau : au départ, à la reprise, ou (`chained`, sans titre) quand le 3 contre 3 recommence. */
  function start(n, chained) {
    if (onlineMode || lanMode) return;
    run++;
    if (!tutorial) saved = { ai: aiTeams.slice(), difficulty: aiDifficulty, held: turnTimerHeld };
    tutorial = true; leaving = false; helped = lost = false; foePlayed = 0;
    if (dialog.open) dialog.close();
    document.getElementById("game-settings-screen").classList.remove("open");
    title(chained ? "" : "Apprendre à jouer");
    shade.classList.toggle("soft", !!chained);
    shade.classList.add("on");
    stopTurnTimer();
    lesson = n; step = 0;
    setAiTeams(["B"]);
    try { LESSONS[n].set(); } catch (e) { console.error(e); keep({ must: false }); leave(); return; }   // jamais bloqué sur l'écran de titre
    document.body.classList.add("tuto-on");
    document.getElementById("tuto-quit").hidden = owed();
    chapter(n);
    document.querySelector('[data-tab="board"]').click();
    LuxView.set("tactical");
    setStep(0);
    guide.hidden = false;
    wake();
    clearInterval(timer); timer = setInterval(tick, 120);
    var mine = run, since = performance.now();
    (function ready() {
      if (mine !== run) return;
      var l = LuxView.loading(), t = performance.now() - since;
      if (t < (chained ? 450 : 1300) || l.done < l.total && t < 15000) { setTimeout(ready, 100); return; }
      shade.classList.remove("on");
      if (step === 0 && now()) pat(moveFor(now().free && hint || now()), 1);      // le premier geste, caché jusque-là par le fondu
      if (step === 0 && zone()) LuxView.salut(now().token);
      LuxView.warm(LATER);
    })();
  }

  /* Rend la partie du joueur. Un tour de l'ordinateur en cours finit d'abord, sur la scène de la leçon. */
  function leave(then) {
    if (!tutorial || leaving) return;
    leaving = true; run++;
    clearInterval(timer); clearTimeout(quip);
    guide.hidden = true; mark.hidden = true;
    title("");
    shade.classList.remove("soft");
    shade.classList.add("on");
    if (LuxVictory.open) LuxVictory.close();
    if (!state.winner) state.winner = "draw";
    var since = performance.now();
    (function wait() {
      if ((aiRunning || busy) && performance.now() - since < 9000) { setTimeout(wait, 80); return; }
      aiRunning = false; busy = false;
      selectedTokenId = null; reachable = []; attackCells = []; undoStack = [];
      pendingAbility = pendingSpawn = pendingReplaceChoice = pendingDeathTile = null; replaceQueue = [];
      setAiTeams(saved.ai); aiDifficulty = saved.difficulty; turnTimerHeld = saved.held;
      calm(false);
      setActiveMap(HOME_MAP);
      LuxView.vider();
      state = load();
      lesson = step = -1;
      document.body.classList.remove("tuto-on");
      delete document.body.dataset.tuto;
      showHome();
      setHomeMenu(1);
      tutorial = false; leaving = false;
      if (!state.winner) renderBoard();
      shade.classList.remove("on");
      if (then) then();
    })();
  }
  var HOME_MAP = GAME.activeMap;

  /* ---------- repère doré ---------- */

  /* Le nom est écrit sous le repère : au début, personne ne sait encore qui est SCRAB. */
  /* Mini-partie : repère immédiat aux deux premières manches et pour finir le tour, puis seulement si le joueur hésite. */
  function shown() {
    var s = now();
    if (!s || !s.free) return s;
    return hint && !lost && (hint.act || state.turnCount <= 2 || performance.now() - hintAt > 4000) ? hint : null;
  }
  /* Tant que Pat parle, l'écran s'assombrit autour de ce qu'il montre. Dans la mini-partie, le
     temps de lire seulement : le joueur doit pouvoir regarder tout le plateau. */
  function light(p) {
    var s = now(), t = performance.now();
    if (!s || leaving || dialog.open || shade.classList.contains("on") || window.LuxVictory && LuxVictory.open) return null;
    var none = { x: innerWidth / 2, y: innerHeight / 2, w: 0, h: 0 }, o = state.objectivePos.B;
    if (lost || s.end) return none;
    if (moving()) return null;
    if (s.free) {
      if (t < held) return LuxHud.around([[o.x, o.y], [o.x, o.y, 1.4]], 40);
      if (!p || !hint || t - hintAt - (hint.act || state.turnCount <= 2 ? 0 : 4000) > 1500 + 45 * hint.say.length) return null;
      s = hint;
    }
    if (s.group) return LuxHud.around([].concat.apply([], s.group.map(tokenById).filter(Boolean).map(function (k) { return [[k.x, k.y], [k.x, k.y, 1.9]]; })), 34);
    if (!p) return s.ask ? none : null;
    if (p.w && !p.corps) return { x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h };
    var pts = [], c = s.token ? null : s.cell;
    /* le champion choisi, et celui dont on parle, de la tête aux pieds */
    [s.token, s.ask ? null : selectedTokenId, s.near].forEach(function (id) { var k = id && tokenById(id); if (k) pts.push([k.x, k.y], [k.x, k.y, LuxView.height(id)]); });
    if (c) pts.push([c[0] - 0.5, c[1] - 0.5], [c[0] + 0.5, c[1] + 0.5], [c[0] + 0.5, c[1] - 0.5], [c[0] - 0.5, c[1] + 0.5]);
    if (c && s.tag) pts.push([c[0], c[1], 1.4]);
    if (c && s.wide) reachable.forEach(function (k) { pts.push(k); });
    return LuxHud.around(pts, 34);
  }
  /* La bulle se resserre pour ne pas couvrir ce que Pat montre (ordinateur). */
  function room(box) {
    var g = guide.getBoundingClientRect(), wide = 400;
    if (box && box.w && box.y < g.bottom && box.y + box.h + 30 > g.top && box.x > 200) wide = Math.max(300, Math.min(400, box.x + box.w / 2 - Math.max(box.w / 2, 62) - g.left - 8));
    guide.style.setProperty("--room", Math.round(wide) + "px");
  }
  function follow() {
    requestAnimationFrame(follow);
    var s = now(), p = null, text = "";
    if (s && !leaving && !s.end && !moving() && !s.until() && !dialog.open && !shade.classList.contains("on") && (s = shown())) {
      if (s.act) {
        var b = document.querySelector(s.act === "end" ? "#next-turn" : '#hud [data-act="' + s.act + '"]'), r = b && b.getBoundingClientRect();
        if (r && r.width) p = { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width + 14, h: r.height + 14 };
      } else {
        var t = s.token && tokenById(s.token), c = t ? [t.x, t.y] : s.cell;
        if (t) {      // un champion : l'anneau l'entoure de la tête aux pieds, sans rien cacher de lui
          var q = LuxHud.around([[t.x, t.y, 0.05], [t.x, t.y, LuxView.height(t.id)]], 0), e = Math.max(44, q.h);
          p = { x: q.x + q.w / 2, y: q.y + q.h / 2, w: e * 0.86, h: e + 22, corps: true };
        } else if (c) p = LuxView.spot(c[0], c[1], 0.1);
        text = t ? nameOf(t) : s.tag;
      }
    }
    if (tutorial || dimmed) { var box = light(p); LuxHud.dim(box); dimmed = !!box; if (box) room(box); }
    mark.hidden = !p;
    if (!p) return;
    mark.classList.toggle("flat", !!p.w); mark.classList.toggle("corps", !!p.corps);
    mark.style.width = p.w ? p.w + "px" : ""; mark.style.height = p.h ? p.h + "px" : "";
    mark.style.left = p.x + "px"; mark.style.top = p.y + "px";
    var tag = mark.firstElementChild;
    if (tag.textContent !== (text || "")) tag.textContent = text || "";
  }
  requestAnimationFrame(follow);

  /* ---------- fenêtres : accueil, reprise, cadeau ---------- */

  var PAT = '<canvas class="tuto-pat" width="200" height="210" aria-hidden="true"></canvas>';
  function page(kind, html) {
    dialog.dataset.page = kind; body.innerHTML = html;
    if (!dialog.open) dialog.showModal();
    if (kind === "hello" || kind === "play") pat("content", 0);
    var f = body.querySelector("[autofocus]"); if (f) f.focus();
  }
  function hello() {
    page("hello", PAT + '<div class="tuto-talk"><h2 id="tuto-title">Pat</h2><p>Bienvenue ! Je m\'appelle Pat. ' + (owed() ? "Avant ta première partie, je t'apprends à jouer. Ça prend deux minutes." : "Je vais t'apprendre à jouer, pas à pas.") + '</p>' +
      '<div class="tuto-buttons"><button type="button" class="tuto-gold" data-tuto="begin" autofocus>C\'est parti</button>' + later() + '</div></div>');
  }
  function later() { return owed() ? "" : '<button type="button" data-tuto="close">Plus tard</button>'; }
  /* Une seule suite : première fois, elle démarre ; interrompue, elle reprend où elle en était.
     Gagnée, elle peut se refaire en entier. */
  function enter() {
    var done = progress().done;
    if (LuxView.prepare) LuxView.prepare(START, FIELD);
    if (!done) hello();
    else if (done < COUNT) resume(done);
    else again();
  }
  function resume(done) {
    page("hello", PAT + '<div class="tuto-talk"><h2 id="tuto-title">Pat</h2><p>La partie t\'attend là où tu l\'as laissée. On continue ?</p>' +
      '<div class="tuto-buttons"><button type="button" class="tuto-gold" data-tuto="resume" autofocus>Reprendre</button><button type="button" data-tuto="begin">Recommencer</button>' + later() + '</div></div>');
  }
  function again() {
    page("hello", PAT + '<div class="tuto-talk"><h2 id="tuto-title">Pat</h2><p>Tu sais déjà jouer. On refait la partie ensemble ?</p>' +
      '<div class="tuto-buttons"><button type="button" class="tuto-gold" data-tuto="begin" autofocus>C\'est parti</button><button type="button" data-tuto="close">Plus tard</button></div></div>');
  }
  function gift() {
    page("gift", '<h2 id="tuto-title">Nouvelle photo de profil !</h2><svg class="tuto-photo" viewBox="0 0 68 68" aria-hidden="true"><use href="#avatar-guide"/></svg>' +
      "<p>Bravo, tu sais jouer ! Voici ta récompense.</p>" +
      '<div class="tuto-buttons"><button type="button" class="tuto-gold" data-tuto="photo" autofocus>Utiliser cette photo</button><button type="button" data-tuto="play">Plus tard</button></div>');
  }
  function play() {
    /* nouveau joueur : Pat lui présente d'abord le menu (visite.js) */
    if (window.LuxVisite && !progress().tour) { dialog.close(); LuxVisite.tour(); return; }
    page("play", PAT + '<div class="tuto-talk"><h2 id="tuto-title">Pat</h2><p>Tu connais les bases. Prêt pour une vraie partie ?</p>' +
      '<div class="tuto-buttons"><button type="button" class="tuto-gold" data-tuto="ai" autofocus>Jouer contre l\'IA</button><button type="button" data-tuto="close">Menu principal</button></div></div>');
  }

  dialog.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    var act = b.dataset.tuto;
    if (act === "begin") start(0);
    else if (act === "resume") start(Math.min(progress().done, COUNT - 1));
    else if (act === "photo") { setProfileAvatar("guide"); play(); }
    else if (act === "play") play();
    else if (act === "ai") { dialog.close(); setGameMode("ai"); document.getElementById("home-play-main").click(); }
    else dialog.close();
  });
  dialog.addEventListener("keydown", function (e) { e.stopPropagation(); });
  dialog.addEventListener("cancel", function (e) { if (owed()) e.preventDefault(); });      // fermée quand même, elle se rouvre (offer)
  dialog.addEventListener("close", function () { keep({ seen: true }); });

  document.getElementById("tuto-next").addEventListener("click", function () {
    if (leaving) return;
    if (now() && now().ask) passed = true;
    else if (now() && now().end) leave(gift);
  });
  document.getElementById("tuto-quit").addEventListener("click", function () { leave(); });
  document.getElementById("home-learn").addEventListener("click", function (e) { e.stopPropagation(); if (!onlineMode && !lanMode) enter(); });

  document.getElementById("settings-learn-open").addEventListener("click", enter);
  entries();

  /* Nouveau joueur : le didacticiel s'ouvre tout seul à l'accueil, et revient tant qu'il n'est pas gagné. Invité par un
     ami ou en pleine partie en ligne, il rejoint d'abord la partie : le didacticiel l'attend à son retour au menu. */
  var invited = /[?&#](salon|room|code|join)=/i.test(location.href), loaded = Date.now();
  var offer = setInterval(function () {
    if (!owed()) { clearInterval(offer); return; }
    if (tutorial || leaving || document.hidden || !isOnHome() || onlineMode || lanMode || document.querySelector("dialog[open], #draft-screen.open, #home-screen.booting")) return;
    if ((invited || onlineGoal) && Date.now() - loaded < 15000) return;      // la fenêtre en ligne va s'ouvrir
    enter();
  }, 400);
  document.getElementById("online-dialog").addEventListener("close", function () { invited = false; });

  window.LuxTuto = { open: enter, pat: pat, keep: keep, progress: progress, get must() { return progress().must === true; }, get learned() { return progress().done >= COUNT; }, start: start, leave: leave, wants: wants, wantsCell: wantsCell, zone: zone, get lesson() { return lesson; }, get step() { return step; }, lessons: LESSONS };
})();
