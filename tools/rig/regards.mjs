/* Regards des champions sculptés (FAKIE, RANIUM, BETTA, CALIX) : une même construction, réglée pour chacun.
   Le dessin fixe rejoint FACES (visages.mjs, posé sur la texture) et sa version mobile EYES (yeux.mjs).
   Unités : millièmes de hauteur, œil gauche (x > 0), l'autre en miroir autour de `axe`.
   a, b : coins interne et externe ; haut, bas : hauteurs qui tirent chaque paupière ; iris : [x, y, rx, ry] ;
   tons : iris du bord haut au reflet bas ; cil : épaisseur du trait, puis pointe ajoutée au coin externe. */
import { c, lin, rad, soft, p, e, line, op, two, both, inside, lit } from './visages.mjs';

const glint = (dx, y, r, r2, a = .95) => (x) => e(x + dx, y, r, r2, c('#ffffff'), op(a) + soft(.12));

export function regard(o) {
  const { axe = 0, a, b, haut, bas, iris: [ix, iy, rx, ry], tons, cil: [ep, px, py], peau, trait = '#170d10', creux = '#a8644e', blanc = ['#cfc6cf', '#f4eff2', '#fbf8f8'], pupille = '#07100a' } = o;
  const w = b[0] - a[0], x1 = a[0] + w * .22, x2 = a[0] + w * .68, top = (d) => `C${x1} ${haut[0] + d} ${x2} ${haut[1] + d} `, eye = o.oeil || `M${a.join(' ')} ${top(0)}${b.join(' ')} C${a[0] + w * .84} ${bas[1]} ${a[0] + w * .34} ${bas[0]} ${a.join(' ')} Z`;
  const lash = (k) => o.cilsTrace || `M${a[0] - .8} ${a[1] - .4} C${x1 - 1} ${haut[0] + ep * k * 1.1} ${x2} ${haut[1] + ep * k * 1.5} ${b[0] + px} ${b[1] + py} C${b[0] + px * .4} ${b[1] + py * .3} ${b[0] + .6} ${b[1] - .6} ${b[0] - .6} ${b[1] - .4} C${x2 - .6} ${haut[1] - ep * .1} ${x1 + .4} ${haut[0] - ep * .1} ${a[0] - .8} ${a[1] - .4} Z`;
  const ball = () => lin(0, iy + ry, 0, iy - ry, tons.map((t, i) => [(o.paliers || [0, .38, .72, 1])[i], c(t)])), shade = `M${a[0] - 3} ${a[1] - 1} ${top(-ry * .42)}${b[0] + 3} ${b[1] - 1} L${b[0] + 3} ${b[1] + 30} L${a[0] - 3} ${a[1] + 30} Z`, white = () => lin(0, iy + ry, 0, iy - ry, blanc.map((t, i) => [[0, .45, 1][i], c(t)]));
  const disc = (x) => e(x, iy, rx, ry, ball()) + e(x, iy, rx - .5, ry - .5, 'none', `stroke="${c(tons[0])}" stroke-width="${rx * .13}" ` + op(o.anneau ?? .85) + soft(.18)) + e(x, iy - ry * .62, rx * .56, ry * .24, c(tons[3]), op(.7) + soft(.5)) + (o.prunelle ? o.prunelle(x) : e(x, iy + ry * .04, rx * .36, ry * .46, c(pupille), soft(.25)));
  const lights = (x) => glint(-rx * .34, iy + ry * .34, rx * .25, ry * .24)(x) + glint(rx * .36, iy - ry * .4, rx * .13, ry * .12, .85)(x);
  const eclats = () => o.memeCote ? both(ix, axe, o.reflets) : two(o.reflets(ix), axe);
  const face = {
    box: o.box, vu: o.vu, ...(o.champ && { champ: () => two(o.champ()), clair: .62 }), efface: () => two(p(o.gomme || `M${a[0] - 5} ${a[1] - 6} L${b[0] + 6} ${b[1] - 9} L${b[0] + 7} ${b[1] + 14} L${a[0]} ${a[1] + 14} Z`, '#fff'), axe) + (o.gommeEnPlus ? o.gommeEnPlus() : ''),
    art: () => (o.teint ? o.teint() : '') + two(`
      ${p(lash(2.6), c(creux), op(.5) + soft(1.3))}
      ${p(eye, white())}
      ${inside(eye, disc(ix) + p(shade, c('#241823'), op(.42) + soft(.8)))}
      ${line(`M${a[0] + w * .2} ${bas[0] + (a[1] - bas[0]) * .34} C${a[0] + w * .4} ${bas[0] + (a[1] - bas[0]) * .2 } ${a[0] + w * .75} ${bas[1] + (b[1] - bas[1]) * .22} ${b[0] - .4} ${b[1] - 1}`, c(o.dessous || creux), .8, op(.85) + soft(.2))}
      ${p(lash(1), c(trait), soft(.16))}
      ${o.sourcil ? p(o.sourcil, c(o.poil || trait), soft(.3)) : ''}`, axe) + (o.reflets ? eclats() : both(ix, axe, lights)) + (o.plus ? o.plus() : ''),
  };
  const yeux = {
    box: o.cadre, px: o.px || 6, jeu: o.jeu || [rx * .42, ry * .2], peau: [peau, 0, 0], couvre: .85, bord: tons[0].slice(1), force: .42, ouvert: () => two(p(eye, '#fff'), axe), fond: () => p('M-90 600 H90 V950 H-90 Z', white()),
    voile: ['#241823', .42], ombre: () => two(p(shade, '#fff', soft(.8)), axe), iris: () => two(disc(ix), axe), rond: () => two(e(ix, iy, rx, ry, '#fff', soft(.1)), axe), reflets: () => o.reflets ? eclats() : both(ix, axe, lights), cils: () => two(p(lash(1), '#000', soft(.16)), axe),
  };
  return { face, yeux };
}

