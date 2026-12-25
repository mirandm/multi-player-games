import { tally } from './awards.js';
import { best, splitTeams } from './teams.js';

const CELL = 16;
const SPEED = 115, DASH = 200;
const SECONDS = 80;
const GOAL = 60; // percent of the map that wins the round at once
const round1 = (n) => Math.round(n * 10) / 10;

const record = (p, key, value) => { (p.stats ??= {})[key] = Math.max(p.stats[key] ?? 0, value); };

export class Paint {
  static min = 2;

  constructor(pids) {
    const scale = Math.sqrt(Math.max(1, pids.length / 4));
    this.cols = Math.round(26 * scale);
    this.rows = Math.round(36 * scale);
    this.owner = new Uint8Array(this.cols * this.rows); // 0 empty, otherwise team + 1
    this.trail = new Uint32Array(this.cols * this.rows); // pid that is drawing here
    this.dirty = new Set();
    this.time = -3;
    this.result = null;
    this.teams = splitTeams(pids);
    this.players = new Map();
    const most = Math.max(...this.teams.map((t) => t.length));
    this.teams.forEach((members, team) => members.forEach((pid, i) => {
      // Three single players: one at the bottom, two in the top corners.
      const column = this.teams.length === 3 ? [0.5, 0.2, 0.8][team] : (i + 0.5) / members.length;
      const home = { c: Math.floor(column * this.cols), r: team ? 4 : this.rows - 5 };
      const p = { pid, team, home, dx: 0, dy: 0, dash: 0, rest: 0, out: 0, trail: [], fast: most / members.length };
      this.players.set(pid, p);
      this.goHome(p);
    }));
  }

  goHome(p) {
    p.x = (p.home.c + 0.5) * CELL;
    p.y = (p.home.r + 0.5) * CELL;
    p.dx = 0;
    p.dy = 0;
    p.out = 0;
    for (let r = p.home.r - 2; r <= p.home.r + 2; r++) for (let c = p.home.c - 2; c <= p.home.c + 2; c++) {
      if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) continue;
      const i = r * this.cols + c;
      this.owner[i] = p.team + 1;
      this.dirty.add(i);
    }
    p.cell = p.home.r * this.cols + p.home.c;
  }

  input(pid, x, y) {
    const p = this.players.get(pid);
    const length = Math.hypot(x, y);
    if (!p || length < 0.2 || p.out > 0) return;
    p.dx = x / length;
    p.dy = y / length;
  }

  jump(pid) {
    const p = this.players.get(pid);
    if (!p || p.rest > 0 || this.time < 0) return;
    p.dash = 0.7;
    p.rest = 4;
    tally(p, 'dashes');
  }

  remove(pid) {
    const p = this.players.get(pid);
    if (p) this.clearTrail(p);
    this.players.delete(pid);
  }

  step(dt) {
    this.time += dt;
    if (this.time < 0) return;
    for (const p of this.players.values()) {
      p.dash = Math.max(0, p.dash - dt);
      p.rest = Math.max(0, p.rest - dt);
      if (p.out > 0) {
        p.out -= dt;
        if (p.out <= 0) this.goHome(p);
        continue;
      }
      if (!p.dx && !p.dy) tally(p, 'idle', dt);
      const speed = p.dash > 0 ? DASH : SPEED * Math.min(1.25, p.fast);
      p.x = Math.max(4, Math.min(this.cols * CELL - 4, p.x + p.dx * speed * dt));
      p.y = Math.max(4, Math.min(this.rows * CELL - 4, p.y + p.dy * speed * dt));
      const cell = Math.floor(p.y / CELL) * this.cols + Math.floor(p.x / CELL);
      if (cell !== p.cell) this.enter(p, cell);
    }
    let reached = false;
    if (this.captured) {
      this.captured = false;
      reached = Math.max(...this.share()) >= GOAL;
    }
    if (reached || this.time >= SECONDS) this.finish();
  }

  enter(p, cell) {
    p.cell = cell;
    const drawer = this.players.get(this.trail[cell]);
    if (drawer && drawer.team !== p.team) {
      this.clearTrail(drawer);
      drawer.out = 1.6;
      tally(p, 'cuts');
      tally(drawer, 'caught');
    }
    if (this.owner[cell] === p.team + 1) {
      if (p.trail.length) this.capture(p);
    } else if (!this.trail[cell]) {
      this.trail[cell] = p.pid;
      p.trail.push(cell);
      record(p, 'brave', p.trail.length);
      this.dirty.add(cell);
    }
  }

  clearTrail(p) {
    for (const cell of p.trail) {
      if (this.trail[cell] !== p.pid) continue;
      this.trail[cell] = 0;
      this.dirty.add(cell);
    }
    p.trail = [];
  }

  // Everything the edge of the map can't reach any more belongs to the team.
  capture(p) {
    const mine = p.team + 1, { cols, rows } = this;
    const wall = (i) => this.owner[i] === mine || this.players.get(this.trail[i])?.team === p.team;
    const outside = new Uint8Array(cols * rows);
    const queue = [];
    const visit = (i) => { if (!outside[i] && !wall(i)) { outside[i] = 1; queue.push(i); } };
    for (let c = 0; c < cols; c++) { visit(c); visit((rows - 1) * cols + c); }
    for (let r = 0; r < rows; r++) { visit(r * cols); visit(r * cols + cols - 1); }
    while (queue.length) {
      const i = queue.pop(), c = i % cols;
      if (c > 0) visit(i - 1);
      if (c < cols - 1) visit(i + 1);
      if (i >= cols) visit(i - cols);
      if (i < cols * (rows - 1)) visit(i + cols);
    }
    let taken = 0;
    this.captured = true;
    const take = (i) => { taken++; this.owner[i] = mine; this.trail[i] = 0; this.dirty.add(i); };
    for (const cell of p.trail) take(cell);
    p.trail = [];
    for (let i = 0; i < outside.length; i++) if (!outside[i] && !wall(i)) take(i);
    tally(p, 'area', taken);
    record(p, 'loop', taken);
  }

  share() {
    const count = this.teams.map(() => 0);
    for (const o of this.owner) if (o) count[o - 1]++;
    return count.map((c) => Math.round((1000 * c) / this.owner.length) / 10);
  }

  finish() {
    const share = this.share();
    this.result = { winner: best(share), teams: this.teams, share };
  }

  // Neighbouring cells with the same value travel as one [start, length, value].
  runs(cells) {
    const runs = [];
    for (const i of cells) {
      const value = this.owner[i] + 4 * this.trail[i];
      const last = runs.at(-1);
      if (last && last[0] + last[1] === i && last[2] === value) last[1]++;
      else runs.push([i, 1, value]);
    }
    return runs;
  }

  setup() {
    return {
      cols: this.cols, rows: this.rows, cell: CELL, seconds: SECONDS, goal: GOAL, teams: this.teams, runs: this.runs(this.owner.keys()),
      lines: [...this.players.values()].filter((p) => p.trail.length).map((p) => [p.pid, p.trail]),
    };
  }

  snapshot() {
    const runs = this.runs([...this.dirty].sort((a, b) => a - b));
    this.dirty.clear();
    if (runs.length || !this.lastShare) this.lastShare = this.share();
    return {
      t: 's', time: Math.round(this.time * 1000), share: this.lastShare, runs,
      p: [...this.players.values()].map((p) => [p.pid, round1(p.x), round1(p.y), p.out > 0 ? 1 : 0, p.dash > 0 ? 1 : 0, p.rest > 0 ? 1 : 0]),
    };
  }
}
