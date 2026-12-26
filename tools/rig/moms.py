"""MOM'S taillee a facettes d'apres sa planche : python moms.py <dossier> <planche.png> <planche agrandie.png>.
Guerisseuse : chignon de boules sombres semees d'or, bandeau et losange, haut borde d'ivoire, manches bouffantes, jupe de voiles drapes et cordons de perles.
Sa planche est vue de trois quarts et sa pose change d'une vue a l'autre : une pose par vue (GARDES), puis un recalage fin (pieces.recale)."""
import inspect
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
P = Planche(sys.argv[2]); T = P.teintes; doux = dict(facette=4, pente=4, arete=12, halo=3, grain=.35, points=4, lumiere=22); etoffe = dict(doux, rough=.84); metal = dict(doux, facette=10, arete=30, halo=7, lumiere=34, points=0, rough=.62)
MATS = {'peau': T((200, 415, 250, 430), (300, 275, 330, 300), (262, 770, 310, 840), (880, 690, 930, 790), (1180, 300, 1240, 340), (845, 265, 885, 305), tol=.07, **dict(doux, facette=1.5, pente=2, arete=3, halo=1, points=0, pres=.34, loin=.2, creux=.12, rough=.70)), 'cheveux': T((212, 82, 240, 100), (268, 108, 292, 140), (868, 80, 900, 110), (1160, 110, 1240, 140), tol=.06, **dict(doux, facette=5, arete=16, rough=.80, pur=.85)),
        'or': T((345, 450, 398, 470), (305, 920, 362, 942), (842, 455, 888, 472), (852, 925, 912, 948), (1300, 470, 1352, 488), tol=.09, **metal), 'perle': T((345, 450, 398, 470), (305, 920, 362, 942), (842, 455, 888, 472), tol=.09, **metal), 'violet': T((108, 350, 160, 392), (205, 355, 285, 395), (125, 560, 150, 700), (1130, 520, 1230, 600), (925, 340, 1000, 395), tol=.06, **dict(etoffe, eq=(1, .14, .90), clair=(8, 118))),
        'sarcelle': T((240, 515, 320, 565), (1115, 700, 1140, 790), (1230, 600, 1300, 680), (930, 490, 980, 540), (560, 520, 640, 560), tol=.06, **dict(etoffe, eq=(1, .10, .74))), 'creme': T((335, 375, 410, 440), (1240, 760, 1340, 860), (805, 380, 905, 440), (1270, 390, 1365, 450), tol=.07, **dict(etoffe, lumiere=16, facette=2, loin=.34)), 'marine': T((268, 272, 278, 286), (560, 464, 600, 470), (225, 452, 280, 460), tol=.05, **etoffe),
        'gemme': T((157, 486, 169, 502), (203, 123, 211, 132), tol=.07, **dict(metal, facette=14, rough=.55)), 'semelle': T((65, 1002, 180, 1014), (300, 1040, 362, 1050), (860, 1028, 980, 1044), tol=.08, **dict(doux, arete=16, rough=.80))}
MATS['amethyste'] = dict(MATS['violet'], eq=0, facette=10, arete=26, halo=5, rough=.60)
V = Vues(sys.argv[3], VUES); V.oeil = (.90, 3.6); NUIT = [(540, 846, 636, 976), (1158, 892, 1262, 1002)]
for x0, y0, x1, y1 in NUIT:      # entre les jambes, l'ombre du sol n'est pas MOM'S
    for q in (V.m0, V.m): q[y0:y1, x0:x1][V.N[2][y0:y1, x0:x1] @ np.array([.2126, .7152, .0722]) < 42] = 0
C = Atelier('moms', J, MATS, DROITE); pose_ = C.pose; r_ = lambda a, x='x': Ro.from_euler(x, a, degrees=True).as_matrix(); lisse_ = lambda *q: PchipInterpolator(np.arange(len(q)), A(*q))(np.linspace(0, len(q) - 1, 4 * len(q) - 3))


# ---------------------------------------------------------------- tete
def tete():
    F = coque([(0, .8035, .0500), (0, .8110, .0630), (0, .8210, .0630), (0, .8345, .0640), (0, .8700, .0660), (0, .8900, .0715), (0, .9140, .0695), (0, .9330, .0580), (0, .950, 0)] + S2([(.0100, .8040, .0480), (.0120, .8105, .0590), (.0230, .8085, .0390), (.0330, .8170, .0270), (.0410, .8290, .0150), (.0450, .8420, .0060), (.0180, .8200, .0570), (.0310, .8290, .0430), (.0150, .8400, .0610), (.0290, .8480, .0530), (.0400, .8470, .0360),
              (.0280, .8570, .0570), (.0395, .8610, .0420), (.0465, .8630, .0200), (.0465, .8800, .0140), (.0170, .8720, .0630), (.0335, .8780, .0525), (.0425, .8850, .0345), (.0200, .8920, .0685), (.0355, .8920, .0525), (.0440, .9000, .0250), (.0200, .9150, .0650), (.0345, .9150, .0480), (.0420, .9200, .0210), (.0300, .9330, .0400), (.0420, .9400, 0), (.030, .845, -.040), (.045, .880, -.040)]))
    nez = coque([(0, .8580, .0785), (0, .8480, .0735), (0, .8800, .0640)] + S2([(.0062, .8560, .0760), (.0058, .8480, .0730), (.0128, .8525, .0655), (.0122, .8470, .0630), (.0100, .8455, .0620), (.0045, .8780, .0610), (.0062, .8660, .0640), (.0105, .8590, .0620)]))
    haut, bas = coque([(0, .8415, .0690), (0, .8355, .0712)] + S2([(.0045, .8432, .0688), (.0195, .8378, .0560), (.0085, .8358, .0698), (.0100, .8405, .0660), (.0150, .8370, .0620)])), coque([(0, .8345, .0690), (0, .8285, .0695), (0, .8262, .0655)] + S2([(.0100, .8345, .0665), (.0085, .8285, .0672), (.0170, .8362, .0590), (.0130, .8300, .0610), (.0070, .8265, .0640)]))
    pose_('head', 'peau', F, nez, haut, bas)
    O = A((-1, 20), (7, 17), (12, 9), (13.5, 0), (10, -11), (4, -21), (-2, -22), (-9, -13), (-14, -3), (-16, 9), (-11, 17)) / 985; o = prisme(O, -.0050, .0050, 'x') + prisme(O * .80, -.0070, .0070, 'x') - prisme(O * .52 + (.0008, .0015), .0020, .02, 'x'); pose_('head', 'peau', tourne(o.translate((0, 0, -.0095)), -26).translate((.0470, .8615, .0080)), deux=True)
    pose_('neck', 'peau', fut([(0, .770, -.008), (0, .792, -.004), (0, .812, .002), (0, .838, .006)], [(.0400, .0400), (.0335, .0320), (.0315, .0292), (.0310, .0290)], 12, jit=.015, dome=.05)); C.face = F
    pose_('head', 'or', octa(A(.0550, .8215, -.0030), .0132, .0195, .0132), fut([(.0550, .8480, -.0025), (.0550, .8385, -.0030)], [.0042, .0036], 6, jit=.03), deux=True); pose_('head', 'gemme', *[octa(A(.0550, .8215, -.0030) + A(*d) * .0058, .0062, .0098, .0062) for d in ((1, 0, 0), (0, 0, 1), (-1, 0, 0), (0, 0, -1))], deux=True)


