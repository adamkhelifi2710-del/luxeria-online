"""MOM'S taillee a facettes d'apres sa planche : python moms.py <dossier> <planche.png> <planche agrandie.png>.
Guerisseuse : chignon de boules sombres semees d'or, bandeau et losange, haut borde d'ivoire, manches bouffantes, jupe de voiles drapes et cordons de perles.
Seule la peau du visage reprend la peinture de la planche : une pose par vue (GARDES), tenue par des reperes (champ). Tout le reste est peint facette
par facette, aux teintes de la planche (vif), sur des volumes tailles en plans (galet), d'une seule peau (chair) ou en etoffe froissee (froisse)."""
from pieces import *

ip = lambda *L: PchipInterpolator(*np.array(sorted(L), float).T); g2 = (1, -1); S2 = lambda L: [(x * g, y, z) for g in g2 for x, y, z in L]
J = dict(hips=(None, (0, .535, 0)), spine=('hips', (0, .605, .004)), chest=('spine', (0, .690, 0)), neck=('chest', (0, .790, -.006)), head=('neck', (0, .822, 0)), hair=('head', (0, .915, -.030)), hairB=('head', (0, .858, -.060)), skirtF=('hips', (0, .545, .112)), skirtB=('hips', (0, .500, -.085)))
for s, g in (('L', 1), ('R', -1)):
    J |= {'shoulder' + s: ('chest', (.038 * g, .766, -.022)), 'upperArm' + s: ('shoulder' + s, (.085 * g, .753, -.032)), 'foreArm' + s: ('upperArm' + s, (.230 * g, .753, -.032)), 'hand' + s: ('foreArm' + s, (.352 * g, .753, -.032)), 'skirt' + s: ('hips', (.115 * g, .500, -.030)),
          'thigh' + s: ('hips', (.056 * g, .500, .003)), 'shin' + s: ('thigh' + s, (.070 * g, .300, .010)), 'foot' + s: ('shin' + s, (.088 * g, .090, -.010)), 'toe' + s: ('foot' + s, (.1035 * g, .036, .038))}
DROITE = dict(ua=(0, 4, -73), fa=(0, -12, -3), ha=(0, -4, -6)); 
GARDES = [dict(spine=(-1.7, 1.9, -4.1), chest=(-2.8, -5.5, 4.2), neck=(4.8, -6.7, 2.4), head=(2.7, 6, -6.4), uaL=(3.2, -5.7, -70.9), faL=(9.4, -13.7, -1.7), haL=(-11.8, -1.9, 1), uaR=(12.9, -9.4, -38.1), faR=(-9.3, -102.9, -25), haR=(6, 6, -13.1), thL=(-0.8, -20, 8.7), skL=(1.2, 0, 0), footL=(1.9, 2.2, -7.2), thR=(8.5, 2.4, -3.8), skR=(-5.2, 0, 0), footR=(0.4, 15.3, 14.2), glisse=dict(chest=(0.0134, -0.0105, -0.0156))),
          dict(hips=(-0, 2, -0.7), spine=(-6.9, -11, -1.5), chest=(1.6, 9.6, 3.6), neck=(12.3, -2.6, 3.3), head=(-9.8, 6.9, -13.9), uaL=(-4.3, 6.4, -66.9), faL=(-14.9, -3.4, -9.8), haL=(7.8, 0.7, 1), uaR=(26.5, 0.5, -44.1), faR=(7.4, -104.4, -11.6), haR=(-3.9, -2.2, -7.6), thL=(5.6, -5.8, -2.6), skL=(0.9, 0, 0), footL=(-2.8, 4.1, 0.7), thR=(3.9, -8.1, 1.2), skR=(-1.1, 0, 0), footR=(-1.5, 12.8, 1.6), glisse=dict(chest=(0.0035, -0.0114, -0.0014))),
          dict(hips=(0, -15, 0), spine=(15, 4, 7.5), chest=(-11.7, 15, -13.4), neck=(1.9, 0.8, 3.7), head=(-3.3, -6.8, -1.3), uaL=(0, 4, -73), faL=(0, -12, -3), haL=(0, -4, -6), uaR=(-2, 6.7, -75), faR=(11.1, -6.3, 4.5), haR=(2.8, -7.2, -11.5), thL=(0.3, 23.8, -4), skL=(3.1, 0, 0), footL=(-11.6, 8.1, 14.5), thR=(1, -4.4, -10.3), skR=(-1.7, 0, 0), footR=(4.3, -12, 3.7), glisse=dict(chest=(0.0096, -0.0171, -0.0246))),
          dict(hips=(2.3, -1.8, -2.4), spine=(-1.9, 0.7, 6.6), chest=(2.5, -3, -8), neck=(-2.5, 1.9, -6.4), head=(1.5, 13.7, 2), uaL=(3.3, 21, -79.7), faL=(2.2, -16.8, 3.8), haL=(8.9, -5.6, -6.2), uaR=(1.6, -2.4, -70.3), faR=(8.9, 0.2, -2.7), haR=(-13.4, 1.1, -0.6), thL=(9.4, -5.1, -11.7), skL=(15.1, 0, 0), footL=(-21, -39.9, -26.5), thR=(0.6, 19.7, 2.1), skR=(5.3, 0, 0), footR=(-8.2, -11.1, 0.4), glisse=dict(chest=(-0.0031, -0.0364, 0.0064)))]      # une pose par vue, retrouvee en comparant les matieres vues
VUES = [(17.6, 200.5, 1026.8, 985), (51.9, 567.0, 1032.0, 985), (276.1, 910.8, 1031.9, 985), (216.1, 1225.5, 1004.8, 960)]
P = Planche(sys.argv[2]); T = P.teintes


def vif(m, gain=1., sat=1.30, force=.10):
    """Couleurs aussi franches que sur la planche, une fois sous les lampes du jeu."""
    R = A(*m['rampe']); C_ = R[:, 1:] / 255; L = (C_ @ [.2126, .7152, .0722])[:, None]; return dict(m, rampe=[(l, *c) for l, c in zip(R[:, 0], np.clip(np.maximum(L + (C_ - L) * sat, 0) * np.maximum(L, 1e-3) ** force * gain, 0, 1) * 255)])


taille_ = dict(facette=8, pente=7, arete=17, halo=6, grain=.30, points=0, lumiere=40, creux=.24, pres=.44, loin=.50); etoffe = dict(taille_, rough=.84); metal = dict(taille_, facette=20, pente=12, arete=40, halo=10, lumiere=66, rough=.58)
MATS = {'peau': vif(T((200, 415, 250, 430), (300, 275, 330, 300), (262, 770, 310, 840), (880, 690, 930, 790), (1180, 300, 1240, 340), (845, 265, 885, 305), tol=.07, **dict(taille_, facette=1.7, pente=3, arete=4, halo=2, lumiere=18, pres=.40, loin=.24, creux=.10, rough=.70, cale=0)), 1.40, 1.16), 'cheveux': vif(T((212, 82, 240, 100), (268, 108, 292, 140), (868, 80, 900, 110), (1160, 110, 1240, 140), tol=.06, plus=-6, **dict(taille_, facette=8, arete=20, lumiere=38, rough=.80)), .92, 1.32),
        'or': vif(T((345, 450, 398, 470), (305, 920, 362, 942), (842, 455, 888, 472), (852, 925, 912, 948), (1300, 470, 1352, 488), tol=.09, **metal), 1.10), 'perle': vif(T((345, 450, 398, 470), (305, 920, 362, 942), (842, 455, 888, 472), tol=.09, **metal), 1.12), 'violet': vif(T((108, 350, 160, 392), (205, 355, 285, 395), (125, 560, 150, 700), (1130, 520, 1230, 600), (925, 340, 1000, 395), tol=.06, plus=4, **dict(etoffe, facette=10, lumiere=46, eq=(1, .14, .90))), 1.46),
        'sarcelle': vif(T((240, 515, 320, 565), (1115, 700, 1140, 790), (1230, 600, 1300, 680), (930, 490, 980, 540), (560, 520, 640, 560), tol=.06, **dict(etoffe, facette=2.6, pente=3, arete=13, lumiere=54, eq=(1, .10, .74))), 1.24), 'creme': vif(T((335, 375, 410, 440), (1240, 760, 1340, 860), (805, 380, 905, 440), (1270, 390, 1365, 450), tol=.07, **dict(etoffe, facette=9, lumiere=62, arete=16, loin=.34)), 1.08, 1.22), 'marine': dict(etoffe, facette=4, lumiere=34, base=40, plage=(20, 120), rampe=[(0, 0, 0, 0), (20, 20, 20, 29), (40, 39, 39, 54), (90, 88, 90, 114), (170, 168, 170, 190), (255, 255, 255, 255)]),
        'gemme': vif(T((147, 482, 153, 488), (164, 482, 170, 488), (149, 500, 153, 506), (163, 502, 169, 508), (203, 123, 211, 132), tol=.14, plus=-8, **dict(metal, facette=5, pente=9, arete=34, lumiere=128, rough=.50)), A(1.02, 1.00, 1.22), 1.10), 'semelle': vif(T((65, 1002, 180, 1014), (300, 1040, 362, 1050), (860, 1028, 980, 1044), tol=.08, **dict(taille_, rough=.80)), 1.05)}
