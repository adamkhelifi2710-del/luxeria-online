"""Pieces communes des champions tailles a facettes (facettes.py) : vetements en anneaux, meches, mains, chaussures, sangles,
plaques posees sur une surface, teintes relevees sur la planche, visage dessine, poids d'un corps habille.
Unites : hauteur 1, regard +z, main gauche +x, pose en T. Les fonctions rendent des volumes, qu'Atelier.pose range par os."""
import json, sys
from facettes import *
from scipy.interpolate import PchipInterpolator, griddata
from scipy.ndimage import map_coordinates

rad = np.radians


# ---------------------------------------------------------------- teintes
class Planche:
    def __init__(s, f): s.a = np.asarray(Image.open(f).convert('RGB'), float)

    def teintes(s, *boites, tol=.045, plus=0, **kw):
        """Matiere : rampe de couleurs prise dans des rectangles (x0, y0, x1, y1) de la planche, valeur mediane pour base."""
        P = np.concatenate([s.a[b[1]:b[3], b[0]:b[2]].reshape(-1, 3) for b in boites]) + .5; c = P / P.sum(1)[:, None]; k = np.abs(c - np.median(c, 0)).max(1) < tol; P = P[k]
        L = P @ [.2126, .7152, .0722]; G = [P[i].mean(0) for i in np.array_split(np.argsort(L), 10)][1:-1]; R = [(float(g @ [.2126, .7152, .0722]), *g) for g in G]; b, h = R[0], R[-1]
        for i in range(1, len(R)): R[i] = (max(R[i][0], R[i - 1][0] + .5), *R[i][1:])
        plage = tuple(np.percentile(L, (2, 98)).tolist()); R = [(0, 0, 0, 0), (b[0] * .4, *[v * .36 for v in b[1:]])] + R + [(h[0] + (255 - h[0]) * .5, *[v + (255 - v) * .46 for v in h[1:]]), (255, 255, 255, 255)]
        return dict(dict(rampe=R, base=float(np.median(L)) + plus, plage=plage), **kw)


lineaire = lambda v: np.where(v <= .04045, v / 12.92, ((np.maximum(v, 0) + .055) / 1.055) ** 2.4)
lerp_ = lambda a, b, t: a * (1 - t) + b * t
ecran = lambda v: np.where(v <= .0031308, v * 12.92, 1.055 * np.maximum(v, 0) ** (1 / 2.4) - .055)


class Vues:
    """Planche agrandie quatre fois, relue sur le modele mis dans la pose de la planche.
    vues : [(sens, cx, bas, h)] en points de la planche d'origine ; sens : d'ou l'on regarde ('z+' face, 'x-' il regarde a droite,
    'z-' dos, 'zm' dos retourne quand la planche s'y contredit, 'x+' il regarde a gauche, 'xm' le profil droit relu pour son cote gauche) ; cx : axe du corps, bas : sol, h : hauteur du heros.
    sens peut aussi etre un angle : 0 face, 90 de sa gauche, 180 dos (une planche dont les profils sont vus de trois quarts)."""
    oeil = None      # (hauteur, recul) de l'oeil, en hauteurs de heros, pour une planche dessinee en perspective
    DIR = {'z+': (0, 0, 1), 'z-': (0, 0, -1), 'zm': (0, 0, -1), 'x+': (1, 0, 0), 'x-': (-1, 0, 0), 'xm': (1, 0, 0)}

    def __init__(s, f, vues, k=4, marge=2, chaud=None):
        import cv2; from scipy import ndimage as nd
        a = np.asarray(Image.open(f).convert('RGB')); s.k, s.v = k, vues; s.N = [a] + [cv2.resize(a, None, fx=1 / d, fy=1 / d, interpolation=cv2.INTER_AREA) for d in (2, 4)]; b = s.N[2].astype(float); fd = nd.gaussian_filter1d(np.median(np.concatenate([b[:, :6], b[:, -6:]], 1), axis=1), 12, axis=0)[:, None]
        m = np.abs(b - fd).max(2) > 14; m = nd.binary_fill_holes(nd.binary_opening(m))
        if chaud: d = b - fd; t = cv2.GaussianBlur((d[..., 0] - d[..., 1]).astype('f4'), (0, 0), 1.) > abs(chaud); m = t if chaud < 0 else (np.abs(d).max(2) > 9) | t; m = nd.binary_fill_holes(nd.binary_closing(nd.binary_opening(m), iterations=2))      # vetements aussi sombres que le fond : la teinte les separe (chaud < 0 : la teinte seule, quand la planche a un halo clair)
        s.m0 = m.astype('f4'); s.m = nd.binary_erosion(m, iterations=marge).astype('f4')

    def dir(s, v): return A(*s.DIR[v[0]]) if isinstance(v[0], str) else A(np.sin(rad(v[0])), 0, np.cos(rad(v[0])))

    def droite(s, v): return A(*((1, 0, 0) if v[0][0] == 'z' else (0, 0, 1))) if isinstance(v[0], str) else A(np.cos(rad(v[0])), 0, -np.sin(rad(v[0])))

    def vers(s, v, X):
        """Direction de chaque point vers l'oeil."""
        d = s.dir(v)
        if not s.oeil: return np.broadcast_to(d, X.shape)
        q = d * s.oeil[1] + A(0, s.oeil[0], 0) - X; return q / np.linalg.norm(q, axis=1)[:, None]

    def pix(s, v, X):
        sens, cx, bas, h = v; u = X @ s.droite(v) if not isinstance(sens, str) else dict([('z+', X[:, 0]), ('z-', -X[:, 0]), ('zm', X[:, 0]), ('x-', X[:, 2]), ('xm', X[:, 2]), ('x+', -X[:, 2])])[sens]; y = X[:, 1]
        if s.oeil: k = s.oeil[1] / (s.oeil[1] - X @ s.dir(v)); u, y = u * k, s.oeil[0] + (y - s.oeil[0]) * k
        return cx + u * h, bas - y * h

    def lit(s, v, X, niveau=1):
        """Couleurs (0..255) et presence de la figure ; niveau : 0 pleine finesse, 2 planche d'origine."""
        return s.lis(*s.pix(v, X), niveau)

    def lis(s, x, y, niveau=1):
        e = s.k / 2 ** niveau; q = np.stack([y * e - .5, x * e - .5]); I = s.N[niveau]
        return np.stack([map_coordinates(I[..., i], q, order=1, mode='nearest', output='f4') for i in range(3)], 1), map_coordinates(s.m, np.stack([y - .5, x - .5]), order=1, mode='constant')

    def classe(s, v, box, mat, contre=(), hors=None, pas=.001):
        """Pixels d'une matiere dans une vue, face aux matieres voisines « contre » ; box (x0, y0, x1, y1) en hauteurs de heros (x : droite
        de l'image) ; hors : contour exclu. Rend un masque, ligne 0 en haut."""
        w, h = int(round((box[2] - box[0]) / pas)), int(round((box[3] - box[1]) / pas)); u, y = np.meshgrid(box[0] + (np.arange(w) + .5) * pas, box[3] - (np.arange(h) + .5) * pas); X = np.zeros((w * h, 3)); X[:, 1] = y.ravel(); X[:, 0 if v[0][0] == 'z' else 2] = u.ravel() * (1 if v[0] in ('z+', 'x-', 'zm', 'xm') else -1)
        C, m = s.lit(v, X, 1); d = ecart(C, mat); o = (m > .5) & (d < 60)
        for c in contre: o &= d <= ecart(C, c)
        if hors is not None: o &= ~dedans(A(*hors), np.c_[u.ravel(), y.ravel()])
        return o.reshape(h, w)