BOULES = [(.004, .972, .014, .0262), (.036, .966, -.012, .0230), (-.008, .973, -.034, .0255), (-.033, .953, -.013, .0240), (.047, .936, -.032, .0235), (.046, .904, -.044, .0195), (.038, .882, -.050, .0180), (-.031, .945, .037, .0175), (.036, .944, .028, .0175), (.018, .944, -.062, .0245), (-.030, .942, -.060, .0265), (-.043, .925, -.038, .0235), (.006, .909, -.072, .0235), (-.037, .902, -.060, .0225), (.036, .912, -.064, .0200), (-.045, .893, -.038, .0180), (.011, .873, -.062, .0200), (-.026, .874, -.060, .0185), (.002, .955, -.050, .0260)]
GRAINS = [(.002, .979, .037, .0085, .0075), (.034, .987, -.026, .0115, .0100), (.061, .955, -.030, .0110, .0110), (.063, .911, -.040, .0115, .0130), (-.029, .966, .040, .0120, .0110), (-.022, .985, -.008, .0135, .0100), (-.053, .951, -.050, .0130, .0125), (-.053, .922, .000, .0120, .0110), (-.054, .899, -.058, .0110, .0160), (-.053, .899, -.018, .0085, .0100), (-.048, .876, -.058, .0110, .0115), (-.039, .938, .018, .0060, .0050), (.040, .935, .020, .0055, .0050)]


def cheveux():
    cap = coque([(0, .832, -.046), (0, .952, .036), (0, .941, .0505), (0, .960, 0), (0, .930, -.078), (0, .890, -.080), (0, .855, -.068)] + S2([(.030, .836, -.040), (.043, .856, -.022), (.0485, .880, -.004), (.0495, .905, .002), (.0465, .925, .012), (.030, .945, .030), (.022, .938, .0455), (.030, .950, -.020), (.035, .890, -.066), (.035, .930, -.060)])); pose_('head', 'cheveux', cap)
    pose_('hair', 'cheveux', *[caillou((x, y, z), (r, r * .96, r), 26, 2.05, i, jit=.05) for i, (x, y, z, r) in enumerate(BOULES)]); pose_('hair', 'or', *[caillou((x, y, z), (r, h, r), 13, 1.9, 30 + i, jit=.06) for i, (x, y, z, r, h) in enumerate(GRAINS)])
    b = lambda x, z, L: [pose_('hairB', m, caillou((x + dx, y, z), (r, h, r), n, 2.0, i, jit=.05)) for i, (m, y, r, h, n, dx) in enumerate(L)]
    b(.007, -.078, [('cheveux', .845, .0115, .0125, 18, 0), ('cheveux', .8235, .0095, .0110, 16, 0), ('perle', .8080, .0068, .0062, 12, 0), ('cheveux', .7920, .0090, .0135, 16, -.001), ('perle', .7770, .0045, .0045, 10, -.001), ('cheveux', .7610, .0092, .0150, 16, -.002)])
    b(-.022, -.060, [('cheveux', .8430, .0120, .0125, 18, 0), ('perle', .8215, .0070, .0085, 12, 0), ('perle', .8000, .0085, .0110, 14, 0), ('cheveux', .7820, .0060, .0080, 12, .001), ('cheveux', .7600, .0092, .0165, 16, .001)]); b(.056, -.052, [('cheveux', .8600, .0105, .0120, 16, -.004), ('perle', .8475, .0062, .0050, 12, -.002), ('cheveux', .8345, .0095, .0125, 16, 0), ('perle', .8215, .0050, .0045, 10, 0), ('cheveux', .8065, .0088, .0145, 16, .001)])
    # bandeau pose sur le crane, et son losange
    S = Surface(C.face, cap); q = [(.0225, .9310, .062), (.0400, .9205, .038), (.0500, .9030, .012), (.0530, .8810, -.011), (.0500, .8620, -.024), (.0370, .8440, -.041)]; pose_('head', 'violet', ruban([(0, .9325, .066)] + q + [(0, .8370, -.054)] + [(-x, y, z) for x, y, z in q[::-1]], .0325, .0055, S, leve=.0006, pas=.016, ferme=True))
    R = vers((0, .22, 1)); pose_('head', 'or', octa(A(0, .9295, .0690), .0168, .0195, .0080, R)); pose_('head', 'gemme', octa(A(0, .9300, .0725), .0098, .0122, .0078, R))


