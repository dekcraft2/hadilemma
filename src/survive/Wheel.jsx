import { useEffect, useMemo, useState } from 'react';
import { colorFor } from '../components/ui.jsx';

const SPIN_SHARE = 5 / 6; // of the 6s phase: a 5s spin, then a beat on the winner
const TURNS = 6;

/**
 * "גלגל המזל!": equal slices with the tied players' avatars and names.
 * The server picks the winner; the wheel spins smoothly and lands on that slice.
 */
export default function Wheel({ state, offset, size = 520 }) {
  const { candidateIds, winnerId } = state.wheel;
  const players = candidateIds.map((id) => state.players.find((p) => p.id === id)).filter(Boolean);
  const n = players.length;
  const slice = 360 / n;
  const winIndex = Math.max(0, candidateIds.indexOf(winnerId));

  // Final angle: winner's slice centre under the pointer at the top, plus a little jitter so it feels random.
  const target = useMemo(() => {
    const jitter = (Math.random() - 0.5) * slice * 0.55;
    return TURNS * 360 - (winIndex + 0.5) * slice + jitter;
  }, [winIndex, slice]);

  const spinMs = (state.phaseDuration || 5000) * SPIN_SHARE;
  const [{ angle, ms }, setSpin] = useState(() => {
    const left = (state.phaseEndsAt || 0) - (Date.now() + offset) - (state.phaseDuration || 0) * (1 - SPIN_SHARE);
    // Re-opened mid-spin (e.g. after a refresh): finish the remaining part only.
    return left < 250 ? { angle: target, ms: 0 } : { angle: 0, ms: 0, left };
  });
  const [landed, setLanded] = useState(angle === target);

  useEffect(() => {
    if (angle === target) return undefined;
    const left = Math.min(spinMs, Math.max(300, (state.phaseEndsAt || 0) - (Date.now() + offset) - (state.phaseDuration || 0) * (1 - SPIN_SHARE)));
    let raf2;
    const raf1 = requestAnimationFrame(() => { raf2 = requestAnimationFrame(() => setSpin({ angle: target, ms: left })); });
    const t = setTimeout(() => setLanded(true), left + 60);
    return () => { cancelAnimationFrame(raf1); cancelAnimationFrame(raf2); clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const R = 100;
  const pt = (deg, r) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return [r * Math.cos(rad), r * Math.sin(rad)];
  };

  return (
    <div className="relative" style={{ width: size, height: size }}>
      {/* pointer */}
      <div className="absolute left-1/2 top-[-18px] z-20 -translate-x-1/2 text-6xl drop-shadow-[0_0_12px_rgb(255_210_63/0.8)]" aria-hidden>🔻</div>
      <div className={`absolute inset-0 rounded-full ${landed ? 'shadow-[0_0_90px_rgb(255_210_63/0.55)]' : 'shadow-[0_0_60px_rgb(255_43_214/0.35)]'} transition-shadow duration-500`} />
      <svg viewBox="-104 -104 208 208" className="relative h-full w-full"
        style={{
          transform: `rotate(${angle}deg)`,
          transition: ms ? `transform ${ms}ms cubic-bezier(0.12, 0.72, 0.16, 1)` : 'none',
        }}>
        <circle r="103" fill="#0b0716" stroke="#ffd23f" strokeWidth="3" />
        {players.map((p, i) => {
          const a0 = i * slice;
          const a1 = (i + 1) * slice;
          const [x0, y0] = pt(a0, R);
          const [x1, y1] = pt(a1, R);
          const large = slice > 180 ? 1 : 0;
          const color = colorFor(state.players, p.id);
          const mid = a0 + slice / 2;
          const [ex, ey] = pt(mid, n > 6 ? 78 : 68);
          const [nx, ny] = pt(mid, n > 6 ? 56 : 42);
          const label = n > 6 && p.name.length > 7 ? `${p.name.slice(0, 6)}…` : p.name;
          const win = landed && p.id === winnerId;
          return (
            <g key={p.id}>
              <path d={`M0 0 L${x0} ${y0} A${R} ${R} 0 ${large} 1 ${x1} ${y1} Z`} fill={color}
                fillOpacity={landed ? (win ? 0.95 : 0.25) : i % 2 ? 0.55 : 0.78} stroke="#0b0716" strokeWidth="1.5"
                style={{ transition: 'fill-opacity 0.5s' }} />
              <text x={ex} y={ey} textAnchor="middle" dominantBaseline="central" fontSize={n > 6 ? 15 : 20}
                transform={`rotate(${mid} ${ex} ${ey})`}>{p.avatar}</text>
              <text x={nx} y={ny} textAnchor="middle" dominantBaseline="central" fontSize={n > 6 ? 7 : n > 3 ? 10 : 13}
                fontWeight="900" fill="#0b0716" fontFamily="Rubik, Heebo, sans-serif" direction="rtl"
                transform={`rotate(${mid} ${nx} ${ny})`}>{label}</text>
            </g>
          );
        })}
        <circle r="13" fill="#ffd23f" stroke="#0b0716" strokeWidth="2" />
        <text textAnchor="middle" dominantBaseline="central" fontSize="13">🎲</text>
      </svg>
    </div>
  );
}
