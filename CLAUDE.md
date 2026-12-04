# CLAUDE.md: Creator World

## Mission
We are building an **MVP that can go public**: strangers on the internet can open a URL, walk the hub,
claim a plot, build it, get it reviewed, and visit other people's worlds, without us being embarrassed,
breached, or losing their work. Every session should move the project toward the
**Public MVP Definition of Done** below. Do not stop at "works on localhost".

Scope stays small. If a feature is not in the Definition of Done, it is out unless the user says otherwise.
Product source docs: `docs/2D Top-Down Multiplayer Sandbox & Creator World.pdf` (product spec v1.0) and
`docs/Creator World Architecture Document v0.1.pdf` (architecture). The README lists what the MVP leaves out
on purpose and how it differs from the architecture doc. Read those before proposing big changes.

## Look and feel: DS-era handheld RPG (inspired by Pokémon HeartGold, never copied from it)
The whole game should feel like a 2009 handheld top-down RPG: cozy towns, routes, readable pixel art, and
snappy tile-by-tile movement. That applies to the hub, the starter tiles, the UI, and what the editor makes easy for creators.

**What that means in practice (the target):**
- **Grid movement.** Characters always run: one 16px tile per step (`STEP` = 0.15s, about 6.7 tiles/s) in 4 directions, and facing stays when
  you stop; a tap or short press turns you in place. The server validates each step, and the client animates
  the step between tiles. This replaces free movement and makes client prediction unnecessary.
- **Interact with the faced tile.** E, Space, or the on-screen A button talks to whatever is directly in front.
  NPCs turn to face you when you talk to them.
- **Characters.** Players and NPCs are 16x32 sprites (two tiles tall) with 4 directions x 3 frames
  (stand, left step, right step), drawn in our pixel editor. Avatars get a few original presets to choose from.
- **Three map layers.** Ground, objects (with collision), and an **above** layer drawn over players
  (treetops, roofs, archways). This gives the 3/4 depth that defines the look.
- **Camera.** Use integer zoom only, keep pixels crisp, and keep the visible area near 16x12 tiles
  (a handheld screen), scaled to fit the window.
- **Dialogue box.** A framed box across the bottom of the screen with pixel text that types out, a blinking ▼,
  and A/tap to advance. Choices appear in a small framed list on the right. Menus use the same framed-box style.
- **Palette.** Use a warm, saturated master palette (32-64 colours). Each tile still uses at most 15 colours plus
  transparent, so the data stays palette-indexed. Changing this bumps the tile schema version and needs a migration.
- **Nice to have:** a real-time day/night tint, footstep and door sounds, and original chiptune music.

**IP guardrails (non-negotiable):**
- Everything we ship is original: no Pokémon/Nintendo/Game Freak names, creatures, characters, sprites,
  tilesets, fonts, music, sound effects, UI rips, or logos. Use only fonts and sounds under open or paid licenses,
  and record their licenses in `ASSETS.md`.
- In public copy, describe it as a "retro handheld RPG style". Never call it "Pokémon-style" or use the trademark.
- No monster catching or battles unless the user asks for them. "Style" means the look and feel, not those mechanics.
- The content rules forbid uploading copies of copyrighted characters or art. Reviewers reject obvious copies,
  and the legal pages include a copyright takedown contact.

## Stack and layout
Plain JS, Node 20, no TypeScript, no monorepo.
- `shared/rules.js`: the **single source of truth** for limits (64x64 plot, 16px tiles, 128 tiles, 32 NPCs,
  40% paint gate), validation (`cleanTile`, `cleanNpc`), editor ops (`applyOp`), collision (`blocked`) and
  the publish gate (`readiness`), and the story engine: items (`cleanItem`, max 32 per plot), NPC scenes (`cleanScene`, `pickScene`,
  `playScene`, `pickChoice`, `shown`). A player's state is a Map key -> count: item keys show in the Bag, other keys are hidden
  story flags, and `~` keys mark one-time effects. Used by both server and client (bundled by esbuild).
- `server/index.js`: Express REST API (`/api/*`) and the Colyseus `PlotRoom` (hub, live, and draft modes).
  Server-authoritative: 20 Hz tick, the client only sends intent (`input`, `talk`, `choose`, `chat`, `op`).
