// Forest wildlife and ambience (butterflies, dragonflies over the ponds, fish jumps, a rabbit, a squirrel,
// ground birds, fireflies). Client-side only, purely visual. Fixed-size entity pools, no per-frame allocation
// beyond a few tiny temporaries.

const Y0 = 22, Y1 = 110;               // walkable band for ground critters (world y)
const FLOWERS = [[464, 50], [512, 50], [560, 50], [464, 92], [512, 92], [560, 92]];
const MEADOW_SPOTS = [[300, 80], [100, 70], [380, 100], [200, 40], [600, 40], [250, 100]];
const OUT = '#1e2e16';

let S = null;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const R = (ctx, c, x, y, w = 1, h = 1) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };

function init(G) {
  const ponds = G.world.zones.filter(z => z.kind === 'pond').map(z => z.area);
  const solids = G.world.solids.filter(s => s.y < 120 && s.y >= 16 && s.w < 100);
  const s = { ponds, solids, t: 0 };
  const WINGS = [['#ffb347', '#ff7a1a'], ['#7ec8ff', '#3a86d8'], ['#fff6a8', '#f2d13c'], ['#ff9ec8', '#e0569a'], ['#f4f2ff', '#bcb8e0'], ['#c9a0ff', '#8a5ad8']];
  s.fly = [];
  for (let i = 0; i < 8; i++) {
    const home = i < 5 ? pick(FLOWERS) : pick(MEADOW_SPOTS);
    s.fly.push({ x: home[0] + rnd(-20, 20), y: home[1] + rnd(-20, 5), hx: home[0], hy: home[1], tx: home[0], ty: home[1], w: pick(WINGS), ph: rnd(0, 9), wait: rnd(0, 2), sp: rnd(14, 24) });
  }
  s.drag = ponds.map((p, i) => ({ x: p.x + p.w / 2, y: p.y + p.h / 2, tx: p.x + p.w / 2, ty: p.y + p.h / 2, p, wait: rnd(0, 2), ph: i, col: i === 1 ? '#e05a4a' : '#3ad0d8' }));
  s.fish = { wait: rnd(2, 4), on: false, t: 0, x: 0, y: 0, p: null, rings: [{ x: 0, y: 0, a: 0 }, { x: 0, y: 0, a: 0 }, { x: 0, y: 0, a: 0 }] };
  s.rabbit = { x: 0, y: 0, tx: 0, ty: 0, mode: 'away', wait: rnd(2, 5), hop: 0, dir: 1, flee: false, z: 0 };
  s.squirrel = { x: 0, y: 0, tx: 0, ty: 0, mode: 'away', wait: rnd(6, 12), dir: 1, flee: false, ph: 0 };
  s.birds = [{ mode: 'away', wait: rnd(3, 7), x: 0, y: 0, gx: 0, gy: 0, dir: 1, ph: 0, peck: 0, pt: 0 }, { mode: 'away', wait: rnd(10, 16), x: 0, y: 0, gx: 0, gy: 0, dir: 1, ph: 0, peck: 0, pt: 0 }];
  s.motes = [];
  for (let i = 0; i < 14; i++) s.motes.push({ x: rnd(8, 632), y: rnd(18, i < 10 ? 44 : 100), ph: rnd(0, 6.28), sp: rnd(0.4, 1), dx: rnd(-1, 1), dy: rnd(-1, 1) });
  s.rabbitPlace = null;
  return s;
}

// Open ground test for ground critters (feet point).
function open(x, y) {
  if (x < 6 || x > 634 || y < Y0 || y > Y1) return false;
  for (const p of S.ponds) if (x > p.x - 4 && x < p.x + p.w + 4 && y > p.y - 3 && y < p.y + p.h + 6) return false;
  for (const o of S.solids) if (x > o.x - 4 && x < o.x + o.w + 4 && y > o.y - 3 && y < o.y + o.h + 4) return false;
  return true;
}
function randOpen(G, near, rmin, rmax, avoid) {
  for (let i = 0; i < 12; i++) {
    let x, y;
    if (near) { const a = rnd(0, 6.283), d = rnd(rmin, rmax); x = near.x + Math.cos(a) * d; y = near.y + Math.sin(a) * d * 0.7; }
    else { x = rnd(10, 630); y = rnd(Y0 + 4, Y1 - 2); }
    if (open(x, y) && !(avoid && dist(x, y, avoid.x, avoid.y) < 36)) return [x, y];
  }
  return null;
}

