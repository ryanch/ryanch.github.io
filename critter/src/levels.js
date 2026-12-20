import { withDeadSpots } from './sim.js';

// Level loading. Levels are plain JSON files in /levels, listed in levels/index.json.

const cache = new Map();

export async function loadLevelList() {
  const res = await fetch('levels/index.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('Could not load levels/index.json');
  const ids = await res.json();
  return Promise.all(ids.map(loadLevel));
}

export async function loadLevel(id) {
  if (cache.has(id)) return cache.get(id);
  const res = await fetch(`levels/${id}.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Could not load level ${id}`);
  // Spots where a room could never help are filled in here, so level files don't need rocks for them.
  const level = withDeadSpots(await res.json());
  level.id = id;
  cache.set(id, level);
  return level;
}
