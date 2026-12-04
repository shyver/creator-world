// "Ea-nāṣir's Fine Copper": the featured story world, built from code at every start (like the hub) with the same data
// a player's plot has: tiles, characters, items and NPC scenes. It shows what the editor can do.
// Ea-nāṣir and Nanni are real: a copper merchant of Ur around 1750 BC, and a customer whose clay tablet complaining about his
// bad copper is one of the oldest known customer complaints. Everything here (story, jokes, art) is our own invention around
// that; no translation is quoted. Other names are made up. All art is original, drawn with letters and a palette legend.
const { SIZE, blankPlot, cleanNpc, TEXT } = require('../shared/rules');
const { build, fromLegend, signpost } = require('../shared/sprites');
const { tile, starterTiles, T: ST } = require('./seed');

// ---------- Tiles ----------
const h = (x, y, k = 1) => ((((x + 7) * 73856093) ^ ((y + 3) * 19349663 * k)) >>> 0) % 100;
const SAND = { s: 21, d: 20, l: 23, p: 47, P: 15 };
const sand = pebbles => (x, y) => { const k = h(x, y); if (pebbles && (x - 4) ** 2 + (y - 9) ** 2 < 3) return (x + y) % 3 ? 'p' : 'P';
  if (pebbles && (x - 11) ** 2 + (y - 4) ** 2 < 2) return 'p'; return k < 7 ? 'd' : k > 95 ? 'l' : 's'; };
const road = (x, y) => { const k = h(x, y, 3); return k < 10 ? 'd' : k > 92 ? 'l' : 'p'; };
// Bricks 8x4 with offset rows. floor: fired bricks; wall: sun-dried mudbrick with a shaded foot.
const brick = (x, y) => { const ox = Math.floor(y / 4) % 2 ? 4 : 0; return y % 4 === 3 || (x + ox) % 8 === 7 ? 'j' : y % 4 === 0 ? 'h' : 'b'; };
const wallFace = (x, y) => y >= 14 ? 'o' : y === 0 ? 'h' : brick(x, y);
const wallTop = (x, y) => (x * 3 + y * 5) % 17 === 0 ? 'e' : y === 15 ? 'o' : 't';
const PALM = { o: 1, g: 36, G: 37, d: 35, t: 19, T: 18, k: 20 };
// A 32x32 date palm: fronds radiate from the crown at (16, 11); the trunk leans a little and has ring marks.
function palm(x, y) {
  const tx = 15 + Math.round((31 - y) * 0.08);
  if (y >= 13 && x >= tx && x <= tx + 2) return x === tx || x === tx + 2 ? 'T' : y % 3 === 0 ? 'T' : 't';
  if (y >= 12 && y <= 15 && Math.abs(x - 16) <= 2) return (x + y) % 2 ? 'k' : 't'; // dates
  for (const [a, len] of [[-2.6, 13], [-2.0, 14], [-1.2, 14], [-0.5, 13], [0.35, 13], [0.9, 13], [-3.1, 12], [2.6, 11], [3.6, 10]]) {
    for (let r = 2; r < len; r++) {
      const fx = 16 + Math.cos(a) * r, fy = 11 + Math.sin(a) * r + r * r * 0.035;
      if (Math.abs(x - fx) < 1 && Math.abs(y - fy) < 1.2) return r > len - 3 ? 'd' : (r % 3 ? 'g' : 'G');
      if (r > 3 && Math.abs(x - fx) < 1.3 && Math.abs(y - fy - 1.4) < 0.8) return 'd';
    }
  }
  return '.';
}
const palmPart = (n, tx, ty) => tile(n, (x, y) => palm(x + tx * 16, y + ty * 16), PALM, ty === 1);
const AWNING = { o: 1, r: 3, R: 25, w: 23, W: 47 };
const awning = edge => (x, y) => { if (y > 11) return '.'; if (y === 11) return x % 4 === 1 || x % 4 === 2 ? 'o' : '.';
  if (y === 10) return x % 4 === 0 || x % 4 === 3 ? '.' : Math.floor(x / 4) % 2 ? 'R' : 'W';
  if ((edge === 'l' && x === 0) || (edge === 'r' && x === 15) || y === 0) return 'o'; return Math.floor(x / 4) % 2 ? (y > 6 ? 'R' : 'r') : (y > 6 ? 'W' : 'w'); };
const WOOD = { o: 1, w: 19, W: 18, l: 20, b: 32, B: 20, t: 21, T: 47, c: 30, C: 31, g: 8, G: 39 };
const counter = goods => (x, y) => {
  if (y === 15) return 'o'; if (y >= 9) return y === 9 ? 'l' : y === 14 || x % 8 === 0 ? 'W' : 'w';
  if (goods === 'bread') { const cx = x % 5, cy = y - 4; if (y >= 3 && y <= 8 && cx >= 0 && cx <= 3) return y === 3 || cx === 0 || cx === 3 ? 'o' : y === 4 ? 'b' : 'B'; }
  if (goods === 'tablets') { if (y >= 2 && y <= 8 && x % 6 < 4) return y === 2 || y === 8 || x % 6 === 0 || x % 6 === 3 ? 'o' : (x + y) % 3 === 0 ? 'T' : 't'; }
  return '.';
};
const crate = (x, y) => { if (y < 4) { const k = (x * 5 + y * 3) % 7; return x < 2 || x > 13 ? '.' : k < 2 ? 'g' : k < 4 ? 'G' : k === 4 ? 'c' : 'C'; }
  if (y === 4 || y === 15 || x === 0 || x === 15) return 'o'; return y % 4 === 0 ? 'W' : x % 5 === 0 ? 'W' : 'w'; };
const scrap = (x, y) => { const d = Math.hypot(x - 7.5, (y - 10) * 1.4); if (d > 7.5) return '.'; if (d > 6.6) return 'o'; const k = h(x, y, 5);
  return k < 30 ? 'g' : k < 55 ? 'G' : k < 70 ? 'p' : k < 80 ? 'c' : 'P'; };
const well = (x, y) => { const d = Math.hypot(x - 7.5, (y - 8) * 1.25); if (d > 7.5) return '.'; if (d > 6.8) return 'o';
  if (d > 4.6) return brick(x, y) === 'j' ? 'j' : y < 8 ? 'h' : 'b'; if (d > 3.8) return 'o'; return (x + y) % 5 ? 'w' : 'W'; };
