"""Pièces de la carte du monde : montagnes, volcan, gratte-ciel, flèches, crâne, roulette, grues… Posées sur y = 0, devant = +z."""
from batir import *


def triangles(T, c, w=0.0):
    """T : (n,3,3) ; c : couleur par triangle."""
    T = np.asarray(T, float).reshape(-1, 3, 3); return Piece(T.reshape(-1, 3), np.arange(len(T) * 3).reshape(-1, 3), np.clip(np.repeat(np.asarray(c, float), 3, 0), 0, 1), None, np.repeat(np.broadcast_to(np.asarray(w, float), (len(T),)), 3))


def pic(R, r, h, roche=0x6f7f9c, neige=0xd6e4f3, n=6, part=.76, etages=(0, .10, .24, .40, .57, .75, .90), pointe=.10, strates=None):
    """Montagne taillée : n arêtes vives, creux entre elles ; un versant de roche, un versant de neige. strates : couleurs par étage."""
    m = n * 2; a = (np.arange(m) + R.uniform(-.28, .28, m)) / m * TAU; k = np.where(np.arange(m) % 2 == 0, 1.12, .74) * R.uniform(.88, 1.12, m); dx, dz = R.uniform(-pointe, pointe, 2) * r; P = []
    for t in etages:
        q = r * (1 - t) ** .92 * (1 + (k - 1) * (1 - .25 * t)) * R.uniform(.92, 1.08, m); P.append(np.c_[np.sin(a) * q + dx * t, t * h + R.uniform(-.028, .028, m) * h * (t > 0), np.cos(a) * q + dz * t])
    S = np.array([dx, h, dz]); T, C = [], []; ro, ne = lin(roche), lin(neige); cote = R.random(m) < part; haut = R.uniform(.62, .97, m)
    for i in range(len(etages)):
        for j in range(m):
            b = (j + 1) % m; fin = i == len(etages) - 1; t = etages[i]
            for q in ([[P[i][j], P[i][b], S]] if fin else [[P[i][j], P[i][b], P[i + 1][b]], [P[i][j], P[i + 1][b], P[i + 1][j]]]):
                T.append(q)
                if strates is not None: c = lin(strates[int((t * 1.7 + .05 * (j % 3)) * len(strates)) % len(strates)])
                else: c = ro if cote[j] and t < haut[j] and R.random() < .84 or R.random() < .10 else ne
                C.append(c * R.uniform(.88, 1.12) * (.86 + .2 * t))
    return triangles(T, C)


def volcan(R, r, h, rc, n=22):
    """Cône raviné ; renvoie (roche, lave du cratère, coulées)."""
    a = np.arange(n) / n * TAU; k = np.where(np.arange(n) % 2 == 0, 1.07, .88) * R.uniform(.94, 1.06, n); P, E = [], (0, .10, .24, .40, .56, .72, .86, 1.0)
    f = lambda t: rc + (r - rc) * (1 - t) ** 1.55
    for t in E: q = f(t) * (1 + (k - 1) * (1 - .55 * t)) * R.uniform(.96, 1.04, n); P.append(np.c_[np.sin(a) * q, t * h + R.uniform(-.02, .05, n) * h * (t > 0), np.cos(a) * q])
    P.append(P[-1] * [.80, 1, .80] - [0, h * .02, 0]); P.append(P[-1] * [.84, 1, .84] - [0, h * .16, 0]); T, C = [], []; b = np.roll(np.arange(n), -1); ro = [lin(c) for c in (0x6a5a40, 0x6b4f3e, 0x5a4038, 0x4c3532, 0x46302f, 0x3c2a2c, 0x33252a, 0x6a3626, 0xa04a24)]
    for i in range(len(P) - 1):
        for j in range(n):
            for q in ([P[i][j], P[i][b[j]], P[i + 1][b[j]]], [P[i][j], P[i + 1][b[j]], P[i + 1][j]]): T.append(q); C.append(ro[i] * R.uniform(.82, 1.2))
    y = h * .84; rr = rc * .74; L = Piece(np.vstack([np.c_[np.sin(a) * rr, np.full(n, y), np.cos(a) * rr], [0, y, 0]]), [(i, (i + 1) % n, n) for i in range(n)], lin(0xff7a24), None, [.3] * n + [1]); Q = []
    for a0, t1, l in ((.25, 0.0, 1.0), (-.75, .22, .7), (1.15, .30, .7), (2.6, .3, .7)):
        t = np.linspace(1.0, t1, 12); an = a0 + np.cumsum(R.uniform(-.06, .06, 12)); q = np.array([f(u) * 1.03 + .18 for u in t]); w = l * np.linspace(.55, 1.15, 12); X = np.c_[np.sin(an) * q, t * h + .22, np.cos(an) * q]; o = np.c_[np.cos(an), np.zeros(12), -np.sin(an)] * w[:, None]
        V = np.concatenate([X + o, X - o]); F = [f_ for i in range(11) for f_ in ((i, 12 + i, 13 + i), (i, 13 + i, i + 1))]; Q.append(Piece(V, F, lin(0xff8a2c), None, .12))
    return triangles(T, C), L, groupe(*Q)


