"""Fabrique fonts/luxeria-{400,700}.woff2 à partir de l'alphabet dessiné (alphabet.png).

    pip install fonttools brotli opencv-python-headless numpy potracer
    python tools/font/build.py

Capitales, chiffres et signes sont vectorisés depuis l'image ; les minuscules sont
dessinées dans minuscules.py, d'après ces capitales ; accents et quelques signes absents de l'image sont construits.

Le jeu se lit en petit sur un décor coloré : le dessin y est resserré (NARROW), épaissi
(BOLD), sans étoile dans le O et avec des queues courtes (TAIL). Le logo garde le dessin
d'origine et ses petites capitales, dans fonts/luxeria-logo.woff2 (les seules lettres de « Luxeria »).
"""
import os
import cv2
import numpy as np
import potrace
import minuscules
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "fonts")
UP = 12                 # agrandissement avant vectorisation
CAP = 700               # hauteur des capitales (1000 unités par em)
PX = CAP / 39.0         # unités par pixel de l'image
U = PX / UP             # unités par pixel agrandi
SMALL = 0.82            # taille des petites capitales
PAD = 6
NARROW = 0.87           # largeur des lettres du jeu
BOLD = {400: 15, 700: 36}   # trait ajouté de chaque côté, en unités
TAIL = {"R": 0.3, "K": 0.35, "Q": 0.45}     # part gardée de la queue qui dépasse

# rangée : haut, bas, ligne de base (pixels de l'image), signes de gauche à droite
ROWS = [
    (4, 59, 51.6, "ABCDEFGHIJKLM"),
    (68, 124, 116.6, "NOPQRSTUVWXYZ"),
    (134, 186, 181.4, "0123456789"),
    (192, 251, 240.6, ["!", "?", ".", ",", ":", ";", "’", "”", "”", None, None, "•", "–", "_",
                       "(", ")", "[", "]", "{", "}", "+", "−", "×", "÷", "=", "≈", "<", ">"]),
]


def cut():
    """Isole chaque signe : {signe: (masque flou agrandi, ligne de base dans ce masque)}."""
    g = cv2.imread(os.path.join(HERE, "alphabet.png"))[:, :, 1].astype(np.float32)
    out = {}
    for top, bot, base, names in ROWS:
        ink = (g[top:bot] > 75).any(0)
        edges = np.flatnonzero(np.diff(np.concatenate([[0], ink.astype(int), [0]])))
        runs = list(zip(edges[::2], edges[1::2]))
        assert len(runs) == len(names), (top, len(runs), len(names))
        for i, name in enumerate(names):
            if name is None or name in out:
                continue
            a, b = runs[i][0], runs[i + 1 if name == "”" else i][1]
            c = g[top:bot, a:b]
            c = np.pad(c, PAD, constant_values=10)
            # le texte est dégradé : on rapporte chaque pixel à la clarté du trait voisin
            peak = cv2.GaussianBlur(cv2.dilate(c, np.ones((7, 7))), (0, 0), 2)
            c = np.clip((c - 12) / (np.maximum(peak, 95) - 12), 0, 1)
            if name == "_":
                c[: c.shape[0] - PAD - 8] = 0
            if name == "0":
                c[PAD + 14:-PAD - 14, PAD + 11:-PAD - 11] = 0
            big = cv2.resize(c, None, fx=UP, fy=UP, interpolation=cv2.INTER_CUBIC)
            big = cv2.GaussianBlur(big, (0, 0), UP * 0.45)
            out[name] = (big > 0.5, (base - top + PAD) * UP)
    return out


def clean(mask, keep=0.006):
    n, lab, st, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8))
    floor = keep * max(st[1:, 4].max(), 1)
    return np.isin(lab, [i for i in range(1, n) if st[i, 4] > floor])


def grow(mask, units):
    r = int(round(abs(units) / U))
    if not r:
        return mask
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    return cv2.dilate(mask.astype(np.uint8), k) > 0


def squeeze(mask, ch):
    """Resserre une lettre et raccourcit la queue qui dépasse à droite."""
    g = mask.astype(np.float32)
    h, w = g.shape
    x0, x1 = np.flatnonzero(mask.any(0))[[0, -1]]
    ys = np.flatnonzero(mask.any(1))
    stop = x1
    if ch in TAIL:          # bord droit du haut de la lettre
        stop = np.flatnonzero(mask[:ys[0] + int((ys[-1] - ys[0]) * (0.8 if ch == "Q" else 0.5))].any(0))[-1]
    k = TAIL.get(ch, 1)
    xs = np.arange(w, dtype=np.float32)
    edge = x0 + (stop - x0) * NARROW
    src = np.where(xs < edge, x0 + (xs - x0) / NARROW, stop + (xs - edge) / (NARROW * k))
    my = np.repeat(np.arange(h, dtype=np.float32)[:, None], w, 1)
    return cv2.remap(g, np.repeat(src[None].astype(np.float32), h, 0), my, cv2.INTER_LINEAR, borderValue=0) > 0.5


