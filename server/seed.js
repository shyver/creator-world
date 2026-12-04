// Original starter tiles and the Spawn Hub town. All art is ours, generated here from letters and a colour legend.
const { SIZE, blankPlot, cleanNpc } = require('../shared/rules');
const { PRESETS, starterChars, fromLegend, signpost, itemIcon } = require('../shared/sprites');

// art: 16 strings, or fn(x, y) returning a letter. legend: {letter: master palette index}. '.' is transparent.
function tile(name, art, legend, solid = false, gate = '') {
  const rows = typeof art === 'function' ? Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => art(x, y)).join('')) : art;
  const { pal, rows: pixels } = fromLegend(rows, legend);
  return { name, solid, gate, pal, pixels };
}
const GRASS = { g: 37, d: 36, l: 38 };
const grass = (x, y) => { const h = (x * 31 + y * 17) % 29, k = ((x + 1) * 31 + y * 17) % 29; return h === 0 || k === 0 ? 'd' : h === 7 ? 'l' : 'g'; };

// An original 32x32 tree split into four tiles: canopy top (above layer) and base with trunk (objects, solid).
function tree(x, y) {
  const d = Math.hypot(x - 15.5, y - 13), trunk = x >= 12 && x <= 19 && y >= 22;
  if (trunk && d > 11.5) return x === 12 || x === 19 || y === 31 ? 'o' : (x === 14 || x === 17) && y % 3 === 0 ? 'o' : 'b';
  if (d > 13.5) return '.';
  if (d > 12.3) return 'o';
  if ((x - 11) ** 2 + (y - 7) ** 2 < 18 || (x * 3 + y * 7) % 13 === 0 && y < 16) return 'l';
  if (y > 17 || (x * 5 + y * 3) % 11 === 0) return 'd';
  return 'g';
}
const TREE = { o: 1, b: 18, l: 38, g: 36, d: 35 };
const treePart = (name, tx, ty) => tile(name, (x, y) => tree(x + tx * 16, y + ty * 16), TREE, ty === 1);

// Roof shingles; y continues across the two roof rows so the pattern lines up.
const shingle = y => (x) => { const band = Math.floor(y / 4); return y % 4 === 3 || x % 8 === (band % 2) * 4 ? 'D' : 'R'; };
const roofTop = (edge) => (x, y) => y === 0 ? 'o' : y === 1 ? 'H' : (edge === 'l' && x === 0) || (edge === 'r' && x === 15) ? 'o' : shingle(y - 2)(x);
const roofEave = (edge) => (x, y) => (y <= 12 && ((edge === 'l' && x === 0) || (edge === 'r' && x === 15))) ? 'o'
  : y < 11 ? shingle(y + 14)(x) : y === 11 ? 'H' : y === 12 ? 'o' : 'S';
const ROOFS = { red: { o: 1, R: 3, D: 25, H: 26, S: 47 }, blue: { o: 1, R: 10, D: 9, H: 42, S: 47 } };
const roofSet = colour => [
  tile(`${colour} roof top left (above)`, roofTop('l'), ROOFS[colour]), tile(`${colour} roof top (above)`, roofTop(''), ROOFS[colour]),
  tile(`${colour} roof top right (above)`, roofTop('r'), ROOFS[colour]),
  tile(`${colour} roof eave left`, roofEave('l'), ROOFS[colour], true), tile(`${colour} roof eave`, roofEave(''), ROOFS[colour], true),
  tile(`${colour} roof eave right`, roofEave('r'), ROOFS[colour], true),
];
const plaster = (x, y) => x === 0 || x === 15 ? 'W' : y < 2 ? 'S' : y === 14 ? 'B' : y === 15 ? 'o' : (x * 7 + y * 5) % 19 === 0 ? 'S' : 'P';
const WALL = { o: 1, P: 23, S: 47, W: 19, B: 18, G: 43, g: 13, F: 26, L: 36, D: 18, d: 17, K: 31 };
const windowArt = (x, y) => {
  if (x >= 3 && x <= 12 && y >= 3 && y <= 12) {
    if (x === 3 || x === 12 || y === 3 || y === 12) return 'o';
    if (x === 4 || x === 11 || y === 4 || y === 11 || x === 7 || y === 7) return 'W';
    return x - y === 1 || x - y === 2 ? 'g' : 'G';
  }
  if (y === 13 && x >= 3 && x <= 12) return x % 2 ? 'F' : 'L'; // flower box
  return plaster(x, y);
};
const doorArt = (x, y) => {
  if (x >= 4 && x <= 11 && y >= 3) {
    if (x === 4 || x === 11 || y === 3 || y === 15) return 'o';
    if (x === 9 && y === 10) return 'K';
    return x === 6 || x === 9 ? 'd' : 'D';
  }
  return plaster(x, y);
};
const FENCE = ['................', '................', '......oooo......', '......owlo......', 'ooooooowlooooooo', 'wwwwwwowlowwwwww',
  'WWWWWWowloWWWWWW', 'ooooooowlooooooo', '......owlo......', '......owlo......', 'ooooooowlooooooo', 'wwwwwwowlowwwwww',
  'WWWWWWowloWWWWWW', 'ooooooowlooooooo', '......owlo......', '......oooo......'];