# ---------------------------------------------------------------- buste
TRONC = [(.800, 0, -.010, .034, .034), (.790, 0, -.016, .052, .034), (.780, 0, -.008, .070, .044), (.766, 0, .002, .084, .055), (.748, 0, .008, .088, .064), (.725, 0, .008, .087, .066), (.700, 0, .006, .084, .064), (.670, 0, .010, .080, .066), (.645, 0, .018, .078, .066), (.625, 0, .026, .081, .071), (.605, 0, .030, .087, .078), (.585, 0, .028, .096, .084), (.560, 0, .018, .112, .092), (.535, 0, .008, .124, .098)]
COL = [(.004, .6985), (.040, .7285), (.070, .7540), (.092, .7600)]      # bord du decollete, vu de face


def sein(e, g=1): return caillou((.047 * g, .694, .058), (.0555 + e, .0520 + e, .0745 + e), 46, 2.08, 5, jit=.02) if g > 0 else sein(e).mirror((1, 0, 0))


def torse():
    peau = vetement(TRONC, 20, 2.2, .010, 4); pose_('chest', 'peau', peau, sein(-.0045), sein(-.0045, -1)); B = A(*COL); t = np.gradient(B, axis=0); n = np.stack([t[:, 1], -t[:, 0]], 1) / np.linalg.norm(t, axis=1)[:, None]; bande = lambda a, b: prisme(np.concatenate([B + n * a, (B + n * b)[::-1]]), -.03, .20)
    dessus = prisme([*B, (.12, .77), (.12, .90), (-.02, .90), (-.02, .690)], -.03, .20); gauche = lambda e: sein(e) - prisme([(-.20, .5), (.0005, .5), (.0005, .9), (-.20, .9)], -.1, .3); pose_('chest', 'violet', gauche(.0010) - dessus, deux=True); pose_('chest', 'creme', gauche(.0042) ^ bande(-.0005, .0180), deux=True); pose_('chest', 'or', gauche(.0052) ^ bande(.0165, .0225), deux=True)
    pose_('chest', 'violet', vetement([(.694, 0, .004, .0890, .0640), (.670, 0, .010, .0850, .0700), (.650, 0, .016, .0835, .0705), (.634, 0, .022, .0835, .0735)], 20, 2.2, .010, 4)); S = Surface(peau, sein(-.0045), sein(-.0045, -1))
    R = np.eye(3); pose_('chest', 'or', octa(A(0, .6885, .1180), .0152, .0220, .0085, R), octa(A(0, .6590, .1130), .0085, .0110, .0070, R)); pose_('chest', 'gemme', octa(A(0, .6875, .1215), .0090, .0140, .0085, R), octa(A(0, .6440, .1110), .0095, .0165, .0080, R))
    # bretelles : bleu nuit devant, or sur l'epaule, croisees dans le dos
    pose_('chest', 'marine', ruban([(.0720, .7520, .066), (.0700, .7700, .050), (.0675, .7860, .026), (.0660, .7960, .004)], .0125, .0050, S, leve=.0004, pas=.012), deux=True); q, m = S.pres(A((.0715, .7560, .066)), .0040); pose_('chest', 'or', place(bloc((0, 0, 0), (.0095, .0048, .0036), .0012), vers(m[0]), q[0]), deux=True)
    d = [(.0660, .7930, .010), (.0650, .7950, -.008), (.0610, .7830, -.028), (.0470, .7560, -.050), (.0230, .7180, -.058), (.0010, .6860, -.060), (-.0230, .6620, -.058), (-.0420, .6480, -.050)]; pose_('chest', 'or', ruban(d, .0150, .0045, S, leve=.0006, pas=.014)); pose_('chest', 'or', ruban([(-x, y, z) for x, y, z in d], .0150, .0045, S, leve=.0022, pas=.014))
    # collier : pierres enfilees, et le pendentif
    q = [(.0100, .7625, .073), (.0220, .7710, .060), (.0350, .7830, .036), (.0440, .7950, .010), (.0420, .8010, -.016), (.0240, .8020, -.038)]; Q = lisse_(*([(0, .7600, .076)] + q + [(0, .8020, -.044)])); t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]; X = np.stack([np.interp(np.linspace(.012, t[-1], 19), t, Q[:, i]) for i in range(3)], 1); X, _ = Surface(peau, fut([(0, .770, -.008), (0, .792, -.004), (0, .812, .002), (0, .838, .006)], [(.0400, .0400), (.0335, .0320), (.0315, .0292), (.0310, .0290)], 12), sein(-.0045), sein(-.0045, -1)).pres(X, .0030)
    for i in range(18): a, b = X[i], X[i + 1]; u = (b - a) * .06; k = i % 3; pose_('chest', 'or' if k != 1 else 'gemme', fut([a + u, (a + b) / 2, b - u], [.0040, .0062, .0040] if k == 0 else [.0046, .0050, .0046], 6, jit=.04, seed=i), deux=True)
    R = vers((0, .30, 1)); pose_('chest', 'or', octa(A(0, .7580, .0800), .0172, .0165, .0085, R)); pose_('chest', 'gemme', octa(A(0, .7585, .0835), .0105, .0105, .0085, R))


