import { useState } from 'react';

const GAMES = [
  {
    key: 'dilemma',
    title: 'הדילמה',
    icon: '⚖️',
    tagline: "הצעה מפתה, ואתם כותבים את הקאץ'. מפצלים את החדר 50/50?",
    meta: '3–10 שחקנים · 15 דק׳',
    gradient: 'from-agree/40 via-panel-2 to-disagree/40',
    active: true,
    badge: 'שחק עכשיו',
  },
  {
    key: 'survive',
    title: 'איך יוצאים מזה?',
    icon: '🆘',
    tagline: 'החדר מחליט מי נתקע באיזו סיטואציה מטורפת. אתם כותבים איך יוצאים ממנה',
    meta: '3–10 שחקנים · 15–25 דק׳',
    gradient: 'from-sun/35 via-panel-2 to-flame/40',
    active: true,
    badge: 'חדש!',
    accent: 'sun',
  },
  {
    key: 'hanfatza',
    title: 'הנפצה',
    icon: '💣',
    tagline: 'כותרת יבשה או תירוץ רגיל? מנפחים עד הגג, ראש בראש, והחדר מצביע מי לקח',
    meta: '3–10 שחקנים · 15–20 דק׳',
    gradient: 'from-flame/40 via-panel-2 to-disagree/40',
    active: true,
    badge: 'חדש!',
    accent: 'flame',
  },
  { key: 'screenshot', title: 'צילום מסך', icon: '📸', tagline: 'מי שלח את ההודעה הזאת בקבוצה?', meta: '3–8 שחקנים', gradient: 'from-sun/25 to-panel-2' },
  { key: 'blind', title: 'ציור עיוור', icon: '🙈', tagline: 'מציירים בטלפון בלי להסתכל. כולם מנחשים מה יצא', meta: '3–8 שחקנים', gradient: 'from-lime/20 to-panel-2' },
  { key: 'whosaid', title: 'מי אמר?', icon: '🕵️', tagline: 'ציטוטים אמיתיים מהחבר\'ה. מי מכם אמר את זה?', meta: '4–10 שחקנים', gradient: 'from-disagree/25 to-panel-2' },
];

// Per-card colors for the active games (the dilemma uses the default cyan/lime).
const ACCENTS = {
  default: { ring: 'ring-agree/60 shadow-[0_0_50px_rgb(34_228_255/0.25)]', badge: 'bg-lime', title: 'text-5xl', button: 'from-agree to-lime' },
  sun: { ring: 'ring-sun/70 shadow-[0_0_50px_rgb(255_210_63/0.25)]', badge: 'bg-sun', title: 'text-[2.6rem] leading-tight', button: 'from-sun to-flame' },
  flame: { ring: 'ring-flame/70 shadow-[0_0_50px_rgb(255_43_214/0.25)]', badge: 'bg-flame', title: 'text-5xl', button: 'from-flame to-disagree' },
};

function BrandLogo() {
  return (
    <div className="flex items-center gap-4">
      <div className="relative flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-sun to-flame text-5xl shadow-[0_0_40px_rgb(255_210_63/0.45)] animate-float">
        📦
        <span className="absolute -left-2 -top-3 text-3xl animate-wiggle">🎉</span>
      </div>
      <div className="text-right">
        <div className="font-display text-[clamp(2.6rem,6vw,4.5rem)] font-black leading-none">
          <span className="bg-gradient-to-l from-sun via-white to-agree bg-clip-text text-transparent">מחוץ לקופסה</span>
        </div>
        <div className="mt-1 text-white/60">משחקי מסיבה בעברית. המסך הגדול מארח, הטלפונים הם השלטים.</div>
      </div>
    </div>
  );
}

export default function Home({ onHost, onJoin, onToast }) {
  const [busy, setBusy] = useState(false);
  const open = async (g) => {
    if (!g.active) { onToast(`${g.icon} "${g.title}" בקרוב! בינתיים יש את הדילמה, איך יוצאים מזה והנפצה 😉`); return; }
    if (busy) return;
    setBusy(g.key);
    await onHost(g.key);
    setBusy(false);
  };
  return (
    <main className="relative mx-auto flex min-h-dvh max-w-6xl flex-col gap-8 px-5 py-8 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-6 animate-rise">
        <BrandLogo />
        <button className="btn bg-agree px-6 py-4 text-xl text-ink shadow-[0_0_30px_rgb(34_228_255/0.5)] hover:brightness-110" onClick={onJoin}>
          📱 יש לי קוד, אני נכנס
        </button>
      </header>

      <section className="animate-rise" style={{ animationDelay: '100ms' }}>
        <div className="mb-4 flex items-end justify-between">
          <h2 className="font-display text-2xl font-black">מה משחקים הערב?</h2>
          <span className="text-sm text-white/45">בוחרים משחק במסך הגדול, וכולם מצטרפים מהטלפון</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {GAMES.map((g, i) => {
            const accent = ACCENTS[g.accent] ?? ACCENTS.default;
            return (
            <button key={g.key} onClick={() => open(g)} disabled={!!busy && g.active}
              className={`group relative flex flex-col items-start gap-3 overflow-hidden rounded-3xl bg-gradient-to-br ${g.gradient} p-6 text-right transition-transform animate-pop ${
                g.active
                  ? `min-h-64 ring-2 hover:-translate-y-1 sm:col-span-1 lg:row-span-2 ${accent.ring}`
                  : 'min-h-40 ring-1 ring-white/10 hover:-translate-y-0.5'
              }`}
              style={{ animationDelay: `${150 + i * 80}ms` }}>
              {!g.active && (
                <span className="absolute left-4 top-4 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-white/80">🔒 בקרוב</span>
              )}
              {g.active && (
                <span className={`absolute left-4 top-4 rounded-full px-3 py-1 text-xs font-black text-ink ${accent.badge}`}>{g.badge}</span>
              )}
              <span className={`${g.active ? 'text-7xl' : 'text-5xl opacity-80'} transition-transform group-hover:scale-110 group-hover:-rotate-6`}>{g.icon}</span>
              <span className={`font-display font-black ${g.active ? `${accent.title} neon-text` : 'text-2xl text-white/85'}`}>{g.title}</span>
              <span className={`${g.active ? 'text-lg text-white/85' : 'text-sm text-white/55'}`}>{g.tagline}</span>
              <span className="mt-auto text-sm text-white/45">{g.meta}</span>
              {g.active && (
                <span className={`btn mt-2 rounded-2xl bg-gradient-to-l px-6 py-3 text-xl text-ink ${accent.button}`}>
                  {busy === g.key ? 'פותחים חדר...' : '📺 פתח חדר חדש (Host)'}
                </span>
              )}
            </button>
            );
          })}
        </div>
      </section>
      <p className="mt-auto text-center text-xs text-white/35">שתו באחריות 🙏 · מצב שתייה אפשר לכבות בלובי · גרסה {__APP_VERSION__}</p>
    </main>
  );
}