def trace(mask, base, unit=U):
    """Contours en unités de police, bord gauche à x = 0 : [(départ, [(c1, c2, fin)…])…]."""
    x0 = np.flatnonzero(mask.any(0))[0]
    p = lambda q: ((q.x - x0) * unit, (base - q.y) * unit)
    res = []
    for cv in potrace.Bitmap(~mask).trace(turdsize=60, alphamax=1.0, opttolerance=0.6):
        cur, segs = cv.start_point, []
        for s in cv.segments:
            segs.append((p(s.c),) if s.is_corner else (p(s.c1), p(s.c2)))
            segs[-1] += (p(s.end_point),)
        res.append((p(cur), segs))
    return res


def poly(*pts):
    return (pts[0], [(q,) for q in pts[1:]])


def ellipse(cx, cy, rx, ry=None):
    ry = ry or rx
    k = 0.5523
    return ((cx + rx, cy), [
        ((cx + rx, cy - k * ry), (cx + k * rx, cy - ry), (cx, cy - ry)),
        ((cx - k * rx, cy - ry), (cx - rx, cy - k * ry), (cx - rx, cy)),
        ((cx - rx, cy + k * ry), (cx - k * rx, cy + ry), (cx, cy + ry)),
        ((cx + k * rx, cy + ry), (cx + rx, cy + k * ry), (cx + rx, cy))])


def move(cs, dx=0, dy=0, s=1.0):
    f = lambda q: (q[0] * s + dx, q[1] * s + dy)
    return [(f(a), [tuple(f(q) for q in seg) for seg in segs]) for a, segs in cs]


def width(cs):
    return max(q[0] for a, segs in cs for q in [a] + [s[-1] for s in segs])


def accents(w):
    """Accents centrés sur x = 0, posés à y = 0 ; w est l'épaisseur du trait."""
    t = w * 0.55
    ac = [poly((-50, 0), (30, 165), (30 + w * 1.15, 140), (-50 + t, 0))]
    gr = [poly((50, 0), (50 - t, 0), (-30 - w * 1.15, 140), (-30, 165))]
    ci = [poly((-105, 0), (-w * .45, 150), (w * .45, 150), (105, 0), (105 - t, 0), (0, 85), (-105 + t, 0))]
    r = w * 0.62
    gap = r + 24
    di = [ellipse(-gap, 70, r), ellipse(gap, 70, r)]
    ti = [poly((-120, 30), (-70, 110), (-20, 105), (40, 70), (75, 75), (105, 120), (120, 105),
               (75, 25), (30, 20), (-35, 55), (-70, 60), (-105, 15))]
    return {"\u0301": ac, "\u0300": gr, "\u0302": ci, "\u0308": di, "\u0303": ti}


ACCENTED = {
    "A": "ÀÁÂÄÃ", "E": "ÈÉÊË", "I": "ÌÍÎÏ", "O": "ÒÓÔÖÕ", "U": "ÙÚÛÜ", "Y": "ÝŸ", "N": "Ñ", "C": "Ç",
}


