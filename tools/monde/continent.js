/* Le continent du menu Terrains, en 3D : seulement pour le photographier (studio.html).
   Unités libres ; x vers la droite, z vers le spectateur, y = 0 au niveau de la mer. */
(function () {
  "use strict";
  let T, scene;
  const PI2 = Math.PI * 2;
  const lin = (c) => new T.Color(c).convertSRGBToLinear();
  const mix = (a, b, t) => a + (b - a) * t;
  const step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  /* bruit de valeur, plusieurs octaves */
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  function noise(x, y) {
    const i = Math.floor(x), j = Math.floor(y), u = step(0, 1, x - i), v = step(0, 1, y - j);
    return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v) * 2 - 1;
  }
  const fbm = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1 + 5, y * 2.1) * 0.28 + noise(x * 4.3, y * 4.3 + 9) * 0.17;

  /* ---- les quatre lieux ---- */
  const AT = { vallee: [-10.2, 2.2], foret: [-3.7, -3.1], royaume: [3.4, 2.2], arene: [10.3, -2.2] };
  const KEYS = Object.keys(AT);
  const FLAT = { vallee: [0.55, 1.5], foret: [0.85, 1.5], royaume: [1.35, 2.3], arene: [1.0, 2.5] };   // hauteur, rayon du plateau
  const GROUND = {
    vallee: ["#7fbb3f", "#6caa35", "#97c94a"], foret: ["#35803f", "#2c713a", "#4a9145"],
    royaume: ["#dcb453", "#cba145", "#b4bf4f"], arene: ["#5f4a7c", "#4e3b6a", "#735584"]
  };
  const RIVER = [[-0.3, -1.6], [-1.6, 0.1], [-3.4, 1.2], [-5.6, 1.6], [-7.0, 3.6], [-7.4, 6.2], [-7.6, 9]];
  const PEAKS = [[-0.2, -5.2, 3.1, 2.1], [1.7, -4.2, 2.6, 1.8], [0.5, -2.6, 2.1, 1.6], [3.7, -5.6, 2.3, 1.7], [-1.9, -6.4, 1.9, 1.6], [5.6, -4.6, 1.7, 1.5], [6.6, -1.0, 1.2, 1.2]];
  const VOLCANO = [13.4, 1.9, 2.5, 2.0];

  function toLine(px, pz, line) {
    let best = 99;
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az] = line[i], [bx, bz] = line[i + 1], dx = bx - ax, dz = bz - az;
      const t = Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(px - ax - dx * t, pz - az - dz * t));
    }
    return best;
  }
  function near(x, z) {
    const w = {}, wx = x + fbm(x * 0.5, z * 0.5) * 1.6, wz = z + fbm(x * 0.5 + 20, z * 0.5) * 1.6;
    let sum = 0;
    KEYS.forEach((k) => { const d = Math.hypot(wx - AT[k][0], (wz - AT[k][1]) * 0.9); w[k] = Math.exp(-d * 1.5); sum += w[k]; });
    KEYS.forEach((k) => { w[k] /= sum; });
    return w;
  }
  function land(x, z) {
    const r = Math.pow(Math.pow(Math.abs(x) / 16, 2.6) + Math.pow(Math.abs(z) / 7.7, 2.6), 1 / 2.6);
    let m = 1 - r + fbm(x * 0.33 + 3, z * 0.33) * 0.36 - Math.max(0, r - 1.02) * 2.4;
    m -= 0.42 * Math.exp(-(Math.pow((x + 1.2) / 1.9, 2) + Math.pow((z - 6.4) / 1.9, 2)));      // baie du sud
    m -= 0.4 * Math.exp(-(Math.pow((x - 7.5) / 1.5, 2) + Math.pow((z - 6.6) / 2.2, 2)));
    m -= 0.34 * Math.exp(-(Math.pow((x + 8) / 1.7, 2) + Math.pow((z + 6.4) / 2.2, 2)));
    KEYS.forEach((k) => { const d = Math.hypot(x - AT[k][0], z - AT[k][1]); if (d < FLAT[k][1] + 1.7) m = Math.max(m, 0.62 * step(FLAT[k][1] + 1.7, FLAT[k][1] - 0.2, d) + 0.02 * fbm(x, z) - 0.3); });
    [[-15.6, -4.4, 1.0], [-14.2, 6.9, 0.8], [6.4, 8.1, 0.9], [15.6, 6.4, 1.1], [16.2, -5.8, 0.8], [-4.2, 8.0, 0.55], [8.6, -7.9, 0.8]].forEach(([ix, iz, ir]) => {
      m = Math.max(m, 0.2 * (1 - Math.hypot(x - ix, z - iz) / ir) + fbm(x, z) * 0.05);
    });
    return m;
  }
  function height(x, z) {
    const m = land(x, z);
    if (m < 0) return Math.max(-1.4, m * 4);
    let h = 0.12 + step(0, 0.12, m) * 0.3 + step(0.05, 0.5, m) * 0.5 + fbm(x * 0.8, z * 0.8) * 0.22 * step(0, 0.2, m);
    PEAKS.concat([VOLCANO]).forEach(([px, pz, ph, pr], i) => {
      const d = Math.hypot(x - px, z - pz) / pr, crag = 1 + noise(x * 1.9 + i, z * 1.9) * 0.28;
      if (d < 1.2) h += ph * Math.pow(Math.max(0, 1 - d), i === PEAKS.length ? 1.25 : 1.15) * crag;
    });
    const dv = Math.hypot(x - VOLCANO[0], z - VOLCANO[1]);
    if (dv < 0.5) h = Math.min(h, 1.75 + dv * 0.6);
    KEYS.forEach((k) => { const d = Math.hypot(x - AT[k][0], z - AT[k][1]), f = step(FLAT[k][1] + 0.9, FLAT[k][1], d); h = mix(h, FLAT[k][0], f); });
    const rv = toLine(x, z, RIVER);
    if (rv < 0.75) h = Math.min(h, mix(-0.16, h, step(0.2, 0.75, rv)));
    return Math.max(0.05, h) * (rv < 0.24 ? 0 : 1) - (rv < 0.24 ? 0.18 : 0);
  }

  /* ---- petites formes ---- */
  const cache = {};
  const mat = (c, o) => cache[c + JSON.stringify(o || 0)] || (cache[c + JSON.stringify(o || 0)] = new T.MeshStandardMaterial(Object.assign({ color: lin(c), roughness: 0.85, flatShading: true }, o)));
  const glow = (c) => cache["g" + c] || (cache["g" + c] = new T.MeshBasicMaterial({ color: lin(c), toneMapped: false }));
  function put(parent, geo, m, x, y, z, o) {
    const k = new T.Mesh(geo, m);
    k.position.set(x, y, z);
    if (o) { if (o.r) k.rotation.set(o.r[0], o.r[1], o.r[2]); if (o.s) k.scale.set(o.s[0], o.s[1], o.s[2]); }
    k.castShadow = k.receiveShadow = !m.isMeshBasicMaterial;
    parent.add(k);
    return k;
  }
  const box = (p, w, h, d, c, x, y, z, o) => put(p, new T.BoxGeometry(w, h, d), typeof c === "string" ? mat(c) : c, x, y + h / 2, z, o);
  const cyl = (p, a, b, h, n, c, x, y, z, o) => put(p, new T.CylinderGeometry(b, a, h, n), typeof c === "string" ? mat(c) : c, x, y + h / 2, z, o);
  const cone = (p, r, h, n, c, x, y, z, o) => cyl(p, r, 0, h, n, c, x, y, z, o);
  function blob(p, r, c, x, y, z, sy, detail) {
    const g = new T.IcosahedronGeometry(r, detail === undefined ? 1 : detail), a = g.attributes.position;
    for (let i = 0; i < a.count; i++) { const f = 1 + (hash(Math.round(a.getX(i) * 50) + x, Math.round(a.getY(i) * 50 + a.getZ(i) * 90) + z) - 0.5) * 0.22; a.setXYZ(i, a.getX(i) * f, a.getY(i) * f * (sy || 1), a.getZ(i) * f); }
    g.computeVertexNormals();
    return put(p, g, mat(c), x, y, z);
  }

  /* ---- Vallée : moulin, ferme, champs ---- */
  function vallee(g, marks) {
    cyl(g, 0.62, 0.42, 1.55, 8, "#f1e6cf", 0, 0, 0);
    cyl(g, 0.7, 0.66, 0.22, 8, "#9a8f80", 0, 0, 0);
    cyl(g, 0.47, 0.47, 0.1, 8, "#a8743e", 0, 1.5, 0);
    cone(g, 0.56, 0.66, 8, "#c4502f", 0, 1.58, 0);
    box(g, 0.26, 0.46, 0.1, "#6b4426", 0, 0.1, 0.57);
    box(g, 0.2, 0.22, 0.08, "#4a6f8c", 0, 0.92, 0.48);
    cyl(g, 0.07, 0.07, 0.3, 6, "#6b4426", 0, 1.38, 0.55, { r: [Math.PI / 2, 0, 0] });
    marks.moulin = [new T.Vector3(0, 1.53, 0.72), new T.Vector3(1, 1.53, 0.72), new T.Vector3(0, 2.53, 0.72)];
    /* maisons */
    [[-1.25, 0.35, 0.5], [-1.0, -0.85, -0.3], [1.35, -0.55, -0.6]].forEach(([x, z, r], i) => {
      const h = new T.Group(); h.position.set(x, 0, z); h.rotation.y = r; g.add(h);
      box(h, 0.62, 0.36, 0.46, "#f3e7cd", 0, 0, 0);
      put(h, new T.CylinderGeometry(0.36, 0.36, 0.72, 3), mat(i === 1 ? "#b3492c" : "#cf6237"), 0, 0.47, 0, { r: [0, 0, Math.PI / 2], s: [1, 1, 1] }).rotation.set(Math.PI / 2, Math.PI / 2, 0, "YXZ");
      box(h, 0.12, 0.22, 0.05, "#6b4426", 0, 0, 0.24);
      box(h, 0.1, 0.26, 0.1, "#8d8378", 0.2, 0.55, -0.08);
    });
    /* champs en rangs */
    [[1.25, 0.95, 0.25, "#e8c14a", "#d8a936"], [-0.45, 1.45, -0.1, "#b5cf4f", "#94b83e"]].forEach(([x, z, r, a, b]) => {
      const f = new T.Group(); f.position.set(x, 0, z); f.rotation.y = r; g.add(f);
      for (let i = 0; i < 6; i++) box(f, 0.14, 0.13, 0.85, i % 2 ? a : b, -0.42 + i * 0.165, -0.03, 0);
    });
    for (let i = 0; i < 9; i++) { const a = -0.6 + i * 0.19; box(g, 0.04, 0.2, 0.04, "#8a5f3a", Math.sin(a) * 1.95, 0, Math.cos(a) * 1.95); }
    [[0.85, 0.2], [1.0, 0.35], [0.8, 0.42]].forEach(([x, z]) => { cyl(g, 0.11, 0.11, 0.18, 8, "#e6bf55", x, 0, z, { r: [Math.PI / 2, 0, 0.6] }); });
  }

  /* ---- Forêt : l'arbre géant ---- */
  function foret(g, marks) {
    const bark = "#7a5234", dark = "#5f3f28";
    cyl(g, 0.5, 0.3, 1.5, 9, bark, 0, 0, 0);
    for (let i = 0; i < 7; i++) { const a = i / 7 * PI2; cone(g, 0.2, 0.95, 5, i % 2 ? bark : dark, Math.sin(a) * 0.52, -0.1, Math.cos(a) * 0.52, { r: [-Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55] }); }
    [[0.5, 1.2, 0.2, -0.75], [-0.5, 1.25, 0.1, 0.8]].forEach(([x, y, z, r]) => cyl(g, 0.15, 0.09, 0.95, 6, bark, x, y, z, { r: [0.1, 0, r] }));
    [[0, 2.55, 0, 1.0, "#4fa356"], [-0.88, 2.05, 0.15, 0.72, "#3f9150"], [0.9, 2.1, 0.1, 0.74, "#46994f"], [0.1, 2.05, 0.75, 0.68, "#5bb15a"], [-0.1, 2.15, -0.75, 0.75, "#377f49"], [0.45, 2.95, 0.15, 0.6, "#6cc163"], [-0.5, 2.9, 0.2, 0.55, "#5fb45d"]].forEach(([x, y, z, r, c]) => blob(g, r, c, x, y, z, 0.78));
    /* porte lumineuse et lanternes */
    put(g, new T.CircleGeometry(0.17, 12), glow("#ffd873"), 0, 0.3, 0.485, { r: [-0.13, 0, 0], s: [1, 1.35, 1] });
    [[-0.95, 1.35, 0.55], [0.98, 1.4, 0.5], [0.38, 1.3, 1.05], [-0.42, 1.28, 0.95]].forEach(([x, y, z]) => { cyl(g, 0.01, 0.01, 0.35, 4, dark, x, y, z); put(g, new T.OctahedronGeometry(0.1), glow("#ffe08a"), x, y, z); });
    marks.lanternes = [[-0.95, 1.35, 0.55], [0.98, 1.4, 0.5], [0.38, 1.3, 1.05], [-0.42, 1.28, 0.95]].map((p) => new T.Vector3(...p));
    /* champignons et pierres dressées */
    [[-0.95, 0.95, 0.2], [-1.15, 0.75, 0.13], [1.05, 0.9, 0.16]].forEach(([x, z, r]) => { cyl(g, r * 0.4, r * 0.3, r * 1.5, 6, "#f2e6d0", x, 0, z); put(g, new T.SphereGeometry(r, 8, 4, 0, PI2, 0, Math.PI / 2), mat("#d2553f"), x, r * 1.4, z); });
    for (let i = 0; i < 5; i++) { const a = 1.9 + i * 0.62; box(g, 0.2, 0.5 + (i % 2) * 0.16, 0.13, "#8b9a92", Math.sin(a) * 1.45, -0.02, Math.cos(a) * 1.45, { r: [0, a, 0.06] }); }
  }

  /* ---- Royaume : le château ---- */
  function royaume(g, marks) {
    const st = "#e4d9ee", st2 = "#cbbfdd", roof = "#6a4bc0", gold = "#f1bd45";
    function tower(x, z, r, h, rh) {
      cyl(g, r * 1.08, r, h, 8, st, x, 0, z);
      cyl(g, r * 1.0, r * 1.25, 0.14, 8, st2, x, h - 0.02, z);
      cone(g, r * 1.32, rh, 8, roof, x, h + 0.12, z);
      put(g, new T.OctahedronGeometry(0.06), mat(gold, { metalness: 0.4, roughness: 0.3 }), x, h + 0.15 + rh, z);
      box(g, 0.09, 0.2, 0.05, "#4b3a78", x, h * 0.62, z + r * 1.0);
    }
    function wall(x0, z0, x1, z1) {
      const l = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(x1 - x0, z1 - z0), w = new T.Group();
      w.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); w.rotation.y = a; g.add(w);
      box(w, 0.2, 0.62, l, st, 0, 0, 0);
      for (let i = 0, n = Math.floor(l / 0.24); i < n; i++) box(w, 0.22, 0.13, 0.12, st2, 0, 0.6, -l / 2 + 0.14 + i * 0.24);
    }
    cyl(g, 1.95, 1.85, 0.2, 14, "#a99cbb", 0, -0.16, 0);
    const C = [[-1.25, -0.95], [1.25, -0.95], [1.25, 0.95], [-1.25, 0.95]];
    wall(...C[0], ...C[1]); wall(...C[1], ...C[2]); wall(...C[3], ...C[0]);
    wall(-1.25, 0.95, -0.42, 0.95); wall(0.42, 0.95, 1.25, 0.95);
    C.forEach(([x, z]) => tower(x, z, 0.27, 1.05, 0.62));
    tower(-0.38, 0.98, 0.17, 0.95, 0.4); tower(0.38, 0.98, 0.17, 0.95, 0.4);
    box(g, 0.62, 0.78, 0.24, st, 0, 0, 0.95); box(g, 0.36, 0.5, 0.28, "#6b4426", 0, 0, 0.96);
    /* donjon */
    box(g, 1.15, 1.35, 0.85, st, 0, 0, -0.2); box(g, 1.25, 0.12, 0.95, st2, 0, 1.33, -0.2);
    put(g, new T.ConeGeometry(0.82, 0.6, 4), mat(roof), 0, 1.75, -0.2, { r: [0, Math.PI / 4, 0], s: [1.05, 1, 0.8] });
    tower(-0.55, 0.15, 0.2, 1.75, 0.62); tower(0.55, 0.15, 0.2, 1.75, 0.62); tower(0, -0.45, 0.32, 2.45, 0.95);
    [-0.3, 0, 0.3].forEach((x) => box(g, 0.12, 0.3, 0.05, "#ffd46b", x, 0.75, 0.24));
    [[-0.38, 1.17], [0.38, 1.17]].forEach(([x, z]) => box(g, 0.16, 0.42, 0.03, "#8d5cff", x, 0.36, z));
    marks.drapeau = [new T.Vector3(0, 3.62, -0.45), new T.Vector3(-1.25, 1.85, 0.95), new T.Vector3(1.25, 1.85, 0.95)];
    marks.drapeau.forEach((p) => cyl(g, 0.018, 0.018, 0.42, 5, "#7a6a50", p.x, p.y - 0.4, p.z));
    /* bourg */
    [[-1.75, 0.5, 0.4], [1.8, 0.35, -0.5], [-0.95, 1.65, 0.2], [0.95, 1.7, -0.2], [1.55, 1.3, -0.6]].forEach(([x, z, r]) => {
      const h = new T.Group(); h.position.set(x, 0, z); h.rotation.y = r; g.add(h);
      box(h, 0.36, 0.24, 0.3, "#f5ead6", 0, 0, 0); put(h, new T.ConeGeometry(0.32, 0.26, 4), mat("#d98b3f"), 0, 0.37, 0, { r: [0, Math.PI / 4, 0] });
    });
  }

  /* ---- Arène : colisée de basalte ---- */
  function arene(g, marks) {
    const b1 = "#8b7aa6", b2 = "#6d5d88", b3 = "#a595bd", lava = "#ff8a35", n = 20;
    cyl(g, 2.25, 2.1, 0.22, 20, "#4d4066", 0, -0.14, 0);
    cyl(g, 1.0, 1.0, 0.05, 24, "#d8b07c", 0, 0.06, 0);
    /* gradins */
    [[1.05, 0.18], [1.24, 0.36], [1.43, 0.54]].forEach(([r, h], i) => {
      const s = new T.Mesh(new T.CylinderGeometry(r + 0.19, r + 0.19, h, 28, 1, true), mat(i % 2 ? b2 : b1, { side: T.DoubleSide })); s.position.y = h / 2 + 0.06; s.castShadow = s.receiveShadow = true; g.add(s);
      const t = new T.Mesh(new T.RingGeometry(r, r + 0.19, 28), mat(i % 2 ? b1 : b3)); t.rotation.x = -Math.PI / 2; t.position.y = h + 0.06; t.receiveShadow = t.castShadow = true; g.add(t);
    });
    /* façade à arches, plus haute au fond, brisée devant */
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5) / n * PI2, front = Math.cos(a), low = front > 0.72, h = low ? 0.62 : front > 0.35 ? 1.0 : 1.42;
      const w = new T.Group(); w.position.set(Math.sin(a) * 1.78, 0, Math.cos(a) * 1.78); w.rotation.y = a; g.add(w);
      box(w, 0.16, h, 0.24, b1, -0.2, 0, 0); box(w, 0.16, h, 0.24, b2, 0.2, 0, 0);
      for (let y = 0.44; y < h; y += 0.48) box(w, 0.58, 0.1, 0.28, b3, 0, y, 0);
      box(w, 0.6, 0.1, 0.3, b3, 0, h, 0);
      if (!low) { box(w, 0.12, 0.14, 0.2, b1, -0.18, h + 0.1, 0); box(w, 0.12, 0.14, 0.2, b1, 0.16, h + 0.1, 0); }
    }
    /* quatre piliers à braseros : une couleur par équipe */
    marks.braseros = [];
    [[-1.62, -1.62, "#f2b63c"], [1.62, -1.62, "#9b55ff"], [1.62, 1.62, "#3fcf72"], [-1.62, 1.62, "#4a9dff"]].forEach(([x, z, c]) => {
      cyl(g, 0.24, 0.17, 1.15, 6, b2, x, 0, z); cyl(g, 0.14, 0.27, 0.18, 6, "#3b3150", x, 1.12, z);
      put(g, new T.OctahedronGeometry(0.15), glow(lava), x, 1.38, z, { s: [1, 1.5, 1] });
      box(g, 0.17, 0.5, 0.05, c, x, 0.5, z + 0.21, { r: [-0.06, 0, 0] });
      marks.braseros.push(new T.Vector3(x, 1.38, z));
    });
    [[-0.45, 0.1], [0.4, -0.3], [0.2, 0.45]].forEach(([x, z]) => box(g, 0.34, 0.2, 0.09, b3, x, 0.1, z, { r: [0, x * 3, 0] }));
  }

  /* ---- assemblage ---- */
  const places = {}, marks = {};
  function build(THREE_) {
    T = THREE_;
    scene = new T.Scene();
    scene.background = new T.Color("#1e74b0");
    scene.add(new T.HemisphereLight(0xcfe6ff, 0x5a6a5a, 0.5));
    const key = new T.DirectionalLight(0xffe7bf, 1.5);
    key.position.set(-14, 22, 12);
    key.castShadow = true;
    key.shadow.mapSize.set(8192, 8192);
    Object.assign(key.shadow.camera, { left: -21, right: 21, top: 17, bottom: -17, near: 1, far: 70 });
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; key.shadow.radius = 5;
    scene.add(key);
    const fill = new T.DirectionalLight(0x86b8ff, 0.4); fill.position.set(12, 9, -10); scene.add(fill);

    /* relief */
    const X0 = -19, X1 = 19, Z0 = -10.5, Z1 = 11, d = 0.15, pos = [], col = [], snow = lin("#f7fbff"), sand = lin("#f0dca2"), G = {};
    KEYS.forEach((k) => { G[k] = GROUND[k].map(lin); });
    const jx = (i, j) => X0 + i * d + (hash(i, j) - 0.5) * d * 0.7, jz = (i, j) => Z0 + j * d + (hash(j, i + 40) - 0.5) * d * 0.7;
    const nx = Math.round((X1 - X0) / d), nz = Math.round((Z1 - Z0) / d), P = [];
    for (let j = 0; j <= nz; j++) { P.push([]); for (let i = 0; i <= nx; i++) { const x = jx(i, j), z = jz(i, j); P[j].push([x, height(x, z), z]); } }
    const A = new T.Vector3(), B = new T.Vector3(), c = new T.Color();
    function tri(p, q, r) {
      if (Math.max(p[1], q[1], r[1]) < -1.2) return;
      const x = (p[0] + q[0] + r[0]) / 3, y = (p[1] + q[1] + r[1]) / 3, z = (p[2] + q[2] + r[2]) / 3;
      const up = A.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]).cross(B.set(r[0] - p[0], r[1] - p[1], r[2] - p[2])).normalize().y, v = hash(x * 9, z * 9);
      const w = near(x, z);
      c.setRGB(0, 0, 0);
      KEYS.forEach((k) => { const g = G[k][fbm(x * 1.3, z * 1.3) > 0.12 ? 2 : v > 0.5 ? 0 : 1]; const s = Math.pow(w[k], 1.6); c.r += g.r * s; c.g += g.g * s; c.b += g.b * s; });
      const n = KEYS.reduce((s, k) => s + Math.pow(w[k], 1.6), 0); c.multiplyScalar(1 / n);
      const hot = Math.pow(w.arene, 2), rock = lin("#9c9290").lerp(lin("#54435f"), hot);
      c.lerp(rock, step(0.93, 0.72, up) * step(0.35, 0.7, y) * step(0.7, 1.1, toLine(x, z, RIVER)));
      if (y > 1.75) c.lerp(rock, step(1.7, 2.1, y));
      const dv = Math.hypot(x - VOLCANO[0], z - VOLCANO[1]);
      if (dv > 3 && y > 2.45 + noise(x * 2.3, z * 2.3) * 0.4) c.copy(snow);
      if (y < 0.3 && dv > 2.4) c.lerp(sand, step(0.3, 0.17, y) * (1 - hot * 0.6));
      c.multiplyScalar(0.94 + v * 0.12);
      [p, q, r].forEach((t) => { pos.push(t[0], t[1], t[2]); col.push(c.r, c.g, c.b); });
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = P[j][i], b = P[j][i + 1], e = P[j + 1][i], f = P[j + 1][i + 1];
      if ((i + j) % 2) { tri(a, e, b); tri(b, e, f); } else { tri(a, e, f); tri(a, f, b); }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); geo.setAttribute("color", new T.Float32BufferAttribute(col, 3)); geo.computeVertexNormals();
    const ground = new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92 }));
    ground.castShadow = ground.receiveShadow = true; scene.add(ground);

    /* mer : teinte selon la profondeur, deux lignes d'écume */
    const SW = 2660, SH = 1820, sx0 = -66.5, sz0 = -52.5, k = 133 / SW, cv = document.createElement("canvas"); cv.width = SW; cv.height = SH;
    const g2 = cv.getContext("2d"), im = g2.createImageData(SW, SH), C1 = [30, 116, 176], C2 = [52, 160, 205], C3 = [126, 222, 220];
    for (let j = 0; j < SH; j++) for (let i = 0; i < SW; i++) {
      const x = sx0 + i * k, z = sz0 + j * k, far = Math.abs(x) > 21 || Math.abs(z) > 13, m = far ? -1 : land(x, z), n = fbm(x * 0.35, z * 0.6), q = (j * SW + i) * 4;
      const a = step(-0.75, -0.2, m + n * 0.12), b = step(-0.24, -0.02, m + n * 0.03);
      const wob = noise(x * 1.6, z * 1.6) * 0.018, foam = m > -0.034 + wob * 0.6 || Math.abs(m + 0.095 + wob) < 0.0085 ? 1 : 0;
      for (let t = 0; t < 3; t++) { let v = mix(mix(C1[t], C2[t], a), C3[t], b) + n * 7; if (foam) v = mix(v, 250, m > -0.034 + wob * 0.6 ? 0.85 : 0.5); if (m > 0.02 && toLine(x, z, RIVER) < 0.6) v = [70, 176, 214][t]; im.data[q + t] = v; }
      im.data[q + 3] = 255;
    }
    g2.putImageData(im, 0, 0);
    const tex = new T.CanvasTexture(cv); tex.encoding = T.sRGBEncoding; tex.anisotropy = 8;
    const sea = new T.Mesh(new T.PlaneGeometry(133, 91), new T.MeshBasicMaterial({ map: tex, toneMapped: false })); sea.rotation.x = -Math.PI / 2; sea.position.set(0, 0, -7); scene.add(sea);
    const dark = new T.Mesh(new T.PlaneGeometry(95, 65), new T.ShadowMaterial({ opacity: 0.22, color: 0x06304f })); dark.rotation.x = -Math.PI / 2; dark.position.y = 0.01; dark.receiveShadow = true; scene.add(dark);

    /* lave du volcan, coulée */
    const vy = 1.98; put(scene, new T.CircleGeometry(0.46, 16), glow("#ff7a2a"), VOLCANO[0], vy, VOLCANO[1], { r: [-Math.PI / 2, 0, 0] });
    marks.volcan = [new T.Vector3(VOLCANO[0], vy + 0.2, VOLCANO[1])];

    KEYS.forEach((id) => { const g = new T.Group(); g.position.set(AT[id][0], FLAT[id][0], AT[id][1]); scene.add(g); places[id] = g; ({ vallee, foret, royaume, arene })[id](g, marks); g.scale.setScalar({ vallee: 1.12, foret: 1.08, royaume: 1.06, arene: 0.98 }[id]); });

    /* chemins pointillés entre les lieux */
    const PATH = [[AT.vallee, [-8.2, -0.2], [-6, -1.6], AT.foret], [AT.foret, [-1.9, -0.9], [0.2, 0.7], AT.royaume], [AT.royaume, [6.0, 1.5], [7.6, 0.2], AT.arene]];
    PATH.forEach((pts, pi) => {
      const cu = new T.CatmullRomCurve3(pts.map(([x, z]) => new T.Vector3(x, 0, z))), L = cu.getLength(), n = Math.floor(L / 0.34);
      for (let i = 0; i <= n; i++) {
        const p = cu.getPointAt(i / n), t = cu.getTangentAt(i / n);
        if (Math.hypot(p.x - pts[0][0], p.z - pts[0][1]) < FLAT[KEYS[pi]][1] * 0.98 || Math.hypot(p.x - pts[3][0], p.z - pts[3][1]) < FLAT[KEYS[pi + 1]][1] * 0.98) continue;
        const h = height(p.x, p.z), wet = h < 0.03;
        box(scene, wet ? 0.36 : 0.13, 0.06, wet ? 0.3 : 0.22, wet ? "#a8743e" : "#fff3cf", p.x, wet ? 0.12 : h + 0.01, p.z, { r: [0, Math.atan2(t.x, t.z), 0] });
      }
    });

    /* végétation : une seule forme par essence */
    function trees(geo, color, list) {
      const m = new T.InstancedMesh(geo, new T.MeshStandardMaterial({ flatShading: true, roughness: 0.9 }), list.length), M = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0);
      list.forEach((t, i) => { M.compose(new T.Vector3(t[0], t[1], t[2]), q.setFromAxisAngle(up, t[4]), new T.Vector3(t[3], t[3] * t[5], t[3])); m.setMatrixAt(i, M); m.setColorAt(i, lin(color[i % color.length]).multiplyScalar(0.88 + t[6] * 0.24)); });
      m.castShadow = m.receiveShadow = true; scene.add(m);
    }
    const pines = [], rounds = [], golds = [], shards = [], trunks = [];
    for (let i = 0; i < 9000; i++) {
      const x = -17 + rnd() * 34, z = -9 + rnd() * 18.5, y = height(x, z), dens = fbm(x * 0.7 + 8, z * 0.7), roll = rnd();
      if (y < 0.3 || y > 1.7 || toLine(x, z, RIVER) < 0.45) continue;
      if (Math.abs(height(x + 0.2, z) - y) + Math.abs(height(x, z + 0.2) - y) > 0.24) continue;
      if (KEYS.some((k) => Math.hypot(x - AT[k][0], z - AT[k][1]) < FLAT[k][1] + 0.35)) continue;
      if (PATH.some((p) => toLine(x, z, p) < 0.42)) continue;
      const w = near(x, z), t = [x, y - 0.03, z, 0.2 + rnd() * 0.12, rnd() * 6, 0.9 + rnd() * 0.5, rnd()];
      if (w.foret > 0.5) { if (dens > -0.35) (roll < 0.72 ? pines : rounds).push(t); }
      else if (w.vallee > 0.5) { if (dens > 0.12) rounds.push(t); }
      else if (w.royaume > 0.5) { if (dens > 0.16) golds.push(t); }
      else if (w.arene > 0.5) { if (dens > 0.18 && roll < 0.35) { t[3] *= 0.75; shards.push(t); } }
    }
    [pines, rounds, golds].forEach((l) => l.forEach((t) => trunks.push([t[0], t[1], t[2], t[3], t[4], 1, t[6]])));
    const merge = (list) => { const p = []; list.forEach((g) => { const q = g.toNonIndexed().attributes.position.array; for (let i = 0; i < q.length; i++) p.push(q[i]); }); const o = new T.BufferGeometry(); o.setAttribute("position", new T.Float32BufferAttribute(p, 3)); o.computeVertexNormals(); return o; };
    trees(merge([new T.ConeGeometry(0.85, 1.3, 6).translate(0, 1.15, 0), new T.ConeGeometry(0.62, 1.1, 6).translate(0, 1.9, 0)]), ["#2f7a46", "#3a8b4d", "#276b42"], pines);
    trees(merge([new T.IcosahedronGeometry(0.85, 0).translate(0, 1.3, 0), new T.IcosahedronGeometry(0.55, 0).translate(0.45, 0.95, 0.3)]), ["#5da844", "#6fb84c", "#4f9a45"], rounds);
    trees(merge([new T.IcosahedronGeometry(0.75, 0).scale(1, 1.35, 1).translate(0, 1.4, 0)]), ["#e09a3a", "#d07f34", "#b7b04a"], golds);
    trees(new T.CylinderGeometry(0.15, 0.7, 2.6, 5).translate(0, 1.1, 0), ["#54426e", "#6a5488", "#463660"], shards);
    trees(new T.CylinderGeometry(0.16, 0.2, 0.9, 5).translate(0, 0.35, 0), ["#7a5234"], trunks);

    /* voiliers */
    [[-13.2, 7.9, 0.7], [1.6, 8.6, -0.5], [12.6, 7.4, 1.9], [-11.6, -7.4, 0.3]].forEach(([x, z, r]) => {
      const b = new T.Group(); b.position.set(x, 0.02, z); b.rotation.y = r; b.scale.setScalar(0.85); scene.add(b);
      box(b, 0.95, 0.2, 0.34, "#a0632f", 0, 0, 0); cyl(b, 0.03, 0.03, 1.1, 5, "#6b4426", 0, 0.15, 0);
      put(b, new T.ConeGeometry(0.42, 0.85, 3), mat("#fff6e2"), 0.14, 0.72, 0, { s: [1, 1, 0.22] });
    });
    return { scene, camera, points };
  }

  function camera(view, aspect) {
    const tall = view === "haut", cam = new T.PerspectiveCamera(tall ? 40 : 30, aspect, 1, 150);
    /* les lieux regardent toujours l'appareil photo */
    KEYS.forEach((k) => { places[k].rotation.y = tall ? Math.PI / 2 : 0; });
    if (tall) { cam.position.set(27, 39, 0.2); cam.lookAt(1.1, 0, 0.2); }
    else { cam.position.set(0, 27.5, 24.5); cam.lookAt(0, 0, -0.9); }
    cam.updateMatrixWorld(); scene.updateMatrixWorld(true);
    return cam;
  }

  /* repères en fractions de l'image : pied de chaque lieu, puis points animés */
  function points(cam) {
    const P = (v) => { const p = v.clone().project(cam); return [+((p.x + 1) / 2).toFixed(4), +((1 - p.y) / 2).toFixed(4)]; }, out = { lieux: {} };
    KEYS.forEach((k) => { const r = FLAT[k][1]; out.lieux[k] = { pied: P(places[k].localToWorld(new T.Vector3(0, 0, r * 0.95))), centre: P(places[k].localToWorld(new T.Vector3(0, 0.9, 0))), haut: P(places[k].localToWorld(new T.Vector3(0, 3, 0))) }; });
    [["moulin", "vallee"], ["lanternes", "foret"], ["drapeau", "royaume"], ["braseros", "arene"]].forEach(([m, k]) => { out[m] = marks[m].map((v) => P(places[k].localToWorld(v.clone()))); });
    out.volcan = marks.volcan.map(P);
    return out;
  }

  function clouds(T_) {
    T = T_;
    const s = new T.Scene(), cam = new T.OrthographicCamera(-6, 6, 1.5, -1.5, 0.1, 30);
    cam.position.set(0, 6, 10); cam.lookAt(0, 0, 0);
    s.add(new T.HemisphereLight(0xffffff, 0x9cc4e0, 1.0)); const l = new T.DirectionalLight(0xfff4e0, 0.75); l.position.set(-5, 9, 5); s.add(l);
    [[[0, 0, 0.95], [-1.0, -0.12, 0.62], [0.98, -0.1, 0.68], [0.42, 0.3, 0.6], [-1.5, -0.25, 0.36]], [[0, 0, 0.72], [0.85, 0.05, 0.85], [-0.85, -0.12, 0.55], [1.5, -0.2, 0.4]], [[-0.35, 0.05, 0.7], [0.55, -0.02, 0.62], [1.2, -0.18, 0.38], [-1.15, -0.15, 0.45]]].forEach((c, i) => c.forEach(([x, y, r]) => {
      const m = blob(s, r, "#ffffff", -4 + i * 4 + x, y, 0, 0.72, 2); m.castShadow = m.receiveShadow = false;
    }));
    return { scene: s, camera: cam };
  }
  /* Formes et couleurs prêtées à la maquette du monde complet (luxeria.js). */
  const kit = (T_) => { T = T_; return { lin, mix, step, hash, fbm, noise, mat, glow, put, box, cyl, cone, blob, toLine, foret, royaume }; };
  window.Continent = { build, clouds, kit };
})();
