"""Les onze lieux de la carte, exécutés par carte.py (mêmes noms)."""
# ---- 1. île du volcan
V = Lieu(AT["volcan"], r=15, y=9.2); a, b, c = volcan(R, 15, 19, 3.7); V(a); V(b, couche="lave"); V(c, couche="lave")
for x, y, z, r in ((.5, 23, -1, 2.0), (1.6, 26, -2, 2.7), (3.6, 29.4, -3, 3.5), (6.6, 32.6, -4.4, 4.3)): V(Piece(boule(1)[0] * r * [1.15, .85, 1] * (1 + R.uniform(-.1, .1, (42, 1))), boule(1)[1], lin(0x8a7c94)).eclate(), x, z, y)
pose(totem(R, 1.35), 205, 196, .15, r=3); pose(totem(R, 1.0), 232, 208, -.1, r=2); pose(totem(R, .8), 180, 200, .3, r=2)
for px, py in ((300,205),(318,215),(330,202),(345,216),(312,192)): pose(hutte(R), px, py, R.uniform(-.5, .5), 1.2, r=2.6)
T = Lieu(U((370, 138)), r=7, ry=-.3)                                                        # temple à degrés
for i in range(5): T(bloc(10 - i * 1.7, 1.25, 10 - i * 1.7, lin(0x9a9078) * (1 - .04 * (i % 2)), .12), y=i * 1.2); T(bloc(2.0, 1.25, 1.0, 0xb8ac90, .08), z=5.3 - i * .85, y=i * 1.2)
T(groupe(bloc(2.4, 2.0, 2.2, 0xa89c80, .1), bloc(3.0, .5, 2.8, 0x5f9a40, .1).pose((0, 2.0, 0)), bloc(.8, 1.3, .1, 0xff9a3a, .02, w=.7).pose((0, 0, 1.1))), y=6.0)
cascade_cote(262, 200, 3.4); cascade_cote(345, 205, 2.2)

# ---- 2. monts de glace
for px, py, h, r in ((945,128,44,15),(772,140,31,12.5),(1062,134,33,11.5),(1124,158,24,9),(868,118,27,10.5),(700,150,21,9),(1186,172,20,8),(1012,100,26,10),(830,102,20,9),(640,160,15,7),(1238,188,13,6),(735,112,16,8),(1100,118,18,8),(575,172,11,5.5),(770,196,12,5.5),(1088,202,11,5),(1142,206,10,4.5),(700,200,9,4.6),(880,196,11,5),(1000,190,10,4.6),(1190,214,8,4),(520,180,8,4.4),(825,176,11,5.2),(640,198,7,3.6),(905,168,13,5.5),(1035,176,12,5)):
    x, z = U((px, py)); M.ajoute(pic(R, r, h, 0x62759a if h > 18 else 0x74879f, n=7 if h > 25 else 6 if h > 14 else 5), at=(x, sol(x, z) - 1.2, z), ry=R.uniform(0, 6)); PRIS.append((x, z, r * .9))
for px, py, r, h in ((590,82,7.5,13),(524,112,5.6,10),(694,42,5.4,11),(1222,62,6.4,13),(1300,120,4,7),(640,64,1.8,3.5),(1150,48,1.9,4),(556,58,1.4,3),(1264,30,1.5,3),(1180,30,2.6,5.4)): x, z = U((px, py)); M.ajoute(ilot_gele(R, r, h), at=(x, 19 + R.uniform(-2, 3), z), ry=R.uniform(0, 6))
F = Lieu(U((960, 212)), r=6)                                                               # fort des neiges
for x, z, r, h in ((-4, 0, 1.3, 7), (4, 0, 1.3, 7.6), (0, -2.5, 1.8, 11), (-2, 2.2, 1.0, 5), (2, 2.2, 1.0, 5)): F(tourelle(R, r, h, 0xb9c6dc, 0x5a86c8, 9, 0xdfeeff, 2, 4), x, z)
F(rempart(R, 8, 4, 1.2, 0xb9c6dc, None, False), 0, 0); F(bloc(5, 5, 4, 0xa9b8d2, .1), 0, -2)
for i in range(34): px = R.uniform(470, 1230); py = R.uniform(150, 222); x, z = U((px, py)); M.ajoute(cristaux(R, R.uniform(1.5, 4), 0x8fd4ff, 4, .10), at=(x, sol(x, z), z), ry=R.uniform(0, 6))
for px in (1030, 800, 720, 880, 640): x, z = U((px, 232 if px != 640 else 214)); chute(x, z + 1.4, 0, 1, 10.6, 5.1, 3.4 if px == 1030 else 1.8)

# ---- 3. cité engloutie
C = Lieu(AT["cite"], 0, r=0); mur, nuit, lum = lin(0x2b6c7e), lin(0x1a4c5e), 0x3ff5ea
C(tour([(27, -3), (26.4, .5), (25.8, .9)], 40, [nuit, mur], jit=.1, rnd=R)); C(tour([(18, 0), (17.6, 2.4), (17.2, 2.9)], 32, [nuit * 1.1, mur * 1.2], jit=.1, rnd=R)); C(tour([(10.5, 2), (10.2, 5.0), (9.8, 5.5)], 24, [mur * .9, mur * 1.3], jit=.1, rnd=R))
for r, y, n in ((26.5, .9, 40), (17.9, 2.9, 32), (10.4, 5.5, 24)):
    C(groupe(*[bloc(TAU * r / n * .9, .7, .5, mur * R.uniform(1.1, 1.5), .06).pose((math.sin(a) * (r - .5), y, math.cos(a) * (r - .5)), a) for a in np.arange(n) / n * TAU if abs(((a + math.pi) % TAU) - math.pi) > .16])); C(tour([(r + .18, y - .5), (r + .18, y - .28)], n, lum, bouche=False, w=.55))
for a in np.arange(0, TAU, TAU / 16):                                                        # arcades sous l'eau claire
    C(groupe(bloc(1.5, 3.2, .3, lum, .1, w=.22).pose((0, .2, 0)), bloc(.6, 4.2, .9, mur * 1.3, .08).pose((1.2, -.6, 0)), bloc(.6, 4.2, .9, mur * 1.3, .08).pose((-1.2, -.6, 0))).pose((0, 0, 17.9)), ry=a + .1, y=-.5)
C(fleche(R, 3.2, 22, 0x28687a, 0x12384c, n=8), 0, -2, 5.4)
for i, a in enumerate(np.arange(8) / 8 * TAU + .2): C(fleche(R, 1.7, 13 + 3 * (i % 2), 0x235f70, 0x143f54), math.sin(a) * 6.4, math.cos(a) * 6.2 - 1.5, 5.4)
for i, a in enumerate(np.arange(13) / 13 * TAU + .1):
    if abs(a - math.pi * 0) > .3: C(fleche(R, 1.5, R.uniform(8, 13), 0x1f5868, 0x12384a), math.sin(a) * 13.8, math.cos(a) * 13.8, 2.9)
for i, a in enumerate(np.arange(21) / 21 * TAU):
    if min(a, TAU - a) > .35: C(fleche(R, 1.25, R.uniform(5, 9), 0x1c4f5e, 0x113444) if i % 3 else groupe(tour([(2.1, 0), (2.0, 2.6)], 10, mur), dome(2.1, 0x2a8a96, lum and 0x3aa0aa).pose((0, 2.6, 0)), *[bloc(.5, 1.5, .1, lum, .02, w=.5).pose((math.sin(t) * 1.98, .6, math.cos(t) * 1.98), t) for t in np.arange(5) / 5 * TAU]), math.sin(a) * 22.2, math.cos(a) * 22.2, .9)
for r, y, n in ((24.4, .9, 46), (20, .9, 34), (15.9, 2.9, 30), (11.7, 2.9, 20)):                # quartiers serrés entre les flèches
    for i in range(n):
        a = (i + R.uniform(-.2, .2)) / n * TAU; h = R.uniform(1.2, 3.6); l, p = R.uniform(1.3, 2.1), R.uniform(1.2, 1.9)
        if min(a, TAU - a) < .24 and r > 15: continue
        C(groupe(bloc(l, h, p, mur * R.uniform(.75, 1.2), .05), *([comble(R, l, p, h, p * .8, 0x12384a, 3, 3, mur)] if i % 2 else [bloc(l * 1.12, .2, p * 1.12, mur * 1.4, .04).pose((0, h, 0)), tour([(.34, 0), (.01, 1.3)], 4, 0x12384a).pose((0, h + .2, 0))]), *[bloc(.26, .5, .08, lum, .02, w=.55).pose((u * l * .26, h * .42, p / 2)) for u in (-1, 1) if R.random() < .8]), math.sin(a) * r, math.cos(a) * r, y, a)
