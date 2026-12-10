// Detailed pixel-art backdrops for the intro: the city at night, the sunset train and run-down Willowmere.
// Each scene is painted on a 320x240 canvas and scaled 2x, so every art pixel is a chunky 2x2 block.
// Static layers are painted once into cached canvases (seeded, so they look identical every run);
// per frame only the parallax offsets and a few small animated details are drawn.
import { blob } from './render.js';

const LW = 320, LH = 240;
let lo = null, lx = null;
function begin() {
  if (!lo) { lo = document.createElement('canvas'); lo.width = LW; lo.height = LH; lx = lo.getContext('2d'); }
  lx.globalAlpha = 1;
  return lx;
}
function present(ctx) {
  const smooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(lo, 0, 0, LW * 2, LH * 2);
  ctx.imageSmoothingEnabled = smooth;
}

const P = (x, c, X, Y, w = 1, h = 1) => { x.fillStyle = c; x.fillRect(Math.round(X), Math.round(Y), w, h); };
const wrap = (v, w) => ((v % w) + w) % w;
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const seedOf = (k) => { let h = 2166136261; for (const ch of k) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };

const cache = new Map();
function paint(key, w, h, fn) {
  let c = cache.get(key);
  if (!c) {
    c = document.createElement('canvas'); c.width = w; c.height = h;
    c.meta = fn(c.getContext('2d'), rng(seedOf(key)), w, h) || {};
    cache.set(key, c);
  }
  return c;
}
// Draw a horizontally tiling layer scrolled left by `off`.
function scroll(x, c, off, y = 0) {
  const w = c.width, o = Math.floor(wrap(off, w));
  x.drawImage(c, -o, y);
  if (w - o < LW) x.drawImage(c, w - o, y);
}

// Banded sky with a checker dither where bands meet, so the steps read as a soft pixel gradient.
function bands(x, colors, top, bottom, w) {
  const n = colors.length, bh = (bottom - top) / n;
  for (let i = 0; i < n; i++) {
    const y0 = Math.round(top + i * bh), y1 = Math.round(top + (i + 1) * bh);
    P(x, colors[i], 0, y0, w, y1 - y0);
  }
  for (let i = 1; i < n; i++) {
    const y = Math.round(top + i * bh);
    x.fillStyle = colors[i];
    for (let xx = 0; xx < w; xx += 2) x.fillRect(xx + (y & 1), y - 1, 1, 1);
    for (let xx = 0; xx < w; xx += 4) x.fillRect(xx + 1, y - 2, 1, 1);
    x.fillStyle = colors[i - 1];
    for (let xx = 0; xx < w; xx += 4) x.fillRect(xx + 3, y, 1, 1);
  }
}

// Seamless ridge line: waves are [amplitude, cycles across the layer, phase, sharp peaks?].
function ridge(x, color, w, h, base, waves, rim) {
  for (let xx = 0; xx < w; xx++) {
    let y = base;
    for (const [a, k, p, sharp] of waves) {
      const s = Math.sin((xx / w) * Math.PI * 2 * k + p);
      y -= a * (sharp ? 1 - Math.abs(s) : s * 0.5 + 0.5);
    }
    y = Math.round(y);
    P(x, color, xx, y, 1, h - y);
    if (rim) P(x, rim, xx, y, 1, 1);
  }
}

// Tiny 3x5 pixel font, just the letters the village sign needs.
const GLYPHS = {
  W: ['101', '101', '101', '111', '101'], I: ['111', '010', '010', '010', '111'], L: ['100', '100', '100', '100', '111'],
  O: ['111', '101', '101', '101', '111'], M: ['101', '111', '111', '101', '101'], E: ['111', '100', '110', '100', '111'],
  R: ['110', '101', '110', '101', '101'],
};
function pixelText(x, text, X, Y, color, tilt = 0) {
  [...text].forEach((ch, i) => {
    const g = GLYPHS[ch]; if (!g) return;
    const gx = X + i * 4, gy = Y + Math.floor(i * 4 * tilt);
    g.forEach((row, ry) => [...row].forEach((bit, rx) => { if (bit === '1') P(x, color, gx + rx, gy + ry); }));
  });
}

function sprite(x, img, X, Y, s) { x.imageSmoothingEnabled = false; x.drawImage(img, Math.round(X), Math.round(Y), img.width * s, img.height * s); }

// =====================================================================================
// City at night: rain over a layered skyline, seen past the lit window where she works late.
// =====================================================================================
const CITY_SKY = ['#0b0a1c', '#0f0d25', '#14112d', '#1a1536', '#211940', '#2a1e49', '#362451', '#452a57', '#552f5b'];

function citySky() {
  return paint('city-sky', LW, 200, (x, r) => {
    bands(x, CITY_SKY, 0, 200, LW);
    for (let i = 0; i < 70; i++) P(x, r() < 0.2 ? '#b8b4e0' : '#4e4a7e', r() * LW, r() * 100);
    const mx = 262, my = 34;
    for (let dy = -17; dy <= 17; dy++) for (let dx = -17; dx <= 17; dx++) {
      const d = Math.hypot(dx, dy);
      if (d > 9 && d < 17 && ((dx + dy) & 1) === 0 && r() < (17 - d) / 9) P(x, '#2e2a5a', mx + dx, my + dy);
    }
    blob(x, mx, my, 8, '#e2dcbc'); blob(x, mx - 1, my - 1, 7, '#f2edd6');
    P(x, '#d4cdae', mx - 4, my + 1, 2, 2); P(x, '#d4cdae', mx + 2, my + 3, 3, 2); P(x, '#dcd6b8', mx, my - 4, 2, 1);
  });
}