def fenetres(R, l, h, p, c, w=.45, px=.62, py=.85, part=.72, y=.5, c2=None, faces=4):
    """Fenêtres éclairées sur les faces d'un immeuble l × h × p."""
    Q, K, W = [], [], []; c = lin(c); c2 = c if c2 is None else lin(c2)
    for i in range(faces):
        L, D = (l, p) if i % 2 == 0 else (p, l); n = max(1, int(L * .86 / px)); m = max(1, int((h - y - .3) / py)); Y = rot(i * TAU / 4)
        for a in range(n):
            for b in range(m):
                if R.random() > part: continue
                x = ((a + .5) / n - .5) * L * .86; s = px * .30; y0 = y + b * py; z = D / 2 + .03; Q.append((np.array([(x - s, y0, z), (x + s, y0, z), (x + s, y0 + py * .56, z), (x - s, y0 + py * .56, z)]) @ Y.T)); K.append((c if R.random() < .75 else c2) * R.uniform(.7, 1.15)); W.append(w * R.uniform(.55, 1.2))
    return quads(Q, np.clip(K, 0, 1), W) if Q else None


def gratte(R, l, h, corps, neon, vitre=0xffe0a0, neon2=None, genre=0, or_=None, w=.55):
    """Gratte-ciel. 0 : à gradins ; 1 : lame à ailettes ; 2 : cylindre à anneaux ; 3 : plateaux vrillés."""
    c, ne = lin(corps), lin(neon); n2 = ne if neon2 is None else lin(neon2); tr = c * 1.7 if or_ is None else lin(or_); q = [bloc(l * 1.16, .5, l * 1.16, c * .8, .08)]
    if genre == 0:
        y = .4; k = 1.0
        for i, t in enumerate((.50, .28, .16)):
            L, H = l * k, h * t; q += [bloc(L, H, L * .92, c * (1 + .12 * i), .06, bas=c * .6).pose((0, y, 0)), bloc(L * 1.06, .16, L * .98, tr, .04).pose((0, y + H - .1, 0)), bloc(L * 1.02, .09, L * .94, ne, .02, w=w).pose((0, y + H - .28, 0))]
            f = fenetres(R, L, H, L * .92, vitre, c2=neon2 or neon); q.append(None if f is None else f.pose((0, y, 0)))
            if i == 0: q += [bloc(.12, H * .92, .12, n2, .02, w=w).pose((sx * L / 2, y, sz * L * .46)) for sx in (-1, 1) for sz in (-1, 1)]
            y += H; k *= .74
        q += [bloc(l * .22, h * .05 + .3, l * .22, tr, .04).pose((0, y, 0)), tour([(.12, 0), (.05, h * .16)], 5, tr).pose((0, y + .2, 0)), bloc(.2, .2, .2, ne, .03, w=1.0).pose((0, y + .2 + h * .16, 0))]
    elif genre == 1:
        q += [bloc(l, h, l * .62, c, .06, bas=c * .6).pose((0, .4, 0)), bloc(l * .34, h * 1.10, l * .80, c * 1.25, .06).pose((-l * .24, .4, 0))]; q += [bloc(.10, h * 1.02, .16, n2, .02, w=w).pose((-l * .24 + s * .13 * l, .5, l * .41)) for s in (-1, 1)] + [bloc(.10, h * 1.02, .16, n2, .02, w=w).pose((-l * .24, .5, -l * .41))]
        q += [bloc(l * .6, .12, l * .66, ne, .02, w=w).pose((l * .2, .4 + h * t, 0)) for t in (.3, .62, .94)]; f = fenetres(R, l, h, l * .62, vitre, c2=neon2 or neon); q.append(None if f is None else f.pose((0, .4, 0)))
        q += [bloc(l * .5, .5, l * .4, c * 1.5, .05).pose((l * .2, .4 + h, 0)), tour([(.07, 0), (.03, h * .2)], 5, tr).pose((-l * .24, .4 + h * 1.1, 0))]
    elif genre == 2:
        r = l * .54; q.append(tour([(r * 1.1, .3), (r, .8), (r, h * .78), (r * .82, h * .80), (r * .82, h * .94), (r * .5, h)], 12, np.array([c * .8, c, c * 1.3, c * 1.1, c * 1.4]), jit=.05, rnd=R)); q += [tour([(r * 1.07, h * t), (r * 1.07, h * t + .18)], 12, n2 if i % 2 else ne, w=w) for i, t in enumerate((.16, .34, .52, .70))]
        for a in np.arange(12) / 12 * TAU:
            for y in np.arange(1.2, h * .76, .9):
                if R.random() < .6: q.append(quads([[(-.17, 0, 0), (.17, 0, 0), (.17, .45, 0), (-.17, .45, 0)]], lin(vitre) * R.uniform(.7, 1.1), .45).pose((math.sin(a + TAU / 24 * 0) * r * .975, y, math.cos(a) * r * .975), a))
        q += [tour([(.09, h * .98), (.03, h * 1.2)], 5, tr), bloc(.22, .22, .22, ne, .03, w=1.0).pose((0, h * 1.2, 0))]
    else:
        n = max(6, int(h / 1.25)); d = h / n
        for i in range(n): L = l * (1 - .30 * i / n); q += [bloc(L, d * .62, L, c * (1.0 + .3 * (i % 2)), .05).pose((0, .4 + i * d, 0), i * .11), bloc(L * .90, d * .40, L * .90, lin(vitre) if i % 3 else ne, .02, w=.32 if i % 3 else w).pose((0, .4 + i * d + d * .61, 0), i * .11)]
        q += [tour([(l * .2, 0), (.04, h * .22)], 6, tr).pose((0, .4 + h, 0))]
    return groupe(*q)


