import crypto from 'node:crypto';
import { scoreDilemma, scoreGuesses } from './scoring.js';
import { MODES } from './prompts.js';
import { APP_VERSION } from '../shared/version.js';
import { SurviveEngine } from './survive.js';
import { HanfatzaEngine } from './hanfatza.js';

export const TOTAL_ROUNDS = 3;
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 10;
export const MAX_ANSWER = 90;
export const MAX_NAME = 14;

// Phase durations in ms. TIME_SCALE lets automated tests run a full game quickly.
const SCALE = Number(process.env.TIME_SCALE || 1);
export const DURATIONS = {
  roundIntro: 4500 * SCALE,
  writing: 60000 * SCALE,
  voting: 60000 * SCALE,
  reveal: 13000 * SCALE,
  scores: 10000 * SCALE,
};
// Intro tutorial: one slide per rule, slow enough to read out loud (7.5s per rule slide).
// Optional slides follow the lobby toggles: ~32s with both off, ~39s with one, ~47s with both on.
export const TUTORIAL_MS = { hello: 4500, goal: 7500, vote: 7500, score: 7500, guess: 7500, chaser: 7500, go: 4500 };
export const tutorialScenes = (settings) => [
  'hello', 'goal', 'vote', 'score',
  ...(settings.secretAuthor ? ['guess'] : []),
  ...(settings.drinking ? ['chaser'] : []),
  'go',
].map((key) => ({ key, ms: TUTORIAL_MS[key] }));

export const AVATARS = ['🦊', '🐙', '🦄', '🐸', '🐼', '🦁', '🐵', '🐯', '🐨', '🐧', '🦖', '👽', '🤖', '👻', '🍕', '🌵', '🔥', '🍉'];

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I / O to avoid confusion with 1 / 0
const ROOM_TTL_MS = 3 * 60 * 60 * 1000; // idle rooms are removed after 3 hours

const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const freshStats = () => ({
  authorPoints: 0, maxSplits: 0, fails: 0,
  agrees: 0, disagrees: 0, majority: 0, minority: 0,
  chasers: 0, correctGuesses: 0, pokerFaces: 0,
});

export class GameManager {
  constructor(io) {
    this.io = io;
    this.rooms = new Map();
    this.sockets = new Map(); // socket.id -> { code, role: 'host'|'player', playerId? }
    this.survive = new SurviveEngine(this, AVATARS); // second game: "איך יוצאים מזה?"
    this.hanfatza = new HanfatzaEngine(this, AVATARS); // third game: "הנפצה"
    setInterval(() => this.cleanup(), 60 * 1000).unref();
  }

  // ───────────────────────── rooms & sessions ─────────────────────────

