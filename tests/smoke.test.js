"use strict";

/*
 * Tests sans dépendance d'exécution externe.
 *
 * Ils protègent les contrats structurels les plus faciles à casser dans ce
 * projet navigateur monolithique : ordre de chargement, catalogue de jeu,
 * cartes officielles, ressources 3D et configuration de lancement.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const file = (name) => path.join(ROOT, name);

test("les sources JavaScript principales sont syntaxiquement valides", () => {
  ["data.js", "maps.js", "app.js", "anim3d.js", "heroes3d.js", "board3d.js", "camera3d.js", "play3d.js", "game3d.js", "hud3d.js", "menu3d.js", "worlds.js", "showcase.js", "terrains.js", "menufx.js", "draft.js", "decks.js", "versus.js", "victory.js", "tuto.js", "story.js", "phone.js", "device.js", "server.js"].forEach((source) => {
    const result = spawnSync(process.execPath, ["--check", file(source)], { encoding: "utf8" });
    assert.equal(result.status, 0, `${source} ne passe pas node --check:\n${result.stderr}`);
  });
});

test("le catalogue et les cartes officielles conservent leurs contrats", () => {
  const context = vm.createContext({ console, Set, Array, Object, Math });
  vm.runInContext(read("data.js"), context, { filename: "data.js" });
  vm.runInContext(read("maps.js"), context, { filename: "maps.js" });
  vm.runInContext("this.__gameForTest = GAME;", context);
  const game = context.__gameForTest;

  assert.equal(game.characters.length, 20, "Le roster V1.X doit contenir 20 champions.");
  assert.equal(new Set(game.characters.map((champion) => champion.id)).size, 20, "Chaque champion doit avoir un id unique.");
  ["assassin", "colosse", "expert", "ravageur", "soutien"].forEach((role) => {
    assert.ok(game.characters.some((champion) => champion.role === role), `Classe absente : ${role}`);
  });
  ["map1", "map2", "map4"].forEach((mapId) => {
    assert.ok(game.maps[mapId], `Carte officielle absente : ${mapId}`);
  });
  assert.equal(game.maps.map4.cols, 15);
  assert.equal(game.maps.map4.rows, 15);
  ["A", "B", "C", "D"].forEach((team) => {
    assert.equal(game.maps.map4.startZones[team].length, 15, `La zone ${team} de l'arène doit faire 5×3.`);
  });
});

test("le point d'entrée conserve l'ordre de chargement et les interfaces critiques", () => {
  const html = read("index.html");
  const position = (needle) => html.indexOf(needle);
  const scripts = ["data.js", "maps.js", "app.js", "anim3d.js", "heroes3d.js", "board3d.js", "camera3d.js", "play3d.js", "game3d.js", "hud3d.js", "menu3d.js", "worlds.js", "showcase.js", "terrains.js", "menufx.js", "draft.js", "decks.js", "versus.js", "victory.js", "tuto.js", "story.js", "phone.js"];
  scripts.forEach((script) => assert.ok(position(script) >= 0, `Script manquant : ${script}`));
  for (let index = 1; index < scripts.length; index += 1) {
    assert.ok(position(scripts[index - 1]) < position(scripts[index]), "Ordre des scripts modifié : la logique dépend de cet ordre.");
  }
  [
    "home-play-main",
    "tab-board",
    "board3d-canvas",
    "hud",
    "tab-library",
    "tab-maps",
    "online-dialog",
    "starter-dialog",
    "versus-dialog",
    "win-overlay",
    "win-rematch",
    "win-close"
  ].forEach((id) => assert.ok(html.includes(`id=\"${id}\"`), `Élément UI critique manquant : #${id}`));

  /* le versus : une figurine à la couleur de l'équipe pour chaque héros peint, un départ par app.js */
  const versus = read("versus.js"), figures = JSON.parse(versus.match(/var FIGURES = (\[.*?\]);/)[1]);
  assert.deepEqual(figures, JSON.parse(read("draft.js").match(/var FACES = (\[.*?\]);/)[1]));
  figures.forEach((id) => ["or", "violet"].forEach((skin) => assert.ok(fs.existsSync(file(`figurines/${id}-${skin}.webp`)), `Figurine absente : ${id} ${skin}`)));
  /* champions filmés : tous ceux de la V0.1, dans chaque couleur d'équipe, en images vraiment animées et légères */
  const filmed = JSON.parse(versus.match(/var FILMED = (\[.*?\]);/)[1]);
  assert.deepEqual(filmed.slice().sort(), JSON.parse(read("app.js").match(/VERSION_V01_CHAMPIONS = (\[.*?\]);/)[1]).sort());
  filmed.forEach((id) => ["", "-or", "-violet"].forEach((skin) => ["repos", "joie"].forEach((move) => {
    const image = fs.readFileSync(file(`figurines/${id}${skin}-${move}.webp`));
    assert.ok(image.includes("ANMF") && image.length < 700000, `Boucle invalide ou trop lourde : ${id}${skin}-${move}`);
  })));
  assert.equal((read("app.js").match(/^ +startGame\(\);$/gm) || []).length, 0, "Une partie locale commence toujours par presentMatch().");
});

test("il ne reste qu'un plateau, et chaque bouton de l'interface est relié", () => {
  const html = read("index.html"), hud = read("hud3d.js"), app = read("app.js");
  assert.ok(!html.includes("tab-board3d") && !html.includes('data-tab="board3d"'), "Un seul onglet Plateau : la vue 2D n'existe plus.");
  const known = new Set([...hud.matchAll(/^    (\w+): (?:function|ability)/gm)].map((m) => m[1]));
  const used = [...(html + hud).matchAll(/data-act="(\w+)"/g)].map((m) => m[1]);
  assert.ok(used.length > 10);
  used.forEach((act) => assert.ok(known.has(act), `Bouton sans effet : data-act="${act}"`));
  /* Identifiants lus par app.js au démarrage : leur absence arrêterait le jeu. */
  const ids = [...app.matchAll(/document\.getElementById\("([\w-]+)"\)\.(?:addEventListener|classList|disabled|textContent)/g)].map((m) => m[1]);
  ids.forEach((id) => assert.ok(html.includes(`id="${id}"`), `Élément attendu par app.js : #${id}`));
  /* Chaque champion a son icône de capacité. */
  const context = vm.createContext({ console, Set, Array, Object, Math });
  vm.runInContext(read("data.js") + ";this.__ids = GAME.characters.map((c) => c.id);", context);
  context.__ids.forEach((id) => assert.match(hud, new RegExp(`^    ${id}: "M`, "m"), `Icône manquante : ${id}`));
});

test("la vitrine des champions a sa fiche, ses figurines et ses mondes", () => {
  const html = read("index.html"), show = read("showcase.js"), worlds = read("worlds.js");
  ["name", "role", "hp", "atk", "mvt", "range", "ability"].forEach((k) => ["hero", "champ"].forEach((p) => {
    assert.ok(html.includes(`id="${p}-${k}"`), `Élément absent : #${p}-${k}`);
  }));
  [...show.matchAll(/\bel\("([a-z-]+)"\)/g)].forEach((m) => assert.ok(html.includes(`id="${m[1]}"`), `Élément absent : #${m[1]}`));
  /* chaque héros animé a ses figurines, sa lumière, son monde et ses particules */
  const ids = [...read("heroes3d.js").matchAll(/LuxAnim\.define\("([a-z0-9]+)"/g)].map((m) => m[1]);
  assert.ok(ids.length >= 10);
  const faces = (source) => read(source).match(/var FACES = (\[.*?\]);/)[1].replace(/ /g, "");
  assert.equal(faces("showcase.js"), faces("draft.js"), "Les visages doivent suivre l'ordre de portraits*.png.");
  const colors = JSON.parse(read("menu3d.js").match(/var COLORS = (\[[^\]]*\])/)[1]);
  ids.forEach((id) => {
    colors.forEach((skin) => {
      const image = fs.readFileSync(file(`figurines/${id}${skin && "-" + skin}.webp`));
      assert.equal(image.toString("latin1", 8, 12), "WEBP");
      assert.ok(image.length < 60000, `Figurine trop lourde : ${id} ${skin}`);
    });
    assert.match(worlds, new RegExp(`\\n  ${id}\\(x, W, H, r\\)`), `Monde absent : ${id}`);
    assert.equal((worlds.match(new RegExp(`\\b${id}: ?["\\[]`, "g")) || []).length, 2, `Lumière ou particules absentes : ${id}`);
  });
  assert.ok(show.includes("prefers-reduced-motion") && read("app.js").includes("LuxShowcase.enter()"));
});

test("sur téléphone, la fiche et le deck partagent la même place", () => {
  const html = read("index.html"), phone = "@media (max-height: 520px) and (min-aspect-ratio: 5/4), (max-aspect-ratio: 5/4) and (max-width: 600px) {";
  ["sheet", "deck"].forEach((side) => assert.ok(html.includes(`data-side="${side}"`), `Onglet absent : ${side}`));
  ["showcase.css", "decks.css"].forEach((css) => {
    const block = read(css).split(phone)[1];
    assert.ok(block && block.includes("grid-area: panel"), `Réglage téléphone absent : ${css}`);
  });
  assert.ok(read("decks.js").includes('LuxShowcase.side("deck")'));
});

