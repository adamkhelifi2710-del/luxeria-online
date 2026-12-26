/* =========================================================================
   Luxeria — LuxDevice : sur quel appareil le jeu est-il ouvert ?
   -------------------------------------------------------------------------
   Chargé dans <head>, avant tout affichage. Il pose data-device sur <html>
   ("phone", "tablet" ou "pc") et la classe « phone » sur un téléphone, que
   suivent phone.css et phone.js. Rien à régler, rien à choisir : l'ordinateur
   et la tablette gardent l'interface d'origine.
   ========================================================================= */
(function () {
  "use strict";

  var root = document.documentElement;

  function says(q) { return !!window.matchMedia && matchMedia(q).matches; }

  function detect() {
    var ua = navigator.userAgent || "", hint = navigator.userAgentData;
    var small = Math.min(screen.width, screen.height), large = Math.max(screen.width, screen.height);
    /* doigt comme pointeur principal ; l'iPad se présente comme un Mac */
    var touch = says("(pointer: coarse)") || navigator.maxTouchPoints > 1 && !says("(any-pointer: fine)");
    var mobile = /iPhone|iPod|Android.+Mobile|Windows Phone/i.test(ua) || !!(hint && hint.mobile);
    if (!touch && !mobile) return "pc";
    /* un téléphone pliant ouvert a la place d'une tablette */
    if (small >= 600) return "tablet";
    /* « Version pour ordinateur » demandée dans le navigateur : on la respecte */
    if (document.readyState !== "loading" && window.innerWidth > large * 1.12) return "pc";
    return "phone";
  }

  var LuxDevice = {
    kind: "", phone: false, touch: false,
    /* vertical : téléphone tenu debout */
    get upright() { return window.innerHeight >= window.innerWidth; },
    update: function () {
      var kind = detect();
      if (kind === LuxDevice.kind) return;
      LuxDevice.kind = kind;
      LuxDevice.phone = kind === "phone";
      LuxDevice.touch = kind !== "pc";
      root.setAttribute("data-device", kind);
      root.classList.toggle("phone", LuxDevice.phone);
      document.dispatchEvent(new CustomEvent("luxeria:device", { detail: kind }));
    }
  };
  window.LuxDevice = LuxDevice;
  LuxDevice.update();
  /* pliage, changement d'écran, version pour ordinateur */
  document.addEventListener("DOMContentLoaded", LuxDevice.update);
  window.addEventListener("resize", LuxDevice.update);
})();
