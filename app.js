const STORAGE_KEY = "boardgame_tracker_v2";

/* Équipes du mode 4 joueurs. Les autres modes n'utilisent que A et B. */
const TEAMS = ["A", "B", "C", "D"];
const TEAM_COLORS = {
  A: "#4f8cff",
  B: "#ff6b6b",
  C: "#43d9a3",
  D: "#ffc857"
};
function teamMap(value) {
  const out = {};
  TEAMS.forEach((p) => { out[p] = typeof value === "function" ? value(p) : value; });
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
function getGameVersion() {
  try { return localStorage.getItem("luxeriaVersion") || "v1x"; } catch (e) { return "v1x"; }
}
function applyVersionRoster() {
  const all = GAME.allCharacters || GAME.characters.slice();
  GAME.allCharacters = all;
  const ids = VERSION_CHAMPIONS[getGameVersion()] || VERSION_V1X_CHAMPIONS;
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
let pathPreview = [];
let editMode = false;
/* Éditeur de zones de départ : équipe ciblée et action (ajout/retrait). */
let zoneEditPlayer = "A";
let zoneEditMode = "add";
let suppressReplacePrompt = false;
let busy = false;
let undoStack = [];
let buildMode = null;

/* Petit clic audio sur tous les boutons, sans fichier externe : le son est
   généré une seule fois par l'API Web Audio au premier clic de l'utilisateur. */
let _clickAudio = null;
function playClickSound() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!_clickAudio) _clickAudio = new AC();
    if (_clickAudio.state === "suspended") _clickAudio.resume();
    const t = _clickAudio.currentTime;
    const osc = _clickAudio.createOscillator();
    const gain = _clickAudio.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(760, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.035);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.06, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    osc.connect(gain);
    gain.connect(_clickAudio.destination);
    osc.start(t);
    osc.stop(t + 0.05);
  } catch (e) { /* audio indisponible : on ignore silencieusement */ }
}
document.addEventListener("click", function (e) {
  if (!e.isTrusted) return; /* on ne joue que les vrais clics utilisateur */
  const b = e.target && e.target.closest ? e.target.closest("button") : null;
  if (b && !b.disabled) playClickSound();
}, true);

/* ---- Mode IA : une ou plusieurs équipes peuvent être contrôlées par l'IA.
   En 4 joueurs, les équipes non prises par un humain sont attribuées à l'IA. ---- */
let aiMode = false;
let aiPlayer = "B";
let aiTeams = [];
let humanTeams = ["A", "B"];
function setAiTeams(list) {
  aiTeams = (list || []).slice();
  aiPlayer = aiTeams[0] || "B";
  aiMode = aiTeams.length > 0;
}
function isAiTeam(player) {
  return aiMode && aiTeams.indexOf(player) >= 0;
}
let aiDifficulty = "normal";
let aiRunning = false;
let aiAutoChoice = undefined;

/* ---- Partie LAN (WebRTC 1v1) : hôte = Équipe A, client = Équipe B ---- */
let lanMode = false;
let lanRole = null;
let rtcPc = null;
let rtcDc = null;
let lanConnected = false;
let lanSeq = 0;
let lanApplying = false;
/* Relais des fenêtres de capacité en partie en ligne : l'hébergeur pose la
   question au client (qui contrôle son champion) et attend sa réponse. */
let lanAskSeq = 0;
const lanAskWaiters = {};

/* ---- Partie en ligne (salons 2/4 + relais WebSocket) ---- */
let onlineMode = false;
let onlineWs = null;
let onlineSetupPhase = false;
let onlineTeam = null;          // équipe contrôlée localement (A/B/C/D)
let onlineLobbyCode = "";
let onlineLobbySize = 2;
let onlineLobbyMode = "classic";
let onlineLobbyPlayers = [];
let onlineAiTeams = [];         // places complétées par l'IA (hôte seulement)
let onlineRemoteDeck = {};
let onlineRemoteStarters = {};
let onlineLocalStarters = null;
let onlineStartersRequested = false;
let lanAskTarget = null;        // équipe du client à qui poser une question

let fx = emptyFx();
let turnTimerInterval = null;
let turnTimerTimeout = null;
let turnToastTimeout = null;
let turnTimerRemaining = 0;

function emptyFx() {
  return { hits: [], deaths: [], heals: [], abilities: [], casters: [], entered: [], cellFx: [] };
}

function fxHit(id, dmg) { fx.hits.push({ id, dmg }); }
function fxDeath(id) { fx.deaths.push(id); }
function fxHeal(id, amount) { fx.heals.push({ id, amount: amount || 1 }); }
const SE7EN_DEBUG_7 = false;
const MOMS_MAX_TRANSFUSION = 8;

function cAtkOf(charId) {
  const c = charById(charId);
  return c ? c.atk : 0;
}

function fxCaster(id) { fx.casters.push(id); }
function fxAbility(id) { fx.abilities.push(id); fxCaster(id); }
function fxEnter(id) { fx.entered.push(id); }
function fxCell(x, y, kind) { fx.cellFx.push({ x, y, kind }); }

/* Passerelle vers la vue 3D : événements d'animation (aucune règle de jeu). */
function luxAnim(kind, detail) {
  try {
    document.dispatchEvent(new CustomEvent("luxeria:anim", {
      detail: Object.assign({ kind }, detail || {})
    }));
  } catch (e) {
    /* Pas de CustomEvent / pas de vue 3D : sans effet. */
  }
}

function projFromTo(fromX, fromY, toX, toY, cls, then, opts = {}) {
  const board = document.getElementById("board");
  const el = document.createElement("div");
  el.className = "proj " + cls + (opts.slow ? " proj-slow" : "") + (opts.leadIn ? " proj-leadin" : "");
  el.style.setProperty("--from-l", ((fromX + 0.5) / GAME.map.cols) * 100 + "%");
  el.style.setProperty("--from-t", ((fromY + 0.5) / GAME.map.rows) * 100 + "%");
  el.style.setProperty("--dst-l", ((toX + 0.5) / GAME.map.cols) * 100 + "%");
  el.style.setProperty("--dst-t", ((toY + 0.5) / GAME.map.rows) * 100 + "%");
  if (opts.leadIn) {
    el.style.setProperty("--lead-l", opts.leadIn[0] + "%");
    el.style.setProperty("--lead-t", opts.leadIn[1] + "%");
  }
  const ang = (Math.atan2(toY - fromY, toX - fromX) * 180) / Math.PI;
  el.style.setProperty("--rot", ang + "deg");
  board.appendChild(el);
  setTimeout(() => {
    el.remove();
    if (then) then();
  }, opts.duration || 470);
}

