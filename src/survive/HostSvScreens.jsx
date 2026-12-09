import { useMemo } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { emit } from '../socket.js';
import { Avatar, Plus, TimerRing, colorFor, fmt, useCountUp, useRemaining, useStages } from '../components/ui.jsx';
import { Toggle, useJoinBase } from '../host/HostScreens.jsx';
import Wheel from './Wheel.jsx';
import { HOW_TEXT, SvLogo, WHEEL_REASON, cycleLabel, playerById } from './common.jsx';

const Big = ({ children, className = '' }) => (
  <h1 className={`font-display font-black leading-tight text-[clamp(2rem,4.4vw,4.3rem)] ${className}`}>{children}</h1>
);

const useHostCall = (onToast) => async (ev, payload) => {
  const res = await emit(ev, payload);
  if (!res.ok) onToast?.(res.error);
};

function Situation({ text, className = '' }) {
  return (
    <div className={`glass rounded-[2rem] px-8 py-7 font-display font-black leading-snug shadow-[0_0_70px_rgb(255_122_26/0.22)] ${className}`}>
      <span className="ml-3">😱</span>{text}
    </div>
  );
}

function VoteDots({ voted, total, label = 'הצביעו' }) {
  return (
    <div className="flex items-center gap-4">
      <div className="flex gap-2">
        {Array.from({ length: total }).map((_, i) => (
          <span key={i} className={`h-6 w-6 rounded-full transition-all duration-300 ${i < voted ? 'scale-110 bg-lime shadow-[0_0_14px_#b6ff3b]' : 'bg-white/15'}`} />
        ))}
      </div>
      <div className="font-display text-3xl font-black">{voted}/{total} <span className="text-lg font-normal text-white/60">{label}</span></div>
    </div>
  );
}

// ───────────────────────── LOBBY ─────────────────────────

function CyclesPicker({ state, onToast }) {
  const call = useHostCall(onToast);
  const current = state.cycles ?? state.autoCycles;
  const options = [
    { n: 1, title: 'סבב אחד', desc: 'כל אחד נתקע בסיטואציה אחת' },
    { n: 2, title: 'שני סבבים', desc: 'כל אחד נתקע פעמיים' },
  ];
  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-3 md:grid-cols-2" role="radiogroup" aria-label="מספר סבבים">
        {options.map((o) => {
          const on = current === o.n;
          return (
            <button key={o.n} type="button" role="radio" aria-checked={on} onClick={() => call('host:setCycles', { cycles: o.n })}
              className={`glass flex items-center gap-3 rounded-2xl p-3 text-right transition-all ${on ? '' : 'opacity-60 hover:opacity-90'}`}
              style={on ? { boxShadow: '0 0 0 2px #ffd23f, 0 0 24px #ffd23f40' } : undefined}>
              <span className="text-4xl">{o.n === 1 ? '1️⃣' : '2️⃣'}</span>
              <span className="flex-1">
                <span className="block font-display text-xl font-black">{o.title}</span>
                <span className="block text-sm text-white/60">{o.desc}</span>
              </span>
              <span className={`flex h-6 w-6 items-center justify-center rounded-full border-2 ${on ? 'border-transparent bg-sun' : 'border-white/30'}`}>
                {on && <span className="h-2.5 w-2.5 rounded-full bg-ink" />}
              </span>
            </button>
          );
        })}
      </div>
      <div className="text-sm text-white/50">
        {state.cycles == null
          ? `נקבע אוטומטית לפי מספר השחקנים (3–4: שני סבבים, 5+: סבב אחד)`
          : <>בחרתם ידנית. <button className="underline hover:text-white" onClick={() => call('host:setCycles', { cycles: null })}>חזרה לאוטומטי</button></>}
      </div>
    </div>
  );
}

