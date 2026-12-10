// Procedural pixel-art renderer for Willowmere. All geometry comes from GET /api/world.
import { ICONS, drawText, textWidth } from './sprites.js';
import { paintForestGround, paintForestEdge } from './forest-ground.js';
import { paintForestScatter } from './forest-decor.js';

export const C = {
  grass: '#7fb04f', grassDark: '#6e9e43', grassLight: '#93c25e',
  forest: '#5d8f42', forestDark: '#4c7a36',
  path: '#d9bb8a', pathEdge: '#b99a6a', pathDot: '#c4a271',
  plaza: '#d2c4a5', plazaLine: '#b5a684',
  soil: '#8a5c38', soilDark: '#6e4628', soilWet: '#5a3820',
  outline: '#2b1d14', trunk: '#7a4e2c', trunkDark: '#5a3820',
  leaf: '#4f8a3c', leafMid: '#6fae4f', leafLight: '#93cc66',
};

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function blob(ctx, cx, cy, r, color) {
  ctx.fillStyle = color;
  for (let dy = -r; dy <= r; dy++) {
    const half = Math.floor(Math.sqrt(r * r - dy * dy));
    ctx.fillRect(Math.round(cx - half), Math.round(cy + dy), half * 2 + 1, 1);
  }
}

function mix(hex, toward, t) {
  const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const a = p(hex), b = p(toward);
  return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
const dim = (hex) => mix(hex, '#8a8478', 0.55);

// ---------------- static terrain (pre-rendered once) ----------------
export function renderTerrain(world) {
  const c = document.createElement('canvas');
  c.width = world.width; c.height = world.height;
  const ctx = c.getContext('2d');
  const r = rng(7);
  ctx.fillStyle = C.grass; ctx.fillRect(0, 0, c.width, c.height);
  // soft, irregular shade patches (hand-painted grass rather than a visible tile grid)
  for (let i = 0; i < 70; i++) {
    const px = Math.floor(r() * c.width), py = Math.floor(r() * c.height), pr = 5 + Math.floor(r() * 9);
    const col = r() < 0.6 ? '#7aab4a' : '#85b654';
    for (let k = 0; k < 4; k++) blob(ctx, px + Math.floor((r() - 0.5) * pr * 1.6), py + Math.floor((r() - 0.5) * pr), Math.max(3, pr - k * 2), col);
  }
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = r() < 0.5 ? C.grassDark : C.grassLight;
    ctx.fillRect(Math.floor(r() * c.width), Math.floor(r() * c.height), 1, r() < 0.3 ? 2 : 1);
  }
  // grass tufts (little V blades with a highlight)
  for (let i = 0; i < 520; i++) {
    const gx = Math.floor(r() * c.width), gy = Math.floor(r() * c.height);
    ctx.fillStyle = '#5f9139';
    ctx.fillRect(gx, gy, 1, 2); ctx.fillRect(gx + 2, gy, 1, 2); ctx.fillRect(gx + 1, gy + 1, 1, 2);
    ctx.fillStyle = '#a2cf6a'; ctx.fillRect(gx + 1, gy, 1, 1);
  }
  for (const z of world.zones) {
    const { x, y, w, h } = z.area;
    if (z.kind === 'forest') {
      paintForestGround(ctx, world, z.area); // forest-ground.js: grass, trails, pond banks
    } else if (z.kind === 'path') {
      ctx.fillStyle = C.path; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = C.pathEdge;
      if (w > h) { ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1); }
      for (let i = 0; i < (w * h) / 40; i++) {
        ctx.fillStyle = r() < 0.5 ? C.pathDot : '#e6cca0';
        ctx.fillRect(x + Math.floor(r() * w), y + 1 + Math.floor(r() * Math.max(1, h - 2)), 1, 1);
      }
      // pebbles with a lit top edge
      for (let i = 0; i < (w * h) / 260; i++) {
        const px = x + 2 + Math.floor(r() * (w - 4)), py = y + 3 + Math.floor(r() * Math.max(1, h - 6));
        ctx.fillStyle = '#a88a5e'; ctx.fillRect(px, py, 3, 2);
        ctx.fillStyle = '#efd9ae'; ctx.fillRect(px, py, 2, 1);
      }
      // ragged grass overhang along long edges
      if (w > h) for (let xx = x; xx < x + w; xx += 1 + Math.floor(r() * 3)) {
        ctx.fillStyle = C.grassDark;
        if (r() < 0.55) ctx.fillRect(xx, y, 1, 1 + Math.floor(r() * 2));
        if (r() < 0.55) ctx.fillRect(xx, y + h - 1 - Math.floor(r() * 2), 1, 2);
      }
    } else if (z.kind === 'plaza') {
      ctx.fillStyle = C.plaza; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = C.plazaLine;
      for (let yy = y; yy < y + h; yy += 8) {
        ctx.fillRect(x, yy, w, 1);
        for (let xx = x + ((yy / 8) % 2 ? 4 : 0); xx < x + w; xx += 12) ctx.fillRect(xx, yy, 1, 8);
      }
      ctx.fillStyle = '#b09f7c'; ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1);
    } else if (z.kind === 'soil') {
      ctx.fillStyle = '#9c6c44'; ctx.fillRect(x, y, w, h); // the field itself (furrows, fence, crops) is drawn live by farm.js
    } else if (z.kind === 'meadow') {
      ctx.fillStyle = '#8cbf5a'; ctx.fillRect(x, y, w, h);
      for (let i = 0; i < 160; i++) {
        ctx.fillStyle = ['#f7f0d8', '#f7d35a', '#e87aa8', '#a0d070'][Math.floor(r() * 4)];
        ctx.fillRect(x + Math.floor(r() * w), y + 2 + Math.floor(r() * (h - 2)), 1, 1);
      }
    }
  }
  paintForestEdge(ctx, world);        // forest-ground.js: the dense tree line along the top
  paintForestScatter(ctx, world);     // forest-decor.js: flat ground details (ferns, mushrooms, moss, pebbles)
  // cow pen beside the milk stall (matches the solid in World.cs)
  fence(ctx, 16, 272, 96, 30);
  // village entrance arch on the west street
  ctx.fillStyle = '#6a4428'; ctx.fillRect(2, 212, 3, 22); ctx.fillRect(2, 246, 3, 6);
  ctx.fillStyle = '#8a6040'; ctx.fillRect(0, 208, 10, 3);
  return c;
}

function fence(ctx, x, y, w, h) {
  ctx.fillStyle = '#a07850';
  ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + 4, w, 1);
  ctx.fillRect(x, y + h - 4, w, 1);
  ctx.fillStyle = '#6a4428';
  for (let xx = x; xx <= x + w; xx += 10) ctx.fillRect(xx, y - 2, 2, 8);
  ctx.fillRect(x, y, 2, h); ctx.fillRect(x + w, y, 2, h);
}

// ---------------- dynamic objects ----------------
export function drawShadow(ctx, x, y, w) {
  ctx.fillStyle = 'rgba(40,30,20,0.25)';
  ctx.fillRect(Math.round(x - w / 2), Math.round(y - 1), w, 2);
  ctx.fillRect(Math.round(x - w / 2 + 1), Math.round(y - 2), w - 2, 4);
}

// Shared "interactable" cue: a small four-point glint, staggered per object (period 5s, visible ~0.7s).
function glint(ctx, gx, gy, seed, ts, color = '#fffbd0') {
  const per = 5, ph = ((ts + seed * 0.731) % per + per) % per;
  if (ph > 0.7) return;
  const k = ph / 0.7, s = k < 0.5 ? k * 2 : (1 - k) * 2; // 0..1..0
  const a = Math.round(s * 2);
  ctx.fillStyle = color;
  ctx.fillRect(gx, gy, 1, 1);
  if (a >= 1) { ctx.fillRect(gx - 1, gy, 1, 1); ctx.fillRect(gx + 1, gy, 1, 1); ctx.fillRect(gx, gy - 1, 1, 1); ctx.fillRect(gx, gy + 1, 1, 1); }
  if (a >= 2) { ctx.fillRect(gx - 2, gy, 1, 1); ctx.fillRect(gx + 2, gy, 1, 1); ctx.fillRect(gx, gy - 2, 1, 1); ctx.fillRect(gx, gy + 2, 1, 1); }
}
const OAK_OUT = '#1e2e16';
function oakBlobs(ctx, x, y, list, grow, color) {
  for (const [dx, dy, r] of list) blob(ctx, x + dx, y + dy, r + grow, color);
}

