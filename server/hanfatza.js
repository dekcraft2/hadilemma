// "הנפצה" — head-to-head exaggeration battles. Runs on the shared GameManager rooms, sockets,
// lobby and QR join; GameManager hands a room over to this engine only when room.game === 'hanfatza'.
import crypto from 'node:crypto';
import { APP_VERSION } from '../shared/version.js';
import { HANFATZA_PROMPTS, HANFATZA_FINALS, FALLBACK_ANSWERS } from './hanfatzaPrompts.js';
import { battleOrder, bestPairing, pairKey, scoreBattle, scoreFinal, KNOCKOUT_BONUS, FINAL_POOL } from './hanfatzaScoring.js';

const SCALE = Number(process.env.TIME_SCALE || 1);
export const HZ_ROUNDS = 3;
export const HZ_MIN_PLAYERS = 3;
export const HZ_MAX_PLAYERS = 10;
export const HZ_MAX_ANSWER = 80;

export const HZ_DURATIONS = {
  hzRoundIntro: 4500 * SCALE,
  hzWriting: 60000 * SCALE,
  hzBattle: 25000 * SCALE,
  hzBattleResult: 13000 * SCALE,
  hzScores: 10000 * SCALE,
  hzFinalVote: 35000 * SCALE,
  hzFinalResult: 15000 * SCALE,
};

// Intro slides, 7.5s each (the host can skip). The chaser slide only shows in drinking mode.
export const HZ_TUTORIAL_MS = { task: 7500, inflate: 7500, battle: 7500, chaser: 7500 };
export const hzTutorialScenes = (room) => ['task', 'inflate', 'battle', ...(room.drinking ? ['chaser'] : [])]
  .map((key) => ({ key, ms: HZ_TUTORIAL_MS[key] }));

const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const freshStats = () => ({ knockouts: 0, battlesWon: 0, votesReceived: 0, answerChars: 0, answerCount: 0, chasers: 0 });

const freshGame = () => ({
  round: 0,
  matchups: [], // [{ prompt, a, b }]
  answers: new Map(), // `${matchupIndex}` + ':' + playerId -> { text, auto }
  order: [], // battle order (matchup indexes)
  index: 0, // position in order
  votes: new Map(), // voterId -> 'a' | 'b'
  result: null,
  usedPairs: new Set(),
  final: null, // { prompt, answers: Map, entries: [{ key, playerId }], ballots: Map, result }
  roundDeltas: {},
});

export class HanfatzaEngine {
  constructor(manager, avatars) {
    this.m = manager;
    this.avatars = avatars;
  }

  initRoom(room) {
    room.hzUsed = new Set();
    room.hz = freshGame();
  }

  // ───────────────────────── sockets ─────────────────────────

  register(socket, { safe, fail }) {
    const mine = () => {
      const c = this.m.ctx(socket);
      if (!c.room || c.room.game !== 'hanfatza') fail('אין משחק פעיל');
      return c;
    };

    socket.on('hz:submit', safe(({ key, text }) => {
      const { room, player } = mine();
      if (!player || room.phase !== 'hzWriting') fail('זה לא הזמן לכתוב');
      const tasks = this.tasksFor(room, player.id);
      const task = tasks.find((t) => t.key === String(key));
      if (!task) fail('הכותרת הזאת לא שלך');
      if (task.answer) fail('כבר שלחת');
      const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, HZ_MAX_ANSWER);
      if (!clean) fail('כתבו משהו קודם');
      this.setAnswer(room, task.key, player.id, { text: clean, auto: false });
      this.m.broadcast(room);
      this.checkEarlyAdvance(room);
    }));

    socket.on('hz:vote', safe(({ side }) => {
      const { room, player } = mine();
      if (!player || room.phase !== 'hzBattle') fail('ההצבעה סגורה');
      if (side !== 'a' && side !== 'b') fail('הצבעה לא חוקית');
      const m = this.currentMatchup(room);
      const authorSide = m.a === player.id ? 'a' : m.b === player.id ? 'b' : null;
      if (authorSide && !this.threePlayer(room)) fail('על הקרב שלך לא מצביעים');
      if (authorSide && side === authorSide) fail('אפשר להצביע רק לתשובה של היריב/ה');
      if (room.hz.votes.has(player.id)) fail('כבר הצבעת');
      room.hz.votes.set(player.id, side);
      this.m.broadcast(room);
      this.checkEarlyAdvance(room);
    }));

