// UI controller: screens, input, game loop. Game rules live in sim.js.

import { CRITTERS, ITEMS, ROOM_COLORS, ROOM_SIZE, TICK_MS, DX, DY, recipeOuts } from './data.js';
import { createSim, step, starsFor, critterCount, key, opp, isStation, roomProblems, pillarsAt, sourceItems, vanLeft } from './sim.js';
import { loadLevelList, loadLevel } from './levels.js';
import * as store from './store.js';
import { drawMapView, drawRoomView, mapGeo, roomGeo } from './render.js';

const SPEEDS = [1, 2, 4, 8];
const $ = (id) => document.getElementById(id);
const canvas = $('board');
const ctx = canvas.getContext('2d');
let W = 0, H = 0;

const S = {
  levels: [],
  level: null,
  design: null,
  sim: null,
  view: 'levels',      // 'levels' | 'map' | 'room'
  roomId: null,
  tool: 'ant',
  sortItem: null,      // item the Sorter tool will sort
  running: false,
  speed: 1,
  acc: 0,
  alpha: 1,
  drag: null,
};
let saveData = store.load();

// ---------- persistence ----------

function levelSave(id) {
  if (!saveData.levels[id]) saveData.levels[id] = { design: null, best: null };
  return saveData.levels[id];
}

function persist() {
  levelSave(S.level.id).design = S.design;
  store.save(saveData);
}

/** Items that can turn up in this level, for the Sorter's item picker. Mixed-pantry items first. */
function levelItems(level) {
  const out = [];
  const add = (it) => { if (!out.includes(it)) out.push(it); };
  const sources = level.tiles.filter((t) => t.type === 'source');
  sources.filter((t) => t.items).forEach((t) => t.items.forEach(add));
  sources.forEach((t) => sourceItems(t).forEach(add));
  for (const c of level.critters) for (const r of CRITTERS[c].recipes || []) { r.in.forEach(add); recipeOuts(r).forEach(add); }
  return out;
}

/** Drop saved rooms that no longer fit the level (e.g. after the JSON was edited). */
function sanitize(design, level) {
  const tiles = new Set(level.tiles.map((t) => key(t.x, t.y)));
  const seen = new Set();
  const rooms = (design?.rooms || []).filter((r) => {
    const k = key(r.x, r.y);
    const ok = r.x >= 0 && r.y >= 0 && r.x < level.map.w && r.y < level.map.h && !tiles.has(k) && !seen.has(k);
    seen.add(k);
    return ok;
  });
  for (const r of rooms) {
    // Keep only critters that are valid in this level, inside the room, and within the station limit.
    const kept = [];
    for (const c of r.critters) {
      if (!level.critters.includes(c.type)) continue;
      if (c.type === 'sorter' && !levelItems(level).includes(c.item)) c.item = levelItems(level)[0];
      if (roomProblems({ critters: [...kept, c] }, pillarsAt(level, r.x, r.y)).length) continue;
      kept.push(c);
    }
    r.critters = kept;
  }
  return { rooms };
}

// ---------- sim control ----------

function resetSim() {
  S.sim = createSim(S.level, S.design);
  S.running = false;
  S.acc = 0;
  S.alpha = 1;
  updateControls();
}

function designChanged() {
  const wasRunning = S.sim && S.sim.tick > 0;
  persist();
  resetSim();
  if (wasRunning) toast('Changed the design, so the bakery was reset');
}

