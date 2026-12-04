require('./env'); // .env first: auth, storage and the port read their settings when they load
const path = require('path'), http = require('http'), crypto = require('crypto'), express = require('express');
const { Server, Room } = require('@colyseus/core');
const { WebSocketTransport } = require('@colyseus/ws-transport');
const { makeCats, tickCats, petCat, catView } = require('./cats');
const R = require('../shared/rules'), { PRESETS } = require('../shared/sprites'), { hubPlot, newPlot } = require('./seed'), { db, save, close, ping, KEEP, markAttached, loadProgress, saveProgress } = require('./store');
const { eaNasirPlot } = require('./story');
const auth = require('./auth');

const PORT = +process.env.PORT || 2567, ADMIN_KEY = process.env.ADMIN_KEY || '';
// Behind a reverse proxy, TRUST_PROXY makes req.ip the real client IP (for the rate limit): a hop count (1) or a subnet list.
const TRUST_PROXY = process.env.TRUST_PROXY ? (/^\d+$/.test(process.env.TRUST_PROXY) ? +process.env.TRUST_PROXY : process.env.TRUST_PROXY) : false;
const hash = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const rand = n => crypto.randomBytes(n).toString('hex');
const clone = o => JSON.parse(JSON.stringify(o));
const HUB = hubPlot();
// Featured worlds are built from code at every start, like the hub: always live, not editable, not in the review flow.
const FEATURED = { 'ea-nasir': { id: 'ea-nasir', title: "Ea-nāṣir's Fine Copper", ownerName: 'Creator World', data: eaNasirPlot() } };
const live = new Set(); // open rooms

// Identity: 'u:<account id>' for logged-in players, null for guests. Plots claimed before logins are owned by hash(browser token)
// until their owner attaches that token to an account (POST /api/attach).
const uidOf = user => user ? 'u:' + user.id : null;
const nameOf = user => R.str(user.name, 16).trim() || 'Player'; // in-game name of an account (names are 16 characters max)
const role = (p, uid) => !p || !uid ? null : p.owner === uid ? 'owner' : p.builders.includes(uid) ? 'builder' : null;
const published = p => p?.versions.at(-1)?.data;
// Visitors never receive dialogue or quest logic, only what is needed to draw.
// Items (names, descriptions, icons) are public; who may see an NPC is not.
const publicView = d => ({ tiles: d.tiles, chars: d.chars, items: d.items || [], ground: d.ground, objects: d.objects, above: d.above, spawn: d.spawn,
  npcs: d.npcs.map(n => ({ x: n.x, y: n.y, char: n.char, dir: n.dir, name: n.name, portrait: n.portrait })) });
const OPPOSITE = [1, 0, 3, 2];
const avatar = v => Number.isInteger(v) && v >= 0 && v < PRESETS.length ? v : 0;

