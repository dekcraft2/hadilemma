import { useEffect, useRef, useState } from 'react';

export const BLANK = '______';

/** Re-renders on an interval; returns the server-synced "now". */
export function useNow(offset = 0, ms = 250) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + offset), ms);
    return () => clearInterval(t);
  }, [offset, ms]);
  return now;
}

export function useRemaining(state, offset) {
  const now = useNow(offset);
  if (!state?.phaseEndsAt) return { ms: 0, sec: 0, frac: 0 };
  const ms = Math.max(0, state.phaseEndsAt - now);
  return { ms, sec: Math.ceil(ms / 1000), frac: state.phaseDuration ? ms / state.phaseDuration : 0 };
}

/** Steps 0→n on a schedule each time `key` changes (for staged reveal animations). */
export function useStages(key, delays) {
  const [stage, setStage] = useState(0);
  const delaysRef = useRef(delays);
  useEffect(() => {
    setStage(0);
    const timers = delaysRef.current.map((d, i) => setTimeout(() => setStage(i + 1), d));
    return () => timers.forEach(clearTimeout);
  }, [key]);
  return stage;
}

/** Counts up to `value` with an ease-out over `duration` ms once `run` is true. */
export function useCountUp(value, run, duration = 1400) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!run) { setV(0); return undefined; }
    let raf;
    const t0 = performance.now();
    const step = (t) => {
      const p = Math.min(1, (t - t0) / duration);
      setV(Math.round(value * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, run, duration]);
  return v;
}

const RING_COLORS = ['#22e4ff', '#ff2bd6', '#b6ff3b', '#ffd23f', '#ff7a1a', '#a78bfa', '#34d399', '#f472b6', '#60a5fa', '#fb7185'];
export const colorFor = (players, id) => {
  const i = players.findIndex((p) => p.id === id);
  return RING_COLORS[(i < 0 ? 0 : i) % RING_COLORS.length];
};

export function Avatar({ player, color = '#22e4ff', size = 64, dim = false, className = '', badge = null }) {
  return (
    <div className={`relative inline-flex shrink-0 items-center justify-center rounded-full ${className}`}
      style={{
        width: size, height: size, fontSize: size * 0.56,
        background: `radial-gradient(circle at 30% 25%, ${color}55, #1a1236 70%)`,
        boxShadow: `0 0 0 3px ${color}, 0 0 ${size / 3}px ${color}66`,
        opacity: dim ? 0.35 : 1,
        filter: dim ? 'grayscale(0.8)' : 'none',
      }}>
      <span aria-hidden>{player?.avatar ?? '❔'}</span>
      {badge && (
        <span className="absolute -bottom-1 -left-1 flex items-center justify-center rounded-full bg-ink text-sm animate-pop"
          style={{ width: size * 0.42, height: size * 0.42, fontSize: size * 0.24, boxShadow: `0 0 0 2px ${color}` }}>
          {badge}
        </span>
      )}
    </div>
  );
}

export function Logo({ className = '' }) {
  return (
    <div className={`font-display font-black leading-none tracking-tight ${className}`}>
      <span className="neon-text bg-gradient-to-l from-agree via-white to-disagree bg-clip-text text-transparent">הדילמה</span>
    </div>
  );
}

/** Prompt with the blank either empty (underline) or filled with the twist. */
export function PromptText({ text, answer, className = '', answerClass = '' }) {
  const [before, after = ''] = String(text || '').split(BLANK);
  return (
    <p className={`leading-snug ${className}`}>
      {before}
      {answer ? (
        <span className={`mx-1 box-decoration-clone rounded-lg bg-gradient-to-l from-agree/25 to-disagree/25 px-2 font-bold text-white decoration-sun underline decoration-2 underline-offset-8 ${answerClass}`}>
          {answer}
        </span>
      ) : (
        <span className="mx-1 inline-block w-28 border-b-4 border-dashed border-sun align-baseline" />
      )}
      {after}
    </p>
  );
}

export function TimerRing({ sec, frac, size = 120 }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const urgent = sec <= 5;
  return (
    <div className={`relative ${urgent ? 'animate-pulse' : ''}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="8" />
        <circle cx="50" cy="50" r={r} fill="none" strokeLinecap="round" strokeWidth="8"
          stroke={urgent ? '#ff2bd6' : '#22e4ff'}
          strokeDasharray={c} strokeDashoffset={c * (1 - frac)}
          style={{ transition: 'stroke-dashoffset 0.25s linear', filter: `drop-shadow(0 0 6px ${urgent ? '#ff2bd6' : '#22e4ff'})` }} />
      </svg>
      <div className={`absolute inset-0 flex items-center justify-center font-display font-black ${urgent ? 'text-disagree' : 'text-white'}`}
        style={{ fontSize: size * 0.36 }}>
        {sec}
      </div>
    </div>
  );
}

export function TimerBar({ frac, sec }) {
  const urgent = sec <= 5;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
      <div className={`h-full rounded-full ${urgent ? 'bg-disagree' : 'bg-agree'}`}
        style={{ width: `${frac * 100}%`, transition: 'width 0.25s linear', boxShadow: '0 0 12px currentColor' }} />
    </div>
  );
}

export function Toast({ message, onDone }) {
  // Keep the latest callback without restarting the timer on every parent re-render.
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!message) return undefined;
    const t = setTimeout(() => done.current(), 3200);
    return () => clearTimeout(t);
  }, [message]);
  if (!message) return null;
  return (
    <div className="fixed inset-x-0 top-4 z-50 flex justify-center px-4">
      <div className="glass animate-pop rounded-2xl px-5 py-3 text-center font-bold text-white shadow-2xl">{message}</div>
    </div>
  );
}

export const fmt = (n) => Number(n || 0).toLocaleString('he-IL');

/** "+250" that stays "+250" inside right-to-left text. */
export const Plus = ({ n }) => <span dir="ltr" className="inline-block">+{fmt(n)}</span>;