def enseigne(l, h, c, fond=0x1c1638, w=.8, motif=0, pied=0.0, c2=None):
    """Panneau lumineux encadré."""
    c2 = c if c2 is None else c2; q = [bloc(l, h, .25, fond, .05).pose((0, pied, 0))] + [bloc(l, .12, .34, c, .02, w=w).pose((0, pied + y, 0)) for y in (0, h - .12)] + [bloc(.12, h, .34, c, .02, w=w).pose((s * (l / 2 - .06), pied, 0)) for s in (-1, 1)]
    if motif == 0: q += [bloc(l * k, h * .09, .3, c2, .02, w=w * .8).pose((-l * .36 + l * k / 2, pied + h * (.24 + .19 * i), 0)) for i, k in enumerate((.5, .68, .36))]
    elif motif == 1: q += [tour([(h * .30, 0), (h * .30, .36)], 16, c2, w=w).pose((0, pied + h / 2, -.18), rx=math.pi / 2), tour([(h * .20, 0), (h * .20, .42)], 16, fond).pose((0, pied + h / 2, -.20), rx=math.pi / 2), bloc(h * .14, h * .30, .46, c2, .02, w=w).pose((0, pied + h * .35, 0))]
    elif motif == 2: q += [bloc(h * .30, h * .30, .34, c2, .02, w=w).pose((x * l, pied + h * .5 - h * .21, 0), rz=math.pi / 4) for x in (-.24 + .1, .24 + .1)]
    if pied: q += [bloc(.22, pied, .22, lin(fond) * 2, .03).pose((s * l * .3, 0, 0)) for s in (-1, 1)]
    return groupe(*q)


def fleche(R, r, h, c=0x1f5f70, toitc=0x174a5c, lum=0x54fff0, n=6, garde=True):
    """Tour gothique engloutie : contreforts, lancettes lumineuses, flèche effilée, pinacles."""
    c = lin(c); q = [tour([(r * 1.3, -2), (r * 1.25, h * .10), (r, h * .14), (r * .96, h * .60), (r * 1.14, h * .63), (r * 1.14, h * .67)], n, np.array([c * .5, c * .8, c, c * 1.35, c * 1.2]), jit=.08, rnd=R), toit(r * 1.05, h * .52, n, toitc, 6, R, .35).pose((0, h * .67, 0)), tour([(r * .06 + .03, 0), (r * .16 + .04, .2), (.01, r + .6)], 4, lum, w=1.0).pose((0, h * 1.17, 0))]
    for i in range(n):
        a = (i + .5) / n * TAU; s = a + TAU / n / 2; ap = r * math.cos(math.pi / n)
        q += [bloc(r * .24, h * .58, r * .3, c * 1.15, .05, bas=c * .5).pose((math.sin(s) * r * 1.04, 0, math.cos(s) * r * 1.04), s), tour([(r * .15, 0), (r * .13, r * .4), (.01, r * 1.3)], 4, toitc).pose((math.sin(s) * r * 1.08, h * .58, math.cos(s) * r * 1.08))]
        if i % 2 == 0 or r > 1.4: q += [bloc(r * .26, h * .15, .1, lum, .02, w=.5).pose((math.sin(a) * ap * 1.0, h * y, math.cos(a) * ap * 1.0), a) for y in (.20, .41)]
    return groupe(*[x for x in q])


def dome(r, c, c2, n=12, w=0.0):
    a = np.linspace(0, math.pi / 2, 6); return groupe(tour([(r * 1.08, 0), (r * 1.08, r * .14)], n, c2), tour([(r * math.cos(t), r * .14 + r * .86 * math.sin(t)) for t in a[:-1]] + [(.03, r * 1.0)], n, [c] * 5, w=w), tour([(.10 * r, r), (.12 * r, r * 1.08), (.01, r * 1.5)], 5, c2))


def trident(e=1.0, c=0x9afff6, w=1.0):
    q = [bloc(.5, 5.2, .5, c, .08, w=w), bloc(3.4, .5, .5, c, .08, w=w).pose((0, 5.0, 0))]
    for x, h in ((-1.45, 2.4), (0, 3.4), (1.45, 2.4)): q += [bloc(.46, h, .46, c, .08, w=w).pose((x, 5.2, 0)), tour([(.62, 0), (.01, 1.3)], 4, c, w=w).pose((x, 5.2 + h, 0), 0)]
    return groupe(*q).pose(e=e)


