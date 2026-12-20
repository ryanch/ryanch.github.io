// Deterministic tick simulation. No DOM or canvas here, so this module can be
// ported (e.g. to Swift) or run headless in tests.
//
// Level  = static JSON (map, raw-material sources, trucks, goal).
// Design = what the player built (rooms, their ports and critters).
// Sim    = runtime state created from Level + Design.

import { CRITTERS, ROOM_SIZE as N, PORT_INDEX, MAX_PATH, MAX_STATIONS_PER_ROOM, DX, DY, recipeOuts } from './data.js';

export const opp = (s) => (s + 2) % 4;
export const key = (x, y) => x + ',' + y;
const inBounds = (x, y) => x >= 0 && y >= 0 && x < N && y < N;

/** Cell inside a room where the port for `side` sits. */
export function portCell(side) {
  const m = PORT_INDEX, e = N - 1;
  return [[m, 0], [e, m], [m, e], [0, m]][side];
}

export const isStation = (type) => CRITTERS[type]?.kind === 'station';

/** Items a pantry tile sends, in order (a mixed pantry cycles through several). */
export const sourceItems = (t) => t.items || [t.item];

/** Pillar cells ([[x, y], ...]) fixed by the level for a room built at map slot (x, y). */
export function pillarsAt(level, x, y) {
  return level.pillars?.find((p) => p.x === x && p.y === y)?.cells || [];
}

/**
 * Map spots where a room could never help, as [[x, y], ...].
 *
 * Items cross each wall one way only, so a useful spot must lie on a route from a pantry to the
 * truck that never crosses a wall both ways. Model the map as a graph: open spots, plus one leaf per
 * pantry or truck side (so a pantry is never a shortcut between two spots). A route may loop around
 * any cycle, but it can cross a bridge (a link whose removal splits the graph) only once. So spot S
 * is useful when some pantry leaf P and truck leaf T are connected to it and no bridge has P and T
 * on one side and S on the other.
 */
export function deadSpots(level) {
  const { w, h } = level.map;
  const tileAt = new Map(level.tiles.map((t) => [key(t.x, t.y), t]));
  const free = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!tileAt.has(key(x, y))) free.push(key(x, y));
  const isFree = new Set(free);
  const edges = [], pantries = [], trucks = [];
  for (const k of free) {
    const [x, y] = k.split(',').map(Number);
    for (let s = 0; s < 4; s++) {
      const nk = key(x + DX[s], y + DY[s]), t = tileAt.get(nk);
      if (isFree.has(nk) && k < nk) edges.push([k, nk]);
      else if (t?.type === 'source' || t?.type === 'truck') {
        const leaf = `${t.type}:${nk}>${k}`;
        edges.push([k, leaf]);
        (t.type === 'source' ? pantries : trucks).push(leaf);
      }
    }
  }
  // Connected parts of the graph without edge number `skip`: node -> part id.
  const parts = (skip) => {
    const adj = new Map();
    edges.forEach(([a, b], i) => {
      if (i === skip) return;
      if (!adj.has(a)) adj.set(a, []);
      if (!adj.has(b)) adj.set(b, []);
      adj.get(a).push(b); adj.get(b).push(a);
    });
    const part = new Map();
    for (const start of [...free, ...pantries, ...trucks]) {
      if (part.has(start)) continue;
      part.set(start, start);
      const todo = [start];
      while (todo.length) for (const n of adj.get(todo.pop()) || []) if (!part.has(n)) { part.set(n, start); todo.push(n); }
    }
    return part;
  };
  const whole = parts(-1);
  const cuts = edges.map((_, i) => parts(i)).filter((p) => edges.some(([a, b]) => p.get(a) !== p.get(b)));
  const useful = (k) => pantries.some((pl) => trucks.some((tl) =>
    whole.get(pl) === whole.get(k) && whole.get(tl) === whole.get(k) &&
    cuts.every((c) => !(c.get(pl) === c.get(tl) && c.get(k) !== c.get(pl)))));
  return free.filter((k) => !useful(k)).map((k) => k.split(',').map(Number));
}

/** The level with every dead spot filled in, so nothing can be built there. */
export function withDeadSpots(level) {
  return { ...level, tiles: [...level.tiles, ...deadSpots(level).map(([x, y]) => ({ type: 'block', x, y, auto: true }))] };
}