export function SvLobby({ state, onToast, onLeave }) {
  const { base, isLocalOnly } = useJoinBase();
  const call = useHostCall(onToast);
  const joinUrl = `${base}/?join=${state.code}`;
  const connected = state.players.filter((p) => p.connected).length;
  const enough = connected >= state.minPlayers;
  const slots = Array.from({ length: state.maxPlayers });
  return (
    <main className="mx-auto grid min-h-[calc(100dvh-6rem)] max-w-7xl items-center gap-8 px-6 py-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <section className="flex flex-col items-center gap-5 text-center">
        <div className="text-sm font-bold tracking-widest text-sun/80">📦 יעקב בקופסה מציג</div>
        <SvLogo className="whitespace-nowrap text-[clamp(2.6rem,4.6vw,4.6rem)]" />
        <p className="-mt-2 text-lg text-white/60">סיטואציה מטורפת לכל אחד. איך יוצאים ממנה?</p>
        <p className="text-xl text-white/70">כנסו מהטלפון וסרקו, או הקלידו את הקוד:</p>
        <div className="glass flex w-full max-w-md flex-col items-center gap-4 rounded-3xl p-6 shadow-[0_0_60px_rgb(255_122_26/0.22)]">
          <div className="code-font text-[clamp(4rem,9vw,7.5rem)] font-black leading-none text-sun drop-shadow-[0_0_24px_rgb(255_210_63/0.5)]">{state.code}</div>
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
        <Big>מי בפנים? <span className="text-sun">{connected}</span><span className="text-white/40">/{state.maxPlayers}</span></Big>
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
        <CyclesPicker state={state} onToast={onToast} />
        <div className="grid gap-3 md:grid-cols-2">
          <Toggle on={!!state.customSituations} onChange={(on) => call('host:setCustomSituations', { on })} icon="✍️" color="#b6ff3b"
            title="סיטואציות מהשחקנים (כתיבה חופשית)"
            desc={state.customSituations ? 'לפני כל סבב כל אחד כותב סיטואציה אחת (60 שניות), ועליהן משחקים' : 'כבוי: הסיטואציות מגיעות מהמאגר המובנה'} />
          <Toggle on={state.drinking} onChange={(on) => call('host:setDrinking', { on })} icon="🥃" color="#ff7a1a"
            title="מצב שתייה"
            desc={state.drinking ? "מי שמת בסיטואציה (ממוצע מתחת ל-150 או רוב \"מת\") מרים/ה צ'ייסר" : 'בלי שתייה בכלל. משחקים על נקודות בלבד'} />
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <button className="btn bg-gradient-to-l from-sun to-flame px-10 py-5 text-3xl text-ink shadow-[0_0_40px_rgb(255_122_26/0.45)] hover:brightness-110"
            disabled={!enough} onClick={() => call('host:start')}>
            התחל משחק 🚀
          </button>
          <div className="text-lg text-white/60">
            {enough ? `${state.totalCycles === 1 ? 'סבב אחד' : 'שני סבבים'} · סיטואציה לכל אחד בכל סבב` : `צריך עוד ${state.minPlayers - connected} כדי להתחיל`}
          </div>
          <button className="btn mr-auto bg-white/10 px-4 py-2 text-sm text-white/70 hover:bg-white/20 hover:text-white" onClick={onLeave}>📦 חזרה לספריית המשחקים</button>
        </div>
      </section>
    </main>
  );
}

// ───────────────────────── CYCLE BANNER ─────────────────────────

export function SvCycle({ state }) {
  return (
    <main className="flex min-h-[calc(100dvh-6rem)] flex-col items-center justify-center gap-6 px-6 text-center">
      <div className="text-2xl font-bold tracking-widest text-white/50">סבב {state.cycle} מתוך {state.totalCycles}</div>
      <Big className="text-[clamp(3rem,8vw,7rem)] text-sun animate-pop">סבב {state.cycle === 2 ? 'שני' : state.cycle}! סיטואציות חדשות 😈</Big>
      <p className="text-[clamp(1.3rem,2.6vw,2.2rem)] text-white/80">כולם חוזרים לבריכה. מי ייתקע הפעם?</p>
      <div className="flex gap-3 text-5xl">
        {state.players.map((p, i) => <span key={p.id} className="animate-pop" style={{ animationDelay: `${i * 80}ms` }}>{p.avatar}</span>)}
      </div>
    </main>
  );
}

// ───────────────────────── PHASE 0 (optional): PLAYERS WRITE SITUATIONS ─────────────────────────