def cartes(V, mats, unis=()):
    """Pour chaque matiere, ou la planche la montre vraiment (0..1) : bords rognes, petites taches retirees, coutures gardees.
    unis : groupes de matieres qui partagent leur masque, comme une etoffe et ses galons."""
    import cv2
    if hasattr(V, 'C'): return V.C
    I = V.N[2]; C = I.reshape(-1, 3).astype('f4'); z = np.nonzero(V.m.ravel() > .5)[0]; noms = [n for n in mats if 'plage' in mats[n]]; E = np.stack([ecart(C[z], mats[n]) for n in noms]); b = E.min(0)
    for g in unis: q = [noms.index(n) for n in g]; E[q] = E[q].min(0)
    r = lambda k: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)); V.C = {}
    for n, e in zip(noms, E): m = np.zeros(len(C), 'u1'); m[z] = (e <= b * 1.25 + 8) & (e < 50); m = m.reshape(I.shape[:2]); m = cv2.morphologyEx(cv2.morphologyEx(m, cv2.MORPH_OPEN, r(3)), cv2.MORPH_CLOSE, r(5)); V.C[n] = cv2.GaussianBlur(cv2.erode(m, r(3), iterations=mats[n].get('bord', 1)).astype('f4'), (0, 0), .9)
    return V.C


def efface(V, i, traits, large):
    """Retire de la planche (vue i) des traits qui existent en volume, comme une monture : traits, listes de points en hauteurs de heros."""
    import cv2
    v = V.v[i]
    for n, k in enumerate((V.k, V.k / 2, V.k / 4)):
        I = V.N[n].copy() if n == 0 else V.N[n]; Q = [np.stack([(v[1] + A(*q)[:, 0] * v[3]) * k, (v[2] - A(*q)[:, 1] * v[3]) * k], 1) for q in traits]; a = np.concatenate(Q); ma = (12 + large * v[3] / 2) * k; x0, y0 = np.maximum((a.min(0) - ma).astype(int), 0); x1, y1 = (a.max(0) + ma).astype(int); M = np.zeros((y1 - y0, x1 - x0), 'u1')
        for q in Q: cv2.polylines(M, [np.round(q - (x0, y0)).astype(np.int32)], False, 1, max(1, int(round(large * v[3] * k))))
        I[y0:y1, x0:x1] = cv2.inpaint(I[y0:y1, x0:x1].copy(), M, 3 * k, cv2.INPAINT_TELEA); V.N[n] = I


def miroir(V, i, box, axe):
    """Dans la vue i, ce que cache un accessoire (box, en hauteurs de heros) reprend le reflet de l'autre cote de la verticale axe."""
    v = V.v[i]
    for n, k in enumerate((V.k, V.k / 2, V.k / 4)):
        I = V.N[n] if V.N[n].flags.writeable else V.N[n].copy(); x = np.arange(int((v[1] + box[0] * v[3]) * k), int((v[1] + box[2] * v[3]) * k)); y0, y1 = (int((v[2] - b * v[3]) * k) for b in (box[3], box[1])); s = np.round(2 * (v[1] + axe * v[3]) * k - 1 - x).astype(int); I[y0:y1, x[0]:x[-1] + 1] = I[y0:y1][:, s]; V.N[n] = I


def ecart(C, mat):
    """Distance d'une couleur lue (0..255) a la gamme d'une matiere."""
    L = C @ [.2126, .7152, .0722]; lo, hi = mat['plage']; return np.abs(C - rampe(np.clip(L, lo, hi), mat['rampe']) * 255).max(1)


def silhouette(V, i, box, mat, contre=(), hors=(), garde=None, pas=.001, marge=10):
    """Forme d'une piece dans la vue i : tout ce qui est figure dans box, sauf les matieres « contre », les contours « hors » et ce que
    refuse garde(x, y). Trous bouches, plus grand morceau garde. Rend un masque, ligne 0 en haut."""
    import cv2; from scipy import ndimage as nd
    v = V.v[i]; w, h = int(round((box[2] - box[0]) / pas)), int(round((box[3] - box[1]) / pas)); x, y = np.meshgrid(box[0] + (np.arange(w) + .5) * pas, box[3] - (np.arange(h) + .5) * pas); px, py = v[1] + x.ravel() * v[3], v[2] - y.ravel() * v[3]
    q = np.stack([py * V.k / 2 - .5, px * V.k / 2 - .5]); C = np.stack([map_coordinates(V.N[1][..., k], q, order=1, mode='nearest', output='f4') for k in range(3)], 1); M = map_coordinates(V.m0, np.stack([py - .5, px - .5]), order=1) > .5; d = ecart(C, mat)
    for c in contre: M &= d <= ecart(C, c) + marge
    for B in hors: M &= ~dedans(A(*B), np.c_[x.ravel(), y.ravel()])
    M = M.reshape(h, w)
    if garde: M &= garde(x, y)
    M = nd.binary_fill_holes(cv2.morphologyEx(cv2.morphologyEx(M.astype('u1'), cv2.MORPH_OPEN, np.ones((3, 3), 'u1')), cv2.MORPH_CLOSE, np.ones((5, 5), 'u1')) > 0); lab, n = nd.label(M); return lab == 1 + np.argmax(nd.sum(M, lab, range(1, n + 1))) if n else M


def impose(V, i, box, M, mats, mat, pas=.001, bord=1):
    """Dans la vue i, cette matiere est la ou le dit le masque M, traits clairs et ombres compris."""
    import cv2
    K = cartes(V, mats)[mat]; v = V.v[i]; x0, x1 = (int(v[1] + b * v[3]) for b in (box[0], box[2])); y0, y1 = (int(v[2] - b * v[3]) for b in (box[3], box[1])); y, x = np.mgrid[y0:y1, x0:x1] + .5; e = M.astype('u1'); e = cv2.erode(e, np.ones((3, 3), 'u1'), iterations=bord) if bord else e
    K[y0:y1, x0:x1] = map_coordinates(cv2.GaussianBlur(e.astype('f4'), (0, 0), 1.), np.stack([(box[3] - (v[2] - y) / v[3]) / pas - .5, ((x - v[1]) / v[3] - box[0]) / pas - .5]), order=1, mode='constant')


def meches(V, i, force=.0026, fin=.0034, gros=.014):
    """Relief lu dans la peinture : creux sombres et aretes claires, en hauteurs de heros. Rend une fonction (x, y) de la vue i."""
    import cv2
    v = V.v[i]; L = V.N[2].astype('f4') @ np.float32([.2126, .7152, .0722]); a, b = (cv2.GaussianBlur(L, (0, 0), s * v[3]) for s in (fin, gros)); D = np.clip((a - b) / 9, -1.4, 1.4) * force; return lambda x, y: map_coordinates(D, np.stack([v[2] - y * v[3] - .5, v[1] + x * v[3] - .5]), order=1, mode='nearest')


@njit(cache=True)
def _tampon(Q, F, w, h):
    I = np.full((h, w), -1, np.int64); Z = np.full((h, w), -1e9)
    for t in range(len(F)):
        a, b, c = Q[F[t, 0]], Q[F[t, 1]], Q[F[t, 2]]; d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if d >= 0: continue
        for y in range(max(int(min(a[1], b[1], c[1])), 0), min(int(max(a[1], b[1], c[1])) + 2, h)):
            for x in range(max(int(min(a[0], b[0], c[0])), 0), min(int(max(a[0], b[0], c[0])) + 2, w)):
                u = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / d; v = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / d; q = 1 - u - v
                if u >= -1e-9 and v >= -1e-9 and q >= -1e-9:
                    z = u * a[2] + v * b[2] + q * c[2]
                    if z > Z[y, x]: Z[y, x] = z; I[y, x] = t
    return I


