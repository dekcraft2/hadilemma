import { useEffect, useRef } from 'react';
import { emit } from '../socket.js';
import { sfx, music } from '../sound.js';
import ErrorBoundary from '../components/ErrorBoundary.jsx';
import { useRemaining } from '../components/ui.jsx';
import { ControlBar } from '../host/HostApp.jsx';
import SurviveIntro from './SurviveIntro.jsx';
import {
  SvLobby, SvCycle, SvCompose, SvMatch, SvWheel, SvAssigned, SvWriting, SvPresent, SvRate, SvResult, SvScores, SvGameOver,
} from './HostSvScreens.jsx';

/** Music: peppy intro, chill while voting / rating, an upbeat countdown groove while writing escape plans. */
function useSvMusic(phase) {
  useEffect(() => {
    const track = {
      svIntro: 'intro',
      svCycle: 'intro',
      svCompose: 'upbeat',
      svMatch: 'chill',
      svRunoff: 'chill',
      svWriting: 'upbeat',
      svRate: 'chill',
    }[phase] ?? null;
    music.set(track, phase === 'svWheel' || phase === 'svResult' ? 0.3 : 0.9);
  }, [phase]);
  useEffect(() => () => music.set(null, 0.3), []);
}

function useSvSounds(state, offset) {
  const prev = useRef(null);
  const { sec } = useRemaining(state, offset);
  const lastTick = useRef(null);

  useEffect(() => {
    const p = prev.current;
    prev.current = state;
    if (!p) return;
    const step = (s) => `${s.phase}-${s.cycle}-${s.match?.number ?? ''}-${s.escape?.index ?? ''}`;
    if (step(state) !== step(p)) {
      switch (state.phase) {
        case 'svIntro':
        case 'svCycle': sfx.start(); break;
        case 'svRunoff': sfx.minority(); break;
        case 'svWheel': sfx.spin((state.phaseDuration || 6000) / 1000 * (5 / 6) * 0.95); break;
        case 'svAssigned':
          if (state.assigned?.how === 'unanimous') sfx.perfect();
          else sfx.join();
          break;
        case 'svBonus': sfx.fanfare(); break;
        case 'svPresent': sfx.whoosh(); break;
        case 'svRate': sfx.join(); break;
        case 'svResult': {
          sfx.drumroll(1.6);
          const r = state.result;
          setTimeout(() => {
            if (r?.dead) {
              sfx.dead();
              if (state.drinking) setTimeout(() => sfx.drink(), 1300);
            } else if (r?.score >= 750) sfx.perfect();
            else if (!r?.noVotes) sfx.minority();
          }, 2300);
          break;
        }
        case 'gameover': sfx.fanfare(); break;
        default: sfx.whoosh();
      }
      return;
    }
    if (state.players.length > p.players.length) sfx.join();
    if ((state.writing?.submittedCount ?? 0) > (p.writing?.submittedCount ?? 0)) sfx.submit();
    if ((state.compose?.submittedCount ?? 0) > (p.compose?.submittedCount ?? 0)) sfx.submit();
    if ((state.match?.votedCount ?? 0) > (p.match?.votedCount ?? 0)) sfx.blip();
    if ((state.rating?.votedCount ?? 0) > (p.rating?.votedCount ?? 0)) sfx.blip();
  }, [state]);

  useEffect(() => {
    if (!['svCompose', 'svMatch', 'svRunoff', 'svWriting', 'svRate'].includes(state.phase)) return;
    if (sec > 0 && sec <= 10 && lastTick.current !== `${state.phaseEndsAt}-${sec}`) {
      lastTick.current = `${state.phaseEndsAt}-${sec}`;
      sfx.tick(sec <= 5);
    }
  }, [sec, state.phase, state.phaseEndsAt]);
}

const SCREENS = {
  lobby: SvLobby,
  svIntro: SurviveIntro,
  svCycle: SvCycle,
  svCompose: SvCompose,
  svMatch: SvMatch,
  svRunoff: SvMatch,
  svWheel: SvWheel,
  svAssigned: SvAssigned,
  svBonus: SvAssigned,
  svWriting: SvWriting,
  svPresent: SvPresent,
  svRate: SvRate,
  svResult: SvResult,
  svScores: SvScores,
  gameover: SvGameOver,
};

export default function SurviveHost({ state, offset, onToast, onLeave }) {
  useSvSounds(state, offset);
  useSvMusic(state.phase);
  const Screen = SCREENS[state.phase] ?? SvLobby;
  const key = `${state.phase}-${state.cycle}-${state.match?.number ?? ''}-${state.escape?.index ?? ''}`;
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
