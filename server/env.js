// Loads KEY=value lines from .env (or the file in ENV_FILE; ENV_FILE= empty turns it off) into process.env.
// Variables already set win, so the shell, Docker and tests can override it. Must be required before anything reads env.
const fs = require('fs'), path = require('path');
const file = process.env.ENV_FILE ?? path.join(__dirname, '..', '.env');
if (file && fs.existsSync(file)) {
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/); if (!m) continue;
    let v = m[2]; const q = v[0];
    if ((q === '"' || q === "'") && v.endsWith(q) && v.length > 1) v = v.slice(1, -1); else v = v.replace(/\s+#.*$/, '');
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
