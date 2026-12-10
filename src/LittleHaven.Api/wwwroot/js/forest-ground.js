// Forest ground: grass, dirt trails, pond banks and the dense tree line (painted once into the cached terrain),
// plus the animated pond water (drawn every frame). Ponds are the world's 'pond' zones (solid on the server).
import { C, blob } from './render.js';

const OUT = '#1e2e16';

function mkRng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash2 = (x, y) => { let h = Math.imul(x * 374761393 + y * 668265263, 1274126177); h ^= h >>> 13; h = Math.imul(h, 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const px = (ctx, c, x, y, w = 1, h = 1) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };

// ---- pond shape: per-row left/right insets (cut rounded corners 2-4 px) -------------------------------------
function cutIn(c, d) { return d >= c ? 0 : Math.round(c * (1 - d / c) * (1 - d / c)); }
function pondShape(a) {
  const cs = [0, 1, 2, 3].map(k => 2 + Math.floor(hash2(a.x + k * 7, a.y + k * 13) * 3) + (k === 0 ? 1 : 0)); // TL TR BL BR
  const L = [], R = [];
  for (let r = 0; r < a.h; r++) {
    L.push(Math.max(cutIn(cs[0], r), cutIn(cs[2], a.h - 1 - r)));
    R.push(Math.max(cutIn(cs[1], r), cutIn(cs[3], a.h - 1 - r)));
  }
  return { L, R };
}
const inWater = (a, s, x, y) => { const r = y - a.y, c = x - a.x; return r >= 0 && r < a.h && c >= s.L[r] && c < a.w - s.R[r]; };

// ---- ground -------------------------------------------------------------------------------------------------
const TRAILS = [
  [[-4, 74], [30, 72], [60, 73], [100, 70], [132, 74], [150, 82], [148, 100], [152, 116]],
  [[268, 116], [274, 96], [284, 80], [304, 74], [336, 78], [372, 86], [404, 92], [436, 88]],
  [[640, 30], [616, 36], [596, 44], [570, 70], [548, 74], [520, 72]],
];

function trail(ctx, pts, rng) {
  // sample the polyline, wobbling and stamping soft dirt
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const len = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(len);
    for (let k = 0; k < n; k++) {
      const f = k / n, wob = Math.sin((i * 9 + f * 3) * 1.7) * 2;
      const cx = Math.round(x0 + (x1 - x0) * f), cy = Math.round(y0 + (y1 - y0) * f + wob);
      const r = 2 + Math.round(Math.sin((i + f) * 2.1) * 0.7 + 0.7);
      for (let dy = -r - 1; dy <= r + 1; dy++) for (let dx = -r - 1; dx <= r + 1; dx++) {
        const d = Math.hypot(dx, dy * 1.3);
        if (d > r + 0.8) continue;
        const h = hash2(cx + dx, cy + dy);
        if (d > r - 0.4) { if (h < 0.5) { ctx.globalAlpha = 0.28; px(ctx, '#7c6a3c', cx + dx, cy + dy); } }
        else { ctx.globalAlpha = 0.5; px(ctx, h < 0.2 ? '#8a7442' : h < 0.35 ? '#b09a68' : '#9c8656', cx + dx, cy + dy); }
      }
    }
  }
  ctx.globalAlpha = 1;
}

export function paintForestGround(ctx, world, area) {
  const { x, y, w, h } = area;
  const rng = mkRng(4242);
  ctx.fillStyle = C.forest; ctx.fillRect(x, y, w, h);
  // large soft patches of lighter / darker grass
  const pal = ['#68994a', '#6aa04b', '#548838', '#4c7d34', '#62964a', '#57903c'];
  for (let i = 0; i < 90; i++) {
    const cx = Math.floor(rng() * w), cy = y + Math.floor(rng() * h), r = 6 + Math.floor(rng() * 14);
    const col = pal[Math.floor(rng() * pal.length)];
    blob(ctx, cx, cy, r, col);
    if (rng() < 0.5) blob(ctx, cx + 2, cy - 2, Math.max(3, r - 4), pal[Math.floor(rng() * 2)]);
  }
  // dark damp spots
  for (let i = 0; i < 26; i++) blob(ctx, Math.floor(rng() * w), y + Math.floor(rng() * h), 3 + Math.floor(rng() * 5), '#46752f');
  // dirt trails
  for (const t of TRAILS) trail(ctx, t, rng);
  // grass blades, clover and tiny flowers
  const bl = ['#7db557', '#6fa84c', '#3f7230', '#4a8236', '#8cc261'];
  for (let i = 0; i < 2600; i++) {
    const bx = Math.floor(rng() * w), by = y + Math.floor(rng() * h), c = bl[Math.floor(rng() * bl.length)];
    px(ctx, c, bx, by, 1, 2); if (rng() < 0.5) px(ctx, c, bx + 1, by - 1, 1, 2);
  }
  for (let i = 0; i < 320; i++) {
    const bx = Math.floor(rng() * w), by = y + Math.floor(rng() * h);
    px(ctx, '#3d6e2e', bx, by + 1, 3, 1); px(ctx, '#85bd5e', bx + 1, by, 1, 1); px(ctx, '#85bd5e', bx, by + 1, 1, 1); px(ctx, '#5f9a44', bx + 2, by + 1, 1, 1);
  }
  const fl = ['#f4f0e0', '#f5d84c', '#e69ac0'];
  for (let i = 0; i < 70; i++) px(ctx, fl[Math.floor(rng() * 3)], Math.floor(rng() * w), y + Math.floor(rng() * h));
  // pond banks
  for (const z of world.zones) if (z.kind === 'pond') bank(ctx, z.area);
}

