import assert from 'node:assert/strict';
import { test } from 'node:test';
import { giveAwards } from '../src/games/awards.js';
import { outline } from '../public/games/outline.js';
import { Banana } from '../src/games/banana.js';
import { Bomber } from '../src/games/bomber.js';
import { Brawl } from '../src/games/brawl.js';
import { Panic } from '../src/games/panic.js';
import { Party } from '../src/games/party.js';
import { Paint } from '../src/games/paint.js';
import { Snake } from '../src/games/snake.js';

const DT = 1 / 30;
const ids = (n) => Array.from({ length: n }, (_, i) => i + 1);
const rnd = () => Math.random() * 2 - 1;

// Plays a full game with the given bot and checks every message for broken numbers.
function playOut(game, bot, maxSeconds) {
  let t = 0;
  for (; t < maxSeconds && !game.result; t += DT) {
    for (const p of game.players.values()) bot(game, p);
    game.step(DT);
    const text = JSON.stringify(game.snapshot());
    assert.ok(!text.includes('null,') || text.includes('"winner":null'), text);
  }
  assert.ok(game.result, `not finished after ${maxSeconds}s`);
  return t;
}

const bots = {
  banana(game, p) {
    if (game.phase === 'aim' && !p.ready && Math.random() < 0.02) {
      game.input(p.pid, (p.team ? -1 : 1) * (0.3 + Math.random() * 0.4), -0.3 - Math.random() * 0.5);
      game.jump(p.pid);
    }
  },
  bomber(game, p) {
    const [c, r] = game.cellOf(p);
    if (!p.ghost) assert.ok(game.open(c, r), 'nobody walks into a wall');
    const danger = (x, y) => game.bombs.some((b) => (b.c === x && Math.abs(b.r - y) <= b.range) || (b.r === y && Math.abs(b.c - x) <= b.range));
    if (danger(c, r) || Math.random() < 0.08) {
      const ways = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => game.free(c + dx, r + dy));
      const [dx, dy] = ways.find(([dx, dy]) => !danger(c + dx, r + dy)) ?? ways[Math.floor(Math.random() * ways.length)] ?? [rnd(), rnd()];
      game.input(p.pid, dx, dy);
    }
    if (Math.random() < 0.05) game.jump(p.pid);
  },
  party(game, p) {
    let goal = null, near = Infinity;
    for (const [x, y] of game.food.values()) {
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < near) { near = d; goal = [x, y]; }
    }
    if (goal) game.input(p.pid, goal[0] - p.x, goal[1] - p.y);
    if (Math.random() < 0.01) game.jump(p.pid);
  },
  panic(game, p) {
    if (game.asteroid > 0 && Math.random() < 0.1) game.jump(p.pid);
    for (const q of game.players.values()) {
      const control = q.order && game.controls[q.order.id];
      if (control?.pid === p.pid && Math.random() < 0.01) game.act(p.pid, control.id, q.order.value);
    }
  },
  brawl(game, p) {
    const foe = [...game.players.values()].find((q) => q.team !== p.team && q.alive);
    if (Math.random() < 0.1) game.input(p.pid, foe && Math.random() < 0.7 ? Math.sign(foe.x - p.x) : rnd(), Math.random() < 0.4 ? -1 : 0);
    if (Math.random() < 0.1) game.jump(p.pid);
  },
  paint(game, p) {
    if (Math.random() < 0.04) game.input(p.pid, rnd(), rnd());
    if (p.trail.length > 14) game.input(p.pid, p.home.c * 16 + 8 - p.x, p.home.r * 16 + 8 - p.y);
  },
  snake(game, p) {
    const near = (list) => list.reduce((a, b) => (Math.hypot(a.x - p.x, a.y - p.y) < Math.hypot(b.x - p.x, b.y - p.y) ? a : b));
    const caught = [...game.players.values()].filter((q) => q.caught);
    const snake = near(game.snakes);
    const d = Math.hypot(snake.x - p.x, snake.y - p.y);
    const goal = d < 70 ? { x: 2 * p.x - snake.x, y: 2 * p.y - snake.y } : near(caught.length ? caught : game.fruits);
    game.input(p.pid, goal.x - p.x, goal.y - p.y);
    if (d < 45) game.jump(p.pid);
  },
};

