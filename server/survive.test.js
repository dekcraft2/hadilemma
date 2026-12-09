import test from 'node:test';
import assert from 'node:assert/strict';
import { tallyMatch, scoreEscape, autoCycles, tierForScore, TIERS } from './surviveScoring.js';
import { SITUATIONS, BONUS_SITUATIONS } from './survivePrompts.js';

const C = ['a', 'b', 'c', 'd', 'e'];

test('unanimous vote (2+ voters, all the same) earns the "תפור עליך" bonus', () => {
  const t = tallyMatch({ v1: 'a', v2: 'a', v3: 'a', v4: 'a' }, C);
  assert.equal(t.outcome, 'unanimous');
  assert.deepEqual(t.topIds, ['a']);
});

test('a single vote is never "unanimous"', () => {
  assert.equal(tallyMatch({ v1: 'b' }, C).outcome, 'single');
});

test('clear leader without unanimity: assigned, no bonus', () => {
  const t = tallyMatch({ v1: 'a', v2: 'a', v3: 'b' }, C);
  assert.equal(t.outcome, 'single');
  assert.deepEqual(t.topIds, ['a']);
});

test('case A: tie at the top plus votes for others → runoff between the tied only', () => {
  const t = tallyMatch({ v1: 'a', v2: 'a', v3: 'b', v4: 'b', v5: 'c' }, C);
  assert.equal(t.outcome, 'runoff');
  assert.deepEqual(t.topIds.sort(), ['a', 'b']);
});

test('case B: an exact split among the tied players → wheel', () => {
  assert.equal(tallyMatch({ v1: 'a', v2: 'a', v3: 'b', v4: 'b' }, C).outcome, 'wheel');
  const three = tallyMatch({ v1: 'a', v2: 'b', v3: 'c' }, C);
  assert.equal(three.outcome, 'wheel');
  assert.deepEqual(three.topIds.sort(), ['a', 'b', 'c']);
});

test('runoff that ties again → wheel (votes are only for the tied players)', () => {
  const t = tallyMatch({ v1: 'a', v2: 'b', v3: 'a', v4: 'b' }, ['a', 'b']);
  assert.equal(t.outcome, 'wheel');
});

test('three-way runoff where two tie at the top again → runoff outcome, engine spins the top two', () => {
  const t = tallyMatch({ v1: 'a', v2: 'a', v3: 'b', v4: 'b', v5: 'c' }, ['a', 'b', 'c']);
  assert.deepEqual(t.topIds.sort(), ['a', 'b']);
});

test('nobody voted → wheel over everyone still in the pool', () => {
  const t = tallyMatch({}, C);
  assert.equal(t.outcome, 'wheel');
  assert.equal(t.noVotes, true);
  assert.deepEqual(t.topIds, C);
});

test('votes for players outside the candidates are ignored', () => {
  const t = tallyMatch({ v1: 'zzz', v2: 'a', v3: 'a' }, C);
  assert.equal(t.total, 2);
  assert.equal(t.outcome, 'unanimous');
});

test('escape score is the rounded average of the tier points', () => {
  const s = scoreEscape({ v1: 'elegant', v2: 'out', v3: 'dead' }); // (1000+750+0)/3 = 583.33
  assert.equal(s.score, 583);
  assert.equal(s.voterCount, 3);
  assert.equal(s.tier, 'barely');
  assert.equal(s.dead, false);
  assert.deepEqual(s.byTier.elegant, ['v1']);
  const half = scoreEscape({ v1: 'out', v2: 'barely' }); // 625 exactly
  assert.equal(half.score, 625);
  assert.equal(half.tier, 'out');
  assert.equal(scoreEscape({ v1: 'elegant', v2: 'out' }).score, 875);
  assert.equal(scoreEscape({ v1: 'barely', v2: 'humiliated', v3: 'humiliated' }).score, 333); // 333.33
});

test('dead tier: average under 150 or a strict majority of "מת"', () => {
  const low = scoreEscape({ v1: 'humiliated', v2: 'dead', v3: 'dead', v4: 'humiliated' }); // 125
  assert.equal(low.score, 125);
  assert.equal(low.dead, true);
  assert.equal(low.tier, 'dead');
  const majority = scoreEscape({ v1: 'elegant', v2: 'dead', v3: 'dead' }); // 333, but 2/3 said dead
  assert.equal(majority.dead, true);
  assert.equal(majority.tier, 'dead');
  const half = scoreEscape({ v1: 'elegant', v2: 'dead' }); // 500, 1/2 is not a majority
  assert.equal(half.dead, false);
  assert.equal(scoreEscape({ v1: 'humiliated' }).dead, false); // exactly 250
});

test('no ratings → 0 points, no chaser', () => {
  const s = scoreEscape({});
  assert.equal(s.score, 0);
  assert.equal(s.dead, false);
  assert.equal(s.noVotes, true);
});

test('tiers and helpers', () => {
  assert.deepEqual(TIERS.map((t) => t.points), [1000, 750, 500, 250, 0]);
  assert.deepEqual(TIERS.map((t) => t.label), ['יצא מזה באלגנטיות', 'יצא מזה', 'שרד בקושי', 'הושפל', 'מת']);
  assert.equal(autoCycles(3), 2);
  assert.equal(autoCycles(4), 2);
  assert.equal(autoCycles(5), 1);
  assert.equal(autoCycles(10), 1);
  assert.equal(tierForScore(149), 'dead');
  assert.equal(tierForScore(150), 'humiliated');
});

test('situation database: 40+ unique situations and bonus situations', () => {
  assert.ok(SITUATIONS.length >= 40);
  assert.ok(BONUS_SITUATIONS.length >= 5);
  const all = [...SITUATIONS, ...BONUS_SITUATIONS];
  assert.equal(new Set(all.map((s) => s.id)).size, all.length);
  assert.equal(new Set(all.map((s) => s.text)).size, all.length);
});