const door = sign => (x, y) => { if (x >= 3 && x <= 12 && y >= 2) { if (x === 3 || x === 12 || y === 2) return 'o'; if (sign && y >= 5 && y <= 8 && x >= 5 && x <= 10) return y === 5 || y === 8 || x === 5 || x === 10 ? 'o' : 'c';
  if (x === 10 && y === 10) return 'k'; return x % 3 === 0 ? 'd' : 'D'; } return wallFace(x, y); };
const rug = (x, y) => { if (x === 0 || x === 15 || y === 0 || y === 15) return 'o'; const a = Math.abs(x - 7.5), b = Math.abs(y - 7.5);
  return (a + b) % 5 < 1 ? 'y' : (x + y) % 4 === 0 && a + b > 9 ? 'y' : a + b < 3 ? 'b' : 'r'; };
const pillar = top => (x, y) => { if (x < 4 || x > 11) return top && y >= 10 && y <= 13 && x >= 2 && x <= 13 ? (y === 10 || y === 13 ? 'o' : 'y') : '.';
  if (top) return y >= 10 && y <= 13 ? (y === 10 || y === 13 ? 'o' : 'y') : '.';
  if (!top && y === 15) return 'o'; return x === 4 || x === 11 ? 'o' : x === 6 ? 'l' : x === 10 ? 'd' : 's'; };
const glazed = (x, y) => { const v = brick(x, y); return v === 'j' ? 'j' : (Math.floor(x / 8) + Math.floor(y / 4)) % 3 === 0 ? 'y' : v === 'h' ? 'h' : 'b'; };
const steps = (x, y) => y % 5 === 4 ? 'o' : y % 5 === 0 ? 'h' : 'b';
const pots = (x, y) => { for (const [cx, cy, r] of [[4.5, 10, 3.6], [11, 11, 3.2], [8, 5, 2.6]]) { const d = Math.hypot(x - cx, (y - cy) * 1.1);
  if (d <= r) return d > r - 0.9 ? 'o' : x < cx - 1 ? 'l' : (x + y) % 6 === 0 ? 'd' : 'p'; if (Math.abs(x - cx) < 1.6 && y < cy - r + 1 && y > cy - r - 2) return y === Math.floor(cy - r - 1) ? 'o' : 'd'; } return '.'; };
const gate = (x, y) => y < 1 ? 'o' : x === 0 || x === 15 ? 'o' : y % 5 === 0 ? 'm' : x % 4 === 0 ? 'D' : x === 8 && y > 8 && y < 11 ? 'k' : 'd';
const roofEdge = (x, y) => y < 10 ? '.' : y === 10 ? 'o' : y === 11 ? 'h' : y === 15 ? 'o' : brick(x, y);
const reeds = (x, y) => { const stalk = x % 3 === h(Math.floor(x / 3), 1) % 3 && y > (h(x, 2) % 6); if (stalk) return y < 4 + (x % 4) ? 'k' : (x + y) % 4 ? 'g' : 'G';
  return y > 11 ? ((x + y) % 4 ? 'm' : 'w') : '.'; };
const dock = (x, y) => y % 4 === 3 ? 'o' : (x + Math.floor(y / 4) * 5) % 9 === 0 ? 'd' : y % 4 === 0 ? 'l' : 'p';

const MUD = { b: 20, j: 19, h: 21, o: 18 }, FLOOR = { b: 19, j: 18, h: 20 }, TOP = { t: 21, e: 20, o: 19 };
const tiles = () => {
  const st = starterTiles();
  return [
    tile('sand', sand(false), SAND), tile('sand pebbles', sand(true), SAND), tile('dirt road', road, { p: 20, d: 19, l: 21 }),
    tile('fired brick floor', brick, FLOOR), tile('mudbrick wall', wallFace, MUD, true), tile('mudbrick wall top', wallTop, TOP, true),
    st[ST.WATER - 1], tile('reeds', reeds, { g: 36, G: 37, k: 20, m: 19, w: 42 }, true), tile('dock planks', dock, { p: 19, d: 18, l: 20, o: 17 }),
    palmPart('palm crown left (above)', 0, 0), palmPart('palm crown right (above)', 1, 0), palmPart('palm trunk left', 0, 1), palmPart('palm trunk right', 1, 1),
    tile('awning left (above)', awning('l'), AWNING), tile('awning (above)', awning(''), AWNING), tile('awning right (above)', awning('r'), AWNING),
    tile('bread counter', counter('bread'), WOOD, true), tile('tablet counter', counter('tablets'), WOOD, true),
    tile('crate of copper', crate, WOOD, true), tile('scrap heap', scrap, { o: 1, g: 8, G: 39, p: 15, P: 46, c: 30 }, true),
    tile('well', well, { o: 1, b: 19, j: 18, h: 20, w: 41, W: 42 }, true),
    tile('house door', door(false), { ...MUD, D: 18, d: 17, k: 32 }, true), tile('shop door (needs visitor token)', door(true), { ...MUD, D: 18, d: 17, k: 32, c: 30 }, false, 'shop-pass'),
    tile('rug', rug, { o: 24, r: 25, b: 9, y: 31 }), tile('pillar top (above)', pillar(true), { o: 1, y: 31 }), tile('pillar', pillar(false), { o: 1, s: 47, l: 13, d: 15 }, true),
    tile('court steps', steps, { o: 9, h: 42, b: 10 }), tile('glazed court floor', glazed, { b: 10, j: 9, h: 11, y: 31 }),
    tile('clay pots', pots, { o: 1, p: 30, l: 31, d: 29 }, true), st[ST.FENCE - 1], tile('city gate', gate, { o: 1, D: 18, d: 19, m: 17, k: 32 }, true),
    tile('flat roof edge (above)', roofEdge, MUD),
  ];
};
const T = { SAND: 1, PEBBLES: 2, ROAD: 3, FLOOR: 4, WALL: 5, WALLTOP: 6, WATER: 7, REEDS: 8, DOCK: 9, PALM: 10, AWNING: 14,
  BREAD: 17, TABLETS: 18, CRATE: 19, SCRAP: 20, WELL: 21, DOOR: 22, SHOPDOOR: 23, RUG: 24, PILLAR_TOP: 25, PILLAR: 26,
  STEPS: 27, GLAZED: 28, POTS: 29, FENCE: 30, GATE: 31, ROOF: 32 };

