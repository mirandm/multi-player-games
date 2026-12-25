import { RADIUS, ROPE, ballAt, platformAt, sweeperAngle } from '../shared/course.js';
import { blob, colorOf, createCountdown, createLooks, createTimeline, drawStick, label } from '../draw.js';
import { play } from '../sound.js';

const GROUND = 0, AIR = 1, HANG = 2;
const ROPES = ['#fff3d6', '#ffb3a7', '#a9e5ff', '#e2c9ff', '#c9f5b0'];

export function createView(stage) {
  const { g } = stage;
  const timeline = createTimeline(), countdown = createCountdown();
  const look = createLooks((from, to) => {
    if (to === AIR) play('jump');
    if (to === HANG) play('fall');
    if (from === HANG && to === GROUND) play('saved');
  });
  let setup = null, camera = null, gates = null;

  function draw({ myPid, nameOf, stick }) {
    stage.sky(camera?.y ?? 0);
    const moment = timeline.now();
    if (!moment) return null;
    const { w, h } = stage;
    const now = { time: moment.time, hazard: moment.mix('hazard') / 1000, gates: moment.shot.gates, home: moment.shot.home, players: new Map() };
    for (const [pid, p] of moment.p) now.players.set(pid, { x: p.x, y: p.y, state: p.rest[0], air: p.rest[1] });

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
    for (const p of platforms) if (p.checkpoint) drawFlag(p);
    if (near(setup.course.goal.y)) drawGoal(setup.course.goal);
    setup.course.gates.forEach((gate, i) => near(gate.y) && drawGate(gate, now.gates[i]));

    const all = [...now.players].map(([pid, p]) => ({ pid, ...p, look: look(pid, p.x, p.y, p.state), name: nameOf(pid) }));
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
    drawStick(g, stick, 46);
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

  function box(p, drop, color) {
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(p.x - p.w / 2, p.y - p.h / 2 + drop, p.w, p.h, 14);
    g.fill();
  }

  function drawGoal(goal) {
    const size = 20, y = goal.y + goal.h / 2 - size * 2 - 10;
    for (let r = 0; r < 2; r++) for (let c = 0; c < 16; c++) {
      g.fillStyle = (r + c) % 2 ? '#fff' : '#2b3a4a';
      g.fillRect(-160 + c * size, y + r * size, size, size);
    }
  }

  function drawFlag(p) {
    const x = p.x - p.w / 2 + 16, y = p.y + p.h / 2 - 12;
    g.fillStyle = '#5a3b1e';
    g.fillRect(x, y - 38, 4, 38);
    g.fillStyle = '#ff6b5e';
    g.beginPath(); g.moveTo(x + 4, y - 38); g.lineTo(x + 26, y - 30); g.lineTo(x + 4, y - 21); g.fill();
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
    const hanging = p.state === HANG;
    blob(g, { ...p, lift: lift(p), r: RADIUS * (hanging ? 0.88 : 1), color: colorOf(p.pid), scared: hanging, shadow: !hanging, isMe });
    if (!hanging) return;
    // Time left until they let go.
    g.lineCap = 'round';
    for (const [color, width, part] of [['#14324a', 8, 1], [p.air < 0.4 ? '#ff5a4a' : '#ffd23f', 5, p.air]]) {
      g.strokeStyle = color; g.lineWidth = width;
      g.beginPath(); g.arc(p.x, p.y - lift(p), RADIUS + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * part); g.stroke();
    }
  }

  function drawName(p, isMe) {
    label(g, p.name, p.x, p.y - lift(p) - 23, isMe);
  }

  function drawProgress(now, w, myPid) {
    const x0 = 20, x1 = w - 20, y = 14 + stage.safeTop;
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

  function status(now, me, myPid) {
    const count = countdown(now.time);
    const mates = setup.ropes.find((members) => members.includes(myPid)) ?? [];
    let message = '';
    if (count) message = '';
    else if (now.time < 900) message = 'Go!';
    else if (me?.state === HANG) message = mates.length > 1 ? 'Hold on!' : 'Whoops!';
    else if (mates.some((pid) => now.players.get(pid)?.state === HANG)) message = 'Pull! Walk away from the edge';
    else if (setup.ropes.length > 1 && now.home) message = `${now.home} of ${setup.ropes.length} ropes are there`;
    return { title: `Level ${setup.level}`, left: setup.limit - Math.max(0, now.time) / 1000, message, count, playing: !!me };
  }

  return {
    setup(message) { setup = message; },
    snapshot(s) {
      if (gates && s.gates.some((open, i) => open && !gates[i])) play('gate');
      gates = s.gates;
      timeline.push(s);
    },
    draw,
  };
}
