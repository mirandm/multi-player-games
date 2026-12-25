import { tally } from './awards.js';
import { best, splitTeams } from './teams.js';

const SECONDS = 90;
const GOAL = 50;          // this length ends the round at once
const START = 5;
const GAP = 10;           // world units of body per unit of length
const SPEED = 95;
const TURN = 4.8;
const HIT = 13;
const POWERS = ['magnet', 'ghost', 'shield', 'turbo', 'scissors'];
const LASTS = { magnet: 8, ghost: 6, turbo: 5 };
const round1 = (n) => Math.round(n * 10) / 10;

export class Party {
  static min = 2;

  constructor(pids) {
    const scale = Math.sqrt(Math.max(1, pids.length / 4));
    this.width = Math.round(560 * scale);
    this.height = Math.round(760 * scale);
    this.time = -3;
    this.result = null;
    this.nextId = 1;
    this.food = new Map(); // id -> [x, y, kind]; kind 0 = fruit, 1 = remains of a snake, 2+ = power-up
    this.added = [];
    this.gone = [];
    this.nextPower = 3;
    this.fruitWanted = 12 + pids.length * 5;
    this.teams = splitTeams(pids);
    this.players = new Map();
    const seats = this.teams.flatMap((members, team) => members.map((pid) => ({ pid, team })));
    seats.forEach(({ pid, team }, i) => {
      const x = this.width * (((i % 4) + 1) / 5);
      const y = i % 8 < 4 ? this.height - 90 - Math.floor(i / 8) * 90 : 90 + Math.floor(i / 8) * 90;
      this.players.set(pid, {
        pid, team, x, y, angle: y > this.height / 2 ? -Math.PI / 2 : Math.PI / 2, aim: null, length: START,
        path: [[x, y]], dead: 0, safe: 3, boost: 0, magnet: 0, ghost: 0, turbo: 0, shield: false,
      });
    });
    for (let i = 0; i < this.fruitWanted; i++) this.addFood(...this.randomSpot(), 0);
  }

  randomSpot() {
    return [Math.round(20 + Math.random() * (this.width - 40)), Math.round(20 + Math.random() * (this.height - 40))];
  }

  addFood(x, y, kind) {
    const id = this.nextId++;
    this.food.set(id, [x, y, kind]);
    this.added.push([id, x, y, kind]);
  }

  takeFood(id) {
    this.food.delete(id);
    this.gone.push(id);
  }

  input(pid, x, y) {
    const p = this.players.get(pid);
    if (p && Math.hypot(x, y) > 0.2) p.aim = Math.atan2(y, x);
  }

  // Boost: a short sprint that costs a bit of length.
  jump(pid) {
    const p = this.players.get(pid);
    if (!p || p.dead > 0 || p.boost > 0 || this.time < 0 || p.length <= START) return;
    p.length--;
    p.boost = 0.8;
    tally(p, 'boosts');
  }

  remove(pid) {
    this.players.delete(pid);
  }

  step(dt) {
    this.time += dt;
    if (this.time < 0) return;
    const players = [...this.players.values()];
    for (const p of players) {
      for (const key of ['safe', 'boost', 'magnet', 'ghost', 'turbo']) p[key] = Math.max(0, p[key] - dt);
      if (p.dead > 0) {
        p.dead -= dt;
        if (p.dead <= 0) this.respawn(p);
        continue;
      }
      this.move(p, dt);
      this.eat(p, dt);
    }
    // Everybody moves first, then crashes are judged together, so a head-on crash takes both.
    const crashed = players.filter((p) => p.dead <= 0 && p.safe <= 0 && p.ghost <= 0 && this.hitBy(p, players));
    for (const p of crashed) this.crash(p);
    this.restock(dt);
    if (this.time >= SECONDS || players.some((p) => p.length >= GOAL)) this.finish();
  }

  move(p, dt) {
    if (p.aim !== null) {
      const turn = Math.atan2(Math.sin(p.aim - p.angle), Math.cos(p.aim - p.angle));
      p.angle += Math.max(-TURN * dt, Math.min(TURN * dt, turn));
    }
    const speed = SPEED * (p.boost > 0 ? 1.7 : p.turbo > 0 ? 1.4 : 1);
    // Walls are not deadly: the snake slides along them.
    p.x = Math.max(10, Math.min(this.width - 10, p.x + Math.cos(p.angle) * speed * dt));
    p.y = Math.max(10, Math.min(this.height - 10, p.y + Math.sin(p.angle) * speed * dt));
    const [lx, ly] = p.path[0];
    if (Math.hypot(p.x - lx, p.y - ly) >= 2.5) p.path.unshift([p.x, p.y]);
    this.trim(p);
  }

  trim(p) {
    let left = p.length * GAP;
    for (let i = 1; i < p.path.length; i++) {
      left -= Math.hypot(p.path[i][0] - p.path[i - 1][0], p.path[i][1] - p.path[i - 1][1]);
      if (left < 0) { p.path.length = i + 1; return; }
    }
  }

