import { DurableObject } from 'cloudflare:workers';
import { pickName } from './names.js';
import { giveAwards } from './games/awards.js';
import { Banana } from './games/banana.js';
import { Bomber } from './games/bomber.js';
import { Brawl } from './games/brawl.js';
import { Panic } from './games/panic.js';
import { Party } from './games/party.js';
import { Paint } from './games/paint.js';
import { RopeGang } from './games/rope-gang.js';
import { Snake } from './games/snake.js';

// A game has: players (Map by pid), step(dt), snapshot(), setup(), input(pid, x, y), jump(pid), remove(pid) and
// result (null while running). It sets `changed` when the phones need a new setup in the middle of a round.
// Co-op results have `won`, which moves the level up or makes the next try easier.
const GAMES = { 'rope-gang': RopeGang, banana: Banana, bomber: Bomber, brawl: Brawl, paint: Paint, panic: Panic, party: Party, snake: Snake };

const MAX_PLAYERS = 20;
const TICK_MS = 1000 / 30;
const LEAVE_GRACE_MS = 15_000;
// There are only 90 room numbers, so unused rooms are given back.
const UNUSED_ROOM_MS = 30 * 60_000;

export class Room extends DurableObject {
  players = new Map(); // pid -> { pid, key, name, socket, leaveTimer }
  screens = new Set(); // TV sockets, watch only
  nextPid = 1;
  phase = 'lobby'; // lobby | play | result
  game = null;
  gameId = 'rope-gang';
  round = 0;
  levels = {}; // per game: { level, failures }
  result = null;
  loop = null;

  async isOpen() {
    return (await this.ctx.storage.get('open')) === true;
  }

  async claim() {
    if (await this.isOpen()) return false;
    await this.ctx.storage.put('open', true);
    await this.ctx.storage.setAlarm(Date.now() + UNUSED_ROOM_MS);
    this.levels = {};
    this.result = null;
    this.phase = 'lobby';
    this.gameId = 'rope-gang';
    return true;
  }

  async alarm() {
    if (this.players.size || this.screens.size) {
      await this.ctx.storage.setAlarm(Date.now() + UNUSED_ROOM_MS);
      return;
    }
    await this.ctx.storage.deleteAll();
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a websocket', { status: 426 });
    if (!(await this.isOpen())) return new Response('No such room', { status: 404 });

    const [client, socket] = Object.values(new WebSocketPair());
    socket.accept();
    const session = { socket, player: null };
    socket.addEventListener('message', (event) => this.onMessage(session, event.data));
    socket.addEventListener('close', () => this.onClose(session));
    socket.addEventListener('error', () => this.onClose(session));
    return new Response(null, { status: 101, webSocket: client });
  }

  onMessage(session, data) {
    if (typeof data !== 'string' || data.length > 500) return;
    let message;
    try { message = JSON.parse(data); } catch { return; }
    if (!message || typeof message !== 'object') return;

    if (message.t === 'watch' && !session.player) {
      this.screens.add(session.socket);
      this.welcome(session.socket, null);
      return;
    }
    if (message.t === 'join') return this.join(session, message);

    const player = session.player;
    if (!player || player.socket !== session.socket) return;

    if (message.t === 'in' && Number.isFinite(message.x) && Number.isFinite(message.y)) {
      this.game?.input(player.pid, message.x, message.y);
    } else if (message.t === 'act' && Number.isInteger(message.id) && Number.isFinite(message.value)) {
      this.game?.act?.(player.pid, message.id, message.value);
    } else if (message.t === 'jump') {
      this.game?.jump(player.pid);
    } else if (message.t === 'rename' && this.phase !== 'play') {
      player.name = pickName(this.names(), null); // the current one counts as taken, so it always changes
      this.broadcastRoom();
    } else if (message.t === 'leave') {
      this.removePlayer(player);
    } else if (message.t === 'start' && player.pid === this.hostPid() && this.phase !== 'play') {
      this.start();
    } else if (message.t === 'pick' && player.pid === this.hostPid() && this.phase !== 'play' && Object.hasOwn(GAMES, message.game)) {
      this.gameId = message.game;
      this.broadcastRoom();
    } else if (message.t === 'lobby' && player.pid === this.hostPid() && this.phase === 'result') {
      this.phase = 'lobby';
      this.result = null;
      this.broadcastRoom();
    } else if (message.t === 'stop' && player.pid === this.hostPid() && this.phase === 'play') {
      this.finish(null);
    }
  }

