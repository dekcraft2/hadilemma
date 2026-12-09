// Shared bits for "הנפצה" (host + phones).
import { BLANK } from '../components/ui.jsx';

export function HzLogo({ className = '' }) {
  return (
    <div className={`font-display font-black leading-none tracking-tight ${className}`}>
      <span className="bg-gradient-to-l from-flame via-sun to-disagree bg-clip-text text-transparent drop-shadow-[0_0_28px_rgb(255_43_214/0.4)]">הנפצה</span>
      <span className="mr-2 inline-block animate-wiggle">💥</span>
    </div>
  );
}

export const playerById = (state, id) => state.players.find((p) => p.id === id);

export const ROUND_INFO = {
  1: { icon: '🥊', title: 'ראש בראש!', sub: '2 כותרות לכל אחד. כל כותרת יוצאת לקרב מול מישהו אחר בחדר' },
  2: { icon: '🔥', title: 'סבב 2: מתחממים', sub: 'כותרות חדשות, יריבים חדשים. הניקוד מצטבר' },
  3: { icon: '📰', title: 'כותרות מהעיתון', sub: 'כולם מקבלים את אותה כותרת. מדרגים מקום ראשון ושני · ניקוד x1.5' },
};

/** Both sides of a battle: A on the right (first in RTL), B on the left. */
export const SIDES = {
  a: { color: '#22e4ff', label: 'א', ring: 'ring-agree', text: 'text-agree', bg: 'bg-agree' },
  b: { color: '#ff2bd6', label: 'ב', ring: 'ring-disagree', text: 'text-disagree', bg: 'bg-disagree' },
};

/** The prompt with its blank: an empty dashed line, or filled with an answer. */
export function HzPrompt({ text, answer, className = '', fillClass = '' }) {
  const [before, after = ''] = String(text || '').split(BLANK);
  return (
    <p className={`leading-snug ${className}`}>
      {before}
      {answer ? (
        <span className={`mx-1 box-decoration-clone rounded-lg bg-gradient-to-l from-flame/30 to-disagree/30 px-2 font-bold text-white ${fillClass}`}>{answer}</span>
      ) : (
        <span className="mx-1 inline-block w-24 border-b-4 border-dashed border-flame align-baseline" />
      )}
      {after}
    </p>
  );
}
