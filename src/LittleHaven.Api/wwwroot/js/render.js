// Procedural pixel-art renderer for Willowmere. All geometry comes from GET /api/world.
import { ICONS, drawText, textWidth } from './sprites.js';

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
      ctx.fillStyle = C.forest; ctx.fillRect(x, y, w, h);
      for (let i = 0; i < 700; i++) {
        ctx.fillStyle = r() < 0.6 ? C.forestDark : '#6a9c4a';
        ctx.fillRect(x + Math.floor(r() * w), y + Math.floor(r() * h), 1, 1 + Math.floor(r() * 2));
      }
      // ferns & mushrooms
      for (let i = 0; i < 26; i++) {
        const fx = x + 8 + Math.floor(r() * (w - 16)), fy = y + 24 + Math.floor(r() * (h - 30));
        if (r() < 0.8) { ctx.fillStyle = '#3f6e2e'; ctx.fillRect(fx, fy, 1, 3); ctx.fillRect(fx - 1, fy + 1, 1, 1); ctx.fillRect(fx + 1, fy + 1, 1, 1); }
        else { ctx.fillStyle = '#e0dccc'; ctx.fillRect(fx, fy + 1, 1, 2); ctx.fillStyle = '#c8503a'; ctx.fillRect(fx - 1, fy, 3, 1); }
      }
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
      ctx.fillStyle = '#9c6c44'; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#8a5c38';
      for (let yy = y + 2; yy < y + h; yy += 4) ctx.fillRect(x + 2, yy, w - 4, 1);
      // fence
      ctx.fillStyle = '#8a6040';
      ctx.fillRect(x - 2, y - 2, w + 4, 1); ctx.fillRect(x - 2, y + h + 1, w + 4, 1);
      for (let xx = x - 2; xx <= x + w + 2; xx += 12) { ctx.fillStyle = '#6a4428'; ctx.fillRect(xx, y - 4, 2, 4); ctx.fillRect(xx, y + h - 1, 2, 4); }
    } else if (z.kind === 'meadow') {
      ctx.fillStyle = '#8cbf5a'; ctx.fillRect(x, y, w, h);
      for (let i = 0; i < 160; i++) {
        ctx.fillStyle = ['#f7f0d8', '#f7d35a', '#e87aa8', '#a0d070'][Math.floor(r() * 4)];
        ctx.fillRect(x + Math.floor(r() * w), y + 2 + Math.floor(r() * (h - 2)), 1, 1);
      }
    }
  }
  // dense forest edge along the top
  for (let xx = -8; xx < c.width + 8; xx += 14) {
    const yy = 6 + Math.floor(r() * 5);
    blob(ctx, xx, yy, 11, '#3a6a2c');
    blob(ctx, xx - 2, yy - 2, 7, '#4c7f38');
    blob(ctx, xx - 3, yy - 4, 3, '#5f9444');
  }
  // cow pens
  for (const px of [196, 360]) fence(ctx, px, 446, 84, 30);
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

