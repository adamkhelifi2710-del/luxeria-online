/* =========================================================================
   Luxeria — LuxBanner : la bannière du joueur
   -------------------------------------------------------------------------
   Photo, cadre, fond et titre, réunis dans un seul dessin montré partout : menu,
   profil, salon en ligne et avant-match. Affichage seulement. Les listes admises
   sont dans app.js (PROFILE_*) et server/rooms.js ; ce qui se gagne vient de
   LuxStory (chapitres, histoires finies) et de guidePhotoWon() ; ce qui
   s'achète, de LuxShop (shop.js).
   ========================================================================= */
(function () {
  "use strict";

  var el = function (id) { return document.getElementById(id); };
  var story = function () { return window.LuxStory ? { ends: LuxStory.wins(), chapters: LuxStory.chapters() } : { ends: 0, chapters: 0 }; };
  var side = function (id) { return !!window.LuxStory && LuxStory.photoWon(id); };
  var free = function () { return true; };
  function sold(kind, id) { return function () { return !!window.LuxShop && LuxShop.owns(kind, id); }; }
  var SHOP = "En vente dans la boutique";

  /* Tout ce qui se choisit : nom affiché, condition, et comment le gagner. */
  var CHOICES = {
    avatar: { name: "Photo", list: {
      bleu: { name: "Cristal", won: free }, techno: { name: "Techno", won: free }, magie: { name: "Magie", won: free },
      guide: { name: "Guide", won: guidePhotoWon, how: "Termine « Apprendre à jouer »" },
      artiste: { name: "Artiste", won: function () { return side("artiste"); }, how: "Finis l'histoire avec les Artistes" },
      bestial: { name: "Bestial", won: function () { return side("bestial"); }, how: "Finis l'histoire avec les Bestiaux" },
      or: { name: "Couronne d'or", won: function () { return story().ends >= 2; }, how: "Finis l'histoire deux fois" },
      lune: { name: "Lune", won: sold("avatar", "lune"), how: SHOP },
      duel: { name: "Duel", won: sold("avatar", "duel"), how: SHOP },
      oracle: { name: "Oracle", won: sold("avatar", "oracle"), how: SHOP }
    } },
    frame: { name: "Cadre", list: {
      aucun: { name: "Pas de cadre", won: free },
      feuille: { name: "Feuilles", won: function () { return story().chapters >= 1; }, how: "Finis le chapitre 1 de l'histoire" },
      feu: { name: "Feu", won: function () { return story().chapters >= 2; }, how: "Finis le chapitre 2 de l'histoire" },
      or: { name: "Or royal", won: function () { return story().chapters >= 3; }, how: "Finis le chapitre 3 de l'histoire" },
      arene: { name: "Arène", won: sold("frame", "arene"), how: SHOP },
      vallee: { name: "Vallée", won: sold("frame", "vallee"), how: SHOP },
      glace: { name: "Glace", won: sold("frame", "glace"), how: SHOP },
      foudre: { name: "Foudre", won: sold("frame", "foudre"), how: SHOP }
    } },
    back: { name: "Fond", list: {
      cristal: { name: "Grotte de cristal", won: free }, royaume: { name: "Crépuscule royal", won: free },
      arene: { name: "Arène de nuit", won: sold("back", "arene"), how: SHOP },
      vallee: { name: "Matin de la Vallée", won: sold("back", "vallee"), how: SHOP },
      glace: { name: "Aurore de glace", won: sold("back", "glace"), how: SHOP },
      foudre: { name: "Ciel d'orage", won: sold("back", "foudre"), how: SHOP }
    } },
    title: { name: "Titre", list: {
      aucun: { name: "Pas de titre", won: free },
      merci: { name: "Merci !", won: function () { return story().ends >= 1; }, how: "Finis l'histoire une fois" },
      facile: { name: "Trop facile !", won: function () { return story().ends >= 2; }, how: "Finis l'histoire deux fois" },
      stratege: { name: "Stratège", won: sold("title", "stratege"), how: SHOP },
      sanspeur: { name: "Sans peur", won: sold("title", "sanspeur"), how: SHOP },
      legende: { name: "Légende", won: sold("title", "legende"), how: SHOP }
    } }
  };

  /* ---------------- dessins ---------------- */

  /* Pièces posées tout autour de la photo (carré de 0 à 68), tournées vers l'extérieur. */
  function around(n, out, draw) {
    var html = "", L = 68 + out * 2;
    for (var i = 0; i < n * 4; i++) {
      var s = Math.floor(i / n), k = (i % n + 0.5) / n * L - out;
      var p = [[k, -out, 0], [68 + out, k, 90], [68 - k, 68 + out, 180], [-out, 68 - k, 270]][s];
      html += draw(i, p[0], p[1], p[2], s);
    }
    return html;
  }
  function at(x, y, r, s, d, fill, more) { return '<path transform="translate(' + x.toFixed(1) + " " + y.toFixed(1) + ") rotate(" + r.toFixed(0) + ") scale(" + s.toFixed(2) + ')" d="' + d + '" fill="' + fill + '"' + (more || "") + "/>"; }

  function leaves() {
    var LEAF = "M0 1C5-2 6.500-8 0-15-6.500-8-5-2 0 1z", RIB = "M0 0-.5-12 .5-12z", G = ["#2f8f3e", "#4cb64a", "#1f6f3a", "#86d957"];
    return '<path d="M-3-3h74v74H-3z" fill="none" stroke="#5a3b1d" stroke-width="5"/><path d="M-4-4h76v76H-4z" fill="none" stroke="#8a5f30" stroke-width="1.500"/>' +
      around(6, 3, function (i, x, y, r) {
        var turn = r + (i % 2 ? 34 : -30), s = 0.78 + (i * 7 % 5) * 0.07;
        return at(x, y, turn, s, LEAF, G[i % 4]) + at(x, y, turn, s, RIB, "#d6ff9e", ' opacity=".55"');
      }) +
      [[-4, -4, -45], [72, -4, 45], [72, 72, 135], [-4, 72, 225]].map(function (c) {
        return [-42, 42, 0].map(function (a, i) { return at(c[0], c[1], c[2] + a, i === 2 ? 1.05 : 0.95, LEAF, i === 2 ? "#a4ec64" : "#3da347"); }).join("") + at(c[0], c[1], c[2], 1, RIB, "#2f8f3e", ' opacity=".6"') +
          '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="3.200" fill="#ff5b4d"/><circle cx="' + (c[0] - 1) + '" cy="' + (c[1] - 1) + '" r="1.100" fill="#ffd0c4"/>';
      }).join("");
  }

  /* Le feu monte : grandes flammes en haut, flammes couchées sur les côtés, braises en bas. */
  function fire() {
    var FL = "M-5 2C-7-4-3-7-2.500-11-.5-9 0-8 1-6 2-10 1-14 3-18 5-12 8-6 5 2z";
    var ring = function (scale, fills, cls) {
      return '<g class="' + cls + '">' + around(5, 1, function (i, x, y, r, s) {
        var tall = [1.05, 0.8, 0.5, 0.8][s] * (0.82 + (i * 5 % 4) * 0.12), lean = [0, 38, 180, -38][s] + ((i * 3) % 3 - 1) * 7;
        return at(x, y, s === 2 ? 180 : lean, tall * scale, FL, fills[i % fills.length]);
      }) + "</g>";
    };
    return ring(1.05, ["#d9280f", "#f0410f"], "bn-f1") + ring(0.8, ["#ff8a1c", "#ff7410"], "bn-f2") + ring(0.48, ["#ffe27a", "#fff3b8"], "bn-f3") +
      '<path d="M-2.500-2.500h73v73h-73z" fill="none" stroke="#3a0d06" stroke-width="5"/><path d="M-2.500-2.500h73v73h-73z" fill="none" stroke="#ff9a2e" stroke-width="1.800"/>' +
      '<g class="bn-f2" fill="#ffd36b"><path d="M-11 30l1.500 2-1.500 2-1.500-2zM80 18l1.500 2-1.500 2-1.500-2zM78 52l1.200 1.600-1.200 1.600-1.200-1.600zM-9 58l1.200 1.600-1.200 1.600-1.200-1.600z"/></g>';
  }

  function gold() {
    var corner = '<path d="M-9 14C-15 4-13-13 6-12L15-9C8-8 4-7 3-3-5-5-7 0-6 6L-3 14z" fill="url(#bn-g-or)" stroke="#6b3d08" stroke-width="1"/>' +
      '<path d="M-12-12C-16-8-16-3-12-1-9 0-7-3-9-5M-12-12C-8-16-3-16-1-12 0-9-3-7-5-9" fill="none" stroke="#fff0b4" stroke-width="1.700" stroke-linecap="round"/><path d="M-9.500-9.500l4-1.500 1.500-4 1.500 4 4 1.500-4 1.500L-4-4l-1.500-4z" fill="#fff6cf"/>';
    var studs = around(5, 3, function (i, x, y) { return i % 5 === 2 || i % 5 === 0 || i % 5 === 4 ? "" : '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="1.900" fill="#fff0b4" stroke="#7a470b" stroke-width=".7"/>'; });
    return '<path d="M-7-7h82v82H-7zM1 1v66h66V1z" fill="url(#bn-g-or)" fill-rule="evenodd" stroke="#5f3506" stroke-width="1.200"/><path d="M-4.500-4.500h77v77h-77z" fill="none" stroke="#fff2bd" stroke-width="1"/><path d="M0 0h68v68H0z" fill="none" stroke="#7a470b" stroke-width="1.600"/>' + studs +
      ["", "rotate(90 34 34)", "rotate(180 34 34)", "rotate(270 34 34)"].map(function (t) { return '<g transform="' + t + '">' + corner + "</g>"; }).join("") +
      /* couronne en haut, gemme en bas */
      '<path d="M21-4l-4-11 8 4.500L34-19l9 8.500 8-4.500-4 11z" fill="url(#bn-g-or)" stroke="#5f3506" stroke-width="1.100"/><path d="M34-13.500l3.800 4.500L34-4.500 30.200-9z" fill="#64e1ee" stroke="#fff" stroke-width=".7"/><circle cx="17" cy="-15" r="1.700" fill="#fff0b4"/><circle cx="51" cy="-15" r="1.700" fill="#fff0b4"/>' +
      '<path d="M22 72h24l-5 7-7 4-7-4z" fill="url(#bn-g-or)" stroke="#5f3506" stroke-width="1"/><path d="M34 71l5 4.500-5 5.500-5-5.500z" fill="#9b55ff" stroke="#fff" stroke-width=".7"/><path class="bn-shine" d="M-7 24L24-7h9L-7 33z" fill="#fff" opacity=".45"/>';
  }

  /* ---- cadres de la boutique ---- */

  function ice() {
    var shard = function (x, y, r, s, i) {
      return at(x, y, r, s, "M-4 3L-4.600-6 0-16 4.600-6 4 3z", ["#8fdcf5", "#b9ecfb", "#6cc6ea"][i % 3]) + at(x, y, r, s, "M0 3V-16L4.600-6 4 3z", "#3f9fcf", ' opacity=".55"') + at(x, y, r, s, "M-2.600-6L0-13V-4z", "#fff", ' opacity=".8"');
    };
    /* en bas, des glaçons ; ailleurs, des cristaux qui poussent */
    return around(6, 2, function (i, x, y, r, s) { return shard(x, y, r + (s === 2 ? 0 : (i % 3 - 1) * 16), (s === 2 ? 0.62 : 0.55) + (i * 5 % 4) * (s === 2 ? 0.14 : 0.1), i); }) +
      '<path d="M-3-3h74v74H-3z" fill="none" stroke="#1c6d97" stroke-width="6"/><path d="M-3-3h74v74H-3z" fill="none" stroke="#c9f3ff" stroke-width="3"/><path d="M0 0h68v68H0z" fill="none" stroke="#fff" stroke-width="1" opacity=".8"/>' +
      [[-3, -3, -45], [71, -3, 45], [71, 71, 135], [-3, 71, 225]].map(function (c, i) { return shard(c[0], c[1], c[2] - 28, 0.75, i) + shard(c[0], c[1], c[2] + 28, 0.75, i + 1) + shard(c[0], c[1], c[2], 1.05, i + 2); }).join("") +
      '<g fill="#fff"><path class="bn-star" d="M-11 20l1.300 3.700L-6 25l-3.700 1.300L-11 30l-1.300-3.700L-16 25l3.700-1.300z"/><path class="bn-star late" d="M79 40l1.300 3.700L84 45l-3.700 1.300L79 50l-1.300-3.700L74 45l3.700-1.300z"/></g>';
  }

  function thunder() {
    var side = "M-6-5L8-8 6-3 22-7 20-2 38-7 35-2 52-7 50-3 74-6", turns = ["", "rotate(90 34 34)", "rotate(180 34 34)", "rotate(270 34 34)"];
    var all = function (color, width, cls, more) { return '<g class="' + cls + '" fill="none" stroke="' + color + '" stroke-width="' + width + '" stroke-linejoin="round"' + (more || "") + ">" + turns.map(function (t) { return '<path d="' + side + '"' + (t ? ' transform="' + t + '"' : "") + "/>"; }).join("") + "</g>"; };
    return '<path d="M-5-5h78v78H-5z" fill="none" stroke="#1a1650" stroke-width="9"/><path d="M-9-9h86v86H-9zM0 0h68v68H0z" fill="none" stroke="#5a4fd0" stroke-width="1.200"/>' +
      all("#6f8bff", 4.5, "bn-flash") + all("#fff3a8", 1.8, "bn-bolt") +
      [[-7, -7, -38], [75, -7, 38], [75, 75, 142], [-7, 75, 218]].map(function (c) { return at(c[0], c[1], c[2], 1.05, "M2-15L-6 1H-1L-3 12 6-4H1z", "#ffd83d", ' stroke="#6b3d08" stroke-width=".8"') + at(c[0], c[1], c[2], 1.05, "M2-15L-6 1H-3.500z", "#fff8d0"); }).join("");
  }

  function coliseum() {
    var stones = around(4, 4, function (i, x, y, r) { return at(x, y, r, 1, "M-9.200-4.500L-8-6H8L9.200-4.500V5H-9.200z", ["#8f84a8", "#a79cbd", "#7d7296"][i % 3], ' stroke="#2c2340" stroke-width="1"') + at(x, y, r, 1, "M-8-5H8L7-3H-7z", "#d6cde6", ' opacity=".7"'); });
    var spear = [[-4, -4, -45], [72, -4, 45], [72, 72, 135], [-4, 72, 225]].map(function (c) {
      return at(c[0], c[1], c[2], 1, "M-2 6V-5L-5-7 0-19 5-7 2-5V6z", "#c9853a", ' stroke="#4a2410" stroke-width="1"') + at(c[0], c[1], c[2], 1, "M0-17V4H1.400V-5.500L4-7.200z", "#ffd79a") + '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="4.400" fill="#c9853a" stroke="#4a2410" stroke-width="1"/><circle cx="' + c[0] + '" cy="' + c[1] + '" r="1.900" fill="#c07aff"/>';
    }).join("");
    return stones + '<path d="M0 0h68v68H0z" fill="none" stroke="#c9853a" stroke-width="2"/>' + spear +
      '<path d="M22-13h24v9c0 8-6 12-12 15-6-3-12-7-12-15z" fill="#7a2fc0" stroke="#4a2410" stroke-width="1.200"/><path d="M22-13h24v9c0 8-6 12-12 15-6-3-12-7-12-15z" fill="none" stroke="#f0bf62" stroke-width="2.200"/><path d="M34-9l4 6.500L34 5l-4-7.500z" fill="#e9c8ff"/><path d="M34-9l4 6.500L34 5z" fill="#b56dff"/>';
  }

  function meadow() {
    var ear = "M0 3C-4 0-3.500-5 0-9 3.500-5 4 0 0 3z";
    var flower = function (x, y, s, petal, heart) {
      var html = "";
      for (var i = 0; i < 6; i++) html += at(x, y, i * 60, s, "M0 0C-4-3-3.600-9 0-10 3.600-9 4-3 0 0z", petal);
      return html + '<circle cx="' + x + '" cy="' + y + '" r="' + 2.8 * s + '" fill="' + heart + '"/>';
    };
    return '<path d="M-3-3h74v74H-3z" fill="none" stroke="#6b7d1f" stroke-width="4"/><path d="M-3-3h74v74H-3z" fill="none" stroke="#b9c94a" stroke-width="1.400"/>' +
      around(9, 3, function (i, x, y, r) { return at(x, y, r + 62, 0.82, ear, ["#f0bf43", "#ffdc78", "#d9982a"][i % 3], ' stroke="#8a5a14" stroke-width=".6"') + at(x, y, r + 118, 0.62, ear, "#7fa52e"); }) +
      flower(-4, -4, 1.15, "#fff", "#ffc93c") + flower(72, 72, 1.15, "#fff", "#ffc93c") + flower(72, -4, 1.1, "#ff7f8f", "#ffe9a6") + flower(-4, 72, 1.1, "#7fb6ff", "#fff3c4") +
      flower(9, -6, 0.62, "#ffb04a", "#7a3b0a") + flower(59, 74, 0.62, "#ffb04a", "#7a3b0a") + flower(-6, 58, 0.58, "#ff9fd0", "#fff") + flower(74, 10, 0.58, "#b99cff", "#fff");
  }

  /* ---- fonds de la boutique : le côté gauche reste calme, le nom y est écrit ---- */

  function nightArena() {
    var arches = "", x, i;
    for (i = 0; i < 9; i++) { x = 176 + i * 25; arches += '<path d="M' + x + " 78V58c0-9 15-9 15 0v20zM" + (x + 2) + " 44V34c0-7 11-7 11 0v10z\"/>"; }
    return '<path d="M0 0h400v104H0z" fill="url(#bn-g-arene)"/><path d="M334 6a12 12 0 109 17 14 14 0 01-9-17z" fill="#f6e6ff"/>' +
      '<g fill="#fff"><path class="bn-star" d="M210 9l1 3 3 1-3 1-1 3-1-3-3-1 3-1z"/><path class="bn-star late" d="M276 7l1 3 3 1-3 1-1 3-1-3-3-1 3-1z"/><circle cx="246" cy="12" r="1"/><circle cx="366" cy="12" r="1.100"/><circle cx="160" cy="16" r="1"/></g>' +
      '<path d="M150 104V40l12-4V28h216l10 7V22h12v82z" fill="#4b2f74"/><path d="M162 28h216v5H162zM150 48h250v4H150z" fill="#8a63b8"/><g fill="#1c0f38">' + arches + "</g>" +
      '<g fill="#ffb54a" opacity=".9"><path d="M205 78V66c0-5 9-5 9 0v12zM280 78V66c0-5 9-5 9 0v12zM355 78V66c0-5 9-5 9 0v12z"/></g>' +
      '<g fill="#c0348a"><path d="M194 30h12v22l-6-5-6 5zM294 30h12v22l-6-5-6 5z"/></g><g fill="#f0bf62"><path d="M200 34l3 4-3 4-3-4zM300 34l3 4-3 4-3-4z"/></g>' +
      '<path d="M0 104V88l90-6 120-4h190v26z" fill="#2a1749"/><path d="M150 84h250v3H150z" fill="#c9853a" opacity=".7"/>';
  }

  function morning() {
    var blooms = "", i;
    for (i = 0; i < 16; i++) blooms += '<circle cx="' + (150 + i * 16 + i * 7 % 9) + '" cy="' + (90 + i * 5 % 11) + '" r="' + (1.6 + i % 3 * 0.5) + '" fill="' + ["#fff", "#ff8fa0", "#ffd24a", "#b9a0ff"][i % 4] + '"/>';
    return '<path d="M0 0h400v104H0z" fill="url(#bn-g-matin)"/><circle cx="262" cy="42" r="40" fill="#fff6c9" opacity=".4"/><circle cx="262" cy="42" r="19" fill="#fffbe2"/>' +
      '<g fill="#fff" opacity=".8"><path d="M176 24c4-8 16-8 19-1 7-3 13 1 13 6h-40c0-4 4-6 8-5zM318 16c3-6 12-6 15-1 6-2 11 1 11 5h-34c0-3 4-5 8-4z"/></g>' +
      '<path d="M120 104l60-46 44 24 50-34 52 30 40-22 34 20v28z" fill="#6fb8a0"/><path d="M0 104V82c60-14 120-10 180-2s150-18 220-10v34z" fill="#58a04a"/><path d="M0 104V94c80-10 160 2 230-4s120-10 170-6v20z" fill="#3c8238"/>' +
      '<path d="M337 78l4-34h12l4 34z" fill="#fff4dc"/><path d="M347 44h6l4 34h-10z" fill="#e2c69a"/><path d="M339 45l8-10 8 10z" fill="#c8473c"/><path d="M344 78v-9c0-4 6-4 6 0v9z" fill="#7a4a20"/>' +
      '<g fill="#fffdf4" stroke="#8a5a24" stroke-width=".8"><path d="M346 43L328 30l4-5 15 16zM348 43l13-18 5 4-16 15zM348 45l18 13-4 5-15-16zM346 45l-13 18-5-4 16-15z"/></g><circle cx="347" cy="44" r="2.200" fill="#8a5a24"/>' +
      '<g fill="#2f6b3a"><path d="M222 82l7-20 7 20zM236 84l5-14 5 14zM294 78l6-17 6 17z"/></g>' + blooms;
  }

  function aurora() {
    return '<path d="M0 0h400v104H0z" fill="url(#bn-g-polaire)"/>' +
      '<g class="bn-flash" fill="none" stroke-linecap="round"><path d="M130 44c40-34 70 14 120-12s90-20 150 2" stroke="#5dffc0" stroke-width="13" opacity=".3"/><path d="M130 44c40-34 70 14 120-12s90-20 150 2" stroke="#b8ffe4" stroke-width="3" opacity=".75"/></g><path d="M170 28c40-20 80 18 120-4s70-16 110-8" fill="none" stroke="#a98bff" stroke-width="10" opacity=".35" stroke-linecap="round"/>' +
      '<g fill="#fff"><circle cx="190" cy="10" r="1"/><circle cx="236" cy="8" r="1.200"/><circle cx="300" cy="9" r="1"/><circle cx="352" cy="12" r="1.200"/><circle cx="150" cy="18" r=".9"/></g>' +
      '<path d="M160 104l44-46 26 24 36-42 34 38 28-26 34 32 20-16 18 14v22z" fill="#2f78a8"/><path d="M204 58l26 24-16 2-8-8-12 9zM266 40l34 38-20-4-10-10-16 12zM328 52l34 32-22-4-8-8-14 6z" fill="#eafaff"/>' +
      '<path d="M0 104V90l70-4 90 6 90-8 80 6 70-6v20z" fill="#dff5ff"/><path d="M0 104v-6l120-4 130 5 150-7v12z" fill="#a8dcf2"/>' +
      '<path d="M352 92l7-26 7 26zM364 94l5-18 6 18zM224 92l5-17 5 17z" fill="#8fe2fb"/><path d="M359 66l7 26h-7zM369 76l6 18h-6zM229 75l5 17h-5z" fill="#3f9fcf"/>';
  }

  function storm() {
    return '<path d="M0 0h400v104H0z" fill="url(#bn-g-orage)"/><ellipse cx="300" cy="46" rx="90" ry="50" fill="#8f9bff" opacity=".22"/>' +
      '<path d="M120 0h280v22c-10 10-26 9-34 2-8 12-30 12-38 2-10 12-34 11-42 0-10 10-30 9-38-1-10 9-28 8-34-1-12 7-28 5-34-3-14 8-46 6-60-21z" fill="#2b2f66"/><path d="M180 0h220v10c-12 8-24 6-32 0-10 9-28 8-36 0-10 9-30 8-38 0-12 8-28 7-36 0-10 7-26 6-34 0-14 6-32 4-44-10z" fill="#474d94"/>' +
      '<path d="M308 20L288 54h13l-12 36 32-44h-14l16-26z" fill="#ffe45c"/><path d="M308 20L288 54h6l19-34z" fill="#fffbe0"/><path class="bn-star late" d="M232 22l-9 18h7l-8 22 20-28h-8l8-12zM372 20l-8 16h6l-6 18 17-24h-7l7-10z" fill="#b9c2ff"/>' +
      '<g stroke="#aab4ff" stroke-width="1" opacity=".45"><path d="M170 30l-6 16M196 40l-6 16M214 62l-6 16M254 42l-6 16M268 66l-6 16M336 50l-6 16M350 70l-6 16M390 44l-6 16M240 76l-4 12"/></g>' +
      '<path d="M0 104V86l100-4 60 6 50-16 40 12 40-10 50 12 60-14v32z" fill="#14163c"/><path d="M0 104V96l140-4 120 4 140-6v14z" fill="#0a0b24"/>';
  }

  function crystals() {
    /* un cristal : deux faces, une lumière, une ombre */
    var one = function (x, y, w, h, r, a, b, c) {
      return '<g transform="translate(' + x + " " + y + ") rotate(" + r + ')"><path d="M0 0L' + -w + " " + -h * 0.18 + " " + -w * 0.8 + " " + -h * 0.78 + " 0 " + -h + 'z" fill="' + a + '"/><path d="M0 0L' + w + " " + -h * 0.22 + " " + w * 0.75 + " " + -h * 0.74 + " 0 " + -h + 'z" fill="' + b + '"/><path d="M0 ' + -h + "L" + -w * 0.8 + " " + -h * 0.78 + " " + -w * 0.1 + " " + -h * 0.66 + " " + w * 0.75 + " " + -h * 0.74 + 'z" fill="' + c + '"/></g>';
    };
    return '<path d="M0 0h400v104H0z" fill="url(#bn-g-nuit)"/><path d="M0 0h400v104H0z" fill="url(#bn-g-lueur)"/>' +
      '<g fill="#8df2ff" opacity=".1"><path d="M250 0h34l-70 104h-40zM310 0h16l-60 104h-20zM372 0h28v20l-52 84h-34z"/></g>' +
      '<g opacity=".55">' + one(262, 112, 11, 62, -14, "#1c6d97", "#14547a", "#3fa9cf") + one(388, 110, 16, 96, 10, "#1f7aa6", "#165b83", "#4dbbe0") + one(236, 110, 8, 38, 12, "#1a6289", "#124c70", "#378fb5") + "</g>" +
      one(306, 116, 15, 92, -9, "#36b9da", "#1b84b1", "#a5f4ff") + one(338, 118, 20, 118, 5, "#64e1ee", "#2597c4", "#e2fdff") + one(368, 116, 13, 74, 17, "#3cc3e0", "#1a7dab", "#b5f7ff") + one(284, 114, 9, 46, -24, "#2ca3c9", "#166c98", "#8cebfa") + one(320, 112, 9, 44, 20, "#a076ff", "#6c3fd1", "#dccbff") +
      '<path d="M0 104V92l40-6 46 9 60-7 52 8 70-5 62 4 70-6v15z" fill="#0a2b45"/>' +
      '<g fill="#fff"><path class="bn-star" d="M338 6l1.800 5.200L345 13l-5.200 1.800L338 20l-1.800-5.200L331 13l5.200-1.800z"/><path class="bn-star late" d="M298 26l1.200 3.800L303 31l-3.800 1.200L298 36l-1.200-3.800L293 31l3.800-1.200z"/><path class="bn-star" d="M378 40l1.200 3.800L383 45l-3.800 1.200L378 50l-1.200-3.800L373 45l3.800-1.200z"/><path d="M226 22l2 2-2 2-2-2zM206 58l1.500 1.500L206 61l-1.500-1.500zM256 44l1.500 1.500-1.500 1.500-1.500-1.500z" opacity=".7"/></g>';
  }

  function kingdom() {
    return '<path d="M0 0h400v104H0z" fill="url(#bn-g-soir)"/><circle cx="318" cy="62" r="60" fill="#ffd27a" opacity=".22"/><circle cx="318" cy="62" r="38" fill="#ffdf94" opacity=".4"/><circle cx="318" cy="62" r="24" fill="#fff1c4"/>' +
      '<g fill="#fff" opacity=".85"><path d="M196 14l1 3 3 1-3 1-1 3-1-3-3-1 3-1zM236 30l1 2.500 2.500 1-2.500 1-1 2.500-1-2.500-2.500-1 2.500-1zM160 34l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/><circle cx="216" cy="10" r=".9"/><circle cx="252" cy="14" r="1"/><circle cx="180" cy="48" r=".8"/></g>' +
      '<g fill="#ffb46b" opacity=".45"><path d="M210 44h52l10 4h-74zM352 26h44l4 4h-60zM336 34h30l6 3h-44z"/></g>' +
      '<path d="M140 104l44-42 24 20 30-34 34 36 30-22 36 26 34-30 28 24v22z" fill="#8a3f7d"/><path d="M184 62l24 20-34 4zM238 48l34 36-44-6z" fill="#b5607f" opacity=".7"/>' +
      /* le château, à contre-jour */
      '<g fill="#3a1650"><path d="M288 104V66h5v-4h4v4h4v-4h4v4h5V50h3v-4h3v4h3v-4h3v4h4v-4h3v4h3v18h5v-4h4v4h4v-4h4v4h5v36z"/><path d="M286 67l10-20 10 20zM310 51l12-27 12 27zM342 69l11-22 11 22z" fill="#5b1f6e"/><path d="M322 24V13l12 4-12 4z" fill="#ffd36b"/><path d="M296 47v-8l8 3-8 3z" fill="#ffd36b"/></g>' +
      '<g fill="#ffe08a"><path d="M320 60h4v8h-4zM294 78h3v6h-3zM352 80h3v6h-3zM316 104V90c0-7 12-7 12 0v14z"/></g>' +
      '<path d="M0 104V84l52 8 60-10 70 14 66-8 80 9 72-9v16z" fill="#210c3a"/>' +
      '<g fill="#210c3a"><path d="M372 92l6-20 6 20zM386 94l5-16 5 16zM264 95l5-15 5 15zM276 96l4-11 4 11z"/></g>';
  }

  function stop(at, color, alpha) { return '<stop offset="' + at + '" stop-color="' + color + '"' + (alpha === undefined ? "" : ' stop-opacity="' + alpha + '"') + "/>"; }
  function sky(id, top, middle, low) { return '<linearGradient id="bn-g-' + id + '" x1="0" y1="0" x2=".25" y2="1">' + stop(0, top) + stop(0.55, middle) + stop(1, low) + "</linearGradient>"; }
  function symbol(id, box, art) { return '<symbol id="' + id + '" viewBox="' + box + '" preserveAspectRatio="xMaxYMid slice">' + art + "</symbol>"; }
  var FRAME_BOX = "-20 -20 108 108";
  document.body.insertAdjacentHTML("beforeend", '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' +
    '<linearGradient id="bn-g-or" x1="0" y1="0" x2="1" y2="1">' + stop(0, "#fff0b0") + stop(0.3, "#e9ac35") + stop(0.55, "#ffe28c") + stop(0.8, "#b87414") + stop(1, "#f6cc62") + "</linearGradient>" +
    '<linearGradient id="bn-g-nuit" x1="0" y1="0" x2="1" y2=".3">' + stop(0, "#0a2c48") + stop(0.55, "#12517a") + stop(1, "#1c86b4") + "</linearGradient>" +
    '<radialGradient id="bn-g-lueur" cx=".84" cy=".6" r=".5">' + stop(0, "#7df3ff", 0.75) + stop(1, "#7df3ff", 0) + "</radialGradient>" +
    '<linearGradient id="bn-g-soir" x1="0" y1="0" x2="1" y2=".25">' + stop(0, "#22104d") + stop(0.45, "#5c2380") + stop(0.75, "#c04f78") + stop(1, "#f59a4c") + "</linearGradient>" +
    sky("arene", "#1a0d3c", "#45207c", "#8f3f9c") + sky("matin", "#1f6f9c", "#6fc0d8", "#ffe2a0") + sky("polaire", "#06142e", "#0d3a66", "#2f86a8") + sky("orage", "#0d0f2c", "#282c68", "#5a5fb0") + "</defs>" +
    symbol("bn-back-cristal", "0 0 400 104", crystals()) + symbol("bn-back-royaume", "0 0 400 104", kingdom()) +
    symbol("bn-back-arene", "0 0 400 104", nightArena()) + symbol("bn-back-vallee", "0 0 400 104", morning()) + symbol("bn-back-glace", "0 0 400 104", aurora()) + symbol("bn-back-foudre", "0 0 400 104", storm()) +
    symbol("bn-frame-arene", FRAME_BOX, coliseum()) + symbol("bn-frame-vallee", FRAME_BOX, meadow()) + symbol("bn-frame-glace", FRAME_BOX, ice()) + symbol("bn-frame-foudre", FRAME_BOX, thunder()) +
    symbol("bn-frame-feuille", FRAME_BOX, leaves()) + symbol("bn-frame-feu", FRAME_BOX, fire()) + symbol("bn-frame-or", FRAME_BOX, gold()) + "</svg>");

  /* ---------------- bannière ---------------- */

  function use(id, box) { return '<svg viewBox="' + box + '" aria-hidden="true"><use href="#' + id + '"/></svg>'; }
  function known(kind, id) { return CHOICES[kind].list[id] ? id : Object.keys(CHOICES[kind].list)[0]; }

  /* Photo et cadre ; un ordinateur ou un invité montre son numéro ou sa lettre. */
  function photo(look) {
    var frame = known("frame", look.frame);
    return '<span class="bn-pic">' + (look.avatar ? use("avatar-" + known("avatar", look.avatar), "0 0 68 68") : "<b>" + (look.bot && (look.number || !look.of) ? look.number || "?" : esc(look.name.charAt(0))) + "</b>") +
      (look.avatar && frame !== "aucun" ? '<span class="bn-frame">' + use("bn-frame-" + frame, "0 0 108 108") + "</span>" : "") + "</span>";
  }
  /* look : { name, avatar, frame, back, title } ; note : ligne libre à la place du titre. Le pseudo vient d'un autre joueur : toujours esc(). */
  function banner(look, note) {
    var title = look.avatar ? known("title", look.title) : "aucun", line = title === "aucun" ? "" : CHOICES.title.list[title].name;
    return '<span class="bn' + (look.avatar ? "" : " plain") + '">' + (look.avatar ? '<svg class="bn-back" viewBox="0 0 400 104" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><use href="#bn-back-' + known("back", look.back) + '"/></svg>' : "") + photo(look) +
      '<span class="bn-txt"><b class="bn-name' + (look.name.length > 9 ? " long" : "") + '">' + esc(look.name) + "</b>" + (line ? '<i class="bn-title">' + esc(line) + "</i>" : "") + (note ? '<small class="bn-note">' + esc(note) + "</small>" : "") + "</span></span>";
  }

  /* ---------------- menu et fenêtre « Mon profil » ---------------- */

  var dialog = el("profile-dialog"), form = el("profile-form"), view = el("career"), draft = null, tab = "avatar";

  function refresh() {
    var own = playerLook();
    el("home-profile").innerHTML = banner(own);
    el("home-profile").setAttribute("aria-label", "Mon profil : " + own.name);
    el("profile-banner").innerHTML = banner(own);
  }

  function edit(on) {
    form.hidden = !on;
    view.hidden = on;
    dialog.setAttribute("aria-labelledby", on ? "banner-title" : "profile-title");
    dialog.scrollTop = 0;
    if (!on) { renderCareer(); refresh(); return; }
    draft = playerLook();
    el("profile-pseudo").value = draft.name;
    tab = "avatar";
    renderEdit();
  }

  function preview() { el("banner-preview").innerHTML = banner(Object.assign({}, draft, { name: el("profile-pseudo").value.trim() || "Pseudo" })); }

  function tile(kind, id) {
    var c = CHOICES[kind].list[id], won = c.won(), on = draft[kind] === id, art =
      kind === "avatar" ? photo({ avatar: id, frame: "aucun" }) :
      kind === "frame" ? photo({ avatar: draft.avatar, frame: id }) :
      kind === "back" ? '<svg class="bn-back" viewBox="0 0 400 104" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><use href="#bn-back-' + id + '"/></svg>' : "";
    return '<button type="button" role="radio" class="bn-tile' + (won ? "" : " locked") + '" data-pick="' + id + '" aria-checked="' + on + '"' + (won ? "" : ' aria-disabled="true"') + ">" + (art ? '<span class="bn-art">' + art + "</span>" : "") +
      "<b>" + esc(c.name) + "</b>" + (won ? "" : "<small>" + esc(c.how) + "</small>") + "</button>";
  }

  function renderEdit() {
    preview();
    el("banner-tabs").innerHTML = Object.keys(CHOICES).map(function (k) { return '<button type="button" role="tab" id="banner-tab-' + k + '" data-tab-of="' + k + '" aria-selected="' + (k === tab) + '" aria-controls="banner-choices">' + CHOICES[k].name + "</button>"; }).join("");
    var box = el("banner-choices");
    box.dataset.kind = tab;
    box.setAttribute("aria-labelledby", "banner-tab-" + tab);
    box.innerHTML = '<div role="radiogroup" aria-label="' + CHOICES[tab].name + '">' + Object.keys(CHOICES[tab].list).map(function (id) { return tile(tab, id); }).join("") + "</div>";
  }

  el("home-profile").addEventListener("click", function () { edit(false); dialog.showModal(); });
  el("profile-edit").addEventListener("click", function () { edit(true); el("banner-tab-avatar").focus(); });
  el("career-close").addEventListener("click", function () { dialog.close(); });
  el("profile-cancel").addEventListener("click", function () { edit(false); el("profile-edit").focus(); });
  el("profile-pseudo").addEventListener("input", preview);
  form.addEventListener("click", function (e) {
    var t = e.target.closest("[data-tab-of]"), p = e.target.closest("[data-pick]");
    if (t) { tab = t.dataset.tabOf; renderEdit(); el("banner-tab-" + tab).focus(); }
    else if (p && !p.classList.contains("locked")) {
      draft[tab] = p.dataset.pick;
      renderEdit();
      el("banner-choices").querySelector('[data-pick="' + draft[tab] + '"]').focus();
    }
  });
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    draft.name = el("profile-pseudo").value;
    if (window.LuxStory) LuxStory.setTitle(draft.title);
    saveProfile(draft);
    edit(false);
    el("profile-edit").focus();
  });
  /* Les raccourcis de la partie (Espace, U, F…) ne doivent pas réagir ici. */
  dialog.addEventListener("keydown", function (e) { e.stopPropagation(); });

  window.LuxBanner = { html: banner, photo: photo, refresh: refresh, choices: CHOICES };
  refresh();
})();
