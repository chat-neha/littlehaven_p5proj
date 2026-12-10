// Cosy generative ambience + soft SFX via WebAudio. Mute preference is a UI preference (localStorage).
// Music: slow, sparse "felt piano" phrases through a long reverb, with plenty of silence between them.
// Nature layer: wind, crickets, birds and a distant dove fade in as the village comes back to life (setLife 0..1).
const MUTE_KEY = 'littlehaven.muted';

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
// Progressions: wistful (village asleep) and warm (village alive). Each chord: [bass, ...tones] in MIDI.
const SAD = [[45, 57, 60, 64, 67], [40, 55, 59, 62, 64], [41, 57, 60, 64, 65], [36, 55, 60, 64, 67]]; // Am7 Em7 Fmaj7 C
const WARM = [[36, 55, 60, 64, 71], [45, 57, 60, 64, 67], [41, 57, 60, 65, 69], [43, 55, 59, 62, 67]]; // Cmaj7 Am7 Fmaj7 G
const SCALE = [60, 62, 64, 67, 69, 72, 74, 76, 79]; // C major pentatonic, two octaves

export class Audio {
  constructor() {
    this.muted = localStorage.getItem(MUTE_KEY) === '1';
    this.ctx = null;
    this.master = null;
    this.life = 0;
    this.nextNote = 0;
    this.beat = 0;
    this.restBars = 0;
    this.natureAt = { cricket: 0, bird: 0, dove: 0 };
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 0.6;
    this.master.connect(c.destination);
    // shared long reverb (generated impulse) for music + nature
    this.reverb = c.createConvolver();
    this.reverb.buffer = this.impulse(3.2, 2.6);
    this.wet = c.createGain(); this.wet.gain.value = 0.55;
    this.reverb.connect(this.wet); this.wet.connect(this.master);
    this.music = c.createGain(); this.music.gain.value = 0.9;
    const tone = c.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 2400;
    this.music.connect(tone); tone.connect(this.master); tone.connect(this.reverb);
    this.nature = c.createGain(); this.nature.gain.value = 1;
    this.nature.connect(this.master); this.nature.connect(this.reverb);
    this.sfxBus = c.createGain(); this.sfxBus.gain.value = 1;
    this.sfxBus.connect(this.master);
    this.startWind?.(); // wind loop is currently disabled (commented out below)
    this.nextNote = c.currentTime + 0.5;
    this.timer = setInterval(() => this.schedule(), 200);
    this.loadSamples();
  }

