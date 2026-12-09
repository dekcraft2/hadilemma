import { useEffect, useRef, useState } from 'react';
import { emit } from '../socket.js';
import { sfx, isSoundOn, setSoundOn, music, isMusicOn, setMusicOn } from '../sound.js';
import { useRemaining } from '../components/ui.jsx';
import HostTutorial from './HostTutorial.jsx';
import { HostLobby, HostRoundIntro, HostWriting, HostVoting, HostReveal, HostScores, HostGameOver } from './HostScreens.jsx';

/** Background music: a peppy loop for the tutorial, a chill one while people type and vote. */
function useHostMusic(phase) {
  useEffect(() => {
    const track = phase === 'tutorial' ? 'intro' : phase === 'writing' || phase === 'voting' ? 'chill' : null;
    // fade out quickly before the reveal drumroll, gently everywhere else
    music.set(track, phase === 'reveal' ? 0.35 : 0.9);
  }, [phase]);
  useEffect(() => () => music.set(null, 0.3), []);
}

/** Plays party cues on the host screen based on what changed in the state. */
function useHostSounds(state, offset) {
  const prev = useRef(null);
  const { sec } = useRemaining(state, offset);
  const lastTick = useRef(null);

  useEffect(() => {
    const p = prev.current;
    prev.current = state;
    if (!p) return;
    if (state.phase !== p.phase || state.dilemma?.index !== p.dilemma?.index) {
      if (state.phase === 'roundIntro' || state.phase === 'tutorial') sfx.start();
      else if (state.phase === 'reveal') {
        sfx.drumroll(1.5);
        const o = state.result?.outcome;
        setTimeout(() => {
          if (o === 'perfect') sfx.perfect();
          else if (o === 'fail') sfx.fail();
          else sfx.minority();
          if (state.drinking && state.result?.drinkerIds?.length) setTimeout(() => sfx.drink(), 700);
          if (state.result?.pokerFace) setTimeout(() => sfx.join(), 1700);
        }, 2300);
      } else if (state.phase === 'gameover') sfx.fanfare();
      else sfx.whoosh();
      return;
    }
    if (state.players.length > p.players.length) sfx.join();
    if ((state.writing?.submittedCount ?? 0) > (p.writing?.submittedCount ?? 0)) sfx.submit();
    if ((state.voting?.votedCount ?? 0) > (p.voting?.votedCount ?? 0)) sfx.blip();
  }, [state]);

  useEffect(() => {
    if (!['writing', 'voting'].includes(state.phase)) return;
    if (sec > 0 && sec <= 10 && lastTick.current !== `${state.phaseEndsAt}-${sec}`) {
      lastTick.current = `${state.phaseEndsAt}-${sec}`;
      sfx.tick(sec <= 5);
    }
  }, [sec, state.phase, state.phaseEndsAt]);
}

function ControlBar({ state, onToast }) {
  const [sound, setSound] = useState(isSoundOn());
  const [musicOn, setMusic] = useState(isMusicOn());
  const [fs, setFs] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const h = () => setFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', h);
    return () => document.removeEventListener('fullscreenchange', h);
  }, []);

  const call = async (ev, payload) => {
    const res = await emit(ev, payload);
    if (!res.ok) onToast(res.error);
  };
  const connectedCount = state.players.filter((p) => p.connected).length;
  const canNext = state.phase === 'lobby' ? connectedCount >= state.minPlayers : state.phase !== 'gameover';

  return (
    <div className="fixed inset-x-0 bottom-3 z-40 flex justify-center px-3 opacity-60 transition-opacity hover:opacity-100 focus-within:opacity-100">
      <div className="glass flex flex-wrap items-center justify-center gap-2 rounded-2xl px-3 py-2 text-sm shadow-2xl">
        <span className="code-font rounded-lg bg-white/10 px-2 py-1 font-bold">{state.code}</span>
        <button className="btn bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20" disabled={!canNext}
          onClick={() => call('host:next')}>
          ⏭ דלג / המשך לשלב הבא
        </button>
        <button className={`btn px-3 py-1.5 text-sm ${state.drinking ? 'bg-flame/90 text-ink' : 'bg-white/10'}`}
          onClick={() => call('host:setDrinking', { on: !state.drinking })}
          aria-pressed={state.drinking}>
          🍺 מצב משחק שתייה: {state.drinking ? 'פועל' : 'כבוי'}
        </button>
        <button className="btn bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20" aria-pressed={sound}
          onClick={() => { setSoundOn(!sound); setSound(!sound); if (!sound) sfx.blip(); }}>
          {sound ? '🔊 סאונד' : '🔇 סאונד'}
        </button>
        <button className={`btn px-3 py-1.5 text-sm ${musicOn && sound ? 'bg-white/10 hover:bg-white/20' : 'bg-white/5 text-white/50'}`} aria-pressed={musicOn}
          onClick={() => { setMusicOn(!musicOn); setMusic(!musicOn); }}>
          {musicOn ? '🎵 מוזיקה' : '🎵 מוזיקה: כבויה'}
        </button>
        <button className="btn bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20"
          onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())}>
          {fs ? '🗗' : '⛶'} מסך מלא
        </button>
      </div>
    </div>
  );
}

export default function HostApp({ state, offset, onToast, onLeave }) {
  useHostSounds(state, offset);
  useHostMusic(state.phase);
  const props = { state, offset, onToast, onLeave };
  const screens = {
    lobby: HostLobby,
    tutorial: HostTutorial,
    roundIntro: HostRoundIntro,
    writing: HostWriting,
    voting: HostVoting,
    reveal: HostReveal,
    scores: HostScores,
    gameover: HostGameOver,
  };
  const Screen = screens[state.phase] ?? HostLobby;
  const key = `${state.phase}-${state.round}-${state.dilemma?.index ?? ''}`;
  return (
    <div className="min-h-dvh pb-24">
      <div key={key} className="animate-rise">
        <Screen {...props} />
      </div>
      <ControlBar state={state} onToast={onToast} />
    </div>
  );
}
