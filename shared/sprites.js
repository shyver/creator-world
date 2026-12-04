// Original character art (drawn for this project, not taken from any game). Characters are assembled from parts:
// head, outfit (torso + legs), arms, a hair style and accessories, each drawn as role letters on a 16x32 grid.
// Roles map to colour slots, so each preset only picks colours from the master palette in shared/rules.js.
// A character has 12 frames of 16x32: [down, up, left, right] x [stand, step A, step B]. Right is left mirrored.
const ROLES = 'osSehHcCpbaAwrm'; // slot 1..15
const ROLE_NAMES = ['outline', 'skin', 'skin shade', 'eyes', 'hair', 'hair light', 'top', 'top shade', 'bottoms', 'shoes',
  'accessory', 'accessory shade', 'white', 'blush', 'extra'];
const T = rows => rows.map(r => { if (r.length !== 16) throw new Error('Bad sprite row (' + r.length + '): ' + r); return r; });
const flipRow = r => [...r].reverse().join('');
const fr = mid => '...o' + mid + 'o...'; // front torso row, 8 inner pixels (cols 4-11)
const sd = mid => '....o' + mid + 'o....'; // side torso row, 6 inner pixels (cols 5-10)
// Chibi proportions: a big head over a short body. Layout (rows): hair from 10, head 12-23 (eyes 18-20, mouth 21),
// torso 24-27 (belt 27), legs 28-29, shoes 30-31. Everything sits on the bottom of the 16x32 frame.
const LAYOUT = { head: 12, eyes: 18, nose: 20, shoulder: 24, legs: 28 };
const blank = () => Array.from({ length: 32 }, () => Array(16).fill('.'));
const stamp = (g, y0, rows) => rows.forEach((r, dy) => [...r].forEach((ch, x) => { if (ch !== '.') g[y0 + dy][x] = ch; }));

// Heads: 3-row eyes with a highlight, ears, blush and a small mouth. [down, up, left]
const skull = ['....oooooooo....', '...osssssssso...', '..osssssssssso..', '.osssssssssssso.', '.osssssssssssso.', '.osssssssssssso.'];
const jaw = ['..osssssssssso..', '...oooooooooo...'];
const head = [
  T([...skull, 'oSsseesssseessSo', 'oSsswessssewssSo', '.orseesssseesro.', '.osssssSSssssso.', ...jaw]),
  T([...skull, 'oSssssssssssssSo', 'oSssssssssssssSo', '.osssssssssssso.', '.osssssssssssso.', ...jaw]),
  T([...skull, '.oeesssssSSssso.', '.owesssssSSssso.', '.oeersssssSssso.', '.oSssssssssssso.', ...jaw]),
];