  setLife(v) {
    this.life = Math.max(0, Math.min(1, v));
    if (this.windGain) this.windGain.gain.setTargetAtTime(0.05 * (1 - this.life) + 0.012, this.ctx.currentTime, 2);
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.6, this.ctx.currentTime, 0.05);
    return this.muted;
  }

  impulse(sec, decay) {
    const c = this.ctx, len = Math.floor(c.sampleRate * sec);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  // Soft felt-piano voice: sine + quiet octave partial, gentle attack, long natural decay.
  piano(freq, when, { vol = 0.06, dur = 3.2, bus = this.music } = {}) {
    const c = this.ctx, t0 = when;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(vol * 0.35, t0 + 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    g.connect(bus);
    for (const [mul, v, type] of [[1, 1, 'sine'], [2, 0.18, 'sine'], [3, 0.05, 'triangle']]) {
      const o = c.createOscillator(), og = c.createGain();
      o.type = type; o.frequency.value = freq * mul; o.detune.value = (Math.random() - 0.5) * 6;
      og.gain.value = v;
      o.connect(og); og.connect(g);
      o.start(t0); o.stop(t0 + dur + 0.1);
    }
  }

  schedule() {
    const c = this.ctx;
    if (!c || this.muted) { if (c) this.nextNote = Math.max(this.nextNote, c.currentTime + 0.3); return; }
    const beatLen = 0.75; // ~80 bpm, played in quarter notes, mostly resting
    while (this.nextNote < c.currentTime + 0.6) {
      const t = this.nextNote, L = this.life;
      const barBeat = this.beat % 4, bar = Math.floor(this.beat / 4);
      if (barBeat === 0) {
        if (this.restBars > 0) this.restBars--;
        else if (Math.random() < 0.12) this.restBars = 1 + Math.floor(Math.random() * 2); // long, Minecraft-style silences
      }
      if (this.restBars === 0) {
        const prog = L < 0.5 ? SAD : WARM;
        const chord = prog[Math.floor(bar / 2) % prog.length];
        if (barBeat === 0 && bar % 2 === 0) {
          this.piano(midi(chord[0]), t, { vol: 0.045, dur: 5 });
          if (Math.random() < 0.6) this.piano(midi(chord[0] + 7), t + 0.05, { vol: 0.025, dur: 4.5 });
        }
        const density = 0.18 + L * 0.3;
        if (Math.random() < density) {
          const lift = L > 0.6 && Math.random() < 0.4 ? 12 : 0;
          const pool = Math.random() < 0.6 ? chord.slice(1) : SCALE.slice(0, 5 + Math.round(L * 4));
          const n = pool[Math.floor(Math.random() * pool.length)] + lift;
          this.piano(midi(n), t, { vol: 0.04 + Math.random() * 0.015, dur: 3 });
          if (L > 0.75 && Math.random() < 0.15) this.piano(midi(n + 4), t + beatLen / 2, { vol: 0.03, dur: 2.5 });
        }
      }
      this.beat++;
      this.nextNote += beatLen;
    }
    this.natureTick(c.currentTime);
  }

  // ---------------- nature layer ----------------
  noiseBuffer(sec) {
    const c = this.ctx, len = Math.floor(c.sampleRate * sec);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + (Math.random() * 2 - 1) * 0.08) * 0.985; d[i] = last * 4; } // brown-ish
    return buf;
  }