export function SvCompose({ state, offset }) {
  const { sec, frac } = useRemaining(state, offset);
  const c = state.compose || {};
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-6xl flex-col items-center justify-center gap-10 px-6 py-6 text-center">
      <div className="flex items-center gap-8">
        <TimerRing sec={sec} frac={frac} size={160} />
        <div className="text-right">
          <div className="text-xl text-white/50">{cycleLabel(state)}סיטואציות מהשחקנים</div>
          <Big>כל אחד כותב בטלפון סיטואציה מטורפת ✍️</Big>
          <div className="text-xl text-white/70">{c.submittedCount ?? 0} מתוך {c.total ?? 0} שלחו · אחר כך מחליטים למי זה יקרה</div>
        </div>
      </div>
      <div className="flex flex-wrap justify-center gap-5">
        {state.players.map((p) => (
          <div key={p.id} className="flex w-28 flex-col items-center gap-2">
            <Avatar player={p} color={colorFor(state.players, p.id)} size={76} dim={!p.connected}
              badge={p.submitted ? '✅' : p.connected ? '✏️' : '💤'} className={p.submitted ? '' : 'animate-float'} />
            <div className={`truncate text-lg font-bold ${p.submitted ? 'text-lime' : 'text-white/70'}`}>{p.name}</div>
          </div>
        ))}
      </div>
      <p className="text-lg text-white/50">מי שלא יספיק יקבל סיטואציה מהמאגר, כך שיש בדיוק סיטואציה לכל אחד.</p>
    </main>
  );
}

// ───────────────────────── PHASE 1: MATCH / RUNOFF ─────────────────────────

