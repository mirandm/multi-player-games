// Used by the server (physics) and the phones (drawing), so moving parts are always in the same place.
export const RADIUS = 14;
export const ROPE = 96;
export const AIR_TIME = 0.58;

export function platformAt(p, t) {
  if (!p.move) return p;
  const s = Math.sin(p.move.phase + t * p.move.speed);
  return { ...p, x: p.x + p.move.x * s, y: p.y + p.move.y * s };
}

export function sweeperAngle(s, t) {
  return s.phase + t * s.speed;
}

export function ballAt(b, t) {
  return { x: b.x + b.reach * Math.sin(b.phase + t * b.speed), y: b.y };
}
