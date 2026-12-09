// All sound effects are synthesized live with the Web Audio API: no audio files.

// Signal chain: voices → master (volume slider) → compressor → make-up gain → speakers.
// The compressor lets everything run loud for a noisy living room without clipping.
let ctx = null;
let master = null;
let analyser = null;
let enabled = localStorage.getItem('hadilemma.sound') !== 'off';
let volume = Math.min(1, Math.max(0, Number(localStorage.getItem('hadilemma.volume') ?? 1)));
const SFX_BOOST = 2.2; // sound effects, relative to their original levels
const MUSIC_BOOST = 2.2; // background music, relative to its original levels (sits under the effects)
const MAKEUP = 1.8; // post-compressor gain

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 6;
    comp.ratio.value = 4;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    const makeup = ctx.createGain();
    makeup.gain.value = MAKEUP;
    // brick-wall-ish limiter as the last stage, so loud moments never clip
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -2;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.1;
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    master.connect(comp).connect(makeup).connect(limiter).connect(ctx.destination);
    limiter.connect(analyser); // level meter tap (used by the automated audio check)
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

/** Peak output level (0..1+) over the last ~40ms. Handy for debugging levels in the console. */
export function outputPeak() {
  if (!analyser) return 0;
  const buf = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(buf);
  let peak = 0;
  for (const v of buf) peak = Math.max(peak, Math.abs(v));
  return peak;
}
if (typeof window !== 'undefined') window.__hadilemmaPeak = outputPeak;

export const getVolume = () => volume;
export function setVolume(v) {
  volume = Math.min(1, Math.max(0, v));
  localStorage.setItem('hadilemma.volume', String(volume));
  if (master) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.03);
}

// Browsers only allow audio after a user gesture: unlock on the first tap/click/key.
if (typeof window !== 'undefined') {
  const unlock = () => { if (enabled) ac(); };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
}

export const isSoundOn = () => enabled;
export function setSoundOn(on) {
  enabled = on;
  localStorage.setItem('hadilemma.sound', on ? 'on' : 'off');
  if (on) ac();
  music.set(M.want); // the master toggle also mutes / resumes the music
}

function tone(freq, { at = 0, dur = 0.15, type = 'sine', vol: baseVol = 0.25, to = null, attack = 0.005 } = {}) {
  const c = ac();
  if (!c || !enabled) return;
  const vol = baseVol * SFX_BOOST;
  const t0 = c.currentTime + at;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise({ at = 0, dur = 0.3, vol: baseVol = 0.2, from = 400, to = 4000, q = 1.2 } = {}) {
  const c = ac();
  if (!c || !enabled) return;
  const vol = baseVol * SFX_BOOST;
  const t0 = c.currentTime + at;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t0);
  f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t0);
  src.stop(t0 + dur + 0.05);
}

const NOTE = (n) => 440 * 2 ** ((n - 69) / 12); // MIDI → Hz

