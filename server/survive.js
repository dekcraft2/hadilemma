// "איך יוצאים מזה?" — game flow. Runs on the shared GameManager rooms, sockets, lobby and QR join;
// GameManager hands a room over to this engine only when room.game === 'survive'.
import crypto from 'node:crypto';
import { APP_VERSION } from '../shared/version.js';
import { SITUATIONS, BONUS_SITUATIONS } from './survivePrompts.js';
import { TIERS, TAILORED_BONUS, autoCycles, scoreEscape, tallyMatch } from './surviveScoring.js';

const SCALE = Number(process.env.TIME_SCALE || 1);
export const SV_MIN_PLAYERS = 3;
export const SV_MAX_PLAYERS = 10;
export const SV_MAX_ANSWER = 140;
export const SV_MAX_SITUATION = 120;

export const SV_DURATIONS = {
  svCycle: 4500 * SCALE, // "סבב 2" banner
  svCompose: 60000 * SCALE, // optional: every player writes one situation
  svMatch: 25000 * SCALE, // who is most likely to end up in this situation?
  svRunoff: 15000 * SCALE, // "סיבוב הכרעה!" between the tied players
  svWheel: 6000 * SCALE, // "גלגל המזל!": 5s spin + a beat on the winner
  svAssigned: 6000 * SCALE, // who got it (+400 "תפור עליך")
  svBonus: 7000 * SCALE, // the last player gets the bonus situation automatically
  svWriting: 60000 * SCALE, // escape plans
  svPresent: 10000 * SCALE, // step 1: name + situation, time to read it out loud (host can click to go on)
  svRate: 25000 * SCALE, // step 2: the solution + 5-tier vote
  svResult: 13000 * SCALE, // average + who voted what
  svScores: 10000 * SCALE, // standings between cycles
};

// Intro slides (the host can skip): 7.5–8s each so the room can read along.
// "compose" only with player-written situations, "chaser" only in drinking mode.
export const SV_TUTORIAL_MS = { hello: 7500, compose: 7500, match: 8000, write: 7500, rate: 7500, chaser: 7500, go: 4500 };
export const svTutorialScenes = (room) => [
  'hello',
  ...(room.customSituations ? ['compose'] : []),
  'match', 'write', 'rate',
  ...(room.drinking ? ['chaser'] : []),
  'go',
].map((key) => ({ key, ms: SV_TUTORIAL_MS[key] }));

const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const freshStats = () => ({ votesReceived: 0, tailored: 0, escapes: [], deadVotes: 0, chasers: 0 });

const freshRound = () => ({
  cycle: 0,
  totalCycles: 1,
  pool: [], // players still without a situation in this cycle
  number: 0, // situation number within the cycle
  situation: null, // { id, text, by? } currently being matched
  composed: new Map(), // playerId -> situation text (player-written mode)
  deck: [], // this cycle's situations in order (player-written mode)
  candidates: [], // who can be voted for right now (the pool, or the tied players in a runoff)
  votes: new Map(), // voterId -> targetId
  mainTally: null,
  runoffTally: null,
  wheel: null, // { candidateIds, winnerId, reason }
  assigned: null, // the last assignment, for the reveal screen
  assignments: new Map(), // playerId -> { situation, how, bonus }
  order: [], // assignment order = presentation order
  answers: new Map(), // playerId -> escape plan
  queue: [],
  index: 0,
  ratings: new Map(), // voterId -> tier key
  result: null,
  cycleDeltas: {},
  skipped: [],
});

export class SurviveEngine {
  constructor(manager, avatars) {
    this.m = manager;
    this.avatars = avatars;
  }

  initRoom(room) {
    room.cycles = null; // null = automatic by player count
    room.customSituations = false; // "סיטואציות מהשחקנים": every player writes one situation first
    room.svUsed = new Set();
    room.sv = freshRound();
  }

  // ───────────────────────── sockets ─────────────────────────

