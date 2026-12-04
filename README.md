# Creator World (MVP)

## Run
    npm install
    npm run build
    ADMIN_KEY=pick-a-long-secret npm start      # open http://localhost:2567
    npm test
Windows PowerShell: `$env:ADMIN_KEY="pick-a-long-secret"; npm start`

Settings such as login keys go in a `.env` file in the project folder (copy `.env.example`); the server loads it on start.
To put it online (Docker Compose with Caddy for HTTPS, or Node behind your own proxy), see [docs/DEPLOY.md](docs/DEPLOY.md).

## Demo loop (use this to pitch)
1. On first visit, pick a character or draw your own (Look reopens it). My plot > Claim a free plot.
2. Draw a tile, paint at least 40% of the ground (brush 8).
3. Add an NPC whose scene gives `key` (every new plot has a Key item; make your own under Items); put the door tile (objects layer) in a wall. Press Building to switch to Testing.
4. Submit for review. Press Review, enter ADMIN_KEY, approve.
5. Open a second browser profile: Look > pick a character, Worlds > visit, chat, face the NPC and talk (E/Space), open the door.
6. For a finished example, open Worlds > ★ Ea-nāṣir's Fine Copper: a short story game with items, a locked shop, evidence and four endings.

## What is in
Discord and Google login (your Discord name and avatar become your identity in the game; guests can walk and visit; claiming, building, liking and reporting need an account; plots from before logins can be attached to an account once),
hub, one free plot per account, tile-by-tile running with facing (talk to the NPC you face), with a run cycle and dust puffs,
a cozy original town hub (houses, a raised, weathered stone plaza with an animated fountain that splashes the stones around it, pond, flowers, lamps, signposts) and 49 starter tiles,
16x32 animated characters with swinging arms that breathe and blink while idle (10 original presets including Ember, the fox-folk Guide, with hair styles and accessories), silly default names (GoblinToad, SoggyPossum),
NPCs that glance around, turn to face you and can play an emote (the fox Guide does the scuba dance), 14 server-simulated hub cats
that roam, nap and get the zoomies and can be petted (face one and press A), pixel framed-box UI,
a first-run screen to pick a character or draw your own, a character editor with recolourable colour slots,
a 48-colour palette, a handheld-style camera (about 16x12 tiles, crisp pixels),
pixel editor (JSON import/export), three map layers (ground, objects, and an above layer drawn over players),
framed dialogue box with typewriter text and a choice list, collision, doors,
an inventory (a Bag) with items creators draw and name, story NPCs built from scenes (conditions, items given and taken, hidden story flags,
up to 6 choices that can jump to another scene, NPCs that appear or vanish with story progress, speaker names and portraits),
progress saved per account per world (guests start fresh; "Start this world again" resets it),
a featured story world built in: Ea-nāṣir's Fine Copper (an original comedy about the infamous copper merchant of Ur, 18 NPCs, 15 items, four endings; Ea-nāṣir is a walking stone worshipper statue; Babylonian glazed-brick gate and walls with lions and dragons, the ziggurat of Nanna you can climb, Hammurabi's law stele, duck weights, beer straws, quffa boats, and history from his real archive), live co-building, manual review, immutable published versions, likes, reports, delist,
a Dockerfile and Compose setup with automatic HTTPS, `/healthz`, a proxy-aware rate limit (`TRUST_PROXY`) a graceful shutdown that saves everything, and scheduled, integrity-checked database snapshots with an off-box copy hook and a tested `npm run restore`.

## What is out (on purpose)
Paid land, auctions, burn events, exploration unlocks, Patreon links, VIP zones, Discord/Google login, hub shards,
walk-in portals, a spatial world map, touch/iPad controls, owner kick/ban, automated text/image filtering.

## Differences from architecture doc v0.1
Colyseus uses plain messages (no schema sync); grid movement instead of prediction and interpolation (clients animate each step);
JSON arrays (stored as JSON in SQLite) instead of binary tiles; plain JS instead of a typed monorepo.

## Known limits: fix before a public launch
| Limit | Effect | Fix |
|---|---|---|
| Full state sent 20 times/s, 30 players per room | Hub splits into rooms with no way to pick a friend's | Delta sync, shard selection |
| SQLite, single process | Will not reach ~1k concurrent until load tested; a crash can lose about 1 s of edits | Load test |
| Story progress is not versioned | If an owner republishes and renames item or flag keys, saved progress may point at keys that no longer exist | Reset progress on publish, or version it |
| No undo | A wrong big brush stroke is permanent | Undo stack |
| Weak moderation | Chat and names are unfiltered | Filters, bans, audit trail |
| Off-box backups need setup | Snapshots stay on the server until `BACKUP_CMD` or a host cron copies them away | Configure rclone on the real host |

## Pitch to creators
"Draw your own land in the browser, give its characters a story, and invite people in. No download, no code, your name on the gate."
Test with 5-10 creators. Measure: how many finish and submit a plot, time to first NPC, and how many come back within a week.
Do not promise land value, auctions or income yet.