def build(weight, logo=False):
    import unicodedata
    bold = 17 if logo else BOLD[weight]
    raw = {k: (clean(m), b) for k, (m, b) in cut().items()}
    if not logo:
        raw["O"] = (clean(raw["O"][0], 0.2), raw["O"][1])
        raw = {k: (squeeze(m, k) if k.isalnum() else m, b) for k, (m, b) in raw.items()}
    stroke = 84 + 2 * bold
    glyphs = {}     # caractère -> (contours, chasse)

    def put(ch, cs, side=34, adv=None):
        w = width(cs)
        glyphs[ch] = (move(cs, side if adv is None else (adv - w) / 2), adv or w + 2 * side)

    plain_o = clean(raw["O"][0], 0.2)       # O sans étoile, pour les minuscules

    def oe():
        (o, b), (e, be) = (plain_o, raw["O"][1]), raw["E"]
        # même ligne de base que le O
        e = np.roll(e, int(round(b - be)), axis=0)
        n = max(o.shape[0], e.shape[0])
        o, e = (np.pad(m, ((0, n - m.shape[0]), (0, 0))) for m in (o, e))
        xs, xe = np.flatnonzero(o.any(0)), np.flatnonzero(e.any(0))
        lap = int(150 / U)
        c = np.zeros((o.shape[0], xs[-1] + e.shape[1]), bool)
        c[:, :o.shape[1]] |= o
        start = xs[-1] - lap
        src = e[:, xe[0]:]
        part = c[:, start:start + src.shape[1]]
        part |= src[:, :part.shape[1]]
        return c, b
    raw["Œ"] = oe()

    side = 34 if logo else 27
    sides = dict.fromkeys("AVWXYT", 12 if logo else 8)
    for ch, (m, b) in raw.items():
        if ch.isdigit():
            put(ch, trace(grow(m, bold), b), adv=620 if logo else 585)
        elif not ch.isalpha():
            put(ch, trace(grow(m, bold), b), 45)
        else:
            put(ch, trace(grow(m, bold), b), sides.get(ch, side))
            if not logo:
                continue
            # petites capitales du logo : trait épaissi pour garder la même graisse que les capitales
            low = plain_o if ch == "O" else m
            cs = trace(grow(low, (bold + 8) / SMALL), b)
            put(ch.lower(), move(cs, s=SMALL), sides.get(ch, side) * 0.85)

    if not logo:
        fat = (weight - 400) / 300
        caps = {c: grow(raw[c][0], 29 + 24 * fat) for c in "COSVWXZK"}
        for ch, (m, b) in minuscules.draw(fat, caps).items():
            cs = trace(m, b, 1 / minuscules.K)
            l, r = minuscules.SIDES[ch]
            glyphs[ch] = (move(cs, l), l + width(cs) + r)

    low = CAP * SMALL if logo else minuscules.X + 10
    acc = accents(stroke * 0.86)
    for up, chars in ACCENTED.items():
        for c in chars:
            for ch, src, top, s in ((c, up, CAP + 45, 1.0), (c.lower(), up.lower(), low + 45, 0.9)):
                cs, adv = glyphs["ı" if src == "i" and not logo else src]
                mark = unicodedata.normalize("NFD", c)[1]
                if mark == "\u0327":
                    x = adv * 0.55
                    extra = [poly((x - 12, 8), (x + 32, 8), (x + 22, -45), (x + 75, -75), (x + 78, -130),
                                  (x + 30, -178), (x - 55, -185), (x - 60, -158), (x - 5, -145),
                                  (x + 8, -112), (x - 32, -78))]
                else:
                    extra = move(acc[mark], adv / 2, top, s)
                glyphs[ch] = (cs + extra, adv)

    # signes absents de l'image
    h = stroke * 0.72
    bar = lambda x, y, w, t=h: poly((x, y - t / 2), (x, y + t / 2), (x + w, y + t / 2), (x + w, y - t / 2))
    slash = lambda x: poly((x, -90), (x + 290, 790), (x + 290 + h, 790), (x + h, -90))
    put("/", [slash(0)], 25)
    put("\\", [poly((0, 790), (h, 790), (290 + h, -90), (290, -90))], 25)
    put("|", [poly((0, -150), (0, 830), (h, 830), (h, -150))], 80)
    put("-", [bar(0, 265, 250)], 45)
    put("—", [bar(0, 265, 760)], 40)
    put("…", sum((move(glyphs["."][0], i * 215) for i in range(3)), []), 0)
    glyphs["·"] = (move(glyphs["."][0], 0, 270), glyphs["."][1])
    put("°", [ellipse(130, 580, 130), ellipse(130, 580, 130 - h)[:1] + (ellipse(130, 580, 130 - h)[1],)], 40)
    chev = lambda x, d: poly(*[(x + (q if d < 0 else 190 - q), y) for q, y in
                               ((0, 265), (135, 470), (190, 470), (72, 265), (190, 60), (135, 60))][::(-1 if d < 0 else 1)])
    put("‹", [chev(0, -1)], 45)
    put("›", [chev(0, 1)], 45)
    put("«", [chev(0, -1), chev(170, -1)], 45)
    put("»", [chev(0, 1), chev(170, 1)], 45)
    tick = lambda x: poly((x, 720), (x + stroke, 720), (x + stroke * .7, 470), (x + stroke * .3, 470))
    put("'", [tick(0)], 45)
    put('"', [tick(0), tick(stroke + 75)], 45)
    z = grow(raw["0"][0], bold + 26)
    z = move(trace(z, raw["0"][1]), s=0.52)
    zw = width(z)
    put("%", move(z, 0, 335) + [((q[0] + zw * .62, q[1]), [tuple((r[0] + zw * .62, r[1]) for r in s) for s in g2])
                                for q, g2 in [slash(0)]] + move(z, zw * .62 + 290 + h - zw * .35, 0), 35)
    glyphs["‘"] = glyphs["’"]
    glyphs["“"] = glyphs["”"]
    glyphs[" "] = ([], 250 if logo else 235)
    glyphs["\u00a0"] = ([], 250)
    glyphs["\u202f"] = ([], 150)

    # trou du ° : sens inverse du contour extérieur
    cs, adv = glyphs["°"]
    a, segs = cs[1]
    pts, prev = [], a
    for s in segs:
        pts.append((prev, s)); prev = s[-1]
    glyphs["°"] = ([cs[0], (a, [(s[1], s[0], p) for p, s in reversed(pts)])], adv)

    if logo:
        glyphs = {c: glyphs[c] for c in set("LUXERIAluxeria ")}

    names, cmap, glyf, metrics = [".notdef"], {}, {}, {}
    pen = TTGlyphPen(None)
    glyf[".notdef"] = pen.glyph()
    metrics[".notdef"] = (500, 0)
    for ch, (cs, adv) in sorted(glyphs.items()):
        n = "uni%04X" % ord(ch)
        names.append(n)
        cmap[ord(ch)] = n
        tt = TTGlyphPen(None)
        pen = Cu2QuPen(tt, max_err=1.0)
        for a, segs in cs:
            pen.moveTo(a)
            for s in segs:
                if len(s) == 3:
                    pen.curveTo(*s)
                else:
                    for q in s:
                        pen.lineTo(q)
            pen.closePath()
        glyf[n] = tt.glyph()
        metrics[n] = (int(round(adv)), 0)

    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyf)
    metrics = {n: (adv, getattr(glyf[n], "xMin", 0) if glyf[n].numberOfContours else 0)
               for n, (adv, _) in metrics.items()}
    for n in names:
        glyf[n].recalcBounds(fb.font["glyf"])
        metrics[n] = (metrics[n][0], glyf[n].xMin if glyf[n].numberOfContours else 0)
    fb.setupHorizontalMetrics(metrics)
    # même hauteur de ligne pour tous ; celle du jeu laisse la place aux queues de g, j, p, q et y
    up, down = (960, -260) if logo else (925, -295)
    fb.setupHorizontalHeader(ascent=up, descent=down)
    style = "Bold" if weight == 700 else "Regular"
    fb.setupNameTable({"familyName": "Luxeria", "styleName": style, "uniqueFontIdentifier": "Luxeria-" + style,
                       "fullName": "Luxeria " + style, "psName": "Luxeria-" + style, "version": "Version 1.0"})
    fb.setupOS2(sTypoAscender=up, sTypoDescender=down, sTypoLineGap=0, usWinAscent=1000, usWinDescent=-down + 20,
                sCapHeight=CAP, sxHeight=int(CAP * SMALL) if logo else minuscules.X, usWeightClass=weight)
    fb.setupPost()
    # crénage des paires les plus ouvertes
    kern = {}
    for pair, v in {"AV": -80, "VA": -80, "AT": -60, "TA": -60, "AY": -70, "YA": -70, "LT": -70, "LV": -70,
                    "LY": -70, "PA": -60, "FA": -50, "AW": -55, "WA": -55, "TO": -20, "OV": -20, "RV": -25}.items():
        kern[pair] = v
        if logo:
            kern[pair[0] + pair[1].lower()] = kern[pair.lower()] = v
    # la queue de R, K et Q passe sous la lettre suivante
    for l, v in (("R", -70), ("K", -45), ("Q", -45)) if logo else (("R", -30), ("K", -25), ("Q", -30)):
        for r in "ABCDEFGHIKLMNOPRSTUXZŒÉÈÊËÀÂÎÏÔÙÛÜ":
            kern[l + r] = v
            kern[l + r.lower()] = v
            if logo:
                kern[l.lower() + r.lower()] = v
    if not logo:
        rounds, marked = "aceoqdgœæç", "éèêëàâô"
        for l, v in (("T", -70), ("V", -60), ("Y", -75), ("W", -45), ("P", -25), ("F", -25)):
            for r in rounds + "s":
                kern[l + r] = v
            for r in marked:
                kern[l + r] = v // 2
        for l in "TVY":
            for r in "uyrnmpvwxz":
                kern[l + r] = -35
        for l in "ALK":
            for r in "vwy":
                kern[l + r] = -35
        for l in "TVYWPFvwyr":
            for r in ".,…":
                kern[l + r] = -60
        for l in "vwyrk":
            for r in rounds + marked:
                kern[l + r] = -10
    kern = ["pos uni%04X uni%04X %d;" % (ord(p[0]), ord(p[1]), v) for p, v in kern.items()]
    if logo:
        kern = [k for k in kern if all(chr(int(u[3:], 16)) in glyphs for u in k.split()[1:3])]
    addOpenTypeFeaturesFromString(fb.font, "languagesystem DFLT dflt; languagesystem latn dflt;"
                                  "feature kern {%s} kern;" % " ".join(kern))
    fb.font.flavor = "woff2"
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, "luxeria-logo.woff2" if logo else "luxeria-%d.woff2" % weight)
    fb.save(path)
    print(path, len(names), "signes", os.path.getsize(path), "octets")


if __name__ == "__main__":
    build(400)
    build(700)
    build(700, logo=True)