MATS['pourpre'] = dict(MATS['violet'], facette=2.2, pente=3, arete=13, lumiere=56)      # le meme violet, pour les etoffes a plis
MATS['corsage'] = dict(MATS['violet'], facette=9, arete=15, lumiere=54)
MATS['amethyste'] = dict(MATS['violet'], eq=0, facette=16, arete=34, halo=8, lumiere=70, rough=.55)
V = Vues(sys.argv[3], VUES); V.oeil = (.90, 3.6)
C = Atelier('moms', J, MATS, DROITE); pose_ = C.pose; r_ = lambda a, x='x': Ro.from_euler(x, a, degrees=True).as_matrix(); lisse_ = lambda *q: PchipInterpolator(np.arange(len(q)), A(*q))(np.linspace(0, len(q) - 1, 4 * len(q) - 3))


# ---------------------------------------------------------------- taille a plans : de vraies facettes a plusieurs cotes, comme sur la planche
def plans(X, N):
    """Volume convexe borne par les plans (points X, normales N)."""
    b = m3.Manifold.cube((3., 3., 3.), True)
    for x, n in zip(X, N): b = b.trim_by_plane(tuple(map(float, -n)), float(-(n @ x)))
    return b


def galet(c, r, n=26, seed=0, jit=.03, p=2., rot=None):
    """Ellipsoide taille en n plans : boule de cheveux, epaule, genou, ventre."""
    g = rng(seed + 40); i = np.arange(n) + .5; y = 1 - 2 * i / n; a = i * 2.399963 + g.uniform(0, 6.28); q = np.sqrt(1 - y * y); D = np.c_[q * np.cos(a), y, q * np.sin(a)] + g.normal(size=(n, 3)) * .30 / np.sqrt(n); D /= np.linalg.norm(D, axis=1)[:, None]
    X = D * ((np.abs(D) ** p).sum(1) ** (-1 / p))[:, None]; N = np.sign(X) * np.abs(X) ** (p - 1) / A(*r); X = X * r * (1 + g.uniform(-jit, jit, n))[:, None]; N /= np.linalg.norm(N, axis=1)[:, None]
    if rot is not None: X, N = X @ rot.T, N @ rot.T
    return plans(X + A(*c), N)


def chair(L, a, b, n, seed=0, axe='y', p=2.1, traits=(), bout=9, long=1.):
    """Peau d'un seul tenant : n sommets semes regulierement mais sans anneaux, donc de grandes facettes naturelles. L : anneaux (cote, centre 1, centre 2,
    rayon 1, rayon 2) ; axe y : centres x et z, angle 0 devant ; axe x : centres z et y, angle 0 en haut. traits : sommets imposes (angle, cote, saillie). long : facettes etirees d'autant dans le sens du membre."""
    L = np.asarray(L, float); L = L[np.argsort(L[:, 0])]; f = [PchipInterpolator(L[:, 0], L[:, k]) for k in range(1, 5)]; g = rng(seed + 70); tour = 2 * np.pi * L[:, 3:].mean(); a, b = a / long, b / long; ec = np.sqrt(tour * (b - a) / n)
    def S(h, w, e=0.): h = h * long; c0, c1, r0, r1 = (k(np.clip(h, L[0, 0], L[-1, 0])) for k in f); q = (np.abs(np.cos(w)) ** p + np.abs(np.sin(w)) ** p) ** (-1 / p); u, v = c0 + (r0 + e) * q * np.sin(w), c1 + (r1 + e) * q * np.cos(w); return np.stack([u, h, v] if axe == 'y' else [h, v, u], 1)
    T = np.array([(rad(t), h / long, e) for t, h, e in traits]).reshape(-1, 3); T[:, 0] += rng(seed + 7).uniform(-.02, .02, len(T)); fixe = np.c_[(T[:, 0] / (2 * np.pi) % 1) * tour, T[:, 1]]; B = np.concatenate([np.c_[(np.arange(bout) + .5 * k) / bout * tour, np.full(bout, h)] for k, h in enumerate((a, b))]); fixe = np.concatenate([B, fixe]); X = np.c_[g.uniform(0, tour, n), g.uniform(a + ec * .4, b - ec * .4, n)]; E = np.c_[g.uniform(0, tour, 9000), g.uniform(a, b, 9000)]
    trois = lambda Q: np.concatenate([Q, Q - (tour, 0), Q + (tour, 0)])
    for _ in range(16):      # chaque sommet glisse au milieu de son domaine ; les sommets imposes restent
        Q = np.concatenate([fixe, X]); _, i = cKDTree(trois(Q)).query(E); d = E - trois(Q)[i]; i = i % len(Q); m = np.bincount(i, minlength=len(Q)); s_ = np.stack([np.bincount(i, d[:, k], len(Q)) for k in (0, 1)], 1) / np.maximum(m, 1)[:, None]; X = X + s_[len(fixe):]; X[:, 0] %= tour
    Q = np.concatenate([fixe, X]); Q[len(fixe):] += g.normal(size=X.shape) * ec * .10; m = len(Q); t = Delaunay(trois(Q)).simplices; c = trois(Q)[t][:, :, 0].mean(1); o = tour * .01371; t = t[(c >= o) & (c < o + tour)] % m; e = np.zeros(m); e[len(B):len(fixe)] = T[:, 2]; P = S(Q[:, 1], Q[:, 0] / tour * 2 * np.pi, e); q = lambda h: S(np.full(8, h), np.arange(8) * np.pi / 4).mean(0); P = np.concatenate([P, [q(a), q(b)]])
    w = np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]]); u = np.sign(np.median((w * (P[t].mean(1) - (q(a) + q(b)) / 2)).sum(1))); s2 = lambda i, k: [(i, (i + 1) % bout + k, m + (k > 0))]; ar = {tuple(x) for x in np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])}; F = [tuple(x) for x in t]
    for k, o in ((0, m), (bout, m + 1)):
        for i in range(bout): x, y = k + i, k + (i + 1) % bout; F.append((y, x, o) if (x, y) in ar else (x, y, o))
    return maille(P, F)


def froisse(c, r, n=170, amp=.07, seed=0, p=2.4, axe='x', forme=None):
    """Etoffe chiffonnee : une boule dont chaque sommet rentre ou sort au hasard, tendue de petits plans."""
    from scipy.spatial import ConvexHull
    g = rng(seed + 90); i = np.arange(n) + .5; y = 1 - 2 * i / n; a = i * 2.399963; q = np.sqrt(1 - y * y); D = np.c_[y, q * np.cos(a), q * np.sin(a)] + g.normal(size=(n, 3)) * .42 / np.sqrt(n); D /= np.linalg.norm(D, axis=1)[:, None]; F = ConvexHull(D).simplices; w = np.cross(D[F[:, 1]] - D[F[:, 0]], D[F[:, 2]] - D[F[:, 0]]); w = (w * D[F].mean(1)).sum(1) < 0; F[w] = F[w][:, ::-1]
    k = 1 + g.uniform(-amp, amp, n) * (1 - np.abs(D[:, 0]) ** 6); X = D * ((np.abs(D) ** p).sum(1) ** (-1 / p) * k)[:, None] * A(*r)
    if forme: X = forme(X)
    return maille(X + A(*c), F)


