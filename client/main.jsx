import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Client } from 'colyseus.js';
import { Application, Container, Sprite, Texture, Text, Graphics } from 'pixi.js';
import R from '../shared/rules.js';
import S from '../shared/sprites.js';
const { SIZE, TS, CH, PALETTE } = R;
const DIR_NAMES = ['down', 'up', 'left', 'right'], FRAME_NAMES = ['stand', 'step A', 'step B'];
const mirrorRows = rows => rows.map(r => [...r].reverse().join(''));

const mem = {};
const get = k => { try { return localStorage.getItem(k) ?? mem[k]; } catch { return mem[k]; } };
const set = (k, v) => { mem[k] = v; try { localStorage.setItem(k, v); } catch {} };
// The pre-login browser token. Accounts replaced it; it is only sent so a logged-in player can attach its old plots once.
const token = get('token') || '';
const api = async (url, body, headers = {}) => {
  const r = await fetch('/api/' + url, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-token': token, ...headers }, body: body && JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error), { status: r.status }); return j;
};
const colyseus = new Client(location.origin.replace(/^http/, 'ws'));

// Colour of slot i (1-15) for an asset's palette.
const slotColor = (pal, i) => PALETTE[pal ? pal[i - 1] : i];
// Draws 16-wide slot-indexed rows (a 16x16 tile or a 16x32 character frame) to a canvas.
function pixCanvas(rows, scale = 1, h = rows?.length || TS, pal) {
  const c = document.createElement('canvas'); c.width = TS * scale; c.height = h * scale; const g = c.getContext('2d');
  rows?.forEach((row, y) => [...row].forEach((ch, x) => { const i = parseInt(ch, 16); if (i) { g.fillStyle = slotColor(pal, i); g.fillRect(x * scale, y * scale, scale, scale); } }));
  return c;
}
const tileCanvas = (t, scale = 1) => pixCanvas(t?.pixels, scale, TS, t?.pal);
const tex = cv => { const x = Texture.from(cv, true); x.source.scaleMode = 'nearest'; return x; };
// Idle frames are derived from each direction's stand frame, so they also work for characters players draw:
// breathe = everything above the feet sinks 1px; blink = eye pixels (slot 4, and white slot 13 above them) close to a line.
function breathe(rows) {
  let b = rows.length - 1; while (b > 0 && /^0+$/.test(rows[b])) b--;
  const out = [...rows]; for (let y = b - 3; y > 0; y--) out[y] = rows[y - 1]; out[0] = '0'.repeat(16); return out;
}
// An eye pixel (slot 4) closes when more eye or highlight is below it; a highlight (13) closes above an eye pixel. The bottom row stays as a line.
const blink = rows => rows.map((r, y) => [...r].map((ch, x) => { const b = rows[y + 1]?.[x];
  return (ch === '4' && (b === '4' || b === 'd')) || (ch === 'd' && b === '4') ? '2' : ch; }).join(''));
// Scuba dance emote, derived from the front stand frame using the standard colour roles (1 outline, 2 skin, 7/8 top, 13 white):
// one paw pinches the nose, the other paw points at the viewer and sways left and right, the body bobs, and bubbles rise.
const ROLE_HEX = { o: '1', s: '2', c: '7', C: '8', w: 'd' };
function scuba(rows) {
  return [0, 1, 2, 3].map(i => {
    const g = rows.map(r => [...r]);
    const stamp = (x0, y0, lines) => lines.forEach((l, dy) => [...l].forEach((ch, dx) => {
      const x = x0 + dx, y = y0 + dy; if (ch !== '.' && x >= 0 && x < 16 && y >= 0 && y < 32) g[y][x] = ROLE_HEX[ch]; }));
    const { head, nose, shoulder } = S.LAYOUT;
    for (let y = shoulder; y < shoulder + 5; y++) { for (const x of [0, 1, 2, 13, 14, 15]) g[y][x] = '0'; g[y][3] = g[y][12] = '1'; } // arms off
    stamp(5, nose - 1, ['.oooo...', '.osso...', '.osso...', '..oocco.', '....occo', '.....oCo']); // paw on the nose
    stamp([0, 1, 2, 1][i], shoulder - 1, ['oooo', 'osso', 'osso', 'occo', 'oCCo', '.oo.']); // swaying paw
    const bubble = (x, y) => y !== null && stamp(x, y, ['.o.', 'owo', '.o.']);
    const by = [head - 3, head - 5, head - 7, null]; bubble(13, by[i]); bubble(11, by[(i + 2) % 4]);
    const out = g.map(r => r.join('')); return i % 2 ? breathe(out) : out;
  });
}
function charTextures(c) {
  const t = f => tex(pixCanvas(f, 1, CH, c.pal)), walk = c.frames.map(t);
  const still = c.frames.every(f => f.join() === c.frames[0].join()); // a signpost or statue: no idle motion
  const idle = [0, 1, 2, 3].map(d => { const s = c.frames[d * 3]; if (still) return [walk[d * 3]];
    const b = breathe(s); return [walk[d * 3], t(b), t(blink(s)), t(blink(b))]; });
  return { walk, idle, still, scuba: still ? null : scuba(c.frames[0]).map(t) };
}
// Idle pose for a character with a random phase: slow breathing, and a blink every few seconds.
const idlePose = (off, now) => (Math.floor((now + off) / 0.7) % 2) + ((now + off * 7) % 4.2 < .14 ? 2 : 0);

class View {
  async init(el) {
    this.app = new Application();
    await this.app.init({ resizeTo: el, background: '#1a1c2c', antialias: false, roundPixels: true, resolution: devicePixelRatio || 1, autoDensity: true });
    el.appendChild(this.app.canvas); this.world = new Container(); this.app.stage.addChild(this.world);
    this.map = new Container(); this.over = new Container(); this.over.sortableChildren = true; this.top = new Container(); this.fx = new Container(); this.world.addChild(this.map, this.over, this.top, this.fx);
    this.cats = new Map(); this.catSets = {}; this.floaters = [];
    this.avatars = new Map(); this.skins = new Map(); this.npcs = []; this.zoom = 3; this.zoomAdj = 0; this.cam = { x: 32, y: 32 }; this.textures = []; this.charTex = [];
    this.presetTex = S.PRESETS.map(charTextures);
    this.app.ticker.add(t => this.frame(t.deltaMS / 1000));
  }
  load(d) {
    this.setCats([]); this.floaters.forEach(f => f.t.destroy()); this.floaters = []; // cats (and their z and hearts) belong to the hub room
    this.d = d; this.textures = d.tiles.map(t => tex(tileCanvas(t))); this.charTex = (d.chars || []).map(charTextures);
    this.draw();
  }
  draw() {
    this.map.removeChildren().forEach(c => c.destroy()); this.top.removeChildren().forEach(c => c.destroy());
    for (const f of this.fountains || []) f.g.destroy(); this.fountains = [];
    for (const c of this.npcs) c.destroy({ children: true }); this.npcs = [];
    const put = into => (id, i) => { if (!id || !this.textures[id - 1]) return; const s = new Sprite(this.textures[id - 1]); s.position.set((i % SIZE) * TS, Math.floor(i / SIZE) * TS); into.addChild(s); };
    this.d.ground.forEach(put(this.map)); this.d.objects.forEach(put(this.map)); (this.d.above || []).forEach(put(this.top));
    // Fountains (the 3x4 starter fountain) are animated: found by their jet tile, the top centre of the fountain.
    (this.d.above || []).forEach((id, i) => { if (this.d.tiles[id - 1]?.name !== 'fountain top centre (above)') return;
      const g = this.fx.addChild(new Graphics()); g.position.set((i % SIZE - 1) * TS, Math.floor(i / SIZE) * TS); this.fountains.push({ g, drops: [], acc: 0 }); });
    for (const [i, n] of this.d.npcs.entries()) {
      // NPC names show in the dialogue box, not over their heads. Story NPCs can be hidden from this player (setHidden).
      const c = this.figure(null); c.npc = n; c.visible = !this.hidden?.has(i); c.position.set(n.x * TS + 8, n.y * TS + 16); c.zIndex = n.y;
      c.off = Math.random() * 10; c.nextLook = performance.now() / 1000 + 3 + Math.random() * 6; c.look = null;
      this.over.addChild(c); this.npcs.push(c);
    }
    this.map.addChild(new Graphics().rect(0, 0, SIZE * TS, SIZE * TS).stroke({ color: 0x94b0c2, width: 1 }));
    // The spawn marker is a building aid: only builders see it.
    this.spawnMark = this.map.addChild(new Graphics().rect(this.d.spawn.x * TS + 5, this.d.spawn.y * TS + 5, 6, 6).fill(0x73eff7));
    this.spawnMark.visible = !!this.showSpawn;
  }
  // A character: a 16x32 sprite whose origin is at its feet (bottom centre of its tile), with a name above its head.
  figure(name, fill) {
    // A soft ground shadow under the feet grounds characters on the tiles.
    const c = new Container(); c.addChild(new Graphics().ellipse(0, -1, 6, 2).fill({ color: 0x1a1c2c, alpha: .28 }));
    c.spr = new Sprite(); c.spr.anchor.set(.5, 1); c.addChild(c.spr); if (name) this.label(c, name, 0, -26, fill); return c; // chibi characters stand about 24px tall
  }
  // f: walk frame (0 stand, 1/2 steps). idle: 0-3 (breathe, blink) used while standing.
  pose(c, set, dir, f, idle = 0) {
    set ||= this.presetTex[0]; const poses = set.idle[dir];
    const t = f ? set.walk[dir * 3 + f] : poses[idle % poses.length] || poses[0]; if (c.spr.texture !== t) c.spr.texture = t;
  }
  setSkin(id, c) { if (c) this.skins.set(id, charTextures(c)); else this.skins.delete(id); }
  // Indices of NPCs this player cannot see (the server decides from their story progress).
  setHidden(list) { this.hidden = new Set(list); this.npcs.forEach((c, i) => { c.visible = !this.hidden.has(i); }); }
  // An NPC turns to the player who talks to it and keeps facing them for a while.
  face(x, y, dir, emote) {
    const c = this.npcs.find(c => c.npc.x === x && c.npc.y === y); if (!c) return; const now = performance.now() / 1000;
    c.look = { dir, until: now + 6 }; c.nextLook = now + 10; if (emote === 'scuba') c.emote = { start: now, until: now + 3.5 };
  }
  label(parent, text, x, y, fill) {
    const t = new Text({ text, style: { fontSize: 14, fill, stroke: { color: '#000000', width: 3 }, wordWrap: true, wordWrapWidth: 200 }, resolution: 2 });
    t.anchor.set(.5, 1); t.scale.set(.4); t.position.set(x, y); parent.addChild(t); return t;
  }
  // Server sends whole-tile positions; we walk each avatar toward its tile at the server's pace.
  state(list) {
    const seen = new Set();
    for (const [id, name, x, y, dir, av] of list) {
      seen.add(id); let a = this.avatars.get(id);
      if (!a) { const c = this.figure(id === this.me ? null : name, '#ffffff'); this.over.addChild(c); a = { c, px: x, py: y, walk: 0, lastT: 0, off: Math.random() * 10 }; this.avatars.set(id, a); }
      Object.assign(a, { x, y, dir, av });
      if (Math.abs(a.px - x) + Math.abs(a.py - y) > 3) { a.px = x; a.py = y; }
    }
    for (const [id, a] of this.avatars) if (!seen.has(id)) { a.c.destroy({ children: true }); this.avatars.delete(id); this.skins.delete(id); }
  }
  say(id, text) { const a = this.avatars.get(id); if (!a) return; a.bubble?.destroy(); const b = a.bubble = this.label(a.c, text, 0, -36, '#73eff7'); setTimeout(() => { if (!b.destroyed) b.destroy(); if (a.bubble === b) a.bubble = null; }, 4000); }
  // Cats: the server sends [id, x, y, dir, pose, step ms, coat, name] whenever one changes. pose: 0 stand, 1 sit, 2 sleep, 3 happy.
  catSet(coat) {
    return this.catSets[coat] ||= (() => { const c = S.catSprite(coat), t = rows => tex(pixCanvas(rows, 1, TS, c.pal));
      return { front: t(c.front), back: t(c.back), side: t(c.side), trot: c.trot.map(t), gallop: c.gallop.map(t), sleep: t(c.sleep), happy: t(c.happy) }; })();
  }
  setCats(list) {
    const seen = new Set();
    for (const [id, x, y, dir, pose, step, coat, name] of list) {
      seen.add(id); let k = this.cats.get(id);
      if (!k) { const c = new Container(); c.addChild(new Graphics().ellipse(0, -1, 5, 1.5).fill({ color: 0x1a1c2c, alpha: .25 }));
        c.spr = new Sprite(); c.spr.anchor.set(.5, 1); c.addChild(c.spr); this.over.addChild(c);
        k = { c, px: x, py: y, walk: 0, zAt: 0 }; this.cats.set(id, k); }
      Object.assign(k, { x, y, dir, pose, step: step / 1000, set: this.catSet(coat), name });
    }
    for (const [id, k] of this.cats) if (!seen.has(id)) { k.c.destroy({ children: true }); this.cats.delete(id); }
  }
  // Floating text (hearts, purr, z) in world coordinates; it rises and fades.
  float(text, x, y, fill, life = 1.2) {
    const t = this.label(this.fx, text, x, y, fill); this.floaters.push({ t, age: 0, life });
  }
  pet(id) {
    const k = this.cats.get(id); if (!k) return; const x = k.px * TS + 8, y = k.py * TS + 2;
    this.float('purr', x, y - 4, '#ffb3c1', 1.6); [-5, 0, 5].forEach((dx, i) => setTimeout(() => this.float('♥', x + dx, y, '#f07f9a', 1.2), i * 180));
  }
  // A small dust puff kicked up behind a runner's feet; it drifts up and fades.
  puff(x, y, dir) {
    const [dx, dy] = R.DIRS[dir], g = new Graphics().circle(-2, 0, 1.5).circle(2, -1, 1.2).fill({ color: 0xfff0dc, alpha: .75 });
    g.position.set(x * TS + 8 - dx * 5, y * TS + 15 - dy * 3); g.zIndex = y; this.over.addChild(g); (this.puffs ||= []).push({ g, t: 0 });
  }
  // Fountain water, in the fountain's own 48x64 pixel space (see fountain() in server/seed.js): droplets arc out of the jet and
  // fall into the bowl, water spills from the bowl's lip into the basin, light runs up the jet, and ripples spread from the column.
  fountainFx(f, dt, now) {
    const JX = 23.5, BOWL = 21, BASIN = 40, g = f.g.clear(), px = (x, y, c) => g.rect(Math.round(x), Math.round(y), 1, 1).fill(c);
    for (f.acc += dt * 34; f.acc >= 1; f.acc--) {
      if (Math.random() < .75) f.drops.push({ x: JX + (Math.random() - .5), y: 5, vx: (Math.random() - .5) * 26, vy: -12 - Math.random() * 10, end: BOWL });
      else { const side = Math.random() < .5 ? -1 : 1; f.drops.push({ x: JX + side * 7.5, y: 23, vx: side * (2 + Math.random() * 3), vy: 4, end: BASIN + 2 }); }
    }
    // The fountain is not perfect: now and then the jet throws water over the rim (mostly east, with the wind) onto the stones.
    for (f.stray = (f.stray || 0) + dt * 4; f.stray >= 1; f.stray--) {
      const east = Math.random() < .7 ? 1 : -1;
      f.drops.push({ x: JX, y: 6, vx: east * (24 + Math.random() * 26), vy: -26 - Math.random() * 14, end: 46 + Math.random() * 26, stray: true });
    }
    f.splashes = (f.splashes || []).filter(p => (p.t += dt) < .35);
    f.drops = f.drops.filter(d => { d.vy += 70 * dt; d.x += d.vx * dt; d.y += d.vy * dt; if (d.y < d.end) return true;
      // Lands: on the stones it splashes; anything that drops back into the basin just joins the water.
      if (d.stray && ((d.x - JX) / 23.5) ** 2 + ((d.y - BASIN) / 13) ** 2 > 1.1) f.splashes.push({ x: d.x, y: d.y, t: 0 }); return false; });
    for (const p of f.splashes) { const k = p.t / .35, o = { color: 0xa9d0f5, alpha: 1 - k }, r = 1 + k * 4;
      g.rect(Math.round(p.x - r), Math.round(p.y), 1, 1).fill(o).rect(Math.round(p.x + r), Math.round(p.y), 1, 1).fill(o)
        .rect(Math.round(p.x - r * .5), Math.round(p.y - 1 - k * 3), 1, 1).fill(o).rect(Math.round(p.x + r * .5), Math.round(p.y - 1 - k * 3), 1, 1).fill(o); }
    for (const d of f.drops) px(d.x, d.y, d.vy < 0 ? 0xf4f4f4 : 0x73eff7);
    for (let i = 0; i < 3; i++) { const y = 19 - ((now * 30 + i * 5) % 14); px(23 + (i % 2), y, 0xf4f4f4); px(23 + (i % 2), y + 1, 0xa9d0f5); }
    for (let k = 0; k < 2; k++) { // two rings expanding from the column's foot, as dots on the water
      const r = ((now * 6 + k * 7) % 14) + 4.5;
      for (let a = 0; a < 6.283; a += 0.35) { const x = JX + Math.cos(a) * r, y = BASIN + 3 + Math.sin(a) * r * .45;
        if (((x - JX) / 19.5) ** 2 + ((y - BASIN - .6) / 9.8) ** 2 < .9 && (Math.abs(x - JX) > 3.5 || y > 44)) px(x, y, 0xa9d0f5); }
    }
  }
  frame(dt) {
    const now = performance.now() / 1000;
    for (const f of this.fountains || []) this.fountainFx(f, dt, now);
    this.puffs = (this.puffs || []).filter(p => { p.t += dt; if (p.t > .3) { p.g.destroy(); return false; }
      p.g.alpha = 1 - p.t / .3; p.g.scale.set(1 + p.t * 3); p.g.y -= dt * 8; return true; });
    this.floaters = this.floaters.filter(f => { f.age += dt; if (f.age > f.life) { f.t.destroy(); return false; }
      f.t.y -= dt * 10; f.t.alpha = Math.min(1, 2 * (1 - f.age / f.life)); return true; });
    // Cats run to their tile at the server's pace: a gallop when fast, a trot when ambling.
    for (const k of this.cats.values()) {
      const dx = k.x - k.px, dy = k.y - k.py, dist = Math.hypot(dx, dy), s = k.set, side = k.dir >= 2; let t, bob = 0;
      if (dist > 0.001) {
        const step = Math.min(dist, dt / k.step * (dist > 1.1 ? 1.6 : 1)); k.px += dx / dist * step; k.py += dy / dist * step; k.walk += step;
        const ph = Math.floor(k.walk * (k.step < .2 ? 3 : 2)) % 2;
        t = side ? (k.step < .2 ? s.gallop[ph] : ph ? s.gallop[0] : s.side) : k.dir === 1 ? (ph ? s.trot[1] : s.back) : (ph ? s.trot[0] : s.front);
        bob = side && k.step < .2 && ph ? -1 : 0;
      } else t = k.pose === 1 ? s.front : k.pose === 2 ? s.sleep : k.pose === 3 ? s.happy : side ? s.side : k.dir === 1 ? s.back : s.front;
      if (k.pose === 2 && dist <= 0.001 && now > k.zAt) { k.zAt = now + 1.6; this.float('z', k.px * TS + 12, k.py * TS + 8, '#a9d0f5', 1.5); }
      if (k.c.spr.texture !== t) k.c.spr.texture = t;
      k.c.spr.scale.x = k.dir === 3 && (t === s.side || s.gallop.includes(t)) ? -1 : 1; k.c.spr.y = bob;
      k.c.position.set(Math.round(k.px * TS + 8), Math.round(k.py * TS + 16)); k.c.zIndex = k.py;
    }
    // NPCs idle: breathe, blink, and now and then glance around before turning back.
    for (const c of this.npcs) {
      const set = this.charTex[c.npc.char - 1];
      if (!set?.still && now > c.nextLook) { c.look = { dir: Math.floor(Math.random() * 4), until: now + 1 + Math.random() }; c.nextLook = now + 4 + Math.random() * 7; }
      if (c.emote && now < c.emote.until && set?.scuba) { const t = set.scuba[Math.floor((now - c.emote.start) * 8) % 4]; if (c.spr.texture !== t) c.spr.texture = t; continue; }
      this.pose(c, set, c.look && now < c.look.until ? c.look.dir : c.npc.dir || 0, 0, idlePose(c.off, now));
    }
    for (const [id, a] of this.avatars) {
      const dx = a.x - a.px, dy = a.y - a.py, dist = Math.hypot(dx, dy); let f = 0;
      if (dist > 0.001) {
        const step = Math.min(dist, dt / R.STEP * (dist > 1.1 ? 1.6 : 1)); a.px += dx / dist * step; a.py += dy / dist * step; a.walk += step;
        f = [1, 0, 2, 0][Math.floor(a.walk * 2) % 4]; // stride, airborne, other stride, airborne
        if (Math.floor(a.walk) !== a.lastT) { a.lastT = Math.floor(a.walk); this.puff(a.px, a.py, a.dir); }
      }
      a.c.spr.y = dist > 0.001 && f === 0 ? -1 : 0; // running bounce: off the ground between strides (the shadow stays put)
      a.c.position.set(Math.round(a.px * TS + 8), Math.round(a.py * TS + 16)); a.c.zIndex = a.py + .01;
      this.pose(a.c, this.skins.get(id) || this.presetTex[a.av], a.dir, f, dist > 0.001 ? 0 : idlePose(a.off, now));
      if (id === this.me && !this.free) { this.cam.x = a.px + .5; this.cam.y = a.py + .5; }
    }
    // Handheld camera: about 16x12 tiles fill the window, each art pixel is a whole number of device pixels
    // (crisp at any display scale), and the view stays inside the map. Builders can zoom with the wheel.
    const s = this.app.screen, dpr = this.app.renderer.resolution;
    const fit = Math.max(1, Math.floor(Math.min(s.width * dpr / (16 * TS), s.height * dpr / (12 * TS))));
    this.zoom = Math.max(1, fit + this.zoomAdj) / dpr;
    const view = n => n / (this.zoom * TS), keep = (c, v) => v >= SIZE ? SIZE / 2 : Math.min(Math.max(c, v / 2), SIZE - v / 2);
    const cx = keep(this.cam.x, view(s.width)), cy = keep(this.cam.y, view(s.height)), snap = n => Math.round(n * dpr) / dpr;
    this.world.scale.set(this.zoom);
    this.world.position.set(snap(s.width / 2 - cx * TS * this.zoom), snap(s.height / 2 - cy * TS * this.zoom));
  }
  cell(e) { const r = this.app.canvas.getBoundingClientRect(); const x = Math.floor((e.clientX - r.left - this.world.x) / this.zoom / TS), y = Math.floor((e.clientY - r.top - this.world.y) / this.zoom / TS);
    return x >= 0 && y >= 0 && x < SIZE && y < SIZE ? { x, y, i: y * SIZE + x } : null; }
}

function Pix({ rows, pal, scale = 2, ...p }) {
  const ref = useRef(), h = rows?.length || TS;
  useEffect(() => { const g = ref.current.getContext('2d'); g.clearRect(0, 0, 999, 999); g.drawImage(pixCanvas(rows, scale, h, pal), 0, 0); });
  return <canvas ref={ref} width={TS * scale} height={h * scale} {...p} />;
}
const TileIcon = ({ t, ...p }) => <Pix rows={t?.pixels} pal={t?.pal} {...p} />;
const CharIcon = ({ c, f = 0, ...p }) => <Pix rows={c?.frames[f]} pal={c?.pal} {...p} />;

// Walks a character in place in one direction, for previews.
function Walker({ c, dir, scale = 3 }) {
  const [k, setK] = useState(0);
  useEffect(() => { const t = setInterval(() => setK(n => n + 1), 1000 * R.STEP / 2); return () => clearInterval(t); }, []);
  return <CharIcon c={c} f={dir * 3 + [1, 0, 2, 0][k % 4]} scale={scale} />;
}

// One paint stroke on 16-wide hex rows. Returns new rows.
function stroke(rows, x, y, tool, color, mirror) {
  const g = rows.map(r => [...r]), c = (tool === 'erase' ? 0 : color).toString(16);
  if (tool === 'fill') { const from = g[y][x], q = [[x, y]]; if (from !== c) while (q.length) { const [a, b] = q.pop(); if (g[b]?.[a] !== from) continue; g[b][a] = c; q.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]); } }
  else { g[y][x] = c; if (mirror) g[y][15 - x] = c; }
  return g.map(r => r.join(''));
}
// Shared pixel-painting state and controls for the tile and character editors.
// The 15 swatches are the asset's colour slots; the master grid recolours the selected slot everywhere it is used.
function usePaint(getRows, setRows, pal, setPal, roles) {
  const [color, setColor] = useState(1), [tool, setTool] = useState('brush'), [mirror, setMirror] = useState(false);
  const onPaint = (x, y, first) => {
    if (tool === 'pick') { setColor(parseInt(getRows()[y][x], 16)); setTool('brush'); return; }
    if (tool === 'fill' && !first) return;
    setRows(rows => stroke(rows, x, y, tool, color, mirror));
  };
  const controls = <>
    <div className="swatches">{[0, ...R.IDENTITY].map(i => <button key={i} title={i ? roles?.[i - 1] || 'slot ' + i : 'transparent'} className={i === color ? 'on' : ''}
      style={{ background: i ? slotColor(pal, i) : '#333' }} onClick={() => { setColor(i); if (tool !== 'fill') setTool('brush'); }}>{i ? '' : '×'}</button>)}</div>
    {color > 0 && <><small>Slot {color}{roles ? ` (${roles[color - 1]})` : ''} colour. Changing it recolours every pixel in this slot:</small>
      <div className="master">{PALETTE.map((c, j) => j > 0 && <button key={j} title={c} className={pal[color - 1] === j ? 'on' : ''} style={{ background: c }}
        onClick={() => setPal(pal.map((v, k) => k === color - 1 ? j : v))} />)}</div></>}
    <div>{['brush', 'fill', 'erase', 'pick'].map(k => <button key={k} className={k === tool ? 'on' : ''} onClick={() => setTool(k)}>{k}</button>)}</div>
    <label><input type="checkbox" checked={mirror} onChange={e => setMirror(e.target.checked)} /> mirror</label>
  </>;
  return { onPaint, controls };
}
// ghost: rows shown faintly where the painted rows are empty (onion skin for walk frames).
function PixelGrid({ rows, pal, cell = 20, ghost, onPaint }) {
  return <div className="pixels" style={{ gridTemplateColumns: `repeat(16,${cell}px)`, gridAutoRows: cell + 'px' }} onPointerDown={e => e.target.releasePointerCapture?.(e.pointerId)}>
    {rows.flatMap((r, y) => [...r].map((ch, x) => { const gh = ch === '0' && ghost && ghost[y][x] !== '0' && ghost[y][x];
      return <i key={x + ',' + y} style={{ background: ch !== '0' ? slotColor(pal, parseInt(ch, 16)) : gh ? slotColor(pal, parseInt(gh, 16)) : undefined, opacity: gh ? .3 : 1 }}
        onPointerDown={() => onPaint(x, y, true)} onPointerEnter={e => e.buttons && onPaint(x, y, false)} />; }))}
  </div>;
}
function JsonBox({ value, clean, onImport, what }) {
  const [json, setJson] = useState('');
  return <><textarea rows="3" placeholder={`${what} JSON: export, or paste JSON and import`} value={json} onChange={e => setJson(e.target.value)} />
    <div><button onClick={() => setJson(JSON.stringify(value))}>Export</button>
    <button onClick={() => { try { const c = clean(JSON.parse(json)); if (!c) throw 0; onImport(c); } catch { alert(`Invalid ${what.toLowerCase()} JSON.`); } }}>Import</button></div></>;
}

