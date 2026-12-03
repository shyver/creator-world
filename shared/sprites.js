// Original character art (drawn for this project, not taken from any game). Characters are assembled from parts:
// head, body (arms swing, legs step), a hair style and accessories, each drawn as role letters on a 16x32 grid.
// Roles map to colour slots, so each preset only picks colours from the master palette in shared/rules.js.
// A character has 12 frames of 16x32: [down, up, left, right] x [stand, step A, step B]. Right is left mirrored.
const ROLES = 'osSehHcCpbaAwrm'; // slot 1..15
const ROLE_NAMES = ['outline', 'skin', 'skin shade', 'eyes', 'hair', 'hair light', 'top', 'top shade', 'bottoms', 'shoes',
  'accessory', 'accessory shade', 'white', 'blush', 'extra'];
const T = rows => rows.map(r => { const s = r.replace(/\|/g, ''); if (s.length !== 16) throw new Error('Bad sprite row: ' + r); return s; });
const flipRow = r => [...r].reverse().join('');
const HEAD = 11, BODY = 22, LEGS = 28;

const head = [
  T(['....|oooo|oooo|....', '...o|ssss|ssss|o...', '..os|ssss|ssss|so..', '.oss|ssss|ssss|sso.', '.oss|ssss|ssss|sso.',
     '.oss|ewss|ssew|sso.', '.oss|eess|ssee|sso.', '.osr|rsss|sssr|rso.', '..os|sssS|Ssss|so..', '...o|ssss|ssss|o...', '....|oooo|oooo|....']),
  T(['....|oooo|oooo|....', '...o|ssss|ssss|o...', '..os|ssss|ssss|so..', '.oss|ssss|ssss|sso.', '.oss|ssss|ssss|sso.',
     '.oss|ssss|ssss|sso.', '.oss|ssss|ssss|sso.', '.oss|ssss|ssss|sso.', '..os|ssss|ssss|so..', '...o|ssss|ssss|o...', '....|oooo|oooo|....']),
  T(['....|oooo|oooo|....', '...o|ssss|ssss|o...', '..os|ssss|ssss|so..', '.oss|ssss|ssss|sso.', '.oss|ssss|ssss|sso.',
     '.ose|wsss|ssss|sso.', '.ose|esss|ssss|sso.', '.oss|rsss|ssss|sso.', '..oS|ssss|ssss|so..', '...o|ssss|ssss|o...', '....|oooo|oooo|....']),
];
const torso = [
  T(['...o|cccc|cccc|o...', '...o|cccc|cccc|o...', '...o|cccc|cccc|o...', '...o|Cccc|cccC|o...', '...o|pppp|pppp|o...', '...o|pppp|pppp|o...']),
  null,
  T(['....|occc|ccco|....', '....|occc|ccco|....', '....|occc|ccco|....', '....|oCcc|cccC|....', '....|oppp|pppo|....', '....|oppp|pppo|....']),
];
torso[1] = torso[0];
// Front arms: a left arm with n sleeve rows and a 2x2 hand, plus a mirrored right arm. Longer = swung forward.
function frontArms(l, r) {
  const arm = n => ['..oc', ...Array(n - 2).fill('.ocC'), 'osso', 'osso', '.oo.'];
  const L = arm(l), R = arm(r), rows = [];
  for (let i = 0; i < Math.max(L.length, R.length); i++) rows.push((L[i] || '....') + '........' + flipRow(R[i] || '....'));
  return rows;
}
const sideArms = [ // stand, swung forward, swung back; 2x2 hands
  T(['....|..oC|Co..|....', '....|..oC|Co..|....', '....|..oC|Co..|....', '....|..os|so..|....', '....|..os|so..|....', '....|...o|o...|....']),
  T(['....|..oC|Co..|....', '....|.oCC|o...|....', '....|oCCo|....|....', '...o|sso.|....|....', '...o|sso.|....|....', '....|oo..|....|....']),
  T(['....|..oC|Co..|....', '....|...o|CCo.|....', '....|....|oCCo|....', '....|....|.oss|o...', '....|....|.oss|o...', '....|....|..oo|....']),
];
const frontLegs = T(['...o|pppo|oppp|o...', '...o|pppo|oppp|o...', '...o|bbbo|obbb|o...', '....|ooo.|.ooo|....']);
const frontStep = T(['...o|pppo|oppp|o...', '...o|pppo|obbb|o...', '...o|bbbo|.ooo|....', '....|ooo.|....|....']);
const sideLegs = T(['....|oppp|pppo|....', '....|oppp|ppo.|....', '...o|bbbb|bbo.|....', '....|oooo|oo..|....']);
const sideStep = T(['....|oppo|oppo|....', '...o|ppo.|.opp|o...', '..ob|bbo.|.obb|o...', '...o|oo..|..oo|....']);
const legs = (dir, f) => dir < 2 ? (f === 0 ? frontLegs : f === 1 ? frontStep : frontStep.map(flipRow)) : (f === 0 ? sideLegs : sideStep);
const arms = (dir, f) => dir < 2 ? frontArms(...[[4, 4], [5, 3], [3, 5]][dir === 1 ? [0, 2, 1][f] : f]) : sideArms[f];