- `shared/sprites.js`: original character art as colour-role templates, plus the avatar presets. `upgrade()` in
  `rules.js` migrates older saves (NPCs used to be a 16x16 tile) when they load.
- `server/store.js`: storage, SQLite (better-sqlite3, WAL) in `DATA_DIR/world.db` (default `./data/`). The server works on the
  in-memory `db` object and calls `save(plotId)` after a change (`save()` alone for reports). `flush()` writes the changed plots, new
  versions and new reports in one transaction, batched for up to 1s. An old `world.json` is imported once on start and renamed to
  `world.json.migrated`. Tables: plots (meta JSON, draft, pending), versions (insert-only, enforced by triggers), reports,
  users (with `attached`) and sessions (hashed ids), progress (story state per account per live world), meta.
- `server/env.js`: loads `.env` on start (existing env vars win; `ENV_FILE=` empty turns it off, which the tests do).
- `server/auth.js`: login routes (`/auth/:provider`, its callback, `/auth/dev`, `/auth/logout`) and `userOf(req)` from the session cookie.
- `server/seed.js`: hub map and starter tiles.
- `server/story.js`: the featured world "Ea-nāṣir's Fine Copper" (tiles, characters, items, NPC scenes, map), built from code at
  every start like the hub, always live, never editable. `test/story.js` plays every route to its four endings.
- `server/backup.js`: scheduled snapshots and the off-box hook; `server/restore.js`: `npm run restore`.
- `client/main.jsx`: React UI and a PixiJS renderer in one file. It is bundled to `public/app.js` (a git-ignored build output).
- `test/smoke.js`: end-to-end smoke test. It spawns the server on port 2999 with a temp `DATA_DIR`.
- Deploy: `Dockerfile`, `docker-compose.yml` + `Caddyfile` (TLS), `.env.example`; how-to in `docs/DEPLOY.md`.

## Commands
```
npm ci
npm run build        # client bundle -> public/app.js (rebuild after any client/ or shared/ change)
npm test             # must print ALL TESTS PASSED; the stack traces before it are expected negative cases
npm start            # http://localhost:2567 ; set ADMIN_KEY to enable the Review panel
```
Preview in the app's browser pane: `.claude/launch.json` config `creator-world` (ADMIN_KEY=dev-admin-key and DEV_LOGIN=1, local only).

## Rules for working here
1. **Server-authoritative always.** Never trust the client for movement, permissions, flags/items,
   or NPC logic. Visitors get `publicView` only. NPC text and quest logic never reach live clients before they talk.
2. **Limits and validation go in `shared/rules.js`.** Do not hard-code numbers elsewhere.
3. **Every behavior change gets a test** in `test/` (extend `smoke.js` or add files and wire them into `npm test`).
   Run `npm run build && npm test` before saying a change is done. For UI changes, also check them in the browser pane.
4. **Keep it small.** Match the existing terse style. Do not add a framework, ORM, or build system
   unless a Definition of Done item needs it. Prefer one dependency we understand over three.
5. **Secrets stay out of the repo.** `ADMIN_KEY`, OAuth secrets, and DB URLs come from env vars. Add a `.env.example`, never a `.env`.
6. **Data safety.** Any storage change must migrate existing `world.json` data, or say clearly that it does not.
   Published versions are immutable.
7. Update the README ("What is in", "Known limits") and the checklist below whenever an item changes status.
8. **Version control.** Git, branch `main`, remote https://github.com/shyver/creator-world. Commit each finished, tested change
   (after `npm run build && npm test`) as a small, focused commit and push it. Never add Claude as a co-author or contributor:
   no `Co-Authored-By` trailers and no "Generated with" footers. Never commit `data/`, `.env`, or build output.

## Public MVP Definition of Done
Status markers: `[ ]` todo, `[~]` partial, `[x]` done. Keep this list current; it is the roadmap.