function PixelEditor({ id, tile, onSave, onClose }) {
  const [t, setT] = useState(() => tile ? structuredClone(tile) : { name: 'new tile', solid: false, gate: '', pal: [...R.IDENTITY], pixels: Array(16).fill('0'.repeat(16)) });
  const { onPaint, controls } = usePaint(() => t.pixels, fn => setT(o => ({ ...o, pixels: fn(o.pixels) })), t.pal, pal => setT(o => ({ ...o, pal })));
  return <div className="modal"><div className="box">
    <h3>Tile #{id}</h3>
    <div className="row">
      <PixelGrid rows={t.pixels} pal={t.pal} onPaint={onPaint} />
      <div className="col">
        {controls}
        <label>Name <input value={t.name} onChange={e => setT({ ...t, name: e.target.value })} /></label>
        <label><input type="checkbox" checked={t.solid} onChange={e => setT({ ...t, solid: e.target.checked })} /> solid (blocks walking)</label>
        <label>Door: opens with item <input value={t.gate} placeholder="e.g. key" onChange={e => setT({ ...t, gate: e.target.value })} /></label>
        <TileIcon t={t} scale={3} />
      </div>
    </div>
    <JsonBox value={t} clean={R.cleanTile} onImport={setT} what="Tile" />
    <button className="primary" onClick={() => onSave(t)}>Save tile</button><button onClick={onClose}>Close</button>
  </div></div>;
}

