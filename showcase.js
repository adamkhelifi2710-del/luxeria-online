/* =========================================================================
   Luxeria — LuxShowcase : menu Champions, carrousel
   -------------------------------------------------------------------------
   Purement visuel. Le champion choisi est en 3D (menu3d.js) dans son monde
   (worlds.js) ; ses voisins sont des figurines (figurines/*.webp) et la bande
   de visages mène directement à chacun. Le deck, à côté, est à decks.js.
   « .show-open » sur #home-layout dit que le menu est affiché.
   ========================================================================= */
(function () {
  "use strict";

  var CALM = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var TALL = window.matchMedia("(max-aspect-ratio: 5/4)");
  var FACES = ["abyss", "ad", "ark", "betta", "braut", "calix", "cazou", "dicrum", "fakie", "guard", "jay", "koga", "moms", "prince", "ranium", "rapido", "scrab", "se7en", "vini", "xixz"]; // ordre de portraits*.png, comme draft.js

  var skins = {}, open = false, waiting = false, lastT = 0, loop = 0;

  function el(id) { return document.getElementById(id); }
  function layout() { return el("home-layout"); }
  /* rangés par classe, comme dans la bande de visages */
  function heroes() {
    return CLASS_ORDER.reduce(function (l, role) {
      return l.concat(GAME.characters.filter(function (c) { return c.role === role && window.LuxAnim.has(c.id); }));
    }, []);
  }
  function figure(id, skin) { return "figurines/" + id + (skin ? "-" + skin : "") + ".webp"; }
  /* visage dans portraits*.png (origine, or, magenta) ou figurines/visages-*.webp (boutique) */
  function face(node, id, skin) {
    node.style.backgroundImage = 'url("' + (skin && skin !== "or" && skin !== "magenta" ? "figurines/visages-" + skin + ".webp" : "portraits" + (skin ? "-" + skin : "") + ".png") + '")';
    node.style.backgroundSize = FACES.length * 100 + "% 100%";
    node.style.backgroundPosition = FACES.indexOf(id) / (FACES.length - 1) * 100 + "% 0";
  }
  function skinOf(id) {
    var fav = LuxMenu.favourite;
    return id in skins ? skins[id] : id === fav.id ? fav.skin : "";
  }
  /* « only » : classes demandées par une place vide du deck ; vide = tous les champions */
  var only = [];
  function listed() { return only.length ? heroes().filter(function (c) { return only.indexOf(c.role) >= 0; }) : heroes(); }
  function near(dir) {
    var list = listed(), i = list.findIndex(function (c) { return c.id === LuxMenu.viewed.id; });
    return list[(i + dir + list.length) % list.length];
  }

  /* Le modèle est demandé dès que le doigt ou la souris arrive sur le champion. */
  var warmed = {};
  function warm(id) {
    if (warmed[id] || !window.__lux3d || !window.fetch) return;
    warmed[id] = true;
    fetch(window.__lux3d.modelUrl(id)).catch(function () { warmed[id] = false; });
  }

  /* ---------------- carrousel ---------------- */

  function sides() {
    [["show-prev", -1], ["show-next", 1]].forEach(function (s) {
      var b = el(s[0]), c = near(s[1]);
      b.dataset.champion = c.id;
      b.querySelector("img").src = figure(c.id, skinOf(c.id));
      b.querySelector("span").textContent = c.name;
      b.setAttribute("aria-label", (s[1] < 0 ? "Champion précédent : " : "Champion suivant : ") + c.name);
    });
  }

  /* Bande de visages : couleur de la classe, coche pour ceux du deck affiché. */
  function strip() {
    var host = el("show-strip"), list = heroes(), team = LuxDecks.team;
    if (host.children.length !== list.length + 1) {
      var all = document.createElement("button");
      all.type = "button";
      all.className = "strip-all";
      all.textContent = "Tous";
      all.setAttribute("aria-label", "Montrer tous les champions");
      host.replaceChildren.apply(host, [all].concat(list.map(function (c) {
        var b = document.createElement("button");
        b.type = "button";
        b.dataset.champion = c.id;
        b.title = c.name + " · " + roleLabel(c.role);
        b.style.setProperty("--role", CHAMPION_ROLE_COLORS[c.role]);
        face(b, c.id, "");
        return b;
      })));
    }
    var shown = listed().map(function (c) { return c.id; });
    host.firstChild.hidden = !only.length;
    Array.from(host.children).slice(1).forEach(function (b) {
      var id = b.dataset.champion, mine = team.indexOf(id) >= 0;
      b.hidden = shown.indexOf(id) < 0;
      b.setAttribute("aria-pressed", id === LuxMenu.viewed.id ? "true" : "false");
      b.setAttribute("aria-label", b.title + (mine ? ", dans le deck" : ""));
      b.classList.toggle("mine", mine);
    });
  }

  /* Une place vide du deck ne montre que les champions qui peuvent la prendre. */
  function filter(roles) {
    only = roles || [];
    var list = listed(), here = LuxMenu.viewed.id;
    if (list.some(function (c) { return c.id === here; })) { sides(); LuxDecks.render(); center(); }
    else show(list[0].id);
  }

  /* ---------------- fiche : zones et conseils ---------------- */

  /* Mini-plateau : le champion au centre d'un terrain vide (championZones, app.js). */
  function zones(c) {
    var z = championZones(c.id), R = Math.max(c.mouvement, c.range), html = "", x, y;
    for (x = R; x <= 5; x++) for (y = -x; y <= x; y++) if (z.ability && z.ability(x, y)) R = Math.max(R, x);
    for (y = -R; y <= R; y++) for (x = -R; x <= R; x++) {
      html += x || y ? '<i class="' + (z.move(x, y) ? "z-move " : "") + (z.attack(x, y) ? "z-hit " : "") + (z.ability && z.ability(x, y) ? "z-power" : "") + '"></i>'
        : '<i class="z-me"></i>';
    }
    function cells(n) { return n + (n > 1 ? " cases" : " case"); }
    el("champ-zones").innerHTML = '<div class="zone-grid" aria-hidden="true" style="--n:' + (R * 2 + 1) + '">' + html + "</div>" +
      '<ul><li class="k-move"><b>Se déplace</b> ' + cells(c.mouvement) + '</li><li class="k-hit"><b>Attaque</b> ' + cells(c.range) + (c.range > 1 ? ", en ligne" : ", à côté") + "</li>" +
      (z.text ? '<li class="' + (z.ability ? "k-power" : "k-none") + '"><b>' + esc(c.ability.name) + "</b> " + z.text + "</li>" : "") + "</ul>";
    face(el("champ-zones").querySelector(".z-me"), c.id, "");
  }

  /* Conseils écrits (V0.1), puis le bilan du joueur avec ce champion. */
  function tips(c) {
    var t = GAME.tips[c.id], mine = loadCareer().heroes[c.id], host = el("champ-tips");
    var pals = t ? t.avec.map(charById).filter(Boolean) : [];
    function n(v, one, many) { return "<div><dd>" + v + "</dd><dt>" + (v > 1 ? many : one) + "</dt></div>"; }
    host.innerHTML = (t ? '<p><b class="t-plus">Fort pour</b> ' + t.plus + '</p><p><b class="t-minus">Attention</b> ' + t.moins + "</p>" : "") +
      (pals.length ? '<div class="tip-pals"><b>Va bien avec</b>' + pals.map(function (p) {
        return '<button type="button" data-pal="' + p.id + '"><i></i>' + esc(p.name) + "</button>";
      }).join("") + "</div>" : "") +
      '<h3>Vos parties avec ' + esc(c.name) + "</h3>" +
      (mine && mine.played ? "<dl>" + n(mine.played, "Partie", "Parties") + n(mine.win, "Victoire", "Victoires") + n(mine.k || 0, "Élimination", "Éliminations") + (mine.h ? n(mine.h, "PV soigné", "PV soignés") : n(mine.d || 0, "Dégât", "Dégâts")) + "</dl>"
        : "<p>Terminez une partie avec " + esc(c.name) + " dans votre équipe pour voir votre bilan.</p>");
    host.scrollTop = 0;
    host.querySelectorAll("[data-pal]").forEach(function (b) { face(b.firstChild, b.dataset.pal, ""); });
  }

  /* Bande défilante (téléphone) : le champion montré revient au milieu. */
  function center() {
    var host = el("show-strip"), b = host.querySelector('[aria-pressed="true"]');
    if (!b || host.scrollWidth <= host.clientWidth) return;
    var h = host.getBoundingClientRect(), r = b.getBoundingClientRect();
    host.scrollBy({ left: r.left + r.width / 2 - h.left - h.width / 2, behavior: CALM ? "auto" : "smooth" });
  }

  /* Partie de la fiche affichée : « sheet » (capacité), « zones » ou « tips ». « deck » ne
     compte que sur téléphone, où il prend sa place ; sur grand écran il reste visible à côté. */
  function side(name) {
    var panel = el("panel-champions");
    panel.classList.toggle("on-deck", name === "deck");
    if (name !== "deck") panel.dataset.view = name;
    [["show-tabs", name], ["sheet-tabs", panel.dataset.view || "sheet"]].forEach(function (t) {
      Array.from(el(t[0]).children).forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.side === t[1] ? "true" : "false"); });
    });
    el("champ-sheet").scrollTop = 0;
    fit();
  }

  function show(id) {
    var c = heroes().find(function (o) { return o.id === id; }), lay = layout();
    if (!c) return;
    if (only.length && only.indexOf(c.role) < 0) only = [];   // choisi ailleurs que dans la bande
    LuxMenu.view(id);
    if (window.LuxSound) LuxSound.nomme(id);
    LuxMenu.setSkin(skinOf(id));
    lay.style.setProperty("--tint", LuxWorlds.tint(id));
    colors();
    zones(c);
    tips(c);
    open = true;
    lay.classList.add("show-open");
    sides();
    LuxDecks.render();
    fit();
    center();
    LuxMenu.wake();
    waiting = true;                                      // l'attaque part quand le modèle est là
    el("stage-standin").hidden = false;
    if (!CALM && lay.animate) el("world-flash").animate([{ opacity: 0.55 }, { opacity: 0 }], { duration: 320 });
    if (!loop) { lastT = 0; loop = requestAnimationFrame(frame); }
  }

  /* la boutique demande à voir une couleur achetée : la page s'ouvrira sur ce champion */
  var asked = "";
  function paint(id, skin) { skins[id] = skin; asked = id; }

  function enter() { var id = asked; asked = ""; show(id ? id : open ? LuxMenu.viewed.id : heroes().some(function (c) { return c.id === LuxMenu.favourite.id; }) ? LuxMenu.favourite.id : heroes()[0].id); }

  function close() {
    if (!open) return;
    open = waiting = false;
    only = [];
    layout().classList.remove("show-open");
    ["--pod", "--hs", "--spot"].forEach(function (p) { layout().style.removeProperty(p); });
    el("stage-standin").hidden = true;
    LuxDecks.leave();
  }

  function step(dir) {
    var next = near(dir).id;
    warm(next);
    show(next);
  }

  function colors() {
    var id = LuxMenu.viewed.id, now = LuxMenu.viewed.skin, host = el("champ-colors");
    host.replaceChildren.apply(host, LuxMenu.colors.map(function (skin) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "champ-dot";
      b.setAttribute("aria-label", "Couleur : " + (LuxMenu.colorNames[skin] || "origine"));
      b.setAttribute("aria-pressed", skin === now ? "true" : "false");
      face(b, id, skin);
      b.addEventListener("click", function () {
        skins[id] = skin;
        LuxMenu.setSkin(skin);
        Array.from(host.children).forEach(function (n) { n.setAttribute("aria-pressed", n === b ? "true" : "false"); });
      });
      return b;
    }));
    var on = host.querySelector('[aria-pressed="true"]');
    if (on) host.scrollTop = on.offsetTop - host.clientHeight / 2 + on.offsetHeight / 2;      // couleurs achetées : la colonne défile
    el("stage-standin").src = figure(id, now);
  }

  /* Le héros se pose au-dessus du bouton, au milieu de la place laissée par la
     fiche et le deck : tout est mesuré, quel que soit l'écran. */
  var peint = false;                                     // le monde peint est à jour
  function fit() {
    if (!open) return;
    var lay = layout(), W = lay.clientWidth, H = lay.clientHeight, o = lay.getBoundingClientRect();
    var mid = el("show-mid").getBoundingClientRect(), k = o.width / W || 1;
    /* téléphone : le héros se pose sur les visages, et ses bras écartés peuvent sortir du cadre */
    var phone = !!window.LuxDevice && LuxDevice.phone;
    var foot = (el(phone ? "show-strip" : "decks-ok").getBoundingClientRect().top - o.top) / k, top = (mid.top - o.top) / k, wide = mid.width / k * (phone ? 1.45 : 1);
    var at = ((mid.left + mid.width / 2 - o.left) / k) / W, pod = H - foot + H * 0.035;
    lay.style.setProperty("--pod", pod + "px");
    lay.style.setProperty("--hs", Math.max(0.1, Math.min((H - pod - top) / 730, wide / 900)) + "px");
    lay.style.setProperty("--spot", at * 100);
    var high = TALL.matches ? Math.min(H, foot + H * 0.06) : H;
    /* derrière un décor 3D, le monde peint ne se voit pas : on ne le peint pas */
    peint = !lay.classList.contains("decor3d");
    if (!peint) { LuxMenu.resize(); return; }
    /* le décor est flou : peint à demi-taille, il se prépare quatre fois plus vite */
    [[el("world"), 0.5], [el("world-air"), 1]].forEach(function (c) {
      c[0].width = Math.round(W * c[1]);
      c[0].height = Math.round(high * c[1]);
      c[0].style.height = high + "px";
    });
    LuxWorlds.paint(el("world"), LuxMenu.viewed.id, at);
    LuxMenu.resize();
  }

  function frame(now) {
    if (!open) { loop = 0; return; }
    loop = requestAnimationFrame(frame);
    if (document.hidden) { lastT = 0; return; }
    if (layout().classList.contains("decor3d")) peint = false;
    else { if (!peint) fit(); LuxWorlds.air(el("world-air"), lastT ? Math.min(0.05, (now - lastT) / 1000) : 0); }
    lastT = now;
    var a = LuxMenu.actor;
    if (waiting && a && a.id === LuxMenu.viewed.id) {
      waiting = false;
      el("stage-standin").hidden = true;
      if (!CALM) LuxMenu.perform();
      warm(near(1).id); warm(near(-1).id);               // les voisins seront prêts au prochain pas
    }
  }

  /* Appelé par le clavier du menu (app.js) ; vrai si la touche a servi ici. */
  function key(e) {
    if (!open) return false;
    if (e.key === "Escape") { setHomeMenu(1); return true; }
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return false;
    step(e.key === "ArrowRight" ? 1 : -1);
    return true;
  }

  function wire() {
    if (!el("show-strip") || !window.LuxMenu || !window.LuxAnim || !window.LuxWorlds) return;
    el("show-prev").addEventListener("click", function () { step(-1); });
    el("show-next").addEventListener("click", function () { step(1); });
    el("panel-champions").addEventListener("pointerover", function (e) {
      var b = e.target.closest("[data-champion]");
      if (b) warm(b.dataset.champion);
    });
    el("show-strip").addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (b) { if (b.dataset.champion) show(b.dataset.champion); else filter([]); }
    });
    ["show-tabs", "sheet-tabs"].forEach(function (id) {
      el(id).addEventListener("click", function (e) {
        var b = e.target.closest("[data-side]");
        if (b) side(b.dataset.side);
      });
    });
    el("champ-tips").addEventListener("click", function (e) {
      var b = e.target.closest("[data-pal]");
      if (b) show(b.dataset.pal);
    });
    el("champ-act").addEventListener("click", function () { LuxMenu.perform(); });
    var later = 0;
    window.addEventListener("resize", function () {
      clearTimeout(later);
      later = setTimeout(function () { fit(); if (open) center(); }, 120);
    });
    /* relief : le monde suit légèrement la souris */
    var at = null;
    if (!CALM) window.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse" || !open) return;
      if (!at) requestAnimationFrame(function () {         // une fois par image au plus
        el("world").style.setProperty("--mx", (1 - at.x / window.innerWidth * 2).toFixed(2));
        el("world").style.setProperty("--my", (1 - at.y / window.innerHeight * 2).toFixed(2));
        at = null;
      });
      at = { x: e.clientX, y: e.clientY };
    });
  }

  window.LuxShowcase = { paint: paint, face: face, enter: enter, close: close, key: key, show: show, side: side, step: step, filter: filter, strip: strip, fit: fit, get open() { return open; } };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();
})();
