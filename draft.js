/* =========================================================================
   Luxeria — LuxDraft : écran de sélection tour par tour
   -------------------------------------------------------------------------
   Affichage seulement : l'état vient de buildMode / state.decks et toute
   disponibilité de draftStatus() (app.js). Un champion touché est d'abord
   consulté (fiche, modèle 3D) ; « Choisir » transmet le choix à pickForBuild().
   renderBuildBanner() (app.js) appelle render() à chaque changement.
   ========================================================================= */
(function () {
  "use strict";

  /* Ordre des visages dans portraits*.png (192 × 192 px chacun, sur une ligne). */
  var FACES = ["abyss", "ad", "ark", "betta", "braut", "calix", "cazou", "dicrum", "fakie", "guard", "jay", "koga", "moms", "prince", "ranium", "rapido", "scrab", "se7en", "vini", "xixz"];
  var SKIN = { A: "or", B: "violet" };                // comme TEAM_SKIN en partie
  var STATS = [["PV", "hp"], ["Attaque", "atk"], ["Mobilité", "mouvement"], ["Portée", "range"]];

  var view = null, team = "", turnKey = "", counts = {}, roster = "";

  function el(id) { return document.getElementById(id); }
  function put(node, html) { if (node.__html !== html) { node.innerHTML = html; node.__html = html; } }

  function face(id, skin) {
    var i = FACES.indexOf(id), c = charById(id);
    if (i < 0) return '<span class="dr-face letter" style="--cast:' + (CAST_COLORS[id] || "#c5d3e8") + '">' + esc(c.name.charAt(0)) + "</span>";
    return '<span class="dr-face" data-skin="' + (skin || "") + '" style="background-position-x:' + (i / (FACES.length - 1) * 100).toFixed(3) + '%"></span>';
  }

  /* ---------------- panneaux ---------------- */

  function total() { return activeTeams().length * teamSizeTarget(); }
  function taken() { return activeTeams().reduce(function (n, p) { return n + state.decks[p].length; }, 0); }
  function mine() { return !isAiTeam(team) && (!onlineMode || team === lanLocalTeam()); }

  function head() {
    var n = taken(), order = activeTeams(), pips = "";
    for (var i = 0; i < total(); i++) pips += '<i class="' + (i < n ? "done" : i === n ? "now" : "") + '" style="--team:var(--team-' + order[i % order.length].toLowerCase() + ')"></i>';
    put(el("draft-count"), "Draft · choix " + Math.min(n + 1, total()) + " sur " + total());
    put(el("draft-turn"), isAiTeam(team) ? esc(teamLabel(team)) + " choisit…"
      : onlineMode ? (mine() ? "À vous de choisir" : "Au tour de " + esc(teamLabel(team))) : esc(teamLabel(team)) + ", choisissez");
    put(el("draft-pips"), pips);
    var undo = el("draft-undo");
    undo.hidden = !!onlineMode;                        // en ligne, un choix est définitif
    undo.disabled = !(buildMode.draftHistory || []).some(function (h) { return !isAiTeam(h.player); });
  }

  function teamPanel(p) {
    var deck = state.decks[p], size = teamSizeTarget(), html = "", on = p === team;
    for (var i = 0; i < size; i++) {
      var c = deck[i] && charById(deck[i]);
      if (c) html += '<button type="button" class="dr-slot full' + (i >= (counts[p] || 0) ? " fresh" : "") + '" data-look="' + c.id + '" style="--role:' + CHAMPION_ROLE_COLORS[c.role] + '" title="Voir ' + esc(c.name) + '">' +
        face(c.id, SKIN[p]) + "<span><b>" + esc(c.name) + "</b><small>" + roleLabel(c.role) + "</small></span></button>";
      else {
        /* le prochain emplacement montre en transparence le champion consulté */
        var next = on && i === deck.length, ghost = next && draftStatus(view).ok;
        html += '<div class="dr-slot' + (next ? " next" : "") + '">' + (ghost ? face(view, SKIN[p]) : '<span class="dr-face none">' + (i + 1) + "</span>") +
          "<span>" + (next ? "<b>" + (ghost ? esc(charById(view).name) + " ?" : "En cours…") + "</b>" : "<small>À choisir</small>") + "</span></div>";
      }
    }
    var name = esc(teamLabel(p)) + (onlineMode && p === lanLocalTeam() ? " · vous" : "");
    return '<section class="dr-team' + (on ? " on" : "") + '" style="--team:var(--team-' + p.toLowerCase() + ')" aria-label="' + name + '"><h3><span>' + name + "</span><em>" + deck.length + "/" + size + '</em></h3><div class="dr-slots">' + html + "</div></section>";
  }

  function teams() {
    var list = activeTeams();
    put(el("draft-left"), list.filter(function (p, i) { return i % 2 === 0; }).map(teamPanel).join(""));
    put(el("draft-right"), list.filter(function (p, i) { return i % 2 === 1; }).map(teamPanel).join(""));
    list.forEach(function (p) { counts[p] = state.decks[p].length; });
  }

  function sheet() {
    var c = charById(view), p = c.passive && c.passive.name ? c.passive : null, st = draftStatus(view);
    put(el("draft-info"), "<h2>" + esc(c.name) + '</h2><span class="hero-role">' + roleLabel(c.role) + '</span><dl class="hero-stats">' +
      STATS.map(function (s) { return "<div><dt>" + s[0] + "</dt><dd>" + c[s[1]] + "</dd></div>"; }).join("") + '</dl><div class="dr-text" tabindex="0"><strong>' +
      esc(c.ability.name) + "</strong><p>" + esc(c.ability.desc) + "</p>" + (p ? "<strong>Passif : " + esc(p.name) + "</strong><p>" + esc(p.desc) + "</p>" : "") + "</div>");
    el("draft-info").style.setProperty("--role", CHAMPION_ROLE_COLORS[c.role]);
    var ok = el("draft-ok");
    ok.disabled = !st.ok;
    ok.textContent = st.ok ? "Choisir " + c.name : st.label;
    el("draft-random").disabled = !choices().length;
    var stage = el("draft-stage"), has = !!window.LuxAnim && window.LuxAnim.has(view);
    stage.classList.toggle("flat", !has);
    put(el("draft-flat"), has ? "" : face(view) + "<small>Modèle 3D à venir</small>");
  }

  function tiles() {
    var key = GAME.characters.map(function (c) { return c.id; }).join();
    if (key !== roster) {
      roster = key;
      el("draft-roster").innerHTML = CLASS_ORDER.map(function (role) {
        return '<section class="dr-class" data-role="' + role + '" style="--role:' + CHAMPION_ROLE_COLORS[role] + '"><h3>' + roleLabel(role) + '</h3><div>' +
          GAME.characters.filter(function (c) { return c.role === role; }).map(function (c) {
            return '<button type="button" class="dr-tile" data-look="' + c.id + '">' + face(c.id) + "<b>" + esc(c.name) + '</b><span class="dr-marks"></span></button>';
          }).join("") + "</div></section>";
      }).join("");
    }
    el("draft-roster").querySelectorAll(".dr-class").forEach(function (s) {
      s.classList.toggle("taken", roleAlreadyPicked(team, s.dataset.role));
    });
    el("draft-roster").querySelectorAll(".dr-tile").forEach(function (b) {
      var id = b.dataset.look, by = activeTeams().filter(function (p) { return state.decks[p].indexOf(id) >= 0; });
      b.classList.toggle("off", !canAddToTeam(team, id));
      b.setAttribute("aria-pressed", id === view ? "true" : "false");
      b.setAttribute("aria-label", charById(id).name + (by.length ? ", déjà dans : équipe " + by.join(", ") : ""));
      put(b.querySelector(".dr-marks"), by.map(function (p) { return '<i style="--team:var(--team-' + p.toLowerCase() + ')">' + p + "</i>"; }).join(""));
    });
  }

  /* ---------------- affichage ---------------- */

  function choices() { return GAME.characters.filter(function (c) { return draftStatus(c.id).ok; }); }

  function render() {
    var box = el("draft-screen"), open = !!(buildMode && buildMode.draft);
    box.classList.toggle("open", open);
    document.body.classList.toggle("drafting", open);
    if (!open) { counts = {}; turnKey = ""; return; }
    team = buildMode.player;
    var key = team + taken();
    if (key !== turnKey) {
      turnKey = key;
      /* nouveau tour : proposer un champion que cette équipe peut prendre */
      var pool = choices(), fav = window.LuxMenu && window.LuxMenu.favourite.id;
      if (pool.length && !(view && draftStatus(view).ok)) view = (pool.find(function (c) { return c.id === fav; }) || pool[0]).id;
      el("draft-head").classList.remove("turn");
      void box.offsetWidth;                            // relance l'animation du changement de tour
      el("draft-head").classList.add("turn");
    }
    if (!view || !charById(view)) view = GAME.characters[0].id;
    box.style.setProperty("--team", "var(--team-" + team.toLowerCase() + ")");
    box.classList.toggle("quad", activeTeams().length > 2);
    box.classList.toggle("waiting", !mine());
    box.classList.toggle("gaucher", el("home-layout").classList.contains("gaucher"));
    head(); teams(); sheet(); tiles();
  }

  function look(id) { if (charById(id)) { view = id; render(); } }

  function quit() {
    if (!taken() && !onlineMode) { cancelBuild(); return; }
    askConfirm({
      icon: "🚪", title: "Quitter la draft",
      text: onlineMode ? "L'ordinateur jouera à votre place." : "Les champions déjà choisis seront perdus.",
      yes: "Quitter", no: "Continuer"
    }).then(function (yes) {
      if (!yes || !buildMode || !buildMode.draft) return;
      if (onlineMode) onlineLeave(); else cancelBuild();
    });
  }

  /* Flèches : tuile la plus proche dans la direction demandée. */
  function step(key) {
    var from = document.activeElement && document.activeElement.closest(".dr-tile") || el("draft-roster").querySelector('[aria-pressed="true"]');
    if (!from) return;
    var a = from.getBoundingClientRect(), best = null, score = 1e9;
    var dx = key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0, dy = key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0;
    el("draft-roster").querySelectorAll(".dr-tile").forEach(function (b) {
      var r = b.getBoundingClientRect(), x = r.left - a.left, y = r.top - a.top, along = x * dx + y * dy;
      var s = along + 3 * Math.abs(x * dy) + 3 * Math.abs(y * dx);
      if (along > 4 && s < score) { score = s; best = b; }
    });
    if (best) { best.focus(); look(best.dataset.look); }
  }

  function wire() {
    var box = el("draft-screen");
    if (!box) return;
    box.addEventListener("click", function (e) {
      var b = e.target.closest("[data-look]");
      if (b) look(b.dataset.look);
    });
    box.addEventListener("dblclick", function (e) {
      var b = e.target.closest(".dr-tile");
      if (b && b.dataset.look === view && draftStatus(view).ok) pickForBuild(view);
    });
    el("draft-ok").addEventListener("click", function () { if (draftStatus(view).ok) pickForBuild(view); });
    el("draft-random").addEventListener("click", function () {
      var pool = choices().filter(function (c) { return c.id !== view; });
      if (pool.length) look(pool[Math.floor(Math.random() * pool.length)].id);
    });
    el("draft-undo").addEventListener("click", undoLast);
    el("draft-quit").addEventListener("click", quit);
    /* La capture empêche les raccourcis de la partie d'agir derrière la draft. */
    window.addEventListener("keydown", function (e) {
      if (!box.classList.contains("open") || document.querySelector("dialog[open]") || e.ctrlKey || e.metaKey || e.altKey) return;
      e.stopPropagation();
      if (/^Arrow/.test(e.key) && !(e.target.closest && e.target.closest(".dr-text"))) { e.preventDefault(); step(e.key); }
      else if (e.key === "Enter" && (e.target === document.body || (e.target.dataset && e.target.dataset.look === view))) {
        e.preventDefault();                            // Entrée valide le champion consulté
        if (!e.repeat && draftStatus(view).ok) pickForBuild(view);
      }
      else if (e.key.toLowerCase() === "u" && !e.repeat && !el("draft-undo").hidden && !el("draft-undo").disabled) undoLast();
    }, true);
    /* La partie a commencé : la draft s'efface dans tous les cas. */
    document.addEventListener("luxeria:state", render);
  }

  window.LuxDraft = {
    render: render,
    /* portrait aux couleurs d'une équipe (fenêtre des titulaires, app.js) */
    face: function (id, player) { return face(id, SKIN[player]); },
    /* champion à montrer en 3D (menu3d.js), ou null si l'écran est fermé */
    get shown() { return view && el("draft-screen").classList.contains("open") ? { id: view, skin: SKIN[team] || "" } : null; }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();
})();
