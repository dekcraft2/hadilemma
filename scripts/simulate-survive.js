// End-to-end bot test for "איך יוצאים מזה?": boots the server, opens a host + bot players over socket.io
// and plays scripted votes that hit every Phase 1 path (unanimous +400, clear leader, runoff,
// pure tie → wheel, runoff tie → wheel, nobody voted → wheel, last player gets the bonus situation),
// then the 5-tier ratings (averages, dead tier + chaser), 1 or 2 cycles, awards and "play again".
// Usage: npm run simulate:survive   (optional: PLAYERS=5 DRINKING=off CYCLES=auto|1|2 CUSTOM=on)
import { spawn } from 'node:child_process';
import { io } from 'socket.io-client';
import assert from 'node:assert/strict';

const PORT = 3998;
const URL = `http://localhost:${PORT}`;
const N = Number(process.env.PLAYERS || 5);
const DRINKING = process.env.DRINKING !== 'off';
const CYCLES = process.env.CYCLES || (N >= 5 ? '2' : 'auto');
const CUSTOM = process.env.CUSTOM === 'on'; // "סיטואציות מהשחקנים"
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
const TIER_PTS = { elegant: 1000, out: 750, barely: 500, humiliated: 250, dead: 0 };

// ── host ──
let hostState = null;
const host = await connect();
const created = await ack(host, 'host:create', { game: 'survive' });
assert.ok(created.ok);
const code = created.code;
const log = []; // phase tags in order
const situations = new Map(); // `${cycle}#${number}` -> { phases: [], how, reason, ... }
const expectedScore = {};
const results = [];
host.on('state', (st) => {
  const prev = hostState;
  hostState = st;
  assert.equal(st.game, 'survive');
  const tag = `${st.phase}|c${st.cycle}|#${st.match?.number ?? ''}|e${st.escape?.index ?? ''}`;
  if (log.at(-1) === tag) return;
  log.push(tag);
  if (st.match && ['svMatch', 'svRunoff', 'svWheel', 'svAssigned', 'svBonus'].includes(st.phase)) {
    const k = `${st.cycle}#${st.match.number}`;
    if (!situations.has(k)) situations.set(k, { phases: [] });
    const s = situations.get(k);
    if (s.phases.at(-1) !== st.phase) s.phases.push(st.phase);
    if (st.phase === 'svWheel') {
      s.reason = st.wheel.reason;
      s.wheelCandidates = st.wheel.candidateIds;
      assert.ok(st.wheel.candidateIds.includes(st.wheel.winnerId), 'wheel lands on a slice');
    }
    if (st.phase === 'svRunoff') s.runoffCandidates = st.match.candidates;
    if (st.phase === 'svAssigned' || st.phase === 'svBonus') {
      if (s.how) return;
      s.text = st.assigned.situation;
      s.fromPlayers = st.assigned.fromPlayers;
      s.how = st.assigned.how;
      s.playerId = st.assigned.playerId;
      s.bonus = st.assigned.bonus;
      if (s.wheelCandidates) assert.equal(st.assigned.playerId, prev?.wheel?.winnerId ?? s.playerId, 'wheel winner gets it');
      expectedScore[s.playerId] = (expectedScore[s.playerId] || 0) + s.bonus;
    }
  }
  if (st.phase === 'svPresent') assert.equal(st.escape.answer, null, 'solution hidden in step 1');
  if (st.phase === 'svRate') assert.ok(st.escape.answer, 'solution shown in step 2');
  if (st.phase === 'svResult') {
    results.push({ cycle: st.cycle, ...st.result });
    expectedScore[st.result.playerId] = (expectedScore[st.result.playerId] || 0) + st.result.score;
  }
});

// ── bots ──
const bots = [];
for (let i = 0; i < N; i++) {
  const s = await connect();
  const bot = { s, i, state: null, name: `בוט${i + 1}` };
  s.on('state', (st) => { bot.state = st; });
  const res = await ack(s, 'player:join', { code, name: bot.name, avatar: '🐙' });
  assert.ok(res.ok, res.error);
  bot.id = res.playerId;
  bots.push(bot);
  if (i === 1) assert.equal((await ack(host, 'host:start')).ok, false, 'start with 2 players must fail');
}
await sleep(80);
assert.equal(hostState.phase, 'lobby');
assert.equal(hostState.autoCycles, N >= 5 ? 1 : 2, 'auto cycles by player count');
assert.equal(hostState.cycles, null);
assert.equal((await ack(host, 'host:setCycles', { cycles: 3 })).ok, false, 'only 1 or 2 cycles');
if (CYCLES !== 'auto') assert.ok((await ack(host, 'host:setCycles', { cycles: Number(CYCLES) })).ok);
await ack(host, 'host:setDrinking', { on: DRINKING });
assert.equal(hostState.customSituations, false, 'player-written situations are off by default');
if (CUSTOM) assert.ok((await ack(host, 'host:setCustomSituations', { on: true })).ok);
const totalCycles = CYCLES === 'auto' ? (N >= 5 ? 1 : 2) : Number(CYCLES);
await sleep(50);
assert.equal(hostState.totalCycles, totalCycles);

