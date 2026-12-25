import { tally } from './awards.js';
import { splitTeams } from './teams.js';

const CELL = 40;
const EMPTY = 0, PILLAR = 1, CRATE = 2, STONE = 3, ITEM = 10; // ITEM + number in ITEMS
const ITEMS = ['flame', 'bomb', 'shoes', 'kick', 'chicken'];
const CLOSING = 60, CLOSED = 88; // seconds: the walls start to fall in, everything is full
const EDGE = 26; // ghosts walk this far outside the map
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const round1 = (n) => Math.round(n * 10) / 10;
const odd = (n) => 2 * Math.round((n - 1) / 2) + 1;

export class Bomber {
  static min = 2;

  constructor(pids) {
    const scale = Math.sqrt(Math.max(1, pids.length / 4));
    this.cols = odd(9 * scale);
    this.rows = odd(13 * scale);
    this.time = -3;
    this.result = null;
    this.nextId = 1;
    this.bombs = [];
    this.flames = [];
    this.events = [];
    this.grid = Array.from({ length: this.cols * this.rows }, (_, i) => {
      const c = i % this.cols, r = Math.floor(i / this.cols);
      return c % 2 && r % 2 ? PILLAR : Math.random() < 0.62 ? CRATE : EMPTY;
    });
    this.spiral = this.buildSpiral();
    this.warned = 0;
    this.fallen = 0;

    this.teams = splitTeams(pids);
    const most = Math.max(...this.teams.map((t) => t.length));
    this.players = new Map();
    this.teams.forEach((members, team) => members.forEach((pid, i) => {
      // Three single players: one at the bottom, two in the top corners.
      const c = this.teams.length === 3 ? [2 * Math.round((this.cols - 1) / 4), 0, this.cols - 1][team]
        : 2 * Math.round(((i + 0.5) / members.length) * ((this.cols - 1) / 2) - 0.01);
      const r = team ? 0 : this.rows - 1;
      for (const [dc, dr] of [[0, 0], ...DIRS]) if (this.at(c + dc, r + dr) === CRATE) this.grid[this.index(c + dc, r + dr)] = EMPTY;
      this.players.set(pid, {
        pid, team, home: [c, r], x: (c + 0.5) * CELL, y: (r + 0.5) * CELL, ix: 0, iy: 0, ghost: false,
        safe: 0, stun: 0, wantBomb: 0, wait: 0, range: 2, bombs: 1, speed: 122, kick: false, chickens: 0,
        vest: i < most - members.length, // the smaller team gets a vest that takes one hit
      });
    }));
  }

  buildSpiral() {
    const order = [];
    let [left, top, right, bottom] = [0, 0, this.cols - 1, this.rows - 1];
    while (left <= right && top <= bottom) {
      for (let c = left; c <= right; c++) order.push(this.index(c, top));
      for (let r = top + 1; r <= bottom; r++) order.push(this.index(right, r));
      if (bottom > top) for (let c = right - 1; c >= left; c--) order.push(this.index(c, bottom));
      if (right > left) for (let r = bottom - 1; r > top; r--) order.push(this.index(left, r));
      left++; top++; right--; bottom--;
    }
    return order;
  }

  index(c, r) { return r * this.cols + c; }
  at(c, r) { return c < 0 || r < 0 || c >= this.cols || r >= this.rows ? PILLAR : this.grid[this.index(c, r)]; }
  cellOf(p) { return [Math.floor(p.x / CELL), Math.floor(p.y / CELL)]; }
  bombAt(c, r) { return this.bombs.find((b) => b.kind !== 'chicken' && !b.fly && b.c === c && b.r === r); }
  open(c, r) { const v = this.at(c, r); return v === EMPTY || v >= ITEM; }
  free(c, r) { return this.open(c, r) && !this.bombAt(c, r); }

  set(i, value) {
    this.grid[i] = value;
    this.events.push([i, value]);
  }

  input(pid, x, y) {
    const p = this.players.get(pid);
    if (!p) return;
    p.ix = Math.max(-1, Math.min(1, x));
    p.iy = Math.max(-1, Math.min(1, y));
  }

  jump(pid) {
    const p = this.players.get(pid);
    if (p) p.wantBomb = 0.2;
  }

  remove(pid) {
    this.players.delete(pid);
  }

