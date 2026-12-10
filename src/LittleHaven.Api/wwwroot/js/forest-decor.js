// Non-interactable forest scenery. Positions of the solid props come from world.props (server: World.Props);
// small flat details are scattered freely, clear of interactable objects and ponds.
// Sprites are painted once into offscreen canvases (outlined silhouette, three-tone shading) and blitted per frame.

const OUT = '#1e2e16';

function rng(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Offscreen sprite: paint(g) draws with fillRect, then a 1px outline is added around the silhouette.
function makeSprite(w, h, paint, outline = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const R = (col, x, y, ww = 1, hh = 1) => { g.fillStyle = col; g.fillRect(x, y, ww, hh); };
  paint(R, g);
  if (outline) {
    const d = g.getImageData(0, 0, w, h), a = d.data;
    const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && a[(y * w + x) * 4 + 3] > 0;
    const edge = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) edge.push(x, y);
    }
    g.fillStyle = OUT;
    for (let i = 0; i < edge.length; i += 2) g.fillRect(edge[i], edge[i + 1], 1, 1);
  }
  return c;
}

const hash = (x, y, s) => { let h = Math.imul(x * 374761393 + y * 668265263 + s * 144665, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ---- sprites: each returns { c, ox, oy } where (ox, oy) is the base point inside the canvas ----

function pineSprite(v) {
  const W = 22, H = 36, cx = 11;
  const pal = v ? ['#173f3c', '#245a50', '#34755f', '#4b9072'] : ['#1a3f44', '#265a58', '#37755f', '#52906f'];
  const c = makeSprite(W, H, (R) => {
    R('#5a3b22', cx - 1, 31, 3, 4); R('#3f2916', cx + 1, 31, 1, 4); R('#7a5330', cx - 1, 31, 1, 3);
    const tiers = [[2, 12, 4], [8, 18, 6], [14, 24, 8], [20, 30, 9]];
    tiers.forEach(([ty, by, hw], k) => {
      const n = by - ty + 1;
      for (let r = 0; r < n; r++) {
        let w = Math.ceil(hw * (r + 1) / n);
        if (r % 3 === 2 && r < n - 1) w = Math.max(1, w - 1) + (k % 2); // jagged, spiky edge
        const y = ty + r;
        const last = r >= n - 2;
        R(last ? pal[0] : pal[1], cx - w, y, w * 2 + 1);
        // lit left side, shaded right side
        const lw = Math.max(1, Math.round(w * 0.55));
        if (!last) R(pal[2], cx - w, y, lw);
        if (!last && r % 2 === 0) R(pal[3], cx - w, y, Math.max(1, lw - 2));
        if (!last) R(pal[0], cx + Math.round(w * 0.45), y, w - Math.round(w * 0.45) + 1);
      }
      // drooping bough tips under each tier
      R(pal[0], cx - hw, by, 2); R(pal[0], cx + hw - 1, by, 2);
    });
    R(pal[3], cx, 2, 1); R(pal[2], cx - 1, 4, 1);
  });
  return { c, ox: cx, oy: 35, split: 20, amp: 1 };
}

function roundSprite(v) {
  const W = 30, H = 36, cx = 15;
  const pals = [
    ['#4d6a1e', '#6f8a2a', '#9aae3a', '#c4d058', '#e6e486'],   // olive -> yellow-green
    ['#5c6f1c', '#86982c', '#b3bf40', '#d8d96a', '#f2ea96'],   // bright yellow-green
    ['#44651f', '#688a2e', '#93b044', '#bcd264', '#e0eb90'],
  ];
  const pal = pals[v % pals.length];
  const birch = v % 2 === 0;
  const circles = [[15, 12, 10], [8, 17, 8], [22, 17, 8], [15, 19, 8], [11, 10, 6], [20, 9, 6]];
  const c = makeSprite(W, H, (R) => {
    // trunk
    if (birch) {
      R('#efe9da', cx - 2, 22, 4, 13); R('#c8c0aa', cx + 1, 22, 1, 13); R('#fffdf2', cx - 2, 22, 1, 13);
      R('#34332c', cx - 1, 25, 2, 1); R('#34332c', cx - 2, 29, 2, 1); R('#34332c', cx, 32, 2, 1);
      R('#c8c0aa', cx - 3, 34, 1); R('#c8c0aa', cx + 2, 34, 1);
    } else {
      R('#8a7a5c', cx - 2, 22, 4, 13); R('#5f5238', cx + 1, 22, 1, 13); R('#a89a76', cx - 2, 22, 1, 13);
      R('#4a3f2a', cx - 1, 27, 2, 1); R('#4a3f2a', cx - 3, 34, 1); R('#4a3f2a', cx + 2, 34, 1);
    }
    // canopy: union of discs, shaded by light from the top-left, with leaf-clump texture
    for (let y = 0; y < 30; y++) for (let x = 0; x < W; x++) {
      let inside = false, best = 0;
      for (const [ccx, ccy, r] of circles) {
        const dx = x + 0.5 - ccx, dy = y + 0.5 - ccy, d = Math.sqrt(dx * dx + dy * dy);
        if (d <= r) { inside = true; best = Math.max(best, 1 - d / r); }
      }
      if (!inside) continue;
      let s = (y - 14) / 15 * 0.55 + (x - 15) / 15 * 0.25;          // shade: 0 light .. 1 dark
      const n = hash(x >> 1, y >> 1, v + 3);                           // 2px leaf clumps
      s += (n - 0.5) * 0.55;
      let i = s < -0.28 ? 4 : s < 0.0 ? 3 : s < 0.3 ? 2 : s < 0.55 ? 1 : 0;
      if (y > 22 && i > 1) i = Math.min(i, 1);
      R(pal[i], x, y);
    }
    // darker leaf scallops along the lower edge and a few sparkles
    for (let i = 0; i < 14; i++) { const x = 4 + Math.floor(hash(i, 1, v) * 22), y = 8 + Math.floor(hash(i, 2, v) * 18); R(pal[0], x, y, 2, 1); }
    for (let i = 0; i < 6; i++) { const x = 8 + Math.floor(hash(i, 5, v) * 12), y = 3 + Math.floor(hash(i, 6, v) * 9); R(pal[4], x, y, 1, 1); }
  });
  return { c, ox: cx, oy: 35, split: 17, amp: 1 };
}

function boulderSprite(v) {
  const W = 22, H = 16, cx = 11;
  const c = makeSprite(W, H, (R) => {
    const rx = 9.6, ry = 7, cy = 8.5;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
      // flattened, slightly lumpy ellipse
      const lump = 1 + (hash(x, y >> 2, v) - 0.5) * 0.06;
      if (dx * dx + dy * dy * (dy > 0 ? 0.8 : 1.1) > lump) continue;
      let s = dy * 0.5 + dx * 0.35 + (hash(x >> 1, y >> 1, v + 9) - 0.5) * 0.25;
      R(s < -0.35 ? '#ecdfb8' : s < -0.05 ? '#d6c496' : s < 0.3 ? '#bba679' : s < 0.55 ? '#98845c' : '#7a6847', x, y);
    }
    // moss cap on top with drips
    for (let x = 5; x < 18; x++) {
      const top = 2 + (x < 8 || x > 14 ? 2 : 0), depth = 2 + Math.floor(hash(x, 4, v) * 3);
      for (let y = top; y < top + depth; y++) R(y === top + depth - 1 ? '#4c7a30' : (hash(x, y, 1) > 0.6 ? '#86b653' : '#659a3e'), x, y);
    }
    R('#a4cf6a', 8, 3, 2, 1); R('#a4cf6a', 13, 4, 1, 1);
    // cracks
    R('#6a583c', 7, 8, 1, 2); R('#6a583c', 8, 10, 1, 2); R('#6a583c', 9, 12, 1, 1);
    R('#6a583c', 14, 7, 1, 2); R('#6a583c', 15, 9, 1, 2);
    R('#6a583c', 11, 11, 3, 1);
    // ground moss at the foot
    R('#4c7a30', 3, 13, 2, 1); R('#659a3e', 16, 14, 2, 1);
  });
  return { c, ox: cx, oy: 14 };
}

function stumpSprite(v) {
  const W = 16, H = 14, cx = 8;
  const c = makeSprite(W, H, (R) => {
    // roots
    R('#5c3c22', 1, 11, 3, 2); R('#5c3c22', 12, 11, 3, 2); R('#4a2f1a', 3, 12, 2, 1); R('#4a2f1a', 11, 12, 2, 1);
    // side
    R('#7e5733', 3, 5, 10, 8); R('#9a6e40', 3, 5, 3, 8); R('#5c3c22', 10, 5, 3, 8);
    R('#4a2f1a', 7, 7, 1, 5); R('#4a2f1a', 5, 9, 1, 3);
    R('#4a2f1a', 3, 12, 10, 1);
    // top face
    const rows = [[3, 10], [2, 12], [2, 12], [2, 12], [3, 10]];
    rows.forEach(([x0, w], i) => R('#e0bd84', x0 + 1, 2 + i, w));
    R('#c99a5e', 4, 4, 8); R('#c99a5e', 5, 3, 6); R('#c99a5e', 5, 5, 6);
    R('#a97c4c', 6, 4, 4); R('#e0bd84', 7, 4, 2);                    // rings
    R('#8a5f36', 8, 4, 1);
    // moss
    R('#5e8c3a', 3, 8, 3, 2); R('#7fae4c', 3, 8, 2, 1); R('#5e8c3a', 11, 5, 2, 1);
  });
  return { c, ox: cx, oy: 12 };
}

function logSprite(v) {
  const W = 28, H = 14, cx = 14;
  const c = makeSprite(W, H, (R) => {
    // body
    R('#7a532f', 5, 4, 20, 9);
    R('#97693b', 5, 4, 20, 3);                    // lit top
    R('#5c3c22', 5, 10, 20, 3);                   // shaded underside
    R('#4a2f1a', 5, 12, 20, 1);
    for (const x of [8, 12, 17, 21]) R('#4a2f1a', x, 6 + (x % 3), 1, 3);
    R('#3d2815', 10, 8, 3, 1); R('#3d2815', 18, 9, 3, 1);
    // cut end ring on the left
    R('#d9b074', 2, 4, 5, 9); R('#d9b074', 3, 3, 3, 11);
    R('#b88a52', 3, 6, 3, 5); R('#8a5f36', 4, 8, 1, 1);
    R('#7a532f', 2, 13, 3, 1);
    // broken-branch stub on the right
    R('#5c3c22', 24, 5, 3, 3); R('#a67a46', 26, 5, 1, 3);
    // moss along the top
    for (let x = 8; x < 22; x++) { if (hash(x, 0, 2) > 0.3) R(hash(x, 1, 3) > 0.5 ? '#659a3e' : '#86b653', x, 3, 1, 2); }
    R('#4c7a30', 9, 5, 4, 1); R('#4c7a30', 17, 5, 3, 1); R('#a4cf6a', 11, 3, 2, 1);
    // little red mushroom on top
    R('#e9e0c8', 15, 1, 1, 2); R('#d8453a', 14, 0, 3, 1); R('#b3322c', 14, 1, 1, 1); R('#fff', 15, 0, 1, 1);
    R('#e9e0c8', 19, 2, 1, 1);
  });
  return { c, ox: cx, oy: 12 };
}

function fernSprite(v) {
  const W = 16, H = 12, cx = 8;
  const c = makeSprite(W, H, (R) => {
    const fronds = [[-6, 3], [-4, 6], [-2, 8], [0, 9], [2, 8], [4, 6], [6, 3]];
    for (const [dx, h] of fronds) {
      const dir = Math.sign(dx);
      for (let i = 0; i < h; i++) {
        const x = cx + Math.round(dx * (i + 1) / h * 0.9), y = 10 - i;
        R(i % 2 ? '#4e9a3c' : '#3a7a2e', x, y);
        if (i > 1 && i % 2 === 0) R('#7cc455', x + (dir || 1), y);
        if (i > 1 && i % 2 === 1) R('#2f6226', x - (dir || 1), y);
      }
    }
    R('#2f6226', cx - 1, 10, 3, 1);
  });
  return { c, ox: cx, oy: 11, split: 5, amp: 1 };
}

function berrySprite(v) {
  const W = 20, H = 14, cx = 10;
  const c = makeSprite(W, H, (R) => {
    const blobs = [[10, 6, 6], [5, 8, 4.5], [15, 8, 4.5]];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let ins = false;
      for (const [bx, by, r] of blobs) if ((x + 0.5 - bx) ** 2 + (y + 0.5 - by) ** 2 <= r * r) ins = true;
      if (!ins || y > 11) continue;
      const s = (y - 4) / 8 + (x - 8) / 20 + (hash(x, y, 4) - 0.5) * 0.5;
      R(s < 0.1 ? '#6aa53f' : s < 0.5 ? '#4c8a34' : '#366a28', x, y);
    }
    const berries = [[7, 4], [12, 5], [4, 8], [9, 8], [15, 8], [11, 10], [6, 11]];
    berries.forEach(([x, y], i) => { R(v ? '#7a4cc0' : '#d8334a', x, y, 2, 2); R(v ? '#b090e8' : '#ff8a96', x, y); });
    R('#4a2f1a', 8, 12, 4, 2);
  });
  return { c, ox: cx, oy: 13 };
}

