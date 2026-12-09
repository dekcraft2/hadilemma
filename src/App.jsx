import { useCallback, useEffect, useState } from 'react';
import { socket, emit } from './socket.js';
import { loadSession, saveSession, clearSession } from './session.js';
import { Toast } from './components/ui.jsx';
import Home from './Home.jsx';
import HostApp from './host/HostApp.jsx';
import PlayerApp from './player/PlayerApp.jsx';
import JoinScreen from './player/JoinScreen.jsx';
import SurviveHost from './survive/SurviveHost.jsx';
import SurvivePlayer from './survive/SurvivePlayer.jsx';
import HanfatzaHost from './hanfatza/HanfatzaHost.jsx';
import HanfatzaPlayer from './hanfatza/HanfatzaPlayer.jsx';

// ?join=ABCD (from the QR code or the host's "join as player" button) opens the join flow.
function readJoinParam() {
  const url = new URL(window.location.href);
  const code = url.searchParams.get('join');
  if (!code) return null;
  url.searchParams.delete('join');
  window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  const clean = code.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  const s = loadSession();
  // A tab opened from the host tab may inherit its session: a join link always means "player".
  if (s && !(s.role === 'player' && s.code === clean)) clearSession();
  return clean;
}
const initialJoin = readJoinParam();

export default function App() {
  const [session, setSession] = useState(loadSession);
  const [state, setState] = useState(null);
  const [offset, setOffset] = useState(0);
  const [connected, setConnected] = useState(socket.connected);
  const [toast, setToast] = useState(null);
  const [view, setView] = useState(initialJoin ? 'join' : 'home');
  const [joinCode] = useState(initialJoin || '');

  const reset = useCallback((message, nextView = 'home') => {
    clearSession();
    setSession(null);
    setState(null);
    setView(nextView);
    if (message) setToast(message);
  }, []);

  useEffect(() => {
    const resume = async () => {
      const s = loadSession();
      if (!s) return;
      const res = s.role === 'host'
        ? await emit('host:resume', { code: s.code, hostToken: s.hostToken })
        : await emit('player:resume', { code: s.code, playerId: s.playerId });
      if (!res.ok) reset(res.error);
    };
    const onConnect = () => { setConnected(true); resume(); };
    const onDisconnect = () => setConnected(false);
    const onState = (st) => {
      // A tab left open from before an update runs old code against the new server: reload once.
      if (st.version && st.version !== __APP_VERSION__) {
        const key = 'hadilemma.reloadedFor';
        if (sessionStorage.getItem(key) !== st.version) {
          sessionStorage.setItem(key, st.version);
          window.location.reload();
          return;
        }
      }
      setOffset(st.serverNow - Date.now());
      setState(st);
    };
    const onKicked = () => reset('המארח הוציא אותך מהחדר');
    // Host ended the game: phones go back to the join screen, ready for the next room code.
    const onClosed = () => {
      if (loadSession()?.role === 'host') return; // the host's own "end game" handles its screen
      reset('המארח סיים את המשחק. אפשר להצטרף לחדר חדש', 'join');
    };
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('state', onState);
    socket.on('room:kicked', onKicked);
    socket.on('room:closed', onClosed);
    if (socket.connected) onConnect();
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('state', onState);
      socket.off('room:kicked', onKicked);
      socket.off('room:closed', onClosed);
    };
  }, [reset]);

  const startSession = (s) => { saveSession(s); setSession(s); };

  const createRoom = async (game = 'dilemma') => {
    const res = await emit('host:create', { game });
    if (!res.ok) return setToast(res.error);
    startSession({ role: 'host', code: res.code, hostToken: res.hostToken });
  };

  const joinRoom = async ({ code, name, avatar }) => {
    const res = await emit('player:join', { code, name, avatar });
    if (!res.ok) { setToast(res.error); return false; }
    startSession({ role: 'player', code: res.code, playerId: res.playerId });
    return true;
  };

  const leave = async () => {
    if (session?.role === 'player') await emit('player:leave');
    if (session?.role === 'host') await emit('host:close');
    reset();
  };

  let body;
  if (session && (!state || state.role !== session.role)) {
    body = (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 text-white/70">
        <div className="text-6xl animate-wiggle">⚖️</div>
        <div className="font-display text-xl">{connected ? 'מתחברים לחדר...' : 'מחפשים את השרת...'}</div>
        <button className="text-sm text-white/40 underline" onClick={() => reset()}>התחלה מחדש</button>
      </div>
    );
  } else if (session?.role === 'host') {
    body = state.game === 'survive'
      ? <SurviveHost state={state} offset={offset} onToast={setToast} onLeave={leave} />
      : state.game === 'hanfatza'
        ? <HanfatzaHost state={state} offset={offset} onToast={setToast} onLeave={leave} />
        : <HostApp state={state} offset={offset} onToast={setToast} onLeave={leave} />;
  } else if (session?.role === 'player') {
    body = state.game === 'survive'
      ? <SurvivePlayer state={state} offset={offset} onToast={setToast} onLeave={leave} />
      : state.game === 'hanfatza'
        ? <HanfatzaPlayer state={state} offset={offset} onToast={setToast} onLeave={leave} />
        : <PlayerApp state={state} offset={offset} onToast={setToast} onLeave={leave} />;
  } else if (view === 'join') {
    body = <JoinScreen initialCode={joinCode} onJoin={joinRoom} onBack={() => setView('home')} />;
  } else {
    body = <Home onHost={createRoom} onJoin={() => setView("join")} onToast={setToast} />;
  }

  return (
    <div className="party-bg relative min-h-dvh overflow-x-hidden">
      {session && !connected && state && (
        <div className="fixed inset-x-0 top-0 z-50 bg-disagree/90 py-1.5 text-center text-sm font-bold">החיבור נפל, מתחברים מחדש...</div>
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
      {body}
    </div>
  );
}