export function drawTree(ctx, o, status, progress, t, life = 1) {
  const x = o.x, y = o.y;
  if (status === 'mature') {
    drawShadow(ctx, x, y, 18);
    ctx.fillStyle = C.trunkDark; ctx.fillRect(x - 3, y - 12, 6, 12);
    ctx.fillStyle = C.trunk; ctx.fillRect(x - 2, y - 12, 3, 12);
    const sway = Math.round(Math.sin(t * 1.3 + x) * 1.4 * life);
    blob(ctx, x + sway, y - 20, 11, '#386a2a');
    blob(ctx, x + sway - 1, y - 22, 9, C.leaf);
    blob(ctx, x + sway - 3, y - 25, 5, C.leafMid);
    blob(ctx, x + sway - 4, y - 27, 2, C.leafLight);
  } else if (status === 'empty') {
    ctx.fillStyle = '#6a4a2c'; ctx.fillRect(x - 4, y - 4, 8, 3);
    ctx.fillStyle = '#8a6440'; ctx.fillRect(x - 3, y - 5, 6, 2);
    ctx.fillStyle = '#c9a77a'; ctx.fillRect(x - 2, y - 5, 4, 1);
  } else if (status === 'planted') {
    ctx.fillStyle = C.soilDark; ctx.fillRect(x - 5, y - 4, 10, 4);
    ctx.fillStyle = '#c89b5a'; ctx.fillRect(x - 1, y - 5, 2, 2);
  } else {
    // growing sapling: height grows with progress
    ctx.fillStyle = C.soilWet; ctx.fillRect(x - 5, y - 4, 10, 4);
    const hgt = 4 + Math.floor(progress * 10);
    ctx.fillStyle = '#5a7a2c'; ctx.fillRect(x, y - 4 - hgt, 1, hgt);
    blob(ctx, x - 2, y - 4 - hgt, 2, C.leafMid);
    blob(ctx, x + 2, y - 3 - hgt, 2, C.leaf);
    if (progress > 0.5) blob(ctx, x, y - 6 - hgt, 3, C.leafMid);
  }
}

export function drawStone(ctx, o, available) {
  const x = o.x, y = o.y;
  if (available) {
    drawShadow(ctx, x, y, 16);
    blob(ctx, x, y - 6, 7, '#5f656b');
    blob(ctx, x - 1, y - 7, 6, '#9aa0a6');
    blob(ctx, x - 3, y - 9, 3, '#c9ced2');
    ctx.fillStyle = '#6f757b'; ctx.fillRect(x + 1, y - 6, 3, 1); ctx.fillRect(x + 2, y - 5, 1, 2);
  } else {
    ctx.fillStyle = '#8a9096'; ctx.fillRect(x - 5, y - 3, 3, 2); ctx.fillRect(x + 2, y - 2, 3, 2); ctx.fillRect(x - 1, y - 4, 2, 2);
  }
}

const PETALS = ['#e87aa8', '#f7d35a', '#b28ae0', '#f4f0f0', '#f08a5a', '#e87aa8'];
export function drawFlowerPatch(ctx, o, status, progress, t, idx, life = 1) {
  const x = o.x, y = o.y;
  ctx.fillStyle = status === 'growing' || status === 'planted' ? C.soilWet : '#7a5a38';
  if (status === 'planted') ctx.fillStyle = C.soilDark;
  ctx.fillRect(x - 7, y - 4, 14, 5);
  ctx.fillStyle = '#5e8a3a'; ctx.fillRect(x - 7, y - 4, 14, 1);
  const spots = [[-4, 0], [0, -2], [4, 0], [-2, 2], [3, 2]];
  if (status === 'mature') {
    spots.forEach(([dx, dy], i) => {
      const sx = x + dx, sy = y - 5 + dy + Math.round(Math.sin(t * 2 + i + x) * 0.9 * life);
      ctx.fillStyle = '#4f8a3a'; ctx.fillRect(sx, sy, 1, 5);
      ctx.fillStyle = PETALS[(i + idx) % PETALS.length];
      ctx.fillRect(sx - 1, sy - 1, 3, 1); ctx.fillRect(sx, sy - 2, 1, 3);
      ctx.fillStyle = '#f7d35a'; ctx.fillRect(sx, sy - 1, 1, 1);
    });
  } else if (status === 'planted') {
    ctx.fillStyle = '#e0b878'; ctx.fillRect(x - 3, y - 3, 1, 1); ctx.fillRect(x + 2, y - 2, 1, 1); ctx.fillRect(x, y - 3, 1, 1);
  } else if (status === 'growing') {
    const hgt = 1 + Math.floor(progress * 4);
    spots.slice(0, 3).forEach(([dx]) => { ctx.fillStyle = '#6fae4f'; ctx.fillRect(x + dx, y - 3 - hgt, 1, hgt); ctx.fillRect(x + dx - 1, y - 3 - hgt, 1, 1); });
  }
}