/** Rule check for a room design: returns a list of problems (empty = valid). */
export function roomProblems(room, pillars = []) {
  const problems = [];
  const pillarSet = new Set(pillars.map(([x, y]) => key(x, y)));
  const seen = new Set();
  for (const c of room.critters) {
    if (pillarSet.has(key(c.x, c.y))) problems.push(`${c.type} on a pillar`);
    if (c.x < 0 || c.y < 0 || c.x >= N || c.y >= N) problems.push(`${c.type} outside the room`);
    if (seen.has(key(c.x, c.y))) problems.push(`two critters on ${c.x},${c.y}`);
    seen.add(key(c.x, c.y));
  }
  const stations = room.critters.filter((c) => isStation(c.type)).length;
  if (stations > MAX_STATIONS_PER_ROOM) problems.push(`${stations} stations (max ${MAX_STATIONS_PER_ROOM})`);
  return problems;
}

export function createSim(level, design) {
  const tiles = new Map();
  for (const t of level.tiles) tiles.set(key(t.x, t.y), { ...t, timers: [0, 0, 0, 0], sent: 0, lost: 0 });
  const rooms = design.rooms.map((r) => buildRoom(r, pillarsAt(level, r.x, r.y)));
  return {
    tick: 0,
    goal: level.goal,
    delivered: 0,
    done: false,
    doneTick: null,
    tiles,
    rooms,
    roomAt: new Map(rooms.map((r) => [key(r.x, r.y), r])),
    roomById: new Map(rooms.map((r) => [r.id, r])),
  };
}

function buildRoom(r, pillars = []) {
  const room = {
    id: r.id, x: r.x, y: r.y,
    ports: [...r.ports],
    items: new Array(N * N).fill(null),   // loose items lying on floor cells
    cells: new Array(N * N).fill(null),   // static critters (beetles, stations)
    ants: [],
    stations: [],
  };
  for (const [x, y] of pillars) room.cells[y * N + x] = { kind: 'wall', type: 'pillar' };
  for (const c of r.critters) {
    const def = CRITTERS[c.type];
    if (room.cells[c.y * N + c.x]?.kind === 'wall') continue;
    if (!def) continue;
    if (def.kind === 'walker') {
      room.ants.push({
        type: c.type, home: { x: c.x, y: c.y }, dir: c.dir,
        x: c.x, y: c.y, px: c.x, py: c.y, cur: c.dir,
        path: [], state: 'home', carry: null, wait: 0,
      });
    } else if (def.kind === 'turner') {
      room.cells[c.y * N + c.x] = { kind: 'turner', type: c.type, dir: c.dir };
    } else if (def.kind === 'sorter') {
      room.cells[c.y * N + c.x] = { kind: 'sorter', type: c.type, dir: c.dir, item: c.item };
    } else {
      // Storage critters share the station plumbing: ants feed them, and they push items out.
      // outputs: items made but not yet placed, each with the side it leaves from
      const s = { kind: 'station', queue: def.kind === 'storage' ? [] : null, type: c.type, dir: c.dir, x: c.x, y: c.y, held: {}, recipe: null, timer: 0, outputs: [] };
      room.cells[c.y * N + c.x] = s;
      room.stations.push(s);
    }
  }
  return room;
}

// ---------- stations ----------

function counts(list) {
  const m = {};
  for (const k of list) m[k] = (m[k] || 0) + 1;
  return m;
}

/** Would `held` plus one `add` still fit inside recipe `r` (plus `spare` extra of each ingredient)? */
function fits(r, held, add, spare = 0) {
  const need = counts(r.in);
  const h = { ...held, [add]: (held[add] || 0) + 1 };
  return Object.keys(h).every((k) => need[k] && need[k] + spare >= h[k]);
}

function satisfied(r, held) {
  const need = counts(r.in);
  return Object.keys(need).every((k) => (held[k] || 0) >= need[k]);
}

export function stationAccepts(s, item) {
  const def = CRITTERS[s.type];
  if (s.queue) return s.queue.length < def.capacity;
  if (s.outputs.length || s.recipe) return false;
  return def.recipes.some((r) => fits(r, s.held, item, def.spare || 0));
}