// ---------- Characters ----------
// pal roles: o s S e h H c C p b a A w r m (see shared/sprites.js)
const goatArt = {
  down: ['...h........h...', '...hh......hh...', '....hh....hh....', '..oo.oooooo.oo..', '.owpowwwwwwopwo.', '..ooowwwwwwooo..', '....owewwewo....',
    '....owewwewo....', '....owwwwwwo....', '.....owppwo.....', '.....owwwwo.....', '....ooWwwWoo....', '...owwwWWwwwo...', '..owwwwwwwwwwo..', '..owwwwwwwwwwo..',
    '..oWwwwwwwwwWo..', '..oWWwwwwwwWWo..', '...owoowwoowo...', '...owo.oo.owo...', '...ooo....ooo...'],
  up: ['...h........h...', '...hh......hh...', '....hh....hh....', '..oo.oooooo.oo..', '.owpowwwwwwopwo.', '..ooowwwwwwooo..', '....owwwwwwo....',
    '....owwwwwwo....', '....oWwwwwWo....', '.....oWWWWo.....', '.....owwwwo.....', '....oowwwwoo....', '...owwwwwwwwo...', '..owwwwwwwwwwo..', '..owwwwwwwwwwo..',
    '..oWwwwoowwwWo..', '..oWWwowwowWWo..', '...owoowwoowo...', '...owo.oo.owo...', '...ooo....ooo...'],
  left: ['................', '................', '................', '................', '....hh..........', '...hh...........', '..ohho..........',
    '.owwwwo.........', 'oewwwwpo........', 'owwwwwwo........', 'oppwwwwo........', '.oowwwwooooooo..', '...oWwwwwwwwwwo.', '...owwwwwwwwwwwo', '...owwwwwwwwwwwo',
    '...oWwwwwwwwwwWo', '...oWWwwwwwwwWWo', '....owoowwwoowo.', '....owo.ooo.owo.', '....ooo.....ooo.'],
};
// The goat's eyes use slot 4 (like every character), so clients make it blink and breathe.
function goat() {
  const legend = { o: 1, w: 13, W: 47, e: 16, h: 20, p: 27 }, rows = a => fromLegend([...Array(12).fill('................'), ...a], legend);
  const [d, u, l] = [rows(goatArt.down), rows(goatArt.up), rows(goatArt.left)], r = l.rows.map(x => [...x].reverse().join(''));
  return { name: 'Big Barley', pal: d.pal, frames: [d.rows, d.rows, d.rows, u.rows, u.rows, u.rows, l.rows, l.rows, l.rows, r, r, r] };
}
// Still objects (all 12 frames the same): the talking ingot and the shelf of complaints.
const still = (name, art, legend) => { const { pal, rows } = fromLegend(art, legend); return { name, pal, frames: Array(12).fill(rows) }; };
const INGOT = [...Array(19).fill('................'), '..oo........oo..', '.oggo......oggo.', '.ogggoooooogggo.', '..ogggGgggGggo..', '..oggeggggeggo..',
  '..ogGeggggeGgo..', '..oggggggggcGo..', '..ogcggooggggo..', '.ogggggoggogggo.', '.oGGgcggggggGGo.', '.oGGo......oGGo.', '..oo........oo..', '................'];
const shelfArt = Array.from({ length: 32 }, (_, y) => Array.from({ length: 16 }, (_, x) => {
  if (y < 5) return '.'; if (y === 5 || y === 31 || x === 0 || x === 15) return 'o'; if (x === 1 || x === 14) return 'W';
  const row = (y - 6) % 6; if (row === 5) return 'w'; if (row === 4) return 'o';
  const k = (x + Math.floor((y - 6) / 6) * 3) % 4; return k === 0 ? 'd' : row === 0 ? 'o' : (x * 7 + y) % 5 === 0 ? 'm' : 't';
}).join(''));
const chars = () => [
  build('Nanni', { hair: 'bob', top: 'dress', acc: ['scarf'] }, [1, 21, 20, 16, 47, 13, 45, 44, 44, 17, 25, 24, 13, 27, 46]),
  build('Ea-nāṣir', { hair: 'short', top: 'dress', acc: ['beard', 'headband'] }, [1, 20, 19, 16, 16, 17, 25, 24, 24, 17, 5, 31, 13, 27, 46]),
  build('Arbi', { hair: 'short', top: 'tee', acc: [] }, [1, 20, 19, 16, 16, 17, 23, 47, 19, 17, 31, 30, 13, 27, 46]),
  build('Belti', { hair: 'ponytail', top: 'dress', acc: ['flower'] }, [1, 22, 21, 16, 18, 19, 13, 14, 31, 17, 27, 26, 13, 27, 32]),
  build('Kudu', { hair: 'short', top: 'jacket', acc: ['headband'] }, [1, 21, 20, 16, 17, 18, 41, 40, 18, 16, 5, 31, 23, 27, 46]),
  build('Puzur', { hair: 'long', top: 'tee', acc: ['beard', 'cap'] }, [1, 20, 19, 16, 47, 13, 8, 34, 18, 17, 21, 20, 13, 27, 46]),
  build('Shuma', { hair: 'spiky', top: 'tee', acc: ['scarf'] }, [1, 19, 18, 16, 3, 26, 31, 30, 17, 16, 10, 9, 13, 26, 46]),
  build('Gimil', { hair: 'long', top: 'dress', acc: ['beard', 'headband'] }, [1, 21, 20, 16, 13, 47, 10, 9, 9, 17, 5, 31, 13, 27, 46]),
  build('Habdu', { hair: 'short', top: 'tee', acc: ['cap'] }, [1, 20, 19, 16, 16, 17, 18, 17, 19, 16, 47, 15, 13, 27, 46]),
  goat(),
  still('Ingot #47', INGOT, { o: 1, g: 39, G: 15, e: 16, c: 30 }),
  still('Shelf of complaints', shelfArt, { o: 17, W: 18, w: 19, e: 16, d: 20, t: 21, m: 18 }),
  signpost(),
];
const C = { NANNI: 1, EA: 2, ARBI: 3, BELTI: 4, KUDU: 5, PUZUR: 6, SHUMA: 7, GIMIL: 8, HABDU: 9, GOAT: 10, INGOT: 11, SHELF: 12, SIGN: 13 };

