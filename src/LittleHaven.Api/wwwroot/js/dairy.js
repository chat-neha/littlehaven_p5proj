// The dairy farm: chunky brown-and-white pixel cows, their pen (fence, straw, trough, hay) and the milk stall.
// Geometry matches World.cs: cow pen solid (16, 272, 96, 30); milk stall bounds (136, 266, 56, 26).
import { drawShadow } from './render.js';

const K = '#3a2418';                       // outline
const P = (c, col, x, y, w = 1, h = 1) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); };
export const PEN = { x: 16, y: 272, w: 96, h: 30 };

// ---------------- cows ----------------
// Coats: white base + patches (brown, tan, or dark chocolate). Patches are [x, y, w, h] on the body (x 3..15, y 4..10).
const COATS = [
  { patch: '#8a4a26', edge: '#5e3018', spots: [[4, 4, 4, 3], [9, 6, 4, 4], [12, 4, 3, 2], [3, 8, 2, 2]], face: '#8a4a26' },
  { patch: '#b8784a', edge: '#8a5430', spots: [[5, 5, 5, 4], [11, 4, 4, 3], [3, 4, 2, 2]], face: '#b8784a' },
  { patch: '#5a3020', edge: '#3a1e14', spots: [[3, 4, 6, 4], [10, 7, 5, 3], [12, 4, 2, 2]], face: '#5a3020' },
];
const W = '#f6f2ea', Wd = '#d8d0c6', PK = '#f2a2a0', PKd = '#c86e6e', HORN = '#eadfc4', HOOF = '#2a1a12';
const sprites = new Map();

// One cow frame facing right, 24x18; the feet sit on row 16.
function cowSprite(coat, legs, graze, tail) {
  const key = `${coat}|${legs}|${graze}|${tail}`;
  if (sprites.has(key)) return sprites.get(key);
  const cv = document.createElement('canvas'); cv.width = 24; cv.height = 18;
  const c = cv.getContext('2d'), C = COATS[coat];
  // tail (swishes between two poses)
  const tx = tail ? 0 : 1;
  P(c, K, tx + 1, 4, 1, 6); P(c, C.edge, tx, 9, 2, 2);
  // legs: back pair x 3/6, front pair x 11/14; walking shifts alternate legs
  const legX = [3, 6, 11, 14].map((lx, i) => lx + (legs && (i === 0 || i === 3) ? 1 : 0));
  legX.forEach((lx, i) => {
    const far = i === 1 || i === 2; // far-side legs are a touch darker
    P(c, K, lx - 1, 10, 4, 7);
    P(c, far ? Wd : W, lx, 10, 2, 5);
    P(c, HOOF, lx, 15, 2, 1); P(c, '#5a4030', lx, 15, 1, 1);
  });
  // body
  P(c, K, 2, 3, 15, 9);
  P(c, W, 3, 4, 13, 7);
  P(c, Wd, 3, 9, 13, 2);            // belly shade
  P(c, '#ffffff', 4, 4, 9, 1);      // back highlight
  for (const [x, y, w, h] of C.spots) { P(c, C.patch, x, y, w, h); P(c, C.edge, x, y + h - 1, w, 1); }
  P(c, PK, 9, 11, 3, 1); P(c, PKd, 10, 12, 1, 1); // udder
  // head (lowered when grazing)
  const hy = graze ? 5 : 1, hx = graze ? 16 : 15;
  P(c, K, hx, hy, 7, 9);
  P(c, W, hx + 1, hy + 1, 5, 7);
  P(c, C.face, hx + 1, hy + 1, 2, 4); P(c, C.face, hx + 5, hy + 1, 1, 3); // brown cheeks, white blaze down the middle
  P(c, K, hx - 1, hy + 1, 2, 2); P(c, PK, hx - 1, hy + 1, 1, 1);           // ears
  P(c, K, hx + 6, hy + 1, 2, 2); P(c, PK, hx + 7, hy + 1, 1, 1);
  P(c, HORN, hx + 1, hy - 1, 1, 1); P(c, HORN, hx + 5, hy - 1, 1, 1);      // little horns
  P(c, K, hx + 1, hy - 2, 1, 1); P(c, K, hx + 5, hy - 2, 1, 1);
  P(c, '#1a1010', hx + 2, hy + 3, 1, 2); P(c, '#1a1010', hx + 5, hy + 3, 1, 2); // eyes
  P(c, '#ffffff', hx + 2, hy + 3, 1, 1); P(c, '#ffffff', hx + 5, hy + 3, 1, 1);
  P(c, K, hx, hy + 5, 8, 4); P(c, PK, hx + 1, hy + 5, 6, 3); P(c, '#ffc6c0', hx + 1, hy + 5, 6, 1); // big pink muzzle
  P(c, PKd, hx + 2, hy + 6, 1, 1); P(c, PKd, hx + 5, hy + 6, 1, 1);         // nostrils
  if (graze) { P(c, '#5f9444', hx + 2, hy + 9, 1, 2); P(c, '#7fb04f', hx + 4, hy + 9, 1, 2); } // a mouthful of grass
  sprites.set(key, cv);
  return cv;
}

