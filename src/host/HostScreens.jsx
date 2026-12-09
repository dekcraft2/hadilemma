import { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { emit } from '../socket.js';
import {
  Avatar, Logo, Plus, PromptText, TimerRing, colorFor, fmt, useCountUp, useRemaining, useStages,
} from '../components/ui.jsx';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]', '::1'];

/** The address phones should use: PUBLIC_URL > the current address > the LAN IP when opened on localhost. */
export function useJoinBase() {
  const [base, setBase] = useState(window.location.origin);
  const [isLocalOnly, setLocalOnly] = useState(LOCAL_HOSTS.includes(window.location.hostname));
  useEffect(() => {
    fetch('/api/info').then((r) => r.json()).then((info) => {
      if (info.publicUrl) { setBase(info.publicUrl.replace(/\/$/, '')); setLocalOnly(false); return; }
      if (LOCAL_HOSTS.includes(window.location.hostname) && info.lanIps?.length) {
        const port = window.location.port ? `:${window.location.port}` : '';
        setBase(`${window.location.protocol}//${info.lanIps[0]}${port}`);
        setLocalOnly(false);
      }
    }).catch(() => {});
  }, []);
  return { base, isLocalOnly };
}

const Big = ({ children, className = '' }) => (
  <h1 className={`font-display font-black leading-tight text-[clamp(2rem,4.6vw,4.5rem)] ${className}`}>{children}</h1>
);

export function Toggle({ on, onChange, icon, title, desc, color = '#22e4ff' }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)}
      className={`glass flex w-full items-center gap-4 rounded-2xl p-4 text-right transition-all ${on ? '' : 'opacity-70'}`}
      style={on ? { boxShadow: `0 0 0 2px ${color}, 0 0 24px ${color}40` } : undefined}>
      <span className="text-4xl">{icon}</span>
      <span className="flex-1">
        <span className="block font-display text-xl font-black">{title}</span>
        <span className="block text-sm leading-snug text-white/60">{desc}</span>
      </span>
      <span className="relative h-9 w-16 shrink-0 rounded-full transition-colors" style={{ background: on ? color : 'rgb(255 255 255 / 0.15)' }}>
        <span className={`absolute top-1 h-7 w-7 rounded-full bg-white shadow transition-all ${on ? 'left-1' : 'left-8'}`} />
      </span>
    </button>
  );
}

const MODE_INFO = {
  classic: { desc: "הצעה מפתה, ואתם כותבים את הקאץ'", color: '#22e4ff' },
  tenBut: { desc: 'פרטנר/ית מושלם/ת, ואתם כותבים את הפגם', color: '#ff2bd6' },
};

function LobbySettings({ state, onToast }) {
  const set = async (ev, on) => {
    const res = await emit(ev, { on });
    if (!res.ok) onToast(res.error);
  };
  const setMode = async (mode) => {
    const res = await emit('host:setMode', { mode });
    if (!res.ok) onToast(res.error);
  };
  return (
    <div className="flex flex-col gap-3">
    <div className="grid gap-3 md:grid-cols-2" role="radiogroup" aria-label="מצב משחק">
      {Object.entries(state.modes).map(([key, m]) => {
        const on = state.mode === key;
        const info = MODE_INFO[key] || {};
        return (
          <button key={key} type="button" role="radio" aria-checked={on} onClick={() => setMode(key)}
            className={`glass flex items-center gap-3 rounded-2xl p-3 text-right transition-all ${on ? '' : 'opacity-60 hover:opacity-90'}`}
            style={on ? { boxShadow: `0 0 0 2px ${info.color}, 0 0 24px ${info.color}40` } : undefined}>
            <span className="text-4xl">{m.icon}</span>
            <span className="flex-1">
              <span className="block font-display text-xl font-black">{m.title}</span>
              <span className="block text-sm text-white/60">{info.desc}</span>
            </span>
            <span className={`flex h-6 w-6 items-center justify-center rounded-full border-2 ${on ? 'border-transparent' : 'border-white/30'}`} style={on ? { background: info.color } : undefined}>
              {on && <span className="h-2.5 w-2.5 rounded-full bg-ink" />}
            </span>
          </button>
        );
      })}
    </div>
    <div className="grid gap-3 md:grid-cols-2">
      <Toggle on={state.secretAuthor} onChange={(on) => set('host:setSecretAuthor', on)} icon="🕵️" color="#22e4ff"
        title="כותב סודי + ניחוש"
        desc={state.secretAuthor ? 'הכותב חסוי, וכולם מנחשים מי כתב. ניחוש נכון +200, ואם אף אחד לא מזהה, לכותב +250 פוקר פייס' : 'שם הכותב מופיע על הדילמה, בלי ניחושים'} />
      <Toggle on={state.drinking} onChange={(on) => set('host:setDrinking', on)} icon="🥃" color="#ff7a1a"
        title="מצב שתייה"
        desc={state.drinking ? "רק על פיצול 50/50 מושלם: כולם מרימים צ'ייסר חוץ מהכותב" : 'בלי שתייה בכלל. משחקים על נקודות בלבד'} />
    </div>
    </div>
  );
}

