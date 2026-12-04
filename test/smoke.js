const { spawn, spawnSync } = require('child_process'), http = require('http'), assert = require('assert'), os = require('os'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { Client } = require('colyseus.js');
const { PRESETS } = require('../shared/sprites');
const PORT = 2999, URL = 'http://localhost:' + PORT, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-'));
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

// A save from before character sprites: the NPC still uses a 16x16 tile and the plot has no chars.
const legacy = 'l'.repeat(32);
fs.writeFileSync(path.join(dir, 'world.json'), JSON.stringify({ reports: [], plots: { old1: { id: 'old1', owner: sha(legacy), ownerName: 'Old', title: 'Old',
  builders: [], invite: 'inv', pending: null, versions: [], likes: [], hidden: false,
  draft: { tiles: [{ name: 'old', solid: false, gate: '', pixels: Array(16).fill('1'.repeat(16)) }], ground: Array(4096).fill(0), objects: Array(4096).fill(0), spawn: { x: 32, y: 32 },
    npcs: [{ x: 1, y: 1, tile: 5, name: 'N', text: 't', requires: '', lockedText: '', gives: '', choices: [] }] } } } }));

// The server prints other lines first (the world.json import), so wait for the listening line.
// A fake OAuth provider stands in for Discord: code 'good' with secret 'sec' gives a token, the token gives a profile.
const FAKE = 2998, fake = http.createServer((req, res) => { let body = ''; req.on('data', d => body += d); req.on('end', () => {
  const send = o => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
  if (req.url === '/discord/token') { const f = new URLSearchParams(body); fake.form = f; return send(f.get('client_secret') === 'sec' && f.get('code') === 'good' ? { access_token: 'at' } : { error: 'invalid_grant' }); }
  if (req.url === '/discord/me') return send(req.headers.authorization === 'Bearer at' ? { id: '123', username: 'disco_user', global_name: 'Disco Inferno Dancer', avatar: 'a1b2' } : {});
  res.statusCode = 404; res.end(); }); }).listen(FAKE);
const AUTH_ENV = { ENV_FILE: '', DEV_LOGIN: '1', DISCORD_CLIENT_ID: 'cid', DISCORD_CLIENT_SECRET: 'sec', OAUTH_TEST_BASE: 'http://localhost:' + FAKE, PUBLIC_URL: URL };
// Backups go to their own folders; scheduling is off so the test triggers each one over IPC.
const bdir = path.join(dir, 'snaps'), offdir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-off-'));
const BACKUP_ENV = { BACKUP_DIR: bdir, BACKUP_HOURS: '0', BACKUP_KEEP: '2', BACKUP_CMD: 'node test/offbox.js', OFFBOX_DIR: offdir };
const restore = arg => spawnSync('node', ['server/restore.js', ...(arg ? [arg] : [])], { encoding: 'utf8', env: { ...process.env, ENV_FILE: '', PORT, DATA_DIR: dir, BACKUP_DIR: bdir } });
const start = (env = {}) => { const s = spawn('node', ['server/index.js'], { env: { ...process.env, PORT, DATA_DIR: dir, ADMIN_KEY: 'k', ...AUTH_ENV, ...env }, stdio: ['ignore', 'pipe', 'inherit', 'ipc'] });
  s.ready = new Promise(r => s.stdout.on('data', d => /Creator World on/.test(d) && r())); return s; };
let srv = start();
const sleep = ms => new Promise(r => setTimeout(r, ms)); let owner, other; // session cookies, set once the server is up
const api = async (u, body, h = {}) => { const r = await fetch(URL + '/api/' + u, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...h }, body: body && JSON.stringify(body) }); return [r.status, await r.json()]; };
// Accounts: DEV_LOGIN gives a session cookie for any name. join(options, cookie) joins as that account (the cookie rides the upgrade).
const cookieOf = r => (r.headers.getSetCookie().find(c => c.startsWith('cw_session=')) || '').split(';')[0];
const loginAs = async (who, h = {}) => cookieOf(await fetch(`${URL}/auth/dev?as=${who}`, { redirect: 'manual', headers: h }));
async function join(o, cookie) { const r = await new Client('ws://localhost:' + PORT, cookie && { headers: { cookie } }).joinOrCreate('plot', o); const log = {};
  for (const t of ['init', 'state', 'op', 'dialog', 'notice', 'inv', 'hidden', 'chat', 'face', 'skin', 'skins', 'cats', 'pet']) r.onMessage(t, m => (log[t] ||= []).push(m)); await sleep(300); return { r, log }; }