function bank(ctx, a) {
  const s = pondShape(a), P = 5;
  const wat = (gx, gy) => inWater(a, s, gx, gy);
  const rng = mkRng(a.x * 31 + a.y);
  const stone = ['#8d9298', '#6e747a', '#a9aeb2', '#5d6369'];
  for (let gy = a.y - P; gy < a.y + a.h + P; gy++) for (let gx = a.x - P; gx < a.x + a.w + P; gx++) {
    if (wat(gx, gy)) continue;
    let d = 99;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (wat(gx + dx, gy + dy)) d = Math.min(d, Math.hypot(dx, dy));
    if (d > 4.3) continue;
    const h = hash2(gx, gy);
    if (d <= 1.5) px(ctx, stone[Math.floor(h * 4)], gx, gy);
    else if (d <= 2.6) px(ctx, h < 0.5 ? '#6a5236' : '#5a4430', gx, gy);
    else if (d <= 3.5) px(ctx, h < 0.4 ? '#86683f' : '#765a38', gx, gy);
    else if (h < 0.5) px(ctx, '#6a5236', gx, gy);
    // grass overhanging the bank
    if (d > 1.5 && h > 0.62 && hash2(gx + 9, gy + 3) < 0.6) {
      px(ctx, h > 0.85 ? '#78b350' : '#5f9a44', gx, gy); if (hash2(gx, gy + 5) < 0.5) px(ctx, '#3f6e2c', gx, gy + 1);
    }
  }
  // stone highlights (a few dark crevices between rim stones)
  for (let i = 0; i < 14; i++) {
    const gx = a.x - P + Math.floor(rng() * (a.w + 2 * P)), gy = a.y - P + Math.floor(rng() * (a.h + 2 * P));
    if (!wat(gx, gy) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => wat(gx + dx, gy + dy))) px(ctx, '#caced0', gx, gy);
  }
  // grass tufts hanging over the edge
  for (let i = 0; i < 16; i++) {
    const gx = a.x - 4 + Math.floor(rng() * (a.w + 8)), gy = a.y - 4 + Math.floor(rng() * (a.h + 8));
    if (wat(gx, gy) || wat(gx + 1, gy) || wat(gx, gy + 1)) continue;
    let near = false;
    for (let dy = -3; dy <= 3 && !near; dy++) for (let dx = -3; dx <= 3; dx++) if (wat(gx + dx, gy + dy)) { near = true; break; }
    if (!near) continue;
    px(ctx, '#3f6e2c', gx, gy + 1, 3, 1); px(ctx, '#6fa84c', gx, gy, 3, 1); px(ctx, '#8cc261', gx + 1, gy - 1, 1, 1);
  }
}