function stationTake(s, item) {
  if (!stationAccepts(s, item)) return false;
  if (s.queue) { s.queue.push(item); return true; }
  s.held[item] = (s.held[item] || 0) + 1;
  return true;
}

/** Offer an item to a room cell: stations take it, otherwise it lands on an empty floor cell. */
function offer(room, x, y, item) {
  const occ = room.cells[y * N + x];
  if (occ && occ.kind === 'station') return stationTake(occ, item);
  if (occ && occ.kind === 'wall') return false;
  if (room.items[y * N + x] != null) return false;
  room.items[y * N + x] = item;
  return true;
}

function stationTick(room, s) {
  if (s.queue) {
    // storage: let the oldest item out of the arrow side, one per tick
    const fx = s.x + DX[s.dir], fy = s.y + DY[s.dir];
    if (s.queue.length && inBounds(fx, fy) && offer(room, fx, fy, s.queue[0])) s.queue.shift();
    return;
  }
  if (s.outputs.length) {
    s.outputs = s.outputs.filter((o) => {
      const fx = s.x + DX[o.dir], fy = s.y + DY[o.dir];
      return !(inBounds(fx, fy) && offer(room, fx, fy, o.item));
    });
    return;
  }
  if (s.recipe) {
    s.timer--;
    if (s.timer <= 0) {
      s.outputs = recipeOuts(s.recipe).map((item, k) => ({ item, dir: (s.dir + k) % 4 }));
      // use up the recipe's ingredients; any spares stay for the next batch
      for (const k of s.recipe.in) if (!--s.held[k]) delete s.held[k];
      s.recipe = null;
    }
    return;
  }
  for (const r of CRITTERS[s.type].recipes) {
    if (satisfied(r, s.held)) {
      s.recipe = r;
      s.timer = r.time;
      break;
    }
  }
}

// ---------- ants ----------

/** Does a static cell turn an ant carrying `item`? Returns the new direction, or null. */
function turnFor(occ, item) {
  if (!occ) return null;
  if (occ.kind === 'turner') return occ.dir;
  if (occ.kind === 'sorter' && occ.item === item) return occ.dir;
  return null;
}

/** Where an ant starting at `home` facing `dir` will walk while carrying `item`
 *  (used for the route preview; sorters only turn it if `item` matches). */
export function previewRoute(room, home, dir, item = null) {
  const pts = [[home.x, home.y]];
  let x = home.x, y = home.y, d = dir, end = 'wall', station = null;
  for (let i = 0; ; i++) {
    if (i >= MAX_PATH) { end = 'loop'; break; }
    const nx = x + DX[d], ny = y + DY[d];
    if (!inBounds(nx, ny)) break;
    const occ = room.cells[ny * N + nx];
    if (occ && occ.kind === 'station') { end = 'station'; station = [nx, ny]; break; }
    if (occ && occ.kind === 'wall') break;
    x = nx; y = ny;
    pts.push([x, y]);
    const t = turnFor(occ, item);
    if (t != null) d = t;
  }
  return { pts, end, station, dir: d };
}

function antTick(room, a) {
  a.px = a.x; a.py = a.y;
  const i = a.y * N + a.x;

  if (a.state === 'home') {
    if (room.items[i] != null) {
      a.carry = room.items[i];
      room.items[i] = null;
      a.state = 'out';
      a.cur = a.dir;
      a.path = [];
    }
    return;
  }

  if (a.state === 'out') {
    const nx = a.x + DX[a.cur], ny = a.y + DY[a.cur];
    const inside = inBounds(nx, ny);
    const occ = inside ? room.cells[ny * N + nx] : null;
    const blocked = !inside || (occ && (occ.kind === 'station' || occ.kind === 'wall')) || a.path.length >= MAX_PATH;
    if (!blocked) {
      a.path.push([a.x, a.y]);
      a.x = nx; a.y = ny;
      const t = turnFor(occ, a.carry);
      if (t != null) a.cur = t;
      return;
    }
    // End of the route: hand the item to the station in front, or drop it here.
    let ok;
    if (occ && occ.kind === 'station') ok = stationTake(occ, a.carry);
    else if (room.items[i] == null) { room.items[i] = a.carry; ok = true; }
    if (ok) { a.carry = null; a.state = 'back'; a.wait = 0; }
    else a.wait++;
    return;
  }

  // walking back along the remembered path
  if (a.path.length) {
    const [x, y] = a.path.pop();
    a.x = x; a.y = y;
  }
  if (!a.path.length) { a.state = 'home'; a.cur = a.dir; }
}