export function drawTree(ctx, o, status, progress, t, life = 1) {
  const x = o.x, y = o.y;
  if (status === 'mature') {
    drawShadow(ctx, x, y, 22);
    // roots + trunk (outlined)
    ctx.fillStyle = OAK_OUT; ctx.fillRect(x - 5, y - 2, 11, 3); ctx.fillRect(x - 4, y - 14, 9, 13);
    ctx.fillStyle = '#7a4e2c'; ctx.fillRect(x - 3, y - 14, 7, 12); ctx.fillRect(x - 4, y - 2, 9, 1);
    ctx.fillStyle = '#5a3820'; ctx.fillRect(x + 2, y - 14, 2, 12); ctx.fillRect(x + 3, y - 2, 2, 1);
    ctx.fillStyle = '#9a6a3c'; ctx.fillRect(x - 3, y - 14, 1, 11); // lit edge
    // bark texture
    ctx.fillStyle = '#4a2c18';
    ctx.fillRect(x - 1, y - 12, 1, 3); ctx.fillRect(x + 1, y - 8, 1, 4); ctx.fillRect(x - 2, y - 5, 1, 3); ctx.fillRect(x, y - 4, 1, 2);
    ctx.fillStyle = '#a97a48'; ctx.fillRect(x, y - 11, 1, 2); ctx.fillRect(x - 2, y - 9, 1, 1);
    // axe notch: a wedge cut into the left side of the trunk, pale wood inside
    ctx.fillStyle = OAK_OUT; ctx.fillRect(x - 4, y - 8, 4, 4);
    ctx.fillStyle = '#e8cf9c'; ctx.fillRect(x - 3, y - 7, 3, 2);
    ctx.fillStyle = '#b8935c'; ctx.fillRect(x - 2, y - 5, 2, 1);
    ctx.fillStyle = '#7a4e2c'; ctx.fillRect(x - 4, y - 8, 1, 1);
    // fallen wood chips
    ctx.fillStyle = OAK_OUT; ctx.fillRect(x - 8, y, 3, 2);
    ctx.fillStyle = '#e8cf9c'; ctx.fillRect(x - 7, y, 2, 1); ctx.fillStyle = '#b8935c'; ctx.fillRect(x - 6, y + 1, 1, 1);
    ctx.fillStyle = '#e8cf9c'; ctx.fillRect(x - 10, y - 1, 1, 1);
    // canopy: three-tone oak, lobed
    const sway = Math.round(Math.sin(t * 1.3 + x) * 1.2 * life);
    const cx = x + sway;
    const L = [[-7, -19, 6], [7, -19, 6], [0, -25, 7], [0, -18, 8], [-4, -23, 6], [4, -23, 6]];
    oakBlobs(ctx, cx, y, L, 1, OAK_OUT);
    oakBlobs(ctx, cx, y, L, 0, '#2d6a30');
    oakBlobs(ctx, cx - 1, y - 1, [[-7, -19, 4], [0, -25, 5], [-3, -21, 5], [5, -22, 3]], 0, '#4a9a3c');
    oakBlobs(ctx, cx - 2, y - 2, [[-4, -25, 2], [-8, -21, 2], [1, -28, 2], [4, -25, 1]], 0, '#8fd05a');
    ctx.fillStyle = '#1f4a26';
    ctx.fillRect(cx - 6, y - 13, 3, 1); ctx.fillRect(cx + 2, y - 12, 4, 1); ctx.fillRect(cx - 1, y - 15, 2, 1); ctx.fillRect(cx + 7, y - 17, 2, 1);
    ctx.fillStyle = '#b6e87a';
    ctx.fillRect(cx - 5, y - 27, 1, 1); ctx.fillRect(cx + 2, y - 29, 1, 1); ctx.fillRect(cx - 9, y - 22, 1, 1); ctx.fillRect(cx + 1, y - 24, 1, 1);
    glint(ctx, cx + 6, y - 27, x * 0.37 + y * 0.11, t);
  } else if (status === 'empty') {
    drawShadow(ctx, x, y, 14);
    ctx.fillStyle = OAK_OUT; ctx.fillRect(x - 6, y - 3, 13, 4); ctx.fillRect(x - 5, y - 8, 11, 6);
    ctx.fillStyle = '#6a4222'; ctx.fillRect(x - 5, y - 3, 11, 3); ctx.fillRect(x - 4, y - 5, 9, 2);
    ctx.fillStyle = '#4a2c18'; ctx.fillRect(x + 2, y - 5, 3, 3); ctx.fillRect(x - 5, y - 1, 11, 1);
    ctx.fillStyle = '#e8cf9c'; ctx.fillRect(x - 4, y - 7, 9, 3);
    ctx.fillStyle = '#c9a56c'; ctx.fillRect(x - 3, y - 6, 7, 1); ctx.fillRect(x - 1, y - 7, 3, 1);
    ctx.fillStyle = '#a07a44'; ctx.fillRect(x, y - 6, 1, 1);
    ctx.fillStyle = '#4f8a3a'; ctx.fillRect(x + 5, y - 2, 1, 2); ctx.fillRect(x + 6, y - 1, 1, 1);
  } else if (status === 'planted') {
    ctx.fillStyle = OAK_OUT; ctx.fillRect(x - 6, y - 5, 12, 6); ctx.fillRect(x - 5, y - 6, 10, 1);
    ctx.fillStyle = '#7a4a2a'; ctx.fillRect(x - 5, y - 5, 10, 5); ctx.fillRect(x - 4, y - 6, 8, 1);
    ctx.fillStyle = '#9a6a40'; ctx.fillRect(x - 4, y - 6, 4, 1); ctx.fillRect(x - 5, y - 5, 2, 1);
    ctx.fillStyle = '#5a3820'; ctx.fillRect(x - 5, y - 1, 10, 1); ctx.fillRect(x + 2, y - 4, 2, 1);
    ctx.fillStyle = OAK_OUT; ctx.fillRect(x - 2, y - 7, 4, 3);
    ctx.fillStyle = '#d8aa5a'; ctx.fillRect(x - 1, y - 6, 2, 1); ctx.fillStyle = '#a87a3a'; ctx.fillRect(x - 1, y - 5, 2, 1);
  } else {
    // growing sapling: height grows with progress
    ctx.fillStyle = OAK_OUT; ctx.fillRect(x - 6, y - 5, 12, 6);
    ctx.fillStyle = '#5a3820'; ctx.fillRect(x - 5, y - 5, 10, 5);
    ctx.fillStyle = '#6e4628'; ctx.fillRect(x - 4, y - 5, 4, 1);
    const hgt = 4 + Math.floor(progress * 11);
    ctx.fillStyle = OAK_OUT; ctx.fillRect(x - 1, y - 5 - hgt, 3, hgt);
    ctx.fillStyle = '#6a8a34'; ctx.fillRect(x, y - 5 - hgt, 1, hgt);
    const sw = Math.round(Math.sin(t * 1.6 + x) * 0.8);
    const ly = y - 5 - hgt;
    blob(ctx, x - 3 + sw, ly + 1, 3, OAK_OUT); blob(ctx, x + 3 + sw, ly, 3, OAK_OUT);
    blob(ctx, x - 3 + sw, ly + 1, 2, '#3f8a3a'); blob(ctx, x + 3 + sw, ly, 2, '#4a9a3c');
    ctx.fillStyle = '#8fd05a'; ctx.fillRect(x - 4 + sw, ly, 1, 1); ctx.fillRect(x + 2 + sw, ly - 1, 1, 1);
    if (progress > 0.5) {
      blob(ctx, x + sw, ly - 3, 4, OAK_OUT); blob(ctx, x + sw, ly - 3, 3, '#4a9a3c'); blob(ctx, x + sw - 1, ly - 4, 1, '#8fd05a');
    }
  }
}