// Move an entity toward (tx,ty) by step; returns true on arrival, false if blocked/still travelling, null when blocked.
function stepTo(e, step) {
  const dx = e.tx - e.x, dy = e.ty - e.y, d = Math.hypot(dx, dy);
  if (d <= step) { e.x = e.tx; e.y = e.ty; return true; }
  const nx = e.x + dx / d * step, ny = e.y + dy / d * step;
  if (!open(nx, ny)) return null;
  e.x = nx; e.y = ny;
  if (Math.abs(dx) > 0.5) e.dir = dx > 0 ? 1 : -1;
  return false;
}
function fleeTarget(e, pl) {
  const dx = e.x - pl.x, dy = e.y - pl.y, d = Math.hypot(dx, dy) || 1;
  for (let k = 0; k < 6; k++) {
    const a = rnd(-0.9, 0.9), c = Math.cos(a), s = Math.sin(a);
    const ux = (dx / d) * c - (dy / d) * s, uy = (dx / d) * s + (dy / d) * c;
    const len = rnd(35, 60), x = e.x + ux * len, y = e.y + uy * len * 0.8;
    if (open(x, y)) { e.tx = x; e.ty = y; return true; }
  }
  return false;
}

function updGround(e, dt, G, pl, hopper) {
  const near = dist(e.x, e.y, pl.x, pl.y) < 30 && G.mode === 'play';
  if (e.mode === 'away') {
    e.wait -= dt;
    if (e.wait <= 0) {
      const p = randOpen(G, null, 0, 0, pl);
      if (p) { e.x = p[0]; e.y = p[1]; e.mode = 'idle'; e.wait = rnd(1, 3); e.life = rnd(25, 50); e.hop = 0; e.z = 0; e.flee = false; }
      else e.wait = 3;
    }
    return;
  }
  e.life -= dt;
  if (near && !e.flee) { if (fleeTarget(e, pl)) { e.flee = true; e.mode = 'move'; e.hop = 0; } }
  if (e.mode === 'idle') {
    e.wait -= dt;
    if (e.wait <= 0) {
      if (e.life < 0) { e.mode = 'leave'; e.tx = e.x < 320 ? -10 : 650; e.ty = e.y; return; }
      const p = randOpen(G, e, 12, hopper ? 40 : 55, pl);
      if (p) { e.tx = p[0]; e.ty = p[1]; e.mode = 'move'; e.hop = 0; } else e.wait = 1;
    }
  } else if (e.mode === 'move' || e.mode === 'leave') {
    const sp = e.flee ? (hopper ? 70 : 90) : (hopper ? 26 : 48);
    if (e.mode === 'leave') { e.x += (e.tx > e.x ? 1 : -1) * sp * 0.6 * dt; e.dir = e.tx > e.x ? 1 : -1; if (e.x < -6 || e.x > 646) { e.mode = 'away'; e.wait = rnd(8, 18); } }
    else {
      const r = stepTo(e, sp * dt);
      if (r !== false) { e.mode = 'idle'; e.flee = false; e.wait = r === null ? 0.5 : (hopper ? rnd(1.5, 4) : rnd(0.8, 2.5)); }
    }
    e.hop += dt * (e.flee ? 9 : (hopper ? 5 : 12));
    e.z = hopper ? Math.abs(Math.sin(e.hop)) * (e.flee ? 4 : 3) : 0;
  }
  if (e.mode === 'idle') e.z = 0;
}

