import { useMemo } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { emit } from '../socket.js';
import { Avatar, Plus, TimerRing, colorFor, fmt, useCountUp, useRemaining, useStages } from '../components/ui.jsx';
import { Toggle, useJoinBase } from '../host/HostScreens.jsx';
import { HzLogo, HzPrompt, ROUND_INFO, SIDES, playerById } from './common.jsx';

const Big = ({ children, className = '' }) => (
  <h1 className={`font-display font-black leading-tight text-[clamp(2rem,4.4vw,4.3rem)] ${className}`}>{children}</h1>
);

const useHostCall = (onToast) => async (ev, payload) => {
  const res = await emit(ev, payload);
  if (!res.ok) onToast?.(res.error);
};

function VoteDots({ voted, total, label = 'הצביעו' }) {
  return (
    <div className="flex items-center gap-4">
      <div className="flex gap-2">
        {Array.from({ length: total }).map((_, i) => (
          <span key={i} className={`h-6 w-6 rounded-full transition-all duration-300 ${i < voted ? 'scale-110 bg-flame shadow-[0_0_14px_#ff7a1a]' : 'bg-white/15'}`} />
        ))}
      </div>
      <div className="font-display text-3xl font-black">{voted}/{total} <span className="text-lg font-normal text-white/60">{label}</span></div>
    </div>
  );
}

const roundTag = (state) => (state.isFinal ? 'סבב 3 · גמר x1.5' : `סבב ${state.round} מתוך ${state.totalRounds}`);

// ───────────────────────── LOBBY ─────────────────────────