const me = (log, name) => log.state.at(-1).find(e => e[1] === name); // [id, name, x, y, dir, avatar]
const hold = async (r, dx, dy, ms) => { r.send('input', { dx, dy }); await sleep(ms); r.send('input', { dx: 0, dy: 0 }); await sleep(300); };

(async () => {
  // The hub town is valid data: every tile and character passes validation, spawn is free, NPCs stand on open ground.
  const R = require('../shared/rules'), hub = require('../server/seed').hubPlot();
  assert.ok(hub.tiles.every(R.cleanTile) && hub.chars.every(R.cleanChar));
  assert.ok(!R.blocked(hub, hub.spawn.x, hub.spawn.y, new Set()), 'hub spawn is walkable');
  // The plaza fountain: a solid 3x3 basin with its jet's crown on the above layer (never blocks).
  const fountainTiles = hub.tiles.map((t, i) => /^fountain/.test(t.name) && i + 1).filter(Boolean);
  assert.equal(fountainTiles.length, 12, '12 fountain tiles');
  for (let x = 31; x <= 33; x++) { assert.ok(R.blocked(hub, x, 32, new Set()), 'fountain basin is solid'); assert.ok(fountainTiles.includes(hub.above[30 * R.SIZE + x])); }
  assert.ok(!R.blocked(hub, 32, 30, new Set()), 'walk behind the jet');
  // The plaza is weathered, and the stones round the fountain are wet from its spray.
  const tileName = (x, y) => hub.tiles[hub.ground[y * R.SIZE + x] - 1].name;
  for (const k of ['worn', 'cracked', 'mossy']) assert.ok(hub.ground.some(id => hub.tiles[id - 1].name === 'plaza stones ' + k), k + ' stones in the plaza');
  assert.ok([[34, 32], [35, 31], [34, 33], [30, 32]].filter(([x, y]) => /puddle|wet|damp/.test(tileName(x, y))).length >= 3, 'wet stones round the fountain');
  assert.ok(!/puddle|wet|damp/.test(tileName(32, 38)), 'dry further away');
  // A step runs round the plaza rim: an overlay on the edge cells that never blocks walking down into the garden.
  const stepAt = (x, y) => /^plaza step/.test(hub.tiles[hub.objects[y * R.SIZE + x] - 1]?.name || '');
  assert.ok(stepAt(32, 38) && stepAt(26, 32) && !stepAt(32, 36), 'step on the rim, not inside');
  assert.ok(!R.blocked(hub, 32, 38, new Set()) && !R.blocked(hub, 32, 39, new Set()), 'you can walk off the plaza');
  const riff = hub.npcs.find(n => n.name === 'Riff');
  assert.equal(hub.chars[riff.char - 1].name, 'Riff', 'Riff hangs out in the hub as himself'); assert.match(riff.scenes[0].text, /biscuit look limp/);
  for (const n of hub.npcs) assert.equal(hub.objects[n.y * R.SIZE + n.x], 0, n.name + ' stands on open ground');
  // Hub cats (seeded): they stay on open ground, never share a tile, wander, get the zoomies, bolt when stepped on, and can be petted.
  const C = require('../server/cats'); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cats = C.makeCats(hub, rnd), spots = () => cats.map(c => c.x + ',' + c.y).join(' '), before = spots();
  assert.equal(cats.length, R.CATS.count); const sitter = { x: cats[0].x, y: cats[0].y }; let zoomies = false, naps = false;
  for (let i = 0; i < 1200; i++) {
    C.tickCats(cats, hub, [sitter], .05, i * .05, rnd); zoomies ||= cats.some(c => c.left && c.step === R.CATS.run); naps ||= cats.some(c => c.pose === C.SLEEP);
    assert.equal(new Set(spots().split(' ')).size, cats.length, 'one cat per tile');
    for (const c of cats) assert.ok(!R.blocked(hub, c.x, c.y, new Set()) && !(c.x === sitter.x && c.y === sitter.y), c.name + ' stays on open ground');
  }
  assert.notEqual(spots(), before, 'cats move'); assert.ok(zoomies && naps, 'cats get the zoomies and nap');
  assert.ok(C.petCat(cats[1], 2, 100)); assert.deepEqual([cats[1].pose, cats[1].dir, cats[1].left], [C.HAPPY, 2, 0], 'a petted cat stops and turns to you');
  assert.ok(!C.petCat(cats[1], 2, 100.5), 'petting cooldown'); assert.ok(C.petCat(cats[1], 0, 102));
  assert.equal(C.catView(cats)[1][7], cats[1].name);
  // Presets: valid, animated, standing on the bottom row, and tall (hair or ears reach row 4 or above).
  for (const c of PRESETS) {
    assert.ok(R.cleanChar(c), c.name + ' is valid'); assert.ok(new Set(c.frames.map(f => f.join())).size >= 9, c.name + ' animates');
    assert.ok(/[^0]/.test(c.frames[0][31]) && c.frames[0].slice(0, 12).some(r => /[^0]/.test(r)) && c.frames[0].slice(0, 6).every(r => /^0+$/.test(r)), c.name + ' is chibi: feet on the bottom row, about 24px tall');
  }
  assert.equal(new Set(PRESETS.map(c => c.frames[0].join())).size, PRESETS.length, 'every preset looks different');
  // The Guide is Ember, the fox-folk preset; new plots get Ember too. Default names are silly words, never 'Guest'.
  assert.equal(hub.chars[hub.npcs.find(n => n.name === 'Guide').char - 1].name, 'Ember');
  assert.ok(require('../server/seed').newPlot().chars.some(c => c.name === 'Ember'));
  assert.equal(hub.npcs.find(n => n.name === 'Guide').emote, 'scuba', 'the Guide does the scuba dance');
  const ed = R.blankPlot(); R.applyOp(ed, { type: 'npc', npc: { x: 1, y: 1, emote: 'explode' } }); assert.equal(ed.npcs[0].emote, '', 'unknown emotes are dropped');
  for (let i = 0; i < 500; i++) assert.match(R.guestName(), /^[A-Z][a-z]+[A-Z][a-z]+$/); // whole words, never cut
  assert.equal(R.guestName(() => 0), 'SoggyPossum'); const rolls = [.81, .62, 0, 0]; assert.equal(R.guestName(() => rolls.shift()), 'SoggyPossum', 'SuspiciousCryptid is too long: re-rolled');
  await srv.ready;
  // .env loading: quotes and comments handled, variables already set win, ENV_FILE= empty turns it off.
  const envFile = path.join(dir, 'test.env');
  fs.writeFileSync(envFile, ['# comment', 'GOOGLE_CLIENT_ID=gid # trailing note', 'export GOOGLE_CLIENT_SECRET="s3 cr#et"', 'PORT=1', '', 'not a line'].join('\n'));
  const envOut = o => JSON.parse(require('child_process').execFileSync('node', ['-e',
    "require('./server/env'); const e = process.env; console.log(JSON.stringify([e.GOOGLE_CLIENT_ID, e.GOOGLE_CLIENT_SECRET, e.PORT]))"],
    { env: { ...process.env, GOOGLE_CLIENT_ID: undefined, GOOGLE_CLIENT_SECRET: undefined, PORT: '5', ...o } }).toString());
  assert.deepEqual(envOut({ ENV_FILE: envFile }), ['gid', 's3 cr#et', '5'], '.env values load; the shell wins');
  assert.deepEqual(envOut({ ENV_FILE: '' }), [null, null, '5'].map(v => v ?? undefined), 'ENV_FILE= turns it off');

  // Accounts. Guests can walk and visit but not claim, like, report, join a team or build.
  for (const [u, b] of [['claim', { title: 'x' }], ['join-team', { invite: 'inv' }], ['plots/old1/like', {}], ['plots/old1/report', { reason: 'r' }], ['attach', {}]])
    assert.equal((await api(u, b))[0], 401, u + ' needs a login');
  assert.deepEqual((await api('me'))[1], { user: null, providers: ['discord', 'dev'], legacy: 0 }, 'only configured providers are offered');
  // Discord login through the fake provider: state cookie, code exchange, profile, then our own session cookie.
  const go1 = await fetch(URL + '/auth/discord', { redirect: 'manual' }), to = new globalThis.URL(go1.headers.get('location'));
  assert.equal(to.origin + to.pathname, `http://localhost:${FAKE}/discord/auth`);
  assert.equal(to.searchParams.get('redirect_uri'), URL + '/auth/discord/callback'); assert.equal(to.searchParams.get('scope'), 'identify');
  const state = to.searchParams.get('state'), stateCookie = go1.headers.getSetCookie()[0].split(';')[0];
  const bad = await fetch(`${URL}/auth/discord/callback?code=good&state=wrong`, { redirect: 'manual', headers: { cookie: stateCookie } });
  assert.equal(bad.headers.get('location'), '/?login=failed'); assert.equal(cookieOf(bad), '', 'a wrong state never logs in');
  const ok = await fetch(`${URL}/auth/discord/callback?code=good&state=${state}`, { redirect: 'manual', headers: { cookie: stateCookie } });
  assert.equal(ok.headers.get('location'), '/'); assert.equal(fake.form.get('redirect_uri'), URL + '/auth/discord/callback');
  const sc = ok.headers.getSetCookie().find(c => c.startsWith('cw_session='));
  assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Lax/); assert.doesNotMatch(sc, /Secure/, 'plain HTTP: no Secure flag');
  const disco = cookieOf(ok); assert.deepEqual((await api('me', undefined, { cookie: disco }))[1].user,
    { name: 'Disco Inferno Da', provider: 'discord', avatar: 'https://cdn.discordapp.com/avatars/123/a1b2.png?size=64' }, 'Discord display name (cut to 16) and avatar');
  // In rooms, a logged-in player always shows their account name, whatever name the client sends.
  const dj = await join({ plotId: 'hub', mode: 'live', v: 0, name: 'Impostor' }, disco);
  assert.equal(dj.log.state.at(-1).find(e => e[0] === dj.r.sessionId)[1], 'Disco Inferno Da', 'account name in rooms'); dj.r.leave();
  assert.equal((await fetch(URL + '/auth/logout', { method: 'POST', headers: { cookie: disco } })).status, 200);
  assert.equal((await api('me', undefined, { cookie: disco }))[1].user, null, 'logout ends the session');
  owner = await loginAs('Ann'); other = await loginAs('Bob');

  // A plot claimed before logins belongs to a browser token. A logged-in player attaches that token once.
  const lee = await loginAs('lee'), lt = { cookie: lee, 'x-token': legacy };
  await assert.rejects(join({ plotId: 'old1', mode: 'draft', v: 0 }, lee), 'not attached yet');
  assert.equal((await api('me', undefined, lt))[1].legacy, 1);
  assert.deepEqual(await api('attach', {}, lt), [200, { plots: 1 }]);
  assert.equal((await api('attach', {}, lt))[0], 400, 'attach works once'); assert.equal((await api('me', undefined, lt))[1].legacy, 0);
  assert.equal((await api('claim', { title: 'x' }, { cookie: lee }))[0], 400, 'one plot per account');
  // Old saves are upgraded on load.
  const old = await join({ plotId: 'old1', mode: 'draft', v: 0 }, lee);
  const od = old.log.init[0].data;
  assert.ok(od.chars.length > 0, 'legacy plot gets starter characters');
  assert.equal(od.npcs[0].char, 1); assert.equal(od.npcs[0].tile, undefined); assert.equal(od.above.length, 4096, 'legacy plot gets an above layer');
  assert.deepEqual(od.tiles[0].pal, [...Array(15).keys()].map(i => i + 1), 'legacy tile keeps its colours'); assert.equal(od.schema, 4);
  assert.deepEqual([od.npcs[0].scenes.length, od.npcs[0].scenes[0].text], [1, 't'], 'legacy NPC text becomes its first scene');
  old.r.leave();

  const [, { id }] = await api('claim', { title: 'T', name: 'Not me' }, { cookie: owner }); // the plot shows the account name
  await assert.rejects(join({ plotId: id, mode: 'draft', v: 0 }, other));
  await assert.rejects(join({ plotId: id, mode: 'live', v: 0 }));
  assert.equal((await api(`plots/${id}/submit`, {}, { cookie: owner }))[0], 400);
  const a = await join({ plotId: id, mode: 'draft', v: 0, name: 'Ann' }, owner);
  const nChars = a.log.init[0].data.chars.length;
  a.r.send('op', { type: 'paint', layer: 'ground', id: 1, cells: [...Array(4096).keys()] });
  a.r.send('op', { type: 'npc', npc: { x: 33, y: 32, char: 2, name: 'K', scenes: [{ text: 'take', give: 'key' }], emote: 'scuba' } });
  // A solid wall tile painted on the above layer, west of spawn: drawn over players, never blocks them.
  const roof = [25, 26, 27, 28, 29, 30, 31].map(x => 32 * 64 + x);
  a.r.send('op', { type: 'paint', layer: 'above', id: 3, cells: roof });
  a.r.send('op', { type: 'paint', layer: 'sky', id: 1, cells: [0] });
  a.r.send('op', { type: 'tile', id: 1, tile: { pixels: ['bad'] } });
  a.r.send('op', { type: 'tile', id: 1, tile: { pixels: Array(16).fill('1'.repeat(16)), pal: [0] } }); // bad colour slots
  a.r.send('op', { type: 'char', id: nChars + 1, char: PRESETS[5] });
  a.r.send('op', { type: 'char', id: 1, char: { frames: [] } });
  a.r.send('op', { type: 'char', id: nChars + 3, char: PRESETS[0] }); // leaves a gap: rejected
  await sleep(300); assert.equal(a.log.op.length, 4); assert.equal(a.log.notice.length, 5);
  // Items: a plot starts with a Key; builders add more. Keys are unique, and the icon is validated like a tile.
  const gem = { key: 'gem', name: 'Gem', desc: 'Shiny.', pal: [...R.IDENTITY], pixels: Array(16).fill('1'.repeat(16)) };
  a.r.send('op', { type: 'item', id: 2, item: gem }); a.r.send('op', { type: 'item', id: 3, item: { ...gem, name: 'Twin' } });
  a.r.send('op', { type: 'item', id: 3, item: { ...gem, key: 'Bad Key!' } }); await sleep(300);
  assert.deepEqual(a.log.op.slice(4).map(o => o.item.key), ['gem'], 'one gem; a second "gem" and a bad key are rejected');
  a.r.send('op', { type: 'delitem', id: 2 }); await sleep(200); assert.equal(a.log.op.at(-1).type, 'delitem');
  assert.equal((await api(`plots/${id}/submit`, {}, { cookie: owner }))[0], 200);
  assert.equal((await api(`admin/${id}/approve`, {}))[0], 403);
  assert.equal((await api(`admin/${id}/approve`, {}, { 'x-admin': 'k' }))[0], 200);

  const v = await join({ plotId: id, mode: 'live', v: 1, name: 'Bob', avatar: 3 });
  const init = v.log.init[0].data;
  assert.equal(init.npcs[0].scenes, undefined, 'logic must stay on server'); assert.equal(init.items[0].key, 'key', 'items are public');
  assert.equal(init.npcs[0].char, 2); assert.equal(init.chars.length, nChars + 1); assert.equal(init.above[roof[0]], 3);
  assert.deepEqual(me(v.log, 'Bob').slice(2), [32, 32, 0, 3], 'spawns on its tile, facing down, with its avatar');
  v.r.send('op', { type: 'paint', layer: 'ground', id: 0, cells: [0] });

  // Talking works only with the NPC you face. The NPC is east of the spawn.
  v.r.send('talk'); await sleep(200); assert.ok(!v.log.dialog, 'facing away: no dialog');
  await hold(v.r, 1, 0, 200); // press right: turns, then bumps into the NPC
  assert.deepEqual(me(v.log, 'Bob').slice(2, 5), [32, 32, 3], 'turned right without moving');
  v.r.send('talk'); v.r.send('chat', 'hi'); await sleep(300);
  assert.equal(v.log.dialog[0].text, 'take'); assert.deepEqual(v.log.inv.at(-1), [['key', 1]], 'the item is in the bag');
  assert.ok(v.log.notice.includes('You got: Key')); assert.equal(v.log.chat[0].text, 'hi'); assert.ok(!v.log.op);
  assert.deepEqual(v.log.face[0], { x: 33, y: 32, dir: 2, emote: 'scuba' }, 'NPC turns to face the player and plays its emote');

  // The featured story world: listed first, served from code, live for everyone. Story NPCs can be hidden (Ea-nāṣir at the
  // court until you accuse him), hidden flags never reach the client, and a logged-in player's progress is kept.
  const worlds = (await api('worlds'))[1]; assert.deepEqual([worlds[0].id, worlds[0].featured], ['ea-nasir', true], 'the story world is featured');
  const story = require('../server/story').eaNasirPlot(), courtEa = story.npcs.findIndex(n => n.show.need.length && n.name === 'Ea-nāṣir');
  const habdu = async cookie => { const s = await join({ plotId: 'ea-nasir', mode: 'live', v: 0, name: 'Sam' }, cookie);
    assert.deepEqual(me(s.log, 'Ann') ? me(s.log, 'Ann').slice(2, 4) : me(s.log, 'Sam').slice(2, 4), [32, 59], 'starts at the city gate');
    await hold(s.r, 1, 0, 700); s.r.send('talk'); await sleep(300); return s; }; // walks east up to Habdu the guard
  const s1 = await habdu(owner);
  assert.ok(s1.log.hidden[0].includes(courtEa), 'Ea-nāṣir is not at the court yet');
  assert.match(s1.log.dialog[0].text, /The city of Ur/); assert.deepEqual(s1.log.dialog[0].choices, ['Who is Ea-nāṣir?', 'Got it.']);
  s1.r.send('choose', 0); await sleep(300); assert.match(s1.log.dialog[1].text, /Ask old Nanni/);
  assert.deepEqual(s1.log.inv.at(-1), [], 'story flags are not items'); assert.ok(!(s1.log.notice || []).length, 'and are not announced');
  s1.r.leave(); await sleep(200);
  const s2 = await habdu(owner); assert.match(s2.log.dialog[0].text, /^Nanni lives west/, 'progress is kept for an account');
  s2.r.send('reset'); await sleep(300); s2.r.send('talk'); await sleep(300); assert.ok(!s2.log.dialog[1], 'reset puts you back at the gate');
  s2.r.leave(); await sleep(200);
  const s3 = await habdu(owner); assert.match(s3.log.dialog[0].text, /The city of Ur/, 'after a reset the story starts again'); s3.r.leave();
  const s4 = await habdu(); assert.match(s4.log.dialog[0].text, /The city of Ur/, 'guests start fresh'); s4.r.leave();
  await assert.rejects(join({ plotId: 'ea-nasir', mode: 'draft', v: 0 }, owner), 'nobody edits the featured world');

  // Grid movement at a server-controlled running pace (1 tile per R.STEP after a short turn).
  await hold(v.r, -999, 0, 1000);
  const [, , x, y, d] = me(v.log, 'Bob'), moved = 32 - x;
  assert.ok(Number.isInteger(x) && y === 32 && d === 2, 'whole tiles, facing left (walked under the above-layer wall)');
  assert.ok(R.STEP <= .16, 'characters run'); assert.ok(moved >= Math.floor(.7 / R.STEP) && moved <= Math.ceil(1.1 / R.STEP), 'speed is server controlled: ' + moved);
  // A quick tap on a new direction only turns.
  v.r.send('input', { dx: 0, dy: -1 }); await sleep(60); v.r.send('input', { dx: 0, dy: 0 }); await sleep(300);
  assert.deepEqual(me(v.log, 'Bob').slice(2, 5), [x, 32, 1], 'tap turns in place');
  // Custom characters: validated, shown to everyone in the room, sent to late joiners, cleared by picking a preset.
  v.r.send('skin', { frames: [] }); await sleep(200); assert.ok(v.log.notice.some(n => /rejected/.test(n)));
  const mine = { ...PRESETS[7], name: 'Bobby' }; v.r.send('skin', mine); await sleep(200);
  assert.equal(v.log.skin.at(-1).char.name, 'Bobby');
  const cat = await join({ plotId: id, mode: 'live', v: 1, name: 'Cat' });
  assert.equal(cat.log.skins[0][0][1].name, 'Bobby', 'late joiners receive existing custom characters');
  v.r.send('look', 5); await sleep(200); assert.equal(me(v.log, 'Bob')[5], 5); assert.equal(cat.log.skin.at(-1).char, null);

  // The hub room has cats; plots do not. Updates arrive as the cats move.
  const hubber = await join({ plotId: 'hub', mode: 'live', v: 0, name: 'Hal' });
  assert.equal(hubber.log.cats[0].length, R.CATS.count); assert.ok(!v.log.cats, 'no cats in player plots');
  await sleep(1500); assert.ok(hubber.log.cats.length > 1, 'cat updates are sent'); hubber.r.leave();

  // Storage: world.json was imported into SQLite once and kept as a backup, and everything survives a restart.
  assert.ok(fs.existsSync(path.join(dir, 'world.db')), 'SQLite database created');
  assert.ok(fs.existsSync(path.join(dir, 'world.json.migrated')) && !fs.existsSync(path.join(dir, 'world.json')), 'old JSON kept as a backup');
  assert.equal((await api(`plots/${id}/report`, { reason: 'looks odd' }, { cookie: other }))[0], 200);
  assert.equal((await api(`plots/${id}/like`, {}, { cookie: other }))[0], 200);
  assert.equal((await api(`plots/${id}/like`, {}, { cookie: other }))[1].likes, 1, 'one like per account');
  assert.equal((await api(`plots/${id}/submit`, {}, { cookie: owner }))[0], 200);
  assert.equal((await api(`admin/${id}/approve`, {}, { 'x-admin': 'k' }))[0], 200);
  assert.equal((await api('worlds'))[1].find(w => w.id === id).version, 2, 'versions are numbered');
  assert.equal((await api('worlds'))[1].find(w => w.id === id).owner, 'Ann', 'plots show the owner account name');
  // Graceful shutdown: health check, then stop with a player still connected and a write still batched; nothing is lost.
  const health = await fetch(URL + '/healthz'); assert.equal(health.status, 200); assert.deepEqual(await health.json(), { ok: true });
  for (const c of [a, v]) c.r.leave();
  let left = false; cat.r.onLeave(() => left = true);
  const zed = await loginAs('zed'); assert.equal((await api(`plots/${id}/like`, {}, { cookie: zed }))[0], 200); // unwritten: flushes are batched for 1s
  srv.send('shutdown'); const code = await new Promise(r => srv.once('exit', r));
  assert.equal(code, 0, 'clean exit'); await sleep(100); assert.ok(left, 'connected players are disconnected cleanly');
  srv = start({ TRUST_PROXY: '1', ...BACKUP_ENV }); await srv.ready;
  const w = (await api('worlds'))[1].find(w => w.id === id);
  assert.deepEqual([w.version, w.likes, w.title], [2, 2, 'T'], 'published versions and likes survive a restart, even the last batched write');
  assert.equal((await api('mine', undefined, { cookie: owner }))[1][0].status, 'live', 'sessions survive a restart');
  assert.match((await fetch(`${URL}/auth/dev?as=sam`, { redirect: 'manual', headers: { 'x-forwarded-proto': 'https' } })).headers.get('set-cookie'), /Secure/, 'HTTPS behind the proxy: Secure cookie');
  assert.equal((await api('admin/queue', undefined, { 'x-admin': 'k' }))[1].reports[0].reason, 'looks odd', 'reports survive');
  const back = await join({ plotId: id, mode: 'draft', v: 0, name: 'Ann' }, owner), bd = back.log.init[0].data;
  assert.equal(bd.ground[4095], 1); assert.equal(bd.above[roof[0]], 3); assert.equal(bd.npcs[0].emote, 'scuba', 'drafts survive');
  const old2 = await join({ plotId: 'old1', mode: 'draft', v: 0 }, lee); assert.equal(old2.log.init[0].data.schema, R.SCHEMA, 'imported plots survive');
  const live2 = await join({ plotId: id, mode: 'live', v: 2, name: 'Bob' }); assert.equal(live2.log.init[0].data.npcs[0].char, 2);
  for (const c of [back, old2, live2]) c.r.leave();
  // Behind a proxy (TRUST_PROXY=1) the rate limit counts each real client IP from X-Forwarded-For, not the proxy.
  const xff = ip => ({ 'x-forwarded-for': ip });
  let s429 = 0; for (let i = 0; i < 125; i++) if ((await api('worlds', undefined, xff('203.0.113.7')))[0] === 429) s429++;
  assert.ok(s429 >= 4, 'one client is limited'); assert.equal((await api('worlds', undefined, xff('203.0.113.8')))[0], 200, 'another client is not');
  // Published versions cannot be changed or deleted, even directly in the database.
  const sql = new (require('better-sqlite3'))(path.join(dir, 'world.db'));
  assert.equal(sql.prepare('SELECT COUNT(*) c FROM versions').get().c, 2);
  assert.throws(() => sql.prepare("UPDATE versions SET data = '{}'").run(), /immutable/);
  assert.throws(() => sql.prepare('DELETE FROM versions').run(), /immutable/); sql.close();
  // Backups: a snapshot is taken while the server runs, checked, pruned to BACKUP_KEEP, and handed to BACKUP_CMD.
  const snap = () => new Promise(r => { srv.once('message', r); srv.send('backup'); });
  const shots = []; for (let i = 0; i < 3; i++) { shots.push(await snap()); await sleep(5); }
  assert.ok(shots.every(m => m.backup && m.backup.offbox === 'ok'), 'backups succeed and are copied off-box');
  assert.deepEqual(shots.map(m => m.backup.pruned), [0, 0, 1], 'only the newest BACKUP_KEEP are kept');
  assert.deepEqual(fs.readdirSync(bdir).sort(), shots.slice(1).map(m => path.basename(m.backup.file)), 'the oldest one is gone, no temp files left: ' + fs.readdirSync(bdir));
  assert.equal(fs.readdirSync(offdir).length, 3, 'the off-box copy keeps its own history');
  const likesIn = f => { const d = new (require('better-sqlite3'))(f, { readonly: true }); try { return JSON.parse(d.prepare('SELECT meta FROM plots WHERE id = ?').get(id).meta).likes.length; } finally { d.close(); } };
  assert.equal(likesIn(shots[2].backup.file), 2, 'the snapshot holds the live data');
  // A change after the last snapshot, written to disk.
  assert.equal((await api(`plots/${id}/like`, {}, { cookie: await loginAs('yan') }))[1].likes, 3); await sleep(1300);
  const listed = restore(); assert.equal(listed.status, 0); assert.match(listed.stdout, new RegExp(path.basename(shots[2].backup.file).replace(/\./g, '\.')), 'npm run restore lists snapshots');
  const busy = restore('latest'); assert.equal(busy.status, 1); assert.match(busy.stderr, /server is running/, 'restore refuses while the server runs');
  srv.send('shutdown'); await new Promise(r => srv.once('exit', r));
  fs.writeFileSync(path.join(dir, 'junk.db'), 'not a database at all'.repeat(100));
  const junk = restore(path.join(dir, 'junk.db')); assert.equal(junk.status, 1); assert.match(junk.stderr, /integrity/, 'a damaged snapshot is refused');
  assert.equal(likesIn(path.join(dir, 'world.db')), 3, 'and the database is left alone');
  const done = restore('latest'); assert.equal(done.status, 0, done.stderr);
  const kept = fs.readdirSync(dir).find(f => /^world\.before-restore-.*\.db$/.test(f)); assert.ok(kept, 'the replaced database is kept');
  assert.equal(likesIn(path.join(dir, kept)), 3, 'with the newest change in it');
  srv = start(); await srv.ready;
  assert.equal((await api('worlds'))[1].find(w => w.id === id).likes, 2, 'after a restore the server runs on the snapshot');
  console.log('ALL TESTS PASSED');
})().then(() => 0, e => (console.error(e), 1)).then(c => { srv.kill(); process.exit(c); });
