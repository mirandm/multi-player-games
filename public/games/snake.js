import { blob, circle, colorOf, createCountdown, createLooks, createTimeline, drawStick, edgeArrow, face, label } from '../draw.js';
import { play } from '../sound.js';

const FRUITS = ['🍎', '🍌', '🍇', '🍓'];
const CAUGHT = 2;

export function createView(stage) {
  const { g } = stage;
  const timeline = createTimeline(), countdown = createCountdown();
  const look = createLooks((from, to) => {
    if (to === 1) play('jump');
    if (to === CAUGHT) play('fall');
    if (from === CAUGHT) play('saved');
  });
  let setup = null, eaten = 0;

  function drawSnake(points, prey) {
    for (let i = points.length - 1; i > 0; i--) {
      const r = 13 - (i / points.length) * 6;
      circle(g, points[i][0], points[i][1] + 4, r, 'rgba(0,0,0,.25)');
      circle(g, points[i][0], points[i][1], r, i % 4 < 2 ? '#8e2f8a' : '#c44fb9');
    }
    const [x, y] = points[0];
    const near = prey ?? { x, y: y + 1 };
    const d = Math.hypot(near.x - x, near.y - y) || 1;
    circle(g, x, y + 5, 19, 'rgba(0,0,0,.25)');
    circle(g, x, y, 19, '#6d1f6b');
    circle(g, x, y, 17, '#c44fb9');
    face(g, x, y, 17, (near.x - x) / d, (near.y - y) / d, true);
  }

  function draw({ myPid, nameOf, stick }) {
    stage.sky(0, '#2b6a56');
    const now = timeline.now();
    if (!now) return null;
    const me = now.p.get(myPid);

    g.save();
    stage.follow(me, setup.width, setup.height);
    g.fillStyle = '#4b7a35';
    g.beginPath(); g.roundRect(-10, -10, setup.width + 20, setup.height + 34, 18); g.fill();
    g.fillStyle = '#8ed16c';
    g.beginPath(); g.roundRect(-10, -10, setup.width + 20, setup.height + 20, 18); g.fill();
    g.fillStyle = 'rgba(255,255,255,.13)';
    for (let y = 0; y < setup.height; y += 70) for (let x = (y / 70) % 2 ? 70 : 0; x < setup.width; x += 140) g.fillRect(x, y, Math.min(70, setup.width - x), Math.min(70, setup.height - y));

    g.font = '26px sans-serif';
    g.textAlign = 'center';
    for (const [x, y, kind] of now.shot.fruits) {
      g.fillStyle = 'rgba(0,0,0,.18)';
      g.beginPath(); g.ellipse(x, y + 12, 11, 5, 0, 0, 7); g.fill();
      g.fillStyle = '#000';
      g.fillText(FRUITS[kind], x, y + 9 + Math.sin(performance.now() / 250 + x) * 2);
    }

    const players = [...now.p.values()].map((p) => ({ id: p.id, x: p.x, y: p.y, state: p.rest[0], air: p.rest[1], safe: p.rest[2], look: look(p.id, p.x, p.y, p.rest[0]) }));
    const free = players.filter((p) => p.state !== CAUGHT);
    const drawOne = (p) => {
      const lift = p.state === 1 ? Math.sin(Math.max(0, Math.min(1, p.air)) * Math.PI) * 26 : 0;
      if (p.safe) g.globalAlpha = 0.6 + Math.sin(performance.now() / 60) * 0.3;
      blob(g, { ...p, lift, color: colorOf(p.id), scared: p.state === CAUGHT, isMe: p.id === myPid });
      g.globalAlpha = 1;
      if (p.state === CAUGHT) {
        g.strokeStyle = '#fff'; g.lineWidth = 3;
        g.beginPath(); g.arc(p.x, p.y, 21, 0, 7); g.stroke();
        circle(g, p.x, p.y, 21, 'rgba(150,215,255,.45)');
      }
      label(g, nameOf(p.id), p.x, p.y - lift - 27, p.id === myPid);
    };
    for (const p of players) if (p.state !== 1) drawOne(p);
    const snakes = now.shot.snakes.map((flat, s) => {
      const old = now.a.snakes[s] ?? flat, points = [];
      for (let i = 0; i < flat.length; i += 2) {
        const ox = old[i] ?? flat[i], oy = old[i + 1] ?? flat[i + 1];
        points.push([ox + (flat[i] - ox) * now.f, oy + (flat[i + 1] - oy) * now.f]);
      }
      const [x, y] = points[0];
      drawSnake(points, [...free].sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0]);
      return points[0];
    });
    for (const p of players) if (p.state === 1) drawOne(p);

    const toScreen = g.getTransform();
    g.restore();
    if (me) {
      const ratio = g.getTransform().a;
      const point = (x, y) => [(toScreen.a * x + toScreen.e) / ratio, (toScreen.d * y + toScreen.f) / ratio];
      for (const p of players) if (p.state === CAUGHT && p.id !== myPid) edgeArrow(stage, ...point(p.x, p.y), colorOf(p.id));
      for (const [x, y] of snakes) edgeArrow(stage, ...point(x, y), '#8e2f8a');
    }

    const part = Math.min(1, now.shot.eaten / setup.need), y = 9 + stage.safeTop;
    g.fillStyle = 'rgba(11,42,69,.7)';
    g.beginPath(); g.roundRect(16, y, stage.w - 32, 10, 5); g.fill();
    g.fillStyle = '#ffc53d';
    g.beginPath(); g.roundRect(16, y, Math.max(10, (stage.w - 32) * part), 10, 5); g.fill();
    drawStick(g, stick, 46);

    const count = countdown(now.time);
    const caught = players.length - free.length;
    let message = '';
    if (count) message = '';
    else if (now.time < 900) message = 'Go!';
    else if (me?.state === CAUGHT) message = 'Caught! Wait for a friend';
    else if (caught) message = caught === 1 ? 'Free your friend!' : `Free your ${caught} friends!`;
    return { title: `🍎 ${now.shot.eaten}/${setup.need}`, left: setup.seconds - Math.max(0, now.time) / 1000, message, count, playing: !!me };
  }

  return {
    setup(message) { setup = message; },
    snapshot(s) {
      if (s.eaten > eaten) play('tick');
      eaten = s.eaten;
      timeline.push(s);
    },
    draw,
  };
}