class PlotRoom extends Room {
  onCreate({ plotId, mode }) {
    this.plotId = plotId; this.mode = mode === 'draft' ? 'draft' : 'live'; this.maxClients = 30;
    const feat = FEATURED[plotId];
    if (plotId !== 'hub' && !feat && !db.plots[plotId]) throw new Error('No such plot');
    this.players = new Map(); live.add(this);
    // Live rooms keep the version they opened with, so publishing never disturbs visitors.
    this.snapshot = plotId === 'hub' ? HUB : feat ? feat.data : this.mode === 'live' ? published(db.plots[plotId]) : null;
    if (this.mode === 'live' && !this.snapshot) throw new Error('Not published');
    this.cats = plotId === 'hub' ? makeCats(HUB) : null; // the hub has cats
    this.setMetadata({ plotId, mode: this.mode });
    // Intent only: the held direction (one axis). The tick turns and steps on the grid.
    this.onMessage('input', (c, m) => { const p = this.players.get(c.sessionId); if (!p) return;
      const dx = Math.sign(+m?.dx || 0), dy = Math.sign(+m?.dy || 0);
      p.want = dx < 0 ? 2 : dx > 0 ? 3 : dy < 0 ? 1 : dy > 0 ? 0 : -1; });
    // Appearance: a preset ('look', index) or a character the player drew ('skin', validated like any character).
    // Custom skins are shown to everyone in the room without review. See moderation in CLAUDE.md.
    this.onMessage('look', (c, v) => { const p = this.players.get(c.sessionId); if (!p) return; p.av = avatar(v);
      if (p.skin) { p.skin = null; this.broadcast('skin', { id: c.sessionId, char: null }); } });
    this.onMessage('skin', (c, ch) => {
      const p = this.players.get(c.sessionId); if (!p || Date.now() - p.skinAt < 2000) return;
      const skin = R.cleanChar(ch); if (!skin) return c.send('notice', 'That character was rejected.');
      p.skinAt = Date.now(); p.skin = skin; this.broadcast('skin', { id: c.sessionId, char: skin });
    });
    this.onMessage('chat', (c, m) => { const p = this.players.get(c.sessionId);
      if (!p || Date.now() - p.chatAt < 1000) return; const text = R.str(m, 120).trim(); if (!text) return;
      p.chatAt = Date.now(); this.broadcast('chat', { id: c.sessionId, text }); });
    this.onMessage('talk', c => this.talk(c));
    this.onMessage('choose', (c, i) => this.choose(c, i));
    // Forget my progress here (items and flags) and start again from the spawn point.
    this.onMessage('reset', c => { const p = this.players.get(c.sessionId); if (!p) return;
      p.have.clear(); p.talking = null; this.keep(p); Object.assign(p, this.data().spawn, { want: -1, walking: false });
      this.sync(c, p); c.send('notice', 'Progress forgotten. Back to the start.'); });
    this.onMessage('op', (c, op) => {
      const p = this.players.get(c.sessionId); if (this.mode !== 'draft' || !p) return;
      const plot = db.plots[this.plotId]; if (!role(plot, p.uid)) return;
      const done = R.applyOp(plot.draft, op);
      if (done) { save(this.plotId); this.broadcast('op', done); if (/npc|item/.test(done.type)) this.syncAll(); } else c.send('notice', 'That edit was rejected.');
    });
    this.setSimulationInterval(dt => this.tick(Math.min(dt, 100) / 1000), 50);
  }
  data() { return this.snapshot || db.plots[this.plotId].draft; }
  // The account comes from the session cookie on the WebSocket upgrade. Guests may walk and visit, not build.
  onAuth(client, o, req) {
    if (o.plotId !== this.plotId || (o.mode === 'draft') !== (this.mode === 'draft')) return false;
    const user = auth.userOf(req), uid = uidOf(user);
    if (this.mode === 'draft' && !role(db.plots[this.plotId], uid)) return false;
    return { uid, name: user && nameOf(user) };
  }
  // Logged-in players always appear under their account name (Discord display name), so nobody can pose as someone else.
  onJoin(client, o, { uid, name }) {
    const d = this.data(), plot = db.plots[this.plotId] || FEATURED[this.plotId];
    // Logged-in players keep their items and story flags in live worlds. Drafts (builders testing) and guests start fresh.
    const have = this.mode === 'live' && uid ? loadProgress(uid, this.plotId) : new Map();
    const p = { name: name || R.str(o.name, 16).trim() || R.guestName(), uid, x: d.spawn.x, y: d.spawn.y,
      dir: 0, want: -1, busy: 0, walking: false, av: avatar(o.avatar), skin: null, skinAt: 0, have, chatAt: 0, talking: null };
    this.players.set(client.sessionId, p);
    client.send('init', { id: client.sessionId, mode: this.mode, role: role(db.plots[this.plotId], p.uid), featured: !!FEATURED[this.plotId],
      title: plot?.title || 'Spawn Hub', owner: plot?.ownerName || 'Developers',
      data: this.mode === 'draft' ? d : publicView(d), x: p.x, y: p.y });
    client.send('skins', [...this.players].filter(([, q]) => q.skin).map(([id, q]) => [id, q.skin]));
    if (this.cats) client.send('cats', catView(this.cats));
    this.sync(client, p);
  }
  onLeave(c) { this.players.delete(c.sessionId); }
  onDispose() { live.delete(this); }
  // Grid movement: players stand on whole tiles. A step commits the destination at once; clients animate it over STEP.
  tick(dt) {
    const d = this.data();
    for (const p of this.players.values()) {
      p.busy -= dt; if (p.busy > 0) continue;
      if (p.want < 0) { p.busy = 0; p.walking = false; continue; }
      if (p.want !== p.dir && !p.walking) { p.dir = p.want; p.busy = R.TURN; continue; }
      p.dir = p.want; const [dx, dy] = R.DIRS[p.dir];
      if (R.blocked(d, p.x + dx, p.y + dy, p.have)) { p.busy = 0; p.walking = false; continue; }
      p.x += dx; p.y += dy; p.busy = Math.max(p.busy, -R.STEP) + R.STEP; p.walking = true;
    }
    this.broadcast('state', [...this.players].map(([id, p]) => [id, p.name, p.x, p.y, p.dir, p.av]));
    if (this.cats && tickCats(this.cats, d, [...this.players.values()], dt, Date.now() / 1000)) this.broadcast('cats', catView(this.cats));
  }
  near(p, n) { return Math.abs(p.x - n.x) + Math.abs(p.y - n.y) === 1; }
  // Tells a player what changed: their bag (items this world defines; hidden flags stay here), which NPCs they cannot see,
  // and a notice for items won or handed over. Saves progress when something changed.
  sync(c, p, changes = []) {
    const d = this.data(), items = d.items || [], name = k => items.find(i => i.key === k)?.name;
    c.send('inv', items.filter(i => p.have.has(i.key)).map(i => [i.key, p.have.get(i.key)]));
    c.send('hidden', d.npcs.map((n, i) => R.shown(n, p.have) ? -1 : i).filter(i => i >= 0));
    const said = changes.filter(([k]) => name(k)).map(([k, n]) => `${n > 0 ? 'You got' : 'Handed over'}: ${name(k)}${Math.abs(n) > 1 ? ' ×' + Math.abs(n) : ''}`);
    if (said.length) c.send('notice', said.join(' · '));
    if (changes.length) this.keep(p);
  }
  syncAll() { for (const c of this.clients) { const p = this.players.get(c.sessionId); if (p) this.sync(c, p); } }
  keep(p) { if (this.mode === 'live' && p.uid) saveProgress(p.uid, this.plotId, p.have); }
  // Shows a scene (after a reply, if any). '@Name:' at the start of a piece keeps the right speaker when texts are joined.
  say(c, p, n, reply, r) {
    const texts = [reply, r?.text].filter(Boolean);
    p.talking = r && r.choices.length ? { n, s: r.s, choices: r.choices } : null;
    c.send('dialog', texts.length || p.talking ? { name: n.name, text: texts.join('\n\n') || '...', choices: (r?.choices || []).map(x => x.label) } : { end: true });
  }
  choose(c, i) {
    const p = this.players.get(c.sessionId), t = p?.talking, v = t?.choices[i];
    if (!v || !this.near(p, t.n) || !R.shown(t.n, p.have)) return;
    const res = R.pickChoice(t.n, t.s, v.i, p.have); if (!res) return;
    const r = res.next >= 0 ? R.playScene(t.n, res.next, p.have) : null;
    this.say(c, p, t.n, res.reply, r); this.sync(c, p, [...res.changes, ...(r?.changes || [])]);
  }
  talk(c) {
    const p = this.players.get(c.sessionId); if (!p) return;
    const [dx, dy] = R.DIRS[p.dir], n = this.data().npcs.find(n => n.x === p.x + dx && n.y === p.y + dy && R.shown(n, p.have));
    if (!n) { // no NPC in front: maybe a cat to pet
      const cat = this.cats?.find(k => k.x === p.x + dx && k.y === p.y + dy);
      if (cat && petCat(cat, OPPOSITE[p.dir], Date.now() / 1000)) { this.broadcast('pet', { id: cat.id, by: c.sessionId }); this.broadcast('cats', catView(this.cats)); }
      return;
    }
    this.broadcast('face', { x: n.x, y: n.y, dir: OPPOSITE[p.dir], ...(n.emote && { emote: n.emote }) }); // everyone sees the NPC turn (and dance)
    const s = R.pickScene(n, p.have);
    if (s < 0) { p.talking = null; return c.send('dialog', { name: n.name, text: '...', choices: [] }); }
    const r = R.playScene(n, s, p.have); this.say(c, p, n, '', r); this.sync(c, p, r.changes);
  }
}