export function drawCrop(ctx, o, plot, progress) {
  const x = o.x - 8, y = o.y - 14;
  ctx.fillStyle = plot.status === 'empty' ? '#7a4e2e' : (plot.wateredAt ? C.soilWet : C.soilDark);
  ctx.fillRect(x, y, 16, 16);
  ctx.fillStyle = 'rgba(0,0,0,0.15)';
  for (let r = 3; r < 16; r += 5) ctx.fillRect(x + 1, y + r, 14, 1);
  ctx.fillStyle = '#5a3820'; ctx.fillRect(x, y + 15, 16, 1);
  if (plot.status === 'empty') return;
  const cx = x + 8, cy = y + 11;
  if (plot.status === 'planted') {
    ctx.fillStyle = '#c4a071'; ctx.fillRect(cx - 3, cy, 2, 1); ctx.fillRect(cx + 1, cy - 1, 2, 1);
    return;
  }
  const stage = plot.status === 'mature' ? 3 : progress < 0.33 ? 0 : progress < 0.75 ? 1 : 2;
  if (plot.cropType === 'carrot') {
    ctx.fillStyle = '#4f9a3a';
    const h = [2, 4, 6, 7][stage];
    ctx.fillRect(cx, cy - h, 1, h); ctx.fillRect(cx - 2, cy - h + 1, 1, h - 1); ctx.fillRect(cx + 2, cy - h + 1, 1, h - 1);
    ctx.fillStyle = '#7cc45a'; ctx.fillRect(cx - 1, cy - h, 1, 2); ctx.fillRect(cx + 1, cy - h, 1, 2);
    if (stage >= 2) { ctx.fillStyle = '#e8812f'; ctx.fillRect(cx - 2, cy, 5, 2); }
    if (stage === 3) { ctx.fillStyle = '#f7a85a'; ctx.fillRect(cx - 1, cy, 2, 1); }
  } else {
    const r = [2, 3, 4, 5][stage];
    blob(ctx, cx, cy - r, r, '#3f7a32');
    blob(ctx, cx - 1, cy - r - 1, Math.max(1, r - 2), '#6fae4f');
    if (stage >= 2) {
      ctx.fillStyle = stage === 3 ? '#d8404a' : '#f0f0d0';
      ctx.fillRect(cx - 3, cy - 2, 2, 2); ctx.fillRect(cx + 2, cy - 4, 2, 2); ctx.fillRect(cx, cy - 1, 2, 2);
      if (stage === 3) { ctx.fillStyle = '#ffd0a0'; ctx.fillRect(cx - 3, cy - 2, 1, 1); ctx.fillRect(cx + 2, cy - 4, 1, 1); }
    }
  }
}

const BUILD_STYLE = {
  house: { wall: '#ead6aa', timber: '#8a5a32', roof: '#b0503a', roofDark: '#8a3a2a', door: '#7a4a2a' },
  shop: { wall: '#f0dcb0', timber: '#7a5a3a', roof: '#3f7a6a', roofDark: '#2f5c50', door: '#6a4a2a' },
  bakery: { wall: '#f2d9b0', timber: '#9a6a3a', roof: '#c06a3a', roofDark: '#9a4e2a', door: '#7a4a2a' },
  museum: { wall: '#ddd6c6', timber: '#a8a090', roof: '#6a6a8a', roofDark: '#4e4e6a', door: '#5a4a6a' },
  flower_shop: { wall: '#f6e2e6', timber: '#a07a8a', roof: '#8a5aa0', roofDark: '#6a4080', door: '#6a4a5a' },
};

