// Builds a random course. Coordinates: x is centred on 0 (about -180..180), the goal is towards negative y.
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const side = () => (Math.random() < 0.5 ? -1 : 1);
const phase = () => Math.random() * Math.PI * 2;

// Each section starts at the far edge `y` of the last platform and returns where the next platform begins.
const SECTIONS = {
  gap(c, y) {
    c.platforms.push({ x: side() * 30, y: y - 95, w: 170, h: 70 });
    return y - 190;
  },
  bridge(c, y) {
    const x = side() * 70;
    c.platforms.push({ x, y: y - 55, w: 46, h: 120 });
    c.platforms.push({ x: 0, y: y - 130, w: 186, h: 46 });
    c.platforms.push({ x: -x, y: y - 205, w: 46, h: 120 });
    return y - 260;
  },
  gate(c, y) {
    c.platforms.push({ x: 0, y: y - 100, w: 260, h: 204 });
    c.gates.push({ y: y - 150, w: 260, plates: [{ x: -42, y: y - 85 }, { x: 42, y: y - 85 }] });
    return y - 200;
  },
  sweeper(c, y, speed) {
    // The bar is longer than the platform is wide: jump over it or fly off.
    c.platforms.push({ x: 0, y: y - 130, w: 210, h: 264 });
    c.sweepers.push({ x: 0, y: y - 130, reach: 125, phase: phase(), speed: side() * 1.45 * speed });
    return y - 260;
  },
  stones(c, y) {
    const s = side();
    for (let i = 0; i < 4; i++) c.platforms.push({ x: s * (i % 2 ? -34 : 34), y: y - 70 - i * 98, w: 78, h: 56 });
    return y - 434;
  },
  slider(c, y, speed) {
    c.platforms.push({ x: 0, y: y - 85, w: 130, h: 86, move: { x: 80, y: 0, phase: phase(), speed: 0.9 * speed } });
    return y - 170;
  },
  balls(c, y, speed) {
    c.platforms.push({ x: 0, y: y - 140, w: 270, h: 284 });
    for (let i = 0; i < 3; i++) {
      c.balls.push({ x: 0, y: y - 55 - i * 85, r: 17, reach: 118, phase: phase(), speed: 1.5 * speed });
    }
    return y - 280;
  },
  ferry(c, y, speed) {
    c.platforms.push({ x: 0, y: y - 145, w: 150, h: 96, move: { x: 0, y: 80, phase: phase(), speed: 0.8 * speed } });
    return y - 290;
  },
};

export function buildCourse(level) {
  const course = { platforms: [], gates: [], sweepers: [], balls: [], checkpoints: [], goal: null };
  const speed = Math.min(1.6, 1 + (level - 1) * 0.06);
  const names = ['gap', 'bridge', 'gate', 'sweeper'];
  if (level >= 2) names.push('stones', 'slider');
  if (level >= 3) names.push('balls', 'ferry');

  const addRest = (y, w, h, checkpoint) => {
    const platform = { x: 0, y: y - h / 2, w, h, checkpoint };
    course.platforms.push(platform);
    if (checkpoint) course.checkpoints.push(platform);
    return y - h;
  };

  course.sections = Math.min(15, 7 + level);
  let y = addRest(100, 340, 200, true);
  let previous = null;
  for (let i = 0; i < course.sections; i++) {
    const name = i === 0 ? 'gap' : pick(names.filter((n) => n !== previous));
    y = SECTIONS[name](course, y, speed);
    if (i < course.sections - 1) y = addRest(y, 240, 100, i % 2 === 1); // falling costs up to two sections
    previous = name;
  }
  course.goal = { x: 0, y: y - 100, w: 340, h: 200, goal: true };
  course.platforms.push(course.goal);
  return course;
}