def eclats(S, L, leve=.0):
    """Eclats d'or plats sur une etoffe S : (x, y, z, demi-largeur, demi-hauteur, angle)."""
    o = []
    for i, (x, y, z, a, b, t) in enumerate(L): q, n = S.pres(A((x, y, z)), leve); R = vers(n[0]) @ Ro.from_euler('z', t, degrees=True).as_matrix(); g = rng(i + 7); k = 3 + i % 2; w = np.arange(k) * 2 * np.pi / k + g.uniform(-.25, .25, k); P = np.c_[np.cos(w) * a, np.sin(w) * b]; o.append(place(coque(np.concatenate([np.c_[P, np.full(k, -.003)], np.c_[P * .82, np.full(k, .0009)]])), R, q[0]))
    return o


# ---------------------------------------------------------------- tete
def tete():
    F = coque([(0, .8035, .0500), (0, .8110, .0630), (0, .8210, .0630), (0, .8345, .0640), (0, .8700, .0660), (0, .8900, .0715), (0, .9140, .0695), (0, .9330, .0580), (0, .950, 0)] + S2([(.0100, .8040, .0480), (.0120, .8105, .0590), (.0230, .8085, .0390), (.0330, .8170, .0270), (.0410, .8290, .0150), (.0450, .8420, .0060), (.0180, .8200, .0570), (.0310, .8290, .0430), (.0150, .8400, .0610), (.0290, .8480, .0530), (.0400, .8470, .0360),
              (.0280, .8570, .0570), (.0395, .8610, .0420), (.0465, .8630, .0200), (.0465, .8800, .0140), (.0170, .8720, .0630), (.0335, .8780, .0525), (.0425, .8850, .0345), (.0200, .8920, .0685), (.0355, .8920, .0525), (.0440, .9000, .0250), (.0200, .9150, .0650), (.0345, .9150, .0480), (.0420, .9200, .0210), (.0300, .9330, .0400), (.0420, .9400, 0), (.030, .845, -.040), (.045, .880, -.040)]))
    nez = coque([(0, .8580, .0785), (0, .8480, .0735), (0, .8800, .0640)] + S2([(.0062, .8560, .0760), (.0058, .8480, .0730), (.0128, .8525, .0655), (.0122, .8470, .0630), (.0100, .8455, .0620), (.0045, .8780, .0610), (.0062, .8660, .0640), (.0105, .8590, .0620)]))
    haut, bas = coque([(0, .8415, .0690), (0, .8355, .0712)] + S2([(.0045, .8432, .0688), (.0195, .8378, .0560), (.0085, .8358, .0698), (.0100, .8405, .0660), (.0150, .8370, .0620)])), coque([(0, .8345, .0690), (0, .8285, .0695), (0, .8262, .0655)] + S2([(.0100, .8345, .0665), (.0085, .8285, .0672), (.0170, .8362, .0590), (.0130, .8300, .0610), (.0070, .8265, .0640)]))
    pose_('head', 'peau', F, nez, haut, bas)
    O = A((-1, 20), (7, 17), (12, 9), (13.5, 0), (10, -11), (4, -21), (-2, -22), (-9, -13), (-14, -3), (-16, 9), (-11, 17)) / 985; o = prisme(O, -.0050, .0050, 'x') + prisme(O * .80, -.0070, .0070, 'x') - prisme(O * .52 + (.0008, .0015), .0020, .02, 'x'); pose_('head', 'peau', tourne(o.translate((0, 0, -.0095)), -26).translate((.0458, .8615, .0120)), deux=True)
    pose_('neck', 'peau', fut([(0, .770, -.008), (0, .792, -.004), (0, .812, .002), (0, .838, .006)], [(.0400, .0400), (.0335, .0320), (.0315, .0292), (.0310, .0290)], 12, jit=.015, dome=.05)); C.face = F
    q = A(.0540, .8215, .0010); R = lambda a: Ro.from_euler('y', a, degrees=True).as_matrix(); pose_('head', 'or', octa(q, .0186, .0200, .0186, R(45)), fut([(.0545, .8470, .0040), (.0540, .8385, .0014)], [.0030, .0030], 6, jit=.03), galet((.0560, .8480, .0062), (.0054, .0056, .0054), 12, 3), deux=True)
    pose_('head', 'gemme', *[place(coque([(.0076, 0, .0128), (-.0076, 0, .0128), (0, .0116, .0050), (0, -.0116, .0050), (0, 0, .0172), (0, 0, .0030)]), R(a), q) for a in (0, 90, 180, 270)], deux=True)


BOULES = [(.004, .974, .012, .0272), (.037, .968, -.010, .0245), (-.010, .977, -.034, .0262), (-.034, .957, -.008, .0252), (.050, .940, -.030, .0245), (.049, .907, -.046, .0205), (.040, .882, -.053, .0185), (.020, .950, -.064, .0255), (-.031, .946, -.060, .0270), (-.046, .928, -.036, .0245), (.006, .911, -.075, .0240), (-.040, .903, -.060, .0230), (.038, .915, -.066, .0205), (-.046, .892, -.040, .0190), (.011, .874, -.064, .0205), (-.027, .874, -.062, .0190), (.004, .960, -.046, .0270), (.020, .957, .006, .0200), (-.024, .958, .004, .0200)]
GRAINS = [(.006, .985, .030, .0095, .0090), (.043, .983, -.018, .0115, .0100), (.066, .949, -.026, .0105, .0110), (.064, .914, -.042, .0100, .0115), (-.045, .968, .006, .0110, .0105), (-.020, .996, -.026, .0110, .0085), (-.058, .944, -.050, .0110, .0120), (-.062, .928, -.028, .0095, .0100), (-.056, .899, -.066, .0105, .0135), (.030, .966, -.076, .0110, .0115), (-.010, .918, -.092, .0100, .0110), (-.030, .9395, .0330, .0054, .0036), (.0185, .9450, .0395, .0058, .0036), (.0345, .9380, .0270, .0046, .0034), (.0440, .9280, .0100, .0056, .0040), (-.0440, .9280, .0100, .0050, .0040), (-.0085, .9500, .0330, .0044, .0032)]


def cheveux():
    cap = coque([(0, .832, -.046), (0, .952, .036), (0, .941, .0505), (0, .960, 0), (0, .930, -.078), (0, .890, -.080), (0, .855, -.068)] + S2([(.030, .836, -.040), (.043, .856, -.022), (.0485, .880, -.004), (.0495, .905, .002), (.0465, .925, .012), (.030, .945, .030), (.022, .938, .0455), (.030, .950, -.020), (.035, .890, -.066), (.035, .930, -.060)])); pose_('head', 'cheveux', cap)
    pose_('hair', 'cheveux', *[galet((x, y, z), (r, r * .97, r), 30, i, jit=.025) for i, (x, y, z, r) in enumerate(BOULES)]); pose_('hair', 'or', *[galet((x, y, z), (r, h, r), 14, 30 + i, jit=.04) for i, (x, y, z, r, h) in enumerate(GRAINS)])
    b = lambda x, z, L: [pose_('hairB', m, galet((x + dx, y, z), (r, h, r), n, i, jit=.03)) for i, (m, y, r, h, n, dx) in enumerate(L)]
    b(.007, -.078, [('cheveux', .845, .0115, .0125, 18, 0), ('cheveux', .8235, .0095, .0110, 16, 0), ('perle', .8080, .0068, .0062, 12, 0), ('cheveux', .7920, .0090, .0135, 16, -.001), ('perle', .7770, .0045, .0045, 10, -.001), ('cheveux', .7610, .0092, .0150, 16, -.002)])
    b(-.022, -.060, [('cheveux', .8430, .0120, .0125, 18, 0), ('perle', .8215, .0070, .0085, 12, 0), ('perle', .8000, .0085, .0110, 14, 0), ('cheveux', .7820, .0060, .0080, 12, .001), ('cheveux', .7600, .0092, .0165, 16, .001)]); b(.056, -.052, [('cheveux', .8600, .0105, .0120, 16, -.004), ('perle', .8475, .0062, .0050, 12, -.002), ('cheveux', .8345, .0095, .0125, 16, 0), ('perle', .8215, .0050, .0045, 10, 0), ('cheveux', .8065, .0088, .0145, 16, .001)])
    # bandeau pose sur le crane, et son losange
    S = Surface(coque(np.concatenate([np.asarray(k.to_mesh().vert_properties)[:, :3] for k in (C.face, cap)]))); q = [(.0225, .9330, .061), (.0400, .9235, .037), (.0495, .9060, .012), (.0525, .8830, -.010), (.0500, .8630, -.024), (.0370, .8440, -.041)]; ba = ruban([(0, .9340, .066)] + q + [(0, .8370, -.054)] + [(-x, y, z) for x, y, z in q[::-1]], .0345, .0050, S, leve=.0006, pas=.013, ferme=True); pose_('head', 'violet', ba)
    pose_('head', 'or', *eclats(Surface(ba), [(g * x, y, z, a, b, t * g) for g in g2 for x, y, z, a, b, t in ((.0262, .9290, .0640, .0066, .0078, 20), (.0350, .9170, .0520, .0026, .0032, 60), (.0395, .9290, .0400, .0022, .0026, 10), (.0445, .9080, .0330, .0030, .0036, 100), (.0505, .8960, .0160, .0026, .0030, 40), (.0510, .9130, .0140, .0022, .0026, 70), (.0540, .8800, .0010, .0028, .0036, 15))]))
    R = vers((0, .22, 1)); pose_('head', 'or', octa(A(0, .9258, .0692), .0172, .0214, .0080, R)); pose_('head', 'gemme', octa(A(0, .9264, .0727), .0100, .0134, .0078, R))