def crane(R, e=1.0):
    """Crâne colossal taillé dans la roche : voûte, arcade, pommettes, orbites creuses, mâchoires et dents, fissures."""
    os, ombre, noir = lin(0xdcc592), lin(0x9a7a4e), lin(0x1e1210); v, f = boule(3); x, y, z = v.T; P = v * np.array([4.35, 4.5, 5.3])
    av = np.clip(z, 0, 1); bas = pas(-.05, -.75, y); P[:, 0] *= 1 - .30 * bas ; P[:, 2] += av * (-.9 * np.exp(-((y - .55) / .3) ** 2) * 0 + .75 * np.exp(-((y - .10) / .12) ** 2) - .7 * bas); P[:, 0] *= 1 - .16 * np.exp(-((y + .05) / .22) ** 2) * (1 - av); P[:, 1] = np.maximum(P[:, 1], -3.1)
    X, Y = P[:, 0], P[:, 1]; dev = z > .25; orb = np.maximum(np.exp(-(((np.abs(X) - 1.75) / 1.22) ** 2 + ((Y + .75 + .22 * np.abs(X)) / 1.10) ** 2) ** 2), 0) * dev; nez = np.exp(-((X / (.35 + .32 * np.clip(-(Y + 1.2), 0, 1.4))) ** 2 + ((Y + 2.05) / .72) ** 2) ** 2) * dev
    pom = np.exp(-(((np.abs(X) - 2.7) / .8) ** 2 + ((Y + 1.95) / .5) ** 2)) * dev; P[:, 2] += .8 * pom - 2.6 * orb - 1.5 * nez; P[:, 0] += np.sign(X) * .5 * pom; P += R.normal(0, .07, P.shape)
    t = np.maximum(orb, nez)[f].max(1); g = P[f]; k = os * R.uniform(.86, 1.08, (len(f), 1)); k = np.where((np.maximum(orb, nez)[f].mean(1) > .42)[:, None], noir, np.where((t > .45)[:, None], ombre, k)); k = np.where((g[:, :, 1].mean(1) < -2.3)[:, None] & (t < .4)[:, None], os * .8, k)
    q = [triangles(g * [1, 1, 1] + [0, 6.9, 0], k), bloc(4.3, 4.2, 2.4, noir, .2).pose((0, -.2, 1.5))]
    for s in (-1, 1): q += [bloc(2.9, .8, 1.7, os * 1.02, .28).pose((s * 1.72, 7.0, 4.25), s * .34, rz=-s * .24), bloc(1.5, .7, 3.4, os * .92, .22).pose((s * 3.2, 4.7, 1.7), s * .10), bloc(1.1, 5.2, 2.2, os * .84, .3).pose((s * 2.75, -.5, 1.0), rz=-s * .05), bloc(.62, .62, .5, 0xff7a22, .14, w=1.0).pose((s * 1.72, 5.65, 2.75), .5, rz=.78)]
    q += [bloc(4.9, 1.5, 2.4, os * .96, .3).pose((0, 3.0, 2.6)), bloc(5.9, 1.9, 3.8, os * .84, .45).pose((0, -1.0, 2.0)), bloc(2.6, 1.5, 1.0, os * .92, .35).pose((0, -.9, 3.8))]
    for i in range(-3, 4): z = 3.95 - .11 * i * i; q += [bloc(.58, 1.3, .55, os * R.uniform(1.0, 1.14), .12).pose((i * .64, 1.9, z), i * .12)]; q += [bloc(.56, 1.0, .55, os * R.uniform(.9, 1.06), .12).pose((i * .62, .8, z - .1), i * .12)] if i != 1 else []
    for a in ([[-1.0, 10.55, 2.0], [-1.5, 10.0, 3.1], [-.9, 9.3, 4.0], [-1.4, 8.6, 4.75]], [[2.6, 10.0, 1.4], [3.0, 9.2, 2.5], [2.5, 8.5, 3.7]]): q.append(tube(a, [.05, .17, .14, .04][:len(a)], 4, noir))
    return groupe(*q).pose(e=e)


def roulette(R, r=9.0):
    """Roulette géante : cuve, cases rouges et noires, cloisons d'or, moyeu et bille."""
    or_, n = lin(0xf0b43c), 36; q = [tour([(r * 1.10, 0), (r * 1.16, .5), (r * 1.16, 1.6), (r * 1.06, 2.0), (r * .98, 1.7)], 48, [0x5a2f22, 0x7a4026, 0x9a5a30, 0xf0b43c], bouche=False), tour([(r * 1.175, .95), (r * 1.175, 1.15)], 48, 0xff5fc0, bouche=False, w=.8)]; A = np.arange(n + 1) / n * TAU
    def secteur(a, b, r0, r1, y0, y1, c, w=0.0): return quads([[(math.sin(a) * r1, y1, math.cos(a) * r1), (math.sin(b) * r1, y1, math.cos(b) * r1), (math.sin(b) * r0, y0, math.cos(b) * r0), (math.sin(a) * r0, y0, math.cos(a) * r0)]], lin(c), w)
    for i in range(n):
        c = 0x1fa05a if i == 0 else 0xd02438 if i % 2 else 0x1d1626; q += [secteur(A[i], A[i + 1], r * .86, r * .985, 1.42, 1.66, c, .10), secteur(A[i], A[i + 1], r * .60, r * .86, 1.05, 1.30, c, .06), secteur(A[i], A[i + 1], r * .34, r * .60, 1.35, 1.05, 0x8a5230 if i % 2 else 0x7a4526), bloc(.12, .42, r * .27, or_, .03).pose((math.sin(A[i]) * r * .73, 1.05, math.cos(A[i]) * r * .73), A[i]), bloc(r * .035, .05, r * .05, 0xfff2dc, .01, w=.25).pose((math.sin((A[i] + A[i + 1]) / 2) * r * .925, 1.56, math.cos((A[i] + A[i + 1]) / 2) * r * .925), (A[i] + A[i + 1]) / 2, rx=-.19)]
    q += [tour([(r * .86, 1.28), (r * .86, 1.48), (r * .83, 1.48)], 48, or_, bouche=False), tour([(r * .36, 1.3), (r * .34, 1.75), (r * .20, 2.0), (r * .10, 2.3), (r * .07, 3.6), (r * .12, 3.9), (r * .12, 4.3), (.05, 5.0)], 16, [0xc98a2c, 0xf0b43c, 0xc98a2c, 0xf6cc5a, 0xf0b43c, 0xf6cc5a, 0xfff0b0])]
    for i in range(4): a = i * TAU / 4 + .4; q += [tube([[0, 3.2, 0], [math.sin(a) * r * .24, 3.0, math.cos(a) * r * .24]], [.18, .14], 6, or_), tour([(.05, 0), (.42, .25), (.42, .55), (.05, .8)], 8, 0xf6cc5a).pose((math.sin(a) * r * .25, 2.6, math.cos(a) * r * .25))]
    v, f = boule(2); q.append(Piece(v * .42 + [r * .70, 1.75, r * .30], f, lin(0xffffff))); return groupe(*q)


