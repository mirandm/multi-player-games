import assert from 'node:assert/strict';
import { test } from 'node:test';
import { platformAt, sweeperAngle } from '../public/shared/course.js';
import { RopeGang } from '../src/games/rope-gang.js';

const DT = 1 / 30;
const ids = (n) => Array.from({ length: n }, (_, i) => i + 1);
const run = (game, seconds, each = () => {}) => {
  for (let t = 0; t < seconds && !game.result; t += DT) { each(game); game.step(DT); }
};
const over = (f, x, y) => Math.abs(x - f.x) < f.w / 2 && Math.abs(y - f.y) < f.h / 2;

// A simple bot: head for the next platform, jump at the edge, press plates at closed gates.
function steer(game, skill = 0.3) {
  const platforms = game.course.platforms.map((p) => platformAt(p, game.hazardTime));
  let index = 0;
  for (const p of game.players.values()) {
    index++;
    if (p.state === 1) continue;
    const { members } = game.ropes.find((r) => r.members.includes(p.pid));
    const at = members.indexOf(p.pid);
    const mate = [members[at - 1], members[at + 1]].map((pid) => game.players.get(pid)).find((q) => q?.state === 2);
    if (mate && p.state === 0) { game.input(p.pid, p.x - mate.x, p.y - mate.y); continue; }
    // Like a person, it sees most bars coming, but not all.
    if (skill && game.course.sweepers.some((s) => {
      const a = sweeperAngle(s, game.hazardTime), dx = p.x - s.x, dy = p.y - s.y;
      return Math.hypot(dx, dy) < s.reach + 10 && Math.abs(dy * Math.cos(a) - dx * Math.sin(a)) < 34;
    }) && Math.random() < skill) game.jump(p.pid);
    let here = p.platform ?? platforms.findIndex((f) => p.y > f.y - f.h / 2);
    while (platforms[here + 1] && over(platforms[here + 1], p.x, p.y)) here++;
    let target = platforms[here];
    const gateIndex = game.course.gates.findIndex((g, i) => !game.gates[i].open && p.y > g.y && p.y - g.y < 170);
    if (gateIndex >= 0) {
      target = game.course.gates[gateIndex].plates[index % 2];
    } else if (!target?.goal) {
      target = platforms[here + 1];
      // Where two platforms overlap, go through the overlap instead of cutting the corner.
      const from = platforms[here];
      const span = (axis, size) => {
        const low = Math.max(from[axis] - from[size] / 2, target[axis] - target[size] / 2);
        const high = Math.min(from[axis] + from[size] / 2, target[axis] + target[size] / 2);
        return [(low + high) / 2, high - low];
      };
      const [cx, wide] = span('x', 'w'), [cy, deep] = span('y', 'h');
      if (wide > 0 && deep > 0) target = { x: Math.abs(p.x - cx) < wide / 2 - 8 ? p.x : cx, y: cy };
    }
    if (!target) continue;
    const dx = target.x - p.x, dy = target.y - p.y;
    if (Math.hypot(dx, dy) < 6) { game.input(p.pid, 0, 0); continue; }
    const d = Math.hypot(dx, dy);
    game.input(p.pid, dx / d, dy / d);
    const ax = p.x + (dx / d) * 10, ay = p.y + (dy / d) * 10;
    const landing = target.w && Math.abs(p.y - target.y) < target.h / 2 + 74 && Math.abs(p.x - target.x) < target.w / 2 + 40;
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
  Object.assign(b, { x: 215, y: 0 });
  game.step(DT);
  assert.equal(b.state, 2);
  run(game, 2, () => game.input(a.pid, -1, 0));
  assert.equal(b.state, 0);
  assert.equal(game.rescues, 1);
});

test('without help a fallen player drags the others down', () => {
  const game = new RopeGang(ids(3), { level: 1, failures: 0 });
  run(game, 3.1);
  const [a, b, c] = game.ropes[0].members.map((pid) => game.players.get(pid));
  Object.assign(a, { x: 130, y: 0 });
  Object.assign(b, { x: 155, y: 0 });
  Object.assign(c, { x: 215, y: 0 });
  run(game, 1, () => game.input(c.pid, -1, 0));
  assert.equal(c.state, 2, 'nobody climbs back alone');
  run(game, 9);
  assert.ok(game.wipes >= 1);
});

test('the spinning bar throws people off the platform', () => {
  const game = new RopeGang(ids(1), { level: 1, failures: 0 });
  run(game, 3.1);
  game.course.sweepers = [{ x: 0, y: 0, reach: 125, phase: 0, speed: 1.45 }];
  game.course.platforms = [{ x: 0, y: 0, w: 210, h: 264 }];
  const [p] = game.players.values();
  Object.assign(p, { x: 80, y: 30, safe: 0, platform: 0 });
  let fell = false;
  run(game, 2.2, () => { fell ||= p.state === 2; });
  assert.ok(fell);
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
    let won = 0, seconds = 0, wipes = 0, falls = 0;
    for (let i = 0; i < 20; i++) {
      const game = new RopeGang(ids(players), { level, failures: 0 });
      run(game, 400, (g) => steer(g));
      if (game.result.won) { won++; seconds += game.result.seconds; }
      wipes += game.wipes;
      for (const p of game.players.values()) falls += p.stats?.falls ?? 0;
    }
    t.diagnostic(`${players} players, level ${level}: ${won}/20 won, avg ${Math.round(seconds / won)}s, ${wipes / 20} restarts, ${falls / 20} falls`);
    assert.ok(won >= 10, `${players} players, level ${level}: only ${won}/20`);
  }
});
