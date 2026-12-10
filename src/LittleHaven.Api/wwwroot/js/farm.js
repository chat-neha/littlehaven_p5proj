// The farm field and its crops, in a detailed outlined pixel style (tilled furrows, shaded leaves, readable growth stages).
// The field recovers as it is worked: a "farm life" value (0 abandoned .. 1 thriving) clears weeds and cracks,
// mends the fence and brings in a watering can, a scarecrow, sunflowers and butterflies. main.js also uses it
// to give the farm its own colour grade, so the farm brightens ahead of the rest of the village.

export const FIELD = { x: 248, y: 152, w: 144, h: 64 };
export const FARM_BOX = { x: 236, y: 126, w: 168, h: 98 }; // everything the farm draws (fence, sunflowers, tall crops)

const OUT = '#1e2e16';
const P = (c, col, x, y, w = 1, h = 1) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); };
function rng(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// How restored the farm should look, from the authoritative state. Sowing nudges it; the first watering is
// the big step; every watered plot and every harvest (up to six) adds more.
export function farmTarget(s) {
  if (!s) return 0;
  if (s.mode !== 'story') return 1;
  const sown = s.plots.filter(p => p.cropType).length;
  const watered = s.plots.filter(p => p.cropType && p.wateredAt).length;
  const harvests = s.stats?.cropsHarvested ?? 0;
  const start = watered || harvests ? 0.3 : sown ? 0.12 : 0;
  return Math.min(1, start + 0.07 * watered + 0.08 * Math.min(harvests, 6));
}

// ---------------- field ----------------
let fieldBase = null;
function baseCanvas() {
  if (fieldBase) return fieldBase;
  const c = document.createElement('canvas'); c.width = FIELD.w; c.height = FIELD.h;
  const x = c.getContext('2d'), r = rng(4242);
  const ROW = ['#a87a4c', '#966a42', '#865a36', '#7e5432', '#6a4428', '#58381e']; // ridge (lit) .. furrow (shadow)
  for (let y = 0; y < FIELD.h; y++) P(x, ROW[y % 6], 0, y, FIELD.w, 1);
  for (let i = 0; i < 520; i++) { // clods and specks
    const px = Math.floor(r() * FIELD.w), py = Math.floor(r() * FIELD.h), row = py % 6;
    if (row <= 1) P(x, r() < 0.5 ? '#ba8c5c' : '#9c6e44', px, py, 1 + Math.floor(r() * 2), 1);
    else if (row >= 4) P(x, '#4a2e18', px, py, 1, 1);
    else if (r() < 0.3) P(x, '#946640', px, py, 1, 1);
  }
  P(x, '#5a3820', 0, 0, FIELD.w, 1); P(x, '#5a3820', 0, FIELD.h - 1, FIELD.w, 1);
  P(x, '#5a3820', 0, 0, 1, FIELD.h); P(x, '#5a3820', FIELD.w - 1, 0, 1, FIELD.h);
  for (let xx = 0; xx < FIELD.w; xx += 2 + Math.floor(r() * 3)) { // grass nibbling at the edges
    P(x, '#6e9e43', xx, 0, 1, 1 + Math.floor(r() * 2)); P(x, '#6e9e43', xx, FIELD.h - 1 - Math.floor(r() * 2), 1, 2);
  }
  for (let yy = 0; yy < FIELD.h; yy += 2 + Math.floor(r() * 3)) { P(x, '#6e9e43', 0, yy, 1 + Math.floor(r() * 2), 1); P(x, '#6e9e43', FIELD.w - 1 - Math.floor(r() * 2), yy, 2, 1); }
  return (fieldBase = c);
}

// Clutter of the abandoned farm. Each piece vanishes at its own threshold, so it clears gradually as farm life rises.
let litter = null;
function litterList(plots) {
  if (litter) return litter;
  const r = rng(977), out = [];
  const onPlot = (x, y) => plots.some(o => x > o.x - 11 && x < o.x + 11 && y > o.y - 17 && y < o.y + 5);
  for (let i = 0; i < 260 && out.length < 46; i++) {
    const x = FIELD.x + 3 + r() * (FIELD.w - 6), y = FIELD.y + 4 + r() * (FIELD.h - 6);
    if (onPlot(x, y) || (x > 378 && y > 170)) continue; // keep the scarecrow's corner clear
    const roll = r();
    out.push({ x: Math.round(x), y: Math.round(y), kind: roll < 0.62 ? 'weed' : roll < 0.8 ? 'crack' : roll < 0.92 ? 'stone' : 'twig', th: 0.12 + r() * 0.55, v: Math.floor(r() * 4) });
  }
  return (litter = out);
}
function drawLitter(c, it, t) {
  const { x, y, v } = it;
  if (it.kind === 'weed') {
    const sway = Math.sin(t * 1.4 + x) > 0.75 ? 1 : 0;
    for (const [dx, h] of [[-2, 2 + v % 2], [0, 3 + v % 3], [2, 2 + (v + 1) % 2]]) {
      P(c, '#4a5a22', x + dx, y - h + 1, 1, h); P(c, '#6e7e34', x + dx + (h > 3 ? sway : 0), y - h, 1, 1);
    }
    if (v === 0) { P(c, '#e8d050', x - 1, y - 5, 3, 1); P(c, '#e8d050', x, y - 6, 1, 3); } // dandelion
    if (v === 3) { P(c, '#f0ece0', x + 1, y - 4, 2, 2); }
  } else if (it.kind === 'crack') {
    let cx = x, cy = y;
    for (let k = 0; k < 6; k++) { P(c, '#4e321c', cx, cy); cx += 1; if ((k + v) % 2) cy += k % 3 === 0 ? 1 : -1; }
  } else if (it.kind === 'stone') {
    P(c, '#4e4a46', x - 2, y, 5, 2); P(c, '#8e8a84', x - 2, y - 1, 4, 2); P(c, '#b4b0a8', x - 1, y - 1, 2, 1);
  } else {
    for (let k = 0; k < 6; k++) P(c, '#6a4a2c', x - 3 + k, y - Math.floor(k / 3), 1, 1);
    P(c, '#6a4a2c', x, y - 2, 1, 1);
  }
}

function drawFence(c, f, t) {
  const r = rng(31), mended = f >= 0.35;
  const post = mended ? '#7a5030' : '#6a4a32', rail = mended ? '#a0703e' : '#8a6a4a', lit = mended ? '#c89a5e' : '#9a7c5a';
  for (const [yTop, gate] of [[FIELD.y - 6, null], [FIELD.y + FIELD.h - 4, [312, 328]]]) {
    const posts = [];
    for (let x = FIELD.x - 2; x <= FIELD.x + FIELD.w + 2; x += 12) posts.push(x);
    for (let k = 0; k + 1 < posts.length; k++) {
      const a = posts[k], b = posts[k + 1], broken = !mended && r() < 0.45;
      if (gate && a >= gate[0] - 12 && b <= gate[1] + 12 && a < gate[1] && b > gate[0]) continue; // gate gap
      for (const ry of [2, 5]) {
        if (broken && ry === (k % 2 ? 2 : 5)) { P(c, rail, a + 2, yTop + ry + 1, 4, 1); continue; } // fallen rail stub
        P(c, rail, a + 2, yTop + ry, b - a - 2, 1);
        if (mended) P(c, lit, a + 2, yTop + ry - 1, b - a - 2, 1);
      }
    }
    posts.forEach((x, k) => {
      if (gate && x > gate[0] - 4 && x < gate[1] + 4) return;
      const lean = !mended && k % 4 === 1 ? 1 : 0;
      P(c, '#3e2a18', x + 1, yTop + 1, 2, 7);
      P(c, post, x + lean, yTop, 2, 3); P(c, post, x, yTop + 3, 2, 4);
      if (mended) P(c, lit, x, yTop, 2, 1);
    });
  }
}

function drawCan(c, x, y) {
  P(c, OUT, x - 1, y - 7, 10, 8);
  P(c, '#6a8aa8', x, y - 6, 8, 6); P(c, '#8eb0cc', x, y - 6, 8, 1); P(c, '#4e6a86', x, y - 1, 8, 1); P(c, '#b8d4e8', x + 1, y - 5, 1, 2);
  P(c, OUT, x + 2, y - 9, 4, 1); P(c, '#4e6a86', x + 2, y - 8, 4, 1); // handle
  for (let k = 0; k < 4; k++) P(c, '#6a8aa8', x + 8 + k, y - 4 - k, 1, 1); // spout
  P(c, '#8eb0cc', x + 11, y - 8, 2, 1);
}

function drawScarecrow(c, x, y, t) {
  const sway = Math.round(Math.sin(t * 0.9) * 0.6);
  P(c, 'rgba(40,24,12,0.25)', x - 5, y, 11, 2);
  P(c, '#5a3c22', x, y - 20, 2, 20);                 // pole
  P(c, '#5a3c22', x - 7 + sway, y - 15, 16, 2);      // crossbar
  P(c, OUT, x - 5 + sway, y - 17, 12, 9);            // shirt
  P(c, '#c85a3a', x - 4 + sway, y - 16, 10, 7); P(c, '#e07a52', x - 4 + sway, y - 16, 10, 1); P(c, '#9a3e26', x - 4 + sway, y - 10, 10, 1);
  P(c, '#7a9ac8', x - 2 + sway, y - 14, 3, 3);       // patch
  for (const hx of [x - 8, x + 9]) { P(c, '#e8c060', hx + sway, y - 15, 1, 3); P(c, '#c89a3a', hx + sway, y - 13, 1, 1); } // straw hands
  P(c, OUT, x - 3 + sway, y - 25, 8, 8); P(c, '#e8d0a0', x - 2 + sway, y - 24, 6, 6); // sack head
  P(c, '#3a2a1a', x - 1 + sway, y - 22, 1, 1); P(c, '#3a2a1a', x + 2 + sway, y - 22, 1, 1); P(c, '#a8805a', x - 1 + sway, y - 20, 4, 1);
  P(c, OUT, x - 6 + sway, y - 26, 14, 2); P(c, '#d8b060', x - 5 + sway, y - 26, 12, 1); // hat brim
  P(c, OUT, x - 3 + sway, y - 30, 8, 4); P(c, '#d8b060', x - 2 + sway, y - 29, 6, 3); P(c, '#a8462e', x - 2 + sway, y - 27, 6, 1);
}

function drawSunflower(c, x, y, t, i) {
  const sway = Math.sin(t * 1.2 + i * 1.7) > 0.6 ? 1 : 0;
  P(c, '#2e6a2a', x, y - 12, 1, 12);
  P(c, '#4e9a3c', x - 3, y - 6, 3, 2); P(c, '#4e9a3c', x + 1, y - 8, 3, 2); P(c, '#74c050', x - 3, y - 6, 1, 1); P(c, '#74c050', x + 3, y - 8, 1, 1);
  const hx = x + sway, hy = y - 15;
  P(c, OUT, hx - 3, hy - 3, 7, 7);
  P(c, '#f7c32a', hx - 2, hy - 3, 5, 7); P(c, '#f7c32a', hx - 3, hy - 2, 7, 5);
  P(c, '#ffe27a', hx - 2, hy - 3, 2, 1); P(c, '#d8961a', hx + 2, hy + 2, 2, 1);
  P(c, '#6a3a1c', hx - 1, hy - 1, 3, 3); P(c, '#8a5a2c', hx - 1, hy - 1, 1, 1);
}

export function drawFarmField(c, f, t, plotObjs) {
  c.drawImage(baseCanvas(), FIELD.x, FIELD.y);
  for (const it of litterList(plotObjs)) if (f < it.th) drawLitter(c, it, t);
  drawFence(c, f, t);
  const SUN = [[256, 0.7], [380, 0.76], [280, 0.82], [356, 0.87], [304, 0.92], [336, 0.96]];
  SUN.forEach(([sx, th], i) => { if (f >= th) drawSunflower(c, sx, FIELD.y - 4, t, i); });
  if (f >= 0.3) drawCan(c, 252, 186);
  if (f >= 0.5) drawScarecrow(c, 385, 204, t);
  if (f >= 0.85) for (let i = 0; i < 2; i++) { // butterflies over the beds
    const bx = 320 + Math.sin(t * 0.5 + i * 3) * 50 + Math.sin(t * 1.7 + i) * 6, by = 176 + Math.sin(t * 0.8 + i * 2) * 14;
    const open = Math.floor(t * 8 + i) % 2 === 0, col = i ? '#f7f0d8' : '#f0a040';
    P(c, '#3a2a1a', bx, by, 1, 2);
    if (open) { P(c, col, bx - 2, by - 1, 2, 2); P(c, col, bx + 1, by - 1, 2, 2); } else { P(c, col, bx - 1, by - 2, 1, 2); P(c, col, bx + 1, by - 2, 1, 2); }
  }
}

// ---------------- plots and crops ----------------
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function pix() {
  const m = new Map();
  return { m, set(x, y, col) { m.set(`${Math.round(x)},${Math.round(y)}`, col); } };
}
// Draw a pixel map with a 1px dark outline around its silhouette (the outlined look of the reference style).
function blit(c, px) {
  for (const k of px.m.keys()) {
    const [x, y] = k.split(',').map(Number);
    for (const [dx, dy] of N4) if (!px.m.has(`${x + dx},${y + dy}`)) P(c, OUT, x + dx, y + dy);
  }
  for (const [k, col] of px.m) { const [x, y] = k.split(',').map(Number); P(c, col, x, y); }
}
const LEAF = { dark: '#2a6a2c', mid: '#46943a', light: '#74c050', hi: '#a6e07a' };
function leaf(px, x, y, r) {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dy * dy > r * r + 0.5) continue;
    const s = dx + dy;
    px.set(x + dx, y + dy, s <= -r ? LEAF.light : s >= r ? LEAF.dark : LEAF.mid);
  }
  px.set(x - Math.ceil(r / 2), y - Math.ceil(r / 2), LEAF.hi);
}

