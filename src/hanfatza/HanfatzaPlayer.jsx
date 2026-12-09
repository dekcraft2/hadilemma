import { useEffect, useMemo, useRef, useState } from 'react';
import { emit } from '../socket.js';
import { vibrate } from '../sound.js';
import { saveAvatar } from '../profile.js';
import { Avatar, Plus, TimerBar, colorFor, fmt, useRemaining } from '../components/ui.jsx';
import { HzLogo, HzPrompt, ROUND_INFO, SIDES, playerById } from './common.jsx';

const Card = ({ children, className = '' }) => <div className={`glass rounded-3xl p-5 ${className}`}>{children}</div>;
const Title = ({ children, className = '' }) => <h2 className={`font-display text-3xl font-black leading-tight ${className}`}>{children}</h2>;
const Center = ({ children }) => <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">{children}</div>;

function Lobby({ state, me, onToast, onLeave }) {
  const taken = new Set(state.players.filter((p) => p.id !== me.id).map((p) => p.avatar));
  const connected = state.players.filter((p) => p.connected).length;
  const pick = async (avatar) => {
    const res = await emit('player:update', { avatar });
    if (!res.ok) onToast(res.error);
    else saveAvatar(avatar);
  };
  return (
    <>
      <Center>
        <HzLogo className="text-5xl" />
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
              className={`btn aspect-square text-2xl ${me.avatar === a ? 'bg-flame/25 ring-2 ring-flame' : 'bg-panel-2'}`}>
              {a}
            </button>
          ))}
        </div>
      </Card>
      <button className="py-2 text-sm text-white/40" onClick={onLeave}>יציאה מהחדר</button>
    </>
  );
}

// ── Writing: 2 prompts in rounds 1–2, one shared headline in the final ──

function AnswerForm({ state, task, index, count, onToast }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    const res = await emit('hz:submit', { key: task.key, text });
    setBusy(false);
    if (!res.ok) onToast(res.error);
    else vibrate(30);
  };
  const max = state.maxAnswer || 80;
  return (
    <form onSubmit={submit} className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between text-sm font-bold">
        <span className="text-flame">{state.isFinal ? '📰 כותרות מהעיתון · x1.5' : `כותרת ${index + 1} מתוך ${count}`}</span>
        {count > 1 && (
          <span className="flex gap-1.5">
            {Array.from({ length: count }).map((_, i) => <span key={i} className={`h-2.5 w-6 rounded-full ${i < index ? 'bg-lime' : i === index ? 'bg-flame' : 'bg-white/20'}`} />)}
          </span>
        )}
      </div>
      <Card className="text-right text-xl font-bold">
        <HzPrompt text={task.prompt} answer={text.trim() ? text : null} />
      </Card>
      <label htmlFor="hz-answer" className="font-display text-xl font-black">ההנפצה שלך 💥</label>
      <textarea id="hz-answer" ref={ref} value={text} maxLength={max} rows={3}
        placeholder="הכי מוגזם שאפשר"
        className="w-full resize-none rounded-2xl border-2 border-white/10 bg-panel px-4 py-3 text-xl outline-none focus:border-flame"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) submit(e); }} />
      <div className="text-sm text-white/40">{text.length}/{max}</div>
      <button type="submit" disabled={!text.trim() || busy}
        className="btn mt-auto bg-gradient-to-l from-flame to-disagree py-5 text-2xl text-ink">
        {index + 1 < count ? 'נפח! לכותרת הבאה 💥' : 'נפח! 💥'}
      </button>
    </form>
  );
}

function Writing({ state, me, onToast, timer }) {
  const tasks = me.tasks || [];
  const index = tasks.findIndex((t) => !t.answer);
  if (!tasks.length) return <Center><Title>הסבב הזה בלעדיך</Title><p className="text-white/60">תצטרפו בסבב הבא 🙂</p></Center>;
  if (index < 0) {
    return (
      <Center>
        <div className="text-6xl animate-pop">✅</div>
        <Title>{tasks.length > 1 ? 'שתי ההנפצות נשלחו!' : 'ההנפצה נשלחה!'}</Title>
        {tasks.map((t) => (
          <Card key={t.key} className="w-full text-right text-base"><HzPrompt text={t.prompt} answer={t.answer} /></Card>
        ))}
        <p className="text-white/60">מחכים לשאר... ({state.writing?.submittedCount}/{state.writing?.total})</p>
      </Center>
    );
  }
  return (
    <div className="flex flex-1 flex-col gap-4">
      {timer}
      <AnswerForm key={tasks[index].key} state={state} task={tasks[index]} index={index} count={tasks.length} onToast={onToast} />
    </div>
  );
}

// ── Battle vote ──

