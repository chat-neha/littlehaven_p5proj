// In-engine, skippable pixel-art cinematic: still frames with pans, fades and captions.
import { blob } from './render.js';

const W = 640, H = 480;
export const LETTER = 'My dear little one, Willowmere has forgotten how to bloom. I have left you my cottage and garden. ' +
  'Take care of this place, and perhaps it will take care of you. Love, Grandma.';

function rect(ctx, c, x, y, w, h) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); }
function big(ctx, sprite, x, y, s) { ctx.drawImage(sprite, Math.round(x), Math.round(y), sprite.width * s, sprite.height * s); }

function sceneCity(ctx, t, chars) {
  rect(ctx, '#2a2a44', 0, 0, W, H);
  // window with skyline
  rect(ctx, '#1a1a2a', 60, 50, 260, 200); rect(ctx, '#20305a', 66, 56, 248, 188);
  const pan = t * 6;
  for (let i = 0; i < 14; i++) {
    const bx = 66 + ((i * 37 - pan) % 300 + 300) % 300 - 20, bh = 60 + (i * 53) % 110;
    rect(ctx, '#14182a', bx, 244 - bh, 30, bh);
    for (let wy = 244 - bh + 6; wy < 238; wy += 10) for (let wx = 4; wx < 26; wx += 8)
      if ((i * 7 + wx + wy) % 5 < 2) rect(ctx, '#e8c860', bx + wx, wy, 3, 4);
  }
  rect(ctx, '#3a2a20', 60, 146, 260, 6); rect(ctx, '#3a2a20', 186, 50, 6, 200);
  for (let i = 0; i < 40; i++) rect(ctx, 'rgba(160,180,220,0.35)', 70 + (i * 61 + t * 40) % 240, 60 + (i * 37 + t * 120) % 180, 1, 4); // rain
  // floor & desk
  rect(ctx, '#3a3048', 0, 330, W, 150);
  rect(ctx, '#6a4a32', 340, 260, 220, 14); rect(ctx, '#5a3a24', 350, 274, 10, 70); rect(ctx, '#5a3a24', 540, 274, 10, 70);
  rect(ctx, '#2b2b33', 440, 226, 60, 34); rect(ctx, '#7ab0d8', 444, 230, 52, 26); // laptop
  // lamp glow
  const g = ctx.createRadialGradient(380, 240, 4, 380, 240, 120);
  g.addColorStop(0, 'rgba(255,210,120,0.35)'); g.addColorStop(1, 'rgba(255,210,120,0)');
  ctx.fillStyle = g; ctx.fillRect(260, 120, 240, 240);
  rect(ctx, '#2b1d14', 370, 222, 4, 38); rect(ctx, '#e8b860', 360, 212, 24, 12);
  big(ctx, chars.player.up[0], 420, 234, 5);
}

function sceneLetter(ctx, t) {
  rect(ctx, '#3a3048', 0, 0, W, H);
  rect(ctx, '#5a4060', 0, 380, W, 100);
  rect(ctx, '#2b1d14', 216, 46, 208, 340); rect(ctx, '#7a4e2c', 222, 52, 196, 334);
  rect(ctx, '#6a4224', 240, 72, 160, 120); rect(ctx, '#6a4224', 240, 214, 160, 150);
  rect(ctx, '#f2c443', 388, 230, 10, 10);
  rect(ctx, '#2b1d14', 280, 198, 80, 8); rect(ctx, '#c8c0b0', 282, 200, 76, 4); // mail slot
  const p = Math.min(1, t / 2.2);
  const ey = 200 + p * p * 170, rot = p * 0.5;
  ctx.save(); ctx.translate(320, ey); ctx.rotate(rot);
  rect(ctx, '#2b1d14', -36, -22, 72, 44); rect(ctx, '#f4ead2', -34, -20, 68, 40);
  ctx.fillStyle = '#d8ccb0';
  for (let i = 0; i < 34; i++) { ctx.fillRect(-34 + i, -20 + Math.floor(i * 0.6), 1, 1); ctx.fillRect(33 - i, -20 + Math.floor(i * 0.6), 1, 1); }
  rect(ctx, '#b8303a', -5, -2, 10, 10); rect(ctx, '#e05a5a', -3, 0, 4, 4);
  ctx.restore();
}