export function SvMatch({ state, offset }) {
  const { sec, frac } = useRemaining(state, offset);
  const m = state.match;
  const runoff = state.phase === 'svRunoff';
  const candidates = m.candidates.map((id) => playerById(state, id)).filter(Boolean);
  const assigned = m.assignedIds.map((id) => playerById(state, id)).filter(Boolean);
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-6xl flex-col justify-center gap-7 px-6 py-6">
      <div className="flex items-center justify-between gap-6">
        <div>
          <div className="text-xl text-white/50">{cycleLabel(state)}סיטואציה {m.number} מתוך {m.total}</div>
          {runoff
            ? <div className="font-display text-5xl font-black text-flame animate-pop">⚔️ סיבוב הכרעה!</div>
            : <div className="font-display text-3xl font-black">למי זה הכי יכול לקרות? 🤔</div>}
        </div>
        <TimerRing sec={sec} frac={frac} size={120} />
      </div>
      <div className="relative">
        <Situation text={m.situation} className="text-[clamp(1.8rem,3.6vw,3.4rem)]" />
        {m.fromPlayers && <span className="absolute -top-3 left-6 rounded-full bg-lime px-3 py-1 text-sm font-black text-ink">✍️ נכתב על ידי מישהו מכם</span>}
      </div>
      <div className="text-center text-2xl text-white/75">
        {runoff ? 'תיקו בצמרת! מצביעים שוב בטלפון, רק בין:' : 'מצביעים בטלפון · מותר גם לעצמכם'}
      </div>
      <div className="flex flex-wrap justify-center gap-6">
        {candidates.map((p, i) => (
          <div key={p.id} className="flex w-40 flex-col items-center gap-2 animate-pop" style={{ animationDelay: `${i * 70}ms` }}>
            <Avatar player={p} color={colorFor(state.players, p.id)} size={runoff ? 110 : 84} dim={!p.connected} className="animate-float" />
            <div className="max-w-full truncate font-display text-xl font-bold">{p.name}</div>
            {runoff && m.mainCounts && <div className="text-sm text-white/50">{m.mainCounts[p.id]} קולות בסיבוב הראשון</div>}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-6">
        {assigned.length > 0 ? (
          <div className="flex items-center gap-3 text-lg text-white/50">
            <span>כבר בצרות:</span>
            {assigned.map((p) => <span key={p.id} className="text-3xl opacity-60" title={p.name}>{p.avatar}</span>)}
          </div>
        ) : <div />}
        <VoteDots voted={m.votedCount} total={m.eligibleCount} />
      </div>
    </main>
  );
}

// ───────────────────────── WHEEL ─────────────────────────

export function SvWheel({ state, offset }) {
  const m = state.match;
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-6xl flex-col items-center justify-center gap-5 px-6 py-4 text-center">
      <div className="font-display text-[clamp(2.6rem,6vw,5.5rem)] font-black text-sun animate-pop">🎡 גלגל המזל!</div>
      <div className="text-2xl text-white/75">{WHEEL_REASON[state.wheel.reason] ?? 'הגלגל מחליט'}</div>
      <div className="max-w-4xl text-xl text-white/55">😱 {m.situation}</div>
      <Wheel state={state} offset={offset} size={Math.min(520, typeof window !== 'undefined' ? window.innerHeight * 0.55 : 520)} />
    </main>
  );
}

// ───────────────────────── ASSIGNED / BONUS ─────────────────────────

function Breakdown({ state, tally, title }) {
  if (!tally || tally.noVotes) return null;
  const rows = Object.entries(tally.votesFor).filter(([, v]) => v.length).sort((a, b) => b[1].length - a[1].length);
  return (
    <div className="flex flex-wrap items-center justify-center gap-4">
      <span className="text-lg text-white/50">{title}</span>
      {rows.map(([id, voters]) => {
        const p = playerById(state, id);
        return (
          <div key={id} className="glass flex items-center gap-2 rounded-full py-1.5 pl-3 pr-1.5 animate-rise">
            <Avatar player={p} color={colorFor(state.players, id)} size={38} />
            <span className="font-display text-xl font-black">{voters.length}</span>
            <span className="flex -space-x-1 space-x-reverse text-xl">{voters.map((v) => <span key={v} title={playerById(state, v)?.name}>{playerById(state, v)?.avatar}</span>)}</span>
          </div>
        );
      })}
    </div>
  );
}

export function SvAssigned({ state }) {
  const a = state.assigned;
  const p = playerById(state, a.playerId);
  const how = HOW_TEXT[a.how] ?? HOW_TEXT.majority;
  const bonus = a.how === 'bonus' || a.how === 'last';
  const stage = useStages(`${state.cycle}-${state.match.number}`, [500, 1300, 2200]);
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-6xl flex-col items-center justify-center gap-6 px-6 py-6 text-center">
      <div className="text-xl text-white/50">{cycleLabel(state)}{bonus ? 'הסיטואציה האחרונה' : `סיטואציה ${state.match.number} מתוך ${state.match.total}`}</div>
      <div className={`font-display text-[clamp(2.2rem,5vw,4.6rem)] font-black animate-pop ${a.how === 'unanimous' || a.how === 'bonus' ? 'text-sun' : 'text-white'}`}>
        {how.icon} {how.title}
      </div>
      <div className={`flex items-center gap-5 transition-all duration-500 ${stage >= 1 ? 'opacity-100' : 'translate-y-4 opacity-0'}`}>
        <Avatar player={p} color={colorFor(state.players, a.playerId)} size={130} className={stage >= 1 ? 'animate-pop' : ''} />
        <div className="text-right">
          <div className="font-display text-[clamp(2.4rem,5vw,4.5rem)] font-black">{p?.name}</div>
          <div className="text-2xl text-white/60">{bonus ? 'נשאר/ה אחרון/ה, אז זה הולך ישר אליו/ה:' : 'נכנס/ה לסיטואציה:'}</div>
        </div>
        {a.bonus > 0 && stage >= 2 && (
          <div className="mr-6 rounded-3xl bg-sun px-6 py-3 font-display text-5xl font-black text-ink shadow-[0_0_50px_rgb(255_210_63/0.6)] animate-pop">
            <Plus n={a.bonus} />
          </div>
        )}
      </div>
      <div className={`w-full transition-all duration-500 ${stage >= 1 ? 'opacity-100' : 'opacity-0'}`}>
        <Situation text={a.situation} className="text-[clamp(1.6rem,3.2vw,3rem)]" />
      </div>
      {stage >= 3 && (
        <div className="flex flex-col items-center gap-3">
          {!bonus && <div className="text-xl text-white/60">{how.sub}</div>}
          <Breakdown state={state} tally={a.mainTally} title={a.runoffTally ? 'סיבוב ראשון:' : 'מי הצביע למי:'} />
          <Breakdown state={state} tally={a.runoffTally} title="סיבוב הכרעה:" />
        </div>
      )}
    </main>
  );
}

// ───────────────────────── PHASE 2: WRITING ─────────────────────────