# ---------------------------------------------------------------- buste
TRONC = [(.800, 0, -.010, .034, .034), (.790, 0, -.016, .052, .034), (.780, 0, -.008, .070, .044), (.766, 0, .002, .084, .055), (.748, 0, .008, .088, .064), (.725, 0, .008, .087, .066), (.700, 0, .006, .084, .064), (.670, 0, .010, .080, .066), (.645, 0, .018, .078, .066), (.625, 0, .026, .081, .071), (.605, 0, .030, .087, .078), (.585, 0, .028, .096, .084), (.560, 0, .018, .112, .092), (.535, 0, .008, .124, .098)]
COL = [(.004, .6985), (.040, .7285), (.070, .7540), (.092, .7600)]      # bord du decollete, vu de face


def sein(e, g=1):
    """Etoffe tendue : de grands plans de travers qui filent vers le noeud du milieu, comme sur la planche."""
    if g < 0: return sein(e).mirror((1, 0, 0))
    n = 52; k = np.arange(n) + .5; y = 1 - 2 * k / n; a = k * 2.399963 + .6; q = np.sqrt(1 - y * y); D = np.c_[q * np.cos(a), y, q * np.sin(a)] + rng(16).normal(size=(n, 3)) * .62 / np.sqrt(n); D /= np.linalg.norm(D, axis=1)[:, None]; K = A(-.72, -.12, .68); K = K / np.linalg.norm(K); D = np.concatenate([D[D @ K < np.cos(.46)], [K]])
    return coque(D * ((np.abs(D) ** 2.08).sum(1) ** (-1 / 2.08))[:, None] * (A(.0572, .0532, .0758) + e) + A(.047, .694, .058))


def torse():
    corps_ = chair(TRONC, .535, .800, 112, 4, p=2.2, bout=11)
    creux = octa(A(0, .5945, .1095), .0036, .0066, .0070); peau = corps_; pose_('chest', 'peau', peau - creux, sein(-.0045), sein(-.0045, -1)); B = A(*COL); t = np.gradient(B, axis=0); n = np.stack([t[:, 1], -t[:, 0]], 1) / np.linalg.norm(t, axis=1)[:, None]; bande = lambda a, b: prisme(np.concatenate([B + n * a, (B + n * b)[::-1]]), -.03, .20)
    dessus = prisme([*B, (.12, .77), (.12, .90), (-.02, .90), (-.02, .690)], -.03, .20); gauche = lambda e: sein(e) - prisme([(-.20, .5), (.0005, .5), (.0005, .9), (-.20, .9)], -.1, .3); pose_('chest', 'corsage', gauche(.0010) - dessus, deux=True); pose_('chest', 'creme', gauche(.0042) ^ bande(-.0005, .0180), deux=True); pose_('chest', 'or', gauche(.0052) ^ bande(.0165, .0225), deux=True)
    bande_ = vetement([(.694, 0, .005, .0890, .0660), (.634, 0, .0215, .0840, .0738)], 18, 2.2, 0, 4); pose_('chest', 'pourpre', bande_); S = Surface(peau, sein(-.0045), sein(-.0045, -1))
    R = np.eye(3); pose_('chest', 'or', octa(A(0, .6885, .1180), .0152, .0220, .0085, R), octa(A(0, .6590, .1130), .0085, .0110, .0070, R)); pose_('chest', 'gemme', octa(A(0, .6875, .1215), .0090, .0140, .0085, R), octa(A(0, .6440, .1110), .0095, .0165, .0080, R))
    # bretelles : bleu nuit devant, or sur l'epaule, croisees dans le dos
    pose_('chest', 'marine', ruban([(.0720, .7520, .066), (.0700, .7700, .050), (.0675, .7860, .026), (.0660, .7960, .004)], .0125, .0050, S, leve=.0004, pas=.012), deux=True); q, m = S.pres(A((.0708, .7625, .060)), .0052); pose_('chest', 'or', place(bloc((0, 0, 0), (.0098, .0050, .0038), .0012), vers(m[0]), q[0]), deux=True)
    d = [(.0660, .7930, .010), (.0650, .7950, -.008), (.0610, .7830, -.028), (.0470, .7560, -.050), (.0230, .7180, -.058), (.0010, .6860, -.060), (-.0250, .6640, -.058), (-.0470, .6530, -.049), (-.0680, .6460, -.030), (-.0820, .6430, .000)]; S = Surface(peau, sein(-.0045), sein(-.0045, -1), bande_); pose_('chest', 'or', ruban(d, .0150, .0045, S, leve=.0006, pas=.014)); pose_('chest', 'or', ruban([(-x, y, z) for x, y, z in d], .0150, .0045, S, leve=.0022, pas=.014))
    # collier : pierres enfilees, et le pendentif
    q = [(.0100, .7625, .073), (.0220, .7710, .060), (.0350, .7830, .036), (.0440, .7950, .010), (.0420, .8010, -.016), (.0240, .8020, -.038)]; Q = lisse_(*([(0, .7600, .076)] + q + [(0, .8020, -.044)])); t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]; X = np.stack([np.interp(np.linspace(.012, t[-1], 19), t, Q[:, i]) for i in range(3)], 1); X, _ = Surface(peau, fut([(0, .770, -.008), (0, .792, -.004), (0, .812, .002), (0, .838, .006)], [(.0400, .0400), (.0335, .0320), (.0315, .0292), (.0310, .0290)], 12), sein(-.0045), sein(-.0045, -1)).pres(X, .0030)
    for i in range(18): a, b = X[i], X[i + 1]; u = (b - a) * .06; k = i % 3; pose_('chest', 'or' if k != 1 else 'gemme', fut([a + u, (a + b) / 2, b - u], [.0040, .0062, .0040] if k == 0 else [.0046, .0050, .0046], 6, jit=.04, seed=i), deux=True)
    q, m = Surface(peau, sein(-.0045), sein(-.0045, -1)).pres(A((0, .7560, .0720)), .0030); R = vers(m[0]); pose_('chest', 'or', octa(q[0], .0172, .0165, .0085, R)); pose_('chest', 'gemme', octa(q[0] + R @ A(0, 0, .0034), .0105, .0105, .0085, R))