  newCode() {
    for (let tries = 0; tries < 1000; tries++) {
      let code = '';
      for (let i = 0; i < 4; i++) code += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('no free room codes');
  }

  createRoom(socket, game) {
    const code = this.newCode();
    const room = {
      code,
      game: ['survive', 'hanfatza'].includes(game) ? game : 'dilemma',
      hostToken: crypto.randomUUID(),
      hostSockets: new Set(),
      lastActive: Date.now(),
      drinking: true,
      secretAuthor: true,
      mode: 'classic',
      players: [],
      phase: 'lobby',
      round: 0,
      phaseEndsAt: null,
      phaseDuration: null,
      timer: null,
      usedPrompts: new Set(),
      assignments: new Map(), // playerId -> prompt
      answers: new Map(), // playerId -> text
      queue: [], // authorIds in voting order for the current round
      index: 0,
      votes: new Map(), // voterId -> 'agree' | 'disagree'
      guesses: new Map(), // voterId -> guessed author id (secret-author mode)
      result: null,
      roundDeltas: {},
      skipped: [],
      awards: null,
    };
    if (room.game === 'survive') this.survive.initRoom(room);
    if (room.game === 'hanfatza') this.hanfatza.initRoom(room);
    this.rooms.set(code, room);
    this.attachHost(socket, room);
    return room;
  }

  attachHost(socket, room) {
    this.detach(socket);
    room.hostSockets.add(socket.id);
    this.sockets.set(socket.id, { code: room.code, role: 'host' });
    socket.join(room.code);
    room.lastActive = Date.now();
    this.broadcast(room);
  }

  attachPlayer(socket, room, player) {
    this.detach(socket);
    player.sockets.add(socket.id);
    player.connected = true;
    this.sockets.set(socket.id, { code: room.code, role: 'player', playerId: player.id });
    socket.join(room.code);
    room.lastActive = Date.now();
    this.broadcast(room);
  }

  detach(socket) {
    const info = this.sockets.get(socket.id);
    if (!info) return;
    this.sockets.delete(socket.id);
    const room = this.rooms.get(info.code);
    if (!room) return;
    socket.leave(room.code);
    if (info.role === 'host') {
      room.hostSockets.delete(socket.id);
    } else {
      const p = room.players.find((x) => x.id === info.playerId);
      if (p) {
        p.sockets.delete(socket.id);
        p.connected = p.sockets.size > 0;
      }
    }
    this.broadcast(room);
    // A player dropping out might be the last one everyone was waiting for.
    this.checkEarlyAdvance(room);
  }

  ctx(socket) {
    const info = this.sockets.get(socket.id);
    if (!info) return {};
    const room = this.rooms.get(info.code);
    if (!room) return {};
    room.lastActive = Date.now();
    const player = info.playerId ? room.players.find((p) => p.id === info.playerId) : null;
    return { info, room, player, isHost: info.role === 'host' };
  }

  cleanup() {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      const anyone = room.hostSockets.size > 0 || room.players.some((p) => p.connected);
      if (!anyone && now - room.lastActive > ROOM_TTL_MS) {
        clearTimeout(room.timer);
        this.rooms.delete(code);
      }
    }
  }

  // ───────────────────────── socket handlers ─────────────────────────

