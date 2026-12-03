// Single source of truth for limits and validation (used by server and client).
const { starterChars } = require('./sprites');
const SIZE = 64, TS = 16, MAX_TILES = 128, MAX_NPCS = 32, MIN_PAINT = 0.4;
// Characters are 16x32 with 12 frames: [down, up, left, right] x [stand, step A, step B].
const CH = 32, MAX_CHARS = 16, FRAMES = 12;
// Grid movement: characters run one tile per STEP seconds (about 6.7 tiles/s); pressing a new direction while standing
// turns first (TURN seconds).
const DIRS = [[0, 1], [0, -1], [-1, 0], [1, 0]], STEP = 0.15, TURN = 0.1;
// Hub cats: how many roam, their step times (seconds per tile) and how long a petted cat stays happy.
const CATS = { count: 14, amble: 0.3, run: 0.12, happy: 2.5, petCooldown: 1.5, home: 14 };
// Map layers, bottom to top. 'above' is drawn over characters (treetops, roofs) and never blocks movement.
const LAYERS = ['ground', 'objects', 'above'];
// Master palette. 0 is transparent; 1-15 are Sweetie 16 (by GrafxKid, free to use); 16-47 are our warm additions
// (skin and wood ramps, roses, leaves, deep blues). Every tile and character keeps its own 'pal': 15 slots pointing into
// this list, and its pixels store slot numbers (hex 1-f). Recolouring a slot recolours every pixel that uses it.
const PALETTE = ['transparent','#1a1c2c','#5d275d','#b13e53','#ef7d57','#ffcd75','#a7f070','#38b764',
  '#257179','#29366f','#3b5dc9','#41a6f6','#73eff7','#f4f4f4','#94b0c2','#566c86',
  '#2b1d14','#4a2f20','#6e4430','#96603c','#c08552','#e8b48c','#f9d4b4','#fff0dc',
  '#5a1a2a','#8c2a3c','#d9506b','#f07f9a','#ffb3c1','#7a2e1f','#c4581e','#f29b38',
  '#ffe08a','#fff6c4','#1e3a2a','#2d5a3a','#4f8a3e','#7fb84a','#c4e68a','#6b7a2a',
  '#14233f','#1f4e79','#5a8fd6','#a9d0f5','#3a2a5a','#8a6ac9','#2e2e38','#c9c2b8'];
const SLOTS = 15, IDENTITY = Array.from({ length: SLOTS }, (_, i) => i + 1), SCHEMA = 3;
const str = (v, n) => String(v ?? '').replace(/[\u0000-\u0009\u000b-\u001f]/g, '').slice(0, n);
const flag = v => str(v, 24).trim().toLowerCase();
const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
// undefined means the old fixed palette (slot i = colour i); anything else must be 15 valid colours.
const cleanPal = p => p === undefined ? [...IDENTITY] : Array.isArray(p) && p.length === SLOTS && p.every(v => int(v, 1, PALETTE.length - 1)) ? [...p] : null;
const hexRows = (a, n) => Array.isArray(a) && a.length === n && a.every(r => typeof r === 'string' && /^[0-9a-f]{16}$/.test(r));

function cleanTile(t) {
  const pal = cleanPal(t?.pal); if (!t || !pal || !hexRows(t.pixels, TS)) return null;
  return { name: str(t.name, 24) || 'tile', solid: !!t.solid, gate: flag(t.gate), pal, pixels: [...t.pixels] };
}
function cleanChar(c) {
  const pal = cleanPal(c?.pal); if (!c || !pal || !Array.isArray(c.frames) || c.frames.length !== FRAMES || !c.frames.every(f => hexRows(f, CH))) return null;
  return { name: str(c.name, 24) || 'character', pal, frames: c.frames.map(f => [...f]) };
}
// Emotes an NPC can play when someone talks to it ('' = none). The client draws them from the character's own frames.
const EMOTES = ['', 'scuba'];
function cleanNpc(n) {
  if (!n || !int(n.x, 0, SIZE - 1) || !int(n.y, 0, SIZE - 1)) return null;
  return { x: n.x, y: n.y, char: int(n.char, 1, MAX_CHARS) ? n.char : 1, dir: int(n.dir, 0, 3) ? n.dir : 0,
    name: str(n.name, 24) || 'Villager', text: str(n.text, 400), requires: flag(n.requires),
    lockedText: str(n.lockedText, 400), gives: flag(n.gives), emote: EMOTES.includes(n.emote) ? n.emote : '',
    choices: (Array.isArray(n.choices) ? n.choices : []).slice(0, 3)
      .map(c => ({ label: str(c?.label, 60), reply: str(c?.reply, 400), gives: flag(c?.gives) }))
      .filter(c => c.label) };
}
const blankPlot = () => ({ schema: SCHEMA, tiles: [], chars: [], ground: Array(SIZE * SIZE).fill(0), objects: Array(SIZE * SIZE).fill(0),
  above: Array(SIZE * SIZE).fill(0), npcs: [], spawn: { x: 32, y: 32 } });

