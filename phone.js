/* =========================================================================
   Luxeria — LuxPhone : interface téléphone
   -------------------------------------------------------------------------
   Mis en marche par device.js quand le jeu s'ouvre sur un téléphone. Il ajoute
   ce que phone.css ne peut pas dessiner : icônes des onglets, page Réglages
   directe, menu de partie. Aucune règle ici : chaque bouton appelle la même
   fonction que sur ordinateur.
   ========================================================================= */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var ICON = {
    map: '<path d="M3 6l6-2.500 6 2.500 6-2.500v14.500L15 20.500 9 18l-6 2.500zM9 3.500V18M15 6v14.500"/>',
    home: '<path d="M4 20L15.500 8.500M14 5l5-2-2 5-1.500 1.500-3-3zM4.500 14.500L9.500 19.500M20 20L8.500 8.500M10 5L5 3l2 5"/>',
    hero: '<path d="M12 3.500l6.500 3v5c0 4.500-2.700 7.400-6.500 9-3.800-1.600-6.500-4.500-6.500-9v-5zM9 11h.01M15 11h.01M9.500 15c1.500 1.200 3.500 1.200 5 0"/>',
    gear: '<path d="M12 8.800a3.200 3.200 0 100 6.400 3.200 3.200 0 000-6.400zM12 2.800v3M12 18.200v3M2.800 12h3M18.200 12h3M5.500 5.500l2.100 2.100M16.400 16.400l2.100 2.100M5.500 18.500l2.100-2.100M16.400 7.600l2.100-2.100"/>'
  };
  function icon(n) { return '<svg class="p-ic p-only" viewBox="0 0 24 24" aria-hidden="true">' + ICON[n] + "</svg>"; }

  /* ---------- menus ---------- */

  function menus() {
    ["map", "home", "hero"].forEach(function (n, i) {
      var b = document.querySelector('.menu-dot[data-menu="' + i + '"]');
      if (b) b.insertAdjacentHTML("afterbegin", icon(n));
    });
    var gear = $("home-mode-toggle");
    gear.insertAdjacentHTML("beforeend", icon("gear"));
    /* l'engrenage ouvre directement les réglages */
    gear.addEventListener("click", function (e) {
      if (!LuxDevice.phone) return;
      e.stopImmediatePropagation();
      $("game-settings-open").click();
    }, true);
    /* le plein écran, là où le navigateur le permet, se règle avec le reste */
    if (document.fullscreenEnabled) {
      var g = document.createElement("div");
      g.className = "settings-group p-only";
      g.innerHTML = '<h3>ÉCRAN</h3><div class="settings-options"><button type="button" class="setting-option" id="phone-full">Plein écran</button></div>';
      $("settings-learn").before(g);
      $("phone-full").addEventListener("click", function () { toggleFullscreen(); });
      document.addEventListener("fullscreenchange", function () {
        var on = !!document.fullscreenElement;
        $("phone-full").classList.toggle("active", on);
        $("phone-full").textContent = on ? "Quitter le plein écran" : "Plein écran";
      });
    }
    /* bibliothèque et terrains du joueur : un en-tête avec retour, comme les autres pages */
    [["tab-library", "Champions"], ["tab-maps", "Mes créations"]].forEach(function (k) {
      $(k[0]).insertAdjacentHTML("afterbegin", '<div class="p-head p-only"><button type="button" class="p-back" aria-label="Retour à l\'accueil"></button><b>' + k[1] + "</b></div>");
      $(k[0]).querySelector(".p-back").addEventListener("click", function () { $("nav-home").click(); });
    });
    var last = document.createElement("div");
    last.className = "p-last p-only";
    $("career-body").after(last);
  }

  /* Ce qui change de place d'un appareil à l'autre (téléphone pliant). */
  function arrange() {
    var phone = LuxDevice.phone, change = $("hero-change"), stats = $("home-stats");
    change.textContent = phone ? "Changer" : "Changer de champion";
    document.querySelector(".monde-aide").textContent = phone ? "Touchez un lieu" : "Choisissez un lieu pour analyser son terrain.";
    if (phone) document.querySelector(".p-last").append(stats);
    else $("home-center").before(stats);
    /* partie : « à vous de jouer » et la consigne sur la même ligne, au-dessus des commandes */
    if (phone) $("hud-say").prepend($("hud-turn"), $("hud-hint"));
    else { $("hud-banner").prepend($("hud-turn")); $("hud-foot").prepend($("hud-hint")); }
    /* « Ajouter au deck » en bas de la page Champions, sous le pouce */
    if (phone) $("panel-champions").append($("decks-ok"));
    else $("show-strip").before($("decks-ok"));
  }

  /* Un texte plus long que sa place s'assombrit au bord du bas : on voit qu'il continue. */
  var LONG = ".dr-text, .champ-sheet";
  function fade(e) { e.classList.toggle("p-more", e.scrollHeight - e.clientHeight - e.scrollTop > 8); }
  function fades() { requestAnimationFrame(function () { document.querySelectorAll(LONG).forEach(fade); }); }
  function texts() {
    document.addEventListener("scroll", function (e) { if (e.target.matches && e.target.matches(LONG)) fade(e.target); }, { capture: true, passive: true });
    new MutationObserver(fades).observe($("draft-info"), { childList: true });
    new MutationObserver(function () { $("champ-sheet").scrollTop = 0; fades(); }).observe($("champ-name"), { childList: true });
    $("show-tabs").addEventListener("click", fades);
    addEventListener("resize", fades);
  }

  var built = false;
  function start() {
    if (!built && LuxDevice.phone) { built = true; menus(); texts(); }
    if (built) arrange();
  }

  window.LuxPhone = { start: start, icon: icon };
  start();
  document.addEventListener("luxeria:device", start);
})();