function CharEditor({ id = 0, title, saveLabel = 'Save character', char, onSave, onClose }) {
  const [c, setC] = useState(() => structuredClone(char || { ...S.PRESETS[id % S.PRESETS.length], name: 'new character' }));
  const [f, setF] = useState(0), dir = Math.floor(f / 3);
  const setFrames = fn => setC(o => ({ ...o, frames: fn(o.frames) }));
  const { onPaint, controls } = usePaint(() => c.frames[f], fn => setFrames(fr => fr.map((x, i) => i === f ? fn(x) : x)), c.pal, pal => setC(o => ({ ...o, pal })), S.ROLE_NAMES);
  const helpers = {
    'Left → right (mirrored)': () => setFrames(fr => fr.map((x, i) => i >= 9 ? mirrorRows(fr[i - 3]) : x)),
    'Stand → both steps': () => setFrames(fr => fr.map((x, i) => Math.floor(i / 3) === dir && i % 3 ? [...fr[dir * 3]] : x)),
    'Step A → B (mirrored)': () => setFrames(fr => fr.map((x, i) => i === dir * 3 + 2 ? mirrorRows(fr[dir * 3 + 1]) : x)),
  };
  return <div className="modal"><div className="box">
    <h3>{title || `Character #${id}`}</h3>
    <div className="row">
      <PixelGrid rows={c.frames[f]} pal={c.pal} cell={13} ghost={f % 3 ? c.frames[dir * 3] : null} onPaint={onPaint} />
      <div className="col">
        <div className="frames">{DIR_NAMES.map((d, di) => <div key={d}><small>{d}</small>{FRAME_NAMES.map((n, fi) =>
          <CharIcon key={n} c={c} f={di * 3 + fi} title={`${d} ${n}`} className={f === di * 3 + fi ? 'on' : ''} onClick={() => setF(di * 3 + fi)} />)}</div>)}</div>
        <small>Editing: {DIR_NAMES[dir]} {FRAME_NAMES[f % 3]}{f % 3 ? ' (stand shown faintly)' : ''}</small>
        {controls}
        <div>{Object.entries(helpers).map(([k, fn]) => <button key={k} onClick={fn}>{k}</button>)}</div>
        <label>Name <input value={c.name} onChange={e => setC({ ...c, name: e.target.value })} /></label>
        <div className="row">{[0, 1, 2, 3].map(d => <Walker key={d} c={c} dir={d} />)}</div>
      </div>
    </div>
    <JsonBox value={c} clean={R.cleanChar} onImport={setC} what="Character" />
    <button className="primary" onClick={() => onSave(c)}>{saveLabel}</button><button onClick={onClose}>Close</button>
  </div></div>;
}