export function SvWriting({ state, offset }) {
  const { sec, frac } = useRemaining(state, offset);
  const w = state.writing || {};
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-7xl flex-col items-center justify-center gap-8 px-6 py-6 text-center">
      <div className="flex items-center gap-8">
        <TimerRing sec={sec} frac={frac} size={160} />
        <div className="text-right">
          <div className="text-xl text-white/50">{cycleLabel(state)}תוכנית בריחה</div>
          <Big>כתבו בטלפון: איך יוצאים מזה? ✍️</Big>
          <div className="text-xl text-white/70">{w.submittedCount ?? 0} מתוך {w.total ?? 0} נעלו תשובה</div>
        </div>
      </div>
      <div className="grid w-full gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {(state.assignments || []).map(({ playerId, situation, how }, i) => {
          const p = playerById(state, playerId);
          if (!p) return null;
          return (
            <div key={playerId} className={`glass flex items-center gap-3 rounded-2xl p-3 text-right transition-all animate-rise ${p.submitted ? 'ring-2 ring-lime/70' : ''}`}
              style={{ animationDelay: `${i * 60}ms` }}>
              <Avatar player={p} color={colorFor(state.players, p.id)} size={64} dim={!p.connected}
                badge={p.submitted ? '✅' : p.connected ? '✏️' : '💤'} className={p.submitted ? '' : 'animate-float'} />
              <div className="min-w-0 flex-1">
                <div className={`truncate font-display text-lg font-black ${p.submitted ? 'text-lime' : ''}`}>{p.name}{how === 'bonus' ? ' ⭐' : ''}</div>
                <div className="line-clamp-2 text-sm leading-snug text-white/60">{situation}</div>
              </div>
            </div>
          );
        })}
      </div>
    </main>
  );
}

// ───────────────────────── PHASE 3: PRESENT / RATE / RESULT ─────────────────────────

function EscapeHeader({ state, compact = false }) {
  const e = state.escape;
  const p = playerById(state, e.playerId);
  return (
    <div className={`flex items-center gap-5 ${compact ? '' : 'flex-col text-center'}`}>
      <Avatar player={p} color={colorFor(state.players, e.playerId)} size={compact ? 72 : 140} className={compact ? '' : 'animate-pop'} />
      <div className={compact ? 'min-w-0 flex-1 text-right' : ''}>
        <div className={`font-display font-black ${compact ? 'text-2xl' : 'text-[clamp(2rem,4vw,3.6rem)]'}`}>
          {p?.name} <span className="text-white/60">נמצא/ת בסיטואציה:</span>
        </div>
        <div className={`font-display font-bold leading-snug ${compact ? 'text-[clamp(1.2rem,2vw,1.8rem)] text-white/85' : 'mt-3 text-[clamp(1.8rem,3.6vw,3.4rem)]'}`}>
          😱 {e.situation}
        </div>
      </div>
    </div>
  );
}

export function SvPresent({ state, offset, onToast }) {
  const call = useHostCall(onToast);
  const { sec, frac } = useRemaining(state, offset);
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-6xl flex-col items-center justify-center gap-8 px-6 py-6">
      <div className="text-xl text-white/50">{cycleLabel(state)}בריחה {state.escape.index + 1} מתוך {state.escape.total}</div>
      <EscapeHeader state={state} />
      <div className="flex w-full max-w-xl items-center gap-3 text-lg text-white/60">
        <span className="whitespace-nowrap">הפתרון נחשף בעוד {sec}</span>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-sun" style={{ width: `${frac * 100}%`, transition: 'width 0.25s linear', boxShadow: '0 0 12px #ffd23f' }} />
        </div>
      </div>
      <button className="btn bg-gradient-to-l from-sun to-flame px-8 py-4 text-2xl text-ink shadow-[0_0_30px_rgb(255_122_26/0.45)] animate-pulse"
        onClick={() => call('host:next')}>
        👉 איך יוצאים מזה?
      </button>
    </main>
  );
}

function TierLegend({ state }) {
  return (
    <div className="grid grid-cols-5 gap-2">
      {state.tiers.map((t) => (
        <div key={t.key} className="rounded-2xl px-2 py-2 text-center" style={{ background: `${t.color}1f`, boxShadow: `inset 0 0 0 2px ${t.color}99` }}>
          <div className="text-3xl">{t.icon}</div>
          <div className="font-display text-lg font-black leading-tight">{t.label}</div>
          <div className="font-display text-lg font-black" style={{ color: t.color }}>{fmt(t.points)}</div>
        </div>
      ))}
    </div>
  );
}