// ---------- Items ----------
const icon = (fn, legend) => { const { pal, rows } = fromLegend(Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => fn(x, y)).join('')), legend); return { pal, pixels: rows }; };
const tabletIcon = marks => (x, y) => { if (x < 2 || x > 13 || y < 1 || y > 14) return '.'; if (x === 2 || x === 13 || y === 1 || y === 14) return 'o';
  if (marks === 'heart' && Math.hypot(x - 6, y - 7) < 2.2 || marks === 'heart' && Math.hypot(x - 9, y - 7) < 2.2 || marks === 'heart' && y >= 7 && y <= 11 && Math.abs(x - 7.5) < 12 - y) return 'r';
  if (marks === 'hoof' && x >= 9 && x <= 11 && y >= 10 && y <= 12 && x !== 10) return 'm';
  if (y % 3 === 0 && y < 13 && (x + y) % 4 !== 0 && marks !== 'heart') return 'm'; return y < 4 ? 'h' : 't'; };
const TAB = { o: 18, t: 20, h: 21, m: 17, r: 26 };
const lump = (x, y) => { const d = Math.hypot(x - 7.5, (y - 9) * 1.3); if (d > 6.5) return '.'; if (d > 5.6) return 'o'; return y < 7 ? 'h' : (x * 3 + y) % 7 === 0 ? 'd' : 'c'; };
const ingotIcon = (fine) => (x, y) => { const inset = y < 4 || y > 11 ? (y === 3 || y === 12 ? 1 : 0) : 2, top = 3, bot = 12;
  if (y < top || y > bot || x < 1 + (y > 4 && y < 11 ? 2 : 0) || x > 14 - (y > 4 && y < 11 ? 2 : 0)) return '.';
  if (y === top || y === bot || x === 1 + (y > 4 && y < 11 ? 2 : 0) || x === 14 - (y > 4 && y < 11 ? 2 : 0)) return 'o';
  if (fine) return x - y === 2 || x - y === 3 ? 'l' : y < 6 ? 'h' : 'c'; if (inset < 0) return 'o';
  if ((x === 6 || x === 9) && y === 6) return 'e'; if (y === 9 && x >= 6 && x <= 9) return x === 6 || x === 9 ? '.' : 'e'; return (x * 5 + y * 3) % 4 === 0 ? 'G' : 'g'; };
const medal = ribbon => (x, y) => { if (y < 6) return Math.abs(x - 7.5) < 3 - y * 0.2 + 1 && x > 3 && x < 12 ? (x < 8 ? 'r' : 'R') : '.';
  const d = Math.hypot(x - 7.5, y - 10.5); if (d > 5) return '.'; if (d > 4.2) return 'o'; return d < 2 ? 's' : (x + y) % 4 === 0 ? 'l' : 'y'; };
const items = () => [
  ['tablet', "Nanni's complaint tablet", 'Clay, still a little damp. Every wedge of it is furious.', icon(tabletIcon(''), TAB)],
  ['reed-bundle', 'Bundle of reeds', 'Fresh from the river. Good for ovens, roofs and riddles.', icon((x, y) => x < 3 || x > 12 || y < 1 ? '.' : y === 8 || y === 9 ? 'b' : x % 2 ? (y < 3 ? 'k' : 'g') : (y < 2 ? 'k' : 'G'), { g: 37, G: 36, k: 20, b: 18 })],
  ['date-cake', 'Date cake', 'Sticky, warm and perfect. Do not let the goat see it.', icon((x, y) => { const d = Math.hypot(x - 7.5, (y - 9) * 1.4); if (d > 6.5) return '.'; if (d > 5.6) return 'o';
    if (y < 8 && (x * 3 + y) % 5 === 0) return 'd'; return y < 8 ? 'h' : 'c'; }, { o: 17, c: 19, h: 20, d: 24 })],
  ['shop-pass', 'Visitor token', "Opens Ea-nāṣir's door. Smells faintly of date cake.", icon((x, y) => { const d = Math.hypot(x - 7.5, y - 7.5); if (d > 6) return '.'; if (d > 5.2) return 'o';
    if (d < 2.5) return (x + y) % 2 ? 'm' : 'c'; return y < 6 ? 'h' : 't'; }, { o: 18, t: 20, h: 21, m: 17, c: 30 })],
  ['wet-clay', 'Lump of wet clay', 'Ready to be written on. Kudu gave it to you for free, and he will mention that.', icon(lump, { o: 17, c: 19, h: 20, d: 18 })],
  ['witness-list', 'Statement of the Wronged', 'Forty-three signatures and one hoofprint.', icon(tabletIcon('hoof'), TAB)],
  ['slag-sample', 'Ingot #47', 'Sold as Fine Copper. Mostly rock. Very brave.', icon(ingotIcon(false), { o: 1, g: 39, G: 15, e: 16 })],
  ['fine-copper', 'Actually fine copper', 'It shines. It does not crumble. So this is what copper is supposed to look like.', icon(ingotIcon(true), { o: 29, c: 30, h: 31, l: 32 })],
  ['apology-letter', "Ea-nāṣir's apology", '"Dear Nanni..." It goes on for a while. It is surprisingly sweet.', icon(tabletIcon('heart'), TAB)],
  ['partner-seal', "Partner's cylinder seal", 'Roll it on clay to sign as "Ea-nāṣir & Partner". You should feel bad.', icon((x, y) => x < 4 || x > 11 || y < 2 || y > 13 ? '.' : x === 4 || x === 11 || y === 2 || y === 13 ? 'o' : (x + y * 2) % 5 === 0 ? 'd' : x < 7 ? 'h' : 's', { o: 1, s: 15, h: 47, d: 46 })],
  ['slag-crate', "Crate of 'fine' copper", 'The quotation marks are doing a lot of work.', icon((x, y) => { if (y < 5) return x < 2 || x > 13 ? '.' : (x * 5 + y * 3) % 7 < 3 ? 'g' : 'G';
    if (y === 5 || y === 15 || x === 1 || x === 14) return 'o'; if (x < 1 || x > 14) return '.'; return y % 5 === 0 || x % 5 === 0 ? 'W' : 'w'; }, { o: 1, w: 19, W: 18, g: 8, G: 39 })],
  ['ending-fine', 'Ending: Fine Copper, Finally', 'Nanni got real copper. A happy ending, for once in recorded history.', icon(medal(), { o: 29, y: 31, l: 32, s: 33, r: 3, R: 25 })],
  ['ending-penpals', 'Ending: Pen Pals', 'Nanni and Ea-nāṣir write to each other now. Nicely. Mostly.', icon(medal(), { o: 29, y: 31, l: 32, s: 33, r: 26, R: 27 })],
  ['ending-law', 'Ending: The Law of Ur', 'Ea-nāṣir is banned from the copper trade. He is thinking about tin.', icon(medal(), { o: 29, y: 31, l: 32, s: 33, r: 10, R: 9 })],
  ['ending-scam', 'Ending: The New Ea-nāṣir', 'You sold Nanni bad copper. History will remember. History always does.', icon(medal(), { o: 1, y: 15, l: 47, s: 46, r: 46, R: 1 })],
].map(([key, name, desc, art]) => ({ key, name, desc, ...art }));

