import { useState } from 'react';
import { Logo } from '../components/ui.jsx';
import { loadProfile, saveAvatar, saveName } from '../profile.js';

export const AVATARS = ['🦊', '🐙', '🦄', '🐸', '🐼', '🦁', '🐵', '🐯', '🐨', '🐧', '🦖', '👽', '🤖', '👻', '🍕', '🌵', '🔥', '🍉'];

export default function JoinScreen({ initialCode = '', onJoin, onBack }) {
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState(() => loadProfile().name);
  const [avatar, setAvatar] = useState(() => {
    const saved = loadProfile().avatar;
    return AVATARS.includes(saved) ? saved : AVATARS[Math.floor(Math.random() * AVATARS.length)];
  });
  const [busy, setBusy] = useState(false);
  const ready = code.length === 4 && name.trim().length > 0;

  const submit = async (e) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    saveName(name.trim());
    saveAvatar(avatar);
    await onJoin({ code, name: name.trim(), avatar });
    setBusy(false);
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-5 py-8">
      <div className="flex items-center justify-between">
        <Logo className="text-4xl" />
        <button className="text-sm text-white/50" onClick={onBack}>חזרה</button>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-5 animate-rise">
        <label className="flex flex-col gap-2">
          <span className="font-display text-lg font-bold">קוד החדר</span>
          <input
            className="code-font w-full rounded-2xl border-2 border-white/10 bg-panel px-4 py-4 text-center text-4xl font-black uppercase text-sun outline-none focus:border-sun"
            value={code} inputMode="text" autoCapitalize="characters" autoComplete="off" spellCheck={false}
            maxLength={4} placeholder="ABCD"
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))} />
        </label>
        <label className="flex flex-col gap-2">
          <span className="font-display text-lg font-bold">איך קוראים לך?</span>
          <input
            className="w-full rounded-2xl border-2 border-white/10 bg-panel px-4 py-4 text-2xl font-bold outline-none focus:border-agree"
            value={name} maxLength={14} placeholder="כינוי קצר" autoComplete="nickname"
            onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="flex flex-col gap-2">
          <span className="font-display text-lg font-bold">בחרו דמות</span>
          <div className="grid grid-cols-6 gap-2">
            {AVATARS.map((a) => (
              <button type="button" key={a} onClick={() => { setAvatar(a); saveAvatar(a); }}
                className={`btn aspect-square text-3xl ${avatar === a ? 'scale-110 bg-agree/25 ring-2 ring-agree' : 'bg-panel'}`}>
                {a}
              </button>
            ))}
          </div>
        </div>
        <button type="submit" disabled={!ready || busy}
          className="btn mt-2 bg-gradient-to-l from-agree to-lime py-5 text-2xl text-ink shadow-[0_0_30px_rgb(34_228_255/0.4)]">
          {busy ? 'נכנסים...' : 'יאללה, אני בפנים'}
        </button>
      </form>
    </main>
  );
}