  eat(p, dt) {
    for (const [id, item] of this.food) {
      let d = Math.hypot(item[0] - p.x, item[1] - p.y);
      if (p.magnet > 0 && item[2] < 2 && d < 85 && d > 1) {
        const step = Math.min(d, 190 * dt);
        const x = Math.round(item[0] + ((p.x - item[0]) / d) * step), y = Math.round(item[1] + ((p.y - item[1]) / d) * step);
        item[0] = x;
        item[1] = y;
        this.added.push([id, x, y, item[2]]);
        d -= step;
      }
      if (d > (item[2] >= 2 ? 22 : 17)) continue;
      this.takeFood(id);
      if (item[2] >= 2) this.use(p, POWERS[item[2] - 2]);
      else {
        p.length = Math.min(GOAL, p.length + 1);
        tally(p, 'food');
        record(p, p.length);
      }
    }
  }

  use(p, power) {
    tally(p, 'powers');
    if (power === 'shield') p.shield = true;
    else if (power === 'scissors') this.scissors(p);
    else p[power] = LASTS[power];
  }

  // Cuts the longest snake of another side, so catching up is always possible.
  scissors(p) {
    const target = [...this.players.values()].filter((q) => q.team !== p.team && q.dead <= 0 && q.length > START)
      .sort((a, b) => b.length - a.length)[0];
    if (!target) return;
    const length = Math.max(START, Math.round(target.length * 0.7));
    const cut = target.length - length;
    target.length = length;
    const tail = target.path.slice();
    this.trim(target);
    this.spill(tail.slice(target.path.length), cut);
    tally(p, 'cuts');
  }

  // Scatters food along a stretch of body.
  spill(points, amount) {
    const count = Math.min(amount, points.length);
    for (let i = 0; i < count; i++) {
      const [x, y] = points[Math.floor((i * points.length) / count)];
      this.addFood(Math.round(x), Math.round(y), 1);
    }
  }

  hitBy(p, players) {
    return players.some((q) => q.team !== p.team && q.dead <= 0 && q.ghost <= 0
      && q.path.some(([x, y]) => (x - p.x) ** 2 + (y - p.y) ** 2 < HIT * HIT));
  }

  crash(p) {
    if (p.shield) {
      p.shield = false;
      p.safe = 1.5;
      return;
    }
    const by = [...this.players.values()].find((q) => q.team !== p.team && q.dead <= 0
      && q.path.some(([x, y]) => (x - p.x) ** 2 + (y - p.y) ** 2 < HIT * HIT));
    if (by) tally(by, 'kills');
    tally(p, 'crashes');
    this.spill(p.path, Math.ceil(p.length * 0.6));
    Object.assign(p, { dead: 2, length: START, path: [[p.x, p.y]], boost: 0, magnet: 0, ghost: 0, turbo: 0, shield: false });
  }

  respawn(p) {
    const others = [...this.players.values()].filter((q) => q !== p && q.dead <= 0);
    let spot = this.randomSpot(), clearest = -1;
    for (let i = 0; i < 20; i++) {
      const [x, y] = this.randomSpot();
      const space = Math.min(...others.flatMap((q) => q.path.map(([qx, qy]) => Math.hypot(qx - x, qy - y))), 9999);
      if (space > clearest) { clearest = space; spot = [x, y]; }
    }
    const [x, y] = spot;
    Object.assign(p, { dead: 0, safe: 2.5, x, y, path: [[x, y]], aim: null, angle: Math.atan2(this.height / 2 - y, this.width / 2 - x) });
  }

  restock(dt) {
    let fruit = 0, powers = 0;
    for (const [, , kind] of this.food.values()) {
      if (kind === 0) fruit++;
      if (kind >= 2) powers++;
    }
    if (fruit < this.fruitWanted) this.addFood(...this.randomSpot(), 0);
    this.nextPower -= dt;
    if (this.nextPower <= 0 && powers < 1 + Math.floor(this.players.size / 3)) {
      this.nextPower = Math.max(2, 14 / this.players.size);
      this.addFood(...this.randomSpot(), 2 + Math.floor(Math.random() * POWERS.length));
    }
  }

  finish() {
    // The average per snake, so the smaller team is not behind.
    const lengths = this.teams.map((members) => {
      const alive = members.filter((pid) => this.players.has(pid));
      return alive.length ? round1(alive.reduce((sum, pid) => sum + this.players.get(pid).length, 0) / alive.length) : 0;
    });
    this.result = { winner: best(lengths), teams: this.teams, lengths };
  }

  setup() {
    return {
      width: this.width, height: this.height, gap: GAP, goal: GOAL, seconds: SECONDS, teams: this.teams,
      food: [...this.food].map(([id, item]) => [id, ...item]),
      paths: [...this.players.values()].map((p) => [p.pid, p.path.map(([x, y]) => [Math.round(x), Math.round(y)])]),
    };
  }

  // Phones build the bodies from the head positions, so messages stay small however long the snakes get.
  snapshot() {
    const { added, gone } = this;
    this.added = [];
    this.gone = [];
    return {
      t: 's', time: Math.round(this.time * 1000), added, gone,
      p: [...this.players.values()].map((p) => [p.pid, round1(p.x), round1(p.y), p.dead > 0 ? 1 : 0, p.length,
        (p.safe > 0 ? 1 : 0) | (p.ghost > 0 ? 2 : 0) | (p.shield ? 4 : 0) | (p.magnet > 0 ? 8 : 0) | (p.turbo > 0 || p.boost > 0 ? 16 : 0)]),
    };
  }
}

function record(p, length) {
  p.stats.longest = Math.max(p.stats.longest ?? 0, length);
}
