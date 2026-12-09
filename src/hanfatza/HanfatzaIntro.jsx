import { emit } from '../socket.js';
import { useNow } from '../components/ui.jsx';
import { HzLogo, HzPrompt } from './common.jsx';

const DEMO_PROMPT = 'נתפסתי על 140 קמ"ש באיילון כי ______';
const DEMO_ANSWER = 'השווארמה במושב האחורי התחילה להתקרר';

function TaskVisual({ elapsed }) {
  const cards = ['איחרתי לעבודה כי ______', 'כותרת: חתול נבחר לוועד הבית. ההבטחה שלו: ______'];
  return (
    <div className="glass w-[min(30rem,88vw)] rounded-[2rem] p-5 text-right shadow-[0_0_50px_rgb(255_122_26/0.25)]">
      <div className="mb-3 flex justify-center"><span className="h-1.5 w-16 rounded-full bg-white/20" /></div>
      <div className="mb-3 text-base text-white/60">📱 הטלפון שלך</div>
      <div className="flex flex-col gap-3">
        {cards.map((c, i) => (
          <div key={c} className={`rounded-2xl bg-panel-2 px-4 py-3 text-xl font-bold transition-all duration-700 ${elapsed > 700 + i * 900 ? 'opacity-100' : 'translate-y-3 opacity-0'}`}>
            <span className="ml-2 rounded-full bg-flame px-2 text-sm font-black text-ink">{i + 1}/2</span>
            <HzPrompt text={c} className="inline" />
          </div>
        ))}
      </div>
    </div>
  );
}

function InflateVisual({ elapsed }) {
  const n = Math.max(0, Math.floor((elapsed - 900) / 75));
  const done = n >= DEMO_ANSWER.length;
  return (
    <div className="relative">
      <div className="glass w-[min(40rem,90vw)] rounded-[2rem] px-7 py-6 text-right font-display text-[clamp(1.4rem,2.6vw,2.2rem)] font-black shadow-[0_0_50px_rgb(255_43_214/0.25)]">
        <HzPrompt text={DEMO_PROMPT} answer={n ? `${DEMO_ANSWER.slice(0, n)}${done ? '' : '|'}` : null} />
      </div>
      {done && <span className="absolute -left-6 -top-10 text-7xl animate-pop">💥</span>}
    </div>
  );
}

function BattleVisual({ elapsed }) {
  const votesIn = elapsed > 2200;
  const pct = votesIn ? Math.min(75, Math.round(((elapsed - 2200) / 1400) * 75)) : 0;
  const cards = [
    { text: 'השווארמה במושב האחורי התחילה להתקרר', color: '#22e4ff', pct },
    { text: 'סבתא שלי אמרה "סע" ואני לא מתווכח עם סבתא', color: '#ff2bd6', pct: votesIn ? Math.round((pct / 75) * 25) : 0 },
  ];
  return (
    <div className="flex w-[min(50rem,92vw)] items-center gap-4">
      {cards.map((c, i) => (
        <div key={c.text} className="contents">
          {i === 1 && <div className="font-display text-5xl font-black text-sun animate-pop">VS</div>}
          <div className="glass flex flex-1 flex-col gap-3 rounded-3xl p-5 text-right animate-rise"
            style={{ boxShadow: `0 0 0 3px ${c.color}, 0 0 30px ${c.color}44`, animationDelay: `${300 + i * 500}ms` }}>
            <div className="text-xl font-bold leading-snug">{c.text}</div>
            <div className="h-3 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full" style={{ width: `${c.pct}%`, background: c.color, transition: 'width 0.2s linear' }} />
            </div>
            <div className="font-display text-3xl font-black" style={{ color: c.color }} dir="ltr">{c.pct}%</div>
          </div>
        </div>
      ))}
    </div>
  );
}

const SCENES = {
  task: {
    label: 'המשימה',
    visual: (c) => <TaskVisual {...c} />,
    text: 'כל אחד מקבל 2 כותרות יבשות או תירוצים רגילים לטלפון.',
  },
  inflate: {
    label: 'הניפוח',
    visual: (c) => <InflateVisual {...c} />,
    text: 'תמציאו לכל כותרת את ההנפצה או ההגזמה הכי מצחיקה ומוגזמת שאפשר!',
  },
  battle: {
    label: 'ראש בראש',
    visual: (c) => <BattleVisual {...c} />,
    text: 'התשובות עולות לקרב אנונימי על המסך\u00a0— והחדר מצביע מי לקח.', // nbsp keeps the dash off the start of a line
  },
  chaser: {
    label: "חוק הצ'ייסר",
    visual: () => <div className="text-[8rem] leading-none animate-wiggle">💥🥃</div>,
    text: "הפסדתם בנוקאאוט (0 קולות) או סיימתם בתיקו 50/50? מרימים צ'ייסר!",
  },
};

export default function HanfatzaIntro({ state, offset, onToast }) {
  const now = useNow(offset, 100);
  const raw = state.tutorial?.length ? state.tutorial : [{ key: 'task', ms: 7500 }];
  const scenes = raw.filter((t) => SCENES[t.key]).map((t) => ({ key: t.key, ms: t.ms || 7500 }));
  const baseTotal = scenes.reduce((a, t) => a + t.ms, 0);
  const total = state.phaseDuration || baseTotal;
  const scale = total / baseTotal;
  const passed = Math.max(0, total - Math.max(0, (state.phaseEndsAt || now) - now));
  let idx = 0;
  let start = 0;
  while (idx < scenes.length - 1 && passed >= start + scenes[idx].ms * scale) { start += scenes[idx].ms * scale; idx += 1; }
  const { key, ms } = scenes[idx];
  const scene = SCENES[key];
  const elapsed = (passed - start) / scale;

  const skip = async () => {
    const res = await emit('host:next');
    if (!res.ok) onToast(res.error);
  };

  return (
    <main className="relative flex min-h-[calc(100dvh-6rem)] flex-col items-center justify-center gap-8 px-6 text-center">
      <HzLogo className="absolute right-8 top-6 text-5xl" />
      <div key={key} className="tut-in flex flex-col items-center gap-8">
        <div className="flex min-h-52 items-center justify-center">{scene.visual({ elapsed })}</div>
        <div className="flex max-w-5xl flex-col items-center gap-4">
          <div className="tut-in-late flex items-center gap-3 font-display text-[clamp(1.4rem,2.4vw,2.2rem)] font-black text-flame">
            <span className="inline-flex h-[1.5em] w-[1.5em] items-center justify-center rounded-full bg-flame text-ink">{idx + 1}</span>
            {scene.label}
          </div>
          <h1 className="tut-in-later font-display text-[clamp(2rem,3.8vw,3.6rem)] font-black leading-snug">{scene.text}</h1>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {scenes.map((t, i) => (
          <span key={t.key} className="relative h-2.5 overflow-hidden rounded-full bg-white/20 transition-all duration-700" style={{ width: i === idx ? 56 : 10 }}>
            <span className="absolute inset-y-0 right-0 rounded-full bg-flame"
              style={{ width: i < idx ? '100%' : i === idx ? `${Math.min(100, (elapsed / ms) * 100)}%` : '0%', transition: 'width 0.1s linear' }} />
          </span>
        ))}
      </div>
      <button className="btn absolute left-6 top-6 bg-flame px-7 py-3.5 text-2xl text-ink shadow-[0_0_30px_rgb(255_122_26/0.5)] hover:brightness-110" onClick={skip}>
        דלג על ההסבר ⏭
      </button>
    </main>
  );
}