  register(socket) {
    const safe = (fn) => (...args) => {
      const cb = typeof args[args.length - 1] === 'function' ? args.pop() : () => {};
      try {
        const res = fn(args[0] ?? {});
        cb(res ?? { ok: true });
      } catch (err) {
        cb({ ok: false, error: err.message || 'שגיאה' });
      }
    };
    const fail = (msg) => { throw new Error(msg); };

    socket.on('host:create', safe(({ game }) => {
      const room = this.createRoom(socket, game);
      return { ok: true, code: room.code, hostToken: room.hostToken };
    }));

    socket.on('host:resume', safe(({ code, hostToken }) => {
      const room = this.rooms.get(String(code || '').toUpperCase());
      if (!room || room.hostToken !== hostToken) fail('החדר כבר לא קיים');
      this.attachHost(socket, room);
      return { ok: true, code: room.code };
    }));

    socket.on('player:join', safe(({ code, name, avatar }) => {
      const room = this.rooms.get(String(code || '').trim().toUpperCase());
      if (!room) fail('לא מצאנו חדר עם הקוד הזה');
      if (room.phase !== 'lobby') fail('המשחק כבר התחיל. חכו לסיבוב הבא');
      if (room.players.length >= MAX_PLAYERS) fail(`החדר מלא (${MAX_PLAYERS} שחקנים מקסימום)`);
      const cleanName = String(name || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
      if (!cleanName) fail('צריך כינוי');
      if (room.players.some((p) => p.name === cleanName)) fail('הכינוי הזה תפוס');
      const taken = new Set(room.players.map((p) => p.avatar));
      let av = AVATARS.includes(avatar) && !taken.has(avatar) ? avatar : AVATARS.find((a) => !taken.has(a));
      const player = {
        id: crypto.randomUUID(),
        name: cleanName,
        avatar: av,
        score: 0,
        stats: freshStats(),
        connected: true,
        sockets: new Set(),
        joinedAt: Date.now(),
      };
      room.players.push(player);
      this.attachPlayer(socket, room, player);
      return { ok: true, code: room.code, playerId: player.id };
    }));

    socket.on('player:resume', safe(({ code, playerId }) => {
      const room = this.rooms.get(String(code || '').toUpperCase());
      const player = room?.players.find((p) => p.id === playerId);
      if (!room || !player) fail('החיבור לחדר אבד');
      this.attachPlayer(socket, room, player);
      return { ok: true, code: room.code };
    }));

    socket.on('player:update', safe(({ avatar }) => {
      const { room, player } = this.ctx(socket);
      if (!player || room.phase !== 'lobby') fail('אי אפשר עכשיו');
      if (!AVATARS.includes(avatar)) fail('אווטאר לא חוקי');
      if (room.players.some((p) => p.avatar === avatar && p.id !== player.id)) fail('האווטאר הזה תפוס');
      player.avatar = avatar;
      this.broadcast(room);
    }));

    socket.on('player:leave', safe(() => {
      const { room, player } = this.ctx(socket);
      if (!player) return;
      if (room.phase === 'lobby') this.removePlayer(room, player.id);
      else this.detach(socket);
    }));

    socket.on('player:submit', safe(({ text }) => {
      const { room, player } = this.ctx(socket);
      if (!player || room.phase !== 'writing') fail('זה לא הזמן לכתוב');
      if (!room.assignments.has(player.id)) fail('אין לך דילמה בסיבוב הזה');
      if (room.answers.has(player.id)) fail('כבר שלחת');
      const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_ANSWER);
      if (!clean) fail('כתבו משהו קודם');
      room.answers.set(player.id, clean);
      this.broadcast(room);
      this.checkEarlyAdvance(room);
    }));

    socket.on('player:vote', safe(({ choice, guess }) => {
      const { room, player } = this.ctx(socket);
      if (!player || room.phase !== 'voting') fail('ההצבעה סגורה');
      if (choice !== 'agree' && choice !== 'disagree') fail('הצבעה לא חוקית');
      if (room.queue[room.index] === player.id) fail('על הדילמה שלך לא מצביעים');
      if (room.votes.has(player.id)) fail('כבר הצבעת');
      if (room.secretAuthor) {
        if (!guess || guess === player.id || !room.players.some((p) => p.id === guess)) fail('בחרו מי לדעתכם כתב');
        room.guesses.set(player.id, guess);
      }
      room.votes.set(player.id, choice);
      this.broadcast(room);
      this.checkEarlyAdvance(room);
    }));

    // ── host controls ──
    const hostOnly = (fn) => safe((payload) => {
      const { room, isHost } = this.ctx(socket);
      if (!room || !isHost) fail('רק המארח יכול');
      return fn(room, payload);
    });

    socket.on('host:start', hostOnly((room) => {
      if (room.phase !== 'lobby') fail('המשחק כבר רץ');
      this.startGame(room);
    }));

    socket.on('host:next', hostOnly((room) => {
      if (room.phase === 'lobby') return this.startGame(room);
      if (room.phase === 'gameover') fail('המשחק נגמר');
      this.advance(room);
    }));

    socket.on('host:setDrinking', hostOnly((room, { on }) => {
      room.drinking = !!on;
      this.broadcast(room);
    }));

    socket.on('host:setMode', hostOnly((room, { mode }) => {
      if (room.phase !== 'lobby') fail('אפשר להחליף מצב רק לפני שמתחילים');
      if (!MODES[mode]) fail('מצב לא מוכר');
      room.mode = mode;
      this.broadcast(room);
    }));

    socket.on('host:setSecretAuthor', hostOnly((room, { on }) => {
      if (room.phase !== 'lobby') fail('אפשר לשנות את זה רק לפני שמתחילים');
      room.secretAuthor = !!on;
      this.broadcast(room);
    }));

    socket.on('host:kick', hostOnly((room, { playerId }) => {
      if (room.phase !== 'lobby') fail('אפשר להוציא שחקנים רק בלובי');
      this.removePlayer(room, playerId);
    }));

    socket.on('host:playAgain', hostOnly((room) => {
      if (room.game === 'survive') return this.survive.playAgain(room);
      if (room.game === 'hanfatza') return this.hanfatza.playAgain(room);
      clearTimeout(room.timer);
      // Drop players who left for good, keep everyone else with a clean slate.
      room.players = room.players.filter((p) => p.connected);
      for (const p of room.players) { p.score = 0; p.stats = freshStats(); }
      Object.assign(room, {
        phase: 'lobby', round: 0, phaseEndsAt: null, phaseDuration: null,
        assignments: new Map(), answers: new Map(), queue: [], index: 0,
        votes: new Map(), guesses: new Map(), result: null, roundDeltas: {}, skipped: [], awards: null,
      });
      this.broadcast(room);
    }));

    socket.on('host:close', hostOnly((room) => {
      clearTimeout(room.timer);
      this.io.to(room.code).emit('room:closed');
      for (const [sid, info] of this.sockets) if (info.code === room.code) this.sockets.delete(sid);
      this.rooms.delete(room.code);
    }));

    this.survive.register(socket, { safe, fail, hostOnly });
    this.hanfatza.register(socket, { safe, fail, hostOnly });

    socket.on('disconnect', () => this.detach(socket));
  }

