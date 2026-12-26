/* =========================================================================
   Luxeria — mondes des champions, dessinés derrière le héros du menu Champions
   -------------------------------------------------------------------------
   Purement visuel. Un champion = une entrée de SCENES (décor fixe, dessiné une
   fois) et une de AIR (particules). K : position du héros dans la largeur.
   ========================================================================= */
(function () {
  "use strict";

  var K = 0.42;
  var CALM = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  /* couleur de lumière de chaque champion */
  var TINT = { abyss: "#5b8cff", ad: "#ffcf5a", braut: "#ff8a3a", cazou: "#a06bff", jay: "#7ddc4a", koga: "#ff5d6c", prince: "#b45cff", scrab: "#7fe3ff", vini: "#ff8fc4", xixz: "#c79bff",
    ark: "#ffb52e", betta: "#3fd0c0", calix: "#c06bff", dicrum: "#9bc46a", fakie: "#b06bff", guard: "#ff6a4d", ranium: "#e8c34a", rapido: "#8fd3ff", se7en: "#ffd02e", moms: "#ff9f7a" };

  /* hasard répétable : un monde garde toujours la même forme */
  function seeded(s) { return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

  /* outils de dessin : dégradé, halo, polygone, montagnes, cristal, sol */
  var P = {
 g(x,W,H,a){const g=x.createLinearGradient(0,0,0,H);a.forEach((c,i)=>g.addColorStop(i/(a.length-1),c));x.fillStyle=g;x.fillRect(0,0,W,H)},
 halo(x,cx,cy,r,c){const g=x.createRadialGradient(cx,cy,0,cx,cy,r);g.addColorStop(0,c);g.addColorStop(1,c.slice(0,7)+"00");x.fillStyle=g;x.fillRect(cx-r,cy-r,2*r,2*r)},
 poly(x,p,f){x.beginPath();p.forEach((q,i)=>i?x.lineTo(q[0],q[1]):x.moveTo(q[0],q[1]));x.closePath();x.fillStyle=f;x.fill()},
 monts(x,W,H,y,a,n,c,r){const p=[[0,H]];for(let i=0;i<=n;i++)p.push([W*i/n,y-a*(i%2?r():r()*.35)]);p.push([W,H]);P.poly(x,p,c)},
 cristal(x,cx,by,h,l,a,b){P.poly(x,[[cx-l,by],[cx-l*.8,by-h*.7],[cx,by-h],[cx,by]],a);P.poly(x,[[cx,by],[cx,by-h],[cx+l*.8,by-h*.7],[cx+l,by]],b)},
 sol(x,W,H,c1,c2){const y=H*.8,g=x.createLinearGradient(0,y,0,H);g.addColorStop(0,c1);g.addColorStop(1,c2);x.fillStyle=g;x.beginPath();x.ellipse(W/2,H*1.12,W*.85,H*.34,0,0,7);x.fill()},
 rayons(x,cx,cy,n,L,c){x.fillStyle=c;for(let i=0;i<n;i++){const a=i/n*6.283;x.beginPath();x.moveTo(cx,cy);x.arc(cx,cy,L,a,a+3.14/n);x.fill()}}};

  var SCENES = {
  abyss(x, W, H, r) {
    P.g(x,W,H,["#050a2a","#142a78","#2f5fd0"]);P.halo(x,W*K,H*.5,H*.7,"#7fb4ff88");for(let k=0;k<3;k++)for(let i=0;i<9;i++){const X=W*(i+r())/9,h=H*(.16+r()*.34)*(1-k*.16),l=H*(.03+r()*.04);P.cristal(x,X,H*(.8+k*.06),h,l,["#27429e","#3f6be0","#6fa2ff"][k],["#1a2f7c","#2c50bb","#4a7ff0"][k])}for(let i=0;i<10;i++){const X=W*r();P.cristal(x,X,0,-H*(.1+r()*.2),H*.03,"#2b4db5","#1d368a")}P.sol(x,W,H,"#5b8cff","#101c58")},

  ad(x, W, H, r) {
    P.g(x,W,H,["#3a2508","#8a5c18","#e8b24a"]);P.halo(x,W*K,H*.45,H*.7,"#fff0b0aa");for(let k=0;k<3;k++){const y=H*(.24+k*.2);x.fillStyle="#3d2108";x.fillRect(0,y,W,H*.022);for(let X=W*.02;X<W;X+=H*(.09+r()*.06)){const s=H*(.03+r()*.025),c=["#ff6f91","#6fe3c4","#ffd34d","#8bb7ff","#c490ff"][r()*5|0];x.fillStyle="#fff5";x.fillRect(X-s*.3,y-s*2.5,s*.6,s);x.fillStyle=c;x.beginPath();x.arc(X,y-s,s,0,7);x.fill();x.fillStyle="#fff8";x.beginPath();x.arc(X-s*.35,y-s*1.35,s*.22,0,7);x.fill()}}P.sol(x,W,H,"#d99b3c","#4a2a0a")},

  braut(x, W, H, r) {
    P.g(x,W,H,["#2a0a06","#8c2a10","#ff9a3d"]);P.halo(x,W*K,H*.6,H*.65,"#ffd27acc");P.monts(x,W,H,H*.72,H*.42,13,"#7a2a12",r);P.monts(x,W,H,H*.82,H*.3,17,"#4b160a",r);for(let i=0;i<9;i++){const X=W*r(),Y=H*(.1+r()*.45),s=H*(.02+r()*.05);P.poly(x,[[X-s,Y],[X-s*.3,Y-s],[X+s,Y-s*.5],[X+s*.6,Y+s*.8]],"#5c1f0e")}P.sol(x,W,H,"#a3461c","#2c0c05");x.strokeStyle="#ffb347";x.lineWidth=H*.006;for(let i=0;i<9;i++){let a=i/9*6.283,X=W*K,Y=H*.9;x.beginPath();x.moveTo(X,Y);for(let k=0;k<4;k++){X+=Math.cos(a)*W*.07;Y+=Math.sin(a)*H*.025;a+=(r()-.5)*.9;x.lineTo(X,Y)}x.stroke()}},

  cazou(x, W, H, r) {
    P.g(x,W,H,["#14062c","#3a1470","#7a35c8"]);P.halo(x,W*K,H*.45,H*.6,"#e0b8ff99");for(let s=0;s<2;s++)for(let i=0;i<6;i++){const l=W*.045,X=s?W-l*(i+1):l*i;const g=x.createLinearGradient(X,0,X+l,0);g.addColorStop(0,"#4a0d3e");g.addColorStop(.5,"#a8246f");g.addColorStop(1,"#3d0a34");x.fillStyle=g;x.fillRect(X,0,l+1,H*(.86-i*.03))}for(let i=0;i<8;i++){x.fillStyle="#8d1c5e";x.beginPath();x.arc(W*(i+.5)/8,0,W*.075,0,3.2);x.fill()}x.strokeStyle="#e9d6ff88";x.lineWidth=1.5;for(let i=0;i<6;i++){const X=W*(.2+r()*.5),Y=H*(.28+r()*.22);x.beginPath();x.moveTo(X,0);x.lineTo(X,Y);x.stroke();x.fillStyle="#24093f";x.beginPath();x.arc(X,Y,H*.02,0,7);x.fill();x.fillRect(X-H*.014,Y,H*.028,H*.06)}P.sol(x,W,H,"#8a4a2a","#2a1010")},

  jay(x, W, H, r) {
    P.g(x,W,H,["#5cc6f0","#b8f0d0","#f4ffd0"]);P.halo(x,W*.7,H*.2,H*.4,"#fffbd0");for(let k=0;k<5;k++){const X=W*(.08+k*.22),Y=H*(.32+r()*.2),s=H*(.07+r()*.07);P.poly(x,[[X-s*1.5,Y],[X+s*1.5,Y],[X+s*.4,Y+s*1.7],[X-s*.3,Y+s*1.5]],"#7a9a6a");x.fillStyle="#5fb84a";x.beginPath();x.ellipse(X,Y,s*1.6,s*.4,0,0,7);x.fill();x.fillStyle="#3f9a3c";for(let i=0;i<4;i++){x.beginPath();x.arc(X+(i-1.5)*s*.6,Y-s*.5,s*(.35+r()*.3),0,7);x.fill()}}P.sol(x,W,H,"#6fd050","#1f6a2c");for(let i=0;i<60;i++){const X=W*r(),Y=H*(.86+r()*.14),s=H*.008;x.fillStyle=["#fff","#ffd34d","#ff8fc4"][r()*3|0];x.beginPath();x.arc(X,Y,s,0,7);x.fill()}x.strokeStyle="#2d7d35";x.lineWidth=H*.012;for(let i=0;i<9;i++){const X=W*i/8;x.beginPath();x.moveTo(X,0);x.quadraticCurveTo(X+30,H*.1,X-10,H*(.1+r()*.16));x.stroke()}},

  koga(x, W, H, r) {
    P.g(x,W,H,["#0c5a3c","#2fa75a","#c8f08a"]);P.halo(x,W*K,H*.45,H*.6,"#f6ffc0aa");for(let i=0;i<9;i++){const X=W*(i+r()*.6)/9;x.fillStyle="#17532f";x.fillRect(X,H*.1,H*.03,H*.8);for(let k=0;k<7;k++){const a=k/7*6.283;x.save();x.translate(X+H*.015,H*.14);x.rotate(a);x.fillStyle=k%2?"#1d7a3e":"#2b9a4c";x.beginPath();x.ellipse(H*.13,0,H*.14,H*.032,0,0,7);x.fill();x.restore()}}P.sol(x,W,H,"#4cba55","#0d4a2a");[[.06,.9,.13],[.2,.95,.09],[.66,.93,.1],[.86,.9,.15],[.97,.97,.11]].forEach((p,i)=>{const X=W*p[0],Y=H*p[1],s=H*p[2];x.fillStyle="#1c7a35";x.beginPath();x.arc(X,Y,s,0,i%2?3.142:7);x.fill();if(i%2){x.fillStyle="#e9ffd8";x.beginPath();x.ellipse(X,Y,s,s*.34,0,0,7);x.fill();x.fillStyle="#ff4d5e";x.beginPath();x.ellipse(X,Y,s*.88,s*.27,0,0,7);x.fill();x.fillStyle="#2a0a0c";for(let k=0;k<8;k++){x.beginPath();x.ellipse(X+Math.cos(k*.785)*s*.5,Y+Math.sin(k*.785)*s*.14,s*.035,s*.05,0,0,7);x.fill()}}else{x.save();x.clip();x.strokeStyle="#0c4a1e";x.lineWidth=s*.14;for(let k=-2;k<3;k++){x.beginPath();x.ellipse(X,Y,Math.abs(k)*s*.42+2,s,0,k<0?1.57:-1.57,k<0?4.71:1.57);x.stroke()}x.restore()}})},

  prince(x, W, H, r) {
    P.g(x,W,H,["#0d0320","#3b0c78","#a02ae0"]);for(let i=0;i<7;i++){const X=W*(i+.5)/7,c=["#ff5fe055","#8f5fff55","#5fb0ff44"][i%3];P.poly(x,[[X-8,0],[X+8,0],[W*K+(X-W*K)*.3+W*.09,H*.9],[W*K+(X-W*K)*.3-W*.09,H*.9]],c);x.fillStyle="#fff";x.beginPath();x.arc(X,6,9,0,7);x.fill()}for(const X of[W*.03,W*.7])for(let k=0;k<3;k++){const s=H*.17,Y=H*.8-s*(k+1);x.fillStyle="#120524";x.fillRect(X,Y,s*1.3,s*.96);x.fillStyle="#3c1a6a";x.beginPath();x.arc(X+s*.65,Y+s*.48,s*.36,0,7);x.fill();x.fillStyle="#120524";x.beginPath();x.arc(X+s*.65,Y+s*.48,s*.14,0,7);x.fill()}P.sol(x,W,H,"#6a22b8","#12042a");x.fillStyle="#08020f";for(let i=0;i<34;i++){const X=W*i/33,s=H*.03;x.beginPath();x.arc(X,H*(.975+r()*.02),s,0,7);x.fill();if(i%3==0)x.fillRect(X+s*.6,H*.88,s*.4,H*.12)}},

  scrab(x, W, H, r) {
    P.g(x,W,H,["#0b2a55","#3a86c0","#d6f6ff"]);for(let k=0;k<3;k++){x.strokeStyle=["#6fffd055","#8fd0ff55","#c59fff44"][k];x.lineWidth=H*.07;x.beginPath();for(let X=0;X<=W;X+=20)x.lineTo(X,H*(.16+k*.07)+Math.sin(X/W*7+k)*H*.05);x.stroke()}P.monts(x,W,H,H*.7,H*.34,11,"#8fcbe8",r);P.monts(x,W,H,H*.79,H*.22,15,"#c4ecfa",r);P.sol(x,W,H,"#f2fdff","#7cc0e0");for(let i=0;i<9;i++)P.cristal(x,W*r(),H*(.88+r()*.1),H*(.07+r()*.12),H*.025,"#dff9ff","#8cd2ef")},

  vini(x, W, H, r) {
    P.g(x,W,H,["#4a1238","#c04a8a","#ffd0e4"]);P.halo(x,W*K,H*.45,H*.6,"#fff0f8bb");for(let i=0;i<7;i++){const X=W*(i+.5)/7,l=W*.048,h=H*.5,y=H*.2;x.fillStyle="#f0bf62";x.beginPath();x.ellipse(X,y+l,l*1.12,l*1.12,0,3.14,0);x.rect(X-l*1.12,y+l,l*2.24,h);x.fill();const g=x.createLinearGradient(X-l,y,X+l,y+h);g.addColorStop(0,"#fff");g.addColorStop(.45,"#e7a6cc");g.addColorStop(.5,"#fff4fa");g.addColorStop(1,"#a34e85");x.fillStyle=g;x.beginPath();x.ellipse(X,y+l,l,l,0,3.14,0);x.rect(X-l,y+l,l*2,h-l*.12);x.fill()}P.sol(x,W,H,"#ffd9ea","#8c2f63");for(let i=0;i<8;i++)for(let k=0;k<3;k++)if((i+k)%2)P.poly(x,[[W*i/8,H*(.88+k*.04)],[W*(i+1)/8,H*(.88+k*.04)],[W*(i+1)/8,H*(.92+k*.04)],[W*i/8,H*(.92+k*.04)]],"#ffffff30")},

  xixz(x, W, H, r) {
    P.g(x,W,H,["#2a1c5a","#8a6ac8","#ffd9c0"]);P.halo(x,W*K,H*.42,H*.5,"#fff2d8");x.fillStyle="#fff6e4";x.beginPath();x.arc(W*K,H*.4,H*.19,0,7);x.fill();P.monts(x,W,H,H*.74,H*.2,9,"#7f64b4",r);for(let i=0;i<8;i++){const X=W*(i+.5)/8;if(Math.abs(X-W*K)<W*.09)continue;x.fillStyle="#cbb8ec";x.fillRect(X-W*.016,H*.24,W*.032,H*.62);x.fillStyle="#e8dcff";x.fillRect(X-W*.024,H*.22,W*.048,H*.03);x.fillStyle="#a48cd4";x.fillRect(X+W*.004,H*.25,W*.012,H*.6)}x.fillStyle="#e8dcff";x.fillRect(0,H*.17,W,H*.05);P.sol(x,W,H,"#d6c4f4","#4a3684")},

  ark(x, W, H, r) {
    P.g(x,W,H,["#160a1e","#5a2f12","#e0a03a"]);P.halo(x,W*K,H*.5,H*.65,"#ffdc8aaa");x.lineCap="round";for(let k=0;k<2;k++)for(let i=0;i<5;i++){const s=k?1:-1,X=W*K+s*W*(.13+i*.085),h=H*(.62-i*.04);x.strokeStyle=["#f3e2bd","#d9c193","#b89a68","#94754a","#6f5434"][i];x.lineWidth=H*(.034-i*.003);x.beginPath();x.moveTo(X,H*.94);x.bezierCurveTo(X+s*W*.05,H*.94-h*.7,X-s*W*.02,H*.94-h,X-s*W*.085,H*.94-h*1.06);x.stroke()}P.monts(x,W,H,H*.86,H*.1,15,"#5c3416",r);P.sol(x,W,H,"#d99a3a","#3a1c0a");for(let i=0;i<7;i++){const X=W*(.04+i*.155+r()*.03),Y=H*(.92+r()*.05),s=H*(.026+r()*.02);if(Math.abs(X-W*K)<W*.08)continue;x.fillStyle="#f0e2c4";x.beginPath();x.arc(X,Y,s,0,7);x.fill();x.fillRect(X-s*.55,Y+s*.5,s*1.1,s*.75);x.fillStyle="#3a1c0a";for(const d of[-.38,.38]){x.beginPath();x.arc(X+d*s,Y+s*.1,s*.24,0,7);x.fill()}}},

  betta(x, W, H, r) {
    P.g(x,W,H,["#06363a","#12857f","#b9f2d8"]);P.halo(x,W*K,H*.42,H*.62,"#e9fff0bb");x.strokeStyle="#0d5a58";x.lineWidth=H*.014;for(let i=0;i<=8;i++){x.beginPath();x.moveTo(W*i/8,H*.86);x.lineTo(W*i/8,H*.3);x.quadraticCurveTo(W*i/8,H*.08,W*.5,H*-.04);x.stroke()}for(const y of[.3,.58]){x.beginPath();x.moveTo(0,H*y);x.lineTo(W,H*y);x.stroke()}for(let i=0;i<16;i++){const X=W*(i+r()*.7)/16,h=H*(.1+r()*.2);x.fillStyle=["#1f8a5a","#2fae6c","#167452"][i%3];for(let k=-2;k<3;k++){x.save();x.translate(X,H*.88);x.rotate(k*.38);x.beginPath();x.ellipse(0,-h*.5,h*.13,h*.5,0,0,7);x.fill();x.restore()}}P.sol(x,W,H,"#58c9a4","#0c4a45");for(let i=0;i<12;i++){const X=W*r(),Y=H*(.14+r()*.6),s=H*(.012+r()*.022);if(Math.abs(X-W*K)<W*.1)continue;P.halo(x,X,Y,s*4,"#ffe08a99");x.fillStyle="#ffd34d";x.beginPath();x.arc(X,Y,s,0,7);x.fill();x.fillStyle="#fff9";x.beginPath();x.arc(X-s*.3,Y-s*.35,s*.28,0,7);x.fill()}},

  calix(x, W, H, r) {
    P.g(x,W,H,["#0c0524","#3a1466","#b45ad0"]);x.fillStyle="#fff1c8";x.beginPath();x.arc(W*K,H*.38,H*.27,0,7);x.fill();P.halo(x,W*K,H*.38,H*.62,"#f7d8ff88");x.fillStyle="#efd9a0";for(let i=0;i<6;i++){x.beginPath();x.arc(W*K+(r()-.5)*H*.36,H*(.24+r()*.26),H*(.015+r()*.025),0,7);x.fill()}P.monts(x,W,H,H*.8,H*.16,11,"#3f1a6a",r);x.strokeStyle=x.fillStyle="#1a0833";for(const [X,s] of[[.06,1],[.2,.72],[.68,-.8],[.86,-1.05]]){const h=H*.74*Math.abs(s),d=Math.sign(s);x.lineWidth=H*.04*Math.abs(s);x.beginPath();x.moveTo(W*X,H*.95);x.quadraticCurveTo(W*X-d*W*.03,H*.95-h*.6,W*X+d*W*.03,H*.95-h);x.stroke();x.lineWidth=H*.014;for(let i=0;i<5;i++){const y=H*.95-h*(.45+i*.12);x.beginPath();x.moveTo(W*X,y);x.quadraticCurveTo(W*X+d*W*.05*(i%2?-1:1),y-H*.02,W*X+d*W*.07*(i%2?-1:1),y-H*(.08+r()*.06));x.stroke()}}P.sol(x,W,H,"#6a2fa0","#14052a");for(let i=0;i<9;i++){const X=W*(.04+i*.115),Y=H*(.93+r()*.04),h=H*(.03+r()*.04);if(Math.abs(X-W*K)<W*.07)continue;P.halo(x,X,Y-h,H*.07,"#ffb84daa");x.fillStyle="#f6e6ff";x.fillRect(X-H*.009,Y-h*.7,H*.018,h);x.fillStyle="#ffd56b";x.beginPath();x.ellipse(X,Y-h*.95,H*.007,H*.015,0,0,7);x.fill()}},

  dicrum(x, W, H, r) {
    P.g(x,W,H,["#2f4a44","#8aa886","#f2e6b8"]);P.halo(x,W*.68,H*.34,H*.5,"#fff6cfcc");P.monts(x,W,H,H*.6,H*.26,9,"#7d9a86",r);for(let k=0;k<3;k++){const n=[22,16,11][k],c=["#5d7f68","#3a5c46","#1e3a2a"][k];for(let i=0;i<n;i++){const X=W*(i+r()*.8)/n,y=H*(.74+k*.075),h=H*([.2,.32,.5][k]*(.7+r()*.5)),l=h*.24;if(k===2&&Math.abs(X-W*K)<W*.13)continue;for(let q=0;q<4;q++)P.poly(x,[[X-l*(1-q*.2),y-h*q*.21],[X,y-h*(.42+q*.195)],[X+l*(1-q*.2),y-h*q*.21]],c)}const g=x.createLinearGradient(0,H*(.62+k*.08),0,H*(.8+k*.08));g.addColorStop(0,"#eef2d000");g.addColorStop(1,"#eef2d04d");x.fillStyle=g;x.fillRect(0,H*(.62+k*.08),W,H*.18)}P.sol(x,W,H,"#6f8a4a","#1b2c1a");x.strokeStyle="#a5b86a";x.lineWidth=H*.005;for(let i=0;i<90;i++){const X=W*r(),Y=H*(.88+r()*.12);x.beginPath();x.moveTo(X,Y);x.lineTo(X+(r()-.5)*H*.03,Y-H*(.02+r()*.03));x.stroke()}},

  fakie(x, W, H, r) {
    P.g(x,W,H,["#0a0820","#2a1a52","#6a4aa8"]);P.halo(x,W*K,H*.46,H*.6,"#d9b0ff88");x.fillStyle="#ffffff0c";for(let i=0;i<14;i++)x.fillRect(W*i/14,0,1.5,H*.86);for(let i=0;i<7;i++)x.fillRect(0,H*i*.125,W,1.5);for(const [X,s] of[[.05,1],[.19,.8],[.68,.82],[.86,1]]){const l=W*.05*s,h=H*.52*s,y=H*.86,g=x.createLinearGradient(W*X-l,0,W*X+l,0);P.halo(x,W*X,y-h*.5,h*.75,"#c86bff77");g.addColorStop(0,"#6a1fd0");g.addColorStop(.4,"#e3a6ff");g.addColorStop(1,"#5a14b0");x.fillStyle=g;x.fillRect(W*X-l,y-h,l*2,h);x.fillStyle="#ffffff88";x.fillRect(W*X-l*.7,y-h,l*.18,h);for(let i=0;i<7;i++){x.fillStyle="#f6e2ffcc";x.beginPath();x.arc(W*X+(r()-.5)*l*1.4,y-h*r(),l*(.05+r()*.12),0,7);x.fill()}x.fillStyle="#1c1636";x.fillRect(W*X-l*1.25,y-h-H*.045,l*2.5,H*.05);x.fillRect(W*X-l*1.25,y-H*.02,l*2.5,H*.06)}x.strokeStyle="#151030";x.lineWidth=H*.018;for(let i=0;i<6;i++){const X=W*(.1+i*.16);x.beginPath();x.moveTo(X,0);x.bezierCurveTo(X+W*.05,H*.18,X-W*.06,H*.2,X+W*(r()-.5)*.1,H*(.24+r()*.1));x.stroke()}P.sol(x,W,H,"#7a5ac0","#120a2a")},

  guard(x, W, H, r) {
    P.g(x,W,H,["#1c1a2a","#5a4a58","#e8a070"]);P.halo(x,W*K,H*.48,H*.62,"#ffe2b8aa");for(let j=0;j<11;j++)for(let i=-1;i<13;i++){x.fillStyle=["#57515f","#625b69","#4e4856"][(r()*3)|0]+"cc";x.fillRect(W*(i+(j%2)*.5)/12+1.5,H*j*.08+1.5,W/12-3,H*.08-3)}x.fillStyle="#ffd9a8";x.beginPath();x.arc(W*K,H*.4,H*.27,3.142,0);x.rect(W*K-H*.27,H*.4,H*.54,H*.5);x.fill();P.halo(x,W*K,H*.5,H*.4,"#fff6dccc");for(const X of[.045,.165,.655,.8]){const l=W*.045,h=H*.5;x.fillStyle="#e9e4e8";P.poly(x,[[W*X,H*.1],[W*X+l*2,H*.1],[W*X+l*2,H*.1+h],[W*X+l,H*.1+h*.88],[W*X,H*.1+h]],"#ece6ea");P.poly(x,[[W*X+l*.45,H*.1],[W*X+l*1.55,H*.1],[W*X+l*1.55,H*.1+h*.94],[W*X+l,H*.1+h*.88],[W*X+l*.45,H*.1+h*.94]],"#b5232c");x.fillStyle="#fff";x.beginPath();for(let i=0;i<10;i++){const a=i*.6283-1.571,q=l*(i%2?.18:.42);x.lineTo(W*X+l+Math.cos(a)*q,H*.3+Math.sin(a)*q)}x.fill()}for(const X of[.13,.79]){P.halo(x,W*X,H*.62,H*.2,"#ffb347cc");x.fillStyle="#2a2028";x.fillRect(W*X-H*.008,H*.64,H*.016,H*.14);x.fillStyle="#ffcf5a";x.beginPath();x.ellipse(W*X,H*.615,H*.018,H*.036,0,0,7);x.fill()}P.sol(x,W,H,"#9a8078","#2a2028")},

  moms(x, W, H, r) {
    P.g(x,W,H,["#2a1038","#a83e5c","#ffc27a"]);P.halo(x,W*K,H*.5,H*.66,"#ffe6a8cc");x.fillStyle="#ffedb8";x.beginPath();x.arc(W*K,H*.5,H*.24,0,7);x.fill();P.monts(x,W,H,H*.8,H*.12,9,"#7a2f52",r);for(let i=0;i<7;i++){const X=W*(i+r()*.6)/7+W*.03,s=H*(.07+r()*.05),y=H*.86;if(Math.abs(X-W*K)<W*.08)continue;x.fillStyle="#5c2340";x.fillRect(X-s*.6,y-s*.8,s*1.2,s*.9);P.poly(x,[[X-s,y-s*.7],[X,y-s*1.8],[X+s,y-s*.7]],"#431733");x.fillStyle="#ffcf7a";x.fillRect(X-s*.14,y-s*.5,s*.28,s*.5)}x.lineCap="round";for(const [X,s] of[[.72,.58],[.05,1],[.93,1.08]]){const h=H*.78*s,l=H*.1*s,y=H*.92,c="#2b0f2b",M=W*X;P.poly(x,[[M-l*1.3,y],[M-l*.8,y-h*.5],[M-l*.7,y-h*.72],[M+l*.7,y-h*.72],[M+l*.8,y-h*.5],[M+l*1.3,y]],c);for(let k=-3;k<4;k++){const a=k*.36,L=h*(.34+r()*.1),u=M+Math.sin(a)*L*1.5,v=y-h*.67-Math.cos(a)*L;x.strokeStyle=c;x.lineWidth=l*.34;x.beginPath();x.moveTo(M+k*l*.16,y-h*.68);x.quadraticCurveTo(M+k*l*.3,y-h*.68-L*.6,u,v);x.stroke();x.fillStyle=["#2f6a52","#24553f","#3b7f5e"][(k+3)%3];x.beginPath();x.ellipse(u,v,l*1.05,l*.5,0,0,7);x.fill()}}for(let k=0;k<2;k++){const Y=H*(.08+k*.1);x.strokeStyle="#3a1230";x.lineWidth=2;x.beginPath();x.moveTo(0,Y);x.quadraticCurveTo(W*.5,Y+H*.2,W,Y);x.stroke();for(let i=1;i<12;i++){const u=i/12,X=W*u,y=Y+H*.4*u*(1-u),s=H*.015,c=["#ffd257","#b56be0","#3fc2a8"][(i+k)%3];P.halo(x,X,y+s*2,s*5,c+"77");P.poly(x,[[X-s,y+s*1.8],[X,y],[X+s,y+s*1.8],[X,y+s*4]],c)}}P.sol(x,W,H,"#e0a052","#4a1d2a")},

  ranium(x, W, H, r) {
    P.g(x,W,H,["#071a1c","#1c4a3a","#d9b04a"]);P.halo(x,W*K,H*.44,H*.6,"#ffeaa0aa");x.fillStyle="#ffefb8";x.beginPath();x.arc(W*.68,H*.2,H*.09,0,7);x.fill();for(let k=0;k<2;k++)for(let i=0;i<8;i++){const l=W*(.075+r()*.04),X=W*(i+r()*.4)/8-l*.3,h=H*(.3+r()*.22)*(1-k*.3),c=["#164036","#0b2622"][k],y=H*(.84+k*.05);x.fillStyle=c;x.fillRect(X,y-h,l,h);P.poly(x,[[X-l*.18,y-h],[X+l*.12,y-h*1.16],[X+l*.88,y-h*1.16],[X+l*1.18,y-h]],k?"#123a30":"#24604c");x.fillStyle=k?"#ffd76a":"#e6b84acc";for(let j=0;j<3;j++)if(r()>.35)x.fillRect(X+l*(.16+j*.27),y-h*(.62+r()*.12),l*.14,h*.13)}for(let k=0;k<2;k++){const Y=H*(.13+k*.1);x.strokeStyle="#0a201d";x.lineWidth=2;x.beginPath();x.moveTo(0,Y);x.quadraticCurveTo(W*.5,Y+H*.16,W,Y);x.stroke();for(let i=1;i<8;i++){const u=i/8,X=W*u,y=Y+H*.32*u*(1-u),c=i%2?"#7dff9a":"#ffd34d",s=H*.022;P.halo(x,X,y+s*1.4,s*4.5,c+"88");x.fillStyle=c;x.beginPath();x.ellipse(X,y+s*1.4,s*.85,s,0,0,7);x.fill()}}P.sol(x,W,H,"#6a8a4a","#0c2420")},

  rapido(x, W, H, r) {
    P.g(x,W,H,["#1c6fd0","#7cc6f5","#eaf8ff"]);P.halo(x,W*.7,H*.16,H*.4,"#fffbe0");P.monts(x,W,H,H*.66,H*.5,7,"#8fb8dc",r);for(let k=0;k<2;k++){const n=[7,9][k],y=H*[.74,.84][k],a=H*[.44,.26][k];for(let i=0;i<n;i++){const X=W*(i+.2+r()*.6)/n,h=a*(.6+r()*.5),l=h*.85;P.poly(x,[[X-l,y],[X,y-h],[X+l,y]],["#6f9fcf","#a9d2ee"][k]);P.poly(x,[[X,y-h],[X-l*.42,y-h*.58],[X-l*.14,y-h*.64],[X+l*.05,y-h*.5],[X+l*.2,y-h*.68],[X+l*.42,y-h*.58]],"#fff")}}for(let i=0;i<13;i++){const X=W*(i+r()*.6)/13,h=H*(.12+r()*.14),y=H*(.86+r()*.05);if(Math.abs(X-W*K)<W*.1)continue;for(let q=0;q<3;q++){const l=h*(.36-q*.09);P.poly(x,[[X-l,y-h*q*.26],[X,y-h*(.5+q*.25)],[X+l,y-h*q*.26]],"#1f5a5e");P.poly(x,[[X-l*.5,y-h*(q*.26+.24)],[X,y-h*(.5+q*.25)],[X+l*.5,y-h*(q*.26+.24)]],"#f4fcff")}}P.sol(x,W,H,"#ffffff","#a8d6f0");x.strokeStyle="#8fc4e6";x.lineWidth=H*.01;for(let k=0;k<2;k++){x.beginPath();x.moveTo(W*(.0+k*.02),H*(.99-k*.02));x.bezierCurveTo(W*.2,H*.86,W*.3,H*1.02,W*(.62+k*.02),H*(.9-k*.015));x.stroke()}},

  se7en(x, W, H, r) {
    P.g(x,W,H,["#1a0510","#6a0f22","#d8452a"]);for(let i=0;i<24;i++){const a=i/24*6.283;P.poly(x,[[W*K,H*.46],[W*K+Math.cos(a)*W,H*.46+Math.sin(a)*W],[W*K+Math.cos(a+.13)*W,H*.46+Math.sin(a+.13)*W]],"#ffcf4a1c")}P.halo(x,W*K,H*.46,H*.6,"#ffe08abb");for(let k=0;k<2;k++)for(let i=0;i<40;i++){const a=i/40*6.283,X=W*K+Math.cos(a)*H*(.4+k*.05),Y=H*.46+Math.sin(a)*H*(.4+k*.05);x.fillStyle=(i+k)%2?"#ffe58a":"#ff8a3a";x.beginPath();x.arc(X,Y,H*.011,0,7);x.fill()}const de=(X,Y,s,a,n)=>{x.save();x.translate(X,Y);x.rotate(a);x.fillStyle="#fff7ea";x.beginPath();x.moveTo(-s+s*.3,-s);x.arcTo(s,-s,s,s,s*.3);x.arcTo(s,s,-s,s,s*.3);x.arcTo(-s,s,-s,-s,s*.3);x.arcTo(-s,-s,s,-s,s*.3);x.fill();x.fillStyle="#c01c2e";[[0,0],[-.5,-.5],[.5,.5],[-.5,.5],[.5,-.5],[-.5,0],[.5,0]].filter((q,i)=>i?i<=n-n%2:n%2).forEach(q=>{x.beginPath();x.arc(q[0]*s,q[1]*s,s*.17,0,7);x.fill()});x.restore()};P.sol(x,W,H,"#1f8a52","#07301c");x.strokeStyle="#ffd86a88";x.lineWidth=H*.007;x.beginPath();x.ellipse(W/2,H*1.12,W*.76,H*.29,0,0,7);x.stroke();[[.07,.3,.06,.4,6],[.18,.62,.045,-.5,3],[.68,.26,.05,.7,5],[.83,.56,.065,-.3,2],[.1,.9,.05,.2,4],[.74,.92,.055,-.2,1]].forEach(d=>de(W*d[0],H*d[1],H*d[2],d[3],d[4]))}};

  /* particules : couleur, vitesse verticale, forme (l éclat, b bulle, f feuille, p pluie) */
  var AIR = {abyss:["#a9ccff",-1,"l"],ad:["#fff0a0",-1,"b"],braut:["#ffb04a",-1,"b"],cazou:["#e9c6ff",1,"b"],jay:["#4fae3c",1,"f"],koga:["#ff6b78",1,"f"],prince:["#c77dff",6,"p"],scrab:["#fff",1.2,"b"],vini:["#fff",.6,"l"],xixz:["#ffc7dc",.8,"f"],
    ark:["#ffd98a",-1,"b"],betta:["#c9fff0",-1,"b"],calix:["#e6c4ff",-.8,"l"],dicrum:["#c9d79a",.8,"f"],fakie:["#e0b0ff",-1.4,"b"],guard:["#ffc06b",-1,"b"],ranium:["#c4ffa0",-.7,"l"],rapido:["#fff",1.8,"b"],se7en:["#ffe27a",1,"l"],moms:["#ffd9a0",-1,"b"]};
  var bits = [], current = "";

  /* Décor fixe : dessiné net, réduit puis agrandi pour l'adoucir (un filtre de flou
     figeait l'écran une demi-seconde). Le résultat est gardé tant que la taille ne change pas. */
  var done = {};
  function paint(canvas, id, at) {
    var W = canvas.width, H = canvas.height, key = W + "x" + H + "@" + at;
    if (!done[id] || done[id].key !== key) {
      done[id] = document.createElement("canvas");
      done[id].width = W;
      done[id].height = H;
      done[id].key = key;
      draw(done[id], id, at);
    }
    canvas.getContext("2d").drawImage(done[id], 0, 0);
    current = id;
    bits = Array.from({ length: (AIR[id] || AIR.abyss)[2] === "p" ? 100 : 42 }, function () {
      return { x: Math.random(), y: Math.random(), v: 0.4 + Math.random(), s: Math.random() * 6.28 };
    });
  }

  function draw(canvas, id, at) {
    var W = canvas.width, H = canvas.height, raw = document.createElement("canvas"), x = raw.getContext("2d");
    raw.width = W; raw.height = H;
    K = at;
    (SCENES[id] || SCENES.abyss)(x, W, H, seeded(id.charCodeAt(0) * 917 + id.length * 31));
    var c = canvas.getContext("2d"), small = document.createElement("canvas"), k = Math.min(1, 200 / H);
    small.width = Math.round(W * k); small.height = Math.round(H * k);
    small.getContext("2d").drawImage(raw, 0, 0, small.width, small.height);
    c.imageSmoothingQuality = "high";
    c.drawImage(small, 0, 0, W, H);
    /* flaque de lumière sous les pieds, bords assombris */
    c.save();
    c.translate(W * K, H * 0.93);
    c.scale(1, 0.2);
    P.halo(c, 0, 0, H * 0.42, "#ffffff66");
    c.restore();
    var v = c.createRadialGradient(W * K, H * 0.5, H * 0.35, W * K, H * 0.5, Math.max(W, H) * 0.8);
    v.addColorStop(0, "rgba(4,10,24,0)");
    v.addColorStop(1, "rgba(4,10,24,0.62)");
    c.fillStyle = v;
    c.fillRect(0, 0, W, H);
  }

  function air(canvas, dt) {
    var x = canvas.getContext("2d"), W = canvas.width, H = canvas.height, a = AIR[current] || AIR.abyss, k = a[2];
    x.clearRect(0, 0, W, H);
    x.fillStyle = a[0];
    x.globalAlpha = k === "p" ? 0.6 : 0.8;
    bits.forEach(function (p) {
      if (!CALM) { p.y += dt * a[1] * 0.09 * p.v * (k === "p" ? 1.6 : 1); p.s += dt; }
      if (p.y > 1.02) p.y = -0.02; else if (p.y < -0.02) p.y = 1.02;
      var X = (p.x + (k === "p" ? 0 : Math.sin(p.s) * 0.012)) * W, Y = p.y * H, s = 2 + p.v * 3;
      if (k === "p") x.fillRect(X, Y, 2, 16 + p.v * 14);
      else if (k === "l") {
        var q = s * (1 + Math.sin(p.s * 3));
        x.fillRect(X - q, Y - 0.7, 2 * q, 1.4);
        x.fillRect(X - 0.7, Y - q, 1.4, 2 * q);
      } else {
        x.beginPath();
        if (k === "f") x.ellipse(X, Y, s * 1.5, s * 0.7, p.s, 0, 7); else x.arc(X, Y, s * 0.6, 0, 7);
        x.fill();
      }
    });
    x.globalAlpha = 1;
  }

  window.LuxWorlds = { ids: Object.keys(SCENES), tint: function (id) { return TINT[id] || "#6addeb"; }, paint: paint, air: air };
})();