export function drawBuilding(ctx, o, kind, repaired, t) {
  const { x, y, w, h } = o.bounds;
  const base = BUILD_STYLE[kind];
  const st = repaired ? base : Object.fromEntries(Object.entries(base).map(([k, v]) => [k, dim(v)]));
  const roofH = 28, wallTop = y + roofH - 4;
  // shadow
  ctx.fillStyle = 'rgba(40,30,20,0.22)'; ctx.fillRect(x + 3, y + h - 2, w, 4);
  // walls
  ctx.fillStyle = C.outline; ctx.fillRect(x - 1, wallTop - 1, w + 2, y + h - wallTop + 2);
  ctx.fillStyle = st.wall; ctx.fillRect(x, wallTop, w, y + h - wallTop);
  if (kind === 'museum') {
    ctx.fillStyle = repaired ? '#f2eee4' : dim('#f2eee4');
    for (let i = 0; i < 5; i++) { const px = x + 6 + i * ((w - 18) / 4); ctx.fillRect(px, wallTop + 4, 6, y + h - wallTop - 6); }
    ctx.fillStyle = st.timber; ctx.fillRect(x, y + h - 3, w, 3);
  } else {
    ctx.fillStyle = st.timber;
    ctx.fillRect(x, wallTop, w, 2); ctx.fillRect(x, y + h - 2, w, 2);
    ctx.fillRect(x, wallTop, 2, y + h - wallTop); ctx.fillRect(x + w - 2, wallTop, 2, y + h - wallTop);
    if (kind === 'house' || kind === 'bakery') { ctx.fillRect(x + w / 2 - 18, wallTop, 2, y + h - wallTop); ctx.fillRect(x + w / 2 + 16, wallTop, 2, y + h - wallTop); }
  }
  // roof (trapezoid with shingle rows)
  for (let i = 0; i < roofH; i++) {
    const inset = Math.round((roofH - i) * 0.55);
    ctx.fillStyle = i === 0 ? C.outline : (Math.floor(i / 4) % 2 ? st.roofDark : st.roof);
    ctx.fillRect(x - 5 + inset, y + i, w + 10 - inset * 2, 1);
  }
  ctx.fillStyle = C.outline; ctx.fillRect(x - 5, y + roofH - 1, w + 10, 1);
  if (kind === 'museum') { // pediment
    ctx.fillStyle = repaired ? '#e8e2d2' : dim('#e8e2d2');
    for (let i = 0; i < 10; i++) ctx.fillRect(x + w / 2 - i * 2, y + 6 + i, i * 4, 1);
  }
  if (kind === 'bakery') { // chimney
    ctx.fillStyle = C.outline; ctx.fillRect(x + w - 26, y - 4, 10, 14);
    ctx.fillStyle = repaired ? '#a85a3a' : dim('#a85a3a'); ctx.fillRect(x + w - 25, y - 3, 8, 12);
  }
  // door
  const dx = Math.round(x + w / 2 - 8), dy = y + h - 22;
  ctx.fillStyle = C.outline; ctx.fillRect(dx - 1, dy - 1, 18, 23);
  ctx.fillStyle = st.door; ctx.fillRect(dx, dy, 16, 22);
  ctx.fillStyle = repaired ? '#9a6a3a' : dim('#9a6a3a'); ctx.fillRect(dx + 2, dy + 2, 5, 18); ctx.fillRect(dx + 9, dy + 2, 5, 18);
  ctx.fillStyle = '#f2c443'; ctx.fillRect(dx + 12, dy + 11, 1, 2);
  // windows
  const winY = wallTop + 7;
  for (const wx of [x + 10, x + w - 26]) {
    ctx.fillStyle = C.outline; ctx.fillRect(wx - 1, winY - 1, 18, 14);
    const lit = repaired || kind === 'house' || kind === 'shop';
    ctx.fillStyle = lit ? '#ffd77a' : '#3e3e4c'; ctx.fillRect(wx, winY, 16, 12);
    if (lit) { ctx.fillStyle = '#fff1b8'; ctx.fillRect(wx + 1, winY + 1, 6, 4); }
    ctx.fillStyle = st.timber; ctx.fillRect(wx + 7, winY, 2, 12); ctx.fillRect(wx, winY + 5, 16, 2);
    if (kind === 'flower_shop') { // flower boxes
      ctx.fillStyle = '#7a4a2a'; ctx.fillRect(wx - 1, winY + 12, 18, 3);
      for (let i = 0; i < 6; i++) { ctx.fillStyle = repaired ? PETALS[i] : '#7a6a4a'; ctx.fillRect(wx + i * 3, winY + 10, 2, 2); }
    }
    if (!repaired && kind !== 'house' && kind !== 'shop') {
      ctx.fillStyle = '#8a6a48';
      for (let i = 0; i < 16; i++) { ctx.fillRect(wx + i, winY + Math.floor(i * 0.7), 1, 2); ctx.fillRect(wx + i, winY + 11 - Math.floor(i * 0.7), 1, 2); }
    }
  }
  if (kind === 'shop') { // striped awning + coin sign
    for (let i = 0; i < w + 4; i++) { ctx.fillStyle = Math.floor(i / 6) % 2 ? '#f6ecd8' : '#c84a3a'; ctx.fillRect(x - 2 + i, wallTop - 1, 1, 6 + ((i % 6) < 3 ? 1 : 0)); }
    ctx.fillStyle = C.outline; ctx.fillRect(x + w / 2 - 7, dy - 13, 14, 11);
    ctx.fillStyle = '#e8d0a0'; ctx.fillRect(x + w / 2 - 6, dy - 12, 12, 9);
    ctx.drawImage(ICONS.coin, Math.round(x + w / 2 - 4), dy - 12);
  }
  if (kind === 'bakery' || kind === 'flower_shop' || kind === 'museum') {
    const icon = kind === 'bakery' ? 'wood' : kind === 'flower_shop' ? 'flower' : 'stone';
    ctx.fillStyle = C.outline; ctx.fillRect(x + w / 2 - 7, dy - 13, 14, 11);
    ctx.fillStyle = repaired ? '#e8d0a0' : '#9a9080'; ctx.fillRect(x + w / 2 - 6, dy - 12, 12, 9);
    if (kind === 'bakery') { // little loaf
      ctx.fillStyle = repaired ? '#c8823a' : '#8a7a62'; ctx.fillRect(x + w / 2 - 4, dy - 9, 8, 4); ctx.fillRect(x + w / 2 - 3, dy - 10, 6, 1);
    } else ctx.drawImage(ICONS[icon], Math.round(x + w / 2 - 4), dy - 12);
  }
  if (!repaired && kind !== 'house' && kind !== 'shop') {
    // roof hole + boarded door + cracks
    ctx.fillStyle = '#2a2420'; ctx.fillRect(x + w * 0.3, y + 10, 14, 6); ctx.fillRect(x + w * 0.3 + 3, y + 8, 8, 10);
    ctx.fillStyle = '#9a7a52';
    for (let i = 0; i < 18; i++) { ctx.fillRect(dx - 1 + i, dy + 4 + Math.floor(i * 0.8), 1, 2); ctx.fillRect(dx - 1 + i, dy + 18 - Math.floor(i * 0.8), 1, 2); }
    ctx.fillStyle = 'rgba(40,30,20,0.5)';
    ctx.fillRect(x + 6, wallTop + 22, 1, 4); ctx.fillRect(x + 7, wallTop + 25, 1, 3); ctx.fillRect(x + w - 10, wallTop + 4, 1, 5);
  }
  // lantern by the door
  const lx = dx + 20, ly = dy + 2;
  ctx.fillStyle = C.outline; ctx.fillRect(lx, ly, 4, 6);
  const glowing = repaired || kind === 'house' || kind === 'shop';
  ctx.fillStyle = glowing ? '#ffd77a' : '#5a5448'; ctx.fillRect(lx + 1, ly + 1, 2, 4);
  if (glowing) {
    const a = 0.16 + Math.sin(t * 1.5 + x) * 0.03;
    const g = ctx.createRadialGradient(lx + 2, ly + 3, 1, lx + 2, ly + 3, 18);
    g.addColorStop(0, `rgba(255,215,120,${a})`); g.addColorStop(1, 'rgba(255,215,120,0)');
    ctx.fillStyle = g; ctx.fillRect(lx - 18, ly - 15, 40, 40);
  }
}