C(groupe(bloc(9, 1.0, 4, mur * 1.1, .12), bloc(7, 1.0, 3, mur * 1.3, .12).pose((0, 1, 0))), 0, 20.5, .8); C(trident(.95), 0, 20.5, 2.6)
for s in (-1, 1): C(colonne(R, 5, .55, mur * 1.5, 8), s * 4, 20.5, 1.6); C(cristaux(R, 2.2, 0x4ff5ea, 4, .6), s * 4, 20.5, 7.6)
def viaduc(a, b, y, c, large=2.2):
    """Pont sur arches entre deux points du sol."""
    a, b = np.asarray(a, float), np.asarray(b, float); d = b - a; l = np.hypot(*d); n = max(2, int(l / 4)); ry = math.atan2(d[0], d[1]); c = lin(c)
    for i in range(n): p = a + d * (i + .5) / n; M.ajoute(groupe(bloc(large, .6, l / n + .05, c, .06), *[bloc(.3, .6, l / n * .92, c * 1.15, .05).pose((s * large / 2, .55, 0)) for s in (-1, 1)], bloc(large * .8, y + 2, 1.0, c * .8, .08).pose((0, -y - 2, l / n / 2)), bloc(large * .8, .9, 1.9, c * .9, .2).pose((0, -.8, l / n / 2)), bloc(.3, 1.0, .3, lum, .05, w=.5).pose((large / 2, 1.1, 0))), at=(p[0], y, p[1]), ry=ry)
viaduc(AT["cite"] + [25, 2], U((396, 400)), 4.6, 0x8a7a68); viaduc(AT["cite"] + [-22, 15], U((88, 470)), 2.6, 0x3a7a88); viaduc(AT["cite"] + [12, 24], U((300, 540)), 3.6, 0x8a7a68)

# ---- 4. forêt de l'arbre géant
def grand_tronc(r, h, n=22, lobes=7):
    c = lin(0x7a5638); a = np.arange(n) / n * TAU; V, K = [], []; Y = np.r_[0, .4, 1, 2, 3.4, 5.4, 8, 11, h]
    for q in Y: l = (.5 + .5 * np.cos(lobes * a + math.pi)) ** 1.5; rr = r * (1 - .40 * q / h) * (1 + 1.9 * np.exp(-q / (.8 * r)) * (.15 + l)) * R.uniform(.95, 1.05, n); V.append(np.c_[np.sin(a + q * .035) * rr, np.full(n, q - .6), np.cos(a + q * .035) * rr]); K.append(c * (.55 + .7 * l)[:, None] * (.75 + .25 * min(1, q / 3)))
    V, K = np.concatenate(V), np.concatenate(K); j = np.roll(np.arange(n), -1); F = [np.stack(q, 1) for i in range(len(Y) - 1) for q in ((i * n + np.arange(n), i * n + j, (i + 1) * n + j), (i * n + np.arange(n), (i + 1) * n + j, (i + 1) * n + np.arange(n)))]; return Piece(V, np.concatenate(F), K).eclate()
A = Lieu(AT["arbre"], r=11); A(grand_tronc(3.4, 15))
for i in range(15): a = i * 2.4; k = 13 * (1 - .55 * i / 15); y = 14.5 + 7.5 * i / 15 + 1.4 * (i % 2); A(tube([[0, 11, 0], [math.sin(a) * k * .4, 12.5 + i * .25, math.cos(a) * k * .4], [math.sin(a) * k, y, math.cos(a) * k]], [1.3, .9, .35], 7, 0x74523a)); A(feuilles(R, (0, 0, 0), 5.2 * R.uniform(.85, 1.1), [0x3f8a38, 0x4f9a3e, 0x357a38, 0x62a844][i % 4], 120, .26, .66, noyau=2, w=.25), math.sin(a) * k, math.cos(a) * k, y + 1.5, couche="feuille")
A(feuilles(R, (0, 0, 0), 6.4, 0x68ae48, 150, .24, .66, noyau=2, w=.25), 0, 0, 24.5, couche="feuille")
for i in range(8): a = .75 + i / 7 * (TAU - 1.5); n = 7; A(tube([[math.sin(a + .25 * math.sin(u * 5)) * (3 + 8 * u), 1.6 * (1 - u) ** 2 - .2 + .5 * math.sin(u * 7) * (1 - u), math.cos(a + .25 * math.sin(u * 5)) * (3 + 8 * u)] for u in np.linspace(0, 1, n)], np.linspace(1.0, .2, n), 6, 0x6b4a30))
q = [bloc(.62, .62, .6, 0x8fffb0, .08, w=.9).pose((math.sin(t) * 2.1, 2.5 + math.cos(t) * 2.3, 0), rz=-t) for t in np.arange(16) / 16 * TAU]; A(groupe(*q, tour([(1.95, 0), (1.95, .1)], 16, 0x3affa0, w=.55).pose((0, 2.5, -.2), rx=math.pi / 2)), 0, 5.6, .2); A(bloc(5.4, .5, 3.0, 0xa8a08c, .08), 0, 7.0, -.3); A(bloc(6.6, .5, 3.6, 0x989080, .08), 0, 8.0, -.7)
for a in (-1.6, -1.15, -.7, .7, 1.15, 1.6): A(groupe(bloc(1.1, R.uniform(2.6, 4), .8, 0x8f9a8a, .12), bloc(.5, .5, .1, 0x7dffb0, .04, w=.8).pose((0, 1.5, .42), rz=.78)), math.sin(a) * 11, math.cos(a) * 11, -.3, a)
for i in range(16): a = i * 2.4; k = R.uniform(4, 11); y = R.uniform(9, 14); A(groupe(tube([[0, .6, 0], [0, 3, 0]], .05, 4, 0x4a3626), bloc(.5, .7, .5, 0xffd060, .08, w=.9)), math.sin(a) * k, math.cos(a) * k, y)
for px, py, h, r in ((462,440,9,3),(446,416,6.5,2.4),(486,476,11,3.3),(512,470,8,2.6),(700,372,7,2.4),(722,386,9,2.8),(580,590,8,2.8),(620,556,7,2.4),(452,472,7,2.5),(520,300,6,2.2),(640,300,6.5,2.2),(498,250,7,2.4),(604,250,6,2.2)): pose(pic(R, r, h, 0x7a7690, 0x8f8ba4, 4, .5), px, py, R.uniform(0, 6), dy=-.6, r=r)
def champignon(c, e=1.0): return groupe(tour([(.34, 0), (.24, 1.2)], 7, 0xf2e6d0), tour([(.5, 1.05), (1.25, 1.1), (1.05, 1.6), (.5, 1.95), (.05, 2.05)], 9, [0xffe0c0, c, c, c], w=.10)).pose(e=e)
for i in range(26): x, z = AT["arbre"] + R.normal(0, 13, 2); pose_ok = np.hypot(x - AT["arbre"][0], z - AT["arbre"][1]) > 9 and ou(x, z) == "foret"; pose_ok and M.ajoute(champignon([0xe0503a, 0xb04ad0, 0xf08a3a][i % 3], R.uniform(.7, 1.35)), at=(x, sol(x, z), z)); PRIS.append((x, z, 1.9))
for px, py in ((430,352),(446,362),(420,372),(610,392),(626,384)): pose(maison(R, 2.6, 2.2, 1.6, 0x4f7a3a, 0xd8c8a0, 0x6b4a2e), px, py, R.uniform(-.6, .6), 1.15, r=2.6)

