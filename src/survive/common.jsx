// Shared bits for "איך יוצאים מזה?" (host + phones).

export const SV_GAME = { title: 'איך יוצאים מזה?', icon: '🆘' };

export function SvLogo({ className = '' }) {
  return (
    <div className={`font-display font-black leading-none tracking-tight ${className}`}>
      <span className="bg-gradient-to-l from-sun via-white to-flame bg-clip-text text-transparent drop-shadow-[0_0_28px_rgb(255_122_26/0.45)]">איך יוצאים מזה?</span>
    </div>
  );
}

export const playerById = (state, id) => state.players.find((p) => p.id === id);
export const tierByKey = (state, key) => state.tiers?.find((t) => t.key === key);

/** "סיטואציה 2 מתוך 5" + the cycle when there are two. */
export const cycleLabel = (state) => (state.totalCycles > 1 ? `סבב ${state.cycle} מתוך ${state.totalCycles} · ` : '');

export const HOW_TEXT = {
  unanimous: { icon: '🧵', title: 'תפור עליך!', sub: 'כולם הצביעו בדיוק לאותו אחד' },
  majority: { icon: '👉', title: 'החדר החליט', sub: 'הכי הרבה קולות' },
  runoff: { icon: '⚔️', title: 'הוכרע בסיבוב ההכרעה', sub: 'אחרי תיקו בסיבוב הראשון' },
  wheel: { icon: '🎡', title: 'הגלגל החליט', sub: 'תיקו מושלם, אז המזל הכריע' },
  bonus: { icon: '⭐', title: 'סיטואציית בונוס!', sub: 'נשאר/ה אחרון/ה, אז זה הולך ישר אליו/ה' },
  last: { icon: '🎯', title: 'הסיטואציה האחרונה', sub: 'נשאר/ה אחרון/ה, אז זה הולך ישר אליו/ה' },
};

export const WHEEL_REASON = {
  tie: 'תיקו מושלם! הגלגל מחליט',
  runoffTie: 'גם סיבוב ההכרעה נגמר בתיקו!',
  novotes: 'אף אחד לא הצביע? הגלגל יחליט',
};