const LAMP_TOP = ['................', '................', '......oooo......', '.....oKKKKo.....', '....oKKKKKKo....', '.....oYyyYo.....',
  '.....oyYYyo.....', '.....oyYYyo.....', '.....oYyyYo.....', '....oKKKKKKo....', '.....ooKKoo.....', ...Array(5).fill('......oKKo......')];
const LAMP_POST = [...Array(12).fill('......oKKo......'), '.....oKKKKo.....', '....oKKKKKKo....', '....oooooooo....', '................'];
const FLOWER_SPOTS = [[3, 4, 'a'], [11, 3, 'b'], [7, 10, 'w'], [13, 12, 'a'], [2, 13, 'b']];
const flowers = (x, y) => {
  for (const [fx, fy, c] of FLOWER_SPOTS) { if (x === fx && y === fy) return 'c'; if (Math.abs(x - fx) + Math.abs(y - fy) === 1) return c; }
  return grass(x, y);
};
const bush = (x, y) => {
  const d = Math.hypot(x - 7.5, y - 8.5);
  if (d > 7.5) return '.'; if (d > 6.6) return 'o';
  if ([[5, 9], [10, 7], [8, 12]].some(([a, b]) => a === x && b === y)) return 'r';
  if ((x - 5) ** 2 + (y - 5) ** 2 < 6) return 'l';
  return y > 11 || (x * 5 + y * 3) % 7 === 0 ? 'd' : 'g';
};
// Plaza variants share the cobble grid (3x3 stones, offset rows) so any mix of them tiles seamlessly.
// kind: worn (recoloured and chipped stones), cracked, mossy (green joints), wet / damp (some stones
// darkened, with a sheen),
// puddle / puddle2 (wet stones with standing water).
const PUDDLES = { puddle: [[6, 8, 5.5, 3.4], [10.5, 10, 4.5, 3], [4, 11, 2.6, 2], [12.5, 4, 2, 1.4]], puddle2: [[9, 6, 4.2, 2.6], [6, 8, 3, 2], [3, 13, 1.6, 1.2]] };
const plaza = kind => (x, y) => {
  const ox = (Math.floor(y / 4) % 2) * 2, sx = Math.floor((x + ox) / 4), sy = Math.floor(y / 4), h = (sx * 7 + sy * 13 + x * 0 + 3) % 11;
  const joint = y % 4 === 3 || (x + ox) % 4 === 3, lit = (x + ox) % 4 === 0 && y % 4 === 0;
  const wet = kind === 'wet' || kind === 'damp' || kind in PUDDLES, soaked = (sx * 5 + sy * 3) % 10 < (kind === 'damp' ? 2 : kind === 'wet' ? 5 : 7);
  if (kind in PUDDLES) { // a puddle is a union of blobs: lighter rim on top, a reflection streak, a darker lip at the bottom
    const e = Math.min(...PUDDLES[kind].map(([cx, cy, rx, ry]) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2));
    const below = Math.min(...PUDDLES[kind].map(([cx, cy, rx, ry]) => ((x - cx) / rx) ** 2 + ((y - 1 - cy) / ry) ** 2));
    if (e <= 1) return below > 1 ? 'l' : (x - y) % 11 === 0 ? 'h' : 'p';
    if (below <= 1) return 'd';
  }
  if (kind === 'cracked' && x >= 1 && x <= 14) { const cy = 3 + Math.round(x * 0.6) + (x % 4 === 1 ? 1 : 0); if (y === cy || (x === 9 && y > cy && y < cy + 4)) return 'c'; }
  if (joint) return kind === 'mossy' && (x * 5 + y * 3) % 7 < 3 ? ((x + y) % 2 ? 'g' : 'G') : 'm';
  if (kind === 'mossy' && x === 5 && y === 7) return 'G';
  if (wet && soaked) return lit ? 'l' : 'w';
  if (kind === 'worn') { if (h === 7 && (x + ox) % 4 === 2 && y % 4 === 2) return 'm'; if (h < 3) return lit ? 'h' : 't'; if (h < 5) return lit ? 'h' : 'u'; }
  return lit ? 'h' : 's';
};
const PLAZA = { s: 47, m: 14, h: 13, t: 23, u: 15, c: 15, g: 36, G: 37, w: 14, l: 43, p: 42, d: 15 };
const cobble = (x, y) => { const ox = (Math.floor(y / 4) % 2) * 2; return y % 4 === 3 || (x + ox) % 4 === 3 ? 'm' : (x + ox) % 4 === 0 && y % 4 === 0 ? 'h' : 's'; };

