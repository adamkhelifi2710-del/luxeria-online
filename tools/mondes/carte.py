"""La carte du monde de Luxeria, d'après le dessin de l'utilisateur (1671 × 941) : onze lieux, explorables de près.
   python carte.py [--vite] sortie.glb ; les points du dessin sont posés au sol par U(). Six pixels = 1 unité."""
import sys
from carte_pieces import *

VITE = "--vite" in sys.argv
M = Monde("carte", 91); R = M.rnd
SOLEIL = [-.60, .60, .46]; HT = 5.4
U = lambda p: np.array([(p[0] - 835) / 6, (p[1] - 470) / 6 * 1.3]); L = lambda l: np.array([U(p) for p in l])
COTE = L([[450,172],[520,150],[620,120],[700,92],[830,72],[950,62],[1060,82],[1160,108],[1240,145],[1320,185],[1400,215],[1445,245],[1495,272],[1535,300],[1560,335],[1548,372],[1505,392],[1515,440],[1540,490],[1536,560],[1500,612],[1400,652],[1330,664],[1250,650],[1205,640],[1260,672],[1292,725],[1285,770],[1235,800],[1180,790],[1130,815],[1070,842],[1000,838],[930,846],[860,850],[790,828],[742,792],[712,800],[660,826],[590,822],[500,796],[420,770],[345,742],[372,700],[428,668],[440,622],[420,600],[350,592],[285,562],[318,522],[352,486],[338,452],[392,418],[412,384],[372,352],[382,328],[312,296],[340,252],[402,222],[440,196]])
ILE = L([[100,165],[120,110],[180,82],[250,62],[330,78],[400,95],[452,128],[418,165],[384,188],[388,226],[310,238],[240,222],[170,226],[116,196]])
ILOTS = [(78,468,5.5),(125,512,3.2),(70,552,3),(165,578,5),(215,600,5.6),(322,640,5),(390,630,3),(247,656,2.8),(286,690,2.4),(52,352,4.4),(40,398,3.6),(30,446,2.6),(66,145,4),(135,234,3.4),(1350,118,5),(1412,165,7),(1484,218,6.2),(1590,370,4),(1620,440,7.4),(1326,752,5.4),(1428,760,6.2),(1362,830,6.6),(1236,870,3),(1500,700,2.6)]
GLACE = L([[430,160],[640,100],[940,40],[1180,90],[1330,182],[1240,222],[1180,236],[1130,232],[1085,240],[1040,230],[990,240],[930,232],[880,240],[820,228],[760,236],[700,222],[650,226],[590,206],[520,212],[430,205]])
SABLE = L([[1262,216],[1340,170],[1600,300],[1590,385],[1500,398],[1470,430],[1400,424],[1340,436],[1270,424],[1215,448],[1160,430],[1128,392],[1140,345],[1180,300],[1200,250]])
LAVE = chemin(L([[500,436],[590,448],[645,482],[700,522],[790,556],[870,588],[950,592],[1005,556],[1085,516],[1172,482]]), 120)
RIVES = [chemin(L([[1030,236],[1072,286],[1076,330],[1050,372],[985,408],[940,440],[930,482],[936,530],[938,566]]), 80), chemin(L([[800,232],[760,290],[708,322],[700,372],[660,410]]), 60), chemin(L([[985,606],[1040,650],[1120,662],[1206,648]]), 60)]
AT = {k: U(p) for k, p in dict(volcan=(255,138), cite=(228,395), arbre=(560,322), royaume=(925,325), crane=(1432,300), canyon=(845,505), casino=(1340,545), port=(560,735), neon=(930,752)).items()}
ROUTES = [chemin(L(l), 90) for l in ([[590,352],[660,366],[760,352],[820,345]], [[1030,352],[1110,372],[1190,352],[1290,350],[1370,335]], [[925,402],[895,440],[800,500],[772,560],[745,625],[700,660],[650,690]], [[745,625],[820,650],[870,690]], [[1000,690],[1060,640],[1120,602],[1180,580]], [[560,362],[500,395],[440,425],[420,500],[470,580],[520,660]], [[925,250],[935,225],[960,190]], [[1060,640],[1160,700],[1230,740]], [[760,352],[730,400],[700,450],[690,500],[620,560],[520,600]])]
PONTS = [(775, 548, .25), (1052, 532, -.35)]
ANCRES = {"foret": [[480,225],[390,265],[560,300],[470,330],[430,400],[620,340],[640,240],[400,480],[340,550],[480,510],[540,575],[690,290],[450,585]], "royaume": [[930,290],[850,330],[1000,340],[780,290],[1090,290],[800,390],[930,400],[1060,370],[1110,330]], "canyon": [[600,425],[660,450],[760,480],[850,520],[940,550],[1000,500],[1080,460],[880,450],[1150,450]], "plaine": [[680,620],[780,640],[870,640],[980,640],[1080,620],[1180,700],[1240,750],[1120,760],[1040,820],[680,565],[1100,560],[800,600]], "port": [[450,720],[560,730],[650,750],[560,790],[400,745]], "neon": [[930,760],[830,780],[1030,760],[900,820]], "casino": [[1340,540],[1230,540],[1440,540],[1340,620],[1400,480],[1480,560]]}
NOMS = list(ANCRES); AN = np.concatenate([L(ANCRES[k]) for k in NOMS]); AI = np.concatenate([[i] * len(ANCRES[k]) for i, k in enumerate(NOMS)])