const app = express(); app.set('trust proxy', TRUST_PROXY); app.use(express.json({ limit: '20kb' }));
let stopping = false; // /healthz answers 503 while shutting down so a load balancer stops sending traffic
app.get('/healthz', (req, res) => { try { ping(); res.status(stopping ? 503 : 200).json({ ok: !stopping }); } catch { res.status(503).json({ ok: false }); } });
app.use(auth.router);
app.use(express.static(path.join(__dirname, '..', 'public')));
const hits = new Map(); setInterval(() => hits.clear(), 60000).unref();
app.use('/api', (req, res, next) => { const n = (hits.get(req.ip) || 0) + 1; hits.set(req.ip, n); n > 120 ? res.status(429).json({ error: 'Slow down' }) : next(); });
app.use('/api', (req, res, next) => { req.uid = uidOf(req.user = auth.userOf(req)); next(); });
const token = req => req.get('x-token') || ''; // the pre-login browser token, only used by /api/me and /api/attach
const needLogin = (req, res, next) => req.uid ? next() : res.status(401).json({ error: 'Log in first' });
// What a pre-login browser token still holds: plots it owns or builds, and likes.
const legacy = h => Object.values(db.plots).filter(p => p.owner === h || p.builders.includes(h) || p.likes.includes(h));
const admin = (req, res, next) => ADMIN_KEY && req.get('x-admin') === ADMIN_KEY ? next() : res.status(403).json({ error: 'Admin only' });
const fail = (res, msg, code = 400) => res.status(code).json({ error: msg });

