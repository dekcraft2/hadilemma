// "הנפצה" — pure pairing and scoring rules, free of sockets so they are easy to test.

export const BATTLE_POOL = 1000; // split between the two answers by vote share
export const KNOCKOUT_BONUS = 300; // "הנפצת על": 100% of the votes
export const FINAL_POOL = 1500; // round 3, x1.5
export const FIRST_POINTS = 2; // ranked final vote
export const SECOND_POINTS = 1;

/**
 * Circular pairing: order[i] meets order[i+1] (wrapping around).
 * Every player is in exactly 2 matchups, each matchup has 2 different players,
 * for any count from 3 up, odd or even.
 */
export function circularPairs(order) {
  const n = order.length;
  if (n < 3) throw new Error('צריך לפחות 3 שחקנים');
  return order.map((id, i) => [id, order[(i + 1) % n]]);
}

const pairKey = ([a, b]) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * Picks a circular pairing that repeats as few of the earlier pairs as possible.
 * shuffle: (arr) => shuffled copy. avoid: Set of pair keys already used.
 */
export function bestPairing(ids, shuffle, avoid = new Set(), tries = 300) {
  let best = null;
  let bestRepeats = Infinity;
  for (let t = 0; t < tries; t++) {
    const pairs = circularPairs(shuffle(ids));
    const repeats = pairs.filter((p) => avoid.has(pairKey(p))).length;
    if (repeats < bestRepeats) { best = pairs; bestRepeats = repeats; }
    if (repeats === 0) break;
  }
  return best;
}
export { pairKey };

/** Show matchups so the same player is not on stage twice in a row when possible: 0, 2, 4, …, 1, 3, 5, … */
export function battleOrder(count) {
  const idx = [...Array(count).keys()];
  return [...idx.filter((i) => i % 2 === 0), ...idx.filter((i) => i % 2 === 1)];
}

/**
 * One head-to-head battle. a / b = number of votes for each answer.
 * Points = Math.round(1000 * share); 100% of the votes adds +300 ("הנפצת על").
 */
export function scoreBattle(a, b) {
  const total = a + b;
  if (total === 0) {
    return { total, pctA: 0, pctB: 0, pointsA: 0, pointsB: 0, bonusA: 0, bonusB: 0, outcome: 'novotes', knockout: null, tie: false };
  }
  const baseA = Math.round((BATTLE_POOL * a) / total);
  const baseB = Math.round((BATTLE_POOL * b) / total);
  const knockout = a === total ? 'a' : b === total ? 'b' : null;
  const bonusA = knockout === 'a' ? KNOCKOUT_BONUS : 0;
  const bonusB = knockout === 'b' ? KNOCKOUT_BONUS : 0;
  const tie = a === b;
  const pctA = Math.round((100 * a) / total);
  return {
    total,
    pctA,
    pctB: 100 - pctA,
    pointsA: baseA + bonusA,
    pointsB: baseB + bonusB,
    bonusA,
    bonusB,
    outcome: knockout ? 'knockout' : tie ? 'tie' : a > b ? 'a' : 'b',
    knockout,
    tie,
  };
}

/**
 * Final round ranked vote. authors: ids with an answer. ballots: { voterId: { first, second } }.
 * 1st choice = 2 vote-points, 2nd = 1. Self-votes and unknown ids are ignored.
 * Points = Math.round(1500 * share of all vote-points). lastIds = lowest vote-points (only if anyone voted).
 */
export function scoreFinal(authors, ballots) {
  const votePoints = Object.fromEntries(authors.map((id) => [id, 0]));
  const firsts = Object.fromEntries(authors.map((id) => [id, []]));
  const seconds = Object.fromEntries(authors.map((id) => [id, []]));
  for (const [voter, { first, second } = {}] of Object.entries(ballots)) {
    if (first in votePoints && first !== voter) { votePoints[first] += FIRST_POINTS; firsts[first].push(voter); }
    if (second in votePoints && second !== voter && second !== first) { votePoints[second] += SECOND_POINTS; seconds[second].push(voter); }
  }
  const total = Object.values(votePoints).reduce((a, b) => a + b, 0);
  const points = Object.fromEntries(authors.map((id) => [id, total ? Math.round((FINAL_POOL * votePoints[id]) / total) : 0]));
  let lastIds = [];
  if (total > 0) {
    const min = Math.min(...authors.map((id) => votePoints[id]));
    lastIds = authors.filter((id) => votePoints[id] === min);
    if (lastIds.length === authors.length) lastIds = []; // everyone tied: nobody finished last
  }
  const ranking = [...authors].sort((x, y) => votePoints[y] - votePoints[x]);
  return { votePoints, firsts, seconds, total, points, lastIds, ranking };
}
