import { emit } from '../socket.js';
import { Logo, useNow } from '../components/ui.jsx';

const SAMPLES = {
  classic: ["משלוחי וולט בחינם לכל החיים. הקאץ': ", 'השליח נשאר לאכול איתך'],
  tenBut: ['נראה/ית מיליון דולר ומבשל/ת מדהים — סבבה והכל, אבל ', 'מוחא/ת כפיים כשהמטוס נוחת'],
};

function Typewriter({ elapsed, mode }) {
  const [sample, twist] = SAMPLES[mode] || SAMPLES.classic;
  const n = Math.max(0, Math.floor((elapsed - 900) / 80));
  return (
    <div className="glass w-[min(36rem,90vw)] rounded-[2rem] p-5 text-right text-2xl shadow-[0_0_50px_rgb(34_228_255/0.25)]">
      <div className="mb-3 flex justify-center"><span className="h-1.5 w-16 rounded-full bg-white/20" /></div>
      <span className="text-white/70">{sample}</span>
      <span className="rounded bg-agree/20 px-1 font-bold text-white">{twist.slice(0, n)}</span>
      <span className="animate-blink text-agree">|</span>
    </div>
  );
}

function VoteScene({ labels }) {
  const flyers = [
    ['🦊', '-180px', '40px', 0], ['🐙', '180px', '40px', 250], ['🦄', '-150px', '90px', 500],
    ['🐸', '160px', '95px', 750], ['🐼', '-200px', '120px', 1000], ['🐯', '200px', '120px', 1250],
  ];
  return (
    <div className="relative flex h-52 w-[min(40rem,90vw)] items-end justify-between">
      <div className="z-10 rounded-3xl bg-agree px-8 py-5 font-display text-3xl font-black text-ink shadow-[0_0_40px_rgb(34_228_255/0.5)]">{labels.agreeIcon} {labels.agreeShort}</div>
      <div className="z-10 rounded-3xl bg-disagree px-8 py-5 font-display text-3xl font-black shadow-[0_0_40px_rgb(255_43_214/0.5)]">{labels.disagreeIcon} {labels.disagreeShort}</div>
      {flyers.map(([e, dx, dy, delay]) => (
        <span key={e} className="absolute left-1/2 top-0 text-5xl animate-fly" style={{ '--dx': dx, '--dy': dy, animationDelay: `${800 + delay}ms`, animationDuration: '1.6s' }}>{e}</span>
      ))}
    </div>
  );
}

/** Three example splits: the closer to 50/50, the more points. */
function ScoreScene() {
  const rows = [
    { agree: 50, pts: '+1,000', color: 'text-lime', tag: '🎯' },
    { agree: 75, pts: '+500', color: 'text-sun', tag: '🙂' },
    { agree: 100, pts: '0', color: 'text-disagree', tag: '😬' },
  ];
  return (
    <div className="flex w-[min(38rem,90vw)] flex-col gap-3">
      {rows.map((r, i) => (
        <div key={r.agree} className="flex items-center gap-4 animate-rise" style={{ animationDelay: `${600 + i * 1200}ms`, animationDuration: '0.9s' }}>
          <span className="text-3xl">{r.tag}</span>
          <div className="flex h-9 flex-1 overflow-hidden rounded-full bg-white/10" dir="ltr">
            <div className="flex items-center justify-center bg-agree font-display text-sm font-black text-ink" style={{ width: `${r.agree}%` }}>{r.agree}%</div>
            {r.agree < 100 && <div className="flex flex-1 items-center justify-center bg-disagree font-display text-sm font-black">{100 - r.agree}%</div>}
          </div>
          <span className={`w-24 text-left font-display text-3xl font-black ${r.color}`} dir="ltr">{r.pts}</span>
        </div>
      ))}
    </div>
  );
}

function GuessScene() {
  return (
    <div className="relative flex h-52 w-[min(40rem,90vw)] items-center justify-center gap-5">
      {['🦊', '🐙', '🦄', '🐸'].map((e, i) => (
        <div key={e} className="flex flex-col items-center gap-2 animate-pop" style={{ animationDelay: `${300 + i * 200}ms` }}>
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-panel-2 text-5xl ring-2 ring-white/20">{e}</span>
          <span className="font-display text-2xl font-black text-sun">?</span>
        </div>
      ))}
      <span className="absolute text-8xl animate-scan drop-shadow-[0_0_20px_rgb(255_210_63/0.6)]" style={{ animationDuration: '3.6s' }}>🔍</span>
    </div>
  );
}