# ---- 5. royaume violet
K = Lieu(AT["royaume"], HT + .8, r=23.5); CREME, MARBRE, VIO = lin(0xddd0e6), lin(0xece2f2), (0x6a3fc0, 0x7c4bd0, 0x5a3aae, 0x8f55d8)
def enceinte(r, n, h, rt, ht, porte=True, y=0.0, k=CREME):
    for i in range(n):
        a = (i + .5) / n * TAU
        if porte and (i == 0 or i == n - 1): K(tourelle(R, rt * 1.25, ht * 1.3, k, VIO[0], 10, 0xf0b840, 2, 5), math.sin(a) * r, math.cos(a) * r, y); 
        else: K(tourelle(R, rt, ht, k * R.uniform(.94, 1.04), VIO[i % 4], 9, 0xf0b840, 2, 4), math.sin(a) * r, math.cos(a) * r, y)
        b = (i + 1) / n * TAU; l = 2 * r * math.sin(math.pi / n)
        if porte and i == n - 1: K(groupe(arche(R, 2.6, 2.4, 2.0, MARBRE, 9, 0xf0b840), bloc(2.7, 3.6, .1, 0xffb75a, .02, w=.4).pose((0, 0, -.5)), bloc(l - 2, 2.2, 1.8, k, .08).pose((0, 4.6, 0)), creneaux(l - 2, 1.9, k).pose((0, 6.8, 0))), 0, r * math.cos(math.pi / n), y)
        else: K(rempart(R, l, h, 1.5, k * .95, 0x6a3fc0, False), math.sin(b) * r * math.cos(math.pi / n), math.cos(b) * r * math.cos(math.pi / n), y, b)
enceinte(22, 14, 4.6, 1.35, 7); K(tour([(13.4, 0), (12.8, 3.4)], 24, CREME * .8, jit=.08, rnd=R)); enceinte(12.4, 10, 3.2, 1.1, 5.6, True, 3.4)
K(escalier(4.2, 3.4, 5.0, 9, MARBRE), 0, 12.9, 3.4)
def chateau():
    c, t, q = CREME, VIO, []
    q += [bloc(11, 11, 8, c, .12, bas=c * .7), comble(R, 11, 8, 11, 5.2, t[0], 6, 9, c), bloc(6, 8, 6.4, c * .97, .1).pose((-7.4, 0, .6)), comble(R, 6, 6.4, 8, 4, t[1], 5, 6, c).pose((-7.4, 0, .6)), bloc(6, 8.6, 6.4, c * .97, .1).pose((7.4, 0, .6)), comble(R, 6, 6.4, 8.6, 4, t[2], 5, 6, c).pose((7.4, 0, .6))] + [bloc(.7, 10.4, .9, c * 1.05, .08).pose((x, 0, 4.2)) for x in (-5.2, -2.6, 2.6, 5.2)] + [bloc(1.15, 5.0, .16, 0xffc766, .05, w=.55).pose((x, 3.2, 4.02)) for x in (-3.9, 3.9)]
    q += [tour([(1.9, 0), (1.9, .22), (1.55, .3)], 16, MARBRE).pose((0, 8.0, 4.0), rx=math.pi / 2), tour([(1.5, 0), (1.5, .1)], 16, 0xc89aff, w=.8).pose((0, 8.0, 4.22), rx=math.pi / 2), arche(R, 2.6, 2.4, 1.6, MARBRE, 11, 0xf0b840).pose((0, 0, 4.5)), bloc(2.6, 4.0, .1, 0xffb75a, .03, w=.45).pose((0, 0, 4.1))]
    for x, z, r, h, k in ((-5.8, 4.6, 1.35, 15, 0), (5.8, 4.6, 1.35, 15, 0), (-5.8, -4.4, 1.45, 19, 1), (5.8, -4.4, 1.45, 21, 2), (0, -1.5, 2.5, 29, 0), (-10.4, 3.4, 1.1, 11, 2), (10.4, 3.4, 1.1, 12, 1), (-10.2, -3, 1.2, 15, 3), (10.2, -3, 1.2, 14, 3), (-2.9, -3.6, 1.1, 24, 3), (2.9, -3.6, 1.1, 25, 1)): q.append(tourelle(R, r, h, c * R.uniform(.95, 1.05), t[k], 10 if r < 2 else 14, 0xf0b840, 4, 6, 0xffcf7a, .6, 3.2).pose((x, 0, z)))
    return groupe(*q)
K(chateau(), 0, -1.5, 3.4); K(cristaux(R, 3.4, 0xb89aff, 1, .9), 0, -3, 43.5)
for i in range(130):
    a = R.uniform(.25, TAU - .25); r = R.uniform(15.4, 19.4); x, z = math.sin(a) * r, math.cos(a) * r
    if all(math.hypot(x - u, z - v) > 2.9 for u, v in M.infos.setdefault("m", [])): M.infos["m"].append((x, z)); K(maison(R, 2.4, 2.0, R.uniform(1.5, 2.8), VIO[i % 4] if i % 5 else 0xd88a3a, 0xf0e4d6, 0x6d4a72, 4, 5, 0xffcf7a, .6, simple=i % 2 == 0), x, z, 0, a + R.choice([0, math.pi / 2]))
M.infos.pop("m")
for s in (-1, 1): m, t = banniere(R, 6, 1.5, 0x7c3fd0, 0xf0b840); K(m, s * 3.4, 24.6); K(t, s * 3.4, 24.6, couche="feuille"); K(gardien(R, 0xcfc2dc, 0xf0b840), s * 5.6, 25.4, 0, 0, .9)
for px, py, a in ((1074,318,1.45),(712,352,1.4),(1040,378,1.0)): x, z = U((px, py)); M.ajoute(groupe(*[bloc(1.0, .5, 3.0, MARBRE * R.uniform(.88, 1.02), .06).pose((i, .9 - .07 * i * i, 0)) for i in range(-3, 4)], *[bloc(1.0, .6, .3, MARBRE, .05).pose((i, 1.3 - .07 * i * i, s * 1.4)) for i in range(-3, 4) for s in (-1, 1)], bloc(4.6, 1.4, 2.6, CREME * .8, .4).pose((0, -.4, 0))), at=(x, HT - .4, z), ry=a - math.pi / 2)

# ---- 6. désert du crâne
D = Lieu(AT["crane"], r=10, ry=-.12); D(crane(R, 1.25), 0, 0, -.4)
BANDES = (0xb87a44, 0x9c5a34, 0xc48e50, 0x8a4c2a, 0xcb9852)
for px, py, h, r in ((1352,222,17,7),(1300,232,13,6),(1420,246,15,6.4),(1464,272,12,5),(1510,304,10,4.6),(1250,262,10,4.8),(1240,300,8,4),(1468,330,9,4),(1524,350,8,3.8),(1332,286,8,3.6),(1180,372,7,3.4),(1480,372,7,3.2),(1385,250,12,5),(1290,380,5,2.8),(1440,400,6,3),(1280,210,9,4)): pose(pic(R, r, h, n=6, strates=BANDES), px, py, R.uniform(0, 6), dy=-.8, r=r * .9)
N = Lieu(U((1262, 346)), r=8, ry=.1); pi = lin(0xc29a66)                                     # temple en ruine
N(bloc(14, .8, 9, pi * .9, .1)); N(bloc(12.6, .6, 7.8, pi, .1), y=.8)
for i in range(6):
    for s in (-1, 1): k = R.random(); N(colonne(R, 5.2 if k > .35 else R.uniform(1.5, 3.5), .5, pi * R.uniform(.95, 1.15), 8, casse=k <= .35), -5 + i * 2, s * 3, 1.4)
N(bloc(6.4, .9, 1.6, pi * 1.1, .1), -2, -3, 7.6); N(bloc(4.2, .9, 1.6, pi, .1), 2.5, 3, 7.6); N(bloc(4.4, 4.8, 4, pi * .9, .15), -3, 0, 1.4); N(bloc(1.3, 2.6, .1, 0x2a1a16, .03), -3, 2.02, 1.4)
for px, py, e in ((1196,408,1.0),(1420,372,1.15),(1380,400,.8)): x, z = U((px, py)); M.ajoute(groupe(arche(R, 3.4, 3.0, 1.5, pi, 11), *[bloc(1.4, R.uniform(1, 4), 1.4, pi * .9, .12).pose((s * 4.2, 0, 0)) for s in (-1, 1)], *[rocher(R, *R.uniform(.8, 1.6, 3), pi, 12).pose((R.uniform(-4, 4), 0, R.uniform(1.5, 3))) for _ in range(5)]), at=(x, sol(x, z) - .1, z), ry=R.uniform(-.3, .3), e=e)
Y = Lieu(U((1510, 250)), r=0)
for px, py, e in ((1478,350,1.0),(1330,330,.8)):                                             # côtes d'un géant
    x, z = U((px, py)); os = lin(0xefdcb0); M.ajoute(groupe(tube([[0, .2, -5], [0, .5, 0], [0, .2, 5]], [.3, .5, .3], 6, os), *[tube([[0, .4, k * 1.5], [s * 2.2, 2.4, k * 1.5], [s * 2.0, 4.4 - abs(k) * .4, k * 1.5], [s * .6, 5.2 - abs(k) * .5, k * 1.5]], [.36, .32, .24, .08], 5, os) for k in range(-3, 4) for s in (-1, 1)]), at=(x, sol(x, z), z), ry=.9, e=e)