# ---------------------------------------------------------------- bras : epaule nue, manche bouffante, bracelets
def bras():
    y, z = .753, -.032; k = lambda s, n=12, jit=.02, p=2.1: dict(n=n, p=p, jit=jit, seed=s, axe='x'); v = lambda L, **o: vetement([(x, y + dy, z + dz, a, b) for x, dy, dz, a, b in L], **o); cr = lambda L, e, **o: creuse([(x, y, z, a, b) for x, a, b in L], e, (.01, .01), **o)
    pose_('upperArmL', 'peau', v([(.036, -.004, .002, .018, .028), (.052, .001, .001, .028, .0365), (.070, .004, 0, .0350, .0405), (.092, .004, 0, .0372, .0415), (.115, .002, 0, .0350, .0390), (.140, 0, 0, .0320, .0350), (.175, 0, 0, .0300, .0320), (.215, 0, 0, .0290, .0305), (.250, 0, 0, .0280, .0295), (.285, 0, 0, .0272, .0285), (.310, 0, 0, .0245, .0262), (.335, 0, 0, .0215, .0240), (.360, 0, 0, .0195, .0225)], **k(21, 14)), deux=True)
    pose_('upperArmL', 'creme', cr([(.1120, .0425, .0450), (.1300, .0445, .0470), (.1500, .0435, .0465)], .0075, **k(22, 12, .045)), deux=True); pose_('upperArmL', 'or', *[octa(A(.1310, y + a, z + b), .0140, .0085, .0115, r_(t)) for a, b, t in ((.0455, .004, 0), (.004, .0480, 90), (-.006, -.0480, 90))], deux=True)
    n = 26; q = (np.arange(n) + .5) * 2 * np.pi / n; w = np.where(np.arange(n) % 2, .0045, -.0055) + rng(3).uniform(-.0015, .0015, n); G = np.stack([np.stack([np.full(n, .1470) if i == 0 else .1470 + (.0320 + w) * f, y + np.sin(q) * (ra + .001 * np.where(np.arange(n) % 2, 1, -1) * i), z + np.cos(q) * (rb + .001 * np.where(np.arange(n) % 2, 1, -1) * i)], 1) for i, (f, ra, rb) in enumerate(((0, .0420, .0450), (.45, .0475, .0510), (1., .0545, .0580)))], 1); pose_('upperArmL', 'violet', toile(G, .0040, True, seed=6), deux=True)
    pose_('upperArmL', 'creme', gonfle(v([(.1560, 0, 0, .040, .043), (.1720, 0, 0, .0485, .0515), (.1950, 0, 0, .0540, .0575), (.2220, -.001, 0, .0560, .0600), (.2440, -.001, 0, .0515, .0550), (.2600, 0, 0, .0420, .0450), (.2660, 0, 0, .0330, .0350)], **k(23, 13, .055, 2.2)), .035), deux=True)
    pose_('foreArmL', 'or', cr([(.2520, .0345, .0360), (.2680, .0342, .0355), (.2820, .0325, .0340)], .0065, **k(24, 11)), cr([(.3300, .0288, .0308), (.3440, .0288, .0308), (.3580, .0280, .0300)], .0068, **k(25, 11)), octa(A(.3440, y + .0290, z), .0135, .0120, .0135, r_(0)), deux=True); pose_('foreArmL', 'gemme', octa(A(.3440, y + .0330, z), .0080, .0110, .0080), deux=True)
    pose_('handL', 'peau', *[m.translate((-.3560, -y, -z)).scale((1., 1.05, 1.16)).translate((.3560, y, z)) for m in main_((.3560, y, z), 1.42, (18, 26, 20), 3.4, seed=13, gros=1.10, pouce=1.08)], deux=True)


# ---------------------------------------------------------------- jambes et sandales
def jambes():
    pose_('thighL', 'peau', vetement([(.545, .050, .004, .058, .072), (.500, .056, .003, .067, .077), (.450, .060, .003, .0650, .0730), (.400, .063, .005, .0600, .0660), (.350, .067, .008, .0515, .0560), (.322, .069, .011, .0455, .0500), (.300, .070, .011, .0440, .0485), (.275, .072, .007, .0425, .0460), (.245, .0745, -.002, .0450, .0480), (.215, .077, -.006, .0450, .0480), (.185, .080, -.007, .0400, .0430), (.160, .082, -.008, .0340, .0370), (.140, .084, -.009, .0300, .0330), (.110, .086, -.010, .0275, .0300), (.080, .088, -.010, .0275, .0310)], 14, 2.1, .022, 14), deux=True)
    c = A(.0870, 0, -.0095); an = creuse([(.0890, 0, 0, .0360, .0385), (.1090, 0, 0, .0372, .0395), (.1300, 0, 0, .0365, .0385)], .0070, (.01, .01), n=12, p=2.2, jit=.012, seed=15); pose_('shinL', 'or', an.translate(tuple(c)), deux=True)
    for a in (18, 90, -54, 162, 234): q = r_(a, 'y'); d = q @ A(0, 0, 1); pose_('shinL', 'gemme', octa(c + A(d[0] * .0372, .1095, d[2] * .0392), .0105, .0125, .0085, q), deux=True)
    for m, Q in sandale().items(): pose_('footL', m, *[tourne(q, 20).translate((.0880, 0, -.0100)) for q in Q], deux=True)


def sandale():
    """Sandale posee au sol, cheville a l'origine, pointe vers +z."""
    P = A((-.0265, -.0420), (.0265, -.0420), (.0300, .0100), (.0360, .0480), (.0345, .0760), (.0250, .0930), (.0020, .1010), (-.0220, .0960), (-.0330, .0760), (-.0340, .0450), (-.0290, .0100)); S = prisme(P, .0005, .0245, 'y') if True else None
    pied = coque(S2([(.0200, .0240, -.0360), (.0225, .0240, .0050), (.0300, .0240, .0450), (.0290, .0240, .0700), (.0200, .0600, -.0330), (.0215, .0700, -.0050), (.0230, .0600, .0200), (.0270, .0420, .0480), (.0265, .0340, .0700)]) + [(0, .0460, -.0420), (0, .0700, .0180), (0, .0520, .0480), (0, .0400, .0720)]); cheville = fut([(0, .110, -.0005), (0, .080, 0), (0, .052, -.004)], [(.0280, .0300), (.0265, .0300), (.0225, .0330)], 11, jit=.02, seed=2)
    ort = [fut([(x, .0345, .0640), (x * 1.02, .0375, .0800), (x * 1.0, .0310, l)], [(r, r * 1.1), (r, r * 1.1), (r * .75, r * .85)], 7, ref=(0, 1, 0), jit=.03, seed=i, dome=.5) for i, (x, l, r) in enumerate(((-.0185, .0930, .0092), (-.0035, .0945, .0070), (.0080, .0915, .0066), (.0180, .0860, .0062), (.0262, .0790, .0058)))]
    Su = Surface(pied, cheville, coque(S2([(.0320, .0240, .0300), (.0335, .0240, .0760), (.0300, .0400, .0480), (.0290, .0360, .0740)]) + [(0, .0520, .0480), (0, .0440, .0760)])); b = lambda Q, w, e=.0058: ruban(Q, w, e, Su, leve=.0004, pas=.012)
    s = [b([(-.0345, .0250, .0560), (-.0290, .0390, .0600), (-.0120, .0480, .0640), (.0100, .0480, .0640), (.0270, .0390, .0590), (.0345, .0250, .0540)], .0225), b([(-.0310, .0250, .0180), (-.0255, .0480, .0230), (-.0120, .0620, .0290), (.0090, .0630, .0290), (.0240, .0480, .0230), (.0310, .0250, .0160)], .0205), b([(-.0220, .0260, -.0180), (-.0235, .0520, -.0160), (-.0170, .0680, .0120), (0, .0730, .0200), (.0170, .0680, .0120), (.0235, .0520, -.0160), (.0220, .0260, -.0180)], .0110, .0050)]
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


