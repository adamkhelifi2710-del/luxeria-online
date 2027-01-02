/* Les icônes du jeu, taillées comme les boutons : chaque forme est une pierre biseautée,
   éclairée d'en haut à gauche, cernée de nuit. Écrit les <symbol id="ic-…"> dans index.html,
   entre deux repères.   node tools/ui/icones.mjs            (--planche fichier.html : les voir toutes) */
import fs from "node:fs";
const PAGE = new URL("../../index.html", import.meta.url);
const A = "<!-- icônes : tools/ui/icones.mjs -->", Z = "<!-- fin des icônes -->", CERNE = "#071a2e";

/* teintes : biseau vif, biseau clair, face, reflet de la face, biseau sombre, dessous */
const T = {
  argent: ["#ffffff", "#dcedf8", "#b4d0e4", "#cfe3f1", "#7ea3bf", "#55799a"],
  or: ["#fff6cf", "#ffe38a", "#f9bb3c", "#ffd061", "#d08519", "#9a5a10"],
  eau: ["#eafdff", "#a5f0fb", "#3fc3e6", "#6cdaf3", "#1f86bd", "#155c92"],
  violet: ["#f0e4ff", "#c9a6ff", "#8d4df2", "#a871ff", "#6227c4", "#431790"],
  vert: ["#e6fff0", "#a0f2c3", "#37c27e", "#62da9c", "#1f8a57", "#14633d"],
  rubis: ["#ffe9e2", "#ffab96", "#ef5046", "#ff786a", "#b32a34", "#7c1926"],
  bois: ["#ffe3bd", "#e0ae76", "#b0733d", "#c68a52", "#7c4a22", "#563015"],
  page: ["#ffffff", "#fff5dc", "#f0deb4", "#fbedcb", "#c9ab74", "#9c7f4e"],
  nuit: ["#5a86a8", "#2f5675", "#12304b", "#1a3d5c", "#0b2238", "#071a2e"]
};
const aire = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
const n1 = (v) => String(Math.round(v * 10) / 10).replace(/^(-?)0\./, "$1.");
const trace = (p) => "M" + p.map((q) => n1(q[0]) + " " + n1(q[1])).join("L") + "z";
const miroir = (p) => p.map(([x, y]) => [48 - x, y]).reverse();
const tourne = (p, a, cx = 24, cy = 24) => { const c = Math.cos(a), s = Math.sin(a); return p.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]); };
const rond = (cx, cy, r, n, a = Math.PI / n) => Array.from({ length: n }, (_, i) => [cx + r * Math.sin(a + i * 2 * Math.PI / n), cy - r * Math.cos(a + i * 2 * Math.PI / n)]);
/* lumière reçue par un bord, d'après sa normale */
function ton(a, b, t) { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, k = (dy * -0.5 + -dx * -0.86) / l; return t[k > 0.55 ? 0 : k > 0.05 ? 1 : k > -0.6 ? 4 : 5]; }
function rentre(p, d) {
  return p.map((q, i) => {
    const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length], u = [q[0] - a[0], q[1] - a[1]], v = [b[0] - q[0], b[1] - q[1]], lu = Math.hypot(...u), lv = Math.hypot(...v);
    const nu = [-u[1] / lu, u[0] / lu], nv = [-v[1] / lv, v[0] / lv], k = Math.max(0.45, 1 + nu[0] * nv[0] + nu[1] * nv[1]);
    return [q[0] + (nu[0] + nv[0]) * d / k, q[1] + (nu[1] + nv[1]) * d / k];
  });
}
/* garde ce qui est au-dessus d'une oblique : le reflet des boutons */
function coupe(p, c) {
  const f = ([x, y]) => c - (x * 0.45 + y), o = [];
  p.forEach((a, i) => { const b = p[(i + 1) % p.length], fa = f(a), fb = f(b); if (fa >= 0) o.push(a); if (fa * fb < 0) { const k = fa / (fa - fb); o.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); } });
  return o;
}
class Icone {
  constructor() { this.bord = []; this.corps = []; }
  plein(p, c) { const k = this.corps[this.corps.length - 1]; if (k && k[0] === c) k[1] += trace(p); else this.corps.push([c, trace(p)]); return this; }
  cerne(p) { this.bord.push(trace(p)); return this; }
  /* pierre à face plate */
  bloc(p, t, d = 2.4) {
    if (aire(p) < 0) p = p.slice().reverse();
    t = T[t]; const q = rentre(p, d), y = p.map((a) => a[0] * 0.45 + a[1]), lo = Math.min(...y), hi = Math.max(...y);
    this.cerne(p); this.plein(p, t[2]);
    p.forEach((a, i) => { const j = (i + 1) % p.length; this.plein([a, p[j], q[j], q[i]], ton(a, p[j], t)); });
    this.plein(q, t[2]); const r = coupe(q, lo + (hi - lo) * 0.46); if (r.length > 2) this.plein(r, t[3]);
    return this;
  }
  /* pierre en pointe : toutes ses facettes se rejoignent */
  gemme(p, t, s) {
    if (aire(p) < 0) p = p.slice().reverse();
    s = s || p.reduce((m, a) => [m[0] + a[0] / p.length, m[1] + a[1] / p.length], [0, 0]); this.cerne(p); this.plein(p, T[t][2]);
    p.forEach((a, i) => { const b = p[(i + 1) % p.length], k = ton(a, b, T[t]); this.plein([a, b, s], k === T[t][4] ? T[t][2] : k === T[t][5] ? T[t][4] : k); });
    return this;
  }
  anneau(cx, cy, R, r, n, t) {
    const a = rond(cx, cy, R, n), m = rond(cx, cy, (R + r) / 2, n), b = rond(cx, cy, r, n); t = T[t];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.cerne([a[i], a[j], b[j], b[i]]); this.plein([a[i], a[j], m[j], m[i]], ton(a[i], a[j], t)); this.plein([m[i], m[j], b[j], b[i]], ton(b[j], b[i], t)); }
    return this;
  }
  get svg() { return `<path d="${this.bord.join("")}" fill="${CERNE}" stroke="${CERNE}" stroke-width="3" stroke-linejoin="round"/>` + this.corps.map(([c, d]) => `<path fill="${c}" d="${d}"/>`).join(""); }
}
const I = () => new Icone(), box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const pion = (i, x, y, k, t) => i.bloc([[-9, 30], [-6, 14], [-4, 11], [4, 11], [6, 14], [9, 30]].map(([a, b]) => [x + a * k, y + b * k]), t, 2).bloc(rond(x, y + 5 * k, 7.5 * k, 8), t, 2.2);
const roue = (i, t) => { for (let k = 0; k < 8; k++) i.bloc(tourne([[19.5, 11], [21, 2], [27, 2], [28.5, 11]], k * Math.PI / 4), t, 1.6); return i.anneau(24, 24, 17, 7, 16, t); };
const croix = (x, y, r, e) => [[x - e, y - r], [x + e, y - r], [x + e, y - e], [x + r, y - e], [x + r, y + e], [x + e, y + e], [x + e, y + r], [x - e, y + r], [x - e, y + e], [x - r, y + e], [x - r, y - e], [x - e, y - e]];
const epee = (i) => i.bloc([[14, 29], [19, 34], [9, 44], [4, 39]], "bois", 1.8).cerne([[45, 3], [43, 13], [22, 34], [14, 26], [35, 5]])
  .plein([[45, 3], [35, 5], [14, 26], [18, 30]], T.argent[0]).plein([[45, 3], [43, 13], [22, 34], [18, 30]], T.argent[4]).bloc([[8, 24], [12, 20], [28, 36], [24, 40]], "or", 2);
