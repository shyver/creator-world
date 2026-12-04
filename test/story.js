// Plays the featured story (server/story.js) through the shared engine in shared/rules.js: every route to every ending, with
// the map's real collision (an NPC must be reachable from the spawn point with what the player holds at that moment).
const assert = require('assert'), R = require('../shared/rules'), { eaNasirPlot, ENDED } = require('../server/story');
const d = eaNasirPlot();

for (const t of d.tiles) assert.ok(R.cleanTile(t), 'tile ' + t.name);
for (const c of d.chars) assert.ok(R.cleanChar(c), 'character ' + c.name);
for (const i of d.items) assert.ok(R.cleanItem(i), 'item ' + i.key);
for (const n of d.npcs) assert.deepEqual(R.cleanNpc(n), n, 'NPC data is already clean: ' + n.name);
assert.ok(d.items.length <= R.MAX_ITEMS && d.npcs.length <= R.MAX_NPCS && d.chars.length <= R.MAX_CHARS);

// Tiles reachable from the spawn point for a player holding 'have'.
function reach(have) {
  const seen = new Set([d.spawn.y * R.SIZE + d.spawn.x]), q = [[d.spawn.x, d.spawn.y]];
  while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of R.DIRS) { const a = x + dx, b = y + dy, i = b * R.SIZE + a;
    if (!seen.has(i) && !R.blocked(d, a, b, have)) { seen.add(i); q.push([a, b]); } } }
  return seen;
}
const canReach = (n, have) => { const r = reach(have); return R.DIRS.some(([dx, dy]) => r.has((n.y + dy) * R.SIZE + n.x + dx)); };
const label = c => c.label;

// A player: talk(name, ...choice labels) walks up to the NPC (it must be visible and reachable) and picks those choices in turn.
function player() {
  const have = new Map(), log = [];
  const talk = (name, ...picks) => {
    const n = d.npcs.find(n => n.name === name && R.shown(n, have)); assert.ok(n, `${name} is visible`);
    assert.ok(canReach(n, have), `${name} can be reached`);
    let s = R.pickScene(n, have); assert.ok(s >= 0, `${name} has something to say`);
    let r = R.playScene(n, s, have); log.push(r.text);
    for (const p of picks) {
      const v = r?.choices.find(c => c.label === p); assert.ok(v, `${name} offers "${p}" (offers: ${r?.choices.map(label).join(' | ')})`);
      const res = R.pickChoice(n, r.s, v.i, have); assert.ok(res); log.push(res.reply);
      r = res.next >= 0 ? R.playScene(n, res.next, have) : null; if (r) log.push(r.text);
    }
    return r;
  };
  return { have, talk, log, has: k => R.count(have, k) };
}
// Everything up to Ea-nāṣir cracking, with three of the four pieces of evidence.
function setup(evidence) {
  const p = player(), { talk } = p;
  talk('Habdu', 'Who is Ea-nāṣir?');
  talk('Nanni', "I'll get your copper back.");
  assert.equal(p.has('tablet'), 1, 'Nanni gives her tablet');
  // The goat eats the tablet; Nanni has copies.
  talk('Big Barley', 'Feed it the tablet'); assert.equal(p.has('tablet'), 0, 'the goat ate it');
  talk('Nanni'); assert.equal(p.has('tablet'), 1, 'Nanni writes another');
  const ea = d.npcs.find(n => n.name === 'Ea-nāṣir' && R.shown(n, p.have));
  assert.ok(!canReach(ea, p.have), 'the shop is locked without the visitor token');
  talk('Puzur', 'Ask the riddle.', 'A frog.', "Ea-nāṣir's copper.");
  assert.equal(p.has('reed-bundle'), 1, 'riddle answered: reeds');
  talk('Belti'); assert.deepEqual([p.has('reed-bundle'), p.has('date-cake')], [0, 1], 'reeds for a cake');
  talk('Lu-Nanna'); assert.deepEqual([p.has('date-cake'), p.has('shop-pass')], [0, 1], 'cake for the token');
  assert.ok(canReach(ea, p.have), 'the shop door opens with the token');
  talk('Kudu', 'Clay for a complaint about Ea-nāṣir?'); talk('Arbituram'); assert.equal(p.has('witness-list'), 1, 'statement signed');
  talk('Ingot #47', "Come with me. You're evidence."); assert.equal(p.has('slag-sample'), 1);
  assert.ok(!d.npcs.some(n => n.name === 'Ingot #47' && R.shown(n, p.have)), 'the ingot left the scrap heap with you');
  if (evidence.includes('archive')) { talk('Shelf of complaints'); assert.equal(p.has('archive'), 1); }
  const SHOW = { tablet: "Nanni's complaint tablet.", slag: 'Show him Ingot #47.', witness: 'The Statement of the Wronged.', archive: 'You kept every complaint.' };
  const r = talk('Ea-nāṣir', "I'm here for Nanni.", ...evidence.map(e => SHOW[e]));
  assert.equal(p.has('pressure'), 3, 'three pieces of evidence');
  assert.match(r.text, /What do you want\?/, 'he cracks');
  return { p, r };
}
const finish = (p, ending) => { p.talk('Nanni'); assert.equal(p.has(ending), 1, ending);
  assert.equal(ENDED.filter(e => p.has(e)).length, 1, 'exactly one ending'); assert.ok(p.talk('Nanni').text.length > 0, 'Nanni has an epilogue'); };