// ---------- The story ----------
// Hidden flags: start, quest, met-ea, archive, p-* (evidence shown), pressure (x1-4), accused, partner, route-*, ended,
// reeds-given, cake-given, clay-given.
const ENDED = ['ending-fine', 'ending-penpals', 'ending-law', 'ending-scam'];
const story = () => [
  { x: 35, y: 59, char: C.HABDU, dir: 2, name: 'Habdu', scenes: [
    { need: 'route-scam', text: 'I heard what you did. To NANNI.\n\nI\'m going to need you to stand slightly further away from me.' },
    { need: 'route-law', text: 'The whole city is talking about the trial. Best thing to happen in Ur since the wheel. Which was also invented around here, probably.' },
    { need: 'route-mercy', text: 'Nanni has been smiling all day. It\'s unsettling. Good work.' },
    { without: 'start', give: 'start', text: '@:The city of Ur, about 1750 BC. The air smells of river mud and fresh bread.\n\n@Habdu:Welcome, traveller! You look like someone with no copper-related grudges. Yet.\n\nA word of advice. If a man called Ea-nāṣir offers you a deal, run.',
      choices: [{ label: 'Who is Ea-nāṣir?', reply: 'The finest copper merchant in Ur, according to Ea-nāṣir. Ask old Nanni, west along the road. She has OPINIONS.' },
        { label: 'Got it.', reply: 'Good. Oh, and mind the goat.' }] },
    { text: 'Nanni lives west along the road. The market is north. Ea-nāṣir\'s shop is north of that. Follow the smell of disappointment.' },
  ] },
  { x: 29, y: 58, char: C.SIGN, dir: 0, name: 'Sign', scenes: [
    { text: '@:UR · MERCHANT QUARTER\nNorth: the market, and Ea-nāṣir\'s Fine Copper. West: Nanni\'s house and the river. East: the court.\n\n@:Scratched underneath, in a shaky hand: "fine" my foot.' },
  ] },
  { x: 11, y: 50, char: C.NANNI, dir: 0, name: 'Nanni', portrait: true, scenes: [
    { need: 'ending-penpals', text: 'Ea-nāṣir and I write to each other now. Polite letters. Mostly polite.\n\nHe signs them "your humble copper man". Humble! Ha! I keep every one of them.' },
    { need: 'ending-law', text: 'The judge made him pay me double. I bought a second goat.\n\nDo not tell the first goat.' },
    { need: 'ending-fine', text: 'Real copper! It isn\'t even green! I am going to make a pot. A pot that does not crumble when you look at it. What a time to be alive.' },
    { need: 'ending-scam', text: 'I have nothing to say to you.\n\n...I have one thing to say to you. It is on this tablet. It is forty lines long.' },
    { need: 'partner, slag-crate', without: 'ended', take: 'slag-crate', give: 'ending-scam, ended',
      text: 'Is that my copper? Finally! Let me see...\n\nIt\'s green. Copper is not supposed to be green.\n\nThat seal on your belt. "Ea-nāṣir & Partner". PARTNER?\n\n@:Nanni writes a tablet about you on the spot. It is very long. Archaeologists will find it in four thousand years.' },
    { need: 'fine-copper, apology-letter', without: 'ended', take: 'fine-copper, apology-letter', give: 'ending-penpals, ended',
      text: 'Real copper! And what is this? A letter. From HIM.\n\n"Dear Nanni. I have read every one of your letters. Several times. They are the only letters I ever get."\n\n...Oh, you foolish man. Well. I suppose I could write back.' },
    { need: 'fine-copper, route-law', without: 'ended', take: 'fine-copper', give: 'ending-law, ended',
      text: 'The court ruled for me? Double, in real copper? And he can never sell copper in Ur again?\n\nFour thousand years from now, people will still be talking about this. I just know it.' },
    { need: 'fine-copper', without: 'ended', take: 'fine-copper', give: 'ending-fine, ended',
      text: 'Is that... real copper? It shines! It doesn\'t crumble! It doesn\'t smell like a swamp!\n\nYou did it. You actually did it. Come here, you wonderful messenger. No, not a hug. Here is a handshake. A firm one.' },
    { without: 'quest', give: 'tablet, quest',
      text: 'Oh! A new face. Are you a messenger? You have messenger legs.\n\nListen. I paid Ea-nāṣir good silver for fine copper. What did his man bring me? Lumps. Green, crumbly lumps.\n\n@:Behind her, a goat looks offended on the lumps\' behalf.\n\n@Nanni:I have sent him tablet after tablet. He ignores me. So YOU will carry my newest complaint, and you will not leave his shop until he makes it right.',
      choices: [{ label: 'I\'ll get your copper back.', reply: 'Good. Be firm. He will flatter you. He once told me my complaint was "beautifully written". It WAS. That is not the point.' },
        { label: 'Why me?', reply: 'Because everyone else in Ur has already been cheated by him and refuses to go back. You are fresh. Uncheated. Go.' }] },
    { need: 'quest', without: 'tablet', repeat: true, give: 'tablet',
      text: 'You lost the tablet? Or did the goat eat it. The goat ate it, didn\'t it.\n\nNo matter. I made copies. I am always prepared to complain.' },
    { text: 'Well? Is my copper here? No? Then why are YOU here? Shoo. Go and be firm.',
      choices: [{ label: 'Any advice?', reply: 'They say he never throws a single letter away. A man who keeps his complaints is a man with something to hide. Or a very big shelf.' },
        { label: 'The shop is locked.', reply: 'Of course it is. His apprentice guards the door. The boy is always hungry. Ea-nāṣir pays him in slag.' }] },
  ] },
  { x: 14, y: 51, char: C.GOAT, dir: 2, name: 'Big Barley', scenes: [
    { need: 'route-scam', text: '@:Big Barley turns its back on you. Even the goat knows.' },
    { need: 'tablet', without: 'ended', repeat: true, text: '@:Big Barley stares at your tablet with a deep and ancient hunger.',
      choices: [{ label: 'Feed it the tablet', take: 'tablet', reply: '@:Crunch. Big Barley eats the complaint, one sentence at a time. It seems to agree with every word.\n\n@:Nanni will have to write another one.' },
        { label: 'Pet the goat', reply: '@:Big Barley allows it. Barely.' }] },
    { text: '@:This is Big Barley. It has eaten three of Nanni\'s complaints and one of her sandals.',
      choices: [{ label: 'Pet the goat', reply: '@:Big Barley allows it. Barely.' }] },
  ] },
  { x: 3, y: 30, char: C.PUZUR, dir: 3, name: 'Puzur', scenes: [
    { need: 'ended', text: 'News travels fast on the river. Faster than my boat. Admittedly, most things are faster than my boat.' },
    { without: 'reeds-given', text: 'Ahoy. Puzur, ferryman. I take people across the river. Mostly I sit here and watch the reeds grow.\n\nYou want reeds? Everyone wants reeds. Answer my riddle and they\'re yours.',
      choices: [{ label: 'Ask the riddle.', reply: '', goto: 4 }, { label: 'Not now.', reply: 'The river can wait. The river is very good at waiting.' }] },
    { text: 'Belti the baker burns reeds in her oven. Best date cakes in Ur. I\'d trade my boat for one. Not really. Maybe.' },
    { text: 'I am bought by weight and sold by lies. I am green when I ought to shine. What am I?',
      choices: [{ label: 'Ea-nāṣir\'s copper.', give: 'reed-bundle, reeds-given', reply: 'Ha! Correct! Everyone in Ur knows that one. Take your reeds, and give my regards to the oven.' },
        { label: 'A frog.', reply: 'A frog is not sold by lies. A frog is honest. Try again.', goto: 4 },
        { label: 'A cucumber.', reply: '...No. But I like the way you think. Again.', goto: 4 }] },
  ] },
  { x: 25, y: 31, char: C.BELTI, dir: 0, name: 'Belti', scenes: [
    { need: 'ended', text: 'Business is booming since all the excitement. Everyone wants a "scandal cake". It\'s a date cake. I just call it that now.' },
    { need: 'reed-bundle', without: 'cake-given', take: 'reed-bundle', give: 'date-cake, cake-given',
      text: 'Reeds! For my oven! Oh, you angel.\n\n@:The oven roars back to life. Belti works fast.\n\n@Belti:Here. A date cake, fresh from the fire. Careful, it\'s hot. And sticky. And perfect.' },
    { without: 'cake-given', text: 'Welcome to Belti\'s! Date cakes, barley bread, gossip. My oven has gone cold, though. No reeds to burn.\n\nOld Puzur by the river has bundles, if you can stand his riddles.',
      choices: [{ label: 'Can I buy a cake?', reply: 'With what? Copper? Ha! No. Bring me reeds and I\'ll bake you one.' },
        { label: 'Gossip, please.', reply: 'Ea-nāṣir told Shuma his copper was "rustic". Rustic! It was a rock with some green on it.' }] },
    { text: 'How was the cake? Don\'t answer. I know it was perfect.' },
  ] },
  { x: 34, y: 20, char: C.ARBI, dir: 0, name: 'Arbi', scenes: [
    { need: 'route-scam', text: 'Partner! I mean, sir. Do you need me to carry more crates? Please say no.' },
    { need: 'ended', text: 'The master says I\'m to be paid in real copper now. I don\'t know what to do with all this not-slag.' },
    { need: 'date-cake', without: 'shop-pass', take: 'date-cake', give: 'shop-pass',
      text: 'Is that a date cake? From BELTI? I haven\'t eaten anything that wasn\'t technically metal in weeks.\n\n@:Arbi eats it in one bite.\n\n@Arbi:Here, a visitor token. The door opens for it. Don\'t tell the master it was me.' },
    { without: 'shop-pass', text: 'Halt! Master Ea-nāṣir is not receiving visitors. Or complaints. Or daylight.\n\n@:His stomach growls like an angry ox.',
      choices: [{ label: 'Let me in.', reply: 'I can\'t. I\'d lose my job. It pays terribly, but it\'s mine.' },
        { label: 'You sound hungry.', reply: 'Hungry? Me? I had a lovely bowl of slag for breakfast.\n\n...Oh, gods. I would do anything for a date cake.' }] },
    { text: 'Go on in. Good luck. He\'s in a mood. He\'s always in a mood.' },
  ] },
  { x: 30, y: 35, char: C.SHUMA, dir: 3, name: 'Shuma', scenes: [
    { need: 'ended', text: 'They say Ea-nāṣir has changed. I bit my new copper to check. Still copper. I keep biting it anyway.' },
    { need: 'wet-clay', without: 'witness-list', take: 'wet-clay', give: 'witness-list',
      text: 'Clay! Wet, beautiful clay! Give it here.\n\n@:Shuma presses it flat and writes, fast and furious. Customers from all over the market queue up to sign. One of them is crying. One of them is a goat.\n\n@Shuma:There. The Statement of the Wronged. Show him THAT.' },
    { without: 'witness-list', text: 'Don\'t talk to me about copper. I ordered forty ingots from Ea-nāṣir. I got forty disappointments.\n\nI\'d write a complaint, but Kudu charges a fortune for clay, and I spent all my silver on, oh yes, COPPER.',
      choices: [{ label: 'What about a group complaint?', reply: 'Ha! Get me clay, and I\'ll get every cheated customer in this market to sign it. There are a LOT of us.' },
        { label: 'Calm down.', reply: 'I AM calm. This is my calm voice. You should hear my copper voice.' }] },
    { text: 'Go. Show him the statement. Watch his face. Then come back and tell me about his face.' },
  ] },
  { x: 39, y: 31, char: C.KUDU, dir: 0, name: 'Kudu', scenes: [
    { need: 'ended', text: 'I\'m writing all of this down. For history. Someone, someday, will care about a copper dispute in Ur. I can feel it.' },
    { without: 'clay-given', text: 'Kudu, scribe. Contracts, letters, curses, receipts. You need something written? Clay costs extra.',
      choices: [{ label: 'Clay for a complaint about Ea-nāṣir?', need: 'quest', give: 'wet-clay, clay-given',
        reply: 'About Ea-nāṣir? Free. Take it. Take two. No, one. Clay is expensive.\n\nI\'ve written ninety complaints about that man this year. My hand hurts.' },
        { label: 'Strangest thing you\'ve written?', reply: 'A love letter from a man to his own ox. It was very moving. The ox did not reply.' }] },
    { text: 'May your contracts be fair and your copper be copper.' },
  ] },
  { x: 46, y: 10, char: C.INGOT, dir: 0, name: 'Ingot #47', show: { without: 'slag-sample' }, scenes: [
    { text: 'Oh. Hello. Don\'t look at me. I\'m hideous.\n\nI was sold as Fine Copper, grade one. I am, at best, forty percent rock. The rest is mostly feelings.\n\nThey threw me out here with the other mistakes.',
      choices: [{ label: 'Come with me. You\'re evidence.', give: 'slag-sample', reply: 'Evidence? Me? I\'ve never been anything before. Except a disappointment.\n\nLet\'s go!' },
        { label: 'You\'re fine the way you are.', reply: '...Nobody has ever said that to me before. I\'m still mostly rock, though.' }] },
  ] },
  { x: 37, y: 8, char: C.SHELF, dir: 0, name: 'Shelf of complaints', scenes: [
    { without: 'archive', give: 'archive', text: '@:A tall shelf, packed with clay tablets. Hundreds of them.\n\n@:You read one. A complaint about copper. Another: a complaint about copper. Another: a complaint about copper, with a drawing of a sad face.\n\n@:Ea-nāṣir has kept every complaint anyone ever sent him. On a shelf. In his own shop.' },
    { text: '@:The Shelf of Complaints. Someone has dusted it. Lovingly.' },
  ] },
  { x: 32, y: 11, char: C.EA, dir: 0, name: 'Ea-nāṣir', portrait: true, show: { without: 'accused' }, scenes: [
    { need: 'route-scam', text: 'Partner! Did you deliver the shipment? Wonderful. Our customers are so loyal. They keep writing to us.' },
    { need: 'route-mercy', text: 'I have a new shop policy. I call it "giving people what they paid for". Revolutionary. My accountant fainted.' },
    { need: 'pressure x3', text: 'Stop! Stop showing me things!\n\n@:Ea-nāṣir sits down heavily on a crate of copper. The crate makes a sad, crumbly noise.\n\n@Ea-nāṣir:Fine. FINE. The copper is bad. It has always been bad. What do you want?',
      choices: [{ label: 'Give Nanni real copper. Today.', without: 'p-archive', give: 'fine-copper, route-mercy',
        reply: 'Real copper. From the back room. The good stuff, which I keep for... for no one, actually.\n\nTake it. Tell her... tell her nothing. Just take it.' },
        { label: 'Real copper, and a real apology.', need: 'p-archive', give: 'fine-copper, apology-letter, route-mercy',
          reply: '@:He fetches real copper from the back room. Then he writes, for a long time, and hands you a tablet.\n\n@Ea-nāṣir:Don\'t read it. ...You\'re going to read it. Fine.' },
        { label: 'You\'re coming to the judge.', give: 'accused',
          reply: 'The JUDGE? Gimil? He hates me. He bought copper from me once.\n\n...Fine. I\'ll be at the court, east of the market. Wearing my most honest robe.' },
        { label: '...What\'s my cut?', give: 'partner-seal, slag-crate, partner, route-scam',
          reply: 'Oho! Now THAT is a business mind! Partner! Take my second-best seal, and a crate of our finest product for our dear customer Nanni. She\'ll never know.\n\n@:She will absolutely know.' }] },
    { need: 'met-ea', text: 'Back again? You\'re not buying, are you. Then you\'re complaining. Go on, then. Show me what you\'ve got.',
      choices: [{ label: 'Nanni\'s complaint tablet.', need: 'tablet', without: 'p-tablet', give: 'p-tablet, pressure', goto: -1,
        reply: 'Ah, Nanni. Her handwriting is exquisite. Her tone, less so. "Who do you think I am, to be treated like this?" So dramatic.\n\n@:His left eye twitches. It\'s working.' },
        { label: 'Show him Ingot #47.', need: 'slag-sample', without: 'p-slag', give: 'p-slag, pressure', goto: -1,
          reply: '@Ingot #47:Hi, Dad.\n\n@Ea-nāṣir:That is NOT my ingot. I have never seen that ingot. That ingot is... rustic.\n\n@Ingot #47:I\'m forty percent rock.\n\n@:Ea-nāṣir is sweating.' },
        { label: 'The Statement of the Wronged.', need: 'witness-list', without: 'p-witness', give: 'p-witness, pressure', goto: -1,
          reply: 'Forty-two signatures? Forty-THREE? Who signed as "a goat"? Why is there a hoofprint?\n\n@:He is starting to look very small for such a big robe.' },
        { label: 'You kept every complaint.', need: 'archive', without: 'p-archive', give: 'p-archive, pressure', goto: -1,
          reply: 'You READ them? Those are private! Those are...\n\n...Nobody else writes to me, you know. Only angry customers. At least they write.\n\n@:For a moment he looks less like a swindler and more like a lonely man with a very big shelf.' },
        { label: 'Never mind.', reply: 'Never mind! My two favourite words. Come back when you have something. You won\'t. But do come back.' }] },
    { give: 'met-ea', text: 'Welcome, welcome! Ea-nāṣir, Fine Copper, finest in all of Ur! Possibly in all of Dilmun!\n\nYou\'re not a customer, are you. You have the look. The complaining look.',
      choices: [{ label: 'I\'m here for Nanni.', goto: 4, reply: 'Nanni! Lovely woman. Writes beautifully. Never stops. Listen: my copper is fine. Everyone says so. I say so. That\'s everyone.\n\nIf you want to argue, you will need more than one old woman\'s tablet.' },
        { label: 'Nice shop.', reply: 'Thank you! The walls are mud. The floor is mud. The copper is... copper. Mostly.' }] },
  ] },
  { x: 53, y: 31, char: C.GIMIL, dir: 0, name: 'Gimil', portrait: true, scenes: [
    { need: 'route-law', text: 'Justice is served. Lukewarm, but served. Go and tell Nanni.' },
    { need: 'accused', give: 'fine-copper, route-law',
      text: 'The court of Ur is in session. Ea-nāṣir, you are accused of selling copper that is, and I quote the evidence, "forty percent rock".\n\n@Ea-nāṣir:ALLEGEDLY rock.\n\n@Gimil:I bought copper from you once. My door hinge fell off. I\'m not even angry. I\'m impressed.\n\nGuilty. You will pay Nanni double, in real copper, and never sell copper in Ur again.' },
    { text: 'This is the court of Ur. We judge disputes over land, grain, oxen and, more and more, copper. Mostly copper.',
      choices: [{ label: 'Can you arrest Ea-nāṣir?', reply: 'Not without a case. Take your evidence to him first. If he admits it, bring him to me.' }] },
  ] },
  { x: 55, y: 33, char: C.EA, dir: 2, name: 'Ea-nāṣir', portrait: true, show: { need: 'accused' }, scenes: [
    { need: 'route-law', text: 'Banned. From copper. Me!\n\nI\'m thinking of going into tin. Nobody checks tin.' },
    { text: 'Is it hot in here? It\'s hot in here. Is the judge looking at me? Don\'t look at me.' },
  ] },
];