// An original 48x64 plaza fountain in 3/4 view, split into 3x4 tiles: the top row (the jet's crown) goes on the above layer so the
// spray draws over players behind it; the other rows (pedestal, basin, front wall) are solid objects.
const FX = 23.5, FY = 40, FRX = 23.5, FRY = 13; // basin ellipse
const SPRAY = new Set();
for (let k = -3; k <= 3; k++) if (k) for (let t = 0; t <= 1.0001; t += 0.05) { // droplets arc out of the jet and fall into the bowl
  const x = Math.round(FX + k * 2.3 * t), y = Math.round(9 - 6 * t + 13 * t * t); if (y < 20) SPRAY.add(x + ',' + y); }
function fountain(x, y) {
  const dx = x - FX, ell = (rx, ry, cy) => (dx / rx) ** 2 + ((y - cy) / ry) ** 2;
  // Jet and spray.
  if (y >= 7 && y <= 19 && (x === 23 || x === 24)) return y < 11 || (x + y) % 5 ? 'J' : 'L';
  if (y >= 11 && y <= 19 && (x === 22 || x === 25) && (y + x) % 3) return 'L';
  if (SPRAY.has(x + ',' + y)) return (x + y) % 2 ? 'J' : 'L';
  if (y >= 4 && y <= 6 && Math.abs(dx) <= 2.5 && (x + y) % 2) return 'J';
  // Pedestal bowl (top ellipse with water), its underside and the column.
  const b = ell(7.5, 2.6, 21);
  if (b <= 1) return b > 0.72 ? (y < 21 ? 's' : 'o') : (x + y) % 4 ? 'w' : 'l';
  if (y > 21 && y <= 24 && Math.abs(dx) <= 7.5 - (y - 21) * 1.6) return Math.abs(dx) > 6.4 - (y - 21) * 1.6 || y === 24 ? 'o' : y === 22 ? 's' : 'm';
  if (y > 24 && y <= 44 && Math.abs(dx) <= 3.5) return Math.abs(dx) > 2.9 ? 'o' : dx < -1 ? 'h' : dx > 1.5 ? 'm' : 's';
  if (y >= 23 && y <= 41 && Math.abs(dx) === 7.5 && (y + x) % 3) return 'L'; // water falling from the bowl into the basin
  // Basin: outline, stone rim, water with a shaded back edge, ripples and sparkles.
  const e = ell(FRX, FRY, FY);
  if (e <= 1) {
    const i = ell(FRX - 4, FRY - 3.2, FY + 0.6);
    if (e > 0.9) return 'o';
    if (i > 1) return i < 1.22 && y < FY ? 'm' : y < FY - 6 ? 'h' : 's';
    if (i > 0.72 && y < FY) return 'd';
    if (y >= 42 && y <= 44 && Math.abs(dx) <= 5) return (x + y) % 2 ? 'J' : 'l'; // splash ring at the column's foot
    if ((x * 13 + y * 7) % 37 === 0) return 'J';
    return Math.floor(Math.sqrt(i) * 10) % 3 === 0 && (x * 7 + y * 3) % 5 ? 'l' : 'w';
  }
  // Front wall of the basin, with curved stone courses.
  if (y > FY && Math.abs(dx) < FRX) {
    const top = FY + FRY * Math.sqrt(1 - (dx / FRX) ** 2), k = y - Math.round(top);
    if (k > 0 && k <= 9) return k === 9 || Math.abs(dx) > FRX - 1.2 ? 'o' : k === 1 ? 's' : k === 5 ? 'M' : (x + (k > 5 ? 3 : 0)) % 6 === 0 ? 'M' : 'm';
  }
  return '.';
}
const FOUNTAIN = { o: 1, h: 13, s: 47, m: 14, M: 15, w: 42, l: 43, d: 41, J: 13, L: 12 };
const fountainPart = (tx, ty) => tile(`fountain ${['top', 'upper', 'middle', 'bottom'][ty]} ${['left', 'centre', 'right'][tx]}${ty ? '' : ' (above)'}`,
  (x, y) => fountain(x + tx * 16, y + ty * 16), FOUNTAIN, ty > 0);