// Hair styles: [down, up, left], each [startRow, rows]. '.' keeps what is underneath.
const shortHair = [
  [10, T(['....|oooo|oooo|....', '...o|hhhh|hhHh|o...', '..oh|hhhh|hHHh|ho..', '.ohh|hhhh|hhhh|hho.', '.ohh|hhhh|hhhh|hho.',
          '.ohh|hohh|hhoh|hho.', '.oh.|....|....|.ho.', '.oh.|....|....|.ho.'])],
  [10, T(['....|oooo|oooo|....', '...o|hhhh|hhhh|o...', '..oh|hhhh|hhhh|ho..', '.ohh|hHHh|hhhh|hho.', '.ohh|hhhh|hhhh|hho.',
          '.ohh|hhhh|hhhh|hho.', '.ohh|hhhh|hhhh|hho.', '.ohh|hhhh|hhhh|hho.', '.ohh|hhhh|hhhh|hho.', '..oh|hhhh|hhhh|ho..', '...o|hhhh|hhhh|o...'])],
  [10, T(['....|.ooo|ooo.|....', '....|ohhh|hhhh|o...', '...o|hhhh|hhhh|ho..', '..oh|hhhh|hhHh|hho.', '..oh|hhhh|hHHh|hho.',
          '..oh|ohhh|hhhh|hho.', '....|..oh|hhhh|hho.', '....|...o|hhhh|hho.', '....|....|ohhh|ho..', '....|....|.ohh|o...'])],
];
const longHair = shortHair.map(([y, rows], dir) => [y, [...rows, ...(dir === 0
  ? T(['.oh.|....|....|.ho.', '.oh.|....|....|.ho.', '.oh.|....|....|.ho.', '.oh.|....|....|.ho.', '.ohh|....|....|hho.', '.ohh|....|....|hho.', '.ohh|....|....|hho.', '..oo|....|....|oo..'])
  : dir === 1
  ? T(['..oh|hhhh|hhhh|ho..', '..oh|hhhh|hhhh|ho..', '..oh|hhhh|hhhh|ho..', '..oh|hhhh|hhhh|ho..', '..oh|hhhh|hhhh|ho..', '...o|oooo|oooo|o...'])
  : T(['....|....|.ohh|o...', '....|....|.ohh|o...', '....|....|ohhh|o...', '....|....|ohhh|o...', '....|....|ohhh|o...', '....|....|.ooo|....']))]]);
const hairs = { short: shortHair, long: longHair, spiky: shortHair, none: [[0, []], [0, []], [0, []]] };
const SPIKES = [[3, 6, 9, 12], [3, 6, 9, 12], [6, 9, 12]];
function spikes(g, dir) {
  for (const x of SPIKES[dir]) { g[8][x] = 'o'; g[9][x - 1] = 'o'; g[9][x] = 'h'; g[9][x + 1] = 'o'; g[10][x] = 'h'; }
}