function BattleVote({ state, me, onToast, timer }) {
  const [busy, setBusy] = useState(false);
  const b = state.battle;
  const vote = async (side) => {
    if (busy) return;
    setBusy(true);
    vibrate(40);
    const res = await emit('hz:vote', { side });
    setBusy(false);
    if (!res.ok) onToast(res.error);
  };
  if (me.side && !me.canVote) {
    return (
      <div className="flex flex-1 flex-col gap-4">
        {timer}
        <Center>
          <div className="text-7xl animate-wiggle">🥊</div>
          <Title>זה הקרב שלך!</Title>
          <Card className="w-full text-right text-lg" ><span className="font-bold" style={{ color: SIDES[me.side].color }}>התשובה שלך: </span>{b[me.side]}</Card>
          <p className="text-white/60">החדר מצביע עכשיו ({b.votedCount}/{b.eligibleCount}). אל תסגירו את עצמכם 🤐</p>
        </Center>
      </div>
    );
  }
  if (me.vote) {
    return (
      <div className="flex flex-1 flex-col gap-4">
        {timer}
        <Center>
          <div className="flex h-28 w-28 items-center justify-center rounded-full font-display text-5xl font-black text-ink animate-pop" style={{ background: SIDES[me.vote].color }}>{SIDES[me.vote].label}</div>
          <Title>הצבעת!</Title>
          <Card className="w-full text-right text-lg">{b[me.vote]}</Card>
          <p className="text-white/60">ננעל ✓ מחכים לשאר ({b.votedCount}/{b.eligibleCount})</p>
        </Center>
      </div>
    );
  }
  return (
    <div className="flex flex-1 flex-col gap-3">
      {timer}
      <Card className="p-4 text-right text-lg text-white/85"><HzPrompt text={b.prompt} /></Card>
      <div className="font-display text-xl font-black">מי הנפיץ יותר? 🥊</div>
      <div className="flex flex-1 flex-col gap-3">
        {['a', 'b'].map((side) => {
          const mine = me.side === side;
          const s = SIDES[side];
          return (
            <button key={side} disabled={busy || mine} onClick={() => vote(side)}
              className={`btn relative flex flex-1 items-center gap-3 rounded-2xl px-4 py-4 text-right text-xl text-white ${mine ? 'opacity-40' : ''}`}
              style={{ background: `${s.color}22`, boxShadow: `inset 0 0 0 3px ${s.color}` }}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-display text-xl font-black text-ink" style={{ background: s.color }}>{s.label}</span>
              <span className="flex-1 font-bold leading-snug">{b[side]}</span>
              {mine && <span className="text-sm text-white/80">(שלך)</span>}
            </button>
          );
        })}
      </div>
      {me.side && <p className="text-center text-sm text-sun">שלושה שחקנים: גם את/ה מצביע/ה, אבל רק לתשובה של היריב/ה</p>}
    </div>
  );
}

function BattleResult({ state, me }) {
  const r = state.result;
  useEffect(() => { if (me.chaser) vibrate([200, 100, 200, 100, 400]); }, [me.chaser]);
  const mine = me.side ? r[me.side] : null;
  const won = me.side && (r.knockout === me.side || r.outcome === me.side);
  const lost = me.side && !won && !r.tie && r.outcome !== 'novotes';
  const bg = me.chaser ? 'from-flame/40 to-disagree/30' : won ? 'from-lime/25 to-agree/20' : 'from-white/5 to-white/5';
  let body;
  if (mine) {
    body = (
      <>
        <Title>{r.knockout === me.side ? '💥 הנפצת על!' : won ? 'לקחת את זה! 🏆' : r.tie ? 'תיקו 🤝' : r.outcome === 'novotes' ? 'אף אחד לא הצביע 🦗' : r.knockout ? 'נוקאאוט... 0 קולות 😵' : 'הפעם לא 😅'}</Title>
        <div className="font-display text-6xl font-black" style={{ color: SIDES[me.side].color }} dir="ltr">{mine.pct}%</div>
        <div className={`font-display text-4xl font-black ${mine.points ? 'text-lime' : 'text-white/40'}`}><Plus n={mine.points} /></div>
        {mine.bonus > 0 && <div className="rounded-2xl bg-sun px-4 py-1.5 font-display text-xl font-black text-ink animate-pop">כולל בונוס <Plus n={mine.bonus} /></div>}
        {lost && !r.knockout && <p className="text-white/60">{mine.votes} קולות מתוך {r.total}</p>}
      </>
    );
  } else {
    const win = r.knockout || (r.outcome === 'a' || r.outcome === 'b' ? r.outcome : null);
    const winner = win ? playerById(state, r[win].playerId) : null;
    const picked = me.vote ? r[me.vote] : null;
    body = (
      <>
        {winner ? (
          <>
            <Avatar player={winner} color={colorFor(state.players, winner.id)} size={90} className="animate-pop" />
            <Title>{winner.name} לקח/ה את זה{r.knockout ? ' בנוקאאוט 💥' : '!'}</Title>
          </>
        ) : <Title>{r.tie ? 'תיקו מוחלט 🤝' : 'אף אחד לא הצביע 🦗'}</Title>}
        {picked && (
          <p className="text-lg text-white/75">
            הצבעת ל{playerById(state, picked.playerId)?.name}{win && me.vote === win ? ' ✓ פגיעה!' : ''}
          </p>
        )}
      </>
    );
  }
  return (
    <div className={`flex flex-1 flex-col items-center justify-center gap-4 rounded-[2rem] bg-gradient-to-b ${bg} p-6 text-center animate-pop`}>
      {body}
      {me.chaser && (
        <div className="flex flex-col items-center gap-1 animate-shake">
          <div className="text-8xl">🥃</div>
          <div className="font-display text-4xl font-black text-flame">מרימים צ&apos;ייסר!</div>
        </div>
      )}
      {state.drinking && r.drinkMessage && <p className="text-lg font-bold text-flame/90">{r.drinkMessage}</p>}
    </div>
  );
}