// ───────────────────────── LOBBY ─────────────────────────

export function HostLobby({ state, onToast, onLeave }) {
  const { base, isLocalOnly } = useJoinBase();
  const joinUrl = `${base}/?join=${state.code}`;
  const connected = state.players.filter((p) => p.connected).length;
  const enough = connected >= state.minPlayers;
  const slots = Array.from({ length: state.maxPlayers });

  const start = async () => {
    const res = await emit('host:start');
    if (!res.ok) onToast(res.error);
  };
  const kick = async (playerId) => {
    const res = await emit('host:kick', { playerId });
    if (!res.ok) onToast(res.error);
  };

  return (
    <main className="mx-auto grid min-h-[calc(100dvh-6rem)] max-w-7xl items-center gap-8 px-6 py-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <section className="flex flex-col items-center gap-5 text-center">
        <div className="text-sm font-bold tracking-widest text-sun/80">📦 יעקב בקופסה מציג</div>
        <Logo className="text-[clamp(3.5rem,7vw,6.5rem)]" />
        {state.mode === 'tenBut' && <div className="-mt-3 font-display text-2xl font-black text-disagree animate-pop">💘 סבבה והכל, אבל...</div>}
        <p className="text-xl text-white/70">כנסו מהטלפון וסרקו, או הקלידו את הקוד:</p>
        <div className="glass flex w-full max-w-md flex-col items-center gap-4 rounded-3xl p-6 shadow-[0_0_60px_rgb(255_43_214/0.2)]">
          <div className="code-font text-[clamp(4rem,9vw,7.5rem)] font-black leading-none text-sun drop-shadow-[0_0_24px_rgb(255_210_63/0.5)]">
            {state.code}
          </div>
          <div className="rounded-2xl bg-white p-3">
            <QRCodeSVG value={joinUrl} size={196} level="M" bgColor="#ffffff" fgColor="#0b0716" />
          </div>
          <div className="text-sm text-white/60" dir="ltr">{base.replace(/^https?:\/\//, '')}</div>
          {isLocalOnly && (
            <p className="text-xs text-sun/90">הכתובת היא localhost, אז טלפונים לא יגיעו אליה. פתחו את המסך דרך כתובת הרשת או המנהרה (ngrok / cloudflared).</p>
          )}
        </div>
        <button className="btn bg-white/10 px-4 py-2 text-base hover:bg-white/20"
          onClick={() => window.open(joinUrl, '_blank', 'noopener')}>
          🙋 גם אני משחק (נפתח בלשונית חדשה)
        </button>
      </section>

      <section className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Big>מי בפנים? <span className="text-agree">{connected}</span><span className="text-white/40">/{state.maxPlayers}</span></Big>
        </div>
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
                  onClick={() => kick(p.id)} title="הוצאה מהחדר">✕</button>
              </div>
            );
          })}
        </div>
        <LobbySettings state={state} onToast={onToast} />
        <div className="flex flex-wrap items-center gap-4">
          <button className="btn bg-gradient-to-l from-agree to-lime px-10 py-5 text-3xl text-ink shadow-[0_0_40px_rgb(182_255_59/0.4)] hover:brightness-110"
            disabled={!enough} onClick={start}>
            התחל משחק 🚀
          </button>
          <div className="text-lg text-white/60">
            {enough ? '3 סיבובים · בגמר ניקוד x1.5' : `צריך עוד ${state.minPlayers - connected} כדי להתחיל`}
          </div>
          <button className="btn mr-auto bg-white/10 px-4 py-2 text-sm text-white/70 hover:bg-white/20 hover:text-white" onClick={onLeave}>📦 חזרה לספריית המשחקים</button>
        </div>
      </section>
    </main>
  );
}

