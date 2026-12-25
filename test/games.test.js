import assert from 'node:assert/strict';
import { test } from 'node:test';
import { giveAwards } from '../src/games/awards.js';
import { Banana } from '../src/games/banana.js';
import { Brawl } from '../src/games/brawl.js';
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

for (const [name, Game, limit] of [['banana', Banana, 150], ['brawl', Brawl, 190], ['paint', Paint, 90], ['snake', Snake, 110]]) {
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
