/* =========================================================================
   Luxeria — champions du menu : le préféré à l'accueil, le catalogue 3D
   -------------------------------------------------------------------------
   Purement visuel. Un seul rendu 3D, en plein écran derrière l'interface : à l'accueil
   le champion préféré sur le podium du Sanctuaire ; dans
   Champions, le champion du carrousel dans un lieu du jeu qui lui ressemble ; pendant
   la draft, sur le terrain du match (world3d.js, tools/mondes).
   Glisser le fait tourner, cliquer l'anime. Appareil trop lent ou monde indisponible :
   l'image peinte (menu-bg.webp, worlds.js) reprend sa place derrière le même héros.
   ========================================================================= */
(function () {
  "use strict";

  var KEY = "luxeriaMenuHero", DEFAULT = "braut", SKIN_KEY = "luxeriaMenuSkin";
  /* Couleurs proposées par le bouton du menu Champions, dans l'ordre des appuis. */
  var COLORS = ["", "or", "magenta"], COLOR_NAMES = { "": "origine", or: "or", magenta: "magenta", glace: "glace", jade: "jade", braise: "braise", ombre: "ombre" };
  /* Taille du cadre en pixels de menu-bg.webp : mêmes valeurs dans menu.css.
     TILT : plongée de la caméra, presque nulle dans un monde, celle du podium peint sinon. */
  var FRAME_H = 900, FEET = 90, PX = 372, FOV = 18, TILT = 0.032, TILT_PLAT = 0.185;
  var CALM = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var THREE = null, loader = null, renderer = null, post = null, scene, camera, rig, key, rim, hemi, spin, rune, runeMat, beam, beamMat, dust, dustMat;
  var models = {}, actor = null, shown = "", failed = false;
  var fav = { id: DEFAULT, skin: "" }, view = null;      // { id, skin } : préféré, consulté
  var spot = null;                                       // podium affiché : centre, pieds, hauteur
  var early = null;                                      // { id, data } : préféré demandé avant le moteur 3D
  var slow = 0, seen = 0, steady = 0, firstT = 0, born = performance.now(), ready = false;
  var yaw = 0, yawT = 0, pop = 1, burst = 0, lean = 0, lookT = 0, lastT = 0, drag = null, glisse = 0;

  function el(id) { return document.getElementById(id); }

  /* Le même rendu sert aussi à la draft (draft.js) quand elle est ouverte. */
  function drafted() { return window.LuxDraft && window.LuxDraft.shown; }
  function stage() { return el(drafted() ? "draft-stage" : "menu-stage"); }

  /* ---------------- décors ----------------
     [monde, cap en degrés, lumière d'accent]. Le héros se tient au bord du plateau, dans la
     direction du cap ; la caméra regarde vers le large. */
  var ACCUEIL = ["sanctuaire", 0, 0x5fd8ff];
  var LIEUX = {
    abyss: ["arene", 30, 0x8f9bff], ad: ["vallee", 30, 0xffd27a], braut: ["arene", 150, 0xff8a4a], cazou: ["foret", 210, 0xb07aff], jay: ["foret", 120, 0x8dff7a], koga: ["foret", 240, 0x6affd8], prince: ["arene", 0, 0xc06bff], scrab: ["vallee", 300, 0x8fe3ff], vini: ["royaume", 330, 0xff9fc8], xixz: ["royaume", 270, 0xc8a8ff],
    ark: ["royaume", 60, 0xffc05a], betta: ["vallee", 90, 0x5fe0d0], calix: ["foret", 210, 0xc06bff], dicrum: ["foret", 330, 0xa8d070], fakie: ["arene", 210, 0xb06bff], guard: ["royaume", 210, 0xff8a6a], ranium: ["foret", 60, 0xe8d05a], rapido: ["vallee", 0, 0x9fd8ff], se7en: ["arene", 330, 0xffc83a], moms: ["vallee", 120, 0xffa88a]
  };
  var TERRAINS = { vallee: ["vallee", 30, 0xffe2a0], royaume: ["royaume", 60, 0xffc87a], foret: ["foret", 120, 0x8affd0], arene: ["arene", 90, 0xc07aff] };

  var decor = null, vus = {}, plat = false, voile = { v: 0, sens: 0, t0: 0, apres: null }, NUIT = { x: 0.004, y: 0.018, z: 0.045 }, cadre = null;      // monde affiché, mondes prêts, image peinte
  function voulu() {
    if (drafted()) return TERRAINS[LuxBoard.nameOf(state.mapName)] || TERRAINS.vallee;
    return onChamps() ? LIEUX[view.id] || LIEUX.abyss : ACCUEIL;
  }
  /* Image presque arrêtée, même au plus léger : on revient à l'image peinte, et l'on retente le
     monde au retour d'une partie (deux fois au plus). */
  var gauche = false, essais = 0;
  function aPlat() { plat = true; if (decor) scene.remove(decor.monde.group); decor = null; layers(); viser(); resize(); }
  function layers() { ["home-layout", "draft-screen"].forEach(function (id) { el(id).classList.toggle("decor3d", !!decor); }); }

  /* Le monde voulu est préparé en coulisse ; il paraît derrière un éclat, déjà prêt. */
  function suivre() {
    var L = plat ? null : voulu();
    if (!L || decor && decor.lieu === L || voile.apres) return;
    var W = vus[L[0]];
    if (!W) {
      W = vus[L[0]] = LuxWorld.create(THREE, L[0], { cols: 15, rows: 10, coupe: false });
      W.ready.catch(function (e) { console.error("Menu : décor indisponible (" + L[0] + ")", e); if (L === ACCUEIL) { delete vus[L[0]]; aPlat(); } });
      if (decor) decor.monde.lumiere();
      return;
    }
    if (!W.pret) return;
    if (!decor || CALM) { poser(L, W); voile.v = decor && !CALM ? 0 : voile.v; return; }
    voile.sens = 1; voile.apres = function () { poser(L, W); };
  }
  function poser(L, W) {
    if (decor && decor.monde !== W) scene.remove(decor.monde.group);
    /* petit appareil : deux mondes gardés, pas plus */
    if (LuxWorld.leger()) Object.keys(vus).forEach(function (n) { if (vus[n] !== W && n !== "sanctuaire" && vus[n].pret) { vus[n].dispose(); delete vus[n]; } });
    decor = { lieu: L, monde: W }; scene.add(W.group); W.lumiere(); W.recul(0);
    var a = L[1] * Math.PI / 180, s = Math.sin(a), c = Math.cos(a), k = L[0] === "sanctuaire" ? 0 : 1 / Math.max(Math.abs(s) / 8.7, Math.abs(c) / 6.2);
    rig.position.set(s * k, k ? 0.05 : 0, c * k); rig.rotation.y = k ? a + Math.PI : 0;
    var T = W.look; key.color.setRGB(T.sc[0], T.sc[1], T.sc[2]).lerp(new THREE.Color(1, 1, 1), 0.35); rim.color.set(L[2]).convertSRGBToLinear();
    hemi.color.set(T.milieu).convertSRGBToLinear().lerp(new THREE.Color(1, 1, 1), 0.45);
    layers(); viser(); resize();
  }
  function viser() {
    var t = plat ? TILT_PLAT : TILT, dist = FRAME_H / PX / 2 / Math.tan(FOV * Math.PI / 360), aim = (FRAME_H / 2 - FEET) / PX / Math.cos(t);
    camera.userData = { y: aim + dist * Math.sin(t), z: dist * Math.cos(t), aim: aim };
    camera.position.set(0, camera.userData.y, camera.userData.z); camera.lookAt(rig.localToWorld(new THREE.Vector3(0, aim, 0)));
  }

  /* ---------------- regard et gestes ---------------- */

  /* Où regarder : le doigt ou la souris s'ils viennent de bouger, sinon le joueur. */
  var curseur = { x: 0, y: 0, t: -1e9 }, point = null;
  function regard(now) {
    point = point || new THREE.Vector3();
    if (now - curseur.t < 2600) {
      var r = renderer.domElement.getBoundingClientRect(), D = camera.position.distanceTo(spin.position) * 0.6;
      point.set((curseur.x - r.left) / r.width * 2 - 1, 1 - (curseur.y - r.top) / r.height * 2, 0.5).unproject(camera).sub(camera.position).setLength(D).add(camera.position);
    } else { point.copy(camera.position); point.y -= 0.25; }
    return point;
  }
  function vivre(a, vers, dt, cap) {
    var o = a.vie || (a.vie = { v: 0, cap: cap }), n = a.name;
    o.vers = vers; o.libre = n === "idle" ? 1 : n === "solo" ? 0.7 : n === "tic" ? 0.25 : 0;
    o.tour = dt ? (cap - o.cap) / dt : 0; o.cap = cap; o.effort = n === "victory" || n === "special" ? 0.3 : 0;
    a.update(dt, 0);
  }
  function animer(m, dt) {
    if (!m.a) {
      if (!models[m.id]) return;
      m.a = window.LuxAnim.create(THREE, models[m.id], m.id, ""); m.a.root.scale.setScalar(m.a.def.height); m.g.add(m.a.root); m.a.play("idle", { restart: true });
      var o = new THREE.Mesh(new THREE.CircleGeometry(0.9, 24), new THREE.ShadowMaterial({ opacity: 0.34 })); o.rotation.x = -Math.PI / 2; o.receiveShadow = true; m.g.add(o); m.g.visible = !!decor && decor.lieu === ACCUEIL; m.k = 0;
    }
    if (!m.g.visible) return;
    m.k = Math.min(1, m.k + dt * 2.2); m.g.scale.setScalar(window.LuxAnim.ease.back(m.k));
    /* il regarde surtout le champion du podium, parfois le joueur */
    m.vue = m.vue || new THREE.Vector3();
    if ((m.o = (m.o || 0) - dt) < 0) { m.o = 2.5 + Math.random() * 4; m.lui = Math.random() < 0.65; }
    if (m.lui && actor) { spin.getWorldPosition(m.vue); m.vue.y += actor.def.height * 0.8; } else m.vue.copy(camera.position);
    vivre(m.a, m.vue, dt, 0); var c = m.a.clips[m.a.name];
    if (m.a.name !== "idle" && (m.a.done || c.loop && m.a.t + dt >= c.dur)) m.a.play("idle", { fade: 0.35 });
    if ((m.n -= dt) < 0) { m.n = 9 + Math.random() * 9; if (m.a.name === "idle" && !CALM) { var d = Math.random(); m.a.play(d < 0.55 && m.a.clips.tic ? "tic" : d < 0.8 || m.id === "ad" ? "victory" : "special", { fade: 0.25 }); } }
  }

  /* ---------------- salon en ligne ----------------
     Les joueurs sur la terrasse : chacun est son champion préféré, aux couleurs de son équipe, tourné
     vers le cristal qui les réunit. Place libre : un cercle qui attend ; recherche : des ombres qui
     changent. Rien n'est décidé ici : la liste est lue dans l'état en ligne de app.js. */
  var SOL = -0.457, HABIT = { A: "or", B: "violet", C: "vert", D: "bleu" };
  /* [place dans la largeur de l'écran, profondeur, cap] : les mêmes colonnes que les bannières (phone.css) */
  var PLACES = { 1: [[0.19, 0.1, 0.34]], 2: [[0.17, 0.1, 0.36], [0.83, 0.1, -0.36]], 4: [[0.125, 0.7, 0.36], [0.375, 1.5, 0.12], [0.625, 1.5, -0.12], [0.875, 0.7, -0.36]] };
  var salle = null, postes = [], coeur = null, elan = 0, mise = "", tapis = null;
  function presents() {
    var d = el("online-dialog"), L = null;
    if (d && d.open) L = onlineRoom
      ? TEAMS.slice(0, onlineRoom.size).map(function (t) {
        var j = onlineRoom.players.find(function (q) { return q.team === t; });
        return { team: t, id: j && j.star, n: teamIdentity(t).number, state: j ? (j.status === "on" ? "on" : "off") : onlineRoom.bots.indexOf(t) >= 0 ? "bot" : "free" };
      })
      : [{ id: fav.id, skin: fav.skin, state: "on" }].concat(onlineQueue ? [1, 2, 3].slice(0, onlineQueue.need - 1).map(function () { return { state: "seek" }; }) : []);
    var avant = salle, m = L ? L.length + (hote() ? "h" : "") : ""; salle = L;
    while (postes.length > (L ? L.length : 0)) ranger(postes.pop());
    if (renderer && m !== mise) { resize(); if (!avant !== !L) cadre = Object.assign({}, spot); cadrer(); }
    mise = m;
    if (avant && !L) pop = 0;                     // le préféré retrouve son podium
  }
  function hote() { return !!onlineRoom && onlineRoom.leader === onlineTeam; }      // ses réglages prennent une rangée de plus
  function ranger(p) { rig.remove(p.g); if (p.a) p.a.dispose(); p.rond.material.dispose(); p.jet.material.dispose(); }
  function connu(id) { return id && champ(id) && window.LuxAnim.has(id); }
  function dresser() {
    tapis = tapis || glowTexture(function (c) {
      c.translate(128, 128); c.fillStyle = c.strokeStyle = "#fff";
      var d = c.createRadialGradient(0, 0, 20, 0, 0, 100); d.addColorStop(0, "rgba(255,255,255,.2)"); d.addColorStop(1, "rgba(255,255,255,.7)");
      c.fillStyle = d; c.beginPath(); c.arc(0, 0, 100, 0, 7); c.fill(); c.fillStyle = "#fff";
      [[100, 14], [80, 4]].forEach(function (r) { c.lineWidth = r[1]; c.beginPath(); c.arc(0, 0, r[0], 0, 7); c.stroke(); });
      for (var i = 0; i < 8; i++) { c.save(); c.rotate(i * Math.PI / 4); c.beginPath(); c.moveTo(0, i % 2 ? 88 : 82); c.lineTo(i % 2 ? 6 : 11, 100); c.lineTo(0, i % 2 ? 114 : 124); c.lineTo(i % 2 ? -6 : -11, 100); c.fill(); c.restore(); }
    });
    var g = new THREE.Group(), p = { g: g, a: null, id: "", cle: "", k: 0, n: 5 + Math.random() * 6, o: 0, vue: new THREE.Vector3() };
    p.rond = new THREE.Mesh(rune.geometry, runeMat.clone()); p.rond.material.map = tapis; p.rond.material.blending = THREE.NormalBlending; p.rond.rotation.x = -Math.PI / 2; p.rond.position.y = 0.012;      // sur la pierre claire, une lumière ajoutée ne se verrait pas
    p.jet = new THREE.Sprite(beamMat.clone()); p.jet.position.set(0, 1.05, -0.3); p.jet.scale.set(1.1, 2.3, 1);
    var o = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.ShadowMaterial({ opacity: 0.36 })); o.rotation.x = -Math.PI / 2; o.position.y = 0.006; o.receiveShadow = true;
    g.add(p.rond, p.jet, o); rig.add(g); return p;
  }
  /* Les ombres d'une recherche : on charge en passant les champions que la partie demandera. */
  function ombre(p, now, pool) {
    if (p.id && now < p.fin) return p.id;
    var pris = postes.map(function (q) { return q.id; }), L = pool.filter(function (id) { return models[id] && pris.indexOf(id) < 0; });
    if (L.length < 6 && !pool.some(function (id) { return models[id] === false; })) { var id = pool.find(function (i) { return models[i] === undefined; }); if (id) load(id); }
    p.fin = now + 1100 + Math.random() * 500; return L.length ? L[Math.floor(Math.random() * L.length)] : p.id;
  }
  function installer(p, s, id) {
    if (p.a) { p.g.remove(p.a.root); p.a.dispose(); p.a = null; }
    p.id = id; p.k = 0;
    if (!id) return;
    p.a = window.LuxAnim.create(THREE, models[id], id, s.team ? HABIT[s.team] || "" : s.skin || ""); p.g.add(p.a.root);
    if (p.a.clips.solo) { var g = window.LuxAnim.guitar.mesh(THREE); g.scale.setScalar(window.LuxAnim.guitar.hold(p.a, g, "play")); }
    p.a.play(s.state === "seek" || CALM ? repos(p.a) : "victory", { restart: true });          // il salue en arrivant
    if (s.team) elan = 1;
  }
  function repos(a) { return a.clips.solo ? "solo" : "idle"; }
  function accueillir(dt, t, now) {
    var L = PLACES[salle.length] || PLACES[2], D = camera.userData.z, W = host().clientWidth, u = PX / FRAME_H * cadre.h, c = new THREE.Color();
    var pool = GAME.characters.map(function (q) { return q.id; }).filter(connu);
    salle.forEach(function (s, i) {
      var p = postes[i] || (postes[i] = dresser()), S = L[i], sens = gauche && salle.length === 1 ? -1 : 1, cherche = s.state === "seek", coupe = s.state === "off";
      var id = s.state === "free" ? "" : cherche ? ombre(p, now, pool) : connu(s.id) ? s.id : pool.length ? pool[(s.n || i) % pool.length] : "";
      p.g.position.set((S[0] - 0.5) * sens * W / u * (1 - S[1] / D), SOL, S[1]);
      if (id && models[id] === undefined) load(id);
      var cle = id + "/" + (s.team || s.skin || "") + "/" + cherche;
      if (cle !== p.cle && (!id || models[id])) { p.cle = cle; installer(p, s, id); }
      p.k = Math.min(1, p.k + dt / (cherche ? 0.45 : 0.55));
      c.set(s.team ? TEAM_COLORS[s.team] : p.a && !cherche ? p.a.glow || 0x7fd6ff : 0x7fd6ff).convertSRGBToLinear(); p.rond.material.color.copy(c); p.jet.material.color.copy(c);
      var eclat = Math.pow(1 - p.k, 2), bat = 0.5 + 0.5 * Math.sin(t * (coupe ? 5 : 1.8) + i);
      p.rond.rotation.z = CALM ? 0 : (i % 2 ? -1 : 1) * t * 0.16; p.rond.scale.setScalar(1.5 + eclat * 0.5);
      p.rond.material.opacity = (p.a ? coupe ? 0.2 + 0.6 * bat : 0.95 : 0.4 + 0.5 * bat) + eclat * 0.6;
      p.jet.material.opacity = (p.a ? 0.12 : 0.10 + 0.12 * bat) + (cherche ? 0.35 : 0.9) * eclat;
      if (!p.a) return;
      p.a.root.rotation.y = S[2] * sens;
      p.a.root.scale.setScalar(p.a.def.height * (CALM || cherche ? 1 : 0.7 + 0.3 * window.LuxAnim.ease.back(p.k)));
      p.a.u.uFlash.value = CALM || cherche ? 0 : eclat * 0.9;
      p.a.mat.color.setScalar(cherche ? 0.004 : coupe ? 0.28 : 1); p.a.u.uGlow.value = cherche ? 0 : 1;
      /* il regarde un autre joueur, ou celui qui tient l'écran */
      if ((p.o -= dt) < 0) { p.o = 2 + Math.random() * 3.5; var autres = postes.filter(function (q) { return q !== p && q.a; }); p.lui = Math.random() < 0.6 && autres.length ? autres[Math.floor(Math.random() * autres.length)] : null; }
      if (p.lui && p.lui.a) { p.lui.g.getWorldPosition(p.vue); p.vue.y += p.lui.a.def.height * 0.8; } else p.vue.copy(camera.position);
      vivre(p.a, p.vue, coupe ? dt * 0.3 : dt, S[2] * sens);
      var clip = p.a.clips[p.a.name], r = repos(p.a);
      if (p.a.name !== r && (p.a.done || clip.loop && p.a.t + dt >= clip.dur)) p.a.play(r, { fade: 0.35 });
      if ((p.n -= dt) < 0) { p.n = 8 + Math.random() * 8; if (p.a.name === "idle" && !CALM && !coupe && !cherche && p.a.clips.tic) p.a.play("tic", { fade: 0.3 }); }
    });
    /* le cristal du salon : il s'emballe pendant la recherche, s'éclaire à chaque arrivée */
    if (!coeur) {
      coeur = new THREE.Mesh(new THREE.OctahedronGeometry(0.3), new THREE.MeshStandardMaterial({ color: 0x2f9fe8, emissive: 0x1c86d8, roughness: 0.12, metalness: 0.1, flatShading: true }));
      coeur.scale.set(0.8, 1.55, 0.8); rig.add(coeur);
    }
    elan = Math.max(0, elan - dt / 0.9); var seul = salle.length === 1, quete = !!salle[1] && salle[1].state === "seek", la = salle.filter(function (s) { return s.state === "on" || s.state === "bot"; }).length / salle.length;
    coeur.visible = !seul; beam.visible = rune.visible = !seul;
    coeur.position.y = 0.78 + (CALM ? 0 : Math.sin(t * 1.3) * 0.04); coeur.rotation.y = CALM ? 0.4 : coeur.rotation.y + dt * (quete ? 3.2 : 0.7 + elan * 5);
    coeur.material.emissiveIntensity = (quete ? 0.75 + 0.45 * Math.sin(t * 4) : 0.45 + la * 0.6) + elan * 2.2;
    c.set(0x7fdcff).convertSRGBToLinear(); runeMat.color.copy(c); beamMat.color.copy(c); dustMat.color.copy(c); beamMat.opacity += elan * 0.4 + (quete ? 0.12 : 0);
  }

  /* ---------------- fiche courte ---------------- */

  function setText(id, value) { var n = el(id); if (n) n.textContent = value; }

  function champ(id) { return GAME.characters.find(function (c) { return c.id === id; }); }

  function fill(prefix, box, c) {
    box.style.setProperty("--role", (window.CHAMPION_ROLE_COLORS || {})[c.role] || "#3f6fcc");
    setText(prefix + "-name", c.name);
    setText(prefix + "-role", roleLabel(c.role));
    setText(prefix + "-hp", c.hp);
    setText(prefix + "-atk", c.atk);
    setText(prefix + "-mvt", c.mouvement);
    setText(prefix + "-range", c.range);
    setText(prefix + "-ability", c.ability ? c.ability.name : "");
    box.classList.remove("swap");
    void box.offsetWidth;                    // relance l'animation d'entrée du texte
    box.classList.add("swap");
  }

  function renderSheet() {
    var c = champ(view.id), p = c.passive && c.passive.name ? c.passive : null;
    fill("champ", el("champ-sheet"), c);
    var A = abilitySheet(c);
    setText("champ-desc", A.regle); setText("champ-rythme", A.rythme);
    el("champ-passive-box").hidden = !p;
    if (p) { setText("champ-passive", "Passif : " + p.name); setText("champ-passive-desc", p.desc); }
    el("champ-text").scrollTop = 0;
    renderFav();
  }

  /* bouton « préféré » : le champion passe à l'accueil */
  function renderFav() {
    var is = view.id === fav.id, b = el("champ-fav");
    b.disabled = is;
    b.classList.toggle("on", is);
    b.textContent = is ? "★ Préféré" : "☆ Préférer";
  }

  function saveFav() {
    try { localStorage.setItem(KEY, fav.id); localStorage.setItem(SKIN_KEY, fav.skin); } catch (e) {}
    renderFav();
  }

  function look(id) {
    if (!champ(id)) return;
    view.id = id;
    renderSheet();
  }

  /* Couleur consultée : origine (""), "or", "magenta" ou une couleur de la boutique. Sur le
     champion préféré, le choix vaut aussi pour l'accueil. */
  function setSkin(value) {
    view.skin = window.LuxAnim.skins.indexOf(value) >= 0 ? value : "";
    if (view.id === fav.id && fav.skin !== view.skin) { fav.skin = view.skin; saveFav(); }
  }

  /* ---------------- scène ---------------- */

  function glowTexture(draw) {
    var c = document.createElement("canvas");
    c.width = c.height = 256;
    draw(c.getContext("2d"));
    return new THREE.CanvasTexture(c);
  }

  function init() {
    var host = el("menu-stage");
    THREE = window.__THREE_MOD || window.THREE;
    LuxRender.patch(THREE);
    /* carte graphique occupée ou bridée : on redemande sans rien exiger avant de renoncer */
    [{ antialias: true, alpha: true, powerPreference: "high-performance" }, { alpha: true }].some(function (wish) {
      try { renderer = new THREE.WebGLRenderer(wish); } catch (e) { renderer = null; }
      return renderer;
    });
    failed = !renderer;
    if (failed) return;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.CustomToneMapping;
    renderer.toneMappingExposure = 1;
    post = LuxRender.create(THREE, renderer);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);
    host.insertBefore(renderer.domElement, host.firstChild);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(FOV, 1, 0.3, 620);
    scene.fog = new THREE.Fog(0xffffff, 34, 62);             // active la brume, partagée avec le monde
    rig = new THREE.Group(); scene.add(rig); rig.add(camera); viser();

    hemi = new THREE.HemisphereLight(0xcfe6ff, 0x3a4468, 0.66); rig.add(hemi);
    key = new THREE.DirectionalLight(0xfff0d8, 1.9);
    key.position.set(-2.4, 4.6, 3.8);
    key.castShadow = true;
    Object.assign(key.shadow.camera, { left: -3.4, right: 3.4, bottom: -2.4, top: 3.2, near: 0.5, far: 14 });
    key.shadow.bias = -0.0008;
    key.shadow.normalBias = 0.02;
    rig.add(key, key.target);
    rim = new THREE.DirectionalLight(0x4fdcff, 2.1);
    rim.position.set(3.0, 2.8, -3.2);
    rig.add(rim, rim.target);
    var bord = new THREE.DirectionalLight(0xffffff, 0.6); bord.position.set(-3.2, 2.2, -2.6); rig.add(bord, bord.target);

    spin = new THREE.Group();
    rig.add(spin);

    var floor = new THREE.Mesh(new THREE.CircleGeometry(1.02, 40), new THREE.ShadowMaterial({ opacity: 0.38 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = 0.004;
    floor.receiveShadow = true;
    rig.add(floor);

    /* cercle runique posé sur le podium, à la couleur du héros */
    runeMat = new THREE.MeshBasicMaterial({
      transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
      map: glowTexture(function (g) {
        g.translate(128, 128);
        g.strokeStyle = "#fff";
        [[118, 3], [104, 1.5], [74, 1.5]].forEach(function (r) {
          g.lineWidth = r[1]; g.beginPath(); g.arc(0, 0, r[0], 0, 7); g.stroke();
        });
        for (var i = 0; i < 24; i++) {
          g.save(); g.rotate(i * Math.PI / 12); g.fillStyle = "#fff";
          if (i % 6) g.fillRect(-1, 90, 2, i % 3 ? 7 : 12);
          else { g.beginPath(); g.moveTo(0, 76); g.lineTo(6, 89); g.lineTo(0, 102); g.lineTo(-6, 89); g.fill(); }
          g.restore();
        }
      })
    });
    rune = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 1.12), runeMat);
    rune.rotation.x = -Math.PI / 2;
    rune.position.y = 0.008;
    rig.add(rune);

    /* faisceau de lumière derrière le héros */
    beamMat = new THREE.SpriteMaterial({
      transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
      map: glowTexture(function (g) {
        var v = g.createLinearGradient(0, 0, 0, 256);
        v.addColorStop(0, "rgba(255,255,255,0)"); v.addColorStop(1, "rgba(255,255,255,1)");
        g.fillStyle = v; g.fillRect(0, 0, 256, 256);
        g.globalCompositeOperation = "destination-in";
        var h = g.createLinearGradient(0, 0, 256, 0);
        h.addColorStop(0, "rgba(0,0,0,0)"); h.addColorStop(0.3, "rgba(0,0,0,.7)"); h.addColorStop(0.5, "#000");
        h.addColorStop(0.7, "rgba(0,0,0,.7)"); h.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = h; g.fillRect(0, 0, 256, 256);
      })
    });
    beam = new THREE.Sprite(beamMat);
    beam.scale.set(1.15, 1.9, 1);
    beam.position.set(0, 0.95, -0.5);
    rig.add(beam);

    /* poussière lumineuse qui monte du podium */
    var n = 46, pos = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      var a = Math.random() * 6.283, r = 0.2 + Math.random() * 0.75;
      pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = Math.random() * 1.9; pos[i * 3 + 2] = Math.sin(a) * r * 0.7;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    dustMat = new THREE.PointsMaterial({
      size: 0.035, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
      map: glowTexture(function (g) {
        var s = g.createRadialGradient(128, 128, 0, 128, 128, 128);
        s.addColorStop(0, "#fff"); s.addColorStop(0.25, "rgba(255,255,255,.7)"); s.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = s; g.fillRect(0, 0, 256, 256);
      })
    });
    dust = new THREE.Points(geo, dustMat);
    dust.frustumCulled = false;
    rig.add(dust);

    regler(); resize();
    window.addEventListener("resize", resize);
  }

  /* Le rendu remplit la page ; le héros se tient dans la case de sa page (stage), quelle que soit sa place. */
  function host() { return el(drafted() ? "draft-screen" : "home-layout"); }
  function place() {
    if (salle && !drafted()) {                   // salon : toute la largeur, pieds juste au-dessus des bannières
      var B = host(), L = B.clientWidth, T = B.clientHeight, n = salle.length, bas = hote() ? 136 : 80, u = Math.min((T - bas - 40) / (n > 2 ? 2.2 : 1.95), L / (n > 2 ? 6.9 : 6.2));
      return { x: L / 2, feet: T - bas - u * (n > 2 ? 0.8 : 0.5), h: u * FRAME_H / PX };
    }
    var s = stage(), x = s.offsetLeft, y = s.offsetTop, h = s.offsetHeight, w = s.offsetWidth, p = s.offsetParent, H = host();
    while (p && p !== H) { x += p.offsetLeft; y += p.offsetTop; p = p.offsetParent; }
    if (s.id === "menu-stage") return { x: x, feet: y + h * (1 - FEET / FRAME_H), h: h };          // case centrée par translateX(-50 %)
    h = Math.min(h, w * 1.45); return { x: x + w / 2, feet: y + s.offsetHeight - h * FEET / FRAME_H, h: h };
  }
  function cadrer() {
    var H = host(), W = H.clientWidth, h = H.clientHeight, c = cadre;
    camera.aspect = 1; camera.setViewOffset(c.h, c.h, c.h / 2 - c.x, c.h * (1 - FEET / FRAME_H) - c.feet, W, h);
  }

  function resize() {
    if (!renderer) return;
    var H = host(), w = H.clientWidth, h = H.clientHeight;
    if (!w || !h || !stage().offsetHeight) return;
    spot = place(); if (!cadre || CALM) cadre = Object.assign({}, spot);
    renderer.setPixelRatio(LuxDevice.ratio(post.profil.px, post.profil.max) * finesse);
    renderer.setSize(w, h, false);
    cadrer();
  }

  /* ---------------- qualité ----------------
     Choix du joueur, sinon le profil qui convient à l'appareil, abaissé tant que l'image traîne. */
  function choisi() { try { var v = localStorage.getItem("luxeriaRendu"); return LuxRender.PROFILS[v] ? v : ""; } catch (e) { return ""; } }
  var RANG_KEY = "luxeriaMenuNiveau", finesse = 1;      // finesse : dernier recours avant l'image peinte
  function rang() {
    var d = LuxDevice.kind === "phone" ? 3 : LuxDevice.kind === "tablet" ? 2 : 1, v = NaN;
    try { v = parseInt(localStorage.getItem(RANG_KEY), 10); } catch (e) {}
    return isNaN(v) ? d : Math.max(d, Math.min(LuxRender.ORDRE.length - 1, v));
  }
  function regler() {
    post.regler(choisi() || LuxRender.ORDRE[rang()]); LuxRender.ombres(key, post.profil, renderer);
  }

  /* ---------------- héros ---------------- */

  /* menu Champions affiché : son champion prend la scène */
  function onChamps() { return el("home-layout").classList.contains("show-open"); }

  /* Appelé à chaque image : charge puis montre le champion du menu affiché. */
  function follow(onStage) {
    var d = drafted(), champs = onChamps(), w = d || (champs ? view : fav), key = (d ? "d:" : champs ? "c:" : "h:") + w.id + ":" + w.skin;
    if (renderer.domElement.parentNode !== host()) { host().insertBefore(renderer.domElement, host().firstChild); renderer.domElement.className = "decor"; renderer.toneMappingExposure = 1; regler(); if (decor) decor.monde.lumiere(); cadre = null; resize(); }
    suivre();
    if (key === shown) return;
    if (!window.LuxAnim.has(w.id)) { clear(); shown = key; return; }
    if (!models[w.id]) { load(w.id); if (actor && actor.id !== w.id) clear(); return; }
    var was = shown.split(":");
    shown = key;
    stage().classList.remove("loading");
    if (actor && actor.id === w.id && was[0] === key.charAt(0)) { actor.setSkin(w.skin); pop = Math.min(pop, 0.35); }
    else if (actor && actor.id === w.id && !d && was[0] !== "d") {
      actor.setSkin(w.skin);
      yawT = 0;
      resize();
      if (!onStage) { cadre = Object.assign({}, spot); if (champs) pop = 0; }
    }
    else {
      clear();
      if (kept[w.id]) { actor = kept[w.id]; actor.setSkin(w.skin); actor.play(rest(), { restart: true }); }
      else {
        actor = kept[w.id] = window.LuxAnim.create(THREE, models[w.id], w.id, w.skin);
        actor.root.scale.setScalar(actor.def.height);
        equip();
        actor.play(rest(), { restart: true });
      }
      spin.add(actor.root);
      yaw = yawT = 0;
      pop = 0;
      resize(); cadre = Object.assign({}, spot);       // les podiums n'ont pas toujours la même taille
    }
    applyGlow();
  }

  /* Les héros déjà vus restent prêts : les détruire obligerait à recompiler la 3D au
     suivant, soit une demi-seconde de gel sur un appareil modeste. */
  var kept = {};

  /* Animation de repos : PRINCE joue de sa guitare, qu'il garde toujours en main ici. */
  function rest() { return actor.clips.solo ? "solo" : "idle"; }
  var ticDans = 6;                             // secondes avant son prochain petit geste
  function equip() {
    if (!actor.clips.solo) return;
    var g = window.LuxAnim.guitar.mesh(THREE);
    g.scale.setScalar(window.LuxAnim.guitar.hold(actor, g, "play"));
  }

  function clear() {
    stage().classList.remove("loading");
    if (actor) { spin.remove(actor.root); actor = null; }
  }

  function load(id) {
    if (!salle) stage().classList.toggle("loading", models[id] !== null);
    if (models[id] !== undefined) return;    // en cours (false) ou indisponible (null)
    models[id] = false;
    var ok = function (gltf) { models[id] = gltf.scene; };
    var ko = function (e) {
      console.error("Menu : modèle indisponible (" + id + ")", e);
      models[id] = null;
    };
    var direct = function () { loader.load(window.__lux3d.modelUrl(id), ok, undefined, ko); };
    if (!early || early.id !== id) { direct(); return; }
    early.data.then(function (data) { if (data) loader.parse(data, "", ok, ko); else direct(); });
    early = null;
  }

  function applyGlow() {
    var glow = new THREE.Color(actor.glow || 0x64e1ee);
    [runeMat, beamMat, dustMat].forEach(function (m) { m.color.copy(glow); });
    burst = 1;
  }

  function perform() {
    if (!actor || actor.name !== rest()) return;
    /* La seringue d'A.D. n'existe qu'en partie. */
    actor.play(actor.id === "ad" ? "victory" : "special");
    burst = 1;
  }

  /* ---------------- boucle ---------------- */

  function visible() {
    if (drafted()) return !document.hidden;
    var home = el("home-screen"), lay = el("home-layout");
    return !document.hidden && home.classList.contains("open") && (lay.classList.contains("on-main") || onChamps()) &&
      !document.querySelector("#game-settings-screen.open, #prepa-dialog[open]");
  }

  /* Appareil lent : on affine moins l'image plutôt que de perdre des images par seconde.
     « ready » : le héros est affiché et l'animation est régulière (2 s d'attente au plus). */
  var mesure = 0, lents = 0;                 // rien n'est jugé avant cet instant ; mesures très lentes de suite
  function pace(now, gap) {
    if (!actor || !gap) return;
    firstT = firstT || now;
    steady = gap < 40 ? steady + 1 : 0;
    if ((steady >= 8 || now - firstT > 2000) && (decor || plat || now - born > 9000)) ready = true;
    /* Au retour d'une partie, l'appareil range le plateau ; une fenêtre ouverte coûte elle aussi.
       Ce ralentissement passe : le juger ferait perdre le monde du menu pour de bon. */
    if (document.querySelector("dialog[open]:not(#online-dialog)")) mesure = Math.max(mesure, now + 1000);
    if (now < mesure || now - firstT < 2500) { seen = slow = lents = 0; return; }
    var r = rang() + 1, dernier = r >= LuxRender.ORDRE.length;
    seen++;
    if (gap > (dernier ? 45 : 28)) slow++;      // un téléphone qui économise sa batterie s'arrête à 30 images par seconde
    if (seen < 20) return;
    var lent = slow > 12;
    seen = slow = 0;
    if (!lent || !decor || choisi()) { lents = 0; return; }
    if (!dernier) { try { localStorage.setItem(RANG_KEY, String(r)); } catch (e) {} regler(); resize(); }
    else if (finesse > 0.6) { finesse *= 0.75; resize(); }
    else if (++lents > 2) aPlat();
  }

  /* Le rendu, démarré sur demande : le menu Terrains peut s'ouvrir avant l'accueil,
     ou après un premier refus de la carte graphique. */
  function ensure() {
    if (!renderer && (window.__THREE_MOD || window.THREE) && el("menu-stage")) {
      init();
      if (renderer && halted) { halted = false; requestAnimationFrame(frame); }
    }
    return renderer;
  }

  var halted = false;                        // boucle arrêtée faute de 3D
  var nap = 0;                               // attente en cours quand rien n'est à montrer
  function frame(now) {
    if (failed) { halted = true; return; }
    if (!visible()) { lastT = 0; nap = setTimeout(function () { nap = 0; requestAnimationFrame(frame); }, 200); return; }
    requestAnimationFrame(frame);
    if (!renderer || !loader) {
      if (!window.__THREE_MOD || !window.__GLTFLoader || !window.__MeshoptDecoder) return;
      if (!renderer) init();
      if (failed) return;
      loader = new window.__GLTFLoader();
      loader.setMeshoptDecoder(window.__MeshoptDecoder);
    }
    if (post.attend()) { lastT = now; return; }
    var paused = !lastT;                     // retour de Terrains ou d'une partie : rien à faire glisser
    var main = el("home-layout").classList.contains("gaucher"), tourne = main !== gauche; gauche = main;
    if (paused) { mesure = now + 3000; if (plat && essais < 2) { essais++; plat = false; finesse = 1; } }
    if (paused || tourne) resize();          // droitier ou gaucher : le héros change de côté avec les commandes
    follow(!paused);
    pace(now, lastT ? now - lastT : 0);
    var dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0.016, t = now / 1000;
    lastT = now;

    /* même champion d'une page à l'autre : le cadre glisse vers sa nouvelle place */
    if (spot && cadre && (Math.abs(cadre.x - spot.x) + Math.abs(cadre.feet - spot.feet) + Math.abs(cadre.h - spot.h) > 0.3)) {
      var g = 1 - Math.exp(-dt * 7); ["x", "feet", "h"].forEach(function (k) { cadre[k] += (spot[k] - cadre[k]) * g; }); cadrer();
    }
    spin.position.x += (glisse - spin.position.x) * (drag ? 1 : 1 - Math.exp(-dt * 10));

    var ease = 1 - Math.exp(-dt * 9);
    yaw += (yawT - yaw) * ease;
    lean += (lookT - lean) * (1 - Math.exp(-dt * 3));
    pop = Math.min(1, pop + dt / 0.45);
    burst = Math.max(0, burst - dt / 1.1);
    spin.rotation.y = yaw + lean * 0.28;
    spin.scale.setScalar(CALM ? 1 : 0.86 + 0.14 * window.LuxAnim.ease.back(pop));

    if (actor) {
      vivre(actor, regard(now), dt, spin.rotation.y);
      if (actor.name !== rest() || drag) ticDans = 7 + Math.random() * 6;
      else if ((ticDans -= dt) < 0 && !CALM && actor.clips.tic && !actor.clips.solo) actor.play("tic", { fade: 0.3 });
      actor.u.uFlash.value = CALM ? 0 : Math.pow(1 - pop, 2) * 0.9;
      var c = actor.clips[actor.name];
      if (actor.name !== rest() && (actor.done || (c.loop && actor.t + dt >= c.dur))) actor.play(rest(), { fade: 0.35 });
    }

    var fete = salle && !drafted(); rune.visible = beam.visible = !!actor && !fete; spin.visible = !fete; if (coeur) coeur.visible = false;
    rune.rotation.z = CALM ? 0 : t * 0.16;
    rune.scale.setScalar(1 + burst * 0.22);
    runeMat.opacity = 0.62 + 0.14 * Math.sin(t * 1.7) + burst * 0.35;
    beamMat.opacity = 0.2 + 0.04 * Math.sin(t * 1.1) + burst * 0.3;
    if (!CALM) {
      var p = dust.geometry.attributes.position;
      for (var i = 0; i < p.count; i++) {
        var y = p.getY(i) + dt * (0.07 + (i % 7) * 0.02) * (1 + burst * 5);
        p.setY(i, y > 1.9 ? 0 : y);
      }
      p.needsUpdate = true;
    }
    /* reset() fait avancer le compteur d'images : sans lui, Three ne replie plus le squelette et le héros se fige */
    if (!decor) { renderer.toneMapping = THREE.CustomToneMapping; renderer.info.reset(); renderer.render(scene, camera); return; }
    decor.monde.tick(t);
    if (decor.lieu === ACCUEIL && fete) accueillir(dt, t, now);
    /* léger mouvement de caméra : le décor glisse derrière le héros */
    var D = camera.userData; camera.position.set(lean * 0.34 + (CALM ? 0 : Math.sin(t * 0.21) * 0.10), D.y + (CALM ? 0 : Math.sin(t * 0.17 + 1) * 0.035), D.z); rig.updateMatrixWorld(); camera.lookAt(viseur.set(0, D.aim, 0).applyMatrix4(rig.matrixWorld));
    /* fondu bleu nuit en temps réel : une demi-seconde, même sur un appareil lent */
    if (voile.sens) {
      var ici = performance.now(); if (!voile.t0) voile.t0 = ici; var passe = ici - voile.t0;
      if (voile.sens > 0) { voile.v = Math.min(1, passe / 140); if (voile.v === 1) { voile.sens = -1; voile.t0 = 0; voile.apres(); voile.apres = null; } }
      else if (passe >= 360) voile.v = voile.sens = voile.t0 = 0; else voile.v = 1 - passe / 360;
    }
    if (post.neuf(scene, camera)) return;
    post.render(scene, camera, { vig: 0.16, focus: D.z, blur: decor.lieu === ACCUEIL ? 0.22 : 0.5, voile: voile.v, voileC: NUIT });
  }
  var viseur = { set: function () { viseur = new THREE.Vector3(); return viseur.set.apply(viseur, arguments); } };

  /* ---------------- câblage ---------------- */

  function wire() {
    if (typeof GAME === "undefined" || !window.LuxAnim || !el("menu-stage")) return;
    var saved = "", savedSkin = "";
    try { saved = localStorage.getItem(KEY); savedSkin = localStorage.getItem(SKIN_KEY); } catch (e) {}
    /* le préféré enregistré, sinon BRAUT, sinon le premier héros en 3D de la version */
    var pool = GAME.characters.filter(function (c) { return window.LuxAnim.has(c.id); }).map(function (c) { return c.id; });
    fav.id = [saved, DEFAULT].concat(pool).find(function (id) { return pool.indexOf(id) >= 0; });
    fav.skin = window.LuxAnim.skins.indexOf(savedSkin) >= 0 ? savedSkin : "";
    view = { id: fav.id, skin: fav.skin };
    var url = fav.id && window.__lux3d && window.__lux3d.modelUrl(fav.id);
    if (url && window.fetch) early = {
      id: fav.id,
      data: fetch(url).then(function (r) { return r.ok ? r.arrayBuffer() : null; }).catch(function () { return null; })
    };
    renderSheet();
    setSkin(fav.skin);
    el("champ-fav").addEventListener("click", function () { fav = { id: view.id, skin: view.skin }; saveFav(); burst = 1; });

    var hit = el("menu-stage-hit");
    hit.addEventListener("pointerdown", function (e) {
      if (drag) clearTimeout(drag.hold);
      drag = { x: e.clientX, yaw: yawT, moved: false, swipe: e.pointerType === "touch" && onChamps() };
      /* menu Champions, au doigt : glisser change de champion, rester appuyé puis glisser le tourne */
      if (drag.swipe) drag.hold = setTimeout(function () {
        if (!drag || drag.moved) return;
        drag.swipe = false;
        burst = 1;                             // l'éclat dit que le héros est saisi
      }, 350);
      hit.setPointerCapture(e.pointerId);
    });
    hit.addEventListener("pointermove", function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x;
      if (Math.abs(dx) > 6) drag.moved = true;
      if (!drag.moved) return;
      if (drag.swipe) glisse = cadre ? dx * 0.6 / (PX / FRAME_H * cadre.h) : 0;
      else yawT = drag.yaw + dx * 0.012;
    });
    function letGo(e) {
      if (!drag) return;
      clearTimeout(drag.hold);
      glisse = 0;
      var dx = e.clientX - drag.x;
      if (e.type === "pointerup" && drag.swipe && Math.abs(dx) > 45) window.LuxShowcase.step(dx < 0 ? 1 : -1);
    }
    hit.addEventListener("pointerup", letGo);
    hit.addEventListener("contextmenu", function (e) { if (drag) e.preventDefault(); });
    hit.addEventListener("click", function () {
      if (!drag || !drag.moved) perform();
      drag = null;
    });
    hit.addEventListener("pointercancel", function (e) { letGo(e); drag = null; });

    /* le héros suit légèrement le curseur */
    if (!CALM) ["pointermove", "pointerdown"].forEach(function (n) { window.addEventListener(n, function (e) { curseur.x = e.clientX; curseur.y = e.clientY; curseur.t = performance.now(); }, { passive: true, capture: true }); });
    if (!CALM) window.addEventListener("pointermove", function (e) {
      if (e.pointerType === "mouse") lookT = e.clientX / window.innerWidth * 2 - 1;
    });
    document.addEventListener("luxeria:lobby", presents);
    el("online-dialog").addEventListener("close", presents);
    requestAnimationFrame(frame);
  }

  /* Utilisé par le carrousel (showcase.js). */
  window.LuxMenu = {
    view: look,
    setSkin: setSkin,
    perform: perform,
    resize: resize,
    wake: function () { clearTimeout(nap); if (nap) requestAnimationFrame(frame); nap = 0; },
    get colors() { return COLORS.concat(window.LuxShop ? LuxShop.colors() : []); },      // les gratuites, puis les achetées
    colorNames: COLOR_NAMES,
    get favourite() { return fav; },
    get viewed() { return view; },
    get actor() { return actor; },
    get renderer() { return renderer; },
    get post() { return post; },
    get decor() { return decor; },
    profile: function () { if (renderer) { regler(); resize(); } },
    ensure: ensure,
    /* Lu par l'écran de chargement (app.js) ; vrai aussi quand la 3D est indisponible. */
    get ready() {
      return ready || failed || !fav.id || models[fav.id] === null ||
        document.readyState === "complete" && !(window.__THREE_MOD && window.__GLTFLoader && window.__MeshoptDecoder);
    }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();
})();
