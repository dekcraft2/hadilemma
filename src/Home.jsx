import { useState } from 'react';
import { Logo } from './components/ui.jsx';

export default function Home({ onHost, onJoin }) {
  const [busy, setBusy] = useState(false);
  return (
    <main className="relative mx-auto flex min-h-dvh max-w-3xl flex-col items-center justify-center gap-10 px-6 py-12 text-center">
      <div className="animate-rise">
        <div className="mb-4 text-7xl animate-float">⚖️</div>
        <Logo className="text-7xl sm:text-8xl" />
        <p className="mt-5 text-lg text-white/75 sm:text-xl">
          תכתבו תנאי שיפצל את החדר בדיוק באמצע.
          <br />
          50/50 זה ניצחון. פה אחד זה... שלוק.
        </p>
      </div>

      <div className="grid w-full max-w-md gap-4 animate-rise" style={{ animationDelay: '120ms' }}>
        <button className="btn bg-agree py-5 text-2xl text-ink shadow-[0_0_30px_rgb(34_228_255/0.5)] hover:brightness-110"
          onClick={onJoin}>
          📱 יש לי קוד, אני נכנס
        </button>
        <button className="btn border-2 border-disagree/70 bg-disagree/10 py-4 text-xl text-white hover:bg-disagree/20"
          disabled={busy}
          onClick={async () => { setBusy(true); await onHost(); setBusy(false); }}>
          📺 פתח חדר חדש (Host)
        </button>
        <p className="text-sm text-white/50">את החדר פותחים על המסך הגדול (טלוויזיה / לפטופ). כולם מצטרפים מהטלפון.</p>
      </div>

      <div className="grid w-full max-w-2xl grid-cols-3 gap-3 text-sm text-white/70 animate-rise" style={{ animationDelay: '240ms' }}>
        {[
          ['✍️', 'כל אחד משלים דילמה עם תנאי משלו'],
          ['🗳️', 'כולם מצביעים: זורם או חותך'],
          ['🎯', 'פיצול מושלם = 1,000 נקודות'],
        ].map(([icon, text]) => (
          <div key={icon} className="glass rounded-2xl p-4">
            <div className="text-3xl">{icon}</div>
            <div className="mt-2 leading-snug">{text}</div>
          </div>
        ))}
      </div>
      <p className="text-xs text-white/35">3–10 שחקנים · 18+ במצב שתייה · שתו באחריות 🙏</p>
    </main>
  );
}