/* 
  startWind() {
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.noiseBuffer(6); src.loop = true;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.6;
    const lfo = c.createOscillator(), lfoGain = c.createGain();
    lfo.frequency.value = 0.07; lfoGain.gain.value = 180; lfo.connect(lfoGain); lfoGain.connect(f.frequency); lfo.start();
    this.windGain = c.createGain(); this.windGain.gain.value = 0.05 * (1 - this.life) + 0.012;
    src.connect(f); f.connect(this.windGain); this.windGain.connect(this.master);
    src.start();
  }
    */

  chirp(t, f0, f1, dur, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.nature); o.start(t); o.stop(t + dur + 0.05);
  }

  natureTick(now) {
    const L = this.life, n = this.natureAt;
    if (L >= 0.2 && now >= n.cricket) { // crickets: little trills
      const v = 0.006 + 0.008 * L;
      const f = 4200 + Math.random() * 600;
      for (let i = 0; i < 3 + Math.floor(Math.random() * 3); i++) this.chirp(now + 0.1 + i * 0.07, f, f * 0.97, 0.045, v);
      n.cricket = now + 1.2 + Math.random() * (5 - L * 3);
    }
    if (L >= 0.45 && now >= n.bird) { // songbirds
      const base = 2400 + Math.random() * 1400, notes = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < notes; i++) {
        const up = Math.random() < 0.5;
        this.chirp(now + 0.1 + i * 0.13, base * (up ? 0.85 : 1.2), base * (up ? 1.25 : 0.8), 0.09, 0.012 + 0.01 * L);
      }
      n.bird = now + 2.5 + Math.random() * (9 - L * 5);
    }
    if (L >= 0.7 && now >= n.dove) { // distant dove / cuckoo
      const t = now + 0.2;
      this.chirp(t, 620, 600, 0.35, 0.012); this.chirp(t + 0.45, 520, 500, 0.5, 0.012);
      n.dove = now + 12 + Math.random() * 14;
    }
  }

  // ---------------- SFX (soft, rounded) ----------------
  tone(freq, dur, { type = 'triangle', vol = 0.06, when = 0, slide = 0, attack = 0.008 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.linearRampToValueAtTime(freq + slide, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.sfxBus);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  noise(dur, vol = 0.08, when = 0, freq = 1000) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + when;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(this.sfxBus);
    src.start(t0);
  }

  // Optional recorded sounds (wwwroot/sounds/sounds.json): { "meow": [...], "chop": [...], ... }.
  // Any sound without a recording falls back to its synthesized version.
  async loadSamples() {
    this.samples = { meow: [] };
    try {
      const res = await fetch(new URL('../sounds/sounds.json', import.meta.url), { cache: 'no-cache' });
      if (!res.ok) return;
      const manifest = await res.json();
      for (const [name, files] of Object.entries(manifest)) {
        if (!Array.isArray(files)) continue;
        this.samples[name] ??= [];
        for (const file of files) {
          try {
            const data = await (await fetch(new URL(`../sounds/${file}`, import.meta.url))).arrayBuffer();
            const buf = await this.ctx.decodeAudioData(data);
            // The chopping recording is a run of chops: split it so each swing plays a single hit.
            if (name === 'chop') this.samples.chop.push(...this.splitHits(buf));
            else this.samples[name].push(this.analyse(buf));
          } catch { console.warn(`Could not load sound ${file}`); }
        }
      }
    } catch { /* no manifest: synthesized sounds only */ }
  }

  // Find the separate hits in a recording (sharp rises in loudness) and return one segment per hit.
  splitHits(buf, maxLen = 0.6) {
    const d = buf.getChannelData(0), win = Math.floor(buf.sampleRate * 0.01), env = [];
    for (let i = 0; i + win <= d.length; i += win) {
      let m = 0; for (let j = i; j < i + win; j++) m = Math.max(m, Math.abs(d[j]));
      env.push(m);
    }
    const peak = env.reduce((a, b) => Math.max(a, b), 0) || 1, onsets = [];
    let armed = true;
    env.forEach((v, k) => {
      if (armed && v > peak * 0.35 && (!onsets.length || k - onsets.at(-1) > 15)) { onsets.push(k); armed = false; }
      else if (!armed && v < peak * 0.15) armed = true;
    });
    if (!onsets.length) return [this.analyse(buf)];
    return onsets.map((k, n) => {
      const end = Math.min(onsets[n + 1] ?? env.length, k + maxLen * 100);
      let p = 0; for (let q = k; q < end; q++) p = Math.max(p, env[q]);
      return { buf, peak: p || 1, start: Math.max(0, k / 100 - 0.01), dur: (end - k) / 100 };
    });
  }

  // Measure a recording once: its peak (to normalise loudness) and where the sound starts/ends (to skip silence).
  analyse(buf) {
    let peak = 0;
    for (let ch = 0; ch < buf.numberOfChannels; ch++) for (const v of buf.getChannelData(ch)) peak = Math.max(peak, Math.abs(v));
    const d = buf.getChannelData(0), gate = peak * 0.03;
    let a = 0, b = d.length - 1;
    while (a < b && Math.abs(d[a]) < gate) a++;
    while (b > a && Math.abs(d[b]) < gate) b--;
    return { buf, peak: peak || 1, start: Math.max(0, a / buf.sampleRate - 0.01), dur: (b - a) / buf.sampleRate + 0.05 };
  }

  // Recorded sample, normalised so vol 0.05 sounds as loud as the synthesized meow, with a short fade at both ends.
  // offset/len play just part of the recording (seconds into the trimmed sound).
  playSample(s, { vol, when = 0, rate = 1, offset = 0, len = s.dur, fadeIn = 0.008, fadeOut = 0.03 }) {
    const c = this.ctx, t0 = c.currentTime + when, d = Math.min(len, s.dur - offset), out = d / rate;
    const src = c.createBufferSource(); src.buffer = s.buf; src.playbackRate.value = rate;
    const level = vol * 1.4 / s.peak, g = c.createGain();
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(level, t0 + fadeIn);
    g.gain.setValueAtTime(level, t0 + Math.max(fadeIn + 0.01, out - fadeOut)); g.gain.linearRampToValueAtTime(0, t0 + out);
    src.connect(g); g.connect(this.sfxBus); g.connect(this.reverb);
    src.start(t0, s.start + offset, d); src.stop(t0 + out + 0.02);
  }

  // Play a random recording for `name` if one is loaded; returns false so the caller can synthesize instead.
  sample(name, { vol = 0.05, pitch = 0.08, len, fadeIn, fadeOut } = {}) {
    const list = this.samples?.[name];
    if (!this.ctx || !list?.length) return false;
    const s = list[Math.floor(Math.random() * list.length)];
    const rate = 1 + (Math.random() * 2 - 1) * pitch; // slight random pitch so repeats don't sound identical
    // A long recording (the watering pour) plays a short slice from a random point within it.
    const offset = len && s.dur > len ? Math.random() * (s.dur - len) : 0;
    this.playSample(s, { vol, rate, offset, len: len ?? s.dur, fadeIn, fadeOut });
    return true;
  }

  // A short, high "mew" in the style of game cats: breathy onset, a quick rise then a fall through
  // an "ee -> ow" vowel (two moving formants), several variants, each with a little random pitch.
  meow({ pitch = 1, len = 0.42, vol = 0.05, when = 0 } = {}) {
    if (!this.ctx) return;
    const rate = pitch * (0.9 + Math.random() * 0.2); // random pitch per meow, like Minecraft's cats
    if (this.samples?.meow.length) {
      const pick = this.samples.meow[Math.floor(Math.random() * this.samples.meow.length)];
      return this.playSample(pick, { vol, when, rate });
    }
    const c = this.ctx, t0 = c.currentTime + when;
    const V = [ // variants: [start, peak, end] pitch (Hz), peak position, length multiplier
      [640, 980, 560, 0.3, 1], [700, 1050, 620, 0.25, 0.8], [560, 900, 470, 0.4, 1.25], [760, 1000, 700, 0.5, 0.65],
    ][Math.floor(Math.random() * 4)];
    const L = len * V[4], peak = t0 + L * V[3], end = t0 + L;
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(V[0] * rate, t0);
    o.frequency.exponentialRampToValueAtTime(V[1] * rate, peak);
    o.frequency.exponentialRampToValueAtTime(V[2] * rate, end);
    const vib = c.createOscillator(), vibGain = c.createGain();
    vib.frequency.value = 9; vibGain.gain.value = 0;
    vibGain.gain.setValueAtTime(0, t0); vibGain.gain.linearRampToValueAtTime(18 * rate, end); // vibrato grows into the tail
    vib.connect(vibGain); vibGain.connect(o.frequency);
    const voice = c.createGain(); voice.gain.value = 1;
    o.connect(voice);
    // breathy "h" onset
    const n = c.createBufferSource(); n.buffer = this.breath || (this.breath = this.whiteNoise(0.6));
    const nf = c.createBiquadFilter(); nf.type = 'highpass'; nf.frequency.value = 2500;
    const ng = c.createGain(); ng.gain.setValueAtTime(0.5, t0); ng.gain.exponentialRampToValueAtTime(0.02, t0 + 0.08);
    n.connect(nf); nf.connect(ng); ng.connect(voice);
    // two formants move from "ee" (F2 high) to "ow" (F2 low)
    const out = c.createGain();
    out.gain.setValueAtTime(0, t0);
    out.gain.linearRampToValueAtTime(vol, t0 + 0.03);
    out.gain.setValueAtTime(vol, t0 + L * 0.55);
    out.gain.exponentialRampToValueAtTime(0.0001, end);
    for (const [f0, f1, f2, q, mix] of [[1000, 1300, 750, 4, 1], [2600, 2400, 1100, 6, 0.7]]) {
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q;
      f.frequency.setValueAtTime(f0, t0); f.frequency.linearRampToValueAtTime(f1, peak); f.frequency.linearRampToValueAtTime(f2, end);
      const m = c.createGain(); m.gain.value = mix * 2.6;
      voice.connect(f); f.connect(m); m.connect(out);
    }
    out.connect(this.sfxBus); out.connect(this.reverb);
    o.start(t0); vib.start(t0); n.start(t0);
    o.stop(end + 0.05); vib.stop(end + 0.05); n.stop(t0 + 0.1);
  }

  whiteNoise(sec) {
    const c = this.ctx, len = Math.floor(c.sampleRate * sec), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  // Soft purr: low rumble pulsing ~24 times a second.
  purr(dur = 1.6, when = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t0 = c.currentTime + when;
    const src = c.createBufferSource(); src.buffer = this.noiseBuffer(dur + 0.1);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
    const am = c.createGain(); am.gain.value = 0.5;
    const lfo = c.createOscillator(), depth = c.createGain();
    lfo.frequency.value = 24; depth.gain.value = 0.5; lfo.connect(depth); depth.connect(am.gain);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.022, t0 + 0.25);
    g.gain.setValueAtTime(0.022, t0 + dur - 0.4); g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(am); am.connect(g); g.connect(this.sfxBus);
    src.start(t0); lfo.start(t0); src.stop(t0 + dur + 0.1); lfo.stop(t0 + dur + 0.1);
  }

  bell(notes, gap, vol = 0.05) {
    if (!this.ctx) return;
    notes.forEach((n, i) => this.piano(midi(n), this.ctx.currentTime + i * gap, { vol, dur: 2.2, bus: this.sfxBus }));
  }

  sfx(name) {
    switch (name) {
      case 'step': break;
      case 'plant': this.noise(0.1, 0.06, 0, 600); this.tone(523, 0.12, { type: 'sine', vol: 0.04, when: 0.06 }); break;
      case 'water': if (this.sample('water', { vol: 0.045, pitch: 0.04, len: 1.6, fadeIn: 0.08, fadeOut: 0.5 })) break;
        for (let i = 0; i < 4; i++) this.tone(900 - i * 110, 0.08, { type: 'sine', vol: 0.035, when: i * 0.06 }); break;
      case 'chop': if (this.sample('chop', { vol: 0.07 })) break;
        this.noise(0.14, 0.12, 0, 700); this.tone(150, 0.12, { type: 'sine', vol: 0.06 }); break;
      case 'mine': if (this.sample('mine', { vol: 0.06 })) break;
        this.tone(740, 0.08, { type: 'sine', vol: 0.04 }); this.noise(0.1, 0.08, 0.02, 1800); break;
      case 'pluck': if (this.sample('pluck', { vol: 0.05, pitch: 0.05 })) break; // falls through to harvest
      case 'harvest': this.noise(0.08, 0.05, 0, 900); this.bell([72, 79], 0.08, 0.04); break;
      case 'coin': this.bell([84, 88], 0.07, 0.035); break;
      case 'repair': this.bell([60, 64, 67, 72, 76], 0.14, 0.05); break;
      case 'bloom': this.bell([60, 64, 67, 71, 74, 76, 79, 84], 0.18, 0.05); break;
      case 'meow': this.meow(); break;
      case 'meowHappy': // fed: one bright, happy meow, then a purr
        this.meow({ pitch: 1.12, len: 0.42, vol: 0.06 });
        this.purr(1.8, 0.75);
        break;
      case 'bell': this.bell([79, 84], 0.12, 0.04); break;
      case 'error': this.tone(220, 0.14, { type: 'sine', vol: 0.05 }); this.tone(185, 0.18, { type: 'sine', vol: 0.05, when: 0.1 }); break;
      case 'open': this.tone(660, 0.07, { type: 'sine', vol: 0.035 }); break;
      case 'page': this.noise(0.06, 0.03, 0, 2500); break;
    }
  }
}