// Tile ids are positions in this list (1-based) and stay stable: 1-10 existed before the town tiles were added.
const T = { GRASS: 1, PATH: 2, WALL: 3, WATER: 4, BUSH: 5, GATE: 6, TREE: 7, FLOWERS: 11, PLAZA: 12, FENCE: 13, LAMP_TOP: 14, LAMP: 15,
  HOUSE_WALL: 16, WINDOW: 17, DOOR: 18, ROOF: { red: 19, blue: 25 }, FOUNTAIN: 31,
  WORN: 43, CRACKED: 44, MOSSY: 45, WET: 46, PUDDLE: 47, PUDDLE2: 48, DAMP: 49 };
const starterTiles = () => [
  tile('grass', grass, GRASS),
  tile('path', (x, y) => { const h = (x * 5 + y * 11) % 17; return h === 0 ? 's' : h === 9 ? 'l' : 'p'; }, { p: 21, s: 20, l: 23 }),
  tile('stone wall', (x, y) => y % 5 === 4 || (x + (Math.floor(y / 5) % 2) * 4) % 8 === 7 ? 'm' : y % 5 === 0 && x % 3 === 0 ? 'h' : 's', { s: 47, m: 15, h: 13 }, true),
  tile('water', (x, y) => (x + y * 3) % 13 < 2 ? 'l' : (x * 3 + y) % 17 === 0 ? 'd' : 'w', { w: 42, l: 43, d: 41 }, true),
  tile('bush', bush, { o: 1, g: 36, d: 35, l: 38, r: 26 }, true),
  tile('locked gate (needs key)', (x, y) => x < 2 || x > 13 || y < 2 ? 'o' : x === 11 && y === 9 ? 'k' : x % 4 === 0 ? 'd' : 'D', { o: 1, D: 19, d: 17, k: 32 }, false, 'key'),
  treePart('treetop left (above)', 0, 0), treePart('treetop right (above)', 1, 0),
  treePart('tree base left', 0, 1), treePart('tree base right', 1, 1),
  tile('flowers', flowers, { ...GRASS, a: 26, b: 32, w: 13, c: 31 }),
  tile('plaza stones', cobble, { s: 47, m: 14, h: 13 }),
  tile('fence', FENCE, { o: 1, w: 20, W: 19, l: 21 }, true),
  tile('lamp top (above)', LAMP_TOP, { o: 1, K: 46, y: 33, Y: 32 }),
  tile('lamp post', LAMP_POST, { o: 1, K: 46 }, true),
  tile('house wall', plaster, WALL, true), tile('house window', windowArt, WALL, true), tile('house door', doorArt, WALL, true),
  ...roofSet('red'), ...roofSet('blue'),
  ...[0, 1, 2, 3].flatMap(ty => [0, 1, 2].map(tx => fountainPart(tx, ty))), // 31-42, row by row
  ...['worn', 'cracked', 'mossy', 'wet'].map(k => tile(`plaza stones ${k}`, plaza(k), PLAZA)), // 43-46
  tile('plaza puddle', plaza('puddle'), PLAZA), tile('plaza puddle small', plaza('puddle2'), PLAZA), // 47-48
  tile('plaza stones damp', plaza('damp'), PLAZA), // 49
];

