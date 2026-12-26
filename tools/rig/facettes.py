"""Taille a facettes : cailloux, futs, blocs et nappes, assembles par os puis peints facette par facette avec les
teintes relevees sur la planche. Sert aux champions modeles a la main (ark.py). Unites : hauteur 1, regard +z,
main gauche +x, pose en T ; toutes les rotations de repos sont nulles, comme dans anim3d.js."""
import hashlib, json, time
from pathlib import Path
import numpy as np, manifold3d as m3, xatlas
from PIL import Image
from numba import njit, prange
from scipy.ndimage import convolve1d
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import Delaunay, cKDTree
from scipy.spatial.transform import Rotation as Ro
from surface import raster, lerp, noise
from repeindre import rays, spread

A = lambda *a: np.array(a, float)
unit = lambda v: v / max(np.linalg.norm(v), 1e-12)
rng = np.random.default_rng
lisse = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


# ---------------------------------------------------------------- formes
def coque(P): return m3.Manifold.hull_points(np.asarray(P, 'f4'))


def maille(P, F):
    F = np.asarray(F, 'u4'); m = m3.Manifold(m3.Mesh(np.asarray(P, 'f4'), F))
    if m.volume() < 0: m = m3.Manifold(m3.Mesh(np.asarray(P, 'f4'), np.ascontiguousarray(F[:, ::-1])))
    assert m.status() == m3.Error.NoError, m.status(); return m


def caillou(c, r, n=36, p=2.15, seed=0, rot=None, jit=.05, avec=()):
    """Pierre taillee : enveloppe de n points semes sur un ellipsoide (p > 2 : plus carre), et des points « avec »."""
    g = rng(seed + 11); i = np.arange(n) + .5; y = 1 - 2 * i / n; a = i * 2.399963 + g.uniform(0, 6.28); s = np.sqrt(1 - y * y); D = np.c_[s * np.cos(a), y, s * np.sin(a)] + g.normal(size=(n, 3)) * .32 / np.sqrt(n)
    D /= np.linalg.norm(D, axis=1)[:, None]; X = D * ((np.abs(D) ** p).sum(1) ** (-1 / p) * (1 + g.uniform(-jit, jit * .5, n)))[:, None] * np.broadcast_to(r, 3)
    return coque(np.concatenate([(X if rot is None else X @ rot.T) + c, np.reshape(avec, (-1, 3))]))


def fut(path, rad, k=7, ref=(0, 0, 1), carre=None, jit=.06, seed=0, dome=.25):
    """Os long : anneaux le long d'un chemin. rad : demi-tailles (selon ref, en travers). carre : pans coupes."""
    Q = np.asarray(path, float); m = len(Q); r = np.array([np.broadcast_to(x, 2) for x in (rad if np.ndim(rad) else [rad] * m)] if not isinstance(rad, (list, tuple)) else [np.broadcast_to(x, 2) for x in rad], float); g = rng(seed + 5); t = np.gradient(Q, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]
    a, R = np.array(ref, float), []; k = 8 if carre else k; pan = np.arange(k) + g.uniform(-.24, .24, k)      # aretes filantes, d'ecart inegal
    for i in range(m):
        a = unit(a - (a @ t[i]) * t[i]); v = np.cross(t[i], a); hx, hy = r[i]
        if carre: c = carre * min(hx, hy); xy = np.array([(hx, -hy + c), (hx, hy - c), (hx - c, hy), (-hx + c, hy), (-hx, hy - c), (-hx, -hy + c), (-hx + c, -hy), (hx - c, -hy)]) * (1 + g.uniform(-jit, jit, (8, 1)) * .6)
        else: q = (pan + g.uniform(-.11, .11, k)) * 2 * np.pi / k; s = 1 + g.uniform(-jit, jit, k); xy = np.c_[np.cos(q) * hx * s, np.sin(q) * hy * s]
        R.append(Q[i] + xy[:, :1] * a + xy[:, 1:] * v)
    P = np.concatenate(R + [[Q[0] - t[0] * dome * r[0].min()], [Q[-1] + t[-1] * dome * r[-1].min()]]); F = []; e = len(P) - 2
    for j in range(k):
        n = (j + 1) % k; F += [(n, j, e), ((m - 1) * k + j, (m - 1) * k + n, e + 1)]
        for i in range(m - 1):
            a0, a1, b0, b1 = i * k + j, i * k + n, i * k + k + j, i * k + k + n; F += [(a0, a1, b1), (a0, b1, b0)] if g.random() < .5 else [(a0, a1, b0), (a1, b1, b0)]
    return maille(P, F)