// ---------- map-level links ----------

/** Neighbour of room `r` on `side`: {tile} | {room} | null */
export function neighbor(sim, r, side) {
  const k = key(r.x + DX[side], r.y + DY[side]);
  if (sim.tiles.has(k)) return { tile: sim.tiles.get(k) };
  if (sim.roomAt.has(k)) return { room: sim.roomAt.get(k) };
  return null;
}

/** Is this port connected to something that matches it? */
export function portLinked(sim, r, side) {
  const p = r.ports[side];
  if (p === 'off') return false;
  const n = neighbor(sim, r, side);
  if (!n) return false;
  if (p === 'in') return n.tile ? n.tile.type === 'source' : n.room.ports[opp(side)] === 'out';
  return n.tile ? n.tile.type === 'truck' : n.room.ports[opp(side)] === 'in';
}

// ---------- main step ----------

/** Has a delivery van got any trips left? */
export const vanLeft = (t) => t.limit - t.sent - t.lost;

/** A delivery van (`burst` source): every `every` ticks it unloads `burst` items, one per tick,
 *  onto the door of the first room with an IN port facing it. It doesn't wait: an item that
 *  can't be put down is lost. It sends `limit` items in all. */
function vanTick(sim, t) {
  if (vanLeft(t) <= 0 || (sim.tick - 1) % t.every >= t.burst) return;
  for (let s = 0; s < 4; s++) {
    const r = sim.roomAt.get(key(t.x + DX[s], t.y + DY[s]));
    const side = opp(s);
    if (!r || r.ports[side] !== 'in') continue;
    const [cx, cy] = portCell(side);
    if (offer(r, cx, cy, t.item)) t.sent++; else t.lost++;
    return;
  }
}

export function step(sim) {
  if (sim.done) return;
  sim.tick++;

  // 1. Raw-material sources push into adjacent rooms with an IN port facing them.
  for (const t of sim.tiles.values()) {
    if (t.type !== 'source') continue;
    if (t.burst) { vanTick(sim, t); continue; }
    for (let s = 0; s < 4; s++) {
      const r = sim.roomAt.get(key(t.x + DX[s], t.y + DY[s]));
      const side = opp(s);
      if (!r || r.ports[side] !== 'in') continue;
      if (t.timers[s] > 0) { t.timers[s]--; continue; }
      const [cx, cy] = portCell(side);
      const items = sourceItems(t);
      if (offer(r, cx, cy, items[t.sent % items.length])) { t.sent++; t.timers[s] = (t.every || 1) - 1; }
    }
  }

  // 2. Items sitting on OUT ports move to the neighbouring room / truck.
  for (const r of sim.rooms) {
    for (let s = 0; s < 4; s++) {
      if (r.ports[s] !== 'out') continue;
      const [cx, cy] = portCell(s);
      const idx = cy * N + cx;
      const item = r.items[idx];
      if (item == null) continue;
      const n = neighbor(sim, r, s);
      if (!n) continue;
      if (n.tile) {
        if (n.tile.type === 'truck' && item === sim.goal.item) {
          r.items[idx] = null;
          sim.delivered++;
        }
      } else if (n.room.ports[opp(s)] === 'in') {
        const [tx, ty] = portCell(opp(s));
        if (offer(n.room, tx, ty, item)) r.items[idx] = null;
      }
    }
  }

  // 3. Inside each room: stations first, then ants.
  for (const r of sim.rooms) {
    for (const s of r.stations) stationTick(r, s);
    for (const a of r.ants) antTick(r, a);
  }

  if (sim.delivered >= sim.goal.count) {
    sim.done = true;
    sim.doneTick = sim.tick;
  }
}

/** Every critter placed in every room, stations included. */
export function critterCount(design) {
  return design.rooms.reduce((n, r) => n + r.critters.length, 0);
}

/** [goal met, few-critters target met, time target met] */
export function starsFor(level, design, sim) {
  const done = sim.done;
  return [done, done && critterCount(design) <= level.stars.critters, done && sim.doneTick <= level.stars.ticks];
}
