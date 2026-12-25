import assert from 'node:assert/strict';
import { test } from 'node:test';
import { platformAt } from '../public/shared/course.js';
import { RopeGang } from '../src/games/rope-gang.js';

const DT = 1 / 30;
const ids = (n) => Array.from({ length: n }, (_, i) => i + 1);
const run = (game, seconds, each = () => {}) => {
  for (let t = 0; t < seconds && !game.result; t += DT) { each(game); game.step(DT); }
};
const over = (f, x, y) => Math.abs(x - f.x) < f.w / 2 && Math.abs(y - f.y) < f.h / 2;

// A simple bot: head for the next platform, jump at the edge, press plates at closed gates.
function steer(game) {
  const platforms = game.course.platforms.map((p) => platformAt(p, game.hazardTime));
  let index = 0;
  for (const p of game.players.values()) {
    index++;
    if (p.state === 1) continue;
    const here = p.platform ?? platforms.findIndex((f) => p.y > f.y - f.h / 2);
    let target = platforms[here];
    const gateIndex = game.course.gates.findIndex((g, i) => !game.gates[i].open && p.y > g.y && p.y - g.y < 170);
    if (gateIndex >= 0) {
      target = game.course.gates[gateIndex].plates[index % 2];
    } else if (!target?.goal) {
      target = platforms[here + 1];
    }
    if (!target) continue;
    const dx = target.x - p.x, dy = target.y - p.y;
    if (Math.hypot(dx, dy) < 6) { game.input(p.pid, 0, 0); continue; }
    const d = Math.hypot(dx, dy);
    game.input(p.pid, dx / d, dy / d);
    const ax = p.x + (dx / d) * 18, ay = p.y + (dy / d) * 18;
    const landing = target.w && Math.abs(p.y - target.y) < target.h / 2 + 85 && Math.abs(p.x - target.x) < target.w / 2 + 25;
    if (!platforms.some((f) => over(f, ax, ay))) landing ? game.jump(p.pid) : game.input(p.pid, 0, 0);
  }
}

test('ropes are 3-4 people for every normal group size', () => {
  for (let n = 1; n <= 20; n++) {
    const sizes = new RopeGang(ids(n), { level: 1, failures: 0 }).ropes.map((r) => r.members.length);
    assert.equal(sizes.reduce((a, b) => a + b), n);
    assert.ok(Math.max(...sizes) <= 4);
    if (n >= 6) assert.ok(Math.min(...sizes) >= 3, `${n}: ${sizes}`);
  }
});

test('a fallen player hangs on the rope and can be pulled back up', () => {
  const game = new RopeGang(ids(2), { level: 1, failures: 0 });
  run(game, 3.1);
  const [a, b] = game.players.values();
  Object.assign(a, { x: 150, y: 0 });
  Object.assign(b, { x: 200, y: 0 });
  game.step(DT);
  assert.equal(b.state, 2);
  run(game, 2, () => game.input(a.pid, -1, 0));
  assert.equal(b.state, 0);
  assert.equal(game.rescues, 1);
});

test('a rope that falls completely restarts at the checkpoint and the game gets easier', () => {
  const game = new RopeGang(ids(3), { level: 1, failures: 0 });
  run(game, 3.1);
  for (const p of game.players.values()) Object.assign(p, { x: 400, y: 0 });
  run(game, 1);
  assert.equal(game.wipes, 1);
  assert.ok(game.ease < 1);
  assert.ok([...game.players.values()].every((p) => p.state === 0));
});

test('someone leaving mid-round keeps the rope intact', () => {
  const game = new RopeGang(ids(3), { level: 1, failures: 0 });
  run(game, 4);
  game.remove(game.ropes[0].members[1]);
  run(game, 2);
  assert.equal(game.ropes[0].members.length, 2);
});

test('simple bots can finish the courses', (t) => {
  for (const [players, level] of [[1, 1], [2, 1], [4, 1], [7, 2], [12, 3], [12, 8], [20, 5]]) {
    let won = 0, seconds = 0, wipes = 0;
    for (let i = 0; i < 20; i++) {
      const game = new RopeGang(ids(players), { level, failures: 0 });
      run(game, 400, steer);
      if (game.result.won) { won++; seconds += game.result.seconds; }
      wipes += game.wipes;
    }
    t.diagnostic(`${players} players, level ${level}: ${won}/20 won, avg ${Math.round(seconds / won)}s, ${wipes / 20} falls`);
    assert.ok(won >= 10, `${players} players, level ${level}: only ${won}/20`);
  }
});