for (const [name, Game, limit] of [['banana', Banana, 150], ['bomber', Bomber, 92], ['party', Party, 95], ['panic', Panic, 420], ['brawl', Brawl, 190], ['paint', Paint, 90], ['snake', Snake, 110]]) {
  test(`${name}: always ends, for every group size`, (t) => {
    let seconds = 0, runs = 0;
    const wins = {}, seen = {};
    for (const n of [2, 3, 5, 8, 12, 20]) for (let i = 0; i < 8; i++) {
      const game = new Game(ids(n), { level: 1 + (i % 5), failures: 0 });
      seconds += playOut(game, bots[name], limit);
      runs++;
      const awards = giveAwards(name, game.players);
      assert.deepEqual(awards.map((a) => a.pid).sort((a, b) => a - b), ids(n));
      assert.equal(new Set(awards.map((a) => a.title)).size, n, 'every comment is used once');
      assert.ok(!/NaN|undefined/.test(JSON.stringify(awards)));
      for (const a of awards) seen[a.title] = (seen[a.title] || 0) + 1;
      const outcome = game.result.winner ?? game.result.won ?? game.result.most ?? 'draw';
      wins[outcome] = (wins[outcome] || 0) + 1;
    }
    t.diagnostic(JSON.stringify(seen));
    t.diagnostic(`avg ${Math.round(seconds / runs)}s, outcomes ${JSON.stringify(wins)}`);
  });

  test(`${name}: ends even when nobody touches the phone, or most people leave`, () => {
    playOut(new Game(ids(5), { level: 1, failures: 0 }), () => {}, limit);
    const game = new Game(ids(4), { level: 1, failures: 0 });
    for (let i = 0; i < 150; i++) game.step(DT);
    for (const pid of [2, 3, 4]) game.remove(pid);
    playOut(game, () => {}, limit);
  });
}

test('paint: closing a loop fills the inside, crossing an enemy line sends them home', () => {
  const game = new Paint([1, 2]);
  const [a, b] = game.players.values();
  const cell = (c, r) => r * game.cols + c;
  const { c, r } = a.home, dir = a.team ? 1 : -1;
  const path = [];
  for (let i = 3; i <= 7; i++) path.push(cell(c - 2, r + dir * i));
  for (let x = c - 1; x <= c + 2; x++) path.push(cell(x, r + dir * 7));
  for (let i = 6; i >= 3; i--) path.push(cell(c + 2, r + dir * i));
  for (const i of path) game.enter(a, i);
  game.enter(a, cell(c + 2, r + dir * 2));
  assert.equal(game.owner[cell(c, r + dir * 5)], a.team + 1);
  assert.equal(game.owner[cell(c, r + dir * 9)], 0);

  game.enter(a, cell(c, r + dir * 8));
  game.enter(b, cell(c, r + dir * 8));
  assert.ok(a.out > 0);
  assert.equal(game.trail[cell(c, r + dir * 8)], b.pid);
});

function bomberMap() {
  const game = new Bomber([1, 2]);
  game.grid = game.grid.map((v) => (v === 2 ? 0 : v));
  game.time = 0;
  const [a, b] = game.players.values();
  return { game, a, b };
}
const put = (p, c, r) => Object.assign(p, { x: (c + 0.5) * 40, y: (r + 0.5) * 40 });

test('bomber: steers around corners even when the thumb is off by half a cell', () => {
  const { game, a } = bomberMap();
  put(a, 0, 4);
  a.y -= 17; // on the way past the opening in row 4
  game.input(a.pid, 1, 0);
  for (let i = 0; i < 30; i++) game.step(DT);
  assert.equal(game.cellOf(a)[1], 4);
  assert.ok(a.x > 80);
});

test('bomber: own bomb only stuns, enemy bomb makes a ghost, a ghost can come back', () => {
  const { game, a, b } = bomberMap();
  const c = new Bomber([1, 2, 3, 4]);
  put(a, 0, 6); put(b, 8, 0);
  game.jump(a.pid);
  for (let i = 0; i < 75; i++) game.step(DT);
  assert.ok(a.stun > 0 && !a.ghost);

  c.grid = c.grid.map((v) => (v === 2 ? 0 : v));
  c.time = 0;
  const [p, mate] = c.teams[0].map((pid) => c.players.get(pid)), [foe, foe2] = c.teams[1].map((pid) => c.players.get(pid));
  put(p, 0, 6); put(mate, 1, 6); put(foe, 0, 7); put(foe2, 8, 0);
  c.jump(p.pid);
  for (let i = 0; i < 75; i++) c.step(DT);
  assert.ok(foe.ghost && !mate.ghost && !mate.stun, 'only the enemy is out');

  p.safe = 0;
  c.explode({ by: foe, team: foe.team, kind: 'small', c: c.cellOf(p)[0], r: c.cellOf(p)[1], range: 1, id: 999 });
  c.step(DT);
  assert.ok(p.ghost && !foe.ghost, 'the ghost swapped places');
});

