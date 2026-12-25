import { TEAMS, circle, createBooms, createCountdown, createTimeline, drawScoreBar, drawStick, face, label, line, teamOf, youAre } from '../draw.js';
import { play } from '../sound.js';

const WALLS = ['#d96c5f', '#4f9d95', '#d9a24e', '#6a78c0', '#b8637f'];
const KINDS = { normal: 'Banana', big: 'Mega banana', triple: 'Three bananas', bouncy: 'Bouncy banana', small: 'Ghost banana' };
const SIZES = { normal: 1, big: 1.8, triple: 0.9, bouncy: 1.1, small: 0.75 };

export function createView(stage) {
  const { g } = stage;
  const timeline = createTimeline(), countdown = createCountdown(), booms = createBooms();
  const city = document.createElement('canvas');
  const c = city.getContext('2d');
  const DETAIL = 2;
  let setup = null, hearts = new Map(), phase = null, aim = null;

  function drawCity() {
    city.width = setup.width * DETAIL;
    city.height = setup.height * DETAIL;
    c.scale(DETAIL, DETAIL);
    setup.buildings.forEach((top, i) => {
      const x = i * setup.block;
      c.fillStyle = WALLS[(i * 7 + top) % WALLS.length];
      c.fillRect(x + 1, top, setup.block - 2, setup.height - top);
      c.fillStyle = 'rgba(255,255,255,.25)';
      c.fillRect(x + 1, top, setup.block - 2, 5);
      for (let y = top + 16; y < setup.floor - 14; y += 24) for (let k = 0; k < 3; k++) {
        c.fillStyle = (i * 31 + k * 17 + y * 7) % 5 < 2 ? '#ffe9a3' : 'rgba(20,40,60,.45)';
        c.fillRect(x + 9 + k * ((setup.block - 26) / 2), y, 8, 12);
      }
    });
    for (const hole of setup.holes) dig(hole);
  }

  function dig([x, y, r]) {
    c.globalCompositeOperation = 'destination-out';
    circle(c, x, y, r, '#000');
    c.globalCompositeOperation = 'source-over';
  }

  function banana(x, y, size, turn) {
    g.save();
    g.translate(x, y);
    g.rotate(turn);
    g.scale(size, size);
    g.lineCap = 'round';
    for (const [color, width] of [['#7a5300', 8], ['#ffdf3d', 5]]) {
      g.strokeStyle = color; g.lineWidth = width;
      g.beginPath(); g.arc(0, -6, 9, 0.5, 2.64); g.stroke();
    }
    g.restore();
  }

  function monkey(p, team, isMe, name) {
    const [lives, ready] = p.rest;
    const ghost = lives <= 0;
    const y = ghost ? 70 + Math.sin(performance.now() / 500 + p.id) * 6 : p.y;
    const color = TEAMS[team].color;
    g.globalAlpha = ghost ? 0.6 : 1;
    if (!ghost) {
      line(g, [[p.x - 5, y - 8], [p.x - 6, y - 2]], '#5b3a21', 6);
      line(g, [[p.x + 5, y - 8], [p.x + 6, y - 2]], '#5b3a21', 6);
      circle(g, p.x, y - 9, 8, color);
      if (phase === 'aim' && ready) line(g, [[p.x + 7, y - 12], [p.x + 14, y - 26]], '#5b3a21', 5);
    }
    if (isMe) circle(g, p.x, y - 21, 14, '#fff');
    const fur = ghost ? '#e8f3fa' : '#6e4628';
    for (const s of [-1, 1]) circle(g, p.x + s * 11, y - 21, 4.5, fur);
    circle(g, p.x, y - 21, 11, fur);
    circle(g, p.x, y - 19, 8, ghost ? '#fff' : '#e9bd8f');
    face(g, p.x, y - 20, 9, p.x < setup.width / 2 ? 0.7 : -0.7, 0, ghost);
    g.globalAlpha = 1;
    label(g, name, p.x, y - 48, isMe, 11);
    for (let i = 0; i < lives; i++) circle(g, p.x + (i - (lives - 1) / 2) * 9, y - 40, 3.4, '#ff5a6b');
    if (phase === 'aim' && ready) label(g, '✓', p.x + 17, y - 14, true);
    return y;
  }

  function draw({ myPid, nameOf, stick, dir }) {
    stage.sky(0, '#3b6ea8');
    const now = timeline.now();
    if (!now) return null;
    phase = now.shot.phase;
    const me = now.p.get(myPid);
    const myTeam = teamOf(setup.teams, myPid);

    g.save();
    const space = 70 + stage.safeTop;
    const scale = Math.min(stage.w / setup.width, (stage.h - space) / setup.height);
    g.translate((stage.w - setup.width * scale) / 2, stage.h - setup.height * scale);
    g.scale(scale, scale);
    g.fillStyle = '#35503a';
    g.fillRect(-2000, setup.floor, 5000, 60);
    g.drawImage(city, 0, 0, setup.width, setup.height);

    let myY = 0;
    for (const p of now.p.values()) {
      const y = monkey(p, teamOf(setup.teams, p.id) ?? 0, p.id === myPid, nameOf(p.id));
      if (p.id === myPid) myY = y;
    }
    if (me && phase === 'aim' && now.time > 0) {
      if (Math.hypot(dir.x, dir.y) > 0.12) aim = { ...dir };
      const a = aim ?? { x: me.x < setup.width / 2 ? 0.42 : -0.42, y: -0.5 };
      let x = me.x, y = me.rest[0] > 0 ? myY - 26 : 70, vx = a.x * setup.speed, vy = a.y * setup.speed;
      // Only the start of the path is shown, the rest is up to you and the wind.
      for (let i = 0; i < 11; i++) {
        for (let k = 0; k < 4; k++) { vx += now.shot.wind / 60; vy += setup.gravity / 60; x += vx / 60; y += vy / 60; }
        circle(g, x, y, 4 - i * 0.22, '#fff');
      }
    }
    for (const b of now.b.values()) banana(b.x, b.y, SIZES[b.rest[0]], performance.now() / 90 + b.id);
    booms.draw(g);
    g.restore();

    const left = setup.teams.map(() => 0);
    for (const p of now.p.values()) left[teamOf(setup.teams, p.id) ?? 0] += Math.max(0, p.rest[0]);
    drawScoreBar(stage, left);
    drawWind(now.shot.wind);
    if (phase === 'aim') drawStick(g, stick, 120);

    const count = countdown(now.time);
    let message = '';
    if (phase === 'aim' && !count && me) message = me.rest[1] ? 'Waiting for the others' : now.shot.left < 4 ? `${Math.ceil(now.shot.left)}` : 'Aim!';
    let sub = '';
    if (me && phase === 'aim') sub = count ? youAre(setup.teams, myTeam) : me.rest[1] ? '' : KINDS[me.rest[2]];
    return { title: `Volley ${now.shot.volley} of ${setup.volleys}`, left: now.shot.left, low: 4, message, sub, count, playing: !!me };
  }

  function drawWind(wind) {
    const y = 82 + stage.safeTop, x = stage.w / 2, length = wind * 0.9;
    label(g, 'Wind', x, y - 12, false, 13);
    if (Math.abs(wind) < 4) return label(g, 'none', x, y + 6, false, 13);
    const tip = x + length / 2, s = Math.sign(wind);
    for (const [color, width] of [['#14324a', 9], ['#fff', 5]]) {
      line(g, [[x - length / 2, y], [tip, y]], color, width);
      line(g, [[tip - s * 7, y - 7], [tip, y], [tip - s * 7, y + 7]], color, width);
    }
  }

  return {
    setup(message) { setup = message; drawCity(); },
    snapshot(s) {
      for (const hole of s.booms) { setup.holes.push(hole); dig(hole); }
      booms.add(s.booms);
      for (const [pid, , , lives] of s.p) {
        if (hearts.has(pid) && lives < hearts.get(pid)) play('hit');
        hearts.set(pid, lives);
      }
      if (phase === 'aim' && s.phase === 'fly') play('jump');
      timeline.push(s);
    },
    draw,
  };
}