// One tiling skyline layer. Buildings are rolled first, then drawn twice (at x and x - width) so the seam never shows.
function cityLayer(kind) {
  const O = {
    far:  { body: '#241f47', edge: null, dark: '#2c2652', warm: ['#4c4272', '#5e5078'], lit: 0.18, gx: 3, gy: 4, ww: 1, wh: 1, h: [40, 96], w: [12, 26] },
    mid:  { body: '#17132e', edge: '#221c41', dark: '#1d1838', warm: ['#f0c860', '#e8a850', '#f4dc90', '#9cc4e0'], lit: 0.22, gx: 4, gy: 5, ww: 2, wh: 2, h: [55, 124], w: [18, 34] },
    near: { body: '#0d0a1c', edge: '#161230', dark: '#120f26', warm: ['#e8a850', '#f0c860'], lit: 0.08, gx: 6, gy: 6, ww: 3, wh: 2, h: [16, 40], w: [34, 62] },
  }[kind];
  return paint('city-' + kind, 640, 200, (x, r, w) => {
    const list = [], meta = { lights: [], neon: [] };
    for (let bx = 0; bx < w;) {
      const b = {
        x: bx, w: O.w[0] + Math.floor(r() * (O.w[1] - O.w[0])), h: O.h[0] + Math.floor(r() * (O.h[1] - O.h[0])), seed: Math.floor(r() * 1e9),
        step: r() < 0.3, spire: kind !== 'near' && r() < 0.28 ? 6 + Math.floor(r() * 12) : 0,
        tank: kind === 'mid' && r() < 0.22, neon: kind === 'mid' && r() < 0.3, unit: kind === 'near',
      };
      list.push(b); bx += b.w + (kind === 'far' ? 0 : Math.floor(r() * 4));
    }
    for (const b of list) {
      const top = 200 - b.h, cx = b.x + Math.floor(b.w / 2);
      if (b.spire) meta.lights.push({ x: wrap(cx, w), y: top - (b.step ? 4 : 0) - b.spire - 1, ph: (b.seed % 100) / 16 });
      if (b.neon) meta.neon.push({ x: wrap(b.x + 3, w), y: top + 6 + (b.seed % 12), w: Math.min(b.w - 6, 10 + (b.seed % 6)), c: ['#ff5fa8', '#5fe0ff', '#ffb050'][b.seed % 3], ph: (b.seed % 50) / 7 });
      for (const ox of [b.x, b.x - w]) tower(x, b, ox, top, O);
    }
    return meta;
  });
}
function tower(x, b, ox, top, O) {
  const r = rng(b.seed);
  P(x, O.body, ox, top, b.w, 200 - top);
  if (O.edge) P(x, O.edge, ox, top, 1, 200 - top);
  let roof = top;
  if (b.step) { P(x, O.body, ox + 3, top - 4, b.w - 6, 4); if (O.edge) P(x, O.edge, ox + 3, top - 4, 1, 4); roof = top - 4; }
  if (b.spire) P(x, O.body, ox + Math.floor(b.w / 2), roof - b.spire, 1, b.spire);
  if (b.tank) { // rooftop water tower
    const tx = ox + 3; P(x, O.body, tx, roof - 9, 8, 6); P(x, O.edge, tx, roof - 9, 8, 1); P(x, O.body, tx + 1, roof - 3, 1, 3); P(x, O.body, tx + 6, roof - 3, 1, 3);
    P(x, O.body, tx + 2, roof - 11, 4, 2);
  }
  if (b.unit) { // rooftop clutter: vents, AC boxes, a stair hut
    P(x, '#151129', ox + 4, top - 4, 6, 4); P(x, '#1d1836', ox + 4, top - 4, 6, 1);
    P(x, '#151129', ox + b.w - 12, top - 7, 8, 7); P(x, '#e8a850', ox + b.w - 10, top - 5, 2, 3);
    P(x, '#151129', ox + Math.floor(b.w / 2), top - 3, 1, 3); P(x, '#151129', ox + Math.floor(b.w / 2) - 1, top - 4, 3, 1);
  }
  for (let wy = top + 3; wy < 196; wy += O.gy) for (let wx = ox + 2; wx <= ox + b.w - 2 - O.ww; wx += O.gx) {
    const lit = r() < O.lit;
    P(x, lit ? O.warm[Math.floor(r() * O.warm.length)] : O.dark, wx, wy, O.ww, O.wh);
  }
}

function cityApartment(chars) {
  return paint('city-apartment', 124, LH, (x, r) => {
    // brick wall
    P(x, '#3b2b3e', 0, 0, 120, LH);
    for (let row = 0; row < LH / 4; row++) {
      P(x, '#2f2132', 0, row * 4 + 3, 120, 1);
      for (let bx = (row % 2) * 4; bx < 120; bx += 8) {
        P(x, '#2f2132', bx, row * 4, 1, 3);
        if (r() < 0.12) P(x, r() < 0.5 ? '#46344a' : '#33253a', bx + 1, row * 4, 7, 3);
      }
    }
    P(x, '#241a2a', 116, 0, 4, LH); P(x, '#1a1220', 120, 0, 2, LH); // corner shadow
    P(x, '#2a2030', 108, 0, 3, LH); P(x, '#3a2e40', 108, 0, 1, LH); // drainpipe
    for (let y = 20; y < LH; y += 40) P(x, '#2a2030', 106, y, 7, 2);
    // window opening and the warm room inside
    const wx = 22, wy = 46, ww = 76, wh = 78;
    P(x, '#7a5048', wx, wy, ww, wh); P(x, '#6a4440', wx, wy + wh - 22, ww, 22);
    for (let rr = 26; rr > 4; rr -= 5) for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) { // lamp glow rings, dithered
      if (Math.hypot(dx, dy) > rr || ((dx + dy) & 1)) continue;
      const px = 80 + dx, py = 92 + dy;
      if (px > wx && px < wx + ww && py > wy && py < wy + wh) P(x, rr > 18 ? '#865a4c' : rr > 10 ? '#9a6a52' : '#b07e5a', px, py);
    }
    P(x, '#4a3436', 30, 56, 12, 10); P(x, '#c8a070', 32, 58, 8, 6); P(x, '#7a9a6a', 33, 61, 6, 3); // framed picture
    P(x, '#5a3c3a', 74, 54, 16, 2); P(x, '#d8c098', 76, 51, 3, 3); P(x, '#a86a5a', 80, 50, 2, 4); P(x, '#6a8aa8', 83, 51, 3, 3); // shelf + books
    sprite(x, chars.player.down[0], 47, 74, 2); // her, facing the window, working late
    x.fillStyle = 'rgba(140,190,255,0.22)'; x.fillRect(49, 76, 20, 18); // laptop light on her face
    P(x, '#5a3a2a', 26, 106, 68, 3); P(x, '#7a5238', 26, 106, 68, 1); P(x, '#3a2420', 26, 109, 68, wh - 63); // desk
    P(x, '#8e94a4', 50, 93, 20, 13); P(x, '#6a7080', 50, 93, 20, 1); P(x, '#6a7080', 69, 93, 1, 13); P(x, '#dce4f4', 59, 98, 2, 2); // laptop lid
    P(x, '#d8d0c0', 36, 101, 4, 5); P(x, '#b8b0a0', 40, 102, 1, 2); P(x, '#f0ece0', 30, 104, 9, 2); // mug, papers
    P(x, '#2b1d14', 77, 104, 7, 2); P(x, '#2b1d14', 80, 94, 1, 10); // lamp
    P(x, '#e8b860', 76, 88, 9, 6); P(x, '#f4d890', 75, 93, 11, 1); P(x, '#c8984a', 76, 88, 1, 6);
    // curtains
    for (const [cx, dir] of [[wx, 1], [wx + ww - 9, -1]]) {
      P(x, '#8a3e52', cx, wy, 9, wh); for (let f = 2; f < 9; f += 3) P(x, '#6e3044', cx + f, wy, 1, wh);
      P(x, '#a2506a', dir > 0 ? cx : cx + 8, wy, 1, wh);
    }
    // frame, sash rail, sill, lintel
    P(x, '#5a4a52', wx - 3, wy - 3, ww + 6, 3); P(x, '#5a4a52', wx - 3, wy, 3, wh); P(x, '#5a4a52', wx + ww, wy, 3, wh);
    P(x, '#5a4a52', wx, wy + 22, ww, 2); P(x, '#4a3a42', wx, wy + 24, ww, 1);
    P(x, '#6e5e64', wx - 6, wy + wh, ww + 12, 3); P(x, '#4a3a42', wx - 6, wy + wh + 3, ww + 12, 1);
    P(x, '#4e3e48', wx - 5, wy - 7, ww + 10, 4);
    // glass: cool tint and two reflection streaks
    x.fillStyle = 'rgba(110,130,200,0.10)'; x.fillRect(wx, wy, ww, wh);
    x.fillStyle = 'rgba(255,255,255,0.10)';
    for (let i = 0; i < 16; i++) { x.fillRect(wx + 6 + i, wy + 40 - i * 2, 2, 2); x.fillRect(wx + 14 + i, wy + 40 - i * 2, 1, 2); }
    // AC unit under the window
    P(x, '#4a4458', 32, 134, 24, 13); P(x, '#5a5468', 32, 134, 24, 1);
    for (let gy = 137; gy < 145; gy += 2) P(x, '#36303f', 34, gy, 20, 1);
    P(x, '#2a2434', 36, 147, 2, 3); P(x, '#2a2434', 50, 147, 2, 3);
  });
}

