// End-to-end bot test for "הנפצה": boots the server, opens a host + bot players over socket.io and plays
// all 3 rounds: circular pairing (2 prompts each, 2 authors per prompt), fallbacks for missing answers,
// head-to-head votes that hit a knockout (+300), a 50/50 tie, a no-vote battle and the 3-player author rule,
// then the ranked final (2/1 vote-points, 1500 pool), drinking messages, awards and "play again".
// Usage: npm run simulate:hanfatza   (optional: PLAYERS=3..10 DRINKING=off)
import { spawn } from 'node:child_process';
import { io } from 'socket.io-client';
import assert from 'node:assert/strict';
import { FALLBACK_ANSWERS } from '../server/hanfatzaPrompts.js';

const PORT = 3997;
const URL = `http://localhost:${PORT}`;
const N = Number(process.env.PLAYERS || 5);
const DRINKING = process.env.DRINKING !== 'off';
process.on('uncaughtException', (e) => { console.error(e); server?.kill(); process.exit(1); });
process.on('unhandledRejection', (e) => { console.error(e); server?.kill(); process.exit(1); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

var server = spawn(process.execPath, ['server/index.js'], {
  env: { ...process.env, PORT: String(PORT), TIME_SCALE: '0.05' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((resolve) => server.stdout.on('data', (d) => d.toString().includes('localhost') && resolve()));

const connect = () => new Promise((resolve) => { const s = io(URL, { transports: ['websocket'] }); s.on('connect', () => resolve(s)); });
const ack = (s, ev, payload = {}) => new Promise((r) => s.emit(ev, payload, r));
const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

// Scripted battle plans by (round, position in the round's battle order).
const planFor = (round, index) => {
  if (N === 3) return ['twoOne', 'knockout', 'tie'][index] || 'twoOne';
  if (index === 0) return 'knockout';
  if (index === 1) return 'tie';
  if (index === 2 && round === 1) return 'none';
  return 'majority';
};

// ── host ──
let hostState = null;
const host = await connect();
const created = await ack(host, 'host:create', { game: 'hanfatza' });
assert.ok(created.ok);
const code = created.code;
const log = [];
const battles = []; // { round, index, plan, result }
const finals = [];
const expectedScore = {};
const add = (id, pts) => { expectedScore[id] = (expectedScore[id] || 0) + pts; };
const nameOf = (id) => hostState.players.find((p) => p.id === id)?.name;
let botIds = [];
host.on('state', (st) => {
  hostState = st;
  assert.equal(st.game, 'hanfatza');
  const tag = `${st.phase}|r${st.round}|b${st.battle?.index ?? ''}`;
  if (log.at(-1) === tag) return;
  log.push(tag);
  if (st.phase === 'hzBattle') {
    // the host screen must not reveal who wrote what
    const raw = JSON.stringify(st.battle);
    for (const id of botIds) assert.ok(!raw.includes(id), 'battle is anonymous');
    assert.equal(st.battle.total, N, 'one battle per player per round');
  }
  if (st.phase === 'hzFinalVote') {
    const raw = JSON.stringify(st.finalVote);
    for (const id of botIds) assert.ok(!raw.includes(id), 'final vote is anonymous');
    assert.equal(st.finalVote.entries.length, N);
  }
  if (st.phase === 'hzBattleResult') {
    const r = st.result;
    battles.push({ round: st.round, index: st.battle.index, plan: planFor(st.round, st.battle.index), result: r });
    add(r.a.playerId, r.a.points);
    add(r.b.playerId, r.b.points);
  }
  if (st.phase === 'hzFinalResult') {
    finals.push(st.finalResult);
    for (const e of st.finalResult.ranking) add(e.playerId, e.points);
  }
});

// ── bots ──
const bots = [];
for (let i = 0; i < N; i++) {
  const s = await connect();
  const bot = { s, i, state: null, name: `בוט${i + 1}` };
  s.on('state', (st) => { bot.state = st; });
  const res = await ack(s, 'player:join', { code, name: bot.name, avatar: '🦊' });
  assert.ok(res.ok, res.error);
  bot.id = res.playerId;
  bots.push(bot);
  if (i === 1) assert.equal((await ack(host, 'host:start')).ok, false, 'start with 2 players must fail');
}
botIds = bots.map((b) => b.id);
await sleep(80);
assert.equal(hostState.phase, 'lobby');
assert.equal(hostState.players.length, N);
await ack(host, 'host:setDrinking', { on: DRINKING });

const tasksByRound = { 1: new Map(), 2: new Map() }; // matchup key -> { prompt, authors: [] }
let sharedFinal = new Set();
const ownEntries = {}; // entry key -> playerId
const ballots = {}; // voterId -> { first, second } (entry keys)
const acted = new Set();
let chaserPhones = 0;
let errors = 0;
const answerLen = (bot) => 12 + (N - bot.i) * 6; // bot 0 writes the longest answers → "הסופר של החבורה"

for (const bot of bots) {
  bot.s.on('state', async (st) => {
    const key = `${st.phase}:${st.round}:${st.battle?.index ?? ''}`;
    if (acted.has(`${bot.id}:${key}`)) return;
    acted.add(`${bot.id}:${key}`);
    await sleep(5 + Math.random() * 30);
    if (st.phase === 'hzWriting') {
      const tasks = st.me.tasks;
      if (st.round < 3) {
        assert.equal(tasks.length, 2, 'two prompts each in rounds 1–2');
        assert.notEqual(tasks[0].prompt, tasks[1].prompt, 'two different prompts');
        for (const t of tasks) {
          const m = tasksByRound[st.round];
          if (!m.has(t.key)) m.set(t.key, { prompt: t.prompt, authors: [] });
          m.get(t.key).authors.push(bot.id);
        }
      } else {
        assert.equal(tasks.length, 1);
        assert.equal(tasks[0].key, 'final');
        assert.equal(tasks[0].prompt, st.writing.sharedPrompt, 'everyone gets the same headline');
        sharedFinal.add(tasks[0].prompt);
      }
      if (bot.i === 1 && st.round === 1) {
        // reconnect in the middle of writing
        bot.s.disconnect();
        await sleep(30);
        bot.s.connect();
        await new Promise((r) => bot.s.once('connect', r));
        assert.ok((await ack(bot.s, 'player:resume', { code, playerId: bot.id })).ok);
      }
      if (bot.i === 0 && st.round === 1) {
        assert.equal((await ack(bot.s, 'hz:submit', { key: tasks[0].key, text: '   ' })).ok, false, 'empty answer is refused');
        assert.equal((await ack(bot.s, 'hz:submit', { key: 'final', text: 'x' })).ok, false, 'not my prompt');
      }
      for (const [n, t] of tasks.entries()) {
        // the last bot misses its 2nd prompt in round 1 and the final → fallbacks
        if (bot.i === N - 1 && ((st.round === 1 && n === 1) || st.round === 3)) continue;
        const text = `${bot.name} ${'מנפח '.repeat(20)}`.slice(0, answerLen(bot)) + ` #${st.round}.${n}`;
        const r = await ack(bot.s, 'hz:submit', { key: t.key, text });
        assert.ok(r.ok, r.error);
        if (bot.i === 0 && n === 0) assert.equal((await ack(bot.s, 'hz:submit', { key: t.key, text })).ok, false, 'one answer per prompt');
      }
    } else if (st.phase === 'hzBattle') {
      const plan = planFor(st.round, st.battle.index);
      const { side, canVote } = st.me;
      if (N > 3) {
        if (side) {
          assert.equal(canVote, false);
          assert.equal((await ack(bot.s, 'hz:vote', { side: side === 'a' ? 'b' : 'a' })).ok, false, 'authors sit this one out');
          return;
        }
        const authors = [...tasksByRound[st.round].values()].find((x) => x.prompt === st.battle.prompt).authors;
        const voters = botIds.filter((id) => !authors.includes(id)).sort();
        const r = voters.indexOf(bot.id);
        const E = voters.length;
        let vote = null;
        if (plan === 'knockout') vote = 'a';
        else if (plan === 'tie') vote = r < E - (E % 2) ? (r % 2 ? 'b' : 'a') : null;
        else if (plan === 'majority') vote = r === 0 ? 'b' : 'a';
        if (vote) {
          const res = await ack(bot.s, 'hz:vote', { side: vote });
          if (!res.ok) { errors += 1; console.error(res.error); }
          if (r === 0) assert.equal((await ack(bot.s, 'hz:vote', { side: vote })).ok, false, 'one vote each');
        }
      } else {
        // 3 players: everyone votes; authors only for the opponent
        assert.equal(canVote, true);
        if (side) assert.equal((await ack(bot.s, 'hz:vote', { side })).ok, false, 'no voting for yourself');
        let vote;
        if (side === 'a') vote = plan === 'knockout' ? null : 'b';
        else if (side === 'b') vote = 'a';
        else vote = plan === 'tie' ? null : 'a';
        if (vote) {
          const res = await ack(bot.s, 'hz:vote', { side: vote });
          if (!res.ok) { errors += 1; console.error(res.error); }
        }
      }
    } else if (st.phase === 'hzFinalVote') {
      const own = st.me.ownEntry;
      ownEntries[own] = bot.id;
      const keys = st.finalVote.entries.map((e) => e.key).filter((k) => k !== own);
      if (bot.i === 0) {
        assert.equal((await ack(bot.s, 'hz:rank', { first: own, second: keys[0] })).ok, false, 'no voting for yourself');
        assert.equal((await ack(bot.s, 'hz:rank', { first: keys[0], second: keys[0] })).ok, false, '1st and 2nd must differ');
      }
      if (bot.i === N - 1 && N > 3) return; // one abstains
      const choice = { first: keys[0], second: keys[1] };
      const r = await ack(bot.s, 'hz:rank', choice);
      assert.ok(r.ok, r.error);
      ballots[bot.id] = choice;
      assert.equal((await ack(bot.s, 'hz:rank', choice)).ok, false, 'one ballot each');
    } else if (st.phase === 'hzBattleResult' || st.phase === 'hzFinalResult') {
      if (st.me.chaser) chaserPhones += 1;
    }
  });
}

// Host resumes mid-game once (new socket, same token).
let hostResumed = false;
const watchResume = setInterval(async () => {
  if (hostResumed || hostState?.phase !== 'hzBattle') return;
  hostResumed = true;
  assert.ok((await ack(host, 'host:resume', { code, hostToken: created.hostToken })).ok);
}, 20);

assert.ok((await ack(host, 'host:start')).ok);
await sleep(30);
assert.equal(hostState.phase, 'hzIntro');
assert.deepEqual(hostState.tutorial.map((t) => t.key), ['task', 'inflate', 'battle', ...(DRINKING ? ['chaser'] : [])], 'chaser slide only in drinking mode');
assert.ok(hostState.tutorial.every((t) => t.ms >= 7000 && t.ms <= 8000), 'slides are 7–8s');
const t0 = Date.now();
while (hostState.phase !== 'gameover') {
  if (Date.now() - t0 > 240000) throw new Error(`stuck in ${hostState.phase}\n${log.join('\n')}`);
  await sleep(50);
}
clearInterval(watchResume);
await sleep(100);

// ── checks ──
const st = hostState;
assert.equal(errors, 0, 'no rejected bot actions');
const phases = log.map((t) => t.split('|')[0]);
assert.deepEqual(phases.filter((p) => p === 'hzRoundIntro').length, 3, '3 rounds');
assert.equal(phases.filter((p) => p === 'hzScores').length, 2, 'scoreboard after rounds 1 and 2');

// pairing: every player has 2 different prompts, every prompt has 2 different authors
const usedPrompts = [];
for (const round of [1, 2]) {
  const m = tasksByRound[round];
  assert.equal(m.size, N, `round ${round}: ${N} prompts`);
  const count = Object.fromEntries(botIds.map((id) => [id, 0]));
  for (const { prompt, authors } of m.values()) {
    assert.equal(authors.length, 2, 'two authors per prompt');
    assert.notEqual(authors[0], authors[1]);
    for (const a of authors) count[a] += 1;
    usedPrompts.push(prompt);
  }
  for (const id of botIds) assert.equal(count[id], 2, `round ${round}: each player answers exactly 2`);
}
assert.equal(new Set(usedPrompts).size, usedPrompts.length, 'no prompt repeats within a game');
if (N >= 5) {
  const r1 = new Set([...tasksByRound[1].values()].map((x) => pairKey(...x.authors)));
  const repeats = [...tasksByRound[2].values()].filter((x) => r1.has(pairKey(...x.authors))).length;
  assert.equal(repeats, 0, 'round 2 brings new rivalries');
}
assert.equal(sharedFinal.size, 1, 'one shared headline in the final');

// battles
assert.equal(battles.length, 2 * N);
let expectedChasers = 0;
for (const { plan, result: r, round } of battles) {
  const total = r.a.votes + r.b.votes;
  assert.equal(r.total, total);
  for (const s of [r.a, r.b]) {
    const base = total ? Math.round((1000 * s.votes) / total) : 0;
    const bonus = total && s.votes === total ? 300 : 0;
    assert.equal(s.bonus, bonus);
    assert.equal(s.points, base + bonus, 'points = round(1000 × share) (+300 for 100%)');
  }
  if (plan === 'knockout') {
    assert.equal(r.knockout, 'a');
    assert.equal(r.a.points, 1300);
    assert.equal(r.drinkMessage, `הנפצה מביכה! ${nameOf(r.b.playerId)} קיבל 0 קולות ומרים צ'ייסר!`);
  }
  if (plan === 'tie') {
    assert.equal(r.tie, true);
    assert.ok(r.total > 0);
    assert.equal(r.drinkMessage, `תיקו מוחלט! ${nameOf(r.a.playerId)} ו-${nameOf(r.b.playerId)} מרימים צ'ייסר ביחד!`);
  }
  if (plan === 'none') {
    assert.equal(r.total, 0);
    assert.equal(r.a.points + r.b.points, 0);
    assert.equal(r.drinkMessage, null);
  }
  if (plan === 'twoOne') {
    assert.equal(r.a.votes, 2);
    assert.equal(r.b.votes, 1);
    assert.equal(r.a.points, 667);
    assert.equal(r.drinkMessage, null);
  }
  if (N === 3) assert.equal(total, plan === 'twoOne' ? 3 : 2, '3 players: authors vote too');
  expectedChasers += r.drinkerIds.length;
  const last = bots[N - 1].id;
  for (const s of [r.a, r.b]) {
    if (s.auto) {
      assert.equal(round, 1);
      assert.equal(s.playerId, last, 'only the bot who missed gets a fallback');
      assert.ok(FALLBACK_ANSWERS.includes(s.text));
    }
  }
}
assert.equal(battles.filter((b) => b.result.a.auto || b.result.b.auto).length, 1, 'one fallback in round 1');

// final
assert.equal(finals.length, 1);
const f = finals[0];
assert.equal(f.pool, 1500);
const vp = Object.fromEntries(botIds.map((id) => [id, 0]));
for (const [voter, { first, second }] of Object.entries(ballots)) {
  assert.notEqual(ownEntries[first], voter);
  vp[ownEntries[first]] += 2;
  vp[ownEntries[second]] += 1;
}
const totalVp = Object.values(vp).reduce((a, b) => a + b, 0);
assert.equal(f.total, totalVp);
for (const e of f.ranking) {
  assert.equal(e.votePoints, vp[e.playerId]);
  assert.equal(e.points, Math.round((1500 * vp[e.playerId]) / totalVp), 'final points = round(1500 × share)');
}
const minVp = Math.min(...Object.values(vp));
const lastIds = botIds.filter((id) => vp[id] === minVp);
assert.deepEqual([...f.lastIds].sort(), lastIds.length === N ? [] : lastIds.sort());
if (f.lastIds.length === 1) assert.equal(f.drinkMessage, `${nameOf(f.lastIds[0])} סיים אחרון בגמר — מרים צ'ייסר!`);
const fb = f.ranking.find((e) => e.playerId === bots[N - 1].id);
assert.ok(fb.auto && FALLBACK_ANSWERS.includes(fb.text), 'missing final answer gets a fallback');
expectedChasers += f.lastIds.length;
assert.equal(chaserPhones, DRINKING ? expectedChasers : 0, 'chaser alerts on phones only in drinking mode');

// scores and awards
for (const p of st.players) assert.equal(p.score, expectedScore[p.id] || 0, `score of ${p.name}`);
assert.deepEqual(st.awards.map((a) => a.key), ['king', 'writer', ...(DRINKING ? ['chasers'] : [])]);
assert.deepEqual(st.awards.map((a) => a.title), ['מלך החרטטנים', 'הסופר של החבורה', ...(DRINKING ? ["מרים הצ'ייסרים"] : [])]);
const knockouts = {};
for (const { result: r } of battles) if (r.knockout) { const id = r.knockout === 'a' ? r.a.playerId : r.b.playerId; knockouts[id] = (knockouts[id] || 0) + 1; }
const kingId = st.awards[0].playerId;
assert.equal(knockouts[kingId], Math.max(...Object.values(knockouts)), 'king has the most knockouts');
assert.equal(st.awards[1].playerId, bots[0].id, 'longest answers → הסופר של החבורה');

// play again → lobby with a clean slate, same game
assert.ok((await ack(host, 'host:playAgain')).ok);
await sleep(80);
assert.equal(hostState.phase, 'lobby');
assert.equal(hostState.game, 'hanfatza');
assert.ok(hostState.players.every((p) => p.score === 0));
const closed = new Promise((r) => bots[0].s.once('room:closed', r));
assert.ok((await ack(host, 'host:close')).ok);
await closed;

const sorted = [...st.players].sort((a, b) => b.score - a.score);
console.log(`✔ "הנפצה" ${N} players (${N % 2 ? 'odd' : 'even'}), drinking ${DRINKING ? 'on' : 'off'}`);
for (const { round, index, plan, result: r } of battles) {
  console.log(`   r${round} #${index + 1} ${plan.padEnd(8)} ${r.a.votes}-${r.b.votes} → ${r.a.points}/${r.b.points}${r.knockout ? ' 💥' : ''}${r.a.auto || r.b.auto ? ' (fallback)' : ''}${r.drinkMessage ? ' 🥃' : ''}`);
}
console.log(`   final: ${f.ranking.map((e) => `${nameOf(e.playerId)} ${e.votePoints}vp=${e.points}`).join(', ')}${f.drinkMessage ? ` 🥃 ${f.drinkMessage}` : ''}`);
console.log(`   total: ${sorted.map((p) => `${p.name} ${p.score}`).join(' · ')}`);
console.log(`   awards: ${st.awards.map((a) => `${a.title}=${nameOf(a.playerId)}`).join(', ')}`);
for (const b of bots) b.s.disconnect();
host.disconnect();
server.kill();
process.exit(0);
