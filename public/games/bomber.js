import { TEAMS, blob, circle, createCountdown, createLooks, createTimeline, drawStick, edgeArrow, label, line, isSolo, teamOf, youAre } from '../draw.js';
import { play } from '../sound.js';

const PILLAR = 1, CRATE = 2, STONE = 3, ITEM = 10;
const ICONS = ['🔥', '💣', '👟', '🦵', '🐔'];
const NAMES = ['Longer flames', 'One more bomb', 'Faster shoes', 'Kick bombs away', 'Bomb chicken!'];

export function createView(stage) {
  const { g } = stage;
  const timeline = createTimeline(), countdown = createCountdown();
  const look = createLooks((from, to) => play(to ? 'fall' : 'saved'));
  let setup = null, grid = [], warned = new Set(), burning = 0, bombs = 0, news = null, mePid = null;

  function block(x, y, size, top, side) {
    g.fillStyle = side;
    g.beginPath(); g.roundRect(x + 1, y + 1, size - 2, size - 1, 6); g.fill();
    g.fillStyle = top;
    g.beginPath(); g.roundRect(x + 1, y - 5, size - 2, size - 4, 6); g.fill();
  }

  function drawCell(i, size) {
    const c = i % setup.cols, r = Math.floor(i / setup.cols), x = c * size, y = r * size;
    const value = grid[i];
    if (warned.has(i) && value !== STONE && Math.floor(performance.now() / 150) % 2) {
      g.fillStyle = 'rgba(232,72,58,.55)';
      g.fillRect(x, y, size, size);
    }
    if (value === PILLAR) block(x, y, size, '#7d8ea3', '#4a5a6e');
    if (value === STONE) block(x, y, size, '#56657a', '#313d4d');
    if (value === CRATE) {
      block(x, y, size, '#d9a066', '#8a5a2c');
      line(g, [[x + 9, y + 4], [x + size - 9, y + size - 18]], '#a8743d', 4);
      line(g, [[x + size - 9, y + 4], [x + 9, y + size - 18]], '#a8743d', 4);
    }
    if (value >= ITEM) {
      const bob = Math.sin(performance.now() / 220 + i) * 2;
      circle(g, x + size / 2, y + size / 2, 16, '#fff');
      g.font = '20px sans-serif';
      g.textAlign = 'center';
      g.fillStyle = '#000';
      g.fillText(ICONS[value - ITEM], x + size / 2, y + size / 2 + 7 + bob);
    }
  }

  function drawFlame(i, size) {
    const x = ((i % setup.cols) + 0.5) * size, y = (Math.floor(i / setup.cols) + 0.5) * size;
    const wobble = Math.sin(performance.now() / 40 + i) * 2;
    circle(g, x, y, 20 + wobble, '#ff7a2f');
    circle(g, x, y, 14 - wobble, '#ffd23f');
    circle(g, x, y, 7, '#fffbe0');
  }

  function drawBomb(b) {
    const [kind, fuse, fly] = b.rest;
    const lift = fly > 0 ? Math.sin((fly / 0.5) * Math.PI) * 40 : 0;
    const pulse = 1 + Math.sin(performance.now() / (fuse < 0.8 ? 45 : 130)) * 0.09;
    g.fillStyle = 'rgba(0,0,0,.25)';
    g.beginPath(); g.ellipse(b.x, b.y + 11, 13, 6, 0, 0, 7); g.fill();
    if (kind === 'chicken') {
      g.font = `${30 * pulse}px sans-serif`;
      g.textAlign = 'center';
      g.fillStyle = '#000';
      g.fillText('🐔', b.x, b.y + 9 - Math.abs(Math.sin(performance.now() / 70)) * 5);
      return;
    }
    const r = (kind === 'small' ? 9 : 14) * pulse, y = b.y - lift;
    line(g, [[b.x + r * 0.5, y - r * 0.7], [b.x + r * 0.9, y - r * 1.3]], '#c9a26a', 3);
    circle(g, b.x + r * 0.9, y - r * 1.35, 3 + Math.random() * 2, '#ffd23f');
    circle(g, b.x, y, r, fuse < 0.8 && Math.floor(performance.now() / 90) % 2 ? '#e8483a' : '#26303d');
    circle(g, b.x - r * 0.35, y - r * 0.35, r * 0.25, 'rgba(255,255,255,.6)');
  }

  function drawPlayer(p, isMe, name) {
    const [ghost, stunned, safe, vest, chickens] = p.rest;
    const team = TEAMS[teamOf(setup.teams, p.id) ?? 0];
    const l = look(p.id, p.x, p.y, ghost);
    const float = ghost ? 5 + Math.sin(performance.now() / 260 + p.id) * 4 : 0;
    g.globalAlpha = ghost ? 0.65 : safe ? 0.65 + Math.sin(performance.now() / 60) * 0.3 : 1;
    if (vest) circle(g, p.x, p.y - 2, 19, '#ffd23f');
    blob(g, { x: p.x, y: p.y - 2, lift: float, r: 14, color: ghost ? team.light : team.color, look: l, scared: stunned, isMe });
    g.globalAlpha = 1;
    if (stunned) for (let k = 0; k < 3; k++) {
      const a = performance.now() / 200 + k * 2.1;
      label(g, '★', p.x + Math.cos(a) * 16, p.y - 16 + Math.sin(a) * 5, false, 11);
    }
    if (chickens && isMe) { g.font = '14px sans-serif'; g.fillText('🐔', p.x + 19, p.y - 12); }
    label(g, name, p.x, p.y - 26 - float, isMe);
  }

  function draw({ myPid, nameOf, stick }) {
    mePid = myPid;
    stage.sky(0, '#3a6f5c');
    const now = timeline.now();
    if (!now) return null;
    const size = setup.cell, width = setup.cols * size, height = setup.rows * size;
    const me = now.p.get(myPid), myTeam = teamOf(setup.teams, myPid);
    const players = [...now.p.values()].sort((a, b) => a.y - b.y);

    g.save();
    stage.follow(me, width, height);
    g.fillStyle = 'rgba(16,48,40,.55)';
    g.beginPath(); g.roundRect(-46, -46, width + 92, height + 92, 20); g.fill();
    g.fillStyle = '#8ccf74';
    g.fillRect(0, 0, width, height);
    g.fillStyle = 'rgba(255,255,255,.1)';
    for (let i = 0; i < grid.length; i++) if ((i % setup.cols + Math.floor(i / setup.cols)) % 2) g.fillRect((i % setup.cols) * size, Math.floor(i / setup.cols) * size, size, size);
    for (let i = 0; i < grid.length; i++) drawCell(i, size);
    for (const i of now.shot.flames) drawFlame(i, size);
    for (const b of now.b.values()) if (!b.rest[2]) drawBomb(b);
    for (const p of players) drawPlayer(p, p.id === myPid, nameOf(p.id));
    for (const b of now.b.values()) if (b.rest[2]) drawBomb(b);
    if (news && performance.now() - news.at < 1300) label(g, news.text, news.x, news.y - 34 - (performance.now() - news.at) / 60, true, 13);
    const matrix = g.getTransform();
    g.restore();

    if (me && !me.rest[0]) { // where the nearest enemy is, if none is on the screen
      const ratio = g.getTransform().a;
      const foes = players.filter((p) => !p.rest[0] && teamOf(setup.teams, p.id) !== myTeam)
        .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y));
      if (foes[0]) edgeArrow(stage, (matrix.a * foes[0].x + matrix.e) / ratio, (matrix.d * foes[0].y + matrix.f) / ratio, TEAMS[teamOf(setup.teams, foes[0].id)].color);
    }
    drawStick(g, stick, 46);

    const alive = setup.teams.map((_, t) => players.filter((p) => teamOf(setup.teams, p.id) === t && !p.rest[0]).length);
    const count = countdown(now.time), time = Math.max(0, now.time) / 1000;
    let message = '', sub = '';
    if (count) sub = me ? youAre(setup.teams, myTeam) : '';
    else if (time < 0.9) message = 'Go!';
    else if (me?.rest[0]) {
      message = 'You are a ghost!';
      sub = time < setup.closing ? (me.rest[5] > 0 ? 'Next bomb in a moment' : 'Hit an enemy to come back') : 'Help your team from outside';
    } else if (me?.rest[1]) message = 'Oops, your own bomb!';
    else if (time > setup.closing - 2 && time < setup.closing + 3) message = 'The walls are closing in!';
    return { title: isSolo(setup.teams) ? `${alive.filter(Boolean).length} still in` : `Orange ${alive[0]} : ${alive[1]} Purple`, left: setup.closed - time, low: setup.closed - setup.closing, message, sub, count, playing: !!me };
  }

  return {
    setup(message) {
      setup = message;
      grid = [...message.grid];
      warned = new Set(message.warned);
    },
    snapshot(s) {
      for (const [i, value] of s.events) {
        if (value === -1) { warned.add(i); continue; }
        const me = s.p.find(([pid]) => pid === mePid);
        const x = ((i % setup.cols) + 0.5) * setup.cell, y = (Math.floor(i / setup.cols) + 0.5) * setup.cell;
        if (grid[i] >= ITEM && value === 0 && me && Math.hypot(me[1] - x, me[2] - y) < setup.cell) {
          news = { text: NAMES[grid[i] - ITEM], x, y, at: performance.now() };
          play('saved');
        }
        grid[i] = value;
      }
      if (s.flames.length > burning) play('boom');
      if (s.b.length > bombs) play('tick');
      burning = s.flames.length;
      bombs = s.b.length;
      timeline.push(s);
    },
    draw,
  };
}