export function sceneCity(ctx, t, chars) {
  const x = begin();
  x.drawImage(citySky(), 0, 0);
  P(x, '#552f5b', 0, 200, LW, 40);
  if (Math.floor(t * 1.5) % 2 === 0) P(x, '#ff6060', wrap(130 + t * 9, 400) - 40, 22); // a plane crossing, blinking
  P(x, '#c8c8e0', wrap(130 + t * 9, 400) - 42, 22);
  const far = cityLayer('far'), mid = cityLayer('mid'), near = cityLayer('near');
  const offF = t * 1.5, offM = t * 4, offN = t * 8;
  scroll(x, far, offF);
  x.fillStyle = 'rgba(255,110,170,0.08)'; x.fillRect(0, 150, LW, 50); // city glow in the haze
  scroll(x, mid, offM);
  for (const l of mid.meta.lights) {
    const sx = wrap(l.x - offM, 640); if (sx > LW) continue;
    P(x, Math.sin(t * 2 + l.ph) > 0.2 ? '#ff4a4a' : '#5a1e2e', sx, l.y);
  }
  for (const n of mid.meta.neon) {
    const sx = wrap(n.x - offM, 640); if (sx > LW + 10) continue;
    const on = Math.sin(t * 13 + n.ph) > -0.85 && !(Math.sin(t * 1.7 + n.ph) > 0.97);
    x.globalAlpha = on ? 0.25 : 0.08; P(x, n.c, sx - 1, n.y - 1, n.w + 2, 5); x.globalAlpha = 1;
    P(x, on ? n.c : '#3a2a4a', sx, n.y, n.w, 3); if (on) P(x, '#ffffff', sx + 1, n.y + 1, n.w - 2, 1);
  }
  scroll(x, near, offN);
  P(x, '#0a0816', 0, 198, LW, 42);
  for (let i = 0; i < 6; i++) { // car lights on the street far below
    const hx = wrap(i * 70 + t * 40, 380) - 30, tx = wrap(i * 90 - t * 30, 380) - 30;
    P(x, '#fff0c0', hx, 204, 2, 1); P(x, '#ff5050', tx, 207, 2, 1);
  }
  x.drawImage(cityApartment(chars), 0, 0);
  for (let i = 0; i < 7; i++) { // drops running down the glass
    const dx = 26 + (i * 37) % 68, dy = 48 + wrap(i * 23 + t * (6 + i % 3 * 3), 74);
    P(x, '#c8d0f0', dx, dy, 1, 2); x.globalAlpha = 0.4; P(x, '#c8d0f0', dx, dy - 4, 1, 4); x.globalAlpha = 1;
  }
  if (Math.sin(t * 2.3) > 0.6) P(x, '#9aa8d8', 37, 150 + wrap(t * 30, 40), 1, 2); // AC drip
  x.fillStyle = '#6a70b0'; x.globalAlpha = 0.55; // rain
  for (let i = 0; i < 120; i++) {
    const rx = wrap(i * 53.7 + t * 30, LW + 20) - 10, ry = wrap(i * 97.3 + t * 210, LH + 20) - 10;
    x.fillRect(Math.round(rx), Math.round(ry), 1, 3); x.fillRect(Math.round(rx) - 1, Math.round(ry) + 3, 1, 2);
  }
  x.globalAlpha = 1;
  present(ctx);
}

// =====================================================================================
// Sunset train: banded sky, low striped sun, mountains and a lake; the train rolls right past passing poles.
// =====================================================================================
const TRAIN_SKY = ['#2b2350', '#3e2a5e', '#5c3468', '#82406e', '#a84c6c', '#cc5e66', '#e8785e', '#f49a5e', '#f8bc6a', '#fbd88a'];

