import { TEAMS, circle, createBooms, createCountdown, createLooks, createTimeline, drawStick, face, label, line, isSolo, teamOf, youAre } from '../draw.js';
import { play } from '../sound.js';

export function createView(stage) {
  const { g } = stage;
  const timeline = createTimeline(), countdown = createCountdown(), booms = createBooms();
  const look = createLooks(), states = new Map();
  let setup = null;

  function weapon(kind, x, y, dir, turn = 0) {
    g.save();
    g.translate(x, y);
    g.scale(dir, 1);
    g.rotate(turn);
    if (kind === 'fish') {
      g.fillStyle = '#6fd3e8'; g.strokeStyle = '#1b5a70'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(16, 0, 14, 7, 0, 0, 7); g.moveTo(4, 0); g.lineTo(-5, -7); g.lineTo(-5, 7); g.closePath(); g.fill(); g.stroke();
      circle(g, 24, -2, 2, '#14324a');
    } else if (kind === 'rocket') {
      g.fillStyle = '#5d6b3c'; g.fillRect(-10, -5, 32, 10);
      g.fillStyle = '#e8483a'; g.fillRect(18, -7, 8, 14);
    } else if (kind === 'snow') {
      circle(g, 4, 0, 6.5, '#8fb6cc');
      circle(g, 4, 0, 5.5, '#fff');
    }
    g.restore();
  }

  function fighter(p, team, isMe, name) {
    const [, dir, ground, stunned, swinging, kind, stars] = p.rest;
    const l = look(p.id, p.x, p.y, 0);
    const t = performance.now();
    const color = TEAMS[team].color, dark = TEAMS[team].dark;
    // Legs and arms swing with the distance walked, and flail when somebody is hit.
    const step = stunned ? Math.sin(t / 45 + p.id) : ground ? Math.sin(l.walked / 9) : 0.7;
    const wobble = Math.sin(t / 160 + p.id * 2) * 2;
    g.save();
    g.translate(p.x, p.y);
    if (stunned) { g.translate(0, -17); g.rotate(Math.sin(t / 60 + p.id) * 0.9); g.translate(0, 17); }
    const hip = [0, -13], neck = [wobble * 0.5 + dir * 1.5, -26], head = [neck[0] + wobble * 0.4, -35];
    const hand = swinging ? [dir * 21, -23] : [dir * (9 + step * 3), -17 + wobble];
    const back = [-dir * (9 + step * 3), -17 - wobble];
    const limbs = [
      [hip, [step * 5 + 2, -7], [step * 9, 0]], [hip, [-step * 5 - 2, -7], [-step * 9, 0]],
      [hip, neck], [[neck[0], -24], back], [[neck[0], -24], hand],
    ];
    if (isMe) for (const limb of limbs) line(g, limb, '#fff', 11);
    for (const limb of limbs) line(g, limb, dark, 7.5);
    for (const limb of limbs) line(g, limb, color, 4.5);
    if (kind === 'fist') { if (swinging) circle(g, hand[0], hand[1], 7, '#e8483a'); } else weapon(kind, hand[0], hand[1], dir, swinging && kind === 'fish' ? 0.5 : -0.4 * (kind === 'fish'));
    circle(g, head[0], head[1], isMe ? 13 : 11, isMe ? '#fff' : dark);
    circle(g, head[0], head[1], 9.5, color);
    face(g, head[0], head[1], 9.5, dir * 0.9, 0, stunned);
    g.restore();
    label(g, name, p.x, p.y - 51, isMe, 11);
    if (stars) label(g, '★'.repeat(stars), p.x, p.y - 65, false, 11);
  }

  function draw({ myPid, nameOf, stick }) {
    stage.sky(0, '#355d8a');
    const now = timeline.now();
    if (!now) return null;
    const clock = now.mix('clock');
    const live = now.shot.fight === setup.fight;
    const t = Math.max(0, clock);

    g.save();
    stage.fit(setup.width, setup.height, 60);
    setup.platforms.forEach((f, i) => {
      const gone = t - f.fallAt;
      const x = f.x + (f.move ? Math.sin(t) * f.move : 0) + (gone > -1.5 && gone < 0 ? Math.sin(t * 60 + i) * 2.5 : 0);
      const y = f.y + (gone > 0 ? gone * gone * 700 : 0);
      if (y > setup.height + 300) return;
      g.fillStyle = '#4a3b2c';
      g.beginPath(); g.roundRect(x - f.w / 2, y, f.w, 16, 6); g.fill();
      g.fillStyle = gone > -1.5 ? '#e8743a' : f.move ? '#d9a066' : '#7cc861';
      g.beginPath(); g.roundRect(x - f.w / 2, y, f.w, 9, 5); g.fill();
    });
    for (const [kind, x, y] of now.shot.items) {
      circle(g, x, y - 14, 17, 'rgba(255,255,255,.3)');
      weapon(kind, x - (kind === 'snow' ? 4 : 9), y - 14, 1);
    }
    for (const p of now.p.values()) if (p.rest[0]) fighter(p, live ? teamOf(setup.teams, p.id) ?? 0 : 0, p.id === myPid, nameOf(p.id));
    for (const s of now.b.values()) weapon(s.rest[0], s.x, s.y, s.rest[1]);
    booms.draw(g);
    g.restore();
    drawStick(g, stick, 46);

    const me = now.p.get(myPid), myTeam = teamOf(setup.teams, myPid);
    const count = now.time < 0 ? countdown(now.time) : 0;
    const { winner } = now.shot;
    let message = '', sub = '';
    if (winner !== null) {
      message = winner < 0 ? 'Everybody fell!'
        : isSolo(setup.teams) ? `${nameOf(setup.teams[winner][0]) || TEAMS[winner].name} wins!` : `Team ${TEAMS[winner].name} wins!`;
      sub = winner >= 0 && myTeam === winner ? 'You get a star ★' : '';
    } else if (clock < 1) {
      message = myTeam === null || count ? '' : `You are ${TEAMS[myTeam].name}`;
      if (count && myTeam !== null) sub = youAre(setup.teams, myTeam);
    } else if (me && !me.rest[0]) message = 'You\'re out!';
    return { title: `Fight ${setup.fight} of ${setup.fights}`, left: 27 - t, low: 6, message, sub, count, playing: !!me };
  }

  return {
    setup(message) {
      if (setup?.fight !== message.fight) timeline.clear();
      setup = message;
    },
    snapshot(s) {
      booms.add(s.booms);
      for (const [pid, , , alive, , , stunned, swinging] of s.p) {
        const old = states.get(pid);
        if (old && !old.stunned && stunned) play('hit');
        if (old?.alive && !alive) play('fall');
        states.set(pid, { stunned, alive, swinging });
      }
      timeline.push(s);
    },
    draw,
  };
}