test("les versions de couleur du menu existent dans la matière des héros", () => {
  const anim = read("anim3d.js");
  const offered = JSON.parse(read("menu3d.js").match(/var COLORS = (\[[^\]]*\])/)[1]);
  assert.match(read("index.html"), /id="champ-colors"/);
  assert.deepEqual(offered, ["", "or", "magenta"]);
  offered.filter(Boolean).forEach((skin) => assert.match(anim, new RegExp(`\\n    ${skin}: \\{`)));
});

test("les couleurs d'équipe sont identiques dans le moteur, la 3D et l'interface", () => {
  const app = read("app.js"), view = read("game3d.js"), css = read("style.css"), hud = read("hud3d.js");
  ["A", "B", "C", "D"].forEach((team) => {
    const color = app.match(new RegExp(`\\b${team}: "#([0-9a-f]{6})"`))[1];
    assert.ok(view.includes(`team${team}: 0x${color}`), `Couleur 3D différente pour l'équipe ${team}`);
    assert.ok(hud.includes(`${team}: "#${color}"`), `Couleur d'interface différente pour l'équipe ${team}`);
    const last = [...css.matchAll(new RegExp(`--team-${team.toLowerCase()}: #([0-9a-f]{6})`, "g"))].pop()[1];
    assert.equal(last, color, `Couleur CSS différente pour l'équipe ${team}`);
  });
});

test("chaque photo de profil déclarée existe et peut être choisie", () => {
  const html = read("index.html");
  const list = read("app.js").match(/PROFILE_AVATARS = (\[[^\]]+\])/);
  assert.ok(list, "Liste PROFILE_AVATARS introuvable.");
  const serverList = read("server/rooms.js").match(/PROFILE_AVATARS = (\[[^\]]+\])/);
  assert.equal(serverList && serverList[1], list[1], "Le serveur et le jeu doivent accepter les mêmes photos.");
  JSON.parse(list[1]).forEach((id) => {
    assert.ok(html.includes(`<symbol id="avatar-${id}"`), `Dessin manquant : ${id}`);
    assert.ok(html.includes(`name="avatar" value="${id}"`), `Choix manquant : ${id}`);
  });
});

test("les ressources 3D référencées sont présentes et la configuration serveur est cohérente", () => {
  const modelFiles = [
    "abyss-tripo.glb", "ad-tripo.glb", "braut-tripo.glb", "cazou-tripo.glb", "jay-tripo.glb",
    "koga-tripo.glb", "prince-tripo.glb", "scrab-tripo.glb", "vini-tripo.glb", "xixz-tripo.glb"
  ];
  modelFiles.forEach((model) => {
    const modelPath = path.join(ROOT, "models", model);
    assert.ok(fs.existsSync(modelPath), `Modèle 3D manquant : models/${model}`);
    assert.ok(fs.statSync(modelPath).size > 1024, `Modèle 3D vide ou incomplet : models/${model}`);
  });

  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.engines.node, ">=18");
  assert.equal(pkg.scripts.start, "node server.js");
  assert.ok(pkg.scripts.test, "La commande npm test doit être définie.");
  assert.equal(pkg.dependencies.ws, "^8.18.0");

  const render = read("render.yaml");
  assert.match(render, /buildCommand:\s*npm install/);
  assert.match(render, /startCommand:\s*npm start/);
  assert.match(read("server.js"), /WebSocketServer/);
  assert.match(read("server/static.js"), /\.glb.*model\/gltf-binary/);
  assert.match(read(".gitignore"), /\.env/);
});

test("chaque héros animé possède son modèle et toutes ses animations", () => {
  const defs = {};
  const context = vm.createContext({ window: {}, Math, Object });
  vm.runInContext(read("anim3d.js"), context, { filename: "anim3d.js" });
  const define = context.window.LuxAnim.define;
  context.window.LuxAnim.define = (id, def) => { defs[id] = def; define(id, def); };
  context.LuxAnim = context.window.LuxAnim;
  vm.runInContext(read("heroes3d.js"), context, { filename: "heroes3d.js" });
  assert.ok(Object.keys(defs).includes("braut"), "BRAUT est le héros animé de référence.");
  Object.entries(defs).forEach(([id, def]) => {
    ["idle", "walk", "run", "attack", "special", "hit", "victory", "defeat"].forEach((clip) => {
      assert.ok(def.clips[clip], `${id} : animation absente : ${clip}`);
    });
    assert.equal(typeof def.attack, "function", `${id} : chorégraphie d'attaque absente.`);
    assert.equal(typeof def.special, "function", `${id} : chorégraphie de capacité absente.`);
    assert.ok(fs.existsSync(file(`models/${id}-rig.glb`)), `${id} : modèle articulé absent.`);
  });
  [...read("game3d.js").matchAll(/"([a-z]+-(?:rig|light)\.glb)"/g)].forEach(([, glb]) => {
    assert.ok(fs.statSync(file(`models/${glb}`)).size < 1.5e6, `${glb} : modèle absent ou trop lourd.`);
  });
});

test("chaque équipe possède ses propres listes (réserve, deck, titulaires)", () => {
  const source = read("app.js").match(/function teamMap\(value\) \{[\s\S]*?\n\}/);
  assert.ok(source, "teamMap est introuvable dans app.js.");
  const teamMap = new Function("TEAMS", source[0] + "; return teamMap;")(["A", "B", "C", "D"]);
  const reserve = teamMap([]);
  reserve.A.push("ark");
  assert.deepEqual([reserve.A, reserve.B, reserve.C, reserve.D], [["ark"], [], [], []]);
});

test("le personnage du chargement est léger et affiché dès l'ouverture", () => {
  assert.match(read("index.html"), /rel="preload" as="image" href="loading-runner\.png"/);
  assert.match(read("style.css"), /url\("loading-runner\.png"\)/);
  assert.ok(fs.statSync(file("loading-runner.png")).size < 1e5, "loading-runner.png doit rester sous 100 Ko.");
});

test("le décor animé du menu a ses deux emplacements", () => {
  const html = read("index.html"), fx = read("menufx.js");
  ["menu-fx", "settings-fx"].forEach((id) => {
    assert.ok(html.includes(`id="${id}"`) && fx.includes(`"${id}"`), `Emplacement absent : #${id}`);
  });
  assert.ok(fx.includes("prefers-reduced-motion"));
});

test("les images citées par les styles existent", () => {
  const sheets = fs.readdirSync(ROOT).filter((f) => f.endsWith(".css"));
  sheets.forEach((sheet) => [...read(sheet).matchAll(/url\("([\w./-]+)(?:\?[^"]*)?"\)/g)].forEach((m) => assert.ok(fs.existsSync(file(m[1])), `${sheet} : ${m[1]} absent`)));
});

test("l'écran de draft a ses éléments, ses portraits et suit la règle d'app.js", () => {
  const html = read("index.html"), draft = read("draft.js"), app = read("app.js");
  [...draft.matchAll(/\bel\("(draft-[a-z]+)"\)/g)].forEach((m) => assert.ok(html.includes(`id="${m[1]}"`), `Élément absent : #${m[1]}`));
  assert.ok(app.includes("window.LuxDraft.render()") && app.includes("function draftStatus("));
  assert.ok(!/state\.decks\[[^\]]+\]\.(push|pop|splice)/.test(draft), "draft.js ne doit jamais modifier une équipe.");
  const faces = JSON.parse(draft.match(/var FACES = (\[.*?\]);/)[1]);
  ["", "-or", "-violet"].forEach((skin) => {
    const png = fs.readFileSync(path.join(ROOT, `portraits${skin}.png`));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [192 * faces.length, 192]);
  });
});

test("la fenêtre des titulaires identifie les champions par leur id", () => {
  const html = read("index.html"), app = read("app.js");
  ["starter-quit", "starter-content", "starter-confirm", "starter-fx"].forEach((id) => assert.ok(html.includes(`id="${id}"`), `Élément absent : #${id}`));
  assert.ok(app.includes("chip.dataset.id = id") && !app.includes('textContent.split(" (")'));
});