export function drawStone(ctx, o, available) {
  const x = o.x, y = o.y;
  const ts = (typeof performance !== 'undefined' ? performance.now() : 0) / 1000;
  if (available) {
    drawShadow(ctx, x, y, 20);
    // angular rock: [left, right] spans per row, rows y-12 .. y-3
    const rows = [[-3, 2], [-5, 4], [-7, 6], [-8, 7], [-8, 8], [-9, 8], [-9, 8], [-8, 8], [-8, 7], [-6, 6]];
    const top = y - 12;
    ctx.fillStyle = OAK_OUT;
    rows.forEach(([l, r], i) => ctx.fillRect(x + l - 1, top + i, r - l + 3, 1));
    ctx.fillRect(x + rows[0][0], top - 1, rows[0][1] - rows[0][0] + 1, 1);
    ctx.fillRect(x + rows[9][0], y - 2, rows[9][1] - rows[9][0] + 1, 1);
    rows.forEach(([l, r], i) => {
      const yy = top + i;
      ctx.fillStyle = '#6a717a'; ctx.fillRect(x + l, yy, r - l + 1, 1);
      ctx.fillStyle = '#9aa2ab'; ctx.fillRect(x + l, yy, Math.max(1, Math.floor((r - l) * 0.55)), 1);
      if (i >= 6) { ctx.fillStyle = '#4e555e'; ctx.fillRect(x + r - 3, yy, 4, 1); }
    });
    ctx.fillStyle = '#cfd6dc'; ctx.fillRect(x - 3, top, 4, 1); ctx.fillRect(x - 5, top + 1, 3, 1); ctx.fillRect(x - 7, top + 2, 2, 1);
    ctx.fillStyle = '#3e444c'; ctx.fillRect(x + 1, top + 3, 1, 3); ctx.fillRect(x + 2, top + 5, 1, 2); ctx.fillRect(x - 5, top + 6, 3, 1);
    // crystal cluster poking out of the top
    ctx.fillStyle = OAK_OUT; ctx.fillRect(x + 1, top - 4, 4, 5); ctx.fillRect(x + 2, top - 5, 2, 1);
    ctx.fillStyle = '#5ec0f0'; ctx.fillRect(x + 2, top - 3, 2, 4); ctx.fillRect(x + 2, top - 4, 1, 1);
    ctx.fillStyle = '#e8fbff'; ctx.fillRect(x + 2, top - 3, 1, 2);
    // ore veins: pale-blue flecks and amber glints
    ctx.fillStyle = OAK_OUT; ctx.fillRect(x - 6, y - 7, 4, 3);
    ctx.fillStyle = '#7fd8ff'; ctx.fillRect(x - 5, y - 6, 2, 1); ctx.fillStyle = '#e8fbff'; ctx.fillRect(x - 5, y - 6, 1, 1); ctx.fillStyle = '#3a9ad0'; ctx.fillRect(x - 4, y - 5, 1, 1);
    ctx.fillStyle = '#ffb43a'; ctx.fillRect(x + 3, y - 6, 2, 2); ctx.fillStyle = '#ffe58a'; ctx.fillRect(x + 3, y - 6, 1, 1);
    ctx.fillStyle = '#ffb43a'; ctx.fillRect(x - 2, y - 10, 1, 1); ctx.fillRect(x + 5, y - 9, 1, 1);
    ctx.fillStyle = '#7fd8ff'; ctx.fillRect(x - 1, y - 4, 2, 1); ctx.fillRect(x + 6, y - 4, 1, 1);
    glint(ctx, x + 3, top - 5, x * 0.29 + y * 0.17, ts, '#e8fbff');
  } else {
    // mined: outlined rubble and a few chips
    const pieces = [[-6, -4, 5, 3], [1, -3, 5, 3], [-2, -6, 4, 3]];
    for (const [dx, dy, w, h] of pieces) {
      ctx.fillStyle = OAK_OUT; ctx.fillRect(x + dx - 1, y + dy - 1, w + 2, h + 2);
      ctx.fillStyle = '#7a8189'; ctx.fillRect(x + dx, y + dy, w, h);
      ctx.fillStyle = '#a9b0b7'; ctx.fillRect(x + dx, y + dy, w - 1, 1);
      ctx.fillStyle = '#585f68'; ctx.fillRect(x + dx + 1, y + dy + h - 1, w - 1, 1);
    }
    ctx.fillStyle = '#7fd8ff'; ctx.fillRect(x - 3, y - 3, 1, 1);
    ctx.fillStyle = '#ffb43a'; ctx.fillRect(x + 4, y - 2, 1, 1);
    ctx.fillStyle = '#9aa2ab'; ctx.fillRect(x - 8, y, 2, 1); ctx.fillRect(x + 7, y - 1, 1, 1); ctx.fillRect(x + 5, y + 1, 2, 1);
    ctx.fillStyle = 'rgba(40,30,20,0.25)'; ctx.fillRect(x - 7, y + 1, 14, 1);
  }
}

// Forest flower patches: a raised bed of bright, outlined five-petal blooms (LPC-style dark outline,
// shade + light petal tones). Each patch mixes two species picked from its index.
const FLOWER_SPECIES = [
  { p: '#ff5fa2', l: '#ffb8d8', s: '#d0307a', c: '#ffe14d', o: '#6a1a3e' }, // pink
  { p: '#ffd21f', l: '#fff38a', s: '#e0921a', c: '#d0561a', o: '#6a3a10' }, // yellow
  { p: '#b06cff', l: '#dcbcff', s: '#7a3ad0', c: '#ffe14d', o: '#3a1a6a' }, // violet
  { p: '#f4f2ff', l: '#ffffff', s: '#c4c0e0', c: '#ffc83a', o: '#4a4a6a' }, // white
  { p: '#ff8a2a', l: '#ffc27a', s: '#d0560e', c: '#ffe14d', o: '#6a2a0a' }, // orange
  { p: '#4aa8ff', l: '#aedcff', s: '#2a68d0', c: '#fff6c0', o: '#123a6a' }, // blue
];
// 5x5 bloom: l light petal, p petal, s shaded petal, c centre. The outline is traced around it.
const FBLOOM = ['.l.p.', 'llpps', '.pcp.', 'ppsps', '.s.s.'];
const BLOOM_CELLS = [], BLOOM_EDGE = [];
FBLOOM.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') BLOOM_CELLS.push([x - 2, y - 2, ch]); }));
{
  const filled = new Set(BLOOM_CELLS.map(([x, y]) => `${x},${y}`)), seen = new Set();
  for (const [x, y] of BLOOM_CELLS) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const k = `${x + dx},${y + dy}`;
    if (!filled.has(k) && !seen.has(k)) { seen.add(k); BLOOM_EDGE.push([x + dx, y + dy]); }
  }
}
const FLEAF = { o: '#1c4a24', d: '#2f8a3a', m: '#4fb84a', l: '#86dc5e' };
function fpx(ctx, c, x, y, w = 1, h = 1) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); }
function bloom(ctx, x, y, sp, scale = 1) {
  if (scale < 1) { // half-open bud: a small plus of petals
    fpx(ctx, sp.o, x - 2, y - 1, 5, 3); fpx(ctx, sp.o, x - 1, y - 2, 3, 5);
    fpx(ctx, sp.p, x - 1, y, 3, 1); fpx(ctx, sp.p, x, y - 1, 1, 3); fpx(ctx, sp.l, x - 1, y, 1, 1); fpx(ctx, sp.c, x, y, 1, 1);
    return;
  }
  for (const [dx, dy] of BLOOM_EDGE) fpx(ctx, sp.o, x + dx, y + dy);
  for (const [dx, dy, ch] of BLOOM_CELLS) fpx(ctx, sp[ch], x + dx, y + dy);
}
function leafPair(ctx, x, y, flip) {
  const d = flip ? -1 : 1;
  fpx(ctx, FLEAF.o, x + d, y - 1, 1, 1); fpx(ctx, FLEAF.o, x + d * 3, y - 2, 1, 1);
  fpx(ctx, FLEAF.m, x + d, y, 1, 1); fpx(ctx, FLEAF.m, x + d * 2, y - 1, 1, 1); fpx(ctx, FLEAF.l, x + d * 2, y - 2, 1, 1);
  fpx(ctx, FLEAF.d, x - d, y + 1, 1, 1); fpx(ctx, FLEAF.m, x - d * 2, y, 1, 1);
}
function flowerBed(ctx, x, y, wet) {
  const soil = wet ? ['#4a2a18', '#5e3620', '#7a4a2a'] : ['#5a3820', '#7a4a2a', '#9a6a40']; // dark, base, lit
  fpx(ctx, '#2a180e', x - 12, y - 6, 24, 7); fpx(ctx, '#2a180e', x - 13, y - 5, 26, 5);
  fpx(ctx, soil[1], x - 12, y - 5, 24, 5); fpx(ctx, soil[1], x - 11, y - 6, 22, 1);
  fpx(ctx, soil[2], x - 11, y - 6, 22, 1); fpx(ctx, soil[0], x - 12, y - 1, 24, 1);
  for (let k = -9; k <= 9; k += 6) { fpx(ctx, soil[0], x + k, y - 3, 3, 1); fpx(ctx, soil[2], x + k + 1, y - 4, 2, 1); } // tilled clods
  for (const [k, h] of [[-15, 3], [-14, 2], [14, 2], [15, 3]]) { fpx(ctx, '#3c8a34', x + k, y - h, 1, h); fpx(ctx, '#6ccc4e', x + k, y - h, 1, 1); } // grass tufts at the ends
}
// Head positions (relative to the patch anchor), drawn back to front.
const FSPOTS = [[-8, -12], [-1, -16], [7, -13], [-4, -8], [4, -9], [10, -7], [-10, -6]];
export function drawFlowerPatch(ctx, o, status, progress, t, idx, life = 1) {
  const x = o.x, y = o.y;
  const A = FLOWER_SPECIES[idx % FLOWER_SPECIES.length], B = FLOWER_SPECIES[(idx + 2) % FLOWER_SPECIES.length];
  flowerBed(ctx, x, y, status === 'growing'); // dark, damp soil once watered
  if (status === 'empty') {
    fpx(ctx, '#8a8a80', x - 6, y - 4, 2, 1); fpx(ctx, '#b0b0a4', x + 5, y - 3, 1, 1); fpx(ctx, '#4f8a3a', x + 2, y - 5, 1, 2);
    return;
  }
  if (status === 'planted') { // seeds in shallow holes, waiting for water
    for (const [dx, dy] of [[-7, -3], [-2, -4], [3, -3], [8, -4]]) { fpx(ctx, '#3a2214', x + dx - 1, y + dy, 3, 1); fpx(ctx, '#e8c88a', x + dx, y + dy, 1, 1); }
    return;
  }
  // low leafy clump along the bed
  const leafy = status === 'mature' ? 1.5 : Math.min(1, progress * 1.6);
  for (let k = -10; k <= 10; k += 4) {
    const h = Math.max(1, Math.round((2 + ((k + 12) * 7) % 3) * leafy));
    fpx(ctx, FLEAF.o, x + k - 1, y - 5 - h, 4, h + 1); fpx(ctx, FLEAF.d, x + k, y - 5 - h + 1, 2, h);
    fpx(ctx, FLEAF.m, x + k, y - 5 - h + 1, 1, Math.max(1, h - 1)); fpx(ctx, FLEAF.l, x + k, y - 5 - h + 1, 1, 1);
  }
  if (status === 'growing' && progress < 0.35) return; // just sprouts so far
  const open = status === 'mature';
  const grow = open ? 1 : Math.min(1, (progress - 0.35) / 0.65);
  FSPOTS.forEach(([dx, dy], i) => {
    if (!open && i > 4) return;
    const sp = i % 3 === 1 ? B : A;
    const sway = Math.round(Math.sin(t * 2 + i * 1.3 + x * 0.07) * 1.2 * life);
    const hx = x + dx + (open ? sway : 0), hy = y + Math.round(dy * (open ? 1 : 0.55 + 0.45 * grow));
    const base = y - 5;
    const s0 = x + dx; // stem bends from its fixed root to the swaying head
    for (let sy = hy + 2; sy < base; sy++) fpx(ctx, '#2f7a34', s0 + Math.round((hx - s0) * (base - sy) / (base - hy)), sy);
    if (base - hy > 6) leafPair(ctx, hx, Math.round((hy + base) / 2) + 1, i % 2 === 0);
    if (open) bloom(ctx, hx, hy, sp);
    else if (progress > 0.7) bloom(ctx, hx, hy, sp, 0.5);
    else { fpx(ctx, FLEAF.o, hx - 1, hy - 1, 3, 3); fpx(ctx, FLEAF.m, hx, hy, 1, 1); fpx(ctx, sp.p, hx, hy - 1, 1, 1); } // closed bud, colour peeking
  });
  if (open && Math.sin(t * 1.7 + idx) > 0.92) fpx(ctx, '#fffbe0', x - 1 + (idx % 3) * 4, y - 20, 1, 1); // a glint of pollen
}