// ---- tree line ----------------------------------------------------------------------------------------------
export function paintForestEdge(ctx, world) {
  const W = world.width, rng = mkRng(777);
  px(ctx, '#264a1f', 0, 0, W, 12);
  // lower, dark layer reaching y 16
  for (let xx = -4; xx < W + 8; xx += 7) { const j = Math.floor(rng() * 3); blob(ctx, xx, 11 + j, 5 + (j > 1 ? 1 : 0), '#1f4120'); }
  for (let xx = -6; xx < W + 8; xx += 10) blob(ctx, xx + Math.floor(rng() * 4), 10 + Math.floor(rng() * 3), 7, '#2f5c26');
  // conifer tips poking up
  for (let xx = 8; xx < W; xx += 26 + Math.floor(rng() * 24)) {
    const ph = 8 + Math.floor(rng() * 4);
    for (let r = 0; r < ph; r++) {
      const hw = Math.floor(r / 2) + (r > 0 ? 0 : 0), yy = r;
      px(ctx, '#1b3a1d', xx - hw, yy, hw + 1, 1); px(ctx, '#2a5a2a', xx + 1, yy, hw, 1);
    }
  }
  for (let xx = -4; xx < W + 8; xx += 12) { const j = Math.floor(rng() * 4); blob(ctx, xx, 8 + j - 2, 7, '#3d7230'); }
  for (let xx = 0; xx < W + 8; xx += 11) { const j = Math.floor(rng() * 4); blob(ctx, xx - 2, 5 + j, 6, '#518a38'); blob(ctx, xx - 3, 3 + j, 3, '#6aa347'); }
  for (let xx = 2; xx < W; xx += 17 + Math.floor(rng() * 8)) blob(ctx, xx, 3 + Math.floor(rng() * 3), 2, '#86bd58');
  // leaf specks
  for (let i = 0; i < 420; i++) {
    const bx = Math.floor(rng() * W), by = Math.floor(rng() * 14), r = rng();
    px(ctx, r < 0.4 ? '#2b5424' : r < 0.8 ? '#6aa347' : '#86bd58', bx, by, 2, 1);
  }
  // soft shadow below the line
  const al = [0.4, 0.3, 0.22, 0.14, 0.08, 0.04];
  for (let i = 0; i < al.length; i++) { ctx.globalAlpha = al[i]; px(ctx, '#17300f', 0, 16 + i, W, 1); }
  ctx.globalAlpha = 1;
}

// ---- water --------------------------------------------------------------------------------------------------
const cache = new Map();
function pondCache(z) {
  const a = z.area, key = a.x + ',' + a.y + ',' + a.w + ',' + a.h;
  let e = cache.get(key);
  if (e) return e;
  const s = pondShape(a), cv = document.createElement('canvas');
  cv.width = a.w; cv.height = a.h;
  const g = cv.getContext('2d'), rng = mkRng(a.x * 7 + a.y);
  const wat = (c, r) => r >= 0 && r < a.h && c >= s.L[r] && c < a.w - s.R[r];
  for (let r = 0; r < a.h; r++) for (let c = s.L[r]; c < a.w - s.R[r]; c++) {
    let d = 99;
    for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) if (!wat(c + dx, r + dy)) d = Math.min(d, Math.hypot(dx, dy));
    d += (hash2(c, r) - 0.5) * 1.4;
    const col = d < 1.2 ? '#86c6e6' : d < 2.4 ? '#58a2d4' : d < 4 ? '#3a7fba' : d < 6 ? '#2d68a6' : d < 8 ? '#255a92' : '#1d4a7e';
    g.fillStyle = col; g.fillRect(c, r, 1, 1);
  }
  // shade under the north bank
  for (let c = 0; c < a.w; c++) { const r = s.L[0] <= c && c < a.w - s.R[0] ? 0 : -1; if (r === 0) { g.globalAlpha = 0.25; g.fillStyle = '#12304f'; g.fillRect(c, 0, 1, 2); } }
  g.globalAlpha = 1;
  for (let i = 0; i < a.w * a.h / 40; i++) { // soft deep ripples baked in
    const c = Math.floor(rng() * (a.w - 6)) + 2, r = Math.floor(rng() * (a.h - 2)) + 1;
    if (wat(c, r) && wat(c + 3, r)) { g.fillStyle = '#2f6ba8'; g.fillRect(c, r, 3, 1); }
  }
  e = { cv, s, streaks: [], ripples: [], pads: [] };
  const ns = Math.max(3, Math.round(a.w / 9));
  for (let i = 0; i < ns; i++) e.streaks.push({ row: 2 + Math.floor(rng() * (a.h - 4)), len: 4 + Math.floor(rng() * 6), sp: 2.5 + rng() * 3.5, ph: rng() * 100 });
  for (let i = 0; i < 2; i++) e.ripples.push({ off: i * 3.1 + rng() * 2, per: 6 + rng() * 2, seed: Math.floor(rng() * 1000) });
  const pp = [[0.28, 0.42, 4], [0.7, 0.64, 3], [0.52, 0.24, 3]];
  e.pads = pp.map(([fx, fy, r], i) => ({ x: a.x + Math.round(a.w * fx), y: a.y + Math.round(a.h * fy), r, ph: i * 1.7, flower: i === 0 }));
  cache.set(key, e);
  return e;
}