  removePlayer(room, playerId) {
    const p = room.players.find((x) => x.id === playerId);
    if (!p) return;
    for (const sid of p.sockets) {
      this.sockets.delete(sid);
      const s = this.io.sockets.sockets.get(sid);
      if (s) { s.emit('room:kicked'); s.leave(room.code); }
    }
    room.players = room.players.filter((x) => x.id !== playerId);
    this.broadcast(room);
  }

  // ───────────────────────── game flow ─────────────────────────

  startGame(room) {
    if (room.game === 'survive') return this.survive.startGame(room);
    if (room.game === 'hanfatza') return this.hanfatza.startGame(room);
    const active = room.players.filter((p) => p.connected);
    if (active.length < MIN_PLAYERS) throw new Error(`צריך לפחות ${MIN_PLAYERS} שחקנים`);
    room.players = active; // anyone who left the lobby is out
    for (const p of room.players) { p.score = 0; p.stats = freshStats(); }
    room.round = 1;
    room.awards = null;
    room.tutorial = tutorialScenes(room);
    this.setPhase(room, 'tutorial');
  }

  setPhase(room, phase) {
    clearTimeout(room.timer);
    room.phase = phase;
    const d = phase === 'tutorial' ? room.tutorial.reduce((a, t) => a + t.ms, 0) * SCALE : DURATIONS[phase] ?? null;
    room.phaseDuration = d;
    room.phaseEndsAt = d ? Date.now() + d : null;
    if (d) room.timer = setTimeout(() => this.advance(room), d);
    this.broadcast(room);
  }

  advance(room) {
    if (!this.rooms.has(room.code)) return;
    if (room.game === 'survive') return this.survive.advance(room);
    if (room.game === 'hanfatza') return this.hanfatza.advance(room);
    switch (room.phase) {
      case 'tutorial': return this.setPhase(room, 'roundIntro');
      case 'roundIntro': return this.startWriting(room);
      case 'writing': return this.startVotingRound(room);
      case 'voting': return this.reveal(room);
      case 'reveal':
        room.index += 1;
        if (room.index < room.queue.length) return this.startVoting(room);
        return this.setPhase(room, 'scores');
      case 'scores':
        if (room.round < TOTAL_ROUNDS) {
          room.round += 1;
          return this.setPhase(room, 'roundIntro');
        }
        return this.endGame(room);
      default:
    }
  }

  /** Moves on early once everyone who can still act has acted. */
  checkEarlyAdvance(room) {
    if (room.game === 'survive') return this.survive.checkEarlyAdvance(room);
    if (room.game === 'hanfatza') return this.hanfatza.checkEarlyAdvance(room);
    if (room.pendingAdvance) return;
    let done = false;
    if (room.phase === 'writing') {
      const waiting = room.players.filter((p) => p.connected && room.assignments.has(p.id) && !room.answers.has(p.id));
      done = waiting.length === 0 && room.answers.size > 0;
    } else if (room.phase === 'voting') {
      const authorId = room.queue[room.index];
      const waiting = room.players.filter((p) => p.connected && p.id !== authorId && !room.votes.has(p.id));
      done = waiting.length === 0 && room.votes.size > 0;
    }
    if (!done) return;
    const phase = room.phase;
    const index = room.index;
    room.pendingAdvance = setTimeout(() => {
      room.pendingAdvance = null;
      if (room.phase === phase && room.index === index) this.advance(room);
    }, 900);
  }

  pickPrompt(room, pool) {
    let free = pool.filter((p) => !room.usedPrompts.has(p.id));
    if (free.length === 0) {
      for (const p of pool) room.usedPrompts.delete(p.id);
      free = pool;
    }
    const prompt = free[crypto.randomInt(free.length)];
    room.usedPrompts.add(prompt.id);
    return prompt;
  }

