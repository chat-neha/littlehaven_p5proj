// Pixel-art sprite definitions. Every sprite is a grid of palette characters ('.' = transparent),
// rasterised once into an offscreen canvas and drawn with nearest-neighbour scaling.

export function makeSprite(rows, pal) {
  const h = rows.length, w = rows[0].length;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const ch = rows[j][i];
      if (ch !== '.' && pal[ch]) { x.fillStyle = pal[ch]; x.fillRect(i, j, 1, 1); }
    }
  }
  return c;
}

export function flipSprite(src) {
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const x = c.getContext('2d');
  x.translate(src.width, 0); x.scale(-1, 1); x.drawImage(src, 0, 0);
  return c;
}

const BASE = { k: '#2b1d14', s: '#f2c79a', S: '#d9a172', e: '#2b1d14', w: '#fff6e0', p: '#f0a0a0', b: '#5a3a24' };

export const PEOPLE = {
  player:  { h: '#6b3e22', H: '#8f5a32', r: '#4f8a5b', R: '#3b6b46' },
  mia:     { h: '#c8642e', H: '#e08a4a', r: '#f3e6c8', R: '#d8c29a' },
  sam:     { h: '#a8a8a8', H: '#d0d0d0', r: '#5a6fa0', R: '#435581' },
  rachel:  { h: '#e8c35a', H: '#f5dc8a', r: '#d86a8a', R: '#b4506e' },
  grandma: { h: '#e8e4dc', H: '#ffffff', r: '#8a6aa8', R: '#6c5088' },
  joan:    { h: '#4a3020', H: '#6a4830', r: '#4a78b0', R: '#345a8a' },
};

const FRONT = [
  '....kkkk....',
  '...khhhhk...',
  '..khhHHhhk..',
  '..khsssshk..',
  '..ksessesk..',
  '..kpsssspk..',
  '...kssssk...',
  '..krrwwrrk..',
  '.ksrrrrrrsk.',
  '.ksrrrrrrsk.',
  '..krRrrRrk..',
  '..krrrrrrk..',
  '..kRRRRRRk..',
];
const BACK = [
  '....kkkk....',
  '...khhhhk...',
  '..khhHHhhk..',
  '..khhhhhhk..',
  '..khhHhhhk..',
  '..khhhhhhk..',
  '...khhhhk...',
  '..krrrrrrk..',
  '.ksrrrrrrsk.',
  '.ksrrrrrrsk.',
  '..krRrrRrk..',
  '..krrrrrrk..',
  '..kRRRRRRk..',
];
const SIDE = [
  '....kkkk....',
  '...khhhhk...',
  '..khhhHHhk..',
  '..khhhsssk..',
  '..khhsesk...',
  '..khsssspk..',
  '...kssssk...',
  '...krrwrk...',
  '...krrrsk...',
  '...krrrsk...',
  '..krRrrRk...',
  '..krrrrrk...',
  '..kRRRRRk...',
];
const FRONT_LEGS = [
  ['...ks..sk...', '...kb..bk...', '...kk..kk...'],
  ['...ks..sk...', '...kb..kk...', '...kk.......'],
  ['...ks..sk...', '...kk..bk...', '.......kk...'],
];
const SIDE_LEGS = [
  ['...ks.sk....', '...kb.bk....', '...kk.kk....'],
  ['..ks...sk...', '..kb...bk...', '..kk...kk...'],
  ['....ksk.....', '....kbk.....', '....kkk.....'],
];

export function buildCharacter(colors) {
  const pal = { ...BASE, ...colors };
  const frames = (top, legs) => legs.map(l => makeSprite([...top, ...l], pal));
  const right = frames(SIDE, SIDE_LEGS);
  return {
    down: frames(FRONT, FRONT_LEGS),
    up: frames(BACK, FRONT_LEGS),
    right,
    left: right.map(flipSprite),
  };
}

// Grey-and-white stray (14x12, smaller than the 12x16 villagers): head on the left facing the viewer with happy
// closed eyes, tail raised on the right. Drawn facing left; the right-facing frames are mirrored.
// Feet sit on the bottom row (main.js draws it at x-7, y-11).
const CAT_PAL = {
  k: '#2a2228', // outline
  w: '#fbf7f2', // white fur
  g: '#9a9898', // grey patches
  d: '#5e5a62', // dark grey tail stripes
  p: '#f4b0bc', // pink ears + nose
  c: '#d8c8bc', // warm shading under the chin
  b: '#f2dfe6', // pale pink belly
};
const CAT_BODY = [
  '.kk...kk....k.',
  'kpgk.kgpk..kgk',
  'kgggkgggk..kdk',
  'kggwwwggk..kgk',
  'kwkkwkkwk..kdk',
  'kwwwpwwwk..kgk',
  '.kcwwwck...kgk',
  '..kwwwkkkkkgk.',
  '..kwwwggdgggk.',
  '..kwbbbbbbwwk.',
];
const CAT_SIT = [...CAT_BODY,
  '..kwkwk.kwkwk.',
  '..kkkkk.kkkkk.',
];
const CAT_WALK = [...CAT_BODY,
  '.kwk.kwkwk.kwk',
  '.kk..kk.kk..kk',
];
export function buildCat() {
  const sit = makeSprite(CAT_SIT, CAT_PAL);
  const walk = makeSprite(CAT_WALK, CAT_PAL);
  return { left: [sit, walk], right: [flipSprite(sit), flipSprite(walk)] };
}

