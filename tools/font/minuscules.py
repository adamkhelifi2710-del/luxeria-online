"""Minuscules de la police Luxeria, dessinées ici : l'alphabet d'origine n'a que des capitales.

Elles reprennent ses règles : fûts droits à empattements évasés, pleins et déliés des
capitales (mesurés sur I, H et O), bouts arrondis. c, o, s, v, w, x et z sont les
capitales ramenées à la hauteur des minuscules. Unités : 1000 par em, y vers le haut.
"""
import cv2
import numpy as np

K = 2                   # pixels par unité
X = 512                 # hauteur d'x
ASC = 735               # b, d, f, h, k, l
DESC = -196             # g, j, p, q, y : au-delà, les lignes serrées du jeu les coupent
LEFT, TOP = 160, 900    # marges de la toile
W, H = 1300, 1260


class Ink:
    """Une toile où l'on pose des formes ; sharp() l'adoucit comme l'image d'origine."""

    def __init__(self, fat):
        self.m = np.zeros((H * K, W * K), np.uint8)
        self.S = 125 + 36 * fat         # fût
        self.T = 80 + 31 * fat          # délié
        self.F = 44 + 2 * fat           # avancée d'un empattement
        self.E = 48 + 16 * fat          # son épaisseur

    def px(self, pts):
        return np.round((np.asarray(pts, float) * [1, -1] + [LEFT, TOP]) * K * 16).astype(np.int32)

    def poly(self, pts, on=1):
        cv2.fillPoly(self.m, [self.px(pts)], on, shift=4)

    def ring(self, x0, x1, y0, y1, left, right, top, bottom, lean=0.0):
        """Anneau : pleins à gauche et à droite, déliés en haut et en bas."""
        t = np.linspace(0, 2 * np.pi, 240)
        egg = lambda a, b, c, d, n, k: np.c_[
            (a + b) / 2 + (b - a) / 2 * np.sign(np.cos(t)) * np.abs(np.cos(t)) ** n + k * np.sin(t),
            (c + d) / 2 + (d - c) / 2 * np.sign(np.sin(t)) * np.abs(np.sin(t)) ** n]
        hole = np.zeros_like(self.m)
        cv2.fillPoly(hole, [self.px(egg(x0, x1, y0, y1, 0.94, 0))], 1, shift=4)
        cv2.fillPoly(hole, [self.px(egg(x0 + left, x1 - right, y0 + bottom, y1 - top, 0.97, -lean))], 0, shift=4)
        return hole

    def add(self, m):
        self.m |= m

    def cut(self, m, pts):
        cv2.fillPoly(m, [self.px(pts)], 0, shift=4)
        return m

    def brush(self, ctrl, wide, n=90):
        """Trait le long de courbes de Bézier bout à bout, d'épaisseur variable, bouts ronds."""
        P = []
        for c in ctrl:
            t = np.linspace(0, 1, n)[:, None]
            a, b, c2, d = [np.array(q, float) for q in c]
            P.append((1 - t) ** 3 * a + 3 * t * (1 - t) ** 2 * b + 3 * t * t * (1 - t) * c2 + t ** 3 * d)
        P = np.concatenate(P)
        s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))])
        w = np.interp(s / s[-1], np.linspace(0, 1, len(wide)), wide)
        q = self.px(P)
        for (x, y), r in zip(q, w):
            cv2.circle(self.m, (int(x), int(y)), int(r / 2 * K * 16), 1, -1, shift=4)

    def stem(self, x, y0, y1, foot=True, head=True, footl=1.0, footr=1.0):
        """Fût : pied évasé des deux côtés, tête en drapeau vers la gauche."""
        S, F, E = self.S, self.F, self.E
        self.poly([(x, y0), (x + S, y0), (x + S, y1), (x, y1 - 12)])
        if foot:
            self.poly([(x - F * footl, y0), (x + S + F * footr, y0), (x + S + F * footr, y0 + E * 0.72),
                       (x + S + 10 * footr, y0 + E + 12), (x + S, y0 + E + 46), (x, y0 + E + 46),
                       (x - 10 * footl, y0 + E + 12), (x - F * footl, y0 + E * 0.72)])
        if head:
            self.poly([(x + S, y1 + 6), (x - F - 6, y1 - 20), (x - F - 6, y1 - 20 - E * 0.72),
                       (x - 10, y1 - E - 34), (x, y1 - E - 66), (x + S, y1 - E - 66)])

    def arch(self, x0, x1, y):
        """Épaule de n, h, m : naît fine dans le fût, redescend en plein jusqu'au pied."""
        S, T = self.S, self.T
        b = lambda a, c, d, e: [tuple((1 - t) ** 3 * np.array(a) + 3 * t * (1 - t) ** 2 * np.array(c)
                                      + 3 * t * t * (1 - t) * np.array(d) + t ** 3 * np.array(e)) for t in np.linspace(0, 1, 40)]
        w = x1 - x0
        out = b((x0, y - 150), (x0 + w * .16, y - 50), (x0 + w * .36, y + 12), (x0 + w * .58, y + 12)) \
            + b((x0 + w * .58, y + 12), (x0 + w * .86, y + 12), (x1, y - 72), (x1, y - 205))
        inn = b((x1 - S, y - 225), (x1 - S, y - 130), (x1 - S - w * .10, y + 2 - T), (x0 + w * .42, y + 2 - T)) \
            + b((x0 + w * .42, y + 2 - T), (x0 + w * .26, y + 2 - T), (x0 + w * .08, y - 120 - T * .5), (x0, y - 175 - T * .7))
        self.poly(out + [(x1, 30), (x1 - S, 30)] + inn)

    def sharp(self):
        g = cv2.GaussianBlur(self.m.astype(np.float32), (0, 0), 9 * K)
        g = cv2.GaussianBlur(((g > 0.5) | (self.m > 0) & (g > 0.38)).astype(np.float32), (0, 0), 8 * K)
        return g > 0.5


