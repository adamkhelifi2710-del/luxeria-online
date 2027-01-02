/* Maquette du monde complet de Luxeria, d'après la carte dessinée par l'utilisateur.
   Pas encore dans le jeu : luxeria.html la photographie. Les contours sont relevés sur son dessin
   (1671 × 941) ; U() les pose au sol, sous le même appareil photo. */
(function () {
  "use strict";
  const PI2 = Math.PI * 2, IW = 1671, IH = 941, TOP = 1.05;
  const COAST = [[450,172],[520,150],[620,120],[700,92],[830,72],[950,62],[1060,82],[1160,108],[1240,145],[1320,185],[1400,215],[1445,245],[1495,272],[1535,300],[1560,335],[1548,372],[1505,392],[1515,440],[1540,490],[1536,560],[1500,612],[1400,652],[1330,664],[1250,650],[1205,640],[1260,672],[1292,725],[1285,770],[1235,800],[1180,790],[1130,815],[1070,842],[1000,838],[930,846],[860,850],[790,828],[742,792],[712,800],[660,826],[590,822],[500,796],[420,770],[345,742],[372,700],[428,668],[440,622],[420,600],[350,592],[285,562],[318,522],[352,486],[338,452],[392,418],[412,384],[372,352],[382,328],[312,296],[340,252],[402,222],[440,196]];
  const VOLC = [[100,165],[120,110],[180,82],[250,62],[330,78],[400,95],[452,128],[418,165],[384,188],[388,226],[310,238],[240,222],[170,226],[116,196]];
  const ISLES = [[78,478,1.0],[125,512,.55],[75,552,.5],[165,578,.9],[215,598,1.0],[322,640,.85],[390,630,.5],[247,656,.45],[286,683,.4],[62,362,.75],[45,398,.6],[35,446,.4],[72,145,.7],[135,222,.55],[1350,122,.85],[1412,170,1.25],[1480,220,1.05],[1584,370,.65],[1532,420,1.15],[1622,440,1.3],[1312,742,.95],[1428,760,1.05],[1348,828,1.15],[1236,866,.5],[1368,716,.5]];
  const BIOME = {
    glace: [[480,170],[560,165],[660,150],[760,130],[860,120],[950,110],[1060,130],[1160,155],[1250,180],[700,205],[800,200],[900,195],[1000,195],[1100,200],[1190,205]],
    desert: [[1330,225],[1270,270],[1400,290],[1480,310],[1540,340],[1300,340],[1420,370],[1220,330],[1190,400],[1270,400],[1480,400]],
    foret: [[480,225],[390,265],[560,300],[470,330],[430,400],[620,340],[640,240],[400,480],[340,550],[480,510],[540,580],[700,350]],
    royaume: [[930,290],[850,330],[1000,340],[770,290],[1090,280],[800,390],[930,400],[1060,370],[1130,330]],
    canyon: [[560,430],[660,470],[760,480],[850,510],[940,550],[1000,500],[1080,460],[880,450]],
    plaine: [[680,620],[780,640],[870,620],[980,640],[1080,620],[1180,700],[1240,750],[1120,760],[1040,820],[680,560],[1100,560]],
    port: [[450,710],[560,720],[650,750],[560,790]],
    neon: [[930,750],[820,770],[1040,750],[900,820]],
    casino: [[1340,540],[1230,540],[1440,540],[1340,610],[1340,470]]
  };
  const SOL = {
    glace: ["#f2f8ff", "#dcebfa", "#ffffff"], desert: ["#e0b56c", "#d2a45c", "#ebc683"], foret: ["#3f8a42", "#34783b", "#5a9f48"],
    royaume: ["#79ad4c", "#6a9d48", "#93bd58"], canyon: ["#b87f4a", "#a66f42", "#c9935a"], plaine: ["#8fb74c", "#7ea845", "#a6c65a"],
    port: ["#8d7158", "#7c624d", "#9c8066"], neon: ["#3d4468", "#353b5c", "#474f78"], casino: ["#6b4a5e", "#5d4054", "#7a566a"]
  };
  const NAMES = Object.keys(BIOME);
  const LAVE = [[505,432],[590,448],[645,482],[700,525],[790,560],[870,592],[950,598],[1005,560],[1085,520],[1180,478]];
  const RIVES = [[[1030,248],[1075,300],[1060,345],[1000,385],[925,415],[945,455]], [[850,265],[760,300],[705,315],[730,360]], [[985,620],[1030,660],[1055,700]]];
  const PICS = [[945,142,3.3,2.0],[765,150,2.5,1.75],[1058,150,2.4,1.6],[1118,165,1.8,1.3],[868,142,1.9,1.4],[700,165,1.5,1.25],[1182,172,1.5,1.15],[1240,182,1.0,.95],[818,122,1.4,1.2],[1005,112,1.6,1.3],[640,172,1.1,1.1],[765,205,1.1,.85],[1085,212,1.0,.8],[1128,212,.9,.75],[590,182,.8,.8],[700,208,.9,.75],[1180,212,.9,.7],[835,190,.9,.75],[540,172,.6,.6]];
  const ROCS = [[1290,248,1.6,1],[1342,212,1.7,1.1],[1400,272,2.3,1.5],[1448,262,1.4,.9],[1490,300,1.3,.9],[1245,292,1.3,.9],[1530,322,1,.8],[1225,232,1.1,.9],[1180,352,.9,.8],[1330,362,1,.8],[1460,360,1.1,.8]];
  const SPOT = { volcan: [255,140], glace: [945,185], cite: [228,430], foret: [565,338], royaume: [930,335], desert: [1290,318], canyon: [850,535], casino: [1335,545], port: [556,722], neon: [930,752], plaine: [740,640] };

  let T, K, scene, cam;
  function camera() {
    cam = new T.PerspectiveCamera(30, 16 / 9, 1, 180);
    cam.position.set(0, 27.5, 24.5); cam.lookAt(0, 0, -0.9); cam.updateMatrixWorld();
    return cam;
  }
  function U(px, py, h) {
    const v = new T.Vector3(px / IW * 2 - 1, 1 - py / IH * 2, 0.5).unproject(cam).sub(cam.position), t = ((h === undefined ? TOP : h) - cam.position.y) / v.y;
    return [cam.position.x + v.x * t, cam.position.z + v.z * t];
  }

  function build(THREE_) {
    T = THREE_; K = Continent.kit(T); camera();
    const { lin, mix, step, hash, fbm, noise, mat, glow, put, box, cyl, cone, blob, toLine } = K;
    let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    scene = new T.Scene(); scene.background = lin("#123a5c");
    scene.add(new T.HemisphereLight(0xc4d4ff, 0x40506a, 0.62));
    const key = new T.DirectionalLight(0xffdfb0, 1.3); key.position.set(-15, 22, 9); key.castShadow = true; key.shadow.mapSize.set(8192, 8192);
    Object.assign(key.shadow.camera, { left: -27, right: 27, top: 22, bottom: -20, near: 1, far: 80 }); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; key.shadow.radius = 4; scene.add(key);
    const fill = new T.DirectionalLight(0x8a7cff, 0.42); fill.position.set(14, 9, -6); scene.add(fill);

    /* ---- terre : distance signée aux côtes ---- */
    const ground = (l, h) => l.map((p) => U(p[0], p[1], h)), coast = ground(COAST), volc = ground(VOLC), isles = ISLES.map(([x, y, r]) => U(x, y, 0.5).concat(r));
    const ring = (l) => l.concat([l[0]]), C1 = ring(coast), C2 = ring(volc);
    const inside = (l, x, z) => { let c = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const a = l[i], b = l[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
    const X0 = -27, Z0 = -23, FD = 0.1, FW = 541, FH = 361, field = new Float32Array(FW * FH);
    for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) {
      const x = X0 + i * FD, z = Z0 + j * FD, wx = x + fbm(x * 0.9, z * 0.9) * 0.42, wz = z + fbm(x * 0.9 + 30, z * 0.9) * 0.42;
      const a = toLine(wx, wz, C1) * (inside(coast, wx, wz) ? 1 : -1), b = toLine(wx, wz, C2) * (inside(volc, wx, wz) ? 1 : -1);
      let d = Math.max(a, b); isles.forEach(([ix, iz, r]) => { d = Math.max(d, r - Math.hypot(wx - ix, (wz - iz) * 1.15)); });
      field[j * FW + i] = d;
    }
    const dist = (x, z) => { const u = Math.min(FW - 2, Math.max(0, (x - X0) / FD)), v = Math.min(FH - 2, Math.max(0, (z - Z0) / FD)), i = u | 0, j = v | 0, n = j * FW + i; return mix(mix(field[n], field[n + 1], u - i), mix(field[n + FW], field[n + FW + 1], u - i), v - j); };
    const anchors = []; NAMES.forEach((k) => BIOME[k].forEach((p) => anchors.push([k].concat(U(p[0], p[1])))));
    function biome(x, z) {
      const wx = x + fbm(x * 0.7, z * 0.7) * 1.1, wz = z + fbm(x * 0.7 + 20, z * 0.7) * 1.1, w = {}; let s = 0;
      if (dist(x, z) > -0.5 && !inside(C1, x, z)) { let q = 9; coast.forEach((c) => { q = Math.min(q, Math.hypot(c[0] - x, c[1] - z)); }); if (q > 1.2) return { plaine: 1 }; }
      NAMES.forEach((k) => { w[k] = 0; }); anchors.forEach(([k, ax, az]) => { const e = Math.exp(-3.2 * Math.hypot(wx - ax, (wz - az) * 1.15)); w[k] += e; s += e; });
      NAMES.forEach((k) => { w[k] /= s; }); return w;
    }
    const lave = ground(LAVE), rives = RIVES.map((r) => ground(r)), pics = PICS.map(([x, y, h, r]) => U(x, y).concat(h, r)), rocs = ROCS.map(([x, y, h, r]) => U(x, y).concat(h, r)), V = U(258, 128).concat(2.5, 2.7);
    const at = {}; Object.keys(SPOT).forEach((k) => { at[k] = U(SPOT[k][0], SPOT[k][1], k === "cite" ? 0.2 : TOP); });
    const FLAT = { foret: [1.5, 1.1], royaume: [2.7, 1.35], casino: [3.7, 1.5], port: [3.1, 0.8], neon: [2.8, 1.0] };
    function height(x, z) {
      const d = dist(x, z); if (d < 0) return Math.max(-1.4, d * 3);
      const big = d > 0.9 || inside(C1, x, z) || inside(C2, x, z), n = fbm(x * 0.8, z * 0.8);
      let h = (big ? TOP : 0.55) * step(0, big ? 0.3 : 0.24, d) + n * 0.24 * step(0.15, 0.7, d);
      pics.forEach(([px, pz, ph, pr], i) => { const q = Math.hypot(x - px, z - pz) / pr; if (q < 1) h += ph * Math.pow(1 - q, 1.1) * (1 + noise(x * 2.6 + i, z * 2.6) * 0.34) * step(0, 0.6, d); });
      rocs.forEach(([px, pz, ph, pr], i) => { const q = Math.hypot(x - px, z - pz) / pr; if (q < 1) h += ph * Math.pow(1 - q, 1.1) * (1 + noise(x * 3 + i, z * 3) * 0.5); });
      const v = Math.hypot(x - V[0], z - V[1]); if (v < V[3]) h += V[2] * Math.pow(1 - v / V[3], 1.5) * (1 + noise(x * 2, z * 2) * 0.2); if (v < 0.6) h = Math.min(h, 2.35 + v * 0.8);
      Object.keys(FLAT).forEach((k) => { const f = FLAT[k]; h = mix(h, f[1], step(f[0] + 0.7, f[0], Math.hypot(x - at[k][0], (z - at[k][1]) * 1.25)) * step(0.05, 0.3, d)); });
      const r = toLine(x, z, lave) + noise(x * 2.2, z * 2.2) * 0.07; if (r < 1.3) { const sud = toLine(x, z - 0.5, lave) < toLine(x, z + 0.5, lave); h += (sud ? -0.3 : 0.45) * step(1.3, 0.5, r); h = mix(0.5, h, step(0.34, 0.5, r)); }
      rives.forEach((l) => { const w = toLine(x, z, l); if (w < 0.4) h = mix(Math.min(h, 0.82), h, step(0.14, 0.4, w)); });
      return Math.max(0.05, h);
    }

    const D = 0.13, nx = Math.round(54 / D), nz = Math.round(34.5 / D), P = [], pos = [], col = [], SC = {}; NAMES.forEach((k) => { SC[k] = SOL[k].map(lin); });
    for (let j = 0; j <= nz; j++) { P.push([]); for (let i = 0; i <= nx; i++) { const x = X0 + i * D + (hash(i, j) - .5) * D * .7, z = Z0 + j * D + (hash(j, i + 40) - .5) * D * .7; P[j].push([x, height(x, z), z]); } }
    const A = new T.Vector3(), B = new T.Vector3(), c = new T.Color(), rock = lin("#8b7a70"), ice = lin("#8fc4ec"), gris = lin("#7d8798"), ocre = lin("#a9743f"), brun = lin("#5c443a"), eau = lin("#58c3e6"), jungle = ["#4c9440", "#3d8038", "#68a848"].map(lin), snow = lin("#ffffff");
    function tri(p, q, r) {
      if (Math.max(p[1], q[1], r[1]) < -0.6) return;
      const x = (p[0] + q[0] + r[0]) / 3, y = (p[1] + q[1] + r[1]) / 3, z = (p[2] + q[2] + r[2]) / 3, v = hash(x * 9, z * 9);
      const up = A.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]).cross(B.set(r[0] - p[0], r[1] - p[1], r[2] - p[2])).normalize().y, w = biome(x, z), pick = fbm(x * 1.3, z * 1.3) > 0.12 ? 2 : v > 0.5 ? 0 : 1, isle = inside(C2, x, z);
      c.setRGB(0, 0, 0); let n = 0;
      if (isle) c.copy(jungle[pick]); else { NAMES.forEach((k) => { const s = Math.pow(w[k] || 0, 2); n += s; const g = SC[k][pick]; c.r += g.r * s; c.g += g.g * s; c.b += g.b * s; }); c.multiplyScalar(1 / n); }
      const gl = w.glace || 0, de = w.desert || 0, ca = w.canyon || 0, steep = step(0.9, 0.68, up);
      const cliff = rock.clone().lerp(ice, gl > .5 && y < 1.35 ? 1 : 0).lerp(gris, gl > .5 && y >= 1.35 ? .9 : 0).lerp(ocre, Math.max(de, ca));
      c.lerp(cliff, steep * (gl > .5 && y > 1.35 ? step(0.62, 0.4, up) : 1));
      if (gl > .5 && y > 3.6) c.lerp(snow, .6);
      const dv = Math.hypot(x - V[0], z - V[1]); if (dv < 1.5) c.lerp(brun, step(1.5, .9, dv + noise(x * 2, z * 2) * .2));
      if (rives.some((l) => toLine(x, z, l) < .2)) c.copy(eau);
      c.multiplyScalar(.93 + v * .14); [p, q, r].forEach((t) => { pos.push(t[0], t[1], t[2]); col.push(c.r, c.g, c.b); });
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = P[j][i], b = P[j][i + 1], e = P[j + 1][i], f = P[j + 1][i + 1]; if ((i + j) % 2) { tri(a, e, b); tri(b, e, f); } else { tri(a, e, f); tri(a, f, b); } }
    const geo = new T.BufferGeometry(); geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); geo.setAttribute("color", new T.Float32BufferAttribute(col, 3)); geo.computeVertexNormals();
    const land = new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .92 })); land.castShadow = land.receiveShadow = true; scene.add(land);

    /* ---- mer ---- */
    const SW = 2400, SH = 1700, sx = -48, sz = -45, k = 96 / SW, cv = document.createElement("canvas"); cv.width = SW; cv.height = SH;
    const g2 = cv.getContext("2d"), im = g2.createImageData(SW, SH), M1 = [20, 72, 118], M2 = [32, 124, 166], M3 = [92, 214, 214], M4 = [64, 222, 216];
    for (let j = 0; j < SH; j++) for (let i = 0; i < SW; i++) {
      const x = sx + i * k, z = sz + j * k, far = x < X0 || x > X0 + 54 || z < Z0 || z > Z0 + 36, m = far ? -9 : dist(x, z), n = fbm(x * .35, z * .6), q = (j * SW + i) * 4;
      const a = step(-2.6, -.7, m + n * .5), b = step(-.75, -.05, m + n * .12), lag = step(3.9, 1.6, Math.hypot(x - at.cite[0], (z - at.cite[1] - .6) * 1.05) + n * .7), wob = noise(x * 1.6, z * 1.6) * .07, foam = m > -.1 + wob * .6 ? .85 : Math.abs(m + .34 + wob) < .028 ? .45 : 0;
      for (let t = 0; t < 3; t++) { let v = mix(mix(mix(M1[t], M2[t], a), M3[t], b), M4[t], lag * .8) + n * 9; if (foam) v = mix(v, 245, foam); im.data[q + t] = v; } im.data[q + 3] = 255;
    }
    g2.putImageData(im, 0, 0); const tex = new T.CanvasTexture(cv); tex.encoding = T.sRGBEncoding; tex.anisotropy = 8;
    const sea = new T.Mesh(new T.PlaneGeometry(96, 68), new T.MeshBasicMaterial({ map: tex, toneMapped: false })); sea.rotation.x = -Math.PI / 2; sea.position.set(0, 0, -11); scene.add(sea);
    const dark = new T.Mesh(new T.PlaneGeometry(80, 60), new T.ShadowMaterial({ opacity: .28, color: 0x031a30 })); dark.rotation.x = -Math.PI / 2; dark.position.y = .01; dark.receiveShadow = true; scene.add(dark);

    /* ---- lumières douces ---- */
    const hc = document.createElement("canvas"); hc.width = hc.height = 128; const hg = hc.getContext("2d"), gr = hg.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(.35, "rgba(255,255,255,.35)"); gr.addColorStop(1, "rgba(255,255,255,0)"); hg.fillStyle = gr; hg.fillRect(0, 0, 128, 128);
    const ht = new T.CanvasTexture(hc);
    const halo = (p, x, y, z, s, color, o) => { const q = new T.Sprite(new T.SpriteMaterial({ map: ht, color: lin(color), transparent: true, opacity: o || .5, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false })); q.position.set(x, y, z); q.scale.set(s, s, 1); p.add(q); return q; };
    const place = (id, y, s) => { const g = new T.Group(); g.position.set(at[id][0], y, at[id][1]); g.scale.setScalar(s || 1); scene.add(g); return g; };
    const spot = (px, py, s, y) => { const g = new T.Group(), p = U(px, py, y === undefined ? TOP : y); g.position.set(p[0], y === undefined ? Math.max(0, height(p[0], p[1])) : y, p[1]); g.scale.setScalar(s || 1); scene.add(g); return g; };
    const ringRoad = (g, r, w, color, y) => { const m = put(g, new T.RingGeometry(r - w / 2, r + w / 2, 64), glow(color), 0, y, 0, { r: [-Math.PI / 2, 0, 0] }); return m; };
    function trail(l, w, color, lift) { const cu = new T.CatmullRomCurve3(l.map(([x, z]) => new T.Vector3(x, 0, z))), n = Math.ceil(cu.getLength() / .09); for (let i = 0; i <= n; i++) { const p = cu.getPointAt(i / n), t = cu.getTangentAt(i / n); put(scene, new T.BoxGeometry(w * (.8 + hash(i, 3) * .4), .05, .14), glow(color), p.x, height(p.x, p.z) + (lift || .03), p.z, { r: [0, Math.atan2(t.x, t.z), 0] }); } }
    /* tour : corps sombre, bandes lumineuses devant, liseré en haut */
    function tower(g, x, z, w, h, body, light, o) {
      o = o || {}; box(g, w, h, w, body, x, 0, z); box(g, w * 1.1, .05, w * 1.1, glow(light), x, h, z); if (o.top !== 0) box(g, w * .55, h * .14, w * .55, body, x, h + .05, z);
      const n = o.n || 2; for (let i = 0; i < n; i++) box(g, w * .16, h * .8, .03, glow(o.alt && i % 2 ? o.alt : light), x - w * .28 + i * w * .56 / Math.max(1, n - 1), h * .1, z + w / 2 + .01);
      for (let y = .18; y < h - .12; y += .24) box(g, w * .2, .07, .03, glow(o.win || "#ffe3a0"), x, y, z + w / 2 + .01);
    }
    function panel(g, x, y, z, w, h, color, bg, r) { const q = new T.Group(); q.position.set(x, y, z); q.rotation.y = r || 0; g.add(q); box(q, w, h, .07, bg || "#221a40", 0, 0, 0); [[0, 0, w, .04], [0, h - .04, w, .04]].forEach(([a, b, c, d]) => box(q, c, d, .09, glow(color), a, b, 0)); [-1, 1].forEach((s) => box(q, .04, h, .09, glow(color), s * w / 2, 0, 0)); return q; }

    /* ---- volcan ---- */
    put(scene, new T.CircleGeometry(.62, 18), glow("#ff7a2a"), V[0], 2.6, V[1], { r: [-Math.PI / 2, 0, 0] }); put(scene, new T.ConeGeometry(.2, .9, 6), glow("#ffc04a"), V[0], 2.95, V[1]); halo(scene, V[0], 3.1, V[1], 4, "#ff7a2a", .75);
    [[[0, .3], [.25, 1.0], [.1, 1.6], [.5, 2.3]], [[-.3, .3], [-.7, .9], [-.75, 1.5]], [[.35, .2], [.9, .7], [1.1, 1.2]]].forEach((l) => trail(l.map(([x, z]) => [V[0] + x, V[1] + z]), .15, "#ff8a30", .04));
    [[.1, 3.7, .32], [.5, 4.1, .42], [1.1, 4.4, .5]].forEach(([x, y, r]) => blob(scene, r, "#7c7285", V[0] + x, y, V[1] - .2, .8).castShadow = false);

    /* ---- glace : blocs flottants, cascade gelée, village ---- */
    [[590,82,1.5],[524,118,1.25],[695,42,1.1],[1222,60,1.35],[1295,124,.8],[632,92,.4],[1140,70,.35],[555,62,.3]].forEach(([x, y, s]) => { const g = spot(x, y, s, 3.2); g.rotation.y = x; cyl(g, .68, .76, .22, 6, "#ffffff", 0, 0, 0); cyl(g, .5, .7, .36, 6, "#bfe2fb", 0, -.36, 0); cyl(g, .06, .5, .9, 6, "#8cc6f2", 0, -1.25, 0); [[.4, .2], [-.38, .1], [.05, .42]].forEach(([a, b]) => cone(g, .15, .75, 5, "#a8d6f7", a, -.95, b, { r: [Math.PI, 0, 0] })); });
    for (let i = 0; i < 26; i++) { const q = U(760 + i * 13, 236 + Math.sin(i * .9) * 5), y = height(q[0], q[1]); cyl(scene, .1, .24, .55 + hash(i, 2) * .5, 5, i % 2 ? "#9fd4f6" : "#c4e6fb", q[0], y - .15, q[1]); }

    /* ---- cité engloutie ---- */
    { const g = place("cite", 0, 1.12), b = ["#1f5563", "#27697a", "#194754"], cy = "#4ff5ea";
      cyl(g, 2.3, 2.1, .25, 18, "#1b4a58", 0, -.05, 0); cyl(g, 1.5, 1.35, .3, 14, "#236070", 0, .2, -.1); ringRoad(g, 2.02, .07, cy, .22);
      const spire = (x, z, r, h, i) => { cyl(g, r * 1.15, r, h, 6, b[i % 3], x, .1, z); cyl(g, r * 1.3, r * 1.3, .08, 6, glow(cy), x, h * .72, z); cone(g, r * 1.3, h * .5, 6, "#2f8796", x, h + .1, z); put(g, new T.OctahedronGeometry(.07), glow("#c8fffa"), x, h * 1.5 + .14, z); box(g, r * .5, h * .35, .04, glow(cy), x, .3, z + r * 1.02); };
      spire(0, -.45, .36, 2.5, 0); [[-.62, -.3, .24, 1.75], [.62, -.3, .24, 1.8], [-1.1, .1, .22, 1.25], [1.1, .1, .22, 1.35], [-.4, .35, .2, 1.3], [.42, .35, .2, 1.25], [-1.6, -.5, .2, .95], [1.65, -.45, .2, 1.05], [-1.65, .6, .18, .7], [1.6, .7, .18, .75], [-.9, -1.1, .2, 1.5], [.9, -1.1, .2, 1.45]].forEach((s, i) => spire(...s, i));
      box(g, 1.2, .55, .5, b[1], 0, .2, 1.15); [-.26, 0, .26].forEach((x) => { box(g, .07, x ? .36 : .62, .05, glow("#b4fff8"), x, x ? .78 : .55, 1.43); cone(g, .09, .16, 4, glow("#b4fff8"), x, x ? 1.12 : 1.16, 1.43); }); box(g, .6, .07, .05, glow("#b4fff8"), 0, .74, 1.43);
      halo(g, 0, 1.2, .8, 5.6, cy, .34); halo(g, 0, 3.9, -.4, 1.5, cy, .7);
      const h = spot(275, 500, .62, 0); cyl(h, 1.5, 1.4, .2, 12, "#1b4a58", 0, 0, 0); [[0, 0, .3, 1.6], [-.7, .2, .22, 1], [.7, .1, .22, 1.1], [.2, .8, .2, .7]].forEach(([x, z, r, t]) => { cyl(h, r * 1.1, r, t, 6, b[1], x, .1, z); cone(h, r * 1.3, t * .5, 6, "#2f8796", x, t + .1, z); box(h, r * .5, t * .4, .04, glow(cy), x, .3, z + r); }); halo(h, 0, .8, .5, 3.6, cy, .3);
      const bridge = (a, b2) => { const p = U(a[0], a[1], .5), q = U(b2[0], b2[1], .5), l = Math.hypot(q[0] - p[0], q[1] - p[1]), o = new T.Group(); o.position.set((p[0] + q[0]) / 2, .42, (p[1] + q[1]) / 2); o.rotation.y = Math.atan2(q[0] - p[0], q[1] - p[1]); scene.add(o); box(o, .22, .07, l, "#8a6a4a", 0, 0, 0); for (let i = 0; i < l / .6; i++) box(o, .28, .5, .08, "#5b4634", 0, -.48, -l / 2 + .3 + i * .6); };
      bridge([318, 412], [392, 400]); bridge([318, 510], [395, 505]); bridge([190, 505], [100, 520]); }

    /* ---- forêt : l'arbre-monde ---- */
    { const g = place("foret", 1.1, 1.06), marks = {}; K.foret(g, marks); put(g, new T.TorusGeometry(.3, .045, 6, 20), glow("#7dffb0"), 0, .42, .62, { s: [1, 1.2, 1] }); halo(g, 0, .5, .9, 2.3, "#5cff9c", .75);
      [[462,440],[448,418],[486,478],[508,470],[700,372],[718,384],[580,598],[455,470],[620,560]].forEach(([x, y], i) => { const q = U(x, y), s = .6 + hash(i, 1) * .4; cone(scene, .42 * s, 1.5 * s, 5, i % 2 ? "#77748a" : "#686578", q[0], height(q[0], q[1]) - .1, q[1], { r: [.06, i, -.05] }); cone(scene, .3 * s, .9 * s, 5, "#87849a", q[0] + .35 * s, height(q[0], q[1]) - .1, q[1] + .15); });
      [[412,290],[430,365],[408,345]].forEach(([x, y]) => { const q = U(x, y), h = height(q[0], q[1]); cone(scene, .13, .36, 5, glow("#ff9a3a"), q[0], h, q[1]); halo(scene, q[0], h + .25, q[1], 1, "#ff8a30", .7); }); }

    /* ---- royaume ---- */
    { const g = place("royaume", 1.35, 1.04); K.royaume(g, {});
      const st = "#dccfe8", rf = "#6a45c8"; const t = (x, z, r, h) => { cyl(g, r * 1.1, r, h, 8, st, x, 0, z); cone(g, r * 1.35, h * .42, 8, rf, x, h, z); box(g, .08, .18, .04, glow("#ffd98a"), x, h * .6, z + r); };
      [[-1.95, -.9, .2, 1.3], [1.95, -.9, .2, 1.4], [-2.15, .5, .17, .95], [2.15, .4, .17, 1], [0, -1.35, .3, 2.9], [-.75, -1.35, .2, 2.1], [.75, -1.35, .2, 2.2]].forEach((a) => t(...a));
      for (let i = 0; i < 28; i++) { const a = -1.9 + i / 27 * 3.8, x = Math.sin(a) * 2.7, z = Math.cos(a) * 2.05; box(g, .34, .38, .14, i % 2 ? st : "#c8b9da", x, -.05, z, { r: [0, a * .9, 0] }); if (i % 7 === 3) { cyl(g, .15, .14, .7, 8, st, x, -.05, z); cone(g, .2, .3, 8, rf, x, .65, z); } }
      put(g, new T.OctahedronGeometry(.12), glow("#9fd0ff"), 0, 4.35, -1.35, { s: [1, 2, 1] }); halo(g, 0, 4.3, -1.3, 1.5, "#8fc4ff", .7); }

    /* ---- désert : crâne, ruines ---- */
    { const g = spot(1394, 318, 1.15), os = "#f0dfb4", no = "#3a2818"; g.position.y = 1.2; put(g, new T.IcosahedronGeometry(.62, 1), mat(os), 0, .78, 0, { s: [1, .95, .9] }); box(g, .62, .36, .5, os, 0, .05, .2); [-.24, .24].forEach((x) => put(g, new T.IcosahedronGeometry(.19, 0), mat(no), x, .78, .46)); put(g, new T.ConeGeometry(.09, .2, 3), mat(no), 0, .52, .55); for (let i = -2; i < 3; i++) box(g, .035, .17, .04, no, i * .11, .08, .46);
      const ru = (px, py, s) => { const r = spot(px, py, s); [[-.7, 0, 1.1], [-.35, -.1, 1.5], [0, 0, .8], [.35, -.1, 1.25], [.7, 0, .65]].forEach(([x, z, h], i) => { box(r, .26, h, .26, i % 2 ? "#a88558" : "#96754c", x, -.05, z); box(r, .32, .1, .32, "#c09a66", x, h - .05, z); }); box(r, 1.1, .14, .24, "#b08c5c", -.15, .55, -.1); box(r, .3, .2, .4, "#96754c", .5, 0, .5, { r: [0, .6, .2] }); };
      ru(1278, 330, .95); ru(1190, 395, .7); ru(1430, 385, .7); ru(1150, 350, .55); }

    /* ---- canyon ---- */
    { trail(lave, .74, "#ff7a22", .04); trail(lave, .3, "#ffd060", .07); lave.forEach((p, i) => halo(scene, p[0], .8, p[1], 2.5, "#ff6a1e", i % 2 ? .5 : .4));
      [[840,490],[862,478],[880,500],[905,505],[820,505]].forEach(([x, y], i) => { const q = U(x, y); cone(scene, .4, 1.1 + hash(i, 5) * .7, 5, i % 2 ? "#8c5d3c" : "#7a4f36", q[0], height(q[0], q[1]) - .1, q[1], { r: [0, i, .05] }); });
      const e = U(640, 440), eh = height(e[0], e[1]); cone(scene, .6, .6, 7, "#5c4038", e[0], eh - .05, e[1]); cone(scene, .16, .5, 5, glow("#ffb040"), e[0], eh + .5, e[1]); halo(scene, e[0], eh + .7, e[1], 2, "#ff7a2a", .8); [[0, 1.3, .25], [.25, 1.75, .35], [.05, 2.25, .42]].forEach(([x, y, r]) => blob(scene, r, "#6d6470", e[0] + x, eh + y, e[1] - .1).castShadow = false);
      [[780,556],[1040,545]].forEach(([x, y], i) => { const q = U(x, y), o = new T.Group(); o.position.set(q[0], 1.3, q[1]); o.rotation.set(-.22, i ? -.5 : .5, 0, "YXZ"); scene.add(o); box(o, .3, .08, 1.7, "#a87a48", 0, 0, 0); [-1, 1].forEach((s) => box(o, .04, .16, 1.7, "#7a5634", s * .15, .06, 0)); }); }

    /* ---- cité du jeu ---- */
    { const g = place("casino", 1.5, .9), or = "#f0b23c", mg = "#ff4fb4", vi = "#9a5cff", body = ["#3a2350", "#45295a", "#2f1d46"];
      cyl(g, 3.75, 3.6, .2, 40, "#4a2f4a", 0, -.12, .1); ringRoad(g, 3.35, .09, vi, .12).position.z = .1; ringRoad(g, 2.75, .06, mg, .12).position.z = .1;
      /* roulette */
      const r = new T.Group(); r.position.set(-.55, 0, 1.05); g.add(r); cyl(r, 1.55, 1.5, .35, 36, "#7a4a2c", 0, 0, 0); cyl(r, 1.5, 1.45, .12, 36, or, 0, .35, 0); ringRoad(r, 1.38, .1, "#ffc8f0", .485);
      for (let i = 0; i < 24; i++) { const s = new T.Mesh(new T.RingGeometry(.75, 1.28, 3, 1, i / 24 * PI2, PI2 / 24), glow(i === 0 ? "#3fdc86" : i % 2 ? "#e0305c" : "#2a1838")); s.rotation.x = -Math.PI / 2; s.position.y = .49; r.add(s); }
      cyl(r, .75, .62, .14, 24, or, 0, .47, 0); cyl(r, .5, .5, .05, 20, "#2f7a52", 0, .6, 0); cone(r, .14, .4, 8, or, 0, .62, 0); [0, 1].forEach((i) => box(r, .8, .05, .07, or, 0, .7, 0, { r: [0, i * Math.PI / 2 + .4, 0] }));
      /* tour d'or */
      const t = new T.Group(); t.position.set(.25, 0, -1.0); g.add(t); [[1.35, .3, 0], [1.1, .28, .3], [.85, .26, .58]].forEach(([q, h, y], i) => { cyl(t, q, q * .95, h, 28, i % 2 ? "#8a5632" : "#6e4436", 0, y, 0); const m = put(t, new T.TorusGeometry(q, .035, 6, 40), glow(i % 2 ? mg : "#ffd070"), 0, y + h, 0, { r: [Math.PI / 2, 0, 0] }); m.castShadow = false; });
      cyl(t, .46, .4, 2.3, 10, "#7c3a50", 0, .84, 0); for (let i = 0; i < 10; i++) { const a = i / 10 * PI2; box(t, .06, 2.1, .03, glow(i % 2 ? mg : "#ffce6a"), Math.sin(a) * .43, .94, Math.cos(a) * .43, { r: [0, a, 0] }); } cyl(t, .52, .48, .14, 10, or, 0, 3.1, 0); cone(t, .4, .5, 10, or, 0, 3.24, 0); cone(t, .05, .7, 5, glow("#ffe9a8"), 0, 3.6, 0); halo(t, 0, 2.2, .5, 4.6, "#ff9a4a", .4);
      [[-2.1, -1.2, .5, 2.0, mg], [-1.5, -1.7, .45, 2.4, vi], [-2.75, -.5, .42, 1.3, "#4fc8ff"], [1.65, -1.5, .5, 2.2, vi], [2.25, -.9, .48, 2.5, mg], [2.85, -.1, .42, 1.5, "#4fc8ff"], [1.6, .15, .4, 1.1, or], [-2.9, .6, .38, .9, mg], [2.7, .9, .4, 1.0, vi], [1.5, 1.7, .36, .8, mg], [-2.1, 2.2, .34, .6, "#4fc8ff"], [.9, 2.5, .34, .55, vi], [-1.05, -2.1, .55, 1.7, or], [.95, -2.2, .55, 1.9, mg], [0, -2.6, .6, 1.5, vi], [-3.2, .05, .45, 1.1, vi], [-2.5, 1.45, .5, .8, or], [1.15, -.55, .4, 1.5, "#4fc8ff"], [-1.1, -1.0, .42, 1.6, mg], [2.1, .45, .5, 1.3, vi], [3.2, .5, .42, 1.1, mg], [-1.3, 2.75, .45, .5, mg], [-.3, 2.95, .45, .45, or], [2.1, 2.3, .45, .6, "#4fc8ff"], [-1.9, -2.0, .5, 1.5, "#4fc8ff"], [1.8, -2.2, .5, 1.6, or]].map((a) => [a[0], a[1], a[2] * 1.15, a[3], a[4]]).forEach(([x, z, w, h, l], i) => tower(g, x, z, w, h, body[i % 3], l, { alt: i % 2 ? "#ffd070" : null }));
      panel(g, -2.35, 1.5, -.85, .8, .5, mg, "#5a1f58", .2); panel(g, 1.9, .2, 1.0, .9, .5, "#4fc8ff", "#1d2a62", -.2);
      /* grand A en néon */
      const n = new T.Group(); n.position.set(2.15, .55, 1.75); g.add(n); [-1, 1].forEach((s) => box(n, .09, 1.15, .09, glow("#ff7ccc"), s * .24, 0, 0, { r: [0, 0, s * .42] })); box(n, .42, .08, .09, glow("#ff7ccc"), 0, .38, 0); halo(n, 0, .6, .2, 2.2, mg, .7);
      /* cartes et dés en l'air */
      [[-1.0, 3.5, -1.5, -.2, "#d8304f"], [1.3, 3.75, -1.6, .2, "#2a2034"], [3.1, 2.6, -1.0, .3, "#d8304f"]].forEach(([x, y, z, a, q]) => { const k2 = new T.Group(); k2.position.set(x, y, z); k2.rotation.set(-.25, a, a * .6); g.add(k2); box(k2, .6, .86, .05, "#fff8ea", 0, -.43, 0); put(k2, new T.OctahedronGeometry(.17), mat(q), 0, 0, .03, { s: [1, 1.3, .2] }); [[-.2, .3], [.2, -.3]].forEach(([u, v]) => put(k2, new T.OctahedronGeometry(.06), mat(q), u, v, .03, { s: [1, 1.3, .3] })); });
      [[-3.0, 2.5, -1.3], [2.3, 3.5, -1.9]].forEach(([x, y, z]) => { const k2 = new T.Group(); k2.position.set(x, y, z); k2.rotation.set(.5, .6, .2); g.add(k2); box(k2, .46, .46, .46, "#fff8ea", 0, -.23, 0); [[-.11, .11], [.11, -.11], [0, 0]].forEach(([u, v]) => put(k2, new T.SphereGeometry(.045, 6, 5), mat("#2a2034"), u, v, .23)); [[-.1, -.1], [.1, .1]].forEach(([u, v]) => put(k2, new T.SphereGeometry(.045, 6, 5), mat("#d8304f"), u, .23, v)); });
      halo(g, 0, .9, .9, 7.4, mg, .22); }

    /* ---- port des machines ---- */
    { const g = place("port", .8, .88), br = ["#8a5c3c", "#9a6a46", "#74503a", "#a87850"], me = "#b9b2b4", no = "#4a3a38", or = "#ffb14a";
      cyl(g, 3.3, 3.1, .14, 12, "#6c5646", 0, -.08, -.15).scale.z = .88;
      for (let i = 0; i < 62; i++) { const a = hash(i, 7) * PI2, q = Math.sqrt(hash(i, 8)) * 3.1, x = Math.sin(a) * q * 1.1, z = Math.cos(a) * q * .78, w = .42 + hash(i, 9) * .45, d = .4 + hash(i, 4) * .3, h = (.35 + hash(i, 5) * .75) * (z < -.3 ? 1.35 : 1); box(g, w, h, d, br[i % 4], x, 0, z); box(g, w * 1.1, .08, d * 1.1, i % 3 ? me : no, x, h, z); box(g, w * .5, .1, .03, glow(or), x, h * .5, z + d / 2 + .01); if (i % 4 === 0) box(g, .16, .2, .16, no, x + .1, h, z); }
      [[-1.7, -1.5, 2.6], [-1.1, -1.7, 2.1], [-.5, -1.6, 2.4], [1.9, -1.4, 2.0], [.2, -1.9, 1.7]].forEach(([x, z, h], i) => { cyl(g, .2, .14, h, 8, i % 2 ? "#7a4f38" : "#5e4438", x, 0, z); cyl(g, .18, .18, .1, 8, or, x, h * .8, z); cyl(g, .17, .17, .12, 8, no, x, h, z); [[.1, .4, .2], [.35, .8, .28], [.7, 1.2, .36]].forEach(([a, b, r]) => { if (i % 2 === 0) blob(g, r, "#a59aa4", x + a, h + b, z).castShadow = false; }); });
      /* tour horloge */
      cyl(g, .42, .34, 2.1, 8, "#8a5c3c", .95, 0, -.9); cyl(g, .5, .5, .14, 8, "#c98b4a", .95, 2.1, -.9); cyl(g, .34, .3, .5, 8, "#a87850", .95, 2.24, -.9); cone(g, .42, .55, 8, "#5f8a80", .95, 2.74, -.9); put(g, new T.CircleGeometry(.2, 16), glow("#ffe3a0"), .95, 1.7, -.5);
      const crane = (x, z, r, s) => { const c2 = new T.Group(); c2.position.set(x, 0, z); c2.rotation.y = r; c2.scale.setScalar(s); g.add(c2); [-.2, .2].forEach((a) => box(c2, .09, 1.5, .09, "#c26a34", a, 0, 0)); for (let y = .2; y < 1.5; y += .3) box(c2, .45, .05, .05, "#c26a34", 0, y, 0); box(c2, 2.3, .1, .12, "#d87a3a", .55, 1.5, 0); box(c2, .3, .3, .3, no, -.5, 1.3, 0); cyl(c2, .015, .015, .8, 4, no, 1.5, .72, 0); box(c2, .3, .22, .3, "#5f8a80", 1.5, .5, 0); }; crane(-3.3, -.6, 2.7, 1); crane(3.1, -.7, .25, 1.1); crane(-2.3, 1.9, 3.6, .8);
      const gear = (x, y, z, r, c2) => { const q = new T.Group(); q.position.set(x, y, z); g.add(q); put(q, new T.CylinderGeometry(r, r, .1, 16), mat(c2), 0, 0, 0, { r: [Math.PI / 2, 0, 0] }); for (let i = 0; i < 8; i++) { const a = i / 8 * PI2; box(q, r * .35, r * .35, .1, c2, Math.sin(a) * r * 1.08, Math.cos(a) * r * 1.08 - r * .17, 0); } put(q, new T.CylinderGeometry(r * .35, r * .35, .12, 10), mat(no), 0, 0, .01, { r: [Math.PI / 2, 0, 0] }); }; gear(-.2, .75, 1.9, .42, "#d89a48"); gear(.5, .55, 1.95, .28, "#b9b2b4");
      [[-3.6, 1.1, .5], [-2.6, 2.7, .3], [-.8, 3.2, .1], [1.0, 3.4, -.2]].forEach(([x, z, a]) => { const q = new T.Group(); q.position.set(x, -.55, z); q.rotation.y = a; g.add(q); box(q, .6, .09, 1.9, "#9a7048", 0, 0, 0); for (let i = 0; i < 4; i++) [-1, 1].forEach((s) => box(q, .07, .5, .07, "#5b4634", s * .26, -.4, -.8 + i * .5)); box(q, .25, .22, .25, i2(x), .1, .09, .3); });
      function i2(x) { return x > 0 ? "#5f8a80" : "#c26a34"; } halo(g, 0, .7, .8, 5.6, or, .17); }

    /* ---- cité néon ---- */
    { const g = place("neon", 1.0, .78), cy = "#45e6ff", vi = "#b06cff", body = ["#27305c", "#2f3a6c", "#212850"];
      cyl(g, 3.55, 3.35, .2, 32, "#2b3260", 0, -.12, 0); ringRoad(g, 3.1, .08, vi, .12);
      cyl(g, 1.25, 1.15, .18, 32, "#2f3a6c", 0, .05, .55); [1.05, .72, .4].forEach((r, i) => { ringRoad(g, r, .07, i === 1 ? vi : cy, .25).position.z = .55; }); cyl(g, .14, .05, 1.3, 8, glow("#b8f8ff"), 0, .2, .55); halo(g, 0, .7, .7, 3.4, cy, .7);
      tower(g, 0, -1.3, .62, 3.0, body[0], cy, { n: 3 }); cone(g, .1, .9, 5, glow("#d8fbff"), 0, 3.4, -1.3); halo(g, 0, 3.7, -1.2, 1.8, cy, .6);
      [[-.75, -1.5, .42, 2.0, vi], [.78, -1.5, .44, 2.2, cy], [-1.5, -1.3, .48, 1.7, cy], [1.5, -1.25, .46, 1.75, vi], [-2.15, -.7, .5, 1.4, vi], [-2.75, .1, .42, 1.0, cy], [2.85, -.5, .4, 1.3, cy], [-1.9, .3, .42, 1.1, cy], [1.75, .5, .4, .9, vi], [-2.3, 1.2, .4, .7, vi], [-1.3, 1.7, .38, .65, cy], [-.45, 2.0, .36, .6, vi], [.45, 2.0, .36, .62, cy], [1.3, 1.65, .38, .6, vi], [2.4, 1.1, .4, .75, cy], [-1.1, -2.1, .5, 1.5, vi], [0, -2.3, .55, 1.9, cy], [1.1, -2.1, .5, 1.6, cy], [-1.9, -1.9, .5, 1.25, cy], [1.95, -1.9, .5, 1.3, vi], [-2.6, -1.1, .45, 1.1, cy], [-1.35, -.55, .46, 1.35, vi], [1.3, -.5, .44, 1.3, cy], [-2.95, .65, .45, .7, vi], [2.95, .5, .45, .9, vi], [-1.8, 2.2, .5, .5, cy], [-.9, 2.5, .5, .48, vi], [0, 2.65, .5, .5, cy], [.9, 2.5, .5, .46, vi], [1.85, 2.15, .5, .5, cy], [-2.7, 1.75, .45, .5, cy], [2.75, 1.7, .45, .55, vi], [-1.75, 1.05, .4, .75, vi], [1.8, 1.1, .4, .7, cy]].map((a) => [a[0], a[1], a[2] * 1.15, a[3], a[4]]).forEach(([x, z, w, h, l], i) => tower(g, x, z, w, h, body[i % 3], l, { alt: i % 2 ? vi : cy, win: "#bfe9ff" }));
      const q = panel(g, 2.2, .5, -.5, 1.5, .85, vi, "#2a1f66", -.2); put(q, new T.TorusGeometry(.24, .04, 6, 24), glow("#e0b8ff"), .25, .42, .06); [0, .14, .28].forEach((y) => box(q, .5, .05, .03, glow(cy), -.38, .28 + y, .05)); panel(g, -2.9, .2, .9, .8, .55, cy, "#16306a", .35);
      halo(g, 0, .9, .8, 7, "#5a7cff", .25); }

    /* ---- plaine : hameaux et ruines ---- */
    [[740,645],[835,612],[655,600],[1050,612],[1185,725],[1230,765],[540,545],[700,560]].forEach(([x, y], i) => { const g = spot(x, y, .8); [[0, 0], [.5, .2], [-.45, .25]].forEach(([a, b], j) => { const h = .3 + hash(i, j) * .4; box(g, .32, h, .32, i % 2 ? "#b8ab98" : "#e6d8c0", a, -.05, b); put(g, new T.ConeGeometry(.3, .28, 4), mat(i % 2 ? "#8a7c6e" : "#c4643c"), a, h + .09, b, { r: [0, Math.PI / 4, 0] }); }); });

    /* ---- chutes d'eau ---- */
    [[262,222,1],[425,604,.9],[1172,612,1.1],[925,838,1],[965,840,.9],[612,824,.9]].forEach(([px, py, w]) => { const q = U(px, py); let z = q[1] - .8; while (dist(q[0], z) > .02 && z < q[1] + 2) z += .04; const g = new T.Group(); g.position.set(q[0], 0, z + .05); scene.add(g); [-.14, 0, .14].forEach((x, i) => box(g, .13 * w, 1.05 - i * .03, .09, glow(i === 1 ? "#f2fdff" : "#a9e6f7"), x * w, 0, i * .01)); halo(g, 0, .08, .2, 1, "#dff8ff", .6); });

    /* ---- chemins ---- */
    const ROADS = [[[575,362],[660,372],[760,372],[840,378]],[[1030,385],[1110,392],[1190,372],[1268,350]],[[930,405],[900,440],[800,520],[775,575],[745,635]],[[745,650],[700,660],[640,665]],[[745,650],[820,655],[890,672],[925,690]],[[960,690],[1040,640],[1110,600],[1180,590]],[[560,362],[500,400],[440,450],[420,510]],[[940,262],[945,240],[945,215]]].map((r) => ground(r));
    ROADS.forEach((l) => { const cu = new T.CatmullRomCurve3(l.map(([x, z]) => new T.Vector3(x, 0, z))), n = Math.floor(cu.getLength() / .34); for (let i = 0; i <= n; i++) { const p = cu.getPointAt(i / n), t = cu.getTangentAt(i / n), h = height(p.x, p.z); if (toLine(p.x, p.z, lave) < .5) continue; box(scene, .13, .06, .22, "#fff3cf", p.x, h + .01, p.z, { r: [0, Math.atan2(t.x, t.z), 0] }); } });

    /* ---- végétation ---- */
    function trees(ge, color, list) { const m = new T.InstancedMesh(ge, new T.MeshStandardMaterial({ flatShading: true, roughness: .9 }), list.length), M = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0); list.forEach((t, i) => { M.compose(new T.Vector3(t[0], t[1], t[2]), q.setFromAxisAngle(up, t[4]), new T.Vector3(t[3], t[3] * t[5], t[3])); m.setMatrixAt(i, M); m.setColorAt(i, lin(color[i % color.length]).multiplyScalar(.88 + t[6] * .24)); }); m.castShadow = m.receiveShadow = true; scene.add(m); }
    const pines = [], rounds = [], lilac = [], cactus = [], firs = [], palms = [];
    for (let i = 0; i < 26000; i++) {
      const x = X0 + rnd() * 54, z = Z0 + rnd() * 34, d = dist(x, z), dens = fbm(x * .7 + 8, z * .7), roll = rnd(); if (d < .32) continue;
      const y = height(x, z); if (y < .35 || Math.abs(height(x + .2, z) - y) + Math.abs(height(x, z + .2) - y) > .26) continue;
      if (Object.keys(FLAT).some((q) => Math.hypot(x - at[q][0], (z - at[q][1]) * 1.25) < FLAT[q][0] + .1) || ROADS.some((p) => toLine(x, z, p) < .32) || rives.some((p) => toLine(x, z, p) < .3) || toLine(x, z, lave) < .75) continue;
      const t = [x, y - .03, z, .17 + rnd() * .1, rnd() * 6, .9 + rnd() * .5, rnd()]; if (inside(C2, x, z)) { if (Math.hypot(x - V[0], z - V[1]) > 1.5 && roll < .8) (roll < .22 ? palms : rounds).push(t); continue; }
      const w = biome(x, z); if (w.foret > .5) { if (dens > -.3) (roll < .55 ? pines : roll < .9 ? rounds : []).push(t); } else if (w.royaume > .5) { if (dens > -.02) (roll < .38 ? lilac : roll < .7 ? pines : []).push(t); } else if (w.plaine > .5) { if (dens > .14) (roll < .5 ? pines : rounds).push(t); } else if (w.desert > .5) { if (roll < .07) cactus.push(t); } else if (w.glace > .5) { if (dens > .2 && y < 1.5 && roll < .25) firs.push(t); } else if (w.canyon > .5) { if (roll < .05) cactus.push(t); }
    }
    const merge = (l) => { const p = []; l.forEach((g) => { const q = (g.index ? g.toNonIndexed() : g).attributes.position.array; for (let i = 0; i < q.length; i++) p.push(q[i]); }); const o = new T.BufferGeometry(); o.setAttribute("position", new T.Float32BufferAttribute(p, 3)); o.computeVertexNormals(); return o; };
    const pine = merge([new T.ConeGeometry(.85, 1.3, 6).translate(0, 1.0, 0), new T.ConeGeometry(.62, 1.1, 6).translate(0, 1.75, 0)]), round = merge([new T.IcosahedronGeometry(.85, 0).translate(0, 1.05, 0), new T.IcosahedronGeometry(.55, 0).translate(.45, .75, .3)]);
    trees(pine, ["#2f7a46", "#3a8b4d", "#276b42"], pines); trees(round, ["#5da844", "#6fb84c", "#4f9a45"], rounds); trees(round, ["#b06ce0", "#9a58cf", "#c98af0"], lilac); trees(pine, ["#cfe6f5", "#a9cfe6"], firs);
    trees(merge([new T.CylinderGeometry(.2, .24, 2, 6).translate(0, 1, 0), new T.BoxGeometry(1, .24, .26).translate(0, 1.1, 0), new T.BoxGeometry(.24, .7, .26).translate(.5, 1.4, 0), new T.BoxGeometry(.24, .55, .26).translate(-.5, 1.3, 0)]), ["#5f9a4c", "#4f8a48"], cactus);
    trees(merge([new T.CylinderGeometry(.1, .18, 2.2, 5).translate(0, 1.1, 0)].concat([0, 1, 2, 3, 4].map((i) => new T.ConeGeometry(.26, 1.3, 3).rotateX(1.95).translate(0, 2.15, .55).rotateY(i * 1.257)))), ["#79b84a", "#63a644"], palms);

    /* ---- bateaux et nuages ---- */
    [[392,690,.5],[200,692,.3],[500,862,.9],[232,742,1.2],[960,892,.4],[140,634,.2]].forEach(([x, y, r]) => { const b = spot(x, y, .72, .02); b.rotation.y = r; box(b, .95, .2, .34, "#a0632f", 0, 0, 0); cyl(b, .03, .03, 1.1, 5, "#6b4426", 0, .15, 0); put(b, new T.ConeGeometry(.42, .85, 3), mat("#fff6e2"), .14, .72, 0, { s: [1, 1, .22] }); });
    [[1462,670,.5,"#ff6fc0"],[1545,606,.3,"#ffd070"],[1512,672,.7,"#4fc8ff"],[738,862,.5,"#4fc8ff"]].forEach(([x, y, r, l]) => { const b = spot(x, y, .9, .02); b.rotation.y = r; box(b, 1.3, .22, .42, "#e8e2ee", 0, 0, 0); box(b, .8, .2, .3, "#6a5a80", -.05, .22, 0); box(b, .82, .05, .32, glow(l), -.05, .42, 0); box(b, .3, .14, .22, "#e8e2ee", -.1, .46, 0); });
    const cloud = (px, py, s, h) => { const q = U(px, py, h || 2.6), g = new T.Group(); g.position.set(q[0], h || 2.6, q[1]); g.scale.setScalar(s * mix(1, .5, Math.min(1, Math.max(0, (py - 250) / 400)))); scene.add(g); [[0, 0, .95], [-1, -.1, .62], [1, -.1, .7], [.45, .35, .62], [-.5, .28, .5], [1.65, -.2, .4], [-1.6, -.2, .36]].forEach(([x, y, r]) => { const m = blob(g, r, "#dcd8f2", x + px * .001, y, hash(px, x) * .5, .7, 2); m.castShadow = m.receiveShadow = false; }); };
    [[20,40,1.5],[105,14,1],[10,110,1],[40,272,.9],[30,650,1.1],[60,730,1.7],[150,800,1.5],[40,860,2],[250,870,1.5],[150,915,1.8],[370,920,1.3],[1640,120,1.2],[1600,200,1],[1655,230,1.1],[1400,25,1.1],[1300,10,.8],[1640,700,1],[1660,800,1.5],[1560,860,1.5],[1640,900,1.9],[1480,915,1.3],[1170,932,1],[20,600,1],[60,660,1.2],[110,760,1.4],[210,845,1.5],[300,890,1.4],[90,840,1.8],[1600,760,1.2],[1500,880,1.4],[1600,840,1.6],[480,10,.7]].forEach((a) => cloud(...a));
    return { scene, camera: cam, points: () => { const o = {}; scene.updateMatrixWorld(true); Object.keys(SPOT).forEach((id) => { o[id] = [SPOT[id][0] / IW, SPOT[id][1] / IH]; }); return o; } };
  }
  window.Luxeria = { build };
})();