  startWriting(room) {
    room.assignments = new Map();
    room.answers = new Map();
    room.roundDeltas = {};
    room.skipped = [];
    if (room.round === TOTAL_ROUNDS) {
      const shared = this.pickPrompt(room, MODES[room.mode].finals);
      for (const p of room.players) room.assignments.set(p.id, shared);
    } else {
      for (const p of room.players) room.assignments.set(p.id, this.pickPrompt(room, MODES[room.mode].prompts));
    }
    this.setPhase(room, 'writing');
  }

  startVotingRound(room) {
    room.skipped = room.players.filter((p) => room.assignments.has(p.id) && !room.answers.has(p.id)).map((p) => p.id);
    room.queue = shuffle([...room.answers.keys()]);
    room.index = 0;
    if (room.queue.length === 0) return this.setPhase(room, 'scores');
    this.startVoting(room);
  }

  startVoting(room) {
    room.votes = new Map();
    room.guesses = new Map();
    room.result = null;
    this.setPhase(room, 'voting');
  }

  reveal(room) {
    const authorId = room.queue[room.index];
    const author = room.players.find((p) => p.id === authorId);
    const agreeIds = [];
    const disagreeIds = [];
    for (const [id, choice] of room.votes) {
      if (!room.players.some((p) => p.id === id)) continue;
      (choice === 'agree' ? agreeIds : disagreeIds).push(id);
    }
    const s = scoreDilemma({ agreeIds, disagreeIds, round: room.round, finalRound: TOTAL_ROUNDS });
    const authorName = author?.name ?? '?';

    // Points
    const add = (id, pts) => {
      const p = room.players.find((x) => x.id === id);
      if (!p || !pts) return;
      p.score += pts;
      room.roundDeltas[id] = (room.roundDeltas[id] || 0) + pts;
    };
    add(authorId, s.authorScore);
    for (const [id, pts] of Object.entries(s.voterPoints)) add(id, pts);

    // Stats for awards
    if (author) {
      author.stats.authorPoints += s.authorScore;
      if (s.isMaxSplit) author.stats.maxSplits += 1;
      if (s.outcome === 'fail') author.stats.fails += 1;
    }
    for (const id of agreeIds) { const p = room.players.find((x) => x.id === id); if (p) p.stats.agrees += 1; }
    for (const id of disagreeIds) { const p = room.players.find((x) => x.id === id); if (p) p.stats.disagrees += 1; }
    for (const id of s.majorityIds) { const p = room.players.find((x) => x.id === id); if (p) p.stats.majority += 1; }
    for (const id of s.minorityIds) { const p = room.players.find((x) => x.id === id); if (p) p.stats.minority += 1; }

    // Author guessing (secret-author mode)
    let g = { correctIds: [], guessPoints: {}, pokerFace: false, pokerFaceBonus: 0 };
    const guesses = {};
    if (room.secretAuthor) {
      for (const [id, guess] of room.guesses) if (room.votes.has(id)) guesses[id] = guess;
      g = scoreGuesses({ authorId, guesses, multiplier: s.multiplier });
      for (const [id, pts] of Object.entries(g.guessPoints)) {
        add(id, pts);
        const p = room.players.find((x) => x.id === id);
        if (p) p.stats.correctGuesses += 1;
      }
      if (g.pokerFace) {
        add(authorId, g.pokerFaceBonus);
        if (author) author.stats.pokerFaces += 1;
      }
    }

    // Drinking (chasers only): a perfect 50/50 split sends everyone but the author to a chaser.
    const drinkerIds = s.outcome === 'perfect' ? room.players.filter((p) => p.id !== authorId).map((p) => p.id) : [];
    const drinkMessage = drinkerIds.length ? `פיצול 50/50 מושלם! כולם מרימים צ'ייסר חוץ מ${authorName}!` : null;
    if (room.drinking) {
      for (const id of drinkerIds) {
        const p = room.players.find((x) => x.id === id);
        if (p) p.stats.chasers += 1;
      }
    }

    // Headline for non-drinking mode
    const headline = {
      perfect: 'פיצול מושלם! 🎯',
      fail: 'כולם באותו צד 😬',
      minority: 'הרוב קבע',
      novotes: 'אף אחד לא הצביע',
    }[s.outcome];

    room.result = {
      authorId,
      prompt: room.assignments.get(authorId)?.text ?? '',
      answer: room.answers.get(authorId) ?? '',
      agreeIds, disagreeIds,
      A: s.A, D: s.D, V: s.V,
      isMaxSplit: s.isMaxSplit,
      unanimous: s.unanimous,
      outcome: s.outcome,
      splitAccuracy: s.splitAccuracy,
      authorScore: s.authorScore,
      voterPoints: s.voterPoints,
      majorityIds: s.majorityIds,
      minorityIds: s.minorityIds,
      multiplier: s.multiplier,
      drinkerIds,
      drinkMessage,
      secretAuthor: room.secretAuthor,
      guesses,
      correctGuesserIds: g.correctIds,
      guessPoints: g.guessPoints,
      pokerFace: g.pokerFace,
      pokerFaceBonus: g.pokerFaceBonus,
      headline,
    };
    this.setPhase(room, 'reveal');
  }

