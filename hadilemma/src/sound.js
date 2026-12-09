// All sound effects are synthesized live with the Web Audio API: no audio files.

let ctx = null;
let master = null;
let enabled = localStorage.getItem('hadilemma.sound') !== 'off';

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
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
}

function tone(freq, { at = 0, dur = 0.15, type = 'sine', vol = 0.25, to = null, attack = 0.005 } = {}) {
  const c = ac();
  if (!c || !enabled) return;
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

function noise({ at = 0, dur = 0.3, vol = 0.2, from = 400, to = 4000, q = 1.2 } = {}) {
  const c = ac();
  if (!c || !enabled) return;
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
};

export function vibrate(pattern) {
  try { navigator.vibrate?.(pattern); } catch { /* not supported */ }
}