// Outfits: torso rows 18-22 for [down, up, left].
const TORSO = {
  tee: [['cccSSccc', 'cccccccc', 'CccccccC', 'bbbwwbbb'].map(fr), ['cccccccc', 'cccccccc', 'CccccccC', 'bbbbbbbb'].map(fr),
        ['SScccc', 'ccCccc', 'cccccC', 'bwbbbb'].map(sd)],
  jacket: [['ccwSSwcc', 'ccwwwwcc', 'CcwwwwcC', 'CCppppCC'].map(fr), ['cccccccc', 'cccCCccc', 'CccccccC', 'CCCCCCCC'].map(fr),
           ['Swcccc', 'wwcCcc', 'wwcccC', 'CCCCCC'].map(sd)],
  overalls: [['cpcSScpc', 'cppppppc', 'CpwppwpC', 'pppppppp'].map(fr), ['cpccccpc', 'cppccppc', 'CppppppC', 'pppppppp'].map(fr),
             ['SScpcc', 'pppppc', 'pwpppC', 'pppppp'].map(sd)],
  dress: [['cccSSccc', 'cccccccc', 'aaaaaaaa', 'cccccccc'].map(fr), ['cccccccc', 'cccccccc', 'aaaaaaaa', 'cccccccc'].map(fr),
          ['SScccc', 'ccCccc', 'aaaaaa', 'cccccc'].map(sd)],
};
// Legs: rows 28-31, short and stubby. Front/back step by lifting one foot; the side view strides.
const legRows = toe => T([fr('pppppppp'), fr('pppooppp'), toe, '..oooooooooooo..']);
const PANTS = {
  front: legRows('..obwbboobbwbo..'), back: legRows('..obbbboobbbbo..'),
  side: [T(['....oppppppo....', '.....oppppo.....', '....obwbbbo.....', '....ooooooo.....']),
         T(['...oppppoppo....', '..oppo...oppo...', '.obwbo....obbo..', '.ooooo....oooo..']), // stride: front foot out, back foot pushing off
         T(['....oppppppo....', '.....oppppoobo..', '....obwbbbooo...', '....ooooooo.....'])], // passing: back foot tucked up
};
const SKIRT = {
  front: T(['.oCcCcCcCcCcCco.', '..oooooooooooo..', '...obwbo.obwbo..', '...ooooo.ooooo..']),
  side: [T(['..oCcCcCcCcCco..', '...oooooooooo...', '....obwbbo......', '....oooooo......']),
         T(['..oCcCcCcCcCco..', '...oooooooooo...', '..obwbo..obbo...', '..ooooo..oooo...']),
         T(['..oCcCcCcCcCco..', '...oooooooooo...', '....obwbboobo...', '....ooooooooo...'])],
};
function lift(rows, left) { // one foot (cols 0-7 or 8-15) comes up a pixel
  const g = rows.map(r => [...r]), [a, b] = left ? [0, 8] : [8, 16];
  for (let y = 1; y < g.length - 1; y++) for (let x = a; x < b; x++) g[y][x] = g[y + 1][x];
  for (let x = a; x < b; x++) g[g.length - 1][x] = '.';
  return g.map(r => r.join(''));
}
function legs(look, dir, f) {
  const set = look.top === 'dress' ? SKIRT : PANTS;
  if (dir === 2) return set.side[f];
  const base = dir === 1 && set.back ? set.back : set.front;
  return f === 0 ? base : lift(base, f === 1); // running: one foot off the ground
}
// Arms. Front: sleeve, forearm of n rows (longer = swung forward), 2x2 hand. Side: stand, forward, back.
function frontArms(l, r) { // short arms, 2x2 hands at the hips. n = -1: pumped up by the chest; n = 1: swung down a pixel
  const arm = n => n < 0 ? ['..oc', 'osso', 'osso', '.oo.'] : ['..oc', '.occ', ...Array(n).fill('.oso'), 'osso', 'osso', '.oo.'];
  const L = arm(l), R = arm(r), rows = [];
  for (let i = 0; i < Math.max(L.length, R.length); i++) rows.push((L[i] || '....') + '........' + flipRow(R[i] || '....'));
  return rows;
}
const sideArms = [ // stand, then running: one hand forward, the other back
  T(['......oCco......', '......oCco......', '......osso......', '......osso......', '.......oo.......']),
  T(['......oCco......', '.....oCco.......', '....osso........', '....osso........', '.....oo.........']),
  T(['......oCco......', '.......oCco.....', '........osso....', '........osso....', '.........oo.....']),
];
const arms = (dir, f) => dir < 2 ? frontArms(...[[0, 0], [-1, 1], [1, -1]][dir === 1 ? [0, 2, 1][f] : f]) : sideArms[f];