// ───────────────────────── ROUND INTRO ─────────────────────────

export function HostRoundIntro({ state }) {
  return (
    <main className="flex min-h-[calc(100dvh-6rem)] flex-col items-center justify-center gap-6 px-6 text-center">
      <div className="text-2xl font-bold tracking-widest text-white/50">סיבוב {state.round} מתוך {state.totalRounds}</div>
      {state.isFinal ? (
        <>
          <Big className="text-[clamp(2.6rem,6.5vw,6rem)] text-flame animate-pop">סיבוב גמר — ניקוד x1.5! 🔥</Big>
          <p className="max-w-3xl text-[clamp(1.3rem,2.6vw,2.2rem)] text-white/80">
            כולם מקבלים את אותה דילמה, וכל הניקוד x1.5.
          </p>
        </>
      ) : (
        <>
          <Big className="text-[clamp(3rem,9vw,8rem)] animate-pop">
            {state.round === 1 ? 'יאללה, מתחילים!' : 'סיבוב שני, מחממים מנועים'}
          </Big>
          <p className="max-w-3xl text-[clamp(1.3rem,2.6vw,2.2rem)] text-white/80">
            {state.mode === 'tenBut'
              ? <>כל אחד מקבל בטלפון פרטנר/ית מושלם/ת. תכתבו את ה&quot;אבל...&quot; שיפצל את החדר <span className="font-bold text-sun">בדיוק באמצע</span>.</>
              : <>כל אחד מקבל דילמה בטלפון. תכתבו את הקאץ' שיפצל את החדר <span className="font-bold text-sun">בדיוק באמצע</span>.</>}
          </p>
        </>
      )}
      <div className="flex gap-3 text-5xl">
        {state.players.map((p, i) => (
          <span key={p.id} className="animate-pop" style={{ animationDelay: `${i * 80}ms` }}>{p.avatar}</span>
        ))}
      </div>
    </main>
  );
}

// ───────────────────────── WRITING ─────────────────────────

export function HostWriting({ state, offset }) {
  const { sec, frac } = useRemaining(state, offset);
  const w = state.writing || {};
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-6xl flex-col items-center justify-center gap-8 px-6 text-center">
      <div className="flex items-center gap-8">
        <TimerRing sec={sec} frac={frac} size={150} />
        <div className="text-right">
          <div className="text-xl text-white/50">סיבוב {state.round} · {state.isFinal ? 'גמר, ניקוד x1.5' : 'כותבים'}</div>
          <Big>{state.mode === 'tenBut' ? 'תכתבו את ה"אבל..." בטלפון 🚩' : 'תכתבו את הטוויסט בטלפון ✍️'}</Big>
          <div className="text-xl text-white/70">{w.submittedCount ?? 0} מתוך {w.total ?? 0} סיימו</div>
        </div>
      </div>
      {w.sharedPrompt && (
        <div className="glass max-w-5xl rounded-3xl p-8 text-[clamp(1.4rem,2.8vw,2.6rem)] font-medium">
          <PromptText text={w.sharedPrompt} />
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-5">
        {state.players.map((p) => (
          <div key={p.id} className="flex w-28 flex-col items-center gap-2">
            <Avatar player={p} color={colorFor(state.players, p.id)} size={76} dim={!p.connected}
              badge={p.submitted ? '✅' : p.connected ? '✏️' : '💤'}
              className={p.submitted ? '' : 'animate-float'} />
            <div className={`truncate text-lg font-bold ${p.submitted ? 'text-lime' : 'text-white/70'}`}>{p.name}</div>
          </div>
        ))}
      </div>
      <p className="text-lg text-white/50">{state.mode === 'tenBut' ? 'טיפ: פגם שכולם חותכים ממנו (או שכולם זורמים איתו) שווה 0 נקודות.' : "טיפ: קאץ' שכולם זורמים איתו (או שכולם חותכים) שווה 0 נקודות. תנו להם להתלבט."}</p>
    </main>
  );
}

// ───────────────────────── VOTING ─────────────────────────

export function HostVoting({ state, offset }) {
  const { sec, frac } = useRemaining(state, offset);
  const d = state.dilemma;
  const v = state.voting;
  const author = v.authorId ? state.players.find((p) => p.id === v.authorId) : null;
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-6xl flex-col justify-center gap-8 px-6">
      <div className="flex items-center justify-between gap-6">
        <div>
          <div className="text-xl text-white/50">דילמה {d.index + 1} מתוך {d.total}{state.isFinal ? ' · ניקוד x1.5' : ''}</div>
          <div className="font-display text-3xl font-black">{state.secretAuthor ? 'זורמים או חותכים? ומי כתב? 📱' : 'זורמים או חותכים? 📱'}</div>
        </div>
        <TimerRing sec={sec} frac={frac} size={120} />
      </div>
      <div className="glass rounded-[2rem] p-8 text-[clamp(1.6rem,3.3vw,3.2rem)] font-medium shadow-[0_0_80px_rgb(124_58_237/0.25)] md:p-12">
        {author && (
          <div className="mb-4 flex items-center gap-3 text-xl">
            <Avatar player={author} color={colorFor(state.players, author.id)} size={48} />
            <span className="text-white/60">נכתב על ידי</span>
            <span className="font-display text-2xl font-black">{author.name}</span>
          </div>
        )}
        <PromptText text={d.prompt} answer={d.answer} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-6">
        {state.secretAuthor ? (
          <div className="flex items-center gap-3 text-2xl text-white/75">
            <span className="text-4xl animate-wiggle">🃏</span>
            <span>שמור על פוקר פייס — שלא יזהו שזה אתה!</span>
          </div>
        ) : <div />}
        <div className="flex items-center gap-4">
          <div className="flex gap-2">
            {Array.from({ length: v.eligibleCount }).map((_, i) => (
              <span key={i} className={`h-6 w-6 rounded-full transition-all duration-300 ${i < v.votedCount ? 'scale-110 bg-lime shadow-[0_0_14px_#b6ff3b]' : 'bg-white/15'}`} />
            ))}
          </div>
          <div className="font-display text-3xl font-black">{v.votedCount}/{v.eligibleCount} <span className="text-lg font-normal text-white/60">הצביעו</span></div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4 text-center font-display text-2xl font-black">
        <div className="rounded-2xl border-2 border-agree/50 py-3 text-agree">{state.labels.agreeIcon} {state.labels.agree}</div>
        <div className="rounded-2xl border-2 border-disagree/50 py-3 text-disagree">{state.labels.disagreeIcon} {state.labels.disagree}</div>
      </div>
    </main>
  );
}

// ───────────────────────── REVEAL ─────────────────────────

function SideColumn({ label, color, ids, pct, run, players, ringClass, guessers = [], guessPts = 0 }) {
  const shown = useCountUp(pct, run, 1300);
  return (
    <div className={`glass flex flex-col gap-4 rounded-3xl p-6 ${run ? ringClass : ''}`}>
      <div className="flex items-baseline justify-between">
        <div className="font-display text-2xl font-black" style={{ color }}>{label}</div>
        <div className="font-display text-6xl font-black" style={{ color }}>{shown}%</div>
      </div>
      <div className="h-5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full" style={{ width: run ? `${pct}%` : '0%', background: color, boxShadow: `0 0 18px ${color}`, transition: 'width 1.3s cubic-bezier(.2,.9,.3,1)' }} />
      </div>
      <div className="flex min-h-20 flex-wrap gap-3">
        {run && ids.map((id, i) => {
          const p = players.find((x) => x.id === id);
          return (
            <div key={id} className="flex flex-col items-center gap-1 animate-pop" style={{ animationDelay: `${300 + i * 90}ms` }}>
              <Avatar player={p} color={colorFor(players, id)} size={52} badge={guessers.includes(id) ? '🔍' : null} />
              <span className="max-w-20 truncate text-sm">{p?.name}</span>
              {guessers.includes(id) && (
                <span className="rounded-full bg-sun px-2 text-xs font-black text-ink animate-pop">🔍 <Plus n={guessPts} /></span>
              )}
            </div>
          );
        })}
        {run && ids.length === 0 && <div className="self-center text-white/40">אף אחד 🦗</div>}
      </div>
    </div>
  );
}

export function HostReveal({ state }) {
  const r = state.result;
  const d = state.dilemma;
  const stage = useStages(`${state.round}-${d.index}`, [700, 1500, 2300, 3200]);
  const author = state.players.find((p) => p.id === r.authorId);
  const aPct = r.V ? Math.round((r.A / r.V) * 100) : 0;
  const dPct = r.V ? 100 - aPct : 0;
  const tone = { perfect: 'text-lime', fail: 'text-disagree', minority: 'text-sun', novotes: 'text-white/70' }[r.outcome];
  const showGuesses = r.secretAuthor && r.V > 0 && stage >= 4;
  const guessPts = Math.round(200 * r.multiplier);

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-6xl flex-col justify-center gap-4 px-6 py-4">
      <div className="glass rounded-3xl p-6 text-[clamp(1.2rem,2.2vw,2rem)]">
        <PromptText text={d.prompt} answer={d.answer} />
      </div>

      <div className={`flex items-center gap-4 transition-all duration-500 ${stage >= 1 ? 'opacity-100' : 'translate-y-4 opacity-0'}`}>
        {stage >= 1 && <Avatar player={author} color={colorFor(state.players, r.authorId)} size={84} className="animate-pop" />}
        <div>
          <div className="text-lg text-white/50">נכתב על ידי</div>
          <div className="font-display text-4xl font-black">{author?.name ?? '?'}</div>
        </div>
        <div className={`mr-auto text-left transition-all duration-500 ${stage >= 3 ? 'scale-100 opacity-100' : 'scale-50 opacity-0'}`}>
          <div className="text-lg text-white/50">נקודות לכותב{r.multiplier > 1 ? ` (x${r.multiplier})` : ''}</div>
          <div className={`font-display text-6xl font-black ${r.authorScore > 0 ? 'text-lime' : 'text-white/40'}`}><Plus n={r.authorScore} /></div>
          {showGuesses && r.pokerFace && (
            <div className="mt-2 rounded-2xl bg-sun px-4 py-2 font-display text-2xl font-black text-ink shadow-[0_0_30px_rgb(255_210_63/0.6)] animate-pop">
              🃏 <Plus n={r.pokerFaceBonus} /> בונוס פוקר פייס!
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <SideColumn label={`${state.labels.agreeIcon} ${state.labels.agree}`} color="#22e4ff" ids={r.agreeIds} pct={aPct} run={stage >= 2} players={state.players} ringClass="neon-ring-agree"
          guessers={showGuesses ? r.correctGuesserIds : []} guessPts={guessPts} />
        <SideColumn label={`${state.labels.disagreeIcon} ${state.labels.disagree}`} color="#ff2bd6" ids={r.disagreeIds} pct={dPct} run={stage >= 2} players={state.players} ringClass="neon-ring-disagree"
          guessers={showGuesses ? r.correctGuesserIds : []} guessPts={guessPts} />
      </div>

      <div className={`text-center transition-all duration-500 ${stage >= 3 ? 'opacity-100' : 'opacity-0'}`}>
        {stage >= 3 && (
          <div className={`font-display text-[clamp(1.7rem,3.2vw,3.1rem)] font-black leading-tight animate-pop ${tone} ${r.outcome === 'fail' ? 'animate-shake' : ''}`}>
            {state.drinking && r.drinkMessage ? `🥃 ${r.drinkMessage}` : r.headline}
          </div>
        )}
        {stage >= 4 && r.outcome !== 'novotes' && (
          <div className="mt-1 text-xl text-white/60 animate-rise">
            {r.isMaxSplit
              ? `כל מי שהצביע מקבל ${fmt(Math.round(150 * r.multiplier))}`
              : `מי שהיה עם הרוב מקבל ${fmt(Math.round(250 * r.multiplier))}`}
          </div>
        )}
      </div>

      {showGuesses && (
        <div className={`flex flex-wrap items-center justify-center gap-4 rounded-2xl px-5 py-3 animate-rise ${r.pokerFace ? 'bg-sun/15 ring-2 ring-sun' : 'glass ring-2 ring-agree/60'}`}>
          {r.pokerFace ? (
            <span className="font-display text-2xl font-black text-sun">🃏 אף אחד לא זיהה את {author?.name}! <Plus n={r.pokerFaceBonus} /> בונוס פוקר פייס!</span>
          ) : (
            <>
              <span className="font-display text-2xl font-black text-agree">🔍 קלעו בול לכותב (<Plus n={guessPts} />):</span>
              {r.correctGuesserIds.map((id) => {
                const p = state.players.find((x) => x.id === id);
                return (
                  <span key={id} className="flex items-center gap-2 text-xl font-bold">
                    <Avatar player={p} color={colorFor(state.players, id)} size={36} />{p?.name}
                  </span>
                );
              })}
            </>
          )}
        </div>
      )}
    </main>
  );
}

// ───────────────────────── SCORES ─────────────────────────

export function HostScores({ state, offset }) {
  const { sec } = useRemaining(state, offset);
  const sorted = useMemo(() => [...state.players].sort((a, b) => b.score - a.score), [state.players]);
  const top = Math.max(1, sorted[0]?.score ?? 1);
  const skipped = (state.skipped || []).map((id) => state.players.find((p) => p.id === id)?.name).filter(Boolean);
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-5xl flex-col justify-center gap-6 px-6 py-6">
      <div className="flex items-end justify-between">
        <Big>אחרי סיבוב {state.round} 📊</Big>
        <div className="text-xl text-white/50">{state.round < state.totalRounds ? `סיבוב ${state.round + 1} בעוד ${sec}...` : `התוצאות הסופיות בעוד ${sec}...`}</div>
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
      {skipped.length > 0 && <p className="text-lg text-white/50">⏰ לא הספיקו לכתוב בסיבוב הזה: {skipped.join(', ')}</p>}
    </main>
  );
}

// ───────────────────────── GAME OVER ─────────────────────────

export function HostGameOver({ state, onToast, onLeave }) {
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  const podium = [sorted[1], sorted[0], sorted[2]];
  const heights = ['h-24', 'h-36', 'h-16'];
  const medals = ['🥈', '👑', '🥉'];
  const again = async () => {
    const res = await emit('host:playAgain');
    if (!res.ok) onToast(res.error);
  };
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-6rem)] max-w-6xl flex-col items-center justify-center gap-5 px-6 py-4">
      <h1 className="text-center font-display text-[clamp(1.8rem,3.4vw,3.2rem)] font-black">והגביע הולך ל... 🏆</h1>
      <div className="flex items-end justify-center gap-4">
        {podium.map((p, i) => (p ? (
          <div key={p.id} className="flex w-44 flex-col items-center gap-2 animate-rise" style={{ animationDelay: `${[400, 1000, 0][i]}ms` }}>
            <div className="text-3xl">{medals[i]}</div>
            <Avatar player={p} color={colorFor(state.players, p.id)} size={i === 1 ? 92 : 68} className={i === 1 ? 'animate-float' : ''} />
            <div className="max-w-full truncate font-display text-2xl font-black">{p.name}</div>
            <div className="font-display text-xl text-white/70">{fmt(p.score)}</div>
            <div className={`${heights[i]} w-full rounded-t-2xl ${i === 1 ? 'bg-gradient-to-t from-disagree/40 to-sun/70' : 'bg-white/10'} flex items-start justify-center pt-2 font-display text-3xl font-black text-white/60`}>
              {[2, 1, 3][i]}
            </div>
          </div>
        ) : <div key={i} className="w-44" />))}
      </div>

      {state.awards?.length > 0 && (
        <div className="grid w-full gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {state.awards.map((a, i) => {
            const p = state.players.find((x) => x.id === a.playerId);
            return (
              <div key={a.key} className="glass flex flex-col items-center gap-0.5 rounded-2xl p-3 text-center animate-pop" style={{ animationDelay: `${1500 + i * 150}ms` }}>
                <div className="text-3xl">{a.icon}</div>
                <div className="font-display text-xl font-black text-sun">{a.title}</div>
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
        <button className="btn bg-gradient-to-l from-agree to-lime px-10 py-3 text-3xl text-ink shadow-[0_0_40px_rgb(182_255_59/0.4)] hover:brightness-110" onClick={again}>
          🔁 שחקו שוב
        </button>
        <button className="btn bg-white/10 px-6 py-4 text-lg hover:bg-white/20" onClick={onLeave}>📦 חזרה לספריית המשחקים</button>
      </div>
    </main>
  );
}
