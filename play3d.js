/* =========================================================================
   Luxeria — jouer sur le plateau 3D
   -------------------------------------------------------------------------
   Cases colorées, trajet, survol, clics, éditeur de terrain et commandes de
   caméra. Aucune règle ici : les zones affichées reprennent les fonctions de
   app.js, et chaque choix lui est transmis (cellClick, handleTokenClick…).
   ========================================================================= */
(function () {
  "use strict";

  var COL = { move: 0x35d0a0, attack: 0xff4d4d, place: 0xf6c24b, zone: 0x9a7bff, ally: 0x5dff9e, danger: 0xff8a2a, path: 0xeafcff, foe: 0x8fb4d8 };

  /* g : outils de game3d.js (scène, conversions, vue, pions affichés) */
  function create(g) {
    var THREE = g.THREE, root = new THREE.Group(), hoverRoot = new THREE.Group(), layers = {}, textures = {};
    var hover = null, focus = null, brush = "wall", inspected = null, sig = "", dirtyHover = false, held = {}, lastSel = null;
    var plane = new THREE.PlaneGeometry(0.93, 0.93).rotateX(-Math.PI / 2), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3();
    g.world.add(root, hoverRoot);

    /* ---------- textures des cases ---------- */

    function tex(kind) {
      if (textures[kind]) return textures[kind];
      var c = document.createElement("canvas"); c.width = c.height = 128;
      var x = c.getContext("2d"), W = "rgba(255,255,255,";
      function box(i, r) { x.beginPath(); if (x.roundRect) x.roundRect(i, i, 128 - 2 * i, 128 - 2 * i, r); else x.rect(i, i, 128 - 2 * i, 128 - 2 * i); }
      function hatch(a, step, w) { x.save(); box(6, 14); x.clip(); x.strokeStyle = W + a + ")"; x.lineWidth = w; for (var i = -128; i < 128; i += step) { x.beginPath(); x.moveTo(i, 128); x.lineTo(i + 128, 0); x.stroke(); } x.restore(); }
      if (kind === "fill") { x.fillStyle = W + "0.5)"; box(4, 16); x.fill(); x.strokeStyle = W + "1)"; x.lineWidth = 7; box(8, 14); x.stroke(); }
      if (kind === "range") { x.fillStyle = W + "0.22)"; box(4, 16); x.fill(); x.strokeStyle = W + "0.7)"; x.lineWidth = 4; box(8, 14); x.stroke(); }
      if (kind === "hatch") { hatch(0.75, 26, 8); x.strokeStyle = W + "0.8)"; x.lineWidth = 4; box(8, 14); x.stroke(); }
      if (kind === "target") {
        x.fillStyle = W + "0.55)"; box(6, 14); x.fill(); x.strokeStyle = W + "1)"; x.lineWidth = 15; x.lineCap = "round";
        [[0, 0, 1, 1], [1, 0, -1, 1], [0, 1, 1, -1], [1, 1, -1, -1]].forEach(function (k) { var a = 10 + k[0] * 108, b = 10 + k[1] * 108; x.beginPath(); x.moveTo(a + k[2] * 34, b); x.lineTo(a, b); x.lineTo(a, b + k[3] * 34); x.stroke(); });
      }
      if (kind === "step") { x.fillStyle = W + "1)"; x.beginPath(); x.moveTo(64, 26); x.lineTo(98, 82); x.lineTo(64, 66); x.lineTo(30, 82); x.closePath(); x.fill(); }
      if (kind === "hover") { x.strokeStyle = W + "1)"; x.lineWidth = 6; box(5, 16); x.stroke(); }
      var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
      return textures[kind] = t;
    }

    /* Une nappe par teinte, réutilisée : seules les positions changent. */
    function layer(parent, name, kind, color, opacity, y, pulse) {
      var l = layers[name];
      if (!l) {
        l = layers[name] = new THREE.InstancedMesh(plane, new THREE.MeshBasicMaterial({ map: tex(kind), color: g.lin(color), toneMapped: false, transparent: true, opacity: opacity, depthWrite: false }), 256);
        l.frustumCulled = false; l.count = 0; l.visible = false; l.position.y = y; l.renderOrder = 2 + y; l.userData = { o: opacity, pulse: pulse || 0 };
        parent.add(l);
      }
      return l;
    }
    function put(l, cells, turn) {
      l.count = Math.min(256, cells.length); l.visible = l.count > 0;
      for (var i = 0; i < l.count; i++) { var p = g.cellPos(cells[i][0], cells[i][1]); l.setMatrixAt(i, turn ? M.compose(P.set(p.x, 0, p.z), Q.setFromAxisAngle(UP, turn(i)), ONE) : M.makeTranslation(p.x, 0, p.z)); }
      l.instanceMatrix.needsUpdate = true;
    }

    /* anneau du champion choisi : il le suit pendant ses déplacements */
    var ringMat = new THREE.MeshBasicMaterial({ color: g.lin(0xffd36b), toneMapped: false, transparent: true, opacity: 0.95, depthWrite: false });
    var ring = new THREE.Group(), arcs = new THREE.Mesh(new THREE.RingGeometry(0.47, 0.53, 40, 1, 0, 2.1).rotateX(-Math.PI / 2), ringMat), arc2 = arcs.clone(), gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.075), ringMat);
    arc2.rotation.y = Math.PI; gem.scale.y = 1.5; ring.add(arcs, arc2, gem); ring.position.y = 0.128; ring.visible = false; root.add(ring);
    var foeRing = new THREE.Mesh(new THREE.RingGeometry(0.47, 0.51, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: g.lin(0xdfefff), toneMapped: false, transparent: true, opacity: 0.8, depthWrite: false }));
    foeRing.position.y = 0.127; foeRing.visible = false; root.add(foeRing);

    /* ---------- lecture de l'état ---------- */

    function all(f) { var o = [], s = g.size(); for (var y = 0; y < s.rows; y++) for (var x = 0; x < s.cols; x++) if (f(x, y)) o.push([x, y]); return o; }
    function tokenOn(x, y) { return state.tokens.find(function (t) { return !t.dead && t.x === x && t.y === y; }) || null; }
    function at(t) { return [t.x, t.y]; }
    function mine() { return !aiBlocksInput() && lanIsActingPlayer(); }
    function selected() { var t = selectedTokenId ? tokenById(selectedTokenId) : null; return t && !t.dead ? t : null; }

    /* Cases encore utiles : une capacité lancée clôt les déplacements et les
       attaques du champion, une attaque clôt les attaques. */
    function moves() { var t = selected(); return t && !t.abilityUsed && !(t.hasMoved && t.hasAttacked) ? reachable : []; }
    function strikes() { var t = selected(); return t && !t.abilityUsed && !t.hasAttacked ? attackCells : []; }

    /* Ce qu'une attaque toucherait sur cette case : champion, objectif ou mur. */
    function attackTarget(sel, x, y) {
      if (!sel || !has(strikes(), x, y)) return null;
      var t = tokenOn(x, y);
      if (t) return t.player !== sel.player ? { token: t } : null;
      if (!noReserveMode()) { var o = objectiveDef(turnOfOther(sel.player)); if (o.x === x && o.y === y) return { objective: turnOfOther(sel.player) }; }
      if (state.walls.some(function (w) { return w.x === x && w.y === y; }) || firstArkWallOnLine(sel.x, sel.y, x, y, charById(sel.charId).range)) return { wall: true };
      return null;
    }

    /* Zones de la capacité en préparation : portée, cibles valides, cases libres. */
    function pendingZones() {
      var pa = pendingAbility, T = pa && tokenById(pa.tokenId), z = { zone: [], target: [], ally: [], place: [] };
      if (!T) return z;
      var foes = state.tokens.filter(function (t) { return !t.dead && t.player !== T.player; }), obj = noReserveMode() ? null : objectiveDef(turnOfOther(T.player));
      function shot(x, y) { return hasClearLoS(T.x, T.y, x, y) && !inGuardZone(T.x, T.y) && !inGuardZone(x, y) && !lineCrossesGuardZone(T.x, T.y, x, y); }
      function line(x, y, a, b) { var dx = Math.abs(x - T.x), dy = Math.abs(y - T.y), d = Math.max(dx, dy); return (!dx || !dy) && d >= a && d <= b; }
      function aim(ok) { z.zone = all(ok); z.target = z.zone.filter(function (c) { return foes.some(function (t) { return t.x === c[0] && t.y === c[1]; }) || (obj && obj.x === c[0] && obj.y === c[1]); }); }
      if (pa.type === "ark") z.place = all(function (x, y) { return line(x, y, 1, 1) && !edgeWalled(T.x, T.y, x, y) && !objectiveCellAt(x, y); });
      else if (pa.type === "fakie") z.target = foes.filter(function (t) { return !inGuardDome(t); }).map(at);
      else if (pa.type === "dicrum") aim(function (x, y) { return line(x, y, 5, 5) && shot(x, y); });
      else if (pa.type === "se7en") aim(function (x, y) { return line(x, y, 1, 2) && shot(x, y); });
      else if (pa.type === "ranium") { aim(function (x, y) { return line(x, y, 1, 1) && hasClearLoS(T.x, T.y, x, y); }); z.target = z.target.filter(function (c) { return tokenOn(c[0], c[1]); }); }
      else if (pa.type === "scrab") { z.zone = all(function (x, y) { return inScrabGelZone(T.x, T.y, x, y); }); z.target = foes.filter(function (t) { return pa.targets.indexOf(t.id) >= 0; }).map(at); }
      else if (pa.type === "calix") { if (pa.cellType) z.place = all(function (x, y) { return !calixPlaceBlock(x, y, T.player, T); }); }
      else if (pa.type === "cazou") {
        if (pa.selected) z.place = all(function (x, y) { return cazouDestInRange9(T, x, y) && cazouCellFree(x, y, T.player); });
        else { z.zone = all(function (x, y) { return cazouInRange5(T, { x: x, y: y }); }); z.target = foes.filter(function (t) { return cazouInRange5(T, t) && !inGuardDome(t); }).map(at); }
      }
      else if (pa.targets) z.ally = pa.targets.map(tokenById).filter(Boolean).map(at);
      return z;
    }

    var zones = null, targets = [];
    function has(list, x, y) { return !!list && list.some(function (c) { return c[0] === x && c[1] === y; }); }

    /* Un clic ici aurait-il un effet ? */
    function actionable(x, y) {
      if (editMode) return true;
      if (busy || state.winner || !mine() && !canPlaceSpawn()) return false;
      if (pendingSpawn) return spawnChoiceAt(x, y);
      if (state.phase === "placement") return cellPlaceable(x, y) && (!lanMode || inSpawnZone(lanLocalTeam(), x, y));
      if (pendingAbility) return !!zones && (has(zones.target, x, y) || has(zones.ally, x, y) || has(zones.place, x, y));
      if (focus !== "attack" && has(moves(), x, y)) return true;
      return focus !== "move" && !!attackTarget(selected(), x, y);
    }

    /* Zone qui sert maintenant : le champion choisi et les cases que son action peut
       viser, 7 × 7 au moins. null : tout le plateau ; undefined : ne rien changer. */
    function area() {
      var sel = selected(), s = g.size(), x0, x1, y0, y1;
      if (busy) return undefined;
      if (!sel || !mine() || state.phase !== "playing" || state.winner || editMode || pendingSpawn) return null;
      [at(sel)].concat(zones ? zones.zone.concat(zones.target, zones.ally, zones.place) : moves().concat(strikes())).forEach(function (c, i) {
        x0 = i ? Math.min(x0, c[0]) : c[0]; x1 = i ? Math.max(x1, c[0]) : c[0]; y0 = i ? Math.min(y0, c[1]) : c[1]; y1 = i ? Math.max(y1, c[1]) : c[1];
      });
      function wide(a, b, n) { var m = Math.max(0, 7 - (b - a + 1)), lo = Math.max(0, Math.min(n - Math.min(n, b - a + 1 + m), a - Math.floor(m / 2))); return [lo, Math.min(n - 1, Math.max(b, lo + b - a + m))]; }
      var X = wide(x0, x1, s.cols), Y = wide(y0, y1, s.rows), A = g.cellPos(X[0], Y[0]), B = g.cellPos(X[1], Y[1]);
      return { x0: A.x - 0.7, x1: B.x + 0.7, z0: A.z - 0.7, z1: B.z + 0.7 };
    }

    /* ---------- cases colorées ---------- */

    function signature() {
      return [state.phase, state.placingPlayer, state.placingStage, state.turn, state.turnCount, state.shrinkStep, state.mapName, selectedTokenId, focus, inspected, editMode, busy, !!state.winner,
        JSON.stringify([moves(), strikes(), pendingAbility, pendingSpawn, state.placement]),
        state.tokens.map(function (t) { return t.id + t.x + "," + t.y + (t.dead ? "x" : ""); }).join(";"), g.staticSig()].join("|");
    }

    function refresh(force) {
      var s = signature();
      if (!force && s === sig) return;
      sig = s;
      if (selectedTokenId !== lastSel) { lastSel = selectedTokenId; focus = null; }
      var I = inspected ? tokenById(inspected) : null;
      if (inspected && (!I || I.dead)) inspected = I = null;
      zones = pendingAbility ? pendingZones() : null;
      var sel = selected(), place = [], move = [], range = [], hit = [], foeMove = [], foeHit = [], danger = [];
      if (editMode) { /* le terrain seul */ }
      else if (state.phase === "placement") { if (!aiBlocksInput()) place = all(function (x, y) { return cellPlaceable(x, y) && (!lanMode || inSpawnZone(lanLocalTeam(), x, y)); }); }
      else if (pendingSpawn) place = all(spawnChoiceAt);
      else if (zones) place = zones.place;
      else if (!state.winner) {
        if (focus !== "attack") move = moves();
        if (focus !== "move") strikes().forEach(function (c) { (attackTarget(sel, c[0], c[1]) ? hit : range).push(c); });
        if (focus !== "attack") range = range.filter(function (c) { return !has(move, c[0], c[1]); });
        if (I && I !== sel) { foeMove = reachableFrom(I.x, I.y, movementOf(I), I.player); foeHit = attackCellsOf(I); }
      }
      if (state.phase === "playing" && !state.winner && !editMode) { var D = dangerCellSet(); if (D.size) danger = all(function (x, y) { return D.has(x + "," + y) && !isBurned(x, y); }); }
      targets = zones ? zones.target.concat(zones.ally) : hit;
      put(layer(root, "danger", "hatch", COL.danger, 0.5, 0.114, 1), danger);
      put(layer(root, "foeMove", "range", COL.foe, 0.5, 0.115), foeMove);
      put(layer(root, "foeHit", "range", COL.attack, 0.55, 0.116), foeHit);
      put(layer(root, "zone", "range", COL.zone, 0.9, 0.117), zones ? zones.zone : []);
      put(layer(root, "move", "fill", COL.move, 0.92, 0.118), move);
      put(layer(root, "range", "range", COL.attack, 0.75, 0.12), range);
      /* cases de départ : couleur de l'équipe qui pose ; ailleurs, doré */
      var spawning = state.phase === "placement" || pendingSpawn;
      [""].concat(TEAMS).forEach(function (p) {
        put(layer(root, "place" + p, "fill", p ? parseInt(TEAM_COLORS[p].slice(1), 16) : COL.place, 0.85, 0.121, 1), place.filter(function (c) {
          return (spawning && TEAMS.find(function (q) { return inSpawnZone(q, c[0], c[1]); }) || "") === p;
        }));
      });
      put(layer(root, "hit", "target", COL.attack, 1, 0.15, 1), zones ? zones.target : hit);
      put(layer(root, "ally", "target", COL.ally, 1, 0.15, 1), zones ? zones.ally : []);
      dirtyHover = true;
    }

    /* ---------- survol : trajet, cadre et info-bulle ---------- */

    function hoverInfo(h) {
      if (!h || editMode) return null;
      var t = tokenOn(h.x, h.y), sel = selected(), path;
      if (pendingAbility || pendingSpawn || state.phase !== "playing") return t ? { token: t } : null;
      var A = actionable(h.x, h.y) && attackTarget(sel, h.x, h.y);
      if (A) {
        var d = previewDamage(sel, A.token || null);
        if (A.token) return { token: A.token, hit: d, left: Math.max(0, A.token.hp - d), reflect: !!(A.token.buffs && A.token.buffs.vini && d > 0) };
        if (A.objective) return { objective: A.objective, hit: d, left: Math.max(0, state.objectives[A.objective] - d) };
        if (!has(moves(), h.x, h.y) || focus === "attack") return { wall: true };
      }
      path = focus !== "attack" && mine() ? previewPath(h.x, h.y) : null;
      if (path) return { path: path, steps: path.length, budget: movementBudget(sel), fire: path.filter(function (c) { return isFire(c[0], c[1]); }).length };
      return t ? { token: t } : null;
    }

    function refreshHover() {
      dirtyHover = false;
      var info = hoverInfo(hover), path = info && info.path || [], sel = selected();
      function turn(i) { var a = i ? path[i - 1] : at(sel), b = path[i]; return Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])); }
      var fire = [], cool = [];
      path.forEach(function (c, i) { (isFire(c[0], c[1]) ? fire : cool).push(i); });
      [["path", COL.path, cool], ["pathFire", COL.danger, fire]].forEach(function (k) {
        put(layer(hoverRoot, k[0], "step", k[1], 1, 0.13), k[2].map(function (i) { return path[i]; }), function (i) { return turn(k[2][i]); });
      });
      var edge = editMode && brush === "wall" && hover && hover.edge;
      put(layer(hoverRoot, "hover", "hover", 0xffffff, 0.8, 0.126), hover && !edge ? [[hover.x, hover.y]] : []);
      bar.visible = !!edge;
      if (edge) { var p = g.cellPos(hover.x, hover.y); bar.position.set(p.x + edge[0] / 2, 0.3, p.z + edge[1] / 2); bar.rotation.y = edge[0] ? Math.PI / 2 : 0; }
      g.canvas.style.cursor = hover && actionable(hover.x, hover.y) ? "pointer" : "";
      if (window.LuxHud) LuxHud.hover(info, hover);
    }
    var bar = new THREE.Mesh(new THREE.BoxGeometry(1, 0.42, 0.12), new THREE.MeshBasicMaterial({ color: g.lin(COL.place), toneMapped: false, transparent: true, opacity: 0.75 }));
    bar.visible = false; hoverRoot.add(bar);

    /* ---------- pointage ---------- */

    var ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), a0 = new THREE.Vector3(), a1 = new THREE.Vector3(), hitP = new THREE.Vector3(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.12);

    /* champions que traverse le rayon en cours : q, écart à leur axe ; d, distance à l'œil */
    function bodies(rad) {
      var out = [];
      Object.keys(g.tokens).forEach(function (id) {
        var m = g.tokens[id], t = tokenById(id), q; if (m.dying || !t || t.dead || !m.g.visible) return;
        a0.set(m.g.position.x, 0.2, m.g.position.z); a1.set(m.g.position.x, g.heightOf(m) - 0.1, m.g.position.z);
        q = ray.ray.distanceSqToSegment(a0, a1, hitP);
        if (q <= rad * rad) out.push({ id: id, x: t.x, y: t.y, q: Math.sqrt(q), d: hitP.distanceTo(g.camera.position) });
      });
      return out;
    }

    function pick(cx, cy, finger) {
      var r = g.canvas.getBoundingClientRect(), s = g.size(), h = null, body = null;
      if (!r.width || !r.height) return null;
      ndc.set(((cx - r.left) / r.width) * 2 - 1, 1 - ((cy - r.top) / r.height) * 2); ray.setFromCamera(ndc, g.camera);
      if (ray.ray.intersectPlane(ground, hitP)) {
        var fx = hitP.x - s.ox + 0.5, fy = hitP.z - s.oz + 0.5, x = Math.floor(fx), y = Math.floor(fy);
        if (x >= 0 && y >= 0 && x < s.cols && y < s.rows) {
          var u = fx - x - 0.5, v = fy - y - 0.5;
          h = { x: x, y: y, edge: Math.abs(u) > Math.abs(v) ? [Math.sign(u) || 1, 0] : [0, Math.sign(v) || 1] };
        }
      }
      if (editMode || g.rig.tac.topView && g.rig.mode === "tactical") return h;
      /* viser le corps d'un champion choisit sa case, sans gêner les cases utiles */
      var near = g.rig.mode !== "tactical", rad = near ? 0.36 : finger ? 0.33 : 0.27;
      bodies(rad).forEach(function (b) { if (!body || b.d < body.d) body = b; });
      if (!body) return h;
      if (near || !h) return body;
      /* leçon : le champion demandé passe avant la case verte cachée derrière lui */
      if (tutorial && window.LuxTuto && LuxTuto.wants(body.x, body.y)) return body;
      if (tutorial && window.LuxTuto && LuxTuto.wantsCell(h.x, h.y)) return h;
      return actionable(h.x, h.y) || tokenOn(h.x, h.y) ? h : body;
    }

    /* Un doigt ne survole pas avant d'agir. Posé en plein sur un champion, il veut ce
       champion, et non la case qu'il cache ; à côté d'une case utile, il voulait cette case.
       Moins d'une demi-case, pour ne jamais agir à la place d'une case neutre. */
    function touchPick(cx, cy) {
      var h = pick(cx, cy, true), good = !!h && actionable(h.x, h.y), i, a, n, b;
      if (editMode || h && tutorial && window.LuxTuto && (LuxTuto.wants(h.x, h.y) || LuxTuto.wantsCell(h.x, h.y))) return h;
      if (g.rig.mode === "tactical" && !g.rig.tac.topView) {
        b = bodies(0.33).filter(function (k) { return k.id !== selectedTokenId; }).sort(function (k, l) { return Math.max(0.12, k.q) - Math.max(0.12, l.q) || k.d - l.d; })[0];
        if (b && (b.q < 0.2 || !good) && (actionable(b.x, b.y) || !pendingAbility && !canPlaceSpawn() && state.phase !== "placement")) return b;
      }
      if (h && (good || tokenOn(h.x, h.y))) return h;
      for (i = 0; i < 8; i++) {
        a = i * Math.PI / 4; n = pick(cx + 9 * Math.cos(a), cy + 9 * Math.sin(a), true);
        if (n && actionable(n.x, n.y)) return n;
      }
      return h;
    }

    /* ---------- clics ---------- */

    function say(text, kind) { if (window.LuxHud) LuxHud.toast(text, kind || "info"); }
    function inspect(id) { inspected = id; sig = ""; if (window.LuxHud) LuxHud.refresh(); }

    function paint(h) {
      if (brush === "wall") toggleEditWall(h.x, h.y, h.x + h.edge[0], h.y + h.edge[1]);
      else if (brush === "fire") toggleEditFire(h.x, h.y);
      else toggleEditCellList(brush, h.x, h.y);
    }

    function click(h) {
      if (editMode) { paint(h); return; }
      var x = h.x, y = h.y, t = tokenOn(x, y), sel = selected();
      if (busy) return;
      if (canPlaceSpawn()) {
        if (spawnChoiceAt(x, y)) cellClick(x, y); else say("Choisissez une case éclairée pour poser ce champion.");
        return;
      }
      if (state.winner) { if (t) inspect(t.id); return; }
      if (!mine()) { if (t) inspect(t.id); else { inspect(null); say(state.phase === "placement" ? "L'autre équipe place ses champions." : "Ce n'est pas votre tour."); } return; }
      if (state.phase === "placement") {
        if (t) inspect(t.id);
        else if (actionable(x, y)) cellClick(x, y);
        else say("Choisissez une case éclairée de votre zone de départ.");
        return;
      }
      if (pendingAbility) { cellClick(x, y); return; }        // app.js explique tout refus
      if (actionable(x, y)) {
        inspect(null);
        /* case à la fois atteignable et attaquable : l'action choisie l'emporte */
        if (focus === "attack") attackAt(x, y); else cellClick(x, y);
        return;
      }
      if (t && t.player === state.turn) {
        inspect(null);
        if ((t.stunned || 0) > 0) { inspect(t.id); say(charById(t.charId).name + " est immobilisé pour ce tour."); return; }
        if (t !== sel) handleTokenClick(t);
        return;
      }
      if (t) { inspect(inspected === t.id ? null : t.id); return; }
      if (sel && has(strikes(), x, y) && focus !== "move") { say("Aucune cible sur cette case."); return; }
      if (sel && focus) { setFocus(null); return; }
      inspect(null);
      if (sel) cellClick(x, y);                                // case neutre : app.js désélectionne
    }

    function setFocus(f) { lastSel = selectedTokenId; focus = f && selected() ? f : null; sig = ""; refresh(); if (window.LuxHud) LuxHud.refresh(); }

    /* ---------- souris, doigts, clavier ---------- */

    function bind() {
      var dom = g.canvas, pts = {}, drag = null, hold = 0;
      function ids() { return Object.keys(pts); }
      dom.addEventListener("contextmenu", function (e) { e.preventDefault(); });
      dom.addEventListener("pointerdown", function (e) {
        if (g.skipCine()) return;
        pts[e.pointerId] = { x: e.clientX, y: e.clientY };
        try { dom.setPointerCapture(e.pointerId); } catch (err) { /* pointeur déjà relâché */ }
        drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: ids().length > 1, pan: e.button === 1 || e.button === 2 || e.shiftKey, t: performance.now() };
        /* appui long : trajet, dégâts et effet des cases se lisent sous le doigt, sans agir */
        clearTimeout(hold);
        if (e.pointerType === "touch" && !drag.moved && !editMode) hold = setTimeout(function () {
          if (!drag || drag.moved || ids().length !== 1) return;
          drag.look = true; setHover(touchPick(drag.x, drag.y));
          if (navigator.vibrate) navigator.vibrate(12);
        }, 340);
      });
      dom.addEventListener("pointermove", function (e) {
        if (pts[e.pointerId]) { pts[e.pointerId].x = e.clientX; pts[e.pointerId].y = e.clientY; }
        var I = ids();
        if (I.length === 2 && drag) {
          /* deux doigts : écarter pour zoomer, glisser pour déplacer la vue */
          var a = pts[I[0]], b = pts[I[1]], d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
          if (drag.pinch) { g.rig.zoom(drag.pinch / d); if (g.rig.mode === "tactical") g.rig.pan(mx - drag.mx, my - drag.my); }
          drag.pinch = d; drag.mx = mx; drag.my = my; drag.moved = true;
          return;
        }
        if (!drag) { if (e.pointerType !== "touch") setHover(pick(e.clientX, e.clientY)); return; }
        if (drag.look) { setHover(touchPick(e.clientX, e.clientY)); return; }
        if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > (e.pointerType === "touch" ? 10 : 6)) drag.moved = true;
        if (!drag.moved) return;
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
        if (drag.pan) g.rig.pan(dx, dy); else g.rig.rotate(dx, dy);
        dom.style.cursor = "grabbing";
      });
      function end(e) {
        if (!pts[e.pointerId]) return;
        delete pts[e.pointerId];
        clearTimeout(hold);
        if (drag && drag.look) setHover(null);
        else if (e.type === "pointerup" && drag && !drag.moved && e.button === 0 && performance.now() - drag.t < 800) {
          var h = e.pointerType === "touch" ? touchPick(e.clientX, e.clientY) : pick(e.clientX, e.clientY);
          setHover(e.pointerType === "touch" ? null : h);
          if (h) { try { click(h); } catch (err) { console.error(err); } g.sync(true); }
        }
        if (!ids().length) { drag = null; dirtyHover = true; } else if (drag) drag.pinch = 0;
      }
      dom.addEventListener("pointerup", end);
      dom.addEventListener("pointercancel", end);
      dom.addEventListener("pointerleave", function () { if (!drag) setHover(null); });
      dom.addEventListener("wheel", function (e) {
        e.preventDefault();
        var px = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY, h = g.rig.mode === "tactical" ? pick(e.clientX, e.clientY) : null;
        g.rig.zoom(Math.pow(1.0016, LuxCamera.clamp(px, -240, 240)), h ? g.cellPos(h.x, h.y) : null);
      }, { passive: false });
      document.addEventListener("keydown", function (e) { if (/^Arrow|^[+=\-]$/.test(e.key) && g.active() && !typing(e)) { held[e.key] = true; e.preventDefault(); } });
      document.addEventListener("keyup", function (e) { delete held[e.key]; });
      window.addEventListener("blur", function () { held = {}; pts = {}; drag = null; });
    }
    function typing(e) { return e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || !!document.querySelector("dialog[open]"); }

    function setHover(h) {
      if (!!h === !!hover && (!h || h.x === hover.x && h.y === hover.y && (!editMode || String(h.edge) === String(hover.edge)))) return;
      hover = h; dirtyHover = true;
    }

    function tick(dt, t) {
      var x = (held.ArrowLeft ? 1 : 0) - (held.ArrowRight ? 1 : 0), y = (held.ArrowUp ? 1 : 0) - (held.ArrowDown ? 1 : 0), z = (held["-"] ? 1 : 0) - (held["+"] || held["="] ? 1 : 0);
      if (x || y) g.rig.rotate(x * dt * 330, y * dt * 260);
      if (z) g.rig.zoom(Math.exp(z * dt * 1.3));
      if (dirtyHover) refreshHover();
      var cine = !!g.cine(), k = 0.5 + 0.5 * Math.sin(t * 4);
      root.visible = hoverRoot.visible = !cine;
      Object.keys(layers).forEach(function (n) { var l = layers[n]; if (l.visible && l.userData.pulse) l.material.opacity = l.userData.o * (0.68 + 0.32 * k); });
      var S = selectedTokenId && g.tokens[selectedTokenId], I = inspected && g.tokens[inspected];
      ring.visible = !!S && !S.dying && !editMode;
      if (ring.visible) {
        ring.position.x = S.g.position.x; ring.position.z = S.g.position.z; arcs.rotation.y = t * 0.9; arc2.rotation.y = arcs.rotation.y + Math.PI;
        gem.visible = S.g.visible; gem.position.y = g.heightOf(S) + 0.5 + 0.04 * Math.sin(t * 3); gem.rotation.y = t * 1.6;
        var near = Math.min(1, g.camera.position.distanceTo(S.g.position) / 13); gem.scale.set(near, near * 1.5, near);
      }
      /* en ligne : la case demandée répond tout de suite, avant le serveur */
      if (sent) {
        var age = t - sent.t; if (!sent.t) { sent.t = t; age = 0; }
        if (age > 0.25 && !onlineWaiting() || age > 4) sent = null;
      }
      sentRing.visible = !!sent;
      if (sent) { var sp = g.cellPos(sent.x, sent.y); sentRing.position.set(sp.x, 0.16, sp.z); sentRing.rotation.y = t * 5; sentRing.scale.setScalar(1 + 0.08 * Math.sin(t * 9)); }
      foeRing.visible = !!I && !I.dying && I !== S;
      if (foeRing.visible) { foeRing.position.x = I.g.position.x; foeRing.position.z = I.g.position.z; }
    }

    var sent = null, sentRing = new THREE.Mesh(new THREE.RingGeometry(0.33, 0.41, 24, 1, 0, 4.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, toneMapped: false }));
    sentRing.visible = false; sentRing.renderOrder = 9; sentRing.raycast = function () {}; root.add(sentRing);
    document.addEventListener("luxeria:sent", function (e) { var a = e.detail; if (a.kind === "cell" || a.kind === "attack") sent = { x: a.x, y: a.y, t: 0 }; });

    bind();
    return {
      refresh: refresh, area: area, tick: tick, click: click, pick: pick, setFocus: setFocus, inspect: inspect, actionable: actionable, moves: moves, strikes: strikes,
      get focus() { return focus; }, get inspected() { return inspected; }, get zones() { return zones; }, get targets() { return targets; },
      get brush() { return brush; }, set brush(b) { brush = b; dirtyHover = true; }
    };
  }

  window.LuxPlay = { create: create };
})();
