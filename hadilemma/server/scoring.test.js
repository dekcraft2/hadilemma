import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreDilemma, joinNames } from './scoring.js';
import { PROMPTS, FINAL_PROMPTS, BLANK, TEN_BUT_PROMPTS, TEN_BUT_FINAL_PROMPTS } from './prompts.js';

const ids = (prefix, n) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
const run = (A, D, round = 1) => scoreDilemma({ agreeIds: ids('a', A), disagreeIds: ids('d', D), round });

test('even V: only an exact 50/50 is a max split', () => {
  const r = run(3, 3);
  assert.equal(r.isMaxSplit, true);
  assert.equal(r.authorScore, 1000);
  assert.equal(run(4, 2).isMaxSplit, false);
  assert.equal(run(2, 4).isMaxSplit, false);
});

test('odd V: a one-vote difference is a max split', () => {
  for (const [A, D] of [[4, 3], [3, 4], [3, 2], [2, 3], [1, 2], [2, 1]]) {
    const r = run(A, D);
    assert.equal(r.isMaxSplit, true, `${A}/${D}`);
    assert.equal(r.authorScore, 1000, `${A}/${D}`);
  }
  assert.equal(run(5, 2).isMaxSplit, false);
});

test('unanimous vote gives the author 0', () => {
  for (const V of [2, 3, 4, 5, 6, 7, 8, 9]) {
    assert.equal(run(V, 0).authorScore, 0, `V=${V} all agree`);
    assert.equal(run(0, V).authorScore, 0, `V=${V} all disagree`);
    assert.equal(run(V, 0).outcome, 'fail');
  }
});

test('in-between splits follow the linear formula', () => {
  // V=6, 4/2 → diff 2, min 0, max 6 → 1 - 2/6 = 0.667 → 667
  assert.equal(run(4, 2).authorScore, 667);
  // V=7, 5/2 → diff 3, min 1, max 7 → 1 - 2/6 → 667
  assert.equal(run(5, 2).authorScore, 667);
  // V=9, 7/2 → diff 5 → 1 - 4/8 = 0.5 → 500
  assert.equal(run(7, 2).authorScore, 500);
  // V=4, 3/1 → diff 2 → 1 - 2/4 → 500
  assert.equal(run(3, 1).authorScore, 500);
});

test('voter points: 150 for all on a max split, else 250 for the majority only', () => {
  const split = run(2, 2);
  assert.deepEqual(Object.values(split.voterPoints), [150, 150, 150, 150]);
  const maj = run(3, 1);
  assert.equal(maj.voterPoints.a0, 250);
  assert.equal(maj.voterPoints.d0, 0);
  assert.deepEqual(maj.minorityIds, ['d0']);
  assert.equal(maj.outcome, 'minority');
});

test('final round multiplies every score by 1.5', () => {
  const r = run(2, 1, 3);
  assert.equal(r.multiplier, 1.5);
  assert.equal(r.authorScore, 1500);
  assert.equal(r.voterPoints.a0, 225);
  const m = run(3, 1, 3);
  assert.equal(m.authorScore, 750);
  assert.equal(m.voterPoints.a0, 375);
  // V=6, 4/2 → base 667 → round(667 * 1.5) = 1001 (rounded once, from the base score)
  assert.equal(run(4, 2, 3).authorScore, 1001);
});

test('edge cases: one voter and no voters', () => {
  const one = run(1, 0);
  assert.equal(one.isMaxSplit, true);
  assert.equal(one.authorScore, 1000);
  assert.equal(one.outcome, 'perfect');
  const none = run(0, 0);
  assert.equal(none.outcome, 'novotes');
  assert.equal(none.authorScore, 0);
});

test('Hebrew name joining', () => {
  assert.equal(joinNames(['דנה']), 'דנה');
  assert.equal(joinNames(['דנה', 'יואב']), 'דנה ויואב');
  assert.equal(joinNames(['דנה', 'יואב', 'מיכל']), 'דנה, יואב ומיכל');
});

test('prompt bank: 45 unique prompts, each with exactly one blank', () => {
  assert.equal(PROMPTS.length, 45);
  const all = [...PROMPTS, ...FINAL_PROMPTS];
  assert.equal(new Set(all.map((p) => p.id)).size, all.length);
  for (const p of all) assert.equal(p.text.split(BLANK).length, 2, p.id);
});

import { scoreGuesses } from './scoring.js';

test('guessing: +200 per correct guess, poker-face bonus only when nobody is right', () => {
  const r = scoreGuesses({ authorId: 'x', guesses: { a: 'x', b: 'y', c: 'x' } });
  assert.deepEqual(r.correctIds, ['a', 'c']);
  assert.deepEqual(r.guessPoints, { a: 200, c: 200 });
  assert.equal(r.pokerFace, false);
  assert.equal(r.pokerFaceBonus, 0);
  const p = scoreGuesses({ authorId: 'x', guesses: { a: 'y', b: 'z' } });
  assert.equal(p.pokerFace, true);
  assert.equal(p.pokerFaceBonus, 250);
  assert.equal(scoreGuesses({ authorId: 'x', guesses: {} }).pokerFace, false, 'no voters → no bonus');
  assert.equal(scoreGuesses({ authorId: 'x', guesses: { a: 'x' }, multiplier: 1.5 }).guessPoints.a, 300);
  assert.equal(scoreGuesses({ authorId: 'x', guesses: { a: 'y' }, multiplier: 1.5 }).pokerFaceBonus, 375);
});

test('"סבבה והכל, אבל..." bank: 30+ prompts ending with the blank', () => {
  assert.ok(TEN_BUT_PROMPTS.length >= 30);
  const all = [...TEN_BUT_PROMPTS, ...TEN_BUT_FINAL_PROMPTS, ...PROMPTS, ...FINAL_PROMPTS];
  assert.equal(new Set(all.map((p) => p.id)).size, all.length);
  for (const p of [...TEN_BUT_PROMPTS, ...TEN_BUT_FINAL_PROMPTS]) {
    assert.ok(p.text.endsWith('סבבה והכל, אבל ______'), p.id);
    assert.equal(p.text.split(BLANK).length, 2, p.id);
  }
});
