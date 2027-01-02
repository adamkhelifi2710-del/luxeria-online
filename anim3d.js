/* =========================================================================
   Luxeria — moteur d'animation squelettique (vue 3D)
   -------------------------------------------------------------------------
   Purement visuel : ce fichier ne lit ni ne modifie aucune règle du jeu.

   Ajouter un héros : LuxAnim.define("id", { stance, clips, solids, ... })
   (voir heroes3d.js). Ajouter une animation : une entrée de plus dans `clips`.

   Un clip = { dur, loop, keys:[{ t, ease, ...pose }] } ou { dur, fn(u) }.
   Une pose liste des rotations en degrés [x, y, z] par os :
     hips spine chest neck head | sh ua fa ha (bras) | th sk (jambe)
   Pour les membres : "ua" pose les deux côtés, "uaL"/"uaR" un seul. Les angles
   s'écrivent toujours comme pour le côté gauche, le droit est mis en miroir.
     x < 0 : le membre part vers l'avant      x > 0 : le buste se penche
     z < 0 : le bras descend depuis la T-pose y < 0 (fa) : le coude se plie
   ft : inclinaison du pied par rapport au sol (0 = à plat).
   pos : décalage du bassin. air : hauteur de saut. root : avancée (0 à 1).
   Les pieds sont recalés au sol automatiquement à chaque image.
   cloth : pans de tissu simulés (ressorts), voir `swing` plus bas.
   free : os propres au héros (rat, mâchoire…), posés par leur nom dans les clips.
   props : objets portés qu'il prend en main, voir `carry` plus bas.
   ========================================================================= */
