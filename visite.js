/* =========================================================================
   Luxeria — Pat guide le nouveau joueur hors du didacticiel (affichage seulement)
   -------------------------------------------------------------------------
   Après la partie guidée (tuto.js), Pat présente le menu en six étapes, puis
   explique chaque nouvel écran la première fois qu'il s'ouvre, et plus jamais.
   Seulement pour un joueur arrivé avec le didacticiel obligatoire (`LuxTuto.must`) :
   les joueurs d'avant ne voient rien changer. Aucune règle ici.

   LuxVisite.tour()   la visite du menu, depuis le début
   La suite est gardée dans luxeriaTuto : `tour` (visite finie ou passée), `vus` (écrans expliqués).
   ========================================================================= */
(function () {
  "use strict";
  var box = document.getElementById("visite-dialog");
  if (!box || !window.LuxTuto || !LuxTuto.must) return;
  var bubble = box.querySelector(".vi-guide"), rings = box.querySelector(".vi-rings"), holes = box.querySelector("mask g");
  var go = document.getElementById("visite-go"), skip = document.getElementById("visite-skip"), dots = box.querySelector(".vi-dots");
  var at = -1, now = null, place = "", clock = 0, TOUCH = 10;

  /* ---------- ce que Pat montre ----------
     `lit` : ce qui reste clair, un cadre par entrée ; une fonction rend le cadre elle-même.
     `clear` : ce que la bulle évite de cacher, si elle a la place. */
  function all(sel) { return function () { return union(document.querySelectorAll(sel)); }; }
  var TOUR = [
    { menu: 1, move: "content", say: "Voici le menu du jeu. Je te le montre, c'est rapide.", skip: "Passer" },
    { menu: 1, lit: [all("#play-mode, #home-play-main")], say: "Ici, tu lances une partie.", note: "Juste au-dessus, tu choisis : contre l'ordinateur, avec un ami sur le même écran, ou en ligne." },
    { menu: 2, lit: ["#show-strip", function () { return innerWidth < 620 ? null : all("#champ-sheet")(); }, '.menu-dot[data-menu="2"]'], say: "Voici les champions.", note: "Touche un visage pour lire sa fiche : ses points de vie, son attaque et son coup spécial." },
    { menu: 0, lit: [all(".lieu span"), '.menu-dot[data-menu="0"]'], say: "Voici les terrains.", note: "Touche un lieu pour le visiter. Tu choisis ton terrain au début de chaque partie." },
    { menu: 1, lit: ["#home-story"], say: "Le mode Histoire : 12 combats à gagner, chapitre par chapitre.", note: "Tu y joues seul, à ton rythme." },
    { menu: 3, lit: ["#shop-tabs", ".shop-card", '.menu-dot[data-menu="3"]'], say: "Voici la Boutique.", note: "Des couleurs, des cadres et des photos. Ils changent ton style, jamais ta force en combat." },
    { menu: 1, lit: ["#home-profile", "#game-settings-open"], say: "Ton profil : ta photo, ton nom et tes statistiques.", note: "Dans les Réglages : le son, l'image, et «\u00a0Apprendre à jouer\u00a0» pour refaire la partie avec moi." },
    { menu: 1, lit: ["#home-play-main"], move: "content", say: "À toi de jouer ! Je te conseille de commencer contre l'ordinateur.", go: "Jouer", skip: "Plus tard", play: true }
  ], STOPS = 6;      // la première étape et la dernière ne comptent pas

  function open(id) { var d = document.getElementById(id); return !!d && d.open; }
  function alone(id) { return open(id) && document.querySelectorAll("dialog[open]").length === 1; }
  function bare() { return !document.querySelector("dialog[open]"); }
  var SCREENS = {
    prepa: { when: function () { return alone("prepa-dialog"); }, lit: ["#prepa-go"], clear: ["#prepa-nom"],
      say: "Tout est déjà réglé pour ta première partie.", note: "Touche le bouton doré pour continuer." },
    draft: { when: function () { return bare() && document.getElementById("draft-screen").classList.contains("open") && !online() && !!document.querySelector(".dr-tile"); },
      lit: [all(".dr-tile")], clear: [".draft-ok", ".draft-sheet"],
      say: "Compose ton équipe.", note: "Touche un visage, puis le bouton doré pour choisir ce champion. Il t'en faut un par classe." },
    titulaires: { when: function () { return alone("starter-dialog") && !online(); }, lit: [".starter-col"],
      say: "Choisis les 3 champions qui commencent.", note: "Les 2 autres restent en réserve et pourront les remplacer." },
    placement: { when: function () {
      return bare() && onBoardTab() && !online() && !!state.session && state.phase === "placement" && document.getElementById("hud").classList.contains("posing") &&
        !aiBlocksInput() && !LuxView.cine && LuxView.loading().done >= LuxView.loading().total;
    }, lit: [function () { var b = LuxHud.around(freeSpawnCells(ownTeam() || "A"), 24); return b.w ? b : null; }, "#hud-banner"],
      say: "Prépare ton camp.", note: "Suis la consigne, en haut. Tout se pose dans ta zone, éclairée ici." },
    online: { when: function () { return alone("online-dialog") && !online() && !!union(document.querySelectorAll("#online-quick")); }, lit: ["#online-quick"], clear: ["#online-modes", "#online-create"],
      say: "Ici, tu joues contre de vraies personnes.", note: "«\u00a0Trouver un adversaire\u00a0» cherche quelqu'un. Pour un ami, crée un salon et envoie-lui le code." },
    creations: { when: function () { return bare() && !isOnHome() && document.getElementById("tab-maps").classList.contains("active"); }, lit: [],
      say: "Ici, tu construis tes propres terrains.", note: "Crée-en un, ou copie un terrain du jeu pour le transformer." }
  };
  function online() { return onlineMode || lanMode; }

  /* ---------- cadres clairs et place de la bulle ---------- */

  function union(list) {
    var l = 1e9, t = 1e9, r = -1e9, b = -1e9;
    [].forEach.call(list, function (e) {
      var q = e.getBoundingClientRect();
      if (q.width && q.height) { l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom); }
    });
    return l > r ? null : { x: l, y: t, w: r - l, h: b - t };
  }
  function rects(list, pad) {
    return (list || []).map(function (s) {
      var q = typeof s === "function" ? s() : union([].slice.call(document.querySelectorAll(s), 0, 1));
      if (!q) return null;
      var x = Math.max(3, q.x - pad), y = Math.max(3, q.y - pad);
      q = { x: x, y: y, w: Math.min(innerWidth - 3, q.x + q.w + pad) - x, h: Math.min(innerHeight - 3, q.y + q.h + pad) - y };
      return q.w > 0 && q.h > 0 ? q : null;
    }).filter(Boolean);
  }
  function overlap(a, x, y, w, h) {
    return Math.max(0, Math.min(a.x + a.w, x + w) - Math.max(a.x, x)) * Math.max(0, Math.min(a.y + a.h, y + h) - Math.max(a.y, y));
  }
  /* La bulle prend la place libre la plus proche de ce qu'elle explique ; sans sujet, le milieu. */
  function layout() {
    if (!now) return;
    var lit = rects(now.lit, 5), clear = rects(now.clear, 2), w, h;
    var sig = JSON.stringify([lit, clear, innerWidth, innerHeight]);
    if (sig === place) return;
    place = sig;
    holes.innerHTML = lit.map(function (r) { return '<rect x="' + r.x + '" y="' + r.y + '" width="' + r.w + '" height="' + r.h + '" rx="12"/>'; }).join("");
    rings.innerHTML = lit.map(function (r) { return '<i style="left:' + r.x + "px;top:" + r.y + "px;width:" + r.w + "px;height:" + r.h + 'px"></i>'; }).join("");
    var s = getComputedStyle(bubble), L = 8 + parseFloat(s.marginLeft), R, B;
    var tx = innerWidth / 2, ty = innerHeight / 2, best = null, tight;
    if (lit[0]) { tx = lit[0].x + lit[0].w / 2; ty = lit[0].y + lit[0].h / 2; }
    /* deux largeurs : la petite seulement si la grande cache ce qui est éclairé */
    for (tight = 0; tight < 2 && (!best || best[3]); tight++) {
      bubble.classList.toggle("tight", !!tight);
      w = bubble.offsetWidth; h = bubble.offsetHeight; R = innerWidth - w - 8 - parseFloat(s.marginRight); B = innerHeight - h - 8;
      for (var y = 8; y <= Math.max(8, B); y += 8) for (var x = L; x <= Math.max(L, R); x += 8) {
        var cost = Math.hypot(x + w / 2 - tx, y + h / 2 - ty), over = 0;
        lit.forEach(function (r) { over += overlap({ x: r.x - TOUCH, y: r.y - TOUCH, w: r.w + 2 * TOUCH, h: r.h + 2 * TOUCH }, x, y, w, h); });
        cost += over * 4;
        clear.forEach(function (r) { cost += overlap(r, x, y, w, h) * 0.5; });
        if (!best || cost < best[0]) best = [cost, x, y, over, tight];
      }
    }
    bubble.classList.toggle("tight", !!best[4]);
    bubble.style.left = best[1] + "px"; bubble.style.top = best[2] + "px";
  }

  /* ---------- déroulement ---------- */

  function show(s) {
    now = s; place = "";
    box.querySelector(".vi-say").textContent = s.say;
    box.querySelector(".vi-note").textContent = s.note || "";
    go.textContent = s.go || (at >= 0 ? "Continuer" : "Compris");
    skip.hidden = !s.skip; skip.textContent = s.skip || "";
    dots.hidden = at < 1 || at > STOPS;
    dots.innerHTML = dots.hidden ? "" : Array(STOPS + 1).join("<i></i>");
    for (var i = 0; i < at && i < dots.children.length; i++) dots.children[i].className = "on";
    if (!box.open) box.showModal();
    layout();
    bubble.classList.remove("pop"); void bubble.offsetWidth; bubble.classList.add("pop");
    go.focus({ preventScroll: true });
    LuxTuto.pat(s.move || "montre", 1);
    clearInterval(clock); clock = setInterval(layout, 120);      // un écran finit d'arriver, le téléphone tourne
  }
  function step(n) {
    at = n;
    if (TOUR[n].menu !== currentMenu) setHomeMenu(TOUR[n].menu);
    show(TOUR[n]);
  }
  function tour() { if (isOnHome() && bare()) step(0); }
  function next() {
    if (!now) return;
    if (at < 0) { box.close(); return; }
    if (at + 1 < TOUR.length) { step(at + 1); return; }
    box.close();
    setGameMode("ai"); document.getElementById("home-play-main").click();
  }
  go.addEventListener("click", next);
  skip.addEventListener("click", function () { box.close(); });
  /* Toucher ce qui est éclairé compte aussi ; ailleurs, rien. */
  box.addEventListener("click", function (e) {
    if (!now || bubble.contains(e.target)) return;
    if (rects(now.lit, 5).some(function (r) { return e.clientX >= r.x && e.clientX <= r.x + r.w && e.clientY >= r.y && e.clientY <= r.y + r.h; })) next();
  });
  box.addEventListener("keydown", function (e) { e.stopPropagation(); });
  /* Finie, passée ou fermée au clavier : la visite ne revient pas. */
  box.addEventListener("close", function () {
    clearInterval(clock);
    if (at >= 0) { LuxTuto.keep({ tour: true }); if (currentMenu !== 1) setHomeMenu(1); }
    at = -1; now = null;
  });

  /* Un écran est expliqué quand il est là depuis un instant, seul, et après le didacticiel. */
  var since = {};
  var watch = setInterval(function () {
    var p = LuxTuto.progress(), left = Object.keys(SCREENS).filter(function (k) { return p.vus.indexOf(k) < 0; });
    if (!left.length && p.tour) { clearInterval(watch); return; }
    if (box.open || tutorial || document.hidden || !LuxTuto.learned) return;
    if (!p.tour) { if (isOnHome() && bare() && !online() && !document.getElementById("home-screen").classList.contains("booting")) tour(); return; }
    left.some(function (k) {
      if (!SCREENS[k].when()) { since[k] = 0; return false; }
      since[k] = since[k] || Date.now();
      if (Date.now() - since[k] < 450) return false;
      since = {};
      LuxTuto.keep({ vus: p.vus.concat(k) });
      show(SCREENS[k]);
      return true;
    });
  }, 250);

  window.LuxVisite = { tour: tour, get at() { return at; }, get isOpen() { return box.open; } };
})();
