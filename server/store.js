// Storage: SQLite (better-sqlite3, WAL) in DATA_DIR/world.db. The server works on the in-memory `db` object and calls
// save(plotId) after a change; flush() writes the changed plots, new versions and new reports in one transaction.
// Published versions are insert-only (a trigger refuses UPDATE/DELETE). The memory copy keeps the last 5 per plot.
const fs = require('fs'), crypto = require('crypto'), path = require('path'), Database = require('better-sqlite3'), { upgrade } = require('../shared/rules');
const DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data'), FILE = path.join(DIR, 'world.db'), JSONFILE = path.join(DIR, 'world.json');
const KEEP = 5; // versions held in memory per plot (all stay in the database)
fs.mkdirSync(DIR, { recursive: true });
const sql = new Database(FILE);
sql.pragma('journal_mode = WAL'); sql.pragma('synchronous = NORMAL'); sql.pragma('foreign_keys = ON');
sql.exec(`
  CREATE TABLE IF NOT EXISTS plots (id TEXT PRIMARY KEY, owner TEXT NOT NULL, meta TEXT NOT NULL, draft TEXT NOT NULL, pending TEXT);
  CREATE TABLE IF NOT EXISTS versions (plot TEXT NOT NULL REFERENCES plots(id), n INTEGER NOT NULL, at INTEGER NOT NULL, data TEXT NOT NULL,
    PRIMARY KEY (plot, n));
  CREATE TRIGGER IF NOT EXISTS versions_no_update BEFORE UPDATE ON versions BEGIN SELECT RAISE(ABORT, 'published versions are immutable'); END;
  CREATE TRIGGER IF NOT EXISTS versions_no_delete BEFORE DELETE ON versions BEGIN SELECT RAISE(ABORT, 'published versions are immutable'); END;
  CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY, plot TEXT NOT NULL, reason TEXT NOT NULL, at TEXT NOT NULL);
  -- Accounts (Discord/Google login). Sessions store only a hash of the cookie value.
  CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, provider TEXT NOT NULL, subject TEXT NOT NULL, name TEXT NOT NULL,
    created INTEGER NOT NULL, UNIQUE (provider, subject));
  CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  -- Story progress of an account in a world: its items and flags as JSON [[key, count], ...].
  CREATE TABLE IF NOT EXISTS progress (user TEXT NOT NULL, plot TEXT NOT NULL, data TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user, plot));
`);

// users.attached: set once the account has taken over a pre-login browser token's plots (added after the first SQLite release).
// users.avatar: the provider's profile picture URL, refreshed on each login.
const userCols = sql.prepare('PRAGMA table_info(users)').all().map(c => c.name);
if (!userCols.includes('attached')) sql.exec('ALTER TABLE users ADD COLUMN attached INTEGER NOT NULL DEFAULT 0');
if (!userCols.includes('avatar')) sql.exec('ALTER TABLE users ADD COLUMN avatar TEXT');

const META_SKIP = new Set(['draft', 'pending', 'versions']);
const meta = p => JSON.stringify(Object.fromEntries(Object.entries(p).filter(([k]) => !META_SKIP.has(k))));
const q = {
  plot: sql.prepare('INSERT INTO plots (id, owner, meta, draft, pending) VALUES (@id, @owner, @meta, @draft, @pending) ' +
    'ON CONFLICT (id) DO UPDATE SET owner = @owner, meta = @meta, draft = @draft, pending = @pending'),
  version: sql.prepare('INSERT OR IGNORE INTO versions (plot, n, at, data) VALUES (?, ?, ?, ?)'),
  report: sql.prepare('INSERT INTO reports (plot, reason, at) VALUES (?, ?, ?)'),
};
const dirty = new Set(); let savedReports = 0;
const write = sql.transaction(() => {
  for (const id of dirty) {
    const p = db.plots[id]; if (!p) continue;
    q.plot.run({ id, owner: p.owner, meta: meta(p), draft: JSON.stringify(p.draft), pending: p.pending ? JSON.stringify(p.pending) : null });
    for (const v of p.versions) q.version.run(id, v.n, v.at, JSON.stringify(v.data));
  }
  for (const r of db.reports.slice(savedReports)) q.report.run(r.plot, r.reason, r.at);
});

// One-time import of the old JSON file. It is renamed, not deleted, so it stays as a backup.
function importJson() {
  if (!fs.existsSync(JSONFILE) || sql.prepare('SELECT COUNT(*) c FROM plots').get().c) return;
  const old = JSON.parse(fs.readFileSync(JSONFILE));
  for (const p of Object.values(old.plots || {})) { p.versions = (p.versions || []).map((v, i) => ({ n: v.n || i + 1, ...v })); db.plots[p.id] = p; dirty.add(p.id); }
  db.reports.push(...(old.reports || []));
  write(); dirty.clear(); savedReports = db.reports.length;
  fs.renameSync(JSONFILE, JSONFILE + '.migrated');
  console.log(`Imported ${Object.keys(db.plots).length} plots from world.json into world.db (old file kept as world.json.migrated)`);
}