// ---- sprite cache + item building ----

const SPRITES = new Map();
const MAKERS = { pine: pineSprite, roundtree: roundSprite, boulder: boulderSprite, stump: stumpSprite, log: logSprite, fern: fernSprite, berry: berrySprite };
function sprite(kind, v) {
  const key = kind + v;
  let s = SPRITES.get(key);
  if (!s) { s = MAKERS[kind](v); SPRITES.set(key, s); }
  return s;
}

function makeItem(kind, v, x, y, swaySpeed) {
  const s = sprite(kind, v);
  const dx = Math.round(x) - s.ox, dy = Math.round(y) - s.oy;
  const w = s.c.width, h = s.c.height, phase = x * 0.37 + y * 0.11;
  return {
    y,
    draw(c, t) {
      if (s.split && swaySpeed) {
        const off = Math.round(Math.sin(t * swaySpeed + phase) * 0.75 * s.amp);   // -1, 0 or 1 px
        if (off) {
          c.drawImage(s.c, 0, 0, w, s.split, dx + off, dy, w, s.split);
          c.drawImage(s.c, 0, s.split, w, h - s.split, dx, dy + s.split, w, h - s.split);
          return;
        }
      }
      c.drawImage(s.c, dx, dy);
    },
  };
}

// A few extra, non-solid, low items placed clear of interactables and ponds.
const EXTRAS = [
  ['fern', 0, 26, 38], ['fern', 0, 118, 70], ['fern', 0, 246, 40], ['fern', 0, 296, 98], ['fern', 0, 350, 40],
  ['fern', 0, 446, 76], ['fern', 0, 588, 100], ['fern', 0, 20, 100], ['fern', 0, 400, 100], ['fern', 0, 612, 40],
  ['berry', 0, 168, 76], ['berry', 1, 300, 60], ['berry', 0, 424, 66], ['berry', 1, 74, 66], ['berry', 0, 610, 104],
];