# ---------------------------------------------------------------- bras : epaule nue, manche bouffante, bracelets
def bras():
    y, z = .753, -.032; k = lambda s, n=12, jit=.02, p=2.1: dict(n=n, p=p, jit=jit, seed=s, axe='x'); v = lambda L, **o: vetement([(x, y + dy, z + dz, a, b) for x, dy, dz, a, b in L], **o); cr = lambda L, e, **o: creuse([(x, y, z, a, b) for x, a, b in L], e, (.01, .01), **o)
    B_ = A((.036, -.004, .002, .018, .028), (.052, .001, .001, .028, .0365), (.070, .004, 0, .0350, .0405), (.092, .004, 0, .0372, .0415), (.115, .002, 0, .0350, .0390), (.140, 0, 0, .0320, .0350), (.175, 0, 0, .0300, .0320), (.215, 0, 0, .0290, .0305), (.250, 0, 0, .0280, .0295), (.285, 0, 0, .0272, .0285), (.310, 0, 0, .0245, .0262), (.335, 0, 0, .0215, .0240), (.360, 0, 0, .0195, .0225)); L_ = np.c_[B_[:, 0], z + B_[:, 2], y + B_[:, 1], B_[:, 4], B_[:, 3]]      # membre(axe x) : centre z, centre y, rayon z, rayon y
    pose_('upperArmL', 'peau', chair(L_, .036, .360, 74, 21, 'x', bout=8, long=1.4), deux=True)
    pose_('upperArmL', 'creme', cr([(.1120, .0425, .0450), (.1300, .0445, .0470), (.1500, .0435, .0465)], .0075, **k(22, 12, .045)), deux=True); pose_('upperArmL', 'or', *[octa(A(.1310, y + a, z + b), .0140, .0085, .0115, r_(t)) for a, b, t in ((.0455, .004, 0), (.004, .0480, 90), (-.006, -.0480, 90))], deux=True)
    n = 18; q = (np.arange(n) + .5) * 2 * np.pi / n; w = np.where(np.arange(n) % 2, .0075, -.0030) + rng(3).uniform(-.0012, .0012, n); G = np.stack([np.stack([.1440 + (.0230 + w * f) * f, y + np.sin(q) * ra, z + np.cos(q) * rb], 1) for i, (f, ra, rb) in enumerate(((0, .0415, .0445), (.5, .0455, .0490), (1., .0505, .0540)))], 1); pose_('upperArmL', 'violet', toile(G, .0036, True, seed=6), deux=True); pose_('upperArmL', 'or', *[octa(A(.1560, y + np.sin(t) * .0472, z + np.cos(t) * .0505), .0070, .0070, .0036, Ro.from_rotvec(A(1, 0, 0) * -t).as_matrix() @ Ro.from_euler('z', 45, degrees=True).as_matrix()) for t in rad(A(20, 65, 112, 158, 205, 250, 295, 340))], deux=True)
    fo = lambda X: X * np.c_[np.ones(len(X)), np.repeat((1 - .20 * lisse(.010, -.045, X[:, 0]) - .30 * lisse(.034, .056, X[:, 0]))[:, None], 2, 1)]; pose_('upperArmL', 'creme', froisse((.2130, y - .001, z), (.0555, .0590, .0625), 190, .060, 4, 2.5, forme=fo), deux=True)
    pose_('foreArmL', 'or', cr([(.2520, .0345, .0360), (.2680, .0342, .0355), (.2820, .0325, .0340)], .0065, **k(24, 11)), cr([(.3300, .0288, .0308), (.3440, .0288, .0308), (.3580, .0280, .0300)], .0068, **k(25, 11)), octa(A(.3440, y + .0290, z), .0135, .0120, .0135, r_(0)), deux=True); pose_('foreArmL', 'gemme', octa(A(.3440, y + .0330, z), .0080, .0110, .0080), deux=True)
    pose_('handL', 'peau', *[m.translate((-.3560, -y, -z)).scale((1., 1.05, 1.16)).translate((.3560, y, z)) for m in main_((.3560, y, z), 1.42, (18, 26, 20), 3.4, seed=13, gros=1.10, pouce=1.08)], deux=True)


# ---------------------------------------------------------------- jambes et sandales
def jambes():
    L = [(.545, .050, .004, .058, .072), (.500, .056, .003, .067, .077), (.450, .060, .003, .0650, .0730), (.400, .063, .005, .0600, .0660), (.350, .067, .008, .0515, .0560), (.322, .069, .011, .0455, .0500), (.300, .070, .011, .0440, .0485), (.275, .072, .007, .0425, .0460), (.245, .0745, -.002, .0450, .0480), (.215, .077, -.006, .0450, .0480), (.185, .080, -.007, .0400, .0430), (.160, .082, -.008, .0340, .0370), (.140, .084, -.009, .0300, .0330), (.110, .086, -.010, .0275, .0300), (.080, .088, -.010, .0275, .0310)]
    pose_('thighL', 'peau', chair(L, .080, .545, 88, 14, long=1.6, traits=[(-22, .338, .0030), (22, .338, .0030), (-31, .314, .0030), (31, .314, .0030), (-17, .287, .0036), (17, .287, .0036), (0, .262, -.0004), (-46, .288, -.0030), (46, .288, -.0030), (0, .366, .0010), (0, .215, .0024), (0, .165, .0020)]), deux=True)
    c = A(.0870, 0, -.0095); an = creuse([(.0890, 0, 0, .0360, .0385), (.1090, 0, 0, .0372, .0395), (.1300, 0, 0, .0365, .0385)], .0070, (.01, .01), n=12, p=2.2, jit=.012, seed=15); pose_('shinL', 'or', an.translate(tuple(c)), deux=True)
    for a in (18, 90, -54, 162, 234): q = r_(a, 'y'); d = q @ A(0, 0, 1); pose_('shinL', 'gemme', octa(c + A(d[0] * .0372, .1095, d[2] * .0392), .0105, .0125, .0085, q), deux=True)
    for m, Q in sandale().items(): pose_('footL', m, *[tourne(q, 20).translate((.0880, 0, -.0100)) for q in Q], deux=True)


def sandale():
    """Sandale posee au sol, cheville a l'origine, pointe vers +z."""
    P = A((-.0265, -.0420), (.0265, -.0420), (.0300, .0100), (.0360, .0480), (.0345, .0760), (.0250, .0930), (.0020, .1010), (-.0220, .0960), (-.0330, .0760), (-.0340, .0450), (-.0290, .0100)); S = prisme(P, .0005, .0245, 'y') if True else None
    pied = coque(S2([(.0200, .0240, -.0360), (.0225, .0240, .0050), (.0300, .0240, .0450), (.0290, .0240, .0700), (.0200, .0600, -.0330), (.0215, .0700, -.0050), (.0230, .0600, .0200), (.0270, .0420, .0480), (.0265, .0340, .0700)]) + [(0, .0460, -.0420), (0, .0700, .0180), (0, .0520, .0480), (0, .0400, .0720)]); cheville = fut([(0, .110, -.0005), (0, .080, 0), (0, .052, -.004)], [(.0280, .0300), (.0265, .0300), (.0225, .0330)], 11, jit=.02, seed=2)
    ort = [fut([(x, .0345, .0640), (x * 1.02, .0375, .0800), (x * 1.0, .0310, l)], [(r, r * 1.1), (r, r * 1.1), (r * .75, r * .85)], 7, ref=(0, 1, 0), jit=.03, seed=i, dome=.5) for i, (x, l, r) in enumerate(((-.0185, .0930, .0092), (-.0035, .0945, .0070), (.0080, .0915, .0066), (.0180, .0860, .0062), (.0262, .0790, .0058)))]
    large = lambda e: coque(np.concatenate([np.concatenate([S2([(.0300 + e, .0240, .0100), (.0325 + e, .0240, .0450), (.0320 + e, .0240, .0760), (.0250 + e, .0560 + e, .0080), (.0275 + e, .0430 + e, .0460), (.0280 + e, .0370 + e, .0740)]), [(0, .0720 + e, .0130), (0, .0545 + e, .0460), (0, .0455 + e, .0740)]])]))      # le dessus du pied, epaissi de e
    def bride(z, w, t, e=.0050): R = Ro.from_euler('x', t, degrees=True).as_matrix(); return large(e) ^ place(bloc((0, 0, 0), (.08, .09, w / 2), .0008), R, A(0, .040, z))
    s = [bride(.0585, .0190, -14), bride(.0270, .0210, -30, .0056)]
    return {'peau': [pied, cheville, *ort], 'or': s, 'semelle': [S]}


# ---------------------------------------------------------------- jupe : une surface ronde, (angle, hauteur) -> point
KW, KF, KB = ip((.62, .090), (.60, .097), (.56, .120), (.52, .136), (.48, .1435), (.44, .1465), (.40, .149), (.35, .153), (.30, .159), (.25, .165), (.20, .171), (.12, .177)), ip((.62, .1000), (.60, .1060), (.56, .1120), (.52, .1140), (.48, .1140), (.44, .1130), (.35, .1110), (.25, .1100), (.12, .1100)), ip((.62, -.045), (.60, -.054), (.56, -.080), (.52, -.106), (.48, -.117), (.44, -.121), (.40, -.124), (.35, -.126), (.30, -.128), (.25, -.130), (.20, -.133), (.12, -.137))
APEX = 46


