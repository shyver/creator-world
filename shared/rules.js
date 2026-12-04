// Single source of truth for limits and validation (used by server and client).
const { starterChars, itemIcon } = require('./sprites');
const SIZE = 64, TS = 16, MAX_TILES = 128, MAX_NPCS = 32, MIN_PAINT = 0.4;
// Items and story: a plot defines up to MAX_ITEMS items. A player holds counts of keys: item keys show in their bag, any other
// key is a hidden story flag. NPCs talk in scenes (see cleanNpc). TEXT is the most a scene or reply can say.
const MAX_ITEMS = 32, MAX_SCENES = 12, MAX_CHOICES = 6, MAX_STACK = 99, MAX_HELD = 128, MAX_CONDS = 4, TEXT = 600;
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
const SLOTS = 15, IDENTITY = Array.from({ length: SLOTS }, (_, i) => i + 1), SCHEMA = 4;
const str = (v, n) => String(v ?? '').replace(/[\u0000-\u0009\u000b-\u001f]/g, '').slice(0, n);
const flag = v => str(v, 24).trim().toLowerCase();
const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
// Item and flag keys: lowercase letters, digits, - and _. Keys starting with '~' are the engine's own (never authored).
const key = v => { const k = flag(v); return /^[a-z0-9][a-z0-9_-]*$/.test(k) ? k : ''; };
// A list of keys with counts, from [['copper', 3], 'letter'] or the editor's text 'copper x3, letter'. At most MAX_CONDS.
function keys(v, counted = true) {
  const raw = typeof v === 'string' ? v.split(',').map(t => { const m = t.trim().match(/^(.*?)(?:\s*[x×*]\s*(\d+))?$/i); return [m[1], m[2] ? +m[2] : 1]; })
    : Array.isArray(v) ? v.map(e => Array.isArray(e) ? e : [e, 1]) : [];
  const out = [];
  for (const [k0, n0] of raw) {
    const k = key(k0), n = Math.floor(+n0); if (!k || !(n >= 1) || out.some(e => e[0] === k)) continue;
    out.push([k, counted ? Math.min(n, MAX_STACK) : 1]); if (out.length >= MAX_CONDS) break;
  }
  return out;
}
const keyText = list => (list || []).map(([k, n]) => n > 1 ? `${k} x${n}` : k).join(', ');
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
function cleanItem(it) {
  const k = key(it?.key), pal = cleanPal(it?.pal); if (!k || !pal || !hexRows(it.pixels, TS)) return null;
  return { key: k, name: str(it.name, 32).trim() || k, desc: str(it.desc, 200), pal, pixels: [...it.pixels] };
}
// Emotes an NPC can play when someone talks to it ('' = none). The client draws them from the character's own frames.
const EMOTES = ['', 'scuba'];
// NPC dialogue is a list of scenes. Talking plays the first scene whose conditions hold: the player has every 'need' key
// (with counts) and can pay every 'take', and has none of the 'without' keys. A scene says its text, takes and gives items,
// and offers choices; a choice has the same conditions and effects, a reply, and 'goto': 0 ends the talk, n plays scene n,
// -1 picks again (the first scene that now matches). Effects happen once per player unless the scene is 'repeat'.
// In text, a line '@Name:' switches the speaker and '@:' is narration; a blank line starts a new page.
// 'show' decides who sees the NPC at all (and who it blocks); 'portrait' shows a big face in its dialogue.
const cleanChoice = c => ({ label: str(c?.label, 60).trim(), need: keys(c?.need), without: keys(c?.without, false), reply: str(c?.reply, TEXT),
  give: keys(c?.give), take: keys(c?.take), goto: int(c?.goto, -1, MAX_SCENES) ? c.goto : 0 });
const cleanScene = s => ({ need: keys(s?.need), without: keys(s?.without, false), text: str(s?.text, TEXT), give: keys(s?.give), take: keys(s?.take),
  repeat: !!s?.repeat, choices: (Array.isArray(s?.choices) ? s.choices : []).slice(0, MAX_CHOICES).map(cleanChoice).filter(c => c.label) });
function cleanNpc(n) {
  if (!n || !int(n.x, 0, SIZE - 1) || !int(n.y, 0, SIZE - 1)) return null;
  const scenes = (Array.isArray(n.scenes) ? n.scenes : []).slice(0, MAX_SCENES).map(cleanScene);
  if (!scenes.length) scenes.push(cleanScene({}));
  for (const s of scenes) for (const c of s.choices) if (c.goto > scenes.length) c.goto = 0;
  return { x: n.x, y: n.y, char: int(n.char, 1, MAX_CHARS) ? n.char : 1, dir: int(n.dir, 0, 3) ? n.dir : 0,
    name: str(n.name, 24) || 'Villager', emote: EMOTES.includes(n.emote) ? n.emote : '', portrait: !!n.portrait,
    show: { need: keys(n.show?.need), without: keys(n.show?.without, false) }, scenes };
}
// Before schema 4 an NPC had one text, an optional required item with a 'locked' text, a given item and 3 choices.
function legacyNpc(n) {
  const give = k => k ? [[k, 1]] : [], { text, requires, lockedText, gives, choices, ...rest } = n;
  const main = { need: give(requires), text, give: give(gives), choices: (choices || []).map(c => ({ label: c.label, reply: c.reply, give: give(c.gives) })) };
  return { ...rest, scenes: requires ? [main, { text: lockedText || '...' }] : [main] };
}

