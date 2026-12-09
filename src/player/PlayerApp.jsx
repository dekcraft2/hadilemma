import { useEffect, useMemo, useRef, useState } from 'react';
import { emit } from '../socket.js';
import { vibrate } from '../sound.js';
import { Avatar, Plus, PromptText, TimerBar, colorFor, fmt, useRemaining } from '../components/ui.jsx';

const Card = ({ children, className = '' }) => <div className={`glass rounded-3xl p-5 ${className}`}>{children}</div>;
const Title = ({ children, className = '' }) => <h2 className={`font-display text-3xl font-black leading-tight ${className}`}>{children}</h2>;
const Center = ({ children }) => <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">{children}</div>;

// ───────────────────────── LOBBY ─────────────────────────

function Lobby({ state, me, onToast, onLeave }) {
  const taken = new Set(state.players.filter((p) => p.id !== me.id).map((p) => p.avatar));
  const connected = state.players.filter((p) => p.connected).length;
  const pick = async (avatar) => {
    const res = await emit('player:update', { avatar });
    if (!res.ok) onToast(res.error);
  };
  return (
    <>
      <Center>
        <Avatar player={me} color={colorFor(state.players, me.id)} size={110} className="animate-float" />
        <Title>{me.name}, נכנסת! 🎉</Title>
        <p className="text-white/70">
          {connected >= state.minPlayers ? 'מחכים שהמארח ילחץ "התחל משחק"' : `מחכים לעוד ${state.minPlayers - connected} שחקנים לפחות`}
          {' · '}{connected} בחדר
        </p>
      </Center>
      <Card>
        <div className="mb-3 font-display font-bold text-white/70">החלפת דמות</div>
        <div className="grid grid-cols-6 gap-2">
          {state.avatars.map((a) => (
            <button key={a} disabled={taken.has(a)} onClick={() => pick(a)}
              className={`btn aspect-square text-2xl ${me.avatar === a ? 'bg-agree/25 ring-2 ring-agree' : 'bg-panel-2'}`}>
              {a}
            </button>
          ))}
        </div>
      </Card>
      <button className="py-2 text-sm text-white/40" onClick={onLeave}>יציאה מהחדר</button>
    </>
  );
}

// ───────────────────────── WRITING ─────────────────────────

function Writing({ state, me, onToast, timer }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);

  if (!me.prompt) {
    return <Center><Title>הסיבוב הזה בלעדיך</Title><p className="text-white/60">תצטרפו בסיבוב הבא 🙂</p></Center>;
  }
  if (me.submitted) {
    return (
      <Center>
        <div className="text-6xl animate-pop">✅</div>
        <Title>נשלח!</Title>
        <Card className="text-right text-lg"><PromptText text={me.prompt} answer={me.answer} /></Card>
        <p className="text-white/60">מחכים לשאר... ({state.writing?.submittedCount}/{state.writing?.total})</p>
      </Center>
    );
  }
  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    const res = await emit('player:submit', { text });
    setBusy(false);
    if (!res.ok) onToast(res.error);
    else vibrate(30);
  };
  return (
    <form onSubmit={submit} className="flex flex-1 flex-col gap-4">
      {timer}
      <div className="text-sm font-bold text-sun">{state.isFinal ? '🔥 דילמת הגמר: כולם מקבלים אותה, ניקוד כפול' : `סיבוב ${state.round} · הדילמה שלך`}</div>
      <Card className="text-xl leading-relaxed"><PromptText text={me.prompt} answer={text.trim() || null} /></Card>
      <p className="text-sm text-white/55">🎯 המטרה: תנאי שחצי מהחדר יזרום איתו וחצי יחתוך.</p>
      <textarea ref={ref} value={text} maxLength={state.maxAnswer} rows={3}
        placeholder="...ההמשך שלך"
        className="w-full resize-none rounded-2xl border-2 border-white/10 bg-panel px-4 py-3 text-xl outline-none focus:border-agree"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) submit(e); }} />
      <div className="flex items-center justify-between text-sm text-white/40">
        <span>{text.length}/{state.maxAnswer}</span>
      </div>
      <button type="submit" disabled={!text.trim() || busy}
        className="btn mt-auto bg-gradient-to-l from-agree to-lime py-5 text-2xl text-ink">
        שליחה 🚀
      </button>
    </form>
  );
}

// ───────────────────────── VOTING ─────────────────────────