// ---------------- buildings: chunky pixel-art (drawn at half resolution, scaled 2x) ----------------
// Each building is rasterised once per (kind, size, repaired) into a small cached sprite where 1 art pixel = 2 world px.
const BPAL = {
  house: { wall: '#bfe4dc', wallLt: '#e2f6f1', wallDk: '#8cbdb4', roof: '#c86a3a', roofLt: '#e48c4e', roofDk: '#8a3f26', trim: '#6a3a24', shut: '#9a5a32', shutLt: '#c8803f', door: '#7a4426', doorLt: '#a0603a', base: '#b86a5a', baseLt: '#d48c7a', baseDk: '#874a40' },
  shop: { wall: '#f2deb2', wallLt: '#fcefcc', wallDk: '#ccb285', roof: '#3f8a78', roofLt: '#5caa92', roofDk: '#2a5e52', trim: '#5a3a24', shut: '#3f7a6a', shutLt: '#5a9a88', door: '#6a4a2a', doorLt: '#8a6440', base: '#a08870', baseLt: '#c2aa90', baseDk: '#786250' },
  bakery: { wall: '#f2dcb4', wallLt: '#fdeed2', wallDk: '#cfae86', roof: '#c4643a', roofLt: '#e28652', roofDk: '#8c4426', trim: '#7a4a2a', shut: '#a8643a', shutLt: '#cc8650', door: '#7a4426', doorLt: '#a0603a', base: '#b07a5a', baseLt: '#cc9878', baseDk: '#86563e' },
  museum: { wall: '#e2dccc', wallLt: '#f6f2e6', wallDk: '#b6ae9e', roof: '#5e6a92', roofLt: '#7c8ab2', roofDk: '#404a6a', trim: '#8a8270', shut: '#7a7262', shutLt: '#9a9282', door: '#5a4a6a', doorLt: '#7a6a8a', base: '#b0a898', baseLt: '#ccc4b4', baseDk: '#8a8274' },
  flower_shop: { wall: '#f6dce4', wallLt: '#fdf0f4', wallDk: '#d6b0bd', roof: '#8a5aa8', roofLt: '#aa7cc6', roofDk: '#60407a', trim: '#6a4050', shut: '#c06a8a', shutLt: '#e092ac', door: '#6a4a5a', doorLt: '#8a6a7a', base: '#b87a8a', baseLt: '#d49aa8', baseDk: '#8a5464' },
};
const BK = '#3a2218';
const LEAF = ['#2f7a34', '#4a9a3e', '#6cbc52'];
const BLOOM = ['#f4a6c0', '#f7d35a', '#fff0f5', '#7ab8f0', '#e86a8a'];
const SPRITES = {};