function onDone() {
  S.running = false;
  updateControls();
  const stars = starsFor(S.level, S.design, S.sim);
  const ls = levelSave(S.level.id);
  const used = critterCount(S.design);
  const prev = ls.best?.stars || [false, false, false];
  ls.best = {
    stars: stars.map((v, i) => v || prev[i]),
    ticks: Math.min(ls.best?.ticks ?? Infinity, S.sim.doneTick),
    critters: Math.min(ls.best?.critters ?? Infinity, used),
  };
  store.save(saveData);
  const idx = S.levels.findIndex((l) => l.id === S.level.id);
  const next = S.levels[idx + 1];
  const g = S.level.goal, t = S.level.stars;
  showModal(`
    <h2>Order complete!</h2>
    <div class="big-stars">${stars.map((v) => (v ? '⭐' : '☆')).join('')}</div>
    <div class="star-row">${stars[0] ? '⭐' : '☆'} Delivered ${g.count} ${ITEMS[g.item].emoji}</div>
    <div class="star-row">${stars[1] ? '⭐' : '☆'} Used ${used} critter${used === 1 ? '' : 's'} (target ≤ ${t.critters})</div>
    <div class="star-row">${stars[2] ? '⭐' : '☆'} Took ${S.sim.doneTick} ticks (target ≤ ${t.ticks})</div>
  `, [
    { label: 'Keep tinkering', action: () => {} },
    next ? { label: 'Next level', primary: true, action: () => openLevel(next.id) } : { label: 'Levels', primary: true, action: showLevels },
  ]);
}

// ---------- screens ----------

async function showLevels() {
  S.view = 'levels';
  S.running = false;
  $('game-screen').hidden = true;
  $('levels-screen').hidden = false;
  if (!S.levels.length) {
    try { S.levels = await loadLevelList(); }
    catch (e) {
      $('level-list').innerHTML = `<p>Could not load levels. Serve this folder over HTTP (e.g. <code>python3 -m http.server</code>), not file://.</p>`;
      return;
    }
  }
  const list = $('level-list');
  list.innerHTML = '';
  S.levels.forEach((l, i) => {
    const best = saveData.levels[l.id]?.best;
    const stars = best ? best.stars.map((v) => (v ? '⭐' : '☆')).join('') : '☆☆☆';
    const b = document.createElement('button');
    b.className = 'level-card';
    b.innerHTML = `<span class="num">${i + 1}</span><span><div class="name">${l.name}</div>
      <div class="goal">Make ${l.goal.count} ${ITEMS[l.goal.item].emoji} ${ITEMS[l.goal.item].plural.toLowerCase()}</div></span>
      <span class="stars">${stars}</span>`;
    b.onclick = () => openLevel(l.id);
    list.appendChild(b);
  });
}

async function openLevel(id) {
  S.level = await loadLevel(id);
  S.design = sanitize(levelSave(id).design, S.level);
  S.tool = S.level.critters[0];
  S.sortItem = levelItems(S.level)[0];
  resetSim();
  $('levels-screen').hidden = true;
  $('game-screen').hidden = false;
  showMap();
  showIntro();
}

function showMap() {
  S.view = 'map';
  S.roomId = null;
  $('title').textContent = S.level.name;
  $('subtitle').textContent = 'Tap an empty spot to build a room. Tap a room to open it.';
  $('room-rename').hidden = $('room-delete').hidden = true;
  $('palette').hidden = $('tool-info').hidden = true;
  requestAnimationFrame(resize);
}

function openRoom(id) {
  S.view = 'room';
  S.roomId = id;
  const r = currentRoom();
  $('title').textContent = r.name;
  $('subtitle').textContent = `${S.level.name} · tap the wall tabs to set IN / OUT`;
  $('room-rename').hidden = $('room-delete').hidden = false;
  $('palette').hidden = $('tool-info').hidden = false;
  buildPalette();
  requestAnimationFrame(resize);
}

function currentRoom() {
  return S.design.rooms.find((r) => r.id === S.roomId);
}

