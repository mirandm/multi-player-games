import { AIR_TIME, RADIUS, ROPE, ballAt, platformAt, sweeperAngle } from '../../public/shared/course.js';
import { tally, tallyWalk } from './awards.js';
import { buildCourse } from './course.js';
import { shuffle } from './teams.js';

const WALK = 165;
const DANGLE = 8; // hanging people can hardly move, the others have to pull
const HOLD = 7; // seconds until a hanging player lets go and the whole rope falls
const GROUND = 0, AIR = 1, HANG = 2;
const EDGE = 5; // forgiveness at platform edges
const COUNTDOWN = 3;
const round1 = (n) => Math.round(n * 10) / 10;

export class RopeGang {
  static min = 1;

  constructor(pids, { level, failures }) {
    this.level = level;
    this.course = buildCourse(level);
    this.time = -COUNTDOWN;
    this.hazardTime = 0;
    this.limit = 50 + this.course.sections * 13;
    this.wipes = failures * 3; // a failed round makes the next one easier
    this.rescues = 0;
    this.result = null;
    this.gates = this.course.gates.map(() => ({ open: false, pressed: 0 }));

    const order = shuffle(pids);
    // Groups of 3-4 where the numbers allow it, as equal as possible.
    const count = Math.ceil(order.length / 4);
    this.ropes = Array.from({ length: count }, (_, r) => ({
      members: order.filter((_, i) => i % count === r),
      checkpoint: this.course.checkpoints[0],
      lost: 0,
      home: false,
    }));

    this.players = new Map();
    this.ropes.forEach((rope, r) => rope.members.forEach((pid, i) => {
      this.players.set(pid, {
        pid, x: (r - (count - 1) / 2) * 62, y: 50 - i * 32, vx: 0, vy: 0, ix: 0, iy: 0,
        state: GROUND, air: 0, wantJump: 0, stun: 0, safe: 1, hung: 0, platform: null, load: 1,
      });
    }));
  }

  // The more often the group falls, the slower the obstacles and the weaker the pull.
  get ease() {
    return Math.max(0.5, 1 - this.wipes * 0.06);
  }

  get hold() {
    return HOLD / this.ease;
  }

  input(pid, x, y) {
    const p = this.players.get(pid);
    if (!p) return;
    const length = Math.max(1, Math.hypot(x, y));
    p.ix = x / length;
    p.iy = y / length;
  }

  jump(pid) {
    const p = this.players.get(pid);
    if (p && this.time > 0) p.wantJump = 0.18;
  }

  remove(pid) {
    this.players.delete(pid);
    for (const rope of this.ropes) rope.members = rope.members.filter((m) => m !== pid);
    this.ropes = this.ropes.filter((rope) => rope.members.length);
  }

  step(dt) {
    this.time += dt;
    this.hazardTime += dt * this.ease;
    if (this.time < 0) return;

    const platforms = this.course.platforms.map((p) => platformAt(p, this.hazardTime));
    const players = [...this.players.values()];
    const chains = this.ropes.map((rope) => rope.members.map((pid) => this.players.get(pid)));

    for (const p of players) this.walk(p, platforms, dt);
    for (const p of players) if (p.state === GROUND && p.safe <= 0) this.hitHazards(p);
    for (const chain of chains) this.pullOnRope(chain, dt);
    this.keepApart(players);
    this.updateGates(players, dt);
    for (const p of players) this.updateFooting(p, platforms, dt);

    this.ropes.forEach((rope, i) => {
      const chain = chains[i];
      for (const p of chain) {
        const under = p.state === GROUND && this.course.platforms[p.platform];
        if (under?.checkpoint && under.y < rope.checkpoint.y) rope.checkpoint = under;
      }
      rope.lost = chain.every((p) => p.state === HANG) ? rope.lost + dt : 0;
      if (rope.lost > 0.6 || chain.some((p) => p.hung > this.hold)) this.respawn(rope, chain);
      rope.home = chain.every((p) => p.state === GROUND && this.course.platforms[p.platform]?.goal);
    });

    const won = this.ropes.every((rope) => rope.home);
    if (won || this.time >= this.limit) {
      this.result = {
        won,
        level: this.level,
        seconds: Math.round(this.time),
        rescues: this.rescues,
        progress: won ? 100 : Math.min(99, Math.round(100 * Math.min(...chains.map((c) => this.progress(c))))),
      };
    }
  }

