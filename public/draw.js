import { play } from './sound.js';

const DELAY = 80; // draw slightly in the past, so movement stays smooth on shaky WiFi
const COLORS = ['#ff6b5e', '#ffd23f', '#5ad1ff', '#b58cff', '#ff9f43', '#7ee081', '#ff8ad1', '#f4f4f4', '#3fa7ff', '#c8e64c'];
export const colorOf = (pid) => COLORS[(pid - 1) % COLORS.length];

export const TEAMS = [
  { name: 'Orange', color: '#ff8a3d', dark: '#b3500f', light: '#ffc59b' },
  { name: 'Purple', color: '#9d6bff', dark: '#5a2fb8', light: '#d3bfff' },
  { name: 'Blue', color: '#2f9bff', dark: '#125f9e', light: '#bfe0ff' },
];
// Up to 3 players, everybody is a side of their own.
export const isSolo = (teams) => teams.flat().length <= 3;
export const youAre = (teams, team) => `You are ${isSolo(teams) ? '' : 'team '}${TEAMS[team].name}`;
export const teamOf = (teams, pid) => { const i = teams.findIndex((t) => t.includes(pid)); return i < 0 ? null : i; };

// The canvas, sized to the screen, and the sky behind everything.
export function createStage(canvas) {
  const g = canvas.getContext('2d');
  const clouds = Array.from({ length: 14 }, (_, i) => ({ x: ((i * 137) % 100) / 100, y: ((i * 61) % 100) / 100, r: 26 + ((i * 29) % 40) }));
  const probe = document.body.appendChild(document.createElement('div'));
  probe.style.cssText = 'position:fixed;visibility:hidden;height:env(safe-area-inset-top)';
  const stage = { g, w: 0, h: 0, safeTop: 0 };

  stage.sky = (y, color = '#2f7fb5') => {
    const ratio = Math.min(2, devicePixelRatio || 1);
    const w = (stage.w = innerWidth), h = (stage.h = innerHeight);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      stage.safeTop = probe.offsetHeight;
    }
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.16)';
    for (const c of clouds) {
      const cy = ((((c.y * h * 1.4 - y * 0.35) % (h * 1.4)) + h * 1.4) % (h * 1.4)) - h * 0.2;
      g.beginPath();
      g.ellipse(c.x * w, cy, c.r * 1.8, c.r * 0.7, 0, 0, 7);
      g.ellipse(c.x * w + c.r * 0.7, cy - c.r * 0.4, c.r, c.r * 0.6, 0, 0, 7);
      g.fill();
    }
  };

  stage.idle = () => {
    stage.sky(performance.now() / -60);
    g.fillStyle = 'rgba(23,69,107,.88)';
    g.fillRect(0, 0, stage.w, stage.h);
  };

  // Shows a whole width x height world, and gives the scale it used.
  stage.fit = (width, height, top = 70) => {
    const space = top + stage.safeTop;
    const scale = Math.min(stage.w / width, (stage.h - space - 30) / height);
    // On a phone the world sits a bit higher, away from the button.
    g.translate((stage.w - width * scale) / 2, space + (stage.h - space - height * scale) * (stage.h > stage.w ? 0.25 : 0.5));
    g.scale(scale, scale);
    return scale;
  };

  // Follows one point in a larger world. Without a point (TV, latecomers) the whole world is shown.
  let camera = null;
  stage.resetCamera = () => { camera = null; };
  stage.follow = (me, width, height, zoom) => {
    if (!me) { camera = null; return stage.fit(width, height, 60); }
    const scale = zoom ?? Math.min(stage.w / 380, stage.h / 560);
    const half = { x: stage.w / 2 / scale, y: stage.h / 2 / scale };
    // Extra room above for the text and below for the button.
    const keep = (v, size, h, before, after) =>
      (size + before + after <= h * 2 ? (size + after - before) / 2 : Math.max(h - before, Math.min(size - h + after, v)));
    const x = keep(me.x, width, half.x, 40, 40), y = keep(me.y, height, half.y, 90, 150);
    if (!camera) camera = { x, y };
    camera.x += (x - camera.x) * 0.15;
    camera.y += (y - camera.y) * 0.15;
    g.translate(stage.w / 2, stage.h / 2);
    g.scale(scale, scale);
    g.translate(-camera.x, -camera.y);
    return scale;
  };
  return stage;
}

// Keeps the latest messages and blends between two of them. Lists `p` and `b` hold [id, x, y, ...rest].
export function createTimeline() {
  let shots = [], offset = null;
  const blendList = (from = [], to = [], f) => {
    const before = new Map(from.map((item) => [item[0], item]));
    return new Map(to.map((item) => {
      const [id, x, y, ...rest] = item;
      const old = before.get(id) ?? item;
      const mix = Math.hypot(x - old[1], y - old[2]) > 60 ? 1 : f; // moved in one jump, e.g. back at the start
      return [id, { id, x: old[1] + (x - old[1]) * mix, y: old[2] + (y - old[2]) * mix, rest }];
    }));
  };
  return {
    clear() { shots = []; },
    push(s) {
      const lag = performance.now() - s.time;
      offset = offset === null || lag < offset ? lag : offset + (lag - offset) * 0.02;
      shots.push(s);
      if (shots.length > 40) shots.shift();
    },
    now() {
      if (!shots.length) return null;
      const time = performance.now() - offset - DELAY;
      let i = shots.length - 1;
      while (i > 0 && shots[i].time > time) i--;
      const a = shots[i], b = shots[i + 1] ?? a;
      const f = a === b ? 0 : Math.max(0, Math.min(1, (time - a.time) / (b.time - a.time)));
      return { a, b, f, time: a.time + (b.time - a.time) * f, mix: (key) => a[key] + (b[key] - a[key]) * f, p: blendList(a.p, b.p, f), b: blendList(a.b, b.b, f), shot: b };
    },
  };
}