### P0: blockers. We cannot go public without these.
- [~] **Real identity.** Discord and/or Google OAuth with our own session cookie (httpOnly, secure, sameSite).
      Guests can still walk and visit, but claiming, liking, reporting, and building need a login. Migrate existing
      browser-token plots by letting a logged-in user "attach" the current browser token once.
      One free plot per account, one like per account.
      Done: `server/auth.js` (Discord + Google code flow with a state cookie, scopes identify / openid profile, no email), session
      cookie `cw_session` (httpOnly, SameSite=Lax, Secure over HTTPS, 30 days, only its hash stored), `DEV_LOGIN=1` for local use,
      identities `u:<account id>` in plots, rooms read the cookie on the WebSocket upgrade, `/api/me`, `/api/attach` (once per account),
      and tests with a fake provider. Logged-in players appear under their account name (Discord display name, cut to 16),
      set by the server in rooms and on claimed plots; the name field is locked and the header shows the avatar (Discord CDN or
      googleusercontent; the coming CSP must allow those in img-src). Name and avatar refresh on each login. Discord login works with
      the user's own app (tested 2026-12-03). Left: Google with a registered app.
- [x] **Durable storage.** SQLite (better-sqlite3, WAL) behind the same `store.js` surface, with a one-time import from `world.json`.
      Published versions are numbered for good (`n`) and the database refuses to change or delete them. Memory keeps the last 5
      per plot, and the database keeps all of them. Tested by restarting the server in `test/smoke.js`. The users and sessions tables exist
      but are not used yet.
- [~] **Backups.** Scheduled snapshots of the DB to off-box storage, plus a documented, tested restore.
      Done: `server/backup.js` takes a snapshot every `BACKUP_HOURS` (default 6) with SQLite's online backup API, seals it as one file,
      checks `integrity_check`, keeps the newest `BACKUP_KEEP` (28) in `BACKUP_DIR`, then runs `BACKUP_CMD` with `BACKUP_FILE` set
      (rclone, for the off-box copy). IPC `'backup'` takes one now. `npm run restore` (`server/restore.js`) lists snapshots, refuses
      while the server answers `/healthz` or when the snapshot is damaged, and keeps the replaced DB as `world.before-restore-*.db`.
      Compose mounts `./backups` for a host-side rclone cron. All tested in `test/smoke.js`, documented in `docs/DEPLOY.md`.
      Left: configure a real off-box target (rclone remote) on the production host and do one restore drill there.
- [~] **Deployable.** A Dockerfile or documented host setup, behind TLS (HTTPS/WSS). `trust proxy` configured
      so the rate limit uses the real client IP. `/healthz` endpoint. Graceful shutdown flushes data.
      Done: `Dockerfile`, `docker-compose.yml` with Caddy (automatic HTTPS/WSS), `Caddyfile`, `.env.example`, `docs/DEPLOY.md`;
      `TRUST_PROXY` env; `/healthz` (503 while stopping); SIGTERM/SIGINT/IPC `'shutdown'` drains rooms and flushes (tested).
      Left: build the image and try the Compose setup on a real host with a domain (Docker was not available when it was written).
- [ ] **Security hardening.** Admin auth moves from a header key in a `prompt()` to an admin role on real accounts,
      with constant-time compare until then. Security headers (helmet-style CSP, no inline-script needs).
      Per-message rate limits on room messages (`op`, `input`, `talk`). Payload size limits are reviewed.
      Run `/security-review` before launch.
- [ ] **Moderation minimum.** A text filter (word list) on chat, names, titles, and NPC text. Owners can mute or kick
      in their plot. Admins can ban an account. An audit log of admin actions. Reports include what was reported
      (plot, NPC, tile) and who reported it. Admins can quarantine a live plot back to draft.
      **Custom player characters skip review**, so players can report a player's look, and admins and plot owners
      can reset it to a preset.
- [ ] **Legal pages.** Terms, privacy policy, content rules, and a contact/report email, linked in the UI.
      Decide the minimum age (likely 13+, or 16+ in the EU).