const at = (x, y) => y * SIZE + x;
// Plants a tree whose base occupies (x, y) and (x + 1, y).
function plant(d, x, y) {
  if (y > 0) { d.above[at(x, y - 1)] = T.TREE; d.above[at(x + 1, y - 1)] = T.TREE + 1; }
  d.objects[at(x, y)] = T.TREE + 2; d.objects[at(x + 1, y)] = T.TREE + 3;
}
// A house w tiles wide: roof top (above layer, walk behind it), eave and two wall rows (solid). Returns the door x.
function house(d, x0, y0, w, colour) {
  const r = T.ROOF[colour], door = x0 + Math.floor(w / 2);
  for (let i = 0; i < w; i++) {
    const x = x0 + i, edge = i === 0 ? 0 : i === w - 1 ? 2 : 1;
    d.above[at(x, y0)] = r + edge; d.objects[at(x, y0 + 1)] = r + 3 + edge;
    d.objects[at(x, y0 + 2)] = i === 1 || i === w - 2 ? T.WINDOW : T.HOUSE_WALL;
    d.objects[at(x, y0 + 3)] = x === door ? T.DOOR : i === 1 || i === w - 2 ? T.WINDOW : T.HOUSE_WALL;
  }
  return door;
}
const npc = (x, y, char, name, text, choices = [], dir = 0, emote = '') => cleanNpc({ x, y, char, dir, name, emote,
  scenes: [{ text, choices: choices.map(([label, reply]) => ({ label, reply })) }] });

// The plaza: stones worn, cracked and mossy here and there, and a splash zone round the fountain. The fountain is not
// perfect: it throws water over its rim, mostly east with the wind, so the stones there are wet and puddled.
function plazaAt(x, y, r) {
  const k = (((x * 73856093) ^ (y * 19349663)) >>> 0) % 100;
  const wet = 1 - Math.hypot((x - 32) / (x > 32 ? 5.2 : 3.4), (y - 32) / (y > 32 ? 3.8 : 2.8)) + (k % 7) / 25;
  if (wet > 0.5) return k < 30 ? T.PUDDLE : k < 50 ? T.PUDDLE2 : T.WET;
  if (wet > 0.25) return k < 12 ? T.PUDDLE2 : k < 85 ? T.WET : T.MOSSY;
  if (wet > 0) return k < 70 ? T.DAMP : T.MOSSY;
  return k < 14 ? T.WORN : k < 20 ? T.CRACKED : k < 25 ? T.MOSSY : T.PLAZA;
}

// The plaza sits one step above the garden and paths. Each plaza cell on the rim gets a see-through overlay (objects layer, never
// solid) for its open sides: in 3/4 view the south side shows the riser, the north side a lit lip, east and west a narrow edge.
// mask bits: 1 north, 2 east, 4 south, 8 west (sides that face lower ground).
const STEP = { l: 13, f: 14, j: 15, o: 46 };
function stepArt(mask) {
  const s = mask & 4;
  return (x, y) => {
    if (s && y >= 10) { if (y === 10) return 'l'; if (y === 15) return 'o'; return (x + (y === 13 ? 5 : 0)) % 10 === 9 || y === 14 ? 'j' : 'f'; }
    if (mask & 8 && x <= 2) return x === 0 ? 'o' : x === 1 ? 'j' : 'l';
    if (mask & 2 && x >= 13) return x === 15 ? 'o' : x === 14 ? 'j' : 'l';
    if (mask & 1 && y <= 1) return y === 0 ? 'o' : 'l';
    return '.';
  };
}
const onPlaza = (x, y) => Math.hypot(x - 32, y - 32) < 6.5;