export const sfx = {
  join() {
    tone(NOTE(72), { dur: 0.12, type: 'triangle', vol: 0.3 });
    tone(NOTE(79), { at: 0.08, dur: 0.18, type: 'triangle', vol: 0.3 });
  },
  blip() {
    tone(NOTE(84), { dur: 0.09, type: 'square', vol: 0.08 });
  },
  submit() {
    tone(NOTE(76), { dur: 0.1, type: 'triangle', vol: 0.25 });
    tone(NOTE(83), { at: 0.07, dur: 0.14, type: 'triangle', vol: 0.25 });
  },
  tick(urgent = false) {
    tone(urgent ? 1400 : 950, { dur: 0.05, type: 'square', vol: urgent ? 0.14 : 0.08 });
  },
  whoosh() {
    noise({ dur: 0.45, vol: 0.22, from: 300, to: 5000 });
  },
  start() {
    [60, 64, 67, 72].forEach((n, i) => tone(NOTE(n), { at: i * 0.09, dur: 0.22, type: 'sawtooth', vol: 0.12 }));
    noise({ at: 0.3, dur: 0.5, vol: 0.15, from: 2000, to: 8000 });
  },
  drumroll(seconds = 1.6) {
    const hits = Math.floor(seconds / 0.045);
    for (let i = 0; i < hits; i++) {
      noise({ at: i * 0.045, dur: 0.06, vol: 0.06 + (i / hits) * 0.16, from: 180, to: 260, q: 0.8 });
    }
  },
  perfect() {
    [67, 71, 74, 79, 83].forEach((n, i) => tone(NOTE(n), { at: i * 0.08, dur: 0.35, type: 'triangle', vol: 0.22 }));
    [79, 83, 86].forEach((n) => tone(NOTE(n), { at: 0.45, dur: 0.8, type: 'sine', vol: 0.12 }));
    noise({ at: 0.4, dur: 0.6, vol: 0.12, from: 4000, to: 9000 });
  },
  fail() {
    tone(NOTE(62), { dur: 0.3, type: 'sawtooth', vol: 0.16, to: NOTE(58) });
    tone(NOTE(58), { at: 0.3, dur: 0.3, type: 'sawtooth', vol: 0.16, to: NOTE(55) });
    tone(NOTE(55), { at: 0.6, dur: 0.7, type: 'sawtooth', vol: 0.18, to: NOTE(50) });
  },
  minority() {
    tone(NOTE(72), { dur: 0.16, type: 'square', vol: 0.12 });
    tone(NOTE(67), { at: 0.15, dur: 0.16, type: 'square', vol: 0.12 });
    tone(NOTE(76), { at: 0.32, dur: 0.3, type: 'square', vol: 0.12 });
  },
  drink() {
    // bubbly "glug"
    for (let i = 0; i < 5; i++) tone(260 + i * 40, { at: i * 0.07, dur: 0.09, type: 'sine', vol: 0.2, to: 520 + i * 60 });
  },
  fanfare() {
    const seq = [[67, 0], [67, 0.12], [67, 0.24], [72, 0.4], [76, 0.7], [79, 0.95]];
    seq.forEach(([n, at]) => {
      tone(NOTE(n), { at, dur: 0.35, type: 'sawtooth', vol: 0.12 });
      tone(NOTE(n - 12), { at, dur: 0.35, type: 'triangle', vol: 0.12 });
    });
    tone(NOTE(84), { at: 1.2, dur: 1.2, type: 'triangle', vol: 0.16 });
    noise({ at: 1.1, dur: 1.2, vol: 0.1, from: 3000, to: 10000 });
  },
  // ── "איך יוצאים מזה?" ──
  /** Wheel-of-fortune clicks that slow down over `seconds`. */
  spin(seconds = 4.6) {
    let t = 0;
    let gap = 0.035;
    while (t < seconds) {
      tone(t < seconds * 0.7 ? 1150 : 900, { at: t, dur: 0.03, type: 'square', vol: 0.1 });
      gap *= 1.075;
      t += gap;
    }
  },
  /** Comedic "wah-wah" for a dead escape. */
  dead() {
    [[67, 0], [66, 0.32], [65, 0.64]].forEach(([n, at]) => tone(NOTE(n), { at, dur: 0.3, type: 'sawtooth', vol: 0.13, to: NOTE(n) * 0.98 }));
    tone(NOTE(64), { at: 0.96, dur: 1.1, type: 'sawtooth', vol: 0.15, to: NOTE(58) });
  },
};

export function vibrate(pattern) {
  try { navigator.vibrate?.(pattern); } catch { /* not supported */ }
}

// ───────────────────────── background music ─────────────────────────
// Two tiny synthesized loops, sequenced with a look-ahead scheduler on the Web Audio clock:
//   'intro' – bouncy game-show groove for the tutorial
//   'chill' – soft elevator-jazz loop for writing and voting
// No audio files. Respects both the master sound toggle and the music toggle.

let musicOn = localStorage.getItem('hadilemma.music') !== 'off';
let noiseBuf = null;
const M = { bus: null, want: null, playing: null, timer: null, nextTime: 0, step: 0, stopTimer: null };