function sceneReading(ctx, t, chars) {
  rect(ctx, '#4a3a38', 0, 0, W, H);
  const g = ctx.createRadialGradient(320, 220, 20, 320, 220, 320);
  g.addColorStop(0, 'rgba(255,210,140,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0.3)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const y = 40 - Math.min(20, t * 4);
  rect(ctx, '#2b1d14', 156, y - 4, 328, 330); rect(ctx, '#f4ead2', 160, y, 320, 322);
  rect(ctx, '#e6d8b8', 160, y, 320, 4);
  for (let i = 0; i < 11; i++) rect(ctx, '#d8c8a4', 190, y + 40 + i * 22, 260, 1);
  // pressed flower
  blob(ctx, 440, y + 290, 5, '#e87aa8'); rect(ctx, '#f7d35a', 439, y + 289, 3, 3); rect(ctx, '#4f8a3a', 440, y + 296, 2, 18);
  big(ctx, chars.grandma.down[0], 186, y + 262, 3);
  writeLetter(ctx, y, t);
  if (t > letterEnd()) { // gentle continue hint once the letter is fully written
    ctx.globalAlpha = Math.min(1, (t - letterEnd()) * 2) * (0.6 + 0.4 * Math.sin(t * 3));
    ctx.font = '11px "Lucida Console", Consolas, monospace'; ctx.textAlign = 'center'; ctx.fillStyle = '#f4ead2';
    ctx.fillText('Click / Space to continue  ·  Esc to skip', W / 2, 462);
    ctx.textAlign = 'left'; ctx.globalAlpha = 1;
  }
}

// Grandma's handwriting, written onto the ruled lines a few letters at a time.
const HAND = '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive';
const LETTER_START = 0.9, LETTER_CPS = 30;
let letterLines = null;
function layoutLetter(ctx) {
  ctx.font = `15px ${HAND}`;
  const lines = [{ text: 'My dear little one,', x: 192 }];
  const body = LETTER.replace(/^My dear little one,\s*/, '').replace(/\s*Love, Grandma\.$/, '');
  let line = '';
  for (const word of body.split(' ')) {
    const tryLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(tryLine).width > 252 && line) { lines.push({ text: line, x: 204 - (lines.length === 1 ? 0 : 12) }); line = word; }
    else line = tryLine;
  }
  if (line) lines.push({ text: line, x: 192 });
  lines.push({ text: '', x: 0 }, { text: 'Love,', x: 330 }, { text: 'Grandma', x: 350, sign: true });
  return lines;
}
function letterEnd() { return LETTER_START + LETTER.length / LETTER_CPS; }
function writeLetter(ctx, y, t) {
  if (!letterLines) letterLines = layoutLetter(ctx);
  let budget = Math.max(0, Math.floor((t - LETTER_START) * LETTER_CPS));
  ctx.fillStyle = '#4a3424';
  letterLines.forEach((ln, i) => {
    if (budget <= 0 || !ln.text) return;
    const shown = ln.text.slice(0, budget);
    budget -= ln.text.length;
    ctx.font = ln.sign ? `italic 19px ${HAND}` : `15px ${HAND}`;
    ctx.fillText(shown, ln.x, y + 36 + i * 22);
  });
}

function sceneTravel(ctx, t) {
  rect(ctx, '#f0c890', 0, 0, W, H);
  const sky = ctx.createLinearGradient(0, 0, 0, 280);
  sky.addColorStop(0, '#f6b07a'); sky.addColorStop(1, '#fde0b0');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, 280);
  blob(ctx, 500, 120, 30, '#fff0c8');
  const layer = (speed, color, base, amp, period) => {
    ctx.fillStyle = color;
    const off = (t * speed) % period;
    for (let x = 0; x < W; x += 2) ctx.fillRect(x, base - Math.round(Math.sin((x + off) / period * Math.PI * 2) * amp + amp), 2, H);
  };
  layer(10, '#a8b878', 250, 26, 260);
  layer(30, '#7fa05a', 300, 18, 180);
  layer(80, '#5d8f42', 350, 10, 120);
  for (let i = 0; i < 8; i++) { const tx = ((i * 120 - t * 80) % 760 + 760) % 760 - 60; blob(ctx, tx, 330, 14, '#3f6e2e'); rect(ctx, '#5a3820', tx - 2, 338, 4, 16); }
  rect(ctx, '#6a5a4a', 0, 382, W, 6);
  // train
  const tx = 120 + Math.sin(t * 0.6) * 10;
  for (let c = 0; c < 3; c++) {
    const cx = tx + c * 120;
    rect(ctx, '#2b1d14', cx - 2, 318, 112, 62); rect(ctx, c === 0 ? '#c84a3a' : '#3f7a6a', cx, 320, 108, 58);
    for (let wdw = 0; wdw < 4; wdw++) rect(ctx, '#ffe8a8', cx + 8 + wdw * 25, 330, 16, 14);
    rect(ctx, '#2b1d14', cx + 14, 376, 14, 10); rect(ctx, '#2b1d14', cx + 80, 376, 14, 10);
  }
  for (let i = 0; i < 5; i++) blob(ctx, tx + 330 + i * 18 + ((t * 30) % 18), 300 - i * 12, 6 + i * 2, 'rgba(255,255,255,0.6)');
}