// First-run screen (and the Look button): pick a ready-made character, or draw your own starting from one.
function Wardrobe({ look, name, setName, onDone, onClose }) {
  const [sel, setSel] = useState(look?.custom ? 'custom' : look?.preset ?? 0), [custom, setCustom] = useState(look?.custom || null), [drawing, setDrawing] = useState(false);
  if (drawing) return <CharEditor title="Draw your character" saveLabel="Use this character"
    char={custom || { ...structuredClone(S.PRESETS[sel === 'custom' ? 0 : sel]), name: name || 'Me' }}
    onSave={c => { setCustom(c); setSel('custom'); setDrawing(false); }} onClose={() => setDrawing(false)} />;
  const card = (key, c, label) => <div key={key} className={'pick' + (sel === key ? ' on' : '')} onClick={() => setSel(key)}><Walker c={c} dir={0} /><div>{label}</div></div>;
  return <div className="modal"><div className="box col wardrobe">
    <h2>Who will you be?</h2>
    <label>Your name <input value={name} maxLength="16" disabled={!setName} title={setName ? '' : 'Your account name'} onChange={e => setName(e.target.value)} /></label>
    <div className="row">{S.PRESETS.map((c, i) => card(i, c, c.name))}{custom && card('custom', custom, 'My drawing')}</div>
    <div><button onClick={() => setDrawing(true)}>{custom && sel === 'custom' ? '✎ Edit my drawing' : '✎ Draw my own'}</button>
      <small> Starts from the selected character: recolour it, or repaint every pixel.</small></div>
    <div><button className="primary" onClick={() => onDone(sel === 'custom' ? { custom } : { preset: sel })}>Start</button>
      {onClose && <button onClick={onClose}>Cancel</button>}</div>
  </div></div>;
}