// Remembers which way everybody looks, and reports when somebody's state changes.
export function createLooks(onChange = () => {}) {
  const looks = new Map();
  return (pid, x, y, state) => {
    let l = looks.get(pid);
    if (!l) looks.set(pid, (l = { x, y, fx: 0, fy: -1, state, walked: 0 }));
    const dx = x - l.x, dy = y - l.y, d = Math.hypot(dx, dy);
    if (d > 0.6 && d < 60) {
      l.fx += (dx / d - l.fx) * 0.2;
      l.fy += (dy / d - l.fy) * 0.2;
      l.walked += d;
    }
    if (l.state !== state) onChange(l.state, state);
    Object.assign(l, { x, y, state });
    return l;
  };
}

export function createCountdown() {
  let last = null;
  return (time) => {
    const count = Math.max(0, Math.ceil(-time / 1000));
    if (count !== last && count <= 3) play(count ? 'tick' : 'go');
    last = count;
    return count;
  };
}

export function circle(g, x, y, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
}

export function line(g, points, color, width) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
}

export function face(g, x, y, r, fx, fy, scared) {
  for (const s of [-1, 1]) {
    const ex = x + s * r * 0.36 + fx * r * 0.2, ey = y - r * 0.14 + fy * r * 0.2;
    circle(g, ex, ey, r * (scared ? 0.36 : 0.3), '#fff');
    circle(g, ex + fx * r * 0.12, ey + fy * r * 0.12, r * 0.14, '#1d2733');
  }
  if (scared) circle(g, x, y + r * 0.5, r * 0.2, '#1d2733');
}

// A round character seen from above, used by the walking games.
export function blob(g, { x, y, lift = 0, r = 14, color, look, scared, isMe, shadow = true }) {
  if (shadow) {
    g.fillStyle = 'rgba(0,0,0,.22)';
    g.beginPath(); g.ellipse(x, y + 11, r, r * 0.55, 0, 0, 7); g.fill();
  }
  if (isMe) circle(g, x, y - lift, r + 5, '#fff');
  circle(g, x, y - lift, r + 1, 'rgba(0,0,0,.35)');
  circle(g, x, y - lift, r, color);
  face(g, x, y - lift, r, look.fx, look.fy, scared);
}

export function label(g, text, x, y, isMe, size = 12) {
  g.font = `${isMe ? size + 3 : size}px Lilita, sans-serif`;
  g.textAlign = 'center';
  g.lineJoin = 'round';
  g.strokeStyle = '#14324a';
  g.lineWidth = 4;
  g.strokeText(text, x, y);
  g.fillStyle = '#fff';
  g.fillText(text, x, y);
}

export function drawStick(g, s, reach) {
  if (!s) return;
  circle(g, s.x0, s.y0, reach, 'rgba(255,255,255,.18)');
  circle(g, s.x, s.y, 22, 'rgba(255,255,255,.55)');
}

// Short-lived explosions.
export function createBooms() {
  let booms = [];
  return {
    add(list) {
      for (const [x, y, r] of list ?? []) booms.push({ x, y, r, at: performance.now() + DELAY });
      if (list?.length) play('boom');
    },
    draw(g) {
      const now = performance.now();
      booms = booms.filter((b) => now - b.at < 380);
      for (const b of booms) {
        const f = (now - b.at) / 380;
        if (f < 0) continue;
        g.globalAlpha = 1 - f;
        circle(g, b.x, b.y, b.r * (0.5 + f * 0.7), '#ff8a3d');
        circle(g, b.x, b.y, b.r * (0.3 + f * 0.5), '#fff3b0');
        g.globalAlpha = 1;
      }
    },
  };
}

// Points at something outside the screen. Call it in screen coordinates.
export function edgeArrow(stage, x, y, color) {
  const m = 26, top = 80 + stage.safeTop;
  if (x > -10 && x < stage.w + 10 && y > top - 30 && y < stage.h + 10) return;
  const cx = stage.w / 2, cy = stage.h / 2;
  const angle = Math.atan2(y - cy, x - cx);
  const px = Math.max(m, Math.min(stage.w - m, x)), py = Math.max(top, Math.min(stage.h - m, y));
  const { g } = stage;
  g.save();
  g.translate(px, py);
  g.rotate(angle);
  g.fillStyle = color;
  g.strokeStyle = '#fff';
  g.lineWidth = 2.5;
  g.lineJoin = 'round';
  g.beginPath(); g.moveTo(17, 0); g.lineTo(-9, -13); g.lineTo(-9, 13); g.closePath(); g.fill(); g.stroke();
  g.restore();
}

// One bar at the top of the screen, split by the sides' scores.
export function drawScoreBar(stage, scores) {
  const { g, w } = stage, y = 9 + stage.safeTop, width = w - 32;
  const total = scores.reduce((a, b) => a + b, 0);
  g.save();
  g.beginPath(); g.roundRect(16, y, width, 10, 5); g.clip();
  let x = 16;
  scores.forEach((score, i) => {
    const part = width * (total ? score / total : 1 / scores.length);
    g.fillStyle = TEAMS[i].color;
    g.fillRect(x, y, part + 0.5, 10);
    x += part;
  });
  g.restore();
  if (scores.length !== 2) return;
  g.fillStyle = '#fff';
  g.fillRect(w / 2 - 1, y - 2, 2, 14);
}
