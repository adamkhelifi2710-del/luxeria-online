/* =========================================================================
   Luxeria — le son : musiques, ambiances, bruitages
   -------------------------------------------------------------------------
   Rien ne dépend du son : ce fichier regarde le jeu et joue. Couper le son,
   ou ne jamais pouvoir le lancer, ne change aucune règle ni aucune durée.

   - La musique suit l'écran affiché (ou()) ; en partie, une seconde piste,
     « tension », monte quand les champions tombent. Elle se tait par moments
     pour laisser l'ambiance du lieu.
   - Les bruitages d'une même famille tiennent dans une seule piste, une
     « planche » ; audio/sons.json dit où commence chacun. Une palette par
     champion, chargée seulement s'il joue.
   - Tout est fabriqué par tools/son/ (sources : docs/LICENCES.md).
   ========================================================================= */
(function () {
  "use strict";
  var DIR = "audio/", VER = "?v=1", CLE = "luxeriaSon", BORD = 0.1, MARQUE = 0.04;
  var TEL = !!(window.LuxDevice && LuxDevice.kind === "phone"), VOIX = TEL ? 16 : 28;
  var AC = window.AudioContext || window.webkitAudioContext, ctx = null, N = {}, plan = null, planAt = 0;
  var pistes = {}, vives = [], derniers = {}, journal = [];

  /* ---------------- volumes choisis par le joueur (0 à 100) ---------------- */
  var DEFAUT = { tout: 80, musique: 70, effets: 85, ambiance: 70, muet: false }, vol = Object.assign({}, DEFAUT, lis());
  function lis() { try { var v = JSON.parse(localStorage.getItem(CLE)) || {}, o = {}; Object.keys(DEFAUT).forEach(function (k) { if (typeof v[k] === typeof DEFAUT[k]) o[k] = v[k]; }); return o; } catch (e) { return {}; } }
  function courbe(v) { v = Math.max(0, Math.min(100, v)) / 100; return v * v; }      // l'oreille entre 0 et 100
  function volumes(vite) {
    if (!ctx) return;
    var t = ctx.currentTime, k = vite ? 0.02 : 0.08;
    N.tout.gain.setTargetAtTime(vol.muet ? 0 : courbe(vol.tout) * 1.5, t, k);
    N.musique.gain.setTargetAtTime(courbe(vol.musique) * 0.95, t, k);
    N.ambiance.gain.setTargetAtTime(courbe(vol.ambiance) * 0.62, t, k);
    N.effets.gain.setTargetAtTime(courbe(vol.effets) * 1.25, t, k);
  }
  function regle(quoi, v) {
    if (!(quoi in DEFAUT)) return;
    vol[quoi] = quoi === "muet" ? !!v : Math.round(Math.max(0, Math.min(100, +v || 0)));
    try { localStorage.setItem(CLE, JSON.stringify(vol)); } catch (e) {}
    volumes();
    if (!vol.muet) reveille();
    montre();
  }

  /* ---------------- moteur ---------------- */
  /* Un navigateur ne laisse sortir du son qu'après un geste du joueur. */
  function reveille() {
    if (!AC || vol.muet) return;
    if (!ctx) {
      try { ctx = new AC({ latencyHint: "interactive", sampleRate: TEL ? 32000 : undefined }); } catch (e) { try { ctx = new AC(); } catch (f) { AC = null; return; } }
      N.fin = ctx.createDynamicsCompressor(); N.fin.threshold.value = -5; N.fin.knee.value = 3; N.fin.ratio.value = 16; N.fin.attack.value = 0.002; N.fin.release.value = 0.14; N.fin.connect(ctx.destination);
      N.tout = noeud(0, N.fin); N.musique = noeud(0, N.tout); N.baisse = noeud(1, N.musique); N.ambiance = noeud(0, N.tout); N.effets = noeud(0, N.tout); N.salle = null;
      volumes(true);
      ctx.onstatechange = function () { if (ctx.state === "running") suis(); };
      setInterval(suis, 350);
      lisPlan();
    }
    if (ctx.state !== "running" && !document.hidden) { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); }
  }
  function noeud(g, vers) { var n = ctx.createGain(); n.gain.value = g; if (vers) n.connect(vers); return n; }
  function pret() { return !!ctx && ctx.state === "running" && !vol.muet; }
  function va(p, v, d) { var t = ctx.currentTime; p.cancelScheduledValues(t); p.setTargetAtTime(v, t, Math.max(0.01, d / 3)); }

  function lisPlan() {
    if (plan || Date.now() - planAt < 4000) return;
    planAt = Date.now();
    fetch(DIR + "sons.json" + VER).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) { plan = j; charge("interface"); suis(); }).catch(function () {});
  }

  /* Une piste chargée : { p promesse, b son, d décalage ajouté par le décodeur (planches) } */
  function charge(nom) {
    var c = pistes[nom];
    if (c) { c.vu = Date.now(); return c; }
    if (!ctx) return null;
    c = pistes[nom] = { b: null, d: 0, vu: Date.now(), musique: !!(plan && (plan.musiques[nom] || nom.indexOf("ambiance-") === 0)) };
    c.p = fetch(DIR + (plan && plan[nom] && nom !== "interface" && nom !== "jeu" ? "champion-" : "") + nom + ".mp3" + VER).then(function (r) { if (!r.ok) throw new Error(nom); return r.arrayBuffer(); })
      .then(function (a) { return new Promise(function (ok, non) { var q = ctx.decodeAudioData(a, ok, non); if (q && q.then) q.then(ok, non); }); })
      .then(function (b) { if (!c.musique) { c.d = repere(b); b = allege(b); } c.b = b; range(); return c; });
    c.p.catch(function () { setTimeout(function () { if (pistes[nom] === c) delete pistes[nom]; }, 6000); });
    return c;
  }
  /* le « clac » en tête de planche dit de combien le décodeur a décalé les sons */
  function repere(b) { var x = b.getChannelData(0), n = Math.min(x.length, Math.floor(b.sampleRate * 0.15)), k = 0, m = 0; for (var i = 0; i < n; i++) { var v = Math.abs(x[i]); if (v > m) { m = v; k = i; } } return m > 0.2 ? k / b.sampleRate - MARQUE : 0; }
  /* téléphone : bruitages en une seule voie, deux fois moins de mémoire */
  function allege(b) {
    if (!TEL || b.numberOfChannels < 2) return b;
    var o = ctx.createBuffer(1, b.length, b.sampleRate), m = o.getChannelData(0), l = b.getChannelData(0), r = b.getChannelData(1);
    for (var i = 0; i < m.length; i++) m[i] = (l[i] + r[i]) * 0.5;
    return o;
  }
  /* on oublie les pistes qui ne servent plus : trois musiques, douze palettes de champion */
  function range() {
    [[true, TEL ? 2 : 4, function (n) { return n === M.nom || n === M.nom + "_tension" || n === A.nom; }], [false, TEL ? 11 : 16, function (n) { return n === "interface" || n === "jeu"; }]].forEach(function (q) {
      var l = Object.keys(pistes).filter(function (n) { return pistes[n].b && pistes[n].musique === q[0] && !q[2](n); }).sort(function (a, b) { return pistes[b].vu - pistes[a].vu; });
      l.slice(q[1]).forEach(function (n) { delete pistes[n]; });
    });
  }

  /* ---------------- bruitages ---------------- */
  /* o : v force · k vitesse · flou écart au hasard en demi-tons · t retard · pan de -1 à 1 · loin 0 à 1 · attend secondes de patience si la planche charge */
  function joue(pl, nom, o) {
    o = o || {};
    if (!pret() || !plan) return null;
    var q = plan[pl] && plan[pl][nom], c, t = ctx.currentTime, cle = pl + "." + nom;
    if (!q) return null;
    c = charge(pl);
    if (!c || !c.b) { if (c && o.attend) { var lim = t + o.attend; c.p.then(function () { if (ctx.currentTime < lim) joue(pl, nom, Object.assign({}, o, { attend: 0 })); }, function () {}); } return null; }
    if (t + (o.t || 0) - (derniers[cle] || -9) < (o.ecart === undefined ? 0.045 : o.ecart)) return null;
    derniers[cle] = t + (o.t || 0);
    vives = vives.filter(function (v) { return v.fin > t; });
    if (vives.length >= VOIX) { var v0 = vives.sort(function (a, b) { return a.poids - b.poids || a.fin - b.fin; }).shift(); v0.stop(0.05); }
    var s = ctx.createBufferSource(), g = noeud((o.v === undefined ? 1 : o.v) * (1 - 0.55 * (o.loin || 0))), f = o.flou === undefined ? 0.45 : o.flou;
    var k = (o.k || 1) * (pl === "interface" ? 1 : ton) * Math.pow(2, (Math.random() * 2 - 1) * f / 12);
    s.buffer = c.b; s.playbackRate.value = k; s.connect(g);
    var bout = g;
    if (o.pan && ctx.createStereoPanner) { bout = ctx.createStereoPanner(); bout.pan.value = Math.max(-1, Math.min(1, o.pan)); g.connect(bout); }
    bout.connect(N.effets);
    if (N.salle && pl !== "interface" && !TEL) { var e = noeud(0.5 + 0.5 * (o.loin || 0), N.salle); bout.connect(e); }
    if (q[2]) { s.loop = true; s.loopStart = c.d + q[0]; s.loopEnd = c.d + q[0] + q[1]; s.start(t, s.loopStart); } else s.start(t + (o.t || 0), Math.max(0, c.d + q[0]), q[1]);
    var h = { nom: cle, poids: o.poids || 0, fin: q[2] ? 1e9 : t + (o.t || 0) + q[1] / k, stop: function (d) { d = d || 0.12; var n = ctx.currentTime; h.fin = Math.min(h.fin, n + d); try { g.gain.cancelScheduledValues(n); g.gain.setTargetAtTime(0, n, d / 4); s.stop(n + d * 1.5); } catch (x) {} } };
    vives.push(h); journal.push(cle); if (journal.length > 400) journal.splice(0, 200);
    return h;
  }
  function ui(nom, o) { return joue("interface", nom, Object.assign({ flou: 0.25, attend: 0.4 }, o)); }
  function jeu(nom, o) { return joue("jeu", nom, o); }
  /* un son du champion ; « coup » a deux variantes tirées en alternance */
  var tourCoup = 0;
  function champion(id, nom, o) { if (nom === "coup") nom = "coup" + (1 + (tourCoup++ % 2)); return joue(id, nom, o); }
  function connait(id, nom) { return !!(plan && plan[id] && plan[id][nom]); }

  /* ---------------- musique ---------------- */
  var M = { nom: null, g: 1, t: 0 }, A = { nom: null }, jingleFin = 0, ton = 1;
  function boucle(nom, L, vers, gain, quand, decal) {
    var s = ctx.createBufferSource(), g = noeud(0, vers); s.buffer = pistes[nom].b; s.loop = true; s.loopStart = BORD; s.loopEnd = BORD + L; s.connect(g); s.start(quand, BORD + (decal || 0) % L);
    return { s: s, g: g, stop: function (d) { va(g.gain, 0, d); try { s.stop(ctx.currentTime + d * 2); } catch (e) {} } };
  }
  function musique(nom, d) {
    if (M.nom === nom) return;
    if (M.b) M.b.stop(d || 1.4); if (M.h) M.h.stop(d || 1.4);
    var moi = M = { nom: nom, g: 1, t: -1, b: null, h: null, debut: 0 }, L = nom && plan.musiques[nom];
    if (!L) return;
    charge(nom).p.then(function () {
      if (M !== moi) return;
      moi.debut = ctx.currentTime + 0.05; moi.b = boucle(nom, L, N.baisse, 0, moi.debut); moi.b.g.gain.setTargetAtTime(moi.g, moi.debut, 0.5);
      if (!plan.musiques[nom + "_tension"]) return;
      return charge(nom + "_tension").p.then(function () { if (M !== moi) return; var q = ctx.currentTime + 0.05; moi.h = boucle(nom + "_tension", L, N.baisse, 0, q, q - moi.debut); moi.t = -1; });
    }).catch(function () { if (M === moi) M = { nom: null, g: 1, t: 0 }; });
  }
  function ambiance(nom) {
    if (A.nom === nom) return;
    if (A.b) A.b.stop(2.4);
    var moi = A = { nom: nom, b: null, g: 1 }, L = nom && plan.ambiances[nom.slice(9)];
    if (!L) return;
    charge(nom).p.then(function () { if (A !== moi) return; moi.b = boucle(nom, L, N.ambiance, 0, ctx.currentTime, Math.random() * L); va(moi.b.g.gain, moi.g, 3); }).catch(function () { if (A === moi) A = { nom: null }; });
  }
  /* courte pièce jouée une fois : la musique s'efface pendant ce temps */
  function jingle(nom, o) {
    if (!pret() || !plan || !plan.jingles[nom]) return;
    o = o || {}; var L = plan.jingles[nom], c = charge(nom); c.musique = true;
    c.p.then(function () { if (o.si && !o.si()) return; var s = ctx.createBufferSource(), g = noeud(o.v || 1, N.musique); s.buffer = c.b; s.connect(g); s.start(); journal.push("jingle." + nom); if (o.fond === undefined) jingleFin = ctx.currentTime + L * (o.part || 0.85); else baisse(o.fond, L * (o.part || 0.85)); if (enCours) enCours(0.4); enCours = function (d) { va(g.gain, 0, d); try { s.stop(ctx.currentTime + d * 2); } catch (e) {} }; suis(); }).catch(function () {});
  }
  var enCours = null;
  /* la musique se fait discrète le temps d'une capacité */
  function baisse(v, d) { if (!pret()) return; var t = ctx.currentTime, p = N.baisse.gain; p.cancelScheduledValues(t); p.setTargetAtTime(v, t, 0.08); p.setTargetAtTime(1, t + d, 0.5); }

  /* ---------------- salle : l'écho de chaque lieu ---------------- */
  var SALLES = { vallee: [0.9, 0.55, 0.10], royaume: [2.1, 0.5, 0.20], foret: [1.5, 0.35, 0.16], arene: [2.7, 0.42, 0.24] }, salleNom = "";
  function salle(nom) {
    if (salleNom === nom || TEL || !ctx.createConvolver) return;
    salleNom = nom;
    if (N.salle) { N.salle.disconnect(); N.salle = null; }
    var q = SALLES[nom]; if (!q) return;
    var r = ctx.sampleRate, n = Math.floor(q[0] * r), b = ctx.createBuffer(2, n, r);
    for (var c = 0; c < 2; c++) { var x = b.getChannelData(c), y = 0, i; for (i = 0; i < n; i++) { var u = i / n, a = q[1] * (1 - 0.8 * u); y += a * ((Math.random() * 2 - 1) - y); x[i] = y * Math.pow(1 - u, 2.4) * Math.min(1, i / (0.012 * r)); } }
    var v = ctx.createConvolver(); v.buffer = b; N.salle = noeud(q[2] * 2); N.salle.connect(v); v.connect(N.effets);
  }

  /* ---------------- où en est-on ? ---------------- */
  function ouvert(id) { var e = document.getElementById(id); return !!(e && e.open); }
  function pays(carte) { return window.LuxBoard && LuxBoard.nameOf ? LuxBoard.nameOf(carte) : "vallee"; }
  /* Musique m (force g, tension t), ambiance a (force b) de l'écran affiché. */
  function ou() {
    var s = typeof state === "object" ? state : null, T = window.LuxTerrains;
    if (document.getElementById("draft-screen").classList.contains("open") || ouvert("starter-dialog")) return { m: "draft", g: 0.85 };
    if (window.LuxVersus && LuxVersus.open) return { m: "draft", g: 0.55 };
    if (ouvert("story-dialog")) return { m: "recit", g: 0.95, a: "sanctuaire", b: 0.6 };
    if (typeof isOnHome === "function" && isOnHome()) {
      return T && T.current ? { m: "theme", g: 0.35, a: pays(T.current), b: 1.6 } : { m: "theme", g: 0.9, a: "sanctuaire", b: 0.8 };
    }
    if (!s || !document.getElementById("tab-board").classList.contains("active")) return { m: "theme", g: 0.5, a: "sanctuaire", b: 0.6 };
    var p = pays(s.mapName);
    /* fin : le coup de grâce, la pièce de victoire ou de défaite, puis une musique calme derrière le bilan */
    if (s.winner || window.LuxVictory && LuxVictory.open) return { m: bilan && ctx.currentTime > jingleFin ? bilan : null, g: 0.6, a: p, b: 0.7, lieu: p };
    if (!s.tokens || !s.tokens.length) return { m: "draft", g: 0.7, lieu: p };
    var lecon = typeof tutorial !== "undefined" && tutorial;
    return { m: p, g: lecon ? 0.55 : 0.9, t: lecon ? 0 : tendu(s), a: p, b: 1, lieu: p, joueurs: s.tokens.map(function (t) { return t.charId; }), respire: !lecon };
  }
  /* Tension : part de PV perdue par les deux camps ; au plus haut quand la fin est proche. */
  function tendu(s) {
    if (s.phase !== "playing") return 0;
    if (window.LuxView && LuxView.soir) return 1;
    var tot = 0, la = 0; s.tokens.forEach(function (t) { var h = hpMax(t); tot += h; la += t.dead ? 0 : Math.max(0, Math.min(h, t.hp)); });
    var p = tot ? 1 - la / tot : 0; return p < 0.1 ? 0 : Math.min(0.85, 0.2 + (p - 0.1) * 1.6);
  }

  var vu = {}, bilan = "";
  function suis() {
    if (!ctx || document.hidden) return;
    if (!plan) { lisPlan(); return; }
    if (!pret()) return;
    var o; try { o = ou(); } catch (e) { return; }
    var piece = ctx.currentTime < jingleFin;
    musique(o.m || null, o.m ? 1.6 : 1.2); ambiance(o.a ? "ambiance-" + o.a : null);
    ton = o.lieu === "arene" ? Math.pow(2, -2 / 12) : 1;      // l'Arène est en do : tout descend d'un ton
    if (o.lieu) salle(o.lieu);
    /* la musique respire : trois tours, puis une demi-minute où l'on n'entend que le lieu */
    var L = plan.musiques[M.nom], silence = false;
    if (o.respire && L && M.debut && !(o.t > 0.45)) silence = (ctx.currentTime - M.debut) % (L * 3 + 32) > L * 3;
    var g = piece || silence ? 0 : o.g === undefined ? 1 : o.g, t = piece || silence ? 0 : (o.t || 0);
    if (M.b && Math.abs(g - M.g) > 0.01) va(M.b.g.gain, g, piece ? 0.6 : silence ? 6 : 2.2);
    M.g = g;
    if (M.h && Math.abs(t - M.t) > 0.03) { va(M.h.g.gain, t * 1.05, t > M.t ? 3 : 5); M.t = t; }
    var b = (o.b === undefined ? 1 : o.b) * (silence ? 1.35 : 1); if (A.b && Math.abs(b - A.g) > 0.02) va(A.b.g.gain, b, 2.5); A.g = b;
    if (o.joueurs) { charge("jeu"); prepare(o.joueurs); }
    regarde(o);
  }
  function prepare(ids) { if (!pret() || !plan) return; ids.forEach(function (id) { if (plan[id]) charge(id); }); }

  /* Ce que l'état de la partie raconte tout seul : le tour, le champion choisi, la visée, la pluie de PRINCE, le soir. */
  function regarde(o) {
    var s = typeof state === "object" ? state : null, joue_ = !!s && s.phase === "playing" && !s.winner && !(typeof isOnHome === "function" && isOnHome());
    var V = window.LuxView, cle = joue_ ? s.turn + "/" + s.turnCount : "";
    if (cle && vu.cle && cle !== vu.cle && !(V && V.opening)) jeu(aMoi(s.turn) ? "tour" : "tour_autre", { flou: 0, v: 0.9 });
    vu.cle = cle;
    /* le feu de bordure gagne une couche */
    var feu = joue_ ? s.shrinkStep || 0 : 0;
    if (joue_ && vu.feu !== undefined && feu > vu.feu) jeu("feu_avance", { flou: 0, t: 0.35, poids: 4 });
    vu.feu = joue_ ? feu : undefined;
    if (!o) return;
    var pluie = joue_ && !!s.healingBlocked && !!(window.__lux3d && __lux3d.rain);
    if (pluie && !vu.pluie) vu.pluie = jeu("pluie", { flou: 0, v: 0.9, poids: 9 }); else if (!pluie && vu.pluie) { vu.pluie.stop(1.5); vu.pluie = null; }
    var soir = joue_ && !!(V && V.soir);
    if (soir && vu.soir === false) jeu("soir", { flou: 0, poids: 5 });
    vu.soir = joue_ ? soir : undefined;
  }
  /* Choisir un champion, viser : le son part avec le geste, sans attendre. */
  function choisi() {
    if (!pret() || typeof selectedTokenId === "undefined" || typeof state !== "object") return;
    var id = selectedTokenId, vise = typeof pendingAbility !== "undefined" && pendingAbility ? pendingAbility.tokenId || "x" : "", t = id && state.phase === "playing" ? state.tokens.find(function (k) { return k.id === id; }) : null;
    if (vise && vise !== vu.vise) jeu("cible", { flou: 0.2 });
    else if (t && id !== vu.choisi && aMoi(t.player)) {
      jeu("selection", { v: 0.75, flou: 0.2 });
      /* son motif, une fois de temps en temps seulement */
      var n = Date.now(); if (n - ((vu.dit || {})[t.charId] || 0) > 25000) { (vu.dit = vu.dit || {})[t.charId] = n; champion(t.charId, "nom", { v: 0.5, flou: 0, t: 0.06 }); }
    }
    vu.vise = vise; vu.choisi = id;
    regarde(null);
  }
  function aMoi(p) {
    try { if (typeof ownTeam === "function") { var m = ownTeam(); if (m) return m === p; } return !(typeof isAiTeam === "function" && isAiTeam(p)); } catch (e) { return true; }
  }

  /* Fin de partie, étape par étape (cinématique de game3d.js). */
  function fin(pas, perdu) {
    if (pas === "blow") { bilan = ""; vu.fin = false; jeu("final", { flou: 0, poids: 9, attend: 0.3 }); return; }
    if (pas === "rise") jeu("releve", { flou: 0, poids: 9 });
    if (vu.fin || pas === "fall" && !perdu) return;
    vu.fin = true; bilan = perdu ? "recit" : "theme"; jingle(perdu ? "defaite" : "victoire");
  }

  /* Salon en ligne : quelqu'un arrive, part, ou la liaison revient. */
  function salon() {
    var r = typeof onlineRoom !== "undefined" ? onlineRoom : null, n = r && r.players ? r.players.filter(function (p) { return p.status === "on"; }).length : 0, lien = typeof onlineLinkState !== "undefined" ? onlineLinkState : "";
    if (r && vu.salon !== undefined && n > vu.salon) ui("trouve"); else if (r && vu.salon && n < vu.salon) ui("parti");
    if (lien === "on" && vu.lien === "lost") ui("lie");
    vu.salon = r ? n : undefined; vu.lien = lien;
  }

  /* ---------------- interface ---------------- */
  /* du plus précis au plus général : [sélecteur, son ou null] */
  var TOUCHES = [
    ["[data-son]", ""], ["#home-play-main, #prepa-go", "jouer"], [".home-tabs button, .home-gear, [data-tab-menu]", "onglet"],
    ["[data-ready]", null], ["#draft-ok[data-do=valider], #starter-confirm", "valide"], ["#draft-ok, #draft-random:not([data-do=hasard]), [data-pick]", null], ["#online-quick, #online-create, #online-join, #online-start", "valide"], ["#online-back, #draft-undo, .settings-back, #game-settings-back, #versus-quit, #draft-quit, #tuto-quit, #prepa-retour, #ed-retour, #shop-back, .p-back, .st-close, [data-close], .close", "retour"],
    ["input[type=range]", null], ["input[type=checkbox], input[type=radio], [role=switch]", "coche"], ["select, summary", "onglet"], [".setting-option, #ed-mondes button, #ed-pinceaux button", "oui"],
    ["#ed-annuler", "retour"], ["#shop-buy, #ed-jouer, [data-do=jouer], [data-do=creer]", "valide"],
    ["[data-act=end], #end-turn, .primary, .tuto-gold, #tuto-next, .st-next, [type=submit]", "valide"],
    ["button, [role=button], [role=tab], a[href], .deck-card, .lib-card", "clic"]
  ];
  var tourClic = 0;
  function touche(e) {
    var x = e.target; if (!x || !x.closest || !e.isTrusted) return;      // un clic du joueur, pas du code
    var b = x.closest("button, [role=button], [role=tab], [role=switch], a[href], select, summary, input, .deck-card, .lib-card"); if (!b) return;
    if (b.disabled || b.getAttribute("aria-disabled") === "true") { ui("refus"); return; }
    for (var i = 0; i < TOUCHES.length; i++) if (b.matches(TOUCHES[i][0])) {
      var n = i ? TOUCHES[i][1] : b.getAttribute("data-son"); if (!n) return;
      if (n === "coche") n = b.checked === false || b.getAttribute("aria-checked") === "false" ? "non" : "oui";
      ui(n === "clic" ? "clic" + (1 + tourClic++ % 3) : n); return;
    }
  }
  /* fenêtres : elles s'ouvrent et se ferment avec le même geste sonore partout */
  function fenetres() {
    if (!window.MutationObserver) return;
    var muettes = /versus|story/;
    var o = new MutationObserver(function (l) { l.forEach(function (m) { if (muettes.test(m.target.id)) return; ui(m.target.open ? "ouvre" : "ferme", { ecart: 0.2 }); }); });
    document.querySelectorAll("dialog").forEach(function (d) { o.observe(d, { attributes: true, attributeFilter: ["open"] }); });
  }
  /* les cinq dernières secondes du tour, seulement pour qui joue */
  function minuterie() {
    var e = document.getElementById("turn-timer"), dit = "";
    if (!e || !window.MutationObserver) return;
    new MutationObserver(function () {
      var n = parseInt(e.textContent, 10);
      if (!e.classList.contains("urgent") || !e.classList.contains("show")) { dit = ""; return; }
      if (e.textContent === dit || !(n > 0) || n > 5) return;
      dit = e.textContent; ui(n <= 3 ? "tic_fort" : "tic", { flou: 0 });
    }).observe(e, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  }
  /* nom du champion que l'on regarde ou que l'on choisit : son motif à lui */
  var regard = "", regardA = 0, dit = null;
  function nomme(id, v) {
    regard = id; clearTimeout(regardA);
    if (!pret() || !plan || !plan[id]) return;
    var c = charge(id), t0 = Date.now();
    c.p.then(function () {
      if (regard !== id) return;
      regardA = setTimeout(function () { if (regard !== id) return; if (dit) dit.stop(0.15); dit = champion(id, "nom", { flou: 0, v: v || 0.8, poids: 3 }); }, Math.max(0, 190 - (Date.now() - t0)));      // on ne fait que passer : rien
    }, function () {});
  }

  /* ---------------- curseurs de volume (Réglages et tiroir de la partie) ---------------- */
  var CURSEURS = [["tout", "Volume général"], ["musique", "Musique"], ["effets", "Bruitages"], ["ambiance", "Ambiance"]];
  function montre() {
    document.querySelectorAll("[data-volume]").forEach(function (i) { var v = vol[i.dataset.volume]; if (+i.value !== v) i.value = v; i.style.setProperty("--v", v + "%"); var b = i.parentNode.querySelector("output"); if (b) b.textContent = v; });
    document.querySelectorAll("[data-muet]").forEach(function (b) { b.setAttribute("aria-pressed", vol.muet); b.classList.toggle("active", vol.muet); b.textContent = vol.muet ? "Remettre le son" : "Couper le son"; });
    document.querySelectorAll("[data-volumes]").forEach(function (b) { b.classList.toggle("muet", vol.muet); });
  }
  function curseurs() {
    document.querySelectorAll("[data-volumes]").forEach(function (boite) {
      CURSEURS.forEach(function (q) {
        var l = document.createElement("label"); l.className = "volume";
        l.innerHTML = "<span>" + q[1] + '</span><input type="range" min="0" max="100" step="5" data-volume="' + q[0] + '"><output></output>';
        boite.appendChild(l);
        l.querySelector("input").addEventListener("input", function () { if (vol.muet) regle("muet", false); regle(q[0], this.value); });
        l.querySelector("input").addEventListener("change", function () { this.blur(); if (q[0] === "tout" || q[0] === "effets") ui("valide"); });
      });
      var b = document.createElement("button"); b.type = "button"; b.setAttribute("data-muet", ""); b.className = "setting-option volume-muet"; boite.appendChild(b);
      b.addEventListener("click", function () { regle("muet", !vol.muet); });
    });
    montre();
  }

  function init() {
    curseurs(); fenetres(); minuterie();
    document.addEventListener("luxeria:state", choisi);
    document.addEventListener("luxeria:online", salon);
    ["pointerdown", "pointerup", "touchend", "keydown", "click"].forEach(function (k) { window.addEventListener(k, reveille, { capture: true, passive: true }); });
    document.addEventListener("click", touche, true);
    document.addEventListener("visibilitychange", function () { if (!ctx) return; if (document.hidden) ctx.suspend(); else reveille(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();

  window.LuxSound = {
    ui: ui, jeu: jeu, champion: champion, connait: connait, nomme: nomme, prepare: prepare, jingle: jingle, baisse: baisse, fin: fin, regle: regle,
    get volumes() { return Object.assign({}, vol); },
    /* pour les essais : ce qui tourne et ce qui a été joué */
    get etat() { return { pret: pret(), contexte: ctx && ctx.state, musique: M.nom, force: M.g, tension: M.t, ambiance: A.nom, voix: vives.filter(function (v) { return v.fin > ctx.currentTime; }).length, pistes: Object.keys(pistes).filter(function (n) { return pistes[n].b; }), journal: journal.slice() }; }
  };
})();