function noiseBuffer(c) {
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

function bus() {
  const c = ac();
  if (!c) return null;
  if (!M.bus) {
    M.bus = c.createGain();
    M.bus.gain.value = 0;
    M.bus.connect(master);
  }
  return M.bus;
}

// One note at an absolute time on the music bus.
function note(freq, t, dur, { type = 'triangle', vol: baseVol = 0.05, attack = 0.01, release = null } = {}) {
  const c = ctx;
  const vol = baseVol * MUSIC_BOOST;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + (release ?? dur));
  osc.connect(g).connect(M.bus);
  osc.start(t);
  osc.stop(t + (release ?? dur) + 0.05);
}

function hat(t, baseVol = 0.02, len = 0.04) {
  const c = ctx;
  const vol = baseVol * MUSIC_BOOST;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  const f = c.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = 7000;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(f).connect(g).connect(M.bus);
  src.start(t, Math.random() * 0.5);
  src.stop(t + len + 0.02);
}

function snare(t, baseVol = 0.07) {
  const c = ctx;
  const vol = baseVol * MUSIC_BOOST;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 1800;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
  src.connect(f).connect(g).connect(M.bus);
  src.start(t, Math.random() * 0.5);
  src.stop(t + 0.2);
}

function kick(t, baseVol = 0.22) {
  const c = ctx;
  const vol = baseVol * MUSIC_BOOST;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.frequency.setValueAtTime(140, t);
  osc.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
  osc.connect(g).connect(M.bus);
  osc.start(t);
  osc.stop(t + 0.25);
}

const hz = (n) => 440 * 2 ** ((n - 69) / 12);

const TRACKS = {
  // Countdown groove for writing escape plans ("איך יוצאים מזה?"): Am – F – C – G, four on the floor
  upbeat: {
    bpm: 128,
    bars: 4,
    chords: [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]],
    lead: [76, 72, 69, 72, 77, 72, 69, 72, 79, 76, 72, 76, 74, 71, 67, 71],
    play(step, t, sd) {
      const bar = Math.floor(step / 16) % this.bars;
      const s = step % 16;
      const ch = this.chords[bar];
      if (s % 4 === 0) kick(t, 0.2);
      if (s === 4 || s === 12) snare(t, 0.05);
      if (s % 4 === 2) hat(t, 0.024, 0.06);
      else if (s % 2 === 1) hat(t, 0.01);
      if (s % 2 === 0) note(hz(ch[0] - 24 + (s % 4 === 2 ? 12 : 0)), t, sd * 1.4, { type: 'triangle', vol: 0.1 });
      if (s === 2 || s === 7 || s === 10 || s === 15) ch.forEach((n) => note(hz(n), t, sd * 0.9, { type: 'square', vol: 0.011 }));
      // ticking pluck, like a clock running out
      if (s % 2 === 0) note(hz(this.lead[(bar * 4 + s / 2) % this.lead.length]), t, sd * 0.8, { type: 'sine', vol: 0.03 });
    },
  },
  // Bouncy pop groove: C – G – Am – F
  intro: {
    bpm: 122,
    bars: 4,
    chords: [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]],
    play(step, t, sd) {
      const bar = Math.floor(step / 16) % this.bars;
      const s = step % 16;
      const ch = this.chords[bar];
      if (s % 4 === 0) kick(t);
      if (s === 4 || s === 12) snare(t);
      if (s % 2 === 1) hat(t, 0.018);
      if (s % 2 === 0) note(hz(ch[0] - 24), t, sd * 1.6, { type: 'triangle', vol: 0.1 });
      if (s === 0 || s === 6 || s === 10) ch.forEach((n) => note(hz(n), t, sd * 2.5, { type: 'square', vol: 0.012 }));
      // arpeggio sparkle on the second half of every bar
      if (s >= 8) note(hz(ch[s % 3] + 12), t, sd * 0.9, { type: 'sine', vol: 0.035 });
    },
  },
  // Elevator jazz: Cmaj7 – Am7 – Dm7 – G7, walking bass + vibraphone-ish melody
  chill: {
    bpm: 96,
    bars: 4,
    chords: [[60, 64, 67, 71], [57, 60, 64, 67], [62, 65, 69, 72], [55, 59, 62, 65]],
    bass: [[36, 40, 43, 45], [33, 36, 40, 41], [38, 41, 45, 43], [31, 35, 38, 37]],
    melody: [
      76, null, 79, null, 76, null, 74, null, 72, null, null, null, 71, null, 72, null,
      72, null, 76, null, 72, null, 69, null, 67, null, null, null, 69, null, 71, null,
      74, null, 77, null, 81, null, 79, null, 77, null, null, null, 76, null, 74, null,
      71, null, 74, null, 79, null, 77, null, 74, null, 71, null, null, null, null, null,
    ],
    play(step, t, sd) {
      const bar = Math.floor(step / 16) % this.bars;
      const s = step % 16;
      const swing = s % 4 === 2 ? sd * 0.33 : 0; // lazy swung off-beats
      if (s % 4 === 0) note(hz(this.bass[bar][s / 4]), t, sd * 3.5, { type: 'sine', vol: 0.12 });
      if (s === 0 || s === 10) this.chords[bar].forEach((n) => note(hz(n), t + (s ? swing : 0), sd * (s ? 3 : 6), { type: 'triangle', vol: 0.018, attack: 0.02 }));
      if (s % 4 === 2) hat(t + swing, 0.012, 0.05);
      if (s === 4 || s === 12) hat(t, 0.008, 0.12);
      const m = this.melody[step % this.melody.length];
      if (m) note(hz(m), t + swing, sd * 3, { type: 'sine', vol: 0.04, attack: 0.005, release: sd * 4 });
    },
  },
};