  step(dt) {
    this.time += dt;
    if (this.time < 0) return;
    for (const p of this.players.values()) {
      p.safe = Math.max(0, p.safe - dt);
      p.stun = Math.max(0, p.stun - dt);
      p.wait = Math.max(0, p.wait - dt);
      p.wantBomb = Math.max(0, p.wantBomb - dt);
      if (p.ghost) this.moveGhost(p, dt);
      else if (p.stun <= 0) this.walk(p, p.speed * dt);
      if (p.wantBomb > 0 && p.stun <= 0) p.ghost ? this.throwBomb(p) : this.dropBomb(p);
    }
    for (const b of [...this.bombs]) if (!b.done) this.updateBomb(b, dt);
    this.flames = this.flames.filter((f) => (f.left -= dt) > 0);
    this.closeIn();
    for (const p of this.players.values()) if (!p.ghost) this.checkFlames(p);
    this.checkEnd();
  }

  // Players always walk along the middle of a corridor. The game steers them into the nearest opening.
  walk(p, distance) {
    if (Math.hypot(p.ix, p.iy) < 0.25) return;
    const sideways = Math.abs(p.ix) > Math.abs(p.iy);
    const first = sideways ? [Math.sign(p.ix), 0] : [0, Math.sign(p.iy)];
    const second = sideways ? [0, Math.sign(p.iy)] : [Math.sign(p.ix), 0];
    const slanted = Math.min(Math.abs(p.ix), Math.abs(p.iy)) > 0.3;
    if (!this.advance(p, first, distance) && slanted) this.advance(p, second, distance);
    const [c, r] = this.cellOf(p);
    const value = this.at(c, r);
    if (value >= ITEM) this.pickUp(p, c, r, ITEMS[value - ITEM]);
  }

  advance(p, [dx, dy], distance) {
    const [c, r] = this.cellOf(p);
    const along = dx ? 'x' : 'y', across = dx ? 'y' : 'x', sign = dx || dy;
    const middle = { x: (c + 0.5) * CELL, y: (r + 0.5) * CELL };
    const off = middle[across] - p[across];
    if (this.free(c + dx, r + dy)) {
      const shift = Math.min(Math.abs(off), distance);
      p[across] += Math.sign(off) * shift;
      p[along] += sign * (distance - shift);
      return true;
    }
    const before = (middle[along] - p[along]) * sign;
    if (before > 0.5) {
      p[along] += sign * Math.min(before, distance);
      return true;
    }
    const bomb = this.bombAt(c + dx, r + dy);
    if (bomb && p.kick && !bomb.slide && Math.abs(off) < 10 && this.free(bomb.c + dx, bomb.r + dy)) {
      bomb.slide = [dx, dy];
      tally(p, 'kicks');
    }
    // Slightly past an opening: go back to it instead of getting stuck at the corner.
    const side = -Math.sign(off);
    if (Math.abs(off) > 5) {
      const [sc, sr] = dx ? [c, r + side] : [c + side, r];
      if (this.free(sc, sr) && this.free(sc + dx, sr + dy)) {
        p[across] += side * distance;
        return true;
      }
      p[across] += Math.sign(off) * Math.min(Math.abs(off), distance);
    }
    return false;
  }

  pickUp(p, c, r, item) {
    this.set(this.index(c, r), EMPTY);
    tally(p, 'items');
    if (item === 'flame') p.range = Math.min(7, p.range + 1);
    if (item === 'bomb') p.bombs = Math.min(5, p.bombs + 1);
    if (item === 'shoes') p.speed = Math.min(185, p.speed + 20);
    if (item === 'kick') p.kick = true;
    if (item === 'chicken') p.chickens++;
  }

  dropBomb(p) {
    const [c, r] = this.cellOf(p);
    if (this.bombs.filter((b) => b.by === p && !b.ghost).length >= p.bombs || this.bombAt(c, r) || !this.open(c, r)) return;
    p.wantBomb = 0;
    const chicken = p.chickens > 0;
    if (chicken) p.chickens--;
    tally(p, chicken ? 'chickens' : 'bombs');
    this.bombs.push({
      id: this.nextId++, by: p, team: p.team, kind: chicken ? 'chicken' : 'bomb', c, r, x: (c + 0.5) * CELL, y: (r + 0.5) * CELL,
      fuse: chicken ? 4 : 2.4, range: chicken ? 3 : p.range, slide: null, fly: 0,
    });
  }

