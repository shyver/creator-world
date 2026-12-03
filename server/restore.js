// Restore a backup: npm run restore -- <snapshot file | latest>   (npm run restore alone lists the snapshots)
// The server must be stopped. The snapshot is checked first, the current database is saved as
// world.before-restore-<UTC time>.db next to it, and then the snapshot replaces world.db.
require('./env');
const fs = require('fs'), path = require('path'), Database = require('better-sqlite3');
const env = process.env, DIR = env.DATA_DIR || path.join(__dirname, '..', 'data'), FILE = path.join(DIR, 'world.db');
const BACKUP_DIR = env.BACKUP_DIR || path.join(DIR, 'backups'), PORT = +env.PORT || 2567;
const NAME = /^world-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z\.db$/;
const die = m => { console.error(m); process.exit(1); };
const snapshots = () => fs.existsSync(BACKUP_DIR) ? fs.readdirSync(BACKUP_DIR).filter(f => NAME.test(f)).sort() : [];

async function main() {
  const arg = process.argv[2];
  if (!arg) {
    const all = snapshots(); console.log(all.length ? `Snapshots in ${BACKUP_DIR} (oldest first):` : `No snapshots in ${BACKUP_DIR}`);
    for (const f of all) console.log(`  ${f}  ${fs.statSync(path.join(BACKUP_DIR, f)).size} bytes`);
    if (all.length) console.log('Restore one with: npm run restore -- <file or latest>');
    return;
  }
  const src = arg === 'latest' ? (snapshots().length ? path.join(BACKUP_DIR, snapshots().at(-1)) : die(`No snapshots in ${BACKUP_DIR}`))
    : fs.existsSync(arg) ? arg : path.join(BACKUP_DIR, arg);
  if (!fs.existsSync(src)) die(`Not found: ${arg}`);

  // Refuse while a server answers on this port: it would keep writing its own copy over ours.
  const up = await fetch(`http://127.0.0.1:${PORT}/healthz`, { signal: AbortSignal.timeout(2000) }).then(() => true, () => false);
  if (up) die(`The server is running on port ${PORT}. Stop it first, then restore.`);

  const s = new Database(src, { readonly: true, fileMustExist: true });
  let check, plots;
  try {
    check = s.pragma('integrity_check').map(r => r.integrity_check).join('; ');
    plots = check === 'ok' && s.prepare('SELECT COUNT(*) c FROM plots').get().c;
  } catch (e) { check = e.message; } finally { s.close(); }
  if (check !== 'ok') die(`Not restoring: ${src} failed the integrity check (${check})`);

  fs.mkdirSync(DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  if (fs.existsSync(FILE)) {
    // One consistent file (WAL folded in) so the old state can itself be restored later.
    const keep = path.join(DIR, `world.before-restore-${stamp}.db`), cur = new Database(FILE);
    try { await cur.backup(keep); } finally { cur.close(); }
    const k = new Database(keep); try { k.pragma('journal_mode = DELETE'); } finally { k.close(); }
    console.log(`Saved the current database as ${keep}`);
  }
  const tmp = FILE + '.restore-tmp';
  fs.copyFileSync(src, tmp);
  for (const f of [FILE + '-wal', FILE + '-shm']) fs.rmSync(f, { force: true });
  fs.renameSync(tmp, FILE);
  console.log(`Restored ${src} (${plots} plots) into ${FILE}. Start the server again.`);
}
main().catch(e => die(e.stack || e.message));