const etoile = (x, y, r, tour) => 'M' + [...Array(10).keys()].map((i) => { const t = (90 + tour + i * 36) * Math.PI / 180, k = i % 2 ? r * .44 : r; return `${(x + k * Math.cos(t)).toFixed(2)} ${(y + k * Math.sin(t)).toFixed(2)}`; }).join(' L') + ' Z';

const NEUF = {
  ranium: regard({ // calque sur la planche agrandie : iris vert a demi couvert, cil noir epais qui file vers la tempe, regard dur
    box: [-68, 790, 68, 858], cadre: [-66, 806, 66, 840], vu: [[0, 800], [0, 818], [-12, 806], [12, 806], [26, 800], [-26, 800], [40, 800], [-40, 800], [0, 790]], a: [19.7, 816.8], b: [56, 829], haut: [826, 830], bas: [811.2, 811.6], cil: [3.4, 6, 5],
    oeil: 'M19.7 816.8 C20.6 819.2 23 821.6 25.2 823 C27.6 825.6 31 827.8 36 828.7 C40 829 43 828.6 45.5 828.3 L56 829 C55.6 826 54.4 821.4 52.8 818 C52 816.4 51.6 815.6 51 815 C47.6 812.6 43 811.4 37.6 811.2 C31 811.2 24.6 812.6 21.4 814.6 C20.2 815.4 19.6 816 19.7 816.8 Z',
    cilsTrace: 'M18.6 817 C18.8 819.6 19.6 822 21.4 824.2 C24.6 827.4 30 830 35 831.4 C42 833.2 50 834.2 57 834.3 C59.4 834.4 61.4 834.8 63.2 835.4 C62.6 833.4 61 831.2 59.6 829.4 C58 825.6 56.2 821.4 53.6 817.8 L51.4 815 C53.4 818.6 55 823.4 56 829 L45.5 828.3 C42 828.9 37 829.2 33.4 828.6 C30 827.6 27.2 825.6 25 823 C22.6 821.4 20.4 819.6 18.6 817 Z',
    iris: [35, 823.2, 9.4, 11.2], tons: ['#111215', '#26332f', '#6a9a50', '#8fae62'], paliers: [0, .42, .66, 1], anneau: .3, pupille: '#0c0c10', blanc: ['#a19a9c', '#ded8d4', '#fbf3ea'], peau: 'eea08c', trait: '#060407', creux: '#b5655a', dessous: '#8a4640',
    prunelle: (x) => e(x + .4, 825.2, 5.2, 6.8, c('#0c0c10'), soft(.6)), reflets: (x) => e(x + 5.8, 825.2, 1.5, 1.9, c('#8aa9b5'), op(.8) + soft(.2)) + e(x - 5.4, 823.4, 2.3, 2.1, c('#4a6358'), op(.6) + soft(.4)),
  }),
  moms: regard({ // calque sur la planche agrandie : yeux bruns en amande, presque tout en iris, paupiere lourde, cil noir qui file vers la tempe, regard bienveillant
    box: [-50, 822, 50, 900], cadre: [-46, 858, 46, 886], vu: [[0, 852], [0, 880], [-10, 856], [10, 856], [38, 862], [-38, 862], [24, 890], [-24, 890]], a: [11.8, 870.5], b: [32.8, 873.7], haut: [877.8, 877.4], bas: [865.8, 866.4],
    oeil: 'M11.8 870.5 C12.9 872.5 14.2 874.1 15.8 875.1 C17.8 876.4 20 876.9 22.4 876.8 C25.6 876.7 28.4 876.1 30.4 875.1 C31.4 874.6 32.2 874.1 32.8 873.6 C32.3 871.6 31.4 869.7 30 868.5 C28.4 867.1 26.2 866.5 24 866.5 C21.4 866.5 18.8 867 16.9 867.9 C15 868.8 13.4 870.1 11.8 870.5 Z',
    cilsTrace: 'M10.2 869.2 C10.9 871.6 12.1 873.9 14.3 875.8 C16.9 878.1 19.8 879.2 22.8 879.1 C26.4 879 29.6 877.9 32 876.3 C34.3 875.2 37 875 41.2 876.4 C38.6 874.1 35.8 872.9 33.3 873 C32.4 873.2 31.6 873.8 30.3 874.6 C28.4 875.5 25.6 876 22.4 876 C20 876 17.9 875.5 16 874.3 C14.2 873.1 12.9 871.6 11.9 870 C11.3 868.8 10.5 868.7 10.2 869.2 Z',
    cil: [3, 5, 2], iris: [22.2, 871.9, 7, 7], tons: ['#100705', '#24130a', '#40260f', '#61401b'], anneau: .6, pupille: '#070302', blanc: ['#7d654f', '#b9a792', '#cdbea9'], peau: '9a5a2a', trait: '#0c0504', creux: '#4d2610', dessous: '#3a1c0b', poil: '#1b100b',
    sourcil: 'M10.2 885 L9.4 888.5 L10.8 891.9 L18.6 893.5 L25.2 895.1 L27.9 894.5 C31.6 892.4 35 889.6 38 886.4 C34.4 888.8 31.2 890.2 27.8 890.7 C24.6 890.5 21.6 888.8 18.6 887.2 C16 886.2 13 885.3 10.2 885 Z',
    plus: () => two(line('M12.4 875.8 C14.4 879.4 18.2 882 22.6 882.2 C27.4 882.2 31.4 879.6 34.6 876.6', c('#4a220e'), 1, op(.75) + soft(.3)), 0) + line('M-20.2 838.6 C-18.8 836.6 -16 835 -12 834.2 C-7 833.3 -3 832.4 0 832.9 C3 832.4 7 833.3 12 834.2 C16 835 18.8 836.6 20.2 838.6', c('#2b0e06'), 1.15, op(.88) + soft(.28)) + two(line('M20 838.4 C20.9 839.2 21.5 840.2 21.7 841.4', c('#3a1509'), .9, op(.7) + soft(.4)), 0),
    prunelle: (x) => e(x + .1, 872.6, 3, 3.4, c('#070302'), soft(.35)), memeCote: true, reflets: (x) => e(x + 2.3, 874.4, 1.1, 1.2, '#fff', soft(.12)) + e(x - 3, 869.3, .9, .7, c('#d9b98a'), op(.6) + soft(.3)),
  }),
  calix: regard({ // calque sur la planche agrandie : iris rose vif, cil noir qui file vers la tempe, regard malicieux
    box: [-50, 796, 50, 852], cadre: [-47, 809, 47, 839], vu: [[0, 834], [-20, 802], [20, 802], [24, 809], [-24, 809], [24, 836], [-24, 836]], a: [10.8, 818.2], b: [35.8, 826.8], haut: [826, 829], bas: [816.8, 817.2], cil: [3, 6, 4],
    oeil: 'M10.8 818.2 C12.6 820.6 14.6 823.6 17.4 825.7 C21 827 25.6 827.6 29.5 828.4 C31.8 828 34 827.4 35.8 826.8 C35.2 823.4 32.6 819.4 28.8 817.3 C24 816.4 16 816.9 10.8 818.2 Z',
    cilsTrace: 'M10 817.7 L12.9 822.4 C15.6 827.8 19.6 831.4 25 832.4 C30 833.3 35 832.6 38.2 833 L38.2 831.4 L42.6 830.7 C41 826.4 38.6 822.4 36.1 819.4 C34.6 817.3 33.4 816 31.4 815.7 C26 815.8 18 816.5 10 817.7 Z M10.8 818.2 C16 816.9 24 816.4 28.8 817.3 C32.6 819.4 35.2 823.4 35.8 826.8 C34 827.4 31.8 828 29.5 828.4 C25.6 827.6 21 827 17.4 825.7 C14.6 823.6 12.6 820.6 10.8 818.2 Z',
    iris: [23.3, 822, 6.3, 6.5], tons: ['#35103c', '#e070b4', '#b04a9c', '#4a1850'], pupille: '#260b2c', blanc: ['#e9dfe6', '#efe6e8', '#a892a6'], peau: 'b67f9e', trait: '#130a18', creux: '#a8587f', dessous: '#5a2a4c',
    prunelle: (x) => e(x - .4, 823, 3.3, 3.2, c('#260b2c'), soft(.25)), memeCote: true, reflets: (x) => e(x - 3.4, 825.1, 1.7, 1.05, '#fff', soft(.12)) + e(x + 3.4, 823.6, .8, 2, c('#f0b4dc'), op(.7) + soft(.25)),
  }),
  betta: regard({ // calque sur la planche agrandie : iris ambre a demi couverts, cil noir epais qui file vers la tempe
    box: [-58, 812, 58, 900], cadre: [-53, 852, 53, 881], vu: [[0, 846], [0, 870], [0, 822], [28, 846], [-28, 846], [28, 864], [-28, 864], [14, 878], [-14, 878], [0, 890]], a: [15.5, 859.9], b: [41.7, 870.8], haut: [871, 873.6], bas: [857.6, 857.4], cil: [3, 6, 5],
    oeil: 'M15.5 859.9 C17.4 858.5 19.6 857.8 22 857.7 L31.2 857.4 C33.4 857.8 35.4 858.8 37.2 859.9 C39.3 862.7 40.9 865.8 41.4 868.2 L41.8 871.4 C36 873 28 873.4 22.6 871.4 C18.8 869 16.7 864.4 15.5 859.9 Z',
    cilsTrace: 'M14.8 859.3 C15.5 863.4 17.6 867 20.8 869.4 C24.4 873 29.6 875.2 35.5 876.7 C39 877.3 42.4 877.5 44.6 877.2 C46.6 877.4 48.4 877.7 49.9 878.2 C48.8 875.4 47.8 873.6 46.7 871.8 C45.2 869 42.6 866 39.9 863.2 L37.4 859.6 C39.5 862.6 41 865.6 41.4 868 L41.7 871.2 L34.1 871.6 C31 870.4 27.6 869.8 24.6 869.6 C21.6 868.4 18.6 865 16.2 860.2 C15.8 859.3 15.2 858.8 14.8 859.3 Z M30.6 857.6 L35.9 856.9 C36.9 857.3 37.4 858.2 37.4 859.8 C35.4 858.9 33.2 858.2 30.6 857.9 Z',
    iris: [26.7, 865.2, 6.9, 8.6], tons: ['#1f1613', '#4a3122', '#8a552c', '#a96c33'], pupille: '#120d0d', blanc: ['#a39a9a', '#d9d0cd', '#ece5e2'], peau: 'b87550', trait: '#0d0a0b', creux: '#7a3d22', dessous: '#6a3524',
    prunelle: (x) => e(x - .1, 864.8, 2.5, 3.9, c('#120d0d'), soft(.25)), memeCote: true, reflets: (x) => e(x + 3.8, 868.3, 1.9, 1.25, '#fff', soft(.12)) + e(x - 3.4, 868, 1.7, 1.1, c('#8d7467'), op(.5) + soft(.3)),
  }),
  fakie: regard({ // calque sur la planche agrandie : grands iris violets a demi couverts par un cil epais, regard calme
    box: [-56, 812, 56, 900], cadre: [-54, 846, 54, 886], vu: [[0, 834], [0, 816], [26, 850], [-26, 850], [26, 864], [-26, 864], [0, 878], [0, 892]], a: [15.4, 862], b: [40.6, 868], haut: [869.6, 871], bas: [855.3, 855], cil: [3, 6, 2],
    oeil: 'M15.4 862 C15.8 865.6 19 869.6 24.5 870.6 C31 871.2 37.4 870.6 40.7 868.4 C40.8 863.6 39.4 858.8 36.4 856.4 C33 854.8 27 854.7 22 855.3 C18.6 856 16 858.6 15.4 862 Z',
    cilsTrace: 'M12.6 867 C15 870.6 20 873.4 27 874.7 C33.6 875.4 40 874.6 44 872.4 L47.4 870.6 L45 868.6 C43.8 866.2 42.4 863.6 40.4 860.8 C41 863.4 41 866.4 40.2 868.2 C37 870 32 870.7 27 870.2 C22.4 869.6 18.8 867 16.2 861.2 C15.4 861 15 861.6 15 863 C15 864.6 15.4 865.8 16 867 C15 867.2 13.8 867.2 12.6 867 Z',
    iris: [26.3, 863.8, 7.9, 9.2], tons: ['#241238', '#8a58ba', '#5b3590', '#2c1746'], pupille: '#2a1034', blanc: ['#efe6f0', '#e6dbec', '#a996bb'], peau: 'efb9b2', trait: '#1b1119', creux: '#c98a86', dessous: '#6d3a44',
    prunelle: (x) => e(x - 1.1, 865.3, 4.4, 5, c('#2a1034'), soft(.35)), reflets: (x) => e(x - 3.8, 866, 1.25, 1.05, '#fff', soft(.12)) + e(x + 3, 865.8, .75, 2.1, c('#b79be0'), op(.75) + soft(.25)),
  }),
};
/** DICRUM n'a pas d'yeux : les verres de ses lunettes, verts, avec leur étoile de lumière. */
const verre = (x, y, r) => lit(.35, () => e(x, y, r, r, rad(x - r * .15, y - r * .25, r * 1.15, [[0, '#cfeec0'], [.34, '#93cf9a'], [.7, '#4f8c66'], [1, '#22382f']]))) + e(x, y, r - .4, r - .4, 'none', `stroke="${c('#121015')}" stroke-width="1.2" ` + op(.8) + soft(.2))
  + lit(.5, () => p(`M${x - 1} ${y + r * .78} Q${x - .4} ${y + .6} ${x + r * .66} ${y} Q${x - .4} ${y - .6} ${x - 1} ${y - r * .78} Q${x - 1.6} ${y - .6} ${x - r * .8} ${y} Q${x - 1.6} ${y + .6} ${x - 1} ${y + r * .78} Z`, c('#f6fff2'), op(.9) + soft(.25)) + e(x + r * .42, y + r * .46, r * .13, r * .13, c('#ffffff'), op(.8) + soft(.2)));
const LUNETTES = { dicrum: { box: [-60, 818, 60, 868], vu: [[36, 843], [-35, 841]], efface: () => '', art: () => verre(36.2, 843, 15.6) + verre(-35, 841.4, 15.2) } };

export const VISAGES_NEUF = { ...Object.fromEntries(Object.entries(NEUF).map(([k, v]) => [k, v.face])), ...LUNETTES };
export const YEUX_NEUF = Object.fromEntries(Object.entries(NEUF).map(([k, v]) => [k, v.yeux]));
