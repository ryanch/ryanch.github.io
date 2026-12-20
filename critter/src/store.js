// Progress and designs saved in localStorage.

// v2: rooms became 5x5 with one station each, so v1 designs are not compatible.
const KEY = 'bake-automator:v2';

export function load() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY));
    if (data && data.levels) return migrate(data);
  } catch (e) { /* ignore bad data */ }
  return { levels: {} };
}

// The second star used to be "few rooms". A best score saved before it became "few critters"
// has no critter count, so that star is cleared and has to be earned again.
function migrate(data) {
  for (const ls of Object.values(data.levels)) {
    const b = ls.best;
    if (b && b.critters === undefined) {
      b.stars = [b.stars?.[0] ?? false, false, b.stars?.[2] ?? false];
      delete b.rooms;
    }
  }
  return data;
}

export function save(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* storage full or private mode */ }
}

export function clear() {
  localStorage.removeItem(KEY);
}