OURLET = ip((APEX, .428), (59, .358), (82, .272), (103, .208), (122, .172), (150, .155), (180, .147), (210, .155), (238, .170), (257, .196), (275, .236), (290, .288), (304, .356), (360 - APEX, .428))
DRAPE = ip((14, .531), (22, .522), (45, .482), (62, .455), (78, .432), (92, .396), (104, .345))
PETALE = ip((62, .4400), (87, .3450), (111, .2920), (137, .2480), (160, .2050), (177, .1800), (200, .2300), (217, .2820), (253, .3470), (275, .3820), (298, .4400))
CHALE = ip((138, .560), (145, .530), (150, .506), (160, .444), (173, .356), (188, .398), (200, .450), (213, .501), (226, .537), (240, .566))
CEINT = ip((-180, .600), (-130, .605), (-96, .612), (-75, .610), (-45, .597), (-25, .582), (0, .570), (25, .582), (45, .597), (75, .610), (96, .612), (130, .605), (180, .600))


def jupes():
    f = lambda n, k, s=0.: (lambda a, t: k * np.sin(rad(a) * n + s + 1.4 * t) * lisse(0, .35, t)); L = lambda a, b, n: np.linspace(a, b, n)
    a = np.r_[APEX, L(APEX + 9, 351 - APEX, 27), 360 - APEX]; pose_('hips', 'creme', voile(a, .556, OURLET(a), -.0050, 8, plis=f(15, .0030), seed=1))
    for g in g2: a = g * L(20, APEX, 4); pose_('hips', 'creme', voile(a, .550, np.interp(np.abs(a), (20, APEX), (.345, .430)), -.0045, 5, seed=2))
    a = np.r_[62, L(72, 288, 23), 298]; pose_('hips', 'sarcelle', voile(a, .560, PETALE(a), .0030, 8, plis=f(13, .0028, 1.), seed=3)); a = L(62, 298, 40); pose_('hips', 'or', bord_(a, PETALE(a), .0042, -.0200))
    for g in g2: a = g * L(12, 104, 11); pose_('hips', 'sarcelle', voile(a, .548 + .020 * lisse(10, 70, np.abs(a)), DRAPE(np.abs(a)), .0085 - .0050 * lisse(76, 100, np.abs(a[:, None])), 6, plis=lambda a, t: .0032 * np.sin(t * 15 + np.abs(a) * .02) * lisse(8, 40, np.abs(a)), seed=4)); a = g * L(12, 90, 15); pose_('hips', 'or', bord_(a, DRAPE(np.abs(a)), .0098 - .0050 * lisse(76, 94, np.abs(a)), .0185 * g * (1 - .75 * lisse(72, 90, np.abs(a)))))
    a = L(138, 240, 15); pose_('hips', 'violet', voile(a, .606, CHALE(a), .0105, 8, ep=.0050, plis=lambda a, t: .0055 * lisse(.45, 0, t) + .0045 * np.sin(t * 17 - ((a - 188) / 40) ** 2 * 1.8) * lisse(0, .15, t), seed=5))
    # ceinture : ruban d'or, bandes bleu nuit et violette ; losange et pyramides
    a = L(-180, 180, 37)[:-1]; an = lambda d0, d1, e, ep: toile(jupe(a[:, None], CEINT(a)[:, None] + np.linspace(d0, d1, 2)[None], e), ep, True); pose_('hips', 'or', an(.0085, -.0085, .0050, .0060)); pose_('hips', 'marine', an(-.0060, -.0250, .0060, .0060)); pose_('hips', 'violet', an(-.0215, -.0500, .0095, .0085))
    c = jupe(0, .5535, .0140); pose_('hips', 'or', octa(c, .0290, .0360, .0200), *[octa(jupe(23 * g, .5600, .0120), .0185, .0195, .0130, r_(23 * g, 'y')) for g in g2]); pose_('hips', 'gemme', octa(c + A(0, .001, .0065), .0180, .0240, .0185))
    # panneau de devant
    x = np.linspace(-.0600, .0600, 9); t = np.linspace(0, 1, 9)[None]; y = .540 * (1 - t) + ((.305 - .082 * (1 - np.abs(x) / .060)))[:, None] * t; an = lambda x, y: np.degrees(np.arcsin(np.clip(x / (KW(y) + .012), -1, 1))); X = np.broadcast_to(x[:, None], y.shape); pose_('hips', 'violet', toile(jupe(an(X, y), y, .0120 + .0022 * np.sin(X * 210) * lisse(0, .3, t)), .0045, seed=6))
    q = A((-.060, .535), (-.060, .46), (-.060, .38), (-.060, .305), (-.030, .264), (0, .223), (.030, .264), (.060, .305), (.060, .38), (.060, .46), (.060, .535)); a = an(q[:, 0], q[:, 1]); pose_('hips', 'or', galon(jupe(a, q[:, 1], .0132), nj(a, q[:, 1]), .0125, .0052, .0008))