  moveGhost(p, dt) {
    const w = this.cols * CELL, h = this.rows * CELL;
    p.x = Math.max(-EDGE, Math.min(w + EDGE, p.x + p.ix * 210 * dt));
    p.y = Math.max(-EDGE, Math.min(h + EDGE, p.y + p.iy * 210 * dt));
    const gaps = [p.x + EDGE, w + EDGE - p.x, p.y + EDGE, h + EDGE - p.y];
    const side = gaps.indexOf(Math.min(...gaps));
    if (side === 0) p.x = -EDGE;
    if (side === 1) p.x = w + EDGE;
    if (side === 2) p.y = -EDGE;
    if (side === 3) p.y = h + EDGE;
    p.inward = [[1, 0], [-1, 0], [0, 1], [0, -1]][side];
  }

  // Ghosts throw a small bomb a few cells into the map.
  throwBomb(p) {
    if (p.wait > 0 || !p.inward) return;
    const [dx, dy] = p.inward;
    const c = Math.max(0, Math.min(this.cols - 1, Math.floor(p.x / CELL)));
    const r = Math.max(0, Math.min(this.rows - 1, Math.floor(p.y / CELL)));
    for (const n of [3, 2, 4, 1, 5, 0, 6, 7, 8, 9, 10]) {
      if (!this.free(c + dx * n, r + dy * n)) continue;
      p.wantBomb = 0;
      p.wait = 3;
      this.bombs.push({
        id: this.nextId++, by: p, team: p.team, kind: 'small', ghost: true, c: c + dx * n, r: r + dy * n, x: p.x, y: p.y,
        fromX: p.x, fromY: p.y, fuse: 2.2, range: 1, slide: null, fly: 0.5,
      });
      return;
    }
  }

  updateBomb(b, dt) {
    b.fuse -= dt;
    if (b.fly > 0) {
      b.fly = Math.max(0, b.fly - dt);
      const f = 1 - b.fly / 0.5;
      b.x = b.fromX + ((b.c + 0.5) * CELL - b.fromX) * f;
      b.y = b.fromY + ((b.r + 0.5) * CELL - b.fromY) * f;
    } else if (b.kind === 'chicken') {
      this.runAround(b, 95 * dt);
    } else if (b.slide) {
      const [dx, dy] = b.slide;
      const nextFree = this.free(b.c + dx, b.r + dy);
      const middleX = (b.c + 0.5) * CELL, middleY = (b.r + 0.5) * CELL;
      if (!nextFree && (b.x - middleX) * dx + (b.y - middleY) * dy >= -1) {
        Object.assign(b, { x: middleX, y: middleY, slide: null });
      } else {
        b.x += dx * 240 * dt;
        b.y += dy * 240 * dt;
        [b.c, b.r] = this.cellOf(b);
      }
    }
    if (b.fuse <= 0 && !b.fly) this.explode(b);
  }

  runAround(b, distance) {
    const x = (b.c + 0.5) * CELL, y = (b.r + 0.5) * CELL, d = Math.hypot(x - b.x, y - b.y);
    if (d > distance) {
      b.x += ((x - b.x) / d) * distance;
      b.y += ((y - b.y) / d) * distance;
      return;
    }
    Object.assign(b, { x, y });
    const ways = DIRS.filter(([dx, dy]) => this.free(b.c + dx, b.r + dy));
    const ahead = ways.filter(([dx, dy]) => !b.slide || dx !== -b.slide[0] || dy !== -b.slide[1]);
    const way = (ahead.length ? ahead : ways)[Math.floor(Math.random() * (ahead.length || ways.length))];
    b.slide = way ?? null;
    if (way) { b.c += way[0]; b.r += way[1]; }
  }

  explode(first) {
    const queue = [first];
    while (queue.length) {
      const b = queue.pop();
      if (b.done) continue;
      b.done = true;
      this.bombs = this.bombs.filter((other) => other !== b);
      const [bc, br] = b.kind === 'chicken' ? this.cellOf(b) : [b.c, b.r];
      const burn = (c, r) => {
        const value = this.at(c, r);
        if (value === PILLAR || value === STONE) return false;
        this.flames.push({ i: this.index(c, r), left: 0.45, team: b.team, by: b.by });
        for (const other of this.bombs) {
          const [oc, or] = this.cellOf(other);
          if (!other.fly && oc === c && or === r) queue.push(other);
        }
        if (value === CRATE) {
          this.set(this.index(c, r), Math.random() < 0.4 ? ITEM + Math.floor(Math.random() * ITEMS.length) : EMPTY);
          tally(b.by, 'crates');
          return false;
        }
        return true;
      };
      burn(bc, br);
      for (const [dx, dy] of DIRS) for (let n = 1; n <= b.range; n++) if (!burn(bc + dx * n, br + dy * n)) break;
    }
  }