// The NPC editor. Conditions and effects are typed as key lists, 'copper x3, letter'. A key is an item of this world (shown in
// the player's bag) or any other word, which works as a hidden story flag.
const KEY_FIELDS = ['need', 'without', 'give', 'take'];
const keysToText = o => ({ ...o, ...Object.fromEntries(KEY_FIELDS.filter(k => k in o).map(k => [k, R.keyText(o[k])])) });
const npcToForm = n => ({ ...n, show: keysToText(n.show || {}), scenes: n.scenes.map(s => ({ ...keysToText(s), choices: s.choices.map(keysToText) })) });
const blankChoice = () => ({ label: '', reply: '', need: '', without: '', give: '', take: '', goto: 0 });
function NpcForm({ npc, chars, items, onSave, onDelete, onClose }) {
  const [n, setN] = useState(() => npcToForm(npc)), [at, setAt] = useState(0), s = n.scenes[at] || n.scenes[0];
  const field = (o, k, set, ph, area) => React.createElement(area ? 'textarea' : 'input', { value: o[k] ?? '', placeholder: ph, rows: area ? 4 : undefined, onChange: e => set({ ...o, [k]: e.target.value }) });
  const setScene = v => setN({ ...n, scenes: n.scenes.map((x, j) => j === at ? v : x) });
  const setChoice = (i, v) => setScene({ ...s, choices: s.choices.map((x, j) => j === i ? v : x) });
  const conds = (o, set) => <div className="row"><label>if player has {field(o, 'need', set, 'e.g. key, coin x2')}</label><label>and lacks {field(o, 'without', set, 'e.g. met-me')}</label></div>;
  const effects = (o, set) => <div className="row"><label>gives {field(o, 'give', set, 'e.g. map')}</label><label>takes {field(o, 'take', set, 'e.g. coin x2')}</label></div>;
  const moveScene = by => { const j = at + by; if (j < 0 || j >= n.scenes.length) return; const sc = [...n.scenes]; [sc[at], sc[j]] = [sc[j], sc[at]]; setN({ ...n, scenes: sc }); setAt(j); };
  return <div className="modal"><div className="box col npcform">
    <h3>NPC</h3><label>Name {field(n, 'name', setN)}</label>
    <div>Sprite: {chars.map((c, i) => <CharIcon key={i} c={c} f={(n.dir || 0) * 3} title={c.name} className={n.char === i + 1 ? 'on' : ''} onClick={() => setN({ ...n, char: i + 1 })} />)}</div>
    <div>Faces: {DIR_NAMES.map((d, i) => <button key={d} className={(n.dir || 0) === i ? 'on' : ''} onClick={() => setN({ ...n, dir: i })}>{d}</button>)}</div>
    <div>When talked to: {R.EMOTES.map(e => <button key={e} className={(n.emote || '') === e ? 'on' : ''} onClick={() => setN({ ...n, emote: e })}>{e || 'just talk'}</button>)}
      <label><input type="checkbox" checked={!!n.portrait} onChange={e => setN({ ...n, portrait: e.target.checked })} /> big portrait</label></div>
    <b>Appears</b>{conds(n.show, v => setN({ ...n, show: v }))}
    <b>Scenes</b><small>Talking plays the first scene whose conditions match. Write @Name: at the start of a line to switch speaker,
      @: for narration, and leave a blank line for a new page.</small>
    <div>{n.scenes.map((_, i) => <button key={i} className={i === at ? 'on' : ''} onClick={() => setAt(i)}>{i + 1}</button>)}
      <button disabled={n.scenes.length >= R.MAX_SCENES} onClick={() => { setN({ ...n, scenes: [...n.scenes, { need: '', without: '', text: '', give: '', take: '', repeat: false, choices: [] }] }); setAt(n.scenes.length); }}>+ scene</button>
      <button onClick={() => moveScene(-1)}>◀</button><button onClick={() => moveScene(1)}>▶</button>
      <button disabled={n.scenes.length < 2} onClick={() => { setN({ ...n, scenes: n.scenes.filter((_, j) => j !== at) }); setAt(Math.max(0, at - 1)); }}>delete scene</button></div>
    <div className="scene col">
      <b>Scene {at + 1} plays</b>{conds(s, setScene)}
      <label>Says {field(s, 'text', setScene, '', true)}</label>
      {effects(s, setScene)}
      <label><input type="checkbox" checked={!!s.repeat} onChange={e => setScene({ ...s, repeat: e.target.checked })} /> give and take every time (otherwise only the first time)</label>
      {s.choices.map((c, i) => <div key={i} className="choice col">
        <div className="row"><input value={c.label} placeholder={`choice ${i + 1}`} onChange={e => setChoice(i, { ...c, label: e.target.value })} />
          <label>then <select value={c.goto} onChange={e => setChoice(i, { ...c, goto: +e.target.value })}>
            <option value={0}>end</option><option value={-1}>talk again</option>
            {n.scenes.map((_, j) => <option key={j} value={j + 1}>scene {j + 1}</option>)}</select></label>
          <button onClick={() => setScene({ ...s, choices: s.choices.filter((_, j) => j !== i) })}>✕</button></div>
        {field(c, 'reply', v => setChoice(i, v), 'reply')}
        {conds(c, v => setChoice(i, v))}{effects(c, v => setChoice(i, v))}
      </div>)}
      <button disabled={s.choices.length >= R.MAX_CHOICES} onClick={() => setScene({ ...s, choices: [...s.choices, blankChoice()] })}>+ choice</button>
    </div>
    <small>Items here: {items.length ? items.map(i => i.key).join(', ') : 'none yet (add them in the side panel)'}. Any other word works as a hidden flag.</small>
    <div><button className="primary" onClick={() => onSave(R.cleanNpc(n))}>Save</button><button onClick={onDelete}>Delete</button><button onClick={onClose}>Close</button></div>
  </div></div>;
}
// An item: its key (what NPCs give, take and check), name, description and a 16x16 icon.
function ItemEditor({ id, item, onSave, onDelete, onClose }) {
  const [it, setIt] = useState(() => structuredClone(item || { key: '', name: 'New item', desc: '', ...S.itemIcon('bag') }));
  const { onPaint, controls } = usePaint(() => it.pixels, fn => setIt(o => ({ ...o, pixels: fn(o.pixels) })), it.pal, pal => setIt(o => ({ ...o, pal })));
  return <div className="modal"><div className="box">
    <h3>Item #{id}</h3>
    <div className="row">
      <PixelGrid rows={it.pixels} pal={it.pal} onPaint={onPaint} />
      <div className="col">
        {controls}
        <label>Key, used in NPC scenes <input value={it.key} placeholder="e.g. golden-key" onChange={e => setIt({ ...it, key: e.target.value.toLowerCase() })} /></label>
        <label>Name <input value={it.name} maxLength="32" onChange={e => setIt({ ...it, name: e.target.value })} /></label>
        <label>Description <textarea rows="3" maxLength="200" value={it.desc} onChange={e => setIt({ ...it, desc: e.target.value })} /></label>
        <TileIcon t={it} scale={3} />
      </div>
    </div>
    <button className="primary" onClick={() => { const c = R.cleanItem(it); c ? onSave(c) : alert('The key needs lowercase letters or digits (and - or _).'); }}>Save item</button>
    {item && <button onClick={onDelete}>Delete</button>}<button onClick={onClose}>Close</button>
  </div></div>;
}