def rendu(V, i, Q, F):
    """Triangle vu par chaque point de la planche dans la vue i (-1 : rien)."""
    v = V.v[i]; x, y = V.pix(v, Q); h, w = V.m0.shape; return _tampon(np.stack([x - .5, y - .5, Q @ V.dir(v) * v[3]], 1), F.astype(np.int64), w, h)


def recale(V, i, M, mats, classes, reperes=(), fige=None, ecrans=((22, 26), (14, 20), (9, 15), (6, 12), (4, 10)), tours=12):
    """Champ (h, w, 2), en points de planche, qui amene la planche sur le modele dans la vue i : les frontieres des matieres (M : matiere vue par le
    modele, '' ailleurs) attirent celles que la peinture montre, de large en fin, sans jamais tordre le dessin (ecrans : (flou des cartes, flou du
    champ)). classes : groupes de matieres confondus. reperes : [((x, y) du modele, (x, y) de la planche)] tenus d'abord ; la ou fige vaut 1
    (le visage), eux seuls commandent."""
    import cv2; from scipy.interpolate import RBFInterpolator
    h, w = M.shape; y, x = np.nonzero(M != ''); x0, y0, x1, y1 = max(x.min() - 40, 0), max(y.min() - 40, 0), min(x.max() + 40, w), min(y.max() + 40, h); M = M[y0:y1, x0:x1]; I = V.N[2][y0:y1, x0:x1]; fig = V.m0[y0:y1, x0:x1]; h_, w_ = M.shape
    E = np.stack([np.min([ecart(I.reshape(-1, 3).astype(float), mats[m]) for m in g], 0) for g in classes], 1); W = np.exp(-(E - E.min(1)[:, None]) / 5.); W = W.reshape(h_, w_, -1) * fig[..., None]; B = np.concatenate([W, 1 - fig[..., None]], 2).astype('f4'); A_ = np.stack([np.isin(M, g) for g in classes] + [M == ''], 2).astype('f4')
    gx, gy = np.meshgrid(np.arange(w_, dtype='f4'), np.arange(h_, dtype='f4')); D0 = np.zeros((h_, w_, 2), 'f4'); g_ = lambda a, s: cv2.GaussianBlur(a, (0, 0), s)
    if len(reperes):
        a = np.array([q[0] for q in reperes], float); b = np.array([q[1] for q in reperes], float) - a; a = a - (x0, y0); k = np.unique(np.round(a), axis=0, return_index=True)[1]; a, b = a[k], b[k]; s = 6; q = np.stack([gx[::s, ::s].ravel(), gy[::s, ::s].ravel()], 1)
        D0 = RBFInterpolator(a, b, kernel='linear', smoothing=.5, degree=0)(q).reshape(gx[::s, ::s].shape + (2,)).astype('f4'); D0 = np.stack([cv2.remap(D0[..., c], gx / s, gy / s, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) for c in (0, 1)], 2)
    li = np.ones((h_, w_, 1), 'f4') if fige is None else 1 - g_(cv2.dilate(fige[y0:y1, x0:x1].astype('f4'), np.ones((9, 9))), 5)[..., None]; D = np.zeros((h_, w_, 2), 'f4')
    for s, r in ecrans:
        a, b = g_(A_, s), g_(B, s)
        for _ in range(tours):
            q = cv2.remap(b, gx + D0[..., 0] + D[..., 0], gy + D0[..., 1] + D[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE); e = a - q; dy, dx = np.gradient(q, axis=(0, 1)); xx, yy, xy, ex, ey = (g_(v.sum(2), r * .8) for v in (dx * dx, dy * dy, dx * dy, dx * e, dy * e)); l = 1e-5 + .06 * (xx + yy); xx, yy = xx + l, yy + l; de = xx * yy - xy * xy
            u = np.stack([(yy * ex - xy * ey) / de, (xx * ey - xy * ex) / de], 2); n = np.linalg.norm(u, axis=2)[..., None]; D = g_(D + u * np.minimum(1, s * .5 / np.maximum(n, 1e-6)), r * .45) * li
    O = np.zeros((h, w, 2), 'f4'); O[y0:y1, x0:x1] = D0 + D; return O


def par_piece(D, Z, M, classes, fige=(), pas=3, large=42., raide=9.):
    """Le champ de recale, rendu presque rigide dans chaque piece : une piece se deplace, tourne et s'etire d'un bloc, son dessin ne coule pas.
    Z : numero de la piece vue par chaque pixel (-1 : rien) ; seuls les bords entre deux matieres, ou la planche a parle, comptent. fige : pieces
    laissees telles quelles. Rend une fonction (x, y, numeros des pieces) -> decalages."""
    import cv2
    L = np.full(M.shape, -1)
    for k, g in enumerate(classes): L[np.isin(M, g)] = k
    e = np.zeros(L.shape, 'u1'); e[:, 1:] |= L[:, 1:] != L[:, :-1]; e[1:] |= L[1:] != L[:-1]; e = cv2.dilate(e, np.ones((5, 5), 'u1')); O = {}
    for z in np.unique(Z[Z >= 0]):
        m = Z == z; y, x = np.nonzero(m)
        if z in fige or len(y) < 5: continue
        x0, x1, y0, y1 = max(x.min() - 9, 0), min(x.max() + 10, m.shape[1]), max(y.min() - 9, 0), min(y.max() + 10, m.shape[0]); w = (m[y0:y1, x0:x1] * (.02 + e[y0:y1, x0:x1])).astype('f4'); gx, gy = np.meshgrid((np.arange(x1 - x0) - (x1 - x0) / 2) / large, (np.arange(y1 - y0) - (y1 - y0) / 2) / large); h, l = max((y1 - y0) // pas, 1), max((x1 - x0) // pas, 1); d = D[y0:y1, x0:x1]
        F = lambda a: cv2.GaussianBlur(cv2.resize((w * a).astype('f4'), (l, h), interpolation=cv2.INTER_AREA).astype('f8'), (0, 0), large / pas, borderType=cv2.BORDER_CONSTANT); s = np.maximum(F(1.), 1e-12); mx, my = F(gx) / s, F(gy) / s; r = (raide / large) ** 2; xx, yy, xy = F(gx * gx) / s - mx * mx + r, F(gy * gy) / s - my * my + r, F(gx * gy) / s - mx * my; de = xx * yy - xy * xy; X, Y = (cv2.resize(q.astype('f4'), (l, h), interpolation=cv2.INTER_AREA) for q in (gx, gy)); R = []
        for c in (0, 1): t = F(d[..., c]) / s; tx, ty = F(gx * d[..., c]) / s - mx * t, F(gy * d[..., c]) / s - my * t; u, v = (yy * tx - xy * ty) / de, (xx * ty - xy * tx) / de; n = np.hypot(u, v) / large; k = np.minimum(1, .38 / np.maximum(n, 1e-9)); R.append(t + k * (u * (X - mx) + v * (Y - my)))
        O[int(z)] = (x0, y0, (x1 - x0) / l, (y1 - y0) / h, np.stack(R, 2))
    def g(x, y, z):
        a = np.stack([y - .5, x - .5]); o = np.stack([map_coordinates(D[..., c], a, order=1, mode='nearest') for c in (0, 1)], 1)
        for n in np.unique(z):
            if int(n) in O: x0, y0, sx, sy, R = O[int(n)]; j = z == n; a = np.stack([(y[j] - y0) / sy - .5, (x[j] - x0) / sx - .5]); o[j] = np.stack([map_coordinates(R[..., c], a, order=1, mode='nearest') for c in (0, 1)], 1)
        return o
    return g


def projection(V, C, garde, libre=None, sauf=(), force=5., decale={}, priorite={}, filtre=None, champ=None, reflet=None, egalise=None, montre=False):
    """Fonction pour Atelier.projette : chaque texel prend la couleur de la planche dans la vue qui le voit le mieux, si elle y montre
    bien sa matiere ; ailleurs la peinture a facettes reste, ramenee au ton de la planche. garde : une pose, ou une liste (une par vue).
    libre(X, os, mat) : 1, toute couleur admise de face (visage) ; 2, dans toutes les vues (chaussures). sauf : matieres laissees a la taille ;
    decale : {(vue, os): (dx, dy)}, ou une fonction des points ; filtre(vue, X, os, mat) : part (0..1) laissee a cette vue ; force : nettete du choix
    entre deux vues, un nombre ou une fonction (os, mat) ; champ(i, Q, F, matieres, os des triangles) : fonction (x, y, os, mat) de recalage de la vue i (voir recale et par_piece) ;
    egalise(X, G, a, os, mat) : retouche des couleurs lues, avant de les poser ; montre : chaque vue en aplat, pour voir qui peint quoi ;
    reflet(X, os, mat) : part (0..1) ou un point mal vu reprend la peinture de l'autre cote du corps ; matiere pur : part
    de la teinte rendue a sa propre rampe (des cheveux noirs ne gardent aucun reflet de peau)."""
    def f(c, rgb):
        gs = garde if isinstance(garde, (list, tuple)) else [garde] * len(V.v); noms = C.os; P, J, w = c['P'], c['J'], c['W']; F, T = c['F'], c['T']; o = A(*[C.J[b][1] for b in noms]); mats = C.mats; m = c['mat']; K = cartes(V, mats); vise = np.isin(m, [q for q in K if q not in sauf])
        sw = np.array([noms.index(b[:-1] + dict(L='R', R='L').get(b[-1], '?')) if b[:-1] + dict(L='R', R='L').get(b[-1], '?') in noms else k for k, b in enumerate(noms)]); nb = np.array(noms); qui = np.searchsorted(np.sort(nb), c['os']); qui = np.argsort(nb)[qui]
        def scene(g, mir):
            W = pose(C.J, g); R = np.array([W[b][0] for b in noms]); p = np.array([W[b][1] for b in noms]); P_ = P * (-1, 1, 1) if mir else P; Q = np.zeros_like(P)
            for k in range(4): j = J[:, k].astype(int); j = sw[j] if mir else j; Q += w[:, k:k + 1] * (np.einsum('nij,nj->ni', R[j], P_ - o[j]) + p[j])
            n = np.cross(Q[F[:, 1]] - Q[F[:, 0]], Q[F[:, 2]] - Q[F[:, 0]]); ar = np.linalg.norm(n, axis=1); n /= np.maximum(ar, 1e-12)[:, None]; return Q, lerp(Q, F, T, c['B']).astype('f8'), (-n if mir else n)[T], ar, R
        S0 = {id(g): scene(g, False) for g in gs}; rais = {k: rays(q[0], F) for k, q in S0.items()}; ar = S0[id(gs[0])][3]
        U = c['uv'][F] * c['size']; au = np.abs((U[:, 1, 0] - U[:, 0, 0]) * (U[:, 2, 1] - U[:, 0, 1]) - (U[:, 2, 0] - U[:, 0, 0]) * (U[:, 1, 1] - U[:, 0, 1])); pas = np.sqrt(ar / np.maximum(au, 1e-9))[T]; niv = np.clip(np.round(np.log2(np.maximum(pas * V.v[0][3] * V.k, .5))), 0, 2).astype(int); lib = np.asarray(libre(c['X'], c['os'], m)).astype(int) if libre else np.zeros(len(T), int)
        Nr = c['N']; Na = Nr.copy(); tet = c['os'] == 'head'; j = tet      # la vue se choisit sur le volume adouci de la tete, pas sur chaque facette
        if hasattr(C, 'adoucit'): Na[j] = C.adoucit(c['X'][j], Nr[j], c['os'][j], m[j])
        mur = np.zeros(len(T)); j = j & (m == 'cheveux'); mur[j] = (1 - lisse(.30, .62, (Nr[j] * Na[j]).sum(1))) * (1 - lisse(.945, .955, c['X'][j][:, 1])) * mats.get('cheveux', {}).get('mur', 1.)      # tranches et dessous d'une chevelure taillee : dans l'ombre
        mf, of = np.full(len(F), '', dtype=object), np.full(len(F), '', dtype=object); mf[T] = m; of[T] = c['os']; Ch = [champ(i, S0[id(gs[i])][0], F, mf, of) if champ else None for i in range(len(V.v))]
        def passe(mir, part):
            G = np.zeros((len(T), 3)); S = np.zeros(len(T)); H = np.zeros(len(T)); Xr = c['X'] * (-1, 1, 1) if mir else c['X']; os_ = nb[sw[qui]] if mir else c['os']; Sm = {id(g): scene(g, True) for g in gs} if mir else S0; ht = noms.index('head')
            for i, v in enumerate(V.v):
                Q, X, N, _, R = Sm[id(gs[i])]; ray = rais[id(gs[i])]; N2 = N.copy(); N2[tet] = (Na[tet] * (-1, 1, 1) if mir else Na[tet]) @ R[ht].T; d = V.vers(v, X); f_ = (N2 * d).sum(1); k = np.nonzero((f_ > .12) & ((N * d).sum(1) > .03) & vise & (part > 0) & (filtre(i, Xr, os_, m) > 0 if filtre else True))[0]
                if not len(k): continue
                r = ray.run(np.float32(X[k] + N[k] * .0014 + d[k] * .001), np.float32(d[k]), dists=np.full(len(k), 3, 'f4'), query='DISTANCE'); k = k[r > 2.9]; Y = X[k].copy()
                for (vi, g), dx in decale.items():
                    if vi == i: j = np.isin(os_[k], g); q = dx(Xr[k][j]) if callable(dx) else dx; q = np.stack(np.broadcast_arrays(q[0], q[1], np.zeros(j.sum())), 1); Y[j] += q[:, :1] * V.droite(v) + q[:, 1:2] * A(0, 1, 0)
                q = np.zeros((len(k), 3)); ga = np.zeros(len(k)); a = np.zeros(len(k)); x, y = V.pix(v, Y)
                if Ch[i] is not None: e = Ch[i](x, y, os_[k], m[k]); x, y = x + e[:, 0], y + e[:, 1]
                xy = np.stack([y - .5, x - .5])
                for z in range(3):
                    j = niv[k] == z
                    if j.any(): q[j], a[j] = V.lis(x[j], y[j], z)
                for nm in np.unique(m[k]): j = m[k] == nm; ga[j] = map_coordinates(K[nm], xy[:, j], order=1, mode='constant')
                for nm in np.unique(m[k]):      # clair = (mini, maxi) : ni le noir d'une ouverture, ni le halo de la planche ne passent pour la matiere
                    if 'clair' in mats[nm]: j = m[k] == nm; l = q[j] @ [.2126, .7152, .0722]; lo, hi = mats[nm]['clair']; ga[j] *= lisse(lo - 14, lo, l) * (1 - lisse(hi, hi + 14, l))
                ga = np.where((lib[k] == 2) | ((lib[k] == 1) & (i == 0)), lisse(.3, .8, a), ga); ga = ga * (1 - mur[k]) * (filtre(i, Xr[k], os_[k], m[k]) if filtre else 1); u = ga * np.clip(f_[k], 0, 1) ** (force(os_[k], m[k]) if callable(force) else force) * priorite.get(i, 1.); S[k] += u; G[k] += u[:, None] * (np.array([(255, 60, 60), (60, 220, 60), (70, 110, 255), (255, 220, 40)][i % 4]) * (.6 if mir else 1.) if montre else q); H[k] = np.maximum(H[k], ga * lisse(.12, .42, f_[k]))
            a = lisse(.15, .75, H); ok = S > 1e-6; a[~ok] = 0; G[ok] /= S[ok][:, None] * 255; return G, a * part
        G, a = passe(False, np.ones(len(T)))
        if reflet: G2, b = passe(True, np.asarray(reflet(c['X'], c['os'], m), float) * (a < .95)); b = b * (1 - a); G = (G * a[:, None] + G2 * b[:, None]) / np.maximum(a + b, 1e-6)[:, None]; a = a + b
        if montre: print('  part vue par matiere', {str(nm): round(float(np.mean(a[m == nm] > .5)), 2) for nm in np.unique(m)}); return np.where(a[:, None] > .02, G * a[:, None] + .5 * (1 - a[:, None]), .5)
        if egalise: G = egalise(c['X'], G, a, c['os'], m)
        out = rgb.copy()
        for nm in np.unique(m[vise]):
            j = m == nm; q = j & (a > .9) & (lib == 0)
            if q.sum() > 800 and mats[nm].get('cale', 1): out[j] = ecran(lineaire(out[j]) * np.clip(lineaire(G[q]).mean(0) / np.maximum(lineaire(rgb[q]).mean(0), 1e-4), .45, 2.2))
            if 'pur' in mats[nm]: G[j] = lerp_(G[j], rampe(G[j] @ [.2126, .7152, .0722] * 255, mats[nm]['rampe']), mats[nm]['pur'])
            if 'eclat' in mats[nm]: L = np.maximum(G[j] @ [.2126, .7152, .0722], 1e-3); s = np.median(L[a[j] > .5]) * 1.3 if (a[j] > .5).any() else 1.; G[j] *= (np.where(L > s, s + (L - s) * mats[nm]['eclat'], L) / L)[:, None]      # reflets des aretes adoucis
            out[j] = out[j] * (1 - .62 * mur[j])[:, None]; out[j] = out[j] * (1 - a[j])[:, None] + G[j] * a[j][:, None]; out[j] = ecran(np.maximum(lineaire(out[j]), 0) ** mats[nm].get('gamma', 1.) * A(*np.broadcast_to(mats[nm].get('gain', 1.), 3)))      # gamma > 1 : contraste rendu a la peinture, que la lumiere du jeu eclaircit
        print(f'  projection : {np.mean(a > .5) * 100:.0f} % de la surface vient de la planche', flush=True); return np.clip(out, 0, 1)
    return f


# ---------------------------------------------------------------- relief tire d'une silhouette
def contour(M, box, pas, eps=.0016, centre=None):
    """Plus grand contour d'un masque, simplifie, en hauteurs de heros."""
    import cv2
    L, _ = cv2.findContours(M.astype('u1'), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); q = max(L, key=cv2.contourArea); q = cv2.approxPolyDP(q, eps / pas, True)[:, 0].astype(float) + .5; return np.c_[box[0] + q[:, 0] * pas, box[3] - q[:, 1] * pas]


def dedans(B, q):
    """Points q dans le contour B (regle pair-impair)."""
    n = np.zeros(len(q), int)
    for (ax, ay), (bx, by) in zip(B, np.roll(B, -1, 0)): n += ((ay > q[:, 1]) != (by > q[:, 1])) & (q[:, 0] < (bx - ax) * (q[:, 1] - ay) / ((by - ay) or 1e-12) + ax)
    return n % 2 == 1


def bords(M, box, x0=0., pas=.001, creux=.013, doux=.009, haut=9.):
    """Bords d'une silhouette de part et d'autre de x0 : rend, en fonctions de y, le corps lisse a gauche et a droite, puis ce que les pointes
    ajoutent de chaque cote. Au-dessus de haut, plus de pointes : le corps suit la silhouette."""
    from scipy.ndimage import gaussian_filter1d, minimum_filter1d
    X = box[0] + (np.arange(M.shape[1]) + .5) * pas - x0; Y = box[3] - (np.arange(M.shape[0]) + .5) * pas; q = np.nonzero(M.any(1))[0]; y = Y[q][::-1]; b = [gaussian_filter1d(np.array(v)[::-1], .0011 / pas) for v in ([-X[M[r]].min() for r in q], [X[M[r]].max() for r in q])]; k = int(creux * 2 / pas); m = lisse(haut - .012, haut + .008, y); c = [gaussian_filter1d(minimum_filter1d(v, k), doux / pas) * (1 - m) + gaussian_filter1d(v, .003 / pas) * m for v in b]
    return [lambda v, u=u: np.interp(v, y, u) for u in (*c, *(np.maximum(v - u, 0) * (1 - m) for v, u in zip(b, c)))]


def masse(Y, g, d, ar, av, zm=0., pav=lambda y: 2.1, par=lambda y: 2.1, n=44, relief=None, pics=None, seed=0):
    """Volume plein en tranches horizontales : demi-largeurs g(y) et d(y), profondeurs ar(y) et av(y) de part et d'autre du plan zm ; pav, par :
    2 rond, 1 en coin. pics : trois fonctions de y, longueur des pointes a gauche, a droite et derriere. relief(X, direction) : bosses."""
    a = (np.arange(n) + .5) * 2 * np.pi / n; s, c = np.sin(a), np.cos(a); R = []; gg = rng(seed); un = lambda x: np.abs(np.clip(x, 0, 1)) ** 11
    for y in Y:
        p = np.where(c > 0, pav(y), par(y)); r = (np.abs(s) ** p + np.abs(c) ** p) ** (-1 / p); x, z = s * r * np.where(s < 0, g(y), d(y)), c * r * np.where(c > 0, av(y), ar(y))
        if pics: v = .30 * np.sin(y * 171 + 1); x = x - un(-np.sin(a + v)) * pics[0](y) + un(np.sin(a - v)) * pics[1](y); z = z - un(-np.cos(a + v * .8)) * pics[2](y)
        R.append(np.c_[x, np.full(n, y) + gg.uniform(-.2, .2, n) * abs(Y[1] - Y[0]), zm + z])
    R = np.array(R); D = np.broadcast_to(np.stack([s, c * 0, c], 1), R.shape)
    if relief: R = R + D * relief(R.reshape(-1, 3), D.reshape(-1, 3)).reshape(len(Y), n, 1)
    return tube(R, seed=seed)


def profile(B, a=-.5, b=.5):
    """Contour (z, y) lu de profil, etire en travers."""
    return prisme(B, a, b, 'x')


# ---------------------------------------------------------------- volumes
def tube(R, bouts=(0, 0), ferme=False, seed=0, net=.75):
    """Volume tendu entre des anneaux de meme nombre de points ; bouts : bombement des fonds ; net : part de pans coupes vers le dehors."""
    R = np.asarray(R, float); m, k = R.shape[:2]; g = rng(seed); P = R.reshape(-1, 3); F = []; c = R.mean(1)
    for i in range(m if ferme else m - 1):
        q = (i + 1) % m; mid = (c[i] + c[q]) / 2
        for j in range(k):
            n = (j + 1) % k; a0, a1, b0, b1 = i * k + j, i * k + n, q * k + j, q * k + n; dehors = np.linalg.norm((P[a0] + P[b1]) / 2 - mid) > np.linalg.norm((P[a1] + P[b0]) / 2 - mid)
            F += [(a0, a1, b1), (a0, b1, b0)] if dehors == (g.random() < net) else [(a0, a1, b0), (a1, b1, b0)]
    if not ferme:
        P = np.concatenate([P, [c[0] + unit(c[0] - c[1]) * bouts[0], c[-1] + unit(c[-1] - c[-2]) * bouts[1]]]); e = m * k
        for j in range(k): n = (j + 1) % k; F += [(n, j, e), ((m - 1) * k + j, (m - 1) * k + n, e + 1)]
    return maille(P, F)


def tranches(L, n=12, p=2.3, jit=.03, seed=0, axe='y', tour=.5):
    """Anneaux d'un vetement : (place, centre a, centre b, demi a, demi b), p : carrure (une seule, ou une par anneau). axe y : a = x, b = z ; axe x (bras) : a = y, b = z."""
    g = rng(seed + 3); q = (np.arange(n) + tour + g.uniform(-.17, .17, n)) * 2 * np.pi / n; c, s = np.cos(q), np.sin(q); L = A(*L); R = []; p = np.broadcast_to(p, len(L))
    for i, (h, a, b, ra, rb) in enumerate(L):
        r = (np.abs(c) ** p[i] + np.abs(s) ** p[i]) ** (-1 / p[i]) * (1 + g.uniform(-jit, jit, n)); w = np.full(n, h) + (g.uniform(-.13, .13, n) * abs(L[i + 1, 0] - L[i - 1, 0]) / 2 if 0 < i < len(L) - 1 else 0); u, v = a + c * r * ra, b + s * r * rb; R.append(np.c_[u, w, v] if axe == 'y' else np.c_[w, u, v])
    return np.array(R)


def vetement(L, n=12, p=2.3, jit=.03, seed=0, axe='y', bouts=(0, 0), tour=.5): return tube(tranches(L, n, p, jit, seed, axe, tour), bouts, seed=seed)


def creuse(L, e, debord=(.02, .02), **k):
    """Le meme vetement, evide : paroi d'epaisseur e, ouverte aux bouts ou debord n'est pas nul."""
    M = [[h, a, b, ra - e, rb - e] for h, a, b, ra, rb in L]; s = np.sign(M[-1][0] - M[0][0]); M[0][0] -= s * debord[0] if debord[0] else -s * e; M[-1][0] += s * debord[1] if debord[1] else -s * e; return vetement(L, **k) - vetement(M, **k)


def prisme(P, a, b, axe='z'):
    """Contour convexe ou non (k x 2) etire de a a b. axe z : (x, y) ; axe x : (z, y) ; axe y : (x, z)."""
    P = A(*P) * dict(z=(1, 1), x=(-1, 1), y=(1, -1))[axe]; P = P if np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1]) > 0 else P[::-1]; M = m3.CrossSection([P]).extrude(b - a).translate((0, 0, a))
    return M if axe == 'z' else M.transform(A((0, 0, 1, 0), (0, 1, 0, 0), (-1, 0, 0, 0)) if axe == 'x' else A((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0)))