// (x, y) is the cow's top-left; its feet are at y + 16. moving: walking; seed: per-cow phase.
export function drawCow(ctx, x, y, flip, t, moving = false, seed = 0) {
  x = Math.round(x); y = Math.round(y);
  const legs = moving ? Math.floor(t * 4) % 2 : 0;
  const graze = !moving && Math.sin(t * 0.45 + seed * 2.1) > 0.15;
  const tail = Math.sin(t * 2.2 + seed) > 0.4 ? 1 : 0;
  const bob = graze && Math.floor(t * 2 + seed) % 3 === 0 ? 1 : 0; // chewing
  drawShadow(ctx, x + 12, y + 16, 20);
  const spr = cowSprite(seed % COATS.length, legs, graze, tail);
  if (flip) { ctx.save(); ctx.translate(x + 24, y + bob); ctx.scale(-1, 1); ctx.drawImage(spr, 0, 0); ctx.restore(); }
  else ctx.drawImage(spr, x, y + bob);
}

// ---------------- pen ----------------
function post(c, x, y, h) {
  P(c, '#3e2a18', x + 1, y + 1, 3, h); // shadow
  P(c, '#6a4428', x, y, 3, h); P(c, '#8a5c34', x, y, 1, h); P(c, '#a8784a', x, y, 3, 1);
}
function rail(c, x, y, w) { P(c, '#8a5c34', x, y, w, 2); P(c, '#b88a58', x, y, w, 1); P(c, '#5a3a20', x, y + 2, w, 1); }