// Dialogue box: framed, two lines per page, text types out; A (E/Space/Enter/tap) advances, B (Esc/X) closes.
const FONT = '20px "Pixelify Sans"';
function paginate(text, width, perPage = 2) {
  const g = document.createElement('canvas').getContext('2d'); g.font = FONT; const fits = t => g.measureText(t).width <= width;
  const lines = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (let word of para.split(/\s+/).filter(Boolean)) while (word) {
      const next = line ? line + ' ' + word : word;
      if (fits(next)) { line = next; word = ''; }
      else if (line) { lines.push(line); line = ''; }
      else { let n = word.length; while (n > 1 && !fits(word.slice(0, n))) n--; lines.push(word.slice(0, n)); word = word.slice(n); }
    }
    lines.push(line);
  }
  while (lines.length > 1 && !lines.at(-1)) lines.pop();
  const pages = []; for (let i = 0; i < lines.length; i += perPage) pages.push(lines.slice(i, i + perPage).join('\n'));
  return pages;
}
// Splits dialogue into pages with their speaker: a line '@Name:' switches the speaker ('@:' is narration, no name tag),
// and a blank line starts a new page.
function dialogPages(text, name, width) {
  const blocks = []; let who = name;
  for (const line of String(text || '...').split('\n')) {
    const m = line.match(/^@([^:\n]{0,24}):\s?(.*)$/);
    if (m) { who = m[1].trim(); blocks.push({ who, lines: [m[2]] }); } else if (blocks.length) blocks.at(-1).lines.push(line); else blocks.push({ who, lines: [line] });
  }
  return blocks.flatMap(b => b.lines.join('\n').split(/\n\s*\n/).filter(t => t.trim()).flatMap(t => paginate(t.trim(), width).map(text => ({ who: b.who, text }))));
}
// face(name): the character to show as a big portrait for that speaker, or null.
function Dialog({ d, onChoose, onClose, bind, face }) {
  const textRef = useRef(), [pages, setPages] = useState(null), [page, setPage] = useState(0), [shown, setShown] = useState(0), [cursor, setCursor] = useState(0);
  useLayoutEffect(() => {
    let live = true; setPages(null);
    document.fonts.load(FONT).catch(() => {}).then(() => { if (!live) return;
      const p = dialogPages(d.text, d.name, textRef.current.clientWidth); setPages(p.length ? p : [{ who: d.name, text: '...' }]); setPage(0); setShown(0); setCursor(0); });
    return () => { live = false; };
  }, [d]);
  const pg = pages?.[page], cur = pg?.text ?? '', who = pg ? pg.who : d.name, portrait = who && face?.(who), done = !!pages && shown >= cur.length, last = !!pages && page === pages.length - 1, asking = done && last && d.choices.length > 0;
  useEffect(() => { if (!pages || done) return; const t = setInterval(() => setShown(n => n + 1), 1000 / 45); return () => clearInterval(t); }, [pages, page, done]);
  const a = () => { if (!pages) return; if (!done) setShown(cur.length); else if (!last) { setPage(page + 1); setShown(0); } else if (asking) onChoose(cursor); else onClose(); };
  bind.current = code => {
    if (['KeyE', 'Space', 'Enter', 'KeyZ'].includes(code)) a();
    else if (['Escape', 'KeyX', 'Backspace'].includes(code)) onClose();
    else if (asking && (code === 'ArrowUp' || code === 'KeyW')) setCursor(c => (c + d.choices.length - 1) % d.choices.length);
    else if (asking && (code === 'ArrowDown' || code === 'KeyS')) setCursor(c => (c + 1) % d.choices.length);
  };
  return <>
    {asking && <div className="frame choices">{d.choices.map((c, i) =>
      <div key={i} className={i === cursor ? 'sel' : ''} onPointerEnter={() => setCursor(i)} onClick={() => onChoose(i)}>{c}</div>)}</div>}
    {portrait && <div className="frame portrait"><Pix rows={portrait.frames[0].slice(7, 25)} pal={portrait.pal} scale={5} /></div>}
    <div className="frame dialog" onClick={a}>
      {who && <div className="nametag">{who}</div>}
      <div className="text" ref={textRef}>{cur.slice(0, shown)}</div>
      {done && !asking && <span className="more">▼</span>}
    </div>
  </>;
}

