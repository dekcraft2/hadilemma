import { emit } from '../socket.js';
import { Logo, useNow } from '../components/ui.jsx';

const SAMPLES = {
  classic: ["משלוחי וולט בחינם לכל החיים. הקאץ': ", 'השליח נשאר לאכול איתך'],
  tenBut: ['נראה/ית מיליון דולר ומבשל/ת מדהים — סבבה והכל, אבל ', 'מוחא/ת כפיים כשהמטוס נוחת'],
};

function Typewriter({ elapsed, mode }) {
  const [SAMPLE, SAMPLE_TWIST] = SAMPLES[mode] || SAMPLES.classic;
  const n = Math.max(0, Math.floor((elapsed - 700) / 70));
  const typed = SAMPLE_TWIST.slice(0, n);
  return (
    <div className="glass w-[min(36rem,90vw)] rounded-[2rem] p-5 text-right text-2xl shadow-[0_0_50px_rgb(34_228_255/0.25)]">
      <div className="mb-3 flex justify-center"><span className="h-1.5 w-16 rounded-full bg-white/20" /></div>
      <span className="text-white/70">{SAMPLE}</span>
      <span className="rounded bg-agree/20 px-1 font-bold text-white">{typed}</span>
      <span className="animate-blink text-agree">|</span>
    </div>
  );
}

function VoteScene({ labels }) {
  const flyers = [
    ['🦊', '-180px', '40px', 0], ['🐙', '180px', '40px', 150], ['🦄', '-150px', '90px', 300],
    ['🐸', '160px', '95px', 450], ['🐼', '-200px', '120px', 600],
  ];
  return (
    <div className="relative flex h-56 w-[min(40rem,90vw)] items-end justify-between">
      <div className="z-10 rounded-3xl bg-agree px-8 py-5 font-display text-3xl font-black text-ink shadow-[0_0_40px_rgb(34_228_255/0.5)]">{labels.agreeIcon} {labels.agreeShort}</div>
      <div className="z-10 rounded-3xl bg-disagree px-8 py-5 font-display text-3xl font-black shadow-[0_0_40px_rgb(255_43_214/0.5)]">{labels.disagreeIcon} {labels.disagreeShort}</div>
      {flyers.map(([e, dx, dy, delay]) => (
        <span key={e} className="absolute left-1/2 top-0 text-5xl animate-fly" style={{ '--dx': dx, '--dy': dy, animationDelay: `${600 + delay * 1.6}ms`, animationDuration: '1.4s' }}>{e}</span>
      ))}
    </div>
  );
}

function GuessScene() {
  return (
    <div className="relative flex h-56 w-[min(40rem,90vw)] items-center justify-center gap-5">
      {['🦊', '🐙', '🦄', '🐸'].map((e, i) => (
        <div key={e} className="flex flex-col items-center gap-2 animate-pop" style={{ animationDelay: `${i * 120}ms` }}>
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-panel-2 text-5xl ring-2 ring-white/20">{e}</span>
          <span className="font-display text-2xl font-black text-sun">?</span>
        </div>
      ))}
      <span className="absolute text-8xl animate-scan drop-shadow-[0_0_20px_rgb(255_210_63/0.6)]">🔍</span>
    </div>
  );
}

function ChaserScene() {
  return (
    <div className="relative flex h-56 items-center justify-center gap-10">
      <span className="text-[8rem] animate-clink-l">🥃</span>
      <span className="absolute top-6 text-6xl animate-spark">✨</span>
      <span className="text-[8rem] animate-clink-r">🥃</span>
    </div>
  );
}