test('bomber: kicks and own-bomb mishaps are counted once', () => {
  const { game, a } = bomberMap();
  put(a, 0, 6);
  a.kick = true;
  const bomb = (c, r, id) => ({ id, by: a, team: a.team, kind: 'bomb', c, r, x: (c + 0.5) * 40, y: (r + 0.5) * 40, fuse: 9, range: 2, slide: null, fly: 0 });
  game.bombs = [bomb(1, 6, 1), bomb(2, 6, 2)];
  game.input(a.pid, 1, 0);
  for (let i = 0; i < 30; i++) game.step(DT);
  assert.equal(a.stats?.kicks ?? 0, 0, 'a blocked bomb does not move');

  game.bombs = [];
  game.input(a.pid, 0, 0);
  game.explode(bomb(0, 6, 3));
  game.explode(bomb(0, 6, 4));
  for (let i = 0; i < 20; i++) game.step(DT);
  assert.equal(a.stats.oops, 1);
});

test('up to 3 players everyone is alone, from 4 there are two teams', () => {
  for (const Game of [Banana, Bomber, Brawl, Paint, Party]) {
    for (const [n, sides] of [[2, 2], [3, 3], [4, 2], [7, 2]]) {
      const game = new Game(ids(n), { level: 1, failures: 0 });
      assert.equal(game.teams.length, sides, `${Game.name} with ${n}`);
      assert.deepEqual(game.teams.flat().sort((a, b) => a - b), ids(n));
    }
  }
});

test('paint outline: one loop per area, one more per hole, every side exactly once', () => {
  const shape = (rows) => outline(rows[0].length, rows.length, (i) => rows.join('')[i] === '#');
  assert.equal(shape(['##', '##']).length, 1);
  assert.equal(shape(['###', '#.#', '###']).length, 2);
  assert.equal(shape(['#.#']).length, 2);
  assert.equal(shape(['#.', '.#']).flat().length, 8);
  assert.equal(shape(['###', '#.#', '###']).flat().length, 16);
});

test('paint: the first side to own 60% of the map wins at once', () => {
  const game = new Paint([1, 2]);
  const [a] = game.players.values();
  game.time = 1;
  game.owner.fill(0); // without the starting squares, so the share is exact
  game.owner.fill(a.team + 1, 0, Math.ceil(game.owner.length * 0.59));
  game.captured = true;
  game.step(DT);
  assert.equal(game.result, null);
  game.owner.fill(a.team + 1, 0, Math.ceil(game.owner.length * 0.61));
  game.captured = true;
  game.step(DT);
  assert.equal(game.result.winner, a.team);
});

test('party: a crash turns the snake into food and it comes back short; teammates pass through', () => {
  const game = new Party([1, 2, 3, 4]);
  game.time = 1;
  const [a, mate] = game.teams[0].map((pid) => game.players.get(pid));
  const [foe] = game.teams[1].map((pid) => game.players.get(pid));
  for (const p of game.players.values()) Object.assign(p, { safe: 0, x: 100 + p.pid * 80, y: 100, path: [[100 + p.pid * 80, 100]] });
  Object.assign(a, { x: 300, y: 400, length: 20, path: [[300, 400]] });
  mate.path = [[mate.x, mate.y], [300, 400]];
  game.food.clear();
  game.step(DT);
  assert.equal(a.dead, 0, 'a teammate is no obstacle');
  foe.path = [[foe.x, foe.y], [a.x, a.y - 3]];
  game.step(DT);
  assert.ok(a.dead > 0);
  assert.equal(a.length, 5);
  assert.ok([...game.food.values()].some((f) => f[2] === 1));
  for (let i = 0; i < 70; i++) game.step(DT);
  assert.ok(a.dead <= 0);
});

test('party: scissors trim the longest rival, length 50 ends the round', () => {
  const game = new Party([1, 2]);
  const [a, b] = game.players.values();
  game.time = 1;
  b.length = 30;
  game.use(a, 'scissors');
  assert.equal(b.length, 21);
  a.length = 50;
  game.food.clear();
  game.step(DT);
  assert.equal(game.result.winner, a.team);
});

test('panic: every control has its own name, and only its owner can work it', () => {
  const game = new Panic(ids(20), { level: 1, failures: 0 });
  assert.equal(new Set(game.controls.map((c) => c.name)).size, 80);
  game.time = 1;
  game.step(DT);
  const boss = game.players.get(1);
  const { id, value } = boss.order;
  const owner = game.controls[id].pid;
  game.act(owner === 1 ? 2 : 1, id, value);
  assert.equal(game.done, 0);
  game.act(owner, id, value);
  assert.equal(game.done, 1);
  assert.equal(boss.order, null);
});

test('panic: an asteroid costs a heart unless most people react', () => {
  for (const [tappers, lost] of [[3, 0], [2, 1]]) {
    const game = new Panic(ids(4), { level: 1, failures: 0 });
    game.time = 1;
    game.asteroidIn = 0;
    game.step(DT);
    const hearts = game.health;
    for (let pid = 1; pid <= tappers; pid++) game.jump(pid);
    for (let i = 0; i < 150; i++) game.step(DT);
    assert.equal(hearts - game.health, lost);
  }
});
