/*
 * Salons : places, présence, reprise après coupure et recherche d'adversaire.
 * Les règles du jeu n'apparaissent pas ici : voir engine.js et host.js.
 */
"use strict";
const crypto = require("crypto");
const { createEngine, cleanMap } = require("./engine");

const TEAMS = ["A", "B", "C", "D"];
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/* Pseudo et bannière affichés dans le salon et avant le combat : jamais relayés sans contrôle. */
const PROFILE_AVATARS = ["bleu", "techno", "magie", "guide", "artiste", "bestial", "or", "lune", "duel", "oracle"];
const PROFILE_FRAMES = ["aucun", "feuille", "feu", "or", "arene", "vallee", "glace", "foudre"];
const PROFILE_BACKS = ["cristal", "royaume", "arene", "vallee", "glace", "foudre"];
const PROFILE_TITLES = ["aucun", "merci", "facile", "stratege", "sanspeur", "legende"];
function cleanProfile(p) {
  if (!p || typeof p !== "object" || typeof p.name !== "string") return null;
  const name = p.name.slice(0, 60).replace(/[\p{C}\s]+/gu, " ").trim().slice(0, 14).trim();
  if (!name) return null;
  const pick = (list, v) => (list.includes(v) ? v : list[0]);
  return {
    name, avatar: pick(PROFILE_AVATARS, p.avatar), frame: pick(PROFILE_FRAMES, p.frame), back: pick(PROFILE_BACKS, p.back), title: pick(PROFILE_TITLES, p.title),
    star: typeof p.star === "string" && /^[a-z0-9]{2,8}$/.test(p.star) ? p.star : null      /* champion préféré : mis en avant s'il est titulaire */
  };
}
const cleanMode = (m) => (m === "quad" || m === "rampage" ? m : "classic");
/* V1 et V1.X : réservées à ceux qui ont le code (le même que VERSION_CODE dans app.js). */
const VERSION_CODE = "4322";
const seatsFor = (mode) => (mode === "quad" ? 4 : 2);