export function SvRate({ state, offset }) {
  const { sec, frac } = useRemaining(state, offset);
  const e = state.escape;
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-6xl flex-col justify-center gap-5 px-6 py-5">
      <div className="flex items-center gap-6">
        <div className="glass flex-1 rounded-3xl p-5"><EscapeHeader state={state} compact /></div>
        <TimerRing sec={sec} frac={frac} size={120} />
      </div>
      <div className="glass rounded-[2rem] p-8 shadow-[0_0_80px_rgb(255_210_63/0.2)] md:p-10">
        <div className="mb-3 font-display text-[clamp(1.6rem,3vw,2.8rem)] font-black text-sun">וכדי לצאת מזה הוא/היא...</div>
        <div className="font-display text-[clamp(2rem,4.4vw,4.2rem)] font-black leading-snug animate-pop">{e.answer}</div>
      </div>
      <TierLegend state={state} />
      <div className="flex items-center justify-between gap-6">
        <div className="text-2xl text-white/70">📱 דרגו בטלפון: איך הוא/היא יצא/ה מזה?</div>
        <VoteDots voted={state.rating.votedCount} total={state.rating.eligibleCount} label="דירגו" />
      </div>
    </main>
  );
}

export function SvResult({ state, onToast }) {
  const r = state.result;
  const e = state.escape;
  const call = useHostCall(onToast);
  const stage = useStages(`${state.cycle}-${e.index}`, [600, 2300, 3300]);
  const shown = useCountUp(r.score, stage >= 2, 1300);
  const p = playerById(state, r.playerId);
  const tier = state.tiers.find((t) => t.key === r.tier);
  const max = Math.max(1, ...Object.values(r.byTier).map((v) => v.length));
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-6xl flex-col justify-center gap-4 px-6 py-4">
      <div className="glass rounded-3xl p-5">
        <EscapeHeader state={state} compact />
        <div className="mt-3 border-t border-white/10 pt-3 text-[clamp(1.3rem,2.4vw,2.2rem)] font-bold">
          <span className="text-sun">וכדי לצאת מזה הוא/היא... </span>{r.answer}
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-2">
          {state.tiers.map((t, i) => {
            const ids = r.byTier[t.key] || [];
            return (
              <div key={t.key} className={`flex items-center gap-3 rounded-2xl px-3 py-2 transition-all duration-500 ${stage >= 1 ? 'opacity-100' : 'translate-x-6 opacity-0'}`}
                style={{ background: `${t.color}14`, transitionDelay: `${i * 90}ms` }}>
                <span className="w-9 text-center text-3xl">{t.icon}</span>
                <span className="w-44 font-display text-xl font-black">{t.label}</span>
                <div className="relative h-10 flex-1 overflow-hidden rounded-full bg-white/5">
                  <div className="absolute inset-y-0 right-0 rounded-full" style={{ width: stage >= 1 ? `${(ids.length / max) * 100}%` : 0, background: `${t.color}55`, transition: 'width 0.9s ease-out' }} />
                  <div className="relative flex h-full items-center gap-1 px-2">
                    {stage >= 1 && ids.map((id, k) => (
                      <span key={id} className="text-2xl animate-pop" title={playerById(state, id)?.name} style={{ animationDelay: `${300 + k * 90}ms` }}>{playerById(state, id)?.avatar}</span>
                    ))}
                  </div>
                </div>
                <span className="w-8 text-left font-display text-2xl font-black" style={{ color: t.color }}>{ids.length}</span>
              </div>
            );
          })}
        </div>
        <div className={`glass flex flex-col items-center justify-center gap-2 rounded-3xl p-6 text-center transition-all duration-500 ${stage >= 2 ? 'scale-100 opacity-100' : 'scale-75 opacity-0'}`}
          style={tier ? { boxShadow: `0 0 0 3px ${tier.color}, 0 0 40px ${tier.color}55` } : undefined}>
          <div className="text-lg text-white/50">{r.noVotes ? 'אף אחד לא דירג 🦗' : `ממוצע של ${r.voterCount} מדרגים`}</div>
          <div className="font-display text-8xl font-black" style={{ color: tier?.color ?? '#fff' }}>{r.score > 0 ? <Plus n={shown} /> : '0'}</div>
          {tier && <div className={`font-display text-4xl font-black ${r.dead ? 'animate-shake' : ''}`}>{tier.icon} {p?.name} {tier.label}</div>}
        </div>
      </div>

      {stage >= 3 && r.dead && (
        <div className={`rounded-3xl px-6 py-4 text-center font-display text-[clamp(1.8rem,3.4vw,3.2rem)] font-black animate-pop ${state.drinking ? 'bg-flame/20 text-flame ring-2 ring-flame' : 'text-disagree'}`}>
          {state.drinking ? `🥃 ${r.drinkMessage}` : `💀 ${p?.name} מת בסיטואציה`}
        </div>
      )}
      <div className="flex justify-center">
        <button className="btn bg-white/10 px-6 py-2.5 text-lg hover:bg-white/20" onClick={() => call('host:next')}>
          {e.index + 1 < e.total ? '⏭ לבריחה הבאה' : '⏭ המשך'}
        </button>
      </div>
    </main>
  );
}

