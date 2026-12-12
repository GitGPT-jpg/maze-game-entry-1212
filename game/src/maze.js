// Lantern Labyrinth — maze generation, pathfinding and line-of-sight.
// A maze is a grid of cells; each cell records which of its four edges are
// walled. Generation is a seeded recursive backtracker with "braiding"
// (some dead-end walls knocked through) so every run has loops to dodge
// guards in, not just one forced corridor.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Stable per-cell hash for decoration (floor tint, moss, pebbles) so the
// art is identical on every frame and in every screenshot.
export function cellHash(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const DIRS = [
  { dx: 0, dy: -1, wall: 'n', opp: 's' },
  { dx: 1, dy: 0, wall: 'e', opp: 'w' },
  { dx: 0, dy: 1, wall: 's', opp: 'n' },
  { dx: -1, dy: 0, wall: 'w', opp: 'e' },
];

export function generateMaze(cols, rows, rng, braid = 0.14) {
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, n: true, e: true, s: true, w: true, visited: false });
    }
  }
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? null : cells[y * cols + x]);

  // Recursive backtracker (iterative).
  const stack = [at(0, 0)];
  stack[0].visited = true;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = DIRS
      .map((d) => ({ d, next: at(cur.x + d.dx, cur.y + d.dy) }))
      .filter((o) => o.next && !o.next.visited);
    if (!options.length) { stack.pop(); continue; }
    const { d, next } = options[Math.floor(rng() * options.length)];
    cur[d.wall] = false;
    next[d.opp] = false;
    next.visited = true;
    stack.push(next);
  }

  // Braid: knock through some dead-end walls to create loops.
  for (const cell of cells) {
    const walls = DIRS.filter((d) => cell[d.wall]);
    if (walls.length === 3 && rng() < braid * 3) {
      const inner = walls.filter((d) => at(cell.x + d.dx, cell.y + d.dy));
      if (!inner.length) continue;
      const d = inner[Math.floor(rng() * inner.length)];
      cell[d.wall] = false;
      at(cell.x + d.dx, cell.y + d.dy)[d.opp] = false;
    }
  }
  for (const cell of cells) delete cell.visited;
  return { cols, rows, cells, at };
}

export function neighbours(maze, cell) {
  const out = [];
  for (const d of DIRS) {
    if (cell[d.wall]) continue;
    const next = maze.at(cell.x + d.dx, cell.y + d.dy);
    if (next) out.push(next);
  }
  return out;
}

// Breadth-first distances from a start cell; -1 = unreachable.
export function bfsDistances(maze, start) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [start];
  dist[start.y * maze.cols + start.x] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const d0 = dist[cur.y * maze.cols + cur.x];
    for (const next of neighbours(maze, cur)) {
      const i = next.y * maze.cols + next.x;
      if (dist[i] === -1) { dist[i] = d0 + 1; queue.push(next); }
    }
  }
  return dist;
}

// Shortest cell path from a to b (inclusive), or null.
export function findPath(maze, a, b) {
  if (a === b) return [a];
  const prev = new Map([[a, null]]);
  const queue = [a];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const next of neighbours(maze, cur)) {
      if (prev.has(next)) continue;
      prev.set(next, cur);
      if (next === b) {
        const path = [b];
        let p = cur;
        while (p) { path.push(p); p = prev.get(p); }
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}

function segmentsCross(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  const d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}

// Is the straight line between two points (in cell coordinates) free of
// walls? Used for guard vision cones.
export function lineOfSight(maze, x0, y0, x1, y1) {
  const minX = Math.max(0, Math.floor(Math.min(x0, x1)) - 1);
  const maxX = Math.min(maze.cols - 1, Math.ceil(Math.max(x0, x1)) + 1);
  const minY = Math.max(0, Math.floor(Math.min(y0, y1)) - 1);
  const maxY = Math.min(maze.rows - 1, Math.ceil(Math.max(y0, y1)) + 1);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const c = maze.at(x, y);
      if (c.n && segmentsCross(x0, y0, x1, y1, x, y, x + 1, y)) return false;
      if (c.w && segmentsCross(x0, y0, x1, y1, x, y, x, y + 1)) return false;
      if (y === maze.rows - 1 && c.s && segmentsCross(x0, y0, x1, y1, x, y + 1, x + 1, y + 1)) return false;
      if (x === maze.cols - 1 && c.e && segmentsCross(x0, y0, x1, y1, x + 1, y, x + 1, y + 1)) return false;
    }
  }
  return true;
}
