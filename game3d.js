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

  var TAB_ID = "board";
  var SECTION_ID = "tab-board";
  var HOST_ID = "board3d-canvas";

  /* ---------------- couleurs (alignées sur le thème du site) ---------------- */

  var COL = {
    bg: 0x1b2636,
    teamA: 0xffc93a,
    teamB: 0x9b55ff,
    teamC: 0x43d9a3,
    teamD: 0x4f8cff,
    white: 0xf4f8ff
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
    var tint = parseInt(String((typeof CAST_COLORS !== "undefined" && CAST_COLORS[charId]) || "#ffffff").slice(1), 16);
    return ANIM_CFG[charId] || { style: "royal", walk: 1.1, freq: 5, bob: 0.045, lean: 0.04, atk: 0.52, spc: 1.2, color: tint, accent: 0xffffff };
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
  var scenery = null, board = null;   // décor (board3d.js) : île et ciel / cases et murs
  var mood = {}, lamps = [];          // lumières de la carte ; nombre fixe de lampes
  var gTokens = null;
  var rig = null, play = null, focusPass = null;   // caméra, interaction, flou de cinématique
  var hostEl = null;

  var tokenMeshes = {};        // id -> { g, body, label, tx, tz, hp, phase, dying }
  var effects = [];            // VFX 3D ephemeres
  var cur = { cols: 15, rows: 10, ox: 0, oz: 0, mapId: null };
  var staticSig = "";
  var dirty = true;                                // l'état a changé depuis la dernière image
  var follow = null, lastPov = null, lastPhase = null, framed = false;
  var opts = { assist: true, cine: true, autoQuality: true };         // réglages du joueur (hud3d.js)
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
          if (m.map && !(m.map.userData && m.map.userData.shared)) m.map.dispose();
          m.dispose();
        });
      }
    });
  }

  /* Retire un token de la scène sans détruire les géométries/matériaux du GLB
     (ils sont partagés par tous les clones du même champion). */
  function disposeToken(root) {
    if (root.userData.actor) root.userData.actor.dispose();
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

  /* Three r149 traite les codes hexadécimaux comme des valeurs linéaires : sans
     cette conversion, toutes les teintes du plateau sortent délavées. */
  function lin(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }

  function std(color, o) {
    o = o || {};
    return new THREE.MeshStandardMaterial({
      color: lin(color),
      roughness: o.roughness !== undefined ? o.roughness : 0.65,
      metalness: o.metalness !== undefined ? o.metalness : 0.25,
      emissive: lin(o.emissive !== undefined ? o.emissive : 0x000000),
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

    function draw() {
      g.clearRect(0, 0, 256, 84);
      g.textAlign = "center";
      g.textBaseline = "middle";

      g.font = "700 26px Luxeria, Cinzel, Georgia, serif";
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
        g.font = "700 15px Luxeria, Cinzel, Georgia, serif";
        g.fillStyle = "rgba(220,232,245,0.85)";
        g.fillText(sub, 128, 45);
      }
    }
    draw();

    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    // la police peut arriver après la construction du plateau : on redessine alors le texte
    var font = "700 26px Luxeria";
    if (document.fonts && !document.fonts.check(font)) {
      document.fonts.load(font).then(function () { draw(); tex.needsUpdate = true; }, function () {});
    }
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
  var failedModels = {};    // introuvables : une seule tentative, puis bouteille

  /* Mapping champion -> fichier GLB */
  var MODEL_VERSION = 15;   // a incrementer quand les GLB sont remplaces (cache navigateur)
  var MODEL_MAP = {
    braut: "braut-rig.glb",
    ad: "ad-rig.glb",
    scrab: "scrab-rig.glb",
    xixz: "xixz-rig.glb",
    cazou: "cazou-rig.glb",
    vini: "vini-rig.glb",
    koga: "koga-rig.glb",
    jay: "jay-rig.glb",
    abyss: "abyss-rig.glb",
    prince: "prince-rig.glb",
    ark: "ark-rig.glb",
    betta: "betta-rig.glb",
    calix: "calix-rig.glb",
    dicrum: "dicrum-rig.glb",
    fakie: "fakie-rig.glb",
    guard: "guard-rig.glb",
    ranium: "ranium-rig.glb",
    rapido: "rapido-rig.glb",
    se7en: "se7en-rig.glb",
    moms: "moms-rig.glb"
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

  var loadTries = {};
  function loadModel(charId) {
    if (loadedModels[charId] || loadingModels[charId]) return;
    if (!MODEL_MAP[charId]) return;
    loadingModels[charId] = true;
    ensureGLTFLoader(function () {
      if (!gltfLoader) { delete loadingModels[charId]; failedModels[charId] = true; return; }
      gltfLoader.load("models/" + MODEL_MAP[charId] + "?v=" + MODEL_VERSION, function (gltf) {
        var model = gltf.scene;
        model.traverse(function (child) {
          if (child.isMesh) { child.castShadow = true; child.receiveShadow = true; }
        });
        if (!isHero(charId)) {
        var box = new THREE.Box3().setFromObject(model);
        var size = box.getSize(new THREE.Vector3());
        var scale = 1.0 / Math.max(size.x, size.y, size.z);
        model.scale.setScalar(scale);
        var box2 = new THREE.Box3().setFromObject(model);
        var c2 = box2.getCenter(new THREE.Vector3());
        model.position.x -= c2.x;
        model.position.z -= c2.z;
        }
        loadedModels[charId] = model;
        delete loadingModels[charId];
        if (isHero(charId)) queueLod(model);
        // remove existing bottle meshes for this charId so they get recreated as GLB
        Object.keys(tokenMeshes).forEach(function (id) {
          var m = tokenMeshes[id];
          var tok = (typeof tokenById === "function") ? tokenById(id) : null;
          if (tok && tok.charId === charId) {
            gTokens.remove(m.g);
            disposeToken(m.g);
            dropOrbs(tokenMeshes[id]); delete tokenMeshes[id];
          }
        });
        if (mounted) sync(true);
      }, undefined, function (e) {
        /* réseau capricieux : deux nouvelles tentatives avant la fiole de secours */
        loadTries[charId] = (loadTries[charId] || 0) + 1;
        if (loadTries[charId] < 3) { setTimeout(function () { delete loadingModels[charId]; loadModel(charId); }, 900 * loadTries[charId]); return; }
        console.error("GLB load failed for " + charId + ":", e);
        delete loadingModels[charId];
        failedModels[charId] = true;
        // fallback: remove placeholder so syncTokens creates a bottle
        Object.keys(tokenMeshes).forEach(function (id) {
          var m = tokenMeshes[id];
          var tok = (typeof tokenById === "function") ? tokenById(id) : null;
          if (tok && tok.charId === charId && m && m.isPlaceholder) {
            gTokens.remove(m.g);
            disposeToken(m.g);
            dropOrbs(tokenMeshes[id]); delete tokenMeshes[id];
          }
        });
        if (mounted) sync(true);
      });
    });
  }

  /* Champions de la partie d'abord en jeu, puis en réserve ; trois à la fois. */
  function neededModels() {
    var ids = [], seen = {};
    function add(id) { if (!seen[id] && MODEL_MAP[id]) { seen[id] = true; ids.push(id); } }
    (state.tokens || []).forEach(function (t) { add(t.charId); });
    activeTeams3d().forEach(function (p) { (state.starters && state.starters[p] || []).forEach(add); });
    activeTeams3d().forEach(function (p) { (state.decks && state.decks[p] || []).forEach(add); });
    return ids;
  }

  function loadAllModels() {
    var busyNow = Object.keys(loadingModels).length;
    neededModels().some(function (id) {
      if (loadedModels[id] || loadingModels[id] || failedModels[id]) return false;
      if (busyNow >= 3) return true;
      busyNow++; loadModel(id);
      return false;
    });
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
    if (opts.autoQuality) { try { perf.step = Math.min(STEPS.length - 1, Math.max(0, (parseInt(localStorage.getItem("luxeriaQuality"), 10) || 0) - 1)); } catch (e) { perf.step = 0; } }
    renderer.setPixelRatio(pixelRatio(perf.step));
    renderer.setSize(hostEl.clientWidth || 800, hostEl.clientHeight || 520);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = STEPS[perf.step].soft ? THREE.PCFSoftShadowMap : THREE.BasicShadowMap;
    renderer.shadowMap.autoUpdate = false;       // cadencé par govern()
    hostEl.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(COL.bg);   // le fond n'est pas converti par Three
    scene.fog = new THREE.Fog(COL.bg, 34, 62);
    

    camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
    mood.hemi = new THREE.HemisphereLight(0xb9d2ff, 0x3a3346, 0.62);
    scene.add(mood.hemi);

    var key = new THREE.DirectionalLight(0xfff2dd, 1.45);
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
    mood.key = key;

    var fill = new THREE.DirectionalLight(0x7fb2ff, 0.5);
    fill.position.set(-9, 7, -8);
    scene.add(fill);
    mood.fill = fill;
    for (var li = 0; li < 5; li++) { var lamp = new THREE.PointLight(0xffffff, 0, 4, 2); lamps.push(lamp); scene.add(lamp); }

    world = new THREE.Group();
    scene.add(world);

    gStatic = new THREE.Group();
    gTokens = new THREE.Group();
    world.add(gStatic, gTokens);

    rig = LuxCamera.create(THREE, camera, {
      size: function () { return cur; },
      subject: subject,
      blockers: function () { return board && board.blockers; },
      safe: function () { return window.LuxHud ? LuxHud.safe() : { top: 0.1, bottom: 0.2, left: 0.02, right: 0.02 }; },
      assist: function () { return opts.assist; },
      lost: function () { if (window.LuxHud) { LuxHud.toast("Ce champion n'est plus en jeu : retour à la vue tactique."); LuxHud.refresh(); } }
    });
    focusPass = LuxCamera.createFocus(THREE, renderer);
    play = LuxPlay.create({
      THREE: THREE, lin: lin, world: world, camera: camera, canvas: renderer.domElement, rig: rig, tokens: tokenMeshes,
      size: function () { return cur; }, cellPos: cellPos, heightOf: heightOf, staticSig: function () { return staticSig; },
      cine: function () { return cine; }, skipCine: function () { if (!cine) return false; cineSkip(); return true; },
      sync: sync, active: visible
    });
    window.addEventListener("resize", resize);
    mounted = true;
    resize();
  }

  /* ---------------- fluidité ----------------
     La finesse de l'image suit ce que l'appareil sait afficher : si les images
     tardent, on réduit par paliers la définition, puis la fréquence des ombres ;
     on remonte quand il y a de la marge. Modèles, lumières et effets ne changent
     pas. Un palier qui n'apporte rien (écran à 30 Hz, processeur limitant) est
     annulé : inutile de dégrader l'image pour rien. */
  var STEPS = [
    { px: 2, shadow: 1, soft: true, blur: true }, { px: 1.5, shadow: 1, soft: true, blur: true }, { px: 1.25, shadow: 2, soft: true, blur: true },
    { px: 1, shadow: 2, soft: true, blur: false }, { px: 0.8, shadow: 3, soft: false, blur: false }, { px: 0.65, shadow: 4, soft: false, blur: false }
  ];
  /* base : dernier palier utile ; before : durée d'image à ce palier, tant qu'on cherche mieux plus bas */
  var perf = { step: 0, base: 0, floor: STEPS.length - 1, sum: 0, n: 0, good: 0, before: 0, wait: 0, up: 0, count: 0 };

  function pixelRatio(i) { return Math.min(window.devicePixelRatio || 1, STEPS[i].px); }
  function applyStep(i) {
    perf.step = i;
    if (Math.abs(renderer.getPixelRatio() - pixelRatio(i)) > 0.01) renderer.setPixelRatio(pixelRatio(i));
    var type = STEPS[i].soft ? THREE.PCFSoftShadowMap : THREE.BasicShadowMap;
    if (renderer.shadowMap.type !== type) {
      renderer.shadowMap.type = type;
      scene.traverse(function (o) { if (o.receiveShadow && o.material) [].concat(o.material).forEach(function (m) { m.needsUpdate = true; }); });
    }
  }
  function setStep(i) {
    applyStep(i); perf.sum = perf.n = perf.good = 0; perf.wait = 700;
    try { localStorage.setItem("luxeriaQuality", String(i)); } catch (e) { /* stockage bloqué */ }
  }
  /* palier suivant qui change vraiment quelque chose sur cet écran */
  function lower(i) {
    var k = i + 1;
    while (k < perf.floor && pixelRatio(k) === pixelRatio(i) && STEPS[k].shadow === STEPS[i].shadow) k++;
    return k;
  }
  function govern(ms) {
    renderer.shadowMap.needsUpdate = ++perf.count % STEPS[perf.step].shadow === 0;
    if (!opts.autoQuality) return;
    if (ms > 1500 || LuxView.loading().done < LuxView.loading().total) { perf.sum = perf.n = 0; perf.wait = 700; return; }
    if (perf.wait > 0) { perf.wait -= Math.min(ms, 250); return; }
    perf.sum += ms; perf.n++;
    if (perf.n < 50 && !(perf.sum > 1200 && perf.n >= 5)) return;
    var avg = perf.sum / perf.n, i = perf.step;
    perf.sum = perf.n = 0;
    if (perf.before) {                                   // la baisse en cours a-t-elle servi ?
      if (avg < perf.before * 0.92) { perf.base = i; perf.before = 0; }
      else if (i < perf.floor) { setStep(lower(i)); return; }        // pas encore : le palier suivant peut-être
      else { perf.before = 0; perf.floor = perf.base; setStep(perf.base); return; }
    }
    if (avg > 23 && i < perf.floor) {
      perf.base = i; perf.before = avg; setStep(lower(i)); perf.up = perf.up || 6;
    } else if (avg < 17.6 && i > 0 && ++perf.good > (perf.up || 6)) { setStep(i - 1); perf.base = i - 1; perf.up = (perf.up || 6) * 3; }
  }

  /* ---------------- modèles vus de loin ----------------
     En vue tactique un héros occupe un dixième de l'écran : le quart de ses
     triangles suffit. Mêmes sommets, même squelette, même matière ; le modèle
     complet revient dès que la caméra approche. */
  var simplifier = null, lodQueue = [];
  function lodGeometry(geo) {
    var P = geo.attributes.position, N = geo.attributes.normal, n = P.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), i;
    for (i = 0; i < n; i++) {
      pos[i * 3] = P.getX(i); pos[i * 3 + 1] = P.getY(i); pos[i * 3 + 2] = P.getZ(i);
      if (N) { nor[i * 3] = N.getX(i); nor[i * 3 + 1] = N.getY(i); nor[i * 3 + 2] = N.getZ(i); }
    }
    var src = new Uint32Array(geo.index.array), out = simplifier.simplifyWithAttributes(src, pos, 3, nor, 3, [0.3, 0.3, 0.3], null, Math.floor(src.length / 12) * 3, 0.03)[0];
    if (!out.length || out.length > src.length * 0.7) return null;
    var g = new THREE.BufferGeometry();
    Object.keys(geo.attributes).forEach(function (k) { g.setAttribute(k, geo.attributes[k]); });
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? out : new Uint16Array(out), 1));
    g.boundingBox = geo.boundingBox; g.boundingSphere = geo.boundingSphere;
    return g;
  }
  function queueLod(model) {
    model.traverse(function (o) { if (o.isSkinnedMesh && o.geometry.index) lodQueue.push(o.geometry); });
    if (lodQueue.length > 1 && simplifier !== null) return;
    simplifier = simplifier || false;
    import("./vendor/meshopt_simplifier.js").then(function (M) { return M.MeshoptSimplifier.ready.then(function () { simplifier = M.MeshoptSimplifier; }); })
      .catch(function () { lodQueue = []; });            // sans l'outil : modèles complets partout
  }
  /* un modèle par image au plus, hors action */
  function stepLod() {
    if (!simplifier || !lodQueue.length || cine) return;
    var g = lodQueue.shift();
    try { g.userData.lod = lodGeometry(g); } catch (e) { g.userData.lod = null; }
  }
  var lodV = null;
  function syncLod(m) {
    var o = m.actor.mesh, full = o.userData.full || (o.userData.full = o.geometry);
    if (!full.userData.lod) return;
    lodV = lodV || new THREE.Vector3();
    /* part de la hauteur de l'écran occupée par le héros */
    m.size = m.actor.def.height / Math.max(0.1, camera.position.distanceTo(m.g.getWorldPosition(lodV))) / (2 * Math.tan(camera.fov * Math.PI / 360));
    var far = m.size < (o.geometry === full ? 0.2 : 0.23);
    m.actor.far = far;                                 // yeux animés de près seulement
    if (far !== (o.geometry !== full)) o.geometry = far ? full.userData.lod : full;
  }

  /* Tout ce qui se compile ou s'alloue une seule fois l'est pendant l'entrée des
     champions, jamais au milieu d'un coup. Les cinématiques passent par une image
     intermédiaire, pour laquelle chaque matière a sa propre version. */
  var prepared = "";
  function prepare() {
    renderer.info.programs.forEach(function (p) { if (!p.kept) { p.kept = true; p.usedTimes++; } });   // gardés d'un effet à l'autre
    var L = LuxView.loading(), key = L.total + ":" + state.mapName + ":" + state.phase;
    if (cine || L.done < L.total || !L.total || prepared === key || !Object.keys(tokenMeshes).length) return;
    prepared = key;
    if (focusPass && STEPS[perf.step].blur) { focusPass.render(scene, camera, 20, 0); renderer.render(scene, camera); }
    perf.wait = 700;
  }
  function setAutoQuality(on) {
    opts.autoQuality = on;
    if (renderer && !on) setStep(0);
  }

  function resize() {
    if (!renderer || !hostEl) return;
    var w = hostEl.clientWidth || 800;
    var h = hostEl.clientHeight || 520;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    var before = camera.aspect;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    /* autre écran ou autre orientation : on recadre le plateau */
    if (framed && Math.abs(before - camera.aspect) > 0.02) {
      rig.frameBoard(rig.tac.topView ? topTheta() : teamTheta(pov()), rig.tac.topView);
      lastZone = ""; frameZone();          // téléphone tourné : de nouveau près du champion choisi
    }
  }

  function visible() { var tab = el(SECTION_ID); return mounted && !!tab && tab.classList.contains("active") && !isOnHome(); }

  /* ---------------- construction du décor ---------------- */

  function buildStatic() {
    var map = GAME.maps[state.mapName] || GAME.map;
    if (!map) return;

    cur.cols = map.cols || 15;
    cur.rows = map.rows || 10;
    cur.ox = -(cur.cols - 1) / 2;
    cur.oz = -(cur.rows - 1) / 2;
    cur.mapId = state.mapName;

    if (gStatic) {
      world.remove(gStatic);
      if (board) board.dispose();
      board = null;
    }
    gStatic = new THREE.Group();
    world.add(gStatic);

    var ctx = {
      THREE: THREE, lin: lin, softTex: softTex, label: makeLabel, id: state.mapName, cols: cur.cols, rows: cur.rows,
      kind: function (x, y) {
        if (map.tiles && map.tiles[y] && map.tiles[y][x] === 1) return "rock";
        if ((map.voidCells || []).some(function (v) { return v[0] === x && v[1] === y; })) return "void";
        if (graveHidden(x, y) || veiled("cell", x, y)) return null;            // révélée plus tard
        /* vide posé en cours de partie (KOGA, CALIX) */
        var sp = (state.specialCells || []).filter(function (c) { return c.x === x && c.y === y; })[0];
        if (sp && sp.type === "block") return "block";
        return isFire(x, y) ? "fire" : isHealCell(x, y) || (sp && sp.type === "heal") ? "heal" : isSpeedCell(x, y) ? "speed" : null;
      },
      occupied: function (x, y) { return state.tokens.some(function (t) { return !t.dead && t.x === x && t.y === y; }); },
      zones: activeTeams3d().map(function (p) { return { cells: ((map.startZones || {})[p] || []).filter(Boolean), color: teamColor3d(p) }; }),
      edges: mapWalls(),
      ark: (state.arkWalls || []).filter(function (w) { return w && w.key && !veiled("wall", 0, 0, w.key); }).map(function (w) { return w.key; }),
      crates: (state.walls || []).filter(Boolean),
      domes: (state.guardZones || []).filter(function (z) { return z && !veiled("dome", z.x, z.y); }).map(function (z) { return { x: z.x, y: z.y, color: teamColor3d(z.player) }; }),
      /* objectifs : aucun en mode sans réserve ; ailleurs, seulement une fois posés */
      objectives: typeof noReserveMode === "function" && noReserveMode() ? [] : activeTeams3d().filter(function (p) { return state.objectivePos && state.objectivePos[p] && !(finale && finale.boom === p); }).map(function (p) {
        return { team: p, x: state.objectivePos[p].x, y: state.objectivePos[p].y, color: teamColor3d(p), css: p === "A" ? "#ffe39a" : "#d9b8ff", hp: state.objectives && typeof state.objectives[p] === "number" ? state.objectives[p] : 20 };
      })
    };
    var key = state.mapName + "," + cur.cols + "x" + cur.rows;
    if (!scenery || scenery.key !== key) {
      if (scenery) { scene.remove(scenery.group); scenery.dispose(); }
      scenery = LuxBoard.scenery(ctx); scenery.key = key; scene.add(scenery.group);
      applyMood(scenery.theme);
    }
    board = LuxBoard.cells(ctx);
    gStatic.add(board.group);
    lightBoard();
  }

  function lightBoard() {
    var picked = LuxBoard.pickLights(board.lights, lamps.length);
    lamps.forEach(function (l, i) {
      var q = picked[i];
      l.lent = null; l.intensity = q ? q.i : 0;
      if (q) { l.color.copy(lin(q.c)); l.distance = q.d; l.position.set(q.x, q.y, q.z); }
    });
  }

  /* Un effet éclaire vraiment la scène en empruntant la lampe la moins utile de la carte : leur
     nombre ne change jamais (sinon toutes les matières se recompilent). returnLamp() la rend. */
  function borrowLamp(P, color, reach) {
    function far(l) { return l.intensity ? l.position.distanceTo(P) : 99; }
    var l = finale ? null : lamps.filter(function (q) { return !q.lent; }).sort(function (a, b) { return far(b) - far(a); })[0];
    if (!l) return null;
    l.lent = { c: l.color.clone(), i: l.intensity, d: l.distance, p: l.position.clone() };
    l.color.copy(lin(color)); l.distance = reach; l.intensity = 0; l.position.copy(P);
    return l;
  }
  function returnLamp(l) {
    var h = l && l.lent; if (!h) return;
    l.color.copy(h.c); l.distance = h.d; l.position.copy(h.p); l.intensity = 0; l.lent = null;
    if (h.i) addEffect(new THREE.Group(), 0.5, 0, function (e, u) { if (!l.lent && !finale) l.intensity = h.i * u; });
  }

  /* Lumière et brume de la carte. Une pluie en cours garde sa teinte : elle
     mémorise la couleur du ciel, on la relance donc sur la nouvelle. */
  function applyMood(T) {
    dropRain();
    mood.hemi.color.copy(lin(T.hemi[0])); mood.hemi.groundColor.copy(lin(T.hemi[1])); mood.hemi.intensity = T.hemi[2];
    mood.key.color.copy(lin(T.key[0])); mood.key.intensity = T.key[1];
    mood.fill.color.copy(lin(T.fill[0])); mood.fill.intensity = T.fill[1];
    /* fond et brume sont appliqués après la conversion des couleurs : codes bruts */
    scene.background = new THREE.Color(T.fog); scene.fog.color.set(T.fog);
  }

  /* ---------------- bouteilles (champions) ---------------- */

  /* ---------------- héros animés (squelette, voir anim3d.js) ---------------- */

  function isHero(charId) { return !!(window.LuxAnim && LuxAnim.has(charId)); }

  /* L'équipe A joue en or, la B en violet ; C et D gardent les couleurs d'origine. */
  var TEAM_SKIN = { A: "or", B: "violet" };

  function makeHero(charId, team) {
    var g = new THREE.Group(), pivot = new THREE.Group();
    var actor = LuxAnim.create(THREE, loadedModels[charId], charId, TEAM_SKIN[team]);
    actor.root.scale.setScalar(actor.def.height);
    pivot.add(actor.root);
    g.add(pivot);
    g.userData.body = pivot;
    g.userData.actor = actor;
    var ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.43, 0.035, 10, 36),
      std(teamColor3d(team), { emissive: teamColor3d(team), emissiveIntensity: 0.18, roughness: 0.4, metalness: 0 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.115;
    g.add(ring);
    /* halo des poings, visible tant que la capacité est chargée */
    actor.glows = ["handL", "handR"].map(function (b) {
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex(), color: lin(actor.def.look.glow || 0xffffff), toneMapped: false, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.position.set(b === "handL" ? 0.05 : -0.05, 0, 0.01);
      sp.visible = false;
      actor.bones[b].add(sp);
      return sp;
    });
    return g;
  }

  /* Regard initial : vers le centre du plateau. */
  function homeYaw(x, z) {
    return Math.abs(x) / cur.cols >= Math.abs(z) / cur.rows ? (x > 0 ? -Math.PI / 2 : Math.PI / 2) : (z > 0 ? Math.PI : 0);
  }

  function makeBottle(charId, team) {
    /* Si un modèle GLB est chargé pour ce champion, l'utiliser. */
    var model = loadedModels[charId];
    if (model && isHero(charId)) return makeHero(charId, team);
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
        std(teamColor3d(team), { emissive: teamColor3d(team), emissiveIntensity: 0.25, roughness: 0.3, metalness: 0.5 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;
      group.add(ring);
      if (team === "B") group.rotation.y = Math.PI;
      return group;
    }
    /* Pas encore de modèle : une fiole à son image (flask3d.js). */
    var c = charById(charId);
    var g = LuxFlask.create(THREE, {
      id: charId, role: c ? c.role : "expert", color: CAST_COLORS[charId] || "#7fd6ff", team: teamColor3d(team),
      icon: window.LuxHud && LuxHud.path(charId)
    });
    if (team === "B") g.rotation.y = Math.PI;
    return g;
  }

  /* PV affichés : ils changent quand le coup porte à l'écran, avec un chiffre. */
  function showHp(m, id, hp) {
    var d = hp - m.hp, last = (state.log || [])[(state.log || []).length - 1];
    m.hp = hp;
    /* d'où vient le soin : BETTA, une case ou JAY rendent tous 1 PV */
    var by = d > 0 && m.healBy ? m.healBy.join(" · ") : "";
    m.healBy = null;
    if (d && window.LuxHud && !(last && String(last.msg).indexOf("↩") === 0)) LuxHud.float(id, d, by);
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
        if (hasGLB && !loadedModels[t.charId] && !failedModels[t.charId]) {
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
        var maxHp = ch ? hpMax(t) : t.hp;
        m = tokenMeshes[t.id] = {
          id: t.id, g: g,
          body: g.userData.body || null,
          actor: g.userData.actor || null,
          player: t.player,
          yaw: homeYaw(p.x, p.z),
          queue: [], act: null, wait: null,
          tx: p.x, tz: p.z,
          hp: t.hp, maxHp: maxHp,
          phase: Math.random() * 6.28,
          dying: false,
          charId: t.charId,
          isPlaceholder: hasGLB && !loadedModels[t.charId] && !failedModels[t.charId],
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

      if (m.hp !== t.hp && !waiting(m)) showHp(m, t.id, t.hp);
    });

    Object.keys(tokenMeshes).forEach(function (id) {
      var m = tokenMeshes[id];
      if (alive[id] || m.dying) return;
      if (waiting(m) || (m.actor && attacking(m) && !m.lateAt)) {
        /* attendre l'impact (ou la fin de sa propre attaque) avant de tomber */
        if (m.actor && !waiting(m)) m.lateAt = performance.now();
        return;
      }
      if (m.actor && attacking(m) && performance.now() - m.lateAt < 2500) return;
      /* KOGA reste debout tant que son joueur choisit la case qu'il laisse. */
      var will = pendingDeathTile && m.actor && m.actor.def.legacy && cellPos(pendingDeathTile.x, pendingDeathTile.y);
      if (will && Math.abs(will.x - m.tx) + Math.abs(will.z - m.tz) < 0.1) { if (m.hp > 0) showHp(m, id, 0); return; }
      m.dying = true;
      if (m.hp > 0) showHp(m, id, 0);
      if (m.actor) { m.queue.length = 0; m.act = null; m.pathQueue = null; playDefeat(m); }
      m.deathAt = performance.now();
    });
  }

  /* ---------------- synchronisation avec l'état du jeu ---------------- */

  /* La case laissée à une élimination n'apparaît qu'au geste du héros. */
  function graveHidden(x, y) {
    var p = cellPos(x, y);
    return Object.keys(tokenMeshes).some(function (id) {
      var m = tokenMeshes[id];
      return m.actor && m.actor.def.legacy && !m.seeded && Math.abs(m.tx - p.x) + Math.abs(m.tz - p.z) < 0.1 && !tokenById(id);
    });
  }

  /* Contenu de la carte : l'éditeur peut la modifier sans changer son nom. */
  function mapSignature() {
    var m = GAME.maps[state.mapName] || GAME.map || {};
    return JSON.stringify([m.cols, m.rows, m.tiles, mapWalls(), m.fireCells, m.healCells, m.speedCells, m.voidCells, m.startZones]);
  }

  function computeStaticSig() {
    return [
      state.mapName,
      state.phase,
      state.shrinkStep,
      mapSignature(),
      state.objectives ? state.objectives.A + "/" + state.objectives.B : "",
      typeof noReserveMode === "function" && noReserveMode() ? "R" : "",
      activeTeams3d().map(function (p) {
        var o = state.objectivePos && state.objectivePos[p];
        return p + ":" + (o ? o.x + "," + o.y : "n");
      }).join(";"),
      (state.walls || []).map(function (w) { return w.x + "," + w.y + "," + w.hp; }).join(";"),
      (state.arkWalls || []).map(function (w) { return w.key + "," + w.hp + (veiled("wall", 0, 0, w.key) ? "?" : ""); }).join(";"),
      (state.guardZones || []).map(function (z) { return z.x + "," + z.y + "," + z.player + (veiled("dome", z.x, z.y) ? "?" : ""); }).join(";"),
      (state.specialCells || []).map(function (s) { return s.x + "," + s.y + "," + s.type + (graveHidden(s.x, s.y) || veiled("cell", s.x, s.y) ? "?" : ""); }).join(";")
    ].join("|");
  }

  /* ---------------- points de vue ---------------- */

  /* Équipe dont on adopte le côté : la sienne en ligne ou contre l'ordinateur,
     celle qui joue quand on partage l'écran. */
  function pov() {
    var team = state.phase === "placement" ? state.placingPlayer : state.turn;
    if (lanMode) return lanLocalTeam();
    if (aiMode && isAiTeam(team)) return activeTeams3d().filter(function (p) { return !isAiTeam(p); })[0] || team;
    return team;
  }

  function teamTheta(team) {
    var map = GAME.maps[state.mapName] || GAME.map, z = ((map.startZones || {})[team] || []).filter(Boolean), x = 0, y = 0;
    z.forEach(function (c) { x += c[0] + cur.ox; y += c[1] + cur.oz; });
    return (x || y ? Math.atan2(x, y) : -Math.PI / 2) - lean();
  }

  /* Vue de trois quarts sur un écran large ; dans l'axe sur un écran vertical,
     où le plateau tient alors dans la largeur. */
  function lean() { return camera.aspect < 1 ? 0 : 0.72; }

  /* Vue de dessus : ses cases en bas. Téléphone couché, un plateau plus long que large se
     couche aussi, ses cases à gauche : elles restent assez grandes pour le doigt. */
  function topTheta() {
    var a = teamTheta(pov()) + lean(), along = Math.abs(Math.sin(a)) > 0.7 ? cur.cols > cur.rows : cur.rows > cur.cols;
    return a + (window.LuxDevice && LuxDevice.phone && camera.aspect > 1 && along ? Math.PI / 2 : 0);
  }

  function heightOf(m) { return m.actor ? m.actor.def.height + 0.1 : m.charId && loadedModels[m.charId] ? 1.5 : m.g.userData.height || 0.95; }

  /* Hauteur des yeux : celle de la tête au repos, propre à chaque morphologie. */
  function eyeOf(m) {
    if (!m.eye) {
      if (!m.actor || !m.actor.bones.head) return heightOf(m);
      if (m.g.userData.spawn < 1) return heightOf(m) * 0.85;
      m.actor.bones.head.updateWorldMatrix(true, false);
      m.eye = LuxCamera.clamp(m.actor.bones.head.getWorldPosition(new THREE.Vector3()).y + 0.1, 0.75, 1.75);
    }
    return m.eye;
  }

  /* Champion suivi par les vues rapprochée et subjective. */
  function subject() {
    var m = follow && tokenMeshes[follow];
    if (!m || m.dying) return null;
    return { id: follow, x: m.g.position.x, z: m.g.position.z, yaw: m.yaw, height: heightOf(m), eye: eyeOf(m), moving: !!(m.pathQueue && m.pathQueue.length) };
  }

  function local(t) { return !!t && !t.dead && !isAiTeam(t.player) && (!lanMode || t.player === lanLocalTeam()); }

  function setFollow(id) {
    if (!id || id === follow || !tokenMeshes[id]) return;
    follow = id;
    rig.subjectChanged();
  }

  /* Passe d'une vue à l'autre. Sans champion choisi, prend le premier de l'équipe. */
  function setView(v) {
    if (!mounted) return false;
    if (v === "top") {
      var over = rig.tac.topView; rig.setMode("tactical");
      rig.frameBoard(over && window.LuxDevice && LuxDevice.phone ? teamTheta(pov()) : topTheta(), !over);
    }
    else if (v === "recenter" || v === "tactical" && rig.mode === "tactical") { rig.setMode("tactical"); rig.frameBoard(teamTheta(pov()), false); }
    else if (v === "tactical") rig.setMode(v);
    else {
      var sel = selectedTokenId && tokenById(selectedTokenId), id = local(sel) ? sel.id : null;
      if (!id && local(tokenById(follow))) id = follow;
      if (!id) { var t = state.tokens.filter(function (k) { return local(k) && k.player === pov(); })[0] || state.tokens.filter(local)[0]; id = t && t.id; }
      if (!id) { if (window.LuxHud) LuxHud.toast("Placez d'abord un champion pour utiliser cette vue."); return false; }
      if (follow !== id) { follow = id; if (rig.mode !== "tactical" && rig.mode === v) rig.subjectChanged(); }
      rig.setMode(v);
    }
    if (window.LuxHud) LuxHud.refresh();
    return true;
  }

  function frameView() {
    var P = pov(), placing = state.phase === "placement", turn = lastPov !== P, phase = lastPhase !== state.phase;
    if (!framed || phase || placing && turn) {
      if (placing && rig.mode !== "tactical") rig.setMode("tactical");
      rig.frameBoard(placing || editMode ? topTheta() : teamTheta(P), placing || editMode);
      if (!framed) rig.snap();
      framed = true;
    } else if (turn && opts.assist && !rig.tac.topView) {
      /* nouveau joueur : on passe de son côté en gardant l'angle et le zoom choisis */
      var to = teamTheta(P), T = rig.tac, d = Math.atan2(Math.sin(to - T.thetaT), Math.cos(to - T.thetaT));
      if (Math.abs(d) > 1.2) T.thetaT += Math.atan2(Math.sin(to - teamTheta(lastPov)), Math.cos(to - teamTheta(lastPov))) || d;
    }
    lastPov = P; lastPhase = state.phase;
  }

  /* Téléphone : la caméra se rapproche des cases du champion choisi. */
  var lastZone = "";
  function frameZone(turn) {
    if (!window.LuxDevice || !LuxDevice.phone || !opts.assist || state.phase !== "playing") return;
    if (turn) rig.tac.own = false;
    var z = play.area(), s = z ? [z.x0, z.x1, z.z0, z.z1].join() : "";
    if (z === undefined || s === lastZone && !turn) return;
    lastZone = s;
    rig.frameZone(z);
  }

  function sync(force) {
    if (!mounted) return;
    dirty = false; lastSync = performance.now();
    var sig = computeStaticSig();
    if (sig !== staticSig) {          // un décor inchangé n'est jamais reconstruit
      var other = cur.mapId !== state.mapName;
      staticSig = sig;
      buildStatic();
      if (other) framed = false;
    }
    loadAllModels();
    syncTokens();
    syncObjectives();
    var sel = selectedTokenId && tokenById(selectedTokenId);
    if (local(sel)) setFollow(sel.id);
    var before = lastPov;
    frameView();
    play.refresh(force);
    frameZone(before !== lastPov);
    if (window.LuxHud) LuxHud.refresh();
  }

  /* Dégâts reçus par les objectifs : même chiffre flottant que les champions. */
  var shownObjectives = {};
  function syncObjectives() {
    var o = state.objectives || {}, pos = state.objectivePos || {};
    if (noReserveMode()) return;
    activeTeams3d().forEach(function (p) {
      var was = shownObjectives[p], key = state.mapName + state.phase;
      if (was && was.key === key && o[p] < was.hp && pos[p] && window.LuxHud) { var c = cellPos(pos[p].x, pos[p].y); LuxHud.floatAt(c.x, 1.7, c.z, o[p] - was.hp); }
      shownObjectives[p] = { hp: o[p], key: key };
    });
  }

  /* ---------------- boucle de rendu ---------------- */

  function applyCamera(dt) {
    rig.update(dt);
    /* la brume part d'après le plateau, même quand un petit écran éloigne la vue */
    var far = Math.max(0, rig.tac.r - 24) * (rig.mode === "tactical" ? 1 : 0);
    scene.fog.near = 34 + far; scene.fog.far = 62 + far * 1.4;
    applyCine();
    if (finale) finaleCam(dt);
    camera.updateMatrixWorld();
    /* un modèle collé à l'objectif s'efface : jamais de caméra dans un corps */
    var C = camera.position, first = rig.mode === "first" && !cine;
    Object.keys(tokenMeshes).forEach(function (id) {
      var m = tokenMeshes[id], P = m.g.position, off = m.body ? m.body.position : P0, d = Math.hypot(C.x - P.x - off.x, C.z - P.z - off.z);
      m.g.visible = !(finale && finale.set) && !(C.y < heightOf(m) + 0.35 && d < (first && id === follow ? 0.95 : 0.46));
    });
  }
  var P0 = { x: 0, z: 0 };

  /* Étiquettes des champions : position à l'écran, lue par l'interface. */
  var tagV = null;
  function placeTags() {
    if (!window.LuxHud) return;
    tagV = tagV || new THREE.Vector3();
    var W = hostEl.clientWidth, H = hostEl.clientHeight;
    LuxHud.tags(function (id) {
      var m = tokenMeshes[id];
      if (!m || m.dying || cine || finale || !m.g.visible || m.g.userData.spawn < 0.6) return null;
      return project(m.g.position.x, heightOf(m) + 0.3, m.g.position.z, W, H);
    }, function (x, y, z) { return project(x, y, z, W, H); }, function (id) { return tokenMeshes[id] ? tokenMeshes[id].hp : null; });
  }
  function project(x, y, z, W, H) {
    var d = tagV.set(x, y, z).distanceTo(camera.position);
    tagV.project(camera);
    if (tagV.z > 1 || Math.abs(tagV.x) > 1.05 || Math.abs(tagV.y) > 1.05) return null;
    return { x: (tagV.x + 1) / 2 * W, y: (1 - tagV.y) / 2 * H, d: d };
  }

  /* Case à l'écran, en pixels de la page (repère du didacticiel). */
  function spot(x, y, h) {
    if (!mounted || !camera) return null;
    tagV = tagV || new THREE.Vector3();
    var c = cellPos(x, y), r = hostEl.getBoundingClientRect(), p = project(c.x, h, c.z, r.width, r.height);
    return p && { x: p.x + r.left, y: p.y + r.top };
  }

  function animateDecor(t) {
    if (scenery) scenery.tick(t);
    if (board) board.tick(t, camera.position);
  }

  /* ---------------- VFX procéduraux ---------------- */

  function fxMat(color, opacity, additive) {
    return new THREE.MeshBasicMaterial({
      color: lin(color),
      toneMapped: false,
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
        if (o.geometry && !o.isSprite) o.geometry.dispose();
        if (o.material) {
          var ms = Array.isArray(o.material) ? o.material : [o.material];
          ms.forEach(function (mm) { if (mm.map && !mm.map.userData.shared) mm.map.dispose(); mm.dispose(); });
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

  /* Effets de case des capacités sans chorégraphie dédiée. */
  var CELL_FX = { earth: 0xc9a56b, guard: 0xfbbf24, portal: 0x67e8f9, poison: 0xa3e635, shot: 0xfca5a5, muzzle: 0xffd9a0, slash: 0xf472b6, "seven-burst": 0xffd700, gold: 0xffd97a, objective: 0xff8a2a, aura: 0x66ffb0 };
  function cellEvent(d) {
    var c = CELL_FX[d.fx], p = cellPos(d.x, d.y), big = d.fx === "guard" || d.fx === "seven-burst";
    if (!c || effects.length > 50) return;
    /* un héros animé joue déjà cet effet lui-même */
    if (cine || Object.keys(tokenMeshes).some(function (k) { var m = tokenMeshes[k]; return m.actor && m.act && m.act.kind !== "hit" && m.act.kind !== "move"; })) return;
    fxRingPulse(p.x, 0.15, p.z, c, big ? 2.4 : 1.1, big ? 0.8 : 0.55, 0.045);
    fxParticles(p.x, 0.3, p.z, c, big ? 22 : 10, big ? 1.5 : 0.7, 1.8, 0.7, 0.05);
  }

  function handleAnimEvent(d) {
    if (d.kind === "cell") { cellEvent(d); return; }
    var m = tokenMeshes[d.id];
    if (!m) return;
    if (d.kind === "attack" || d.kind === "special") {
      var aim = d.tx === undefined ? null : cellPos(d.tx, d.ty);
      rig.action({ x: m.g.position.x, z: m.g.position.z }, aim, !!aim && Math.hypot(aim.x - m.g.position.x, aim.z - m.g.position.z) > 1.5);
      if (aim && !m.actor && (aim.x !== m.tx || aim.z !== m.tz)) m.yaw = yawTo(m, aim.x, aim.z);
    }
    if (d.kind === "hit") {
      /* La règle a déjà tranché ; on attend seulement que le coup porte à l'écran. */
      if (waiting(m)) { m.wait.then.push(function () { reactHit(m, d); }); return; }
      reactHit(m, d);
      return;
    }
    if (d.kind === "guarded") {
      /* coup amorti par Pacif : on attend qu'il porte, comme la réaction */
      var ally = tokenById(d.id);
      if (!ally) return;
      var ws = state.tokens.filter(function (z) { return z.charId === "xixz" && !z.dead && z.player === ally.player && Math.max(Math.abs(z.x - ally.x), Math.abs(z.y - ally.y)) <= 1; }).map(function (z) { return z.id; });
      var show = function () { fxGuard(m, ws); };
      if (waiting(m)) m.wait.then.unshift(show); else show();
      return;
    }
    if (d.kind === "heal") {
      m.healedAt = performance.now();
      if (d.by && !d.late) { m.healBy = m.healBy || []; if (m.healBy.indexOf(d.by) < 0) m.healBy.push(d.by); }
      /* soin lancé (A.D.) : l'effet attend que le sérum arrive */
      if (waiting(m) && !d.late) {
        m.wait.healed = d.amount || 1;
        m.wait.then.push(function () { handleAnimEvent(Object.assign({}, d, { late: true })); });
        return;
      }
    }
    if (m.actor && heroEvent(m, d)) return;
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
    } else if (d.kind === "heal") {
      if (effects.length < 34) {
        fxParticles(m.g.position.x, 0.7, m.g.position.z, 0x66ffa8, 8, 0.5, 1.6, 0.65, 0.045);
        fxRingPulse(m.g.position.x, 0.14, m.g.position.z, 0x66ffa8, 1.0, 0.5, 0.03);
      }
    }
  }

  /* ==================================================================
     Héros animés : file d'actions visuelles, chorégraphies, cinématiques.
     Rien ici ne retarde ni ne modifie une règle : le moteur a déjà résolu
     l'action, la 3D la rejoue simplement dans l'ordre.
     ================================================================== */

  var hitStop = 0, shakeAmp = 0, cine = null, softTexture = null, crackTexture = null;
  var calmMotion = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);

  function waiting(m) {
    if (!m.wait) return false;
    if (m.wait.done || performance.now() - m.wait.at > 5000) { resolveWait(m.wait); m.wait = null; return false; }
    return true;
  }
  function attacking(m) {
    return !!(m.act && m.act.wait) || m.queue.some(function (q) { return !!q.wait; });
  }
  function resolveWait(w) {
    w.done = true;
    w.then.splice(0).forEach(function (f) { try { f(); } catch (e) { console.error(e); } });
  }

  /* Chute : certains héros y jouent leur capacité (case laissée par KOGA). */
  function playDefeat(m) {
    var def = m.actor.def, ch = null;
    if (def.legacy) {
      var c = (state.specialCells || []).filter(function (s) { var p = cellPos(s.x, s.y); return Math.abs(p.x - m.tx) + Math.abs(p.z - m.tz) < 0.1; }).pop();
      ch = def.legacy(KIT, m, c ? c.type : null);
      if (c && ch.cine && !cine) startCine(m, { x: m.tx, z: m.tz }, ch.cine, ch.cine.dur);
    }
    if (def.defeat) ch = def.defeat(KIT, m);
    m.actor.play("defeat", { onMark: function (k) { if (ch && ch.marks[k]) ch.marks[k](); } });
  }

  function yawTo(m, x, z) { return Math.atan2(x - m.g.position.x, z - m.g.position.z); }

  /* Coins arrondis : le héros prend le virage au lieu de pivoter sur place. */
  function roundPath(pts) {
    var out = [pts[0]], R = 0.3;
    for (var i = 1; i < pts.length - 1; i++) {
      var a = pts[i - 1], b = pts[i], c = pts[i + 1];
      var ux = Math.sign(b.x - a.x), uz = Math.sign(b.z - a.z), vx = Math.sign(c.x - b.x), vz = Math.sign(c.z - b.z);
      if (ux === vx && uz === vz) { out.push(b); continue; }
      for (var k = 0; k <= 4; k++) {
        var u = k / 4, p = (1 - u) * (1 - u) * R, q = u * u * R;
        out.push({ x: b.x - ux * p + vx * q, z: b.z - uz * p + vz * q });
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  function heroEvent(m, d) {
    if (d.kind === "move") {
      var pts = (d.path || []).map(function (c) { return cellPos(c[0], c[1]); });
      if (pts.length > 1) m.queue.push({ kind: "move", pts: roundPath(pts), cells: pts.length - 1 });
      return true;
    }
    var tok = tokenById(d.id);
    if (d.kind === "attack") {
      if (d.tx === undefined) return true;
      m.queue.push(aimed(m, { kind: "attack", tok: tok, cells: tok ? Math.max(Math.abs(d.tx - tok.x), Math.abs(d.ty - tok.y)) : 1, flurry: d.flurry || 0 }, d));
      return true;
    }
    if (d.kind === "special") {
      if (m.actor.def.builds) veil(m, tok, d);
      /* dé de SE7EN : le tirage d'abord, le coup quand sa cible est choisie */
      if (m.actor.def.rolls) {
        if (d.phase === "release" && d.tx !== undefined) { m.queue.push(aimed(m, { kind: "strike", roll: d.roll || 4 }, d)); return true; }
        var roll = { kind: "special", roll: d.roll || 4, x: m.g.position.x, z: m.g.position.z };
        /* mauvais tirage : sa perte de PV se voit quand sa tête explose */
        if (roll.roll <= 2) { roll.wait = m.wait = { done: false, at: performance.now(), then: [] }; roll.target = m; roll.gentle = true; }
        m.queue.push(roll);
        return true;
      }
      /* capacité ciblée : préparation au clic, cinématique au choix de la cible */
      if (m.actor.def.aimed) {
        if (d.phase === "release" && d.tx !== undefined) {
          var sp = aimed(m, { kind: "special" }, d);
          /* cible déplacée (CAZOU) : elle reste sur place jusqu'à être emportée */
          if (m.actor.def.carries && sp.target) { var o = sp.target.g.position; sp.from = { x: o.x, z: o.z }; sp.target.carry = { x: o.x, y: 0, z: o.z, sway: 0, wait: sp.wait }; sp.target.tx = sp.x; sp.target.tz = sp.z; }
          /* permutation (FAKIE) : chacun garde sa case à l'écran jusqu'au passage */
          if (m.actor.def.swaps && sp.target) [m, sp.target].forEach(function (w) { var p = w.g.position; w.carry = { x: p.x, y: 0, z: p.z, sway: 0, wait: sp.wait }; });
          m.queue.push(sp);
        }
        else m.queue.push({ kind: "charge" });
        return true;
      }
      if (d.phase !== "release") { m.queue.push({ kind: "special", x: m.g.position.x, z: m.g.position.z }); return true; }
      /* riposte : part une fois le coup encaissé ; l'attaquant attend le rayon */
      if (m.actor.def.reflect && d.tx !== undefined) {
        var back = aimed(m, { kind: "reflect" }, d);
        m.riposte = true;
        var go = function () {
          if (m.act && m.act.kind === "hit") m.act = null;
          m.queue = m.queue.filter(function (q) { return q.kind !== "hit"; });
          back.wait.at = performance.now();
          m.queue.unshift(back);
        };
        if (waiting(m)) m.wait.then.push(go); else go();
        return true;
      }
    }
    /* vol de vie : le soin se voit au retour, pas avant le coup */
    if (d.kind === "heal" && m.actor.def.drain && attacking(m) && !m.wait) {
      m.wait = m.drain = { done: false, at: performance.now(), then: [function () {
        fxParticles(m.g.position.x, 0.8, m.g.position.z, 0x66ffa8, 10, 0.5, 1.6, 0.6, 0.05);
        fxRingPulse(m.g.position.x, 0.14, m.g.position.z, 0x66ffa8, 1.0, 0.5, 0.03);
      }] };
      return true;
    }
    return false;   // soins et libérations : effets génériques
  }

  /* Action visant une case : la cible retient sa réaction jusqu'à l'impact. */
  function aimed(m, a, d) {
    var tp = cellPos(d.tx, d.ty);
    var target = (state.tokens || []).find(function (t) { return !t.dead && t.x === d.tx && t.y === d.ty; });
    var tm = target && tokenMeshes[target.id];
    a.x = tp.x; a.z = tp.z; a.target = tm;
    a.wait = { done: false, at: performance.now(), then: [] };
    if (tm) { if (tm.wait) resolveWait(tm.wait); tm.wait = a.wait; }
    return a;
  }

  /* carapace encore en place (ABYSS) : le héros encaisse sans broncher */
  function hitClip(m) { return m.armor && m.actor.clips.block ? "block" : "hit"; }

  function reactHit(m, d) {
    var x = m.g.position.x, z = m.g.position.z, big = (d.dmg || 0) >= 6;
    m.hitFlash = 1;
    var src = m.hitFrom || null;
    m.hitFrom = null;
    if (effects.length < 60) fxParticles(x, 0.8, z, 0xffb35b, big ? 14 : 8, 0.9, 1.5, 0.45, 0.045);
    if (m.actor) {
      m.actor.u.uFlash.value = 0.75;
      if (m.dying) return;
      if (m.act || m.queue.length) { m.queue.push({ kind: "hit" }); return; }
      if (src) m.yaw = yawTo(m, src.x, src.z);
      m.actor.play(hitClip(m), { fade: 0.04, restart: true });
      m.act = { kind: "hit" };
    } else if (src) {
      var dx = x - src.x, dz = z - src.z, l = Math.hypot(dx, dz) || 1;
      m.knock = { x: dx / l, z: dz / l, v: 1, f: big ? 0.34 : 0.2 };
    }
  }

  function startAct(m, a) {
    m.act = a;
    var px = m.g.position.x, pz = m.g.position.z, A = m.actor;
    if (a.kind === "move") {
      m.pathQueue = a.pts.slice(1);
      a.len = 0; a.done = 0;
      for (var i = 1; i < a.pts.length; i++) a.len += Math.hypot(a.pts[i].x - a.pts[i - 1].x, a.pts[i].z - a.pts[i - 1].z);
      a.gait = a.cells >= A.def.runFrom ? "run" : "walk";
      A.play(a.gait, { fade: 0.14 });
    } else if (a.kind === "charge") {
      m.charging = true;
      m.act = null;
    } else if (a.kind === "attack" || a.kind === "special" || a.kind === "strike" || a.kind === "reflect" || a.kind === "guard") {
      m.charging = false;
      a.px = px; a.pz = pz;
      var dist = Math.hypot(a.x - px, a.z - pz);
      a.dist = dist;
      a.dx = dist ? (a.x - px) / dist : 0; a.dz = dist ? (a.z - pz) / dist : 0;
      if (dist > 0.01) m.yaw = yawTo(m, a.x, a.z);
      /* chorégraphie écrite par le héros : { clip, lunge, marks, cine } */
      var ch = A.def[a.kind](KIT, m, a);
      a.lunge = Math.max(0, ch.lunge || 0);
      if (ch.cine) startCine(m, a, ch.cine, A.clips[ch.clip].dur);
      A.play(ch.clip, { fade: ch.fade || 0.09, onMark: function (k) { if (ch.marks[k]) ch.marks[k](); } });
    } else if (a.kind === "hit") {
      A.play(a.clip || hitClip(m), { fade: 0.05, restart: true });
    }
  }

  /* Le coup porte : PV, réaction et chute de la cible deviennent visibles. */
  function land(a) {
    if (a.wait.done) return;
    if (a.target && !a.gentle) { a.target.hitFrom = { x: a.px, z: a.pz }; }
    resolveWait(a.wait);
    if (a.target) a.target.wait = null;
    lastSync = 0;
  }

  function animateHero(m, id, dt, now) {
    var A = m.actor, g = m.g, a = m.act, dist = 0, i;

    var spawn = g.userData.spawn || 0;
    if (spawn < 1) {
      spawn = g.userData.spawn = Math.min(1, spawn + dt * 3);
      g.scale.setScalar(Math.max(0.01, easeOutBack(spawn)));
    }

    if (m.dying) {
      if (A.done && !m.fadeAt) m.fadeAt = now;
      A.update(dt, 0);
      if (m.prop) m.prop.visible = false;
      A.u.uFlash.value = Math.max(0, A.u.uFlash.value - dt * 4);
      A.u.uHeat.value = decayTo(A.u.uHeat.value, m.lastGlow || 0, 6, dt);
      A.glows.forEach(function (s) { s.visible = false; });
      if (m.fadeAt && now - m.fadeAt > 450) g.position.y -= dt * (m.sink || 0.55);
      if (m.fadeAt && now - m.fadeAt > 1300) {
        gTokens.remove(g);
        disposeToken(g);
        dropOrbs(tokenMeshes[id]); delete tokenMeshes[id];
      }
      return;
    }

    if (!a && m.queue.length) { startAct(m, m.queue.shift()); a = m.act; }

    if (a && a.kind === "move") {
      /* départ et arrivée en douceur ; on presse le pas si une action attend */
      var ramp = 0.45 + 0.55 * clamp01(Math.min(a.done + 0.05, a.len - a.done) / 0.4);
      var rem = A.def.speed[a.gait] * ramp * (m.queue.length ? 1.5 : 1) * dt;
      while (rem > 0 && m.pathQueue.length) {
        var tg = m.pathQueue[0], dx = tg.x - g.position.x, dz = tg.z - g.position.z, L = Math.hypot(dx, dz);
        if (L > 1e-4) m.yaw = Math.atan2(dx, dz);
        var s = Math.min(L, rem);
        if (L > 1e-4) { g.position.x += dx / L * s; g.position.z += dz / L * s; }
        dist += s; rem -= s;
        if (s >= L - 1e-6) m.pathQueue.shift(); else break;
      }
      a.done += dist;
      m.stepAcc += dist;
      var half = A.def.stride[a.gait] / 2;
      if (m.stepAcc > half) { m.stepAcc -= half; if (A.def.glide) fxWisp(g.position.x, 0.25, g.position.z, 3); else fxDust(g.position.x, g.position.z, a.gait === "run" ? 3 : 2, 0.18); }
      if (!m.pathQueue.length) { m.pathQueue = null; m.act = a = null; m.stepAcc = 0; }
    } else if (!a) {
      /* hors événement (annulation, permutation, mise à jour réseau) */
      var ox = m.tx - g.position.x, oz = m.tz - g.position.z, od = Math.hypot(ox, oz);
      if (od > 0.002 && !m.carry) {
        var st = Math.min(1, dt * 7);
        g.position.x += ox * st; g.position.z += oz * st;
        dist = od * st;
        if (od > 0.12) m.yaw = Math.atan2(ox, oz);
      }
    }

    /* choix de l'animation de fond (un héros éliminé ne fête pas la victoire) */
    var tok0 = tokenById(id);
    if (!a) {
      if (state.winner && state.winner === m.player && tok0) A.play("victory", { fade: 0.3 });
      else {
        if (m.charging && !(typeof pendingAbility !== "undefined" && pendingAbility && pendingAbility.tokenId === id)) m.charging = false;
        A.play(dist > 0.012 ? "walk" : m.charging && A.clips.cast ? "cast" : A.def.rest && A.def.rest(tok0) || "idle", { fade: 0.22 });
      }
    }
    A.update(m.iced && !a ? 0 : dt, dist);      // gelé : l'animation se fige
    if (m.breath) {
      var br = m.breath, bw = Math.sin(Math.min(1, br.t / br.dur * 1.5) * Math.PI / 2) * (1 - easeInOutSine(clamp01(br.t / br.dur * 2 - 1)));
      br.t += dt;
      [["spine", -7], ["chest", -13], ["neck", -7], ["head", -10]].forEach(function (q) { A.bones[q[0]].rotateX(q[1] * bw * Math.PI / 180); });
      ["L", "R"].forEach(function (S, i) { A.bones["upperArm" + S].rotateZ((i ? -1 : 1) * 13 * bw * Math.PI / 180); });
      A.u.uHeat.value = Math.max(A.u.uHeat.value, 0.5 * bw);
      if (br.t >= br.dur || m.iced) m.breath = null;
    }
    if (a && a.kind !== "move" && A.done) { if (a.wait) land(a); KIT.absorb(m); m.act = null; }

    /* orientation : toujours par le plus court chemin */
    var pv = m.body, dy = m.yaw - pv.rotation.y;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    if (!m.faced) { pv.rotation.y = m.yaw; m.faced = true; }
    else pv.rotation.y += dy * Math.min(1, dt * (a && a.wait ? 20 : 11));

    if (a && a.lunge) pv.position.set(a.dx * a.lunge * A.rootF, 0, a.dz * a.lunge * A.rootF);
    else pv.position.multiplyScalar(Math.max(0, 1 - dt * 14));
    pv.position.y = 0.1;
    g.position.y = 0;

    /* aura : chaque héros dit quand elle brille, d'après l'état du jeu */
    var tok = tokenById(id), aura = A.def.aura ? A.def.aura(tok, m, a) : 0;
    A.u.uHeat.value = decayTo(A.u.uHeat.value, aura, 7, dt);
    A.u.uFlash.value = Math.max(0, A.u.uFlash.value - dt * 5);
    m.hitFlash = 0;
    var heat = A.u.uHeat.value;
    for (i = 0; i < 2; i++) {
      var sp = A.glows[i];
      sp.visible = heat > 0.03;
      sp.material.opacity = Math.min(0.85, heat * 0.8);
      sp.scale.setScalar(0.19 + 0.03 * Math.sin(now * 0.02 + i * 2));
    }
    if (A.def.tick) A.def.tick(KIT, m, a, aura, now);
  }

  /* ---------------- effets propres aux héros ---------------- */

  function shake(v) { if (!calmMotion) shakeAmp = Math.max(shakeAmp, v); }

  function softTex() {
    if (softTexture) return softTexture;
    var c = document.createElement("canvas"); c.width = c.height = 64;
    var x = c.getContext("2d"), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.35, "rgba(255,255,255,.65)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    softTexture = new THREE.CanvasTexture(c);
    softTexture.userData = { shared: true };
    return softTexture;
  }

  function crackTex() {
    if (crackTexture) return crackTexture;
    var c = document.createElement("canvas"); c.width = c.height = 256;
    var x = c.getContext("2d"), i, k;
    x.lineCap = "round"; x.lineJoin = "round";
    for (var pass = 0; pass < 2; pass++) {
      var seed = 7, rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      x.strokeStyle = pass ? "#fff0c0" : "#ff6a1c";
      for (i = 0; i < 11; i++) {
        var an = i / 11 * Math.PI * 2 + rnd() * 0.4, px = 128, py = 128, n = 4 + Math.floor(rnd() * 3);
        for (k = 0; k < n; k++) {
          var w = (1 - k / n) * 9 + 1.5, nx = px + Math.cos(an) * 20, ny = py + Math.sin(an) * 20;
          an += (rnd() - 0.5) * 1.1;
          x.lineWidth = pass ? w * 0.35 : w;
          x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke();
          px = nx; py = ny;
        }
      }
    }
    crackTexture = new THREE.CanvasTexture(c);
    crackTexture.userData = { shared: true };
    return crackTexture;
  }

  function spriteCloud(list, dur, step) {
    var grp = new THREE.Group();
    list.forEach(function (p) { grp.add(p.s); });
    addEffect(grp, dur, 0, function (e, u, dt) { list.forEach(function (p) { step(p, u, dt); }); });
  }
  function soft(color, additive, size) {
    var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex(), color: lin(color), toneMapped: false, transparent: true, opacity: 0, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    s.scale.setScalar(size);
    return s;
  }

  function fxDust(x, z, n, spread) {
    if (effects.length > 60) return;
    var l = [];
    for (var i = 0; i < n; i++) {
      var an = Math.random() * 6.28, s = soft(0xd8cbb8, false, 0.16);
      s.position.set(x + Math.cos(an) * 0.12, 0.16, z + Math.sin(an) * 0.12);
      l.push({ s: s, vx: Math.cos(an) * spread * 1.6, vz: Math.sin(an) * spread * 1.6, k: 0.8 + Math.random() * 0.6 });
    }
    spriteCloud(l, 0.55, function (p, u, dt) {
      p.s.position.x += p.vx * dt * (1 - u); p.s.position.z += p.vz * dt * (1 - u); p.s.position.y += dt * 0.25;
      p.s.scale.setScalar((0.14 + u * 0.3) * p.k); p.s.material.opacity = 0.5 * (1 - u);
    });
  }

  function fxFlames(m, n, dur) {
    var l = [], x = m.g.position.x + m.body.position.x, z = m.g.position.z + m.body.position.z;
    for (var i = 0; i < n; i++) {
      var an = Math.random() * 6.28, r = 0.12 + Math.random() * 0.3, s = soft(Math.random() < 0.4 ? 0xffc23a : 0xff5a14, true, 0.2);
      s.position.set(x + Math.cos(an) * r, 0.2 + Math.random() * 0.8, z + Math.sin(an) * r);
      l.push({ s: s, an: an, v: 0.8 + Math.random() * 1.3, d: Math.random() * 0.35, k: 0.7 + Math.random() });
    }
    spriteCloud(l, dur, function (p, u, dt) {
      var q = clamp01((u - p.d) / (1 - p.d));
      p.s.position.y += p.v * dt * (q > 0 ? 1 : 0); p.an += dt * 3;
      p.s.position.x += Math.cos(p.an) * dt * 0.25; p.s.position.z += Math.sin(p.an) * dt * 0.25;
      p.s.scale.set(0.16 * p.k * (1 - q * 0.6), 0.3 * p.k * (1 - q * 0.4), 1);
      p.s.material.opacity = q > 0 ? 0.9 * Math.sin(Math.min(1, q * 1.05) * Math.PI) : 0;
    });
  }

  /* Trois lacérations parallèles face à la caméra, dévoilées dans le sens du coup. */
  function fxClaws(x, y, z) {
    var grp = new THREE.Group(), arcs = [], seg = 26, R = 0.62;
    grp.position.set(x, y, z);
    grp.quaternion.copy(camera.quaternion);
    for (var i = 0; i < 3; i++) {
      [[0.085, 0xff7a1e, 0.9], [0.035, 0xfff4d8, 1]].forEach(function (layer) {
        var pos = [], idx = [];
        for (var k = 0; k <= seg; k++) {
          var u = k / seg, a = -1.0 + u * 2.0, w = layer[0] * Math.pow(Math.sin(u * Math.PI), 0.8) * (i === 1 ? 1.15 : 0.85);
          pos.push(Math.sin(a) * (R + w), Math.cos(a) * (R + w) - R, 0, Math.sin(a) * (R - w), Math.cos(a) * (R - w) - R, 0);
          if (k < seg) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        geo.setIndex(idx);
        var mesh = new THREE.Mesh(geo, fxMat(layer[1], layer[2], false));
        mesh.material.depthTest = false;
        mesh.renderOrder = 20 + (layer[0] < 0.05 ? 1 : 0);
        mesh.position.y = (i - 1) * 0.2;
        grp.add(mesh);
        arcs.push({ m: mesh, n: idx.length, d: i * 0.07, o: layer[2] });
      });
    }
    grp.rotateZ(-0.7);
    addEffect(grp, 0.42, 0, function (e, u) {
      arcs.forEach(function (a) {
        var q = clamp01((u - a.d) / 0.35);
        a.m.geometry.setDrawRange(0, Math.floor(easeOutCubic(q) * a.n / 6) * 6);
        a.m.material.opacity = a.o * (1 - clamp01((u - 0.5) / 0.5));
      });
      grp.scale.setScalar(1 + u * 0.15);
    });
  }

  /* Boîte à outils offerte aux chorégraphies de heroes3d.js. */
  var KIT = {
    land: land, shake: shake,
    stop: function (s) { hitStop = s; },
    ring: function (x, y, z, c, r, dur, tube, delay) { fxRingPulse(x, y, z, c, r, dur, tube, delay); },
    sparks: function () { fxParticles.apply(null, arguments); },
    dust: function () { fxDust.apply(null, arguments); },
    flames: function () { fxFlames.apply(null, arguments); },
    claws: function () { fxClaws.apply(null, arguments); },
    slam: function () { fxGroundSlam.apply(null, arguments); },
    shard: function () { fxShard.apply(null, arguments); },
    mirrorBurst: function () { fxMirrorBurst.apply(null, arguments); },
    prism: function () { fxPrism.apply(null, arguments); },
    ribbon: function () { fxRibbon.apply(null, arguments); },
    stars: function () { fxStars.apply(null, arguments); },
    absorb: function (m) { if (m.drain) { resolveWait(m.drain); m.drain = null; lastSync = 0; } },
    draining: function (m) { return !!m.drain; },
    reveal: function (m) { m.seeded = true; lastSync = 0; },
    slice: function () { fxSlice.apply(null, arguments); },
    juice: function () { fxJuice.apply(null, arguments); },
    sip: function () { fxSip.apply(null, arguments); },
    fist: function () { fxFist.apply(null, arguments); },
    burst: function () { fxGrave.apply(null, arguments); },
    leaves: function () { fxLeaves.apply(null, arguments); },
    whirl: function () { fxWhirl.apply(null, arguments); },
    ray: function () { fxRay.apply(null, arguments); },
    eye: function () { fxEye.apply(null, arguments); },
    bloom: function () { fxBloom.apply(null, arguments); },
    hold: function () { holdSyringe.apply(null, arguments); },
    dart: function () { fxDart.apply(null, arguments); },
    serum: function () { fxSerum.apply(null, arguments); },
    mend: function () { fxMend.apply(null, arguments); },
    squirt: function () { fxSquirt.apply(null, arguments); },
    face: function (m, x, z) { m.yaw = yawTo(m, x, z); },
    lash: function () { fxLash.apply(null, arguments); },
    puppet: function () { fxPuppet.apply(null, arguments); },
    cut: function () { fxCut.apply(null, arguments); },
    wisp: function () { fxWisp.apply(null, arguments); },
    tide: function () { fxTide.apply(null, arguments); },
    vortex: function () { fxVortex.apply(null, arguments); },
    splash: function () { fxSplash.apply(null, arguments); },
    chord: function () { fxChord.apply(null, arguments); },
    notes: function () { fxNotes.apply(null, arguments); },
    clouds: function () { fxClouds.apply(null, arguments); },
    plate: function () { fxPlate.apply(null, arguments); },
    plateHit: function () { fxPlateHit.apply(null, arguments); },
    iceBurst: function () { fxShatter.apply(null, arguments); },
    spikes: function () { fxSpikes.apply(null, arguments); },
    frostZone: function () { fxFrostZone.apply(null, arguments); },
    snow: function () { fxSnow.apply(null, arguments); },
    busy: function () { return effects.length > 40; },
    at: heroPos, show: unveil,
    dome: function () { fxDome.apply(null, arguments); },
    wall: function () { fxWall.apply(null, arguments); },
    chips: function () { fxChips.apply(null, arguments); },
    cutArc: function () { fxArc.apply(null, arguments); },
    venom: function () { fxVenom.apply(null, arguments); },
    gun: function () { fxGun.apply(null, arguments); },
    laser: function () { fxLaser.apply(null, arguments); },
    shell: function () { fxShell.apply(null, arguments); },
    charge: function () { fxCharge.apply(null, arguments); },
    plasma: function (m, bone, off, x, y, z, c, size, onHit, arc) { fxBolt(heroPos(m, bone, off), new THREE.Vector3(x, y, z), { color: c, size: size * 0.5, arc: arc ? 0.35 : 0 }, onHit); },
    orb: function (m, bone, x, y, z, dur, arc, onHit, n) { fxBolt(heroPos(m, bone, [bone === "handR" ? -0.05 : 0.05, 0.03, 0]), new THREE.Vector3(x, y, z), { color: 0xffb52e, size: 0.042, dur: dur, arc: arc, solid: true, n: n || 1 }, onHit); },
    spill: function () { fxSpill.apply(null, arguments); },
    portal: function () { fxPortal.apply(null, arguments); },
    swap: function () { fxSwap.apply(null, arguments); },
    magic: function () { fxMagic.apply(null, arguments); },
    heart: function (m, c, c2) { return fxHeart(m, c, c2); },
    /* du cœur tenu en main à la poitrine de l'allié : cœur en tête, fil de vie derrière */
    give: function (o, a, dur, hold, c, c2, hit) {
      var from = heroPos(o.m, "handL", [0.05, 0, 0]).add(heroPos(o.m, "handR", [-0.05, 0, 0])).multiplyScalar(0.5); from.y += 0.15;
      var L = { from: from, to: a.target && a.target.actor ? heroPos(a.target, "chest", [0, 0.04, 0.06]) : new THREE.Vector3(a.x, 0.9, a.z), h: 0.08 + 0.09 * a.dist };
      o.fly(L, dur, hit); fxLife(L, dur, hold, c, c2);
    },
    gift: function (a, c, c2) { fxGift(a.x, a.z, a.target ? heightOf(a.target) : 1.3, c, c2); },
    /* l'allié reprend son souffle : buste ouvert, tête levée, par-dessus sa pose du moment */
    inhale: function (m, dur) { if (m && m.actor && !m.iced) { m.breath = { t: 0, dur: dur }; m.actor.u.uFlash.value = 0.05; } },
    birth: function () { fxBirth.apply(null, arguments); },
    die: function () { fxDie.apply(null, arguments); },
    dieDrop: function () { fxDieDrop.apply(null, arguments); },
    faces: function (m, r, dur) { m.face = { r: Math.min(7, r), spin: performance.now() + dur * 1000, at: performance.now() + dur * 1000 }; },
    powder: function () { fxPowder.apply(null, arguments); },
    daze: function () { fxDaze.apply(null, arguments); },
    handPos: function (m, b) { var v = new THREE.Vector3(); m.actor.bones[b].getWorldPosition(v); return v; }
  };

  /* ---- glace ---- */

  function iceMat(op) {
    return new THREE.MeshStandardMaterial({ color: lin(0x46b4f0), emissive: lin(0x1f8fe0), emissiveIntensity: 0.5, roughness: 0.25, metalness: 0,
      transparent: true, opacity: op, flatShading: true });
  }

  /* Éclat lancé : vitesse constante, donc la durée dépend de la distance. */
  function fxShard(from, x, y, z, onHit) {
    var grp = new THREE.Group(), to = new THREE.Vector3(x, y, z), d = from.distanceTo(to), last = 0;
    var ice = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), iceMat(0.95));
    ice.scale.set(0.75, 0.75, 2.6);
    var core = new THREE.Mesh(new THREE.OctahedronGeometry(0.05), fxMat(0xffffff, 0.95, false));
    core.scale.z = 3;
    grp.add(ice, core);
    var glow = soft(0x39b8ff, true, 0.5); glow.material.opacity = 0.7; grp.add(glow);
    grp.position.copy(from); grp.lookAt(to);
    addEffect(grp, Math.max(0.1, d / 9), 0, function (e, u) {
      grp.position.lerpVectors(from, to, u);
      grp.position.y += Math.sin(u * Math.PI) * 0.08 * d;
      ice.rotation.z = core.rotation.z = u * 14;
      if (u - last > 0.16) { last = u; fxSnow(grp.position.x, grp.position.y, grp.position.z, 2, 0.05, 0.4); }
    }, onHit);
  }

  function fxShatter(x, y, z, n, force, own) {
    var grp = new THREE.Group(), l = [], geo = new THREE.OctahedronGeometry(0.06), mat = own || iceMat(0.9);
    for (var i = 0; i < n; i++) {
      var s = new THREE.Mesh(geo, mat), an = Math.random() * 6.28, v = force * (0.5 + Math.random());
      s.position.set(x, y, z); s.scale.set(0.6 + Math.random() * 0.5, 1 + Math.random() * 1.4, 0.6);
      grp.add(s);
      l.push({ s: s, vx: Math.cos(an) * v, vz: Math.sin(an) * v, vy: 0.6 + Math.random() * 2 * force, w: Math.random() * 14 - 7 });
    }
    addEffect(grp, 0.75, 0, function (e, u, dt) {
      l.forEach(function (p) {
        p.vy -= 7.5 * dt; p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
        if (p.s.position.y < 0.13) { p.s.position.y = 0.13; p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; }
        p.s.rotation.x += p.w * dt; p.s.rotation.z += p.w * dt;
      });
      mat.opacity = 0.9 * (1 - easeInCubic(u));
    });
    if (own) return;
    fxRingPulse(x, y, z, 0xbff3ff, 0.75, 0.3, 0.03);
    fxSnow(x, y, z, 6, 0.3, 0.6);
  }

  /* Pointes de glace jaillissant du sol, de la main vers la cible. */
  function fxSpikes(x0, z0, x1, z1) {
    var grp = new THREE.Group(), l = [], mat = iceMat(0.92), geo = new THREE.ConeGeometry(0.09, 0.5, 5);
    geo.translate(0, 0.25, 0);
    for (var i = 0; i < 11; i++) {
      var u = Math.min(1, i / 6), end = i > 5, s = new THREE.Mesh(geo, mat), an = i * 2.4;
      s.position.set(x0 + (x1 - x0) * u + Math.cos(an) * (end ? 0.27 : 0.07), 0.1, z0 + (z1 - z0) * u + Math.sin(an) * (end ? 0.27 : 0.07));
      s.rotation.set(Math.sin(an) * (end ? 0.35 : 0.15), 0, -Math.cos(an) * (end ? 0.35 : 0.15));
      s.castShadow = true; s.scale.setScalar(0.01); grp.add(s);
      l.push({ s: s, d: u * 0.09, h: 0.55 + u * 0.75 + Math.random() * 0.3 });
    }
    addEffect(grp, 0.95, 0, function (e, u) {
      l.forEach(function (p) {
        var q = clamp01((u - p.d) / 0.12), o = clamp01((u - 0.7) / 0.3);
        p.s.scale.set(0.8 + p.h * 0.4, Math.max(0.01, easeOutBack(q) * p.h * (1 - o)), 0.8 + p.h * 0.4);
      });
      mat.opacity = 0.92 * (1 - easeInCubic(u));
    });
    fxSnow(x1, 0.4, z1, 8, 0.4, 0.7);
  }

  function fxSnow(x, y, z, n, spread, dur) {
    var l = [];
    for (var i = 0; i < n; i++) {
      var s = soft(i % 3 ? 0xdff8ff : 0x5cc8ff, i % 3 === 0, 0.1), an = Math.random() * 6.28, r = Math.random() * spread;
      s.position.set(x + Math.cos(an) * r, y + (Math.random() - 0.5) * spread, z + Math.sin(an) * r);
      l.push({ s: s, vx: Math.cos(an) * 0.5, vz: Math.sin(an) * 0.5, k: 0.06 + Math.random() * 0.09, p: Math.random() * 6 });
    }
    spriteCloud(l, dur, function (p, u, dt) {
      p.s.position.x += (p.vx + Math.sin(u * 8 + p.p) * 0.2) * dt; p.s.position.z += p.vz * dt; p.s.position.y -= 0.35 * dt;
      p.s.scale.setScalar(p.k); p.s.material.opacity = 0.95 * (1 - u * u);
    });
  }

  /* Givre gagnant case après case toute la zone de Gel (carré de rayon r). */
  function fxFrostZone(x, z, r, dur) {
    var cells = [], o = new THREE.Object3D();
    for (var i = -r; i <= r; i++) for (var j = -r; j <= r; j++) {
      var cx = x + i, cz = z + j;
      if (Math.abs(cx) <= (cur.cols - 1) / 2 + 0.01 && Math.abs(cz) <= (cur.rows - 1) / 2 + 0.01) cells.push([cx, cz, Math.max(Math.abs(i), Math.abs(j))]);
    }
    var geo = new THREE.PlaneGeometry(0.9, 0.9); geo.rotateX(-Math.PI / 2);
    var inst = new THREE.InstancedMesh(geo, fxMat(0x8fe4ff, 0.6, false), cells.length), grp = new THREE.Group();
    inst.frustumCulled = false; grp.add(inst);
    addEffect(grp, dur, 0, function (e, u) {
      cells.forEach(function (c, k) {
        var s = Math.max(0.001, easeOutBack(clamp01((u * dur - c[2] * 0.09) / 0.2)));
        o.position.set(c[0], 0.126, c[1]); o.scale.set(s, 1, s); o.updateMatrix(); inst.setMatrixAt(k, o.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.material.opacity = 0.6 * (1 - easeInCubic(u));
    });
  }

  /* Prison de glace : présente tant que l'état du jeu dit « gelé ». */
  function syncIce(m, t, dt) {
    var byRapido = t && t.rapidoStunnedBy && t.rapidoStunnedTurn >= state.turnCount - 1;
    var on = !!(t && t.stunned && !byRapido) && !waiting(m) && !m.dying;
    if (on && !m.iced) {
      var g = new THREE.Group(), mat = iceMat(0.62), geo = new THREE.OctahedronGeometry(0.3);
      for (var i = 0; i < 7; i++) {
        var c = new THREE.Mesh(geo, mat), an = i / 6 * 6.28, mid = i === 6;
        c.position.set(mid ? 0 : Math.cos(an) * 0.3, mid ? 0.72 : 0.38 + (i % 2) * 0.12, mid ? 0 : Math.sin(an) * 0.3);
        c.scale.set(mid ? 1.35 : 0.7, mid ? 2.5 : 1.5 + (i % 3) * 0.35, mid ? 1.35 : 0.7);
        c.rotation.set(mid ? 0 : Math.sin(an) * 0.28, an, mid ? 0 : -Math.cos(an) * 0.28);
        g.add(c);
      }
      g.userData.k = 0; m.g.add(g); m.iced = g;
    } else if (!on && m.iced) {
      fxShatter(m.g.position.x, 0.7, m.g.position.z, 16, 1.3);
      m.g.remove(m.iced);
      m.iced.children[0].geometry.dispose(); m.iced.children[0].material.dispose();
      m.iced = null;
    }
    if (m.iced && m.iced.userData.k < 1) {
      m.iced.userData.k = Math.min(1, m.iced.userData.k + dt * 5);
      m.iced.scale.setScalar(Math.max(0.01, easeOutBack(m.iced.userData.k)));
    }
  }

  /* ---- pastèque et or ---- */

  function sliceMesh(r) {
    var g = new THREE.Group();
    [[r, 0.05, 0x2f8f2c], [r * 0.9, 0.056, 0xf2ffd8], [r * 0.82, 0.062, 0xff3b46]].forEach(function (l) {
      var m = new THREE.Mesh(new THREE.CylinderGeometry(l[0], l[0], l[1], 14, 1, false, 0, Math.PI), std(l[2], { roughness: 0.5, side: THREE.DoubleSide }));
      m.rotation.x = Math.PI / 2; m.castShadow = true; g.add(m);
    });
    var seed = new THREE.SphereGeometry(r * 0.07, 5, 4), black = std(0x1a1210, { roughness: 0.6 });
    [[0.35, 0.3], [0.35, -0.3], [0.58, 0], [0.55, 0.62], [0.55, -0.62]].forEach(function (p) {
      [-1, 1].forEach(function (f) { var s = new THREE.Mesh(seed, black); s.position.set(p[0] * r, p[1] * r, f * 0.032); s.scale.set(1, 0.6, 0.5); g.add(s); });
    });
    return g;
  }

  /* Tranche lancée en boomerang : aller, impact, retour dans la main, bouchée. */
  function fxSlice(m, bone, x, y, z, back, bite, onHit) {
    var from = KIT.handPos(m, bone), to = new THREE.Vector3(x, y, z), d = from.distanceTo(to), fly = Math.min(back * 0.45, Math.max(0.1, d / 9)), dur = bite + 0.12;
    var g = sliceMesh(0.17), hit = false, turn = to.clone(), sx = -(z - from.z) / d * 0.35, sz = (x - from.x) / d * 0.35;
    addEffect(g, dur, 0, function (e, u) {
      var t = u * dur, q;
      if (t < fly) { q = t / fly; g.position.lerpVectors(from, to, q); g.position.x += Math.sin(q * Math.PI) * sx; g.position.z += Math.sin(q * Math.PI) * sz; }
      else {
        if (!hit) { hit = true; onHit(); }
        var h = KIT.handPos(m, bone);
        q = clamp01((t - fly) / (back - fly));
        g.position.lerpVectors(turn, h, easeInOutSine(q)); g.position.x -= Math.sin(q * Math.PI) * sx; g.position.z -= Math.sin(q * Math.PI) * sz; g.position.y += Math.sin(q * Math.PI) * 0.25;
      }
      if (t < back) g.rotation.set(Math.PI / 2 - 0.35, 0, t * 26);
      else { g.rotation.set(0, m.body.rotation.y + 0.4, Math.PI); g.position.y += 0.06; }
      g.scale.setScalar(t < bite ? 1 : Math.max(0.01, 1 - (t - bite) / 0.12));
    });
  }

  /* Éclaboussure : gouttes rouges, morceaux d'écorce, pépins. */
  function fxJuice(x, y, z, n, force) {
    var grp = new THREE.Group(), geo = new THREE.SphereGeometry(0.035, 6, 5), l = [];
    [0xff3b46, 0xff6a6f, 0x3fa53a, 0x1a1210].forEach(function (c, k) {
      var mat = std(c, { roughness: 0.4, transparent: true, emissive: c, emissiveIntensity: k < 2 ? 0.35 : 0.1 });
      for (var i = 0; i < n * [0.4, 0.3, 0.15, 0.15][k]; i++) {
        var s = new THREE.Mesh(geo, mat), an = Math.random() * 6.28, v = force * (0.3 + Math.random());
        s.position.set(x, y, z); s.scale.setScalar(k === 3 ? 0.55 : 0.6 + Math.random() * 0.8); grp.add(s);
        l.push({ s: s, vx: Math.cos(an) * v, vz: Math.sin(an) * v, vy: 0.5 + Math.random() * 1.9 * force });
      }
    });
    addEffect(grp, 0.7, 0, function (e, u, dt) {
      l.forEach(function (p) {
        p.vy -= 7 * dt; p.s.position.x += p.vx * dt; p.s.position.z += p.vz * dt; p.s.position.y = Math.max(0.13, p.s.position.y + p.vy * dt);
        p.s.material.opacity = 1 - easeInCubic(u);
      });
    });
  }

  /* Vol de vie : des gouttes reviennent en arc vers le héros. */
  function fxSip(m, x, y, z, dur) {
    var l = [];
    for (var i = 0; i < 9; i++) l.push({ s: soft(i % 3 ? 0x7dff8e : 0xff5a66, i % 3 > 0, 0.13), d: i * 0.05, h: 0.3 + Math.random() * 0.4, o: Math.random() * 0.5 - 0.25 });
    spriteCloud(l, dur, function (p, u) {
      var q = clamp01((u - p.d) / (1 - 0.42)), t = q * q, G = m.g.position;
      p.s.position.set(x + (G.x - x) * t + p.o * Math.sin(q * 3.14), y + (0.95 - y) * t + Math.sin(q * 3.14) * p.h, z + (G.z - z) * t + p.o * Math.sin(q * 3.14));
      p.s.material.opacity = q > 0 && q < 1 ? 0.95 : 0;
    });
  }

  /* Impact du gantelet : éclat doré à branches, face caméra. */
  function fxFist(x, y, z, size) {
    var grp = new THREE.Group();
    grp.position.set(x, y, z); grp.quaternion.copy(camera.quaternion);
    [[1, 0xffb21e], [0.62, 0xfff3c0]].forEach(function (l, k) {
      var s = new THREE.Shape();
      for (var i = 0; i < 16; i++) { var a = i / 16 * 6.2832, r = l[0] * (i % 2 ? 0.36 : (i % 4 ? 0.75 : 1)); s[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r); }
      var me = new THREE.Mesh(new THREE.ShapeGeometry(s), fxMat(l[1], 1, false));
      me.material.depthTest = false; me.renderOrder = 20 + k; grp.add(me);
    });
    addEffect(grp, 0.3, 0, function (e, u) {
      grp.scale.setScalar(size * (0.4 + 0.6 * easeOutCubic(clamp01(u * 2.5)))); grp.children.forEach(function (c) { c.material.opacity = 1 - easeInCubic(u); });
    });
    fxRingPulse(x, y, z, 0xffd25a, size * 1.3, 0.3, 0.03);
  }

  /* Naissance de la case laissée par KOGA. */
  function fxGrave(x, z, type) {
    var c = { fire: 0xff6a1c, heal: 0x5dff9b, speed: 0xffd94a, block: 0x9a5cff }[type] || 0xffd25a;
    fxGroundSlam(x, z);
    for (var i = 0; i < 3; i++) fxRingPulse(x, 0.15 + i * 0.12, z, c, 1.7 - i * 0.3, 0.6, 0.04, i * 0.1);
    var geo = new THREE.CylinderGeometry(0.62, 0.4, 1.7, 24, 6, true), P = geo.attributes.position, col = [], cc = lin(c);
    for (var v = 0; v < P.count; v++) { var f = Math.pow(1 - (P.getY(v) / 1.7 + 0.5), 1.8); col.push(cc.r * f, cc.g * f, cc.b * f); }   // s'éteint vers le haut
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    var beam = new THREE.Mesh(geo, fxMat(0xffffff, 0.5, true)), grp = new THREE.Group();
    beam.material.vertexColors = true;
    beam.position.set(x, 0.97, z); grp.add(beam);
    addEffect(grp, 0.9, 0, function (e, u) { beam.scale.set(1 - 0.6 * u, easeOutCubic(clamp01(u * 3)), 1 - 0.6 * u); beam.material.opacity = 0.5 * (1 - u); });
    fxParticles(x, 0.3, z, c, 22, 1.3, 2.6, 0.9, 0.06);
  }

  /* ---- miroirs et étoiles ---- */

  var PRISM = [0xff5fa2, 0xffb347, 0xfff07a, 0x6ee7b7, 0x5cc8ff, 0xb98cff];

  function starShape(r) {
    var s = new THREE.Shape();
    for (var i = 0; i < 10; i++) {
      var a = i / 10 * 6.2832 + 1.5708, q = i % 2 ? r * 0.45 : r;
      s[i ? "lineTo" : "moveTo"](Math.cos(a) * q, Math.sin(a) * q);
    }
    return new THREE.ShapeGeometry(s);
  }

  function fxStars(x, y, z, n, force, dur) {
    var grp = new THREE.Group(), geo = starShape(1), l = [];
    for (var i = 0; i < n; i++) {
      var s = new THREE.Mesh(geo, fxMat(i % 3 === 0 ? 0xfff2b8 : PRISM[i % 6], 1, false)), an = Math.random() * 6.28, v = force * (0.4 + Math.random() * 0.8);
      s.position.set(x, y, z); grp.add(s);
      l.push({ s: s, vx: Math.cos(an) * v, vz: Math.sin(an) * v, vy: 0.5 + Math.random() * 1.5 * force, k: 0.035 + Math.random() * 0.055, w: Math.random() * 10 - 5, r: Math.random() * 6 });
    }
    addEffect(grp, dur || 0.7, 0, function (e, u, dt) {
      l.forEach(function (p) {
        p.vy -= 2.6 * dt; p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
        p.r += p.w * dt; p.s.quaternion.copy(camera.quaternion); p.s.rotateZ(p.r);
        p.s.scale.setScalar(p.k * (1 - easeInCubic(u))); p.s.material.opacity = 1 - u * u * u;
      });
    });
  }

  /* Ruban arc-en-ciel laissé par le coup de talon, autour du héros. */
  function fxRibbon(x, z, yaw, R, y0, y1) {
    var grp = new THREE.Group(), seg = 30, arcs = [];
    grp.position.set(x, 0, z); grp.rotation.y = yaw;
    PRISM.forEach(function (c, i) {
      var pos = [], idx = [], r = R - i * 0.01;
      for (var k = 0; k <= seg; k++) {
        var u = k / seg, a = -2.5 + u * 2.7, h = 0.036 * Math.pow(Math.sin(u * Math.PI), 0.6), y = y0 + (y1 - y0) * u * u - i * h;
        pos.push(Math.sin(a) * r, y, Math.cos(a) * r, Math.sin(a) * r, y - h, Math.cos(a) * r);
        if (k < seg) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
      var me = new THREE.Mesh(geo, fxMat(c, 0.95, false)); me.material.depthTest = false; me.renderOrder = 20; grp.add(me); arcs.push(me);
    });
    addEffect(grp, 0.5, 0, function (e, u) {
      var head = easeOutCubic(clamp01(u / 0.4)), tail = easeInCubic(clamp01((u - 0.3) / 0.7));
      arcs.forEach(function (m) {
        var a = Math.floor(tail * seg) * 6, b = Math.floor(head * seg) * 6;
        m.geometry.setDrawRange(a, Math.max(0, b - a)); m.material.opacity = 0.95 * (1 - u * u);
      });
    });
  }

  function mirrorMat(op) {
    return new THREE.MeshStandardMaterial({ color: lin(0xcdb8ff), emissive: lin(0xb06ee8), emissiveIntensity: 0.45, roughness: 0.08, metalness: 0.25,
      transparent: true, opacity: op, flatShading: true, side: THREE.DoubleSide, depthWrite: false });
  }

  function fxMirrorBurst(x, y, z, n, force) {
    var grp = new THREE.Group(), l = [], geo = new THREE.CircleGeometry(0.09, 3), mat = mirrorMat(0.95);
    for (var i = 0; i < n; i++) {
      var s = new THREE.Mesh(geo, mat), an = i / n * 6.28 + Math.random() * 0.4, v = force * (0.6 + Math.random() * 0.8);
      s.position.set(x + Math.cos(an) * 0.35, y + Math.random() * 0.5 - 0.25, z + Math.sin(an) * 0.35);
      s.rotation.set(Math.random() * 6, Math.random() * 6, 0); s.scale.set(0.5 + Math.random() * 0.8, 0.6 + Math.random(), 1); grp.add(s);
      l.push({ s: s, vx: Math.cos(an) * v, vz: Math.sin(an) * v, vy: 0.4 + Math.random() * 1.6, w: Math.random() * 16 - 8 });
    }
    addEffect(grp, 0.8, 0, function (e, u, dt) {
      l.forEach(function (p) {
        p.vy -= 5.5 * dt; p.s.position.x += p.vx * dt; p.s.position.y = Math.max(0.13, p.s.position.y + p.vy * dt); p.s.position.z += p.vz * dt;
        p.s.rotation.x += p.w * dt; p.s.rotation.y += p.w * 0.7 * dt;
      });
      mat.opacity = 0.95 * (1 - easeInCubic(u));
    });
    fxStars(x, y, z, 8, force, 0.6);
  }

  /* Rayon renvoyé : lumière blanche décomposée en arc-en-ciel. */
  function fxPrism(from, x, y, z, onHit) {
    var grp = new THREE.Group(), to = new THREE.Vector3(x, y, z), d = Math.max(0.2, from.distanceTo(to)), fly = Math.max(0.12, d / 11), dur = fly + 0.35, rays = [], hit = false;
    grp.position.copy(from); grp.lookAt(to);
    var geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0, 0.5);
    [0xffffff].concat(PRISM).forEach(function (c, i) {
      var r = new THREE.Mesh(geo, fxMat(c, 0.95, false)), an = i / 6 * 6.28;
      if (i) { r.position.set(Math.cos(an) * 0.05, Math.sin(an) * 0.05, 0); r.userData.an = an; }
      grp.add(r); rays.push(r);
    });
    addEffect(grp, dur, 0, function (e, u) {
      var t = u * dur, len = clamp01(t / fly) * d, off = clamp01((t - fly) / 0.35);
      rays.forEach(function (r, i) {
        var w = (i ? 0.028 : 0.05) * (1 - off);
        if (i) { var a = r.userData.an + t * 16; r.position.x = Math.cos(a) * 0.065; r.position.y = Math.sin(a) * 0.065; }
        r.scale.set(Math.max(0.001, w), Math.max(0.001, w), Math.max(0.01, len)); r.material.opacity = 0.95 * (1 - off * off);
      });
      if (!hit && t >= fly) { hit = true; onHit(); }
    }, function () { if (!hit) { hit = true; onHit(); } });
  }

  /* Miroirs de « Reflet » : en orbite tant que l'état du jeu garde l'effet. */
  function syncMirrors(m, t, dt, now) {
    var busy = m.act && (m.act.kind === "special" || m.act.kind === "reflect") ? m.act : null;
    var on = !!(t && t.buffs && t.buffs.vini) && !(busy && busy.kind === "special" && !busy.lit) && !m.queue.some(function (q) { return q.kind === "special"; });
    if (!on && m.mirrors && m.riposte && (waiting(m) || attacking(m)) && !(busy && busy.lit)) on = true;   // jusqu'au renvoi visible
    if (m.dying) on = false;
    if (on && !m.mirrors) {
      var g = new THREE.Group(), geo = new THREE.CircleGeometry(0.17, 6), rim = new THREE.RingGeometry(0.165, 0.195, 6), mat = mirrorMat(0.5), gold = fxMat(0xffd98a, 0.95, false);
      geo.scale(0.8, 1.25, 1); rim.scale(0.8, 1.25, 1);
      for (var i = 0; i < 5; i++) {
        var p = new THREE.Group(), an = i / 5 * 6.2832;
        p.add(new THREE.Mesh(geo, mat), new THREE.Mesh(rim, gold));
        p.position.set(Math.sin(an) * 0.52, 0.72, Math.cos(an) * 0.52); p.rotation.y = an; g.add(p);
      }
      g.userData.k = 0; m.g.add(g); m.mirrors = g;
    } else if (!on && m.mirrors) {
      if (!m.dying) fxMirrorBurst(m.g.position.x, 0.8, m.g.position.z, 14, 1.2);
      m.g.remove(m.mirrors);
      m.mirrors.children[0].children.forEach(function (c) { c.geometry.dispose(); c.material.dispose(); });
      m.mirrors = null; m.riposte = false;
    }
    if (m.mirrors) {
      var k = m.mirrors.userData.k = Math.min(1, m.mirrors.userData.k + dt * 2.5);
      m.mirrors.scale.setScalar(Math.max(0.01, easeOutBack(k)));
      m.mirrors.rotation.y += dt * (0.7 + 6 * (1 - k));
      m.mirrors.children.forEach(function (p, i) { p.position.y = 0.72 + 0.05 * Math.sin(now * 0.0022 + i * 1.3); });
    }
  }

  /* ---- champ Pacif et boucliers (XIXZ) ---- */

  /* Bouclier hexagonal, face à +Z. */
  function plateMesh(r) {
    var g = new THREE.Group(), face = new THREE.Mesh(new THREE.CircleGeometry(r * 0.94, 6), fxMat(0x9a5cff, 0.42, false)), rim = new THREE.Mesh(new THREE.RingGeometry(r * 0.86, r, 6), fxMat(0xf0dcff, 0.95, false)), core = new THREE.Mesh(new THREE.RingGeometry(r * 0.34, r * 0.42, 6), fxMat(0xd9b3ff, 0.9, false));
    rim.position.z = core.position.z = 0.01; g.add(face, rim, core);
    g.userData.fade = function (k) { face.material.opacity = 0.42 * k; rim.material.opacity = 0.95 * k; core.material.opacity = 0.9 * k; };
    return g;
  }
  function fxPlateHit(x, y, z, yaw, r) {
    var g = plateMesh(r); g.position.set(x, y, z); g.rotation.y = yaw;
    addEffect(g, 0.55, 0, function (e, u) { g.scale.setScalar(u < 0.25 ? 0.5 + 0.5 * easeOutBack(u * 4) : 1 + 0.25 * easeOutCubic((u - 0.25) / 0.75)); g.userData.fade(1 - easeInCubic(u)); });
    fxParticles(x, y, z, 0xc79bff, 12, 1.0, 0.9, 0.45, 0.045);
  }
  /* Bouclier lancé : part de la main gauche et file en tournoyant. */
  function fxPlate(m, x, y, z, onHit) {
    var g = plateMesh(0.3), from = KIT.handPos(m, "handL"), to = new THREE.Vector3(x, y, z), d = from.distanceTo(to), fly = Math.max(0.12, d / 11), hit = false;
    g.rotation.order = "YXZ";
    addEffect(g, fly, 0, function (e, u) {
      g.position.lerpVectors(from, to, Math.min(1, u)); g.rotation.set(1.25, Math.atan2(to.x - from.x, to.z - from.z), u * 14);
      if (u > 0.97 && !hit) { hit = true; onHit(); }
    }, function () { if (!hit) onHit(); });
  }

  /* Un allié vient d'être protégé : bouclier devant lui, trait depuis XIXZ. */
  function fxGuard(m, ids) {
    var P = m.g.position, s = m.hitFrom, yaw = s ? Math.atan2(s.x - P.x, s.z - P.z) : Math.atan2(camera.position.x - P.x, camera.position.z - P.z);
    fxPlateHit(P.x + Math.sin(yaw) * 0.42, 0.9, P.z + Math.cos(yaw) * 0.42, yaw, 0.52);
    ids.forEach(function (id) {
      var w = tokenMeshes[id]; if (!w || !w.actor) return;
      w.guardAt = performance.now();
      var a = new THREE.Vector3(w.g.position.x, 1.15, w.g.position.z), b = new THREE.Vector3(P.x, 0.9, P.z), L = a.distanceTo(b);
      if (L > 0.1) {
        var grp = new THREE.Group(), me = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, L, 6, 1, true), fxMat(0xc79bff, 0.9, false)); me.rotation.x = Math.PI / 2; me.position.z = L / 2; grp.add(me); grp.position.copy(a); grp.lookAt(b);
        addEffect(grp, 0.45, 0, function (e, u) { me.scale.set(1 - u, 1, 1 - u); me.material.opacity = 0.9 * (1 - u); });
      }
      if (!w.dying && !w.act && !w.queue.length) w.queue.push({ kind: "guard", x: P.x, z: P.z });
    });
  }

  /* Champ 3×3 : suit XIXZ, coupé aux bords du plateau. Il montre la zone
     réelle de Pacif et ne décide rien. */
  function buildField() {
    var g = new THREE.Group(), wg = new THREE.PlaneGeometry(1, 1), col = [];
    for (var i = 0; i < 4; i++) { var top = wg.attributes.position.getY(i) > 0; col.push(top ? 0 : 1, top ? 0 : 1, top ? 0 : 1); }
    wg.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); wg.translate(0, 0.5, 0);
    var wm = fxMat(0x8a45ff, 0, true); wm.vertexColors = true;
    var walls = new THREE.InstancedMesh(wg, wm, 4), bars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.018, 0.035), fxMat(0xb58aff, 0, false), 4);
    var gems = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.085), new THREE.MeshStandardMaterial({ color: lin(0xa766ff), emissive: lin(0x7a2cff), emissiveIntensity: 0.7, roughness: 0.2, flatShading: true }), 4);
    [walls, bars, gems].forEach(function (o) { o.frustumCulled = false; o.raycast = function () {}; g.add(o); });
    return { g: g, walls: walls, bars: bars, gems: gems, k: 0 };
  }
  function syncField(m, t, dt, now) {
    if (!m.actor || !m.actor.def.field) return;
    if (!m.field) { m.field = buildField(); m.g.add(m.field.g); }
    var F = m.field, on = !!t && !m.dying, was = F.k;
    F.k = Math.max(0, Math.min(1, F.k + (on ? dt / 0.7 : -dt / 0.4)));
    if (!on && was === 1) { var c = m.g.position; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (s) { fxParticles(c.x + s[0] * 1.4, 0.4, c.z + s[1] * 1.4, 0xb58aff, 6, 0.6, 0.8, 0.5, 0.05); }); }
    F.g.visible = F.k > 0;
    if (!F.k) return;
    var P = m.g.position, k = easeOutCubic(F.k), X = cur.cols / 2, Z = cur.rows / 2, h = 1.47 * k, hot = Math.max(0, 1 - (now - (m.guardAt || -1e9)) / 700);
    var x0 = Math.max(-X, P.x - h) - P.x, x1 = Math.min(X, P.x + h) - P.x, z0 = Math.max(-Z, P.z - h) - P.z, z1 = Math.min(Z, P.z + h) - P.z;
    F.walls.material.opacity = (0.34 + 0.06 * Math.sin(now * 0.002) + 0.6 * hot) * F.k; F.bars.material.opacity = (0.6 + 0.4 * hot) * F.k; F.gems.material.emissiveIntensity = 0.7 + 1.5 * hot;
    var M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), H = 0.3 + 0.35 * hot;
    [[(x0 + x1) / 2, z0, x1 - x0, 0], [(x0 + x1) / 2, z1, x1 - x0, 0], [x0, (z0 + z1) / 2, z1 - z0, Math.PI / 2], [x1, (z0 + z1) / 2, z1 - z0, Math.PI / 2]].forEach(function (w, i) {
      q.setFromEuler(e.set(0, w[3], 0)); p.set(w[0], 0.125, w[1]);
      F.walls.setMatrixAt(i, M.compose(p, q, s.set(w[2], H, 1))); F.bars.setMatrixAt(i, M.compose(p, q, s.set(w[2], 1, 1)));
    });
    [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].forEach(function (c, i) {
      q.setFromEuler(e.set(0, now * 0.0012 + i, 0)); F.gems.setMatrixAt(i, M.compose(p.set(c[0], 0.36 + 0.03 * Math.sin(now * 0.002 + i * 1.6), c[1]), q, s.set(k, 1.6 * k, k)));
    });
    [F.walls, F.bars, F.gems].forEach(function (o) { o.instanceMatrix.needsUpdate = true; });
  }

  /* ---- guitare et Purple Rain (PRINCE) ---- */

  /* La guitare n'existe que le temps d'une animation : `def.axe(nom, temps, durée)`. */
  function syncAxe(m, dt) {
    var A = m.actor, want = A && A.def.axe && !m.dying ? A.def.axe(A.name, A.t, A.clips[A.name].dur) : null;
    if (!m.axe && !want) return;
    if (!m.axe) { m.axe = { g: LuxAnim.guitar.mesh(THREE), k: 0, mode: null }; m.prop = m.axe.g; }
    var X = m.axe;
    if (want && X.mode !== want && (X.k < 0.05 || !X.mode)) {
      X.mode = want;
      X.size = LuxAnim.guitar.hold(A, X.g, want);
      var P = new THREE.Vector3(); X.g.getWorldPosition(P); fxParticles(P.x, P.y, P.z, 0xd9a6ff, 8, 0.5, 0.8, 0.4, 0.04);
    }
    X.k = Math.max(0, Math.min(1, X.k + (want === X.mode && want ? dt / 0.14 : -dt / 0.12)));
    X.g.scale.setScalar(Math.max(0.001, easeOutBack(X.k) * (X.size || 1)));
    X.g.visible = X.k > 0;
    if (!X.k && !want) X.mode = null;
  }

  var NOTE = null;
  function noteShape() {
    if (NOTE) return NOTE;
    var s = new THREE.Shape(); s.absellipse(0, 0, 0.055, 0.04, 0, Math.PI * 2, false, 0.35);
    var t = new THREE.Shape(); t.moveTo(0.036, 0.01); t.lineTo(0.052, 0.01); t.lineTo(0.052, 0.15); t.quadraticCurveTo(0.11, 0.12, 0.10, 0.06); t.quadraticCurveTo(0.085, 0.10, 0.052, 0.105); t.lineTo(0.052, 0.19); t.lineTo(0.036, 0.19);
    return (NOTE = [s, t]);
  }
  /* Notes de musique qui s'envolent face à la caméra. */
  function fxNotes(x, y, z, n, force) {
    var grp = new THREE.Group(), l = [];
    for (var i = 0; i < n; i++) {
      var me = new THREE.Mesh(new THREE.ShapeGeometry(noteShape(), 6), fxMat([0xb45cff, 0xffd45a, 0xff8fe0][i % 3], 1, false)), a = Math.random() * 6.28, v = force * (0.5 + Math.random() * 0.7);
      me.position.set(x, y, z); grp.add(me); l.push({ me: me, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: 0.7 + Math.random() * 0.8, r: Math.random() - 0.5, p: Math.random() * 6 });
    }
    addEffect(grp, 0.95, 0, function (e, u, dt) {
      l.forEach(function (p) {
        p.me.position.x += p.vx * dt * (1 - u); p.me.position.z += p.vz * dt * (1 - u); p.me.position.y += p.vy * dt * (1 - u * 0.6);
        p.me.quaternion.copy(camera.quaternion); p.me.rotateZ(p.r + Math.sin(u * 9 + p.p) * 0.3);
        p.me.scale.setScalar(1.15 * easeOutBack(clamp01(u * 5))); p.me.material.opacity = 1 - easeInCubic(u);
      });
    });
  }

  /* Accord : trois croissants sonores filent vers la cible. */
  function fxChord(m, x, y, z, onHit) {
    var P = m.g.position, yaw = Math.atan2(x - P.x, z - P.z), d = Math.hypot(x - P.x, z - P.z), fly = Math.max(0.13, d / 13), dur = fly + 0.3, hit = false, grp = new THREE.Group(), l = [];
    [0xffd45a, 0xb45cff, 0xff8fe0].forEach(function (c, i) {
      var h = new THREE.Group(), geo = new THREE.TorusGeometry(0.34, 0.035 - i * 0.006, 5, 18, 2.1); geo.rotateZ(Math.PI / 2 - 1.05); geo.rotateX(Math.PI / 2);
      for (var k = -1; k < 2; k++) { var me = new THREE.Mesh(geo, fxMat(c, 0.95, false)); me.position.y = k * 0.15; me.scale.setScalar(1 - Math.abs(k) * 0.3); h.add(me); }
      h.rotation.y = yaw; grp.add(h); l.push(h);
    });
    addEffect(grp, dur, 0, function (e, u) {
      var t = u * dur;
      l.forEach(function (h, i) {
        var q = clamp01((t - i * 0.06) / fly), o = clamp01((t - i * 0.06 - fly) / 0.16), r = 0.3 + (d - 0.45) * q;
        h.visible = t >= i * 0.06; h.position.set(P.x + Math.sin(yaw) * r, y, P.z + Math.cos(yaw) * r);
        h.scale.setScalar(0.55 + 0.6 * q + 0.7 * o); h.children.forEach(function (c) { c.material.opacity = 0.95 * (1 - o); });
      });
      if (t >= fly && !hit) { hit = true; onHit(); }
    }, function () { if (!hit) onHit(); });
  }

  /* Nuages sombres qui s'amassent au-dessus du héros. */
  function fxClouds(x, z, dur) {
    var l = [];
    for (var i = 0; i < 16; i++) { var a = i * 2.4, r = 0.25 + (i % 5) * 0.28, s = soft(i % 3 ? 0x43207e : 0x7a3fd0, false, 1.0); s.position.set(x + Math.cos(a) * r * 2, 2.75 + (i % 3) * 0.12, z + Math.sin(a) * r * 2); l.push({ s: s, a: a, r: r }); }
    spriteCloud(l, dur, function (p, u) { var k = easeOutCubic(clamp01(u / 0.35)), R = p.r * (2.4 - 1.4 * k); p.s.position.x = x + Math.cos(p.a + u * 0.9) * R; p.s.position.z = z + Math.sin(p.a + u * 0.9) * R; p.s.scale.setScalar(0.7 + 0.5 * k); p.s.material.opacity = 0.62 * k * (1 - easeInCubic(clamp01((u - 0.7) / 0.3))); });
  }

  /* Purple Rain : visible tant que `state.healingBlocked` est vrai, pour tous.
     Deux nappes de gouttes identiques défilent, sans calcul par goutte. */
  var rain = null, RAIN_H = 5;
  function buildRain() {
    var cols = GAME.map.cols, rows = GAME.map.rows, c0 = cellPos(0, 0), n = Math.round(cols * rows * 1.5), pos = [], idx = [], g = new THREE.Group(), v = 0;
    for (var i = 0; i < n; i++) {
      var x = c0.x - 0.5 + Math.random() * cols, z = c0.z - 0.5 + Math.random() * rows, y = Math.random() * RAIN_H, h = 0.22 + Math.random() * 0.22, w = 0.009 + Math.random() * 0.006;
      [[w, 0], [0, w]].forEach(function (o) { pos.push(x - o[0], y, z - o[1], x + o[0], y, z + o[1], x + 0.02, y + h, z); idx.push(v, v + 1, v + 2); v += 3; });
    }
    var geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
    var mat = fxMat(0xb673ff, 0, false), a = new THREE.Mesh(geo, mat), b = new THREE.Mesh(geo, mat), rm = fxMat(0xc79bff, 0, false);
    var rip = new THREE.InstancedMesh(new THREE.RingGeometry(0.8, 1, 14).rotateX(-Math.PI / 2), rm, 80), L = [];
    for (i = 0; i < 80; i++) L.push({ t: Math.random(), x: 0, z: 0, s: 0 });
    [a, b, rip].forEach(function (o) { o.frustumCulled = false; o.raycast = function () {}; g.add(o); });
    scene.add(g);
    var hemi = null; scene.children.forEach(function (o) { if (o.isHemisphereLight) hemi = o; });
    return { g: g, a: a, b: b, rip: rip, L: L, mat: mat, rm: rm, k: 0, y: 0, key: cols + "x" + rows, c0: c0, cols: cols, rows: rows, hemi: hemi, base: hemi && hemi.color.clone(), tint: lin(0xb06bff) };
  }
  function syncRain(dt) {
    var on = !!(state && state.healingBlocked);
    if (!rain && !on) return;
    var ids = Object.keys(tokenMeshes);
    /* attend le solo de PRINCE ; et ne cesse qu'une fois l'élimination vue */
    var soon = !rain && ids.some(function (i) { var m = tokenMeshes[i]; return m.charId === "prince" && m.actor && ((m.act && m.act.kind === "special" && !m.act.lit) || m.queue.some(function (q) { return q.kind === "special"; })); });
    if (soon) return;
    if (!on && rain.k > 0 && ids.some(function (i) { return waiting(tokenMeshes[i]); })) on = true;
    if (rain && rain.key !== GAME.map.cols + "x" + GAME.map.rows) { dropRain(); if (!on) return; }
    if (!rain) rain = buildRain();
    var R = rain, M = new THREE.Matrix4();
    R.k = Math.max(0, Math.min(1, R.k + (on ? dt / 0.7 : -dt / 1.1)));
    if (!R.k && !on) { dropRain(); return; }
    R.y = (R.y + dt * (calmMotion ? 2.2 : 6.5)) % RAIN_H;
    R.a.position.y = 0.1 - R.y; R.b.position.y = 0.1 - R.y + RAIN_H;
    R.mat.opacity = 0.62 * R.k; R.rm.opacity = 0.7 * R.k;
    R.L.forEach(function (p, i) {
      p.t += dt / 0.55;
      if (p.t >= 1 || !p.s) { p.t = p.s ? 0 : p.t; p.s = 0.10 + Math.random() * 0.13; p.x = R.c0.x - 0.5 + Math.random() * R.cols; p.z = R.c0.z - 0.5 + Math.random() * R.rows; }
      var s = p.s * easeOutCubic(clamp01(p.t)) * (p.t > 0.8 ? (1 - p.t) * 5 : 1); M.makeScale(Math.max(0.0001, s), 1, Math.max(0.0001, s)); M.setPosition(p.x, 0.135, p.z); R.rip.setMatrixAt(i, M);
    });
    R.rip.instanceMatrix.needsUpdate = true;
    if (R.hemi) R.hemi.color.copy(R.base).lerp(R.tint, 0.85 * R.k);
  }
  function dropRain() {
    if (!rain) return;
    if (rain.hemi) rain.hemi.color.copy(rain.base);
    scene.remove(rain.g); rain.a.geometry.dispose(); rain.rip.geometry.dispose(); rain.rip.dispose(); rain.mat.dispose(); rain.rm.dispose(); rain = null;
  }

  /* ---- marée et carapace de cristal (ABYSS) ---- */

  function fxSplash(x, y, z, n, force) {
    fxParticles(x, y, z, 0x4fdcff, n, force, 2.0, 0.6, 0.055);
    fxParticles(x, y, z, 0xeafcff, Math.ceil(n / 2), force * 0.8, 2.6, 0.55, 0.04);
  }

  /* Vague : une crête enroulée qui grossit, déferle et s'écrase sur la cible. */
  function fxTide(x0, z0, x1, z1, onHit) {
    var prof = [[-0.42, 0, 0], [-0.26, 0.2, 0.15], [-0.1, 0.45, 0.4], [0.06, 0.62, 0.62], [0.22, 0.64, 0.9], [0.32, 0.54, 1], [0.32, 0.43, 0.8], [0.22, 0.46, 0.6], [0.12, 0.38, 0.35], [0.05, 0.2, 0.1], [0.04, 0, 0]];
    var N = 9, P = prof.length, pos = [], col = [], idx = [], deep = lin(0x0f4fb8), mid = lin(0x23c4ec), foam = lin(0xb9efff), c = new THREE.Color();
    for (var i = 0; i < N; i++) {
      var s = i / (N - 1) * 2 - 1, h = 1 - 0.55 * s * s;
      prof.forEach(function (p) {
        pos.push(s * 0.58, p[1] * h, p[0] * h - 0.16 * s * s);
        if (p[2] < 0.6) c.copy(deep).lerp(mid, p[2] / 0.6); else c.copy(mid).lerp(foam, (p[2] - 0.6) / 0.4);
        col.push(c.r, c.g, c.b);
      });
    }
    for (i = 0; i < N - 1; i++) for (var j = 0; j < P - 1; j++) { var a = i * P + j, b = a + P; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx);
    geo = geo.toNonIndexed(); geo.computeVertexNormals();
    var mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0, emissive: lin(0x0a5fa0), emissiveIntensity: 0.25, transparent: true, opacity: 0.94, side: THREE.DoubleSide, flatShading: true });
    var w = new THREE.Mesh(geo, mat), grp = new THREE.Group(), hit = false, last = 0;
    grp.add(w); w.rotation.y = Math.atan2(x1 - x0, z1 - z0);
    addEffect(grp, 0.55, 0, function (e, u) {
      var t = u * 0.55, k = clamp01(t / 0.13), o = clamp01((t - 0.13) / 0.36), g = k + o * 0.3;
      w.position.set(x0 + (x1 - x0) * g, 0.1, z0 + (z1 - z0) * g);
      w.scale.set(0.75 + 0.35 * k + 0.25 * o, (0.45 + 1.0 * easeOutCubic(k)) * (1 - 0.9 * easeInOutSine(o)), 0.8 + 0.35 * k + 0.4 * o);
      mat.opacity = 0.94 * (1 - easeInCubic(o));
      if (t - last > 0.05 && k < 1) { last = t; fxSplash(w.position.x, 0.7, w.position.z, 3, 0.5); }
      if (k >= 1 && !hit) { hit = true; onHit(); fxSplash(x1, 0.7, z1, 16, 1.2); fxRingPulse(x1, 0.14, z1, 0x7fe9ff, 1.5, 0.45, 0.045); }
    });
  }

  /* Deux filets d'eau montent en spirale autour du héros. */
  function fxVortex(m, dur) {
    var grp = new THREE.Group(), P = m.g.position, l = [];
    [0, Math.PI].forEach(function (a0, i) {
      var pts = [];
      for (var k = 0; k <= 36; k++) { var u = k / 36, a = a0 + u * 9, r = 0.62 - 0.22 * u; pts.push(new THREE.Vector3(Math.cos(a) * r, u * 1.7, Math.sin(a) * r)); }
      var g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 70, 0.035, 5), me = new THREE.Mesh(g, fxMat(i ? 0x9a5cff : 0x2fd2f5, 0.85, false));
      grp.add(me); l.push({ me: me, n: g.index.count });
    });
    grp.position.set(P.x, 0.1, P.z);
    addEffect(grp, dur, 0, function (e, u) {
      grp.rotation.y = -u * 9;
      l.forEach(function (q) { var a = clamp01((u - 0.45) / 0.55), b = clamp01(u / 0.6), s = Math.floor(q.n * a / 3) * 3; q.me.geometry.setDrawRange(s, Math.max(0, Math.floor(q.n * b / 3) * 3 - s)); });
    });
  }

  /* Cristaux fixés aux os : [os, x, y, z, direction, taille]. */
  var SHELL = [
    ["upperArm", 0.02, 0.035, 0.0, [0.1, 1, 0], 0.17], ["upperArm", 0.07, 0.03, 0.03, [0.5, 1, 0.6], 0.12], ["upperArm", 0.07, 0.03, -0.03, [0.5, 1, -0.6], 0.12], ["upperArm", -0.015, 0.035, 0.04, [-0.3, 1, 0.7], 0.10],
    ["foreArm", 0.03, 0.022, 0, [-0.5, 1, 0], 0.11], ["foreArm", 0.04, 0.006, -0.022, [-0.4, 0.3, -1], 0.10], ["foreArm", 0.075, 0.022, -0.012, [-0.4, 1, -0.4], 0.09], ["foreArm", 0.075, 0.01, 0.022, [-0.4, 0.4, 1], 0.08],
    ["shin", 0.0, 0.0, 0.018, [0, 0.8, 1], 0.10], ["shin", 0.012, -0.02, 0.0, [1, 0.8, 0.2], 0.085], ["shin", 0.0, -0.05, 0.012, [0.1, 0.8, 1], 0.08],
    ["chest", 0.05, 0.05, 0.075, [0.4, 0.7, 1], 0.10], ["chest", 0.045, -0.01, 0.09, [0.5, 0.2, 1], 0.09], ["chest", 0.085, 0.09, 0.03, [0.6, 1, 0.3], 0.11]
  ];
  function buildShell(m) {
    var mat = new THREE.MeshStandardMaterial({ color: lin(0x5fd4ff), emissive: lin(0x3a5cff), emissiveIntensity: 0.4, roughness: 0.12, metalness: 0.1, flatShading: true, transparent: true, opacity: 0.93 });
    var by = {}, up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), M = new THREE.Matrix4(), d = new THREE.Vector3(), parts = [];
    ["L", "R"].forEach(function (S) {
      SHELL.forEach(function (c) {
        var s = S === "L" ? 1 : -1, n = c[0] === "chest" ? "chest" : c[0] + S, g = new THREE.CylinderGeometry(0.0, 0.34, 0.62, 5, 1).toNonIndexed(), b = new THREE.CylinderGeometry(0.34, 0.26, 0.38, 5, 1).toNonIndexed();
        g.translate(0, 0.5, 0);
        q.setFromUnitVectors(up, d.set(c[4][0] * s, c[4][1], c[4][2]).normalize());
        M.compose(new THREE.Vector3(c[1] * s, c[2], c[3]), q, new THREE.Vector3(c[5], c[5], c[5]));
        [g, b].forEach(function (x) { x.applyMatrix4(M); (by[n] = by[n] || []).push.apply(by[n], Array.from(x.attributes.position.array)); x.dispose(); });
      });
    });
    Object.keys(by).forEach(function (n) {
      var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(by[n], 3)); g.computeVertexNormals();
      var me = new THREE.Mesh(g, mat); me.castShadow = true; me.raycast = function () {}; me.scale.setScalar(0.001);
      m.actor.bones[n].add(me); parts.push({ me: me, d: /shin/.test(n) ? 0 : n === "chest" ? 0.3 : /fore/.test(n) ? 0.45 : 0.6 });
    });
    return { parts: parts, mat: mat, k: 0 };
  }
  function dropShell(m) {
    m.armor.parts.forEach(function (p) { p.me.parent.remove(p.me); p.me.geometry.dispose(); });
    m.armor.mat.dispose(); m.armor = null;
  }

  /* La carapace suit l'état réel (buffs.abyss) : elle pousse, reste, puis éclate. */
  function syncArmor(m, t, dt, now) {
    if (!m.armor && !(t && t.buffs && t.buffs.abyss && m.actor && m.actor.def.shell)) return;
    var on = !!(t && !m.dying && t.buffs && t.buffs.abyss), cd = t ? t.cd || 0 : 0;
    var soon = (m.act && m.act.kind === "special" && !m.act.lit) || m.queue.some(function (q) { return q.kind === "special"; });
    if (on && !m.armor && !soon) { m.armor = buildShell(m); m.armorCd = cd; }
    if (!m.armor) return;
    var A = m.armor;
    if (!on && !waiting(m)) {
      /* recharge effacée d'un coup : l'action a été annulée, rien n'a été encaissé */
      var undone = t && m.armorCd - cd > 1, P = new THREE.Vector3();
      if (!undone) {
        var mat = A.mat.clone();
        A.parts.forEach(function (p, i) { p.me.getWorldPosition(P); fxShatter(P.x, P.y, P.z, i % 2 ? 4 : 5, 1.1, i ? mat.clone() : mat); });
        fxRingPulse(m.g.position.x, 0.9, m.g.position.z, 0x8fe8ff, 1.3, 0.35, 0.04);
        shake(0.08);
        if (t && !m.dying && !m.act && !m.queue.length) m.queue.push({ kind: "hit", clip: "block" });
      }
      dropShell(m);
      return;
    }
    if (on) m.armorCd = cd;
    A.k = Math.min(1, A.k + dt / 0.6);
    A.parts.forEach(function (p) { p.me.scale.setScalar(Math.max(0.001, easeOutBack(clamp01((A.k - p.d * 0.6) / 0.4)))); });
    A.mat.emissiveIntensity = 0.4 + 0.18 * Math.sin(now * 0.003);
  }

  /* ---- fils et main d'ombre (CAZOU) ---- */

  /* Fil tendu entre deux points, redessiné à chaque image. */
  function threadSet(n, w) {
    var geo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true), grp = new THREE.Group(), l = [];
    geo.translate(0, 0.5, 0); geo.rotateX(Math.PI / 2);
    var core = fxMat(0xe9ccff, 0.95, false), halo = fxMat(0x8b3dff, 0.4, true);
    for (var i = 0; i < n; i++) {
      var p = new THREE.Group(), a = new THREE.Mesh(geo, core), b = new THREE.Mesh(geo, halo);
      a.scale.set(w, w, 1); b.scale.set(w * 3.2, w * 3.2, 1); a.raycast = b.raycast = function () {};
      p.add(a, b); p.visible = false; grp.add(p); l.push(p);
    }
    return { grp: grp, core: core, halo: halo,
      set: function (i, from, to) { var p = l[i]; p.visible = true; p.position.copy(from); p.lookAt(to); p.scale.z = Math.max(0.001, from.distanceTo(to)); },
      fade: function (o) { core.opacity = 0.95 * o; halo.opacity = 0.4 * o; } };
  }
  /* cinq points d'attache sur un pion, animé ou non */
  function gripPoint(tm, i) {
    var P = tm.g.position, y = P.y + [1.25, 0.95, 0.95, 0.6, 0.6][i], a = tm.body ? tm.body.rotation.y : 0, s = [0, 0.3, -0.3, 0.17, -0.17][i];
    if (tm.actor && i) return KIT.handPos(tm, ["", "handL", "handR", "shinL", "shinR"][i]);
    return new THREE.Vector3(P.x + Math.cos(a) * s, y, P.z - Math.sin(a) * s);
  }

  function fxWisp(x, y, z, n) {
    if (effects.length > 60) return;
    var l = [];
    for (var i = 0; i < n; i++) { var s = soft(i % 2 ? 0x5a22b8 : 0x2a1050, false, 0.24), a = Math.random() * 6.28; s.position.set(x + Math.cos(a) * 0.14, y, z + Math.sin(a) * 0.14); l.push({ s: s, a: a, k: 0.5 + Math.random() }); }
    spriteCloud(l, 0.7, function (p, u, dt) { p.s.position.x += Math.cos(p.a) * dt * 0.25; p.s.position.z += Math.sin(p.a) * dt * 0.25; p.s.position.y += p.k * dt * 0.5; p.s.scale.setScalar(0.24 * (1 + u)); p.s.material.opacity = 0.6 * (1 - u); });
  }

  /* Coup de fils : jaillissent des deux mains, mordent, lacèrent. */
  function fxLash(m, tm, x, z, onHit) {
    var T = threadSet(6, 0.011), hit = false, dur = 0.5, end = new THREE.Vector3(), aim = [];
    for (var i = 0; i < 6; i++) aim.push(new THREE.Vector3(x + (Math.random() - 0.5) * 0.4, 0.55 + i * 0.13, z + (Math.random() - 0.5) * 0.4));
    addEffect(T.grp, dur, 0, function (e, u) {
      var k = clamp01(u / 0.16), back = clamp01((u - 0.55) / 0.45);
      aim.forEach(function (p, i) {
        var h = KIT.handPos(m, i % 2 ? "handL" : "handR"); h.y += (i - 2.5) * 0.02;
        end.lerpVectors(h, p, k * (1 - easeInCubic(back))); T.set(i, h, end);
      });
      T.fade(1 - easeInCubic(back));
      if (k >= 1 && !hit) { hit = true; onHit(); fxSlashes(x, 0.9, z); }
    });
  }
  function fxSlashes(x, y, z) {
    var grp = new THREE.Group(), l = [];
    grp.position.set(x, y, z); grp.quaternion.copy(camera.quaternion);
    [0.75, -0.6, 0.1].forEach(function (a, i) {
      var s = new THREE.Shape(); s.moveTo(-0.62, 0); s.quadraticCurveTo(0, 0.07, 0.62, 0); s.quadraticCurveTo(0, -0.07, -0.62, 0);
      [[1, 0x8b3dff], [0.55, 0xf6eaff]].forEach(function (c) { var me = new THREE.Mesh(new THREE.ShapeGeometry(s), fxMat(c[1], 1, false)); me.material.depthTest = false; me.renderOrder = 20; me.rotation.z = a; me.scale.y = c[0]; me.userData = { d: i * 0.12, y: c[0] }; grp.add(me); l.push(me); });
    });
    addEffect(grp, 0.38, 0, function (e, u) { l.forEach(function (q) { var k = clamp01((u - q.userData.d) / 0.6); q.scale.set(0.01 + easeOutCubic(k), q.userData.y * (1 - k * 0.7), 1); q.material.opacity = k > 0 ? 1 - easeInCubic(k) : 0; }); });
  }

  /* Main d'ombre géante, doigts vers le bas. */
  function shadowHand() {
    var g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: lin(0x2b1452), emissive: lin(0x6a24d8), emissiveIntensity: 0.55, roughness: 0.5, transparent: true, opacity: 0.94, flatShading: true });
    var tips = [];
    function part(w, h, d, x, y, z, rz, rx, par) { var p = new THREE.Group(), me = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.5, w * 0.4, h, 7), mat); me.scale.z = d / w; me.position.y = -h / 2; p.position.set(x, y, z); p.rotation.set(rx, 0, rz); p.add(me); (par || g).add(p); return p; }
    part(0.52, 0.42, 0.24, 0, 0.42, 0, 0, 0); part(0.34, 0.4, 0.22, 0, 0.78, 0, 0, 0);
    [[-0.2, 0.30], [-0.07, 0.36], [0.07, 0.35], [0.2, 0.28]].forEach(function (f, i) {
      var a = part(0.12, f[1] * 0.62, 0.12, f[0], 0.04, 0, f[0] * 0.9, -0.35), b = part(0.1, f[1] * 0.6, 0.1, 0, -f[1] * 0.6, 0, 0, 0.75, a), t = new THREE.Object3D();
      t.position.y = -f[1] * 0.6; b.add(t); tips.push({ a: a, b: b, t: t });
    });
    var th = part(0.13, 0.2, 0.13, 0.25, 0.28, 0.05, 0.95, 0), t2 = part(0.11, 0.18, 0.11, 0, -0.19, 0, -0.8, 0, th), tt = new THREE.Object3D(); tt.position.y = -0.18; t2.add(tt); tips.push({ a: th, b: t2, t: tt });
    g.userData = { mat: mat, tips: tips };
    return g;
  }

  /* Manipulation : la main saisit la cible, la soulève, la balance et la dépose. */
  function fxPuppet(m, tm, from, to, onLand) {
    var grp = new THREE.Group(), H = shadowHand(), T = threadSet(7, 0.012), landed = false, dur = 2.5, K = tm.carry;
    var A = new THREE.Vector3(), B = new THREE.Vector3(), dist = Math.hypot(to.x - from.x, to.z - from.z), yaw = Math.atan2(to.x - from.x, to.z - from.z);
    grp.add(H, T.grp); H.scale.setScalar(1.25);
    addEffect(grp, dur, 0, function (e, u) {
      var t = u * dur, q = easeInOutSine(clamp01((t - 0.8) / 0.85)), up = easeInOutSine(clamp01((t - 0.35) / 0.45)), down = easeInCubic(clamp01((t - 1.68) / 0.16)), out = clamp01((t - 1.95) / 0.5);
      var x = from.x + (to.x - from.x) * q, z = from.z + (to.z - from.z) * q, y = (1.0 + Math.sin(q * Math.PI) * (0.35 + dist * 0.05)) * up * (1 - down), sw = up * (1 - down) * (Math.sin(t * 7) * 0.12 - Math.sin(q * Math.PI) * 0.25);
      if (tm.carry && tm.carry === K) { K.x = x; K.y = y; K.z = z; K.sway = sw; }
      H.position.set(x + Math.sin(yaw) * Math.sin(q * Math.PI) * 0.25, y + 2.25 + 0.9 * (1 - easeOutCubic(clamp01(t / 0.35))) + out * 0.7, z + Math.cos(yaw) * Math.sin(q * Math.PI) * 0.25);
      H.rotation.set(0, yaw + Math.PI / 2, Math.sin(q * Math.PI) * 0.3);
      H.userData.mat.opacity = 0.94 * clamp01(t / 0.25) * (1 - out);
      H.userData.tips.forEach(function (f, i) { var c = Math.sin(t * 9 + i * 1.7) * 0.16 * (1 - down); f.b.rotation.x = (i < 4 ? 0.75 : 0) + c - out * 0.6; });
      H.updateWorldMatrix(true, true);
      var g = clamp01((t - 0.15) / 0.2);
      for (var i = 0; i < 5; i++) { H.userData.tips[i].t.getWorldPosition(A); B.copy(gripPoint(tm, i)); B.lerpVectors(A, B, g); if (g > 0) T.set(i, A, B); }
      /* lien discret entre ses propres mains et la main d'ombre */
      A.copy(H.position); A.y += 0.9; ["handL", "handR"].forEach(function (h, i) { B.lerpVectors(KIT.handPos(m, h), A, clamp01(t / 0.2)); T.set(5 + i, KIT.handPos(m, h), B); });
      T.fade(1 - clamp01((t - 1.84) / 0.18));
      if (t >= 1.84 && !landed) { landed = true; if (tm.carry === K) tm.carry = null; onLand(); }
    }, function () { if (!landed) { if (tm.carry === K) tm.carry = null; onLand(); } });
  }

  /* Position imposée aux pions emportés, puis remise à zéro. */
  function applyCarry(m) {
    if (m.carry && (m.carry.wait.done || performance.now() - m.carry.wait.at > 5200)) m.carry = null;
    if (m.carry) { m.g.position.set(m.carry.x, m.carry.y, m.carry.z); if (m.body) m.body.rotation.z = m.carry.sway; m.hung = true; }
    else if (m.hung) { m.hung = false; m.g.position.set(m.tx, 0, m.tz); if (m.body) m.body.rotation.z = 0; }
  }

  /* Cible choisie : des fils la relient à CAZOU en attendant la case d'arrivée. */
  function syncLeash(m, id) {
    var pa = typeof pendingAbility !== "undefined" ? pendingAbility : null;
    var tm = pa && pa.type === "cazou" && pa.tokenId === id && pa.selected && m.actor && !m.dying ? tokenMeshes[pa.selected] : null;
    if (!tm) { if (m.leash) { gTokens.remove(m.leash.grp); disposeTree(m.leash.grp); m.leash = null; } return; }
    if (!m.leash) { m.leash = threadSet(5, 0.009); gTokens.add(m.leash.grp); }
    for (var i = 0; i < 5; i++) m.leash.set(i, KIT.handPos(m, i % 2 ? "handL" : "handR"), gripPoint(tm, i));
    m.leash.fade(0.75 + 0.25 * Math.sin(performance.now() * 0.008));
  }

  /* Fils coupés : retombent d'en haut (défaite de CAZOU). */
  function fxCut(m) {
    var T = threadSet(4, 0.011), l = [], P = m.g.position;
    for (var i = 0; i < 4; i++) l.push({ a: gripPoint(m, i + (i > 2 ? 1 : 0)), dx: (i - 1.5) * 0.12 });
    addEffect(T.grp, 0.8, 0, function (e, u) {
      l.forEach(function (p, i) {
        var f = easeInCubic(clamp01((u - 0.25) / 0.6)), lo = new THREE.Vector3(p.a.x + p.dx * u, p.a.y - f * 0.9 + (u > 0.25 ? 0.15 : 0), p.a.z), hi = new THREE.Vector3(P.x + p.dx, 3.4 - f * 3.0, P.z);
        T.set(i, lo, hi);
      });
      T.fade(1 - clamp01((u - 0.55) / 0.45));
    });
  }

  /* ---- infirmerie : seringue, sérum, croix de soin (A.D.) ---- */

  /* Seringue le long de +Z, aiguille devant ; userData.push enfonce le piston. */
  function syringeMesh(color) {
    var g = new THREE.Group(), steel = std(0xdfe6ee, { roughness: 0.35 }), dark = std(0x3a3440, { roughness: 0.6 });
    function cyl(r0, r1, l, z, mat, n) { var m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, l, n || 12), mat); m.rotation.x = Math.PI / 2; m.position.z = z; g.add(m); return m; }
    var liquid = cyl(0.036, 0.036, 0.17, 0.01, std(color, { roughness: 0.3, emissive: color, emissiveIntensity: 0.55 }));
    cyl(0.046, 0.046, 0.2, 0, new THREE.MeshStandardMaterial({ color: lin(0xe9f6ff), roughness: 0.15, transparent: true, opacity: 0.32, depthWrite: false }));
    cyl(0.052, 0.052, 0.018, 0.1, steel); cyl(0.07, 0.07, 0.016, -0.1, dark);
    cyl(0.012, 0.024, 0.04, 0.125, steel, 8); cyl(0.003, 0.007, 0.13, 0.2, steel, 6);
    var rod = new THREE.Group(); g.add(rod);
    [[0.012, 0.13, -0.165, steel], [0.045, 0.016, -0.235, dark]].forEach(function (p) { var m = cyl(p[0], p[0], p[1], p[2], p[3]); rod.add(m); });
    g.userData.push = function (k) { rod.position.z = 0.11 * k; liquid.scale.y = 1 - 0.75 * k; liquid.position.z = 0.01 + 0.064 * k; };
    return g;
  }

  /* Seringue tenue : { size, dir: "fwd" | "up", color, push } ou null pour la ranger. */
  function holdSyringe(m, h, now) {
    if (!h && !m.prop) return;
    if (h && m.prop && m.prop.userData.color !== h.color) { m.g.remove(m.prop); disposeToken(m.prop); m.prop = null; }
    if (!m.prop) { m.prop = syringeMesh(h.color); m.prop.userData.color = h.color; m.prop.userData.s = 0; m.prop.userData.at = now; m.prop.userData.k = 0; m.g.add(m.prop); }
    var P = m.prop, U = P.userData, dt = Math.min(0.1, (now - U.at) / 1000), hand = KIT.handPos(m, "handR"), yaw = m.body.rotation.y;
    U.at = now;
    U.s = decayTo(U.s, h ? h.size : 0, h ? 13 : 20, dt);
    if (!h && U.s < 0.06) { m.g.remove(P); disposeToken(P); m.prop = null; return; }
    U.k = decayTo(U.k, h ? h.push || 0 : U.k, 14, dt); U.push(U.k);
    if (h) U.dir = h.dir;
    var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(U.dir === "up" ? -1.35 : 0, yaw, 0, "YXZ"));
    if (U.on) P.quaternion.slerp(q, Math.min(1, dt * 16)); else { P.quaternion.copy(q); U.on = true; }
    P.scale.setScalar(Math.max(0.01, U.s));
    P.position.set(0, 0, 0.05 * U.s).applyQuaternion(P.quaternion).add(hand).sub(m.g.position);
    P.traverse(function (o) { o.raycast = function () {}; });
  }

  function propTip(m) {
    return m.prop ? m.prop.localToWorld(new THREE.Vector3(0, 0, 0.27)) : KIT.handPos(m, "handR");
  }

  /* Fléchette : file droit, se plante, puis tombe en poussière. */
  function fxDart(m, x, y, z, onHit) {
    var g = syringeMesh(0xe8154a); g.scale.setScalar(1.35); var from = KIT.handPos(m, "handR"), to = new THREE.Vector3(x, y, z), d = from.distanceTo(to), fly = Math.max(0.14, d / 10), dur = fly + 0.42, hit = false;
    var dir = to.clone().sub(from).normalize(), stop = to.clone().addScaledVector(dir, -0.36), look = to.clone().addScaledVector(dir, 2);
    addEffect(g, dur, 0, function (e, u) {
      var t = u * dur, q = clamp01(t / fly);
      g.position.lerpVectors(from, stop, q); g.position.y += Math.sin(q * Math.PI) * 0.06 * d; g.lookAt(look);
      if (q < 1) { g.rotateZ(t * 26); return; }
      if (!hit) { hit = true; onHit(); }
      var s = (t - fly) / 0.42; g.userData.push(clamp01(s * 2.2)); g.rotateY(Math.sin(s * 40) * 0.12 * (1 - s)); g.scale.setScalar(Math.max(0.01, 1.35 * (1 - easeInCubic(s))));
    });
  }

  /* Petit jet à la pointe de l'aiguille. */
  function fxSquirt(m, color, n) {
    var T = propTip(m), l = [];
    for (var i = 0; i < n; i++) { var s = soft(color, false, 0.05 + Math.random() * 0.06), a = Math.random() * 6.28; l.push({ s: s, vx: Math.cos(a) * 0.35, vz: Math.sin(a) * 0.35, vy: 1.4 + Math.random() * 1.1 }); s.position.copy(T); }
    spriteCloud(l, 0.6, function (p, u, dt) { p.vy -= 6 * dt; p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt; p.s.material.opacity = 1 - u * u; });
  }

  /* Bille de sérum en cloche, suivie de ses gouttes. */
  function fxSerum(m, x, y, z, dur, onHit) {
    var from = propTip(m), to = new THREE.Vector3(x, y, z), h = 0.55 + from.distanceTo(to) * 0.16, l = [], i;
    for (i = 0; i < 12; i++) l.push({ s: i ? soft(i % 3 ? 0x35e06a : 0xc8ffd6, i % 2 > 0, 0.34 * (1 - i / 14)) : soft(0xeafff0, true, 0.3), lag: i * 0.022 });
    l.push({ s: soft(0x2bff74, true, 0.85), lag: 0, halo: true });
    var grp = new THREE.Group(); l.forEach(function (p) { grp.add(p.s); });
    addEffect(grp, dur, 0, function (e, u) {
      l.forEach(function (p) {
        var q = clamp01(u - p.lag);
        p.s.position.lerpVectors(from, to, q); p.s.position.y += Math.sin(q * Math.PI) * h;
        p.s.material.opacity = u > p.lag ? (p.halo ? 0.55 : 0.95) : 0;
      });
    }, onHit);
  }

  function crossMesh(s, mat) {
    var g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.34, s * 0.2), mat), new THREE.Mesh(new THREE.BoxGeometry(s * 0.34, s, s * 0.2), mat));
    return g;
  }

  /* Soin reçu : croix verte, petites croix montantes. Sans effet : simple bouffée. */
  function fxMend(x, z, healed) {
    if (!healed) { fxDust(x, z, 8, 0.4); fxRingPulse(x, 0.9, z, 0xb9c4cc, 0.7, 0.4, 0.02); return; }
    var grp = new THREE.Group(), big = std(0x25d65f, { emissive: 0x19c653, emissiveIntensity: 0.7, transparent: true, roughness: 0.4 }), small = fxMat(0x5dff93, 0.95, false), l = [], i;
    var main = crossMesh(0.5, big); main.position.set(x, 1.5, z); grp.add(main);
    for (i = 0; i < 12; i++) { var c = crossMesh(0.12, small), a = i / 12 * 6.28; c.position.set(x + Math.cos(a) * (0.3 + (i % 3) * 0.12), 0.15, z + Math.sin(a) * (0.3 + (i % 3) * 0.12)); grp.add(c); l.push({ s: c, v: 0.9 + Math.random() * 0.9, d: (i % 4) * 0.09 }); }
    addEffect(grp, 1.35, 0, function (e, u, dt) {
      main.scale.setScalar(Math.max(0.01, easeOutBack(clamp01(u * 4)))); main.rotation.y = u * 6.5; main.position.y = 1.5 + u * 0.35; big.opacity = 1 - easeInCubic(u);
      l.forEach(function (p) { if (u > p.d) p.s.position.y += p.v * dt; p.s.rotation.y += dt * 3; p.s.visible = u > p.d; }); small.opacity = 1 - easeInCubic(u);
    });
    for (i = 0; i < 3; i++) fxRingPulse(x, 0.14 + i * 0.1, z, 0x2ee06a, 1.3 - i * 0.2, 0.7, 0.035, i * 0.1);
  }

  /* ---- forêt : feuilles, rayon de l'œil, jardin de JAY ---- */

  var LEAF = [0x8fd13a, 0x5fae2c, 0xc3e85a];
  function leafGeo(s) {
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, s, 0, s * 0.42, 0, s * 0.12, 0, -s, 0, -s * 0.42, 0, s * 0.12], 3));
    g.setIndex([0, 3, 1, 1, 3, 2]); g.computeVertexNormals();
    return g;
  }
  function leafSet(n, size) {
    var grp = new THREE.Group(), geo = leafGeo(size), l = [], i;
    var mats = LEAF.map(function (c) { return std(c, { roughness: 0.7, side: THREE.DoubleSide, transparent: true, emissive: c, emissiveIntensity: 0.25 }); });
    for (i = 0; i < n; i++) {
      var s = new THREE.Mesh(geo, mats[i % 3]);
      s.scale.setScalar(0.7 + Math.random() * 0.7); s.rotation.set(Math.random() * 6, Math.random() * 6, 0);
      grp.add(s); l.push({ s: s, r: Math.random(), q: Math.random(), w: Math.random() * 12 - 6 });
    }
    return { grp: grp, l: l, mats: mats };
  }

  /* Gerbe de feuilles qui retombent en planant. */
  function fxLeaves(x, y, z, n, force, dur, size) {
    var S = leafSet(n, size || 0.075);
    S.l.forEach(function (p) {
      var an = p.r * 6.28, v = force * (0.35 + p.q);
      p.s.position.set(x, y, z); p.vx = Math.cos(an) * v; p.vz = Math.sin(an) * v; p.vy = (0.6 + Math.random() * 1.5) * force;
    });
    addEffect(S.grp, dur || 0.9, 0, function (e, u, dt) {
      S.l.forEach(function (p) {
        p.vy = Math.max(-0.7, p.vy - 5 * dt); p.vx *= 1 - 1.8 * dt; p.vz *= 1 - 1.8 * dt;
        p.s.position.x += p.vx * dt; p.s.position.z += p.vz * dt; p.s.position.y = Math.max(0.13, p.s.position.y + p.vy * dt);
        p.s.rotation.x += p.w * dt; p.s.rotation.y += p.w * 0.6 * dt;
      });
      S.mats.forEach(function (m) { m.opacity = 1 - easeInCubic(u); });
    });
  }

  /* Tourbillon de feuilles autour du héros. */
  function fxWhirl(m, n, R, dur, y0, y1, size) {
    var S = leafSet(n, size || 0.085);
    addEffect(S.grp, dur, 0, function (e, u) {
      var P = m.g.position, B = m.body.position, k = Math.sin(clamp01(u * 1.15) * Math.PI * 0.5);
      S.l.forEach(function (p, i) {
        var a = i / n * 6.28 - u * 15 - p.r * 0.6, r = R * (0.45 + 0.55 * k) * (0.85 + p.q * 0.3);
        p.s.position.set(P.x + B.x + Math.sin(a) * r, y0 + (y1 - y0) * (p.q * 0.6 + u * 0.4), P.z + B.z + Math.cos(a) * r);
        p.s.rotation.set(1.2, a, u * p.w);
      });
      S.mats.forEach(function (q) { q.opacity = Math.min(1, u * 8) * (1 - easeInCubic(u)); });
    });
  }

  function eyePos(m) {
    var h = m.actor.bones.head;
    h.updateWorldMatrix(true, false);
    return h.localToWorld(new THREE.Vector3().fromArray(m.actor.def.eye));
  }

  /* L'œil s'illumine. */
  function fxEye(m, dur, size) {
    var a = soft(0x8a2bff, true, 0.5), b = soft(0xf3d9ff, true, 0.2);
    [a, b].forEach(function (s) { s.material.depthTest = false; s.renderOrder = 21; });
    spriteCloud([{ s: a, z: size }, { s: b, z: size * 0.4 }], dur, function (p, u) {
      var k = Math.min(1, u * 1.6) * (1 - easeInCubic(clamp01((u - 0.7) / 0.3)));
      p.s.position.copy(eyePos(m)); p.s.scale.setScalar(Math.max(0.01, p.z * k * (1 + 0.12 * Math.sin(u * 70)))); p.s.material.opacity = 0.9 * k;
    });
  }

  /* Rayon violet : jaillit de l'œil, touche, puis s'amincit. */
  function fxRay(m, x, y, z, dur, onHit) {
    var grp = new THREE.Group(), to = new THREE.Vector3(x, y, z), hit = false, at = 0.09 / dur, last = 0;
    var geo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true); geo.translate(0, 0.5, 0); geo.rotateX(Math.PI / 2);
    var l = [[0.085, 0x7a22ff, 0.45, true], [0.045, 0xb46bff, 0.9, false], [0.018, 0xffffff, 1, false]].map(function (c) {
      var me = new THREE.Mesh(geo, fxMat(c[1], c[2], c[3])); grp.add(me); return { me: me, r: c[0], o: c[2] };
    });
    var star = soft(0xb46bff, true, 0.7); grp.add(star);
    addEffect(grp, dur, 0, function (e, u) {
      var from = eyePos(m), k = clamp01(u / at), w = (1 - easeInCubic(clamp01((u - 0.45) / 0.55))) * (1 + 0.18 * Math.sin(u * 90));
      l.forEach(function (c) {
        c.me.position.copy(from); c.me.lookAt(to);
        c.me.scale.set(c.r * w + 0.001, c.r * w + 0.001, Math.max(0.01, from.distanceTo(to) * k)); c.me.material.opacity = c.o * Math.min(1, w * 1.3);
      });
      star.position.copy(to); star.material.opacity = k >= 1 ? 0.9 * w : 0; star.scale.setScalar(0.45 + 0.25 * Math.sin(u * 50) * w + 0.2);
      if (k >= 1 && !hit) { hit = true; onHit(); }
      if (hit && u - last > 0.2) { last = u; fxParticles(x, y, z, 0xc58bff, 5, 0.9, 1.2, 0.35, 0.03); }
    });
  }

  /* Éclosion : vagues vertes et feuilles soulevées sur toute la zone. */
  function fxBloom(x, z) {
    for (var i = 0; i < 3; i++) fxRingPulse(x, 0.14, z, i === 1 ? 0xa8f04a : 0x3fd02a, 3.1 - i * 0.5, 0.9, 0.035, i * 0.13);
    fxLeaves(x, 0.3, z, 40, 2.1, 1.5, 0.1);
  }

  /* Feuille de lumière envoyée à un allié soigné. */
  function fxSeed(m, tm, delay) {
    var l = [], a = m.g.position, b = tm.g.position;
    for (var i = 0; i < 6; i++) l.push({ s: soft(i % 2 ? 0x8dff6a : 0xf2ffc0, true, i % 2 ? 0.2 : 0.12), d: delay + i * 0.045 });
    spriteCloud(l, 0.95, function (p, u) {
      var q = clamp01((u - p.d) / 0.5), t = easeInOutSine(q);
      p.s.position.set(a.x + (b.x - a.x) * t, 0.8 + Math.sin(q * Math.PI) * 0.7, a.z + (b.z - a.z) * t);
      p.s.material.opacity = q > 0 && q < 1 ? 0.95 : 0;
    });
  }

  function flowerGeo() {
    var v = [0, 0.02, 0], idx = [], n = 5;
    for (var i = 0; i < n; i++) {
      var a = i / n * 6.2832, k = v.length / 3;
      [[-0.42, 0.075, 0.035], [0, 0.12, 0.05], [0.42, 0.075, 0.035]].forEach(function (p) { v.push(Math.sin(a + p[0]) * p[1], p[2], Math.cos(a + p[0]) * p[1]); });
      idx.push(0, k, k + 1, 0, k + 1, k + 2);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  }

  /* Jardin de JAY : fleurit les cases où l'aura soigne (carré 5×5, limité au
     plateau). Suit l'état du jeu : aucune règle ici. */
  function buildGarden(t) {
    var g = new THREE.Group(), cells = [], x, y, i, pt = cellPos(t.x, t.y);
    for (y = t.y - 2; y <= t.y + 2; y++) for (x = t.x - 2; x <= t.x + 2; x++) if (x >= 0 && y >= 0 && x < cur.cols && y < cur.rows) cells.push([x - t.x, y - t.y]);
    function rnd(k) { var s = Math.sin(k * 127.1 + t.x * 31.7 + t.y * 74.7) * 43758.5; return s - Math.floor(s); }
    function many(geo, mat, n) { var me = new THREE.InstancedMesh(geo, mat, n); me.frustumCulled = false; me.raycast = function () {}; g.add(me); return me; }
    var N = cells.length * 2, fl = many(flowerGeo(), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7, envMapIntensity: 0.4 }), N);
    var hearts = many(new THREE.SphereGeometry(0.03, 6, 5), std(0xffd23a, { emissive: 0xffb300, emissiveIntensity: 0.5 }), N);
    var tuft = new THREE.ConeGeometry(0.035, 0.15, 4); tuft.translate(0, 0.075, 0);
    var tufts = many(tuft, std(0x6fbf2f, { roughness: 0.8, emissive: 0x4f9a1c, emissiveIntensity: 0.2 }), N * 3);
    var items = [];
    for (i = 0; i < N; i++) {
      var c = cells[i >> 1], sx = i % 2 ? 1 : -1, sz = rnd(i) > 0.5 ? 1 : -1;
      items.push({ x: c[0] + sx * (0.28 + rnd(i + 0.3) * 0.13), z: c[1] + sz * (0.28 + rnd(i + 0.6) * 0.13), d: Math.hypot(c[0], c[1]) / 2.83, s: 0.85 + rnd(i + 0.8) * 0.5, r: rnd(i + 0.1) * 6.28 });
      fl.setColorAt(i, lin([0x8a3ff0, 0xe9dcff, 0xf0509f][Math.floor(rnd(i + 0.45) * 3)]));
    }
    /* liseré à la couleur de l'équipe que JAY soigne, coupé aux bords du plateau */
    var xs = cells.map(function (c) { return c[0]; }), zs = cells.map(function (c) { return c[1]; });
    var x0 = Math.min.apply(null, xs) - 0.47, x1 = Math.max.apply(null, xs) + 0.47, z0 = Math.min.apply(null, zs) - 0.47, z1 = Math.max.apply(null, zs) + 0.47;
    var edge = fxMat(teamColor3d(t.player), 0, false), line = new THREE.Group();
    [[x0, x1, z0, z0], [x0, x1, z1, z1], [x0, x0, z0, z1], [x1, x1, z0, z1]].forEach(function (b) {
      var q = new THREE.Mesh(new THREE.BoxGeometry(b[1] - b[0] + 0.05, 0.02, b[3] - b[2] + 0.05), edge);
      q.position.set((b[0] + b[1]) / 2, 0.125, (b[2] + b[3]) / 2); q.raycast = function () {}; line.add(q);
    });
    g.add(line);
    g.userData = { k: 0, key: t.x + "," + t.y + "," + cur.mapId, items: items, fl: fl, hearts: hearts, tufts: tufts, edge: edge, line: line, pt: pt };
    return g;
  }

  function syncGarden(m, t, dt, now) {
    if (!m.garden && !(t && t.jayAura) && !m.auraOn) return;
    var busy = m.act && m.act.kind === "special" && !m.act.lit;
    var alive = !!t && !m.dying;
    /* début de tour : l'aura bat, et une lueur part vers chaque allié soigné */
    if (alive && m.auraOn && m.auraTurns !== undefined && (t.jayAuraTurns || 0) < m.auraTurns) {
      fxRingPulse(m.g.position.x, 0.14, m.g.position.z, 0x9dff5a, 3, 0.8, 0.035);
      fxLeaves(m.g.position.x, 0.9, m.g.position.z, 10, 1.1, 1.1);
      m.pulseUntil = now + 500;
      var i = 0;
      Object.keys(tokenMeshes).forEach(function (id) {
        var o = tokenMeshes[id], q = tokenById(id);
        if (o !== m && q && q.player === t.player && now - (o.healedAt || -1e9) < 400 && Math.max(Math.abs(q.x - t.x), Math.abs(q.y - t.y)) <= 2) fxSeed(m, o, i++ * 0.05);
      });
    }
    m.auraOn = !!(alive && t.jayAura);
    m.auraTurns = m.auraOn ? t.jayAuraTurns || 0 : undefined;
    var still = !m.queue || (!m.queue.length && !(m.act && m.act.kind === "move"));
    var on = m.auraOn && !busy && still && !m.queue.some(function (q) { return q.kind === "special"; }) && Math.abs(m.g.position.x - m.tx) + Math.abs(m.g.position.z - m.tz) < 0.05;
    if (on && m.garden && m.garden.userData.key !== t.x + "," + t.y + "," + cur.mapId) on = false;
    if (on && !m.garden) { m.garden = buildGarden(t); gTokens.add(m.garden); }
    if (!m.garden) return;
    var G = m.garden.userData;
    m.garden.position.set(G.pt.x, 0.1, G.pt.z);
    var was = G.k;
    G.k = Math.max(0, Math.min(1, G.k + (on ? dt / 1.1 : -dt / 0.35)));
    G.edge.opacity = 0.75 * G.k + (on ? 0.12 * Math.sin(now * 0.003) * G.k : 0);
    if (G.k <= 0 && !on) { dropGarden(m); return; }
    if (G.k === was && was > 0) return;       // jardin éclos : rien à recalculer
    var M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    G.items.forEach(function (it, i) {
      var k = clamp01((G.k - it.d * 0.55) / 0.45), v = Math.max(0.0001, (on ? easeOutBack(k) : k) * it.s);
      M.compose(p.set(it.x, 0.09 * v, it.z), q.setFromEuler(e.set(0.3, it.r, 0)), s.setScalar(v)); G.fl.setMatrixAt(i, M);
      M.compose(p.set(it.x, 0.09 * v + 0.03 * v, it.z), q, s); G.hearts.setMatrixAt(i, M);
      for (var j = 0; j < 3; j++) {
        var a = it.r + j * 2.1;
        M.compose(p.set(it.x + Math.sin(a) * 0.05, 0, it.z + Math.cos(a) * 0.05), q.setFromEuler(e.set(Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5)), s.setScalar(v)); G.tufts.setMatrixAt(i * 3 + j, M);
      }
    });
    [G.fl, G.hearts, G.tufts].forEach(function (me) { me.instanceMatrix.needsUpdate = true; });
  }
  function dropGarden(m) {
    if (!m.garden) return;
    gTokens.remove(m.garden);
    m.garden.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); if (o.isInstancedMesh) o.dispose(); });
    m.garden = null;
  }

  /* ---- dôme, mur, venin, tir, portail, magie, dé, poudreuse, billes d'or ---- */

  function heroPos(m, b, o) {
    var v = new THREE.Vector3(o[0], o[1], o[2]), n = m.actor && m.actor.bones[b];
    if (!n) return v.set(m.g.position.x, 0.9, m.g.position.z);
    n.updateWorldMatrix(true, false);
    return n.localToWorld(v);
  }

  /* Dôme, mur, case posée : déjà réels pour les règles, ils n'apparaissent qu'au geste du héros. */
  function veiled(kind, x, y, key) {
    return Object.keys(tokenMeshes).some(function (id) {
      var v = tokenMeshes[id].veil;
      if (v && performance.now() - v.at > 6000) v = tokenMeshes[id].veil = null;
      return !!v && v.kind === kind && (key ? v.key === key : v.x === x && v.y === y);
    });
  }
  function veil(m, tok, d) {
    var kind = m.actor.def.builds;
    if (!tok || kind !== "dome" && d.tx === undefined) return;
    m.veil = { kind: kind, x: kind === "dome" ? tok.x : d.tx, y: kind === "dome" ? tok.y : d.ty, key: kind === "wall" ? edgeKey(tok.x, tok.y, d.tx, d.ty) : null, at: performance.now() };
  }
  function unveil(m) { m.veil = null; lastSync = 0; }

  function fxDome(m, x, z) {
    var g = new THREE.SphereGeometry(1.52, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), c = teamColor3d(m.player), grp = new THREE.Group(), shown = false;
    var s = new THREE.Mesh(g, fxMat(c, 0.5, true)), l = new THREE.LineSegments(new THREE.EdgesGeometry(g, 1), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false }));
    grp.add(s, l); grp.position.set(x, 0.1, z);
    addEffect(grp, 1.1, 0, function (e, u) {
      var k = Math.max(0.01, easeOutBack(clamp01(u / 0.42)));
      grp.scale.set(k, k, k); s.material.opacity = 0.55 * (1 - u); l.material.opacity = 1 - u * u;
      if (u > 0.4 && !shown) { shown = true; unveil(m); }
    }, function () { if (!shown) unveil(m); });
    fxRingPulse(x, 0.14, z, 0xffe6b0, 2.6, 0.75, 0.07); fxRingPulse(x, 0.14, z, c, 2.1, 0.9, 0.05, 0.12);
    fxParticles(x, 0.3, z, 0xfff0c8, 22, 1.6, 2.4, 0.8, 0.045);
  }

  /* Planches d'or arrachées au sol, une à une, sur le bord visé. */
  function fxWall(m, px, pz, dx, dz) {
    var grp = new THREE.Group(), l = [], shown = false, along = Math.abs(dx) > 0.5;
    grp.position.set(px + dx * 0.5, 0, pz + dz * 0.5); grp.rotation.y = along ? Math.PI / 2 : 0;
    for (var i = 0; i < 5; i++) { var b = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.93, 0.13), std(0xa86a34, { roughness: 0.8 })); b.position.x = -0.4 + i * 0.2; grp.add(b); l.push({ b: b, y: 0.485, d: Math.abs(i - 2) * 0.07 }); }
    [0.28, 0.7].forEach(function (y) { var b = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.08, 0.18), std(0xffb84a, { roughness: 0.4 })); grp.add(b); l.push({ b: b, y: y, d: 0.2 }); });
    addEffect(grp, 0.62, 0, function (e, u) {
      l.forEach(function (p) { p.b.position.y = p.y - 1.05 * (1 - easeOutBack(clamp01((u - p.d) / 0.6))); });
      if (u > 0.92 && !shown) { shown = true; unveil(m); }
    }, function () { if (!shown) unveil(m); });
    for (var k = -1; k < 2; k++) fxDust(grp.position.x + (along ? 0 : k * 0.35), grp.position.z + (along ? k * 0.35 : 0), 5, 0.6);
    fxChips(grp.position.x, 0.2, grp.position.z, 12, 1.2, [0.42, 0.3, 0.18]);
  }

  function fxChips(x, y, z, n, force, rgb) {
    var c = new THREE.Color(rgb[0], rgb[1], rgb[2]);
    fxShatter(x, y, z, n, force, std(c.getHex(), { roughness: 0.9, transparent: true, flatShading: true }));
  }

  /* Croissant de lame face à la caméra. */
  function fxArc(x, y, z, color, tilt) {
    var grp = new THREE.Group(), seg = 24, all = [];
    grp.position.set(x, y, z); grp.quaternion.copy(camera.quaternion); grp.rotateZ(tilt - 0.4);
    [[0.11, color, 0.8], [0.045, 0xffffff, 1]].forEach(function (q, j) {
      var pos = [], idx = [];
      for (var k = 0; k <= seg; k++) {
        var u = k / seg, a = -1.25 + u * 2.5, w = q[0] * Math.pow(Math.sin(u * Math.PI), 0.7);
        pos.push(Math.sin(a) * (0.56 + w), Math.cos(a) * (0.56 + w) - 0.4, 0, Math.sin(a) * (0.56 - w), Math.cos(a) * (0.56 - w) - 0.4, 0);
        if (k < seg) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
      }
      var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
      var s = new THREE.Mesh(g, fxMat(q[1], q[2], false)); s.material.depthTest = false; s.renderOrder = 20 + j; grp.add(s); all.push({ s: s, n: idx.length, o: q[2] });
    });
    addEffect(grp, 0.32, 0, function (e, u) {
      all.forEach(function (a) { a.s.geometry.setDrawRange(0, Math.floor(easeOutCubic(clamp01(u / 0.4)) * a.n / 6) * 6); a.s.material.opacity = a.o * (1 - clamp01((u - 0.4) / 0.6)); });
    });
  }

  /* Gouttes qui retombent, bulles qui montent. */
  function fxVenom(x, y, z, n, spread, dur) {
    if (effects.length > 60) return;
    var l = [];
    for (var i = 0; i < n; i++) {
      var an = Math.random() * 6.28, up = i % 3 === 0, s = soft(i % 2 ? 0x35ff70 : 0xb6ff5a, true, 0.1), r = spread * Math.random();
      s.position.set(x + Math.cos(an) * r * 0.5, y + (Math.random() - 0.5) * spread * 0.5, z + Math.sin(an) * r * 0.5);
      l.push({ s: s, vx: Math.cos(an) * r, vz: Math.sin(an) * r, vy: up ? 0.35 : 0.5 + Math.random() * 0.9, g: up ? -0.1 : 3.4, k: 0.07 + Math.random() * 0.08 });
    }
    spriteCloud(l, dur, function (p, u, dt) {
      p.vy -= p.g * dt; p.s.position.x += p.vx * dt; p.s.position.z += p.vz * dt; p.s.position.y = Math.max(0.12, p.s.position.y + p.vy * dt);
      p.s.scale.set(p.k * (1 - u * 0.4), p.k * (p.g > 0 ? 1.7 : 1) * (1 - u * 0.4), 1); p.s.material.opacity = 0.95 * (1 - u * u);
    });
  }

  /* Projectile lumineux et sa traîne. o : { color, size, dur, arc, solid, n } */
  function fxBolt(from, to, o, onHit) {
    var grp = new THREE.Group(), dur = o.dur || Math.max(0.12, from.distanceTo(to) / 9), hit = false, trail = [], balls = [], T = 12, n = o.n || 1;
    for (var k = 0; k < n; k++) {
      var b = new THREE.Mesh(new THREE.SphereGeometry(o.size, 14, 10), o.solid ? goldMat() : fxMat(0xffffff, 1, false)), h = soft(o.color, true, o.size * 6);
      h.material.opacity = 0.85; b.add(h); h.scale.setScalar(o.size * 6); grp.add(b); balls.push(b);
    }
    for (var i = 0; i < T; i++) { var s = soft(o.color, true, 0.1); grp.add(s); trail.push(s); }
    function at(u, v, j) {
      v.lerpVectors(from, to, u); v.y += Math.sin(u * Math.PI) * (o.arc || 0);
      if (n > 1) { var a = u * 9 + j * 6.28 / n, r = 0.16 * Math.sin(Math.min(1, u * 1.1) * Math.PI) + 0.02; v.x += Math.cos(a) * r; v.y += Math.sin(a) * r; v.z += Math.sin(a) * r * 0.5; }
      return v;
    }
    addEffect(grp, dur + 0.22, 0, function (e, u) {
      var t = u * (dur + 0.22) / dur, q = Math.min(1, t);
      balls.forEach(function (b, j) { at(q, b.position, j); b.visible = t < 1; b.rotation.y += 0.3; });
      trail.forEach(function (s, i) { var w = t - (Math.floor(i / n) + 1) * 0.055 * n; s.visible = w > 0 && w < 1; if (!s.visible) return; at(w, s.position, i % n); var k = 1 - i / T; s.scale.setScalar(o.size * 5 * k); s.material.opacity = 0.7 * k * (t > 1 ? 1 - (t - 1) * dur / 0.22 : 1); });
      if (t >= 1 && !hit) { hit = true; if (onHit) onHit(); }
    }, function () { if (!hit && onHit) onHit(); });
  }
  function goldMat() { return new THREE.MeshStandardMaterial({ color: lin(0xffc23a), emissive: lin(0xff9a10), emissiveIntensity: 0.55, roughness: 0.22, metalness: 0.1 }); }

  /* Tir : flamme au canon, trait fulgurant, puis impact. */
  function fxGun(m, x, y, z, power, onHit) {
    var a = heroPos(m, "rifle", [0, 0.012, 0.27]), b = new THREE.Vector3(x, y, z), grp = new THREE.Group(), d = a.distanceTo(b), hit = false;
    var f = soft(0xffb050, true, 0.5 * power), w = soft(0xffffff, true, 0.22 * power), t = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5), fxMat(0xffe2a0, 1, true));
    f.position.copy(a); w.position.copy(a); t.position.copy(a); t.lookAt(b); grp.add(f, w, t);
    var smoke = []; for (var i = 0; i < 5; i++) { var s = soft(0xc8c4bc, false, 0.1); s.position.copy(a); grp.add(s); smoke.push(s); }
    addEffect(grp, 0.6, 0, function (e, u) {
      var q = u * 0.6, k = clamp01(q / 0.09), fade = 1 - clamp01((q - 0.05) / 0.2);
      f.material.opacity = fade; f.scale.setScalar(0.55 * power * (0.6 + 0.6 * k)); w.material.opacity = fade; t.material.opacity = fade; t.scale.set(0.022 * power * fade + 0.001, 0.022 * power * fade + 0.001, d * k + 0.01);
      smoke.forEach(function (s, i) { s.position.lerpVectors(a, b, 0.02 + u * 0.05 * (i + 1) / d * 2); s.position.y = a.y + u * 0.3 * (0.5 + i * 0.2); s.scale.setScalar(0.12 + u * 0.3); s.material.opacity = 0.32 * (1 - u); });
      if (k >= 1 && !hit) { hit = true; onHit(); }
    }, function () { if (!hit) onHit(); });
  }
  function fxLaser(m, x, y, z, dur) {
    var b = new THREE.Vector3(x, y, z), grp = new THREE.Group(), t = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5), fxMat(0xff3020, 0.8, true)), p = soft(0xff3020, true, 0.16);
    p.position.copy(b); grp.add(t, p);
    addEffect(grp, dur, 0, function (e, u) {
      var a = heroPos(m, "rifle", [0, 0.045, 0.1]), k = clamp01(u / 0.25), w = 0.009 * (0.7 + 0.3 * Math.sin(u * 60));
      t.position.copy(a); t.lookAt(b); t.scale.set(w, w, a.distanceTo(b) * k + 0.01); t.material.opacity = 0.75; p.material.opacity = k; p.scale.setScalar(0.12 + 0.05 * Math.sin(u * 40));
    });
  }
  function fxShell(m) {
    var s = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.06, 8), goldMat()), v = new THREE.Vector3(Math.cos(m.yaw) * -0.9, 1.5, Math.sin(m.yaw) * 0.9), g = new THREE.Group();
    s.position.copy(heroPos(m, "rifle", [0, 0.02, 0])); g.add(s);
    addEffect(g, 1, 0, function (e, u, dt) { v.y -= 6 * dt; s.position.addScaledVector(v, dt); if (s.position.y < 0.13) { s.position.y = 0.13; v.y *= -0.4; v.x *= 0.5; v.z *= 0.5; } s.rotation.x += 14 * dt * (1 - u); s.rotation.z += 9 * dt * (1 - u); s.material.transparent = true; s.material.opacity = 1 - clamp01((u - 0.8) / 0.2); });
  }
  function fxCharge(m, bone, off, color, dur) {
    var a = soft(color, true, 0.1), b = soft(0xffffff, true, 0.1), g = new THREE.Group(); g.add(a, b);
    addEffect(g, dur, 0, function (e, u) { var p = heroPos(m, bone, off); a.position.copy(p); b.position.copy(p); a.scale.setScalar(0.15 + 0.5 * u); b.scale.setScalar(0.05 + 0.18 * u); a.material.opacity = u; b.material.opacity = u; });
  }

  /* Portail : trois anneaux qui tournent dans une colonne de lumière. */
  function fxPortal(x, z, dur) {
    var g = new THREE.Group(), rings = [], c = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 2.1, 28, 1, true), fxMat(0x8a3dff, 0, true)), d = new THREE.Mesh(new THREE.CircleGeometry(0.52, 28).rotateX(-Math.PI / 2), fxMat(0x3a0a7a, 0, false));
    c.position.y = 1.15; d.position.y = 0.125; g.add(c, d); g.position.set(x, 0, z);
    for (var i = 0; i < 3; i++) { var r = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.022, 8, 40, 4.9), fxMat(i % 2 ? 0xe4c8ff : 0xa55cff, 0, true)); r.rotation.x = -Math.PI / 2; g.add(r); rings.push(r); }
    addEffect(g, dur, 0, function (e, u) {
      var k = Math.sin(Math.min(1, u * 1.02) * Math.PI), o = Math.pow(k, 0.5);
      c.material.opacity = 0.34 * o; d.material.opacity = 0.75 * o; c.scale.set(0.6 + 0.4 * o, 1, 0.6 + 0.4 * o); d.scale.setScalar(o + 0.01);
      rings.forEach(function (r, i) { r.rotation.z = u * (9 + i * 3) * (i % 2 ? -1 : 1); r.position.y = 0.15 + ((u * 1.5 + i / 3) % 1) * 1.9; r.scale.setScalar(0.65 + 0.4 * o); r.material.opacity = 0.9 * o; });
    });
  }
  /* Les deux pions changent de case d'un coup ; l'état du jeu l'a déjà décidé. */
  function fxSwap(m, a) {
    var t = a.target, px = a.px, pz = a.pz;
    if (m.carry) { m.carry.x = a.x; m.carry.z = a.z; m.g.position.set(a.x, 0, a.z); }
    if (t && t.carry) { t.carry.x = px; t.carry.z = pz; t.g.position.set(px, 0, pz); }
    [[px, pz], [a.x, a.z]].forEach(function (p) { fxRingPulse(p[0], 0.9, p[1], 0xe4c8ff, 1.3, 0.35, 0.05); fxParticles(p[0], 0.9, p[1], 0xa55cff, 18, 1.0, 1.4, 0.5, 0.045); });
    a.px = a.x; a.pz = a.z; a.x = px; a.z = pz; a.dx = -a.dx; a.dz = -a.dz;
    m.yaw = Math.atan2(a.dx, a.dz); m.body.rotation.y = m.yaw;
  }

  /* Étincelles qui montent en scintillant. */
  /* ---- vie donnée (MOM'S) ---- */

  /* Cœur taillé à facettes : une boule pincée, creusée en haut, pointue en bas. */
  function heartMesh(r, mat, detail) {
    var g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
    for (var i = 0; i < p.count; i++) { var x = p.getX(i), y = p.getY(i); p.setXYZ(i, x * 1.06, y * 0.9 + Math.abs(x) * 0.82 - 0.24, p.getZ(i) * (0.64 + 0.14 * y)); }
    g.scale(r, r, r); g.computeVertexNormals();
    return new THREE.Mesh(g, mat);
  }
  function heartMat(color, force) { return std(color, { emissive: color, emissiveIntensity: force, roughness: 0.42, metalness: 0, transparent: true }); }
  /* lueur posée derrière un point, vue de la caméra : elle se voit même sur un ciel clair */
  function behind(s, P, d) { s.position.copy(P).sub(camera.position).normalize().multiplyScalar(d).add(P); }
  /* deux coups rapprochés, comme un vrai battement */
  function pulse(t) { var p = t % 0.5; return Math.exp(-Math.pow((p - 0.07) / 0.045, 2)) + 0.6 * Math.exp(-Math.pow((p - 0.22) / 0.05, 2)); }
  function lifeAt(L, q, v) { v.lerpVectors(L.from, L.to, q); v.y += Math.sin(q * Math.PI) * L.h; return v; }

  /* Le cœur suit les deux mains (glow : lueur, open : il se montre), puis s'envole. */
  function fxHeart(m, color, gold) {
    var grp = new THREE.Group(), mat = heartMat(0xe0120f, 0.7), core = heartMesh(0.082, mat, 2), halo = soft(color, false, 1), hot = soft(gold, true, 1), lamp = null, t = 0, open = 0, glow = 0, P = heroPos(m, "chest", [0, 0, 0.1]);
    var o = { m: m, glow: 0, open: 0, path: null, fly: function (L, dur, hit) { o.path = L; o.dur = dur; o.hit = hit; o.t = 0; } };
    grp.add(halo, core, hot);
    lamp = borrowLamp(P, 0xff8a4e, 3.2);
    addEffect(grp, 9, 0, function (e, u, dt) {
      t += dt; glow += (o.glow - glow) * Math.min(1, dt * 9); open += (o.open - open) * Math.min(1, dt * 11);
      var b = pulse(t);
      if (o.path) {
        o.t += dt; var q = clamp01(o.t / o.dur); lifeAt(o.path, easeInOutSine(q), P);
        if (q >= 1) { e.t = e.dur; if (o.hit) o.hit(); }
      } else {
        if (!m.actor || m.dying || t > 6) { e.t = e.dur; return; }
        P.copy(heroPos(m, "handL", [0.045, 0, 0])).add(heroPos(m, "handR", [-0.045, 0, 0])).multiplyScalar(0.5); P.y += 0.115 * open;
      }
      core.visible = open > 0.03; core.position.copy(P); core.scale.setScalar(Math.max(0.01, open * (1 + 0.24 * b))); core.rotation.y = m.body.rotation.y + Math.sin(t * 2.2) * 0.35; mat.emissiveIntensity = 0.65 + 0.3 * b;
      behind(halo, P, 0.12); halo.scale.setScalar((0.4 + 0.36 * glow) * (1 + 0.26 * b)); halo.material.opacity = Math.min(0.7, glow * (0.44 + 0.24 * b));
      behind(hot, P, 0.1); hot.scale.setScalar(0.34 + 0.14 * b); hot.material.opacity = Math.min(0.7, glow * (0.3 + 0.3 * b));
      if (lamp) { lamp.position.copy(P); lamp.position.y += 0.05; lamp.intensity = glow * (1.5 + 1.9 * b); }
    }, function () { returnLamp(lamp); });
    return o;
  }

  /* Fil de vie : deux brins qui s'enroulent derrière le cœur, restent tendus le temps
     de deux battements, puis sont bus par l'allié. */
  function fxLife(L, dur, hold, color, gold) {
    var grp = new THREE.Group(), out = 0.34, all = dur + hold + out, l = [], orbs = [], D = new THREE.Vector3().subVectors(L.to, L.from).normalize(), S = new THREE.Vector3(-D.z, 0, D.x), v = new THREE.Vector3();
    /* chaque brin : une âme claire et nette, une gaine de couleur autour */
    [[0xff2a1a, 0.036, 0.5, 0xffd2bd, 0.012], [0xff9a1e, 0.026, 0.45, 0xfff2cf, 0.009]].forEach(function (c, j) {
      var pts = [];
      for (var i = 0; i <= 34; i++) {
        var q = i / 34, r = 0.012 + 0.085 * Math.pow(Math.sin(q * Math.PI), 0.7), a = q * 10.5 + j * Math.PI;
        lifeAt(L, q, v); pts.push(new THREE.Vector3(v.x + S.x * Math.cos(a) * r, v.y + Math.sin(a) * r, v.z + S.z * Math.cos(a) * r));
      }
      var line = new THREE.CatmullRomCurve3(pts);
      [[c[0], c[1], c[2]], [c[3], c[4], 1]].forEach(function (k, n) {
        var g = new THREE.TubeGeometry(line, 84, k[1], 6), me = new THREE.Mesh(g, fxMat(k[0], k[2], false));
        me.material.depthWrite = !!n; me.renderOrder = n;      // l'âme écrit sa profondeur : la mise au point la garde nette
        grp.add(me); l.push({ me: me, n: g.index.count, o: k[2] });
      });
    });
    for (var i = 0; i < 9; i++) { var s = soft(i % 3 ? color : gold, true, i % 3 ? 0.2 : 0.3); grp.add(s); orbs.push(s); }
    addEffect(grp, all, 0, function (e, u) {
      var t = u * all, head = easeInOutSine(clamp01(t / dur)), tail = easeInOutSine(clamp01((t - dur - hold) / out)), b = pulse(t);
      l.forEach(function (q) { var a = Math.floor(q.n * tail / 36) * 36; q.me.geometry.setDrawRange(a, Math.max(0, Math.floor(q.n * head / 36) * 36 - a)); q.me.material.opacity = q.o * (0.75 + 0.25 * b); });
      orbs.forEach(function (s, i) { var q = (t * 1.9 + i / orbs.length) % 1; lifeAt(L, q, s.position); s.material.opacity = q < head && q > tail ? 0.85 * Math.sin(q * Math.PI) + 0.1 : 0; });
    });
  }

  /* La vie arrive : halo chaud derrière l'allié, ondes au sol, petits cœurs qui montent en spirale. */
  function fxGift(x, z, h, color, gold) {
    var grp = new THREE.Group(), l = [], mats = [heartMat(0xe8160f, 0.8), heartMat(0xffa21f, 0.6)], C = new THREE.Vector3(x, h * 0.58, z), lamp = borrowLamp(new THREE.Vector3(x, h * 0.8, z), 0xff9a5a, 3.6), i;
    var glow = [soft(0xff4f2a, false, 1), soft(0xffb84a, false, 1)]; grp.add(glow[0], glow[1]);
    for (i = 0; i < 13; i++) { var c = heartMesh(i % 3 ? 0.05 : 0.078, mats[i % 4 === 3 ? 1 : 0], 1); grp.add(c); l.push({ s: c, a: i * 2.4, d: (i % 6) * 0.075, r: 0.4 + (i % 3) * 0.1, v: 0.8 + (i % 4) * 0.14 }); }
    addEffect(grp, 1.55, 0, function (e, u) {
      var t = u * 1.55, k = Math.min(1, t / 0.12) * (1 - easeInCubic(u)), b = pulse(t), w = 1 + 0.12 * b;
      glow.forEach(function (s, j) { behind(s, C, 0.55 - j * 0.1); s.scale.set((j ? 1.5 : 2.5) * w, h * (j ? 1.5 : 2) * w, 1); s.material.opacity = (j ? 0.75 : 0.8) * k; });
      if (lamp) lamp.intensity = 2.6 * k * (0.75 + 0.5 * b);
      l.forEach(function (p) {
        var q = clamp01((t - p.d) / 1.05), a = p.a + q * 3.6;
        p.s.visible = q > 0 && q < 1; p.s.position.set(x + Math.cos(a) * p.r, 0.2 + q * h * p.v * 1.1, z + Math.sin(a) * p.r);
        p.s.scale.setScalar(Math.max(0.01, Math.sin(Math.min(1, q * 1.6) * Math.PI * 0.5) * (1 - easeInCubic(q)))); p.s.rotation.y = a * 1.4;
      });
    }, function () { returnLamp(lamp); });
    [0, 0.14, 0.62].forEach(function (d, i) { fxRingPulse(x, 0.14, z, i === 1 ? gold : color, 1.5 - i * 0.15, 0.7, 0.045, d); });
  }

  function fxMagic(x, y, z, n, spread, color) {
    if (effects.length > 60) return;
    var l = [];
    for (var i = 0; i < n; i++) {
      var an = Math.random() * 6.28, r = spread * Math.sqrt(Math.random()), s = soft(i % 4 ? color : 0xffffff, true, 0.1);
      s.position.set(x + Math.cos(an) * r, y + (Math.random() - 0.5) * spread, z + Math.sin(an) * r);
      l.push({ s: s, v: 0.3 + Math.random() * 0.7, a: an, k: 0.07 + Math.random() * 0.1, p: Math.random() * 6 });
    }
    spriteCloud(l, 0.9, function (p, u, dt) {
      p.a += dt * 3; p.s.position.y += p.v * dt; p.s.position.x += Math.cos(p.a) * dt * 0.25; p.s.position.z += Math.sin(p.a) * dt * 0.25;
      p.s.scale.setScalar(p.k * (0.65 + 0.35 * Math.sin(u * 26 + p.p)) * (1 - u * 0.5)); p.s.material.opacity = 1 - u * u;
    });
  }
  /* Naissance d'une case (CALIX) : carré de lumière, colonne, gerbe. */
  function fxBirth(x, z) {
    var g = new THREE.Group(), c = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1, 0.9).translate(0, 0.5, 0), fxMat(0xb44dff, 0.5, true)), q = [];
    g.position.set(x, 0.12, z); g.add(c);
    for (var i = 0; i < 2; i++) { var r = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.66, 4).rotateX(-Math.PI / 2), fxMat(i ? 0xffd86a : 0xd9a0ff, 1, true)); g.add(r); q.push(r); }
    addEffect(g, 0.95, 0, function (e, u) {
      c.scale.set(1 - 0.3 * u, 0.1 + 2.2 * easeOutCubic(u), 1 - 0.3 * u); c.material.opacity = 0.5 * (1 - u);
      q.forEach(function (r, i) { r.rotation.y = Math.PI / 4 + (i ? -1 : 1) * (1 - easeOutCubic(u)) * 3; r.position.y = 0.03 + i * 0.4 * u; r.scale.setScalar(1 + (i ? 0.35 : 0) * u); r.material.opacity = 1 - u * u; });
    });
    fxMagic(x, 0.4, z, 16, 0.5, 0xffd86a);
  }

  /* ---- le dé de SE7EN ---- */
  var DICE = {};
  function dieMesh(r, size) {
    var k = r >= 7 ? 7 : r;
    if (!DICE[k]) {
      var c = document.createElement("canvas"), x = c.getContext("2d"), P = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
      c.width = 768; c.height = 128;
      for (var i = 0; i < 6; i++) {
        /* la face du résultat est la quatrième (dessus) et la cinquième (devant) */
        var n = k === 7 ? 7 : [k % 6 + 1, 7 - (k % 6 + 1), k, 7 - k, k, 7 - k][i];
        x.fillStyle = k === 7 ? "#ffb21e" : "#fbf6ea"; x.fillRect(i * 128, 0, 128, 128);
        x.strokeStyle = k === 7 ? "#b35a00" : "#cdbf9f"; x.lineWidth = 8; x.strokeRect(i * 128 + 4, 4, 120, 120);
        x.fillStyle = k === 7 ? "#7a2c00" : n < 3 ? "#e0332a" : n < 5 ? "#1f9d48" : "#1f6fe0";
        if (n === 7) { x.font = "900 96px system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("7", i * 128 + 64, 68); }
        else P[n].forEach(function (p) { x.beginPath(); x.arc(i * 128 + 32 + (p % 3) * 32, 32 + Math.floor(p / 3) * 32, 12, 0, 6.3); x.fill(); });
      }
      DICE[k] = new THREE.CanvasTexture(c); DICE[k].encoding = THREE.sRGBEncoding; DICE[k].userData = { shared: true };
    }
    var g = new THREE.BoxGeometry(size, size, size), uv = g.attributes.uv;
    for (var f = 0; f < 6; f++) for (var j = 0; j < 4; j++) uv.setX(f * 4 + j, (f + uv.getX(f * 4 + j)) / 6);
    return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: DICE[k], roughness: 0.35, emissive: 0xffffff, emissiveMap: DICE[k], emissiveIntensity: 0.35, transparent: true }));
  }
  /* Lancé de la main, il tourne au-dessus de sa tête et s'arrête face à la caméra sur le résultat. */
  function fxDie(m, r) {
    var g = new THREE.Group(), d = dieMesh(r, 0.17), A = new THREE.Vector3(), B = new THREE.Vector3(), q = new THREE.Quaternion(), e0 = new THREE.Euler(), T = 2.25;
    g.add(d); m.rolling = true;
    addEffect(g, T, 0, function (e, u) {
      var t = u * T, k = easeOutCubic(clamp01(t / 0.12));
      A.copy(heroPos(m, "handR", [-0.05, 0.05, 0.02])); B.copy(heroPos(m, "head", [0, 0, 0])); B.y = m.g.position.y + m.actor.def.height + 0.42;
      if (t < 0.28) { d.position.copy(A); d.rotation.set(0.3, 0.5, 0); }
      else {
        var w = clamp01((t - 0.28) / 0.98);
        d.position.lerpVectors(A, B, easeOutCubic(clamp01(w * 1.5))); d.position.y += Math.sin(w * Math.PI) * 0.5 + (w >= 1 ? Math.max(0, Math.sin((t - 1.26) * 9)) * 0.08 * (1 - clamp01((t - 1.26) / 0.5)) : 0);
        q.setFromEuler(e0.set((1 - w) * 19, (1 - w) * 23, (1 - w) * 11)); d.quaternion.copy(camera.quaternion).multiply(q);
        k = w >= 1 ? 1.25 + 0.5 * Math.exp(-(t - 1.26) * 7) : 1;
      }
      d.scale.setScalar(k * (1 - easeInCubic(clamp01((t - T + 0.25) / 0.25))) + 0.001);
    }, function () { m.rolling = false; });
  }
  /* Dé géant qui s'abat sur la cible. */
  function fxDieDrop(x, z, r, size, delay, color) {
    var g = new THREE.Group(), d = dieMesh(r, size), T = delay + 0.85, y0 = 0.1 + size / 2;
    g.add(d);
    addEffect(g, T, 0, function (e, u) {
      var t = u * T, f = clamp01(t / delay), a = Math.max(0, t - delay), b = Math.abs(Math.sin(Math.min(1, a / 0.55) * Math.PI)) * 0.32 * (a < 0.55 ? 1 : 0);
      d.position.set(x + a * 0.25, f < 1 ? y0 + 5 * (1 - f * f) : y0 + b, z + a * 0.18); d.rotation.set((1 - f) * 5 + a * 1.2, (1 - f) * 4 + 0.4, 0);
      d.material.opacity = 1 - clamp01((a - 0.5) / 0.35); d.scale.setScalar(f < 1 ? 1 : 1 + 0.12 * Math.exp(-a * 10));
    });
    fxRingPulse(x, 0.14, z, color, size * 1.4, delay, 0.03);
  }
  /* Visage : défile pendant le jet, garde la couleur du résultat tant que le tirage reste à jouer. */
  function syncFace(m, id, now) {
    var U = m.actor && m.actor.u.uFace, F = m.face, pa = typeof pendingAbility !== "undefined" ? pendingAbility : null;
    if (!U) return;
    if (!F) { U.value = state.winner && state.winner === m.player && tokenById(id) ? 5 : 0; return; }
    if (now < F.spin) { U.value = 1 + Math.floor(now / 75) % 7; return; }
    U.value = F.r;
    if (m.act && m.act.roll || pa && pa.tokenId === id || m.dying) F.at = now;
    if (now - F.at > 900) m.face = null;
  }

  /* Poudreuse projetée, avec un sens si dx, dz sont donnés. */
  function fxPowder(x, y, z, n, force, dx, dz) {
    if (effects.length > 60) return;
    var l = [];
    for (var i = 0; i < n; i++) {
      var an = Math.random() * 6.28, v = force * (0.3 + Math.random() * 0.9), s = soft(i % 3 ? 0xffffff : 0xbfe4ff, false, 0.14);
      s.position.set(x + Math.cos(an) * 0.12, y, z + Math.sin(an) * 0.12);
      l.push({ s: s, vx: Math.cos(an) * v * 0.7 + (dx || 0) * v, vz: Math.sin(an) * v * 0.7 + (dz || 0) * v, vy: (0.5 + Math.random() * 1.2) * Math.min(1.6, force), k: 0.09 + Math.random() * 0.16 });
    }
    spriteCloud(l, 0.75, function (p, u, dt) {
      p.vy -= 3.4 * dt; p.s.position.x += p.vx * dt; p.s.position.z += p.vz * dt; p.s.position.y = Math.max(0.13, p.s.position.y + p.vy * dt);
      p.s.scale.setScalar(p.k * (1 + u * 0.9)); p.s.material.opacity = 0.85 * (1 - u * u);
    });
  }
  /* Étoiles qui tournent autour d'une tête sonnée. */
  function fxDaze(x, z) {
    var g = new THREE.Group(), l = [], geo = starShape(1);
    for (var i = 0; i < 5; i++) { var s = new THREE.Mesh(geo, fxMat(i % 2 ? 0xfff07a : 0x8fd3ff, 1, false)); g.add(s); l.push(s); }
    addEffect(g, 1.7, 0, function (e, u) { l.forEach(function (s, i) { var a = u * 11 + i * 1.257; s.position.set(x + Math.cos(a) * 0.36, 1.72 + 0.05 * Math.sin(a * 2), z + Math.sin(a) * 0.36); s.quaternion.copy(camera.quaternion); s.scale.setScalar(0.075 * Math.min(1, u * 8) * (1 - easeInCubic(u))); }); });
  }

  /* ---- billes d'or de BETTA ---- */
  function fxSpill(x, y, z, n) {
    var g = new THREE.Group(), l = [], mat = goldMat(), geo = new THREE.SphereGeometry(0.035, 10, 8); mat.transparent = true;
    for (var i = 0; i < n; i++) { var s = new THREE.Mesh(geo, mat), an = Math.random() * 6.28, v = 0.3 + Math.random() * 0.7; s.position.set(x, y, z); g.add(s); l.push({ s: s, vx: Math.cos(an) * v, vz: Math.sin(an) * v, vy: 0.6 + Math.random() }); }
    addEffect(g, 2.2, 0, function (e, u, dt) {
      l.forEach(function (p) { p.vy -= 6 * dt; p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt; if (p.s.position.y < 0.14) { p.s.position.y = 0.14; p.vy = Math.abs(p.vy) > 0.3 ? -p.vy * 0.5 : 0; p.vx *= 0.8; p.vz *= 0.8; } });
      mat.opacity = 1 - clamp01((u - 0.75) / 0.25);
    });
  }
  /* En orbite autour de sa main, ou autour du champion qu'elle a enchanté tant que dure l'effet. */
  function syncOrbs(m, t, dt, now) {
    var A = m.actor, o = A && A.def.orbs && !m.dying ? A.def.orbs(A.name, A.t, A.clips[A.name].dur) : null, blessed = !!t && !m.dying && (t.bettaRegen || 0) > 0;
    if (!m.orbs && !o && !blessed) return;
    if (!m.orbs) { m.orbs = { s: [] }; for (var i = 0; i < 7; i++) { var b = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 9), goldMat()); b.scale.setScalar(0.001); b.raycast = function () {}; b.k = 0; gTokens.add(b); m.orbs.s.push(b); } }
    var P = m.g.position, h = o ? heroPos(m, o[0], [o[0] === "handR" ? -0.05 : 0.05, 0, 0]) : null;
    m.orbs.s.forEach(function (b, i) {
      var hand = i < 5, on = hand ? !!o && i < o[2] : blessed && t.charId !== undefined, a;
      b.k = clamp01(b.k + (on ? dt / 0.18 : -dt / 0.14)); b.visible = b.k > 0;
      if (hand && o) { a = now * 0.001 * o[3] + i * 6.283 / o[2]; b.position.set(h.x + Math.cos(a) * o[1], h.y + 0.12 + 0.05 * Math.sin(a * 2 + i), h.z + Math.sin(a) * o[1]); }
      else if (!hand) { a = now * 0.0016 + i * Math.PI; b.position.set(P.x + Math.cos(a) * 0.46, 0.75 + 0.16 * Math.sin(now * 0.0021 + i * 2), P.z + Math.sin(a) * 0.46); }
      b.scale.setScalar(Math.max(0.001, b.k * (hand ? 1 : 0.85)));
    });
  }
  function dropOrbs(m) { if (m.orbs) { m.orbs.s.forEach(function (b) { gTokens.remove(b); b.geometry.dispose(); b.material.dispose(); }); m.orbs = null; } }

  function fxGroundSlam(x, z) {
    var grp = new THREE.Group();
    var crack = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3), new THREE.MeshBasicMaterial({ map: crackTex(), toneMapped: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    crack.rotation.x = -Math.PI / 2; crack.position.set(x, 0.135, z);
    grp.add(crack);
    addEffect(grp, 1.5, 0, function (e, u) {
      crack.scale.setScalar(0.45 + 0.55 * easeOutCubic(clamp01(u * 7)));
      crack.material.opacity = 1 - easeInCubic(u);
    });
    var rocks = new THREE.Group(), l = [], geo = new THREE.DodecahedronGeometry(0.07), mat = std(0x7f8ea3, { roughness: 0.9, metalness: 0 });
    for (var i = 0; i < 12; i++) {
      var r = new THREE.Mesh(geo, mat), an = i / 12 * 6.28 + Math.random() * 0.4;
      r.position.set(x, 0.15, z); r.scale.setScalar(0.5 + Math.random()); r.castShadow = true;
      rocks.add(r);
      l.push({ r: r, vx: Math.cos(an) * (0.8 + Math.random()), vz: Math.sin(an) * (0.8 + Math.random()), vy: 2.2 + Math.random() * 1.6, w: 4 + Math.random() * 8 });
    }
    addEffect(rocks, 1.1, 0, function (e, u, dt) {
      l.forEach(function (p) {
        p.vy -= 9 * dt; p.r.position.x += p.vx * dt; p.r.position.z += p.vz * dt; p.r.position.y += p.vy * dt;
        if (p.r.position.y < 0.13) { p.r.position.y = 0.13; p.vy *= -0.3; p.vx *= 0.5; p.vz *= 0.5; }
        p.r.rotation.x += p.w * dt; p.r.rotation.z += p.w * dt * 0.7;
        if (u > 0.75) p.r.scale.multiplyScalar(Math.max(0, 1 - dt * 7));
      });
    });
    fxRingPulse(x, 0.15, z, 0xff7a22, 1.9, 0.5, 0.06);
    fxRingPulse(x, 0.16, z, 0xffe0a0, 2.5, 0.65, 0.03, 0.06);
    fxParticles(x, 0.3, z, 0xffa040, 18, 1.2, 2.4, 0.7, 0.05);
    fxDust(x, z, 12, 1.1);
  }

  /* ---------------- cinématique de capacité ---------------- */

  /* Plans à deux (cine.duo : instants du deuxième et du troisième) : le visage de qui donne, les
     deux de profil, puis qui reçoit. s : côté filmé, y : caméra plus haute si les murs gênent. */
  var DUO_FOV = 42;
  function duoShots(H, a, s, y) {
    var ux = a.dx, uz = a.dz, D = a.dist, T = heightOf(a.target), wide = Math.tan(DUO_FOV * Math.PI / 360) * camera.aspect;
    function shot(cx, cz, an, R, h, ly) {
      var c = Math.cos(an) * R, q = Math.sin(an) * R * s;
      return { x: cx, y: ly, z: cz, px: cx + ux * c - uz * q, py: h + y, pz: cz + uz * c + ux * q };
    }
    return [
      shot(H.x, H.z, D > 1.9 ? 0.72 : D > 1.2 ? 0.92 : 1.2, Math.max(1.8, 0.56 / wide), 1.3, 1.12),
      shot((H.x + a.x) / 2, (H.z + a.z) / 2, 1.45, Math.max((Math.max(T, 1.65) + 0.2) / 0.6, (D / 2 + 0.62) / wide), 1.5, 0.92),
      shot(a.x, a.z, Math.PI - 1, Math.max(T * 1.62, 0.72 / wide), T * 0.92, T * 0.58)
    ];
  }

  /* Le côté le plus dégagé, à égalité celui où se trouve déjà la caméra. */
  function duoPlan(m, a, times) {
    var H = m.g.position, best = null, rc = new THREE.Raycaster(), C = new THREE.Vector3(), B = new THREE.Vector3(), now = Math.atan2(camera.position.x - H.x, camera.position.z - H.z);
    rc.camera = camera;
    [0, 0.7].forEach(function (y) {
      [1, -1].forEach(function (s) {
        var S = duoShots(H, a, s, y), turn = Math.atan2(S[0].px - H.x, S[0].pz - H.z) - now, bad = y + Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) * 0.12;
        [[0, H], [1, H], [1, a], [2, a]].forEach(function (q) {
          var P = S[q[0]]; C.set(P.px, P.py, P.pz); B.set(q[1].x, 0.95, q[1].z).sub(C);
          var far = B.length(), flat = Math.hypot(B.x, B.z) || 1, bx = B.x / flat, bz = B.z / flat;
          rc.set(C, B.normalize()); rc.far = far;
          if (board && rc.intersectObject(board.blockers, false).length) bad++;
          Object.keys(tokenMeshes).forEach(function (k) {
            var t = tokenMeshes[k]; if (t === m || t === a.target) return;
            var x = t.g.position.x - C.x, z = t.g.position.z - C.z, al = x * bx + z * bz;
            if (al > -0.4 && al < flat - 0.3 && Math.abs(x * bz - z * bx) < 0.5) bad += 1.2;
          });
        });
        if (!best || bad < best.bad) best = { bad: bad, s: s, y: y, t: times, a: a };
      });
    });
    return best;
  }

  function duoStep(H, t) {
    var D = cine.duo, Q = duoShots(H, D.a, D.s, D.y), e1 = easeInOutSine(clamp01((t - D.t[0]) / 0.5)), e2 = easeInOutSine(clamp01((t - D.t[1]) / 0.55)), o = {};
    function blend(a, b, c) { var v = a + (b - a) * e1; return v + (c - v) * e2; }
    ["x", "y", "z", "px", "py", "pz"].forEach(function (k) { o[k] = blend(Q[0][k], Q[1][k], Q[2][k]); });
    /* on s'approche doucement pendant chaque plan */
    var near = blend(1.12 - 0.16 * clamp01(t / D.t[0]), 1, 1.08 - 0.14 * clamp01((t - D.t[1]) / 1.2));
    return { P: { x: o.x, z: o.z }, ly: o.y, y: o.y + (o.py - o.y) * near, R: Math.hypot(o.px - o.x, o.pz - o.z) * near, an: Math.atan2(o.px - o.x, o.pz - o.z) };
  }

  function startCine(m, a, o, dur) {
    if (calmMotion || !opts.cine) return;
    var P = m.g.position, best = null;
    var from = new THREE.Vector3(P.x, 0.95, P.z), dir = new THREE.Vector3(), rc = new THREE.Raycaster();
    rc.camera = camera;   // requis par les étiquettes (sprites)
    /* premier angle de face, à gauche puis à droite, sans mur ni pion devant */
    [0.5, -0.5, 0.85, -0.85, 0.15, 1.25, -1.25, 1.7, -1.7].some(function (o) {
      var an = m.yaw + o;
      dir.set(Math.sin(an), 0, Math.cos(an));
      rc.set(from, dir); rc.far = 2.9;
      var blocked = (board ? rc.intersectObject(board.blockers, false).length > 0 : false);
      Object.keys(tokenMeshes).forEach(function (k) {
        var t = tokenMeshes[k]; if (t === m) return;
        var tx = t.g.position.x - P.x, tz = t.g.position.z - P.z, al = tx * dir.x + tz * dir.z;
        if (al > 0 && al < 3.1 && Math.abs(tx * dir.z - tz * dir.x) < 0.6) blocked = true;
      });
      if (!blocked) best = { an: an, y: 0 };
      return !blocked;
    });
    /* tout est bouché : on passe par-dessus les murs */
    if (!best) best = { an: m.yaw + 0.5, y: 1.5 };
    /* plan large en hauteur, de côté : le lanceur et la cible emportée restent visibles */
    if (o.follow) {
      var F = o.follow.g.position, side = Math.atan2(F.x - P.x, F.z - P.z) + Math.PI / 2, now = Math.atan2(camera.position.x - P.x, camera.position.z - P.z);
      best = { an: Math.cos(side - now) < 0 ? side + Math.PI : side, y: 0 };
    }
    cine = { duo: o.duo && a.target && a.dist > 0.1 ? duoPlan(m, a, o.duo) : null, m: m, t: 0, dur: dur, at: o.at, pan: o.pan || 0, tx: a.x, tz: a.z, w: 0, tall: o.tall || 0, follow: o.follow || null, an: best.an, y: best.y, side: Math.sign(Math.sin(best.an - m.yaw)) || 1 };
    var box = el("b3d-cine"), nm = el("b3d-cine-name"), host = el("board3d");
    if (nm) nm.textContent = o.title;
    if (cine.duo) cine.fill = borrowLamp(m.g.position, 0xffe2c4, 5);
    if (box) { box.style.setProperty("--cine", o.color); box.classList.toggle("veil", !!cine.duo); box.classList.add("on"); }
    if (host) host.classList.add("cine");
    document.body.classList.add("b3d-cine-on");
  }

  function cineSkip() { if (cine && cine.t < cine.dur - 0.55) cine.t = cine.dur - 0.55; }

  function cineStep(dt) {
    shakeAmp = Math.max(0, shakeAmp - dt * 0.42);
    if (!cine) return;
    cine.t += dt;
    var t = cine.t, D = cine.dur;
    cine.w = t < 0.4 ? easeInOutSine(t / 0.4) : t > D - 0.55 ? 1 - easeInOutSine(clamp01((t - D + 0.55) / 0.55)) : 1;
    renderer.toneMappingExposure = 1.12 - (cine.duo ? 0.44 : 0.3) * cine.w;
    if (t > D - 0.6) {
      var box = el("b3d-cine"), host = el("board3d");
      if (box) box.classList.remove("on");
      if (host) host.classList.remove("cine");
      document.body.classList.remove("b3d-cine-on");
    }
    if (t >= D) { returnLamp(cine.fill); cine = null; renderer.toneMappingExposure = 1.12; if (focusPass) focusPass.release(); }
  }

  function applyCine() {
    var look = null;
    if (cine) {
      rig.setFov(camera.fov + ((cine.duo ? DUO_FOV : 45) - camera.fov) * cine.w);
      var H = cine.m.g.position, t = cine.t, roar = easeInOutSine(clamp01((t - cine.at) / 0.4));
      /* certaines capacités montrent ensuite la cible */
      var pan = cine.pan ? easeInOutSine(clamp01((t - cine.pan) / 0.3)) : 0;
      var P = { x: H.x + (cine.tx - H.x) * pan, z: H.z + (cine.tz - H.z) * pan };
      var R = 2.75 - 0.35 * clamp01(t / 1.4) + 0.35 * roar + 0.5 * pan + cine.tall, an = cine.an + cine.side * (0.12 - t * 0.09);
      var pos = new THREE.Vector3(P.x + Math.sin(an) * R, 1.05 - 0.5 * roar * (1 - pan) + cine.y + 0.75 * pan, P.z + Math.cos(an) * R);
      var ly = 0.9 + 0.08 * roar + cine.tall * 0.35;
      /* grand gabarit : caméra plus loin, donc au-dessus des murs */
      if (cine.tall) pos.y = 2.35 - 0.3 * roar;
      if (cine.follow) {
        var V = cine.follow.g.position, k = 0.5 + 0.3 * pan;
        P = { x: H.x + (V.x - H.x) * k, z: H.z + (V.z - H.z) * k };
        R = 4.9 + 0.45 * Math.hypot(V.x - H.x, V.z - H.z); ly = 1.5 + 0.5 * V.y; pos.y = 2.9 + 0.3 * V.y;
      }
      if (cine.duo) { var U = duoStep(H, t); P = U.P; R = U.R; an = U.an; ly = U.ly; pos.y = U.y; }
      cine.eye = P;
      look = rig.look.clone().lerp(new THREE.Vector3(P.x, ly, P.z), cine.w);
      /* on tourne autour du héros au lieu de le traverser */
      var a0 = Math.atan2(camera.position.x - P.x, camera.position.z - P.z), da = Math.atan2(Math.sin(an - a0), Math.cos(an - a0));
      var r0 = Math.hypot(camera.position.x - P.x, camera.position.z - P.z), rr = r0 + (R - r0) * cine.w, aa = a0 + da * cine.w;
      camera.position.set(P.x + Math.sin(aa) * rr, camera.position.y + (pos.y - camera.position.y) * cine.w, P.z + Math.cos(aa) * rr);
    }
    if (shakeAmp > 0) {
      var amp = shakeAmp * (rig.mode === "first" && !cine ? 0.25 : 1);
      camera.position.x += (Math.random() - 0.5) * amp;
      camera.position.y += (Math.random() - 0.5) * amp;
    }
    if (look) camera.lookAt(look);
    /* visages lisibles : une lumière douce vient du côté de la caméra */
    if (cine && cine.fill) { cine.fill.position.set(cine.eye.x, 1.1, cine.eye.z).lerp(camera.position, 0.6); cine.fill.position.y += 0.35; cine.fill.intensity = 1.6 * cine.w; }
  }


  /* ==================================================================
     Victoire : dernier coup au ralenti, vol vers le champion du match, puis
     toute l'équipe gagnante réunie sur le terrain. Les règles sont finies :
     l'équipe réunie est une mise en scène, elle ne touche pas à l'état.
     victory.js affiche les textes et reçoit chaque étape par o.on(étape).
     ================================================================== */
  var finale = null;

  /* o : { team, ids (le meilleur en premier), quick, on(étape), free() → zone libre en pixels } */
  function startFinale(o) {
    if (!visible() || !THREE) return false;
    endFinale();
    finale = {
      o: o, step: "blow", t: 0, at: performance.now(), crew: [], todo: o.ids.slice(), set: false, blur: 0, range: 3, shift: null,
      from: null, pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 45, spot: null, home: findStage()
    };
    rig.setMode("tactical");
    play.refresh(true);
    if (o.quick || calmMotion || !opts.cine) finaleRest(true);
    return true;
  }

  function finaleGo(step) {
    var F = finale;
    F.step = step; F.t = 0;
    F.from = { s: F.shift || { x: 0, y: 0 }, p: camera.position.clone(), l: F.aimed ? F.look.clone() : rig.look.clone(), f: camera.fov };
    if (F.o.on) F.o.on(step);
  }

  /* L'équipe se réunit sur une scène plus haute que les murs, au centre ou au plus
     près : seuls les objectifs et les rochers, qui dépasseraient, sont évités. */
  var STAGE = 1.08;
  function findStage() {
    var map = GAME.maps[state.mapName] || GAME.map, tall = [], best = null;
    if (!noReserveMode()) activeTeams3d().forEach(function (p) { var q = (state.objectivePos || {})[p]; if (q) tall.push(cellPos(q.x, q.y)); });
    (map.tiles || []).forEach(function (row, y) { row.forEach(function (v, x) { if (v === 1) tall.push(cellPos(x, y)); }); });
    for (var y = 1; y < cur.rows - 1; y++) for (var x = 1; x < cur.cols - 1; x++) for (var k = 0; k < 2; k++) {
      var yaw = k * Math.PI / 2, P = cellPos(x, y), cost = Math.hypot(P.x, P.z) * 0.3 + k * 0.4;
      tall.forEach(function (q) {
        var a = Math.abs(k ? q.z - P.z : q.x - P.x), b = k ? q.x - P.x : q.z - P.z;
        if (a < 3.2 && b > -2.1 && b < 5) cost += Math.abs(b) < 2.1 ? 8 : 3;
      });
      if (!best || cost < best.cost) best = { cost: cost, x: P.x, z: P.z, yaw: yaw };
    }
    return best || { x: 0, z: 0, yaw: 0 };
  }

  /* Côté d'où l'on voit la case sans mur ni champion devant, au plus près de la vue actuelle. */
  function clearSide(x, z) {
    var now = Math.atan2(camera.position.x - x, camera.position.z - z), rc = new THREE.Raycaster(), from = new THREE.Vector3(x, 0.8, z), best = now, low = 1e9;
    rc.camera = camera; rc.far = 3.4;
    [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7, 2.2, -2.2, 3.1].forEach(function (o, i) {
      var an = now + o, dx = Math.sin(an), dz = Math.cos(an), cost = i * 0.2;
      rc.set(from, new THREE.Vector3(dx * 0.93, 0.36, dz * 0.93));
      if (board && rc.intersectObject(board.blockers, false).length) cost += 2;
      Object.keys(tokenMeshes).forEach(function (id) {
        var g = tokenMeshes[id].g.position, tx = g.x - x, tz = g.z - z, al = tx * dx + tz * dz;
        if (al > 0.2 && al < 3.6 && Math.abs(tx * dz - tz * dx) < 0.75) cost += 4;
      });
      if (cost < low) { low = cost; best = an; }
    });
    return best;
  }

  /* Un membre de l'équipe : le meilleur devant, les autres en aile derrière lui. */
  function finaleMember(id) {
    var F = finale, S = F.home, i = F.crew.length, side = i % 2 ? 1 : -1, rank = Math.ceil(i / 2), g = makeBottle(id, F.o.team);
    var dx = side * rank * 0.98 - (F.o.ids.length % 2 ? 0 : 0.49), dz = i ? -0.25 - rank * 0.35 : 0.45, c = Math.cos(S.yaw), s = Math.sin(S.yaw);
    g.position.set(S.x + dx * c + dz * s, STAGE, S.z - dx * s + dz * c);
    var m = { g: g, body: g.userData.body || null, actor: g.userData.actor || null, charId: id, player: F.o.team, base: g.scale.x, pop: 0, phase: i * 1.3 };
    if (m.actor) { m.body.rotation.y = S.yaw; m.body.position.y = 0.1; m.actor.play("victory", { fade: 0 }); }
    else g.rotation.y = S.yaw;
    g.visible = false;
    world.add(g);
    F.crew.push(m);
  }

  /* La scène, sa lumière d'équipe ; deux lampes de la carte sont empruntées, le décor
     les reprend à la fin (leur nombre doit rester fixe). */
  function finaleStage() {
    var F = finale, S = F.home, tint = teamColor3d(F.o.team);
    while (F.todo.length) finaleMember(F.todo.shift());
    F.set = true;
    var n = Math.max(3, F.crew.length), wide = n * 0.52 + 0.75;
    F.stand = new THREE.Group();
    [[1, STAGE - 0.1, 0x16263d, 0], [1.05, 0.12, tint, STAGE - 0.24], [0.98, 0.1, 0x24395a, STAGE - 0.02], [1.13, 0.3, 0x0e1a2c, 0]].forEach(function (q) {
      var geo = new THREE.CylinderGeometry(q[0], q[0] * 1.02, q[1], 8, 1); geo.rotateY(Math.PI / 8);
      var d = new THREE.Mesh(geo, std(q[2], q[2] === tint ? { emissive: tint, emissiveIntensity: 0.55, roughness: 0.4, metalness: 0 } : { roughness: 0.7, metalness: 0.05 }));
      d.position.y = q[3] + q[1] / 2; d.castShadow = d.receiveShadow = true; F.stand.add(d);
    });
    F.stand.scale.set(wide, 1, 1.55); F.stand.position.set(S.x, 0, S.z); F.stand.rotation.y = S.yaw;
    world.add(F.stand);
    F.halo = new THREE.Mesh(new THREE.PlaneGeometry(wide * 1.9, 2.8), new THREE.MeshBasicMaterial({ map: softTex(), color: lin(tint), transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
    F.halo.rotation.set(-Math.PI / 2, 0, S.yaw);
    F.halo.position.set(S.x, STAGE + 0.09, S.z);
    world.add(F.halo);
    [[1.1, 2.1, 2.2, 0xffedcf, 2.4], [-1.6, 1.9, -1.8, tint, 3.2]].forEach(function (L, i) {
      var l = lamps[i], c = Math.cos(S.yaw), s = Math.sin(S.yaw);
      l.lent = null; l.color.copy(lin(L[3])); l.intensity = L[4]; l.distance = 8;
      l.position.set(S.x + L[0] * c + L[2] * s, STAGE + L[1], S.z - L[0] * s + L[2] * c);
    });
  }

  function finaleConfetti() {
    if (calmMotion || finale.rain) return;
    var n = 150, S = finale.home, mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), M = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.075, 0.12), mat, n), l = [];
    var col = [lin(teamColor3d(finale.o.team)), lin(0xffffff), lin(0xffd968)];
    for (var i = 0; i < n; i++) {
      l.push({ x: S.x + (Math.random() - 0.5) * 8, y: 2.6 + Math.random() * 4.5, z: S.z + (Math.random() - 0.5) * 6, v: 0.55 + Math.random() * 0.6, r: Math.random() * 6, w: 2 + Math.random() * 4 });
      M.setColorAt(i, col[i % 3]);
    }
    M.frustumCulled = false;
    world.add(M);
    finale.rain = { m: M, l: l, o: new THREE.Object3D() };
  }

  function finaleRest(cut) {
    var F = finale;
    if (F.o.ids.length && !F.set) finaleStage();
    F.crew.forEach(function (m) { m.on = true; if (cut) m.pop = 1; });
    if (F.set) finaleConfetti();
    finaleGo("rest");
    if (cut) F.from = null;
  }

  function finaleSkip() { if (finale && finale.step !== "rest") finaleRest(true); }

  function finaleStep(dt) {
    var F = finale, S = F.home;
    F.t += dt;
    if (F.step === "blow") {
      /* on laisse le dernier coup porter à l'écran */
      var ids = Object.keys(tokenMeshes), acting = !!cine, down = null;
      ids.forEach(function (id) {
        var m = tokenMeshes[id];
        if (m.dying) { if (m.player !== F.o.team && (!down || m.deathAt > down.deathAt)) down = m; }
        else if (waiting(m) || m.actor && attacking(m) || !tokenById(id)) acting = true;
      });
      if (F.todo.length && !acting) finaleMember(F.todo.shift());
      if (down) F.spot = { x: down.g.position.x, z: down.g.position.z };
      else if (!acting && F.t > 0.35 && !noReserveMode()) activeTeams3d().forEach(function (p) {
        var q = state.objectivePos && state.objectivePos[p];
        if (p !== F.o.team && q && state.objectives[p] <= 0) { F.spot = cellPos(q.x, q.y); F.boom = p; }
      });
      if (F.spot) {
        cineSkip();
        F.spot.an = clearSide(F.spot.x, F.spot.z);
        if (F.boom) { staticSig = ""; dirty = true; shakeAmp = 0.12; fxParticles(F.spot.x, 0.8, F.spot.z, 0xffc46a, 26, 1.6, 2.6, 0.9, 0.07); fxRingPulse(F.spot.x, 0.16, F.spot.z, 0xffe2a8, 2.6, 0.7, 0.06); fxStars(F.spot.x, 1, F.spot.z, 18, 1.8, 0.9); }
        finaleGo("fall");
      } else if (!acting && F.t > 1 || F.t > 7) { if (F.o.ids.length) finaleGo("fly"); else finaleRest(false); }
    } else if (F.step === "fall") {
      if (F.todo.length && F.t > 0.8) finaleMember(F.todo.shift());
      if (F.t > 2.1) { if (F.o.ids.length) finaleGo("fly"); else finaleRest(false); }
    } else if (F.step === "fly") {
      if (F.todo.length) finaleMember(F.todo.shift());
      if (!F.set && F.t > 0.75) { finaleStage(); F.crew[0].on = true; if (F.o.on) F.o.on("cut"); }
      if (F.t > 1.6) {
        finaleGo("hero");
        var B = F.crew[0].g.position;
        fxRingPulse(B.x, STAGE + 0.14, B.z, teamColor3d(F.o.team), 1.5, 0.7, 0.05); fxStars(B.x, STAGE + 0.9, B.z, 16, 1.5, 0.9);
      }
    } else if (F.step === "hero") {
      if (F.t > 3.4) { finaleGo(F.crew.length > 1 ? "team" : "rest"); finaleConfetti(); }
    } else if (F.step === "team") {
      F.crew.forEach(function (m, i) {
        if (!i || m.on || F.t < 0.35 + i * 0.22) return;
        m.on = true;
        fxRingPulse(m.g.position.x, STAGE + 0.14, m.g.position.z, teamColor3d(F.o.team), 0.9, 0.5, 0.04); fxStars(m.g.position.x, STAGE + 0.6, m.g.position.z, 7, 1, 0.7);
      });
      if (F.t > 3.2) finaleRest(false);
    }
    F.crew.forEach(function (m) {
      m.g.visible = F.set && !!m.on;
      if (!m.g.visible) return;
      m.pop = Math.min(1, m.pop + dt * 3.2);
      m.g.scale.setScalar(Math.max(0.01, m.base * easeOutBack(m.pop)));
      if (m.actor) { syncLod(m); m.actor.update(dt, 0); m.actor.glows.forEach(function (s) { s.visible = false; }); syncAxe(m, dt); }
      else if (m.body && !calmMotion) { var u = performance.now() / 420 + m.phase; m.body.position.y = 0.16 * Math.abs(Math.sin(u)); m.body.rotation.z = 0.07 * Math.sin(u); }
    });
    if (F.rain) {
      F.rain.l.forEach(function (p, i) {
        p.y -= p.v * dt; p.r += p.w * dt; if (p.y < 0.12) p.y = 6 + Math.random();
        var o = F.rain.o; o.position.set(p.x + Math.sin(p.r * 0.5) * 0.15, p.y, p.z); o.rotation.set(p.r, p.r * 0.7, 0); o.updateMatrix();
        F.rain.m.setMatrixAt(i, o.matrix);
      });
      F.rain.m.instanceMatrix.needsUpdate = true;
    }
  }

  /* Cadre large : l'équipe entière tient dans la zone laissée libre par le bilan. */
  function finaleWide(F, free) {
    var W = hostEl.clientWidth, H = hostEl.clientHeight, S = F.home, n = F.crew.length, tan = Math.tan(20 * Math.PI / 180);
    var A = free && F.o.free && F.o.free() || { x: W * 0.04, y: H * 0.32, w: W * 0.92, h: H * 0.55 };      // le titre est au-dessus
    var wide = n ? Math.max(2.4, n * 0.98 + 0.5) : cur.cols * 0.8, tall = n ? 2.5 : cur.rows * 0.7;
    var R = Math.max(wide * H / (2 * tan * A.w), tall * H / (2 * tan * A.h), 3), an = (n ? S.yaw : rig.tac.theta || 0) + 0.16 * Math.sin((performance.now() - F.at) / 5200);
    var up = n ? 0.16 : 0.85;
    F.pos.set((n ? S.x : 0) + Math.sin(an) * R * Math.cos(up), (n ? STAGE + 0.75 : 0) + R * Math.sin(up), (n ? S.z : 0) + Math.cos(an) * R * Math.cos(up));
    F.look.set(n ? S.x : 0, n ? STAGE + 0.75 : 0, n ? S.z : 0);
    F.fov = 40;
    return { x: W / 2 - (A.x + A.w / 2), y: H / 2 - (A.y + A.h / 2) };
  }

  function finaleCam(dt) {
    var F = finale, S = F.home, t = F.t, k = 1, shift = null, blur = 0, H, an, R;
    if (F.step === "blow") return;
    F.aimed = true;
    if (F.step === "fall") {
      an = F.spot.an + 0.12 * t; R = (F.boom ? 4.4 : 3.6) - 0.35 * t;
      F.pos.set(F.spot.x + Math.sin(an) * R, 2.15 - 0.3 * t, F.spot.z + Math.cos(an) * R);
      F.look.set(F.spot.x, 0.55, F.spot.z); F.fov = 42; k = easeInOutSine(clamp01(t / 0.45)); blur = 0.7 * k; F.range = R;
    } else if (F.step === "fly" || F.step === "hero") {
      H = Math.max(1.35, heightOf(F.crew[0] || { g: { userData: {} } }));
      var B = F.crew.length ? F.crew[0].g.position : S, h = F.step === "hero" ? t : 0;
      an = S.yaw + 0.55 - 0.24 * h; R = Math.max(1.75 * H, 1.9 / Math.min(1, camera.aspect * 0.95)) - 0.1 * h;
      F.pos.set(B.x + Math.sin(an) * R, STAGE + 0.42 + 0.1 * h, B.z + Math.cos(an) * R);
      F.look.set(B.x, STAGE + 0.62 * H, B.z); F.fov = 42;
      if (F.step === "fly") k = easeInOutSine(clamp01(t / 1.6));
      blur = F.set ? 0.9 * k : 0; F.range = R;
      /* le héros laisse la place à son nom : à droite, ou plus haut sur un écran vertical */
      shift = camera.aspect > 1 ? { x: -0.17 * hostEl.clientWidth, y: 0 } : { x: 0, y: 0.1 * hostEl.clientHeight };
    } else {
      shift = finaleWide(F, F.step === "rest");
      if (F.step === "team") { F.at = performance.now(); k = easeInOutSine(clamp01(t / 1.5)); blur = 0.9 * (1 - k); }
      else k = easeInOutSine(clamp01(t / 1.1));
    }
    F.blur = blur;
    if (F.from && k < 1) {
      camera.position.lerpVectors(F.from.p, F.pos, k);
      if (F.step === "fly") camera.position.y += Math.sin(Math.PI * k) * Math.min(4, 1 + F.from.p.distanceTo(F.pos) * 0.3);
      var L = F.from.l.clone().lerp(F.look, k);
      rig.setFov(F.from.f + (F.fov - F.from.f) * k);
      camera.lookAt(L);
    } else { camera.position.copy(F.pos); rig.setFov(F.fov); camera.lookAt(F.look); }
    if (F.step === "fall" && shakeAmp > 0 && !calmMotion) camera.position.y += (Math.random() - 0.5) * shakeAmp;
    /* l'image se décale pour laisser la place au bilan */
    if (shift) {
      var W = hostEl.clientWidth, V = hostEl.clientHeight, s0 = F.from ? F.from.s : shift, q = F.from ? k : 1;
      F.shift = { x: s0.x + (shift.x - s0.x) * q, y: s0.y + (shift.y - s0.y) * q };
      camera.setViewOffset(W, V, F.shift.x, F.shift.y, W, V);
    }
  }

  function endFinale() {
    if (!finale) return;
    var F = finale;
    finale = null;
    F.crew.forEach(function (m) { world.remove(m.g); disposeToken(m.g); });
    if (F.stand) { world.remove(F.stand); disposeToken(F.stand); }
    [F.halo, F.rain && F.rain.m].forEach(function (o) { if (o) { world.remove(o); o.geometry.dispose(); o.material.dispose(); if (o.dispose) o.dispose(); } });
    if (F.shift) camera.clearViewOffset();
    if (focusPass) focusPass.release();
    staticSig = ""; framed = false; dirty = true;      // le décor reprend ses lampes, la vue son cadrage
  }

  document.addEventListener("luxeria:anim", function (ev) {
    if (!visible()) return;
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

      syncIce(m, tokenById(id), dt);
      syncMirrors(m, tokenById(id), dt, now);
      syncGarden(m, tokenById(id), dt, now);
      syncLeash(m, id);
      syncArmor(m, tokenById(id), dt, now);
      syncAxe(m, dt);
      syncField(m, tokenById(id), dt, now);
      syncOrbs(m, tokenById(id), dt, now);
      syncFace(m, id, now);
      if (m.actor) { syncLod(m); animateHero(m, id, dt, now); return; }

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
          dropOrbs(tokenMeshes[id]); delete tokenMeshes[id];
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
        if (moved > 0.004) m.yaw = Math.atan2(m.moveDirX, m.moveDirZ);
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
        if (isMoving && moved > 0.0008) {
          var gy = m.g.rotation.y, c = Math.cos(gy), s = Math.sin(gy);
          var wdx = m.moveDirX || 0, wdz = m.moveDirZ || 1;
          var ld = { x: wdx * c + wdz * s, z: -wdx * s + wdz * c };
          pose = sampleWalk(m, cfg, m.walkPhase, ld);
        } else {
          pose = m.iced ? defPose() : sampleIdle(cfg.style, t, m.phase, cfg);
        }
      }

      /* secousse d'impact */
      if (m.hitFlash > 0) {
        m.hitFlash = Math.max(0, m.hitFlash - dt * 3.5);
        pose.px += Math.sin(now * 0.05) * 0.035 * m.hitFlash;
        pose.pz += Math.cos(now * 0.045) * 0.022 * m.hitFlash;
        pose.rz += Math.sin(now * 0.06) * 0.02 * m.hitFlash;
      }
      /* recul dans le sens du coup */
      if (m.knock) {
        m.knock.v = Math.max(0, m.knock.v - dt * 3.2);
        var ka = m.g.rotation.y, kc = Math.cos(ka), ks = Math.sin(ka), kv = Math.sin(m.knock.v * Math.PI) * m.knock.f;
        pose.px += (m.knock.x * kc - m.knock.z * ks) * kv;
        pose.pz += (m.knock.x * ks + m.knock.z * kc) * kv;
        if (!m.knock.v) m.knock = null;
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
      if (isMoving && moved > 0.0008 && cfg.style !== "float") {
        m.stepAcc = (m.stepAcc || 0) + moved;
        if (m.stepAcc > 0.8) {
          m.stepAcc = 0;
          if (effects.length < 26) {
            fxParticles(m.g.position.x, 0.08, m.g.position.z, cfg.color, 2, 0.16, 0.3, 0.32, 0.032);
          }
        }
      }
    });
    Object.keys(tokenMeshes).forEach(function (id) { applyCarry(tokenMeshes[id]); });
    syncRain(dt);
  }


  function frame(now) {
    requestAnimationFrame(frame);
    if (!visible()) return;

    var dt = Math.max(0, Math.min((now - lastFrame) / 1000, 0.25)) || 0.016;
    govern(now - lastFrame);
    lastFrame = now;
    var t = now / 1000;

    if (dirty || now - lastSync > 600) sync(false);

    animateDecor(t);
    if (hitStop > 0) hitStop -= dt;
    if (finale) finaleStep(dt);
    var slow = finale && finale.step === "fall" ? 0.3 : 1;
    /* sur un appareil lent, plusieurs petits pas par image : l'action garde sa
       vraie vitesse au lieu de passer au ralenti */
    for (var k = Math.ceil(dt / 0.05), h = dt / k; k > 0; k--) {
      animateTokens(hitStop > 0 ? h * 0.08 : h * slow, t);
      cineStep(h);
      applyCamera(h);
      updateEffects(h * slow);
    }
    play.tick(Math.min(dt, 0.1), t);
    placeTags();

    if (cine && focusPass && cine.w > 0.02 && STEPS[perf.step].blur) {
      var f = cine.duo && cine.eye || cine.m.g.position;
      focusPass.render(scene, camera, Math.max(1.2, Math.hypot(camera.position.x - f.x, camera.position.y - 0.9, camera.position.z - f.z)), cine.follow ? cine.w * 0.5 : cine.w);
    } else if (finale && finale.blur > 0.02 && focusPass && STEPS[perf.step].blur) focusPass.render(scene, camera, finale.range, finale.blur);
    else renderer.render(scene, camera);
    if (portraits.length) drawPortrait();
    stepLod();
    prepare();
  }

  /* ---------------- portraits de l'interface ---------------- */

  /* Un portrait par image au plus, pris sur le vrai modèle avec les lumières de
     la carte : aucune image à livrer, et l'interface ressemble au plateau. */
  var portraits = [], portraitDone = {};
  function portrait(id, team, cb) { portraits.push({ id: id, team: team, key: id + team, cb: cb }); }

  function drawPortrait() {
    var i = portraits.findIndex(function (p) { return !MODEL_MAP[p.id] || loadedModels[p.id] || failedModels[p.id]; });
    if (i < 0 || cine) return;
    var q = portraits.splice(i, 1)[0];
    if (portraitDone[q.key]) { q.cb(portraitDone[q.key]); return; }
    var N = 128, pr = renderer.getPixelRatio(), size = renderer.getSize(new THREE.Vector2()), g = makeBottle(q.id, q.team), A = g.userData.actor, bg = scene.background, fog = scene.fog;
    if (size.x < N || size.y < N) { disposeToken(g); return; }
    g.children.forEach(function (c) { if (c.geometry && c.geometry.type === "TorusGeometry") c.visible = false; });
    var hidden = [world, scenery && scenery.group].filter(Boolean), shown = hidden.map(function (o) { return o.visible; });
    hidden.forEach(function (o) { o.visible = false; });
    scene.add(g);
    if (A) { A.play("idle", { fade: 0 }); A.update(0.016, 0); }
    g.updateMatrixWorld(true);
    var C = new THREE.PerspectiveCamera(26, 1, 0.1, 50), look = new THREE.Vector3(0, 0.55, 0), D = 2.4;
    if (A && A.bones.head) { A.bones.head.getWorldPosition(look); look.y += 0.02; D = 1.75; }
    C.position.set(look.x + Math.sin(0.42) * D, look.y + 0.18, look.z + Math.cos(0.42) * D); C.lookAt(look);
    var tint = parseInt(String(CAST_COLORS[q.id] || "#4fd8e8").slice(1), 16);
    scene.background = new THREE.Color(tint).multiplyScalar(0.3).add(new THREE.Color(0x0a1c30)); scene.fog = null;
    renderer.setViewport(0, 0, N, N); renderer.setScissor(0, 0, N, N); renderer.setScissorTest(true);
    renderer.render(scene, C);
    var out = document.createElement("canvas"), dom = renderer.domElement; out.width = out.height = N;
    out.getContext("2d").drawImage(dom, 0, dom.height - N * pr, N * pr, N * pr, 0, 0, N, N);
    renderer.setScissorTest(false); renderer.setViewport(0, 0, size.x, size.y);
    scene.background = bg; scene.fog = fog; scene.remove(g); disposeToken(g);
    hidden.forEach(function (o, k) { o.visible = shown[k]; });
    renderer.render(scene, camera);
    q.cb(portraitDone[q.key] = out.toDataURL("image/png"));
  }

  /* ---------------- activation de l'onglet ---------------- */

  function activate() {
    ensureThree(function () {
      mount();
      if (!mounted) return;
      resize();
      sync(true);
      lastFrame = performance.now();
    });
  }

  function bindTab() {
    var btn = document.querySelector('.tab-btn[data-tab="' + TAB_ID + '"]');
    if (btn) btn.addEventListener("click", function () { requestAnimationFrame(activate); });
    document.addEventListener("luxeria:state", function () { dirty = true; });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindTab);
  } else {
    bindTab();
  }

  /* Ce que l'interface (hud3d.js) demande à la vue. */
  window.LuxView = {
    set: setView, portrait: portrait, options: opts,
    finale: startFinale, finaleSkip: finaleSkip, finaleEnd: endFinale,
    get mode() { return rig ? rig.mode : "tactical"; },
    get top() { return !!rig && rig.mode === "tactical" && rig.tac.topView; },
    get subject() { return follow; },
    get play() { return play; },
    get cine() { return !!cine; },
    spot: spot,
    warm: function (ids) { ids.forEach(loadModel); },   // charge d'avance (leçons)
    loading: function () { var ids = neededModels(); return { total: ids.length, done: ids.filter(function (id) { return loadedModels[id] || failedModels[id]; }).length }; },
    show: function (id) { var t = tokenById(id); if (local(t)) setFollow(id); },
    autoQuality: setAutoQuality,
    get quality() { return { step: perf.step, ratio: renderer ? renderer.getPixelRatio() : 0, triangles: renderer ? renderer.info.render.triangles : 0 }; }
  };

  /* Point d'accès pour les tests et le debug (console navigateur). */
  window.__lux3d = {
    /* Adresse d'un modèle, partagée avec le menu (menu3d.js) : même cache. */
    modelUrl: function (id) { return MODEL_MAP[id] ? "models/" + MODEL_MAP[id] + "?v=" + MODEL_VERSION : null; },
    get mounted() { return mounted; },
    get scene() { return scene; },
    get renderer() { return renderer; },
    get camera() { return camera; },
    get cam() { return rig && rig.tac; },
    get rig() { return rig; },
    get play() { return play; },
    get loadedModels() { return loadedModels; },
    get loadingModels() { return loadingModels; },
    tokenAnimCount: function () {
      var n = 0;
      Object.keys(tokenMeshes).forEach(function (id) {
        var m = tokenMeshes[id];
        if (m && ((m.anim && m.anim.kind !== "idle") || m.walking || m.act)) n++;
      });
      return n;
    },
    get cine() { return cine; },
    get rain() { return rain; },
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
