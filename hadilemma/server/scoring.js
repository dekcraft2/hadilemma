// Pure scoring logic for a single dilemma. No side effects, fully unit-tested.

export const AUTHOR_MAX = 1000;
export const VOTER_SPLIT_POINTS = 150;
export const VOTER_MAJORITY_POINTS = 250;
export const FINAL_MULTIPLIER = 1.5;
/** Applies a round multiplier to a base score: Math.round(base * multiplier). */
export const boost = (base, multiplier) => Math.round(base * multiplier);

/**
 * @param {{ agreeIds: string[], disagreeIds: string[], round: number, finalRound?: number }} input
 *   V = A + D = everyone who actually voted on this dilemma (normally totalPlayers - 1).
 */
export function scoreDilemma({ agreeIds, disagreeIds, round, finalRound = 3 }) {
  const A = agreeIds.length;
  const D = disagreeIds.length;
  const V = A + D;
  const multiplier = round === finalRound ? FINAL_MULTIPLIER : 1;

  if (V === 0) {
    return {
      A, D, V, multiplier,
      isMaxSplit: false,
      unanimous: false,
      splitAccuracy: 0,
      authorScore: 0,
      voterPoints: {},
      majorityIds: [],
      minorityIds: [],
      outcome: 'novotes',
    };
  }

  // Maximum possible split
  const isMaxSplit = V % 2 === 0 ? A === V / 2 : Math.abs(A - D) === 1;

  // Author points
  const minDiff = V % 2 === 0 ? 0 : 1;
  const maxDiff = V;
  const actualDiff = Math.abs(A - D);
  // With a single voter minDiff === maxDiff; that vote is by definition the best possible split.
  const splitAccuracy = maxDiff === minDiff ? 1 : 1 - (actualDiff - minDiff) / (maxDiff - minDiff);
  const authorScore = boost(Math.round(AUTHOR_MAX * splitAccuracy), multiplier);

  const unanimous = A === 0 || D === 0;

  // Voter points
  const voterPoints = {};
  let majorityIds = [];
  let minorityIds = [];
  if (isMaxSplit) {
    for (const id of [...agreeIds, ...disagreeIds]) voterPoints[id] = boost(VOTER_SPLIT_POINTS, multiplier);
  } else {
    // Not a max split => there is always a strict majority.
    majorityIds = A > D ? agreeIds : disagreeIds;
    minorityIds = A > D ? disagreeIds : agreeIds;
    for (const id of majorityIds) voterPoints[id] = boost(VOTER_MAJORITY_POINTS, multiplier);
    for (const id of minorityIds) voterPoints[id] = 0;
  }

  const outcome = isMaxSplit ? 'perfect' : unanimous ? 'fail' : 'minority';

  return {
    A, D, V, multiplier,
    isMaxSplit, unanimous, splitAccuracy, authorScore,
    voterPoints, majorityIds: [...majorityIds], minorityIds: [...minorityIds],
    outcome,
  };
}

/** Joins Hebrew names naturally: "דנה", "דנה ויואב", "דנה, יואב ומיכל". */
export function joinNames(names) {
  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} ו${names[names.length - 1]}`;
}

export const GUESS_POINTS = 200;
export const POKER_FACE_BONUS = 250;

/**
 * Author-guessing points (secret-author mode).
 * @param {{ authorId: string, guesses: Record<string,string>, multiplier?: number }} input
 *   guesses: voterId -> guessed playerId
 */
export function scoreGuesses({ authorId, guesses, multiplier = 1 }) {
  const voters = Object.keys(guesses);
  const correctIds = voters.filter((id) => guesses[id] === authorId);
  const guessPoints = {};
  for (const id of correctIds) guessPoints[id] = boost(GUESS_POINTS, multiplier);
  const pokerFace = voters.length > 0 && correctIds.length === 0;
  return { correctIds, guessPoints, pokerFace, pokerFaceBonus: pokerFace ? boost(POKER_FACE_BONUS, multiplier) : 0 };
}