def jupe(a, y, e=0.):
    """Point de la jupe a l'angle a (0 devant, 90 sa gauche), a la hauteur y, ecarte de e vers le dehors."""
    a, y, e = np.broadcast_arrays(rad(np.asarray(a, float)), np.asarray(y, float), np.asarray(e, float)); s, c = np.sin(a), np.cos(a); w, zf, zb = KW(y), KF(y), KB(y); d = (zf - zb) / 2; return np.stack([(w + e) * s, y, (zf + zb) / 2 + (d + e) * c], -1)


def nj(a, y): d, e = jupe(np.add(a, 2), y) - jupe(np.subtract(a, 2), y), jupe(a, np.add(y, .006)) - jupe(a, np.subtract(y, .006)); n = np.cross(d, e); return n / np.linalg.norm(n, axis=-1)[..., None]


def voile(a, haut, bas, e, k=6, ep=.0040, plis=None, seed=0):
    """Etoffe entre deux courbes : a, angles des colonnes ; haut et bas, hauteurs par colonne ; plis(a, t) : relief."""
    a = np.asarray(a, float)[:, None]; t = np.linspace(0, 1, k)[None]; h, b = (np.broadcast_to(np.asarray(v, float), len(a))[:, None] for v in (haut, bas)); y = h * (1 - t) + b * t; return toile(jupe(a, y, e + (plis(a, t) if plis else 0)), ep, seed=seed)


def bord_(a, y, e, w, ep=.0050): return galon(jupe(a, y, e), nj(a, y), w, ep, .0008)


PLI = A(-1.2, .2, 1., .1, -.7, .3, 1.1, .3, -.8, .1, .9, .4, 0) * .0040      # creux et cretes du drape, du haut vers l'ourlet
PLIC = A(0, .5, 1., -.2, -.8, .2, 1.1, .1, -.9, .1, 1., .2, -.7, .3, 0) * .0046      # plis en berceau du chale
OURLET = ip((APEX, .428), (59, .358), (82, .272), (103, .208), (122, .172), (150, .155), (180, .147), (210, .155), (238, .170), (257, .196), (275, .236), (290, .288), (304, .356), (360 - APEX, .428))
DRAPE = ip((14, .531), (22, .522), (45, .482), (62, .455), (78, .432), (92, .396), (104, .345))
PETALE = ip((56, .4860), (62, .4640), (72, .4230), (87, .3450), (111, .2920), (137, .2480), (160, .2050), (177, .1800), (200, .2300), (217, .2820), (253, .3470), (275, .3820), (288, .4230), (298, .4640), (304, .4860))
CHALE = ip((138, .560), (145, .530), (150, .506), (160, .444), (173, .356), (188, .398), (200, .450), (213, .501), (226, .537), (240, .566))
CEINT = ip((-180, .600), (-130, .605), (-96, .612), (-75, .610), (-45, .597), (-25, .582), (0, .570), (25, .582), (45, .597), (75, .610), (96, .612), (130, .605), (180, .600))


def jupes():
    f = lambda n, k, s=0.: (lambda a, t: k * np.sin(rad(a) * n + s + 1.4 * t) * lisse(0, .35, t)); L = lambda a, b, n: np.linspace(a, b, n)
    a = np.r_[APEX, L(APEX + 9, 351 - APEX, 27), 360 - APEX]; pose_('hips', 'creme', voile(a, .556, OURLET(a), -.0050, 8, plis=f(15, .0030), seed=1))
    for g in g2: a = g * L(20, APEX, 4); pose_('hips', 'creme', voile(a, .550, np.interp(np.abs(a), (20, APEX), (.345, .430)), -.0045, 5, seed=2))
    a = np.r_[58, 65, L(72, 288, 23), 295, 302]; pose_('hips', 'sarcelle', voile(a, .560, PETALE(a), .0030, 8, plis=f(13, .0028, 1.), seed=3)); a = L(59, 301, 40); pose_('hips', 'or', bord_(a, PETALE(a), .0052 - .0080 * lisse(78, 68, np.minimum(a, 360 - a)), -.0200))
    for g in g2: a = g * L(12, 104, 11); pose_('hips', 'sarcelle', voile(a, .548 + .020 * lisse(10, 70, np.abs(a)), DRAPE(np.abs(a)), .0030 + .0055 * lisse(25, 42, np.abs(a[:, None])) - .0050 * lisse(76, 100, np.abs(a[:, None])), 13, plis=lambda a, t: PLI[np.round(t * 12).astype(int)] * lisse(10, 44, np.abs(a)) * (1 - .5 * lisse(80, 104, np.abs(a))) - .0040 * lisse(.16, 0, t), seed=4)); a = g * L(12, 90, 15); pose_('hips', 'or', bord_(a, DRAPE(np.abs(a)), .0112 - .0050 * lisse(76, 94, np.abs(a)), .0185 * g * (1 - .75 * lisse(72, 90, np.abs(a)))))
    a = L(138, 240, 15); pose_('hips', 'pourpre', voile(a, .606, CHALE(a), .0158, 15, ep=.0050, plis=lambda a, t: .0045 * lisse(.45, 0, t) + PLIC[np.round(t * 14).astype(int)] * (.35 + .65 * lisse(52, 24, np.abs(a - 188))), seed=5))
    # ceinture : ruban d'or, bandes bleu nuit et violette ; losange et pyramides
    a = L(-180, 180, 37)[:-1]; an = lambda d0, d1, e, ep: toile(jupe(a[:, None], CEINT(a)[:, None] + np.linspace(d0, d1, 2)[None], e), ep, True); pose_('hips', 'or', an(.0085, -.0085, .0050, .0060)); pose_('hips', 'marine', an(-.0060, -.0250, .0060, .0060)); vi = an(-.0215, -.0500, .0112, .0085); pose_('hips', 'pourpre', vi); b_ = [g * t for g in g2 for t in (33, 41, 50, 58, 67, 77, 88, 99, 111)]; q = jupe(b_, CEINT(b_) - .0350 - .0030 * np.sin(np.arange(18) * 2.1), .0160); pose_('hips', 'or', *eclats(Surface(vi), [(*p, .0052 - .0022 * (i % 3 == 1), .0036 - .0012 * (i % 2), 10 + 47 * i) for i, p in enumerate(q)]))
    c = jupe(0, .5535, .0140); pose_('hips', 'or', octa(c, .0290, .0360, .0200), *[octa(jupe(23 * g, .5600, .0120), .0185, .0195, .0130, r_(23 * g, 'y')) for g in g2]); pose_('hips', 'gemme', octa(c + A(0, .001, .0065), .0180, .0240, .0185))
    # panneau de devant
    x = np.linspace(-.0600, .0600, 13); t = np.linspace(0, 1, 6)[None]; y = .540 * (1 - t) + ((.305 - .082 * (1 - np.abs(x) / .060)))[:, None] * t; an = lambda x, y: np.degrees(np.arcsin(np.clip(x / (KW(y) + .012), -1, 1))); X = np.broadcast_to(x[:, None], y.shape); pose_('hips', 'pourpre', toile(jupe(an(X, y), y, .0112 + A(.6, -.5, .9, .1, -.8, .7, -.3, .8, -.7, .3, .9, -.5, .6)[:, None] * .0022 * (.35 + .65 * lisse(0, .35, t)) * (1 - .6 * lisse(.7, 1, t))), .0045, seed=6))
    q = A((-.060, .535), (-.060, .46), (-.060, .38), (-.060, .305), (-.030, .264), (0, .223), (.030, .264), (.060, .305), (.060, .38), (.060, .46), (.060, .535)); a = an(q[:, 0], q[:, 1]); pose_('hips', 'or', galon(jupe(a, q[:, 1], .0132), nj(a, q[:, 1]), .0125, .0052, .0008))