function buildPalette() {
  const p = $('palette');
  p.innerHTML = '';
  const tools = [...S.level.critters, 'erase'];
  for (const t of tools) {
    const b = document.createElement('button');
    const def = CRITTERS[t];
    b.innerHTML = t === 'erase'
      ? `<span class="e">🧽</span><span class="n">Remove</span>`
      : `<span class="e">${def.emoji}</span><span class="n">${def.short}</span>`;
    b.className = S.tool === t ? 'sel' : '';
    b.onclick = () => { S.tool = t; buildPalette(); };
    p.appendChild(b);
  }
  const info = $('tool-info');
  if (S.tool === 'sorter') {
    // Item picker: which item the crab sorts. Tapping a placed crab gives it this item.
    info.innerHTML = '<span class="sort-label">🦀 sorts:</span>';
    for (const it of levelItems(S.level)) {
      const b = document.createElement('button');
      b.className = 'chip' + (S.sortItem === it ? ' sel' : '');
      b.textContent = ITEMS[it].emoji;
      b.title = b.ariaLabel = ITEMS[it].name;
      b.onclick = () => { S.sortItem = it; buildPalette(); };
      info.appendChild(b);
    }
    return;
  }
  info.textContent = S.tool === 'erase'
    ? 'Tap a critter to remove it.'
    : `${CRITTERS[S.tool].emoji} ${CRITTERS[S.tool].name}: ${CRITTERS[S.tool].line} Tap again to rotate.`;
}

function newCritter(type, x, y, dir = defaultDir(x, y, type)) {
  const c = { type, x, y, dir };
  if (type === 'sorter') c.item = S.sortItem;
  return c;
}

function critterList(types, long = false) {
  return types.map((t) => `<div class="crit"><span class="e">${CRITTERS[t].emoji}</span><span><b>${CRITTERS[t].name}</b>${long ? '<br>' : ' – '}${long ? CRITTERS[t].blurb : CRITTERS[t].line}</span></div>`).join('');
}

function showIntro() {
  const l = S.level, g = l.goal;
  const fresh = l.newCritters || [];
  showModal(`
    <h2>${l.name}</h2>
    <p>${l.intro}</p>
    <div class="goal-box"><b>Deliver ${g.count} ${ITEMS[g.item].emoji}</b> to the 🚚
      <div class="star-line">⭐ finish · ⭐ ≤ ${l.stars.critters} critters · ⭐ ≤ ${l.stars.ticks} ticks</div></div>
    ${fresh.length ? `<p class="small-h">New</p>${critterList(fresh)}` : ''}
    ${l.tips?.length ? `<p class="hint">Stuck? Tap <b>?</b> for tips.</p>` : ''}
  `, [{ label: 'Let’s bake', primary: true, action: () => {} }]);
}

function showHelp() {
  const l = S.level;
  showModal(`
    <h2>Tips</h2>
    ${l.tips?.length ? `<ul>${l.tips.map((t) => `<li>${t}</li>`).join('')}</ul>` : '<p>No tips for this one!</p>'}
    <p class="small-h">Critters here</p>
    ${critterList(l.critters)}
  `, [
    { label: 'How to play', action: showRules },
    { label: 'Got it', primary: true, action: () => {} },
  ]);
}

function showRules() {
  showModal(`
    <h2>How to play</h2>
    <ul>
      <li><b>Map:</b> tap an empty spot to build a room. Drag rooms to move them. Tap a room to open it.</li>
      <li><b>Ports:</b> inside a room, tap the tabs on its walls to cycle them through off → IN → OUT. When an OUT port touches a neighbour's IN port, items flow between them.</li>
      <li><b>Critters:</b> pick one from the bar at the bottom and tap a floor cell to place it. Tap it again to rotate it.</li>
      <li><b>Pillars:</b> some map spots have pillars built in. Any room built there gets them, and ants can’t walk through them.</li>
      <li><b>One job per room:</b> each room can hold only one machine (Mixer, Oven, Stacker or Unpacker), plus as many ants, beetles and crabs as you like. Placing a second machine moves or swaps the first. Pack Rats and Sorter Crabs aren’t machines. Chain rooms together to finish a recipe, and use rooms with no machine as hallways.</li>
      <li><b>Run</b> the bakery to test it. Changing anything resets it.</li>
    </ul>
  `, [
    { label: 'Tips', action: showHelp },
    { label: 'Got it', primary: true, action: () => {} },
  ]);
}

// ---------- room editing ----------

function nextRoomName() {
  const used = new Set(S.design.rooms.map((r) => r.name));
  for (let i = 0; i < 26; i++) {
    const n = 'Room ' + String.fromCharCode(65 + i);
    if (!used.has(n)) return n;
  }
  return 'Room ' + (S.design.rooms.length + 1);
}