// ───────────────────────── SCORES BETWEEN CYCLES ─────────────────────────

export function SvScores({ state, offset }) {
  const { sec } = useRemaining(state, offset);
  const sorted = useMemo(() => [...state.players].sort((a, b) => b.score - a.score), [state.players]);
  const top = Math.max(1, sorted[0]?.score ?? 1);
  const skipped = (state.skipped || []).map((id) => playerById(state, id)?.name).filter(Boolean);
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-5xl flex-col justify-center gap-6 px-6 py-6">
      <div className="flex items-end justify-between">
        <Big>אחרי סבב {state.cycle} 📊</Big>
        <div className="text-xl text-white/50">סבב {state.cycle + 1} בעוד {sec}...</div>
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
      {skipped.length > 0 && <p className="text-lg text-white/50">⏰ לא הספיקו לכתוב בסבב הזה: {skipped.join(', ')}</p>}
    </main>
  );
}

// ───────────────────────── GAME OVER ─────────────────────────

export function SvGameOver({ state, onToast, onLeave }) {
  const call = useHostCall(onToast);
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  const podium = [sorted[1], sorted[0], sorted[2]];
  const heights = ['h-24', 'h-36', 'h-16'];
  const medals = ['🥈', '👑', '🥉'];
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-6xl flex-col items-center justify-center gap-5 px-6 py-4">
      <h1 className="text-center font-display text-[clamp(1.8rem,3.4vw,3.2rem)] font-black">מי יצא מזה הכי טוב? 🏆</h1>
      <div className="flex items-end justify-center gap-4">
        {podium.map((p, i) => (p ? (
          <div key={p.id} className="flex w-44 flex-col items-center gap-2 animate-rise" style={{ animationDelay: `${[400, 1000, 0][i]}ms` }}>
            <div className="text-3xl">{medals[i]}</div>
            <Avatar player={p} color={colorFor(state.players, p.id)} size={i === 1 ? 92 : 68} className={i === 1 ? 'animate-float' : ''} />
            <div className="max-w-full truncate font-display text-2xl font-black">{p.name}</div>
            <div className="font-display text-xl text-white/70">{fmt(p.score)}</div>
            <div className={`${heights[i]} flex w-full items-start justify-center rounded-t-2xl pt-2 font-display text-3xl font-black text-white/60 ${i === 1 ? 'bg-gradient-to-t from-flame/40 to-sun/70' : 'bg-white/10'}`}>
              {[2, 1, 3][i]}
            </div>
          </div>
        ) : <div key={i} className="w-44" />))}
      </div>

      {state.awards?.length > 0 && (
        <div className="grid w-full max-w-4xl gap-3 sm:grid-cols-3">
          {state.awards.map((a, i) => {
            const p = playerById(state, a.playerId);
            return (
              <div key={a.key} className="glass flex flex-col items-center gap-0.5 rounded-2xl p-3 text-center animate-pop" style={{ animationDelay: `${1500 + i * 150}ms` }}>
                <div className="text-4xl">{a.icon}</div>
                <div className="font-display text-2xl font-black text-sun">{a.title}</div>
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
        <button className="btn bg-gradient-to-l from-sun to-flame px-10 py-3 text-3xl text-ink shadow-[0_0_40px_rgb(255_122_26/0.45)] hover:brightness-110" onClick={() => call('host:playAgain')}>
          🔁 שחקו שוב
        </button>
        <button className="btn bg-white/10 px-6 py-4 text-lg hover:bg-white/20" onClick={onLeave}>📦 חזרה לספריית המשחקים</button>
      </div>
    </main>
  );
}