// Hair styles: [down, up, left], each [startRow, rows]. '.' keeps what is underneath. Rows 10-16 are the crown.
const TOP = ['.....oooooo.....', '...oohhhHHhoo...', '..ohhhhhhHHhho..', '.ohhhhhhhhhHhho.', '.ohhhhhhhhhhhho.', 'ohhhhhhhhhhhhhho', 'ohhhhhhhhhhhhhho'];
const TOPB = ['.....oooooo.....', '...oohhhhhhoo...', '..ohhhHHhhhhho..', '.ohhhHHHhhhhhho.', '.ohhhhhhhhhhhho.', 'ohhhhhhhhhhhhhho', 'ohhhhhhhhhhhhhho'];
const TOPL = ['.....oooooo.....', '...oohhhHHhoo...', '..ohhhhHHhhhho..', '.ohhhhHHhhhhhho.', '.ohhhhhhhhhhhho.', 'ohhhhhhhhhhhhhho', 'ohhhhhhhhhhhhhho'];
const BACK = n => Array(n).fill('ohhhhhhhhhhhhhho');
const BANGS = 'ohh.hhh..hhh.hho', BANGSL = 'o.h.hhhhhhhhhhho';
const hairs = {
  short: [[10, T([...TOP, BANGS, 'oh............ho', 'oh............ho'])],
          [10, T([...TOPB, ...BACK(4), '.ohhhhhhhhhhhho.', '..ohhhhhhhhhho..'])],
          [10, T([...TOPL, BANGSL, '...........ohhho', '...........ohhho', '............ohho', '.............oo.'])]],
  long: [[10, T([...TOP, BANGS, 'oh............ho', 'oh............ho', ...Array(4).fill('ohh..........hho'), '.oo..........oo.'])],
         [10, T([...TOPB, ...BACK(7), 'ohhhhhHhhhhhhhho', '.oooooooooooooo.'])],
         [10, T([...TOPL, BANGSL, ...Array(7).fill('..........ohhhho'), '...........oooo.'])]],
  bob: [[10, T([...TOP, 'ohhoooooooooohho', 'ohh..........hho', 'ohh..........hho', 'ohh..........hho', 'ohhh........hhho', '.ooo........ooo.'])],
        [10, T([...TOPB, ...BACK(6), '.ohhhhhhhhhhhho.', '..oooooooooooo..'])],
        [10, T([...TOPL, '.ooooohhhhhhhhho', ...Array(4).fill('.........ohhhhho'), '..........ooooo.'])]],
  ponytail: [[10, T([...TOP, BANGS, 'oh............ho', 'oh............ho'])],
             [10, T([...TOPB, ...BACK(3), '.ohhhhhaahhhhho.', '..ohhhoaaohhho..', '.....ohhhho.....', '.....ohHhho.....', '.....ohHhho.....',
                    '.....ohhhho.....', '......ohho......', '.......oo.......'])],
             [10, T([...TOPL, BANGSL, '...........ohhho', '..........oaahho', '..........ohhhho', '...........ohHho', '...........ohhho',
                    '............ohho', '............ohho', '.............oo.'])]],
  none: [[0, []], [0, []], [0, []]],
};
hairs.spiky = hairs.short;
// Spikes poke up out of the crown (rows 8-11).
const SPIKES = [[3, 6, 9, 12], [3, 6, 9, 12], [4, 7, 10, 13]];
function spikes(g, dir) {
  for (const x of SPIKES[dir]) {
    g[8][x] = 'o'; g[9][x - 1] = 'o'; g[9][x] = 'h'; g[9][x + 1] = 'o';
    for (const dx of [-1, 1]) g[10][x + dx] = g[10][x + dx] === '.' ? 'o' : 'h';
    g[10][x] = 'h'; g[11][x] = 'H';
  }
}