// Scripted Phase 1 votes per situation, by cycle.
// A/B/C = the first candidates on screen. '-' = abstain.
const PLAN = {
  1: ['unanimous', 'partial+runoffWin', 'pure', 'single', 'single', 'single', 'single', 'single', 'single'],
  2: ['partial+runoffTie', 'none', 'unanimous', 'single', 'single', 'single', 'single', 'single', 'single'],
};
const planFor = (st) => {
  const p = (PLAN[st.cycle] || PLAN[1])[st.match.number - 1] || 'single';
  // small pools can't host every scenario
  const pool = st.match.candidates.length;
  if (p.startsWith('partial') && pool < 3) return 'single';
  if (p === 'pure' && N < 4) return 'single';
  return p;
};
const matchVote = (plan, i, c) => {
  switch (plan) {
    case 'unanimous': return c[0];
    case 'partial+runoffWin':
    case 'partial+runoffTie': return i < 2 ? c[0] : i < 4 ? c[1] : i === 4 ? c[2] : null;
    case 'pure': return i < 2 ? c[0] : i < 4 ? c[1] : null;
    case 'single': return i < Math.ceil((N + 1) / 2) ? c[0] : c[1];
    case 'none': return null;
    default: return c[0];
  }
};
const runoffVote = (plan, i, c) => (plan.endsWith('runoffTie') ? (i < 2 ? c[0] : i < 4 ? c[1] : null) : c[0]);

// 5-tier ratings per escape index.
const RATE = [
  () => 'elegant', // 1000
  (r) => ['elegant', 'out', 'barely', 'humiliated', 'dead'][r % 5], // mixed average
  (r, n) => (r === 0 && n >= 3 ? 'elegant' : 'dead'), // majority dead
  (r) => (r < 2 ? 'dead' : 'humiliated'), // low average
  (r) => (r === 0 ? null : 'out'), // one abstains
];

