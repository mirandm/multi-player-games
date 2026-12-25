import { tally } from './awards.js';
import { splitTeams } from './teams.js';

const RUN = 145, JUMP = 350, GRAVITY = 850;
const FIGHTS = 5;
const WEAPONS = {
  fist: { power: 230, reach: 36, wait: 0.35 },
  fish: { power: 400, reach: 54, wait: 0.45, uses: 5 },
  snow: { power: 250, shot: 430, wait: 0.25, uses: 7 },
  rocket: { power: 430, shot: 300, blast: 75, wait: 0.7, uses: 2 },
};
const DROPS = ['fish', 'snow', 'rocket'];
const round1 = (n) => Math.round(n * 10) / 10;

export class Brawl {
  static min = 2;

  constructor(pids) {
    const scale = Math.sqrt(Math.max(1, pids.length / 6));
    this.width = Math.round(380 * scale);
    this.height = Math.round(600 * scale);
    this.time = -3;
    this.fight = 0;
    this.result = null;
    this.booms = [];
    this.nextId = 1;
    this.players = new Map(pids.map((pid) => [pid, { pid, stars: 0, ix: 0, iy: 0 }]));
    this.startFight();
  }

  // Every fight has new teams, so nobody stays the victim for long.
  startFight() {
    this.fight++;
    this.clock = -(this.fight === 1 ? 3 : 1.5);
    this.pause = null;
    this.winner = null;
    this.items = [];
    this.shots = [];
    this.nextDrop = 1;
    this.changed = true;
    this.platforms = this.buildArena();
    this.teams = splitTeams([...this.players.keys()]);
    const most = Math.max(...this.teams.map((t) => t.length));
    this.teams.forEach((members, team) => members.forEach((pid, i) => {
      const base = this.platforms[0];
      const share = base.w / this.teams.length;
      const x = base.x - base.w / 2 + team * share + 8 + ((i + 0.5) / members.length) * (share - 16);
      Object.assign(this.players.get(pid), {
        team, x, y: base.y, vx: 0, vy: 0, face: x > base.x ? -1 : 1, on: 0, airJump: true, upHeld: false,
        stun: 0, wait: 0, swing: 0, hits: 0, alive: true, weapon: 'fist', uses: 0, wantHit: 0,
        weight: most / members.length, lastHit: -9, // the smaller team is harder to push
      });
    }));
  }

  buildArena() {
    const W = this.width, platforms = [{ x: W / 2, y: this.height * 0.8, w: W * 0.8 }];
    const tiers = Math.floor((this.height * 0.5) / 62);
    for (let i = 1; i <= tiers; i++) {
      const y = this.height * 0.8 - i * 62;
      if (i % 2) for (const side of [0.22, 0.78]) platforms.push({ x: W * (side + (Math.random() - 0.5) * 0.1), y, w: W * (0.2 + Math.random() * 0.12) });
      else platforms.push({ x: W * (0.4 + Math.random() * 0.2), y, w: W * (0.25 + Math.random() * 0.2) });
    }
    // The arena falls apart piece by piece. That ends every fight, even if nobody hits anybody.
    const order = platforms.map((_, i) => i).sort(() => Math.random() - 0.5);
    order.forEach((index, i) => { platforms[index].fallAt = 10 + (i / Math.max(1, order.length - 1)) * 17; });
    return platforms.map((p) => ({
      ...p, x: Math.round(p.x), y: Math.round(p.y), w: Math.round(p.w), move: Math.random() < 0.25 && p.w < W * 0.5 ? 35 : 0,
    }));
  }

  input(pid, x, y) {
    const p = this.players.get(pid);
    if (!p) return;
    p.ix = Math.max(-1, Math.min(1, x));
    p.iy = Math.max(-1, Math.min(1, y));
  }

  jump(pid) {
    const p = this.players.get(pid);
    if (p) p.wantHit = 0.2;
  }

  remove(pid) {
    this.players.delete(pid);
  }

  platformX(p) {
    return p.x + (p.move ? Math.sin(Math.max(0, this.clock)) * p.move : 0);
  }