function trainSky() {
  return paint('train-sky', LW, 156, (x, r) => {
    bands(x, TRAIN_SKY, 0, 156, LW);
    for (let i = 0; i < 26; i++) P(x, r() < 0.3 ? '#a898c8' : '#5a4a7e', r() * LW, r() * 30);
    const cx = 232, cy = 128, R = 26;
    for (let dy = -R - 8; dy <= R + 8; dy++) for (let dx = -R - 8; dx <= R + 8; dx++) { // dithered glow
      const d = Math.hypot(dx, dy);
      if (d > R && d < R + 8 && ((dx + dy) & 1) === 0 && r() < (R + 8 - d) / 8) P(x, '#fde6a8', cx + dx, cy + dy);
    }
    const SUN = ['#fff6d2', '#fff0c0', '#ffe6a8', '#ffd890', '#ffca78', '#ffbc68'];
    for (let dy = -R; dy <= R; dy++) {
      const k = dy - 2; // retro horizontal cuts across the lower half
      if (k > 0 && (k === 2 || k === 6 || k === 7 || (k >= 11 && k <= 13) || (k >= 17 && k <= 20))) continue;
      const half = Math.floor(Math.sqrt(R * R - dy * dy));
      P(x, SUN[Math.min(SUN.length - 1, Math.floor((dy + R) / (2 * R) * SUN.length))], cx - half, cy + dy, half * 2 + 1, 1);
    }
  });
}
function trainClouds() {
  return paint('train-clouds', 640, 130, (x, r, w) => {
    for (let i = 0; i < 11; i++) {
      const cx = r() * w, cy = 18 + r() * 92, len = 50 + r() * 90, thick = 4 + Math.floor(r() * 5);
      const low = cy > 70;
      const C = low ? ['#f0a070', '#e8846a', '#fcd090'] : ['#6e4274', '#9a5478', '#f0907a']; // top, body, lit underside
      for (const ox of [cx, cx - w]) for (let row = 0; row < thick; row++) {
        const inset = Math.abs(row - (thick - 1) / 2) * 5 + r() * 3, rw = len - inset * 2;
        P(x, row === thick - 1 ? C[2] : row === 0 ? C[0] : C[1], ox + inset + (row % 2) * 3, cy + row, rw, 1);
      }
    }
  });
}
function trainHills(kind) {
  const O = {
    far: ['#b86c7c', 142, [[30, 3, 0.5, true], [14, 7, 1.3, true], [5, 13, 2, false]], '#d4888a'],
    mid: ['#86506e', 152, [[20, 4, 2, true], [9, 9, 0.4, false]], '#a8627a'],
  }[kind];
  return paint('train-hills-' + kind, 640, 160, (x, r, w, h) => {
    ridge(x, O[0], w, h, O[1], O[2], O[3]);
    if (kind === 'mid') for (let tx = 0; tx < w; tx += 3 + Math.floor(r() * 5)) { // far-shore pines
      const th = 4 + Math.floor(r() * 6);
      for (let k = 0; k < th; k++) P(x, '#5e3a62', tx - Math.floor(k / 3), 154 - th + k, 1 + Math.floor(k / 3) * 2, 1);
    }
  });
}
function trainLake() {
  return paint('train-lake', LW, 30, (x, r) => {
    const L = ['#f4a868', '#e8906a', '#cc7068', '#a85a6c', '#8a4c6c', '#74426a'];
    L.forEach((c, i) => P(x, c, 0, i * 5, LW, 5));
    for (let i = 0; i < 40; i++) P(x, r() < 0.5 ? '#f8c080' : '#c0646e', r() * LW, r() * 30, 3 + r() * 8, 1);
  });
}
function trainBank() {
  return paint('train-bank', 640, 70, (x, r, w) => {
    for (let xx = 0; xx < w; xx++) {
      const top = 6 + Math.round(Math.sin(xx / w * Math.PI * 12) * 2 + Math.sin(xx / w * Math.PI * 34) * 1);
      P(x, '#3a2240', xx, top, 1, 70 - top); P(x, '#5a3252', xx, top, 1, 1);
      if (r() < 0.25) { const th = 1 + Math.floor(r() * 4); P(x, '#4e2c4a', xx, top - th, 1, th); P(x, '#c0606a', xx, top - th, 1, 1); }
    }
    for (let i = 0; i < 260; i++) P(x, '#301c36', r() * w, 14 + r() * 56, 2, 1);
  });
}

