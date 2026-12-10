// In-engine, skippable pixel-art cinematic: still frames with pans, fades and captions.
import { blob } from './render.js';
import { sceneCity, sceneTravel, sceneArrival } from './intro-art.js';

const W = 640, H = 480;
export const LETTER = 'My dear little one, Willowmere has forgotten how to bloom. I have left you my cottage and garden. ' +
  'Take care of this place, and perhaps it will take care of you. Love, Grandma.';

function rect(ctx, c, x, y, w, h) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); }
function big(ctx, sprite, x, y, s) { ctx.drawImage(sprite, Math.round(x), Math.round(y), sprite.width * s, sprite.height * s); }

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
    ctx.font = '11px "Upheaval", "Lucida Console", Consolas, monospace'; ctx.textAlign = 'center'; ctx.fillStyle = '#f4ead2';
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