// The story engine, shared by the server and the tests. 'have' is a Map of key -> count (a Set also works for reading).
const count = (have, k) => have instanceof Map ? have.get(k) || 0 : have?.has?.(k) ? 1 : 0;
const meets = (have, need = [], without = []) => need.every(([k, n]) => count(have, k) >= n) && without.every(([k]) => !count(have, k));
const can = (have, o) => meets(have, o.need, o.without) && o.take.every(([k, n]) => count(have, k) >= n);
const shown = (n, have) => !n.show || meets(have, n.show.need, n.show.without);
const pickScene = (n, have) => n.scenes.findIndex(s => can(have, s));
const onceKey = (n, ...path) => `~${n.x},${n.y}:${path.join('.')}`;
// Takes, then gives. Returns the changes as [key, +/-n]. With a once-key, does nothing the second time.
function effects(have, o, once) {
  if (once && have.has(once)) return [];
  const out = [];
  for (const [k, n] of o.take) { const v = count(have, k) - n; if (v > 0) have.set(k, v); else have.delete(k); out.push([k, -n]); }
  for (const [k, n] of o.give) { if (!have.has(k) && have.size >= MAX_HELD) continue; have.set(k, Math.min(MAX_STACK, count(have, k) + n)); out.push([k, n]); }
  if (once && have.size < MAX_HELD + 64) have.set(once, 1);
  return out;
}
// Plays scene s: applies it and returns what to show. Choices are those the player can pick now, with their index in the scene.
function playScene(n, s, have) {
  const sc = n.scenes[s], changes = effects(have, sc, sc.repeat ? '' : onceKey(n, s));
  return { s, text: sc.text, changes, choices: sc.choices.map((c, i) => [i, c]).filter(([, c]) => can(have, c)).map(([i, c]) => ({ i, label: c.label })) };
}
// Picks choice ci in scene s. Returns null if it is not allowed, else the reply, the changes and the next scene (-1: none).
function pickChoice(n, s, ci, have) {
  const sc = n.scenes[s], c = sc?.choices[ci]; if (!c || !can(have, c)) return null;
  const changes = effects(have, c, sc.repeat ? '' : onceKey(n, s, ci));
  // A jump plays its scene whatever that scene's conditions say, as long as the player can pay what it takes.
  const to = n.scenes[c.goto - 1], next = c.goto === -1 ? pickScene(n, have) : to && to.take.every(([k, m]) => count(have, k) >= m) ? c.goto - 1 : -1;
  return { reply: c.reply, changes, next };
}
const blankPlot = () => ({ schema: SCHEMA, tiles: [], chars: [], items: [], ground: Array(SIZE * SIZE).fill(0), objects: Array(SIZE * SIZE).fill(0),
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
  if (op.type === 'item') {
    const it = cleanItem(op.item);
    if (!it || !int(op.id, 1, Math.min(MAX_ITEMS, d.items.length + 1)) || d.items.some((o, i) => o.key === it.key && i !== op.id - 1)) return null;
    d.items[op.id - 1] = it; return { type: 'item', id: op.id, item: it };
  }
  if (op.type === 'delitem') { if (!int(op.id, 1, d.items.length)) return null; d.items.splice(op.id - 1, 1); return { type: 'delitem', id: op.id }; }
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
  return d.npcs.some(n => n.x === x && n.y === y && shown(n, flags));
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
// v3 -> v4: items and dialogue scenes. Old NPCs become scenes, and every key they gave becomes an item (named after the key,
// with a plain bag icon), so players still see what they got.
function upgrade(d) {
  if (!d) return d;
  for (const a of [...(d.tiles || []), ...(d.chars || [])]) if (!a.pal) a.pal = [...IDENTITY];
  d.schema = SCHEMA;
  if (!Array.isArray(d.above)) d.above = Array(SIZE * SIZE).fill(0);
  if (!Array.isArray(d.chars)) d.chars = starterChars();
  if (!Array.isArray(d.items)) d.items = [];
  for (const n of d.npcs) if (!('char' in n)) { n.char = 1; n.dir = 0; delete n.tile; }
  const given = new Set();
  d.npcs = d.npcs.map(n => {
    if (n.scenes) return n;
    [n.gives, ...(n.choices || []).map(c => c.gives)].forEach(k => key(k) && given.add(key(k)));
    return cleanNpc(legacyNpc(n)) || n;
  });
  for (const k of given) if (!d.items.some(i => i.key === k) && d.items.length < MAX_ITEMS) d.items.push({ key: k, name: k, desc: '', ...itemIcon('bag') });
  return d;
}
// Default names for people who have not picked one: weird but clean (strangers, including teens, see them). Max 16 chars.
const NAME_A = ['Soggy', 'Feral', 'Cursed', 'Unhinged', 'Haunted', 'Crusty', 'Wobbly', 'Sneaky', 'Chaotic', 'Grumpy', 'Spooky', 'Damp', 'Suspicious', 'Forbidden', 'Goblin'];
const NAME_B = ['Possum', 'Toad', 'Noodle', 'Bean', 'Raccoon', 'Gremlin', 'Pickle', 'Worm', 'Moth', 'Cryptid', 'Slug', 'Goose', 'Gecko', 'Muffin', 'Crab'];
function guestName(r = Math.random) { // re-roll instead of cutting a word off (SuspiciousCryptid is 17)
  for (;;) { const n = NAME_A[Math.floor(r() * NAME_A.length)] + NAME_B[Math.floor(r() * NAME_B.length)]; if (n.length <= 16) return n; }
}
module.exports = { MAX_ITEMS, MAX_SCENES, MAX_CHOICES, MAX_STACK, TEXT, keys, keyText, cleanItem, cleanNpc, count, meets, can, shown, pickScene, playScene, pickChoice, guestName, EMOTES, CATS, SIZE, TS, CH, LAYERS, SLOTS, IDENTITY, SCHEMA, MAX_TILES, MAX_NPCS, MAX_CHARS, DIRS, STEP, TURN, PALETTE, str, cleanTile, cleanChar, applyOp, blocked, readiness, blankPlot, upgrade };