def bloc(c, h, ch=.0025, bout=(1, 1), rot=None):
    """Pave aux aretes coupees ; bout : reduction de la face +z."""
    P = []
    for x in (-1, 1):
        for y in (-1, 1):
            for z in (-1, 1): q = A(x * h[0] * (bout[0] if z > 0 else 1), y * h[1] * (bout[1] if z > 0 else 1), z * h[2]); P += [q - ch * A(x, y, 0), q - ch * A(x, 0, z), q - ch * A(0, y, z)]
    return coque((np.array(P) if rot is None else np.array(P) @ rot.T) + c)


def phalange(a, b, h, w, up=(0, 1, 0), seed=0):
    """Osselet : bloc evase aux deux bouts, de a vers b ; h selon up, w en travers."""
    a, b = np.asarray(a, float), np.asarray(b, float); s = A(0, .13, .5, .87, 1); k = A(.72, 1, .80, 1, .72); return fut(a + (b - a) * s[:, None], np.c_[h * k, w * k], ref=up, carre=.5, jit=.05, seed=seed, dome=.1)


def nappe(S, uv, bord, e, seed=0, sens=None, pointes=()):
    """Etoffe a deux faces : S(u, v) -> points ; uv : points du patron, bord : contour ferme (indices) ; pointes : triangles ajoutes sous le contour,
    dont les sommets propres sont les derniers de uv."""
    T = Delaunay(uv[:len(uv) - len(np.setdiff1d(np.ravel(pointes), bord))]).simplices; c = uv[T].mean(1); a, b = uv[bord], uv[np.roll(bord, -1)]; n = np.zeros(len(c), int)
    for (ax, ay), (bx, by) in zip(a, b): w = (ay > c[:, 1]) != (by > c[:, 1]); n += w & (c[:, 0] < (bx - ax) * (c[:, 1] - ay) / ((by - ay) or 1e-12) + ax)
    T = np.concatenate([T[n % 2 == 1], np.reshape(pointes, (-1, 3)).astype(T.dtype)]); ar = np.cross(*(np.c_[uv[T[:, i]] - uv[T[:, 0]], np.zeros(len(T))] for i in (1, 2)))[:, 2]; T = T[np.abs(ar) > 1e-9]; T[ar[np.abs(ar) > 1e-9] < 0] = T[ar[np.abs(ar) > 1e-9] < 0][:, ::-1]
    X = S(uv); N = np.zeros_like(X); f = np.cross(X[T[:, 1]] - X[T[:, 0]], X[T[:, 2]] - X[T[:, 0]]); [np.add.at(N, T[:, i], f) for i in range(3)]; N /= np.maximum(np.linalg.norm(N, axis=1), 1e-12)[:, None]
    if sens is not None: N[:] = sens
    k = len(X); E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); s = set(map(tuple, E)); L = np.array([x for x in map(tuple, E) if x[::-1] not in s]); R = np.concatenate([np.c_[L[:, 1], L[:, 0], L[:, 0] + k], np.c_[L[:, 1], L[:, 0] + k, L[:, 1] + k]])
    return maille(np.concatenate([X + N * e / 2, X - N * e / 2]), np.concatenate([T, T[:, ::-1] + k, R]))