function buildingSprite(kind, w, h, repaired) {
  const key = `${kind}|${w}|${h}|${repaired}`;
  if (SPRITES[key]) return SPRITES[key];
  const W = Math.round(w / 2), H = Math.round(h / 2), ox = 4, oy = 6;
  const cv = document.createElement('canvas'); cv.width = W + 8; cv.height = H + oy + 1;
  const g = cv.getContext('2d');
  const broken = !repaired && kind !== 'house' && kind !== 'shop';
  const p = broken ? Object.fromEntries(Object.entries(BPAL[kind]).map(([k, v]) => [k, dim(v)])) : BPAL[kind];
  const r = rng(kind.length * 31 + w);
  const P = (c, x, y, ww = 1, hh = 1) => { g.fillStyle = c; g.fillRect(x, y, ww, hh); };
  const wallTop = oy + 12, bottom = oy + H - 1, cx = ox + Math.floor(W / 2);
  const leaf = broken ? ['#6a5a3a', '#8a7448', '#a08a5a'] : LEAF;

  // chimney (behind the roof)
  if (kind === 'house' || kind === 'bakery') {
    const chx = ox + W - 12;
    P(BK, chx - 1, oy - 5, 7, 11); P(p.baseDk, chx, oy - 4, 5, 10); P(p.base, chx, oy - 4, 3, 10);
    for (let yy = oy - 3; yy < oy + 5; yy += 2) P(p.baseLt, chx + ((yy / 2) % 2 ? 0 : 2), yy, 1, 1);
    P(BK, chx - 2, oy - 6, 9, 2); P(p.roofDk, chx - 1, oy - 6, 7, 1);
  }

  // walls with clapboard lines, edge shading and a highlight column
  P(BK, ox - 1, wallTop, W + 2, bottom - wallTop + 2);
  P(p.wall, ox, wallTop, W, bottom - wallTop + 1);
  if (kind !== 'museum') for (let yy = wallTop + 3; yy < bottom - 1; yy += 3) P(mix(p.wall, p.wallDk, 0.45), ox, yy, W, 1);
  P(p.wallDk, ox, wallTop, 1, bottom - wallTop + 1); P(p.wallDk, ox + W - 1, wallTop, 1, bottom - wallTop + 1);
  P(p.wallLt, ox + 1, wallTop + 1, 1, bottom - wallTop - 1);
  P(p.wallDk, ox, wallTop + 1, W, 1); // eave shadow

  // roof: stepped trapezoid with staggered shingles
  for (let rr = 0; rr <= 12; rr++) {
    const inset = Math.floor((12 - rr) * 0.45), x0 = ox - 3 + inset, x1 = ox + W + 2 - inset, y = oy + rr;
    if (rr === 0) { P(BK, x0, y, x1 - x0 + 1, 1); continue; }
    const band = Math.floor((rr - 1) / 3), ph = (rr - 1) % 3;
    P(ph === 2 ? p.roofDk : ph === 0 ? p.roofLt : p.roof, x0, y, x1 - x0 + 1, 1);
    if (ph === 1) for (let xx = x0 + ((band * 2) % 4); xx <= x1; xx += 4) P(p.roofDk, xx, y, 1, 1);
    P(BK, x0, y, 1, 1); P(BK, x1, y, 1, 1);
  }
  P(BK, ox - 3, oy + 13, W + 6, 1);
  if (broken) { // roof hole with jagged edges + missing shingles
    const hx = ox + Math.floor(W * 0.22);
    P(BK, hx, oy + 4, 7, 4); P(BK, hx + 1, oy + 3, 4, 6); P('#1e1612', hx + 1, oy + 4, 5, 3);
    for (let i = 0; i < 6; i++) P(p.roofDk, ox + Math.floor(r() * W), oy + 2 + Math.floor(r() * 9), 2, 1);
  }

  // front gable (sign or attic window lives here)
  const gable = kind !== 'museum';
  const hw = kind === 'shop' ? 9 : 10, gh = 10;
  if (gable) {
    for (let i = 0; i <= gh; i++) {
      const y = oy + 12 - i, half = Math.round(hw * (1 - i / (gh + 1)));
      if (half < 1) { P(BK, cx - 1, y, 2, 1); continue; }
      P(BK, cx - half - 2, y, half * 2 + 4, 1);
      P(p.roofLt, cx - half - 1, y, 2, 1); P(p.roofLt, cx + half - 1, y, 2, 1);
      if (half > 2) for (let xx = cx - half + 1; xx < cx + half - 1; xx++) P(xx % 2 ? p.wallLt : p.wall, xx, y, 1, 1);
    }
    P(p.trim, cx - hw + 1, oy + 12, hw * 2 - 2, 1);
    if (kind === 'house') { // little round attic window
      P(BK, cx - 2, oy + 5, 4, 5); P(BK, cx - 3, oy + 6, 6, 3);
      P('#bfe8f4', cx - 2, oy + 6, 4, 3); P('#ffffff', cx - 2, oy + 6, 1, 1); P(BK, cx, oy + 6, 1, 3); P(BK, cx - 2, oy + 7, 4, 1);
    }
  } else { // museum: wide low pediment with a frieze
    for (let i = 0; i <= 6; i++) {
      const y = oy + 12 - i, half = Math.round((W / 2 + 1) * (1 - i / 7));
      P(BK, cx - half - 1, y, half * 2 + 2, 1);
      if (half > 1) P(i === 0 ? p.wallDk : p.wallLt, cx - half, y, half * 2, 1);
    }
    for (let xx = ox + 2; xx < ox + W - 2; xx += 3) P(p.wallDk, xx, oy + 12, 1, 1);
  }

  // windows: frame, glass with reflection or warm light, mullions, shutters and an overflowing window box
  const lit = !broken;
  const window = (x0, y0, { shutters = true, box = true, tall = false } = {}) => {
    const gh2 = tall ? 8 : 6;
    P(BK, x0 - 1, y0 - 1, 10, gh2 + 2);
    P(lit ? '#ffd77a' : '#45444f', x0, y0, 8, gh2);
    if (lit) { P('#fff1b8', x0, y0, 3, 2); P('#f2b860', x0 + 4, y0 + gh2 - 2, 4, 2); P(p.shutLt, x0, y0, 1, gh2); P(p.shutLt, x0 + 7, y0, 1, gh2); } // curtains
    else { P('#6a6a78', x0 + 5, y0 + 1, 1, 1); P('#6a6a78', x0 + 6, y0 + 2, 1, 1); }
    P(p.trim, x0 + 3, y0, 2, gh2); P(p.trim, x0, y0 + Math.floor(gh2 / 2) - 1, 8, 1);
    if (tall) { P(BK, x0, y0 - 1, 8, 1); P(p.wallLt, x0 + 1, y0 - 2, 6, 1); } // arched lintel
    if (shutters) for (const sx of [x0 - 3, x0 + 9]) {
      P(BK, sx - (sx < x0 ? 0 : -1) - (sx < x0 ? 1 : 0), y0 - 1, 1, gh2 + 2);
      P(p.shut, sx, y0 - 1, 2, gh2 + 2);
      for (let yy = y0; yy < y0 + gh2; yy += 2) P(p.shutLt, sx, yy, 2, 1);
      if (broken && sx > x0) P(BK, sx, y0 + 2, 2, 1); // hanging off a hinge
    }
    if (broken) { // boarded up
      for (let i = 0; i < 8; i++) { P('#8a6a48', x0 + i, y0 + Math.floor(i * gh2 / 9), 1, 2); P('#8a6a48', x0 + i, y0 + gh2 - 2 - Math.floor(i * gh2 / 9), 1, 2); }
    }
    if (box) {
      P(BK, x0 - 2, y0 + gh2, 12, 3); P(p.trim, x0 - 1, y0 + gh2 + 1, 10, 1);
      for (let i = 0; i < 10; i++) {
        const lx = x0 - 1 + i;
        P(leaf[Math.floor(r() * 3)], lx, y0 + gh2 - 1 - Math.floor(r() * 2), 1, 2);
        if (!broken && r() < 0.35) P(BLOOM[Math.floor(r() * BLOOM.length)], lx, y0 + gh2 - 2, 1, 1);
      }
      if (!broken) { P(leaf[0], x0 + 1, y0 + gh2 + 3, 1, 2); P(leaf[1], x0 + 6, y0 + gh2 + 3, 1, 1); } // trailing vines
    }
  };

  const doorW = kind === 'museum' ? 10 : 8, doorH = 11, dx = cx - doorW / 2, dy = bottom - 1 - doorH;
  const winY = wallTop + 3;
  if (kind === 'museum') {
    // columns with capitals and bases, tall arched windows between them
    const cols = [ox + 2, ox + Math.round(W * 0.27), ox + W - Math.round(W * 0.27) - 3, ox + W - 5];
    for (const c of cols) {
      P(BK, c - 1, wallTop + 2, 5, 1); P(p.wallLt, c - 1, wallTop + 3, 5, 1);
      P(p.wallLt, c, wallTop + 4, 3, bottom - wallTop - 6); P(p.wallDk, c + 2, wallTop + 4, 1, bottom - wallTop - 6);
      P(p.wallDk, c - 1, bottom - 2, 5, 1);
    }
    window(ox + Math.round(W * 0.27) - 10, winY + 1, { shutters: false, box: false, tall: true });
    window(ox + W - Math.round(W * 0.27) + 2, winY + 1, { shutters: false, box: false, tall: true });
    // stone steps
    P(BK, dx - 3, bottom - 1, doorW + 6, 2); P(p.baseLt, dx - 2, bottom - 1, doorW + 4, 1); P(p.base, dx - 2, bottom, doorW + 4, 1);
  } else {
    window(ox + 5, winY);
    window(ox + W - 13, winY);
  }

  // shop: striped scalloped awning across the front + produce crates
  if (kind === 'shop') {
    for (let xx = ox - 1; xx <= ox + W; xx++) {
      const red = Math.floor((xx - ox + 1) / 3) % 2 === 0;
      P(red ? '#c84a3a' : '#f6ecd8', xx, wallTop + 1, 1, (xx - ox + 1) % 3 === 1 ? 3 : 2);
    }
    P(BK, ox - 1, wallTop, W + 2, 1);
    for (const [bx, fruit] of [[dx - 8, '#e8812f'], [dx + doorW + 3, '#d8404a']]) {
      P(BK, bx - 1, bottom - 4, 7, 5); P('#a8743f', bx, bottom - 3, 5, 3); P('#7a5230', bx, bottom - 2, 5, 1);
      for (let i = 0; i < 5; i += 2) P(fruit, bx + i, bottom - 4, 1, 1);
      P('#4f9a3a', bx + 1, bottom - 5, 1, 1);
    }
  }

  // planter base with bushes (skipped where the door and steps are)
  if (kind !== 'museum') {
    P(BK, ox - 2, bottom - 1, W + 4, 3);
    for (let xx = ox - 1; xx < ox + W + 1; xx++) P(((xx + (xx > cx ? 1 : 0)) % 4 === 0) ? p.baseDk : (xx % 2 ? p.base : p.baseLt), xx, bottom, 1, 1);
    P(p.baseLt, ox - 1, bottom - 1 + 0, W + 2, 0);
    for (let xx = ox - 1; xx < ox + W + 1; xx++) {
      if (xx >= dx - 2 && xx <= dx + doorW + 1) continue;
      if (kind === 'shop' && ((xx >= dx - 9 && xx <= dx - 2) || (xx >= dx + doorW + 2 && xx <= dx + doorW + 9))) continue;
      const hh = 2 + Math.floor(r() * 2);
      P(leaf[Math.floor(r() * 2)], xx, bottom - hh, 1, hh);
      if (r() < 0.5) P(leaf[2], xx, bottom - hh, 1, 1);
      if (!broken && kind !== 'house' && r() < 0.18) P(BLOOM[Math.floor(r() * BLOOM.length)], xx, bottom - hh, 1, 1);
    }
  }

  // door: frame, panels, glass panes, knob, little awning, stone step
  P(BK, dx - 1, dy - 1, doorW + 2, doorH + 2);
  P(p.door, dx, dy, doorW, doorH + 1);
  P(p.doorLt, dx + 1, dy + 5, 2, 5); P(p.doorLt, dx + doorW - 3, dy + 5, 2, 5);
  P(lit ? '#ffe6a0' : '#55545e', dx + 1, dy + 1, doorW - 2, 3); P(p.door, cx - 1, dy + 1, 1, 3); P(p.door, dx + 1, dy + 2, doorW - 2, 1);
  if (kind === 'museum') P(BK, cx - 1, dy, 1, doorH + 1);
  P('#f2c443', dx + doorW - 2, dy + 6, 1, 1);
  if (kind !== 'museum') {
    P(BK, dx - 3, dy - 4, doorW + 6, 3); P(p.roof, dx - 2, dy - 4, doorW + 4, 1); P(p.roofLt, dx - 2, dy - 3, doorW + 4, 1);
    P(p.wallDk, dx - 1, dy - 1, doorW + 2, 1);
    P('#a89a88', dx - 1, bottom, doorW + 2, 1); P('#c8bca8', dx, bottom, doorW, 1);
  }
  if (broken) { // boarded door + cracks
    for (let i = 0; i < doorW + 2; i++) { P('#9a7a52', dx - 1 + i, dy + 2 + Math.floor(i * 0.9), 1, 2); P('#9a7a52', dx - 1 + i, dy + 9 - Math.floor(i * 0.9), 1, 2); }
    P(BK, ox + 3, wallTop + 11, 1, 2); P(BK, ox + 4, wallTop + 13, 1, 2); P(BK, ox + W - 4, wallTop + 2, 1, 3); P(BK, ox + W - 5, wallTop + 5, 1, 1);
  }

  // climbing vines on the corners (flower shop and Grandma's cottage)
  if (kind === 'flower_shop' || kind === 'house') {
    for (const vx of [ox, ox + W - 1]) for (let yy = wallTop + 2; yy < bottom - 1; yy++) {
      if (r() < 0.75) P(leaf[Math.floor(r() * 3)], vx + (r() < 0.5 ? 0 : (vx === ox ? 1 : -1)), yy, 1, 1);
      if (!broken && kind === 'flower_shop' && r() < 0.2) P(BLOOM[Math.floor(r() * 2)], vx, yy, 1, 1);
    }
  }
  // flower shop: terracotta pots either side of the door
  if (kind === 'flower_shop') for (const px of [dx - 5, dx + doorW + 2]) {
    P(BK, px - 1, bottom - 4, 5, 4); P('#c8704a', px, bottom - 3, 3, 3); P('#e08a5a', px, bottom - 3, 3, 1);
    P(leaf[1], px, bottom - 6, 3, 2); P(leaf[2], px + 1, bottom - 7, 1, 1);
    if (!broken) { P(BLOOM[0], px, bottom - 7, 1, 1); P(BLOOM[1], px + 2, bottom - 6, 1, 1); }
  }
  // bakery: a little bench with a bread basket
  if (kind === 'bakery') {
    const bx = ox + W - 11;
    P(BK, bx - 1, bottom - 4, 8, 1); P('#a8743f', bx, bottom - 4, 6, 1); P(BK, bx, bottom - 3, 1, 2); P(BK, bx + 5, bottom - 3, 1, 2);
    if (!broken) { P('#c8823a', bx + 1, bottom - 6, 3, 2); P('#e8b060', bx + 2, bottom - 6, 1, 1); }
  }

  SPRITES[key] = { cv, ox, oy, dx, dy, doorW, W };
  return SPRITES[key];
}