  endGame(room) {
    room.awards = this.computeAwards(room);
    this.setPhase(room, 'gameover');
  }

  computeAwards(room) {
    const ps = room.players;
    const awards = [];
    const best = (score, filter = () => true) => {
      const pool = ps.filter(filter);
      if (!pool.length) return null;
      return pool.reduce((a, b) => (score(b) > score(a) ? b : a));
    };
    const splitKing = best((p) => p.stats.maxSplits * 10000 + p.stats.authorPoints);
    if (splitKing) awards.push({ key: 'splits', icon: '🎯', title: 'מלך הפיצולים', playerId: splitKing.id, detail: `${splitKing.stats.maxSplits} פיצולים מושלמים` });
    const ratio = (p, k) => p.stats[k] / Math.max(1, p.stats.agrees + p.stats.disagrees);
    const voted = (p) => p.stats.agrees + p.stats.disagrees > 0;
    const flowy = best((p) => ratio(p, 'agrees') * 1000 + p.stats.agrees, voted);
    if (flowy) awards.push({ key: 'flowy', icon: '🌊', title: 'הכי זורם', playerId: flowy.id, detail: `אמר "זורם" ב-${Math.round(ratio(flowy, 'agrees') * 100)}% מהמקרים` });
    const stubborn = best((p) => ratio(p, 'disagrees') * 1000 + p.stats.disagrees, voted);
    if (stubborn) awards.push({ key: 'stubborn', icon: '🧱', title: 'הכי עקשן', playerId: stubborn.id, detail: `חתך ב-${Math.round(ratio(stubborn, 'disagrees') * 100)}% מהמקרים` });
    const reader = best((p) => p.stats.majority, (p) => p.stats.majority > 0);
    if (reader) awards.push({ key: 'reader', icon: '🔮', title: 'קורא את החדר', playerId: reader.id, detail: `${reader.stats.majority} פעמים עם הרוב` });
    if (room.secretAuthor) {
      const detective = best((p) => p.stats.correctGuesses, (p) => p.stats.correctGuesses > 0);
      if (detective) awards.push({ key: 'detective', icon: '🕵️', title: 'הבלש', playerId: detective.id, detail: `זיהה את הכותב ${detective.stats.correctGuesses} פעמים` });
      const poker = best((p) => p.stats.pokerFaces, (p) => p.stats.pokerFaces > 0);
      if (poker) awards.push({ key: 'poker', icon: '🃏', title: 'פוקר פייס', playerId: poker.id, detail: `אף אחד לא זיהה אותו ${poker.stats.pokerFaces} פעמים` });
    }
    if (room.drinking) {
      const liver = best((p) => p.stats.chasers, (p) => p.stats.chasers > 0);
      if (liver) awards.push({ key: 'liver', icon: '🍻', title: 'הכבד של הערב', playerId: liver.id, detail: `${liver.stats.chasers} צ'ייסרים` });
    }
    return awards;
  }

  // ───────────────────────── state sync ─────────────────────────