# ---------------------------------------------------------------- squelette
def pose(J, st):
    """Place et orientation de chaque os pour une pose du jeu (degres, ordre XYZ, y et z inverses a droite). glisse : decalages d'os, {os: (x, y, z)}."""
    W = {}; full = {}; gl = st.get('glisse', {})
    for k, v in st.items():
        for s in ('L', 'R'):
            for c, l in (('sh', 'shoulder'), ('ua', 'upperArm'), ('fa', 'foreArm'), ('ha', 'hand'), ('th', 'thigh'), ('sk', 'shin')):
                if k == c + s or (k == c and l + s not in full): full[l + s] = v
        if k in J: full[k] = v
    for b, (p, x) in J.items():
        r = np.array(full.get(b, (0, 0, 0)), float); m = -1 if b[-1] == 'R' and p else 1; R = Ro.from_euler('XYZ', r * [1, m, m], degrees=True).as_matrix()
        W[b] = (R, A(*x)) if p is None else (W[p][0] @ R, W[p][1] + W[p][0] @ (A(*x) - A(*J[p][1]) + A(*gl.get(b, (0, 0, 0)))))
    return W


# ---------------------------------------------------------------- peinture
@njit(parallel=True, cache=True, fastmath=True)
def _aretes(X, T, grp, st, sa, sb, sf, out):
    """Distance de chaque point aux aretes de sa facette : saillantes (sf > 0) et rentrantes (sf < 0), et leur force."""
    for i in prange(len(X)):
        g = grp[T[i]]; b0 = 1e9; b1 = 1e9; f0 = 0.; f1 = 0.
        for j in range(st[g], st[g + 1]):
            dx, dy, dz = sb[j, 0] - sa[j, 0], sb[j, 1] - sa[j, 1], sb[j, 2] - sa[j, 2]; x, y, z = X[i, 0] - sa[j, 0], X[i, 1] - sa[j, 1], X[i, 2] - sa[j, 2]; t = min(max((x * dx + y * dy + z * dz) / max(dx * dx + dy * dy + dz * dz, 1e-14), 0.), 1.)
            d = ((x - t * dx) ** 2 + (y - t * dy) ** 2 + (z - t * dz) ** 2) ** .5
            if sf[j] > 0:
                if d < b0: b0 = d; f0 = sf[j]
            elif d < b1: b1 = d; f1 = -sf[j]
        out[i, 0] = b0; out[i, 1] = f0; out[i, 2] = b1; out[i, 3] = f1