test("mes decks : une équipe valable par mode, une seule classe, trois titulaires", () => {
  const html = read("index.html"), decks = read("decks.js");
  [...decks.matchAll(/\bel\("(decks-[a-z]+)"\)/g)].forEach((m) => assert.ok(html.includes(`id="${m[1]}"`), `Élément absent : #${m[1]}`));
  assert.ok(!/localStorage|state\./.test(decks), "decks.js affiche ; app.js décide.");
  const { createEngine } = require("../server/engine");
  const game = createEngine({ mode: "rampage", version: "v1x", turnSeconds: 30, send() {} });
  const run = (code) => JSON.parse(vm.runInContext(`JSON.stringify((() => { ${code} })())`, game.context));
  try {
    const sizes = run(`const out = []; for (let i = 0; i < 60; i++) DECK_MODES.forEach((m) => { clearDeck(m); fillDeck(m); const t = savedDeck(m) || []; out.push(m + t.length + teamRolesUnique(t)); }); return [...new Set(out)].sort();`);
    assert.deepEqual(sizes, ["classic5true", "quad4true", "rampage3true"]);
    const d = run(`clearDeck("classic"); ["jay", "abyss", "moms", "koga", "vini"].forEach((id) => changeDeck("classic", id)); changeDeck("classic", "ad"); toggleDeckStarter("classic", "vini"); return loadDecks().classic;`);
    assert.deepEqual(d, { team: ["ad", "abyss", "koga", "vini"], starters: ["ad", "abyss", "koga"] }, "même classe : remplacée ; jamais plus de 3 titulaires");
    const heroes = [...read("heroes3d.js").matchAll(/LuxAnim\.define\("([a-z0-9]+)"/g)].map((m) => m[1]);
    assert.deepEqual(run("return DECK_CHAMPIONS").sort(), heroes.sort(), "seuls les champions en 3D entrent dans un deck");
    assert.equal(run(`return savedDeck("classic")`), null, "un deck incomplet ne se joue pas");
    assert.deepEqual(run(`localStorage.setItem("luxeriaDecks", '{"rampage":{"team":["jay","ad","inconnu",4]},"quad":7}'); return [loadDecks().rampage.team, loadDecks().quad.team];`), [["jay"], []], "sauvegarde abîmée tolérée");
  } finally { game.dispose(); }
});

test("l'arène à 4 équipes n'est jamais proposée à deux joueurs", () => {
  const app = read("app.js"), context = vm.createContext({ GAME: { maps: {
    map1: { cols: 15, rows: 10 }, map4: { cols: 15, rows: 15, startZones: { A: [], B: [], C: [], D: [] } }
  } } });
  vm.runInContext(app.slice(app.indexOf("function mapDefHasFourZones("), app.indexOf("function currentMode()")), context);
  assert.deepEqual(["classic", "rampage", "quad"].map((m) => [...context.mapIdsForMode(m)]), [["map1"], ["map1"], ["map4"]]);
  /* aucun menu ne liste les terrains sans tenir compte du mode */
  assert.ok(!app.includes("Object.keys(GAME.maps).filter((id) => GAME.maps[id])"));
  const start = app.slice(app.indexOf("function presentMatch("), app.indexOf("function quitVersus()"));
  assert.ok(start.includes("mapIdsForMode(currentMode())"), "dernier contrôle avant chaque partie locale");
});

test("un remplaçant se pose pendant le tour de l'ordinateur", () => {
  const { createEngine } = require("../server/engine");
  const game = createEngine({ mode: "classic", version: "v1x", turnSeconds: 30, send() {} });
  const run = (code) => JSON.parse(vm.runInContext(`JSON.stringify((() => { ${code} })())`, game.context));
  try {
    const out = run(`
      setActiveMap("map1"); setAiTeams(["B"]);
      state = Object.assign(defaultState(), { mode: "classic", phase: "playing", turn: "B" });
      state.objectivePos = { A: { x: 0, y: 0 }, B: { x: 14, y: 9 } };
      state.reserve.A = [{ charId: "braut", hp: 11 }];
      [["A", "jay", 7, 5, true], ["A", "koga", 6, 5], ["B", "braut", 8, 5]].forEach(([player, charId, x, y, dead]) =>
        state.tokens.push({ id: player + charId, player, charId, x, y, hp: dead ? 0 : 5, dead, buffs: {}, cd: 0, poison: 0, stunned: 0 }));
      aiRunning = true;
      const before = canPlaceSpawn();
      pendingSpawn = { mode: "replace", player: "A", reserveIdx: 0, tokenId: "Ajay" };
      const during = canPlaceSpawn(), cell = freeSpawnCells("A")[0];
      cellClick(cell[0], cell[1]);
      return [before, during, pendingSpawn, state.tokens.some((t) => !t.dead && t.player === "A" && t.charId === "braut")];`);
    assert.deepEqual(out, [false, true, null, true]);
  } finally { game.dispose(); }
  /* l'ordinateur attend ce clic : la vue ne doit pas le refuser avec sa propre règle */
  const play = read("play3d.js");
  assert.ok(play.includes("if (canPlaceSpawn()) {") && !/pendingSpawn &&[^\n]*aiBlocksInput/.test(play));
});

test("l'aura de JAY ne soigne que son équipe", () => {
  const { createEngine } = require("../server/engine");
  for (const mode of ["classic", "rampage", "quad"]) for (const side of ["A", "B"]) {
    const game = createEngine({ mode, version: "v1x", turnSeconds: 30, send() {} });
    try {
      const hp = JSON.parse(vm.runInContext(`(() => {
        setActiveMap("${mode === "quad" ? "map4" : "map1"}");
        state = Object.assign(defaultState(), { mode: "${mode}", phase: "playing", turn: "${side}" });
        state.objectivePos = Object.assign(teamMap(null), { A: { x: 0, y: 0 }, B: { x: 14, y: 9 } });
        const foe = "${side}" === "A" ? "B" : "A";
        [["${side}", "jay", 7, 5], ["${side}", "koga", 6, 5], [foe, "braut", 8, 5], [foe, "prince", 5, 4]].forEach(([player, charId, x, y]) =>
          state.tokens.push({ id: player + charId, player, charId, x, y, hp: 3, buffs: {}, cd: 0, poison: 0, stunned: 0 }));
        Object.assign(state.tokens[0], { jayAura: true, jayAuraTurns: 8 });
        for (let i = 0; i < 8; i++) endPlayerTurn();
        return JSON.stringify(state.tokens.map((t) => t.hp));
      })()`, game.context));
      assert.ok(hp[0] > 3 && hp[1] > 3, "JAY et son allié sont soignés");
      assert.deepEqual(hp.slice(2), [3, 3], "aucun adversaire n'est soigné");
    } finally { game.dispose(); }
  }
});

test("noms des équipes : hôte, invités et bots numérotés de 1 à 10", () => {
  const app = read("app.js");
  const cut = (from, to) => app.slice(app.indexOf(from), app.indexOf(to));
  const context = vm.createContext({
    onlineMode: false, onlineRoom: null, storyOn: () => false, PROFILE_AVATARS: ["bleu", "techno", "magie"], teams: ["A", "B", "C", "D"], ai: [],
    activeTeams: () => context.teams, isAiTeam: (p) => context.ai.includes(p), loadProfile: () => ({ name: "Nox", avatar: "techno" }),
    onlinePlayer: (p) => p === "A" ? { name: "Ana", avatar: "magie" } : null
  });
  vm.runInContext(cut("const botNumbers = {};", "function isAiTeam(") + cut("function teamIdentity(", "/* ---------- Connexion : signal"), context);
  const names = () => context.teams.map((p) => context.teamIdentity(p).name);
  assert.deepEqual(names(), ["Nox", "Invité 1", "Invité 2", "Invité 3"]);
  context.teams = ["A", "B"];
  assert.deepEqual([names(), context.teamLabel("B"), context.teamIdentity("A").avatar], [["Nox", "Invité"], "Invité (B)", "techno"]);
  context.teams = ["A", "B", "C", "D"]; context.ai = ["B", "C", "D"];
  for (let i = 0; i < 40; i += 1) {
    const n = vm.runInContext('numberBots([], botNumbers); numberBots(["B", "C", "D"], botNumbers); numberBots(["B", "C", "D"], botNumbers); Object.values(botNumbers)', context);
    assert.ok(new Set(n).size === 3 && [...n].every((v) => v >= 1 && v <= 10));
    assert.deepEqual(names(), ["Nox"].concat([...n].map((v) => "Bot " + v)));
  }
  context.onlineMode = true; context.onlineRoom = { bots: ["B"], botNumbers: { B: 7 } }; context.teams = ["A", "B"];
  assert.deepEqual(names(), ["Ana", "Bot 7"]);
});

test("la fin de partie a son bilan, sa cinématique et aucun écran de défaite", () => {
  const html = read("index.html"), victory = read("victory.js"), view = read("game3d.js"), app = read("app.js");
  ["win-title", "win-star", "win-score", "win-hero", "win-cry", "win-skip", "win-flash", "win-players"].forEach((id) => assert.ok(html.includes(`id="${id}"`), `Élément absent : #${id}`));
  ["finale: startFinale", "finaleSkip: finaleSkip", "finaleEnd: endFinale"].forEach((s) => assert.ok(view.includes(s)));
  assert.ok(app.includes("LuxVictory.show(matchSummary())") && app.includes("LuxVictory.close()"));
  assert.ok(!/state\.\w+\s*=[^=]/.test(victory), "victory.js ne doit jamais modifier la partie.");
  assert.ok(!/>[^<]*Défaite/.test(html));
  /* chaque attaque sur un objectif passe par le même compteur */
  assert.equal(app.match(/state\.objectives\[[^\]]+\] -= /g).length, 1);
});

