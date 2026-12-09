// End-to-end smoke test: boots the server, opens a host + bot players over socket.io,
// plays a full 3-round game (including a mid-game reconnect) and checks the results.
// Usage: npm run simulate   (optional: PLAYERS=6)
import { spawn } from 'node:child_process';
import { io } from 'socket.io-client';
import assert from 'node:assert/strict';

const PORT = 3999;
const URL = `http://localhost:${PORT}`;
const N = Number(process.env.PLAYERS || 5);
const SECRET = process.env.SECRET !== 'off';
const DRINKING = process.env.DRINKING !== 'off';
const MODE = process.env.MODE || 'classic';
process.on('uncaughtException', (e) => { console.error(e); server?.kill(); process.exit(1); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

var server = spawn(process.execPath, ['server/index.js'], {
  env: { ...process.env, PORT: String(PORT), TIME_SCALE: '0.05' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((resolve) => server.stdout.on('data', (d) => d.toString().includes('localhost') && resolve()));

const connect = () => new Promise((resolve) => { const s = io(URL, { transports: ['websocket'] }); s.on('connect', () => resolve(s)); });
const ack = (s, ev, payload = {}) => new Promise((r) => s.emit(ev, payload, r));

const phases = [];
let hostState = null;
const host = await connect();
host.on('state', (st) => {
  hostState = st;
  const tag = `${st.phase}${st.dilemma ? `#${st.dilemma.index}` : ''}@${st.round}`;
  if (phases.at(-1) !== tag) phases.push(tag);
});
const created = await ack(host, 'host:create');
assert.ok(created.ok);
const code = created.code;
await ack(host, 'host:setSecretAuthor', { on: SECRET });
await ack(host, 'host:setDrinking', { on: DRINKING });
assert.ok((await ack(host, 'host:setMode', { mode: MODE })).ok, 'set mode');
assert.equal((await ack(host, 'host:setMode', { mode: 'nope' })).ok, false);

// Too few players → start must fail
const bots = [];
for (let i = 0; i < N; i++) {
  const s = await connect();
  const bot = { s, state: null, name: `בוט${i + 1}` };
  s.on('state', (st) => { bot.state = st; });
  const res = await ack(s, 'player:join', { code, name: bot.name, avatar: '🦊' });
  assert.ok(res.ok, res.error);
  bot.id = res.playerId;
  bots.push(bot);
  if (i === 1) assert.equal((await ack(host, 'host:start')).ok, false, 'start with 2 players must fail');
}
assert.equal(new Set(hostState.players.map((p) => p.avatar)).size, N, 'avatars must be unique');
if (N >= 10) {
  // Room is full: an 11th player must be refused.
  const s = await connect();
  const res = await ack(s, 'player:join', { code, name: 'עודף' });
  assert.equal(res.ok, false, 'room must cap at 10');
  s.disconnect();
} else {
  // Same socket joins again as a new player, host kicks it, then bot0 resumes its own seat.
  assert.equal((await ack(bots[0].s, 'player:join', { code, name: 'עודף' })).ok, true);
  const extra = hostState.players.at(-1);
  await ack(host, 'host:kick', { playerId: extra.id });
  await sleep(50);
  assert.equal(hostState.players.length, N);
  assert.ok((await ack(bots[0].s, 'player:resume', { code, playerId: bots[0].id })).ok);
}

// Bots act on every state change.
const acted = new Set();
let leaks = 0;
let reconnected = false;
for (const bot of bots) {
  bot.s.on('state', async (st) => {
    const key = `${bot.id}:${st.phase}:${st.round}:${st.dilemma?.index ?? ''}`;
    if (SECRET && st.phase === 'voting' && st.voting && JSON.stringify(st).includes('"authorId"')) leaks += 1;
    if (!SECRET && st.phase === 'voting' && !st.voting.authorId) leaks += 1000; // author must be shown
    if (acted.has(key)) return;
    if (st.phase === 'writing' && st.me.prompt && !st.me.submitted) {
      acted.add(key);
      // bot #N skips writing in round 2 to test the "didn't write" path
      if (st.round === 2 && bot === bots[N - 1]) return;
      await ack(bot.s, 'player:submit', { text: `תנאי של ${bot.name} בסיבוב ${st.round}` });
    }
    if (st.phase === 'voting' && !st.me.isAuthor && !st.me.vote) {
      acted.add(key);
      const choice = (bots.indexOf(bot) + st.dilemma.index + st.round) % 2 ? 'agree' : 'disagree';
      const others = st.players.filter((p) => p.id !== bot.id);
      const guess = SECRET ? others[(bots.indexOf(bot) + st.round) % others.length].id : undefined;
      if (SECRET) assert.equal((await ack(bot.s, 'player:vote', { choice })).ok, false, 'guess required');
      await ack(bot.s, 'player:vote', { choice, guess });
    }
  });
}

// Track score accounting on every reveal.
let reveals = 0;
let expectedTotal = 0;
host.on('state', (st) => {
  if (st.phase === 'reveal' && st.result && phases.filter((p) => p.startsWith('reveal')).length > reveals) {
    reveals += 1;
    const r = st.result;
    assert.equal(r.A + r.D, r.V);
    const voterSum = Object.values(r.voterPoints).reduce((a, b) => a + b, 0);
    const guessSum = Object.values(r.guessPoints).reduce((a, b) => a + b, 0);
    expectedTotal += r.authorScore + voterSum + guessSum + r.pokerFaceBonus;
    if (!r.isMaxSplit) assert.equal(r.drinkerIds.length, 0, 'chasers only on a perfect split');
    if (r.isMaxSplit) assert.equal(r.drinkerIds.length, st.players.length - 1);
    if (!SECRET) assert.equal(guessSum + r.pokerFaceBonus, 0);
    if (SECRET && r.V) assert.equal(r.pokerFace, r.correctGuesserIds.length === 0);
    if (r.isMaxSplit) assert.equal(r.authorScore, 1000 * r.multiplier);
    if (r.unanimous && !r.isMaxSplit) assert.equal(r.authorScore, 0);
    if (st.round === 3) assert.equal(r.multiplier, 1.5);
    assert.equal(st.mode, MODE);
    if (MODE === 'tenBut') assert.ok(st.dilemma.prompt.includes('סבבה והכל, אבל'), 'tenBut prompts');
    else assert.ok(!st.dilemma.prompt.includes('סבבה והכל, אבל'), 'classic prompts');
    console.log(`  reveal r${st.round} #${st.dilemma.index + 1}: ${r.A}/${r.D} → author +${r.authorScore} · guessed ${r.correctGuesserIds.length}${r.pokerFace ? ' · POKER FACE +' + r.pokerFaceBonus : ''} · ${r.drinkMessage ?? '-'}`);
  }
});

// Mid-game: simulate a refresh for bot 2 during round 2 (new socket, same playerId).
host.on('state', async (st) => {
  if (!reconnected && st.round === 2 && st.phase === 'voting') {
    reconnected = true;
    const old = bots[2];
    old.s.disconnect();
    const s = await connect();
    s.on('state', (x) => { old.state = x; });
    const res = await ack(s, 'player:resume', { code, playerId: old.id });
    assert.ok(res.ok, 'resume after refresh');
    console.log('  🔄 bot3 refreshed and resumed in phase', old.state?.phase);
    old.s = s;
    s.on('state', async (x) => {
      if (x.phase === 'voting' && !x.me.isAuthor && !x.me.vote) await ack(s, 'player:vote', { choice: 'agree', guess: x.players.find((p) => p.id !== old.id).id });
      if (x.phase === 'writing' && x.me.prompt && !x.me.submitted) await ack(s, 'player:submit', { text: 'אחרי ריענון' });
    });
  }
});

// Host refresh: new socket resumes with hostToken.
await ack(host, 'host:start');
await sleep(300);
const host2 = await connect();
assert.ok((await ack(host2, 'host:resume', { code, hostToken: created.hostToken })).ok, 'host resume');
assert.equal((await ack(host2, 'host:resume', { code, hostToken: 'wrong' })).ok, false, 'bad token rejected');

const t0 = Date.now();
while (hostState.phase !== 'gameover' && Date.now() - t0 < 240000) await sleep(50);
assert.equal(hostState.phase, 'gameover', `game did not finish: ${phases.join(' → ')}`);

const total = hostState.players.reduce((a, p) => a + p.score, 0);
assert.equal(total, expectedTotal, 'scores add up');
assert.equal(leaks, 0, 'author must stay hidden during voting');
assert.ok(hostState.awards.length >= 3, 'awards');
assert.equal(hostState.awards.some((a) => a.key === 'liver'), DRINKING && hostState.awards.some((a) => a.key === 'liver'), 'no liver award without drinking');
if (!DRINKING) assert.ok(!hostState.awards.some((a) => a.key === 'liver'));
assert.ok(phases.includes('tutorial@1'), 'tutorial runs before round 1');
assert.equal(hostState.mode, MODE);
assert.ok(reconnected, 'reconnect path exercised');
const finalPhases = phases.filter((p) => p.endsWith('@3') && p.startsWith('voting'));
assert.equal(finalPhases.length, N, 'everyone answers the final dilemma');

console.log('\n  phases:', phases.join(' → '));
console.log('  standings:', [...hostState.players].sort((a, b) => b.score - a.score).map((p) => `${p.name} ${p.score}`).join(' | '));
console.log('  awards:', hostState.awards.map((a) => `${a.title}: ${hostState.players.find((p) => p.id === a.playerId)?.name}`).join(' | '));

// Play again keeps players, resets scores.
assert.ok((await ack(host2, 'host:playAgain')).ok);
await sleep(100);
assert.equal(hostState.phase, 'lobby');
assert.equal(hostState.players.length, N);
assert.ok(hostState.players.every((p) => p.score === 0));

console.log(`\n✅ full game with ${N} players passed (${reveals} reveals)`);
for (const b of bots) b.s.disconnect();
host.disconnect();
host2.disconnect();
server.kill();
process.exit(0);