# ---------------------------------------------------------------- relief
@nb.njit(cache=True)
def _dedans(x, z, P, s):
    for k in range(x.size):
        c = False; j = len(P) - 1
        for i in range(len(P)):
            if (P[i, 1] > z[k]) != (P[j, 1] > z[k]) and x[k] < (P[j, 0] - P[i, 0]) * (z[k] - P[i, 1]) / (P[j, 1] - P[i, 1]) + P[i, 0]: c = not c
            j = i
        s[k] = c
def signe(x, z, P):
    """Distance au bord d'un polygone, positive dedans."""
    s = np.empty(x.size, np.bool_); _dedans(x.ravel().copy(), z.ravel().copy(), P, s); return proche(x, z, np.vstack([P, P[:1]]))[0] * np.where(s.reshape(x.shape), 1, -1)
def bord(x, z):
    """Distance à la mer (positive à terre) ; le deuxième nombre dit s'il s'agit d'un îlot."""
    u, v = x + bruit(x, z, .11, 3, graine=1) * 2.2, z + bruit(x, z, .11, 3, graine=2) * 2.2; d = np.maximum(signe(u, v, COTE), signe(u, v, ILE)); e = np.full(x.shape, -99.0)
    for a, b, r in ILOTS: q = U((a, b)); e = np.maximum(e, r - np.hypot(u - q[0], v - q[1]))
    return np.maximum(d, e), e > d
def zone(x, z):
    u, v = x + bruit(x, z, .09, 3, graine=3) * 4, z + bruit(x, z, .09, 3, graine=4) * 4; d = (u[:, None] - AN[:, 0]) ** 2 + (v[:, None] - AN[:, 1]) ** 2; k = AI[d.argmin(1)]; n = np.array(NOMS)[k].astype("U8")
    n[(n == "neon") & (np.hypot(x - AT["neon"][0], z - AT["neon"][1]) > 23.5)] = "plaine"; n[(n == "casino") & (np.hypot(x - AT["casino"][0], z - AT["casino"][1]) > 30.5)] = "plaine"; n[signe(u, v, SABLE) > 0] = "sable"; n[signe(x, z, GLACE) > -.6] = "glace"; n[signe(x, z, ILE) > -6] = "ile"; return n
def plat(x, z, c, r0, r1): return pas(r1, r0, np.hypot(x - c[0], z - c[1]))
def hauteur(x, z):
    d, ilot = bord(x, z); h = HT + bruit(x, z, .07, 3, graine=5) * 1.1 + bruit(x, z, .25, 2, graine=6) * .35; g = signe(x, z, GLACE); s = signe(x + bruit(x, z, .1, 2, graine=7) * 2, z, SABLE)
    h = h + pas(-.4, .8, g) * 5.0 + pas(0, 26, g) * 4 + pas(-.5, 1.0, s) * (3.4 + bruit(x * .6, z, .16, 3, graine=8, crete=True) * 1.0); h = h + pas(1, 16, signe(x, z, ILE)) * 4.5 * (signe(x, z, ILE) > 0)
    for k, y, r in (("royaume", HT + .8, 21), ("casino", HT + 1.0, 27), ("port", HT - 1.6, 21), ("neon", HT - .2, 22)): h = h + (y - h) * plat(x, z, AT[k], r, r + 7) * (g < 0)
    h = h + 3.2 * np.exp(-((x - AT["arbre"][0]) ** 2 + (z - AT["arbre"][1]) ** 2) / 90); h = np.where(ilot, 3.4 + bruit(x, z, .3, 2, graine=9) * .5, h)
    for r in ROUTES: q = proche(x, z, r)[0]; h = h - .12 * pas(1.5, .7, q)
    for r in RIVES: q = proche(x, z, r)[0]; h = np.minimum(h, 3.9 + (np.maximum(h, 3.9) - 3.9) * pas(1.1, 2.6, q + bruit(x, z, .3, 2, graine=10) * .4))
    q = proche(x, z, LAVE)[0]; return .4 + (h - .4) * pas(3.0, 3.9, q + bruit(x, z, .3, 2, graine=11) * .5) if True else h