export function drawBuilding(ctx, o, kind, repaired, t) {
  const { x, y, w, h } = o.bounds;
  const s = buildingSprite(kind, w, h, repaired);
  const broken = !repaired && kind !== 'house' && kind !== 'shop';
  ctx.fillStyle = 'rgba(40,30,20,0.22)'; ctx.fillRect(x + 4, y + h - 1, w, 4); // ground shadow
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(s.cv, x - s.ox * 2, y - s.oy * 2, s.cv.width * 2, s.cv.height * 2);
  // sign on the gable / pediment (crisp icon on a little plaque)
  const sx = Math.round(x + w / 2 - 7), sy = kind === 'museum' ? y + 12 : y + 9;
  if (kind !== 'house') {
    ctx.fillStyle = BK; ctx.fillRect(sx, sy, 14, 11);
    ctx.fillStyle = broken ? '#9a9080' : '#ecd6a6'; ctx.fillRect(sx + 1, sy + 1, 12, 9);
    if (kind === 'bakery') {
      ctx.fillStyle = broken ? '#8a7a62' : '#c8823a'; ctx.fillRect(sx + 3, sy + 4, 8, 4); ctx.fillRect(sx + 4, sy + 3, 6, 1);
      ctx.fillStyle = broken ? '#9a8a72' : '#e8b060'; ctx.fillRect(sx + 5, sy + 4, 1, 2); ctx.fillRect(sx + 8, sy + 4, 1, 2);
    } else {
      const icon = kind === 'shop' ? 'coin' : kind === 'flower_shop' ? 'flower' : 'stone';
      if (broken) ctx.globalAlpha = 0.55;
      ctx.drawImage(ICONS[icon], sx + 3, sy + 2);
      ctx.globalAlpha = 1;
    }
  }
  // lantern beside the door with a soft animated glow
  const lx = x + (s.dx + s.doorW + 2 - s.ox) * 2, ly = y + (s.dy - s.oy) * 2 + 4;
  ctx.fillStyle = BK; ctx.fillRect(lx, ly, 5, 7);
  ctx.fillStyle = broken ? '#5a5448' : '#ffd77a'; ctx.fillRect(lx + 1, ly + 1, 3, 5);
  if (!broken) {
    ctx.fillStyle = '#fff1b8'; ctx.fillRect(lx + 1, ly + 1, 1, 2);
    const a = 0.16 + Math.sin(t * 1.5 + x) * 0.03;
    const gr = ctx.createRadialGradient(lx + 2, ly + 3, 1, lx + 2, ly + 3, 18);
    gr.addColorStop(0, `rgba(255,215,120,${a})`); gr.addColorStop(1, 'rgba(255,215,120,0)');
    ctx.fillStyle = gr; ctx.fillRect(lx - 18, ly - 15, 40, 40);
  }
}

// ---------------- the Heartwood: a weeping willow that grows back to life ----------------
// Drawn each frame at half resolution (1 art px = 2 world px) so it matches the chunky buildings.
// Art (C, 48) is the trunk base on the ground, which maps to world (o.x, 306).
const HW = { cv: null, g: null };
const HW_W = 82, HW_H = 52, HW_C = 41, HW_BASE = 48;
const HW_TONES = [
  ['#8a8070', '#6e665a', '#5a5248', '#4a443c'], // 0: bare, withered twigs
  ['#c8d48a', '#a8c070', '#86a258', '#6a8448'], // 1: pale new growth
  ['#9ccc84', '#7cb46c', '#5e9658', '#467a48'], // 2: filling out
  ['#8ccc8e', '#6aaa6c', '#508a58', '#3a6a48'], // 3: full bloom
];
const HW_MASS = [null, '#56683e', '#3e5a3a', '#2e4634'];
const HW_BARK = [['#3e3a36', '#56504a', '#6e685e'], ['#3a3020', '#4e4628', '#66603a'], ['#3a3020', '#4e4628', '#66603a'], ['#36301e', '#4e4628', '#6a663e']];
const HW_FLOWERS = ['#c88ab0', '#e6aacb', '#9a5aa8', '#aa9ad0', '#f4d0e0'];