CORDONS = [(0, 0, .030, [('v', .506), ('V', .478), ('p', .458), ('B', .436), ('p', .414), ('L', .392), ('v', .362), ('p', .342), ('v', .327), ('D', .3010)]), (.043, 0, .027, [('B', .518), ('v', .496), ('C', .468), ('D', .3560), ('D', .3270)]), (-.043, 0, .027, [('B', .518), ('v', .496), ('C', .468), ('D', .3560), ('D', .3270)]), (.053, 0, .018, [('p', .2950), ('T', .2660)]), (-.053, 0, .018, [('p', .2950), ('T', .2660)]), (.036, 0, .018, [('p', .2560), ('C', .2250)]), (-.036, 0, .018, [('p', .2560), ('C', .2250)]),
           (None, 43, .018, [('v', .455), ('V', .428), ('L', .390)]), (None, -43, .018, [('v', .455), ('V', .428), ('L', .390)]), (None, 172, .018, [('O', .334), ('E', .2850)]), (None, 173, .012, [('p', .1700), ('C', .1430)]), (None, 148, .016, [('C', .470), ('v', .444), ('B', .424), ('v', .400), ('B', .382), ('v', .362), ('L', .338), ('T', .302)]), (None, 197, .017, [('p', .447), ('C', .423), ('p', .400), ('B', .378), ('v', .354), ('L', .322)]), (None, 212, .017, [('v', .508), ('C', .483)]), (None, 227, .016, [('B', .474), ('v', .452), ('p', .436), ('L', .404)]),
           (None, 122, .016, [('B', .470), ('v', .450), ('C', .426), ('v', .398), ('L', .370)]), (None, 238, .014, [('B', .430), ('v', .408), ('C', .384)]), (None, 262, .014, [('v', .395), ('C', .368), ('v', .340), ('L', .312)]), (None, 98, .014, [('v', .395), ('C', .368), ('v', .340), ('L', .312)]), (None, 158, .010, [('p', .245), ('C', .222)])]


PERLES = []      # centre de chaque perle : elle suit l'etoffe d'un bloc, sans s'etirer


def cordons():
    """Perles : p petite, v violette, V longue violette, B boule d'or, C cloche, L goutte, D losange, O et E pendants du chale, T gland."""
    forme = dict(p=('perle', .0036, .0036, 10), v=('amethyste', .0062, .0070, 12), V=('amethyste', .0092, .0165, 12), B=('perle', .0095, .0130, 12), D=('perle', .0110, .0165, 10), O=('gemme', .0145, .0195, 10))
    for i, (x, a, e, L) in enumerate(CORDONS):
        an = lambda y: float(np.degrees(np.arcsin(x / (KW(y) + e)))) if x is not None else a; ys = [y for _, y in L]; h = min(ys[0] + .022, .548); Q = np.stack([jupe(an(y), y, e * (.62 if y > ys[0] else 1)) for y in [h] + ys]); pose_('hips', 'perle', fut(Q, [.0017] * len(Q), 5, jit=.02, seed=i, dome=.2))
        for k, (m, y) in enumerate(L):
            if x is not None: a = float(np.degrees(np.arcsin(x / (KW(y) + e))))
            c = jupe(a, y, e); R = r_(a, 'y'); s = i * 17 + k; PERLES.append(c)
            if m in forme: t, r, h, n = forme[m]; pose_('hips', t, octa(c, r, h, r, R) if m in 'DO' else galet(c, (r, h, r), n + 2, s, jit=.03))
            else: r, h = dict(C=(.0088, .0155), L=(.0110, .0235), E=(.0145, .0270), T=(.0062, .0190))[m]; pose_('hips', 'amethyste' if m == 'T' else 'perle', fut([c + A(0, h, 0), c + A(0, h * .55, 0), c - A(0, h * (.35 if m in 'LE' else .9), 0), c - A(0, h, 0)], [r * .40, r * .62, r, r * (.25 if m in 'LE' else .92)], 6, jit=.04, seed=s, dome=.2))


def tout(): tete(); cheveux(); torse(); bras(); jambes(); jupes(); cordons()


# ---------------------------------------------------------------- recalage de la planche : reperes du visage et des bijoux, (os, point du modele, point de la planche)
OEIL = dict(coin=(.0124, .8700, .0600), iris=(.0243, .8725, .0590), bord=(.0357, .8740, .0500)); g_ = lambda q: (-q[0], q[1], q[2])
REPERES = [[('head', OEIL['iris'], (231, 180.5)), ('head', OEIL['coin'], (220, 182.5)), ('head', OEIL['bord'], (243, 178)), ('head', g_(OEIL['iris']), (184.5, 182)), ('head', g_(OEIL['coin']), (196, 184)), ('head', g_(OEIL['bord']), (174.5, 181)), ('head', (0, .8565, .0785), (206, 196)), ('head', (.0127, .8505, .0655), (219, 197)), ('head', (-.0127, .8505, .0655), (194, 199)), ('head', (.0198, .8380, .0560), (230, 211.5)), ('head', (-.0198, .8380, .0560), (189.5, 214.5)), ('head', (0, .8350, .0712), (206.5, 214.5)), ('head', (0, .8040, .0520), (212, 246)),
            ('head', (.0105, .8885, .0690), (214, 165)), ('head', (.0260, .8945, .0610), (234, 158.5)), ('head', (.0375, .8880, .0480), (245, 166)), ('head', (-.0105, .8885, .0690), (195, 165)), ('head', (-.0260, .8930, .0610), (182, 160.5)), ('head', (0, .9295, .0770), (206.5, 128)), ('head', (.0550, .8215, -.0030), (268.5, 229)), ('head', (-.0550, .8215, -.0030), (170, 229)), ('chest', (0, .7580, .0880), (196, 294)), ('chest', (0, .6885, .1270), (175, 366)), ('hips', (0, .5535, .1400), (163, 494))],
           [('head', OEIL['iris'], (568, 179)), ('head', OEIL['coin'], (555, 184)), ('head', OEIL['bord'], (581, 176)), ('head', (.0198, .8380, .0560), (567, 212)), ('head', (.0127, .8505, .0655), (556, 197)), ('head', (0, .9295, .0770), (548, 128)), ('head', (.0550, .8215, -.0030), (614, 229)), ('head', (.0520, .8620, .0000), (619, 186)), ('chest', (0, .7580, .0880), (531, 294)), ('chest', (0, .6885, .1270), (494, 366)), ('hips', (0, .5535, .1400), (468, 498))],
           [('head', g_(OEIL['iris']), (957, 184)), ('head', g_(OEIL['bord']), (946, 183)), ('head', (0, .8565, .0785), (984, 201)), ('head', (-.0127, .8505, .0655), (970, 206)), ('head', (-.0198, .8380, .0560), (954, 217)), ('head', (0, .8350, .0712), (977, 220)), ('head', (-.0550, .8215, -.0030), (903, 229)), ('head', (-.0520, .8620, .0000), (898, 190)), ('head', (0, .9295, .0770), (968, 130)), ('chest', (0, .6885, .1270), (1031, 366)), ('hips', (0, .5535, .1400), (1030, 492))],
           [('head', (.0550, .8215, -.0030), (1159, 247)), ('head', (-.0550, .8215, -.0030), (1267, 245)), ('chest', (0, .6850, -.0600), (1192, 371)), ('hips', (.017, .334, -.140), (1152, 704))]]


def champ(i, Q, F, mf, of):
    """Decalage de la vue i : les reperes du visage tombent la ou la planche les peint."""
    from scipy.interpolate import RBFInterpolator
    W = pose(J, GARDES[i]); R = [(np.ravel(V.pix(V.v[i], (W[o][0] @ (A(*x) - A(*J[o][1])) + W[o][1])[None])), p) for o, x, p in REPERES[i]]; a, b = A(*[q[0] for q in R]), A(*[q[1] for q in R]); f = RBFInterpolator(a, b - a, kernel='linear', smoothing=.5, degree=0); return lambda x, y, o, m: f(np.stack([x, y], 1))


# ---------------------------------------------------------------- poids, ombres, peinture
def poids(P, b, Jt, Wt, ix):
    corps(J, P, b, Jt, Wt, ix); k = np.nonzero((b == 'hips') & np.isin(C.vm, ('perle', 'amethyste', 'gemme')) & (P[:, 1] < .535) & ((P[:, 1] < .522) | (np.abs(P[:, 0]) > .02)))[0]; Q = P.copy(); d, i = cKDTree(A(*PERLES)).query(P[k]); Q[k] = np.where((d < .03)[:, None], A(*PERLES)[i], P[k])
    pans(Q, (b == 'hips') & (Q[:, 1] < .556), Jt, Wt, ix, (.500, .045), [('skirtB', -180), ('skirtR', -115), ('thighR', -45), ('skirtF', 0), ('thighL', 45), ('skirtL', 115), ('skirtB', 180)])
    for n, y0, y1 in (('hairB', .868, .800), ('hair', .905, .945)): j = b == n; k = lisse(y0, y1, P[j, 1]); Jt[j] = [ix(n), ix('head'), 0, 0]; Wt[j] = np.c_[k, 1 - k, 0 * k, 0 * k]


