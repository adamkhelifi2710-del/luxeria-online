const STORAGE_KEY = "boardgame_tracker_v2";

/* Équipes du mode 4 joueurs. Les autres modes n'utilisent que A et B. */
const TEAMS = ["A", "B", "C", "D"];
const TEAM_COLORS = {
  A: "#ffc93a",
  B: "#9b55ff",
  C: "#43d9a3",
  D: "#4f8cff"
};
function teamMap(value) {
  const out = {};
  /* Une liste est copiée pour chaque équipe : partagée, un ajout chez l'une
     apparaîtrait chez toutes (les réserves étaient ainsi mélangées). */
  TEAMS.forEach((p) => {
    out[p] = typeof value === "function" ? value(p) : Array.isArray(value) ? value.slice() : value;
  });
  return out;
}

/* ---- Versions du jeu : chaque champion appartient explicitement à sa version ----
   V0.1 : les 10 premiers, V1 : +5 champions, V1.X : +5 champions. */
const VERSION_V01_CHAMPIONS = ["braut", "vini", "abyss", "xixz", "jay", "ad", "cazou", "prince", "scrab", "koga"];
const VERSION_V1_CHAMPIONS = VERSION_V01_CHAMPIONS.concat(["se7en", "moms", "ark", "calix", "dicrum"]);
const VERSION_V1X_CHAMPIONS = VERSION_V1_CHAMPIONS.concat(["rapido", "betta", "fakie", "guard", "ranium"]);
const VERSION_CHAMPIONS = {
  "v0.1": VERSION_V01_CHAMPIONS,
  "v1": VERSION_V1_CHAMPIONS,
  "v1x": VERSION_V1X_CHAMPIONS
};
/* V1 et V1.X sont mises de côté : la V0.1 est le jeu, les autres demandent ce code
   (le même dans server/rooms.js). Revenir à la V0.1 les verrouille de nouveau. */
const VERSION_CODE = "4322";
function versionUnlocked() {
  try { return localStorage.getItem("luxeriaVersionCode") === VERSION_CODE; } catch (e) { return false; }
}
function getGameVersion() {
  try {
    const v = localStorage.getItem("luxeriaVersion");
    return VERSION_CHAMPIONS[v] && versionUnlocked() ? v : "v0.1";
  } catch (e) { return "v0.1"; }
}
function applyVersionRoster() {
  const all = GAME.allCharacters || GAME.characters.slice();
  GAME.allCharacters = all;
  const ids = VERSION_CHAMPIONS[getGameVersion()];
  const byId = new Map(all.map((c) => [c.id, c]));
  GAME.characters = ids.map((id) => byId.get(id)).filter(Boolean);
  return GAME.characters;
}
applyVersionRoster();

let state = load();
/* Une partie sauvegardée avec une autre version ne doit pas réintroduire
   des champions absents de la version courante. Les anciennes sauvegardes
   pouvaient contenir deux fois la même classe dans une équipe : on répare la
   liste en gardant le premier champion de chaque classe, sans effacer la
   partie. */
(function sanitizeStateForVersion() {
  const allowed = new Set(GAME.characters.map((c) => c.id));
  const roleOf = (id) => {
    const c = GAME.characters.find((x) => x.id === id);
    return c ? c.role : id;
  };
  const used = [].concat(
    Object.keys(state.decks || {}).reduce((a, k) => a.concat(state.decks[k] || []), []),
    Object.keys(state.starters || {}).reduce((a, k) => a.concat(state.starters[k] || []), []),
    (state.tokens || []).map((t) => t.charId),
    Object.keys(state.reserve || {}).reduce((a, k) => a.concat((state.reserve[k] || []).map((r) => r.charId)), [])
  );
  if (used.some((id) => id && !allowed.has(id))) { state = defaultState(); return; }

  const dedupe = (list, getId) => {
    const seen = new Set();
    return (list || []).filter((entry) => {
      const id = getId(entry);
      if (!id || !allowed.has(id)) return false;
      const role = roleOf(id);
      if (seen.has(role)) return false;
      seen.add(role);
      return true;
    });
  };
  TEAMS.forEach((p) => {
    state.decks[p] = dedupe(state.decks[p], (id) => id);
    state.starters[p] = dedupe(state.starters[p], (id) => id);
    state.reserve[p] = dedupe(state.reserve[p], (r) => r.charId);
    state.placingQueue[p] = dedupe(state.placingQueue[p], (id) => id);
  });
  const tokenRoles = {};
  state.tokens = (state.tokens || []).filter((t) => {
    if (!t || !allowed.has(t.charId)) return false;
    const key = String(t.player) + "|" + roleOf(t.charId);
    if (tokenRoles[key]) return false;
    tokenRoles[key] = true;
    return true;
  });
})();

/* Une seule finalisation par partie, quel que soit le chemin de victoire. */
let gameStatsFinalized = false;
let selectedTokenId = null;
let reachable = [];
let attackCells = [];
let pendingAbility = null;
let pendingSpawn = null;
/* Choix du remplaçant en cours (le propriétaire du champion éliminé choisit).
   Pendant ce temps, la partie est figée et aucune élimination d'équipe n'est
   déclarée : le remplaçant n'est pas encore posé. */
let pendingReplaceChoice = null;
/* Case que KOGA laisse en tombant : { x, y, player } tant que son joueur choisit. */
let pendingDeathTile = null;
let deathTileDone = Promise.resolve();
let editMode = false;
/* Champions éliminés qui attendent leur remplaçant : un seul se choisit et se pose à la fois. */
let replaceQueue = [];
let busy = false;
let undoStack = [];
let buildMode = null;

/* ---- Mode IA : une ou plusieurs équipes peuvent être contrôlées par l'IA.
   En 4 joueurs, les équipes non prises par un humain sont attribuées à l'IA. ---- */
let tutorial = false;            /* leçon en cours (tuto.js) : rien n'est sauvegardé ni compté */
let aiMode = false;
let aiPlayer = "B";
let aiTeams = [];
let humanTeams = ["A", "B"];
function setAiTeams(list) {
  aiTeams = (list || []).slice();
  aiPlayer = aiTeams[0] || "B";
  aiMode = aiTeams.length > 0;
  numberBots(aiTeams, botNumbers);
}
/* Chaque IA s'appelle « Bot 1 » à « Bot 10 » : numéro tiré au sort, gardé tant
   qu'elle joue. En ligne, il vient du serveur (server/rooms.js). */
const botNumbers = {};
function numberBots(teams, numbers) {
  Object.keys(numbers).forEach((p) => { if (!teams.includes(p)) delete numbers[p]; });
  teams.forEach((p) => {
    if (numbers[p]) return;
    const free = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter((n) => !Object.values(numbers).includes(n));
    numbers[p] = free[Math.floor(Math.random() * free.length)];
  });
}
function isAiTeam(player) {
  return aiMode && aiTeams.indexOf(player) >= 0;
}
let aiDifficulty = "intermediaire";      // ou "confirme" ; "facile" : didacticiel, "extreme" : finale de l'histoire
let aiRunning = false;
let aiAutoChoice = undefined;

/* ---- Partie en ligne ----
   Le navigateur est toujours "client" ; "host" est le serveur, qui exécute ce
   même fichier (server/host.js). lanMode est vrai pendant une partie en ligne. */
let lanMode = false;
let lanRole = null;
let lanApplying = false;        /* vrai sur le serveur : les règles s'appliquent ici */
let lanAskTarget = null;        /* serveur : équipe dont l'action est en cours */
let onlineMode = false;
let onlineWs = null;
let onlineSetupPhase = false;
let onlineTeam = null;          /* équipe contrôlée sur cette machine (A/B/C/D) */

/* Remplacées par le serveur : diffusion de l'état et question à un joueur. */
function lanBroadcast() {}
function relayAskLocal() { return Promise.resolve(null); }
function lanMustRelayAsk() { return lanMode && lanRole === "host"; }

let turnTimerInterval = null;
let turnTimerTimeout = null;
let turnTimerRemaining = 0;
let turnTimerKey = "";                 // manche et équipe du temps restant
let turnTimerHeld = false;   /* chronomètre arrêté par le joueur pour ce tour */
let lanAnims = [];           /* serveur : animations à transmettre avec le prochain état */

const SE7EN_DEBUG_7 = false;
const MOMS_MAX_TRANSFUSION = 8;

function cAtkOf(charId) {
  const c = charById(charId);
  return c ? c.atk : 0;
}

/* Effet visuel sur une case (portail, poison, mur…), dessiné par la vue 3D. */
function fxCell(x, y, kind) { luxAnim("cell", { x, y, fx: kind }); }

/* Passerelle vers la vue 3D : événements d'animation (aucune règle de jeu). */
function luxAnim(kind, detail) {
  /* Le serveur transmet l'événement aux joueurs, avec l'état. */
  if (lanMode && lanRole === "host") {
    lanAnims.push(Object.assign({ kind }, detail || {}));
    if (lanAnims.length > 80) lanAnims.shift();
  }
  try {
    document.dispatchEvent(new CustomEvent("luxeria:anim", {
      detail: Object.assign({ kind }, detail || {})
    }));
  } catch (e) {
    /* Pas de CustomEvent / pas de vue 3D : sans effet. */
  }
}

/* Temps laissé au geste avant que le coup ne prenne effet. */
function afterStrike(then, ms) {
  setTimeout(then, ms || 470);
}

const CUSTOM_MAP_KEY = "boardgame_map_custom_v1";
const FIXED_MAPS_KEY = "boardgame_map_fixed_v1";
const LEGACY_FIXED_FIRST_KEY = "boardgame_map_fixed_map1_v1";

function loadFixedMaps() {
  try {
    return JSON.parse(localStorage.getItem(FIXED_MAPS_KEY)) || {};
  } catch (e) {
    return {};
  }
}

function migrateLegacyFixed() {
  try {
    const legacy = JSON.parse(localStorage.getItem(LEGACY_FIXED_FIRST_KEY));
    if (legacy && GAME.maps.map1) {
      const all = loadFixedMaps();
      if (!all.map1) all.map1 = legacy;
      localStorage.setItem(FIXED_MAPS_KEY, JSON.stringify(all));
      localStorage.removeItem(LEGACY_FIXED_FIRST_KEY);
    }
  } catch (e) {}
}

/* Utilisé par l'éditeur pour reconnaître une arène 4J vide. Les surcharges
   locales des terrains officiels sont désormais toutes supprimées au chargement
   (voir migrateBlankArena) : les terrains sont identiques sur tous les appareils. */
function isBlankMapOverride(o) {
  if (!o) return false;
  const empty = (a) => !Array.isArray(a) || a.length === 0;
  return empty(o.edges) && empty(o.fire) && empty(o.heal) && empty(o.speed) && empty(o.void);
}

/* Terrains officiels (ceux livrés dans data.js + maps.js) : aucune
   personnalisation locale ne doit les faire différer d'un appareil à l'autre.
   On purge donc TOUTES les surcharges enregistrées pour ces terrains, pas
   seulement map4. Les terrains créés par l'utilisateur (NEW_MAPS_KEY) restent
   locaux et ne sont pas concernés. */
function sharedMapIds() {
  return Object.keys(GAME.maps).filter((id) => id === "map4" || (GAME.maps[id] && !isUserMap(id)));
}

function migrateBlankArena() {
  try {
    const all = loadFixedMaps();
    let fixedChanged = false;
    if (all.map4) {
      delete all.map4;
      fixedChanged = true;
    }
    sharedMapIds().forEach((id) => {
      if (id !== "map4" && all[id]) {
        delete all[id];
        fixedChanged = true;
      }
    });
    if (fixedChanged) localStorage.setItem(FIXED_MAPS_KEY, JSON.stringify(all));

    const custom = loadCustomMaps();
    let customChanged = false;
    if (custom.map4) {
      delete custom.map4;
      customChanged = true;
    }
    sharedMapIds().forEach((id) => {
      if (id !== "map4" && custom[id]) {
        delete custom[id];
        customChanged = true;
      }
    });
    if (customChanged) localStorage.setItem(CUSTOM_MAP_KEY, JSON.stringify(custom));
  } catch (e) {}
}

function applyFixedMaps() {
  migrateLegacyFixed();
  migrateBlankArena();
  const all = loadFixedMaps();
  Object.keys(all).forEach((mapId) => {
    const fixed = all[mapId];
    const m = GAME.maps[mapId];
    if (!m || !fixed) return;
    if (Array.isArray(fixed.edges)) m.edgesWalls = fixed.edges.slice();
    if (Array.isArray(fixed.fire)) m.fireCells = fixed.fire.map((p) => p.slice());
    if (Array.isArray(fixed.heal)) m.healCells = fixed.heal.map((p) => p.slice());
    if (Array.isArray(fixed.speed)) m.speedCells = fixed.speed.map((p) => p.slice());
    if (Array.isArray(fixed.void)) m.voidCells = fixed.void.map((p) => p.slice());
    if (fixed.name) m.name = fixed.name;
    if (fixed.startZones) m.startZones = Object.assign({}, m.startZones, fixed.startZones);
    if (GAME.activeMap === mapId) {
      GAME.edgeSet = new Set(m.edgesWalls);
      GAME.fireCells = m.fireCells;
      GAME.startZones = m.startZones;
      GAME.objectives = m.objectives;
    }
  });
}

function loadCustomMaps() {
  try {
    return JSON.parse(localStorage.getItem(CUSTOM_MAP_KEY)) || {};
  } catch (e) {
    return {};
  }
}

function applyCustomMapFor(name) {
  const m = GAME.maps[name];
  if (!m) return;
  /* Terrains officiels : jamais de surcharge locale, sinon ils diffèrent
     entre le PC, le téléphone et la tablette. */
  if (sharedMapIds().indexOf(name) >= 0) return;
  const custom = loadCustomMaps()[name];
  if (custom && Array.isArray(custom.edges) && !(name === "map4" && isBlankMapOverride(custom))) {
    m.edgesWalls = custom.edges.slice();
    m.fireCells = (custom.fire || []).map((p) => p.slice());
    m.healCells = (custom.heal || []).map((p) => p.slice());
    m.speedCells = (custom.speed || []).map((p) => p.slice());
    m.voidCells = (custom.void || []).map((p) => p.slice());
    if (custom.startZones) m.startZones = Object.assign({}, m.startZones, custom.startZones);
  }
  if (GAME.activeMap === name) {
    GAME.edgeSet = new Set(m.edgesWalls);
    GAME.fireCells = m.fireCells;
    GAME.startZones = m.startZones;
    GAME.objectives = m.objectives;
  }
}

const NEW_MAPS_KEY = "boardgame_map_new_v1";

function loadNewMaps() {
  try {
    return JSON.parse(localStorage.getItem(NEW_MAPS_KEY)) || {};
  } catch (e) {
    return {};
  }
}

function isUserMap(id) {
  return id ? Object.prototype.hasOwnProperty.call(loadNewMaps(), id) : false;
}

function makeDefaultZones() {
  return {
    A: [[0,3],[1,3],[2,3],[0,4],[1,4],[2,4],[0,5],[1,5],[2,5],[0,6],[1,6],[2,6]],
    B: [[14,3],[13,3],[12,3],[14,4],[13,4],[12,4],[14,5],[13,5],[12,5],[14,6],[13,6],[12,6]]
  };
}

/* duel : 15×10, pour Objectif et Rampage. Sinon une arène carrée 15×15 pour 4 équipes,
   avec ses 4 zones de départ (A en haut, B à droite, C en bas, D à gauche). */
function createBlankMap(name, duel) {
  const id = "user-" + Date.now();
  const cols = 15;
  const rows = duel ? 10 : 15;
  const tiles = [];
  for (let y = 0; y < rows; y++) tiles.push(new Array(cols).fill(0));
  const map = {
    id,
    name: name || "Nouveau terrain",
    cols,
    rows,
    tiles,
    edgesWalls: [],
    fireCells: [],
    healCells: [],
    speedCells: [],
    voidCells: [],
    startZones: {},
    objectives: {
      A: { x: 2, y: 1, hp: 20 },
      B: { x: 12, y: 1, hp: 20 }
    }
  };
  map.startZones = duel ? makeDefaultZones() : centeredSideZones(map);
  return map;
}

function saveUserMap(id) {
  const m = GAME.maps[id];
  if (!m || !isUserMap(id)) return false;
  const store = loadNewMaps();
  store[id] = {
    id,
    name: m.name,
    cols: m.cols,
    rows: m.rows,
    tiles: (m.tiles || []).map((r) => r.slice()),
    edgesWalls: (m.edgesWalls || []).slice(),
    fireCells: (m.fireCells || []).map((p) => p.slice()),
    healCells: (m.healCells || []).map((p) => p.slice()),
    speedCells: (m.speedCells || []).map((p) => p.slice()),
    voidCells: (m.voidCells || []).map((p) => p.slice()),
    startZones: m.startZones,
    objectives: m.objectives,
    monde: m.monde
  };
  localStorage.setItem(NEW_MAPS_KEY, JSON.stringify(store));
  return true;
}

function deleteUserMap(id) {
  const store = loadNewMaps();
  if (!store[id]) return false;
  delete store[id];
  localStorage.setItem(NEW_MAPS_KEY, JSON.stringify(store));
  return true;
}

function loadUserMapsIntoGame() {
  const store = loadNewMaps();
  Object.keys(store).forEach((id) => {
    GAME.maps[id] = store[id];
  });
}

applyFixedMaps();
applyCustomMapFor(GAME.activeMap);
loadUserMapsIntoGame();
migrateFourZoneMaps();
/* La partie est relue avant les terrains du joueur : sur l'un d'eux, elle reprend bien
   sur le sien, et pas avec les murs de la Vallée. */
if (state.mapName !== GAME.activeMap && GAME.maps[state.mapName]) setActiveMap(state.mapName);

function defaultState() {
  return {
    mapName: GAME.activeMap,
    decks: teamMap([]),
    starters: teamMap([]),
    reserve: teamMap([]),
    tokens: [],
    walls: [],
    arkWalls: [],
    guardZones: [],
    objectives: teamMap((p) => GAME.objectives[p] ? GAME.objectives[p].hp : 20),
    objectivePos: teamMap(null),
    phase: "placement",
    placement: teamMap(false),
    placingPlayer: "A",
    placingStage: "objective",
    placingQueue: teamMap([]),
    turn: "A",
    turnCount: 1,
    shrinkStep: 0,
    log: [],
    healingBlocked: false,
    rapidoBuff: null,
    bettaCharges: 2,
    scrabTriggered: {},
    specialCells: [],
    score: {},
    swapCd: teamMap(0),
    activatedTokenId: null,
    activatedTokenIds: [],
    actionsLeft: 1,
    mode: "classic",
    winner: null
  };
}

/* Mode Rampage : 3 champions contre 3, sans réserve ni objectif. La partie se
   gagne en éliminant tous les champions adverses ; à chaque élimination, les
   alliés du champion tombé remontent à 75 % de leurs PV (arrondi au supérieur). */
function isRampage() {
  return state.mode === "rampage";
}

/* Mode 4 joueurs : 4 équipes (A, B, C, D) de 4 champions, 2 actions par tour,
   sans réserve ni objectif. Local uniquement (hot-seat). */
function isQuad() {
  return state.mode === "quad";
}
function activeTeams() {
  return isQuad() ? TEAMS : ["A", "B"];
}
function noReserveMode() {
  return isRampage() || isQuad();
}
function maxActionsPerTurn() {
  return isQuad() || siegeRush() ? 2 : 1;
}
/* Siège : les assiégeants jouent deux champions par tour, le joueur un seul. */
function siegeRush() { return !!(state.story && state.story.siege) && state.turn === "B"; }
function currentActionsLeft() {
  if (!isQuad() && !siegeRush()) return 1;
  if (typeof state.actionsLeft === "number") return state.actionsLeft;
  return Math.max(0, maxActionsPerTurn() - (state.activatedTokenIds || []).length);
}
function nextTeam(player) {
  const teams = activeTeams();
  const i = teams.indexOf(player);
  return teams[(i + 1) % teams.length];
}
function mapHasFourZones() {
  const z = GAME.startZones || {};
  return !!(z.C && z.D);
}

/* Zones 5×3 centrées sur chaque côté du terrain (A haut, B droite,
   C bas, D gauche). Sur les côtés verticaux, la zone est pivotée : 3 de large
   et 5 de long. */
function centeredSideZones(m) {
  const longH = Math.min(5, m.cols);
  const shortH = Math.min(3, m.rows);
  const shortV = Math.min(3, m.cols);
  const longV = Math.min(5, m.rows);
  return {
    A: rectZone(Math.floor((m.cols - longH) / 2), 0, longH, shortH),
    B: rectZone(m.cols - shortV, Math.floor((m.rows - longV) / 2), shortV, longV),
    C: rectZone(Math.floor((m.cols - longH) / 2), m.rows - shortH, longH, shortH),
    D: rectZone(0, Math.floor((m.rows - longV) / 2), shortV, longV)
  };
}

/* Complète une arène carrée 15×15 avec les zones C et D si elles manquent.
   Cela répare les terrains créés avec l'ancien modèle à 2 zones sans toucher
   aux zones A et B déjà personnalisées. Renvoie true si la carte a changé. */
function ensureFourStartZones(m) {
  if (!m || m.cols !== 15 || m.rows !== 15) return false;
  const zones = m.startZones || (m.startZones = {});
  const centered = centeredSideZones(m);
  let changed = false;
  ["A", "B", "C", "D"].forEach((p) => {
    if (!Array.isArray(zones[p]) || !zones[p].length) {
      zones[p] = centered[p];
      changed = true;
    }
  });
  return changed;
}

/* Migration au chargement : les arènes 15×15 existantes (y compris les
   terrains utilisateur) récupèrent leurs 4 zones de départ. */
function migrateFourZoneMaps() {
  Object.keys(GAME.maps).forEach((id) => {
    const m = GAME.maps[id];
    if (!ensureFourStartZones(m)) return;
    if (isUserMap(id)) saveUserMap(id);
    if (GAME.activeMap === id) GAME.startZones = m.startZones;
  });
}

function rampageFloor(hp) {
  return Math.ceil(hp * 0.75);
}

function save() {
  if (tutorial || lanMode && lanRole === "client") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.assign({}, state, { waiting: waitingChoice() })));
  } catch (e) {}
}

/* Choix en suspens (case de KOGA, remplaçant, cible d'une capacité) : gardé dans
   la sauvegarde pour être redemandé par resumeGame() si la page est rechargée. */
function waitingChoice() {
  const ps = pendingSpawn && pendingSpawn.mode === "replace" ? pendingSpawn : null;
  const dead = pendingReplaceChoice || (ps && { player: ps.player, deadTokenId: ps.tokenId, charId: ps.charId });
  const refund = pendingAbility && pendingAbility.refund;
  if (!dead && !pendingDeathTile && !refund && !replaceQueue.length) return state.waiting;
  return { replace: dead || undefined, queue: replaceQueue.length ? replaceQueue.slice() : undefined, grave: pendingDeathTile || undefined, refund: refund || undefined };
}
function pushUndo() {
  if (busy) return;
  undoStack.push({ human: !aiHasHand(), snap: JSON.stringify(state) });
  if (undoStack.length > 50) undoStack.shift();
}
/* Revenir au milieu du tour d'un ordinateur le laisserait figé : on ne reprend
   que là où un joueur avait la main. */
function aiHasHand() {
  return aiMode && isAiTeam(state.phase === "placement" ? state.placingPlayer : state.turn);
}
function canUndo() { return undoStack.some((u) => u.human); }

function undoLast() {
  if (editMode) { undoEdit(); return; }
  if (lanMode && lanRole === "client") return;
  if (busy) return;
  if (aiBlocksInput()) return;
  /* Annulation pendant le draft : retire le dernier champion choisi. */
  if (buildMode && buildMode.draft && buildMode.draftHistory && buildMode.draftHistory.length) {
    /* Les choix de l'IA qui ont suivi sont repris aussi : on revient toujours
       au dernier choix d'un joueur humain. */
    if (!buildMode.draftHistory.some((h) => !isAiTeam(h.player))) return;
    let last;
    do {
      last = buildMode.draftHistory.pop();
      const idx = state.decks[last.player].lastIndexOf(last.charId);
      if (idx >= 0) state.decks[last.player].splice(idx, 1);
      buildMode.pickCount = last.prevPickCount;
      buildMode.player = last.prevPlayer;
    } while (isAiTeam(last.player));
    save();
    renderBuild();
    return;
  }
  /* Annulation pendant la sélection des titulaires : déselectionne le dernier chip. */
  const starterDlg = document.getElementById("starter-dialog");
  if (starterDlg && starterDlg.open && window._starterPickHistory && window._starterPickHistory.length) {
    const last = window._starterPickHistory.pop();
    if (last && last.classList.contains("picked")) last.classList.remove("picked");
    const confirmBtn = document.getElementById("starter-confirm");
    if (confirmBtn && typeof updateStarterConfirm === "function") updateStarterConfirm();
    return;
  }
  /* Équipe composée librement : retire le dernier champion pris. */
  if (buildMode) {
    const deck = state.decks[buildMode.player] || [];
    if (!buildMode.draft && deck.length) removeFromBuild(deck[deck.length - 1]);
    return;
  }
  if (!canUndo()) {
    alert("Rien à annuler.");
    return;
  }
  let last;
  do last = undoStack.pop(); while (!last.human);
  const snap = JSON.parse(last.snap);
  Object.keys(state).forEach((k) => delete state[k]);
  Object.assign(state, snap);
  selectedTokenId = null;
  reachable = [];
  attackCells = [];
    pendingAbility = null;
    pendingSpawn = null;
    pendingReplaceChoice = null;
    replaceQueue = [];
    pendingDeathTile = null;
    busy = false;
  save();
  log("↩︎ Action annulée.");
  renderBoard();
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.decks) {
        if (parsed.mapName && GAME.maps[parsed.mapName]) setActiveMap(parsed.mapName);
        parsed.walls = parsed.walls || [];
        parsed.arkWalls = (parsed.arkWalls || []).map((w) => (typeof w === "string" ? { key: w, hp: 1 } : w));
        parsed.guardZones = parsed.guardZones || [];
        parsed.decks = Object.assign(teamMap([]), parsed.decks || {});
        parsed.starters = Object.assign(teamMap([]), parsed.starters || {});
        parsed.reserve = Object.assign(teamMap([]), parsed.reserve || {});
        parsed.objectives = Object.assign(teamMap((p) => GAME.objectives[p] ? GAME.objectives[p].hp : 20), parsed.objectives || {});
        parsed.objectivePos = Object.assign(teamMap(null), parsed.objectivePos || {});
        parsed.phase = parsed.phase || (parsed.tokens && parsed.tokens.length ? "playing" : "placement");
        parsed.placement = Object.assign(teamMap(false), parsed.placement || {});
        parsed.placingPlayer = parsed.placingPlayer || "A";
        parsed.placingStage = parsed.placingStage || "objective";
        parsed.placingQueue = Object.assign(teamMap([]), parsed.placingQueue || {});
        parsed.turnCount = parsed.turnCount || 1;
        parsed.shrinkStep = parsed.shrinkStep || 0;
        TEAMS.forEach((p) => {
          if ((parsed.tokens || []).some((t) => t.player === p)) parsed.placement[p] = true;
        });
        parsed.rapidoBuff = parsed.rapidoBuff || null;
        parsed.bettaCharges = typeof parsed.bettaCharges === "number"
          ? parsed.bettaCharges
          : Math.max(0, 2 - (parsed.bettaTagUses || 0));
        parsed.scrabTriggered = parsed.scrabTriggered || {};
        parsed.specialCells = parsed.specialCells || [];
        parsed.score = parsed.score || {};
        parsed.swapCd = Object.assign(teamMap(0), parsed.swapCd || {});
        parsed.mode = (parsed.mode === "rampage" || parsed.mode === "quad") ? parsed.mode : "classic";
        parsed.activatedTokenIds = parsed.activatedTokenIds ||
          (parsed.activatedTokenId ? [parsed.activatedTokenId] : []);
        parsed.actionsLeft = typeof parsed.actionsLeft === "number"
          ? parsed.actionsLeft
          : Math.max(0, (parsed.mode === "quad" ? 2 : 1) - parsed.activatedTokenIds.length);
        parsed.winner = parsed.winner || null;
        parsed.tokens.forEach((t) => {
          t.cd = t.cd || 0;
          t.hasMoved = t.hasMoved || false;
          t.hasAttacked = t.hasAttacked || false;
          t.abilityUsed = t.abilityUsed || false;
          t.buffs = t.buffs || { abyss: false, braut: false };
          if (t.buffs.abyss) t.cd = 0;                    // ancienne sauvegarde : la recharge courait dès l'activation
          t.scrabTaken = t.scrabTaken || 0;
          t.poison = t.poison || 0;
          t.jayAura = t.jayAura || false;
          t.jayAuraTurns = t.jayAuraTurns || 0;
          t.rainActive = t.rainActive || false;
          t.healCellUsed = t.healCellUsed || false;
          t.speedTurnBoost = t.speedTurnBoost || false;
          t.speedUsed = t.speedUsed || false;
          if ((t.bettaRegen || 0) > 0 && !(t.bettaRoundsLeft > 0)) t.bettaRoundsLeft = 8;
          if (t.movLeft == null || t.movLeft < 0) t.movLeft = null;
        });
        return parsed;
      }
    }
  } catch (e) {}
  return defaultState();
}

const charById = (id) => GAME.characters.find((c) => c.id === id);
const tokenById = (id) => state.tokens.find((t) => t.id === id);
/* PV maximum d'un pion : sa fiche, plus le bonus des adversaires renforcés de l'histoire.
   Toujours passer par ici pour un champion en jeu, jamais par charById(...).hp. */
const hpMax = (t) => charById(t.charId).hp + (state.story && state.story.plus && t.player !== "A" ? state.story.plus : 0);

function roleLabel(role) {
  const labels = {
    "colosse": "Colosse",
    "assassin": "Assassin",
    "soutien": "Soutien",
    "expert": "Expert",
    "mage": "Mage",
    "guerrier": "Guerrier",
    "rayageur": "Ravageur",
    "ravageur": "Ravageur"
  };
  return labels[role] || role;
}

/* ---------- Modes de partie / composition des équipes ---------- */

const CLASS_ORDER = ["assassin", "colosse", "expert", "ravageur", "soutien"];

function charRole(id) {
  const c = charById(id);
  return c ? c.role : "";
}

/* Règle des doublons : un champion peut apparaître dans plusieurs équipes,
   mais chaque équipe ne peut comporter qu'UN SEUL champion par classe/rôle
   (impossible d'avoir deux Soutiens, ni deux fois le même champion). */
function roleAlreadyPicked(player, role) {
  return (state.decks[player] || []).some((id) => charRole(id) === role);
}
function canAddToTeam(player, charId) {
  const c = charById(charId);
  if (!c) return false;
  const deck = state.decks[player] || [];
  if (deck.length >= teamSizeTarget()) return false;
  return !roleAlreadyPicked(player, c.role);
}

/* Filet de sécurité unique : quelle que soit la source du tirage (aléatoire,
   IA, draft en ligne, sauvegarde), une équipe ne garde qu'UN champion par
   classe. Les mêmes champions restent autorisés dans les autres équipes. */
function teamRolesUnique(ids) {
  const seen = new Set();
  return (ids || []).every((id) => {
    const role = charRole(id);
    if (seen.has(role)) return false;
    seen.add(role);
    return true;
  });
}

function normalizeTeam(ids, size, pool) {
  const out = [];
  const roles = new Set();
  (ids || []).forEach((id) => {
    if (!charById(id) || roles.has(charRole(id))) return;
    if (size && out.length >= size) return;
    out.push(id);
    roles.add(charRole(id));
  });
  if (size && out.length < size) {
    const rest = GAME.characters.map((c) => c.id)
      .filter((id) => out.indexOf(id) < 0 && !roles.has(charRole(id)) && (!pool || pool.includes(id)));
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    rest.forEach((id) => {
      if (out.length >= size || roles.has(charRole(id))) return;
      out.push(id);
      roles.add(charRole(id));
    });
  }
  return out;
}

function assignTeam(player, ids, size) {
  const target = typeof size === "number" ? size : teamSizeTarget();
  state.decks[player] = normalizeTeam(ids, target);
  return state.decks[player];
}

/* Taille d'équipe : 3 champions en Rampage, 4 en 4 joueurs, 5 sinon.
   Une seule classe par équipe : les doublons de champions restent autorisés
   ENTRE équipes, jamais dans la même équipe. */
function teamSizeTarget() { return deckSize(currentMode()); }
function deckSize(mode) { return mode === "quad" ? 4 : mode === "rampage" ? 3 : CLASS_ORDER.length; }

/* ---------- Mes decks : une équipe préparée par mode ----------
   Gardés sur l'appareil. decks.js affiche, ces fonctions décident. En Objectif,
   « starters » retient les 3 titulaires proposés d'office. */
const DECKS_KEY = "luxeriaDecks";
const DECK_MODES = ["classic", "rampage", "quad"];
/* Pour l'instant, seuls les champions qui ont un modèle 3D entrent dans un deck. */
const DECK_CHAMPIONS = ["scrab", "koga", "abyss", "xixz", "cazou", "prince", "braut", "vini", "jay", "ad",
  "ark", "betta", "calix", "dicrum", "fakie", "guard", "moms", "ranium", "rapido", "se7en"];

function loadDecks() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(DECKS_KEY)); } catch (e) {}
  const out = {};
  DECK_MODES.forEach((mode) => {
    const d = (raw && raw[mode]) || {};
    const team = [];
    (Array.isArray(d.team) ? d.team : []).forEach((id) => {
      if (DECK_CHAMPIONS.includes(id) && charById(id) && team.length < deckSize(mode) && !team.some((o) => charRole(o) === charRole(id))) team.push(id);
    });
    const starters = mode === "classic" && Array.isArray(d.starters) ? team.filter((id) => d.starters.includes(id)).slice(0, 3) : [];
    out[mode] = { team, starters };
  });
  return out;
}

/* Équipe enregistrée pour ce mode, ou null tant qu'elle n'est pas complète. */
function savedDeck(mode) {
  const team = loadDecks()[mode].team;
  return team.length === deckSize(mode) ? team : null;
}

function writeDeck(mode, deck) {
  const all = loadDecks();
  all[mode] = deck;
  try { localStorage.setItem(DECKS_KEY, JSON.stringify(all)); } catch (e) {}
}

/* Ce que ferait le bouton pour ce champion : ajouter, remplacer (même classe) ou retirer. */
function deckStatus(mode, charId) {
  const team = loadDecks()[mode].team, name = charById(charId).name;
  if (team.includes(charId)) return { ok: true, act: "remove", label: "Retirer " + name };
  const same = team.find((id) => charRole(id) === charRole(charId));
  if (same) return { ok: true, act: "swap", out: same, label: "Remplacer " + charById(same).name };
  if (team.length >= deckSize(mode)) return { ok: false, label: "Deck complet" };
  return { ok: true, act: "add", label: "Ajouter " + name };
}

function changeDeck(mode, charId) {
  const st = deckStatus(mode, charId), d = loadDecks()[mode];
  if (!st.ok || !DECK_CHAMPIONS.includes(charId)) return;
  if (st.act === "remove") {
    d.team = d.team.filter((id) => id !== charId);
    d.starters = d.starters.filter((id) => id !== charId);
  } else if (st.act === "swap") {
    d.team = d.team.map((id) => (id === st.out ? charId : id));
    d.starters = d.starters.map((id) => (id === st.out ? charId : id));
  } else {
    d.team.push(charId);
    if (mode === "classic" && d.starters.length < 3) d.starters.push(charId);
  }
  writeDeck(mode, d);
}

/* Classes encore absentes d'une équipe : ce que les places vides peuvent accueillir. */
function missingClasses(mode) {
  const team = loadDecks()[mode].team;
  return team.length >= deckSize(mode) ? [] : CLASS_ORDER.filter((role) => !team.some((id) => charRole(id) === role));
}

/* Cases qu'un champion peut atteindre depuis le centre d'un terrain vide, pour le menu
   Champions : trois tests (x, y) relatifs à sa case, et une phrase pour la capacité.
   À tenir à jour avec useAbility et resolvePendingOnCell. */
function championZones(charId) {
  const c = charById(charId), me = { x: 0, y: 0 };
  const line = (a, b) => (x, y) => inStraightLine(0, 0, x, y, b) && Math.max(Math.abs(x), Math.abs(y)) >= a;
  const square = (r) => (x, y) => Math.max(Math.abs(x), Math.abs(y)) <= r;
  const [ability, text] = {
    ark: [line(1, 1), "un mur sur un côté de sa case"],
    fakie: [null, "un adversaire, où qu'il soit"],
    koga: [null, "à chaque attaque, sans rien faire"],
    jay: [square(2), "soigne lui et ses alliés dans ce carré"],
    braut: [null, "renforce sa prochaine attaque"],
    scrab: [(x, y) => inScrabGelZone(0, 0, x, y), "gèle un adversaire dans ce carré"],
    ad: [line(0, 4), "soigne lui-même ou un allié en ligne"],
    betta: [line(0, 2), "enchante un allié en ligne"],
    abyss: [null, "protège de la prochaine attaque"],
    cazou: [(x, y) => cazouInRange5(me, { x, y }), "prend un adversaire ici, le dépose à 4 cases au plus"],
    prince: [null, "tout le plateau"],
    dicrum: [line(5, 5), "un tir à 5 cases exactement"],
    vini: [null, "renvoie la prochaine attaque reçue"],
    guard: [square(1), "un dôme sur ce carré"],
    rapido: [null, "deux attaques de suite"],
    calix: [line(1, c.range), "pose une case ici"],
    ranium: [line(1, 1), "empoisonne un voisin"],
    moms: [square(2), "soigne un allié blessé"],
    se7en: [line(1, 2), "lance le dé contre un adversaire"],
    xixz: [square(1), "protège ses alliés dans ce carré"]
  }[charId] || [null, ""];
  return { move: (x, y) => Math.abs(x) + Math.abs(y) <= c.mouvement, attack: line(1, c.range), ability, text };
}

function toggleDeckStarter(mode, charId) {
  const d = loadDecks()[mode];
  if (mode !== "classic" || !d.team.includes(charId)) return;
  if (d.starters.includes(charId)) d.starters = d.starters.filter((id) => id !== charId);
  else if (d.starters.length < 3) d.starters.push(charId);
  writeDeck(mode, d);
}

/* Garde les champions déjà choisis et tire les autres au sort. */
function fillDeck(mode) {
  const d = loadDecks()[mode];
  d.team = normalizeTeam(d.team, deckSize(mode), DECK_CHAMPIONS);
  if (mode === "classic") d.team.forEach((id) => { if (d.starters.length < 3 && !d.starters.includes(id)) d.starters.push(id); });
  writeDeck(mode, d);
}

function clearDeck(mode) { writeDeck(mode, { team: [], starters: [] }); }

function withDeck(mode, play) {
  if (savedDeck(mode)) play(); else LuxDecks.open(mode, play);
}

/* L'hôte joue son deck ; l'IA compose les siens, les autres joueurs choisissent. */
function startWithDeck() {
  const host = activeTeams().find((p) => !isAiTeam(p)) || "A";
  state.decks = teamMap([]);
  assignTeam(host, savedDeck(currentMode()) || []);
  openBuild({ player: host });
  nextTeamBuild();
}

/* Titulaires du deck déjà cochés, encore modifiables. */
function presetStarters(player) {
  const d = loadDecks().classic, team = state.decks[player] || [];
  if (d.team.length !== team.length || !team.every((id) => d.team.includes(id))) return;
  document.querySelectorAll(`.starter-chip[data-player="${player}"]`).forEach((chip) => {
    if (d.starters.includes(chip.dataset.id)) chip.classList.add("picked");
  });
  updateStarterConfirm();
}

function allTeamsComplete() {
  return activeTeams().every((p) => teamComplete(p));
}

function teamComplete(player) {
  return (state.decks[player] || []).length >= teamSizeTarget();
}

/* Équipe aléatoire d'UN champion par classe. Le tirage se fait sans remise
   dans l'équipe, mais sans exclure les champions des autres équipes : les
   doublons restent possibles entre équipes. */
function randomTeam(size, exclude) {
  const roles = CLASS_ORDER.slice();
  for (let i = roles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [roles[i], roles[j]] = [roles[j], roles[i]];
  }
  const team = [];
  for (let i = 0; i < Math.min(size, roles.length); i++) {
    const pool = GAME.characters.filter((c) => c.role === roles[i]).map((c) => c.id);
    if (!pool.length) continue;
    team.push(pool[Math.floor(Math.random() * pool.length)]);
  }
  if (team.length < size) {
    /* Même en repli, on ne reprend jamais une classe déjà présente dans
       l'équipe : c'était la source des doublons (deux Soutiens par exemple). */
    const usedRoles = team.map(charRole);
    const rest = GAME.characters
      .filter((c) => team.indexOf(c.id) < 0 && usedRoles.indexOf(c.role) < 0)
      .map((c) => c.id);
    while (team.length < size && rest.length) {
      const picked = rest.splice(Math.floor(Math.random() * rest.length), 1)[0];
      team.push(picked);
      usedRoles.push(charRole(picked));
    }
  }
  return normalizeTeam(team, size);
}

function randomQuadTeam(exclude) {
  return randomTeam(teamSizeTarget(), exclude);
}

function randomStarters(team) {
  const pool = team.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(3, pool.length));
}

/* ---------- Nouvelle partie ----------
   Mode, terrain, équipes et adversaire se choisissent sur un seul écran (prepa.js) ;
   ici on lance ce qui a été choisi.
   c : { ai, mode, map, method : "deck" | "free" | "draft" | "random", level, players } */
function launchGame(c) {
  editMode = false;
  humanTeams = ["A", "B"];
  setAiTeams([]);
  if (c.mode === "quad") setQuadPlayers(c.ai ? 1 : c.players);
  else if (c.ai) setAiTeams(["B"]);
  if (aiTeams.length) { aiDifficulty = c.level === "confirme" ? "confirme" : "intermediaire"; storyLevel = false; }
  const play = () => c.ai && c.mode !== "quad" ? aiSetupGame(c.map, c.mode, c.method) : startConfiguredGame(c.map, c.mode, c.method);
  if (c.method === "deck") withDeck(c.mode, play); else play();
}

/* À quatre équipes, A, B, C, D reviennent aux joueurs dans cet ordre ;
   les places restantes sont prises par l'IA. */
function setQuadPlayers(count) {
  const n = Math.max(1, Math.min(4, parseInt(count, 10) || 1));
  humanTeams = ["A", "B", "C", "D"].slice(0, n);
  setAiTeams(["A", "B", "C", "D"].slice(n));
}

function mapDefHasFourZones(m) {
  return !!(m && m.startZones && m.startZones.C && m.startZones.D);
}

/* Un terrain n'est proposé que dans le mode pour lequel il a été conçu :
   - 4V4V4V4 -> arène carrée 15×15 à 4 zones ;
   - Objectif / Rampage -> terrains 10×15 (jamais l'arène 15×15). */
function mapFitsMode(m, mode) {
  if (!m) return false;
  const square15 = m.cols === 15 && m.rows === 15;
  if (mode === "quad") return square15 && mapDefHasFourZones(m);
  return !square15;
}
function mapIdsForMode(mode) {
  return Object.keys(GAME.maps).filter((id) => mapFitsMode(GAME.maps[id], mode) && !mapProblem(GAME.maps[id]));
}
/* Ce qui empêcherait de poser les champions et l'objectif ("" = terrain jouable). */
const ZONE_MIN = 4;
function mapProblem(m) {
  const teams = mapFitsMode(m, "quad") ? TEAMS : ["A", "B"];
  const gone = new Set((m.voidCells || []).map(String));
  const short = teams.filter((p) => new Set(((m.startZones || {})[p] || [])
    .filter(([x, y]) => m.tiles[y] && m.tiles[y][x] === 0 && !gone.has(x + "," + y)).map(String)).size < ZONE_MIN);
  return short.length ? `Terrain injouable : il faut au moins ${ZONE_MIN} cases libres dans la zone de départ de l'équipe ${short.join(", ")}.` : "";
}
function currentMode() {
  return state && state.mode === "quad" ? "quad" : state && state.mode === "rampage" ? "rampage" : "classic";
}

function startConfiguredGame(mapId, mode, method) {
  setActiveMap(mapId);
  if (mode === "quad" && !mapHasFourZones()) {
    const m = GAME.maps[mapId];
    m.startZones = centeredSideZones(m);
    GAME.startZones = m.startZones;
  }
  state = defaultState();
  state.mode = (mode === "rampage" || mode === "quad") ? mode : "classic";
  undoStack = [];
  selectedTokenId = null;
  reachable = [];
  attackCells = [];
  pendingAbility = null;
  pendingSpawn = null;
  pendingReplaceChoice = null;
  replaceQueue = [];
  pendingDeathTile = null;
  save();
  renderDecks();
  if (method === "deck") startWithDeck();
  else if (method === "draft") beginDraft();
  else if (method === "random") randomSelectTeams();
  else beginTeamBuild();
}

function randomSelectTeams() {
  activeTeams().forEach((p) => {
    /* Chaque équipe IA tire son propre deck, sans contrainte vis-à-vis des
       autres équipes : un champion peut apparaître dans plusieurs équipes. */
    assignTeam(p, isAiTeam(p)
      ? aiPickTeam(GAME.characters.map((c) => c.id), teamSizeTarget(), CLASS_ORDER.slice())
      : isQuad() ? randomQuadTeam() : randomTeam(teamSizeTarget()));
  });
  state.starters = teamMap([]);
  activeTeams().forEach((p) => {
    state.starters[p] = noReserveMode()
      ? state.decks[p].slice()
      : randomStarters(state.decks[p]);
  });
  buildMode = null;
  renderBuild();
  save();
  renderDecks();
  presentMatch();
}

/* Écran de sélection (draft.js) : draft à tour de rôle (`draft`), ou équipe composée
   librement, chacun la sienne. L'onglet vide met le plateau au repos derrière lui. */
function openBuild(build) {
  buildMode = build;
  save();
  hideHome();
  document.querySelector('[data-tab="library"]').click();
  renderBuild();
}

function beginTeamBuild() {
  state.decks = teamMap([]);
  openBuild({ player: activeTeams()[0] });
}

/* Seul rafraîchissement de l'écran de sélection : il se ferme quand buildMode est vide. */
function renderBuild() { if (window.LuxDraft) window.LuxDraft.render(); }

/* Choisit un champion. Hors draft : le reprendre le retire, et un champion d'une classe
   déjà présente prend la place de l'autre. Une équipe n'a qu'un champion par classe ;
   les doublons entre équipes restent autorisés. */
function pickForBuild(charId) {
  if (!buildMode || buildMode.sent) return;
  if (buildMode.draft) return draftPick(charId);
  const deck = state.decks[buildMode.player];
  if (deck.indexOf(charId) >= 0) { removeFromBuild(charId); return; }
  const status = draftStatus(charId);
  if (!status.ok) return;
  if (status.swap) deck[deck.indexOf(status.swap)] = charId; else deck.push(charId);
  buildChanged();
}

/* Retire un champion de l'équipe composée librement. */
function removeFromBuild(charId) {
  if (!buildMode || buildMode.draft || buildMode.sent) return;
  const deck = state.decks[buildMode.player], idx = deck.indexOf(charId);
  if (idx < 0) return;
  deck.splice(idx, 1);
  buildChanged();
}

function buildChanged() {
  save();
  if (onlineMode) onlineSend({ type: "live-deck", deck: state.decks[buildMode.player].slice() });
  renderBuild();
}

/* « Mon deck », proposé tant que l'équipe est vide. */
function buildDeck() {
  const deck = buildMode && !buildMode.draft && !buildMode.sent && savedDeck(currentMode());
  return deck && !(state.decks[buildMode.player] || []).length && deck.every(charById) ? deck : null;
}
function takeBuildDeck() {
  const deck = buildDeck();
  if (!deck) return;
  state.decks[buildMode.player] = deck.slice();
  buildChanged();
}

/* L'équipe est validée : au joueur suivant, puis la partie s'ouvre. */
function validateBuild() {
  if (!buildMode || buildMode.draft || buildMode.sent || !teamComplete(buildMode.player)) return;
  if (onlineMode) onlineLocalBuildDone(); else nextTeamBuild();
}
function nextTeamBuild() {
  activeTeams().forEach((p) => { if (isAiTeam(p) && !teamComplete(p)) aiBuildTeam(p); });
  const next = activeTeams().find((p) => !teamComplete(p));
  if (!next) { finishBuild(); return; }
  buildMode = { player: next };
  save();
  renderBuild();
}

/* Sur le même écran, un joueur revient sur son équipe tant que tout n'est pas validé. */
function editBuild(player) {
  if (!buildMode || buildMode.draft || onlineMode || isAiTeam(player) || activeTeams().indexOf(player) < 0) return;
  buildMode.player = player;
  renderBuild();
}

/* ---------- Draft (sélection tour par tour) ---------- */

/* Draft strictement alternée : A, B, A, B… (A, B, C, D, A, B, C, D… en 4J).
   Un seul champion choisi à la fois, 6 fois en Rampage (3 par équipe). */
const DRAFT_ORDER_CYCLE = ["A", "B"];
const DRAFT_ORDER_CYCLE_QUAD = ["A", "B", "C", "D"];

function draftOrderCycle() {
  return isQuad() ? DRAFT_ORDER_CYCLE_QUAD : DRAFT_ORDER_CYCLE;
}

/* Renvoie le joueur du prochain choix en suivant le cycle et en sautant les
   équipes déjà complètes. buildMode.pickCount = index du prochain cran du cycle. */
function nextDraftPlayer() {
  if (!buildMode) return null;
  const idx = buildMode.pickCount || 0;
  const cycle = draftOrderCycle();
  for (let i = 0; i < cycle.length * 2; i++) {
    const p = cycle[(idx + i) % cycle.length];
    if (!teamComplete(p)) {
      buildMode.pickCount = idx + i + 1;
      return p;
    }
  }
  return null;
}

function beginDraft() {
  state.decks = teamMap([]);
  state.starters = teamMap([]);
  openBuild({ player: "A", draft: true, pickCount: 1 });
}

/* Valide un choix de draft : une seule classe par équipe, mais le même
   champion peut être pris par une autre équipe. */
function draftCanPick(player, charId) {
  if (!charById(charId)) return false;
  return canAddToTeam(player, charId);
}

/* Peut-on choisir ce champion maintenant ? Sinon, pourquoi (texte du bouton). `swap` :
   hors draft, le champion de même classe dont il prendrait la place. */
function draftStatus(charId) {
  const c = charById(charId);
  if (!c || !buildMode) return { ok: false, label: "" };
  const cur = buildMode.player;
  const deck = state.decks[cur] || [];
  if (buildMode.sent) return { ok: false, label: "Équipe validée" };
  if (isAiTeam(cur)) return { ok: false, label: teamIdentity(cur).name + " réfléchit…" };
  if (onlineMode && cur !== lanLocalTeam()) return { ok: false, label: "Tour de l'adversaire" };
  if (deck.indexOf(charId) >= 0) return { ok: false, label: buildMode.draft ? "Déjà choisi" : "Dans votre équipe" };
  const twin = !buildMode.draft && deck.find((id) => charRole(id) === c.role);
  if (twin) return { ok: true, swap: twin, label: "Remplacer " + charById(twin).name };
  if (deck.length >= teamSizeTarget()) return { ok: false, label: "Équipe complète" };
  if (!draftCanPick(cur, charId)) return { ok: false, label: `Classe ${roleLabel(c.role)} déjà prise` };
  return { ok: true, label: "Choisir " + c.name };
}

function draftPick(charId) {
  if (!buildMode || !buildMode.draft) return;
  const cur = buildMode.player;
  if (onlineMode && cur !== lanLocalTeam()) return;
  if (!draftCanPick(cur, charId)) return;
  const deck = state.decks[cur] || [];

  if (onlineMode) { onlineSend({ type: "draft-pick", charId }); return; }
  state.decks[cur].push(charId);
  buildMode.draftHistory = buildMode.draftHistory || [];
  buildMode.draftHistory.push({ player: cur, charId, prevPlayer: buildMode.player, prevPickCount: buildMode.pickCount });
  save();
  afterDraftPickLocal();
}

/* En local, on suit le cycle de draft (A, B, B, A, A, B…).
   Les équipes IA choisissent automatiquement leur tour. */
function afterDraftPickLocal() {
  if (allTeamsComplete()) { finishDraft(); return; }
  const next = nextDraftPlayer();
  if (next) {
    buildMode.player = next;
    /* Un court instant, pour voir l'IA choisir. */
    if (isAiTeam(next)) {
      clearTimeout(aiDraftTimer);
      aiDraftTimer = setTimeout(aiDraftPick, 700);
    }
  }
  renderBuild();
}

let aiDraftTimer = 0;
function aiDraftPick() {
  if (!buildMode || !buildMode.draft) return;
  const p = buildMode.player;
  if (!isAiTeam(p)) return;
  const pool = GAME.characters.map((c) => c.id).filter((id) => draftCanPick(p, id));
  if (!pool.length) return;
  draftPick(pool[Math.floor(Math.random() * pool.length)]);
}

function finishDraft() {
  buildMode = null;
  renderBuild();
  if (noReserveMode()) {
    state.starters = teamMap((p) => (state.decks[p] || []).slice());
    save();
    presentMatch();
  } else {
    openStarterDialog();
  }
}

function cancelBuild() {
  buildMode = null;
  renderBuild();
  showHome();
}

function finishBuild() {
  if (!allTeamsComplete()) return;
  buildMode = null;
  renderBuild();
  renderDecks();
  save();
  if (noReserveMode()) {
    state.starters = teamMap((p) => (state.decks[p] || []).slice());
    save();
    presentMatch();
  } else {
    openStarterDialog();
  }
}

function isTurnOf(player) {
  return state.winner === null && state.turn === player;
}

function swapCooldown(player) {
  return (state.swapCd && state.swapCd[player]) || 0;
}

function setSwapCooldown(player, val) {
  if (!state.swapCd) state.swapCd = { A: 0, B: 0 };
  state.swapCd[player] = val;
}

function passiveBlockHere(x, y, forPlayer) {
  if (x < 0 || y < 0 || y >= GAME.map.rows || x >= GAME.map.cols) return true;
  if (GAME.map.tiles[y][x] === 1) return true;
  if (isVoidCell(x, y)) return true;
  for (const w of state.walls) if (w.x === x && w.y === y) return true;
  for (const gz of state.guardZones) {
    /* Dôme de Verre : impénétrable pour TOUT champion extérieur, allié compris. */
    if (Math.abs(gz.x - x) <= 1 && Math.abs(gz.y - y) <= 1) return true;
  }
  const sp = specialCellAt(x, y);
  if (sp && sp.type === "block") return true;
  if (objectiveCellAt(x, y)) return true;
  return false;
}

function isPassable(x, y, forPlayer) {
  return !passiveBlockHere(x, y, forPlayer);
}

function isBlockedLoS(x, y) {
  if (x < 0 || y < 0 || y >= GAME.map.rows || x >= GAME.map.cols) return true;
  if (GAME.map.tiles[y][x] === 1) return true;
  for (const w of state.walls) if (w.x === x && w.y === y) return true;
  if ((state.tokens || []).some((t) => !t.dead && t.x === x && t.y === y)) return true;
  for (const gz of state.guardZones) {
    if (Math.abs(gz.x - x) <= 1 && Math.abs(gz.y - y) <= 1) return true;
  }
  /* L'objectif est une structure : il coupe les lignes de tir (on ne peut pas
     tirer « par-dessus » pour toucher un champion placé derrière). La case cible
     n'étant jamais testée ici, attaquer l'objectif lui-même reste possible. */
  if (objectiveCellAt(x, y)) return true;
  return false;
}

function edgeKey(x1, y1, x2, y2) {
  return `${Math.min(x1, x2)},${Math.min(y1, y2)}-${Math.max(x1, x2)},${Math.max(y1, y2)}`;
}

function edgeWalled(x1, y1, x2, y2) {
  if (x1 === x2 && y1 === y2) return false;
  if (Math.abs(x1 - x2) + Math.abs(y1 - y2) !== 1) return false;
  const key = edgeKey(x1, y1, x2, y2);
  if (mapWall(key)) return true;
  if ((state.arkWalls || []).some((w) => w && w.key === key)) return true;
  return false;
}

/* Murs de la carte. Le mod « Murs mouvants » de l'histoire les remplace dans l'état,
   jamais dans GAME.maps : la carte officielle reste intacte. */
let _storyWalls = { rev: null, set: null };
function mapWalls() { return state.story && state.story.walls || GAME.map.edgesWalls || []; }
function mapWall(key) {
  const s = state.story;
  if (!s || !s.walls) return GAME.edgeSet.has(key);
  if (_storyWalls.rev !== s.rev) _storyWalls = { rev: s.rev, set: new Set(s.walls) };
  return _storyWalls.set.has(key);
}

function arkWallBetween(x1, y1, x2, y2) {
  if (x1 === x2 && y1 === y2) return null;
  if (Math.abs(x1 - x2) + Math.abs(y1 - y2) !== 1) return null;
  const key = edgeKey(x1, y1, x2, y2);
  return (state.arkWalls || []).find((w) => w && w.key === key) || null;
}

function inScrabGelZone(sx, sy, tx, ty) {
  return Math.abs(tx - sx) <= 3 && Math.abs(ty - sy) <= 3;
}

function hasClearLoS(x1, y1, x2, y2) {
  if (x1 === x2 && y1 === y2) return true;
  const dx = Math.abs(x2 - x1);
  const dy = Math.abs(y2 - y1);
  if (dx !== dy && dx !== 0 && dy !== 0) return false;
  const sx = dx === 0 ? 0 : x1 < x2 ? 1 : -1;
  const sy = dy === 0 ? 0 : y1 < y2 ? 1 : -1;
  const steps = Math.max(dx, dy);
  /* On teste tous les bords traversés, y compris le DERNIER bord qui entre dans
     la case cible : sinon un mur de bordure (ARK) collé au défenseur ne bloquait
     pas la ligne de vue. Les cases intermédiaires (jamais la cible) bloquent si
     elles contiennent un mur, un champion ou un dôme. */
  for (let i = 1; i <= steps; i++) {
    const px = x1 + (i - 1) * sx;
    const py = y1 + (i - 1) * sy;
    const cx = x1 + i * sx;
    const cy = y1 + i * sy;
    if (edgeWalled(px, py, cx, cy)) return false;
    if (sx !== 0 && sy !== 0) {
      if (edgeWalled(px, py, cx, py) && edgeWalled(px, py, px, cy)) return false;
    }
    if (i < steps && isBlockedLoS(cx, cy)) return false;
  }
  return true;
}

/* Premier mur d'ARK rencontré sur la ligne droite (tok -> cible) dans la portée.
   Renvoie le mur seulement s'il est la PREMIÈRE obstruction : un mur de décor,
   un champion ou un dôme avant lui annule le tir (renvoie null). */
function firstArkWallOnLine(x1, y1, x2, y2, maxStep) {
  const dx = Math.abs(x2 - x1);
  const dy = Math.abs(y2 - y1);
  if (dx === 0 && dy === 0) return null;
  if (dx !== 0 && dy !== 0) return null; /* aucune diagonale */
  const sx = dx === 0 ? 0 : x2 > x1 ? 1 : -1;
  const sy = dy === 0 ? 0 : y2 > y1 ? 1 : -1;
  const steps = Math.max(dx, dy);
  for (let i = 1; i <= steps && i <= maxStep; i++) {
    const px = x1 + (i - 1) * sx;
    const py = y1 + (i - 1) * sy;
    const cx = x1 + i * sx;
    const cy = y1 + i * sy;
    const w = arkWallBetween(px, py, cx, cy);
    if (w) return w;
    if (i < steps && isBlockedLoS(cx, cy)) return null;
  }
  return null;
}

function distanceCheb(x1, y1, x2, y2) {
  return Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
}

/* Règle du jeu : aucune diagonale. Seules les lignes droites (horizontales ou
   verticales) sont autorisées pour les attaques et les portées de capacités. */
function inStraightLine(x1, y1, x2, y2, dist) {
  const dx = Math.abs(x2 - x1);
  const dy = Math.abs(y2 - y1);
  if (dx !== 0 && dy !== 0) return false;
  return Math.max(dx, dy) <= dist;
}

function inGuardZone(x, y) {
  return state.guardZones.some((z) => Math.abs(z.x - x) <= 1 && Math.abs(z.y - y) <= 1);
}

function lineCrossesGuardZone(x1, y1, x2, y2) {
  const dx = Math.abs(x2 - x1);
  const dy = Math.abs(y2 - y1);
  if (dx !== dy && dx !== 0 && dy !== 0) return false;
  const sx = dx === 0 ? 0 : x1 < x2 ? 1 : -1;
  const sy = dy === 0 ? 0 : y1 < y2 ? 1 : -1;
  const steps = Math.max(dx, dy);
  for (let i = 1; i < steps; i++) {
    if (inGuardZone(x1 + i * sx, y1 + i * sy)) return true;
  }
  return false;
}

function cellHasEntity(x, y) {
  if (state.tokens.some((t) => !t.dead && t.x === x && t.y === y)) return true;
  if (objectiveCellAt(x, y)) return true;
  return false;
}

function movementBudget(tok) {
  if (tok.movLeft != null) return tok.movLeft;
  return movementOf(tok);
}

function reachableFrom(x, y, movement, player) {
  const seen = new Set();
  const result = [];
  const queue = [[x, y, 0]];
  seen.add(`${x},${y}`);
  while (queue.length) {
    const [cx, cy, d] = queue.shift();
    if (d > 0) result.push([cx, cy]);
    if (d >= movement) continue;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = cx + dx, ny = cy + dy;
      const key = `${nx},${ny}`;
      if (seen.has(key)) continue;
      if (!isPassable(nx, ny, player)) continue;
      if (edgeWalled(cx, cy, nx, ny)) continue;
      if (cellHasEntity(nx, ny)) continue;
      seen.add(key);
      queue.push([nx, ny, d + 1]);
    }
  }
  return result;
}

/* Trajet réellement emprunté jusqu'à (tx, ty), calculé avec EXACTEMENT les mêmes
   règles que reachableFrom (murs, bords, champions, aucune diagonale).
   Dijkstra : chaque case avance de 1000 et chaque case en feu ajoute 1, donc le
   trajet reste le plus court possible et n'évite le feu qu'à égalité de distance.
   Le même chemin sert de prévisualisation au survol et de déplacement au clic. */
function pathTo(tok, tx, ty) {
  if (tx === tok.x && ty === tok.y) return [[tok.x, tok.y]];
  const cols = GAME.map.cols;
  const rows = GAME.map.rows;
  const startKey = `${tok.x},${tok.y}`;
  const best = new Map([[startKey, 0]]);
  const prev = new Map([[startKey, null]]);
  const queue = [{ x: tok.x, y: tok.y, cost: 0 }];
  let endKey = null;
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    const curKey = `${cur.x},${cur.y}`;
    if (best.get(curKey) !== cur.cost) continue;
    if (cur.x === tx && cur.y === ty) {
      endKey = curKey;
      break;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const nKey = `${nx},${ny}`;
      if (nKey === startKey) continue;
      if (!isPassable(nx, ny, tok.player)) continue;
      if (edgeWalled(cur.x, cur.y, nx, ny)) continue;
      if (cellHasEntity(nx, ny)) continue;
      const cost = cur.cost + 1000 + (isFire(nx, ny) ? 1 : 0);
      if (best.has(nKey) && best.get(nKey) <= cost) continue;
      best.set(nKey, cost);
      prev.set(nKey, [cur.x, cur.y]);
      queue.push({ x: nx, y: ny, cost });
    }
  }
  if (!endKey) return null;
  const path = [];
  let cursor = [tx, ty];
  while (cursor) {
    path.unshift(cursor);
    cursor = prev.get(`${cursor[0]},${cursor[1]}`);
  }
  return path;
}

function speedBoostAvailable(tok) {
  return !tok.speedTurnBoost && !tok.speedUsed;
}

function movementOf(tok) {
  const c = charById(tok.charId);
  /* Tout champion (GUARD ou non, allié compris) enfermé dans un Dôme de Verre
     est totalement immobilisé tant que le dôme est actif. */
  if (state.guardZones.some((z) => Math.abs(z.x - tok.x) <= 1 && Math.abs(z.y - tok.y) <= 1)) return 0;
  let m = c.mouvement;
  if (tok.speedTurnBoost) m *= 2;
  return m;
}

function attackCellsOf(tok) {
  const c = charById(tok.charId);
  const cells = [];
  if (state.guardZones.some((z) => Math.abs(z.x - tok.x) <= 1 && Math.abs(z.y - tok.y) <= 1)) {
    return cells;
  }
  for (let y = 0; y < GAME.map.rows; y++) {
    for (let x = 0; x < GAME.map.cols; x++) {
      if (state.guardZones.some((z) => Math.abs(z.x - x) <= 1 && Math.abs(z.y - y) <= 1)) continue;
      if (x === tok.x && y === tok.y) continue;
      if (!inStraightLine(tok.x, tok.y, x, y, c.range)) continue;
      if (hasClearLoS(tok.x, tok.y, x, y)) {
        cells.push([x, y]);
      } else if (firstArkWallOnLine(tok.x, tok.y, x, y, c.range)) {
        /* Un mur d'ARK barre la ligne : cliquer cette case détruit le mur
           (qu'il soit adjacent ou à plusieurs cases du tireur). */
        cells.push([x, y]);
      }
    }
  }
  return cells;
}

/* ---------- Onglets ---------- */

document.querySelectorAll(".tab-btn[data-tab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById("tab-" + btn.dataset.tab).classList.add("active");
    if (btn.dataset.tab === "board") renderBoard();
    if (btn.dataset.tab === "maps") renderMapGallery();
    const quit = document.querySelector("#quit-btn span");
    if (quit) quit.textContent = btn.dataset.tab === "board" ? "Quitter" : "Accueil";
    hideHome();
  });
});

/* Quitter la partie : le seul bouton de sortie, en haut à droite (dans le menu ☰ sur téléphone). */
function quitGame() {
  if (onlineMode) { onlineAskLeave(); return; }
  const playing = document.getElementById("tab-board").classList.contains("active") && canResumeGame();
  if (!playing) { showHome(); return; }
  askConfirm({
    title: "Quitter la partie ?",
    text: "Elle est gardée : vous pourrez la reprendre depuis l'accueil.",
    yes: "Quitter", no: "Continuer à jouer"
  }).then((yes) => { if (yes) showHome(); });
}
document.getElementById("quit-btn").addEventListener("click", quitGame);

function renderDecks() {
  // L'onglet Decks a été retiré ; plus de rendu nécessaire.
}

/* ---------- Détail Champion ---------- */

const dialog = document.getElementById("char-dialog");
document.getElementById("dialog-close").addEventListener("click", () => dialog.close());

/* Capacité prête à afficher : « Cd 5 — Crée… » devient « Recharge 5 tours » et « Crée… ». */
function abilitySheet(c) {
  const m = /^(?:Cd (\d+)|Passif[^—-]*) [—-] /.exec(c.ability.desc) || [""];
  const passif = c.id === "koga" || c.id === "xixz";      // toujours actifs (abilityStatus)
  return { nom: c.ability.name, rythme: passif ? "Passif" : +m[1] ? "Recharge " + compter(+m[1], "tour") : "", regle: c.ability.desc.slice(m[0].length) };
}

/* Fiche d'un champion pendant la partie, aux couleurs de son équipe. */
function openCharDialog(c, currentHp, max = c.hp, player) {
  const stats = [["PV", currentHp == null ? c.hp : currentHp + "/" + max], ["Attaque", c.atk], ["Mobilité", c.mouvement], ["Portée", c.range]];
  const A = abilitySheet(c), text = (name, desc, rythme) => `<strong>${esc(name)}${rythme ? ` <small>${rythme}</small>` : ""}</strong><p>${esc(desc)}</p>`;
  document.getElementById("char-dialog-content").innerHTML = `
    <div class="fiche-tete">${window.LuxDraft ? window.LuxDraft.face(c.id, player) : ""}
      <div><h2>${esc(c.name)}</h2><span class="hero-role" style="--role:${CHAMPION_ROLE_COLORS[c.role]}">${roleLabel(c.role)}</span>
      <dl class="hero-stats">${stats.map((s) => `<div><dt>${s[0]}</dt><dd>${s[1]}</dd></div>`).join("")}</dl></div>
    </div>
    <div class="fiche-texte">${text(A.nom, A.regle, A.rythme)}${c.passive && c.passive.name ? text("Passif : " + c.passive.name, c.passive.desc) : ""}</div>`;
  dialog.showModal();
}

/* ---------- Boîte de confirmation (remplace confirm/alert) ---------- */

const askDialog = document.getElementById("ask-dialog");
const askTitle = document.getElementById("ask-title");
const askText = document.getElementById("ask-text");
const askHint = document.getElementById("ask-hint");
const askYes = document.getElementById("ask-yes");
const askNo = document.getElementById("ask-no");
const askChoice = document.getElementById("ask-choice");

let askResolver = null;

function askConfirm(opts) {
  const o = typeof opts === "string" ? { text: opts } : opts || {};
  askTitle.textContent = o.title || "Confirmation";
  askText.textContent = o.text || "";
  askHint.textContent = o.hint || "";
  askHint.style.display = o.hint ? "block" : "none";
  askYes.textContent = o.yes || "Oui";
  askNo.textContent = o.no || "Non";
  askYes.classList.toggle("ask-danger", !!o.danger);      // efface pour de bon
  if (o.yes) askYes.style.display = "";
  else askYes.style.display = "none";
  askChoice.innerHTML = "";
  askChoice.style.display = "none";
  askNo.style.display = "";
  askMust = false;
  askDialog.showModal();
  return new Promise((resolve) => {
    askResolver = resolve;
  });
}

/* Fenêtre de saisie : le texte, ou null si le joueur renonce.
   o.long : un grand champ (texte collé) ; sinon une ligne, validée par Entrée. */
function askInput(o) {
  const field = document.getElementById(o.long ? "ask-area" : "ask-input");
  field.hidden = false;
  field.value = o.value || "";
  field.placeholder = o.placeholder || "";
  const answer = askConfirm(o);
  field.focus();
  field.select();
  return answer.then((ok) => {
    const text = field.value;
    field.hidden = true;
    return ok ? text : null;
  });
}
document.getElementById("ask-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); closeAsk(true); }
});

/* Une information à lire, avec un seul bouton. */
function askInfo(title, text) { return askConfirm({ title, text, no: "Compris" }); }

/* Fenêtre de choix multiple (ex : quantité de PV à donner). */
let askLast = null;
let askMust = false;            // réponse obligatoire : ni bouton de refus, ni Échap
/* La fenêtre laisse voir l'élimination avant de couvrir le plateau : 3 s au plus,
   rien sans la vue 3D (serveur, onglet caché). La partie est déjà figée par le choix en attente. */
async function viewSettled() {
  for (let i = 0; i < 60 && window.LuxView && LuxView.falling; i++) await new Promise((r) => setTimeout(r, 50));
}
function askChoicePrompt(opts) {
  /* Deux questions peuvent tomber sur le même coup (case de KOGA, puis son
     remplaçant) : la seconde attend la réponse à la première. */
  const asked = () => onlineMode ? onlineAskId : pendingReplaceChoice, now = asked();
  const show = () => opts && opts.later ? viewSettled().then(() => asked() === now ? askChoiceNow(opts) : null) : askChoiceNow(opts || {});
  const mine = askLast ? askLast.then(show) : show();
  askLast = mine;
  const clear = () => { if (askLast === mine) askLast = null; };
  mine.then(clear, clear);
  return mine;
}

/* Un choix : un texte, un champion (face, team : son visage) ou une case (tile : son dessin).
   main : l'action attendue · danger : ce qu'on ne peut pas reprendre */
const TILE_BRUSH = { heal: "healCells", fire: "fireCells", speed: "speedCells", block: "voidCells" };
function askButton(opt) {
  const b = document.createElement("button"), icon = TILE_BRUSH[opt.tile] && document.querySelector(`#ed-pinceaux [data-brush="${TILE_BRUSH[opt.tile]}"] svg`);
  b.type = "button";
  b.className = "ask-btn ask-pick" + (opt.face ? " ask-heros" : icon ? " ask-case" : "") + (opt.main ? " ask-main" : "") + (opt.danger ? " ask-danger" : "");
  b.innerHTML = (opt.face && window.LuxDraft ? window.LuxDraft.face(opt.face, opt.team) : icon ? icon.outerHTML : "") +
    `<span><b>${esc(opt.label)}</b>${opt.note ? `<small>${esc(opt.note)}</small>` : ""}</span>`;
  b.addEventListener("click", () => closeAsk(opt.value));
  return b;
}

function askChoiceNow(o) {
  askTitle.textContent = o.title || "Choisissez";
  askText.textContent = o.text || "";
  askHint.textContent = o.hint || "";
  askHint.style.display = o.hint ? "block" : "none";
  askYes.style.display = "none";
  askNo.textContent = o.cancel || "Annuler";
  askNo.style.display = o.must ? "none" : "";
  askMust = !!o.must;
  askChoice.innerHTML = "";
  askChoice.style.display = "flex";
  (o.options || []).forEach((opt) => askChoice.appendChild(askButton(opt)));
  /* IA : si un choix est déjà préparé (transfusion de MOM'S), on l'applique
     sans ouvrir la fenêtre. */
  if (aiRunning && aiAutoChoice !== undefined && aiAutoChoice !== null) {
    const v = aiAutoChoice;
    aiAutoChoice = undefined;
    return Promise.resolve(v);
  }
  askDialog.showModal();
  veilAsk(40);
  return new Promise((resolve) => {
    askResolver = resolve;
  });
}

/* La question est posée tout de suite, mais reste invisible tant qu'une frappe dévastatrice
   n'a pas porté à l'écran (4 s au plus). Affichage seulement. */
function veilAsk(left) {
  const on = left > 0 && askDialog.open && typeof LuxView !== "undefined" && LuxView.striking;
  askDialog.classList.toggle("wait-strike", !!on);
  if (on) setTimeout(() => veilAsk(left - 1), 100);
}

function closeAsk(value) {
  if (!askDialog.open) return;
  askDialog.close();
  askMust = false;
  askChoice.innerHTML = "";
  askChoice.style.display = "none";
  if (askResolver) {
    const r = askResolver;
    askResolver = null;
    r(value);
  }
}

/* CALIX : deux temps (type, puis case) sans await, comme les autres capacités. */
function askCalixType(tokenId, avail) {
  /* IA : le type est décidé par le plan (aiAutoChoice), pas par une fenêtre. */
  if (aiRunning) {
    const pick = aiAutoChoice && avail.indexOf(aiAutoChoice) >= 0 ? aiAutoChoice : avail[0];
    aiAutoChoice = undefined;
    if (pendingAbility && pendingAbility.type === "calix") {
      pendingAbility.cellType = pick;
      log(`CALIX va poser une case ${CALIX_TYPE_LABEL[pick]} : choisissez une case libre du terrain.`);
      renderBoard();
    }
    return;
  }
  /* Partie en ligne : le serveur pose la question au joueur qui contrôle CALIX. */
  if (lanMustRelayAsk()) {
    relayAskLocal({ kind: "calix", tokenId, avail }).then(applyCalixTypeChoice);
    return;
  }
  openCalixTypeDialog(tokenId, avail).then(applyCalixTypeChoice);
}

/* Applique le type choisi (chaîne) ou annule si falsy. */
function applyCalixTypeChoice(pick) {
  if (pick && pendingAbility && pendingAbility.type === "calix") {
    pendingAbility.cellType = pick;
    log(`CALIX va poser une case ${CALIX_TYPE_LABEL[pick]} : choisissez une case libre du terrain.`);
    renderBoard();
  } else if (pendingAbility && pendingAbility.type === "calix") {
    pendingAbility = null;
    log("CALIX annule sa création.");
    renderBoard();
  }
}

/* Fenêtre « quelle case spéciale ? » -> promesse résolue par le type choisi
   (ou null si annulée). Réutilisée en local et côté client (relais en ligne). */
function openCalixTypeDialog(tokenId, avail) {
  askTitle.textContent = "Création";
  askText.textContent = "Quelle case spéciale CALIX pose-t-il ?";
  askHint.style.display = "none";
  askYes.style.display = "none";
  askNo.textContent = "Annuler";
  askNo.style.display = "";
  askChoice.innerHTML = "";
  askChoice.style.display = "flex";
  avail.forEach((t) => askChoice.appendChild(askButton({ label: CALIX_TYPE_LABEL[t].charAt(0).toUpperCase() + CALIX_TYPE_LABEL[t].slice(1), note: "encore " + calixQuotaLeft(tokenId, t), value: t, tile: t })));
  if (aiRunning && aiAutoChoice !== undefined && aiAutoChoice !== null) {
    const v = aiAutoChoice;
    aiAutoChoice = undefined;
    return Promise.resolve(v);
  }
  askDialog.showModal();
  return new Promise((resolve) => {
    askResolver = resolve;
  });
}

askYes.addEventListener("click", () => closeAsk(true));
askNo.addEventListener("click", () => {
  const wasCalix = pendingAbility && pendingAbility.type === "calix" && !pendingAbility.cellType;
  closeAsk(false);
  if (wasCalix) {
    pendingAbility = null;
    log("CALIX annule sa création.");
    renderBoard();
  }
});
askDialog.addEventListener("cancel", (e) => {
  e.preventDefault();
  if (!askMust) closeAsk(false);
});

/* ---------- Titulaires ---------- */

const starterDialog = document.getElementById("starter-dialog");

/* Cartes d'une équipe : toucher un champion le fait passer de la réserve aux
   titulaires et inversement. « .picked » est la seule trace du choix. */
function starterTeam(player) {
  const deck = (state.decks[player] || []).filter(charById);
  const locked = isAiTeam(player);
  const col = document.createElement("section");
  col.className = "starter-col" + (locked ? " locked" : "");
  col.dataset.p = player;
  col.style.setProperty("--team", `var(--team-${player.toLowerCase()})`);
  col.innerHTML = `<h3><span>${esc(teamLabel(player))}</span><em></em></h3><div class="starter-cards"></div>`;
  deck.forEach((id) => {
    const c = charById(id);
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "starter-chip";
    chip.dataset.player = player;
    chip.dataset.id = id;
    chip.disabled = locked;
    chip.style.setProperty("--role", CHAMPION_ROLE_COLORS[c.role]);
    chip.innerHTML = `${window.LuxDraft ? window.LuxDraft.face(id, player) : ""}
      <span class="starter-name"><b>${esc(c.name)}</b><small>${roleLabel(c.role)} · ${esc(c.ability.name)}</small></span>
      <span class="starter-stats"><i><b>${c.hp}</b>PV</i><i><b>${c.atk}</b>Att.</i><i><b>${c.mouvement}</b>Mob.</i><i><b>${c.range}</b>Portée</i></span>
      <span class="starter-tag"></span>`;
    chip.addEventListener("click", () => {
      /* Déjà complet : il faut d'abord remettre un titulaire en réserve. */
      if (!chip.classList.contains("picked") && starterPicks(player).length >= starterTarget(player)) return;
      chip.classList.toggle("picked");
      updateStarterConfirm();
    });
    col.querySelector(".starter-cards").appendChild(chip);
  });
  return col;
}

function starterTarget(player) {
  return Math.min(3, (state.decks[player] || []).length);
}

function starterPicks(player) {
  return Array.from(document.querySelectorAll(`.starter-chip.picked[data-player="${player}"]`)).map((chip) => chip.dataset.id);
}

/* Équipes affichées : toutes en local, seulement la sienne en ligne. */
function showStarterTeams(teams, label) {
  const content = document.getElementById("starter-content");
  content.innerHTML = "";
  content.dataset.teams = teams.join("");
  teams.forEach((player) => content.appendChild(starterTeam(player)));
  starterDialog.classList.remove("sent");
  starterDialog.dataset.label = label;
  updateStarterConfirm();
}

function quitStarters() {
  askConfirm({
    title: "Quitter la partie",
    text: onlineMode ? "L'ordinateur jouera à votre place." : "Les équipes choisies seront perdues.",
    yes: "Quitter", no: "Continuer"
  }).then((yes) => {
    if (!yes || !starterDialog.open) return;
    starterDialog.close();
    if (onlineMode) onlineLeave();
    else showHome();
  });
}
document.getElementById("starter-quit").addEventListener("click", quitStarters);
/* Échap ne doit pas laisser le joueur sans écran. */
starterDialog.addEventListener("cancel", (e) => {
  if (e.target !== starterDialog) return;
  e.preventDefault();
  quitStarters();
});
/* Les raccourcis de la partie (Espace, U…) n'agissent pas derrière la fenêtre. */
starterDialog.addEventListener("keydown", (e) => e.stopPropagation());

function openStarterDialog() {
  showStarterTeams(activeTeams(), "Déployer les équipes");
  presetStarters(activeTeams().find((p) => !isAiTeam(p)));

  const confirmBtn = document.getElementById("starter-confirm");
  confirmBtn.disabled = true;
  confirmBtn.onclick = () => {
    const starters = teamMap(starterPicks);
    state.starters = starters;
    save();
    starterDialog.close();
    presentMatch();
  };
  /* Mode IA : l'ordinateur choisit lui-même ses 3 titulaires. */
  if (aiMode) aiPickStartersInDialog();
  starterDialog.showModal();
  renderBuild();                        // le monde du terrain reste derrière la fenêtre
}
starterDialog.addEventListener("close", renderBuild);

function updateStarterConfirm() {
  let missing = 0;
  document.querySelectorAll("#starter-content .starter-chip").forEach((chip) => {
    const on = chip.classList.contains("picked");
    chip.setAttribute("aria-pressed", on ? "true" : "false");
    chip.querySelector(".starter-tag").textContent = on ? "Titulaire" : "Réserve";
  });
  document.querySelectorAll("#starter-content .starter-col").forEach((col, i) => {
    const player = document.getElementById("starter-content").dataset.teams[i];
    const n = starterPicks(player).length, target = starterTarget(player);
    col.classList.toggle("full", n >= target);
    col.querySelector("em").textContent = `${n}/${target}`;
    missing += target - n;
  });
  const confirmBtn = document.getElementById("starter-confirm");
  confirmBtn.disabled = missing > 0;
  confirmBtn.textContent = missing
    ? `Encore ${missing} titulaire${missing > 1 ? "s" : ""} à choisir`
    : starterDialog.dataset.label;
}

/* ---------- Partie / Plateau ---------- */

/* Avant chaque partie locale : l'écran de versus, jusqu'à ce que chaque équipe
   soit prête (l'IA l'est toute seule). En ligne, server/host.js tient ce rôle. */
function versusTeams() {
  const humans = activeTeams().filter((p) => !isAiTeam(p));
  return activeTeams().map((p) => {
    const who = teamIdentity(p);
    const mine = onlineMode ? p === onlineTeam : humans.length === 1 && humans[0] === p;
    const starters = (state.starters[p] || []).slice();
    return {
      team: p, starters, me: mine,
      reserve: (state.decks[p] || []).filter((id) => !starters.includes(id)),
      look: who, bot: who.bot, name: who.name, star: starters.includes(who.star) ? who.star : starters[0],
      can: onlineMode ? mine : !isAiTeam(p)
    };
  });
}

/* ---------- Mode Histoire ----------
   story.js raconte et choisit le combat ; tout ce qui touche aux règles est ici.
   state.story = { side, fight, hard, plus, mods, names, chief, siege, crystal, awake }
   accompagne la partie : elle se sauvegarde et se reprend comme les autres.
   `plus` : PV en plus pour les adversaires. `siege` : { rounds, hp }, la porte à tenir ;
   elle prend la place de l'objectif de A, et l'équipe B n'en a pas. `crystal` : pouvoir de
   l'objectif adverse. `awake` : le chef (`chief`) se transforme quand il est presque battu.
   `lost` : champions perdus par le joueur, compté ici. */
function storyOn() { return !!state.story && !onlineMode && !buildMode && !(starterDialog && starterDialog.open); }
let storyLevel = false;                 // niveau d'IA choisi par l'histoire : une autre partie ne le garde pas
function startStory(cfg) {
  const teams = cfg.mode === "quad" ? TEAMS : ["A", "B"];
  setAiTeams(teams.slice(1));
  humanTeams = ["A"];
  aiDifficulty = cfg.level;
  storyLevel = true;
  buildMode = null;
  setActiveMap(cfg.map);
  state = defaultState();
  state.mode = cfg.mode;
  undoStack = [];
  deselect();
  pendingAbility = pendingSpawn = pendingReplaceChoice = pendingDeathTile = null; replaceQueue = [];
  teams.forEach((p) => {
    state.decks[p] = cfg.teams[p].slice();
    state.starters[p] = cfg.mode === "classic" ? (cfg.starters && p === "A" ? cfg.starters : cfg.teams[p]).slice(0, 3) : cfg.teams[p].slice();
  });
  state.story = cfg.story;
  hideHome();
  presentMatch(true);
}

/* Siège : la porte est déjà là, et tient si elle est encore debout à la fin de la dernière manche. */
function storySiege() { return state.story && state.story.siege || null; }
function siegeLeft() { const g = storySiege(); return g ? Math.max(0, g.rounds - (state.turnCount || 1) + 1) : 0; }

/* Transformation du chef, une seule fois : elle le sauve même d'un coup mortel. */
const AWAKE = { at: 4, heal: 3 };           // réglé en parties entre IA : la finale reste aussi difficile qu'avant
function canAwake(t) {
  const s = state.story;
  return !!s && !!s.awake && t.player === "B" && t.charId === s.chief && !t.awake && t.hp <= AWAKE.at;
}
/* Rend les PV gagnés. Ses coups font ensuite 1 dégât de plus, et sa capacité est prête. */
function awakeChief(t) {
  const before = t.hp;
  t.awake = true;
  t.hp = Math.min(hpMax(t), t.hp + AWAKE.heal);
  t.stunned = 0;
  t.poison = 0;
  if (!t.rainActive) t.cd = 0;
  return t.hp - before;
}
function awakeBonus(t) { return t.awake ? 1 : 0; }

/* Cristaux de la Forêt : pouvoir de l'objectif adverse.
   vie : ses gardiens à 2 cases ou moins regagnent 1 PV à chaque manche ;
   feu : les cases autour de lui brûlent une manche sur trois, annoncées la manche d'avant ;
   pierre : il perd 1 PV de moins par coup tant qu'un gardien est à 2 cases ou moins. */
const CRYSTAL_NAMES = { vie: "Cristal de vie", feu: "Cristal de feu", pierre: "Cristal de pierre" };
function crystalGuards() {
  const o = state.story && state.story.crystal && state.objectivePos && state.objectivePos.B;
  return o ? state.tokens.filter((t) => !t.dead && t.player === "B" && distanceCheb(t.x, t.y, o.x, o.y) <= 2) : [];
}
function crystalCut(team, dmg) {
  return team === "B" && state.story && state.story.crystal === "pierre" && crystalGuards().length ? Math.max(1, dmg - 1) : dmg;
}

/* Cases que le cristal de feu brûle : ses gardiens (IA) ne s'y arrêtent que par nécessité. */
function crystalRing() {
  const o = state.story && state.story.crystal === "feu" && state.objectivePos && state.objectivePos.B, near = [];
  if (!o) return near;
  for (let y = o.y - 1; y <= o.y + 1; y++) for (let x = o.x - 1; x <= o.x + 1; x++) {
    if (x >= 0 && y >= 0 && x < GAME.map.cols && y < GAME.map.rows && (x !== o.x || y !== o.y) && isPassable(x, y)) near.push([x, y]);
  }
  return near;
}
/* Pour poser un gardien : les cases hors de ce feu, s'il en reste. */
function awayFromCrystal(player, cells) {
  const ring = player === "B" ? crystalRing().map(String) : [], safe = cells.filter((c) => !ring.includes(String([c[0], c[1]])));
  return safe.length ? safe : cells;
}

/* Mods : pluie de feu (manches 3, 7…), grand échange (4, 8…), murs mouvants (6, 10…).
   Chacun est décidé et annoncé une manche avant, dans state.story.next : la vue 3D montre alors
   ce qui va changer (flèches, murs à venir, cases rouges), pour que rien ne surprenne le joueur. */
const STORY_MODS = { 3: "fire", 0: "swap", 2: "walls" };
const MOD_NAMES = { fire: "Pluie de feu", swap: "Grand échange", walls: "Murs mouvants", crystal: "Feu autour du cristal" };
function stormCells() { const n = state.story && state.story.next; return n && n.cells || []; }
function shuffled(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function storyRound() {
  const s = state.story;
  if (!s || state.winner) return;
  if (s.siege && state.turnCount > s.siege.rounds && state.objectives.A > 0 && !allDead("A")) {
    state.winner = "A";
    log("La porte a tenu ! Le siège est levé.");
    return;
  }
  if (s.crystal === "vie") crystalGuards().forEach((t) => healToken(t, 1, CRYSTAL_NAMES.vie));
  if (!s.mods && s.crystal !== "feu") return;
  const now = state.turnCount, due = s.next;
  s.next = null;
  state.specialCells = (state.specialCells || []).filter((c) => !c.until || c.until > now);
  if (due && due.round === now) playMod(due);
  const kind = !s.mods ? ((now + 1) % 3 ? null : "crystal") : now + 1 >= 3 ? STORY_MODS[(now + 1) % 4] : null;
  if (!kind) return;
  s.next = { round: now + 1, kind };
  if (kind === "fire") {
    const free = [];
    for (let y = 0; y < GAME.map.rows; y++) for (let x = 0; x < GAME.map.cols; x++) {
      if (!GAME.map.tiles[y][x] && !isVoidCell(x, y) && !isHealCell(x, y) && !isSpeedCell(x, y) && !specialCellAt(x, y) && !isFire(x, y)) free.push([x, y]);
    }
    s.next.cells = shuffled(free).slice(0, 10);
  } else if (kind === "crystal") {
    s.next.cells = crystalRing();
  } else if (kind === "swap") {
    s.next.order = shuffled(state.tokens.filter((t) => !t.dead).map((t) => t.id));
  } else {
    s.next.walls = movedWalls();
  }
  log(MOD_NAMES[kind] + " à la prochaine manche !");
  luxAnim("mod", { mod: kind, soon: true });
}
/* Grand échange : chacun prend la place du suivant ; les éliminés sont sautés. */
function swapPlan(mod) {
  const order = mod.order || [], rank = (t) => (order.indexOf(t.id) + 1 || 99);
  const alive = state.tokens.filter((t) => !t.dead).sort((a, b) => rank(a) - rank(b));
  return alive.length < 2 ? [] : alive.map((t, i) => { const to = alive[(i + 1) % alive.length]; return { id: t.id, x: to.x, y: to.y }; });
}
function playMod(mod) {
  const shown = { mod: mod.kind };
  if (mod.kind === "fire" || mod.kind === "crystal") {
    const rounds = mod.kind === "fire" ? 2 : 1;
    mod.cells.forEach(([x, y]) => {
      if (specialCellAt(x, y)) return;
      state.specialCells.push({ x, y, type: "fire", ownerId: null, until: state.turnCount + rounds });
    });
    shown.cells = mod.cells;
    log(rounds === 2 ? "Pluie de feu : des cases brûlent pendant 2 manches." : "Le cristal de feu brûle les cases autour de lui pendant 1 manche.");
  } else if (mod.kind === "swap") {
    shown.moves = swapPlan(mod);
    shown.moves.forEach((m) => { const t = tokenById(m.id); t.x = m.x; t.y = m.y; });
    log("Grand échange : tous les champions changent de place.");
  } else {
    /* une case vide laissée par KOGA depuis l'annonce peut tout changer : on recalcule alors */
    const old = mapWalls(), walls = mod.walls && wallZones(new Set(mod.walls)) === wallZones(new Set()) ? mod.walls : movedWalls();
    shown.gone = old.filter((k) => !walls.includes(k));
    shown.come = walls.filter((k) => !old.includes(k));
    state.story.walls = walls;
    state.story.rev = state.turnCount + "-" + Math.random();
    log("Murs mouvants : des murs changent de place.");
  }
  luxAnim("mod", shown);
}
/* Nombre de zones séparées par ces murs : les cases vides de KOGA peuvent déjà en isoler une. */
function wallZones(walls) {
  const { cols, rows, tiles } = GAME.map;
  const open = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows && tiles[y][x] !== 1 && !isVoidCell(x, y) && (specialCellAt(x, y) || {}).type !== "block";
  const seen = new Set();
  let n = 0;
  for (let sy = 0; sy < rows; sy++) for (let sx = 0; sx < cols; sx++) {
    if (!open(sx, sy) || seen.has(String([sx, sy]))) continue;
    n++;
    seen.add(String([sx, sy]));
    const queue = [[sx, sy]];
    while (queue.length) {
      const [x, y] = queue.pop();
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
        const k = String([x + dx, y + dy]);
        if (!open(x + dx, y + dy) || seen.has(k) || walls.has(edgeKey(x, y, x + dx, y + dy))) return;
        seen.add(k); queue.push([x + dx, y + dy]);
      });
    }
  }
  return n;
}
/* Autant de murs qu'avant ; un tiers se déplace (demande de l'utilisateur : des changements moins
   brutaux) ; aucun mur ne coupe le terrain en deux. */
function movedWalls() {
  const { cols, rows } = GAME.map, old = mapWalls(), fresh = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (x + 1 < cols) fresh.push(edgeKey(x, y, x + 1, y));
    if (y + 1 < rows) fresh.push(edgeKey(x, y, x, y + 1));
  }
  const mixed = shuffled(old), leave = Math.ceil(old.length / 3), walls = new Set(), before = wallZones(walls);
  /* d'abord les murs qui restent, puis des places neuves, enfin les anciennes s'il en manque */
  for (const key of mixed.slice(leave).concat(shuffled(fresh.filter((k) => !old.includes(k))), mixed)) {
    if (walls.size >= old.length) break;
    if (walls.has(key)) continue;
    walls.add(key);
    if (wallZones(walls) !== before) walls.delete(key);
  }
  return Array.from(walls);
}

let versusRun = null;                    // le versus affiché ; un ancien n'agit plus
function presentMatch(story) {
  if (story !== true) {
    delete state.story;
    if (storyLevel) aiDifficulty = "intermediaire";
    storyLevel = false;
  }
  /* Dernier contrôle : l'arène 15×15 n'accueille que les parties à 4 équipes. */
  const fits = mapIdsForMode(currentMode());
  if (fits.length && !fits.includes(GAME.activeMap)) {
    setActiveMap(fits[Math.floor(Math.random() * fits.length)]);
    state.mapName = GAME.activeMap;
    save();
  }
  if (!window.LuxVersus) { startGame(); return; }
  const ready = versusRun = [];
  const check = (team) => {
    if (!LuxVersus.open || versusRun !== ready || ready.includes(team)) return;
    ready.push(team);
    LuxVersus.update(ready);
    if (!activeTeams().every((p) => ready.includes(p))) return;
    LuxVersus.leave();
    setTimeout(startGame, 750);           // laisse l'équipe se réjouir d'être prête
  };
  LuxVersus.show({ teams: versusTeams(), map: GAME.activeMap, mode: currentMode(), ready, onReady: check, onQuit: quitVersus });
  setTimeout(() => activeTeams().filter(isAiTeam).forEach(check), 1700);
}

function quitVersus() {
  askConfirm({
    title: "Quitter la partie",
    text: onlineMode ? "L'ordinateur jouera à votre place." : "Les équipes choisies seront perdues.",
    yes: "Quitter", no: "Continuer"
  }).then((yes) => {
    if (!yes || !LuxVersus.open) return;
    LuxVersus.close();
    if (onlineMode) onlineLeave();
    else showHome();
  });
}

/* ---------- Reprendre la partie en cours ----------
   startGame() note dans state.session qui joue ; l'accueil propose alors de
   revenir à la partie, même après un rechargement de la page. */
function canResumeGame() {
  return !!state.session && !state.winner && !onlineMode && !lanMode && !tutorial && !!GAME.maps[state.mapName];
}
/* Une seule partie est gardée : prévenir avant d'en effacer une. */
function confirmDropGame() {
  if (!canResumeGame()) return Promise.resolve(true);
  return askConfirm({
    title: "Une partie est en cours", text: "Continuer efface cette partie : vous ne pourrez plus la reprendre.",
    yes: "Effacer la partie", no: "Annuler", danger: true
  });
}
/* JOUER avec une partie en cours : la reprendre ou en commencer une autre. */
function askNewGame() {
  if (!canResumeGame()) return Promise.resolve("new");
  return askChoicePrompt({
    title: "Une partie est en cours", text: "Voulez-vous la reprendre ?", hint: "Une nouvelle partie efface celle-ci.",
    cancel: "Annuler", options: [{ label: "Reprendre la partie", value: "resume", main: true }, { label: "Nouvelle partie", value: "new" }]
  });
}
function resumeGame() {
  if (!canResumeGame()) return;
  const s = state.session;
  Object.assign(botNumbers, s.bots || {});
  setAiTeams(s.ai);
  humanTeams = (s.humans || ["A", "B"]).slice();
  aiDifficulty = s.difficulty || "intermediaire";
  storyLevel = !!state.story;
  buildMode = null;
  renderBuild();
  hideHome();
  document.querySelector('[data-tab="board"]').click();
  const w = state.waiting;
  delete state.waiting;
  if (w) {
    if (w.refund) giveBack(w.refund);
    if (w.grave) kogaDeathZone(w.grave.x, w.grave.y, w.grave.player);
    [w.replace].concat(w.queue || []).forEach((d) => { if (d) handleReserveReplacementOnDeath({ id: d.deadTokenId, charId: d.charId, player: d.player }); });
  }
  save();
  renderBoard();
  if (state.phase === "placement") aiOnGameStart(); else aiScheduleTurn();
  startTurnTimer();
}

function startGame() {
  resetGameStats();
  state.session = { ai: aiTeams.slice(), humans: humanTeams.slice(), difficulty: aiDifficulty, bots: Object.assign({}, botNumbers) };
  delete state.waiting;
  state.tokens = [];
  state.walls = [];
  state.arkWalls = [];
  state.guardZones = [];
  state.reserve = teamMap([]);
  state.turn = "A";
  state.turnCount = 1;
  state.shrinkStep = 0;
  state.log = [];
  state.healingBlocked = false;
  state.objectives = teamMap((p) => GAME.objectives[p] ? GAME.objectives[p].hp : 20);
  state.objectivePos = teamMap(null);
  state.phase = "placement";
  state.placement = teamMap(false);
  state.placingPlayer = "A";
  state.placingStage = noReserveMode() || storySiege() ? "champion" : "objective";
  if (storySiege()) {
    state.objectivePos.A = { x: GAME.objectives.A.x, y: GAME.objectives.A.y };
    state.objectives.A = storySiege().hp;
  }
  state.placingQueue = teamMap((p) => (state.starters[p] || []).slice());
  state.rapidoBuff = null;
  state.bettaCharges = 2;
  state.scrabTriggered = {};
  state.specialCells = [];
  state.score = {};
  state.swapCd = teamMap(0);
  state.activatedTokenId = null;
  state.activatedTokenIds = [];
  state.actionsLeft = maxActionsPerTurn();
  state.winner = null;
  if (!noReserveMode()) {
    activeTeams().forEach((player) => {
      /* Les doublons imposent un comptage par copie (et non un includes). */
      const starterLeft = {};
      (state.starters[player] || []).forEach((id) => {
        starterLeft[id] = (starterLeft[id] || 0) + 1;
      });
      (state.decks[player] || []).forEach((charId) => {
        if ((starterLeft[charId] || 0) > 0) {
          starterLeft[charId]--;
          return;
        }
        const c = charById(charId);
        if (!c) return;
        state.reserve[player].push({ charId, hp: hpMax({ charId, player }) });
      });
    });
    log(storySiege() ? `Siège : placez vos champions, puis protégez la porte pendant ${storySiege().rounds} manches.`
      : "Phase de placement : chaque équipe doit placer son objectif puis ses 3 titulaires dans sa zone.");
  } else if (isQuad()) {
    const aiLabel = aiTeams.length ? ` IA : ${aiTeams.join(", ")}.` : "";
    log(`4 joueurs (4c4c4c4) : 4 champions par équipe, 2 actions par tour, pas de réserve ni d'objectif. Dernière équipe en vie gagne.${aiLabel}`);
  } else {
    log("Rampage (3c3) : pas d'objectif ni de réserve. Placez vos 3 champions, éliminez toute l'équipe adverse.");
  }
  selectedTokenId = null;
    reachable = [];
    attackCells = [];
    pendingAbility = null;
    pendingSpawn = null;
    pendingReplaceChoice = null;
    replaceQueue = [];
    pendingDeathTile = null;
    save();
    renderBoard();
    document.querySelector('[data-tab="board"]').click();
    if (aiMode) aiOnGameStart();
  setTimeout(startTurnTimer, 300);
}

function objectiveDef(player) {
  const o = (GAME.objectives || {})[player];
  const pos = state.objectivePos ? state.objectivePos[player] : null;
  /* Sans objectif posé (Rampage, 4 joueurs) on renvoie une case impossible,
     pour qu'aucune attaque ne puisse viser un objectif fantôme. */
  if (!o || !pos) return { x: -1, y: -1, hp: o ? o.hp : 0 };
  return { x: pos.x, y: pos.y, hp: o.hp };
}

function checkWinnerFromObjective(attackerPlayer) {
  if (noReserveMode()) return;
  const defeated = turnOfOther(attackerPlayer);
  if (state.objectives[defeated] <= 0) {
    state.winner = attackerPlayer;
    log(`L'objectif de l'équipe ${defeated} est détruit ! Victoire de l'équipe ${attackerPlayer}.`);
  }
}

function allDead(player) {
  return state.tokens.every((t) => t.player !== player || t.dead);
}

const HB_PALETTE = {
  idle: ["rgba(167, 139, 250, 0.2)", "rgba(167, 139, 250, 0.075)", "rgba(167, 139, 250, 0.7)"],
  blue: ["rgba(79, 140, 255, 0.2)", "rgba(79, 140, 255, 0.075)", "rgba(79, 140, 255, 0.7)"],
  yellow: ["rgba(255, 183, 77, 0.2)", "rgba(255, 183, 77, 0.075)", "rgba(255, 183, 77, 0.7)"],
  red: ["rgba(255, 107, 107, 0.2)", "rgba(255, 107, 107, 0.075)", "rgba(255, 107, 107, 0.7)"]
};

function updateHeartbeat() {
  const el = document.querySelector(".heartbeat");
  if (!el) return;
  const tok = tokenById(selectedTokenId);
  const c = tok && !tok.dead ? charById(tok.charId) : null;
  const ratio = c && c.hp > 0 ? tok.hp / hpMax(tok) : null;
  const key = ratio === null ? "idle" : ratio > 0.6 ? "blue" : ratio > 0.3 ? "yellow" : "red";
  const [core, soft, line] = HB_PALETTE[key];
  el.style.setProperty("--hb-core", core);
  el.style.setProperty("--hb-soft", soft);
  el.style.setProperty("--hb-line", line);
}

/* À 4 équipes, le joueur est éliminé mais les autres jouent encore : il voit sa défaite, puis
   choisit de regarder la suite ou de quitter. Contre l'IA, les bots attendent son choix. */
let outSeen = false;
function playerOut() {
  const me = ownTeam();
  if (state.phase !== "playing" || !isQuad() || !me || tutorial || !allDead(me)) { outSeen = false; return false; }
  return !state.winner && !outSeen && !pendingDeathTile && !(onlineMode && onlineChoice === me);
}
function watchOn() { outSeen = true; renderBoard(); }
/* Quitter une partie locale perdue : elle compte comme une défaite et n'est plus à reprendre. */
function giveUpLost() {
  state.winner = beatenBy(ownTeam());
  finalizeGameStats();
  save();
  document.dispatchEvent(new CustomEvent("luxeria:state"));
}

/* Bilan de la partie terminée, pour l'écran de fin (victory.js). « lose » : l'équipe du joueur
   s'il a perdu ; « out » : les autres jouent encore. */
function matchSummary() {
  const out = !state.winner, me = ownTeam(), winner = out ? beatenBy(me) : state.winner;
  const lose = me && winner !== me && winner !== "draw" && !outSeen ? me : "";
  const draw = winner === "draw", score = state.score || {};
  const fighters = [];
  const teams = activeTeams().map((p) => {
    const roster = (state.decks[p] || []).slice();
    state.tokens.forEach((t) => { if (t.player === p && !roster.includes(t.charId)) roster.push(t.charId); });
    const sum = Object.assign({ team: p, roster, d: 0, h: 0, k: 0 }, teamIdentity(p));
    roster.forEach((id) => {
      const s = score[p + ":" + id] || { d: 0, h: 0, k: 0 };
      const alive = state.tokens.some((t) => t.player === p && t.charId === id && !t.dead);
      fighters.push({ team: p, id, d: s.d, h: s.h, k: s.k, alive, points: s.d + s.h + 3 * s.k + (alive ? 0.5 : 0) });
      sum.d += s.d; sum.h += s.h; sum.k += s.k;
    });
    return sum;
  });
  /* Champion du match : le plus utile de l'équipe gagnante (de tous, si match nul). */
  const best = fighters.filter((f) => draw || f.team === (lose || winner)).sort((a, b) => b.points - a.points)[0] || null;
  const quick = noReserveMode();
  const how = storySiege()
    ? (state.winner === "B" ? (state.objectives.A <= 0 ? "La porte est tombée." : "Plus personne ne défend la porte.") : allDead("B") ? "Tous les assiégeants sont éliminés." : "La porte a tenu jusqu'au bout.")
    : draw
    ? (quick || state.objectives.A > 0 || state.objectives.B > 0 ? "Plus aucune équipe n'a de champion en jeu." : "Les deux objectifs ont été détruits par le feu au même moment.")
    : quick ? (isQuad() ? "Dernière équipe en vie." : "Tous les champions adverses sont éliminés.")
      : state.objectives[turnOfOther(state.winner)] <= 0 ? "L'objectif adverse est détruit." : "Tous les champions adverses sont éliminés.";
  const lost = !lose || storySiege() ? how : !quick && state.objectives[lose] <= 0 ? "Votre objectif est détruit." : "Tous vos champions sont éliminés.";
  return { winner, draw, lose, out, how: lost, fighters, rounds: state.turnCount || 1, teams, best };
}

/* Point unique de rafraîchissement, appelé après chaque changement d'état.
   Aucun dessin ici : la vue 3D (game3d.js) et son interface (hud3d.js) lisent
   `state`. Le serveur d'une partie en ligne la remplace par une diffusion. */
function renderBoard() {
  const out = playerOut();
  if (window.LuxVictory && !state.winner) { if (out) LuxVictory.show(matchSummary()); else LuxVictory.close(); }
  if (state.winner && !tutorial) {
    finalizeGameStats();
    if (window.LuxStory) LuxStory.ended();
    if (window.LuxVictory) LuxVictory.show(matchSummary());
  }

  onlineRenderWin();

  const blockBtn = document.getElementById("reserve-block");
  blockBtn.classList.toggle("active", state.healingBlocked);
  blockBtn.textContent = state.healingBlocked
    ? "Soins bloqués (PRINCE)"
    : "Activer le blocage des soins";
  document.getElementById("next-turn").disabled = state.phase === "placement" || !!state.winner;
  updateHeartbeat();

  /* La vue 3D et son interface se redessinent sur cet événement. */
  document.dispatchEvent(new CustomEvent("luxeria:state"));

}

function inSpawnZone(player, x, y) {
  const zone = GAME.startZones && GAME.startZones[player];
  return !!zone && zone.some(([sx, sy]) => sx === x && sy === y);
}

function objectiveCellAt(x, y) {
  return activeTeams().some((p) => {
    const pos = state.objectivePos ? state.objectivePos[p] : null;
    return pos && pos.x === x && pos.y === y;
  });
}

function cellPlaceable(x, y) {
  if (state.phase !== "placement") return false;
  let player;
  if (lanMode) {
    const zonePlayer = activeTeams().find((p) => inSpawnZone(p, x, y));
    if (!zonePlayer) return false;
    player = zonePlayer;
  } else {
    player = state.placingPlayer;
  }
  if (state.placement[player]) return false;
  if (!inSpawnZone(player, x, y)) return false;
  if (objectiveCellAt(x, y)) return false;
  if (state.tokens.some((t) => !t.dead && t.x === x && t.y === y)) return false;
  return isPassable(x, y, player);
}

function placeAt(x, y) {
  let player;
  if (lanMode && state.phase === "placement") {
    const zonePlayer = activeTeams().find((p) => inSpawnZone(p, x, y));
    if (!zonePlayer) {
      alert("Choisissez une case dans votre zone de départ.");
      return;
    }
    player = zonePlayer;
  } else {
    player = state.placingPlayer;
  }
  /* En ligne, on ne peut placer que pour son propre camp. */
  if (lanMode && state.phase === "placement") {
    if (player !== lanAskTarget && !isAiTeam(player)) return;
  }
  if (state.placement[player]) return;
  if (!inSpawnZone(player, x, y)) {
    alert(`Choisissez une case dans la zone de départ de l'équipe ${player}.`);
    return;
  }
  if (!isPassable(x, y, player)) {
    alert("Case occupée par un obstacle.");
    return;
  }
  if (state.tokens.some((t) => !t.dead && t.x === x && t.y === y)) {
    alert("Case déjà occupée par un champion.");
    return;
  }
  if (objectiveCellAt(x, y)) {
    alert("Un objectif est déjà posé sur cette case.");
    return;
  }
  pushUndo();

  if (state.placingStage === "objective") {
    if (state.objectivePos[player]) {
      alert("Objectif déjà placé.");
      return;
    }
    state.objectivePos[player] = { x, y };
    if (lanMode) {
      if (activeTeams().every((p) => state.objectivePos[p])) {
        state.placingStage = "champion";
        log("Objectifs posés. Placez vos titulaires.");
      } else {
        log(`Équipe ${player} place son objectif en (${x + 1}, ${y + 1}). En attente de l'autre équipe.`);
      }
    } else {
      state.placingStage = "champion";
      log(`Équipe ${player} place son objectif en (${x + 1}, ${y + 1}).`);
    }
    fxCell(x, y, "objective");
  } else {
    const queue = state.placingQueue[player];
    if (!queue.length) return;
    const charId = queue.shift();
    const c = charById(charId);
    const newId = `${player}-${charId}-${Date.now()}`;
    state.tokens.push({
      id: newId,
      charId,
      player,
      x,
      y,
      hp: hpMax({ charId, player }),
      dead: false,
      cd: 0,
      hasMoved: false,
      hasAttacked: false,
      abilityUsed: false,
      buffs: { abyss: false, braut: false },
      scrabTaken: 0,
      poison: 0,
      jayAura: false,
      jayAuraTurns: 0,
      rainActive: false
    });
    log(`Équipe ${player} place ${c.name} en (${x + 1}, ${y + 1}).`);
    if (!queue.length) {
      state.placement[player] = true;
      if (lanMode) {
        if (activeTeams().every((p) => state.placement[p])) {
          state.phase = "playing";
          state.placingPlayer = "A";
          state.turn = "A";
          state.turnCount = 1;
          state.activatedTokenIds = [];
          state.actionsLeft = maxActionsPerTurn();
          log(noReserveMode() ? "Placement terminé. La partie commence !" : "Placement terminé. La partie commence !");
        } else {
          log(`Équipe ${player} a terminé son placement. En attente de l'autre équipe…`);
        }
      } else {
        const next = activeTeams().find((p) => !state.placement[p]);
        if (next) {
          state.placingPlayer = next;
          state.placingStage = noReserveMode() || storySiege() ? "champion" : "objective";
          log(isQuad()
            ? `Équipe ${player} terminée. Équipe ${next} : placez vos ${teamSizeTarget()} champions.`
            : isRampage()
              ? `Équipe ${player} terminée. Équipe ${next} : placez vos 3 champions.`
              : storySiege() ? `Équipe ${player} terminée. Les assiégeants se placent.`
              : `Équipe ${player} terminée. Équipe ${next} : placez votre objectif puis vos titulaires.`);
        } else {
          state.phase = "playing";
          state.placingPlayer = activeTeams()[0];
          state.turn = activeTeams()[0];
          state.turnCount = 1;
          state.activatedTokenIds = [];
          state.actionsLeft = maxActionsPerTurn();
          log(isQuad()
            ? "Placement terminé. La partie 4 joueurs commence !"
            : isRampage()
              ? "Placement terminé. La partie Rampage commence !"
              : "Placement terminé. La partie commence !");
        }
      }
    }
  }
  save();
  renderBoard();
  if (aiMode) aiMaybeSchedulePlacement();
}

/* Les zones de départ sont fixes : on ne peut plus ajouter ni retirer de
   cases depuis l'éditeur de terrain. */

/* ---------- Éditeur de terrain ----------
   Chaque coup de pinceau est enregistré aussitôt et peut être défait. */
const EDIT_CELLS = ["fireCells", "healCells", "speedCells", "voidCells"];
const editUndo = [];
let editMirror = true;          // chaque équipe reçoit la même chose en face

/* La forme peinte, puis ses copies en face : un demi-tour à deux équipes, trois quarts de tour à quatre. */
function editTwins(cells) {
  const m = GAME.map, square = m.cols === m.rows, out = [cells];
  const turn = ([x, y]) => square ? [m.cols - 1 - y, x] : [m.cols - 1 - x, m.rows - 1 - y];
  if (editMirror) for (let i = square ? 3 : 1; i > 0; i--) out.push(out[out.length - 1].map(turn));
  return out;
}
function editSnapshot() {
  editUndo.push(JSON.stringify(["edgesWalls"].concat(EDIT_CELLS).map((k) => GAME.map[k] || [])));
  if (editUndo.length > 200) editUndo.shift();
}
function editDone() {
  GAME.edgeSet = new Set(GAME.map.edgesWalls);
  GAME.fireCells = GAME.map.fireCells;
  saveUserMap(GAME.activeMap);
  renderBoard();
}
function undoEdit() {
  if (!editUndo.length) return;
  const old = JSON.parse(editUndo.pop());
  ["edgesWalls"].concat(EDIT_CELLS).forEach((k, i) => { GAME.map[k] = old[i]; });
  editDone();
}
function toggleEditWall(x1, y1, x2, y2) {
  const m = GAME.map, inside = (c) => c[0] >= 0 && c[1] >= 0 && c[0] < m.cols && c[1] < m.rows;
  if (!inside([x2, y2])) return;
  editSnapshot();
  const add = m.edgesWalls.indexOf(edgeKey(x1, y1, x2, y2)) < 0;
  editTwins([[x1, y1], [x2, y2]]).forEach(([a, b]) => {
    const key = edgeKey(a[0], a[1], b[0], b[1]), idx = m.edgesWalls.indexOf(key);
    if (add && idx < 0) m.edgesWalls.push(key);
    if (!add && idx >= 0) m.edgesWalls.splice(idx, 1);
  });
  editDone();
}
/* Une case n'a qu'un effet : le nouveau remplace l'ancien. */
function toggleEditCell(list, x, y) {
  editSnapshot();
  const m = GAME.map, same = ([a, b]) => ([cx, cy]) => cx === a && cy === b, add = !(m[list] || []).some(same([x, y]));
  editTwins([[x, y]]).forEach(([c]) => {
    EDIT_CELLS.forEach((k) => { m[k] = (m[k] || []).filter((o) => !same(c)(o)); });
    if (add) m[list].push(c);
  });
  editDone();
}

function canAttackAt(x, y) {
  return attackCells.some(([ax, ay]) => ax === x && ay === y);
}

/* « 1 tour », « 2 tours », « 3 cases spéciales » */
function compter(n, mots) {
  return n + " " + (n > 1 ? mots.split(" ").map((m) => m + "s").join(" ") : mots);
}

function handleTokenClick(t) {
  if (busy || pendingReplaceChoice) return;
  if (aiBlocksInput()) return;
  if (editMode) return;
  if (pendingAbility) {
    resolvePendingOnCell(t.x, t.y);
    return;
  }
  if (state.phase === "placement" || state.winner) {
    openCharDialog(charById(t.charId), t.hp, hpMax(t), t.player);
    return;
  }
  if (selectedTokenId) {
    const sel = tokenById(selectedTokenId);
    if (sel && sel.player !== t.player && canAttackAt(t.x, t.y)) {
      attackAt(t.x, t.y);
      return;
    }
  }
  if (t.player === state.turn && !t.dead) {
    if ((t.stunned || 0) > 0) {
      openCharDialog(charById(t.charId), t.hp, hpMax(t), t.player);
      return;
    }
    if (selectedTokenId === t.id) {
      deselect();
      return;
    }
    selectToken(t.id);
    return;
  }
  openCharDialog(charById(t.charId), t.hp, hpMax(t), t.player);
}

function cellClick(x, y) {
  if (busy) return;
  if (aiBlocksInput() && !humanReplacing()) return;
  /* En édition, les clics sur le plateau ne modifient plus les zones de
     départ : seuls les murs et les cases spéciales restent éditables. */
  if (editMode) return;
  if (pendingSpawn) {
    commitSpawnPlacement(x, y);
    return;
  }
  if (state.phase === "placement") {
    placeAt(x, y);
    return;
  }
  if (state.winner) {
    alert("La partie est terminée. Relancez une partie.");
    return;
  }
  if (pendingAbility) {
    resolvePendingOnCell(x, y);
    return;
  }
  if (selectedTokenId) {
    const stok = tokenById(selectedTokenId);
    if (stok && canAttackAt(x, y) && arkWallBetween(stok.x, stok.y, x, y)) {
      attackAt(x, y);
      return;
    }
  }
  if (selectedTokenId && reachable.some(([rx, ry]) => rx === x && ry === y)) {
    moveToken(selectedTokenId, x, y);
    return;
  }
  if (selectedTokenId && canAttackAt(x, y)) {
    attackAt(x, y);
    return;
  }
  const tok = state.tokens.find((t) => !t.dead && t.x === x && t.y === y && t.player === state.turn);
  if (tok) selectToken(tok.id);
  else if (selectedTokenId) deselect();
}

/* Un champion « activé » peut enchaîner déplacement + attaque + capacité.
   En mode 4 joueurs, une équipe peut activer 2 champions par tour (1 dans les
   autres modes) ; les champions déjà activés restent utilisables. */
function markActivated(tok) {
  if (!tok) return;
  state.activatedTokenIds = state.activatedTokenIds ||
    (state.activatedTokenId ? [state.activatedTokenId] : []);
  if (state.activatedTokenIds.includes(tok.id)) return;
  if (state.activatedTokenIds.length >= maxActionsPerTurn()) return;
  state.activatedTokenIds.push(tok.id);
  state.activatedTokenId = tok.id;
  state.actionsLeft = Math.max(0, maxActionsPerTurn() - state.activatedTokenIds.length);
}

function championAlreadyActed(tok) {
  if (!tok) return false;
  state.activatedTokenIds = state.activatedTokenIds ||
    (state.activatedTokenId ? [state.activatedTokenId] : []);
  if (state.activatedTokenIds.includes(tok.id)) return false;
  return state.activatedTokenIds.length >= maxActionsPerTurn();
}

function activationLimitMessage() {
  return maxActionsPerTurn() > 1
    ? "Deux champions maximum peuvent agir par tour : passez au tour suivant."
    : "Un seul champion peut agir par tour : passez au tour suivant.";
}

function selectToken(id) {
  const tok = tokenById(id);
  if (!tok) return;
  selectedTokenId = id;
  if (isTurnOf(tok.player) && !(tok.stunned > 0)) {
    const blocked = championAlreadyActed(tok);
    const spent = tok.hasAttacked || tok.abilityUsed;
    const frozen = state.guardZones.some((z) => Math.abs(z.x - tok.x) <= 1 && Math.abs(z.y - tok.y) <= 1);
    reachable = frozen || tok.abilityUsed || blocked ? [] : reachableFrom(tok.x, tok.y, movementBudget(tok), tok.player);
    attackCells = spent || blocked ? [] : attackCellsOf(tok);
  } else {
    reachable = [];
    attackCells = [];
  }
  pendingAbility = null;
  renderBoard();
}

function deselect() {
  selectedTokenId = null;
  reachable = [];
  attackCells = [];
  renderBoard();
}

/* ---------- Rétrécissement de la carte (zone de feu) ----------
   Le feu gagne du terrain par couches, à la fin d'un TOUR COMPLET (A+B).
   Mode normal (objectif) : tous les 7 tours.
   Barème : 7 (longueur 1), 14 (longueur 2), 21 (largeur 1),
   28 (longueur 3), 35 (largeur 2), 42 (largeur 3).
   "longueur" = bords haut/bas, "largeur" = bords gauche/droite. */
const SHRINK_SCHEDULE = [
  { round: 7, axis: "length", layer: 1 },
  { round: 14, axis: "length", layer: 2 },
  { round: 21, axis: "width", layer: 1 },
  { round: 28, axis: "length", layer: 3 },
  { round: 35, axis: "width", layer: 2 },
  { round: 42, axis: "width", layer: 3 }
];

/* Rampage : le feu démarre au tour 3 puis avance tous les 3 tours. Passé le
   tour 18, la contraction continue sans fin (toujours tous les 3 tours) en
   suivant le cycle [largeur, largeur, largeur, longueur, largeur] à répétition,
   en sautant les couches déjà brûlées, jusqu'à ce que TOUT le plateau soit en
   feu (toutes les colonnes ET toutes les lignes atteintes). */
const RAMPAGE_SHRINK_BASE = [
  { round: 3, axis: "length", layer: 1 },
  { round: 6, axis: "length", layer: 2 },
  { round: 9, axis: "width", layer: 1 },
  { round: 12, axis: "length", layer: 3 },
  { round: 15, axis: "width", layer: 2 },
  { round: 18, axis: "width", layer: 3 }
];
const RAMPAGE_SHRINK_CYCLE = ["width", "width", "width", "length", "width"];

/* Mode 4V4V4V4 : le feu démarre au tour 3 (annoncé au tour 2), puis avance
   tous les 4 tours (tours 3, 7, 11… ; un tour = une manche complète A+B+C+D).
   Contrairement aux autres modes, la carte rétrécit en carré : longueur ET
   largeur dans le même palier. */
let _quadSchedule = null;
let _quadScheduleKey = "";

function quadShrinkSchedule() {
  const rows = (GAME.map && GAME.map.rows) || 0;
  const cols = (GAME.map && GAME.map.cols) || 0;
  if (!rows || !cols) return [];
  const key = rows + "x" + cols;
  if (_quadScheduleKey === key && _quadSchedule) return _quadSchedule;
  const maxLayer = Math.max(Math.ceil(rows / 2), Math.ceil(cols / 2));
  const sched = [];
  for (let layer = 1; layer <= maxLayer; layer++) {
    sched.push({ round: layer * 4 - 1, axis: "square", layer: layer });
  }
  _quadSchedule = sched;
  _quadScheduleKey = key;
  return sched;
}

let _rampageSchedule = null;
let _rampageScheduleKey = "";

function rampageShrinkSchedule() {
  const rows = (GAME.map && GAME.map.rows) || 0;
  const cols = (GAME.map && GAME.map.cols) || 0;
  const sched = RAMPAGE_SHRINK_BASE.map((e) => ({ round: e.round, axis: e.axis, layer: e.layer }));
  if (!rows || !cols) return sched;
  const key = rows + "x" + cols;
  if (_rampageScheduleKey === key && _rampageSchedule) return _rampageSchedule;
  const maxW = Math.ceil(cols / 2);
  const maxL = Math.ceil(rows / 2);
  let nextW = 4, nextL = 4, ci = 0, round = 21;
  while ((nextW <= maxW || nextL <= maxL) && sched.length < 400) {
    let axis = RAMPAGE_SHRINK_CYCLE[ci % RAMPAGE_SHRINK_CYCLE.length];
    ci++;
    if (axis === "width" && nextW > maxW) axis = "length";
    else if (axis === "length" && nextL > maxL) axis = "width";
    if (axis === "width") sched.push({ round: round, axis: "width", layer: nextW++ });
    else sched.push({ round: round, axis: "length", layer: nextL++ });
    round += 3;
  }
  _rampageSchedule = sched;
  _rampageScheduleKey = key;
  return sched;
}

function activeShrinkSchedule() {
  if (isQuad()) return quadShrinkSchedule();
  return isRampage() ? rampageShrinkSchedule() : SHRINK_SCHEDULE;
}

function shrinkCellsFor(entry) {
  const cells = [];
  const rows = GAME.map.rows;
  const cols = GAME.map.cols;
  const i = entry.layer - 1;
  if (entry.axis === "square") {
    const seen = new Set();
    const push = function (x, y) {
      const k = x + "," + y;
      if (!seen.has(k)) {
        seen.add(k);
        cells.push([x, y]);
      }
    };
    [i, rows - 1 - i].forEach(function (yy) {
      if (yy < 0 || yy >= rows) return;
      for (let x = 0; x < cols; x++) push(x, yy);
    });
    [i, cols - 1 - i].forEach(function (xx) {
      if (xx < 0 || xx >= cols) return;
      for (let y = 0; y < rows; y++) push(xx, y);
    });
    return cells;
  }
  if (entry.axis === "length") {
    var l1 = [i, rows - 1 - i];
    for (var a = 0; a < l1.length; a++) {
      var yy = l1[a];
      if (yy < 0 || yy >= rows) continue;
      for (var x = 0; x < cols; x++) cells.push([x, yy]);
    }
  } else {
    var w1 = [i, cols - 1 - i];
    for (var b = 0; b < w1.length; b++) {
      var xx = w1[b];
      if (xx < 0 || xx >= cols) continue;
      for (var y = 0; y < rows; y++) cells.push([xx, y]);
    }
  }
  return cells;
}

let _burnCache = null;
let _burnCacheKey = "";
function burnedCellSet() {
  const key = (state && state.shrinkStep) + "|" + (state && state.mode) + "|" + (GAME.activeMap || "") + "|" + (GAME.map.cols || 0) + "x" + (GAME.map.rows || 0);
  if (_burnCacheKey !== key) {
    _burnCache = new Set();
    const s = state && state.shrinkStep || 0;
    const schedule = activeShrinkSchedule();
    for (let k = 0; k < s && k < schedule.length; k++) {
      shrinkCellsFor(schedule[k]).forEach(([x, y]) => _burnCache.add(x + "," + y));
    }
    _burnCacheKey = key;
  }
  return _burnCache;
}

function isBurned(x, y) {
  return burnedCellSet().has(x + "," + y);
}

/* Cases qui vont brûler : le prochain palier et la pluie de feu annoncée. */
function dangerCellSet() {
  const rain = stormCells(), ring = shrinkDangerSet();
  if (!rain.length) return ring;
  const set = new Set(rain.map(([x, y]) => x + "," + y));
  return { size: ring.size + set.size, has: (k) => set.has(k) || ring.has(k) };
}
/* Couche qui va s'embraser : prévenue un tour (complet) à l'avance. */
function shrinkDangerSet() {
  var mapSet = {};
  var arr = [];
  try {
    if (typeof state === "undefined" || typeof SHRINK_SCHEDULE === "undefined") {
      return { size: 0, has: function () { return false; } };
    }
    if (!state) return { size: 0, has: function () { return false; } };
    var step = state.shrinkStep;
    if (step < 0) step = 0;
    var next = activeShrinkSchedule()[step];
    if (!next) return { size: 0, has: function () { return false; } };
    var tcount = (typeof state.turnCount === "number") ? state.turnCount : 0;
    var diff = next.round - tcount;
    if (diff > 1 || diff < 0) return { size: 0, has: function () { return false; } };
    var cells = shrinkCellsFor(next);
    for (var i = 0; i < cells.length; i++) {
      var c = cells[i];
      var k = c[0] + "," + c[1];
      if (!mapSet[k]) {
        mapSet[k] = true;
        arr.push(k);
      }
    }
  } catch (e) {
    return { size: 0, has: function () { return false; } };
  }
  return {
    size: arr.length,
    has: function (k) { return mapSet[k] === true; }
  };
}

function nextShrinkInfo() {
  return activeShrinkSchedule()[state.shrinkStep] || null;
}

/* Le feu brûle uniquement l'objectif qui se trouve réellement sur une case en
   feu (1 dégât par manche). L'autre objectif n'est PAS affecté. */
function burnObjectives() {
  var sides = ["A", "B"];
  for (var i = 0; i < sides.length; i++) {
    var t = sides[i];
    var pos = state.objectivePos ? state.objectivePos[t] : null;
    if (!pos) continue;
    if (state.objectives[t] <= 0) continue;
    if (!isFire(pos.x, pos.y)) continue;
    state.objectives[t] = Math.max(0, state.objectives[t] - 1);
    log(`L'objectif de l'équipe ${t} est sur une case en feu : 1 dégât (${state.objectives[t]} PV).`);
  }
  if (state.winner) return;
  var aDead = state.objectives.A <= 0;
  var bDead = state.objectives.B <= 0;
  if (aDead && bDead) {
    state.winner = "draw";
    log(`Les deux objectifs sont détruits en même temps par le feu : match nul !`);
  } else if (aDead) {
    state.winner = "B";
    log(`L'objectif de l'équipe A est détruit par le feu ! Victoire de l'équipe B.`);
  } else if (bDead) {
    state.winner = "A";
    log(`L'objectif de l'équipe B est détruit par le feu ! Victoire de l'équipe A.`);
  }
}

/* Applique, en fin de tour complet, toutes les couches dont le tour est atteint. */
function applyShrinkRound(completedRound) {
  const schedule = activeShrinkSchedule();
  while (state.shrinkStep < schedule.length && schedule[state.shrinkStep].round <= completedRound) {
    const ev = schedule[state.shrinkStep];
    state.shrinkStep++;
    if (state.winner) break;
    const edgeLabel = ev.axis === "square" ? "bords haut/bas et gauche/droite (carré)"
      : ev.axis === "length" ? "bords haut/bas" : "bords gauche/droite";
    log(`Le feu gagne du terrain — ${edgeLabel} (couche ${ev.layer}).`);
    if (state.winner) break;
  }
}

/* La case laissée par KOGA remplace celle du terrain. */
function mapCellCovered(x, y) {
  const sp = specialCellAt(x, y);
  return !!sp && !!sp.over;
}

function isFire(x, y) {
  if (!mapCellCovered(x, y) && (GAME.map.fireCells || []).some(([fx, fy]) => fx === x && fy === y)) return true;
  const sp = specialCellAt(x, y);
  if (sp && sp.type === "fire") return true;
  return isBurned(x, y);
}

function specialCellAt(x, y) {
  return (state.specialCells || []).find((s) => s.x === x && s.y === y) || null;
}

function isHealCell(x, y) {
  return !mapCellCovered(x, y) && (GAME.map.healCells || []).some(([hx, hy]) => hx === x && hy === y);
}

function isSpeedCell(x, y) {
  if (!mapCellCovered(x, y) && (GAME.map.speedCells || []).some(([sx, sy]) => sx === x && sy === y)) return true;
  const sp = specialCellAt(x, y);
  return !!sp && sp.type === "speed";
}

function isVoidCell(x, y) {
  return (GAME.map.voidCells || []).some(([vx, vy]) => vx === x && vy === y);
}

/* « case de vide », jamais « case vide » : une case vide, c'est une case où il n'y a rien. */
const KOGA_TILES = {
  block: { name: "case de vide", note: "Personne ne peut y passer" },
  heal: { name: "case soin", note: "+1 PV quand on s'y arrête" },
  fire: { name: "case en feu", note: "1 dégât quand on y passe" },
  speed: { name: "case de vitesse", note: "Double le déplacement restant" }
};

function kogaDeathZone(x, y, player) {
  const order = Object.keys(KOGA_TILES);
  let type = "block";
  /* IA : l'ordinateur choisit tout seul la case laissée par KOGA (feu pour
     punir les adversaires proches, sinon obstacle). Aucune fenêtre bloquante. */
  if (aiMode && isAiTeam(player)) {
    if (aiStrong()) { leaveKogaTile(x, y, aiKogaTile(x, y, player)); return; }
    const nearEnemy = state.tokens.some((t) =>
      !t.dead && isAiTeam(t.player) === false && t.player !== player
        && Math.abs(t.x - x) <= 1 && Math.abs(t.y - y) <= 1);
    type = nearEnemy ? "fire" : "block";
    leaveKogaTile(x, y, type);
    return;
  }
  /* Le joueur de KOGA choisit ; la partie attend sa réponse. Si la chute vient
     de décider la partie, la question n'a plus lieu d'être. */
  pendingDeathTile = { x, y, player };
  deathTileDone = Promise.resolve().then(() => state.winner ? null : askChoicePrompt({
    title: "Dernière volonté de KOGA",
    text: "KOGA est éliminé : quelle case laisse-t-il à l'endroit de sa chute ?",
    must: true,
    team: player,
    auto: "block",
    options: order.map((t) => ({ label: KOGA_TILES[t].name.charAt(0).toUpperCase() + KOGA_TILES[t].name.slice(1), note: KOGA_TILES[t].note, value: t, tile: t }))
  })).then((pick) => {
    if (!pendingDeathTile) return;            /* partie relancée ou coup annulé entre-temps */
    pendingDeathTile = null;
    leaveKogaTile(x, y, order.indexOf(pick) >= 0 ? pick : type);
    save();
    renderBoard();
  });
}

function leaveKogaTile(x, y, type) {
  /* la case choisie remplace ce qui s'y trouvait : autre KOGA, CALIX, pluie de feu ou terrain */
  state.specialCells = (state.specialCells || []).filter((c) => !(c.x === x && c.y === y));
  state.specialCells.push({ x, y, type, ownerId: null, over: true });
  log(`KOGA laisse une ${KOGA_TILES[type].name} sur sa case de mort (${x + 1}, ${y + 1}).`);
  fxCell(x, y, type === "block" ? "earth" : type === "heal" ? "aura" : type === "speed" ? "gold" : "objective");
}

/* ---------- Cases de CALIX ---------- */

const CALIX_QUOTA = { block: 1, fire: 2, heal: 1, speed: 1 };

const CALIX_TYPE_LABEL = {
  block: "de vide",
  fire: "en feu",
  heal: "soin",
  speed: "de vitesse"
};

function calixCellsOf(tokenId) {
  return (state.specialCells || []).filter((s) => s.ownerId === tokenId);
}

function calixQuotaLeft(tokenId, type) {
  const used = calixCellsOf(tokenId).filter((s) => s.type === type).length;
  return Math.max(0, (CALIX_QUOTA[type] || 0) - used);
}

function calixAvailableTypes(tokenId) {
  return Object.keys(CALIX_QUOTA).filter((t) => calixQuotaLeft(tokenId, t) > 0);
}

function calixRemoveCells(tokenId) {
  const removed = calixCellsOf(tokenId);
  state.specialCells = (state.specialCells || []).filter((s) => s.ownerId !== tokenId);
  return removed;
}

/* Raison pour laquelle CALIX ne peut pas poser de case ici ("" = placement possible).
   fromTok = lanceur : la case doit obligatoirement être à sa portée (ligne droite,
   aucune diagonale, comme toutes les portées du jeu). */
function calixPlaceBlock(x, y, player, fromTok) {
  if (x < 0 || y < 0 || x >= GAME.map.cols || y >= GAME.map.rows) return "hors du plateau";
  if (fromTok) {
    const c = charById(fromTok.charId);
    if (!inStraightLine(fromTok.x, fromTok.y, x, y, c.range)) return "hors de portée";
  }
  if (GAME.map.tiles[y] && GAME.map.tiles[y][x] === 1) return "mur du terrain";
  if (state.tokens.some((t) => !t.dead && t.x === x && t.y === y)) return "champion présent";
  if (objectiveCellAt(x, y)) return "objectif";
  if (specialCellAt(x, y)) return "case spéciale déjà posée";
  if (state.walls.some((w) => w.x === x && w.y === y)) return "mur de GUARD";
  if (isVoidCell(x, y)) return "case de vide du terrain";
  if (
    (GAME.map.fireCells || []).some(([a, b]) => a === x && b === y) ||
    (GAME.map.healCells || []).some(([a, b]) => a === x && b === y) ||
    (GAME.map.speedCells || []).some(([a, b]) => a === x && b === y)
  ) return "effet de terrain";
  for (const gz of state.guardZones) {
    if (Math.abs(gz.x - x) <= 1 && Math.abs(gz.y - y) <= 1) return "dôme de GUARD";
  }
  return "";
}

function calixCanPlace(x, y, player, fromTok) {
  return calixPlaceBlock(x, y, player, fromTok) === "";
}

/* ---------- Poison de RANIUM ---------- */

/* Un soin (case, JAY, A.D., BETTA, MOM'S, KOGA) dissipe toutes les couches. */
function healToken(tok, amount, source, healer) {
  if (!tok || tok.dead || amount <= 0) return 0;
  const max = hpMax(tok);
  if (tok.hp >= max) return 0;
  // Purple Rain de PRINCE : aucun soin n'est possible sur le terrain.
  if (state.healingBlocked) {
    log(`Soin impossible : la Purple Rain de PRINCE bloque tous les soins (${source || "source inconnue"}).`);
    return 0;
  }
  const before = tok.hp;
  tok.hp = Math.min(max, tok.hp + amount);
  const gained = tok.hp - before;
  if (gained > 0) {
    clearPoison(tok, source);
    if (typeof trackHeal === "function") trackHeal();
    if (healer) tally(tok.player, healer, "h", gained);
    luxAnim("heal", { id: tok.id, charId: tok.charId, amount: gained, by: healer ? charById(healer).name : source === "case soin" ? "Case soin" : "Équipe" });
  }
  return gained;
}

/* Trajet qui sera suivi si le joueur clique cette case, ou null. Même calcul
   que le déplacement : l'aperçu est une promesse tenue. */
function previewPath(x, y) {
  if (busy || editMode || pendingAbility || pendingSpawn || state.winner || state.phase !== "playing") return null;
  const sel = tokenById(selectedTokenId);
  if (!sel || sel.dead || !isTurnOf(sel.player)) return null;
  if (!reachable.some(([rx, ry]) => rx === x && ry === y)) return null;
  if (canAttackAt(x, y) && arkWallBetween(sel.x, sel.y, x, y)) return null;
  const path = pathTo(sel, x, y);
  return path ? path.slice(1) : null;
}

/* Dégâts qu'infligerait une attaque, sans rien modifier ni consommer. Doit
   rester d'accord avec attackValue et applyDamageToToken. */
function previewDamage(attacker, target) {
  let dmg = charById(attacker.charId).atk + awakeBonus(attacker);
  if (attacker.charId === "rapido" && attacker.flurry) dmg = 3;
  else if (target && attacker.buffs && attacker.buffs.braut) {
    dmg = (charById(target.charId).role === "colosse" ? 7 : 6) + awakeBonus(attacker);
  }
  if (!target) return crystalCut(turnOfOther(attacker.player), dmg);
  if (target.buffs && target.buffs.abyss) dmg = Math.floor(dmg / 2);
  if (dmg > 0 && xixzPacifActive(target)) dmg -= 1;
  return dmg;
}

function inGuardDome(tok) {
  return state.guardZones.some((z) => Math.abs(z.x - tok.x) <= 1 && Math.abs(z.y - tok.y) <= 1);
}

/* La capacité peut-elle être lancée maintenant ? { ready, auto, reason } */
function abilityStatus(tok) {
  const no = (reason) => ({ ready: false, auto: false, reason });
  if (tok.charId === "koga" || tok.charId === "xixz") {
    return { ready: false, auto: true, reason: "Capacité passive : elle se déclenche toute seule." };
  }
  if (!isTurnOf(tok.player)) return no("Ce n'est pas son tour.");
  if ((tok.stunned || 0) > 0) return no("Immobilisé : il ne peut pas agir ce tour.");
  if (inGuardDome(tok)) return no("Enfermé dans un Dôme de Verre.");
  if (championAlreadyActed(tok)) return no(activationLimitMessage());
  if (tok.cd > 0) return no(`En recharge : encore ${compter(tok.cd, "tour")}.`);
  if (tok.buffs && tok.buffs.braut && tok.charId === "braut") return no("Déjà prête : la prochaine attaque sera dévastatrice.");
  if (tok.buffs && tok.buffs.abyss && tok.charId === "abyss") return no("Déjà solidifié : la prochaine attaque reçue sera réduite de moitié.");
  if (tok.buffs && tok.buffs.vini && tok.charId === "vini") return no("Déjà prêt : la prochaine attaque reçue sera renvoyée.");
  if (tok.charId === "jay" && tok.jayAura) return no(`Aura active : encore ${compter(tok.jayAuraTurns || 0, "tour")}.`);
  if (tok.abilityUsed) return no("Capacité déjà utilisée ce tour.");
  if (tok.hasAttacked) return no("Impossible après une attaque.");
  if (tok.charId === "rapido" && tok.flurry) return no("Déferlement en cours.");
  if (tok.charId === "rapido" && tok.hasMoved) return no("À lancer avant de se déplacer.");
  if (tok.charId === "betta" && !(state.bettaCharges > 0)) return no("Plus aucun enchantement en stock.");
  const obstacle = abilityObstacle(tok);
  if (obstacle) return no(obstacle);
  return { ready: true, auto: false, reason: "" };
}

/* Purple Rain interdit aussi le changement volontaire. L'entrée à la place d'un
   champion éliminé reste permise : sans elle, une équipe pourrait perdre sans jouer. */
const RAIN_NO_SWAP = "Remplacement impossible : la Purple Rain de PRINCE dure jusqu'à la prochaine élimination.";

/* Le champion peut-il être échangé avec la réserve ? { ready, reason } */
function swapStatus(tok) {
  const no = (reason) => ({ ready: false, reason });
  if (state.phase !== "playing" || !isTurnOf(tok.player)) return no("Ce n'est pas son tour.");
  if (!(state.reserve[tok.player] || []).length) return no("Réserve vide.");
  if (state.healingBlocked) return no(RAIN_NO_SWAP);
  if (swapCooldown(tok.player) > 0) return no(`Changement possible dans ${compter(swapCooldown(tok.player), "tour")}.`);
  if ((tok.stunned || 0) > 0) return no("Immobilisé : il ne peut pas sortir.");
  if (inGuardDome(tok)) return no("Enfermé dans un Dôme de Verre.");
  if (championAlreadyActed(tok)) return no(activationLimitMessage());
  if (pendingAbility || pendingSpawn) return no("Terminez d'abord l'action en cours.");
  if (!freeSpawnCells(tok.player, tok.id).length) return no("Aucune case libre dans votre zone de départ.");
  return { ready: true, reason: "" };
}

function clearPoison(tok, source) {
  if (!tok || !(tok.poison > 0)) return;
  const layers = tok.poison;
  tok.poison = 0;
  fxCell(tok.x, tok.y, "aura");
  log(
    `${charById(tok.charId).name} est soigné : le poison de RANIUM se dissipe${source ? " (" + source + ")" : ""} (${compter(layers, "couche retirée")}).`
  );
}

/* Dégâts de poison appliqués au début du tour de la victime. */
function applyPoisonDamage(tok) {
  if (!tok || tok.dead || !(tok.poison > 0)) return;
  const layers = tok.poison;
  log(`${charById(tok.charId).name} subit ${compter(layers, "dégât")} de poison.`);
  applyDamageToToken(tok, layers, null, { poison: true });
}

function kogaAttackHeal(k) {
  if (!k || k.dead) return;
  const c = charById(k.charId);
  if (!c || c.id !== "koga" || k.hp >= hpMax(k)) return;
  if (healToken(k, 1, undefined, "koga") > 0) {
    log(`KOGA récupère 1 PV après son attaque (${k.hp}/${hpMax(k)} PV).`);
  }
}

/* 1 dégât si (x, y) est une case en feu. `staying` = le champion n'a pas bougé,
   il reste dans le feu au début de son tour. Renvoie vrai si des dégâts ont été infligés. */
function fireAt(tok, x, y, staying) {
  if (!tok || tok.dead) return false;
  if (!isFire(x, y)) return false;
  const name = charById(tok.charId).name;
  log(staying
    ? `${name} (${tok.player}) est toujours sur une case en feu : 1 dégât.`
    : `${name} (${tok.player}) traverse une case en feu : 1 dégât.`);
  applyDamageToToken(tok, 1, null, { terrain: true });
  return true;
}

/* Soins uniquement sur la case où le champion s'arrête (case soin du terrain et
   case soin posée par KOGA ou CALIX). Le feu, lui, se compte par case traversée. */
function healCellKindAt(x, y) {
  if (isBurned(x, y)) return false;
  if (isHealCell(x, y)) return true;
  const sp = specialCellAt(x, y);
  return !!sp && sp.type === "heal";
}

function healCellOnStop(tok) {
  if (!tok || tok.dead || tok.healCellUsed) return;
  const max = hpMax(tok);
  const sp = specialCellAt(tok.x, tok.y);
  const isSpecial = !!sp && sp.type === "heal";
  if (!isSpecial && !isHealCell(tok.x, tok.y)) return;
  /* Case de soin dans la zone de feu : plus de soin, mais le poison est dissipé. */
  if (isBurned(tok.x, tok.y)) {
    if (tok.poison > 0) clearPoison(tok, "case soin (brûlée)");
    tok.healCellUsed = true;
    return;
  }
  if (tok.hp >= max) return;
  if (healToken(tok, 1, "case soin") > 0) {
    tok.healCellUsed = true;
    if (isSpecial) {
      log(`${charById(tok.charId).name} est soigné de 1 PV par une ${sp.ownerName === "CALIX" ? "case de CALIX" : "case soin de KOGA"} (${tok.hp}/${max} PV).`);
    } else {
      log(`${charById(tok.charId).name} est soigné de 1 PV par la case soin (${tok.hp}/${max} PV).`);
    }
  }
}

function checkFire(tok) {
  if (!tok || tok.dead) return;
  fireAt(tok, tok.x, tok.y);
  healCellOnStop(tok);
}

/* Un champion gelé ou paralysé ne bouge pas, n'attaque pas et ne lance rien. */
function refuseStunned(tok) {
  if (!(tok.stunned > 0)) return false;
  alert(`${charById(tok.charId).name} est immobilisé : il ne peut pas agir ce tour.`);
  return true;
}

function moveToken(id, x, y) {
  const tok = tokenById(id);
  const c = charById(tok.charId);
  if (refuseStunned(tok)) return;
  if (tok.abilityUsed) {
    alert(`${c.name} a déjà utilisé sa capacité ce tour : il ne peut plus se déplacer.`);
    return;
  }
  if (tok.hasAttacked && tok.hasMoved) {
    alert(`${c.name} a déjà attaqué et déplacé ce tour : déplacement supplémentaire impossible.`);
    return;
  }
  if (championAlreadyActed(tok)) {
    alert(activationLimitMessage());
    renderBoard();
    return;
  }
  if (cellHasEntity(x, y)) {
    alert("Case déjà occupée par un champion ou un objectif.");
    return;
  }
  const path = pathTo(tok, x, y);
  if (!path) {
    alert(`Aucun trajet possible pour ${c.name} jusqu'à cette case.`);
    return;
  }
  pushUndo();
  markActivated(tok);
  luxAnim("move", { id: tok.id, charId: tok.charId, path: path });
  const steps = path.length - 1;
  log(`${c.name} (${tok.player}) se déplace en (${x + 1}, ${y + 1}).`);
  tok.x = x;
  tok.y = y;
  const gz = state.guardZones.find((z) => z.ownerId === id);
  if (gz) {
    gz.x = x;
    gz.y = y;
  }
  let left = Math.max(0, movementBudget(tok) - steps);
  if (isSpeedCell(x, y) && speedBoostAvailable(tok) && left > 0) {
    tok.speedUsed = true;
    left = left * 2;
    tok.movLeft = left;
    tok.hasMoved = false;
    log(`${c.name} s'arrête sur une case de vitesse : sa mobilité restante est doublée (${compter(left, "case restante")} pour ce tour).`);
  } else {
    tok.movLeft = left;
    tok.hasMoved = true;
  }
  /* 1 dégât par case de feu traversée : la case de départ n'est pas traversée,
     la case d'arrivée l'est (arrivée et déplacement réel sont le même trajet). */
  for (const [px, py] of path.slice(1)) {
    if (fireAt(tok, px, py) && tok.dead) break;
  }
  if (!tok.dead) healCellOnStop(tok);
  reselectAfter();
}

function reselectAfter() {
  const tok = tokenById(selectedTokenId);
  if (tok) {
    selectedTokenId = null;
    if (!tok.dead && isTurnOf(tok.player)) {
      selectToken(tok.id);
    } else {
      deselect();
    }
  } else {
    deselect();
  }
}

/* ---------- Dégâts et attaques ---------- */

/* Pacif : la cible est-elle un allié protégé par l'aura 3x3 d'un XIXZ vivant ?
   XIXZ n'est jamais protégé par sa PROPRE aura : il subit 100 % des dégâts. */
function xixzPacifActive(target) {
  if (target.dead || target.charId === "xixz") return false;
  return state.tokens.some((z) => {
    if (z.dead || z.charId !== "xixz") return false;
    if (z.player !== target.player) return false;
    return Math.abs(z.x - target.x) <= 1 && Math.abs(z.y - target.y) <= 1;
  });
}

/* Bilan d'un champion pendant la partie : dégâts infligés (d), soins rendus (h),
   éliminations (k). Affichage de fin de partie seulement, aucune règle n'en dépend. */
function tally(player, charId, key, n) {
  if (!(n > 0)) return;
  const all = state.score = state.score || {};
  const id = player + ":" + charId;
  const mine = all[id] = all[id] || { d: 0, h: 0, k: 0 };
  mine[key] += n;
}
function strikeObjective(tok, dmg) {
  const foe = turnOfOther(tok.player);
  if (crystalCut(foe, dmg) < dmg) log("Cristal de pierre : un gardien est proche, le cristal perd 1 PV de moins.");
  dmg = crystalCut(foe, dmg);
  tally(tok.player, tok.charId, "d", Math.min(dmg, Math.max(0, state.objectives[foe])));
  state.objectives[foe] -= dmg;
}

/* Reflet de VINI et Solidification d'ABYSS : la recharge ne commence qu'une fois l'attaque reçue. */
const VINI_CD = 5, ABYSS_CD = 6;

function applyDamageToToken(target, amount, sourceToken, opts = {}) {
  if (target.dead || amount <= 0) return;
  let dmg = amount;

  /* Seule une attaque use la carapace : ni le feu, ni le poison, ni un sacrifice. */
  if (target.buffs.abyss && !opts.poison && !opts.terrain && !opts.self) {
    dmg = Math.floor(dmg / 2);
    target.buffs.abyss = false;
    target.cd = ABYSS_CD;
    log(`${charById(target.charId).name} (${target.player}) réduit les dégâts de moitié (ABYSS) → ${dmg} (effet consommé, recharge ${ABYSS_CD}).`);
  }

  // Pacif de XIXZ : -1 dégât pour les alliés dans l'aura 3x3 (XIXZ exclu de sa propre aura).
  // Ne s'applique ni au poison, ni au feu du terrain, ni aux sacrifices sur soi-même.
  if (!opts.poison && !opts.terrain && !opts.self && xixzPacifActive(target)) {
    dmg = Math.max(0, dmg - 1);
    log(`${charById(target.charId).name} (${target.player}) subit 1 dégât de moins (Pacif de XIXZ) → ${dmg}.`);
    luxAnim("guarded", { id: target.id });   // affichage seulement
  }

  const oldHp = target.hp;
  target.hp = Math.max(0, target.hp - dmg);
  const rise = canAwake(target);
  /* Le poison compte pour l'équipe du RANIUM qui l'a posé. */
  const author = sourceToken ? [sourceToken.player, sourceToken.charId] : opts.poison && target.poisonBy ? [target.poisonBy, "ranium"] : null;
  if (author && author[0] !== target.player) tally(author[0], author[1], "d", oldHp - target.hp);
  log(`${charById(target.charId).name} (${target.player}) subit ${dmg} dégâts (${oldHp}→${target.hp} PV).`);
  if (dmg > 0) luxAnim("hit", { id: target.id, charId: target.charId, dmg: dmg });
  if (rise) {
    const gained = awakeChief(target);
    log(`${charById(target.charId).name} se transforme : +${gained} PV, et ses coups font 1 dégât de plus.`);
    luxAnim("awake", { id: target.id, charId: target.charId, amount: gained });
  }

  if (target.buffs.vini && dmg > 0 && sourceToken && !opts.reflected && sourceToken.id !== target.id) {
    target.buffs.vini = false;
    target.cd = VINI_CD;
    fxCell(target.x, target.y, "flare");
    fxCell(sourceToken.x, sourceToken.y, "flare");
    log(`${charById(target.charId).name} (VINI) réfléchit les ${dmg} dégâts vers ${charById(sourceToken.charId).name} (effet consommé, recharge ${VINI_CD}).`);
    luxAnim("special", { id: target.id, charId: target.charId, phase: "release", tx: sourceToken.x, ty: sourceToken.y });
    applyDamageToToken(sourceToken, dmg, target, { reflected: true });
  }

if (target.hp <= 0 && !target.dead) {
    target.dead = true;
    if (author && author[0] !== target.player) {
      tally(author[0], author[1], "k", 1);
      state.outBy = Object.assign({}, state.outBy, { [target.player]: author[0] });
    }
    if (selectedTokenId === target.id) {
      selectedTokenId = null;
      reachable = [];
      attackCells = [];
    }
    log(`${charById(target.charId).name} (${target.player}) est éliminé.`);
    applyEliminationSideEffects(target);
    state.tokens = state.tokens.filter((t) => t.id !== target.id);
    handleReserveReplacementOnDeath(target);
    checkDeathWipe(target);
  }
  save();
  renderBoard();
}

function turnOfOther(player) {
  return player === "A" ? "B" : "A";
}

function enterFromReserve(player, incoming, px, py) {
  const incomingChar = charById(incoming.charId);
  const newId = `${player}-${incomingChar.id}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  state.tokens.push({
    id: newId,
    charId: incomingChar.id,
    player,
    x: px,
    y: py,
    hp: incoming.hp,
    dead: false,
    cd: 0,
    hasMoved: false,
    hasAttacked: false,
    abilityUsed: false,
    buffs: { abyss: false, braut: false },
    scrabTaken: 0,
    poison: 0,
    jayAura: false,
    jayAuraTurns: 0,
    rainActive: false
  });
  let msg = `${incomingChar.name} entre en jeu depuis la réserve.`;
  if (incomingChar.id === "rapido") {
    msg += " RAPIDO bondit sur le terrain.";
  }
  log(msg);
  return newId;
}

/* Cases réellement posables d'une zone de départ : libres, praticables, sans
   objectif dessus. Sert au placement automatique et au choix à la souris. */
function freeSpawnCells(player, excludeTokenId) {
  const occupied = new Set();
  (state.tokens || [])
    .filter((t) => !t.dead && t.id !== excludeTokenId)
    .forEach((t) => occupied.add(`${t.x},${t.y}`));
  if (state.objectivePos) {
    activeTeams().forEach((p) => {
      const o = state.objectivePos[p];
      if (o) occupied.add(`${o.x},${o.y}`);
    });
  }
  return GAME.startZones[player].filter(
    ([sx, sy]) => isPassable(sx, sy, player) && !occupied.has(`${sx},${sy}`)
  );
}

function findFreeSpawnCell(player) {
  return freeSpawnCells(player)[0] || null;
}

function spawnChoiceAt(x, y) {
  if (!pendingSpawn) return false;
  /* Tout champion venu de la réserve entre par sa zone de départ, échange compris :
     jamais sur la case du sortant si elle est ailleurs (demande de l'utilisateur). */
  const player = pendingSpawn.player;
  const excludeId = pendingSpawn.tokenId;
  if (!GAME.startZones[player].some(([sx, sy]) => sx === x && sy === y)) return false;
  if (!isPassable(x, y, player)) return false;
  if ((state.tokens || []).some((t) => !t.dead && t.id !== excludeId && t.x === x && t.y === y)) return false;
  if (state.objectivePos) {
    for (const p of ["A", "B"]) {
      const o = state.objectivePos[p];
      if (o && o.x === x && o.y === y) return false;
    }
  }
  return true;
}

/* Vérifie qu'une équipe n'a plus aucun champion en jeu. Renvoyée à chaque mort,
   et reprise dès qu'un remplacement en zone de départ est abandonné. */
function checkTeamWipe() {
  if (state.winner || state.phase !== "playing") return;
  /* Un autre champion tombe sur le même coup (Reflet de VINI) : on juge après lui. */
  if (state.tokens.some((t) => !t.dead && t.hp <= 0)) return;
  if (isQuad()) {
    const alive = activeTeams().filter((p) => !allDead(p));
    if (alive.length > 1) {
      /* Histoire : le combat s'arrête dès que le joueur n'a plus personne (demande de l'utilisateur). */
      if (!storyOn() || !allDead("A")) return;
      state.winner = beatenBy("A");
      if (typeof trackWin === "function") trackWin(state.winner);
      log(`Tous les champions de l'équipe A sont éliminés. Victoire de l'équipe ${state.winner}.`);
      return;
    }
    state.winner = alive.length === 1 ? alive[0] : "draw";
    if (typeof trackWin === "function") trackWin(state.winner);
    log(alive.length === 1
      ? `Dernière équipe en vie : ${alive[0]}. Victoire de l'équipe ${alive[0]} !`
      : "Plus aucune équipe n'a de champion en jeu : match nul !");
    return;
  }
  /* Un remplacement de mort en attente signifie que l'équipe n'est pas
     réellement vaincue : son remplaçant n'est simplement pas encore posé. */
  const out = ["A", "B"].filter((p) => !awaitsReplacement(p) && allDead(p));
  if (!out.length) return;
  state.winner = out.length > 1 ? "draw" : turnOfOther(out[0]);
  if (typeof trackWin === "function") trackWin(state.winner);
  log(out.length > 1 ? "Les derniers champions des deux équipes tombent ensemble : match nul !"
    : `Tous les champions de l'équipe ${out[0]} sont éliminés. Victoire de l'équipe ${state.winner}.`);
}

/* L'équipe qui a éliminé p ; si elle est tombée aussi, celle qui garde le plus de PV. */
function beatenBy(p) {
  const by = (state.outBy || {})[p], hp = (q) => state.tokens.reduce((n, t) => n + (t.player === q && !t.dead ? t.hp : 0), 0);
  const alive = activeTeams().filter((q) => q !== p && !allDead(q));
  return alive.includes(by) ? by : alive.sort((a, b) => hp(b) - hp(a))[0] || null;
}

function awaitsReplacement(p) {
  return !!pendingReplaceChoice && pendingReplaceChoice.player === p ||
    !!pendingSpawn && pendingSpawn.mode === "replace" && pendingSpawn.player === p ||
    replaceQueue.some((d) => d.player === p);
}

function handleReserveReplacementOnDeath(deadToken) {
  if (noReserveMode()) return;
  /* IA : l'ordinateur remplace lui-même, sans fenêtre, en choisissant le meilleur
     remplaçant et une case libre. */
  if (aiMode && isAiTeam(deadToken.player)) {
    aiReplaceOnDeath(deadToken);
    return;
  }
  if (!state.reserve[deadToken.player].length) return;
  replaceQueue.push({ player: deadToken.player, deadTokenId: deadToken.id, charId: deadToken.charId });
  nextReplacement();
}

/* Remplaçant suivant de la file. Plusieurs champions peuvent tomber sur le même coup
   (feu, Reflet de VINI) : chacun est choisi, puis posé, avant de passer au suivant. */
async function nextReplacement() {
  if (pendingReplaceChoice || pendingSpawn && pendingSpawn.mode === "replace") return;
  if (state.winner) replaceQueue = [];
  const dead = replaceQueue.shift();
  if (!dead) return;
  const player = dead.player, fallen = charById(dead.charId).name;
  const reserve = state.reserve[player];
  if (!reserve.length) { checkTeamWipe(); nextReplacement(); return; }
  /* Le choix appartient TOUJOURS au propriétaire du champion éliminé, même si
     c'est l'adversaire qui est en train de jouer. */
  pendingReplaceChoice = dead;
  save();
  await deathTileDone;
  if (pendingReplaceChoice !== dead) return;            /* partie relancée ou coup annulé entre-temps */
  /* Plus personne sur le terrain : refuser ferait perdre la partie, le remplaçant est obligatoire. */
  const must = allDead(player);
  const opts = {
    title: `${fallen} est éliminé`,
    text: humanTeams.length > 1 ? `${teamLabel(player)} : qui entre à sa place ?` : "Qui entre à sa place ?",
    hint: must ? "Vous n'avez plus personne sur le terrain : il faut un remplaçant." : "Vous choisirez ensuite sa case d'arrivée.",
    cancel: "Ne pas remplacer",
    later: true,
    must,
    team: player,
    auto: 0,
    options: reserve.map((r, i) => reserveOption(r, i, player))
  };
  const chosen = await askChoicePrompt(opts);
  if (pendingReplaceChoice !== dead) return;
  pendingReplaceChoice = null;
  /* Le joueur est parti pendant la question : l'ordinateur choisit et pose pour lui. */
  if (aiMode && isAiTeam(player)) {
    aiReplaceOnDeath({ id: dead.deadTokenId, player, charId: dead.charId });
    endReplacement();
    return;
  }

  let idx = chosen === null || chosen === undefined || chosen === false ? NaN : parseInt(chosen, 10);
  if (must && !state.reserve[player][idx]) idx = 0;
  const entry = !isNaN(idx) ? state.reserve[player][idx] : null;
  const stuck = !freeSpawnCells(player).length;
  if (!entry || stuck) {
    log(!entry ? `${fallen} (équipe ${player}) n'est pas remplacé.`
      : `Aucune case libre dans la zone de départ de l'équipe ${player} : remplacement impossible pour ${fallen}.`);
    endReplacement();
    return;
  }
  pendingSpawn = { mode: "replace", player, reserveIdx: idx, tokenId: dead.deadTokenId, charId: dead.charId };
  const placeHint = `équipe ${player}, choisissez une case libre de votre zone de départ`;
  log(`${charById(entry.charId).name} va remplacer ${fallen} : ${placeHint}.${must || lanMode ? "" : " (Échap pour annuler)"}`);
  save();
  renderBoard();
}

/* Un remplacement est posé, refusé ou impossible : on juge l'équipe, puis au suivant. */
function endReplacement() {
  checkTeamWipe();
  nextReplacement();
  save();
  renderBoard();
}

  function applyEliminationSideEffects(deadToken) {
    state.guardZones = state.guardZones.filter((z) => z.ownerId !== deadToken.id);
    if ((deadToken.bettaRegen || 0) > 0) {
      deadToken.bettaRegen = 0;
      deadToken.bettaRoundsLeft = 0;
      deadToken.bettaOwnerId = null;
      log(`${charById(deadToken.charId).name} tombe avec l'Enchantement de BETTA : celui-ci est perdu définitivement (${state.bettaCharges || 0}/2 en stock).`);
    }
  if (state.healingBlocked) {
    state.healingBlocked = false;
    state.tokens.forEach((t) => {
      if (t.rainActive) {
        t.rainActive = false;
        t.cd = 7;
      }
    });
    log("Un champion est éliminé : soins et remplacements de nouveau possibles (PRINCE). Le cooldown de PRINCE (7) commence maintenant.");
  }
  if (deadToken.charId === "koga") {
    kogaDeathZone(deadToken.x, deadToken.y, deadToken.player);
  }
  if (deadToken.charId === "calix") {
    const removed = calixRemoveCells(deadToken.id);
    if (removed.length) {
      log(`CALIX est éliminé : ${removed.length > 1 ? `ses ${removed.length} cases spéciales sont retirées` : "sa case spéciale est retirée"} du terrain.`);
    }
  }
  if (state.story && deadToken.player === "A") state.story.lost = (state.story.lost || 0) + 1;
  if (isRampage()) rampageHealAllies(deadToken.player);
  if (isQuad()) quadHealAllies(deadToken.player);
}

/* Rampage : quand un champion tombe, les champions alliés encore en jeu
   remontent à 75 % de leurs PV maximum (arrondi au supérieur). Ceux qui sont
   déjà au-dessus ne sont pas touchés. */
function rampageHealAllies(team) {
  state.tokens.forEach((t) => {
    if (t.dead || t.player !== team) return;
    const max = hpMax(t);
    const before = t.hp;
    t.hp = Math.min(max, t.hp + 3);
    if (t.hp > before) {
      luxAnim("heal", { id: t.id, charId: t.charId, amount: t.hp - before, by: "Équipe" });
      log(`${charById(t.charId).name} (${team}) se remobilise : ${before}→${t.hp} PV (+3 PV).`);
    }
  });
}

/* 4V4V4V4 : quand un champion tombe, les autres champions de son équipe
   récupèrent 2 PV (sans dépasser leur maximum). Le soin suit les règles
   normales : la Purple Rain de PRINCE peut le bloquer. */
function quadHealAllies(team) {
  state.tokens.forEach((t) => {
    if (t.dead || t.player !== team) return;
    const before = t.hp;
    const gained = healToken(t, 2, "cohésion d'équipe");
    if (gained > 0) {
      log(`${charById(t.charId).name} (${team}) récupère ${gained} PV (cohésion d'équipe : ${before}→${t.hp} PV).`);
    }
  });
}

/* Fin de partie par élimination : déclenchée à chaque mort, sauf si un
   remplacement en zone de départ est en cours (le champion n'est pas encore
   posé, l'équipe n'est donc pas encore vaincue). */
function checkDeathWipe(deadToken) {
  if (isQuad() || !awaitsReplacement(deadToken.player)) checkTeamWipe();
}

function rapidoFlurryStep(tok, target) {
  if (!tok.flurry) return false;
  if (!tok.flurrySecond) {
    tok.flurrySecond = true;
    tok.hasAttacked = false;
    tok.hasMoved = false;
    tok.abilityUsed = false;
    tok.movLeft = null;
    tok.speedTurnBoost = false;
    log("RAPIDO enchaîne : 2ème attaque de 3 dégâts, il peut de nouveau se déplacer avant de frapper.");
    return true;
  }
  tok.flurry = false;
  tok.flurrySecond = false;
  if (target && !target.dead) {
    target.stunned = 1;
    target.rapidoStunnedBy = tok.id;
    target.rapidoStunnedTurn = state.turnCount;
    fxCell(target.x, target.y, "lock");
    log(`${charById(target.charId).name} (${target.player}) est paralysé par Déferlement pendant un tour. Il ne peut plus être re-attaqué par RAPIDO.`);
  }
  return false;
}

function attackAt(x, y) {
  const tok = tokenById(selectedTokenId);
  if (!tok || tok.hasAttacked || tok.abilityUsed) return;
  if (refuseStunned(tok)) return;
  const c = charById(tok.charId);
  if (state.guardZones.some((z) => Math.abs(z.x - tok.x) <= 1 && Math.abs(z.y - tok.y) <= 1)) {
    alert("Vous êtes dans une zone impénétrable (GUARD).");
    return;
  }
  if (championAlreadyActed(tok)) {
    alert(activationLimitMessage());
    renderBoard();
    return;
  }
  if (typeof trackAttack === "function") trackAttack(tok.charId, tok.player);
  if (tok.charId === "rapido" && tok.flurry && tok.flurrySecond && !tok.hasMoved) {
    alert("RAPIDO doit se déplacer après sa 1ère attaque de Déferlement avant de porter la 2ème.");
    renderBoard();
    return;
  }
  const targetTok = state.tokens.find((t) => !t.dead && t.x === x && t.y === y);
  const recentRapidoStun = targetTok && targetTok.rapidoStunnedBy === tok.id &&
    (targetTok.rapidoStunnedTurn === state.turnCount || targetTok.rapidoStunnedTurn === state.turnCount - 1);
  if (tok.charId === "rapido" && targetTok && recentRapidoStun) {
    alert("RAPIDO ne peut pas re-attaquer une cible qu'il a étourdie ce tour-ci ou au tour précédent avec Déferlement.");
    renderBoard();
    return;
  }
  const wall = inStraightLine(tok.x, tok.y, x, y, c.range)
    ? firstArkWallOnLine(tok.x, tok.y, x, y, c.range)
    : null;
  if (wall) {
    pushUndo();
    markActivated(tok);
    luxAnim("attack", { id: tok.id, charId: tok.charId, tx: x, ty: y, flurry: tok.flurry ? (tok.flurrySecond ? 2 : 1) : 0 });
    const idx = (state.arkWalls || []).indexOf(wall);
    if (idx >= 0) state.arkWalls.splice(idx, 1);
    tok.hasAttacked = true;
    fxCell(x, y, "earth");
    log(`${charById(tok.charId).name} détruit un mur d'ARK (1 PV).`);
    const continuing = rapidoFlurryStep(tok, null);
    save();
    renderBoard();
    reselectAfter();
    return;
  }
  if (!inStraightLine(tok.x, tok.y, x, y, c.range) || !hasClearLoS(tok.x, tok.y, x, y)) {
    alert("Cible hors portée : les attaques se font uniquement en ligne droite ou verticale (aucune diagonale), sur une case non obstruée par un mur ou un champion.");
    return;
  }
  /* Ni allié, ni case vide : une attaque vise un adversaire, son objectif ou un mur. */
  const dw = state.walls.find((w) => w.x === x && w.y === y);
  const enemyObj = objectiveDef(turnOfOther(tok.player));
  if (!dw && !(x === enemyObj.x && y === enemyObj.y) && !(targetTok && targetTok.player !== tok.player)) {
    alert("Aucun adversaire à attaquer sur cette case.");
    return;
  }
  pushUndo();
  markActivated(tok);
  /* heavy : Frappe dévastatrice. attackValue va consommer l'effet, la vue 3D ne peut donc pas le lire elle-même. */
  const heavy = !!(targetTok && !dw && tok.buffs && tok.buffs.braut);
  luxAnim("attack", { id: tok.id, charId: tok.charId, tx: x, ty: y, flurry: tok.flurry ? (tok.flurrySecond ? 2 : 1) : 0, heavy });

  if (dw) {
    dw.hp -= 1;
    log(`${charById(tok.charId).name} détruit un mur (ARK).`);
    if (dw.hp <= 0) state.walls = state.walls.filter((w) => w !== dw);
    tok.hasAttacked = true;
    rapidoFlurryStep(tok, null);
    save();
    renderBoard();
    reselectAfter();
    return;
  }

  if (x === enemyObj.x && y === enemyObj.y) {
    const dmg = attackValue(tok, null);
    tok.hasAttacked = true;
    busy = true;
    save();
    afterStrike(() => {
      busy = false;
      strikeObjective(tok, dmg);
      log(`${charById(tok.charId).name} attaque l'objectif adverse : ${dmg} dégâts (il reste ${Math.max(0, state.objectives[turnOfOther(tok.player)])} PV).`);
      kogaAttackHeal(tok);
      const continuing = rapidoFlurryStep(tok, null);
      checkWinnerFromObjective(tok.player);
      renderBoard();
      reselectAfter();
    });
    return;
  }

  const target = state.tokens.find((t) => !t.dead && t.x === x && t.y === y);
  if (target) {
    const dmg = attackValue(tok, target);
    tok.hasAttacked = true;
    busy = true;
    save();
    afterStrike(() => {
      busy = false;
      kogaAttackHeal(tok);
      const continuing = rapidoFlurryStep(tok, target);
      applyDamageToToken(target, dmg, tok);
      reselectAfter();
    });
    return;
  }
}

function attackValue(attacker, target) {
  const c = charById(attacker.charId);
  if (attacker.charId === "rapido" && attacker.flurry) return 3;
  if (!target) return c.atk + awakeBonus(attacker);
  let dmg = c.atk;
  if (attacker.buffs.braut) {
    attacker.buffs.braut = false;
    attacker.cd = 4;
    if (charById(target.charId).role === "colosse") {
      dmg = 7;
      log(`${c.name} (BRAUT) : Frappe dévastatrice inflige 7 dégâts au Colosse ${charById(target.charId).name} (effet consommé).`);
    } else {
      dmg = 6;
      log(`${c.name} (BRAUT) : Frappe dévastatrice inflige 6 dégâts à ${charById(target.charId).name} (effet consommé).`);
    }
  }
  return dmg + awakeBonus(attacker);
}

/* ---------- Capacités ---------- */

const BANNER_COLORS = {
  ark: "#a3e635", guard: "#fbbf24", abyss: "#22d3ee", braut: "#fb923c",
  fakie: "#67e8f9", dicrum: "#fca5a5", ad: "#86efac", cazou: "#d8b4fe",
  prince: "#c084fc", scrab: "#a5f3fc", betta: "#93c5fd", vini: "#6ee7b7",
  se7en: "#f472b6", moms: "#fb7185", ranium: "#a3e635", calix: "#d9a066",
  xixz: "#fde047"
};

const CAST_COLORS = {
  ark: "#a3e635", guard: "#fbbf24", abyss: "#22d3ee", braut: "#fb923c",
  fakie: "#67e8f9", dicrum: "#fca5a5", ad: "#86efac", cazou: "#d8b4fe",
  prince: "#c084fc", scrab: "#a5f3fc", betta: "#93c5fd", vini: "#6ee7b7",
  jay: "#66ffb0", rapido: "#ffd97a", koga: "#b7ff9e", se7en: "#f472b6",
  moms: "#fb7185", ranium: "#a3e635", calix: "#d9a066", xixz: "#fde047"
};

function showSe7enDie(tok, roll) {
  const c = charById("se7en");
  const crush = roll === 7;
  const d = document.createElement("div");
  d.className = "se7en-die" + (crush ? " se7en-die-crush" : "");

  if (!crush) {
    d.innerHTML = '<div class="se7en-die-face"><span class="se7en-die-num">0</span></div>';
  } else {
    d.innerHTML =
      '<div class="se7en-die-shadow"></div>' +
      '<div class="se7en-die-face"><span class="se7en-die-num">6</span></div>' +
      '<div class="se7en-seven"><span class="se7en-seven-glyph">7</span></div>' +
      '<div class="se7en-crash-burst"></div>';
  }
  d.style.setProperty("--sc-color", CAST_COLORS.se7en || "#ffd700");
  document.body.appendChild(d);

  const face = d.querySelector(".se7en-die-face");
  const num = d.querySelector(".se7en-die-num");
  const seven = d.querySelector(".se7en-seven");

  const finish = () => d.remove();
  face.addEventListener("animationend", (e) => {
    if (e.animationName.indexOf("roll") === -1) return;
    if (!crush) {
      num.textContent = roll;
      face.classList.add("se7en-die-landed");
      setTimeout(finish, 700);
    } else if (!seven.classList.contains("is-crushing")) {
      seven.classList.add("is-crushing");
    }
  });

  if (crush) {
    seven.addEventListener("animationend", (e) => {
      if (e.animationName.indexOf("crush") === -1) return;
      d.classList.add("is-hit");
      face.classList.add("is-crushed");
      setTimeout(finish, 900);
    });
    setTimeout(finish, 6000);
  } else {
    setTimeout(finish, 4000);
  }
  log(`${c.name} (${tok.player}) : Le Dé — résultat ${roll}.`);
}

function showAbilityBanner(charId) {
  const c = charById(charId);
  const bn = document.createElement("div");
  bn.className = "ability-banner";
  bn.style.setProperty("--ab-color", BANNER_COLORS[charId] || "#ffd700");
  bn.textContent = c.ability.name;
  document.body.appendChild(bn);
  setTimeout(() => bn.remove(), 1000);
}

/* Capacités à cible de la V0.1 : renoncer avant d'avoir visé rend le tour, les PV
   et la recharge. Les autres (dé de SE7EN…) restent dépensées. */
const REFUNDED = ["ad", "cazou", "scrab"];

function giveBack(r) {
  const tok = tokenById(r.id);
  if (!tok) return;
  tok.hp = r.hp;
  tok.cd = r.cd;
  tok.abilityUsed = false;
  state.activatedTokenIds = r.ids.slice();
  state.activatedTokenId = r.last;
  state.actionsLeft = r.left;
}
function dropAbility() {
  const r = pendingAbility && pendingAbility.refund;
  pendingAbility = null;
  if (r) giveBack(r);
  return r || null;
}

function adTargets(tok) {
  return state.tokens.filter((t) => !t.dead && t.player === tok.player && t.hp < hpMax(t) &&
    inStraightLine(tok.x, tok.y, t.x, t.y, 4) && hasClearLoS(tok.x, tok.y, t.x, t.y));
}
/* Pourquoi la capacité ne servirait à rien d'ici ("" = elle peut être lancée). */
function abilityObstacle(tok) {
  const foes = state.tokens.filter((t) => !t.dead && t.player !== tok.player);
  if (tok.charId === "scrab" && !foes.some((t) => inScrabGelZone(tok.x, tok.y, t.x, t.y))) {
    return "Gel : aucun adversaire à 3 cases ou moins de SCRAB.";
  }
  if (tok.charId === "cazou") {
    if (tok.hp <= 3) return "Manipulation coûte 3 PV : CAZOU n'en a plus assez.";
    if (!foes.some((t) => cazouInRange5(tok, t) && !inGuardDome(t))) return "Manipulation : aucun adversaire à 2 cases ou moins de CAZOU.";
  }
  if (tok.charId === "prince" && state.healingBlocked) return "Purple Rain est déjà active : elle dure jusqu'à la prochaine élimination.";
  if (tok.charId === "ad") {
    if (state.healingBlocked) return "Soin impossible : la Purple Rain de PRINCE bloque tous les soins.";
    if (!adTargets(tok).length) return "Soin : aucun allié blessé à portée de A.D.";
  }
  return "";
}

async function useAbility(tokenId) {
  if (busy || pendingReplaceChoice) return;
  const tok = tokenById(tokenId);
  if (tok && tok.charId === "braut" && tok.buffs && tok.buffs.braut) {
    alert("Frappe dévastatrice déjà préparée : elle sera consommée à la prochaine attaque.");
    renderBoard();
    return;
  }
  if (tok && tok.charId === "abyss" && tok.buffs && tok.buffs.abyss) {
    alert("Solidification déjà active : la prochaine attaque reçue sera réduite de moitié.");
    renderBoard();
    return;
  }
  if (tok && tok.charId === "vini" && tok.buffs && tok.buffs.vini) {
    alert("Reflet déjà prêt : la prochaine attaque reçue sera renvoyée.");
    renderBoard();
    return;
  }
  if (!tok || tok.dead || tok.cd > 0 || tok.abilityUsed) return;
  if (refuseStunned(tok)) return;
  const c = charById(tok.charId);
  if (c.id === "rapido" && tok.hasMoved) {
    alert("RAPIDO doit lancer Déferlement avant de se déplacer.");
    renderBoard();
    return;
  }
  if (state.guardZones.some((z) => Math.abs(z.x - tok.x) <= 1 && Math.abs(z.y - tok.y) <= 1)) {
    alert("Ce champion est enfermé dans un Dôme de Verre (GUARD) : il ne peut rien faire tant que le dôme est actif.");
    renderBoard();
    return;
  }
  if (championAlreadyActed(tok)) {
    alert(activationLimitMessage());
    renderBoard();
    return;
  }
  if (tok.hasAttacked) {
    alert("Un tour autorise : avancer puis attaquer, avancer puis ult, attaquer puis avancer, ou l'ult seul. Un champion qui a déjà attaqué ne peut plus utiliser sa capacité ce tour.");
    renderBoard();
    return;
  }
  /* Rien à viser : on refuse avant de dépenser le tour, les PV ou la recharge. */
  const obstacle = abilityObstacle(tok);
  if (obstacle) {
    alert(obstacle);
    renderBoard();
    return;
  }
  pendingAbility = null;
  const refund = REFUNDED.includes(c.id) ? {
    id: tok.id, hp: tok.hp, cd: tok.cd, undo: undoStack.length,
    ids: (state.activatedTokenIds || []).slice(), last: state.activatedTokenId, left: state.actionsLeft
  } : null;
  pushUndo();
  markActivated(tok);
  if (!refund) trackAbility(tok.charId, tok.player);
  if (c.id !== "rapido") tok.abilityUsed = true;

  if (c.id !== "koga" && c.id !== "betta" && c.id !== "guard") {
    showAbilityBanner(c.id);
  }

  switch (c.id) {
    case "ark": {
      luxAnim("special", { id: tokenId, charId: c.id });
      pendingAbility = { tokenId, type: "ark" };
      log("Choisissez une case directement adjacente à ARK (haut, bas, gauche, droite) : un mur de bordure sera érigé sur ce côté.");
      renderBoard();
      break;
    }
    case "guard": {
      const existing = state.guardZones.find((z) => z.ownerId === tokenId);
      if (!existing) {
        showAbilityBanner(c.id);
        luxAnim("special", { id: tokenId, charId: c.id });
        state.guardZones.push({ player: tok.player, x: tok.x, y: tok.y, turnsLeft: 3, ownerId: tokenId });
        tok.cd = 5;
        fxCell(tok.x, tok.y, "guard");
        log(`GUARD crée une zone impénétrable 3×3 pendant 3 manches complètes. Il est immobilisé.`);
      }
      renderBoard();
      break;
    }
    case "abyss": {
      luxAnim("special", { id: tokenId, charId: c.id });
      tok.buffs.abyss = true;
      fxCell(tok.x, tok.y, "shield");
      log(`ABYSS se prépare à réduire de moitié la prochaine attaque reçue. Le cooldown (${ABYSS_CD}) démarre quand l'attaque est reçue.`);
      renderBoard();
      break;
    }
    case "braut": {
      luxAnim("special", { id: tokenId, charId: c.id });
      tok.buffs.braut = true;
      log(`BRAUT prépare sa prochaine attaque : 7 dégâts contre un Colosse, 6 sinon. Le cooldown (4) démarre quand la frappe est portée.`);
      renderBoard();
      break;
    }
    case "fakie": {
      /* Permutation coûte 2 PV à Fakie, comme Cazou paie les siens à l'activation. */
      tok.cd = 6;
      applyDamageToToken(tok, 2, null, { self: true });
      log("FAKIE sacrifie 2 PV pour utiliser Permutation.");
      if (tok.dead || tok.hp <= 0) break;
      luxAnim("special", { id: tokenId, charId: c.id });
      pendingAbility = { tokenId, type: "fakie" };
      log("Choisissez un champion ennemi à échanger, n'importe où sur le terrain (les murs sont ignorés).");
      renderBoard();
      break;
    }
    case "dicrum": {
      luxAnim("special", { id: tokenId, charId: c.id });
      pendingAbility = { tokenId, type: "dicrum" };
      log("Choisissez un ennemi à exactement 5 cases, en ligne horizontale ou verticale uniquement (aucune diagonale), avec ligne de vue dégagée.");
      renderBoard();
      break;
    }
    case "ad": {
      pendingAbility = { tokenId, type: "ad", targets: adTargets(tok).map((t) => t.id), refund };
      luxAnim("special", { id: tokenId, charId: c.id });
      log("Choisissez un allié blessé à 4 cases max, en ligne horizontale ou verticale uniquement (aucune diagonale), avec ligne de vue dégagée.");
      renderBoard();
      break;
    }
    case "cazou": {
      luxAnim("special", { id: tokenId, charId: c.id });
      log("Cliquez d'abord le champion adverse à manipuler, puis la case libre où le déposer.");
      tok.cd = 6;
      pendingAbility = { tokenId, type: "cazou", selected: null, refund };
      log("CAZOU sacrifie 3 PV et manipule un champion adverse dans une zone 5×5 autour de lui, puis le dépose dans une zone 9×9 autour de lui.");
      applyDamageToToken(tok, 3, null, { self: true });
      break;
    }
    case "prince": {
      luxAnim("special", { id: tokenId, charId: c.id });
      state.healingBlocked = true;
      tok.rainActive = true;
      tok.cd = 7;
      fxCell(tok.x, tok.y, "prince");
      log(`PRINCE déclenche Purple Rain : plus aucun champion du terrain ne peut être soigné (ni par capacité, ni par case de soin) ni remplacé par la réserve. L'effet s'arrête dès qu'un champion est éliminé, et c'est seulement à ce moment que le cooldown de PRINCE (7) commence.`);
      renderBoard();
      break;
    }
    case "scrab": {
      const targets = state.tokens.filter(
        (t) => !t.dead && t.player !== tok.player && inScrabGelZone(tok.x, tok.y, t.x, t.y)
      );
      luxAnim("special", { id: tokenId, charId: c.id });
      pendingAbility = { tokenId, type: "scrab", targets: targets.map((t) => t.id), refund };
      log("SCRAB déclenche Gel : cliquez le champion adverse à geler (zone carrée 7×7 centrée sur SCRAB). Il subira 1 dégât et sera gelé au prochain tour adverse.");
      renderBoard();
      break;
    }
    case "betta": {
      if ((state.bettaCharges || 0) <= 0) {
        alert("Enchantement : plus aucun enchantement en stock (les 2 charges sont engagées ou perdues).");
        renderBoard();
        return;
      }
      pendingAbility = { tokenId, type: "betta", targets: [] };
      computeAllyTargets(tok, 2, tok.player);
      pendingAbility.targets = pendingAbility.targets.filter((id) => {
        const t = tokenById(id);
        return t && !t.dead && !(t.bettaRegen > 0);
      });
      if (pendingAbility.targets.length === 0) {
        pendingAbility = null;
        alert("Aucun allié à portée sans enchantement déjà actif.");
        renderBoard();
        return;
      }
      luxAnim("special", { id: tokenId, charId: c.id });
      showAbilityBanner(c.id);
      log(`Choisissez un allié à 2 cases max, en ligne horizontale ou verticale uniquement (aucune diagonale), avec ligne de vue dégagée : il récupérera 1 PV au début de chacun de ses tours pendant 8 manches. Encore ${compter(state.bettaCharges, "enchantement")} en réserve.`);
      renderBoard();
      break;
    }
    case "moms": {
      if (tok.hp <= 1) {
        alert("MOM'S n'a plus assez de PV pour céder quoi que ce soit.");
        renderBoard();
        return;
      }
      pendingAbility = { tokenId, type: "moms", targets: [] };
      computeWoundedAllyTargets(tok, 2);
      if (!pendingAbility.targets.length) {
        pendingAbility = null;
        alert("Aucun allié blessé à 2 cases max de MOM'S.");
        renderBoard();
        return;
      }
      luxAnim("special", { id: tokenId, charId: c.id });
      log("Choisissez l'allié blessé à qui MOM'S va céder des PV : une fenêtre vous permettra d'en donner 1 à 8.");
      renderBoard();
      break;
    }
    case "calix": {
      const avail = calixAvailableTypes(tokenId);
      if (!avail.length) {
        alert("Création : tous vos quotas de cases sont déjà utilisés.");
        renderBoard();
        return;
      }
      luxAnim("special", { id: tokenId, charId: c.id });
      pendingAbility = { tokenId, type: "calix" };
      log("CALIX choisit le type de case qu'il va poser.");
      renderBoard();
      askCalixType(tokenId, avail);
      break;
    }
    case "ranium": {
      luxAnim("special", { id: tokenId, charId: c.id });
      pendingAbility = { tokenId, type: "ranium" };
      log("Choisissez un champion adverse adjacent (portée 1, sans mur entre vous) : il sera empoisonné (1 dégât par tour, les poisons s'additionnent).");
      renderBoard();
      break;
    }
    case "vini": {
      luxAnim("special", { id: tokenId, charId: c.id });
      tok.buffs.vini = true;
      fxCell(tok.x, tok.y, "shield");
      log(`VINI se prépare à refléter la prochaine attaque reçue (dégâts identiques à l'attaquant). Le cooldown (${VINI_CD}) démarre quand l'attaque est renvoyée.`);
      renderBoard();
      break;
    }
    case "se7en": {
      const roll = Math.random() < (SE7EN_DEBUG_7 ? 1 : 0.01) ? 7 : Math.floor(Math.random() * 6) + 1;
      tok.cd = 4;
      luxAnim("special", { id: tokenId, charId: c.id, roll });
      showSe7enDie(tok, roll);
      if (roll === 1 || roll === 2) {
        const loss = roll === 1 ? 2 : 1;
        tok.hp = Math.max(0, tok.hp - loss);
        fxCell(tok.x, tok.y, "cuts");
        log(`SE7EN lance le dé : ${roll}. Il perd ${loss} PV (${tok.hp} PV restants).`);
        if (tok.hp <= 0 && !tok.dead) {
          tok.dead = true;
          if (selectedTokenId === tok.id) {
            selectedTokenId = null;
            reachable = [];
            attackCells = [];
          }
          log("SE7EN est éliminé par son propre dé.");
          applyEliminationSideEffects(tok);
          // Champ libéré immédiatement, même sans remplacement
          state.tokens = state.tokens.filter((t) => t.id !== tok.id);
          checkDeathWipe(tok);
        }
        save();
        renderBoard();
        break;
      }
      pendingAbility = { tokenId, type: "se7en", roll, dmg: roll === 7 ? 30 : roll === 5 ? 6 : roll === 6 ? 7 : 4 };
      log(
        roll === 7
          ? "SE7EN : un 7 écrase le dé ! Choisissez une cible à portée 2 pour 30 dégâts."
          : roll === 4 || roll === 3
            ? "SE7EN lance le dé : 3 ou 4. Choisissez une cible à portée 2 pour une attaque normale (4 dégâts)."
            : `SE7EN lance le dé : ${roll}. Choisissez une cible à portée 2 pour ${pendingAbility.dmg} dégâts.`
      );
      renderBoard();
      break;
    }
    case "rapido": {
      if (tok.hasAttacked) {
        alert("Déferlement doit être lancé avant d'attaquer : RAPIDO attaquera ensuite deux fois.");
        renderBoard();
        return;
      }
      luxAnim("special", { id: tokenId, charId: c.id });
      tok.flurry = true;
      tok.flurrySecond = false;
      tok.cd = 6;
      log("RAPIDO déclenche Déferlement : 1ère attaque de 3 dégâts, puis il peut re-déplacer et porter une 2ème attaque de 3 dégâts qui paralyse la cible.");
      renderBoard();
      break;
    }
    case "jay": {
      if (tok.jayAura) {
        alert("L'Aura de soin de JAY est déjà active.");
        renderBoard();
        return;
      }
      luxAnim("special", { id: tokenId, charId: c.id });
      tok.jayAura = true;
      tok.jayAuraTurns = 8;
      fxCell(tok.x, tok.y, "aura");
      log("JAY active son Aura de soin pour 8 tours : chaque allié à 2 cases (diagonales incluses) récupère 1 PV au début de chaque tour de Jay. La capacité se recharge ensuite pendant 3 tours.");
      renderBoard();
      break;
    }
    case "koga":
    case "xixz":
    default: {
      if (c.id === "koga" || c.id === "xixz") {
        luxAnim("special", { id: tokenId, charId: c.id });
      }
      alert("Ce Champion n'a pas de capacité à activer manuellement (passif/réaction automatique).");
      renderBoard();
    }
  }
}

function computeAllyTargets(tok, dist, player) {
  pendingAbility.targets = [];
  state.tokens.forEach((t) => {
    if (t.dead || t.player !== player) return;
    if (inStraightLine(tok.x, tok.y, t.x, t.y, dist) && hasClearLoS(tok.x, tok.y, t.x, t.y)) {
      pendingAbility.targets.push(t.id);
    }
  });
}

/* Alliés blessés dans un rayon de "dist" cases (Chebyshev, diagonales incluses). */
function computeWoundedAllyTargets(tok, dist) {
  pendingAbility.targets = [];
  state.tokens.forEach((t) => {
    if (t.dead || t.player !== tok.player) return;
    if (t.id === tok.id) return;
    if (t.hp >= hpMax(t)) return;
    if (distanceCheb(tok.x, tok.y, t.x, t.y) <= dist) pendingAbility.targets.push(t.id);
  });
}

/* Une case est-elle libre pour la Manipulation de CAZOU ? */
function cazouCellFree(x, y, player) {
  if (!isPassable(x, y, player)) return false;
  if (state.tokens.some((t) => !t.dead && t.x === x && t.y === y)) return false;
  if (objectiveCellAt(x, y)) return false;
  if ((specialCellAt(x, y) || {}).type === "block") return false;
  return true;
}

function cazouInRange5(cazou, target) {
  if (!cazou || !target) return false;
  return Math.abs(target.x - cazou.x) <= 2 && Math.abs(target.y - cazou.y) <= 2;
}

function cazouDestInRange9(cazou, x, y) {
  if (!cazou) return false;
  return Math.abs(x - cazou.x) <= 4 && Math.abs(y - cazou.y) <= 4;
}

async function resolvePendingOnCell(x, y) {
  const pa = pendingAbility;
  const tok = tokenById(pa.tokenId);
  if (!tok) { pendingAbility = null; renderBoard(); return; }

  /* Manipulation de CAZOU — 1er clic : saisir le champion adverse concerné.
     Aucun pushUndo() ici : celui du lancement suffit, « Annuler » rend tout d'un coup. */
  if (pa.type === "cazou" && !pa.selected) {
    const target = state.tokens.find((t) => !t.dead && t.x === x && t.y === y);
    if (!target) {
      alert("Choisissez d'abord un champion adverse à manipuler.");
      return;
    }
    if (target.player === tok.player) {
      alert("Seuls les champions adverses peuvent être manipulés.");
      return;
    }
    if (state.guardZones.some((z) => Math.abs(z.x - target.x) <= 1 && Math.abs(z.y - target.y) <= 1)) {
      alert("Ce champion est enfermé dans un Dôme de Verre (GUARD) : impossible de le manipuler.");
      return;
    }
    if (!cazouInRange5(tok, target)) {
      alert("CAZOU ne peut manipuler que les champions adverses dans une zone 5×5 centrée sur lui.");
      return;
    }
    pa.selected = target.id;
    log(`${charById(target.charId).name} est saisi : cliquez la case libre où le porter (zone 9×9 centrée sur CAZOU).`);
    renderBoard();
    return;
  }

  if (pa.type === "ark") {
    const dx = x - tok.x;
    const dy = y - tok.y;
    if (!((Math.abs(dx) === 1 && dy === 0) || Math.abs(dy) === 1 && dx === 0)) {
      alert("Choisissez une case directement adjacente à ARK (haut, bas, gauche ou droite).");
      return;
    }
    if (x < 0 || y < 0 || x >= GAME.map.cols || y >= GAME.map.rows) return;
    const onObj = ["A", "B"].some((p) => objectiveDef(p).x === x && objectiveDef(p).y === y);
    if (onObj) {
      alert("Impossible d'ériger un mur contre un objectif.");
      return;
    }
    const key = edgeKey(tok.x, tok.y, x, y);
    if ((state.arkWalls || []).some((w) => w && w.key === key) || mapWall(key)) {
      alert("Un mur existe déjà sur ce côté.");
      return;
    }
    luxAnim("special", { id: tok.id, charId: tok.charId, phase: "release", tx: x, ty: y });
    state.arkWalls.push({ key, hp: 1 });
    tok.cd = 5;
    fxCell(x, y, "earth");
    log(`ARK érige un mur de bordure sur le côté (${x + 1}, ${y + 1}) (bloque le passage et la ligne de vue).`);
    pendingAbility = null;
    save();
    renderBoard();
    return;
  }

  if (pa.type === "cazou") {
    const enemy = tokenById(pa.selected);
    if (!enemy || enemy.dead) {
      pendingAbility = null;
      renderBoard();
      return;
    }
    if (!cazouDestInRange9(tok, x, y)) {
      alert("CAZOU ne peut redisposer le champion que dans une zone 9×9 centrée sur lui.");
      return;
    }
    if (!cazouCellFree(x, y, tok.player)) {
      alert("Case non libre (occupée, objectif ou obstacle).");
      return;
    }
    trackAbility(tok.charId, tok.player);
    fxCell(enemy.x, enemy.y, "teleport");
    enemy.x = x;
    enemy.y = y;
    fxCell(x, y, "teleport");
    luxAnim("special", { id: tok.id, charId: tok.charId, phase: "release", tx: x, ty: y });
    log(`CAZOU déplace ${charById(enemy.charId).name} (${enemy.player}) en (${x + 1}, ${y + 1}).`);
    checkFire(enemy);
    pendingAbility = null;
    log("Manipulation de CAZOU terminée.");
    save();
    renderBoard();
    return;
  }

  if (pa.type === "betta") {
    if (pa.targets.length === 0) {
      alert("Aucune cible valide.");
      return;
    }
    const target = state.tokens.find((t) => t.x === x && t.y === y && pa.targets.includes(t.id));
    if (!target) {
      alert("Cible invalide.");
      return;
    }
    if ((target.bettaRegen || 0) > 0) {
      alert(`${charById(target.charId).name} est déjà enchanté.`);
      return;
    }
    luxAnim("special", { id: tok.id, charId: tok.charId, phase: "release", tx: target.x, ty: target.y });
    target.bettaRegen = 5;
    target.bettaOwnerId = tok.id;
    target.bettaRoundsLeft = 8;
    state.bettaCharges = Math.max(0, (state.bettaCharges || 0) - 1);
    fxCell(target.x, target.y, "aura");
    log(`BETTA pose un Enchantement sur ${charById(target.charId).name} (+1 PV au début de chacun de ses tours, pendant 8 manches). Encore ${compter(state.bettaCharges, "enchantement")} en réserve.`);
    pendingAbility = null;
    save();
    renderBoard();
    return;
  }

  if (pa.type === "moms") {
    const target = state.tokens.find((t) => !t.dead && t.x === x && t.y === y && pa.targets.includes(t.id));
    if (!target) {
      alert("Choisissez un allié blessé éclairé.");
      return;
    }
    const maxHp = hpMax(target);
    const missing = maxHp - target.hp;
    const max = Math.min(MOMS_MAX_TRANSFUSION, tok.hp - 1, missing);
    if (max < 1) {
      pendingAbility = null;
      alert("Impossible : MOM'S n'a plus de PV à céder.");
      renderBoard();
      return;
    }
    const options = [];
    for (let i = 1; i <= max; i++) options.push({ label: i + " PV", value: i });
    const amount = await askChoicePrompt({
      title: "Transfusion",
      text: `Combien de PV MOM'S cède-t-elle à ${charById(target.charId).name} ?\nElle a ${tok.hp}/${hpMax(tok)} PV, la cible a ${target.hp}/${maxHp} PV.`,
      hint: "MOM'S doit conserver au moins 1 PV.",
      cancel: "Annuler",
      options
    });
    if (!amount) {
      pendingAbility = null;
      log("MOM'S annule sa transfusion.");
      renderBoard();
      return;
    }
    luxAnim("special", { id: tok.id, charId: tok.charId, phase: "release", tx: target.x, ty: target.y });
    tok.hp -= amount;
    healToken(target, amount, "transfusion de MOM'S", "moms");
    tok.cd = 4;
    pendingAbility = null;
    busy = true;
    fxCell(tok.x, tok.y, "cuts");
    save();
    afterStrike(() => {
      busy = false;
      fxCell(target.x, target.y, "aura");
      log(
        `MOM'S donne ${amount} PV à ${charById(target.charId).name} (${target.hp}/${maxHp} PV). MOM'S : ${tok.hp}/${hpMax(tok)} PV.`
      );
      renderBoard();
    });
    return;
  }

  if (pa.type === "calix") {
    const kind = pa.cellType;
    if (!kind) {
      alert("Choisissez d'abord le type de case de CALIX.");
      return;
    }
    if (calixQuotaLeft(tok.id, kind) <= 0) {
      alert(`Création : le quota de cases « ${CALIX_TYPE_LABEL[kind]} » est déjà épuisé.`);
      return;
    }
    const blocker = calixPlaceBlock(x, y, tok.player, tok);
    if (blocker) {
      log(`CALIX ne peut pas poser sa case en (${x + 1}, ${y + 1}) : ${blocker}.`);
      alert(`Case refusée (${blocker}). Choisissez une case libre dans la portée de CALIX.`);
      return;
    }
    state.specialCells = state.specialCells || [];
    luxAnim("special", { id: tok.id, charId: tok.charId, phase: "release", tx: x, ty: y });
    state.specialCells.push({ x, y, type: kind, ownerId: tok.id, ownerName: "CALIX" });
    tok.cd = 4;
    pendingAbility = null;
    busy = true;
    save();
    const left = calixAvailableTypes(tok.id).length;
    log(
      `CALIX pose une case ${CALIX_TYPE_LABEL[kind]} en (${x + 1}, ${y + 1}).` +
        (left
          ? ` Il lui reste ${left} ${left > 1 ? "types" : "type"} de case à poser.`
          : " Tous ses quotas de cases sont utilisés.")
    );
    renderBoard();
    afterStrike(() => {
      busy = false;
      fxCell(x, y, kind === "block" ? "earth" : kind === "heal" ? "aura" : kind === "speed" ? "gold" : "objective");
      renderBoard();
    });
    return;
  }

  if (pa.type === "ranium") {
    const target = state.tokens.find((t) => !t.dead && t.player !== tok.player && t.x === x && t.y === y);
    if (!target) {
      alert("Choisissez un champion adverse adjacent (portée 1).");
      return;
    }
    if (distanceCheb(tok.x, tok.y, target.x, target.y) > 1) {
      log(`RANIUM ne peut pas viser ${charById(target.charId).name} : trop loin (portée 1).`);
      alert("Cible trop loin : RANIUM empoisonne uniquement un champion adjacent (portée 1).");
      return;
    }
    /* Le poison ne traverse ni les murs de bordure (ARK) ni les diagonales. */
    if (!inStraightLine(tok.x, tok.y, target.x, target.y, 1) || !hasClearLoS(tok.x, tok.y, target.x, target.y)) {
      log(`RANIUM ne peut pas empoisonner ${charById(target.charId).name} : un mur bloque le passage.`);
      alert("RANIUM ne peut pas empoisonner à travers un mur : la cible doit être adjacente (pas en diagonale), sans obstacle entre vous.");
      return;
    }
    luxAnim("special", { id: tok.id, charId: tok.charId, phase: "release", tx: x, ty: y });
    target.poison = (target.poison || 0) + 1;
    target.poisonBy = tok.player;
    tok.cd = 4;
    pendingAbility = null;
    busy = true;
    save();
    log(
      `RANIUM empoisonne ${charById(target.charId).name} (${compter(target.poison, "couche")} : ${compter(target.poison, "dégât")} par tour).`
    );
    afterStrike(() => {
      busy = false;
      fxCell(x, y, "poison");
      renderBoard();
    });
    return;
  }

  if (pa.type === "ad") {
    if (pa.targets.length === 0) {
      alert("Aucune cible valide.");
      return;
    }
    const target = state.tokens.find((t) => t.x === x && t.y === y && pa.targets.includes(t.id));
    if (!target) {
      const full = state.tokens.some((t) => t.x === x && t.y === y && t.player === tok.player && t.hp >= hpMax(t));
      alert(full ? "Ce champion a déjà tous ses PV." : "Cible invalide.");
      return;
    }
    trackAbility(tok.charId, tok.player);
    tok.cd = 5;
    pendingAbility = null;
    busy = true;
    save();
    afterStrike(() => {
      busy = false;
      luxAnim("special", { id: tok.id, charId: tok.charId, phase: "release", tx: x, ty: y });
      const healed = healToken(target, 4, "soin de A.D.", "ad");
      log(`A.D. soigne ${charById(target.charId).name} de ${healed} PV.`);
      renderBoard();
    });
    return;
  }

  if (pa.type === "fakie") {
    const target = state.tokens.find((t) => !t.dead && t.player !== tok.player && t.x === x && t.y === y);
    if (!target) {
      alert("Cible invalide.");
      return;
    }
    if (state.guardZones.some((z) => Math.abs(z.x - target.x) <= 1 && Math.abs(z.y - target.y) <= 1)) {
      alert("Ce champion est enfermé dans un Dôme de Verre (GUARD) : impossible de permuter avec lui.");
      return;
    }
    tok.cd = 6;
    pendingAbility = null;
    busy = true;
    luxAnim("special", { id: tok.id, charId: tok.charId, phase: "release", tx: target.x, ty: target.y });
    fxCell(tok.x, tok.y, "portal");
    fxCell(target.x, target.y, "portal");
    save();
    afterStrike(() => {
      busy = false;
      [tok.x, target.x] = [target.x, tok.x];
      [tok.y, target.y] = [target.y, tok.y];
      const tname = charById(target.charId).name;
      log(`FAKIE échange sa position avec ${tname}.`);
      if (!target.dead) applyDamageToToken(target, 2, tok);
      checkFire(tok);
      checkFire(target);
      renderBoard();
    });
    return;
  }

  if (pa.type === "scrab") {
    const target = state.tokens.find(
      (t) => !t.dead && t.x === x && t.y === y && pa.targets.includes(t.id)
    );
    if (!target) {
      alert("Choisissez un champion adverse présent dans la zone de Gel de SCRAB.");
      return;
    }
    trackAbility(tok.charId, tok.player);
    tok.cd = 3;
    pendingAbility = null;
    target.stunned = 1;
    fxCell(target.x, target.y, "lock");
    luxAnim("special", { id: tok.id, charId: tok.charId, phase: "release", tx: target.x, ty: target.y });
    applyDamageToToken(target, 1, tok);
    log(`SCRAB gèle ${charById(target.charId).name} (${target.player}) pendant tout le prochain tour adverse et lui inflige 1 dégât.`);
    save();
    renderBoard();
    return;
  }

  if (pa.type === "se7en") {
    const enemyObj = objectiveDef(turnOfOther(tok.player));
    const target = state.tokens.find((t) => !t.dead && t.player !== tok.player && t.x === x && t.y === y);
    const onObj = x === enemyObj.x && y === enemyObj.y;
    if (!target && !onObj) {
      alert("Choisissez un champion adverse ou son objectif.");
      return;
    }
    const dx = Math.abs(x - tok.x);
    const dy = Math.abs(y - tok.y);
    const maxD = Math.max(dx, dy);
    if (maxD > 2 || (dx !== 0 && dy !== 0)) {
      alert("SE7EN frappe uniquement à portée 2 (distance maximale de 2 cases, en ligne droite).");
      return;
    }
    if (!hasClearLoS(tok.x, tok.y, x, y)) {
      alert("Ligne de vue obstruée.");
      return;
    }
    if (inGuardZone(tok.x, tok.y) || inGuardZone(x, y) || lineCrossesGuardZone(tok.x, tok.y, x, y)) {
      alert("La zone impénétrable de GUARD bloque ce tir.");
      return;
    }
    const base = pa.dmg || 4;
    const isSeven = base === 30;
    const dmg = onObj ? cAtkOf("se7en") : base;
    pendingAbility = null;
    tok.hasAttacked = true;
    busy = true;
    luxAnim("special", { id: tok.id, charId: tok.charId, phase: "release", tx: x, ty: y, roll: pa.roll });
    fxCell(x, y, isSeven ? "seven-burst" : "slash");
    if (isSeven) {
      fxCell(tok.x, tok.y, "flare");
      fxCell(tok.x, tok.y, "gold");
    }
    save();
    const flightMs = isSeven ? 1500 : 470;
    afterStrike(() => {
        busy = false;
        if (onObj) {
          strikeObjective(tok, dmg);
          log(`SE7EN attaque l'objectif adverse : ${dmg} dégâts (il reste ${Math.max(0, state.objectives[turnOfOther(tok.player)])} PV).`);
          kogaAttackHeal(tok);
          checkWinnerFromObjective(tok.player);
          renderBoard();
        } else {
          log(`SE7EN frappe ${charById(target.charId).name} : ${dmg} dégâts.`);
          kogaAttackHeal(tok);
          applyDamageToToken(target, dmg, tok);
        }
      },
      flightMs
    );
    return;
  }

  if (pa.type === "dicrum") {
    const enemyObj = objectiveDef(turnOfOther(tok.player));
    const target = state.tokens.find((t) => !t.dead && t.player !== tok.player && t.x === x && t.y === y);
    const onObj = x === enemyObj.x && y === enemyObj.y;
    if (!target && !onObj) {
      alert("Cible invalide.");
      return;
    }
    const dx = Math.abs(x - tok.x);
    const dy = Math.abs(y - tok.y);
    if (Math.max(dx, dy) !== 5 || (dx !== 0 && dy !== 0)) {
      alert("Cible hors ligne : DICRUM tire uniquement en ligne horizontale ou verticale (aucune diagonale), sur un ennemi situé exactement à 5 cases.");
      return;
    }
    if (!hasClearLoS(tok.x, tok.y, x, y)) {
      alert("Ligne de vue obstruée.");
      return;
    }
    if (inGuardZone(tok.x, tok.y) || inGuardZone(x, y) || lineCrossesGuardZone(tok.x, tok.y, x, y)) {
      alert("La zone impénétrable de GUARD bloque ce tir : aucun dégât ne peut la traverser ou y être infligé.");
      return;
    }
    tok.cd = 6;
    pendingAbility = null;
    busy = true;
    luxAnim("special", { id: tok.id, charId: tok.charId, phase: "release", tx: x, ty: y });
    fxCell(tok.x, tok.y, "muzzle");
    fxCell(x, y, "shot");
    save();
    afterStrike(() => {
      busy = false;
      if (onObj) {
        strikeObjective(tok, 8);
        log(`DICRUM inflige 8 dégâts à l'objectif adverse.`);
        checkWinnerFromObjective(tok.player);
        save();
        renderBoard();
      } else {
        applyDamageToToken(target, 8, tok);
      }
    });
    return;
  }
}

/* ---------- Tour ---------- */

document.getElementById("next-turn").addEventListener("click", () => {
  if (busy) return;
  if (aiBlocksInput()) return;
  if (state.winner) return;
  /* Le remplacement d'un champion éliminé doit être résolu avant de passer. */
  if (pendingReplaceChoice || pendingDeathTile) return;
  if (pendingSpawn && pendingSpawn.mode === "replace") return;
  if (state.phase === "placement") {
    alert("La partie ne commence pas tant que chaque équipe n'a pas placé son objectif et ses 3 titulaires.");
    return;
  }
  pushUndo();
  endPlayerTurn();
});

document.addEventListener("keydown", (e) => {
  const tag = (e.target && e.target.tagName) || "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.repeat) return;
  /* Une fenêtre est ouverte : aucune action de jeu au clavier derrière elle
     (la fenêtre modale gère elle-même ses boutons et Échap). */
  if (pendingReplaceChoice || pendingDeathTile || document.querySelector("dialog[open]")) return;
  const k = (e.key || "").toLowerCase();
  /* Mode IA : le clavier ne pilote pas l'équipe adverse pendant son tour. */
  if (aiBlocksInput() && k !== "f" && e.key !== "Escape") return;

  if (e.code === "Space" || e.key === " " || k === "z") {
    e.preventDefault();
    blurFocused();
    document.getElementById("next-turn").click();
    return;
  }

  if (k === "u" || k === "a") {
    e.preventDefault();
    blurFocused();
    undoLast();
    return;
  }

  if (k === "r") {
    e.preventDefault();
    blurFocused();
    const tok = tokenById(selectedTokenId);
    if (tok && swapStatus(tok).ready) openSwapDialog(tok.player, tok);
    return;
  }

  if (k === "f") {
    e.preventDefault();
    blurFocused();
    toggleFullscreen();
    return;
  }

  if (k === "x") {
    e.preventDefault();
    blurFocused();
    const tok = tokenById(selectedTokenId);
    if (tok && !pendingAbility && !pendingSpawn && abilityStatus(tok).ready) useAbility(tok.id);
    return;
  }

  if (e.key === "Enter") {
    e.preventDefault();
    blurFocused();
    const tok = tokenById(selectedTokenId);
    if (tok && swapStatus(tok).ready) openSwapDialog(tok.player, tok);
    return;
  }

  if (e.key === "Escape") {
    e.preventDefault();
    if (!cancelPending()) deselect();
  }
});

/* Abandonne l'action en préparation. Renvoie false s'il n'y en avait aucune. */
function cancelPending() {
  if (pendingSpawn) {
    /* Seul le propriétaire du champion concerné peut annuler son placement. */
    if (lanMode && lanRole === "client") {
      if (pendingSpawn.player === lanLocalTeam()) onlineAct({ kind: "cancel" });
      return true;
    }
    if (pendingSpawn.mode === "replace" && allDead(pendingSpawn.player)) {
      alert("Vous n'avez plus personne sur le terrain : posez votre remplaçant.");
      return true;
    }
    pendingSpawn = null;
    log("Placement annulé.");
    endReplacement();
    return true;
  }
  if (pendingAbility) {
    if (lanMode && lanRole === "client") {
      if (lanIsActingPlayer()) onlineAct({ kind: "cancel" });
      return true;
    }
    const refund = dropAbility();
    if (refund) undoStack.length = Math.min(undoStack.length, refund.undo);
    log("Sélection de cible annulée.");
    save();
    renderBoard();
    return true;
  }
  return false;
}

/* Plein écran de toute la page : les fenêtres du jeu restent visibles. */
function toggleFullscreen() {
  const root = document.documentElement;
  if (document.fullscreenElement) document.exitFullscreen();
  else if (root.requestFullscreen) root.requestFullscreen().catch(() => {});
  else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
}

function blurFocused() {
  const el = document.activeElement;
  if (el && el.blur) el.blur();
}

document.getElementById("undo-btn").addEventListener("click", undoLast);

function endPlayerTurn() {
  const current = state.turn;
  dropAbility();
  if (typeof trackTurn === "function") trackTurn();
  turnTimerHeld = false;
  state.rapidoBuff = null;

  state.tokens.forEach((t) => {
    if (t.stunned > 0 && t.player === state.turn) t.stunned = 0;
    /* Le marqueur RAPIDO survit un tour de plus : il interdit aussi la
       re-attaque de la cible étourdie au tour précédent. On ne l'efface donc
       qu'une fois ce délai écoulé. */
    if (t.rapidoStunnedBy && typeof t.rapidoStunnedTurn === "number" && t.rapidoStunnedTurn < state.turnCount - 1) {
      delete t.rapidoStunnedBy;
      delete t.rapidoStunnedTurn;
    }
    if (t.flurry || t.flurrySecond) {
      t.flurry = false;
      t.flurrySecond = false;
      t.abilityUsed = false;
    }
  });

  /* 4J : une équipe sans aucun champion est sautée automatiquement. On
     incrémente la manche en franchissant la frontière de l'équipe A, même si
     A est éliminée, afin que le feu continue d'avancer normalement. */
  let next = nextTeam(current);
  let roundAdvanced = false;
  const skippedTeams = [];
  for (let guard = 0; guard < activeTeams().length; guard++) {
    if (next === activeTeams()[0]) roundAdvanced = true;
    if (!(isQuad() && allDead(next))) break;
    skippedTeams.push(next);
    next = nextTeam(next);
  }
  state.turn = next;
  if (skippedTeams.length) {
    log(`Tour sauté : l'équipe ${skippedTeams.join(", ")} n'a plus de champion en jeu.`);
  }
  if (roundAdvanced) {
    const completedRound = state.turnCount;
    state.turnCount++;
    applyShrinkRound(completedRound);
    storyRound();
  }

  /* Le dôme de GUARD dure 3 manches complètes (A+B). Le décompte se fait au
     début du tour de son propriétaire, pas au tour où il l'a lancé : activé en
     A1, il couvre A1 B1 A2 B2 A3 B3, puis disparaît en A4. */
  state.guardZones.forEach((z) => {
    if (z.player === state.turn) {
      z.turnsLeft--;
      if (z.turnsLeft <= 0) {
        log("La zone impénétrable de GUARD se dissipe.");
      }
    }
  });
  state.guardZones = state.guardZones.filter((z) => z.turnsLeft > 0);

  if (state.swapCd && state.swapCd[current] > 0) state.swapCd[current]--;
  selectedTokenId = null;
  reachable = [];
  attackCells = [];
  pendingAbility = null;
  /* Ne PAS effacer un remplacement de mort encore en attente : le champion peut
     mourir pendant le tour de l'IA et le joueur humain ne peut poser son
     remplaçant qu'à son propre tour. (L'IA pose son remplaçant immédiatement,
     donc dans son cas pendingSpawn est déjà remis à null.) */
  if (!(pendingSpawn && pendingSpawn.mode === "replace" && !isAiTeam(pendingSpawn.player))) {
    pendingSpawn = null;
  }
  state.activatedTokenId = null;
  state.activatedTokenIds = [];
  state.actionsLeft = maxActionsPerTurn();
  checkTeamWipe();

  const side = state.turn;
  state.tokens.filter((t) => t.player === side).forEach((t) => {
    if (t.dead) return;
    if (!(t.rainActive && state.healingBlocked)) t.cd = Math.max(0, t.cd - 1);
    t.hasMoved = false;
    t.hasAttacked = false;
    t.abilityUsed = false;
    t.healCellUsed = false;
    t.speedTurnBoost = isSpeedCell(t.x, t.y);
    t.speedUsed = false;
    t.movLeft = null;
  });

  if (activeTeams().some((p) => p !== side && !allDead(p))) {
    state.tokens.filter((t) => t.player === side && !t.dead).forEach((t) => {
      if (t.charId === "jay" && t.jayAura) {
        fxCell(t.x, t.y, "aura");
        const allies = state.tokens.filter((a) => !a.dead && a.player === side && distanceCheb(t.x, t.y, a.x, a.y) <= 2);
        allies.forEach((a) => {
          if (a.hp < hpMax(a)) {
            if (healToken(a, 1, "aura de JAY", "jay") > 0) {
              log(`JAY soigne ${charById(a.charId).name} de 1 PV.`);
            }
          }
        });
        t.jayAuraTurns = Math.max(0, (t.jayAuraTurns || 0) - 1);
        if (t.jayAuraTurns <= 0) {
          t.jayAura = false;
          t.cd = 3;
          log("L'Aura de soin de JAY prend fin : la capacité se recharge pendant 3 tours.");
        } else {
          log(`Aura de JAY : encore ${compter(t.jayAuraTurns, "tour")}.`);
        }
      }
      if ((t.bettaRegen || 0) > 0) {
        const owner = t.bettaOwnerId ? tokenById(t.bettaOwnerId) : null;
        if (!owner || owner.dead) {
          t.bettaRegen = 0;
          t.bettaRoundsLeft = 0;
          t.bettaOwnerId = null;
          log(`L'Enchantement de BETTA sur ${charById(t.charId).name} s'arrête : BETTA n'est plus en jeu.`);
        } else {
          if (t.hp < hpMax(t)) {
            if (healToken(t, 1, "Enchantement de BETTA", "betta") > 0) {
              log(`${charById(t.charId).name} régénère 1 PV (Enchantement de BETTA).`);
            }
          }
          fxCell(t.x, t.y, "aura");
          t.bettaRoundsLeft = Math.max(0, (t.bettaRoundsLeft || 0) - 1);
          if (t.bettaRoundsLeft <= 0) {
            t.bettaRegen = 0;
            t.bettaOwnerId = null;
            state.bettaCharges = Math.min(2, (state.bettaCharges || 0) + 1);
            log(`L'Enchantement de BETTA sur ${charById(t.charId).name} arrive à terme : BETTA récupère son enchantement (${state.bettaCharges}/2 en stock).`);
          }
        }
      }
      /* Case de soin dans la zone de feu : plus de soin, mais le poison est dissipé. */
      if (healCellKindAt(t.x, t.y) && isBurned(t.x, t.y) && !t.healCellUsed) {
        if (t.poison > 0) clearPoison(t, "case soin (brûlée)");
        t.healCellUsed = true;
      } else if (healCellKindAt(t.x, t.y) && !t.healCellUsed && t.hp < hpMax(t) && !isBurned(t.x, t.y)) {
        if (healToken(t, 1, "case soin") > 0) {
          t.healCellUsed = true;
          log(`${charById(t.charId).name} récupère 1 PV sur la case soin (${t.hp}/${hpMax(t)} PV).`);
        }
      }
      // Régénération passive de MOM'S : si hp < 10 et TOUS les alliés encore vivants
      // sont à leur PV maximum, elle récupère 1 PV par tour (jusqu'à 10 PV).
      if (t.charId === "moms") {
        const mc = charById("moms");
        if (t.hp < 10 && t.hp < mc.hp) {
            const alliesAllFull = state.tokens
              .filter((a) => !a.dead && a.player === side && a.id !== t.id)
              .every((a) => a.hp >= hpMax(a));
          if (alliesAllFull) {
            const before = t.hp;
            t.hp = Math.min(10, t.hp + 1);
            if (t.hp > before) {
              tally(t.player, "moms", "h", t.hp - before);
              luxAnim("heal", { id: t.id, charId: t.charId, amount: t.hp - before, by: "MOM'S" });
              log(`MOM'S se régénère : ${before}→${t.hp} PV (passif).`);
            }
          }
        }
      }
    });
  }

  state.tokens.filter((t) => t.player === side && !t.dead && (t.poison || 0) > 0).forEach((t) => {
    applyPoisonDamage(t);
  });

  /* Le feu frappe à nouveau au début du tour tant qu'on y est encore : le dégât
     "au passage" n'a lieu qu'à chaque traversée, celui-ci à chaque tour complet. */
  state.tokens.filter((t) => t.player === side && !t.dead && isFire(t.x, t.y)).forEach((t) => {
    fireAt(t, t.x, t.y, true);
  });

  /* Dégâts de feu aux objectifs, une fois par manche (début du tour de A) :
     seul l'objectif posé sur une case en feu est brûlé. */
  if (side === "A") burnObjectives();

  log(`Au tour de l'équipe ${side}.`);
  save();
  renderBoard();
  if (aiMode && isAiTeam(state.turn) && !state.winner && state.phase === "playing") {
    aiScheduleTurn();
  }
  setTimeout(() => startTurnTimer(), 50);
}

document.getElementById("reset-board").addEventListener("click", async () => {
  if (lanMode) return;
  const ai = aiMode;
  if (!await askConfirm({ title: "Nouvelle partie ?", text: "La partie en cours sera effacée.", yes: "Effacer et recommencer", no: "Continuer à jouer", danger: true })) return;
  setAiTeams([]);
  state = defaultState();
  undoStack = [];
  save();
  renderBoard();
  showHome();
  LuxPrepa.open({ ai });
});

document.getElementById("reserve-block").addEventListener("click", () => {
  if (!canFixBoard()) return;
  if (state.healingBlocked) {
    state.healingBlocked = false;
    log("Blocage des soins levé.");
  } else {
    state.healingBlocked = true;
    log("Blocage des soins activé (effet manuel, PRINCE).");
  }
  save();
  renderBoard();
});

/* ---------- Mode grand écran du terrain ---------- */



document.getElementById("win-close").addEventListener("click", () => {
  if (playerOut()) giveUpLost();
  if (window.LuxVictory) LuxVictory.close();
  if (typeof showHome === "function") showHome();
  if (state.story && state.winner && !onlineMode && window.LuxStory) LuxStory.open();
});

/* ---------- Réserve / remplacements ---------- */

async function openSwapDialog(player, token) {
  if (noReserveMode()) return;
  if (state.healingBlocked) { alert(RAIN_NO_SWAP); return; }
  if (swapCooldown(player) > 0) {
    alert(`Changement indisponible : encore ${compter(swapCooldown(player), "tour")} avant de pouvoir recommencer.`);
    return;
  }
  if (championAlreadyActed(token)) {
    alert(isQuad()
      ? "Deux champions maximum peuvent agir par tour : vous ne pouvez plus changer de champion. Passez au tour suivant."
      : "Un seul champion peut agir par tour : vous ne pouvez plus changer de champion. Passez au tour suivant.");
    return;
  }
  if (state.guardZones.some((z) => Math.abs(z.x - token.x) <= 1 && Math.abs(z.y - token.y) <= 1)) {
    alert("Impossible de remplacer un champion enfermé dans un Dôme de Verre (GUARD).");
    return;
  }
  const fieldChar = charById(token.charId);
  const entries = state.reserve[player];
  const idx = await askChoicePrompt({
    title: `Qui remplace ${fieldChar.name} ?`,
    text: "Il garde ses PV en réserve. Prochain changement possible dans 5 tours.",
    cancel: "Annuler",
    options: entries.map((r, i) => reserveOption(r, i, player))
  });
  if (typeof idx !== "number") return;
  swapChampion(player, token.id, idx);
}

/* Un champion de la réserve, tel qu'on le choisit : visage, PV, classe. */
function reserveOption(r, value, team) {
  const c = charById(r.charId);
  return { value, label: c.name, note: `${r.hp}/${hpMax({ charId: r.charId, player: team })} PV · ${roleLabel(c.role)}`, face: c.id, team };
}

function fieldFromReserve(player, reserveEntry) {
  if (noReserveMode()) return;
  const idx = state.reserve[player].indexOf(reserveEntry);
  if (idx < 0) return;
  if (state.tokens.filter((t) => t.player === player && !t.dead).length >= (state.starters[player] || []).length) {
    alert("Votre équipe est déjà complète sur le terrain.");
    return;
  }
  if (!freeSpawnCells(player).length) {
    alert("Aucune case libre dans la zone de départ du remplaçant.");
    return;
  }
  pendingSpawn = { mode: "enter", player, reserveIdx: idx };
  log(`${charById(state.reserve[player][idx].charId).name} va entrer : cliquez une case libre de la zone de départ pour le poser. (Échap pour annuler)`);
  renderBoard();
}

function swapChampion(player, tokenId, reserveIdx) {
  if (noReserveMode()) return;
  const token = tokenById(tokenId);
  if (!token) return;
  if (state.healingBlocked) { alert(RAIN_NO_SWAP); return; }
  if (refuseStunned(token)) return;
  if (championAlreadyActed(token)) {
    alert(isQuad()
      ? "Deux champions maximum peuvent agir par tour : vous ne pouvez plus changer de champion. Passez au tour suivant."
      : "Un seul champion peut agir par tour : vous ne pouvez plus changer de champion. Passez au tour suivant.");
    return;
  }
  if (state.guardZones.some((z) => Math.abs(z.x - token.x) <= 1 && Math.abs(z.y - token.y) <= 1)) {
    alert("Impossible de remplacer un champion enfermé dans un Dôme de Verre (GUARD).");
    return;
  }
  const incoming = state.reserve[player][reserveIdx];
  if (!incoming) return;
  if (!freeSpawnCells(player, token.id).length) {
    alert("Aucune case libre dans la zone de départ du remplaçant.");
    return;
  }
  pendingSpawn = { mode: "swap", player, reserveIdx, tokenId: token.id };
  log(`${charById(token.charId).name} va quitter sa case : il sort d'abord, puis vous poserez ${charById(incoming.charId).name} sur une case libre de la zone de départ. (Échap pour annuler)`);
  renderBoard();
}

/* Valide le clic du joueur puis pose le champion de la réserve en zone de départ.
   Le sortant (mode swap) retourne en réserve avec ses PV courants ; le posé
   arrive sur la case cliquée, plus sur la case du sortant. */
function commitSpawnPlacement(x, y) {
  const ps = pendingSpawn;
  if (!ps) return;
  if (!spawnChoiceAt(x, y)) return;
  const reserveEntries = state.reserve[ps.player];
  const incoming = reserveEntries[ps.reserveIdx];
  if (!incoming) {
    pendingSpawn = null;
    endReplacement();
    return;
  }

  if (ps.mode === "swap") {
    const token = tokenById(ps.tokenId);
    if (!token) {
      pendingSpawn = null;
      renderBoard();
      return;
    }
    const tx = token.x, ty = token.y;
    const outgoingChar = charById(token.charId);
    const outgoingHp = token.hp;
    pushUndo();
    pendingSpawn = null;
    /* Le champion sortant quitte le plateau EN PREMIER : sa case se libère et
       l'entrant est posé dans la zone de départ. */
    state.tokens = state.tokens.filter((t) => t.id !== token.id);
    reserveEntries.splice(ps.reserveIdx, 1);
    reserveEntries.push({ charId: outgoingChar.id, hp: outgoingHp });
    const newId = enterFromReserve(ps.player, incoming, x, y);
    log(`${outgoingChar.name} sort de (${tx + 1}, ${ty + 1}) et retourne en réserve. ${charById(incoming.charId).name} entre en (${x + 1}, ${y + 1}).`);
    setSwapCooldown(ps.player, 5);
    selectedTokenId = null;
    reachable = [];
    attackCells = [];
    pendingAbility = null;
    save();
    checkFire(tokenById(newId));
    const lockedTok = state.activatedTokenId ? tokenById(state.activatedTokenId) : null;
    if (state.activatedTokenId && (!lockedTok || lockedTok.dead)) {
      const nt = tokenById(newId);
      if (nt) { nt.hasMoved = true; nt.hasAttacked = true; nt.abilityUsed = true; }
      state.activatedTokenId = newId;
    }
    renderBoard();
    checkTeamWipe();
    return;
  }

  /* Modes "enter" et "replace" : le champion arrive simplement en zone de départ. */
  if (ps.mode !== "replace") pushUndo();
  pendingSpawn = null;
  reserveEntries.splice(ps.reserveIdx, 1);
  const newId = enterFromReserve(ps.player, incoming, x, y);
  if (ps.mode === "replace") log(`${charById(incoming.charId).name} le remplace sur le terrain.`);
  checkFire(tokenById(newId));            // toute entrée subit sa case d'arrivée : feu, soin
  const lockedTok = state.activatedTokenId ? tokenById(state.activatedTokenId) : null;
  if (state.activatedTokenId && (!lockedTok || lockedTok.dead)) {
    const nt = tokenById(newId);
    if (nt) {
      nt.hasMoved = true;
      nt.hasAttacked = true;
      nt.abilityUsed = true;
    }
    state.activatedTokenId = newId;
  }
  if (!isAiTeam(ps.player)) { endReplacement(); return; }
  save();
  renderBoard();
  checkTeamWipe();
}

/* ---------- Panneau & log ---------- */

/* Retouches à la main (PV, blocage des soins) : seulement entre amis sur le même écran. */
function canFixBoard() { return !lanMode && !aiTeams.length && !storyOn() && !tutorial; }

function changeHP(id, delta) {
  const tok = tokenById(id);
  if (!tok || !canFixBoard()) return;
  const max = hpMax(tok);
  tok.hp = Math.max(0, Math.min(max, tok.hp + delta));
  if (tok.hp <= 0 && !tok.dead) {
    tok.dead = true;
    if (selectedTokenId === tok.id) {
      selectedTokenId = null;
      reachable = [];
      attackCells = [];
    }
    log(`${charById(tok.charId).name} (${tok.player}) est éliminé.`);
    applyEliminationSideEffects(tok);
    state.tokens = state.tokens.filter((t) => t.id !== tok.id);
    handleReserveReplacementOnDeath(tok);
    checkDeathWipe(tok);
  }
  save();
  renderBoard();
}

function log(msg) {
  state.log.push({ turn: state.turnCount, msg });
  if (state.log.length > 200) state.log.shift();
  save();
}

function esc(s) {
  const div = document.createElement("div");
  div.textContent = s == null ? "" : String(s);
  return div.innerHTML;
}

/* ---------- Écran d'accueil ---------- */

function showHome() {
  document.getElementById("nav-home").classList.add("active");
  document.getElementById("home-screen").classList.add("open");
  renderHomeStats();
}

function hideHome() {
  document.getElementById("nav-home").classList.remove("active");
  document.getElementById("home-screen").classList.remove("open");
}

document.getElementById("nav-home").addEventListener("click", showHome);

/* ---------- Terrains du joueur ----------
   creations.js les montre et habille l'éditeur ; ce qui les change est ici.
   Un terrain officiel ne change jamais : on en modifie une copie. */

/* « Vallée 2 » si le joueur a déjà un « Vallée ». */
function freeMapName(name) {
  const taken = new Set(Object.values(loadNewMaps()).map((m) => String(m.name).toLowerCase()));
  let n = name, i = 2;
  while (taken.has(n.toLowerCase())) n = name + " " + i++;
  return n;
}
function addUserMap(m) {
  const store = loadNewMaps();
  store[m.id] = m;
  localStorage.setItem(NEW_MAPS_KEY, JSON.stringify(store));
  GAME.maps[m.id] = m;
}

async function createNewTerrain() {
  if (!await confirmDropGame()) return;
  const kind = await askChoicePrompt({
    title: "Nouveau terrain", text: "Pour quel mode de jeu ?",
    hint: "La taille du terrain dépend du mode : elle ne change plus ensuite.", cancel: "Annuler",
    options: [{ label: "2 équipes · 15 × 10", value: "duel" }, { label: "4 équipes · 15 × 15", value: "quad" }]
  });
  if (!kind) return;
  const name = await askInput({ title: "Comment s'appelle-t-il ?", placeholder: "Nouveau terrain", yes: "Créer", no: "Annuler" });
  if (name === null) return;
  const m = createBlankMap(freeMapName(name.trim() || "Nouveau terrain"), kind === "duel");
  addUserMap(m);
  enterEditorForMap(m.id);
}

async function editTerrain(id) {
  if (!await confirmDropGame()) return;
  if (isUserMap(id)) { enterEditorForMap(id); return; }
  const m = JSON.parse(JSON.stringify(GAME.maps[id]));
  m.id = "user-" + Date.now();
  const nom = m.name.charAt(0).toUpperCase() + m.name.slice(1);
  m.name = freeMapName("Ma version " + ({ map1: "de la Vallée", map2: "du Royaume", map4: "de l'Arène", "user-1790786227257": "de la Forêt" }[id] || "de " + nom));
  if (window.LuxBoard) m.monde = LuxBoard.nameOf(id);
  addUserMap(m);
  enterEditorForMap(m.id);
}

async function renameTerrain(id) {
  const m = GAME.maps[id];
  if (!m || !isUserMap(id)) return;
  const name = await askInput({ title: "Renommer le terrain", value: m.name, yes: "Renommer", no: "Annuler" });
  if (name === null || !name.trim()) return;
  m.name = name.trim();
  saveUserMap(id);
  renderBoard();
}

async function deleteTerrain(id) {
  const m = GAME.maps[id], used = canResumeGame() && state.mapName === id;
  if (!m || !await askConfirm({
    title: "Supprimer ce terrain ?", text: "« " + m.name + " » sera effacé pour toujours.",
    hint: used ? "La partie en cours se joue dessus : elle sera effacée aussi." : "", yes: "Supprimer", no: "Annuler", danger: true
  })) return;
  deleteUserMap(id);
  delete GAME.maps[id];
  if (GAME.activeMap === id || state.mapName === id) { setActiveMap("map1"); state = defaultState(); undoStack = []; save(); }
  renderMapGallery();
}

async function importMapJson() {
  const raw = await askInput({ long: true, title: "Importer un terrain", text: "Collez ici le texte copié avec « Exporter ».", yes: "Importer", no: "Annuler" });
  const text = (raw || "").trim();
  if (!text) return;
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    askInfo("Import impossible", "Ce texte n'est pas un terrain. Copiez-le de nouveau avec « Exporter », en entier.");
    return;
  }
  const isMap = (o) => o && typeof o === "object" && Array.isArray(o.tiles);
  const candidates = [];
  if (isMap(data)) candidates.push(data);
  else if (data && typeof data === "object") {
    Object.keys(data).forEach((k) => { if (isMap(data[k])) candidates.push(data[k]); });
  }
  if (!candidates.length) {
    askInfo("Import impossible", "Ce texte ne contient aucun terrain.");
    return;
  }
  let added = 0;
  candidates.forEach((m) => {
    let id = typeof m.id === "string" && m.id ? m.id : "user-" + Date.now();
    if (GAME.maps[id]) id = "user-" + Date.now() + "-" + Math.floor(Math.random() * 100000);
    const map = {
      id,
      name: freeMapName(String(m.name || "Terrain importé").slice(0, 40)),
      monde: m.monde,
      cols: m.cols || 15,
      rows: m.rows || 10,
      tiles: (m.tiles || []).map((r) => r.slice()),
      edgesWalls: (m.edgesWalls || []).slice(),
      fireCells: (m.fireCells || []).map((p) => p.slice()),
      healCells: (m.healCells || []).map((p) => p.slice()),
      speedCells: (m.speedCells || []).map((p) => p.slice()),
      voidCells: (m.voidCells || []).map((p) => p.slice()),
      startZones: m.startZones || makeDefaultZones(),
      objectives: m.objectives || { A: { x: 2, y: 4, hp: 20 }, B: { x: 12, y: 4, hp: 20 } }
    };
    ensureFourStartZones(map);
    addUserMap(map);
    added++;
  });
  renderMapGallery();
  askInfo(added > 1 ? added + " terrains importés" : "Terrain importé", "Vous le retrouvez dans « Mes créations ».");
}

function enterEditorForMap(id) {
  if (!GAME.maps[id]) return;
  setActiveMap(id);
  state = defaultState();
  state.mode = mapFitsMode(GAME.maps[id], "quad") ? "quad" : "classic";
  undoStack = [];
  editUndo.length = 0;
  save();
  editMode = true;
  hideHome();
  document.querySelector('[data-tab="board"]').click();
  renderBoard();
}
function leaveEditor() {
  editMode = false;
  renderBoard();
  document.querySelector('[data-tab="maps"]').click();
}

function renderMapGallery() { if (window.LuxCreations) LuxCreations.render(); }

/* Un terrain se partage en texte : l'un copie, l'autre colle dans « Importer ». */
function exportMapJson(id) {
  const m = GAME.maps[id];
  if (!m) return;
  const payload = {
    id: m.id || id,
    name: m.name,
    cols: m.cols,
    rows: m.rows,
    tiles: (m.tiles || []).map((r) => r.slice()),
    edgesWalls: (m.edgesWalls || []).slice(),
    fireCells: (m.fireCells || []).map((p) => p.slice()),
    healCells: (m.healCells || []).map((p) => p.slice()),
    speedCells: (m.speedCells || []).map((p) => p.slice()),
    voidCells: (m.voidCells || []).map((p) => p.slice()),
    startZones: m.startZones,
    objectives: m.objectives,
    monde: m.monde
  };
  const text = JSON.stringify(payload);
  const fallback = () => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
    } catch (e) {}
    ta.remove();
  };
  const done = () => askInfo("Terrain copié", "« " + m.name + " » est prêt à être collé dans un message. Celui qui le reçoit l'ajoute avec « Importer ».");
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done, () => {
      fallback();
      done();
    });
  } else {
    fallback();
    done();
  }
}

/* ================= Partie en ligne ================= */

/* Le serveur exécute ce même fichier et arbitre la partie (server/host.js). Ici,
   on envoie des intentions et on affiche l'état reçu : aucune règle n'est
   appliquée par le navigateur pendant une partie en ligne. */

const ONLINE_SESSION_KEY = "luxeriaOnlineSession";
let onlineRoom = null;           /* dernière description du salon */
let onlineToken = null;          /* secret qui permet de reprendre sa place */
let onlinePending = [];          /* messages à envoyer dès la connexion */
let onlineRetry = 0;
let onlineRetryTimer = null;
let onlineBeat = null;
let onlineLastSeen = 0;
let onlinePing = null;           /* aller-retour mesuré, en ms */
let onlineStarted = false;       /* une composition ou une partie est en cours */
let onlineGoal = null;           /* action demandée avant la connexion */
let onlineQueue = null;          /* recherche d'adversaire en cours */
let onlineClock = null;          /* horloge du serveur */
let onlineChoice = null;         /* équipe qui choisit un remplaçant ou une case */
let onlineSent = 0;              /* numéro de la dernière intention envoyée */
let onlineSelSent = 0;           /* idem, pour les choix de champion */
let onlineAckSeen = 0;
let onlineAskId = null;
let onlineSetupTimer = null;
let onlineLinkState = "off";     /* off, wait, on, lost */

const ONLINE_MODES = { classic: "Objectif", rampage: "Rampage", quad: "4 équipes" };

function lanLocalTeam() {
  return onlineTeam || "A";
}

function lanIsActingPlayer() {
  if (!lanMode) return true;
  const team = lanLocalTeam();
  if (state.phase === "placement") return !state.placement[team];
  return state.turn === team && !onlineChoice;
}

function onlinePlayer(team) {
  return (onlineRoom && onlineRoom.players.find((p) => p.team === team)) || null;
}

/* Qui joue cette équipe : le pseudo en ligne ; sur le même écran, l'hôte (le
   profil de l'appareil) puis « Invité » ; « Bot 7 » pour une IA. Un pseudo vient
   d'un autre joueur : passer par esc() avant tout innerHTML. */
function teamIdentity(team) {
  const look = (p) => ({ name: p.name || "Joueur", avatar: PROFILE_AVATARS.includes(p.avatar) ? p.avatar : PROFILE_AVATARS[0], frame: p.frame, back: p.back, title: p.title, star: p.star, bot: false });
  const bot = (n) => ({ name: n ? "Bot " + n : "Bot", avatar: null, bot: true, number: n || null });
  if (onlineMode) {
    const p = onlinePlayer(team);
    return p ? look(p) : bot(onlineRoom && (onlineRoom.botNumbers || {})[team]);
  }
  if (isAiTeam(team)) return storyOn() && (state.story.names || {})[team] ? { name: state.story.names[team], of: "des", avatar: null, bot: true, number: null } : bot(botNumbers[team]);
  const humans = activeTeams().filter((p) => !isAiTeam(p)), rank = humans.indexOf(team);
  if (rank === 0) return look(playerLook());
  return { name: humans.length > 2 ? "Invité " + rank : "Invité", avatar: null, bot: false };
}
function teamLabel(team) {
  return teamIdentity(team).name + " (" + team + ")";
}

/* ---------- Connexion : signal de vie et reprise automatique ---------- */

function onlineSend(obj) {
  if (onlineWs && onlineWs.readyState === 1) {
    try { onlineWs.send(JSON.stringify(obj)); return true; } catch (e) {}
  }
  return false;
}

function onlineHello() {
  let difficulty = "expert";
  try { difficulty = localStorage.getItem("luxeriaDifficulty") || "expert"; } catch (e) {}
  const hello = { profile: playerLook(), version: getGameVersion(), difficulty };
  if (versionUnlocked()) hello.versionCode = VERSION_CODE;
  return hello;
}

/* Envoie maintenant, ou dès que la connexion est établie. */
function onlineRequest(obj) {
  if (onlineSend(obj)) return;
  onlinePending = onlinePending.filter((m) => m.type !== obj.type);
  onlinePending.push(obj);
  onlineConnect();
}

function onlineConnect() {
  if (!location.host) { onlineStatus("Le jeu en ligne nécessite le site hébergé.", "bad"); return; }
  if (onlineWs && onlineWs.readyState <= 1) return;
  clearTimeout(onlineRetryTimer);
  let ws;
  try { ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host); }
  catch (e) { onlineDropped(null); return; }
  onlineWs = ws;
  onlineLink("wait");
  /* Un réseau qui avale la demande sans répondre ne doit pas bloquer l'écran. */
  const slow = setTimeout(() => { if (onlineWs === ws && ws.readyState === 0) { try { ws.close(); } catch (e) {} onlineDropped(ws); } }, 9000);
  ws.onopen = () => {
    clearTimeout(slow);
    if (onlineWs !== ws) return;
    onlineRetry = 0;
    onlineLastSeen = Date.now();
    onlineLink("on");
    if (onlineToken && onlineRoom) onlineSend(Object.assign({ type: "resume", code: onlineRoom.code, token: onlineToken }, onlineHello()));
    else if (!onlinePending.length) onlineSend(Object.assign({ type: "hello" }, onlineHello()));
    onlinePending.splice(0).forEach(onlineSend);
    clearInterval(onlineBeat);
    onlineBeat = setInterval(onlinePulse, 4000);
    onlinePulse();
  };
  ws.onmessage = (ev) => {
    if (onlineWs !== ws) return;
    onlineLastSeen = Date.now();
    let msg = null;
    try { msg = JSON.parse(ev.data); } catch (e) { return; }
    if (msg && typeof msg === "object") onlineOnMessage(msg);
  };
  ws.onclose = () => { clearTimeout(slow); onlineDropped(ws); };
  ws.onerror = () => {};
}

function onlinePulse() {
  const quiet = Date.now() - onlineLastSeen;
  if (quiet > 13000 && onlineWs) { const dead = onlineWs; try { dead.close(); } catch (e) {} onlineDropped(dead); return; }
  onlineSend({ type: "ping", t: Math.round(performance.now()) });
}

/* Connexion perdue : on réessaie seul, de plus en plus lentement. */
function onlineDropped(ws) {
  if (ws && onlineWs !== ws) return;
  onlineWs = null;
  onlinePing = null;
  clearInterval(onlineBeat);
  const dlg = document.getElementById("online-dialog");
  if (!onlineToken && !(dlg && dlg.open)) { onlineLink("off"); return; }
  onlineQueue = null;
  onlineRetry++;
  const wait = Math.min(8000, 400 * Math.pow(1.7, onlineRetry - 1)) + Math.random() * 300;
  onlineLink("lost");
  clearTimeout(onlineRetryTimer);
  onlineRetryTimer = setTimeout(onlineConnect, wait);
  onlineRenderLobby();
}

/* Retour d'un onglet endormi ou du réseau : on vérifie tout de suite. */
function onlineWake() {
  if (!onlineMode && !onlineToken) return;
  if (!onlineWs) { onlineRetry = 0; onlineConnect(); return; }
  if (Date.now() - onlineLastSeen > 6000) onlineLastSeen = Math.max(onlineLastSeen, Date.now() - 9500);
  onlinePulse();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) onlineWake(); });
window.addEventListener("online", onlineWake);
window.addEventListener("pagehide", () => onlineSend({ type: "bye" }));
window.addEventListener("offline", () => { if (onlineWs) { const w = onlineWs; try { w.close(); } catch (e) {} onlineDropped(w); } });

/* État de la liaison : pastille du salon, bandeau et interface de jeu. */
function onlineLink(how) {
  const pill = document.getElementById("online-link");
  if (pill) {
    pill.dataset.state = how === "on" ? (onlinePing > 300 ? "slow" : "on") : how;
    pill.textContent = how === "on" ? (onlinePing === null ? "Connecté" : "Connecté · " + onlinePing + " ms")
      : how === "wait" ? "Connexion…" : how === "lost" ? "Reconnexion…" : "Hors ligne";
  }
  const changed = onlineLinkState !== how;
  onlineLinkState = how;
  if (changed) onlineRenderLobby();
  document.dispatchEvent(new CustomEvent("luxeria:online"));
}

function onlineRemember() {
  const data = onlineToken && onlineRoom ? JSON.stringify({ code: onlineRoom.code, token: onlineToken, at: Date.now() }) : null;
  [sessionStorage, localStorage].forEach((s) => {
    try { if (data) s.setItem(ONLINE_SESSION_KEY, data); else s.removeItem(ONLINE_SESSION_KEY); } catch (e) {}
  });
}

/* ---------- Fenêtre du salon ---------- */

function onlineStatus(text, kind) {
  const el = document.getElementById("online-status");
  if (!el) return;
  el.textContent = text || "";
  el.dataset.kind = kind || "";
  clearTimeout(onlineStatusTimer);
  if (kind === "good") onlineStatusTimer = setTimeout(onlineRenderLobby, 2600);
}
let onlineStatusTimer = 0;

function onlineChosenMode() {
  const on = document.querySelector('#online-modes [aria-checked="true"]');
  return on ? on.dataset.mode : "classic";
}

function onlineSetMode(mode) {
  document.querySelectorAll("#online-modes [data-mode]").forEach((b) => {
    const on = b.dataset.mode === mode;
    b.setAttribute("aria-checked", String(on));
    b.tabIndex = on ? 0 : -1;
  });
}

function openOnlineLobby() {
  const dlg = document.getElementById("online-dialog");
  if (!dlg) return;
  if (!onlineRoom) onlineStatus("");
  if (!dlg.open) { dlg.showModal(); dlg.focus(); }      // rien n'est présélectionné à l'ouverture
  onlineRenderLobby();
  if (onlineWs && onlineWs.readyState === 1) onlineSend(Object.assign({ type: "hello" }, onlineHello()));
  else onlineConnect();
}

function onlineCloseLobby() {
  const dlg = document.getElementById("online-dialog");
  if (dlg && dlg.open) dlg.close();
}

function onlineAvatar(avatar) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  svg.setAttribute("viewBox", "0 0 68 68");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", "#avatar-" + (PROFILE_AVATARS.indexOf(avatar) >= 0 ? avatar : PROFILE_AVATARS[0]));
  svg.appendChild(use);
  return svg;
}

/* Sans la 3D du menu, l'image du champion prend sa place au-dessus de la bannière. */
function onlineFigure(id, team) {
  const img = document.createElement("img");
  img.className = "online-fig";
  img.alt = "";
  img.loading = "lazy";
  img.src = "figurines/" + id + ({ A: "-or", B: "-violet", C: "-vert", D: "-bleu" }[team] || "") + ".webp";
  return img;
}

function onlineSeat(team) {
  const p = onlinePlayer(team), bot = onlineRoom.bots.indexOf(team) >= 0;
  const li = document.createElement("li");
  li.style.setProperty("--team", TEAM_COLORS[team]);
  li.dataset.state = p ? p.status : bot ? "bot" : "free";
  const gem = document.createElement("i");
  gem.dataset.p = gem.textContent = team;
  gem.setAttribute("aria-label", "Équipe " + team);
  const pic = document.createElement("span");
  pic.className = "seat-pic";
  if (p) pic.appendChild(onlineAvatar(p.avatar)); else pic.textContent = bot ? teamIdentity(team).number || "?" : "?";
  const text = document.createElement("span");
  const name = document.createElement("b");
  name.textContent = p ? p.name || "Joueur" : bot ? teamIdentity(team).name : "Place libre";
  const sub = document.createElement("small");
  const bits = ["Équipe " + team];
  if (team === onlineTeam) bits.push("vous");
  if (p && team === onlineRoom.leader) bits.push("hôte");
  if (p && p.status === "off") bits.push("reconnexion…");
  sub.textContent = bits.join(" · ");
  if (p && window.LuxBanner) {
    li.className = "has-banner";
    li.innerHTML = LuxBanner.html(teamIdentity(team), bits.slice(1).join(" · "));
    li.prepend(gem);
    if (p.star && charById(p.star)) li.prepend(onlineFigure(p.star, team));
    return li;
  }
  text.append(name, sub);
  li.append(gem, pic, text);
  if (bot) sub.textContent = "Ordinateur";
  if (!p && !bot) {                     // une place libre invite : la toucher envoie le lien
    const ask = document.createElement("button");
    ask.type = "button";
    ask.setAttribute("aria-label", "Équipe " + team + " : inviter un ami");
    ask.addEventListener("click", () => document.getElementById("online-share").click());
    pic.textContent = "+";
    sub.textContent = "Inviter un ami";
    li.append(ask);
  }
  return li;
}

function onlineRenderLobby() {
  const dlg = document.getElementById("online-dialog");
  if (!dlg) return;
  const el = (id) => document.getElementById(id);
  const view = onlineRoom ? "room" : onlineQueue ? "queue" : "home";
  ["home", "queue", "room"].forEach((v) => { el("online-" + v).hidden = v !== view; });
  dlg.dataset.view = view;
  document.dispatchEvent(new CustomEvent("luxeria:lobby"));
  if (view !== "room" && window.LuxBanner) {
    const me = playerLook();
    el("online-me").innerHTML = LuxBanner.html(me, view === "queue" ? "Prêt à jouer" : "");
    if (me.star) el("online-me").prepend(onlineFigure(me.star));
  }
  el("online-back").textContent = view === "room" ? "Quitter" : view === "queue" ? "Arrêter la recherche" : "Fermer";
  const ready = onlineLinkState === "on";
  ["online-quick", "online-create", "online-join"].forEach((id) => { el(id).disabled = !ready; });
  if (view === "queue") {
    el("online-queue-count").textContent = onlineQueue.need > 2
      ? onlineQueue.found + (onlineQueue.found > 1 ? " joueurs" : " joueur") + " sur " + onlineQueue.need : "Recherche d'un adversaire";
  }
  if (view !== "room") return;
  const lead = onlineRoom.leader === onlineTeam;
  el("online-room-code").textContent = onlineRoom.code;
  el("online-room-title").textContent = ONLINE_MODES[onlineRoom.mode] + " · " + onlineRoom.size + " joueurs";
  const list = el("online-seats");
  list.replaceChildren(...TEAMS.slice(0, onlineRoom.size).map(onlineSeat));
  const missing = onlineRoom.size - onlineRoom.players.length - onlineRoom.bots.length;
  el("online-options").hidden = !lead;
  el("online-open").checked = !!onlineRoom.open;
  el("online-bots").checked = onlineRoom.bots.length > 0;
  el("online-bots").parentElement.hidden = onlineRoom.players.length >= onlineRoom.size;
  el("online-start").hidden = !lead;
  el("online-start").disabled = missing > 0 || !ready;
  const map = el("online-map");
  if (lead && map.dataset.mode !== onlineRoom.mode) {
    map.dataset.mode = onlineRoom.mode;
    map.replaceChildren(...[["", "Au hasard"]].concat(mapIdsForMode(onlineRoom.mode).map((id) => [id, GAME.maps[id].name])).map(([v, t]) => new Option(t, v)));
  }
  if (!ready) { onlineStatus("Connexion perdue, on vous reconnecte…", "bad"); return; }
  /* L'hôte lit tout sur les bannières ; l'invité, lui, attend quelqu'un. */
  onlineStatus(lead ? "" : missing > 0 ? "En attente d'autres joueurs…" : teamIdentity(onlineRoom.leader).name + " va lancer la partie…");
}

function onlineRenderRooms(rooms) {
  const box = document.getElementById("online-rooms");
  if (!box) return;
  box.replaceChildren(...(rooms || []).map((r) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "online-room-item";
    const text = document.createElement("span");
    const name = document.createElement("b"), sub = document.createElement("small");
    name.textContent = r.host;
    sub.textContent = (ONLINE_MODES[r.mode] || "") + " · " + r.count + "/" + r.size;
    text.append(name, sub);
    b.append(onlineAvatar(r.avatar), text);
    b.addEventListener("click", () => onlineJoin(r.code));
    return b;
  }));
  box.parentElement.hidden = !(rooms || []).length;
}

function onlineCreate() {
  onlineRequest(Object.assign({ type: "create", mode: onlineChosenMode(), open: false }, onlineHello()));
}

function onlineJoin(asked) {
  const input = document.getElementById("online-code");
  const code = String(typeof asked === "string" ? asked : input.value).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== 5) { onlineStatus("Un code de salon contient 5 caractères.", "bad"); input.focus(); return; }
  input.value = code;
  onlineStatus("Entrée dans le salon " + code + "…");
  onlineRequest(Object.assign({ type: "join", code }, onlineHello()));
}

function onlineQuick() {
  onlineQueue = { found: 1, need: onlineChosenMode() === "quad" ? 4 : 2, since: Date.now() };
  onlineRequest(Object.assign({ type: "quick", mode: onlineChosenMode() }, onlineHello()));
  onlineStatus("");
  onlineRenderLobby();
}

function onlineStart() {
  if (!onlineRoom || onlineRoom.leader !== onlineTeam) return;
  const id = document.getElementById("online-map").value;
  onlineSend({
    type: "start", mapName: id, map: id && isUserMap(id) ? mapSnapshot(GAME.maps[id]) : null,
    method: document.getElementById("online-method").value, bots: onlineRoom.bots
  });
}

function onlineLinkUrl() {
  return location.origin + location.pathname.replace(/index\.html$/, "") + "?salon=" + onlineRoom.code;
}

function onlineCopy(text, done) {
  const old = () => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;left:-9999px";
    document.getElementById("online-dialog").appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) {}
    ta.remove();
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(old); else old();
  onlineStatus(done, "good");
}

/* ---------- Entrée, sortie, reprise ---------- */

function onlineOnRoom(msg) {
  const before = onlineRoom;
  onlineRoom = msg;
  if (msg.you) {
    onlineTeam = msg.you;
    onlineToken = msg.token;
    onlineQueue = null;
    onlineMode = true;
    lanMode = true;
    lanRole = "client";
    setAiTeams([]);
    onlineAckSeen = onlineSent;
    onlineRemember();
    if (msg.fresh) onlineStarted = false;
  }
  if (before && before.code === msg.code) onlineTellPresence(before, msg);
  onlineRenderLobby();
  onlineRenderWin();
  document.dispatchEvent(new CustomEvent("luxeria:online"));
  if (onBoardTab()) document.dispatchEvent(new CustomEvent("luxeria:state"));
}

/* Arrivées et départs : dits une fois, sans interrompre la partie. */
function onlineTellPresence(a, b) {
  if (!onlineStarted) return;
  b.players.forEach((p) => {
    const old = a.players.find((q) => q.team === p.team);
    if (!old || p.team === onlineTeam || old.status === p.status) return;
    const name = p.name || "Équipe " + p.team;
    if (p.status === "off") onlineSay(name + " a perdu la connexion. Sa place est gardée.");
    else if (p.status === "on") onlineSay(name + " est de retour.");
    else onlineSay(name + (p.status === "left" ? " a quitté la partie" : " ne revient pas") + " : l'ordinateur prend son équipe.");
  });
}

function onlineSay(text) {
  if (window.LuxHud && onBoardTab()) LuxHud.toast(text); else onlineShowWaiting(text, 0, 4000);
}

/* Ferme tout ce qui appartient à la partie en ligne, côté navigateur. */
function onlineReset() {
  if (window.LuxVersus) LuxVersus.close();
  onlineMode = false;
  lanMode = false;
  lanRole = null;
  onlineSetupPhase = false;
  onlineStarted = false;
  onlineRoom = null;
  onlineToken = null;
  onlineTeam = null;
  onlineQueue = null;
  onlineClock = null;
  onlineChoice = null;
  pendingDeathTile = null;
  pendingAbility = null;
  pendingSpawn = null;
  selectedTokenId = null;
  buildMode = null;
  setAiTeams([]);
  onlineCloseAsk();
  onlineHideWaiting();
  onlineRemember();
  if (onlineSavedRoster) { GAME.characters = onlineSavedRoster; onlineSavedRoster = null; }
  const starter = document.getElementById("starter-dialog");
  if (starter && starter.open) starter.close();
  renderBuild();                  // referme l'écran de draft
  stopTurnTimer();
}
let onlineSavedRoster = null;

/* Quitte le salon ou la partie, puis retrouve la partie locale sauvegardée. */
function onlineLeave() {
  const played = onlineStarted;
  onlineSend({ type: "leave" });
  onlineReset();
  if (played) {
    careerLeave();
    state = load();
    if (state.mapName && GAME.maps[state.mapName]) setActiveMap(state.mapName);
    undoStack = [];
    if (window.LuxVictory) LuxVictory.close();
    renderDecks();
    renderBoard();
    showHome();
  }
  onlineRenderLobby();
}

/* Accueil, bouton retour… : on ne quitte jamais une partie en ligne par erreur. */
function onlineAskLeave() {
  if (state.winner || !onlineStarted) { onlineLeave(); return; }
  askChoicePrompt({
    title: "Quitter la partie en ligne ?",
    text: "L'ordinateur jouera votre équipe à votre place. Vous ne pourrez pas revenir.",
    cancel: "Continuer à jouer",
    options: [{ label: "Quitter la partie", value: "leave", danger: true }]
  }).then((v) => { if (v === "leave" && onlineMode) onlineLeave(); });
}
document.getElementById("nav-home").addEventListener("click", (e) => {
  if (!onlineMode) return;
  e.stopImmediatePropagation();
  onlineAskLeave();
}, true);

/* La partie n'existe plus côté serveur (redémarrage, trop longue absence). */
function onlineLost(text) {
  const played = onlineStarted;
  onlineToken = null;
  if (played) onlineLeave(); else { onlineReset(); onlineRenderLobby(); }
  onlineStatus(text, "bad");
  if (played) askChoicePrompt({ title: "Partie interrompue", text, cancel: "Retour au menu", options: [] });
}

/* ---------- Composition des équipes ---------- */

/* Petit bandeau d'attente, avec le temps restant quand il y en a un. */
function onlineShowWaiting(text, seconds, hideAfter) {
  const el = document.getElementById("online-toast");
  if (!el) return;
  clearInterval(onlineSetupTimer);
  const until = Date.now() + (seconds || 0) * 1000;
  const draw = () => {
    const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
    el.textContent = seconds ? text + " · " + left + " s" : text;
    document.getElementById("starter-time").textContent = seconds ? left + " s" : "";   /* la fenêtre et la draft couvrent le bandeau */
    const draftTime = document.getElementById("draft-time");
    if (draftTime) { draftTime.textContent = seconds ? left + " s" : ""; draftTime.classList.toggle("urgent", !!seconds && left <= 10); }
    el.classList.toggle("urgent", !!seconds && left <= 10);
  };
  draw();
  if (seconds) onlineSetupTimer = setInterval(draw, 500);
  el.classList.add("show");
  if (hideAfter) onlineSetupTimer = setTimeout(onlineHideWaiting, hideAfter);
}

function onlineHideWaiting() {
  clearInterval(onlineSetupTimer);
  const el = document.getElementById("online-toast");
  if (el) el.classList.remove("show", "urgent");
  ["starter-time", "draft-time"].forEach((id) => { const e = document.getElementById(id); if (e) e.textContent = ""; });
}

/* Le clic sur l'onglet monte aussi la vue 3D : au lancement, il est obligatoire. */
function onlineOpenTab(name, force) {
  const shown = !isOnHome() && document.getElementById("tab-" + name).classList.contains("active");
  hideHome();
  const tab = document.querySelector('[data-tab="' + name + '"]');
  if (tab && (force || !shown)) tab.click();
}

/* La version du créateur du salon fixe les champions disponibles pour tous. */
function onlineUseRoster(version) {
  if (!onlineSavedRoster) onlineSavedRoster = GAME.characters;
  const ids = VERSION_CHAMPIONS[version] || VERSION_V01_CHAMPIONS;
  const byId = new Map(GAME.allCharacters.map((c) => [c.id, c]));
  GAME.characters = ids.map((id) => byId.get(id)).filter(Boolean);
}

function onlineOnSetup(msg) {
  onlineCloseLobby();
  onlineCloseAsk();
  onlineStarted = true;
  onlineSetupPhase = true;
  onlineClock = null;
  onlineChoice = null;
  onlineUseRoster(msg.version);
  if (msg.map) GAME.maps[msg.mapName] = msg.map;
  setActiveMap(msg.mapName);
  state = defaultState();
  state.mode = msg.mode;
  state.decks = teamMap([]);
  state.starters = teamMap([]);
  undoStack = [];
  selectedTokenId = null;
  pendingAbility = pendingSpawn = pendingReplaceChoice = pendingDeathTile = null; replaceQueue = [];
  if (window.LuxVictory) LuxVictory.close();
  if (msg.method === "random") { onlineShowWaiting("Tirage des équipes…"); return; }
  buildMode = { player: msg.method === "draft" ? "A" : lanLocalTeam(), draft: msg.method === "draft" };
  onlineOpenTab("library");
  renderBuild();
}

function onlineOnDraft(msg) {
  TEAMS.forEach((p) => { state.decks[p] = ((msg.decks && msg.decks[p]) || []).slice(); });
  buildMode = msg.done ? null : { player: msg.turn, draft: true };
  renderBuild();
  if (msg.done) onlineShowWaiting("Équipes complètes…");
  else onlineShowWaiting(msg.turn === lanLocalTeam() ? "À vous de choisir un champion" : "Au tour de " + teamLabel(msg.turn), msg.left);
}

function onlineOnSetupWait(msg) {
  const mine = msg.teams.indexOf(lanLocalTeam()) >= 0;
  if (Array.isArray(msg.deck)) state.decks[lanLocalTeam()] = msg.deck.slice();
  /* équipe validée : l'écran reste ouvert, verrouillé, et dit qui choisit encore */
  if (msg.phase === "free" && buildMode) { buildMode.sent = !mine; buildMode.waiting = msg.teams.slice(); renderBuild(); }
  if (msg.phase === "free" && mine) onlineShowWaiting("Choisissez vos " + teamSizeTarget() + " champions", msg.left);
  else if (msg.phase === "starters" && mine) onlineShowWaiting("Choisissez vos 3 titulaires", msg.left);
  else if (msg.teams.length) {
    if (starterDialog.open) onlineStartersSent("En attente de " + msg.teams.map(teamLabel).join(", ") + "…");
    onlineShowWaiting("En attente de " + msg.teams.map(teamLabel).join(", "), msg.left);
  }
}

function onlineLocalBuildDone() {
  onlineSend({ type: "deck", deck: state.decks[lanLocalTeam()].slice() });
  buildMode.sent = true;
  renderBuild();
}

function onlineOnStarters(msg) {
  TEAMS.forEach((p) => { state.decks[p] = ((msg.decks && msg.decks[p]) || []).slice(); });
  buildMode = null;
  renderBuild();
  const team = lanLocalTeam();
  showStarterTeams([team], "Valider mes titulaires");
  presetStarters(team);
  document.getElementById("starter-confirm").onclick = () => {
    const picks = starterPicks(team);
    if (picks.length !== 3) return;
    onlineSend({ type: "starters", starters: picks });
    onlineStartersSent("Titulaires validés…");
  };
  onlineShowWaiting("Choisissez vos 3 titulaires", msg.left);
  if (!starterDialog.open) starterDialog.showModal();
  renderBuild();
}

/* Choix envoyé : la fenêtre reste affichée, verrouillée, jusqu'au début. */
function onlineStartersSent(txt) {
  starterDialog.classList.add("sent");
  starterDialog.querySelectorAll(".starter-chip").forEach((chip) => { chip.disabled = true; });
  const ok = document.getElementById("starter-confirm");
  ok.disabled = true;
  ok.textContent = txt;
}

/* Le serveur montre le versus à tous, puis attend les joueurs présents. */
function onlineOnVersus(msg) {
  if (LuxVersus.open) { LuxVersus.update(msg.ready, msg.left); return; }
  TEAMS.forEach((p) => {
    state.decks[p] = ((msg.decks && msg.decks[p]) || []).slice();
    state.starters[p] = ((msg.starters && msg.starters[p]) || []).slice();
  });
  buildMode = null;
  if (starterDialog.open) starterDialog.close();
  onlineHideWaiting();
  renderBuild();
  LuxVersus.show({ teams: versusTeams(), map: msg.mapName, mode: currentMode(), ready: msg.ready, left: msg.left, onReady: () => onlineSend({ type: "ready" }), onQuit: quitVersus });
}

function onlineOnStart(msg) {
  LuxVersus.leave();
  onlineCloseLobby();
  onlineSetupPhase = false;
  onlineStarted = true;
  buildMode = null;
  if (msg.map) GAME.maps[msg.mapName] = msg.map;
  if (GAME.activeMap !== msg.mapName) setActiveMap(msg.mapName);
  gameStatsFinalized = false;
  if (!msg.resumed) careerStart();      // une reprise n'est pas une nouvelle partie
  const dlg = document.getElementById("starter-dialog");
  if (dlg && dlg.open) dlg.close();
  onlineHideWaiting();
  renderBuild();
  onlineOpenTab("board", true);
}

/* ---------- La partie : état reçu, intentions envoyées ---------- */

function mapSnapshot(m) {
  if (!m) return null;
  return {
    id: m.id, name: m.name, cols: m.cols, rows: m.rows, tiles: m.tiles, edgesWalls: m.edgesWalls || [],
    fireCells: m.fireCells || [], healCells: m.healCells || [], speedCells: m.speedCells || [], voidCells: m.voidCells || [],
    startZones: m.startZones, objectives: m.objectives, monde: m.monde
  };
}

/* Zones d'un champion choisi, recalculées avec les règles du jeu. */
function lanApplySelection(id) {
  selectedTokenId = null;
  reachable = [];
  attackCells = [];
  const tok = id ? tokenById(id) : null;
  if (!tok || tok.dead) return;
  selectedTokenId = id;
  if (isTurnOf(tok.player)) {
    const blocked = championAlreadyActed(tok);
    const spent = tok.hasAttacked || tok.abilityUsed;
    const frozen = state.guardZones.some((z) => Math.abs(z.x - tok.x) <= 1 && Math.abs(z.y - tok.y) <= 1);
    reachable = frozen || tok.abilityUsed || blocked ? [] : reachableFrom(tok.x, tok.y, movementBudget(tok), tok.player);
    attackCells = spent || blocked ? [] : attackCellsOf(tok);
  }
}

function onlineOnState(msg) {
  /* Les animations partent de l'état précédent, comme en local. */
  (msg.anims || []).forEach((d) => { if (d && typeof d.kind === "string") luxAnim(d.kind, d); });
  const keep = selectedTokenId, wasMine = state.turn === onlineTeam && state.phase === "playing";
  const ack = (msg.ack && msg.ack[onlineTeam]) || 0;
  onlineAckSeen = Math.max(onlineAckSeen, ack);
  if (GAME.activeMap !== msg.state.mapName && GAME.maps[msg.state.mapName]) setActiveMap(msg.state.mapName);
  state = msg.state;
  pendingAbility = msg.pend || null;
  pendingSpawn = msg.spawn || null;
  pendingDeathTile = msg.grave || null;
  onlineChoice = msg.choice || null;
  /* Un choix de champion fait à l'instant n'est pas effacé par un état plus ancien. */
  lanApplySelection(ack < onlineSelSent && state.turn === onlineTeam ? keep : msg.sel);
  onlineClock = msg.clock ? Object.assign({ until: performance.now() + msg.clock.left }, msg.clock) : null;
  if (state.winner && msg.stats) onlineKeepStats(msg.stats);
  if (state.turn === onlineTeam && state.phase === "playing" && !wasMine) onlineOpenTab("board");
  renderBoard();
  onlineRenderWin();
  startTurnTimer();
}

function onlineKeepStats(stats) {
  if (gameStatsFinalized) return;
  gameStatsFinalized = true;
  saveGameStats(Object.assign(emptyGameStats(), { lastWinner: state.winner, lastGame: stats, attacks: stats.attacks, heals: stats.heals, abilities: stats.abilities, turns: stats.turns }));
  careerFinish(stats);
  renderHomeStats();
}

/* Envoie une intention. Le jeu réagit tout de suite à l'écran (luxeria:sent) ;
   seul le serveur décide du résultat. */
function onlineAct(action) {
  action.n = ++onlineSent;
  if (onlineSend({ type: "action", action })) document.dispatchEvent(new CustomEvent("luxeria:sent", { detail: action }));
  else if (window.LuxHud) LuxHud.toast("Reconnexion en cours : votre action n'est pas partie.", "warn");
}
function onlineWaiting() { return onlineMode && onlineAckSeen < onlineSent; }

/* En ligne, chaque commande du moteur devient une intention. */
function onlineRelay(name, toAction) {
  const orig = window[name];
  window[name] = function (...args) {
    if (!lanMode || lanApplying) return orig.apply(this, args);
    const action = toAction(...args);
    if (action) onlineAct(action);
  };
}
onlineRelay("cellClick", (x, y) => ({ kind: "cell", x, y }));
onlineRelay("attackAt", (x, y) => ({ kind: "attack", x, y }));
onlineRelay("useAbility", (id) => ({ kind: "ability", id }));
onlineRelay("swapChampion", (player, id, idx) => ({ kind: "swap", id, idx }));
onlineRelay("fieldFromReserve", (player, entry) => ({ kind: "field", idx: state.reserve[player].indexOf(entry) }));
onlineRelay("endPlayerTurn", () => ({ kind: "end" }));
onlineRelay("changeHP", () => null);
onlineRelay("resolvePendingOnCell", () => null);
onlineRelay("handleTokenClick", (t) => {
  if (!t || state.turn !== onlineTeam) return null;
  /* Choisir un de ses champions ne dépend de personne : affiché sans attendre. */
  if (t.player === onlineTeam && !pendingAbility && !pendingSpawn && state.phase === "playing" && !(t.stunned > 0)) {
    lanApplySelection(selectedTokenId === t.id ? null : t.id);
    onlineSelSent = onlineSent + 1;
    renderBoard();
  }
  return { kind: "token", id: t.id };
});

/* ---------- Questions du serveur (réserve, KOGA, CALIX, MOM'S) ---------- */

function onlineOnAsk(msg) {
  const d = msg.desc || {};
  onlineCloseAsk();
  onlineAskId = msg.id;
  const reply = (v) => {
    if (onlineAskId !== msg.id) return;
    onlineAskId = null;
    onlineSend({ type: "answer", id: msg.id, value: v === undefined ? null : v });
  };
  if (d.kind === "choice") askChoicePrompt(d.opts || {}).then(reply);
  else if (d.kind === "calix") openCalixTypeDialog(d.tokenId, d.avail || []).then(reply);
}

function onlineCloseAsk() {
  if (!onlineAskId) return;
  onlineAskId = null;
  closeAsk(null);
}

/* ---------- Fin de partie et revanche ---------- */

function onlineRenderWin() {
  const btn = document.getElementById("win-rematch"), info = document.getElementById("win-players");
  if (!btn) return;
  if (playerOut()) {
    btn.hidden = btn.disabled = false; btn.textContent = "Regarder la suite"; info.hidden = true;
    document.getElementById("win-close").textContent = "Quitter";
    return;
  }
  const on = onlineMode && !!state.winner && !!onlineRoom;
  btn.hidden = !state.winner || (onlineMode && !on) || storyOn();   // l'histoire enchaîne par « win-close »
  info.hidden = !on;
  if (!on) { btn.disabled = false; btn.textContent = "Rejouer"; return; }
  const votes = onlineRoom.rematch || [], here = onlineRoom.players.filter((p) => p.status === "on" || p.status === "off");
  const asked = votes.indexOf(onlineTeam) >= 0;
  btn.disabled = asked;
  btn.textContent = asked ? "Revanche demandée" : "Revanche";
  const others = here.filter((p) => p.team !== onlineTeam);
  const want = others.filter((p) => votes.indexOf(p.team) >= 0).map((p) => p.name || "Équipe " + p.team);
  info.textContent = !others.length ? "Votre adversaire est parti : la revanche se jouera contre un bot."
    : want.length ? want.join(", ") + (want.length > 1 ? " veulent" : " veut") + " une revanche !"
    : asked ? "En attente de " + others.map((p) => p.name || "Équipe " + p.team).join(", ") + "…" : "";
}
document.getElementById("win-rematch").addEventListener("click", () => {
  if (playerOut()) { watchOn(); return; }
  if (onlineMode) { onlineSend({ type: "rematch" }); return; }
  /* Hors ligne : mêmes équipes, même terrain, on repart au placement. */
  if (!state.winner) return;
  undoStack = [];
  busy = false;
  presentMatch();
});
document.getElementById("win-close").addEventListener("click", (e) => {
  if (!onlineMode) return;
  e.stopImmediatePropagation();
  onlineLeave();
}, true);

/* ---------- Messages du serveur ---------- */

function onlineOnMessage(msg) {
  switch (msg.type) {
    case "alive": onlinePulse(); return;      /* le serveur vérifie qu'on est là (onglet caché : les minuteries dorment, pas les messages) */
    case "pong":
      onlinePing = Math.max(1, Math.round(performance.now()) - msg.t);
      onlineLink("on");
      return;
    case "rooms": onlineRenderRooms(msg.list); return;
    case "room": onlineOnRoom(msg); return;
    case "queue":
      if (msg.off) onlineQueue = null; else if (onlineQueue) Object.assign(onlineQueue, { found: msg.found, need: msg.need });
      onlineRenderLobby();
      return;
    case "room-error":
      onlineQueue = null;
      onlineRenderLobby();
      onlineStatus(msg.message || "Impossible de rejoindre ce salon.", "bad");
      return;
    case "session": onlineOfferResume(msg); return;
    case "session-lost": onlineLost("Ce salon n'existe plus : il a été fermé ou le serveur a redémarré."); return;
    case "replaced": onlineToken = null; onlineLost("Cette partie a été ouverte dans une autre fenêtre."); return;
    case "left": return;
  }
  if (!onlineMode) return;
  switch (msg.type) {
    case "setup": onlineOnSetup(msg); return;
    case "draft-state": onlineOnDraft(msg); return;
    case "setup-wait": onlineOnSetupWait(msg); return;
    case "starters-request": onlineOnStarters(msg); return;
    case "versus": onlineOnVersus(msg); return;
    case "start": onlineOnStart(msg); return;
    case "state": onlineOnState(msg); return;
    case "ask": onlineOnAsk(msg); return;
    case "ask-done": if (onlineAskId === msg.id) onlineCloseAsk(); return;
    case "notice": alert(String(msg.text || "").slice(0, 300)); return;
  }
}


/* ---------- Boutons du salon ---------- */

(function initOnline() {
  const on = (id, fn) => { const e = document.getElementById(id); if (e) e.addEventListener("click", fn); };
  on("home-online", openOnlineLobby);
  on("online-create", onlineCreate);
  on("online-join", () => onlineJoin());
  on("online-quick", onlineQuick);
  on("online-start", onlineStart);
  on("online-copy", () => onlineCopy(onlineRoom.code, "Code copié : " + onlineRoom.code));
  on("online-share", () => {
    const url = onlineLinkUrl();
    if (navigator.share && matchMedia("(pointer: coarse)").matches) navigator.share({ title: "Luxeria", text: "Rejoins ma partie de Luxeria : code " + onlineRoom.code, url }).catch(() => {});
    else onlineCopy(url, "Lien copié : envoyez-le à votre ami.");
  });
  const back = () => {
    if (onlineRoom) onlineLeave();
    else if (onlineQueue) { onlineSend({ type: "unqueue" }); onlineQueue = null; onlineRenderLobby(); }
    else { onlineCloseLobby(); showHome(); }
  };
  on("online-back", back);
  const dlg = document.getElementById("online-dialog");
  if (dlg) dlg.addEventListener("cancel", (e) => { e.preventDefault(); back(); });
  const code = document.getElementById("online-code");
  if (code) code.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); onlineJoin(); } });
  const modes = Array.from(document.querySelectorAll("#online-modes [data-mode]"));
  modes.forEach((b, i) => {
    b.addEventListener("click", () => onlineSetMode(b.dataset.mode));
    b.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const next = modes[(i + d + modes.length) % modes.length];
      onlineSetMode(next.dataset.mode);
      next.focus();
    });
  });
  const flip = (id, type) => { const e = document.getElementById(id); if (e) e.addEventListener("change", () => onlineSend({ type, on: e.checked })); };
  flip("online-open", "open");
  flip("online-bots", "bots");
  /* La liste des salons et la durée de recherche restent à jour, fenêtre ouverte. */
  setInterval(() => {
    if (!dlg || !dlg.open) return;
    if (onlineQueue) {
      const s = Math.floor((Date.now() - onlineQueue.since) / 1000);
      document.getElementById("online-queue-time").textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
      document.getElementById("online-queue-tip").hidden = s < 20;
    } else if (!onlineRoom && Date.now() % 4000 < 1000) onlineSend({ type: "rooms" });
  }, 1000);
})();

/* ---------- Au chargement : lien d'invitation ou partie à reprendre ---------- */

function onlineOfferResume(msg) {
  const saved = onlineGoal;
  onlineGoal = null;
  if (!msg.alive) { onlineToken = null; onlineRemember(); return; }
  const go = () => { onlineRoom = { code: saved.code, players: [], bots: [], mode: msg.mode, size: 2, leader: "" }; onlineToken = saved.token; onlineSend(Object.assign({ type: "resume", code: saved.code, token: saved.token }, onlineHello())); };
  if (saved.same) { go(); return; }
  askChoicePrompt({
    title: "Partie en cours", text: "Votre partie en ligne (" + (ONLINE_MODES[msg.mode] || "") + ", salon " + msg.code + ") vous attend.",
    cancel: "Abandonner", options: [{ label: "Reprendre la partie", value: 1, main: true }]
  }).then((v) => { if (v) go(); else { onlineRemember(); } });
}

function onlineBoot() {
  if (!location.host) return;
  const code = (new URLSearchParams(location.search).get("salon") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
  let saved = null, same = true;
  try { saved = JSON.parse(sessionStorage.getItem(ONLINE_SESSION_KEY)); } catch (e) {}
  if (!saved) { same = false; try { saved = JSON.parse(localStorage.getItem(ONLINE_SESSION_KEY)); } catch (e) {} }
  if (code) { try { history.replaceState(null, "", location.pathname); } catch (e) {} }
  if (saved && saved.token && Date.now() - saved.at < 3 * 3600e3 && (!code || code === saved.code)) {
    onlineGoal = { code: saved.code, token: saved.token, same };
    onlineRequest({ type: "check", code: saved.code, token: saved.token });
  } else if (code.length === 5) {
    openOnlineLobby();
    onlineJoin(code);
  }
}
if (document.readyState === "complete") onlineBoot(); else window.addEventListener("load", onlineBoot);

/* ================= fin Partie en ligne ================= */


renderBoard();


/* ============================ MODE IA ============================ */

/* L'ordinateur contrôle l'équipe B. Il n'a aucun accès caché et n'agit QUE par
   les mêmes fonctions que le joueur (moveToken / attackAt / useAbility /
   commitSpawnPlacement), donc les mêmes règles de validation s'appliquent. Son
   « cerveau » (évaluation heuristique + lookahead) ne voit que l'information
   publiquement affichée : positions, PV, cooldowns, objectifs. */

const AI_DIFF = {
  /* Le niveau « confirme » a son propre jugement (aiBestPlan). « facile » : dernière leçon seulement. */
  facile:        { noise: 3.2, maxMoves: 6,  abilityChance: 0.3,  aggro: 0.55 },
  intermediaire: { noise: 0.7, maxMoves: 12, abilityChance: 0.85, aggro: 0.85, hurt: 3, guard: 2.5, group: 0.7 }
};

const AI_PASSIVE = ["koga", "xixz"]; // passifs : aucune capacité manuelle

function aiStrong() { return aiDifficulty === "confirme" || aiDifficulty === "extreme"; }

function teamsForMode(s) { return s && s.mode === "quad" ? TEAMS : ["A", "B"]; }

/* Adversaire « principal » de l'IA : en 1v1 c'est l'autre équipe, en 4J
   le premier adversaire encore en vie (les autres restent des ennemis). */
function aiOther(p) {
  const others = activeTeams().filter((t) => t !== p);
  const alive = others.filter((t) => (state.tokens || []).some((tk) => !tk.dead && tk.player === t));
  if (!alive.length) return others[0] || (p === "A" ? "B" : "A");
  if (state.mode !== "quad") return alive[0];
  /* En 4J, viser l'équipe la plus proche évite que trois camps s'acharnent
     toujours sur A (premier de la liste) : la menace réelle est le voisin. */
  const mine = (state.tokens || []).filter((t) => !t.dead && t.player === p);
  let cx = 0, cy = 0;
  if (mine.length) {
    mine.forEach((t) => { cx += t.x; cy += t.y; });
    cx /= mine.length; cy /= mine.length;
  }
  let best = alive[0], bestD = Infinity;
  for (const t of alive) {
    let d = Infinity;
    (state.tokens || []).forEach((tk) => {
      if (!tk.dead && tk.player === t) d = Math.min(d, distanceCheb(cx, cy, tk.x, tk.y));
    });
    if (d < bestD) { bestD = d; best = t; }
  }
  return best;
}

/* Un joueur pose son remplaçant : l'ordinateur l'attend, même pendant son tour. */
function humanReplacing() {
  return !!pendingSpawn && pendingSpawn.mode === "replace" && !isAiTeam(pendingSpawn.player);
}

/* Le joueur de cet écran peut-il poser un champion maintenant ? Seule réponse valable
   pour l'interface : pendant le tour d'un ordinateur, celui-ci attend ce clic. */
function canPlaceSpawn() {
  if (!pendingSpawn || busy || state.winner) return false;
  if (lanMode && pendingSpawn.player !== lanLocalTeam()) return false;
  return humanReplacing() || !aiBlocksInput();
}

/* Verrou : l'humain ne pilote rien pendant qu'un tour / placement IA. */
function aiBlocksInput() {
  return aiMode && !state.winner &&
    (aiRunning || (state.phase === "placement" && isAiTeam(state.placingPlayer)) ||
      (state.phase === "playing" && isAiTeam(state.turn)));
}

/* ---------- Simulation sur clone (évaluation uniquement) ---------- */

function aiCloneState(s) { return JSON.parse(JSON.stringify(s)); }
function aiWithState(s, fn) {
  const real = state;
  state = s;
  try { return fn(); } finally { state = real; }
}
function aiTok(s, id) { return (s.tokens || []).find((t) => t.id === id) || null; }

function aiPacifActive(s, target) {
  if (!target || target.charId === "xixz") return false;
  return (s.tokens || []).some(
    (t) => !t.dead && t.player === target.player && t.charId === "xixz" &&
      distanceCheb(t.x, t.y, target.x, target.y) <= 1
  );
}

/* Effets de bord d'une mort (simulation) : retrait des dômes du mort, soin
   Rampage des alliés, perte de l'enchantement de BETTA. (Zone de KOGA et
   remplacement par la réserve volontairement non simulés : approximation.) */
function aiOnDeath(s, target) {
  s.guardZones = (s.guardZones || []).filter((z) => z.ownerId !== target.id);
  s.healingBlocked = false;                 // une élimination arrête la pluie de PRINCE
  if ((target.bettaRegen || 0) > 0) {
    target.bettaRegen = 0;
    target.bettaRoundsLeft = 0;
    target.bettaOwnerId = null;
  }
  if (s.mode === "rampage") {
    (s.tokens || []).forEach((t) => {
      if (t.dead || t.player !== target.player) return;
      t.hp = Math.min(hpMax(t), t.hp + 3);
    });
  }
}

function aiApplyDamage(s, target, amount, source, terrain) {
  if (!target || target.dead || amount <= 0) return 0;
  let dmg = amount;
  if (!terrain && target.buffs && target.buffs.abyss) {
    dmg = Math.floor(dmg / 2);
    target.buffs.abyss = false;
    target.cd = ABYSS_CD;
  }
  if (!terrain && aiPacifActive(s, target)) dmg = Math.max(0, dmg - 1);
  const before = target.hp;
  target.hp = Math.max(0, target.hp - dmg);
  const dealt = before - target.hp;
  if (target.buffs && target.buffs.vini && dealt > 0 && source && source.id !== target.id) {
    target.buffs.vini = false;
    target.cd = VINI_CD;
    aiApplyDamage(s, source, dealt, null);
  }
  /* Passif KOGA : récupère 1 PV à chaque attaque qui inflige des dégâts. */
  if (source && source.charId === "koga" && dealt > 0 && source.id !== target.id && !source.dead && !s.healingBlocked) {
    const kMax = hpMax(source);
    source.hp = Math.min(kMax, source.hp + 1);
  }
  if (s.story && canAwake(target)) awakeChief(target);
  if (target.hp <= 0) { target.dead = true; aiOnDeath(s, target); }
  return dealt;
}

function aiAttackValue(s, tok, target) {
  const c = charById(tok.charId);
  if (tok.charId === "rapido" && tok.flurry) return 3;
  if (!target) return c.atk + awakeBonus(tok);
  if (tok.buffs && tok.buffs.braut) {
    tok.buffs.braut = false;
    tok.cd = 4;
    return (charById(target.charId).role === "colosse" ? 7 : 6) + awakeBonus(tok);
  }
  return c.atk + awakeBonus(tok);
}

/* ---------- Terminaison (victoire / défaite) ---------- */

const AI_WIN = 1e6;

function aiAllDead(s, player) {
  const mine = (s.tokens || []).filter((t) => t.player === player);
  return mine.length > 0 && mine.every((t) => t.dead);
}

/* Score terminal du point de vue de « me » (null si la partie n'est pas décidée).
   Permet à la recherche de préférer un gain immédiat et d'éviter une perte. */
function aiTerminalScore(s, me) {
  if (s.winner) {
    if (s.winner === "draw") return 0;
    return s.winner === me ? AI_WIN : -AI_WIN;
  }
  if (aiAllDead(s, me)) return -AI_WIN;
  const foe = aiOther(me);
  if (aiAllDead(s, foe)) return AI_WIN;
  if (s.mode !== "rampage" && s.objectives) {
    const myO = s.objectives[me] || 0, foeO = s.objectives[foe] || 0;
    if (myO <= 0 && foeO <= 0) return 0;
    if (myO <= 0) return -AI_WIN;
    if (foeO <= 0) return AI_WIN;
  }
  return null;
}

/* ---------- Évaluation heuristique (du point de vue de « me ») ---------- */

function aiEvaluate(s, me, aggro, cfg) {
  const foe = aiOther(me);
  if (aggro == null) aggro = 1;
  const term = aiTerminalScore(s, me);
  if (term !== null) return term;
  let v = 0;
  const rampage = s.mode === "rampage";
  const myNexus = (s.objectivePos && s.objectivePos[me]) || null;
  const foeNexus = (s.objectivePos && s.objectivePos[foe]) || null;

  if (!rampage && s.objectives) {
    v += 1.8 * (s.objectives[me] || 0);
    v -= 2.2 * (s.objectives[foe] || 0);
  }

  const myAlive = (s.tokens || []).filter((t) => !t.dead && t.player === me);
  /* En 4J, toutes les autres équipes sont des ennemis : les ignorer ferait
     progresses aveuglément dans le dos d'un voisin. */
  const foeAlive = s.mode === "quad"
    ? (s.tokens || []).filter((t) => !t.dead && t.player !== me)
    : (s.tokens || []).filter((t) => !t.dead && t.player === foe);

  if (rampage) {
    v += 13 * myAlive.length - 13.6 * foeAlive.length;
  } else {
    if (!foeAlive.length) v += 60;
    if (!myAlive.length) v -= 60;
  }

  const champVal = (t) => {
    const c = charById(t.charId);
    const frac = c.hp ? t.hp / hpMax(t) : 0;
    return 1.8 + 0.18 * c.atk + (cfg && cfg.hurt || 0.95) * frac;
  };
    myAlive.forEach((t) => (v += champVal(t)));
    foeAlive.forEach((t) => (v -= champVal(t) * 1.04));

    /* Aura de JAY : récompenser de garder les alliés dans son rayon (≤2). */
    myAlive.forEach((t) => {
      if (t.charId !== "jay") return;
      myAlive.forEach((o) => {
        if (o === t) return;
        if (distanceCheb(t.x, t.y, o.x, o.y) <= 2) v += (o.hp < hpMax(o) ? 0.7 : 0.2);
      });
    });

  if (foeNexus) {
    myAlive.forEach((t) => {
      const d = distanceCheb(t.x, t.y, foeNexus.x, foeNexus.y);
      v += 0.65 * aggro * Math.max(0, 8 - d);
    });
    if (myNexus) {
      foeAlive.forEach((t) => {
        const d = distanceCheb(t.x, t.y, myNexus.x, myNexus.y);
        v -= 0.55 * aggro * Math.max(0, 7 - d);
        /* un adversaire qui peut frapper notre objectif : l'affaiblir passe avant le reste */
        if (cfg && cfg.guard && d <= charById(t.charId).range + 1) v -= cfg.guard * (0.4 + t.hp / hpMax(t));
      });
      /* et quelqu'un doit revenir le défendre */
      if (cfg && cfg.guard) {
        const raider = foeAlive.find((t) => distanceCheb(t.x, t.y, myNexus.x, myNexus.y) <= 3);
        if (raider && myAlive.length) v -= 0.5 * cfg.guard * Math.max(0, Math.min.apply(null, myAlive.map((t) => aiGap(t, raider))) - 2);
      }
    }
  }

  /* Cases spéciales sous les champions (feu = poison qui tue à petit feu : à
     éviter avant tout ; soin/vitesse = atout). */
  aiWithState(s, () => {
    myAlive.forEach((t) => {
      if (isFire(t.x, t.y)) v -= 3.4;
      else if (healCellKindAt(t.x, t.y)) v += 0.5;
      if (isSpeedCell(t.x, t.y)) v += 0.2;
    });
    foeAlive.forEach((t) => {
      if (isFire(t.x, t.y)) v += 1.2;
    });
  });

  /* Poison (RANIUM) : en infliger est un avantage durable ; en subir ronge à
     petit feu. Jusqu'ici absent de l'évaluation -> RANIUM était sous-utilisé. */
  myAlive.forEach((t) => { if ((t.poison || 0) > 0) v -= 0.9 * t.poison; });
  foeAlive.forEach((t) => { if ((t.poison || 0) > 0) v += 0.9 * t.poison; });

  /* Pluie violette (PRINCE) : bloque TOUS les soins. Avantageux si l'adversaire
     a davantage de PV à récupérer que nous (on lui coupe ses soins). */
  if (s.healingBlocked) {
    let mm = 0, fm = 0;
    myAlive.forEach((t) => { mm += Math.max(0, hpMax(t) - t.hp); });
    foeAlive.forEach((t) => { fm += Math.max(0, hpMax(t) - t.hp); });
    v += 0.22 * (fm - mm);
  }

  /* Rôles : les soutiens/experts ne sont pas des combattants — on les tient à
     distance des ennemis et on les protège plutôt que de les envoyer au front. */
  myAlive.forEach((t) => {
    const role = charById(t.charId).role;
    if (role === "soutien" || role === "expert") {
      let near = 99;
      foeAlive.forEach((f) => { near = Math.min(near, distanceCheb(t.x, t.y, f.x, f.y)); });
      v += 0.55 * Math.min(near, 4);
    }
  });

  /* Mode Rampage : contrôle du centre + progression de TOUTE l'équipe.
     On récompense la cohésion et surtout l'avancement du champion le plus en
     retard (le moins mobile), pour ne pas envoyer un champion seul au front. */
  if (rampage && myAlive.length) {
    const cx = ((GAME.map.cols || 15) - 1) / 2;
    const cy = ((GAME.map.rows || 10) - 1) / 2;
    const maxD = Math.max(1, distanceCheb(0, 0, cx, cy));
    let sumClose = 0;
    let laggard = 0;
    let dispersion = 0;
    myAlive.forEach((t) => {
      const d = distanceCheb(t.x, t.y, cx, cy);
      sumClose += (maxD - d) / maxD;
      laggard = Math.max(laggard, d);
      let nearest = 99;
      myAlive.forEach((o) => {
        if (o === t) return;
        nearest = Math.min(nearest, distanceCheb(t.x, t.y, o.x, o.y));
      });
      dispersion += Math.max(0, nearest - 2);
    });
    v += 2.2 * sumClose;
    v -= 1.6 * (laggard / maxD);
    v -= 0.5 * dispersion;
  }

  /* Mode Objectif : poussée collective vers l'objectif adverse (miroir du terme
     Rampage ci-dessus). Sans lui, l'IA n'a aucune raison d'avancer tant qu'elle
     se trouve à plus de 7 cases de l'objectif ennemi (le bonus d'approche est
     borné) : elle campe et attend l'adversaire. On récompense donc une
     progression CONTINUE vers l'objectif adverse et l'avancement du champion le
     plus en retard, pour que toute l'équipe monte au front. Le facteur aggro
     rend l'IA nettement plus agressive en Difficile/Expert. */
  if (!rampage && myAlive.length && foeNexus) {
    const maxD = Math.max(1, distanceCheb(0, 0, (GAME.map.cols || 15) - 1, (GAME.map.rows || 10) - 1));
    let sumClose = 0;
    let laggard = 0;
    myAlive.forEach((t) => {
      const d = distanceCheb(t.x, t.y, foeNexus.x, foeNexus.y);
      sumClose += Math.max(0, maxD - d) / maxD;
      laggard = Math.max(laggard, d);
    });
    v += 1.8 * aggro * sumClose;
    v -= 0.9 * aggro * (laggard / maxD);
    /* rester groupés : chacun garde un allié à deux pas (Rampage et 4 équipes l'ont déjà) */
    if (cfg && cfg.group && myAlive.length > 1) myAlive.forEach((t) => {
      const mate = Math.min.apply(null, myAlive.filter((o) => o !== t).map((o) => aiGap(t, o)));
      v -= cfg.group * Math.max(0, mate - 2);
    });
  }

  /* Mode 4V4V4V4 : agressivité, cohésion et stratégie d'ensemble.
     - on pousse TOUS les champions vers le centre (contrôle de l'arène) ;
     - on punit le traînard qui laisse son équipe en infériorité numérique ;
     - on garde les combattants au contact de l'ennemi, mais seulement quand
       un allié est assez proche pour appuyer l'attaque (focus fire) ;
     - les soutiens restent en retrait tout en couvrant leurs alliés ;
     - une cible blessée est prioritaire : l'achever retire un champion. */
  if (s.mode === "quad" && myAlive.length) {
    const cols = GAME.map.cols || 15, rows = GAME.map.rows || 15;
    const cx = (cols - 1) / 2, cy = (rows - 1) / 2;
    const maxD = Math.max(1, distanceCheb(0, 0, cx, cy));
    const enemies = (s.tokens || []).filter((t) => !t.dead && t.player !== me);
    let centerSum = 0, laggard = 0, dispersion = 0;
    myAlive.forEach((t) => {
      const dc = distanceCheb(t.x, t.y, cx, cy);
      centerSum += (maxD - dc) / maxD;
      laggard = Math.max(laggard, dc);
      let nearAlly = 99, nearEnemy = 99;
      myAlive.forEach((o) => {
        if (o !== t) nearAlly = Math.min(nearAlly, distanceCheb(t.x, t.y, o.x, o.y));
      });
      enemies.forEach((e) => {
        nearEnemy = Math.min(nearEnemy, distanceCheb(t.x, t.y, e.x, e.y));
      });
      dispersion += Math.max(0, Math.min(nearAlly, 10) - 2);
      const role = charById(t.charId).role;
      if (role === "soutien" || role === "expert") {
        v += 0.45 * Math.max(0, 4 - Math.min(nearAlly, 6));
        if (nearEnemy <= 2) v -= 0.9 * aggro;
      } else {
        v += 0.42 * aggro * Math.max(0, 6 - Math.min(nearEnemy, 8));
        if (nearEnemy <= 2 && nearAlly <= 2) v += 0.7 * aggro;
      }
    });
    v += 1.6 * aggro * centerSum;
    v -= 1.2 * aggro * (laggard / maxD);
    v -= 0.65 * dispersion;
    enemies.forEach((e) => {
      const mx = hpMax(e);
      if (mx > 0 && e.hp < mx) v += 0.6 * aggro * (1 - e.hp / mx);
    });
  }

  /* Buffs actifs et ressources (tempo de la réserve, enchantements). */
  myAlive.forEach((t) => {
    if (t.buffs && t.buffs.abyss) v += 1.0;
    if (t.buffs && t.buffs.vini) v += 0.7;
    if (t.buffs && t.buffs.braut) v += 0.9;
    if ((t.bettaRegen || 0) > 0) v += 0.6;
  });
  v += 0.4 * ((s.reserve && s.reserve[me] && s.reserve[me].length) || 0);
  v -= 0.5 * ((s.reserve && s.reserve[foe] && s.reserve[foe].length) || 0);
  if ((s.bettaCharges || 0) > 0 && myAlive.some((t) => t.charId === "betta")) v += 0.4;

  return v;
}

/* ---------- Génération de coups légaux (sur clone) ---------- */

function aiReachable(s, tk) {
  if ((s.guardZones || []).some((z) => Math.abs(z.x - tk.x) <= 1 && Math.abs(z.y - tk.y) <= 1)) return [];
  const c = charById(tk.charId);
  let m = c.mouvement;
  if (tk.speedTurnBoost) m *= 2;
  return aiWithState(s, () => reachableFrom(tk.x, tk.y, m, tk.player));
}

function aiAttackCellsAt(s, tk, x, y) {
  if ((s.guardZones || []).some((z) => Math.abs(z.x - x) <= 1 && Math.abs(z.y - y) <= 1)) return [];
  const ox = tk.x, oy = tk.y;
  tk.x = x; tk.y = y;
  const cells = aiWithState(s, () => attackCellsOf(tk));
  tk.x = ox; tk.y = oy;
  return cells;
}

function aiIsTargetCell(s, me, x, y) {
  const enemies = teamsForMode(s).filter((t) => t !== me);
  if ((s.tokens || []).some((t) => !t.dead && enemies.indexOf(t.player) >= 0 && t.x === x && t.y === y)) return true;
  if (s.mode !== "rampage" && s.mode !== "quad") {
    const o = s.objectivePos && s.objectivePos[aiOther(me)];
    if (o && o.x === x && o.y === y) return true;
  }
  return false;
}

/* Idem mais sur l'état réel (exécution). */
function aiIsTargetCellReal(me, x, y) {
  const enemies = activeTeams().filter((t) => t !== me);
  if (state.tokens.some((t) => !t.dead && enemies.indexOf(t.player) >= 0 && t.x === x && t.y === y)) return true;
  if (!isRampage() && !isQuad()) {
    const o = state.objectivePos && state.objectivePos[aiOther(me)];
    if (o && o.x === x && o.y === y) return true;
  }
  return false;
}

function aiAbilityReady(s, tk) {
  if (AI_PASSIVE.indexOf(tk.charId) >= 0) return false;
  if (tk.cd > 0) return false;
  if (tk.abilityUsed || tk.hasAttacked) return false;
  if ((tk.stunned || 0) > 0) return false;
  if ((s.guardZones || []).some((z) => Math.abs(z.x - tk.x) <= 1 && Math.abs(z.y - tk.y) <= 1)) return false;
  if (tk.charId === "betta" && (s.bettaCharges || 0) <= 0) return false;
  if (tk.charId === "rapido" && (tk.hasMoved || tk.hasAttacked || tk.abilityUsed)) return false;
  if (tk.charId === "jay" && tk.jayAura) return false;
  if (tk.charId === "abyss" && tk.buffs && tk.buffs.abyss) return false;
  if (tk.charId === "braut" && tk.buffs && tk.buffs.braut) return false;
  if (tk.charId === "vini" && tk.buffs && tk.buffs.vini) return false;
  if (tk.charId === "moms" && tk.hp <= 1) return false;
  if (tk.charId === "cazou" && tk.hp <= 3) return false;
  if (tk.charId === "fakie" && tk.hp <= 2) return false;
  if (tk.charId === "guard" && (s.guardZones || []).some((z) => z.ownerId === tk.id)) return false;
  if (tk.charId === "prince" && s.healingBlocked) return false;
  return true;
}

function aiBestCazouCell(s, me, enemy) {
  const tk = (s.tokens || []).find((t) => !t.dead && t.player === me && t.charId === "cazou");
  const mine = (s.tokens || []).filter((t) => !t.dead && t.player === me);
  let cx = 0, cy = 0;
  if (mine.length) {
    mine.forEach((t) => { cx += t.x; cy += t.y; });
    cx = Math.round(cx / mine.length); cy = Math.round(cy / mine.length);
  }
  let best = null, bestD = Infinity;
  for (let y = 0; y < GAME.map.rows; y++) {
    for (let x = 0; x < GAME.map.cols; x++) {
      if (tk && !cazouDestInRange9(tk, x, y)) continue;
      if (!aiWithState(s, () => cazouCellFree(x, y, me))) continue;
      const d = distanceCheb(x, y, cx, cy);
      if (d < bestD) { bestD = d; best = [x, y]; }
    }
  }
  return best;
}

function aiAbilityOptions(s, me, tk) {
  const out = [];
  const foe = aiOther(me);
  const add = (ability) => out.push({ ability });
  switch (tk.charId) {
    case "ark": {
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
        const x = tk.x + dx, y = tk.y + dy;
        if (x < 0 || y < 0 || x >= GAME.map.cols || y >= GAME.map.rows) return;
        if (aiWithState(s, () => objectiveCellAt(x, y))) return;
        const key = edgeKey(tk.x, tk.y, x, y);
        if (mapWall(key)) return;
        if ((s.arkWalls || []).some((w) => w && w.key === key)) return;
        add({ cell: [x, y] });
      });
      break;
    }
    case "guard": case "abyss": case "braut": case "vini": case "jay": case "prince":
      add({});
      break;
    case "se7en": {
      (s.tokens || []).forEach((t) => {
        if (t.dead || t.player === me) return;
        if (!inStraightLine(tk.x, tk.y, t.x, t.y, 2)) return;
        if (aiWithState(s, () => hasClearLoS(tk.x, tk.y, t.x, t.y) && !inGuardZone(t.x, t.y) && !lineCrossesGuardZone(tk.x, tk.y, t.x, t.y))) add({ cell: [t.x, t.y] });
      });
      break;
    }
    case "fakie": {
      (s.tokens || []).forEach((t) => {
        if (t.dead || t.player === me) return;
        if ((s.guardZones || []).some((z) => Math.abs(z.x - t.x) <= 1 && Math.abs(z.y - t.y) <= 1)) return;
        add({ cell: [t.x, t.y] });
      });
      break;
    }
    case "dicrum": {
      const enemy = me === "A" ? "B" : "A";
      const dicrumShotOk = (x, y) => {
        const dx = Math.abs(x - tk.x), dy = Math.abs(y - tk.y);
        if (dx !== 0 && dy !== 0) return false;      // aucune diagonale
        if (Math.max(dx, dy) !== 5) return false;    // exactement 5 cases
        return aiWithState(s, () =>
          hasClearLoS(tk.x, tk.y, x, y) &&
          !inGuardZone(tk.x, tk.y) && !inGuardZone(x, y) &&
          !lineCrossesGuardZone(tk.x, tk.y, x, y));
      };
      (s.tokens || []).forEach((t) => {
        if (t.dead || t.player === me) return;
        if (dicrumShotOk(t.x, t.y)) add({ cell: [t.x, t.y] });
      });
      const eo = aiWithState(s, () => objectiveDef(enemy));
      if (eo && dicrumShotOk(eo.x, eo.y)) add({ cell: [eo.x, eo.y] });
      break;
    }
    case "ad": {
      (s.tokens || []).forEach((t) => {
        if (t.dead || t.player !== me) return;
        if (t.hp >= hpMax(t)) return;
        if (!inStraightLine(tk.x, tk.y, t.x, t.y, 4)) return;
        if (aiWithState(s, () => hasClearLoS(tk.x, tk.y, t.x, t.y))) add({ cell: [t.x, t.y] });
      });
      break;
    }
  case "cazou": {
    const cazou = tk;
    (s.tokens || []).forEach((t) => {
      if (t.dead || t.player === me) return;
      if ((s.guardZones || []).some((z) => Math.abs(z.x - t.x) <= 1 && Math.abs(z.y - t.y) <= 1)) return;
      if (!cazouInRange5(cazou, t)) return;
      const cell = aiBestCazouCell(s, me, t);
      if (cell) add({ targetCell: [t.x, t.y], cell });
    });
    break;
  }
    case "scrab": {
      (s.tokens || []).forEach((t) => {
        if (t.dead || t.player === me) return;
        if (Math.abs(t.x - tk.x) <= 3 && Math.abs(t.y - tk.y) <= 3) add({ cell: [t.x, t.y] });
      });
      break;
    }
    case "betta": {
      (s.tokens || []).forEach((t) => {
        if (t.dead || t.player !== me) return;
        if ((t.bettaRegen || 0) > 0) return;
        if (!inStraightLine(tk.x, tk.y, t.x, t.y, 2)) return;
        if (aiWithState(s, () => hasClearLoS(tk.x, tk.y, t.x, t.y))) add({ cell: [t.x, t.y] });
      });
      break;
    }
    case "moms": {
      (s.tokens || []).forEach((t) => {
        if (t.dead || t.player !== me || t.id === tk.id) return;
        if (t.hp >= hpMax(t)) return;
        if (distanceCheb(tk.x, tk.y, t.x, t.y) > 2) return;
        const max = Math.min(MOMS_MAX_TRANSFUSION, tk.hp - 1, hpMax(t) - t.hp);
        if (max >= 1) add({ cell: [t.x, t.y], amount: max });
      });
      break;
    }
    case "ranium": {
      (s.tokens || []).forEach((t) => {
        if (t.dead || t.player === me) return;
        if (distanceCheb(tk.x, tk.y, t.x, t.y) > 1) return;
        if (!inStraightLine(tk.x, tk.y, t.x, t.y, 1)) return;
        if (!aiWithState(s, () => hasClearLoS(tk.x, tk.y, t.x, t.y))) return;
        add({ cell: [t.x, t.y] });
      });
      break;
    }
    case "calix": {
      const avail = aiWithState(s, () => calixAvailableTypes(tk.id));
      const cells = aiCalixCells(s, me, tk);
      avail.forEach((tp) => {
        cells.forEach((cell) => add({ cell, calixType: tp }));
      });
      break;
    }
    default: break;
  }
  return out;
}

/* Cases où CALIX (clone) peut poser une case spéciale : dans sa portée en ligne
   droite et validées exactement comme le jeu réel (calixCanPlace). */
function aiCalixCells(s, me, tk) {
  return aiWithState(s, () => {
    const range = charById(tk.charId).range;
    const list = [];
    for (let dx = -range; dx <= range; dx++) {
      for (let dy = -range; dy <= range; dy++) {
        if (!dx && !dy) continue;
        const x = tk.x + dx, y = tk.y + dy;
        if (x < 0 || y < 0 || x >= GAME.map.cols || y >= GAME.map.rows) continue;
        if (calixCanPlace(x, y, tk.player, tk)) list.push([x, y]);
      }
    }
    return list.slice(0, 16);
  });
}

function aiAbilityOptionsAt(s, me, tk, x, y) {
  const ox = tk.x, oy = tk.y;
  tk.x = x; tk.y = y;
  const opts = aiAbilityOptions(s, me, tk);
  tk.x = ox; tk.y = oy;
  return opts;
}

/* Choisit la meilleure cible/type pour une capacité donnée (sur clone). */
function aiBestAbilityOption(s, me, tk, x, y, opts, cfg) {
  if (!opts.length) return null;
  const diff = aiDifficulty;
  const jaySpam = tk.charId === "jay" && (diff === "facile" || diff === "intermediaire");
  if (!jaySpam && cfg.abilityChance < 1 && Math.random() > cfg.abilityChance) return null;
  let best = null, bestScore = -Infinity;
  for (const o of opts) {
    const s2 = aiCloneState(s);
    const t2 = aiTok(s2, tk.id);
    if (!t2) continue;
    t2.x = x; t2.y = y;
    const before = aiEvaluate(s2, me, cfg.aggro, cfg);
    const bonus = aiApplyAbility(s2, t2, me, o.ability);
    const after = aiEvaluate(s2, me, cfg.aggro, cfg);
    const sc = after - before + (bonus || 0);
    if (sc > bestScore) { bestScore = sc; best = o.ability; }
  }
  return best;
}

/* Applique la capacité sur un clone. Renvoie un « bonus » heuristique pour les
   effets qui ne se voient qu'au tour suivant (buffs défensifs, etc.). */
function aiApplyAbility(s, tk, me, ab) {
  const foe = aiOther(me);
  const cell = (ab && ab.cell) || null;
  switch (tk.charId) {
    case "guard": {
      s.guardZones.push({ player: me, x: tk.x, y: tk.y, turnsLeft: 3, ownerId: tk.id });
      tk.cd = 5;
      /* Dôme : utile seulement pour protéger un point (notre objectif), enfermer
         un adversaire dans le feu, ou couvrir des alliés blessés. Sinon = inutile. */
      let bonus = -1.2;
      const myObj = s.objectivePos && s.objectivePos[me];
      if (myObj && Math.abs(myObj.x - tk.x) <= 1 && Math.abs(myObj.y - tk.y) <= 1) bonus += 2.2;
      const foes = (s.tokens || []).filter((t) => !t.dead && t.player === foe);
      foes.forEach((e) => {
        if (Math.abs(e.x - tk.x) <= 1 && Math.abs(e.y - tk.y) <= 1 && aiWithState(s, () => isFire(e.x, e.y))) bonus += 2.0;
      });
      (s.tokens || []).forEach((t) => {
        if (t.dead || t.player !== me || t.id === tk.id) return;
        if (t.hp < hpMax(t) && Math.abs(t.x - tk.x) <= 1 && Math.abs(t.y - tk.y) <= 1) bonus += 1.0;
      });
      return bonus;
    }
    case "abyss": {
      tk.buffs.abyss = true;
      /* Colosse : on active en avançant, en tête d'équipe. */
      let bonus = 1.4;
      const foes = (s.tokens || []).filter((t) => !t.dead && t.player === foe);
      let near = 99;
      foes.forEach((e) => { near = Math.min(near, distanceCheb(tk.x, tk.y, e.x, e.y)); });
      if (near <= 3) bonus += 0.6;
      return bonus;
    }
    case "braut": tk.buffs.braut = true; return 1.6;
    case "vini": tk.buffs.vini = true; return 1.3;
    case "jay": {
      tk.jayAura = true; tk.jayAuraTurns = 8;
      const hurt = (s.tokens || []).filter(
        (t) => !t.dead && t.player === me && t.hp < hpMax(t) && distanceCheb(tk.x, tk.y, t.x, t.y) <= 2
      ).length;
      let bonus = 1.0 + 0.8 * hurt;
      /* JAY : cooldown faible. En facile/normal on l'active en continu ; en
         difficile/expert on l'active en anticipant le combat (adversaire proche). */
      const enemies = (s.tokens || []).filter((t) => !t.dead && t.player === foe);
      let near = 99;
      enemies.forEach((e) => { near = Math.min(near, distanceCheb(tk.x, tk.y, e.x, e.y)); });
      const diff = aiDifficulty;
      if (diff === "facile" || diff === "intermediaire") bonus += 0.8;
      else if (near <= 4 || hurt > 0) bonus += 1.2;
      return bonus;
    }
    case "prince": {
      s.healingBlocked = true; tk.rainActive = true; tk.cd = 7;
      let bonus = 2.0;
      const foes = (s.tokens || []).filter((t) => !t.dead && t.player === foe);
      let lowest = 1;
      foes.forEach((t) => { lowest = Math.min(lowest, t.hp / hpMax(t)); });
      if (lowest <= 0.34) bonus += 1.2;                          // adversaire bien entamé
      if (foes.some((t) => (t.poison || 0) > 0)) bonus += 1.0;   // synergie RANIUM
      return bonus;
    }
    case "ark":
      if (cell) {
        if (!s.arkWalls) s.arkWalls = [];
        s.arkWalls.push({ key: edgeKey(tk.x, tk.y, cell[0], cell[1]), hp: 1 });
      }
      tk.cd = 5;
      return 0.6;
    case "fakie": {
      const target = (s.tokens || []).find((t) => !t.dead && t.x === cell[0] && t.y === cell[1] && t.player === foe);
      if (target) {
        const ox = tk.x, oy = tk.y;
        tk.x = target.x; tk.y = target.y;
        target.x = ox; target.y = oy;
        aiApplyDamage(s, target, 2, tk);
      }
      tk.hp -= 2;
      tk.cd = 6;
      return 0;
    }
    case "dicrum": {
      const target = (s.tokens || []).find((t) => !t.dead && t.x === cell[0] && t.y === cell[1]);
      if (target) aiApplyDamage(s, target, 8, tk);
      tk.cd = 6;
      return 0;
    }
    case "ad": {
      const target = (s.tokens || []).find((t) => !t.dead && t.x === cell[0] && t.y === cell[1]);
      if (target && !s.healingBlocked) target.hp = Math.min(hpMax(target), target.hp + 4);
      tk.cd = 5;
      return 0;
    }
    case "cazou": {
      const cazouT = tk;
      const target = (s.tokens || []).find(
        (t) => !t.dead && ab.targetCell && t.x === ab.targetCell[0] && t.y === ab.targetCell[1]
      );
      tk.hp -= 3;
      tk.cd = 6;
      let bonus = 0;
      if (target && cell) {
        if (cazouT && !cazouDestInRange9(cazouT, cell[0], cell[1])) return -9999;
        target.x = cell[0]; target.y = cell[1];
        if (aiWithState(s, () => isFire(cell[0], cell[1]))) { bonus += 2.2; aiApplyDamage(s, target, 1, null, true); }   // poussé dans le feu
        const myObj = s.objectivePos && s.objectivePos[me];
        if (myObj && s.mode !== "rampage" && distanceCheb(cell[0], cell[1], myObj.x, myObj.y) >= 4) {
          bonus += 0.8;   // éloigné de notre objectif (défense)
        }
      }
      return bonus;
    }
    case "scrab": {
      const target = (s.tokens || []).find((t) => !t.dead && t.x === cell[0] && t.y === cell[1]);
      if (target) { target.stunned = 1; aiApplyDamage(s, target, 1, tk); }
      tk.cd = 3;
      /* Le gel sert à achever une cible entamée, ou à se protéger quand on est
         encerclé (un adversaire qui fuit avec peu de PV). */
      let bonus = 0.4;
      if (target) {
        const frac = target.hp / hpMax(target);
        if (frac <= 0.34) bonus += 1.2;
        if (target.hp <= 2) bonus += 1.0;
      }
      const foes = (s.tokens || []).filter((t) => !t.dead && t.player === foe);
      let near = 0;
      foes.forEach((e) => { if (distanceCheb(tk.x, tk.y, e.x, e.y) <= 2) near++; });
      if (near >= 2) bonus += 0.9;
      return bonus;
    }
    case "betta": {
      const target = (s.tokens || []).find((t) => !t.dead && t.x === cell[0] && t.y === cell[1]);
      if (target) { target.bettaRegen = 5; target.bettaRoundsLeft = 8; target.bettaOwnerId = tk.id; }
      s.bettaCharges = Math.max(0, (s.bettaCharges || 0) - 1);
      /* Combo KOGA : enchanter un attaquant qui régénère (KOGA/ravageur) crée une
         boucle attaque -> soin. On bonifie donc l'enchantement de ces alliés. */
      let bonus = 0.5;
      if (target && (target.charId === "koga" || charById(target.charId).role === "ravageur")) bonus += 0.6;
      return bonus;
    }
    case "moms": {
      const target = (s.tokens || []).find((t) => !t.dead && t.x === cell[0] && t.y === cell[1]);
      let healed = 0;
      if (target) {
        const amt = Math.min(ab.amount || 1, tk.hp - 1, hpMax(target) - target.hp);
        if (amt > 0) { tk.hp -= amt; target.hp += amt; healed = amt; }
      }
      tk.cd = 4;
      /* MOM'S soigne la moindre blessure d'un allié. */
      return 0.6 + 0.5 * healed;
    }
    case "ranium": {
      const target = (s.tokens || []).find((t) => !t.dead && t.x === cell[0] && t.y === cell[1]);
      if (!target) return 0;
      if (!inStraightLine(tk.x, tk.y, target.x, target.y, 1)) return -9999;
      if (!aiWithState(s, () => hasClearLoS(tk.x, tk.y, target.x, target.y))) return -9999;
      target.poison = (target.poison || 0) + 1;
      tk.cd = 4;
      return 0.3;
    }
    case "se7en": {
      const target = (s.tokens || []).find((t) => !t.dead && t.x === cell[0] && t.y === cell[1]);
      if (target) aiApplyDamage(s, target, 5, tk);
      tk.cd = 4;
      /* SE7EN : l'attaque de base assure déjà 4 dégâts. L'ulti (portée 2) ne vaut
         le coup que si la cible est hors portée normale, pour finir, ou en
         début de combat / situation critique. */
      let bonus = -0.9;
      if (target) {
        const d = distanceCheb(tk.x, tk.y, target.x, target.y);
        if (d > 1) bonus += 1.6;
        if (target.hp <= 4) bonus += 1.2;
      }
      return bonus;
    }
    case "calix": {
      if (!s.specialCells) s.specialCells = [];
      if (cell) s.specialCells.push({ x: cell[0], y: cell[1], type: ab.calixType, ownerId: tk.id });
      tk.cd = 5;
      /* CALIX : contrôle le centre / ouvre des accès.
         - fire : sous un adversaire (dégâts + le force à sortir)
         - block (vide) : bloque un accès (près de notre objectif, ou du centre en rampage)
         - heal : près d'un allié blessé ou de notre objectif (états critiques)
         - speed : atout mineur */
      let bonus = 0;
      const tp = ab.calixType;
      const foes = (s.tokens || []).filter((t) => !t.dead && t.player === foe);
      const myObj = s.objectivePos && s.objectivePos[me];
      if (cell) {
        const ccx = cell[0], ccy = cell[1];
        if (tp === "fire") {
          foes.forEach((e) => { if (Math.abs(e.x - ccx) + Math.abs(e.y - ccy) <= 1) bonus += 1.6; });
        } else if (tp === "block") {
          if (myObj && distanceCheb(ccx, ccy, myObj.x, myObj.y) <= 3) bonus += 1.4;
          if (s.mode === "rampage") {
            const mcx = ((GAME.map.cols || 15) - 1) / 2, mcy = ((GAME.map.rows || 10) - 1) / 2;
            if (distanceCheb(ccx, ccy, mcx, mcy) <= 2) bonus += 1.2;
          }
        } else if (tp === "heal") {
          const hurtAlly = (s.tokens || []).some((t) => !t.dead && t.player === me && t.hp < hpMax(t) && distanceCheb(ccx, ccy, t.x, t.y) <= 1);
          if (hurtAlly) bonus += 1.6;
          if (myObj && distanceCheb(ccx, ccy, myObj.x, myObj.y) <= 2) bonus += 1.0;
        } else if (tp === "speed") {
          bonus += 0.5;
        }
      }
      return bonus;
    }
    default: break;
  }
  return 0;
}

function aiSampleMoves(s, tk, rc, max) {
  if (rc.length <= max) return rc;
  const scored = rc.map(([x, y]) => ({ c: [x, y], s: aiMoveHeuristic(s, tk, x, y) }));
  scored.sort((a, b) => b.s - a.s);
  return scored.slice(0, max).map((o) => o.c);
}

function aiMoveHeuristic(s, tk, x, y) {
  const ac = aiAttackCellsAt(s, tk, x, y);
  const targets = ac.filter(([ax, ay]) => aiIsTargetCell(s, tk.player, ax, ay)).length;
  let sc = targets * 3;
  const foe = aiOther(tk.player);
  const nexus = s.objectivePos && s.objectivePos[foe];
  if (nexus) sc += Math.max(0, 8 - distanceCheb(x, y, nexus.x, nexus.y));
  /* Le feu est un poison : on ne s'y arrête jamais si on peut l'éviter. */
  if (isFire(x, y)) sc -= 14;
  const cx = ((GAME.map.cols || 15) - 1) / 2;
  const cy = ((GAME.map.rows || 10) - 1) / 2;
  /* Rampage : avancer vers le centre de la carte (contrôle du milieu). */
  if (s.mode === "rampage") {
    sc += Math.max(0, 9 - distanceCheb(x, y, cx, cy)) * 0.9;
  }
  const role = charById(tk.charId).role;
  const allies = (s.tokens || []).filter((t) => !t.dead && t.player === tk.player && t.id !== tk.id);
  const foes = (s.tokens || []).filter((t) => !t.dead && t.player === foe);
  /* 4J : même logique, mais groupée. On avance vers le centre et vers le
     voisin le plus proche ; un combattant isolé ne doit pas charger seul. */
  if (s.mode === "quad") {
    sc += Math.max(0, 8 - distanceCheb(x, y, cx, cy)) * 0.55;
    let nearAlly = 99, nearEnemy = 99;
    allies.forEach((a) => { nearAlly = Math.min(nearAlly, distanceCheb(x, y, a.x, a.y)); });
    (s.tokens || []).forEach((e) => {
      if (!e.dead && e.player !== tk.player) nearEnemy = Math.min(nearEnemy, distanceCheb(x, y, e.x, e.y));
    });
    sc += Math.max(0, 4 - Math.min(nearAlly, 6)) * 0.45;
    if (role === "soutien" || role === "expert") {
      if (nearEnemy <= 1) sc -= 1;
    } else {
      sc += Math.max(0, 5 - Math.min(nearEnemy, 7)) * 0.45;
      if (nearEnemy <= 2 && nearAlly <= 2) sc += 0.7;
    }
  }

  if (role === "soutien" || role === "expert") {
    /* Soutiens/experts : se tenir au milieu de l'équipe (près des alliés). */
    if (allies.length) {
      let ax = 0, ay = 0;
      allies.forEach((a) => { ax += a.x; ay += a.y; });
      ax /= allies.length; ay /= allies.length;
      sc += Math.max(0, 4 - distanceCheb(x, y, ax, ay)) * 0.7;
    }
  } else if (tk.charId === "abyss") {
    /* ABYSS : se placer en tête d'équipe quand on avance. */
    if (nexus) sc += Math.max(0, 8 - distanceCheb(x, y, nexus.x, nexus.y)) * 0.8;
  }

  if (tk.charId === "dicrum") {
    /* DICRUM : chercher un axe dégagé avec un adversaire à 5 cases. */
    for (const e of foes) {
      const dx = Math.abs(e.x - x), dy = Math.abs(e.y - y);
      if ((dx === 0 || dy === 0) && Math.max(dx, dy) === 5 && aiWithState(s, () => hasClearLoS(x, y, e.x, e.y))) {
        sc += 3;
        break;
      }
    }
  }

  if (tk.charId === "scrab") {
    /* SCRAB : jouer les côtés et se tenir à portée de gel (≤3) des adversaires. */
    sc += Math.abs(y - cy) * 0.35;
    let near = 0;
    foes.forEach((e) => { if (Math.abs(e.x - x) <= 3 && Math.abs(e.y - y) <= 3) near++; });
    if (near > 0) sc += 1.6;
  }

  return sc;
}

function aiGeneratePlans(s, me, cfg) {
  const out = [];
  const my = (s.tokens || []).filter((t) => !t.dead && t.player === me);
  for (const tk of my) {
    /* Un champion déjà activé ce tour-ci ne peut plus générer de nouvelle
       action : en 4J l'IA doit activer un deuxième champion, pas rejouer le
       même indéfiniment (actionsLeft ne baisserait pas). */
    if ((s.activatedTokenIds || []).indexOf(tk.id) >= 0) continue;
    if ((tk.stunned || 0) > 0) continue;
    if ((s.guardZones || []).some((z) => Math.abs(z.x - tk.x) <= 1 && Math.abs(z.y - tk.y) <= 1)) continue;
    const canMove = !tk.abilityUsed;
    const canAct = !(tk.hasAttacked && tk.abilityUsed);
    if (!canAct) continue;

    const rc = canMove ? aiReachable(s, tk) : [];
    const moves = aiSampleMoves(s, tk, rc, cfg.maxMoves);

    if (!tk.hasAttacked && !tk.abilityUsed) {
      const ac = aiAttackCellsAt(s, tk, tk.x, tk.y);
      for (const [ax, ay] of ac) {
        if (!aiIsTargetCell(s, me, ax, ay)) continue;
        out.push({ type: "attack", tokenId: tk.id, target: [ax, ay] });
      }
    }

    for (const [mx, myy] of moves) {
      out.push({ type: "move", tokenId: tk.id, to: [mx, myy] });
      if (!tk.hasAttacked && !tk.abilityUsed) {
        const ac2 = aiAttackCellsAt(s, tk, mx, myy);
        for (const [ax, ay] of ac2) {
          if (!aiIsTargetCell(s, me, ax, ay)) continue;
          out.push({ type: "move_attack", tokenId: tk.id, to: [mx, myy], target: [ax, ay] });
        }
      }
      if (aiAbilityReady(s, tk)) {
        const opts = aiAbilityOptionsAt(s, me, tk, mx, myy);
        const best = aiBestAbilityOption(s, me, tk, mx, myy, opts, cfg);
        if (best) out.push({ type: "move_ability", tokenId: tk.id, to: [mx, myy], ability: best });
      }
    }

    if (aiAbilityReady(s, tk)) {
      const opts = aiAbilityOptionsAt(s, me, tk, tk.x, tk.y);
      const best = aiBestAbilityOption(s, me, tk, tk.x, tk.y, opts, cfg);
      if (best) out.push({ type: "ability", tokenId: tk.id, ability: best });
    }
  }
  return out;
}

function aiApplyPlan(s, me, p) {
  const tok = aiTok(s, p.tokenId);
  if (!tok) return;
  if (p.to) { tok.x = p.to[0]; tok.y = p.to[1]; tok.hasMoved = true; }
  if (p.type === "move") return;
  if (p.type === "attack" || p.type === "move_attack") {
    aiResolveAttack(s, tok, p.target[0], p.target[1]);
    return;
  }
  if (p.type === "ability" || p.type === "move_ability") {
    aiApplyAbility(s, tok, me, p.ability);
  }
}

function aiResolveAttack(s, tok, x, y) {
  const foe = aiOther(tok.player);
  const nexus = (s.objectivePos && s.objectivePos[foe]) || null;
  if (nexus && nexus.x === x && nexus.y === y && s.objectives) {
    const dmg = aiAttackValue(s, tok, null);
    s.objectives[foe] = Math.max(0, (s.objectives[foe] || 0) - dmg);
    return;
  }
  const target = (s.tokens || []).find((t) => !t.dead && t.x === x && t.y === y);
  if (target) aiApplyDamage(s, target, aiAttackValue(s, tok, target), tok);
}

/* Les ravageurs et assassins frappent plus fort : on bonifie leurs plans
   d'attaque pour que l'IA les préfère aux rôles moins offensifs. */
function aiRoleAttackBonus(charId) {
  const role = charById(charId).role;
  if (role === "ravageur") return 1.4;
  if (role === "assassin") return 1.15;
  return 0;
}

function aiScorePlan(s, me, p, cfg) {
  const s2 = aiCloneState(s);
  aiApplyPlan(s2, me, p);
  let sc = aiEvaluate(s2, me, cfg.aggro, cfg);
  if (p.type === "attack" || p.type === "move_attack") {
    const tok = (s.tokens || []).find((t) => t.id === p.tokenId);
    if (tok) sc += aiRoleAttackBonus(tok.charId) * (s.mode === "rampage" ? 1.35 : 1);
    if (s.mode === "quad") {
      /* En 4J, privilégier l'attaque dès qu'elle est possible, et finir une
         cible déjà blessée plutôt que disperser les dégâts. */
      sc += 0.7;
      const victim = p.target && (s.tokens || []).find(
        (t) => !t.dead && t.x === p.target[0] && t.y === p.target[1]
      );
      if (victim) {
        const mx = hpMax(victim);
        if (mx > 0 && victim.hp < mx) sc += 0.9 + 0.6 * (1 - victim.hp / mx);
        const support = (s.tokens || []).filter(
          (a) => !a.dead && a.player === me && a.id !== p.tokenId &&
            distanceCheb(a.x, a.y, victim.x, victim.y) <= 2
        ).length;
        sc += Math.min(2, support) * 0.3;
      }
    }
  }
  return sc;
}

function aiChoosePlan(me, diff) {
  if (AI_DEEP[diff] && !isQuad()) {
    aiReadTempo();
    return aiDeepPlan(aiLightClone(state), me, AI_DEEP[diff]);
  }
  if (diff === "confirme" || diff === "extreme") {
    aiReadTempo();
    return aiBestPlan(aiLightClone(state), me).plan;
  }
  const cfg = AI_DIFF[diff] || AI_DIFF.intermediaire;
  const s = aiCloneState(state);
  const plans = aiGeneratePlans(s, me, cfg);
  if (!plans.length) return null;
  const scored = plans.map((p) => ({
    p,
    sc: aiScorePlan(s, me, p, cfg) + (cfg.noise ? (Math.random() * 2 - 1) * cfg.noise : 0)
  }));
  scored.sort((a, b) => b.sc - a.sc);
  if (diff === "facile" && scored.length > 1 && Math.random() < 0.4) {
    return scored[Math.floor(Math.random() * scored.length)].p;
  }
  return scored[0].p;
}

/* ---------- Niveau Confirmé ----------
   Conseils de l'utilisateur, champion par champion. Pour chaque coup possible, on
   simule le résultat puis on regarde la meilleure réponse adverse : une
   équipe ne joue qu'un champion par tour, seul le pire coup compte vraiment. */

const AI_TRAITS = {
  abyss: ["protecteur"],
  xixz: ["protecteur", "chasseur"],
  vini: ["protecteur", "chasseur"],
  braut: ["chasseur"],
  jay: ["soutien"],
  ad: ["soutien"],
  koga: [],
  scrab: ["farceur", "chasseur"],
  cazou: ["farceur"],
  prince: ["farceur"]
};
const AI_TRAIT_BY_ROLE = { colosse: "protecteur", ravageur: "chasseur", assassin: "chasseur", soutien: "soutien", expert: "farceur" };
function aiHasTrait(charId, trait) {
  return (AI_TRAITS[charId] || [AI_TRAIT_BY_ROLE[charById(charId).role]]).indexOf(trait) >= 0;
}

/* Poids du jugement, réglés en faisant jouer l'IA contre elle-même. */
/* graze : un chasseur accepte un coup, pas un coup fatal. */
const AI_W = { life: 7, objMine: 1, objFoe: 1.5, danger: 0.8, spread: 0.15, graze: 0.5, chance: 0.35, near: 0.25, advice: 1, fire: 5, deep: 3.5, soon: 3, later: 0.25, push: 0.35, guard: 2.5, raid: 1.4, brink: 0.5, walk: 1, need: 1, pack: 1, ember: 2 };

/* Siège de l'histoire : réglé en parties entre IA (voir storySiege). */
const AI_SIEGE = { hurry: 5, gate: 2.5 };

/* Manches sans aucun coup porté : l'IA prend alors de plus en plus de risques,
   sinon deux équipes prudentes s'attendent sans fin. */
let aiTempo = { hits: 0, since: 1, wait: 0 };
function aiReadTempo() {
  const hits = Object.values(state.score || {}).reduce((sum, c) => sum + c.d, 0);
  if (hits !== aiTempo.hits || state.turnCount < aiTempo.since) aiTempo = { hits, since: state.turnCount, wait: 0 };
  aiTempo.wait = Math.min(8, Math.max(0, state.turnCount - aiTempo.since - 2));
}

function aiLightClone(s) {
  const c = Object.assign({}, s);
  c.log = [];
  c.score = {};
  c.tokens = s.tokens.map((t) => Object.assign({}, t, { buffs: Object.assign({}, t.buffs) }));
  c.objectives = Object.assign({}, s.objectives);
  ["guardZones", "arkWalls", "specialCells"].forEach((k) => { c[k] = (s[k] || []).map((o) => Object.assign({}, o)); });
  return c;
}

/* Tout ce qui suit travaille sur « state », remplacé par une copie (aiWithState). */
function aiCanHit(t, x, y) {
  const r = charById(t.charId).range;
  if (!inStraightLine(t.x, t.y, x, y, r)) return false;
  return hasClearLoS(t.x, t.y, x, y) && !inGuardZone(t.x, t.y) && !inGuardZone(x, y) && !lineCrossesGuardZone(t.x, t.y, x, y);
}
function aiCells(t) {
  return [[t.x, t.y]].concat(inGuardZone(t.x, t.y) ? [] : aiReach(t));
}
/* reachableFrom(), mêmes cases dans le même ordre, sur les passages déjà lus (aiRoads) :
   l'IA le demande des milliers de fois par décision. */
function aiReach(t) {
  const cols = GAME.map.cols, start = t.y * cols + t.x, max = movementOf(t);
  if (!aiRoads.length || aiRoadsKey !== aiRoadsNow() || !aiRoads[start].length) return reachableFrom(t.x, t.y, max, t.player);
  const seen = new Uint8Array(aiRoads.length), queue = [start], depth = [0], out = [];
  state.tokens.forEach((o) => { if (!o.dead) seen[o.y * cols + o.x] = 1; });
  seen[start] = 1;
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i];
    if (i) out.push([c % cols, (c / cols) | 0]);
    if (depth[i] >= max) continue;
    for (const road of aiRoads[c]) {
      const n = road[0];
      if (seen[n] || !aiRoads[n].length) continue;      // aucun passage : objectif
      seen[n] = 1;
      queue.push(n);
      depth.push(depth[i] + 1);
    }
  }
  return out;
}
function aiHitPower(t, target) {
  const c = charById(t.charId);
  if (!target) return c.atk + awakeBonus(t);
  let dmg = (t.buffs.braut ? (charById(target.charId).role === "colosse" ? 7 : 6) : c.atk) + awakeBonus(t);
  if (target.buffs.abyss) dmg = Math.floor(dmg / 2);
  if (aiPacifActive(state, target)) dmg = Math.max(0, dmg - 1);
  return Math.min(dmg, target.hp);
}

/* Meilleur coup que « team » pourrait porter à son prochain tour. */
function aiBestStrike(team, targets, objective, graze) {
  const worst = {};
  state.tokens.forEach((t) => {
    if (t.dead || t.player !== team || t.stunned > 0) return;
    const reach = charById(t.charId).range;
    const ox = t.x, oy = t.y, cells = aiCells(t);
    const reaches = (x, y) => cells.some(([cx, cy]) => {
      if (!(cx === x && Math.abs(cy - y) <= reach || cy === y && Math.abs(cx - x) <= reach)) return false;
      t.x = cx; t.y = cy;
      const ok = aiCanHit(t, x, y);
      t.x = ox; t.y = oy;
      return ok;
    });
    targets.forEach((m) => {
      const dmg = aiHitPower(t, m);
      let loss = dmg >= m.hp ? dmg + AI_W.life + charById(m.charId).atk : dmg * (aiHasTrait(m.charId, "chasseur") ? graze : 1);
      if (m.buffs.vini) loss -= dmg >= t.hp ? dmg + AI_W.life : dmg;      // reflet : l'attaquant le paie
      if (loss > (worst[m.id] || 0) && reaches(m.x, m.y)) worst[m.id] = loss;
    });
    if (objective) {
      const hp = state.objectives[objective.team];
      const loss = charById(t.charId).atk >= hp ? 500 : charById(t.charId).atk;
      if (loss > (worst.objective || 0) && reaches(objective.x, objective.y)) worst.objective = loss;
    }
  });
  const list = Object.values(worst).sort((a, b) => b - a);
  return (list[0] || 0) + AI_W.spread * list.slice(1).reduce((a, b) => a + b, 0);
}

function aiGap(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }

/* Le prochain palier de feu, s'il est proche : on quitte ces cases à temps.
   Un seul champion bouge par tour, il faut donc s'y prendre plusieurs manches avant. */
function aiSoonBurned() {
  const next = nextShrinkInfo();
  const out = new Map();
  const left = next ? next.round - state.turnCount : 99;
  const after = activeShrinkSchedule()[state.shrinkStep + 1];
  if (after && AI_W.later) shrinkCellsFor(after).forEach(([x, y]) => out.set(x + "," + y, AI_W.later));
  if (next && (AI_W.later || left <= AI_W.soon)) {
    shrinkCellsFor(next).forEach(([x, y]) => out.set(x + "," + y, left <= 1 ? 1.5 : left <= AI_W.soon ? 0.8 : AI_W.later * 2));
  }
  stormCells().forEach(([x, y]) => out.set(x + "," + y, 1.5));
  return out;
}

function aiJudge(me, soon) {
  const end = aiTerminalScore(state, me);
  if (end !== null) return end;
  const alive = state.tokens.filter((t) => !t.dead);
  const mine = alive.filter((t) => t.player === me), foes = alive.filter((t) => t.player !== me);
  const objective = !noReserveMode();
  const foe = aiOther(me);
  /* siège : une seule équipe a quelque chose à protéger */
  const nexus = objective && state.objectivePos[foe] ? Object.assign({ team: foe }, state.objectivePos[foe]) : null;
  const home = objective && state.objectivePos[me] ? Object.assign({ team: me }, state.objectivePos[me]) : null;
  const rush = storySiege() && me === "B" ? AI_SIEGE : { hurry: 0, gate: 1 };      // les assiégeants n'ont pas le temps d'attendre
  const bold = 1 + AI_W.push * Math.max(rush.hurry, aiTempo.wait);
  const worth = (t) => AI_W.life + charById(t.charId).atk + t.hp;
  const bench = (p) => (state.reserve[p] || []).reduce((sum, r) => sum + AI_W.life + charById(r.charId).atk + r.hp * 0.9, 0);
  let v = 0;
  mine.forEach((t) => { v += worth(t); });
  foes.forEach((t) => { v -= worth(t); });
  if (objective) {
    v += bench(me) - bench(foe);
    v += AI_W.objMine * state.objectives[me] - AI_W.objFoe * rush.gate * state.objectives[foe];
    /* les derniers PV d'un objectif valent plus cher */
    v += AI_W.brink * (Math.max(0, 8 - state.objectives[foe]) - Math.max(0, 8 - state.objectives[me]));
    v += AI_W.raid * rush.gate * aiPressure(mine, foes, nexus) - AI_W.guard * aiPressure(foes, mine, home);
  }
  /* un adversaire tué par ce coup compte encore ici : sinon l'éliminer passerait pour s'éloigner du combat */
  const marks = AI_W.walk ? state.tokens.filter((t) => t.player !== me && (!t.dead || aiFoesAlive.has(t.id))) : foes;
  const walk = AI_W.walk ? aiWalk(marks.map((t) => [t.x, t.y])) : null;

  const ring = me === "B" && AI_W.ember ? crystalRing() : [];
  mine.forEach((t) => {
    if (ring.some(([x, y]) => x === t.x && y === t.y)) v -= AI_W.ember;
    const near = foes.reduce((d, f) => Math.min(d, aiGap(t, f)), 99);
    const far = walk ? Math.min(30, walk[t.y * GAME.map.cols + t.x]) : near;      // pas réels, murs compris
    const goal = nexus ? Math.min(far, aiGap(t, nexus)) : far;
    const friends = mine.filter((a) => a !== t);
    const mate = friends.reduce((d, a) => Math.min(d, aiGap(t, a)), 99);
    const guard = aiHasTrait(t.charId, "protecteur");
    if (aiHasTrait(t.charId, "soutien")) {
      /* fragile : derrière l'équipe, mais assez près pour soigner */
      if (near < 5) v -= 0.4 * (5 - near);
      if (friends.length) v -= 0.3 * Math.max(0, mate - 2);
      v -= 0.05 * goal;
    } else {
      v -= AI_W.near * bold * (guard ? 1.3 : 1) * goal;
      if (friends.length) v -= 0.1 * Math.max(0, mate - 4);
    }
    if (guard) friends.forEach((a) => {
      /* protecteur : se tenir entre l'allié et l'adversaire qui le menace */
      if (aiHasTrait(a.charId, "protecteur")) return;
      const danger = foes.reduce((b, f) => (!b || aiGap(a, f) < aiGap(a, b) ? f : b), null);
      if (danger && aiGap(t, a) <= 4 && aiGap(t, danger) < aiGap(a, danger)) v += 0.4;
    });
    /* ne pas partir seul contre plusieurs : attendre que l'équipe suive */
    const crowd = foes.filter((f) => aiGap(t, f) <= 5).length - 1 - friends.filter((a) => aiGap(t, a) <= 5).length;
    if (crowd > 0) v -= AI_W.pack * crowd;
    if (t.charId === "xixz") {
      v += 0.45 * friends.filter((a) => distanceCheb(t.x, t.y, a.x, a.y) <= 1).length;
      if (near === 2) v += 0.5; else if (near < 2) v -= 0.5;
    }
    if (t.charId === "koga" && friends.some((a) => aiGap(t, a) <= 2 && (aiHasTrait(a.charId, "protecteur") || hpMax(a) > 10))) v += 0.6;
    if (t.charId === "scrab") v += near >= 3 ? 0.4 : near <= 1 ? -0.6 : 0;
    if (t.charId === "jay" && t.jayAura && !state.healingBlocked) mine.forEach((a) => {
      if (distanceCheb(t.x, t.y, a.x, a.y) <= 2) v += a.hp < hpMax(a) ? 0.7 : 0.1;
    });
    /* rester dans le feu coûte 1 PV par tour, et plus la sortie est loin, plus on y reste */
    if (isFire(t.x, t.y)) v -= Math.min(worth(t), AI_W.fire + AI_W.deep * aiFireDepth(t.x, t.y) + (t.hp <= 1 ? AI_W.life : 0));
    else if (soon.has(t.x + "," + t.y)) v -= soon.get(t.x + "," + t.y);
    else if (healCellKindAt(t.x, t.y) && t.hp < hpMax(t) && !state.healingBlocked) v += 0.8;
    if (t.poison > 0) v -= t.poison * 2;
  });
  foes.forEach((t) => {
    if (isFire(t.x, t.y)) v += 1.5;
    if (t.poison > 0) v += t.poison * 2;
    if (t.jayAura && !state.healingBlocked) v -= 1;
  });

  teamsForMode(state).forEach((p) => {
    if (p !== me) v -= AI_W.danger / bold * aiBestStrike(p, mine, home, AI_W.graze) * (p === foe ? 1 : 0.5);
  });
  return v + AI_W.chance * Math.min(30, aiBestStrike(me, foes, nexus, 1));
}

/* Nombre de pas pour sortir du feu, murs et vides compris (8 : aucune sortie
   proche). Plus c'est long, plus y être posé coûte cher. Calculé une fois par décision. */
let aiFireSteps = new Map();
let aiRoads = [];
let aiRoadsKey = "";
let aiSightLines = new Map();
let aiFoesAlive = new Set();
/* Ce qui peut changer les passages : lus de nouveau si l'un d'eux bouge. */
function aiRoadsNow() { return GAME.activeMap + "/" + (state.arkWalls || []).length + "/" + (state.specialCells || []).length + "/" + (state.guardZones || []).length; }
/* Passages entre cases voisines, murs et vides compris : lus une fois par décision. */
function aiReadRoads() {
  const { cols, rows } = GAME.map;
  aiRoads = [];
  aiRoadsKey = aiRoadsNow();
  aiSightLines = new Map();
  aiFoesAlive = new Set(state.tokens.filter((t) => !t.dead).map((t) => t.id));
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const next = [];
    if (isPassable(x, y) && !objectiveCellAt(x, y)) [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].forEach(([nx, ny]) => {
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || !isPassable(nx, ny) || edgeWalled(x, y, nx, ny)) return;
      next.push([ny * cols + nx, isFire(x, y) ? 3 : 1]);      // entrer ici depuis la voisine
    });
    aiRoads.push(next);
  }
}
/* Pas à faire depuis chaque case pour rejoindre l'une des cases « goals ». Traverser
   le feu compte triple ; les champions de « wall » bouchent le passage. */
function aiWalk(goals, wall) {
  const cols = GAME.map.cols, steps = new Array(aiRoads.length).fill(99), queue = [];
  const shut = new Uint8Array(aiRoads.length);
  if (wall) wall.forEach((t) => { shut[t.y * cols + t.x] = 1; });
  goals.forEach(([x, y]) => { const c = y * cols + x; steps[c] = 0; queue.push(c); });
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i], roads = aiRoads[c];
    for (let k = 0; k < roads.length; k++) {
      const n = roads[k][0], far = steps[c] + roads[k][1];
      if (far >= steps[n] || shut[n]) continue;
      steps[n] = far;
      queue.push(n);
    }
  }
  return steps;
}
/* Cases d'où l'on frappe un objectif, dans les quatre directions : relues avec les passages. */
function aiSights(objective, range) {
  const key = objective.x + "," + objective.y + "," + range;
  if (aiSightLines.has(key)) return aiSightLines.get(key);
  const { cols, rows } = GAME.map, lines = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => {
    const line = [];
    for (let i = 1; i <= range; i++) {
      const x = objective.x + dx * i, y = objective.y + dy * i;
      if (x < 0 || y < 0 || x >= cols || y >= rows || edgeWalled(x - dx, y - dy, x, y)) break;
      line.push([x, y, isPassable(x, y)]);
    }
    return line;
  });
  aiSightLines.set(key, lines);
  return lines;
}
/* Menace d'une équipe sur un objectif : plus ses champions sont à peu de tours d'une
   case d'où le frapper, plus elle est forte. Un accès bouché par un défenseur la
   fait tomber : c'est ainsi que l'IA tient les passages. */
function aiPressure(attackers, defenders, objective) {
  if (!objective || objective.x === undefined) return 0;       // aucun objectif posé
  const cols = GAME.map.cols, byRange = {};
  const hp = state.objectives[objective.team];
  let sum = 0;
  attackers.forEach((t) => {
    const c = charById(t.charId);
    const steps = byRange[c.range] || (byRange[c.range] = (() => {
      const goals = [];
      aiSights(objective, c.range).forEach((line) => {
        for (const [x, y, free] of line) {
          if (defenders.some((d) => d.x === x && d.y === y)) return;
          if (free) goals.push([x, y]);
        }
      });
      return aiWalk(goals, defenders);
    })());
    const far = steps[t.y * cols + t.x];
    if (far >= 99) return;
    sum += c.atk * (0.5 + 0.5 * t.hp / hpMax(t)) / (1 + far / c.mouvement);
  });
  return sum * (1 + AI_W.need * Math.pow(Math.max(0, 20 - hp) / 10, 2));
}
function aiReadFire() {
  aiReadRoads();
  const key = (c) => c[0] + "," + c[1];
  let edge = [];
  aiFireSteps = new Map();
  for (let y = 0; y < GAME.map.rows; y++) {
    for (let x = 0; x < GAME.map.cols; x++) if (isPassable(x, y) && !isFire(x, y) && !objectiveCellAt(x, y)) edge.push([x, y]);
  }
  edge.forEach((c) => aiFireSteps.set(key(c), 0));
  for (let d = 1; d < 8 && edge.length; d++) {
    const next = [];
    edge.forEach(([cx, cy]) => [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]].forEach((c) => {
      if (aiFireSteps.has(key(c)) || !isPassable(c[0], c[1]) || edgeWalled(cx, cy, c[0], c[1]) || objectiveCellAt(c[0], c[1])) return;
      aiFireSteps.set(key(c), d);
      next.push(c);
    }));
    edge = next;
  }
}
function aiFireDepth(x, y) { return aiFireSteps.get(x + "," + y) || 8; }

/* CAZOU : les cases utiles seulement — le feu, au plus loin de nous, ou sous nos coups. */
function aiCazouDrops(tk, enemy) {
  const mine = state.tokens.filter((t) => !t.dead && t.player === tk.player);
  const home = !noReserveMode() && state.objectivePos[tk.player];
  let fire = null, far = null, close = null, fs = 0, ds = -1, cs = 1e9;
  for (let y = Math.max(0, tk.y - 4); y <= Math.min(GAME.map.rows - 1, tk.y + 4); y++) {
    for (let x = Math.max(0, tk.x - 4); x <= Math.min(GAME.map.cols - 1, tk.x + 4); x++) {
      if (!cazouCellFree(x, y, tk.player)) continue;
      const p = { x, y }, gap = mine.reduce((d, t) => Math.min(d, aiGap(t, p)), 99) + (home ? aiGap(home, p) * 0.5 : 0);
      if (isFire(x, y)) { const depth = aiFireDepth(x, y) + gap * 0.01; if (depth > fs) { fs = depth; fire = [x, y]; } continue; }
      if (gap > ds) { ds = gap; far = [x, y]; }
      const sum = mine.reduce((d, t) => d + aiGap(t, p), 0);
      if (sum < cs) { cs = sum; close = [x, y]; }
    }
  }
  return [fire, far, close].filter(Boolean).map((cell) => ({ targetCell: [enemy.x, enemy.y], cell }));
}

/* Ce que l'utilisateur conseille pour chaque capacité, une fois le champion sur sa case. */
function aiAdvice(tk, ab, me) {
  const max = (t) => hpMax(t);
  const alive = state.tokens.filter((t) => !t.dead);
  const mine = alive.filter((t) => t.player === me), foes = alive.filter((t) => t.player !== me);
  const near = foes.reduce((d, f) => Math.min(d, aiGap(tk, f)), 99);
  const target = ab.cell && alive.find((t) => t.x === ab.cell[0] && t.y === ab.cell[1]);
  const foeObj = !noReserveMode() && state.objectivePos[aiOther(me)];
  switch (tk.charId) {
    case "abyss": return near <= 2 ? -3 : 2;
    case "braut": return near <= 3 || foeObj && aiGap(tk, foeObj) <= 3 ? -2 : 2.2;
    case "vini": return near <= 5 ? 2.2 : 1;
    case "jay": {
      const hurt = mine.reduce((sum, a) => sum + (distanceCheb(tk.x, tk.y, a.x, a.y) <= 2 ? Math.min(4, max(a) - a.hp) : 0), 0);
      return state.healingBlocked || hurt < 1 ? -4 : 0.8 + 0.5 * Math.min(8, hurt);
    }
    case "ad": {
      if (!target || state.healingBlocked) return -9;
      const healed = Math.min(4, max(target) - target.hp);
      return healed < 3 ? -2 : target === tk ? 0 : 1 + (target.hp <= 4 ? 1 : 0);
    }
    case "scrab": return target ? 0.3 + 0.25 * charById(target.charId).atk : 0;
    case "cazou": {
      if (!isFire(ab.cell[0], ab.cell[1])) return 0;
      const victim = alive.find((t) => t.x === ab.targetCell[0] && t.y === ab.targetCell[1]);
      const slow = victim && charById(victim.charId).mouvement <= 2;
      return Math.min(5, aiFireDepth(ab.cell[0], ab.cell[1])) + (slow ? 2 : 0);
    }
    case "prince": {
      /* seulement contre un adversaire affaibli qui pourrait se soigner */
      const healer = foes.some((f) => f.charId === "jay" || f.charId === "ad" && f.cd <= 1);
      const weak = foes.some((f) => f.hp <= max(f) * 0.4 && (healer || f.charId === "koga"));
      const need = mine.some((a) => a.charId === "jay" || a.charId === "ad")
        ? mine.filter((a) => a.hp <= max(a) * 0.5).length : 0;
      return weak ? 3.5 - 1.5 * need : -6;
    }
    default: return null;
  }
}

/* Tous les coups d'une équipe, avec le feu traversé pour atteindre chaque case. */
function aiAllPlans(me) {
  const plans = [];
  const foe = aiOther(me);
  const nexus = !noReserveMode() && state.objectivePos[foe];
  const marks = state.tokens.filter((t) => !t.dead && t.player !== me).map((t) => [t.x, t.y]);
  if (nexus) marks.push([nexus.x, nexus.y]);
  state.tokens.filter((t) => !t.dead && t.player === me).forEach((tk) => {
    if ((state.activatedTokenIds || []).indexOf(tk.id) >= 0 || tk.stunned > 0 || inGuardZone(tk.x, tk.y)) return;
    const ox = tk.x, oy = tk.y, cells = aiCells(tk);
    const burnt = {};
    if (cells.some(([x, y]) => isFire(x, y))) cells.slice(1).forEach(([x, y]) => {
      burnt[x + "," + y] = (pathTo(tk, x, y) || []).slice(1).filter(([px, py]) => isFire(px, py)).length;
    });
    const ready = aiAbilityReady(state, tk);
    cells.forEach(([x, y], i) => {
      const base = { tokenId: tk.id, burn: burnt[x + "," + y] || 0 };
      if (base.burn >= tk.hp) return;
      if (i) { base.to = [x, y]; plans.push(Object.assign({ type: "move" }, base)); }
      tk.x = x; tk.y = y;
      marks.forEach((m) => {
        if (!aiCanHit(tk, m[0], m[1])) return;
        plans.push(Object.assign({ type: i ? "move_attack" : "attack", target: m }, base));
        /* frapper puis se replier */
        if (!i) cells.slice(1).forEach(([rx, ry]) => {
          const burn = burnt[rx + "," + ry] || 0;
          if (burn < tk.hp) plans.push({ type: "attack_move", tokenId: tk.id, target: m, retreat: [rx, ry], burn });
        });
      });
      if (ready && !(i && tk.charId === "rapido")) {
        const options = tk.charId === "cazou"
          ? [].concat(...state.tokens.filter((t) => !t.dead && t.player !== me && cazouInRange5(tk, t) && !inGuardZone(t.x, t.y)).map((t) => aiCazouDrops(tk, t)))
          : aiAbilityOptions(state, me, tk).map((o) => o.ability);
        options.forEach((ability) => plans.push(Object.assign({ type: i ? "move_ability" : "ability", ability }, base)));
      }
      tk.x = ox; tk.y = oy;
    });
  });
  return plans;
}

function aiRatePlan(s, me, p, soon) {
  const s2 = aiLightClone(s);
  return aiWithState(s2, () => aiPlayPlan(s2, me, p) + aiJudge(me, soon));
}
/* Joue le coup dans la copie en cours ; rend l'intérêt propre du geste. */
function aiPlayPlan(s2, me, p) {
    const tk = aiTok(s2, p.tokenId);
    let extra = 0;
    if (p.burn) tk.hp -= p.burn;
    if (p.to) {
      tk.x = p.to[0]; tk.y = p.to[1];
      if (healCellKindAt(tk.x, tk.y) && !s2.healingBlocked) tk.hp = Math.min(hpMax(tk), tk.hp + 1);
    }
    if (p.target) {
      aiResolveAttack(s2, tk, p.target[0], p.target[1]);
      if (aiHasTrait(tk.charId, "chasseur")) extra += 0.5;
      if (p.retreat && !tk.dead) { tk.x = p.retreat[0]; tk.y = p.retreat[1]; }
    } else if (p.ability) {
      const advice = aiAdvice(tk, p.ability, me);
      const usual = aiApplyAbility(s2, tk, me, p.ability);
      extra += advice === null ? usual * 0.5 : advice * AI_W.advice;
    }
    return extra;
}

function aiBestPlan(s, me) {
  return aiWithState(s, () => {
    const soon = aiSoonBurned();
    aiReadFire();
    let best = { plan: null, score: aiJudge(me, soon) };      // passer son tour reste possible
    aiAllPlans(me).forEach((p) => {
      const score = aiRatePlan(s, me, p, soon) + Math.random() * 0.05;
      if (score > best.score) best = { plan: p, score };
    });
    return best;
  });
}

/* ---------- Anticipation (Confirmé et Extrême) ----------
   Les « keep » meilleurs coups sont joués jusqu'au bout : la vraie réponse de
   l'adversaire, puis notre meilleure riposte, puis le jugement de la position.
   S'arrêter à la réponse adverse compterait le danger deux fois : l'IA devenait
   craintive et perdait (41 % en Objectif). « trust » : part de cette anticipation
   dans le choix. Contre l'ancien Confirmé (tools/ia/duel.js, 120 parties) : 80 %.
   À 4 équipes, le Confirmé garde le jugement simple (aiBestPlan). */
const AI_DEEP = { confirme: { keep: 3, trust: 0.85 }, extreme: { keep: 6, trust: 0.85 } };
function aiDeepPlan(s, me, deep) {
  return aiWithState(s, () => {
    const soon = aiSoonBurned(), foe = aiOther(me);
    aiReadFire();
    const list = aiAllPlans(me).map((plan) => ({ plan, score: aiRatePlan(s, me, plan, soon) + Math.random() * 0.05 }));
    list.push({ plan: null, score: aiJudge(me, soon) });
    list.sort((a, b) => b.score - a.score);
    let best = null;
    list.slice(0, deep.keep).forEach((c) => {
      const s2 = aiLightClone(s);
      const after = aiWithState(s2, () => {
        const extra = c.plan ? aiPlayPlan(s2, me, c.plan) : 0;
        if (aiTerminalScore(s2, me) !== null) return aiJudge(me, soon) + extra;
        aiPassTurn(s2, me, foe);
        const reply = aiTopPlan(s2, foe, soon);
        if (reply.plan) aiPlayPlan(s2, foe, reply.plan);
        if (aiTerminalScore(s2, me) !== null) return aiJudge(me, soon) + extra;
        aiPassTurn(s2, foe, me);
        return aiTopPlan(s2, me, soon).score + extra;
      });
      const score = deep.trust * after + (1 - deep.trust) * c.score;
      if (!best || score > best.score) best = { plan: c.plan, score };
    });
    return best.plan;
  });
}
/* Meilleur coup d'une équipe dans la copie en cours, passer compris. */
function aiTopPlan(s, team, soon) {
  let best = { plan: null, score: aiJudge(team, soon) };
  aiAllPlans(team).forEach((plan) => {
    const score = aiRatePlan(s, team, plan, soon);
    if (score > best.score) best = { plan, score };
  });
  return best;
}
/* Changement de tour dans une copie : ce que endPlayerTurn() fait aux champions. */
function aiPassTurn(s, from, to) {
  s.activatedTokenIds = [];
  s.tokens.forEach((t) => {
    if (t.player === from) t.stunned = 0;
    if (t.player !== to || t.dead) return;
    t.hasMoved = t.hasAttacked = t.abilityUsed = false;
    t.movLeft = null;
    if (!(t.rainActive && s.healingBlocked)) t.cd = Math.max(0, t.cd - 1);
    if (t.jayAura && !s.healingBlocked) s.tokens.forEach((a) => {
      if (!a.dead && a.player === to && distanceCheb(t.x, t.y, a.x, a.y) <= 2) a.hp = Math.min(hpMax(a), a.hp + 1);
    });
    const hurt = (t.poison || 0) + (isFire(t.x, t.y) ? 1 : 0);
    if (hurt) aiApplyDamage(s, t, hurt, null, true);
  });
}

/* Changer un blessé menacé ne coûte pas l'action du tour : on compare avec et sans. */
function aiChooseSwap(me) {
  if (noReserveMode() || swapCooldown(me) > 0 || !(state.reserve[me] || []).length) return null;
  const hurt = state.tokens.filter((t) => !t.dead && t.player === me && t.hp <= hpMax(t) * 0.45 && swapStatus(t).ready);
  if (!hurt.length) return null;
  aiReadTempo();
  const tk = hurt.sort((a, b) => a.hp - b.hp)[0];
  const s = aiLightClone(state);
  const stay = aiBestPlan(s, me).score;
  const cell = aiPickSpawnCell(me, tk.id);
  if (!cell) return null;
  let best = null;
  state.reserve[me].forEach((r, idx) => {
    if (r.hp <= tk.hp + 2) return;
    const s2 = aiLightClone(state);
    s2.reserve = Object.assign({}, state.reserve, { [me]: state.reserve[me].filter((_, i) => i !== idx).concat({ charId: tk.charId, hp: tk.hp }) });
    const t2 = aiTok(s2, tk.id);
    Object.assign(t2, { charId: r.charId, x: cell[0], y: cell[1], hp: r.hp, cd: 0, poison: 0, jayAura: false, rainActive: false, buffs: {} });
    const score = aiBestPlan(s2, me).score;
    if (score > stay + 1.5 && (!best || score > best.score)) best = { score, idx, tokenId: tk.id, cell };
  });
  return best;
}

/* Dernière volonté de KOGA, selon les conseils de l'utilisateur. */
function aiKogaTile(x, y, player) {
  const here = { x, y };
  const mine = state.tokens.filter((t) => !t.dead && t.player === player);
  const foes = state.tokens.filter((t) => !t.dead && t.player !== player);
  const missing = mine.reduce((sum, t) => sum + (aiGap(t, here) <= 5 ? hpMax(t) - t.hp : 0), 0);
  const near = foes.reduce((d, f) => Math.min(d, aiGap(f, here)), 99);
  if (near > 2 && missing >= 5 && !isBurned(x, y)) return "heal";
  if (near > 2 && mine.some((t) => charById(t.charId).mouvement <= 2 && aiGap(t, here) <= 4)) return "speed";
  const home = !noReserveMode() && state.objectivePos[player];
  return home && aiGap(home, here) <= 4 ? "block" : near <= 2 ? "fire" : "block";
}

/* ---------- Exécution (uniquement via les fonctions du jeu) ---------- */

/* Rythme volontairement ralenti : on voit le déplacement, puis l'attaque ou
   la capacité dans un second temps, au lieu d'un enchaînement instantané. */
const AI_TURN_START_MS = 500;
const AI_PLAN_START_MS = 250;
const AI_MOVE_PAUSE_MS = 850;
const AI_ACTION_PAUSE_MS = 650;

function aiPause(ms) {
  return new Promise((res) => setTimeout(res, ms));
}

function aiWaitIdle() {
  return new Promise((res) => {
    let t0 = Date.now();
    (function loop() {
      /* Les choix d'un joueur (remplaçant, case de KOGA) n'ont pas de limite ici. */
      const human = pendingReplaceChoice || pendingDeathTile || humanReplacing() || !lanMode && playerOut();
      if (human) t0 = Date.now();
      else if ((!busy && !pendingAbility) || Date.now() - t0 > 8000) return res();
      setTimeout(loop, 50);
    })();
  });
}

async function aiPerformAttack(id, x, y) {
  const t = tokenById(id);
  if (!t || t.dead) return;
  selectedTokenId = id;
  attackAt(x, y);
  await aiWaitIdle();
}

async function aiPerformAbility(id, ability) {
  const t = tokenById(id);
  if (!t || t.dead) return;
  selectedTokenId = id;
  renderBoard();
  if (t.charId === "calix" && ability.calixType) aiAutoChoice = ability.calixType;
  if (t.charId === "moms" && ability.amount) aiAutoChoice = ability.amount;
  await useAbility(id);
  if (state.winner) return;
  if (!pendingAbility) return; // capacité auto (guard, abyss…) ou se7en mort de son dé
  if (!ability.cell) { pendingAbility = null; return; }
  if (pendingAbility.type === "cazou" && !pendingAbility.selected) {
    if (!ability.targetCell) { pendingAbility = null; return; }
    /* 1er clic : saisir le champion adverse. Cela ne met pas busy et laisse
       pendingAbility actif -> surtout PAS de aiWaitIdle ici (il attendrait 8 s). */
    resolvePendingOnCell(ability.targetCell[0], ability.targetCell[1]);
    if (!pendingAbility || !pendingAbility.selected) { pendingAbility = null; return; }
  }
  await resolvePendingOnCell(ability.cell[0], ability.cell[1]);
  /* Case refusée par la règle : on renonce, sinon chaque attente durerait 8 s. */
  if (pendingAbility && !busy) { pendingAbility = null; renderBoard(); }
  await aiWaitIdle();
}

async function aiRapidoFollowUp(id) {
  let t = tokenById(id);
  if (!t || t.dead || t.charId !== "rapido" || !t.flurry) return;
  await aiWaitIdle();
  t = tokenById(id);
  if (!t || t.dead || !t.flurry) return;
  const targets = attackCellsOf(t).filter(([ax, ay]) => aiIsTargetCellReal(t.player, ax, ay));
  if (targets.length) {
    await aiPerformAttack(id, targets[0][0], targets[0][1]);
    return;
  }
  const rc = reachableFrom(t.x, t.y, movementBudget(t), t.player);
  let best = null;
  for (const [mx, myy] of rc) {
    const ox = t.x, oy = t.y;
    t.x = mx; t.y = myy;
    const ac = attackCellsOf(t);
    t.x = ox; t.y = oy;
    if (ac.filter(([ax, ay]) => aiIsTargetCellReal(t.player, ax, ay)).length) { best = [mx, myy]; break; }
  }
  if (best) {
    moveToken(id, best[0], best[1]);
    await aiWaitIdle();
  }
  const t2 = tokenById(id);
  if (t2 && !t2.dead) {
    const tg = attackCellsOf(t2).filter(([ax, ay]) => aiIsTargetCellReal(t2.player, ax, ay));
    if (tg.length) await aiPerformAttack(id, tg[0][0], tg[0][1]);
  }
}

async function aiExecutePlan(plan) {
  const tok = tokenById(plan.tokenId);
  if (!tok || tok.dead) return;
  selectedTokenId = tok.id;
  reachable = [];
  attackCells = [];
  renderBoard();

  if (plan.to) {
    moveToken(plan.tokenId, plan.to[0], plan.to[1]);
    await aiWaitIdle();
    if (state.winner) return;
    /* On laisse le déplacement visible avant l'attaque ou la capacité. */
    await aiPause(AI_MOVE_PAUSE_MS);
    if (state.winner) return;
  }

  if (plan.type === "attack" || plan.type === "move_attack") {
    await aiPerformAttack(plan.tokenId, plan.target[0], plan.target[1]);
    await aiWaitIdle();
    if (state.winner) return;
    await aiRapidoFollowUp(plan.tokenId);
    return;
  }

  if (plan.type === "ability" || plan.type === "move_ability") {
    await aiPerformAbility(plan.tokenId, plan.ability);
    await aiWaitIdle();
    if (state.winner) return;
    await aiRapidoFollowUp(plan.tokenId);
    return;
  }

  if (plan.type === "attack_move") {
    await aiPerformAttack(plan.tokenId, plan.target[0], plan.target[1]);
    await aiWaitIdle();
    await aiPause(AI_ACTION_PAUSE_MS);
    const t = tokenById(plan.tokenId);
    if (state.winner || !t || t.dead || !pathTo(t, plan.retreat[0], plan.retreat[1])) return;
    moveToken(plan.tokenId, plan.retreat[0], plan.retreat[1]);
    await aiWaitIdle();
    return;
  }

  /* Simple déplacement : si une attaque vient de s'ouvrir, on en profite.
     Le Confirmé l'a déjà comparée : s'il ne frappe pas, c'est voulu. */
  if (plan.type === "move" && !aiStrong()) {
    const t = tokenById(plan.tokenId);
    if (t && !t.dead && !t.hasAttacked && !t.abilityUsed) {
      const ac = attackCellsOf(t).filter(([ax, ay]) => aiIsTargetCellReal(t.player, ax, ay));
      if (ac.length) {
        await aiPerformAttack(plan.tokenId, ac[0][0], ac[0][1]);
        await aiWaitIdle();
        if (state.winner) return;
        await aiRapidoFollowUp(plan.tokenId);
      }
    }
  }
}

/* ---------- Boucle de tour IA ---------- */

function aiScheduleTurn() {
  if (!aiMode || !isAiTeam(state.turn) || state.winner) return;
  if (aiRunning) return;
  aiRunning = true;
  setTimeout(aiTurnLoop, AI_TURN_START_MS);
}

/* Premier tour de la partie : l'ordinateur laisse passer le survol du plateau.
   En ligne, le serveur ne le voit pas : durée fixe. Jamais plus de 6 s. */
const OPENING_MS = 4500;
async function openingPause() {
  if ((state.turnCount || 1) !== 1 || state.turn !== activeTeams()[0] || (state.activatedTokenIds || []).length || tutorial) return;
  if (lanMode) { await aiPause(OPENING_MS); return; }
  for (let i = 0; i < 60 && window.LuxView && LuxView.opening; i++) await aiPause(100);
}
async function aiTurnLoop() {
  const me = state.turn;
  try {
    if (!aiMode || !isAiTeam(me) || state.winner || state.phase !== "playing") {
      return;
    }
    await aiWaitIdle();
    await openingPause();
    if (state.winner) return;

    /* Mode 4J : l'IA dispose de 2 actions par tour. On enchaîne les plans
       jusqu'à épuisement des actions ou absence de plan jouable. La boucle
       s'arrête aussi si aucune action nouvelle n'a été consommée (sécurité). */
    const maxActions = maxActionsPerTurn();
    let acted = 0;
    while (acted < maxActions && state.turn === me && !state.winner &&
           state.phase === "playing" && currentActionsLeft() > 0) {
      await aiPause(AI_PLAN_START_MS);
      if (state.winner || state.turn !== me || state.phase !== "playing") break;
      if (aiStrong()) {
        const swap = aiChooseSwap(me);
        if (swap) {
          pendingSpawn = { mode: "swap", player: me, reserveIdx: swap.idx, tokenId: swap.tokenId };
          commitSpawnPlacement(swap.cell[0], swap.cell[1]);
          await aiPause(AI_MOVE_PAUSE_MS);
          if (state.winner) break;
        }
      }
      const before = currentActionsLeft();
      const plan = aiChoosePlan(me, aiDifficulty);
      if (!plan) break;
      await aiExecutePlan(plan);
      await aiWaitIdle();
      if (state.winner) return;
      acted++;
      if (currentActionsLeft() >= before) break;
      /* Pause entre deux actions (ou avant de rendre la main) pour que
         l'attaque / la capacité reste lisible. */
      await aiPause(AI_ACTION_PAUSE_MS);
      if (state.winner || state.turn !== me) break;
    }
    if (state.winner) return;

    pushUndo();
    endPlayerTurn(); // passe au tour suivant ; l'IA suivante sera replanifiée
  } catch (e) {
        try { pendingAbility = null; } catch (e3) {}
    try { if (state.turn === me && !state.winner) { aiRunning = false; endPlayerTurn(); } } catch (e4) {}
  } finally {
    aiRunning = false;
    renderBoard();
    /* endPlayerTurn a pu passer le tour à une autre équipe IA pendant que
       aiRunning était encore vrai : on la relance ici. */
    if (aiMode && isAiTeam(state.turn) && !state.winner && state.phase === "playing") aiScheduleTurn();
  }
}

/* ---------- Placement IA ---------- */

function aiOnGameStart() {
  aiRunning = false;
  aiMaybeSchedulePlacement();
}

function aiMaybeSchedulePlacement() {
  if (!aiMode || state.phase !== "placement") return;
  const p = state.placingPlayer;
  if (!isAiTeam(p) || state.placement[p]) return;
  if (aiRunning) return;
  aiRunning = true;
  setTimeout(aiPlacementStep, 350);
}

function aiChoosePlacementCell() {
  const player = state.placingPlayer;
  let cells = GAME.startZones[player].filter(([x, y]) => {
    if (!isPassable(x, y, player)) return false;
    if (state.tokens.some((t) => !t.dead && t.x === x && t.y === y)) return false;
    if (state.objectivePos) {
      const blocked = activeTeams().some((p) => {
        const o = state.objectivePos[p];
        return o && o.x === x && o.y === y;
      });
      if (blocked) return false;
    }
    return true;
  });
  if (!cells.length) return null;
  const cols = (GAME.map && GAME.map.cols) || 15;
  const rows = (GAME.map && GAME.map.rows) || 10;
  const centerY = (rows - 1) / 2;
  /* « front » = à quel point la case est proche de l'ennemi (grand = devant). */
  const front = ([x]) => (player === "A" ? x : cols - 1 - x);
  const minFront = Math.min.apply(null, cells.map(front));
  if (state.placingStage === "objective") {
    const diff = aiDifficulty;
    const mapCx = (cols - 1) / 2;
    if (diff === "facile") {
      /* Facile : objectif au centre de la zone (facile à atteindre). */
      const zx = cells.reduce((sum, c) => sum + c[0], 0) / cells.length;
      cells.sort((a, b) => {
        const da = Math.abs(a[0] - zx) + Math.abs(a[1] - centerY);
        const db = Math.abs(b[0] - zx) + Math.abs(b[1] - centerY);
        return da - db;
      });
      return cells[0];
    }
    if (diff === "intermediaire") {
      /* Intermédiaire : au fond de la zone, mais jamais là où le feu arrive
         dans les premiers paliers (il y perdait l'essentiel de ses PV). */
      const early = new Set([].concat(...activeShrinkSchedule().slice(0, 4).map(shrinkCellsFor)).map(String));
      const safe = cells.filter((c) => !early.has(String(c)));
      if (safe.length) cells.splice(0, cells.length, ...safe);
      const minFront = Math.min.apply(null, cells.map(front));
      cells.sort((a, b) => {
        const da = Math.abs(front(a) - minFront);
        const db = Math.abs(front(b) - minFront);
        return (da - db) || (Math.abs(a[1] - centerY) - Math.abs(b[1] - centerY));
      });
      return cells[0];
    }
      /* Confirmé : case de la zone la plus proche du centre de la map (colonne
         avant, ligne centrale) -> le feu gagne depuis les bords, l'objectif est
         donc brûlé le plus tard possible.
         On privilégie aussi les cases « cachées » par les murs.
         Un mur adjacent coupe une ligne de tir : moins l'objectif est exposé,
         moins il est attaquable. */
      const wallAt = (x, y) => {
        if (x < 0 || y < 0 || x >= cols || y >= rows) return true;
        return !!(GAME.map.tiles[y] && GAME.map.tiles[y][x] === 1);
      };
      const cover = ([x, y]) =>
        (wallAt(x - 1, y) ? 1 : 0) + (wallAt(x + 1, y) ? 1 : 0) +
        (wallAt(x, y - 1) ? 1 : 0) + (wallAt(x, y + 1) ? 1 : 0);
      const distCenter = (c) => Math.abs(c[0] - mapCx) + Math.abs(c[1] - centerY);
      if (aiStrong()) {
        cells.sort((a, b) => {
          const da = distCenter(a) - 1.0 * cover(a);
          const db = distCenter(b) - 1.0 * cover(b);
          return (da - db) || (distCenter(a) - distCenter(b));
        });
        return cells[0];
      }
      cells.sort((a, b) => (distCenter(a) - distCenter(b)) || (a[1] - b[1]));
      return cells[0];
  }
  /* Champions : formation VERTICALE le long de la colonne avant (la plus proche
     du centre), pour être dans le jeu dès le début. Les soutiens sont posés une
     colonne derrière les combattants pour rester protégés. */
  cells = awayFromCrystal(player, cells);
  const queue = (state.placingQueue && state.placingQueue[player]) || [];
  const champId = queue[0];
  const role = champId ? charById(champId).role : "ravageur";
  const isSupport = role === "soutien" || role === "expert";
  const maxFrontCell = cells.reduce((m, c) => Math.max(m, front(c)), -Infinity);
  const target = isSupport ? Math.max(minFront, maxFrontCell - 1) : maxFrontCell;
  cells.sort((a, b) => {
    const da = Math.abs(front(a) - target);
    const db = Math.abs(front(b) - target);
    if (da !== db) return da - db;
    return Math.abs(a[1] - centerY) - Math.abs(b[1] - centerY);
  });
  return cells[0];
}

function aiPlacementStep() {
  try {
    const me = state.placingPlayer;
    if (!aiMode || state.phase !== "placement" || !isAiTeam(me) || state.placement[me]) {
      aiRunning = false;
      return;
    }
    const cell = aiChoosePlacementCell();
    if (!cell) { aiRunning = false; return; }
    placeAt(cell[0], cell[1]);
    aiRunning = false;
    const next = state.placingPlayer;
    if (state.phase === "placement" && isAiTeam(next) && !state.placement[next]) {
      aiRunning = true;
      setTimeout(aiPlacementStep, 280);
    } else {
      aiMaybeSchedulePlacement();
    }
  } catch (e) {
    aiRunning = false;
  }
}

/* ---------- Remplacement automatique (mort d'un champion IA) ---------- */

function aiPickSpawnCell(player, excludeTokenId) {
  const me = player || aiPlayer;
  let cells = awayFromCrystal(me, freeSpawnCells(me, excludeTokenId));
  if (!cells.length) return null;
  const cool = cells.filter(([x, y]) => !isFire(x, y));      // un remplaçant n'entre pas dans le feu
  if (cool.length) cells = cool;
  else {                                                       // tout brûle : la case la plus proche d'une sortie
    aiReadFire();
    const least = Math.min.apply(null, cells.map(([x, y]) => aiFireDepth(x, y)));
    cells = cells.filter(([x, y]) => aiFireDepth(x, y) === least);
  }
  const foe = aiOther(me);
  const nexus = state.objectivePos && state.objectivePos[foe];
  if (nexus) {
    cells.sort((a, b) => distanceCheb(a[0], a[1], nexus.x, nexus.y) - distanceCheb(b[0], b[1], nexus.x, nexus.y));
    return cells[0];
  }
  const enemies = state.tokens.filter((t) => !t.dead && t.player !== me);
  if (enemies.length) {
    let cx = 0, cy = 0;
    enemies.forEach((t) => { cx += t.x; cy += t.y; });
    cx = Math.round(cx / enemies.length); cy = Math.round(cy / enemies.length);
    cells.sort((a, b) => distanceCheb(a[0], a[1], cx, cy) - distanceCheb(b[0], b[1], cx, cy));
    return cells[0];
  }
  return cells[0];
}

function aiReplaceOnDeath(deadToken) {
  const player = deadToken.player;
  const reserve = state.reserve[player] || [];
  if (!reserve.length) return;
  const cell = aiPickSpawnCell(player);
  if (!cell) return;
  let idx = 0, best = -Infinity;
  reserve.forEach((r, i) => {
    const c = charById(r.charId);
    let sc = c.atk * 2 + r.hp * 0.4 + c.mouvement;
    if (c.role === "soutien") sc += 2;
    if (c.role === "colosse") sc += 1;
    if (sc > best) { best = sc; idx = i; }
  });
  const kept = pendingSpawn;                 // un joueur est peut-être en train de poser le sien
  pendingSpawn = { mode: "replace", player, reserveIdx: idx, tokenId: deadToken.id };
  commitSpawnPlacement(cell[0], cell[1]);
  pendingSpawn = kept;
}

/* ---------- Constitution de l'équipe IA ---------- */

/* Paires signature que l'IA cherche à composer (quand c'est légal pour le mode).
   L'IA garde une large part d'aléatoire : le but est d'apprendre plusieurs
   personnages, pas de rejouer toujours les mêmes combos. */
const AI_COMBOS = [["calix", "ark"], ["prince", "ranium"], ["koga", "betta"], ["cazou", "fakie"]];

/* Tire une équipe sans doublon interne : un même champion ne revient pas
   deux fois dans la même équipe. Les doublons avec l'équipe adverse restent
   possibles car le vivier complet est passé à chaque appel. ~45 % des équipes
   essaient de poser une paire signature. */
function aiPickTeam(pool, size, rolePool) {
  const src = (pool || []).slice();
  if (!src.length) return [];
  const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const roles = (rolePool && rolePool.length ? rolePool.slice() : CLASS_ORDER.slice());
  for (let i = roles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [roles[i], roles[j]] = [roles[j], roles[i]];
  }
  const team = [];
  const usedRoles = () => team.map(charRole);
  if (Math.random() < 0.45) {
    const legal = AI_COMBOS.filter(([a, b]) =>
      a !== b && src.indexOf(a) >= 0 && src.indexOf(b) >= 0 && charRole(a) !== charRole(b)
    );
    if (legal.length) {
      const pair = rand(legal);
      team.push(pair[0], pair[1]);
    }
  }
  for (const role of roles) {
    if (team.length >= size) break;
    if (usedRoles().indexOf(role) >= 0) continue;
    const options = src.filter((id) => charRole(id) === role && team.indexOf(id) < 0);
    if (options.length) team.push(rand(options));
  }
  while (team.length < size) {
    const remaining = src.filter((id) => team.indexOf(id) < 0 && usedRoles().indexOf(charRole(id)) < 0);
    if (!remaining.length) break;
    team.push(rand(remaining));
  }
  return normalizeTeam(team, size);
}

function aiBuildTeam(player) {
  assignTeam(player, aiPickTeam(GAME.characters.map((c) => c.id), teamSizeTarget(), CLASS_ORDER.slice()));
}

/* ---------- Titulaires de l'IA ---------- */

function aiPickStartersInDialog() {
  aiTeams.forEach((player) => {
    const chips = Array.prototype.slice.call(
      document.querySelectorAll(`.starter-chip[data-player="${player}"]`)
    );
    if (!chips.length) return;
    const shuffled = chips.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    /* Confirmé : toujours un protecteur devant et un soutien derrière. */
    if (aiStrong()) {
      const rank = (chip) => (["colosse", "soutien"].indexOf(charRole(chip.dataset.id)) >= 0 ? 0 : 1);
      shuffled.sort((a, b) => rank(a) - rank(b));
    }
    const n = Math.min(3, chips.length);
    for (let i = 0; i < n; i++) shuffled[i].classList.add("picked");
  });
  updateStarterConfirm();
}

/* ---------- Partie contre l'IA ---------- */

function aiSetupGame(mapId, mode, method) {
  if (!aiTeams.length) setAiTeams(["B"]);
  aiRunning = false;
  aiAutoChoice = undefined;
  setActiveMap(mapId);
  state = defaultState();
  state.mode = mode === "rampage" ? "rampage" : "classic";
  undoStack = [];
  selectedTokenId = null;
  reachable = [];
  attackCells = [];
  pendingAbility = null;
  pendingSpawn = null;
  pendingReplaceChoice = null;
  replaceQueue = [];
  pendingDeathTile = null;
  save();
  renderDecks();
  if (method === "random") {
    state.decks = teamMap([]);
    assignTeam("A", randomTeam(teamSizeTarget(), null));
    state.decks.B = aiChooseTeamAgainst(state.decks.A);
    buildMode = null;
    renderBuild();
    save();
    renderDecks();
    if (isRampage()) {
      state.starters = { A: state.decks.A.slice(), B: state.decks.B.slice() };
      save();
      presentMatch();
    } else {
      openStarterDialog();
    }
    return;
  }
  if (method === "deck") startWithDeck(); else beginTeamBuild();
}

/* L'équipe de l'IA tire des champions distincts, mais peut reprendre un
   champion déjà présent chez l'adversaire. */
function aiChooseTeamAgainst(taken) {
  return normalizeTeam(
    aiPickTeam(GAME.characters.map((c) => c.id), teamSizeTarget(), CLASS_ORDER.slice()),
    teamSizeTarget()
  );
}

/* ---------- Chrono de tour (15 s) ---------- */

function isOnHome() {
  const hs = document.getElementById("home-screen");
  return !!(hs && hs.classList.contains("open"));
}

function onBoardTab() {
  if (isOnHome()) return false;
  const board = document.getElementById("tab-board");
  return !!(board && board.classList.contains("active"));
}
/* Arrête ou relance le chronomètre du tour (hors ligne uniquement). */
function holdTurnTimer(on) {
  if (lanMode) return;
  turnTimerHeld = !!on;
  if (turnTimerHeld) stopTurnTimer(); else startTurnTimer();
}

function turnTimerShouldRun() {
  if (tutorial) return false;
  if (turnTimerHeld) return false;
  if (!onBoardTab()) return false;
  if (state.winner || state.phase !== "playing") return false;
  if (aiMode && isAiTeam(state.turn)) return false;
  if (aiMode && aiRunning) return false;
  if (pendingReplaceChoice || pendingDeathTile || humanReplacing()) return false;   /* viser ou choisir une case ne l'arrête pas, comme en ligne */
  return !lanMode;            /* en ligne, seule l'horloge du serveur compte */
}

function stopTurnTimer() {
  if (turnTimerInterval) { clearInterval(turnTimerInterval); turnTimerInterval = null; }
  if (turnTimerTimeout) { clearTimeout(turnTimerTimeout); turnTimerTimeout = null; }
  const t = document.getElementById("turn-timer");
  if (t) t.classList.remove("show", "urgent");
}

/* En ligne : affiche l'horloge reçue du serveur, la même pour tous les joueurs. */
function onlineDrawClock() {
  const c = onlineClock, el = document.getElementById("turn-timer");
  if (!c || !el || state.winner) return;
  const draw = () => {
    if (!onlineMode || onlineClock !== c) return stopTurnTimer();
    const left = Math.max(0, Math.ceil((c.hold ? c.left : c.until - performance.now()) / 1000));
    const text = left + "s";
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle("urgent", left <= 5 && !c.hold && (!c.team || c.team === onlineTeam));
    el.title = c.open ? "Le combat commence" : c.hold ? "En pause : ce joueur se reconnecte" : "Temps restant";
  };
  el.classList.add("show");
  turnTimerInterval = setInterval(draw, 250);
  draw();
}

function startTurnTimer() {
  stopTurnTimer();
  if (lanMode) { onlineDrawClock(); return; }
  if (!turnTimerShouldRun()) return;
  /* Une pause ne rend pas le temps déjà pris : on repart d'où l'on s'était arrêté. */
  const turnKey = state.turnCount + state.turn;
  turnTimerRemaining = turnTimerKey === turnKey ? Math.max(1, turnTimerRemaining) : getTurnDuration();
  turnTimerKey = turnKey;
  const timerEl = document.getElementById("turn-timer");
  if (timerEl) {
    timerEl.textContent = turnTimerRemaining + "s";
    timerEl.classList.remove("urgent");
    timerEl.classList.add("show");
  }
  turnTimerInterval = setInterval(() => {
    if (!turnTimerShouldRun()) { stopTurnTimer(); return; }
    if (window.LuxStory && LuxStory.talking || window.LuxView && (LuxView.changing || LuxView.opening)) return;      // une réplique, un terrain qui change ou le survol du début ne mangent pas le temps du joueur
    turnTimerRemaining--;
    if (timerEl) {
      timerEl.textContent = turnTimerRemaining + "s";
      if (turnTimerRemaining <= 5) timerEl.classList.add("urgent");
      else timerEl.classList.remove("urgent");
    }
    if (turnTimerRemaining <= 0) {
      if (busy) { turnTimerRemaining = 1; return; }
      stopTurnTimer();
      if (turnTimerShouldRun()) {
        try { endPlayerTurn(); } catch (e) {}
      }
    }
  }, 1000);
}

// La durée dépend du réglage Débutant / Expert ; pas de reset sur les actions.

const _origEndPlayerTurnTT = endPlayerTurn;
window.endPlayerTurn = function () {
  _origEndPlayerTurnTT();
  setTimeout(() => startTurnTimer(), 50);
};

const _origStartGameTT = startGame;
window.startGame = function () {
  turnTimerKey = "";
  _origStartGameTT();
  setTimeout(() => startTurnTimer(), 300);
};

setInterval(() => {
  if (state.phase === "playing" && !turnTimerInterval && turnTimerShouldRun()) {
    startTurnTimer();
  }
  if (state.phase !== "playing" && !lanMode) stopTurnTimer();
}, 500);

/* ---------- Chargement ----------
   L'accueil s'ouvre tout de suite derrière l'écran de chargement, qui ne part
   qu'une fois le menu prêt : police, décor et champion déjà affiché et fluide. */
function bootHome() {
  const home = document.getElementById("home-screen");
  if (!home.classList.contains("booting")) return;   // règles exécutées par le serveur : aucun écran
  const fill = document.getElementById("loading-bar-fill");
  const runner = document.getElementById("loading-runner");
  const screen = document.getElementById("loading-screen");
  let pct = 0, done = 0;
  const image = new Image();
  image.src = "menu-bg.webp";
  const heroReady = new Promise((resolve) => {
    const check = setInterval(() => {
      /* accueil déjà quitté : une partie en ligne a repris pendant le chargement */
      if (isOnHome() && window.LuxMenu && !window.LuxMenu.ready) return;
      clearInterval(check);
      resolve();
    }, 50);
  });
  const steps = [
    new Promise((resolve) => {
      if (document.readyState === "complete") resolve(); else window.addEventListener("load", resolve);
    }),
    document.fonts ? document.fonts.ready : null,
    image.decode ? image.decode() : null,
    heroReady
  ].map((step) => Promise.resolve(step).catch(() => {}).then(() => { done++; }));
  showHome();

  const setProgress = (value) => {
    pct = value;
    if (fill) fill.style.width = pct + "%";
    if (runner) runner.style.left = pct + "%";
    if (screen) screen.style.setProperty("--lit", (pct / 100 * pct / 100).toFixed(3));   // le fond s'éclaire vers l'accueil
  };
  /* La barre suit les étapes terminées et avance doucement entre deux. */
  const bar = setInterval(() => {
    const share = 96 / steps.length;
    setProgress(Math.max(pct, pct + (Math.min(96, (done + 0.8) * share) - pct) * 0.12));
  }, 100);
  /* Réseau trop lent ou onglet caché : on n'attend jamais plus de 15 s. */
  const limit = new Promise((resolve) => setTimeout(resolve, 15000));
  Promise.race([Promise.all(steps), limit]).then(() => {
    clearInterval(bar);
    setProgress(100);
    setTimeout(() => {
      home.classList.remove("booting");
      home.inert = false;
      hideLoadingScreen();
    }, 450);
  });
}

function hideLoadingScreen() {
  const ls = document.getElementById("loading-screen");
  if (!ls) return;
  ls.classList.add("hidden");
  setTimeout(() => ls.classList.add("gone"), 1500);
}

/* ---------- Menu d'accueil (mockup) ---------- */

/* Statistiques de la dernière partie */
function emptyGameStats() {
  return { attacks: 0, heals: 0, abilities: 0, championCounts: {}, championTeams: {}, turns: 0, lastWinner: null, lastGame: null };
}
function loadGameStats() {
  try {
    const raw = localStorage.getItem("luxeriaStats");
    if (raw) return Object.assign(emptyGameStats(), JSON.parse(raw));
  } catch (e) {}
  return emptyGameStats();
}
function saveGameStats(s) {
  if (tutorial) return;
  try { localStorage.setItem("luxeriaStats", JSON.stringify(s)); } catch (e) {}
}
/* Remet les compteurs à zéro au début de chaque partie, mais conserve le
   résumé de la partie précédente pour le panneau d'accueil. */
function resetGameStats() {
  const s = loadGameStats();
  saveGameStats(Object.assign(emptyGameStats(), {
    lastWinner: s.lastWinner || null,
    lastGame: s.lastGame || null
  }));
  careerStart();
  gameStatsFinalized = false;
  renderHomeStats();
}
/* Fige le résumé dès que la partie se termine (objectif, feu, élimination,
   match nul), quelle que soit la fonction qui a posé state.winner. */
function finalizeGameStats() {
  if (gameStatsFinalized || !state.winner) return;
  gameStatsFinalized = true;
  const s = loadGameStats();
  s.lastWinner = state.winner;
  s.lastGame = {
    winner: state.winner,
    attacks: s.attacks || 0,
    heals: s.heals || 0,
    abilities: s.abilities || 0,
    championCounts: Object.assign({}, s.championCounts || {}),
    championTeams: Object.assign({}, s.championTeams || {}),
    turns: s.turns || 0,
    mode: state.mode || "classic",
    version: getGameVersion(),
    finishedAt: Date.now()
  };
  saveGameStats(s);
  careerFinish(s.lastGame);
  renderHomeStats();
}

/* ---------- Statistiques du joueur (toutes ses parties sur cet appareil) ----------
   « open » est posé au début d'une partie et retiré quand elle est comptée :
   recharger la page sur une partie finie ne la compte donc pas deux fois. */
const CAREER_KEY = "luxeriaCareer";
const CAREER_VERSUS = { online: "En ligne", ai: "Contre l'IA", local: "Même écran" };
const CAREER_MODES = { classic: "Objectif", rampage: "Rampage", quad: "4 Joueurs" };
function loadCareer() {
  const empty = { played: 0, win: 0, loss: 0, draw: 0, streak: 0, best: 0, turns: 0, versus: {}, modes: {}, champions: {}, heroes: {}, recent: [], open: null };
  try {
    const raw = JSON.parse(localStorage.getItem(CAREER_KEY));
    if (raw && typeof raw === "object") Object.assign(empty, raw);
  } catch (e) {}
  ["versus", "modes", "champions", "heroes"].forEach((k) => { if (!empty[k] || typeof empty[k] !== "object") empty[k] = {}; });
  if (!Array.isArray(empty.recent)) empty.recent = [];
  return empty;
}
function saveCareer(c) {
  try { localStorage.setItem(CAREER_KEY, JSON.stringify(c)); } catch (e) {}
}
/* Équipe du joueur de cet appareil ; vide si plusieurs joueurs se partagent l'écran,
   car on ne peut pas savoir lequel est lui. */
function ownTeam() {
  if (onlineMode || lanMode) return lanLocalTeam();
  const humans = activeTeams().filter((p) => !isAiTeam(p));
  return humans.length === 1 ? humans[0] : "";
}
function careerStart() {
  const online = onlineMode || lanMode;
  const c = loadCareer();
  /* La partie locale sauvegardée reprendra après celle en ligne. */
  if (online && c.open && c.open.versus !== "online") c.held = c.open;
  c.open = {
    versus: online ? "online" : aiMode ? "ai" : "local",
    team: ownTeam()
  };
  saveCareer(c);
}
function careerFinish(game) {
  const c = loadCareer();
  const open = c.open;
  if (!open) return;
  c.open = open.versus === "online" ? c.held || null : null;
  if (open.versus === "online") c.held = null;
  const result = !open.team ? "" : game.winner === "draw" ? "draw" : game.winner === open.team ? "win" : "loss";
  const bump = (group, key) => {
    const line = group[key] = group[key] || { played: 0, win: 0, loss: 0, draw: 0 };
    line.played++;
    if (result) line[result]++;
  };
  c.played++;
  c.turns += state.turnCount || 0;
  if (result) c[result]++;
  if (result === "win") { c.streak++; c.best = Math.max(c.best, c.streak); }
  else if (result) c.streak = 0;
  bump(c.versus, open.versus);
  bump(c.modes, game.mode);
  if (open.team) (state.decks[open.team] || []).forEach((id) => { c.champions[id] = (c.champions[id] || 0) + 1; });
  /* bilan de chaque champion du joueur, montré dans le menu Champions */
  if (open.team) (state.decks[open.team] || []).forEach((id) => {
    bump(c.heroes, id);
    const did = (state.score || {})[open.team + ":" + id] || {}, line = c.heroes[id];
    ["d", "h", "k"].forEach((key) => { line[key] = (line[key] || 0) + (did[key] || 0); });
  });
  c.recent.unshift({ result, versus: open.versus, mode: game.mode, rounds: state.turnCount || 0, at: game.finishedAt });
  c.recent.length = Math.min(c.recent.length, 10);
  saveCareer(c);
}
/* Partie en ligne quittée avant la fin : elle ne compte pas. */
function careerLeave() {
  const c = loadCareer();
  if (!c.open || c.open.versus !== "online") return;
  c.open = c.held || null;
  c.held = null;
  saveCareer(c);
}
function renderCareer() {
  const c = loadCareer();
  const decided = c.win + c.loss + c.draw;
  const rate = decided ? Math.round(c.win / decided * 100) : 0;
  const tile = (n, label, cls) => `<div class="${cls || ""}"><dd>${n}</dd><dt>${label}</dt></div>`;
  const table = (title, names, group) => `<table><thead><tr><th scope="col">${title}</th><th scope="col">Joués</th><th scope="col">Victoires</th></tr></thead><tbody>${
    Object.keys(names).map((k) => {
      const g = group[k] || { played: 0, win: 0, loss: 0, draw: 0 };
      return `<tr><th scope="row">${names[k]}</th><td>${g.played}</td><td>${g.win + g.loss + g.draw ? g.win : "–"}</td></tr>`;
    }).join("")}</tbody></table>`;
  const favourites = Object.keys(c.champions).filter(charById).sort((a, b) => c.champions[b] - c.champions[a]).slice(0, 3);
  const words = { win: "Victoire", loss: "Défaite", draw: "Match nul" };
  document.getElementById("career-body").innerHTML = `
    <dl class="career-tiles">${tile(c.played, c.played > 1 ? "Matchs joués" : "Match joué")}${tile(c.win, c.win > 1 ? "Victoires" : "Victoire", "win")}${tile(c.loss, c.loss > 1 ? "Défaites" : "Défaite", "loss")}${tile(c.draw, c.draw > 1 ? "Matchs nuls" : "Match nul")}</dl>
    <div class="career-rate"><p><span>Taux de victoire</span><b>${decided ? rate + " %" : "–"}</b></p><i><i style="width:${rate}%"></i></i></div>
    <dl class="career-tiles small">${tile(c.streak, "Victoires de suite")}${tile(c.best, "Meilleure série")}${tile(c.turns, "Manches jouées")}</dl>
    ${favourites.length ? `<h3>Champions les plus joués</h3><div class="career-champs">${favourites.map((id) =>
      `<div>${window.LuxDraft ? window.LuxDraft.face(id) : ""}<b>${esc(charById(id).name)}</b><small>${c.champions[id]} match${c.champions[id] > 1 ? "s" : ""}</small></div>`).join("")}</div>` : ""}
    ${table("Adversaire", CAREER_VERSUS, c.versus)}
    ${table("Mode", CAREER_MODES, c.modes)}
    ${c.recent.length ? `<h3>Derniers matchs</h3><ul class="career-recent">${c.recent.slice(0, 5).map((r) =>
      `<li class="${words[r.result] ? r.result : ""}"><b>${words[r.result] || "Terminé"}</b><span>${CAREER_MODES[r.mode] || "Objectif"} · ${CAREER_VERSUS[r.versus] || ""}</span><small>${new Date(r.at).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</small></li>`).join("")}</ul>` : ""}
    <p class="career-note">${c.played ? "" : "Terminez une partie pour remplir vos statistiques. "}Seuls les matchs terminés sur cet appareil comptent. À plusieurs sur le même écran, le match est compté sans victoire ni défaite.</p>`;
}
function trackChampionUse(charId, player) {
  const s = loadGameStats();
  s.championCounts = s.championCounts || {};
  s.championCounts[charId] = (s.championCounts[charId] || 0) + 1;
  if (TEAMS.indexOf(player) >= 0) {
    s.championTeams = s.championTeams || {};
    s.championTeams[charId] = s.championTeams[charId] || {};
    s.championTeams[charId][player] = (s.championTeams[charId][player] || 0) + 1;
  }
  saveGameStats(s);
  return s;
}
function trackAttack(charId, player) {
  const s = loadGameStats();
  s.attacks = (s.attacks || 0) + 1;
  saveGameStats(s);
  trackChampionUse(charId, player);
}
function trackHeal() {
  const s = loadGameStats();
  s.heals = (s.heals || 0) + 1;
  saveGameStats(s);
}
function trackAbility(charId, player) {
  const s = loadGameStats();
  s.abilities = (s.abilities || 0) + 1;
  saveGameStats(s);
  trackChampionUse(charId, player);
}
function trackTurn() {
  const s = loadGameStats();
  s.turns = (s.turns || 0) + 1;
  saveGameStats(s);
}
function trackWin(winner) {
  const s = loadGameStats();
  s.lastWinner = winner || null;
  saveGameStats(s);
  finalizeGameStats();
}
function renderHomeStats() {
  const back = document.getElementById("home-resume");
  if (back) back.hidden = !canResumeGame();
  const s = loadGameStats();
  const g = s.lastGame || s;
  const el = (id) => document.getElementById(id);
  if (el("stat-attacks")) el("stat-attacks").textContent = g.attacks || 0;
  /* Aucune partie jouée : le profil affiche une invitation à jouer. */
  const panel = el("home-stats");
  if (panel) panel.classList.toggle("no-game", !(g.turns || g.attacks || s.lastWinner || g.winner));
  if (el("stat-heals")) el("stat-heals").textContent = g.heals || 0;
  if (el("stat-abilities")) el("stat-abilities").textContent = g.abilities || 0;
  if (el("stat-turns")) el("stat-turns").textContent = g.turns || 0;
  if (el("stat-winner")) {
    const w = s.lastWinner || g.winner;
    el("stat-winner").textContent = TEAMS.includes(w) ? `Équipe ${w}` : w === "draw" ? "Égalité" : "-";
  }
  if (el("stat-most")) {
    const counts = g.championCounts || {};
    let best = null, bestN = 0;
    for (const id in counts) {
      if (counts[id] > bestN) { bestN = counts[id]; best = id; }
    }
    let name = "-", team = "";
    if (best) {
      try {
        const c = (typeof charById === "function") ? charById(best) : null;
        name = c ? c.name : best;
      } catch (e) { name = best; }
      /* On précise l'équipe d'origine du champion le plus joué. Les anciennes
         sauvegardes n'ont pas cette info : on n'affiche alors que le nom. */
      const byTeam = (g.championTeams || {})[best] || {};
      let topTeam = null, topN = 0;
      TEAMS.forEach((p) => {
        if ((byTeam[p] || 0) > topN) { topN = byTeam[p]; topTeam = p; }
      });
      if (topTeam) team = ` · Équipe ${topTeam}`;
    }
    el("stat-most").textContent = name;
    if (team) {                              // masquée sur téléphone, faute de place
      const tag = document.createElement("em");
      tag.textContent = team;
      el("stat-most").append(tag);
    }
  }
}

/* Mode droitier / gaucher (inversion complète) */
function setHomeMode(gaucher) {
  const layout = document.getElementById("home-layout");
  if (layout) layout.classList.toggle("gaucher", !!gaucher);
  const d = document.getElementById("mode-droitier");
  const g = document.getElementById("mode-gaucher");
  if (d) d.classList.toggle("active", !gaucher);
  if (g) g.classList.toggle("active", !!gaucher);
  try { localStorage.setItem("luxeriaMode", gaucher ? "gaucher" : "droitier"); } catch (e) {}
}

/* Durée du chrono selon la difficulté : débutant 30 s, expert 15 s */
function getTurnDuration() {
  let d = "expert";
  try { d = localStorage.getItem("luxeriaDifficulty") || "expert"; } catch (e) {}
  return d === "debutant" ? 30 : 15;
}

/* Synchronise l'état des boutons du menu Style de jeu */
function refreshGameSettings() {
  const version = getGameVersion();
  let difficulty = "expert", mode = "droitier";
  try {
    difficulty = localStorage.getItem("luxeriaDifficulty") || "expert";
    mode = localStorage.getItem("luxeriaMode") || "droitier";
  } catch (e) {}
  document.querySelectorAll("[data-version]").forEach((b) => {
    b.classList.toggle("active", b.getAttribute("data-version") === version);
    b.classList.toggle("locked", b.getAttribute("data-version") !== "v0.1" && !versionUnlocked());
  });
  document.querySelectorAll("[data-difficulty]").forEach((b) => {
    b.classList.toggle("active", b.getAttribute("data-difficulty") === difficulty);
  });
  const d = document.getElementById("mode-droitier");
  const g = document.getElementById("mode-gaucher");
  if (d) d.classList.toggle("active", mode !== "gaucher");
  if (g) g.classList.toggle("active", mode === "gaucher");
  const timerEl = document.getElementById("turn-timer");
  if (timerEl && !turnTimerInterval) timerEl.textContent = getTurnDuration() + "s";
}

/* Recharge la page pour appliquer un changement de version. */
function reloadGame() {
  try { location.reload(); } catch (e) { window.location.href = window.location.href; }
}

/* Mode de jeu : choisi dans la liste au-dessus de JOUER, qui ne fait que lancer. */
var GAME_MODES = ["local", "ai", "online"];
var selectedGameMode = "local";
function setGameMode(id) {
  selectedGameMode = GAME_MODES.includes(id) ? id : GAME_MODES[0];
  try { localStorage.setItem("luxeriaGameMode", selectedGameMode); } catch (e) {}
  document.querySelectorAll("[data-game-mode]").forEach((b) => {
    const on = b.getAttribute("data-game-mode") === selectedGameMode;
    b.setAttribute("aria-checked", on ? "true" : "false");
    b.tabIndex = on ? 0 : -1;
    if (!on) return;
    document.getElementById("play-mode-icon").replaceChildren(b.querySelector("svg").cloneNode(true));
    document.getElementById("play-mode-name").textContent = b.querySelector("b").textContent;
    document.getElementById("play-mode-hint").textContent = b.querySelector("small").textContent;
  });
}
function openGameModes(open) {
  const list = document.getElementById("play-modes");
  if (!list || list.hidden === !open) return;
  list.hidden = !open;
  document.getElementById("home-center").classList.toggle("modes-open", open);
  document.getElementById("play-mode").setAttribute("aria-expanded", open ? "true" : "false");
  if (open) list.querySelector('[aria-checked="true"]').focus({ preventScroll: true });
}

/* Navigation entre les menus de la barre (l'Histoire s'ouvre à part) */
var currentMenu = 1;
const MENU_ORDER = [1, 2, 0, 3];               // de haut en bas dans la barre : Accueil, Champions, Terrains, Boutique
function setHomeMenu(idx) {
  openGameModes(false);
  const next = Math.max(0, Math.min(3, idx));
  const from = currentMenu;
  currentMenu = next;
  const center = document.getElementById("home-center");
  const right = document.getElementById("panel-champions");
  if (center) center.classList.toggle("hidden", next !== 1);
  const layout = document.getElementById("home-layout");
  /* Pour l'animation (menu.css) : onglet choisi et sens du mouvement à l'écran. */
  if (layout) {
    layout.setAttribute("data-menu-at", next);
    if (next !== from) layout.setAttribute("data-go", MENU_ORDER.indexOf(next) > MENU_ORDER.indexOf(from) ? "1" : "-1");
  }
  if (layout) layout.classList.toggle("on-main", next === 1);
  if (layout) layout.classList.toggle("on-champs", next === 2);
  if (right) right.classList.toggle("active", next === 2);
  if (window.LuxShowcase) { if (next === 2) LuxShowcase.enter(); else LuxShowcase.close(); }
  if (window.LuxTerrains) { if (next === 0) LuxTerrains.enter(); else LuxTerrains.close(); }
  if (window.LuxShop) { if (next === 3) LuxShop.enter(); else LuxShop.close(); }
  document.querySelectorAll(".menu-dot[data-menu]").forEach((d) => {
    const on = parseInt(d.getAttribute("data-menu"), 10) === next;
    d.classList.toggle("active", on);
    if (on) d.setAttribute("aria-current", "page"); else d.removeAttribute("aria-current");
  });
}
function switchMenu(dir) { const to = MENU_ORDER[MENU_ORDER.indexOf(currentMenu) + dir]; if (to !== undefined) setHomeMenu(to); }

/* Le menu Champions est affiché par showcase.js, avec le champion en 3D (menu3d.js). */
var CHAMPION_ROLE_COLORS = {
  colosse: "#3f6fcc",
  expert: "#8a55d6",
  assassin: "#d24b5a",
  ravageur: "#d97b25",
  soutien: "#2e9e72"
};
/* Profil du joueur, propre à chaque appareil : pseudo et bannière. Mêmes listes dans
   server/rooms.js ; dessins, noms et conditions pour les gagner dans banner.js. */
const PROFILE_KEY = "luxeriaProfile";
const PROFILE_AVATARS = ["bleu", "techno", "magie", "guide", "artiste", "bestial", "or", "lune", "duel", "oracle"];
const PROFILE_FRAMES = ["aucun", "feuille", "feu", "or", "arene", "vallee", "glace", "foudre"];
const PROFILE_BACKS = ["cristal", "royaume", "arene", "vallee", "glace", "foudre"];
const PROFILE_TITLES = ["aucun", "merci", "facile", "stratege", "sanspeur", "legende"];
const PROFILE_DEFAULT = { name: "Nox" };
function cleanProfile(p) {
  const name = String((p && p.name) || "").replace(/\s+/g, " ").trim().slice(0, 14).trim();
  const pick = (list, v) => list.includes(v) ? v : list[0];
  return {
    name: name || PROFILE_DEFAULT.name,
    avatar: pick(PROFILE_AVATARS, p && p.avatar),
    frame: pick(PROFILE_FRAMES, p && p.frame),
    back: pick(PROFILE_BACKS, p && p.back)
  };
}
function loadProfile() {
  try { return cleanProfile(JSON.parse(localStorage.getItem(PROFILE_KEY))); } catch (e) { return cleanProfile(null); }
}
function saveProfile(p) {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(cleanProfile(p))); } catch (e) {}
  if (window.LuxBanner) LuxBanner.refresh();
}
/* La bannière complète : le titre vient de l'histoire, la vedette est le champion préféré. */
function playerLook() {
  const title = window.LuxStory && LuxStory.title(), star = window.LuxMenu && LuxMenu.favourite;
  return Object.assign(loadProfile(), { title: title ? title.id : "aucun", star: star && star.id || null });
}
/* La photo du guide se gagne en gagnant la partie guidée (tuto.js). */
function guidePhotoWon() {
  try { return (JSON.parse(localStorage.getItem("luxeriaTuto")) || {}).done >= 6; } catch (e) { return false; }
}
function setProfileAvatar(avatar) { saveProfile(Object.assign(loadProfile(), { avatar })); }

/* Initialisation du menu */
function initHomeMenu() {
  const bound = document.getElementById("home-layout");
  if (!bound || bound.dataset.bound === "1") return;
  bound.dataset.bound = "1";

  renderHomeStats();
  try {
    if (localStorage.getItem("luxeriaMode") === "gaucher") setHomeMode(true);
  } catch (e) {}

  setHomeMenu(1);
  document.querySelectorAll(".menu-dot[data-menu]").forEach((d) => {
    d.addEventListener("click", () => setHomeMenu(parseInt(d.getAttribute("data-menu"), 10)));
  });
  document.getElementById("home-story").addEventListener("click", () => { openGameModes(false); LuxStory.start(); });

  const dm = document.getElementById("mode-droitier");
  const gm = document.getElementById("mode-gaucher");
  if (dm) dm.addEventListener("click", () => setHomeMode(false));
  if (gm) gm.addEventListener("click", () => setHomeMode(true));

  /* Menu Style de jeu */
  const settingsScreen = document.getElementById("game-settings-screen");
  const settingsOpen = document.getElementById("game-settings-open");
  const settingsBack = document.getElementById("game-settings-back");
  if (settingsOpen) settingsOpen.addEventListener("click", () => {
    openGameModes(false);
    refreshGameSettings();
    if (!settingsScreen) return;
    settingsScreen.classList.add("open");
    settingsScreen.querySelector(".settings-panel").scrollTop = 0;   // toujours en haut, où qu'on l'ait quittée
  });
  if (settingsBack) settingsBack.addEventListener("click", () => {
    if (settingsScreen) settingsScreen.classList.remove("open");
  });

  /* Changer de version demande confirmation (et le code hors V0.1) puis recharge le jeu. */
  const versionConfirm = document.getElementById("version-confirm");
  const versionCancel = document.getElementById("version-confirm-cancel");
  const versionLock = document.getElementById("version-lock");
  const versionInput = document.getElementById("version-code");
  const versionError = document.getElementById("version-code-error");
  let pendingVersion = null;
  document.querySelectorAll("[data-version]").forEach((btn) => {
    btn.addEventListener("click", () => {
      pendingVersion = btn.getAttribute("data-version");
      const locked = pendingVersion !== "v0.1" && !versionUnlocked();
      versionLock.hidden = !locked;
      versionInput.value = "";
      versionError.textContent = "";
      if (versionConfirm) versionConfirm.style.display = "flex";
      if (locked) versionInput.focus();
    });
  });
  if (versionCancel) versionCancel.addEventListener("click", () => {
    pendingVersion = null;
    if (versionConfirm) versionConfirm.style.display = "none";
  });
  /* Un formulaire : Entrée valide aussi, malgré la capture du clavier du menu. */
  const versionForm = document.getElementById("version-form");
  if (versionForm) versionForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!pendingVersion) return;
    if (!versionLock.hidden && versionInput.value.trim() !== VERSION_CODE) {
      versionInput.value = "";
      versionError.textContent = "Code incorrect.";
      versionInput.focus();
      return;
    }
    try {
      if (pendingVersion === "v0.1") localStorage.removeItem("luxeriaVersionCode");
      else localStorage.setItem("luxeriaVersionCode", VERSION_CODE);
      localStorage.setItem("luxeriaVersion", pendingVersion);
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {}
    if (versionConfirm) versionConfirm.style.display = "none";
    window.reloadGame();
  });
  document.querySelectorAll("[data-difficulty]").forEach((btn) => {
    btn.addEventListener("click", () => {
      try { localStorage.setItem("luxeriaDifficulty", btn.getAttribute("data-difficulty")); } catch (e) {}
      refreshGameSettings();
    });
  });
  refreshGameSettings();

  /* Sélecteur de mode intégré à la page (local / IA / en ligne). */
  let savedMode = "local";
  try { savedMode = localStorage.getItem("luxeriaGameMode"); } catch (e) {}
  setGameMode(savedMode);
  const modeButtons = Array.from(document.querySelectorAll("[data-game-mode]"));
  modeButtons.forEach((b, i) => {
    b.addEventListener("click", () => {
      setGameMode(b.getAttribute("data-game-mode"));
      openGameModes(false);
      document.getElementById("play-mode").focus({ preventScroll: true });
    });
    b.addEventListener("keydown", (e) => {
      e.stopPropagation();
      const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const next = modeButtons[(i + step + modeButtons.length) % modeButtons.length];
      setGameMode(next.getAttribute("data-game-mode"));
      next.focus();
    });
  });

  document.getElementById("play-mode").addEventListener("click", (e) => { e.stopPropagation(); openGameModes(document.getElementById("play-modes").hidden); });
  document.addEventListener("click", (e) => { if (!e.target.closest || !e.target.closest(".play-pick")) openGameModes(false); });

  const versionLabel = document.getElementById("home-version");
  if (versionLabel) {
    const active = document.querySelector("[data-version].active");
    versionLabel.textContent = "Version " + (active ? active.textContent.trim().replace(/^V/, "") : "0.1");
  }

  /* Plein écran : absent sur les appareils qui ne le permettent pas (iPhone). */
  const full = document.getElementById("home-fullscreen");
  if (full && !document.fullscreenEnabled) document.getElementById("settings-screen").hidden = true;
  if (full) full.addEventListener("click", () => {
    const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    if (done && done.catch) done.catch(() => {});
  });
  document.addEventListener("fullscreenchange", () => {
    if (full) full.textContent = document.fullscreenElement ? "Quitter le plein écran" : "Plein écran";
    if (full) full.classList.toggle("active", !!document.fullscreenElement);
  });

  /* Clavier du menu. La capture empêche aussi les raccourcis de la partie
     (Espace, U, F…) d'agir derrière l'accueil. */
  window.addEventListener("keydown", (e) => {
    const home = document.getElementById("home-screen");
    if (!home || !home.classList.contains("open") || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector("dialog[open]")) return;
    if (home.classList.contains("booting")) { e.stopPropagation(); return; }   // chargement en cours
    const above = document.querySelector("#game-settings-screen.open");
    const inMode = e.target && e.target.closest && e.target.closest("[data-game-mode]");
    /* menus Terrains, Champions et Boutique : ils gardent les touches qui leur servent */
    if (!above && window.LuxTerrains && LuxTerrains.key(e)) { e.preventDefault(); e.stopPropagation(); return; }
    if (!above && window.LuxShowcase && LuxShowcase.key(e)) { e.preventDefault(); e.stopPropagation(); return; }
    if (!above && window.LuxShop && LuxShop.key(e)) { e.preventDefault(); e.stopPropagation(); return; }
    if (e.key === "Escape") {
      openGameModes(false);
      if (settingsScreen) settingsScreen.classList.remove("open");
      return;
    }
    if (!above && !inMode && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key) && !(e.target.closest && e.target.closest(".champ-sheet, .deck-column, .analyse-fiche"))) {
      e.preventDefault();
      switchMenu(e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1);
    }
    if (!above && e.key === "Enter" && currentMenu === 1 && e.target === document.body) {
      e.preventDefault();
      document.getElementById("home-play-main").click();
    }
    if (!inMode) e.stopPropagation();
  }, true);

  /* JOUER lance le mode choisi : il ne configure que la composition et le terrain du mode choisi. */
  const resume = document.getElementById("home-resume");
  if (resume) resume.addEventListener("click", (e) => { e.stopPropagation(); resumeGame(); });
  const playMain = document.getElementById("home-play-main");
  if (playMain) playMain.addEventListener("click", (e) => {
    e.stopPropagation();
    if (selectedGameMode === "online") { hideHome(); openOnlineLobby(); return; }
    askNewGame().then((pick) => {
      if (pick === "resume") resumeGame();
      if (pick !== "new") return;
      LuxPrepa.open({ ai: selectedGameMode === "ai" });
    });
  });
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { initHomeMenu(); bootHome(); });
  } else {
    initHomeMenu();
    bootHome();
  }
}