const coeur = [[24, 45], [4, 24], [3, 14], [10, 6], [18, 6], [24, 12], [30, 6], [38, 6], [45, 14], [44, 24]];

const ICONES = {
  /* menu */
  reglages: () => roue(I(), "argent"),
  accueil: () => I().bloc(box(33, 5, 6, 14), "bois", 1.6).bloc([[9, 24], [24, 11], [39, 24], [39, 45], [9, 45]], "argent").bloc([[18, 32], [24, 27], [30, 32], [30, 45], [18, 45]], "or", 2).bloc([[24, 3], [46, 23], [40, 29], [24, 15], [8, 29], [2, 23]], "violet", 2.4),
  champions: () => { const c = [[11, 20], [2, 15], [1, 3], [8, 9], [15, 11]], i = I().bloc(c, "or", 1.8).bloc(miroir(c), "or", 1.8).bloc([[24, 5], [37, 11], [40, 26], [34, 40], [24, 46], [14, 40], [8, 26], [11, 11]], "argent", 2.6); return i.plein([[12, 21], [22, 24], [26, 24], [36, 21], [34, 29], [27, 30], [26.500, 41], [21.500, 41], [21, 30], [14, 29]], CERNE).plein([[14.500, 24], [20.500, 26], [19.500, 28], [15.500, 27.500]], T.eau[1]).plein([[33.500, 24], [27.500, 26], [28.500, 28], [32.500, 27.500]], T.eau[1]); },
  terrains: () => I().bloc([[3, 12], [17, 6], [17, 38], [3, 44]], "page", 1.6).bloc([[31, 12], [45, 6], [45, 38], [31, 44]], "page", 1.6).bloc([[17, 6], [31, 12], [31, 44], [17, 38]], "page", 1.6).plein([[17, 7.500], [29.500, 13], [29.500, 41.500], [18.500, 37]], T.page[4]).plein([[4.600, 34], [15.400, 26], [15.400, 36], [4.600, 41]], T.vert[2]).plein([[18.500, 25], [29.500, 31], [29.500, 41.500], [18.500, 37]], T.vert[4]).plein([[32.600, 31], [43.400, 27], [43.400, 37], [32.600, 41.500]], T.vert[2]).bloc([[31, 31], [22, 17], [23, 8], [31, 3], [39, 8], [40, 17]], "rubis", 2.4).plein(rond(31, 13.500, 4, 8), "#fff"),
  histoire: () => { const g = [[24, 13], [14, 8], [4, 8], [4, 36], [14, 36], [24, 41]]; return I().bloc([[1, 13], [47, 13], [47, 42], [28, 42], [24, 46], [20, 42], [1, 42]], "violet", 2).bloc(g, "page", 1.8).bloc(miroir(g), "page", 1.8).plein([[8, 16], [14, 16], [20, 19], [20, 21.500], [14, 18.500], [8, 18.500]], T.page[5]).plein([[8, 23], [14, 23], [20, 26], [20, 28.500], [14, 25.500], [8, 25.500]], T.page[5]).bloc([[31, 4], [39, 4], [39, 27], [35, 22], [31, 27]], "or", 1.8); },
  boutique: () => { const i = I().bloc(box(6, 16, 36, 29), "bois", 2).plein(box(11, 24, 26, 16), CERNE).gemme([[24, 22], [32, 29], [24, 41], [16, 29]], "eau", [22, 30]); for (let k = 0; k < 4; k++) { const a = 7 + k * 8.500, b = 2 + k * 11; i.bloc([[a, 3], [a + 8.500, 3], [b + 11, 16], [b + 11, 20], [b + 5.500, 24], [b, 20], [b, 16]], k % 2 ? "argent" : "rubis", 1.700); } return i; },
  /* façons de jouer */
  local: () => pion(pion(I(), 34, 3, 1.25, "violet"), 15, 7, 1.25, "or"),
  ai: () => I().bloc(box(22, 5, 4, 10), "argent", 1).gemme(rond(24, 5, 4.500, 6), "or").bloc(box(1, 22, 8, 14), "eau", 1.800).bloc(box(39, 22, 8, 14), "eau", 1.800).bloc([[11, 12], [37, 12], [42, 17], [42, 40], [37, 45], [11, 45], [6, 40], [6, 17]], "argent", 2.800).plein([[12, 20], [36, 20], [36, 31], [33, 34], [15, 34], [12, 31]], CERNE).plein(rond(18, 27, 4, 6), T.eau[1]).plein(rond(30, 27, 4, 6), T.eau[1]).plein(box(17, 37.500, 14, 2.500), T.argent[5]),
  online: () => I().gemme(rond(24, 24, 20.500, 12), "eau", [19, 17]).plein([[10, 13], [19, 8], [25, 12], [22, 18], [25, 23], [18, 30], [13, 24], [7, 22]], T.vert[2]).plein([[10, 13], [19, 8], [25, 12], [15, 17]], T.vert[1]).plein([[29, 22], [37, 19], [41, 24], [37, 34], [30, 38], [27, 30]], T.vert[4]).plein([[29, 22], [37, 19], [41, 24], [34, 27]], T.vert[2]).plein([[30, 7], [36, 10], [32, 13]], T.vert[2]),
  /* partie */
  attack: () => epee(I()),
  swap: () => I().bloc([[3, 10], [27, 10], [27, 3], [45, 15], [27, 26], [27, 19], [3, 19]], "eau", 2).bloc([[45, 29], [21, 29], [21, 22], [3, 33], [21, 45], [21, 38], [45, 38]], "or", 2),
  undo: () => I().bloc([[3, 18], [18, 3], [18, 12], [33, 12], [45, 22], [45, 34], [35, 45], [14, 45], [14, 36], [31, 36], [36, 31], [36, 26], [30, 21], [18, 21], [18, 33]], "argent", 2.300),
  end: () => I().bloc([[6, 4], [33, 24], [6, 44]], "or", 3).bloc(box(35, 5, 9, 38), "or", 2.300),
  move: () => I().bloc([[24, 2], [33, 12], [28, 12], [28, 20], [36, 20], [36, 15], [46, 24], [36, 33], [36, 28], [28, 28], [28, 36], [33, 36], [24, 46], [15, 36], [20, 36], [20, 28], [12, 28], [12, 33], [2, 24], [12, 15], [12, 20], [20, 20], [20, 12], [15, 12]], "eau", 1.600),
  tactical: () => pion(I().cerne([[24, 15], [47, 29], [47, 34], [24, 47], [1, 34], [1, 29]]).plein([[1, 29], [24, 43], [24, 47], [1, 34]], T.argent[4]).plein([[47, 29], [24, 43], [24, 47], [47, 34]], T.argent[5]).plein([[24, 15], [47, 29], [24, 43], [1, 29]], T.argent[1]).plein([[12.500, 22], [24, 29], [12.500, 36], [1, 29]], T.eau[2]).plein([[35.500, 22], [47, 29], [35.500, 36], [24, 29]], T.eau[2]), 24, 2, 0.95, "or"),
  top: () => { const i = I().bloc(box(3, 3, 42, 42), "argent", 2.600); [[6, 6], [30, 6], [18, 18], [6, 30], [30, 30]].forEach(([x, y]) => i.plein(box(x, y, 12, 12), T.eau[2])); return i.gemme(rond(24, 24, 7.500, 8), "or"); },
  close: () => I().bloc([[3, 46], [6, 34], [17, 28], [31, 28], [42, 34], [45, 46]], "violet", 2.600).bloc(rond(24, 15, 12.500, 8), "or", 3),
  first: () => I().bloc([[1, 24], [12, 12], [24, 8], [36, 12], [47, 24], [36, 36], [24, 40], [12, 36]], "argent", 2.400).gemme(rond(24, 24, 11, 10), "eau", [22, 21]).plein(rond(24, 24, 5, 8), CERNE).plein(rond(20.500, 19.500, 2.600, 6), "#fff"),
  menu: () => I().bloc(box(4, 6, 40, 9), "argent", 2.200).bloc(box(4, 20, 40, 9), "argent", 2.200).bloc(box(4, 34, 40, 9), "argent", 2.200),
  quitter: () => I().bloc([[4, 3], [28, 3], [28, 45], [4, 45]], "bois", 2.400).plein(box(9, 8, 14, 32), CERNE).bloc([[14, 19], [30, 19], [30, 10], [46, 24], [30, 38], [30, 29], [14, 29]], "rubis", 2.300),
  crayon: () => I().bloc([[33, 3], [45, 15], [39, 21], [27, 9]], "rubis", 2).bloc([[27, 9], [39, 21], [18, 42], [6, 30]], "or", 2.300).bloc([[6, 30], [18, 42], [3, 45]], "page", 1.800).plein([[4.500, 37.500], [10.500, 43.500], [3, 45]], CERNE),
  /* capacités de la V0.1 */
  koga: () => { const i = I(); [[2, 10], [15, 4], [28, 8]].forEach(([x, y]) => i.cerne([[x + 3, y], [x + 11, y + 3], [x + 14, y + 20], [x + 11, y + 37], [x + 5, y + 20]]).plein([[x + 3, y], [x + 8, y + 19], [x + 11, y + 37], [x + 5, y + 20]], T.rubis[1]).plein([[x + 3, y], [x + 11, y + 3], [x + 14, y + 20], [x + 11, y + 37], [x + 8, y + 19]], T.rubis[2])); return i; },
  jay: () => { const f = [[23, 27], [11, 26], [3, 16], [3, 6], [14, 8], [22, 16]]; return I().bloc(box(21.500, 22, 5, 20), "vert", 1.400).cerne(f).plein([f[0], f[1], f[2], f[3]], T.vert[4]).plein([f[0], f[3], f[4], f[5]], T.vert[1]).cerne(miroir(f)).plein([[25, 27], [26, 16], [34, 8], [45, 6]], T.vert[3]).plein([[25, 27], [45, 6], [45, 16], [37, 26]], T.vert[5]).bloc([[7, 38], [41, 38], [36, 46], [12, 46]], "bois", 2); },
  braut: () => { const e = Array.from({ length: 16 }, (_, k) => { const a = k * Math.PI / 8, r = k % 2 ? 14 : 23; return [24 + r * Math.sin(a), 24 - r * Math.cos(a)]; }), i = I().gemme(e, "or", [24, 24]); [11, 17.500, 24, 30.500].forEach((x) => i.bloc(box(x, 13, 6.500, 13), "bois", 1.500)); return i.bloc([[11, 24], [37, 24], [37, 32], [32, 38], [16, 38], [11, 32]], "bois", 2).bloc([[9, 23], [24, 23], [26, 27], [22, 31], [9, 30]], "bois", 1.700); },
  scrab: () => { const i = I(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; [[[24, 22], [20, 13], [24, 1], [28, 13]], [[23, 14], [15, 11], [15, 6], [23, 10]], [[25, 14], [33, 11], [33, 6], [25, 10]]].forEach((p, n) => i.gemme(tourne(p, a), "eau", n ? undefined : tourne([[23, 12]], a)[0])); } return i.gemme(rond(24, 24, 6.500, 6), "argent"); },
  ad: () => I().bloc(coeur, "rubis", 3).bloc(croix(24, 23, 10, 3.600), "argent", 1.500),
  abyss: () => I().gemme([[10, 20], [3, 29], [6, 45], [17, 45]], "violet", [8, 30]).gemme([[38, 20], [45, 29], [42, 45], [31, 45]], "violet", [39, 30]).cerne([[24, 2], [34, 13], [32, 45], [16, 45], [14, 13]]).plein([[24, 2], [14, 13], [21, 16]], T.eau[0]).plein([[24, 2], [21, 16], [34, 13]], T.eau[1]).plein([[14, 13], [21, 16], [22, 45], [16, 45]], T.eau[3]).plein([[21, 16], [34, 13], [32, 45], [22, 45]], T.eau[4]),
  cazou: () => pion(I().cerne(box(9, 8, 2, 22)).cerne(box(37, 8, 2, 22)).plein(box(9, 8, 2, 22), T.page[1]).plein(box(37, 8, 2, 22), T.page[1]).plein([[9, 28], [18, 33], [18, 36], [9, 31]], T.page[1]).plein([[39, 28], [30, 33], [30, 36], [39, 31]], T.page[1]), 24, 15, 1, "violet").bloc([[2, 4], [46, 4], [46, 11], [28, 11], [28, 15], [20, 15], [20, 11], [2, 11]], "or", 2),
  prince: () => { const i = I().bloc([[3, 22], [5, 14], [13, 12], [18, 4], [29, 3], [35, 10], [43, 13], [46, 21], [41, 28], [8, 28]], "violet", 2.800); [[12, 32], [24, 34], [36, 32]].forEach(([x, y]) => i.gemme([[x, y - 1], [x + 4, y + 7], [x, y + 12], [x - 4, y + 7]], "eau", [x - 0.500, y + 6])); return i; },
  vini: () => I().bloc([[35, 3], [45, 6], [45, 42], [35, 45]], "eau", 2.200).bloc([[3, 9], [8, 3], [36, 21], [36, 28], [19, 38], [22, 44], [3, 45], [9, 28], [13, 32], [24, 24.500]], "or", 2),
  xixz: () => { const i = I().anneau(24, 24, 22, 14.500, 16, "vert"); [[0, 16], [2.300, 16], [-2.300, 16]].forEach(([a, l]) => i.bloc(tourne([[21, 24 - l], [27, 24 - l], [27, 24], [21, 24]], a), "vert", 1.600)); return i.gemme(rond(24, 24, 4.500, 8), "vert"); },
  /* bilan */
  coupe: () => I().anneau(10, 13, 8, 4.500, 8, "or").anneau(38, 13, 8, 4.500, 8, "or").bloc([[10, 3], [38, 3], [36, 20], [28, 29], [28, 35], [20, 35], [20, 29], [12, 20]], "or", 2.600).bloc([[13, 36], [35, 36], [38, 45], [10, 45]], "bois", 2),
  soin: () => I().bloc(croix(24, 24, 21, 7.500), "vert", 2.800),
  eclair: () => I().bloc([[29, 2], [8, 27], [20, 27], [15, 46], [40, 19], [27, 19]], "or", 2.400),
  sablier: () => I().gemme([[10, 7], [38, 7], [24, 25]], "eau", [22, 12]).gemme([[24, 23], [38, 41], [10, 41]], "or", [22, 36]).bloc(box(6, 2, 36, 7), "bois", 1.800).bloc(box(6, 39, 36, 7), "bois", 1.800)
};
const sortie = Object.entries(ICONES).map(([n, f]) => `  <symbol id="ic-${n}" viewBox="0 0 48 48">${f().svg}</symbol>`).join("\n");
const k = process.argv.indexOf("--planche");
if (k > 0) {
  const u = (n, s) => `<svg width="${s}" height="${s}"><use href="#ic-${n}"/></svg>`;
  fs.writeFileSync(process.argv[k + 1], `<body style="margin:0;background:#123652;color:#fff;font:12px sans-serif"><svg width="0" height="0" style="position:absolute">${sortie}</svg><div style="display:grid;grid-template-columns:repeat(8,1fr);gap:10px;padding:12px">${Object.keys(ICONES).map((n) => `<div style="text-align:center">${u(n, 84)} ${u(n, 26)}<br>${n}</div>`).join("")}</div>`);
} else {
  const h = fs.readFileSync(PAGE, "utf8"), a = h.indexOf(A), z = h.indexOf(Z);
  if (a < 0 || z < a) throw new Error("Repères absents d'index.html");
  fs.writeFileSync(PAGE, h.slice(0, a) + A + '\n  <svg width="0" height="0" style="position:absolute" aria-hidden="true">\n' + sortie + "\n  </svg>\n  " + h.slice(z));
  console.log(Object.keys(ICONES).length + " icônes, " + Math.round(sortie.length / 1024) + " Ko");
}