// Accessories: [down, up, left], each [startRow, rows] or null.
const ACC = {
  cap: [
    [9, T(['....|oooo|oooo|....', '...o|aaaa|aaaa|o...', '..oa|aaaw|waaa|ao..', '.oaa|aaaa|aaaa|aao.', '.oAA|AAAA|AAAA|AAo.', '.ooo|oooo|oooo|ooo.'])],
    [9, T(['....|oooo|oooo|....', '...o|aaaa|aaaa|o...', '..oa|aaaa|aaaa|ao..', '.oaa|aaaa|aaaa|aao.', '.oaa|aaaa|aaaa|aao.', '.ooo|oAAo|oooo|ooo.'])],
    [9, T(['....|.ooo|ooo.|....', '....|oaaa|aaaa|o...', '...o|aaaa|aaaa|ao..', '..oa|aaaa|aaaa|aao.', 'ooAA|AAAa|aaaa|aao.', '.ooo|oooo|oooo|ooo.'])],
  ],
  glasses: [
    [15, T(['...m|mmm.|.mmm|m...', '...m|..mm|mm..|m...', '...m|..m.|.m..|m...', '...m|mmm.|.mmm|m...'])],
    null,
    [15, T(['.mmm|mm..|....|....', '.m..|.mmm|m...|....', '.m..|.m..|....|....', '.mmm|mm..|....|....'])],
  ],
  bow: [
    [9, T(['....|....|.oo.|oo..', '....|....|oaao|aao.', '....|....|oaaA|aao.', '....|....|.oo.|oo..'])],
    [9, T(['....|....|.oo.|oo..', '....|....|oaao|aao.', '....|....|oaaA|aao.', '....|....|.oo.|oo..'].map(flipRow))],
    [9, T(['....|....|.oo.|oo..', '....|....|oaao|aao.', '....|....|oaaA|aao.', '....|....|.oo.|oo..'])],
  ],
  flower: [
    [10, T(['....|....|...o|ao..', '....|....|..oa|mao.', '....|....|...o|ao..'])],
    [10, T(['....|....|...o|ao..', '....|....|..oa|mao.', '....|....|...o|ao..'].map(flipRow))],
    [10, T(['....|....|..oa|o...', '....|....|.oam|ao..', '....|....|..oa|o...'])],
  ],
  headband: [
    [13, T(['.oaa|aaaa|aaaa|aao.'])],
    [13, T(['.oaa|aaaa|aaaa|aao.', '....|...a|A...|....', '....|..aA|.A..|....'])],
    [13, T(['..oa|aaaa|aaaa|aao.', '....|....|....|.aA.', '....|....|....|..aA'])],
  ],
  scarf: [
    [21, T(['..oa|aaaa|aaaa|ao..', '..oA|aaaa|aaaa|Ao..', '....|....|.oaA|o...', '....|....|.oaA|o...', '....|....|.ooo|....'])],
    [21, T(['..oa|aaaa|aaaa|ao..', '..oA|aaaa|aaaa|Ao..'])],
    [21, T(['...o|aaaa|aaaa|o...', '...o|Aaaa|aaaa|o...', '....|....|..oa|Ao..', '....|....|...o|aAo.', '....|....|....|oo..'])],
  ],
  backpack: [
    [22, T(['....|A...|...A|....', '....|A...|...A|....', '....|A...|...A|....'])],
    [22, T(['...o|oooo|oooo|o...', '...o|aaaa|aaaa|o...', '...o|aAAa|aAAa|o...', '...o|aaaa|aaaa|o...', '...o|AAAA|AAAA|o...', '....|oooo|oooo|....'])],
    [22, T(['....|....|..oo|oo..', '....|....|.oaa|aao.', '....|....|.oaA|aao.', '....|....|.oaa|aao.', '....|....|.oAA|AAo.', '....|....|..oo|oo..'])],
  ],
  // Fox-folk parts: pointed ears (inner ear uses the blush role), a cream muzzle with a dark nose, and a bushy tail.
  ears: [
    [7, T(['..o.|....|....|.o..', '..oo|....|....|oo..', '..os|o...|...o|so..', '..os|ro..|..or|so..', '..os|rroo|oorr|so..'])],
    [7, T(['..o.|....|....|.o..', '..oo|....|....|oo..', '..os|o...|...o|so..', '..os|So..|..oS|so..', '..os|SSoo|ooSS|so..'])],
    [7, T(['....|....|....|.o..', '....|....|....|oo..', '....|....|...o|so..', '....|....|..or|so..', '....|.ooo|oorr|so..'])],
  ],
  muzzle: [
    [18, T(['....|..wo|ow..|....', '....|.www|www.|....', '....|wwww|wwww|....'])],
    null,
    [17, T(['.o..|....|....|....', 'owww|....|....|....', '.oww|w...|....|....', '..ow|w...|....|....'])],
  ],
  tail: [
    null,
    [24, T(['....|..oo|oo..|....', '....|.ohh|hho.|....', '....|.ohh|hho.|....', '....|.ohH|Hho.|....', '....|..oH|Ho..|....', '....|...o|o...|....'])],
    [24, T(['....|....|....|.oo.', '....|....|....|ohho', '....|....|...o|hhho', '....|....|...o|hhHo', '....|....|....|oHHo', '....|....|....|.oo.'])],
  ],
};

