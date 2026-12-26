/* =========================================================================
   Luxeria — interface de jeu posée sur le plateau 3D
   -------------------------------------------------------------------------
   Lit `state` et affiche : tour, équipes, champion choisi, actions, cible,
   messages, journal, réglages. Aucune règle : les disponibilités viennent de
   abilityStatus / swapStatus / previewDamage (app.js), et chaque bouton appelle
   les mêmes fonctions que le clavier.
   ========================================================================= */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  function phone() { return !!window.LuxDevice && LuxDevice.phone; }
  /* Relance une animation. Téléphone seulement : l'ordinateur garde l'interface d'origine. */
  function replay(e, name) { if (!phone() || !e) return; e.classList.remove(name); void e.offsetWidth; e.classList.add(name); }
  var TEAM = { A: "#ffc93a", B: "#9b55ff", C: "#43d9a3", D: "#4f8cff" };

  /* ---------- icônes (tracé 24×24) ---------- */

  var ICON = {
    move: "M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3",
    attack: "M20 4l-1 5L9.5 18.5 5.5 14.5 15 5zM4 13l7 7M7 17l-4 4",
    swap: "M4 9h14l-4-5M20 15H6l4 5",
    passive: "M12 3l7 3v6c0 5-3 7.5-7 9-4-1.5-7-4-7-9V6z",
    undo: "M9 6L4 11l5 5M4 11h10a5 5 0 010 10h-3",
    end: "M6 4l9 8-9 8zM19 4v16",
    tactical: "M12 4l9 5-9 5-9-5zM3 13.5l9 5 9-5",
    top: "M4 4h16v16H4zM4 12h16M12 4v16",
    close: "M12 12a4 4 0 100-8 4 4 0 000 8zM5 21c0-4 3-6.5 7-6.5s7 2.5 7 6.5",
    first: "M2 12s4-6.5 10-6.5S22 12 22 12s-4 6.5-10 6.5S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z",
    recenter: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v4M12 18v4M2 12h4M18 12h4",
    menu: "M4 6.5h16M4 12h16M4 17.5h16",
    log: "M5 4h14v16H5zM8 8h8M8 12h8M8 16h5",
    help: "M9 9a3 3 0 115 2.2c-1.3 1-2 1.5-2 3.3M12 18.5v.5M12 22a10 10 0 100-20 10 10 0 000 20z",
    tools: "M12 9a3 3 0 100 6 3 3 0 000-6zM12 2v4M12 18v4M4 6l3 3M17 15l3 3M2 12h4M18 12h4M4 18l3-3M17 9l3-3",
    ark: "M3 7h18v13H3zM3 13.5h18M9 7v6.5M15 13.5V20M5 7V4h3v3M16 7V4h3v3",
    fakie: "M7 4v13M7 4L4 7M7 4l3 3M17 20V7M17 20l-3-3M17 20l3-3M11 12h2",
    koga: "M6 3c0 7 1 12 4 18M11 3c0 7 1 12 4 18M16 3c0 7 1 11 4 16",
    jay: "M12 20V10M12 13c-4 0-6-2-6-6 4 0 6 2 6 6zM12 11c0-4 2-6 6-6 0 4-2 6-6 6zM5 20h14",
    braut: "M7 11V7a1.5 1.5 0 013 0V6a1.5 1.5 0 013 0v1a1.5 1.5 0 013 0v2a1.5 1.5 0 013 0v5c0 4-2 6-6 6s-7-3-8-7l2-2M3 4l2 2M11 1v2M20 3l-2 2",
    scrab: "M12 2v20M3.5 7l17 10M20.5 7l-17 10M12 6l-3-2.5M12 6l3-2.5M12 18l-3 2.5M12 18l3 2.5",
    ad: "M12 21C5 16 3 12.5 3 9a4.5 4.5 0 019-1 4.5 4.5 0 019 1c0 3.5-2 7-9 12zM12 9v6M9 12h6",
    betta: "M12 11C9 5 3 5 3 9s6 4 9 2zM12 11c3-6 9-6 9-2s-6 4-9 2zM12 11l-4 9M12 11l4 9",
    abyss: "M12 2l6 6-2 13H8L6 8zM6 8h12M12 2v6M9 8l3 13 3-13",
    cazou: "M4 3h16M7 3v8M12 3v6M17 3v8M9 13a3 3 0 106 0 3 3 0 00-6 0M12 16v5M9 21h6",
    prince: "M7 14a4 4 0 01.5-8 5.5 5.5 0 0110.5 1.5A3.5 3.5 0 0117.5 14zM8 17l-1.5 4M12 17l-1.5 4M16 17l-1.5 4",
    dicrum: "M12 4a8 8 0 100 16 8 8 0 000-16zM12 1v6M12 17v6M1 12h6M17 12h6",
    vini: "M8 3h9v18H8zM2 8l6 4-6 4M11 8l3-2M11 13l3-2",
    guard: "M3 19a9 9 0 0118 0zM12 10v9M7 12.5V19M17 12.5V19M2 21h20",
    rapido: "M13 2L5 13h6l-2 9 10-13h-7z",
    calix: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12L4 7.5M12 12v9",
    ranium: "M12 3c4 5 6 8 6 11a6 6 0 01-12 0c0-3 2-6 6-11zM10 14h.01M14 14h.01M10 17.5h4",
    moms: "M4 8c3 0 3-2 6-2h1c2 0 2 3 0 3H9M4 16c3 0 3 2 6 2h4l6-5c-1-2-3-1.5-4 0l-2 1.5M17 3v5M14.5 5.5h5",
    se7en: "M4 4h16v16H4zM8 8h.01M16 8h.01M8 12h.01M16 12h.01M8 16h.01M16 16h.01M12 12h.01",
    xixz: "M12 4a8 8 0 100 16 8 8 0 000-16zM12 4v16M12 12l5.7 5.7M12 12l-5.7 5.7"
  };
  function icon(n) { return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="' + (ICON[n] || ICON.passive) + '"/></svg>'; }

  /* ---------- écriture : seulement ce qui change ---------- */

  var seen = {};
  function put(id, html, cls) {
    var e = $(id); if (!e) return;
    if (seen[id] !== html) { seen[id] = html; e.innerHTML = html; }
    if (cls !== undefined && seen[id + "/c"] !== cls) { seen[id + "/c"] = cls; e.className = cls; }
  }

  var faces = {}, asked = {};
  function face(id, team) {
    var key = id + team;
    if (!faces[key] && !asked[key] && window.LuxView) { asked[key] = true; LuxView.portrait(id, team, function (url) { faces[key] = url; refresh(); }); }
    return '<span class="face" style="--c:' + (CAST_COLORS[id] || "#4fd8e8") + '">' + (faces[key] ? '<img alt="" src="' + faces[key] + '">' : esc(charById(id).name.charAt(0))) + "</span>";
  }

  /* État d'un champion, en clair. */
  function effects(t) {
    var o = [], b = t.buffs || {};
    function add(c, s, d) { o.push({ c: c, s: s, d: d }); }
    if (t.stunned > 0) add("k-cold", "Immobilisé", "Ne peut pas agir à son prochain tour.");
    if (t.poison > 0) add("k-poison", "Poison " + t.poison, "Perd " + t.poison + " PV au début de chacun de ses tours. Un soin le dissipe.");
    if (b.braut) add("k-fire", "Frappe prête", "Sa prochaine attaque inflige 6 dégâts, 7 contre un Colosse.");
    if (b.abyss) add("k-cold", "Solidifié", "La prochaine attaque reçue est réduite de moitié.");
    if (b.vini) add("k-gold", "Reflet", "La prochaine attaque reçue est renvoyée à l'attaquant.");
    if (t.jayAura) add("k-heal", "Aura " + (t.jayAuraTurns || 0), "Soigne les alliés à 2 cases ou moins, encore " + (t.jayAuraTurns || 0) + " tour(s).");
    if (t.bettaRegen > 0) add("k-heal", "Enchanté " + (t.bettaRoundsLeft || 0), "+1 PV au début de ses tours, encore " + (t.bettaRoundsLeft || 0) + " manche(s).");
    if (t.flurry) add("k-fire", "Déferlement", "Attaques de 3 dégâts en cours.");
    if (inGuardDome(t)) add("k-gold", "Sous dôme", "Aucune attaque ne traverse le Dôme de Verre.");
    if (!t.dead && typeof xixzPacifActive === "function" && xixzPacifActive(t)) add("k-cold", "Protégé", "XIXZ réduit de 1 les dégâts d'attaque reçus.");
    if (state.phase === "playing" && isFire(t.x, t.y)) add("k-fire", "En feu", "Perd 1 PV au début de son tour s'il reste ici.");
    return o;
  }
  function chips(t) { return effects(t).map(function (e) { return '<span class="chip ' + e.c + '" title="' + esc(e.d) + '">' + esc(e.s) + "</span>"; }).join(""); }
  function hpBar(hp, max) { var k = Math.max(0, hp / max); return '<span class="hp ' + (k > 0.6 ? "" : k > 0.3 ? "mid" : "low") + '"><i style="transform:scaleX(' + k.toFixed(3) + ')"></i></span>'; }

  function hpOf(t) { var h = shown[t.id]; return h === undefined || h === null ? t.hp : h; }
  var shown = {};      // PV visibles à l'écran, fournis par la vue 3D

  function localTeam() {
    if (lanMode) return lanLocalTeam();
    if (aiMode) return activeTeams().filter(function (p) { return !isAiTeam(p); })[0] || "A";
    return null;
  }
  function acting() { return !aiBlocksInput() && lanIsActingPlayer() && !state.winner; }
  function selected() { var t = selectedTokenId ? tokenById(selectedTokenId) : null; return t && !t.dead ? t : null; }

  /* ---------- bandeau de tour ---------- */

  function banner() {
    var placing = state.phase === "placement", team = placing && !lanMode ? state.placingPlayer : placing ? lanLocalTeam() : state.turn, me = localTeam(), sub;
    var name = me === team && (lanMode || aiMode) && !placing ? "À vous de jouer" : teamLabel(team);
    if (state.winner) { name = state.winner === "draw" ? "Match nul" : "Victoire : " + teamLabel(state.winner); sub = "Partie terminée"; }
    else if (editMode) { name = "Édition du terrain"; sub = phone() ? "Touchez les cases à peindre" : "Choisissez un pinceau puis cliquez les cases"; }
    else if (placing) {
      var q = state.placingQueue[team] || [];
      sub = isAiTeam(team) ? "Place ses champions…" : state.placingStage === "objective" ? "Posez votre objectif" : q.length ? "Posez " + charById(q[0]).name + (q.length > 1 ? " · encore " + q.length : "") : "En attente des autres équipes";
    } else {
      sub = "Manche " + (state.turnCount || 1);
      if (isQuad()) sub += " · " + currentActionsLeft() + " activation(s)";
      /* téléphone : la manche est en haut, cette ligne dit quoi faire */
      if (phone() && acting() && !state.winner) sub = isQuad() && !selected() ? "Encore " + currentActionsLeft() + (currentActionsLeft() > 1 ? " champions" : " champion") + " à jouer" : selected() ? "Choisissez son action" : "Choisissez un champion";
      if (!acting()) sub += isAiTeam(state.turn) ? " · réfléchit…" : onlineClock && onlineClock.hold ? " · sa connexion revient…" : " · en attente de son coup";
    }
    /* hors tour, un joueur remplace un champion ou choisit une case */
    if (lanMode && onlineChoice && !state.winner) { name = onlineChoice === me ? "À vous de choisir" : teamLabel(onlineChoice); sub = onlineChoice === me ? "La partie vous attend" : "choisit son remplaçant…"; team = onlineChoice; }
    var next = state.phase === "playing" && !state.winner ? nextShrinkInfo() : null, left = next ? next.round - (state.turnCount || 0) : 99;
    var fire = left >= 0 && left <= 2 ? '<span class="chip k-fire">' + (phone() ? (left <= 1 ? "Feu à la fin de la manche" : "Feu dans " + left + " manches") : left <= 1 ? "Le feu avance à la fin de la manche" : "Le feu avance dans " + left + " manches") + "</span>" : "";
    var rain = state.healingBlocked ? '<span class="chip k-poison">' + (phone() ? "Soins bloqués" : "Purple Rain : soins bloqués") + "</span>" : "";
    put("hud-turn", "<strong>" + esc(name) + "</strong><small>" + esc(sub) + "</small>");
    put("hud-round", editMode ? "<small>Édition</small>" : state.phase === "playing" ? "<small>Manche</small> " + (state.turnCount || 1) : state.phase === "placement" ? "<small>Placement</small>" : "");
    var mod = storyOn() && state.phase === "playing" && !state.winner && state.story.next;
    var storm = mod ? '<span class="chip k-fire">' + MOD_NAMES[mod.kind] + " à la prochaine manche</span>" : "";
    put("hud-alerts", storm + fire + rain);
    $("hud-banner").style.setProperty("--team", TEAM[state.winner && state.winner !== "draw" ? state.winner : team] || TEAM.A);
    $("hud-foot").style.setProperty("--team", TEAM[team] || TEAM.A);
    $("hud-banner").classList.toggle("mine", acting() && !placing);
    var net = $("hud-net"), bad = lanMode && onlineLinkState !== "on", slow = lanMode && !bad && onlinePing > 300;
    net.hidden = !lanMode; net.className = bad ? "bad" : slow ? "slow" : "";
    if (lanMode) { net.textContent = bad ? "Reconnexion…" : slow ? "Réseau lent" : onlinePing ? onlinePing + " ms" : ""; net.title = bad ? "Connexion perdue : reprise automatique" : "Temps de réponse du serveur"; }
    return team;
  }

  /* ---------- équipes ---------- */

  /* Un joueur coupé ou parti est signalé sur son équipe. */
  function absent(p) {
    var o = lanMode && onlinePlayer(p); if (!o || o.status === "on") return "";
    return '<em class="away">' + (o.status === "off" ? "se reconnecte" : "remplacé par l'IA") + "</em>";
  }

  /* un titulaire est tombé : un champion de la réserve peut entrer */
  function roomFor(p, alive) { return state.phase === "playing" && alive.length < (state.starters[p] || []).length && p === state.turn && acting() && !pendingSpawn && !!findFreeSpawnCell(p); }

  function teams() {
    var list = activeTeams(), sides = [[], []];
    list.forEach(function (p, i) { sides[list.length === 2 ? i : i % 2].push(p); });
    sides.forEach(function (S, i) {
      put(i ? "hud-right" : "hud-left", S.map(function (p) {
        var T = state.tokens.filter(function (t) { return t.player === p && !t.dead; }), R = noReserveMode() ? [] : state.reserve[p] || [];
        var h = '<section class="team' + (state.turn === p && state.phase === "playing" ? " on" : "") + '" style="--team:' + TEAM[p] + '"><header><b>' + esc(teamLabel(p)) + "</b>" + absent(p) +
          (noReserveMode() ? "" : '<span class="obj" title="PV de l\'objectif">◆ ' + Math.max(0, state.objectives[p]) + "</span>") + "</header>";
        T.forEach(function (t) {
          var c = charById(t.charId), hp = hpOf(t), E = effects(t);
          h += '<button class="mate' + (t.id === selectedTokenId ? " sel" : "") + (LuxView.play && LuxView.play.inspected === t.id ? " seen" : "") + (t.stunned > 0 ? " off" : "") + '" data-act="token" data-id="' + t.id + '" title="' + esc(c.name + " · " + hp + "/" + hpMax(t) + " PV") + '">' + face(t.charId, t.player) +
            '<span class="who"><b>' + esc(c.name) + "</b>" + hpBar(hp, hpMax(t)) + "</span><em>" + hp + "</em>" +
            (t.cd > 0 ? '<i class="cd" title="Capacité dans ' + t.cd + ' tour(s)">' + t.cd + "</i>" : "") + (E.length ? '<i class="dots">' + E.slice(0, 4).map(function (e) { return '<u class="' + e.c + '"></u>'; }).join("") + "</i>" : "") + "</button>";
        });
        if (R.length) {
          var room = roomFor(p, T);
          h += '<div class="bench">' + R.map(function (r, k) {
            var c = charById(r.charId);
            return '<button data-act="' + (room ? "enter" : "card") + '" data-p="' + p + '" data-i="' + k + '" data-c="' + r.charId + '" class="' + (room ? "ready" : "") + '" title="' + esc((room ? "Faire entrer " : "En réserve : ") + c.name + " · " + r.hp + " PV") + '">' + face(r.charId, p) + "<em>" + r.hp + "</em></button>";
          }).join("") + "</div>";
        }
        return h + "</section>";
      }).join(""));
    });
  }

  /* ---------- champion choisi et actions ---------- */

  /* hauteur réelle de la barre : les boutons de caméra se placent juste au-dessus sur téléphone */
  if (window.ResizeObserver) new ResizeObserver(function () {
    var h = $("hud-bar").offsetHeight;
    if (h) $("hud").style.setProperty("--bar", h + "px");
  }).observe($("hud-bar"));
  /* téléphone : haut des commandes, pour ce qui se pose juste au-dessus */
  if (window.ResizeObserver) [["hud-foot", "--tray-top"], ["hud-left", "--teams"]].forEach(function (k) {
    new ResizeObserver(function () {
      var e = $(k[0]);
      if (phone()) $("hud").style.setProperty(k[1], e.offsetTop + (k[0] === "hud-left" ? e.offsetHeight : 0) + "px");
    }).observe($(k[0]));
  });

  function slot(act, ic, label, key, o) {
    return '<button class="slot ' + (o.cls || "") + (o.on ? " on" : "") + '" data-act="' + act + '"' + (o.off ? ' aria-disabled="true"' : "") + ' title="' + esc(o.tip || label) + '"' + (o.on !== undefined ? ' aria-pressed="' + !!o.on + '"' : "") + ">" +
      icon(ic) + "<b>" + esc(label) + "</b>" + (o.cd ? '<i class="wait">' + o.cd + "</i>" : o.tag ? '<i class="tag">' + esc(o.tag) + "</i>" : "") + (key ? "<kbd>" + key + "</kbd>" : "") + "</button>";
  }

  function card() {
    var t = selected(), play3 = LuxView.play, f = play3 && play3.focus, on = !!t && state.phase === "playing";
    $("hud").classList.toggle("bare", !on);
    if (!on) { put("hud-card", ""); put("hud-slots", ""); return; }
    var c = charById(t.charId), ok = acting() && isTurnOf(t.player), A = abilityStatus(t), S = swapStatus(t), hp = hpOf(t);
    var steps = ok && !busy ? movementBudget(t) : 0, M = play3 ? play3.moves() : [], K = play3 ? play3.strikes() : [], canMove = ok && M.length > 0, foes = play3 ? play3.targets.length : 0, canHit = ok && K.length > 0;
    put("hud-card", '<button class="big" data-act="card" data-c="' + t.charId + '" title="Ouvrir la fiche">' + face(t.charId, t.player) + "</button><div><h3 style=\"--c:" + (CAST_COLORS[t.charId] || "#fff") + '">' + esc(c.name) + "<small>" + esc(roleLabel(c.role)) + "</small></h3>" +
      hpBar(hp, hpMax(t)) + '<p class="num"><b>' + hp + "</b>" + (phone() ? "/" + hpMax(t) : " / " + hpMax(t) + " PV") + " <span title=\"Dégâts d'attaque\">⚔ " + previewDamage(t, null) + '</span><span title="Portée">◎ ' + c.range + '</span><span title="Déplacement">➤ ' + movementOf(t) + '</span></p><p class="fx">' + chips(t) + "</p></div>");
    var h = slot("move", "move", "Déplacer", "1", { on: f === "move", off: !canMove, tag: canMove ? String(steps) : "", tip: canMove ? "N'afficher que les déplacements : " + steps + " case(s)" : !ok ? "Ce n'est pas son tour." : "Aucun déplacement possible" }) +
      slot("attack", "attack", "Attaquer", "2", { on: f === "attack", off: !canHit, cls: "red" + (canHit && !foes && !pendingAbility ? " dim" : ""), tag: canHit && foes && !pendingAbility ? String(foes) : "", tip: !canHit ? (!ok ? "Ce n'est pas son tour." : "Attaque déjà portée ou impossible") : foes ? foes + " cible(s) à portée" : "Aucune cible à portée d'ici" });
    h += slot("ability", t.charId, c.ability.name, "3", { cls: "gold" + (A.auto ? " auto" : ""), on: !!pendingAbility && pendingAbility.tokenId === t.id, off: !A.ready, cd: t.cd > 0 ? t.cd : 0, tag: A.auto ? "passif" : t.charId === "betta" ? "×" + (state.bettaCharges || 0) : "", tip: (A.ready ? "" : A.reason + " — ") + c.ability.desc });
    if (!noReserveMode()) h += slot("swap", "swap", "Remplacer", "R", { off: !S.ready, cd: swapCooldown(t.player) || 0, tip: S.ready ? "Échanger avec un champion de la réserve" : S.reason });
    put("hud-slots", h);
  }

  /* Téléphone, aucun champion choisi : les siens, à portée de pouce. */
  function squad() {
    if (!phone()) return;
    /* en ligne, les équipes posent leurs champions en même temps : toujours la sienne */
    var placing = state.phase === "placement", team = lanMode ? lanLocalTeam() : acting() || !localTeam() ? (placing ? state.placingPlayer : state.turn) : localTeam();
    var next = placing ? (state.placingQueue[team] || []).slice() : [], T = state.tokens.filter(function (t) { return t.player === team && !t.dead; });
    if (editMode || state.winner || team === "done") { put("hud-squad", ""); return; }
    var first = placing && state.mode === "classic" && !state.objectivePos[team];      // l'objectif se pose avant les champions
    var spare = !noReserveMode() && roomFor(team, T) ? state.reserve[team] || [] : [];
    put("hud-squad", T.map(function (t) {
      var c = charById(t.charId), hp = hpOf(t), done = !placing && acting() && (state.activatedTokenIds || []).indexOf(t.id) >= 0;
      return '<button class="pick' + (t.stunned > 0 || done ? " off" : "") + '" data-act="token" data-id="' + t.id + '">' + face(t.charId, t.player) + "<span><b>" + esc(c.name) + "</b>" + hpBar(hp, hpMax(t)) +
        "<small>" + (t.stunned > 0 ? "Immobilisé" : hp + " PV") + "</small></span></button>";
    }).join("") + next.map(function (q, i) {
      return '<div class="pick wait' + (i || first ? "" : " now") + '">' + face(q, team) + "<span><b>" + esc(charById(q).name) + "</b><small>" + (i || first ? "ensuite" : "à poser") + "</small></span></div>";
    }).join("") + spare.map(function (r, i) {
      return '<button class="pick now" data-act="enter" data-p="' + team + '" data-i="' + i + '">' + face(r.charId, team) + "<span><b>" + esc(charById(r.charId).name) + "</b><small>Faire entrer</small></span></button>";
    }).join(""));
  }

  /* ---------- action en préparation ---------- */

  var ASK = {
    ark: "Choisissez le côté où dresser le mur", fakie: "Choisissez l'ennemi avec qui échanger de place", dicrum: "Choisissez une cible à exactement 5 cases", ad: "Choisissez l'allié à soigner", betta: "Choisissez l'allié à enchanter",
    moms: "Choisissez l'allié à transfuser", scrab: "Choisissez l'ennemi à geler", ranium: "Choisissez l'ennemi adjacent à empoisonner", se7en: "Choisissez la cible du dé"
  };
  function hint() {
    var P = pendingAbility, h = "", t = selected();
    if (editMode) h = "";
    else if (pendingSpawn) { var mineToo = !lanMode || pendingSpawn.player === lanLocalTeam(); h = mineToo && !isAiTeam(pendingSpawn.player) ? "<span>Choisissez une case éclairée pour l'entrant</span>" + (pendingSpawn.mode === "replace" ? "" : '<button data-act="cancel">Annuler <kbd>Échap</kbd></button>') : "<span>L'autre équipe choisit une case…</span>"; }
    else if (P && acting()) {
      var T = tokenById(P.tokenId), c = T && charById(T.charId), Z = LuxView.play && LuxView.play.zones, none = Z && !Z.target.length && !Z.ally.length && !Z.place.length;
      var text = P.type === "cazou" ? (P.selected ? "Choisissez la case où déposer la cible" : "Choisissez l'ennemi à saisir") : P.type === "calix" ? "Choisissez la case à transformer" : ASK[P.type] || "Choisissez une cible";
      if (c) h = icon(T.charId) + "<span><b>" + esc(c.ability.name) + "</b> · " + (none && !(P.type === "calix" && !P.cellType) ? "aucune cible valide d'ici" : text) + '</span><button data-act="cancel">Arrêter <kbd>Échap</kbd></button>';
    }
    else if (LuxView.play && LuxView.play.focus === "attack" && t) h = icon("attack") + "<span>Choisissez une cible à attaquer</span><button data-act=\"cancel\">Retour <kbd>Échap</kbd></button>";
    else if (LuxView.play && LuxView.play.focus === "move" && t) h = icon("move") + "<span>Choisissez une case d'arrivée</span><button data-act=\"cancel\">Retour <kbd>Échap</kbd></button>";
    else if (state.phase === "playing" && !t && acting() && !busy && !phone()) h = "<span>Choisissez un de vos champions <kbd>Tab</kbd></span>";
    put("hud-hint", h, h ? "hud-hint on" : "hud-hint");
    $("hud").classList.toggle("asking", !!h);
  }

  /* ---------- champion observé ---------- */

  function foe() {
    var id = LuxView.play && LuxView.play.inspected, t = id && tokenById(id);
    if (!t || t.dead) { put("hud-foe", "", "panel"); return; }
    var c = charById(t.charId), hp = hpOf(t);
    put("hud-foe", '<button class="x" data-act="unsee" aria-label="Fermer">×</button><header>' + face(t.charId, t.player) + "<div><h3 style=\"--c:" + (CAST_COLORS[t.charId] || "#fff") + '">' + esc(c.name) + "<small>" + esc(roleLabel(c.role)) + (phone() ? "" : " · " + esc(teamLabel(t.player))) + "</small></h3>" + hpBar(hp, hpMax(t)) + "</div></header>" +
      '<p class="num"><b>' + hp + "</b> / " + hpMax(t) + " PV <span>⚔ " + previewDamage(t, null) + "</span><span>◎ " + c.range + "</span><span>➤ " + movementOf(t) + '</span></p><p class="fx">' + chips(t) + "</p>" +
      '<p class="abi">' + icon(t.charId) + "<b>" + esc(c.ability.name) + "</b>" + (t.cd > 0 ? "<em>dans " + t.cd + " tour(s)</em>" : "") + '</p><button class="more" data-act="card" data-c="' + t.charId + '" data-hp="' + t.hp + '" data-max="' + hpMax(t) + '">' + (phone() ? "Fiche" : "Fiche complète") + "</button>", "panel on");
    $("hud-foe").style.setProperty("--team", TEAM[t.player]);
  }

  /* ---------- journal, vues, outils ---------- */

  var open = null, eye = false;       // tiroir ouvert ; téléphone : choix de la caméra ouvert
  function drawer(n) { open = open === n ? null : n; refresh(); }

  function sides() {
    ["log", "help", "tools"].forEach(function (n) { $("hud-" + n).classList.toggle("on", open === n); });
    Array.prototype.forEach.call(document.querySelectorAll("#hud [data-act=drawer]"), function (b) { b.setAttribute("aria-expanded", String(open === b.dataset.n)); });
    $("hud").classList.toggle("sheet", !!open);
    Array.prototype.forEach.call($("hud-tabs").children, function (b) { b.setAttribute("aria-pressed", String(open === b.dataset.n)); });
    $("hud-views").classList.toggle("on", eye);
    $("hud-eye").setAttribute("aria-expanded", String(eye));
    if (open === "log") put("hud-loglist", (state.log || []).slice(-40).reverse().map(function (l) { return "<li><i>" + (l.turn || 0) + "</i>" + esc(l.msg) + "</li>"; }).join(""));
    Array.prototype.forEach.call(document.querySelectorAll("#hud [data-view]"), function (b) { var v = b.dataset.view, on = v === "top" ? LuxView.top : v === LuxView.mode && !(v === "tactical" && LuxView.top); b.setAttribute("aria-pressed", String(on)); });
    var st = $("stop-timer");
    st.disabled = !!lanMode || state.phase !== "playing" || !!state.winner;
    st.textContent = turnTimerHeld ? "Relancer le chronomètre" : "Arrêter le chronomètre pour ce tour";
    $("undo-btn").disabled = !undoStack.length || lanMode && lanRole === "client" || aiBlocksInput();
    $("next-turn").classList.toggle("go", LuxView.play && acting() && state.phase === "playing" && !LuxView.play.moves().length && !LuxView.play.targets.length && (state.activatedTokenIds || []).length > 0 && !busy);
    if (!acting() || busy) $("next-turn").disabled = true;
    $("hud-edit").classList.toggle("on", !!editMode);
    Array.prototype.forEach.call(document.querySelectorAll("#hud-edit [data-brush]"), function (b) { b.setAttribute("aria-pressed", String(LuxView.play && LuxView.play.brush === b.dataset.brush)); });
    var e = state.phase === "playing" && !state.winner && !lanMode && selected();
    $("hud-fix").hidden = !e;
    var L = LuxView.loading ? LuxView.loading() : { total: 0, done: 0 };
    put("hud-load", L.done < L.total ? "Entrée des champions " + L.done + "/" + L.total + '<i style="transform:scaleX(' + (L.done / L.total).toFixed(2) + ')"></i>' : "", L.done < L.total ? "on" : "");
  }

  /* ---------- messages ---------- */

  function toast(text, kind) {
    var box = $("hud-toasts"), last = box.lastElementChild;
    if (last && last.textContent === text) box.removeChild(last);
    var d = document.createElement("div"); d.className = "toast " + (kind || ""); d.textContent = text; box.appendChild(d);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(function () { replay(d, "out"); setTimeout(function () { d.remove(); }, 260); }, 2200 + text.length * 28);
  }

  /* Les refus de règle s'affichent dans le jeu, sans bloquer la page. */
  var nativeAlert = window.alert.bind(window);
  window.alert = function (text) {
    if (aiRunning) return;
    if (onBoardTab() && !document.querySelector("dialog[open]")) toast(String(text), "warn"); else nativeAlert(text);
  };

  /* ---------- étiquettes au-dessus des champions ---------- */

  var tagEls = {}, floats = [], aimed = {}, tagTop = 0;
  /* Cibles que l'on peut toucher maintenant, avec les dégâts annoncés. */
  function aim() {
    aimed = {};
    var P = LuxView.play, s = selected(); if (!P || !acting()) return;
    P.targets.forEach(function (c) {
      var t = state.tokens.find(function (k) { return !k.dead && k.x === c[0] && k.y === c[1]; }); if (!t) return;
      aimed[t.id] = !pendingAbility && s ? "−" + previewDamage(s, t) : t.player === state.turn ? "✚" : "◎";
    });
  }
  function tags(at, spot, hp) {
    var live = {}, box = $("hud-tags"), changed = false, spots = [];
    state.tokens.forEach(function (t) {
      if (t.dead) return;
      live[t.id] = true;
      var e = tagEls[t.id], v = hp(t.id), p = at(t.id), c;
      if (v !== null && shown[t.id] !== v) { shown[t.id] = v; changed = true; }
      if (!e) { e = tagEls[t.id] = document.createElement("div"); e.className = "tag3"; e.style.setProperty("--team", TEAM[t.player]); box.appendChild(e); e.sig = ""; }
      if (!p) { if (!e.off) { e.off = true; e.style.display = "none"; } return; }
      if (e.off) { e.off = false; e.style.display = ""; }
      c = charById(t.charId);
      var F = effects(t), sig = v + "|" + t.cd + "|" + F.map(function (f) { return f.c; }).join() + "|" + (aimed[t.id] || "");
      if (e.sig !== sig) { e.sig = sig; e.innerHTML = "<b>" + v + "</b>" + hpBar(v, hpMax(t)) + (F.length ? "<i>" + F.slice(0, 4).map(function (f) { return '<u class="' + f.c + '"></u>'; }).join("") + "</i>" : "") + (aimed[t.id] ? "<em>" + aimed[t.id] + "</em>" : ""); e.className = "tag3" + (aimed[t.id] ? t.player === state.turn ? " aim ally" : " aim" : ""); }
      var k = Math.max(phone() ? 1 : 0.72, Math.min(1.15, 15 / p.d));
      /* une étiquette ne passe jamais sous le bandeau */
      spots.push({ e: e, x: p.x, y: Math.max(p.y, tagTop), k: k, d: p.d });
    });
    /* deux étiquettes ne se recouvrent jamais : la plus lointaine passe au-dessus */
    var half = phone() ? 17 : 31;
    spots.sort(function (a, b) { return b.y - a.y; });
    spots.forEach(function (s, i) {
      for (var j = 0; j < i; j++) {
        var o = spots[j]; if (Math.abs(o.x - s.x) >= half * (o.k + s.k) || s.y <= o.y - 21 * o.k || s.y >= o.y + 21) continue;
        /* téléphone : contre le bandeau, il n'y a plus de place au-dessus ; elles se mettent côte à côte */
        if (phone() && o.y - 22 * o.k < tagTop - 8) { s.x = o.x + (s.x < o.x ? -1 : 1) * (o.e.offsetWidth * o.k + s.e.offsetWidth * s.k + 6) / 2; s.y = o.y; }
        else s.y = o.y - 22 * o.k;
      }
      s.e.style.transform = "translate(" + s.x.toFixed(1) + "px," + s.y.toFixed(1) + "px) translate(-50%,-100%) scale(" + s.k.toFixed(2) + ")";
    });
    Object.keys(tagEls).forEach(function (id) { if (!live[id]) { tagEls[id].remove(); delete tagEls[id]; delete shown[id]; } });
    for (var i = floats.length - 1; i >= 0; i--) {
      var f = floats[i], q = f.id ? at(f.id) : spot(f.x, f.y, f.z);
      if (q) f.last = q; else q = f.last;
      if (performance.now() - f.t > 1250) { f.e.remove(); floats.splice(i, 1); continue; }
      if (q) { f.e.style.transform = "translate(" + q.x.toFixed(1) + "px," + (q.y - 14).toFixed(1) + "px)"; f.e.style.visibility = ""; }
    }
    if (changed) { teams(); card(); foe(); }
  }
  function floating(o, n, by) {
    var e = document.createElement("div"); e.className = "float " + (n < 0 ? "bad" : "good"); e.innerHTML = "<b>" + (n > 0 ? "+" : "−") + Math.abs(n) + (by ? "<small>" + esc(by) + "</small>" : "") + "</b>"; e.style.visibility = "hidden";
    $("hud-tags").appendChild(e); o.e = e; o.t = performance.now(); floats.push(o);
  }

  /* ---------- survol ---------- */

  function hover(info, cell) {
    var h = "";
    if (info && info.hit !== undefined) {
      var n = info.token ? charById(info.token.charId).name : "Objectif " + info.objective;
      h = "<b>" + esc(n) + '</b><span class="cut">−' + info.hit + " PV</span><span>" + (info.left ? "reste " + info.left : "éliminé !") + "</span>" + (info.reflect ? '<span class="cut">renvoyé à l\'attaquant !</span>' : "");
      if (info.reflect) h = "<b>" + esc(n) + '</b><span class="cut">Reflet : le coup vous revient</span>';
    } else if (info && info.wall) h = "<b>Mur</b><span>l'attaquer le détruit</span>";
    else if (info && info.path) h = "<b>" + info.steps + "</b><span>case(s) sur " + info.budget + "</span>" + (info.fire ? '<span class="cut">feu : −' + info.fire + " PV</span>" : "");
    else if (info && info.token) { var t = info.token, c = charById(t.charId); h = "<b>" + esc(c.name) + "</b><span>" + hpOf(t) + "/" + hpMax(t) + " PV</span>" + chips(t); }
    else if (cell && !editMode) h = ground(cell);
    put("hud-tip", h, h ? "on" : "");
  }
  function ground(c) {
    if (isFire(c.x, c.y)) return "<b>Feu</b><span>1 dégât par passage et au début du tour</span>";
    if (isHealCell(c.x, c.y)) return "<b>Soin</b><span>+1 PV à l'arrêt</span>";
    if (isSpeedCell(c.x, c.y)) return "<b>Vitesse</b><span>double le mouvement restant</span>";
    if (isVoidCell(c.x, c.y)) return "<b>Vide</b><span>infranchissable</span>";
    return "";
  }

  /* ---------- commandes ---------- */

  function ability() {
    var t = selected(); if (!t) return;
    if (pendingAbility) { cancelPending(); return; }
    var A = abilityStatus(t);
    if (A.ready && acting() && !busy) useAbility(t.id); else toast(A.reason || "Patientez un instant.", "warn");
  }
  function focusOn(f) {
    if (!LuxView.play || pendingAbility) return;
    var t = selected(); if (!t) return;
    if (!(f === "move" ? LuxView.play.moves() : LuxView.play.strikes()).length) { toast(f === "move" ? "Ce champion ne peut plus se déplacer." : "Ce champion ne peut plus attaquer.", "warn"); return; }
    LuxView.play.setFocus(LuxView.play.focus === f ? null : f);
  }
  function cycle(step) {
    var P = LuxView.play; if (!P || pendingAbility || busy || state.phase !== "playing") return;
    var mine = acting(), team = mine ? state.turn : localTeam() || state.turn;
    var L = state.tokens.filter(function (t) { return t.player === team && !t.dead && (!mine || !(t.stunned > 0)); });
    if (!L.length) return;
    var i = L.findIndex(function (t) { return t.id === (mine ? selectedTokenId : LuxView.subject); }), t = L[(i + step + L.length) % L.length];
    if (mine) { if (t.id !== selectedTokenId) handleTokenClick(t); } else { LuxView.show(t.id); P.inspect(t.id); }
  }

  var ACT = {
    move: function () { focusOn("move"); },
    attack: function () { focusOn("attack"); },
    ability: ability,
    swap: function () { var t = selected(), S = t && swapStatus(t); if (S && S.ready) openSwapDialog(t.player, t); else if (S) toast(S.reason, "warn"); },
    cancel: function () { if (!cancelPending() && LuxView.play) LuxView.play.setFocus(null); },
    token: function (d) {
      var t = tokenById(d.id); if (!t || !LuxView.play) return;
      if (t.player === state.turn && acting() && state.phase === "playing" && !pendingAbility && !busy) { if (t.id !== selectedTokenId) LuxView.play.click({ x: t.x, y: t.y, edge: [1, 0] }); }
      else { LuxView.play.inspect(LuxView.play.inspected === t.id ? null : t.id); LuxView.show(t.id); }
    },
    enter: function (d) { var e = (state.reserve[d.p] || [])[+d.i]; if (e) fieldFromReserve(d.p, e); },
    card: function (d) { openCharDialog(charById(d.c), d.hp ? +d.hp : undefined, +d.max || undefined); },
    unsee: function () { LuxView.play.inspect(null); },
    view: function (d) { eye = false; LuxView.set(d.view); },
    drawer: function (d) { drawer(d.n); },
    /* téléphone */
    tab: function (d) { open = d.n; eye = false; },
    views: function () { eye = !eye; },
    close: function () { open = null; },
    home: function () { open = null; $("nav-home").click(); },
    brush: function (d) { LuxView.play.brush = d.brush; refresh(); },
    hp: function (d) { var t = selected(); if (t && !lanMode && acting()) changeHP(t.id, +d.n); },
    fullscreen: function () { toggleFullscreen(); }
  };

  function safe() {
    var H = $("hud"), W = H.clientWidth || 1, V = H.clientHeight || 1, wide = W > 900;
    /* téléphone : tout ce qui est hors de la barre du haut et du plateau de commandes ;
       couché, les commandes tiennent dans les coins que le plateau laisse libres */
    if (phone()) {
      var tray = $("hud-foot").getBoundingClientRect(), sides = $("hud-left").getBoundingClientRect();
      return W < V ? { top: Math.min(0.3, sides.bottom / V + 0.035), bottom: Math.min(0.4, (V - tray.top) / V + 0.005), left: 0.015, right: 0.015 } : LuxView.top ? { top: 0.14, bottom: 0.03, left: 0.02, right: 0.14 } : { top: 0.14, bottom: 0.03, left: 0.07, right: 0.07 };
    }
    /* bandeau et équipes en haut, barre d'action en bas */
    var top = $("hud-banner").getBoundingClientRect().bottom / V, foot = $("hud-foot").getBoundingClientRect(), L = $("hud-left").getBoundingClientRect(), R = $("hud-right").getBoundingClientRect();
    if (W < V) top = Math.max(top, L.bottom / V, R.bottom / V);
    /* la barre d'action occupe toujours la même place, choisie ou non */
    var bottom = Math.max((V - foot.top) / V, (W < V ? 222 : V < 520 ? 88 : 122) / V);
    return { top: Math.min(0.34, top + (V < 520 ? 0.07 : 0.03)), bottom: Math.min(0.34, bottom + 0.01), left: wide ? L.width / W * 0.55 : 0.02, right: wide ? R.width / W * 0.55 : W < V ? 0.02 : 0.06 };
  }

  /* ---------- rafraîchissement ---------- */

  var lastTurn = null;
  function refresh() {
    if (!onBoardTab() || !window.LuxView) return;
    aim(); banner(); tagTop = Math.round(safe().top * $("hud").clientHeight) + 14; teams(); card(); squad(); hint(); foe(); sides();
    if (state.phase === "playing" && !state.winner && lastTurn !== state.turn + state.turnCount) {
      if (lastTurn !== null) {
        var c = $("hud-call"); replay($("hud-banner"), "pop");
        /* téléphone : l'annonce passe un instant sur le plateau */
        if (phone() && !tutorial) { c.textContent = $("hud-turn").firstChild.textContent; c.style.setProperty("--team", TEAM[state.turn]); replay(c, "on"); }
      }
      lastTurn = state.turn + state.turnCount;
      if (phone() && LuxView.play && LuxView.play.inspected) LuxView.play.inspect(null);      // la fiche laisse voir le plateau
    }
  }

  function init() {
    var hud = $("hud"); if (!hud) return;
    Array.prototype.forEach.call(hud.querySelectorAll("[data-icon]"), function (e) { e.insertAdjacentHTML("afterbegin", icon(e.dataset.icon)); });
    hud.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
      if (ACT[b.dataset.act]) ACT[b.dataset.act](b.dataset);
      b.blur(); refresh();
    });
    document.addEventListener("pointerdown", function (e) { if (eye && !e.target.closest("#hud-views, #hud-eye")) { eye = false; refresh(); } });
    $("stop-timer").addEventListener("click", function () { holdTurnTimer(!turnTimerHeld); refresh(); });
    function option(id, key, set, on) {
      var c = $(id), v = localStorage.getItem(key); c.checked = v === null ? on : v === "1"; set(c.checked);
      c.addEventListener("change", function () { localStorage.setItem(key, c.checked ? "1" : "0"); set(c.checked); });
    }
    option("opt-assist", "luxeriaCamAssist", function (v) { LuxView.options.assist = v; }, true);
    option("opt-cine", "luxeriaCinematics", function (v) { LuxView.options.cine = v; }, true);
    option("opt-quality", "luxeriaAutoQuality", LuxView.autoQuality, true);

    document.addEventListener("luxeria:anim", function (e) {
      if (!onBoardTab()) return;
      var k = e.detail && e.detail.kind;
      if (k === "special" && e.detail.phase !== "release") replay(document.querySelector("#hud-slots .gold"), "cast");
    });

    document.addEventListener("keydown", function (e) {
      if (!onBoardTab() || e.ctrlKey || e.metaKey || e.altKey || e.repeat || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || document.querySelector("dialog[open]")) return;
      var k = e.key.toLowerCase(), act = { Digit1: "move", Digit2: "attack", Digit3: "ability", Numpad1: "move", Numpad2: "attack", Numpad3: "ability" }[e.code], v = { v: "first", c: "close", t: "tactical", g: "top" }[k];
      if (act) ACT[act]();
      else if (v) LuxView.set(v !== "tactical" && v !== "top" && LuxView.mode === v ? "tactical" : v);
      else if (k === "tab") cycle(e.shiftKey ? -1 : 1);
      else if (k === "h") drawer("help");
      else if (k === "j") drawer("log");
      else if (k === "escape" && (open || LuxView.play && (LuxView.play.focus || LuxView.play.inspected))) {
        if (open) open = null; else if (LuxView.play.focus) LuxView.play.setFocus(null); else LuxView.play.inspect(null);
        e.stopImmediatePropagation();
      } else return;
      e.preventDefault(); refresh();
    }, true);
    document.addEventListener("fullscreenchange", refresh);
    document.addEventListener("luxeria:device", refresh);
    window.addEventListener("resize", refresh);
    document.addEventListener("luxeria:online", refresh);
  }

  window.LuxHud = {
    refresh: refresh, toast: toast, tags: tags, hover: hover, safe: safe, icon: icon, path: function (n) { return ICON[n] || ICON.passive; }, drawer: drawer,
    float: function (id, n, by) { floating({ id: id }, n, by); },
    floatAt: function (x, y, z, n) { floating({ x: x, y: y, z: z }, n); }
  };
  init();
})();