CORDONS = [(0, 0, .030, [('v', .506), ('V', .478), ('p', .458), ('B', .436), ('p', .414), ('L', .392), ('v', .362), ('p', .342), ('v', .327), ('D', .3010)]), (.043, 0, .027, [('B', .518), ('v', .496), ('C', .468), ('D', .3560), ('D', .3270)]), (-.043, 0, .027, [('B', .518), ('v', .496), ('C', .468), ('D', .3560), ('D', .3270)]), (.053, 0, .018, [('p', .2950), ('T', .2660)]), (-.053, 0, .018, [('p', .2950), ('T', .2660)]), (.036, 0, .018, [('p', .2560), ('C', .2250)]), (-.036, 0, .018, [('p', .2560), ('C', .2250)]),
           (None, 43, .018, [('v', .455), ('V', .428), ('L', .390)]), (None, -43, .018, [('v', .455), ('V', .428), ('L', .390)]), (None, 172, .018, [('O', .334), ('E', .2850)]), (None, 173, .012, [('p', .1700), ('C', .1430)]), (None, 148, .016, [('C', .470), ('v', .444), ('B', .424), ('v', .400), ('B', .382), ('v', .362), ('L', .338), ('T', .302)]), (None, 197, .017, [('p', .447), ('C', .423), ('p', .400), ('B', .378), ('v', .354), ('L', .322)]), (None, 212, .017, [('v', .508), ('C', .483)]), (None, 227, .016, [('B', .474), ('v', .452), ('p', .436), ('L', .404)]),
           (None, 122, .016, [('B', .470), ('v', .450), ('C', .426), ('v', .398), ('L', .370)]), (None, 238, .014, [('B', .430), ('v', .408), ('C', .384)]), (None, 262, .014, [('v', .395), ('C', .368), ('v', .340), ('L', .312)]), (None, 98, .014, [('v', .395), ('C', .368), ('v', .340), ('L', .312)]), (None, 158, .010, [('p', .245), ('C', .222)])]


def cordons():
    """Perles : p petite, v violette, V longue violette, B boule d'or, C cloche, L goutte, D losange, O et E pendants du chale, T gland."""
    forme = dict(p=('perle', .0036, .0036, 10), v=('amethyste', .0062, .0070, 12), V=('amethyste', .0092, .0165, 12), B=('perle', .0095, .0130, 12), D=('perle', .0110, .0165, 10), O=('gemme', .0145, .0195, 10))
    for i, (x, a, e, L) in enumerate(CORDONS):
        for k, (m, y) in enumerate(L):
            if x is not None: a = float(np.degrees(np.arcsin(x / (KW(y) + e))))
            c = jupe(a, y, e); R = r_(a, 'y'); s = i * 17 + k
            if m in forme: t, r, h, n = forme[m]; pose_('hips', t, octa(c, r, h, r, R) if m in 'DO' else caillou(c, (r, h, r), n, 1.9, s, jit=.05))
            else: r, h = dict(C=(.0088, .0155), L=(.0110, .0235), E=(.0145, .0270), T=(.0062, .0190))[m]; pose_('hips', 'amethyste' if m == 'T' else 'perle', fut([c + A(0, h, 0), c + A(0, h * .55, 0), c - A(0, h * (.35 if m in 'LE' else .9), 0), c - A(0, h, 0)], [r * .40, r * .62, r, r * (.25 if m in 'LE' else .92)], 6, jit=.04, seed=s, dome=.2))


def tout(): tete(); cheveux(); torse(); bras(); jambes(); jupes(); cordons()


# ---------------------------------------------------------------- recalage de la planche : reperes du visage et des bijoux, (os, point du modele, point de la planche)
OEIL = dict(coin=(.0124, .8700, .0600), iris=(.0243, .8725, .0590), bord=(.0357, .8740, .0500)); g_ = lambda q: (-q[0], q[1], q[2])
REPERES = [[('head', OEIL['iris'], (231, 180.5)), ('head', OEIL['coin'], (220, 182.5)), ('head', OEIL['bord'], (243, 178)), ('head', g_(OEIL['iris']), (184.5, 182)), ('head', g_(OEIL['coin']), (196, 184)), ('head', g_(OEIL['bord']), (174.5, 181)), ('head', (0, .8565, .0785), (206, 196)), ('head', (.0127, .8505, .0655), (219, 197)), ('head', (-.0127, .8505, .0655), (194, 199)), ('head', (.0198, .8380, .0560), (230, 211.5)), ('head', (-.0198, .8380, .0560), (189.5, 214.5)), ('head', (0, .8350, .0712), (206.5, 214.5)), ('head', (0, .8040, .0520), (212, 246)),
            ('head', (.0105, .8885, .0690), (214, 165)), ('head', (.0260, .8945, .0610), (234, 158.5)), ('head', (.0375, .8880, .0480), (245, 166)), ('head', (-.0105, .8885, .0690), (195, 165)), ('head', (-.0260, .8930, .0610), (182, 160.5)), ('head', (0, .9295, .0770), (206.5, 128)), ('head', (.0550, .8215, -.0030), (268.5, 229)), ('head', (-.0550, .8215, -.0030), (170, 229)), ('chest', (0, .7580, .0880), (196, 294)), ('chest', (0, .6885, .1270), (175, 366)), ('hips', (0, .5535, .1400), (163, 494))],
           [('head', OEIL['iris'], (568, 179)), ('head', OEIL['coin'], (555, 184)), ('head', OEIL['bord'], (581, 176)), ('head', (.0198, .8380, .0560), (567, 212)), ('head', (.0127, .8505, .0655), (556, 197)), ('head', (0, .9295, .0770), (548, 128)), ('head', (.0550, .8215, -.0030), (614, 229)), ('head', (.0520, .8620, .0000), (619, 186)), ('chest', (0, .7580, .0880), (531, 294)), ('chest', (0, .6885, .1270), (494, 366)), ('hips', (0, .5535, .1400), (468, 498))],
           [('head', g_(OEIL['iris']), (957, 184)), ('head', g_(OEIL['bord']), (946, 183)), ('head', (0, .8565, .0785), (984, 201)), ('head', (-.0127, .8505, .0655), (970, 206)), ('head', (-.0198, .8380, .0560), (954, 217)), ('head', (0, .8350, .0712), (977, 220)), ('head', (-.0550, .8215, -.0030), (903, 229)), ('head', (-.0520, .8620, .0000), (898, 190)), ('head', (0, .9295, .0770), (968, 130)), ('chest', (0, .6885, .1270), (1031, 366)), ('hips', (0, .5535, .1400), (1030, 492))],
           [('head', (.0550, .8215, -.0030), (1159, 247)), ('head', (-.0550, .8215, -.0030), (1267, 245)), ('chest', (0, .6850, -.0600), (1192, 371)), ('hips', (.017, .334, -.140), (1152, 704))]]