const ICON_DEFS = {
  coin: [['..kkkk..', '.kyyyyk.', 'kyyYyyyk', 'kyYyyyyk', 'kyyyyyyk', 'kyyyyyYk', '.kyyyyk.', '..kkkk..'],
    { k: '#8a5a12', y: '#f2c443', Y: '#fff1a8' }],
  carrot: [['......gg', '.....gGg', '....oog.', '...oOo..', '..ooo...', '.oOo....', '.oo.....', 'o.......'],
    { g: '#4f9a3a', G: '#7cc45a', o: '#e8812f', O: '#f7a85a' }],
  strawberry: [['...gg...', '..gGGg..', '.rrggrr.', 'rrwrrrrr', 'rrrrrwrr', '.rwrrrr.', '..rrrr..', '...rr...'],
    { g: '#4f9a3a', G: '#7cc45a', r: '#d8404a', w: '#ffd0a0' }],
  wood: [['........', '..bbbbbb', '.bBbbbbb', 'bTtTbbbb', 'btTtbbbb', 'bTtTbbb.', '.bbbbb..', '........'],
    { b: '#8a5a32', B: '#a8743f', t: '#d9b07a', T: '#b88a52' }],
  stone: [['........', '..kkkk..', '.kgGGgk.', 'kgGggggk', 'kgggggdk', 'kggggddk', '.kkkkkk.', '........'],
    { k: '#4a4e54', g: '#9aa0a6', G: '#c9ced2', d: '#6f757b' }],
  flower: [['..pp....', '.pyyp...', '..pp.pp.', '...gpyyp', '...g.pp.', '..gg.g..', '...ggg..', '....g...'],
    { p: '#e87aa8', y: '#f7d35a', g: '#4f9a3a' }],
  treeSeed: [['...b....', '..BBBB..', '.BbbbbB.', '.kAAAAk.', '.kAaaAk.', '..kAAk..', '...kk...', '........'],
    { A: '#c89b5a', a: '#e0b878', B: '#7a5230', b: '#9a6a3a', k: '#5a3a1a' }],
  flowerSeed: [['.kkkkkk.', '.kwwwwk.', '.kwpywk.', '.kwppwk.', '.kwwwwk.', '.kbbbbk.', '.kbbbbk.', '.kkkkkk.'],
    { k: '#5a3a24', w: '#fff6e0', p: '#e87aa8', y: '#f7d35a', b: '#c8a070' }],
  milk: [['..kkkk..', '..kcCk..', '...kwk..', '..kwWwk.', '.kwWwwwk', '.kbbwbbk', '.kbbbbbk', '..kkkkk.'],
    { k: '#4a5a70', c: '#d84a4a', C: '#ff9a8a', w: '#fbfbf4', W: '#ffffff', b: '#5a8ad8' }],
  heart: [['.rr.rr..', 'rRrrrrr.', 'rrrrrrr.', '.rrrrr..', '..rrr...', '...r....', '........', '........'],
    { r: '#e0506a', R: '#ff9aaa' }],
  catFriend: [['.k....k.', 'kpk..kpk', 'kggggggk', 'kwkwwkwk', 'kwwppwwk', '.kwwwwk.', '..kkkk..', '........'],
    { k: '#2a2228', g: '#9a9898', w: '#fbf7f2', p: '#f4b0bc' }],
};

export const ICONS = {};
export function initSprites() {
  for (const [name, [rows, pal]] of Object.entries(ICON_DEFS)) ICONS[name] = makeSprite(rows, pal);
}

// 3x5 pixel font for crisp in-world numbers (timers, popups).
const GLYPHS = {
  '0': ['111', '101', '101', '101', '111'], '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'], '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'], '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'], '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'], '9': ['111', '101', '111', '001', '111'],
  ':': ['0', '1', '0', '1', '0'], '+': ['000', '010', '111', '010', '000'],
  '-': ['000', '000', '111', '000', '000'], 's': ['000', '011', '110', '011', '110'],
  ' ': ['0', '0', '0', '0', '0'], '!': ['1', '1', '1', '0', '1'],
};
export function textWidth(str) {
  let w = 0;
  for (const ch of str) w += (GLYPHS[ch] ?? GLYPHS[' '])[0].length + 1;
  return Math.max(0, w - 1);
}
export function drawText(ctx, str, x, y, color) {
  ctx.fillStyle = color;
  let cx = Math.round(x);
  for (const ch of str) {
    const g = GLYPHS[ch] ?? GLYPHS[' '];
    for (let j = 0; j < 5; j++) for (let i = 0; i < g[j].length; i++) if (g[j][i] === '1') ctx.fillRect(cx + i, Math.round(y) + j, 1, 1);
    cx += g[0].length + 1;
  }
}