def de(e, c=0xfff6e6, p=0x2a1a30, rouge=0xd02438):
    """Dé posé, points en creux colorés."""
    q = [bloc(2, 2, 2, c, .22, bas=lin(c) * .8, sol=True)]; F = {0: [(0, 0)], 1: [(-.5, -.5), (.5, .5), (0, 0)], 2: [(-.5, -.5), (.5, .5), (-.5, .5), (.5, -.5), (0, 0)], 3: [(-.5, -.5), (.5, .5), (-.5, .5), (.5, -.5)]}
    for i in range(4): q += [tour([(.19, 0), (.19, .05)], 8, rouge if i == 0 else p).pose(rx=math.pi / 2).pose((u, 1 + v, 1.0)).pose(ry=i * TAU / 4) for u, v in F[i]]
    q += [tour([(.19, 0), (.19, .05)], 8, p).pose((u, 2.0, v)) for u in (-.5, .5) for v in (-.55, 0, .55)]; return groupe(*q).pose(e=e)


def carte_a_jouer(c=0xd02438, genre=0, e=1.0):
    """Carte géante debout : 0 carreau, 1 pique, 2 cœur."""
    q = [bloc(3.4, 4.8, .22, 0xfff6e6, .08), bloc(3.0, 4.4, .25, 0xfffdf6, .02).pose((0, .2, 0)), bloc(3.5, .12, .3, 0xf0b43c, .02), bloc(3.5, .12, .3, 0xf0b43c, .02).pose((0, 4.72, 0))]; z = .15
    def motif(x, y, s):
        L = {0: [(0, 1), (-.72, 0), (0, -1), (.72, 0)], 1: [(0, 1.1), (-.8, .05), (-.75, -.45), (-.3, -.5), (0, -.2), (.3, -.5), (.75, -.45), (.8, .05)], 2: [(0, -1.1), (.8, 0), (.75, .5), (.35, .7), (0, .35), (-.35, .7), (-.75, .5), (-.8, 0)]}[genre]
        o = []
        for d in (1, -1): V = [(x, y, d * z)] + [(x + a * s, y + b * s, d * z) for a, b in L]; n = len(L); o.append(Piece(V, [(0, 1 + i, 1 + (i + 1) % n) if (d > 0) == (genre != 2) else (0, 1 + (i + 1) % n, 1 + i) for i in range(n)], lin(c), None, .12))
        if genre == 1: o.append(bloc(.2 * s, .7 * s, .31, c, .02).pose((x, y - .95 * s, 0)))
        return o
    q += motif(0, 2.4, 1.05) + motif(-1.15, 4.1, .30) + motif(1.15, .7, .30); return groupe(*q).pose(e=e)


def jetons(R, n, c, r=1.0): return groupe(*[groupe(tour([(r, 0), (r, .30)], 14, lin(c) if i % 2 else lin(0xfff2dc)), tour([(r * .6, .3), (r * .6, .33)], 10, 0xf0b43c)).pose((R.uniform(-.1, .1), i * .32, R.uniform(-.1, .1)), R.uniform(0, 1)) for i in range(n)])


def cheminee(R, r, h, c=0x7a4f3c):
    c = lin(c); q = [bloc(r * 3, 1.0, r * 3, c * .7, .1)]; m = max(3, int(h / 1.5))
    for i in range(m): t = i / m; k = r * (1 - .32 * t); q += [tour([(k, .9 + t * h), (k * .97, .9 + (t + 1 / m) * h)], 10, c * (.82 + .3 * (i % 2)), jit=.10, rnd=R), tour([(k * 1.09, .9 + t * h), (k * 1.09, 1.08 + t * h)], 10, 0xb98a52)]
    q += [tour([(r * .72, .9 + h), (r * .95, 1.3 + h), (r * .95, 1.8 + h), (r * .7, 1.8 + h)], 10, [0x3a2c2c, 0x4a3836, 0x2a2022], bouche=False), tour([(r * .7, 1.5 + h), (r * .7, 1.52 + h)], 10, 0xff7a2a, w=.6)]; return groupe(*q)


