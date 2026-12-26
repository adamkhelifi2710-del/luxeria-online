/* =========================================================================
   Luxeria — caméra du plateau 3D (visuel seulement, aucune règle)
   -------------------------------------------------------------------------
   Trois vues choisies par le joueur :
     tactical : plateau entier, zoom, rotation, déplacement, vue de dessus ;
     close    : orbite autour du champion suivi, cadre aussi ses attaques ;
     first    : à hauteur des yeux du champion suivi.
   Les cinématiques (game3d.js) partent de la vue en cours et y reviennent.
   Le joueur garde la main : toute action manuelle suspend le cadrage assisté.
   ========================================================================= */
(function () {
  "use strict";

  var PI = Math.PI, TAU = PI * 2;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function angle(d) { return Math.atan2(Math.sin(d), Math.cos(d)); }
  /* Amortissement indépendant du nombre d'images par seconde. */
  function ease(k, dt) { return 1 - Math.exp(-k * dt); }
  function smooth(u) { return u * u * (3 - 2 * u); }

  /* env : size() -> {cols, rows}, subject() -> champion suivi, blockers() -> volumes
     à contourner, safe() -> marges de l'écran occupées par l'interface, assist() */
  function create(THREE, camera, env) {
    var V = THREE.Vector3;
    var tac = {
      theta: 0.85 + PI, phi: 0.98, r: 22, thetaT: 0.85 + PI, phiT: 0.98, rT: 22,
      target: new V(0, 0.6, 0), targetT: new V(0, 0.6, 0), topView: false, fitted: 22
    };
    var near = { theta: 0, phi: 1.12, r: 4.4, thetaT: 0, phiT: 1.12, rT: 4.4, at: new V(), len: 4.4, lift: 0 };
    var eye = { yaw: 0, pitch: -0.2, look: 0, tilt: 0, at: new V() };
    var mode = "tactical", blend = null, shot = null, touched = -1e9, clock = 0;
    var pos = new V(), look = new V(), fov = 45, ray = new THREE.Raycaster(), tmp = new V(), dir = new V();
    var qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), mat = new THREE.Matrix4();
    ray.camera = camera;

    /* ---------- cadrage du plateau ---------- */

    /* Plus petite distance qui montre tout le plateau (ou la zone Z) hors de l'interface. */
    function fit(theta, phi, Z) {
      var s = env.size(), m = env.safe(), hx = s.cols / 2 + 0.3, hz = s.rows / 2 + 0.3;
      if (!Z) Z = { x0: -hx, x1: hx, z0: -hz, z1: hz };
      var t = Math.tan(45 * PI / 360), f = new V(), right = new V(), up = new V(), T = new V((Z.x0 + Z.x1) / 2, 0.4, (Z.z0 + Z.z1) / 2), P = [], r = 20;
      [Z.x0, Z.x1].forEach(function (a) { [Z.z0, Z.z1].forEach(function (b) { P.push(new V(a, 0, b), new V(a, 1.3, b)); }); });
      f.set(-Math.sin(phi) * Math.sin(theta), -Math.cos(phi), -Math.sin(phi) * Math.cos(theta));
      right.crossVectors(f, new V(0, 1, 0)).normalize(); up.crossVectors(right, f);
      for (var i = 0; i < 24; i++) {
        var x0 = 9, x1 = -9, y0 = 9, y1 = -9;
        P.forEach(function (p) {
          tmp.copy(p).sub(T); var d = r + tmp.dot(f), x = tmp.dot(right) / (d * t * camera.aspect), y = tmp.dot(up) / (d * t);
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        });
        /* recentrer dans la zone libre, puis ajuster la distance */
        var cx = (x0 + x1) / 2 - (m.left - m.right) , cy = (y0 + y1) / 2 - (m.bottom - m.top);
        T.addScaledVector(right, cx * r * t * camera.aspect).addScaledVector(up, cy * r * t);
        var k = Math.max((x1 - x0) / (2 * (1 - m.left - m.right)), (y1 - y0) / (2 * (1 - m.top - m.bottom)));
        r *= 1 + (k - 1) * 0.8;
      }
      return { r: r, target: T, tall: (y1 - y0) / (1 - m.top - m.bottom) >= (x1 - x0) / (1 - m.left - m.right) };
    }

    function frameBoard(theta, top) {
      tac.topView = !!top;
      tac.phiT = top ? 0.02 : 0.98;
      if (theta !== undefined) tac.thetaT = tac.theta + angle(theta - tac.theta);
      var F = fit(tac.thetaT, tac.phiT);
      /* téléphone debout : la largeur limite le plateau ; on se penche sur lui pour que ses
         cases occupent aussi la hauteur, plus faciles à toucher */
      if (window.LuxDevice && LuxDevice.phone) while (!top && !F.tall && tac.phiT > 0.68) F = fit(tac.thetaT, tac.phiT -= 0.03);
      tac.rT = tac.fitted = F.r; tac.targetT.copy(F.target);
      shot = null; tac.own = false;
    }

    /* Téléphone : la vue se resserre sur les cases utiles du champion choisi, plus faciles
       à toucher, puis revient au plateau entier (null). Rien si le joueur a pris la main. */
    function frameZone(Z) {
      if (mode !== "tactical" || tac.topView || tac.own) return;
      var F = fit(tac.thetaT, tac.phiT, Z);
      if (Z && F.r > tac.fitted * 0.95) F = fit(tac.thetaT, tac.phiT);
      tac.rT = F.r; tac.targetT.copy(F.target);
    }

    function snap() {
      tac.theta = tac.thetaT; tac.phi = tac.phiT; tac.r = tac.rT; tac.target.copy(tac.targetT);
    }

    /* ---------- vues ---------- */

    function setMode(next) {
      if (next !== "tactical" && !env.subject()) return false;
      if (next === mode) return true;
      var from = { pos: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov, t: 0, dur: next === "first" || mode === "first" ? 0.95 : 0.8 };
      var S = env.subject();
      if (next === "close") {
        near.theta = near.thetaT = S.yaw + PI + 0.55; near.phi = near.phiT = 1.08; near.r = near.len = near.rT = 4.4;
        near.at.set(S.x, S.height * 0.62, S.z);
      }
      if (next === "first") {
        eye.yaw = S.yaw; eye.look = 0; eye.tilt = 0; eye.at.set(S.x, S.eye, S.z);
      }
      blend = from; mode = next; shot = null; touched = -1e9;
      return true;
    }

    /* Le champion suivi change : la vue rapprochée glisse, la vue subjective enchaîne. */
    function subjectChanged() {
      if (mode !== "first") return;
      var S = env.subject(); if (!S) return;
      blend = { pos: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov, t: 0, dur: 0.85 };
      eye.yaw = S.yaw; eye.look = eye.tilt = 0; eye.at.set(S.x, S.eye, S.z);
    }

    /* Une action commence : on aide à la voir, sans jamais lutter avec le joueur. */
    function action(a, b, ranged) {
      if (!env.assist() || clock - touched < 1.6) return;
      shot = { a: a, b: b, ranged: ranged, until: clock + (ranged ? 1.9 : 1.6), born: clock };
      if (mode === "close" && b) {
        var line = Math.atan2(b.x - a.x, b.z - a.z), one = line + PI / 2 - 0.35, two = line - PI / 2 + 0.35;
        shot.theta = Math.abs(angle(one - near.theta)) < Math.abs(angle(two - near.theta)) ? one : two;
      }
    }

    /* ---------- commandes du joueur ---------- */

    function mark() { touched = clock; shot = null; tac.own = true; }

    function rotate(dx, dy) {
      mark();
      if (mode === "first") {
        eye.look = clamp(eye.look - dx * 0.0042, -2.6, 2.6);
        eye.tilt = clamp(eye.tilt - dy * 0.0036, -0.75, 0.7);
      } else if (mode === "close") {
        near.thetaT -= dx * 0.0065; near.phiT = clamp(near.phiT - dy * 0.005, 0.35, 1.45);
      } else {
        tac.thetaT -= dx * 0.0065;
        if (tac.topView && Math.abs(dy) > 0.1) tac.topView = false;
        tac.phiT = clamp(tac.phiT - dy * 0.005, 0.02, 1.4);
      }
    }

    function pan(dx, dy) {
      if (mode !== "tactical") { rotate(dx, dy); return; }
      mark();
      var k = tac.r * 0.0017, s = env.size(), c = Math.cos(tac.theta), n = Math.sin(tac.theta), v = dy * k / Math.max(0.45, Math.cos(tac.phi));
      /* déplacement à plat, dans le sens du regard : la hauteur ne dérive pas */
      tac.targetT.x = clamp(tac.targetT.x - c * dx * k - n * v, -s.cols / 2, s.cols / 2);
      tac.targetT.z = clamp(tac.targetT.z + n * dx * k - c * v, -s.rows / 2, s.rows / 2);
    }

    /* point : case sous le pointeur ; le zoom avant s'en rapproche */
    function zoom(f, point) {
      mark();
      if (mode === "first") return;
      if (mode === "close") { near.rT = clamp(near.rT * f, 2.2, 9); return; }
      var r = clamp(tac.rT * f, 5, Math.max(40, tac.fitted * 1.25)), k = 1 - r / tac.rT;
      if (point && k > 0) { tac.targetT.x += (point.x - tac.targetT.x) * k; tac.targetT.z += (point.z - tac.targetT.z) * k; }
      tac.rT = r;
    }

    /* ---------- calcul ---------- */

    function clear(from, to) {
      var B = env.blockers(); if (!B) return Infinity;
      dir.copy(to).sub(from); var L = dir.length(); if (L < 0.01) return Infinity;
      ray.set(from, dir.divideScalar(L)); ray.far = L + 0.25;
      var h = ray.intersectObject(B, false)[0];
      return h ? h.distance : Infinity;
    }

    function tactical(dt) {
      var k = ease(9, dt);
      if (shot && clock > shot.until) shot = null;
      var T = tac.targetT, R = tac.rT;
      if (shot && !tac.topView) {
        /* cadrer l'action seulement si elle sort de l'écran utile */
        if (shot.off === undefined) {
          shot.off = [shot.a, shot.b].some(function (p) {
            if (!p) return false;
            tmp.set(p.x, 0.8, p.z).project(camera);
            return Math.abs(tmp.x) > 0.82 || tmp.y > 0.72 || tmp.y < -0.5;
          });
        }
        if (shot.off) {
          var b = shot.b || shot.a, D = Math.hypot(b.x - shot.a.x, b.z - shot.a.z);
          T = tmp.set((shot.a.x + b.x) / 2, 0.4, (shot.a.z + b.z) / 2); R = Math.max(tac.rT, 9 + D);
        }
      }
      tac.theta += (tac.thetaT - tac.theta) * k; tac.phi += (tac.phiT - tac.phi) * k; tac.r += (R - tac.r) * k;
      tac.target.lerp(T, shot && shot.off ? ease(5, dt) : k);
      var s = Math.sin(tac.phi) * tac.r;
      pos.set(tac.target.x + s * Math.sin(tac.theta), tac.target.y + Math.cos(tac.phi) * tac.r, tac.target.z + s * Math.cos(tac.theta));
      look.copy(tac.target); fov = 45;
    }

    function close(S, dt) {
      var k = ease(7, dt), h = S.height * 0.62, tx = S.x, tz = S.z, R = near.rT, th = near.thetaT;
      if (shot && clock > shot.until) shot = null;
      if (shot && shot.b) {
        var a = shot.a, b = shot.b, D = Math.hypot(b.x - a.x, b.z - a.z);
        tx = (a.x + b.x) / 2; tz = (a.z + b.z) / 2; R = Math.max(near.rT, 3.1 + D * 0.95); th = shot.theta;
      }
      near.at.x += (tx - near.at.x) * k; near.at.z += (tz - near.at.z) * k; near.at.y += (h - near.at.y) * k;
      near.theta += angle(th - near.theta) * ease(shot ? 4 : 7, dt);
      near.phi += (near.phiT - near.phi) * k; near.r += (R - near.r) * k;
      function at(phi, r) { var s = Math.sin(phi) * r; return tmp.set(near.at.x + s * Math.sin(near.theta), near.at.y + Math.cos(phi) * r, near.at.z + s * Math.cos(near.theta)); }
      /* un mur gêne : passer au-dessus d'abord, se rapprocher ensuite */
      var lift = 0, len = near.r, lifts = [0, 0.25, 0.5, 0.72];
      for (var i = 0; i < lifts.length; i++) {
        lift = Math.min(lifts[i], Math.max(0, near.phi - 0.3));
        var d = clear(near.at, at(near.phi - lift, near.r));
        if (d === Infinity) { len = near.r; break; }
        len = Math.max(1.3, d - 0.3);
      }
      near.lift += (lift - near.lift) * ease(6, dt);
      near.len += (len - near.len) * ease(len < near.len ? 14 : 4, dt);
      pos.copy(at(near.phi - near.lift, near.len)); pos.y = Math.max(0.45, pos.y);
      look.copy(near.at); fov = 45;
    }

    function first(S, dt) {
      var k = ease(16, dt), turn = angle(S.yaw - eye.yaw);
      /* le regard suit l'orientation du champion à vitesse limitée : pas d'à-coup */
      eye.yaw += clamp(turn * ease(6, dt), -3.4 * dt, 3.4 * dt);
      if (S.moving && clock - touched > 0.6) { eye.look *= 1 - ease(2.2, dt); eye.tilt *= 1 - ease(2.2, dt); }
      eye.at.x += (S.x - eye.at.x) * k; eye.at.z += (S.z - eye.at.z) * k; eye.at.y += (S.eye - eye.at.y) * ease(6, dt);
      var y = eye.yaw + eye.look, p = clamp(eye.pitch + eye.tilt, -1.1, 0.6), c = Math.cos(p);
      pos.copy(eye.at); look.set(pos.x + Math.sin(y) * c * 3, pos.y + Math.sin(p) * 3, pos.z + Math.cos(y) * c * 3);
      fov = camera.aspect < 1 ? 82 : 64;   // écran vertical : champ élargi pour voir sur les côtés
    }

    function setFov(v) { if (Math.abs(camera.fov - v) > 0.01) { camera.fov = v; camera.updateProjectionMatrix(); } }

    function update(dt) {
      clock += dt;
      var S = mode === "tactical" ? null : env.subject();
      if (mode !== "tactical" && !S) { setMode("tactical"); env.lost(); }
      if (mode === "tactical") tactical(dt); else if (mode === "close") close(S, dt); else first(S, dt);
      if (blend) {
        blend.t += dt;
        var u = Math.min(1, blend.t / blend.dur), w = smooth(u);
        qa.copy(blend.q); qb.setFromRotationMatrix(mat.lookAt(pos, look, camera.up)); qa.slerp(qb, w);
        camera.position.copy(blend.pos).lerp(pos, w); camera.quaternion.copy(qa);
        setFov(blend.fov + (fov - blend.fov) * w);
        /* point regardé pendant la transition, pour qui prend le relais */
        look.copy(camera.position).add(dir.set(0, 0, -1).applyQuaternion(qa).multiplyScalar(Math.max(2, camera.position.distanceTo(look))));
        if (u >= 1) blend = null;
        return;
      }
      camera.position.copy(pos); camera.lookAt(look); setFov(fov);
    }

    return {
      tac: tac, near: near, eye: eye, look: look, setFov: setFov,
      get mode() { return mode; },
      get blending() { return !!blend; },
      get shot() { return shot; },
      setMode: setMode, subjectChanged: subjectChanged, frameBoard: frameBoard, frameZone: frameZone, snap: snap, action: action,
      rotate: rotate, pan: pan, zoom: zoom, update: update
    };
  }

  /* ---------- profondeur de champ (cinématiques seulement) ---------- */

  function createFocus(THREE, renderer) {
    var rt = null, quad = null, cam = null, scene = null, mat = null, W = 0, H = 0;
    if (!renderer.capabilities.isWebGL2) return null;

    function build() {
      mat = new THREE.ShaderMaterial({
        depthTest: false, depthWrite: false,
        uniforms: { tC: { value: null }, tD: { value: null }, px: { value: new THREE.Vector2() }, near: { value: 0.1 }, far: { value: 300 }, focus: { value: 4 }, power: { value: 0 } },
        vertexShader: "varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
        fragmentShader: [
          "varying vec2 v; uniform sampler2D tC, tD; uniform vec2 px; uniform float near, far, focus, power;",
          "float dist(vec2 p){ float z = texture2D(tD, p).x * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }",
          "float blur(float d){ return clamp((d - focus * 1.35) / (focus * 2.6), 0.0, 1.0) * power; }",
          "void main(){",
          "  float r = blur(dist(v)); vec3 c = texture2D(tC, v).rgb; float n = 1.0;",
          "  if (r > 0.02) for (int i = 0; i < 24; i++) {",
          "    float k = float(i) + 0.5, a = k * 2.39996, q = sqrt(k / 24.0) * r;",
          "    vec2 p = v + vec2(cos(a), sin(a)) * q * px;",
          /* un objet net ne bave pas sur le fond flou */
          "    float w = max(0.02, step(q * 0.75, blur(dist(p))));",
          "    c += min(texture2D(tC, p).rgb, vec3(6.0)) * w; n += w;",
          "  }",
          "  gl_FragColor = vec4(c / n, 1.0);",
          "  #include <tonemapping_fragment>",
          "  #include <encodings_fragment>",
          "}"
        ].join("\n")
      });
      scene = new THREE.Scene(); cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false; scene.add(quad);
    }

    return {
      render: function (world, camera, focus, power) {
        var s = renderer.getDrawingBufferSize(new THREE.Vector2());
        if (!mat) build();
        if (!rt || W !== s.x || H !== s.y) {
          if (rt) { rt.depthTexture.dispose(); rt.dispose(); }
          W = s.x; H = s.y;
          rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType) });
          mat.uniforms.tC.value = rt.texture; mat.uniforms.tD.value = rt.depthTexture;
        }
        var u = mat.uniforms, R = Math.min(W, H) * 0.016;
        u.px.value.set(R / W, R / H); u.near.value = camera.near; u.far.value = camera.far; u.focus.value = focus; u.power.value = power;
        renderer.setRenderTarget(rt); renderer.render(world, camera);
        renderer.setRenderTarget(null); renderer.render(scene, cam);
      },
      /* mémoire rendue dès la fin de la cinématique */
      release: function () { if (rt) { rt.depthTexture.dispose(); rt.dispose(); rt = null; } }
    };
  }

  window.LuxCamera = { create: create, createFocus: createFocus, clamp: clamp, TAU: TAU };
})();