export function sceneTravel(ctx, t) {
  const x = begin();
  x.drawImage(trainSky(), 0, 0);
  scroll(x, trainClouds(), t * 2);
  for (let i = 0; i < 6; i++) { // a small flock heading the same way
    const bx = 40 + t * 7 + (i % 3) * 9 + Math.floor(i / 3) * 5, by = 58 + Math.abs(i - 2.5) * 3 + Math.sin(t * 2 + i) * 1.5;
    const up = (Math.floor(t * 5 + i) % 2) === 0;
    for (const [dx, dy] of [[-2, up ? -1 : 1], [-1, 0], [0, 0], [1, 0], [2, up ? -1 : 1]]) P(x, '#3a2246', bx + dx, by + dy);
  }
  scroll(x, trainHills('far'), t * 4, 0);
  scroll(x, trainHills('mid'), t * 9, 0);
  x.drawImage(trainLake(), 0, 154);
  for (let row = 0; row < 24; row += 2) { // the sun's broken reflection on the water
    const half = Math.max(2, 18 - row * 0.7), jx = Math.round(Math.sin(t * 3 + row * 1.3) * 2);
    P(x, row % 4 ? '#fbd88a' : '#fff0c0', 232 - half + jx, 156 + row, half * 2, 1);
  }
  const bank = trainBank();
  scroll(x, bank, t * 70, 170);
  // track: ballast, scrolling sleepers, rail with a sunset glint
  P(x, '#2a1830', 0, 190, LW, 6);
  for (let sx = -wrap(t * 70, 8); sx < LW; sx += 8) P(x, '#1e1224', sx, 191, 4, 3);
  P(x, '#1c1222', 0, 189, LW, 2); P(x, '#f0a070', 0, 189, LW, 1);
  // carriages
  for (let c = 0; c < 3; c++) {
    const x0 = 28 + c * 68, bob = Math.sin(t * 10 + c * 1.7) > 0.6 ? 1 : 0, y0 = 160 + bob;
    P(x, '#262036', x0 + 2, y0 - 3, 60, 3); P(x, '#f0a070', x0 + 4, y0 - 3, 56, 1); // roof
    P(x, '#2c4a56', x0, y0, 64, 22); P(x, '#e89a72', x0, y0, 64, 1); P(x, '#3c5e6a', x0, y0 + 1, 1, 21);
    P(x, '#24343e', x0, y0 + 16, 64, 6); P(x, '#c8885a', x0, y0 + 15, 64, 1);
    for (let wdw = 0; wdw < 5; wdw++) {
      const wx = x0 + 5 + wdw * 12;
      P(x, '#1c2a32', wx - 1, y0 + 4, 10, 9); P(x, '#ffd27a', wx, y0 + 5, 8, 7); P(x, '#fff0b8', wx, y0 + 5, 3, 2);
      if (c === 1 && wdw === 2) { // her, looking out of the window
        P(x, '#4f8a5b', wx + 1, y0 + 10, 6, 2); P(x, '#f2c8a0', wx + 3, y0 + 7, 3, 3); P(x, '#6b3e22', wx + 2, y0 + 6, 4, 2); P(x, '#6b3e22', wx + 2, y0 + 7, 1, 3);
      }
    }
    for (const wx of [x0 + 9, x0 + 17, x0 + 47, x0 + 55]) { blob(x, wx, 187, 3, '#1a1220'); P(x, '#a8705a', wx, 187, 1, 1); }
    if (c < 2) P(x, '#1a1220', x0 + 64, y0 + 14, 4, 2); // coupling
  }
  // locomotive
  const bob = Math.sin(t * 10 + 6) > 0.6 ? 1 : 0, L = 232, ly = bob;
  P(x, '#1a1220', 226, 174 + ly, 6, 2);
  P(x, '#2a2238', L, 150 + ly, 20, 34); P(x, '#f0a070', L, 150 + ly, 20, 1); P(x, '#262036', L - 2, 147 + ly, 24, 3); P(x, '#f0a070', L - 2, 147 + ly, 24, 1);
  P(x, '#1c1628', L + 4, 154 + ly, 11, 9); P(x, '#ffd27a', L + 5, 155 + ly, 9, 7);
  for (let row = 0; row < 20; row++) P(x, row < 2 ? '#4a3a52' : row < 12 ? '#2a2238' : '#1c1628', L + 20, 162 + row + ly, 40, 1); // boiler
  P(x, '#f0a070', L + 20, 162 + ly, 40, 1); P(x, '#c8885a', L + 20, 170 + ly, 40, 1);
  P(x, '#1c1628', L + 60, 159 + ly, 7, 25); P(x, '#3a2e48', L + 60, 159 + ly, 7, 1);
  P(x, '#fff2b0', L + 63, 163 + ly, 4, 3); x.globalAlpha = 0.18; // headlight
  for (let k = 0; k < 14; k++) P(x, '#fff2b0', L + 67 + k, 164 + ly - Math.floor(k / 3), 1, 1 + Math.floor(k / 3) * 2);
  x.globalAlpha = 1;
  P(x, '#2a2238', L + 48, 148 + ly, 7, 14); P(x, '#2a2238', L + 47, 146 + ly, 9, 3); P(x, '#f0a070', L + 47, 146 + ly, 9, 1); // chimney
  P(x, '#2a2238', L + 34, 157 + ly, 6, 5); P(x, '#f0a070', L + 34, 157 + ly, 6, 1); // dome
  for (let k = 0; k < 6; k++) P(x, '#1c1628', L + 64 + k, 180 + k * 0.5, 1, 8 - k); // cowcatcher
  const ph = t * 9;
  for (const wx of [L + 28, L + 42, L + 56]) {
    blob(x, wx, 184, 5, '#1a1220'); P(x, '#a8705a', wx, 184, 1, 1);
    P(x, '#6a4a50', wx + Math.round(Math.cos(ph) * 3), 184 + Math.round(Math.sin(ph) * 3), 1, 1);
  }
  P(x, '#8a6a6a', L + 28 + Math.round(Math.cos(ph) * 3), 184 + Math.round(Math.sin(ph) * 3), 28, 1); // connecting rod
  blob(x, L + 10, 186, 3, '#1a1220');
  // steam trailing back over the carriages
  for (let i = 0; i < 10; i++) {
    const a = wrap(t * 0.9 + i / 10, 1);
    x.globalAlpha = (1 - a) * (1 - a) * 0.9;
    blob(x, L + 51 - a * 90, 144 - a * 16 - Math.sin(a * 5) * 2, 2 + a * 5, a < 0.35 ? '#fff0e0' : '#f4c4b0');
  }
  x.globalAlpha = 1;
  // telegraph poles whipping past in the foreground, wires sagging between them
  const span = 150, poles = [];
  for (let k = 0; k < 4; k++) poles.push(wrap(k * span - t * 110, span * 4) - 60);
  poles.sort((a, b) => a - b);
  for (let k = 0; k + 1 < poles.length; k++) {
    if (poles[k + 1] - poles[k] > span + 1) continue;
    for (let xx = poles[k]; xx < poles[k + 1]; xx++) {
      const u = (xx - poles[k]) / span, sag = Math.round(4 * u * (1 - u) * 10);
      P(x, '#1c1222', xx, 122 + sag, 1, 1); P(x, '#1c1222', xx, 126 + sag, 1, 1);
    }
  }
  for (const px of poles) {
    P(x, '#1c1222', px, 118, 3, 122); P(x, '#3a2a3a', px, 118, 1, 122);
    P(x, '#1c1222', px - 5, 121, 13, 2); P(x, '#1c1222', px - 4, 125, 11, 2);
  }
  present(ctx);
}

// =====================================================================================
// Arrival: Willowmere's tired little homes under a grey sky, the withered heartwood behind them.
// =====================================================================================
const ARR_SKY = ['#7a827e', '#838a84', '#8c918a', '#959890', '#9e9f95', '#a7a69a', '#b0ad9f'];