    socket.on('hz:rank', safe(({ first, second }) => {
      const { room, player } = mine();
      if (!player || room.phase !== 'hzFinalVote') fail('ההצבעה סגורה');
      const f = room.hz.final;
      const byKey = Object.fromEntries(f.entries.map((e) => [e.key, e.playerId]));
      if (!byKey[first] || !byKey[second]) fail('בחרו מקום ראשון ומקום שני');
      if (first === second) fail('מקום ראשון ושני צריכים להיות שונים');
      if (byKey[first] === player.id || byKey[second] === player.id) fail('אי אפשר להצביע לעצמך');
      if (f.ballots.has(player.id)) fail('כבר הצבעת');
      f.ballots.set(player.id, { first: byKey[first], second: byKey[second] });
      this.m.broadcast(room);
      this.checkEarlyAdvance(room);
    }));
  }

  // ───────────────────────── helpers ─────────────────────────

  threePlayer(room) {
    return room.players.length === 3;
  }

  currentMatchup(room) {
    return room.hz.matchups[room.hz.order[room.hz.index]];
  }

  /** The prompts a player has to answer this round, with their answer so far. */
  tasksFor(room, playerId) {
    const hz = room.hz;
    if (room.phase !== 'hzWriting') return [];
    if (hz.round === HZ_ROUNDS) {
      return [{ key: 'final', prompt: hz.final.prompt.text, answer: hz.final.answers.get(playerId)?.text ?? null }];
    }
    return hz.matchups
      .map((m, i) => ({ m, i }))
      .filter(({ m }) => m.a === playerId || m.b === playerId)
      .map(({ m, i }) => ({ key: String(i), prompt: m.prompt.text, answer: hz.answers.get(`${i}:${playerId}`)?.text ?? null }));
  }

  setAnswer(room, key, playerId, ans) {
    if (key === 'final') room.hz.final.answers.set(playerId, ans);
    else room.hz.answers.set(`${key}:${playerId}`, ans);
    if (!ans.auto) {
      const p = room.players.find((x) => x.id === playerId);
      if (p) { p.stats.answerChars += ans.text.length; p.stats.answerCount += 1; }
    }
  }

  pick(room, list) {
    let free = list.filter((s) => !room.hzUsed.has(s.id));
    if (free.length === 0) {
      for (const s of list) room.hzUsed.delete(s.id);
      free = list;
    }
    const s = free[crypto.randomInt(free.length)];
    room.hzUsed.add(s.id);
    return s;
  }

  addPoints(room, id, pts) {
    const p = room.players.find((x) => x.id === id);
    if (!p || !pts) return;
    p.score += pts;
    room.hz.roundDeltas[id] = (room.hz.roundDeltas[id] || 0) + pts;
  }

  nameOf(room, id) {
    return room.players.find((p) => p.id === id)?.name ?? '?';
  }

  // ───────────────────────── flow ─────────────────────────

  setPhase(room, phase, duration) {
    clearTimeout(room.timer);
    room.phase = phase;
    const d = duration ?? HZ_DURATIONS[phase] ?? null;
    room.phaseDuration = d;
    room.phaseEndsAt = d ? Date.now() + d : null;
    if (d) room.timer = setTimeout(() => this.advance(room), d);
    this.m.broadcast(room);
  }

  startGame(room) {
    const active = room.players.filter((p) => p.connected);
    if (active.length < HZ_MIN_PLAYERS) throw new Error(`צריך לפחות ${HZ_MIN_PLAYERS} שחקנים`);
    room.players = active;
    for (const p of room.players) { p.score = 0; p.stats = freshStats(); }
    room.awards = null;
    room.hz = freshGame();
    room.hz.round = 1;
    room.tutorial = hzTutorialScenes(room);
    this.setPhase(room, 'hzIntro', room.tutorial.reduce((a, t) => a + t.ms, 0) * SCALE);
  }

  playAgain(room) {
    clearTimeout(room.timer);
    room.players = room.players.filter((p) => p.connected);
    for (const p of room.players) { p.score = 0; p.stats = freshStats(); }
    Object.assign(room, { phase: 'lobby', phaseEndsAt: null, phaseDuration: null, awards: null, hz: freshGame() });
    this.m.broadcast(room);
  }

  advance(room) {
    if (!this.m.rooms.has(room.code)) return;
    const hz = room.hz;
    switch (room.phase) {
      case 'hzIntro': return this.setPhase(room, 'hzRoundIntro');
      case 'hzRoundIntro': return this.startWriting(room);
      case 'hzWriting': return hz.round === HZ_ROUNDS ? this.startFinalVote(room) : this.startBattles(room);
      case 'hzBattle': return this.battleResult(room);
      case 'hzBattleResult':
        hz.index += 1;
        if (hz.index < hz.order.length) return this.startBattle(room);
        return this.setPhase(room, 'hzScores');
      case 'hzScores':
        hz.round += 1;
        return this.setPhase(room, 'hzRoundIntro');
      case 'hzFinalVote': return this.finalResult(room);
      case 'hzFinalResult': return this.endGame(room);
      default:
    }
  }

  checkEarlyAdvance(room) {
    if (room.pendingAdvance) return;
    const hz = room.hz;
    const live = room.players.filter((p) => p.connected);
    let done = false;
    if (room.phase === 'hzWriting') {
      done = live.every((p) => this.tasksFor(room, p.id).every((t) => t.answer));
    } else if (room.phase === 'hzBattle') {
      const eligible = live.filter((p) => this.canVote(room, p.id));
      done = hz.votes.size > 0 && eligible.every((p) => hz.votes.has(p.id));
    } else if (room.phase === 'hzFinalVote') {
      done = hz.final.ballots.size > 0 && live.every((p) => hz.final.ballots.has(p.id));
    }
    if (!done) return;
    const key = `${room.phase}-${hz.round}-${hz.index}`;
    room.pendingAdvance = setTimeout(() => {
      room.pendingAdvance = null;
      if (`${room.phase}-${hz.round}-${hz.index}` === key && room.hz === hz) this.advance(room);
    }, 900);
  }

  canVote(room, playerId) {
    const m = this.currentMatchup(room);
    if (!m) return false;
    if (m.a === playerId || m.b === playerId) return this.threePlayer(room);
    return true;
  }

  startWriting(room) {
    const hz = room.hz;
    hz.roundDeltas = {};
    hz.answers = new Map();
    if (hz.round === HZ_ROUNDS) {
      hz.final = { prompt: this.pick(room, HANFATZA_FINALS), answers: new Map(), entries: [], ballots: new Map(), result: null };
    } else {
      const pairs = bestPairing(room.players.map((p) => p.id), shuffle, hz.usedPairs);
      for (const p of pairs) hz.usedPairs.add(pairKey(p));
      hz.matchups = pairs.map(([a, b]) => ({ prompt: this.pick(room, HANFATZA_PROMPTS), a, b }));
    }
    this.setPhase(room, 'hzWriting');
  }

  fallback() {
    return { text: FALLBACK_ANSWERS[crypto.randomInt(FALLBACK_ANSWERS.length)], auto: true };
  }

  startBattles(room) {
    const hz = room.hz;
    // Anyone who ran out of time gets a fallback answer, so every battle still has two sides.
    hz.matchups.forEach((m, i) => {
      for (const id of [m.a, m.b]) if (!hz.answers.has(`${i}:${id}`)) hz.answers.set(`${i}:${id}`, this.fallback());
    });
    hz.order = battleOrder(hz.matchups.length);
    hz.index = 0;
    this.startBattle(room);
  }

  startBattle(room) {
    room.hz.votes = new Map();
    room.hz.result = null;
    this.setPhase(room, 'hzBattle');
  }

  battleResult(room) {
    const hz = room.hz;
    const mi = hz.order[hz.index];
    const m = hz.matchups[mi];
    const ids = new Set(room.players.map((p) => p.id));
    const voters = { a: [], b: [] };
    for (const [voter, side] of hz.votes) if (ids.has(voter)) voters[side].push(voter);
    const s = scoreBattle(voters.a.length, voters.b.length);
    this.addPoints(room, m.a, s.pointsA);
    this.addPoints(room, m.b, s.pointsB);
    const stat = (id, fn) => { const p = room.players.find((x) => x.id === id); if (p) fn(p.stats); };
    stat(m.a, (st) => { st.votesReceived += voters.a.length; });
    stat(m.b, (st) => { st.votesReceived += voters.b.length; });
    if (s.knockout) stat(s.knockout === 'a' ? m.a : m.b, (st) => { st.knockouts += 1; });
    if (s.outcome === 'a' || s.knockout === 'a') stat(m.a, (st) => { st.battlesWon += 1; });
    if (s.outcome === 'b' || s.knockout === 'b') stat(m.b, (st) => { st.battlesWon += 1; });

    // Drinking: a 0-vote knockout loss, or an exact 50/50 tie.
    let drinkerIds = [];
    let drinkMessage = null;
    if (s.knockout) {
      const loser = s.knockout === 'a' ? m.b : m.a;
      drinkerIds = [loser];
      drinkMessage = `הנפצה מביכה! ${this.nameOf(room, loser)} קיבל 0 קולות ומרים צ'ייסר!`;
    } else if (s.tie && s.total > 0) {
      drinkerIds = [m.a, m.b];
      drinkMessage = `תיקו מוחלט! ${this.nameOf(room, m.a)} ו-${this.nameOf(room, m.b)} מרימים צ'ייסר ביחד!`;
    }
    if (room.drinking) for (const id of drinkerIds) stat(id, (st) => { st.chasers += 1; });

    const side = (key, id, pts, bonus, pct) => ({
      playerId: id,
      text: hz.answers.get(`${mi}:${id}`)?.text ?? '',
      auto: !!hz.answers.get(`${mi}:${id}`)?.auto,
      voters: voters[key],
      votes: voters[key].length,
      pct,
      points: pts,
      bonus,
    });
    hz.result = {
      prompt: m.prompt.text,
      a: side('a', m.a, s.pointsA, s.bonusA, s.pctA),
      b: side('b', m.b, s.pointsB, s.bonusB, s.pctB),
      total: s.total,
      outcome: s.outcome,
      knockout: s.knockout,
      tie: s.tie,
      knockoutBonus: KNOCKOUT_BONUS,
      drinkerIds,
      drinkMessage,
    };
    this.setPhase(room, 'hzBattleResult');
  }

  startFinalVote(room) {
    const f = room.hz.final;
    for (const p of room.players) if (!f.answers.has(p.id)) f.answers.set(p.id, this.fallback());
    f.entries = shuffle(room.players.map((p) => p.id)).map((playerId, i) => ({ key: `e${i + 1}`, playerId }));
    f.ballots = new Map();
    this.setPhase(room, 'hzFinalVote');
  }

  finalResult(room) {
    const f = room.hz.final;
    const ids = new Set(room.players.map((p) => p.id));
    const ballots = Object.fromEntries([...f.ballots].filter(([voter]) => ids.has(voter)));
    const authors = f.entries.map((e) => e.playerId).filter((id) => ids.has(id));
    const s = scoreFinal(authors, ballots);
    for (const id of authors) this.addPoints(room, id, s.points[id]);
    if (room.drinking) {
      for (const id of s.lastIds) { const p = room.players.find((x) => x.id === id); if (p) p.stats.chasers += 1; }
    }
    const names = s.lastIds.map((id) => this.nameOf(room, id));
    const drinkMessage = names.length === 1
      ? `${names[0]} סיים אחרון בגמר — מרים צ'ייסר!`
      : names.length > 1 ? `${names.slice(0, -1).join(', ')} ו-${names.at(-1)} סיימו אחרונים בגמר — מרימים צ'ייסר!` : null;
    f.result = {
      prompt: f.prompt.text,
      ranking: s.ranking.map((id) => ({
        playerId: id,
        text: f.answers.get(id)?.text ?? '',
        auto: !!f.answers.get(id)?.auto,
        votePoints: s.votePoints[id],
        firsts: s.firsts[id],
        seconds: s.seconds[id],
        points: s.points[id],
      })),
      total: s.total,
      pool: FINAL_POOL,
      lastIds: s.lastIds,
      drinkMessage,
    };
    this.setPhase(room, 'hzFinalResult');
  }

  endGame(room) {
    room.awards = this.computeAwards(room);
    this.setPhase(room, 'gameover');
  }

  computeAwards(room) {
    const ps = room.players;
    const best = (score, filter) => {
      const pool = ps.filter(filter);
      if (!pool.length) return null;
      return pool.reduce((a, b) => (score(b) > score(a) ? b : a));
    };
    const awards = [];
    const king = best((p) => p.stats.knockouts * 1000 + p.stats.votesReceived, (p) => p.stats.knockouts > 0)
      || best((p) => p.stats.battlesWon * 1000 + p.stats.votesReceived, (p) => p.stats.votesReceived > 0);
    if (king) {
      awards.push({
        key: 'king', icon: '👑', title: 'מלך החרטטנים', playerId: king.id,
        detail: king.stats.knockouts ? `${king.stats.knockouts} נוקאאוטים (100% מהקולות)` : `${king.stats.battlesWon} ניצחונות בקרבות`,
      });
    }
    const avg = (p) => (p.stats.answerCount ? p.stats.answerChars / p.stats.answerCount : 0);
    const writer = best(avg, (p) => p.stats.answerCount > 0);
    if (writer) awards.push({ key: 'writer', icon: '✍️', title: 'הסופר של החבורה', playerId: writer.id, detail: `ממוצע ${Math.round(avg(writer))} תווים לתשובה` });
    if (room.drinking) {
      const liver = best((p) => p.stats.chasers, (p) => p.stats.chasers > 0);
      if (liver) awards.push({ key: 'chasers', icon: '🥃', title: "מרים הצ'ייסרים", playerId: liver.id, detail: `${liver.stats.chasers} צ'ייסרים` });
    }
    return awards;
  }

  // ───────────────────────── state ─────────────────────────

  publicState(room) {
    const hz = room.hz;
    const writing = room.phase === 'hzWriting';
    const state = {
      version: APP_VERSION,
      game: 'hanfatza',
      code: room.code,
      phase: room.phase,
      phaseEndsAt: room.phaseEndsAt,
      phaseDuration: room.phaseDuration,
      serverNow: Date.now(),
      drinking: room.drinking,
      round: hz.round,
      totalRounds: HZ_ROUNDS,
      isFinal: hz.round === HZ_ROUNDS,
      tutorial: room.phase === 'hzIntro' ? room.tutorial : undefined,
      minPlayers: HZ_MIN_PLAYERS,
      maxPlayers: HZ_MAX_PLAYERS,
      maxAnswer: HZ_MAX_ANSWER,
      avatars: this.avatars,
      hostConnected: room.hostSockets.size > 0,
      players: room.players.map((p) => {
        const tasks = writing ? this.tasksFor(room, p.id) : null;
        return {
          id: p.id,
          name: p.name,
          avatar: p.avatar,
          score: p.score,
          connected: p.connected,
          done: tasks ? tasks.filter((t) => t.answer).length : undefined,
          tasks: tasks ? tasks.length : undefined,
        };
      }),
    };
    if (writing) {
      const all = room.players.flatMap((p) => this.tasksFor(room, p.id));
      state.writing = {
        submittedCount: all.filter((t) => t.answer).length,
        total: all.length,
        sharedPrompt: hz.round === HZ_ROUNDS ? hz.final.prompt.text : null,
      };
    }
    if (room.phase === 'hzBattle' || room.phase === 'hzBattleResult') {
      const mi = hz.order[hz.index];
      const m = hz.matchups[mi];
      state.battle = {
        index: hz.index,
        total: hz.order.length,
        prompt: m.prompt.text,
        a: hz.answers.get(`${mi}:${m.a}`)?.text ?? '',
        b: hz.answers.get(`${mi}:${m.b}`)?.text ?? '',
        threePlayer: this.threePlayer(room),
      };
      if (room.phase === 'hzBattle') {
        state.battle.votedCount = hz.votes.size;
        state.battle.eligibleCount = room.players.filter((p) => p.connected && this.canVote(room, p.id)).length;
      }
    }
    if (room.phase === 'hzBattleResult') state.result = hz.result;
    if (room.phase === 'hzFinalVote') {
      const f = hz.final;
      state.finalVote = {
        prompt: f.prompt.text,
        entries: f.entries.map((e) => ({ key: e.key, text: f.answers.get(e.playerId)?.text ?? '' })),
        votedCount: f.ballots.size,
        eligibleCount: room.players.filter((p) => p.connected).length,
      };
    }
    if (room.phase === 'hzFinalResult') state.finalResult = hz.final.result;
    if (room.phase === 'hzScores' || room.phase === 'gameover' || room.phase === 'hzFinalResult') state.roundDeltas = hz.roundDeltas;
    if (room.phase === 'gameover') state.awards = room.awards;
    return state;
  }

  privateState(room, player) {
    const hz = room.hz;
    const me = { id: player.id };
    if (room.phase === 'hzWriting') me.tasks = this.tasksFor(room, player.id);
    if (room.phase === 'hzBattle' || room.phase === 'hzBattleResult') {
      const m = this.currentMatchup(room);
      me.side = m.a === player.id ? 'a' : m.b === player.id ? 'b' : null;
      me.canVote = this.canVote(room, player.id);
      me.vote = room.phase === 'hzBattle' ? hz.votes.get(player.id) ?? null : null;
    }
    if (room.phase === 'hzBattleResult' && hz.result) {
      const r = hz.result;
      me.vote = r.a.voters.includes(player.id) ? 'a' : r.b.voters.includes(player.id) ? 'b' : null;
      me.chaser = room.drinking && r.drinkerIds.includes(player.id);
    }
    if (room.phase === 'hzFinalVote') {
      me.ownEntry = hz.final.entries.find((e) => e.playerId === player.id)?.key ?? null;
      const b = hz.final.ballots.get(player.id);
      me.ballot = b ? {
        first: hz.final.entries.find((e) => e.playerId === b.first)?.key,
        second: hz.final.entries.find((e) => e.playerId === b.second)?.key,
      } : null;
    }
    if (room.phase === 'hzFinalResult' && hz.final.result) {
      me.chaser = room.drinking && hz.final.result.lastIds.includes(player.id);
    }
    return me;
  }
}