SOLS = {k: [lin(c) for c in v] for k, v in {"glace": (0xd3e2f2, 0xc6d9ee, 0xdbe8f5), "sable": (0xcf9e5a, 0xc79654, 0xd6a762), "foret": (0x3f8a3c, 0x3a823a, 0x46903e), "royaume": (0x6fa146, 0x689a43, 0x78a84a), "canyon": (0xa9683c, 0xa16239, 0xb17040), "plaine": (0x77a044, 0x6f9840, 0x80a848), "port": (0x8a6e52, 0x82684e, 0x917457), "neon": (0x3c4268, 0x383e62, 0x41476e), "casino": (0x64445e, 0x5e4059, 0x6a4863), "ile": (0x4f9a3c, 0x499239, 0x57a142)}.items()}
def couleur(x, y, z, N):
    k = zone(x, z); t = bruit(x, z, .07, 2, graine=31); i = np.where(t > .3, 2, np.where(t < -.3, 1, 0)); c = np.array([SOLS[a][b] for a, b in zip(k, i)]); ny = N[:, 1]; d, il = bord(x, z)
    roc = np.where((k == "glace")[:, None], lin(0x9ccdf2), np.where(((k == "sable") | (k == "canyon"))[:, None], lin(0xa8683a), lin(0x85776c))); c = np.where((ny < .80)[:, None], roc, c); c = np.where((il & (t > .1))[:, None], lin(0x86b348), c)
    for r in RIVES: c = np.where((proche(x, z, r)[0] < 1.9)[:, None], lin(0xcbb98a), c)
    c = np.where((proche(x, z, LAVE)[0] < 3.6)[:, None], lin(0x4a2a24), c); return c * (1 + R.uniform(-.03, .03, len(x)))[:, None]
e = 2.3 if VITE else 1.45; gx, gz = np.meshgrid(np.arange(-128, 142, e), np.arange(-104, 102, e * .866)); gx[1::2] += e / 2; P = np.c_[gx.ravel(), gz.ravel()] + R.uniform(-.25, .25, (gx.size, 2)) * e; b = bord(P[:, 0], P[:, 1])[0]; P = P[b > .25]
T = relief(P, hauteur, lambda x, y, z, p, N: np.ones((len(x), 3)), lambda x, z: bord(x, z)[0] > .5).eclate(); g = T.v.reshape(-1, 3, 3); n = np.cross(g[:, 1] - g[:, 0], g[:, 2] - g[:, 0]); n /= np.linalg.norm(n, axis=1)[:, None]; m = g.mean(1); T.c = np.repeat(np.clip(couleur(m[:, 0], m[:, 1], m[:, 2], n), 0, 1), 3, 0); M.ajoute(T)
sol = lambda x, z: float(hauteur(np.array([x], float), np.array([z], float))[0]); ou = lambda x, z: str(zone(np.array([x], float), np.array([z], float))[0])

# mer : facettes, hauts-fonds turquoise ; lagon de la cité
gx, gz = np.meshgrid(np.arange(-190, 205, 2.6), np.arange(-175, 165, 2.25)); gx[1::2] += 1.3; P = np.c_[gx.ravel(), gz.ravel()] + R.uniform(-.6, .6, (gx.size, 2)); loin = np.array([(math.cos(a) * 900, math.sin(a) * 900) for a in np.arange(24) / 24 * TAU])
def teinte_mer(x, y, z, p, N):
    d = -bord(x, z)[0]; c = mix(lin(0x49d6cf), lin(0x1f8fbe), pas(.5, 6, d)); c = mix(c, lin(0x14568f), pas(5, 17, d)); c = mix(c, lin(0x0f3f76), pas(16, 60, d)); q = np.hypot(x - AT["cite"][0], z - AT["cite"][1]); return mix(c, lin(0x2fd3cb), pas(35, 24, q + bruit(x, z, .1, 2) * 5) * .8) * (1 + bruit(x, z, .07, 3, graine=12) * .16)[:, None]