CLASSES = [('peau',), ('cheveux', 'marine'), ('or', 'perle', 'semelle'), ('violet', 'gemme', 'amethyste'), ('sarcelle',), ('creme',)]


def champ(i, Q, F, mf, of):
    """Recalage de la vue i, garde sur le disque tant que le volume ne change pas ; le visage suit ses reperes, chaque autre piece bouge d'un bloc."""
    import hashlib, os
    I = rendu(V, i, Q, F); vu = I >= 0; k = np.maximum(I, 0); M = np.where(vu, mf[k], ''); W = pose(J, GARDES[i]); v = V.v[i]; R = []; B, N = C.os, list(MATS); num = lambda o, m: np.searchsorted(B_, o) * 64 + np.searchsorted(N_, m); B_, N_ = np.sort(B), np.sort(N); of, mf = of.astype(str), mf.astype(str); Z = np.where(vu, num(of, mf)[k], -1)
    for o, x, p in REPERES[i]: X = (W[o][0] @ (A(*x) - A(*J[o][1])) + W[o][1])[None]; a, b = V.pix(v, X); R.append(((a[0], b[0]), p))
    vis = num(np.array(['head']), np.array(['peau']))[0]; cle = hashlib.md5(Z.tobytes() + repr((R, v, inspect.getsource(recale))).encode()).hexdigest()[:10]; f = f'{sys.argv[1]}/champ{i}-{cle}.npy'
    if os.path.exists(f): D = np.load(f)
    else: D = recale(V, i, M, MATS, CLASSES, R, Z == vis); np.save(f, D)
    g = par_piece(D, Z, M, CLASSES, (vis,)); return lambda x, y, o, m: g(x, y, num(np.asarray(o).astype(str), np.asarray(m).astype(str)))


# ---------------------------------------------------------------- poids, ombres, peinture
def poids(P, b, Jt, Wt, ix):
    corps(J, P, b, Jt, Wt, ix); pans(P, (b == 'hips') & (P[:, 1] < .556), Jt, Wt, ix, (.500, .045), [('skirtB', -180), ('skirtR', -115), ('thighR', -45), ('skirtF', 0), ('thighL', 45), ('skirtL', 115), ('skirtB', 180)])
    for n, y0, y1 in (('hairB', .868, .800), ('hair', .905, .945)): j = b == n; k = lisse(y0, y1, P[j, 1]); Jt[j] = [ix(n), ix('head'), 0, 0]; Wt[j] = np.c_[k, 1 - k, 0 * k, 0 * k]


def ombres(c):
    """Peau a l'abri du chignon et du menton, cuisses sous les voiles ; puis le visage dessine."""
    j = (c['mat'] == 'peau') & np.isin(c['os'], ('head', 'neck')); X, N = c['X'][j], c['N'][j]; c['L'][j] *= (1 - .38 * lisse(.034, .006, X[:, 2]) * (c['os'][j] == 'head')) * (1 - .45 * lisse(.25, .75, -N[:, 1])) * np.where(c['os'][j] == 'neck', .66, 1)
    j = np.isin(c['os'], ('thighL', 'thighR', 'hips')) & (c['mat'] == 'peau'); c['L'][j] *= 1 - .45 * lisse(.40, .50, c['X'][j][:, 1]) * (c['X'][j][:, 1] < .56)
    if (Path(sys.argv[1]) / 'moms-visage.json').exists(): visage(c, sys.argv[1], 'moms')


def adoucit(P, N, b, m):
    N = N.copy(); b = b.astype(str)
    for k, o, r, p in (((m == 'cheveux') & np.isin(b, ('head', 'hair')), A(0, .950, -.008), A(.066, .060, .070), .55), ((m == 'peau') & (b == 'head'), A(0, .868, .006), A(.050, .075, .070), .75)): v = (P[k] - o) / r ** 2; v /= np.maximum(np.linalg.norm(v, axis=1), 1e-9)[:, None]; n = N[k] * (1 - p) + v * p; N[k] = n / np.linalg.norm(n, axis=1)[:, None]
    return N