def vers(n, haut=(0, 1, 0)):
    """Rotation qui tourne +z vers n en gardant +y au plus pres de haut."""
    z = unit(A(*n)); x = np.cross(A(*haut), z); x = unit(x) if np.linalg.norm(x) > 1e-6 else A(1, 0, 0); return np.stack([x, np.cross(z, x), z], 1)


def cadre(c, R, w, h, e, t, barre=False):
    """Boucle : cadre w x h (demi-tailles), epaisseur e, largeur de trait t."""
    M = bloc((0, 0, 0), (w, h, e), .0012) - bloc((0, 0, 0), (w - t, h - t, e * 2), .0008)
    if barre: M = M + bloc((0, 0, e * .3), (t * .45, h * .96, e * .5), .0004)
    return M.transform(np.c_[R, A(*c)])


class Surface:
    """Peau d'un volume : point le plus proche et normale adoucie, ou lancer depuis une vue."""
    def __init__(s, *M, n=60000):
        M = (m3.Manifold.batch_boolean(list(M), m3.OpType.Add) if len(M) > 1 else M[0]).to_mesh(); s.P, s.F = np.asarray(M.vert_properties)[:, :3].astype(float), np.asarray(M.tri_verts).astype(int); g = rng(1); c = np.cross(s.P[s.F[:, 1]] - s.P[s.F[:, 0]], s.P[s.F[:, 2]] - s.P[s.F[:, 0]]); a = np.linalg.norm(c, axis=1); t = g.choice(len(a), n, p=a / a.sum()); u = g.dirichlet((1, 1, 1), n)
        s.X = (s.P[s.F[t]] * u[..., None]).sum(1); s.N = c[t] / a[t][:, None]; s.t = cKDTree(s.X); s.R = rays(s.P, s.F)

    def pres(s, p, leve=0., k=60):
        _, i = s.t.query(p, k=k); n = s.N[i].mean(1); n /= np.linalg.norm(n, axis=1)[:, None]; return s.X[i[:, 0]] + n * leve, n

    def vue(s, uv, sens):
        """Points de la surface vus selon 'z+', 'z-', 'x+' ou 'y+' ; uv : (x, y), (x, y), (z, y) ou (x, z)."""
        i, sg = 'xyz'.index(sens[0]), 1 if sens[1] == '+' else -1; o = [k for k in ((2, 1) if i == 0 else (0, 2) if i == 1 else (0, 1))]; X = np.zeros((len(uv), 3)); X[:, o] = uv; X[:, i] = 2 * sg; d = np.zeros((len(uv), 3)); d[:, i] = -sg; r = s.R.run(np.float32(X), np.float32(d), dists=np.full(len(X), 4, 'f4'), query='DISTANCE')
        ok = r < 3.9; X[:, i] -= sg * r; X[~ok, i] = griddata(uv[ok], X[ok, i], uv[~ok], 'nearest') if (~ok).any() else 0; return X


