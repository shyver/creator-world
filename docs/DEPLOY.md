# Deploying Creator World

Creator World runs as one Node 20 process. It serves the API, the client and the WebSocket rooms on one port (`PORT`, default
2567) and keeps its data in SQLite in `DATA_DIR`. In production it must sit behind a reverse proxy that handles TLS, so players
get HTTPS and WSS. The client connects to `wss://` on its own when the page is served over `https://`.

## Settings (environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | 2567 | HTTP and WebSocket port |
| `DATA_DIR` | `./data` | Folder for `world.db` (SQLite, WAL). Keep it on persistent storage |
| `ADMIN_KEY` | empty | Enables the Review panel. Use a long random value |
| `TRUST_PROXY` | off | Number of proxies in front (for example `1`) or a subnet list. Needed so the rate limit sees each player's real IP instead of the proxy's |
| `PUBLIC_URL` | `http://localhost:PORT` | The address players open. Login redirect URIs are built from it |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | | Discord login, on when both are set |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | | Google login, on when both are set |
| `DEV_LOGIN` | off | `1` adds a one-click local login. Ignored when `NODE_ENV=production` |
| `BACKUP_DIR` | `DATA_DIR/backups` | Where snapshots go |
| `BACKUP_HOURS` | 6 | Hours between snapshots. `0` turns them off |
| `BACKUP_KEEP` | 28 | Snapshots kept in `BACKUP_DIR` (28 at 6 hours is a week) |
| `BACKUP_CMD` | empty | Shell command run after each snapshot with `BACKUP_FILE` set, to copy it off the server |
| `DOMAIN` | | Only for the Docker Compose setup: the public hostname Caddy gets a certificate for |

`.env.example` lists them. Copy it to `.env`, which git ignores. The server reads `.env` from the project folder when it starts
(`server/env.js`). Variables already set in the environment win, and `ENV_FILE` points it at another file (empty turns it off).

## Login (Discord and Google)

Guests can walk and visit. Claiming, building, liking and reporting need an account. Set up at least one provider:

- **Discord:** in the [Developer Portal](https://discord.com/developers/applications), create an application. Under OAuth2, add the
  redirect `https://YOUR_DOMAIN/auth/discord/callback`, then copy the client ID and secret into `.env`. We only ask for `identify`.
- **Google:** in [Google Cloud credentials](https://console.cloud.google.com/apis/credentials), create an OAuth client ID of type
  "Web application" with the redirect `https://YOUR_DOMAIN/auth/google/callback`. The consent screen needs only `openid` and
  `profile` (no email). Copy the client ID and secret into `.env`.

Set `PUBLIC_URL=https://YOUR_DOMAIN`. Behind TLS with `TRUST_PROXY` set, the session cookie is `Secure`, `HttpOnly` and
`SameSite=Lax`, and lasts 30 days. The database stores only a hash of it. For local testing of a real provider, register
`http://localhost:2567/auth/<provider>/callback` as an extra redirect URI.

## Option A: Docker Compose with Caddy (recommended)

On a Linux server with Docker and a DNS record for your domain pointing at it, with ports 80 and 443 open:

```sh
git clone https://github.com/shyver/creator-world && cd creator-world
cp .env.example .env    # set DOMAIN and ADMIN_KEY
docker compose up -d --build
```

Caddy gets and renews a Let's Encrypt certificate, redirects HTTP to HTTPS and proxies WebSockets. The game data lives in the
`data` volume. To update, run `git pull && docker compose up -d --build`.

## Option B: Node and a proxy on the host

1. Install Node 20, then run `npm ci && npm run build`.
2. Run `node server/index.js` under a process manager with `TRUST_PROXY=1`, `ADMIN_KEY` and a `DATA_DIR` on persistent disk.
   A systemd example:
   ```ini
   [Service]
   WorkingDirectory=/srv/creator-world
   ExecStart=/usr/bin/node server/index.js
   Environment=TRUST_PROXY=1 DATA_DIR=/var/lib/creator-world
   EnvironmentFile=/etc/creator-world.env
   Restart=always
   User=creator-world
   KillSignal=SIGTERM
   TimeoutStopSec=15
   ```
3. Put Caddy (the same `Caddyfile`, with `reverse_proxy localhost:2567`) or nginx in front. nginx needs the WebSocket headers
   (`proxy_http_version 1.1; proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade";`) and
   `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`.

Do not expose port 2567 to the internet directly: without the proxy there is no TLS.

## Health and shutdown

- `GET /healthz` returns `200 {"ok":true}` when the server and database answer. It returns `503` while the server shuts down,
  so a load balancer stops sending players there. The Docker image uses it as its `HEALTHCHECK`.
- On `SIGTERM` or `SIGINT`, the server stops taking connections, disconnects players cleanly, writes any pending changes to the
  database, and exits 0. If something hangs, it still writes and exits after 5 seconds, so give the process manager a stop
  timeout of at least 10 seconds. Process managers that cannot send signals (for example on Windows) can send the IPC message
  `'shutdown'` instead. `test/smoke.js` tests this.
- Edits are batched for up to 1 second, so a hard kill (`SIGKILL`, a power cut) can lose about 1 second of edits. Published
  versions are already in the database by then.

## Backups and restore

Every `BACKUP_HOURS` (default 6) the server copies the live database with SQLite's online backup API, so players are not
paused. Each snapshot is one self-contained file, `world-<UTC time>.db` in `BACKUP_DIR`. It must pass `PRAGMA integrity_check`
before it is kept, and only the newest `BACKUP_KEEP` stay. Results go to the log as `Backup ...` or `Backup failed: ...`.

A snapshot on the same disk does not survive the disk, so **set up an off-box copy**. After each snapshot the server runs
`BACKUP_CMD` in a shell with `BACKUP_FILE` set to the new file. With [rclone](https://rclone.org) (S3, Backblaze B2, Google
Drive and more), after `rclone config` has made a remote called `offsite`:

```sh
BACKUP_CMD=rclone copy "$BACKUP_FILE" offsite:creator-world-backups
```

The log line says `off-box copy ok` or `off-box copy failed: ...`. Use the storage's own lifecycle rules to expire old copies.

**Docker Compose:** the image has no rclone, so copy from the host instead. Compose puts the snapshots in `./backups` next to
`docker-compose.yml`. Create it for the container's `node` user before the first start, then add a host cron job:

```sh
mkdir -p backups && sudo chown 1000:1000 backups
# crontab -e
15 */6 * * * rclone copy /srv/creator-world/backups offsite:creator-world-backups
```

**Restore** (the server must be stopped; the script refuses while `/healthz` answers on `PORT`):

```sh
npm run restore                       # list snapshots
npm run restore -- latest             # or a file name from the list, or a path to a downloaded copy
```

It checks the snapshot first and refuses a damaged one. The current database is saved next to it as
`world.before-restore-<UTC time>.db`, so a restore can itself be undone. Then start the server again. With Docker Compose:

```sh
docker compose stop app
docker compose run --rm --no-deps app npm run restore -- latest
docker compose start app
```

To restore a copy from off-box storage, download it first (`rclone copy offsite:creator-world-backups/<file> .`) and pass its
path. `test/smoke.js` tests snapshots, pruning, the off-box command, the refusals and a full restore.

## Not covered yet

- One process only: rooms and the rate limit live in memory, so do not run more than one copy against the same data.