function hubPlot() {
  const d = blankPlot(); d.tiles = starterTiles();
  d.chars = [...PRESETS, signpost()].map(c => JSON.parse(JSON.stringify(c)));
  const SIGN = d.chars.length, C = n => PRESETS.findIndex(p => p.name === n) + 1;
  const set = (layer, x, y, id) => { d[layer][at(x, y)] = id; };
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const r = Math.hypot(x - 32, y - 32);
    let g = T.GRASS;
    if (Math.abs(x - 32) <= 1 || Math.abs(y - 32) <= 1) g = T.PATH;
    if (r < 6.5) g = plazaAt(x, y, r); else if (r < 8.5 && g === T.GRASS) g = T.FLOWERS;
    if (Math.hypot(x - 51, y - 26) < 3.3) g = T.WATER; // pond
    set('ground', x, y, g);
  }
  // The step round the plaza (hub-only tiles, added after the starter set).
  const steps = {};
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    if (!onPlaza(x, y)) continue;
    const mask = (!onPlaza(x, y - 1) && 1) | (!onPlaza(x + 1, y) && 2) | (!onPlaza(x, y + 1) && 4) | (!onPlaza(x - 1, y) && 8);
    if (!mask) continue;
    steps[mask] ||= (d.tiles.push(tile(`plaza step ${mask}`, stepArt(mask), STEP)), d.tiles.length);
    set('objects', x, y, steps[mask]);
  }
  // Plaza fountain: 3x4 tiles centred on (32, 32); its top row (the jet's crown) is on the above layer.
  for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 3; tx++) set(ty ? 'objects' : 'above', 31 + tx, 30 + ty, T.FOUNTAIN + ty * 3 + tx);
  // Forest border: the world edge is a wall of trees.
  for (let x = 0; x < SIZE - 1; x += 2) { plant(d, x, 1); plant(d, x, SIZE - 1); }
  for (let y = 3; y < SIZE - 1; y += 2) { plant(d, 0, y); plant(d, SIZE - 2, y); }
  // Four houses with front yards: a flower bed, a fence and a path to the main road.
  for (const [x0, y0, colour, faces] of [[17, 17, 'red', 'down'], [42, 17, 'blue', 'down'], [17, 42, 'blue', 'down'], [42, 42, 'red', 'down']]) {
    const door = house(d, x0, y0, 5, colour);
    for (let x = x0 - 1; x <= x0 + 5; x++) {
      set('ground', x, y0 + 4, x === door ? T.PATH : T.FLOWERS);
      if (x !== door) set('objects', x, y0 + 5, T.FENCE);
    }
    const road = x0 < 32 ? 31 : 33;
    for (let x = Math.min(door, road); x <= Math.max(door, road); x++) set('ground', x, y0 + 6, T.PATH);
    set('ground', door, y0 + 5, T.PATH);
  }
  // Lamps at the plaza corners (post on objects, light on the above layer).
  for (const [x, y] of [[26, 26], [38, 26], [26, 38], [38, 38]]) { set('objects', x, y, T.LAMP); set('above', x, y - 1, T.LAMP_TOP); }
  for (const [x, y] of [[8, 10], [24, 10], [38, 9], [54, 10], [8, 30], [56, 36], [10, 52], [26, 54], [38, 55], [54, 54]]) plant(d, x, y);
  for (const [x, y] of [[12, 30], [13, 30], [48, 31], [55, 30], [22, 36], [42, 36], [28, 12], [36, 12]]) set('objects', x, y, T.BUSH);
  d.spawn = { x: 32, y: 37 };
  d.npcs = [
    npc(34, 36, C('Ember'), 'Guide', 'Welcome to Creator World! Every land past this plaza is drawn by a player. Open "Worlds" to visit one, or claim your own plot.',
      [['How do I build?', 'Press "My plot" and claim a free plot. You build in a private draft, then submit it for review. Your NPCs can give and take items and tell whole stories.'],
       ['What should I visit?', 'Open "Worlds" and try Ea-nāṣir\'s Fine Copper. It is a whole story world, made with the same tools you get. A merchant from about 1750 BC has some explaining to do.'],
       ['Who drew this town?', 'The developers did, with the same tile and character tools you get. Nothing here is special.']], 0, 'scuba'),
    npc(30, 36, SIGN, 'Sign', 'CREATOR WORLD PLAZA\nWalk with WASD or the arrow keys. Face someone and press E or Space to talk.'),
    npc(23, 24, C('Pip'), 'Builder', 'This house is only tiles: a roof, walls, windows and a door. The top row of the roof sits on the above layer, so you can walk behind it.',
      [['Can I build one?', 'Yes. Claim a plot, then paint with the house tiles in your starter set. Recolour them to make them yours.']]),
    npc(36, 31, C('Riff'), 'Riff', 'Does this biscuit look limp to you?', [], 2), // hangs out by the fountain, facing it
    npc(48, 23, C('Hazel'), 'Gardener', 'I drew every petal in this garden, one pixel at a time. Your plot can have flowers too. Look for them in your tile list.'),
    npc(50, 30, C('Elder Moss'), 'Elder', 'I have watched this pond since the world was a blank grid. Each creator\'s land has its own story. Go and find them.'),
    npc(35, 49, SIGN, 'Sign', 'SOUTH ROAD\nThe lands of other creators are reached through "Worlds" at the top of the screen.'),
  ];
  return d;
}
// New plots start with a Key item, since the starter gate tile opens for 'key'.
const newPlot = () => { const d = blankPlot(); d.tiles = starterTiles(); d.chars = starterChars();
  d.items = [{ key: 'key', name: 'Key', desc: 'Opens the locked gate tile.', ...itemIcon('key') }]; return d; };
module.exports = { hubPlot, newPlot, starterTiles, tile, plant, T };