def plaque(S, sens, poly, e=.004, leve=0., pas=.024, seed=0):
    """Piece decoupee (contour dans la vue) posee sur la surface S : revers, poche, galon..."""
    P = A(*poly); B = []; g = rng(seed)
    for a, b in zip(P, np.roll(P, -1, 0)): k = max(1, int(np.linalg.norm(b - a) / pas)); B += [a + (b - a) * j / k for j in range(k)]
    B = np.array(B); lo, hi = B.min(0), B.max(0); G = np.stack(np.meshgrid(*[np.arange(l + pas * .5, h, pas) for l, h in zip(lo, hi)]), -1).reshape(-1, 2); G = G + g.uniform(-.25, .25, G.shape) * pas; d = np.min([np.linalg.norm(G - q, axis=1) for q in B], 0) if len(G) else []; UV = np.concatenate([B, G[d > pas * .55]]) if len(G) else B
    i, sg = 'xyz'.index(sens[0]), 1 if sens[1] == '+' else -1; n = np.zeros(3); n[i] = sg
    return nappe(lambda uv: S.vue(uv, sens) + n * (leve + e / 2), UV, np.arange(len(B)), e)


def ruban(Q, w, e, S=None, N=None, leve=0., pas=.018, ferme=False, seed=0):
    """Sangle : bande de largeur w le long de Q, plaquee sur S (ou de normales N)."""
    Q = A(*Q); Q = np.concatenate([Q, Q[:1]]) if ferme else Q; t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]; m = max(3, int(t[-1] / pas)) + 1; u = np.linspace(0, t[-1], m); X = PchipInterpolator(t, Q)(u)
    if S: X, n = S.pres(X, leve + e / 2)
    else: n = PchipInterpolator(t, A(*N) if not ferme else np.concatenate([A(*N), A(*N)[:1]]))(u)
    if ferme: X, n = X[:-1], n[:-1]
    T = np.roll(X, -1, 0) - np.roll(X, 1, 0) if ferme else np.gradient(X, axis=0); b = np.cross(n, T); b /= np.linalg.norm(b, axis=1)[:, None]; n = np.cross(T, b); n /= np.linalg.norm(n, axis=1)[:, None]; b, n = b * w / 2, n * e / 2
    return tube(np.stack([X - b - n, X + b - n, X + b * .9 + n, X - b * .9 + n], 1), ferme=ferme, seed=seed)