function ChaserScene() {
  return (
    <div className="relative flex h-52 items-center justify-center gap-10">
      <span className="text-[8rem] animate-clink-l" style={{ animationDuration: '1.8s' }}>🥃</span>
      <span className="absolute top-6 text-6xl animate-spark" style={{ animationDuration: '1.8s' }}>✨</span>
      <span className="text-[8rem] animate-clink-r" style={{ animationDuration: '1.8s' }}>🥃</span>
    </div>
  );
}

const Em = ({ children }) => <b className="text-sun">{children}</b>;

// label = the rule's name, text = one clear sentence the room can read out loud.
const SCENES = {
  hello: {
    visual: () => (
      <div className="flex flex-col items-center gap-3">
        <div className="text-8xl animate-float">📦</div>
        <div className="text-xl font-bold tracking-widest text-sun/90">יעקב בקופסה מציג</div>
        <Logo className="text-[clamp(4rem,10vw,9rem)] animate-pop" />
      </div>
    ),
    text: ({ mode }) => (mode === 'tenBut' ? <>מצב &quot;סבבה והכל, אבל...&quot; 💘 ככה משחקים:</> : 'ככה משחקים 👇'),
  },
  goal: {
    label: 'המטרה',
    visual: ({ elapsed, mode }) => <Typewriter elapsed={elapsed} mode={mode} />,
    text: () => <>כל אחד מקבל משפט ומשלים אותו כך שהחדר יתפצל בדיוק <Em>50/50</Em> — חצי יזרמו וחצי יחתכו!</>,
  },
  vote: {
    label: 'איך מצביעים',
    visual: ({ labels }) => <VoteScene labels={labels} />,
    text: () => 'כולם קוראים ומצביעים בטלפון: זורמים או חותכים.',
  },
  score: {
    label: 'ניקוד',
    visual: () => <ScoreScene />,
    text: () => <>ככל שהפיצול קרוב יותר ל-50/50 — הכותב מקבל יותר נקודות <span className="whitespace-nowrap">(<Em>עד 1,000!</Em>)</span>. הצבעה פה אחד = 0 נקודות.</>,
  },
  guess: {
    label: 'ניחוש הכותב',
    visual: () => <GuessScene />,
    text: () => <>בנוסף להצבעה, נסו לנחש מי כתב את המשפט (<Em>+200 נק׳</Em> על ניחוש נכון). הכותב — שמור על פוקר פייס!</>,
  },
  chaser: {
    label: "חוק הצ'ייסר",
    visual: () => <ChaserScene />,
    text: () => <>הכותב הצליח לפצל את החדר 50/50? <Em>כולם מרימים צ&apos;ייסר חוץ ממנו!</Em></>,
  },
  go: {
    visual: () => (
      <div className="flex gap-6 font-display text-[clamp(4rem,10vw,8rem)] font-black">
        {['3', '2', '1'].map((n, i) => (
          <span key={n} className="animate-pop" style={{ animationDelay: `${400 + i * 1000}ms` }}>{n}</span>
        ))}
      </div>
    ),
    text: () => '3 סיבובים, בגמר הניקוד x1.5. יאללה, טלפונים ביד!',
  },
};

export default function HostTutorial({ state, offset, onToast }) {
  const now = useNow(offset, 100);
  const raw = Array.isArray(state.tutorial) && state.tutorial.length ? state.tutorial : ['hello', 'go'];
  // accept both {key, ms} objects and plain keys
  const scenes = raw.map((t) => (typeof t === 'string' ? { key: t, ms: 7500 } : { key: t.key, ms: t.ms || 7500 }));
  const baseTotal = scenes.reduce((a, t) => a + t.ms, 0);
  const total = state.phaseDuration || baseTotal;
  const scale = total / baseTotal; // the server may run faster in tests
  const passed = Math.max(0, total - Math.max(0, (state.phaseEndsAt || now) - now));
  let idx = 0;
  let start = 0;
  while (idx < scenes.length - 1 && passed >= start + scenes[idx].ms * scale) { start += scenes[idx].ms * scale; idx += 1; }
  const { key, ms } = scenes[idx];
  const scene = SCENES[key] || SCENES.hello; // unknown slide (e.g. version mismatch) never blanks the screen
  const elapsed = (passed - start) / scale;
  const labels = state.labels || { agreeIcon: '👍', agreeShort: 'זורם', disagreeIcon: '✋', disagreeShort: 'חותך' };
  const ctx = { elapsed, mode: state.mode, labels };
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
          <h1 className="tut-in-later font-display text-[clamp(2rem,4vw,3.8rem)] font-black leading-snug">{scene.text(ctx)}</h1>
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
      <button className="btn absolute left-6 top-6 bg-white/10 px-5 py-2.5 text-lg hover:bg-white/20" onClick={skip}>דלג ⏭</button>
    </main>
  );
}