// Applies one editor operation to a draft. Returns the cleaned op, or null if rejected.
function applyOp(d, op) {
  if (!op) return null;
  if (op.type === 'tile') {
    const t = cleanTile(op.tile);
    if (!t || !int(op.id, 1, Math.min(MAX_TILES, d.tiles.length + 1))) return null;
    d.tiles[op.id - 1] = t; return { type: 'tile', id: op.id, tile: t };
  }
  if (op.type === 'char') {
    const c = cleanChar(op.char);
    if (!c || !int(op.id, 1, Math.min(MAX_CHARS, d.chars.length + 1))) return null;
    d.chars[op.id - 1] = c; return { type: 'char', id: op.id, char: c };
  }
  if (op.type === 'paint') {
    if (!LAYERS.includes(op.layer) || !int(op.id, 0, d.tiles.length) ||
        !Array.isArray(op.cells) || op.cells.length > SIZE * SIZE) return null;
    const cells = op.cells.filter(c => int(c, 0, SIZE * SIZE - 1));
    for (const c of cells) d[op.layer][c] = op.id;
    return { type: 'paint', layer: op.layer, id: op.id, cells };
  }
  if (op.type === 'npc') {
    const n = cleanNpc(op.npc); if (!n) return null;
    const i = d.npcs.findIndex(o => o.x === n.x && o.y === n.y);
    if (i >= 0) d.npcs[i] = n; else if (d.npcs.length < MAX_NPCS) d.npcs.push(n); else return null;
    return { type: 'npc', npc: n };
  }
  if (op.type === 'delnpc') { d.npcs = d.npcs.filter(n => n.x !== op.x || n.y !== op.y); return { type: 'delnpc', x: op.x, y: op.y }; }
  if (op.type === 'spawn') {
    if (!int(op.x, 0, SIZE - 1) || !int(op.y, 0, SIZE - 1)) return null;
    d.spawn = { x: op.x, y: op.y }; return { type: 'spawn', x: op.x, y: op.y };
  }
  return null;
}
function blocked(d, x, y, flags) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return true;
  const i = y * SIZE + x;
  for (const id of [d.ground[i], d.objects[i]]) {
    const t = id && d.tiles[id - 1]; if (!t) continue;
    if (t.gate) { if (!flags.has(t.gate)) return true; } else if (t.solid) return true;
  }
  return d.npcs.some(n => n.x === x && n.y === y);
}
function readiness(d) {
  const painted = d.ground.filter(Boolean).length / (SIZE * SIZE), problems = [];
  if (painted < MIN_PAINT) problems.push(`Paint at least ${MIN_PAINT * 100}% of the ground (now ${Math.floor(painted * 100)}%).`);
  if (!d.npcs.length) problems.push('Place at least one NPC.');
  if (blocked(d, d.spawn.x, d.spawn.y, new Set())) problems.push('The spawn point is blocked.');
  return problems;
}
// Upgrades older plot data to SCHEMA. Safe to run twice.
// v1 -> v2: character sprites (NPCs used a 16x16 tile) and the above layer. v2 -> v3: per-asset colour slots.
function upgrade(d) {
  if (!d) return d;
  for (const a of [...(d.tiles || []), ...(d.chars || [])]) if (!a.pal) a.pal = [...IDENTITY];
  d.schema = SCHEMA;
  if (!Array.isArray(d.above)) d.above = Array(SIZE * SIZE).fill(0);
  if (!Array.isArray(d.chars)) d.chars = starterChars();
  for (const n of d.npcs) if (!('char' in n)) { n.char = 1; n.dir = 0; delete n.tile; }
  return d;
}
// Default names for people who have not picked one: weird but clean (strangers, including teens, see them). Max 16 chars.
const NAME_A = ['Soggy', 'Feral', 'Cursed', 'Unhinged', 'Haunted', 'Crusty', 'Wobbly', 'Sneaky', 'Chaotic', 'Grumpy', 'Spooky', 'Damp', 'Suspicious', 'Forbidden', 'Goblin'];
const NAME_B = ['Possum', 'Toad', 'Noodle', 'Bean', 'Raccoon', 'Gremlin', 'Pickle', 'Worm', 'Moth', 'Cryptid', 'Slug', 'Goose', 'Gecko', 'Muffin', 'Crab'];
function guestName(r = Math.random) { // re-roll instead of cutting a word off (SuspiciousCryptid is 17)
  for (;;) { const n = NAME_A[Math.floor(r() * NAME_A.length)] + NAME_B[Math.floor(r() * NAME_B.length)]; if (n.length <= 16) return n; }
}
module.exports = { guestName, EMOTES, CATS, SIZE, TS, CH, LAYERS, SLOTS, IDENTITY, SCHEMA, MAX_TILES, MAX_NPCS, MAX_CHARS, DIRS, STEP, TURN, PALETTE, str, cleanTile, cleanChar, applyOp, blocked, readiness, blankPlot, upgrade };