E = relief(np.vstack([P, loin]), lambda x, z: np.zeros(np.shape(x)), teinte_mer, lambda x, z: bord(x, z)[0] < 1.2); E.w = np.clip(-bord(E.v[:, 0], E.v[:, 2])[0] / 5.5, 0, 1); E = E.eclate(); E.c = np.clip(E.c * np.repeat(R.uniform(.93, 1.07, len(E.f)), 3)[:, None], 0, 1); M.ajoute(E, "eau")
def ruban(l, w, y, c, couche, v=1.0):
    d = np.gradient(l, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]; o = np.c_[-d[:, 1], d[:, 0]] * w; n = len(l); V = np.concatenate([np.c_[(l + o)[:, 0], np.full(n, y), (l + o)[:, 1]], np.c_[l[:, 0], np.full(n, y), l[:, 1]], np.c_[(l - o)[:, 0], np.full(n, y), (l - o)[:, 1]]]); F = [t for k in (0, 1) for i in range(n - 1) for t in ((k * n + i, k * n + n + i + 1, k * n + n + i), (k * n + i, k * n + i + 1, k * n + n + i + 1))]
    p = Piece(V, F, lin(c), None, [0] * n + [v] * n + [0] * n); m = V[np.array(F)]; bad = np.cross(m[:, 1] - m[:, 0], m[:, 2] - m[:, 0])[:, 1] < 0; p.f[bad] = p.f[bad][:, ::-1]; M.ajoute(p, couche)
for r in RIVES: ruban(r, 2.3, 4.75, 0x4fc4dc, "eau", .9)
ruban(LAVE, 3.7, 1.25, 0xff6a1c, "lave")

# ---------------------------------------------------------------- falaises
def longer(l, pas_, ferme=True):
    l = np.vstack([l, l[:1]]) if ferme else l; s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(l, axis=0), axis=1))]; n = int(s[-1] / pas_); u = (np.arange(n) + .5) / n * s[-1]; q = np.c_[np.interp(u, s, l[:, 0]), np.interp(u, s, l[:, 1])]; d = np.roll(q, -1, 0) - np.roll(q, 1, 0) if ferme else np.gradient(q, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]; return q, np.c_[d[:, 1], -d[:, 0]]
def cote_reelle(P, pas_):
    """Bord réel (après le bruit) : on avance de chaque point jusqu'à la mer."""
    q, n = longer(P, pas_); t = signe(*(q + n * .5).T, P) > 0; n[t] *= -1
    for _ in range(14): q = q + n * (np.clip(bord(q[:, 0], q[:, 1])[0], -2, 2) * .6)[:, None]
    return q, n
ROC = {"glace": (0x8fc4ec, 0xdde9f6), "sable": (0xa8683c, 0xd0a05c), "canyon": (0x9c5c36, 0xb07042), "port": (0x8a6c56, 0x8a7050), "neon": (0x6a6a8c, 0x6f9a4a), "casino": (0x9a6a5c, 0x9a7a52), "ile": (0x8a7260, 0x58a040)}
for P in (COTE, ILE):
    q, n = cote_reelle(P, 3.1); K = zone(q[:, 0] - n[:, 0] * 1.5, q[:, 1] - n[:, 1] * 1.5)
    for (x, z), (nx, nz), k in zip(q, n, K):
        y = sol(x - nx * 2.2, z - nz * 2.2); c, h = ROC.get(k, (0x8f7f70, 0x74a848)); a = math.atan2(nx, nz)
        M.ajoute(falaise(R, 5.0, y + 2.5, 4.4, lin(c) * R.uniform(.88, 1.12), h, 7, 4), at=(x - nx * .9, y + R.uniform(-.15, .35), z - nz * .9), ry=a)
        if R.random() < .72: t = y * R.uniform(.28, .74); M.ajoute(falaise(R, R.uniform(2.4, 4), t + 2, R.uniform(2.2, 3.2), lin(c) * R.uniform(.8, 1.05), h if R.random() < .65 else None, 6, 3), at=(x + nx * R.uniform(1.0, 2.2), t, z + nz * R.uniform(1.0, 2.2)), ry=a)
        if R.random() < .5: s = R.uniform(.8, 2.0); M.ajoute(rocher(R, s, s * 1.1, s, lin(c) * .8, 14), at=(x + nx * R.uniform(3, 5), -.3, z + nz * R.uniform(3, 5)), ry=a)