export function HzLobby({ state, onToast, onLeave }) {
  const { base, isLocalOnly } = useJoinBase();
  const call = useHostCall(onToast);
  const joinUrl = `${base}/?join=${state.code}`;
  const connected = state.players.filter((p) => p.connected).length;
  const enough = connected >= state.minPlayers;
  const slots = Array.from({ length: state.maxPlayers });
  return (
    <main className="mx-auto grid min-h-[calc(100dvh-6rem)] max-w-7xl items-center gap-8 px-6 py-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <section className="flex flex-col items-center gap-5 text-center">
        <div className="text-sm font-bold tracking-widest text-flame/80">📦 מחוץ לקופסה מציג</div>
        <HzLogo className="whitespace-nowrap text-[clamp(3rem,6vw,5.5rem)]" />
        <p className="-mt-2 text-lg text-white/60">כותרות יבשות נכנסות, הנפצות יוצאות. ראש בראש.</p>
        <p className="text-xl text-white/70">כנסו מהטלפון וסרקו, או הקלידו את הקוד:</p>
        <div className="glass flex w-full max-w-md flex-col items-center gap-4 rounded-3xl p-6 shadow-[0_0_60px_rgb(255_43_214/0.22)]">
          <div className="code-font text-[clamp(4rem,9vw,7.5rem)] font-black leading-none text-flame drop-shadow-[0_0_24px_rgb(255_122_26/0.5)]">{state.code}</div>
          <div className="rounded-2xl bg-white p-3">
            <QRCodeSVG value={joinUrl} size={196} level="M" bgColor="#ffffff" fgColor="#0b0716" />
          </div>
          <div className="text-sm text-white/60" dir="ltr">{base.replace(/^https?:\/\//, '')}</div>
          {isLocalOnly && (
            <p className="text-xs text-sun/90">הכתובת היא localhost, אז טלפונים לא יגיעו אליה. פתחו את המסך דרך כתובת הרשת או המנהרה (ngrok / cloudflared).</p>
          )}
        </div>
        <button className="btn bg-white/10 px-4 py-2 text-base hover:bg-white/20" onClick={() => window.open(joinUrl, '_blank', 'noopener')}>
          🙋 גם אני משחק (נפתח בלשונית חדשה)
        </button>
      </section>

      <section className="flex flex-col gap-6">
        <Big>מי בפנים? <span className="text-flame">{connected}</span><span className="text-white/40">/{state.maxPlayers}</span></Big>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {slots.map((_, i) => {
            const p = state.players[i];
            if (!p) {
              return (
                <div key={`empty-${i}`} className="flex h-28 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-white/10 text-white/25">
                  <span className="text-3xl">＋</span>
                  <span className="text-sm">מחכים...</span>
                </div>
              );
            }
            return (
              <div key={p.id} className="glass group relative flex h-28 flex-col items-center justify-center gap-1.5 rounded-2xl animate-pop">
                <Avatar player={p} color={colorFor(state.players, p.id)} size={52} dim={!p.connected} className={p.connected ? 'animate-float' : ''} />
                <div className="max-w-full truncate px-2 font-display text-lg font-bold">{p.name}</div>
                {!p.connected && <div className="text-xs text-white/50">התנתק</div>}
                <button className="absolute left-2 top-2 hidden rounded-full bg-white/10 px-2 text-xs text-white/70 hover:bg-disagree group-hover:block"
                  onClick={() => call('host:kick', { playerId: p.id })} title="הוצאה מהחדר">✕</button>
              </div>
            );
          })}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="glass flex flex-col justify-center gap-1 rounded-2xl p-4 text-right">
            <div className="font-display text-xl font-black">🥊 3 סבבים</div>
            <div className="text-sm leading-snug text-white/60">סבבים 1–2: שתי כותרות לכל אחד וקרבות ראש בראש. סבב 3: כותרת אחת לכולם, דירוג מקום ראשון ושני, ניקוד x1.5.</div>
          </div>
          <Toggle on={state.drinking} onChange={(on) => call('host:setDrinking', { on })} icon="🥃" color="#ff7a1a"
            title="מצב שתייה"
            desc={state.drinking ? "נוקאאוט (0 קולות), תיקו 50/50 או מקום אחרון בגמר = צ'ייסר" : 'בלי שתייה בכלל. משחקים על נקודות בלבד'} />
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <button className="btn bg-gradient-to-l from-flame to-disagree px-10 py-5 text-3xl text-ink shadow-[0_0_40px_rgb(255_43_214/0.45)] hover:brightness-110"
            disabled={!enough} onClick={() => call('host:start')}>
            התחל משחק 💥
          </button>
          <div className="text-lg text-white/60">
            {enough ? `${connected} שחקנים · ${connected * 2} קרבות + גמר` : `צריך עוד ${state.minPlayers - connected} כדי להתחיל`}
          </div>
          <button className="btn mr-auto bg-white/10 px-4 py-2 text-sm text-white/70 hover:bg-white/20 hover:text-white" onClick={onLeave}>📦 חזרה לספריית המשחקים</button>
        </div>
      </section>
    </main>
  );
}

// ───────────────────────── ROUND INTRO ─────────────────────────

export function HzRoundIntro({ state }) {
  const info = ROUND_INFO[state.round] ?? ROUND_INFO[1];
  return (
    <main className="flex min-h-[calc(100dvh-6rem)] flex-col items-center justify-center gap-6 px-6 text-center">
      <div className="text-2xl font-bold tracking-widest text-white/50">{roundTag(state)}</div>
      <div className="text-[8rem] leading-none animate-pop">{info.icon}</div>
      <Big className="text-[clamp(3rem,8vw,7rem)] text-flame animate-pop">{info.title}</Big>
      <p className="max-w-4xl text-[clamp(1.3rem,2.6vw,2.2rem)] text-white/80">{info.sub}</p>
      <div className="flex gap-3 text-5xl">
        {state.players.map((p, i) => <span key={p.id} className="animate-pop" style={{ animationDelay: `${i * 80}ms` }}>{p.avatar}</span>)}
      </div>
    </main>
  );
}

// ───────────────────────── WRITING ─────────────────────────

export function HzWriting({ state, offset }) {
  const { sec, frac } = useRemaining(state, offset);
  const w = state.writing || {};
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-6xl flex-col items-center justify-center gap-10 px-6 py-6 text-center">
      <div className="flex items-center gap-8">
        <TimerRing sec={sec} frac={frac} size={160} />
        <div className="text-right">
          <div className="text-xl text-white/50">{roundTag(state)}</div>
          <Big>{state.isFinal ? 'כולם מנפחים את אותה כותרת 📰' : 'כולם מנפחים בטלפון ✍️'}</Big>
          <div className="text-xl text-white/70">{w.submittedCount ?? 0} מתוך {w.total ?? 0} הנפצות נשלחו</div>
        </div>
      </div>
      {state.isFinal && w.sharedPrompt && (
        <div className="glass max-w-5xl rounded-[2rem] px-8 py-6 font-display text-[clamp(1.8rem,3.6vw,3.2rem)] font-black shadow-[0_0_70px_rgb(255_43_214/0.22)]">
          <HzPrompt text={w.sharedPrompt} />
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-5">
        {state.players.map((p) => {
          const done = p.tasks && p.done >= p.tasks;
          return (
            <div key={p.id} className="flex w-28 flex-col items-center gap-2">
              <Avatar player={p} color={colorFor(state.players, p.id)} size={76} dim={!p.connected}
                badge={done ? '✅' : p.connected ? '✏️' : '💤'} className={done ? '' : 'animate-float'} />
              <div className={`max-w-full truncate text-lg font-bold ${done ? 'text-lime' : 'text-white/70'}`}>{p.name}</div>
              {p.tasks > 1 && <div className="text-sm text-white/50">{p.done}/{p.tasks}</div>}
            </div>
          );
        })}
      </div>
      <p className="text-lg text-white/50">מי שלא יספיק יקבל תשובת חירום אוטומטית 🤖</p>
    </main>
  );
}

// ───────────────────────── BATTLE ─────────────────────────

function AnswerCard({ side, text, children, dim = false, glow = false, className = '' }) {
  const s = SIDES[side];
  return (
    <div className={`glass relative flex flex-1 flex-col gap-4 rounded-[2rem] p-7 text-right transition-all duration-500 ${dim ? 'opacity-55' : ''} ${className}`}
      style={{ boxShadow: `0 0 0 3px ${s.color}, 0 0 ${glow ? 60 : 30}px ${s.color}${glow ? '88' : '40'}` }}>
      <span className="absolute -top-5 right-6 flex h-10 w-10 items-center justify-center rounded-full font-display text-2xl font-black text-ink" style={{ background: s.color }}>{s.label}</span>
      <div className="font-display text-[clamp(1.6rem,3vw,2.8rem)] font-black leading-snug">{text}</div>
      {children}
    </div>
  );
}

export function HzBattle({ state, offset }) {
  const { sec, frac } = useRemaining(state, offset);
  const b = state.battle;
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-7xl flex-col justify-center gap-8 px-6 py-6">
      <div className="flex items-center justify-between gap-6">
        <div>
          <div className="text-xl text-white/50">{roundTag(state)} · קרב {b.index + 1} מתוך {b.total}</div>
          <div className="font-display text-3xl font-black">מי הנפיץ יותר? 🥊</div>
        </div>
        <TimerRing sec={sec} frac={frac} size={120} />
      </div>
      <div className="glass rounded-[2rem] px-8 py-6 text-center font-display text-[clamp(1.6rem,3.2vw,3rem)] font-black text-white/90">
        <HzPrompt text={b.prompt} />
      </div>
      <div className="flex items-stretch gap-6">
        <AnswerCard side="a" text={b.a} className="animate-rise" />
        <div className="flex items-center font-display text-6xl font-black text-sun animate-pop">VS</div>
        <AnswerCard side="b" text={b.b} className="animate-rise [animation-delay:250ms]" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-6">
        <div className="text-xl text-white/60">
          {b.threePlayer ? 'שלושה שחקנים: גם הכותבים מצביעים, אבל רק לתשובה של היריב' : 'מצביעים בטלפון · הכותבים לא מצביעים על הקרב שלהם'}
        </div>
        <VoteDots voted={b.votedCount ?? 0} total={b.eligibleCount ?? 0} />
      </div>
    </main>
  );
}

// ───────────────────────── BATTLE RESULT ─────────────────────────

function SideResult({ state, side, r, stage }) {
  const s = r[side];
  const p = playerById(state, s.playerId);
  const pct = useCountUp(s.pct, stage >= 2, 1200);
  const pts = useCountUp(s.points - s.bonus, stage >= 2, 1200);
  const knocked = r.knockout && r.knockout !== side;
  const winner = r.knockout === side || r.outcome === side;
  return (
    <AnswerCard side={side} text={s.text} dim={stage >= 3 && knocked} glow={stage >= 3 && winner}
      className={stage >= 3 && winner ? 'scale-[1.03]' : ''}>
      {s.auto && <div className="text-sm text-white/50">🤖 תשובת חירום (נגמר הזמן)</div>}
      <div className={`flex items-center gap-3 transition-all duration-500 ${stage >= 1 ? 'opacity-100' : 'translate-y-3 opacity-0'}`}>
        <Avatar player={p} color={colorFor(state.players, s.playerId)} size={56} className={stage >= 1 ? 'animate-pop' : ''} />
        <div className="font-display text-2xl font-black">{p?.name}</div>
      </div>
      <div className="flex items-center gap-3">
        <div className="h-5 flex-1 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full" style={{ width: `${stage >= 2 ? s.pct : 0}%`, background: SIDES[side].color, transition: 'width 1.2s ease-out', boxShadow: `0 0 14px ${SIDES[side].color}` }} />
        </div>
        <div className="w-24 text-left font-display text-4xl font-black" style={{ color: SIDES[side].color }} dir="ltr">{pct}%</div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="font-display text-3xl font-black"><Plus n={pts} /></div>
        {stage >= 3 && s.bonus > 0 && (
          <span className="rounded-full bg-sun px-4 py-1 font-display text-2xl font-black text-ink animate-pop">💥 הנפצת על! <Plus n={s.bonus} /></span>
        )}
        <div className="mr-auto flex -space-x-1 space-x-reverse text-2xl">
          {stage >= 2 && s.voters.map((v, k) => (
            <span key={v} className="animate-pop" title={playerById(state, v)?.name} style={{ animationDelay: `${k * 90}ms` }}>{playerById(state, v)?.avatar}</span>
          ))}
        </div>
      </div>
    </AnswerCard>
  );
}

export function HzBattleResult({ state, onToast }) {
  const r = state.result;
  const b = state.battle;
  const call = useHostCall(onToast);
  const stage = useStages(`${state.round}-${b.index}`, [500, 1500, 2700, 3600]);
  const headline = r.outcome === 'novotes' ? 'אף אחד לא הצביע 🦗'
    : r.knockout ? '💥 נוקאאוט!'
      : r.tie ? '🤝 תיקו מוחלט!'
        : `${playerById(state, r[r.outcome].playerId)?.name} לקח/ה את זה!`;
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-7xl flex-col justify-center gap-6 px-6 py-4">
      <div className="flex items-center justify-between gap-4">
        <div className="text-xl text-white/50">{roundTag(state)} · קרב {b.index + 1} מתוך {b.total}</div>
        <div className={`font-display text-[clamp(2rem,4vw,3.6rem)] font-black transition-all duration-500 ${stage >= 3 ? 'scale-100 opacity-100' : 'scale-75 opacity-0'} ${r.knockout ? 'text-sun' : 'text-white'}`}>{headline}</div>
      </div>
      <div className="glass rounded-[2rem] px-8 py-4 text-center font-display text-[clamp(1.4rem,2.6vw,2.4rem)] font-black text-white/80">
        <HzPrompt text={r.prompt} />
      </div>
      <div className="flex items-stretch gap-6">
        <SideResult state={state} side="a" r={r} stage={stage} />
        <div className="flex items-center font-display text-5xl font-black text-white/40">VS</div>
        <SideResult state={state} side="b" r={r} stage={stage} />
      </div>
      {stage >= 4 && r.drinkMessage && (
        <div className={`rounded-3xl px-6 py-4 text-center font-display text-[clamp(1.8rem,3.4vw,3.2rem)] font-black animate-pop ${state.drinking ? 'bg-flame/20 text-flame ring-2 ring-flame' : 'text-white/70'}`}>
          {state.drinking ? `🥃 ${r.drinkMessage}` : r.knockout ? `💀 ${playerById(state, r[r.knockout === 'a' ? 'b' : 'a'].playerId)?.name} קיבל/ה 0 קולות` : '🤝 50/50 בדיוק'}
        </div>
      )}
      <div className="flex justify-center">
        <button className="btn bg-white/10 px-6 py-2.5 text-lg hover:bg-white/20" onClick={() => call('host:next')}>
          {b.index + 1 < b.total ? '⏭ לקרב הבא' : '⏭ לטבלה'}
        </button>
      </div>
    </main>
  );
}

// ───────────────────────── SCORES BETWEEN ROUNDS ─────────────────────────

export function HzScores({ state, offset }) {
  const { sec } = useRemaining(state, offset);
  const sorted = useMemo(() => [...state.players].sort((a, b) => b.score - a.score), [state.players]);
  const top = Math.max(1, sorted[0]?.score ?? 1);
  const next = state.round + 1 >= state.totalRounds ? 'הגמר' : `סבב ${state.round + 1}`;
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-5xl flex-col justify-center gap-6 px-6 py-6">
      <div className="flex items-end justify-between">
        <Big>אחרי סבב {state.round} 📊</Big>
        <div className="text-xl text-white/50">{next} בעוד {sec}...</div>
      </div>
      <div className="flex flex-col gap-3">
        {sorted.map((p, i) => {
          const delta = state.roundDeltas?.[p.id] || 0;
          const color = colorFor(state.players, p.id);
          return (
            <div key={p.id} className="glass flex items-center gap-4 rounded-2xl px-4 py-3 animate-rise" style={{ animationDelay: `${i * 70}ms` }}>
              <div className="w-10 text-center font-display text-3xl font-black text-white/50">{i + 1}</div>
              <Avatar player={p} color={color} size={52} />
              <div className="w-40 truncate font-display text-2xl font-bold">{p.name}</div>
              <div className="h-4 flex-1 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full" style={{ width: `${(p.score / top) * 100}%`, background: color, boxShadow: `0 0 14px ${color}`, transition: 'width 1s ease-out' }} />
              </div>
              <div className="w-28 text-left font-display text-3xl font-black">{fmt(p.score)}</div>
              <div className={`w-20 text-left font-bold ${delta ? 'text-lime' : 'text-white/30'}`}><Plus n={delta} /></div>
            </div>
          );
        })}
      </div>
    </main>
  );
}

