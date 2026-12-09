import test from 'node:test';
import assert from 'node:assert/strict';
import { circularPairs, bestPairing, pairKey, battleOrder, scoreBattle, scoreFinal } from './hanfatzaScoring.js';
import { HANFATZA_PROMPTS, HANFATZA_FINALS, FALLBACK_ANSWERS, HZ_BLANK } from './hanfatzaPrompts.js';

const ids = (n) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

for (const n of [3, 4, 5, 6, 7, 10]) {
  test(`circular pairing, ${n} players (${n % 2 ? 'odd' : 'even'}): everyone in exactly 2 matchups with 2 different rivals`, () => {
    const players = ids(n);
    const pairs = circularPairs(shuffle(players));
    assert.equal(pairs.length, n, 'one matchup (one prompt) per player');
    const count = Object.fromEntries(players.map((p) => [p, 0]));
    for (const [a, b] of pairs) {
      assert.notEqual(a, b, 'nobody battles themselves');
      count[a] += 1;
      count[b] += 1;
    }
    for (const p of players) assert.equal(count[p], 2, `${p} answers exactly 2 prompts`);
    // Each player's two matchups are different prompts against different rivals (for n > 2).
    for (const p of players) {
      const rivals = pairs.filter(([a, b]) => a === p || b === p).map(([a, b]) => (a === p ? b : a));
      assert.equal(new Set(rivals).size, 2, `${p} meets two different rivals`);
    }
    assert.equal(new Set(pairs.map(pairKey)).size, n, 'no duplicate matchups');
  });
}

test('circular pairing refuses fewer than 3 players', () => {
  assert.throws(() => circularPairs(ids(2)));
});

test('round 2 pairing avoids repeating round 1 pairs when possible', () => {
  // With 3 players every pair repeats, and with 4 at least 2 must (K4 has only 6 pairs).
  for (const [n, allowed] of [[3, 3], [4, 2], [5, 0], [6, 0], [10, 0]]) {
    const r1 = bestPairing(ids(n), shuffle);
    const used = new Set(r1.map(pairKey));
    const r2 = bestPairing(ids(n), shuffle, used, 400);
    const repeats = r2.filter((p) => used.has(pairKey(p))).length;
    assert.ok(repeats <= allowed, `${n} players: ${repeats} repeated pairs in round 2`);
  }
});

test('battle order lists every matchup once', () => {
  for (const n of [3, 4, 5, 10]) {
    const order = battleOrder(n);
    assert.equal(order.length, n);
    assert.deepEqual([...order].sort((a, b) => a - b), [...Array(n).keys()]);
  }
});

test('battle: points are Math.round(1000 × share)', () => {
  const s = scoreBattle(2, 1);
  assert.equal(s.pointsA, 667);
  assert.equal(s.pointsB, 333);
  assert.equal(s.pctA, 67);
  assert.equal(s.pctB, 33);
  assert.equal(s.outcome, 'a');
  assert.equal(s.knockout, null);
});

test('battle: 100% of the votes = knockout, +300 "הנפצת על"', () => {
  const s = scoreBattle(0, 4);
  assert.equal(s.pointsB, 1300);
  assert.equal(s.bonusB, 300);
  assert.equal(s.pointsA, 0);
  assert.equal(s.knockout, 'b');
  assert.equal(s.outcome, 'knockout');
});

test('battle: a single vote is still a knockout (100%)', () => {
  const s = scoreBattle(1, 0);
  assert.equal(s.knockout, 'a');
  assert.equal(s.pointsA, 1300);
});

test('battle: 50/50 tie', () => {
  const s = scoreBattle(3, 3);
  assert.equal(s.tie, true);
  assert.equal(s.outcome, 'tie');
  assert.equal(s.pointsA, 500);
  assert.equal(s.pointsB, 500);
});

test('battle: nobody voted → 0 points each, no knockout, no tie', () => {
  const s = scoreBattle(0, 0);
  assert.equal(s.pointsA, 0);
  assert.equal(s.pointsB, 0);
  assert.equal(s.knockout, null);
  assert.equal(s.tie, false);
  assert.equal(s.outcome, 'novotes');
});

test('final: 1st = 2 vote-points, 2nd = 1, 1500 pool split by share', () => {
  const authors = ['a', 'b', 'c', 'd'];
  const s = scoreFinal(authors, {
    a: { first: 'b', second: 'c' },
    b: { first: 'c', second: 'a' },
    c: { first: 'b', second: 'a' },
    d: { first: 'b', second: 'c' },
  });
  assert.deepEqual(s.votePoints, { a: 2, b: 6, c: 4, d: 0 });
  assert.equal(s.total, 12);
  assert.deepEqual(s.points, { a: 250, b: 750, c: 500, d: 0 });
  assert.deepEqual(s.lastIds, ['d']);
  assert.deepEqual(s.ranking, ['b', 'c', 'a', 'd']);
  assert.deepEqual(s.firsts.b, ['a', 'c', 'd']);
});

test('final: self-votes and a repeated second choice are ignored', () => {
  const s = scoreFinal(['a', 'b', 'c'], {
    a: { first: 'a', second: 'b' },
    b: { first: 'c', second: 'c' },
  });
  assert.deepEqual(s.votePoints, { a: 0, b: 1, c: 2 });
});

test('final: nobody voted → 0 points and nobody is "last"', () => {
  const s = scoreFinal(['a', 'b', 'c'], {});
  assert.equal(s.total, 0);
  assert.deepEqual(s.points, { a: 0, b: 0, c: 0 });
  assert.deepEqual(s.lastIds, []);
});

test('final: everyone tied → nobody is "last"; shared last place lists all', () => {
  const tied = scoreFinal(['a', 'b', 'c'], {
    a: { first: 'b', second: 'c' },
    b: { first: 'c', second: 'a' },
    c: { first: 'a', second: 'b' },
  });
  assert.deepEqual(tied.lastIds, []);
  const shared = scoreFinal(['a', 'b', 'c', 'd'], {
    a: { first: 'b', second: 'c' },
    b: { first: 'c', second: 'a' },
    c: { first: 'b', second: 'a' },
    d: { first: 'b', second: 'c' },
  });
  // a: 2, b: 6, c: 4, d: 0 → only d is last.
  assert.deepEqual(shared.lastIds, ['d']);
  // Give d one 2nd place so a and d tie at the bottom.
  const two = scoreFinal(['a', 'b', 'c', 'd'], {
    a: { first: 'b', second: 'c' },
    b: { first: 'c', second: 'd' },
    c: { first: 'b', second: 'a' },
    d: { first: 'b', second: 'c' },
  });
  assert.deepEqual(two.lastIds.sort(), ['a', 'd']);
});

test('content: 50+ unique prompts, each with a blank; finals and fallbacks exist', () => {
  assert.ok(HANFATZA_PROMPTS.length >= 50, `only ${HANFATZA_PROMPTS.length} prompts`);
  assert.equal(new Set(HANFATZA_PROMPTS.map((p) => p.text)).size, HANFATZA_PROMPTS.length);
  assert.equal(new Set(HANFATZA_PROMPTS.map((p) => p.id)).size, HANFATZA_PROMPTS.length);
  for (const p of [...HANFATZA_PROMPTS, ...HANFATZA_FINALS]) assert.ok(p.text.includes(HZ_BLANK), p.text);
  assert.ok(HANFATZA_FINALS.length >= 8);
  assert.ok(FALLBACK_ANSWERS.includes('תירוץ עלוב של מערכת ההפעלה'));
});
