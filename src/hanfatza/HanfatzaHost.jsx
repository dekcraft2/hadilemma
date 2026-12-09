import { useEffect, useRef } from 'react';
import { emit } from '../socket.js';
import { sfx, music } from '../sound.js';
import ErrorBoundary from '../components/ErrorBoundary.jsx';
import { useRemaining } from '../components/ui.jsx';
import { ControlBar } from '../host/HostApp.jsx';
import HanfatzaIntro from './HanfatzaIntro.jsx';
import {
  HzLobby, HzRoundIntro, HzWriting, HzBattle, HzBattleResult, HzScores, HzFinalVote, HzFinalResult, HzGameOver,
} from './HostHzScreens.jsx';

/** Music: peppy intro, an upbeat groove while writing, chill while the room votes. */
function useHzMusic(phase) {
  useEffect(() => {
    const track = {
      hzIntro: 'intro',
      hzRoundIntro: 'intro',
      hzWriting: 'upbeat',
      hzBattle: 'chill',
      hzFinalVote: 'chill',
    }[phase] ?? null;
    music.set(track, phase === 'hzBattleResult' || phase === 'hzFinalResult' ? 0.3 : 0.9);
  }, [phase]);
  useEffect(() => () => music.set(null, 0.3), []);
}

function useHzSounds(state, offset) {
  const prev = useRef(null);
  const { sec } = useRemaining(state, offset);
  const lastTick = useRef(null);

  useEffect(() => {
    const p = prev.current;
    prev.current = state;
    if (!p) return;
    const step = (s) => `${s.phase}-${s.round}-${s.battle?.index ?? ''}`;
    if (step(state) !== step(p)) {
      switch (state.phase) {
        case 'hzIntro':
        case 'hzRoundIntro': sfx.start(); break;
        case 'hzBattleResult': {
          sfx.drumroll(1.5);
          const r = state.result;
          setTimeout(() => {
            if (r?.knockout) sfx.perfect();
            else if (r?.outcome === 'novotes') sfx.fail();
            else if (r?.tie) sfx.minority();
            else sfx.join();
            if (state.drinking && r?.drinkMessage) setTimeout(() => sfx.drink(), 900);
          }, 2600);
          break;
        }
        case 'hzFinalResult': {
          const n = state.finalResult?.ranking.length ?? 3;
          sfx.drumroll(Math.min(4, 0.5 + n * 0.7));
          setTimeout(() => {
            sfx.fanfare();
            if (state.drinking && state.finalResult?.drinkMessage) setTimeout(() => sfx.drink(), 900);
          }, 500 + n * 700);
          break;
        }
        case 'gameover': sfx.fanfare(); break;
        default: sfx.whoosh();
      }
      return;
    }
    if (state.players.length > p.players.length) sfx.join();
    if ((state.writing?.submittedCount ?? 0) > (p.writing?.submittedCount ?? 0)) sfx.submit();
    if ((state.battle?.votedCount ?? 0) > (p.battle?.votedCount ?? 0)) sfx.blip();
    if ((state.finalVote?.votedCount ?? 0) > (p.finalVote?.votedCount ?? 0)) sfx.blip();
  }, [state]);

  useEffect(() => {
    if (!['hzWriting', 'hzBattle', 'hzFinalVote'].includes(state.phase)) return;
    if (sec > 0 && sec <= 10 && lastTick.current !== `${state.phaseEndsAt}-${sec}`) {
      lastTick.current = `${state.phaseEndsAt}-${sec}`;
      sfx.tick(sec <= 5);
    }
  }, [sec, state.phase, state.phaseEndsAt]);
}

const SCREENS = {
  lobby: HzLobby,
  hzIntro: HanfatzaIntro,
  hzRoundIntro: HzRoundIntro,
  hzWriting: HzWriting,
  hzBattle: HzBattle,
  hzBattleResult: HzBattleResult,
  hzScores: HzScores,
  hzFinalVote: HzFinalVote,
  hzFinalResult: HzFinalResult,
  gameover: HzGameOver,
};

export default function HanfatzaHost({ state, offset, onToast, onLeave }) {
  useHzSounds(state, offset);
  useHzMusic(state.phase);
  const Screen = SCREENS[state.phase] ?? HzLobby;
  const key = `${state.phase}-${state.round}-${state.battle?.index ?? ''}`;
  return (
    <div className="min-h-dvh pb-24">
      <div key={key} className="animate-rise">
        <ErrorBoundary key={key} onSkip={() => emit('host:next')}>
          <Screen state={state} offset={offset} onToast={onToast} onLeave={onLeave} />
        </ErrorBoundary>
      </div>
      <ControlBar state={state} onToast={onToast} onLeave={onLeave} />
    </div>
  );
}
