/* =========================================================================
   Luxeria — LuxStory : le mode Histoire, raconté par des films et un grimoire
   -------------------------------------------------------------------------
   Films, choix de l'équipe, grimoire à relire, recrues, progression et récompenses.
   Les textes sont dans recit.js. Les règles
   (lancement, mods, PV en plus, IA) sont dans app.js : startStory, storyRound.
   Progression : luxeriaStory = { runs: { art, bete }, done, title, log, seen, theory }.
   Un run : { fight, group, hard, pick (recrue à choisir), over (fini) }.
   log[camp][combat] : { t (manches), team, group, hard, star (défi réussi) }, gardé même si
   l'histoire recommence. theory[camp] : la réponse choisie avant la finale.
   ========================================================================= */
(function () {
  "use strict";

  var KEY = "luxeriaStory", dialog = document.getElementById("story-dialog"), body = document.getElementById("story-body");
  if (!dialog || !body || typeof startStory !== "function" || !window.LuxRecit) return;

  var FORET = "user-1790786227257";
  var SIDES = {
    art: { name: "Équipe Artiste", team: ["prince", "koga", "vini"], world: "prince", idea: "Nous arrêterons les combats.", photo: "artiste", choose: "Je choisis la paix", cause: "La paix", leave: "PRINCE, KOGA et VINI partent pour le grand tournoi." },
    bete: { name: "Équipe Bestiale", team: ["braut", "abyss", "jay"], world: "braut", idea: "Seul le plus fort peut régner.", photo: "bestial", choose: "Je choisis la guerre", cause: "La guerre", leave: "BRAUT, ABYSS et JAY partent pour le grand tournoi." }
  };
  /* Les dix champions de la V0.1 : personne d'autre dans cette histoire. */
  var CAST = SIDES.art.team.concat(SIDES.bete.team, ["xixz", "ad", "cazou", "scrab"]);
  var CHAPTERS = ["La Vallée", "Le Royaume", "La Forêt", "Le grand tournoi"];
  var LEVELS = { intermediaire: "Intermédiaire", confirme: "Confirmé", extreme: "Extrême" };
  var MODES = {
    rampage: { size: 3, name: "Rampage", rule: "Élimine toute l'équipe adverse." },
    quad: { size: 4, name: "4 équipes", rule: "Sois la dernière équipe en vie. Tu joues deux champions par tour." },
    classic: { size: 5, name: "Objectif", rule: "Détruis l'objectif adverse ou élimine l'équipe. 3 titulaires, 2 en réserve." }
  };

  /* Les 12 combats. Mêmes lieux et mêmes règles pour tous ; adversaires propres à
     chaque camp. {koga} : le champion, ou celui qui le remplace s'il a été recruté.
     En Objectif, les trois premiers adversaires sont titulaires. */
  var FIGHTS = [
    { map: "map1", mode: "rampage", level: "intermediaire", place: "vallee",
      art: { foes: [["cazou", "ad", "scrab"]], names: ["Gardiens"], title: "La porte de la Vallée", cast: ["koga", "prince", "vini"] },
      bete: { foes: [["cazou", "ad", "xixz"]], names: ["Gardiens"], title: "La porte de la Vallée", cast: ["jay", "braut", "abyss"] } },
    { map: "map1", mode: "rampage", level: "confirme",
      art: { foes: [["jay", "xixz", "scrab"]], names: ["Gardiens"], title: "L'envoyé de BRAUT", world: "jay", cast: ["jay"] },
      bete: { foes: [["koga", "xixz", "ad"]], names: ["Gardiens"], title: "L'envoyé de PRINCE", world: "koga", cast: ["koga"] } },
    { map: "map1", mode: "classic", level: "confirme", siege: { rounds: 7, hp: 14 },
      art: { foes: [["xixz", "ad", "scrab", "cazou"]], names: ["Gardiens"], title: "Le château assiégé", world: "xixz", cast: ["ad", "xixz", "scrab"] },
      bete: { foes: [["cazou", "scrab", "xixz", "ad"]], names: ["Gardiens"], title: "Le château assiégé", world: "cazou", cast: ["scrab", "cazou", "xixz"] } },

    { map: "map4", mode: "quad", level: "intermediaire", place: "arene",
      art: { foes: [["scrab", "xixz", "cazou", "ad"], ["braut", "abyss", "jay", "scrab"], ["vini", "cazou", "ad", "xixz"]], names: ["Gardiens", "Bestiaux", "Voyageurs"], title: "Quatre équipes, une porte", cast: ["prince", "vini"] },
      bete: { foes: [["scrab", "xixz", "cazou", "ad"], ["prince", "koga", "vini", "ad"], ["braut", "cazou", "ad", "scrab"]], names: ["Gardiens", "Artistes", "Voyageurs"], title: "Quatre équipes, une porte", cast: ["braut", "abyss"] } },
    { map: "map2", mode: "rampage", level: "intermediaire", place: "royaume", mods: true,
      art: { foes: [["abyss", "cazou", "scrab"]], names: ["Bestiaux"], title: "Le château enchanté", cast: ["abyss"] },
      bete: { foes: [["vini", "cazou", "scrab"]], names: ["Artistes"], title: "Le château enchanté", cast: ["vini"] } },
    { map: "map4", mode: "quad", level: "confirme",
      art: { foes: [["scrab", "xixz", "cazou", "ad"], ["braut", "abyss", "jay", "scrab"], ["vini", "cazou", "jay", "abyss"]], names: ["Gardiens", "Bestiaux", "Voyageurs"], title: "La revanche", world: "abyss", cast: ["braut", "abyss", "jay"] },
      bete: { foes: [["scrab", "xixz", "cazou", "ad"], ["prince", "koga", "vini", "ad"], ["vini", "xixz", "cazou", "scrab"]], names: ["Gardiens", "Artistes", "Voyageurs"], title: "La revanche", world: "vini", cast: ["koga", "prince", "vini"] } },

    { map: FORET, mode: "classic", level: "intermediaire", place: "foret", crystal: "vie",
      art: { foes: [["xixz", "vini", "scrab", "cazou", "ad"]], names: ["Gardiens"], title: "Le cœur de la Forêt", cast: ["koga", "prince"] },
      bete: { foes: [["xixz", "vini", "scrab", "cazou", "ad"]], names: ["Gardiens"], title: "Le cœur de la Forêt", cast: ["braut", "jay"] } },
    { map: FORET, mode: "classic", level: "confirme", crystal: "feu",
      art: { foes: [["braut", "xixz", "scrab", "ad", "cazou"]], names: ["Bestiaux"], title: "BRAUT dans l'ombre", world: "braut", cast: ["braut"] },
      bete: { foes: [["koga", "xixz", "vini", "ad", "cazou"]], names: ["Artistes"], title: "VINI dans l'ombre", world: "vini", cast: ["vini"] } },
    { map: FORET, mode: "classic", level: "confirme", crystal: "pierre",
      art: { foes: [["braut", "abyss", "scrab", "jay", "cazou"]], names: ["Bestiaux"], title: "Le dernier cristal", world: "cazou", cast: ["scrab", "cazou"] },
      bete: { foes: [["prince", "vini", "xixz", "koga", "ad"]], names: ["Artistes"], title: "Le dernier cristal", world: "xixz", cast: ["ad", "xixz"] } },

    { map: "map4", mode: "quad", level: "confirme", place: "arene",
      art: { foes: [["scrab", "xixz", "cazou", "ad"], ["vini", "abyss", "cazou", "jay"], ["braut", "scrab", "jay", "xixz"]], names: ["Gardiens", "Voyageurs", "Bestiaux"], title: "Le tournoi commence", cast: ["koga", "prince", "vini"] },
      bete: { foes: [["scrab", "xixz", "cazou", "ad"], ["braut", "koga", "prince", "ad"], ["vini", "cazou", "scrab", "xixz"]], names: ["Gardiens", "Voyageurs", "Artistes"], title: "Le tournoi commence", cast: ["jay", "braut", "abyss"] } },
    { map: "map2", mode: "classic", level: "confirme", place: "royaume",
      art: { foes: [["xixz", "vini", "scrab", "ad", "cazou"]], names: ["Champions"], title: "La demi-finale", cast: ["{garde}"] },
      bete: { foes: [["xixz", "braut", "scrab", "ad", "cazou"]], names: ["Champions"], title: "La demi-finale", cast: ["{garde}"] } },
    { map: "map1", mode: "rampage", level: "extreme", final: true,
      art: { foes: [["braut", "abyss", "jay"]], names: ["Bestiaux"], title: "La finale", world: "braut", cast: ["{abyss}", "braut", "{jay}"] },
      bete: { foes: [["prince", "koga", "vini"]], names: ["Artistes"], title: "La finale", world: "prince", cast: ["{koga}", "{prince}", "vini"] } }
  ];
  /* Défi facultatif de chaque combat : une étoile, sans autre effet. Seuils fixés d'après
     des parties entre IA. lost : champions perdus au plus ; hold : PV de la porte ou du
     cristal du joueur ; kills : éliminations d'un même champion ; smash : cristal détruit.
     null : pas de défi (combat 8, demande de l'utilisateur : il était impossible). */
  var GOALS = [{ lost: 0 }, { rounds: 24 }, { hold: 8 }, { lost: 1 }, { rounds: 16 }, { kills: 4 }, { hold: 12 }, null, { smash: 1 }, { lost: 1 }, { kills: 3 }, { lost: 1 }];
  function goal(i) {
    var g = GOALS[i];
    if (!g) return "";
    return "lost" in g ? (g.lost ? "Gagne en perdant un seul champion au plus." : "Gagne sans perdre un seul champion.") : g.rounds ? "Gagne en " + g.rounds + " manches ou moins." : g.kills ? "Élimine " + g.kills + " adversaires avec le même champion." :
      g.smash ? "Gagne en détruisant le cristal adverse." : (FIGHTS[i].siege ? "Garde la porte" : "Garde ton cristal") + " à " + g.hold + " PV ou plus.";
  }
  function reached(i) {
    var g = GOALS[i], sc = state.score || {}, best = Object.keys(sc).reduce(function (m, k) { return k.charAt(0) === "A" ? Math.max(m, sc[k].k) : m; }, 0);
    if (!g) return false;
    return "lost" in g ? (state.story.lost || 0) <= g.lost : g.rounds ? (state.turnCount || 1) <= g.rounds : g.kills ? best >= g.kills : g.smash ? state.objectives.B <= 0 : state.objectives.A >= g.hold;
  }
  var CRYSTALS = { vie: "ses gardiens regagnent 1 PV par manche s'ils sont à 2 cases ou moins.", feu: "une manche sur trois, les cases autour de lui brûlent.", pierre: "il perd 1 PV de moins par coup tant qu'un gardien est à 2 cases ou moins." };
  /* Recrues de fin de chapitre 1 et 3. Au chapitre 2 : les deux champions de la classe manquante. */
  var RECRUITS = { art: { 2: ["xixz", "ad"], 8: ["cazou", "scrab"] }, bete: { 2: ["cazou", "scrab"], 8: ["xixz", "ad"] } };
  var TITLES = [{ id: "merci", name: "Merci !", need: 1 }, { id: "facile", name: "Trop facile !", need: 2 }];
  var SOLD = [{ id: "stratege", name: "Stratège" }, { id: "sanspeur", name: "Sans peur" }, { id: "legende", name: "Légende" }];      // boutique (shop.js)

  /* ---------- progression ---------- */

  function clean(r, side) {
    if (!r || typeof r !== "object") return null;
    var group = (Array.isArray(r.group) ? r.group : []).filter(function (id, i, l) { return CAST.indexOf(id) >= 0 && l.indexOf(id) === i; });
    SIDES[side].team.forEach(function (id) { if (group.indexOf(id) < 0) group.push(id); });
    var fight = Math.max(0, Math.min(11, r.fight | 0));
    /* une recrue par chapitre fini : un groupe incomplet bloquerait le combat suivant */
    return group.length !== 3 + (fight / 3 | 0) ? null : { fight: fight, group: group, hard: !!r.hard, pick: !!r.pick && fight % 3 === 2 && fight < 11, over: !!r.over && fight === 11 };
  }
  /* Combats gagnés, à relire : une page abîmée est oubliée sans bloquer le reste. */
  function pages(log, side) {
    var l = log && Array.isArray(log[side]) ? log[side] : [], known = function (ids) { return Array.isArray(ids) ? ids.filter(function (id) { return CAST.indexOf(id) >= 0; }) : []; };
    return FIGHTS.map(function (f, i) { var e = l[i]; return e && typeof e === "object" ? { t: Math.max(1, e.t | 0), team: known(e.team), group: known(e.group), hard: !!e.hard, star: !!e.star && !!GOALS[i] } : null; });
  }
  function load() {
    var p = {};
    try { p = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { p = {}; }
    var d = p.done || {}, r = p.runs || {};
    return { runs: { art: clean(r.art, "art"), bete: clean(r.bete, "bete") }, done: { art: Math.max(0, d.art | 0), bete: Math.max(0, d.bete | 0) }, title: typeof p.title === "string" ? p.title : "", log: { art: pages(p.log, "art"), bete: pages(p.log, "bete") }, seen: !!p.seen, theory: { art: theory(p, "art"), bete: theory(p, "bete") } };
  }
  function theory(p, s) { var id = p.theory && p.theory[s]; return LuxRecit.THEORIES.some(function (t) { return t.id === id; }) ? id : ""; }
  function keep(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {} badge(); }
  function wins(p) { return p.done.art + p.done.bete; }
  function titles() { var n = wins(load()); return TITLES.filter(function (t) { return n >= t.need; }); }
  function title() { var id = load().title; return titles().concat(SOLD.filter(function (t) { return !!window.LuxShop && LuxShop.owns("title", t.id); })).filter(function (t) { return t.id === id; })[0] || null; }
  function setTitle(id) { var p = load(); p.title = id; keep(p); }
  function photoWon(photo) { var p = load(); return photo === "artiste" ? p.done.art > 0 : photo === "bestial" ? p.done.bete > 0 : true; }
  /* Chapitres finis au moins une fois, avec l'équipe la plus avancée : les cadres de la bannière. */
  function chapters() {
    var p = load();
    return Math.max.apply(null, ["art", "bete"].map(function (s) {
      var r = p.runs[s], n = r ? (r.fight / 3 | 0) + (r.pick ? 1 : 0) : 0;
      return p.done[s] ? 4 : Math.max(n, p.log[s][8] ? 3 : p.log[s][5] ? 2 : p.log[s][2] ? 1 : 0);
    }));
  }
  /* La bannière du joueur montre son titre et ce qu'il a gagné. */
  function badge() { if (window.LuxBanner) LuxBanner.refresh(); }

  /* ---------- combat du moment ---------- */

  /* Un champion recruté ne se bat plus contre toi : l'autre de sa classe prend sa place
     (sauf si tu as recruté les deux : il n'y a que deux champions par classe). */
  function stand(id, group) {
    if (group.indexOf(id) < 0) return id;
    var other = CAST.filter(function (o) { return o !== id && charRole(o) === charRole(id); })[0];
    return other && group.indexOf(other) < 0 ? other : id;
  }
  /* {chef} : le chef des Artistes, ou VINI si PRINCE a rejoint les Bestiaux. {ami} : la
     dernière recrue. {garde} : un gardien qui n'a pas rejoint l'équipe. */
  function face(id, group) {
    if (id.charAt(0) !== "{") return id;
    id = id.slice(1, -1);
    if (id === "chef") return group.indexOf("prince") < 0 ? "prince" : "vini";
    if (id === "ami") return group[group.length - 1];
    if (id === "garde") return ["cazou", "xixz", "scrab", "ad"].filter(function (o) { return group.indexOf(o) < 0; })[0];
    return stand(id, group);
  }
  function told(text, group) { return text.replace(/\{\w+\}/g, function (m) { return charById(face(m, group)).name; }); }
  function fightOf(run, side) {
    var f = FIGHTS[run.fight], s = f[side];
    var foes = s.foes.map(function (t) { return t.map(function (id) { return stand(id, run.group); }); }), all = [].concat.apply([], foes);
    /* le chef : celui que l'histoire montre d'abord ; en finale, il se transforme */
    var cast = s.cast.map(function (id) { return face(id, run.group); }), chief = f.final ? face(side === "art" ? "braut" : "{chef}", run.group) : cast.filter(function (id) { return all.indexOf(id) >= 0 && run.group.indexOf(id) < 0; })[0] || all.filter(function (id) { return run.group.indexOf(id) < 0; })[0] || all[0];
    return { mode: f.mode, map: f.map, mods: !!f.mods, final: !!f.final, siege: f.siege || null, crystal: f.crystal || "", chief: chief, size: f.siege ? 3 : MODES[f.mode].size, place: f.place, level: !run.hard ? f.level : f.mode === "quad" ? "confirme" : "extreme", plus: run.hard ? 1 : f.plus || 0,
      foes: foes, names: s.names, title: told(s.title, run.group), world: s.world && face(s.world, run.group),
      cast: cast };
  }
  function choices(run, side) {
    var fixed = RECRUITS[side][run.fight];
    if (fixed) return fixed.filter(function (id) { return run.group.indexOf(id) < 0; });
    var have = run.group.map(charRole);
    return CAST.filter(function (id) { return have.indexOf(charRole(id)) < 0; });
  }
  function star(e) { return e && e.star ? '<i class="st-star" role="img" aria-label="Défi réussi">★</i>' : ""; }
  function rival(side, id) { return SIDES[side === "art" ? "bete" : "art"].team.indexOf(id) >= 0; }

  /* ---------- ce qui est déjà vécu ---------- */

  var side = "art", view = "hub", team = [], first = [], lost = false, chosen = "", timer = 0;
  var at = 0, step = 0, part = "before", chap = 0, again = null, fresh = -1, running = null, quiet = 0;
  var CALM = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var PLACES = ["vallee", "royaume", "foret", "arene"];
  /* Où se trouve chaque combat sur le continent (monde.webp), en pour cent. */
  var SPOTS = [[9, 55], [21.5, 45.5], [24.5, 67.5], [72.5, 29.5], [61.5, 54.5], [84.5, 42.5], [37, 55], [49.5, 40.5], [34, 31], [76, 64], [64, 76.5], [12.5, 76.5]];      // réglé pour que les noms ne se touchent pas dès 667 px de large : remesurer avant d'y toucher

  function won(p, s, i) { var r = p.runs[s]; return !!p.log[s][i] || p.done[s] > 0 || !!r && (i < r.fight || i === r.fight && (r.pick || r.over)); }
  function playing(p, s) { var r = p.runs[s]; return r && !r.over ? r : null; }
  /* Groupe du joueur au moment d'un combat ; reconstitué pour une histoire finie avant le grimoire. */
  function groupAt(p, s, i) {
    var need = 3 + (i / 3 | 0), e = p.log[s][i], r = p.runs[s], g = e && e.group.length === need ? e.group.slice() : r ? r.group.slice(0, need) : SIDES[s].team.slice();
    while (g.length < need) g.push(choices({ fight: g.length * 3 - 7, group: g }, s)[0]);
    return g;
  }
  function past(i) { var p = load(), e = p.log[side][i]; return { fight: i, group: groupAt(p, side, i), hard: !!e && e.hard }; }
  function now() { return again || load().runs[side]; }

  /* ---------- morceaux de page ---------- */

  function name(id) { return esc(charById(id).name); }
  function fig(id, cls) { return '<img class="' + (cls || "") + '" src="figurines/' + id + '.webp" alt="' + name(id) + '" draggable="false">'; }
  function mug(id) { return '<span class="st-mug" style="--at:' + CAST_FACES.indexOf(id) + '"></span>'; }
  var CAST_FACES = ["abyss", "ad", "ark", "betta", "braut", "calix", "cazou", "dicrum", "fakie", "guard", "jay", "koga", "moms", "prince", "ranium", "rapido", "scrab", "se7en", "vini", "xixz"];   // ordre de portraits.png
  function button(act, label, cls, data) { return '<button type="button" class="' + (cls || "st-go") + '" data-do="' + act + '"' + (data || "") + ">" + label + "</button>"; }
  function on(key, v) { return " data-" + key + '="' + v + '"'; }
  function picture(o, extra) {
    return '<div class="st-plate">' + (o.place ? '<div class="st-land ' + o.place + '"></div>' : '<canvas data-world="' + o.world + '"></canvas>') +
      '<div class="st-cast n' + o.cast.length + '">' + o.cast.map(function (id) { return fig(id); }).join("") + "</div>" + (extra || "") + "</div>";
  }
  function plate(o, extra) { return '<div class="st-pg st-left">' + picture(o, extra) + "</div>"; }
  function book(left, right) { return '<div class="st-book">' + left + '<div class="st-pg st-right">' + right + "</div></div>"; }
  function para(list) { return list.map(function (t) { return "<p>" + esc(t) + "</p>"; }).join(""); }
  function kick(i) { return '<p class="st-kick">' + CHAPTERS[i / 3 | 0] + " · Combat " + (i % 3 + 1) + " sur 3</p>"; }
  function head(t) { return '<h2 id="story-title">' + esc(t) + "</h2>"; }

  /* Lignes du récit : le livre raconte, les champions parlent avec leur visage. */
  function speaker(line, group) { var m = /^([a-z]+|\{\w+\}):/.exec(line); return m ? { id: face(m[1], group), text: line.slice(m[0].length) } : null; }
  function tale(lines, group) {
    var turn = {}, n = 0;
    return lines.map(function (l) {
      var s = speaker(l, group);
      if (!s) return "<p>" + esc(told(l, group)) + "</p>";
      if (!(s.id in turn)) turn[s.id] = n++ % 2;
      return '<div class="st-say' + (turn[s.id] ? " right" : "") + '">' + mug(s.id) + "<p><b>" + name(s.id) + "</b>«\u00a0" + esc(told(s.text, group)) + "\u00a0»</p></div>";
    }).join("");
  }
  /* L'image suit ceux qui parlent. */
  function scene(lines, f, group) {
    var cast = [];
    lines.forEach(function (l) { var s = speaker(l, group); if (s && cast.indexOf(s.id) < 0) cast.push(s.id); });
    return cast.length ? { world: cast[0], cast: cast } : f;
  }
  function stars(p) { return p.log[side].filter(function (e) { return e && e.star; }).length; }
  /* Ce que rapporte la victoire : l'étoile du défi, et le cadre à la fin d'un chapitre. */
  function prize(p) {
    var e = p.log[side][at], f = at % 3 === 2 && PROFILE_FRAMES[(at + 1) / 3], own = loadProfile();      // un cadre par chapitre, dans le même ordre
    return !f && !GOALS[at] ? "" : '<ul class="st-facts">' + dare(at, e && e.star) + (f ? '<li class="st-frame">' + LuxBanner.photo({ avatar: own.avatar, frame: f }) + "<span><b>Cadre « " + LuxBanner.choices.frame.list[f].name + " »</b> gagné pour ta bannière. " +
      (own.frame === f ? "" : button("frame", "Le porter", "st-alt", on("id", f))) + "</span></li>" : "") + "</ul>";
  }
  function dare(i, done) { return !GOALS[i] ? "" : '<li class="st-dare' + (done ? " won" : "") + '"><b>' + (done ? "★ Défi réussi" : "Défi") + "</b> " + goal(i) + "</li>"; }
  function words(i) { return LuxRecit.FIGHTS[side][i]; }
  function clue(i, group) { return '<p class="st-clue"><b>Indice ' + (i + 1) + " sur le roi.</b> " + esc(told(words(i).clue, group)) + "</p>"; }

  /* Le livre et ses marque-pages. */
  function ribbons(p, sel) {
    var r = p.runs[side], reach = function (c) { return won(p, side, c * 3) || r && r.fight >= c * 3; };
    var tab = function (key, long, short, act, data, off) { return '<button type="button" class="st-tab ' + key + (sel === key ? " on" : "") + '" data-do="' + act + '"' + data + (off ? " disabled" : "") + (sel === key ? ' aria-current="page"' : "") + "><span>" + long + "</span><i>" + short + "</i></button>"; };
    return '<nav class="st-tabs" aria-label="Marque-pages">' + tab("map", "La carte", "Carte", "map", "") +
      CHAPTERS.map(function (c, i) { return tab("c" + i, reach(i) ? c : "Page scellée", i + 1, "chapter", on("i", i), !reach(i)); }).join("") +
      tab("king", "Le roi disparu", "Roi", "king", "") + tab("out", "Fermer", "Fermer", "hub", "") + "</nav>";
  }

  /* ---------- écrans ---------- */

  function camp(p, s) {
    var S = SIDES[s], r = playing(p, s), w = state.story, act;
    var resume = r && canResumeGame() && w && w.side === s && w.fight === r.fight && !!w.hard === r.hard && !w.replay;
    if (resume) act = button("resume", "Reprendre le combat") + button("go", "Ouvrir le grimoire", "st-alt", on("side", s));
    else if (r) act = button("go", "Continuer", "", on("side", s)) + button("restart", "Recommencer", "st-alt", on("side", s));
    else if (p.done[s]) act = button("go", "Grimoire", "", on("side", s)) + button("new", "Rejouer", "st-alt", on("side", s)) + button("hard", "Mode difficile", "st-alt", on("side", s));
    else act = button("new", S.choose, "", on("side", s));
    return '<section class="st-camp ' + s + '" data-side="' + s + '"><div class="st-beam"></div><div class="st-pool"></div><div class="st-trio">' + [1, 0, 2].map(function (i) { return "<i>" + fig(S.team[i], "still") + "</i>"; }).join("") +
      '</div><div class="st-name">' + button("look", S.name, "st-who", on("side", s)) + '<p class="st-idea">' +
      (r ? "Chapitre " + ((r.fight / 3 | 0) + 1) + ", combat " + (r.fight % 3 + 1) + " sur 3" + (r.hard ? " · Mode difficile" : "") : p.done[s] ? "Histoire terminée" + (p.done[s] > 1 ? " " + p.done[s] + " fois" : "") : "«\u00a0" + S.idea + "\u00a0»") +
      '</p><div class="st-act">' + act + "</div></div></section>";
  }

  /* La page secrète répond au joueur, pour chaque histoire où il a choisi une réponse. */
  function verdict() {
    var p = load(), told = [];
    return ["art", "bete"].map(function (s) {
      var t = LuxRecit.THEORIES.filter(function (x) { return x.id === p.theory[s]; })[0];
      if (!t || told.indexOf(t.id) >= 0) return "";
      told.push(t.id);
      return '<p class="st-clue"><b>' + (t.ok ? "Tu avais raison." : "Tu avais répondu : « " + esc(t.text) + " »") + "</b> " + esc(t.why) + "</p>";
    }).join("");
  }

  var VIEWS = {
    /* La salle du trône : les deux équipes attendent, la lumière suit le choix. */
    hub: function () {
      var p = load();
      return '<div class="st-hall"><picture><source media="(max-aspect-ratio: 1/1)" srcset="trone-portrait.webp"><img class="st-room" src="trone.webp" alt=""></picture><h2 id="story-title">Qui doit prendre le trône ?</h2>' + camp(p, "art") + camp(p, "bete") +
        '<div class="st-foot">' + button("close", "Menu principal", "st-alt") + button("intro", "Revoir le début", "st-alt") + (p.done.art && p.done.bete ? button("secret", "Page secrète", "st-alt") : "") + '</div><div class="st-cause" aria-live="polite"></div></div>';
    },
    /* La carte : le pays reprend ses couleurs là où l'équipe a gagné. */
    map: function (run) {
      var p = load(), next = playing(p, side), n = next ? next.fight : -1, done = SPOTS.map(function (s, i) { return won(p, side, i); });
      var mask = SPOTS.map(function (s, i) { return done[i] ? "radial-gradient(circle at " + s[0] + "% " + s[1] + "%,#000 " + (i === fresh ? "calc(var(--r) * .5)" : "9%") + ",#0000 " + (i === fresh ? "var(--r)" : "19%") + ")" : ""; }).filter(Boolean).join(",") || "linear-gradient(#0000,#0000)";
      var road = SPOTS.map(function (s, i) {
        var a = SPOTS[i - 1];
        return a && done[i - 1] && (done[i] || i === n) ? '<path class="' + (i === n ? "next" : "") + '" d="M' + a.join(" ") + " Q" + (a[0] + s[0]) / 2 + " " + ((a[1] + s[1]) / 2 - 8) + " " + s.join(" ") + '"/>' : "";
      }).join("");
      var spots = SPOTS.map(function (s, i) {
        var f = fightOf({ fight: i, group: groupAt(p, side, i) }, side), where = ' style="left:' + s[0] + "%;top:" + s[1] + '%"';
        if (i === n && !next.pick) return '<button type="button" class="st-spot now" data-do="page"' + where + ">" + (i + 1) + "<em>" + esc(f.title) + "</em></button>";
        if (done[i]) return '<button type="button" class="st-spot' + (i === fresh ? " fresh" : "") + '" data-do="read" data-i="' + i + '"' + where + ' aria-label="Relire : ' + esc(f.title) + (p.log[side][i] && p.log[side][i].star ? ", défi réussi" : "") + '">' + mug(f.cast[0]) + star(p.log[side][i]) + "<em>" + esc(f.title) + "</em></button>";
        return '<span class="st-spot lock"' + where + ">" + (i + 1) + "</span>";
      }).join("");
      return ribbons(p, "map") + '<div class="st-book"><h2 id="story-title" class="st-hide">La carte de ton histoire</h2><div class="st-sheet"><div class="st-world" style="--mask:' + mask + '"><img class="old" src="monde.webp" alt=""><img class="new" src="monde.webp" alt=""><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' + road + "</svg>" + spots + "</div></div>" +
        '<div class="st-next">' + (next ? next.pick ? button("recruit", "Choisir une recrue") : button("page", (n ? "Combat " + (n + 1) : "Premier combat") + " : " + esc(fightOf(next, side).title)) : "<p>Touche un combat pour le relire.</p>") + "</div></div>";
    },
    chapter: function () {
      var p = load(), r = playing(p, side), S = SIDES[side];
      return ribbons(p, "c" + chap) + book(plate({ place: PLACES[chap], cast: [S.team[1], S.team[0], S.team[2]] }), '<p class="st-kick">Chapitre ' + (chap + 1) + "</p>" + head(CHAPTERS[chap]) + '<ul class="st-fights">' + [0, 1, 2].map(function (k) {
        var i = chap * 3 + k, n = r && r.fight === i && !r.pick, w = !n && won(p, side, i), e = p.log[side][i];
        return '<li><button type="button" data-do="' + (n ? "page" : "read") + '" data-i="' + i + '"' + (w || n ? "" : " disabled") + "><b>" + (i + 1) + "</b><span>" + (w || n ? esc(fightOf({ fight: i, group: groupAt(p, side, i) }, side).title) + (w ? star(e) : "") : "Page scellée") +
          "<small>" + (w ? e ? "Gagné en " + e.t + " manche" + (e.t > 1 ? "s" : "") : "Gagné" : n ? "Prochain combat" : "Continue l'histoire pour l'ouvrir") + "</small></span></button></li>";
      }).join("") + '</ul><div class="st-act">' + button("arrive", "Revoir l'arrivée", "st-alt") + (chap === 3 && p.done[side] ? button("ending", "Revoir la fin", "st-alt") + button("gifts", "Mes récompenses", "st-alt") : "") + "</div>");
    },
    /* L'enquête : un indice par victoire. */
    king: function () {
      var p = load(), found = 0, rows = SPOTS.map(function (s, i) {
        var w = won(p, side, i);
        found += w ? 1 : 0;
        return '<li class="' + (w ? "" : "no") + '"><b>' + (i + 1) + "</b><span>" + (w ? esc(told(words(i).clue, groupAt(p, side, i))) : "Indice à trouver") + "</span></li>";
      });
      var end = found < 12 ? "Chaque victoire apporte un indice." : p.done.art && p.done.bete ? "La page secrète donne la réponse." : "Personne n'a retrouvé le roi. Termine l'histoire avec l'autre équipe pour ouvrir la page secrète.";
      return ribbons(p, "king") + book('<div class="st-pg st-left st-case"><p class="st-kick">' + found + " indice" + (found > 1 ? "s" : "") + " sur 12</p>" + head("Le roi disparu") + "<p>" + end + '</p><ol class="st-clues">' + rows.slice(0, 6).join("") + "</ol></div>", '<ol class="st-clues">' + rows.slice(6).join("") + "</ol>" + (found > 10 && !(p.done.art && p.done.bete) ? '<div class="st-act">' + button("guess", p.theory[side] ? "Changer ma réponse" : "Donner ma réponse", "st-alt") + "</div>" : "") + (found === 12 && p.done.art && p.done.bete ? '<div class="st-act">' + button("secret", "Lire la page secrète") + "</div>" : ""));
    },
    /* Relire un combat gagné : avant, le combat, après. */
    read: function () {
      var p = load(), run = past(at), f = fightOf(run, side), w = words(at), e = p.log[side][at], body, pic = f;
      if (part === "fight") {
        var mine = e && e.team.length ? e.team : run.group;
        body = '<div class="st-duel"><h3>Ton équipe</h3><div>' + mine.map(function (id) { return fig(id); }).join("") + "</div>" + f.foes.map(function (t, i) { return "<h3>" + esc(f.names[i]) + "</h3><div>" + t.map(function (id) { return fig(id); }).join("") + "</div>"; }).join("") + "</div>" +
          '<ul class="st-facts"><li>' + MODES[f.mode].name + "</li><li>Niveau : <b>" + LEVELS[f.level] + "</b></li><li><b>" + (e ? "Gagné en " + e.t + " manche" + (e.t > 1 ? "s" : "") : "Gagné") + "</b></li>" + dare(at, e && e.star) + '</ul><div class="st-act">' + button("replay", "Rejouer ce combat") + "</div>";
      } else if (part === "after") { body = tale(w.after, run.group) + clue(at, run.group); pic = scene(w.after, f, run.group); }
      else { body = tale(w.before[0].concat(w.before[1]), run.group); pic = scene(w.before[1], f, run.group); }
      var prev = at > 0 && won(p, side, at - 1), next = at < 11 && won(p, side, at + 1);
      return ribbons(p, "c" + (at / 3 | 0)) + book(plate(pic, '<span class="st-stamp">Gagné</span>'), kick(at) + head(f.title) + '<div class="st-parts" role="group" aria-label="Pages du combat">' +
        [["before", "Avant"], ["fight", "Le combat"], ["after", "Après"]].map(function (o) { return '<button type="button" data-do="part" data-part="' + o[0] + '" aria-pressed="' + (part === o[0]) + '">' + o[1] + "</button>"; }).join("") + '</div><div class="st-text">' + body +
        '</div><div class="st-turns"><button type="button" data-do="read" data-i="' + (at - 1) + '"' + (prev ? "" : " disabled") + '>Combat précédent</button><button type="button" data-do="read" data-i="' + (at + 1) + '"' + (next ? "" : " disabled") + ">Combat suivant</button></div>");
    },
    /* Avant le combat : deux pages, puis la préparation. */
    page: function (run) {
      var f = fightOf(run, side), lines = words(run.fight).before[step];
      return book(plate(step ? scene(lines, f, run.group) : f), kick(run.fight) + head(f.title) + '<div class="st-text">' + tale(lines, run.group) + '</div><div class="st-act">' + (step ? button(f.final && !load().theory[side] ? "guess" : "team", f.final && !load().theory[side] ? "Que penses-tu du roi ?" : "Préparer l'équipe") + button("page", "Page précédente", "st-alt") : button("more", "Tourner la page") + button("map", "Grimoire", "st-alt")) + "</div>");
    },
    after: function () {
      var p = load(), run = past(at), f = fightOf(run, side), w = words(at), r = p.runs[side];
      return book(plate(scene(w.after, f, run.group), '<span class="st-stamp">Gagné</span>'), kick(at) + head("Après le combat") + '<div class="st-text">' + tale(w.after, run.group) + clue(at, run.group) + prize(p) + '</div><div class="st-act">' +
        (r && r.pick ? button("recruit", "Tourner la page") : r && r.over ? button("ending", "Voir la fin") : button("map", "Continuer")) + "</div>");
    },
    /* L'enquête du joueur : une seule réponse, vérifiée par la page secrète. */
    guess: function () {
      var p = load(), sel = p.theory[side];
      return book('<div class="st-pg st-left st-case"><p class="st-kick">Tes indices</p><ol class="st-clues">' + SPOTS.map(function (s, i) { return won(p, side, i) ? "<li><b>" + (i + 1) + "</b><span>" + esc(told(words(i).clue, groupAt(p, side, i))) + "</span></li>" : ""; }).join("") + "</ol></div>",
        '<p class="st-kick">Le roi disparu</p>' + head("Qu'est-il arrivé au roi ?") + "<p>Relis tes indices, puis choisis ta réponse. La page secrète dira si tu avais raison.</p>" +
        '<div class="st-guess" role="group" aria-label="Ta réponse">' + LuxRecit.THEORIES.map(function (t) { return '<button type="button" data-do="theory" data-id="' + t.id + '" aria-pressed="' + (sel === t.id) + '">' + esc(t.text) + "</button>"; }).join("") + "</div>" +
        '<div class="st-act">' + (now() && now().fight === 11 && !now().over ? sel ? button("team", "Préparer l'équipe") : '<button type="button" class="st-go" disabled>Choisis une réponse</button>' : button("king", "Retour à l'enquête")) + "</div>");
    },
    team: function (run) {
      var f = fightOf(run, side), M = MODES[f.mode], classic = f.mode === "classic" && !f.siege;
      var foes = f.foes.map(function (t, i) { return '<div class="st-foes"><h4>' + esc(f.names[i]) + "</h4><div>" + t.map(function (id) { return "<figure>" + fig(id) + "<figcaption>" + name(id) + "</figcaption></figure>"; }).join("") + "</div></div>"; }).join("");
      var missing = classic ? 3 - first.length : f.size - team.length;
      return book('<div class="st-pg st-left st-versus' + (f.foes.length > 1 ? " many" : "") + '"><h3>' + (f.foes.length > 1 ? "Tes adversaires" : "Ton adversaire") + "</h3>" + foes + "</div>",
        kick(run.fight) + head(lost ? "On recommence" : "Prépare ton équipe") + "<p>" + (lost ? again ? "Ta première victoire compte toujours. " : "Le combat n'est pas encore gagné. Rien n'est perdu. " : "") + (f.siege ? "Protège la porte pendant " + f.siege.rounds + " manches. Si elle tombe, le combat est perdu." : M.rule) + "</p>" +
        '<ul class="st-facts"><li>' + (f.siege ? "Siège" : M.name) + "</li><li>Niveau : <b>" + LEVELS[f.level] + "</b></li>" + (f.plus ? "<li>Adversaires : <b>+" + f.plus + " PV</b></li>" : "") + (f.mods ? "<li><b>Le terrain change</b></li>" : "") + (f.siege ? "<li>La porte : <b>" + f.siege.hp + " PV</b></li><li>Les gardiens jouent <b>deux champions par tour</b>, toi un seul.</li>" : "") +
        (f.crystal ? "<li><b>" + CRYSTAL_NAMES[f.crystal] + " :</b> " + CRYSTALS[f.crystal] + "</li>" : "") + (f.final ? "<li><b>" + name(f.chief) + "</b> cache une force. Méfie-toi quand il ne lui reste que 4 PV.</li>" : "") + dare(run.fight, again && load().log[side][run.fight] && load().log[side][run.fight].star) + (f.foes.some(function (t) { return t.some(function (id) { return run.group.indexOf(id) >= 0; }); }) ? "<li>Deux équipes peuvent avoir le même champion.</li>" : "") + "</ul>" +
        '<div class="st-mine" role="group" aria-label="Mon équipe">' + run.group.map(function (id) {
          var on = team.indexOf(id) >= 0, top = classic && first.indexOf(id) >= 0;
          return '<button type="button" class="st-mate' + (on ? " on" : "") + (classic && on && !top ? " back" : "") + '" data-do="mate" data-id="' + id + '" aria-pressed="' + (classic ? top : on) + '">' + fig(id) + "<b>" + name(id) + "</b><small>" + (!on ? "Au repos" : classic ? (top ? "Titulaire" : "Réserve") : roleLabel(charRole(id))) + "</small></button>";
        }).join("") + "</div>" +
        '<div class="st-act">' + (missing ? '<button type="button" class="st-go" disabled>Encore ' + missing + (classic ? " titulaire" : " champion") + (missing > 1 ? "s" : "") + "</button>" : button("fight", "Au combat")) + (again ? button("read", "Retour", "st-alt", on("i", run.fight)) : button("page", "Relire l'histoire", "st-alt")) + "</div>");
    },
    recruit: function (run) {
      var list = choices(run, side), late = run.fight === 8;
      return book('<div class="st-pg st-left st-two">' + list.map(function (id) {
        var c = charById(id);
        return '<section><div class="st-pic"><canvas data-world="' + id + '"></canvas>' + fig(id) + "</div><h3>" + name(id) + "<small>" + roleLabel(c.role) + " · " + c.hp + " PV · " + c.atk + " attaque</small></h3>" + button("choose", "Choisir " + name(id), "", on("id", id)) + "</section>";
      }).join("") + "</div>", '<p class="st-kick">Fin du chapitre ' + ((run.fight / 3 | 0) + 1) + "</p>" + head("Qui rejoint ton équipe ?") +
        para([late ? "Les deux gardiens de la Forêt veulent t'accompagner au tournoi. Tu ne peux en choisir qu'un." : "Deux adversaires battus veulent te suivre. Tu ne peux en choisir qu'un."]) +
        list.map(function (id) { var c = charById(id); return '<p class="st-abi"><b>' + name(id) + " · " + esc(c.ability.name) + "</b> " + esc(abilitySheet(c).regle) + (rival(side, id) ? " <i>Champion rival : ce choix est une trahison de son camp.</i>" : "") + "</p>"; }).join(""));
    },
    joined: function (run) {
      var id = run.group[run.group.length - 1], traitor = rival(side, id), other = traitor ? stand(id, run.group) : "", J = LuxRecit.JOINS[side][id];
      return book(plate({ world: id, cast: [id] }), '<p class="st-kick">Nouvelle recrue</p>' + head(charById(id).name + " te rejoint") +
        '<div class="st-text">' + tale(["Le soir, " + charById(id).name + " s'assoit près de vous et parle."].concat(J.why.map(function (t) { return id + ":" + t; }), traitor ? "Dans l'autre camp, son départ fait du bruit." : "Les autres gardiens regardent " + charById(id).name + " partir.", J.friend), run.group) +
        "<p>" + (traitor ? esc(charById(other).name) + " prendra sa place dans l'équipe rivale." : "Avant chaque combat, tu choisis qui joue. Une équipe ne prend qu'un champion par classe.") + "</p></div>" +
        '<div class="st-act">' + button("onward", "Chapitre suivant") + "</div>");
    },
    gifts: function () {
      var p = load(), S = SIDES[side], n = wins(p), t = TITLES.filter(function (x) { return x.need === Math.min(2, n); })[0], both = p.done.art && p.done.bete;
      return book('<div class="st-pg st-left st-gift"><svg viewBox="0 0 68 68" aria-hidden="true"><use href="#avatar-' + S.photo + '"/></svg><b>' + (t ? t.name : "") + "</b></div>",
        '<p class="st-kick">' + S.name + "</p>" + head("Tes récompenses") + '<ul class="st-list"><li><b>Photo de profil</b> aux couleurs de ton équipe.</li>' + (n >= 2 ? "<li><b>Photo « Couronne d'or »</b> pour ta bannière.</li>" : "") + (t ? "<li><b>Titre « " + t.name + " »</b>, affiché sous ton nom.</li>" : "") +
        "<li><b>Mode difficile</b> : adversaires au niveau de la finale (Confirmé à 4 équipes), avec 1 PV de plus.</li><li>" + (both ? "<b>Page secrète</b> : elle est ouverte." : "<b>Page secrète</b> : termine l'histoire avec l'autre équipe pour la lire.") + "</li>" + (stars(p) ? "<li><b>" + stars(p) + " étoile" + (stars(p) > 1 ? "s" : "") + " sur " + GOALS.filter(Boolean).length + "</b> : rejoue un combat du grimoire pour réussir son défi.</li>" : "") + "</ul>" +
        '<div class="st-act">' + (both ? button("secret", "Lire la page secrète") : button("hub", "Terminer")) + button("photo", "Utiliser la photo", "st-alt") + "</div>");
    },
    secret: function () {
      var S = LuxRecit.SECRET;
      return book(plate({ world: "xixz", cast: ["scrab", "xixz", "cazou", "ad"] }), '<p class="st-kick">Page secrète</p>' + head(S.title) + '<div class="st-text">' + para(S.text) + verdict() + '</div><div class="st-act">' + button("hub", "Fermer le livre") + "</div>");
    }
  };

  var FREE = ["hub", "gifts", "secret"];          // les écrans qui ne demandent pas d'histoire commencée
  var pages1 = 0;
  function render(next, turn) {
    var p = load(), run = now();
    stopFilm();
    if (window.LuxSound && turn) LuxSound.ui(next === "gifts" || next === "joined" || next === "secret" ? "gagne" : "page" + (1 + pages1++ % 2));
    if (FREE.indexOf(next) < 0 && !run && !p.done[side]) next = "hub";
    view = next;
    body.innerHTML = VIEWS[view](run);
    dialog.dataset.view = view;
    body.classList.toggle("turn", !!turn && !!body.querySelector(".st-right"));
    paint();
    long();
    if (view === "hub") hub(p);
    if (view === "map") {
      var sheet = body.querySelector(".st-sheet"), spot = body.querySelector(".st-spot.now") || body.querySelector(".st-spot.fresh");
      if (spot) sheet.scrollLeft = spot.offsetLeft - sheet.clientWidth / 2;
      fresh = -1;
      /* le joueur lit la page : pendant ce temps, le combat à venir se charge */
      if (run && window.LuxView && LuxView.prepare) { var f = fightOf(run, side); LuxView.prepare([].concat.apply(run.group.slice(0, f.size), f.foes), f.map); }
    }
    var focus = view === "hub" ? null : body.querySelector(".st-go:not(:disabled)") || body.querySelector(".st-parts [aria-pressed=true]") || body.querySelector("button:not(:disabled)");
    /* Au trône, le livre garde les touches : sinon la partie cachée derrière les reçoit. */
    (focus || dialog).focus({ preventScroll: true });
    if (turn) hush(350);
  }
  /* Page plus haute que le livre : story.css garde alors ses boutons visibles. */
  function long() { var r = body.querySelector(".st-right"); if (r) { r.classList.remove("long"); r.classList.toggle("long", r.scrollHeight > r.clientHeight + 2); } }
  /* Un double appui ne doit pas toucher l'écran qui vient d'arriver. */
  function hush(ms) { quiet = Date.now() + ms; }
  function paint() {
    if (!window.LuxWorlds) return;
    Array.prototype.forEach.call(body.querySelectorAll("canvas"), function (c) {
      var w = c.clientWidth, h = c.clientHeight;
      if (!w || !h) return;
      c.width = w; c.height = h;
      LuxWorlds.paint(c, c.dataset.world, 0.5);
    });
  }
  window.addEventListener("resize", function () { clearTimeout(timer); timer = setTimeout(function () { if (dialog.open) { paint(); long(); } }, 150); });

  /* ---------- salle du trône ---------- */

  /* Champions vivants : la photo laisse place à la boucle filmée quand elle est chargée. */
  function alive(s, kind) {
    if (CALM) return;
    Array.prototype.forEach.call(body.querySelectorAll(".st-camp." + s + " .st-trio i"), function (box, i) {
      if (box.querySelector("." + kind)) return;
      var img = new Image();
      img.className = kind; img.alt = ""; img.draggable = false;
      img.onload = function () { box.classList.add("has-" + kind); };
      box.appendChild(img);
      img.src = "figurines/" + SIDES[s].team[[1, 0, 2][i]] + "-" + kind + ".webp";
    });
  }
  function hub(p) {
    alive("art", "repos"); alive("bete", "repos");
    var w = state.story, r = ["art", "bete"].filter(function (s) { return playing(p, s); });
    if (r.length) look(r.length > 1 && w && r.indexOf(w.side) >= 0 ? w.side : r[0]);
  }
  function look(s) {
    var hall = body.querySelector(".st-hall");
    if (!hall || hall.classList.contains("over") || hall.dataset.on === s) return;
    hall.dataset.on = s;
    if (!playing(load(), s)) alive(s, "joie");
  }
  body.addEventListener("pointerover", function (e) {
    var c = e.pointerType !== "touch" && view === "hub" && e.target.closest(".st-camp");
    if (c) look(c.dataset.side);
  });
  /* L'équipe choisie avance devant le trône, puis l'histoire commence. */
  function pledge(s, hard) {
    var hall = body.querySelector(".st-hall");
    if (!hall || hall.classList.contains("over")) return;
    look(s);
    if (window.LuxSound) LuxSound.ui("jouer");
    hall.classList.add("over");
    hall.querySelector(".st-camp." + s).classList.add("chosen");
    hall.querySelector(".st-cause").innerHTML = "<b>" + SIDES[s].cause + "</b><p>" + SIDES[s].leave + "</p>";
    clearTimeout(running);
    running = setTimeout(function () { begin(s, hard); }, CALM ? 1600 : 3600);
  }

  /* ---------- films ---------- */

  function stopFilm() { clearTimeout(running); running = null; body.onclick = null; roll = null; }
  var roll = null;
  /* Une phrase à la fois ; un appui passe à la suivante, « Passer » va à la fin. */
  function film(scenes, then) {
    stopFilm();
    view = dialog.dataset.view = "film";
    body.classList.remove("turn");
    body.innerHTML = '<div class="st-film">' + scenes.map(function (s) {
      var o = "object-position:var(--o);transform-origin:var(--o)";
      return '<div class="st-shot' + (s.c || s.face ? " cast" : "") + '" style="--a:' + (s.a || 1) + ";--z:" + (s.z || 1.08) + ";--ol:" + (s.o || "50% 50%") + ";--op:" + (s.op || s.o || "50% 50%") + '">' +
        (s.b === "trone" ? '<picture><source media="(max-aspect-ratio: 1/1)" srcset="trone-portrait.webp"><img class="st-back" src="trone.webp" alt="" style="' + o + '"></picture>' : s.b ? '<img class="st-back" src="' + s.b + '.webp" alt="" style="' + o + '">' : '<div class="st-back"><canvas data-world="' + s.w + '"></canvas></div>') + '<div class="st-shade"></div>' +
        (s.c ? '<div class="st-crew' + (s.n ? " talks" : "") + (s.joy && !CALM ? " joy" : "") + '">' + s.c.map(function (id) { return '<img' + (id === s.n ? ' class="says"' : "") + ' src="figurines/' + id + (s.joy && !CALM ? "-joie" : "") + '.webp" alt="">'; }).join("") + "</div>" : "") +
        (s.face ? '<div class="st-facing' + (s.n ? " talks" : "") + '">' + s.face.map(function (id) { return '<img' + (id === s.n ? ' class="says"' : "") + ' src="figurines/' + id + '.webp" alt="">'; }).join("") + "</div>" : "") + "</div>";
    }).join("") + '<h2 id="story-title" class="st-hide">Histoire</h2><p class="st-line" aria-live="polite"></p><div class="st-dots" aria-hidden="true">' + scenes.map(function () { return "<i></i>"; }).join("") + '</div><button type="button" class="st-skip">Passer</button></div>';
    paint();
    var n = -1, shots = body.querySelectorAll(".st-shot"), dots = body.querySelectorAll(".st-dots i"), line = body.querySelector(".st-line");
    var end = function () { stopFilm(); then(); hush(600); };
    roll = function () {
      clearTimeout(running);
      if (++n >= scenes.length) { end(); return; }
      var s = scenes[n];
      if (window.LuxSound) LuxSound.ui(s.n ? "parole" + (1 + n % 2) : "page" + (1 + n % 2));
      Array.prototype.forEach.call(shots, function (e, i) { e.classList.toggle("on", i === n); });
      Array.prototype.forEach.call(dots, function (e, i) { e.classList.toggle("on", i <= n); });
      line.innerHTML = "<span>" + (s.n ? "<b>" + name(s.n) + "</b>«\u00a0" + esc(s.t) + "\u00a0»" : esc(s.t)) + "</span>";
      running = setTimeout(roll, 3200 + s.t.length * 48);
    };
    body.querySelector(".st-film").addEventListener("click", function (e) { if (e.target.closest(".st-skip")) end(); else if (roll) roll(); });
    body.querySelector(".st-skip").focus({ preventScroll: true });
    roll();
  }
  function arrive(c, then) { film(LuxRecit.CHAPTERS[side][c], then); }

  /* ---------- préparation du combat ---------- */

  /* Équipe proposée : les premiers du groupe, un par classe. */
  function suggest(run) {
    var key = [side, run.fight, run.group].join();
    if (key === chosen) return;         // relire la page ou recommencer garde le choix du joueur
    chosen = key;
    var size = fightOf(run, side).size, roles = [];
    team = run.group.filter(function (id) { if (roles.length >= size || roles.indexOf(charRole(id)) >= 0) return false; roles.push(charRole(id)); return true; });
    first = team.slice(0, 3);
  }
  function mate(id, run) {
    var f = fightOf(run, side), classic = f.mode === "classic" && !f.siege, size = f.size, at = team.indexOf(id);
    if (at < 0) {
      var same = team.filter(function (o) { return charRole(o) === charRole(id); })[0];
      if (same) { team[team.indexOf(same)] = id; first = first.map(function (o) { return o === same ? id : o; }); }
      else if (team.length < size) team.push(id);
      else team[size - 1] = id;
    } else if (!classic) team.splice(at, 1);
    else if (first.indexOf(id) >= 0) first = first.filter(function (o) { return o !== id; });
    else if (first.length < 3) first.push(id);
    else first[2] = id;
  }

  function begin(s, hard) {
    var p = load();
    p.runs[s] = { fight: 0, group: SIDES[s].team.slice(), hard: !!hard, pick: false, over: false };
    keep(p);
    side = s; lost = false; again = null;
    if (state.story && state.winner) { delete state.story; save(); }     // l'ancienne victoire ne compte pas pour la nouvelle histoire
    arrive(0, function () { render("map"); });
  }

  /* Une seule partie est gardée : prévenir avant d'effacer celle en cours. */
  function fight() { confirmDropGame().then(function (yes) { if (yes) launch(); }); }
  function launch() {
    var run = now(), f = fightOf(run, side), names = {}, teams = { A: team.slice() };
    f.foes.forEach(function (t, i) { var p = TEAMS[i + 1]; teams[p] = t; names[p] = f.names[i]; });
    dialog.close();
    startStory({ mode: f.mode, map: f.map, level: f.level, teams: teams, starters: (f.siege ? team : first).slice(), story: { side: side, fight: run.fight, hard: run.hard, plus: f.plus, mods: f.mods, names: names, replay: !!again, siege: f.siege, crystal: f.crystal, chief: f.chief, awake: f.final } });
  }

  var DO = {
    close: function () { dialog.close(); },
    hub: function () { lost = false; again = null; render("hub"); },
    look: function (b) { look(b.dataset.side); },
    intro: function () { film(LuxRecit.INTRO, function () { render("hub"); }); },
    "new": function (b) { pledge(b.dataset.side); },
    hard: function (b) { pledge(b.dataset.side, true); },
    restart: function (b) {
      askConfirm({ title: "Recommencer l'histoire", text: "Tu repartiras du premier combat avec cette équipe.", hint: "Tes récompenses et les pages déjà lues sont gardées.", yes: "Recommencer", no: "Annuler" }).then(function (yes) { if (yes) pledge(b.dataset.side); });
    },
    go: function (b) { side = b.dataset.side; lost = false; again = null; render("map"); },
    resume: function () { dialog.close(); resumeGame(); },
    map: function () { again = null; render("map"); },
    chapter: function (b) { again = null; chap = +b.dataset.i; render("chapter", true); },
    king: function () { again = null; render("king", true); },
    arrive: function () { var c = chap; arrive(c, function () { render("chapter"); }); },
    read: function (b) { again = null; at = +b.dataset.i; part = "before"; render("read", true); },
    part: function (b) { part = b.dataset.part; render("read"); },
    replay: function () { again = past(at); lost = false; suggest(again); render("team", true); },
    page: function () { again = null; lost = false; step = 0; suggest(load().runs[side]); render("page", true); },
    more: function () { step = 1; render("page", true); },
    guess: function () { if (now()) suggest(now()); render("guess", true); },
    theory: function (b) { var p = load(); p.theory[side] = b.dataset.id; keep(p); render("guess"); },
    frame: function (b) { saveProfile(Object.assign(loadProfile(), { frame: b.dataset.id })); b.textContent = "Porté"; b.disabled = true; },
    team: function () { render("team", true); },
    mate: function (b) {
      mate(b.dataset.id, now());
      render("team");
      var same = body.querySelector('[data-id="' + b.dataset.id + '"]');
      if (same) same.focus({ preventScroll: true });
    },
    fight: function () {
      if (!again || !canResumeGame()) { fight(); return; }
      askConfirm({ title: "Une partie est en cours", text: "Rejouer ce combat abandonne la partie en cours.", hint: "Ta progression dans l'histoire est gardée.", yes: "Rejouer", no: "Annuler" }).then(function (yes) { if (yes && again) launch(); });
    },
    recruit: function () { render("recruit", true); },
    choose: function (b) {
      var p = load(), run = p.runs[side];
      if (!run.pick || choices(run, side).indexOf(b.dataset.id) < 0) return;
      run.group.push(b.dataset.id);
      run.pick = false;
      run.fight++;
      keep(p);
      render("joined", true);
    },
    onward: function () { arrive(load().runs[side].fight / 3 | 0, function () { render("map"); }); },
    ending: function () { var told = view === "chapter"; film(LuxRecit.ENDS[side], function () { render(told ? "chapter" : "gifts"); }); },
    gifts: function () { render("gifts", true); },
    secret: function () { render("secret", true); },
    photo: function (b) { setProfileAvatar(SIDES[side].photo); b.textContent = "Photo choisie"; b.disabled = true; }
  };
  body.addEventListener("click", function (e) {
    var b = e.target.closest("[data-do]"), c = view === "hub" && e.target.closest(".st-camp");
    if (Date.now() < quiet) return;
    if (b && DO[b.dataset.do]) DO[b.dataset.do](b);
    else if (c) look(c.dataset.side);
  });
  dialog.addEventListener("keydown", function (e) {
    e.stopPropagation();
    if (roll && (e.key === "ArrowRight" || e.key === " ")) { e.preventDefault(); roll(); }
  });
  dialog.addEventListener("close", stopFilm);

  /* Partie finie : la progression avance une seule fois, même si l'écran se rafraîchit. */
  function ended() {
    var s = !onlineMode && state.story, win = state.winner === "A", close = document.getElementById("win-close");
    close.textContent = !s ? "Menu principal" : !win ? "Recommencer le combat" : s.replay ? "Revenir au grimoire" : "Continuer l'histoire";
    if (!s) return;
    side = s.side; lost = !win;
    var p = load(), run = p.runs[side];
    if (win && s.replay) {      // rejouer peut rapporter l'étoile, rien d'autre
      var old = p.log[side][s.fight];
      if (won(p, side, s.fight) && reached(s.fight) && !(old && old.star)) {
        p.log[side][s.fight] = old || { t: state.turnCount || 1, team: (state.decks.A || []).slice(), group: groupAt(p, side, s.fight), hard: !!s.hard };
        p.log[side][s.fight].star = true;
        keep(p);
      }
      return;
    }
    if (!win || !run || run.fight !== s.fight || run.hard !== !!s.hard || run.pick || run.over) return;
    p.log[side][run.fight] = { t: state.turnCount || 1, team: (state.decks.A || []).slice(), group: run.group.slice(), hard: run.hard, star: reached(run.fight) || !!(p.log[side][run.fight] || {}).star };
    if (run.fight === 11) {
      run.over = true;
      p.done[side]++;
      p.title = wins(p) >= 2 ? "facile" : "merci";
    } else if (run.fight % 3 === 2) run.pick = true;
    else run.fight++;
    keep(p);
  }

  /* Après une partie : la page qui suit la victoire, ou la préparation si c'est à refaire. */
  function open() {
    var s = state.story;
    if (!s || !state.winner) { start(); return; }
    if (!dialog.open) dialog.showModal();
    side = s.side; at = s.fight;
    var win = state.winner === "A", run = load().runs[side];
    lost = !win; again = null;
    if (win && s.replay) { part = "after"; render("read"); }
    else if (win) { fresh = at; render("after", true); }
    else {
      if (s.replay) again = past(at);
      else if (!run || run.fight !== at) { render("map"); return; }
      suggest(now());
      render("team");
    }
  }
  function start() {
    var p = load();
    if (!dialog.open) dialog.showModal();
    lost = false; again = null;
    if (p.seen) { render("hub"); return; }
    p.seen = true;
    keep(p);
    DO.intro();
  }

  /* ---------- les champions parlent pendant le combat ----------
     Affichage seulement : la partie continue derrière. Au tour du joueur, la caméra
     s'approche de celui qui parle ; un appui passe la réplique. Pendant le tour de
     l'ordinateur, seule la bande s'affiche, pour ne cacher aucun coup. */
  var talk = document.createElement("div"), lines = [], game = null, seenRun = null, talkTimer = 0, silent = 0, opened = 0, close = false;
  talk.className = "st-talk"; talk.setAttribute("role", "status");
  var board = document.getElementById("board3d");
  if (board) board.appendChild(talk);

  function voice(kind, id, tok) {
    var T = LuxRecit.TALK[kind][id];
    if (T && tok) lines.push({ id: id, tok: tok.id, text: T });
  }
  /* Regarde l'état après chaque coup, et retient ce qui a déjà été dit. */
  function listen() {
    var s = state.story, on = storyOn() && state.phase === "playing";
    if (!on || state.winner) { if (!on || state.winner) hushTalk(); if (!on) game = null; return; }
    var run = [s.side, s.fight, state.session && state.session.bots && JSON.stringify(state.session.bots)].join(), chief = state.tokens.filter(function (t) { return t.player === "B" && t.charId === s.chief || t.player !== "A" && t.charId === s.chief; })[0];
    var ids = state.tokens.map(function (t) { return t.id; }), low = !!chief && chief.hp <= 3;
    if (!game || seenRun !== run || state.turnCount < game.turn) {
      seenRun = run;
      var fresh = state.turnCount === 1 && state.turn === "A" && !(state.activatedTokenIds || []).length;
      game = { turn: state.turnCount, all: {}, fell: !fresh, low: !fresh || !!s.awake, awake: !!(chief && chief.awake) };
      state.tokens.forEach(function (t) { game.all[t.id] = { p: t.player, c: t.charId }; });
      if (fresh) opening(s);
      return;
    }
    game.turn = state.turnCount;
    if (!game.fell) Object.keys(game.all).some(function (id) {
      if (ids.indexOf(id) >= 0) return false;
      var dead = game.all[id], friend = state.tokens.filter(function (t) { return t.player === dead.p; })[0];
      if ((state.decks[dead.p] || []).length > 3 && state.mode === "classic" && (state.reserve[dead.p] || []).some(function (r) { return r.charId === dead.c; })) { delete game.all[id]; return true; }   // échangé, pas éliminé
      game.fell = true;
      if (friend) lines.push({ id: friend.charId, tok: friend.id, text: LuxRecit.TALK.fall[friend.charId].replace("{mort}", charById(dead.c).name) });
      return true;
    });
    state.tokens.forEach(function (t) { game.all[t.id] = { p: t.player, c: t.charId }; });
    if (chief && chief.awake && !game.awake) { game.awake = true; voice("awake", s.chief, chief); }
    else if (low && !game.low) { game.low = true; voice("low", s.chief, chief); }
    pump();
  }
  function opening(s) {
    var group = groupAt(load(), s.side, s.fight), said = speaker(LuxRecit.TALK.start[s.side][s.fight], group);
    var foe = said && state.tokens.filter(function (t) { return t.player !== "A" && t.charId === said.id; })[0], own = state.tokens.filter(function (t) { return t.player === "A"; });
    if (foe) lines.push({ id: said.id, tok: foe.id, text: said.text });
    own = own[s.fight % own.length];
    if (own) voice("reply", own.charId, own);
    silent = Date.now() + 900;           // le plateau d'abord, et les héros, 12 s au plus
    opened = Date.now() + 12000;
    pump();
  }
  /* Celui qui parle reste dans la lumière, le reste du plateau s'assombrit. */
  var beam = 0;
  function spotlight(id) {
    cancelAnimationFrame(beam);
    if (!id) { LuxHud.dim(null); return; }
    (function lit() {
      var t = tokenById(id), box = t ? LuxHud.around([[t.x, t.y], [t.x, t.y, 1.9]], 0) : { x: innerWidth / 2, y: innerHeight / 2, w: 0, h: 0 };
      if (box.h) { var side = Math.max(90, box.h * 1.1), up = Math.max(20, box.h * 0.14); box = { x: box.x + box.w / 2 - side / 2, y: box.y - up, w: side, h: box.h + 2 * up }; }
      if (close) { box.soft = true; box.x -= box.w * 0.3; box.w *= 1.6; box.y -= box.h * 0.2; box.h *= 1.4; }
      else if (box.h && !talk.style.bottom) {      // la bande ne cache pas celui qui parle
        var r = talk.getBoundingClientRect();
        if (box.x < r.right && box.x + box.w > r.left && box.y < r.bottom && box.y + box.h > r.top - 20) talk.style.bottom = Math.round(innerHeight - box.y + 26) + "px";
      }
      LuxHud.dim(box);
      beam = requestAnimationFrame(lit);
    })();
  }
  function hushTalk() { if (talk.classList.contains("on")) spotlight(null); lines = []; close = false; clearTimeout(talkTimer); talkTimer = 0; talk.classList.remove("on"); talk.dataset.busy = ""; }
  function pump() {
    if (talkTimer || !lines.length) return;
    talkTimer = setTimeout(function () {
      talkTimer = 0;
      var V = window.LuxView;
      if (!lines.length) return;
      /* attendre la fin du coup, et ne jamais parler derrière une fenêtre */
      if (Date.now() < silent || V && (V.cine || V.acting || Date.now() < opened && V.loading().done < V.loading().total) || document.querySelector("dialog[open]")) { pump(); return; }
      var l = lines.shift(), tok = tokenById(l.tok), dur = 1.9 + l.text.length * 0.032;
      if (!tok) { pump(); return; }
      if (window.LuxSound) LuxSound.nomme(tok.charId, 0.7);
      talk.innerHTML = mug(l.id) + "<p><b>" + name(l.id) + "</b>" + esc(l.text.replace(/ ([!?:;»])/g, "\u00a0$1")) + "</p>";
      talk.style.setProperty("--team", TEAM_COLORS[tok.player]);
      var shot = !!V && !isAiTeam(state.turn) && V.speak(l.tok, dur), until = Date.now() + dur * 1000;
      close = shot;
      talk.classList.toggle("cam", shot);
      talk.style.bottom = "";
      talk.classList.add("on");
      spotlight(l.tok);
      (function wait() {
        talkTimer = setTimeout(function () {
          if (Date.now() < until && !(shot && !V.cine)) { wait(); return; }
          talk.classList.remove("on");
          spotlight(null);
          close = false;
          silent = Date.now() + 350;
          talkTimer = 0;
          pump();
        }, 80);
      })();
    }, 120);
  }
  document.addEventListener("luxeria:state", listen);

  window.LuxStory = {
    /* La caméra est prise par une réplique, ou celles du début attendent : le chronomètre patiente. */
    get talking() { return close || lines.length > 0 && Date.now() < opened; }, open: open, start: start, ended: ended, titles: titles, title: title, setTitle: setTitle, photoWon: photoWon, chapters: chapters, wins: function () { return wins(load()); },
    data: { SIDES: SIDES, FIGHTS: FIGHTS, RECRUITS: RECRUITS, CAST: CAST, fightOf: fightOf, choices: choices, face: face, told: told, goal: goal, stand: stand, groupAt: function (s, i) { return groupAt(load(), s, i); } } };
  badge();
})();
