import { tally } from './awards.js';
import { best, splitTeams } from './teams.js';

const HEIGHT = 640;
const FLOOR = HEIGHT - 14;
const GRAVITY = 300;
const VOLLEYS = 6;
const KINDS = ['normal', 'normal', 'big', 'triple', 'bouncy'];
const BLAST = { normal: 32, big: 54, triple: 24, bouncy: 34, small: 18 };
const round1 = (n) => Math.round(n * 10) / 10;

export class Banana {
  static min = 2;

  constructor(pids) {
    this.width = Math.max(400, pids.length * 40);
    this.speed = Math.sqrt(GRAVITY * this.width * 1.3);
    this.time = -3;
    this.result = null;
    this.holes = [];
    this.booms = [];
    this.bananas = [];
    this.nextId = 1;
    this.volley = 0;

    const count = Math.ceil(this.width / 52);
    this.block = this.width / count;
    this.buildings = Array.from({ length: count }, () => Math.round(320 + Math.random() * 190));

    this.teams = splitTeams(pids);
    const most = Math.max(...this.teams.map((t) => t.length));
    this.players = new Map();
    this.teams.forEach((members, team) => members.forEach((pid, i) => {
      const share = this.width / this.teams.length;
      const x = team * share + 16 + ((i + 0.5) / members.length) * (share - 32);
      // A team that is one short gets the missing hearts.
      const extra = i < most - members.length ? 2 : 0;
      this.players.set(pid, {
        pid, team, x, y: this.roof(x), vy: 0, hearts: 2 + extra, ready: false, hit: false, kind: 'normal',
        ax: x < this.width / 2 ? 0.42 : -0.42, ay: -0.5,
      });
    }));
    this.startAiming(14);
  }

  roof(x) {
    return this.buildings[Math.floor(x / this.block)];
  }

  solid(x, y) {
    if (y >= FLOOR) return true;
    if (x < 0 || x >= this.width || y < this.roof(x)) return false;
    return !this.holes.some(([hx, hy, r]) => (hx - x) ** 2 + (hy - y) ** 2 < r * r);
  }

  startAiming(seconds) {
    this.phase = 'aim';
    this.volley++;
    this.timer = seconds;
    this.wind = Math.round((Math.random() * 2 - 1) * 60);
    for (const p of this.players.values()) {
      p.ready = false;
      p.hit = false;
      p.kind = p.hearts > 0 ? KINDS[Math.floor(Math.random() * KINDS.length)] : 'small';
    }
  }

  input(pid, x, y) {
    const p = this.players.get(pid);
    const length = Math.hypot(x, y);
    if (!p || length < 0.12) return;
    p.ax = x / Math.max(1, length);
    p.ay = y / Math.max(1, length);
  }

  jump(pid) {
    const p = this.players.get(pid);
    if (p && this.phase === 'aim' && this.time > 0) p.ready = true;
  }

  remove(pid) {
    this.players.delete(pid);
  }

  step(dt) {
    this.time += dt;
    if (this.time < 0) return;

    if (this.phase === 'aim') {
      this.timer -= dt;
      if (this.timer <= 0 || [...this.players.values()].every((p) => p.ready)) this.launch();
      return;
    }

    for (let i = 0; i < 3; i++) for (const b of this.bananas) this.fly(b, dt / 3);
    this.bananas = this.bananas.filter((b) => !b.done);
    let falling = false;
    for (const p of this.players.values()) {
      if (p.hearts <= 0) continue;
      p.vy += 700 * dt;
      p.y += p.vy * dt;
      if (p.vy >= 0 && this.solid(p.x, p.y)) {
        while (this.solid(p.x, p.y - 1) && p.y > 0) p.y--;
        p.vy = 0;
      } else falling = true;
    }
    if (this.bananas.length || falling) {
      this.pause = 1;
      return;
    }
    this.pause -= dt;
    if (this.pause <= 0) this.endVolley();
  }

  launch() {
    this.phase = 'fly';
    this.pause = 1;
    for (const p of this.players.values()) {
      const spread = p.kind === 'triple' ? [-0.13, 0, 0.13] : [0];
      for (const turn of spread) {
        const cos = Math.cos(turn), sin = Math.sin(turn);
        this.bananas.push({
          id: this.nextId++, by: p, ghost: p.hearts <= 0, team: p.team, kind: p.kind, bounces: p.kind === 'bouncy' ? 2 : 0, age: 0,
          x: p.x, y: p.hearts > 0 ? p.y - 26 : 70,
          vx: (p.ax * cos - p.ay * sin) * this.speed, vy: (p.ax * sin + p.ay * cos) * this.speed,
        });
      }
    }
  }

  fly(b, dt) {
    if (b.done) return;
    b.age += dt;
    b.vx += this.wind * dt;
    b.vy += GRAVITY * dt;
    const oldY = b.y;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.x < -150 || b.x > this.width + 150 || b.age > 9) {
      b.done = true;
      tally(b.by, 'lost');
      return;
    }
    const target = [...this.players.values()].some((p) =>
      p.team !== b.team && p.hearts > 0 && Math.hypot(p.x - b.x, p.y - 12 - b.y) < 17);
    if (!target && !this.solid(b.x, b.y)) return;
    if (!target && b.bounces > 0) {
      b.bounces--;
      b.y = oldY - 2;
      b.vy = -Math.abs(b.vy) * 0.6;
      return;
    }
    b.done = true;
    this.explode(b);
  }

  explode(b) {
    const r = BLAST[b.kind];
    const hole = [Math.round(b.x), Math.round(b.y), r];
    this.holes.push(hole);
    this.booms.push(hole);
    tally(b.by, 'holes');
    if (this.teams.length === 2 && b.x < this.width / 2 === (b.team === 0)) tally(b.by, 'own');
    for (const p of this.players.values()) {
      if (p.team === b.team || p.hearts <= 0 || p.hit) continue;
      if (Math.hypot(p.x - b.x, p.y - 12 - b.y) > r + 9) continue;
      p.hit = true; // one heart per volley at most, so nobody is finished off at once
      p.hearts--;
      tally(p, 'ouch');
      tally(b.by, b.ghost ? 'ghostHits' : 'hits');
      p.vy = -170;
    }
  }

  endVolley() {
    const hearts = this.teams.map(() => 0);
    for (const p of this.players.values()) hearts[p.team] += Math.max(0, p.hearts);
    if (hearts.filter(Boolean).length > 1 && this.volley < VOLLEYS) return this.startAiming(10);
    this.result = { winner: best(hearts), teams: this.teams, hearts };
  }

  setup() {
    return {
      width: this.width, height: HEIGHT, floor: FLOOR, speed: this.speed, gravity: GRAVITY, volleys: VOLLEYS,
      block: this.block, buildings: this.buildings, holes: this.holes, teams: this.teams,
    };
  }

  snapshot() {
    const booms = this.booms;
    this.booms = [];
    return {
      t: 's', time: Math.round(this.time * 1000), phase: this.phase, left: round1(Math.max(0, this.timer)),
      volley: this.volley, wind: this.wind, booms,
      p: [...this.players.values()].map((p) => [p.pid, round1(p.x), round1(p.y), p.hearts, p.ready ? 1 : 0, p.kind]),
      b: this.bananas.map((b) => [b.id, round1(b.x), round1(b.y), b.kind]),
    };
  }
}
