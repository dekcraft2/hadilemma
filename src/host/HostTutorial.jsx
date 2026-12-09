import { emit } from '../socket.js';
import { Logo, useNow } from '../components/ui.jsx';

const SAMPLE = 'אתה זורם — אבל רק בתנאי ש';
const SAMPLE_TWIST = 'מישהו אחר עושה את ההתחשבנות בביט';

function Typewriter({ elapsed }) {
  const n = Math.max(0, Math.floor((elapsed - 300) / 55));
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

function VoteScene() {
  const flyers = [
    ['🦊', '-180px', '40px', 0], ['🐙', '180px', '40px', 150], ['🦄', '-150px', '90px', 300],
    ['🐸', '160px', '95px', 450], ['🐼', '-200px', '120px', 600],
  ];
  return (
    <div className="relative flex h-56 w-[min(40rem,90vw)] items-end justify-between">
      <div className="z-10 rounded-3xl bg-agree px-8 py-5 font-display text-3xl font-black text-ink shadow-[0_0_40px_rgb(34_228_255/0.5)]">👍 זורם</div>
      <div className="z-10 rounded-3xl bg-disagree px-8 py-5 font-display text-3xl font-black shadow-[0_0_40px_rgb(255_43_214/0.5)]">✋ חותך</div>
      {flyers.map(([e, dx, dy, delay]) => (
        <span key={e} className="absolute left-1/2 top-0 text-5xl animate-fly" style={{ '--dx': dx, '--dy': dy, animationDelay: `${delay}ms` }}>{e}</span>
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
    caption: 'איך משחקים? 15 שניות, מבטיחים',
  },
  write: {
    visual: ({ elapsed }) => <Typewriter elapsed={elapsed} />,
    caption: 'משלימים את הדילמה בטלפון',
    sub: 'המטרה: תנאי שיפצל את החדר בדיוק 50/50. כולם מסכימים? 0 נקודות.',
  },
  vote: {
    visual: () => <VoteScene />,
    caption: 'כולם מצביעים: זורם או חותך',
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
          <span key={n} className="animate-pop" style={{ animationDelay: `${i * 650}ms` }}>{n}</span>
        ))}
      </div>
    ),
    caption: '3 סיבובים. בגמר הניקוד כפול.',
    sub: 'יאללה, טלפונים ביד!',
  },
};

export default function HostTutorial({ state, offset, onToast }) {
  const now = useNow(offset, 100);
  const scenes = state.tutorial || ['hello', 'go'];
  const total = state.phaseDuration || 1;
  const sceneMs = total / scenes.length;
  const passed = Math.max(0, total - Math.max(0, (state.phaseEndsAt || now) - now));
  const idx = Math.min(scenes.length - 1, Math.floor(passed / sceneMs));
  const key = scenes[idx];
  const scene = SCENES[key];
  const elapsed = passed - idx * sceneMs;
  const numbered = scenes.filter((k) => k !== 'hello' && k !== 'go');
  const stepNo = numbered.indexOf(key) + 1;

  const skip = async () => {
    const res = await emit('host:next');
    if (!res.ok) onToast(res.error);
  };

  return (
    <main className="relative flex min-h-[calc(100dvh-6rem)] flex-col items-center justify-center gap-8 px-6 text-center">
      <div key={key} className="flex flex-col items-center gap-8 animate-rise">
        <div className="flex min-h-64 items-center justify-center">{scene.visual({ elapsed })}</div>
        <div className="flex max-w-4xl flex-col items-center gap-3">
          <h1 className="font-display text-[clamp(2rem,4.4vw,4rem)] font-black leading-tight">
            {stepNo > 0 && <span className="ml-3 inline-flex h-[1.3em] w-[1.3em] items-center justify-center rounded-full bg-sun align-middle text-[0.7em] text-ink">{stepNo}</span>}
            {scene.caption}
          </h1>
          {scene.sub && <p className="text-[clamp(1.1rem,2vw,1.7rem)] text-white/70">{scene.sub}</p>}
        </div>
      </div>
      <div className="flex gap-2">
        {scenes.map((k, i) => (
          <span key={k} className={`h-2.5 rounded-full transition-all duration-300 ${i === idx ? 'w-10 bg-sun' : i < idx ? 'w-2.5 bg-white/60' : 'w-2.5 bg-white/20'}`} />
        ))}
      </div>
      <button className="btn absolute left-6 top-6 bg-white/10 px-5 py-2.5 text-lg hover:bg-white/20" onClick={skip}>דלג ⏭</button>
    </main>
  );
}