app.get('/api/worlds', (req, res) => res.json([...Object.values(FEATURED).map(f => ({ id: f.id, title: f.title, owner: f.ownerName, featured: true, version: 0 })),
  ...Object.values(db.plots).filter(p => p.versions.length && !p.hidden)
    .map(p => ({ id: p.id, title: p.title, owner: p.ownerName, likes: p.likes.length, version: p.versions.at(-1).n }))
    .sort((a, b) => b.likes - a.likes)]));
app.get('/api/me', (req, res) => { const t = token(req), u = req.user;
  res.json({ user: u && { name: nameOf(u), provider: u.provider, avatar: u.avatar || null }, providers: auth.enabled,
    legacy: u && !u.attached && t.length >= 16 ? legacy(hash(t)).length : 0 }); });
// Once per account: take over what this browser's pre-login token owns, builds and liked. Then the token holds nothing.
app.post('/api/attach', needLogin, (req, res) => {
  const t = token(req), h = hash(t), u = req.uid, found = t.length >= 16 ? legacy(h) : [];
  if (!found.length) return fail(res, 'Nothing to attach');
  if (req.user.attached) return fail(res, 'This account already attached a browser');
  if (found.some(p => p.owner === h) && Object.values(db.plots).some(p => p.owner === u)) return fail(res, 'This account already owns a plot');
  if (!markAttached(req.user.id)) return fail(res, 'This account already attached a browser');
  for (const p of found) {
    if (p.owner === h) { p.owner = u; p.ownerName = nameOf(req.user); }
    p.builders = [...new Set(p.builders.map(b => b === h ? u : b))].filter(b => b !== p.owner);
    p.likes = [...new Set(p.likes.map(l => l === h ? u : l))];
    save(p.id);
  }
  res.json({ plots: found.length });
});
app.get('/api/mine', (req, res) => res.json(Object.values(db.plots).filter(p => role(p, req.uid))
  .map(p => ({ id: p.id, title: p.title, role: role(p, req.uid), status: p.pending ? 'in review' : p.hidden ? 'delisted' : p.versions.length ? 'live' : 'draft',
    invite: role(p, req.uid) === 'owner' ? p.invite : undefined }))));