// ── Final: ranked vote (1st = 2 vote-points, 2nd = 1) ──

function FinalVote({ state, me, onToast, timer }) {
  const [first, setFirst] = useState(null);
  const [second, setSecond] = useState(null);
  const [busy, setBusy] = useState(false);
  const f = state.finalVote;
  const numberOf = (key) => f.entries.findIndex((e) => e.key === key) + 1;
  if (me.ballot) {
    return (
      <div className="flex flex-1 flex-col gap-4">
        {timer}
        <Center>
          <div className="text-6xl animate-pop">🔒</div>
          <Title>הדירוג ננעל!</Title>
          {[['🥇', me.ballot.first], ['🥈', me.ballot.second]].map(([medal, key]) => (
            <Card key={medal} className="w-full text-right text-lg"><span className="ml-2 text-2xl">{medal}</span>{f.entries.find((e) => e.key === key)?.text}</Card>
          ))}
          <p className="text-white/60">מחכים לשאר ({f.votedCount}/{f.eligibleCount})</p>
        </Center>
      </div>
    );
  }
  const tap = (key) => {
    vibrate(20);
    if (key === first) { setFirst(second); setSecond(null); return; }
    if (key === second) { setSecond(null); return; }
    if (!first) setFirst(key);
    else if (!second) setSecond(key);
    else setSecond(key);
  };
  const lock = async () => {
    if (!first || !second || busy) return;
    setBusy(true);
    vibrate(40);
    const res = await emit('hz:rank', { first, second });
    setBusy(false);
    if (!res.ok) onToast(res.error);
  };
  return (
    <div className="flex flex-1 flex-col gap-3">
      {timer}
      <Card className="p-4 text-right text-base text-white/85">📰 <HzPrompt text={f.prompt} className="inline" /></Card>
      <div className="font-display text-xl font-black">{!first ? 'בחרו מקום ראשון 🥇' : !second ? 'ועכשיו מקום שני 🥈' : 'מוכנים? נועלים 🔒'}</div>
      <div className="flex flex-col gap-2">
        {f.entries.map((e) => {
          const own = e.key === me.ownEntry;
          const medal = e.key === first ? '🥇' : e.key === second ? '🥈' : null;
          return (
            <button key={e.key} disabled={own || busy} onClick={() => tap(e.key)}
              className={`btn flex items-center gap-3 rounded-2xl px-4 py-3 text-right text-lg text-white ring-2 transition-all ${
                medal ? 'bg-flame/25 ring-flame' : own ? 'bg-white/5 opacity-40 ring-transparent' : 'bg-panel-2 ring-white/10'}`}>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 font-display font-black">{medal ?? numberOf(e.key)}</span>
              <span className="flex-1 font-bold leading-snug">{e.text}</span>
              {own && <span className="text-sm">(שלך)</span>}
            </button>
          );
        })}
      </div>
      <button className="btn mt-auto bg-gradient-to-l from-flame to-disagree py-4 text-2xl text-ink" disabled={!first || !second || busy} onClick={lock}>
        נעילת הדירוג 🔒
      </button>
    </div>
  );
}