  step(dt) {
    this.time += dt;
    this.clock += dt;
    if (this.clock < 0) return;

    this.nextDrop -= dt;
    if (this.nextDrop <= 0 && this.clock < 24) {
      this.nextDrop = 12 / (this.players.size + 3);
      this.items.push({ id: this.nextId++, x: 30 + Math.random() * (this.width - 60), y: -20, kind: DROPS[Math.floor(Math.random() * DROPS.length)] });
    }
    for (const item of this.items) {
      const y = item.y + 90 * dt;
      if (!this.landing(item.x, item.y, y)) item.y = y;
    }
    this.items = this.items.filter((item) => item.y < this.height + 60);

    for (const p of this.players.values()) if (p.alive) this.move(p, dt);
    for (const p of this.players.values()) if (p.alive && p.wantHit > 0 && p.wait <= 0 && p.stun <= 0) this.attack(p);
    for (const s of this.shots) this.moveShot(s, dt);
    this.shots = this.shots.filter((s) => !s.done);
    this.checkEnd(dt);
  }

  landing(x, from, to) {
    return this.platforms.find((f) => this.clock < f.fallAt && from <= f.y + 2 && to >= f.y && Math.abs(x - this.platformX(f)) < f.w / 2 + 5);
  }

  move(p, dt) {
    p.stun = Math.max(0, p.stun - dt);
    p.wait = Math.max(0, p.wait - dt);
    p.swing = Math.max(0, p.swing - dt);
    p.wantHit = Math.max(0, p.wantHit - dt);
    const free = p.stun <= 0;
    const grip = !free ? 0.8 : p.on !== null ? 11 : 5;
    p.vx += ((free ? p.ix : 0) * RUN - p.vx) * Math.min(1, grip * dt);
    if (free && Math.abs(p.ix) > 0.2) p.face = Math.sign(p.ix);

    const up = p.iy < -0.5;
    if (free && up && !p.upHeld && (p.on !== null || p.airJump)) {
      if (p.on === null) p.airJump = false;
      p.vy = -JUMP;
      tally(p, 'jumps');
      p.on = null;
    }
    p.upHeld = up;
    p.vy = Math.min(600, p.vy + GRAVITY * dt);

    if (p.on !== null && this.platforms[p.on].move) {
      const f = this.platforms[p.on];
      p.x += (Math.sin(this.clock) - Math.sin(Math.max(0, this.clock - dt))) * f.move;
    }
    p.x += p.vx * dt;
    const to = p.y + p.vy * dt;
    const dropping = p.iy > 0.75;
    const floor = p.vy >= 0 && !dropping && this.landing(p.x, p.y, to);
    if (floor) {
      p.y = floor.y;
      p.vy = 0;
      p.on = this.platforms.indexOf(floor);
      p.airJump = true;
    } else {
      p.y = dropping && p.on !== null ? to + 3 : to;
      p.on = null;
    }
    if (p.y > this.height + 50 || p.x < -90 || p.x > this.width + 90) {
      p.alive = false;
      // Only a dive if nobody pushed and there was still ground to stand on.
      if (this.clock - p.lastHit > 2.5 && this.clock < 14) tally(p, 'dives');
    }

    const item = this.items.find((i) => Math.abs(i.x - p.x) < 22 && Math.abs(i.y - 14 - (p.y - 16)) < 28);
    if (item && p.weapon === 'fist') {
      this.items.splice(this.items.indexOf(item), 1);
      p.weapon = item.kind;
      tally(p, 'grabs');
      p.uses = WEAPONS[item.kind].uses;
    }
  }