def toile(G, e, ferme=False, seed=0, rangs=None, cols=None):
    """Etoffe mince tendue sur une grille de points G (colonnes x rangs x 3) ; ferme : la derniere colonne rejoint la premiere. rangs, cols : n'en batir
    qu'une part (debut, fin) ; deux parts voisines se touchent sans fente, leurs normales sont celles de l'etoffe entiere."""
    G = np.asarray(G, float); m, k = G.shape[:2]; g = rng(seed); du = np.roll(G, -1, 0) - np.roll(G, 1, 0) if ferme else np.gradient(G, axis=0); N = np.cross(du, np.gradient(G, axis=1)); N /= np.maximum(np.linalg.norm(N, axis=2), 1e-12)[..., None]
    if rangs: G, N = G[:, rangs[0]:rangs[1]], N[:, rangs[0]:rangs[1]]
    if cols: G, N, ferme = G[cols[0]:cols[1]], N[cols[0]:cols[1]], False
    m, k = G.shape[:2]; h = m * k; P = np.concatenate([(G + N * e / 2).reshape(-1, 3), (G - N * e / 2).reshape(-1, 3)]); ix = lambda i, j: (i % m) * k + j; F = []; mur = lambda a, b: [(b, a, a + h), (b, a + h, b + h)]
    for i in range(m if ferme else m - 1):
        for j in range(k - 1): a, b, c, d = ix(i, j), ix(i + 1, j), ix(i + 1, j + 1), ix(i, j + 1); q = [(a, b, c), (a, c, d)] if g.random() < .5 else [(a, b, d), (b, c, d)]; F += q + [(z + h, y + h, x + h) for x, y, z in q]
        F += mur(ix(i, 0), ix(i + 1, 0)) + mur(ix(i + 1, k - 1), ix(i, k - 1))
    if not ferme:
        for j in range(k - 1): F += mur(ix(0, j + 1), ix(0, j)) + mur(ix(m - 1, j), ix(m - 1, j + 1))
    return maille(P, F)