function sceneArrival(ctx, t, chars) {
  rect(ctx, '#a8a89a', 0, 0, W, H);
  const sky = ctx.createLinearGradient(0, 0, 0, 260);
  sky.addColorStop(0, '#b0b4b8'); sky.addColorStop(1, '#d8d0c0');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, 260);
  rect(ctx, '#8a9a6a', 0, 260, W, 220);
  const pan = Math.min(60, t * 12);
  // grey village silhouettes
  for (let i = 0; i < 5; i++) {
    const bx = 60 + i * 120 - pan;
    rect(ctx, '#7a7468', bx, 190, 80, 70);
    for (let r = 0; r < 30; r++) rect(ctx, '#6a6058', bx - 6 + r, 190 - r, 92 - r * 2, 1);
    rect(ctx, '#4a4440', bx + 30, 226, 18, 34);
  }
  // withered heartwood
  const hx = 330 - pan;
  rect(ctx, '#5a5048', hx - 10, 120, 20, 140);
  for (let i = 0; i < 18; i++) { rect(ctx, '#5a5048', hx - i * 3, 120 - i * 2, 3, 3); rect(ctx, '#5a5048', hx + i * 3, 124 - i * 2, 3, 3); rect(ctx, '#5a5048', hx, 120 - i * 3, 3, 3); }
  // path + sign
  ctx.fillStyle = '#c8b088';
  for (let y = 300; y < H; y++) { const w = 40 + (y - 300) * 1.6; ctx.fillRect(320 - w / 2, y, w, 1); }
  rect(ctx, '#5a3820', 150, 300, 6, 70); rect(ctx, '#2b1d14', 104, 282, 98, 30); rect(ctx, '#b8864e', 106, 284, 94, 26);
  ctx.fillStyle = '#5a3820'; for (let i = 0; i < 9; i++) ctx.fillRect(114 + i * 9, 293, 6, 8);
  const walk = Math.min(1, t / 4);
  big(ctx, chars.player.up[Math.floor(t * 6) % 3], 300, 440 - walk * 90, 4);
}

export const INTRO_SCENES = [
  { draw: sceneCity, caption: 'The city never truly sleeps. Neither, lately, did she.' },
  { draw: sceneLetter, caption: 'One rainy morning, a letter slipped under the door. The handwriting was Grandma\'s.' },
  { draw: sceneReading, onPaper: true, hold: () => letterEnd() + 7, reveal: () => letterEnd() },
  { draw: sceneTravel, caption: 'She packed a small bag and took the first train out of the city.' },
  { draw: sceneArrival, caption: 'Willowmere. Grandma\'s village... It looked so tired. But it was waiting.' },
];

export class Cinematic {
  constructor(ctx, chars, captionEl, onDone) {
    this.ctx = ctx; this.chars = chars; this.captionEl = captionEl; this.onDone = onDone;
    this.index = 0; this.t = 0; this.done = false;
  }
  start(scenes) { this.scenes = scenes; this.index = 0; this.t = 0; this.done = false; this.show(); }
  show() {
    const s = this.scenes[this.index];
    if (s.onPaper) { this.captionEl.classList.add('hidden'); return; } // the words are written on the letter itself
    this.captionEl.innerHTML = (s.speaker ? `<b>${s.speaker}</b><br>` : '') + s.caption + '<div class="cap-hint">Click / Space to continue · Esc to skip</div>';
    this.captionEl.classList.remove('hidden');
  }
  next() {
    if (this.done) return;
    const cur = this.scenes[this.index];
    if (cur.reveal && this.t < cur.reveal()) { this.t = cur.reveal(); return; } // first press finishes the writing
    if (this.index < this.scenes.length - 1) { this.index++; this.t = 0; this.show(); }
    else this.finish();
  }
  finish() {
    if (this.done) return;
    this.done = true;
    this.captionEl.classList.add('hidden');
    this.onDone();
  }
  update(dt) { if (!this.done) { this.t += dt; const s = this.scenes[this.index]; if (this.t > (s.hold ? s.hold() : 9)) this.next(); } }
  draw() {
    if (this.done) return;
    const ctx = this.ctx;
    this.scenes[this.index].draw(ctx, this.t, this.chars);
    const fadeIn = Math.max(0, 1 - this.t / 0.8);
    if (fadeIn > 0) { ctx.fillStyle = `rgba(0,0,0,${fadeIn})`; ctx.fillRect(0, 0, W, H); }
  }
}