// One free plot per account.
app.post('/api/claim', needLogin, (req, res) => {
  if (Object.values(db.plots).some(p => p.owner === req.uid)) return fail(res, 'You already own a plot');
  const id = rand(4);
  db.plots[id] = { id, owner: req.uid, ownerName: nameOf(req.user), title: R.str(req.body.title, 40).trim() || 'Untitled land',
    builders: [], invite: rand(8), draft: newPlot(), pending: null, versions: [], likes: [], hidden: false };
  save(id); res.json({ id });
});
app.post('/api/join-team', needLogin, (req, res) => {
  const p = Object.values(db.plots).find(p => p.invite === req.body.invite); if (!p) return fail(res, 'Invalid invite');
  if (!role(p, req.uid)) { if (p.builders.length >= 5) return fail(res, 'Team is full'); p.builders.push(req.uid); p.invite = rand(8); save(p.id); }
  res.json({ id: p.id });
});
app.post('/api/plots/:id/submit', (req, res) => {
  const p = db.plots[req.params.id]; if (role(p, req.uid) !== 'owner') return fail(res, 'Owner only', 403);
  const problems = R.readiness(p.draft); if (problems.length) return fail(res, problems.join(' '));
  p.pending = clone(p.draft); save(p.id); res.json({ ok: true });
});
// One like per account.
app.post('/api/plots/:id/like', needLogin, (req, res) => {
  const p = db.plots[req.params.id]; if (!p) return fail(res, 'No such plot');
  if (!p.likes.includes(req.uid)) { p.likes.push(req.uid); save(p.id); } res.json({ likes: p.likes.length });
});
app.post('/api/plots/:id/report', needLogin, (req, res) => {
  if (!db.plots[req.params.id] || db.reports.length >= 1000) return fail(res, 'Cannot report');
  db.reports.push({ plot: req.params.id, reason: R.str(req.body.reason, 200), at: new Date().toISOString() }); save(); res.json({ ok: true });
});
app.get('/api/admin/queue', admin, (req, res) => res.json({ reports: db.reports.slice(-50),
  pending: Object.values(db.plots).filter(p => p.pending).map(p => ({ id: p.id, title: p.title, owner: p.ownerName, data: p.pending })) }));
app.post('/api/admin/:id/:action', admin, (req, res) => {
  const p = db.plots[req.params.id], a = req.params.action; if (!p) return fail(res, 'No such plot');
  // Versions are numbered for good (the database keeps all of them; memory keeps the last few).
  if (a === 'approve' && p.pending) { p.versions.push({ n: (p.versions.at(-1)?.n || 0) + 1, data: p.pending, at: Date.now() }); p.versions = p.versions.slice(-KEEP); p.pending = null; p.hidden = false; }
  else if (a === 'reject') p.pending = null;
  else if (a === 'delist') { p.hidden = true; for (const r of live) if (r.plotId === p.id && r.mode === 'live') r.disconnect(); }
  else return fail(res, 'Nothing to do');
  save(p.id); res.json({ ok: true });
});

const server = http.createServer(app);
const game = new Server({ gracefullyShutdown: false, transport: new WebSocketTransport({ server, maxPayload: 64 * 1024 }) });
class Guarded extends PlotRoom {
  onAuth(c, o, req) { if (db.plots[this.plotId]?.hidden && this.mode === 'live') return false; return super.onAuth(c, o, req); }
}
game.define('plot', Guarded).filterBy(['plotId', 'mode', 'v']);
// Graceful shutdown: stop taking connections, let rooms dispose, write pending changes, then exit. A stuck room cannot block it.
async function shutdown(code = 0) {
  if (stopping) return; stopping = true; console.log('Shutting down');
  setTimeout(() => { close(); process.exit(code || 1); }, 5000).unref();
  try { await game.gracefullyShutdown(false); } catch (e) { console.error(e); }
  close(); process.exit(code);
}
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => shutdown());
process.on('message', m => m === 'shutdown' && shutdown()); // for tests and process managers without signals (Windows)
// Scheduled backups (server/backup.js). The IPC message 'backup' takes one now and answers { backup } or { backupError }.
const backups = require('./backup'); backups.schedule();
process.on('message', m => m === 'backup' && backups.backup().then(r => process.send?.({ backup: r }), e => process.send?.({ backupError: e.message })));
process.on('uncaughtException', e => { console.error(e); shutdown(1); });
game.listen(PORT).then(() => console.log(`Creator World on http://localhost:${PORT}` + (ADMIN_KEY ? '' : ' (set ADMIN_KEY to enable review)')));