let cacheWorld = null, cacheItems = null;

// Called every frame from drawWorld: items to depth-sort with everything else. Each is { y, draw(ctx, t) }.
export function forestDecorItems(world) {
  if (cacheWorld === world && cacheItems) return cacheItems;
  const items = [];
  const count = {};
  for (const p of (world.props || [])) {
    const i = count[p.kind] = (count[p.kind] || 0);
    count[p.kind]++;
    if (!MAKERS[p.kind]) continue;
    items.push(makeItem(p.kind, i % 3, p.x, p.y, p.kind === 'pine' ? 1.1 : p.kind === 'roundtree' ? 1.5 : 0));
  }
  for (const [k, v, x, y] of EXTRAS) items.push(makeItem(k, v, x, y, k === 'fern' ? 2 : 0));
  cacheWorld = world; cacheItems = items;
  return items;
}

// ---- flat scatter ----

function exclusions(world) {
  const r = [];
  const add = (x0, y0, x1, y1) => r.push([x0, y0, x1, y1]);
  for (const [x, y] of [[48, 52], [96, 42], [144, 54], [72, 94], [124, 98]]) add(x - 16, y - 34, x + 16, y + 6);
  for (const [x, y] of [[264, 60], [320, 46], [376, 66]]) add(x - 14, y - 16, x + 14, y + 6);
  for (const x of [464, 512, 560]) for (const y of [50, 92]) add(x - 19, y - 19, x + 19, y + 7);
  for (const z of (world.zones || [])) if (z.kind === 'pond') add(z.area.x - 5, z.area.y - 5, z.area.x + z.area.w + 5, z.area.y + z.area.h + 5);
  for (const p of (world.props || [])) add(p.x - 13, p.y - 9, p.x + 13, p.y + 5);
  return r;
}