for px, py, c in ((1348,372,0xc8503a),(1362,380,0x3a8a9a),(1338,384,0xe0b04a)): pose(groupe(tour([(2.0, 0), (1.9, 1.4), (.1, 3.2)], 8, [lin(c) * .9, lin(0xf2e2c0)], jit=.18, rnd=R), bloc(.8, 1.3, .1, 0x3a2418, .02).pose((0, 0, 1.86))), px, py, R.uniform(-.4, .4), r=2.6)

# ---- 7. canyon de lave
for px, py, h, r in ((838,488,10,3.6),(866,474,12,4),(890,500,9,3.4),(915,510,7,2.8),(812,508,7,3),(740,462,6,2.6),(1000,492,7,2.8),(1060,478,6,2.6),(700,446,5,2.4),(950,545,5,2.2),(1108,440,5,2.4)): pose(pic(R, r, h, n=5, strates=(0xa05c32, 0x824428, 0xb4743c, 0x703824)), px, py, R.uniform(0, 6), dy=-.7, r=r)
v = Lieu(U((640, 440)), r=6); a, b, c = volcan(R, 6.2, 7, 1.8, 16); v(a, y=-.6); v(b, y=-.6, couche="lave"); v(c, y=-.6, couche="lave")
for y, r, x in ((7, 1.2, .2), (9, 1.7, .9), (11.6, 2.2, 2.0)): v(Piece(boule(1)[0] * r * (1 + R.uniform(-.1, .1, (42, 1))), boule(1)[1], lin(0x6a5a68)).eclate(), x, -.4, y)
for px, py, a in PONTS:
    x, z = U((px, py)); q = [bloc(3.0, .3, .62, lin(0xa8743e) * R.uniform(.85, 1.15), .05).pose((0, 1.0 - .018 * i * i * 0, i * .68), rz=R.normal(0, .02)) for i in range(-10, 11)] + [bloc(.34, .4, 14.6, 0x6f4828, .05).pose((s * 1.2, .68, 0)) for s in (-1, 1)] + [bloc(.3, 1.6, .3, 0x6f4828, .04).pose((s * 1.45, 1.0, k * 2.3)) for s in (-1, 1) for k in range(-3, 4)] + [bloc(.16, .16, 14.2, 0x8a5c34, .03).pose((s * 1.45, 2.3, 0)) for s in (-1, 1)] + [bloc(.36, 6.4, .36, 0x5c3c24, .05).pose((s * 1.1, -5.6, k * 2.2)) for s in (-1, 1) for k in (-1, 1)] + [tube([[s * 1.1, -4, -2.2], [s * 1.1, .6, 2.2]], .13, 4, 0x6f4828) for s in (-1, 1)]; M.ajoute(groupe(*q), at=(x, HT - .2, z), ry=a)
q_ = U((938, 566)); chute(q_[0], q_[1] - .6, 0, 1, 4.95, 1.5, 3.2)
G = Lieu(U((1012, 462)), r=5)                                                               # forge
G(groupe(bloc(6, 3.4, 4.4, 0x6a4a40, .1), comble(R, 6, 4.4, 3.4, 2.4, 0x4a3a40, 4, 7, 0x6a4a40, 0x3a2a24), bloc(1.8, 2.2, .1, 0xff8a2a, .03, w=.9).pose((0, 0, 2.2)))); G(cheminee(R, .7, 6), 2.2, -1.2)
for i in range(3): G(cristaux(R, 2, 0xff7a2a, 4, .5), -5 + i * 5, 4.5)

# ---- 8. cité du jeu
J = Lieu(AT["casino"], HT + 1.0, r=31); NUIT = (0x3c2452, 0x2f1d46, 0x4a2a58, 0x2a2450, 0x54304a); MG, VI, CY, OR = 0xff4fb8, 0x9a5cff, 0x4fc8ff, 0xffb83a
J(tour([(30, -3), (29.6, .3), (29, .7)], 56, [0x4a3048, 0x6a4460], jit=.08, rnd=R)); J(tour([(29.72, .05), (29.72, .28)], 56, MG, bouche=False, w=.8))
for r, c in ((27.4, 0x8a5a78), (12.2, 0x8a5a78)):
    n = int(TAU * r / 1.6); J(groupe(*[bloc(1.5, .12, 1.7, lin(c) * R.uniform(.8, 1.1), .03).pose((math.sin(a) * r, .66, math.cos(a) * r), a) for a in np.arange(n) / n * TAU]))
rl = (-1.5, 11.5); J(roulette(R, 8.8), *rl, .7)
for i in range(22): a = i / 22 * TAU; J(groupe(tour([(.16, 0), (.10, 2.4)], 6, 0xc98a2c), bloc(.5, .5, .5, [MG, OR, CY][i % 3], .1, w=.9).pose((0, 2.4, 0))), rl[0] + math.sin(a) * 11.4, rl[1] + math.cos(a) * 11.4, .7)
T = Lieu(AT["casino"] + [3, -10], HT + 1.7)                                                 # tour d'or
for i, (r, h) in enumerate(((9.4, 1.8), (7.8, 1.9), (6.2, 2.0))):
    y = (0, 1.8, 3.7)[i]; T(tour([(r, 0), (r * .98, h * .8), (r * 1.03, h * .86), (r * 1.03, h)], 36, [0x6a3a44, 0xe0a23a, 0xf2bc4a], jit=.05, rnd=R), y=y); T(tour([(r * 1.04, h * .5), (r * 1.04, h * .5 + .2)], 36, [MG, OR, VI][i], bouche=False, w=.9), y=y); n = int(r * 3.4); T(groupe(*[bloc(.5, h * .42, .1, 0xffe0a0, .02, w=.5).pose((math.sin(a) * r * .995, .14, math.cos(a) * r * .995), a) for a in np.arange(n) / n * TAU]), y=y)