const PROVIDER_NAME = { discord: 'Discord', google: 'Google', dev: 'dev' };
const LOGIN_LABEL = { discord: 'Continue with Discord', google: 'Continue with Google', dev: 'Dev login (local only)' };
function App() {
  const host = useRef(), view = useRef(), room = useRef(), keys = useRef(new Set());
  const [ready, setReady] = useState(false), [name, setName] = useState(() => { const n = get('name'); if (n && !/^Guest\d*$/.test(n)) return n; const g = R.guestName(); set('name', g); return g; }); // kept across visits; old 'Guest123' defaults get a new name
  const [where, setWhere] = useState({ plotId: 'hub', mode: 'live' }), [info, setInfo] = useState(null), [, redraw] = useState(0);
  const [dialog, setDialog] = useState(null), [notice, setNotice] = useState(''), [panel, setPanel] = useState(null), [inv, setInv] = useState([]);
  const [ed, setEd] = useState({ tool: 'paint', tile: 1, char: 1, layer: 'ground', brush: 1 }), [editTile, setEditTile] = useState(null), [npc, setNpc] = useState(null);
  const [editChar, setEditChar] = useState(null), [editItem, setEditItem] = useState(null), [look, setLook] = useState(() => {
    try { const l = JSON.parse(get('look')); if (l && (l.custom ? R.cleanChar(l.custom) : l.preset < S.PRESETS.length)) return l; } catch {}
    return null; // no saved look: show the first-run screen
  });
  const lookRef = useRef(look); lookRef.current = look;
  const applyLook = l => { setLook(l); set('look', JSON.stringify(l)); l.custom ? room.current?.send('skin', l.custom) : room.current?.send('look', l.preset); };
  const dialogRef = useRef(null), dialogKey = useRef(null), lastSent = useRef(''); dialogRef.current = dialog;
  const editing = info?.mode === 'draft'; const [building, setBuilding] = useState(true);
  const toast = m => { setNotice(m); setTimeout(() => setNotice(''), 5000); };
  // A 401 means the action needs an account: show the login choices instead of an error.
  const guard = fn => async () => { try { await fn(); } catch (e) { e.status === 401 ? setPanel({ kind: 'login', why: true }) : toast(e.message); } };
  const [me, setMe] = useState(null); // { user, providers, legacy }
  const shownName = me?.user ? me.user.name : name; // logged in: the account (Discord) name, set by the server
  const loadMe = () => api('me').then(setMe, () => setMe({ user: null, providers: [], legacy: 0 }));
  useEffect(() => { loadMe(); if (/[?&]login=failed/.test(location.search)) { toast('Login failed. Please try again.'); history.replaceState(null, '', '/'); } }, []);
  const logout = guard(async () => { await fetch('/auth/logout', { method: 'POST' }); await loadMe(); go('hub'); });

  useEffect(() => { const v = new View(); v.init(host.current).then(() => { view.current = v; setReady(true); }); }, []);
  useEffect(() => {
    if (!ready) return; let r, dead = false; const v = view.current;
    setInfo(null); setDialog(null); setInv([]); v.state([]); v.skins.clear(); v.zoomAdj = 0; v.hidden = new Set();
    (async () => {
      try {
        const version = (await api('worlds')).find(w => w.id === where.plotId)?.version || 0;
        const l = lookRef.current;
        r = await colyseus.joinOrCreate('plot', { ...where, v: where.mode === 'live' ? version : 0, name, avatar: l?.preset ?? 0 });
        if (dead) return r.leave(); room.current = r;
        if (l?.custom) r.send('skin', l.custom);
        r.onMessage('skins', list => list.forEach(([id, c]) => v.setSkin(id, c))); r.onMessage('skin', m => v.setSkin(m.id, m.char));
        r.onMessage('init', m => { v.me = m.id; v.cam = { x: m.x, y: m.y }; v.load(m.data); setInfo(m); });
        r.onMessage('state', s => v.state(s)); r.onMessage('chat', m => v.say(m.id, m.text));
        r.onMessage('dialog', m => setDialog(m.end ? null : m)); r.onMessage('notice', toast); r.onMessage('inv', setInv);
        r.onMessage('hidden', list => v.setHidden(list));
        r.onMessage('face', m => v.face(m.x, m.y, m.dir, m.emote));
        r.onMessage('cats', list => v.setCats(list)); r.onMessage('pet', m => v.pet(m.id));
        r.onMessage('op', op => { R.applyOp(v.d, op); op.type === 'tile' || op.type === 'char' ? v.load(v.d) : /item/.test(op.type) ? 0 : v.draw(); redraw(n => n + 1); });
        r.onLeave(code => { if (!dead && code !== 1000) toast('Disconnected from this world.'); });
      } catch (e) { toast('Could not enter: ' + (e.message || 'refused')); if (where.plotId !== 'hub') setWhere({ plotId: 'hub', mode: 'live' }); }
    })();
    return () => { dead = true; room.current = null; r?.leave(); };
  }, [ready, where]);

  useEffect(() => {
    const map = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
    // Grid movement takes one direction: the most recently pressed key that is still held.
    const send = () => { const [dx, dy] = map[[...keys.current].at(-1)] || [0, 0], s = dx + ',' + dy;
      if (s !== lastSent.current) { lastSent.current = s; room.current?.send('input', { dx, dy }); } };
    const key = down => e => {
      if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (dialogRef.current) { // the dialogue box owns the keyboard; nobody walks while talking
        if (!down) keys.current.delete(e.code);
        else if (/^(Key|Arrow|Space|Enter|Escape|Backspace)/.test(e.code)) { e.preventDefault(); if (!e.repeat) dialogKey.current?.(e.code); }
        return; }
      if (down && (e.code === 'KeyE' || e.code === 'Space')) { e.preventDefault(); if (!e.repeat) room.current?.send('talk'); return; }
      if (!map[e.code]) return; e.preventDefault(); if (e.repeat) return;
      keys.current.delete(e.code); if (down) keys.current.add(e.code); send(); };
    const a = key(true), b = key(false), stop = () => { keys.current.clear(); lastSent.current = ''; send(); };
    addEventListener('keydown', a); addEventListener('keyup', b); addEventListener('blur', stop); addEventListener('focusin', stop);
    return () => { removeEventListener('keydown', a); removeEventListener('keyup', b); removeEventListener('blur', stop); removeEventListener('focusin', stop); };
  }, []);

  // Opening a dialogue stops your walk.
  useEffect(() => { if (dialog) { keys.current.clear(); lastSent.current = '0,0'; room.current?.send('input', { dx: 0, dy: 0 }); } }, [dialog]);
  // While building, fade the above layer so you can see what you paint under it.
  useEffect(() => { const v = view.current; if (v?.top) v.top.alpha = editing && building && ed.layer !== 'above' ? .35 : 1;
    if (v) { v.showSpawn = editing && building; if (v.spawnMark) v.spawnMark.visible = v.showSpawn; } }, [ready, editing, building, ed.layer, info]);
  const op = o => room.current?.send('op', o);
  const point = (e, first) => {
    const v = view.current, c = editing && building && v?.d && v.cell(e); if (!c) return;
    if (ed.tool === 'paint' || ed.tool === 'erase') {
      const cells = []; for (let a = 0; a < ed.brush; a++) for (let b = 0; b < ed.brush; b++) if (c.x + a < SIZE && c.y + b < SIZE) cells.push(c.i + b * SIZE + a);
      const id = ed.tool === 'erase' ? 0 : ed.tile; if (cells.some(i => v.d[ed.layer][i] !== id)) op({ type: 'paint', layer: ed.layer, id, cells });
    } else if (first && ed.tool === 'npc') setNpc(v.d.npcs.find(n => n.x === c.x && n.y === c.y) || R.cleanNpc({ x: c.x, y: c.y, char: ed.char, name: 'Villager', scenes: [{ text: 'Hello!' }] }));
    else if (first && ed.tool === 'spawn') op({ type: 'spawn', x: c.x, y: c.y });
  };
  const go = (plotId, mode = 'live') => { setPanel(null); setBuilding(true); setWhere({ plotId, mode, at: Date.now() }); };
  const openWorlds = guard(async () => setPanel({ kind: 'worlds', list: await api('worlds') }));
  const openMine = guard(async () => setPanel({ kind: 'mine', list: await api('mine') }));
  const openAdmin = guard(async () => { const key = prompt('Admin key'); if (!key) return; setPanel({ kind: 'admin', key, ...(await api('admin/queue', null, { 'x-admin': key })) }); });
  const d = view.current?.d;

  return <>
    <div id="stage" ref={host} onPointerDown={e => { document.activeElement?.blur(); point(e, true); }} onPointerMove={e => e.buttons === 1 && point(e)}
      onWheel={e => { const v = view.current; if (v && editing) v.zoomAdj = Math.max(-8, Math.min(3, v.zoomAdj - Math.sign(e.deltaY))); }} />
    <header>
      <b>{info ? `${info.title} · by ${info.owner}${editing ? ' · DRAFT' : ''}` : 'Connecting…'}</b>
      <input value={shownName} maxLength="16" disabled={!!me?.user} onChange={e => { setName(e.target.value); set('name', e.target.value); }}
        title={me?.user ? `Your ${PROVIDER_NAME[me.user.provider] || ''} name` : 'Name (applies on next world)'} />
      <button onClick={() => go('hub')}>Hub</button><button onClick={openWorlds}>Worlds</button><button onClick={openMine}>My plot</button><button onClick={openAdmin}>Review</button>
      {me && (me.user ? <button className="who" title={`Logged in with ${PROVIDER_NAME[me.user.provider] || me.user.provider}. Click to log out.`} onClick={logout}>
          {me.user.avatar && <img src={me.user.avatar} alt="" referrerPolicy="no-referrer" />}Log out</button>
        : <button className="primary" onClick={() => setPanel({ kind: 'login' })}>Log in</button>)}
      <button title="Choose your character" onClick={() => setPanel({ kind: 'look' })}>Look</button>
      {where.plotId !== 'hub' && <button title="Your items in this world" onClick={() => setPanel({ kind: 'bag' })}>Bag{inv.length ? ` (${inv.length})` : ''}</button>}
      {where.plotId !== 'hub' && !editing && !info?.featured && <><button onClick={guard(async () => toast('Likes: ' + (await api(`plots/${where.plotId}/like`, {})).likes))}>♥ Like</button>
        <button onClick={guard(async () => { const reason = prompt('What is wrong?'); if (reason) { await api(`plots/${where.plotId}/report`, { reason }); toast('Reported.'); } })}>Report</button></>}
    </header>
    {editing && d && <aside>
      <button className={building ? 'on' : ''} onClick={() => { setBuilding(!building); view.current.free = false; }}>{building ? 'Building' : 'Testing'}</button>
      <div>{['paint', 'erase', 'npc', 'spawn'].map(k => <button key={k} className={ed.tool === k ? 'on' : ''} onClick={() => setEd({ ...ed, tool: k })}>{k}</button>)}</div>
      <div>{R.LAYERS.map(k => <button key={k} className={ed.layer === k ? 'on' : ''} onClick={() => setEd({ ...ed, layer: k })}>{k}</button>)}</div>
      <div>Brush {[1, 3, 8].map(k => <button key={k} className={ed.brush === k ? 'on' : ''} onClick={() => setEd({ ...ed, brush: k })}>{k}</button>)}</div>
      <div className="tiles">{d.tiles.map((t, i) => <TileIcon key={i} t={t} title={t.name} className={ed.tile === i + 1 ? 'on' : ''} onClick={() => setEd({ ...ed, tile: i + 1, tool: ed.tool === 'erase' ? 'paint' : ed.tool })} />)}</div>
      <button onClick={() => setEditTile(ed.tile)}>Edit tile</button><button disabled={d.tiles.length >= R.MAX_TILES} onClick={() => setEditTile(d.tiles.length + 1)}>New tile</button>
      <div>Characters (for NPCs)</div>
      <div className="tiles">{d.chars.map((c, i) => <CharIcon key={i} c={c} title={c.name} className={ed.char === i + 1 ? 'on' : ''} onClick={() => setEd({ ...ed, char: i + 1 })} />)}</div>
      <button onClick={() => setEditChar(ed.char)}>Edit character</button><button disabled={d.chars.length >= R.MAX_CHARS} onClick={() => setEditChar(d.chars.length + 1)}>New character</button>
      <div>Items (NPCs give, take and check them)</div>
      <div className="tiles">{(d.items || []).map((it, i) => <TileIcon key={i} t={it} title={`${it.name} (${it.key})`} onClick={() => setEditItem(i + 1)} />)}</div>
      <button disabled={(d.items || []).length >= R.MAX_ITEMS} onClick={() => setEditItem((d.items || []).length + 1)}>New item</button>
      <p>{R.readiness(d).join(' ') || 'Ready to submit.'}</p>
      {info.role === 'owner' && <button className="primary" onClick={guard(async () => { await api(`plots/${where.plotId}/submit`, {}); toast('Sent for review.'); })}>Submit for review</button>}
      <small>Walk: WASD / arrows. Talk: E or Space (face the NPC). Zoom while building: wheel.</small>
    </aside>}
    <footer>
      <button onClick={() => dialogRef.current ? dialogKey.current?.('KeyE') : room.current?.send('talk')}>Talk (E)</button>
      <input placeholder="Say something, then Enter" maxLength="120" onKeyDown={e => { if (e.key === 'Enter') { room.current?.send('chat', e.target.value); e.target.value = ''; e.target.blur(); } }} />
    </footer>
    {notice && <div id="notice">{notice}</div>}
    {dialog && <Dialog d={dialog} bind={dialogKey} onChoose={i => room.current?.send('choose', i)} onClose={() => setDialog(null)}
      face={who => { const n = d?.npcs.find(n => n.name === who && n.portrait); return n ? d.chars[n.char - 1] : null; }} />}
    {editTile && <PixelEditor id={editTile} tile={d.tiles[editTile - 1]} onClose={() => setEditTile(null)} onSave={t => { op({ type: 'tile', id: editTile, tile: t }); setEd({ ...ed, tile: editTile }); setEditTile(null); }} />}
    {editChar && <CharEditor id={editChar} char={d.chars[editChar - 1]} onClose={() => setEditChar(null)} onSave={c => { op({ type: 'char', id: editChar, char: c }); setEd({ ...ed, char: editChar }); setEditChar(null); }} />}
    {editItem && <ItemEditor id={editItem} item={d.items?.[editItem - 1]} onClose={() => setEditItem(null)}
      onSave={it => { op({ type: 'item', id: editItem, item: it }); setEditItem(null); }} onDelete={() => { op({ type: 'delitem', id: editItem }); setEditItem(null); }} />}
    {npc && <NpcForm npc={npc} chars={d.chars} items={d.items || []} onClose={() => setNpc(null)} onSave={n => { op({ type: 'npc', npc: n }); setNpc(null); }} onDelete={() => { op({ type: 'delnpc', x: npc.x, y: npc.y }); setNpc(null); }} />}
    {(!look || panel?.kind === 'look') && <Wardrobe look={look} name={shownName} setName={me?.user ? null : n => { setName(n); set('name', n); }}
      onDone={l => { applyLook(l); setPanel(null); }} onClose={look ? () => setPanel(null) : null} />}
    {panel && panel.kind !== 'look' && <div className="modal"><div className="box col">
      {panel.kind === 'worlds' && <><h3>Worlds</h3>{panel.list.length === 0 && <p>No published worlds yet. Be the first.</p>}
        {panel.list.map(w => <button key={w.id} className={w.featured ? 'primary' : ''} onClick={() => go(w.id)}>{w.featured ? '★ ' : ''}{w.title} · by {w.owner}{w.featured ? ' · featured story' : ` · ♥ ${w.likes}`}</button>)}</>}
      {panel.kind === 'bag' && <><h3>Bag</h3>
        {inv.length === 0 && <p>Empty. People in this world may give you things.</p>}
        {inv.map(([k, n]) => { const it = d?.items?.find(i => i.key === k); return it && <div key={k} className="item">
          <TileIcon t={it} scale={3} /><div><b>{it.name}{n > 1 ? ` ×${n}` : ''}</b><div>{it.desc}</div></div></div>; })}
        {!me?.user && !editing && <small>Guests lose their items when they leave. Log in to keep your progress.</small>}
        <button onClick={() => { if (confirm('Forget everything you found and did in this world, and start again from the beginning?')) { room.current?.send('reset'); setPanel(null); } }}>Start this world again</button></>}
      {panel.kind === 'login' && <><h3>Log in</h3>
        <p>{panel.why ? 'You need an account for that. ' : ''}Guests can walk and visit. Log in to claim a plot, build, like and report.</p>
        {me?.providers.map(p => <button key={p} className="primary" onClick={() => { location.href = '/auth/' + p; }}>{LOGIN_LABEL[p] || p}</button>)}
        {!me?.providers.length && <p>Login is not set up on this server yet.</p>}
        <small>We only get your account id and display name, never your email or password.</small></>}
      {panel.kind === 'mine' && !me?.user && <><h3>My plot</h3><p>Log in to claim your free plot or join a team.</p>
        <button className="primary" onClick={() => setPanel({ kind: 'login' })}>Log in</button></>}
      {panel.kind === 'mine' && me?.user && <><h3>My plot</h3>
        {me.legacy > 0 && <div className="col"><p>This browser has {me.legacy === 1 ? 'a plot' : me.legacy + ' plots'} from before logins.</p>
          <button className="primary" onClick={guard(async () => { await api('attach', {}); await loadMe(); setPanel({ kind: 'mine', list: await api('mine') }); toast('Attached to your account.'); })}>Attach to my account</button>
          <small>You can do this once per account.</small></div>}
        {panel.list.map(p => <div key={p.id}><b>{p.title}</b> ({p.role}, {p.status}) <button onClick={() => go(p.id, 'draft')}>Open draft</button>{p.invite && <div>Co-builder invite (single use): <code>{p.invite}</code></div>}</div>)}
        {!panel.list.some(p => p.role === 'owner') && <button className="primary" onClick={guard(async () => { const title = prompt('Name your land'); if (title) go((await api('claim', { title, name })).id, 'draft'); })}>Claim a free plot</button>}
        <button onClick={guard(async () => { const invite = prompt('Invite code'); if (invite) go((await api('join-team', { invite: invite.trim() })).id, 'draft'); })}>Join a team with a code</button>
        <small>One free plot per account.</small></>}
      {panel.kind === 'admin' && <><h3>Review queue</h3>{panel.pending.length === 0 && <p>Nothing waiting.</p>}
        {panel.pending.map(p => <div key={p.id}><b>{p.title}</b> by {p.owner}<Preview d={p.data} />
          <ul>{p.data.npcs.map((n, i) => <li key={i}>{[n.name, ...n.scenes.flatMap(s => [s.text, ...s.choices.flatMap(c => [c.label, c.reply])])].filter(Boolean).join(' | ')}</li>)}</ul>
          {p.data.items?.length > 0 && <div>Items: {p.data.items.map(it => <span key={it.key} title={it.desc}><TileIcon t={it} /> {it.name} </span>)}</div>}
          {['approve', 'reject'].map(a => <button key={a} onClick={guard(async () => { await api(`admin/${p.id}/${a}`, {}, { 'x-admin': panel.key }); setPanel(null); toast(a + ' done'); })}>{a}</button>)}</div>)}
        <h4>Reports</h4>{panel.reports.map((r, i) => <div key={i}>{r.plot}: {r.reason} <button onClick={guard(async () => { await api(`admin/${r.plot}/delist`, {}, { 'x-admin': panel.key }); toast('Delisted'); })}>delist</button></div>)}</>}
      <button onClick={() => setPanel(null)}>Close</button>
    </div></div>}
  </>;
}
function Preview({ d }) {
  const ref = useRef(); useEffect(() => { const g = ref.current.getContext('2d'), c = d.tiles.map(t => tileCanvas(t));
    const put = (id, i) => id && g.drawImage(c[id - 1], (i % SIZE) * 6, Math.floor(i / SIZE) * 6, 6, 6);
    d.ground.forEach(put); d.objects.forEach(put);
    d.npcs.forEach(n => { const ch = d.chars[n.char - 1]; if (ch) g.drawImage(pixCanvas(ch.frames[(n.dir || 0) * 3], 1, CH, ch.pal), n.x * 6, (n.y - 1) * 6, 6, 12); });
    (d.above || []).forEach(put); }, [d]);
  return <div><canvas ref={ref} width="384" height="384" /><div>All tiles: {d.tiles.map((t, i) => <TileIcon key={i} t={t} scale={3} />)}</div>
    <div>Characters: {d.chars.map((c, i) => <CharIcon key={i} c={c} scale={2} />)}</div></div>;
}
createRoot(document.getElementById('root')).render(<App />);