function stamp(g, y0, rows) { rows.forEach((r, dy) => [...r].forEach((ch, x) => { if (ch !== '.') g[y0 + dy][x] = ch; })); }
// dir: 0 down, 1 up, 2 left. f: 0 stand, 1 step A, 2 step B. Returns 32 rows of role letters.
function compose(dir, f, look) {
  const g = Array.from({ length: 32 }, () => Array(16).fill('.'));
  stamp(g, HEAD, head[dir]); stamp(g, BODY, torso[dir]); stamp(g, LEGS, legs(dir, f)); stamp(g, BODY, arms(dir, f));
  const [hy, hrows] = hairs[look.hair][dir]; stamp(g, hy, hrows); if (look.hair === 'spiky') spikes(g, dir);
  for (const a of look.acc) { const part = ACC[a][dir]; if (part) stamp(g, part[0], part[1]); }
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
  build('Rowan', { hair: 'short', acc: ['cap'] }, [1, 22, 21, 16, 18, 19, 3, 25, 41, 16, 10, 9, 13, 27, 46]),
  build('Juniper', { hair: 'long', acc: ['flower'] }, [1, 21, 20, 40, 40, 41, 8, 41, 9, 17, 27, 26, 13, 26, 32]),
  build('Sorrel', { hair: 'spiky', acc: ['backpack'] }, [1, 22, 21, 16, 30, 31, 7, 35, 17, 16, 19, 18, 13, 27, 31]),
  build('Wren', { hair: 'long', acc: ['bow'] }, [1, 22, 21, 16, 32, 33, 13, 14, 26, 25, 27, 26, 13, 28, 31]),
  build('Hazel', { hair: 'short', acc: ['scarf', 'glasses'] }, [1, 20, 19, 16, 17, 18, 45, 44, 46, 16, 31, 30, 13, 26, 46]),
  build('Elder Moss', { hair: 'short', acc: ['glasses'] }, [1, 21, 20, 16, 47, 13, 18, 17, 39, 16, 31, 30, 13, 26, 5]),
  build('Pip', { hair: 'spiky', acc: ['headband'] }, [1, 19, 18, 16, 46, 15, 10, 9, 46, 3, 3, 25, 13, 26, 46]),
  build('Clover', { hair: 'long', acc: ['scarf'] }, [1, 22, 21, 16, 29, 30, 23, 47, 36, 17, 36, 35, 13, 27, 46]),
  // Fox-folk: 'skin' is the fur, 'hair' the tail, 'white' the muzzle and tail tip.
  build('Ember', { hair: 'none', acc: ['ears', 'muzzle', 'scarf', 'tail'] }, [1, 31, 30, 16, 31, 24, 37, 36, 18, 16, 27, 26, 24, 28, 46]),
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
const starterChars = () => [...PRESETS.slice(0, 4), signpost(), PRESETS.find(p => p.name === 'Ember')].map(c => JSON.parse(JSON.stringify(c)));
module.exports = { PRESETS, ROLE_NAMES, starterChars, compose, fromLegend, signpost };