export function updateForestLife(dt, G) {
  if (!G || !G.world || !G.world.zones) return;
  if (!S) S = init(G);
  dt = Math.min(dt, 0.05);
  S.t += dt;
  const pl = G.player || { x: -99, y: -99 }, play = G.mode === 'play';

  // butterflies
  for (const b of S.fly) {
    b.ph += dt * 14;
    b.wait -= dt;
    const dx = b.tx - b.x, dy = b.ty - b.y, d = Math.hypot(dx, dy);
    if (d < 2 || b.wait <= 0) {
      if (d < 2) b.wait = rnd(0.3, 1.5); // hover (flutter in place) briefly
      if (b.wait <= 0 || d < 2) { b.tx = b.hx + rnd(-22, 22); b.ty = Math.max(20, Math.min(108, b.hy + rnd(-18, 8))); b.wait = rnd(1.5, 3.5); }
    }
    const sp = b.sp * dt;
    b.x += dx / (d || 1) * sp + Math.sin(S.t * 3 + b.ph * 0.1) * 6 * dt;
    b.y += dy / (d || 1) * sp + Math.cos(S.t * 4.3 + b.ph * 0.07) * 8 * dt;
    if (dist(b.x, b.y, pl.x, pl.y) < 18 && play) { b.x += (b.x - pl.x) * dt * 2; b.y += (b.y - pl.y) * dt * 2; }
  }
  // dragonflies
  for (const g of S.drag) {
    g.wait -= dt;
    const dx = g.tx - g.x, dy = g.ty - g.y, d = Math.hypot(dx, dy);
    if (d < 1.5) { if (g.wait <= 0) { g.tx = g.p.x + rnd(-4, g.p.w + 4); g.ty = g.p.y + rnd(-2, g.p.h); g.wait = rnd(0.4, 1.6); } }
    else { const sp = 70 * dt; g.x += dx / d * Math.min(sp, d); g.y += dy / d * Math.min(sp, d); g.dir = dx > 0 ? 1 : -1; }
    g.y = Math.max(19, g.y);
  }
  // fish
  const f = S.fish;
  for (const r of f.rings) if (r.a > 0) r.a -= dt * 1.1;
  if (!f.on) {
    f.wait -= dt;
    if (f.wait <= 0) {
      f.p = pick(S.ponds); f.x = f.p.x + rnd(8, f.p.w - 8); f.y = f.p.y + rnd(8, f.p.h - 6);
      f.on = true; f.t = 0;
    }
  } else {
    f.t += dt;
    if (f.t > 0.55) {
      f.on = false; f.wait = rnd(5, 10);
      const r = f.rings.find(q => q.a <= 0) || f.rings[0]; r.x = f.x; r.y = f.y; r.a = 1;
    }
  }
  // ground critters
  updGround(S.rabbit, dt, G, pl, true);
  updGround(S.squirrel, dt, G, pl, false);
  if (play === false && S.squirrel.mode !== 'away') { /* keep calm on title: squirrel just idles */ }
  // birds
  for (const b of S.birds) {
    const near = dist(b.x, b.y, pl.x, pl.y) < 30 && play;
    if (b.mode === 'away') {
      b.wait -= dt;
      if (b.wait <= 0) {
        const p = randOpen(G, null, 0, 0, pl);
        if (p) { b.gx = p[0]; b.gy = p[1]; b.dir = Math.random() < 0.5 ? 1 : -1; b.x = b.dir > 0 ? -8 : 648; b.y = rnd(10, 60); b.mode = 'in'; b.ph = 0; b.pt = rnd(4, 8); }
        else b.wait = 3;
      }
    } else if (b.mode === 'in') {
      b.ph += dt * 22;
      const dx = b.gx - b.x, dy = b.gy - b.y, d = Math.hypot(dx, dy), sp = 75 * dt;
      if (d <= sp) { b.x = b.gx; b.y = b.gy; b.mode = 'ground'; b.peck = 0; } else { b.x += dx / d * sp; b.y += dy / d * sp; b.dir = dx > 0 ? 1 : -1; }
    } else if (b.mode === 'ground') {
      b.pt -= dt; b.peck += dt;
      if (b.pt <= 0 || near) { b.mode = 'out'; b.ph = 0; b.vx = (b.x < 320 ? -1 : 1) * rnd(60, 80); b.vy = -rnd(30, 50); b.dir = b.vx > 0 ? 1 : -1; }
    } else if (b.mode === 'out') {
      b.ph += dt * 22; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.x < -10 || b.x > 650 || b.y < -10) { b.mode = 'away'; b.wait = rnd(10, 22); }
    }
  }
  // fireflies
  for (const m of S.motes) {
    m.ph += dt * m.sp;
    m.x += (Math.sin(m.ph * 1.3 + m.dx * 5) * 3 + m.dx * 1.5) * dt;
    m.y += (Math.cos(m.ph * 1.7 + m.dy * 5) * 2.5 + m.dy * 1) * dt;
    if (m.x < 4) m.x = 636; else if (m.x > 636) m.x = 4;
    if (m.y < 17) m.y = 17; else if (m.y > 104) m.y = 104;
  }
}