  register(socket, { safe, fail, hostOnly }) {
    const mine = () => {
      const c = this.m.ctx(socket);
      if (!c.room || c.room.game !== 'survive') fail('אין משחק פעיל');
      return c;
    };

    socket.on('sv:vote', safe(({ targetId }) => {
      const { room, player } = mine();
      if (!player || !['svMatch', 'svRunoff'].includes(room.phase)) fail('ההצבעה סגורה');
      if (!room.sv.candidates.includes(targetId)) fail('אי אפשר להצביע למי שכבר קיבל/ה סיטואציה');
      if (room.sv.votes.has(player.id)) fail('כבר הצבעת');
      room.sv.votes.set(player.id, targetId);
      this.m.broadcast(room);
      this.checkEarlyAdvance(room);
    }));

    socket.on('sv:submit', safe(({ text }) => {
      const { room, player } = mine();
      if (!player || room.phase !== 'svWriting') fail('זה לא הזמן לכתוב');
      if (!room.sv.assignments.has(player.id)) fail('אין לך סיטואציה בסבב הזה');
      if (room.sv.answers.has(player.id)) fail('כבר שלחת');
      const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, SV_MAX_ANSWER);
      if (!clean) fail('כתבו משהו קודם');
      room.sv.answers.set(player.id, clean);
      this.m.broadcast(room);
      this.checkEarlyAdvance(room);
    }));

    socket.on('sv:rate', safe(({ tier }) => {
      const { room, player } = mine();
      if (!player || room.phase !== 'svRate') fail('הדירוג סגור');
      if (!TIERS.some((t) => t.key === tier)) fail('דירוג לא חוקי');
      if (room.sv.queue[room.sv.index] === player.id) fail('על הבריחה שלך לא מדרגים');
      if (room.sv.ratings.has(player.id)) fail('כבר דירגת');
      room.sv.ratings.set(player.id, tier);
      this.m.broadcast(room);
      this.checkEarlyAdvance(room);
    }));