for i, (a, b, r) in enumerate(ILOTS):
    c = U((a, b)); m = max(5, int(r * 1.7))
    for j in range(m): t = (j + R.uniform(-.2, .2)) / m * TAU; h = R.uniform(2.4, 4.3); M.ajoute(falaise(R, r * .95, h + 2, r * .85, lin(0x8f7f70) * R.uniform(.85, 1.1), 0x74a848, 7, 3), at=(c[0] + math.sin(t) * r * .66, h, c[1] + math.cos(t) * r * .66), ry=t)
    M.ajoute(falaise(R, r * 1.3, 6, r * 1.3, 0x9a8a78, 0x7fb04c, 8, 3), at=(c[0], 4.2, c[1]))
    if i % 3 == 0 and r > 4: M.ajoute(pic(R, r * .5, r * 1.5, 0x8f8478, 0x7f9a58, 4, .8), at=(c[0] + r * .1, 4, c[1] - r * .2))
def paroi(l, c, h, prof, pas_=2.8, larg=4.2, herbe=True, ferme=False, saut=()):
    q, n = longer(l, pas_, ferme)
    for (x, z), (nx, nz) in zip(q, n):
        if bord(np.array([x]), np.array([z]))[0][0] < 1 or any(np.hypot(*(U(s[:2]) - (x, z))) < 3 for s in saut): continue
        y = max(sol(x - nx * s_, z - nz * s_) for s_ in (-3, 3)); M.ajoute(falaise(R, larg, y - prof + 1.0, larg * .8, lin(c) * R.uniform(.86, 1.14), h, 7, 4), at=(x, y + R.uniform(-.1, .5), z), ry=math.atan2(nx, nz))
paroi(GLACE[5:19], 0x86bfee, 0xdde9f6, 4.5, 2.6, 4.4); paroi(SABLE[3:-1], 0xa8683c, 0xd0a05c, 4.5, 3.0, 4.2); dl = np.gradient(LAVE, axis=0); dl /= np.linalg.norm(dl, axis=1)[:, None]; ol = np.c_[-dl[:, 1], dl[:, 0]]
for s in (-1, 1): paroi(LAVE + ol * s * 4.6, 0x9c5630 if s < 0 else 0x8a4e30, 0xb07042, 0, 2.5, 3.5, saut=PONTS)
for p in LAVE[::3]: a = R.uniform(0, 6); M.ajoute(rocher(R, *R.uniform(.5, 1.3, 3), 0x3a2422, 12), at=(p[0] + math.sin(a) * 2, 1.1, p[1] + math.cos(a) * 2), ry=a)

# ---------------------------------------------------------------- outils de pose
PRIS = []
class Lieu:
    def __init__(s, c, y=None, ry=0.0, e=1.0, r=0): s.c, s.ry, s.e = np.asarray(c, float), ry, e; s.y = sol(*s.c) if y is None else y; PRIS.append((*s.c, r))
    def __call__(s, p, x=0, z=0, y=0, ry=0.0, e=1.0, couche="pierre"):
        if p is None: return
        co, si = math.cos(s.ry), math.sin(s.ry); M.ajoute(p, couche, (s.c[0] + (x * co + z * si) * s.e, s.y + y * s.e, s.c[1] + (-x * si + z * co) * s.e), ry + s.ry, np.asarray(e) * s.e)
def pose(p, px, py, ry=0.0, e=1.0, dy=0.0, couche="pierre", r=0): x, z = U((px, py)); M.ajoute(p, couche, (x, sol(x, z) + dy, z), ry, e); PRIS.append((x, z, r)) if r else None
def chute(x, z, nx, nz, y0, y1, l=2.0):
    """Cascade : nappe qui sort, tombe, et bouillonne."""
    n = 9; u = np.linspace(0, 1, n); d = np.minimum(1, u * 4) * 1.5; h = y0 - (y0 - y1) * np.maximum(0, (u - .12) / .88) ** 1.15; V, W = [], []
    for s in (-1, -.33, .33, 1): V += [(x + nx * (q + .25 * (abs(s) < .5)) + nz * s * l / 2 * (1 + .25 * t), y, z + nz * (q + .25 * (abs(s) < .5)) - nx * s * l / 2 * (1 + .25 * t)) for q, y, t in zip(d, h, u)]; W += list(u)
    F = [f for s in range(3) for i in range(n - 1) for f in ((s * n + i, s * n + i + 1, s * n + n + i + 1), (s * n + i, s * n + n + i + 1, s * n + n + i))]; M.ajoute(Piece(V, F, lin(0xcdeef2), None, W), "chute")
    for i in range(6): r = R.uniform(.5, 1.0); M.ajoute(Piece(boule(1)[0] * r + [x + nx * 1.9 + R.uniform(-.5, .5) * l, y1 + .1, z + nz * 1.9 + R.uniform(-.5, .5) * l], boule(1)[1], lin(0xf4fdff)))