export function paintForestScatter(ctx, world) {
  const rnd = rng(90210);
  const ex = exclusions(world);
  const placed = [];
  const free = (x, y) => {
    for (const [a, b, c, d] of ex) if (x >= a && x <= c && y >= b && y <= d) return false;
    for (const [px, py] of placed) if (Math.abs(px - x) < 9 && Math.abs(py - y) < 6) return false;
    return true;
  };
  const R = (col, x, y, w = 1, h = 1) => { ctx.fillStyle = col; ctx.fillRect(x | 0, y | 0, w, h); };
  const pick = (a) => a[Math.floor(rnd() * a.length)];

  const painters = {
    fern(x, y) {
      for (const [dx, dy] of [[-3, -1], [-2, -2], [-1, -3], [0, -3], [1, -3], [2, -2], [3, -1]]) { R('#3a7a2e', x + dx, y + dy); R('#5aa845', x + dx, y + dy - 1); }
      R('#2f6226', x - 1, y, 3, 1);
    },
    mushrooms(x, y) {
      const n = 2 + Math.floor(rnd() * 2), red = rnd() < 0.6;
      for (let i = 0; i < n; i++) {
        const mx = x + i * 4 - 3, my = y + (i % 2) * 2, s = i === 0 ? 1 : 0;
        R('#efe6cf', mx + 1, my - 1 + s, 1, 2 - s);
        const cap = (red || i === 1) ? '#d8453a' : '#9a6a40';
        R(OUT, mx - 1, my - 3 + s, 5, 1); R(cap, mx, my - 3 + s, 3, 1); R(cap, mx - 1, my - 2 + s, 5, 1);
        if (cap === '#d8453a') { R('#fff6e0', mx, my - 2 + s); R('#fff6e0', mx + 2, my - 2 + s); }
        else R('#c79a68', mx + 1, my - 3 + s);
      }
    },
    flower(x, y) {
      const col = pick(['#ffffff', '#ffe14a', '#6ea8ff', '#ff8fc0', '#b07aff', '#ff7a5a', '#fff2a0']);
      for (let i = 0; i < 2; i++) {
        const fx = x + i * 3 - 1, fy = y + (i ? 1 : 0);
        R('#3d7a30', fx, fy, 1, 3);
        R(col, fx - 1, fy - 1, 3, 1); R(col, fx, fy - 2, 1, 3);
        R(col === '#ffe14a' || col === '#fff2a0' ? '#e08a2a' : '#ffd84a', fx, fy - 1);
      }
    },
    moss(x, y) {
      const w = 6 + Math.floor(rnd() * 5);
      R('#4f8a3a', x - w / 2, y, w, 2); R('#4f8a3a', x - w / 2 + 1, y - 1, w - 2, 1); R('#4f8a3a', x - w / 2 + 1, y + 2, w - 2, 1);
      R('#6fae4c', x - w / 2 + 1, y - 1, 2, 1); R('#8cc862', x - 1 + (w >> 2), y, 1, 1); R('#3c6e2e', x + (w >> 1) - 2, y + 2, 2, 1);
    },
    pebbles(x, y) {
      R('#8a8070', x, y + 1, 3, 1); R('#bdb29c', x, y, 3, 1); R('#e0d6bf', x, y, 1, 1);
      R('#8a8070', x + 4, y + 2, 2, 1); R('#bdb29c', x + 4, y + 1, 2, 1);
      if (rnd() < 0.5) { R('#8a8070', x - 3, y + 2, 2, 1); R('#bdb29c', x - 3, y + 1, 2, 1); }
    },
    clover(x, y) {
      for (const [dx, dy] of [[0, 0], [2, 1], [-2, 1], [1, -1]]) { R('#3c8a3c', x + dx, y + dy, 2, 1); R('#62b552', x + dx, y + dy - 1, 1, 1); }
      if (rnd() < 0.5) R('#fff', x + 1, y - 2);
    },
    tuft(x, y) {
      R('#2f6a2a', x, y - 2, 1, 3); R('#3f8a35', x - 1, y - 1, 1, 2); R('#4f9c3f', x + 1, y - 3, 1, 4); R('#2f6a2a', x + 2, y - 1, 1, 2);
    },
    leaves(x, y) {
      for (let i = 0; i < 4; i++) R(pick(['#d98a2a', '#e8c040', '#c4552a', '#a8782a']), x + Math.floor(rnd() * 8) - 4, y + Math.floor(rnd() * 4) - 2, 2, 1);
    },
  };
  const plan = [['fern', 14], ['mushrooms', 14], ['flower', 34], ['moss', 14], ['pebbles', 12], ['clover', 14], ['tuft', 18], ['leaves', 8]];
  for (const [kind, n] of plan) {
    let tries = 0, done = 0;
    while (done < n && tries++ < 400) {
      const x = 6 + Math.floor(rnd() * 628), y = 22 + Math.floor(rnd() * 86);
      if (!free(x, y)) continue;
      placed.push([x, y]); painters[kind](x, y); done++;
    }
  }
}