// Mercy: real copper.
{ const { p, r } = setup(['tablet', 'slag', 'witness']);
  assert.ok(!r.choices.some(c => c.label === 'Real copper, and a real apology.'), 'the apology needs the shelf');
  p.talk('Ea-nāṣir', 'Give Nanni real copper. Today.'); assert.equal(p.has('fine-copper'), 1);
  finish(p, 'ending-fine'); assert.equal(p.has('fine-copper'), 0, 'Nanni took the copper'); }
// Pen pals: read the shelf, then ask for an apology too.
{ const { p } = setup(['archive', 'slag', 'tablet']);
  p.talk('Ea-nāṣir', 'Real copper, and a real apology.'); assert.equal(p.has('apology-letter'), 1);
  finish(p, 'ending-penpals'); }
// The law: take him to court. He moves from the shop to the court.
{ const { p } = setup(['witness', 'slag', 'tablet']);
  p.talk('Ea-nāṣir', "You're coming to the judge.");
  const where = () => d.npcs.filter(n => n.name === 'Ea-nāṣir' && R.shown(n, p.have)).map(n => n.x);
  assert.deepEqual(where(), [55], 'Ea-nāṣir is at the court now');
  p.talk('Gimil'); assert.equal(p.has('fine-copper'), 1); finish(p, 'ending-law');
  assert.match(p.talk('Ea-nāṣir').text, /tin/, 'he is going into tin'); }
// The scam: become his partner and sell Nanni the bad copper.
{ const { p } = setup(['tablet', 'witness', 'slag']);
  p.talk('Ea-nāṣir', "...What's my cut?"); assert.equal(p.has('slag-crate'), 1);
  finish(p, 'ending-scam'); assert.match(p.talk('Habdu').text, /further away/, 'the guard noticed'); }
// Evidence cannot be shown twice, and "Never mind" leaves him standing.
{ const p = player(); p.talk('Nanni', 'Why me?'); for (const n of ['Puzur']) p.talk(n, 'Ask the riddle.', "Ea-nāṣir's copper.");
  p.talk('Belti'); p.talk('Lu-Nanna');
  p.talk('Ea-nāṣir', "I'm here for Nanni.", "Nanni's complaint tablet.");
  const r = p.talk('Ea-nāṣir'); assert.ok(!r.choices.some(c => c.label === "Nanni's complaint tablet."), 'shown once');
  assert.equal(p.has('pressure'), 1); p.talk('Ea-nāṣir', 'Never mind.'); assert.equal(p.has('pressure'), 1); }
// The history extras: every one can be reached from the start (the priestess by climbing the ziggurat's stairs) and has something to say.
for (const name of ['Geme', 'Laws of Hammurabi', 'Bazi', 'Plaque']) { const p = player(), r = p.talk(name); assert.ok(r.choices.length >= 1, name + ' has choices'); }
{ const top = d.npcs.find(n => n.name === 'Geme'); assert.ok(top.y < 6 && R.blocked(d, top.x, top.y + 2, new Map()), 'Geme stands on the ziggurat, next to solid terraces'); }
assert.equal(d.chars.find(c => c.name === 'Ea-nāṣir').frames.length, 12, 'Ea-nāṣir is a walking statue');
console.log('STORY TESTS PASSED (4 endings)');