def usine(R, l, p, h, mur=0x94664a, toitc=0x6f7880, dents=3, lum=0xffb04a):
    """Atelier à toit en dents de scie, verrières éclairées, pilastres, tuyaux."""
    c = lin(mur); t = lin(toitc); lum = lin(lum); q = [bloc(l + .3, .5, p + .3, 0x574a48, .06), bloc(l, h, p, c, .05, bas=c * .6).pose((0, .4, 0)), bloc(l + .2, .24, p + .2, 0xb98a52, .05).pose((0, .4 + h - .12, 0))]; d = l / dents
    for i in range(dents):
        x = -l / 2 + i * d; y = h + .5; H = d * .5; P = lambda u, v, z: (x + u * d, y + v * H, z * p / 2)
        q += [quads([[P(0, 0, 1), P(1, 0, 1), P(1, 0, -1), P(0, 0, -1)][::1]], t * .7), quads([[P(0, 1, 1), P(1, 0, 1), P(1, 0, -1), P(0, 1, -1)]], t * R.uniform(.9, 1.15)), quads([[P(0, 0, -1), P(0, 0, 1), P(0, 1, 1), P(0, 1, -1)]], lum, .22), triangles([[P(0, 0, 1), P(1, 0, 1), P(0, 1, 1)], [P(1, 0, -1), P(0, 0, -1), P(0, 1, -1)]], [c * .95] * 2)]
        q += [bloc(d * 1.14, .09, .12, t * .6, .02).pose((x + d / 2, y + H / 2, z * p / 2), rz=-math.atan(H / d)) for z in (-.98, -.33, .33, .98)]
    n = max(2, int(l / 1.3))
    for s in (-1, 1): q += [bloc(.24, h, .2, c * 1.25, .04).pose(((i / n - .5) * l, .4, s * p / 2)) for i in range(n + 1)] + [bloc(l / n * .52, h * .42, .1, lum, .02, w=.42 if R.random() < .75 else .05).pose((((i + .5) / n - .5) * l, .4 + h * .36, s * p / 2)) for i in range(n)]
    return groupe(*q)


def cuve(R, r, h, c=0x8f9aa0):
    c = lin(c); return groupe(tour([(r * 1.1, 0), (r * 1.1, .3), (r, .3), (r, h), (r * .72, h + r * .32), (.1, h + r * .42)], 14, np.array([c * .6, c * .6, c, c * 1.15, c * 1.25]), jit=.06, rnd=R), *[tour([(r * 1.04, h * t), (r * 1.04, h * t + .14)], 14, 0xb98a52) for t in (.25, .6, .95)], bloc(.5, h, .12, 0x4a4446, .02).pose((0, 0, r * 1.02)))


def grue(R, h=9.0, L=10.0, c=0xd8702c):
    """Grue de quai en treillis."""
    c = lin(c); q = [bloc(3.0, .5, 3.0, 0x4a4446, .08)]; s = .85
    for a in (-1, 1):
        for b in (-1, 1): q.append(bloc(.24, h, .24, c, .03).pose((a * s, .4, b * s)))
    n = int(h / 1.5)
    for i in range(n):
        y = .6 + i * 1.5
        for k in range(4): q += [bloc(2 * s, .13, .13, c * .9, .02).pose((0, y, s)).pose(ry=k * TAU / 4), tube([[-s, y, s], [s, y + 1.4, s]] if i % 2 else [[s, y, s], [-s, y + 1.4, s]], .065, 4, c * .8).pose(ry=k * TAU / 4)]
    q += [bloc(2.3, 1.5, 2.3, 0x5f8a86, .1).pose((0, h + .3, 0)), bloc(1.5, .6, .1, 0xffdf9a, .02, w=.5).pose((.2, h + .8, 1.16)), bloc(2.6, .2, 2.6, c * .7, .05).pose((0, h + 1.8, 0))]; y = h + 2.0; m = int(L / 1.1)
    for z in (-.45, .45): q += [bloc(L + 3.4, .16, .16, c, .03).pose((L / 2 - 1.7, y, z)), bloc(L * .96, .13, .13, c, .03).pose((L / 2, y + .95, z * .6))] + [tube([[i * 1.1, y + .1, z], [(i + .5) * 1.1, y + .95, z * .6], [(i + 1) * 1.1, y + .1, z]], .055, 4, c * .85) for i in range(m)]
    q += [bloc(1.5, 1.2, 1.5, 0x574a48, .1).pose((-2.6, y - .9, 0)), tube([[0, y + 3.0, 0], [L * .9, y + .9, 0]], .05, 4, 0x3a3234), tube([[0, y + 3.0, 0], [-3, y + .1, 0]], .05, 4, 0x3a3234), bloc(.22, 3.0, .22, c, .03).pose((0, y, 0)), tube([[L * .82, y, 0], [L * .82, h * .42, 0]], .045, 4, 0x3a3234), bloc(1.9, 1.3, 1.3, R.choice([0xb23a3a, 0x3a7a9a, 0xd8a03a]), .05).pose((L * .82, h * .42 - 1.3, 0))]
    return groupe(*q)


def roue_dentee(r, c=0xd09a48, ep=.5, n=12): c = lin(c); return groupe(tour([(r, 0), (r, ep)], n * 2, c), *[bloc(r * .24, ep, r * .30, c * 1.1, .05).pose((math.sin(a) * r * 1.08, 0, math.cos(a) * r * 1.08), a) for a in np.arange(n) / n * TAU], tour([(r * .62, ep), (r * .62, ep + .02)], n, c * .6), *[bloc(r * .16, ep + .12, r * 1.3, c * 1.15, .04).pose(ry=a) for a in (0, TAU / 6, TAU / 3)], tour([(r * .24, 0), (r * .24, ep + .3)], 8, 0x6f7880)).pose(rx=math.pi / 2)