T(tour([(3.4, 0), (3.2, 2), (2.9, 15), (3.5, 15.8), (3.5, 16.8), (2.6, 17.2), (2.4, 19), (2.9, 19.4), (2.9, 20)], 16, [0xc98a2c, 0x7a2f50, 0xf0b43c, 0xf6cc5a, 0xc98a2c, 0x7a2f50, 0xf0b43c, 0xf6cc5a], jit=.04, rnd=R), y=5.7)
for i in range(16): a = (i + .5) / 16 * TAU; T(bloc(.28, 12.6, .2, [MG, OR][i % 2], .03, w=.85), math.sin(a) * 3.05, math.cos(a) * 3.05, 8.0, a)
T(groupe(tour([(2.8, 0), (2.5, 1.2), (1.6, 2.6), (.6, 3.4), (.25, 3.6), (.2, 7)], 16, [0xf6cc5a, 0xf0b43c, 0xf6cc5a, 0xf0b43c, 0xfff0b0]), bloc(.9, .9, .9, 0xfff2c0, .1, w=1.0).pose((0, 7, 0), .78)), y=25.7)
for a, r, h, l, g, c in ((-2.75,19,24,4.6,0,MG),(-2.35,23.5,19,4.4,1,VI),(-3.14,22.5,18,5,3,OR),(2.8,20,25,4.6,2,CY),(2.42,23.5,21,4.6,0,MG),(-2.0,18.5,16,4,2,OR),(2.06,19,18,4.2,1,CY),(-1.72,24,15,4.2,0,CY),(1.72,24.4,17,4.4,3,MG),(-1.36,20,11,3.8,1,MG),(1.40,19.4,12,3.8,0,OR),(-1.06,24.4,9,3.8,2,VI),(1.06,24.4,10,4,1,VI),(-2.6,26,13,3.6,0,OR),(2.66,26,14,3.6,1,MG),(-.78,23.6,6.5,3.4,0,OR),(.80,23.0,7,3.4,2,CY),(3.0,26.2,15,3.6,0,VI),(-3.0,26.4,14,3.6,2,MG),(-1.55,16.6,8,3.2,3,VI),(1.62,15.4,9,3.2,0,MG),(-.5,25.4,5,3.2,1,MG),(.5,25.4,5.4,3.2,0,VI),(2.2,26.2,10,3.4,2,OR),(-2.2,26.2,10,3.4,3,CY)): J(gratte(R, l, h, NUIT[R.integers(5)], c, 0xffdc9a, OR if c != OR else MG, g, or_=0xd99c34), math.sin(a) * r, math.cos(a) * r, .6, round(a / .4) * .4)
for x, y, z, g, c, a, e in ((-9.5, 20, -14, 0, 0xd02438, .25, 1.35), (13.5, 22, -12, 1, 0x1d1626, -.2, 1.4), (20, 15, -3, 2, 0xd02438, -.45, 1.15), (-19, 15.5, -5, 1, 0x1d1626, .5, 1.1)): J(carte_a_jouer(c, g, e).pose(rx=-.14, rz=a * .5), x, z, y, a)
J(de(1.9), 13.5, 15.5, .7, .5); J(de(1.45, 0xd02438, 0xfff6e6, 0xfff6e6), 17.6, 17.4, .7, -.35); J(de(1.3).pose(rx=.6, rz=.5), -15, -8, 19.5, .6)
for x, z, n, c in ((9.5, 20, 7, 0xd02438), (11.4, 21.4, 5, 0x2a6ad0), (9.8, 22.2, 3, 0x1fa05a), (-13.5, 18.5, 6, 0x8a3ad0), (-15.2, 17.2, 9, 0xd02438)): J(jetons(R, n, c, 1.15), x, z, .7)
S_ = Lieu(AT["casino"] + [19.5, 7.5], HT + 1.7, ry=-.35)                                    # enseigne AS et machine à sous
for s in (-1, 1): S_(groupe(bloc(.8, 8.6, .8, MG, .1, w=.75)).pose(rz=-s * .30), s * 2.6 + s * .1, 0, 4)
S_(bloc(3.4, .8, .8, MG, .1, w=.75), 0, 0, 6.6); S_(bloc(9, 4, 4.4, 0x4a2450, .15)); S_(bloc(9.2, .3, 4.6, OR, .05, w=.5), y=3.9); S_(enseigne(7, 2.4, CY, motif=2, c2=0xff5a7a), 0, 2.3, .8)
Z = Lieu(AT["casino"] + [-19.5, 9], HT + 1.7, ry=.5); Z(bloc(5.4, 9, 4, 0xa82a44, .3)); Z(bloc(5.8, .7, 4.4, 0xf0b43c, .1), y=6.9); Z(bloc(4.6, 2.5, .3, 0xfff6e6, .05), 0, 2.0, 3.9); Z(tour([(2.6, 0), (2.4, .8), (1.4, 1.6), (.2, 1.9)], 14, 0xf0b43c), y=9); Z(tube([[2.8, 4, 0], [4, 4.4, 0], [4, 7, 0]], .25, 6, 0xc9ccd6)); Z(Piece(boule(1)[0] * .7 + [4, 7.4, 0], boule(1)[1], lin(0xff3a4a)))
for i in range(3): Z(groupe(bloc(.95, .24, .1, 0xe02438, .02, w=.3).pose((0, 1.2, 0)), bloc(.28, 1.25, .1, 0xe02438, .02, w=.3).pose((.05, 0, 0), rz=-.28)), -1.45 + i * 1.45, 2.2, 4.4)
for i in range(44):                                                                         # métro aérien
    a = .55 + i / 43 * (TAU - 1.1); J(groupe(bloc(3.9, .45, 1.5, 0x57406e, .06), bloc(3.9, .12, .12, VI, .02, w=.9).pose((0, .45, .68)), bloc(3.9, .12, .12, CY, .02, w=.9).pose((0, .45, -.68)), bloc(.6, 4.2, .6, 0x3a2a50, .06).pose((0, -4.2, 0)) if i % 3 == 0 else None), math.sin(a) * 28, math.cos(a) * 28, 4.6, a)
for a0 in (1.2, -1.5):
    for i in range(4): a = a0 + i * .125; J(groupe(bloc(3.2, 1.3, 1.3, 0xf2ecff, .25), bloc(2.8, .5, 1.36, CY, .03, w=.6).pose((0, .5, 0))), math.sin(a) * 28, math.cos(a) * 28, 5.2, a)
cascade_cote(1180, 612, 3.4); cascade_cote(1300, 640, 2.2)

# ---- 9. port des machines
Q = Lieu(AT["port"], HT - 1.6, r=0); PRIS += [(AT["port"][0] + x, AT["port"][1] + z, 13) for x, z in ((-14, 2), (0, 0), (14, 2), (-6, 10), (8, 10), (0, -8), (-26, 4))]
Q(bloc(50, .5, 29, 0x74604e, .1), 0, 2, -.25)
for x, z, l, p, h, a, d in tuple((a, b, c, d, e * 1.0 + 1.6 * (i % 3 == 1) + .8 * (i % 4 == 0), f, g) for i, (a, b, c, d, e, f, g) in enumerate(((-15,-7,9,7,4,0,3),(-3,-8.5,10,7,5.4,0,4),(10,-8,9,7,4.4,0,3),(-18,3,8,6.5,3.6,0,3),(-7,1.5,8.5,6.5,5,0,3),(4,2,7,6,3.6,0,2),(14,1.5,8,6.5,4.6,0,3),(-13,11,8,6,3.4,0,3),(-2,10.5,8,5.6,3.2,0,3),(8.5,10.5,7.4,5.6,4,0,2),(18,10,6.4,5.6,3,0,2)))): Q(usine(R, l, p, h, [0x9a6a48, 0x84583e, 0xa87a54, 0x8a6650][R.integers(4)], [0x8a949c, 0x6f7880, 0x9a8a80][R.integers(3)], d), x, z, .2, a)
for x, z, r, h in ((-19.5,-9.5,.85,12),(-9.4,-12,.95,15),(-6.8,-12.4,.8,12),(3.4,-12.4,1.0,16.5),(6,-12,.75,12.5),(15.6,-11.5,.9,13),(20,-3,.7,9),(-23,-2,.75,9.5)):
    Q(cheminee(R, r, h), x, z)
    if h > 11: [Q(Piece(boule(1)[0] * s * (1 + R.uniform(-.1, .1, (42, 1))), boule(1)[1], lin(0xa69ca8)).eclate(), x + dx, z - .3, h + dy) for dx, dy, s in ((.3, 4, 1.0), (1.3, 6, 1.5), (2.8, 8.2, 1.9))]
def manufacture(l, p, h, c):
    k = lin(c); q = [bloc(l, h, p, k, .07, bas=k * .55), fenetres(R, l, h, p, 0xffb450, .5, .72, 1.05, .62)]; q += [bloc(l + .3, .3, p + .3, k * 1.3, .05).pose((0, h * t, 0)) for t in (.34, .68)] + [bloc(l + .5, .4, p + .5, 0xb98a52, .06).pose((0, h - .1, 0)), bloc(l * .4, 1.0, p * .4, 0x6f7880, .08).pose((-l * .2, h + .3, 0))] + [bloc(.16, h, .16, 0x574a48, .02).pose((s * (l / 2 + .05), 0, p / 2 + .05)) for s in (-1, 1)]
    return groupe(*q, *[bloc(.12, 1.6, .12, 0x4a3a34, .02).pose((l * .22 + math.sin(a) * .7, h + .2, math.cos(a) * .7)) for a in np.arange(4) * TAU / 4], tour([(1.0, 0), (1.05, 1.5), (.05, 2.3)], 9, [0xa8603a, 0x6f8a86], jit=.1, rnd=R).pose((l * .22, h + 1.7, 0)))