function createLobby(options) {
  const opt = {
    lobbyGrace: 45000,       /* place gardée dans un salon en attente */
    gameGrace: 60000,        /* absence avant que l'ordinateur prenne le relais */
    emptyGrace: 240000,      /* salon vide avant fermeture */
    maxRooms: 150,
    maxRoomsPerIp: 12,       /* une seule adresse ne peut pas occuper tous les salons */
    onError: console.error
  };
  Object.keys(options || {}).forEach((k) => { if (options[k] !== undefined) opt[k] = options[k]; });
  const rooms = new Map();
  const queues = { classic: [], rampage: [], quad: [] };

  const send = (ws, obj) => { if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(obj)); } catch (e) {} } };
  const each = (room, fn) => TEAMS.forEach((t) => { if (room.seats[t]) fn(room.seats[t], t); });
  const list = (room) => TEAMS.filter((t) => room.seats[t]);

  function broadcast(room, obj, except) {
    let raw = null;
    each(room, (seat) => {
      if (!seat.ws || seat.ws === except || seat.ws.readyState !== 1) return;
      raw = raw || JSON.stringify(obj);
      try { seat.ws.send(raw); } catch (e) {}
    });
  }

  /* « Bot 1 » à « Bot 10 » : le même numéro pour tous, gardé d'une revanche à l'autre. */
  function botNumbers(room) {
    const now = {};
    room.bots.forEach((t) => {
      const taken = Object.values(room.numbers).concat(Object.values(now));
      const free = Array.from({ length: 10 }, (_, i) => i + 1).filter((n) => !taken.includes(n));
      now[t] = room.numbers[t] || free[crypto.randomInt(free.length)];
    });
    return (room.numbers = now);
  }

  function info(room) {
    return {
      type: "room", code: room.code, mode: room.mode, size: room.size, open: room.open, leader: room.leader,
      playing: !!room.engine, bots: room.bots.slice(), botNumbers: botNumbers(room), rematch: list(room).filter((t) => room.seats[t].again),
      players: list(room).map((t) => {
        const s = room.seats[t];
        return Object.assign({ name: null, avatar: null }, s.profile, { team: t, status: s.status });
      })
    };
  }
  const announce = (room) => broadcast(room, info(room));

  function newCode() {
    let code;
    do { code = Array.from({ length: 5 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join(""); } while (rooms.has(code));
    return code;
  }

  /* Peut-on ouvrir un salon de plus ? "" ou le message pour le joueur. */
  function roomRefusal(ws) {
    if (rooms.size >= opt.maxRooms) return "Trop de salons ouverts en ce moment. Réessayez dans quelques minutes.";
    if (ws.ip && [...rooms.values()].filter((r) => r.ip === ws.ip).length >= opt.maxRoomsPerIp) return "Trop de salons ouverts depuis votre connexion. Réessayez dans quelques minutes.";
    return "";
  }

  function createRoom(o) {
    const mode = cleanMode(o.mode);
    const room = {
      code: newCode(), mode, size: seatsFor(mode), open: !!o.open, quick: !!o.quick, leader: "A", seats: {}, bots: [], numbers: {},
      version: o.version, turnSeconds: o.difficulty === "debutant" ? 30 : 15, engine: null, config: null, timer: null, born: Date.now(), ip: o.ip
    };
    rooms.set(room.code, room);
    return room;
  }

  function closeRoom(room) {
    clearTimeout(room.timer);
    each(room, (s) => { clearTimeout(s.timer); if (s.ws) { s.ws.room = null; s.ws.team = null; } });
    if (room.engine) room.engine.dispose();
    room.engine = null;
    rooms.delete(room.code);
  }

  function seat(ws, room) {
    const team = TEAMS.slice(0, room.size).find((t) => !room.seats[t]);
    if (!team) return null;
    room.seats[team] = { ws, team, token: crypto.randomBytes(18).toString("base64url"), profile: ws.profile, status: "on", timer: null, again: false };
    room.bots = room.bots.filter((t) => t !== team);
    ws.room = room; ws.team = team;
    clearTimeout(room.timer);
    send(ws, Object.assign(info(room), { you: team, token: room.seats[team].token, fresh: true }));
    broadcast(room, info(room), ws);
    return team;
  }

  function freeSeat(room, team) {
    const s = room.seats[team];
    if (!s) return;
    clearTimeout(s.timer);
    if (s.ws) { s.ws.room = null; s.ws.team = null; }
    delete room.seats[team];
    if (!list(room).length) return closeRoom(room);
    if (room.leader === team) room.leader = list(room).find((t) => room.seats[t].status === "on") || list(room)[0];
    if (room.led === team) room.led = "";
    if (!tryRematch(room)) announce(room);
  }

  /* Tout le monde est parti : la partie attend un peu, puis s'efface. */
  function checkEmpty(room) {
    clearTimeout(room.timer);
    if (list(room).some((t) => room.seats[t].status === "on")) return;
    room.timer = setTimeout(() => closeRoom(room), opt.emptyGrace);
  }

  function setStatus(room, team, status) {
    const s = room.seats[team];
    s.status = status;
    if (room.engine) room.engine.presence(team, status === "on" ? "on" : status === "off" ? "off" : "ai");
    if (status !== "on" && room.leader === team) {
      room.leader = list(room).find((t) => room.seats[t].status === "on") || team;
      if (room.leader !== team) room.led = team;
    }
    if (status === "on" && room.led === team) { room.leader = team; room.led = ""; }      /* le meneur qui revient d'une coupure retrouve la main */
    if (!tryRematch(room)) announce(room);
    checkEmpty(room);
  }

  /* Coupure : la place est gardée, puis confiée à l'ordinateur si l'absence dure. */
  function lost(ws) {
    unqueue(ws);
    const room = ws.room, team = ws.team;
    ws.room = null; ws.team = null;
    if (!room || !room.seats[team] || room.seats[team].ws !== ws) return;
    const s = room.seats[team];
    s.ws = null;
    clearTimeout(s.timer);
    setStatus(room, team, "off");
    s.timer = setTimeout(() => {
      if (room.seats[team] !== s || s.status !== "off") return;
      if (room.engine) setStatus(room, team, "away"); else freeSeat(room, team);
    }, room.engine ? opt.gameGrace : opt.lobbyGrace);
  }

  function leave(ws) {
    unqueue(ws);
    const room = ws.room, team = ws.team;
    ws.room = null; ws.team = null;
    if (!room || !room.seats[team]) return;
    const s = room.seats[team];
    s.ws = null;
    clearTimeout(s.timer);
    if (!room.engine || room.engine.info().winner) return freeSeat(room, team);
    s.token = null;                         /* départ volontaire : place cédée */
    if (!list(room).some((t) => t !== team && room.seats[t].token)) return closeRoom(room);
    setStatus(room, team, "left");
  }

  function resume(ws, msg) {
    const room = rooms.get(String(msg.code || "").toUpperCase());
    const s = room && list(room).map((t) => room.seats[t]).find((x) => x.token && x.token === msg.token);
    if (!s) return send(ws, { type: "session-lost" });
    unqueue(ws);
    if (ws.room && ws.room !== room) leave(ws);
    if (s.ws && s.ws !== ws) {
      const old = s.ws;
      old.room = null; old.team = null;
      send(old, { type: "replaced" });
      try { old.close(4001, "ouvert ailleurs"); } catch (e) {}
    }
    clearTimeout(s.timer);
    s.ws = ws;
    if (ws.profile) s.profile = ws.profile; else ws.profile = s.profile;
    ws.room = room; ws.team = s.team;
    send(ws, Object.assign(info(room), { you: s.team, token: s.token, resumed: true }));
    setStatus(room, s.team, "on");
    if (room.engine) room.engine.resync(s.team);
  }

  /* ---------- lancement et revanche ---------- */

  function startGame(room, cfg) {
    room.config = cfg;
    each(room, (s) => { s.again = false; });
    const humans = list(room);
    if (!room.engine) {
      room.engine = createEngine({
        mode: room.mode, version: room.version, turnSeconds: room.turnSeconds, speed: opt.speed, onError: opt.onError,
        send(team, obj) {
          if (team) { const s = room.seats[team]; if (s) send(s.ws, obj); } else broadcast(room, obj);
        }
      });
    }
    room.humans = humans;
    humans.forEach((t) => { if (room.seats[t].status !== "on") room.engine.presence(t, room.seats[t].status === "off" ? "off" : "ai"); });
    announce(room);
    room.engine.start({ mapName: cfg.mapName, map: cfg.map, method: cfg.method, humans, bots: room.bots });
  }

  function onStart(ws, msg) {
    const room = ws.room;
    if (!room || room.engine || room.leader !== ws.team) return;
    if (Array.isArray(msg.bots)) room.bots = TEAMS.slice(0, room.size).filter((t) => !room.seats[t] && msg.bots.includes(t));
    if (list(room).length + room.bots.length < room.size) return send(ws, { type: "room-error", message: "Il reste une place libre." });
    const mapName = typeof msg.mapName === "string" ? msg.mapName.slice(0, 60) : "map1";
    const custom = /^user-[\w-]+$/.test(mapName) && msg.map ? cleanMap(msg.map, mapName) : null;
    startGame(room, { mapName, map: custom, method: msg.method });
  }

  function onBots(ws, msg) {
    const room = ws.room;
    if (!room || room.engine || room.leader !== ws.team) return;
    room.bots = msg.on ? TEAMS.slice(0, room.size).filter((t) => !room.seats[t]) : [];
    announce(room);
  }

  function onRematch(ws) {
    const room = ws.room;
    if (!room || !room.engine || !room.engine.info().winner) return;
    room.seats[ws.team].again = true;
    if (!tryRematch(room)) announce(room);
  }
  /* Rejugée à chaque demande et à chaque départ : personne n'attend un joueur déjà parti. */
  function tryRematch(room) {
    if (!room.engine || !room.engine.info().winner) return false;
    const keen = list(room).find((t) => room.seats[t].again && room.seats[t].status === "on");
    if (!keen) return false;
    /* Les places abandonnées passent à l'ordinateur pour la revanche. */
    list(room).forEach((t) => { if (room.seats[t].status !== "on" && room.seats[t].status !== "off") { clearTimeout(room.seats[t].timer); delete room.seats[t]; if (!room.bots.includes(t)) room.bots.push(t); } });
    room.bots = TEAMS.slice(0, room.size).filter((t) => !room.seats[t]);
    if (!room.seats[room.leader]) room.leader = keen;
    if (!list(room).every((t) => room.seats[t].again)) return false;
    room.engine.dispose();
    room.engine = null;
    startGame(room, room.config);
    return true;
  }

  /* ---------- recherche d'adversaire ---------- */

  /* Chacun sait combien attendent avec lui : même mode, même version du jeu. */
  function tellQueue(q) {
    q.forEach((w) => send(w, { type: "queue", found: q.filter((v) => v.version === w.version).length, need: w.queueNeed }));
  }
  function unqueue(ws) {
    Object.values(queues).forEach((q) => { const i = q.indexOf(ws); if (i >= 0) { q.splice(i, 1); tellQueue(q); } });
  }
  function onQuick(ws, msg) {
    const mode = cleanMode(msg.mode), need = seatsFor(mode), q = queues[mode];
    unqueue(ws);
    if (ws.room) leave(ws);
    /* D'abord un salon ouvert qui attend déjà quelqu'un. */
    const waiting = [...rooms.values()].find((r) => r.open && !r.engine && r.mode === mode && r.version === ws.version && list(r).length + 0 < r.size && r.seats[r.leader].status === "on");
    if (waiting) { seat(ws, waiting); return; }
    const refusal = roomRefusal(ws);
    if (refusal) { send(ws, { type: "queue", found: 0, need: 0, off: true }); return send(ws, { type: "room-error", message: refusal }); }
    ws.queueNeed = need;
    q.push(ws);
    const same = q.filter((w) => w.readyState === 1 && w.version === ws.version);
    if (same.length >= need) {
      const group = same.slice(0, need);
      group.forEach((w) => q.splice(q.indexOf(w), 1));
      const room = createRoom({ ip: ws.ip, mode, version: ws.version, difficulty: group[0].difficulty, quick: true });
      group.forEach((w) => seat(w, room));
      startGame(room, { mapName: "", map: null, method: "free" });
    }
    tellQueue(q);
  }

  /* Un salon dont l'hôte est coupé n'est pas proposé : personne ne pourrait lancer la partie. */
  function openRooms(ws) {
    return [...rooms.values()].filter((r) => r.open && !r.engine && list(r).length < r.size && r.version === ws.version && r.seats[r.leader].status === "on").slice(0, 20).map((r) => {
      const host = r.seats[r.leader];
      return { code: r.code, mode: r.mode, size: r.size, count: list(r).length, host: host.profile ? host.profile.name : "Joueur", avatar: host.profile ? host.profile.avatar : null };
    });
  }

  /* ---------- messages ---------- */

  function onMessage(ws, msg) {
    const t = msg.type;
    if (t === "ping") return send(ws, { type: "pong", t: msg.t });
    if (t === "bye") return lost(ws);                     /* page fermée ou rechargée : dit avant que la connexion ne se ferme */
    if (["create", "join", "quick", "hello", "resume"].includes(t)) {
      const p = cleanProfile(msg.profile);
      if (p) ws.profile = p;
      if (["v0.1", "v1", "v1x"].includes(msg.version)) ws.version = msg.versionCode === VERSION_CODE ? msg.version : "v0.1";
      ws.difficulty = msg.difficulty === "debutant" ? "debutant" : "expert";
    }
    switch (t) {
      case "hello": return send(ws, { type: "rooms", list: openRooms(ws) });
      case "rooms": return send(ws, { type: "rooms", list: openRooms(ws) });
      case "create": {
        unqueue(ws);
        if (ws.room) leave(ws);
        const refusal = roomRefusal(ws);
        if (refusal) return send(ws, { type: "room-error", message: refusal });
        const room = createRoom({ ip: ws.ip, mode: msg.mode, version: ws.version, difficulty: ws.difficulty, open: msg.open });
        seat(ws, room);
        return;
      }
      case "join": {
        const room = rooms.get(String(msg.code || "").trim().toUpperCase());
        if (!room) return send(ws, { type: "room-error", message: "Ce code ne correspond à aucun salon. Vérifiez-le avec votre ami." });
        if (ws.room === room) return;
        if (room.version !== "v0.1" && ws.version === "v0.1") return send(ws, { type: "room-error", message: "Ce salon utilise une version verrouillée du jeu." });
        if (room.engine) return send(ws, { type: "room-error", message: "La partie de ce salon a déjà commencé." });
        if (list(room).length >= room.size) return send(ws, { type: "room-error", message: "Ce salon est complet." });
        unqueue(ws);
        if (ws.room) leave(ws);
        seat(ws, room);
        return;
      }
      case "resume": return resume(ws, msg);
      case "check": {
        const room = rooms.get(String(msg.code || "").toUpperCase());
        const s = room && list(room).map((k) => room.seats[k]).find((x) => x.token && x.token === msg.token);
        return send(ws, { type: "session", alive: !!s && !(room.engine && room.engine.info().winner), mode: room && room.mode, code: room && room.code });
      }
      case "quick": return onQuick(ws, msg);
      case "unqueue": unqueue(ws); return send(ws, { type: "queue", found: 0, need: 0, off: true });
      case "leave": leave(ws); return send(ws, { type: "left" });
      case "open": if (ws.room && ws.room.leader === ws.team && !ws.room.engine) { ws.room.open = !!msg.on; announce(ws.room); } return;
      case "bots": return onBots(ws, msg);
      case "start": return onStart(ws, msg);
      case "rematch": return onRematch(ws);
      default:
        if (ws.room && ws.room.engine) ws.room.engine.message(ws.team, msg);
    }
  }

  return {
    onMessage, lost, rooms,
    stats: () => ({ rooms: rooms.size, playing: [...rooms.values()].filter((r) => r.engine).length }),
    dispose() { [...rooms.values()].forEach(closeRoom); }
  };
}

module.exports = { createLobby, cleanProfile, PROFILE_AVATARS };