export function drawHeartwood(ctx, o, stage, t, pulse, life = 1) {
  const cx = o.x, base = 306;
  if (stage >= 3 || pulse > 0) {
    const a = (stage >= 3 ? 0.18 : 0) + pulse * 0.25;
    const g = ctx.createRadialGradient(cx, base - 50, 10, cx, base - 50, 90);
    g.addColorStop(0, `rgba(255,230,160,${a})`); g.addColorStop(1, 'rgba(255,230,160,0)');
    ctx.fillStyle = g; ctx.fillRect(cx - 100, base - 150, 200, 180);
  }
  ctx.fillStyle = 'rgba(40,30,20,0.25)'; ctx.fillRect(cx - 34, base - 2, 68, 6);
  // roots + trunk
  const bark = stage === 0 ? '#6e6458' : '#7a4e2c', barkDark = stage === 0 ? '#524a40' : '#5a3820';
  ctx.fillStyle = barkDark;
  ctx.fillRect(cx - 26, base - 4, 52, 4); ctx.fillRect(cx - 20, base - 8, 40, 4);
  ctx.fillRect(cx - 12, base - 56, 24, 52);
  ctx.fillStyle = bark;
  ctx.fillRect(cx - 9, base - 56, 10, 50); ctx.fillRect(cx - 18, base - 7, 14, 3); ctx.fillRect(cx + 6, base - 6, 12, 2);
  ctx.fillStyle = barkDark; ctx.fillRect(cx - 4, base - 40, 2, 10); ctx.fillRect(cx + 4, base - 30, 2, 8);
  // branches
  ctx.fillStyle = barkDark;
  const branch = (x0, y0, dx, dy, n) => { for (let i = 0; i < n; i++) ctx.fillRect(Math.round(x0 + dx * i), Math.round(y0 + dy * i), 3, 3); };
  branch(cx - 8, base - 54, -2.2, -1.2, 14); branch(cx + 6, base - 54, 2.2, -1.2, 14);
  branch(cx - 2, base - 56, -0.6, -2, 12); branch(cx + 2, base - 56, 0.8, -2, 11);
  const sway = Math.round(Math.sin(t * 0.8) * 1.6 * life);
  const clumps = [[-34, -72, 14], [34, -72, 14], [-14, -88, 16], [16, -86, 16], [0, -70, 18], [-44, -58, 10], [44, -58, 10], [0, -98, 12]];
  if (stage === 0) {
    for (const [dx, dy, r] of clumps.slice(0, 4)) blob(ctx, cx + dx + sway, base + dy, Math.round(r * 0.4), '#8a7e68');
  } else {
    const n = stage === 1 ? 5 : clumps.length;
    const scale = stage === 1 ? 0.65 : 1;
    for (const [dx, dy, r] of clumps.slice(0, n)) blob(ctx, cx + dx + sway, base + dy + 2, Math.round(r * scale) + 1, '#335f26');
    for (const [dx, dy, r] of clumps.slice(0, n)) blob(ctx, cx + dx + sway, base + dy, Math.round(r * scale), stage === 1 ? '#7a9a4a' : C.leaf);
    for (const [dx, dy, r] of clumps.slice(0, n)) blob(ctx, cx + dx + sway - 3, base + dy - 4, Math.round(r * scale * 0.45), stage === 1 ? '#94b45e' : C.leafMid);
    if (stage >= 3) {
      const rr = rng(3);
      for (let i = 0; i < 70; i++) {
        const a = rr() * Math.PI * 2, d = rr() * 48;
        const px = cx + Math.cos(a) * d * 1.2 + sway, py = base - 78 + Math.sin(a) * d * 0.55;
        ctx.fillStyle = rr() < 0.7 ? '#f4a6c0' : '#fff0f5';
        ctx.fillRect(Math.round(px), Math.round(py), 2, 2);
      }
    }
  }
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