  publicState(room) {
    if (room.game === 'survive') return this.survive.publicState(room);
    if (room.game === 'hanfatza') return this.hanfatza.publicState(room);
    const authorId = room.phase === 'voting' ? room.queue[room.index] : null;
    const state = {
      version: APP_VERSION,
      code: room.code,
      phase: room.phase,
      round: room.round,
      totalRounds: TOTAL_ROUNDS,
      isFinal: room.round === TOTAL_ROUNDS,
      phaseEndsAt: room.phaseEndsAt,
      phaseDuration: room.phaseDuration,
      serverNow: Date.now(),
      drinking: room.drinking,
      secretAuthor: room.secretAuthor,
      mode: room.mode,
      modes: Object.fromEntries(Object.entries(MODES).map(([k, m]) => [k, { title: m.title, icon: m.icon }])),
      labels: MODES[room.mode].labels,
      tutorial: room.phase === 'tutorial' ? room.tutorial : undefined,
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
      maxAnswer: MAX_ANSWER,
      avatars: AVATARS,
      hostConnected: room.hostSockets.size > 0,
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        score: p.score,
        connected: p.connected,
        submitted: room.phase === 'writing' ? room.answers.has(p.id) : undefined,
      })),
    };
    if (room.phase === 'writing') {
      state.writing = {
        submittedCount: room.answers.size,
        total: room.assignments.size,
        sharedPrompt: room.round === TOTAL_ROUNDS ? room.assignments.values().next().value?.text : null,
      };
    }
    if (room.phase === 'voting' || room.phase === 'reveal') {
      const aId = room.queue[room.index];
      state.dilemma = {
        index: room.index,
        total: room.queue.length,
        prompt: room.assignments.get(aId)?.text ?? '',
        answer: room.answers.get(aId) ?? '',
      };
    }
    if (room.phase === 'voting') {
      // Only counts — never who voted (that would reveal the author) or how.
      state.voting = {
        votedCount: room.votes.size,
        eligibleCount: room.players.filter((p) => p.id !== authorId).length,
        // Only shown openly when secret-author mode is off.
        authorId: room.secretAuthor ? undefined : authorId,
      };
    }
    if (room.phase === 'reveal') state.result = room.result;
    if (room.phase === 'scores' || room.phase === 'gameover') {
      state.roundDeltas = room.roundDeltas;
      state.skipped = room.skipped;
    }
    if (room.phase === 'gameover') state.awards = room.awards;
    return state;
  }

  privateState(room, player) {
    if (room.game === 'survive') return this.survive.privateState(room, player);
    if (room.game === 'hanfatza') return this.hanfatza.privateState(room, player);
    const me = { id: player.id };
    if (room.phase === 'writing') {
      me.prompt = room.assignments.get(player.id)?.text ?? null;
      me.submitted = room.answers.has(player.id);
      me.answer = room.answers.get(player.id) ?? null;
    }
    if (room.phase === 'voting') {
      me.isAuthor = room.queue[room.index] === player.id;
      me.vote = room.votes.get(player.id) ?? null;
      me.guess = room.guesses.get(player.id) ?? null;
    }
    if (room.phase === 'reveal' && room.result) {
      const r = room.result;
      const isAuthor = r.authorId === player.id;
      const side = r.agreeIds.includes(player.id) ? 'agree' : r.disagreeIds.includes(player.id) ? 'disagree' : null;
      me.reveal = {
        isAuthor,
        side,
        votePoints: isAuthor ? r.authorScore : r.voterPoints[player.id] ?? 0,
        guess: r.guesses[player.id] ?? null,
        guessedRight: r.correctGuesserIds.includes(player.id),
        guessPoints: r.guessPoints[player.id] ?? 0,
        pokerFaceBonus: isAuthor ? r.pokerFaceBonus : 0,
        chaser: room.drinking && r.drinkerIds.includes(player.id),
        inMinority: r.minorityIds.includes(player.id),
      };
      me.reveal.points = me.reveal.votePoints + me.reveal.guessPoints + me.reveal.pokerFaceBonus;
    }
    return me;
  }

  broadcast(room) {
    if (!this.rooms.has(room.code)) return;
    const pub = this.publicState(room);
    for (const sid of room.hostSockets) this.io.to(sid).emit('state', { ...pub, role: 'host' });
    for (const p of room.players) {
      if (!p.sockets.size) continue;
      const st = { ...pub, role: 'player', me: this.privateState(room, p) };
      for (const sid of p.sockets) this.io.to(sid).emit('state', st);
    }
  }
}
