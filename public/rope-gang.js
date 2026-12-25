import { RADIUS, ROPE, ballAt, platformAt, sweeperAngle } from './shared/course.js';
import { play } from './sound.js';

const DELAY = 80; // draw slightly in the past, so movement stays smooth on shaky WiFi
const GROUND = 0, AIR = 1, HANG = 2;
const COLORS = ['#ff6b5e', '#ffd23f', '#5ad1ff', '#b58cff', '#ff9f43', '#7ee081', '#ff8ad1', '#f4f4f4', '#3fa7ff', '#c8e64c'];
const ROPES = ['#fff3d6', '#ffb3a7', '#a9e5ff', '#e2c9ff', '#c9f5b0'];
export const colorOf = (pid) => COLORS[(pid - 1) % COLORS.length];

export function createView(canvas) {
  const g = canvas.getContext('2d');
  const clouds = Array.from({ length: 14 }, (_, i) => ({ x: ((i * 137) % 100) / 100, y: ((i * 61) % 100) / 100, r: 26 + ((i * 29) % 40) }));
  let safeTop = 0;
  const probe = document.body.appendChild(document.createElement('div'));
  probe.style.cssText = 'position:fixed;visibility:hidden;height:env(safe-area-inset-top)';
  let setup = null, shots = [], offset = null, camera = null, looks = new Map(), lastCount = null;

  function reset() {
    setup = null; shots = []; offset = null; camera = null; lastCount = null;
    looks = new Map();
  }

  function onSnapshot(s) {
    s.byPid = new Map(s.p.map(([pid, x, y, state, air]) => [pid, { x, y, state, air }]));
    const lag = performance.now() - s.time;
    offset = offset === null || lag < offset ? lag : offset + (lag - offset) * 0.02;
    shots.push(s);
    if (shots.length > 40) shots.shift();
  }

  // The state at a moment between two snapshots.
  function sample() {
    if (!shots.length) return null;
    const time = performance.now() - offset - DELAY;
    let i = shots.length - 1;
    while (i > 0 && shots[i].time > time) i--;
    const a = shots[i], b = shots[i + 1] ?? a;
    const f = a === b ? 0 : Math.max(0, Math.min(1, (time - a.time) / (b.time - a.time)));
    const players = new Map();
    for (const [pid, q] of b.byPid) {
      const p = a.byPid.get(pid) ?? q;
      const jumped = Math.hypot(q.x - p.x, q.y - p.y) > 60; // back at the checkpoint
      const mix = jumped ? 1 : f;
      players.set(pid, { x: p.x + (q.x - p.x) * mix, y: p.y + (q.y - p.y) * mix, state: q.state, air: p.air + (q.air - p.air) * mix });
    }
    return { time: a.time + (b.time - a.time) * f, hazard: (a.hazard + (b.hazard - a.hazard) * f) / 1000, players, gates: b.gates, home: b.home };
  }

  function draw({ myPid, players: names, stick }) {
    const ratio = Math.min(2, devicePixelRatio || 1);
    const w = innerWidth, h = innerHeight;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      safeTop = probe.offsetHeight;
    }
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.fillStyle = '#2f7fb5';
    g.fillRect(0, 0, w, h);

    const now = setup && sample();
    drawClouds(w, h, camera?.y ?? performance.now() / -60);
    if (!now) {
      g.fillStyle = 'rgba(23,69,107,.88)';
      g.fillRect(0, 0, w, h);
      return null;
    }

    const me = now.players.get(myPid);
    moveCamera(now, me, w, h);
    g.save();
    g.translate(w / 2, h / 2);
    g.scale(camera.scale, camera.scale);
    g.translate(0, -camera.y);

    const range = h / 2 / camera.scale + 200;
    const near = (y) => Math.abs(y - camera.y) < range;
    const platforms = setup.course.platforms.map((p) => platformAt(p, now.hazard)).filter((p) => near(p.y));
    for (const p of platforms) box(p, 16, p.move ? '#7a4d2b' : '#5b6b45');
    for (const p of platforms) box(p, 0, p.goal ? '#ffe08a' : p.checkpoint ? '#9fdc7a' : p.move ? '#d9a066' : '#7cc861');
    if (near(setup.course.goal.y)) drawGoal(setup.course.goal);
    setup.course.gates.forEach((gate, i) => near(gate.y) && drawGate(gate, now.gates[i]));

    const all = [...now.players].map(([pid, p]) => ({ pid, ...p, ...look(pid, p), name: names.find((n) => n.pid === pid)?.name ?? '' }));
    for (const p of all) if (p.state === HANG) drawPlayer(p, p.pid === myPid);
    setup.ropes.forEach((members, r) => {
      for (let i = 1; i < members.length; i++) {
        const a = now.players.get(members[i - 1]), b = now.players.get(members[i]);
        if (a && b) drawRope(a, b, ROPES[r % ROPES.length]);
      }
    });
    for (const s of setup.course.sweepers) if (near(s.y)) drawSweeper(s, now.hazard);
    for (const b of setup.course.balls) if (near(b.y)) drawBall(b, now.hazard);
    all.sort((a, b) => a.y - b.y);
    for (const p of all) if (p.state !== HANG) drawPlayer(p, p.pid === myPid);
    for (const p of all) drawName(p, p.pid === myPid);
    g.restore();

    drawProgress(now, w, myPid);
    if (stick) drawStick(stick);
    return status(now, me, myPid);
  }

  function moveCamera(now, me, w, h) {
    const ys = [...now.players.values()].map((p) => p.y);
    let scale = Math.min(w / 380, h / 560), y;
    if (me) {
      y = me.y - (h / scale) * 0.12;
    } else { // TV and latecomers see everybody
      const top = Math.min(...ys), bottom = Math.max(...ys);
      scale = Math.min(scale, h / (bottom - top + 420));
      y = (top + bottom) / 2 - 60;
    }
    if (!camera) camera = { y, scale };
    camera.y += (y - camera.y) * 0.12;
    camera.scale += (scale - camera.scale) * 0.08;
  }

  function look(pid, p) {
    let l = looks.get(pid);
    if (!l) looks.set(pid, (l = { x: p.x, y: p.y, fx: 0, fy: -1, state: p.state }));
    const dx = p.x - l.x, dy = p.y - l.y, d = Math.hypot(dx, dy);
    if (d > 0.6 && d < 60) {
      l.fx += (dx / d - l.fx) * 0.2;
      l.fy += (dy / d - l.fy) * 0.2;
    }
    if (l.state !== p.state) {
      if (p.state === AIR) play('jump');
      if (p.state === HANG) play('fall');
      if (l.state === HANG && p.state === GROUND) play('saved');
      l.state = p.state;
    }
    l.x = p.x;
    l.y = p.y;
    return { fx: l.fx, fy: l.fy };
  }

  function box(p, drop, color) {
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(p.x - p.w / 2, p.y - p.h / 2 + drop, p.w, p.h, 14);
    g.fill();
  }

  function drawClouds(w, h, y) {
    g.fillStyle = 'rgba(255,255,255,.16)';
    for (const c of clouds) {
      const cy = ((((c.y * h * 1.4 - y * 0.35) % (h * 1.4)) + h * 1.4) % (h * 1.4)) - h * 0.2;
      g.beginPath();
      g.ellipse(c.x * w, cy, c.r * 1.8, c.r * 0.7, 0, 0, 7);
      g.ellipse(c.x * w + c.r * 0.7, cy - c.r * 0.4, c.r, c.r * 0.6, 0, 0, 7);
      g.fill();
    }
  }

  function drawGoal(goal) {
    const size = 20, y = goal.y + goal.h / 2 - size * 2 - 10;
    for (let r = 0; r < 2; r++) for (let c = 0; c < 16; c++) {
      g.fillStyle = (r + c) % 2 ? '#fff' : '#2b3a4a';
      g.fillRect(-160 + c * size, y + r * size, size, size);
    }
  }

  function drawGate(gate, open) {
    for (const plate of gate.plates) {
      g.fillStyle = open ? '#5fae45' : '#c0392b';
      g.beginPath(); g.arc(plate.x, plate.y, 22, 0, 7); g.fill();
      g.fillStyle = open ? '#a4e88b' : '#ff7a66';
      g.beginPath(); g.arc(plate.x, plate.y - (open ? 0 : 4), 17, 0, 7); g.fill();
    }
    g.fillStyle = '#6b4a2f';
    const parts = open ? [-gate.w / 2, gate.w / 2 - 14] : Array.from({ length: 10 }, (_, i) => -gate.w / 2 + i * ((gate.w - 14) / 9));
    for (const x of parts) { g.beginPath(); g.roundRect(x, gate.y - 26, 14, 34, 5); g.fill(); }
    if (!open) g.fillRect(-gate.w / 2, gate.y - 14, gate.w, 7);
  }

  function drawSweeper(s, t) {
    const angle = sweeperAngle(s, t);
    const x = Math.cos(angle) * s.reach, y = Math.sin(angle) * s.reach;
    g.lineCap = 'round';
    for (const [drop, color, width] of [[7, 'rgba(0,0,0,.25)', 14], [0, '#e8483a', 14], [-3, '#ff8d7f', 4]]) {
      g.strokeStyle = color; g.lineWidth = width;
      g.beginPath(); g.moveTo(s.x - x, s.y - y + drop); g.lineTo(s.x + x, s.y + y + drop); g.stroke();
    }
    g.fillStyle = '#39424e';
    g.beginPath(); g.arc(s.x, s.y, 13, 0, 7); g.fill();
  }

  function drawBall(b, t) {
    const at = ballAt(b, t);
    g.fillStyle = 'rgba(0,0,0,.22)';
    g.beginPath(); g.ellipse(at.x, at.y + 11, b.r, b.r * 0.7, 0, 0, 7); g.fill();
    g.fillStyle = '#39424e';
    g.beginPath(); g.arc(at.x, at.y, b.r, 0, 7); g.fill();
    g.strokeStyle = '#e8483a'; g.lineWidth = 5;
    g.beginPath(); g.ellipse(at.x, at.y, b.r * Math.abs(Math.cos(at.x / 22)), b.r - 2, 0, 0, 7); g.stroke();
  }

  const lift = (p) => (p.state === AIR ? Math.sin(Math.max(0, Math.min(1, p.air)) * Math.PI) * 24 : p.state === HANG ? -12 : 0);

  function drawRope(a, b, color) {
    const ay = a.y - lift(a) + 4, by = b.y - lift(b) + 4;
    const slack = Math.max(0, 1 - Math.hypot(b.x - a.x, b.y - a.y) / ROPE);
    g.lineCap = 'round';
    for (const [stroke, width] of [['#5a3b1e', 7], [color, 4]]) {
      g.strokeStyle = stroke; g.lineWidth = width;
      g.beginPath(); g.moveTo(a.x, ay);
      g.quadraticCurveTo((a.x + b.x) / 2, (ay + by) / 2 + slack * 44, b.x, by);
      g.stroke();
    }
  }

  function drawPlayer(p, isMe) {
    const y = p.y - lift(p), r = RADIUS * (p.state === HANG ? 0.88 : 1);
    if (p.state !== HANG) {
      g.fillStyle = 'rgba(0,0,0,.22)';
      g.beginPath(); g.ellipse(p.x, p.y + 11, r, r * 0.55, 0, 0, 7); g.fill();
    }
    if (isMe) {
      g.strokeStyle = '#fff'; g.lineWidth = 3;
      g.beginPath(); g.arc(p.x, y, r + 4, 0, 7); g.stroke();
    }
    g.fillStyle = colorOf(p.pid);
    g.beginPath(); g.arc(p.x, y, r, 0, 7); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; g.stroke();
    for (const s of [-1, 1]) {
      const ex = p.x + s * 5 + p.fx * 3, ey = y - 2 + p.fy * 3;
      g.fillStyle = '#fff';
      g.beginPath(); g.arc(ex, ey, p.state === HANG ? 5 : 4.2, 0, 7); g.fill();
      g.fillStyle = '#1d2733';
      g.beginPath(); g.arc(ex + p.fx * 1.6, ey + p.fy * 1.6, 2, 0, 7); g.fill();
    }
    if (p.state === HANG) {
      g.fillStyle = '#1d2733';
      g.beginPath(); g.arc(p.x, y + 7, 2.8, 0, 7); g.fill();
    }
  }

  function drawName(p, isMe) {
    const y = p.y - lift(p) - 23;
    g.font = `${isMe ? 15 : 12}px Lilita, sans-serif`;
    g.textAlign = 'center';
    g.lineJoin = 'round';
    g.strokeStyle = '#14324a'; g.lineWidth = 4;
    g.strokeText(p.name, p.x, y);
    g.fillStyle = '#fff';
    g.fillText(p.name, p.x, y);
  }

  function drawProgress(now, w, myPid) {
    const x0 = 20, x1 = w - 20, y = 14 + safeTop;
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(11,42,69,.7)'; g.lineWidth = 8;
    g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
    const order = [...now.players].sort(([a], [b]) => (a === myPid) - (b === myPid));
    for (const [pid, p] of order) {
      const f = Math.max(0, Math.min(1, p.y / setup.course.goal.y));
      g.fillStyle = colorOf(pid);
      g.beginPath(); g.arc(x0 + (x1 - x0) * f, y, pid === myPid ? 7 : 5, 0, 7); g.fill();
      if (pid === myPid) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
    }
  }

  function drawStick(s) {
    g.fillStyle = 'rgba(255,255,255,.18)';
    g.beginPath(); g.arc(s.x0, s.y0, 46, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.55)';
    g.beginPath(); g.arc(s.x, s.y, 22, 0, 7); g.fill();
  }

  function status(now, me, myPid) {
    const counting = now.time < 0;
    const count = Math.ceil(-now.time / 1000);
    if (count !== lastCount && count >= 0 && count <= 3) play(count ? 'tick' : 'go');
    lastCount = count;

    const mates = setup.ropes.find((members) => members.includes(myPid)) ?? [];
    let message = '';
    if (counting) message = String(count);
    else if (now.time < 900) message = 'Go!';
    else if (!me && myPid !== null) message = 'You join in the next round';
    else if (me?.state === HANG) message = mates.length > 1 ? 'Hold on! Climb back' : 'Whoops!';
    else if (mates.some((pid) => now.players.get(pid)?.state === HANG)) message = 'Pull them up!';
    else if (setup.ropes.length > 1 && now.home) message = `${now.home} of ${setup.ropes.length} ropes are there`;
    return { level: setup.level, left: setup.limit - Math.max(0, now.time) / 1000, message, counting, playing: !!me };
  }

  return {
    reset,
    setup(message) {
      if (!setup || setup.course.goal.y !== message.course.goal.y) reset();
      setup = message;
    },
    snapshot(s) {
      if (!setup) return;
      const before = shots.at(-1)?.gates;
      if (before && s.gates.some((open, i) => open && !before[i])) play('gate');
      onSnapshot(s);
    },
    draw,
  };
}
