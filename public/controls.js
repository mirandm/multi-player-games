const DEAD = 9;
const TAP_MS = 220;
const COAST_MS = 130;    // keep walking briefly after lifting, so one thumb can run and tap to jump
const SEND_MS = 66;

export function attachControls(surface, jumpButton, { active, options, move, jump }) {
  let finger = null;     // { id, x0, y0, x, y, at, dragged }
  let dir = { x: 0, y: 0 };
  let sent = { x: 0, y: 0 };
  let coast = null;
  const keys = new Set();

  // options(): reach = finger travel for full power, hold = keep the direction after lifting the finger,
  // step = smallest change worth sending
  const stopSoon = () => {
    if (options().hold) return;
    clearTimeout(coast); coast = setTimeout(() => { if (!finger?.dragged) dir = { x: 0, y: 0 }; }, COAST_MS); };

  surface.addEventListener('pointerdown', (e) => {
    if (!active()) return;
    if (finger) return jump(); // a second finger anywhere jumps
    clearTimeout(coast);
    surface.setPointerCapture(e.pointerId);
    finger = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, at: performance.now(), dragged: false };
    if (!options().hold) setTimeout(() => { if (finger && !finger.dragged) dir = { x: 0, y: 0 }; }, TAP_MS);
  });
  surface.addEventListener('pointermove', (e) => {
    if (finger?.id !== e.pointerId) return;
    finger.x = e.clientX;
    finger.y = e.clientY;
    const dx = finger.x - finger.x0, dy = finger.y - finger.y0;
    const REACH = options().reach;
    const d = Math.hypot(dx, dy);
    if (!finger.dragged && d < DEAD) return;
    finger.dragged = true;
    if (d > REACH && !options().hold) { // the stick follows the finger, so turning around is instant
      finger.x0 = finger.x - (dx / d) * REACH;
      finger.y0 = finger.y - (dy / d) * REACH;
    }
    const scale = 1 / Math.max(REACH, d);
    dir = { x: dx * scale, y: dy * scale };
  });
  const lift = (e) => {
    if (finger?.id !== e.pointerId) return;
    if (e.type === 'pointerup' && !finger.dragged && performance.now() - finger.at < TAP_MS && active()) jump();
    finger = null;
    stopSoon();
  };
  surface.addEventListener('pointerup', lift);
  surface.addEventListener('pointercancel', lift);
  surface.addEventListener('contextmenu', (e) => e.preventDefault());

  // iPhones ignore user-scalable=no, so fast taps and pinches would zoom the page.
  for (const element of [surface, jumpButton]) {
    element.addEventListener('touchstart', (e) => { if (active()) e.preventDefault(); }, { passive: false });
  }
  for (const type of ['gesturestart', 'dblclick']) document.addEventListener(type, (e) => e.preventDefault());

  jumpButton.addEventListener('pointerdown', (e) => { e.preventDefault(); if (active()) jump(); });

  const KEYS = { ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0], ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1] };
  const onKey = (e) => {
    if (!active()) return keys.clear();
    if (e.key === ' ') {
      e.preventDefault();
      if (e.type === 'keydown' && !e.repeat) jump();
      return;
    }
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (!KEYS[key]) return;
    e.preventDefault();
    e.type === 'keydown' ? keys.add(key) : keys.delete(key);
    if (!keys.size && options().hold) return;
    const x = [...keys].reduce((sum, k) => sum + KEYS[k][0], 0);
    const y = [...keys].reduce((sum, k) => sum + KEYS[k][1], 0);
    const d = Math.hypot(x, y) || 1;
    dir = { x: x / d, y: y / d };
  };
  addEventListener('keydown', onKey);
  addEventListener('keyup', onKey);
  addEventListener('blur', () => { keys.clear(); finger = null; dir = { x: 0, y: 0 }; });

  // Only real changes are sent: this keeps the server within the free plan.
  let wasActive = false;
  setInterval(() => {
    if (!active()) {
      wasActive = false;
      dir = { x: 0, y: 0 };
      finger = null;
      return;
    }
    const stopped = !dir.x && !dir.y && (sent.x || sent.y);
    if (wasActive && !stopped && Math.hypot(dir.x - sent.x, dir.y - sent.y) < options().step) return;
    wasActive = true;
    sent = { x: Math.round(dir.x * 100) / 100, y: Math.round(dir.y * 100) / 100 };
    move(sent.x, sent.y);
  }, SEND_MS);

  return { stick: () => (finger?.dragged ? finger : null), dir: () => dir };
}
