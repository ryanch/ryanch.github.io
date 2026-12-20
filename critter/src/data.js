// Static game data: constants, items, critters and their recipes.

export const ROOM_SIZE = 5;          // rooms are ROOM_SIZE x ROOM_SIZE cells
export const PORT_INDEX = 2;         // port sits in the middle of each wall
export const MAX_PATH = 24;          // safety cap for ant routes (beetle loops)
export const TICK_MS = 320;           // real-time length of one tick at 1x
export const MAX_STATIONS_PER_ROOM = 1; // each room does one job

// Directions: 0 = N, 1 = E, 2 = S, 3 = W
export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];
export const SIDE_NAMES = ['North', 'East', 'South', 'West'];

export const ITEMS = {
  flour:  { name: 'Flour', plural: 'Flour',  emoji: '🌾' },
  sugar:  { name: 'Sugar', plural: 'Sugar',  emoji: '🍬' },
  egg:    { name: 'Egg', plural: 'Eggs',    emoji: '🥚' },
  butter: { name: 'Butter', plural: 'Butter', emoji: '🧈' },
  dough:  { name: 'Dough', plural: 'Dough',  emoji: '🥣' },
  cookie: { name: 'Cookie', plural: 'Cookies', emoji: '🍪' },
  box:    { name: 'Cookie box', plural: 'Cookie boxes', emoji: '📦' },
  kit:    { name: 'Baking kit', plural: 'Baking kits', emoji: '🎁' },
};

// kind:
//   walker  - moves around the room carrying items
//   turner  - sits on a cell and redirects walkers
//   sorter  - sits on a cell and redirects only walkers carrying its chosen item
//   storage - occupies a cell like a station and is fed the same way, but just queues items
//             (up to `capacity`) and lets them out one at a time, oldest first. Not a machine:
//             it doesn't count toward the one-station-per-room limit.
//   station - occupies a cell, takes items, outputs a product in its facing direction.
//             `spare: n` lets it hold n extra of each ingredient beyond what the recipe needs.
//             A recipe with `outs` makes several items: the first goes out the arrow side,
//             the second out the side clockwise from it (the arrow's right).
export const CRITTERS = {
  ant: {
    name: 'Carrier Ant', short: 'Ant', emoji: '🐜', kind: 'walker', color: '#7a3b1d', line: 'Carries items in a straight line.',
    blurb: 'Waits on its start cell for an item, then walks straight until it hits a wall or a station. It drops the item there and walks back the same way.',
  },
  beetle: {
    name: 'Traffic Beetle', short: 'Beetle', emoji: '🐞', kind: 'turner', line: 'Turns ants that step on it.',
    blurb: 'Any ant that steps on the beetle turns to face the beetle’s arrow. Tap it to rotate.',
  },
  sorter: {
    name: 'Sorter Crab', short: 'Sorter', emoji: '🦀', kind: 'sorter', line: 'Turns only ants carrying its item.',
    blurb: 'Pick an item for the crab. Ants carrying that item turn to face its arrow; every other ant walks straight past.',
  },
  mixer: {
    name: 'Mixer Bee', short: 'Mixer', emoji: '🐝', kind: 'station', line: 'Flour + sugar → dough.',
    blurb: 'Mixes Flour + Sugar into Dough. The dough comes out of the side its arrow points to. It holds one spare of each ingredient, so it doesn’t mind which comes first.',
    recipes: [{ in: ['flour', 'sugar'], out: 'dough', time: 3 }],
    spare: 1,
  },
  oven: {
    name: 'Oven Salamander', short: 'Oven', emoji: '🦎', kind: 'station', line: 'Dough → cookie.',
    blurb: 'Bakes Dough into a Cookie. The cookie comes out of the side its arrow points to.',
    recipes: [{ in: ['dough'], out: 'cookie', time: 4 }],
  },
  snail: {
    name: 'Stacker Snail', short: 'Stacker', emoji: '🐌', kind: 'station', line: '4 cookies → box.',
    blurb: 'Packs 4 Cookies into a Cookie box. Slow, but very neat.',
    recipes: [{ in: ['cookie', 'cookie', 'cookie', 'cookie'], out: 'box', time: 3 }],
  },
  rat: {
    name: 'Pack Rat', short: 'Pack Rat', emoji: '🐀', kind: 'storage', capacity: 4, line: 'Holds up to 4 items in a queue.',
    blurb: 'Feed it like a machine. It holds up to 4 items of any kind and lets them out one at a time, oldest first, out of its arrow side. Put it on a door cell to catch a whole delivery at once. It isn’t a machine, so a room can have as many as you like.',
  },
  unboxer: {
    name: 'Unpacker Raccoon', short: 'Unpacker', emoji: '🦝', kind: 'station', line: 'Baking kit → flour + sugar.',
    blurb: 'Opens a Baking kit. The Flour comes out of its big arrow, and the Sugar comes out of its small arrow, on the big arrow’s right.',
    recipes: [{ in: ['kit'], outs: ['flour', 'sugar'], time: 2 }],
  },
};

/** Items a recipe makes, in output order. */
export const recipeOuts = (r) => r.outs || [r.out];

export const ROOM_COLORS = ['#e07a5f', '#81b29a', '#f2cc8f', '#6d9dc5', '#b388c9', '#e8a0bf', '#9fb35a', '#d4a373'];
