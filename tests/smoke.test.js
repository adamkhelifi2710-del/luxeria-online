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
  ["data.js", "maps.js", "app.js", "anim3d.js", "heroes3d.js", "vie3d.js", "world3d.js", "render3d.js", "vfx3d.js", "board3d.js", "camera3d.js", "plans3d.js", "play3d.js", "game3d.js", "hud3d.js", "menu3d.js", "worlds.js", "showcase.js", "terrains.js", "creations.js", "prepa.js", "menufx.js", "draft.js", "decks.js", "versus.js", "victory.js", "tuto.js", "visite.js", "recit.js", "story.js", "banner.js", "shop.js", "phone.js", "record.js", "options.js", "sound.js", "device.js", "server.js"].forEach((source) => {
    const result = spawnSync(process.execPath, ["--check", file(source)], { encoding: "utf8" });
    assert.equal(result.status, 0, `${source} ne passe pas node --check:\n${result.stderr}`);
  });
});

test("chaque son demandé par le jeu existe, et rien n'en dépend", () => {
  const J = JSON.parse(read("audio/sons.json")), src = read("sound.js"), all = ["sound.js", "game3d.js", "hud3d.js", "draft.js", "showcase.js", "versus.js", "tuto.js", "story.js", "app.js"].map(read).join("\n");
  const has = (sheet, n) => assert.ok(J[sheet][n] || J[sheet][n + "1"], `Son absent de la planche ${sheet} : ${n}`);
  const names = (re) => [...all.matchAll(re)].map((m) => m[1]);
  names(/(?:LuxSound\.|\b)ui\("([a-z_]+)\d?"/g).forEach((n) => has("interface", n));
  names(/(?:\bson|\bjeu)\("([a-z_]+)\d?"/g).filter((n) => n !== "pas_").forEach((n) => has("jeu", n));
  ["herbe", "pierre", "mousse"].forEach((s) => [1, 2, 3, 4].forEach((n) => has("jeu", "pas_" + s + n)));
  names(/jingle\("([a-z]+)"/g).concat("victoire", "defaite").forEach((n) => assert.ok(J.jingles[n] > 1, `Pièce absente : ${n}`));
  /* une palette par champion, et son fichier */
  const context = vm.createContext({});
  vm.runInContext(read("data.js") + "\nthis.ids = GAME.characters.map((c) => c.id);", context);
  Array.from(context.ids).forEach((id) => {
    ["nom", "elan", "coup1", "coup2", "cast", "aie", "ko"].concat(id === "xixz" ? "garde" : "pouvoir").forEach((n) => assert.ok(J[id] && J[id][n], `${id} n'a pas de son « ${n} »`));
    assert.ok(fs.existsSync(file(`audio/champion-${id}.mp3`)), `Palette absente : ${id}`);
  });
  ["vallee", "royaume", "foret", "arene"].forEach((w) => {
    assert.ok(J.ambiances[w] > 10 && fs.existsSync(file(`audio/ambiance-${w}.mp3`)), `Ambiance absente : ${w}`);
    assert.equal(J.musiques[w], J.musiques[w + "_tension"], `Les deux pistes de ${w} doivent avoir la même longueur : elles jouent ensemble.`);
  });
  Object.keys(J.musiques).concat(Object.keys(J.jingles)).forEach((n) => assert.ok(fs.existsSync(file(`audio/${n}.mp3`)), `Piste absente : ${n}`));
  /* une règle ne touche jamais au son : app.js tourne aussi sur le serveur */
  assert.ok(!/LuxSound/.test(read("app.js")), "app.js ne doit pas dépendre du son.");
  assert.match(read("server/static.js"), /\.mp3.*audio\/mpeg/);
  assert.match(src, /visibilitychange/, "Le son se tait quand la page est cachée.");
  assert.equal((read("index.html").match(/data-volumes/g) || []).length, 2, "Les volumes se règlent dans les Réglages et pendant la partie.");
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
  const position = (needle) => html.indexOf(`src="${needle}`);
  const scripts = ["data.js", "maps.js", "app.js", "anim3d.js", "heroes3d.js", "vie3d.js", "world3d.js", "render3d.js", "vfx3d.js", "board3d.js", "camera3d.js", "plans3d.js", "play3d.js", "game3d.js", "hud3d.js", "menu3d.js", "worlds.js", "showcase.js", "terrains.js", "creations.js", "prepa.js", "menufx.js", "draft.js", "decks.js", "versus.js", "victory.js", "tuto.js", "visite.js", "recit.js", "story.js", "banner.js", "shop.js", "phone.js", "record.js", "options.js", "sound.js"];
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
  figures.forEach((id) => ["or", "violet", "vert", "bleu"].forEach((skin) => assert.ok(fs.existsSync(file(`figurines/${id}-${skin}.webp`)), `Figurine absente : ${id} ${skin}`)));
  /* champions filmés : tous ceux de la V0.1, dans chaque couleur d'équipe, en images vraiment animées et légères */
  const filmed = JSON.parse(versus.match(/var FILMED = (\[.*?\]);/)[1]);
  assert.deepEqual(filmed.slice().sort(), JSON.parse(read("app.js").match(/VERSION_V01_CHAMPIONS = (\[.*?\]);/)[1]).sort());
  filmed.forEach((id) => ["", "-or", "-violet", "-vert", "-bleu"].forEach((skin) => ["repos", "joie"].forEach((move) => {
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
  ["name", "role", "hp", "atk", "mvt", "range", "ability"].forEach((k) => assert.ok(html.includes(`id="champ-${k}"`), `Élément absent : #champ-${k}`));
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
  const html = read("index.html"), phone = "@media (max-height: 520px) and (min-aspect-ratio: 5/4), (max-aspect-ratio: 5/4) {";
  ["sheet", "deck"].forEach((side) => assert.ok(html.includes(`data-side="${side}"`), `Onglet absent : ${side}`));
  ["showcase.css", "decks.css"].forEach((css) => {
    const block = read(css).split(phone)[1];
    assert.ok(block && block.includes("grid-area: panel"), `Réglage téléphone absent : ${css}`);
  });
  assert.ok(read("decks.js").includes('LuxShowcase.side("deck")'));
});

test("zones, conseils et places vides du menu Champions suivent les règles", () => {
  const context = vm.createContext({ console, Set, Array, Object, Math });
  const app = read("app.js"), fn = (name) => { const at = app.indexOf("function " + name + "("); return app.slice(at, app.indexOf("\n}\n", at) + 3); };
  vm.runInContext(read("data.js") + ";globalThis.GAME = GAME;function charById(id) { return GAME.characters.find((c) => c.id === id); }" +
    ["inStraightLine", "inScrabGelZone", "cazouInRange5", "championZones"].map(fn).join(""), context);
  const count = (id, key) => vm.runInContext(`(() => { const z = championZones("${id}")["${key}"]; let n = 0; for (let x = -9; x <= 9; x++) for (let y = -9; y <= 9; y++) if (z && z(x, y)) n++; return n; })()`, context);
  assert.deepEqual(["scrab", "cazou", "jay", "xixz", "ad"].map((id) => count(id, "ability")), [49, 25, 25, 9, 17]);
  assert.deepEqual([count("braut", "attack"), count("ad", "attack"), count("abyss", "move"), count("braut", "ability")], [4, 12, 13, 0]);
  context.GAME.characters.forEach((c) => assert.ok(vm.runInContext(`championZones("${c.id}").text`, context), `Zone sans texte : ${c.id}`));
  const role = (id) => context.GAME.characters.find((c) => c.id === id).role;
  const v01 = JSON.parse(app.match(/VERSION_V01_CHAMPIONS = (\[.*?\])/)[1]);
  assert.deepEqual(Object.keys(context.GAME.tips).sort(), v01.slice().sort());
  v01.forEach((id) => {
    const t = context.GAME.tips[id];
    assert.ok(t.plus && t.moins && t.avec.length === 2);
    t.avec.forEach((o) => assert.ok(v01.includes(o) && role(o) !== role(id), `Partenaire impossible : ${id} et ${o}`));
  });
});

test("les versions de couleur du menu existent dans la matière des héros", () => {
  const anim = read("anim3d.js");
  const offered = JSON.parse(read("menu3d.js").match(/var COLORS = (\[[^\]]*\])/)[1]);
  assert.match(read("index.html"), /id="champ-colors"/);
  assert.deepEqual(offered, ["", "or", "magenta"]);
  offered.filter(Boolean).forEach((skin) => assert.match(anim, new RegExp(`\\n    ${skin}: \\{`)));
  /* chaque équipe garde la même tenue du draft au plateau */
  const habit = (name, v) => [...read(name).match(new RegExp(`${v} = (\\{ A: [^}]*\\})`))[1].matchAll(/([A-D]): "-?([a-z]+)"/g)].map((m) => m[1] + m[2]).join(" ");
  assert.equal(habit("game3d.js", "TEAM_SKIN"), "Aor Bviolet Cvert Dbleu");
  [["draft.js", "SKIN"], ["versus.js", "SKIN"], ["menu3d.js", "HABIT"]].forEach(([f, v]) => assert.equal(habit(f, v), habit("game3d.js", "TEAM_SKIN"), `Tenue différente : ${f}`));
  ["vert", "bleu", "violet"].forEach((skin) => assert.match(anim, new RegExp(`\\n    ${skin}: \\{`)));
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

test("versus : aucun camp ne peut couvrir le bouton « Prêt » de l'autre", () => {
  const css = read("versus.css");
  assert.match(css, /^\.vs-side \{[^}]*pointer-events: none/m);
  assert.match(css, /\.vs-ready \{ pointer-events: auto; \}/);
});

test("accueil : barre des menus, choix du mode et bouton JOUER", () => {
  const html = read("index.html"), app = read("app.js");
  const bar = html.match(/<nav class="home-tabs"[\s\S]*?<\/nav>/)[0];
  assert.deepEqual([...bar.matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1]), ["Accueil", "Champions", "Terrains", "Histoire", "Boutique"]);
  /* Réglages : en tête de la barre, avec son nom, sur toutes les pages */
  assert.match(html, /id="game-settings-open" class="home-gear">[^\n]*<span>Réglages<\/span><\/button>\s*<nav class="home-tabs"/);
  assert.ok(!/\.home-gear[^{}]*\{[^}]*display: none/.test(read("phone.css")), "Réglages reste visible sur toutes les pages.");
  assert.match(read("app.js"), /settingsScreen\.classList\.add\("open"\);\s*settingsScreen\.querySelector\("\.settings-panel"\)\.scrollTop = 0;/, "Réglages s'ouvre toujours en haut.");
  const modes = [...html.matchAll(/role="radio" data-game-mode="([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(modes, JSON.parse(app.match(/var GAME_MODES = (\[[^\]]*\])/)[1]));
  ["play-mode", "play-modes", "home-play-main", "home-story", "home-profile", "game-settings-open", "home-fullscreen"].forEach((id) =>
    assert.equal(html.split(`id="${id}"`).length, 2, `Élément absent ou en double : #${id}`));
  /* plus rien ne cherche les éléments retirés de l'accueil */
  const all = fs.readdirSync(file(".")).filter((f) => /\.(js|css|html)$/.test(f) && !/three/.test(f)).map(read).join("\n");
  ["hero-change", "home-hero", "menu-arrow", "home-mode-", "home-stats-panel", "nav-menu-btn"].forEach((old) => assert.ok(!all.includes(old), `Reste de l'ancien accueil : ${old}`));
});

test("boutique : chaque article a un nom, un prix, un dessin, et rien ne donne de cristaux", () => {
  const src = read("shop.js"), art = read("banner.js"), shelves = vm.runInNewContext("(" + src.match(/var SHELVES = (\[[\s\S]*?\n {2}\]);/)[1] + ")");
  const list = (name) => JSON.parse(read("app.js").match(new RegExp("PROFILE_" + name + " = (\\[[^\\]]+\\])"))[1]);
  const lists = { frame: list("FRAMES"), back: list("BACKS"), avatar: list("AVATARS"), title: list("TITLES") };
  assert.deepEqual(Array.from(shelves, (s) => s.kind), ["color", "frame", "back", "avatar", "title"]);
  shelves.forEach((s) => s.items.forEach((it) => {
    assert.ok(it.price > 0 && Number.isInteger(it.price) && it.text, `Article incomplet : ${s.kind} ${it.id}`);
    if (s.kind !== "color") { assert.ok(lists[s.kind].includes(it.id)); assert.ok(art.includes(`${it.id}: { name:`) && art.includes(`won: sold("${s.kind}", "${it.id}")`), `Article sans serrure : ${s.kind} ${it.id}`); return; }
    assert.match(read("anim3d.js"), new RegExp("\\n {4}" + it.id + ": \\{\\n {6}tone:"));
    assert.ok(fs.existsSync(file(`figurines/visages-${it.id}.webp`)), `Visages absents : ${it.id}`);
    JSON.parse(src.match(/var HEROES = (\[.*?\]);/)[1]).forEach((id) => assert.ok(fs.existsSync(file(`figurines/${id}-${it.id}.webp`)), `Figurine absente : ${id} ${it.id}`));
  }));
  /* tout ce qui se vend dans la bannière est dans un rayon */
  [...art.matchAll(/won: sold\("(\w+)", "(\w+)"\)/g)].forEach((m) => assert.ok(shelves.find((s) => s.kind === m[1]).items.some((it) => it.id === m[2]), `Jamais en vente : ${m[1]} ${m[2]}`));
  /* décision de l'auteur : aucun cristal ne se gagne pour l'instant */
  assert.ok(!/crystals \+=/.test(src));
  const others = fs.readdirSync(file(".")).filter((f) => /\.(js|html)$/.test(f) && f !== "shop.js").map(read).join("\n");
  assert.ok(!others.includes("luxeriaShop"), "La bourse n'est tenue que par shop.js.");
});

test("en partie, un seul bouton de sortie : quitter, avec confirmation", () => {
  const html = read("index.html"), app = read("app.js");
  assert.match(html, /id="quit-btn"[^>]*>[\s\S]*?<span>Quitter<\/span>/);
  assert.match(html, /<div id="nav-menu" hidden>/);
  const quit = app.match(/function quitGame\(\) \{[\s\S]*?\n\}/)[0];
  assert.ok(quit.includes("onlineAskLeave()") && quit.includes("askConfirm(") && quit.includes("showHome()"));
  assert.match(read("hud3d.js"), /home: function \(\) \{ open = null; quitGame\(\); \}/);
});

test("en partie, ni barre du bas ni bouton « Commandes » : capacité et fin du tour au-dessus des vues, « Annuler » en haut à droite", () => {
  const html = read("index.html"), css = read("style3d.css"), hud = read("hud3d.js");
  const block = (id) => html.match(new RegExp(`\\n( *)<div id="${id}"[^>]*>[\\s\\S]*?\\n\\1</div>`))[0];
  assert.ok(block("hud-menu").includes('id="undo-btn"') && !block("hud-menu").includes('data-n="help"'));
  assert.ok(block("hud-tools").includes('data-n="help"'), "L'aide reste accessible depuis « Partie et réglages ».");
  assert.ok(block("hud-bar").includes('id="hud-slots"') && block("hud-bar").includes('id="next-turn"') && !block("hud-foot").includes("hud-bar"));
  assert.match(css, /#hud-bar \{ position: absolute; left: [^}]*bottom: calc\(var\(--views\)/);
  /* le téléphone garde ses propres commandes, sous les pouces */
  assert.match(read("phone.js"), /if \(phone\) \{ \$\("hud-foot"\)\.append\(\$\("hud-bar"\)\); \$\("hud-turnbtns"\)\.prepend\(\$\("undo-btn"\)\); \}/);
  /* un remplacement possible garde un bouton : sans lui, plus moyen de remplacer au doigt */
  assert.match(hud.match(/function card\(\) \{[\s\S]*?\n {2}\}/)[0], /S\.ready && acting\(\) \? slot\("swap"[\s\S]*?special\(t, c, A\)/);
  /* on se déplace et on attaque en touchant le plateau, sur tous les appareils */
  assert.ok(!/slot\("(?:move|attack)"/.test(hud), "« Déplacer » et « Attaquer » ne reviennent pas.");
});

test("en partie, les actions ne montrent jamais le champion d'un adversaire", () => {
  const hud = read("hud3d.js"), rival = hud.match(/function rival\(t\) \{ (.*) \}/)[1];
  const seen = new Function("t", "lanMode", "lanLocalTeam", "isAiTeam", rival), mine = () => "A", bot = (p) => p === "B", none = () => false;
  assert.deepEqual([seen({ player: "A" }, true, mine, none), seen({ player: "B" }, true, mine, none)], [false, true]);       // en ligne
  assert.deepEqual([seen({ player: "A" }, false, mine, bot), seen({ player: "B" }, false, mine, bot)], [false, true]);       // contre l'IA
  assert.equal(seen({ player: "B" }, false, mine, none), false);                                                             // même écran : chacun les siens
  assert.match(hud.match(/function card\(\) \{[\s\S]*?\n {2}\}/)[0], /on = !!t && !rival\(t\)/);
});

test("bannière : le jeu et le serveur acceptent les mêmes choix, tous dessinés et proposés", () => {
  const html = read("index.html"), art = read("banner.js"), rooms = require("../server/rooms.js");
  const list = (file, name) => JSON.parse(read(file).match(new RegExp(name + " = (\\[[^\\]]+\\])"))[1]);
  const part = (from, to) => art.slice(art.indexOf(from), art.indexOf(to));
  const parts = { AVATARS: ["avatar: { name", "frame: { name"], FRAMES: ["frame: { name", "back: { name"], BACKS: ["back: { name", "title: { name"], TITLES: ["title: { name", "/* ---------------- dessins"] };
  Object.keys(parts).forEach((name) => {
    const ids = list("app.js", "PROFILE_" + name), choices = part(...parts[name]);
    assert.deepEqual(list("server/rooms.js", "PROFILE_" + name), ids, name);
    ids.forEach((id) => assert.match(choices, new RegExp("\\b" + id + ": \\{ name:"), `Choix manquant : ${name} ${id}`));
  });
  list("app.js", "PROFILE_AVATARS").forEach((id) => assert.ok(html.includes(`<symbol id="avatar-${id}"`), `Dessin manquant : ${id}`));
  list("app.js", "PROFILE_FRAMES").slice(1).forEach((id) => assert.ok(art.includes(`"bn-frame-${id}"`), `Cadre manquant : ${id}`));
  list("app.js", "PROFILE_BACKS").forEach((id) => assert.ok(art.includes(`"bn-back-${id}"`), `Fond manquant : ${id}`));
  /* le serveur ne laisse passer que des choix connus */
  assert.deepEqual(rooms.cleanProfile({ name: " Nox ", avatar: "x", frame: "<b>", back: 3, title: "roi", star: "<img>" }), { name: "Nox", avatar: "bleu", frame: "aucun", back: "cristal", title: "aucun", star: null });
  assert.deepEqual(rooms.cleanProfile({ name: "Nox", avatar: "or", frame: "feu", back: "royaume", title: "facile", star: "se7en" }), { name: "Nox", avatar: "or", frame: "feu", back: "royaume", title: "facile", star: "se7en" });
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

test("icônes : chaque pierre taillée demandée existe, capacités de la V0.1 comprises", () => {
  const html = read("index.html"), has = (n) => assert.ok(html.includes(`<symbol id="ic-${n}"`), `Icône absente : ${n}`);
  [...html.matchAll(/href="#ic-([a-z-]+)"/g)].forEach((m) => has(m[1]));
  ["koga", "jay", "braut", "scrab", "ad", "abyss", "cazou", "prince", "vini", "xixz", "swap", "undo", "end", "menu", "tactical", "close", "first", "top"].forEach(has);
  assert.match(read("phone.css"), /\.phone \.gem, \.phone #hud \.ic\.gem \{ fill: none; stroke: none;/);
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
  ["", "-or", "-violet", "-vert", "-bleu"].forEach((skin) => {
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

test("l'arène à 4 équipes n'est jamais proposée à deux joueurs, ni un terrain aux départs bouchés", () => {
  /* une zone de quatre cases par équipe ; `gone` : cases mises en vide */
  const board = (rows, gone = []) => ({ cols: 15, rows, tiles: Array.from({ length: rows }, () => Array(15).fill(0)), voidCells: gone,
    startZones: Object.fromEntries("ABCD".slice(0, rows > 10 ? 4 : 2).split("").map((p, i) => [p, [5, 6, 7, 8].map((x) => [x, i * 3 + 2])])) });
  const app = read("app.js"), context = vm.createContext({ GAME: { maps: {
    map1: board(10), map4: board(15), bouchee: board(15, [[5, 5], [6, 5], [7, 5]]), petite: board(10, [[5, 5]])
  } } });
  vm.runInContext('const TEAMS = ["A", "B", "C", "D"];' + app.slice(app.indexOf("function mapDefHasFourZones("), app.indexOf("function currentMode()")), context);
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
    activeTeams: () => context.teams, isAiTeam: (p) => context.ai.includes(p), playerLook: () => ({ name: "Nox", avatar: "techno" }),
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
    lanLocalTeam: () => "B", state: { turnCount: 5, decks: { A: ["braut"], B: ["jay"] }, score: { "A:braut": { d: 7, h: 0, k: 2 } } }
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
  assert.deepEqual([c.heroes.braut.played, c.heroes.braut.win, c.heroes.braut.k, c.heroes.braut.d, c.heroes.jay.win, c.heroes.jay.k], [4, 2, 8, 28, 1, 0]);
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

test("Spectacle : les effets de combat ne décident de rien et ne bloquent jamais la partie", () => {
  const view = read("game3d.js"), app = read("app.js"), host = read("server/host.js"), html = read("index.html");
  for (const name of ["fxBuild", "fxKnockout", "watchOpening", "openingStep", "endOpening", "fightCry", "duskStep", "fireworks"]) assert.match(view, new RegExp("function " + name + "\\("), name);
  assert.match(html, /id="b3d-fight"[\s\S]{0,80}Combat !/);
  /* l'ordinateur et le chronomètre patientent pendant le survol, sans pouvoir rester bloqués */
  assert.match(app, /async function openingPause\(\)[\s\S]{0,420}i < 60 && window\.LuxView && LuxView\.opening/);
  assert.match(app, /LuxView\.changing \|\| LuxView\.opening/);
  assert.match(host, /clock\.open = clock\.key === "turn1" \+ activeTeams\(\)\[0\] \? OPENING_MS : 0/);
  /* la fenêtre du remplaçant attend la chute, 3 s au plus */
  assert.match(app, /i < 60 && window\.LuxView && LuxView\.falling/);
  assert.match(host, /later: o\.later/);
  /* mouvement réduit ou cinématiques coupées : pas de survol */
  assert.match(view, /if \(calmMotion \|\| !opts\.cine\) \{ fightCry\(\); return; \}/);
});

test("Pat, le robot guide, remplace la fiole partout", () => {
  const html = read("index.html"), tuto = read("tuto.js"), film = read("tools/figurines/pat.html");
  assert.ok(!/guide-bottle|tuto-bottle/.test(html + tuto + read("tuto.css")), "Il reste une fiole dans le guide.");
  assert.match(html, /id="home-learn"[^\n]*pat-petit\.webp/);
  assert.match(html, /id="avatar-guide"[\s\S]{0,140}pat-photo\.webp/);
  assert.match(html, /id="tuto-guide"[\s\S]{0,120}<canvas class="tuto-pat" width="200" height="210"/);
  /* la planche a les dimensions que lit le guide : douze images de 200 × 210 par ligne, deux lignes par geste */
  const size = (name) => { const b = fs.readFileSync(file("figurines/" + name)); assert.equal(b.toString("latin1", 12, 16), "VP8X", name); return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]; };
  assert.deepEqual(size("pat.webp"), [12 * 200, 8 * 210]);
  assert.deepEqual(size("pat-petit.webp"), [120, 126]);
  assert.deepEqual(size("pat-photo.webp"), [272, 272]);
  assert.match(film, /W = 200, H = 210, COLS = 12, FRAMES = 24, HOLD = \[6, 18\], MOVES = \["calme", "montre", "content", "pense"\]/);
  assert.match(tuto, /ROW = \{ calme: 0, montre: 2, content: 4, pense: 6 \}, FRAMES = 24, HOLD = 6, BACK = 18/);
});

test("Apprendre à jouer : une seule partie avec SCRAB, sans toucher à la partie ni aux statistiques", () => {
  const html = read("index.html"), app = read("app.js"), tuto = read("tuto.js");
  ["home-learn", "tuto-dialog", "tuto-guide", "tuto-mark", "tuto-shade", "tuto-next", "tuto-quit", "settings-learn", "settings-learn-open"].forEach((id) => assert.ok(html.includes(`id="${id}"`), id));
  assert.equal((tuto.match(/^      name: "/gm) || []).length, 6, "Six passages attendus.");
  const body = (name) => app.slice(app.indexOf("function " + name + "("), app.indexOf("\n}", app.indexOf("function " + name + "(")));
  ["save", "saveGameStats", "turnTimerShouldRun", "renderBoard"].forEach((name) => assert.match(body(name), /tutorial/, name));
  ["cellClick", "attackAt", "handleTokenClick", "useAbility", "endPlayerTurn"].forEach((name) => assert.ok(tuto.includes(`guard("${name}"`), name));
  assert.match(read("play3d.js"), /LuxTuto\.wants\(body\.x, body\.y\)\) return body/, "Toucher le corps du champion demandé doit compter, même devant une case verte.");
  assert.match(tuto, /wants: wants/);
  /* Aucun mur ne doit couper la vue entre SCRAB et XIXZ : on croirait l'attaque bloquée. */
  const cotes = JSON.parse(tuto.match(/BETWEEN = (\[[^\]]+\])/)[1]), lieu = { console };
  lieu.window = lieu;
  vm.runInNewContext(read("data.js") + "\n" + read("maps.js") + "\n;this.murs = GAME.maps.map1.edgesWalls;", lieu);
  cotes.forEach((c) => assert.ok(lieu.murs.includes(c), "Le muret à retirer n'existe plus sur la carte : " + c));
  const reste = lieu.murs.filter((m) => !cotes.includes(m)).map((m) => m.split(/[,-]/).map(Number));
  const croise = (a, b) => reste.find(([x1, y1, x2, y2]) => {
    /* le mur est le côté commun aux deux cases ; on regarde où la ligne a → b le franchit */
    const debout = y1 === y2, t = debout ? ((x1 + x2) / 2 - a[0]) / (b[0] - a[0]) : ((y1 + y2) / 2 - a[1]) / (b[1] - a[1]);
    return t >= 0 && t <= 1 && Math.abs(debout ? a[1] + t * (b[1] - a[1]) - y1 : a[0] + t * (b[0] - a[0]) - x1) <= 0.5;
  });
  [[5, 6], [6, 6], [6, 4]].forEach((ici) => assert.equal(croise(ici, [8, 4]), undefined, "Un mur sépare SCRAB de XIXZ depuis " + ici));
  /* « Pas en diagonale » : SCRAB (6,6) et XIXZ (8,4) le sont alors vraiment. */
  [...tuto.matchAll(/tok\("B", "xixz", (\d+), (\d+)/g)].forEach((m) => assert.deepEqual([+m[1], +m[2]], [8, 4]));
  assert.match(tuto, /calm\(false\);\s*setActiveMap\(HOME_MAP\)/, "En quittant les leçons, la carte doit retrouver son feu et ses cases spéciales.");
  assert.match(read("tuto.css"), /\.tuto-on:not\(\[data-tuto="6"\]\)/, "Le 3 contre 3 a l'interface complète.");
  const v01 = app.match(/VERSION_V01_CHAMPIONS = \[([^\]]+)\]/)[1], used = [...tuto.matchAll(/tok\("[AB]", "(\w+)"/g)].map((m) => m[1]);
  assert.ok(used.length >= 7);
  used.forEach((id) => assert.ok(v01.includes(`"${id}"`), `${id} n'est pas dans la V0.1 : il n'a rien à faire dans les leçons.`));
  const suite = tuto.match(/function onward\(\) \{[\s\S]*?\n  \}/)[0] + tuto.match(/function chapter\(n\) \{[\s\S]*?\n  \}/)[0];
  assert.doesNotMatch(suite, /start\(|shade|scene\(|\.set\(/, "D'un passage à l'autre, rien ne se recharge et aucun écran ne coupe la partie.");
  const poses = [...tuto.matchAll(/^      set: function \(\) \{(.*)\},?$/gm)].map((m) => m[1]);
  assert.equal(poses.length, 6);
  poses.forEach((p) => assert.match(p, /scene\(\[scrab\(/, "SCRAB du début à la fin."));
  const equipe = (nom) => (tuto.match(new RegExp("function " + nom + "\\(\\w*\\) \\{(.*)\\}"))[1].match(/tok\(/g) || []).length;
  assert.deepEqual([1 + equipe("friends"), equipe("foes")], [3, 3], "La partie finit en 3 contre 3.");
  assert.match(read("game3d.js"), /warm: function/);
  assert.ok(html.includes('id="tuto-goal"') && /première façon de gagner[^\n]*ask: true/.test(tuto) && /La deuxième : détruire[^\n]*ask: true, cell/.test(tuto), "Les deux façons de gagner sont montrées avant le 3 contre 3, puis restent affichées.");
  assert.match(tuto, /function advise\(\)[\s\S]*act: "end"/, "Le guide dit quand finir son tour.");
  assert.match(app, /luxeriaTuto[^;]*done >= 6/, "La photo du guide se gagne avec la partie guidée.");
});

test("nouveau joueur : didacticiel obligatoire, puis Pat présente le menu", () => {
  const tuto = read("tuto.js"), visite = read("visite.js"), html = read("index.html"), css = read("phone.css");
  const neuf = (p, c, etat, histoire) => {
    const box = { p, garde: null };
    const code = tuto.match(/\(function \(\) \{\n    var p = progress\(\), c = loadCareer\(\)[\s\S]*?\n  \}\)\(\);/)[0];
    vm.runInNewContext(code, { COUNT: 6, state: etat, localStorage: { getItem: () => histoire }, progress: () => p, loadCareer: () => c, keep: (v) => { box.garde = v.must; } });
    return box.garde;
  };
  const rien = { played: 0, open: null };
  assert.equal(neuf({ done: 0 }, rien, {}, null), true, "Première ouverture : obligatoire.");
  assert.equal(neuf({ done: 6 }, rien, {}, null), false);
  assert.equal(neuf({ done: 0 }, { played: 2, open: null }, {}, null), false, "Il a déjà joué : rien ne change pour lui.");
  assert.equal(neuf({ done: 0 }, rien, { session: {} }, null), false);
  assert.equal(neuf({ done: 0 }, rien, {}, "{}"), false);
  assert.equal(neuf({ done: 3, must: true }, { played: 5, open: null }, {}, null), null, "Décidé une seule fois.");
  assert.match(tuto, /getElementById\("tuto-quit"\)\.hidden = owed\(\)/);
  assert.match(tuto, /"cancel", function \(e\) \{ if \(owed\(\)\) e\.preventDefault/);
  assert.match(tuto, /console\.error\(e\); keep\(\{ must: false \}\); leave\(\)/, "Une panne du didacticiel ne doit enfermer personne.");
  assert.ok(html.includes('id="visite-dialog"'));
  assert.match(css, /#visite-dialog::backdrop \{[^}]*backdrop-filter: none/, "Ce que Pat montre doit rester net.");
  /* tout ce que Pat éclaire existe dans la page ou dans le code qui la dessine */
  const pages = html + ["showcase.js", "terrains.js", "shop.js", "draft.js", "app.js"].map(read).join("\n");
  [...visite.slice(visite.indexOf("var TOUR"), visite.indexOf("function online()")).matchAll(/["' ]([#.])([a-z][\w-]+)/g)].forEach((m) => assert.ok(pages.includes(m[2]), "Introuvable : " + m[1] + m[2]));
  assert.equal((visite.match(/\{ menu: \d/g) || []).length, 8);
});

test("IA : deux niveaux, et le Confirmé suit les conseils par champion", (t) => {
  const { createEngine } = require("../server/engine");
  assert.deepEqual([...read("prepa.js").match(/var LEVELS = \{([\s\S]*?)\n  \};/)[1].matchAll(/^\s*(\w+): \{ name:/gm)].map((m) => m[1]), ["intermediaire", "confirme"], "Niveaux proposés avant la partie.");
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
  /* Intermédiaire : un champion loin de ses alliés coûte des points, un champion à deux pas non */
  const apart = (x) => run(`state.tokens = [["A","braut",1,5],["B","vini",10,5],["B","jay",${x},5]].map(function (t) { return { id: t[0] + "-" + t[1], player: t[0], charId: t[1], x: t[2], y: t[3], hp: 8, dead: false, cd: 9, buffs: {}, poison: 0, stunned: 0 }; });
    var c = AI_DIFF.intermediaire; return aiEvaluate(state, "B", c.aggro, Object.assign({}, c, { group: 0 })) - aiEvaluate(state, "B", c.aggro, c);`);
  assert.ok(Math.abs(apart(8)) < 1e-9 && apart(4) > 4, "L'Intermédiaire garde ses champions groupés.");
  /* Confirmé : positions d'une partie analysée avec l'utilisateur (carte Royaume, objectif B en 12,4) */
  const royaume = (round, hp, list) => run(`setActiveMap("map2"); state = defaultState(); state.mode = "classic"; state.phase = "playing"; state.turn = "B"; state.turnCount = ${round};
    state.shrinkStep = activeShrinkSchedule().filter(function (e) { return e.round <= ${round}; }).length;
    state.objectivePos = { A: { x: 0, y: 4 }, B: { x: 12, y: 4 } }; state.objectives = { A: 12, B: ${hp} }; aiTempo = { hits: 0, since: ${round}, wait: 0 };
    state.tokens = ${JSON.stringify(list)}.map(function (t) { return { id: t[0] + "-" + t[1], player: t[0], charId: t[1], x: t[2], y: t[3], hp: t[4], cd: t[5] || 0, dead: false, buffs: {}, poison: 0, stunned: 0 }; });
    var q = aiChoosePlan("B", "confirme"); var u = aiTok(state, "B-abyss"), to = q && q.tokenId === u.id && (q.retreat || q.to) || [u.x, u.y];
    return { id: q && q.tokenId, target: q && q.target, abyss: to };`);
  p = royaume(18, 10, [["A", "ad", 13, 4, 4], ["A", "prince", 1, 5, 10], ["A", "braut", 3, 3, 11], ["B", "jay", 13, 3, 9, 3], ["B", "abyss", 12, 6, 12, 3], ["B", "scrab", 12, 3, 8, 3]]);
  assert.deepEqual([p.id, p.target], ["B-abyss", [13, 4]], "ABYSS élimine celui qui frappe l'objectif.");
  p = royaume(15, 14, [["A", "ad", 12, 6, 8], ["A", "prince", 1, 5, 10], ["A", "braut", 2, 3, 11], ["B", "jay", 13, 3, 9, 3], ["B", "abyss", 11, 3, 12, 3], ["B", "scrab", 12, 3, 8, 3]]);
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

test("ABYSS : la recharge de la Solidification ne démarre qu'une fois l'attaque reçue", (t) => {
  const game = require("../server/engine").createEngine({ mode: "classic", version: "v0.1", turnSeconds: 15, send() {} });
  t.after(() => game.dispose());
  const run = (code) => JSON.parse(vm.runInContext(`JSON.stringify((() => { ${SCENE} ${code} })())`, game.context));
  assert.deepEqual(run(`return [charById("abyss").hp, charById("scrab").atk];`), [12, 2], "réglages voulus par l'utilisateur");
  assert.deepEqual(run(`sc([["A","abyss",3,3],["A","jay",1,1],["B","koga",4,3],["B","ad",12,3]]);
    const a = tokenById("Aabyss"), k = tokenById("Bkoga"), seen = [];
    useAbility("Aabyss"); seen.push(a.cd, a.buffs.abyss);
    for (let i = 0; i < 4; i++) endPlayerTurn();
    seen.push(state.turn, a.cd, abilityStatus(a).ready, /Déjà solidifié/.test(abilityStatus(a).reason));
    useAbility("Aabyss"); seen.push(a.abilityUsed);
    applyDamageToToken(a, 1, null, { terrain: true }); seen.push(a.cd, a.buffs.abyss);        // le feu n'use rien
    const twin = aiLightClone(state), w = twin.tokens.find((x) => x.id === "Aabyss"); aiApplyDamage(twin, w, 2, twin.tokens.find((x) => x.id === "Bkoga")); seen.push(w.cd, w.buffs.abyss);
    applyDamageToToken(a, 2, k); seen.push(a.cd, a.buffs.abyss, a.hp);
    endPlayerTurn(); endPlayerTurn(); seen.push(a.cd); return seen;`),
  [0, true, "A", 0, false, true, false, 0, true, 6, false, 6, false, 10, 5]);
});

test("VINI : la recharge du Reflet ne démarre qu'une fois l'attaque renvoyée", (t) => {
  const game = require("../server/engine").createEngine({ mode: "classic", version: "v0.1", turnSeconds: 15, send() {} });
  t.after(() => game.dispose());
  const run = (code) => JSON.parse(vm.runInContext(`JSON.stringify((() => { ${SCENE} ${code} })())`, game.context));
  assert.deepEqual(run(`sc([["A","vini",3,3],["A","jay",1,1],["B","koga",4,3],["B","ad",12,3]]);
    const v = tokenById("Avini"), k = tokenById("Bkoga"), seen = [];
    useAbility("Avini"); seen.push(v.cd, v.buffs.vini);
    for (let i = 0; i < 4; i++) endPlayerTurn();
    seen.push(state.turn, v.cd, abilityStatus(v).ready, /Déjà prêt/.test(abilityStatus(v).reason));
    useAbility("Avini"); seen.push(v.abilityUsed);
    applyDamageToToken(v, 1, null, { terrain: true }); seen.push(v.cd, v.buffs.vini);        // le feu ne renvoie rien
    const twin = aiLightClone(state), w = twin.tokens.find((x) => x.id === "Avini"); aiApplyDamage(twin, w, 2, twin.tokens.find((x) => x.id === "Bkoga")); seen.push(w.cd, w.buffs.vini);
    applyDamageToToken(v, 2, k); seen.push(v.cd, v.buffs.vini, v.hp, k.hp);
    endPlayerTurn(); endPlayerTurn(); seen.push(v.cd); return seen;`),
  [0, true, "A", 0, false, true, false, 0, true, 5, false, 5, false, 7, 8, 4]);
});

test("BRAUT : la vue 3D sait que la frappe est chargée, contre un champion seulement", (t) => {
  const game = require("../server/engine").createEngine({ mode: "classic", version: "v0.1", turnSeconds: 15, send() {} });
  t.after(() => game.dispose());
  const heavy = (foe, charged) => JSON.parse(vm.runInContext(`JSON.stringify((() => { ${SCENE} sc([["A","braut",${foe ? 3 : 13},${foe ? 3 : 4}],["B","xixz",4,3]]);
    const seen = [], old = luxAnim; luxAnim = (k, d) => { if (k === "attack") seen.push(d.heavy); };
    const b = tokenById("Abraut"); b.buffs.braut = ${charged}; selectedTokenId = b.id; attackAt(${foe ? "4, 3" : "14, 4"}); luxAnim = old; busy = false;
    return seen.concat(!!b.buffs.braut); })())`, game.context));
  assert.deepEqual([heavy(true, true), heavy(true, false), heavy(false, true)], [[true, false], [false, false], [false, true]]);
  assert.ok(!/a\.tok\.buffs\.braut/.test(read("heroes3d.js")), "L'effet est déjà consommé quand le geste commence.");
});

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
  assert.deepEqual(run(`sc([["A","scrab",3,3],["A","ad",2,3],["A","cazou",2,5],["B","braut",12,3]]); state.reserve.A = [{ charId: "abyss", hp: 12 }];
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
    ["terrain", "vue"].forEach((n) => assert.ok(fs.existsSync(file(`${n}-${l.lieu}.webp`)), `Photo absente : ${n}-${l.lieu}`));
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
  ["data.js", "maps.js", "app.js", "recit.js", "story.js"].forEach((f) => vm.runInContext(read(f), context));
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
      f.foes.forEach((t) => { if (t.length !== (f.siege ? 4 : size[f.mode]) || !teamRolesUnique(t) || t.some((id) => !D.CAST.includes(id))) bad.push("adversaires " + where + " : " + t); });
      if (!f.foes.flat().includes(f.chief) || group.includes(f.chief)) bad.push("chef " + where + " : " + f.chief);
      if (new Set(group.map(charRole)).size < f.size) bad.push("groupe trop petit " + where);
      if (i === 11 && f.foes[0].some((id) => group.includes(id))) bad.push("recrue en finale " + where);
      if (i % 3 !== 2 || i === 11) { walk(side, group, i + 1); return; }
      const C = D.choices(r, side);
      if (C.length !== 2 || C.some((id) => group.includes(id) || !f.foes.some((t) => t.includes(id)))) bad.push("recrues " + where + " : " + C);
      C.forEach((id) => walk(side, group.concat(id), i + 1));
    };
    walk("art", D.SIDES.art.team, 0); walk("bete", D.SIDES.bete.team, 0);
    return bad;`);
  assert.deepEqual(bad, []);
  const plan = run("return LuxStory.data.FIGHTS.map((f) => [f.mode, f.level, !!f.mods, !!f.siege, f.crystal || ''].join())");
  assert.deepEqual([plan[2], plan[4], plan.slice(6, 9).map((p) => p.split(",")[4]), plan[11], plan.filter((p) => p.includes("true")).length],
    ["classic,confirme,false,true,", "rampage,intermediaire,true,false,", ["vie", "feu", "pierre"], "rampage,extreme,false,false,", 2]);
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
  assert.deepEqual(go(11, six, "A"), [11, false, true, 1, "Merci !", true]);
  assert.deepEqual(go(11, six, "A", true), [11, false, true, 2, "Trop facile !", true]);
});

test("Histoire : les chapitres finis ouvrent les cadres, même après avoir recommencé", () => {
  const run = storyPage();
  const chapters = (data) => run(`localStorage.setItem("luxeriaStory", JSON.stringify(${JSON.stringify(data)})); return LuxStory.chapters();`);
  const art = (fight, pick) => ({ runs: { art: { fight, group: ["prince", "koga", "vini", "xixz", "ad"].slice(0, 3 + Math.floor(fight / 3)), pick } } });
  assert.deepEqual([chapters({}), chapters(art(2, false)), chapters(art(2, true)), chapters(art(3)), chapters(art(6)), chapters(art(8, true))], [0, 0, 1, 1, 2, 3]);
  assert.equal(chapters({ done: { art: 0, bete: 1 } }), 4);
});

test("Histoire : les mods sont annoncés, et n'abîment ni la carte ni les passages", () => {
  const run = storyPage();
  const out = run(`
    setActiveMap("map1"); state = defaultState(); state.mode = "rampage"; state.phase = "playing"; state.story = { side: "art", fight: 4, mods: true, plus: 0 };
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

test("Histoire : ce qui est montré avant un changement de terrain est bien ce qui arrive", () => {
  const run = storyPage();
  const bad = run(`
    const bad = [], T = (p, id, x, y) => ({ id: p + id, player: p, charId: id, x, y, hp: 99, dead: false, cd: 0, buffs: {}, poison: 0, stunned: 0 });
    for (let n = 0; n < 6; n++) {
      setActiveMap("map2"); state = defaultState(); state.mode = "rampage"; state.phase = "playing"; state.story = { side: "art", fight: 2, mods: true, plus: 0 };
      state.tokens = [T("A", "koga", 1, 4), T("A", "prince", 1, 5), T("A", "vini", 1, 6), T("B", "xixz", 13, 4), T("B", "ad", 13, 5)];
      for (state.turnCount = 2; state.turnCount <= 10; state.turnCount++) {
        const told = state.story.next;
        if (told && told.kind === "swap") state.tokens[state.turnCount % state.tokens.length].dead = true;      // éliminé depuis l'annonce
        const plan = told && told.kind === "swap" ? swapPlan(told) : [], old = mapWalls().slice();
        storyRound();
        plan.forEach((m) => { const t = tokenById(m.id); if (t.x !== m.x || t.y !== m.y) bad.push("flèche fausse"); });
        if (plan.length && plan.length !== state.tokens.filter((t) => !t.dead).length) bad.push("champion oublié");
        if (told && told.kind === "walls") {
          if (told.walls.join() !== mapWalls().join()) bad.push("murs annoncés différents");
          const gone = old.filter((k) => !mapWalls().includes(k)).length;
          if (!gone || gone > Math.ceil(old.length / 3)) bad.push("trop de murs bougent : " + gone);
        }
      }
    }
    return Array.from(new Set(bad));`);
  assert.deepEqual(bad, []);
});

test("Défaite : le combat à 4 équipes s'arrête dans l'histoire, et laisse le choix contre l'IA", () => {
  const run = storyPage();
  const bad = run(`
    const bad = [], T = (p, id, x, y) => ({ id: p + id, player: p, charId: id, x, y, hp: 5, dead: false, cd: 0, buffs: {}, poison: 0, stunned: 0 });
    const ready = (story) => {
      setActiveMap("map4"); state = defaultState(); state.mode = "quad"; state.phase = "playing"; if (story) state.story = { side: "art", fight: 5 };
      state.decks = { A: ["koga"], B: ["xixz"], C: ["braut"], D: ["ad"] };
      setAiTeams(["B", "C", "D"]);
      state.tokens = [T("A", "koga", 1, 1), T("B", "xixz", 13, 4), T("C", "braut", 5, 12), T("D", "ad", 2, 9)];
    };
    const fall = () => { applyDamageToToken(tokenById("Akoga"), 99, tokenById("Cbraut")); pendingDeathTile = null; checkTeamWipe(); };
    ready(true); fall();
    if (state.winner !== "C") bad.push("histoire : " + state.winner);
    let s = matchSummary();
    if (s.lose !== "A" || s.out || s.best.team !== "A") bad.push("bilan de l'histoire");
    ready(false); fall();
    if (state.winner) bad.push("contre l'IA, les autres doivent pouvoir continuer");
    if (!playerOut()) bad.push("le choix n'est pas proposé");
    s = matchSummary();
    if (!s.out || s.lose !== "A" || s.winner !== "C") bad.push("bilan pendant la partie");
    watchOn();
    if (playerOut() || state.winner) bad.push("regarder la suite");
    state.winner = "C"; if (matchSummary().lose) bad.push("la défaite se rejoue"); state.winner = null;
    ready(false); state.tokens.filter((t) => t.player === "B" || t.player === "C" || t.player === "D").forEach((t) => { t.dead = true; }); playerOut(); checkTeamWipe();
    if (state.winner !== "A" || matchSummary().lose) bad.push("une victoire n'est pas une défaite");
    ready(false); setAiTeams([]); fall();
    if (playerOut()) bad.push("plusieurs joueurs sur le même écran");
    return bad;`);
  assert.deepEqual(Array.from(bad), []);
});

test("Histoire : au niveau difficile, les adversaires ont 1 PV de plus, soignables, et une partie normale l'ignore", () => {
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

test("Histoire : chaque combat a son récit, quel que soit le chemin de recrues", () => {
  const run = storyPage();
  assert.deepEqual(run(`
    const D = LuxStory.data, bad = [], quote = /^([a-z]+|\\{\\w+\\}):/, all = [];
    const walk = (side, group, i) => {
      if (i > 11) return;
      const T = LuxRecit.FIGHTS[side][i], where = side + " " + i + " " + group, rivals = D.fightOf({ fight: i, group }, side).foes.flat();
      if (!T || T.before.length !== 2 || !T.after.length || !T.clue) { bad.push("récit absent " + where); return; }
      T.before.flat().concat(T.after, T.clue).forEach((l) => {
        const m = quote.exec(l), id = m && D.face(m[1], group), text = D.told(l, group);
        all.push(text);
        if (/undefined/.test(text) || /[{}]/.test(m ? D.told(l.slice(m[0].length), group) : text)) bad.push("nom inconnu " + where + " : " + l);
        if (m && !D.CAST.includes(id)) bad.push("qui parle ? " + where + " : " + l);
        if (m && m[1] === "{garde}" && group.includes(id)) bad.push("gardien déjà recruté " + where);
        if (m && !group.includes(id) && m[1] !== "{garde}" && !rivals.includes(id)) bad.push("absent du combat " + where + " : " + id);
      });
      if (i % 3 !== 2 || i === 11) { walk(side, group, i + 1); return; }
      D.choices({ fight: i, group }, side).forEach((id) => walk(side, group.concat(id), i + 1));
    };
    walk("art", D.SIDES.art.team, 0); walk("bete", D.SIDES.bete.team, 0);
    const films = [LuxRecit.INTRO].concat(LuxRecit.CHAPTERS.art, LuxRecit.CHAPTERS.bete, LuxRecit.ENDS.art, LuxRecit.ENDS.bete).flat();
    if (all.concat(films.map((s) => s.t)).some((t) => /jamais eu de roi|inventé/.test(t))) bad.push("secret dévoilé");
    return bad;`), []);
});

test("Histoire : un combat gagné reste à relire, et le rejouer ne change rien à la progression", () => {
  const run = storyPage();
  assert.deepEqual(run(`
    const get = () => JSON.parse(localStorage.getItem("luxeriaStory")), team = ["prince", "koga", "vini"];
    const win = (story) => { state = defaultState(); state.winner = "A"; state.turnCount = 9; state.decks.A = team.slice(); state.story = story; LuxStory.ended(); };
    localStorage.setItem("luxeriaStory", JSON.stringify({ runs: { art: { fight: 0, group: team } } }));
    win({ side: "art", fight: 0, hard: false });
    const first = get();
    win({ side: "art", fight: 1, hard: false, replay: true });
    const after = get();
    localStorage.setItem("luxeriaStory", JSON.stringify({ runs: {}, done: { art: 1 }, log: { art: "abîmé" } }));
    return [first.log.art[0], first.runs.art.fight, after.runs.art.fight, after.log.art[1], LuxStory.data.groupAt("art", 11).length, LuxStory.data.groupAt("bete", 4).length];`),
    [{ t: 9, team: ["prince", "koga", "vini"], group: ["prince", "koga", "vini"], hard: false, star: true }, 1, 1, null, 6, 4]);
});

/* Un combat de l'histoire prêt à jouer, champions posés. */
const fight = (story, mode, tokens) => `
  setActiveMap("map1"); state = defaultState(); state.mode = "${mode}"; state.phase = "playing"; state.turnCount = 1; state.story = ${JSON.stringify(story)};
  const T = (p, id, x, y, hp) => { const t = { id: p + id, player: p, charId: id, x, y, dead: false, cd: 3, buffs: {}, poison: 0, stunned: 0 }; t.hp = hp || hpMax(t); return t; };
  state.tokens = [${tokens}];`;

test("Histoire : le siège se gagne en tenant la porte, et se perd avec elle", () => {
  const run = storyPage();
  assert.deepEqual(run(`
    const D = LuxStory.data, group = D.SIDES.art.team, f = D.fightOf({ fight: 2, group }, "art");
    setAiTeams(["B"]);
    startStory({ mode: f.mode, map: f.map, level: f.level, teams: { A: group, B: f.foes[0] }, starters: group, story: { side: "art", fight: 2, siege: f.siege, chief: f.chief } });
    startGame();
    const stage = [state.placingStage, state.objectives.A, !!state.objectivePos.A, state.objectivePos.B, state.reserve.A.length, state.reserve.B.length];
    const own = freeSpawnCells("A"); group.forEach((id, i) => placeAt(own[i][0], own[i][1]));
    const foes = freeSpawnCells("B"); [0, 1, 2].forEach((i) => placeAt(foes[i][0], foes[i][1]));
    const acts = [state.phase, maxActionsPerTurn(), currentActionsLeft()];
    state.turn = "B"; acts.push(maxActionsPerTurn());
    for (let i = 0; i < f.siege.rounds; i++) { if (state.winner) return "trop tôt " + i; state.turn = "B"; endPlayerTurn(); }
    const held = [state.winner, matchSummary().how];
    state.winner = null; state.turnCount = 2; state.objectives.A = 2;
    strikeObjective(state.tokens.find((t) => t.player === "B"), 3); checkWinnerFromObjective("B");
    return [stage, acts, held, [state.winner, matchSummary().how]];`),
    [["champion", 14, true, null, 0, 1], ["playing", 1, 1, 2], ["A", "La porte a tenu jusqu'au bout."], ["B", "La porte est tombée."]]);
});

test("Histoire : chaque cristal a son pouvoir, et seulement du côté adverse", () => {
  const run = storyPage(), at = "state.objectivePos.A = { x: 2, y: 4 }; state.objectivePos.B = { x: 12, y: 4 };";
  assert.deepEqual(run(fight({ crystal: "vie" }, "classic", 'T("B","xixz",12,5,5), T("B","scrab",6,4,5), T("A","koga",12,3,5)') + at + "state.turnCount = 2; storyRound(); return state.tokens.map((t) => t.hp);"), [6, 5, 5]);
  assert.deepEqual(run(fight({ crystal: "pierre" }, "classic", 'T("B","xixz",12,5), T("A","braut",11,4), T("A","jay",10,4)') + at + `
    const [guard, braut, jay] = state.tokens, seen = [previewDamage(braut, null), previewDamage(jay, null)];
    strikeObjective(braut, 4); seen.push(state.objectives.B);
    guard.x = 5; seen.push(previewDamage(braut, null)); strikeObjective(braut, 4); seen.push(state.objectives.B);
    strikeObjective(guard, 3); return seen.concat(state.objectives.A);`), [3, 1, 17, 4, 13, 17]);
  assert.deepEqual(run(fight({ crystal: "feu" }, "classic", 'T("B","xixz",9,8), T("A","koga",2,2)') + at + `
    const seen = [];
    for (state.turnCount = 2; state.turnCount <= 7; state.turnCount++) { storyRound(); seen.push([!!state.story.next, state.specialCells.length > 3 && state.specialCells.every((c) => c.type === "fire" && distanceCheb(c.x, c.y, 12, 4) === 1)]); }
    return seen;`), [[true, false], [false, true], [false, false], [true, false], [false, true], [false, false]]);
});

test("Histoire : les gardiens du cristal de feu ne se posent pas dans son feu, sauf nécessité", () => {
  const run = storyPage(), at = "state.objectivePos.A = { x: 2, y: 4 }; state.objectivePos.B = { x: 12, y: 4 };";
  assert.deepEqual(run(`
    const D = LuxStory.data, group = ["prince", "koga", "vini", "xixz", "ad"], f = D.fightOf({ fight: 7, group }, "art"), seen = [];
    startStory({ mode: f.mode, map: f.map, level: f.level, teams: { A: group, B: f.foes[0] }, starters: group.slice(0, 3), story: { side: "art", fight: 7, crystal: f.crystal, chief: f.chief } });
    startGame();
    const near = (c) => distanceCheb(c[0], c[1], 12, 4) <= 1;
    state.objectivePos.B = { x: 12, y: 4 }; state.placingPlayer = "B"; state.placingStage = "champions";
    for (let i = 0; i < 3; i++) { const c = aiChoosePlacementCell(); seen.push(near(c)); state.tokens.push({ id: "B" + i, player: "B", charId: "scrab", x: c[0], y: c[1], hp: 8, dead: false, buffs: {} }); }
    seen.push(near(aiPickSpawnCell("B")));
    seen.push(awayFromCrystal("B", [[12, 3]]).length, awayFromCrystal("A", [[12, 3], [1, 1]]).length);
    state.story.crystal = "vie"; seen.push(crystalRing().length);
    return seen;`), [false, false, false, false, 1, 2, 0], "Placement et remplaçants.");
  assert.deepEqual(run(fight({ crystal: "feu" }, "classic", 'T("B","xixz",11,4), T("B","scrab",14,8), T("A","koga",5,4)') + at + `
    state.turn = "B"; const spot = (w) => { AI_W.ember = w; const p = aiChoosePlan("B", "confirme"), c = p && p.tokenId === "Bxixz" && (p.retreat || p.to); return !!c && distanceCheb(c[0], c[1], 12, 4) > 1; };
    return spot(AI_W.ember);`), true, "Il quitte de lui-même une case du cristal.");
});

test("Histoire : le chef de la finale se transforme une seule fois, comme l'aperçu et l'IA le disent", () => {
  const run = storyPage();
  assert.deepEqual(run(fight({ chief: "braut", awake: true }, "rampage", 'T("A","vini",5,4), T("B","braut",6,4,6), T("B","jay",9,8,2), T("A","koga",5,8)') + `
    const [vini, braut, jay] = state.tokens, seen = [canAwake(Object.assign({}, braut, { hp: 2 })), canAwake(Object.assign({}, jay, { hp: 0 }))];
    const s2 = aiLightClone(state), twin = s2.tokens[1]; aiApplyDamage(s2, twin, 9, null); seen.push(twin.hp, twin.dead, !!braut.awake);
    applyDamageToToken(braut, 9, vini);                                   // un coup mortel ne suffit pas
    seen.push(braut.hp, braut.dead, braut.cd, previewDamage(braut, vini), attackValue(braut, vini), attackValue(braut, null), state.score["A:vini"].d);
    applyDamageToToken(braut, 9, vini);
    return seen.concat(braut.dead, state.winner, state.tokens.length);`),
    [true, false, 3, false, false, 3, false, 0, 5, 5, 5, 6, true, null, 3]);
  assert.equal(run(fight({ chief: "braut", awake: false }, "rampage", 'T("B","braut",6,4,3), T("B","jay",9,8), T("A","koga",5,8)') + "applyDamageToToken(state.tokens[0], 9, null); return state.tokens.length;"), 2, "Hors finale, un chef tombe comme les autres.");
});

test("Histoire : répliques, recrues et réponses existent pour tous les chemins", () => {
  const run = storyPage();
  assert.deepEqual(run(`
    const D = LuxStory.data, R = LuxRecit, bad = [], who = /^([a-z]+|\\{\\w+\\}):/, secret = /jamais eu de roi|inventé/;
    ["reply", "fall", "low"].forEach((k) => D.CAST.forEach((id) => { if (!R.TALK[k][id]) bad.push("réplique " + k + " " + id); }));
    ["braut", "prince", "vini"].forEach((id) => { if (!R.TALK.awake[id]) bad.push("transformation " + id); });
    if (R.THEORIES.filter((t) => t.ok).length !== 1) bad.push("une seule bonne réponse");
    if (D.FIGHTS.some((f, i) => !D.goal(i) !== (i === 7) || /undefined|NaN/.test(D.goal(i)))) bad.push("défi");      // le combat 8 n'en a pas
    const walk = (side, group, i) => {
      if (i > 11) return;
      const f = D.fightOf({ fight: i, group }, side), where = side + " " + i + " " + group, line = R.TALK.start[side][i], m = who.exec(line), id = m && D.face(m[1], group);
      const onBoard = f.foes.map((t) => f.mode === "classic" ? t.slice(0, 3) : t).flat();
      if (!onBoard.includes(id)) bad.push("absent au début " + where + " : " + line);
      if (f.final && !R.TALK.awake[f.chief]) bad.push("chef muet " + where);
      if (i % 3 !== 2 || i === 11) { walk(side, group, i + 1); return; }
      D.choices({ fight: i, group }, side).forEach((r) => {
        const J = R.JOINS[side][r], g = group.concat(r), fm = J && who.exec(J.friend);
        if (!J || !J.why.length || !fm) { bad.push("recrue muette " + side + " " + r); return; }
        if (g.includes(D.face(fm[1], g)) || secret.test(J.why + J.friend)) bad.push("ami de recrue " + where + " " + r);
        walk(side, g, i + 1);
      });
    };
    walk("art", D.SIDES.art.team, 0); walk("bete", D.SIDES.bete.team, 0);
    return [...new Set(bad)];`), []);
});

test("Histoire : étoile et réponse à l'enquête sont gardés", () => {
  const run = storyPage();
  assert.deepEqual(run(`
    const get = () => JSON.parse(localStorage.getItem("luxeriaStory")), team = ["prince", "koga", "vini"];
    const win = (story, turns) => { state = defaultState(); state.winner = "A"; state.turnCount = turns || 5; state.decks.A = team.slice(); state.story = story; LuxStory.ended(); };
    localStorage.setItem("luxeriaStory", JSON.stringify({ runs: { art: { fight: 1, group: team } }, theory: { art: "nimporte" } }));
    win({ side: "art", fight: 1 }, 40);
    const seen = [get().log.art[1].star, get().theory.art];
    win({ side: "art", fight: 1, replay: true }, 40); seen.push(get().log.art[1].star);
    win({ side: "art", fight: 1, replay: true }, 12); seen.push(get().log.art[1].star, get().log.art[1].t, LuxStory.chapters());
    win({ side: "art", fight: 2 }); seen.push(LuxStory.chapters());
    return seen;`), [false, "", false, true, 40, 0, 1]);
});

test("les visages sont découpés au bon endroit partout où portraits.png sert", () => {
  const list = (f) => /FACES = (\[[^\]]+\])/.exec(read(f))[1].replace(/'/g, '"');
  const faces = JSON.parse(list("draft.js")), n = faces.length;
  assert.equal(fs.readFileSync(file("portraits.png")).readUInt32BE(16), n * 192, "Une case de 192 px par visage.");
  ["showcase.js", "story.js", "tools/rig/portraits.mjs"].forEach((f) => assert.deepEqual(JSON.parse(list(f)), faces, `Ordre des visages différent dans ${f}.`));
  assert.ok(read("draft.css").includes(`0 0 / ${n * 100}% 100%`), "Largeur de la bande dans draft.css.");
  assert.ok(read("story.css").includes(`calc(var(--at) / ${n - 1} * 100%) 0 / ${n * 100}% 100%`), "Largeur de la bande dans story.css.");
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
  const page = { html: "", style: {}, addEventListener() {}, focus() {} }, document = { documentElement: root, readyState: "loading", addEventListener: listen, dispatchEvent: (o) => (asks[o.type] || []).forEach((f) => f(o)), write: (s) => { page.html += s; }, getElementById: (id) => (id === "lux-frame" ? page : null) };
  const context = vm.createContext({
    window, document, location: { pathname: "/", search: e.search || "", reload() { page.reloaded = true; } }, history: { replaceState: (a, b, url) => { page.url = url; } }, screen: { width: e.w, height: e.h, orientation: e.way && { type: e.way } }, matchMedia: window.matchMedia, CustomEvent: function (type) { this.type = type; },
    navigator: { userAgent: e.ua, maxTouchPoints: e.points || 0, userAgentData: e.mobile === undefined ? undefined : { mobile: e.mobile } }
  });
  vm.runInContext(read("device.js"), context, { filename: "device.js" });
  document.readyState = "complete";
  asks.DOMContentLoaded.forEach((f) => f());
  assert.equal(root.attrs["data-device"], window.LuxDevice.kind);
  assert.ok(root.classes.has("phone"), "L'interface du téléphone est celle de tous les appareils.");
  assert.equal(!!page.html, window.LuxDevice.kind !== "phone", "Ordinateur et tablette ouvrent le jeu dans un cadre, jamais un téléphone.");
  assert.equal(root.classes.has("upright"), window.LuxDevice.upright);
  return { page, frame: window.LuxFrame, kind: window.LuxDevice.kind, upright: () => root.classes.has("upright"), resize(w, h, view) { context.screen.width = w; context.screen.height = h; window.innerWidth = view || w; window.innerHeight = h; asks.resize.forEach((f) => f()); return window.LuxDevice.kind; } };
}

test("tenu debout, un téléphone ou une tablette demande à être tourné", () => {
  const ua = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36", pc = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0";
  const phone = deviceOf({ ua, w: 390, h: 844, coarse: true, points: 5, mobile: true });
  assert.equal(phone.upright(), true);
  phone.resize(844, 390);
  assert.equal(phone.upright(), false, "Couché, le jeu s'affiche.");
  assert.equal(deviceOf({ ua: "iPad", w: 820, h: 1180, coarse: true, points: 5, way: "portrait-primary" }).upright(), true);
  assert.equal(deviceOf({ ua: "iPad", w: 1180, h: 820, coarse: true, points: 5, way: "landscape-primary", view: 580 }).upright(), false, "Tablette couchée, écran partagé.");
  assert.equal(deviceOf({ ua: pc, w: 1920, h: 1080, fine: true, view: 420 }).upright(), false, "Une petite fenêtre d'ordinateur n'est pas concernée.");
  assert.match(read("index.html"), /id="turn-screen"[\s\S]*Tournez votre écran/);
  assert.match(read("style.css"), /html\.upright #turn-screen \{/);
});

test("Gel sur un VINI prêt à renvoyer : SCRAB reçoit 1 dégât, sans être gelé", (t) => {
  const game = require("../server/engine").createEngine({ mode: "rampage", version: "v0.1", turnSeconds: 30, send() {} });
  t.after(() => game.dispose());
  const out = JSON.parse(vm.runInContext(`(function () {
    setActiveMap("map1"); setAiTeams([]);
    state = Object.assign(defaultState(), { mode: "rampage", phase: "playing", turn: "A", turnCount: 2 });
    state.tokens = [["A", "vini", 5, 5], ["B", "scrab", 7, 5]].map(function (p) { return { id: p[0] + "-" + p[1], player: p[0], charId: p[1], x: p[2], y: p[3], hp: charById(p[1]).hp, dead: false, cd: 0, buffs: {}, poison: 0, stunned: 0 }; });
    selectedTokenId = "A-vini"; useAbility("A-vini"); endPlayerTurn();
    selectedTokenId = "B-scrab"; useAbility("B-scrab"); cellClick(5, 5);
    var v = tokenById("A-vini"), s = tokenById("B-scrab");
    return JSON.stringify([charById("vini").hp - v.hp, v.stunned, !!v.buffs.vini, charById("scrab").hp - s.hp, s.stunned]);
  })()`, game.context));
  assert.deepEqual(out, [1, 1, false, 1, 0]);
});

test("l'appareil est reconnu tout seul, et tous ont l'interface du téléphone", () => {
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
    ["téléphone, version pour ordinateur demandée", "phone", { ua: windows, w: 412, h: 915, coarse: true, points: 5, view: 1080 }]
  ].forEach(([name, kind, e]) => assert.equal(deviceOf(e).kind, kind, name));

  /* un téléphone pliant : fermé puis ouvert */
  const fold = deviceOf({ ua: android, w: 373, h: 841, coarse: true, points: 5, mobile: true });
  assert.equal(fold.kind, "phone");
  assert.ok(!fold.page.reloaded);
  assert.equal(fold.resize(673, 841), "tablet");
  assert.ok(fold.page.reloaded, "Déplié, le jeu se rouvre dans son cadre.");
  assert.equal(fold.resize(373, 841), "phone");

  /* aucun réglage : rien n'est enregistré, rien n'est demandé */
  assert.ok(!/localStorage|sessionStorage|confirm\(|prompt\(/.test(read("device.js")), "La détection ne se règle pas.");
});

test("ordinateur et tablette : le jeu remplit la fenêtre, à la taille d'un téléphone couché", () => {
  const pc = deviceOf({ ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0", w: 1920, h: 1080, fine: true, search: "?salon=ABCDE" });
  assert.equal(pc.page.src, "/index.html?salon=ABCDE", "L'invitation passe dans le cadre, dont l'adresse diffère de celle de la page.");
  assert.equal(pc.page.url, "/", "Recharger la page ne rejoue pas l'invitation.");
  assert.match(pc.page.html, /<plaintext[^>]*display:none">$/, "Le jeu ne s'exécute pas une seconde fois hors du cadre.");
  [[1920, 1080], [1366, 657], [1180, 820], [1024, 768], [2560, 1080], [700, 1000], [420, 900], [900, 400], [1280, 720]].forEach(([w, h]) => {
    const s = pc.frame.sizeFor(w, h, false), W = s.w / s.zoom, H = s.h / s.zoom, name = w + "×" + h;
    assert.ok(s.w === w && s.h <= h, name + " : rien ne dépasse.");
    assert.ok(H <= 460.01 && H >= 319.9 && W >= 567.9, name + " : taille d'un téléphone couché, obtenu " + W + "×" + H);
    assert.ok(W / H > 1.33, name + " : toujours à l'horizontale.");
    if (w / h >= 4 / 3) assert.equal(s.h, h, name + " : aucune bande vide.");
  });
  /* finesse des images : jamais `devicePixelRatio` seul, qui ignore l'agrandissement */
  ["game3d.js", "menufx.js", "terrains.js"].forEach((f) => assert.doesNotMatch(read(f), /devicePixelRatio/, f));
  assert.match(read("menu3d.js"), /setPixelRatio\(LuxDevice\.ratio\(/);
  assert.match(read("server/static.js"), /"X-Frame-Options"\] = "SAMEORIGIN"/, "Le jeu s'ouvre dans son propre cadre, jamais dans celui d'un autre site.");
  /* le lien d'invitation reste celui de la page */
  assert.match(read("app.js"), /location\.pathname\.replace\(\/index\\\.html\$\/, ""\) \+ "\?salon="/);
});

/* Le réglage de la finesse (game3d.js), sorti de la vue : e = { kind, w, h, dpr, ms(palier, points) }. */
function finesseDe(e) {
  const vue = read("game3d.js"), code = vue.slice(vue.indexOf("  var STEPS = ["), vue.indexOf("  /* ---------------- modèles vus de loin"));
  const PROFILS = new Function("return " + read("render3d.js").match(/var PROFILS = (\{[\s\S]*?\n  \});/)[1])();
  const ratio = new Function("LuxDevice", "window", "return " + read("device.js").match(/ratio: (function \(cap, max\) \{[\s\S]*?\n    \})/)[1]);
  const window = { innerWidth: e.w, innerHeight: e.h, devicePixelRatio: e.dpr || 1 }, LuxDevice = { kind: e.kind || "pc", zoom: 1 }, garde = Object.assign({}, e.garde), points = (r) => e.w * e.h * r * r / 1e6;
  LuxDevice.ratio = ratio(LuxDevice, window);
  let r = 0; const scene = { cine: null }, renderer = { shadowMap: {}, getPixelRatio: () => r, setPixelRatio: (v) => { r = v; } };
  const api = new Function("LuxRender", "LuxDevice", "LuxView", "localStorage", "renderer", "post", "mood", "opts", "scene",
    code.replace("if (cine ||", "if (scene.cine ||") + "\nvar opening = null; applyStep(perf.step = firstStep()); return { perf: perf, govern: govern, ratio: pixelRatio, nom: function () { return STEPS[perf.step].p; } };")(
    { PROFILS, ombres() {} }, LuxDevice, { loading: () => ({ done: 1, total: 1 }) }, { getItem: (k) => (k in garde ? garde[k] : null), setItem: (k, v) => { garde[k] = v; }, removeItem: (k) => { delete garde[k]; } },
    renderer, { regler() {}, profil: null }, {}, { autoQuality: true }, scene);
  return { api, scene, garde, points: (i) => points(api.ratio(i)), joue(secondes) { const vus = []; for (let t = 0; t < secondes * 1000;) { const ms = e.ms(api.perf.step, points(r)); api.govern(ms); t += ms; if (vus[vus.length - 1] !== api.nom()) vus.push(api.nom()); } return vus; } };
}

test("taille de l'image : un écran 4K ne demande pas quatre fois plus, un Full HD ne perd rien", () => {
  const plat = { ms: () => 16.7 }, points = (w, h, dpr) => { const f = finesseDe(Object.assign({ w, h, dpr }, plat)); return [0, 1, 2, 3, 4, 5].map((i) => f.points(i)); };
  points(1920, 1080, 1).slice(0, 4).forEach((p) => assert.ok(Math.abs(p - 2.0736) < 0.001, "Full HD : chaque point de l'écran, " + p));
  assert.ok(Math.abs(points(2560, 1440, 1)[1] - 3.6864) < 0.001, "1440p en Élevé : inchangé.");
  [[3840, 2160, 1], [2560, 1440, 1.5], [1920, 1080, 2], [5120, 2160, 1]].forEach(([w, h, dpr]) => {
    const p = points(w, h, dpr);
    assert.ok(p[0] <= 6.001 && p[1] <= 3.801 && p[3] <= 2.101, w + "×" + h + " : " + p);
    for (let i = 1; i < p.length; i++) assert.ok(p[i] < p[i - 1], "Chaque niveau plus bas soulage la carte graphique : " + p);
  });
});

test("image automatique : elle ne garde jamais un niveau moins fluide", () => {
  const go = (e) => finesseDe(Object.assign({ w: 1920, h: 1080 }, e));
  /* PC solide : il monte en Ultra et y reste */
  let f = go({ ms: () => 16.7 });
  assert.deepEqual(f.joue(60), ["eleve", "ultra"]);
  /* Ultra un peu trop lourd (50 images par seconde) : un essai, puis retour pour de bon */
  f = go({ ms: (i) => (i === 0 ? 20 : 16.7) });
  assert.deepEqual(f.joue(300), ["eleve", "ultra", "eleve"]);
  assert.equal(f.garde.luxeriaQuality, "1", "La partie suivante commence au niveau fluide.");
  assert.equal(go({ ms: () => 16.7, garde: { luxeriaQuality: "1" } }).api.nom(), "eleve");
  /* écran à 144 images par seconde : Ultra ne doit pas en coûter la moitié */
  f = go({ ms: (i) => (i === 0 ? 14 : 7) });
  assert.deepEqual(f.joue(120), ["eleve", "ultra", "eleve"]);
  /* appareil lent : il descend jusqu'au niveau fluide */
  f = go({ ms: (i) => [45, 34, 27, 16.7, 16.7, 16.7][i] });
  const vus = f.joue(40);
  assert.equal(vus[vus.length - 1], "performance", vus.join());
  /* écran à 30 images par seconde : baisser ne sert à rien, le niveau de départ est rendu */
  f = go({ ms: () => 33.3 });
  assert.equal(f.joue(60).pop(), "eleve");
  /* jamais de changement en pleine cinématique */
  f = go({ ms: () => 40 }); f.scene.cine = {};
  assert.deepEqual(f.joue(20), ["eleve"]);
  f.scene.cine = null;
  assert.ok(f.joue(3).length > 1);
});

test("l'interface téléphone reste bien rangée dans ses fichiers", () => {
  const html = read("index.html"), css = read("phone.css").replace(/\/\*[\s\S]*?\*\//g, "");
  /* décidé avant tout affichage, appliqué en dernier */
  assert.ok(html.indexOf("device.js") > 0 && html.indexOf("device.js") < html.indexOf("</head>"), "device.js se charge dans <head>.");
  assert.ok(html.indexOf("device.js") < html.search(/<link[^>]+stylesheet/), "device.js passe avant les feuilles de style.");
  assert.ok(!/<script[^>]*(defer|async)[^>]*device\.js/.test(html), "device.js bloque l'affichage le temps de décider.");
  assert.match([...html.matchAll(/<link[^>]+stylesheet[^>]+>/g)].pop()[0], /phone\.css/, "phone.css est la dernière feuille de style.");

  /* sept tailles de texte, aucune lettre serrée pour rentrer de force */
  for (const f of fs.readdirSync(path.join(__dirname, "..")).filter((f) => f.endsWith(".css"))) {
    assert.doesNotMatch(read(f), /letter-spacing:\s*-/, f + " : pas d'espacement négatif.");
  }
  const sizes = [...css.matchAll(/font-size:\s*([^;}]+)/g)].map((m) => m[1].trim()).filter((v) => /^[\d.]+px/.test(v));
  assert.deepEqual([...new Set(sizes)].sort(), ["12px", "16px !important", "30px"], "Une taille de texte passe par --t1 à --t7 (style.css).");
  // vraies minuscules : un g descend sous la ligne et un x est plus bas qu'un h (petites capitales : non)
  const glyphs = read("tools/font/minuscules.py");
  for (const c of "abcdefghijklmnopqrstuvwxyzœæ") assert.ok(new RegExp(`new\\("${c}"\\)|for ch in "[A-Z]*${c.toUpperCase()}[A-Z]*"|cap\\("${c.toUpperCase()}"|out\\["${c}"\\]`).test(glyphs), `La minuscule ${c} doit être dessinée (tools/font/minuscules.py).`);
  assert.match(read("menu.css"), /\.home-logo h1 \{[^}]*var\(--font-logo\)/, "Le logo garde son dessin.");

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

  /* un écran entier ne doit pas pouvoir glisser vers un bouton encore hors de l'écran */
  const stay = (css.match(/\.phone :is\(([^)]*)\) \{ overflow: clip; \}/) || [])[1] || "";
  ["#versus-dialog", "#online-dialog", "#prepa-dialog", "#starter-dialog", ".story-dialog", ".draft-screen", ".monde", ".win-overlay"].forEach((k) => assert.ok(stay.includes(k), `Écran qui peut glisser : ${k}`));

  /* ce qui n'existe que sur téléphone est marqué dans la page */
  ["hud-shade", "hud-tabs", "hud-call", "hud-say", "hud-squad", "hud-round"].forEach((id) => assert.match(html, new RegExp(`id="${id}"[^>]*class="[^"]*p-only`), `#${id} doit rester propre au téléphone.`));
});

test("les parties contre l'IA sont enregistrées image par image et relues à l'identique", () => {
  const page = require("../server/dom").createPage({ luxeriaVersion: "v0.1" }), hear = {};
  page.document.addEventListener = (type, fn) => { hear[type] = fn; };
  const box = Object.assign({ console, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0,
    addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true, alert() {}, confirm: () => false }, page);
  box.window = box.self = box;
  const context = vm.createContext(box);
  ["data.js", "maps.js", "app.js", "record.js", "options.js"].forEach((f) => vm.runInContext(read(f), context));
  const run = (code) => JSON.parse(vm.runInContext(`JSON.stringify((() => { ${code} })()) || "null"`, context));
  const see = () => hear["luxeria:state"]();
  run(`setAiTeams([]); humanTeams = ["A", "B"]; startGame();`); see();
  run(`state.winner = "A";`); see();
  assert.equal(run("return LuxRecord.games.length;"), 0, "Deux humains sur le même écran : rien n'est gardé.");
  run(`state = defaultState(); setAiTeams(["B"]); humanTeams = ["A"]; startGame();`); see();
  run(`state.phase = "playing"; state.tokens = [{ id: "a", player: "A", charId: "braut", x: 1, y: 1, hp: 11 }, { id: "b", player: "B", charId: "jay", x: 5, y: 1, hp: 9 }];`); see();
  see();
  run(`state.tokens[1].hp = 5;`); see();
  run(`state.tokens.pop(); state.winner = "A";`); see();
  const game = run("return LuxRecord.games[0];");
  assert.equal(game.winner, "A");
  assert.equal(game.frames.length, 4, "Une image sans changement n'est pas gardée.");
  assert.deepEqual(Object.keys(game.frames[2]), ["@b"], "Une image ne porte que ce qui a changé.");
  const end = run(`var f = {}; LuxRecord.games[0].frames.forEach(function (x) { LuxRecord.apply(f, x); }); return [f["@a"], f["@b"] || null, f.winner];`);
  assert.deepEqual([JSON.parse(end[0]).hp, end[1], JSON.parse(end[2])], [11, null, "A"]);
});

/* ---------- anomalies corrigées : elles ne doivent pas revenir ---------- */

/* Moteur du serveur, avec des questions auxquelles le test répond lui-même. */
function askedGame(t, mode = "classic") {
  const game = require("../server/engine").createEngine({ mode, version: "v0.1", turnSeconds: 15, send() {} });
  t.after(() => game.dispose());
  vm.runInContext("var asks = []; window.askChoicePrompt = function (o) { return new Promise(function (r) { asks.push({ o: o, r: r }); }); };", game.context);
  const run = (code) => JSON.parse(vm.runInContext(`JSON.stringify((() => { ${SCENE} ${code} })())`, game.context));
  const settle = () => new Promise((r) => setTimeout(r, 25));
  const answer = async (v) => { run(`asks.shift().r(${JSON.stringify(v)}); return 0;`); await settle(); };
  const place = async (team) => { run(`var c = freeSpawnCells("${team}")[0]; commitSpawnPlacement(c[0], c[1]); return 0;`); await settle(); };
  return { run, settle, answer, place };
}
const RESERVES = `state.reserve = Object.assign(teamMap([]), { A: [{ charId: "braut", hp: 11 }, { charId: "jay", hp: 9 }], B: [{ charId: "abyss", hp: 12 }, { charId: "cazou", hp: 10 }] });`;

test("KOGA éliminé : la case de vide est un vrai choix, sous son vrai nom", async (t) => {
  const g = askedGame(t);
  g.run(`sc([["A", "koga", 6, 5, 2], ["A", "jay", 3, 5], ["B", "abyss", 7, 5]]); applyDamageToToken(tokenById("Akoga"), 4, tokenById("Babyss")); return 0;`);
  await g.settle();
  const o = g.run("return asks[0].o;");
  assert.deepEqual(o.options.map((c) => [c.value, c.label]), [["block", "Case de vide"], ["heal", "Case soin"], ["fire", "Case en feu"], ["speed", "Case de vitesse"]]);
  assert.ok(o.must && !o.cancel && o.options.every((c) => c.note), "Aucun bouton de refus qui poserait une case sans le dire.");
  await g.answer("block");
  assert.deepEqual(g.run("return [specialCellAt(6, 5).type, isPassable(6, 5)];"), ["block", false]);
  ["app.js", "heroes3d.js", "data.js"].forEach((f) => assert.doesNotMatch(read(f), /"[^"\n]*\bcase vide\b[^"\n]*"/i, f + " : une case vide est une case sans rien."));
});

test("deux champions tombés sur le même coup sont remplacés l'un après l'autre", async (t) => {
  const g = askedGame(t);
  /* Reflet de VINI : les derniers champions des deux équipes tombent ensemble */
  g.run(`sc([["A", "scrab", 6, 5, 2], ["B", "vini", 7, 5, 3]]); ${RESERVES} tokenById("Bvini").buffs.vini = true;
    applyDamageToToken(tokenById("Bvini"), 3, tokenById("Ascrab")); return 0;`);
  await g.settle();
  for (const team of ["A", "B"]) {
    assert.deepEqual(g.run("return [asks.length, asks[0].o.team, asks[0].o.must, state.winner];"), [1, team, true, null]);
    await g.answer(team === "A" ? null : 1);                      // refuser n'est pas possible : le premier de la réserve entre
    assert.equal(g.run("return pendingSpawn.player;"), team);
    g.run("cancelPending(); return 0;");
    assert.equal(g.run("return !!pendingSpawn && !state.winner;"), true, "Échap ne fait pas perdre");
    await g.place(team);
  }
  assert.deepEqual(g.run("return [state.winner, state.tokens.map((t) => t.player + t.charId), state.reserve.A.length, state.reserve.B.length];"), [null, ["Abraut", "Bcazou"], 1, 1]);
  /* deux champions de la même équipe : deux remplaçants différents */
  g.run(`sc([["A", "scrab", 6, 5, 1], ["A", "ad", 6, 6, 1], ["A", "cazou", 1, 5], ["B", "braut", 12, 5]]); ${RESERVES}
    applyDamageToToken(tokenById("Ascrab"), 1, null, { terrain: true }); applyDamageToToken(tokenById("Aad"), 1, null, { terrain: true }); return 0;`);
  await g.settle();
  assert.deepEqual(g.run("return [asks.length, asks[0].o.must, waitingChoice().queue.length];"), [1, false, 1]);
  await g.answer(0); await g.place("A");
  assert.deepEqual(g.run("return asks[0].o.options.map((o) => [o.label, o.note, o.face, o.team]);"), [["JAY", "9/9 PV · Soutien", "jay", "A"]]);      // choisi sur son visage
  await g.answer(0); await g.place("A");
  assert.deepEqual(g.run("return state.tokens.filter((t) => t.player === 'A').map((t) => t.charId);"), ["cazou", "braut", "jay"]);
});

test("les derniers champions tombés ensemble donnent un match nul", (t) => {
  const g = askedGame(t, "rampage");
  assert.equal(g.run(`sc([["A", "scrab", 6, 5, 2], ["B", "vini", 7, 5, 3]]); state.mode = "rampage"; tokenById("Bvini").buffs.vini = true;
    applyDamageToToken(tokenById("Bvini"), 3, tokenById("Ascrab")); return state.winner;`), "draw");
  assert.equal(g.run(`sc([["A", "scrab", 6, 5, 8], ["B", "vini", 7, 5, 3]]); state.mode = "rampage"; tokenById("Bvini").buffs.vini = true;
    applyDamageToToken(tokenById("Bvini"), 3, tokenById("Ascrab")); return state.winner;`), "A");
});

test("un champion gelé ne fait rien, et une attaque vise un adversaire", (t) => {
  const g = askedGame(t);
  assert.deepEqual(g.run(`sc([["A", "scrab", 6, 5], ["A", "ad", 6, 6, 5], ["B", "braut", 7, 5]]); state.reserve.A = [{ charId: "jay", hp: 9 }];
    var s = tokenById("Ascrab"); s.stunned = 1; selectToken("Ascrab"); var none = reachable.length + attackCells.length;
    moveToken("Ascrab", 5, 5); attackAt(7, 5); useAbility("Ascrab"); swapChampion("A", "Ascrab", 0);
    return [none, s.x, tokenById("Bbraut").hp, !!pendingAbility, !!pendingSpawn, state.activatedTokenIds.length];`), [0, 6, 11, false, false, 0]);
  assert.deepEqual(g.run(`sc([["A", "scrab", 6, 5], ["A", "ad", 6, 6, 5], ["B", "braut", 12, 5]]); selectToken("Ascrab"); attackAt(6, 6); attackAt(7, 5);
    return [tokenById("Aad").hp, tokenById("Ascrab").hasAttacked, state.activatedTokenIds.length];`), [5, false, 0]);
});

test("ABYSS garde sa carapace dans le feu, la pluie ne se lance pas deux fois, la case de KOGA l'emporte", (t) => {
  const g = askedGame(t);
  assert.deepEqual(g.run(`sc([["A", "abyss", 6, 5, 10], ["B", "braut", 7, 5]]); var a = tokenById("Aabyss"); a.buffs.abyss = true;
    applyDamageToToken(a, 1, null, { terrain: true }); applyDamageToToken(a, 2, null, { poison: true }); var kept = [a.hp, a.buffs.abyss];
    applyDamageToToken(a, 4, tokenById("Bbraut")); return kept.concat(a.hp, a.buffs.abyss);`), [7, true, 5, false]);
  assert.deepEqual(g.run(`sc([["A", "prince", 6, 5], ["B", "braut", 7, 5]]); state.healingBlocked = true; var ok = abilityStatus(tokenById("Aprince")).ready;
    useAbility("Aprince"); return [ok, tokenById("Aprince").cd, tokenById("Aprince").abilityUsed];`), [false, 0, false]);
  assert.deepEqual(g.run(`sc([["A", "braut", 1, 1]]); var f = GAME.map.fireCells[0] || (GAME.map.fireCells.push([8, 8]), [8, 8]), x = f[0], y = f[1], before = isFire(x, y);
    leaveKogaTile(x, y, "heal"); var heal = [isFire(x, y), healCellKindAt(x, y)]; leaveKogaTile(x, y, "speed");
    return [before].concat(heal, isSpeedCell(x, y), healCellKindAt(x, y), state.specialCells.length);`), [true, false, true, true, false, 1]);
});

test("faire entrer, changer ou remplacer : une case en feu coûte toujours 1 PV", async (t) => {
  const g = askedGame(t), enter = (how, hp = 10) => g.run(`sc([["A", "braut", 6, 5], ["B", "braut", 12, 5]]); state.reserve.A = [{ charId: "cazou", hp: ${hp} }];
    var c = freeSpawnCells("A")[0]; state.specialCells = [{ x: c[0], y: c[1], type: "fire", ownerId: null, over: true }];
    ${how}; commitSpawnPlacement(c[0], c[1]); var n = state.tokens.find((k) => k.charId === "cazou"); return [n ? n.hp : 0, state.winner, !!pendingSpawn];`);
  assert.deepEqual(enter('fieldFromReserve("A", state.reserve.A[0])'), [9, null, false]);
  assert.deepEqual(enter('pendingSpawn = { mode: "swap", player: "A", reserveIdx: 0, tokenId: "Abraut" }'), [9, null, false]);
  assert.deepEqual(enter('pendingSpawn = { mode: "replace", player: "A", reserveIdx: 0, tokenId: "x" }'), [9, null, false]);
  assert.deepEqual(enter('fieldFromReserve("A", state.reserve.A[0])', 1), [0, null, false], "à 1 PV, il tombe en entrant");
  assert.deepEqual(g.run('sc([]); state.shrinkStep = 3; return freeSpawnCells("A").some((c) => isFire(c[0], c[1]));'), true, "le feu de bordure atteint les départs à la manche 21");
});

test("Purple Rain bloque aussi le changement avec la réserve, jusqu'à une élimination", async (t) => {
  const g = askedGame(t);
  assert.deepEqual(g.run(`sc([["A", "braut", 6, 5], ["B", "prince", 12, 5], ["B", "jay", 13, 5]]); state.reserve.A = [{ charId: "cazou", hp: 10 }];
    var tok = tokenById("Abraut"), out = [swapStatus(tok).ready]; state.healingBlocked = true;
    out.push(swapStatus(tok).ready, /Purple Rain/.test(swapStatus(tok).reason)); swapChampion("A", "Abraut", 0); out.push(!!pendingSpawn);
    applyDamageToToken(tokenById("Bjay"), 99, null, {}); out.push(state.healingBlocked, swapStatus(tok).ready);
    swapChampion("A", "Abraut", 0); out.push(!!pendingSpawn); return out;`), [true, false, true, false, false, true, true]);
});

/* La page d'un joueur hors ligne : mêmes fichiers, sans l'arbitre. `kept` : ce que garde son appareil. */
function localPage(kept) {
  const box = Object.assign({ console, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0, addEventListener() {}, removeEventListener() {},
    dispatchEvent: () => true, alert() {}, confirm: () => false }, require("../server/dom").createPage(Object.assign({ luxeriaVersion: "v0.1" }, kept)));
  box.window = box.self = box;
  const context = vm.createContext(box);
  ["data.js", "maps.js", "app.js"].forEach((f) => vm.runInContext(read(f), context));
  return (code) => JSON.parse(vm.runInContext(`JSON.stringify((() => { ${SCENE} ${code} })())`, context));
}

test("« Annuler » rend la main au joueur, jamais à l'ordinateur, et rend la capacité d'un coup", () => {
  const run = localPage();
  assert.deepEqual(run(`sc([["A", "braut", 3, 3], ["B", "jay", 12, 3]]); setAiTeams(["B"]); pushUndo(); endPlayerTurn(); var foe = state.turn;
    pushUndo(); state.tokens[1].x = 11; pushUndo(); endPlayerTurn(); aiRunning = false; var can = canUndo(); undoLast();
    return [foe, can, state.turn, state.turnCount, state.tokens[1].x, aiBlocksInput(), canUndo()];`), ["B", true, "A", 2, 12, false, false]);
  assert.deepEqual(run(`sc([["A", "ad", 3, 3, 3], ["B", "braut", 12, 3]]); afterStrike = (done) => done(); useAbility("Aad"); resolvePendingOnCell(9, 1); resolvePendingOnCell(9, 2); resolvePendingOnCell(3, 3);
    var healed = tokenById("Aad").hp; undoLast(); return [healed].concat(mark("Aad"), undoStack.length);`), [7, 3, 0, false, 0, false, 0]);
});

test("une partie sur un terrain personnel reprend sur ce terrain après un rechargement", () => {
  const kept = localPage()(`const m = createBlankMap("Le gué", true); m.edgesWalls = ["4,4|5,4"]; m.voidCells = [[7, 5]]; addUserMap(m); setActiveMap(m.id);
    sc([["A", "braut", 3, 3], ["B", "jay", 12, 3]]); state.mapName = m.id; state.session = { ai: ["B"], humans: ["A"] }; save();
    return { boardgame_map_new_v1: localStorage.getItem("boardgame_map_new_v1"), boardgame_tracker_v2: localStorage.getItem("boardgame_tracker_v2") };`);
  assert.deepEqual(localPage(kept)("return [GAME.map.name, GAME.activeMap === state.mapName, mapWalls(), canResumeGame()];").slice(0, 2), ["Le gué", true]);
  assert.deepEqual(JSON.parse(kept.boardgame_tracker_v2).mapName.slice(0, 5), "user-");
});

test("choix libre : composer, remplacer, retirer, valider ; l'ordinateur complète et la partie s'ouvre", () => {
  const run = localPage(), start = (ai, mode, more) => `presentMatch = () => { window.vu = true; }; launchGame({ ai: ${ai}, mode: "${mode}", map: "${mode === "quad" ? "map4" : "map1"}", method: "free", level: "confirme"${more || ""} });
    var full = (p) => { ["braut", "koga", "xixz", "jay", "prince"].slice(0, teamSizeTarget()).forEach((id) => { if (!state.decks[p].includes(id)) pickForBuild(id); }); };`;
  /* même classe : l'un prend la place de l'autre ; le reprendre le retire ; rien ne passe tant que l'équipe est incomplète */
  assert.deepEqual(run(start(true, "classic") + `var out = [aiTeams.slice(), aiDifficulty];
    pickForBuild("braut"); pickForBuild("koga"); out.push(draftStatus("scrab").swap); pickForBuild("scrab"); out.push(state.decks.A.slice());
    pickForBuild("scrab"); out.push(state.decks.A.slice()); validateBuild(); out.push(!!buildMode); return out;`),
    [["B"], "confirme", "koga", ["braut", "scrab"], ["braut"], true]);
  /* contre l'ordinateur : il compose une équipe permise, puis viennent les titulaires */
  assert.deepEqual(run(start(true, "classic") + `full("A"); validateBuild(); var b = state.decks.B;
    return [buildMode, b.length, new Set(b.map(charRole)).size, teamComplete("A"), !!window.vu];`), [null, 5, 5, true, false]);
  assert.deepEqual(run(start(true, "rampage") + `full("A"); validateBuild(); return [buildMode, state.starters.A.length, state.starters.B.length, !!window.vu];`), [null, 3, 3, true]);
  /* deux joueurs à quatre équipes : chacun la sienne, on peut revenir sur la première, les deux autres sont à l'ordinateur */
  assert.deepEqual(run(start(false, "quad", ", players: 2") + `var out = [aiTeams.slice(), buildMode.player]; full("A"); validateBuild(); out.push(buildMode.player, teamComplete("C") && teamComplete("D"));
    editBuild("C"); out.push(buildMode.player); editBuild("A"); out.push(buildMode.player); removeFromBuild("jay"); out.push(state.decks.A.length); full("A"); validateBuild(); out.push(buildMode.player);
    full("B"); validateBuild(); out.push(buildMode, !!window.vu); return out;`), [["C", "D"], "A", "B", true, "B", "A", 3, "B", null, true]);
  /* plus aucune fenêtre du navigateur : elles sont étrangères au jeu */
  assert.ok(!/(^|[^.\w])(prompt|confirm)\(/m.test(read("app.js").replace(/\/\*[\s\S]*?\*\//g, "")), "Employer askInput et askConfirm.");
  for (const f of ["app.js", "hud3d.js", "tuto.js", "story.js"]) assert.doesNotMatch(read(f), /(tour|case|manche|couche|dégât|activation|enchantement|champion)\(s\)/, f + " : écrire le pluriel avec compter().");
  /* les fenêtres de choix montrent visages et cases, en ligne aussi : le serveur transmet tout */
  for (const k of ["label", "value", "note", "face", "team", "tile", "main", "danger"]) assert.match(read("server/host.js"), new RegExp(`${k}: x\\.${k}\\b`), k);
  /* après un toucher, le clic rejoué par le navigateur ne doit rien déclencher */
  assert.match(read("play3d.js"), /addEventListener\("touchend", function \(e\) \{ if \(e\.cancelable\) e\.preventDefault\(\); \}, \{ passive: false \}\)/);
  /* gaucher : les commandes de la partie changent aussi de côté */
  assert.match(read("phone.css"), /:has\(#home-layout\.gaucher\) #hud-foot \{ grid-template:/);
  /* combat léger, choisi par l'utilisateur : ni cadre autour des équipes, ni liste des champions en double */
  assert.doesNotMatch(read("phone.css"), /#tab-board \.team[^{]*\{ border-image: var\(--(plaque|g)\)/);
  assert.match(read("hud3d.js"), /put\("hud-squad", \(placing \? T : \[\]\)\.map/);
});

test("les PV ne se retouchent qu'entre amis sur le même écran, et un terrain se crée pour chaque mode", () => {
  const run = localPage();
  const hp = (more) => run(`sc([["A", "braut", 3, 3, 5], ["B", "jay", 12, 3]]); state.story = undefined; ${more} changeHP("Abraut", 1); return tokenById("Abraut").hp;`);
  assert.deepEqual([hp(""), hp('setAiTeams(["B"]);'), hp('state.story = { side: "art" };')], [6, 5, 5]);
  assert.deepEqual(run(`return [true, false].map((duel) => { var m = createBlankMap("x", duel); return [m.rows, mapFitsMode(m, "classic"), mapFitsMode(m, "quad"), mapProblem(m)]; });`),
    [[10, true, false, ""], [15, false, true, ""]]);
});

test("les modèles d'origine, très lourds, ne sont pas servis", () => {
  const { allowed } = require("../server/static");
  assert.deepEqual([allowed("models/koga-rig.glb"), allowed("models/koga-tripo.glb"), allowed("models/KOGA-Tripo.GLB")], [true, false, false]);
});

test("dialogues : l'écran s'assombrit autour de ce qui est montré, et Tab ne choisit plus de champion", () => {
  const hud = read("hud3d.js");
  assert.match(hud, /dim: dim, around: around/);
  assert.match(read("style3d.css"), /\.talk-veil \{[^}]*pointer-events: none/, "Le voile ne doit retenir aucun clic.");
  assert.match(read("tuto.js"), /LuxHud\.dim\(/);
  assert.match(read("story.js"), /function spotlight[\s\S]*LuxHud\.dim\(null\)/, "La lumière revient quand la réplique est finie.");
  assert.ok(!/"tab"|<kbd>Tab/.test(hud) && !/<dt>Tab/.test(read("index.html")));
});

test("cinématiques : chaque découpage cité existe et donne toujours un cadre valable", () => {
  const box = { window: {} };
  vm.runInNewContext(read("plans3d.js"), box);
  const { DECOUPAGES, monter, pose, sans } = box.window.LuxPlans;
  const cites = [...(read("heroes3d.js") + read("game3d.js")).matchAll(/\bplan: "(\w+)"/g)].map((m) => m[1]);
  assert.ok(cites.length >= 11);
  for (const nom of cites) assert.ok(DECOUPAGES[nom], `découpage « ${nom} » absent de plans3d.js`);
  const mur = [1, 0, -2, 1.2, 0.95, 2, 0], pions = [{ id: "a", x: 1, z: 1 }, { id: "b", x: -1, z: 2 }];
  for (const nom of Object.keys(DECOUPAGES)) for (const cible of [null, { id: "c", x: 3, z: 1, h: 1.6 }]) {
    const heros = { id: "h", x: 0, z: 0, h: 1.7, yaw: 0.6 }, M = monter(nom, { heros, cible, at: 1.2, pan: cible ? 1 : 0, dur: 3, aspect: 2, oeil: { x: 6, z: 8 }, boites: [mur], pions, plein: null });
    M.plans.forEach((p, i) => assert.ok(p.t >= 0 && (!i || p.t > M.plans[i - 1].t) && p.lie < p.fin - p.t, `${nom} : plan ${i} mal calé`));
    for (let t = 0; t <= 3; t += 0.05) {
      const q = pose(M, t, { heros: { x: 0, y: 0, z: 0 }, cible: cible && { x: 3, y: 0, z: 1 } });
      for (const c of ["x", "y", "z", "vx", "vy", "vz", "fov", "roulis", "flou"]) assert.ok(Number.isFinite(q[c]), `${nom} à ${t} : ${c}`);
      assert.ok(q.y > 0.15 && Math.hypot(q.x - q.vx, q.z - q.vz) > 0.9 && q.fov > 30 && q.fov < 60, `${nom} à ${t.toFixed(2)} : cadre impossible`);
      assert.ok(!sans(M, t).h, `${nom} : le héros ne s'efface jamais`);
    }
  }
});

test("les mondes 3D sont là, complets et légers, et leur soleil est celui de la cuisson", () => {
  const { MONDES } = vm.runInNewContext("var window = {}; " + read("world3d.js") + "; window.LuxWorld", { document: {} });
  assert.deepEqual(Object.keys(MONDES).sort(), ["arene", "foret", "royaume", "sanctuaire", "vallee"]);
  Object.keys(MONDES).forEach((nom) => ["", "-leger"].forEach((v) => {
    const glb = fs.readFileSync(file(`mondes/${nom}${v}.glb`)), infos = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12))).extras;
    assert.equal(infos.monde, nom);
    /* une ombre cuite d'un côté et un soleil de l'autre se verraient tout de suite */
    assert.deepEqual(Array.from(MONDES[nom].soleil), infos.soleil, `Soleil différent : ${nom}${v}`);
  }));
});

test("les matières se compilent en parallèle et une seule fois : les retouches de three.min.js et l'attente sont en place", () => {
  /* sans elle, la page se fige à l'ouverture du plateau (voir « neuf » et « attend » dans render3d.js) */
  assert.match(read("three.min.js"), /defineProperty\(n,"uniformsList",\{configurable:!0,enumerable:!0,get\(\)/);
  /* sans elle, chaque nouvelle partie ajoute une quinzaine de programmes, jamais rendus */
  assert.match(read("three.min.js"), /for\(const t of e\)t\.usedTimes--;return this\.materialCache\.delete\(t\)/);
  ["game3d.js", "menu3d.js"].forEach((f) => { assert.match(read(f), /if \(post\.attend\(\)\)/); assert.match(read(f), /if \(post\.neuf\(scene, camera\)\) return;/); });
});

test("shaders : jamais la puissance d'un nombre négatif, et la profondeur se lit en pleine précision", () => {
  const fragile = /\b(?:v|vO|vN|q)\.[xyz]\b|\b(?:dot|sin|cos)\(/, garde = /\bmax\(|\bclamp\(|\bsaturate\(|^abs\(/;
  let vues = 0;
  for (const nom of ["world3d.js", "board3d.js", "game3d.js", "play3d.js", "vfx3d.js", "anim3d.js", "render3d.js"]) {
    const t = read(nom);
    for (const m of t.matchAll(/(?<![.\w])pow\(/g)) {
      let fin = m.index + 4, fond = 1;
      while (fond && !(fond === 1 && t[fin] === ",")) { fond += t[fin] === "(" ? 1 : t[fin] === ")" ? -1 : 0; fin++; }
      const base = t.slice(m.index + 4, fin);
      vues++;
      assert.ok(!fragile.test(base) || garde.test(base), `${nom} : pow(${base}, …) peut recevoir une valeur négative`);
    }
  }
  assert.ok(vues > 40, "les formules des shaders n'ont pas été trouvées");
  assert.equal(read("render3d.js").split("PRECIS +").length, 3, "ombres et passes d'image : profondeur lue en pleine précision");
});

test("menu Champions : sans décor 3D, le héros passe devant le monde peint", () => {
  const z = (css, re) => Number((css.match(re) || [])[1]);
  const hero = z(read("phone.css"), /\.show-open:not\(\.decor3d\) > canvas\.decor \{ z-index: (\d+)/);
  const monde = z(read("showcase.css"), /\n\.world \{[^}]*z-index: (\d+)/);
  assert.ok(hero > monde, `héros ${hero}, monde peint ${monde}`);
});

test("un champion retiré sans être éliminé ne joue ni chute ni cri", () => {
  const vue = read("game3d.js"), tuto = read("tuto.js");
  const corps = vue.match(/function parti\(m\) \{([\s\S]*?)\n  \}/)[1];
  const parti = (state, m) => new Function("state", "m", corps)(state, m);
  const m = { player: "A", charId: "koga" };
  assert.equal(parti({ phase: "playing", reserve: { A: [{ charId: "jay", hp: 4 }] } }, m), false, "éliminé : il tombe");
  assert.equal(parti({ phase: "playing", reserve: { A: [{ charId: "koga", hp: 4 }] } }, m), true, "rentré en réserve");
  assert.equal(parti({ phase: "playing", reserve: { B: [{ charId: "koga", hp: 4 }] } }, m), false, "même champion, autre équipe");
  assert.equal(parti({ phase: "playing" }, m), false);
  assert.equal(parti({ phase: "placement", reserve: {} }, m), true, "nouvelle partie");
  assert.ok(vue.indexOf("if (parti(m))") < vue.indexOf("fxKnockout(m);"), "contrôlé avant la chute");
  assert.equal(tuto.split("LuxView.vider();").length, 3, "début et sortie du didacticiel");
});

test("carte de l'Histoire sans barre de défilement, et Pat s'efface pendant une cinématique", () => {
  assert.match(read("phone.css"), /\.phone\[data-device="pc"\] :is\([^)]*\.st-sheet[^)]*\) \{ scrollbar-width: none; \}/);
  assert.match(read("tuto.css"), /:is\([^)]*\.b3d-cine-on[^)]*\) :is\(\.tuto-guide, \.tuto-mark\) \{ visibility: hidden; \}/);
  assert.match(read("game3d.js"), /classList\.add\("b3d-cine-on"\)/);
});

test("menu : le monde 3D survit au retour d'une partie, et le héros bouge même sur l'image peinte", () => {
  const menu = read("menu3d.js");
  /* sans reset(), Three garde le même numéro d'image et ne replie plus le squelette */
  assert.match(menu, /if \(!decor\) \{[^}]*renderer\.info\.reset\(\); renderer\.render\(scene, camera\); return; \}/);
  const src = menu.slice(menu.indexOf("  var mesure = 0"), menu.indexOf("  /* Le rendu, démarré sur demande"));
  const run = (gaps, rank, open) => {
    const store = {};
    return new Function("store", "gaps", "rank0", "open", `
      var actor = {}, decor = {}, plat = false, finesse = 1, ready = false, firstT = 1, born = 0, steady = 0, seen = 0, slow = 0, rank = rank0, RANG_KEY = "r";
      var LuxRender = { ORDRE: [0, 1, 2, 3, 4] }, document = { querySelector: () => open }, localStorage = { setItem(k, v) { rank = +v; } };
      function choisi() { return ""; } function rang() { return rank; } function regler() {} function resize() {} function aPlat() { plat = true; decor = null; }
      ${src}
      var t = 60000; mesure = t + 3000;
      gaps.forEach(([ms, n]) => { while (n--) { t += ms; pace(t, ms); } });
      return { plat, rank, finesse };`)(store, gaps, rank, open);
  };
  assert.deepEqual(run([[90, 30], [16, 300]], 4, null), { plat: false, rank: 4, finesse: 1 }, "ralenti au retour seulement");
  assert.deepEqual(run([[90, 200]], 4, {}), { plat: false, rank: 4, finesse: 1 }, "fenêtre ouverte par-dessus");
  assert.equal(run([[33, 400]], 4, null).plat, false, "30 images par seconde restent acceptables");
  assert.equal(run([[90, 400]], 4, null).plat, true, "appareil vraiment trop lent");
  assert.equal(run([[40, 400]], 1, null).rank, 4, "on affine moins avant d'abandonner");
});