function arrSky() { return paint('arr-sky', LW, 150, (x) => bands(x, ARR_SKY, 0, 150, LW)); }
function arrClouds() {
  return paint('arr-clouds', 640, 110, (x, r, w) => {
    for (let i = 0; i < 14; i++) {
      const cx = r() * w, cy = 8 + r() * 80, len = 50 + r() * 90, thick = 4 + Math.floor(r() * 6);
      for (const ox of [cx, cx - w]) for (let row = 0; row < thick; row++) {
        const inset = Math.abs(row - thick / 2) * 7 + r() * 4;
        P(x, row === 0 ? '#a6aaa2' : row === thick - 1 ? '#7c8280' : '#8e948e', ox + inset, cy + row, len - inset * 2, 1);
      }
    }
  });
}
function arrFar() {
  return paint('arr-far', 640, 160, (x, r, w, h) => {
    ridge(x, '#8e958a', w, h, 140, [[12, 2, 1, false], [6, 5, 0.3, false]], '#989e92');
    const mx = 420, my = 112; // distant windmill, one sail snapped off
    for (let k = 0; k < 20; k++) P(x, '#80877e', mx - 3 - Math.floor(k / 6), my + k, 7 + Math.floor(k / 6) * 2, 1);
    P(x, '#80877e', mx - 4, my - 3, 9, 3);
    for (let k = 0; k < 14; k++) { P(x, '#7a8178', mx + 1 + k, my - 1 - k, 1, 2); P(x, '#7a8178', mx - 1 - k, my + 1 + k * 0.4, 1, 2); }
    for (let k = 0; k < 5; k++) P(x, '#7a8178', mx - k, my - 2 - k * 2, 1, 2);
    for (const [rx, rw, rh] of [[150, 16, 8], [180, 12, 6], [520, 18, 9], [560, 10, 6], [40, 14, 7]]) { // far rooftops
      for (let k = 0; k < rh; k++) P(x, '#868d84', rx - 2 + Math.floor((rh - k) / 2), 132 - rh + k, rw + 4 - (rh - k), 1);
      P(x, '#868d84', rx, 132, rw, 8);
    }
  });
}
function heartwood() {
  return paint('heartwood', 160, 130, (x, r) => {
    const branch = (bx, by, ang, len, wd, depth) => {
      let px = bx, py = by;
      for (let s = 0; s < len; s++) {
        px += Math.cos(ang); py += Math.sin(ang);
        ang += (r() - 0.5) * 0.18;
        const ww = Math.max(1, Math.round(wd * (1 - s / len * 0.5)));
        P(x, '#5e564e', px - ww / 2, py, ww, 2);
        if (ww > 2) { P(x, '#746a60', px - ww / 2, py, 1, 2); P(x, '#4a443e', px + ww / 2 - 1, py, 1, 2); }
      }
      if (depth <= 0 || len < 4) { if (r() < 0.25) P(x, '#8a7a5a', px, py + 1, 2, 1); return; }
      const n = depth > 3 ? 3 : 2;
      for (let k = 0; k < n; k++) branch(px, py, ang + (k - (n - 1) / 2) * (0.5 + r() * 0.35), len * (0.62 + r() * 0.15), wd * 0.62, depth - 1);
    };
    for (let k = 0; k < 6; k++) P(x, '#4e4842', 80 - 14 + k * 5 - (k < 3 ? 4 : -2), 126 - (k % 2), 6, 3); // roots
    branch(80, 128, -Math.PI / 2, 34, 14, 5);
    P(x, '#7aa05a', 70, 125, 1, 3); P(x, '#8ab868', 69, 124, 2, 1); P(x, '#8ab868', 71, 125, 2, 1); // a single green sprout at its foot
  });
}

