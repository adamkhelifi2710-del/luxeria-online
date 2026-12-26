/* node portraits.mjs [adresse] : refait portraits*.png, les visages de l'écran de draft, avec le moteur
   et la matière du jeu. Le jeu doit tourner (npm start) ; demande Playwright.
   Cadre de chaque héros : [x, y, demi-hauteur], depuis l'os de la tête, en unités du plateau. */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const { chromium } = createRequire(import.meta.url)('playwright');
const FACES = ['abyss', 'ad', 'ark', 'betta', 'braut', 'calix', 'cazou', 'dicrum', 'fakie', 'guard', 'jay', 'koga', 'moms', 'prince', 'ranium', 'rapido', 'scrab', 'se7en', 'vini', 'xixz'], N = 192, K = 3;   // ordre de draft.js
const FRAME = { abyss: [0, .07, .31], ad: [0, .06, .215], braut: [0, .09, .25], cazou: [0, .04, .225], jay: [0, .10, .26], koga: [0, .06, .205], prince: [0, .05, .21], scrab: [0, .08, .235], vini: [0, .08, .225], xixz: [0, .01, .23],
  ark: [0, .075, .215], betta: [0, .06, .17], calix: [0, .05, .20], dicrum: [0, .085, .17], fakie: [0, .07, .16], guard: [0, .05, .165], ranium: [0, .095, .195], rapido: [0, .055, .155], se7en: [0, .055, .13], moms: [0, .062, .162] };

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
await page.goto(process.argv[2] || 'http://localhost:3000');
await page.waitForFunction('window.__GLTFLoader && window.LuxAnim && window.__lux3d');
for (const skin of ['', 'or', 'violet', 'magenta']) {
  const urls = await page.evaluate(async ([FACES, FRAME, S, skin]) => {
    const T = THREE, R = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    R.setSize(S, S, false); R.outputEncoding = T.sRGBEncoding; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.12; R.setClearColor(0, 0);
    const load = new window.__GLTFLoader(); load.setMeshoptDecoder(window.__MeshoptDecoder); const out = [];      // un visage à la fois : la bande entière dépasse la taille admise par WebGL
    for (let i = 0; i < FACES.length; i++) {
      const id = FACES[i], g = await new Promise((ok, ko) => load.load(window.__lux3d.modelUrl(id), ok, undefined, ko)), s = new T.Scene(), [x, y, h] = FRAME[id];
      s.add(new T.HemisphereLight(0xb9d2ff, 0x3a3346, 1));
      for (const [c, p, at] of [[0xfff2dd, 1.8, [3, 5, 7]], [0x7fb2ff, .55, [-6, 4, -4]]]) { const l = new T.DirectionalLight(c, p); l.position.set(...at); s.add(l); }
      const a = LuxAnim.create(T, g.scene, id, skin); a.t = 0; a.update(0, 0); a.root.rotation.y = -.22; s.add(a.root); s.updateMatrixWorld(true);
      const v = new T.Vector3(); a.bones.head.getWorldPosition(v); v.x += x; v.y += y;
      const D = 6, c = new T.PerspectiveCamera(2 * Math.atan(h / D) * 180 / Math.PI, 1, .1, 30); c.position.set(v.x, v.y + .35, v.z + D); c.lookAt(v);
      R.render(s, c); out.push(R.domElement.toDataURL('image/png'));
    }
    R.dispose(); return out;
  }, [FACES, FRAME, N * K, skin]);
  const file = fileURLToPath(new URL(`../../portraits${skin && '-' + skin}.png`, import.meta.url));
  const faces = await Promise.all(urls.map((u) => sharp(Buffer.from(u.split(',')[1], 'base64')).resize(N, N, { kernel: 'lanczos3' }).png().toBuffer()));
  await sharp({ create: { width: N * FACES.length, height: N, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(faces.map((input, i) => ({ input, left: i * N, top: 0 }))).png({ palette: true, colours: 256, quality: 100, dither: .6, effort: 10 }).toFile(process.env.SORTIE ? `${process.env.SORTIE}/portraits${skin && '-' + skin}.png` : file);
  console.log(file);
}
await browser.close();