test("les statistiques du joueur comptent chaque partie une seule fois", () => {
  const app = read("app.js"), store = {};
  const code = app.slice(app.indexOf('const CAREER_KEY'), app.indexOf("function renderCareer()"));
  const context = vm.createContext({
    localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } },
    onlineMode: false, lanMode: false, aiMode: true, activeTeams: () => ["A", "B"], isAiTeam: (p) => context.aiMode && p === "B",
    lanLocalTeam: () => "B", state: { turnCount: 5, decks: { A: ["braut"], B: ["jay"] } }
  });
  vm.runInContext(code, context);
  const play = (winner, times = 1) => {
    context.careerStart();
    for (let i = 0; i < times; i += 1) context.careerFinish({ winner, mode: "rampage", finishedAt: 1 });
  };
  play("A", 2); play("A"); play("B"); play("draw");
  context.onlineMode = true; context.aiMode = false; play("B");
  context.onlineMode = false; play("A");
  const c = context.loadCareer();
  assert.deepEqual([c.played, c.win, c.loss, c.draw, c.streak, c.best], [6, 3, 1, 1, 1, 2]);
  assert.deepEqual([c.versus.ai.played, c.versus.online.win, c.versus.local.played, c.versus.local.win], [4, 1, 1, 0]);
  assert.deepEqual([c.champions.braut, c.champions.jay, c.recent[0].result], [4, 1, ""]);
  /* une partie locale en attente survit à une partie en ligne, finie ou quittée */
  context.aiMode = true; context.careerStart();
  context.onlineMode = true; context.careerStart(); context.careerFinish({ winner: "B", mode: "classic", finishedAt: 1 });
  context.careerStart(); context.careerLeave(); context.onlineMode = false;
  context.careerFinish({ winner: "A", mode: "classic", finishedAt: 1 });
  const d = context.loadCareer();
  assert.deepEqual([d.played, d.versus.online.played, d.versus.ai.played, d.open], [8, 2, 5, null]);
  store.luxeriaCareer = "{cassé";
  assert.equal(context.loadCareer().played, 0, "Une sauvegarde illisible ne doit pas bloquer le jeu.");
});

test("le chargement mène directement à l'accueil, sans écran d'introduction", () => {
  const html = read("index.html"), app = read("app.js");
  ["index.html", "app.js", "style.css", "menu3d.js", "menufx.js"].forEach((name) => {
    assert.ok(!/intro-(screen|play|bg)/.test(read(name)), `Reste de l'écran d'introduction dans ${name}.`);
  });
  assert.match(html, /id="home-screen" class="booting" inert/);
  assert.match(app, /classList\.remove\("booting"\)/);
  assert.match(app, /LuxMenu\.ready/);
  assert.match(read("menu3d.js"), /get ready\(\)/);
});

test("les vingt modèles 3D ont la peinture et le masque d'équipe attendus par anim3d.js", () => {
  const ids = [...read("game3d.js").matchAll(/^    (\w+): "(\w+-rig\.glb)"/gm)].map((m) => m[2]);
  assert.equal(ids.length, 20);
  ids.forEach((file) => {
    const glb = fs.readFileSync(path.join(ROOT, "models", file)), j = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)));
    const m = j.materials[0], pbr = m.pbrMetallicRoughness;
    assert.ok(j.materials.length === 1 && pbr.baseColorTexture && pbr.metallicRoughnessTexture && !m.normalTexture && pbr.metallicFactor === 0, `Modèle à repasser par tools/rig : ${file}`);
    assert.ok(glb.length < 1.6e6, `Modèle trop lourd : ${file}`);
  });
});

test("heroes3d.js : aucune fonction ne reprend le nom d'une autre", () => {
  /* deux déclarations du même nom : la dernière remplace la première, et un héros prend la démarche d'un autre */
  const names = [...read("heroes3d.js").matchAll(/^ {2}function (\w+)\(/gm)].map((m) => m[1]);
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), []);
});

test("chaque squelette porte les os que sa définition anime, et chaque héros a ses propres gestes", () => {
  const defs = {}, context = vm.createContext({ window: {}, Math, Object });
  vm.runInContext(read("anim3d.js"), context, { filename: "anim3d.js" });
  const define = context.window.LuxAnim.define;
  context.window.LuxAnim.define = (id, def) => { defs[id] = def; define(id, def); };
  context.LuxAnim = context.window.LuxAnim;
  vm.runInContext(read("heroes3d.js"), context, { filename: "heroes3d.js" });
  const map = Object.fromEntries([...read("game3d.js").matchAll(/^    (\w+): "(\w+-rig\.glb)"/gm)].map((m) => [m[1], m[2]]));
  assert.deepEqual(Object.keys(map).sort(), Object.keys(defs).sort(), "MODEL_MAP et LuxAnim.define doivent nommer les mêmes champions.");
  const common = ["hips", "spine", "chest", "neck", "head"].concat(...["L", "R"].map((s) => ["upperArm", "foreArm", "hand", "thigh", "shin", "foot", "toe"].map((b) => b + s)));
  const seen = {};
  Object.entries(defs).forEach(([id, def]) => {
    const glb = fs.readFileSync(path.join(ROOT, "models", map[id])), j = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)));
    const bones = new Set(j.skins[0].joints.map((i) => j.nodes[i].name)), slots = Object.values(def.props || {}).flatMap((o) => Object.values(o).filter(Array.isArray).map((s) => s[0]));
    common.concat(Object.keys(def.props || {}), def.free || [], (def.cloth || []).map((c) => c.b), slots.filter((b) => b !== "root" && b !== "soles")).forEach((b) => assert.ok(bones.has(b), `${id} : os absent du modèle : ${b}`));
    const tris = j.meshes.reduce((n, m) => n + m.primitives.reduce((k, q) => k + j.accessors[q.indices].count / 3, 0), 0);
    assert.ok(tris > 15000 && tris < 31000, `${id} : ${tris} triangles`);
    ["idle", "walk", "run", "attack", "special", "hit", "victory", "defeat"].forEach((clip) => {
      const c = def.clips[clip], key = clip + JSON.stringify(c.keys || String(c.fn)) + (c.fn ? JSON.stringify([0.1, 0.35, 0.6].map((u) => c.fn(u))) : "") + JSON.stringify(def.stance);
      assert.ok(!seen[key], `${id} : ${clip} est la copie de ${seen[key]}`);
      seen[key] = id;
    });
  });
});

test("chaque capacité lancée prévient la vue 3D, et l'effet attend la cinématique", async (t) => {
  /* Sans ce signal la règle s'applique, mais le champion ne joue ni son geste ni sa cinématique :
     c'est arrivé à MOM'S. On lance donc chaque capacité avec les vraies règles. */
  const context = vm.createContext({ window: {}, Math, Object }), aimed = {};
  vm.runInContext(read("anim3d.js"), context);
  context.LuxAnim = { ease: context.window.LuxAnim.ease, define: (id, def) => { aimed[id] = !!def.aimed; } };
  vm.runInContext(read("heroes3d.js"), context);
  const game = require("../server/engine").createEngine({ mode: "classic", version: "v1x", turnSeconds: 15, send() {} });
  t.after(() => game.dispose());
  const run = (code) => JSON.parse(vm.runInContext(`JSON.stringify((() => { ${SCENE} ${code} })() || null)`, game.context));
  const ids = run(`luxAnim = function (kind, d) { globalThis.seen.push([kind, d.phase || "", d.id]); }; afterStrike = function (f) { f(); };
    askChoicePrompt = function (o) { return Promise.resolve(o.options[0].value); }; askCalixType = function (id, types) { applyCalixTypeChoice(types[0]); }; return GAME.characters.map(function (c) { return c.id; });`);
  assert.equal(ids.length, 20);
  let cast = 0;
  for (const id of ids) {
    const foe = id === "braut" ? "vini" : "braut", ally = id === "ad" ? "jay" : "ad", x = id === "dicrum" ? 3 : 5, y = id === "dicrum" ? 2 : 5;
    const list = [["A", id, x, y], ["A", ally, id === "dicrum" ? 2 : 5, id === "dicrum" ? 2 : 4, 4], ["B", foe, id === "dicrum" ? 8 : 6, y]];
    const passive = run(`sc(${JSON.stringify(list)}); setActiveMap("map1"); globalThis.seen = []; var auto = abilityStatus(tokenById("A${id}")).auto; if (!auto) useAbility("A${id}"); return auto;`);
    if (passive) continue;
    cast++;
    for (const [cx, cy] of [[8, 2], [6, 5], [5, 4], [5, 6], [4, 5], [7, 6]]) {
      if (!run(`return !!pendingAbility;`)) break;
      run(`resolvePendingOnCell(${cx}, ${cy}); return 0;`);
      await new Promise((r) => setImmediate(r));
    }
    const seen = run(`return seen;`), own = seen.filter((e) => e[0] === "special" && e[2] === "A" + id);
    assert.ok(!run(`return !!pendingAbility;`), `${id} : capacité restée en attente`);
    assert.ok(own.length && own[0][1] === "", `${id} : la vue 3D ne sait pas que la capacité est lancée`);
    if (!aimed[id]) continue;
    const release = seen.findIndex((e) => e[0] === "special" && e[1] === "release"), effect = seen.findIndex((e) => (e[0] === "heal" || e[0] === "hit") && e[2] !== "A" + id);
    assert.ok(release > 0, `${id} : la vue 3D ne sait pas sur qui la capacité part`);
    assert.ok(effect < 0 || release < effect, `${id} : l'effet s'affiche avant la cinématique`);
  }
  assert.equal(cast, 18, "KOGA et XIXZ sont les seuls passifs.");
});