const db = { plots: {}, reports: [] };
importJson();
if (!Object.keys(db.plots).length) {
  const versions = sql.prepare('SELECT n, at, data FROM versions WHERE plot = ? ORDER BY n DESC LIMIT ?');
  for (const r of sql.prepare('SELECT * FROM plots').all()) {
    db.plots[r.id] = { ...JSON.parse(r.meta), draft: JSON.parse(r.draft), pending: r.pending && JSON.parse(r.pending),
      versions: versions.all(r.id, KEEP).reverse().map(v => ({ n: v.n, at: v.at, data: JSON.parse(v.data) })) };
  }
  db.reports = sql.prepare('SELECT plot, reason, at FROM reports ORDER BY id').all(); savedReports = db.reports.length;
}
// Bring older saves up to the current plot format (see upgrade in shared/rules.js).
for (const p of Object.values(db.plots)) { upgrade(p.draft); upgrade(p.pending); p.versions.forEach(v => upgrade(v.data)); }

let timer = null;
function flush() { clearTimeout(timer); timer = null; if (!sql.open) return; write(); dirty.clear(); savedReports = db.reports.length; }
// save(id) marks a plot changed; save() alone flushes new reports. Writes are batched for up to a second.
const save = id => { if (id) dirty.add(id); timer ||= setTimeout(flush, 1000); };
const close = () => { if (sql.open) { flush(); sql.close(); } };
const ping = () => sql.prepare('SELECT 1').get();
// Accounts and sessions are written at once (no batching): logins are rare and must not be lost.
const sha = s => crypto.createHash('sha256').update(s).digest('hex'), DAY = 86400000, SESSION_DAYS = 30;
const a = {
  user: sql.prepare('INSERT INTO users (id, provider, subject, name, avatar, created) VALUES (?, ?, ?, ?, ?, ?) ' +
    'ON CONFLICT (provider, subject) DO UPDATE SET name = excluded.name, avatar = excluded.avatar RETURNING *'),
  session: sql.prepare('INSERT INTO sessions (id, user, expires) VALUES (?, ?, ?)'),
  find: sql.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user WHERE s.id = ? AND s.expires > ?'),
  end: sql.prepare('DELETE FROM sessions WHERE id = ?'),
  expired: sql.prepare('DELETE FROM sessions WHERE expires <= ?'),
  attach: sql.prepare('UPDATE users SET attached = 1 WHERE id = ? AND attached = 0'),
};
// Name and avatar come from the provider and are refreshed on every login, so a Discord rename shows up next time.
const upsertUser = (provider, subject, name, avatar = null) => a.user.get(crypto.randomBytes(8).toString('hex'), provider, String(subject), name, avatar, Date.now());
// Returns the raw session id for the cookie; only its hash is stored.
const newSession = user => { const raw = crypto.randomBytes(32).toString('base64url'); a.expired.run(Date.now()); a.session.run(sha(raw), user, Date.now() + SESSION_DAYS * DAY); return raw; };
const sessionUser = raw => raw ? a.find.get(sha(raw), Date.now()) || null : null;
const endSession = raw => raw && a.end.run(sha(raw));
const markAttached = id => a.attach.run(id).changes === 1;
// Progress is written at once: it changes only when someone talks, and losing an item would hurt.
const pq = { get: sql.prepare('SELECT data FROM progress WHERE user = ? AND plot = ?'), del: sql.prepare('DELETE FROM progress WHERE user = ? AND plot = ?'),
  put: sql.prepare('INSERT INTO progress (user, plot, data, at) VALUES (?, ?, ?, ?) ON CONFLICT (user, plot) DO UPDATE SET data = excluded.data, at = excluded.at') };
const loadProgress = (user, plot) => { try { return new Map(JSON.parse(pq.get.get(user, plot)?.data || '[]')); } catch { return new Map(); } };
const saveProgress = (user, plot, have) => have.size ? pq.put.run(user, plot, JSON.stringify([...have]), Date.now()) : pq.del.run(user, plot);
const versionCount = id => sql.prepare('SELECT COUNT(*) c FROM versions WHERE plot = ?').get(id).c;
// A consistent copy of the live database (SQLite's online backup API), taken without pausing the game. Pending changes go in first.
const snapshot = async file => { flush(); await sql.backup(file); };
module.exports = { db, save, flush, close, ping, snapshot, loadProgress, saveProgress, DIR, FILE, versionCount, KEEP, upsertUser, newSession, sessionUser, endSession, markAttached, SESSION_DAYS };
