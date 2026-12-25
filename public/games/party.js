import { TEAMS, circle, colorOf, createCountdown, createTimeline, drawScoreBar, drawStick, face, isSolo, label, line, teamOf, youAre } from '../draw.js';
import { play } from '../sound.js';

const FRUIT = ['🍎', '🍓', '🍊', '🍇'];
const POWERS = [['🧲', 'Magnet'], ['👻', 'Ghost'], ['🛡️', 'Shield'], ['⚡', 'Turbo'], ['✂️', 'Scissors']];
const SAFE = 1, GHOST = 2, SHIELD = 4, MAGNET = 8, FAST = 16;

export function createView(stage) {
  const { g } = stage;
  const timeline = createTimeline(), countdown = createCountdown();
  const food = new Map(), bodies = new Map(), states = new Map();
  let setup = null, mePid = null, news = null;

  const solo = () => isSolo(setup.teams);
  const colorFor = (pid) => (solo() ? colorOf(pid) : TEAMS[teamOf(setup.teams, pid) ?? 0].color);

  function follow(pid, x, y, dead, length, time) {
    let path = bodies.get(pid);
    if (!path || dead || (path.length && Math.hypot(x - path[0][0], y - path[0][1]) > 60)) bodies.set(pid, (path = []));
    if (dead) return;
    if (!path.length || Math.hypot(x - path[0][0], y - path[0][1]) >= 2.5) path.unshift([x, y, time]);
    let left = length * setup.gap + 20; // a little extra: the drawing is slightly behind
    for (let i = 1; i < path.length; i++) {
      left -= Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
      if (left < 0) { path.length = i + 1; break; }
    }
  }

  function drawSnake(p, name, isMe, time) {
    const [dead, length, flags] = p.rest;
    if (dead) return;
    const path = bodies.get(p.id) ?? [];
    const points = [[p.x, p.y]];
    let left = length * setup.gap;
    for (const [x, y, at] of path) {
      if (at > time) continue;
      const [lx, ly] = points.at(-1), d = Math.hypot(x - lx, y - ly);
      if (d >= left) { points.push([lx + ((x - lx) / d) * left, ly + ((y - ly) / d) * left]); break; }
      left -= d;
      points.push([x, y]);
    }
    const color = colorFor(p.id);
    g.globalAlpha = flags & GHOST ? 0.4 : flags & SAFE ? 0.55 + Math.sin(performance.now() / 60) * 0.3 : 1;
    if (points.length > 1) {
      if (isMe) line(g, points, '#fff', 20);
      line(g, points, 'rgba(0,0,0,.35)', 17);
      line(g, points, color, 14);
      g.setLineDash([6, 12]);
      line(g, points, 'rgba(255,255,255,.35)', 6);
      g.setLineDash([]);
    }
    const [bx, by] = points[Math.min(3, points.length - 1)];
    const d = Math.hypot(p.x - bx, p.y - by) || 1;
    if (flags & FAST) circle(g, p.x, p.y, 17, 'rgba(255,243,176,.6)');
    circle(g, p.x, p.y, isMe ? 13 : 11.5, isMe ? '#fff' : 'rgba(0,0,0,.35)');
    circle(g, p.x, p.y, 10.5, color);
    face(g, p.x, p.y, 10.5, (p.x - bx) / d, (p.y - by) / d, false);
    g.globalAlpha = 1;
    if (flags & SHIELD) { g.strokeStyle = '#bfe7ff'; g.lineWidth = 3; g.beginPath(); g.arc(p.x, p.y, 17, 0, 7); g.stroke(); }
    if (flags & MAGNET) label(g, '🧲', p.x + 18, p.y + 4, false, 11);
    label(g, `${name} ${length}`, p.x, p.y - 20, isMe);
  }

  function drawFood() {
    g.textAlign = 'center';
    for (const [id, [x, y, kind]] of food) {
      if (kind === 1) { circle(g, x, y, 6, '#ffdf6b'); circle(g, x - 1.5, y - 1.5, 2, '#fff'); continue; }
      if (kind >= 2) circle(g, x, y, 17 + Math.sin(performance.now() / 180 + id) * 2, '#fff');
      g.font = kind >= 2 ? '20px sans-serif' : '17px sans-serif';
      g.fillStyle = '#000';
      g.fillText(kind >= 2 ? POWERS[kind - 2][0] : FRUIT[id % FRUIT.length], x, y + (kind >= 2 ? 7 : 6));
    }
  }

  function draw({ myPid, nameOf, stick }) {
    mePid = myPid;
    stage.sky(0, '#2f6a78');
    const now = timeline.now();
    if (!now) return null;
    const { width, height } = setup;
    const me = now.p.get(myPid), myTeam = teamOf(setup.teams, myPid);

    g.save();
    stage.follow(me, width, height);
    g.fillStyle = '#1d3f52';
    g.beginPath(); g.roundRect(-10, -10, width + 20, height + 20, 18); g.fill();
    g.fillStyle = '#bfe3a0';
    g.fillRect(0, 0, width, height);
    g.fillStyle = 'rgba(255,255,255,.25)';
    for (let y = 0; y < height; y += 60) for (let x = (y / 60) % 2 ? 60 : 0; x < width; x += 120) g.fillRect(x, y, Math.min(60, width - x), Math.min(60, height - y));
    drawFood();
    const players = [...now.p.values()].sort((a, b) => (a.id === myPid) - (b.id === myPid));
    for (const p of players) drawSnake(p, nameOf(p.id), p.id === myPid, now.time);
    g.restore();

    if (me) { // small map with everybody's head
      const w = 66, h = (w * height) / width, x = 14, y = stage.h - h - 20;
      g.fillStyle = 'rgba(29,63,82,.85)';
      g.beginPath(); g.roundRect(x - 4, y - 4, w + 8, h + 8, 6); g.fill();
      for (const p of players) if (!p.rest[0]) circle(g, x + (p.x / width) * w, y + (p.y / height) * h, p.id === myPid ? 4 : 3, p.id === myPid ? '#fff' : colorFor(p.id));
    }

    const lengths = setup.teams.map((members) => {
      const alive = members.map((pid) => now.p.get(pid)).filter(Boolean);
      return alive.length ? alive.reduce((sum, p) => sum + p.rest[1], 0) / alive.length : 0;
    });
    if (!solo()) drawScoreBar(stage, lengths);
    drawStick(g, stick, 40);

    const count = countdown(now.time);
    let message = '', sub = '';
    if (count) sub = !me ? '' : solo() ? 'Eat and grow!' : `${youAre(setup.teams, myTeam)}. Eat and grow!`;
    else if (now.time < 900) message = 'Go!';
    else if (me?.rest[0]) message = 'Crashed! Back in a moment';
    else if (news && performance.now() - news.at < 1500) sub = news.text;
    const longest = Math.max(...players.map((p) => p.rest[1]));
    const title = solo() ? `🐍 ${me ? `${me.rest[1]} · ` : ''}best ${longest}`
      : `${Math.round(lengths[0])} : ${Math.round(lengths[1])}${me ? ` · you ${me.rest[1]}` : ''}`;
    return { title, left: setup.seconds - Math.max(0, now.time) / 1000, low: 15, message, sub, count, playing: !!me };
  }

  return {
    setup(message) {
      setup = message;
      food.clear();
      bodies.clear();
      for (const [id, x, y, kind] of setup.food) food.set(id, [x, y, kind]);
      for (const [pid, path] of setup.paths) bodies.set(pid, path.map(([x, y]) => [x, y, 0]));
    },
    snapshot(s) {
      const me = s.p.find(([pid]) => pid === mePid);
      for (const id of s.gone) {
        const item = food.get(id);
        if (item && me && Math.hypot(item[0] - me[1], item[1] - me[2]) < 40) {
          if (item[2] >= 2) { news = { text: POWERS[item[2] - 2].join(' '), at: performance.now() }; play('saved'); }
          else play('tick');
        }
        food.delete(id);
      }
      for (const [id, x, y, kind] of s.added) food.set(id, [x, y, kind]);
      for (const [pid, x, y, dead, length] of s.p) {
        follow(pid, x, y, dead, length, s.time);
        if (dead && !states.get(pid) && pid === mePid) play('fall');
        states.set(pid, dead);
      }
      timeline.push(s);
    },
    draw,
  };
}