def galon(X, N, w, e, leve=0.):
    """Bordure plate le long d'un ourlet X (normales N) ; w : largeur vers la gauche du trajet, negative vers la droite ; une valeur ou une par point."""
    w = np.broadcast_to(np.asarray(w, float), len(X))[:, None]; X, N = np.asarray(X, float), np.asarray(N, float); T = np.gradient(X, axis=0); b = np.cross(N, T); b /= np.maximum(np.linalg.norm(b, axis=1), 1e-12)[:, None]; n = N / np.linalg.norm(N, axis=1)[:, None]; X = X + n * leve; R = np.stack([X - n * e / 2, X + n * e / 2, X + b * w + n * e / 2, X + b * w - n * e / 2], 1); return tube(R if w[0, 0] < 0 else R[:, ::-1])


def gonfle(M, k=.02, creux=-.3):
    """Etoffe rembourree : chaque facette coupee en quatre, milieux d'aretes pousses dehors (k x longueur) ; dans un pli, tires dedans."""
    m = M.to_mesh(); P, F = np.asarray(m.vert_properties)[:, :3].astype(float), np.asarray(m.tri_verts).astype(int); _, i, r = np.unique(np.round(P, 6), axis=0, return_index=True, return_inverse=True); P, F = P[i], r.ravel()[F]; n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); u = n / np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]
    E = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1); U, v = np.unique(E, axis=0, return_inverse=True); v = v.ravel(); f = np.tile(np.arange(len(F)), 3); N = np.zeros((len(U), 3)); np.add.at(N, v, u[f]); N /= np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None]; c = P[F].mean(1); X = (P[U[:, 0]] + P[U[:, 1]]) / 2; h = np.zeros(len(U)); np.add.at(h, v, ((c[f] - X[v]) * N[v]).sum(1)); L = np.linalg.norm(P[U[:, 1]] - P[U[:, 0]], axis=1)
    X = X + N * (L * k * np.where(h > .04 * L, creux, 1.))[:, None]; a, b, q = (v[j * len(F):(j + 1) * len(F)] + len(P) for j in range(3)); A0, B0, C0 = F.T; return maille(np.concatenate([P, X]), np.concatenate([np.stack(z, 1) for z in ((A0, a, q), (a, B0, b), (q, b, C0), (a, b, q))]))


def octa(c, a, b, e, R=np.eye(3)): return place(coque([(a, 0, 0), (-a, 0, 0), (0, b, 0), (0, -b, 0), (0, 0, e), (0, 0, -e)]), R, c)