  attack(p) {
    const weapon = WEAPONS[p.weapon];
    p.wantHit = 0;
    p.wait = weapon.wait;
    p.swing = 0.2;
    if (weapon.blast) tally(p, 'rockets');
    if (weapon.shot) {
      this.shots.push({ id: this.nextId++, kind: p.weapon, owner: p.pid, team: p.team, x: p.x + p.face * 16, y: p.y - 20, vx: p.face * weapon.shot, vy: p.weapon === 'snow' ? -50 : 0, age: 0 });
      p.vx -= p.face * (weapon.blast ? 160 : 25);
    } else {
      for (const q of this.players.values()) {
        const ahead = (q.x - p.x) * p.face;
        if (q.team !== p.team && q.alive && ahead > -10 && ahead < weapon.reach && Math.abs(q.y - p.y) < 34) this.push(q, p.face, weapon.power, p, p.weapon);
      }
    }
    if (weapon.uses && --p.uses <= 0) p.weapon = 'fist';
  }

  moveShot(s, dt) {
    const weapon = WEAPONS[s.kind];
    s.age += dt;
    if (s.kind === 'snow') s.vy += 260 * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    const hit = [...this.players.values()].find((q) => q.alive && q.team !== s.team && Math.abs(q.x - s.x) < 15 && Math.abs(q.y - 17 - s.y) < 22);
    const wall = this.platforms.some((f) => this.clock < f.fallAt && Math.abs(s.y - f.y - 6) < 6 && Math.abs(s.x - this.platformX(f)) < f.w / 2);
    if (!hit && !wall && s.age < 2) return;
    s.done = true;
    if (!weapon.blast) {
      if (hit) this.push(hit, Math.sign(s.vx), weapon.power, this.players.get(s.owner), s.kind);
      return;
    }
    this.booms.push([Math.round(s.x), Math.round(s.y), weapon.blast]);
    for (const q of this.players.values()) {
      if (!q.alive || (q.team === s.team && q.pid !== s.owner)) continue;
      if (Math.hypot(q.x - s.x, q.y - 17 - s.y) < weapon.blast) this.push(q, Math.sign(q.x - s.x) || 1, weapon.power, this.players.get(s.owner), s.kind);
    }
  }

  // Hits only push. Each one pushes a bit further than the last.
  push(q, dir, power, by, kind) {
    if (by && by !== q) {
      tally(by, 'pushes');
      if (kind === 'fish' || kind === 'snow') tally(by, kind);
      tally(q, 'ouch');
    }
    q.lastHit = this.clock;
    const force = (power * (1 + q.hits * 0.12)) / q.weight;
    q.hits++;
    q.vx = dir * force;
    q.vy = -force * 0.6;
    q.on = null;
    q.stun = 0.4;
  }

  checkEnd(dt) {
    if (this.pause !== null) {
      this.pause -= dt;
      if (this.pause > 0) return;
      if (this.fight < FIGHTS && this.players.size > 1) return this.startFight();
      const most = Math.max(...[...this.players.values()].map((p) => p.stars));
      this.result = { stars: [...this.players.values()].map((p) => [p.pid, p.stars]), most };
      return;
    }
    const standing = new Set([...this.players.values()].filter((p) => p.alive).map((p) => p.team));
    if (standing.size > 1) return;
    this.winner = standing.size ? [...standing][0] : -1;
    for (const p of this.players.values()) if (p.team === this.winner) p.stars++;
    this.pause = 2.5;
  }

  setup() {
    return { width: this.width, height: this.height, platforms: this.platforms, fight: this.fight, fights: FIGHTS, teams: this.teams };
  }

  snapshot() {
    const booms = this.booms;
    this.booms = [];
    return {
      t: 's', time: Math.round(this.time * 1000), clock: round1(this.clock * 10) / 10, fight: this.fight, winner: this.winner, booms,
      p: [...this.players.values()].map((p) =>
        [p.pid, round1(p.x), round1(p.y), p.alive ? 1 : 0, p.face, p.on !== null ? 1 : 0, p.stun > 0 ? 1 : 0, p.swing > 0 ? 1 : 0, p.weapon, p.stars]),
      b: this.shots.map((s) => [s.id, round1(s.x), round1(s.y), s.kind, Math.sign(s.vx)]),
      items: this.items.map((i) => [i.kind, Math.round(i.x), Math.round(i.y)]),
    };
  }
}