// One run-down cottage. Damage, materials and growth are rolled from the house's own seed.
function cottage(x, h) {
  const r = rng(h.seed), g = 152, top = g - h.wall, x0 = h.x, x1 = h.x + h.w;
  const stone = h.stone;
  const C = stone ? { wall: '#8c8578', dark: '#787266', lit: '#9a9386' } : { wall: '#a0957f', dark: '#8a806c', lit: '#aea48e' };
  P(x, C.wall, x0, top, h.w, h.wall);
  if (stone) {
    for (let yy = top + 2; yy < g; yy += 4) {
      P(x, C.dark, x0, yy, h.w, 1);
      for (let xx = x0 + ((yy >> 2) % 2) * 3; xx < x1; xx += 6) P(x, C.dark, xx, yy - 3, 1, 3);
    }
  } else { // timber frame
    P(x, '#5e5244', x0, top, h.w, 2); P(x, '#5e5244', x0, top + Math.floor(h.wall / 2), h.w, 1);
    P(x, '#5e5244', x0, top, 2, h.wall); P(x, '#5e5244', x1 - 2, top, 2, h.wall);
    for (let k = 0; k < Math.floor(h.wall / 2) - 1; k++) P(x, '#5e5244', x0 + 2 + k, top + 2 + k, 1, 1);
  }
  P(x, C.lit, x0, top, 1, h.wall); P(x, C.dark, x1 - 3, top, 3, h.wall);
  P(x, '#7a7262', x0, g - 4, h.w, 4); // damp at the base
  for (let k = 0; k < 2; k++) { // plaster fallen away, bricks showing
    const px = x0 + 4 + r() * (h.w - 14), py = top + 4 + r() * (h.wall - 10);
    P(x, '#8a6a58', px, py, 7, 4); P(x, '#6e5246', px, py + 2, 7, 1); P(x, '#6e5246', px + 3, py, 1, 2);
  }
  { let cx = x0 + 6 + Math.floor(r() * (h.w - 12)), cy = top + 1; // crack
    for (let k = 0; k < 9; k++) { P(x, '#5e574c', cx, cy, 1, 1); cy++; if (r() < 0.5) cx += r() < 0.5 ? -1 : 1; } }
  // windows
  const wins = h.w > 46 ? [x0 + 6, x1 - 15] : [x0 + 5];
  wins.forEach((wx, i) => {
    const wy = top + 7, kind = h.windows[i % h.windows.length];
    P(x, '#5e5244', wx - 1, wy - 1, 10, 10); P(x, '#36332f', wx, wy, 8, 8);
    if (kind === 'broken') { P(x, '#7e8682', wx, wy, 3, 1); P(x, '#7e8682', wx, wy + 1, 2, 1); P(x, '#7e8682', wx, wy + 2, 1, 1); P(x, '#6a726e', wx + 6, wy + 5, 2, 3); P(x, '#5e5244', wx + 3, wy, 1, 8); }
    else if (kind === 'boarded') { for (let k = 0; k < 9; k++) { P(x, '#8a7658', wx - 1 + k, wy + k * 0.9, 2, 1); P(x, '#7a6850', wx + 7 - k, wy + k * 0.9, 2, 1); } }
    else { P(x, '#5e5244', wx + 3, wy, 1, 8); P(x, '#5e5244', wx, wy + 3, 8, 1); for (let k = 0; k < 9; k++) P(x, '#6a5a48', wx + 9 + Math.floor(k / 4), wy + 2 + k, 3, 1); } // a shutter hanging loose
    P(x, '#6e6250', wx - 2, wy + 9, 12, 1);
  });
  // door
  const dx = h.w > 46 ? x0 + Math.floor(h.w / 2) - 4 : x1 - 14;
  P(x, '#4e3e30', dx - 1, g - 15, 10, 15); P(x, '#1e1a18', dx, g - 14, 8, 14);
  if (h.door === 'ajar') { P(x, '#5e4836', dx, g - 14, 4, 14); P(x, '#4e3a2c', dx + 2, g - 14, 1, 14); }
  else if (h.door === 'shut') { P(x, '#5e4836', dx, g - 14, 8, 14); P(x, '#4e3a2c', dx + 2, g - 14, 1, 14); P(x, '#4e3a2c', dx + 5, g - 14, 1, 14); P(x, '#a89060', dx + 6, g - 8, 1, 1); }
  // gable roof with an overhang, tiles, sag and damage
  const rx0 = x0 - 3, rx1 = x1 + 3, half = (rx1 - rx0) / 2, mid = rx0 + half;
  const ridgeY = top - h.roof;
  for (let xx = rx0; xx < rx1; xx++) {
    const u = Math.abs(xx + 0.5 - mid) / half;
    if (h.collapsed && xx > mid + 2) continue;
    const yTop = Math.round(ridgeY + u * h.roof + (1 - u) * (h.sag || 0));
    P(x, '#6a5a4e', xx, yTop, 1, top + 2 - yTop);
    P(x, '#4a3e36', xx, yTop, 1, 1);
    for (let yy = yTop + 2; yy < top + 2; yy += 3) P(x, '#5a4c42', xx, yy, 1, 1);
    if ((xx & 3) === 0) for (let yy = yTop + 1; yy < top + 2; yy += 6) P(x, '#5a4c42', xx, yy, 1, 2);
  }
  P(x, '#4a3e36', rx0, top + 1, rx1 - rx0, 1);
  if (h.collapsed) { // the right half has fallen in: bare rafters and a broken wall top
    for (let k = 0; k < 5; k++) {
      const sx = Math.round(mid + 2 + k * (half / 5));
      for (let s = 0; s < h.roof - k * 3; s++) P(x, '#5a4a3e', sx + Math.floor(s * 0.4), ridgeY + k * 3 + s, 1, 1);
    }
    for (let xx = Math.round(mid); xx < x1; xx++) x.clearRect(xx, top, 1, Math.floor(r() * 5));
    P(x, '#8e8470', x1 - 10, g - 3, 6, 3); P(x, '#7a7262', x1 - 6, g - 2, 4, 2); // rubble
  }
  if (h.hole) { // a hole in the roof with rafters showing
    const hx = Math.round(mid + (r() < 0.5 ? -1 : 1) * half * 0.35), hy = Math.round(ridgeY + h.roof * 0.55);
    for (let dy = -3; dy <= 3; dy++) {
      const hw = 5 - Math.abs(dy) + Math.floor(r() * 2);
      P(x, '#2a2624', hx - hw, hy + dy, hw * 2, 1);
    }
    for (let k = -4; k <= 4; k += 3) P(x, '#6a5848', hx + k, hy - 3, 1, 7);
  }
  for (let k = 0; k < 10; k++) { // missing tiles and moss
    const u = r(), xx = rx0 + 4 + r() * (rx1 - rx0 - 8), yy = ridgeY + 3 + Math.abs(xx - mid) / half * h.roof + u * (h.roof * 0.4);
    if (h.collapsed && xx > mid) continue;
    P(x, k < 4 ? '#3a3430' : r() < 0.5 ? '#6e7a56' : '#5e6a4a', xx, yy, 2 + Math.floor(r() * 3), 1);
  }
  if (h.chimney) { // crumbling chimney
    const cx = Math.round(mid - half * 0.45), cy = Math.round(ridgeY + h.roof * 0.45) - 7;
    P(x, '#7a6258', cx, cy, 5, 9); P(x, '#5e4a42', cx, cy + 3, 5, 1); P(x, '#5e4a42', cx + 2, cy, 1, 3); P(x, '#8a7064', cx, cy, 1, 9);
    x.clearRect(cx + 3, cy, 2, 2);
  }
  // ivy creeping up one wall, weeds at the base
  let vx = h.ivyLeft ? x0 + 1 : x1 - 3, vy = g - 1;
  for (let k = 0; k < h.wall * 0.8; k++) {
    P(x, '#5c6c46', vx, vy, 1, 1); if (r() < 0.45) P(x, '#6e7e52', vx + (r() < 0.5 ? -1 : 1), vy, 1, 1);
    vy--; if (r() < 0.35) vx += r() < 0.5 ? -1 : 1;
  }
  for (let xx = x0 - 2; xx < x1 + 2; xx += 1 + Math.floor(r() * 3)) { const th = 1 + Math.floor(r() * 4); P(x, r() < 0.3 ? '#8a8a5e' : '#66724c', xx, g - th, 1, th); }
}

function fence(x, r, x0, x1, y) {
  P(x, '#7a705e', x0, y + 2, x1 - x0, 1);
  for (let xx = x0; xx < x1; xx += 4) {
    const roll = r();
    if (roll < 0.22) { if (r() < 0.5) P(x, '#8a7e68', xx - 2, y + 8, 5, 1); continue; } // missing (fallen in the grass)
    const lean = roll < 0.38 ? (r() < 0.5 ? -1 : 1) : 0;
    for (let k = 0; k < 7; k++) P(x, k === 0 ? '#aea290' : '#9a8e78', xx + (k < 3 ? lean : 0), y + k, 2, 1);
    P(x, '#7a705e', xx + 1, y + 1, 1, 6);
  }
  P(x, '#7a705e', x0, y + 5, Math.floor((x1 - x0) * 0.55), 1);
}

