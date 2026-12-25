// Turns a set of grid cells into closed loops around them, as corner points in cell units. Holes get their own loop.
export function outline(cols, rows, inside) {
  const at = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && inside(r * cols + c);
  const key = (x, y) => y * (cols + 1) + x;
  const edges = new Map(); // start corner -> edges, running clockwise around the cells
  const add = (x, y, dx, dy) => {
    const k = key(x, y);
    if (!edges.has(k)) edges.set(k, []);
    edges.get(k).push([x, y, dx, dy]);
  };
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (!at(c, r)) continue;
    if (!at(c, r - 1)) add(c, r, 1, 0);
    if (!at(c + 1, r)) add(c + 1, r, 0, 1);
    if (!at(c, r + 1)) add(c + 1, r + 1, -1, 0);
    if (!at(c - 1, r)) add(c, r + 1, 0, -1);
  }
  const loops = [];
  for (const list of edges.values()) {
    while (list.length) {
      const loop = [];
      let edge = list.pop();
      while (edge) {
        const [x, y, dx, dy] = edge;
        loop.push([x, y]);
        const next = edges.get(key(x + dx, y + dy)) ?? [];
        // Where two cells only touch at a corner there are two ways on: turning right keeps the loop simple.
        const right = next.findIndex((e) => e[2] === -dy && e[3] === dx);
        edge = next.splice(right >= 0 ? right : 0, 1)[0];
      }
      loops.push(loop);
    }
  }
  return loops;
}

// The loops as one smooth path: a curve through the middle of each cell side, so stair steps become straight diagonals.
export function smoothPath(loops, size) {
  const path = new Path2D();
  const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  for (const loop of loops) {
    const sides = loop.map((point, i) => middle(point, loop[(i + 1) % loop.length]).map((v) => v * size));
    path.moveTo(...middle(sides.at(-1), sides[0]));
    sides.forEach((side, i) => path.quadraticCurveTo(...side, ...middle(side, sides[(i + 1) % sides.length])));
    path.closePath();
  }
  return path;
}