def draw(fat, caps):
    """{lettre: (masque, ligne de base)} ; fat : 0 (400) à 1 (700) ; caps : capitales déjà épaissies."""
    out = {}

    def new(ch):
        out[ch] = i = Ink(fat)
        return i

    probe = Ink(fat)
    S, T, F = probe.S, probe.T, probe.F
    o = 12                              # débord des rondes
    bowl = 452 + 40 * fat               # largeur d'une panse, fût compris
    n = 462 + 44 * fat                  # largeur de n, d'un bord de fût à l'autre

    # fûts
    i = new("l"); i.stem(50, 0, ASC)
    i = new("ı"); i.stem(50, 0, X)
    i = new("i"); i.stem(50, 0, X)
    r = 76 + 14 * fat
    i.poly([(50 + S / 2 - 6, 672 + r), (50 + S / 2 - 6 + r, 672), (50 + S / 2 - 6, 672 - r), (50 + S / 2 - 6 - r, 672)])

    def hook(i, x, y):                  # crosse de j et de g
        i.poly([(x, y), (x + S, y), (x + S, -30), (x, -30)])
        i.brush([((x + S / 2, -28), (x + S / 2, -100), (x, DESC + T * .5), (x - 140, DESC + T * .5 + 6))], [S, S * .97, S * .84, T * 1.02, T * 1.05])
    i = new("j"); i.stem(120, 0, X, foot=False); hook(i, 120, 60)
    i.poly([(114 + S / 2, 672 + r), (114 + S / 2 + r, 672), (114 + S / 2, 672 - r), (114 + S / 2 - r, 672)])

    # panses
    i = new("b"); i.stem(50, 40, ASC, foot=False)
    i.add(i.ring(50, 50 + bowl, -o, X + o, S, S, T, T, 8)); i.poly([(50, 250), (50 + S, 250), (50 + S, 60), (70, 0), (50, 0)])
    i = new("p"); i.stem(50, DESC, X)
    i.add(i.ring(50, 50 + bowl, -o, X + o, S, S, T, T, 8))
    i = new("d"); x = bowl - S
    i.stem(x, 0, ASC, footl=0); i.add(i.ring(0, bowl, -o, X + o, S, S, T, T, 8))
    i = new("q"); i.stem(x, DESC, X, head=False); i.add(i.ring(0, bowl, -o, X + o, S, S, T, T, 8))
    i.poly([(x, 300), (x + S, 300), (x + S, X + 8), (x + S * .55, X - 6), (x, X - 40)])
    i = new("g"); hook(i, x, 300); i.add(i.ring(0, bowl, 18, X + o, S, S, T, T, 8))
    i.poly([(x, 300), (x + S, 300), (x + S, X + 8), (x + S * .55, X - 6), (x, X - 40)])

    # épaules
    i = new("n"); i.stem(50, 0, X); i.arch(50 + S * .8, 50 + n, X); i.stem(50 + n - S, 0, 200, head=False)
    i = new("h"); i.stem(50, 0, ASC); i.arch(50 + S * .8, 50 + n, X); i.stem(50 + n - S, 0, 200, head=False)
    i = new("m"); i.stem(50, 0, X); k = n * .93
    i.arch(50 + S * .8, 50 + k, X); i.stem(50 + k - S, 0, 200, head=False)
    i.arch(50 + k - S * .2, 50 + 2 * k - S, X); i.stem(50 + 2 * k - 2 * S, 0, 200, head=False)
    i = new("r"); i.stem(50, 0, X)
    i.brush([((50 + S * .7, X - 190), (50 + S * .9, X - 90), (50 + S + 60, X - T * .42), (50 + S + 150, X - T * .5))], [T * .5, T * .8, T * 1.08, T * (1.3 - .15 * fat)])
    i = new("u"); t = Ink(fat); t.arch(50 + S * .8, 50 + n, X)
    turned = np.zeros_like(t.m); src = t.m[::-1, ::-1]      # l'épaule de n, retournée
    dx = int(round((50 + 50 + n + 2 * LEFT - W) * K)); dy = int(round((2 * TOP - X - H) * K))
    i.m |= np.roll(np.roll(src, dx, 1), dy, 0)
    i.stem(50, 200, X, foot=False); i.stem(50 + n - S, 0, X, footl=0)

    # a, e : panse et traverse
    i = new("a"); aw = 432 + 52 * fat; x = aw - S
    i.poly([(x, 60), (x + S, 60), (x + S, 330), (x, 330)])
    i.brush([((38 + T * .5, X - 105), (90, X - 30), (160, X + o - T * .5), (x - 60, X + o - T * .5)),
             ((x - 60, X + o - T * .5), (x + S * .3, X + o - T * .5), (x + S / 2, X - 90), (x + S / 2, X - 190))],
            [T * (1.25 - .17 * fat), T, T, T * 1.05, S * .85, S, S])
    i.brush([((x + S / 2, 92), (x + S / 2, 40), (x + S * .8, T * .42), (x + S + 62, T * .5 + 4))], [S, S * .8, T * .8, T * .7])
    i.add(i.ring(0, aw - S * .25, -o, 322 + 14 * fat, S * (.98 - .08 * fat), S, T * (1 - .06 * fat), T * (1 - .06 * fat), 4))
    i = new("e"); ew = 466 + 40 * fat; bar = 232 - 16 * fat
    m = i.ring(0, ew, -o, X + o, S * 1.02, S * .9, T, T * 1.1, 10)
    i.cut(m, [(S + 60, bar), (ew + 30, bar), (ew + 30, 128), (ew * .74, 70 + 30 * fat), (S + 90, 150)])
    i.add(m); i.poly([(S * .6, bar), (ew - 2, bar), (ew - 20, bar + T * .88), (S * .6, bar + T * .88)])

    # f, t : traverse à hauteur d'x
    i = new("f"); i.stem(90, 0, X + 60, head=False)
    i.brush([((90 + S / 2, X - 20), (90 + S / 2, ASC - 40), (90 + S * .9, ASC + o - T * .5), (90 + S + 138, ASC - T * .62))], [S, S, S * .86, T * 1.04, T * (1.25 - .15 * fat)])
    i.poly([(12, X - T), (90 + S + 120, X - T), (90 + S + 132, X), (12, X)])
    i = new("t"); i.poly([(80, 110), (80 + S, 110), (80 + S, X + 150), (80 + S * .6, X + 128), (80, X - 10)])
    i.brush([((80 + S / 2, 150), (80 + S / 2, 20), (80 + S * .95, -o + T * .5), (80 + S + 128, 22 + T * .5))], [S, S, S * .84, T * 1.05, T * 1.05])
    i.poly([(6, X - T), (80 + S + 122, X - T), (80 + S + 134, X), (22, X)])

    def cap(ch, y0, y1, narrow=0.95):
        """Une capitale épaissie puis réduite : mêmes courbes, même graisse que les autres minuscules."""
        m = caps[ch]
        ys, xs = np.flatnonzero(m.any(1)), np.flatnonzero(m.any(0))
        m = m[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1].astype(np.float32)
        h = round((y1 - y0) * K)
        w = round(m.shape[1] * h / m.shape[0] * narrow)
        i = new(ch.lower())
        top = round((TOP - y1) * K)
        i.m[top:top + h, LEFT * K:LEFT * K + w] = cv2.resize(m, (w, h), interpolation=cv2.INTER_AREA) > 0.5
        return i, w / K
    for ch in "COS":
        cap(ch, -o, X + o)
    for ch in "VW":
        cap(ch, -o, X)
    for ch in "XZ":
        cap(ch, 0, X)
    i, w = cap("K", -28, X)             # la queue du K passe un peu sous la ligne
    i.m[:, :int((LEFT + F + S + 6) * K)] = 0
    i.stem(F, 0, ASC)
    i, w = cap("V", -o, X, 0.97)        # y : un v dont la jambe droite descend
    a = w * 0.5
    i.brush([((w * .70, 190), (w * .62, 20), (a - 10, DESC + 20), (a - 150, DESC + T * .55))], [S * .7, S * .8, S * .8, T * 1.02, T * 1.1])
    out["y"] = out["v"]
    cap("V", -o, X)

    # ligatures
    def glue(a, b, x):
        i = Ink(fat)
        i.m |= a.m | np.roll(b.m, int(round(x * K)), 1)
        return i
    edge = lambda i: np.flatnonzero(i.m.any(0))[-1] / K - LEFT
    out["œ"] = glue(out["o"], out["e"], edge(out["o"]) - S * .92)
    out["æ"] = glue(out["a"], out["e"], aw - S)
    return {c: (i.sharp(), TOP * K) for c, i in out.items()}


# blanc à gauche et à droite : un empattement porte déjà le sien
SIDES = {c: (16, 16) for c in "hiılmn"}
SIDES.update({c: (28, 28) for c in "oœ"}, a=(26, 6), b=(16, 28), c=(28, 14), d=(28, 16), e=(28, 22), f=(8, -14), g=(28, 24),
             j=(-96, 26), k=(16, 10), p=(16, 28), q=(28, 16), r=(16, -6), s=(28, 26), t=(8, 8), u=(16, 16), v=(4, 4),
             w=(4, 4), x=(8, 8), y=(4, 4), z=(18, 18), æ=(26, 22))
