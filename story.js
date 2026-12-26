/* =========================================================================
   Luxeria — LuxStory : le mode Histoire, raconté dans un grimoire
   -------------------------------------------------------------------------
   Récit, choix de l'équipe, recrues, progression et récompenses. Les règles
   (lancement, mods, PV en plus, IA) sont dans app.js : startStory, storyRound.
   Progression : luxeriaStory = { runs: { art, bete }, done, title }.
   Un run : { fight, group, hard, pick (recrue à choisir), over (fini) }.
   ========================================================================= */
(function () {
  "use strict";

  var KEY = "luxeriaStory", dialog = document.getElementById("story-dialog"), body = document.getElementById("story-body");
  if (!dialog || !body || typeof startStory !== "function") return;

  var FORET = "user-1790786227257";
  var SIDES = {
    art: { name: "Équipe Artiste", team: ["prince", "koga", "vini"], world: "prince", idea: "Ils défendent la paix.", photo: "artiste", about: "Contrôle, attaques rapides et contre-attaque." },
    bete: { name: "Équipe Bestiale", team: ["braut", "abyss", "jay"], world: "braut", idea: "Ils défendent la bagarre.", photo: "bestial", about: "Gros dégâts, grande résistance et soins." }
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

  /* Les 12 combats. Mêmes lieux et mêmes règles pour tous ; adversaires et textes propres à
     chaque camp. {koga} : nom du champion, ou de celui qui le remplace s'il a été recruté.
     En Objectif, les trois premiers adversaires sont titulaires. */
  var FIGHTS = [
    { map: "map1", mode: "rampage", level: "intermediaire", place: "vallee",
      art: { foes: [["cazou", "ad", "scrab"]], names: ["Gardiens"], title: "La paix avant tout", cast: ["koga", "prince", "vini"], text: ["PRINCE, KOGA et VINI défendent la paix à Luxeria. BRAUT et son équipe veulent que tout se décide par la bagarre.", "Pour les arrêter, il faut traverser le pays. Mais les gardiens de la Vallée ne laissent passer personne."] },
      bete: { foes: [["cazou", "ad", "xixz"]], names: ["Gardiens"], title: "La loi du combat", cast: ["jay", "braut", "abyss"], text: ["BRAUT, ABYSS et JAY défendent la bagarre. PRINCE et son équipe veulent interdire tous les combats.", "Pour les affronter, il faut traverser le pays. Mais les gardiens de la Vallée ne laissent passer personne."] } },
    { map: "map1", mode: "rampage", level: "confirme",
      art: { foes: [["jay", "xixz", "scrab"]], names: ["Gardiens"], title: "L'envoyé de BRAUT", world: "jay", cast: ["jay"], text: ["La nouvelle est arrivée jusqu'à BRAUT. Il envoie JAY dans la Vallée.", "JAY a convaincu deux gardiens de se battre à ses côtés. Ils sont mieux préparés que les premiers."] },
      bete: { foes: [["koga", "xixz", "ad"]], names: ["Gardiens"], title: "L'envoyé de PRINCE", world: "koga", cast: ["koga"], text: ["La nouvelle est arrivée jusqu'à PRINCE. Il envoie KOGA dans la Vallée.", "KOGA a convaincu deux gardiens de se battre à ses côtés. Ils sont mieux préparés que les premiers."] } },
    { map: "map1", mode: "rampage", level: "confirme", mods: true,
      art: { foes: [["xixz", "ad", "scrab"]], names: ["Gardiens"], title: "La Vallée se réveille", world: "xixz", cast: ["ad", "xixz", "scrab"], text: ["XIXZ et A.D. réveillent la magie de la Vallée. Le terrain change pendant le combat.", "Il pleut du feu, les champions échangent leurs places et les murs se déplacent. Chaque changement est annoncé une manche avant."] },
      bete: { foes: [["cazou", "scrab", "xixz"]], names: ["Gardiens"], title: "La Vallée se réveille", world: "cazou", cast: ["scrab", "cazou", "xixz"], text: ["CAZOU et SCRAB réveillent la magie de la Vallée. Le terrain change pendant le combat.", "Il pleut du feu, les champions échangent leurs places et les murs se déplacent. Chaque changement est annoncé une manche avant."] } },

    { map: "map4", mode: "quad", level: "intermediaire", place: "arene",
      art: { foes: [["scrab", "xixz", "cazou", "ad"], ["braut", "abyss", "jay", "scrab"], ["vini", "cazou", "ad", "xixz"]], names: ["Gardiens", "Bestiaux", "Voyageurs"], title: "Quatre équipes, une porte", cast: ["prince", "vini"], text: ["Le Royaume n'ouvre ses portes qu'aux vainqueurs de l'Arène.", "Quatre équipes se présentent en même temps. Une seule entrera."] },
      bete: { foes: [["scrab", "xixz", "cazou", "ad"], ["prince", "koga", "vini", "ad"], ["braut", "cazou", "ad", "scrab"]], names: ["Gardiens", "Artistes", "Voyageurs"], title: "Quatre équipes, une porte", cast: ["braut", "abyss"], text: ["Le Royaume n'ouvre ses portes qu'aux vainqueurs de l'Arène.", "Quatre équipes se présentent en même temps. Une seule entrera."] } },
    { map: "map2", mode: "rampage", level: "intermediaire", place: "royaume",
      art: { foes: [["abyss", "cazou", "scrab"]], names: ["Bestiaux"], title: "Le château assiégé", cast: ["abyss"], text: ["{abyss} est entré au Royaume avant toi. Son groupe bloque la route du château.", "Le Royaume demande ton aide. Libère le passage."] },
      bete: { foes: [["vini", "cazou", "scrab"]], names: ["Artistes"], title: "Le château fermé", cast: ["vini"], text: ["VINI est entrée au Royaume avant toi. Son groupe bloque la route du château.", "Elle refuse de te laisser passer. Ouvre-toi un chemin."] } },
    { map: "map4", mode: "quad", level: "confirme",
      art: { foes: [["scrab", "xixz", "cazou", "ad"], ["braut", "abyss", "jay", "scrab"], ["vini", "cazou", "jay", "abyss"]], names: ["Gardiens", "Bestiaux", "Voyageurs"], title: "La revanche", world: "abyss", cast: ["braut", "abyss", "jay"], text: ["Les équipes battues dans l'Arène demandent une revanche. Elles sont beaucoup mieux préparées.", "Un de tes adversaires doute de son camp. Gagne, et il pourrait te suivre."] },
      bete: { foes: [["scrab", "xixz", "cazou", "ad"], ["prince", "koga", "vini", "ad"], ["vini", "xixz", "cazou", "scrab"]], names: ["Gardiens", "Artistes", "Voyageurs"], title: "La revanche", world: "vini", cast: ["koga", "prince", "vini"], text: ["Les équipes battues dans l'Arène demandent une revanche. Elles sont beaucoup mieux préparées.", "Un de tes adversaires doute de son camp. Gagne, et il pourrait te suivre."] } },

    { map: FORET, mode: "classic", level: "intermediaire", place: "foret",
      art: { foes: [["xixz", "vini", "scrab", "cazou", "ad"]], names: ["Gardiens"], title: "Le cœur de la Forêt", cast: ["koga", "prince"], text: ["Ton équipe compte maintenant cinq champions. La Forêt cache le chemin du grand tournoi.", "Les gardiens y protègent un cristal. Détruis le leur et protège le tien."] },
      bete: { foes: [["xixz", "vini", "scrab", "cazou", "ad"]], names: ["Gardiens"], title: "Le cœur de la Forêt", cast: ["braut", "jay"], text: ["Ton équipe compte maintenant cinq champions. La Forêt cache le chemin du grand tournoi.", "Les gardiens y protègent un cristal. Détruis le leur et protège le tien."] } },
    { map: FORET, mode: "classic", level: "confirme",
      art: { foes: [["braut", "xixz", "scrab", "ad", "cazou"]], names: ["Bestiaux"], title: "BRAUT dans l'ombre", world: "braut", cast: ["braut"], text: ["BRAUT n'abandonne pas. Il a promis aux gardiens une place dans son armée.", "Leur nouveau cristal est mieux défendu."] },
      bete: { foes: [["koga", "xixz", "vini", "ad", "cazou"]], names: ["Artistes"], title: "{koga} dans l'ombre", world: "{koga}", cast: ["{koga}"], text: ["{koga} n'abandonne pas. Il a promis aux gardiens un pays sans combats.", "Leur nouveau cristal est mieux défendu."] } },
    { map: FORET, mode: "classic", level: "confirme",
      art: { foes: [["braut", "abyss", "scrab", "jay", "cazou"]], names: ["Bestiaux"], title: "Le dernier cristal", world: "cazou", cast: ["scrab", "cazou"], text: ["CAZOU et SCRAB gardent le dernier cristal de la Forêt. BRAUT leur a envoyé ses meilleurs combattants.", "Derrière ce cristal commence la route du tournoi."] },
      bete: { foes: [["prince", "vini", "xixz", "koga", "ad"]], names: ["Artistes"], title: "Le dernier cristal", world: "xixz", cast: ["ad", "xixz"], text: ["XIXZ et A.D. gardent le dernier cristal de la Forêt. {chef} leur a envoyé ses meilleurs combattants.", "Derrière ce cristal commence la route du tournoi."] } },

    { map: "map4", mode: "quad", level: "confirme", place: "arene",
      art: { foes: [["scrab", "xixz", "cazou", "ad"], ["vini", "abyss", "cazou", "jay"], ["braut", "scrab", "jay", "xixz"]], names: ["Gardiens", "Voyageurs", "Bestiaux"], title: "Le tournoi commence", cast: ["koga", "prince", "vini"], text: ["Le vainqueur du grand tournoi décidera de l'avenir de Luxeria : la paix ou la bagarre.", "Premier tour : quatre équipes dans l'Arène. Une seule continue."] },
      bete: { foes: [["scrab", "xixz", "cazou", "ad"], ["braut", "koga", "prince", "ad"], ["vini", "cazou", "scrab", "xixz"]], names: ["Gardiens", "Voyageurs", "Artistes"], title: "Le tournoi commence", cast: ["jay", "braut", "abyss"], text: ["Le vainqueur du grand tournoi décidera de l'avenir de Luxeria : la bagarre ou la paix.", "Premier tour : quatre équipes dans l'Arène. Une seule continue."] } },
    { map: "map2", mode: "classic", level: "confirme", place: "royaume",
      art: { foes: [["xixz", "vini", "scrab", "ad", "cazou"]], names: ["Champions"], title: "La demi-finale", cast: ["{xixz}", "{scrab}"], text: ["La demi-finale se joue au Royaume, devant tout le pays.", "Détruis l'objectif adverse. Le gagnant ira en finale."] },
      bete: { foes: [["xixz", "braut", "scrab", "ad", "cazou"]], names: ["Champions"], title: "La demi-finale", cast: ["{xixz}", "{ad}"], text: ["La demi-finale se joue au Royaume, devant tout le pays.", "Détruis l'objectif adverse. Le gagnant ira en finale."] } },
    { map: "map1", mode: "rampage", level: "extreme", plus: 1, final: true,
      art: { foes: [["braut", "abyss", "jay"]], names: ["Bestiaux"], title: "La finale", world: "braut", cast: ["{abyss}", "braut", "{jay}"], text: ["Tout se termine là où tout a commencé : dans la Vallée. BRAUT s'est entraîné comme jamais.", "Chaque rival a 1 PV de plus et joue mieux que jamais. Pour la paix, il faut gagner ce dernier combat."] },
      bete: { foes: [["prince", "koga", "vini"]], names: ["Artistes"], title: "La finale", world: "prince", cast: ["{koga}", "{prince}", "vini"], text: ["Tout se termine là où tout a commencé : dans la Vallée. L'équipe de {chef} s'est entraînée comme jamais.", "Chaque rival a 1 PV de plus et joue mieux que jamais. Gagne ce dernier combat."] } }
  ];
  /* Recrues de fin de chapitre 1 et 3. Au chapitre 2 : les deux champions de la classe manquante. */
  var RECRUITS = { art: { 2: ["xixz", "ad"], 8: ["cazou", "scrab"] }, bete: { 2: ["cazou", "scrab"], 8: ["xixz", "ad"] } };
  var ENDS = {
    art: { title: "La paix retrouvée", text: ["BRAUT pose les armes. Il reconnaît que ton équipe s'est battue pour les autres, pas pour elle-même.", "À partir de ce jour, à Luxeria, on parle avant de se battre. L'Arène reste ouverte, mais seulement pour le jeu."] },
    bete: { title: "Le pays des combattants", text: ["{chef} accepte la défaite et te tend la main. Ton équipe n'a jamais triché et n'a jamais fui.", "À partir de ce jour, l'Arène de Luxeria est ouverte à tous. Chacun peut y prouver sa valeur, dans le respect des règles."] }
  };
  var SECRET = { title: "La page arrachée", text: ["Il y a longtemps, PRINCE et BRAUT formaient une seule équipe. L'un voulait la paix, l'autre voulait se battre pour la protéger.", "Un jour, ils ont oublié qu'ils voulaient la même chose. Les gardiens ont écrit ce grimoire pour le leur rappeler.", "La force sans la paix détruit. La paix sans la force disparaît. Luxeria a besoin des deux."] };
  var TITLES = [{ id: "merci", name: "Merci Luxeria", need: 1 }, { id: "facile", name: "Trop facile", need: 2 }];

  /* ---------- progression ---------- */

  function clean(r, side) {
    if (!r || typeof r !== "object") return null;
    var group = (Array.isArray(r.group) ? r.group : []).filter(function (id, i, l) { return CAST.indexOf(id) >= 0 && l.indexOf(id) === i; });
    SIDES[side].team.forEach(function (id) { if (group.indexOf(id) < 0) group.push(id); });
    var fight = Math.max(0, Math.min(11, r.fight | 0));
    /* une recrue par chapitre fini : un groupe incomplet bloquerait le combat suivant */
    return group.length !== 3 + (fight / 3 | 0) ? null : { fight: fight, group: group, hard: !!r.hard, pick: !!r.pick && fight % 3 === 2 && fight < 11, over: !!r.over && fight === 11 };
  }
  function load() {
    var p = {};
    try { p = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { p = {}; }
    var d = p.done || {}, r = p.runs || {};
    return { runs: { art: clean(r.art, "art"), bete: clean(r.bete, "bete") }, done: { art: Math.max(0, d.art | 0), bete: Math.max(0, d.bete | 0) }, title: typeof p.title === "string" ? p.title : "" };
  }
  function keep(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {} badge(); }
  function wins(p) { return p.done.art + p.done.bete; }
  function titles() { var n = wins(load()); return TITLES.filter(function (t) { return n >= t.need; }); }
  function title() { var id = load().title; return titles().filter(function (t) { return t.id === id; })[0] || null; }
  function setTitle(id) { var p = load(); p.title = id; keep(p); }
  function photoWon(photo) { var p = load(); return photo === "artiste" ? p.done.art > 0 : photo === "bestial" ? p.done.bete > 0 : true; }
  /* Titre du joueur, sous son nom à l'accueil. */
  function badge() {
    var el = document.getElementById("home-profile-title"), t = title();
    if (!el) return;
    el.textContent = t ? t.name : "";
    document.getElementById("home-profile").classList.toggle("titled", !!t);
  }

  /* ---------- combat du moment ---------- */

  /* Un champion recruté ne se bat plus contre toi : l'autre de sa classe prend sa place
     (sauf si tu as recruté les deux : il n'y a que deux champions par classe). */
  function stand(id, group) {
    if (group.indexOf(id) < 0) return id;
    var other = CAST.filter(function (o) { return o !== id && charRole(o) === charRole(id); })[0];
    return other && group.indexOf(other) < 0 ? other : id;
  }
  /* {chef} : le chef des Artistes, ou VINI si PRINCE a rejoint les Bestiaux. */
  function face(id, group) { return id.charAt(0) === "{" ? stand(id.slice(1, -1), group) : id; }
  function told(text, group) { return text.replace("{chef}", charById(group.indexOf("prince") < 0 ? "prince" : "vini").name).replace(/\{(\w+)\}/g, function (m, id) { return charById(stand(id, group)).name; }); }
  function fightOf(run, side) {
    var f = FIGHTS[run.fight], s = f[side];
    return { mode: f.mode, map: f.map, mods: !!f.mods, final: !!f.final, place: f.place, level: !run.hard ? f.level : f.mode === "quad" ? "confirme" : "extreme", plus: run.hard ? 1 : f.plus || 0,
      foes: s.foes.map(function (t) { return t.map(function (id) { return stand(id, run.group); }); }), names: s.names, title: told(s.title, run.group), world: s.world && face(s.world, run.group),
      cast: s.cast.map(function (id) { return face(id, run.group); }), text: s.text.map(function (t) { return told(t, run.group); }) };
  }
  function choices(run, side) {
    var fixed = RECRUITS[side][run.fight];
    if (fixed) return fixed.filter(function (id) { return run.group.indexOf(id) < 0; });
    var have = run.group.map(charRole);
    return CAST.filter(function (id) { return have.indexOf(charRole(id)) < 0; });
  }
  function rival(side, id) { return SIDES[side === "art" ? "bete" : "art"].team.indexOf(id) >= 0; }

  /* ---------- pages ---------- */

  var side = "art", view = "side", team = [], first = [], lost = false, chosen = "", timer = 0;
  function name(id) { return esc(charById(id).name); }
  function fig(id, cls) { return '<img class="' + (cls || "") + '" src="figurines/' + id + '.webp" alt="' + name(id) + '" draggable="false">'; }
  function button(act, label, cls, data) { return '<button type="button" class="' + (cls || "st-go") + '" data-do="' + act + '"' + (data || "") + ">" + label + "</button>"; }
  function plate(o) {
    return '<div class="st-pg st-left"><div class="st-plate">' + (o.place ? '<div class="st-land ' + o.place + '"></div>' : '<canvas data-world="' + o.world + '"></canvas>') +
      '<div class="st-cast n' + o.cast.length + '">' + o.cast.map(function (id) { return fig(id); }).join("") + "</div></div></div>";
  }
  function book(left, right) { return '<div class="st-book">' + left + '<div class="st-pg st-right">' + right + "</div></div>"; }
  function para(list) { return list.map(function (t) { return "<p>" + esc(t) + "</p>"; }).join(""); }

  var VIEWS = {
    side: function () {
      var p = load(), both = p.done.art && p.done.bete;
      return '<div class="st-choose"><h2 id="story-title">Choisis ton équipe</h2><div class="st-sides">' + ["art", "bete"].map(function (s) {
        var S = SIDES[s], r = p.runs[s], playing = r && !r.over, resume = playing && canResumeGame() && state.story && state.story.side === s && state.story.fight === r.fight && !!state.story.hard === r.hard;
        return '<section class="st-side ' + s + '"><canvas data-world="' + S.world + '"></canvas><div class="st-cast n3">' + [1, 0, 2].map(function (i) { return fig(S.team[i]); }).join("") + "</div><div class=\"st-card\"><h3>" + S.name + "</h3><p>" + S.team.map(name).join(", ") + "</p><p><b>" + S.idea + "</b> " + S.about + "</p>" +
          (playing ? '<p class="st-where">Chapitre ' + ((r.fight / 3 | 0) + 1) + ", combat " + (r.fight % 3 + 1) + " sur 3" + (r.hard ? " · Mode difficile" : "") + "</p>" : p.done[s] ? '<p class="st-where">Histoire terminée' + (p.done[s] > 1 ? " " + p.done[s] + " fois" : "") + "</p>" : "") +
          '<div class="st-act">' + (resume ? button("resume", "Reprendre le combat") : playing ? button("go", "Continuer", "", ' data-side="' + s + '"') : button("new", p.done[s] ? "Rejouer" : "Choisir", "", ' data-side="' + s + '"')) +
          (!playing && p.done[s] ? button("hard", "Mode difficile", "st-alt", ' data-side="' + s + '"') : "") + (playing ? button("restart", "Recommencer", "st-alt", ' data-side="' + s + '"') : "") + "</div></div></section>";
      }).join("") + '</div><div class="st-foot">' + button("close", "Menu principal", "st-alt") + (both ? button("secret", "Lire la page secrète") : "") + "</div></div>";
    },
    page: function (run) {
      var f = fightOf(run, side);
      return book(plate(f), '<p class="st-kick">Chapitre ' + ((run.fight / 3 | 0) + 1) + " · " + CHAPTERS[run.fight / 3 | 0] + '</p><h2 id="story-title">' + esc(f.title) + "</h2>" + para(f.text) +
        '<div class="st-act">' + button("team", "Tourner la page") + button("side", "Retour", "st-alt") + "</div>");
    },
    team: function (run) {
      var f = fightOf(run, side), M = MODES[f.mode], classic = f.mode === "classic";
      var foes = f.foes.map(function (t, i) { return '<div class="st-foes"><h4>' + esc(f.names[i]) + "</h4><div>" + t.map(function (id) { return "<figure>" + fig(id) + "<figcaption>" + name(id) + "</figcaption></figure>"; }).join("") + "</div></div>"; }).join("");
      var missing = classic ? 3 - first.length : M.size - team.length;
      return book('<div class="st-pg st-left st-versus' + (f.foes.length > 1 ? " many" : "") + '"><h3>' + (f.foes.length > 1 ? "Tes adversaires" : "Ton adversaire") + "</h3>" + foes + "</div>",
        '<p class="st-kick">Combat ' + (run.fight % 3 + 1) + " sur 3 · " + M.name + '</p><h2 id="story-title">' + (lost ? "On recommence" : "Prépare ton équipe") + "</h2><p>" + (lost ? "Le combat n'est pas encore gagné. Rien n'est perdu. " : "") + M.rule + "</p>" +
        '<ul class="st-facts"><li>Niveau : <b>' + LEVELS[f.level] + "</b></li>" + (f.plus ? "<li>Adversaires : <b>+" + f.plus + " PV</b></li>" : "") + (f.mods ? "<li><b>Le terrain change</b></li>" : "") + "</ul>" +
        '<div class="st-mine" role="group" aria-label="Mon équipe">' + run.group.map(function (id) {
          var on = team.indexOf(id) >= 0, top = classic && first.indexOf(id) >= 0;
          return '<button type="button" class="st-mate' + (on ? " on" : "") + (classic && on && !top ? " back" : "") + '" data-do="mate" data-id="' + id + '" aria-pressed="' + (classic ? top : on) + '">' + fig(id) + "<b>" + name(id) + "</b><small>" + (!on ? "Au repos" : classic ? (top ? "Titulaire" : "Réserve") : roleLabel(charRole(id))) + "</small></button>";
        }).join("") + "</div>" +
        '<div class="st-act">' + (missing ? '<button type="button" class="st-go" disabled>Encore ' + missing + (classic ? " titulaire" : " champion") + (missing > 1 ? "s" : "") + "</button>" : button("fight", "Au combat")) + button("page", "Relire la page", "st-alt") + "</div>");
    },
    recruit: function (run) {
      var list = choices(run, side), late = run.fight === 8;
      return book('<div class="st-pg st-left st-two">' + list.map(function (id) {
        var c = charById(id);
        return '<section><div class="st-pic"><canvas data-world="' + id + '"></canvas>' + fig(id) + "</div><h3>" + name(id) + "<small>" + roleLabel(c.role) + " · " + c.hp + " PV · " + c.atk + " attaque</small></h3>" + button("recruit", "Choisir " + name(id), "", ' data-id="' + id + '"') + "</section>";
      }).join("") + "</div>", '<p class="st-kick">Fin du chapitre ' + ((run.fight / 3 | 0) + 1) + '</p><h2 id="story-title">Qui rejoint ton équipe ?</h2>' +
        para([late ? "Les deux gardiens de la Forêt veulent t'accompagner au tournoi. Tu ne peux en choisir qu'un." : "Deux adversaires battus veulent te suivre. Tu ne peux en choisir qu'un."]) +
        list.map(function (id) { var c = charById(id); return '<p class="st-abi"><b>' + name(id) + " · " + esc(c.ability.name) + "</b> " + esc(c.ability.desc.replace(/^Cd \d+ — /, "")) + (rival(side, id) ? " <i>Champion rival : ce choix est une trahison de son camp.</i>" : "") + "</p>"; }).join(""));
    },
    joined: function (run) {
      var id = run.group[run.group.length - 1], traitor = rival(side, id), other = traitor ? stand(id, run.group) : "";
      return book(plate({ world: id, cast: [id] }), '<p class="st-kick">Nouvelle recrue</p><h2 id="story-title">' + name(id) + " te rejoint</h2>" +
        para(traitor ? [charById(id).name + " quitte ses anciens amis. Ton combat lui semble plus juste que le leur.", charById(other).name + " prendra sa place dans l'équipe rivale."] : [charById(id).name + " était ton adversaire. Vous vous battrez maintenant côte à côte.", "Avant chaque combat, tu choisis qui joue. Une équipe ne prend qu'un champion par classe."]) +
        '<div class="st-act">' + button("page", "Tourner la page") + "</div>");
    },
    end: function (run) {
      var E = ENDS[side], S = SIDES[side];
      return book(plate({ world: S.world, cast: [S.team[1], S.team[0], S.team[2]] }), '<p class="st-kick">Fin</p><h2 id="story-title">' + E.title + "</h2>" + para(E.text.map(function (t) { return told(t, run.group); })) + '<div class="st-act">' + button("gifts", "Voir mes récompenses") + "</div>");
    },
    gifts: function () {
      var p = load(), S = SIDES[side], n = wins(p), t = TITLES.filter(function (x) { return x.need === Math.min(2, n); })[0];
      return book('<div class="st-pg st-left st-gift"><svg viewBox="0 0 68 68" aria-hidden="true"><use href="#avatar-' + S.photo + '"/></svg><b>' + (t ? t.name : "") + "</b></div>",
        '<p class="st-kick">' + S.name + '</p><h2 id="story-title">Tes récompenses</h2><ul class="st-list"><li><b>Photo de profil</b> aux couleurs de ton équipe.</li>' + (t ? "<li><b>Titre « " + t.name + " »</b>, affiché sous ton nom.</li>" : "") +
        "<li><b>Mode difficile</b> : adversaires au niveau de la finale (Confirmé à 4 équipes), avec 1 PV de plus.</li><li>" + (p.done.art && p.done.bete ? "<b>Page secrète</b> : elle est ouverte." : "<b>Page secrète</b> : termine l'histoire avec l'autre équipe pour la lire.") + "</li></ul>" +
        '<div class="st-act">' + (p.done.art && p.done.bete ? button("secret", "Lire la page secrète") : button("side", "Terminer")) + button("photo", "Utiliser la photo", "st-alt") + "</div>");
    },
    secret: function () {
      return book(plate({ world: "xixz", cast: ["prince", "braut"] }), '<p class="st-kick">Page secrète</p><h2 id="story-title">' + SECRET.title + "</h2>" + para(SECRET.text) + '<div class="st-act">' + button("side", "Fermer le livre") + "</div>");
    }
  };

  function render(next, turn) {
    var p = load(), run = p.runs[side];
    view = next;
    if (["side", "gifts", "secret"].indexOf(view) < 0 && !run) view = "side";
    body.innerHTML = VIEWS[view](run);
    dialog.dataset.view = view;
    body.classList.toggle("turn", !!turn);
    if (turn) { void body.offsetWidth; }
    paint();
    var focus = body.querySelector(".st-go:not(:disabled)") || body.querySelector("button");
    if (focus) focus.focus({ preventScroll: true });
  }
  function paint() {
    if (!window.LuxWorlds) return;
    Array.prototype.forEach.call(body.querySelectorAll("canvas"), function (c) {
      var w = c.clientWidth, h = c.clientHeight;
      if (!w || !h) return;
      c.width = w; c.height = h;
      LuxWorlds.paint(c, c.dataset.world, 0.5);
    });
  }
  window.addEventListener("resize", function () { clearTimeout(timer); timer = setTimeout(function () { if (dialog.open) paint(); }, 150); });

  /* Équipe proposée : les premiers du groupe, un par classe. */
  function suggest(run) {
    var key = [side, run.fight, run.group].join();
    if (key === chosen) return;         // relire la page ou recommencer garde le choix du joueur
    chosen = key;
    var size = MODES[FIGHTS[run.fight].mode].size, roles = [];
    team = run.group.filter(function (id) { if (roles.length >= size || roles.indexOf(charRole(id)) >= 0) return false; roles.push(charRole(id)); return true; });
    first = team.slice(0, 3);
  }
  function mate(id, run) {
    var classic = FIGHTS[run.fight].mode === "classic", size = MODES[FIGHTS[run.fight].mode].size, at = team.indexOf(id);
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
    side = s; lost = false;
    suggest(p.runs[s]);
    render("page", true);
  }
  /* Là où l'histoire en est pour ce camp. */
  function here(turn) {
    var run = load().runs[side];
    if (!run) { render("side"); return; }
    if (!run.pick && !run.over) suggest(run);
    render(run.over ? "end" : run.pick ? "recruit" : lost ? "team" : "page", turn);
  }

  var DO = {
    close: function () { dialog.close(); },
    side: function () { lost = false; render("side"); },
    "new": function (b) { begin(b.dataset.side); },
    hard: function (b) { begin(b.dataset.side, true); },
    restart: function (b) {
      askConfirm({ icon: "📖", title: "Recommencer l'histoire", text: "Tu repartiras du premier combat avec cette équipe.", hint: "Tes récompenses sont gardées.", yes: "Recommencer", no: "Annuler" }).then(function (yes) { if (yes) begin(b.dataset.side); });
    },
    go: function (b) { side = b.dataset.side; lost = false; here(true); },
    resume: function () { dialog.close(); resumeGame(); },
    page: function () { lost = false; suggest(load().runs[side]); render("page", true); },
    team: function () { render("team", true); },
    mate: function (b) {
      mate(b.dataset.id, load().runs[side]);
      render("team");
      var again = body.querySelector('[data-id="' + b.dataset.id + '"]');
      if (again) again.focus({ preventScroll: true });
    },
    fight: function () {
      var run = load().runs[side], f = fightOf(run, side), names = {}, teams = { A: team.slice() };
      f.foes.forEach(function (t, i) { var p = TEAMS[i + 1]; teams[p] = t; names[p] = f.names[i]; });
      dialog.close();
      startStory({ mode: f.mode, map: f.map, level: f.level, teams: teams, starters: first.slice(), story: { side: side, fight: run.fight, hard: run.hard, plus: f.plus, mods: f.mods, names: names } });
    },
    recruit: function (b) {
      var p = load(), run = p.runs[side];
      if (!run.pick || choices(run, side).indexOf(b.dataset.id) < 0) return;
      run.group.push(b.dataset.id);
      run.pick = false;
      run.fight++;
      keep(p);
      render("joined", true);
    },
    gifts: function () { render("gifts", true); },
    secret: function () { render("secret", true); },
    photo: function (b) { setProfileAvatar(SIDES[side].photo); b.textContent = "Photo choisie"; b.disabled = true; }
  };
  body.addEventListener("click", function (e) {
    var b = e.target.closest("[data-do]");
    if (b && DO[b.dataset.do]) DO[b.dataset.do](b);
  });
  dialog.addEventListener("keydown", function (e) { e.stopPropagation(); });

  /* Partie finie : la progression avance une seule fois, même si l'écran se rafraîchit. */
  function ended() {
    var s = !onlineMode && state.story, won = state.winner === "A", close = document.getElementById("win-close");
    close.textContent = !s ? "Menu principal" : won ? "Continuer l'histoire" : "Recommencer le combat";
    if (!s) return;
    side = s.side; lost = !won;
    var p = load(), run = p.runs[side];
    if (!won || !run || run.fight !== s.fight || run.hard !== !!s.hard || run.pick || run.over) return;
    if (run.fight === 11) {
      run.over = true;
      p.done[side]++;
      p.title = wins(p) >= 2 ? "facile" : "merci";
    } else if (run.fight % 3 === 2) run.pick = true;
    else run.fight++;
    keep(p);
  }

  function open() {
    if (!dialog.open) dialog.showModal();
    if (state.story && state.winner) here(true); else { lost = false; render("side"); }
  }

  window.LuxStory = { open: open, start: function () { if (!dialog.open) dialog.showModal(); lost = false; render("side"); }, ended: ended, titles: titles, title: title, setTitle: setTitle, photoWon: photoWon, data: { SIDES: SIDES, FIGHTS: FIGHTS, RECRUITS: RECRUITS, CAST: CAST, fightOf: fightOf, choices: choices } };
  badge();
})();