// Accessories: [down, up, left], each [startRow, rows] or null.
const ACC = {
  cap: [
    [9, T(['....oooooooo....', '...oaaaaaaaao...', '..oaaaawwaaaao..', '.oaaaaaaaaaaaao.', '.oaaaaaaaaaaaao.', 'oAAAAAAAAAAAAAAo', 'oooooooooooooooo'])],
    [9, T(['....oooooooo....', '...oaaaaaaaao...', '..oaaaaaaaaaao..', '.oaaaaaaaaaaaao.', '.oaaaaaaaaaaaao.', 'oaaaaaAAAAaaaaao', 'oooooooooooooooo'])],
    [9, T(['.....oooooooo...', '....oaaaaaaaao..', '...oaawwaaaaaao.', '..oaaaaaaaaaaaao', '..oaaaaaaaaaaaao', 'oAAAAAAaaaaaaaao', 'oooooooooooooooo'])],
  ],
  glasses: [
    [17, T(['...mmmm..mmmm...', '...m..mmmm..m...', '...m..m..m..m...', '...m..m..m..m...', '...mmmm..mmmm...'])],
    null,
    [17, T(['.mmmm...........', '.m..mmmmm.......', '.m..m...........', '.m..m...........', '.mmmm...........'])],
  ],
  bow: [
    [9, T(['.........oo..oo.', '........oaaooaao', '........oaaAAaao', '........oaaooaao', '.........oo..oo.'])],
    [9, T(['.oo..oo.........', 'oaaooaao........', 'oaaAAaao........', 'oaaooaao........', '.oo..oo.........'])],
    [9, T(['........oo..oo..', '.......oaaooaao.', '.......oaaAAaao.', '.......oaaooaao.', '........oo..oo..'])],
  ],
  flower: [
    [11, T(['...........oo...', '..........oaao..', '.........oamAao.', '..........oaao..', '...........oo...'])],
    [11, T(['...oo...........', '..oaao..........', '.oaAmao.........', '..oaao..........', '...oo...........'])],
    [11, T(['.........oo.....', '........oaao....', '.......oamAao...', '........oaao....', '.........oo.....'])],
  ],
  headband: [
    [15, T(['oaaaaaaaaaaaaaao', 'oAAAAAAAAAAAAAAo'])],
    [15, T(['oaaaaaaaaaaaaaao', 'oAAAAAaAAaAAAAAo', '......oaao......', '.....oaAoaAo....', '.....oo..oo.....'])],
    [15, T(['oaaaaaaaaaaaaaao', 'oAAAAAAAAAAAAaAo', '............oaao', '............oaAo', '.............oo.'])],
  ],
  scarf: [
    [23, T(['..oaaaaaaaaaao..', '..oAaaaaaaaaAo..', '....oaAo........', '.....oo.........'])],
    [23, T(['..oaaaaaaaaaao..', '..oAaaaaaaaaAo..'])],
    [23, T(['...oaaaaaaaao...', '...oAaaaaaaaAo..', '..........oaAo..', '...........oo...'])],
  ],
  backpack: [
    [24, T(['....A......A....', '....A......A....', '....A......A....'])],
    [23, T(['...oooooooooo...', '..oaaaaaaaaaao..', '..oaAwwAAwwAao..', '..oaaaaaaaaaao..', '..oAAAAAAAAAAo..', '...oooooooooo...'])],
    [24, T(['..........oooo..', '.........oaaaao.', '.........oaAAao.', '.........oAAAAo.', '..........oooo..'])],
  ],
  mustache: [
    [21, T(['....ohhhhhho....', '.....oo..oo.....'])],
    null,
    [21, T(['ohhhho..........', '.oo.............'])],
  ],
  // Worn backwards: the snapback strap (with a metal snap) faces forward, the brim hangs over the back of the head.
  capback: [
    [9, T(['....oooooooo....', '...oaaaaaaaao...', '..oaaaaaaaaaao..', '.oaaaaaaaaaaaao.', '.oaaaaoooaaaaao.', 'oAAAAohhhoAAAAAo', 'oAAAAAmmmAAAAAAo', 'oooooooooooooooo'])],
    [9, T(['....oooooooo....', '...oaaaaaaaao...', '..oaaaaaaaaaao..', '.oaaaaaaaaaaaao.', 'oaaaaaaaaaaaaaao', 'oAAAAAAAAAAAAAAo', 'oooooooooooooooo',
           '..oAAAAAAAAAAo..', '...oooooooooo...'])],
    [9, T(['....oooooooo....', '...oaaaaaaaao...', '..oaaaaaaaaaao..', '.oaaaaaaaaaaaao.', '.oaaaaaaaaaaaaoo', 'oaaaaaaaaAAAAAAo', 'oooooooooooooooo'])],
  ],
  goatee: [
    [21, T(['......h..h......', '......hhhh......', '.....ohhhho.....', '......oooo......'])],
    null,
    [21, T(['..h.............', '..ohh...........', '..ohho..........', '...oo...........'])],
  ],
  chain: [ // wallet chain looping from the belt to a back pocket
    [27, T(['.........m......', '..........m.....', '...........m....'])],
    [27, T(['......m.........', '.....m..........', '....m...........'])],
    [27, T(['.........m......', '..........m.....', '..........m.....'])],
  ],
  // Fox-folk parts: pointed ears (inner ear uses the blush role), a cream muzzle with a dark nose, and a bushy tail.
  ears: [
    [7, T(['..o..........o..', '..oo........oo..', '..oso......oso..', '..osro....orso..', '..osrroooorrso..', '...osssssssso...'])],
    [7, T(['..o..........o..', '..oo........oo..', '..oso......oso..', '..osSo....oSso..', '..osSSooooSSso..', '...osssssssso...'])],
    [7, T(['...........o....', '..........oo....', '.........oso....', '.........orso...', '....oooooorrso..', '...osssssssso...'])],
  ],
  muzzle: [
    [21, T(['....wwwoowww....', '...wwwwwwwwww...'])],
    null,
    [21, T(['owww............', '.owww...........'])],
  ],
  tail: [
    null,
    [25, T(['......oooo......', '.....ohhhho.....', '....ohhHHhho....', '.....ohHHho.....', '......oooo......'])],
    [24, T(['..........oo....', '.........ohho...', '..........ohhho.', '...........ohHHo', '............ooo.'])],
  ],
  // A full beard that hides the mouth and chin; 'hair' colours.
  beard: [
    [19, T(['.oh..........ho.', '.ohh........hho.', '.ohhhhhhhhhhhho.', '..ohhhHHHHhhho..', '...ohhhhhhhho...', '....ohhhhhho....', '.....oooooo.....'])],
    null,
    [19, T(['.oh.............', '.ohhh...........', '.ohhhhh.........', '..ohhhhho.......', '...ohhhho.......', '....oooo........'])],
  ],
};
const BEHIND = new Set(['backpack', 'tail']); // drawn behind the arms in the side view

