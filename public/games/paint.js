import { TEAMS, blob, createCountdown, createLooks, createTimeline, drawScoreBar, drawStick, label, teamOf, youAre } from '../draw.js';
import { play } from '../sound.js';
import { outline, smoothPath } from './outline.js';

export function createView(stage) {
  const { g } = stage;
  const timeline = createTimeline(), countdown = createCountdown();
  const look = createLooks((from, to) => play(to ? 'fall' : 'saved'));
  let setup = null, owner = null, drawers = null, areas = null;
  const open = new Map(); // pid -> number of grid cells the unfinished line covers
  const lines = new Map(); // pid -> [x, y, time] points of that line

  function paint(runs) {
    for (const [start, length, value] of runs) {
      for (let i = start; i < start + length; i++) {
        const before = drawers[i];
        if (before) open.set(before, open.get(before) - 1);
        drawers[i] = Math.floor(value / 4);
        if (drawers[i]) open.set(drawers[i], (open.get(drawers[i]) ?? 0) + 1);
        if (owner[i] !== value % 4) areas = null;
        owner[i] = value % 4;
      }
    }
  }

  // A line starts where its player left home and is gone once it is closed or cut.
  function follow(pid, x, y, out, time) {
    const line = lines.get(pid);
    if (out || !line) return lines.set(pid, out ? [] : [[x, y, time]]);
    if (!open.get(pid)) return lines.set(pid, [[x, y, time]]);
    const last = line.at(-1);
    if (!last || Math.hypot(x - last[0], y - last[1]) > 3) line.push([x, y, time]);
  }

  function drawAreas() {
    areas ??= setup.teams.map((_, team) => smoothPath(outline(setup.cols, setup.rows, (i) => owner[i] === team + 1), setup.cell));
    areas.forEach((area, team) => {
      g.fillStyle = TEAMS[team].color;
      g.fill(area, 'evenodd');
      g.strokeStyle = TEAMS[team].dark;
      g.lineWidth = 2;
      g.stroke(area);
    });
  }

  function drawLine(pid, player, time) {
    const points = lines.get(pid);
    if (!open.get(pid) || !points?.length) return;
    const shown = points.filter((p) => p[2] <= time);
    if (player) shown.push([player.x, player.y]);
    if (shown.length < 2) return;
    const team = TEAMS[teamOf(setup.teams, pid) ?? 0];
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(shown[0][0], shown[0][1]);
    for (let i = 1; i < shown.length - 1; i++) {
      const [x, y] = shown[i], next = shown[i + 1];
      g.quadraticCurveTo(x, y, (x + next[0]) / 2, (y + next[1]) / 2);
    }
    g.lineTo(shown.at(-1)[0], shown.at(-1)[1]);
    g.strokeStyle = team.dark; g.lineWidth = 8; g.stroke();
    g.strokeStyle = team.color; g.lineWidth = 4; g.stroke();
  }

  function drawMap(players, time) {
    g.fillStyle = '#f4f9fb';
    g.fillRect(0, 0, setup.cols * setup.cell, setup.rows * setup.cell);
    drawAreas();
    for (const pid of lines.keys()) drawLine(pid, players.get(pid), time);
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
    drawMap(now.p, now.time);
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
      g.save();
      g.translate(x, y);
      g.scale(w / width, w / width);
      drawMap(now.p, now.time);
      g.fillStyle = '#17324a';
      g.beginPath(); g.arc(me.x, me.y, (4 * width) / w, 0, 7); g.fill();
      g.restore();
    }
    const { share } = now.shot;
    drawScoreBar(stage, share);
    drawStick(g, stick, 40);

    const count = countdown(now.time);
    const message = count ? '' : now.time < 900 ? 'Go!' : me?.rest[0] ? 'They crossed your line!' : '';
    const sub = !count ? '' : `${me ? `${youAre(setup.teams, myTeam)}. ` : ''}First to ${setup.goal}% wins!`;
    return { title: share.map((s) => `${Math.round(s)}%`).join(' : '), left: setup.seconds - Math.max(0, now.time) / 1000, low: 15, message, sub, count, playing: !!me };
  }

  return {
    setup(message) {
      setup = message;
      owner = new Uint8Array(setup.cols * setup.rows);
      drawers = new Uint32Array(setup.cols * setup.rows);
      areas = null;
      open.clear();
      lines.clear();
      paint(setup.runs);
      // Lines already under way, for somebody who joins or reconnects in the middle of a round.
      for (const [pid, cells] of setup.lines) {
        lines.set(pid, cells.map((i) => [((i % setup.cols) + 0.5) * setup.cell, (Math.floor(i / setup.cols) + 0.5) * setup.cell, 0]));
      }
    },
    snapshot(s) {
      paint(s.runs);
      for (const [pid, x, y, out] of s.p) follow(pid, x, y, out, s.time);
      timeline.push(s);
    },
    draw,
  };
}
