// Canvas drawing for the map view and the room view. Geometry helpers are shared
// with input handling so taps map to the same cells that are drawn.

import { ROOM_SIZE as N, CRITTERS, ITEMS, DX, DY, recipeOuts } from './data.js';
import { portCell, previewRoute, portLinked, neighbor, key, pillarsAt, sourceItems, vanLeft } from './sim.js';

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui,sans-serif';
const UI_FONT = '-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif';
const IN_COLOR = '#4caf6a';
const OUT_COLOR = '#e8823a';
const ROUTE_COLORS = ['#7a3b1d', '#3d6fb6', '#a23a8f', '#2f8a6e', '#b5651d', '#5b4bb7'];

// ---------- primitives ----------

function emoji(ctx, ch, x, y, size) {
  ctx.font = `${Math.round(size)}px ${EMOJI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000'; // colour emoji ignore the colour but not its alpha
  ctx.fillText(ch, x, y + size * 0.06);
}

function text(ctx, str, x, y, size, color, weight = 600, align = 'center') {
  ctx.font = `${weight} ${Math.round(size)}px ${UI_FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function rrect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Filled triangle centred on (cx, cy) pointing in `dir`. */
function tri(ctx, cx, cy, dir, s) {
  const dx = DX[dir], dy = DY[dir], px = -dy, py = dx;
  ctx.beginPath();
  ctx.moveTo(cx + dx * s, cy + dy * s);
  ctx.lineTo(cx - dx * s * 0.6 + px * s * 0.85, cy - dy * s * 0.6 + py * s * 0.85);
  ctx.lineTo(cx - dx * s * 0.6 - px * s * 0.85, cy - dy * s * 0.6 - py * s * 0.85);
  ctx.closePath();
  ctx.fill();
}

// ---------- geometry ----------

export function roomGeo(W, H) {
  const cell = Math.max(24, Math.floor(Math.min(W / (N + 1.25), H / (N + 1.5), 110)));
  const m = Math.round(cell * 0.62);
  const size = cell * N;
  const x0 = Math.round((W - size) / 2), y0 = Math.round((H - size) / 2);
  const g = {
    cell, m, size, x0, y0,
    cellAt(px, py) {
      const cx = Math.floor((px - x0) / cell), cy = Math.floor((py - y0) / cell);
      return cx >= 0 && cy >= 0 && cx < N && cy < N ? [cx, cy] : null;
    },
    // Door tabs sit in the margin, lined up with the door cell (where the arrow goes), and
    // extend one cell-ish further left / up to hold the icon of whatever is beyond the wall.
    portRect(s) {
      const [cx, cy] = portCell(s);
      const ext = Math.round(cell * 0.8);
      const x = x0 + cx * cell - ext, y = y0 + cy * cell - ext, L = cell + ext;
      if (s === 0) return { x, y: y0 - m, w: L, h: m, ext };
      if (s === 1) return { x: x0 + size, y, w: m, h: L, ext };
      if (s === 2) return { x, y: y0 + size, w: L, h: m, ext };
      return { x: x0 - m, y, w: m, h: L, ext };
    },
    portAt(px, py) {
      for (let s = 0; s < 4; s++) {
        const r = g.portRect(s), pad = cell * 0.25;
        if (px >= r.x - pad && px <= r.x + r.w + pad && py >= r.y - pad && py <= r.y + r.h + pad) return s;
      }
      return -1;
    },
  };
  return g;
}

export function mapGeo(W, H, level) {
  const { w, h } = level.map;
  const pad = 14;
  const slot = Math.floor(Math.min((W - pad * 2) / w, (H - pad * 2) / h, 230));
  const x0 = Math.round((W - slot * w) / 2), y0 = Math.round((H - slot * h) / 2);
  const inset = Math.round(slot * 0.1);
  return {
    slot, x0, y0, inset,
    slotAt(px, py) {
      const sx = Math.floor((px - x0) / slot), sy = Math.floor((py - y0) / slot);
      return sx >= 0 && sy >= 0 && sx < w && sy < h ? [sx, sy] : null;
    },
    tileRect(sx, sy) {
      return { x: x0 + sx * slot + inset, y: y0 + sy * slot + inset, s: slot - inset * 2 };
    },
  };
}

// ---------- room contents (shared by full view and map thumbnails) ----------

function lerp(a, b, t) { return a + (b - a) * t; }

function drawRoomBody(ctx, x0, y0, cell, room, color, opts = {}) {
  const size = N * cell, mini = !!opts.mini, alpha = opts.alpha ?? 1;
  const c = (x) => x * cell + cell / 2;

  // walls + floor
  ctx.fillStyle = color;
  const wall = mini ? cell * 0.35 : cell * 0.16;
  rrect(ctx, x0 - wall, y0 - wall, size + wall * 2, size + wall * 2, wall * 1.6);
  ctx.fill();
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    ctx.fillStyle = (x + y) % 2 ? '#efe0c6' : '#f8efde';
    ctx.fillRect(x0 + x * cell, y0 + y * cell, cell + 0.5, cell + 0.5);
  }
  for (let s = 0; s < 4; s++) {
    const p = room.ports[s];
    if (p === 'off') continue;
    const [px, py] = portCell(s);
    ctx.fillStyle = p === 'in' ? 'rgba(76,175,106,0.38)' : 'rgba(232,130,58,0.38)';
    ctx.fillRect(x0 + px * cell, y0 + py * cell, cell, cell);
  }

  // ant route previews
  if (!mini && opts.routes) {
    // Sorters split a route by item: draw the plain route, plus a branch for each sorted item.
    const sortItems = [...new Set(room.cells.filter((o) => o?.kind === 'sorter').map((o) => o.item))];
    room.ants.forEach((a, i) => {
      const plain = previewRoute(room, a.home, a.dir);
      const seen = new Set([JSON.stringify(plain.pts)]);
      const branches = [];
      for (const it of sortItems) {
        const b = previewRoute(room, a.home, a.dir, it);
        const k = JSON.stringify(b.pts);
        if (!seen.has(k)) { seen.add(k); branches.push([b, it]); }
      }
      drawRoute(plain, ROUTE_COLORS[i % ROUTE_COLORS.length], null);
      for (const [b, it] of branches) drawRoute(b, ROUTE_COLORS[i % ROUTE_COLORS.length], it);
    });
  }
  function drawRoute(r, col, item) {
    ctx.save();
    ctx.strokeStyle = col;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = Math.max(2, cell * 0.07);
    ctx.setLineDash([cell * 0.14, cell * 0.12]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    r.pts.forEach(([x, y], j) => (j ? ctx.lineTo : ctx.moveTo).call(ctx, x0 + c(x), y0 + c(y)));
    const [ex, ey] = r.pts[r.pts.length - 1];
    if (r.end === 'station') ctx.lineTo(x0 + c(ex) + DX[r.dir] * cell * 0.4, y0 + c(ey) + DY[r.dir] * cell * 0.4);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = col;
    if (r.end === 'station') tri(ctx, x0 + c(ex) + DX[r.dir] * cell * 0.42, y0 + c(ey) + DY[r.dir] * cell * 0.42, r.dir, cell * 0.12);
    else { ctx.beginPath(); ctx.arc(x0 + c(ex), y0 + c(ey), cell * 0.12, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    if (item) emoji(ctx, ITEMS[item].emoji, x0 + c(ex) - cell * 0.26, y0 + c(ey) + cell * 0.26, cell * 0.22);
    ctx.restore();
  }

  // loose items
  for (let i = 0; i < room.items.length; i++) {
    const it = room.items[i];
    if (it == null) continue;
    emoji(ctx, ITEMS[it].emoji, x0 + c(i % N), y0 + c(Math.floor(i / N)), cell * 0.52);
  }

  // beetles & stations
  for (let i = 0; i < room.cells.length; i++) {
    const o = room.cells[i];
    if (!o) continue;
    const cx = x0 + c(i % N), cy = y0 + c(Math.floor(i / N));
    if (o.kind === 'wall') { drawPillar(ctx, cx - cell / 2, cy - cell / 2, cell); continue; }
    const def = CRITTERS[o.type];
    if (o.kind === 'turner') {
      if (!mini) {
        ctx.fillStyle = 'rgba(200,50,50,0.18)';
        tri(ctx, cx + DX[o.dir] * cell * 0.08, cy + DY[o.dir] * cell * 0.08, o.dir, cell * 0.42);
      }
      emoji(ctx, def.emoji, cx, cy, cell * (mini ? 0.7 : 0.58));
      if (!mini) { ctx.fillStyle = '#c0392b'; tri(ctx, cx + DX[o.dir] * cell * 0.37, cy + DY[o.dir] * cell * 0.37, o.dir, cell * 0.11); }
    } else if (o.kind === 'sorter') {
      if (!mini) {
        ctx.fillStyle = 'rgba(40,110,190,0.18)';
        tri(ctx, cx + DX[o.dir] * cell * 0.08, cy + DY[o.dir] * cell * 0.08, o.dir, cell * 0.42);
      }
      emoji(ctx, def.emoji, cx, cy, cell * (mini ? 0.7 : 0.54));
      if (!mini) {
        ctx.fillStyle = '#2468b4';
        tri(ctx, cx + DX[o.dir] * cell * 0.37, cy + DY[o.dir] * cell * 0.37, o.dir, cell * 0.11);
        // the item it sorts, in a little bubble
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath(); ctx.arc(cx - cell * 0.28, cy - cell * 0.28, cell * 0.15, 0, Math.PI * 2); ctx.fill();
        if (o.item) emoji(ctx, ITEMS[o.item].emoji, cx - cell * 0.28, cy - cell * 0.28, cell * 0.2);
      }
    } else if (o.queue) {
      // Pack Rat: a crate-coloured cell with its queue stacked along the bottom, oldest on the left
      const pad = cell * 0.06;
      ctx.fillStyle = o.queue.length >= def.capacity ? '#f3c9a8' : '#efe3cf';
      rrect(ctx, cx - cell / 2 + pad, cy - cell / 2 + pad, cell - pad * 2, cell - pad * 2, cell * 0.12);
      ctx.fill();
      if (!mini) { ctx.strokeStyle = 'rgba(90,60,30,0.45)'; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]); }
      emoji(ctx, def.emoji, cx, cy - (mini ? 0 : cell * 0.1), cell * (mini ? 0.7 : 0.52));
      ctx.fillStyle = '#5a3c1e';
      tri(ctx, cx + DX[o.dir] * cell * 0.4, cy + DY[o.dir] * cell * 0.4, o.dir, cell * (mini ? 0.16 : 0.1));
      if (!mini) o.queue.forEach((k, j) => emoji(ctx, ITEMS[k].emoji, cx - cell * 0.27 + j * cell * 0.18, cy + cell * 0.27, cell * 0.18));
    } else {
      const pad = cell * 0.06;
      ctx.fillStyle = o.recipe ? '#ffe2a8' : '#fffaf0';
      rrect(ctx, cx - cell / 2 + pad, cy - cell / 2 + pad, cell - pad * 2, cell - pad * 2, cell * 0.2);
      ctx.fill();
      if (!mini) { ctx.strokeStyle = 'rgba(90,60,30,0.35)'; ctx.lineWidth = 1.5; ctx.stroke(); }
      emoji(ctx, def.emoji, cx, cy - (mini ? 0 : cell * 0.04), cell * (mini ? 0.75 : 0.64));
      ctx.fillStyle = '#5a3c1e';
      tri(ctx, cx + DX[o.dir] * cell * 0.4, cy + DY[o.dir] * cell * 0.4, o.dir, cell * (mini ? 0.16 : 0.1));
      // Stations that make two items also put one out of the side to the arrow's right.
      const outs = recipeOuts(def.recipes[0]);
      if (outs.length > 1) {
        const d2 = (o.dir + 1) % 4;
        ctx.fillStyle = '#8a6a4a';
        tri(ctx, cx + DX[d2] * cell * 0.41, cy + DY[d2] * cell * 0.41, d2, cell * (mini ? 0.11 : 0.07));
        if (!mini) outs.forEach((it, k) => {
          const d = (o.dir + k) % 4, px = -DY[d], py = DX[d];
          emoji(ctx, ITEMS[it].emoji, cx + DX[d] * cell * 0.36 + px * cell * 0.2, cy + DY[d] * cell * 0.36 + py * cell * 0.2, cell * 0.15);
        });
      }
      if (!mini) {
        // held ingredients
        const held = Object.entries(o.held).flatMap(([k, n]) => Array(n).fill(k));
        held.forEach((k, j) => emoji(ctx, ITEMS[k].emoji, cx - cell * 0.3 + j * cell * 0.17, cy + cell * 0.3, cell * 0.2));
        // progress ring
        if (o.recipe) {
          const p = 1 - o.timer / o.recipe.time;
          ctx.strokeStyle = '#e8823a';
          ctx.lineWidth = Math.max(2, cell * 0.06);
          ctx.beginPath();
          ctx.arc(cx, cy, cell * 0.4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
          ctx.stroke();
        }
        o.outputs.forEach((p, k) => emoji(ctx, ITEMS[p.item].emoji, cx + cell * 0.28 - k * cell * 0.2, cy - cell * 0.28, cell * 0.26));
      }
    }
  }

  // ants (interpolated between last and current cell)
  room.ants.forEach((a, i) => {
    const ax = x0 + c(lerp(a.px, a.x, alpha)), ay = y0 + c(lerp(a.py, a.y, alpha));
    if (!mini) {
      ctx.fillStyle = ROUTE_COLORS[i % ROUTE_COLORS.length];
      ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.arc(ax, ay + cell * 0.32, cell * 0.06, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    emoji(ctx, CRITTERS[a.type].emoji, ax, ay, cell * (mini ? 0.7 : 0.62));
    const d = a.state === 'back' ? (a.cur + 2) % 4 : a.cur;
    if (!mini) { ctx.fillStyle = '#3b2412'; tri(ctx, ax + DX[d] * cell * 0.38, ay + DY[d] * cell * 0.38, d, cell * 0.09); }
    if (a.carry) emoji(ctx, ITEMS[a.carry].emoji, ax + cell * 0.25, ay - cell * 0.25, cell * (mini ? 0.5 : 0.32));
    if (!mini && a.wait > 2) emoji(ctx, '❗', ax - cell * 0.28, ay - cell * 0.3, cell * 0.24);
  });
}

function drawPillar(ctx, x, y, cell) {
  const p = cell * 0.08;
  ctx.fillStyle = '#5b4636';
  rrect(ctx, x + p, y + p, cell - p * 2, cell - p * 2, cell * 0.14);
  ctx.fill();
  ctx.fillStyle = '#7a604b';
  rrect(ctx, x + p * 1.8, y + p * 1.8, cell - p * 3.6, cell - p * 4.6, cell * 0.1);
  ctx.fill();
}

// ---------- room view ----------

function describeNeighbor(sim, room, s, designById) {
  const n = neighbor(sim, room, s);
  if (!n) return null;
  if (n.tile) {
    if (n.tile.type === 'source') return { emoji: sourceItems(n.tile).map((it) => ITEMS[it].emoji).join(''), label: 'Pantry' };
    if (n.tile.type === 'truck') return { emoji: '🚚', label: 'Truck' };
    return null;
  }
  const d = designById.get(n.room.id);
  return { emoji: '🏠', label: d ? d.name : 'Room' };
}

export function drawRoomView(ctx, W, H, st) {
  ctx.clearRect(0, 0, W, H);
  const g = roomGeo(W, H);
  const room = st.sim.roomById.get(st.roomId);
  const design = st.design.rooms.find((r) => r.id === st.roomId);
  if (!room || !design) return;
  const designById = new Map(st.design.rooms.map((r) => [r.id, r]));

  // port tabs in the margin
  for (let s = 0; s < 4; s++) {
    const r = g.portRect(s), p = room.ports[s];
    const linked = portLinked(st.sim, room, s);
    const nb = describeNeighbor(st.sim, room, s, designById);
    const col = p === 'in' ? IN_COLOR : p === 'out' ? OUT_COLOR : 'rgba(255,255,255,0.18)';
    ctx.fillStyle = col;
    ctx.globalAlpha = p === 'off' ? 1 : linked ? 1 : 0.5;
    rrect(ctx, r.x + 2, r.y + 2, r.w - 4, r.h - 4, 8);
    ctx.fill();
    ctx.globalAlpha = 1;
    // Arrow (or +) centred on the door cell; neighbour icon in the extension before it.
    const horiz = s % 2 === 0;
    const [pcx, pcy] = portCell(s);
    // The room's wall overlaps the inner edge of the tab, so centre on the visible part.
    const wall = g.cell * 0.16, out = wall / 2;
    const ax = horiz ? g.x0 + (pcx + 0.5) * g.cell : r.x + r.w / 2 + DX[s] * out;
    const ay = horiz ? r.y + r.h / 2 + DY[s] * out : g.y0 + (pcy + 0.5) * g.cell;
    const ix = horiz ? r.x + r.ext / 2 + 2 : ax;
    const iy = horiz ? ay : r.y + r.ext / 2 + 2;
    if (nb) emoji(ctx, nb.emoji, ix, iy, Math.min(Math.min(r.w, r.h) - wall, r.ext) * 0.7);
    if (p === 'off') {
      text(ctx, '+', ax, ay, g.cell * 0.38, 'rgba(255,255,255,0.75)');
    } else {
      ctx.fillStyle = '#fff';
      tri(ctx, ax, ay, p === 'in' ? (s + 2) % 4 : s, Math.min(r.w, r.h) * 0.26);
    }
  }
  drawRoomBody(ctx, g.x0, g.y0, g.cell, room, design.color, { routes: true, alpha: st.alpha });
}

// ---------- map view ----------

export function drawMapView(ctx, W, H, st) {
  ctx.clearRect(0, 0, W, H);
  const { level, sim, design } = st;
  const g = mapGeo(W, H, level);
  const tileAt = new Map(level.tiles.map((t) => [key(t.x, t.y), t]));
  const roomAt = new Map(design.rooms.map((r) => [key(r.x, r.y), r]));
  const dragId = st.drag && st.drag.active ? st.drag.id : null;

  for (let sy = 0; sy < level.map.h; sy++) for (let sx = 0; sx < level.map.w; sx++) {
    const { x, y, s } = g.tileRect(sx, sy);
    const t = tileAt.get(key(sx, sy));
    const r = roomAt.get(key(sx, sy));
    if (t) drawFixedTile(ctx, x, y, s, t, st);
    else if (r && r.id !== dragId) drawRoomTile(ctx, x, y, s, r, st);
    else {
      ctx.strokeStyle = 'rgba(255,240,220,0.22)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      rrect(ctx, x, y, s, s, s * 0.1);
      ctx.stroke();
      ctx.setLineDash([]);
      // preview any pillars a room built here would have
      for (const [px, py] of pillarsAt(level, sx, sy)) {
        ctx.fillStyle = 'rgba(255,240,220,0.14)';
        rrect(ctx, x + (px + 0.15) * s / N, y + (py + 0.15) * s / N, s / N * 0.7, s / N * 0.7, 3);
        ctx.fill();
      }
      text(ctx, '+', x + s / 2, y + s / 2 - s * 0.04, s * 0.3, 'rgba(255,240,220,0.3)', 300);
      if (!pillarsAt(level, sx, sy).length) text(ctx, 'build room', x + s / 2, y + s * 0.72, Math.max(10, s * 0.08), 'rgba(255,240,220,0.3)', 500);
    }
  }

  // port arrows between tiles
  for (const r of design.rooms) {
    if (r.id === dragId) continue;
    const simRoom = sim.roomById.get(r.id);
    const { x, y, s } = g.tileRect(r.x, r.y);
    for (let side = 0; side < 4; side++) {
      const p = r.ports[side];
      if (p === 'off') continue;
      const linked = simRoom && portLinked(sim, simRoom, side);
      const cx = x + s / 2 + DX[side] * (s / 2 + g.inset * 0.55);
      const cy = y + s / 2 + DY[side] * (s / 2 + g.inset * 0.55);
      ctx.fillStyle = linked ? (p === 'in' ? IN_COLOR : OUT_COLOR) : 'rgba(255,240,220,0.35)';
      tri(ctx, cx, cy, p === 'in' ? (side + 2) % 4 : side, Math.max(6, g.inset * 0.6));
    }
  }

  // dragged room follows the finger
  if (dragId) {
    const r = design.rooms.find((d) => d.id === dragId);
    const s = g.slot - g.inset * 2;
    ctx.globalAlpha = 0.8;
    drawRoomTile(ctx, st.drag.x - s / 2, st.drag.y - s / 2, s, r, st);
    ctx.globalAlpha = 1;
  }
}

function drawFixedTile(ctx, x, y, s, t, st) {
  if (t.type === 'block') {
    // A dead end (filled in by the loader) is just a dim, empty spot; a level's own rock gets a 🪨.
    ctx.fillStyle = t.auto ? 'rgba(0,0,0,0.14)' : 'rgba(0,0,0,0.25)';
    rrect(ctx, x, y, s, s, s * 0.1);
    ctx.fill();
    if (!t.auto) emoji(ctx, '🪨', x + s / 2, y + s / 2, s * 0.3);
    return;
  }
  ctx.fillStyle = t.type === 'source' ? '#f3e3c3' : '#cfe3f2';
  rrect(ctx, x, y, s, s, s * 0.12);
  ctx.fill();
  if (t.type === 'source') {
    const items = sourceItems(t).map((k) => ITEMS[k]);
    const n = items.length, sz = n > 1 ? s * 0.3 : s * 0.38;
    items.forEach((it, k) => emoji(ctx, it.emoji, x + s / 2 + (k - (n - 1) / 2) * sz * 1.1, y + s * 0.42, sz));
    text(ctx, n > 1 ? 'Mixed' : items[0].name, x + s / 2, y + s * 0.8, Math.max(11, s * 0.11), '#5a3c1e', 700);
    if (t.burst) {
      // delivery van: bags left (and lost, if any)
      const live = st.sim.tiles.get(key(t.x, t.y));
      const left = vanLeft(live);
      text(ctx, '🚐 van', x + s / 2, y + s * 0.13, Math.max(9, s * 0.075), '#8a6a4a', 600);
      text(ctx, `${left} left${live.lost ? ` · ${live.lost} lost` : ''}`, x + s / 2, y + s * 0.93, Math.max(9, s * 0.075), live.lost ? '#b03a2e' : '#8a6a4a', 700);
    } else {
      text(ctx, 'pantry', x + s / 2, y + s * 0.13, Math.max(9, s * 0.075), '#8a6a4a', 600);
    }
  } else {
    const g = st.level.goal;
    emoji(ctx, '🚚', x + s / 2, y + s * 0.38, s * 0.38);
    text(ctx, `${ITEMS[g.item].emoji} ${st.sim.delivered}/${g.count}`, x + s / 2, y + s * 0.78, Math.max(11, s * 0.12), '#1d3b55', 800);
  }
}

function drawRoomTile(ctx, x, y, s, r, st) {
  const simRoom = st.sim.roomById.get(r.id);
  const cell = s / N;
  if (simRoom) drawRoomBody(ctx, x, y, cell, simRoom, r.color, { mini: true, alpha: st.alpha });
  // name pill
  const fs = Math.max(10, s * 0.1);
  ctx.font = `700 ${fs}px ${UI_FONT}`;
  const w = Math.min(s * 0.95, ctx.measureText(r.name).width + fs * 1.2);
  ctx.fillStyle = r.color;
  rrect(ctx, x + s / 2 - w / 2, y - fs * 0.55, w, fs * 1.5, fs * 0.75);
  ctx.fill();
  text(ctx, r.name, x + s / 2, y + fs * 0.2, fs, '#2b1d14', 700);
}
