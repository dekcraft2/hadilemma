import { emit } from '../socket.js';
import { useNow } from '../components/ui.jsx';
import { SvLogo } from './common.jsx';

const TIERS_FALLBACK = [
  { key: 'elegant', label: 'יצא מזה באלגנטיות', points: 1000, icon: '🎩', color: '#b6ff3b' },
  { key: 'out', label: 'יצא מזה', points: 750, icon: '🏃', color: '#22e4ff' },
  { key: 'barely', label: 'שרד בקושי', points: 500, icon: '🩹', color: '#ffd23f' },
  { key: 'humiliated', label: 'הושפל', points: 250, icon: '🙈', color: '#ff7a1a' },
  { key: 'dead', label: 'מת', points: 0, icon: '💀', color: '#ff2bd6' },
];

function MatchVisual({ elapsed }) {
  const faces = ['🦊', '🐙', '🦄', '🐸', '🐼'];
  const chosen = elapsed > 2600;
  return (
    <div className="flex flex-col items-center gap-6">
      <div className="glass max-w-2xl rounded-3xl px-8 py-5 font-display text-3xl font-black">😱 נתקע/ת במעלית עם האקס/ית ואמא שלו/ה, ל-4 שעות</div>
      <div className="flex gap-5">
        {faces.map((f, i) => (
          <span key={f} className={`relative text-6xl transition-all duration-700 ${chosen ? (i === 2 ? 'scale-125' : 'opacity-30') : 'animate-float'}`}
            style={{ animationDelay: `${i * 200}ms` }}>
            {f}
            {chosen && i === 2 && (
              <span className="absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-sun px-3 py-0.5 text-base font-black text-ink animate-pop" dir="ltr">🧵 +400</span>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

function WriteVisual({ elapsed }) {
  const text = 'מתחזה לטכנאי/ת מעליות ויוצא/ת דרך התקרה';
  const n = Math.max(0, Math.floor((elapsed - 800) / 70));
  return (
    <div className="glass w-[min(34rem,90vw)] rounded-[2rem] p-5 text-right text-2xl shadow-[0_0_50px_rgb(255_210_63/0.25)]">
      <div className="mb-3 flex justify-center"><span className="h-1.5 w-16 rounded-full bg-white/20" /></div>
      <div className="mb-2 text-base text-white/60">⏱️ 60 שניות · איך יוצאים מזה?</div>
      <span className="rounded bg-sun/20 px-1 font-bold text-white">{text.slice(0, n)}</span>
      <span className="animate-blink text-sun">|</span>
    </div>
  );
}

function RateVisual({ tiers }) {
  return (
    <div className="flex w-[min(36rem,90vw)] flex-col gap-2">
      {tiers.map((t, i) => (
        <div key={t.key} className="flex items-center gap-3 rounded-2xl px-4 py-2 animate-rise"
          style={{ background: `${t.color}22`, boxShadow: `inset 0 0 0 2px ${t.color}`, animationDelay: `${500 + i * 600}ms`, animationDuration: '0.8s' }}>
          <span className="text-3xl">{t.icon}</span>
          <span className="flex-1 text-right font-display text-2xl font-black">{t.label}</span>
          <span className="font-display text-2xl font-black" style={{ color: t.color }} dir="ltr">{t.points.toLocaleString('he-IL')}</span>
        </div>
      ))}
    </div>
  );
}

function ComposeVisual({ elapsed }) {
  const text = 'נתקע/ת בלי סוללה באמצע שום מקום עם הדוד מהחתונה';
  const n = Math.max(0, Math.floor((elapsed - 800) / 70));
  return (
    <div className="glass w-[min(34rem,90vw)] rounded-[2rem] p-5 text-right text-2xl shadow-[0_0_50px_rgb(182_255_59/0.25)]">
      <div className="mb-3 flex justify-center"><span className="h-1.5 w-16 rounded-full bg-white/20" /></div>
      <div className="mb-2 text-base text-white/60">✍️ 60 שניות · הסיטואציה שלך</div>
      <span className="rounded bg-lime/20 px-1 font-bold text-white">{text.slice(0, n)}</span>
      <span className="animate-blink text-lime">|</span>
    </div>
  );
}

const SCENES = {
  hello: {
    visual: () => <div className="text-[9rem] leading-none animate-wiggle">🆘</div>,
    text: () => <><SvLogo className="text-[clamp(3rem,7vw,6rem)]" /><div className="mt-4 text-[clamp(1.4rem,2.6vw,2.4rem)] text-white/80">כל אחד נתקע בסיטואציה. השאלה איך יוצאים ממנה.</div></>,
  },
  compose: {
    label: 'כותבים סיטואציות',
    visual: (c) => <ComposeVisual {...c} />,
    text: () => <>קודם כל, כל אחד כותב בטלפון סיטואציה מטורפת אחת (60 שניות). עליהן נשחק.</>,
  },
  match: {
    label: 'מי נתקע?',
    visual: (c) => <MatchVisual {...c} />,
    text: () => (
      <>
        למי זה הכי יכול לקרות? מצביעים בטלפון, מותר גם לעצמכם.
        <span className="block text-[0.6em] text-sun">כולם בחרו באותו אחד? +400 &quot;תפור עליך&quot;. תיקו? סיבוב הכרעה, ואם עדיין תיקו: גלגל המזל 🎡</span>
      </>
    ),
  },
  write: {
    label: 'תוכנית בריחה',
    visual: (c) => <WriteVisual {...c} />,
    text: () => <>60 שניות לכתוב בטלפון איך יוצאים מהסיטואציה שלכם. חכם, מצחיק או מטורף, העיקר לצאת.</>,
  },
  rate: {
    label: 'החדר שופט',
    visual: (c) => <RateVisual tiers={c.tiers} />,
    text: () => <>כולם מדרגים כל בריחה. הניקוד שלכם הוא הממוצע.</>,
  },
  chaser: {
    label: "חוק הצ'ייסר",
    visual: () => <div className="text-[8rem] leading-none animate-wiggle">💀🥃</div>,
    text: () => <>מי שמת בסיטואציה (ממוצע מתחת ל-150, או שרוב החדר הצביע &quot;מת&quot;) מרים/ה צ&apos;ייסר.</>,
  },
  go: {
    visual: () => <div className="text-[9rem] leading-none animate-pop">🚀</div>,
    text: () => <span className="text-[1.4em] text-sun">יאללה, נכנסים לצרות!</span>,
  },
};

export default function SurviveIntro({ state, offset, onToast }) {
  const now = useNow(offset, 100);
  const raw = state.tutorial?.length ? state.tutorial : [{ key: 'hello', ms: 4500 }];
  const scenes = raw.map((t) => ({ key: t.key, ms: t.ms || 6000 }));
  const baseTotal = scenes.reduce((a, t) => a + t.ms, 0);
  const total = state.phaseDuration || baseTotal;
  const scale = total / baseTotal;
  const passed = Math.max(0, total - Math.max(0, (state.phaseEndsAt || now) - now));
  let idx = 0;
  let start = 0;
  while (idx < scenes.length - 1 && passed >= start + scenes[idx].ms * scale) { start += scenes[idx].ms * scale; idx += 1; }
  const { key, ms } = scenes[idx];
  const scene = SCENES[key] || SCENES.hello;
  const elapsed = (passed - start) / scale;
  const ctx = { elapsed, tiers: state.tiers || TIERS_FALLBACK };
  const rules = scenes.map((t) => t.key).filter((k) => SCENES[k]?.label);
  const stepNo = rules.indexOf(key) + 1;

  const skip = async () => {
    const res = await emit('host:next');
    if (!res.ok) onToast(res.error);
  };

  return (
    <main className="relative flex min-h-[calc(100dvh-6rem)] flex-col items-center justify-center gap-8 px-6 text-center">
      <div key={key} className="tut-in flex flex-col items-center gap-8">
        <div className="flex min-h-52 items-center justify-center">{scene.visual(ctx)}</div>
        <div className="flex max-w-5xl flex-col items-center gap-4">
          {scene.label && (
            <div className="tut-in-late flex items-center gap-3 font-display text-[clamp(1.4rem,2.4vw,2.2rem)] font-black text-sun">
              <span className="inline-flex h-[1.5em] w-[1.5em] items-center justify-center rounded-full bg-sun text-ink">{stepNo}</span>
              {scene.label}
            </div>
          )}
          <h1 className="tut-in-later font-display text-[clamp(2rem,3.8vw,3.6rem)] font-black leading-snug">{scene.text(ctx)}</h1>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {scenes.map((t, i) => (
          <span key={t.key} className="relative h-2.5 overflow-hidden rounded-full bg-white/20 transition-all duration-700" style={{ width: i === idx ? 56 : 10 }}>
            <span className="absolute inset-y-0 right-0 rounded-full bg-sun"
              style={{ width: i < idx ? '100%' : i === idx ? `${Math.min(100, (elapsed / ms) * 100)}%` : '0%', transition: 'width 0.1s linear' }} />
          </span>
        ))}
      </div>
      <button className="btn absolute left-6 top-6 bg-sun px-7 py-3.5 text-2xl text-ink shadow-[0_0_30px_rgb(255_210_63/0.45)] hover:brightness-110" onClick={skip}>
        דלג על ההסבר ⏭
      </button>
    </main>
  );
}
