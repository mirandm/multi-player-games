import { TEAMS, blob, createCountdown, createLooks, createTimeline, drawScoreBar, drawStick, label, teamOf } from '../draw.js';
import { play } from '../sound.js';

const PIXELS = 8; // canvas pixels per cell

export function createView(stage) {
  const { g } = stage;
  const timeline = createTimeline(), countdown = createCountdown();
  const look = createLooks((from, to) => play(to ? 'fall' : 'saved'));
  const map = document.createElement('canvas');
  const c = map.getContext('2d');
  let setup = null;

  function paint(runs) {
    for (const [start, length, value] of runs) {
      const owner = value % 4, drawer = Math.floor(value / 4);
      for (let i = start; i < start + length; i++) {
        const x = (i % setup.cols) * PIXELS, y = Math.floor(i / setup.cols) * PIXELS;
        c.fillStyle = owner ? TEAMS[owner - 1].color : (i % setup.cols + Math.floor(i / setup.cols)) % 2 ? '#e9f1f5' : '#f6fafc';
        c.fillRect(x, y, PIXELS, PIXELS);
        if (!drawer) continue;
        c.globalAlpha = 0.6;
        c.fillStyle = TEAMS[teamOf(setup.teams, drawer) ?? 0].dark;
        c.fillRect(x, y, PIXELS, PIXELS);
        c.globalAlpha = 1;
      }
    }
  }

  function draw({ myPid, nameOf, stick }) {
    stage.sky(0);
    const now = timeline.now();
    if (!now) return null;
    const width = setup.cols * setup.cell, height = setup.rows * setup.cell;
    const me = now.p.get(myPid), myTeam = teamOf(setup.teams, myPid);

    g.save();
    stage.follow(me, width, height);
    g.fillStyle = '#17324a';
    g.beginPath(); g.roundRect(-8, -8, width + 16, height + 24, 12); g.fill();
    g.imageSmoothingEnabled = false;
    g.drawImage(map, 0, 0, width, height);
    for (const p of now.p.values()) {
      const l = look(p.id, p.x, p.y, p.rest[0]);
      if (p.rest[0]) continue;
      const team = TEAMS[teamOf(setup.teams, p.id) ?? 0];
      if (p.rest[1]) blob(g, { x: p.x - l.fx * 10, y: p.y - l.fy * 10, r: 11, color: team.light, look: l });
      blob(g, { x: p.x, y: p.y, r: 13, color: team.light, look: l, isMe: p.id === myPid });
      label(g, nameOf(p.id), p.x, p.y - 22, p.id === myPid);
    }
    g.restore();

    if (me) { // small map
      const w = 66, h = (w * setup.rows) / setup.cols, x = 14, y = stage.h - h - 20;
      g.fillStyle = '#17324a';
      g.beginPath(); g.roundRect(x - 4, y - 4, w + 8, h + 8, 6); g.fill();
      g.drawImage(map, x, y, w, h);
      g.fillStyle = '#17324a';
      g.beginPath(); g.arc(x + (me.x / width) * w, y + (me.y / height) * h, 4, 0, 7); g.fill();
    }
    const [orange, purple] = now.shot.share;
    drawScoreBar(stage, orange, purple);
    drawStick(g, stick, 40);

    const count = countdown(now.time);
    const message = count ? '' : now.time < 900 ? 'Go!' : me?.rest[0] ? 'They crossed your line!' : '';
    const sub = count && me ? `You are team ${TEAMS[myTeam].name}` : '';
    return { title: `${Math.round(orange)}% : ${Math.round(purple)}%`, left: setup.seconds - Math.max(0, now.time) / 1000, low: 15, message, sub, count, playing: !!me };
  }

  return {
    setup(message) {
      setup = message;
      map.width = setup.cols * PIXELS;
      map.height = setup.rows * PIXELS;
      paint(setup.runs);
    },
    snapshot(s) { paint(s.runs); timeline.push(s); },
    draw,
  };
}