function initHeartwood() {
  HW.cv = document.createElement('canvas'); HW.cv.width = HW_W; HW.cv.height = HW_H;
  HW.g = HW.cv.getContext('2d');
  const r = rng(42), C = HW_C;
  HW.strands = [];
  for (let x = 6; x <= HW_W - 7; x++) {
    const dx = (x - C) / 35;
    const lobe = Math.abs(x - (C - 12)) < 8 || Math.abs(x - (C + 13)) < 8 ? -2 : 0; // two soft lobes on the crown
    const top = Math.round(9 + dx * dx * 10 + lobe + (r() < 0.3 ? 1 : 0));
    let bottom = Math.round(45 - Math.max(0, 1 - Math.abs(x - C) / 9) * 13 + (r() * 4 - 2)); // gap under the crown shows the trunk
    if (Math.abs(dx) > 0.8) bottom -= Math.round((Math.abs(dx) - 0.8) * 45); // rounded silhouette at the sides
    const depth = Math.abs(x - C) < 10 ? 2 : (x % 3 === 0 ? 2 : r() < 0.45 ? 1 : 0);
    const segs = [];
    for (let y = top; y < bottom;) {
      const len = 2 + Math.floor(r() * 5);
      segs.push([y, Math.min(bottom, y + len), Math.max(0, Math.min(3, depth + (r() < 0.3 ? 1 : 0) - (y < top + 4 ? 1 : 0)))]);
      y += len;
    }
    HW.strands.push({ x, top, bottom, segs, ph: r() * 6, keep: r(), spots: [0, 1, 2].map(() => top + 2 + Math.floor(r() * Math.max(1, bottom - top - 2))) });
  }
  HW.flowers = Array.from({ length: 26 }, () => ({ x: C + Math.round((r() - 0.5) * 46), y: 45 + Math.floor(r() * 4), c: Math.floor(r() * HW_FLOWERS.length), at: r() }))
    .sort((a, b) => a.at - b.at);
  HW.twinkles = Array.from({ length: 10 }, () => ({ x: 12 + Math.floor(r() * (HW_W - 24)), y: 14 + Math.floor(r() * 26), ph: r() * 6 }));
}

export function drawHeartwood(ctx, o, stage, t, pulse, life = 1) {
  if (!HW.cv) initHeartwood();
  stage = Math.max(0, Math.min(3, stage | 0));
  const cx = o.x, base = 306, C = HW_C, g = HW.g;
  const P = (c, x, y, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

  // warm glow behind the tree when it blooms or is touched
  if (stage >= 2 || pulse > 0) {
    const a = (stage >= 3 ? 0.2 : stage === 2 ? 0.08 : 0) + pulse * 0.25;
    const gl = ctx.createRadialGradient(cx, base - 50, 10, cx, base - 50, 100);
    gl.addColorStop(0, `rgba(255,230,160,${a})`); gl.addColorStop(1, 'rgba(255,230,160,0)');
    ctx.fillStyle = gl; ctx.fillRect(cx - 110, base - 160, 220, 190);
  }
  ctx.fillStyle = 'rgba(40,30,20,0.25)'; ctx.fillRect(cx - 46, base - 2, 92, 7);

  g.clearRect(0, 0, HW_W, HW_H);
  // mound: dry earth at first, then grass
  const soil = stage === 0 ? ['#6a5a40', '#7e6c4c', '#544630'] : ['#4a5a26', '#62722e', '#38461e'];
  for (let y = 44; y <= 50; y++) {
    const half = Math.round(25 * Math.sqrt(Math.max(0, 1 - ((y - 47.5) / 3.6) ** 2)));
    for (let x = C - half; x <= C + half; x++) P(y === 44 || (x + y) % 5 === 0 ? soil[1] : (x * 7 + y) % 9 === 0 ? soil[2] : soil[0], x, y);
  }

  // dark inner mass of the crown (gives the strands depth)
  const frac = [0.42, 0.4, 0.74, 1][stage];
  const show = (s) => stage === 0 ? s.x % 3 === 0 : stage === 1 ? s.keep < 0.55 : stage === 2 ? s.keep < 0.9 : true;
  if (stage >= 1) for (const s of HW.strands) if (show(s)) P(HW_MASS[stage], s.x, s.top + 2, 1, Math.max(2, Math.round((s.bottom - s.top) * frac * 0.45)));

  // twisted trunk with a root flare, then branches reaching into the crown
  const bark = HW_BARK[stage];
  for (let y = 16; y <= 46; y++) {
    const w = y > 40 ? 4 + (y - 40) : y < 22 ? 3 : 4, xo = C + Math.round(Math.sin(y * 0.22) * 1.3) - Math.floor(w / 2);
    P(bark[0], xo, y, w, 1);
    P(bark[1], xo + 1, y, Math.max(1, w - 2), 1);
    if ((y * 3) % 7 < 3) P(bark[2], xo + 1 + ((y >> 2) % 2), y, 1, 1);
  }
  P(bark[0], C - 10, 46, 4, 1); P(bark[0], C + 7, 46, 4, 1); P(bark[1], C - 8, 45, 3, 1); P(bark[1], C + 6, 45, 3, 1);
  const branches = [[[C, 21], [C - 6, 15], [C - 15, 12]], [[C, 21], [C + 7, 14], [C + 17, 12]], [[C, 19], [C - 1, 10]],
    [[C + 1, 24], [C + 11, 19], [C + 24, 17]], [[C - 1, 25], [C - 12, 20], [C - 24, 18]]];
  for (const pts of branches) for (let k = 1; k < pts.length; k++) {
    const [x0, y0] = pts[k - 1], [x1, y1] = pts[k], n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i++) {
      const x = Math.round(x0 + (x1 - x0) * i / n), y = Math.round(y0 + (y1 - y0) * i / n);
      P(bark[0], x, y, 2, 2); P(bark[1], x, y, 1, 1);
    }
  }

  // hanging strands: sway grows with the village's life; the tips move the most
  const tones = HW_TONES[stage], amp = (stage === 0 ? 0.3 : 0.7) + 1.5 * life;
  for (const s of HW.strands) {
    if (!show(s)) continue;
    const end = s.top + Math.max(2, Math.round((s.bottom - s.top) * frac));
    const sway = (y) => Math.round(Math.sin(t * 1.1 + s.ph + s.x * 0.18) * amp * ((y - s.top) / (s.bottom - s.top + 1)) ** 1.3);
    for (const [y0, y1, tone] of s.segs) for (let y = y0; y < Math.min(y1, end); y++) {
      if (stage === 0 && (y + s.x) % 5 === 0) continue; // broken, brittle twigs
      P(tones[tone], s.x + sway(y), y);
    }
    // buds (village stirring), catkins (stage 2), blossoms (full bloom)
    for (const [i, y] of s.spots.entries()) {
      if (y >= end) continue;
      if (stage === 0 && life >= 0.2 && i === 0) P('#9ab85e', s.x + sway(y), y);
      else if (stage === 0 && i === 1 && s.keep < 0.4) P('#a08a5a', s.x + sway(y), y); // a last dry leaf
      else if (stage === 2 && i === 0 && s.keep < 0.3) P('#e0e8a0', s.x + sway(y), y);
      else if (stage === 3 && s.keep < 0.55) P(i === 2 ? '#fff0f5' : '#f4a6c0', s.x + sway(y), y);
    }
  }

  // wildflowers on the mound (sprouts at stage 1)
  const nFlowers = [0, 6, 12, 26][stage];
  HW.flowers.slice(0, nFlowers).forEach((f) => {
    P('#3e6a2e', f.x, f.y, 1, 2);
    if (stage === 1) P('#7cb46c', f.x, f.y - 1, 1, 1);
    else { P(HW_FLOWERS[f.c], f.x - 1, f.y - 1, 2, 1); P(HW_FLOWERS[(f.c + 1) % HW_FLOWERS.length], f.x, f.y - 2, 1, 1); }
  });

  // little lights twinkling in the canopy
  if (stage >= 2) for (const k of HW.twinkles.slice(0, stage === 2 ? 4 : 10)) {
    const a = Math.sin(t * 2 + k.ph);
    if (a > 0.3) { g.globalAlpha = a; P('#fff6c0', k.x, k.y); g.globalAlpha = 1; }
  }

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(HW.cv, cx - C * 2, base - HW_BASE * 2, HW_W * 2, HW_H * 2);
}

export function drawStall(ctx, o, open, t) {
  const { x, y, w } = o.bounds;
  ctx.fillStyle = 'rgba(40,30,20,0.25)'; ctx.fillRect(x + 2, y + 24, w, 3);
  ctx.fillStyle = C.outline; ctx.fillRect(x - 1, y + 9, w + 2, 17);
  ctx.fillStyle = '#b8864e'; ctx.fillRect(x, y + 10, w, 15);
  ctx.fillStyle = '#9a6a3a'; for (let i = 4; i < w; i += 8) ctx.fillRect(x + i, y + 12, 1, 12);
  ctx.fillStyle = '#d8a868'; ctx.fillRect(x, y + 10, w, 2);
  // posts + awning
  ctx.fillStyle = '#6a4428'; ctx.fillRect(x + 1, y - 10, 2, 20); ctx.fillRect(x + w - 3, y - 10, 2, 20);
  for (let i = 0; i < w + 6; i++) { ctx.fillStyle = Math.floor(i / 6) % 2 ? '#f6f6f0' : '#5a8ad0'; ctx.fillRect(x - 3 + i, y - 14, 1, 6 + ((i % 6) < 3 ? 1 : 0)); }
  if (open) for (let i = 0; i < 4; i++) ctx.drawImage(ICONS.milk, x + 8 + i * 11, y + 3);
}