test("les vingt champions ne sont réunis que dans la version V1.X", () => {
  const app = read("app.js"), pick = new Function(app.match(/const VERSION_V01_CHAMPIONS[\s\S]*?\n\};/)[0] + "; return VERSION_CHAMPIONS;")();
  assert.deepEqual(Object.values(pick).map((l) => l.length), [10, 15, 20]);
  ["rapido", "betta", "fakie", "guard", "ranium"].forEach((id) => assert.ok(!pick["v0.1"].includes(id) && !pick.v1.includes(id) && pick.v1x.includes(id), id));
  ["se7en", "ark", "calix", "dicrum"].forEach((id) => assert.ok(!pick["v0.1"].includes(id) && pick.v1.includes(id), id));
  /* menu, draft et decks ne lisent que la liste de la version choisie */
  assert.ok(!/allCharacters/.test(read("showcase.js") + read("draft.js") + read("decks.js") + read("menu3d.js") + read("versus.js")));
});

test("Apprendre à jouer : six leçons, sans toucher à la partie ni aux statistiques", () => {
  const html = read("index.html"), app = read("app.js"), tuto = read("tuto.js");
  ["home-learn", "tuto-dialog", "tuto-guide", "tuto-mark", "tuto-shade", "tuto-next", "tuto-quit", "settings-learn", "settings-learn-open"].forEach((id) => assert.ok(html.includes(`id="${id}"`), id));
  assert.equal((tuto.match(/^      name: "/gm) || []).length, 6, "Six leçons attendues.");
  const body = (name) => app.slice(app.indexOf("function " + name + "("), app.indexOf("\n}", app.indexOf("function " + name + "(")));
  ["save", "saveGameStats", "turnTimerShouldRun", "renderBoard"].forEach((name) => assert.match(body(name), /tutorial/, name));
  ["cellClick", "attackAt", "handleTokenClick", "useAbility", "endPlayerTurn"].forEach((name) => assert.ok(tuto.includes(`guard("${name}"`), name));
  assert.match(read("play3d.js"), /LuxTuto\.wants\(body\.x, body\.y\)\) return body/, "Toucher le corps du champion demandé doit compter, même devant une case verte.");
  assert.match(tuto, /wants: wants/);
  assert.match(tuto, /calm\(false\);\s*setActiveMap\(HOME_MAP\)/, "En quittant les leçons, la carte doit retrouver son feu et ses cases spéciales.");
  assert.match(read("tuto.css"), /\.tuto-on:not\(\[data-tuto="6"\]\)/, "La sixième leçon garde l'interface complète.");
  const v01 = app.match(/VERSION_V01_CHAMPIONS = \[([^\]]+)\]/)[1], used = [...tuto.matchAll(/tok\("[AB]", "(\w+)"/g)].map((m) => m[1]);
  assert.ok(used.length > 10);
  used.forEach((id) => assert.ok(v01.includes(`"${id}"`), `${id} n'est pas dans la V0.1 : il n'a rien à faire dans les leçons.`));
  assert.match(tuto, /quip = setTimeout\(onward,/, "Les leçons s'enchaînent d'elles-mêmes.");
  assert.match(read("game3d.js"), /warm: function/);
  assert.ok(html.includes('id="tuto-goal"') && /ask: true, cell/.test(tuto) && /show: "#hud-right"/.test(tuto), "Les deux façons de gagner sont montrées avant la mini-partie, puis restent affichées.");
  assert.match(tuto, /function advise\(\)[\s\S]*act: "end"/, "Le guide dit quand finir son tour.");
  assert.match(app, /luxeriaTuto[^;]*done >= 6/, "La photo du guide se gagne avec la sixième leçon.");
});

test("IA : deux niveaux, et le Confirmé suit les conseils par champion", (t) => {
  const { createEngine } = require("../server/engine");
  const app = read("app.js");
  assert.deepEqual([...app.matchAll(/label: "[^"]+", value: "(facile|intermediaire|normal|difficile|expert|confirme)"/g)].map((m) => m[1]), ["intermediaire", "confirme"]);
  const game = createEngine({ mode: "rampage", version: "v0.1", turnSeconds: 15, send() {} });
  t.after(() => game.dispose());
  const run = (code) => JSON.parse(vm.runInContext("JSON.stringify((function () {" + code + "})())", game.context));
  run(`setActiveMap("map1"); return 0;`);
  const scene = (list) => run(`state = defaultState(); state.mode = "rampage"; state.phase = "playing"; state.turn = "B"; state.turnCount = 1;
    state.tokens = ${JSON.stringify(list)}.map(function (t) { return { id: t[0] + "-" + t[1], player: t[0], charId: t[1], x: t[2], y: t[3], hp: t[4] || charById(t[1]).hp, dead: false, cd: 0, buffs: {}, poison: 0, stunned: 0 }; });
    return aiChoosePlan("B", "confirme");`);
  let p = scene([["A", "braut", 1, 5], ["B", "abyss", 13, 5]]);
  assert.equal(p.ability !== undefined, true, "ABYSS se protège quand personne n'est proche.");
  p = scene([["A", "koga", 8, 5], ["B", "abyss", 9, 5]]);
  assert.ok(p.target, "ABYSS frappe l'adversaire devant lui.");
  p = scene([["A", "braut", 1, 5], ["B", "jay", 13, 5]]);
  assert.ok(!p || !p.ability, "JAY garde son aura si personne n'est blessé.");
  p = scene([["A", "braut", 1, 5], ["B", "prince", 13, 5]]);
  assert.ok(!p || !p.ability, "PRINCE ne lance pas la pluie trop tôt.");
  p = scene([["A", "braut", 1, 5], ["B", "ad", 13, 5], ["B", "xixz", 12, 5, 3]]);
  assert.deepEqual([p.tokenId, !!p.ability], ["B-ad", true], "A.D. soigne un allié très blessé.");
  /* feu : la sortie se compte murs compris, et un champion n'y reste pas sans rien faire */
  assert.equal(run(`state.shrinkStep = 1; aiReadFire(); return aiFireDepth(5, 0);`) >= 1, true);
  p = run(`state.shrinkStep = 1; state.tokens = [["A","braut",1,5],["B","prince",13,0]].map(function (t) { return { id: t[0] + "-" + t[1], player: t[0], charId: t[1], x: t[2], y: t[3], hp: 8, dead: false, cd: 0, buffs: {}, poison: 0, stunned: 0 }; });
    var q = aiChoosePlan("B", "confirme"); return { to: q && q.to, fire: !q || !q.to || isFire(q.to[0], q.to[1]) };`);
  assert.equal(p.fire, false, "PRINCE sort du feu.");
  /* attente : plus personne ne frappe, l'IA s'enhardit ; un coup porté la calme */
  assert.deepEqual(run(`aiTempo = { hits: 0, since: 1, wait: 0 }; state.score = {}; state.turnCount = 9; aiReadTempo(); var w = aiTempo.wait;
    state.score = { "A:braut": { d: 4, h: 0, k: 0 } }; aiReadTempo(); return [w, aiTempo.wait];`), [6, 0]);
  /* Intermédiaire : l'adversaire qui frappe l'objectif est attaqué */
  const hits = run(`state = defaultState(); state.mode = "classic"; state.phase = "playing"; state.turn = "B"; state.turnCount = 5;
    state.objectivePos = JSON.parse(JSON.stringify(GAME.map.objectives)); var o = state.objectivePos.B;
    state.tokens = [["A","braut",o.x,o.y+1],["B","prince",o.x+2,o.y+1]].map(function (t) { return { id: t[0] + "-" + t[1], player: t[0], charId: t[1], x: t[2], y: t[3], hp: charById(t[1]).hp, dead: false, cd: 9, buffs: {}, poison: 0, stunned: 0 }; });
    var n = 0; for (var i = 0; i < 20; i++) { var q = aiChoosePlan("B", "intermediaire"); if (q && q.target) n++; } return n;`);
  assert.ok(hits >= 15, "PRINCE défend son objectif (" + hits + "/20).");
  /* Confirmé : positions d'une partie analysée avec l'utilisateur (carte Royaume, objectif B en 12,4) */
  const royaume = (round, hp, list) => run(`setActiveMap("map2"); state = defaultState(); state.mode = "classic"; state.phase = "playing"; state.turn = "B"; state.turnCount = ${round};
    state.shrinkStep = activeShrinkSchedule().filter(function (e) { return e.round <= ${round}; }).length;
    state.objectivePos = { A: { x: 0, y: 4 }, B: { x: 12, y: 4 } }; state.objectives = { A: 12, B: ${hp} }; aiTempo = { hits: 0, since: ${round}, wait: 0 };
    state.tokens = ${JSON.stringify(list)}.map(function (t) { return { id: t[0] + "-" + t[1], player: t[0], charId: t[1], x: t[2], y: t[3], hp: t[4], cd: t[5] || 0, dead: false, buffs: {}, poison: 0, stunned: 0 }; });
    var q = aiChoosePlan("B", "confirme"); var u = aiTok(state, "B-abyss"), to = q && q.tokenId === u.id && (q.retreat || q.to) || [u.x, u.y];
    return { id: q && q.tokenId, target: q && q.target, abyss: to };`);
  p = royaume(18, 10, [["A", "ad", 13, 4, 4], ["A", "prince", 1, 5, 10], ["A", "braut", 3, 3, 11], ["B", "jay", 13, 3, 9, 3], ["B", "abyss", 12, 6, 13, 3], ["B", "scrab", 12, 3, 8, 3]]);
  assert.deepEqual([p.id, p.target], ["B-abyss", [13, 4]], "ABYSS élimine celui qui frappe l'objectif.");
  p = royaume(15, 14, [["A", "ad", 12, 6, 9], ["A", "prince", 1, 5, 10], ["A", "braut", 2, 3, 11], ["B", "jay", 13, 3, 9, 3], ["B", "abyss", 11, 3, 13, 3], ["B", "scrab", 12, 3, 8, 3]]);
  assert.deepEqual(p.target, [12, 6], "l'équipe riposte contre celui qui frappe l'objectif.");
  p = royaume(34, 6, [["A", "prince", 11, 4, 8, 3], ["A", "braut", 10, 4, 7], ["B", "jay", 13, 6, 9, 3], ["B", "abyss", 11, 6, 12], ["B", "scrab", 13, 5, 8, 3]]);
  assert.ok(p.abyss[1] === 6, "ABYSS garde l'accès du bas au lieu de l'ouvrir : " + p.abyss);
  /* un défenseur dans le passage fait baisser la menace sur l'objectif */
  const [open, shut] = run(`aiReadFire(); var a = state.tokens.filter(function (t) { return t.player === "A"; }), g = { team: "B", x: 12, y: 4 };
    return [aiPressure(a, [], g), aiPressure(a, [{ x: 12, y: 3 }, { x: 11, y: 6 }], g)];`);
  assert.ok(shut < open, "boucher un accès protège l'objectif.");
  /* Intermédiaire : l'objectif n'est pas posé là où le feu arrive tôt */
  run(`aiDifficulty = "intermediaire"; return 0;`);
  ["map1", "map2", "user-1790786227257"].forEach((id) => ["A", "B"].forEach((team) => assert.equal(run(`setActiveMap("${id}"); state = defaultState(); state.mode = "classic"; state.phase = "placing";
    state.placingPlayer = "${team}"; state.placingStage = "objective"; var o = aiChoosePlacementCell();
    return activeShrinkSchedule().slice(0, 4).some(function (e) { return shrinkCellsFor(e).some(function (k) { return k[0] === o[0] && k[1] === o[1]; }); });`), false, id + team)));
});

/* Partie d'essai en Objectif : liste de [équipe, champion, x, y, PV]. */
const SCENE = `function sc(list) { setActiveMap("map2"); setAiTeams([]); busy = false; undoStack = [];
    pendingAbility = pendingSpawn = pendingReplaceChoice = pendingDeathTile = null; selectedTokenId = null;
    state = Object.assign(defaultState(), { mode: "classic", phase: "playing", turn: "A", turnCount: 2 });
    state.objectivePos = Object.assign(teamMap(null), { A: { x: 0, y: 4 }, B: { x: 14, y: 4 } });
    state.starters = Object.assign(teamMap([]), { A: ["cazou", "ad", "scrab"], B: ["braut", "jay", "xixz"] });
    state.tokens = list.map(function (t) { return { id: t[0] + t[1], player: t[0], charId: t[1], x: t[2], y: t[3], hp: t[4] || charById(t[1]).hp, cd: 0, poison: 0, stunned: 0, dead: false, buffs: {}, movLeft: null, hasMoved: false, hasAttacked: false, abilityUsed: false }; }); }
  function mark(id) { var t = tokenById(id); return [t.hp, t.cd, t.abilityUsed, state.activatedTokenIds.length, !!pendingAbility]; } `;

test("une capacité sans cible est refusée sans rien coûter, et renoncer à viser rend tout", async (t) => {
  const game = require("../server/engine").createEngine({ mode: "classic", version: "v0.1", turnSeconds: 15, send() {} });
  t.after(() => game.dispose());
  const run = (code) => JSON.parse(vm.runInContext(`JSON.stringify((() => { ${SCENE} ${code} })())`, game.context));
  const cast = (id, list, more = "") => run(`sc(${JSON.stringify(list)}); ${more} var ok = abilityStatus(tokenById("${id}")).ready; useAbility("${id}"); return [ok].concat(mark("${id}"));`);
  const far = ["B", "braut", 12, 3];
  assert.deepEqual(cast("Ascrab", [["A", "scrab", 3, 3], far]), [false, 8, 0, false, 0, false]);
  assert.deepEqual(cast("Acazou", [["A", "cazou", 3, 3], far]), [false, 10, 0, false, 0, false]);
  assert.deepEqual(cast("Acazou", [["A", "cazou", 3, 3, 3], ["B", "braut", 4, 3]]), [false, 3, 0, false, 0, false], "CAZOU ne se tue pas.");
  assert.deepEqual(cast("Aad", [["A", "ad", 3, 3], far]), [false, 9, 0, false, 0, false], "personne n'est blessé");
  assert.deepEqual(cast("Aad", [["A", "ad", 3, 3, 5], far], "state.healingBlocked = true;"), [false, 5, 0, false, 0, false], "Purple Rain");
  assert.deepEqual(cast("Acazou", [["A", "cazou", 3, 3], ["B", "braut", 4, 3]]), [true, 7, 6, true, 1, true]);
  assert.deepEqual(run(`cancelPending(); return mark("Acazou").concat(undoStack.length);`), [10, 0, false, 0, false, 0]);
  assert.deepEqual(cast("Acazou", [["A", "cazou", 3, 3], ["B", "braut", 4, 3]]), [true, 7, 6, true, 1, true]);
  assert.deepEqual(run(`endPlayerTurn(); var c = tokenById("Acazou"); return [c.hp, c.cd, state.turn];`), [10, 0, "B"], "fin du tour sans viser");
  assert.deepEqual(cast("Ascrab", [["A", "scrab", 3, 3], ["B", "braut", 5, 3]]), [true, 8, 0, true, 1, true]);
  assert.deepEqual(run(`resolvePendingOnCell(5, 3); return [tokenById("Bbraut").hp, tokenById("Bbraut").stunned, tokenById("Ascrab").cd];`), [10, 1, 3]);
  /* trois champions au plus sur le terrain */
  assert.deepEqual(run(`sc([["A","scrab",3,3],["A","ad",2,3],["A","cazou",2,5],["B","braut",12,3]]); state.reserve.A = [{ charId: "abyss", hp: 13 }];
    fieldFromReserve("A", state.reserve.A[0]); var full = !!pendingSpawn; state.tokens.shift(); fieldFromReserve("A", state.reserve.A[0]); return [full, !!pendingSpawn];`), [false, true]);
});

test("une partie rechargée reprend avec son IA, son niveau et le choix en suspens", () => {
  /* la page du joueur : mêmes fichiers que le serveur, sans l'arbitre qui remplace save() */
  const make = () => {
    const box = Object.assign({ console, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0, addEventListener() {}, removeEventListener() {},
      dispatchEvent: () => true, alert() {}, confirm: () => false }, require("../server/dom").createPage({ luxeriaVersion: "v0.1" }));
    box.window = box.self = box;
    const context = vm.createContext(box);
    ["data.js", "maps.js", "app.js"].forEach((f) => vm.runInContext(read(f), context));
    return { context };
  };
  const on = (g) => (code) => JSON.parse(vm.runInContext(`JSON.stringify((() => { ${SCENE} ${code} })())`, g.context));
  const first = on(make());
  const saved = first(`sc([]); var plain = canResumeGame(); aiDifficulty = "confirme"; setAiTeams(["B"]); startGame(); var s = state.session, bots = Object.assign({}, botNumbers);
    sc([["A", "koga", 3, 3, 2], ["B", "braut", 4, 3]]); state.session = s; setAiTeams(["B"]); state.reserve.A = [{ charId: "jay", hp: 9 }]; state.turn = "B";
    applyDamageToToken(tokenById("Akoga"), 4, tokenById("Bbraut")); return [plain, localStorage.getItem(STORAGE_KEY), bots.B];`);
  assert.equal(saved[0], false, "Sans partie commencée, rien à reprendre.");
  assert.ok(JSON.parse(saved[1]).waiting.grave && JSON.parse(saved[1]).waiting.replace);
  const again = on(make());
  assert.deepEqual(again(`localStorage.setItem(STORAGE_KEY, ${JSON.stringify(saved[1])}); state = load(); var can = canResumeGame(); resumeGame();
    return [can, aiMode, aiTeams, aiDifficulty, botNumbers.B, !!pendingDeathTile, pendingReplaceChoice && pendingReplaceChoice.charId, state.winner, state.waiting === undefined];`),
  [true, true, ["B"], "confirme", saved[2], true, "koga", null, true]);
  assert.equal(again(`state.winner = "A"; return canResumeGame();`), false);
  assert.ok(read("index.html").includes('id="home-resume"'));
});

test("le menu Terrains présente les cartes officielles et des champions de la V0.1", () => {
  const source = read("terrains.js"), html = read("index.html"), app = read("app.js");
  const lieux = vm.runInNewContext("(" + source.match(/var LIEUX = (\[[\s\S]*?\n  \]);/)[1] + ")");
  const roster = JSON.parse(app.match(/VERSION_V01_CHAMPIONS = (\[.*?\]);/)[1]);
  const maps = read("data.js") + read("maps.js");
  assert.deepEqual(Array.from(lieux, (l) => l.id), ["map1", "map2", "user-1790786227257", "map4"]);
  lieux.forEach((l) => {
    assert.ok(maps.includes(l.id), `Terrain inconnu : ${l.id}`);
    assert.ok(l.phrase && l.conseils.length === 3, `Fiche incomplète : ${l.id}`);
    assert.ok(fs.existsSync(file(`terrain-${l.lieu}.webp`)), `Photo de secours absente : ${l.lieu}`);
    l.conseils.forEach(([id, why]) => assert.ok(roster.includes(id) && why, `Conseil hors V0.1 : ${id}`));
  });
  ["monde.webp", "monde-portrait.webp", "monde-nuages.webp"].forEach((f) => assert.ok(fs.existsSync(file(f)), `Image absente : ${f}`));
  Array.from(source.matchAll(/\bel\("([a-z-]+)"\)/g), (m) => m[1]).forEach((id) => assert.ok(html.includes(`id="${id}"`), `Élément absent : #${id}`));
});

/* ---------- mode Histoire ---------- */

function storyPage() {
  const box = Object.assign({ console, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0, addEventListener() {}, removeEventListener() {},
    dispatchEvent: () => true, alert() {}, confirm: () => false }, require("../server/dom").createPage({ luxeriaVersion: "v0.1" }));
  box.window = box.self = box;
  const context = vm.createContext(box);
  ["data.js", "maps.js", "app.js", "story.js"].forEach((f) => vm.runInContext(read(f), context));
  return (code) => JSON.parse(vm.runInContext("JSON.stringify((() => {" + code + "})())", context));
}

test("Histoire : chaque chemin de recrues donne douze combats jouables", () => {
  const run = storyPage();
  const bad = run(`
    const D = LuxStory.data, bad = [], size = { rampage: 3, quad: 4, classic: 5 };
    if (D.FIGHTS.length !== 12) bad.push("nombre de combats");
    const walk = (side, group, i) => {
      if (i > 11) return;
      const r = { fight: i, group }, f = D.fightOf(r, side), where = side + " " + i + " " + group;
      if (!mapIdsForMode(f.mode).includes(f.map)) bad.push("carte " + where);
      if (f.foes.length !== (f.mode === "quad" ? 3 : 1) || f.names.length !== f.foes.length) bad.push("équipes " + where);
      f.foes.forEach((t) => { if (t.length !== size[f.mode] || !teamRolesUnique(t) || t.some((id) => !D.CAST.includes(id))) bad.push("adversaires " + where + " : " + t); });
      if (new Set(group.map(charRole)).size < size[f.mode]) bad.push("groupe trop petit " + where);
      if (i === 11 && f.foes[0].some((id) => group.includes(id))) bad.push("recrue en finale " + where);
      if (i % 3 !== 2 || i === 11) { walk(side, group, i + 1); return; }
      const C = D.choices(r, side);
      if (C.length !== 2 || C.some((id) => group.includes(id) || !f.foes.some((t) => t.includes(id)))) bad.push("recrues " + where + " : " + C);
      C.forEach((id) => walk(side, group.concat(id), i + 1));
    };
    walk("art", D.SIDES.art.team, 0); walk("bete", D.SIDES.bete.team, 0);
    return bad;`);
  assert.deepEqual(bad, []);
  const plan = run("return LuxStory.data.FIGHTS.map((f) => [f.mode, f.level, !!f.mods, f.plus || 0].join())");
  assert.deepEqual([plan[2], plan[11], plan.filter((p) => p.includes("true")).length], ["rampage,confirme,true,0", "rampage,extreme,false,1", 1]);
});

test("Histoire : une victoire compte une fois, une défaite ne coûte rien", () => {
  const run = storyPage();
  const go = (fight, group, winner, hard) => run(`
    const old = JSON.parse(localStorage.getItem("luxeriaStory") || "{}");
    localStorage.setItem("luxeriaStory", JSON.stringify({ runs: { art: { fight: ${fight}, group: ${JSON.stringify(group)}, hard: ${!!hard} } }, done: old.done || { art: 0, bete: 0 }, title: old.title }));
    state = defaultState(); state.winner = "${winner}"; state.story = { side: "art", fight: ${fight}, hard: ${!!hard} };
    LuxStory.ended(); LuxStory.ended();
    const p = JSON.parse(localStorage.getItem("luxeriaStory"));
    return [p.runs.art.fight, !!p.runs.art.pick, !!p.runs.art.over, p.done.art, (LuxStory.title() || {}).name || null, LuxStory.photoWon("artiste")];`);
  const start = ["prince", "koga", "vini"], six = start.concat("xixz", "ad", "scrab");
  assert.deepEqual(go(0, start, "B").slice(0, 3), [0, false, false]);
  assert.deepEqual(go(0, start, "A").slice(0, 3), [1, false, false]);
  assert.deepEqual(go(2, start, "A").slice(0, 3), [2, true, false]);
  assert.deepEqual(go(11, six, "A"), [11, false, true, 1, "Merci Luxeria", true]);
  assert.deepEqual(go(11, six, "A", true), [11, false, true, 2, "Trop facile", true]);
});

test("Histoire : les mods sont annoncés, et n'abîment ni la carte ni les passages", () => {
  const run = storyPage();
  const out = run(`
    setActiveMap("map1"); state = defaultState(); state.mode = "rampage"; state.phase = "playing"; state.story = { side: "art", fight: 2, mods: true, plus: 0 };
    const T = (p, id, x, y) => ({ id: p + id, player: p, charId: id, x, y, hp: 99, dead: false, cd: 0, buffs: {}, poison: 0, stunned: 0 });
    state.tokens = [T("A", "koga", 1, 4), T("A", "prince", 1, 5), T("B", "xixz", 13, 4), T("B", "ad", 13, 5)];
    const where = () => state.tokens.map((t) => t.x + "," + t.y), card = JSON.stringify(GAME.maps.map1), seen = [], spots = where();
    for (state.turnCount = 2; state.turnCount <= 14; state.turnCount++) {
      const told = state.story.next, before = where(), walls = mapWalls().join();
      storyRound();
      const moved = where().every((w, i) => w !== before[i]), changed = mapWalls().join() !== walls;
      seen.push([state.turnCount, moved, changed, state.specialCells.length > 0]);
      if ((moved || changed) && !(told && told.round === state.turnCount)) return "non annoncé";
    }
    if (where().slice().sort().join() !== spots.slice().sort().join()) return "cases perdues";
    if (mapWalls().length !== GAME.map.edgesWalls.length || new Set(mapWalls()).size !== mapWalls().length) return "murs perdus";
    if (JSON.stringify(GAME.maps.map1) !== card) return "carte officielle modifiée";
    state.tokens = []; const all = reachableFrom(1, 4, 400, "A").length + 1;
    let open = 0; state.specialCells = []; for (let y = 0; y < 10; y++) for (let x = 0; x < 15; x++) if (!isVoidCell(x, y) && !GAME.map.tiles[y][x]) open++;
    return [seen, all === open];`);
  assert.deepEqual(out, [[2, 0, 0, 0], [3, 0, 0, 1], [4, 1, 0, 1], [5, 0, 0, 0], [6, 0, 1, 0], [7, 0, 0, 1], [8, 1, 0, 1], [9, 0, 0, 0], [10, 0, 1, 0], [11, 0, 0, 1], [12, 1, 0, 1], [13, 0, 0, 0], [14, 0, 1, 0]]
    .map((r) => [r[0], !!r[1], !!r[2], !!r[3]]).concat() && [out[0], true]);
  assert.deepEqual(out[0].map((r) => (r[1] ? "échange" : r[2] ? "murs" : r[3] ? "feu" : "-")), ["-", "feu", "échange", "-", "murs", "feu", "échange", "-", "murs", "feu", "échange", "-", "murs"]);
});

test("Histoire : les rivaux de la finale ont 1 PV de plus, soignables, et une partie normale l'ignore", () => {
  const run = storyPage();
  assert.deepEqual(run(`
    state = defaultState(); state.story = { side: "art", fight: 11, plus: 1 };
    const b = { charId: "braut", player: "B", hp: 11, buffs: {} }, a = { charId: "koga", player: "A", hp: 10, buffs: {} };
    const r = [hpMax(b), hpMax(a), healToken(b, 4), b.hp, healToken(a, 4)];
    presentMatch(); return r.concat(hpMax(b), state.story === undefined);`), [12, 10, 1, 12, 0, 11, true]);
  ["hud3d.js", "game3d.js"].forEach((f) => assert.ok(!/charById\(t\.charId\)\.hp|\/ " \+ c\.hp/.test(read(f)), f + " : passer par hpMax()."));
});

test("Histoire : rien ne reste après elle, et les mods respectent la case de KOGA", () => {
  const run = storyPage();
  assert.deepEqual(run(`
    aiDifficulty = "confirme"; presentMatch(); const kept = aiDifficulty;
    startStory({ mode: "rampage", map: "map1", level: "extreme", teams: { A: ["prince", "koga", "vini"], B: ["braut", "abyss", "jay"] }, story: { side: "art", fight: 11, plus: 1, names: { B: "Bestiaux" } } });
    const during = aiDifficulty; presentMatch(); return [kept, during, aiDifficulty];`), ["confirme", "extreme", "intermediaire"]);
  assert.deepEqual(run(`
    setActiveMap("map1"); state = defaultState(); state.mode = "rampage"; state.phase = "playing"; state.turnCount = 3; state.story = { mods: true };
    state.specialCells = [{ x: 5, y: 5, type: "fire", ownerId: null, until: 5 }];
    leaveKogaTile(5, 5, "block"); return [state.specialCells.length, specialCellAt(5, 5).type, movedWalls().length === GAME.map.edgesWalls.length];`), [1, "block", true]);
});

/* Joue device.js dans un faux navigateur : e = { ua, w, h, coarse, fine, points, mobile, view }. */
function deviceOf(e) {
  const root = { attrs: {}, classes: new Set() }, asks = {};
  root.setAttribute = (k, v) => { root.attrs[k] = v; };
  root.classList = { toggle: (k, on) => (on ? root.classes.add(k) : root.classes.delete(k)) };
  const listen = (k, f) => { (asks[k] = asks[k] || []).push(f); };
  const window = {
    innerWidth: e.view || e.w, innerHeight: e.h, addEventListener: listen,
    matchMedia: (q) => ({ matches: q === "(pointer: coarse)" ? !!e.coarse : q === "(any-pointer: fine)" ? !!e.fine : false })
  };
  const document = { documentElement: root, readyState: "loading", addEventListener: listen, dispatchEvent() {} };
  const context = vm.createContext({
    window, document, screen: { width: e.w, height: e.h }, matchMedia: window.matchMedia, CustomEvent: function () {},
    navigator: { userAgent: e.ua, maxTouchPoints: e.points || 0, userAgentData: e.mobile === undefined ? undefined : { mobile: e.mobile } }
  });
  vm.runInContext(read("device.js"), context, { filename: "device.js" });
  document.readyState = "complete";
  asks.DOMContentLoaded.forEach((f) => f());
  assert.equal(root.attrs["data-device"], window.LuxDevice.kind);
  assert.equal(root.classes.has("phone"), window.LuxDevice.kind === "phone", "La classe « phone » suit l'appareil reconnu.");
  return { kind: window.LuxDevice.kind, resize(w, h, view) { context.screen.width = w; context.screen.height = h; window.innerWidth = view || w; window.innerHeight = h; asks.resize.forEach((f) => f()); return window.LuxDevice.kind; } };
}

test("l'appareil est reconnu tout seul, et seul le téléphone change d'interface", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1";
  const android = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36";
  const pixelTablet = "Mozilla/5.0 (Linux; Android 14; Pixel Tablet) AppleWebKit/537.36 Chrome/126.0 Safari/537.36";
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.5 Safari/605.1.15";
  const windows = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36";
  [
    ["iPhone debout", "phone", { ua: iphone, w: 390, h: 844, coarse: true, points: 5 }],
    ["iPhone couché", "phone", { ua: iphone, w: 844, h: 390, coarse: true, points: 5 }],
    ["petit Android", "phone", { ua: android, w: 360, h: 640, coarse: true, points: 5, mobile: true }],
    ["téléphone relié à une souris", "phone", { ua: android, w: 412, h: 915, fine: true, points: 5, mobile: true }],
    ["iPad, qui se présente comme un Mac", "tablet", { ua: mac, w: 820, h: 1180, coarse: true, points: 5 }],
    ["tablette Android", "tablet", { ua: pixelTablet, w: 800, h: 1280, coarse: true, points: 5, mobile: false }],
    ["ordinateur", "pc", { ua: windows, w: 1920, h: 1080, fine: true, mobile: false }],
    ["ordinateur, petite fenêtre", "pc", { ua: windows, w: 1920, h: 1080, fine: true, view: 420, mobile: false }],
    ["ordinateur à écran tactile", "pc", { ua: windows, w: 1536, h: 864, fine: true, points: 10, mobile: false }],
    ["Mac", "pc", { ua: mac, w: 1440, h: 900, fine: true }],
    ["téléphone, version pour ordinateur demandée", "pc", { ua: windows, w: 412, h: 915, coarse: true, points: 5, view: 1080 }]
  ].forEach(([name, kind, e]) => assert.equal(deviceOf(e).kind, kind, name));

  /* un téléphone pliant : fermé puis ouvert, sans recharger la page */
  const fold = deviceOf({ ua: android, w: 373, h: 841, coarse: true, points: 5, mobile: true });
  assert.equal(fold.kind, "phone");
  assert.equal(fold.resize(673, 841), "tablet");
  assert.equal(fold.resize(373, 841), "phone");

  /* aucun réglage : rien n'est enregistré, rien n'est demandé */
  assert.ok(!/localStorage|sessionStorage|confirm\(|prompt\(/.test(read("device.js")), "La détection ne se règle pas.");
});

test("l'interface téléphone ne touche jamais celle de l'ordinateur", () => {
  const html = read("index.html"), css = read("phone.css").replace(/\/\*[\s\S]*?\*\//g, "");
  /* décidé avant tout affichage, appliqué en dernier */
  assert.ok(html.indexOf("device.js") > 0 && html.indexOf("device.js") < html.indexOf("</head>"), "device.js se charge dans <head>.");
  assert.ok(html.indexOf("device.js") < html.search(/<link[^>]+stylesheet/), "device.js passe avant les feuilles de style.");
  assert.ok(!/<script[^>]*(defer|async)[^>]*device\.js/.test(html), "device.js bloque l'affichage le temps de décider.");
  assert.match([...html.matchAll(/<link[^>]+stylesheet[^>]+>/g)].pop()[0], /phone\.css/, "phone.css est la dernière feuille de style.");

  /* chaque règle de phone.css commence par .phone */
  const free = [/^html:not\(\.phone\) \.p-only$/, /^html\[data-device="pc"\] \.t-only$/, /^html:not\(\[data-device="pc"\]\) \.m-only$/, /^\.p-ic(\.full)?$/];
  const split = (list) => { const out = [""]; let deep = 0; for (const c of list) { if (c === "(") deep += 1; if (c === ")") deep -= 1; if (c === "," && !deep) out.push(""); else out[out.length - 1] += c; } return out.map((k) => k.trim().replace(/\s+/g, " ")); };
  let rules = 0;
  (function walk(text) {
    for (let i = 0; i < text.length;) {
      const open = text.indexOf("{", i);
      if (open < 0) { assert.equal(text.slice(i).trim(), "", "Texte perdu dans phone.css."); return; }
      let end = open + 1;
      for (let deep = 1; deep; end += 1) { assert.ok(end < text.length, "Accolade manquante dans phone.css."); if (text[end] === "{") deep += 1; else if (text[end] === "}") deep -= 1; }
      const head = text.slice(i, open).trim(), body = text.slice(open + 1, end - 1);
      i = end;
      if (/^@keyframes p-/.test(head)) continue;
      if (/^@(media|supports)/.test(head)) { walk(body); continue; }
      split(head).forEach((selector) => { rules += 1; assert.ok(/^\.phone(?![\w-])/.test(selector) || free.some((k) => k.test(selector)), `Règle visible hors du téléphone : ${selector}`); });
    }
  })(css);
  assert.ok(rules > 300);

  /* ce qui n'existe que sur téléphone est marqué dans la page */
  ["hud-shade", "hud-tabs", "hud-call", "hud-say", "hud-squad", "hud-round"].forEach((id) => assert.match(html, new RegExp(`id="${id}"[^>]*class="[^"]*p-only`), `#${id} doit rester propre au téléphone.`));
});