for x, z, l, p, h, c in ((-21, -13, 4.4, 4, 9, 0x8a5640), (-14.6, -14, 4.6, 4, 7, 0xa06a48), (-.5, -15, 5, 4, 10, 0x94583a), (9.6, -14.6, 4.6, 4.2, 8, 0x8a6248), (20, -12.6, 4.6, 4, 9.5, 0xa4603c), (-10.4, -3.2, 3.6, 3.4, 11, 0x9a5c3e), (9.2, 1.6, 3.2, 3.6, 10, 0x8a5640), (19.4, .6, 3.8, 3.6, 7.5, 0x9a6a4a), (-12.6, 5.9, 3.4, 3, 7, 0xa4603c), (3.4, 10.6, 3.2, 3.6, 8, 0x8a5640), (-7.4, 12.6, 3.2, 3, 6.4, 0x9a6a4a), (13.6, 10.4, 2.6, 3.4, 6.8, 0xa06a48), (-24, -8, 4, 4, 6, 0x8a6248), (23.4, 13, 3.4, 3.4, 5.4, 0x9a5c3e), (-19, 11.2, 3, 3.4, 6, 0x94583a)): Q(manufacture(l, p, h, c), x, z, .2, R.normal(0, .05))
H = Lieu(AT["port"] + [5, -3.2], HT - 1.4); H(groupe(tour([(2.4, 0), (2.2, 1), (1.8, 1.2), (1.6, 11), (2.1, 11.6), (2.1, 14.4), (2.4, 14.8)], 8, [0x6a4a3c, 0x8a5c40, 0x9a6a48, 0xc98a44, 0x9a6a48, 0xc98a44], jit=.06, rnd=R), toit(2.5, 4.4, 8, 0x4f8a80, 5, R).pose((0, 14.8, 0)), *[groupe(tour([(1.35, 0), (1.35, .2)], 16, 0xffe6a8, w=.55), bloc(.16, .1, 1.0, 0x3a2a24, .02).pose((0, .2, -.4)), bloc(.7, .1, .16, 0x3a2a24, .02).pose((.3, .2, 0))).pose(rx=math.pi / 2).pose((0, 13, 1.95)).pose(ry=i * TAU / 4) for i in range(4)]))
for x, z, r, h in ((-23, 9, 2.2, 4), (-22.4, 14, 1.8, 3), (21.4, 4.4, 2.1, 5), (22, -7, 2.3, 4.4), (-25.4, 4.6, 1.7, 3.4)): Q(cuve(R, r, h, [0x8f9aa0, 0xb0643a, 0x5f8a86][R.integers(3)]), x, z, .2)
for x, z, a, h, l in ((-27, 10.5, 2.9, 9, 11), (25, 9.5, .25, 10, 12), (-8, 17.5, -1.2, 7.5, 8), (12, 16, -1.5, 8, 9)): Q(grue(R, h, l, [0xd8702c, 0xe0a030][R.integers(2)]), x, z, .2, a)
for x, y, z, r, c in ((-7, 3.3, 5.2, 1.9, 0xd09a48), (-4.2, 2.2, 5.4, 1.2, 0x9aa4ac), (3.6, 2.6, 5.5, 1.5, 0xc07a3c), (14, 4.2, 5.2, 1.7, 0xd09a48), (-15, 3, -3.1, 1.4, 0x9aa4ac)): Q(roue_dentee(r, c), x, z, y)
for p in ([[-22,1.2,9],[-18,1.6,7.4],[-10,1.6,6.6],[-10,1.6,2]],[[21,2,4],[18,2,5.4],[9,2,6.4],[9,4,6.4]],[[-15,5.6,-4],[-9,6.4,-4.6],[-3,6.6,-4.6]],[[10,5,-4],[14,6.2,-2.6],[14,6.2,-1]]): Q(tube(p, .32, 7, 0xb9743e)); [Q(tour([(.45, -.15), (.45, .15)], 8, 0x8f9aa0), *q[[0, 2]], q[1]) for q in np.array(p, float)]
for i in range(60):
    x, z = R.uniform(-22, 22), R.choice([-2.7, 6.9, 14.6]) + R.uniform(-.5, .5); g = R.integers(3); Q(bloc(1.0, 1.0, 1.0, 0xa8743e, .08) if g == 0 else tour([(.42, 0), (.5, .5), (.42, 1.1)], 8, [0xb0643a, 0x8a4a30]) if g == 1 else bloc(2.2, 1.1, 1.1, int(R.choice([0xb23a3a, 0x3a7a9a, 0xd8a03a])), .05), x, z, .2, R.uniform(0, 6) if g < 2 else R.choice([0, .2]))
def quai(px, py, l, a, larg=3.4):
    x, z = U((px, py)); n = int(l / .8); q = [bloc(larg, .26, .74, lin(0x9a7048) * R.uniform(.82, 1.14), .04).pose((0, 0, (i + .5) * .8), rz=R.normal(0, .012)) for i in range(n)] + [tour([(.24, -3.4), (.22, 1.0)], 6, 0x5c4030).pose((s * larg / 2, 0, i * 3.2 + .6)) for i in range(int(l / 3.2)) for s in (-1, 1)] + [bloc(.3, .3, l, 0x6b4a32, .04).pose((s * larg * .36, -.3, l / 2)) for s in (-1, 1)] + [bloc(1.2, 1.2, 1.2, 0xa8743e, .08).pose((.6, .26, l * .55)), bloc(.3, 1.5, .3, 0x5c4030, .03).pose((-larg / 2 + .3, .2, l - .5)), bloc(.5, .6, .5, 0xffb84a, .06, w=.9).pose((-larg / 2 + .3, 1.7, l - .5))]; M.ajoute(groupe(*q), at=(x, 1.7, z), ry=a)
for px, py, l, a in ((352,740,15,-.9),(420,768,15,-.35),(505,792,16,-.1),(600,816,15,.08),(672,818,13,.4)): quai(px, py, l, a)
cascade_cote(425, 590, 2.6)

# ---- 10. cité néon
I = Lieu(AT["neon"], HT - .2, r=25.5); BL = (0x26305e, 0x2e3a70, 0x1f274e, 0x363066); CN, VN, RN = 0x3fe6ff, 0xa45cff, 0xff4fc0
I(tour([(25, -3), (24.6, .3), (24, .6)], 48, [0x2a3058, 0x3a4274], jit=.08, rnd=R)); I(tour([(24.7, .02), (24.7, .24)], 48, CN, bouche=False, w=.9))
for i in range(-15, 16):
    for j in range(-15, 16):
        x, z = i * 1.55, j * 1.55; d = math.hypot(x, z)
        if 8.4 < d < 23.4: I(bloc(1.48, .1, 1.48, lin(0x3a4274) * R.uniform(.75, 1.15), .02), x, z, .58)
        if 9 < d < 23 and (i % 5 == 0 or j % 5 == 0) and R.random() < .8: I(bloc(.9 if j % 5 == 0 else .14, .05, .14 if j % 5 == 0 else .9, CN if (i + j) % 2 else VN, .01, w=.7), x, z, .70)