// ---------- The map ----------
const at = (x, y) => y * SIZE + x;
function eaNasirPlot() {
  const d = blankPlot(); d.tiles = tiles(); d.chars = chars(); d.items = items();
  const set = (layer, x, y, id) => { if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) d[layer][at(x, y)] = id; };
  const rect = (layer, x0, y0, x1, y1, id) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(layer, x, y, id); };
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) set('ground', x, y, h(x, y, 9) < 5 ? T.PEBBLES : T.SAND);
  // The river (west) with a reed bank and Puzur's dock.
  rect('ground', 0, 0, 4, SIZE - 1, T.WATER); rect('objects', 5, 0, 5, SIZE - 1, T.REEDS);
  rect('ground', 2, 29, 6, 31, T.DOCK); rect('objects', 5, 29, 5, 31, 0);
  // City walls: north and east, and the south wall with the city gate behind the spawn point.
  rect('objects', 6, 0, SIZE - 1, 0, T.WALLTOP); rect('objects', 6, 1, SIZE - 1, 1, T.WALL);
  rect('objects', SIZE - 2, 2, SIZE - 1, SIZE - 1, T.WALLTOP);
  rect('objects', 6, 61, SIZE - 3, 61, T.WALLTOP); rect('objects', 6, 62, SIZE - 3, 63, T.WALL); rect('objects', 31, 62, 33, 63, T.GATE);
  // Roads: south gate to the market, the market to the shop, west to Nanni's and to the dock.
  rect('ground', 31, 42, 33, 60, T.ROAD); rect('ground', 31, 20, 33, 27, T.ROAD);
  rect('ground', 11, 53, 31, 53, T.ROAD); rect('ground', 11, 51, 11, 53, T.ROAD); rect('ground', 7, 30, 20, 30, T.ROAD);
  rect('ground', 44, 34, 48, 34, T.ROAD);
  // The market square: fired brick, two stalls with awnings, a well, pots.
  rect('ground', 21, 28, 43, 41, T.FLOOR);
  for (const x0 of [23, 37]) { set('above', x0, 29, T.AWNING); rect('above', x0 + 1, 29, x0 + 3, 29, T.AWNING + 1); set('above', x0 + 4, 29, T.AWNING + 2);
    rect('objects', x0, 30, x0 + 4, 30, x0 === 23 ? T.BREAD : T.TABLETS); }
  set('objects', 32, 34, T.WELL);
  for (const [x, y] of [[21, 28], [43, 28], [21, 41], [43, 41], [28, 39]]) set('objects', x, y, T.POTS);
  // Ea-nāṣir's shop: mudbrick walls, an open top so you can see in, a door that opens for the visitor token.
  rect('objects', 24, 4, 40, 4, T.WALLTOP); rect('objects', 24, 5, 40, 5, T.WALL);
  rect('objects', 24, 6, 24, 19, T.WALLTOP); rect('objects', 40, 6, 40, 19, T.WALLTOP); rect('objects', 25, 19, 39, 19, T.WALL);
  set('objects', 32, 19, T.SHOPDOOR);
  rect('ground', 25, 6, 39, 18, T.FLOOR); rect('ground', 30, 13, 34, 16, T.RUG);
  for (const x of [26, 27, 28, 29, 34, 35, 36]) set('objects', x, 6, T.CRATE);
  set('objects', 25, 6, T.POTS); set('objects', 39, 6, T.POTS); set('objects', 26, 17, T.CRATE); set('objects', 38, 17, T.CRATE);
  // The scrap heap behind the shop, where Ingot #47 was thrown out.
  for (const [x, y] of [[43, 7], [44, 7], [48, 8], [43, 11], [49, 11], [45, 13], [47, 13]]) set('objects', x, y, T.SCRAP);
  // Nanni's house: a flat roof edge (walk behind it), mudbrick walls, a door. Big Barley is tethered by the fence.
  rect('above', 7, 45, 15, 45, T.ROOF); rect('objects', 7, 46, 15, 46, T.WALLTOP); rect('objects', 7, 47, 15, 49, T.WALL); set('objects', 11, 49, T.DOOR);
  for (const [x, y] of [[13, 52], [15, 52], [16, 51], [16, 50]]) set('objects', x, y, T.FENCE);
  set('objects', 8, 50, T.POTS);
  // The court of Ur: glazed floor, steps, two pillars.
  rect('ground', 49, 29, 57, 35, T.GLAZED); rect('ground', 49, 36, 57, 36, T.STEPS);
  for (const x of [49, 57]) { set('objects', x, 31, T.PILLAR); set('above', x, 30, T.PILLAR_TOP); }
  // Date palms (base at x, y and x + 1, y; crown on the above layer).
  for (const [x, y] of [[8, 10], [15, 22], [9, 37], [17, 42], [7, 57], [44, 22], [55, 18], [51, 45], [57, 53], [40, 51], [22, 57], [46, 58], [14, 6], [52, 6], [25, 47], [37, 46]]) {
    set('above', x, y - 1, T.PALM); set('above', x + 1, y - 1, T.PALM + 1); set('objects', x, y, T.PALM + 2); set('objects', x + 1, y, T.PALM + 3);
  }
  d.spawn = { x: 32, y: 59 };
  d.npcs = story().map(n => {
    for (const s of n.scenes) for (const t of [s.text, ...(s.choices || []).map(c => c.reply)]) if (t && t.length > TEXT) throw new Error(`Story text too long (${t.length}) for ${n.name}: ${t.slice(0, 40)}`);
    const c = cleanNpc(n); if (!c) throw new Error('Bad NPC ' + n.name); return c;
  });
  return d;
}
module.exports = { eaNasirPlot, ENDED };