### Style pass: required for the public MVP (see "Look and feel")
- [x] Grid movement with facing and interact-in-front, validated on the server, with tests. (Touch controls are still under P1.)
- [x] 16x32 character sprites with 4 directions x 3 frames, plus a run cycle (front/back: knee lifts and one arm pumps; side: wide stride with a heel kick and bent arms; the client adds a
      1px airborne bounce between strides and a dust puff per tile), an editor for them, and
      10 original presets (9 humans plus Ember, a fox-folk who is the hub Guide; ears, muzzle and tail are parts). Detail pass:
      characters are chibi, about 24px tall on the bottom of the 16x32 frame (hair from row 10, a big head 12-23, a short torso 24-27, stubby
      legs 28-31; `LAYOUT` in `shared/sprites.js`). The proportions follow the general DS-era look; never trace or copy a real game's sprite, with 3-row eyes and a
      highlight, ears, a mouth, blush, shoe highlights, 4 outfits (tee with belt, open jacket, overalls, dress) and 5 hair styles
      (short, long, spiky, bob, ponytail). Accessories: cap, backwards cap, glasses, bow, flower, headband, scarf, backpack, mustache, goatee, wallet chain. Characters
      cast a soft ground shadow. They are built from parts in `shared/sprites.js`. NPCs use a plot's characters
      (max 16 per plot).
- [x] First-run "Who will you be?" screen (also opened by "Look"): pick a preset, or draw your own starting from one. Colour slots
      are labelled by role (hair, top...), so recolouring is one click. A custom character is saved in the browser, sent as a
      `skin` message, validated by `cleanChar`, and shown to everyone in the room.
- [x] An "above" map layer drawn over players (never blocks movement; faded while you paint other layers).
      Starter tiles include an original 2x2 tree, and the hub has 10 of them.
- [x] Framed dialogue box: two lines per page, typewriter text, a ▼ indicator, a choice list with a ▶ cursor, and Pixelify Sans
      (OFL, self-hosted in `public/fonts`). A (E/Space/Enter/tap) advances, B (Esc/X) closes, and movement freezes while talking.
- [x] Handheld-style camera: about 16x12 tiles fill the window, each art pixel is a whole number of device pixels (crisp on
      HiDPI screens), and the view is clamped to the map. Wheel zoom only while building.
- [x] 48-colour master palette (Sweetie 16 plus 32 of our own). Each tile and character has `pal`: 15 slots pointing into it.
      Schema v3, and `upgrade()` gives old assets the identity palette, so they look the same.
- [x] Idle life: standing characters breathe (1px bob) and blink, and NPCs glance around and turn back. All of it is derived
      client-side from each direction's stand frame, so player-drawn characters animate too. A character whose 12 frames are
      identical (the signpost) counts as a still object. Hands are 2x2 pixels so they read at 1x.
- [x] Hub redrawn as an original cozy town: 49 starter tiles (paths, plaza, flowers, fences, lamps, timber houses
      with red/blue roofs whose top rows sit in the above layer, and a 3x4-tile round stone fountain with a pedestal and a water jet
      whose crown is in the above layer, animated client-side by `fountainFx`: droplets, falling water, ripples), 4 houses, a pond,
      a forest border and 7 NPCs including signposts and Riff by the fountain.
      New plots get the same 49 tiles (the fountain is 31-42, plaza variants 43-49).
      The plaza mixes worn, cracked and mossy stones, and sits one step above the garden: hub-only `plaza step <mask>` overlays
      on its rim cells (objects layer, never solid) draw a riser on the south side and an edge elsewhere. The fountain is imperfect on purpose: the stones
      round it are wet and puddled (more to the east, with the wind), and the client throws stray droplets that splash on the floor.
      Riff (backwards snapback, goatee, wallet chain) is an original late-90s look. Presets are never likenesses of real people. Existing saved plots keep their own tiles (no migration needed).
- [x] UI chrome restyled: header, footer, side panels, modals and notices share the dialogue box frame (cream panel, dark
      border, blue inner line), with Pixelify Sans and chunky pixel buttons (all in `public/index.html`).
- [x] Default names are silly two-word combos (`guestName()` in `shared/rules.js`, for example GoblinToad). Keep the word lists
      weird but clean: no sexual, slur or edgy words, because strangers and teens see them. Old "Guest123" names get replaced.
- [x] NPC emotes: an NPC can play an emote when someone talks to it (`EMOTES` in `shared/rules.js`, chosen in the NPC form).
      The first is `scuba` (the scuba dance: one paw pinches the nose, the other sways, bubbles rise). The Guide does it.
      Emote frames are drawn client-side from the character's front stand frame and colour roles, so any character can dance.
      Only the dance move is referenced. Never copy art from the viral GIFs of it (one uses a Disney character).