  checkFlames(p) {
    if (p.safe > 0) return;
    const [c, r] = this.cellOf(p);
    const i = this.index(c, r);
    for (const f of this.flames) {
      if (f.i !== i) continue;
      if (f.by === p) {
        if (p.stun > 0) continue; // already dizzy
        p.stun = 2;
        tally(p, 'oops');
      } else if (f.team !== p.team) {
        if (p.vest) {
          p.vest = false;
          p.safe = 2;
          return;
        }
        this.knockOut(p);
        tally(f.by, 'hits');
        if (f.by.ghost && this.players.has(f.by.pid) && this.time < CLOSING) this.comeBack(f.by);
        return;
      }
    }
  }

  knockOut(p) {
    p.ghost = true;
    p.stun = 0;
    p.wait = 1.5;
    const w = this.cols * CELL, h = this.rows * CELL;
    const gaps = [p.x, w - p.x, p.y, h - p.y];
    const side = gaps.indexOf(Math.min(...gaps));
    if (side === 0) p.x = -EDGE;
    if (side === 1) p.x = w + EDGE;
    if (side === 2) p.y = -EDGE;
    if (side === 3) p.y = h + EDGE;
  }

  comeBack(p) {
    const burning = new Set(this.flames.map((f) => f.i));
    const cells = [];
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      if (this.free(c, r) && !burning.has(this.index(c, r))) cells.push([c, r, Math.hypot(c - p.home[0], r - p.home[1])]);
    }
    if (!cells.length) return;
    const [c, r] = cells.sort((a, b) => a[2] - b[2])[0];
    Object.assign(p, { ghost: false, x: (c + 0.5) * CELL, y: (r + 0.5) * CELL, safe: 2.5, stun: 0 });
    tally(p, 'comebacks');
  }

  closeIn() {
    const due = (time) => Math.max(0, Math.min(this.spiral.length, Math.ceil(((time - CLOSING) / (CLOSED - CLOSING)) * this.spiral.length)));
    for (const end = due(this.time + 1.5); this.warned < end; this.warned++) this.events.push([this.spiral[this.warned], -1]);
    for (const end = due(this.time); this.fallen < end; this.fallen++) {
      const i = this.spiral[this.fallen];
      this.set(i, STONE);
      this.bombs = this.bombs.filter((b) => this.index(...this.cellOf(b)) !== i && this.index(b.c, b.r) !== i);
      for (const p of this.players.values()) if (!p.ghost && this.index(...this.cellOf(p)) === i) this.knockOut(p);
    }
  }

  checkEnd() {
    const alive = this.teams.map((_, team) => [...this.players.values()].filter((p) => p.team === team && !p.ghost).length);
    if (alive.filter(Boolean).length > 1) return;
    // A short moment to see what happened. It also decides close calls together.
    this.ending ??= this.time + 0.6;
    if (this.time < this.ending) return;
    this.result = { winner: alive.some(Boolean) ? alive.findIndex(Boolean) : null, teams: this.teams, alive };
  }

  setup() {
    return {
      cols: this.cols, rows: this.rows, cell: CELL, closing: CLOSING, closed: CLOSED, teams: this.teams, grid: this.grid,
      warned: this.spiral.slice(this.fallen, this.warned),
    };
  }

  snapshot() {
    const events = this.events;
    this.events = [];
    return {
      t: 's', time: Math.round(this.time * 1000), events, flames: [...new Set(this.flames.map((f) => f.i))],
      p: [...this.players.values()].map((p) => [p.pid, round1(p.x), round1(p.y), p.ghost ? 1 : 0, p.stun > 0 ? 1 : 0, p.safe > 0 ? 1 : 0, p.vest ? 1 : 0, p.chickens, round1(p.wait)]),
      b: this.bombs.map((b) => [b.id, round1(b.x), round1(b.y), b.kind, round1(b.fuse), round1(b.fly)]),
    };
  }
}