const composedTexts = new Map(); // cycle -> [texts]
let sawCompose = 0;
host.on('state', (st) => { if (st.phase === 'svCompose' && st.compose) sawCompose = Math.max(sawCompose, st.cycle); });
const acted = new Set();
let chaserPhones = 0;
let errors = 0;
for (const bot of bots) {
  bot.s.on('state', async (st) => {
    const key = `${st.phase}:${st.cycle}:${st.match?.number ?? ''}:${st.escape?.index ?? ''}`;
    if (acted.has(`${bot.id}:${key}`)) return;
    acted.add(`${bot.id}:${key}`);
    await sleep(5 + Math.random() * 30);
    if (st.phase === 'svCompose') {
      if (bot.i === N - 1) return; // misses the deadline → a built-in situation fills the slot
      const text = `סיטואציה של ${bot.name} בסבב ${st.cycle}: נתקע/ת בלי סוללה עם הדוד מהחתונה`;
      const r = await ack(bot.s, 'sv:compose', { text });
      assert.ok(r.ok, r.error);
      assert.equal((await ack(bot.s, 'sv:compose', { text })).ok, false, 'one situation each');
      if (!composedTexts.has(st.cycle)) composedTexts.set(st.cycle, []);
      composedTexts.get(st.cycle).push(text);
    } else if (st.phase === 'svMatch') {
      const plan = planFor(st);
      const target = matchVote(plan, bot.i, st.match.candidates);
      if (bot.i === 0) {
        // voting for someone who already has a situation must fail
        const out = st.match.assignedIds[0];
        if (out) assert.equal((await ack(bot.s, 'sv:vote', { targetId: out })).ok, false);
      }
      if (target) {
        const r = await ack(bot.s, 'sv:vote', { targetId: target });
        if (!r.ok) errors += 1;
        if (bot.i === 0) assert.equal((await ack(bot.s, 'sv:vote', { targetId: target })).ok, false, 'one vote each');
      }
    } else if (st.phase === 'svRunoff') {
      const k = `${st.cycle}#${st.match.number}`;
      const plan = (PLAN[st.cycle] || PLAN[1])[st.match.number - 1];
      const target = runoffVote(plan, bot.i, st.match.candidates);
      if (target) { const r = await ack(bot.s, 'sv:vote', { targetId: target }); if (!r.ok) errors += 1; }
      void k;
    } else if (st.phase === 'svWriting') {
      assert.ok(st.me.situation, 'everyone has a situation');
      if (st.cycle === 2 && bot.i === N - 1) return; // one bot misses the deadline in cycle 2
      if (bot.i === 1 && st.cycle === 1) {
        // reconnect in the middle of writing
        bot.s.disconnect();
        await sleep(30);
        bot.s.connect();
        await new Promise((r) => bot.s.once('connect', r));
        assert.ok((await ack(bot.s, 'player:resume', { code, playerId: bot.id })).ok);
      }
      const r = await ack(bot.s, 'sv:submit', { text: `בורח/ת עם הבימבה של ${bot.name} 🛵` });
      assert.ok(r.ok, r.error);
    } else if (st.phase === 'svRate') {
      if (st.me.isSubject) {
        assert.equal((await ack(bot.s, 'sv:rate', { tier: 'elegant' })).ok, false, 'no rating yourself');
        return;
      }
      const raters = bots.filter((b) => b.id !== st.escape.playerId);
      const r = raters.findIndex((b) => b.id === bot.id);
      const tier = RATE[st.escape.index % RATE.length](r, raters.length);
      if (tier) { const res = await ack(bot.s, 'sv:rate', { tier }); if (!res.ok) errors += 1; }
    } else if (st.phase === 'svResult') {
      if (st.me.chaser) chaserPhones += 1;
    }
  });
}

// Host resumes mid-game once (new socket, same token).
let hostResumed = false;
const watchResume = setInterval(async () => {
  if (hostResumed || hostState?.phase !== 'svWriting') return;
  hostResumed = true;
  const res = await ack(host, 'host:resume', { code, hostToken: created.hostToken });
  assert.ok(res.ok);
}, 20);

assert.ok((await ack(host, 'host:start')).ok);
await sleep(30);
assert.equal(hostState.phase, 'svIntro');
assert.equal(hostState.tutorial.some((t) => t.key === 'compose'), CUSTOM, 'compose slide only in player-written mode');
assert.ok(hostState.tutorial.filter((t) => t.key !== 'go').every((t) => t.ms >= 7500 && t.ms <= 8000), 'slides are 7.5–8s');
const t0 = Date.now();
while (hostState.phase !== 'gameover') {
  if (Date.now() - t0 > 240000) throw new Error(`stuck in ${hostState.phase}\n${log.join('\n')}`);
  await sleep(50);
}
clearInterval(watchResume);
await sleep(100);

// ── checks ──
const st = hostState;
assert.equal(sawCompose, CUSTOM ? totalCycles : 0, 'Phase 0 runs before each cycle only in player-written mode');
assert.equal(errors, 0, 'no rejected bot actions');
const byCycle = (c) => [...situations.entries()].filter(([k]) => k.startsWith(`${c}#`)).map(([, v]) => v);
for (let c = 1; c <= totalCycles; c++) {
  const sits = byCycle(c);
  assert.equal(sits.length, N, `cycle ${c}: one situation per player`);
  assert.equal(new Set(sits.map((s) => s.playerId)).size, N, `cycle ${c}: everyone got exactly one`);
  const last = sits.at(-1);
  assert.equal(last.how, CUSTOM ? 'last' : 'bonus');
  assert.deepEqual(last.phases, ['svBonus'], 'last player: no vote, straight to the bonus');
  if (CUSTOM) {
    const written = composedTexts.get(c) || [];
    assert.equal(written.length, N - 1);
    const fromPlayers = sits.filter((x) => x.fromPlayers).map((x) => x.text).sort();
    assert.deepEqual(fromPlayers, [...written].sort(), `cycle ${c}: every written situation is used once`);
    assert.equal(sits.filter((x) => !x.fromPlayers).length, 1, `cycle ${c}: one built-in fallback for the player who missed it`);
  } else {
    assert.ok(sits.every((x) => !x.fromPlayers));
  }
}
const s11 = situations.get('1#1');
assert.equal(s11.how, 'unanimous');
assert.equal(s11.bonus, 400);
assert.deepEqual(s11.phases, ['svMatch', 'svAssigned']);
if (N >= 5) {
  const s12 = situations.get('1#2');
  assert.deepEqual(s12.phases, ['svMatch', 'svRunoff', 'svAssigned'], 'case A: runoff');
  assert.equal(s12.runoffCandidates.length, 2);
  assert.equal(s12.how, 'runoff');
  assert.equal(s12.bonus, 0);
}
if (N >= 4) {
  const s13 = situations.get('1#3');
  assert.deepEqual(s13.phases, ['svMatch', 'svWheel', 'svAssigned'], 'case B: pure tie → wheel');
  assert.equal(s13.reason, 'tie');
  assert.equal(s13.wheelCandidates.length, 2);
  assert.equal(s13.how, 'wheel');
}
if (N >= 5) assert.equal(situations.get('1#4').how, 'majority');
if (totalCycles === 2 && N >= 5) {
  const s21 = situations.get('2#1');
  assert.deepEqual(s21.phases, ['svMatch', 'svRunoff', 'svWheel', 'svAssigned'], 'runoff tie → wheel');
  assert.equal(s21.reason, 'runoffTie');
  const s22 = situations.get('2#2');
  assert.equal(s22.reason, 'novotes');
  assert.equal(s22.wheelCandidates.length, N - 1, 'nobody voted → wheel over the whole pool');
  assert.equal(situations.get('2#3').how, 'unanimous');
}