    socket.on('sv:compose', safe(({ text }) => {
      const { room, player } = mine();
      if (!player || room.phase !== 'svCompose') fail('זה לא הזמן לכתוב סיטואציה');
      if (room.sv.composed.has(player.id)) fail('כבר שלחת');
      const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, SV_MAX_SITUATION);
      if (!clean) fail('כתבו משהו קודם');
      room.sv.composed.set(player.id, clean);
      this.m.broadcast(room);
      this.checkEarlyAdvance(room);
    }));

    socket.on('host:setCustomSituations', hostOnly((room, { on }) => {
      if (room.game !== 'survive') fail('לא במשחק הזה');
      if (room.phase !== 'lobby') fail('אפשר לשנות רק לפני שמתחילים');
      room.customSituations = !!on;
      this.m.broadcast(room);
    }));

    socket.on('host:setCycles', hostOnly((room, { cycles }) => {
      if (room.game !== 'survive') fail('לא במשחק הזה');
      if (room.phase !== 'lobby') fail('אפשר לשנות רק לפני שמתחילים');
      if (cycles !== null && cycles !== 1 && cycles !== 2) fail('אפשר 1 או 2 סבבים');
      room.cycles = cycles;
      this.m.broadcast(room);
    }));
  }

  // ───────────────────────── flow ─────────────────────────

  setPhase(room, phase, duration) {
    clearTimeout(room.timer);
    room.phase = phase;
    const d = duration ?? SV_DURATIONS[phase] ?? null;
    room.phaseDuration = d;
    room.phaseEndsAt = d ? Date.now() + d : null;
    if (d) room.timer = setTimeout(() => this.advance(room), d);
    this.m.broadcast(room);
  }

  startGame(room) {
    const active = room.players.filter((p) => p.connected);
    if (active.length < SV_MIN_PLAYERS) throw new Error(`צריך לפחות ${SV_MIN_PLAYERS} שחקנים`);
    room.players = active;
    for (const p of room.players) { p.score = 0; p.stats = freshStats(); }
    room.awards = null;
    room.sv = freshRound();
    room.sv.totalCycles = room.cycles ?? autoCycles(room.players.length);
    room.tutorial = svTutorialScenes(room);
    this.setPhase(room, 'svIntro', room.tutorial.reduce((a, t) => a + t.ms, 0) * SCALE);
  }

  playAgain(room) {
    clearTimeout(room.timer);
    room.players = room.players.filter((p) => p.connected);
    for (const p of room.players) { p.score = 0; p.stats = freshStats(); }
    Object.assign(room, { phase: 'lobby', phaseEndsAt: null, phaseDuration: null, awards: null, sv: freshRound() });
    this.m.broadcast(room);
  }

  advance(room) {
    if (!this.m.rooms.has(room.code)) return;
    const sv = room.sv;
    switch (room.phase) {
      case 'svIntro': return this.startCycle(room);
      case 'svCycle': return this.beginMatching(room);
      case 'svCompose': return this.buildDeck(room);
      case 'svMatch': return this.resolveMatch(room);
      case 'svRunoff': return this.resolveRunoff(room);
      case 'svWheel': return this.assign(room, sv.wheel.winnerId, 'wheel');
      case 'svAssigned': return this.nextSituation(room);
      case 'svBonus': return this.startWriting(room);
      case 'svWriting': return this.startPresentations(room);
      case 'svPresent': return this.setPhase(room, 'svRate');
      case 'svRate': return this.rateResult(room);
      case 'svResult':
        sv.index += 1;
        if (sv.index < sv.queue.length) return this.startPresent(room);
        return this.endCycle(room);
      case 'svScores': return this.startCycle(room);
      default:
    }
  }

  checkEarlyAdvance(room) {
    if (room.pendingAdvance) return;
    const sv = room.sv;
    const live = room.players.filter((p) => p.connected);
    let done = false;
    if (room.phase === 'svCompose') {
      done = sv.composed.size > 0 && live.every((p) => sv.composed.has(p.id));
    } else if (room.phase === 'svMatch' || room.phase === 'svRunoff') {
      done = sv.votes.size > 0 && live.every((p) => sv.votes.has(p.id));
    } else if (room.phase === 'svWriting') {
      done = sv.answers.size > 0 && live.every((p) => !sv.assignments.has(p.id) || sv.answers.has(p.id));
    } else if (room.phase === 'svRate') {
      const subject = sv.queue[sv.index];
      done = sv.ratings.size > 0 && live.every((p) => p.id === subject || sv.ratings.has(p.id));
    }
    if (!done) return;
    const key = `${room.phase}-${sv.cycle}-${sv.number}-${sv.index}`;
    room.pendingAdvance = setTimeout(() => {
      room.pendingAdvance = null;
      if (`${room.phase}-${sv.cycle}-${sv.number}-${sv.index}` === key && room.sv === sv) this.advance(room);
    }, 900);
  }

  pick(room, list) {
    let free = list.filter((s) => !room.svUsed.has(s.id));
    if (free.length === 0) {
      for (const s of list) room.svUsed.delete(s.id);
      free = list;
    }
    const s = free[crypto.randomInt(free.length)];
    room.svUsed.add(s.id);
    return s;
  }

  startCycle(room) {
    const sv = room.sv;
    sv.cycle += 1;
    sv.pool = shuffle(room.players.map((p) => p.id));
    sv.number = 0;
    sv.assignments = new Map();
    sv.order = [];
    sv.answers = new Map();
    sv.queue = [];
    sv.index = 0;
    sv.cycleDeltas = {};
    sv.skipped = [];
    sv.composed = new Map();
    sv.deck = [];
    if (sv.cycle > 1) return this.setPhase(room, 'svCycle');
    return this.beginMatching(room);
  }

  /** Player-written mode starts every cycle with everyone writing one situation (Phase 0). */
  beginMatching(room) {
    if (room.customSituations) return this.setPhase(room, 'svCompose');
    return this.nextSituation(room);
  }

  /** One situation per player: theirs, or a built-in one for anyone who missed the deadline. */
  buildDeck(room) {
    const sv = room.sv;
    const deck = room.players.map((p, i) => (sv.composed.has(p.id)
      ? { id: `p${sv.cycle}-${i}`, text: sv.composed.get(p.id), by: p.id }
      : { ...this.pick(room, SITUATIONS), fallback: true }));
    sv.deck = shuffle(deck);
    return this.nextSituation(room);
  }

  nextSituation(room) {
    const sv = room.sv;
    if (sv.pool.length === 0) return this.startWriting(room);
    sv.number += 1;
    sv.votes = new Map();
    sv.mainTally = null;
    sv.runoffTally = null;
    sv.wheel = null;
    const custom = room.customSituations && sv.deck.length > 0;
    if (sv.pool.length === 1) {
      // Last one standing: no vote. Built-in mode: a bonus situation. Player-written mode: the last one left.
      if (custom) {
        sv.situation = sv.deck.shift();
        return this.assign(room, sv.pool[0], 'last');
      }
      sv.situation = this.pick(room, BONUS_SITUATIONS);
      return this.assign(room, sv.pool[0], 'bonus');
    }
    sv.situation = custom ? sv.deck.shift() : this.pick(room, SITUATIONS);
    sv.candidates = [...sv.pool];
    this.setPhase(room, 'svMatch');
  }

  votesObject(room) {
    const ids = new Set(room.players.map((p) => p.id));
    return Object.fromEntries([...room.sv.votes].filter(([voter]) => ids.has(voter)));
  }

  resolveMatch(room) {
    const sv = room.sv;
    const t = tallyMatch(this.votesObject(room), sv.candidates);
    sv.mainTally = t;
    for (const [id, n] of Object.entries(t.counts)) {
      const p = room.players.find((x) => x.id === id);
      if (p) p.stats.votesReceived += n;
    }
    if (t.outcome === 'unanimous') return this.assign(room, t.topIds[0], 'unanimous');
    if (t.outcome === 'single') return this.assign(room, t.topIds[0], 'majority');
    if (t.outcome === 'runoff') {
      sv.candidates = t.topIds;
      sv.votes = new Map();
      return this.setPhase(room, 'svRunoff');
    }
    return this.spin(room, t.topIds, t.noVotes ? 'novotes' : 'tie');
  }

  resolveRunoff(room) {
    const sv = room.sv;
    const t = tallyMatch(this.votesObject(room), sv.candidates);
    sv.runoffTally = t;
    if (t.topIds.length === 1) return this.assign(room, t.topIds[0], 'runoff');
    return this.spin(room, t.topIds, t.noVotes ? 'novotes' : 'runoffTie');
  }

  spin(room, ids, reason) {
    room.sv.wheel = { candidateIds: [...ids], winnerId: ids[crypto.randomInt(ids.length)], reason };
    this.setPhase(room, 'svWheel');
  }

  addPoints(room, id, pts) {
    const p = room.players.find((x) => x.id === id);
    if (!p || !pts) return;
    p.score += pts;
    room.sv.cycleDeltas[id] = (room.sv.cycleDeltas[id] || 0) + pts;
  }

  assign(room, playerId, how) {
    const sv = room.sv;
    const bonus = how === 'unanimous' ? TAILORED_BONUS : 0;
    if (bonus) {
      this.addPoints(room, playerId, bonus);
      const p = room.players.find((x) => x.id === playerId);
      if (p) p.stats.tailored += 1;
    }
    sv.assignments.set(playerId, { situation: sv.situation, how, bonus });
    sv.order.push(playerId);
    sv.pool = sv.pool.filter((id) => id !== playerId);
    sv.candidates = [];
    sv.assigned = {
      playerId,
      situation: sv.situation.text,
      fromPlayers: !!sv.situation.by,
      how,
      bonus,
      mainTally: sv.mainTally,
      runoffTally: sv.runoffTally,
      wheel: sv.wheel,
    };
    this.setPhase(room, how === 'bonus' || how === 'last' ? 'svBonus' : 'svAssigned');
  }

  startWriting(room) {
    room.sv.answers = new Map();
    this.setPhase(room, 'svWriting');
  }

  startPresentations(room) {
    const sv = room.sv;
    sv.skipped = sv.order.filter((id) => !sv.answers.has(id));
    sv.queue = sv.order.filter((id) => sv.answers.has(id));
    sv.index = 0;
    if (sv.queue.length === 0) return this.endCycle(room);
    return this.startPresent(room);
  }

  startPresent(room) {
    room.sv.ratings = new Map();
    room.sv.result = null;
    this.setPhase(room, 'svPresent');
  }

  rateResult(room) {
    const sv = room.sv;
    const subjectId = sv.queue[sv.index];
    const subject = room.players.find((p) => p.id === subjectId);
    const ids = new Set(room.players.map((p) => p.id));
    const ratings = Object.fromEntries([...sv.ratings].filter(([id]) => ids.has(id) && id !== subjectId));
    const s = scoreEscape(ratings);
    this.addPoints(room, subjectId, s.score);
    if (subject && !s.noVotes) {
      subject.stats.escapes.push(s.score);
      subject.stats.deadVotes += s.deadVotes;
      if (s.dead && room.drinking) subject.stats.chasers += 1;
    }
    const name = subject?.name ?? '?';
    sv.result = {
      playerId: subjectId,
      situation: sv.assignments.get(subjectId)?.situation.text ?? '',
      answer: sv.answers.get(subjectId) ?? '',
      byTier: s.byTier,
      voterCount: s.voterCount,
      score: s.score,
      tier: s.tier,
      dead: s.dead,
      noVotes: s.noVotes,
      drinkMessage: s.dead ? `${name} מת בסיטואציה — מרים/ה צ'ייסר!` : null,
    };
    this.setPhase(room, 'svResult');
  }

  endCycle(room) {
    if (room.sv.cycle < room.sv.totalCycles) return this.setPhase(room, 'svScores');
    room.awards = this.computeAwards(room);
    return this.setPhase(room, 'gameover');
  }

  computeAwards(room) {
    const ps = room.players;
    const avg = (p) => (p.stats.escapes.length ? Math.round(p.stats.escapes.reduce((a, b) => a + b, 0) / p.stats.escapes.length) : null);
    const best = (score, filter) => {
      const pool = ps.filter(filter);
      if (!pool.length) return null;
      return pool.reduce((a, b) => (score(b) > score(a) ? b : a));
    };
    const awards = [];
    const survivor = best((p) => avg(p), (p) => avg(p) !== null);
    if (survivor) awards.push({ key: 'survivor', icon: '🦸', title: 'שורד על', playerId: survivor.id, detail: `ממוצע ${avg(survivor).toLocaleString('he-IL')} נק׳ לבריחה` });
    const magnet = best((p) => p.stats.votesReceived * 100 + p.stats.tailored, (p) => p.stats.votesReceived > 0);
    if (magnet) {
      awards.push({
        key: 'magnet', icon: '🧲', title: 'תפור לצרות', playerId: magnet.id,
        detail: `${magnet.stats.votesReceived} קולות בשלב "למי זה יקרה?"${magnet.stats.tailored ? ` · ${magnet.stats.tailored}× תפור עליך` : ''}`,
      });
    }
    const goner = best((p) => p.stats.deadVotes * 10000 - (avg(p) ?? 0), (p) => avg(p) !== null);
    if (goner) {
      awards.push({
        key: 'goner', icon: '⚰️', title: 'הלך עליו', playerId: goner.id,
        detail: goner.stats.deadVotes ? `${goner.stats.deadVotes} הצבעות "מת"` : `הממוצע הכי נמוך: ${avg(goner)}`,
      });
    }
    return awards;
  }

  // ───────────────────────── state ─────────────────────────

  publicState(room) {
    const sv = room.sv;
    const connected = room.players.filter((p) => p.connected).length;
    const state = {
      version: APP_VERSION,
      game: 'survive',
      code: room.code,
      phase: room.phase,
      phaseEndsAt: room.phaseEndsAt,
      phaseDuration: room.phaseDuration,
      serverNow: Date.now(),
      drinking: room.drinking,
      cycles: room.cycles,
      customSituations: room.customSituations,
      maxSituation: SV_MAX_SITUATION,
      autoCycles: autoCycles(connected),
      cycle: sv.cycle,
      totalCycles: room.phase === 'lobby' ? (room.cycles ?? autoCycles(connected)) : sv.totalCycles,
      tutorial: room.phase === 'svIntro' ? room.tutorial : undefined,
      tiers: TIERS,
      minPlayers: SV_MIN_PLAYERS,
      maxPlayers: SV_MAX_PLAYERS,
      maxAnswer: SV_MAX_ANSWER,
      avatars: this.avatars,
      hostConnected: room.hostSockets.size > 0,
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        score: p.score,
        connected: p.connected,
        submitted: room.phase === 'svWriting' ? sv.answers.has(p.id) : room.phase === 'svCompose' ? sv.composed.has(p.id) : undefined,
      })),
    };
    if (['svMatch', 'svRunoff', 'svWheel', 'svAssigned', 'svBonus'].includes(room.phase)) {
      state.match = {
        number: sv.number,
        total: room.players.length,
        situation: sv.situation?.text ?? '',
        fromPlayers: !!sv.situation?.by,
        candidates: sv.candidates,
        pool: sv.pool,
        assignedIds: sv.order,
      };
    }
    if (room.phase === 'svMatch' || room.phase === 'svRunoff') {
      state.match.votedCount = sv.votes.size;
      state.match.eligibleCount = room.players.filter((p) => p.connected).length;
      if (room.phase === 'svRunoff') state.match.mainCounts = sv.mainTally?.counts;
    }
    if (room.phase === 'svWheel') state.wheel = sv.wheel;
    if (room.phase === 'svAssigned' || room.phase === 'svBonus') state.assigned = sv.assigned;
    if (['svWriting', 'svPresent', 'svRate', 'svResult', 'svScores', 'gameover'].includes(room.phase)) {
      state.assignments = sv.order.map((id) => ({ playerId: id, situation: sv.assignments.get(id)?.situation.text ?? '', how: sv.assignments.get(id)?.how }));
    }
    if (room.phase === 'svWriting') state.writing = { submittedCount: sv.answers.size, total: sv.assignments.size };
    if (room.phase === 'svCompose') state.compose = { submittedCount: sv.composed.size, total: room.players.length };
    if (['svPresent', 'svRate', 'svResult'].includes(room.phase)) {
      const id = sv.queue[sv.index];
      state.escape = {
        index: sv.index,
        total: sv.queue.length,
        playerId: id,
        situation: sv.assignments.get(id)?.situation.text ?? '',
        // The solution stays hidden until step 2.
        answer: room.phase === 'svPresent' ? null : sv.answers.get(id) ?? '',
      };
    }
    if (room.phase === 'svRate') {
      const subject = sv.queue[sv.index];
      state.rating = { votedCount: sv.ratings.size, eligibleCount: room.players.filter((p) => p.connected && p.id !== subject).length };
    }
    if (room.phase === 'svResult') state.result = sv.result;
    if (room.phase === 'svScores' || room.phase === 'gameover') {
      state.roundDeltas = sv.cycleDeltas;
      state.skipped = sv.skipped;
    }
    if (room.phase === 'gameover') state.awards = room.awards;
    return state;
  }

  privateState(room, player) {
    const sv = room.sv;
    const me = { id: player.id };
    if (room.phase === 'svCompose') me.composed = sv.composed.get(player.id) ?? null;
    if (room.phase === 'svMatch' || room.phase === 'svRunoff') me.vote = sv.votes.get(player.id) ?? null;
    if (room.phase === 'svWriting') {
      const a = sv.assignments.get(player.id);
      me.situation = a?.situation.text ?? null;
      me.isBonus = a?.how === 'bonus';
      me.submitted = sv.answers.has(player.id);
      me.answer = sv.answers.get(player.id) ?? null;
    }
    if (['svPresent', 'svRate', 'svResult'].includes(room.phase)) me.isSubject = sv.queue[sv.index] === player.id;
    if (room.phase === 'svRate') me.rating = sv.ratings.get(player.id) ?? null;
    if (room.phase === 'svResult' && sv.result) {
      const r = sv.result;
      me.rating = Object.entries(r.byTier).find(([, ids]) => ids.includes(player.id))?.[0] ?? null;
      me.chaser = room.drinking && r.dead && r.playerId === player.id;
    }
    return me;
  }
}
