import { useEffect, useMemo, useRef, useState } from 'react';
import { emit } from '../socket.js';
import { vibrate } from '../sound.js';
import { saveAvatar } from '../profile.js';
import { Avatar, Plus, TimerBar, colorFor, fmt, useRemaining } from '../components/ui.jsx';
import { HOW_TEXT, SvLogo, playerById } from './common.jsx';

const Card = ({ children, className = '' }) => <div className={`glass rounded-3xl p-5 ${className}`}>{children}</div>;
const Title = ({ children, className = '' }) => <h2 className={`font-display text-3xl font-black leading-tight ${className}`}>{children}</h2>;
const Center = ({ children }) => <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">{children}</div>;
const SituationCard = ({ text, className = '' }) => (
  <Card className={`text-right text-xl font-bold leading-relaxed ${className}`}><span className="ml-2">😱</span>{text}</Card>
);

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
        <SvLogo className="text-4xl" />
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
              className={`btn aspect-square text-2xl ${me.avatar === a ? 'bg-sun/25 ring-2 ring-sun' : 'bg-panel-2'}`}>
              {a}
            </button>
          ))}
        </div>
      </Card>
      <button className="py-2 text-sm text-white/40" onClick={onLeave}>יציאה מהחדר</button>
    </>
  );
}

// ── Phase 0 (optional): write a situation ──

function Compose({ state, me, onToast, timer }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);
  if (me.composed) {
    return (
      <Center>
        <div className="text-6xl animate-pop">✅</div>
        <Title>הסיטואציה נשלחה!</Title>
        <SituationCard text={me.composed} className="text-base" />
        <p className="text-white/60">מחכים לשאר... ({state.compose?.submittedCount}/{state.compose?.total})</p>
      </Center>
    );
  }
  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    const res = await emit('sv:compose', { text });
    setBusy(false);
    if (!res.ok) onToast(res.error);
    else vibrate(30);
  };
  return (
    <form onSubmit={submit} className="flex flex-1 flex-col gap-4">
      {timer}
      <Title>כתבו סיטואציה מטורפת ✍️</Title>
      <p className="text-white/65">משהו מביך, אבסורדי או ישראלי מדי שיכול לקרות למישהו בחדר. כתבו בגוף שלישי, בלי שם. אחר כך כולם יחליטו למי זה הכי יכול לקרות.</p>
      <textarea ref={ref} value={text} maxLength={state.maxSituation || 120} rows={4}
        placeholder={'למשל: נתקע/ת בלי סוללה באמצע שום מקום עם...'}
        aria-label="הסיטואציה שלך"
        className="w-full resize-none rounded-2xl border-2 border-white/10 bg-panel px-4 py-3 text-xl outline-none focus:border-lime"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) submit(e); }} />
      <div className="text-sm text-white/40">{text.length}/{state.maxSituation || 120}</div>
      <button type="submit" disabled={!text.trim() || busy}
        className="btn mt-auto bg-gradient-to-l from-lime to-sun py-5 text-2xl text-ink">
        שליחה 🚀
      </button>
    </form>
  );
}

// ── Phase 1 ──