// Static parts of the pen, baked into the terrain: floor, back and side fences, trough and hay.
export function paintDairyPen(c) {
  const { x, y, w, h } = PEN;
  // trampled grass floor with straw
  P(c, '#9aa86a', x + 2, y + 2, w - 2, h - 2);
  let s = 77;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 140; i++) P(c, rnd() < 0.55 ? '#d8bc72' : rnd() < 0.5 ? '#b89a58' : '#8a9a5a', x + 3 + rnd() * (w - 6), y + 4 + rnd() * (h - 7), 2, 1);
  for (let i = 0; i < 8; i++) P(c, '#7a6a48', x + 10 + rnd() * (w - 20), y + 8 + rnd() * (h - 12), 3, 2); // muddy hoofprints
  // back fence + sides (the front rail is drawn in front of the cows, see drawPenFront)
  rail(c, x, y + 1, w + 2); rail(c, x, y + 6, w + 2);
  for (let xx = x; xx <= x + w; xx += 12) post(c, xx, y - 3, 12);
  for (const sx of [x, x + w]) { post(c, sx, y - 3, h + 4); for (let yy = y + 4; yy < y + h; yy += 7) P(c, '#8a5c34', sx, yy, 3, 2); }
  // water trough (left)
  P(c, K, x + 5, y + 18, 16, 8); P(c, '#8a5c34', x + 6, y + 19, 14, 6); P(c, '#b88a58', x + 6, y + 19, 14, 1);
  P(c, '#4a7ab8', x + 7, y + 20, 12, 3); P(c, '#8ec0ea', x + 8, y + 20, 5, 1); P(c, '#6a9ad0', x + 14, y + 21, 3, 1);
  P(c, '#5a3a20', x + 6, y + 25, 2, 2); P(c, '#5a3a20', x + 18, y + 25, 2, 2);
  // hay bales (right), stacked
  const bale = (bx, by) => {
    P(c, K, bx - 1, by - 1, 14, 9); P(c, '#e0c06a', bx, by, 12, 7); P(c, '#f4dc8e', bx, by, 12, 1); P(c, '#b8963e', bx, by + 6, 12, 1);
    for (let k = 1; k < 12; k += 3) P(c, '#c8a450', bx + k, by + 2, 1, 3);
    P(c, '#8a5c34', bx + 3, by, 1, 7); P(c, '#8a5c34', bx + 8, by, 1, 7); // twine
  };
  bale(x + w - 30, y + 18); bale(x + w - 17, y + 18); bale(x + w - 24, y + 10);
  for (let k = 0; k < 9; k++) P(c, '#e8cc78', x + w - 34 + rnd() * 30, y + 26 + rnd() * 2, 2, 1); // loose straw
}

// Front rail and posts, depth-sorted at the pen's front edge so cows stand behind it.
export function drawPenFront(c) {
  const { x, y, w, h } = PEN;
  const fy = y + h - 6;
  rail(c, x, fy, w + 2); rail(c, x, fy + 4, w + 2);
  for (let xx = x; xx <= x + w; xx += 12) post(c, xx, fy - 4, 12);
}
export const PEN_FRONT_Y = PEN.y + PEN.h + 2;

// ---------------- milk stall ----------------
const SIGN_FONT = { M: ['10001', '11011', '10101', '10001', '10001'], I: ['111', '010', '010', '010', '111'],
  L: ['100', '100', '100', '100', '111'], K: ['1001', '1010', '1100', '1010', '1001'] };
function signText(c, text, x, y, col) {
  let cx = x;
  for (const ch of text) {
    const g = SIGN_FONT[ch];
    g.forEach((row, ry) => [...row].forEach((b, rx) => { if (b === '1') P(c, col, cx + rx, y + ry); }));
    cx += g[0].length + 1;
  }
}
// A glass milk bottle, 5x9: cap, neck, white milk, blue label.
export function milkBottle(c, x, y, cap = '#d84a4a') {
  P(c, '#4a5a70', x, y + 2, 5, 7); P(c, '#4a5a70', x + 1, y, 3, 3);
  P(c, cap, x + 1, y, 3, 1); P(c, '#ff9a8a', x + 1, y, 1, 1);
  P(c, '#fbfbf4', x + 2, y + 1, 1, 2);
  P(c, '#fbfbf4', x + 1, y + 3, 3, 5); P(c, '#ffffff', x + 1, y + 3, 1, 4);
  P(c, '#5a8ad8', x + 1, y + 5, 3, 2); P(c, '#fbfbf4', x + 2, y + 5, 1, 1);
}
function churn(c, x, y) {
  P(c, K, x - 1, y - 1, 9, 14); P(c, '#9aa4b0', x, y + 3, 7, 9); P(c, '#c8d2dc', x + 1, y + 3, 2, 9); P(c, '#6a7480', x + 6, y + 3, 1, 9);
  P(c, '#7a8490', x + 1, y, 5, 3); P(c, '#c8d2dc', x + 2, y, 1, 3); P(c, '#5a6470', x, y + 6, 7, 1);
  P(c, K, x - 2, y + 4, 1, 2); P(c, K, x + 8, y + 4, 1, 2); // handles
}