def cargo(R, e=1.0, coque=0x3a5068, lum=0xffd070, conteneurs=True):
    """Bateau à moteur, coque taillée, passerelle éclairée, conteneurs."""
    c = lin(coque); S = [(-5, 1.3, 1.5), (-2, 1.5, 1.3), (2, 1.45, 1.35), (4.2, .8, 1.7), (5.6, .05, 2.1)]; V, F = [], []
    for x, l, y in S: V += [(x, y, l), (x * .97, 0, l * .8), (x * .95, -.5, 0), (x * .97, 0, -l * .8), (x, y, -l)]
    for i in range(4):
        for j in range(4): a = i * 5 + j; F += [(a, a + 1, a + 6), (a, a + 6, a + 5)]
    q = [Piece(V, F, np.array([c * 1.3, c, lin(0x8a2f2a), c, c * 1.3] * 5)).eclate(), quads([[(-5, 1.35, 1.3), (-2, 1.2, 1.5), (2, 1.25, 1.45), (4.2, 1.5, .8)], [(-5, 1.35, -1.3), (-5, 1.35, 1.3), (4.2, 1.5, .8), (4.2, 1.5, -.8)], [(4.2, 1.5, -.8), (2, 1.25, -1.45), (-2, 1.2, -1.5), (-5, 1.35, -1.3)]], lin(0xa08868)), Piece([(-5, 1.5, 1.3), (-5, 1.5, -1.3), (-4.85, 0, -1.0), (-4.85, 0, 1.0)], [(0, 1, 2), (0, 2, 3)], c)]
    q += [bloc(1.7, 1.6, 2.2, 0xe6dfd2, .08).pose((-3.6, 1.2, 0)), bloc(1.3, 1.0, 1.9, 0xf2ece0, .08).pose((-3.6, 2.8, 0)), bloc(1.36, .34, 1.96, lum, .02, w=.7).pose((-3.6, 3.15, 0)), tour([(.34, 0), (.3, 1.2)], 8, 0xb23a3a).pose((-4.0, 3.8, 0)), tour([(.05, 0), (.03, 2.0)], 4, 0x574a48).pose((-3.2, 3.8, 0))]
    if conteneurs: q += [bloc(1.5, .78, .8, int(R.choice([0xb2503a, 0x3a7a8a, 0xd8a03a, 0x6a8a4a])), .04).pose((-1.7 + i * 1.6, 1.3 + k * .8, j * .86)) for i in range(3) for j in (-1, 0, 1) for k in range(2) if R.random() < .75]
    return groupe(*q).pose(e=e)


def palmier(R, h=5.0, c=0x5a9a3a):
    a = R.uniform(0, TAU); d = np.array([math.sin(a), 0, math.cos(a)]); P = [d * h * .22 * u * u + [0, u * h - .2, 0] for u in np.linspace(0, 1, 5)]; b = tube(P, h * np.array([.045, .034, .028, .026, .024]), 6, [lin(0x7a5a3a)] * 5 if False else 0x8a6a44); T, C, N = [], [], []; c = lin(c)
    for i in range(8):
        t = i / 8 * TAU + R.uniform(-.2, .2); u = np.array([math.sin(t), 0, math.cos(t)]); v = np.array([u[2], 0, -u[0]]); o = P[-1]; L = h * .46 * R.uniform(.85, 1.15); A = o + u * L * .5 + [0, h * .10, 0]; E = o + u * L * 1.05 - [0, h * .10, 0]; w = v * h * .075; k = R.uniform(.8, 1.2); m = [0, h * .03, 0]
        for p in ([o, A + w, A + m], [o, A + m, A - w], [A + w, E, A + m], [A + m, E, A - w]): T.append(p); C.append(c * k * (1.25 if len(T) % 4 in (3, 0) else .85)); N.append(u * .4 + [0, .9, 0])
    f = triangles(T, C); f.n = np.repeat(N, 3, 0); m = f.v[f.f]; bad = np.cross(m[:, 1] - m[:, 0], m[:, 2] - m[:, 0])[:, 1] < 0; f.f[bad] = f.f[bad][:, ::-1]; f.w[:] = .5; return b, f


def cactus(R, h=2.4):
    c = lin(0x4f8a4a); r = h * .11; q = [tour([(r * .9, -.1), (r, h * .3), (r, h * .85), (r * .5, h)], 7, c, jit=.10, rnd=R)]
    for s in (-1, 1): y = h * R.uniform(.35, .55); q += [tube([[0, y, 0], [s * h * .24, y + .02, 0], [s * h * .26, y + h * .28, 0]], [r * .7, r * .7, r * .5], 6, c * 1.1)]
    return groupe(*q)


