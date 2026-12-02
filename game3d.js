/* =========================================================================
   Luxeria — vue 3D (bêta)
   -------------------------------------------------------------------------
   Principe : la 3D ne duplique AUCUNE règle. Elle fait seulement deux choses :
     1. lire l'état du jeu (state, GAME) pour dessiner le plateau ;
     2. router les clics vers cellClick(x, y), le point d'entrée unique du jeu 2D.
   Résultat : déplacement, attaque, capacités, placement, annulation, IA et
   multijoueur fonctionnent ici exactement comme sur le plateau 2D.

   Les champions sont représentés par des bouteilles blanches (bêta).
   ========================================================================= */

(function () {
  "use strict";

  if (typeof GAME === "undefined") return;

  var TAB_ID = "board3d";
  var SECTION_ID = "tab-board3d";
  var HOST_ID = "board3d-canvas";

  /* ---------------- couleurs (alignées sur le thème du site) ---------------- */

  var COL = {
    bg: 0x0f141b,
    floor: 0x0a0e14,
    tileA: 0x1c2531,
    tileB: 0x232e3c,
    blocked: 0x334155,
    wall: 0x141b25,
    wallCap: 0xf6c24b,
    teamA: 0x4f8cff,
    teamB: 0xff6b6b,
    teamC: 0x43d9a3,
    teamD: 0xffc857,
    fire: 0xff7a2f,
    heal: 0x39d98a,
    speed: 0x4fd1ff,
    void: 0x8a5cff,
    white: 0xf4f8ff,
    reach: 0x35d0a0,
    attack: 0xff4d4d,
    place: 0xf6c24b
  };

  function teamColor3d(team) {
    return team === "B" ? COL.teamB : team === "C" ? COL.teamC : team === "D" ? COL.teamD : COL.teamA;
  }
  function activeTeams3d() {
    return (typeof activeTeams === "function" ? activeTeams() : ["A", "B"]);
  }

  /* ------------------------------------------------------------------
     Animations procédurales
     ------------------------------------------------------------------
     Les GLB Tripo sont des maillages statiques (aucun os). On anime donc
     une enveloppe "body" autour du modèle (position / rotation / échelle)
     et des VFX 3D. Le socle d'équipe et la barre de vie restent fixes.
     ------------------------------------------------------------------ */

  var ANIM_CFG = {
    koga:   { style: "lazy",    walk: 1.05, freq: 5.4, bob: 0.045, lean: 0.055, atk: 0.52, spc: 1.20, color: 0xb7ff9e, accent: 0xffd447 },
    vini:   { style: "star",    walk: 1.20, freq: 6.4, bob: 0.055, lean: 0.040, atk: 0.50, spc: 1.25, color: 0x6ee7b7, accent: 0xff9ad5 },
    braut:  { style: "heavy",   walk: 0.85, freq: 4.2, bob: 0.085, lean: 0.070, atk: 0.66, spc: 1.35, color: 0xfb923c, accent: 0xffe0a0 },
    scrab:  { style: "agile",   walk: 1.45, freq: 7.6, bob: 0.050, lean: 0.060, atk: 0.44, spc: 1.15, color: 0xa5f3fc, accent: 0xd8fbff },
    cazou:  { style: "float",   walk: 1.10, freq: 3.2, bob: 0.060, lean: 0.035, atk: 0.54, spc: 1.30, color: 0xd8b4fe, accent: 0xf0d9ff },
    abyss:  { style: "aquatic", walk: 0.95, freq: 3.8, bob: 0.050, lean: 0.045, atk: 0.56, spc: 1.40, color: 0x22d3ee, accent: 0x9ff5ff },
    xixz:   { style: "mech",    walk: 1.15, freq: 5.0, bob: 0.030, lean: 0.025, atk: 0.48, spc: 1.20, color: 0xfde047, accent: 0xfff3a0 },
    ad:     { style: "nurse",   walk: 1.20, freq: 6.2, bob: 0.040, lean: 0.032, atk: 0.48, spc: 1.15, color: 0x86efac, accent: 0xe6fff0 },
    jay:    { style: "nature",  walk: 1.10, freq: 5.0, bob: 0.050, lean: 0.045, atk: 0.50, spc: 1.30, color: 0x66ffb0, accent: 0xd6ffb0 },
    prince: { style: "royal",   walk: 1.00, freq: 4.6, bob: 0.040, lean: 0.035, atk: 0.55, spc: 1.35, color: 0xc084fc, accent: 0xe9d5ff }
  };

  function animCfg(charId) {
    return ANIM_CFG[charId] || { style: "royal", walk: 1.1, freq: 5, bob: 0.045, lean: 0.04, atk: 0.52, spc: 1.2, color: 0xffffff, accent: 0xffffff };
  }

  function easeOutCubic(x) { return 1 - Math.pow(1 - x, 3); }
  function easeInCubic(x) { return x * x * x; }
  function easeInOutSine(x) { return -(Math.cos(Math.PI * x) - 1) / 2; }
  function easeOutBack(x) { var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); }
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function decayTo(cur, tgt, k, dt) { return cur + (tgt - cur) * Math.min(1, k * dt); }

  /* ---------------- état interne ---------------- */

  var THREE = null;
  var threeLoading = false;
  var threeQueue = [];

  var renderer = null;
  var scene = null;
  var camera = null;
  var world = null;
  var gStatic = null;
  var gTokens = null;
  var gHi = null;
  var cellPlane = null;
  var raycaster = null;
  var ndc = null;
  var hostEl = null;

  var tokenMeshes = {};        // id -> { g, body, label, tx, tz, hp, phase, dying }
  var tokenAnim = {};          // id -> etat d'animation (kind, t, priority, pathQueue...)
  var effects = [];            // VFX 3D ephemeres
  var effectPool = { geo: {}, mat: {} };
  var cur = { cols: 15, rows: 10, ox: 0, oz: 0, mapId: null };
  var cam = {
    theta: 0.85 + Math.PI, phi: 0.98, r: 22,
    thetaT: 0.85 + Math.PI, phiT: 0.98, rT: 22,
    target: null, targetT: null,
    topView: false, savedPhi: 0.98,
    lastTurn: null, camSet: false, lastPhase: null,
    side: "A"
  };

  var staticSig = "";
  var hiSig = "";
  var hoverCell = null;
  var lastSync = 0;
  var lastFrame = 0;
  var mounted = false;

  /* ---------------- utilitaires ---------------- */

  function el(id) { return document.getElementById(id); }

  function disposeTree(root) {
    root.traverse(function (o) {
      if (o.userData && o.userData.shared) return; // ressources partagées entre clones GLB
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        var mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) {
          if (m.userData && m.userData.shared) return;
          if (m.map) m.map.dispose();
          m.dispose();
        });
      }
    });
  }

  /* Retire un token de la scène sans détruire les géométries/matériaux du GLB
     (ils sont partagés par tous les clones du même champion). */
  function disposeToken(root) {
    root.traverse(function (o) {
      if (o.userData && o.userData.shared) return;
      if (o.geometry && !(o.userData && o.userData.keepGeo)) o.geometry.dispose();
      if (o.material) {
        var mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) {
          if (m.userData && m.userData.shared) return;
          if (m.map && m.map.userData && m.map.userData.shared) return;
          if (m.map) m.map.dispose();
          m.dispose();
        });
      }
    });
  }

  function std(color, o) {
    o = o || {};
    return new THREE.MeshStandardMaterial({
      color: color,
      roughness: o.roughness !== undefined ? o.roughness : 0.65,
      metalness: o.metalness !== undefined ? o.metalness : 0.25,
      emissive: o.emissive !== undefined ? o.emissive : 0x000000,
      emissiveIntensity: o.emissiveIntensity !== undefined ? o.emissiveIntensity : 1,
      transparent: !!o.transparent,
      opacity: o.opacity !== undefined ? o.opacity : 1,
      depthWrite: o.depthWrite !== undefined ? o.depthWrite : true
    });
  }

  function cellPos(x, y) {
    return { x: x + cur.ox, z: y + cur.oz };
  }

  function makeLabel(text, cssColor, sub) {
    var dpr = 2;
    var c = document.createElement("canvas");
    c.width = 256 * dpr;
    c.height = 84 * dpr;
    var g = c.getContext("2d");
    g.scale(dpr, dpr);
    g.textAlign = "center";
    g.textBaseline = "middle";

    g.font = "700 26px Cinzel, Georgia, serif";
    var w = Math.min(244, Math.max(96, g.measureText(text).width + 30));
    var x0 = 128 - w / 2;

    g.fillStyle = "rgba(8, 12, 18, 0.78)";
    g.beginPath();
    if (g.roundRect) g.roundRect(x0, 8, w, 46, 10); else g.rect(x0, 8, w, 46);
    g.fill();
    g.strokeStyle = "rgba(255,255,255,0.18)";
    g.lineWidth = 1.5;
    g.stroke();

    g.fillStyle = cssColor;
    g.fillText(text, 128, 26);

    if (sub) {
      g.font = "600 15px Inter, system-ui, sans-serif";
      g.fillStyle = "rgba(220,232,245,0.85)";
      g.fillText(sub, 128, 45);
    }

    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    var sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, transparent: true, depthWrite: false, depthTest: false
    }));
    sprite.scale.set(1.9, 0.62, 1);
    return sprite;
  }

  /* ---------------- chargement des modèles GLB (Braut, etc.) ---------------- */

  var gltfLoader = null;
  var loadedModels = {};   // charId -> THREE.Group (template)
  var loadingModels = {};   // charId -> boolean

  /* Mapping champion -> fichier GLB */
  var MODEL_VERSION = 2;   // a incrementer quand les GLB sont remplaces (cache navigateur)
  var MODEL_MAP = {
    braut: "braut-tripo.glb",
    ad: "ad-tripo.glb",
    scrab: "scrab-tripo.glb",
    xixz: "xixz-tripo.glb",
    cazou: "cazou-tripo.glb",
    vini: "vini-tripo.glb",
    koga: "koga-tripo.glb",
    jay: "jay-tripo.glb",
    abyss: "abyss-tripo.glb",
    prince: "prince-tripo.glb"
  };

  function ensureGLTFLoader(cb) {
    if (gltfLoader) { cb(); return; }
    var attempts = 0;
    var check = setInterval(function () {
      attempts++;
      if (window.__GLTFLoader && window.__MeshoptDecoder) {
        clearInterval(check);
        try {
          gltfLoader = new window.__GLTFLoader();
          gltfLoader.setMeshoptDecoder(window.__MeshoptDecoder);
          cb();
        } catch (e) {
          console.error("GLTFLoader init failed:", e);
          cb();
        }
      } else if (attempts > 50) {
        clearInterval(check);
        console.error("GLTFLoader not available (timeout)");
        cb();
      }
    }, 100);
  }

  function loadModel(charId) {
    if (loadedModels[charId] || loadingModels[charId]) return;
    if (!MODEL_MAP[charId]) return;
    loadingModels[charId] = true;
    ensureGLTFLoader(function () {
      if (!gltfLoader) { loadingModels[charId] = false; return; }
      gltfLoader.load("models/" + MODEL_MAP[charId] + "?v=" + MODEL_VERSION, function (gltf) {
        var model = gltf.scene;
        model.traverse(function (child) {
          if (child.isMesh) { child.castShadow = true; child.receiveShadow = true; }
        });
        var box = new THREE.Box3().setFromObject(model);
        var size = box.getSize(new THREE.Vector3());
        var scale = 1.0 / Math.max(size.x, size.y, size.z);
        model.scale.setScalar(scale);
        var box2 = new THREE.Box3().setFromObject(model);
        var c2 = box2.getCenter(new THREE.Vector3());
        model.position.x -= c2.x;
        model.position.z -= c2.z;
        loadedModels[charId] = model;
        delete loadingModels[charId];
        // remove existing bottle meshes for this charId so they get recreated as GLB
        Object.keys(tokenMeshes).forEach(function (id) {
          var m = tokenMeshes[id];
          var tok = (typeof tokenById === "function") ? tokenById(id) : null;
          if (tok && tok.charId === charId) {
            gTokens.remove(m.g);
            disposeToken(m.g);
            delete tokenMeshes[id];
          }
        });
        if (mounted) sync(true);
      }, undefined, function (e) {
        console.error("GLB load failed for " + charId + ":", e);
        delete loadingModels[charId];
        // fallback: remove placeholder so syncTokens creates a bottle
        Object.keys(tokenMeshes).forEach(function (id) {
          var m = tokenMeshes[id];
          var tok = (typeof tokenById === "function") ? tokenById(id) : null;
          if (tok && tok.charId === charId && m && m.isPlaceholder) {
            gTokens.remove(m.g);
            disposeToken(m.g);
            delete tokenMeshes[id];
          }
        });
        if (mounted) sync(true);
      });
    });
  }

  function loadAllModels() {
    var charIds = [];
    var seen = {};
    (state.tokens || []).forEach(function (t) { if (!seen[t.charId]) { seen[t.charId] = true; charIds.push(t.charId); } });
    activeTeams3d().forEach(function (p) {
      (state.decks && state.decks[p] || []).forEach(function (id) { if (!seen[id]) { seen[id] = true; charIds.push(id); } });
      (state.starters && state.starters[p] || []).forEach(function (id) { if (!seen[id]) { seen[id] = true; charIds.push(id); } });
    });
    // load sequentially to avoid overwhelming the browser
    var idx = 0;
    function next() {
      while (idx < charIds.length && !MODEL_MAP[charIds[idx]]) idx++;
      if (idx >= charIds.length) return;
      var cid = charIds[idx];
      idx++;
      loadModel(cid);
      // wait for this model to finish before loading the next
      var check = setInterval(function () {
        if (!loadingModels[cid]) {
          clearInterval(check);
          next();
        }
      }, 200);
    }
    next();
  }

  function ensureThree(cb) {
    if (window.THREE) { THREE = window.THREE; cb(); return; }
    threeQueue.push(cb);
    if (threeLoading) return;
    threeLoading = true;
    var s = document.createElement("script");
    s.src = "three.min.js?v=1";
    s.onload = function () {
      threeLoading = false;
      THREE = window.THREE;
      var q = threeQueue.slice();
      threeQueue.length = 0;
      q.forEach(function (f) { try { f(); } catch (e) { console.error(e); } });
    };
    s.onerror = function () {
      threeLoading = false;
      var msg = el("b3d-message");
      if (msg) {
        msg.style.display = "flex";
        msg.textContent = "Impossible de charger le moteur 3D (three.min.js).";
      }
    };
    document.head.appendChild(s);
  }

  /* ---------------- scène ---------------- */

  function mount() {
    if (mounted) return;
    hostEl = el(HOST_ID);
    if (!hostEl) return;

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(hostEl.clientWidth || 800, hostEl.clientHeight || 520);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    hostEl.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(COL.bg);
    scene.fog = new THREE.Fog(COL.bg, 34, 62);

    camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
    cam.target = new THREE.Vector3(0, 0.6, 0);
    cam.targetT = new THREE.Vector3(0, 0.6, 0);

    raycaster = new THREE.Raycaster();
    ndc = new THREE.Vector2();

    scene.add(new THREE.HemisphereLight(0x9dc4ff, 0x0a1018, 0.6));

    var key = new THREE.DirectionalLight(0xfff2dd, 2.0);
    key.position.set(10, 16, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 60;
    key.shadow.camera.left = -14;
    key.shadow.camera.right = 14;
    key.shadow.camera.top = 14;
    key.shadow.camera.bottom = -14;
    key.shadow.bias = -0.0007;
    key.shadow.radius = 3;
    scene.add(key);

    var fill = new THREE.DirectionalLight(0x7fb2ff, 0.5);
    fill.position.set(-9, 7, -8);
    scene.add(fill);

    world = new THREE.Group();
    scene.add(world);

    gStatic = new THREE.Group();
    gTokens = new THREE.Group();
    gHi = new THREE.Group();
    world.add(gStatic, gTokens, gHi);

    var floor = new THREE.Mesh(
      new THREE.CircleGeometry(50, 64),
      std(COL.floor, { roughness: 0.95, metalness: 0.05 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.55;
    floor.receiveShadow = true;
    scene.add(floor);

    bindInput();
    mounted = true;
    resize();
  }

  function resize() {
    if (!renderer || !hostEl) return;
    var w = hostEl.clientWidth || 800;
    var h = hostEl.clientHeight || 520;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  /* ---------------- construction du décor ---------------- */

  function buildStatic() {
    var map = GAME.maps[state.mapName] || GAME.map;
    if (!map) return;

    cur.cols = map.cols || 15;
    cur.rows = map.rows || 10;
    cur.rows = map.rows || 10;
    cur.ox = -(cur.cols - 1) / 2;
    cur.oz = -(cur.rows - 1) / 2;
    cur.mapId = state.mapName;

    if (gStatic) {
      world.remove(gStatic);
      disposeTree(gStatic);
    }
    gStatic = new THREE.Group();
    world.add(gStatic);

    /* socle */
    var base = new THREE.Mesh(
      new THREE.BoxGeometry(cur.cols + 0.8, 0.55, cur.rows + 0.8),
      std(0x0c1219, { roughness: 0.85, metalness: 0.4 })
    );
    base.position.y = -0.275;
    base.receiveShadow = true;
    gStatic.add(base);

    var rim = new THREE.Mesh(
      new THREE.BoxGeometry(cur.cols + 1.05, 0.06, cur.rows + 1.05),
      std(0x1a2432, { roughness: 0.5, metalness: 0.6, emissive: 0x123048, emissiveIntensity: 0.6 })
    );
    rim.position.y = -0.52;
    gStatic.add(rim);

    var tileGeo = new THREE.BoxGeometry(0.94, 0.1, 0.94);
    var matA = std(COL.tileA, { roughness: 0.72, metalness: 0.2 });
    var matB = std(COL.tileB, { roughness: 0.6, metalness: 0.3 });

    for (var y = 0; y < cur.rows; y++) {
      for (var x = 0; x < cur.cols; x++) {
        var p = cellPos(x, y);

        /* case infranchissable du terrain */
        if (map.tiles && map.tiles[y] && map.tiles[y][x] === 1) {
          var rock = new THREE.Mesh(
            new THREE.BoxGeometry(0.9, 1.1, 0.9),
            std(COL.blocked, { roughness: 0.55, metalness: 0.45 })
          );
          rock.position.set(p.x, 0.55, p.z);
          rock.castShadow = true;
          rock.receiveShadow = true;
          gStatic.add(rock);
          continue;
        }

        /* Le vide : aucune case, rien d'autre (pas d'effet). */
        var isVoid = (map.voidCells || []).some(function (v) { return v[0] === x && v[1] === y; });
        if (isVoid) {
          continue;
        }

        var tile = new THREE.Mesh(tileGeo, ((x + y) % 2 === 0) ? matA : matB);
        tile.position.set(p.x, 0.05, p.z);
        tile.receiveShadow = true;
        gStatic.add(tile);

        /* --- cases spéciales --- */
        if (isFire(x, y)) {
          addFire(p, x, y);
        } else if (isHealCell(x, y)) {
          addHeal(p);
        } else if (isSpeedCell(x, y)) {
          addSpeed(p);
        }
      }
    }

    /* zones de départ */
    activeTeams3d().forEach(function (p) {
      ((map.startZones || {})[p] || []).forEach(function (c) { addZone(c, teamColor3d(p)); });
    });

    /* murs du terrain */
    (map.edgesWalls || []).forEach(function (edge) { addEdgeWall(edge, COL.wallCap, 0); });

    /* murs destructibles posés pendant la partie */
    (state.walls || []).forEach(function (w) {
      if (!w) return;
      var p = cellPos(w.x, w.y);
      var box = new THREE.Mesh(
        new THREE.BoxGeometry(0.8, 0.8, 0.8),
        std(0x6b4a2a, { roughness: 0.7, metalness: 0.2 })
      );
      box.position.set(p.x, 0.42, p.z);
      box.castShadow = true;
      box.receiveShadow = true;
      gStatic.add(box);

      var lbl = makeLabel("MUR", "#ffd9a0", w.hp + " PV");
      lbl.position.set(p.x, 1.15, p.z);
      lbl.scale.set(1.1, 0.4, 1);
      gStatic.add(lbl);
    });

    /* murs d'ARK */
    (state.arkWalls || []).forEach(function (w) {
      if (!w || !w.key) return;
      addEdgeWall(w.key, 0xffa94d, 1);
    });

    /* dômes de GUARD */
    (state.guardZones || []).forEach(function (z) {
      if (!z) return;
      var p = cellPos(z.x, z.y);
      var dome = new THREE.Mesh(
        new THREE.SphereGeometry(1.55, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2),
        std(teamColor3d(z.player), {
          transparent: true, opacity: 0.16, roughness: 0.1, metalness: 0.1,
          emissive: teamColor3d(z.player), emissiveIntensity: 0.6, depthWrite: false
        })
      );
      dome.position.set(p.x, 0.02, p.z);
      gStatic.add(dome);
    });

    /* objectifs (aucun en mode sans réserve) */
    if (!(typeof noReserveMode === "function" && noReserveMode())) {
      activeTeams3d().forEach(function (p) { addObjective(p); });
    }

    /* plan de détection des clics */
    if (cellPlane) {
      world.remove(cellPlane);
      cellPlane.geometry.dispose();
      cellPlane.material.dispose();
    }
    cellPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(cur.cols, cur.rows),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    cellPlane.rotation.x = -Math.PI / 2;
    cellPlane.position.y = 0.12;
    world.add(cellPlane);

    var nameEl = el("b3d-map");
    if (nameEl) nameEl.textContent = (map.name || state.mapName) + " · " + cur.cols + "×" + cur.rows;
  }

  function addZone(cell, color) {
    if (!cell) return;
    var p = cellPos(cell[0], cell[1]);
    var ov = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.92),
      new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.16, depthWrite: false })
    );
    ov.rotation.x = -Math.PI / 2;
    ov.position.set(p.x, 0.112, p.z);
    gStatic.add(ov);
  }

  function addEdgeWall(edge, capColor, kind) {
    if (typeof edge !== "string") return;
    var parts = edge.split("-");
    if (parts.length !== 2) return;
    var a = parts[0].split(","), b = parts[1].split(",");
    var x1 = +a[0], y1 = +a[1], x2 = +b[0], y2 = +b[1];
    if (isNaN(x1) || isNaN(y1) || isNaN(x2) || isNaN(y2)) return;

    var w, d, px, pz;
    if (y1 === y2) {
      px = (x1 + x2) / 2 + cur.ox;
      pz = y1 + cur.oz;
      w = 0.14; d = 1.0;
    } else if (x1 === x2) {
      px = x1 + cur.ox;
      pz = (y1 + y2) / 2 + cur.oz;
      w = 1.0; d = 0.14;
    } else {
      return;
    }

    var h = kind === 1 ? 1.15 : 1.0;
    var wall = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      std(kind === 1 ? 0x4a3320 : COL.wall, { roughness: 0.45, metalness: 0.55 })
    );
    wall.position.set(px, h / 2, pz);
    wall.castShadow = true;
    wall.receiveShadow = true;
    gStatic.add(wall);

    var cap = new THREE.Mesh(
      new THREE.BoxGeometry(w * 1.04, 0.055, d * 1.04),
      std(0xffffff, { emissive: capColor, emissiveIntensity: 1.4, roughness: 0.3 })
    );
    cap.position.set(px, h + 0.02, pz);
    gStatic.add(cap);
  }

  function addFire(p, x, y) {
    var pad = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.04, 0.86),
      std(COL.fire, { emissive: COL.fire, emissiveIntensity: 1.2, roughness: 0.4 })
    );
    pad.position.set(p.x, 0.1, p.z);
    gStatic.add(pad);

    /* base incandescente */
    var base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.32, 0.08, 16),
      std(0xff4500, { emissive: 0xff4500, emissiveIntensity: 2.6, roughness: 0.3 })
    );
    base.position.set(p.x, 0.16, p.z);
    gStatic.add(base);

    /* flamme principale */
    var flame1 = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.78, 8),
      std(0xff8c00, { emissive: COL.fire, emissiveIntensity: 2.4, transparent: true, opacity: 0.9 })
    );
    flame1.position.set(p.x, 0.52, p.z);
    flame1.userData.anim = "flame";
    flame1.userData.phase = Math.random() * 6.28;
    flame1.userData.baseY = 0.52;
    gStatic.add(flame1);

    /* flamme secondaire */
    var flame2 = new THREE.Mesh(
      new THREE.ConeGeometry(0.13, 0.52, 6),
      std(0xffd700, { emissive: 0xffd700, emissiveIntensity: 2.8, transparent: true, opacity: 0.75 })
    );
    flame2.position.set(p.x + 0.06, 0.42, p.z - 0.05);
    flame2.userData.anim = "flame2";
    flame2.userData.phase = Math.random() * 6.28;
    flame2.userData.baseY = 0.42;
    gStatic.add(flame2);

    /* braises */
    for (var i = 0; i < 5; i++) {
      var ember = new THREE.Mesh(
        new THREE.SphereGeometry(0.028, 6, 6),
        std(0xffaa00, { emissive: 0xffaa00, emissiveIntensity: 3.2 })
      );
      ember.position.set(p.x + (Math.random() - 0.5) * 0.34, 0.22 + Math.random() * 0.32, p.z + (Math.random() - 0.5) * 0.34);
      ember.userData.anim = "ember";
      ember.userData.phase = Math.random() * 6.28;
      ember.userData.baseY = ember.position.y;
      gStatic.add(ember);
    }

    var light = new THREE.PointLight(COL.fire, 9, 3.8, 2);
    light.position.set(p.x, 0.75, p.z);
    gStatic.add(light);
  }

  function addHeal(p) {
    var pad = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.04, 0.86),
      std(COL.heal, { emissive: COL.heal, emissiveIntensity: 1.3, roughness: 0.4 })
    );
    pad.position.set(p.x, 0.1, p.z);
    gStatic.add(pad);

    /* croix verte flottante */
    var cross = new THREE.Group();
    var m = std(0xffffff, { emissive: COL.heal, emissiveIntensity: 2.4, roughness: 0.3 });
    var c1 = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.14), m);
    var c2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.46), m);
    cross.add(c1, c2);
    cross.position.set(p.x, 0.48, p.z);
    cross.userData.anim = "healcross";
    cross.userData.phase = Math.random() * 6.28;
    cross.userData.baseY = 0.48;
    gStatic.add(cross);

    var light = new THREE.PointLight(COL.heal, 5, 3.0, 2);
    light.position.set(p.x, 0.6, p.z);
    gStatic.add(light);
  }

  function addSpeed(p) {
    var pad = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.04, 0.86),
      std(COL.speed, { emissive: COL.speed, emissiveIntensity: 1.3, roughness: 0.4 })
    );
    pad.position.set(p.x, 0.1, p.z);
    gStatic.add(pad);

    /* éclair flottant */
    var bolt = new THREE.Group();
    var m = std(0xffffff, { emissive: COL.speed, emissiveIntensity: 2.6, roughness: 0.25 });
    var segs = [
      { x: 0.08, y: 0.62, rz: -0.55, w: 0.22, h: 0.07 },
      { x: 0.16, y: 0.42, rz: 0.75, w: 0.07, h: 0.26 },
      { x: -0.06, y: 0.22, rz: -0.55, w: 0.22, h: 0.07 },
      { x: -0.14, y: 0.02, rz: 0.75, w: 0.07, h: 0.26 }
    ];
    segs.forEach(function (s) {
      var box = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, 0.06), m);
      box.position.set(s.x, s.y, 0);
      box.rotation.z = s.rz;
      bolt.add(box);
    });
    bolt.position.set(p.x, 0, p.z);
    bolt.userData.anim = "bolt";
    bolt.userData.phase = Math.random() * 6.28;
    bolt.userData.baseY = 0;
    gStatic.add(bolt);

    var light = new THREE.PointLight(COL.speed, 5, 3.0, 2);
    light.position.set(p.x, 0.5, p.z);
    gStatic.add(light);
  }

  /* Le vide : un trou dans la case (puits + halo violet). */
  function addVoid(p) {
    /* puits encastré */
    var pit = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.28, 0.95, 24, 1, true),
      std(0x020408, { roughness: 1, metalness: 0, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
    );
    pit.position.set(p.x, -0.38, p.z);
    gStatic.add(pit);

    var bottom = new THREE.Mesh(
      new THREE.CircleGeometry(0.28, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000 })
    );
    bottom.rotation.x = -Math.PI / 2;
    bottom.position.set(p.x, -0.83, p.z);
    gStatic.add(bottom);

    /* rebord lumineux */
    var rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.04, 8, 32),
      std(0xffffff, { emissive: COL["void"], emissiveIntensity: 2.4 })
    );
    rim.rotation.x = -Math.PI / 2;
    rim.position.set(p.x, 0.06, p.z);
    gStatic.add(rim);

    /* halo flottant */
    var halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.5, 0.025, 8, 32),
      std(0xffffff, { emissive: COL["void"], emissiveIntensity: 2, transparent: true, opacity: 0.6 })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(p.x, 0.2, p.z);
    gStatic.add(halo);

    var glow = new THREE.PointLight(COL["void"], 5, 3.2, 2);
    glow.position.set(p.x, 0.4, p.z);
    gStatic.add(glow);
  }

  function addObjective(team) {
    /* En mode sans réserve (Rampage / 4 joueurs), rien à dessiner.
       En mode Objectif, on n'affiche la structure qu'une fois réellement posée. */
    if (typeof noReserveMode === "function" && noReserveMode()) return;
    var pos = state.objectivePos && state.objectivePos[team];
    if (!pos) return;
    var p = cellPos(pos.x, pos.y);
    var col = teamColor3d(team);
    var hp = state.objectives && typeof state.objectives[team] === "number" ? state.objectives[team] : 20;

    var pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.31, 0.45, 1.2, 6),
      std(0x141d29, { roughness: 0.4, metalness: 0.6, emissive: col, emissiveIntensity: 0.24 })
    );
    pillar.position.set(p.x, 0.62, p.z);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    gStatic.add(pillar);

    var crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28),
      std(col, { emissive: col, emissiveIntensity: 2.2, roughness: 0.25, metalness: 0.1 })
    );
    crystal.position.set(p.x, 1.68, p.z);
    crystal.userData.anim = "crystal";
    crystal.userData.phase = team === "A" ? 0 : 2;
    crystal.userData.baseY = 1.68;
    gStatic.add(crystal);

    var light = new THREE.PointLight(col, 8, 4.5, 2);
    light.position.set(p.x, 1.55, p.z);
    gStatic.add(light);

    var lbl = makeLabel("OBJECTIF " + team, team === "A" ? "#9fc8ff" : "#ffb3b3", hp + " PV");
    lbl.position.set(p.x, 2.35, p.z);
    gStatic.add(lbl);
  }

  /* ---------------- bouteilles (champions) ---------------- */

  function makeBottle(charId, team) {
    /* Si un modèle GLB est chargé pour ce champion, l'utiliser. */
    var model = loadedModels[charId];
    if (model) {
      var clone = model.clone(true);
      var group = new THREE.Group();
      /* Les ressources du GLB sont partagées entre clones : on les marque
         pour ne jamais les libérer quand un token meurt. */
      clone.traverse(function (child) {
        if (child.isMesh) {
          child.userData.shared = true;
          var mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach(function (mm) { if (mm) mm.userData.shared = true; });
        }
      });
      // compute bbox manually (setFromObject can be unreliable for nested GLB)
      clone.updateMatrixWorld(true);
      var box = new THREE.Box3();
      clone.traverse(function (child) {
        if (child.isMesh && child.geometry) {
          if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
          var cb = child.geometry.boundingBox.clone();
          cb.applyMatrix4(child.matrixWorld);
          box.union(cb);
        }
      });
      var size = box.getSize(new THREE.Vector3());
      var scale = 1.5 / Math.max(size.x, size.y, size.z);
      clone.scale.setScalar(scale);
      clone.updateMatrixWorld(true);
      // recompute bbox after scale
      var box2 = new THREE.Box3();
      clone.traverse(function (child) {
        if (child.isMesh && child.geometry) {
          if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
          var cb2 = child.geometry.boundingBox.clone();
          cb2.applyMatrix4(child.matrixWorld);
          box2.union(cb2);
        }
      });
      var c2 = box2.getCenter(new THREE.Vector3());
      clone.position.x -= c2.x;
      clone.position.z -= c2.z;
      clone.position.y -= box2.min.y;
      /* Enveloppe animée : seuls ses transforms bougent, jamais la géométrie. */
      var body = new THREE.Group();
      body.add(clone);
      group.add(body);
      group.userData.body = body;
      var ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.45, 0.04, 10, 32),
        std(teamColor3d(team), { emissive: teamColor3d(team), emissiveIntensity: 0.8, roughness: 0.3, metalness: 0.5 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;
      group.add(ring);
      if (team === "B") group.rotation.y = Math.PI;
      return group;
    }
    var g = new THREE.Group();
    var bodyWrap = new THREE.Group();
    g.add(bodyWrap);
    g.userData.body = bodyWrap;
    var body = std(COL.white, { roughness: 0.34, metalness: 0.06, emissive: 0x2a3a52, emissiveIntensity: 0.25 });
    var teamMat = std(teamColor3d(team), {
      emissive: teamColor3d(team), emissiveIntensity: 0.8, roughness: 0.35, metalness: 0.4
    });

    var b = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.215, 0.44, 24), body);
    b.position.y = 0.3;
    b.castShadow = true;
    bodyWrap.add(b);

    var shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.17, 0.14, 24), body);
    shoulder.position.y = 0.59;
    shoulder.castShadow = true;
    bodyWrap.add(shoulder);

    var neck = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.08, 0.14, 20), body);
    neck.position.y = 0.73;
    bodyWrap.add(neck);

    var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.08, 20), teamMat);
    cap.position.y = 0.84;
    cap.castShadow = true;
    bodyWrap.add(cap);

    /* étiquette de l'équipe sur la bouteille */
    var band = new THREE.Mesh(new THREE.CylinderGeometry(0.212, 0.212, 0.14, 24, 1, true), teamMat);
    band.position.y = 0.26;
    band.material.side = THREE.DoubleSide;
    band.material.transparent = true;
    band.material.opacity = 0.85;
    bodyWrap.add(band);

    /* socle lumineux (reste fixe) */
    var ring = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.022, 8, 30), teamMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.055;
    g.add(ring);

    if (team === "B") g.rotation.y = Math.PI;
    return g;
  }

  /* ---------------- barre de PV flottante (pixel art, fine, arrondie) ---------------- */

  function makeHPBar(player, hp, maxHp) {
    var group = new THREE.Group();
    var pct = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
    var col = teamColor3d(player);

    var barLen = 0.9;
    var barH = 0.04;
    var segW = 0.09; // largeur d'un segment "pixel"
    var numSegs = 10;
    var segGap = 0.005;

    // fond (barre sombre arrondie)
    var bg = new THREE.Mesh(
      new THREE.CylinderGeometry(barH / 2, barH / 2, barLen, 8),
      std(0x0a0a14, { roughness: 0.9, metalness: 0.05, transparent: true, opacity: 0.85 })
    );
    bg.rotation.x = Math.PI / 2;
    group.add(bg);

    // remplissage (segments "pixel" le long de Z)
    var filledSegs = Math.round(numSegs * pct);
    var startZ = -barLen / 2 + segW / 2 + segGap;
    for (var i = 0; i < filledSegs; i++) {
      var seg = new THREE.Mesh(
        new THREE.BoxGeometry(barH, barH, segW),
        std(col, { emissive: col, emissiveIntensity: 0.6, roughness: 0.3 })
      );
      seg.position.x = 0;
      seg.position.y = 0;
      seg.position.z = startZ + i * (segW + segGap);
      seg.userData.isFill = true;
      group.add(seg);
    }

    // glow discret
    if (filledSegs > 0) {
      var glow = new THREE.Mesh(
        new THREE.CylinderGeometry(barH / 2 + 0.01, barH / 2 + 0.01, barLen * pct + 0.02, 8),
        std(col, { emissive: col, emissiveIntensity: 1.2, transparent: true, opacity: 0.25, depthWrite: false })
      );
      glow.rotation.x = Math.PI / 2;
      glow.position.z = -barLen / 2 + (barLen * pct) / 2;
      group.add(glow);
    }

    return group;
  }

  function updateHPBar(bar, hp, maxHp) {
    if (!bar) return;
    var pct = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
    var col = null;
    // find team color from existing fill segments
    bar.traverse(function (o) {
      if (o.userData && o.userData.isFill) {
        if (!col) col = o.material.color.getHex();
      }
    });
    // remove old fill segments and glow
    var toRemove = [];
    bar.traverse(function (o) {
      if (o.userData && (o.userData.isFill || o.userData.isGlow)) toRemove.push(o);
      if (o.userData && o.userData.isGlow) toRemove.push(o);
    });
    // remove glow meshes (those without isFill but with depthWrite false)
    var allMeshes = [];
    bar.children.forEach(function (c) { allMeshes.push(c); });
    allMeshes.forEach(function (c) {
      if (c.userData && c.userData.isFill) {
        bar.remove(c);
        c.geometry.dispose();
        c.material.dispose();
      }
    });
    // remove glow (meshes with depthWrite false)
    var glowMeshes = [];
    bar.children.forEach(function (c) {
      if (c.material && c.material.depthWrite === false) glowMeshes.push(c);
    });
    glowMeshes.forEach(function (c) {
      bar.remove(c);
      c.geometry.dispose();
      c.material.dispose();
    });

    var barLen = 0.9;
    var barH = 0.04;
    var segW = 0.09;
    var numSegs = 10;
    var segGap = 0.005;
    var filledSegs = Math.round(numSegs * pct);

    // determine color from bar's first fill's stored color or default
    // (color is fixed at creation, so we re-derive from player via bar.userData)
    var player = bar.userData.player || "A";
    col = teamColor3d(player);

    var startX = -barLen / 2 + segW / 2 + segGap;
    for (var i = 0; i < filledSegs; i++) {
      var seg = new THREE.Mesh(
        new THREE.BoxGeometry(barH, barH, segW),
        std(col, { emissive: col, emissiveIntensity: 0.6, roughness: 0.3 })
      );
      seg.position.x = 0;
      seg.position.y = 0;
      seg.position.z = startX + i * (segW + segGap);
      seg.userData.isFill = true;
      bar.add(seg);
    }

    // glow
    if (filledSegs > 0) {
      var glow = new THREE.Mesh(
        new THREE.CylinderGeometry(barH / 2 + 0.01, barH / 2 + 0.01, barLen * pct + 0.02, 8),
        std(col, { emissive: col, emissiveIntensity: 1.2, transparent: true, opacity: 0.25, depthWrite: false })
      );
      glow.rotation.x = Math.PI / 2;
      glow.position.z = -barLen / 2 + (barLen * pct) / 2;
      glow.userData.isGlow = true;
      bar.add(glow);
    }
  }

  function syncTokens() {
    var alive = {};
    var list = (state.tokens || []).filter(function (t) { return t && !t.dead; });

    list.forEach(function (t) {
      alive[t.id] = true;
      var p = cellPos(t.x, t.y);
      var m = tokenMeshes[t.id];

      if (!m) {
        var hasGLB = !!MODEL_MAP[t.charId];
        var g;
        if (hasGLB && !loadedModels[t.charId]) {
          g = new THREE.Group();
          var placeholder = new THREE.Mesh(
            new THREE.SphereGeometry(0.2, 8, 6),
            std(0x888888, { emissive: 0x444444, emissiveIntensity: 0.5, transparent: true, opacity: 0.6 })
          );
          placeholder.position.y = 0.6;
          placeholder.userData.isPlaceholder = true;
          g.add(placeholder);
          g.userData.isPlaceholder = true;
        } else {
          g = makeBottle(t.charId, t.player);
        }
        g.position.set(p.x, 0, p.z);
        g.scale.setScalar(0.01);
        g.userData.spawn = 0;
        gTokens.add(g);

        var ch = charById(t.charId);
        var maxHp = ch ? ch.hp : t.hp;
        var hpBar = makeHPBar(t.player, t.hp, maxHp);
        hpBar.position.set(0, 1.6, 0);
        hpBar.userData.player = t.player;
        g.add(hpBar);

        m = tokenMeshes[t.id] = {
          g: g,
          body: g.userData.body || null,
          hpBar: hpBar,
          tx: p.x, tz: p.z,
          hp: t.hp, maxHp: maxHp,
          phase: Math.random() * 6.28,
          dying: false,
          charId: t.charId,
          isPlaceholder: hasGLB && !loadedModels[t.charId],
          walkPhase: Math.random() * 6.28,
          walking: false,
          pathQueue: null,
          anim: { kind: "idle", t: 0, dur: 0, priority: 0 },
          pose: null,
          baseBodyY: 0,
          baseBodyScale: 1,
          stepAcc: 0,
          lastPos: { x: p.x, z: p.z },
          yawOffset: 0,
          hitFlash: 0
        };
        return;
      }

      m.tx = p.x;
      m.tz = p.z;
      if (!m.body && m.g.userData.body) m.body = m.g.userData.body;

      if (m.hp !== t.hp) {
        m.hp = t.hp;
        updateHPBar(m.hpBar, t.hp, m.maxHp);
      }
    });

    Object.keys(tokenMeshes).forEach(function (id) {
      var m = tokenMeshes[id];
      if (alive[id] || m.dying) return;
      m.dying = true;
      m.deathAt = performance.now();
    });
  }

  /* ---------------- surlignage ---------------- */

  function hiSignature() {
    var sel = typeof selectedTokenId !== "undefined" ? selectedTokenId : null;
    var r = (typeof reachable !== "undefined" ? reachable : []).map(function (c) { return c[0] + "," + c[1]; }).join("|");
    var a = (typeof attackCells !== "undefined" ? attackCells : []).map(function (c) { return c[0] + "," + c[1]; }).join("|");
    var ab = (typeof abilityCells !== "undefined" ? abilityCells : []).map(function (c) { return c[0] + "," + c[1]; }).join("|");
    var h = hoverCell ? hoverCell.x + "," + hoverCell.y : "-";
    var ph = state.phase;
    var pl = ph === "placement" ? state.placingPlayer : "";
    return sel + "#" + r + "#" + a + "#" + ab + "#" + h + "#" + ph + pl + "#" + state.turn;
  }

  function rebuildHighlights() {
    if (gHi) {
      world.remove(gHi);
      disposeTree(gHi);
    }
    gHi = new THREE.Group();
    world.add(gHi);

    var planeGeo = new THREE.PlaneGeometry(0.9, 0.9);

    function flat(x, y, color, opacity, yPos) {
      var m = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({
        color: color, transparent: true, opacity: opacity, depthWrite: false
      }));
      var p = cellPos(x, y);
      m.rotation.x = -Math.PI / 2;
      m.position.set(p.x, yPos || 0.118, p.z);
      gHi.add(m);
      return m;
    }

    if (state.phase === "placement") {
      for (var y = 0; y < cur.rows; y++) {
        for (var x = 0; x < cur.cols; x++) {
          if (typeof cellPlaceable === "function" && cellPlaceable(x, y)) flat(x, y, COL.place, 0.3);
        }
      }
    } else {
      (typeof reachable !== "undefined" ? reachable : []).forEach(function (c) {
        flat(c[0], c[1], COL.reach, 0.34);
      });
      (typeof attackCells !== "undefined" ? attackCells : []).forEach(function (c) {
        flat(c[0], c[1], COL.attack, 0.3, 0.121);
      });
      (typeof abilityCells !== "undefined" ? abilityCells : []).forEach(function (c) {
        flat(c[0], c[1], COL.attack, 0.4, 0.122);
      });
    }

    /* champion sélectionné */
    var sel = typeof selectedTokenId !== "undefined" ? selectedTokenId : null;
    var tok = sel ? tokenById(sel) : null;
    if (tok && !tok.dead) {
      var p = cellPos(tok.x, tok.y);
      var ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.38, 0.035, 10, 40),
        std(0xffffff, { emissive: COL.wallCap, emissiveIntensity: 2, transparent: true, opacity: 0.95 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(p.x, 0.16, p.z);
      ring.userData.anim = "selring";
      gHi.add(ring);

      var beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.34, 3.2, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: COL.wallCap, transparent: true, opacity: 0.07,
          side: THREE.DoubleSide, depthWrite: false
        })
      );
      beam.position.set(p.x, 1.7, p.z);
      gHi.add(beam);
    }

    /* case survolée */
    if (hoverCell) {
      var hp = cellPos(hoverCell.x, hoverCell.y);
      var edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(0.96, 0.02, 0.96)),
        new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 })
      );
      edges.position.set(hp.x, 0.14, hp.z);
      gHi.add(edges);
    }
  }

  /* ---------------- synchronisation avec l'état du jeu ---------------- */

  function computeStaticSig() {
    return [
      state.mapName,
      state.phase,
      state.shrinkStep,
      activeTeams3d().map(function (p) {
        var o = state.objectivePos && state.objectivePos[p];
        return p + ":" + (o ? o.x + "," + o.y : "n");
      }).join(";"),
      (state.walls || []).map(function (w) { return w.x + "," + w.y + "," + w.hp; }).join(";"),
      (state.arkWalls || []).map(function (w) { return w.key + "," + w.hp; }).join(";"),
      (state.guardZones || []).map(function (z) { return z.x + "," + z.y + "," + z.player; }).join(";"),
      (state.specialCells || []).map(function (s) { return s.x + "," + s.y + "," + s.type; }).join(";")
    ].join("|");
  }

  function cameraSide() {
    var t = cam.thetaT % (Math.PI * 2);
    if (t < 0) t += Math.PI * 2;
    var aCenter = 0.85 + Math.PI;
    var bCenter = 0.85;
    function dist(x, c) { var d = Math.abs(x - c); if (d > Math.PI) d = Math.PI * 2 - d; return d; }
    return dist(t, aCenter) < dist(t, bCenter) ? "A" : "B";
  }

  function sync(force) {
    if (!mounted) return;

    var mapChanged = (cur.mapId !== state.mapName);
    var sig = computeStaticSig();
    if (force || sig !== staticSig) {
      staticSig = sig;
      buildStatic();
      hiSig = "";
      if (mapChanged || !cam.camSet) {
        cam.camSet = true;
        cam.rT = Math.max(cur.cols, cur.rows) * 1.16 + 5;
        cam.thetaT = (state.turn === "A" ? 0.85 + Math.PI : 0.85);
        cam.phiT = 0.98;
        cam.targetT.set(0, 0.6, 0);
        cam.topView = false;
        cam.savedPhi = 0.98;
      }
    }

    /* Changement de tour : on passe de l'autre côté du plateau, en conservant
       l'angle et le zoom choisis par le joueur (rotation libre pendant le tour). */
    /* Changement de tour : on passe du côté du joueur actif, en conservant
       l'angle et le zoom choisis par le joueur (rotation libre pendant le tour).
       Si la caméra est déjà du bon côté, on ne bouge pas. */
    var turnChanged = (cam.lastTurn !== null && cam.lastTurn !== state.turn);
    if (!mapChanged && turnChanged && !cam.topView && cameraSide() !== state.turn) {
      cam.thetaT += Math.PI;
    }
    cam.lastTurn = state.turn;

    /* Phase de placement : vue de haut pour que les deux joueurs posent en même
       temps. Passage en phase de jeu : on se place du côté du joueur actif. */
    var phaseChanged = (cam.lastPhase !== state.phase);
    if (state.phase === "placement" && !cam.topView) {
      cam.savedPhi = cam.phi;
      cam.phiT = 0.02;
      cam.rT = Math.max(cur.cols, cur.rows) * 1.3 + 3;
      cam.thetaT = 0;
      cam.topView = true;
      var tvp = el("b3d-topview");
      if (tvp) { tvp.textContent = "◉ Vue 3D"; tvp.classList.add("active"); }
    }
    if (state.phase === "playing" && cam.topView && phaseChanged) {
      cam.topView = false;
      cam.phiT = 0.98;
      cam.rT = Math.max(cur.cols, cur.rows) * 1.16 + 5;
      cam.thetaT = (state.turn === "A" ? 0.85 + Math.PI : 0.85);
      var tvp2 = el("b3d-topview");
      if (tvp2) { tvp2.textContent = "⤓ Vue de haut"; tvp2.classList.remove("active"); }
    }
    cam.lastPhase = state.phase;

    /* Charge les modèles GLB des champions présents sur le plateau. */
    loadAllModels();

    syncTokens();

    var hs = hiSignature();
    if (hs !== hiSig) {
      hiSig = hs;
      rebuildHighlights();
    }

    updateHud();
    updateObjectives();
    updateReserve();
    updateLog();
  }

  /* ---------------- HUD ---------------- */

  function updateHud() {
    var turnEl = el("b3d-turn");
    if (turnEl) {
      var who = "Équipe " + state.turn;
      var extra = state.phase === "placement" ? " · placement" : " · tour " + (state.turnCount || 1);
      if (typeof isQuad === "function" && isQuad() && state.phase === "playing") {
        extra += " · " + (typeof currentActionsLeft === "function" ? currentActionsLeft() : 2) + " action(s)";
      }
      turnEl.textContent = "Tour : " + who + extra;
      turnEl.className = "b3d-turn team-" + String(state.turn || "A").toLowerCase();
    }

    var card = el("b3d-card");
    if (!card) return;

    var sel = typeof selectedTokenId !== "undefined" ? selectedTokenId : null;
    var tok = sel ? tokenById(sel) : null;

    if (!tok) {
      card.innerHTML = '<div class="b3d-empty">' +
        (state.phase === "placement"
          ? (typeof noReserveMode === "function" && noReserveMode()
              ? (typeof isQuad === "function" && isQuad()
                  ? "4 joueurs : cliquez une case dorée pour poser vos 4 champions (pas d'objectif à placer)."
                  : "Rampage : cliquez une case dorée pour poser vos 3 champions (pas d'objectif à placer).")
              : "Placement : cliquez une case dorée pour poser votre objectif puis vos champions.")
          : "Cliquez une bouteille pour sélectionner un champion.") +
        "</div>";
      return;
    }

    var ch = charById(tok.charId) || { name: tok.charId, hp: 1, atk: 0, mouvement: 0, range: 0, role: "" };
    var pct = Math.max(0, Math.min(100, (tok.hp / ch.hp) * 100));
    var badges = [];
    var activatedIds = state.activatedTokenIds || (state.activatedTokenId ? [state.activatedTokenId] : []);
    if (activatedIds.indexOf(tok.id) >= 0) badges.push('<span class="b3d-badge">a agi</span>');
    if (tok.hasAttacked) badges.push('<span class="b3d-badge">a attaqué</span>');
    if (tok.abilityUsed) badges.push('<span class="b3d-badge">capacité utilisée</span>');
    if (tok.dead) badges.push('<span class="b3d-badge b3d-badge-red">éliminé</span>');

    card.innerHTML =
      '<div class="b3d-name">' + ch.name + '<span class="b3d-role">' + (roleLabel(ch.role) || "") + "</span></div>" +
      '<div class="b3d-hpbar"><span style="width:' + pct + '%"></span></div>' +
      '<div class="b3d-hptext">' + tok.hp + " / " + ch.hp + " PV</div>" +
      '<div class="b3d-stats">' +
        "<span>Mvt <b>" + ch.mouvement + "</b></span>" +
        "<span>Atk <b>" + ch.atk + "</b></span>" +
        "<span>Portée <b>" + ch.range + "</b></span>" +
      "</div>" +
      (badges.length ? '<div class="b3d-badges">' + badges.join("") + "</div>" : "");

    if (tok.hp <= 0 || tok.dead) {
      card.innerHTML += '<div class="b3d-empty">Ce champion est éliminé.</div>';
    }
  }

  /* ---------------- HUD secondaire ---------------- */

  function updateObjectives() {
    var el = document.getElementById("b3d-objectives");
    if (!el) return;
    if (typeof noReserveMode === "function" && noReserveMode()) {
      el.textContent = (typeof isQuad === "function" && isQuad())
        ? "4 joueurs · 4c4c4c4 · pas d'objectif"
        : "Rampage · 3c3 · pas d'objectif";
      el.className = "b3d-objectives rampage";
      return;
    }
    var a = (state.objectives && typeof state.objectives.A === "number") ? state.objectives.A : "?";
    var b = (state.objectives && typeof state.objectives.B === "number") ? state.objectives.B : "?";
    el.textContent = "Objectif A : " + a + " PV · B : " + b + " PV";
    el.className = "b3d-objectives";
  }

  function updateReserve() {
    var el = document.getElementById("b3d-reserve");
    if (!el) return;
    if (state.phase !== "playing" || (typeof noReserveMode === "function" && noReserveMode())) {
      el.style.display = "none";
      el.innerHTML = "";
      return;
    }
    el.style.display = "";
    var html = "";
    ["A", "B"].forEach(function (p) {
      var entries = state.reserve[p] || [];
      var alive = state.tokens.filter(function (t) { return t.player === p && !t.dead; }).length;
      var maxField = (state.starters[p] || []).length;
      var canEnter = alive < maxField && (typeof findFreeSpawnCell === "function" ? !!findFreeSpawnCell(p) : false);
      html += '<div class="b3d-reserve-team team-' + p.toLowerCase() + '">';
      html += '<div class="b3d-reserve-title">Réserve ' + p + ' (' + entries.length + ')</div>';
      if (!entries.length) {
        html += '<div class="b3d-reserve-empty">Aucun</div>';
      } else {
        entries.forEach(function (r, idx) {
          var c = (typeof charById === "function") ? charById(r.charId) : null;
          var name = c ? c.name : r.charId;
          html += '<div class="b3d-reserve-row">';
          html += '<span>' + name + " · " + r.hp + " PV</span>";
          if (p === state.turn && canEnter) {
            html += '<button class="b3d-reserve-enter" data-p="' + p + '" data-idx="' + idx + '" title="Poser sur une case libre">▶</button>';
          }
          html += "</div>";
        });
      }
      html += "</div>";
    });
    el.innerHTML = html;

    Array.prototype.forEach.call(el.querySelectorAll(".b3d-reserve-enter"), function (b) {
      b.addEventListener("click", function () {
        var p = b.getAttribute("data-p");
        var idx = parseInt(b.getAttribute("data-idx"), 10);
        var entry = (state.reserve[p] || [])[idx];
        if (entry && typeof fieldFromReserve === "function") {
          fieldFromReserve(p, entry);
        }
        sync(true);
      });
    });
  }

  function updateLog() {
    var el = document.getElementById("b3d-log");
    if (!el) return;
    var msgs = (state.log || []).slice(-3).reverse();
    el.innerHTML = msgs.map(function (l) {
      return '<div class="b3d-log-line">' + ((l && l.msg) || "") + "</div>";
    }).join("");
  }

  /* ---------------- entrées ---------------- */

  function pointerToCell(clientX, clientY) {
    if (!renderer || !camera || !cellPlane) return null;
    var rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    var hit = raycaster.intersectObject(cellPlane, false)[0];
    if (!hit) return null;
    var x = Math.floor(hit.point.x - cur.ox + 0.5);
    var y = Math.floor(hit.point.z - cur.oz + 0.5);
    if (x < 0 || y < 0 || x >= cur.cols || y >= cur.rows) return null;
    return { x: x, y: y };
  }

  function bindInput() {
    var dom = renderer.domElement;
    var drag = null;
    var pointers = {};

    dom.addEventListener("contextmenu", function (e) { e.preventDefault(); });

    dom.addEventListener("pointerdown", function (e) {
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      try { dom.setPointerCapture(e.pointerId); } catch (err) {}
      drag = {
        x: e.clientX, y: e.clientY,
        sx: e.clientX, sy: e.clientY,
        moved: false,
        pan: e.button === 2 || e.shiftKey,
        t: performance.now()
      };
    });

    dom.addEventListener("pointermove", function (e) {
      if (pointers[e.pointerId]) {
        pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      }

      var ids = Object.keys(pointers);
      if (ids.length === 2) {
        /* pincement : zoom */
        var a = pointers[ids[0]], b = pointers[ids[1]];
        var d = Math.hypot(a.x - b.x, a.y - b.y);
        if (drag && drag.pinch) {
          cam.rT = THREE.MathUtils.clamp(cam.rT * (drag.pinch / Math.max(d, 1)), 5, 55);
        }
        if (drag) { drag.pinch = d; drag.moved = true; }
        return;
      }

      if (!drag) {
        var hc = pointerToCell(e.clientX, e.clientY);
        if (!hc || !hoverCell || hc.x !== hoverCell.x || hc.y !== hoverCell.y) {
          hoverCell = hc;
          hiSig = "";
        }
        return;
      }

      var dx = e.clientX - drag.x;
      var dy = e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;

      if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) drag.moved = true;
      if (!drag.moved) return;

      if (drag.pan) {
        var scale = cam.r * 0.0017;
        var right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
        var up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
        cam.targetT.addScaledVector(right, -dx * scale).addScaledVector(up, dy * scale);
        cam.targetT.x = THREE.MathUtils.clamp(cam.targetT.x, -cur.cols / 2, cur.cols / 2);
        cam.targetT.z = THREE.MathUtils.clamp(cam.targetT.z, -cur.rows / 2, cur.rows / 2);
        cam.targetT.y = THREE.MathUtils.clamp(cam.targetT.y, 0, 4);
      } else {
        cam.thetaT -= dx * 0.0065;
        cam.phiT = THREE.MathUtils.clamp(cam.phiT - dy * 0.005, 0.2, 1.45);
      }
    });

    function endPointer(e) {
      if (pointers[e.pointerId]) delete pointers[e.pointerId];

      if (drag && !drag.moved && performance.now() - drag.t < 800) {
        var c = pointerToCell(e.clientX, e.clientY);
        if (c) {
          hoverCell = c;
          if (typeof cellClick === "function") {
            try { cellClick(c.x, c.y); } catch (err) { console.error(err); }
          }
          sync(true);
        }
      }
      drag = null;
      try { dom.releasePointerCapture(e.pointerId); } catch (err) {}
    }

    dom.addEventListener("pointerup", endPointer);
    dom.addEventListener("pointercancel", endPointer);

    dom.addEventListener("wheel", function (e) {
      e.preventDefault();
      cam.rT = THREE.MathUtils.clamp(cam.rT * Math.pow(1.0016, e.deltaY), 5, 55);
    }, { passive: false });

    window.addEventListener("resize", resize);
  }

  /* ---------------- boucle de rendu ---------------- */

  function applyCamera() {
    cam.theta += (cam.thetaT - cam.theta) * 0.16;
    cam.phi += (cam.phiT - cam.phi) * 0.16;
    cam.r += (cam.rT - cam.r) * 0.16;
    cam.target.lerp(cam.targetT, 0.16);
    var sph = new THREE.Spherical(cam.r, cam.phi, cam.theta);
    camera.position.setFromSpherical(sph).add(cam.target);
    camera.lookAt(cam.target);
  }

  function animateDecor(t) {
    gStatic.traverse(function (o) {
      var kind = o.userData && o.userData.anim;
      if (!kind) return;
      if (kind === "flame") {
        var s = 0.85 + Math.sin(t * 7 + o.userData.phase) * 0.2;
        o.scale.set(s, 0.9 + Math.sin(t * 9 + o.userData.phase) * 0.24, s);
        o.position.y = o.userData.baseY + Math.sin(t * 5 + o.userData.phase) * 0.04;
      } else if (kind === "flame2") {
        var s2 = 0.8 + Math.sin(t * 8 + o.userData.phase) * 0.18;
        o.scale.set(s2, 0.85 + Math.sin(t * 10 + o.userData.phase) * 0.2, s2);
        o.position.y = o.userData.baseY + Math.sin(t * 6 + o.userData.phase) * 0.05;
      } else if (kind === "ember") {
        o.position.y = o.userData.baseY + Math.sin(t * 4 + o.userData.phase) * 0.12;
        o.scale.setScalar(0.7 + Math.sin(t * 5 + o.userData.phase) * 0.3);
      } else if (kind === "healcross") {
        o.rotation.y = Math.sin(t * 0.8 + o.userData.phase) * 0.4;
        o.position.y = o.userData.baseY + Math.sin(t * 1.6 + o.userData.phase) * 0.1;
      } else if (kind === "bolt") {
        o.position.y = 0.35 + Math.sin(t * 2.2 + o.userData.phase) * 0.12;
        o.rotation.y = Math.sin(t * 1.2 + o.userData.phase) * 0.15;
        o.scale.setScalar(1 + Math.sin(t * 3 + o.userData.phase) * 0.06);
      } else if (kind === "pulse") {
        o.position.y = o.userData.baseY + Math.sin(t * 2 + o.userData.phase) * 0.03;
        o.scale.setScalar(1 + Math.sin(t * 2.4 + o.userData.phase) * 0.07);
      } else if (kind === "spin") {
        o.rotation.y = t * 0.9;
      } else if (kind === "crystal") {
        o.rotation.y = t * 0.8 + o.userData.phase;
        o.position.y = o.userData.baseY + Math.sin(t * 1.4 + o.userData.phase) * 0.07;
      } else if (kind === "void") {
        o.rotation.z = t * 0.6 + o.userData.phase;
        o.scale.setScalar(1 + Math.sin(t * 1.6 + o.userData.phase) * 0.05);
      }
    });
  }

  /* ---------------- VFX procéduraux ---------------- */

  function fxMat(color, opacity, additive) {
    return new THREE.MeshBasicMaterial({
      color: color,
      transparent: true,
      opacity: opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: additive === false ? THREE.NormalBlending : THREE.AdditiveBlending
    });
  }

  function addEffect(group, dur, delay, update, onDone) {
    if (!world || !group) return null;
    group.visible = !delay;
    world.add(group);
    var e = { g: group, t: 0, dur: Math.max(0.05, dur), delay: delay || 0, update: update, onDone: onDone };
    effects.push(e);
    return e;
  }

  function removeEffect(e) {
    if (e.g && e.g.parent) e.g.parent.remove(e.g);
    if (e.g) {
      e.g.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          var ms = Array.isArray(o.material) ? o.material : [o.material];
          ms.forEach(function (mm) { if (mm.map) mm.map.dispose(); mm.dispose(); });
        }
      });
    }
  }

  function updateEffects(dt) {
    for (var i = effects.length - 1; i >= 0; i--) {
      var e = effects[i];
      if (!e) { effects.splice(i, 1); continue; }
      e.t += dt;
      if (e.t < e.delay) { e.g.visible = false; continue; }
      e.g.visible = true;
      var u = (e.t - e.delay) / e.dur;
      if (u >= 1) {
        if (e.onDone) { try { e.onDone(); } catch (err) { console.error(err); } }
        removeEffect(e);
        effects.splice(i, 1);
        continue;
      }
      if (e.update) {
        try { e.update(e, u, dt); } catch (err) {
          console.error(err);
          removeEffect(e);
          effects.splice(i, 1);
        }
      }
    }
  }

  function fxRingPulse(x, y, z, color, maxR, dur, tube, delay) {
    var mat = fxMat(color, 0.85, true);
    var mesh = new THREE.Mesh(new THREE.TorusGeometry(0.16, tube || 0.035, 8, 36), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y || 0.13, z);
    var g = new THREE.Group();
    g.add(mesh);
    addEffect(g, dur, delay || 0, function (e, u) {
      var s = 0.2 + (maxR - 0.2) * easeOutCubic(u);
      mesh.scale.setScalar(s);
      mat.opacity = 0.9 * (1 - u);
    });
  }

  function fxParticles(x, y, z, color, count, spread, up, dur, size, delay) {
    var group = new THREE.Group();
    group.position.set(x, y, z);
    var geo = new THREE.SphereGeometry(size || 0.05, 6, 5);
    var mat = fxMat(color, 0.95, true);
    var parts = [];
    for (var i = 0; i < count; i++) {
      var mesh = new THREE.Mesh(geo, mat);
      var a = Math.random() * Math.PI * 2;
      var r = spread * (0.35 + Math.random() * 0.65);
      mesh.userData.v = {
        x: Math.cos(a) * r,
        y: up * (0.4 + Math.random() * 0.8),
        z: Math.sin(a) * r
      };
      mesh.userData.s = 0.6 + Math.random() * 0.8;
      group.add(mesh);
      parts.push(mesh);
    }
    addEffect(group, dur, delay || 0, function (e, u) {
      var tt = u * dur;
      mat.opacity = 0.95 * (1 - u);
      for (var k = 0; k < parts.length; k++) {
        var p = parts[k], v = p.userData.v;
        p.position.set(v.x * tt, v.y * tt - 2.6 * tt * tt, v.z * tt);
        p.scale.setScalar(p.userData.s * (1 - 0.5 * u));
      }
    });
  }

  function fxArcs(x, y, z, color, dur, count) {
    var group = new THREE.Group();
    group.position.set(x, y, z);
    var mats = [];
    for (var i = 0; i < count; i++) {
      var mat = fxMat(color, 0.9, true);
      var mesh = new THREE.Mesh(new THREE.TorusGeometry(0.55 + i * 0.07, 0.018, 6, 40, Math.PI * 1.3), mat);
      mesh.rotation.z = (i * Math.PI * 2) / count;
      group.add(mesh);
      mats.push(mat);
    }
    addEffect(group, dur, 0, function (e, u) {
      group.rotation.y = u * Math.PI * 4;
      var op = Math.sin(u * Math.PI);
      for (var k = 0; k < mats.length; k++) mats[k].opacity = 0.9 * op;
    });
  }

  function fxRain(x, y, z, cfg, dur) {
    var group = new THREE.Group();
    group.position.set(x, 0, z);
    var mat = fxMat(cfg.color, 0.8, true);
    var geo = new THREE.BoxGeometry(0.035, 0.3, 0.035);
    var drops = [];
    for (var i = 0; i < 26; i++) {
      var m = new THREE.Mesh(geo, mat);
      var a = Math.random() * Math.PI * 2;
      var r = Math.random() * 2.1;
      m.position.set(Math.cos(a) * r, y + Math.random() * 1.5, Math.sin(a) * r);
      group.add(m);
      drops.push(m);
    }
    addEffect(group, dur, 0, function (e, u, dt) {
      mat.opacity = 0.85 * Math.sin(u * Math.PI);
      for (var k = 0; k < drops.length; k++) {
        var d = drops[k];
        d.position.y -= dt * 3.2;
        if (d.position.y < 0.05) d.position.y = y + Math.random() * 0.8;
      }
    });
  }

  function fxGhosts(m, cfg) {
    var group = new THREE.Group();
    group.position.copy(m.g.position);
    var mat = fxMat(cfg.accent, 0.0, true);
    var subs = [];
    for (var i = 0; i < 3; i++) {
      var sub = new THREE.Group();
      var bodyM = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.23, 0.68, 10), mat);
      bodyM.position.y = 0.55;
      sub.add(bodyM);
      var headM = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), mat);
      headM.position.y = 1.0;
      sub.add(headM);
      var ang = (i / 3) * Math.PI * 2;
      sub.position.set(Math.cos(ang) * 0.55, 0, Math.sin(ang) * 0.55);
      group.add(sub);
      subs.push(sub);
    }
    addEffect(group, cfg.spc, 0, function (e, u) {
      mat.opacity = Math.sin(u * Math.PI) * 0.45;
      group.rotation.y = u * Math.PI * 1.5;
      for (var k = 0; k < subs.length; k++) {
        subs[k].position.y = Math.sin(u * Math.PI * 2 + k) * 0.06;
      }
    });
  }

  function fxFloatRings(x, z, cfg) {
    for (var i = 0; i < 3; i++) {
      (function (idx) {
        var mat = fxMat(cfg.accent, 0.8, true);
        var mesh = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.02, 6, 40), mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(x, 0.2, z);
        var g = new THREE.Group();
        g.add(mesh);
        addEffect(g, cfg.spc * 0.8, 0.12 * idx, function (e, u) {
          mesh.position.y = 0.2 + u * 1.4;
          mesh.scale.setScalar(1 - u * 0.4);
          mat.opacity = 0.8 * (1 - u);
        });
      })(i);
    }
  }

  function fxAquaDome(x, z, cfg) {
    var mat = fxMat(cfg.color, 0.18, false);
    var dome = new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat);
    dome.position.set(x, 0.05, z);
    var g = new THREE.Group();
    g.add(dome);
    addEffect(g, cfg.spc * 0.9, 0, function (e, u) {
      dome.scale.setScalar(0.6 + u * 0.7);
      dome.rotation.y = u * 1.2;
      mat.opacity = 0.22 * (1 - u);
    });
    fxParticles(x, 0.4, z, cfg.accent, 10, 0.5, 1.2, cfg.spc * 0.8, 0.05);
  }

  function fxMechAura(x, z, cfg) {
    var mat = fxMat(cfg.color, 0.35, true);
    var cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.5, 16, 1, true), mat);
    cyl.position.set(x, 0.8, z);
    var g = new THREE.Group();
    g.add(cyl);
    addEffect(g, cfg.spc * 0.85, 0, function (e, u) {
      var s = 1 + Math.sin(u * Math.PI * 3) * 0.06;
      cyl.scale.set(s, 1, s);
      cyl.rotation.y = u * 2.4;
      mat.opacity = 0.35 * Math.sin(u * Math.PI);
    });
    fxRingPulse(x, 0.13, z, cfg.color, 1.6, cfg.spc * 0.8, 0.03);
  }

  function fxHealCrosses(x, z, cfg) {
    for (var i = 0; i < 3; i++) {
      (function (idx) {
        var mat = fxMat(cfg.color, 0.9, true);
        var g = new THREE.Group();
        g.position.set(x + Math.cos(idx * 2.1) * 0.5, 0.2, z + Math.sin(idx * 2.1) * 0.5);
        var a = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.06), mat);
        g.add(a);
        var b = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.06), mat);
        g.add(b);
        addEffect(g, cfg.spc * 0.8, 0.15 * idx, function (e, u) {
          g.position.y = 0.2 + u * 1.5;
          g.rotation.y = u * 1.6;
          mat.opacity = 0.9 * (1 - u);
        });
      })(i);
    }
  }

  function fxLeafSpiral(x, z, cfg) {
    var mat = fxMat(cfg.color, 0.9, true);
    var geo = new THREE.PlaneGeometry(0.16, 0.28);
    var group = new THREE.Group();
    group.position.set(x, 0, z);
    var leaves = [];
    for (var i = 0; i < 9; i++) {
      var m = new THREE.Mesh(geo, mat);
      m.userData.a = (i / 9) * Math.PI * 2;
      m.userData.r = 0.45 + Math.random() * 0.3;
      group.add(m);
      leaves.push(m);
    }
    addEffect(group, cfg.spc, 0, function (e, u) {
      mat.opacity = 0.9 * Math.sin(u * Math.PI);
      group.rotation.y = u * 3.2;
      for (var k = 0; k < leaves.length; k++) {
        var l = leaves[k], a = l.userData.a + u * 2.4, r = l.userData.r;
        l.position.set(Math.cos(a) * r, 0.2 + u * 1.6, Math.sin(a) * r);
        l.rotation.z = u * 4 + k;
        l.rotation.x = u * 2 + k;
      }
    });
  }

  function fxHeavyCharge(x, z, cfg) {
    var mat = fxMat(cfg.accent, 0.9, true);
    var geo = new THREE.DodecahedronGeometry(0.09, 0);
    var group = new THREE.Group();
    group.position.set(x, 0, z);
    var rocks = [];
    for (var i = 0; i < 7; i++) {
      var m = new THREE.Mesh(geo, mat);
      m.userData.a = (i / 7) * Math.PI * 2;
      m.userData.r = 0.55 + Math.random() * 0.25;
      group.add(m);
      rocks.push(m);
    }
    addEffect(group, cfg.spc * 0.9, 0, function (e, u) {
      mat.opacity = 0.9 * Math.sin(u * Math.PI);
      for (var k = 0; k < rocks.length; k++) {
        var r = rocks[k], a = r.userData.a + u * 3, rad = r.userData.r * (1 - u * 0.5);
        r.position.set(Math.cos(a) * rad, 0.25 + u * 1.3 + Math.sin(a * 2) * 0.1, Math.sin(a) * rad);
        r.rotation.set(u * 5 + k, u * 4, u * 3);
      }
    });
    fxRingPulse(x, 0.14, z, cfg.color, 2.0, cfg.spc * 0.85, 0.04);
  }

  function fxIceBurst(x, z, cfg, maxR) {
    var mat = fxMat(cfg.accent, 0.9, true);
    var geo = new THREE.ConeGeometry(0.07, 0.4, 5);
    var group = new THREE.Group();
    group.position.set(x, 0.2, z);
    var shards = [];
    for (var i = 0; i < 8; i++) {
      var m = new THREE.Mesh(geo, mat);
      m.userData.a = (i / 8) * Math.PI * 2;
      group.add(m);
      shards.push(m);
    }
    addEffect(group, cfg.spc * 0.8, 0, function (e, u) {
      mat.opacity = 0.9 * (1 - u * 0.9);
      var rad = (maxR || 1.4) * easeOutCubic(u);
      for (var k = 0; k < shards.length; k++) {
        var s = shards[k], a = s.userData.a;
        s.position.set(Math.cos(a) * rad, u * 0.5, Math.sin(a) * rad);
        s.rotation.set(0, -a, Math.PI / 2);
      }
    });
  }

  function spawnSpecialStart(m, cfg) {
    var x = m.g.position.x, z = m.g.position.z;
    fxRingPulse(x, 0.14, z, cfg.color, 1.5, cfg.spc * 0.75, 0.045);
    fxRingPulse(x, 0.14, z, cfg.accent, 2.2, cfg.spc * 0.9, 0.02);
    fxParticles(x, 0.7, z, cfg.accent, 10, 0.5, 1.3, cfg.spc * 0.8, 0.04);
    switch (cfg.style) {
      case "lazy": fxArcs(x, 1.05, z, 0xffd447, cfg.spc * 0.8, 3); break;
      case "star": fxGhosts(m, cfg); break;
      case "heavy": fxHeavyCharge(x, z, cfg); break;
      case "agile": fxIceBurst(x, z, cfg, 1.6); break;
      case "float": fxFloatRings(x, z, cfg); break;
      case "aquatic": fxAquaDome(x, z, cfg); break;
      case "mech": fxMechAura(x, z, cfg); break;
      case "nurse": fxHealCrosses(x, z, cfg); break;
      case "nature": fxLeafSpiral(x, z, cfg); break;
      case "royal": fxRain(x, 2.4, z, cfg, cfg.spc); break;
      default: break;
    }
  }

  function spawnBurstAt(x, z, cfg, big) {
    fxRingPulse(x, 0.14, z, cfg.accent, big ? 2.2 : 1.3, big ? 0.65 : 0.42, big ? 0.06 : 0.04);
    fxParticles(x, big ? 0.8 : 0.55, z, cfg.accent, big ? 18 : 8, big ? 1.2 : 0.7, big ? 2.2 : 1.4, big ? 0.8 : 0.5, big ? 0.06 : 0.045);
    if (cfg.style === "heavy") fxRingPulse(x, 0.15, z, cfg.color, 2.6, 0.7, 0.05);
    if (cfg.style === "agile") fxIceBurst(x, z, cfg, 1.5);
    if (cfg.style === "nature") fxParticles(x, 1.0, z, cfg.color, 8, 0.8, 1.8, 0.7, 0.05);
    if (cfg.style === "royal") fxParticles(x, 1.4, z, cfg.accent, 10, 0.9, 0.4, 0.9, 0.045);
  }

  function spawnProjectile(m, cfg, tx, ty) {
    if (!world) return;
    var from = new THREE.Vector3(m.g.position.x, 0.72, m.g.position.z);
    var to = new THREE.Vector3(tx, 0.72, ty);
    var group = new THREE.Group();
    var coreMat = fxMat(cfg.accent, 0.95, true);
    var haloMat = fxMat(cfg.color, 0.35, true);
    var core = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), coreMat);
    var halo = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), haloMat);
    group.add(core, halo);
    addEffect(group, 0.47, 0, function (e, u) {
      group.position.lerpVectors(from, to, u);
      group.position.y += Math.sin(u * Math.PI) * 0.32;
      var s = 0.9 + Math.sin(u * Math.PI) * 0.5;
      core.scale.setScalar(s);
      halo.scale.setScalar(1 + Math.sin(u * Math.PI) * 0.8);
      haloMat.opacity = 0.35 * (1 - u * 0.6);
    }, function () {
      spawnBurstAt(to.x, to.z, cfg, false);
    });
  }

  /* ---------------- poses ---------------- */

  function defPose() {
    return { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
  }

  function localDir(m, wx, wz) {
    var dx = wx - m.g.position.x, dz = wz - m.g.position.z;
    var len = Math.sqrt(dx * dx + dz * dz) || 1;
    dx /= len; dz /= len;
    var gy = m.g.rotation.y, c = Math.cos(gy), s = Math.sin(gy);
    return { x: dx * c + dz * s, z: -dx * s + dz * c };
  }

  function sampleIdle(style, t, phase, cfg) {
    var p = defPose();
    var s1 = Math.sin(t * 1.7 + phase);
    var s2 = Math.sin(t * 1.1 + phase * 1.3);
    p.py = s1 * 0.015;
    p.rx = s2 * 0.008;
    p.rz = s1 * 0.010;
    if (style === "heavy") {
      p.py = Math.abs(Math.sin(t * 1.2 + phase)) * 0.012;
      p.rx = 0.018 + s2 * 0.006;
    } else if (style === "agile") {
      p.py = Math.abs(Math.sin(t * 2.2 + phase)) * 0.012;
      p.rz = s1 * 0.014;
    } else if (style === "lazy") {
      p.rx = 0.025 + s2 * 0.010;
      p.rz = s1 * 0.018;
    } else if (style === "star") {
      p.rz = s1 * 0.028;
      p.ry = s2 * 0.03;
      p.py = s1 * 0.02;
    } else if (style === "float") {
      p.py = 0.075 + s1 * 0.028;
      p.rx = 0.02 + s2 * 0.008;
      p.ry = s2 * 0.04;
    } else if (style === "aquatic") {
      p.py = 0.02 + s1 * 0.018;
      p.rz = s2 * 0.035;
      p.ry = s1 * 0.05;
    } else if (style === "mech") {
      p.py = Math.max(0, s1) * 0.008;
      p.rx = 0.006;
      p.rz = 0;
    } else if (style === "nurse") {
      p.rx = 0.012 + s2 * 0.006;
      p.py = s1 * 0.010;
    } else if (style === "nature") {
      p.rz = s1 * 0.03;
      p.ry = s2 * 0.04;
      p.py = s1 * 0.014;
    } else if (style === "royal") {
      p.py = s1 * 0.012;
      p.rx = 0.014 + s2 * 0.008;
      p.rz = s1 * 0.015;
    }
    return p;
  }

  function sampleWalk(m, cfg, u, dir) {
    var p = defPose();
    var step = Math.abs(Math.sin(u));
    var side = Math.sin(u);
    p.py = step * cfg.bob;
    p.rz = side * 0.042;
    p.rx = 0.015 + step * 0.02;
    p.px = dir.x * cfg.lean;
    p.pz = dir.z * cfg.lean;
    var style = cfg.style;
    if (style === "heavy") {
      p.py = step * cfg.bob;
      p.rx = 0.03 + step * 0.04;
      p.rz = side * 0.065;
    } else if (style === "agile") {
      p.rx = 0.055;
      p.rz = side * 0.05;
      p.pz += dir.z * 0.03;
      p.px += dir.x * 0.02;
    } else if (style === "lazy") {
      p.rx = 0.045;
      p.rz = side * 0.035;
    } else if (style === "star") {
      p.rz = side * 0.06;
      p.ry = Math.sin(u * 0.5) * 0.05;
    } else if (style === "float") {
      p.py = 0.07 + step * 0.03 + Math.sin(u * 0.5) * 0.02;
      p.rx = 0.02;
    } else if (style === "aquatic") {
      p.rz = Math.sin(u * 0.5) * 0.05;
      p.ry = Math.sin(u * 0.5) * 0.06;
      p.py = step * cfg.bob;
    } else if (style === "mech") {
      p.py = Math.max(0, Math.sin(u)) * 0.035;
      p.rx = 0.012;
      p.rz = side * 0.012;
    } else if (style === "nurse") {
      p.rx = 0.02;
      p.rz = side * 0.03;
    } else if (style === "nature") {
      p.rz = Math.sin(u * 0.5 + 0.5) * 0.05;
      p.rx = 0.025;
    } else if (style === "royal") {
      p.rz = side * 0.025;
      p.rx = 0.02;
    }
    return p;
  }

  function sampleAttack(m, cfg, u) {
    var p = defPose();
    var d = m.attackDir || { x: 0, z: 1 };
    var punch = 0, wind = 0;
    if (u < 0.34) {
      wind = easeInOutSine(u / 0.34);
    } else if (u < 0.58) {
      var a2 = easeOutCubic((u - 0.34) / 0.24);
      wind = 1 - a2;
      punch = a2;
    } else {
      var a3 = easeInOutSine((u - 0.58) / 0.42);
      punch = 1 - a3;
    }
    var amp = cfg.style === "heavy" ? 0.30 : cfg.style === "agile" ? 0.24 : 0.20;
    p.px = d.x * amp * (punch - wind * 0.35);
    p.pz = d.z * amp * (punch - wind * 0.35);
    p.rx = -0.18 * wind + 0.30 * punch;
    p.rz = d.x * 0.25 * punch - d.x * 0.12 * wind;
    var style = cfg.style;
    if (style === "heavy") {
      p.rx *= 1.5;
      p.py = -0.05 * punch + 0.02 * wind;
    } else if (style === "lazy") {
      p.rz += 0.15 * punch;
      p.rx *= 0.6;
    } else if (style === "star") {
      p.ry = Math.sin(u * Math.PI) * 0.25;
    } else if (style === "agile") {
      p.py = 0.10 * Math.sin(Math.min(1, punch * 1.2) * Math.PI);
    } else if (style === "float") {
      p.py = 0.06 + 0.06 * punch;
      p.rx *= 0.7;
    } else if (style === "aquatic") {
      p.rz += Math.sin(u * Math.PI * 2) * 0.08;
    } else if (style === "mech") {
      p.rx *= 0.8;
      p.rz *= 0.4;
      p.py = 0;
    } else if (style === "nurse") {
      p.rz = -d.x * 0.18 * punch;
    } else if (style === "nature") {
      p.rz += Math.sin(u * Math.PI * 3) * 0.06;
    } else if (style === "royal") {
      p.rx *= 0.8;
      p.ry = -Math.sin(u * Math.PI) * 0.12;
    }
    return p;
  }

  function sampleSpecial(m, cfg, u, t) {
    var p = defPose();
    var charge = 0, burst = 0;
    if (u < 0.35) {
      charge = easeInOutSine(u / 0.35);
    } else if (u < 0.72) {
      burst = easeOutCubic((u - 0.35) / 0.37);
      charge = 1 - burst;
    } else {
      burst = 1 - easeInOutSine((u - 0.72) / 0.28);
    }
    p.py = 0.04 * charge + 0.10 * burst;
    p.rx = -0.12 * charge + 0.10 * burst;
    p.rz = Math.sin(t * 3.2) * 0.02 * burst;
    var pulse = 1 + 0.055 * Math.sin(u * Math.PI * 6) * burst;
    p.sx = pulse;
    p.sz = pulse;
    p.sy = 1 + 0.04 * charge;
    var style = cfg.style;
    if (style === "heavy") {
      p.py = -0.03 * charge + 0.06 * burst;
      p.rx = -0.06 * charge + 0.20 * burst;
      p.sx = 1 + 0.06 * charge;
      p.sz = 1 + 0.06 * charge;
    } else if (style === "agile") {
      p.py = 0.12 * burst;
      p.rx = 0.10 * burst;
    } else if (style === "float") {
      p.py = 0.12 + 0.22 * burst;
      p.rx = -0.08 * charge;
      p.ry = Math.sin(t * 1.4) * 0.10 * burst;
    } else if (style === "aquatic") {
      p.py = 0.02 + 0.08 * burst;
      p.rz = Math.sin(t * 2.2) * 0.07 * burst;
      p.ry = Math.sin(t * 1.1) * 0.12 * burst;
    } else if (style === "mech") {
      p.rx = 0;
      p.rz = 0;
      p.py = 0.02 * burst;
      p.sx = pulse;
      p.sz = pulse;
    } else if (style === "star") {
      p.ry = u * Math.PI * 0.6;
      p.rz = Math.sin(t * 2) * 0.03 * burst;
    } else if (style === "lazy") {
      p.rx = -0.05 * charge;
      p.rz = 0.18 * burst;
    } else if (style === "nurse") {
      p.rx = 0.08 * burst;
      p.rz = Math.sin(t * 4) * 0.015 * burst;
    } else if (style === "nature") {
      p.rz = Math.sin(t * 2.6) * 0.05 * burst;
      p.ry = Math.sin(t * 1.8) * 0.08 * burst;
    } else if (style === "royal") {
      p.rx = -0.10 * charge + 0.04 * burst;
      p.ry = Math.sin(t * 0.9) * 0.06 * burst;
    }
    return p;
  }

  /* ---------------- événements d'animation ---------------- */

  function startAnim(m, kind, dur, priority) {
    if (!m) return;
    if (m.anim && m.anim.priority > priority && m.anim.kind !== "idle") return;
    m.anim = { kind: kind, t: 0, dur: Math.max(0.1, dur), priority: priority };
  }

  function handleAnimEvent(d) {
    var m = tokenMeshes[d.id];
    if (!m) return;
    /* Périmètre : seuls les champions dotés d'un modèle 3D sont animés.
       Les autres restent des bouteilles inchangées. */
    if (!MODEL_MAP[m.charId]) return;
    var cfg = animCfg(d.charId || m.charId);
    if (d.kind === "move") {
      var pts = [];
      (d.path || []).forEach(function (c) {
        if (!c || c.length < 2) return;
        var p = cellPos(c[0], c[1]);
        pts.push({ x: p.x, z: p.z });
      });
      if (pts.length > 1) {
        m.pathQueue = pts;
        m.walking = true;
      }
    } else if (d.kind === "attack") {
      if (d.tx === undefined || d.ty === undefined) return;
      startAnim(m, "attack", cfg.atk, 3);
      var tp = cellPos(d.tx, d.ty);
      m.attackDir = localDir(m, tp.x, tp.z);
      spawnProjectile(m, cfg, tp.x, tp.z);
    } else if (d.kind === "special") {
      if (d.phase === "release") {
        var rx = m.g.position.x, rz = m.g.position.z;
        if (d.tx !== undefined && d.ty !== undefined) {
          var rp = cellPos(d.tx, d.ty);
          rx = rp.x; rz = rp.z;
        }
        spawnBurstAt(rx, rz, cfg, true);
        m.pulse = 1;
      } else {
        startAnim(m, "special", cfg.spc, 4);
        spawnSpecialStart(m, cfg);
      }
    } else if (d.kind === "hit") {
      m.hitFlash = 1;
      if (effects.length < 34) {
        fxParticles(m.g.position.x, 0.75, m.g.position.z, 0xff5b5b, 6, 0.7, 1.2, 0.45, 0.04);
      }
    } else if (d.kind === "heal") {
      if (effects.length < 34) {
        fxParticles(m.g.position.x, 0.7, m.g.position.z, 0x66ffa8, 8, 0.5, 1.6, 0.65, 0.045);
        fxRingPulse(m.g.position.x, 0.14, m.g.position.z, 0x66ffa8, 1.0, 0.5, 0.03);
      }
    }
  }

  document.addEventListener("luxeria:anim", function (ev) {
    if (!mounted) return;
    var d = ev && ev.detail;
    if (!d || !d.kind) return;
    try { handleAnimEvent(d); } catch (err) { console.error(err); }
  });

  /* ---------------- animation des tokens ---------------- */

  function animateTokens(dt, t) {
    var now = performance.now();
    Object.keys(tokenMeshes).forEach(function (id) {
      var m = tokenMeshes[id];
      if (!m) return;
      var cfg = animCfg(m.charId);

      var moved = 0;
      var isMoving = false;

      if (m.pathQueue && m.pathQueue.length) {
        var speed = cfg.walk;
        var rem = speed * dt;
        while (rem > 0 && m.pathQueue.length) {
          var tgt = m.pathQueue[0];
          var dx = tgt.x - m.g.position.x;
          var dz = tgt.z - m.g.position.z;
          var dist = Math.sqrt(dx * dx + dz * dz);
          if (dist <= rem) {
            m.g.position.x = tgt.x;
            m.g.position.z = tgt.z;
            rem -= dist;
            moved += dist;
            m.pathQueue.shift();
          } else {
            m.g.position.x += (dx / dist) * rem;
            m.g.position.z += (dz / dist) * rem;
            moved += rem;
            rem = 0;
          }
        }
        if (!m.pathQueue.length) { m.pathQueue = null; m.walking = false; }
        isMoving = true;
      } else {
        var bx = m.g.position.x, bz = m.g.position.z;
        m.g.position.x += (m.tx - m.g.position.x) * Math.min(1, dt * 9);
        m.g.position.z += (m.tz - m.g.position.z) * Math.min(1, dt * 9);
        moved = Math.sqrt(Math.pow(m.g.position.x - bx, 2) + Math.pow(m.g.position.z - bz, 2));
        isMoving = moved > 0.002;
      }

      if (m.dying) {
        m.g.position.y -= dt * 1.4;
        m.g.scale.multiplyScalar(Math.max(0.001, 1 - dt * 3));
        if (now - m.deathAt > 500 || m.g.scale.x < 0.03) {
          gTokens.remove(m.g);
          disposeToken(m.g);
          delete tokenMeshes[id];
          delete tokenAnim[id];
        }
        return;
      }

      var spawn = m.g.userData.spawn || 0;
      if (spawn < 1) {
        spawn = Math.min(1, spawn + dt * 4);
        m.g.userData.spawn = spawn;
        var e = 1 - Math.pow(1 - spawn, 3);
        m.g.scale.setScalar(e);
      }

      if (!m.body) return;

      /* direction réelle du déplacement (lissée) */
      if (moved > 0.0004) {
        var ndx = (m.g.position.x - m.lastPos.x) / moved;
        var ndz = (m.g.position.z - m.lastPos.z) / moved;
        m.moveDirX = decayTo(m.moveDirX || 0, ndx, 9, dt);
        m.moveDirZ = decayTo(m.moveDirZ || 0, ndz, 9, dt);
        m.walkPhase += moved * (cfg.freq * 0.9);
      }
      m.lastPos.x = m.g.position.x;
      m.lastPos.z = m.g.position.z;

      var pose = null;
      if (m.anim && (m.anim.kind === "attack" || m.anim.kind === "special")) {
        m.anim.t += dt;
        var u = m.anim.t / m.anim.dur;
        if (u >= 1) {
          m.anim = { kind: "idle", t: 0, dur: 0, priority: 0 };
        } else if (m.anim.kind === "attack") {
          pose = sampleAttack(m, cfg, u);
        } else {
          pose = sampleSpecial(m, cfg, u, t);
        }
      }
      if (!pose) {
        if (isMoving && moved > 0.0008 && MODEL_MAP[m.charId]) {
          var gy = m.g.rotation.y, c = Math.cos(gy), s = Math.sin(gy);
          var wdx = m.moveDirX || 0, wdz = m.moveDirZ || 1;
          var ld = { x: wdx * c + wdz * s, z: -wdx * s + wdz * c };
          pose = sampleWalk(m, cfg, m.walkPhase, ld);
        } else {
          pose = sampleIdle(cfg.style, t, m.phase, cfg);
        }
      }

      /* secousse d'impact */
      if (m.hitFlash > 0) {
        m.hitFlash = Math.max(0, m.hitFlash - dt * 3.5);
        pose.px += Math.sin(now * 0.05) * 0.035 * m.hitFlash;
        pose.pz += Math.cos(now * 0.045) * 0.022 * m.hitFlash;
        pose.rz += Math.sin(now * 0.06) * 0.02 * m.hitFlash;
      }
      /* impulsion de libération de capacité */
      if (m.pulse > 0) {
        m.pulse = Math.max(0, m.pulse - dt * 2.2);
        var pu = 1 + 0.10 * Math.sin(m.pulse * Math.PI);
        pose.sx *= pu;
        pose.sy *= pu;
        pose.sz *= pu;
      }

      var b = m.body, k = 18;
      b.position.x = decayTo(b.position.x, pose.px, k, dt);
      b.position.y = decayTo(b.position.y, pose.py, k, dt);
      b.position.z = decayTo(b.position.z, pose.pz, k, dt);
      b.rotation.x = decayTo(b.rotation.x, pose.rx, k, dt);
      b.rotation.y = decayTo(b.rotation.y, pose.ry, k, dt);
      b.rotation.z = decayTo(b.rotation.z, pose.rz, k, dt);
      b.scale.x = decayTo(b.scale.x, pose.sx, k, dt);
      b.scale.y = decayTo(b.scale.y, pose.sy, k, dt);
      b.scale.z = decayTo(b.scale.z, pose.sz, k, dt);

      m.g.position.y = 0;

      /* poussière de pas discrète */
      if (isMoving && moved > 0.0008 && MODEL_MAP[m.charId] && cfg.style !== "float") {
        m.stepAcc = (m.stepAcc || 0) + moved;
        if (m.stepAcc > 0.8) {
          m.stepAcc = 0;
          if (effects.length < 26) {
            fxParticles(m.g.position.x, 0.08, m.g.position.z, cfg.color, 2, 0.16, 0.3, 0.32, 0.032);
          }
        }
      }
    });
  }


  function frame(now) {
    requestAnimationFrame(frame);
    if (!mounted) return;

    var tab = el(SECTION_ID);
    if (!tab || !tab.classList.contains("active")) return;

    var dt = Math.min((now - lastFrame) / 1000, 0.05) || 0.016;
    lastFrame = now;
    var t = now / 1000;

    if (now - lastSync > 180) {
      lastSync = now;
      sync(false);
    }

    applyCamera();
    animateDecor(t);
    animateTokens(dt, t);
    updateEffects(dt);

    renderer.render(scene, camera);
  }

  /* ---------------- activation de l'onglet ---------------- */

  function activate() {
    ensureThree(function () {
      mount();
      if (!mounted) return;
      loadAllModels();
      resize();
      sync(true);
      lastFrame = performance.now();
    });
  }

  function bindTab() {
    var btn = document.querySelector('.tab-btn[data-tab="' + TAB_ID + '"]');
    if (!btn) return;
    btn.addEventListener("click", function () {
      requestAnimationFrame(activate);
    });

    var recenter = el("b3d-recenter");
    if (recenter) recenter.addEventListener("click", function () {
      cam.topView = false;
      cam.savedPhi = 0.98;
      cam.rT = Math.max(cur.cols, cur.rows) * 1.16 + 5;
      cam.thetaT = (state.turn === "A" ? 0.85 + Math.PI : 0.85);
      cam.phiT = 0.98;
      cam.targetT.set(0, 0.6, 0);
      var tv = el("b3d-topview");
      if (tv) { tv.textContent = "⤓ Vue de haut"; tv.classList.remove("active"); }
    });

    var topview = el("b3d-topview");
    if (topview) topview.addEventListener("click", function () {
      if (cam.topView) {
        cam.phiT = cam.savedPhi || 0.98;
        cam.topView = false;
        topview.textContent = "⤓ Vue de haut";
        topview.classList.remove("active");
      } else {
        cam.savedPhi = cam.phi;
        cam.phiT = 0.02;
        cam.rT = Math.max(cur.cols, cur.rows) * 1.3 + 3;
        /* Vue de haut : terrain parfaitement droit (axe X horizontal). */
        cam.thetaT = 0;
        cam.topView = true;
        topview.textContent = "◉ Vue 3D";
        topview.classList.add("active");
      }
    });

    var fullscreen = el("b3d-fullscreen");
    if (fullscreen) fullscreen.addEventListener("click", function () {
      var host = el("board3d");
      if (!host) return;
      if (!document.fullscreenElement) {
        document.body.classList.add("bigscreen3d");
        if (host.requestFullscreen) host.requestFullscreen().catch(function () {});
        else if (host.webkitRequestFullscreen) host.webkitRequestFullscreen();
        fullscreen.textContent = "✕ Quitter";
      } else {
        document.body.classList.remove("bigscreen3d");
        if (document.exitFullscreen) document.exitFullscreen();
        fullscreen.textContent = "⛶ Grand écran";
      }
    });
    document.addEventListener("fullscreenchange", function () {
      var fs = el("b3d-fullscreen");
      if (document.fullscreenElement) {
        if (fs) fs.textContent = "✕ Quitter";
      } else {
        document.body.classList.remove("bigscreen3d");
        if (fs) fs.textContent = "⛶ Grand écran";
      }
      if (mounted) { resize(); }
    });

    var stoptimer = el("b3d-stoptimer");
    if (stoptimer) stoptimer.addEventListener("click", function () {
      timerStopped = true;
      stopTurnTimer();
      stoptimer.textContent = "⏸ Arrêté";
    });

    var ability = el("b3d-ability");
    if (ability) ability.addEventListener("click", function () {
      if (typeof selectedTokenId !== "undefined" && selectedTokenId && typeof useAbility === "function") {
        useAbility(selectedTokenId);
      }
      sync(true);
    });
    var next = el("b3d-next");
    if (next) next.addEventListener("click", function () {
      var b = el("next-turn");
      if (b) b.click();
      timerStopped = false;
      var st = el("b3d-stoptimer");
      if (st) st.textContent = "⏸ Stop chrono";
      sync(true);
    });

    var undo = el("b3d-undo");
    if (undo) undo.addEventListener("click", function () {
      var b = el("undo-btn");
      if (b) b.click();
      sync(true);
    });

    var help = el("b3d-help");
    if (help) help.addEventListener("click", function () {
      help.classList.toggle("open");
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindTab);
  } else {
    bindTab();
  }

  /* Point d'accès pour les tests et le debug (console navigateur). */
  window.__lux3d = {
    get mounted() { return mounted; },
    get scene() { return scene; },
    get renderer() { return renderer; },
    get camera() { return camera; },
    get cam() { return cam; },
    cameraSide: cameraSide,
    get loadedModels() { return loadedModels; },
    get loadingModels() { return loadingModels; },
    tokenAnimCount: function () {
      var n = 0;
      Object.keys(tokenMeshes).forEach(function (id) {
        var m = tokenMeshes[id];
        if (m && ((m.anim && m.anim.kind !== "idle") || m.walking)) n++;
      });
      return n;
    },
    effectsCount: function () { return effects.length; },
    playAnim: function (kind, detail) {
      detail = detail || {};
      detail.kind = kind;
      try { document.dispatchEvent(new CustomEvent("luxeria:anim", { detail: detail })); } catch (e) {}
    },
    loadAllModels: loadAllModels,
    loadModel: loadModel,
    mount: mount,
    get tokens() { return tokenMeshes; },
    get cells() { return cur; },
    stats: function () {
      if (!renderer) return null;
      var i = renderer.info;
      return {
        drawCalls: i.render.calls,
        triangles: i.render.triangles,
        geometries: i.memory.geometries,
        textures: i.memory.textures,
        tokens: Object.keys(tokenMeshes).length
      };
    },
    sync: function () { sync(true); },
    frame: frame,
    activate: activate
  };

  requestAnimationFrame(frame);
})();