def ombres(c):
    """Peau a l'abri du chignon et du menton, cuisses sous les voiles ; puis le visage dessine."""
    j = (c['mat'] == 'peau') & (c['os'] == 'head'); c['L'][j] = MATS['peau']['base'] * (1 - .18 * np.clip(c['pr'][j] * 1.5, 0, 1)) * (1 - .20 * np.clip(c['lo'][j] * 1.35, 0, 1))
    j = (c['mat'] == 'peau') & np.isin(c['os'], ('head', 'neck')); X, N = c['X'][j], c['N'][j]; c['L'][j] *= (1 - .38 * lisse(.034, .006, X[:, 2]) * (c['os'][j] == 'head')) * (1 - .45 * lisse(.25, .75, -N[:, 1])) * np.where(c['os'][j] == 'neck', .66, 1)
    j = np.isin(c['os'], ('thighL', 'thighR', 'hips')) & (c['mat'] == 'peau'); c['L'][j] *= 1 - .45 * lisse(.40, .50, c['X'][j][:, 1]) * (c['X'][j][:, 1] < .56)
    j = np.nonzero((c['mat'] == 'peau') & (c['os'] == 'chest') & (c['X'][:, 2] > .05) & (c['X'][:, 1] < .64))[0]; x, y = c['X'][j, 0], c['X'][j, 1]; t = lambda d, e: np.exp(-(d / e) ** 2); pli = lambda y0, k, l, f, e=.0011: f * t(y - y0 + k * x * x, e) * lisse(l, l * .45, np.abs(x)); c['L'][j] *= (1 - pli(.5945, .9, .046, .22)) * (1 - .26 * t(x, .0010) * lisse(.628, .618, y) * lisse(.598, .604, y)) * (1 - .55 * t(np.hypot(x, (y - .5945) * .8), .0046))
    j = np.nonzero((c['mat'] == 'peau') & np.isin(c['os'], ('thighL', 'thighR')) & (c['X'][:, 2] > .02) & (np.abs(c['X'][:, 1] - .31) < .07))[0]; y = c['X'][j, 1]; d = np.hypot((np.abs(c['X'][j, 0]) - .0705) / .027, (y - .313) / .030); c['L'][j] *= (1 - .20 * np.exp(-((d - 1.08) / .24) ** 2) * lisse(.332, .305, y)) * (1 + .08 * np.exp(-1.4 * d * d))      # rotule
    if (Path(sys.argv[1]) / 'moms-visage.json').exists(): visage(c, sys.argv[1], 'moms')


def adoucit(P, N, b, m):
    N = N.copy(); b = b.astype(str); k = np.nonzero((m == 'peau') & np.isin(b, ('chest', 'thighL', 'thighR', 'upperArmL', 'upperArmR')))[0]; _, i = cKDTree(P[k]).query(P[k], k=40, distance_upper_bound=.045); ok = i < len(k); n = (N[k][np.minimum(i, len(k) - 1)] * ok[..., None]).sum(1); n /= np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]; n = N[k] * .52 + n * .48; N[k] = n / np.linalg.norm(n, axis=1)[:, None]
    for k, o, r, p in (((m == 'cheveux') & np.isin(b, ('head', 'hair')), A(0, .950, -.008), A(.066, .060, .070), .55), ((m == 'peau') & (b == 'head'), A(0, .868, .006), A(.050, .075, .070), .75), *(((m == 'corsage') & (P[:, 0] * g > 0), A(.047 * g, .694, .058), A(.057, .053, .076), .42) for g in g2)): v = (P[k] - o) / r ** 2; v /= np.maximum(np.linalg.norm(v, axis=1), 1e-9)[:, None]; n = N[k] * (1 - p) + v * p; N[k] = n / np.linalg.norm(n, axis=1)[:, None]
    return N


if __name__ == '__main__':
    import os
    tout(); C.adoucit = adoucit; C.rayons = int(os.environ.get('RAYONS', 160)); C.adouci = lambda b, m: ~((b == 'head') & (m == 'peau')); cartes(V, MATS)
    trait_ = lambda X, b, m: np.where((b == 'head') & (m == 'peau'), lisse(.047, .036, np.abs(X[:, 0])) * lisse(.026, .040, X[:, 2]) * lisse(.806, .816, X[:, 1]), 0)      # yeux, nez, bouche : la vue de face seule
    def libre(X, b, m): return np.where((b == 'head') & (m == 'peau') & (X[:, 2] > -.02) & ~((X[:, 1] < .853) & (np.abs(X[:, 0]) > .034) & (X[:, 2] < .024)), 2, 0)      # pas l'or des boucles sur la joue
    def vu(i, X, b, m):
        q = np.ones(len(X)); b = b.astype(str); t = trait_(X, b, m); q *= t + .35 * (1 - t) if i == 0 else 1 - t; te = (b == 'head') & (m == 'peau')
        if i == 0: q *= lisse(.0045, 0, -X[:, 0])      # sa joue droite fuit dans cette vue : elle reprend le reflet de la gauche, bien montree
        q[~te] = 0
        if i == 3: q[te] *= lisse(.02, 0, X[te, 2])
        return q
    def egal(X, G, a, b, m):
        """Visage : la planche eclaire une joue plus que l'autre ; le jeu a ses propres lampes, les deux cotes recoivent la meme lumiere."""
        from scipy.ndimage import gaussian_filter
        j = (b == 'head') & (m == 'peau') & (X[:, 2] > .012) & (a > .3); x, y = X[j, 0], X[j, 1]; n, p = 96, .0012; ix, iy = np.clip(((x / p) + n / 2).astype(int), 0, n - 1), np.clip(((y - .795) / p).astype(int), 0, 127); L = np.log(np.maximum(G[j] @ [.2126, .7152, .0722], .02)); w = np.zeros((128, n)); s = w.copy(); np.add.at(w, (iy, ix), 1); np.add.at(s, (iy, ix), L); s /= np.maximum(w, 1); w = (w > 0) * 1.; bon = w * (s > np.log(.09))      # ni pupilles, ni cils
        lo = lambda g: gaussian_filter(s * bon * w, g) / np.maximum(gaussian_filter(bon * w, g), 1e-3); f = lo(6.); c = np.maximum(f, f[:, ::-1]) * .75 + .25 * np.max([f, f[:, ::-1]], 0).mean() - f; G = G.copy(); G[j] *= np.exp(np.clip(map_coordinates(c, np.stack([(y - .795) / p - .5, x / p + n / 2 - .5]), order=1, mode='nearest'), -.25, .8))[:, None]
        j = np.nonzero((b == 'head') & (m == 'peau') & (X[:, 1] > .858))[0]; k = j[(G[j][:, 2] - G[j][:, 1] > .0) & (a[j] > .2)]
        if len(k): d, _ = cKDTree(X[k]).query(X[j]); w = lisse(.0062, .0034, d)[:, None]; G[j] = G[j] * (1 - w) + np.minimum(G[j], A(.150, .098, .068)) * w
        t = (b == 'head') & (m == 'peau') & (X[:, 2] > -.03); j, k = np.nonzero(t & (a < .9))[0], np.nonzero(t & (a > .97))[0]      # les jointures (levres, narines, oreille) prennent la couleur peinte juste a cote
        if len(k): d, i = cKDTree(X[k]).query(X[j]); q = d < .014; j, i = j[q], i[q]; G[j] = G[j] * a[j][:, None] + G[k[i]] * (1 - a[j][:, None]); a[j] = 1.
        L = (G @ [.2126, .7152, .0722])[:, None]; G = np.maximum(L + (G - L) * 1.14, 0); return np.clip(G * np.maximum(L, 1e-3) ** .10 * 1.30, 0, 1)
    C.projette = projection(V, C, GARDES, libre, sauf=[k for k in MATS if k != 'peau'], force=6., filtre=vu, champ=champ, reflet=lambda X, b, m: np.where((X[:, 0] < 0) | (b != 'head') | (m != 'peau'), 1, 1 - trait_(X, b, m)), egalise=egal, montre='montre' in sys.argv)
    C.ecrit(sys.argv[1], poids=poids, retouche=ombres, dens={('head', 'peau'): 3.3, ('head', 'violet'): 1.3, ('head', 'or'): 1.4, ('chest', 'or'): 1.2, 'handL': 1.1, 'handR': 1.1, ('neck', 'peau'): .8})