function Voting({ state, me, onToast, timer }) {
  const [pending, setPending] = useState(null);
  const d = state.dilemma;
  if (me.isAuthor) {
    return (
      <Center>
        {timer}
        <div className="text-7xl animate-wiggle">🤫</div>
        <Title>זאת הדילמה שלך!</Title>
        <p className="text-lg text-white/70">פרצוף פוקר. שאף אחד לא יחשוד בך.</p>
        <p className="text-white/50">{state.voting.votedCount}/{state.voting.eligibleCount} הצביעו</p>
      </Center>
    );
  }
  const vote = async (choice) => {
    if (me.vote || pending) return;
    setPending(choice);
    vibrate(40);
    const res = await emit('player:vote', { choice });
    if (!res.ok) { onToast(res.error); setPending(null); }
  };
  const locked = me.vote || pending;
  return (
    <div className="flex flex-1 flex-col gap-4">
      {timer}
      <Card className="text-lg leading-relaxed"><PromptText text={d.prompt} answer={d.answer} /></Card>
      {locked ? (
        <Center>
          <div className={`flex h-36 w-36 items-center justify-center rounded-full text-6xl animate-pop ${locked === 'agree' ? 'neon-ring-agree bg-agree/15' : 'neon-ring-disagree bg-disagree/15'}`}>
            {locked === 'agree' ? '👍' : '✋'}
          </div>
          <Title>{locked === 'agree' ? 'הצבעת: זורם' : 'הצבעת: חותך'}</Title>
          <p className="text-white/60">ננעל ✓ מחכים לשאר ({state.voting.votedCount}/{state.voting.eligibleCount})</p>
        </Center>
      ) : (
        <div className="grid flex-1 grid-rows-2 gap-4">
          <button className="btn flex flex-col items-center justify-center gap-1 bg-agree text-3xl text-ink shadow-[0_0_40px_rgb(34_228_255/0.45)]"
            onClick={() => vote('agree')}>
            <span className="text-5xl">👍</span>זורם / מסכים
          </button>
          <button className="btn flex flex-col items-center justify-center gap-1 bg-disagree text-3xl text-white shadow-[0_0_40px_rgb(255_43_214/0.45)]"
            onClick={() => vote('disagree')}>
            <span className="text-5xl">✋</span>אין סיכוי / חותך
          </button>
        </div>
      )}
    </div>
  );
}

// ───────────────────────── REVEAL ─────────────────────────