function createRoom(x, y) {
  const tiles = new Map(S.level.tiles.map((t) => [key(t.x, t.y), t]));
  const rooms = new Map(S.design.rooms.map((r) => [key(r.x, r.y), r]));
  // Guess sensible ports from the neighbours.
  const ports = [0, 1, 2, 3].map((s) => {
    const k = key(x + DX[s], y + DY[s]);
    const t = tiles.get(k), r = rooms.get(k);
    if (t?.type === 'source') return 'in';
    if (t?.type === 'truck') return 'out';
    if (r?.ports[opp(s)] === 'out') return 'in';
    if (r?.ports[opp(s)] === 'in') return 'out';
    return 'off';
  });
  const id = 'r' + Date.now().toString(36) + Math.floor(Math.random() * 1e4);
  const used = new Set(S.design.rooms.map((r) => r.color));
  const color = ROOM_COLORS.find((c) => !used.has(c)) || ROOM_COLORS[S.design.rooms.length % ROOM_COLORS.length];
  S.design.rooms.push({ id, x, y, name: nextRoomName(), color, ports, critters: [] });
  designChanged();
  openRoom(id);
}

function defaultDir(x, y, type) {
  const e = ROOM_SIZE - 1;
  if (CRITTERS[type].kind === 'station') return 1;
  if (x === 0) return 1;
  if (x === e) return 3;
  if (y === 0) return 2;
  if (y === e) return 0;
  return 1;
}

function roomTap(px, py) {
  const g = roomGeo(W, H);
  const room = currentRoom();
  const cell = g.cellAt(px, py);
  if (cell) {
    const [cx, cy] = cell;
    if (pillarsAt(S.level, room.x, room.y).some(([x, y]) => x === cx && y === cy)) {
      toast('That’s a pillar. Critters can’t stand on it and ants can’t walk through it.');
      return;
    }
    const i = room.critters.findIndex((c) => c.x === cx && c.y === cy);
    if (S.tool === 'erase') {
      if (i >= 0) { room.critters.splice(i, 1); designChanged(); }
      return;
    }
    // One station per room: placing a station somewhere else moves the room's station there
    // (a station of the same type keeps its facing; a different type replaces it).
    const j = room.critters.findIndex((c) => isStation(c.type) && !(c.x === cx && c.y === cy));
    if (isStation(S.tool) && j >= 0) {
      const old = room.critters.splice(j, 1)[0];
      const k = room.critters.findIndex((c) => c.x === cx && c.y === cy);
      if (k >= 0) room.critters.splice(k, 1);
      room.critters.push(newCritter(S.tool, cx, cy, old.type === S.tool ? old.dir : undefined));
      if (old.type !== S.tool) toast(`One machine per room: swapped the ${CRITTERS[old.type].emoji} ${CRITTERS[old.type].short} for the ${CRITTERS[S.tool].emoji} ${CRITTERS[S.tool].short}.`);
      designChanged();
      return;
    }
    const here = i >= 0 ? room.critters[i] : null;
    if (here?.type === 'sorter' && S.tool === 'sorter' && here.item !== S.sortItem) {
      here.item = S.sortItem;
    } else if (here?.type === S.tool) {
      here.dir = (here.dir + 1) % 4;
    } else if (here) {
      room.critters[i] = newCritter(S.tool, cx, cy);
    } else {
      room.critters.push(newCritter(S.tool, cx, cy));
    }
    designChanged();
    return;
  }
  const side = g.portAt(px, py);
  if (side >= 0) {
    const order = ['off', 'in', 'out'];
    room.ports[side] = order[(order.indexOf(room.ports[side]) + 1) % 3];
    designChanged();
  }
}