if __name__ == '__main__':
    tout(); C.adoucit = adoucit; K = cartes(V, MATS); K['or'] = K['perle'] = np.maximum(K['or'], K['perle']); K['amethyste'] = np.maximum(K['gemme'], K['violet'])
    trait_ = lambda X, b, m: np.where((b == 'head') & (m == 'peau'), lisse(.047, .036, np.abs(X[:, 0])) * lisse(.026, .040, X[:, 2]) * lisse(.806, .816, X[:, 1]), 0)      # yeux, nez, bouche : la vue de face seule
    def libre(X, b, m): return np.where((b == 'head') & (m == 'peau') & (X[:, 2] > -.02) & ~((X[:, 1] < .853) & (np.abs(X[:, 0]) > .034) & (X[:, 2] < .024)), 2, 0)      # pas l'or des boucles sur la joue
    def vu(i, X, b, m):
        q = np.ones(len(X)); b = b.astype(str); t = trait_(X, b, m); q *= t + .35 * (1 - t) if i == 0 else 1 - t; te = (b == 'head') & (m == 'peau')
        if i == 0: q *= lisse(.0045, 0, -X[:, 0])      # sa joue droite fuit dans cette vue : elle reprend le reflet de la gauche, bien montree
        q[~te] = 1
        if i == 3: q[te] *= lisse(.02, 0, X[te, 2])
        if i == 2: j = m == 'sarcelle'; q[j] *= lisse(-.055, -.025, X[j, 2])      # son profil montre un pan violet la ou son dos le montre bleu
        if i < 2: q[b == 'handR'] = 0; q[np.isin(b, ('upperArmR', 'foreArmR'))] *= .25
        return q
    def egal(X, G, a, b, m):
        """Visage : la planche eclaire une joue plus que l'autre ; le jeu a ses propres lampes, les deux cotes recoivent la meme lumiere."""
        from scipy.ndimage import gaussian_filter
        j = (b == 'head') & (m == 'peau') & (X[:, 2] > .012) & (a > .3); x, y = X[j, 0], X[j, 1]; n, p = 96, .0012; ix, iy = np.clip(((x / p) + n / 2).astype(int), 0, n - 1), np.clip(((y - .795) / p).astype(int), 0, 127); L = np.log(np.maximum(G[j] @ [.2126, .7152, .0722], .02)); w = np.zeros((128, n)); s = w.copy(); np.add.at(w, (iy, ix), 1); np.add.at(s, (iy, ix), L); s /= np.maximum(w, 1); w = (w > 0) * 1.; bon = w * (s > np.log(.09))      # ni pupilles, ni cils
        lo = lambda g: gaussian_filter(s * bon * w, g) / np.maximum(gaussian_filter(bon * w, g), 1e-3); f = lo(6.); c = np.maximum(f, f[:, ::-1]) * .75 + .25 * np.max([f, f[:, ::-1]], 0).mean() - f; G = G.copy(); G[j] *= np.exp(np.clip(map_coordinates(c, np.stack([(y - .795) / p - .5, x / p + n / 2 - .5]), order=1, mode='nearest'), -.25, .8))[:, None]
        j = (m == 'peau') & np.isin(b.astype(str), ('upperArmL', 'upperArmR', 'foreArmL', 'foreArmR')) & (a > .5); bras = np.mean(G[j], 0) if j.any() else A(.52, .32, .16)
        for s, g in (('L', 1), ('R', -1)):      # jambes : l'ombre des voiles et leurs perles restent sur la planche ; le jeu les ombre deja
            j = (m == 'peau') & np.isin(b.astype(str), ('thigh' + s, 'shin' + s)); q = X[j]; y = q[:, 1]; t = np.arctan2(q[:, 0] * g - np.interp(y, (.09, .30, .50), (.088, .070, .056)), q[:, 2] - np.interp(y, (.09, .30, .50), (-.010, .010, .003))); H, B = 60, 48; iy, ix = np.clip((y / .55 * H).astype(int), 0, H - 1), np.clip(((t / np.pi + 1) / 2 * B).astype(int), 0, B - 1); C_ = np.log(np.maximum(G[j], .012)); w = (a[j] > .3) * lisse(.70, .60, G[j][:, 1] / np.maximum(G[j][:, 0], .02)); W_ = np.zeros((H, B)); S_ = np.zeros((H, B, 3)); np.add.at(W_, (iy, ix), w); np.add.at(S_, (iy, ix), C_ * w[:, None]); fl = lambda v, k: gaussian_filter(v, k, mode=('nearest', 'wrap')); W2 = fl(W_, (4, 3)); lo = np.stack([fl(S_[..., k], (4, 3)) / np.maximum(W2, 1e-3) for k in range(3)], 2); e = np.stack([y / .55 * H - .5, (t / np.pi + 1) / 2 * B - .5]); low = np.stack([map_coordinates(lo[..., k], e, order=1, mode='nearest') for k in range(3)], 1); d = np.clip(C_ - low, -.40, .32) * w[:, None]; d = .9 * (d @ [.2126, .7152, .0722])[:, None] + .1 * d; G[j] = np.exp(np.log(bras) + .8 * d)
        j = (m == 'peau') & np.isin(b.astype(str), ('footL', 'footR', 'toeL', 'toeR')); G[j] *= A(1.38, 1.45, 1.60)
        L = (G @ [.2126, .7152, .0722])[:, None]; G = np.maximum(L + (G - L) * np.where((m == 'peau') & (b == 'head'), 1.10, 1.30)[:, None], 0); o_ = b.astype(str); v = np.select([(m == 'peau') & (o_ == 'head'), (m == 'peau') & (o_ == 'neck'), m == 'peau', m == 'cheveux', m == 'creme', m == 'violet', m == 'or'], [1.30, 1.12, .92, .84, 1.0, 1.27, 1.06], 1.16)[:, None]; return np.clip(G * np.maximum(L, 1e-3) ** .10 * v, 0, 1)      # couleurs aussi franches que sur la planche, une fois sous les lampes du jeu
    C.projette = projection(V, C, GARDES, libre, sauf=('gemme',), force=6., filtre=vu, champ=champ, reflet=lambda X, b, m: np.where((X[:, 0] < 0) | (b != 'head') | (m != 'peau'), 1, 1 - trait_(X, b, m)), egalise=egal, montre='montre' in sys.argv)
    C.ecrit(sys.argv[1], poids=poids, retouche=ombres, dens={('head', 'peau'): 2.6, ('head', 'violet'): 1.4, ('head', 'or'): 1.4, 'hair': 1.2, ('chest', 'or'): 1.2, ('chest', 'violet'): 1.15, 'handL': 1.1, 'handR': 1.1, ('neck', 'peau'): .8, ('hips', 'peau'): .5})
