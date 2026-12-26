/* =========================================================================
   Luxeria — LuxVersus : l'écran d'avant-match, équipe contre équipe
   -------------------------------------------------------------------------
   Affichage seulement. app.js lui donne les équipes et ce qu'il faut faire
   quand une équipe est prête ; en ligne, le serveur décide du départ.
   ========================================================================= */
(function () {
  "use strict";

  var FIGURES = ["abyss", "ad", "ark", "betta", "braut", "calix", "cazou", "dicrum", "fakie", "guard", "jay", "koga", "moms", "prince", "ranium", "rapido", "scrab", "se7en", "vini", "xixz"];
  var SKIN = { A: "-or", B: "-violet" };              // comme TEAM_SKIN en partie
  /* Champions filmés (tools/figurines/film.html) : « repos » en boucle, « joie » quand l'équipe est prête. */
  var FILMED = ["abyss", "ad", "braut", "cazou", "jay", "koga", "prince", "scrab", "vini", "xixz"];
  var CALM = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var box = document.getElementById("versus-dialog"), stage = document.getElementById("versus-stage");
  var until = 0, clock = 0, closing = 0, opts = null, leaving = false;

  function figure(id, team, kind, i) {
    var c = charById(id);
    if (!c) return "";
    var art = FIGURES.indexOf(id) >= 0
      ? '<span class="vs-fig" data-film="' + (FILMED.indexOf(id) >= 0 ? id + (SKIN[team] || "") : "") + '"><img src="figurines/' + id + (SKIN[team] || "") + '.webp" alt="" draggable="false"></span>'
      : '<span class="vs-letter" style="--cast:' + (CAST_COLORS[id] || "#c5d3e8") + '">' + esc(c.name.charAt(0)) + "</span>";
    return '<li class="' + kind + '" style="--i:' + i + '">' + art + "<b>" + esc(c.name) + "</b></li>";
  }

  function avatar(t) {
    if (!t.avatar) return '<span class="vs-pic">' + (t.bot && (t.number || !t.of) ? t.number || "?" : esc(t.name.charAt(0))) + "</span>";
    return '<span class="vs-pic"><svg viewBox="0 0 68 68" aria-hidden="true"><use href="#avatar-' + esc(t.avatar) + '"/></svg></span>';
  }

  function side(t) {
    return '<section class="vs-side vs-' + t.team.toLowerCase() + '" data-team="' + t.team + '" style="--team:var(--team-' + t.team.toLowerCase() + ')"><div class="vs-in">' +
      "<header>" + avatar(t) + "<h2" + (t.name.length > 9 ? ' class="long"' : "") + ">" + esc(t.name) + (t.name === "Équipe " + t.team ? "" : "<small>Équipe " + t.team + (t.me ? " · vous" : "") + "</small>") + "</h2></header>" +
      '<ul class="vs-team">' + t.reserve.map(function (id, i) { return figure(id, t.team, "back", i); }).join("") +
      t.starters.map(function (id, i) { return figure(id, t.team, "front", i); }).join("") + "</ul>" +
      '<button type="button" class="vs-ready" data-ready="' + t.team + '"' + (t.can ? "" : " disabled") + "></button></div></section>";
  }

  /* Éclair : une ligne brisée qui suit la séparation (verticale penchée, ou couchée en portrait). */
  function bolt(cls, wide) {
    var p = [], n = 13;
    for (var i = 0; i <= n; i++) {
      var k = i / n, off = i % n ? (i % 2 ? 1 : -1) * (12 + (i * 7) % 11) : 0;
      p.push(wide ? (k * 1000).toFixed(0) + "," + (540 - k * 80 + off).toFixed(0) : (540 - k * 80 + off).toFixed(0) + "," + (k * 1000).toFixed(0));
    }
    return '<svg class="vs-bolt ' + cls + '" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true"><polyline points="' + p.join(" ") + '"/><polyline points="' + p.join(" ") + '"/></svg>';
  }

  function sparks() {
    var html = "";
    for (var i = 0; i < 16; i++) {
      var a = i / 16 * 6.283 + (i % 3) * 0.13, d = 260 + (i * 97) % 330;
      html += '<i style="--x:' + (Math.cos(a) * d).toFixed(0) + ";--y:" + (Math.sin(a) * d).toFixed(0) + ";--c:var(--team-" + (i % 2 ? "b" : "a") + ')"></i>';
    }
    return '<div class="vs-sparks" aria-hidden="true">' + html + "</div>";
  }

  /* Les images animées se décodent toutes seules, hors du jeu : aucun calcul 3D ici. Chaque champion
     prend vie quand la sienne est arrivée, titulaires d'abord ; sinon la photo reste et respire. */
  function film(fig, move, then) {
    var img = new Image();
    img.className = "vs-" + move;
    img.alt = "";
    img.draggable = false;
    img.onload = function () { if (fig.isConnected) { fig.appendChild(img); fig.classList.add(move); } then(); };
    img.onerror = then;
    img.src = "figurines/" + fig.dataset.film + "-" + move + ".webp";
  }
  function liven() {
    if (CALM) return;
    var pick = function (kind) { return Array.from(stage.querySelectorAll("." + kind + " .vs-fig")).filter(function (f) { return f.dataset.film; }); };
    var front = pick("front"), jobs = front.map(function (f) { return [f, "repos"]; })
      .concat(front.map(function (f) { return [f, "joie"]; }), pick("back").map(function (f) { return [f, "repos"]; }));
    var next = function () { var j = jobs.shift(); if (j && j[0].isConnected) film(j[0], j[1], next); };
    for (var i = 0; i < 4; i++) next();
  }

  /* o : { teams, ready, left, onReady(équipe), onQuit() } */
  function show(o) {
    opts = o;
    leaving = false;
    clearTimeout(closing);
    box.classList.remove("go");
    stage.className = o.teams.length > 2 ? "quad" : "duel";
    stage.style.setProperty("--n", o.teams[0].starters.length);
    stage.innerHTML = o.teams.map(side).join("") + (o.teams.length > 2 ? "" : bolt("tall", false) + bolt("flat", true)) + sparks() + '<strong class="vs-mark">VS</strong><div class="vs-flash" aria-hidden="true"></div>';
    var home = document.getElementById("home-layout");
    box.querySelector(".vs-top").classList.toggle("gaucher", !!home && home.classList.contains("gaucher"));
    if (!box.open) box.showModal();
    /* entrée finie : tourner le téléphone ne la rejoue pas */
    stage.querySelectorAll(".vs-side").forEach(function (s) {
      s.addEventListener("animationend", function (e) { if (e.target === s && !leaving) s.classList.add("set"); });
    });
    liven();
    update(o.ready, o.left);
    var first = stage.querySelector(".vs-ready:not(:disabled)");
    if (first) first.focus({ preventScroll: true });
  }

  /* ready : équipes prêtes ; left : secondes avant le départ automatique (en ligne). */
  function update(ready, left) {
    if (!opts) return;
    opts.ready = ready;
    opts.teams.forEach(function (t) {
      var b = stage.querySelector('[data-ready="' + t.team + '"]'), on = ready.indexOf(t.team) >= 0;
      b.closest(".vs-side").classList.toggle("cheer", on);      // l'équipe se réjouit, son camp s'éclaire
      b.classList.toggle("on", on);
      b.disabled = on || !t.can;
      b.textContent = on ? "Prêt ✓" : t.can ? "Prêt" : "En attente…";
    });
    clearInterval(clock);
    var time = document.getElementById("versus-time");
    time.textContent = "";
    if (!left) return;
    until = Date.now() + left * 1000;
    var tick = function () { time.textContent = "Départ dans " + Math.max(0, Math.ceil((until - Date.now()) / 1000)) + " s"; };
    tick();
    clock = setInterval(tick, 500);
  }

  /* Le plateau se prépare dessous (sa première image peut figer l'écran un instant) ;
     le versus ne s'ouvre en deux que quand les images reviennent, et pas avant que startGame() soit passé (750 ms). */
  function leave() {
    if (!box.open || leaving) return;
    leaving = true;
    clearInterval(clock);
    document.getElementById("versus-time").textContent = "Préparation du terrain…";
    var t0 = performance.now(), last = t0, calm = 0;
    var wait = function () {
      if (!leaving) return;
      var now = performance.now();
      calm = now - last < 220 ? calm + 1 : 0;
      last = now;
      if (now - t0 < 4000 && (now - t0 < 1150 || calm < 3)) { requestAnimationFrame(wait); return; }
      box.classList.add("go");
      clearTimeout(closing);
      closing = setTimeout(close, 650);
    };
    requestAnimationFrame(wait);
    closing = setTimeout(close, 9000);                // onglet en arrière-plan : aucune image
  }

  function close() {
    clearTimeout(closing);
    clearInterval(clock);
    opts = null;
    leaving = false;
    box.classList.remove("go");
    if (box.open) box.close();
    stage.innerHTML = "";
  }

  stage.addEventListener("click", function (e) {
    var b = e.target.closest("[data-ready]");
    if (b && !b.disabled && opts) opts.onReady(b.dataset.ready);
  });
  function quit() { if (opts && !leaving) opts.onQuit(); }
  document.getElementById("versus-quit").addEventListener("click", quit);
  box.addEventListener("cancel", function (e) { if (e.target === box) { e.preventDefault(); quit(); } });
  box.addEventListener("keydown", function (e) {
    e.stopPropagation();                              // pas de raccourci de partie derrière
    if (e.key === "Escape") { e.preventDefault(); quit(); }
  });

  window.LuxVersus = { show: show, update: update, leave: leave, close: close, get open() { return box.open && !leaving; } };
})();