function MatchVote({ state, me, onToast, timer }) {
  const [busy, setBusy] = useState(false);
  const m = state.match;
  const runoff = state.phase === 'svRunoff';
  const vote = async (targetId) => {
    if (busy) return;
    setBusy(true);
    vibrate(40);
    const res = await emit('sv:vote', { targetId });
    setBusy(false);
    if (!res.ok) onToast(res.error);
  };
  if (me.vote) {
    const t = playerById(state, me.vote);
    return (
      <div className="flex flex-1 flex-col gap-4">
        {timer}
        <Center>
          <Avatar player={t} color={colorFor(state.players, me.vote)} size={120} className="animate-pop" />
          <Title>הצבעת: {t?.id === me.id ? 'לעצמך 😅' : t?.name}</Title>
          <p className="text-white/60">ננעל ✓ מחכים לשאר ({m.votedCount}/{m.eligibleCount})</p>
        </Center>
      </div>
    );
  }
  const candidates = m.candidates.map((id) => playerById(state, id)).filter(Boolean);
  return (
    <div className="flex flex-1 flex-col gap-4">
      {timer}
      {runoff && <div className="text-center font-display text-3xl font-black text-flame animate-pop">⚔️ סיבוב הכרעה!</div>}
      <SituationCard text={m.situation} />
      <div className="font-display text-xl font-black">{runoff ? 'מצביעים שוב, רק בין אלה:' : 'למי זה הכי יכול לקרות? 🤔'}</div>
      <div className={`grid gap-3 ${candidates.length <= 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
        {candidates.map((p) => (
          <button key={p.id} disabled={busy} onClick={() => vote(p.id)}
            className="btn flex flex-col items-center gap-1 rounded-2xl bg-panel-2 px-1 py-3 text-base text-white ring-1 ring-white/10 active:bg-sun active:text-ink">
            <span className="text-4xl">{p.avatar}</span>
            <span className="w-full truncate font-bold">{p.name}</span>
            {p.id === me.id && <span className="text-xs text-sun">(את/ה)</span>}
          </button>
        ))}
      </div>
      <p className="text-center text-sm text-white/50">מותר להצביע גם לעצמך. כולם בוחרים באותו אחד? +400 &quot;תפור עליך&quot;</p>
    </div>
  );
}

function Assigned({ state, me }) {
  const a = state.assigned;
  const mine = a.playerId === me.id;
  const p = playerById(state, a.playerId);
  const how = HOW_TEXT[a.how] ?? HOW_TEXT.majority;
  useEffect(() => { if (mine) vibrate([80, 60, 160]); }, [mine]);
  return (
    <Center>
      <div className="text-lg text-white/60">{how.icon} {how.title}</div>
      {mine ? (
        <>
          <div className="text-7xl animate-wiggle">😱</div>
          <Title className="text-4xl">{a.how === 'bonus' ? 'סיטואציית הבונוס שלך!' : a.how === 'last' ? 'הסיטואציה האחרונה שלך!' : 'זה עליך!'}</Title>
          {a.bonus > 0 && <div className="rounded-2xl bg-sun px-5 py-2 font-display text-3xl font-black text-ink animate-pop">🧵 תפור עליך! <Plus n={a.bonus} /></div>}
        </>
      ) : (
        <>
          <Avatar player={p} color={colorFor(state.players, a.playerId)} size={100} className="animate-pop" />
          <Title>{p?.name} נכנס/ה לסיטואציה</Title>
        </>
      )}
      <SituationCard text={a.situation} />
      {mine && <p className="text-white/60">עוד מעט תכתבו איך יוצאים מזה ✍️</p>}
    </Center>
  );
}

// ── Phase 2 ──

function Writing({ state, me, onToast, timer }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);
  if (!me.situation) return <Center><Title>הסבב הזה בלעדיך</Title><p className="text-white/60">תצטרפו בסבב הבא 🙂</p></Center>;
  if (me.submitted) {
    return (
      <Center>
        <div className="text-6xl animate-pop">✅</div>
        <Title>ננעל!</Title>
        <SituationCard text={me.situation} className="text-base" />
        <Card className="w-full text-right text-lg"><span className="font-bold text-sun">וכדי לצאת מזה... </span>{me.answer}</Card>
        <p className="text-white/60">מחכים לשאר... ({state.writing?.submittedCount}/{state.writing?.total})</p>
      </Center>
    );
  }
  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    const res = await emit('sv:submit', { text });
    setBusy(false);
    if (!res.ok) onToast(res.error);
    else vibrate(30);
  };
  return (
    <form onSubmit={submit} className="flex flex-1 flex-col gap-4">
      {timer}
      <div className="text-sm font-bold text-sun">{me.isBonus ? '⭐ סיטואציית הבונוס שלך' : 'הסיטואציה שלך'}</div>
      <SituationCard text={me.situation} />
      <label htmlFor="escape" className="font-display text-xl font-black">וכדי לצאת מזה אני...</label>
      <textarea id="escape" ref={ref} value={text} maxLength={state.maxAnswer} rows={4}
        placeholder="תוכנית הבריחה שלך"
        className="w-full resize-none rounded-2xl border-2 border-white/10 bg-panel px-4 py-3 text-xl outline-none focus:border-sun"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) submit(e); }} />
      <div className="text-sm text-white/40">{text.length}/{state.maxAnswer}</div>
      <button type="submit" disabled={!text.trim() || busy}
        className="btn mt-auto bg-gradient-to-l from-sun to-flame py-5 text-2xl text-ink">
        נעילה 🔒
      </button>
    </form>
  );
}

// ── Phase 3 ──

function Rate({ state, me, onToast, timer }) {
  const [busy, setBusy] = useState(false);
  const e = state.escape;
  const subject = playerById(state, e.playerId);
  if (me.isSubject) {
    return (
      <div className="flex flex-1 flex-col gap-4">
      {timer}
      <Center>
        <div className="text-7xl animate-wiggle">🙈</div>
        <Title>כולם מדרגים את הבריחה שלך!</Title>
        <p className="text-white/60">{state.rating.votedCount}/{state.rating.eligibleCount} דירגו</p>
      </Center>
      </div>
    );
  }
  const rate = async (tier) => {
    if (busy) return;
    setBusy(true);
    vibrate(40);
    const res = await emit('sv:rate', { tier });
    setBusy(false);
    if (!res.ok) onToast(res.error);
  };
  if (me.rating) {
    const t = state.tiers.find((x) => x.key === me.rating);
    return (
      <div className="flex flex-1 flex-col gap-4">
        {timer}
        <Center>
          <div className="flex h-32 w-32 items-center justify-center rounded-full text-6xl animate-pop" style={{ background: `${t.color}26`, boxShadow: `0 0 0 3px ${t.color}, 0 0 30px ${t.color}66` }}>{t.icon}</div>
          <Title>{t.label}</Title>
          <p className="text-white/60">ננעל ✓ מחכים לשאר ({state.rating.votedCount}/{state.rating.eligibleCount})</p>
        </Center>
      </div>
    );
  }
  return (
    <div className="flex flex-1 flex-col gap-3">
      {timer}
      <div className="text-sm text-white/60">{subject?.avatar} {subject?.name} · {e.situation}</div>
      <Card className="p-4 text-lg leading-relaxed"><span className="font-bold text-sun">וכדי לצאת מזה הוא/היא... </span>{e.answer}</Card>
      <div className="font-display text-xl font-black">איך הוא/היא יצא/ה מזה?</div>
      <div className="flex flex-1 flex-col gap-2">
        {state.tiers.map((t) => (
          <button key={t.key} disabled={busy} onClick={() => rate(t.key)}
            className="btn flex flex-1 items-center gap-3 rounded-2xl px-4 py-3 text-right text-xl text-white"
            style={{ background: `${t.color}26`, boxShadow: `inset 0 0 0 2px ${t.color}` }}>
            <span className="text-3xl">{t.icon}</span>
            <span className="flex-1">{t.label}</span>
            <span className="font-display font-black" style={{ color: t.color }}>{fmt(t.points)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Result({ state, me }) {
  const r = state.result;
  const subject = playerById(state, r.playerId);
  const tier = state.tiers.find((t) => t.key === r.tier);
  const mineTier = state.tiers.find((t) => t.key === me.rating);
  useEffect(() => { if (me.chaser) vibrate([200, 100, 200, 100, 400]); }, [me.chaser]);
  const bg = me.chaser ? 'from-flame/40 to-disagree/30' : me.isSubject && r.score >= 500 ? 'from-lime/25 to-agree/20' : 'from-white/5 to-white/5';
  return (
    <div className={`flex flex-1 flex-col items-center justify-center gap-4 rounded-[2rem] bg-gradient-to-b ${bg} p-6 text-center animate-pop`}>
      {me.isSubject ? (
        <>
          <Title>{r.noVotes ? 'אף אחד לא דירג 🦗' : `${tier?.icon} ${tier?.label}`}</Title>
          <div className={`font-display text-7xl font-black ${r.score > 0 ? 'text-lime' : 'text-white/40'}`}>{r.score > 0 ? <Plus n={r.score} /> : '0'}</div>
          {!r.noVotes && <p className="text-white/60">ממוצע של {r.voterCount} מדרגים</p>}
        </>
      ) : (
        <>
          <Avatar player={subject} color={colorFor(state.players, r.playerId)} size={84} />
          <Title>{subject?.name}: {tier ? `${tier.icon} ${tier.label}` : 'בלי דירוג'}</Title>
          <div className="font-display text-5xl font-black text-sun"><Plus n={r.score} /></div>
          {mineTier && <p className="text-white/70">אתם דירגתם: {mineTier.icon} {mineTier.label}</p>}
        </>
      )}
      {me.chaser && (
        <div className="flex flex-col items-center gap-1 animate-shake">
          <div className="text-8xl">🥃</div>
          <div className="font-display text-4xl font-black text-flame">מרימים צ&apos;ייסר!</div>
        </div>
      )}
      {state.drinking && r.dead && <p className="text-lg font-bold text-flame/90">{r.drinkMessage}</p>}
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
      <div className="text-lg text-white/60">{final ? 'סוף המשחק' : `אחרי סבב ${state.cycle}`}</div>
      <div className="font-display text-8xl font-black text-sun">#{rank}</div>
      <Title>{final ? (rank === 1 ? 'יצאת מזה הכי טוב! 👑' : 'שרדת את הערב!') : 'המקום שלך'}</Title>
      <div className="font-display text-4xl font-black">{fmt(self?.score)} <span className="text-xl text-white/50">נק׳</span></div>
      {!final && <div className={`text-xl font-bold ${delta ? 'text-lime' : 'text-white/40'}`}><Plus n={delta} /> בסבב הזה</div>}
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

const Watch = ({ icon, title, sub }) => (
  <Center>
    <div className="text-8xl animate-float">{icon}</div>
    <Title className="text-4xl">{title}</Title>
    {sub && <p className="text-lg text-white/70">{sub}</p>}
  </Center>
);

export default function SurvivePlayer({ state, offset, onToast, onLeave }) {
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
    case 'svIntro': body = <Watch icon="📺" title="הקשיבו למסך הראשי" sub="עוד כמה שניות מסבירים איך משחקים 👀" />; break;
    case 'svCycle': body = <Watch icon="😈" title={`סבב ${state.cycle}!`} sub="סיטואציות חדשות בדרך" />; break;
    case 'svCompose': body = <Compose state={state} me={me} onToast={onToast} timer={timer} />; break;
    case 'svMatch':
    case 'svRunoff': body = <MatchVote state={state} me={me} onToast={onToast} timer={timer} />; break;
    case 'svWheel': body = <Watch icon="🎡" title="גלגל המזל מסתובב!" sub="עיניים על המסך 👀" />; break;
    case 'svAssigned':
    case 'svBonus': body = <Assigned state={state} me={me} />; break;
    case 'svWriting': body = <Writing state={state} me={me} onToast={onToast} timer={timer} />; break;
    case 'svPresent':
      body = me.isSubject
        ? <Watch icon="🎤" title="עכשיו תורך!" sub="כולם עומדים לראות איך יצאת מזה" />
        : <Watch icon="🍿" title="עיניים על המסך" sub="עוד רגע מדרגים" />;
      break;
    case 'svRate': body = <Rate state={state} me={me} onToast={onToast} timer={timer} />; break;
    case 'svResult': body = <Result state={state} me={me} />; break;
    case 'svScores': body = <Standing state={state} me={me} />; break;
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
      <div key={`${state.phase}-${state.cycle}-${state.match?.number ?? ''}-${state.escape?.index ?? ''}`} className="flex flex-1 flex-col gap-4 animate-rise">
        {body}
      </div>
    </main>
  );
}