def meche(Q, w, e, centre=(0, .88, 0), prof=(.55, 1., .98, .70), m=5, seed=0, dos=.45):
    """Meche : lame en losange qui finit en pointe. Q : trajet ; le dehors s'eloigne de centre."""
    Q = A(*Q); t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]; g = rng(seed + 31); X = PchipInterpolator(t, Q)(np.linspace(0, t[-1], m)); T = np.gradient(X, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; N = X - A(*centre); N -= (N * T).sum(1)[:, None] * T; N /= np.linalg.norm(N, axis=1)[:, None]; B = np.cross(T, N); r = g.uniform(-.3, .3)
    pr = np.interp(np.linspace(0, 1, m - 1), np.linspace(0, 1, len(prof)), prof)[:, None]; b, n = B[:-1] * pr * w / 2, N[:-1] * pr * e; R = np.stack([X[:-1] - b, X[:-1] - n * dos, X[:-1] + b, X[:-1] + n + b * r], 1); P = np.concatenate([R.reshape(-1, 3), [X[-1]]]); F = []; k = 4
    for i in range(m - 2):
        for j in range(k): q = (j + 1) % k; a0, a1, b0, b1 = i * k + j, i * k + q, i * k + k + j, i * k + k + q; F += [(a0, a1, b1), (a0, b1, b0)] if (i + j) % 2 else [(a0, a1, b0), (a1, b1, b0)]
    l = (m - 2) * k; F += [(l + j, l + (j + 1) % k, len(P) - 1) for j in range(k)] + [(2, 1, 0), (3, 2, 0)]; return maille(P, F)


def main_(h, s=1., pli=(16, 24, 18), ecart=4., seed=0, gros=1., pouce=1.):
    """Main gauche au repos, paume vers le bas, doigts vers +x ; h : poignet. pli : flexion des trois phalanges."""
    h = A(*h); T = lambda *p: h + s * A(*p); o = [coque(T(*[(x, y * gros, z) for x, y, z in ((-.004, .0085, -.0105), (-.004, .0085, .0105), (-.004, -.0085, -.0100), (-.004, -.0085, .0100), (.014, .0098, .0165), (.014, -.0088, .0160), (.014, .0085, -.0155), (.014, -.0085, -.0150), (.0355, .0068, .0165), (.0355, -.0062, .0165), (.0335, .0066, -.0160), (.0335, -.0058, -.0160), (.037, .0078, .002))]))]
    for i, (z, l) in enumerate(((.0128, .0300), (.0043, .0335), (-.0043, .0312), (-.0126, .0245))):
        a, an, v = T(.0325, 0, z), 0, rad(ecart * (1.5 - i)); Q = [a]
        for f, p in zip((.44, .32, .24), pli): an += rad(p); a = a + s * l * f * A(np.cos(an) * np.cos(v), -np.sin(an), np.cos(an) * np.sin(v)); Q.append(a)
        o.append(fut(Q, [s * gros * k for k in (.0056, .0055, .0051, .0040)], 6, ref=(0, 1, 0), jit=.03, seed=seed + i, dome=.45))
    P = T((.006, -.002, .0090), (.017, -.005, .0225), (.028, -.009, .0290), (.037, -.013, .0310)); o.append(fut(P, [s * gros * pouce * k for k in (.0074, .0066, .0058, .0044)], 6, ref=(0, 1, 0), jit=.03, seed=seed + 9, dome=.45)); return o


def tourne(M, deg, axe='y', o=(0, 0, 0)): R = Ro.from_euler(axe, deg, degrees=True).as_matrix(); o = A(*o); return M.transform(np.c_[R, o - R @ o])


def place(M, R, c): return M.transform(np.c_[R, A(*c)])


def poche(S, p, w, h, e, rabat=.30, k=200):
    """Poche plaquee et son rabat (demi-tailles w, h), tournes vers le dehors au point p de la surface."""
    q, n = S.pres(A(p), 0, k); R = vers(n[0]); o = [bloc((0, 0, e * .2), (w, h, e), .002)]
    if rabat: o.append(bloc((0, h * (1 - rabat), e * .2 + .0015), (w * 1.07, h * rabat * 1.08, e + .0022), .002))
    return [place(m, R, q[0]) for m in o]


CONTOUR = A((-.036, -.066), (.030, -.066), (.046, -.050), (.050, -.010), (.060, .045), (.057, .095), (.036, .132), (-.006, .140), (-.040, .122), (-.054, .080), (-.052, .030), (-.046, -.020), (-.046, -.052))


# ---------------------------------------------------------------- poids
def fondu(P, j, Jt, Wt, ix, chaine, val):
    """Suite d'os [(nom, seuil, largeur)] : chaque os prend le relais du precedent quand val depasse son seuil."""
    if not j.any(): return
    v = val[j]; r = np.ones(j.sum()); K = np.zeros((j.sum(), len(chaine)))
    for q in range(len(chaine)): nx = lisse(chaine[q + 1][1] - chaine[q + 1][2], chaine[q + 1][1] + chaine[q + 1][2], v) if q + 1 < len(chaine) else 0; K[:, q] = r * (1 - nx); r = r * nx
    top = np.argsort(-K, 1)[:, :4]; W = np.take_along_axis(K, top, 1); n = np.array([ix(c[0]) for c in chaine]); m = top.shape[1]; Jt[j] = 0; Wt[j] = 0; Jj, Wj = np.zeros((j.sum(), 4), 'u1'), np.zeros((j.sum(), 4), 'f4'); Jj[:, :m] = n[top]; Wj[:, :m] = W / W.sum(1)[:, None]; Jt[j], Wt[j] = Jj, Wj


def corps(J, P, b, Jt, Wt, ix, raide=None, d={}):
    """Corps habille : les pieces du tronc, des bras et des jambes suivent la chaine de leurs os (raide : exceptees)."""
    d = dict(dict(taille=.030, epaule=.026, coude=.022, hanche=.036, genou=.028, orteil=.014), **d); libre = np.ones(len(P), bool) if raide is None else ~raide; y = lambda n: J[n][1][1]; x = lambda n: abs(J[n][1][0])
    fondu(P, libre & np.isin(b, ('hips', 'spine', 'chest')), Jt, Wt, ix, [('hips', 0, 1), ('spine', y('spine'), d['taille']), ('chest', y('chest'), d['taille'])], P[:, 1])
    for s, g in (('L', 1), ('R', -1)):
        fondu(P, libre & np.isin(b, ('upperArm' + s, 'foreArm' + s)), Jt, Wt, ix, [('shoulder' + s, 0, 1), ('upperArm' + s, x('upperArmL'), d['epaule']), ('foreArm' + s, x('foreArmL'), d['coude'])], P[:, 0] * g)
        fondu(P, libre & np.isin(b, ('thigh' + s, 'shin' + s)), Jt, Wt, ix, [('hips', 0, 1), ('thigh' + s, -y('thighL'), d['hanche']), ('shin' + s, -y('shinL'), d['genou'])], -P[:, 1])
        fondu(P, libre & (b == 'foot' + s), Jt, Wt, ix, [('foot' + s, 0, 1), ('toe' + s, J['toeL'][1][2], d['orteil'])], P[:, 2])


def pans(P, j, Jt, Wt, ix, haut, angles, centre=(0, 0), tenu='hips'):
    """Bas d'un vetement : du bassin (au-dessus de haut[0]) vers les os des pans, repartis par angle (0 devant, 90 sa gauche)."""
    if not j.any(): return
    p = P[j]; k = lisse(haut[0] + haut[1], haut[0] - haut[1], p[:, 1]); a = np.degrees(np.arctan2(p[:, 0] - centre[0], p[:, 2] - centre[1])); an = np.array([q[1] for q in angles], float); n = np.array([ix(q[0]) for q in angles]); i = np.clip(np.searchsorted(an, a) - 1, 0, len(an) - 2); t = lisse(.15, .85, (a - an[i]) / (an[i + 1] - an[i]))
    J0, W0 = Jt[j].copy(), Wt[j].copy(); o = np.argsort(-W0, 1)[:, :2]; Jh, Wh = np.take_along_axis(J0, o, 1), np.take_along_axis(W0, o, 1); Wh = Wh / np.maximum(Wh.sum(1), 1e-6)[:, None]; Jt[j] = np.c_[Jh, n[i], n[i + 1]]; Wt[j] = np.c_[Wh * (1 - k)[:, None], k * (1 - t), k * t]


# ---------------------------------------------------------------- visage
def visage(c, d, id, mat='peau', os_='head'):
    """Pose le dessin de visages.mjs (vu de face) sur la peau de la tete ; meme lecture que peinture.py."""
    d = Path(d); J = json.loads((d / f'{id}-visage.json').read_text()); x0, y0, x1, y1 = np.array(J['box']) / 1000; X, N = c['X'], c['N']; j = np.nonzero((c['mat'] == mat) & (c['os'] == os_) & (N[:, 2] > .05) & (X[:, 0] > x0) & (X[:, 0] < x1) & (X[:, 1] > y0) & (X[:, 1] < y1) & (X[:, 2] > 0))[0]; out = []
    for nm in ('visage', 'regard'):
        I = np.asarray(Image.open(d / f'{id}-{nm}.png').convert('RGBA'), 'f4') / 255; I[..., :3] *= I[..., 3:]; h, w = I.shape[:2]; q = np.stack([(y1 - X[j, 1]) / (y1 - y0) * h - .5, (X[j, 0] - x0) / (x1 - x0) * w - .5]); s = max(1, int(h * .00035 / (y1 - y0))); I = np.asarray(Image.fromarray((I * 255).astype('u1'), 'RGBa').resize((w // s, h // s), Image.BOX), 'f4') / 255; q = (q + .5) / s - .5
        out.append(np.stack([map_coordinates(I[..., k], q, order=1, mode='nearest') for k in range(4)], 1))
    c['art'] = (j, *out)