function schedule() {
  const c = ctx;
  const track = TRACKS[M.playing];
  if (!c || !track) return;
  const sd = 60 / track.bpm / 4; // one sixteenth
  if (M.nextTime < c.currentTime) M.nextTime = c.currentTime + 0.05; // tab was asleep: don't burst
  // Background tabs only get ~1 timer tick per second, so queue further ahead there.
  const lookahead = document.hidden ? 1.5 : 0.3;
  while (M.nextTime < c.currentTime + lookahead) {
    track.play(M.step, M.nextTime, sd);
    M.nextTime += sd;
    M.step = (M.step + 1) % (track.bars * 16);
  }
}

function fadeTo(value, seconds) {
  const b = M.bus;
  if (!b) return;
  const now = ctx.currentTime;
  b.gain.cancelScheduledValues(now);
  b.gain.setValueAtTime(b.gain.value, now);
  b.gain.linearRampToValueAtTime(value, now + seconds);
}

const LEVEL = { intro: 0.7, chill: 0.8, upbeat: 0.75 };
let token = 0; // bumps on every start/stop so stale timeouts do nothing

function startTrack(name) {
  if (!bus()) return;
  token += 1;
  clearInterval(M.timer);
  M.playing = name;
  M.stopping = false;
  M.step = 0;
  M.nextTime = ctx.currentTime + 0.1;
  M.timer = setInterval(schedule, 25);
  schedule();
  fadeTo(LEVEL[name], 1.2);
}

function halt(fade = 0.6) {
  if (!M.playing || !ctx) return;
  const mine = ++token;
  M.stopping = true;
  fadeTo(0, fade);
  // keep scheduling under the fade, then stop for real
  setTimeout(() => {
    if (token !== mine) return;
    clearInterval(M.timer);
    M.timer = null;
    M.playing = null;
    M.stopping = false;
  }, fade * 1000 + 80);
}

export const music = {
  /** Ask for a track ('intro' | 'chill') or null for silence. Idempotent. */
  set(name, fade = 0.6) {
    M.want = name;
    if (!name || !enabled || !musicOn) { halt(fade); return; }
    if (M.playing === name) {
      if (M.stopping) { token += 1; M.stopping = false; fadeTo(LEVEL[name], 0.8); }
      return;
    }
    if (M.playing) {
      halt(0.4);
      setTimeout(() => { if (M.want === name) startTrack(name); }, 450);
    } else {
      startTrack(name);
    }
  },
};

export const isMusicOn = () => musicOn;
export function setMusicOn(on) {
  musicOn = on;
  localStorage.setItem('hadilemma.music', on ? 'on' : 'off');
  music.set(M.want);
}

// debug handle for the console / automated audio-level checks
if (typeof window !== 'undefined') window.__snd = { music, sfx, state: M, ctxState: () => ctx && `${ctx.state} t=${ctx.currentTime.toFixed(2)}` };
