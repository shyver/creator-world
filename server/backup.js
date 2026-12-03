// Backups: every BACKUP_HOURS (default 6, 0 = off) the live database is copied with SQLite's online backup API into
// BACKUP_DIR (default DATA_DIR/backups) as world-<UTC time>.db, checked with PRAGMA integrity_check, and only the newest
// BACKUP_KEEP (default 28, a week at 6h) are kept. BACKUP_CMD, if set, then runs in a shell with BACKUP_FILE set to the new
// snapshot, to copy it off the box (for example: rclone copy "$BACKUP_FILE" remote:creator-world). Restore: server/restore.js.
const fs = require('fs'), path = require('path'), { exec } = require('child_process'), Database = require('better-sqlite3');
const { snapshot, DIR } = require('./store');
const env = process.env;
const BACKUP_DIR = env.BACKUP_DIR || path.join(DIR, 'backups');
const HOURS = env.BACKUP_HOURS === undefined || env.BACKUP_HOURS === '' ? 6 : +env.BACKUP_HOURS;
const KEEP = Math.max(1, Math.floor(+env.BACKUP_KEEP || 28));
const CMD = env.BACKUP_CMD || '', CMD_TIMEOUT = 10 * 60000;
const NAME = /^world-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z\.db$/;

// Makes a fresh snapshot one self-contained file (no -wal/-shm beside it), then returns 'ok' or SQLite's list of problems.
// The server turns WAL back on when it opens a restored file.
function seal(file) {
  const d = new Database(file, { fileMustExist: true });
  try { d.pragma('journal_mode = DELETE'); return d.pragma('integrity_check').map(r => r.integrity_check).join('; '); } finally { d.close(); }
}
const list = () => fs.existsSync(BACKUP_DIR) ? fs.readdirSync(BACKUP_DIR).filter(f => NAME.test(f)).sort() : [];
const offbox = file => new Promise(done => exec(CMD, { env: { ...env, BACKUP_FILE: file }, timeout: CMD_TIMEOUT, windowsHide: true },
  (e, out, err) => done(e ? `failed: ${(err || e.message).trim().slice(0, 300)}` : 'ok')));

let running = null;
// One snapshot at a time; a second call while one runs gets the same result.
function backup() {
  return running ||= (async () => {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const name = `world-${new Date().toISOString().replace(/[:.]/g, '-')}.db`, file = path.join(BACKUP_DIR, name), tmp = file + '.tmp';
    try {
      await snapshot(tmp);
      const check = seal(tmp);
      if (check !== 'ok') throw new Error(`snapshot failed integrity_check: ${check}`);
      fs.renameSync(tmp, file);
    } catch (e) { for (const f of [tmp, tmp + '-wal', tmp + '-shm']) fs.rmSync(f, { force: true }); throw e; }
    const old = list().slice(0, -KEEP); for (const f of old) fs.rmSync(path.join(BACKUP_DIR, f), { force: true });
    const copied = CMD ? await offbox(file) : 'off';
    console.log(`Backup ${name} (${fs.statSync(file).size} bytes), pruned ${old.length}, off-box copy ${copied}`);
    return { file, pruned: old.length, offbox: copied };
  })().finally(() => { running = null; });
}

function schedule() {
  if (!(HOURS > 0)) return null;
  return setInterval(() => backup().catch(e => console.error('Backup failed:', e.message)), HOURS * 3600000).unref();
}

module.exports = { backup, schedule, seal, list, BACKUP_DIR, NAME };