function FinalResult({ state, me }) {
  const r = state.finalResult;
  useEffect(() => { if (me.chaser) vibrate([200, 100, 200, 100, 400]); }, [me.chaser]);
  const rank = r.ranking.findIndex((e) => e.playerId === me.id) + 1;
  const mine = r.ranking[rank - 1];
  return (
    <div className={`flex flex-1 flex-col items-center justify-center gap-4 rounded-[2rem] bg-gradient-to-b ${me.chaser ? 'from-flame/40 to-disagree/30' : rank === 1 ? 'from-sun/25 to-flame/20' : 'from-white/5 to-white/5'} p-6 text-center animate-pop`}>
      <div className="text-lg text-white/60">📰 הגמר</div>
      <div className="font-display text-7xl font-black text-sun">#{rank}</div>
      {mine && (
        <>
          <div className="text-lg text-white/75">{mine.firsts.length > 0 && `🥇×${mine.firsts.length} `}{mine.seconds.length > 0 && `🥈×${mine.seconds.length}`}</div>
          <div className={`font-display text-4xl font-black ${mine.points ? 'text-lime' : 'text-white/40'}`}><Plus n={mine.points} /></div>
        </>
      )}
      {me.chaser && (
        <div className="flex flex-col items-center gap-1 animate-shake">
          <div className="text-8xl">🥃</div>
          <div className="font-display text-4xl font-black text-flame">מרימים צ&apos;ייסר!</div>
        </div>
      )}
      {state.drinking && r.drinkMessage && <p className="text-lg font-bold text-flame/90">{r.drinkMessage}</p>}
    </div>
  );
}

function Standing({ state, me, final }) {
  const sorted = useMemo(() => [...state.players].sort((a, b) => b.score - a.score), [state.players]);
  const rank = sorted.findIndex((p) => p.id === me.id) + 1;
  const self = sorted[rank - 1];
  const delta = state.roundDeltas?.[me.id] || 0;
  const myAwards = (state.awards || []).filter((a) => a.playerId === me.id);
  return (
    <Center>
      <div className="text-lg text-white/60">{final ? 'סוף המשחק' : `אחרי סבב ${state.round}`}</div>
      <div className="font-display text-8xl font-black text-sun">#{rank}</div>
      <Title>{final ? (rank === 1 ? 'הנפצת הכי חזק! 👑' : 'איזו הנפצה של ערב!') : 'המקום שלך'}</Title>
      <div className="font-display text-4xl font-black">{fmt(self?.score)} <span className="text-xl text-white/50">נק׳</span></div>
      {!final && <div className={`text-xl font-bold ${delta ? 'text-lime' : 'text-white/40'}`}><Plus n={delta} /> בסבב הזה</div>}
      {myAwards.map((a) => (
        <Card key={a.key} className="w-full animate-pop">
          <div className="text-4xl">{a.icon}</div>
          <div className="font-display text-xl font-black text-flame">{a.title}</div>
          <div className="text-sm text-white/60">{a.detail}</div>
        </Card>
      ))}
      <p className="text-white/50">{final ? 'המארח יכול ללחוץ "שחקו שוב" על המסך הגדול' : 'עיניים על המסך 👀'}</p>
    </Center>
  );
}

const Watch = ({ icon, title, sub }) => (
  <Center>
    <div className="text-8xl animate-float">{icon}</div>
    <Title className="text-4xl">{title}</Title>
    {sub && <p className="text-lg text-white/70">{sub}</p>}
  </Center>
);

export default function HanfatzaPlayer({ state, offset, onToast, onLeave }) {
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
  const round = ROUND_INFO[state.round] ?? ROUND_INFO[1];

  let body;
  switch (state.phase) {
    case 'lobby': body = <Lobby state={state} me={me} onToast={onToast} onLeave={onLeave} />; break;
    case 'hzIntro': body = <Watch icon="📺" title="הקשיבו למסך הראשי" sub="עוד כמה שניות מסבירים איך משחקים 👀" />; break;
    case 'hzRoundIntro': body = <Watch icon={round.icon} title={`סבב ${state.round}: ${round.title}`} sub={round.sub} />; break;
    case 'hzWriting': body = <Writing state={state} me={me} onToast={onToast} timer={timer} />; break;
    case 'hzBattle': body = <BattleVote state={state} me={me} onToast={onToast} timer={timer} />; break;
    case 'hzBattleResult': body = <BattleResult state={state} me={me} />; break;
    case 'hzScores': body = <Standing state={state} me={me} />; break;
    case 'hzFinalVote': body = <FinalVote state={state} me={me} onToast={onToast} timer={timer} />; break;
    case 'hzFinalResult': body = <FinalResult state={state} me={me} />; break;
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
          {state.phase !== 'lobby' && <span className="font-display font-bold text-flame">{fmt(me.score)} נק׳</span>}
          <span className="code-font rounded-md bg-white/10 px-2 py-0.5">{state.code}</span>
        </div>
      </header>
      {!state.hostConnected && <div className="rounded-xl bg-sun/15 px-3 py-2 text-center text-sm text-sun">המסך הראשי התנתק, ממתינים שיחזור...</div>}
      <div key={`${state.phase}-${state.round}-${state.battle?.index ?? ''}`} className="flex flex-1 flex-col gap-4 animate-rise">
        {body}
      </div>
    </main>
  );
}