function arrVillage() {
  return paint('arr-village', 400, LH, (x, r) => {
    // ground
    P(x, '#7c8664', 0, 150, 400, 90);
    for (let i = 0; i < 1400; i++) P(x, r() < 0.7 ? '#727c5c' : '#868f6c', r() * 400, 150 + r() * 90, 1, 1);
    for (let i = 0; i < 14; i++) { const px = r() * 400, py = 156 + r() * 80; P(x, '#938b6c', px, py, 8 + r() * 14, 2 + r() * 3); } // dead patches
    // cobbled path from the bottom of the screen up into the village
    for (let y = 150; y < LH; y++) {
      const u = (y - 150) / 90, cx = 182 - u * 10, hw = 7 + u * 24;
      P(x, '#a8987a', cx - hw, y, hw * 2, 1);
      P(x, '#8e7e64', cx - hw, y, 1, 1); P(x, '#8e7e64', cx + hw - 1, y, 1, 1);
    }
    for (let i = 0; i < 160; i++) { // cobble joints, cracks, weeds pushing through
      const y = 150 + r() * 90, u = (y - 150) / 90, cx = 182 - u * 10, hw = 7 + u * 24, px = cx - hw + r() * hw * 2;
      P(x, i % 9 === 0 ? '#6e7a50' : '#968669', px, y, 2 + Math.floor(u * 3), 1);
    }
    const houses = [
      { x: 6, w: 52, wall: 30, roof: 20, stone: false, windows: ['boarded', 'broken'], door: 'shut', hole: true, chimney: true, ivyLeft: true },
      { x: 66, w: 42, wall: 26, roof: 17, stone: true, windows: ['shutter'], door: 'ajar', sag: 3, chimney: false, ivyLeft: false },
      { x: 116, w: 38, wall: 24, roof: 15, stone: false, windows: ['broken'], door: 'gone', collapsed: true, ivyLeft: true },
      { x: 206, w: 50, wall: 29, roof: 19, stone: true, windows: ['broken', 'boarded'], door: 'shut', sag: 2, chimney: true, ivyLeft: false },
      { x: 266, w: 44, wall: 27, roof: 18, stone: false, windows: ['shutter'], door: 'ajar', hole: true, chimney: true, ivyLeft: true },
      { x: 320, w: 56, wall: 31, roof: 21, stone: false, windows: ['boarded', 'shutter'], door: 'shut', sag: 4, chimney: true, ivyLeft: false },
    ];
    for (const h of houses) { h.seed = Math.floor(r() * 1e9); cottage(x, h); }
    fence(x, r, 2, 160, 156); fence(x, r, 204, 398, 156);
    // dead bushes
    for (const [bx, by] of [[62, 166], [160, 162], [258, 168], [384, 164]]) {
      for (let k = 0; k < 14; k++) { const a = -Math.PI * (0.15 + r() * 0.7), l = 3 + r() * 6; for (let s = 0; s < l; s++) P(x, '#6a6450', bx + Math.cos(a) * s, by + Math.sin(a) * s, 1, 1); }
    }
    // the leaning, long-dark lamppost
    for (let k = 0; k < 52; k++) P(x, '#4a4640', 222 + Math.floor(k / 10), 204 - k, 2, 1);
    P(x, '#4a4640', 224, 150, 7, 2); P(x, '#3a3632', 226, 152, 1, 6); P(x, '#4a4640', 223, 158, 7, 1);
    P(x, '#3a3632', 223, 152, 1, 6); P(x, '#3a3632', 229, 152, 1, 4); P(x, '#8a908a', 224, 154, 2, 2);
    // a broken cart left in a yard
    P(x, '#6e5a44', 284, 176, 26, 4); P(x, '#5a4836', 284, 172, 2, 4); P(x, '#5a4836', 308, 172, 2, 4); P(x, '#5a4836', 284, 172, 26, 1);
    for (let k = 0; k < 14; k++) P(x, '#5a4836', 310 + k, 178 + k * 0.35, 1, 1);
    blob(x, 290, 182, 4, '#4a3a2c'); blob(x, 290, 182, 2, '#7c8664'); P(x, '#4a3a2c', 290, 182, 1, 1);
    P(x, '#4a3a2c', 300, 184, 7, 2); P(x, '#4a3a2c', 304, 181, 2, 3); // the other wheel, fallen flat
    // the village sign, hanging by one chain
    P(x, '#5e4630', 104, 172, 3, 34); P(x, '#4a3826', 106, 172, 1, 34); P(x, '#5e4630', 150, 168, 3, 38);
    P(x, '#5e4630', 102, 170, 52, 3); P(x, '#4a3826', 102, 172, 52, 1);
    P(x, '#7a7a74', 110, 173, 1, 5); P(x, '#7a7a74', 146, 173, 1, 2); P(x, '#7a7a74', 146, 176, 1, 1);
    for (let col = 0; col < 46; col++) {
      const yo = Math.floor(col * 0.22);
      P(x, '#9a7a52', 106 + col, 178 + yo, 1, 13); P(x, '#7a5e40', 106 + col, 178 + yo, 1, 1); P(x, '#6a5036', 106 + col, 190 + yo, 1, 1);
      if (col % 7 === 3) P(x, '#866a48', 106 + col, 182 + yo, 1, 5);
    }
    pixelText(x, 'WILLOWMERE', 109, 182, '#4e3a26', 0.22);
    P(x, '#6a5036', 132, 184, 1, 6); // a crack through the board
  });
}

export function sceneArrival(ctx, t, chars) {
  const x = begin();
  const ease = Math.min(1, t / 7), pan = 26 * (1 - Math.cos(ease * Math.PI)) / 2;
  x.drawImage(arrSky(), 0, 0);
  scroll(x, arrClouds(), t * 1.5 + pan * 0.2);
  scroll(x, arrFar(), 120 + pan * 0.3);
  x.drawImage(heartwood(), 182 - 80 - pan * 0.6, 22);
  x.fillStyle = 'rgba(184,182,166,0.18)'; x.fillRect(0, 96, LW, 56); // haze over the far rooftops
  x.drawImage(arrVillage(), -pan, 0);
  // crows on a ridge; one hops now and then
  for (const [cx, cy, hop] of [[230, 104, 0], [238, 105, 1]]) {
    const up = hop && Math.sin(t * 1.3) > 0.85 ? 1 : 0, X = cx - pan, Y = cy - up;
    P(x, '#2a2826', X, Y, 3, 2); P(x, '#2a2826', X + 2, Y - 1, 2, 2); P(x, '#5a5040', X + 4, Y - 1, 1, 1); P(x, '#2a2826', X - 1, Y + 1, 1, 1);
    P(x, '#2a2826', X + 1, Y + 2, 1, 1 - up);
  }
  // her, walking up the path into the village
  const walk = Math.min(1, t / 5), px = 172 + walk * 5 - pan, py = 236 - walk * 64;
  x.fillStyle = 'rgba(60,66,50,0.35)'; x.fillRect(Math.round(px - 7), Math.round(py + 30), 14, 3);
  sprite(x, chars.player.up[Math.floor(t * 6) % 3], px - 12, py, 2);
  for (let i = 0; i < 14; i++) { // dry leaves drifting across
    const lx2 = wrap(i * 41 + t * (12 + i % 4 * 3) + Math.sin(t + i) * 6, LW + 20) - 10, ly = wrap(i * 67 + t * (7 + i % 3 * 2), LH + 10) - 5;
    const flip = (Math.floor(t * 4 + i) % 2) === 0;
    P(x, ['#8a7450', '#9a8460', '#7a6a48'][i % 3], lx2, ly, flip ? 2 : 1, flip ? 1 : 2);
  }
  present(ctx);
}