function carrot(px, cx, by, stage, t) {
  const sway = Math.sin(t * 1.6 + cx * 0.7) > 0.55 ? 1 : 0;
  if (stage === 3) { // orange shoulders showing above the soil
    for (const [dx, col] of [[-2, '#b85a1e'], [-1, '#e8812f'], [0, '#f7a85a'], [1, '#e8812f'], [2, '#b85a1e']]) { px.set(cx + dx, by - 1, col); px.set(cx + dx, by, col); }
    px.set(cx - 1, by - 2, '#f7a85a'); px.set(cx, by - 2, '#ffc890'); px.set(cx + 1, by - 2, '#e8812f');
  }
  const fronds = stage === 0 ? [-0.4, 0.4] : stage === 1 ? [-0.8, -0.25, 0.3, 0.85] : [-1.1, -0.6, -0.2, 0.2, 0.6, 1.1];
  const L = [4, 8, 11, 13][stage];
  fronds.forEach((a, i) => {
    const len = Math.round(L - Math.abs(a) * 2.6);
    for (let s = 1; s <= len; s++) {
      const u = s / len, x = cx + Math.sin(a) * s + (u > 0.6 ? sway : 0), y = by - 2 - Math.cos(a) * s;
      px.set(x, y, u < 0.45 ? '#2f6e2c' : '#3e8a34');
      if (stage >= 1 && s > 1 && (stage >= 2 || s % 2 === 0)) { // feathery leaflets
        px.set(x - 1, y, u > 0.5 ? LEAF.light : LEAF.mid); px.set(x + 1, y, u > 0.5 ? LEAF.mid : LEAF.dark);
        if (u > 0.7) px.set(x, y - 1, LEAF.hi);
      }
    }
  });
}