function mapTap(px, py) {
  const slot = mapGeo(W, H, S.level).slotAt(px, py);
  if (!slot) return;
  const [sx, sy] = slot;
  const t = S.level.tiles.find((t) => t.x === sx && t.y === sy);
  if (t) {
    const live = S.sim.tiles.get(key(t.x, t.y));
    if (t.type === 'source' && t.burst) toast(`🚐 ${ITEMS[t.item].name} van: every ${t.every} ticks it drops ${t.burst} ${ITEMS[t.item].plural.toLowerCase()}, one per tick, on a touching IN door. It doesn't wait, so anything that can't be put down is lost. ${vanLeft(live)} of ${t.limit} left, ${live.lost} lost.`);
    else if (t.type === 'source' && t.items) toast(`${t.items.map((it) => ITEMS[it].emoji).join('')} Mixed pantry: sends ${t.items.map((it) => ITEMS[it].name.toLowerCase()).join(', then ')}, over and over, one every ${t.every} ticks into touching IN ports.`);
    else if (t.type === 'source') toast(`${ITEMS[t.item].emoji} ${ITEMS[t.item].name} pantry: sends one ${ITEMS[t.item].name.toLowerCase()} every ${t.every} ticks into touching IN ports.`);
    else if (t.type === 'truck') toast(`🚚 Truck: takes ${ITEMS[S.level.goal.item].emoji} ${ITEMS[S.level.goal.item].plural.toLowerCase()} from touching OUT ports.`);
    else if (t.auto) toast('Dead end: a room here couldn’t both get items and pass them on toward the truck.');
    else toast('Nothing can be built here.');
    return;
  }
  const r = S.design.rooms.find((r) => r.x === sx && r.y === sy);
  if (r) openRoom(r.id);
  else createRoom(sx, sy);
}

function mapDrop(px, py) {
  const slot = mapGeo(W, H, S.level).slotAt(px, py);
  const r = S.design.rooms.find((d) => d.id === S.drag.id);
  if (!slot || !r) return;
  const [sx, sy] = slot;
  if (S.level.tiles.some((t) => t.x === sx && t.y === sy)) return;
  const other = S.design.rooms.find((d) => d.x === sx && d.y === sy);
  if (other === r) return;
  if (other) { other.x = r.x; other.y = r.y; }
  r.x = sx; r.y = sy;
  // Pillars belong to the map spot, so critters standing where a pillar now is get removed.
  const before = S.design.rooms.reduce((n, d) => n + d.critters.length, 0);
  S.design = sanitize(S.design, S.level);
  const lost = before - S.design.rooms.reduce((n, d) => n + d.critters.length, 0);
  designChanged();
  if (lost) toast(`${lost} critter${lost > 1 ? 's were' : ' was'} standing on a pillar and went home.`);
}

// ---------- input ----------

let down = null;
function pos(e) {
  ensureSize();
  const b = canvas.getBoundingClientRect();
  return [e.clientX - b.left, e.clientY - b.top];
}
canvas.addEventListener('pointerdown', (e) => {
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events */ }
  const [x, y] = pos(e);
  down = { x, y, moved: false };
  if (S.view === 'map') {
    const slot = mapGeo(W, H, S.level).slotAt(x, y);
    const r = slot && S.design.rooms.find((d) => d.x === slot[0] && d.y === slot[1]);
    if (r) S.drag = { id: r.id, x, y, active: false };
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (!down) return;
  const [x, y] = pos(e);
  if (Math.hypot(x - down.x, y - down.y) > 12) down.moved = true;
  if (S.drag) { S.drag.x = x; S.drag.y = y; if (down.moved) S.drag.active = true; }
});
canvas.addEventListener('pointerup', (e) => {
  if (!down) return;
  const [x, y] = pos(e);
  if (S.drag?.active) mapDrop(x, y);
  else if (!down.moved) (S.view === 'map' ? mapTap : roomTap)(x, y);
  down = null;
  S.drag = null;
});
canvas.addEventListener('pointercancel', () => { down = null; S.drag = null; });