- [x] Hub cats: 14 named cats (8 original coats, 16x16 sprites from `catSprite()` in `shared/sprites.js`) roam the hub. The server
      simulates them in `server/cats.js` (limits in `CATS` in `shared/rules.js`): they amble, get zoomies, sit, nap (a floating z),
      bolt when someone steps on their tile, and stay near spawn on open ground. Face a cat and press A to pet it: it turns to you,
      shows hearts and "purr", and has a short cooldown. Cats exist only in the hub, never in plots.

### Story and items (asked for by the user, 2026-12-04)
- [x] **Inventory and story scenes.** Creators draw items (key, name, description, 16x16 icon) and give NPCs scenes with conditions,
      items given and taken, hidden flags, choices that jump to scenes, `show` rules that make NPCs appear or vanish, speaker lines
      (`@Name:`, `@:` for narration) and portraits. Schema 4: `upgrade()` turns old NPCs into one scene and creates items for keys they
      gave, so saved plots keep working. Progress is saved per account per live world; guests and drafts start fresh; players can reset.
- [x] **Featured world: Ea-nāṣir's Fine Copper.** An original, Undertale-like comedy story (the genre only: no names, characters, text,
      art or music from that game). You help Nanni, whose copper complaint tablet is real history (paraphrased, never quoted
      from a modern translation). 18 NPCs, 15 items, a locked shop, evidence, four endings. Listed first in Worlds.
      Ea-nāṣir is a walking statue drawn in the style of Sumerian worshipper statues (no portrait of him exists). Babylonian look:
      glazed-brick gate and walls with lions and mušḫuššu dragons (after the Ishtar Gate, a deliberate anachronism the guard jokes about),
      a climbable ziggurat of Nanna, Hammurabi's laws, and true details (Arbituram's complaint, Dilmun and Magan copper, Woolley's dig,
      Enheduanna, sexagesimal weights). Keep facts checkable and paraphrased; invented names stay invented.

### P1: needed for a good first public impression
- [ ] **Undo/redo** in the map painter and the pixel editor.
- [ ] **Touch/iPad support** (a hard constraint in the architecture doc): pointer-only controls, an on-screen
      joystick, a talk button, touch-sized targets, and no hover-only features.
- [ ] **Onboarding.** The hub Guide explains the loop. There is a first-run hint, plus clear empty states and error messages.
- [ ] **Netcode comfort.** Grid movement (from the style pass) replaces prediction. Send only changed state (delta) instead of
      the full player list 20x/s. Let people pick or join a friend's hub room.
- [ ] **Admin UX.** A proper review page instead of `prompt()`: queue, preview, reject reason sent to the owner.
- [ ] **Owner feedback.** The owner sees review status and any rejection reason in "My plot".

### P2: launch readiness
- [ ] Load test with simulated clients (target from the docs: about 1k concurrent, with rooms capped at 30).
      Record results in `docs/`.
- [ ] Basic metrics: plots claimed, submitted, published, time to first NPC, 7-day return (the README pitch metrics).
- [ ] Error logging (server and client) and an uptime check.
- [ ] CI: install, build, and test on every push.

### Explicitly out of scope for the public MVP (from README and docs)
Paid land, auctions, burn events, exploration-earned plots, Patreon links, VIP zones, walk-in portals and border
crossings, a spatial world map, image hash scanning, any real money, and monster catching or battles.
(Sprite animation used to be out. It is now in, because the style pass needs walk cycles.)
Do not build these without an explicit go-ahead.

## Known quirks (verified 2026-12-02)
- `npm test` passes. The test output contains expected `onAuth failed` / `Not published` traces from negative cases.
- The client bundle is about 800 KB minified (Pixi + React). That is acceptable for now; revisit when we add a loading screen.
- Rate limiting is per `req.ip`, in memory, and resets every minute. Behind a proxy, set `TRUST_PROXY` (Compose sets 1) or all users share one bucket.
- `/api/worlds` is fetched on every room join to find the live version number.
- In the desktop app's browser pane, the page only draws frames while the pane is visible. Show it before taking screenshots,
  because a hidden pane gives stale frames. The pane also runs at a device pixel ratio of 1.5, so screenshots can be cropped.