  walk(p, platforms, dt) {
    p.stun = Math.max(0, p.stun - dt);
    p.safe = Math.max(0, p.safe - dt);
    p.wantJump = Math.max(0, p.wantJump - dt);

    if (p.state === GROUND && p.wantJump > 0) {
      p.state = AIR;
      p.air = AIR_TIME;
      p.wantJump = 0;
      p.platform = null;
      tally(p, 'jumps');
    }
    if (p.state === GROUND && p.platform !== null && this.course.platforms[p.platform].move) {
      const before = platformAt(this.course.platforms[p.platform], this.hazardTime - dt * this.ease);
      p.x += platforms[p.platform].x - before.x;
      p.y += platforms[p.platform].y - before.y;
    }

    if (p.state !== HANG) tallyWalk(p, dt);

    const speed = p.state === HANG ? DANGLE : WALK * p.load;
    const grip = p.stun > 0 ? 2 : p.state === AIR ? 9 : 12;
    p.vx += (p.ix * speed - p.vx) * Math.min(1, grip * dt);
    p.vy += (p.iy * speed - p.vy) * Math.min(1, grip * dt);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }

  hitHazards(p) {
    for (const s of this.course.sweepers) {
      const angle = sweeperAngle(s, this.hazardTime);
      const ax = Math.cos(angle), ay = Math.sin(angle);
      const dx = p.x - s.x, dy = p.y - s.y;
      const along = Math.max(-s.reach, Math.min(s.reach, dx * ax + dy * ay));
      if (Math.hypot(dx - along * ax, dy - along * ay) > RADIUS + 5) continue;
      // Throw in the direction the bar moves at this point.
      const turn = Math.sign(s.speed) * (along < 0 ? -1 : 1);
      this.knock(p, -ay * turn, ax * turn, 430);
    }
    for (const b of this.course.balls) {
      const at = ballAt(b, this.hazardTime);
      const dx = p.x - at.x, dy = p.y - at.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < RADIUS + b.r) this.knock(p, dx / d, dy / d, 380);
    }
  }

  knock(p, dx, dy, force) {
    tally(p, 'bumps');
    p.vx = dx * force;
    p.vy = dy * force;
    p.stun = 0.5;
    p.safe = 1;
  }

  pullOnRope(chain, dt) {
    const hanging = chain.filter((p) => p.state === HANG).length;
    const drag = 62 * Math.min(1.6, hanging / Math.max(1, chain.length - hanging)) * this.ease * dt;
    chain.forEach((p, i) => {
      p.load = 1;
      if (p.state !== GROUND) return;
      for (const other of [chain[i - 1], chain[i + 1]]) {
        if (other?.state !== HANG) continue;
        const d = Math.hypot(other.x - p.x, other.y - p.y) || 1;
        const dx = (other.x - p.x) / d, dy = (other.y - p.y) / d;
        p.load = 0.6;
        if (p.stun <= 0 && p.ix * dx + p.iy * dy < -0.3) {
          // Walking away from a hanging friend pulls them in.
          const pull = Math.min(d, 85 * dt);
          other.x -= dx * pull;
          other.y -= dy * pull;
        } else {
          // Anybody else next to them is dragged towards the edge.
          p.x += dx * drag;
          p.y += dy * drag;
        }
      }
    });

    // People who stand still or hang are easy to pull; people who walk are not.
    const give = chain.map((p) => (p.state === HANG ? 3 : p.state === AIR ? 2 : Math.hypot(p.ix, p.iy) < 0.1 ? 2.5 : 1));
    for (let pass = 0; pass < 6; pass++) {
      for (let i = 1; i < chain.length; i++) {
        const a = chain[i - 1], b = chain[i];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d <= ROPE) continue;
        const pull = (d - ROPE) / d / (give[i - 1] + give[i]);
        a.x += dx * pull * give[i - 1];
        a.y += dy * pull * give[i - 1];
        b.x -= dx * pull * give[i];
        b.y -= dy * pull * give[i];
      }
    }
  }

  keepApart(players) {
    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        const a = players[i], b = players[j];
        if (a.state !== GROUND || b.state !== GROUND) continue;
        const dx = b.x - a.x || 0.01, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d >= RADIUS * 2) continue;
        const push = ((RADIUS * 2 - d) / d) * 0.12;
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
      }
    }
  }

  updateGates(players, dt) {
    const needed = Math.min(2, players.length);
    this.course.gates.forEach((gate, i) => {
      const state = this.gates[i];
      if (state.open) return;
      const pressed = gate.plates.filter((plate) =>
        players.some((p) => p.state === GROUND && Math.hypot(p.x - plate.x, p.y - plate.y) < 24)).length;
      state.pressed = pressed >= needed ? state.pressed + dt : 0;
      state.open = state.pressed > 0.25;
      if (state.open) {
        for (const p of players) if (gate.plates.some((plate) => Math.hypot(p.x - plate.x, p.y - plate.y) < 24)) tally(p, 'plates');
      }
      if (!state.open) for (const p of players) p.y = Math.max(p.y, gate.y + RADIUS + 5);
    });
  }

  updateFooting(p, platforms, dt) {
    if (p.state === AIR) {
      p.air -= dt;
      if (p.air > 0) return;
    }
    const under = platforms.findIndex((f) =>
      Math.abs(p.x - f.x) < f.w / 2 + EDGE && Math.abs(p.y - f.y) < f.h / 2 + EDGE);
    if (under >= 0) {
      if (p.state === HANG && p.hung > 0.3) {
        this.rescues++;
        const { members } = this.ropes.find((rope) => rope.members.includes(p.pid));
        const i = members.indexOf(p.pid);
        for (const pid of [members[i - 1], members[i + 1]]) {
          const mate = this.players.get(pid);
          if (mate?.state === GROUND) tally(mate, 'saves');
        }
      }
      if (p.state === HANG) {
        // Set down a step away from the edge, so they don't slip off again at once.
        const f = platforms[under];
        const inside = (v, middle, size) => Math.max(middle - size / 2 + 12, Math.min(middle + size / 2 - 12, v));
        p.x = inside(p.x, f.x, f.w);
        p.y = inside(p.y, f.y, f.h);
        p.vx = p.vy = 0;
      }
      p.state = GROUND;
      p.platform = under;
      p.hung = 0;
    } else {
      if (p.hung <= 0.3 && p.hung + dt > 0.3) tally(p, 'falls');
      p.state = HANG;
      p.platform = null;
      p.hung += dt;
    }
  }

  respawn(rope, chain) {
    this.wipes++;
    rope.lost = 0;
    chain.forEach((p, i) => {
      Object.assign(p, {
        x: rope.checkpoint.x + (i - (chain.length - 1) / 2) * 34, y: rope.checkpoint.y,
        vx: 0, vy: 0, state: GROUND, air: 0, stun: 0, safe: 1, hung: 0,
        platform: this.course.platforms.indexOf(rope.checkpoint),
      });
    });
  }

  progress(chain) {
    const last = Math.max(...chain.map((p) => p.y));
    return Math.max(0, Math.min(1, last / this.course.goal.y));
  }

  setup() {
    return {
      level: this.level,
      limit: this.limit,
      course: this.course,
      ropes: this.ropes.map((rope) => rope.members),
    };
  }

  snapshot() {
    return {
      t: 's',
      time: Math.round(this.time * 1000),
      hazard: Math.round(this.hazardTime * 1000),
      rescues: this.rescues,
      gates: this.gates.map((g) => (g.open ? 1 : 0)),
      home: this.ropes.filter((rope) => rope.home).length,
      p: [...this.players.values()].map((p) =>
        [p.pid, round1(p.x), round1(p.y), p.state, p.state === AIR ? round1(p.air / AIR_TIME) : p.state === HANG ? Math.max(0, Math.round((1 - p.hung / this.hold) * 100) / 100) : 0]),
    };
  }
}