function drawButterfly(ctx, b) {
  const open_ = Math.sin(b.ph) > -0.2; // wings open / closed
  const x = Math.round(b.x), y = Math.round(b.y);
  R(ctx, 'rgba(30,40,20,0.18)', x, y + 5, 2, 1);
  if (open_) { R(ctx, b.w[1], x - 2, y - 1, 2, 3); R(ctx, b.w[1], x + 1, y - 1, 2, 3); R(ctx, b.w[0], x - 2, y - 1, 2, 1); R(ctx, b.w[0], x + 1, y - 1, 2, 1); }
  else { R(ctx, b.w[1], x - 1, y - 1, 1, 3); R(ctx, b.w[1], x + 1, y - 1, 1, 3); }
  R(ctx, OUT, x, y - 1, 1, 3);
}
function drawDragon(ctx, g, t) {
  const x = Math.round(g.x), y = Math.round(g.y), d = g.dir || 1;
  const fl = Math.floor(t * 40) % 2;
  R(ctx, 'rgba(20,50,80,0.25)', x - 2, y + 4, 5, 1);
  R(ctx, 'rgba(230,246,255,0.75)', x - 2, y - 2 - fl, 5, 1); R(ctx, 'rgba(230,246,255,0.6)', x - 1, y + fl, 3, 1);
  R(ctx, g.col, x - 3 * d + (d > 0 ? 0 : -1), y, 4, 1);
  R(ctx, OUT, x + 1 * d + (d > 0 ? 0 : -1), y - 1, 2, 2);
  R(ctx, '#ffffff', x + 1 * d + (d > 0 ? 1 : -1), y - 1, 1, 1);
}
function drawRabbit(ctx, r) {
  const x = Math.round(r.x), y = Math.round(r.y), z = Math.round(r.z), d = r.dir || 1;
  const fx = (ox, w) => d > 0 ? x + ox : x - ox - w + 1;
  const sit = r.mode === 'idle';
  R(ctx, 'rgba(30,40,20,0.3)', x - 4, y - 1, 8, 2);
  const by = y - 4 - z;
  R(ctx, OUT, fx(-4, 8), by, 8, 4); R(ctx, '#b09a80', fx(-3, 6), by + 1, 6, 3); R(ctx, '#d2c2a6', fx(-2, 4), by + 2, 4, 1);
  R(ctx, '#f6f2ea', fx(-5, 2), by + 1, 2, 2);                 // tail
  const hy = sit ? by - 3 : by - 2;
  R(ctx, OUT, fx(1, 5), hy, 5, 4); R(ctx, '#bfa98c', fx(2, 3), hy + 1, 3, 2); R(ctx, '#1e2e16', fx(4, 1), hy + 1, 1, 1);
  R(ctx, OUT, fx(1, 2), hy - 4, 2, 4); R(ctx, '#e8b8b0', fx(1, 1), hy - 3, 1, 3); R(ctx, '#bfa98c', fx(2, 1), hy - 3, 1, 3);
  if (!sit) R(ctx, OUT, fx(-3, 2), y - z, 2, 1);
}
function drawSquirrel(ctx, q, t) {
  const x = Math.round(q.x), y = Math.round(q.y), d = q.dir || 1;
  const fx = (ox, w) => d > 0 ? x + ox : x - ox - w + 1;
  const sit = q.mode === 'idle';
  const bob = sit ? 0 : (Math.floor(t * 18) % 2);
  R(ctx, 'rgba(30,40,20,0.3)', x - 4, y - 1, 8, 2);
  const by = y - 4 - bob;
  // tail
  const tl = sit ? Math.round(Math.sin(t * 3)) : 0;
  R(ctx, OUT, fx(-6, 4), by - 5 + tl, 4, 8); R(ctx, '#c46a2a', fx(-5, 2), by - 4 + tl, 2, 6); R(ctx, '#e8a060', fx(-5, 1), by - 3 + tl, 1, 3);
  R(ctx, OUT, fx(-3, 7), by - 1, 7, 5); R(ctx, '#b4561e', fx(-2, 5), by, 5, 3); R(ctx, '#f0d8b0', fx(1, 2), by + 1, 2, 2);
  R(ctx, OUT, fx(2, 4), by - 3, 4, 4); R(ctx, '#c46a2a', fx(3, 2), by - 2, 2, 2); R(ctx, '#1e2e16', fx(4, 1), by - 2, 1, 1);
  R(ctx, OUT, fx(2, 1), by - 5, 1, 2);
}
function drawBird(ctx, b, t) {
  const d = b.dir || 1, x = Math.round(b.x), y = Math.round(b.y);
  const fx = (ox, w) => d > 0 ? x + ox : x - ox - w + 1;
  if (b.mode === 'ground') {
    const pk = Math.sin(b.peck * 5) > 0.5 ? 2 : 0;
    R(ctx, 'rgba(30,40,20,0.3)', x - 3, y - 1, 6, 2);
    R(ctx, OUT, fx(-3, 6), y - 5, 6, 4); R(ctx, '#8a6a4a', fx(-2, 4), y - 4, 4, 2); R(ctx, '#e8652a', fx(1, 2), y - 3, 2, 2);
    R(ctx, OUT, fx(1, 4), y - 7 + pk, 4, 3); R(ctx, '#8a6a4a', fx(2, 2), y - 6 + pk, 2, 1); R(ctx, '#f0c040', fx(4, 1), y - 5 + pk, 1, 1);
    R(ctx, OUT, fx(-5, 3), y - 4, 3, 1);
  } else { // flying
    const up = Math.sin(b.ph) > 0;
    R(ctx, OUT, fx(-2, 5), y - 1, 5, 3); R(ctx, '#8a6a4a', fx(-1, 3), y, 3, 1); R(ctx, '#e8652a', fx(1, 1), y + 1, 1, 1);
    R(ctx, OUT, fx(-1, 3), y + (up ? -4 : 2), 3, 2); R(ctx, '#a88a66', fx(0, 1), y + (up ? -3 : 2), 1, 1);
    R(ctx, '#f0c040', fx(3, 1), y, 1, 1);
  }
}