function berry(px, x, y) {
  px.set(x, y - 1, '#3e8a32');
  px.set(x - 1, y, '#d82e3a'); px.set(x, y, '#ff7a7a'); px.set(x + 1, y, '#d82e3a');
  px.set(x - 1, y + 1, '#b0202e'); px.set(x, y + 1, '#d82e3a'); px.set(x + 1, y + 1, '#f7d35a');
  px.set(x, y + 2, '#8e1a26');
}
function strawberry(px, cx, by, stage, t) {
  if (stage === 0) {
    px.set(cx, by - 1, LEAF.dark); px.set(cx, by - 2, LEAF.mid);
    leaf(px, cx - 2, by - 3, 1); leaf(px, cx + 2, by - 3, 1);
    return;
  }
  const bob = Math.sin(t * 1.3 + cx) > 0.8 ? 1 : 0;
  const leaves = stage === 1 ? [[-3, -3, 2], [3, -3, 2], [0, -6, 2]]
    : [[-5, -3, 3], [5, -3, 3], [-3, -8, 3], [3, -8, 3], [0, -4, 3], [0, -11 + bob, 2]];
  for (const [dx, dy, r] of leaves) leaf(px, cx + dx, by + dy, r);
  if (stage === 2) for (const [dx, dy] of [[-5, -8], [4, -11], [6, -4], [-1, -5]]) { // white blossoms
    for (const [ox, oy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) px.set(cx + dx + ox, by + dy + oy, '#f6f2e4');
    px.set(cx + dx, by + dy, '#f7c32a');
  }
  if (stage === 3) for (const [dx, dy] of [[-6, -1], [5, -1], [0, -1], [-3, -6], [4, -7], [-6, -9], [1, -10]]) berry(px, cx + dx, by + dy);
}

// One 16x16 bed: tilled soil (dry, seeded or wet) and the plant growing in it.
export function drawCropPlot(c, o, plot, progress, t) {
  const x = o.x - 8, y = o.y - 14, st = plot.status;
  const wet = st === 'growing', seeded = st === 'planted';
  const S = wet ? ['#6a4428', '#52341e', '#3c2414'] : seeded ? ['#a8784a', '#8e6038', '#6e4628'] : ['#966640', '#7a5032', '#5a3820'];
  P(c, '#3e2614', x, y + 1, 16, 16); // shadow under the raised bed
  P(c, S[1], x, y, 16, 16);
  for (let r = 0; r < 16; r += 5) { P(c, S[0], x + 1, y + r + 1, 14, 1); P(c, S[2], x + 1, y + r + 3, 14, 1); }
  P(c, S[0], x, y, 16, 1); P(c, S[2], x, y + 15, 16, 1);
  if (wet) { // the water sheen fades as the crop grows
    c.globalAlpha = 0.7 * (1 - progress);
    P(c, '#8a7064', x + 3, y + 2, 3, 1); P(c, '#8a7064', x + 9, y + 7, 4, 1); P(c, '#8a7064', x + 5, y + 12, 3, 1); P(c, '#b8a8a0', x + 10, y + 7, 1, 1);
    c.globalAlpha = 1;
  }
  if (st === 'empty') return;
  const cx = x + 8, by = y + 13;
  if (seeded) { // seed holes with seeds peeking out
    for (const [dx, dy] of [[-4, -6], [3, -6], [-1, -1], [4, -1], [-4, 3]]) { P(c, '#5a3820', cx + dx, by + dy - 4, 2, 1); P(c, '#e8cc90', cx + dx, by + dy - 5, 1, 1); }
    return;
  }
  const stage = st === 'mature' ? 3 : progress < 0.33 ? 0 : progress < 0.75 ? 1 : 2;
  const px = pix();
  if (plot.cropType === 'carrot') carrot(px, cx, by, stage, t);
  else strawberry(px, cx, by, stage, t);
  blit(c, px);
  if (st === 'mature' && Math.floor(t * 1.5 + o.x) % 5 === 0) { // ready-to-pick twinkle
    const tx = cx + ((o.x * 7) % 9) - 4, ty = by - 12;
    P(c, '#fff6c0', tx, ty - 1, 1, 3); P(c, '#fff6c0', tx - 1, ty, 3, 1);
  }
}
