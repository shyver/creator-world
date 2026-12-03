// Login with Discord or Google (OAuth 2 authorization code flow), then our own session cookie: httpOnly, SameSite=Lax, and
// Secure whenever the request came over HTTPS (set TRUST_PROXY behind a proxy so Express can tell). We ask only for an id and
// a display name, never an email. A provider is on when both its env vars are set.
const crypto = require('crypto'), express = require('express'), R = require('../shared/rules');
const { upsertUser, newSession, sessionUser, endSession, SESSION_DAYS } = require('./store');
const env = process.env, PROD = env.NODE_ENV === 'production';
const PUBLIC_URL = (env.PUBLIC_URL || `http://localhost:${+env.PORT || 2567}`).replace(/\/$/, '');
const COOKIE = 'cw_session', STATE = 'cw_oauth';

const PROVIDERS = {
  discord: { id: env.DISCORD_CLIENT_ID, secret: env.DISCORD_CLIENT_SECRET, scope: 'identify',
    auth: 'https://discord.com/oauth2/authorize', token: 'https://discord.com/api/oauth2/token', me: 'https://discord.com/api/users/@me',
    // Display name, else the username. Avatar from Discord's CDN (none if they never set one).
    profile: u => [u.id, u.global_name || u.username, u.avatar && /^\w+$/.test(u.avatar) && /^\d+$/.test(u.id) ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64` : null] },
  google: { id: env.GOOGLE_CLIENT_ID, secret: env.GOOGLE_CLIENT_SECRET, scope: 'openid profile',
    auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', me: 'https://openidconnect.googleapis.com/v1/userinfo',
    profile: u => [u.sub, u.given_name || u.name, /^https:\/\/[\w.-]+\.googleusercontent\.com\//.test(u.picture || '') ? u.picture : null] },
};
// Tests point the providers at a fake server. Never in production.
if (env.OAUTH_TEST_BASE && !PROD) for (const [k, p] of Object.entries(PROVIDERS)) for (const f of ['auth', 'token', 'me']) p[f] = `${env.OAUTH_TEST_BASE}/${k}/${f}`;
// DEV_LOGIN=1 adds a one-click local login for development and tests. Refused in production.
const DEV = env.DEV_LOGIN === '1' && !PROD;
if (env.DEV_LOGIN === '1' && PROD) console.warn('DEV_LOGIN ignored because NODE_ENV=production');
const enabled = [...Object.keys(PROVIDERS).filter(k => PROVIDERS[k].id && PROVIDERS[k].secret), ...(DEV ? ['dev'] : [])];

const cookies = h => Object.fromEntries((h || '').split(';').map(c => c.trim().split('=')).filter(([k, v]) => k && v)
  .map(([k, ...v]) => { try { return [k, decodeURIComponent(v.join('='))]; } catch { return [k, '']; } }));
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
// The account behind a request or a WebSocket upgrade, from the session cookie. null for guests.
const userOf = req => sessionUser(cookies(req.headers.cookie)[COOKIE]);

function login(req, res, provider, subject, name, avatar) {
  const u = upsertUser(provider, subject, R.str(name, 32).trim() || 'Player', avatar || null);
  res.cookie(COOKIE, newSession(u.id), { httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/', maxAge: SESSION_DAYS * 86400000 });
  res.redirect('/');
}

const router = express.Router();
router.get('/auth/dev', (req, res) => DEV ? login(req, res, 'dev', R.str(req.query.as, 32) || 'local', R.str(req.query.as, 32) || 'Dev') : res.sendStatus(404));
router.get('/auth/:provider', (req, res) => {
  const p = enabled.includes(req.params.provider) && PROVIDERS[req.params.provider]; if (!p) return res.sendStatus(404);
  const state = crypto.randomBytes(16).toString('hex');
  res.cookie(STATE, state, { httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/auth', maxAge: 600000 });
  res.redirect(`${p.auth}?${new URLSearchParams({ client_id: p.id, redirect_uri: `${PUBLIC_URL}/auth/${req.params.provider}/callback`,
    response_type: 'code', scope: p.scope, state })}`);
});
router.get('/auth/:provider/callback', async (req, res) => {
  const name = req.params.provider, p = enabled.includes(name) && PROVIDERS[name]; if (!p) return res.sendStatus(404);
  const want = cookies(req.headers.cookie)[STATE]; res.clearCookie(STATE, { path: '/auth' });
  try {
    if (!req.query.code || !same(String(req.query.state), want)) throw new Error('bad state');
    const signal = AbortSignal.timeout(8000);
    const t = await (await fetch(p.token, { method: 'POST', signal, headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({ client_id: p.id, client_secret: p.secret, grant_type: 'authorization_code', code: String(req.query.code),
        redirect_uri: `${PUBLIC_URL}/auth/${name}/callback` }) })).json();
    if (!t.access_token) throw new Error('no token');
    const [subject, display, avatar] = p.profile(await (await fetch(p.me, { signal, headers: { authorization: 'Bearer ' + t.access_token } })).json());
    if (!subject) throw new Error('no profile');
    login(req, res, name, subject, display, avatar);
  } catch (e) { console.error(`Login with ${name} failed: ${e.message}`); res.redirect('/?login=failed'); }
});
router.post('/auth/logout', (req, res) => { endSession(cookies(req.headers.cookie)[COOKIE]); res.clearCookie(COOKIE, { path: '/' }); res.json({ ok: true }); });

module.exports = { router, userOf, enabled };
