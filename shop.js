/* =========================================================================
   Luxeria — LuxShop : la boutique
   -------------------------------------------------------------------------
   Quatrième page de la barre des menus : des rayons, puis un article en grand.
   Que de l'apparence, jamais un avantage en jeu. La bourse et les achats sont
   gardés sur l'appareil (luxeriaShop). Rien ne fait encore gagner de cristaux
   (décision de l'auteur) : tout le reste, achat compris, fonctionne.
   Les dessins et les noms de la bannière sont dans banner.js, les couleurs des
   champions dans anim3d.js (SKINS).
   ========================================================================= */
(function () {
  "use strict";

  var KEY = "luxeriaShop";
  var HEROES = ["abyss", "ad", "braut", "cazou", "jay", "koga", "prince", "scrab", "vini", "xixz"];      // champions photographiés dans chaque couleur (figurines/)
  var COLORS = { glace: "Glace", jade: "Jade", braise: "Braise", ombre: "Ombre" };
  /* un rayon par sorte ; id : celui de banner.js, ou une couleur de SKINS */
  var SHELVES = [
    { kind: "color", name: "Couleurs", one: "Couleur de champion", items: [
      { id: "glace", price: 400, text: "Blanc givré et bleu pâle, pour tous tes champions." },
      { id: "jade", price: 400, text: "Vert profond et reflets dorés, pour tous tes champions." },
      { id: "braise", price: 500, text: "Charbon et feu, pour tous tes champions." },
      { id: "ombre", price: 600, text: "Presque noir, avec une lueur violette, pour tous tes champions." }] },
    { kind: "frame", name: "Cadres", one: "Cadre de bannière", items: [
      { id: "arene", price: 250, text: "Pierre, bronze et fers de lance autour de ta photo." },
      { id: "vallee", price: 250, text: "Des épis de blé et des fleurs autour de ta photo." },
      { id: "glace", price: 300, text: "Des cristaux de glace autour de ta photo." },
      { id: "foudre", price: 300, text: "Des éclairs autour de ta photo." }] },
    { kind: "back", name: "Fonds", one: "Fond de bannière", items: [
      { id: "arene", price: 250, text: "L'Arène illuminée, sous la lune." },
      { id: "vallee", price: 250, text: "Les collines de la Vallée, au lever du soleil." },
      { id: "glace", price: 300, text: "Une aurore au-dessus des montagnes gelées." },
      { id: "foudre", price: 300, text: "L'orage gronde derrière ton pseudo." }] },
    { kind: "avatar", name: "Photos", one: "Photo de profil", items: [
      { id: "lune", price: 200, text: "Une lune d'or dans la nuit." },
      { id: "duel", price: 200, text: "Deux épées croisées." },
      { id: "oracle", price: 200, text: "L'œil qui voit tout." }] },
    { kind: "title", name: "Titres", one: "Titre", items: [
      { id: "stratege", price: 150, text: "Écrit sous ton pseudo, vu par tous les joueurs." },
      { id: "sanspeur", price: 150, text: "Écrit sous ton pseudo, vu par tous les joueurs." },
      { id: "legende", price: 500, text: "Écrit sous ton pseudo, vu par tous les joueurs." }] }
  ];
  var GEM = '<svg class="shop-gem" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.500l7 7-7 14-7-14z" fill="#64e1ee"/><path d="M12 1.500l7 7-7 14z" fill="#2597c4"/><path d="M12 1.500l3.500 7L12 22.500l-3.500-14z" fill="#b8f7ff"/></svg>';

  var open = false, shelf = SHELVES[0], item = null, hero = "braut";

  function el(id) { return document.getElementById(id); }

  /* ---------------- bourse et achats ---------------- */

  function load() {
    var p = null;
    try { p = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    p = p && typeof p === "object" ? p : {};
    return { crystals: Math.max(0, Math.floor(p.crystals) || 0), owned: Array.isArray(p.owned) ? p.owned.filter(function (o) { return typeof o === "string"; }) : [] };
  }
  function keep(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); return true; } catch (e) { return false; } }
  function owns(kind, id) { return load().owned.indexOf(kind + ":" + id) >= 0; }
  /* dessin et nombre ; le mot n'est que dit */
  function amount(n) { return GEM + n.toLocaleString("fr-FR") + '<span class="sr-only">' + (n > 1 ? " cristaux" : " cristal") + "</span>"; }
  function crystals(n) { return n.toLocaleString("fr-FR") + (n > 1 ? " cristaux" : " cristal"); }

  function buy() {
    var kind = shelf.kind, it = item;
    askConfirm({ title: "Acheter « " + nameOf(kind, it.id) + " »", text: crystals(it.price) + " seront retirés de ta bourse.", yes: "Acheter", no: "Annuler" }).then(function (yes) {
      if (!yes) return;
      var p = load();                                    // relue : un autre onglet a pu acheter entre-temps
      if (p.crystals < it.price || p.owned.indexOf(kind + ":" + it.id) >= 0) { render(); return; }
      p.crystals -= it.price;
      p.owned.push(kind + ":" + it.id);
      if (!keep(p)) { askInfo("Achat impossible", "Ce navigateur ne permet pas de garder tes achats. Rien n'a été retiré de ta bourse."); return; }
      render();
      focusMain();
    });
  }

  /* ---------------- porter ---------------- */

  function worn(kind, id) { return kind === "color" ? LuxMenu.favourite.id === hero && LuxMenu.favourite.skin === id : playerLook()[kind] === id; }
  function wear() {
    var kind = shelf.kind, id = item.id, look = {};
    if (kind === "color") { LuxShowcase.paint(hero, id); setHomeMenu(2); return; }      // dans Champions : on le voit en 3D, et on peut en faire son préféré
    if (kind === "title") LuxStory.setTitle(id);
    look[kind] = id;
    saveProfile(Object.assign(loadProfile(), look));
    render();
    focusMain();
  }

  /* ---------------- dessin ---------------- */

  function nameOf(kind, id) { return kind === "color" ? COLORS[id] : LuxBanner.choices[kind].list[id].name; }
  function champName(id) { var c = GAME.characters.find(function (o) { return o.id === id; }); return c ? c.name : id; }
  function figure(skin) { return '<img src="figurines/' + hero + "-" + skin + '.webp" width="560" height="560" alt="' + esc(champName(hero) + ", couleur " + COLORS[skin]) + '">'; }
  function back(id) { return '<svg class="shop-back-art" viewBox="0 0 400 104" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><use href="#bn-back-' + id + '"/></svg>'; }
  /* la bannière du joueur avec cet article */
  function tried(kind, id) { var look = {}; look[kind] = id; return LuxBanner.html(Object.assign(playerLook(), look)); }

  function art(kind, id) {
    if (kind === "color") return figure(id);
    if (kind === "frame") return LuxBanner.photo({ avatar: playerLook().avatar, frame: id });
    if (kind === "avatar") return LuxBanner.photo({ avatar: id, frame: "aucun" });
    return kind === "back" ? back(id) : "";
  }

  function tag(kind, it) {
    if (!owns(kind, it.id)) return '<span class="shop-price">' + '<span class="sr-only">Prix : </span>' + amount(it.price) + "</span>";
    return '<span class="shop-price got">' + (kind !== "color" && worn(kind, it.id) ? "Porté" : "Acheté") + "</span>";
  }

  function renderList() {
    el("shop-tabs").innerHTML = SHELVES.map(function (s) { return '<button type="button" data-shelf="' + s.kind + '" aria-pressed="' + (s === shelf) + '">' + s.name + "</button>"; }).join("");
    el("shop-list").dataset.kind = shelf.kind;
    el("shop-list").innerHTML = shelf.items.map(function (it) {
      var a = art(shelf.kind, it.id);
      return '<button type="button" class="shop-card" data-item="' + it.id + '">' + (a ? '<span class="shop-art">' + a + "</span>" : "") + "<b>" + esc(nameOf(shelf.kind, it.id)) + "</b>" + tag(shelf.kind, it) + "</button>";
    }).join("");
  }

  function renderView() {
    var kind = shelf.kind, id = item.id, got = owns(kind, id), purse = load().crystals, short = item.price - purse, on = got && kind !== "color" && worn(kind, id);
    el("shop-stage").dataset.kind = kind;
    el("shop-stage").innerHTML = kind === "color"
      ? '<button type="button" data-step="-1" aria-label="Champion précédent">‹</button><figure>' + figure(id) + "<figcaption>" + esc(champName(hero)) + '</figcaption></figure><button type="button" data-step="1" aria-label="Champion suivant">›</button>'
      : (kind === "frame" || kind === "avatar" ? '<div class="shop-big">' + art(kind, id) + "</div>" : "") + '<div class="shop-banner">' + tried(kind, id) + "</div>";
    el("shop-sheet").innerHTML = "<small>" + shelf.one + "</small><h2>" + esc(nameOf(kind, id)) + "</h2><p>" + item.text + "</p>" +
      (got ? "" : '<p class="shop-cost"><span class="sr-only">Prix : </span>' + amount(item.price) + "</p>") +
      (got ? '<button type="button" id="shop-wear"' + (on ? " disabled" : "") + ">" + (kind === "color" ? "Voir en 3D" : on ? "Porté" : "Porter") + "</button>"
        : '<button type="button" id="shop-buy"' + (short > 0 ? " disabled" : "") + ">" + (short > 0 ? "Il manque " + amount(short) : "Acheter") + "</button>") +
      (!got && short > 0 ? '<p class="shop-note">On ne peut pas encore gagner de cristaux.</p>' : "");
  }

  function render() {
    if (!open) return;
    el("shop-purse").innerHTML = '<span class="sr-only">Ta bourse : </span>' + amount(load().crystals);
    el("shop-tabs").hidden = el("shop-list").hidden = !!item;
    el("shop-back").hidden = el("shop-view").hidden = !item;
    if (item) renderView(); else renderList();
  }

  function focusMain() { (el("shop-sheet").querySelector("button:not(:disabled)") || el("shop-back")).focus({ preventScroll: true }); }
  function look(id) {
    item = shelf.items.find(function (it) { return it.id === id; });
    render();
    focusMain();
  }
  function leave() {
    var id = item.id;
    item = null;
    render();
    el("shop-list").querySelector('[data-item="' + id + '"]').focus({ preventScroll: true });
  }
  function step(dir) {
    hero = HEROES[(HEROES.indexOf(hero) + dir + HEROES.length) % HEROES.length];
    render();
    el("shop-stage").querySelector('[data-step="' + dir + '"]').focus({ preventScroll: true });
  }

  /* ---------------- page ---------------- */

  function enter() {
    var fav = LuxMenu.favourite.id;
    open = true;
    item = null;
    if (HEROES.indexOf(fav) >= 0) hero = fav;
    el("home-layout").classList.add("on-shop");
    el("panel-shop").classList.add("active");
    render();
  }
  function close() {
    if (!open) return;
    open = false;
    el("home-layout").classList.remove("on-shop");
    el("panel-shop").classList.remove("active");
  }

  /* Appelé par le clavier du menu (app.js) ; vrai si la touche a servi ici. */
  function key(e) {
    if (!open) return false;
    if (e.key === "Escape") { if (item) leave(); else setHomeMenu(1); return true; }
    if (!item || shelf.kind !== "color" || e.key !== "ArrowLeft" && e.key !== "ArrowRight") return false;
    step(e.key === "ArrowRight" ? 1 : -1);
    return true;
  }

  el("panel-shop").addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b || b.disabled) return;
    if (b.id === "shop-back") leave();
    else if (b.id === "shop-buy") buy();
    else if (b.id === "shop-wear") wear();
    else if (b.dataset.step) step(+b.dataset.step);
    else if (b.dataset.item) look(b.dataset.item);
    else if (b.dataset.shelf) {
      shelf = SHELVES.find(function (s) { return s.kind === b.dataset.shelf; });
      render();
      el("shop-list").scrollTop = 0;
      el("shop-tabs").querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
    }
  });

  window.LuxShop = {
    enter: enter, close: close, key: key, owns: owns,
    colors: function () { return Object.keys(COLORS).filter(function (id) { return owns("color", id); }); }
  };
  LuxBanner.refresh();                                   // un titre acheté n'est connu qu'à partir d'ici
})();