(function () {
  "use strict";

  var FPS = 30, D2R = Math.PI / 180;
  var DEFS = {}, BAKED = {};
  var LIMB = { sh: "shoulder", ua: "upperArm", fa: "foreArm", ha: "hand", th: "thigh", sk: "shin" };
  var CORE = ["hips", "spine", "chest", "neck", "head"];

  var EASE = {
    lin: function (u) { return u; },
    io: function (u) { return u * u * (3 - 2 * u); },
    in: function (u) { return u * u * u; },
    out: function (u) { return 1 - Math.pow(1 - u, 3); },
    back: function (u) { var c = 1.9; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); }
  };

  /* Pose écrite -> pose complète, côté gauche et droit séparés. */
  function expand(p, base) {
    var o = {}, k;
    if (base) for (k in base) o[k] = base[k];
    for (k in p) {
      if (LIMB[k] || k === "ft") { o[k + "L"] = p[k]; o[k + "R"] = p[k]; }
    }
    for (k in p) if (!LIMB[k] && k !== "ft" && k !== "t" && k !== "ease") o[k] = p[k];
    return o;
  }

  function mix(a, b, u) {
    var o = {}, k;
    for (k in a) o[k] = a[k];
    for (k in b) if (!(k in o)) o[k] = typeof b[k] === "number" ? 0 : [0, 0, 0];
    for (k in o) {
      var va = o[k], vb = k in b ? b[k] : (typeof va === "number" ? 0 : [0, 0, 0]);
      o[k] = typeof va === "number" ? va + (vb - va) * u
        : [va[0] + (vb[0] - va[0]) * u, va[1] + (vb[1] - va[1]) * u, va[2] + (vb[2] - va[2]) * u];
    }
    return o;
  }

  function sampleClip(clip, stance, t) {
    if (clip.fn) return expand(clip.fn(t / clip.dur), stance);
    var ks = clip._k || (clip._k = clip.keys.map(function (k) { return { t: k.t, ease: k.ease || "io", p: expand(k, stance) }; }));
    if (t <= ks[0].t) return ks[0].p;
    for (var i = 1; i < ks.length; i++) {
      if (t <= ks[i].t) return mix(ks[i - 1].p, ks[i].p, EASE[ks[i].ease]((t - ks[i - 1].t) / (ks[i].t - ks[i - 1].t)));
    }
    return ks[ks.length - 1].p;
  }

  /* ---- précalcul : poses -> quaternions, avec contact au sol ---- */
  function bake(THREE, id, bones, order) {
    var def = DEFS[id], out = {}, e = new THREE.Euler(), v = new THREE.Vector3();
    var rest = bones.hips.position.clone();
    var solids = [];
    def.solids.forEach(function (s) {
      (bones[s.b] ? [""] : ["L", "R"]).forEach(function (S) {
        solids.push({ b: bones[s.b + S], p: new THREE.Vector3(S === "R" ? -s.p[0] : s.p[0], s.p[1], s.p[2]), r: s.r || 0 });
      });
    });
    function set(b, r, m) { e.set(r[0] * D2R, r[1] * D2R * m, r[2] * D2R * m, "XYZ"); b.quaternion.setFromEuler(e); }

    Object.keys(def.clips).forEach(function (name) {
      var c = def.clips[name], n = Math.max(2, Math.round(c.dur * FPS) + 1);
      var q = new Float32Array(n * order.length * 4), h = new Float32Array(n * 3), root = new Float32Array(n);
      for (var f = 0; f < n; f++) {
        var p = sampleClip(c, def.stance, c.dur * f / (n - 1));
        order.forEach(function (bn) { bones[bn].quaternion.set(0, 0, 0, 1); });
        CORE.concat(def.free || []).forEach(function (b) { if (p[b]) set(bones[b], p[b], 1); });
        ["L", "R"].forEach(function (S) {
          for (var k in LIMB) if (p[k + S]) set(bones[LIMB[k] + S], p[k + S], S === "L" ? 1 : -1);
          var th = p["th" + S] || [0, 0, 0], sk = p["sk" + S] || [0, 0, 0];
          if (!c.looseFeet) set(bones["foot" + S], [(p["ft" + S] || 0) - (p.hips ? p.hips[0] : 0) - th[0] - sk[0], -th[1], -th[2]], S === "L" ? 1 : -1);
          else set(bones["foot" + S], [p["ft" + S] || 0, 0, 0], 1);
          var pitch = c.looseFeet ? 0 : p["ft" + S] || 0;
          if (pitch > 0) set(bones["toe" + S], [-Math.min(pitch, 40) * 0.8, 0, 0], 1);
        });
        var pos = p.pos || [0, 0, 0];
        bones.hips.position.set(rest.x + pos[0], rest.y, rest.z + pos[2]);
        bones.hips.updateMatrixWorld(true);
        var low = Infinity;
        solids.forEach(function (s) { v.copy(s.p).applyMatrix4(s.b.matrixWorld); low = Math.min(low, v.y - s.r); });
        h[f * 3] = pos[0]; h[f * 3 + 1] = (p.air || 0) + pos[1] - low; h[f * 3 + 2] = pos[2];
        root[f] = p.root || 0;
        order.forEach(function (bn, i) { bones[bn].quaternion.toArray(q, (f * order.length + i) * 4); });
      }
      out[name] = { n: n, q: q, h: h, root: root, dur: c.dur, loop: !!c.loop, marks: c.marks || {} };
    });
    bones.hips.position.copy(rest);
    return out;
  }

  /* ---- versions de couleur : le même modèle, repeint dans la matière ----
     Chaque modèle porte sa part de couleur d'équipe (alpha de la texture : 1 = garde sa
     couleur, 0,5 = prend celle de l'équipe) et le ton de cette part, du plus sombre au plus
     clair (luminance du masque). Yeux, peau, blancs et métaux n'y figurent pas. L'écart du
     bleu donne la rugosité ; sous 0,3, la lumière propre des yeux.
     Cinq tons par version, en valeurs linéaires. */
  var SKINS = {
    or: {
      tone: [[0.1, 0.034, 0.004], [0.42, 0.155, 0.007], [0.85, 0.42, 0.012], [0.98, 0.65, 0.05], [1, 0.87, 0.36]],
      rim: [0.75, 0.5, 0.14], glow: 0xffc93a
    },
    magenta: {
      tone: [[0.07, 0.003, 0.07], [0.3, 0.007, 0.24], [0.74, 0.016, 0.44], [0.96, 0.1, 0.62], [1, 0.46, 0.84]],
      rim: [0.75, 0.25, 0.8], glow: 0xff3fd0
    },
    violet: {
      tone: [[0.018, 0.004, 0.07], [0.075, 0.013, 0.3], [0.19, 0.036, 0.7], [0.34, 0.12, 0.98], [0.64, 0.46, 1]],
      rim: [0.45, 0.28, 0.95], glow: 0x9b55ff
    },
    vert: {
      tone: [[0.002, 0.024, 0.014], [0.006, 0.115, 0.058], [0.018, 0.37, 0.17], [0.09, 0.68, 0.36], [0.5, 0.95, 0.68]],
      rim: [0.2, 0.75, 0.5], glow: 0x43d9a3
    },
    bleu: {
      tone: [[0.002, 0.01, 0.06], [0.006, 0.045, 0.26], [0.014, 0.15, 0.68], [0.06, 0.36, 0.97], [0.42, 0.72, 1]],
      rim: [0.25, 0.5, 0.95], glow: 0x4f8cff
    },
    /* couleurs de la boutique (shop.js) : menu seulement, jamais une équipe */
    glace: {
      tone: [[0.02, 0.06, 0.13], [0.1, 0.25, 0.42], [0.36, 0.63, 0.84], [0.7, 0.88, 0.97], [0.93, 0.98, 1]],
      rim: [0.55, 0.85, 1], glow: 0xbfeaff
    },
    jade: {
      tone: [[0.001, 0.018, 0.02], [0.004, 0.07, 0.07], [0.012, 0.26, 0.24], [0.1, 0.58, 0.49], [0.72, 0.95, 0.78]],
      rim: [0.9, 0.75, 0.32], glow: 0x3fe0c0
    },
    braise: {
      tone: [[0.004, 0.002, 0.002], [0.014, 0.006, 0.005], [0.05, 0.012, 0.008], [0.3, 0.018, 0.006], [1, 0.25, 0.02]],
      rim: [1, 0.36, 0.08], glow: 0xff5a1f
    },
    ombre: {
      tone: [[0.002, 0.002, 0.005], [0.007, 0.006, 0.014], [0.022, 0.017, 0.045], [0.075, 0.048, 0.16], [0.34, 0.2, 0.72]],
      rim: [0.5, 0.2, 0.95], glow: 0xa04dff
    }
  };
  /* ---- yeux vivants ----
     Planche de tools/rig/yeux.mjs : six bandes (blanc ; iris ; masques iris, reflets,
     ouverture ; bord et hauteur de l'ouverture, cils ; part et ton d'équipe, ombre ;
     étendue de la paupière, peau du visage, profondeur), posées
     de face sur le visage au repos. uEye : regard x, y (hauteur du héros = 1), paupière, actif. */
  var EYE_GLSL =
    "vec2 lxE = (vBind.xy - uEyeBox.xy) * uEyeBox.zw;\n" +
    "if (uEye.w > 0.0 && lxE.x > 0.0 && lxE.x < 1.0 && lxE.y > 0.0 && lxE.y < 1.0) {\n" +
    "  vec2 g = uEye.xy * uEyeBox.zw, q = clamp(lxE - g, 0.0, 1.0), px = abs(uEyeBox.zw) * 0.0011, r = clamp(lxE - g * 0.3, 0.0, 1.0);\n" +
    "  float sd = q.x - uSlit.x; q.x = uSlit.x + sd * mix(1.0 / uSlit.z, 1.0, smoothstep(0.0, 0.7, abs(sd) / uSlit.y));\n" +
    "  vec3 ma = lxTile(2.0, lxE), mb = lxTile(3.0, lxE), mc = lxTile(4.0, lxE), ic = lxTile(4.0, q), md = lxTile(5.0, lxE);\n" +
    "  float lxOn = smoothstep(0.35, 0.65, md.g) * (1.0 - smoothstep(0.004, 0.007, abs(vBind.z - md.b * 0.25)));\n" +
    "  float ia = lxTile(2.0, q).r, gl = lxTile(2.0, r).g, o = ma.b * (1.0 - mb.b) * lxOn;\n" +
    "  vec3 ec = mix(lxTile(0.0, lxE), lxTile(1.0, q) * (1.0 - mc.b), ia);\n" +
    "  diffuseColor.rgb = mix(diffuseColor.rgb, mix(ec, vec3(1.0), gl), o);\n" +
    "  lxP = mix(lxP, ia * ic.r * (1.0 - gl), o); lxTo = mix(lxTo, ic.g, o);\n" +
    "  if (uEye.z > 0.0) {\n" +
    "    float d = uEye.z * (mb.g + px.y * 0.9), k = lxE.y - (mb.r + d), aa = px.y * 0.7;\n" +
    "    float cov = (1.0 - smoothstep(-aa, aa, k)) * max(md.r * lxOn, uLidEq.z * smoothstep(0.4, 0.8, (0.3 - (lxK.b - lxY) * 2.778 - 0.5) * 3.6)), la = lxTile(3.0, clamp(lxE - vec2(0.0, d), 0.0, 1.0)).b * lxOn * (1.0 - smoothstep(px.y, px.y * 2.2, lxE.y - mb.r - mb.g - px.y * 0.6));\n" +
    "    diffuseColor.rgb = mix(diffuseColor.rgb, uLid * (0.8 + 0.2 * smoothstep(0.0, px.y * 11.0, -k)), cov);\n" +
    "    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.009, 0.0035, 0.005), la);\n" +
    "    lxP = mix(lxP, uLidEq.x, cov) * (1.0 - la); lxTo = mix(lxTo, uLidEq.y, cov); lxLid = cov * (1.0 - la);\n" +
    "  }\n" +
    "}\n";
  /* ---- visages (SE7EN) ----
     Planche de huit visages en transparence, un par résultat du dé ; la tête prend la
     couleur du visage montré. uFaceBox : fenêtre posée de face sur la tête au repos ;
     uFaceCut : bas de la tête, teinte d'origine à remplacer. */
  var FACE_GLSL =
    "if (vBind.y > uFaceCut.x) {\n" +
    "  float n = floor(uFace + 0.5); vec3 fc = uFaceCol[int(n)];\n" +
    "  float sh = clamp(dot(diffuseColor.rgb, vec3(0.3333)) / uFaceCut.y, 0.35, 1.45);\n" +
    "  if (n > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, fc * sh, smoothstep(uFaceCut.x, uFaceCut.x + 0.006, vBind.y) * (1.0 - step(0.25, lxP)));\n" +
    "  vec2 q = (vBind.xy - uFaceBox.xy) * uFaceBox.zw;\n" +
    "  if (vBind.z > uFaceCut.z && q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {\n" +
    "    vec4 t = texture2D(uFaceMap, vec2((mod(n, 4.0) + clamp(q.x, 0.01, 0.99)) / 4.0, (floor(n / 4.0) + clamp(q.y, 0.01, 0.99)) / 2.0));\n" +
    "    diffuseColor.rgb = mix(diffuseColor.rgb, t.rgb / max(t.a, 0.01), t.a);\n" +
    "  }\n" +
    "}\n";
  var SKIN_GLSL =
    "vec4 lxK = texture2D(roughnessMap, vUv); float lxY = dot(lxK.rgb, vec3(0.299, 0.587, 0.114));\n" +
    "float lxP = clamp((1.0 - sampledDiffuseColor.a) * 2.0, 0.0, 1.0), lxTo = clamp((lxY - 0.2) / 0.6, 0.0, 1.0), lxLid = 0.0;\n" +
    "#ifdef LX_EYES\n" + EYE_GLSL + "#endif\n#ifdef LX_FACE\n" + FACE_GLSL + "#endif\n" +
    "if (uSkin > 0.0) {\n" +
    "  float lxT = lxTo * 4.0;\n" +
    "  vec3 lxC = lxT < 2.0 ? mix(mix(uTone[0], uTone[1], min(lxT, 1.0)), uTone[2], max(lxT - 1.0, 0.0)) : mix(mix(uTone[2], uTone[3], min(lxT - 2.0, 1.0)), uTone[4], max(lxT - 3.0, 0.0));\n" +
    "  diffuseColor.rgb = mix(diffuseColor.rgb, lxC, lxP);\n" +
    "}\n" +
    "diffuseColor.a = opacity;\n";

  /* ---- matière peinte : la texture commande, la lumière la module ----
     Le rendu du jeu (ACES) délave et brûle les couleurs vives. `lxPaint` calcule la
     lumière à fournir pour retrouver à l'écran la couleur peinte ; l'éclairage de la
     scène la fait ensuite varier, sans jamais l'écraser ni la blanchir. S'y ajoutent
     liseré, flash d'impact et échauffement. */
  var PAINT_GLSL =
    "const mat3 lxIn = mat3(1.76474, -0.14703, -0.03634, -0.67578, 1.16025, -0.16244, -0.08896, -0.01322, 1.19877);\n" +
    "const mat3 lxOut = mat3(0.64304, 0.05927, 0.00596, 0.31119, 0.93144, 0.06393, 0.04578, 0.00929, 0.93012);\n" +
    "vec3 lxPaint(vec3 c) {\n" +
    "  vec3 y = lxOut * min(c * 0.86, vec3(1.0)), A = 1.0 - 0.983729 * y, B = 0.0245786 - 0.432951 * y;\n" +
    "  return max(vec3(0.0), lxIn * ((sqrt(B * B + 4.0 * A * (0.000090537 + 0.238081 * y)) - B) / (2.0 * A))) * 0.5357;\n" +
    "}\n";
  /* ---- lumière du monde sur le héros ----
     Assombri au ras du sol (il y est posé, il ne flotte pas), liseré du soleil et du ciel, étoffe
     et cheveux qui s'éclairent à contre-jour, reflet du ciel sur ce qui est peint lisse (métal,
     cristal, cuir). Les yeux (lxG) n'y ont pas droit. */
  var LUEUR_GLSL =
    "vec3 lxW = inverseTransformDirection(normal, viewMatrix), lxD = normalize(vLieu - cameraPosition), lxQ = reflect(lxD, lxW);\n" +
    "float lxSol = smoothstep(0.0, 0.42, vLieu.y - uSol); outgoingLight *= mix(vec3(0.60, 0.57, 0.66) + 0.22 * max(lxW.y, 0.0), vec3(1.0), lxSol);\n" +
    "vec3 lxCo = lxPaint(diffuseColor.rgb); float lxJ = clamp(dot(reflectedLight.directDiffuse, vec3(0.8)), 0.0, 1.0), lxMe = (1.0 - smoothstep(0.38, 0.60, lxR)) * (1.0 - lxG);\n" +
    "float lxSo = max(dot(lxQ, lxS), 0.0); vec3 lxCi = mix(lxBas * 0.55, mix(lxMil, lxHaut, smoothstep(0.15, 0.9, lxQ.y)), smoothstep(-0.12, 0.10, lxQ.y)) + lxSC * (pow(lxSo, 18.0) * 0.8 + pow(lxSo, 120.0) * 2.4) * (0.25 + 0.75 * lxJ);\n" +
    "outgoingLight = mix(outgoingLight, outgoingLight * 0.72 + lxCi * mix(lxCo * 1.5, vec3(0.5), 0.12 + 0.5 * pow(lxF, 4.0)), lxMe * 0.55);\n" +
    "float lxB = pow(lxF, 2.6) * (1.0 - lxG); outgoingLight += lxB * ((lxSC * (0.35 + 0.65 * lxJ) * smoothstep(-0.25, 0.7, dot(lxW, lxS)) * 0.34 + lxMil * (0.5 + 0.5 * lxW.y) * 0.16) * mix(vec3(0.6), lxCo * 1.6, 0.55) + uRim * (0.10 + 0.10 * normal.y));\n" +
    "outgoingLight += lxCo * lxSC * pow(max(dot(lxD, lxS), 0.0), 3.0) * pow(lxF, 1.5) * 0.45 * (1.0 - lxG);\n";
  /* La mèche plie de plus en plus vers sa pointe ; hors du fuseau de rayon r, rien ne bouge. */
  var MOU_GLSL =
    "\nfor (int i = 0; i < N; i++) { vec3 q = position - uMouA[i].xyz; float t = dot(q, uMouT[i]) / dot(uMouT[i], uMouT[i]), c = clamp(t, 0.0, 1.0);\n" +
    " transformed += uMouD[i] * c * c * (1.0 - smoothstep(0.72, 1.0, length(q - uMouT[i] * c) / uMouA[i].w)); }";
  var EYE_HEAD =
    "#ifdef LX_FACE\nuniform sampler2D uFaceMap;uniform vec4 uFaceBox;uniform vec3 uFaceCut,uFaceCol[8];uniform float uFace;\n#endif\n" +
    "#ifdef LX_EYES\nuniform sampler2D uEyeMap;uniform vec4 uEyeBox,uEye;uniform vec3 uLid,uLidEq,uSlit;\n" +
    "vec3 lxTile(float n, vec2 p) { return texture2D(uEyeMap, vec2(p.x, (n + clamp(p.y, 0.01, 0.99)) / 6.0)).rgb; }\n#endif\n";
  function heroMaterial(src, def, THREE) {
    var m = src.clone(), u = { uGlow: { value: 1 }, uFlash: { value: 0 }, uHeat: { value: 0 }, uTime: { value: 0 } };
    var look = def.look || {};
    m.metalness = 0; m.metalnessMap = null; m.roughness = 1;
    u.uRim = { value: m.color.clone().setRGB.apply(m.color.clone(), look.rim || [0.5, 0.6, 0.9]) };
    u.uHeatCol = { value: m.color.clone().setRGB.apply(m.color.clone(), look.heat || [1, 0.35, 0.05]) };
    u.uSkin = { value: 0 };
    u.uTone = { value: [0, 1, 2, 3, 4].map(function () { return new THREE.Vector3(); }) };
    var eyes = m.emissiveMap && m.userData.yeux;
    if (eyes) {
      var b = eyes.box, h = eyes.peau.map(function (v) { return Math.pow(v / 255, 2.2); });
      u.uEyeMap = { value: m.emissiveMap };
      u.uEyeBox = { value: new THREE.Vector4(b[0] / 1000, b[3] / 1000, 1000 / (b[2] - b[0]), 1000 / (b[1] - b[3])) };
      u.uEye = { value: new THREE.Vector4(0, 0, 0, 1) };
      u.uLidEq = { value: new THREE.Vector3(eyes.eq[0], eyes.eq[1], eyes.lueur || 0) };
      u.uSlit = { value: eyes.fente ? new THREE.Vector3((eyes.fente[0] - b[0]) / (b[2] - b[0]), eyes.fente[1] / (b[2] - b[0]), 1) : new THREE.Vector3(0, 1, 1) };
      u.uLid = { value: new THREE.Vector3(h[0], h[1], h[2]) };
      m.emissiveMap.generateMipmaps = false; m.emissiveMap.minFilter = THREE.LinearFilter;
      m.defines = Object.assign({}, m.defines, { LX_EYES: 1 });
    }
    var faces = m.emissiveMap && m.userData.visages;
    if (faces) {
      var w = faces.box;
      u.uFace = { value: 0 }; u.uFaceMap = { value: m.emissiveMap };
      u.uFaceBox = { value: new THREE.Vector4(w[0], w[1], 1 / (w[2] - w[0]), 1 / (w[3] - w[1])) };
      u.uFaceCut = { value: new THREE.Vector3(faces.cou, faces.ref, faces.z) };
      u.uFaceCol = { value: faces.cols.map(function (c) { return new THREE.Vector3().fromArray(c); }) };
      m.emissiveMap.generateMipmaps = false; m.emissiveMap.minFilter = THREE.LinearFilter;
      m.defines = Object.assign({}, m.defines, { LX_FACE: 1 });
    }
    /* sculptés (tools/rig/facettes.py) : sous un bras levé, la peau étirée garde les normales du bras baissé ;
       très loin de la facette, elles la blanchissaient : la facette reprend alors la main */
    var carved = !!m.userData.sculpte;
    if (carved) m.defines = Object.assign({}, m.defines, { LX_CARVED: 1 });
    m.defines = Object.assign({}, m.defines, { LX_HEROS: 1 });
    m.emissiveMap = null;
    /* lumière du monde : soleil, ciel et sol, les mêmes que ceux du décor */
    if (window.LuxWorld) { var W = LuxWorld.uniforms(THREE); u.lxS = W.uSoleil; u.lxSC = W.uSC; u.lxHaut = W.uHaut; u.lxMil = W.uMilieu; u.lxBas = W.uBas; }
    u.uSol = { value: -99 };
    /* parties souples sans os : crinière, pompon, chignon… (voir vie3d.js) */
    var mou = def.mou || [];
    if (mou.length) {
      u.uMouA = { value: mou.map(function (q) { return new THREE.Vector4(q.a[0], q.a[1], q.a[2], q.r); }) };
      u.uMouT = { value: mou.map(function (q) { return new THREE.Vector3(q.t[0] - q.a[0], q.t[1] - q.a[1], q.t[2] - q.a[2]); }) };
      u.uMouD = { value: mou.map(function () { return new THREE.Vector3(); }) };
    }
    m.onBeforeCompile = function (sh) {
      if (window.LuxRender) LuxRender.air(sh);
      sh.vertexShader = "varying vec3 vBind, vLieu;\n" + (mou.length ? "uniform vec4 uMouA[" + mou.length + "];uniform vec3 uMouT[" + mou.length + "],uMouD[" + mou.length + "];\n" : "") +
        sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvBind = position;" + (mou.length ? MOU_GLSL.replace("N", mou.length) : ""))
          .replace("#include <project_vertex>", "#include <project_vertex>\nvLieu = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      for (var k in u) sh.uniforms[k] = u[k];
      sh.fragmentShader = "uniform float uFlash,uHeat,uTime,uSkin,uGlow,uSol;uniform vec3 uRim,uHeatCol,uTone[5],lxS,lxSC,lxHaut,lxMil,lxBas;varying vec3 vBind, vLieu;\n" + EYE_HEAD + PAINT_GLSL + sh.fragmentShader
        .replace("#include <map_fragment>", "#include <map_fragment>\n" + SKIN_GLSL)
        .replace("#include <roughnessmap_fragment>", "float lxR = (lxK.b - lxY) * 2.778 + 0.5, lxG = clamp((0.3 - lxR) * 3.6, 0.0, 1.0) * (1.0 - lxLid), roughnessFactor = clamp(max(lxR, lxG), 0.3, 1.0);")
        .replace("#include <lights_physical_fragment>", "#ifdef LX_CARVED\nvec3 lxFn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));\nnormal = normalize(mix(lxFn, normal, smoothstep(0.1, 0.6, dot(normal, lxFn))));\n#endif\n#include <lights_physical_fragment>\nmaterial.diffuseColor = vec3(1.0);")
        .replace("#include <output_fragment>",
        "float lxF = 1.0 - saturate(dot(normalize(vViewPosition), normal));\n" +
        "outgoingLight = lxPaint(diffuseColor.rgb) * mix(1.9 * totalDiffuse / (totalDiffuse + 0.95), vec3(1.0 + 0.35 * lxG) * mix(1.0, uGlow, smoothstep(0.5, 0.9, lxG)), lxG) + totalSpecular * (0.6 - 0.6 * lxG);\n" +
        LUEUR_GLSL +
        "outgoingLight += uHeatCol * uHeat * (pow(lxF, 1.6) * 1.5 + 0.12) * (0.8 + 0.2 * sin(uTime * 14.0));\n" +
        "outgoingLight = mix(outgoingLight, vec3(1.0, 0.93, 0.86), uFlash);\n#include <output_fragment>");
    };
    m.customProgramCacheKey = function () { return (eyes ? "lux-hero-yeux" : faces ? "lux-hero-visages" : "lux-hero") + (carved ? "-sculpte" : "") + (mou.length ? "-mou" + mou.length : ""); };
    m.userData = { u: u, eyes: eyes };
    return m;
  }

  /* ---- tissu : chaque pan est un pendule à ressort, poussé par les jambes ----
     { b: os, tip: [x,y,z] vers l'ourlet, legs: "LR", push: fn(cuisse, genou, écart) -> degrés d'ouverture,
       k: raideur, c: amorti, max: écart maximal en degrés, inward: écart permis
       vers le corps (la jambe chasse le pan sans retard), arch: part du dos cambré qui écarte le pan }. L'inertie du
     déplacement et des vrilles fait voler la robe sans animation dédiée. */
  function makeCloth(THREE, actor) {
    var V = THREE.Vector3;
    return (actor.def.cloth || []).map(function (c) {
      var tip = new V().fromArray(c.tip), out = new V(tip.x, 0, tip.z).normalize();
      if (c.out) out.fromArray(c.out).normalize();
      return { c: c, b: actor.bones[c.b], len: tip.length(), dir: tip.clone().normalize(), out: out, ax: new V(0, -1, 0).cross(out).normalize(),
        p: new V(), v: new V(), on: false, t: new V(), w: new V(), q: new THREE.Quaternion(), q2: new THREE.Quaternion() };
    });
  }

  function swing(actor, dt) {
    var B = actor.bones, R2D = 114.592;
    B.hips.updateWorldMatrix(true, false);
    var floor = actor.root.matrixWorld.elements[13] + 0.03;
    actor.cloth.forEach(function (s) {
      var par = s.b.parent, open = 0;
      par.updateWorldMatrix(false, false);
      (s.c.legs || "").split("").forEach(function (S) {
        var th = B["thigh" + S].quaternion, sk = B["shin" + S].quaternion;
        open = Math.max(open, s.c.push(Math.asin(Math.max(-1, Math.min(1, th.x))) * R2D, Math.asin(Math.max(-1, Math.min(1, sk.x))) * R2D, Math.asin(Math.max(-1, Math.min(1, th.z))) * (S === "L" ? R2D : -R2D)));
      });
      if (s.c.arch) open = Math.max(open, -s.c.arch * (Math.asin(B.spine.quaternion.x) + Math.asin(B.chest.quaternion.x)) * R2D);
      s.q.setFromAxisAngle(s.ax, open * D2R);
      s.t.copy(s.dir).applyQuaternion(s.q).multiplyScalar(s.len).add(s.b.position).applyMatrix4(par.matrixWorld);
      if (!s.on || s.p.distanceTo(s.t) > 0.9) { s.p.copy(s.t); s.v.set(0, 0, 0); s.on = true; }
      for (var left = Math.min(dt, 0.1); left > 1e-5; left -= 0.017) {
        var h = Math.min(left, 0.017);
        s.w.copy(s.t).sub(s.p).multiplyScalar((s.c.k || 150) * h);
        s.v.add(s.w).multiplyScalar(Math.exp(-(s.c.c || 11) * h));
        s.p.addScaledVector(s.v, h);
      }
      if (s.p.y < floor) s.p.y = floor;
      s.w.copy(s.p); par.worldToLocal(s.w); s.w.sub(s.b.position).normalize();
      s.t.copy(s.dir).applyQuaternion(s.q);
      if (s.c.inward !== undefined) {                          // jamais à travers le corps
        var has = s.w.dot(s.out), must = Math.min(0.99, s.t.dot(s.out) - Math.sin(s.c.inward * D2R));
        if (has < must) s.w.addScaledVector(s.out, -has).setLength(Math.sqrt(1 - must * must)).addScaledVector(s.out, must);
      }
      s.q2.setFromUnitVectors(s.t, s.w);                       // écart dû à l'inertie, borné
      var a = 2 * Math.acos(Math.min(1, Math.abs(s.q2.w))), m = (s.c.max || 35) * D2R;
      if (a > m) s.q2.slerp(s.q2.clone().identity(), 1 - m / a);
      s.b.quaternion.copy(s.q2).multiply(s.q);
    });
  }

  /* ---- objets portés : fusil, bouclier, planche… Chacun est un os du modèle ----
     props: { os: { at: fn(clip, temps, durée, acteur) -> place, dur: s, place: [os porteur, [x, y, z], [rx, ry, rz]] } }
     Sans place, l'objet reste là où il est sculpté (dos, ceinture). « root » : posé au sol, sous le héros ;
     « soles » : sous ses deux pieds, dans l'axe du pied droit vers le pied gauche.
     D'une place à l'autre il glisse, sans jamais sauter. */
  function makeProps(THREE, actor) {
    var P = actor.def.props || {}, M = THREE.Matrix4, one = new THREE.Vector3(1, 1, 1);
    if (Object.keys(P).some(function (k) { return P[k].ride; })) { actor.soles = new THREE.Object3D(); actor.root.add(actor.soles); }
    return Object.keys(P).filter(function (k) { return actor.bones[k]; }).map(function (k) {
      var b = actor.bones[k], o = { b: b, d: P[k], at: null, k: 1, slot: { "": { b: b.parent, m: new M().compose(b.position, b.quaternion, one) } },
        p: b.position.clone(), q: b.quaternion.clone(), p0: b.position.clone(), q0: b.quaternion.clone(), s: b.scale.clone(), m: new M(), r: new M(), one: one };
      Object.keys(P[k]).forEach(function (n) {
        var s = P[k][n];
        if (Array.isArray(s)) o.slot[n] = { b: s[0] === "soles" ? actor.soles : actor.bones[s[0]] || actor.root, m: new M().compose(new THREE.Vector3().fromArray(s[1]), new THREE.Quaternion().setFromEuler(new THREE.Euler(s[2][0] * D2R, s[2][1] * D2R, s[2][2] * D2R, "XYZ")), one) };
      });
      return o;
    });
  }

  function carry(actor, dt) {
    actor.root.updateMatrixWorld(true);
    if (actor.soles) {
      var o0 = actor.props[0], I = o0.r.copy(actor.root.matrixWorld).invert(), a = o0.p1 || (o0.p1 = o0.p.clone()), b = o0.p2 || (o0.p2 = o0.p.clone()), y = o0.p3 || (o0.p3 = o0.p.clone());
      a.setFromMatrixPosition(actor.bones.footL.matrixWorld).applyMatrix4(I); b.setFromMatrixPosition(actor.bones.footR.matrixWorld).applyMatrix4(I);
      actor.soles.position.copy(a).add(b).multiplyScalar(0.5);
      y.set(0, 1, 0).transformDirection(actor.bones.footL.matrixWorld).transformDirection(I);
      a.sub(b).normalize(); b.crossVectors(y, a).normalize(); y.crossVectors(a, b);
      actor.soles.quaternion.setFromRotationMatrix(o0.m.makeBasis(b, y, a)); actor.soles.updateMatrixWorld(true);
    }
    actor.props.forEach(function (o) {
      var want = o.d.at(actor.name, actor.t, actor.clips[actor.name].dur, actor) || "";
      if (!o.slot[want]) want = "";
      if (o.at === null) o.at = want;
      else if (want !== o.at) { o.at = want; o.k = 0; o.p0.copy(o.p); o.q0.copy(o.q); }
      o.k = Math.min(1, o.k + dt / (o.d.dur || 0.13));
      /* tout se calcule dans le repère du héros : le parent d'origine ne compte plus */
      o.r.copy(actor.root.matrixWorld).invert().multiply(o.slot[want].b.matrixWorld).multiply(o.slot[want].m).decompose(o.p, o.q, o.s);
      if (o.k < 1) { var u = EASE.io(o.k); o.p.lerpVectors(o.p0, o.p, u); o.q.slerpQuaternions(o.q0, o.q, u); }
      o.m.compose(o.p, o.q, o.one);
      o.r.copy(o.b.parent.matrixWorld).invert().multiply(actor.root.matrixWorld).multiply(o.m).decompose(o.b.position, o.b.quaternion, o.b.scale);
    });
  }

  /* ---- acteur : une copie animable d'un héros ---- */
  /* Téléphone : textures ramenées à 1024 points. La mémoire graphique y est comptée et
     son écran ne montrerait pas la différence. Une seule fois par modèle chargé. */
  var PHONE = !!window.LuxDevice && LuxDevice.kind === "phone";
  function fit(source) {
    if (!PHONE || source.userData.fit) return;
    source.userData.fit = true;
    source.traverse(function (o) {
      if (o.material) [o.material.map, o.material.roughnessMap].forEach(function (t) {
        var img = t && t.image, c;
        if (!img || !(img.width > 1024)) return;
        c = document.createElement("canvas"); c.width = c.height = 1024;
        c.getContext("2d").drawImage(img, 0, 0, 1024, 1024);
        t.image = c; t.needsUpdate = true;
        if (img.close) img.close();
      });
    });
  }

  function Actor(THREE, source, id, skin) {
    var def = DEFS[id], self = this, bones = {}, mat = null;
    fit(source);
    this.id = id; this.def = def; this.bones = bones;
    this.root = source.clone(true);
    this.root.traverse(function (o) { if (o.isBone) bones[o.name] = o; });
    var srcSkins = [];
    source.traverse(function (o) { if (o.isSkinnedMesh) srcSkins.push(o); });
    var i = 0;
    this.root.traverse(function (o) {
      if (!o.isSkinnedMesh) return;
      var s = srcSkins[i++];
      o.skeleton = new s.skeleton.constructor(s.skeleton.bones.map(function (b) { return bones[b.name]; }), s.skeleton.boneInverses);
      o.bindMatrix.copy(s.bindMatrix); o.bindMatrixInverse.copy(s.bindMatrixInverse);
      o.material = mat = heroMaterial(s.material, def, THREE);
      o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true;
      o.userData.shared = true;           // géométrie partagée : jamais libérée ici
      self.mesh = o;
    });
    this.u = mat.userData.u; this.mat = mat;
    this.setSkin(skin);
    this.props = makeProps(THREE, this);           // avant la première pose : leur place au repos
    this.order = Object.keys(bones).filter(function (b) { return !(def.props && def.props[b]); });
    this.rest = bones.hips.position.clone();
    this.clips = BAKED[id] || (BAKED[id] = bake(THREE, id, bones, this.order));
    this.name = "idle"; this.t = Math.random() * this.clips.idle.dur; this.rate = 1;
    this.ampli = 1; this.fade = 1; this.fadeDur = 0.2; this.rootF = 0; this.done = false; this.onMark = null;
    var N = this.order.length;
    this.from = new Float32Array(N * 4); this.now = new Float32Array(N * 4);
    this.hFrom = [0, 0, 0]; this.hNow = [0, 0, 0];
    this.cloth = makeCloth(THREE, this);
    this.update(0);
  }

  /* skin : "or", "violet", "vert", "bleu" (équipes A à D), "magenta" (menu Champions), ou rien pour les couleurs d'origine. */
  Actor.prototype.setSkin = function (skin) {
    var s = SKINS[skin], look = this.def.look || {}, u = this.u;
    this.skin = s ? skin : null;
    this.glow = s ? s.glow : look.glow;
    u.uSkin.value = s ? 1 : 0;
    u.uRim.value.setRGB.apply(u.uRim.value, s ? s.rim : look.rim || [0.5, 0.6, 0.9]);
    if (s) (look.tons && look.tons[skin] || s.tone).forEach(function (c, i) { u.uTone.value[i].fromArray(c); });      // look.tons : tons propres au champion
  };

  Actor.prototype.play = function (name, o) {
    o = o || {};
    if (!this.clips[name]) return false;
    if (this.name === name && this.clips[name].loop && !o.restart) return true;
    this.from.set(this.now); this.hFrom = this.hNow.slice();
    this.name = name; this.t = o.at || 0; this.rate = o.rate || 1; this.done = false;
    this.fade = 0; this.fadeDur = o.fade !== undefined ? o.fade : 0.16;
    this.onMark = o.onMark || null;
    return true;
  };

  function slerpFlat(o, i, a, b, bi, ci, u, v) {
    /* interpolation normalisée : suffisante entre deux images à 30 i/s */
    var x = b[bi] * (1 - u) + b[ci] * u, y, z, w, d = b[bi] * b[ci] + b[bi + 1] * b[ci + 1] + b[bi + 2] * b[ci + 2] + b[bi + 3] * b[ci + 3], s = d < 0 ? -1 : 1;
    x = b[bi] * (1 - u) + s * b[ci] * u; y = b[bi + 1] * (1 - u) + s * b[ci + 1] * u; z = b[bi + 2] * (1 - u) + s * b[ci + 2] * u; w = b[bi + 3] * (1 - u) + s * b[ci + 3] * u;
    if (v < 1) {
      d = a[i] * x + a[i + 1] * y + a[i + 2] * z + a[i + 3] * w; s = d < 0 ? -1 : 1;
      x = a[i] * (1 - v) + s * x * v; y = a[i + 1] * (1 - v) + s * y * v; z = a[i + 2] * (1 - v) + s * z * v; w = a[i + 3] * (1 - v) + s * w * v;
    }
    d = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
    o[i] = x * d; o[i + 1] = y * d; o[i + 2] = z * d; o[i + 3] = w * d;
  }

  /* dist : distance parcourue (cases). Pour la marche, c'est elle qui fait
     avancer le cycle, donc les pieds ne patinent pas. */
  /* Regard et clignements. Au repos : petits coups d'œil et clignements irréguliers. En
     action, les yeux restent sur la cible même quand la tête tourne. */
  var LIDS = { idle: 0, walk: 0, run: 0.06, hit: 0.85, defeat: 1, block: 0.45, guard: 0.3, victory: 0.12 };
  var HEAD_Q = null, ROOT_Q = null, FRONT = null;
  function live(a, dt) {
    var E = a.u.uEye.value, s = a.eyes || (a.eyes = { x: 0, y: 0, tx: 0, ty: 0, look: 1, blink: 1.2 + Math.random() * 3, lid: 0 }), n = a.name, calm = n === "idle" || n === "solo" || n === "victory";
    E.w = a.far ? 0 : 1;
    if (a.far) return;
    var info = a.mat.userData.eyes, play = info.jeu;
    s.look -= dt; s.blink -= dt;
    if (!calm || a.oeil) {
      HEAD_Q = HEAD_Q || a.root.quaternion.clone(); ROOT_Q = ROOT_Q || HEAD_Q.clone(); FRONT = FRONT || a.rest.clone();
      a.bones.head.getWorldQuaternion(HEAD_Q); a.root.getWorldQuaternion(ROOT_Q);
      if (a.oeil) { var hp = a.bones.head.matrixWorld.elements; FRONT.set(a.oeil.x - hp[12], a.oeil.y - hp[13], a.oeil.z - hp[14]).normalize(); }      // ce qu'il regarde (vie3d.js)
      else FRONT.set(0, 0, 1).applyQuaternion(ROOT_Q);
      FRONT.applyQuaternion(HEAD_Q.invert());
      if (a.oeil && Math.abs(FRONT.x * 1.8 - s.x) > 0.9 && s.blink > 0.4) s.blink = 0;
      s.tx = Math.max(-1, Math.min(1, FRONT.x * 1.8)); s.ty = Math.max(-1, Math.min(1, FRONT.y * 1.8)); s.look = 0.5;
    } else if (s.look <= 0) {
      var away = Math.random() < 0.55;
      s.tx = away ? (Math.random() * 2 - 1) : 0; s.ty = away ? (Math.random() * 1.4 - 0.7) : 0;
      s.look = away ? 0.5 + Math.random() * 1.1 : 1.2 + Math.random() * 2.4;
      if (Math.abs(s.tx - s.x) > 0.9 && s.blink > 0.4) s.blink = 0;         // grand coup d'œil : on cligne
    }
    var k = 1 - Math.exp(-dt * 26);
    s.x += (s.tx - s.x) * k; s.y += (s.ty - s.y) * k;
    /* clignement : 70 ms pour fermer, 40 fermé, 130 pour rouvrir */
    var b = -s.blink, shut = b < 0 ? 0 : b < 0.07 ? b / 0.07 : b < 0.11 ? 1 : Math.max(0, 1 - (b - 0.11) / 0.13);
    if (b > 0.24) s.blink = Math.random() < 0.16 ? 0.08 : 2 + Math.random() * 4;
    var rest = LIDS[n] === undefined ? 0.2 : LIDS[n];
    if (n === "hit" && a.t > 0.28) rest = 0.15;
    if (a._vie) rest = Math.max(rest, 0.26 * a._vie.f + 0.35 * a._vie.so + 0.14 * a._vie.po);      // blessé, sonné : l'œil se ferme à demi
    if (a.def.clips[n] && a.def.clips[n].lids) rest = a.def.clips[n].lids(a.t);      // paupières jouées par le geste (MOM'S)
    s.lid += (rest - s.lid) * (1 - Math.exp(-dt * 16));
    var lid = Math.max(s.lid, shut), act = !calm && n !== "walk" && n !== "run", now = a.u.uTime.value;
    /* œil lumineux : il respire, s'avive en action, s'éteint à la chute ; pupille fendue : elle se resserre */
    if (info.lueur) a.u.uGlow.value += ((n === "defeat" ? 0.35 : n === "hit" ? 0.7 : act ? 1.55 : 1 + 0.16 * Math.sin(now * 2.1)) - a.u.uGlow.value) * (1 - Math.exp(-dt * 9));
    if (info.fente) { var S = a.u.uSlit.value; S.z += ((n === "hit" || n === "defeat" ? 1.45 : act ? 0.55 : 1 + 0.14 * Math.sin(now * 0.9)) - S.z) * (1 - Math.exp(-dt * 10)); }
    E.set(s.x * play[0] / 1000, s.y * play[1] / 1000, lid < 0.01 ? 0 : lid, 1);
  }

  Actor.prototype.update = function (dt, dist) {
    var c = this.clips[this.name], stride = this.def.stride && this.def.stride[this.name], t0 = this.t;
    this.t += stride ? (dist || 0) / stride * c.dur : dt * this.rate;
    if (c.loop) this.t %= c.dur;
    else if (this.t >= c.dur) { this.t = c.dur; this.done = true; }
    if (this.onMark) for (var k in c.marks) if (t0 <= c.marks[k] && this.t > c.marks[k]) this.onMark(k);
    this.fade = Math.min(1, this.fade + (this.fadeDur > 0 ? dt / this.fadeDur : 1));
    var v = EASE.io(this.fade), x = this.t / c.dur * (c.n - 1), f = Math.min(c.n - 2, Math.floor(x)), u = x - f, N = this.order.length, i;
    for (i = 0; i < N; i++) {
      slerpFlat(this.now, i * 4, this.from, c.q, (f * N + i) * 4, ((f + 1) * N + i) * 4, u, v);
      if (this.ampli < 1) slerpFlat(this.now, i * 4, this.now, this.clips.idle.q, i * 4, i * 4, 0, 1 - this.ampli);      // petits pas : le geste s'arrête à mi-chemin du repos
      this.bones[this.order[i]].quaternion.fromArray(this.now, i * 4);
    }
    for (i = 0; i < 3; i++) {
      var h = c.h[f * 3 + i] * (1 - u) + c.h[f * 3 + 3 + i] * u;
      this.hNow[i] = this.hFrom[i] * (1 - v) + h * v;
    }
    this.bones.hips.position.set(this.rest.x + this.hNow[0], this.rest.y + this.hNow[1], this.rest.z + this.hNow[2]);
    this.rootF = c.root[f] * (1 - u) + c.root[f + 1] * u;
    if (this.vie && window.LuxVie) LuxVie.pose(this, dt);          // inertie, regard, fatigue (vie3d.js), avant l'étoffe et les objets portés
    if (this.cloth.length) swing(this, dt);
    if (this.props.length) carry(this, dt);
    this.u.uTime.value += dt;
    if (this.u.uEye) live(this, dt);
  };

  Actor.prototype.dispose = function () { this.mat.dispose(); this.mesh.skeleton.dispose(); };

  window.LuxAnim = {
    define: function (id, def) { def.stance = expand(def.stance); DEFS[id] = def; },
    has: function (id) { return !!DEFS[id]; },
    def: function (id) { return DEFS[id]; },
    create: function (THREE, source, id, skin) { return new Actor(THREE, source, id, skin); },
    skins: Object.keys(SKINS),
    ease: EASE
  };
})();