def ombre(P, F, X, N, n=160, pres=.028, loin=.15, seed=2):
    """Occlusion proche et large. Une face noyee dans un autre volume (tranche d'un galon contre son etoffe) reste claire : elle ne se voit pas, mais son
    noir baverait dans la texture, le long de la couture."""
    R = rays(P, F); g = rng(seed); a = b = 0; nf = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); k = np.zeros(len(X), int); v = max(5, n // 8)
    for _ in range(v): d = g.normal(size=X.shape); d /= np.linalg.norm(d, axis=1)[:, None]; d = d + N; d /= np.linalg.norm(d, axis=1)[:, None]; h = R.run(np.float32(X + N * .0009), np.float32(d), dists=np.full(len(X), 3, 'f4'), query='INTERSECT'); k += (h >= 0) & ((nf[h] * d).sum(1) > 0)
    for _ in range(n):
        d = g.normal(size=X.shape); d /= np.linalg.norm(d, axis=1)[:, None]; d = d + N; d /= np.linalg.norm(d, axis=1)[:, None]; i = R.run(np.float32(X + N * .0009), np.float32(d), dists=np.full(len(X), loin, 'f4'), query='DISTANCE')
        a = a + np.clip(1 - i / pres, 0, 1); b = b + np.where(i < loin * .999, (1 - i / loin) ** 1.4, 0)
    vu = k < .7 * v; return a / n * vu, b / n * vu


def rampe(L, R): R = np.asarray(R, float); return np.stack([np.interp(L, R[:, 0], R[:, i + 1]) for i in range(3)], 1) / 255


class Atelier:
    def __init__(s, id, J, mats, garde): s.id, s.J, s.mats, s.garde, s.pieces, s.os, s.tours, s.rayons = id, J, mats, garde, {}, list(J), {}, 160      # tours : orientation de repos d'un accessoire ; rayons : finesse des ombres (a 40, un tissu clair se tache pres des coutures)

    def pose(s, os, mat, *ms, deux=False):
        for m in ms:
            s.pieces.setdefault((os, mat), []).append(m)
            if deux: s.pieces.setdefault((os[:-1] + 'R' if os[-1] == 'L' else os, mat), []).append(m.mirror((1, 0, 0)))

    def ecrit(s, d, size=2048, poids=None, retouche=None, ouvre=None, dens={}, isole=('upperArm', 'foreArm', 'hand')):
        d = Path(d); d.mkdir(exist_ok=True); t0 = time.time(); say = lambda *a: print(f'  {time.time() - t0:5.1f}s', *a, flush=True); P, F, B, M = [], [], [], []; n = 0; noms = list(s.mats)
        for (o, m), L in s.pieces.items():
            k = (m3.Manifold.batch_boolean(L, m3.OpType.Add) if len(L) > 1 else L[0]).simplify(1.5e-4).to_mesh(); p, f = np.asarray(k.vert_properties)[:, :3].astype('f8'), np.asarray(k.tri_verts).astype(int); P.append(p); F.append(f + n); n += len(p); B.append(np.full(len(f), s.os.index(o))); M.append(np.full(len(f), noms.index(m)))
        P, F, B, M = map(np.concatenate, (P, F, B, M)); P = np.round(P * 16384) / 16384; nf = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); ar = np.linalg.norm(nf, axis=1); ok = ar > 2e-9; F, B, M, nf, ar = F[ok], B[ok], M[ok], nf[ok] / ar[ok][:, None], ar[ok]
        # facettes : triangles voisins et coplanaires ; aretes de chaque facette, avec leur angle signe
        e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); t = np.tile(np.arange(len(F)), 3); q = np.sort(e, 1); o = np.lexsort(q.T); q, t, e = q[o], t[o], e[o]; same = (q[1:] == q[:-1]).all(1); a, b = t[:-1][same], t[1:][same]; ee = e[:-1][same]; cs = (nf[a] * nf[b]).sum(1)
        ang = np.degrees(np.arccos(np.clip(cs, -1, 1))); c = P[F].mean(1); creux = ((c[b] - c[a]) * nf[a]).sum(1) > 0; k = ang < 4; _, G = connected_components(coo_matrix((np.ones(k.sum()), (a[k], b[k])), shape=(len(F),) * 2)); ng = G.max() + 1
        gn = np.zeros((ng, 3)); np.add.at(gn, G, nf * ar[:, None]); gn /= np.linalg.norm(gn, axis=1)[:, None]; gc = np.zeros((ng, 3)); np.add.at(gc, G, c * ar[:, None]); ga = np.bincount(G, ar); gc /= ga[:, None]; gr = np.sqrt(ga / 2 / np.pi)
        w = G[a] != G[b]; sg = np.r_[G[a[w]], G[b[w]]]; sf = np.tile(np.where(creux[w], -1, 1) * np.maximum(lisse(5, 42, ang[w]), .02), 2); sa, sb = (np.tile(P[ee[w][:, i]], (2, 1)) for i in (0, 1)); o = np.argsort(sg, kind='stable'); st = np.searchsorted(sg[o], np.arange(ng + 1)); say(f'{len(F)} triangles, {ng} facettes')
        # depliage
        at = xatlas.Atlas(); parts = []; dn = np.array([dens.get((s.os[i], noms[j]), dens.get(s.os[i], dens.get(noms[j], 1.))) for i, j in zip(B, M)])
        for v in np.unique(dn): u, f = np.unique(F[dn == v], return_inverse=True); at.add_mesh((P[u] * v).astype('f4'), f.reshape(-1, 3).astype('u4')); parts.append((u, np.nonzero(dn == v)[0]))
        co = xatlas.ChartOptions(); co.max_cost = 4.; co.max_iterations = 2; co.normal_deviation_weight = 1.6; po = xatlas.PackOptions(); po.padding = 4; po.resolution = size; po.bilinear = True; po.create_image = False; at.generate(co, po); uv, src, fl, tr = [], [], [], []; n = 0
        for i, (u, tt) in enumerate(parts): vm, ix, x = at[i]; uv.append(x); src.append(u[vm]); fl.append(ix.astype(int) + n); n += len(vm); tr.append(tt)
        uv, src, fl, tr = map(np.concatenate, (uv, src, fl, tr)); key = np.c_[fl.ravel(), np.repeat(G[tr], 3), np.repeat(B[tr], 3)]; _, i, j = np.unique(key, axis=0, return_index=True, return_inverse=True); vi = fl.ravel()[i]; fo = j.reshape(-1, 3); uv, src, vn, vb, s.vm = uv[vi], src[vi], gn[np.repeat(G[tr], 3)[i]], np.repeat(B[tr], 3)[i], np.array(noms)[np.repeat(M[tr], 3)[i]]
        say(f'{len(uv)} sommets, {at.chart_count} pieces, rempli {at.utilization * 100:.0f} %')
        nv = len(uv); Jt = np.zeros((nv, 4), 'u1'); Wt = np.zeros((nv, 4), 'f4'); Jt[:, 0] = vb; Wt[:, 0] = 1      # poids : chaque os est d'une piece ; poids(points, os, ...) rend l'etoffe
        if poids: poids(P[src], np.array(s.os)[vb], Jt, Wt, s.os.index)
        # peinture
        T, Bc = raster(uv.astype('f8'), fo, size); Z = T >= 0; T, Bc = T[Z], Bc[Z]; X = lerp(P[src], fo, T, Bc).astype('f8'); Tf = T; T = tr[T]; g = G[T]; N = gn[g]; m = M[T]; os_ = B[T]; out = np.zeros((len(X), 4)); _aretes(X, T, G, st, sa[o], sb[o], sf[o], out)
        W = pose(s.J, s.garde); Rg = np.array([W[b][0] for b in s.os]); Ns = np.einsum('nij,nj->ni', Rg[os_], N); lum = .5 + .5 * Ns @ unit(A(-.42, .78, .55)); r = rng(4); ton = np.clip(r.normal(size=ng), -2, 2)[g]; dirn = r.normal(size=(ng, 3))[g]; pente = np.clip(((X - gc[g]) * dirn).sum(1) / np.maximum(gr[g], .002), -1.6, 1.6)
        Po = P.copy(); Xo, No = X, N
        if ouvre: jb = s.os.index(ouvre[0]); Rj = Ro.from_euler('x', ouvre[1], degrees=True).as_matrix(); piv = A(*s.J[ouvre[0]][1]); vj = np.unique(F[B == jb]); Po[vj] = (P[vj] - piv) @ Rj.T + piv; h = os_ == jb; Xo, No = X.copy(), N.copy(); Xo[h] = (X[h] - piv) @ Rj.T + piv; No[h] = N[h] @ Rj.T
        I = np.zeros(Z.shape, int) - 1; I[Z] = np.arange(len(X)); half = I[::2, ::2]; hz = half >= 0; q = half[hz]; pr, lo = np.zeros(len(q)), np.zeros(len(q)); ia = np.array([b.startswith(isole) for b in s.os]); porte = np.array([bool(s.mats[m].get('ombre', 1)) for m in noms])      # les bras bougent : ils ne salissent pas le corps, ni lui les bras ; matiere ombre=0 (monture) : n'assombrit rien
        cle = hashlib.md5(b''.join(np.ascontiguousarray(v).tobytes() for v in (Po, F, Xo[q], ia[B], porte[M])) + bytes([s.rayons % 256])).hexdigest(); fo_ = d / 'ombres.npz'; garde_ = np.load(fo_) if fo_.exists() else {}      # meme volume : les ombres deja calculees resservent
        if str(garde_.get('cle', '')) == cle: pr, lo = garde_['pr'], garde_['lo']
        else:
            for v in (True, False):
                w = ia[os_[q]] == v
                if w.any(): pr[w], lo[w] = ombre(Po, F[(ia[B] == v) & porte[M]], Xo[q[w]], No[q[w]], s.rayons)
            np.savez(fo_, cle=cle, pr=pr, lo=lo)
        H = np.zeros(half.shape + (2,), 'f4'); H[hz] = np.c_[pr, lo]; H = spread(H, hz); H = np.asarray([np.asarray(Image.fromarray(H[..., i]).resize((size, size), Image.BILINEAR)) for i in (0, 1)]); pr, lo = H[0][Z], H[1][Z]; say('ombres')
        n1, n2, n3 = (np.asarray(noise(X, fq, sd), 'f8') for fq, sd in ((13, 1), (58, 2), (420, 3))); n1, n2, n3 = ((v - np.median(v)) / max(np.percentile(np.abs(v - np.median(v)), 95), 1e-6) for v in (n1, n2, n3))
        gm = rng(9); pick = gm.integers(0, len(X), 900); tr_ = cKDTree(X); grain = np.zeros(len(X)); [np.maximum.at(grain, np.array(ix, int), v) for ix, v in ((tr_.query_ball_point(X[p], q), v) for p, q, v in zip(pick, gm.uniform(.0006, .0017, 900), gm.uniform(.3, 1, 900))) if ix]
        fis = np.zeros(len(X)); gf = rng(12)      # fissures : lignes brisees qui suivent la facette
        for i0 in gf.integers(0, len(X), 210):
            q_, d_ = X[i0].copy(), np.cross(N[i0], gf.normal(size=3)); n_ = N[i0]; v = gf.uniform(.35, 1)
            for _ in range(gf.integers(3, 7)):
                d_ = unit(d_ + gf.normal(size=3) * .55); d_ = unit(d_ - (d_ @ n_) * n_); l_ = gf.uniform(.003, .007); pts = q_ + d_ * np.arange(0, l_, .0004)[:, None]; ds, ii = tr_.query(pts, k=6, distance_upper_bound=.0009); ok_ = np.isfinite(ds); np.maximum.at(fis, ii[ok_], v * np.clip(1.25 - ds[ok_] / .0008, 0, 1)); q_ = pts[-1]
                if not ok_.any(): break
        L = np.zeros(len(X)); rgb = np.zeros((len(X), 3)); part = np.zeros(len(X)); rough = np.full(len(X), .8)
        for i, nm in enumerate(noms):
            j = m == i; q = s.mats[nm]
            if not j.any(): continue
            sail, creu = np.exp(-(out[j, 0] / q.get('fil', .00130)) ** 2) * out[j, 1], np.exp(-out[j, 2] / .0024) * out[j, 3]; dx = np.exp(-out[j, 0] / .0050) * out[j, 1]
            l = q['base'] + q.get('facette', 7) * ton[j] + q.get('pente', 5) * pente[j] + q.get('lumiere', 44) * (lum[j] - .56) + q.get('arete', 26) * sail + q.get('halo', 9) * dx + q.get('grain', 1.) * (5 * n1[j] + 4 * n2[j] + 2 * n3[j]) - q.get('points', 34) * grain[j] - q.get('fissures', 0) * fis[j]
            L[j] = l * (1 - q.get('creux', .30) * creu) * (1 - q.get('pres', .62) * np.clip(pr[j] * 1.5, 0, 1)) * (1 - q.get('loin', .55) * np.clip(lo[j] * 1.35, 0, 1)); eq = q.get('eq', 0); part[j] = eq[0] if isinstance(eq, tuple) else eq; rough[j] = q.get('rough', .8)
        c = dict(X=X, N=N, Ns=Ns, os=np.array(s.os)[os_], mat=np.array(noms)[m], L=L, rough=rough, pr=pr, lo=lo, n1=n1, n2=n2)
        if retouche: retouche(c)
        L = np.clip(c['L'], 0, 255)
        for i, nm in enumerate(noms): j = m == i; rgb[j] = rampe(L[j], s.mats[nm]['rampe'])
        if hasattr(s, 'projette'):      # la planche elle-meme, la ou une de ses vues voit la surface
            rgb = s.projette(dict(c, P=P[src], F=fo, T=Tf, B=Bc, J=Jt, W=Wt, uv=uv, size=size, facette=g), rgb); L = rgb @ [.2126, .7152, .0722] * 255
        tache = lisse(.35, 1.1, n1 * .7 + n2 * .5)[:, None] * (part < .05)[:, None] * (0 if hasattr(s, 'projette') else .5); rgb = np.clip(rgb * (1 - tache * A(-.01, .035, .13)), 0, 1); tone = np.interp(L, s.ton[0], s.ton[1]) if hasattr(s, 'ton') else L / 255
        for i, nm in enumerate(noms):      # eq = (part, ton bas, ton haut) : etendue du ton d'equipe, propre a la matiere
            q = s.mats[nm]; j = m == i
            if isinstance(q.get('eq'), tuple): tone[j] = np.interp(L[j], (q['base'] - q.get('ecart', 45), q['base'] + q.get('ecart', 45)), q['eq'][1:])
        if 'art' in c: j, V, Q = c['art']; a = V[:, 3:]; rgb[j] = rgb[j] * (1 - a) + V[:, :3]; a = a[:, 0]; part[j] = part[j] * (1 - a) + Q[:, 0]; c['rough'][j] = c['rough'][j] * (1 - a) + .3 * a - .3 * Q[:, 1]; tone[j] = tone[j] * (1 - a) + Q[:, 2]
        def fondre(a, q):
            """Bords de facettes sans dents : moyenne avec les texels voisins de la meme piece, la ou q vaut 1."""
            I = np.zeros((size, size, 4), 'f4'); I[Z, :3] = a; I[Z, 3] = 1; g = np.array([.25, .5, .25]); I = convolve1d(convolve1d(I, g, axis=0, mode='constant'), g, axis=1, mode='constant')[Z]; return np.where(q[:, None], I[:, :3] / np.maximum(I[:, 3:], 1e-4), a)
        if hasattr(s, 'adouci'): rgb = fondre(rgb, s.adouci(np.array(s.os)[os_], np.array(noms)[m]))
        def save(a, nm, r=None): I = np.zeros((size, size, a.shape[1]), 'f4'); I[Z] = a; im = Image.fromarray((np.clip(spread(I, Z), 0, 1) * 255 + .5).astype('u1')); (im if r is None else im.resize((r, r), Image.BOX)).save(d / f'{s.id}-{nm}.png', compress_level=1)
        TT = np.zeros(Z.shape, 'f4'); TT[Z] = tone; WW = Z.copy(); WW[Z] = part > .05; tone = spread(TT, WW)[Z] if WW.any() else tone; y = .2 + .6 * tone; b_ = (rough - .5) * .36; save(np.c_[y, y - .1942 * b_, y + b_], 'masque', size // 2); save(np.c_[rgb, 1 - part * .5], 'net')
        if hasattr(s, 'adoucit'):      # normales : l'eclairage du jeu suit le volume, plus la facette, sans jamais tourner le dos a sa face (assembler.mjs la retournerait)
            v0 = vn; vn = s.adoucit(P[src], vn, np.array(s.os)[vb], s.vm); q = (vn * v0).sum(1); vn = vn + v0 * np.maximum(.22 - q, 0)[:, None] * 1.3; vn /= np.linalg.norm(vn, axis=1)[:, None]
        for k, v in (('npos', P[src].astype('f4')), ('nnor', vn.astype('f4')), ('nuv', uv.astype('f4')), ('nidx', fo.astype('u4')), ('njoints', Jt), ('nweights', Wt)): v.tofile(d / f'{s.id}-{k}.bin')
        bones = []
        for b, (p, x) in s.J.items(): t = A(*x) - (A(*s.J[p][1]) if p else 0); R = np.asarray(s.tours.get(b, np.eye(3))); im = np.eye(4); im[:3, :3] = R.T; im[:3, 3] = -R.T @ A(*x); bones.append(dict(n=b, p=p, t=t.round(6).tolist(), r=Ro.from_matrix(R).as_quat().round(6).tolist(), ibm=im.T.ravel().round(7).tolist()))
        (d / f'{s.id}-os.json').write_text(json.dumps(bones)); say('fini')