function Reveal({ state, me }) {
  const r = state.result;
  const mine = me.reveal || {};
  useEffect(() => {
    if (mine.drink) vibrate(mine.chaser ? [200, 100, 200, 100, 400] : [200, 100, 200]);
  }, [mine.drink, mine.chaser]);

  let title;
  let sub;
  if (mine.isAuthor) {
    title = { perfect: 'פיצלת את החדר באמצע! 🎯', fail: 'כולם באותו צד... 😬', minority: 'כמעט פיצול', novotes: 'אף אחד לא הצביע 🦗' }[r.outcome];
    sub = r.V ? `${r.A} זורמים מול ${r.D} חותכים` : '';
  } else if (!mine.side) {
    title = 'לא הספקת להצביע ⏰';
    sub = 'בפעם הבאה מהר יותר';
  } else if (r.isMaxSplit) {
    title = 'פיצול מושלם! 🎯';
    sub = 'כל המצביעים מקבלים נקודות';
  } else if (mine.inMinority) {
    title = 'נשארת במיעוט 🙈';
    sub = `${r.A} זורמים מול ${r.D} חותכים`;
  } else {
    title = 'היית עם הרוב 💪';
    sub = `${r.A} זורמים מול ${r.D} חותכים`;
  }
  const bg = mine.drink ? 'from-flame/40 to-disagree/30' : mine.points > 0 ? 'from-lime/25 to-agree/20' : 'from-white/5 to-white/5';

  return (
    <div className={`flex flex-1 flex-col items-center justify-center gap-5 rounded-[2rem] bg-gradient-to-b ${bg} p-6 text-center animate-pop`}>
      <Title>{title}</Title>
      {sub && <p className="text-lg text-white/70">{sub}</p>}
      <div className={`font-display text-7xl font-black ${mine.points > 0 ? 'text-lime' : 'text-white/40'}`}><Plus n={mine.points} /></div>
      {state.drinking && mine.drink && (
        <div className="flex flex-col items-center gap-1 animate-shake">
          <div className="text-8xl">🍺</div>
          <div className="font-display text-4xl font-black text-flame">שלוק!</div>
          {mine.chaser && <div className="font-display text-2xl font-black text-sun">+ צ'ייסר 🥃</div>}
        </div>
      )}
      {state.drinking && !mine.drink && r.drinkerIds.length > 0 && (
        <div className="text-lg font-bold text-lime">הפעם בלי שלוק 😎</div>
      )}
      {state.drinking && <p className="text-white/60">{r.drinkMessage}</p>}
    </div>
  );
}

// ───────────────────────── SCORES / GAME OVER ─────────────────────────

function Standing({ state, me, final }) {
  const sorted = useMemo(() => [...state.players].sort((a, b) => b.score - a.score), [state.players]);
  const rank = sorted.findIndex((p) => p.id === me.id) + 1;
  const self = sorted[rank - 1];
  const delta = state.roundDeltas?.[me.id] || 0;
  const myAwards = (state.awards || []).filter((a) => a.playerId === me.id);
  return (
    <Center>
      <div className="text-lg text-white/60">{final ? 'סוף המשחק' : `אחרי סיבוב ${state.round}`}</div>
      <div className="font-display text-8xl font-black text-sun">#{rank}</div>
      <Title>{final ? (rank === 1 ? 'ניצחת! 👑' : 'משחק יפה!') : 'המקום שלך'}</Title>
      <div className="font-display text-4xl font-black">{fmt(self?.score)} <span className="text-xl text-white/50">נק׳</span></div>
      {!final && <div className={`text-xl font-bold ${delta ? 'text-lime' : 'text-white/40'}`}><Plus n={delta} /> בסיבוב הזה</div>}
      {myAwards.map((a) => (
        <Card key={a.key} className="w-full animate-pop">
          <div className="text-4xl">{a.icon}</div>
          <div className="font-display text-xl font-black text-sun">{a.title}</div>
          <div className="text-sm text-white/60">{a.detail}</div>
        </Card>
      ))}
      <p className="text-white/50">{final ? 'המארח יכול ללחוץ "שחקו שוב" על המסך הגדול' : 'עיניים על המסך 👀'}</p>
    </Center>
  );
}

// ───────────────────────── SHELL ─────────────────────────

export default function PlayerApp({ state, offset, onToast, onLeave }) {
  const meBase = state.players.find((p) => p.id === state.me?.id);
  const { sec, frac } = useRemaining(state, offset);
  if (!meBase) return null;
  const me = { ...meBase, ...state.me };
  const timer = state.phaseEndsAt ? (
    <div className="flex items-center gap-3">
      <TimerBar frac={frac} sec={sec} />
      <span className={`w-8 font-display text-xl font-black ${sec <= 5 ? 'text-disagree' : ''}`}>{sec}</span>
    </div>
  ) : null;

  let body;
  switch (state.phase) {
    case 'lobby': body = <Lobby state={state} me={me} onToast={onToast} onLeave={onLeave} />; break;
    case 'roundIntro':
      body = (
        <Center>
          <div className="text-lg text-white/60">סיבוב {state.round} מתוך {state.totalRounds}</div>
          <Title className={`text-5xl ${state.isFinal ? 'text-flame' : ''}`}>{state.isFinal ? 'סיבוב הגמר 🔥' : 'מתכוננים...'}</Title>
          <p className="text-xl text-white/70">עיניים על המסך 👀</p>
        </Center>
      );
      break;
    case 'writing': body = <Writing key={`w-${state.round}`} state={state} me={me} onToast={onToast} timer={timer} />; break;
    case 'voting': body = <Voting key={`v-${state.round}-${state.dilemma.index}`} state={state} me={me} onToast={onToast} timer={timer} />; break;
    case 'reveal': body = <Reveal state={state} me={me} />; break;
    case 'scores': body = <Standing state={state} me={me} />; break;
    case 'gameover': body = <Standing state={state} me={me} final />; break;
    default: body = null;
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 pb-6 pt-4">
      <header className="flex items-center justify-between text-sm text-white/60">
        <div className="flex items-center gap-2">
          <span className="text-2xl">{me.avatar}</span>
          <span className="font-bold text-white">{me.name}</span>
        </div>
        <div className="flex items-center gap-2">
          {state.phase !== 'lobby' && <span className="font-display font-bold text-sun">{fmt(me.score)} נק׳</span>}
          <span className="code-font rounded-md bg-white/10 px-2 py-0.5">{state.code}</span>
        </div>
      </header>
      {!state.hostConnected && <div className="rounded-xl bg-sun/15 px-3 py-2 text-center text-sm text-sun">המסך הראשי התנתק, ממתינים שיחזור...</div>}
      <div key={`${state.phase}-${state.round}-${state.dilemma?.index ?? ''}`} className="flex flex-1 flex-col gap-4 animate-rise">
        {body}
      </div>
    </main>
  );
}