  join(session, message) {
    if (session.player) return;
    const key = String(message.key || '').slice(0, 40);

    let player = key && [...this.players.values()].find((p) => p.key === key);
    if (player) {
      clearTimeout(player.leaveTimer);
      const oldSocket = player.socket;
      player.socket = session.socket;
      if (oldSocket) oldSocket.close(4001, 'Opened somewhere else');
    } else {
      if (this.players.size >= MAX_PLAYERS) {
        this.send(session.socket, { t: 'full' });
        return;
      }
      const name = pickName(this.names(), message.name);
      player = { pid: this.nextPid++, key, name, socket: session.socket, leaveTimer: null };
      this.players.set(player.pid, player);
    }
    session.player = player;
    this.welcome(session.socket, player.pid);
    this.broadcastRoom();
  }

  names() {
    return [...this.players.values()].map((p) => p.name);
  }

  onClose(session) {
    this.screens.delete(session.socket);
    const player = session.player;
    if (!player || player.socket !== session.socket) return;
    player.socket = null;
    this.game?.input(player.pid, 0, 0);
    // A locked phone or a WiFi hiccup should not cost a player their place.
    player.leaveTimer = setTimeout(() => this.removePlayer(player), LEAVE_GRACE_MS);
    this.broadcastRoom();
  }

  removePlayer(player) {
    clearTimeout(player.leaveTimer);
    if (!this.players.delete(player.pid)) return;
    if (this.game) {
      this.game.remove(player.pid);
      if (this.game.players.size === 0) return this.finish(null);
      this.broadcast(this.setup());
    }
    this.broadcastRoom();
  }

  // The longest-present connected player is host, so the role moves on by itself.
  hostPid() {
    for (const player of this.players.values()) if (player.socket) return player.pid;
    return null;
  }

  progress() {
    return (this.levels[this.gameId] ??= { level: 1, failures: 0 });
  }

  setup() {
    return { t: 'setup', game: this.gameId, round: this.round, ...this.game.setup() };
  }

  start() {
    const Game = GAMES[this.gameId];
    const pids = [...this.players.values()].filter((p) => p.socket).map((p) => p.pid);
    if (pids.length < Game.min) return;

    this.game = new Game(pids, this.progress());
    this.round++;
    this.phase = 'play';
    this.result = null;
    this.broadcastRoom();
    this.broadcast(this.setup());

    let last = Date.now();
    let owed = 0;
    this.loop = setInterval(() => {
      const now = Date.now();
      owed = Math.min(owed + now - last, TICK_MS * 5);
      last = now;
      if (owed < TICK_MS * 0.9) return;
      while (owed >= TICK_MS * 0.9 && !this.game.result) {
        this.game.step(1 / 30);
        owed -= TICK_MS;
      }
      if (this.game.changed) {
        this.game.changed = false;
        this.broadcast(this.setup());
      }
      this.broadcast(this.game.snapshot());
      if (this.game.result) this.finish(this.game.result);
    }, TICK_MS);
  }

  finish(result) {
    clearInterval(this.loop);
    this.result = result && { ...result, game: this.gameId, awards: giveAwards(this.gameId, this.game.players) };
    this.game = null;
    this.phase = result ? 'result' : 'lobby';
    const progress = this.progress();
    if (result?.won) {
      progress.level++;
      progress.failures = 0;
    } else if (result?.won === false) {
      progress.failures++;
    }
    this.broadcastRoom();
  }

  welcome(socket, pid) {
    this.send(socket, { t: 'you', pid });
    this.send(socket, this.roomState());
    if (this.game) this.send(socket, this.setup());
  }

  roomState() {
    return {
      t: 'room',
      phase: this.phase,
      host: this.hostPid(),
      game: this.gameId,
      level: this.progress().level,
      result: this.result,
      players: [...this.players.values()].map((p) => ({ pid: p.pid, name: p.name, online: !!p.socket })),
    };
  }

  broadcastRoom() {
    this.broadcast(this.roomState());
  }

  broadcast(message) {
    const text = JSON.stringify(message);
    for (const player of this.players.values()) if (player.socket) this.sendText(player.socket, text);
    for (const socket of this.screens) this.sendText(socket, text);
  }

  send(socket, message) {
    this.sendText(socket, JSON.stringify(message));
  }

  sendText(socket, text) {
    // send() throws on a socket that is closing; its close event does the cleanup.
    try { socket.send(text); } catch { /* closing */ }
  }
}
