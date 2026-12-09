// "איך יוצאים מזה?" — pure scoring / tie-break rules, kept free of sockets so they are easy to test.

export const TAILORED_BONUS = 400; // "תפור עליך": everyone voted for the same player
export const DEAD_BELOW = 150; // an average under this is the "מת" tier

export const TIERS = [
  { key: 'elegant', label: 'יצא מזה באלגנטיות', points: 1000, icon: '🎩', color: '#b6ff3b' },
  { key: 'out', label: 'יצא מזה', points: 750, icon: '🏃', color: '#22e4ff' },
  { key: 'barely', label: 'שרד בקושי', points: 500, icon: '🩹', color: '#ffd23f' },
  { key: 'humiliated', label: 'הושפל', points: 250, icon: '🙈', color: '#ff7a1a' },
  { key: 'dead', label: 'מת', points: 0, icon: '💀', color: '#ff2bd6' },
];
export const TIER_POINTS = Object.fromEntries(TIERS.map((t) => [t.key, t.points]));

/** Default number of cycles: a short game for big groups, two rounds for small ones. */
export const autoCycles = (playerCount) => (playerCount >= 5 ? 1 : 2);

/**
 * Tallies a "who is most likely to end up in this situation?" vote.
 * votes: { voterId: targetId }, candidates: ids that may be voted for.
 * outcome:
 *   'unanimous' – at least 2 votes and every single one went to the same player (+400 in the main vote)
 *   'single'    – one clear leader
 *   'runoff'    – a tie at the top, plus votes for others outside the tie (case A)
 *   'wheel'     – all votes split evenly among the tied players, or nobody voted (case B)
 */
export function tallyMatch(votes, candidates) {
  const counts = Object.fromEntries(candidates.map((id) => [id, 0]));
  const votesFor = Object.fromEntries(candidates.map((id) => [id, []]));
  let total = 0;
  for (const [voterId, target] of Object.entries(votes)) {
    if (!(target in counts)) continue;
    counts[target] += 1;
    votesFor[target].push(voterId);
    total += 1;
  }
  if (total === 0) {
    return { counts, votesFor, total, topIds: [...candidates], outcome: 'wheel', noVotes: true };
  }
  const max = Math.max(...Object.values(counts));
  const topIds = candidates.filter((id) => counts[id] === max);
  let outcome;
  if (topIds.length === 1) outcome = total >= 2 && max === total ? 'unanimous' : 'single';
  else outcome = max * topIds.length === total ? 'wheel' : 'runoff';
  return { counts, votesFor, total, topIds, outcome, noVotes: false };
}

/** Which tier an average lands in (used for the headline on the reveal). */
export function tierForScore(score) {
  if (score >= 875) return 'elegant';
  if (score >= 625) return 'out';
  if (score >= 375) return 'barely';
  if (score >= DEAD_BELOW) return 'humiliated';
  return 'dead';
}

/**
 * Scores one escape plan from the room's ratings.
 * ratings: { voterId: tierKey }. Score = Math.round(sum / voterCount).
 * Dead = average under 150, or a strict majority of voters picked "מת".
 */
export function scoreEscape(ratings) {
  const byTier = Object.fromEntries(TIERS.map((t) => [t.key, []]));
  let sum = 0;
  let voterCount = 0;
  for (const [voterId, tier] of Object.entries(ratings)) {
    if (!(tier in TIER_POINTS)) continue;
    byTier[tier].push(voterId);
    sum += TIER_POINTS[tier];
    voterCount += 1;
  }
  if (voterCount === 0) {
    return { byTier, sum: 0, voterCount: 0, score: 0, tier: null, dead: false, deadVotes: 0, noVotes: true };
  }
  const score = Math.round(sum / voterCount);
  const deadVotes = byTier.dead.length;
  const dead = score < DEAD_BELOW || deadVotes * 2 > voterCount;
  return { byTier, sum, voterCount, score, tier: dead ? 'dead' : tierForScore(score), dead, deadVotes, noVotes: false };
}