const SCENES = {
  hello: {
    visual: () => (
      <div className="flex flex-col items-center gap-3">
        <div className="text-8xl animate-float">📦</div>
        <div className="text-xl font-bold tracking-widest text-sun/90">יעקב בקופסה מציג</div>
        <Logo className="text-[clamp(4rem,10vw,9rem)] animate-pop" />
      </div>
    ),
    caption: ({ mode }) => (mode === 'tenBut' ? 'מצב "סבבה והכל, אבל..." 💘 ככה משחקים' : 'איך משחקים? חצי דקה ואתם מומחים'),
  },
  write: {
    visual: ({ elapsed, mode }) => <Typewriter elapsed={elapsed} mode={mode} />,
    caption: ({ mode }) => (mode === 'tenBut' ? '🚩 כותבים בטלפון את ה"אבל..."' : "✍️ כותבים בטלפון את הקאץ'"),
    sub: ({ mode }) => (mode === 'tenBut'
      ? 'הפרטנר/ית מושלם/ת, אתם ממציאים את הפגם. המטרה: שחצי יזרמו וחצי יחתכו.'
      : "המטרה: קאץ' שיפצל את החדר בדיוק 50/50. כולם זורמים? 0 נקודות."),
  },
  vote: {
    visual: ({ labels }) => <VoteScene labels={labels} />,
    caption: ({ labels }) => `כולם מצביעים: ${labels.agreeShort} או ${labels.disagreeShort}`,
    sub: 'פיצול מושלם = 1,000 נקודות לכותב. מי שעם הרוב מקבל 250.',
  },
  guess: {
    visual: () => <GuessScene />,
    caption: 'מנחשים מי כתב את זה',
    sub: 'ניחוש נכון +200. והכותב? פוקר פייס. אם אף אחד לא מזהה, +250 בונוס.',
  },
  chaser: {
    visual: () => <ChaserScene />,
    caption: "מפצלים 50/50? כולם מרימים צ'ייסר חוץ מהכותב!",
    sub: 'זה העונש היחיד. בלי שלוקים על כל שטות.',
  },
  go: {
    visual: () => (
      <div className="flex gap-4 font-display text-[clamp(4rem,10vw,8rem)] font-black">
        {['3', '2', '1'].map((n, i) => (
          <span key={n} className="animate-pop" style={{ animationDelay: `${400 + i * 900}ms` }}>{n}</span>
        ))}
      </div>
    ),
    caption: '3 סיבובים. בגמר הניקוד x1.5.',
    sub: 'יאללה, טלפונים ביד!',
  },
};

const text = (v, ctx) => (typeof v === 'function' ? v(ctx) : v);

export default function HostTutorial({ state, offset, onToast }) {
  const now = useNow(offset, 100);
  const scenes = state.tutorial?.length ? state.tutorial : [{ key: 'hello', ms: 4000 }, { key: 'go', ms: 4000 }];
  const baseTotal = scenes.reduce((a, t) => a + t.ms, 0);
  const total = state.phaseDuration || baseTotal;
  const scale = total / baseTotal; // the server may run faster in tests
  const passed = Math.max(0, total - Math.max(0, (state.phaseEndsAt || now) - now));
  let idx = 0;
  let start = 0;
  while (idx < scenes.length - 1 && passed >= start + scenes[idx].ms * scale) { start += scenes[idx].ms * scale; idx += 1; }
  const key = scenes[idx].key;
  const scene = SCENES[key];
  const ctx = { elapsed: (passed - start) / scale, mode: state.mode, labels: state.labels };
  const numbered = scenes.map((t) => t.key).filter((k) => k !== 'hello' && k !== 'go');
  const stepNo = numbered.indexOf(key) + 1;

  const skip = async () => {
    const res = await emit('host:next');
    if (!res.ok) onToast(res.error);
  };

  return (
    <main className="relative flex min-h-[calc(100dvh-6rem)] flex-col items-center justify-center gap-8 px-6 text-center">
      <div key={key} className="tut-in flex flex-col items-center gap-8">
        <div className="flex min-h-64 items-center justify-center">{scene.visual(ctx)}</div>
        <div className="flex max-w-4xl flex-col items-center gap-3">
          <h1 className="tut-in-late font-display text-[clamp(2rem,4.4vw,4rem)] font-black leading-tight">
            {stepNo > 0 && <span className="ml-3 inline-flex h-[1.3em] w-[1.3em] items-center justify-center rounded-full bg-sun align-middle text-[0.7em] text-ink">{stepNo}</span>}
            {text(scene.caption, ctx)}
          </h1>
          {scene.sub && <p className="tut-in-later text-[clamp(1.1rem,2vw,1.7rem)] text-white/75">{text(scene.sub, ctx)}</p>}
        </div>
      </div>
      <div className="flex gap-2">
        {scenes.map((t, i) => (
          <span key={t.key} className={`h-2.5 rounded-full transition-all duration-700 ${i === idx ? 'w-10 bg-sun' : i < idx ? 'w-2.5 bg-white/60' : 'w-2.5 bg-white/20'}`} />
        ))}
      </div>
      <button className="btn absolute left-6 top-6 bg-white/10 px-5 py-2.5 text-lg hover:bg-white/20" onClick={skip}>דלג ⏭</button>
    </main>
  );
}