export function drawForestLife(ctx, t, G) {
  if (!S) return;
  const play = G.mode === 'play';
  // fish jump + rings
  const f = S.fish;
  for (const r of f.rings) if (r.a > 0) {
    const k = 1 - r.a, w = 3 + Math.round(k * 9), h = 1 + Math.round(k * 3);
    ctx.fillStyle = `rgba(235,248,255,${(r.a * 0.8).toFixed(2)})`;
    const x = Math.round(r.x), y = Math.round(r.y);
    ctx.fillRect(x - w, y, 1, 1); ctx.fillRect(x + w, y, 1, 1);
    ctx.fillRect(x - w + 2, y - h, w * 2 - 3, 1); ctx.fillRect(x - w + 2, y + h, w * 2 - 3, 1);
  }
  if (f.on) {
    const k = f.t / 0.55, h = Math.sin(k * Math.PI) * 11;
    const x = Math.round(f.x + (k - 0.5) * 8), y = Math.round(f.y - h);
    const rot = k < 0.5 ? 1 : -1; // nose up then down
    R(ctx, OUT, x - 3, y - 1, 6, 3); R(ctx, '#7ab0d8', x - 2, y, 4, 1); R(ctx, '#e8f4ff', x - 2, y + 1, 4, 1);
    R(ctx, OUT, x - 4 * rot, y - 2 + (rot > 0 ? 0 : 3), 2, 2); R(ctx, '#e8f4ff', x - 1 * rot, y - 1, 1, 1);
    if (k < 0.15 || k > 0.85) R(ctx, 'rgba(235,248,255,0.8)', x - 2, y + 4, 5, 1);
  }
  for (const g of S.drag) drawDragon(ctx, g, t);
  // ground critters, back to front
  const list = [];
  if (S.rabbit.mode !== 'away') list.push(S.rabbit);
  if (S.squirrel.mode !== 'away' && play) list.push(S.squirrel);
  for (const b of S.birds) if (b.mode === 'ground') list.push(b);
  list.sort((a, b) => a.y - b.y);
  for (const e of list) { if (e === S.rabbit) drawRabbit(ctx, e); else if (e === S.squirrel) drawSquirrel(ctx, e, t); else drawBird(ctx, e, t); }
  for (const b of S.birds) if (b.mode === 'in' || b.mode === 'out') drawBird(ctx, b, t);
  for (const b of S.fly) drawButterfly(ctx, b);
  // fireflies / light motes
  const amp = play ? 1 : 0.55;
  for (const m of S.motes) {
    const a = (0.5 + 0.5 * Math.sin(m.ph * 3)) * amp;
    if (a < 0.08) continue;
    const x = Math.round(m.x), y = Math.round(m.y);
    ctx.fillStyle = `rgba(255,240,150,${(a * 0.16).toFixed(2)})`; ctx.fillRect(x - 2, y - 1, 5, 3); ctx.fillRect(x - 1, y - 2, 3, 5);
    ctx.fillStyle = `rgba(255,250,200,${Math.min(1, a * 1.1).toFixed(2)})`; ctx.fillRect(x, y, 1, 1);
  }
}