export function drawCow(ctx, x, y, flip, t) {
  x = Math.round(x); y = Math.round(y);
  drawShadow(ctx, x + 8, y + 12, 16);
  ctx.fillStyle = C.outline; ctx.fillRect(x, y + 1, 16, 9);
  ctx.fillStyle = '#f6f2ea'; ctx.fillRect(x + 1, y + 2, 14, 7);
  ctx.fillStyle = '#3a3030'; ctx.fillRect(x + 3, y + 3, 4, 3); ctx.fillRect(x + 10, y + 5, 3, 3);
  const hx = flip ? x - 4 : x + 14;
  ctx.fillStyle = C.outline; ctx.fillRect(hx, y, 6, 6);
  ctx.fillStyle = '#f6f2ea'; ctx.fillRect(hx + 1, y + 1, 4, 4);
  ctx.fillStyle = '#f0a0a0'; ctx.fillRect(hx + 1, y + 3, 4, 2);
  ctx.fillStyle = C.outline;
  const step = Math.floor(t * 2) % 2;
  ctx.fillRect(x + 2, y + 10, 2, 2 + step); ctx.fillRect(x + 12, y + 10, 2, 3 - step);
}

export function drawLamp(ctx, x, y, t, lit = true) {
  ctx.fillStyle = C.outline; ctx.fillRect(x, y - 16, 2, 16); ctx.fillRect(x - 2, y - 20, 6, 5);
  ctx.fillStyle = lit ? '#ffd77a' : '#5a5448'; ctx.fillRect(x - 1, y - 19, 4, 3);
  if (!lit) return;
  const a = 0.13 + Math.sin(t * 1.2 + x) * 0.02;
  const g = ctx.createRadialGradient(x + 1, y - 18, 1, x + 1, y - 18, 20);
  g.addColorStop(0, `rgba(255,215,120,${a})`); g.addColorStop(1, 'rgba(255,215,120,0)');
  ctx.fillStyle = g; ctx.fillRect(x - 20, y - 40, 42, 42);
}

export function drawBubble(ctx, x, y, text, color = '#2b1d14', bg = '#fff6e0') {
  const w = textWidth(text) + 4;
  const bx = Math.round(x - w / 2), by = Math.round(y);
  ctx.fillStyle = C.outline; ctx.fillRect(bx - 1, by - 1, w + 2, 9);
  ctx.fillStyle = bg; ctx.fillRect(bx, by, w, 7);
  drawText(ctx, text, bx + 2, by + 1, color);
}

export function fmtTime(sec) {
  sec = Math.max(0, Math.ceil(sec));
  return sec >= 60 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : `${sec}s`;
}

// ---------------- village life decorations (client-side only, no gameplay) ----------------
// stage: 0 bare/withered .. 4 in full bloom
const BLOOMS = ['#f4a6c0', '#7ab8f0', '#fff0f5', '#f7d35a', '#c89af0'];
export function drawBush(ctx, x, y, stage, t, life, seed) {
  const sway = Math.round(Math.sin(t * 1.6 + seed) * life);
  drawShadow(ctx, x, y, 14);
  if (stage === 0) { // dry twigs
    ctx.fillStyle = '#6a5440';
    ctx.fillRect(x, y - 9, 1, 9); ctx.fillRect(x - 3, y - 7, 1, 6); ctx.fillRect(x + 3, y - 8, 1, 7);
    ctx.fillRect(x - 2, y - 7, 2, 1); ctx.fillRect(x + 1, y - 6, 2, 1); ctx.fillRect(x - 4, y - 9, 1, 2); ctx.fillRect(x + 4, y - 10, 1, 2);
    ctx.fillStyle = '#9a8460'; ctx.fillRect(x - 5, y - 2, 2, 1); ctx.fillRect(x + 3, y - 1, 2, 1);
    return;
  }
  const r = stage === 1 ? 4 : 6;
  blob(ctx, x + sway, y - r, r + 1, '#2f5a26');
  blob(ctx, x + sway, y - r - 1, r, stage === 1 ? '#6a8a44' : '#4f8a3c');
  blob(ctx, x + sway - 2, y - r - 3, Math.max(1, r - 3), stage === 1 ? '#86a456' : '#6fae4f');
  if (stage === 1) { ctx.fillStyle = '#6a5440'; ctx.fillRect(x + 3 + sway, y - 10, 1, 3); }
  if (stage >= 3) {
    const n = stage === 3 ? 3 : 6;
    for (let i = 0; i < n; i++) {
      const a = seed * 1.7 + i * 2.1;
      ctx.fillStyle = stage === 3 ? '#d8404a' : BLOOMS[(i + seed) % BLOOMS.length];
      ctx.fillRect(Math.round(x + sway + Math.cos(a) * (r - 1)), Math.round(y - r - 1 + Math.sin(a) * (r - 2)), 2, 2);
    }
  }
}

export function drawFlowerBed(ctx, x, y, stage, t, life, seed) {
  ctx.fillStyle = C.outline; ctx.fillRect(x - 13, y - 7, 26, 9);
  ctx.fillStyle = '#9a7a56'; ctx.fillRect(x - 12, y - 6, 24, 7);
  ctx.fillStyle = stage === 0 ? '#8a7258' : '#6e4628'; ctx.fillRect(x - 11, y - 5, 22, 5);
  if (stage === 0) { ctx.fillStyle = '#7a6a50'; for (let i = 0; i < 5; i++) ctx.fillRect(x - 9 + i * 4, y - 4, 1, 1); return; }
  for (let i = 0; i < 6; i++) {
    const fx = x - 9 + i * 4 - (i % 2), fy = y - 3 + (i % 2) - Math.round(Math.sin(t * 2.2 + i + seed) * 0.7 * life);
    const h = stage === 1 ? 2 : 4;
    ctx.fillStyle = '#4f8a3a'; ctx.fillRect(fx, fy - h, 1, h);
    if (stage >= 2) ctx.fillRect(fx - 1, fy - 2, 1, 1);
    if (stage >= 3 && (stage === 4 || i % 2 === 0)) {
      ctx.fillStyle = BLOOMS[(i + seed) % BLOOMS.length];
      ctx.fillRect(fx - 1, fy - h - 1, 3, 1); ctx.fillRect(fx, fy - h - 2, 1, 3);
      ctx.fillStyle = '#f7d35a'; ctx.fillRect(fx, fy - h - 1, 1, 1);
    }
  }
}

export function drawTallGrass(ctx, x, y, t, life, seed) {
  const lean = Math.round(Math.sin(t * 1.8 + seed * 0.7 + x * 0.05) * 1.2 * life);
  ctx.fillStyle = '#4f7f30';
  ctx.fillRect(x - 2, y - 3, 1, 3); ctx.fillRect(x + 2, y - 3, 1, 3); ctx.fillRect(x, y - 4, 1, 4);
  ctx.fillStyle = '#6fa046';
  ctx.fillRect(x - 2 + lean, y - 5, 1, 2); ctx.fillRect(x + 2 + lean, y - 5, 1, 2); ctx.fillRect(x + lean, y - 7, 1, 3);
  ctx.fillStyle = '#9ccc66'; ctx.fillRect(x + lean, y - 7, 1, 1);
}

export function drawButterfly(ctx, b, t) {
  const flap = Math.floor(t * 10 + b.ph) % 2;
  const x = Math.round(b.x), y = Math.round(b.y);
  ctx.fillStyle = 'rgba(40,30,20,0.18)'; ctx.fillRect(x - 1, y + 10, 3, 1);
  ctx.fillStyle = '#2b1d14'; ctx.fillRect(x, y, 1, 3);
  ctx.fillStyle = b.color;
  if (flap) { ctx.fillRect(x - 2, y, 2, 2); ctx.fillRect(x + 1, y, 2, 2); ctx.fillRect(x - 1, y + 2, 1, 1); ctx.fillRect(x + 1, y + 2, 1, 1); }
  else { ctx.fillRect(x - 1, y - 1, 1, 3); ctx.fillRect(x + 1, y - 1, 1, 3); }
}

export function drawBird(ctx, b, t) {
  const x = Math.round(b.x), y = Math.round(b.y), up = Math.floor(t * 6 + b.ph) % 2;
  ctx.fillStyle = 'rgba(40,30,20,0.16)'; ctx.fillRect(x - 2, y + 26, 5, 1);
  ctx.fillStyle = b.color;
  ctx.fillRect(x, y, 2, 2);
  if (up) { ctx.fillRect(x - 3, y - 2, 3, 1); ctx.fillRect(x + 2, y - 2, 3, 1); ctx.fillRect(x - 1, y - 1, 1, 1); ctx.fillRect(x + 2, y - 1, 1, 1); }
  else { ctx.fillRect(x - 3, y + 1, 3, 1); ctx.fillRect(x + 2, y + 1, 3, 1); }
}