// ratings
for (const r of results) {
  const all = Object.entries(r.byTier).flatMap(([t, ids]) => ids.map(() => TIER_PTS[t]));
  assert.equal(r.voterCount, all.length);
  assert.equal(r.score, Math.round(all.reduce((a, b) => a + b, 0) / all.length), 'score = rounded average');
  const deadVotes = r.byTier.dead.length;
  assert.equal(r.dead, r.score < 150 || deadVotes * 2 > r.voterCount);
  assert.equal(!!r.drinkMessage, r.dead);
  if (r.dead) assert.match(r.drinkMessage, /מת בסיטואציה — מרים\/ה צ'ייסר!$/);
}
assert.equal(results.filter((r) => r.cycle === 1)[0].score, 1000);
const deadOnes = results.filter((r) => r.dead);
assert.ok(deadOnes.length >= 1, 'dead tier was hit');
assert.equal(chaserPhones, DRINKING ? deadOnes.length : 0, 'chaser alert on the dead player\'s phone only when drinking');
if (totalCycles === 2) {
  const c2 = results.filter((r) => r.cycle === 2);
  assert.equal(c2.length, N - 1, 'the player who did not write is skipped');
}

// scores
for (const p of st.players) assert.equal(p.score, expectedScore[p.id] || 0, `score of ${p.name}`);
assert.deepEqual(st.awards.map((a) => a.key), ['survivor', 'magnet', 'goner']);
assert.deepEqual(st.awards.map((a) => a.title), ['שורד על', 'תפור לצרות', 'הלך עליו']);

// play again → lobby with a clean slate, then close the room
assert.ok((await ack(host, 'host:playAgain')).ok);
await sleep(80);
assert.equal(hostState.phase, 'lobby');
assert.ok(hostState.players.every((p) => p.score === 0));
const closed = new Promise((r) => bots[0].s.once('room:closed', r));
assert.ok((await ack(host, 'host:close')).ok);
await closed;

const sorted = [...st.players].sort((a, b) => b.score - a.score);
console.log(`✔ "איך יוצאים מזה?" ${N} players, ${totalCycles} cycle(s), drinking ${DRINKING ? 'on' : 'off'}, situations ${CUSTOM ? 'from players' : 'built-in'}`);
for (const [k, v] of situations) console.log(`   ${k}: ${v.phases.join(' → ')} = ${v.how}${v.bonus ? ' +400' : ''}${v.reason ? ` (${v.reason})` : ''}`);
console.log(`   ratings: ${results.map((r) => `${r.score}${r.dead ? '💀' : ''}`).join(', ')}`);
console.log(`   final: ${sorted.map((p) => `${p.name} ${p.score}`).join(' · ')}`);
console.log(`   awards: ${st.awards.map((a) => `${a.title}=${st.players.find((p) => p.id === a.playerId)?.name}`).join(', ')}`);
for (const b of bots) b.s.disconnect();
host.disconnect();
server.kill();
process.exit(0);