def ilot_gele(R, r, h):
    """Bloc de glace suspendu : table de neige, flancs taillés, aiguilles dessous."""
    n = 9; a = (np.arange(n) + R.uniform(-.3, .3, n)) / n * TAU; k = R.uniform(.8, 1.15, n); P = [np.c_[np.sin(a) * r * k * q, np.full(n, y) + R.uniform(-.04, .04, n) * h * (q not in (.9, 1.0)), np.cos(a) * r * k * q] for q, y in ((.9, 0), (1.0, -.06 * h), (.94, -.26 * h), (.62, -.50 * h), (.34, -.78 * h))]; T, C = [], []; co = [lin(c) for c in (0xffffff, 0xbfe4ff, 0x8cc6f4, 0x6fa8e8)]
    for i in range(4):
        for j in range(n): b = (j + 1) % n; T += [[P[i + 1][j], P[i + 1][b], P[i][b]], [P[i + 1][j], P[i][b], P[i][j]]]; C += [co[i] * R.uniform(.85, 1.12) for _ in range(2)]
    for j in range(n): b = (j + 1) % n; T += [[P[0][j], P[0][b], [0, .03 * h, 0]], [P[4][b], P[4][j], [0, -h, 0]]]; C += [co[0], co[3]]
    q = [triangles(T, C)]; q += [tour([(.01, -h * R.uniform(.35, .6)), (r * .12, 0)], 5, 0xa8d8fa, bouche=False).pose((math.sin(t) * r * .66, -h * .36, math.cos(t) * r * .66)) for t in R.uniform(0, TAU, 8)]; q += [pic(R, r * .34, h * .30, 0x8fa4c4, n=3, etages=(0, .35, .7)).pose((R.uniform(-.3, .3) * r, -.02, R.uniform(-.3, .3) * r))]; return groupe(*q)


def cristaux(R, h, c, n=6, w=.3): return groupe(*[tour([(h * .11 * k, 0), (h * .14 * k, h * .2 * k), (h * .11 * k, h * .74 * k), (.01, h * k)], 6, np.array([lin(c) * .55, lin(c), lin(c) * 1.5]), w=w).pose((math.sin(i * 2.4) * h * .18 * (i > 0), -.1, math.cos(i * 2.4) * h * .18 * (i > 0)), i * 2.4, rx=.42 * (i > 0) * R.uniform(.6, 1.2)) for i, k in enumerate([1.0] + list(R.uniform(.35, .75, n - 1)))])


def moulin(R, e=1.0):
    q = [tour([(2.0, 0), (1.9, .6), (1.75, .6), (1.25, 5.4), (1.45, 5.5), (1.45, 5.8)], 10, [0x9a9088, 0x9a9088, 0xf2e6cc, 0x8a5a34, 0x8a5a34], jit=.04, rnd=R), toit(1.6, 2.0, 10, 0xc24a2c, 5, R).pose((0, 5.8, 0)), bloc(.8, 1.5, .2, 0x6b4327, .04).pose((0, .5, 1.75))] + [bloc(.5, .6, .16, 0xffd27a, .03, w=.4).pose((0, y, z)) for y, z in ((2.7, 1.62), (4.1, 1.44))] + [tube([[0, 5.3, 1.2], [0, 5.35, 2.1]], .16, 6, 0x6b4327)]
    for i in range(4):
        b = [bloc(.14, 4.0, .12, 0x8a5a34, .02)]; b += [bloc(.95, .06, .06, 0x8a5a34, .01).pose((.5, .8 + k * .52, .02)) for k in range(7)] + [quads([[(.08, .75, .0), (1.0, .75, .0), (1.0, 3.95, .0), (.08, 3.95, .0)], [(1.0, .75, -.03), (.08, .75, -.03), (.08, 3.95, -.03), (1.0, 3.95, -.03)]], lin(0xfff2dc))]
        q.append(groupe(*b).pose((0, 0, 2.05)).pose(rz=i * TAU / 4 + .4).pose((0, 5.35, 0)))
    return groupe(*q).pose(e=e)


def hutte(R, c=0xc09a54):
    b = lin(0x8a5f38); q = [tour([(1.5, 0), (1.5, .35)], 9, 0x6b4a2e), *[bloc(.16, 1.5, .16, b * R.uniform(.8, 1.2), .03).pose((math.sin(a) * 1.15, .3, math.cos(a) * 1.15), a) for a in np.arange(14) / 14 * TAU], tour([(1.08, .3), (1.08, 1.6)], 9, b * .5), toit(1.9, 1.9, 9, c, 4, R, .1).pose((0, 1.6, 0)), bloc(.6, 1.0, .1, 0xffa84a, .02, w=.5).pose((0, .35, 1.12))]; return groupe(*q)


def totem(R, e=1.0):
    """Tête de pierre des îles."""
    c = lin(0x8a8478); q = [bloc(2.6, 5.0, 2.4, c, .35, bas=c * .6), bloc(3.0, .9, 2.7, c * .9, .25).pose((0, 4.7, 0)), bloc(2.5, .7, .7, c * 1.1, .2).pose((0, 3.4, 1.1)), bloc(.7, 1.9, .8, c * 1.1, .2).pose((0, 1.7, 1.25)), bloc(1.5, .35, .5, c * .5, .1).pose((0, .95, 1.1)), *[bloc(.45, 2.2, 1.0, c * .95, .15).pose((s * 1.4, 1.6, 0)) for s in (-1, 1)], *[bloc(.5, .34, .2, 0xff9a3a, .04, w=.9).pose((s * .65, 2.95, 1.15)) for s in (-1, 1)], bloc(2.7, .3, 2.5, 0x5f9a40, .1).pose((0, 5.5, 0))]; return groupe(*q).pose(e=e)