def cascade_cote(px, py, l=2.2):
    """Cascade à la côte la plus proche, vers le sud."""
    x, z = U((px, py)); t = np.arange(0, 30, .2); b = bord(np.full(t.size, x), z + t)[0]; z = z + t[np.argmax(b < 0)]; chute(x, z + .9, 0, 1, sol(x, z - 3) + .5, 0, l)

def dalles(l, large, c, passe=()):
    """Route pavée qui suit le sol : rangs de pierres, bordures plus claires."""
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(l, axis=0), axis=1))]; u = np.arange(.4, s[-1], .82); q = np.c_[np.interp(u, s, l[:, 0]), np.interp(u, s, l[:, 1])]; d = np.gradient(q, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]; n = np.c_[d[:, 1], -d[:, 0]]; c = lin(c)
    for i, (p, t, m) in enumerate(zip(q, d, n)):
        if any(np.hypot(*(p - a)) < r for a, r in passe) or min(proche(p[:1], p[1:], r)[0][0] for r in RIVES) < 2.2: continue
        a = math.atan2(t[0], t[1]); e = R.uniform(-.25, .25); b = [(-large / 2, e), (e, large / 2)]; h = [sol(*(p + m * v)) for v in (-large * .3, large * .3)]; f = (h[1] - h[0]) / (large * .6)
        for v0, v1 in b: v = (v0 + v1) / 2; o = p + m * v; M.ajoute(bloc(v1 - v0 - .07, .34, .75, c * R.uniform(.84, 1.12), .05), at=(o[0], (h[0] + h[1]) / 2 + f * v - .18, o[1]), ry=a, rz=math.atan(f))
for r in ROUTES: dalles(r, 2.1, 0xc2a67c, [(AT["casino"], 29.5), (AT["neon"], 24.5), (AT["royaume"], 22.5), (AT["crane"], 7), (U((775, 548)), 5), (U((1052, 532)), 5)] + [(q, 4.6) for q in LAVE[::4]])
exec(open(__file__.replace("carte.py", "carte_lieux.py"), encoding="utf8").read())

S = np.array(SOLEIL) / np.linalg.norm(SOLEIL)
def ciel(d): return mix(np.array([.98, .80, .78]) * .85, np.array([.44, .56, 1.0]) * .95, np.clip(d[:, 1], 0, 1) ** .6) + np.array([1.0, .66, .34]) * (np.clip(d @ S, 0, 1) ** 5)[:, None] * .9
for c, l in M.couches.items():
    for q in l:
        if not np.isfinite(q.v).all() or q.c.max() > 1.5 or q.w.max() > 1.01 or q.c.min() < 0: print("anormal", c, len(q.v), q.c.max(), q.w.max(), q.c.min(), q.v.mean(0)); q.c = np.clip(q.c, 0, 1); q.w = np.clip(q.w, 0, 1)
M.infos = {"soleil": SOLEIL, "monde": "carte"}
cuisson(M, SOLEIL, np.array([1.0, .84, .62]) * 2.6, ciel, rayons=24 if VITE else 96, emet={"feu": 6, "lave": 3.2, "pierre": 2.2})
for i, (c, q, N, vu, E) in enumerate(M.lum):                                                # facettes posées bord à bord : même lumière au même point
    if c in ("eau", "nuage"):
        _, g = np.unique(np.round(q.v, 3), axis=0, return_inverse=True); g = g.ravel(); n = np.bincount(g)
        for a in range(3): E[:, a] = (np.bincount(g, E[:, a]) / n)[g]
        vu[:] = (np.bincount(g, vu) / n)[g]
ecrire(M, sys.argv[-1])