$('back').onclick = () => (S.view === 'room' ? showMap() : showLevels());
$('info').onclick = showHelp;
$('room-rename').onclick = () => {
  const r = currentRoom();
  const name = prompt('Room name', r.name);
  if (name && name.trim()) { r.name = name.trim().slice(0, 20); $('title').textContent = r.name; persist(); }
};
$('room-delete').onclick = () => {
  const r = currentRoom();
  if (!confirm(`Delete ${r.name} and all its critters?`)) return;
  S.design.rooms = S.design.rooms.filter((d) => d !== r);
  designChanged();
  showMap();
};
$('btn-play').onclick = () => {
  if (S.sim.done) resetSim();
  S.running = !S.running;
  updateControls();
};
$('btn-step').onclick = () => {
  if (S.sim.done) return;
  S.running = false;
  step(S.sim);
  S.alpha = 1;
  updateControls();
  if (S.sim.done) onDone();
};
$('btn-reset').onclick = resetSim;
$('btn-speed').onclick = () => {
  S.speed = SPEEDS[(SPEEDS.indexOf(S.speed) + 1) % SPEEDS.length];
  updateControls();
};
$('reset-progress').onclick = () => {
  if (!confirm('Erase all saved bakeries and stars?')) return;
  store.clear();
  saveData = store.load();
  showLevels();
};

function updateControls() {
  $('btn-play').textContent = S.running ? '❚❚ Pause' : '▶ Run';
  $('btn-speed').textContent = S.speed + '×';
}

// ---------- modal / toast ----------

function showModal(html, actions) {
  $('modal-body').innerHTML = html;
  const box = $('modal-actions');
  box.innerHTML = '';
  for (const a of actions) {
    const b = document.createElement('button');
    b.textContent = a.label;
    if (a.primary) b.className = 'primary';
    b.onclick = () => { $('modal').hidden = true; a.action(); };
    box.appendChild(b);
  }
  $('modal').hidden = false;
}

let toastTimer = null;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2600);
}

// ---------- loop ----------

function resize() {
  const r = $('board-wrap').getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  W = r.width; H = r.height;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
function ensureSize() {
  const r = $('board-wrap').getBoundingClientRect();
  if (r.width !== W || r.height !== H) resize();
}
new ResizeObserver(resize).observe($('board-wrap'));

let statsCache = '';
function updateStats() {
  const g = S.level.goal, sim = S.sim;
  const html = `<span>${ITEMS[g.item].emoji} ${sim.delivered}/${g.count}</span>
    <span>⏱ ${sim.tick} <span class="target">/ ${S.level.stars.ticks}</span></span>
    <span>🐜 ${critterCount(S.design)} <span class="target">/ ${S.level.stars.critters}</span></span>`;
  if (html !== statsCache) { $('stats').innerHTML = html; statsCache = html; }
}

let last = performance.now();
function frame(t) {
  const dt = Math.min(100, t - last);
  last = t;
  if (S.view !== 'levels' && S.sim) {
    ensureSize();
    if (S.running && !S.sim.done) {
      S.acc += dt * S.speed;
      while (S.acc >= TICK_MS) {
        S.acc -= TICK_MS;
        step(S.sim);
        if (S.sim.done) { S.acc = 0; onDone(); break; }
      }
      S.alpha = S.running ? S.acc / TICK_MS : 1;
    }
    if (S.view === 'map') drawMapView(ctx, W, H, S);
    else drawRoomView(ctx, W, H, S);
    updateStats();
  }
  requestAnimationFrame(frame);
}

// Dev shortcuts: ?level=<id>&room=<index>&ticks=<n>&nointro
async function boot() {
  const q = new URLSearchParams(location.search);
  await showLevels();
  if (!q.get('level')) return;
  await openLevel(q.get('level'));
  if (q.has('nointro')) $('modal').hidden = true;
  const n = Number(q.get('ticks') || 0);
  for (let i = 0; i < n && !S.sim.done; i++) step(S.sim);
  const r = S.design.rooms[Number(q.get('room'))];
  if (q.has('room') && r) openRoom(r.id);
}

// Handle for tests and debugging in the console.
window.__bake = { S, size: () => [W, H], frame };

boot();
requestAnimationFrame(frame);