p0 = (0, 4.5); I(tour([(8, 0), (7.8, .5), (7.0, .5), (6.9, .9), (6.0, .9)], 40, [0x2e3a70, 0x46528c, 0x2e3a70, 0x46528c]), *p0, .5)
for r, c, w in ((7.4, VN, .16), (6.4, CN, .2), (4.7, CN, .28), (3.4, VN, .2), (2.1, CN, .3)): A_ = np.arange(65) / 64 * TAU; I(Piece([(math.sin(a) * q, 1.48 if r < 6.2 else 1.12, math.cos(a) * q) for a in A_ for q in (r - w, r + w)], [t for i in range(64) for t in ((i * 2, i * 2 + 1, i * 2 + 3), (i * 2, i * 2 + 3, i * 2 + 2))], lin(c), None, .9), *p0)
I(tour([(1.5, 0), (1.3, .6), (.5, 1.0), (.35, 2.4)], 10, [0x46528c, 0x5a68a8, 0x5a68a8]), *p0, 1.4); I(tour([(.05, 0), (1.1, 1.8), (.05, 5.4)], 6, 0xa8f6ff, bouche=False, w=.9), *p0, 4.2)
for i in range(3): a = i * TAU / 3; I(groupe(*[bloc(.5, .22, .22, CN if i % 2 else VN, .04, w=.9).pose((math.sin(t) * (2.4 + i * .5), 0, math.cos(t) * (2.4 + i * .5)), t + math.pi / 2 * 0) for t in np.arange(22) / 22 * TAU]), *p0, 5 + i * 1.3)
for i in range(8): a = (i + .5) / 8 * TAU; I(groupe(bloc(1.0, 3.4, 1.0, 0x2e3a70, .1), bloc(.2, 3.0, .1, CN, .02, w=.9).pose((0, .2, .5)), bloc(1.1, .2, 1.1, VN, .03, w=.8).pose((0, 3.4, 0))), p0[0] + math.sin(a) * 9.6, p0[1] + math.cos(a) * 9.6, .6, a)
for x, z, h, l, g, c in ((0,-16,34,5.4,0,CN),(-6,-15,24,4.4,1,VN),(6,-15.4,26,4.4,2,CN),(-11,-13,20,4.4,3,CN),(11.4,-13,21,4.2,0,VN),(-3.2,-20.4,18,4,2,VN),(3.8,-20.6,19,4,1,CN),(-9.4,-19,15,3.8,0,CN),(9.8,-18.8,16,3.8,3,VN),(-15.6,-9.6,17,4.2,0,VN),(16,-9.4,16,4.2,1,CN),(-19.4,-4.6,13,4,2,CN),(20,-3.6,14,4,0,CN),(-15,-4,12,3.8,1,RN),(15.2,-3.6,11.5,3.8,3,VN),(-20.6,1.8,10,3.8,0,VN),(20.8,2.6,10.5,3.8,2,RN),(-15.4,2.4,9,3.4,3,CN),(15.6,3,8.5,3.4,0,CN),(-18.8,8.4,8,3.6,1,CN),(19,8.8,8.4,3.6,0,VN),(-14,10.6,6.6,3.2,2,VN),(14.2,11,6.4,3.2,1,CN),(-15.2,15.4,6,3.4,0,RN),(15,15.6,6,3.4,3,CN),(-9.6,16,5,3.2,3,CN),(9.6,16.4,5,3.2,0,VN),(-9,20.6,5.4,3.2,1,VN),(9.2,20.6,5.4,3.2,2,CN),(-3.4,18.6,4.4,3.2,0,CN),(3.6,18.8,4.2,3.2,1,RN),(0,22.2,4.6,3,2,VN)): I(gratte(R, l, h, BL[R.integers(4)], c, 0xbfeaff if R.random() < .7 else 0xffd8a8, VN if c == CN else CN, g), x, z, .55, 0 if g != 1 else R.choice([0, math.pi / 2]))
I(enseigne(9, 5, VN, 0x241a58, .8, 1, 2.4, CN), 13.6, .2, .6, -.35); I(enseigne(5.4, 3.4, CN, 0x142a5c, .8, 0, 1.6, 0xff7ad0), -12.6, 7, .6, .4); I(enseigne(4.4, 2.8, RN, 0x3a1450, .8, 2, 8, RN), -6, -12.2, 5, 0); I(enseigne(4, 3.4, CN, 0x142a5c, .8, 1, 0, VN), 6, -12.6, 11)
for i in range(40):                                                                         # voie suspendue
    a = -2.5 + i / 39 * 5.0; I(groupe(bloc(3.6, .4, 1.8, 0x46528c, .06), *[bloc(3.6, .14, .14, c, .02, w=.9).pose((0, .4, s * .85)) for s, c in ((-1, VN), (1, CN))], bloc(.5, 4.4, .5, 0x2e3a70, .05).pose((0, -4.4, 0)) if i % 4 == 0 else None), math.sin(a) * 23.2, math.cos(a) * 23.2, 4.4 + math.sin(i * .2) * .5, a)
def volante(c, l): return groupe(bloc(1.9, .42, .95, c, .12), bloc(1.0, .36, .8, 0x1a2040, .1).pose((-.1, .4, 0)), bloc(.1, .2, .8, 0xfff2c8, .02, w=1.0).pose((.95, .1, 0)), bloc(.1, .2, .8, 0xff4a4a, .02, w=1.0).pose((-.95, .1, 0)), bloc(1.5, .08, .8, l, .01, w=.9).pose((0, -.1, 0)))
for i in range(20): a = R.uniform(0, TAU); r = R.uniform(8, 20); I(volante([0xe8ecff, 0xff7a5a, 0x7a8cff, 0xffd060][i % 4], [CN, VN][i % 2]), math.sin(a) * r, math.cos(a) * r, R.uniform(7, 20), a + math.pi / 2 * 0)
for px in (905, 955): cascade_cote(px, 822, 2.6)

# ---- 11. plaine des hameaux
TOI = (0xc8553a, 0xd9763a, 0xb5452f)
for px, py, n in ((730,640,6),(820,622,5),(1050,606,5),(1185,706,7),(1236,752,4),(690,575,4),(1100,760,4),(1120,545,3)):
    for i in range(n):
        a = i * 2.4 + px; r = 2.2 + 1.9 * math.sqrt(i) * 1.5; x, z = U((px, py)) + np.array([math.sin(a), math.cos(a)]) * r
        if min(proche(np.array([x]), np.array([z]), q)[0][0] for q in ROUTES + RIVES) < 1.9 or bord(np.array([x]), np.array([z]))[0][0] < 3 or any(math.hypot(x - a, z - b) < c + 2 for a, b, c in PRIS if c > 20): continue
        M.ajoute(maison(R, R.uniform(2.3, 3), R.uniform(1.9, 2.3), R.uniform(1.3, 2), TOI[i % 3]), at=(x, sol(x, z) - .1, z), ry=R.uniform(-.5, .5) + R.choice([0, 1.57])); PRIS.append((x, z, 2.4))
for px, py, e in ((780,600,1.15),(1150,738,1.25),(1090,690,1.0)): pose(moulin(R, e), px, py, R.uniform(-.3, .3), r=3.5)
for px, py in ((660,620),(1130,640),(560,560)):                                              # tours en ruine
    x, z = U((px, py)); pr = lin(0x9a9488); M.ajoute(groupe(tour([(2.2, -.5), (2, 1), (1.9, 5), (2.2, 5.3), (2.2, 5.9)], 9, pr, jit=.12, rnd=R), *[bloc(.7, R.uniform(.3, 1.2), .5, pr, .06).pose((math.sin(a) * 1.9, 5.9, math.cos(a) * 1.9), a) for a in np.arange(6) * TAU / 7], bloc(5, 2.6, .9, pr * .95, .1).pose((4, -.3, 0)), *[bloc(.8, R.uniform(.3, .9), .9, pr, .08).pose((2.4 + i * 1.2, 2.3, 0)) for i in range(3)], *[rocher(R, *R.uniform(.6, 1.5, 3), pr, 12).pose((R.uniform(-3, 7), 0, R.uniform(1.6, 3.4))) for _ in range(7)]), at=(x, sol(x, z), z), ry=R.uniform(-.5, .5)); PRIS.append((x, z, 4))
for px, py in ((1078,646),): pose(groupe(*[bloc(1.0, .4, 2.8, 0xb8a88c, .05).pose((i, .9 - .07 * i * i, 0)) for i in range(-3, 4)]), px, py, 1.3)

def champ(px, py, l, p, a, c, haut=.5):
    """Champ clos : sillons, rangs de blé ou de légumes, barrière."""
    x, z = U((px, py)); co, si = math.cos(a), math.sin(a); PRIS.append((x, z, max(l, p) * .55)); n = int(p / .85)
    for i in range(n):
        for j in range(int(l / 1.7)):
            u, v = -l / 2 + (j + .5) * 1.7, -p / 2 + (i + .5) * .85; X_, Z_ = x + u * co + v * si, z - u * si + v * co; y = sol(X_, Z_); M.ajoute(groupe(bloc(1.68, .34, .8, 0x7a5434, .06), bloc(1.6, haut, .42, lin(c) * R.uniform(.88, 1.1), .1, haut=lin(c) * 1.2).pose((0, .26, 0))), at=(X_, y - .1, Z_), ry=a)
    for s in (-1, 1):
        for k in np.arange(-l / 2, l / 2 + .1, l / 5): X_, Z_ = x + k * co + s * (p / 2 + .5) * si, z - k * si + s * (p / 2 + .5) * co; y = sol(X_, Z_); M.ajoute(groupe(bloc(.2, 1.0, .2, 0x7a5636, .04), bloc(l / 5, .14, .1, 0x94693f, .03).pose((l / 10, .6, 0)) if k < l / 2 - .2 else None), at=(X_, y, Z_), ry=a)
for q in ((700,604,9,6,.15,0xd8ae48),(745,596,8,6,.1,0x7fb23e),(842,606,8,5,-.1,0xd8ae48),(1206,738,8,6,.2,0xd8ae48),(1140,772,8,5,.1,0x7fb23e),(1078,776,7,5,-.1,0xd8ae48),(655,548,7,5,.3,0xb06a3a)): champ(*q)