// dir: 0 down, 1 up, 2 left. f: 0 stand, 1 step A, 2 step B. Returns 32 rows of role letters.
function compose(dir, f, look) {
  const g = blank();
  stamp(g, LAYOUT.head, head[dir]);
  stamp(g, LAYOUT.shoulder, TORSO[look.top || 'tee'][dir]);
  stamp(g, LAYOUT.legs, legs(look, dir, f));
  if (dir === 2) for (const a of look.acc) if (BEHIND.has(a)) stamp(g, ...ACC[a][2]);
  stamp(g, LAYOUT.shoulder, arms(dir, f));
  stamp(g, ...hairs[look.hair][dir]); if (look.hair === 'spiky') spikes(g, dir);
  for (const a of look.acc) { const part = ACC[a][dir]; if (part && !(dir === 2 && BEHIND.has(a))) stamp(g, ...part); }
  return g.map(r => r.join(''));
}
const toHex = rows => rows.map(r => [...r].map(ch => ch === '.' ? '0' : (ROLES.indexOf(ch) + 1).toString(16)).join(''));
function build(name, look, pal) {
  const frames = [];
  for (const dir of [0, 1, 2]) for (const f of [0, 1, 2]) frames.push(toHex(compose(dir, f, look)));
  for (const f of [0, 1, 2]) frames.push(frames[6 + f].map(flipRow)); // right = left mirrored
  return { name, pal, frames };
}
// pal: master palette index per role, in ROLES order:
//  o   s   S   e   h   H   c   C   p   b   a   A   w   r   m
const PRESETS = [
  build('Rowan', { hair: 'short', top: 'jacket', acc: ['cap'] }, [1, 22, 21, 16, 18, 19, 3, 25, 41, 16, 10, 9, 13, 27, 46]),
  build('Juniper', { hair: 'long', top: 'dress', acc: ['flower'] }, [1, 21, 20, 40, 40, 41, 8, 35, 9, 17, 27, 26, 13, 26, 32]),
  build('Sorrel', { hair: 'spiky', top: 'tee', acc: ['backpack'] }, [1, 22, 21, 16, 30, 31, 7, 8, 17, 16, 19, 18, 13, 27, 31]),
  build('Wren', { hair: 'ponytail', top: 'overalls', acc: ['bow'] }, [1, 22, 21, 16, 32, 33, 13, 14, 26, 25, 27, 26, 13, 28, 31]),
  build('Hazel', { hair: 'bob', top: 'tee', acc: ['scarf', 'glasses'] }, [1, 20, 19, 16, 17, 18, 45, 44, 46, 16, 31, 30, 13, 26, 46]),
  build('Elder Moss', { hair: 'short', top: 'jacket', acc: ['glasses', 'mustache'] }, [1, 21, 20, 16, 47, 13, 39, 40, 18, 16, 31, 30, 33, 26, 5]),
  build('Pip', { hair: 'spiky', top: 'tee', acc: ['headband'] }, [1, 19, 18, 16, 46, 15, 10, 9, 46, 3, 3, 25, 13, 26, 46]),
  build('Clover', { hair: 'bob', top: 'dress', acc: ['scarf'] }, [1, 22, 21, 16, 29, 30, 23, 47, 36, 17, 36, 35, 13, 27, 46]),
  // A late-90s skater/nu-metal look: backwards red snapback, goatee, black tee, baggy olive cargos, wallet chain.
  build('Riff', { hair: 'short', top: 'tee', acc: ['capback', 'goatee', 'chain'] }, [1, 22, 21, 16, 17, 18, 46, 15, 39, 16, 3, 25, 13, 27, 47]),
  // Fox-folk: 'skin' is the fur, 'hair' the tail, 'white' the muzzle and tail tip.
  build('Ember', { hair: 'none', top: 'tee', acc: ['ears', 'muzzle', 'scarf', 'tail'] }, [1, 31, 30, 16, 31, 23, 37, 36, 18, 16, 27, 26, 23, 28, 46]),
];
// Art from letters plus a legend {letter: master palette index}: returns { pal, rows } with rows as slot hex. '.' is transparent.
function fromLegend(rows, legend) {
  const keys = Object.keys(legend); if (keys.length > 15) throw new Error('Too many colours');
  const pal = [...keys.map(k => legend[k]), ...Array(15 - keys.length).fill(1)];
  return { pal, rows: rows.map(r => { if (r.length !== 16) throw new Error('Bad row: ' + r);
    return [...r].map(ch => { if (ch === '.') return '0'; const i = keys.indexOf(ch); if (i < 0) throw new Error('No colour for ' + ch); return (i + 1).toString(16); }).join(''); }) };
}
// A wooden signpost used as an NPC. All 12 frames are the same, so clients treat it as an object (no idle motion).
function signpost() {
  const { pal, rows } = fromLegend([...Array(14).fill('................'),
    '..oooooooooooo..', '.oWWWWWWWWWWWWo.', '.oWddddWdddddWo.', '.oWWWWWWWWWWWWo.', '.oWdddddWdddWWo.', '.oWWWWWWWWWWWWo.',
    '.owwwwwwwwwwwwo.', '..oooooppooooo..', ...Array(8).fill('......oppo......'), '.....oppppo.....', '.....oooooo.....'],
    { o: 1, W: 20, w: 19, d: 17, p: 18 });
  return { name: 'Signpost', pal, frames: Array(12).fill(rows) };
}
// Cats (16x16, original art). Roles: o outline, f fur, F stripes/shade, w white, p pink, e eyes.
// Poses: front (sitting, facing the viewer), back, side (left; right is mirrored) with a two-frame gallop, sleep, happy.
const fc = mid => '...o' + mid + 'o...', fb = mid => '..o' + mid + 'o..';
const CAT_ART = {
  front: T([...Array(3).fill('................'), '...o........o...', '...oo......oo...', '...opo....opo...', fc('fpoooopf'), fc('ffFffFff'),
    fc('feofFoef'), fc('fwwppwwf'), '....owwwwwwo....', fc('ffwwwwff'), fb('fffwwwwfff'), fb('fFfwwwwfFf'), fb('fffwwwwfff'), '..owwoooooowwo..']),
  back: T([...Array(3).fill('................'), '...o........o...', '...oo......oo...', '...ofo....ofo...', fc('ffooooff'), fc('ffFffFff'),
    fc('fFffffFf'), fc('ffFFFFff'), '....offffffo....', fc('ffffffff'), fb('fffFFFFfff'), fb('ffFffffFff'), fb('ffffffffff'), '..oooooooooooo..']),
  side: T([...Array(4).fill('................'), '............oo..', '.o..o......ofFo.', '.opfo......ofo..', 'offffo.....ofo..',
    'ofeofo.....ofo..', 'offfffoooooofo..', 'pwwfffFfFfFfffo.', '.owwffffffffffo.', '..owfffffffffffo', '..owwfffffffwwo.', '..owo.owo..owo..', '..ooo.ooo..ooo..']),
  sleep: T([...Array(8).fill('................'), '..o.o...........', '..ofooooooo.....', '.offfffFfFfoo...', '.oFoofffffffFo..',
    '.owwffffFfFfffo.', '.owwfffffffffffo', '..offffffffFFFfo', '...oooooooooooo.']),
};
CAT_ART.happy = CAT_ART.front.map((r, y) => y === 8 ? fc('foofFoof') : y === 9 ? fc('pwwppwwp') : r); // eyes closed, cheeks pink
CAT_ART.gallop = [ // stretched (legs reaching out), then bunched (legs gathered, body up a pixel)
  [...CAT_ART.side.slice(0, 14), '.owo........owo.', 'oo............oo'],
  [...CAT_ART.side.slice(1, 14), '.....owoowo.....', '.....oo..oo.....', '................'],
];
CAT_ART.trot = [CAT_ART.front.map((r, y) => y === 15 ? '..owwo....owwo..' : r), CAT_ART.back.map((r, y) => y === 15 ? '..ooo......ooo..' : r)];
// Coats: master palette indices for f, F, w, p, e (outline is always 1).
const CAT_COATS = {
  tabby: [31, 30, 23, 28, 37], tuxedo: [46, 1, 13, 28, 6], white: [13, 15, 23, 28, 12], grey: [15, 16, 13, 28, 6],
  cream: [23, 31, 13, 28, 37], siamese: [23, 18, 23, 28, 12], brown: [19, 17, 21, 28, 37], socks: [46, 1, 13, 27, 7],
};
// Each pose as slot-hex rows plus the coat's palette, ready for the client to draw.
function catSprite(coat) {
  const [f, F, w, p, e] = CAT_COATS[coat] || CAT_COATS.tabby, legend = { o: 1, f, F, w, p, e };
  const art = rows => fromLegend(T(rows), legend).rows;
  return { pal: fromLegend(['................'], legend).pal, front: art(CAT_ART.front), back: art(CAT_ART.back), side: art(CAT_ART.side),
    gallop: CAT_ART.gallop.map(art), trot: CAT_ART.trot.map(art), sleep: art(CAT_ART.sleep), happy: art(CAT_ART.happy) };
}
// Plain item icons (16x16), for items that have not been drawn yet. Creators repaint them in the item editor.
const ICONS = {
  bag: [['................', '......oooo......', '.....oaaaao.....', '......oAAo......', '....oooooooo....', '...oaaaaaaaao...', '..oaaawwaaaaao..',
    '..oaawaaaaaaao..', '.oaaaaaaaaaaaao.', '.oaaaaaaaaaaaao.', '.oaaaaaaaaaaaAo.', '.oaaaaaaaaaaAAo.', '..oAaaaaaaaAAo..', '...oAAAAAAAAo...', '....oooooooo....', '................'],
    { o: 1, a: 20, A: 18, w: 22 }],
  key: [['................', '................', '...oooo.........', '..oyyyyo........', '.oyYooyyo.......', '.oyo..oyo.......', '.oyo..oyoooooooo',
    '.oyyooyyyyyyyyyo', '..oyyyyoooyoyooo', '...oooo...oo.o..', '................', '................', '................', '................', '................', '................'],
    { o: 1, y: 32, Y: 33 }],
};
const itemIcon = kind => { const [rows, legend] = ICONS[kind] || ICONS.bag, { pal, rows: pixels } = fromLegend(T(rows), legend); return { pal, pixels }; };
const starterChars = () => [...PRESETS.slice(0, 4), signpost(), PRESETS.find(p => p.name === 'Ember')].map(c => JSON.parse(JSON.stringify(c)));
module.exports = { build, itemIcon, PRESETS, ROLE_NAMES, LAYOUT, CAT_COATS, catSprite, starterChars, compose, fromLegend, signpost };
