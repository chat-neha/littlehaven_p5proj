// The village well beside the Heartwood plaza: a plank roof on two vine-wrapped posts, a crossbeam with a rope
// winding and a hanging bucket, over a mossy stone ring. Pure decoration; its base footprint is a solid in World.cs.
// (x, y) is the bottom-centre of the stone ring; the well is 32px wide and ~39px tall.

const P = {
  out: '#2a2438',
  stone: '#8e90b0', stoneLight: '#c4c8e0', stoneDark: '#686a8c', inner: '#3a3452', water: '#4a6a9a',
  wood: '#8a5232', woodLight: '#b0703e', woodDark: '#5a3420',
  roof: '#c0804a', roofLine: '#94582e', roofLight: '#d89a62',
  rope: '#d8b878', ropeDark: '#a08048',
  bucket: '#9a5a34', bucketLight: '#b8784a',
  leaf: '#5aa04a', leafLight: '#8ccc5a', moss: '#6a9a50',
};

function r(ctx, col, x, y, w, h) { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); }

export function drawWell(ctx, x, y) {
  const L = Math.round(x) - 16, B = Math.round(y);
  // ground shadow
  ctx.fillStyle = 'rgba(40,30,20,0.25)'; ctx.fillRect(L + 2, B - 2, 30, 3);

  // posts
  r(ctx, P.out, L, B - 31, 5, 28); r(ctx, P.wood, L + 1, B - 30, 3, 26); r(ctx, P.woodLight, L + 1, B - 30, 1, 26);
  r(ctx, P.out, L + 27, B - 31, 5, 28); r(ctx, P.wood, L + 28, B - 30, 3, 26); r(ctx, P.woodDark, L + 30, B - 30, 1, 26);
  // crossbeam with a rope winding at its centre
  r(ctx, P.out, L, B - 27, 32, 4); r(ctx, P.wood, L + 1, B - 26, 30, 2); r(ctx, P.woodLight, L + 1, B - 26, 30, 1);
  for (let i = 0; i < 3; i++) { r(ctx, P.rope, L + 13 + i * 2, B - 27, 1, 4); r(ctx, P.ropeDark, L + 14 + i * 2, B - 27, 1, 4); }

  // back rim of the stone ring and the dark opening
  r(ctx, P.out, L + 3, B - 17, 26, 5); r(ctx, P.stoneLight, L + 4, B - 16, 24, 3);
  r(ctx, P.inner, L + 6, B - 15, 20, 2); r(ctx, P.water, L + 8, B - 14, 16, 1);

  // rope + hanging bucket
  r(ctx, P.rope, L + 16, B - 23, 1, 3);
  r(ctx, P.out, L + 14, B - 21, 5, 1);
  r(ctx, P.out, L + 13, B - 20, 7, 6); r(ctx, P.bucket, L + 14, B - 19, 5, 4);
  r(ctx, P.bucketLight, L + 14, B - 19, 5, 1); r(ctx, P.woodDark, L + 14, B - 17, 5, 1);

  // front wall of the ring: a light capstone lip, then three courses of stone blocks
  r(ctx, P.out, L + 2, B - 13, 28, 12); r(ctx, P.stone, L + 3, B - 13, 26, 10);
  r(ctx, P.stoneLight, L + 3, B - 13, 26, 2);
  for (const sx of [9, 16, 23]) r(ctx, P.stoneDark, L + sx, B - 13, 1, 2);
  r(ctx, P.stoneDark, L + 3, B - 9, 26, 1); r(ctx, P.stoneDark, L + 3, B - 6, 26, 1);
  for (const sx of [8, 15, 22]) r(ctx, P.stoneDark, L + sx, B - 11, 1, 2);
  for (const sx of [5, 12, 19, 26]) r(ctx, P.stoneDark, L + sx, B - 8, 1, 2);
  for (const sx of [9, 16, 23]) r(ctx, P.stoneDark, L + sx, B - 5, 1, 2);
  r(ctx, P.stoneDark, L + 3, B - 4, 26, 1);
  // moss
  r(ctx, P.moss, L + 4, B - 12, 3, 1); r(ctx, P.moss, L + 5, B - 11, 1, 1);
  r(ctx, P.moss, L + 22, B - 10, 3, 2); r(ctx, P.moss, L + 12, B - 5, 2, 1);

  // ivy leaves climbing the posts
  for (const [lx, ly] of [[-1, 28], [3, 22], [-1, 16], [29, 25], [31, 18], [27, 12]]) {
    r(ctx, P.leaf, L + lx, B - ly, 3, 2); r(ctx, P.leafLight, L + lx, B - ly, 1, 1);
  }

  // plank roof, widening toward the eaves
  r(ctx, P.out, L + 2, B - 39, 28, 1);
  for (let k = 0; k < 8; k++) {
    const half = Math.floor(k / 2), lx = L + 2 - half, rw = 28 + 2 * half, ry = B - 38 + k;
    r(ctx, P.out, lx - 1, ry, rw + 2, 1); r(ctx, P.roof, lx, ry, rw, 1);
  }
  r(ctx, P.roofLight, L + 2, B - 38, 28, 1);
  for (let px = L + 4; px < L + 30; px += 4) r(ctx, P.roofLine, px, B - 37, 1, 5);
  r(ctx, P.roofLine, L - 1, B - 31, 34, 1);
  r(ctx, P.out, L - 2, B - 30, 36, 1);
}

const PETALS = ['#e87aa8', '#f7d35a', '#f7f0d8', '#b89ae0', '#f29a5a'];

/** A small flower tuft. Before the village wakes (bloom = false) it is only green buds. */
export function drawWellFlower(ctx, x, y, i, bloom) {
  r(ctx, P.leaf, x, y - 2, 1, 3);
  r(ctx, P.leaf, x - 1, y - 1, 1, 1); r(ctx, P.leafLight, x + 1, y, 1, 1);
  if (!bloom) { r(ctx, '#7a9a5a', x, y - 3, 1, 1); return; }
  const col = PETALS[i % PETALS.length];
  r(ctx, col, x - 1, y - 4, 3, 1); r(ctx, col, x, y - 5, 1, 3);
  r(ctx, col === '#f7d35a' ? '#f29a5a' : '#f7d35a', x, y - 4, 1, 1);
}