# ---------------------------------------------------------------- végétation
def legers(fn, n): return [fn(i) for i in range(n)]
kw = dict(racines=0, pans=5)
AF = legers(lambda i: arbre(R, 4.6, touffes=5, n=13, noyau=0, feuille=(0x4f9a3c, 0x5fa844, 0x43883a, 0x74b24a)[i % 4], **kw), 6); AJ = legers(lambda i: arbre(R, 4.4, touffes=4, n=13, noyau=0, feuille=(0x4aa03a, 0x3c8c38, 0x66b446)[i % 3], **kw), 5); AL = legers(lambda i: arbre(R, 4.2, touffes=5, n=13, noyau=0, feuille=(0xb06ce8, 0x9a55d8, 0xd08af4)[i % 3], tronc=0x5a3f4c, **kw), 4)
SA = legers(lambda i: sapin(R, 5.4, feuille=(0x2f7a4c, 0x3a8a50, 0x286c48)[i % 3], etages=5, n=8), 5); SN = legers(lambda i: sapin(R, 5, feuille=(0xbfdcf0, 0xa4c8e4)[i % 2], etages=5, n=8), 3); PA = [palmier(R, R.uniform(4, 6)) for _ in range(5)]; CA = [cactus(R, R.uniform(1.8, 3.2)) for _ in range(5)]
e = 2.9 if VITE else 2.15; gx, gz = np.meshgrid(np.arange(-130, 142, e), np.arange(-104, 102, e)); X = gx.ravel() + R.uniform(-.42, .42, gx.size) * e; Z = gz.ravel() + R.uniform(-.42, .42, gx.size) * e; d, il = bord(X, Z); k = d > 1.9; X, Z, d, il = X[k], Z[k], d[k], il[k]
libre = np.ones(len(X), bool)
for x, z, r in PRIS: libre &= (X - x) ** 2 + (Z - z) ** 2 > (r + .6) ** 2
for l, r in [(q, 1.9) for q in ROUTES] + [(q, 2.9) for q in RIVES] + [(LAVE, 6.4)]: libre &= proche(X, Z, l)[0] > r
libre &= np.abs(signe(X, Z, GLACE)) > 2.4; libre &= np.abs(signe(X, Z, SABLE)) > 2.4; H_ = hauteur(X, Z); ZO = zone(X, Z); DE = bruit(X, Z, .06, 3, graine=52); nb_ = 0
for x, z, h, k, q, il_ in zip(X[libre], Z[libre], H_[libre], ZO[libre], DE[libre], il[libre]):
    u = R.random(); m = None; t = R.uniform(.72, 1.15)
    if il_: m = (SA if u < .5 else AF) if u < .75 else None
    elif k == "ile": m = PA if u < .24 else AJ if u < .95 else None
    elif k == "foret": m = (SA if (u < .45) == (q > -.1) else AF) if u < .92 else None
    elif k == "royaume": m = (AL if u < .34 else SA if u < .5 else AF) if u < .62 and q > -.25 else None
    elif k == "plaine": m = (SA if u < .5 else AF) if q > .10 and u < .8 else None
    elif k == "sable": m = CA if u < .07 else None
    elif k == "canyon": m = CA if u < .06 else None
    elif k == "glace": m = SN if u < .26 and d.size else None
    if m is None:
        if k in ("sable", "canyon", "foret", "plaine", "royaume") and u > .93: M.ajoute(rocher(R, *R.uniform(.7, 1.9, 3), {"sable": 0xc08a52, "canyon": 0xa8683c}.get(k, 0x8d877c), 14), at=(x, h, z), ry=R.uniform(0, 6))
        continue
    p = m[R.integers(len(m))]; nb_ += 1
    if isinstance(p, tuple): M.plante(p, (x, h - .1, z), R.uniform(0, 6), t, teinte=R.uniform(.86, 1.14))
    else: M.ajoute(p, at=(x, h - .1, z), ry=R.uniform(0, 6), e=t)
print("arbres :", nb_)
# tapis de près : touffes d'herbe, fleurs, cailloux, mottes du canyon
def touffe(c, n=5, h=.7):
    T_, K_ = [], []
    for i in range(n): a = i * 2.4 + R.uniform(-.4, .4); s, o = math.sin(a), math.cos(a); k = h * R.uniform(.7, 1.15); r = .10 * i ** .5; T_ += [[(s * r - o * .09, -.05, o * r + s * .09), (s * r + o * .09, -.05, o * r - s * .09), (s * (r + .28), k, o * (r + .28))]]; T_ += [T_[-1][::-1]]; K_ += [lin(c) * R.uniform(.85, 1.25)] * 2
    return triangles(T_, K_)
TH = [touffe(c) for c in (0x6fae3c, 0x5c9c38, 0x86bc48)]; TS = [touffe(c, 5, .6) for c in (0xc8a050, 0xa88a48)]; FL = [groupe(touffe(0x5c9c38, 4, .5), *[tour([(.05, .0), (.2, .07), (.04, .14)], 5, c).pose((math.sin(a) * .3, .45 + .1 * j, math.cos(a) * .3)) for j, a in enumerate((.3, 2.5, 4.6))]) for c in (0xffffff, 0xffd24a, 0xff7ab0, 0xa880ff)]; CX = {k: [rocher(R, *R.uniform(.35, .9, 3), c, 9) for _ in range(4)] for k, c in (("sable", 0xb8844e), ("canyon", 0x96572f), ("vert", 0x8d877c), ("glace", 0xb4d2ec), ("port", 0x6e5844))}
n = 2600 if VITE else 9000; X = R.uniform(-128, 130, n); Z = R.uniform(-98, 100, n); d, il = bord(X, Z); ok = d > 1.2
for x, z, r in PRIS: ok &= (X - x) ** 2 + (Z - z) ** 2 > r * r
for l, r in [(q, 1.5) for q in ROUTES] + [(q, 2.5) for q in RIVES] + [(LAVE, 5.2)]: ok &= proche(X, Z, l)[0] > r
X, Z = X[ok], Z[ok]; H_ = hauteur(X, Z); ZO = zone(X, Z)
for x, z, h, k in zip(X, Z, H_, ZO):
    u = R.random(); i = R.integers(4); m = (CX[k][i] if u < .45 else TS[i % 2] if k != "glace" and k != "port" and u < .8 else None) if k in ("sable", "canyon", "glace", "port") else None if k in ("neon", "casino") else CX["vert"][i] if u < .07 else FL[i] if u < .2 else TH[i % 3]
    if m is not None: M.ajoute(m, at=(x, h, z), ry=R.uniform(0, 6), e=R.uniform(.8, 1.35))

# ---------------------------------------------------------------- bateaux, nuages
for px, py, a, e in ((392,690,.5,.9),(192,690,.3,.8),(232,745,1.2,.85),(960,896,.4,.95),(140,640,2.2,.8),(1560,250,1.0,.85),(1600,520,2.0,.9),(300,262,.2,.75)): x, z = U((px, py)); c, v = bateau(R, e, 0xfff0d4, raie=int(R.choice([0x7c3fd0, 0xc8403a, 0x2f8a9a]))); M.ajoute(c, at=(x, -.1, z), ry=a); M.ajoute(v, "feuille", (x, -.1, z), a)
for px, py, a, e, c, l in ((470,862,.5,1.2,0x7a4430,0xffb04a),(640,880,-.3,1.25,0x3a5068,0xffd070),(1470,668,.5,1.1,0x6a3a78,0xff6fc0),(1560,606,.9,1.15,0x3a3a68,0x4fc8ff),(790,880,2.9,1.1,0x2e3a70,0x3fe6ff),(1390,706,.1,1.0,0x8a5a2a,0xffd070),(330,800,.9,1.0,0x5a4a40,0xffb04a)): x, z = U((px, py)); M.ajoute(cargo(R, e, c, l), at=(x, .1, z), ry=a)
def nuage(e): n = R.integers(5, 8); return groupe(*[Piece(boule(2)[0] * [r * 1.3, r * .72, r] * (1 + R.uniform(-.06, .06, (162, 1))) + [x, r * .3 + R.uniform(-.1, .1) * e, R.uniform(-.6, .6) * e], boule(2)[1], np.array([.80, .80, .90])).eclate() for x, r in [((i - n / 2) * e * .95, e * (1.25 - .8 * abs(i / (n - 1) - .5) * 1.6) * R.uniform(.85, 1.1)) for i in range(n)]])
for px, py, e in ((-60,40,6),(70,-10,4),(-70,170,4.5),(-60,330,4),(-50,640,4.6),(60,790,4.6),(-60,800,6.5),(160,880,6),(330,930,5),(20,900,7),(1690,110,5),(1700,240,4),(1560,20,4),(1420,-20,4),(1720,640,5),(1690,760,6),(1620,850,5.4),(1730,880,7),(1510,920,5.4),(1120,950,4.4),(480,-10,4),(800,-60,5),(1020,-40,4),(640,960,4.4),(1360,930,4.4)): x, z = U((px, py)); M.ajoute(nuage(e), "nuage", (x, R.uniform(10, 15), z), R.uniform(-.3, .3))