function lily(ctx, p, t) {
  const bob = Math.round(Math.sin(t * 0.8 + p.ph) * 0.6), x = p.x, y = p.y + bob, r = p.r;
  ctx.fillStyle = '#1f4a2a'; ctx.fillRect(x - r, y - 1, r * 2 + 1, 3); ctx.fillRect(x - r + 1, y - 2, r * 2 - 1, 5);
  ctx.fillStyle = '#3f8f3e'; ctx.fillRect(x - r + 1, y - 1, r * 2 - 1, 3); ctx.fillRect(x - r + 2, y - 2, r * 2 - 3, 1);
  ctx.fillStyle = '#62b04a'; ctx.fillRect(x - r + 2, y - 1, r - 1, 1);
  ctx.fillStyle = '#255a8a'; ctx.fillRect(x + 1, y, r, 1); // notch
  if (p.flower) {
    ctx.fillStyle = '#e88fb4'; ctx.fillRect(x - 2, y - 3, 5, 3); ctx.fillRect(x - 1, y - 4, 3, 5);
    ctx.fillStyle = '#fbe2ec'; ctx.fillRect(x - 1, y - 3, 3, 2);
    ctx.fillStyle = '#f5d84c'; ctx.fillRect(x, y - 3, 1, 1);
  }
}

function reeds(ctx, bx, by, t, seed, dir) {
  for (let i = 0; i < 5; i++) {
    const x = bx + i * 2 * dir + (i % 2), h = 9 + ((seed + i * 5) % 6), sw = Math.round(Math.sin(t * 1.3 + seed + i * 0.9) * 1);
    const mid = Math.floor(h / 2), c = i % 2 ? '#4a8a2e' : '#3a6e26';
    ctx.fillStyle = OUT; ctx.fillRect(x, by - mid, 1, mid + 1);
    ctx.fillStyle = c; ctx.fillRect(x, by - mid, 1, mid);
    ctx.fillStyle = c; ctx.fillRect(x + sw, by - h, 1, h - mid);
    if (i % 2 === 0) { ctx.fillStyle = '#6b4a2a'; ctx.fillRect(x + sw, by - h - 1, 2, 4); ctx.fillStyle = '#8a6438'; ctx.fillRect(x + sw, by - h - 1, 1, 3); ctx.fillStyle = OUT; ctx.fillRect(x + sw, by - h - 2, 1, 1); }
    else { ctx.fillStyle = '#7bbd4e'; ctx.fillRect(x + sw + 1, by - h + 1, 1, 3); }
  }
}

export function drawForestWater(ctx, world, t) {
  let zi = 0;
  for (const z of world.zones) {
    if (z.kind !== 'pond') continue;
    const a = z.area, e = pondCache(z), s = e.s;
    ctx.drawImage(e.cv, a.x, a.y);
    // drifting shimmer streaks
    for (const k of e.streaks) {
      const x0 = ((t * k.sp + k.ph) % (a.w + k.len)) - k.len, row = k.row;
      const lo = s.L[row], hi = a.w - s.R[row];
      const sx = Math.max(x0, lo), ex = Math.min(x0 + k.len, hi);
      if (ex > sx) {
        ctx.globalAlpha = 0.45 + 0.35 * Math.sin(t * 2 + k.ph); ctx.fillStyle = '#bfe6f6';
        ctx.fillRect(a.x + Math.floor(sx), a.y + row, Math.ceil(ex - sx), 1);
        ctx.globalAlpha *= 0.6; ctx.fillStyle = '#8fcaec';
        const s2 = Math.max(x0 + 2, s.L[row + 1] ?? lo), e2 = Math.min(x0 + k.len - 1, hi);
        if (e2 > s2 && row + 1 < a.h) ctx.fillRect(a.x + Math.floor(s2), a.y + row + 1, Math.ceil(e2 - s2), 1);
        ctx.globalAlpha = 1;
      }
    }
    // ripple rings
    for (const r of e.ripples) {
      const cyc = Math.floor((t + r.off) / r.per), ph = ((t + r.off) % r.per) / r.per * 1.6;
      if (ph > 1) continue;
      const cx = a.x + 8 + Math.floor(hash2(cyc, r.seed) * (a.w - 16)), cy = a.y + 5 + Math.floor(hash2(r.seed, cyc) * (a.h - 10));
      const rad = 1 + ph * 6;
      ctx.fillStyle = '#d4f0fa'; ctx.globalAlpha = (1 - ph) * 0.8;
      for (let n = 0; n < 20; n++) {
        const an = n / 20 * Math.PI * 2, rx = cx + Math.round(Math.cos(an) * rad), ry = cy + Math.round(Math.sin(an) * rad * 0.5);
        if (inWater(a, s, rx, ry)) ctx.fillRect(rx, ry, 1, 1);
      }
      ctx.globalAlpha = 1;
    }
    for (const p of e.pads) lily(ctx, p, t);
    // reeds at a few pond edges
    if (zi === 0) reeds(ctx, a.x + 3, a.y + a.h + 2, t, 3, 1);
    if (zi === 1) reeds(ctx, a.x + a.w - 5, a.y + 2, t, 7, -1);
    if (zi === 2) { reeds(ctx, a.x + a.w - 3, a.y + a.h + 2, t, 11, -1); reeds(ctx, a.x + 1, a.y + 1, t, 5, 1); }
    zi++;
  }
}