export function drawStall(ctx, o, open, t) {
  const { x, y, w } = o.bounds;
  P(ctx, 'rgba(40,30,20,0.25)', x + 2, y + 25, w, 3);
  // counter: cow-spot painted front with a wooden top board
  P(ctx, K, x - 1, y + 9, w + 2, 17);
  P(ctx, '#f6f2ea', x, y + 12, w, 13);
  for (const [sx, sy, sw, sh] of [[3, 2, 7, 4], [16, 6, 6, 5], [30, 1, 5, 3], [40, 5, 8, 5], [48, 1, 4, 3], [24, 9, 4, 3], [8, 8, 3, 3]])
    { P(ctx, '#8a4a26', x + sx, y + 12 + sy, sw, sh); P(ctx, '#5e3018', x + sx, y + 12 + sy + sh - 1, sw, 1); }
  P(ctx, '#d8d0c6', x, y + 23, w, 2);
  P(ctx, '#8a5c34', x - 1, y + 9, w + 2, 3); P(ctx, '#b88a58', x - 1, y + 9, w + 2, 1); P(ctx, '#5a3a20', x - 1, y + 12, w + 2, 1);
  // posts + scalloped striped awning
  P(ctx, '#6a4428', x + 1, y - 12, 2, 22); P(ctx, '#6a4428', x + w - 3, y - 12, 2, 22);
  P(ctx, K, x - 4, y - 17, w + 8, 1);
  for (let i = 0; i < w + 8; i++) {
    const stripe = Math.floor(i / 6) % 2, drop = (i % 6) < 3 ? 1 : 0;
    P(ctx, stripe ? '#f6f6f0' : '#4f86d8', x - 4 + i, y - 16, 1, 6 + drop);
    P(ctx, K, x - 4 + i, y - 10 + drop, 1, 1);
  }
  P(ctx, '#ffffff', x - 4, y - 16, w + 8, 1);
  // "MILK" signboard on the awning, with a bottle either side
  const sx = x + w / 2 - 18;
  P(ctx, K, sx - 1, y - 27, 38, 11); P(ctx, '#c89a5e', sx, y - 26, 36, 9); P(ctx, '#e0b878', sx, y - 26, 36, 1);
  signText(ctx, 'MILK', sx + 9, y - 24, '#3a5aa8');
  P(ctx, '#6a4428', sx + 5, y - 17, 1, 2); P(ctx, '#6a4428', sx + 30, y - 17, 1, 2);
  milkBottle(ctx, sx + 2, y - 26, '#4f86d8'); milkBottle(ctx, sx + 29, y - 26, '#4f86d8');
  if (open) { // bottles lined up on the counter, a crate, and churns beside the stall
    for (let i = 0; i < 5; i++) milkBottle(ctx, x + 6 + i * 7, y, i % 2 ? '#4f86d8' : '#d84a4a');
    P(ctx, K, x + w - 15, y + 2, 12, 8); P(ctx, '#a8784a', x + w - 14, y + 3, 10, 6); P(ctx, '#8a5c34', x + w - 14, y + 5, 10, 1);
    milkBottle(ctx, x + w - 14, y - 4); milkBottle(ctx, x + w - 9, y - 4, '#4f86d8');
  } else { // closed: a little board hanging from the awning
    P(ctx, '#6a4428', x + w / 2 - 1, y - 9, 1, 3); P(ctx, '#6a4428', x + w / 2 + 6, y - 9, 1, 3);
    P(ctx, K, x + w / 2 - 4, y - 6, 14, 7); P(ctx, '#a8784a', x + w / 2 - 3, y - 5, 12, 5);
    P(ctx, '#5a3a20', x + w / 2 - 1, y - 3, 8, 1);
  }
  churn(ctx, x + w + 3, y + 13); churn(ctx, x + w + 12, y + 15);
}
