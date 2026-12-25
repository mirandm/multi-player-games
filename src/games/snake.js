import { AIR_TIME, RADIUS } from '../../public/shared/course.js';
import { tally, tallyWalk } from './awards.js';

const WALK = 150;
const SECONDS = 100;
const GAP = 15; // distance between body parts
const round1 = (n) => Math.round(n * 10) / 10;

export class Snake {
  static min = 1;

  constructor(pids, { level, failures }) {
    const scale = Math.sqrt(Math.max(1, pids.length / 4));
    this.level = level;
    this.width = Math.round(420 * scale);
    this.height = Math.round(560 * scale);
    this.time = -3;
    this.result = null;
    this.rescues = 0;
    this.eaten = 0;
    this.need = Math.round(8 + pids.length * Math.min(8, 3.5 + level * 0.5));
    this.ease = Math.max(0.6, 0.88 ** failures);
    this.players = new Map(pids.map((pid, i) => [pid, {
      pid, x: this.width * ((i % 5) + 1) / 6, y: this.height - 40 - Math.floor(i / 5) * 36,
      vx: 0, vy: 0, ix: 0, iy: 0, air: 0, wantJump: 0, caught: false, safe: 3,
    }]));
    const count = 1 + (level >= 4 ? 1 : 0) + (pids.length >= 10 ? 1 : 0);
    this.snakes = Array.from({ length: count }, (_, i) => {
      const x = (this.width * (i + 1)) / (count + 1);
      return { angle: Math.PI / 2, x, y: 50, path: [[x, 50]], target: null, retarget: 0, chew: 0 };
    });
    this.fruits = Array.from({ length: 3 + Math.ceil(pids.length / 2) }, () => this.newFruit());
  }

  newFruit() {
    return { x: Math.round(30 + Math.random() * (this.width - 60)), y: Math.round(40 + Math.random() * (this.height - 80)), kind: Math.floor(Math.random() * 4) };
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
    if (p) p.wantJump = 0.18;
  }

  remove(pid) {
    this.players.delete(pid);
  }

  step(dt) {
    this.time += dt;
    if (this.time < 0) return;
    const players = [...this.players.values()];

    for (const p of players) if (!p.caught) this.walk(p, dt);
    for (const snake of this.snakes) this.moveSnake(snake, players, dt);
    for (const p of players) if (!p.caught) this.touch(p);
    for (const p of players) {
      const helper = p.caught && players.find((q) => !q.caught && Math.hypot(q.x - p.x, q.y - p.y) < 34);
      if (!helper) continue;
      tally(helper, 'freed');
      p.caught = false;
      p.safe = 1.5;
      this.rescues++;
    }

    const won = this.eaten >= this.need;
    if (won || this.time >= SECONDS || players.every((p) => p.caught)) {
      this.result = {
        won, level: this.level, seconds: Math.round(this.time), rescues: this.rescues,
        progress: won ? 100 : Math.min(99, Math.floor((100 * this.eaten) / this.need)),
      };
    }
  }

  walk(p, dt) {
    tallyWalk(p, dt);
    p.air = Math.max(0, p.air - dt);
    p.safe = Math.max(0, p.safe - dt);
    p.wantJump = Math.max(0, p.wantJump - dt);
    if (p.wantJump > 0 && p.air <= 0) {
      p.air = AIR_TIME;
      tally(p, 'jumps');
      p.wantJump = 0;
    }
    const grip = p.air > 0 ? 4 : 12;
    p.vx += (p.ix * WALK - p.vx) * Math.min(1, grip * dt);
    p.vy += (p.iy * WALK - p.vy) * Math.min(1, grip * dt);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.air <= 0) {
      for (const snake of this.snakes) for (const [x, y] of this.body(snake)) {
        const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy) || 1;
        if (d > RADIUS + 10) continue;
        p.x = x + (dx / d) * (RADIUS + 10);
        p.y = y + (dy / d) * (RADIUS + 10);
      }
    }
    p.x = Math.max(RADIUS, Math.min(this.width - RADIUS, p.x));
    p.y = Math.max(RADIUS, Math.min(this.height - RADIUS, p.y));
  }

  body(snake) {
    return snake.path.slice(2, 12 + Math.floor(Math.max(0, this.time) / 4) + this.level);
  }

  moveSnake(snake, players, dt) {
    snake.chew = Math.max(0, snake.chew - dt);
    snake.retarget -= dt;
    const free = players.filter((p) => !p.caught && p.safe <= 0);
    if (snake.retarget <= 0 || !free.includes(snake.target)) {
      // It keeps changing its mind, so it never hunts the same person for long.
      const others = free.filter((p) => p !== snake.target);
      snake.target = others[Math.floor(Math.random() * others.length)] ?? free[0] ?? null;
      snake.retarget = 2.5 + Math.random() * 2.5;
    }
    if (snake.chew > 0) return;
    if (snake.target) tally(snake.target, 'hunted', dt);
    const goal = snake.target ?? { x: this.width / 2, y: this.height / 2 };
    const wanted = Math.atan2(goal.y - snake.y, goal.x - snake.x);
    const turn = Math.atan2(Math.sin(wanted - snake.angle), Math.cos(wanted - snake.angle));
    snake.angle += Math.max(-2.4 * dt, Math.min(2.4 * dt, turn));
    const speed = Math.min(145, 92 + this.level * 6 + this.time * 0.25) * this.ease;
    snake.x = Math.max(12, Math.min(this.width - 12, snake.x + Math.cos(snake.angle) * speed * dt));
    snake.y = Math.max(12, Math.min(this.height - 12, snake.y + Math.sin(snake.angle) * speed * dt));

    // The body follows the head like a chain.
    snake.path[0] = [snake.x, snake.y];
    if (snake.path.length < 60) snake.path.push([...snake.path.at(-1)]);
    for (let i = 1; i < snake.path.length; i++) {
      const [ax, ay] = snake.path[i - 1], [bx, by] = snake.path[i];
      const d = Math.hypot(bx - ax, by - ay);
      if (d > GAP) snake.path[i] = [ax + ((bx - ax) / d) * GAP, ay + ((by - ay) / d) * GAP];
    }
  }

  touch(p) {
    this.fruits.forEach((fruit, i) => {
      if (Math.hypot(fruit.x - p.x, fruit.y - p.y) > RADIUS + 14) return;
      this.eaten++;
      tally(p, 'fruit');
      this.fruits[i] = this.newFruit();
    });
    if (p.safe > 0 || p.air > 0) return;
    for (const snake of this.snakes) {
      if (snake.chew > 0 || Math.hypot(snake.x - p.x, snake.y - p.y) > RADIUS + 14) continue;
      p.caught = true;
      tally(p, 'caught');
      p.vx = p.vy = 0;
      snake.chew = 1.2;
      return;
    }
  }

  setup() {
    return { width: this.width, height: this.height, level: this.level, need: this.need, seconds: SECONDS };
  }

  snapshot() {
    return {
      t: 's', time: Math.round(this.time * 1000), eaten: this.eaten,
      fruits: this.fruits.map((f) => [f.x, f.y, f.kind]),
      p: [...this.players.values()].map((p) =>
        [p.pid, round1(p.x), round1(p.y), p.caught ? 2 : p.air > 0 ? 1 : 0, round1(p.air / AIR_TIME), p.safe > 0 ? 1 : 0]),
      snakes: this.snakes.map((s) => [[s.x, s.y], ...this.body(s)].flat().map(Math.round)),
    };
  }
}