// ───────────────────────── FINAL VOTE ─────────────────────────

export function HzFinalVote({ state, offset }) {
  const { sec, frac } = useRemaining(state, offset);
  const f = state.finalVote;
  const cols = f.entries.length > 6 ? 'md:grid-cols-3' : 'md:grid-cols-2';
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-7xl flex-col justify-center gap-6 px-6 py-6">
      <div className="flex items-center justify-between gap-6">
        <div>
          <div className="text-xl text-white/50">{roundTag(state)}</div>
          <div className="font-display text-3xl font-black">מדרגים בטלפון: 🥇 מקום ראשון (2) · 🥈 מקום שני (1)</div>
        </div>
        <TimerRing sec={sec} frac={frac} size={120} />
      </div>
      <div className="glass rounded-[2rem] px-8 py-5 text-center font-display text-[clamp(1.6rem,3vw,2.8rem)] font-black shadow-[0_0_60px_rgb(255_43_214/0.2)]">
        📰 <HzPrompt text={f.prompt} className="inline" />
      </div>
      <div className={`grid gap-4 ${cols}`}>
        {f.entries.map((e, i) => (
          <div key={e.key} className="glass flex items-start gap-4 rounded-3xl p-5 text-right animate-rise" style={{ animationDelay: `${i * 90}ms` }}>
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-flame font-display text-2xl font-black text-ink">{i + 1}</span>
            <span className="font-display text-[clamp(1.2rem,2vw,1.8rem)] font-black leading-snug">{e.text}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-6">
        <div className="text-xl text-white/60">אי אפשר להצביע לעצמך · כל התשובות אנונימיות</div>
        <VoteDots voted={f.votedCount} total={f.eligibleCount} />
      </div>
    </main>
  );
}

// ───────────────────────── FINAL RESULT ─────────────────────────

function FinalRow({ state, e, i, count, stage, top }) {
  const p = playerById(state, e.playerId);
  const color = colorFor(state.players, e.playerId);
  // reveal from last place up to first
  const shown = stage >= 1 && stage - 1 >= count - 1 - i;
  const pts = useCountUp(e.points, shown, 1000);
  const last = state.finalResult.lastIds.includes(e.playerId);
  return (
    <div className={`glass flex items-center gap-4 rounded-2xl px-4 py-3 transition-all duration-500 ${shown ? 'opacity-100' : 'translate-x-8 opacity-0'}`}
      style={i === 0 ? { boxShadow: '0 0 0 3px #ffd23f, 0 0 36px #ffd23f55' } : undefined}>
      <div className="w-10 text-center font-display text-3xl font-black text-white/50">{i === 0 ? '👑' : i + 1}</div>
      <Avatar player={p} color={color} size={52} />
      <div className="w-32 truncate font-display text-xl font-bold">{p?.name}</div>
      <div className="flex-1 text-right text-xl font-bold leading-snug">
        {e.auto && <span className="ml-2 text-sm text-white/50">🤖</span>}
        {e.text}
      </div>
      <div className="w-32 text-left text-lg text-white/70">
        {e.firsts.length > 0 && <span className="ml-2">🥇×{e.firsts.length}</span>}
        {e.seconds.length > 0 && <span>🥈×{e.seconds.length}</span>}
      </div>
      <div className="h-3 w-28 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full" style={{ width: shown ? `${(e.votePoints / top) * 100}%` : 0, background: color, transition: 'width 1s ease-out' }} />
      </div>
      <div className={`w-24 text-left font-display text-3xl font-black ${last && state.drinking ? 'text-flame' : 'text-lime'}`}><Plus n={pts} /></div>
    </div>
  );
}

export function HzFinalResult({ state, onToast }) {
  const r = state.finalResult;
  const call = useHostCall(onToast);
  const n = r.ranking.length;
  const delays = Array.from({ length: n + 1 }, (_, i) => 500 + i * 700);
  const stage = useStages('final', delays);
  const top = Math.max(1, ...r.ranking.map((e) => e.votePoints));
  const done = stage >= n + 1;
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-7xl flex-col justify-center gap-4 px-6 py-4">
      <div className="flex items-end justify-between gap-4">
        <Big className="text-[clamp(1.8rem,3.4vw,3rem)]">📰 תוצאות הגמר</Big>
        <div className="text-lg text-white/50">{fmt(r.pool)} נקודות מתחלקות לפי הדירוג</div>
      </div>
      <div className="text-center text-xl text-white/70"><HzPrompt text={r.prompt} /></div>
      <div className="flex flex-col gap-2">
        {r.ranking.map((e, i) => <FinalRow key={e.playerId} state={state} e={e} i={i} count={n} stage={stage} top={top} />)}
      </div>
      {done && r.drinkMessage && state.drinking && (
        <div className="rounded-3xl bg-flame/20 px-6 py-3 text-center font-display text-[clamp(1.6rem,3vw,2.8rem)] font-black text-flame ring-2 ring-flame animate-pop">
          🥃 {r.drinkMessage}
        </div>
      )}
      {r.total === 0 && done && <div className="text-center text-2xl text-white/60">אף אחד לא הצביע בגמר 🦗</div>}
      <div className="flex justify-center">
        <button className="btn bg-white/10 px-6 py-2.5 text-lg hover:bg-white/20" onClick={() => call('host:next')}>⏭ לטקס הסיום</button>
      </div>
    </main>
  );
}

// ───────────────────────── GAME OVER ─────────────────────────

export function HzGameOver({ state, onToast, onLeave }) {
  const call = useHostCall(onToast);
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  const podium = [sorted[1], sorted[0], sorted[2]];
  const heights = ['h-24', 'h-36', 'h-16'];
  const medals = ['🥈', '👑', '🥉'];
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-6xl flex-col items-center justify-center gap-5 px-6 py-4">
      <h1 className="text-center font-display text-[clamp(1.8rem,3.4vw,3.2rem)] font-black">מי הנפיץ הכי חזק? 💥🏆</h1>
      <div className="flex items-end justify-center gap-4">
        {podium.map((p, i) => (p ? (
          <div key={p.id} className="flex w-44 flex-col items-center gap-2 animate-rise" style={{ animationDelay: `${[400, 1000, 0][i]}ms` }}>
            <div className="text-3xl">{medals[i]}</div>
            <Avatar player={p} color={colorFor(state.players, p.id)} size={i === 1 ? 92 : 68} className={i === 1 ? 'animate-float' : ''} />
            <div className="max-w-full truncate font-display text-2xl font-black">{p.name}</div>
            <div className="font-display text-xl text-white/70">{fmt(p.score)}</div>
            <div className={`${heights[i]} flex w-full items-start justify-center rounded-t-2xl pt-2 font-display text-3xl font-black text-white/60 ${i === 1 ? 'bg-gradient-to-t from-disagree/40 to-flame/70' : 'bg-white/10'}`}>
              {[2, 1, 3][i]}
            </div>
          </div>
        ) : <div key={i} className="w-44" />))}
      </div>

      {state.awards?.length > 0 && (
        <div className={`grid w-full max-w-4xl gap-3 ${state.awards.length >= 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
          {state.awards.map((a, i) => {
            const p = playerById(state, a.playerId);
            return (
              <div key={a.key} className="glass flex flex-col items-center gap-0.5 rounded-2xl p-3 text-center animate-pop" style={{ animationDelay: `${1500 + i * 150}ms` }}>
                <div className="text-4xl">{a.icon}</div>
                <div className="font-display text-2xl font-black text-flame">{a.title}</div>
                <div className="text-lg font-bold">{p?.avatar} {p?.name}</div>
                <div className="text-sm text-white/55">{a.detail}</div>
              </div>
            );
          })}
        </div>
      )}

      {sorted.length > 3 && (
        <div className="flex flex-wrap justify-center gap-3 text-white/70">
          {sorted.slice(3).map((p, i) => (
            <span key={p.id} className="glass rounded-full px-4 py-1.5">{i + 4}. {p.avatar} {p.name} · {fmt(p.score)}</span>
          ))}
        </div>
      )}

      <div className="flex gap-4">
        <button className="btn bg-gradient-to-l from-flame to-disagree px-10 py-3 text-3xl text-ink shadow-[0_0_40px_rgb(255_43_214/0.45)] hover:brightness-110" onClick={() => call('host:playAgain')}>
          🔁 שחקו שוב
        </button>
        <button className="btn bg-white/10 px-6 py-4 text-lg hover:bg-white/20" onClick={onLeave}>📦 חזרה לספריית המשחקים</button>
      </div>
    </main>
  );
}