/* Point de départ prolongé derrière la cible : le projectile surgit de loin. */
function leadInPoint(fromX, fromY, toX, toY, extraCells) {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.max(1, Math.hypot(dx, dy));
  const sx = fromX - (dx / dist) * extraCells;
  const sy = fromY - (dy / dist) * extraCells;
  return [
    ((sx + 0.5) / GAME.map.cols) * 100,
    ((sy + 0.5) / GAME.map.rows) * 100
  ];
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

function saveFixedMapFor(mapId, name) {
  const m = GAME.maps[mapId];
  if (!m || !name) return;
  const all = loadFixedMaps();
  all[mapId] = {
    name,
    edges: m.edgesWalls.slice(),
    fire: m.fireCells.map((p) => p.slice()),
    heal: (m.healCells || []).map((p) => p.slice()),
    speed: (m.speedCells || []).map((p) => p.slice()),
    void: (m.voidCells || []).map((p) => p.slice()),
    startZones: m.startZones
  };
  localStorage.setItem(FIXED_MAPS_KEY, JSON.stringify(all));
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

function saveCustomMapFor(name) {
  const m = GAME.maps[name];
  if (!m) return;
  const all = loadCustomMaps();
  all[name] = {
    edges: m.edgesWalls.slice(),
    fire: m.fireCells.map((p) => p.slice()),
    heal: (m.healCells || []).map((p) => p.slice()),
    speed: (m.speedCells || []).map((p) => p.slice()),
    void: (m.voidCells || []).map((p) => p.slice()),
    startZones: m.startZones
  };
  localStorage.setItem(CUSTOM_MAP_KEY, JSON.stringify(all));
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

function createBlankMap(name) {
  const id = "user-" + Date.now();
  /* Tout nouveau terrain est une arène carrée 15×15 prête pour le 4V4V4V4,
     avec les 4 zones de départ (A en haut, B à droite, C en bas, D à gauche). */
  const cols = 15;
  const rows = 15;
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
  map.startZones = centeredSideZones(map);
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
    objectives: m.objectives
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

function persistActiveMapEdits() {
  if (isUserMap(GAME.activeMap)) saveUserMap(GAME.activeMap);
  else saveCustomMapFor(GAME.activeMap);
}

applyFixedMaps();
applyCustomMapFor(GAME.activeMap);
loadUserMapsIntoGame();
migrateFourZoneMaps();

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
  return isQuad() ? 2 : 1;
}
function currentActionsLeft() {
  if (!isQuad()) return 1;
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
  if (lanMode && lanRole === "client") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {}
  if (lanMode && lanRole === "host" && lanConnected && !lanApplying) lanBroadcast();
}

function pushUndo() {
  if (busy) return;
  undoStack.push(JSON.stringify(state));
  if (undoStack.length > 50) undoStack.shift();
}

function undoLast() {
  if (lanMode && lanRole === "client") return;
  if (busy) return;
  if (aiBlocksInput()) return;
  /* Annulation pendant le draft : retire le dernier champion choisi. */
  if (buildMode && buildMode.draft && buildMode.draftHistory && buildMode.draftHistory.length) {
    const last = buildMode.draftHistory.pop();
    const idx = state.decks[last.player].lastIndexOf(last.charId);
    if (idx >= 0) state.decks[last.player].splice(idx, 1);
    buildMode.pickCount = last.prevPickCount;
    buildMode.player = last.prevPlayer;
    save();
    renderLibrary();
    renderDecks();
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
  /* Annulation pendant la construction (non-draft) : retire le dernier champion ajouté. */
  if (buildMode && !buildMode.draft) {
    const cur = buildMode.player;
    const deck = state.decks[cur];
    if (deck && deck.length) {
      deck.pop();
      save();
      renderDecks();
      renderLibrary();
      return;
    }
  }
  if (!undoStack.length) {
    alert("Rien à annuler.");
    return;
  }
  const snap = JSON.parse(undoStack.pop());
  Object.keys(state).forEach((k) => delete state[k]);
  Object.assign(state, snap);
  selectedTokenId = null;
  reachable = [];
  attackCells = [];
    pendingAbility = null;
    pendingSpawn = null;
    pendingReplaceChoice = null;
    busy = false;
  fx = emptyFx();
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

function teamHasRole(player, role) {
  return (state.decks[player] || []).some((id) => charRole(id) === role);
}

/* Règle des doublons : un champion peut apparaître dans plusieurs équipes,
   mais chaque équipe ne peut comporter qu'UN SEUL champion par classe/rôle
   (impossible d'avoir deux Soutiens, par exemple). */
function roleAlreadyPicked(player, role, exceptCharId) {
  return (state.decks[player] || []).some((id) =>
    id !== exceptCharId && charRole(id) === role
  );
}
function canAddToTeam(player, charId) {
  const c = charById(charId);
  if (!c) return false;
  const deck = state.decks[player] || [];
  if (deck.length >= teamSizeTarget()) return false;
  return !roleAlreadyPicked(player, c.role, charId);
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

function normalizeTeam(ids, size) {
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
      .filter((id) => out.indexOf(id) < 0 && !roles.has(charRole(id)));
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    rest.forEach((id) => {
      if (out.length >= size) return;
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
function teamSizeTarget() {
  if (isQuad()) return 4;
  return isRampage() ? 3 : CLASS_ORDER.length;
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

function randomFullTeam(exclude) {
  return randomTeam(CLASS_ORDER.length, exclude);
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

function openPlayMode() {
  setAiTeams([]);
  humanTeams = ["A", "B"];
  askChoicePrompt({
    icon: "🎮",
    title: "Nouvelle partie",
    text: "Choisissez le mode de jeu.",
    hint: "Objectif : 5 champions par équipe. Rampage : 3c3. 4 Joueurs : 4 équipes de 4, 2 actions par tour, sur l'arène 15×15. Doublons entre équipes autorisés, une seule classe par équipe.",
    cancel: "Annuler",
    options: [
      { label: "🎯 Mode Objectif", value: "classic" },
      { label: "💥 Mode Rampage (3c3)", value: "rampage" },
      { label: "⚔️ Mode 4 Joueurs (4c4c4c4)", value: "quad" }
    ]
  }).then((mode) => {
    if (!mode) { showHome(); return; }
    if (mode === "quad") { askQuadPlayerCount(mode); return; }
    askSelectionMethod(mode);
  });
}

/* En 4 joueurs, on demande combien d'humains jouent : A, B, C, D sont
   attribués dans cet ordre et les places restantes sont prises par l'IA. */
function setQuadPlayers(count) {
  const n = Math.max(1, Math.min(4, parseInt(count, 10) || 1));
  humanTeams = ["A", "B", "C", "D"].slice(0, n);
  setAiTeams(["A", "B", "C", "D"].slice(n));
}

function askQuadPlayerCount(mode) {
  askChoicePrompt({
    icon: "👥",
    title: "Joueurs humains — 4 Joueurs",
    text: "Combien de joueurs humains vont jouer sur l'arène 4J ?",
    hint: "Équipes A, B, C, D dans cet ordre. Les autres équipes sont contrôlées par l'IA.",
    cancel: "Annuler",
    options: [
      { label: "1 joueur · 3 IA", value: "1" },
      { label: "2 joueurs · 2 IA", value: "2" },
      { label: "3 joueurs · 1 IA", value: "3" },
      { label: "4 joueurs · sans IA", value: "4" }
    ]
  }).then((val) => {
    if (!val) { showHome(); return; }
    setQuadPlayers(val);
    askSelectionMethod(mode);
  });
}

/* Aléatoire / Normal (composition libre) / Draft. */
function askSelectionMethod(mode) {
  askChoicePrompt({
    icon: "🧩",
    title: "Sélection des champions",
    text: mode === "quad"
      ? "4 Joueurs : 4 champions par équipe, doublons entre équipes autorisés, sur l'arène 15×15."
      : mode === "rampage"
        ? "Rampage : 3 champions par équipe, doublons entre équipes autorisés."
        : "Objectif : 5 champions par équipe, doublons entre équipes autorisés.",
    hint: (mode === "quad" && aiTeams.length ? `IA : équipes ${aiTeams.join(", ")}. ` : "") +
      "Aléatoire : équipes tirées au sort. Normal : composez librement. Draft : chacun choisit à son tour.",
    cancel: "Annuler",
    options: [
      { label: "🎲 Aléatoire", value: "random" },
      { label: "✍️ Normal", value: "free" },
      { label: "🔁 Draft", value: "draft" }
    ]
  }).then((method) => {
    if (!method) { showHome(); return; }
    if (method === "random") { startRandomGame(mode); return; }
    openTerrainPicker(mode, method);
  });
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
  return Object.keys(GAME.maps).filter((id) => mapFitsMode(GAME.maps[id], mode));
}
function currentMode() {
  return state && state.mode === "quad" ? "quad" : state && state.mode === "rampage" ? "rampage" : "classic";
}

function openTerrainPicker(mode, method) {
  let ids = mapIdsForMode(mode);
  if (!ids.length) {
    alert("Aucun terrain disponible.");
    showHome();
    return;
  }
  const options = ids.map((id) => ({ label: GAME.maps[id].name, value: id }));
  options.push({ label: "🎲 Au hasard", value: "__random__" });
  askChoicePrompt({
    icon: "🗺️",
    title: mode === "quad" ? "4 Joueurs — choisir l'arène" : mode === "rampage" ? "Rampage — choisir le terrain" : "Choisir le terrain",
    text: mode === "quad"
      ? "L'arène 15×15 possède 4 zones de départ de 5×3 cases, centrées sur chaque côté. Vous pouvez la modifier depuis l'onglet Terrains."
      : "Sur quel terrain voulez-vous jouer ?",
    cancel: "Annuler",
    options
  }).then((val) => {
    if (!val) { showHome(); return; }
    let id = val;
    if (id === "__random__") id = ids[Math.floor(Math.random() * ids.length)];
    startConfiguredGame(id, mode, method);
  });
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
  save();
  renderDecks();
  refreshMapSelectOptions();
  if (method === "draft") beginDraft();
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
  renderBuildBanner();
  save();
  renderDecks();
  startGame();
}

function beginTeamBuild() {
  buildMode = { player: activeTeams()[0] };
  state.decks = teamMap([]);
  save();
  renderDecks();
  hideHome();
  document.querySelector('[data-tab="library"]').click();
  renderLibrary();
}

function renderBuildBanner() {
  const banner = document.getElementById("build-banner");
  if (!banner) return;
  if (!buildMode) {
    banner.style.display = "none";
    banner.innerHTML = "";
    return;
  }
  if (onlineMode && !buildMode.draft) buildMode.player = lanLocalTeam();
  const cur = buildMode.player;
  const draft = !!buildMode.draft;
  const target = teamSizeTarget();
  const filled = state.decks[cur].length;
  const done = {};
  activeTeams().forEach((p) => { done[p] = teamComplete(p); });
  banner.style.display = "flex";
  const teamsHtml = onlineMode
    ? `<span class="build-teams"><span class="build-team-btn active">Équipe ${cur}</span></span>`
    : draft
      ? `<span class="build-teams"><button class="build-cancel">Annuler</button></span>`
      : `<span class="build-teams">
      ${activeTeams().map((p) => `<button class="build-team-btn ${cur === p ? "active" : ""} ${done[p] ? "done" : ""}" data-team="${p}"${isAiTeam(p) ? " disabled" : ""}>${p}${isAiTeam(p) ? " 🤖" : ""}${done[p] ? " ✓" : ""}</button>`).join("")}
      <button class="build-cancel">Annuler</button>
    </span>`;
  const progressText = filled >= target
    ? "Équipe complète !"
    : `${filled}/${target} champions · 1 classe par équipe · doublons entre équipes autorisés`;
  banner.innerHTML = `
    <span class="build-title player-${cur.toLowerCase()}">${draft ? "Draft — " : ""}Équipe ${cur} — ${filled}/${target}</span>
    <span class="build-progress">${progressText}</span>
    ${teamsHtml}
  `;
  if (!onlineMode && !draft) {
    banner.querySelectorAll(".build-team-btn").forEach((b) => {
      b.addEventListener("click", () => {
        buildMode.player = b.dataset.team;
        renderLibrary();
      });
    });
  }
  if (!onlineMode) {
    const cb = banner.querySelector(".build-cancel");
    if (cb) cb.addEventListener("click", cancelBuild);
  }
}

/* Ajoute un champion à l'équipe en cours. Recliquer sur une carte déjà
   choisie la retire. Une équipe ne peut contenir qu'un champion par classe ;
   les doublons entre équipes restent autorisés. */
function pickForBuild(charId) {
  if (!buildMode) return;
  if (buildMode.draft) return draftPick(charId);
  const cur = buildMode.player;
  const deck = state.decks[cur] || [];
  if (deck.indexOf(charId) >= 0) {
    removeFromBuild(charId);
    return;
  }
  if (deck.length >= teamSizeTarget()) {
    alert(`L'équipe ${cur} est déjà complète.`);
    return;
  }
  const c = charById(charId);
  if (roleAlreadyPicked(cur, c ? c.role : "")) {
    alert(`L'équipe ${cur} possède déjà un ${c ? roleLabel(c.role) : "champion"} : une seule classe par équipe.`);
    return;
  }
  deck.push(charId);
  save();
  renderDecks();
  if (onlineMode) {
    onlineSend({ type: "live-deck", team: cur, deck: state.decks[cur].slice() });
    renderLibrary();
    if (teamComplete(cur)) onlineLocalBuildDone();
    return;
  }
  if (teamComplete(cur)) {
    /* Quand l'équipe suivante est contrôlée par l'IA, elle est composée
       automatiquement ; on enchaîne jusqu'au prochain joueur humain. */
    const next = activeTeams().find((p) => !teamComplete(p));
    if (next && isAiTeam(next)) {
      aiBuildTeam(next);
      return;
    }
    if (next) buildMode.player = next;
  }
  renderLibrary();
  if (allTeamsComplete()) finishBuild();
}

/* Retire un champion de l'équipe en cours (clic sur une carte déjà choisie). */
function removeFromBuild(charId) {
  if (!buildMode || buildMode.draft) return;
  const cur = buildMode.player;
  const deck = state.decks[cur] || [];
  const idx = deck.indexOf(charId);
  if (idx < 0) return;
  deck.splice(idx, 1);
  save();
  renderDecks();
  if (onlineMode) onlineSend({ type: "live-deck", team: cur, deck: deck.slice() });
  renderLibrary();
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
  buildMode = { player: "A", draft: true, pickCount: 1 };
  save();
  renderDecks();
  hideHome();
  const tab = document.querySelector('[data-tab="library"]');
  if (tab) tab.click();
  renderLibrary();
}

/* Valide un choix de draft : une seule classe par équipe, mais le même
   champion peut être pris par une autre équipe. */
function draftCanPick(player, charId) {
  if (!charById(charId)) return false;
  return canAddToTeam(player, charId);
}

function draftPick(charId) {
  if (!buildMode || !buildMode.draft) return;
  const cur = buildMode.player;
  if (onlineMode && cur !== lanLocalTeam()) return;
  if (!draftCanPick(cur, charId)) return;
  const deck = state.decks[cur] || [];

  if (onlineMode && lanRole === "client") {
    onlineSend({ type: "draft-pick", charId, team: cur });
    return;
  }
  state.decks[cur].push(charId);
  buildMode.draftHistory = buildMode.draftHistory || [];
  buildMode.draftHistory.push({ player: cur, charId, prevPlayer: buildMode.player, prevPickCount: buildMode.pickCount });
  save();
  if (onlineMode) { onlineDraftAfterPick(); return; }
  afterDraftPickLocal();
}

/* En local, on suit le cycle de draft (A, B, B, A, A, B…).
   Les équipes IA choisissent automatiquement leur tour. */
function afterDraftPickLocal() {
  if (allTeamsComplete()) { finishDraft(); return; }
  const next = nextDraftPlayer();
  if (next) {
    buildMode.player = next;
    if (isAiTeam(next)) { aiDraftPick(); return; }
  }
  renderLibrary();
}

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
  renderBuildBanner();
  if (noReserveMode()) {
    state.starters = teamMap((p) => (state.decks[p] || []).slice());
    save();
    startGame();
  } else {
    openStarterDialog({ askMap: false });
  }
}

function cancelBuild() {
  buildMode = null;
  renderBuildBanner();
  renderLibrary();
  showHome();
}

function finishBuild() {
  if (!allTeamsComplete()) return;
  buildMode = null;
  renderBuildBanner();
  renderDecks();
  save();
  if (noReserveMode()) {
    state.starters = teamMap((p) => (state.decks[p] || []).slice());
    save();
    startGame();
  } else {
    openStarterDialog({ askMap: false });
  }
}

function startRandomGame(mode) {
  let ids = mapIdsForMode(mode);
  if (!ids.length) {
    alert("Aucun terrain disponible.");
    showHome();
    return;
  }
  const id = ids[Math.floor(Math.random() * ids.length)];
  setActiveMap(id);
  state = defaultState();
  state.mode = (mode === "rampage" || mode === "quad") ? mode : "classic";
  buildMode = null;
  renderBuildBanner();
  activeTeams().forEach((p) => {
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
  undoStack = [];
  selectedTokenId = null;
  reachable = [];
  attackCells = [];
  pendingAbility = null;
  pendingSpawn = null;
  pendingReplaceChoice = null;
  save();
  renderDecks();
  startGame();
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
  if (GAME.edgeSet.has(key)) return true;
  if ((state.arkWalls || []).some((w) => w && w.key === key)) return true;
  return false;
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

function distanceManhattan(tok, x2, y2) {
  return Math.abs(x2 - tok.x) + Math.abs(y2 - tok.y);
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

function tokenAt(x, y) {
  return state.tokens.find((t) => !t.dead && t.x === x && t.y === y) || null;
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
    if (document.body.classList.contains("bigscreen") && btn.dataset.tab !== "board") {
      setBigScreen(false);
    }
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById("tab-" + btn.dataset.tab).classList.add("active");
    if (btn.dataset.tab === "board") renderBoard();
    if (btn.dataset.tab === "maps") renderMapGallery();
    toggleNavMenu(false);
    hideHome();
  });
});

/* Navigation regroupée dans un seul bouton fixe en haut à droite : le menu
   contient Plateau, 3D, Champions, Terrains et Accueil. */
function toggleNavMenu(open) {
  const btn = document.getElementById("nav-menu-btn");
  const menu = document.getElementById("nav-menu");
  if (!btn || !menu) return;
  const show = open === undefined ? menu.hidden : !!open;
  menu.hidden = !show;
  btn.setAttribute("aria-expanded", show ? "true" : "false");
}

const navMenuBtn = document.getElementById("nav-menu-btn");
if (navMenuBtn) navMenuBtn.addEventListener("click", () => toggleNavMenu());
document.addEventListener("click", (e) => {
  const menu = document.getElementById("nav-menu");
  if (!menu || menu.hidden || !e.target) return;
  const btn = document.getElementById("nav-menu-btn");
  if (btn && btn.contains(e.target)) return;
  if (!menu.contains(e.target)) toggleNavMenu(false);
});

/* ---------- Librairie ---------- */

const libSearch = document.getElementById("lib-search");
const libRole = document.getElementById("lib-role");
libSearch.addEventListener("input", renderLibrary);
libRole.addEventListener("change", renderLibrary);

function renderRoleOptions() {
  const select = document.getElementById("lib-role");
  select.innerHTML = '<option value="">Tous les rôles</option>';
  Array.from(new Set(GAME.characters.map((c) => c.role))).forEach((role) => {
    const opt = document.createElement("option");
    opt.value = role;
    opt.textContent = roleLabel(role);
    select.appendChild(opt);
  });
}

function renderLibrary() {
  const list = document.getElementById("library-list");
  list.innerHTML = "";
  const q = libSearch.value.toLowerCase();
  const r = libRole.value;
  const chars = GAME.characters.filter(
    (c) => (r === "" || c.role === r) && (q === "" || c.name.toLowerCase().includes(q))
  );
  if (!chars.length) {
    list.innerHTML = '<p class="empty-msg">Aucun Champion.</p>';
  }
  chars.forEach((c) => {
    const card = document.createElement("div");
    card.className = "char-card";
    card.style.setProperty("--card-color", CAST_COLORS[c.id] || "#c5d3e8");
    card.style.setProperty("--card-tint", (CAST_COLORS[c.id] || "#c5d3e8") + "26");

    let btnLabel = "Ajouter au deck";
    let btnDisabled = false;
    if (buildMode) {
      const cur = buildMode.player;
      card.dataset.team = cur;
      const deck = state.decks[cur] || [];
      const picked = deck.indexOf(c.id) >= 0;
      const roleTaken = !picked && roleAlreadyPicked(cur, c.role);
      const notMyTurn = buildMode.draft && onlineMode && cur !== lanLocalTeam();
      if (notMyTurn) {
        card.classList.add("build-disabled");
        btnLabel = "Tour de l'adversaire";
        btnDisabled = true;
      } else if (buildMode.draft) {
        if (picked) {
          btnLabel = "Déjà choisi";
          btnDisabled = true;
        } else if (deck.length >= teamSizeTarget()) {
          btnLabel = "Équipe complète";
          btnDisabled = true;
        } else if (roleTaken) {
          card.classList.add("build-disabled");
          btnLabel = `Classe ${roleLabel(c.role)} déjà présente`;
          btnDisabled = true;
        } else {
          btnLabel = `Choisir pour l'équipe ${cur}`;
        }
      } else if (picked) {
        card.classList.add("build-picked");
        btnLabel = `Retirer de l'équipe ${cur}`;
      } else if (deck.length >= teamSizeTarget()) {
        btnLabel = "Équipe complète";
        btnDisabled = true;
      } else if (roleTaken) {
        card.classList.add("build-disabled");
        btnLabel = `Classe ${roleLabel(c.role)} déjà présente`;
        btnDisabled = true;
      } else {
        btnLabel = `Ajouter à l'équipe ${cur}`;
      }
    }
    card.innerHTML = `
      <div class="char-top">
        <div class="char-avatar">${esc(c.name.charAt(0))}</div>
        <div class="char-head">
          <span class="char-name">${c.id === "calix" ? '<span class="char-brick" title="Création">🧱</span>' : ""}${esc(c.name)}</span>
          <span class="char-role">${c.number ? "n°" + c.number + " · " : ""}${roleLabel(c.role)}</span>
        </div>
      </div>
      <div class="char-stats">
        <span>PV ${c.hp}</span><span>ATQ ${c.atk}</span><span>DÉP ${c.mouvement}</span><span>PORTÉE ${c.range}</span>
      </div>
      <div class="char-ability"><strong>${esc(c.ability.name)}</strong> — ${esc(c.ability.desc)}</div>
      ${c.passive && c.passive.name ? `<div class="char-passive"><strong>Passif : ${esc(c.passive.name)}</strong> — ${esc(c.passive.desc)}</div>` : ""}
      ${buildMode ? `<button class="btn-add" data-id="${c.id}"${btnDisabled ? " disabled" : ""}>${btnLabel}</button>` : ""}
    `;
    list.appendChild(card);
    const addBtn = card.querySelector(".btn-add");
    if (addBtn) {
      addBtn.addEventListener("click", () => {
        if (btnDisabled) return;
        pickForBuild(c.id);
      });
    }
  });
  renderBuildBanner();
}

function renderDecks() {
  // L'onglet Decks a été retiré ; plus de rendu nécessaire.
}

/* ---------- Détail Champion ---------- */

const dialog = document.getElementById("char-dialog");
document.getElementById("dialog-close").addEventListener("click", () => dialog.close());

function openCharDialog(c, currentHp) {
  const cnt = document.getElementById("char-dialog-content");
  const cc = CAST_COLORS[c.id] || "#c5d3e8";
  cnt.style.setProperty("--card-color", cc);
  cnt.style.setProperty("--card-tint", cc + "26");
  cnt.innerHTML = `
    <div class="char-top">
      <div class="char-avatar">${esc(c.name.charAt(0))}</div>
      <div>
        <h2>${c.id === "calix" ? '<span class="char-brick" title="Création">🧱</span>' : ""}${esc(c.name)}</h2>
        <p class="char-role">${c.number ? "n°" + c.number + " · " : ""}${roleLabel(c.role)}</p>
      </div>
    </div>
    <div class="char-stats">
      <span>PV ${currentHp != null ? `${currentHp}/${c.hp}` : c.hp}</span><span>ATQ ${c.atk}</span><span>DÉP ${c.mouvement}</span><span>PORTÉE ${c.range}</span>
    </div>
    <div class="char-ability"><strong>${esc(c.ability.name)}</strong> — ${esc(c.ability.desc)}</div>
    ${c.passive && c.passive.name ? `<div class="char-passive"><strong>Passif : ${esc(c.passive.name)}</strong> — ${esc(c.passive.desc)}</div>` : ""}
  `;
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
  if (o.icon) askDialog.querySelector(".ask-icon").textContent = o.icon;
  if (o.yes) askYes.style.display = "";
  else askYes.style.display = "none";
  askChoice.innerHTML = "";
  askChoice.style.display = "none";
  askDialog.showModal();
  return new Promise((resolve) => {
    askResolver = resolve;
  });
}

/* Fenêtre de choix multiple (ex : quantité de PV à donner). */
function askChoicePrompt(opts) {
  const o = opts || {};
  /* Partie en ligne : l'hébergeur applique l'action du client mais la fenêtre
     doit s'ouvrir chez le client. On relaie la question et on attend la réponse.
     localOnly force la fenêtre chez l'hôte (ex : remplacement d'un champion
     qui appartient à l'hôte pendant le tour du client). */
  if (lanMustRelayAsk() && !o.localOnly) {
    return relayAskLocal({
      kind: "choice",
      opts: {
        title: o.title, text: o.text, hint: o.hint, icon: o.icon, cancel: o.cancel,
        options: (o.options || []).map((x) => ({ label: x.label, value: x.value }))
      }
    });
  }
  askTitle.textContent = o.title || "Choisissez";
  askText.textContent = o.text || "";
  askHint.textContent = o.hint || "";
  askHint.style.display = o.hint ? "block" : "none";
  if (o.icon) askDialog.querySelector(".ask-icon").textContent = o.icon;
  askYes.style.display = "none";
  askNo.textContent = o.cancel || "Annuler";
  askNo.style.display = "";
  askChoice.innerHTML = "";
  askChoice.style.display = "flex";
  (o.options || []).forEach((opt) => {
    const b = document.createElement("button");
    b.className = "ask-btn ask-btn-primary";
    b.textContent = opt.label;
    b.addEventListener("click", () => closeAsk(opt.value));
    askChoice.appendChild(b);
  });
  /* IA : si un choix est déjà préparé (transfusion de MOM'S), on l'applique
     sans ouvrir la fenêtre. */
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

function closeAsk(value) {
  if (!askDialog.open) return;
  askDialog.close();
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
  /* Partie en ligne : la fenêtre s'ouvre chez le joueur qui contrôle CALIX
     (le client), pas chez l'hébergeur -> on relaie la question puis la réponse. */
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
  /* L'hébergeur resynchronise le client après ce choix (appliqué hors action). */
  lanBroadcast();
}

/* Fenêtre « quelle case spéciale ? » -> promesse résolue par le type choisi
   (ou null si annulée). Réutilisée en local et côté client (relais en ligne). */
function openCalixTypeDialog(tokenId, avail) {
  askTitle.textContent = "Création";
  askText.textContent = "Quelle case spéciale CALIX pose-t-il ?";
  askHint.textContent = avail
    .map((t) => `${CALIX_TYPE_LABEL[t]} : ${calixQuotaLeft(tokenId, t)} restante(s)`)
    .join(" — ");
  askHint.style.display = "block";
  askDialog.querySelector(".ask-icon").textContent = "🧱";
  askYes.style.display = "none";
  askNo.textContent = "Annuler";
  askNo.style.display = "";
  askChoice.innerHTML = "";
  askChoice.style.display = "flex";
  avail.forEach((t) => {
    const b = document.createElement("button");
    b.className = "ask-btn ask-btn-primary";
    b.textContent = CALIX_TYPE_LABEL[t];
    b.addEventListener("click", () => closeAsk(t));
    askChoice.appendChild(b);
  });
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
  closeAsk(false);
});

/* ---------- Titulaires ---------- */

const starterDialog = document.getElementById("starter-dialog");

function openStarterDialog(opts) {
  const askMap = !opts || opts.askMap !== false;
  const content = document.getElementById("starter-content");
  content.innerHTML = "";
  activeTeams().forEach((player) => {
    const col = document.createElement("div");
    col.className = "starter-col";
    const pickCount = Math.min(3, (state.decks[player] || []).length);
    col.innerHTML = `<h3>Équipe ${player} — choisissez ${pickCount} titulaires</h3>`;
    state.decks[player].forEach((id) => {
      const c = charById(id);
      if (!c) return;
      const chip = document.createElement("button");
      chip.className = "starter-chip";
      chip.dataset.player = player;
      chip.textContent = `${c.name} (${roleLabel(c.role)})`;
      chip.addEventListener("click", () => {
        chip.classList.toggle("picked");
        updateStarterConfirm();
      });
      col.appendChild(chip);
    });
    content.appendChild(col);
  });

  const confirmBtn = document.getElementById("starter-confirm");
  confirmBtn.disabled = true;
  confirmBtn.onclick = async () => {
    const picks = teamMap([]);
    document.querySelectorAll(".starter-chip.picked").forEach((chip) => {
      if (picks[chip.dataset.player]) picks[chip.dataset.player].push(chip.textContent.split(" (")[0]);
    });
    const byId = (name) => GAME.characters.find((c) => c.name === name).id;
    const starters = teamMap((p) => picks[p].map(byId));

    const mapIds = Object.keys(GAME.maps).filter((id) => GAME.maps[id]);
    let wantRandom = false;
    if (askMap && mapIds.length > 1) {
      wantRandom = await askConfirm({
        icon: "🎲",
        title: "Terrain au hasard",
        text: "Voulez-vous jouer sur un terrain tiré au hasard ?",
        hint: "Non = garder le terrain actuel : « " + GAME.maps[GAME.activeMap].name + " ».",
        yes: "Oui, au hasard",
        no: "Non"
      });
    }

    const keepDecks = teamMap((p) => (state.decks[p] || []).slice());
    if (wantRandom) {
      randomMapFor();
      state.decks = keepDecks;
      save();
      renderDecks();
    }
    state.starters = starters;
    save();
    starterDialog.close();
    startGame();
  };
  updateStarterConfirm();
  /* Mode IA : l'ordinateur choisit lui-même ses 3 titulaires. */
  if (aiMode) aiPickStartersInDialog();
  starterDialog.showModal();
}

function updateStarterConfirm() {
  const picked = teamMap(0);
  document.querySelectorAll(".starter-chip.picked").forEach((chip) => {
    if (picked[chip.dataset.player] != null) picked[chip.dataset.player]++;
  });
  const confirmBtn = document.getElementById("starter-confirm");
  const ok = activeTeams().every((p) => picked[p] === Math.min(3, (state.decks[p] || []).length));
  confirmBtn.disabled = !ok;
  if (ok) confirmBtn.textContent = "Déployer les équipes";
}

/* ---------- Partie / Plateau ---------- */

function startGame() {
  resetGameStats();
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
  state.placingStage = noReserveMode() ? "champion" : "objective";
  state.placingQueue = teamMap((p) => (state.starters[p] || []).slice());
  state.rapidoBuff = null;
  state.bettaCharges = 2;
  state.scrabTriggered = {};
  state.specialCells = [];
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
        state.reserve[player].push({ charId, hp: c.hp });
      });
    });
    log("Phase de placement : chaque équipe doit placer son objectif puis ses 3 titulaires dans sa zone.");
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

const NEXUS_SVG =
  '<svg class="nexus" viewBox="0 0 40 40" aria-hidden="true">' +
  '<circle class="nx-track" cx="20" cy="20" r="16"/>' +
  '<circle class="nx-gauge" cx="20" cy="20" r="16"/>' +
  '<g class="nx-reticle">' +
  '<line x1="20" y1="1" x2="20" y2="7"/><line x1="20" y1="33" x2="20" y2="39"/>' +
  '<line x1="1" y1="20" x2="7" y2="20"/><line x1="33" y1="20" x2="39" y2="20"/>' +
  "</g>" +
  '<path class="nx-core" d="M20 11 L27.79 15.5 L27.79 24.5 L20 29 L12.21 24.5 L12.21 15.5 Z"/>' +
  '<path class="nx-inner" d="M20 15 L24.5 17.5 L24.5 22.5 L20 25 L15.5 22.5 L15.5 17.5 Z"/>' +
  '<g class="nx-cracks">' +
  '<path class="nx-crack-1" d="M12.6 15.8 L17 19.4 L15.1 21.4 L19.6 25.2"/>' +
  '<path class="nx-crack-2" d="M27.4 16.4 L23.4 18.9 L26 21 L22 24.6"/>' +
  "</g>" +
  "</svg>";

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
  const ratio = c && c.hp > 0 ? tok.hp / c.hp : null;
  const key = ratio === null ? "idle" : ratio > 0.6 ? "blue" : ratio > 0.3 ? "yellow" : "red";
  const [core, soft, line] = HB_PALETTE[key];
  el.style.setProperty("--hb-core", core);
  el.style.setProperty("--hb-soft", soft);
  el.style.setProperty("--hb-line", line);
}

/* ---------- Aperçu du trajet au survol ----------
   Montre exactement les cases qui seront traversées si le joueur clique sur la
   case survolée : le trajet affiché et le trajet appliqué sont calculés par la
   même fonction pathTo, donc l'aperçu est une promesse tenue. Les cases de feu
   du trajet ressortent, car chacune coûte 1 dégât. */
function showPathPreview(x, y) {
  clearPathPreview();
  if (busy || editMode || pendingAbility || state.winner || state.phase !== "playing") return;
  const sel = tokenById(selectedTokenId);
  if (!sel || sel.dead || !isTurnOf(sel.player)) return;
  if (!reachable.some(([rx, ry]) => rx === x && ry === y)) return;
  /* cellClick attaque avant de se déplacer : sur ces cases-là, pas d'aperçu de
     trajet, puisque le clic n'aurait pas pour effet de déplacer le champion. */
  if (canAttackAt(x, y) && arkWallBetween(sel.x, sel.y, x, y)) return;
  const path = pathTo(sel, x, y);
  if (!path) return;
  const board = document.getElementById("board");
  path.slice(1).forEach(([px, py]) => {
    const el = board.querySelector(`.cell[data-x="${px}"][data-y="${py}"]`);
    if (!el) return;
    el.classList.add("path-trail");
    if (isFire(px, py)) el.classList.add("path-fire");
    pathPreview.push(el);
  });
}

function clearPathPreview() {
  pathPreview.forEach((el) => {
    el.classList.remove("path-trail", "path-fire");
  });
  pathPreview = [];
}

/* Le plateau est dimensionné en pixels pour occuper tout l'espace disponible
   sans jamais écraser les cases : on respecte toujours le ratio du terrain. */
function fitBoard(force) {
  const board = document.getElementById("board");
  const wrap = document.getElementById("board-wrap");
  if (!board || !GAME.map || !GAME.map.rows || !GAME.map.cols) return;
  const big = document.body.classList.contains("bigscreen");
  const fitKey = [big ? 1 : 0, GAME.activeMap, GAME.map.cols, GAME.map.rows,
    window.innerWidth, window.innerHeight].join("|");
  if (!force && board.dataset.fitKey === fitKey) return;

  const ratio = GAME.map.cols / GAME.map.rows;
  let availW, availH;
  if (big) {
    availW = Math.max(200, window.innerWidth - 16);
    availH = Math.max(160, window.innerHeight - 56);
  } else {
    availW = wrap ? wrap.clientWidth : 0;
    availH = wrap ? wrap.clientHeight : 0;
    if (!availW || !availH) return;
  }
  let w = availW;
  let h = w / ratio;
  if (h > availH) {
    h = availH;
    w = h * ratio;
  }
  board.style.width = Math.floor(w) + "px";
  board.style.height = Math.floor(h) + "px";
  board.dataset.fitKey = fitKey;
}

function renderBoard() {
  const board = document.getElementById("board");
  board.innerHTML = "";
  pathPreview = [];
  board.style.gridTemplateColumns = `repeat(${GAME.map.cols}, 1fr)`;
  board.style.gridTemplateRows = `repeat(${GAME.map.rows}, 1fr)`;
  board.classList.toggle("board-square", GAME.map.cols === GAME.map.rows);
  board.dataset.mapId = GAME.activeMap;

  const occupied = {};
  state.tokens.filter((t) => !t.dead).forEach((t) => {
    const key = `${t.x},${t.y}`;
    (occupied[key] = occupied[key] || []).push(t);
  });

  const reachSet = new Set(reachable.map(([x, y]) => `${x},${y}`));
  const atkSet = new Set(attackCells.map(([x, y]) => `${x},${y}`));
  const dangerSet = dangerCellSet();
  const boardTeams = editMode ? TEAMS : activeTeams();

  /* Pré-calcul une seule fois par rendu : évite de parcourir les zones et
     les murs pour chaque case (principale source de latence du plateau). */
  const spawnKeys = new Set();
  const guardKeys = new Set();
  const editZoneKeys = new Set();
  boardTeams.forEach((p) => {
    (GAME.startZones[p] || []).forEach(([zx, zy]) => {
      spawnKeys.add(p + "|" + zx + "," + zy);
      if (zoneEditPlayer === p) editZoneKeys.add(zx + "," + zy);
    });
    (state.guardZones || []).forEach((gz) => {
      if (gz.player !== p) return;
      for (let gy = gz.y - 1; gy <= gz.y + 1; gy++) {
        for (let gx = gz.x - 1; gx <= gz.x + 1; gx++) guardKeys.add(p + "|" + gx + "," + gy);
      }
    });
  });
  const wallMap = new Map((state.walls || []).map((w) => [w.x + "," + w.y, w]));
  const fragment = document.createDocumentFragment();

  const selTok = tokenById(selectedTokenId);
  const selOwnTurn = selTok && !selTok.dead && isTurnOf(selTok.player);
  const speedSpent = selOwnTurn && selTok.speedUsed;

  const scrabTok = pendingAbility && pendingAbility.type === "scrab" ? tokenById(pendingAbility.tokenId) : null;
  const scrabTargetSet = new Set();
  if (pendingAbility && pendingAbility.type === "scrab") {
    (pendingAbility.targets || []).forEach((id) => {
      const t = tokenById(id);
      if (t && !t.dead) scrabTargetSet.add(`${t.x},${t.y}`);
    });
  }

  const se7enSet = new Set();
  if (pendingAbility && pendingAbility.type === "se7en") {
    const st = tokenById(pendingAbility.tokenId);
    if (st) {
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (dx !== 0 && dy !== 0) continue;
          se7enSet.add(`${st.x + dx},${st.y + dy}`);
        }
      }
    }
  }

  const allyHealSet = new Set();
  if (pendingAbility && pendingAbility.targets) {
    pendingAbility.targets.forEach((tid) => {
      const t = tokenById(tid);
      if (t) allyHealSet.add(`${t.x},${t.y}`);
    });
  }

  /* CALIX : surligne uniquement les cases à portée où elle a le droit de poser. */
  const calixRangeSet = new Set();
  if (pendingAbility && pendingAbility.type === "calix") {
    const calixTok = tokenById(pendingAbility.tokenId);
    if (calixTok) {
      const calixChar = charById(calixTok.charId);
      for (let dy = -calixChar.range; dy <= calixChar.range; dy++) {
        for (let dx = -calixChar.range; dx <= calixChar.range; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (dx !== 0 && dy !== 0) continue;
          const cx = calixTok.x + dx;
          const cy = calixTok.y + dy;
          if (calixPlaceBlock(cx, cy, calixTok.player, calixTok)) continue;
          calixRangeSet.add(`${cx},${cy}`);
        }
      }
    }
  }

  const jayAura = new Set();
  state.tokens.forEach((t) => {
    if (t.charId !== "jay" || t.dead || !t.jayAura) return;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        jayAura.add(`${t.x + dx},${t.y + dy}`);
      }
    }
  });

  const xixzAura = new Set();
  state.tokens.forEach((t) => {
    if (t.charId !== "xixz" || t.dead) return;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue; /* XIXZ ne bénéficie pas de son Pacif */
        xixzAura.add(`${t.x + dx},${t.y + dy}`);
      }
    }
  });

  for (let y = 0; y < GAME.map.rows; y++) {
    for (let x = 0; x < GAME.map.cols; x++) {
      const cell = document.createElement("div");
      cell.className = "cell";
      cell.dataset.x = x;
      cell.dataset.y = y;

      boardTeams.forEach((p) => {
        const cellKey = p + "|" + x + "," + y;
        if (guardKeys.has(cellKey)) cell.classList.add("guard-zone", "guard-" + p.toLowerCase());
        if (spawnKeys.has(cellKey)) cell.classList.add("spawn-" + p.toLowerCase());
        if (zoneEditPlayer === p && editZoneKeys.has(x + "," + y)) cell.classList.add("zone-marked");
      });

      if (GAME.map.tiles[y][x] === 1) {
        cell.classList.add("wall");
      }

      if (state.phase === "placement") {
      if (inSpawnZone((lanMode && state.phase === "placement") ? lanLocalTeam() : state.placingPlayer, x, y)) cell.classList.add("placement-zone");
        if (cellPlaceable(x, y)) cell.classList.add("placeable");
      }

      if (isBurned(x, y)) cell.classList.add("shrink-burned");
      else if (dangerSet.has(`${x},${y}`)) cell.classList.add("shrink-danger");

      const dw = wallMap.get(x + "," + y) || null;
      if (dw) {
        const dwEl = document.createElement("div");
        dwEl.className = "dwall";
        dwEl.textContent = dw.hp;
        dwEl.title = "Mur (1 PV)";
        cell.appendChild(dwEl);
      }

      if (isFire(x, y) && !specialCellAt(x, y)) {
        const fe = document.createElement("div");
        fe.className = "fire";
        if (isBurned(x, y)) {
          fe.classList.add("shrink-fire");
          fe.title = "Zone de feu (rétrécissement) : 1 dégât au passage et au début du tour — passage autorisé";
        } else {
          fe.title = "Case en feu : 1 dégât au passage";
        }
        cell.appendChild(fe);
      }

      if (isHealCell(x, y)) {
        const he = document.createElement("div");
        he.className = "special-heal";
        he.textContent = "✚";
        he.title = "Case de soin : +1 PV au passage ou à l'arrêt (non cumulable)";
        cell.appendChild(he);
      }

      if (isSpeedCell(x, y)) {
        const se = document.createElement("div");
        se.className = speedSpent ? "special-speed speed-spent" : "special-speed";
        se.textContent = "⚡";
        se.title = speedSpent
          ? "Case de vitesse déjà utilisée par ce champion ce tour (non cumulable)"
          : "Case de vitesse : double la mobilité restante si on s'y arrête (1 boost par tour) — ou au début du tour suivant si on y a fini son tour précédent";
        cell.appendChild(se);
      }

      if (isVoidCell(x, y)) {
        const ve = document.createElement("div");
        ve.className = "special-void";
        ve.title = "Case de vide : impassable, ligne de vue non bloquée";
        cell.appendChild(ve);
      }

      const sp = specialCellAt(x, y);
      if (sp) {
        const se = document.createElement("div");
        const owner = sp.ownerName || "KOGA";
        if (sp.type === "fire") {
          se.className = "fire";
          se.title = `Case en feu (${owner}) : 1 dégât au passage`;
        } else if (sp.type === "heal") {
          se.className = "special-heal";
          se.textContent = "✚";
          se.title = `Case soin (${owner}) : +1 PV au passage`;
        } else if (sp.type === "speed") {
          se.className = "special-speed";
          se.textContent = "⚡";
          se.title = `Case de vitesse (${owner}) : double la mobilité restante si on s'y arrête`;
        } else {
          se.className = "special-block";
          se.textContent = "✖";
          se.title = `Case vide (${owner}) : impossible de s'y arrêter ou de la traverser`;
        }
        cell.appendChild(se);
      }

      if (edgeWalled(x, y, x, y - 1)) {
        const bar = document.createElement("div");
        bar.className = "ewall ewall-h";
        if (arkWallBetween(x, y, x, y - 1)) {
          bar.classList.add("ewall-ark");
          bar.title = "Mur d'ARK (1 PV) — attaquable";
        }
        cell.appendChild(bar);
      }
      if (edgeWalled(x, y, x - 1, y)) {
        const bar = document.createElement("div");
        bar.className = "ewall ewall-v";
        if (arkWallBetween(x, y, x - 1, y)) {
          bar.classList.add("ewall-ark");
          bar.title = "Mur d'ARK (1 PV) — attaquable";
        }
        cell.appendChild(bar);
      }

      if (editMode) {
        const strip = (cls, title, fn) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "estrip " + cls;
          b.title = title;
          b.addEventListener("click", (e) => {
            e.stopPropagation();
            fn();
          });
          return b;
        };
        cell.appendChild(strip("estrip estrip-top", "Ajouter / retirer le mur en haut", () => toggleEditWall(x, y, x, y - 1)));
        cell.appendChild(strip("estrip estrip-right", "Ajouter / retirer le mur à droite", () => toggleEditWall(x, y, x + 1, y)));
        cell.appendChild(strip("estrip estrip-bottom", "Ajouter / retirer le mur en bas", () => toggleEditWall(x, y, x, y + 1)));
        cell.appendChild(strip("estrip estrip-left", "Ajouter / retirer le mur à gauche", () => toggleEditWall(x, y, x - 1, y)));
        const fb = strip("efire", "Ajouter / retirer le feu", () => toggleEditFire(x, y));
        fb.textContent = "♨";
        cell.appendChild(fb);
        const hb = strip("eheal", "Ajouter / retirer la case de soin", () => toggleEditCellList("healCells", x, y));
        hb.textContent = "✚";
        cell.appendChild(hb);
        const sb = strip("espeed", "Ajouter / retirer la case de vitesse", () => toggleEditCellList("speedCells", x, y));
        sb.textContent = "⚡";
        cell.appendChild(sb);
        const vb = strip("evoid", "Ajouter / retirer la case de vide", () => toggleEditCellList("voidCells", x, y));
        vb.textContent = "∅";
        cell.appendChild(vb);
      }

      boardTeams.forEach((player) => {
        const o = objectiveDef(player);
        if (o.x < 0 || o.y < 0) return;
        if (state.phase === "placement" && !state.objectivePos[player]) return;
        if (x === o.x && y === o.y) {
          const ratio = Math.max(0, Math.min(1, state.objectives[player] / o.hp));
          const obj = document.createElement("div");
          obj.className = "objective objective-" + player.toLowerCase();
          if (ratio <= 0.34) obj.classList.add("nx-hurt-2");
          else if (ratio <= 0.67) obj.classList.add("nx-hurt-1");
          if (ratio <= 0) obj.classList.add("nx-dead");
          obj.style.setProperty("--hp", String(ratio));
          obj.innerHTML = NEXUS_SVG;
          obj.title = `Objectif de l'équipe ${player} - ${state.objectives[player]}/${o.hp} PV`;
          cell.appendChild(obj);
          const ohp = document.createElement("div");
          ohp.className = "objective-hp objective-hp-" + player.toLowerCase();
          ohp.textContent = `${state.objectives[player]}/${o.hp}`;
          ohp.title = `Points de vie de l'objectif de l'équipe ${player}`;
          cell.appendChild(ohp);
        }
      });

      if (reachSet.has(`${x},${y}`)) cell.classList.add("reachable");
      if (atkSet.has(`${x},${y}`)) cell.classList.add("attackable");
      if (scrabTok && inScrabGelZone(scrabTok.x, scrabTok.y, x, y)) cell.classList.add("scrab-zone");
      if (scrabTargetSet.has(`${x},${y}`)) cell.classList.add("scrab-target");
      if (jayAura.has(`${x},${y}`)) cell.classList.add("jay-aura");
      if (xixzAura.has(`${x},${y}`)) cell.classList.add("xixz-aura");
      if (se7enSet.has(`${x},${y}`)) cell.classList.add("se7en-target");
      if (allyHealSet.has(`${x},${y}`)) cell.classList.add("ally-heal-target");
      if (calixRangeSet.has(`${x},${y}`)) cell.classList.add("calix-range");

      const toks = occupied[`${x},${y}`];
      if (toks) {
        toks.forEach((t, i) => {
          const tok = document.createElement("div");
          tok.className = `token player-${String(t.player).toLowerCase()}`;
          tok.textContent = charById(t.charId).name.slice(0, 8);
          if (t.charId === "calix") {
            const brick = document.createElement("span");
            brick.className = "token-brick";
            brick.textContent = "🧱";
            brick.title = "Création";
            tok.appendChild(brick);
          }
          if (t.charId === "fakie") {
            tok.classList.add("token-fakie");
            tok.dataset.name = tok.textContent;
          }
          tok.title = `${charById(t.charId).name} — ${t.hp}/${charById(t.charId).hp} PV`;
          if (t.id === selectedTokenId) tok.classList.add("selected");
          if (i > 0) tok.style.transform = `translate(${i * 9}px, ${i * 9}px)`;
          tok.addEventListener("click", (e) => {
            e.stopPropagation();
            handleTokenClick(t);
          });
          const fxHitEnt = fx.hits.find((h) => h.id === t.id);
          const fxDeadEnt = fx.deaths.includes(t.id);
          const fxHealEnt = fx.heals.find((h) => h.id === t.id);
          const fxCasterEnt = fx.casters.includes(t.id);
          const fxAbiEnt = fx.abilities.includes(t.id);
          const fxEnterEnt = fx.entered.includes(t.id);
          const AURA_MAP = { jay: "aura-jay", rapido: "aura-rapido", xixz: "aura-xixz" };
          if (AURA_MAP[t.charId] && t.charId !== "xixz" && (t.charId !== "jay" || t.jayAura)) tok.classList.add("aura", AURA_MAP[t.charId]);
          if (t.buffs.abyss) tok.classList.add("buff-abyss");
          if (t.buffs.braut) tok.classList.add("buff-braut");
          if (t.buffs.vini) tok.classList.add("buff-vini");
          if (fxEnterEnt) tok.classList.add("anim-spawn");
          if (fxHitEnt) {
            tok.classList.add("anim-hit");
            if (fxHitEnt.dmg > 0) {
              const dm = document.createElement("span");
              dm.className = "dmg-float";
              dm.textContent = "-" + fxHitEnt.dmg;
              tok.appendChild(dm);
            }
          }
          if (fxDeadEnt) tok.classList.add("anim-death");
          if (fxHealEnt) {
            tok.classList.add("anim-heal");
            const hm = document.createElement("span");
            hm.className = "heal-float";
            hm.textContent = "+" + fxHealEnt.amount;
            tok.appendChild(hm);
          }
          if (fxCasterEnt) tok.classList.add("anim-lunge");
          if (fxAbiEnt) {
            tok.classList.add("anim-cast");
            const br = document.createElement("span");
            br.className = "fx-ring";
            br.style.setProperty("--cast-color", CAST_COLORS[t.charId] || "#c5d3e8");
            tok.appendChild(br);
          }
if (t.charId === "guard") {
            tok.textContent = "";
            const guy = document.createElement("div");
            guy.className = "guard-guy";
            const armL = document.createElement("span");
            armL.className = "guard-arm arm-l";
            const armR = document.createElement("span");
            armR.className = "guard-arm arm-r";
            const legL = document.createElement("span");
            legL.className = "guard-leg leg-l";
            const legR = document.createElement("span");
            legR.className = "guard-leg leg-r";
            const belly = document.createElement("span");
            belly.className = "guard-belly";
            const nm = document.createElement("span");
            nm.className = "guard-name";
            nm.textContent = charById(t.charId).name.slice(0, 8);
            const head = document.createElement("span");
            head.className = "guard-head";
            const dotL = document.createElement("span");
            dotL.className = "guard-dot dot-l";
            const dotR = document.createElement("span");
            dotR.className = "guard-dot dot-r";
            head.appendChild(dotL);
            head.appendChild(dotR);
            belly.appendChild(nm);
            guy.appendChild(armL);
            guy.appendChild(armR);
            guy.appendChild(legL);
            guy.appendChild(legR);
            guy.appendChild(belly);
            guy.appendChild(head);
            tok.appendChild(guy);
          }
          if (t.charId === "rapido") {
            const arrows = document.createElement("div");
            arrows.className = "rapido-arrows";
            for (let k = 1; k <= 3; k++) {
              const a = document.createElement("span");
              a.className = "rapido-arrow r" + k;
              arrows.appendChild(a);
            }
            tok.appendChild(arrows);
          }
          if (t.charId === "braut") {
            const mouth = document.createElement("div");
            mouth.className = "braut-mouth";
            const lips = document.createElement("span");
            lips.className = "braut-lips";
            const hole = document.createElement("span");
            hole.className = "braut-mouth-hole";
            const teeth = document.createElement("span");
            teeth.className = "braut-teeth";
            const tongue = document.createElement("span");
            tongue.className = "braut-tongue";
            hole.appendChild(teeth);
            hole.appendChild(tongue);
            mouth.appendChild(lips);
            mouth.appendChild(hole);
            tok.appendChild(mouth);
          }
          if (t.charId === "prince") {
            const rain = document.createElement("div");
            rain.className = "prince-rain";
            const drops = [8, 20, 34, 48, 62, 76, 90];
            drops.forEach((left, i) => {
              const d = document.createElement("span");
              d.className = "prince-drop";
              d.style.left = left + "%";
              d.style.animationDelay = (i * 0.11).toFixed(2) + "s";
              rain.appendChild(d);
            });
            tok.appendChild(rain);
          }
if (t.charId === "cazou") {
            tok.textContent = "";
            const pack = document.createElement("div");
            pack.className = "cazou-puppets";
            const hand = document.createElement("span");
            hand.className = "cazou-hand";
            pack.appendChild(hand);
            const letters = charById(t.charId).name.split("");
            const tops = [54, 46, 40, 46, 54];
            const lefts = [9, 27, 45, 63, 81];
            letters.forEach((ch, i) => {
              const str = document.createElement("span");
              str.className = "cazou-string";
              const sx = 50;
              const sy = 15;
              const dx = lefts[i] - sx;
              const dy = (tops[i] - 8) - sy;
              const len = Math.sqrt(dx * dx + dy * dy);
              const ang = Math.atan2(dx, dy) * 180 / Math.PI;
              str.style.left = sx + "%";
              str.style.top = sy + "%";
              str.style.height = Math.max(6, len) + "%";
              str.style.transform = `translateX(-50%) rotate(${ang}deg)`;
              const pup = document.createElement("span");
              pup.className = "cazou-puppet";
              pup.textContent = ch;
              pup.style.left = lefts[i] + "%";
              pup.style.top = tops[i] + "%";
              pup.style.animationDelay = (i * 0.18).toFixed(2) + "s";
              pack.appendChild(str);
              pack.appendChild(pup);
            });
            tok.appendChild(pack);
          }
          if (t.charId === "dicrum") {
            const scope = document.createElement("div");
            scope.className = "dicrum-scope";
            const ticks = [
              ["n"], ["s"], ["e"], ["w"]
            ];
            ticks.forEach(([pos]) => {
              const t = document.createElement("span");
              t.className = "dicrum-tick tick-" + pos;
              scope.appendChild(t);
            });
            tok.appendChild(scope);
          }
          if (t.charId === "betta") {
            const heart = document.createElement("div");
            heart.className = "betta-heart";
            tok.appendChild(heart);
          }
          if (t.charId === "moms") {
            const heart = document.createElement("div");
            heart.className = "betta-heart moms-heart";
            tok.appendChild(heart);
          }
          if (t.charId === "ranium") {
            const cloud = document.createElement("div");
            cloud.className = "ranium-cloud";
            tok.appendChild(cloud);
            const drop = document.createElement("div");
            drop.className = "ranium-drop";
            drop.dataset.count = String(t.poison || 0);
            if ((t.poison || 0) > 0) {
              for (let k = 0; k < Math.min(3, t.poison); k++) {
                const b = document.createElement("span");
                b.className = "ranium-bubble b" + k;
                drop.appendChild(b);
              }
            }
            tok.appendChild(drop);
          }
          if ((t.poison || 0) > 0) {
            const badge = document.createElement("div");
            badge.className = "poison-badge";
            badge.textContent = "☠ " + t.poison;
            badge.title = `Empoisonné : ${t.poison} dégât(s) par tour`;
            tok.appendChild(badge);
          }
          if (t.charId === "ad") {
            const plus = document.createElement("div");
            plus.className = "ad-plus";
            const v = document.createElement("span");
            v.className = "ad-stem ad-v";
            const h = document.createElement("span");
            h.className = "ad-stem ad-h";
            plus.appendChild(v);
            plus.appendChild(h);
            tok.appendChild(plus);
          }
          if (t.charId === "scrab") {
            const snow = document.createElement("div");
            snow.className = "scrab-snow";
            for (let k = 0; k < 3; k++) {
              const arm = document.createElement("span");
              arm.className = "scrab-snow-arm arm" + k;
              snow.appendChild(arm);
            }
            const hub = document.createElement("span");
            hub.className = "scrab-snow-hub";
            snow.appendChild(hub);
            tok.appendChild(snow);
          }
          if (t.charId === "koga") {
            const branches = document.createElement("div");
            branches.className = "koga-branches";
            for (let k = 1; k <= 4; k++) {
              const b = document.createElement("span");
              b.className = "koga-branch b" + k;
              branches.appendChild(b);
            }
            tok.appendChild(branches);
          }
          if (t.charId === "ark") {
            const skull = document.createElement("div");
            skull.className = "ark-skull";
            const head = document.createElement("span");
            head.className = "ark-skull-head";
            const el = document.createElement("span");
            el.className = "ark-skull-eye eye-l";
            const er = document.createElement("span");
            er.className = "ark-skull-eye eye-r";
            const nose = document.createElement("span");
            nose.className = "ark-skull-nose";
            const teeth = document.createElement("span");
            teeth.className = "ark-skull-teeth";
            skull.appendChild(head);
            skull.appendChild(el);
            skull.appendChild(er);
            skull.appendChild(nose);
            skull.appendChild(teeth);
            tok.appendChild(skull);
          }
          if (t.charId === "abyss") {
            const waves = document.createElement("div");
            waves.className = "abyss-waves";
            for (let k = 1; k <= 3; k++) {
              const w = document.createElement("span");
              w.className = "w" + k;
              waves.appendChild(w);
            }
            tok.appendChild(waves);
          }
          if (t.charId === "jay") {
            const eye = document.createElement("div");
            eye.className = "jay-eye";
            const core = document.createElement("span");
            core.className = "jay-eye-core";
            eye.appendChild(core);
            tok.appendChild(eye);
          }
          if (t.charId === "xixz") {
            const shield = document.createElement("div");
            shield.className = "xixz-shield";
            shield.title = "Pacif : -1 dégât pour les alliés dans l'aura 3×3 (XIXZ exclu)";
            shield.innerHTML = '<span class="xixz-shield-core">✚</span>';
            tok.appendChild(shield);
          }
          if (t.charId === "se7en") {
            const chip = document.createElement("div");
            chip.className = "se7en-chip";
            chip.innerHTML =
              '<span class="se7en-chip-corner tl">♠</span>' +
              '<span class="se7en-chip-corner br">♣</span>' +
              '<span class="se7en-chip-face">7</span>';
            chip.title = "Se7en — jeton de poker";
            tok.appendChild(chip);
          }
          if (t.charId === "vini") {
            const gl = document.createElement("div");
            gl.className = "vini-glasses";
            const l1 = document.createElement("span");
            l1.className = "vini-glasses-lens lens-l";
            const b = document.createElement("span");
            b.className = "vini-glasses-bridge";
            const l2 = document.createElement("span");
            l2.className = "vini-glasses-lens lens-r";
            gl.appendChild(l1);
            gl.appendChild(b);
            gl.appendChild(l2);
            tok.appendChild(gl);
          }
          /* Les PV sont toujours visibles sur le plateau, même à pleine santé. */
          const maxHp = charById(t.charId).hp;
          const hpEl = document.createElement("span");
          hpEl.className = "token-hp" + (t.hp >= maxHp ? " full" : "");
          hpEl.textContent = String(t.hp);
          hpEl.title = `${charById(t.charId).name} — ${t.hp}/${maxHp} PV`;
          tok.appendChild(hpEl);
          if (t.cd > 0) {
            const cdEl = document.createElement("span");
            cdEl.className = "token-cd";
            cdEl.textContent = String(t.cd);
            cdEl.title = `Capacité en recharge : ${t.cd} tour(s)`;
            tok.appendChild(cdEl);
          }
          if ((t.stunned || 0) > 0) {
            tok.classList.add("token-stunned");
            const st = document.createElement("span");
            st.className = "stun-badge";
            tok.appendChild(st);
          }
          if ((t.bettaRegen || 0) > 0) {
            const rg = document.createElement("span");
            rg.className = "token-regen";
            rg.textContent = "✚";
            rg.title = `Enchantement de BETTA — ${Math.max(0, t.bettaRoundsLeft || 0)} manche(s) restante(s)`;
            tok.appendChild(rg);
          }
          cell.appendChild(tok);
        });
      }

      fx.cellFx.forEach((cf) => {
        if (cf.x === x && cf.y === y) {
          const ov = document.createElement("div");
          ov.className = "cell-fx fx-" + cf.kind;
          cell.appendChild(ov);
        }
      });

      fx.deaths.forEach((id) => {
        const dt = state.tokens.find((t) => t.id === id);
        if (dt && dt.x === x && dt.y === y) {
          const ghost = document.createElement("div");
          ghost.className = `token player-${String(dt.player).toLowerCase()} anim-death`;
          ghost.textContent = charById(dt.charId).name.slice(0, 8);
          cell.appendChild(ghost);
        }
      });

      cell.addEventListener("click", () => cellClick(x, y));
      cell.addEventListener("mouseenter", () => showPathPreview(x, y));
      cell.addEventListener("mouseleave", clearPathPreview);
      fragment.appendChild(cell);
    }
  }
  board.appendChild(fragment);

  if (pendingSpawn) {
    /* On utilise spawnChoiceAt : pour un échange, la case du champion sortant est
       comptée comme libre (il sera retiré juste avant la pose de l'entrant). */
    (GAME.startZones[pendingSpawn.player] || []).forEach(([sx, sy]) => {
      if (!spawnChoiceAt(sx, sy)) return;
      const el = board.querySelector(`.cell[data-x="${sx}"][data-y="${sy}"]`);
      if (el) el.classList.add("spawn-choice");
    });
    if (pendingSpawn.mode === "swap" && pendingSpawn.tokenId) {
      const outTok = tokenById(pendingSpawn.tokenId);
      if (outTok) {
        const el = board.querySelector(`.cell[data-x="${outTok.x}"][data-y="${outTok.y}"]`);
        if (el) el.classList.add("spawn-choice");
      }
    }
  }

  /* Manipulation de CAZOU : 1er clic = surligne les champions adverses
     cliquables, 2e clic = surligne les cases libres de destination. */
  if (pendingAbility && pendingAbility.type === "cazou") {
    const cazou = tokenById(pendingAbility.tokenId);
    if (cazou) {
      if (!pendingAbility.selected) {
        /* Zone de sélection 5×5 : hachures lilas pour montrer jusqu'où CAZOU
           peut saisir un champion adverse. */
        for (let cy = 0; cy < GAME.map.rows; cy++) {
          for (let cx = 0; cx < GAME.map.cols; cx++) {
            if (!cazouInRange5(cazou, { x: cx, y: cy })) continue;
            const zel = board.querySelector(`.cell[data-x="${cx}"][data-y="${cy}"]`);
            if (zel) zel.classList.add("cazou-zone");
          }
        }
        state.tokens
          .filter((t) => !t.dead && t.player !== cazou.player && cazouInRange5(cazou, t))
          .forEach((t) => {
            const el = board.querySelector(`.cell[data-x="${t.x}"][data-y="${t.y}"]`);
            if (el) el.classList.add("cazou-pick");
          });
      } else {
        for (let cy = 0; cy < GAME.map.rows; cy++) {
          for (let cx = 0; cx < GAME.map.cols; cx++) {
            if (!cazouDestInRange9(cazou, cx, cy)) continue;
            if (!cazouCellFree(cx, cy, cazou.player)) continue;
            const el = board.querySelector(`.cell[data-x="${cx}"][data-y="${cy}"]`);
            if (el) el.classList.add("cazou-cell");
          }
        }
      }
    }
  }

  const turnLabel = document.getElementById("turn-label");
  if (state.phase === "placement") {
turnLabel.textContent = `Tour 0 - Placement - équipe ${lanMode && state.phase === "placement" ? lanLocalTeam() : state.placingPlayer}`;
    turnLabel.className = "player-" + state.placingPlayer.toLowerCase();
  } else {
    const shrinkNext = nextShrinkInfo();
    /* En 4J, l'annonce « Feu au tour X » n'apparaît qu'au tour précédent
       (ex. annonce au tour 2 pour un feu au tour 3), comme les cases dangereuses. */
    const shrinkImminent = shrinkNext && (!isQuad() || shrinkNext.round - state.turnCount <= 1);
    const shrinkHint = shrinkImminent ? ` · Feu au tour ${shrinkNext.round}` : "";
    const actionHint = isQuad()
      ? ` · ${currentActionsLeft()} action(s) restante(s)`
      : "";
    turnLabel.textContent = state.winner
      ? (state.winner === "draw" ? "Match nul !" : `Victoire de l'équipe ${state.winner} !`)
      : `Tour ${state.turnCount} — Équipe ${state.turn}${actionHint}${shrinkHint}`;
    turnLabel.className = "player-" + state.turn.toLowerCase();
  }

  const objEl = document.getElementById("objective-hp");
  if (noReserveMode()) {
    objEl.style.display = "none";
  } else {
    objEl.style.display = "";
    objEl.innerHTML = `
    Objectif <span class="player-a-txt">A</span> : <strong class="a">${state.objectives.A}</strong>/${GAME.objectives.A.hp}
    &nbsp;·&nbsp;
    Objectif <span class="player-b-txt">B</span> : <strong class="b">${state.objectives.B}</strong>/${GAME.objectives.B.hp}
  `;
  }
  const win = document.getElementById("win-overlay");
  win.classList.toggle("show", !!state.winner);
  TEAMS.forEach((p) => win.classList.toggle("team-" + p.toLowerCase(), state.winner === p));
  if (state.winner) {
    finalizeGameStats();
    const winTitle = win.querySelector("h2");
    const winText = win.querySelector(".win-text");
    if (state.winner === "draw") {
      winTitle.textContent = "Match nul !";
      winText.textContent = noReserveMode()
        ? "Plus aucune équipe n'a de champion en jeu."
        : "Les deux objectifs ont été détruits par le feu au même moment.";
    } else {
      winTitle.textContent = `Victoire de l'équipe ${state.winner} !`;
      winText.textContent = noReserveMode()
        ? `L'équipe ${state.winner} élimine toutes les autres équipes et remporte la partie !`
        : `L'équipe ${state.winner} détruit l'objectif adverse et remporte la partie !`;
    }
  }

  const blockBtn = document.getElementById("reserve-block");
  blockBtn.classList.toggle("active", state.healingBlocked);
  blockBtn.textContent = state.healingBlocked
    ? "Soins bloqués (PRINCE)"
    : "Activer le blocage des soins";

  const nextBtn = document.getElementById("next-turn");
  nextBtn.disabled = state.phase === "placement" || !!state.winner;
  nextBtn.textContent = state.phase === "placement"
    ? "Placement en cours…"
    : "Passer au tour suivant";

  if (fx.rapidoEnter) {
    const sx = fx.rapidoEnter.x;
    const sy = fx.rapidoEnter.y;
    const spots = [[sx, sy]];
    const tryAdd = (dx, dy) => {
      const nx = sx + dx;
      const ny = sy + dy;
      if (nx >= 0 && ny >= 0 && nx < GAME.map.cols && ny < GAME.map.rows) spots.push([nx, ny]);
    };
    tryAdd(-1, 0); tryAdd(1, 0); tryAdd(0, -1); tryAdd(0, 1);
    spots.forEach(([bx, by]) => {
      const boltCell = board.querySelector(`.cell[data-x="${bx}"][data-y="${by}"]`);
      if (boltCell) {
        const ov = document.createElement("div");
        ov.className = "cell-fx fx-bolt";
        boltCell.appendChild(ov);
      }
    });
    const bn = document.createElement("div");
    bn.className = "rapido-banner";
    bn.textContent = "Rapide comme l'éclair";
    document.body.appendChild(bn);
    setTimeout(() => bn.remove(), 1100);
  }

  if (state.healingBlocked) {
    const overlay = document.createElement("div");
    overlay.className = "board-rain";
    for (let i = 0; i < 46; i++) {
      const d = document.createElement("span");
      d.className = "board-drop";
      d.style.left = ((i * 37 + 11) % 100) + "%";
      d.style.animationDelay = ((i * 0.09) % 1.4).toFixed(2) + "s";
      d.style.animationDuration = (0.85 + (i % 3) * 0.18).toFixed(2) + "s";
      d.style.setProperty("--fall-dist", board.clientHeight + 60 + "px");
      overlay.appendChild(d);
    }
    board.appendChild(overlay);
    const rainBadge = document.createElement("div");
    rainBadge.className = "rain-badge";
    rainBadge.textContent = "🌧 Aucun soin possible";
    rainBadge.title = "Purple Rain de PRINCE : tous les soins sont bloqués jusqu'à une élimination.";
    board.appendChild(rainBadge);
  }

  renderRosters();
  renderLog();
  updateHeartbeat();
  updatePlacementBanner();
  updateBigscreenActions();
  fitBoard();
  fx = emptyFx();

  if (lanMode && lanRole === "host" && lanConnected && !lanApplying && !onlineSetupPhase) {
    lanBroadcast();
  }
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
    const acting = lanApplying ? "B" : "A";
    if (player !== acting) return;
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
      if (state.objectivePos.A && state.objectivePos.B) {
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
      hp: c.hp,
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
    fxEnter(newId);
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
          state.placingStage = noReserveMode() ? "champion" : "objective";
          log(isQuad()
            ? `Équipe ${player} terminée. Équipe ${next} : placez vos ${teamSizeTarget()} champions.`
            : isRampage()
              ? `Équipe ${player} terminée. Équipe ${next} : placez vos 3 champions.`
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

function updatePlacementBanner() {
  const banner = document.getElementById("placement-banner");
  if (!banner) return;
  if (state.phase !== "placement") {
    banner.style.display = "none";
    return;
  }
  banner.style.display = "block";
  const player = (lanMode && state.phase === "placement") ? lanLocalTeam() : state.placingPlayer;
  banner.className = "player-" + player.toLowerCase();
  const queue = state.placingQueue[player] || [];
  const upcoming = queue.length ? ` Titulaires à poser ensuite : ${queue.map((id) => charById(id).name).join(", ")}.` : "";
  if (state.placingStage === "objective") {
    banner.textContent = `Placement — Équipe ${player} : cliquez sur une case libre de votre zone pour poser votre OBJECTIF ◆${upcoming}`;
  } else {
    banner.textContent = `Placement — Équipe ${player} : placez ${queue.length} champion(s) restant(s) : ${queue.map((id) => charById(id).name).join(", ")}`;
  }
  if (isQuad()) banner.textContent += ` · ${TEAMS.join(" → ")}`;
}

/* Ajoute ou retire une case de la zone de départ d'une équipe (éditeur). */
function toggleStartZoneCell(player, x, y, add) {
  if (!TEAMS.includes(player)) return;
  if (x < 0 || y < 0 || x >= GAME.map.cols || y >= GAME.map.rows) return;
  const zones = (GAME.map.startZones = GAME.startZones || GAME.map.startZones || {});
  const zone = (zones[player] = zones[player] || []);
  const idx = zone.findIndex(([zx, zy]) => zx === x && zy === y);
  if (add && idx < 0) zone.push([x, y]);
  if (!add && idx >= 0) zone.splice(idx, 1);
  GAME.startZones = zones;
  persistActiveMapEdits();
  renderBoard();
}

/* Restaure les 4 zones de départ 5×3 centrées sur chaque côté de l'arène. */
function resetStartZonesDefault() {
  GAME.map.startZones = centeredSideZones(GAME.map);
  GAME.startZones = GAME.map.startZones;
  persistActiveMapEdits();
  renderBoard();
}

function toggleEditWall(x1, y1, x2, y2) {
  if (x2 < 0 || y2 < 0 || x2 >= GAME.map.cols || y2 >= GAME.map.rows) return;
  const key = edgeKey(x1, y1, x2, y2);
  const idx = GAME.map.edgesWalls.indexOf(key);
  if (idx >= 0) GAME.map.edgesWalls.splice(idx, 1);
  else GAME.map.edgesWalls.push(key);
  GAME.edgeSet = new Set(GAME.map.edgesWalls);
  persistActiveMapEdits();
  renderBoard();
}

function toggleEditFire(x, y) {
  const idx = GAME.map.fireCells.findIndex(([fx, fy]) => fx === x && fy === y);
  if (idx >= 0) GAME.map.fireCells.splice(idx, 1);
  else GAME.map.fireCells.push([x, y]);
  persistActiveMapEdits();
  renderBoard();
}

function toggleEditCellList(list, x, y) {
  const arr = (GAME.map[list] = GAME.map[list] || []);
  const idx = arr.findIndex(([cx, cy]) => cx === x && cy === y);
  if (idx >= 0) arr.splice(idx, 1);
  else arr.push([x, y]);
  persistActiveMapEdits();
  renderBoard();
}

function canAttackAt(x, y) {
  return attackCells.some(([ax, ay]) => ax === x && ay === y);
}

function handleTokenClick(t) {
  if (busy) return;
  if (aiBlocksInput()) return;
  if (editMode) return;
  if (pendingAbility) {
    resolvePendingOnCell(t.x, t.y);
    return;
  }
  if (state.phase === "placement" || state.winner) {
    openCharDialog(charById(t.charId), t.hp);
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
      openCharDialog(charById(t.charId), t.hp);
      return;
    }
    if (selectedTokenId === t.id) {
      deselect();
      return;
    }
    selectToken(t.id);
    return;
  }
  openCharDialog(charById(t.charId), t.hp);
}

function cellClick(x, y) {
  if (busy) return;
  if (aiBlocksInput()) return;
  if (editMode) {
    if (zoneEditPlayer) toggleStartZoneCell(zoneEditPlayer, x, y, zoneEditMode === "add");
    return;
  }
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
  return isQuad()
    ? "Deux champions maximum peuvent agir par tour : passez au tour suivant."
    : "Un seul champion peut agir par tour : passez au tour suivant.";
}

function selectToken(id) {
  const tok = tokenById(id);
  if (!tok) return;
  selectedTokenId = id;
  if (isTurnOf(tok.player)) {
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

/* Couche qui va s'embraser : prévenue un tour (complet) à l'avance. */
function dangerCellSet() {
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

function isFire(x, y) {
  if ((GAME.map.fireCells || []).some(([fx, fy]) => fx === x && fy === y)) return true;
  const sp = specialCellAt(x, y);
  if (sp && sp.type === "fire") return true;
  return isBurned(x, y);
}

function specialCellAt(x, y) {
  return (state.specialCells || []).find((s) => s.x === x && s.y === y) || null;
}

function isHealCell(x, y) {
  return (GAME.map.healCells || []).some(([hx, hy]) => hx === x && hy === y);
}

function isSpeedCell(x, y) {
  if ((GAME.map.speedCells || []).some(([sx, sy]) => sx === x && sy === y)) return true;
  const sp = specialCellAt(x, y);
  return !!sp && sp.type === "speed";
}

function isVoidCell(x, y) {
  return (GAME.map.voidCells || []).some(([vx, vy]) => vx === x && vy === y);
}

function kogaDeathZone(x, y, player) {
  const order = ["block", "heal", "fire", "speed"];
  const labels = {
    block: "case vide (impassable)",
    heal: "case soin",
    fire: "case en feu",
    speed: "case de vitesse"
  };
  let type = "block";
  /* IA : l'ordinateur choisit tout seul la case laissée par KOGA (feu pour
     punir les adversaires proches, sinon obstacle). Aucune fenêtre bloquante. */
  if (aiMode && isAiTeam(player)) {
    const enemy = aiOther(player);
    const nearEnemy = state.tokens.some((t) =>
      !t.dead && isAiTeam(t.player) === false && t.player !== player
        && Math.abs(t.x - x) <= 1 && Math.abs(t.y - y) <= 1);
    type = nearEnemy ? "fire" : "block";
  } else try {
    const ans = prompt(
      "KOGA est éliminé : quelle case laisse-t-il sur sa case de mort ?\n\n" +
        order.map((t, i) => `${i + 1}. ${labels[t]}`).join("\n")
    );
    const idx = parseInt(ans, 10) - 1;
    if (!isNaN(idx) && idx >= 0 && idx < order.length) type = order[idx];
  } catch (e) {}
  (state.specialCells = state.specialCells || []).push({ x, y, type, ownerId: null });
  log(`KOGA laisse une ${labels[type]} sur sa case de mort (${x + 1}, ${y + 1}).`);
  fxCell(x, y, type === "block" ? "earth" : type === "heal" ? "aura" : type === "speed" ? "gold" : "objective");
}

/* ---------- Cases de CALIX ---------- */

const CALIX_QUOTA = { block: 1, fire: 2, heal: 1, speed: 1 };

const CALIX_TYPE_LABEL = {
  block: "vide",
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
function healToken(tok, amount, source) {
  if (!tok || tok.dead || amount <= 0) return 0;
  const max = charById(tok.charId).hp;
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
    luxAnim("heal", { id: tok.id, charId: tok.charId, amount: gained });
  }
  return gained;
}

function clearPoison(tok, source) {
  if (!tok || !(tok.poison > 0)) return;
  const layers = tok.poison;
  tok.poison = 0;
  fxCell(tok.x, tok.y, "aura");
  log(
    `${charById(tok.charId).name} est soigné : le poison de RANIUM se dissipe${source ? " (" + source + ")" : ""} (${layers} couche(s) retirée(s)).`
  );
}

/* Dégâts de poison appliqués au début du tour de la victime. */
function applyPoisonDamage(tok) {
  if (!tok || tok.dead || !(tok.poison > 0)) return;
  const layers = tok.poison;
  log(`${charById(tok.charId).name} subit ${layers} dégât(s) de poison.`);
  applyDamageToToken(tok, layers, null, { poison: true });
}

function kogaAttackHeal(k) {
  if (!k || k.dead) return;
  const c = charById(k.charId);
  if (!c || c.id !== "koga" || k.hp >= c.hp) return;
  if (healToken(k, 1) > 0) {
    fxHeal(k.id, 1);
    log(`KOGA récupère 1 PV après son attaque (${k.hp}/${c.hp} PV).`);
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
  const max = charById(tok.charId).hp;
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
    fxHeal(tok.id, 1);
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

function moveToken(id, x, y) {
  const tok = tokenById(id);
  const c = charById(tok.charId);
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
    log(`${c.name} s'arrête sur une case de vitesse : sa mobilité restante est doublée (${left} case(s) restante(s) pour ce tour).`);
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

function applyDamageToToken(target, amount, sourceToken, opts = {}) {
  if (target.dead || amount <= 0) return;
  let dmg = amount;

  if (target.buffs.abyss) {
    dmg = Math.floor(dmg / 2);
    target.buffs.abyss = false;
    log(`${charById(target.charId).name} (${target.player}) réduit les dégâts de moitié (ABYSS) → ${dmg}.`);
  }

  // Pacif de XIXZ : -1 dégât pour les alliés dans l'aura 3x3 (XIXZ exclu de sa propre aura).
  // Ne s'applique ni au poison, ni au feu du terrain, ni aux sacrifices sur soi-même.
  if (!opts.poison && !opts.terrain && !opts.self && xixzPacifActive(target)) {
    dmg = Math.max(0, dmg - 1);
    log(`${charById(target.charId).name} (${target.player}) subit 1 dégât de moins (Pacif de XIXZ) → ${dmg}.`);
  }

  const oldHp = target.hp;
  target.hp = Math.max(0, target.hp - dmg);
  log(`${charById(target.charId).name} (${target.player}) subit ${dmg} dégâts (${oldHp}→${target.hp} PV).`);
  fxHit(target.id, dmg);
  if (dmg > 0) luxAnim("hit", { id: target.id, charId: target.charId, dmg: dmg });

  if (target.buffs.vini && dmg > 0 && sourceToken && !opts.reflected && sourceToken.id !== target.id) {
    target.buffs.vini = false;
    fxCell(target.x, target.y, "flare");
    fxCell(sourceToken.x, sourceToken.y, "flare");
    log(`${charById(target.charId).name} (VINI) réfléchit les ${dmg} dégâts vers ${charById(sourceToken.charId).name} (effet consommé).`);
    luxAnim("special", { id: target.id, charId: target.charId, phase: "release", tx: sourceToken.x, ty: sourceToken.y });
    applyDamageToToken(sourceToken, dmg, target, { reflected: true });
  }

if (target.hp <= 0 && !target.dead) {
    target.dead = true;
    if (selectedTokenId === target.id) {
      selectedTokenId = null;
      reachable = [];
      attackCells = [];
    }
    fxDeath(target.id);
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
    fx.rapidoEnter = { x: px, y: py };
    msg += " RAPIDO bondit sur le terrain.";
  }
  fxEnter(newId);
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
  const free = freeSpawnCells(player);
  if (free.length) return free[0];
  return GAME.startZones[player].find(([sx, sy]) => isPassable(sx, sy, player)) || null;
}

function spawnChoiceAt(x, y) {
  if (!pendingSpawn) return false;
  /* Échange : la case du champion sortant est toujours autorisée, même hors de
     la zone de départ, pour que l'entrant puisse « prendre sa place ». */
  if (pendingSpawn.mode === "swap" && pendingSpawn.tokenId) {
    const outTok = tokenById(pendingSpawn.tokenId);
    if (outTok && outTok.x === x && outTok.y === y) return true;
  }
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
  if (isQuad()) {
    const alive = activeTeams().filter((p) => !allDead(p));
    if (alive.length > 1) return;
    state.winner = alive.length === 1 ? alive[0] : "draw";
    if (typeof trackWin === "function") trackWin(state.winner);
    log(alive.length === 1
      ? `Dernière équipe en vie : ${alive[0]}. Victoire de l'équipe ${alive[0]} !`
      : "Plus aucune équipe n'a de champion en jeu : match nul !");
    return;
  }
  ["A", "B"].forEach((p) => {
    /* Un remplacement de mort en attente signifie que l'équipe n'est pas
       réellement vaincue : son remplaçant n'est simplement pas encore posé. */
    if (pendingReplaceChoice && pendingReplaceChoice.player === p) return;
    if (pendingSpawn && pendingSpawn.mode === "replace" && pendingSpawn.player === p) return;
    if (!allDead(p)) return;
    state.winner = turnOfOther(p);
    if (typeof trackWin === "function") trackWin(state.winner);
    log(`Tous les champions de l'équipe ${p} sont éliminés. Victoire de l'équipe ${state.winner}.`);
  });
}

async function handleReserveReplacementOnDeath(deadToken) {
  if (noReserveMode()) return;
  if (suppressReplacePrompt) return;
  /* IA : l'ordinateur remplace lui-même, sans fenêtre, en choisissant le meilleur
     remplaçant et une case libre. */
  if (aiMode && isAiTeam(deadToken.player)) {
    aiReplaceOnDeath(deadToken);
    return;
  }
  const player = deadToken.player;
  const reserve = state.reserve[player];
  if (!reserve.length) return;
  /* Le choix appartient TOUJOURS au propriétaire du champion éliminé, même si
     c'est l'adversaire qui est en train de jouer. En ligne, si ce propriétaire
     est l'autre joueur, l'hébergeur lui relaie la fenêtre et attend sa réponse. */
  pendingReplaceChoice = { player, deadTokenId: deadToken.id };
  const opts = {
    title: "Remplaçant",
    text: `${charById(deadToken.charId).name} (équipe ${player}) est éliminé. Choisissez le champion de la réserve qui le remplace.`,
    hint: "Vous choisirez ensuite sa case d'arrivée dans votre zone de départ. « Ne pas remplacer » laisse la place vide.",
    icon: "♻",
    cancel: "Ne pas remplacer",
    localOnly: true,
    options: reserve.map((r, i) => ({
      label: `${charById(r.charId).name} (${r.hp} PV)`,
      value: i
    }))
  };
  let chosen;
  if (lanMode && player !== lanLocalTeam()) {
    chosen = await relayAskLocal({
      kind: "choice",
      opts: {
        title: opts.title, text: opts.text, hint: opts.hint, icon: opts.icon,
        cancel: opts.cancel, options: opts.options
      }
    });
  } else {
    chosen = await askChoicePrompt(opts);
  }
  pendingReplaceChoice = null;

  const idx = chosen === null || chosen === undefined || chosen === false ? NaN : parseInt(chosen, 10);
  const entry = !isNaN(idx) ? state.reserve[player][idx] : null;
  if (!entry) {
    log(`${charById(deadToken.charId).name} (équipe ${player}) n'est pas remplacé.`);
    checkTeamWipe();
    save();
    renderBoard();
    lanBroadcast();
    return;
  }
  if (!freeSpawnCells(player).length) {
    log(`Aucune case libre dans la zone de départ de l'équipe ${player} : remplacement impossible pour ${charById(deadToken.charId).name}.`);
    checkTeamWipe();
    save();
    renderBoard();
    lanBroadcast();
    return;
  }
  pendingSpawn = { mode: "replace", player, reserveIdx: idx, tokenId: deadToken.id };
  const placeHint = !lanMode || player === lanLocalTeam()
    ? "cliquez une case libre de votre zone de départ pour le poser"
    : "le propriétaire choisit sa case d'arrivée dans sa zone de départ";
  log(`${charById(entry.charId).name} va remplacer ${charById(deadToken.charId).name} : ${placeHint}. (Échap pour annuler)`);
  save();
  renderBoard();
  lanBroadcast();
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
    log("Un champion est éliminé : les soins de nouveau possibles (PRINCE). Le cooldown de PRINCE (7) commence maintenant.");
  }
  if (deadToken.charId === "koga") {
    kogaDeathZone(deadToken.x, deadToken.y, deadToken.player);
  }
  if (deadToken.charId === "calix") {
    const removed = calixRemoveCells(deadToken.id);
    if (removed.length) {
      log(`CALIX est éliminé : ses ${removed.length} case(s) spéciale(s) sont retirées du terrain.`);
    }
  }
  if (isRampage()) rampageHealAllies(deadToken.player);
  if (isQuad()) quadHealAllies(deadToken.player);
}

/* Rampage : quand un champion tombe, les champions alliés encore en jeu
   remontent à 75 % de leurs PV maximum (arrondi au supérieur). Ceux qui sont
   déjà au-dessus ne sont pas touchés. */
function rampageHealAllies(team) {
  state.tokens.forEach((t) => {
    if (t.dead || t.player !== team) return;
    const max = charById(t.charId).hp;
    const before = t.hp;
    t.hp = Math.min(max, t.hp + 3);
    if (t.hp > before) {
      fxHeal(t.id, t.hp - before);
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
      fxHeal(t.id, gained);
      log(`${charById(t.charId).name} (${team}) récupère ${gained} PV (cohésion d'équipe : ${before}→${t.hp} PV).`);
    }
  });
}

/* Fin de partie par élimination : déclenchée à chaque mort, sauf si un
   remplacement en zone de départ est en cours (le champion n'est pas encore
   posé, l'équipe n'est donc pas encore vaincue). */
function checkDeathWipe(deadToken) {
  if (pendingReplaceChoice && pendingReplaceChoice.player === deadToken.player) return;
  if (pendingSpawn && pendingSpawn.mode === "replace" && pendingSpawn.player === deadToken.player) return;
  checkTeamWipe();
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
    luxAnim("attack", { id: tok.id, charId: tok.charId, tx: x, ty: y });
    const idx = (state.arkWalls || []).indexOf(wall);
    if (idx >= 0) state.arkWalls.splice(idx, 1);
    tok.hasAttacked = true;
    fxCaster(tok.id);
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
  pushUndo();
  markActivated(tok);
  luxAnim("attack", { id: tok.id, charId: tok.charId, tx: x, ty: y });

  const dw = state.walls.find((w) => w.x === x && w.y === y);
  if (dw) {
    dw.hp -= 1;
    log(`${charById(tok.charId).name} détruit un mur (ARK).`);
    if (dw.hp <= 0) state.walls = state.walls.filter((w) => w !== dw);
    tok.hasAttacked = true;
    fxCaster(tok.id);
    rapidoFlurryStep(tok, null);
    save();
    renderBoard();
    reselectAfter();
    return;
  }

  const enemyObj = objectiveDef(turnOfOther(tok.player));
  if (x === enemyObj.x && y === enemyObj.y) {
    const dmg = attackValue(tok, null);
    tok.hasAttacked = true;
    busy = true;
    fxCaster(tok.id);
    if (tok.charId === "dicrum") fxCell(tok.x, tok.y, "muzzle");
    save();
    projFromTo(tok.x, tok.y, x, y, ATTACK_PROJ[tok.charId] || "proj-slash", () => {
      busy = false;
      state.objectives[turnOfOther(tok.player)] -= dmg;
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
    fxCaster(tok.id);
    const impact = ATTACK_IMPACT[tok.charId] || (dmg >= 7 ? "slash-big" : "slash");
    fxCell(x, y, impact);
    if (tok.charId === "dicrum") fxCell(tok.x, tok.y, "muzzle");
    save();
    projFromTo(tok.x, tok.y, x, y, ATTACK_PROJ[tok.charId] || "proj-slash", () => {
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
  if (!target) return c.atk;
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
  return dmg;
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

const ATTACK_PROJ = {
  ark: "proj-stone", fakie: "proj-shard", koga: "proj-claw", jay: "proj-bolt",
  braut: "proj-fist", scrab: "proj-chain", ad: "proj-gold", betta: "proj-band",
  abyss: "proj-abyss", cazou: "proj-string", prince: "proj-royal", dicrum: "proj-sniper",
  vini: "proj-prism", guard: "proj-shield", rapido: "proj-dash",
  se7en: "proj-dice", moms: "proj-transfusion", ranium: "proj-poison",
  calix: "proj-tile"
};

const ATTACK_IMPACT = {
  ark: "earth", fakie: "shard", koga: "cuts", jay: "bolt",
  braut: "slam", scrab: "lock", ad: "gold", betta: "bow",
  abyss: "void", cazou: "string", prince: "prince", dicrum: "shot",
  vini: "prism", guard: "shield", rapido: "slash", se7en: "slash",
  moms: "aura", ranium: "poison", calix: "earth"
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

async function useAbility(tokenId) {
  if (busy) return;
  const tok = tokenById(tokenId);
  if (tok && tok.charId === "braut" && tok.buffs && tok.buffs.braut) {
    alert("Frappe dévastatrice déjà préparée : elle sera consommée à la prochaine attaque.");
    renderBoard();
    return;
  }
  if (!tok || tok.dead || tok.cd > 0 || tok.abilityUsed) return;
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
  pendingAbility = null;
  pushUndo();
  markActivated(tok);
  if (typeof trackAbility === "function") trackAbility(tok.charId, tok.player);
  if (c.id !== "rapido") tok.abilityUsed = true;

  if (c.id !== "koga" && c.id !== "betta" && c.id !== "guard") {
    showAbilityBanner(c.id);
  }

  switch (c.id) {
    case "ark": {
      pendingAbility = { tokenId, type: "ark" };
      fxAbility(tok.id);
      log("Choisissez une case directement adjacente à ARK (haut, bas, gauche, droite) : un mur de bordure sera érigé sur ce côté.");
      renderBoard();
      break;
    }
    case "guard": {
      const existing = state.guardZones.find((z) => z.ownerId === tokenId);
      if (!existing) {
        showAbilityBanner(c.id);
        state.guardZones.push({ player: tok.player, x: tok.x, y: tok.y, turnsLeft: 3, ownerId: tokenId });
        tok.cd = 5;
        fxAbility(tok.id);
        fxCell(tok.x, tok.y, "guard");
        log(`GUARD crée une zone impénétrable 3×3 pendant 3 manches complètes. Il est immobilisé.`);
      }
      renderBoard();
      break;
    }
    case "abyss": {
      luxAnim("special", { id: tokenId, charId: c.id });
      tok.buffs.abyss = true;
      tok.cd = 6;
      fxAbility(tok.id);
      fxCell(tok.x, tok.y, "shield");
      log(`ABYSS se prépare à réduire de moitié la prochaine attaque reçue.`);
      renderBoard();
      break;
    }
    case "braut": {
      luxAnim("special", { id: tokenId, charId: c.id });
      tok.buffs.braut = true;
      fxAbility(tok.id);
      log(`BRAUT prépare sa prochaine attaque : 7 dégâts contre un Colosse, 6 sinon. Le cooldown (4) démarre quand la frappe est portée.`);
      renderBoard();
      break;
    }
    case "fakie": {
      /* Permutation coûte 2 PV à Fakie, comme Cazou paie les siens à l'activation. */
      tok.cd = 6;
      fxAbility(tok.id);
      applyDamageToToken(tok, 2, null, { self: true });
      log("FAKIE sacrifie 2 PV pour utiliser Permutation.");
      if (tok.dead || tok.hp <= 0) break;
      pendingAbility = { tokenId, type: "fakie" };
      log("Choisissez un champion ennemi à échanger, n'importe où sur le terrain (les murs sont ignorés).");
      renderBoard();
      break;
    }
    case "dicrum": {
      pendingAbility = { tokenId, type: "dicrum" };
      fxAbility(tok.id);
      log("Choisissez un ennemi à exactement 5 cases, en ligne horizontale ou verticale uniquement (aucune diagonale), avec ligne de vue dégagée.");
      renderBoard();
      break;
    }
    case "ad": {
      pendingAbility = { tokenId, type: "ad", targets: [] };
      luxAnim("special", { id: tokenId, charId: c.id });
      fxAbility(tok.id);
      log("Choisissez un allié à 4 cases max, en ligne horizontale ou verticale uniquement (aucune diagonale), avec ligne de vue dégagée.");
      computeAllyTargets(tok, 4, tok.player);
      renderBoard();
      break;
    }
    case "cazou": {
      const enemies = state.tokens.filter((t) => !t.dead && t.player !== tok.player);
      if (!enemies.length) {
        alert("Aucun champion adverse à manipuler.");
        renderBoard();
        return;
      }
      luxAnim("special", { id: tokenId, charId: c.id });
      log("Cliquez d'abord le champion adverse à manipuler, puis la case libre où le déposer.");
      tok.cd = 6;
      fxAbility(tok.id);
      pendingAbility = { tokenId, type: "cazou", selected: null };
      log("CAZOU sacrifie 3 PV et manipule un champion adverse dans une zone 5×5 autour de lui, puis le dépose dans une zone 9×9 autour de lui.");
      applyDamageToToken(tok, 3, null, { self: true });
      break;
    }
    case "prince": {
      luxAnim("special", { id: tokenId, charId: c.id });
      state.healingBlocked = true;
      tok.rainActive = true;
      tok.cd = 7;
      fxAbility(tok.id);
      fxCell(tok.x, tok.y, "prince");
      log(`PRINCE déclenche Purple Rain : plus aucun champion du terrain ne peut être soigné (ni par capacité, ni par case de soin). L'effet s'arrête dès qu'un champion est éliminé, et c'est seulement à ce moment que le cooldown de PRINCE (7) commence.`);
      renderBoard();
      break;
    }
    case "scrab": {
      const targets = state.tokens.filter(
        (t) => !t.dead && t.player !== tok.player && inScrabGelZone(tok.x, tok.y, t.x, t.y)
      );
      if (!targets.length) {
        alert("Gel : aucun champion adverse dans la zone carrée 7×7 centrée sur SCRAB.");
        renderBoard();
        return;
      }
      luxAnim("special", { id: tokenId, charId: c.id });
      pendingAbility = { tokenId, type: "scrab", targets: targets.map((t) => t.id) };
      fxAbility(tok.id);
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
      showAbilityBanner(c.id);
      fxAbility(tok.id);
      log(`Choisissez un allié à 2 cases max, en ligne horizontale ou verticale uniquement (aucune diagonale), avec ligne de vue dégagée : il récupérera 1 PV au début de chacun de ses tours pendant 8 manches. ${state.bettaCharges} enchantement(s) en stock.`);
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
      fxAbility(tok.id);
      computeWoundedAllyTargets(tok, 2);
      if (!pendingAbility.targets.length) {
        pendingAbility = null;
        alert("Aucun allié blessé à 2 cases max de MOM'S.");
        renderBoard();
        return;
      }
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
      pendingAbility = { tokenId, type: "calix" };
      fxAbility(tok.id);
      log("CALIX choisit le type de case qu'il va poser.");
      renderBoard();
      askCalixType(tokenId, avail);
      break;
    }
    case "ranium": {
      pendingAbility = { tokenId, type: "ranium" };
      fxAbility(tok.id);
      log("Choisissez un champion adverse adjacent (portée 1, sans mur entre vous) : il sera empoisonné (1 dégât par tour, les poisons s'additionnent).");
      renderBoard();
      break;
    }
    case "vini": {
      luxAnim("special", { id: tokenId, charId: c.id });
      tok.buffs.vini = true;
      tok.cd = 5;
      fxAbility(tok.id);
      fxCell(tok.x, tok.y, "shield");
      log(`VINI se prépare à refléter la prochaine attaque reçue (dégâts identiques à l'attaquant).`);
      renderBoard();
      break;
    }
    case "se7en": {
      const roll = Math.random() < (SE7EN_DEBUG_7 ? 1 : 0.01) ? 7 : Math.floor(Math.random() * 6) + 1;
      tok.cd = 4;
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
          fxDeath(tok.id);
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
      pendingAbility = { tokenId, type: "se7en", dmg: roll === 7 ? 30 : roll === 5 ? 6 : roll === 6 ? 7 : 4 };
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
      tok.flurry = true;
      tok.flurrySecond = false;
      tok.cd = 6;
      fxAbility(tok.id);
      log("RAPIDO déclenche Déferlement (Cd 6) : 1ère attaque de 3 dégâts, puis il peut re-déplacer et porter une 2ème attaque de 3 dégâts qui paralyse la cible.");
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
      fxAbility(tok.id);
      fxCell(tok.x, tok.y, "aura");
      log("JAY active son Aura de soin pour 8 tours : chaque allié à 2 cases (diagonales incluses) récupère 1 PV au début de chaque tour de Jay. La capacité passe ensuite en recharge (Cd 3).");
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
    if (t.hp >= charById(t.charId).hp) return;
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
  if (!tok) return;

  /* Manipulation de CAZOU — 1er clic : saisir le champion adverse concerné.
     Traite AVANT pushUndo() pour ne pas empiler un snapshot identique. */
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

  pushUndo();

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
    if ((state.arkWalls || []).some((w) => w && w.key === key) || GAME.edgeSet.has(key)) {
      alert("Un mur existe déjà sur ce côté.");
      return;
    }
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
    target.bettaRegen = 5;
    target.bettaOwnerId = tok.id;
    target.bettaRoundsLeft = 8;
    state.bettaCharges = Math.max(0, (state.bettaCharges || 0) - 1);
    fxCell(target.x, target.y, "aura");
    log(`BETTA pose un Enchantement sur ${charById(target.charId).name} (+1 PV au début de chacun de ses tours, pendant 8 manches). ${state.bettaCharges} enchantement(s) en stock.`);
    pendingAbility = null;
    save();
    renderBoard();
    return;
  }

  if (pa.type === "moms") {
    const target = state.tokens.find((t) => !t.dead && t.x === x && t.y === y && pa.targets.includes(t.id));
    if (!target) {
      alert("Choisissez un allié blessé entouré en rose.");
      return;
    }
    const maxHp = charById(target.charId).hp;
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
      icon: "🩸",
      title: "Transfusion",
      text: `Combien de PV MOM'S cède-t-elle à ${charById(target.charId).name} ?\nElle a ${tok.hp}/${charById(tok.charId).hp} PV, la cible a ${target.hp}/${maxHp} PV.`,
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
    tok.hp -= amount;
    healToken(target, amount, "transfusion de MOM'S");
    tok.cd = 4;
    pendingAbility = null;
    busy = true;
    fxHeal(target.id, amount);
    fxCell(tok.x, tok.y, "cuts");
    save();
    projFromTo(tok.x, tok.y, target.x, target.y, "proj-transfusion", () => {
      busy = false;
      fxCell(target.x, target.y, "aura");
      log(
        `MOM'S donne ${amount} PV à ${charById(target.charId).name} (${target.hp}/${maxHp} PV). MOM'S : ${tok.hp}/${charById(tok.charId).hp} PV.`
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
    state.specialCells.push({ x, y, type: kind, ownerId: tok.id, ownerName: "CALIX" });
    tok.cd = 4;
    pendingAbility = null;
    busy = true;
    save();
    const left = calixAvailableTypes(tok.id).length;
    log(
      `CALIX pose une case ${CALIX_TYPE_LABEL[kind]} en (${x + 1}, ${y + 1}).` +
        (left
          ? ` Il lui reste ${left} type(s) de case disponible(s).`
          : " Tous ses quotas de cases sont utilisés.")
    );
    renderBoard();
    projFromTo(tok.x, tok.y, x, y, "proj-tile", () => {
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
    target.poison = (target.poison || 0) + 1;
    tok.cd = 4;
    pendingAbility = null;
    busy = true;
    save();
    log(
      `RANIUM empoisonne ${charById(target.charId).name} (${target.poison} couche(s) : ${target.poison} dégât(s) par tour).`
    );
    projFromTo(tok.x, tok.y, x, y, "proj-poison", () => {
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
      alert("Cible invalide.");
      return;
    }
    tok.cd = 5;
    pendingAbility = null;
    busy = true;
    fxHeal(target.id, 4);
    save();
    projFromTo(tok.x, tok.y, x, y, "proj-heal", () => {
      busy = false;
      luxAnim("special", { id: tok.id, charId: tok.charId, phase: "release", tx: x, ty: y });
      const healed = healToken(target, 4, "soin de A.D.");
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
    fxCell(tok.x, tok.y, "portal");
    fxCell(target.x, target.y, "portal");
    save();
    projFromTo(tok.x, tok.y, x, y, "proj-swap", () => {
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
    tok.cd = 3;
    pendingAbility = null;
    for (let dz = -3; dz <= 3; dz++) {
      for (let dx = -3; dx <= 3; dx++) {
        fxCell(tok.x + dx, tok.y + dz, "freeze");
      }
    }
    target.stunned = 1;
    fxCell(target.x, target.y, "lock");
    fxAbility(tok.id);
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
    fxCaster(tok.id);
    const impact = dmg >= 7 ? "slash-big" : "slash";
    fxCell(x, y, isSeven ? "seven-burst" : impact);
    if (isSeven) {
      fxCell(tok.x, tok.y, "flare");
      fxCell(tok.x, tok.y, "gold");
    }
    save();
    const flightMs = isSeven ? 1500 : 470;
    projFromTo(
      tok.x,
      tok.y,
      x,
      y,
      isSeven ? "proj-dice-7" : "proj-dice",
      () => {
        busy = false;
        if (onObj) {
          state.objectives[turnOfOther(tok.player)] -= dmg;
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
      isSeven
        ? {
            slow: true,
            duration: flightMs,
            leadIn: leadInPoint(tok.x, tok.y, x, y, 11)
          }
        : undefined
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
    fxCaster(tok.id);
    fxCell(tok.x, tok.y, "muzzle");
    fxCell(x, y, "shot");
    save();
    projFromTo(tok.x, tok.y, x, y, "proj-sniper", () => {
      busy = false;
      if (onObj) {
        state.objectives[turnOfOther(tok.player)] -= 8;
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
  if (pendingReplaceChoice) return;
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
  /* Le choix du remplaçant est ouvert : aucune action de jeu au clavier
     (la fenêtre modale gère elle-même ses boutons et Échap). */
  if (pendingReplaceChoice) return;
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
    if (
      tok && isTurnOf(tok.player) && !championAlreadyActed(tok) &&
      !pendingSpawn && !pendingAbility && state.phase === "playing" && !state.winner &&
      (state.reserve[tok.player] || []).length
    ) {
      openSwapDialog(tok.player, tok);
    }
    return;
  }

  if (k === "f") {
    e.preventDefault();
    blurFocused();
    toggleBigScreen();
    return;
  }

  if (k === "x") {
    e.preventDefault();
    blurFocused();
    const btn = document.getElementById("panel-ability");
    if (btn && !btn.disabled) btn.click();
    return;
  }

  if (e.key === "Enter") {
    e.preventDefault();
    blurFocused();
    const tok = tokenById(selectedTokenId);
    if (
      tok && isTurnOf(tok.player) && !championAlreadyActed(tok) &&
      !pendingSpawn && !pendingAbility && state.phase === "playing" && !state.winner &&
      (state.reserve[tok.player] || []).length
    ) {
      openSwapDialog(tok.player, tok);
    }
    return;
  }

  if (e.key === "Escape") {
    e.preventDefault();
    if (document.body.classList.contains("bigscreen")) {
      setBigScreen(false);
      return;
    }
    if (pendingSpawn) {
      /* Seul le propriétaire du champion concerné peut annuler son placement.
         En ligne, le client doit faire relayer l'annulation à l'hébergeur. */
      if (lanMode && pendingSpawn.player !== lanLocalTeam()) return;
      if (lanMode && lanRole === "client") {
        lanSendAction({ kind: "cancelSpawn" });
        return;
      }
      pendingSpawn = null;
      log("Placement annulé.");
      checkTeamWipe();
      save();
      renderBoard();
      lanBroadcast();
      return;
    }
    if (pendingAbility) {
      pendingAbility = null;
      log("Sélection de cible annulée.");
      save();
      renderBoard();
      return;
    }
    deselect();
  }
});

function blurFocused() {
  const el = document.activeElement;
  if (el && el.blur) el.blur();
}

const toolbarMoreBtn = document.getElementById("toolbar-more");
if (toolbarMoreBtn) {
  toolbarMoreBtn.addEventListener("click", function () {
    const extra = document.getElementById("toolbar-extra");
    if (!extra) return;
    const open = extra.classList.toggle("open");
    toolbarMoreBtn.setAttribute("aria-expanded", open ? "true" : "false");
  });
}

/* La colonne de droite peut être masquée d'un clic : le plateau occupe alors
   toute la largeur et toute la hauteur disponibles. */
const boardSideToggle = document.getElementById("board-side-toggle");
if (boardSideToggle) {
  boardSideToggle.addEventListener("click", function () {
    const collapsed = document.body.classList.toggle("board-side-collapsed");
    boardSideToggle.textContent = collapsed ? "‹" : "›";
    boardSideToggle.setAttribute("aria-expanded", collapsed ? "false" : "true");
    boardSideToggle.title = collapsed
      ? "Afficher les informations à droite du plateau"
      : "Masquer les informations pour agrandir le plateau";
    fitBoard(true);
  });
}

window.addEventListener("resize", function () { fitBoard(true); });

document.getElementById("undo-btn").addEventListener("click", undoLast);

function endPlayerTurn() {
  const current = state.turn;
  if (typeof trackTurn === "function") trackTurn();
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
          if (a.hp < charById(a.charId).hp) {
            if (healToken(a, 1, "aura de JAY") > 0) {
              fxHeal(a.id, 1);
              log(`JAY soigne ${charById(a.charId).name} de 1 PV.`);
            }
          }
        });
        t.jayAuraTurns = Math.max(0, (t.jayAuraTurns || 0) - 1);
        if (t.jayAuraTurns <= 0) {
          t.jayAura = false;
          t.cd = 3;
          log("L'Aura de soin de JAY prend fin : la capacité est en recharge (Cd 3).");
        } else {
          log(`Aura de JAY : encore ${t.jayAuraTurns} tour(s) d'activation.`);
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
          if (t.hp < charById(t.charId).hp) {
            if (healToken(t, 1, "Enchantement de BETTA") > 0) {
              fxHeal(t.id, 1);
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
      } else if (healCellKindAt(t.x, t.y) && !t.healCellUsed && t.hp < charById(t.charId).hp && !isBurned(t.x, t.y)) {
        if (healToken(t, 1, "case soin") > 0) {
          t.healCellUsed = true;
          fxHeal(t.id, 1);
          log(`${charById(t.charId).name} récupère 1 PV sur la case soin (${t.hp}/${charById(t.charId).hp} PV).`);
        }
      }
      // Régénération passive de MOM'S : si hp < 10 et TOUS les alliés encore vivants
      // sont à leur PV maximum, elle récupère 1 PV par tour (jusqu'à 10 PV).
      if (t.charId === "moms") {
        const mc = charById("moms");
        if (t.hp < 10 && t.hp < mc.hp) {
            const alliesAllFull = state.tokens
              .filter((a) => !a.dead && a.player === side && a.id !== t.id)
              .every((a) => a.hp >= charById(a.charId).hp);
          if (alliesAllFull) {
            const before = t.hp;
            t.hp = Math.min(10, t.hp + 1);
            if (t.hp > before) {
              fxHeal(t.id, 1);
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
  setTimeout(() => startTurnTimer(true), 50);
}

document.getElementById("reset-board").addEventListener("click", () => {
  if (lanMode && lanRole === "client") return;
  if (!confirm("Réinitialiser la partie ? Toutes les positions, PV et états seront perdus.")) return;
  setAiTeams([]);
  const keep = confirm("Conserver les decks actuels ? (Non = tout vider)");
  if (keep) {
    state.starters = teamMap([]);
    state.reserve = teamMap([]);
    state.tokens = [];
    state.walls = [];
    state.arkWalls = [];
    state.guardZones = [];
    state.turn = "A";
    state.turnCount = 1;
    state.shrinkStep = 0;
    state.log = [];
    state.healingBlocked = false;
    state.objectives = teamMap((p) => GAME.objectives[p] ? GAME.objectives[p].hp : 20);
    state.rapidoBuff = null;
    state.bettaCharges = 2;
    state.scrabTriggered = {};
    state.specialCells = [];
    state.winner = null;
    pendingAbility = null;
    pendingSpawn = null;
    pendingReplaceChoice = null;
    undoStack = [];
    save();
    renderBoard();
    showHome();
  } else {
    state = defaultState();
    undoStack = [];
    save();
    renderLibrary();
    renderDecks();
    renderBoard();
    showHome();
  }
});

document.getElementById("reserve-block").addEventListener("click", () => {
  if (lanMode && lanRole === "client") return;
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

const fsBtn = document.getElementById("fullscreen-btn");

function setBigScreen(on) {
  if (on) {
    const tab = document.getElementById("tab-board");
    if (!tab.classList.contains("active")) {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
      document.querySelector('.tab-btn[data-tab="board"]').classList.add("active");
      tab.classList.add("active");
    }
  }
  document.body.classList.toggle("bigscreen", on);
  fsBtn.classList.toggle("active", on);
  fsBtn.textContent = on ? "⛶ Quitter le grand écran" : "⛶ Grand écran";
  renderBoard();
}

function toggleBigScreen() {
  setBigScreen(!document.body.classList.contains("bigscreen"));
}

fsBtn.addEventListener("click", toggleBigScreen);
document.getElementById("bigscreen-exit").addEventListener("click", () => setBigScreen(false));
const bsSwap = document.getElementById("bs-swap");
const bsUlt = document.getElementById("bs-ult");
const bsNext = document.getElementById("bs-next");
const bsToggle = document.getElementById("bs-toggle");
function setBigscreenMenu(open) {
  const wrap = document.getElementById("bigscreen-actions");
  if (!wrap) return;
  wrap.classList.toggle("open", !!open);
  if (bsToggle) bsToggle.setAttribute("aria-expanded", open ? "true" : "false");
}
function updateBigscreenActions() {
  const wrap = document.getElementById("bigscreen-actions");
  if (!wrap) return;
  const on = document.body.classList.contains("bigscreen");
  wrap.style.display = on ? "flex" : "none";
  if (!on) { setBigscreenMenu(false); return; }
  /* On reflète l'état réel des boutons du panneau du champion : la disponibilité
     du remplacement et de la capacité reste ainsi gérée par le moteur du jeu. */
  const swapBtn = document.getElementById("panel-swap");
  const ultBtn = document.getElementById("panel-ability");
  const nextBtn = document.getElementById("next-turn");
  const swap = document.getElementById("bs-swap");
  const ult = document.getElementById("bs-ult");
  const next = document.getElementById("bs-next");
  if (swap) swap.disabled = !(swapBtn && !swapBtn.disabled);
  if (ult) ult.disabled = !(ultBtn && !ultBtn.disabled);
  if (next) next.disabled = !(nextBtn && !nextBtn.disabled);
}
if (bsToggle) bsToggle.addEventListener("click", () => {
  const wrap = document.getElementById("bigscreen-actions");
  setBigscreenMenu(wrap && !wrap.classList.contains("open"));
});
if (bsSwap) bsSwap.addEventListener("click", () => {
  const b = document.getElementById("panel-swap");
  if (b && !b.disabled) { b.click(); setBigscreenMenu(false); }
});
if (bsUlt) bsUlt.addEventListener("click", () => {
  const b = document.getElementById("panel-ability");
  if (b && !b.disabled) { b.click(); setBigscreenMenu(false); }
});
if (bsNext) bsNext.addEventListener("click", () => {
  const b = document.getElementById("next-turn");
  if (b && !b.disabled) { b.click(); setBigscreenMenu(false); }
});


document.getElementById("win-close").addEventListener("click", () => {
  document.getElementById("win-overlay").classList.remove("show");
  if (typeof showHome === "function") showHome();
});

/* ---------- Réserve / remplacements ---------- */

function rosterName(player, text) {
  const span = document.createElement("span");
  span.className = "champ-name team-" + player.toLowerCase();
  span.textContent = text;
  return span;
}

function renderRosters() {
  const rosters = document.getElementById("rosters");
  rosters.innerHTML = "";
  rosters.classList.toggle("rosters-four", isQuad());
  activeTeams().forEach((player) => {
    const box = document.createElement("div");
    box.className = `roster player-${player.toLowerCase()}`;
    box.innerHTML = `<h3>Équipe ${player}</h3>`;

    if (noReserveMode()) {
      const note = document.createElement("div");
      note.className = "roster-cd";
      note.textContent = isQuad()
        ? `${teamSizeTarget()} champions · 2 actions par tour · sans réserve`
        : "3 champions · sans réserve";
      box.appendChild(note);
    } else {
      const swapCdBadge = document.createElement("div");
      swapCdBadge.className = "roster-cd";
      const scd = swapCooldown(player);
      swapCdBadge.textContent = scd > 0
        ? `Changement volontaire : ${scd} tour(s)`
        : "Changement volontaire : disponible";
      swapCdBadge.title = "Remplacement volontaire : échanger un champion avec la réserve (recharge de 5 tours). Le remplacement obligatoire après une élimination n'utilise PAS ce cooldown.";
      if (scd > 0) swapCdBadge.classList.add("off");
      box.appendChild(swapCdBadge);
    }

    const fieldTitle = document.createElement("div");
    fieldTitle.className = "roster-title";
    fieldTitle.textContent = "Sur le terrain";
    box.appendChild(fieldTitle);

    const deck = state.decks[player] || [];
    const shown = deck.length ? deck : (state.starters[player] || []);
    if (noReserveMode()) {
      /* Avec les doublons, on compte les copies vivantes par champion. */
      const living = {};
      state.tokens.filter((t) => t.player === player && !t.dead).forEach((t) => {
        living[t.charId] = (living[t.charId] || 0) + 1;
      });
      const used = {};
      shown.forEach((charId) => {
        const c = charById(charId);
        if (!c) return;
        const n = used[charId] || 0;
        used[charId] = n + 1;
        const aliveTokens = state.tokens.filter((t) =>
          t.player === player && t.charId === charId && !t.dead);
        const alive = aliveTokens.length > n;
        const row = document.createElement("div");
        row.className = "roster-row field" + (alive ? "" : " dead");
        row.appendChild(rosterName(player, c.name));
        const info = document.createElement("span");
        info.className = "roster-hp";
        info.textContent = alive
          ? ` — ${aliveTokens[n].hp}/${c.hp} PV`
          : ` — éliminé (0/${c.hp} PV)`;
        row.appendChild(info);
        box.appendChild(row);
      });
      rosters.appendChild(box);
      return;
    }

    state.tokens.filter((t) => t.player === player && !t.dead).forEach((t) => {
      const c = charById(t.charId);
      const row = document.createElement("div");
      row.className = "roster-row field";
      row.appendChild(rosterName(player, c.name));
      const hp = document.createElement("span");
      hp.className = "roster-hp";
      hp.textContent = ` — ${t.hp}/${c.hp} PV`;
      row.appendChild(hp);
      if (t.cd > 0) {
        const cd = document.createElement("span");
        cd.className = "roster-cd-num";
        cd.textContent = ` · ${t.cd}`;
        cd.title = `Capacité en recharge : ${t.cd} tour(s)`;
        row.appendChild(cd);
      }
      const swap = document.createElement("button");
      swap.textContent = "↻ Remplacer";
      swap.className = "roster-btn roster-swap";
      const swapCd = swapCooldown(player);
      swap.title = swapCd > 0
        ? `Changement indisponible : encore ${swapCd} tour(s)`
        : "Remplacer par la réserve : le sortant quitte sa case, l'entrant se pose sur sa case ou une case libre de la zone de départ";
      swap.disabled =
        state.reserve[player].length === 0 ||
        swapCd > 0 ||
        (isTurnOf(player) && (t.hasAttacked || t.abilityUsed));
      swap.addEventListener("click", () => openSwapDialog(player, t));
      row.appendChild(swap);
      box.appendChild(row);
    });

    const resTitle = document.createElement("div");
    resTitle.className = "roster-title";
    resTitle.textContent = "Réserve";
    box.appendChild(resTitle);

    const entries = state.reserve[player] || [];
    if (!entries.length) {
      const row = document.createElement("div");
      row.className = "roster-row empty";
      row.textContent = "Aucun";
      box.appendChild(row);
    }
    const maxField = (state.starters[player] || []).length;
    const aliveCount = state.tokens.filter((t) => t.player === player && !t.dead).length;
    const canEnter =
      state.phase !== "placement" &&
      aliveCount < maxField &&
      !!findFreeSpawnCell(player);
    entries.forEach((r) => {
      const c = charById(r.charId);
      const row = document.createElement("div");
      row.className = "roster-row reserve";
      row.appendChild(rosterName(player, c.name));
      const hp = document.createElement("span");
      hp.className = "roster-hp";
      hp.textContent = ` — ${r.hp}/${c.hp} PV`;
      row.appendChild(hp);
      if (canEnter) {
        const enterBtn = document.createElement("button");
        enterBtn.textContent = "▶";
        enterBtn.title = "Choisir une case libre de la zone de départ où poser ce champion";
        enterBtn.addEventListener("click", () => fieldFromReserve(player, r));
        row.appendChild(enterBtn);
      }
      box.appendChild(row);
    });

    rosters.appendChild(box);
  });
}

function openSwapDialog(player, token) {
  if (noReserveMode()) return;
  if (swapCooldown(player) > 0) {
    alert(`Changement indisponible : encore ${swapCooldown(player)} tour(s) avant de pouvoir refaire un changement.`);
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
  const chosen = prompt(
    `Remplacer ${fieldChar.name} par qui ?\n\n` +
    entries.map((r, i) => `${i + 1}. ${charById(r.charId).name} (${r.hp} PV)`).join("\n")
  );
  if (chosen === null) return;
  const idx = parseInt(chosen, 10) - 1;
  if (isNaN(idx) || idx < 0 || idx >= entries.length) {
    alert("Choix invalide.");
    return;
  }
  swapChampion(player, token.id, idx);
}

function fieldFromReserve(player, reserveEntry) {
  if (noReserveMode()) return;
  const idx = state.reserve[player].indexOf(reserveEntry);
  if (idx < 0) return;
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
  pendingSpawn = { mode: "swap", player, reserveIdx, tokenId: token.id };
  log(`${charById(token.charId).name} va quitter sa case : il sort d'abord, puis vous poserez ${charById(incoming.charId).name} sur sa case ou une autre case libre de la zone de départ. (Échap pour annuler)`);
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
    renderBoard();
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
       l'entrant peut alors être posé dessus (ou ailleurs dans la zone). */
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
  if (ps.mode === "replace") {
    log(`${charById(incoming.charId).name} le remplace sur le terrain.`);
    const prevSuppress = suppressReplacePrompt;
    suppressReplacePrompt = true;
    checkFire(tokenById(newId));
    suppressReplacePrompt = prevSuppress;
  }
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
  save();
  renderBoard();
  checkTeamWipe();
}

/* ---------- Panneau & log ---------- */

function openTokenPanel() {
  const panel = document.getElementById("board-log");
  const tok = tokenById(selectedTokenId);
  if (!tok) return;
  const c = charById(tok.charId);
  panel.innerHTML = "";
  const box = document.createElement("div");
  box.className = "token-panel";
  const cc = CAST_COLORS[tok.charId] || "#c5d3e8";
  box.style.setProperty("--card-color", cc);
  box.style.setProperty("--card-tint", cc + "26");
  const myTurn = isTurnOf(tok.player);
  /* Champion enfermé dans un Dôme de Verre : aucune action possible (ni capacité,
     ni remplacement), le temps que le dôme soit actif. */
  const guarded = state.guardZones.some((z) => Math.abs(z.x - tok.x) <= 1 && Math.abs(z.y - tok.y) <= 1);
  const blocked = myTurn && championAlreadyActed(tok);

  const scrabReady = false;

  const AUTO_PASSIVE = ["koga", "xixz"];
  const isAuto = AUTO_PASSIVE.includes(tok.charId);

  box.innerHTML = `
    <div class="char-top">
      <div class="char-avatar">${esc(c.name.charAt(0))}</div>
      <div>
        <h3>${c.id === "calix" ? '<span class="char-brick" title="Création">🧱</span>' : ""}${esc(c.name)} <span class="char-role">${roleLabel(c.role)}</span></h3>
        <button id="panel-info" class="btn-info" title="Ouvrir la fiche complète">ℹ Fiche</button>
      </div>
    </div>
    <div class="char-stats">
      <span>PV ${tok.hp}/${c.hp}</span><span>ATQ ${c.atk}</span><span>DÉP ${myTurn ? movementBudget(tok) : c.mouvement}</span><span>PORTÉE ${c.range}</span>
    </div>
    ${tok.cd > 0 ? `<div class="cd-badge">Capacité en recharge : ${tok.cd} tour(s)</div>` : ""}
    <div class="hp-controls">
      <button data-delta="-1">-1 PV</button>
      <button data-delta="-5">-5</button>
      <button data-delta="1">+1 PV</button>
      <button data-delta="5">+5</button>
    </div>
    ${isAuto ? "" : `<button id="panel-ability" class="btn-swap" title="Utiliser la capacité (raccourci : X)" ${myTurn && !guarded && !blocked && tok.cd === 0 && (tok.stunned || 0) === 0 && !tok.abilityUsed && !tok.hasAttacked && (tok.charId !== "betta" || state.bettaCharges > 0) && (tok.charId !== "rapido" || (!tok.hasMoved && (tok.flurry || !tok.hasAttacked))) && (tok.charId !== "jay" || !tok.jayAura) && !(tok.charId === "braut" && tok.buffs && tok.buffs.braut) ? "" : "disabled"}>Utiliser : ${esc(c.ability.name)}${tok.charId === "betta" ? ` (${state.bettaCharges || 0}/2)` : ""}</button>`}
    <button id="panel-swap" class="btn-swap" ${(myTurn && (tok.hasAttacked || tok.abilityUsed)) || swapCooldown(tok.player) > 0 || guarded || blocked ? "disabled" : ""}>Remplacer par la réserve${guarded ? " (enfermé dans un dôme)" : blocked ? " (un seul champion par tour)" : swapCooldown(tok.player) > 0 ? ` (changement volontaire · Cd ${swapCooldown(tok.player)})` : ""}</button>
    ${myTurn && tok.abilityUsed && !isAuto ? `<div class="cd-badge">Capacité déjà utilisée ce tour : plus aucune action possible.</div>` : ""}
    ${blocked ? `<div class="cd-badge">${esc(activationLimitMessage())}</div>` : ""}
    ${scrabReady ? `<button class="btn-swap scrab-fire" data-token="${tok.id}">Déclencher la Riposte de SCRAB</button>` : ""}
    <div class="char-ability"><strong>${esc(c.ability.name)}</strong> — ${esc(c.ability.desc)}</div>
    ${c.passive && c.passive.name ? `<div class="char-passive"><strong>Passif : ${esc(c.passive.name)}</strong> — ${esc(c.passive.desc)}</div>` : ""}
    <ul class="actions">
      ${isTurnOf(tok.player) ? (isAuto ? "<li>Capacité automatique : elle se déclenche toute seule au début du tour.</li>" : "<li>Cases vertes = déplacement, cases rouges = attaque.</li>") : "<li>Ce champion ne peut pas agir pendant le tour adverse.</li>"}
    </ul>
  `;
  box.querySelectorAll("[data-delta]").forEach((b) => {
    b.addEventListener("click", () => changeHP(tok.id, parseInt(b.dataset.delta, 10)));
  });
  const infoBtn = box.querySelector("#panel-info");
  if (infoBtn) infoBtn.addEventListener("click", () => openCharDialog(c, tok.hp));
  const abilityBtn = box.querySelector("#panel-ability");
  if (abilityBtn) abilityBtn.addEventListener("click", () => useAbility(tok.id));
  const swapBtn = box.querySelector("#panel-swap");
  swapBtn.disabled = guarded || blocked || state.reserve[tok.player].length === 0 || (tok.stunned || 0) > 0 || swapCooldown(tok.player) > 0;
  swapBtn.addEventListener("click", () => openSwapDialog(tok.player, tok));
  const scrabBtn = box.querySelector(".scrab-fire");
  panel.appendChild(box);
}

function changeHP(id, delta) {
  const tok = tokenById(id);
  if (!tok) return;
  const max = charById(tok.charId).hp;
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

function renderLog() {
  const panel = document.getElementById("board-log");
  const selTok = selectedTokenId ? tokenById(selectedTokenId) : null;
  const tok = selTok && !selTok.dead ? selTok : null;
  if (tok) {
    openTokenPanel();
    return;
  }
  panel.innerHTML = "<h3>Historique</h3>";
  const ul = document.createElement("ul");
  ul.className = "log-list";
  state.log.slice(-30).forEach((e) => {
    const li = document.createElement("li");
    li.textContent = `T${e.turn} : ${e.msg}`;
    ul.appendChild(li);
  });
  panel.appendChild(ul);
}

function esc(s) {
  const div = document.createElement("div");
  div.textContent = s == null ? "" : String(s);
  return div.innerHTML;
}

function refreshMapSelectOptions() {
  const sel = document.getElementById("map-select");
  sel.innerHTML = "";
  const mode = currentMode();
  Object.keys(GAME.maps).filter((key) =>
    mapFitsMode(GAME.maps[key], mode) || key === GAME.activeMap
  ).forEach((key) => {
    const opt = document.createElement("option");
    opt.value = key;
    opt.textContent = GAME.maps[key].name;
    sel.appendChild(opt);
  });
  sel.value = GAME.activeMap;
}

function initMapSelect() {
  const sel = document.getElementById("map-select");
  refreshMapSelectOptions();
  sel.addEventListener("change", () => {
    if (!confirm("Changer de terrain ? La partie en cours sera réinitialisée.")) {
      sel.value = GAME.activeMap;
      return;
    }
    setActiveMap(sel.value);
    applyCustomMapFor(sel.value);
    state = defaultState();
    undoStack = [];
    save();
    renderLibrary();
    renderDecks();
    renderBoard();
    showHome();
  });

  const editBtn = document.getElementById("edit-toggle");
  const zoneEditor = document.getElementById("zone-editor");
  editBtn.addEventListener("click", () => {
    editMode = !editMode;
    editBtn.classList.toggle("active", editMode);
    editBtn.textContent = editMode ? "Jeu (quitter l'édition)" : "Édition terrain";
    if (zoneEditor) zoneEditor.classList.toggle("active", editMode);
    renderBoard();
  });

  const zoneTeam = document.getElementById("zone-edit-team");
  const zoneMode = document.getElementById("zone-edit-mode");
  if (zoneTeam) zoneTeam.addEventListener("change", () => {
    zoneEditPlayer = zoneTeam.value || null;
    renderBoard();
  });
  if (zoneMode) zoneMode.addEventListener("change", () => {
    zoneEditMode = zoneMode.value === "remove" ? "remove" : "add";
  });
  const zoneReset = document.getElementById("zone-reset");
  if (zoneReset) zoneReset.addEventListener("click", () => {
    resetStartZonesDefault();
    alert("Zones de départ restaurées (5×3 dans chaque coin). N'oubliez pas d'enregistrer le terrain.");
  });

  document.getElementById("save-map").addEventListener("click", () => {
    const currentName = GAME.maps[GAME.activeMap].name;
    const name = prompt("Nom du terrain :", currentName);
    if (name === null) return;
    const trimmed = name.trim();
    if (!trimmed) {
      alert("Nom invalide.");
      return;
    }
    GAME.maps[GAME.activeMap].name = trimmed;
    if (isUserMap(GAME.activeMap)) {
      saveUserMap(GAME.activeMap);
    } else {
      saveFixedMapFor(GAME.activeMap, trimmed);
    }
    const opt = sel.querySelector(`option[value="${GAME.activeMap}"]`);
    if (opt) opt.textContent = trimmed;
    alert(`Terrain enregistré sous le nom « ${trimmed} ».`);
    renderBoard();
  });

  const exportBtn = document.getElementById("export-map");
  if (exportBtn) {
    exportBtn.addEventListener("click", () => exportMapJson(GAME.activeMap, exportBtn));
  }
}

/* ---------- Selecteur de terrain aleatoire ---------- */

function randomMapFor() {
  let ids = mapIdsForMode(currentMode());
  if (!ids.length) ids = Object.keys(GAME.maps).filter((id) => GAME.maps[id]);
  if (!ids.length) return;
  const names = ids.map((id) => GAME.maps[id].name);
  const pick = ids[Math.floor(Math.random() * ids.length)];
  loadMap(pick);
  const btn = document.getElementById("maps-random");
  btn.textContent = "🎲 " + GAME.maps[pick].name;
  btn.title = "Tirage : " + names.join(" · ");
  setTimeout(() => {
    btn.textContent = "🎲 Terrain au hasard";
  }, 2500);
  log("🎲 Terrain tiré au sort : « " + GAME.maps[pick].name + " » (tirage : " + names.join(" · ") + ").");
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

const homePlay = document.getElementById("home-play");
if (homePlay) homePlay.addEventListener("click", () => { openPlayMode(); });

const homeCreate = document.getElementById("home-create");
if (homeCreate) homeCreate.addEventListener("click", () => {
  hideHome();
  document.querySelector('[data-tab="maps"]').click();
});

const homeMaps = document.getElementById("home-maps");
if (homeMaps) homeMaps.addEventListener("click", () => {
  hideHome();
  document.querySelector('[data-tab="library"]').click();
});

document.getElementById("maps-create").addEventListener("click", () => {
  hideHome();
  createNewTerrain();
});

document.getElementById("maps-random").addEventListener("click", () => {
  randomMapFor();
});

document.getElementById("maps-import").addEventListener("click", () => {
  importMapJson();
});

function createNewTerrain() {
  const name = prompt("Nom du nouveau terrain :", "Nouveau terrain");
  if (name === null) return;
  const trimmed = (name || "").trim() || "Nouveau terrain";
  const m = createBlankMap(trimmed);
  const store = loadNewMaps();
  store[m.id] = m;
  localStorage.setItem(NEW_MAPS_KEY, JSON.stringify(store));
  GAME.maps[m.id] = m;
  enterEditorForMap(m.id);
}

function importMapJson() {
  const raw = prompt("Collez le JSON du terrain à importer (bouton « Exporter » depuis l'autre appareil) :");
  if (raw === null) return;
  const text = (raw || "").trim();
  if (!text) return;
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    alert("JSON invalide : " + e.message);
    return;
  }
  const isMap = (o) => o && typeof o === "object" && Array.isArray(o.tiles);
  const candidates = [];
  if (isMap(data)) candidates.push(data);
  else if (data && typeof data === "object") {
    Object.keys(data).forEach((k) => { if (isMap(data[k])) candidates.push(data[k]); });
  }
  if (!candidates.length) {
    alert("Aucun terrain valide trouvé dans ce JSON.");
    return;
  }
  const store = loadNewMaps();
  let added = 0;
  candidates.forEach((m) => {
    let id = typeof m.id === "string" && m.id ? m.id : "user-" + Date.now();
    if (GAME.maps[id] || store[id]) id = "user-" + Date.now() + "-" + Math.floor(Math.random() * 100000);
    const map = {
      id,
      name: m.name || "Terrain importé",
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
    store[id] = map;
    GAME.maps[id] = map;
    added++;
  });
  localStorage.setItem(NEW_MAPS_KEY, JSON.stringify(store));
  refreshMapSelectOptions();
  renderMapGallery();
  alert(added + " terrain(s) importé(s).");
}

function loadMap(id) {
  setActiveMap(id);
  state = defaultState();
  undoStack = [];
  save();
  renderLibrary();
  renderDecks();
  refreshMapSelectOptions();
  renderBoard();
  hideHome();
  showHome();
}

function enterEditorForMap(id) {
  const m = GAME.maps[id];
  if (!m) return;
  setActiveMap(id);
  state = defaultState();
  undoStack = [];
  save();
  editMode = true;
  const editBtn = document.getElementById("edit-toggle");
  editBtn.classList.add("active");
  editBtn.textContent = "Jeu (quitter l'édition)";
  refreshMapSelectOptions();
  renderBoard();
  hideHome();
  document.querySelector('[data-tab="board"]').click();
}

function previewGrid(m) {
  const g = document.createElement("div");
  g.className = "map-preview";
  g.style.gridTemplateColumns = `repeat(${m.cols}, 1fr)`;
  for (let y = 0; y < m.rows; y++) {
    for (let x = 0; x < m.cols; x++) {
      const c = document.createElement("span");
      c.className = "mp-cell";
      if (m.tiles[y] && m.tiles[y][x] === 1) c.classList.add("wall");
      else if ((m.fireCells || []).some(([fx, fy]) => fx === x && fy === y)) c.classList.add("fire");
      else if ((m.healCells || []).some(([hx, hy]) => hx === x && hy === y)) c.classList.add("heal");
      else if ((m.speedCells || []).some(([sx, sy]) => sx === x && sy === y)) c.classList.add("speed");
      else if ((m.voidCells || []).some(([vx, vy]) => vx === x && vy === y)) c.classList.add("void");
      ["A", "B"].forEach((p) => {
        const o = m.objectives[p];
        if (o && o.x === x && o.y === y) c.classList.add("obj");
      });
      Object.keys(m.startZones || {}).forEach((p) => {
        if ((m.startZones[p] || []).some(([zx, zy]) => zx === x && zy === y)) {
          c.classList.add("zone-" + p.toLowerCase());
        }
      });
      g.appendChild(c);
    }
  }
  return g;
}

function renderMapGallery() {
  const host = document.getElementById("map-gallery");
  host.innerHTML = "";
  const mode = currentMode();
  const ids = Object.keys(GAME.maps).filter((id) => mapFitsMode(GAME.maps[id], mode));
  if (!ids.length) {
    host.innerHTML = '<p class="empty-msg">Aucun terrain disponible.</p>';
    return;
  }
  ids.forEach((id) => {
    const m = GAME.maps[id];
    if (!m) return;
    const card = document.createElement("div");
    card.className = "map-card";
    const head = document.createElement("div");
    head.className = "map-card-head";
    const nm = document.createElement("strong");
    nm.textContent = m.name;
    const dim = document.createElement("span");
    dim.textContent = `${m.cols}×${m.rows}`;
    head.appendChild(nm);
    head.appendChild(dim);
    card.appendChild(head);
    card.appendChild(previewGrid(m));
    const actions = document.createElement("div");
    actions.className = "map-card-actions";
    const loadBtn = document.createElement("button");
    loadBtn.textContent = "Charger";
    loadBtn.addEventListener("click", () => loadMap(id));
    const editBtn = document.createElement("button");
    editBtn.textContent = "Modifier";
    editBtn.addEventListener("click", () => enterEditorForMap(id));
    const expBtn = document.createElement("button");
    expBtn.textContent = "Exporter";
    expBtn.title = "Copier le terrain (JSON) dans le presse-papiers";
    expBtn.addEventListener("click", () => exportMapJson(id, expBtn));
    actions.appendChild(loadBtn);
    actions.appendChild(editBtn);
    actions.appendChild(expBtn);
    if (isUserMap(id)) {
      const delBtn = document.createElement("button");
      delBtn.textContent = "Supprimer";
      delBtn.addEventListener("click", () => {
        if (!confirm(`Supprimer le terrain « ${m.name} » ?`)) return;
        deleteUserMap(id);
        delete GAME.maps[id];
        if (GAME.activeMap === id) setActiveMap("map1");
        refreshMapSelectOptions();
        renderMapGallery();
      });
      actions.appendChild(delBtn);
    }
    card.appendChild(actions);
    host.appendChild(card);
  });
}

function exportMapJson(id, btn) {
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
    objectives: m.objectives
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
  const done = () => {
    const old = btn.textContent;
    btn.textContent = "Copié ✓";
    setTimeout(() => {
      btn.textContent = old;
    }, 1200);
  };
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

/* ================= Partie LAN (WebRTC 1v1) ================= */

const LAN_ICE = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };

function lanLocalTeam() {
  if (onlineMode && onlineTeam) return onlineTeam;
  return lanRole === "client" ? "B" : "A";
}

function lanIsActingPlayer() {
  if (!lanMode) return true;
  const team = lanLocalTeam();
  if (state.phase === "placement") {
    return !state.placement[team];
  }
  return state.turn === team;
}

function lanSetStatus(id, txt) {
  const el = document.getElementById(id);
  if (el) el.textContent = txt;
}

function lanCopy(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.focus();
  el.select();
  try { document.execCommand("copy"); } catch (e) {}
}

function lanWaitIce(pc) {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === "complete") return resolve();
    let done = false;
    const finish = () => { if (done) return; done = true; resolve(); };
    pc.addEventListener("icecandidate", (e) => { if (!e.candidate) finish(); });
    pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") finish(); });
    setTimeout(finish, 2500);
  });
}

function lanSend(obj) {
  const data = JSON.stringify(obj);
  if (onlineMode) {
    if (onlineWs && onlineWs.readyState === 1) {
      try { onlineWs.send(data); } catch (e) {}
    }
    return;
  }
  if (rtcDc && rtcDc.readyState === "open") {
    try { rtcDc.send(data); } catch (e) {}
  }
}

function mapSnapshot(m) {
  if (!m) return null;
  return {
    id: m.id,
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
    objectives: m.objectives
  };
}

function applyRemoteMap(mapName, mapData) {
  if (!mapName || !mapData || !Array.isArray(mapData.tiles)) return;
  GAME.maps[mapName] = mapData;
}

function lanBroadcast() {
  if (onlineMode) {
    if (onlineSetupPhase || lanRole !== "host") return;
  } else if (!lanMode || lanRole !== "host" || !rtcDc || rtcDc.readyState !== "open") {
    return;
  }
  const snap = JSON.parse(JSON.stringify(state));
  snap.mapName = GAME.activeMap;
  snap.mapData = mapSnapshot(GAME.maps[GAME.activeMap]);
  snap.lanSelectedTokenId = selectedTokenId;
  snap.lanPendingAbility = pendingAbility;
  snap.lanPendingSpawn = pendingSpawn;
  snap.lanSeq = lanSeq++;
  lanSend({ type: "state", state: snap });
}

function lanSendAction(action) {
  if (!action.team) action.team = lanLocalTeam();
  lanSend({ type: "action", action });
}

/* Vrai quand l'hébergeur applique l'action d'un client et doit lui renvoyer
   les fenêtres de capacité (sinon elles s'ouvriraient chez l'hébergeur). */
function lanMustRelayAsk() {
  return lanMode && lanRole === "host" && lanApplying;
}

function relayAskLocal(desc) {
  return new Promise((resolve) => {
    const id = "ask" + (++lanAskSeq);
    lanAskWaiters[id] = resolve;
    lanSend({ type: "ask", id, desc, to: lanAskTarget || undefined });
  });
}

/* Côté client : affiche la fenêtre demandée par l'hébergeur, puis renvoie le choix. */
function lanHandleAsk(msg) {
  const d = (msg && msg.desc) || {};
  if (d.kind === "choice") {
    askChoicePrompt(d.opts || {}).then((v) => {
      lanSend({ type: "answer", id: msg.id, value: v === undefined ? null : v, team: lanLocalTeam() });
    });
  } else if (d.kind === "calix") {
    openCalixTypeDialog(d.tokenId, d.avail || []).then((v) => {
      lanSend({ type: "answer", id: msg.id, value: v || null, team: lanLocalTeam() });
    });
  }
}

function lanApplySelection(id) {
  selectedTokenId = null;
  reachable = [];
  attackCells = [];
  pendingAbility = null;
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

function lanOnState(snap) {
  const sel = snap.lanSelectedTokenId;
  const mapName = snap.mapName;
  const mapData = snap.mapData;
  const pendAb = snap.lanPendingAbility;
  const pendSp = snap.lanPendingSpawn;
  delete snap.lanSelectedTokenId;
  delete snap.mapName;
  delete snap.mapData;
  delete snap.lanPendingAbility;
  delete snap.lanPendingSpawn;
  delete snap.lanSeq;
  if (mapData) applyRemoteMap(mapName, mapData);
  if (mapName && GAME.activeMap !== mapName) setActiveMap(mapName);
  state = snap;
  pendingAbility = pendAb || null;
  pendingSpawn = pendSp || null;
  lanApplySelection(sel);
  hideHome();
  const boardSection = document.getElementById("tab-board");
  if (boardSection && !boardSection.classList.contains("active")) {
    const btn = document.querySelector('[data-tab="board"]');
    if (btn) btn.click();
  }
  renderBoard();
}

function lanExpandArgs(fn, args) {
  if (fn === "fieldFromReserve") return [args[0], state.reserve[args[0]][args[1]]];
  return args;
}

function lanRemoteActsNow(expected) {
  if (state.winner) return false;
  const t = expected || activeTeams().find((p) => p !== lanLocalTeam() && !isAiTeam(p));
  if (!t) return false;
  if (state.phase === "placement") return !state.placement[t];
  return state.turn === t;
}

function handleLanMessage(msg) {
  if (!msg) return;
  if (msg.type === "state" && lanRole === "client") {
    lanOnState(msg.state);
    return;
  }
  if (msg.type === "char-dialog" && lanRole === "client") {
    if (msg.to && msg.to !== lanLocalTeam()) return;
    const c = charById(msg.charId);
    if (c) openCharDialogOrig(c, msg.hp);
    return;
  }
  /* Fenêtre de capacité à afficher chez le client (demandée par l'hébergeur). */
  if (msg.type === "ask" && lanRole === "client") {
    if (msg.to && msg.to !== lanLocalTeam()) return;
    lanHandleAsk(msg);
    return;
  }
  /* Réponse du client à une fenêtre de capacité : on débloque l'hébergeur. */
  if (msg.type === "answer" && lanRole === "host") {
    const cb = lanAskWaiters[msg.id];
    if (cb) { delete lanAskWaiters[msg.id]; cb(msg.value); }
    return;
  }
  if (msg.type === "action" && lanRole === "host") {
    const a = msg.action || {};
    const team = a.team || "B";
    /* En ligne, une action doit provenir d'un client humain du salon. L'hôte
       applique déjà ses propres actions localement. */
    if (onlineMode && (onlineHumanTeams().indexOf(team) < 0 || team === "A")) {
      lanBroadcast();
      return;
    }
    const viewOnly = a.kind === "tokenClick";
    /* Pendant l'attente du choix du remplaçant, toutes les actions sont gelées. */
    if (pendingReplaceChoice) {
      lanBroadcast();
      return;
    }
    /* Pendant un placement de remplacement, seul le clic de la case d'arrivée
       du propriétaire est accepté. Cela vaut même hors de son tour. */
    const replacePending = pendingSpawn && pendingSpawn.mode === "replace";
    const cellAction = a.kind === "cellClick" || (a.kind === "call" && a.fn === "cellClick");
    const ownerPlaces = replacePending && pendingSpawn.player === team && cellAction;
    const ownerCancel = pendingSpawn && pendingSpawn.player === team && a.kind === "cancelSpawn";
    if (replacePending && !ownerPlaces && !ownerCancel && !viewOnly) {
      lanBroadcast();
      return;
    }
    if (!viewOnly && !ownerPlaces && !ownerCancel && !lanRemoteActsNow(team)) {
      lanBroadcast();
      return;
    }
    lanApplying = true;
    lanAskTarget = team;
    try {
      if (a.kind === "cancelSpawn") {
        if (pendingSpawn && pendingSpawn.player === team) {
          pendingSpawn = null;
          log("Placement annulé.");
          checkTeamWipe();
        }
      } else if (a.kind === "cellClick") {
        cellClick(a.x, a.y);
      } else if (a.kind === "tokenClick") {
        const tok = tokenById(a.id);
        if (tok) handleTokenClick(tok);
      } else if (a.kind === "endTurn") {
        pushUndo();
        endPlayerTurn();
      } else if (a.kind === "call") {
        const fn = window[a.fn];
        if (typeof fn === "function") fn.apply(null, lanExpandArgs(a.fn, a.args || []));
      }
    } catch (e) {}
    lanApplying = false;
    lanAskTarget = null;
    lanBroadcast();
  }
}

function lanPatchFn(name, sendArgs) {
  const orig = window[name];
  if (typeof orig !== "function") return;
  window[name] = function (...args) {
    if (lanMode && !lanApplying) {
      /* Placement d'un remplaçant : seul son propriétaire peut cliquer une case,
         même si ce n'est pas son tour. Toute autre action est gelée. */
      const replacePending = pendingSpawn && pendingSpawn.mode === "replace";
      const ownerPlaces = replacePending && pendingSpawn.player === lanLocalTeam() && name === "cellClick";
      if (replacePending && !ownerPlaces) return;
      if (lanRole === "client") {
        lanSendAction({ kind: "call", fn: name, args: sendArgs ? sendArgs(args) : args });
        return;
      }
      if (pendingReplaceChoice) return;
      if (ownerPlaces) return orig.apply(this, args);
      if (!lanIsActingPlayer()) return;
    }
    return orig.apply(this, args);
  };
}

/* ---------- Relais temps réel (utilisé par la partie en ligne) ---------- */

lanPatchFn("cellClick");
lanPatchFn("useAbility");
lanPatchFn("swapChampion");
lanPatchFn("changeHP");
lanPatchFn("attackAt");
lanPatchFn("resolvePendingOnCell");
lanPatchFn("fieldFromReserve", (a) => [a[0], state.reserve[a[0]].indexOf(a[1])]);
lanPatchFn("endPlayerTurn");

const openCharDialogOrig = openCharDialog;
const handleTokenClickOrig = handleTokenClick;

window.handleTokenClick = function (t) {
  if (lanMode && !lanApplying) {
    if (lanRole === "client") {
      if (t && t.id) lanSendAction({ kind: "tokenClick", id: t.id });
      return;
    }
    if (!lanIsActingPlayer()) return;
  }
  return handleTokenClickOrig.apply(this, arguments);
};

window.openCharDialog = function (c, hp) {
  if (lanMode && lanApplying && lanRole === "host" && c) {
    lanSend({ type: "char-dialog", charId: c.id, hp: hp, to: lanAskTarget || undefined });
    return;
  }
  return openCharDialogOrig.apply(this, arguments);
};

/* ================= fin Partie LAN ================= */

/* ================= Partie en ligne (salons 2/4 + relais WebSocket) ================= */

/* Le salon est la source de vérité des rôles : créateur = A, puis B, C, D.
   `lanRole` reste le rôle réseau (host/client) utilisé par le relais d'actions,
   tandis que `onlineTeam` est l'équipe contrôlée sur CETTE machine. */
let onlinePendingAction = null;
let onlineStartSent = false;

function onlineResetLobbyState() {
  onlineTeam = null;
  onlineLobbyCode = "";
  onlineLobbySize = 2;
  onlineLobbyMode = "classic";
  onlineLobbyPlayers = [];
  onlineAiTeams = [];
  onlineRemoteDeck = {};
  onlineRemoteStarters = {};
  onlineLocalStarters = null;
  onlineStartersRequested = false;
  onlineStartSent = false;
  onlinePendingAction = null;
}

function onlineSend(obj) {
  if (!onlineWs || onlineWs.readyState !== 1) return;
  try { onlineWs.send(JSON.stringify(obj)); } catch (e) {}
}

function onlineSetLobbyStatus(txt) {
  const el = document.getElementById("online-status");
  if (el) el.textContent = txt || "";
}

function onlineShowWaiting(txt) {
  const el = document.getElementById("online-toast");
  if (!el) return;
  el.textContent = txt;
  el.classList.add("show");
}

function onlineHideWaiting() {
  const el = document.getElementById("online-toast");
  if (el) el.classList.remove("show");
}

function onlineIsHost() {
  return onlineMode && lanRole === "host";
}

function onlineHumanTeams() {
  return onlineLobbyPlayers.length ? onlineLobbyPlayers.slice() : ["A", "B"];
}

function onlineRenderRoomUI() {
  const room = document.getElementById("online-room");
  const setups = document.querySelectorAll("#online-dialog .online-setup");
  const inRoom = !!onlineLobbyCode;
  if (room) room.hidden = !inRoom;
  setups.forEach((el) => { el.hidden = inRoom; });
  const codeEl = document.getElementById("online-room-code");
  if (codeEl) codeEl.textContent = onlineLobbyCode || "";
  const list = document.getElementById("online-room-players");
  if (list) {
    list.innerHTML = "";
    const labels = onlineLobbyPlayers.slice();
    onlineAiTeams.forEach((t) => labels.push(t + " (IA)"));
    for (let i = labels.length; i < onlineLobbySize; i++) labels.push("— place libre —");
    labels.forEach((label) => {
      const s = document.createElement("span");
      s.textContent = label;
      list.appendChild(s);
    });
  }
  const fill = document.getElementById("online-fill-ai");
  if (fill) fill.hidden = !onlineIsHost() || onlineStartSent ||
    onlineLobbyPlayers.length >= onlineLobbySize;
  /* On ne lance que si toutes les places sont pourvues par un joueur ou l'IA :
     sinon le draft attendrait une équipe inexistante. */
  const complete = onlineLobbyPlayers.length + onlineAiTeams.length >= onlineLobbySize;
  const start = document.getElementById("online-start");
  if (start) start.hidden = !onlineIsHost() || onlineStartSent || !complete;
}

function openOnlineLobby() {
  const dlg = document.getElementById("online-dialog");
  if (!dlg) return;
  onlineResetLobbyState();
  onlineRefreshSizeOptions();
  onlineRenderRoomUI();
  onlineSetLobbyStatus(
    location.host
      ? "Créez un hébergement, ou rejoignez un salon avec le code partagé."
      : "Mode en ligne indisponible en local : ouvrez le site via son adresse hébergée."
  );
  dlg.showModal();
  if (location.host) onlineConnect(null);
}

function onlineConnect(afterOpen) {
  if (onlineWs && onlineWs.readyState === 1) {
    if (afterOpen) afterOpen();
    return;
  }
  if (onlineWs && onlineWs.readyState === 0) {
    if (afterOpen) onlinePendingAction = afterOpen;
    return;
  }
  if (!location.host) {
    onlineSetLobbyStatus("Le mode en ligne nécessite le site hébergé.");
    return;
  }
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  onlineSetLobbyStatus("Connexion au serveur…");
  let ws;
  try { ws = new WebSocket(proto + "//" + location.host); }
  catch (e) { onlineSetLobbyStatus("Impossible de contacter le serveur."); return; }
  onlineWs = ws;
  if (afterOpen) onlinePendingAction = afterOpen;
  ws.onopen = () => {
    if (onlineWs !== ws) return;
    const f = onlinePendingAction;
    onlinePendingAction = null;
    if (f) f();
  };
  ws.onmessage = onlineOnMessage;
  ws.onerror = () => {
    if (onlineWs === ws) onlineSetLobbyStatus("Erreur de connexion au serveur.");
  };
  ws.onclose = () => {
    if (onlineWs === ws) {
      onlineWs = null;
      if (!onlineMode) onlineSetLobbyStatus("Connexion fermée.");
    }
  };
}

/* Objectif et Rampage se jouent à 2 joueurs, le 4V4V4V4 à 4. Aucune autre
   taille n'est proposée ni acceptée, côté client comme côté serveur. */
function onlineAllowedSizes(mode) {
  return mode === "quad" ? [4] : [2];
}

function onlineRefreshSizeOptions() {
  const modeSel = document.getElementById("online-mode");
  const sizeSel = document.getElementById("online-size");
  if (!sizeSel) return;
  const mode = modeSel ? modeSel.value : "classic";
  const allowed = onlineAllowedSizes(mode);
  const current = parseInt(sizeSel.value, 10);
  sizeSel.innerHTML = allowed.map((n) => `<option value="${n}">${n} joueurs</option>`).join("");
  sizeSel.value = String(allowed.indexOf(current) >= 0 ? current : allowed[0]);
  sizeSel.disabled = allowed.length === 1;
}

function onlineCreate() {
  const modeSel = document.getElementById("online-mode");
  const sizeSel = document.getElementById("online-size");
  const mode = modeSel ? modeSel.value : "classic";
  const allowed = onlineAllowedSizes(mode);
  const asked = parseInt((sizeSel && sizeSel.value) || "", 10);
  const size = allowed.indexOf(asked) >= 0 ? asked : allowed[0];
  if (sizeSel) sizeSel.value = String(size);
  onlineLobbyMode = mode;
  onlineLobbySize = size;
  onlineConnect(() => {
    onlineSend({ type: "create", size, mode });
    onlineSetLobbyStatus("Salon créé. Partagez le code avec vos adversaires.");
  });
}

function onlineJoin() {
  const input = document.getElementById("online-code");
  const code = ((input && input.value) || "").trim().toUpperCase();
  if (code.length < 4) {
    onlineSetLobbyStatus("Saisissez un code de salon valide (5 caractères).");
    return;
  }
  onlineConnect(() => onlineSend({ type: "join", code }));
  onlineSetLobbyStatus("Rejointure du salon " + code + "…");
}

function onlineOnRoom(msg, role) {
  onlineMode = true;
  lanMode = true;
  lanRole = role;
  lanConnected = true;
  onlineSetupPhase = true;
  onlineStartSent = false;
  /* Le message `matched` (ancien matchmaking) n'a pas de rôle d'équipe explicite. */
  const players = (msg.players || []).slice();
  onlineTeam = players.indexOf(msg.role) >= 0 ? msg.role
    : players[role === "host" ? 0 : 1] || (role === "client" ? "B" : "A");
  onlineLobbyCode = msg.code || "";
  onlineLobbySize = msg.size || 2;
  onlineLobbyMode = msg.mode || "classic";
  onlineLobbyPlayers = players;
  onlineAiTeams = [];
  onlineRemoteDeck = {};
  onlineRemoteStarters = {};
  const input = document.getElementById("online-code");
  if (input) input.value = onlineLobbyCode;
  onlineRenderRoomUI();
  onlineHideWaiting();
  onlineSetLobbyStatus(onlineIsHost()
    ? "Salon " + onlineLobbyCode + " · en attente des autres joueurs…"
    : "Vous êtes l'équipe " + onlineTeam + " · en attente du lancement par l'hôte…");
}

function onlineFillAi() {
  if (!onlineIsHost() || onlineStartSent) return;
  const slots = ["A", "B", "C", "D"].slice(0, onlineLobbySize);
  onlineAiTeams = slots.filter((t) => onlineLobbyPlayers.indexOf(t) < 0);
  onlineRenderRoomUI();
  onlineSetLobbyStatus(onlineAiTeams.length
    ? "Place(s) confiée(s) à l'IA : " + onlineAiTeams.join(", ") + "."
    : "Toutes les places sont occupées par des joueurs.");
}

/* ---------- Lancement (hôte) ---------- */

function onlineStartHost() {
  if (!onlineIsHost()) return;
  const ids = mapIdsForMode(onlineLobbyMode);
  if (!ids.length) {
    onlineSetLobbyStatus("Aucun terrain disponible pour ce mode.");
    return;
  }
  const options = ids.map((id) => ({ label: GAME.maps[id].name, value: id }));
  options.push({ label: "🎲 Au hasard", value: "__random__" });
  askChoicePrompt({
    icon: "🌐",
    title: "Terrain en ligne",
    text: "Choisissez le terrain de la partie (" + onlineLobbyPlayers.length + " joueur(s)).",
    cancel: "Annuler",
    options
  }).then((val) => {
    if (!onlineMode || !onlineIsHost()) return;
    if (!val) { onlineSetLobbyStatus("Lancement annulé."); return; }
    let mapId = val;
    if (mapId === "__random__") mapId = ids[Math.floor(Math.random() * ids.length)];
    askChoicePrompt({
      icon: "🧩",
      title: "Sélection des champions",
      text: "Une seule classe par équipe. Les doublons entre équipes sont autorisés.",
      cancel: "Annuler",
      options: [
        { label: "🔁 Tour par tour (draft)", value: "draft" },
        { label: "🎲 Aléatoire", value: "random" },
        { label: "✍️ Composition libre", value: "free" }
      ]
    }).then((method) => {
      if (!onlineMode || !onlineIsHost()) return;
      if (!method) { onlineSetLobbyStatus("Lancement annulé."); return; }
      onlineStartSent = true;
      onlineApplySetup(mapId, onlineLobbyMode, method, "host", null);
    });
  });
}

function onlineStartPayload() {
  return {
    decks: teamMap((p) => (state.decks[p] || []).slice()),
    starters: teamMap((p) => (state.starters[p] || []).slice()),
    mode: state.mode,
    mapName: GAME.activeMap,
    map: mapSnapshot(GAME.maps[GAME.activeMap])
  };
}

function onlineApplySetup(mapId, mode, method, role, mapData) {
  if (mapId === "__random__") {
    const ids = mapIdsForMode(mode);
    mapId = ids[Math.floor(Math.random() * ids.length)];
  }
  if (mapData) applyRemoteMap(mapId, mapData);
  setActiveMap(mapId);
  state = defaultState();
  state.mode = mode;
  state.decks = teamMap([]);
  state.starters = teamMap([]);
  buildMode = null;
  undoStack = [];
  save();
  renderDecks();
  refreshMapSelectOptions();
  hideHome();
  const tab = document.querySelector('[data-tab="library"]');
  if (tab) tab.click();
  if (role === "host") {
    setAiTeams(onlineAiTeams.slice());
    onlineSend({
      type: "setup", mapName: mapId, map: mapSnapshot(GAME.maps[mapId]),
      mode, method, teams: onlineLobbyPlayers.slice(), aiTeams: onlineAiTeams.slice()
    });
  } else {
    setAiTeams([]);
  }
  const dlg = document.getElementById("online-dialog");
  if (dlg && dlg.open) dlg.close();
  onlineHideWaiting();
  onlineInitMethod(method, role);
}

function onlineClientSetup(msg) {
  if (!onlineMode || lanRole !== "client") return;
  onlineLobbyMode = msg.mode || "classic";
  onlineLobbyPlayers = (msg.teams || ["A", "B"]).slice();
  onlineAiTeams = (msg.aiTeams || []).slice();
  onlineApplySetup(msg.mapName, msg.mode, msg.method, "client", msg.map);
}

function onlineInitMethod(method, role) {
  if (method === "draft") onlineBeginDraft(role);
  else if (method === "random") {
    if (role === "host") onlineRandomHost();
    else onlineShowWaiting("Équipes tirées au sort. En attente du début…");
  } else {
    onlineBeginBuildFor(lanLocalTeam());
  }
}

function onlineBeginDraft(role) {
  state.decks = teamMap([]);
  state.starters = teamMap([]);
  save();
  renderDecks();
  hideHome();
  const tab = document.querySelector('[data-tab="library"]');
  if (tab) tab.click();
  buildMode = { player: "A", draft: true, pickCount: 1 };
  renderBuildBanner();
  renderLibrary();
  onlineShowWaiting(role === "host" && onlineTeam === "A"
    ? "Draft — à vous de choisir (équipe A)."
    : "Draft — en attente de l'équipe " + buildMode.player + "…");
}

function onlineRandomHost() {
  activeTeams().forEach((p) => {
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
  save();
  renderDecks();
  buildMode = null;
  onlineSetupPhase = false;
  onlineHideWaiting();
  onlineSend({ type: "start", ...onlineStartPayload() });
  startGame();
}

function onlineClientStart(msg) {
  if (!onlineMode || lanRole !== "client") return;
  onlineSetupPhase = false;
  onlineHideWaiting();
  const dlg = document.getElementById("starter-dialog");
  if (dlg && dlg.open) dlg.close();
  if (msg) {
    if (msg.mapName) {
      applyRemoteMap(msg.mapName, msg.map);
      setActiveMap(msg.mapName);
    }
    if (msg.mode) state.mode = msg.mode;
    if (msg.decks) {
      state.decks = teamMap([]);
      activeTeams().forEach((p) => assignTeam(p, msg.decks[p] || []));
    }
    if (msg.starters) state.starters = teamMap((p) => (msg.starters[p] || []).slice());
    save();
    renderDecks();
    refreshMapSelectOptions();
  }
  buildMode = null;
  startGame();
}

/* ---------- Draft en ligne (l'hôte est l'autorité) ---------- */

function onlineHostDraftPick(msg) {
  if (!onlineIsHost() || !buildMode || !buildMode.draft) return;
  const team = msg.team;
  if (onlineHumanTeams().indexOf(team) < 0 || team === "A") return;
  if (buildMode.player !== team) return;
  if (!draftCanPick(team, msg.charId)) return;
  state.decks[team].push(msg.charId);
  save();
  onlineDraftAfterPick();
}

function onlineDraftAfterPick() {
  /* Les équipes IA complétées par l'hôte choisissent automatiquement leur tour. */
  let guard = 0;
  while (guard++ < 40) {
    const next = nextDraftPlayer();
    if (!next) break;
    if (!isAiTeam(next)) {
      buildMode.player = next;
      break;
    }
    const pool = GAME.characters.map((c) => c.id).filter((id) => draftCanPick(next, id));
    if (!pool.length) break;
    state.decks[next].push(pool[Math.floor(Math.random() * pool.length)]);
    save();
  }
  renderBuildBanner();
  renderLibrary();
  const done = guard > 40 || activeTeams().every(teamComplete);
  onlineSend({
    type: "draft-state",
    decks: teamMap((p) => (state.decks[p] || []).slice()),
    turn: done ? null : buildMode.player,
    done
  });
  if (done) onlineDraftFinishHost();
}

function onlineClientDraftState(msg) {
  if (!onlineMode || lanRole !== "client") return;
  state.decks = teamMap([]);
  activeTeams().forEach((p) => {
    const deck = (msg.decks && msg.decks[p]) || [];
    assignTeam(p, deck, deck.length);
  });
  save();
  if (msg.done) {
    buildMode = null;
    renderBuildBanner();
    renderLibrary();
    onlineShowWaiting("Draft terminé. En attente du début…");
    return;
  }
  buildMode = { player: msg.turn, draft: true };
  renderBuildBanner();
  renderLibrary();
  onlineShowWaiting(msg.turn === lanLocalTeam()
    ? "Draft — à vous de choisir !"
    : "Draft — au tour de l'équipe " + msg.turn + "…");
}

function onlineDraftFinishHost() {
  buildMode = null;
  renderBuildBanner();
  renderLibrary();
  if (noReserveMode()) {
    state.starters = teamMap((p) => (state.decks[p] || []).slice());
    save();
    onlineSetupPhase = false;
    onlineHideWaiting();
    onlineSend({ type: "start", ...onlineStartPayload() });
    startGame();
    return;
  }
  onlineStartersRequested = true;
  onlineSend({ type: "starters-request", teams: onlineHumanTeams() });
  onlineOpenStarterPicker();
}

/* ---------- Composition libre ---------- */

function onlineBeginBuildFor(team) {
  buildMode = { player: team };
  renderBuildBanner();
  hideHome();
  const tab = document.querySelector('[data-tab="library"]');
  if (tab) tab.click();
  renderLibrary();
  onlineShowWaiting("Composez l'équipe " + team + " (" + teamSizeTarget() + " champions).");
}

function onlineApplyLiveDeck(team, deck) {
  if (!Array.isArray(deck) || team === lanLocalTeam()) return;
  assignTeam(team, deck, deck.length);
  renderDecks();
  renderLibrary();
}

function onlineLocalBuildDone() {
  const team = lanLocalTeam();
  const deck = state.decks[team].slice();
  onlineSend({ type: "deck", team, deck });
  buildMode = null;
  renderBuildBanner();
  if (onlineIsHost()) {
    onlineRemoteDeck[team] = deck;
    onlineMaybeProceedHost();
  } else {
    onlineShowWaiting("Équipe complète. En attente de l'hôte…");
  }
}

function onlineHostReceiveDeck(msg) {
  if (!onlineIsHost()) return;
  if (!Array.isArray(msg.deck) || msg.deck.length < teamSizeTarget()) return;
  if (onlineHumanTeams().indexOf(msg.team) < 0 || msg.team === "A") return;
  onlineRemoteDeck[msg.team] = msg.deck.slice();
  assignTeam(msg.team, msg.deck);
  renderDecks();
  onlineMaybeProceedHost();
}

function onlineMaybeProceedHost() {
  if (!onlineIsHost() || onlineStartersRequested) return;
  const waiting = activeTeams().filter((p) => {
    if (isAiTeam(p)) return false;
    if (p === "A") return !teamComplete("A");
    return !(onlineRemoteDeck[p] && onlineRemoteDeck[p].length >= teamSizeTarget());
  });
  if (waiting.length) {
    onlineShowWaiting("En attente des équipes : " + waiting.join(", ") + "…");
    return;
  }
  activeTeams().forEach((p) => {
    if (p !== "A" && onlineRemoteDeck[p]) assignTeam(p, onlineRemoteDeck[p]);
  });
  save();
  renderDecks();
  renderBuildBanner();
  onlineStartersRequested = true;
  if (noReserveMode()) {
    state.starters = teamMap((p) => (state.decks[p] || []).slice());
    save();
    onlineSetupPhase = false;
    onlineHideWaiting();
    onlineSend({ type: "start", ...onlineStartPayload() });
    startGame();
    return;
  }
  onlineSend({ type: "starters-request", teams: onlineHumanTeams() });
  onlineOpenStarterPicker();
}

/* ---------- Titulaires ---------- */

function onlineOpenStarterPicker() {
  const team = lanLocalTeam();
  const dlg = document.getElementById("starter-dialog");
  const content = document.getElementById("starter-content");
  if (!dlg || !content) return;
  content.innerHTML = "";
  const col = document.createElement("div");
  col.className = "starter-col";
  col.innerHTML = `<h3>Équipe ${team} — choisissez 3 titulaires</h3>`;
  (state.decks[team] || []).forEach((id) => {
    const c = charById(id);
    if (!c) return;
    const chip = document.createElement("button");
    chip.className = "starter-chip";
    chip.dataset.player = team;
    chip.textContent = `${c.name} (${roleLabel(c.role)})`;
    col.appendChild(chip);
  });
  content.appendChild(col);
  const confirmBtn = document.getElementById("starter-confirm");
  confirmBtn.textContent = "Valider mes titulaires";
  confirmBtn.disabled = true;
  const update = () => {
    confirmBtn.disabled = content.querySelectorAll(".starter-chip.picked").length !== 3;
  };
  content.querySelectorAll(".starter-chip").forEach((chip) => {
    chip.addEventListener("click", () => { chip.classList.toggle("picked"); update(); });
  });
  confirmBtn.onclick = () => {
    const picks = [];
    content.querySelectorAll(".starter-chip.picked").forEach((chip) => {
      const name = chip.textContent.split(" (")[0];
      const c = GAME.characters.find((x) => x.name === name);
      if (c) picks.push(c.id);
    });
    if (picks.length !== 3) return;
    dlg.close();
    if (onlineIsHost()) {
      onlineLocalStarters = picks.slice();
      onlineMaybeStartHost();
    } else {
      onlineSend({ type: "starters", team, starters: picks.slice() });
      onlineShowWaiting("Titulaires validés. En attente de l'hôte…");
    }
  };
  update();
  dlg.showModal();
}

function onlineHostReceiveStarters(msg) {
  if (!onlineIsHost()) return;
  if (!Array.isArray(msg.starters) || msg.starters.length !== 3) return;
  if (onlineHumanTeams().indexOf(msg.team) < 0 || msg.team === "A") return;
  onlineRemoteStarters[msg.team] = msg.starters.slice();
  onlineMaybeStartHost();
}

function onlineMaybeStartHost() {
  if (!onlineIsHost() || !onlineStartersRequested || !onlineLocalStarters) return;
  const missing = onlineHumanTeams().filter((p) => p !== "A" && !onlineRemoteStarters[p]);
  if (missing.length) {
    onlineShowWaiting("En attente des titulaires : " + missing.join(", ") + "…");
    return;
  }
  state.starters = teamMap((p) =>
    p === "A" ? onlineLocalStarters.slice() : (onlineRemoteStarters[p] || []).slice()
  );
  save();
  renderDecks();
  onlineSetupPhase = false;
  onlineHideWaiting();
  onlineSend({ type: "start", ...onlineStartPayload() });
  startGame();
}

/* ---------- Messages du serveur ---------- */

function onlineOnMessage(ev) {
  let msg = null;
  try { msg = JSON.parse(ev.data); } catch (e) { return; }
  if (!msg || typeof msg !== "object") return;
  switch (msg.type) {
    case "queued":
    case "queue-left":
    case "room-left":
      return;
    case "matched":
      onlineOnRoom(msg, msg.role === "host" ? "host" : "client");
      return;
    case "room-created":
      onlineOnRoom(msg, "host");
      return;
    case "room-joined":
      onlineOnRoom(msg, msg.role === "A" ? "host" : "client");
      return;
    case "room-update":
      onlineLobbyPlayers = (msg.players || []).slice();
      onlineLobbySize = msg.size || onlineLobbySize;
      onlineLobbyMode = msg.mode || onlineLobbyMode;
      onlineRenderRoomUI();
      onlineSetLobbyStatus("Joueurs dans le salon : " + onlineLobbyPlayers.join(", ") + ".");
      return;
    case "room-error":
      onlineSetLobbyStatus(msg.message || "Erreur du salon.");
      return;
    case "peer-left":
      if (!onlineStartSent) onlineLeaveLobbyOnly();
      else onlinePeerLeft();
      return;
    case "setup":
      if (lanRole === "client") onlineClientSetup(msg);
      return;
    case "draft-pick":
      if (onlineIsHost()) onlineHostDraftPick(msg);
      return;
    case "draft-state":
      if (lanRole === "client") onlineClientDraftState(msg);
      return;
    case "deck":
      if (onlineIsHost()) onlineHostReceiveDeck(msg);
      return;
    case "live-deck":
      if (msg.team && msg.team !== lanLocalTeam()) onlineApplyLiveDeck(msg.team, msg.deck);
      return;
    case "starters-request":
      if (lanRole === "client") onlineOpenStarterPicker();
      return;
    case "starters":
      if (onlineIsHost()) onlineHostReceiveStarters(msg);
      return;
    case "start":
      if (lanRole === "client") onlineClientStart(msg);
      return;
    default:
      handleLanMessage(msg);
  }
}

/* ---------- Sortie ---------- */

function onlineDisconnect(closeSocket) {
  if (closeSocket !== false && onlineWs) {
    try { onlineWs.close(); } catch (e) {}
    onlineWs = null;
  }
  onlineMode = false;
  onlineSetupPhase = false;
  onlineStartSent = false;
  setAiTeams([]);
  lanMode = false;
  lanRole = null;
  lanConnected = false;
  lanApplying = false;
  buildMode = null;
  onlineResetLobbyState();
  onlineRenderRoomUI();
  onlineHideWaiting();
}

function onlineLeaveLobbyOnly() {
  onlineSend({ type: "leave" });
  onlineDisconnect(false);
  onlineSetLobbyStatus("Salon quitté. Créez ou rejoignez un nouveau salon.");
}

function onlineAbort(msg) {
  onlineDisconnect(true);
  showHome();
  if (msg) { try { alert(msg); } catch (e) {} }
}

function onlinePeerLeft() {
  onlineAbort("Un joueur a quitté la partie.");
}

/* ---------- Boutons du salon ---------- */

const homeOnline = document.getElementById("home-online");
if (homeOnline) homeOnline.addEventListener("click", openOnlineLobby);

const onlineModeSel = document.getElementById("online-mode");
if (onlineModeSel) onlineModeSel.addEventListener("change", onlineRefreshSizeOptions);

const onlineCreateBtn = document.getElementById("online-create");
if (onlineCreateBtn) onlineCreateBtn.addEventListener("click", onlineCreate);
const onlineJoinBtn = document.getElementById("online-join");
if (onlineJoinBtn) onlineJoinBtn.addEventListener("click", onlineJoin);
const onlineCopyBtn = document.getElementById("online-copy");
if (onlineCopyBtn) onlineCopyBtn.addEventListener("click", () => {
  const codeEl = document.getElementById("online-room-code");
  if (!codeEl || !codeEl.textContent) return;
  const ta = document.createElement("textarea");
  ta.value = codeEl.textContent;
  ta.style.position = "fixed";
  ta.style.left = "-9999px";
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand("copy"); } catch (e) {}
  ta.remove();
  onlineSetLobbyStatus("Code copié : " + codeEl.textContent);
});
const onlineFillBtn = document.getElementById("online-fill-ai");
if (onlineFillBtn) onlineFillBtn.addEventListener("click", onlineFillAi);
const onlineStartBtn = document.getElementById("online-start");
if (onlineStartBtn) onlineStartBtn.addEventListener("click", onlineStartHost);
const onlineQuitBtn = document.getElementById("online-quit");
if (onlineQuitBtn) onlineQuitBtn.addEventListener("click", onlineLeaveLobbyOnly);
const onlineCancelBtn = document.getElementById("online-cancel");
if (onlineCancelBtn) onlineCancelBtn.addEventListener("click", () => {
  const dlg = document.getElementById("online-dialog");
  if (dlg && dlg.open) dlg.close();
  if (onlineLobbyCode && !onlineStartSent) onlineLeaveLobbyOnly();
});

/* ================= fin Partie en ligne ================= */


initMapSelect();
renderRoleOptions();
renderLibrary();
renderBoard();


/* ============================ MODE IA ============================ */

/* L'ordinateur contrôle l'équipe B. Il n'a aucun accès caché et n'agit QUE par
   les mêmes fonctions que le joueur (moveToken / attackAt / useAbility /
   commitSpawnPlacement), donc les mêmes règles de validation s'appliquent. Son
   « cerveau » (évaluation heuristique + lookahead) ne voit que l'information
   publiquement affichée : positions, PV, cooldowns, objectifs. */

const AI_DIFF = {
  facile:    { depth: 1, reply: 0,   noise: 3.2, maxMoves: 6,  abilityChance: 0.3,  aggro: 0.55 },
  normal:    { depth: 1, reply: 0,   noise: 0.7, maxMoves: 12, abilityChance: 0.85, aggro: 0.85 },
  difficile: { depth: 1, reply: 0,   noise: 0.12,maxMoves: 20, abilityChance: 1,    aggro: 1.05 },
  expert:    { depth: 2, reply: 0.9, noise: 0,   maxMoves: 24, abilityChance: 1,    aggro: 1.2 }
};

const AI_PASSIVE = ["koga", "xixz"]; // passifs : aucune capacité manuelle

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

/* Vérrou : l'humain ne pilote rien pendant qu'un tour / placement IA. */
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
  if ((target.bettaRegen || 0) > 0) {
    target.bettaRegen = 0;
    target.bettaRoundsLeft = 0;
    target.bettaOwnerId = null;
  }
  if (s.mode === "rampage") {
    (s.tokens || []).forEach((t) => {
      if (t.dead || t.player !== target.player) return;
      t.hp = Math.max(t.hp, rampageFloor(charById(t.charId).hp));
    });
  }
}

function aiApplyDamage(s, target, amount, source) {
  if (!target || target.dead || amount <= 0) return 0;
  let dmg = amount;
  if (target.buffs && target.buffs.abyss) {
    dmg = Math.floor(dmg / 2);
    target.buffs.abyss = false;
  }
  if (aiPacifActive(s, target)) dmg = Math.max(0, dmg - 1);
  const before = target.hp;
  target.hp = Math.max(0, target.hp - dmg);
  const dealt = before - target.hp;
  if (target.buffs && target.buffs.vini && dealt > 0 && source && source.id !== target.id) {
    target.buffs.vini = false;
    aiApplyDamage(s, source, dealt, null);
  }
  /* Passif KOGA : récupère 1 PV à chaque attaque qui inflige des dégâts. */
  if (source && source.charId === "koga" && dealt > 0 && source.id !== target.id && !source.dead) {
    const kMax = charById(source.charId).hp;
    source.hp = Math.min(kMax, source.hp + 1);
  }
  if (target.hp <= 0) { target.dead = true; aiOnDeath(s, target); }
  return dealt;
}

function aiAttackValue(s, tok, target) {
  const c = charById(tok.charId);
  if (tok.charId === "rapido" && tok.flurry) return 3;
  if (!target) return c.atk;
  if (tok.buffs && tok.buffs.braut) {
    tok.buffs.braut = false;
    tok.cd = 4;
    return charById(target.charId).role === "colosse" ? 7 : 6;
  }
  return c.atk;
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

/* Menaces tactiques : dégâts que l'adversaire peut m'infliger au prochain tour
   depuis sa position, moins ceux que j'exerce sur lui. Favorise la mise à
   distance et la couverture de l'ennemi. Coûteux : réservé à l'éval principale. */
function aiThreats(s, me) {
  const mine = (s.tokens || []).filter((t) => !t.dead && t.player === me);
  /* En 4J on surveille TOUS les voisins, pas seulement l'adversaire "principal". */
  const foes = s.mode === "quad"
    ? teamsForMode(s).filter((t) => t !== me && (s.tokens || []).some((tk) => !tk.dead && tk.player === t))
    : [aiOther(me)];
  let sc = 0;
  for (const foe of foes) {
    const theirs = (s.tokens || []).filter((t) => !t.dead && t.player === foe);
    for (const t of theirs) {
      const ac = aiAttackCellsAt(s, t, t.x, t.y);
      if (!ac.length) continue;
      const dmg = charById(t.charId).atk;
      for (const m of mine) {
        if (!ac.some(([x, y]) => x === m.x && y === m.y)) continue;
        sc -= (dmg >= m.hp ? 2.4 : 0.7 + 0.15 * Math.min(dmg, m.hp));
      }
    }
    for (const m of mine) {
      const ac = aiAttackCellsAt(s, m, m.x, m.y);
      if (!ac.length) continue;
      const dmg = charById(m.charId).atk;
      for (const t of theirs) {
        if (!ac.some(([x, y]) => x === t.x && y === t.y)) continue;
        sc += 0.5 * (dmg >= t.hp ? 2.2 : 0.6 + 0.15 * Math.min(dmg, t.hp));
      }
    }
  }
  return sc;
}

/* ---------- Évaluation heuristique (du point de vue de « me ») ---------- */

function aiEvaluate(s, me, aggro, withThreats) {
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
    const frac = c.hp ? t.hp / c.hp : 0;
    return 1.8 + 0.18 * c.atk + 0.95 * frac;
  };
    myAlive.forEach((t) => (v += champVal(t)));
    foeAlive.forEach((t) => (v -= champVal(t) * 1.04));

    /* Aura de JAY : récompenser de garder les alliés dans son rayon (≤2). */
    myAlive.forEach((t) => {
      if (t.charId !== "jay") return;
      myAlive.forEach((o) => {
        if (o === t) return;
        if (distanceCheb(t.x, t.y, o.x, o.y) <= 2) v += (o.hp < charById(o.charId).hp ? 0.7 : 0.2);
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
      });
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
    myAlive.forEach((t) => { mm += Math.max(0, charById(t.charId).hp - t.hp); });
    foeAlive.forEach((t) => { fm += Math.max(0, charById(t.charId).hp - t.hp); });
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
      const mx = charById(e.charId).hp;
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

  /* Menaces tactiques : uniquement dans l'évaluation principale (coût CPU). */
  if (withThreats) v += aggro * aiThreats(s, me);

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
  if (tk.charId === "cazou" && tk.hp <= 5) return false;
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
        if (GAME.edgeSet.has(key)) return;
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
        if (aiWithState(s, () => hasClearLoS(tk.x, tk.y, t.x, t.y))) add({ cell: [t.x, t.y] });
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
        if (t.hp >= charById(t.charId).hp) return;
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
        if (t.hp >= charById(t.charId).hp) return;
        if (distanceCheb(tk.x, tk.y, t.x, t.y) > 2) return;
        const max = Math.min(MOMS_MAX_TRANSFUSION, tk.hp - 1, charById(t.charId).hp - t.hp);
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
  const diff = (typeof aiDifficulty === "string") ? aiDifficulty : "normal";
  const jaySpam = tk.charId === "jay" && (diff === "facile" || diff === "normal");
  if (!jaySpam && cfg.abilityChance < 1 && Math.random() > cfg.abilityChance) return null;
  let best = null, bestScore = -Infinity;
  for (const o of opts) {
    const s2 = aiCloneState(s);
    const t2 = aiTok(s2, tk.id);
    if (!t2) continue;
    t2.x = x; t2.y = y;
    const before = aiEvaluate(s2, me, cfg.aggro);
    const bonus = aiApplyAbility(s2, t2, me, o.ability);
    const after = aiEvaluate(s2, me, cfg.aggro);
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
        if (t.hp < charById(t.charId).hp && Math.abs(t.x - tk.x) <= 1 && Math.abs(t.y - tk.y) <= 1) bonus += 1.0;
      });
      return bonus;
    }
    case "abyss": {
      tk.buffs.abyss = true; tk.cd = 6;
      /* Colosse : on active en avançant, en tête d'équipe. */
      let bonus = 1.4;
      const foes = (s.tokens || []).filter((t) => !t.dead && t.player === foe);
      let near = 99;
      foes.forEach((e) => { near = Math.min(near, distanceCheb(tk.x, tk.y, e.x, e.y)); });
      if (near <= 3) bonus += 0.6;
      return bonus;
    }
    case "braut": tk.buffs.braut = true; return 1.6;
    case "vini": tk.buffs.vini = true; tk.cd = 5; return 1.3;
    case "jay": {
      tk.jayAura = true; tk.jayAuraTurns = 8;
      const hurt = (s.tokens || []).filter(
        (t) => !t.dead && t.player === me && t.hp < charById(t.charId).hp && distanceCheb(tk.x, tk.y, t.x, t.y) <= 2
      ).length;
      let bonus = 1.0 + 0.8 * hurt;
      /* JAY : cooldown faible. En facile/normal on l'active en continu ; en
         difficile/expert on l'active en anticipant le combat (adversaire proche). */
      const enemies = (s.tokens || []).filter((t) => !t.dead && t.player === foe);
      let near = 99;
      enemies.forEach((e) => { near = Math.min(near, distanceCheb(tk.x, tk.y, e.x, e.y)); });
      const diff = (typeof aiDifficulty === "string") ? aiDifficulty : "normal";
      if (diff === "facile" || diff === "normal") bonus += 0.8;
      else if (near <= 4 || hurt > 0) bonus += 1.2;
      return bonus;
    }
    case "prince": {
      s.healingBlocked = true; tk.rainActive = true; tk.cd = 7;
      let bonus = 2.0;
      const foes = (s.tokens || []).filter((t) => !t.dead && t.player === foe);
      let lowest = 1;
      foes.forEach((t) => { lowest = Math.min(lowest, t.hp / charById(t.charId).hp); });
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
      tk.cd = 5;
      return 0;
    }
    case "dicrum": {
      const target = (s.tokens || []).find((t) => !t.dead && t.x === cell[0] && t.y === cell[1]);
      if (target) aiApplyDamage(s, target, 8, tk);
      tk.cd = 5;
      return 0;
    }
    case "ad": {
      const target = (s.tokens || []).find((t) => !t.dead && t.x === cell[0] && t.y === cell[1]);
      if (target) target.hp = Math.min(charById(target.charId).hp, target.hp + 4);
      tk.cd = 4;
      return 0;
    }
    case "cazou": {
      const cazouT = tk;
      const target = (s.tokens || []).find(
        (t) => !t.dead && ab.targetCell && t.x === ab.targetCell[0] && t.y === ab.targetCell[1]
      );
      tk.hp = Math.max(1, tk.hp - 4);
      let bonus = 0;
      if (target && cell) {
        if (cazouT && !cazouDestInRange9(cazouT, cell[0], cell[1])) return -9999;
        target.x = cell[0]; target.y = cell[1];
        if (aiWithState(s, () => isFire(cell[0], cell[1]))) bonus += 2.2;   // poussé dans le feu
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
      tk.cd = 5;
      /* Le gel sert à achever une cible entamée, ou à se protéger quand on est
         encerclé (un adversaire qui fuit avec peu de PV). */
      let bonus = 0.4;
      if (target) {
        const frac = target.hp / charById(target.charId).hp;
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
        const amt = Math.min(ab.amount || 1, tk.hp - 1, charById(target.charId).hp - target.hp);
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
          const hurtAlly = (s.tokens || []).some((t) => !t.dead && t.player === me && t.hp < charById(t.charId).hp && distanceCheb(ccx, ccy, t.x, t.y) <= 1);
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

function aiBestReply(s, foe, cfg) {
  const base = aiEvaluate(s, foe, cfg.aggro);
  const cfg2 = {
    depth: 1, reply: 0, noise: 0,
    maxMoves: Math.min(10, cfg.maxMoves),
    abilityChance: cfg.abilityChance, aggro: cfg.aggro
  };
  const plans = aiGeneratePlans(s, foe, cfg2);
  let bestGain = 0;
  for (const p of plans) {
    const s3 = aiCloneState(s);
    aiApplyPlan(s3, foe, p);
    const g = aiEvaluate(s3, foe, cfg.aggro) - base;
    if (g > bestGain) bestGain = g;
  }
  return bestGain;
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
  let sc = aiEvaluate(s2, me, cfg.aggro, cfg.depth >= 2);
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
        const mx = charById(victim.charId).hp;
        if (mx > 0 && victim.hp < mx) sc += 0.9 + 0.6 * (1 - victim.hp / mx);
        const support = (s.tokens || []).filter(
          (a) => !a.dead && a.player === me && a.id !== p.tokenId &&
            distanceCheb(a.x, a.y, victim.x, victim.y) <= 2
        ).length;
        sc += Math.min(2, support) * 0.3;
      }
    }
  }
  if (cfg.depth >= 2 && cfg.reply > 0) {
    const foe = aiOther(me);
    sc -= cfg.reply * aiBestReply(s2, foe, cfg);
  }
  return sc;
}

function aiChoosePlan(me, diff) {
  const cfg = AI_DIFF[diff] || AI_DIFF.normal;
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

function aiStatus(text) {
  const el = document.getElementById("ai-status");
  if (!el) return;
  if (!text) { el.classList.remove("show"); return; }
  el.textContent = text;
  el.classList.add("show");
}

function aiWaitIdle() {
  return new Promise((res) => {
    const t0 = Date.now();
    (function loop() {
      if ((!busy && !pendingAbility) || Date.now() - t0 > 8000) return res();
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
  resolvePendingOnCell(ability.cell[0], ability.cell[1]);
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
  aiStatus("🤖 L'IA joue : " + charById(tok.charId).name);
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

  /* Simple déplacement : si une attaque vient de s'ouvrir, on en profite. */
  if (plan.type === "move") {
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

async function aiTurnLoop() {
  const me = state.turn;
  try {
    if (!aiMode || !isAiTeam(me) || state.winner || state.phase !== "playing") {
      aiStatus(null);
      return;
    }
    await aiWaitIdle();
    if (state.winner) { aiStatus(null); return; }

    /* Mode 4J : l'IA dispose de 2 actions par tour. On enchaîne les plans
       jusqu'à épuisement des actions ou absence de plan jouable. La boucle
       s'arrête aussi si aucune action nouvelle n'a été consommée (sécurité). */
    const maxActions = maxActionsPerTurn();
    let acted = 0;
    while (acted < maxActions && state.turn === me && !state.winner &&
           state.phase === "playing" && currentActionsLeft() > 0) {
      await aiPause(AI_PLAN_START_MS);
      if (state.winner || state.turn !== me || state.phase !== "playing") break;
      const before = currentActionsLeft();
      const plan = aiChoosePlan(me, aiDifficulty);
      if (!plan) break;
      await aiExecutePlan(plan);
      await aiWaitIdle();
      if (state.winner) { aiStatus(null); return; }
      acted++;
      if (currentActionsLeft() >= before) break;
      /* Pause entre deux actions (ou avant de rendre la main) pour que
         l'attaque / la capacité reste lisible. */
      await aiPause(AI_ACTION_PAUSE_MS);
      if (state.winner || state.turn !== me) break;
    }
    if (state.winner) { aiStatus(null); return; }

    aiStatus(null);
    pushUndo();
    endPlayerTurn(); // passe au tour suivant ; l'IA suivante sera replanifiée
  } catch (e) {
    try { aiStatus(null); } catch (e2) {}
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
  const cells = GAME.startZones[player].filter(([x, y]) => {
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
    const diff = (typeof aiDifficulty === "string") ? aiDifficulty : "normal";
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
    if (diff === "normal") {
      /* Normal : au fond de la zone, le plus opposé au camp adverse. */
      cells.sort((a, b) => {
        const da = Math.abs(front(a) - minFront);
        const db = Math.abs(front(b) - minFront);
        return (da - db) || (Math.abs(a[1] - centerY) - Math.abs(b[1] - centerY));
      });
      return cells[0];
    }
      /* Difficile : case de la zone la plus proche du centre de la map (colonne
         avant, ligne centrale) -> le feu gagne depuis les bords, l'objectif est
         donc brûlé le plus tard possible.
         Expert : idem, mais on privilégie les cases « cachées » par les murs.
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
      if (diff === "expert") {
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
      aiStatus(null);
      return;
    }
    aiStatus("🤖 L'IA déploie…");
    const cell = aiChoosePlacementCell();
    if (!cell) { aiRunning = false; aiStatus(null); return; }
    placeAt(cell[0], cell[1]);
    aiRunning = false;
    const next = state.placingPlayer;
    if (state.phase === "placement" && isAiTeam(next) && !state.placement[next]) {
      aiRunning = true;
      setTimeout(aiPlacementStep, 280);
    } else {
      aiStatus(null);
      aiMaybeSchedulePlacement();
    }
  } catch (e) {
    aiRunning = false;
    aiStatus(null);
  }
}

/* ---------- Remplacement automatique (mort d'un champion IA) ---------- */

function aiPickSpawnCell(player) {
  const me = player || aiPlayer;
  const cells = freeSpawnCells(me);
  if (!cells.length) return null;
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
  pendingSpawn = { mode: "replace", player, reserveIdx: idx, tokenId: deadToken.id };
  commitSpawnPlacement(cell[0], cell[1]);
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
  const pool = GAME.characters.map((c) => c.id);
  assignTeam(player, aiPickTeam(pool, teamSizeTarget(), CLASS_ORDER.slice()));
  buildMode = null;
  save();
  renderDecks();
  renderBuildBanner();
  if (allTeamsComplete()) { finishBuild(); return; }
  const next = activeTeams().find((p) => !teamComplete(p));
  if (next && isAiTeam(next)) { aiBuildTeam(next); return; }
  if (next) {
    buildMode = { player: next };
    renderBuildBanner();
    renderLibrary();
  }
}

/* Conservé pour les anciens appels / tests : l'IA classique contrôle l'équipe B. */
function aiBuildTeamB() {
  setAiTeams(["B"]);
  aiBuildTeam("B");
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
    const n = Math.min(3, chips.length);
    for (let i = 0; i < n; i++) shuffled[i].classList.add("picked");
  });
  updateStarterConfirm();
}

function _aiPickStartersInDialogLegacy() {
  const chips = Array.prototype.slice.call(
    document.querySelectorAll('.starter-chip[data-player="B"]')
  );
  if (!chips.length) return;
  const n = Math.min(3, chips.length);
  /* Titulaires tirés au sort (et non « les 3 meilleurs ») : variété des départs. */
  const shuffled = chips.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  for (let i = 0; i < n; i++) shuffled[i].classList.add("picked");
}

/* ---------- Menu IA ---------- */

function aiOpenMode() {
  setAiTeams([]);
  humanTeams = ["A", "B"];
  askChoicePrompt({
    icon: "🤖",
    title: "Jouer contre l'IA",
    text: "Choisissez la difficulté de l'ordinateur.",
    hint: "Facile : impulsif · Normal : solide · Difficile : tactique · Expert : anticipe vos ripostes.",
    cancel: "Annuler",
    options: [
      { label: "😌 Facile", value: "facile" },
      { label: "🙂 Normal", value: "normal" },
      { label: "😈 Difficile", value: "difficile" },
      { label: "🔥 Expert", value: "expert" }
    ]
  }).then((d) => {
    if (!d) { showHome(); return; }
    aiDifficulty = d;
    askChoicePrompt({
      icon: "🎮",
      title: "Mode de jeu",
      text: "Choisissez le mode face à l'IA.",
      hint: "Objectif : 5 champions, détruisez l'objectif adverse. Rampage : 3c3, éliminez tout.",
      cancel: "Annuler",
      options: [
        { label: "🎯 Mode Objectif", value: "classic" },
        { label: "💥 Mode Rampage (3c3)", value: "rampage" }
      ]
    }).then((mode) => {
      if (!mode) { showHome(); return; }
      askSelectionMethodAI(mode);
    });
  });
}

function askSelectionMethodAI(mode) {
  askChoicePrompt({
    icon: "🧩",
    title: "Sélection des champions",
    text: mode === "rampage"
      ? "Rampage : 3 champions par équipe, doublons entre équipes autorisés."
      : "Objectif : 5 champions par équipe, doublons entre équipes autorisés.",
    hint: "Aléatoire : équipes tirées au sort. Normal : composez librement votre équipe.",
    cancel: "Annuler",
    options: [
      { label: "🎲 Aléatoire", value: "random" },
      { label: "✍️ Normal", value: "free" }
    ]
  }).then((method) => {
    if (!method) { showHome(); return; }
    if (method === "random") { setAiTeams(["B"]); aiStartRandomGame(mode); return; }
    setAiTeams(["B"]);
    aiOpenTerrainPicker(mode);
  });
}

function aiOpenTerrainPicker(mode) {
  const ids = Object.keys(GAME.maps).filter((id) => GAME.maps[id]);
  if (!ids.length) { alert("Aucun terrain disponible."); showHome(); return; }
  const options = ids.map((id) => ({ label: GAME.maps[id].name, value: id }));
  options.push({ label: "🎲 Au hasard", value: "__random__" });
  askChoicePrompt({
    icon: "🗺️",
    title: "Choisir le terrain",
    text: "Sur quel terrain voulez-vous jouer ?",
    cancel: "Annuler",
    options
  }).then((val) => {
    if (!val) { showHome(); return; }
    let id = val;
    if (id === "__random__") id = ids[Math.floor(Math.random() * ids.length)];
    aiSetupGame(id, mode, "free");
  });
}

function aiStartRandomGame(mode) {
  setAiTeams(["B"]);
  const ids = Object.keys(GAME.maps).filter((id) => GAME.maps[id]);
  const id = ids.length ? ids[Math.floor(Math.random() * ids.length)] : null;
  if (!id) { alert("Aucun terrain disponible."); showHome(); return; }
  aiSetupGame(id, mode, "random");
}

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
  save();
  renderDecks();
  refreshMapSelectOptions();
  if (method === "random") {
    state.decks = teamMap([]);
    assignTeam("A", randomTeam(teamSizeTarget(), null));
    state.decks.B = aiChooseTeamAgainst(state.decks.A);
    buildMode = null;
    renderBuildBanner();
    save();
    renderDecks();
    if (isRampage()) {
      state.starters = { A: state.decks.A.slice(), B: state.decks.B.slice() };
      save();
      startGame();
    } else {
      openStarterDialog({ askMap: false });
    }
    return;
  }
  beginTeamBuild();
}

/* L'équipe de l'IA tire des champions distincts, mais peut reprendre un
   champion déjà présent chez l'adversaire. */
function aiChooseTeamAgainst(taken) {
  return normalizeTeam(
    aiPickTeam(GAME.characters.map((c) => c.id), teamSizeTarget(), CLASS_ORDER.slice()),
    teamSizeTarget()
  );
}

/* ---------- Bouton d'accueil ---------- */
(function initAIButton() {
  const host = document.getElementById("home-online");
  if (!host || !host.parentNode) return;
  const btn = document.createElement("button");
  btn.id = "home-ai";
  btn.className = "home-btn";
  btn.textContent = "🤖 Jouer contre l'IA";
  host.parentNode.insertBefore(btn, host);
  btn.addEventListener("click", aiOpenMode);
})();

/* Petit bandeau d'état de l'IA */
(function initAIStatus() {
  const el = document.createElement("div");
  el.id = "ai-status";
  document.body.appendChild(el);
})();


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
function turnTimerShouldRun() {
  if (!onBoardTab()) return false;
  if (state.winner || state.phase !== "playing") return false;
  if (aiMode && isAiTeam(state.turn)) return false;
  if (aiMode && aiRunning) return false;
  if (pendingAbility || pendingSpawn || pendingReplaceChoice) return false;
  if (lanMode) {
    return state.turn === lanLocalTeam();
  }
  return true;
}

function showTurnToast(text, player) {
  if (!onBoardTab()) return;
  const color = TEAM_COLORS[player] || TEAM_COLORS.A;
  const bn = document.createElement("div");
  bn.className = "ability-banner turn-banner";
  bn.style.setProperty("--ab-color", color);
  bn.textContent = text;
  document.body.appendChild(bn);
  if (turnToastTimeout) clearTimeout(turnToastTimeout);
  turnToastTimeout = setTimeout(() => bn.remove(), 2000);
}

function stopTurnTimer() {
  if (turnTimerInterval) { clearInterval(turnTimerInterval); turnTimerInterval = null; }
  if (turnTimerTimeout) { clearTimeout(turnTimerTimeout); turnTimerTimeout = null; }
  const t = document.getElementById("turn-timer");
  if (t) t.classList.remove("show", "urgent");
}

function startTurnTimer(showToast) {
  stopTurnTimer();
  if (!turnTimerShouldRun()) return;
  const player = state.turn;
  turnTimerRemaining = getTurnDuration();
  if (showToast) showTurnToast("Tour du joueur " + player, player);
  const timerEl = document.getElementById("turn-timer");
  if (timerEl) {
    timerEl.textContent = turnTimerRemaining + "s";
    timerEl.classList.remove("urgent");
    timerEl.classList.add("show");
  }
  turnTimerInterval = setInterval(() => {
    if (!turnTimerShouldRun()) { stopTurnTimer(); return; }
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

function resetTurnTimer() {
  if (!turnTimerInterval) return;
  if (!turnTimerShouldRun()) { stopTurnTimer(); return; }
  startTurnTimer();
}

// La durée dépend du réglage Débutant / Expert ; pas de reset sur les actions.

const _origEndPlayerTurnTT = endPlayerTurn;
window.endPlayerTurn = function () {
  _origEndPlayerTurnTT();
  setTimeout(() => startTurnTimer(), 50);
};

const _origStartGameTT = startGame;
window.startGame = function () {
  _origStartGameTT();
  setTimeout(() => startTurnTimer(), 300);
};

setInterval(() => {
  if (state.phase === "playing" && !turnTimerInterval && turnTimerShouldRun()) {
    startTurnTimer();
  }
  if (state.phase !== "playing") stopTurnTimer();
}, 500);

/* ---------- Intro / Splash ---------- */
var introPlayed = false;
var introBgUrl = null;
var runnerFrames = [];

function removeBackground(ctx, w, h) {
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  // Check if image already has transparency
  let hasAlpha = false;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 250) { hasAlpha = true; break; }
  }
  if (hasAlpha) return;
  // Find most common color (background)
  const colorCount = {};
  for (let i = 0; i < data.length; i += 4) {
    const key = data[i] + "," + data[i+1] + "," + data[i+2];
    colorCount[key] = (colorCount[key] || 0) + 1;
  }
  let maxKey = "", maxCount = 0;
  for (const k in colorCount) {
    if (colorCount[k] > maxCount) { maxCount = colorCount[k]; maxKey = k; }
  }
  const [br, bg, bb] = maxKey.split(",").map(Number);
  const tol = 40;
  let removed = 0;
  const total = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i+1], b = data[i+2];
    if (Math.abs(r - br) < tol && Math.abs(g - bg) < tol && Math.abs(b - bb) < tol) {
      data[i+3] = 0;
      removed++;
    }
  }
  if (removed <= total * 0.8) {
    ctx.putImageData(imgData, 0, 0);
  }
}

function processSpriteSheet(img) {
  const cols = 4, rows = 2;
  const fw = Math.floor(img.width / cols);
  const fh = Math.floor(img.height / rows);
  const frames = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const canvas = document.createElement("canvas");
      canvas.width = fw;
      canvas.height = fh;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, c * fw, r * fh, fw, fh, 0, 0, fw, fh);
      removeBackground(ctx, fw, fh);
      frames.push(canvas);
    }
  }
  return frames;
}

function preloadIntroImage() {
  const fill = document.getElementById("loading-bar-fill");
  const runnerCanvas = document.getElementById("loading-runner");
  let done = false;
  let spriteReady = false;
  let mapReady = false;

  const finish = () => {
    if (done) return;
    done = true;
    if (fill) fill.style.width = "100%";
    if (runnerCanvas && runnerFrames.length) {
      const ctx = runnerCanvas.getContext("2d");
      ctx.clearRect(0, 0, runnerCanvas.width, runnerCanvas.height);
      const f = runnerFrames[runnerFrames.length - 1];
      const scale = Math.min(runnerCanvas.width / f.width, runnerCanvas.height / f.height);
      const dw = f.width * scale, dh = f.height * scale;
      ctx.drawImage(f, (runnerCanvas.width - dw) / 2, (runnerCanvas.height - dh) / 2, dw, dh);
    }
    setTimeout(() => {
      hideLoadingScreen();
      showIntro();
    }, 400);
  };

  const tryFinish = () => {
    if (done) return;
    if (!spriteReady || !mapReady) return;
    finish();
  };

  let runnerFrameIdx = 0;
  const animTimer = setInterval(() => {
    if (done) { clearInterval(animTimer); return; }
    if (runnerFrames.length && runnerCanvas) {
      runnerFrameIdx = (runnerFrameIdx + 1) % runnerFrames.length;
      const ctx = runnerCanvas.getContext("2d");
      ctx.clearRect(0, 0, runnerCanvas.width, runnerCanvas.height);
      const f = runnerFrames[runnerFrameIdx];
      const scale = Math.min(runnerCanvas.width / f.width, runnerCanvas.height / f.height);
      const dw = f.width * scale, dh = f.height * scale;
      ctx.drawImage(f, (runnerCanvas.width - dw) / 2, (runnerCanvas.height - dh) / 2, dw, dh);
    } else if (runnerCanvas) {
      const ctx = runnerCanvas.getContext("2d");
      ctx.clearRect(0, 0, runnerCanvas.width, runnerCanvas.height);
      ctx.fillStyle = "rgba(106, 69, 224, 0.6)";
      ctx.fillRect(4, 4, runnerCanvas.width - 8, runnerCanvas.height - 8);
    }
    if (runnerCanvas) {
      const wrap = document.querySelector(".loading-runner-wrap");
      const wrapWidth = (wrap && wrap.offsetWidth) || 360;
      const runnerWidth = runnerCanvas.offsetWidth || 96;
      let pct = fill ? parseFloat(fill.style.width) || 0 : 0;
      runnerCanvas.style.left = ((wrapWidth - runnerWidth) * (pct / 100)) + "px";
    }
  }, 100);

  let pct = 0;
  const barTimer = setInterval(() => {
    if (done) { clearInterval(barTimer); return; }
    pct = Math.min(90, pct + Math.random() * 4 + 2);
    if (fill) fill.style.width = pct + "%";
  }, 150);

  const spriteImg = new Image();
  spriteImg.onload = () => {
    try {
      runnerFrames = processSpriteSheet(spriteImg);
    } catch (e) {
      runnerFrames = [];
    }
    spriteReady = true;
    tryFinish();
  };
  spriteImg.onerror = () => {
    spriteReady = true;
    tryFinish();
  };
  spriteImg.src = "lycan-sprite.png";

  const img = new Image();
  img.onload = () => {
    introBgUrl = img.src;
    mapReady = true;
    tryFinish();
  };
  img.onerror = () => {
    mapReady = true;
    tryFinish();
  };
  img.src = "luxeria-map.png";

  setTimeout(() => { clearInterval(barTimer); clearInterval(animTimer); mapReady = true; spriteReady = true; finish(); }, 15000);
}

function hideLoadingScreen() {
  const ls = document.getElementById("loading-screen");
  if (!ls) return;
  ls.classList.add("hidden");
  setTimeout(() => { ls.classList.add("gone"); ls.style.display = "none"; }, 2000);
}

function showIntro() {
  const intro = document.getElementById("intro-screen");
  if (!intro || introPlayed) return;
  introPlayed = true;
  const bg = intro.querySelector(".intro-bg");
  if (bg) {
    bg.style.backgroundImage = 'url("' + (introBgUrl || "luxeria-map.png") + '")';
    bg.style.backgroundSize = "cover";
    bg.style.backgroundPosition = "center";
  }
  intro.classList.remove("hidden", "zoom-out", "zoom-in", "fade");
  intro.style.display = "flex";
}

function playIntro() {
  const intro = document.getElementById("intro-screen");
  const btn = document.getElementById("intro-play");
  if (!intro || intro.dataset.playing === "1") return;
  intro.dataset.playing = "1";
  if (btn) btn.style.pointerEvents = "none";
  intro.classList.add("zoom-out");
  setTimeout(() => {
    intro.classList.remove("zoom-out");
    intro.classList.add("zoom-in");
  }, 450);
  setTimeout(() => {
    intro.classList.add("fade");
  }, 1700);
  setTimeout(() => {
    intro.style.display = "none";
    intro.classList.remove("zoom-out", "zoom-in", "fade");
    delete intro.dataset.playing;
    if (typeof showHome === "function") showHome();
  }, 2400);
}

document.addEventListener("DOMContentLoaded", () => {
  const btn = document.getElementById("intro-play");
  if (btn) btn.addEventListener("click", playIntro);
  preloadIntroImage();
});
if (document.readyState !== "loading") {
  const btn = document.getElementById("intro-play");
  if (btn) btn.addEventListener("click", playIntro);
  preloadIntroImage();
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
  renderHomeStats();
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
  const s = loadGameStats();
  const g = s.lastGame || s;
  const el = (id) => document.getElementById(id);
  if (el("stat-attacks")) el("stat-attacks").textContent = g.attacks || 0;
  if (el("stat-heals")) el("stat-heals").textContent = g.heals || 0;
  if (el("stat-abilities")) el("stat-abilities").textContent = g.abilities || 0;
  if (el("stat-turns")) el("stat-turns").textContent = g.turns || 0;
  if (el("stat-winner")) {
    const w = s.lastWinner || g.winner;
    el("stat-winner").textContent = TEAMS.includes(w) ? `Équipe ${w}` : w === "draw" ? "Match nul" : "-";
  }
  if (el("stat-most")) {
    const counts = g.championCounts || {};
    let best = null, bestN = 0;
    for (const id in counts) {
      if (counts[id] > bestN) { bestN = counts[id]; best = id; }
    }
    let name = "-";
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
      if (topTeam) name += ` · Équipe ${topTeam}`;
    }
    el("stat-most").textContent = name;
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
  let version = "v1x", difficulty = "expert", mode = "droitier";
  try {
    version = localStorage.getItem("luxeriaVersion") || "v1x";
    difficulty = localStorage.getItem("luxeriaDifficulty") || "expert";
    mode = localStorage.getItem("luxeriaMode") || "droitier";
  } catch (e) {}
  document.querySelectorAll("[data-version]").forEach((b) => {
    b.classList.toggle("active", b.getAttribute("data-version") === version);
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

/* Mode de jeu affiché sur le menu 1 : local, IA ou en ligne. */
var GAME_MODES = [
  { id: "local", icon: "👥", label: "Local" },
  { id: "ai", icon: "🤖", label: "IA" },
  { id: "online", icon: "📶", label: "En ligne" }
];
var selectedGameMode = "local";
function refreshGameMode() {
  const mode = GAME_MODES.find((m) => m.id === selectedGameMode) || GAME_MODES[0];
  const icon = document.getElementById("mode-select-icon");
  const label = document.getElementById("mode-select-label");
  if (icon) icon.textContent = mode.icon;
  if (label) label.textContent = mode.label;
  const btn = document.getElementById("home-mode-select");
  if (btn) btn.title = "Mode de jeu : " + mode.label + " (cliquer pour changer)";
}
function cycleGameMode() {
  const i = GAME_MODES.findIndex((m) => m.id === selectedGameMode);
  selectedGameMode = GAME_MODES[(i + 1) % GAME_MODES.length].id;
  try { localStorage.setItem("luxeriaGameMode", selectedGameMode); } catch (e) {}
  refreshGameMode();
}

/* Navigation entre les 3 menus */
var currentMenu = 1;
function setHomeMenu(idx) {
  const next = Math.max(0, Math.min(2, idx));
  if (next !== 2) closeChampionDetail();
  currentMenu = next;
  const center = document.getElementById("home-center");
  const left = document.getElementById("panel-terrains");
  const right = document.getElementById("panel-champions");
  const stats = document.getElementById("home-stats");
  const detailSpace = document.getElementById("home-detail-space");
  if (center) center.classList.toggle("hidden", next !== 1);
  if (left) left.classList.toggle("active", next === 0);
  if (right) right.classList.toggle("active", next === 2);
  if (stats) stats.classList.toggle("hidden", next !== 1);
  const prevBtn = document.getElementById("menu-prev");
  const nextBtn = document.getElementById("menu-next");
  if (prevBtn) prevBtn.classList.toggle("hidden", next === 0);
  if (nextBtn) nextBtn.classList.toggle("hidden", next === 2);
  if (detailSpace && next === 1) {
    detailSpace.classList.remove("open");
    const tp = document.getElementById("terrain-preview");
    if (tp) tp.style.display = "none";
  }
  document.querySelectorAll(".menu-dot").forEach((d) => {
    d.classList.toggle("active", parseInt(d.getAttribute("data-menu"), 10) === next);
  });
}
function switchMenu(dir) { setHomeMenu(currentMenu + dir); }

/* Aperçu d'un terrain dans l'espace libre de gauche (murs, cases spéciales, quadrillage) */
function showTerrainPreview(key) {
  const m = GAME.maps[key];
  const host = document.getElementById("terrain-preview");
  const space = document.getElementById("home-detail-space");
  const detail = document.getElementById("champion-detail");
  if (!m || !host || !space) return;
  if (detail) detail.style.display = "none";
  host.innerHTML = "";
  const head = document.createElement("div");
  head.className = "terrain-preview-head";
  const title = document.createElement("h3");
  title.className = "terrain-preview-title";
  title.textContent = m.name || key;
  head.appendChild(title);
  /* Accès direct à l'éditeur depuis le menu des terrains : on peut ainsi
     modifier un terrain sans devoir lancer une partie. */
  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className = "terrain-edit-btn";
  editBtn.textContent = "✎ Modifier";
  editBtn.title = "Ouvrir ce terrain dans l'éditeur";
  editBtn.addEventListener("click", () => enterEditorForMap(key));
  head.appendChild(editBtn);
  const exportBtn = document.createElement("button");
  exportBtn.type = "button";
  exportBtn.className = "terrain-edit-btn terrain-export-btn";
  exportBtn.textContent = "⤓ Exporter JSON";
  exportBtn.title = "Copier le JSON de ce terrain pour l'envoyer ou le réimporter";
  exportBtn.addEventListener("click", () => exportMapJson(key, exportBtn));
  head.appendChild(exportBtn);
  host.appendChild(head);

  const board = document.createElement("div");
  board.className = "terrain-map-board";
  /* L'arène 15x15 est carrée : son aperçu ne doit pas être étiré comme les
     terrains 15x10. */
  if (m.cols === m.rows) board.classList.add("terrain-square");
  /* Rotation d'un quart de tour : la zone A (x faible) passe en bas, la B en haut. */
  const viewCols = m.rows;
  const viewRows = m.cols;
  board.style.gridTemplateColumns = "repeat(" + viewCols + ", 1fr)";
  board.style.gridTemplateRows = "repeat(" + viewRows + ", 1fr)";
  const toView = (x, y) => [y, viewRows - 1 - x];
  const viewEdges = new Set();
  (m.edgesWalls || []).forEach((edge) => {
    const ends = String(edge).split("-");
    if (ends.length !== 2) return;
    const a = ends[0].split(",").map(Number);
    const b = ends[1].split(",").map(Number);
    const va = toView(a[0], a[1]);
    const vb = toView(b[0], b[1]);
    viewEdges.add(va[0] + "," + va[1] + "-" + vb[0] + "," + vb[1]);
  });
  const hasView = (list, vx, vy) => (list || []).some((p) => {
    const v = toView(p[0], p[1]);
    return v[0] === vx && v[1] === vy;
  });
  const walled = (x1, y1, x2, y2) =>
    viewEdges.has(x1 + "," + y1 + "-" + x2 + "," + y2) ||
    viewEdges.has(x2 + "," + y2 + "-" + x1 + "," + y1);

  for (let vy = 0; vy < viewRows; vy++) {
    for (let vx = 0; vx < viewCols; vx++) {
      const x = viewRows - 1 - vy;
      const y = vx;
      const c = document.createElement("div");
      c.className = "cell";
      const tile = m.tiles && m.tiles[y] ? m.tiles[y][x] : 0;
      if (tile === 1) {
        c.classList.add("wall");
      } else {
        if (hasView((m.startZones || {}).A, vx, vy)) c.classList.add("spawn-a");
        if (hasView((m.startZones || {}).B, vx, vy)) c.classList.add("spawn-b");
        if (hasView((m.startZones || {}).C, vx, vy)) c.classList.add("spawn-c");
        if (hasView((m.startZones || {}).D, vx, vy)) c.classList.add("spawn-d");
        if (hasView(m.fireCells, vx, vy)) {
          const f = document.createElement("div");
          f.className = "fire";
          c.appendChild(f);
        } else if (hasView(m.healCells, vx, vy)) {
          const h = document.createElement("div");
          h.className = "special-heal";
          h.textContent = "✚";
          c.appendChild(h);
        } else if (hasView(m.speedCells, vx, vy)) {
          const s = document.createElement("div");
          s.className = "special-speed";
          s.textContent = "⚡";
          c.appendChild(s);
        } else if (hasView(m.voidCells, vx, vy)) {
          const v = document.createElement("div");
          v.className = "special-void";
          c.appendChild(v);
        }
      }
      if (walled(vx, vy, vx, vy - 1)) {
        const b = document.createElement("div");
        b.className = "ewall ewall-h";
        c.appendChild(b);
      }
      if (walled(vx, vy, vx - 1, vy)) {
        const b = document.createElement("div");
        b.className = "ewall ewall-v";
        c.appendChild(b);
      }
      board.appendChild(c);
    }
  }
  host.appendChild(board);
  host.style.display = "flex";
  space.classList.add("open");
}

/* Cartes des terrains et des champions */
function renderHomeCards() {
  const tc = document.getElementById("home-terrain-cards");
  if (tc) {
    tc.innerHTML = "";
    Object.keys(GAME.maps).forEach((key) => {
      const m = GAME.maps[key];
      const b = document.createElement("button");
      b.className = "terrain-card";
      b.innerHTML = "<strong>" + (m.name || key) + "</strong><small>" + (m.cols || "?") + "x" + (m.rows || "?") + "</small>";
      b.addEventListener("click", () => showTerrainPreview(key));
      tc.appendChild(b);
    });
  }
  const cg = document.getElementById("home-champion-grid");
  if (cg) {
    cg.innerHTML = "";
    /* Champions regroupés par classe : une classe = une ligne. */
    const byRole = {};
    (GAME.characters || []).forEach((c) => {
      const role = c.role || "autre";
      (byRole[role] = byRole[role] || []).push(c);
    });
    const roles = CLASS_ORDER.concat(
      Object.keys(byRole).filter((r) => CLASS_ORDER.indexOf(r) === -1)
    );
    roles.forEach((role) => {
      const list = byRole[role];
      if (!list || !list.length) return;
      const row = document.createElement("div");
      row.className = "champion-class";
      row.setAttribute("data-class", role);

      const title = document.createElement("div");
      title.className = "champion-class-title";
      title.textContent = roleLabel(role);
      row.appendChild(title);

      const cards = document.createElement("div");
      cards.className = "champion-class-cards";
      list.forEach((c) => {
        const b = document.createElement("button");
        b.className = "champion-card";
        b.innerHTML = "<strong>" + (c.name || c.id) + "</strong>" +
          (c.number ? "<small>n°" + c.number + "</small>" : "");
        b.addEventListener("click", () => openChampionDetail(c));
        cards.appendChild(b);
      });
      row.appendChild(cards);
      cg.appendChild(row);
    });
  }
}

/* Fiche détaillée d'un champion (format A4) */
var CHAMPION_ROLE_COLORS = {
  colosse: "#3f6fcc",
  expert: "#8a55d6",
  assassin: "#d24b5a",
  ravageur: "#d97b25",
  soutien: "#2e9e72"
};
function escHtml(v) {
  return String(v == null ? "" : v)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function openChampionDetail(c) {
  const detail = document.getElementById("champion-detail");
  const grid = document.getElementById("champion-grid-view");
  const sheet = document.getElementById("a4-sheet");
  if (!detail || !grid || !sheet) return;
  const ability = c.ability || {};
  const passive = c.passive || {};
  const color = CHAMPION_ROLE_COLORS[c.role] || "#6a45e0";
  const stat = (label, value) =>
    '<div class="sheet-stat"><b>' + escHtml(value) + "</b><span>" + escHtml(label) + "</span></div>";
  sheet.style.setProperty("--role-color", color);
  sheet.innerHTML =
    '<div class="sheet-header">' +
      '<div class="sheet-num">FICHE N° ' + escHtml(c.number != null ? c.number : "-") + "</div>" +
      '<div class="sheet-name">' + escHtml(c.name || c.id) + "</div>" +
      '<div class="sheet-role">' + escHtml(c.role || "-") + "</div>" +
    "</div>" +
    '<div class="sheet-stats">' +
      stat("PV", c.hp) + stat("Attaque", c.atk) +
      stat("Mobilité", c.mouvement) + stat("Portée", c.range) +
    "</div>" +
    '<div class="sheet-section"><h4>Capacité spéciale</h4>' +
      "<strong>" + escHtml(ability.name || "—") + "</strong>" +
      "<p>" + escHtml(ability.desc || "Aucune capacité spéciale.") + "</p></div>" +
    '<div class="sheet-section"><h4>Passif</h4>' +
      "<strong>" + escHtml(passive.name || "—") + "</strong>" +
      "<p>" + escHtml(passive.desc || "Aucun passif.") + "</p></div>" +
    '<div class="sheet-foot">LUXERIA · CHAMPION ' + escHtml((c.name || c.id)).toUpperCase() + "</div>";
  const space = document.getElementById("home-detail-space");
  const terrain = document.getElementById("terrain-preview");
  if (terrain) terrain.style.display = "none";
  if (space) space.classList.add("open");
  detail.style.display = "flex";
  fitChampionSheet();
}

/* Réduit progressivement la typographie pour que la fiche tienne sur une seule page. */
function fitChampionSheet() {
  const sheet = document.getElementById("a4-sheet");
  if (!sheet || !sheet.offsetParent) return;
  sheet.style.setProperty("--sheet-font", "");
  let size = 14;
  let guard = 0;
  while (sheet.scrollHeight > sheet.clientHeight + 1 && guard++ < 32 && size > 6) {
    size -= 0.35;
    sheet.style.setProperty("--sheet-font", size + "px");
  }
}
function closeChampionDetail() {
  const detail = document.getElementById("champion-detail");
  const grid = document.getElementById("champion-grid-view");
  const space = document.getElementById("home-detail-space");
  if (detail) detail.style.display = "none";
  if (grid) grid.style.display = "flex";
  if (space) space.classList.remove("open");
}

/* Initialisation du menu */
function initHomeMenu() {
  const bound = document.getElementById("home-layout");
  if (!bound || bound.dataset.bound === "1") return;
  bound.dataset.bound = "1";

  renderHomeStats();
  renderHomeCards();
  try {
    if (localStorage.getItem("luxeriaMode") === "gaucher") setHomeMode(true);
  } catch (e) {}

  setHomeMenu(1);
  document.querySelectorAll(".menu-dot").forEach((d) => {
    d.addEventListener("click", () => setHomeMenu(parseInt(d.getAttribute("data-menu"), 10)));
  });
  const prev = document.getElementById("menu-prev");
  const next = document.getElementById("menu-next");
  if (prev) prev.addEventListener("click", () => switchMenu(-1));
  if (next) next.addEventListener("click", () => switchMenu(1));
  const backDetail = document.getElementById("champion-detail-back");
  if (backDetail) backDetail.addEventListener("click", closeChampionDetail);

  const modeToggle = document.getElementById("home-mode-toggle");
  const modeMenu = document.getElementById("home-mode-menu");
  if (modeToggle && modeMenu) {
    modeToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      modeMenu.style.display = (modeMenu.style.display === "none") ? "flex" : "none";
    });
    document.addEventListener("click", (e) => {
      if (!modeMenu.contains(e.target) && e.target !== modeToggle) modeMenu.style.display = "none";
    });
  }
  const dm = document.getElementById("mode-droitier");
  const gm = document.getElementById("mode-gaucher");
  if (dm) dm.addEventListener("click", () => setHomeMode(false));
  if (gm) gm.addEventListener("click", () => setHomeMode(true));
  const mode3d = document.getElementById("home-mode-3d");
  if (mode3d) mode3d.addEventListener("click", () => {
    if (modeMenu) modeMenu.style.display = "none";
    if (window.__luxhome && typeof window.__luxhome.open === "function") window.__luxhome.open();
  });

  /* Menu Style de jeu */
  const settingsScreen = document.getElementById("game-settings-screen");
  const settingsOpen = document.getElementById("game-settings-open");
  const settingsBack = document.getElementById("game-settings-back");
  if (settingsOpen) settingsOpen.addEventListener("click", () => {
    if (modeMenu) modeMenu.style.display = "none";
    refreshGameSettings();
    if (settingsScreen) settingsScreen.classList.add("open");
  });
  if (settingsBack) settingsBack.addEventListener("click", () => {
    if (settingsScreen) settingsScreen.classList.remove("open");
  });

  /* Changer de version demande confirmation puis recharge le jeu. */
  const versionConfirm = document.getElementById("version-confirm");
  const versionCancel = document.getElementById("version-confirm-cancel");
  const versionOk = document.getElementById("version-confirm-ok");
  let pendingVersion = null;
  document.querySelectorAll("[data-version]").forEach((btn) => {
    btn.addEventListener("click", () => {
      pendingVersion = btn.getAttribute("data-version");
      if (versionConfirm) versionConfirm.style.display = "flex";
    });
  });
  if (versionCancel) versionCancel.addEventListener("click", () => {
    pendingVersion = null;
    if (versionConfirm) versionConfirm.style.display = "none";
  });
  if (versionOk) versionOk.addEventListener("click", () => {
    if (!pendingVersion) return;
    try {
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
  window.addEventListener("resize", () => {
    const detail = document.getElementById("champion-detail");
    if (detail && detail.style.display === "flex") fitChampionSheet();
  });

  /* Sélecteur de mode intégré à la page (local / IA / en ligne). */
  try {
    const savedMode = localStorage.getItem("luxeriaGameMode");
    if (GAME_MODES.some((m) => m.id === savedMode)) selectedGameMode = savedMode;
  } catch (e) {}
  refreshGameMode();
  const modeSelect = document.getElementById("home-mode-select");
  if (modeSelect) modeSelect.addEventListener("click", (e) => {
    e.stopPropagation();
    cycleGameMode();
  });

  /* JOUER ne configure plus que la composition et le terrain du mode choisi. */
  const playMain = document.getElementById("home-play-main");
  if (playMain) playMain.addEventListener("click", (e) => {
    e.stopPropagation();
    hideHome();
    if (selectedGameMode === "ai") aiOpenMode();
    else if (selectedGameMode === "online") openOnlineLobby();
    else openPlayMode();
  });
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initHomeMenu);
  } else {
    initHomeMenu();
  }
}
