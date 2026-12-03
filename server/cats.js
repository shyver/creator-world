// Hub cats, simulated on the server like players: they amble, get the zoomies, sit, nap, and can be petted.
// Pure functions over plain objects so tests can drive them with a seeded random source.
const R = require('../shared/rules'), { CAT_COATS } = require('../shared/sprites');
const CATS = [['Mochi', 'white'], ['Biscuit', 'tabby'], ['Pepper', 'tuxedo'], ['Tofu', 'cream'], ['Pickle', 'grey'], ['Noodle', 'siamese'],
  ['Bean', 'brown'], ['Socks', 'socks'], ['Clementine', 'tabby'], ['Waffles', 'cream'], ['Marble', 'grey'], ['Ziggy', 'tuxedo'],
  ['Pudding', 'brown'], ['Sprout', 'white']].filter(([, coat]) => CAT_COATS[coat]);
const NONE = new Set();
const SIT = 1, SLEEP = 2, HAPPY = 3; // pose 0 = standing
const span = (rnd, a, b) => a + rnd() * (b - a);

// Cats start on free tiles around the spawn and stay within CATS.home tiles of it.
function makeCats(d, rnd = Math.random) {
  const cats = [], home = d.spawn, taken = (x, y) => cats.some(c => c.x === x && c.y === y) || (x === home.x && y === home.y);
  for (let id = 0, tries = 0; id < R.CATS.count && tries < 5000; tries++) {
    const x = home.x + Math.round(span(rnd, -1, 1) * R.CATS.home), y = home.y + Math.round(span(rnd, -1, 1) * R.CATS.home);
    if (R.blocked(d, x, y, NONE) || taken(x, y)) continue;
    const [name, coat] = CATS[id % CATS.length];
    cats.push({ id, name, coat, x, y, dir: Math.floor(rnd() * 4),
      pose: SIT, t: span(rnd, 0, 4), left: 0, step: R.CATS.amble, petAt: -99 });
    id++;
  }
  return cats;
}
const free = (d, cats, players, x, y) => !R.blocked(d, x, y, NONE) && !cats.some(c => c.x === x && c.y === y)
  && !players.some(p => p.x === x && p.y === y) && Math.abs(x - d.spawn.x) <= R.CATS.home && Math.abs(y - d.spawn.y) <= R.CATS.home;

// Advance every cat by dt seconds. players: [{x, y}]. Returns true if anything changed (so the room sends an update).
function tickCats(cats, d, players, dt, now, rnd = Math.random) {
  let changed = false;
  for (const c of cats) {
    c.t -= dt;
    // Someone stepped onto this cat: it bolts.
    if (c.left === 0 && players.some(p => p.x === c.x && p.y === c.y)) { c.left = 3; c.step = R.CATS.run; c.t = 0; c.dir = Math.floor(rnd() * 4); }
    if (c.t > 0) continue;
    if (c.left > 0) { // moving: one tile per c.step, sometimes changing direction
      if (rnd() < .2) c.dir = Math.floor(rnd() * 4);
      let [dx, dy] = R.DIRS[c.dir];
      if (!free(d, cats, players, c.x + dx, c.y + dy)) { c.dir = Math.floor(rnd() * 4); [dx, dy] = R.DIRS[c.dir]; }
      if (free(d, cats, players, c.x + dx, c.y + dy)) { c.x += dx; c.y += dy; c.left--; c.pose = 0; c.t += c.step; }
      else { c.left = 0; c.t = span(rnd, .5, 1.5); }
      changed = true; continue;
    }
    // Choose what to do next.
    const r = rnd(); c.pose = 0;
    if (r < .4) { c.left = 2 + Math.floor(rnd() * 5); c.step = R.CATS.amble; c.dir = Math.floor(rnd() * 4); c.t = 0; }
    else if (r < .55) { c.left = 6 + Math.floor(rnd() * 8); c.step = R.CATS.run; c.dir = Math.floor(rnd() * 4); c.t = 0; } // zoomies
    else if (r < .75) { c.pose = SIT; c.dir = 0; c.t = span(rnd, 2, 6); }
    else if (r < .88) { c.pose = SLEEP; c.t = span(rnd, 6, 14); }
    else { c.dir = Math.floor(rnd() * 4); c.t = span(rnd, 1, 3); }
    changed = true;
  }
  return changed;
}
// Petting: the cat stops, turns to the player and is happy for a moment. Returns false during the cooldown.
function petCat(c, dir, now) {
  if (now - c.petAt < R.CATS.petCooldown) return false;
  c.petAt = now; c.left = 0; c.dir = dir; c.pose = HAPPY; c.t = R.CATS.happy; return true;
}
// What clients get: [id, x, y, dir, pose, step ms, coat, name].
const catView = cats => cats.map(c => [c.id, c.x, c.y, c.dir, c.pose, Math.round(c.step * 1000), c.coat, c.name]);
module.exports = { makeCats, tickCats, petCat, catView, SIT, SLEEP, HAPPY };
