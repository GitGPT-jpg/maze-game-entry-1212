// Lantern Labyrinth — a night-garden maze game.
//
// You are the lantern keeper. Each level is a freshly grown hedge-and-stone
// labyrinth: find the golden key, gather starlight shards, dodge the shadow
// wraiths on patrol, and slip through the Moon Gate before they catch you.
// Your lantern lights the paths around you and the map on the right fills
// in as you explore; every run is timed and every step is counted.
//
// Controls: WASD / arrows to walk, Shift to dash, click a path to walk
// there, Tab for the big map, P pause, M mute, R restart the level.
//
// Deterministic screenshot states: ?shot=start|play|map|end&seed=N

import { generateMaze, bfsDistances, findPath, lineOfSight, mulberry32, cellHash } from './maze.js';
import { drawKeeper, drawWraith, drawShard, drawKey, drawMoonGate, drawHeart } from './art.js';
import { SoundBank } from './audio.js';

const W = 1280, H = 800;
const MAZE_BOX = { x: 28, y: 94, w: 868, h: 662 };
const PANEL = { x: 920, y: 94, w: 332, h: 662 };
const LEVEL_NAMES = [
  'The Mossbound Court', 'The Firefly Hollow', 'The Sunken Cloister',
  'The Thornwood Deep', 'The Moon Gate Sanctum',
];
const DIFFICULTIES = {
  cozy: { label: 'Cozy', hearts: 4, guardSpeed: 0.8, extraGuards: 0 },
  normal: { label: 'Normal', hearts: 3, guardSpeed: 1, extraGuards: 0 },
  perilous: { label: 'Perilous', hearts: 2, guardSpeed: 1.18, extraGuards: 1 },
};

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const sound = new SoundBank();

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const shotSeed = Number(params.get('seed') || 7);

const G = {
  state: 'title', // title | playing | paused | map | clear | over | victory
  difficulty: 'normal',
  level: 1,
  seed: (Math.random() * 1e9) | 0,
  maze: null, cell: 40, ox: 0, oy: 0,
  startCell: null, exitCell: null, keyCell: null,
  gems: [], guards: [], explored: null, exploredCount: 0,
  player: null, hasKey: false, gateOpen: 0, hearts: 3,
  run: { time: 0, steps: 0, gems: 0, gemsTotal: 0, score: 0 },
  levelStart: { time: 0, steps: 0, gems: 0, score: 0 },
  particles: [], floaters: [], fireflies: [],
  keys: new Set(), buttons: [], mouse: { x: -99, y: -99 },
  shake: 0, flash: 0, message: '', messageUntil: 0,
  comboTimer: 0, rating: 'S', frozen: false, now: 0,
};

const stars = Array.from({ length: 170 }, (_, i) => ({
  x: cellHash(i, 3, 11) * W, y: cellHash(i, 7, 12) * H,
  r: 0.6 + cellHash(i, 5, 13) * 1.5, tw: cellHash(i, 9, 14) * Math.PI * 2,
}));

// ---------------------------------------------------------------- levels

function levelConfig(n) {
  return {
    cols: Math.min(31, 11 + n * 4),
    rows: Math.min(19, 9 + n * 2),
    guards: Math.min(6, n) + DIFFICULTIES[G.difficulty].extraGuards,
    gems: 5 + n,
    name: LEVEL_NAMES[n - 1] || 'The Endless Garden',
  };
}

function setupLevel(n, seed) {
  const cfg = levelConfig(n);
  const rng = mulberry32(seed);
  const maze = generateMaze(cfg.cols, cfg.rows, rng);
  G.level = n;
  G.maze = maze;
  G.cell = Math.min(MAZE_BOX.w / cfg.cols, MAZE_BOX.h / cfg.rows);
  G.ox = MAZE_BOX.x + (MAZE_BOX.w - G.cell * cfg.cols) / 2;
  G.oy = MAZE_BOX.y + (MAZE_BOX.h - G.cell * cfg.rows) / 2;

  const start = maze.at(0, cfg.rows - 1);
  const dist = bfsDistances(maze, start);
  let exit = start, maxDist = 0;
  for (const c of maze.cells) {
    const d = dist[c.y * cfg.cols + c.x];
    if (d > maxDist) { maxDist = d; exit = c; }
  }

  // Key: prefer a dead end a good walk from both start and gate.
  const deadEnds = maze.cells.filter((c) => [c.n, c.e, c.s, c.w].filter(Boolean).length === 3);
  const keyPool = deadEnds.filter((c) => {
    const d = dist[c.y * cfg.cols + c.x];
    return c !== exit && d > maxDist * 0.35 && d < maxDist * 0.85;
  });
  const keyCell = (keyPool.length ? keyPool : deadEnds.filter((c) => c !== exit))[
    Math.floor(rng() * Math.max(1, (keyPool.length ? keyPool : deadEnds).length))] || maze.at(cfg.cols - 1, 0);

  // Starlight shards scattered away from the start.
  const gems = [];
  const shuffled = maze.cells
    .filter((c) => c !== start && c !== exit && c !== keyCell && dist[c.y * cfg.cols + c.x] > 3)
    .sort(() => rng() - 0.5);
  for (const c of shuffled) {
    if (gems.length >= cfg.gems) break;
    if (gems.some((g) => Math.abs(g.cell.x - c.x) + Math.abs(g.cell.y - c.y) < 4)) continue;
    gems.push({ cell: c, taken: false, phase: rng() * Math.PI * 2 });
  }

  // Wraiths spawn deep in the maze, spread apart.
  const guards = [];
  const guardPool = maze.cells
    .filter((c) => dist[c.y * cfg.cols + c.x] > maxDist * 0.45 && c !== exit)
    .sort(() => rng() - 0.5);
  for (const c of guardPool) {
    if (guards.length >= cfg.guards) break;
    if (guards.some((g) => Math.abs(g.home.x - c.x) + Math.abs(g.home.y - c.y) < 6)) continue;
    guards.push({
      x: c.x + 0.5, y: c.y + 0.5, home: c, path: [], pathI: 0,
      state: 'patrol', alert: 0, facing: rng() < 0.5 ? -1 : 1,
      phase: rng() * Math.PI * 2, repath: rng() * 0.5, lostSight: 0, wait: 0,
    });
  }

  G.startCell = start;
  G.exitCell = exit;
  G.keyCell = keyCell;
  G.gems = gems;
  G.guards = guards;
  G.explored = new Uint8Array(cfg.cols * cfg.rows);
  G.exploredCount = 0;
  G.hasKey = false;
  G.gateOpen = 0;
  G.player = {
    x: start.x + 0.5, y: start.y + 0.5, facing: 1, phase: 0,
    cellX: start.x, cellY: start.y, invuln: 0, stamina: 1,
    path: [], pathI: 0, stepAcc: 0, moving: false,
  };
  G.particles = [];
  G.floaters = [];
  G.fireflies = Array.from({ length: 42 }, () => ({
    x: rng() * cfg.cols, y: rng() * cfg.rows,
    phase: rng() * Math.PI * 2, speed: 0.14 + rng() * 0.3,
  }));
  G.levelStart = { ...G.run };
  markExplored(G.player.x, G.player.y, 2.7);
  announce(`Level ${n}: ${cfg.name}. Find the golden key.`);
}

function startRun() {
  G.run = { time: 0, steps: 0, gems: 0, gemsTotal: 0, score: 0 };
  G.hearts = DIFFICULTIES[G.difficulty].hearts;
  setupLevel(1, G.seed);
  G.run.gemsTotal = G.gems.length;
  G.state = 'playing';
  showMessage('Find the golden key ✦ then reach the Moon Gate');
}

function nextLevel() {
  const n = G.level + 1;
  setupLevel(n, (G.seed + n * 7919) | 0);
  G.run.gemsTotal += G.gems.length;
  G.state = 'playing';
  showMessage(`Level ${n} — ${levelConfig(n).name}`);
}

function markExplored(x, y, radius) {
  const { cols, rows } = G.maze;
  const x0 = Math.max(0, Math.floor(x - radius)), x1 = Math.min(cols - 1, Math.ceil(x + radius));
  const y0 = Math.max(0, Math.floor(y - radius)), y1 = Math.min(rows - 1, Math.ceil(y + radius));
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) {
      if (Math.hypot(cx + 0.5 - x, cy + 0.5 - y) > radius) continue;
      const i = cy * cols + cx;
      if (!G.explored[i]) { G.explored[i] = 1; G.exploredCount++; }
    }
  }
}

function announce(text) { if (statusEl) statusEl.textContent = text; }
function showMessage(text, ms = 3400) {
  G.message = text;
  G.messageUntil = G.now + ms;
  announce(text);
}

function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- update

function wallRectsNear(x, y) {
  const rects = [];
  const t = 0.17;
  const cx = Math.floor(x), cy = Math.floor(y);
  for (let j = cy - 1; j <= cy + 1; j++) {
    for (let i = cx - 1; i <= cx + 1; i++) {
      const c = G.maze.at(i, j);
      if (!c) continue;
      if (c.n) rects.push([i - t / 2, j - t / 2, i + 1 + t / 2, j + t / 2]);
      if (c.w) rects.push([i - t / 2, j - t / 2, i + t / 2, j + 1 + t / 2]);
      if (j === G.maze.rows - 1 && c.s) rects.push([i - t / 2, j + 1 - t / 2, i + 1 + t / 2, j + 1 + t / 2]);
      if (i === G.maze.cols - 1 && c.e) rects.push([i + 1 - t / 2, j - t / 2, i + 1 + t / 2, j + 1 + t / 2]);
    }
  }
  return rects;
}

// Push a circle (in cell coordinates) out of every nearby wall block.
function collide(p, radius) {
  for (const [x0, y0, x1, y1] of wallRectsNear(p.x, p.y)) {
    const nx = Math.max(x0, Math.min(p.x, x1));
    const ny = Math.max(y0, Math.min(p.y, y1));
    const dx = p.x - nx, dy = p.y - ny;
    const d2 = dx * dx + dy * dy;
    if (d2 >= radius * radius) continue;
    if (d2 > 1e-9) {
      const d = Math.sqrt(d2);
      p.x = nx + (dx / d) * radius;
      p.y = ny + (dy / d) * radius;
    } else {
      // Centre inside the block: leave by the shallowest side.
      const left = p.x - x0, right = x1 - p.x, top = p.y - y0, bottom = y1 - p.y;
      const m = Math.min(left, right, top, bottom);
      if (m === left) p.x = x0 - radius;
      else if (m === right) p.x = x1 + radius;
      else if (m === top) p.y = y0 - radius;
      else p.y = y1 + radius;
    }
  }
  p.x = Math.max(radius, Math.min(G.maze.cols - radius, p.x));
  p.y = Math.max(radius, Math.min(G.maze.rows - radius, p.y));
}

function burst(x, y, color, count = 16, speed = 2.2) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = (0.3 + Math.random() * 0.7) * speed;
    G.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.6,
      life: 0, maxLife: 0.55 + Math.random() * 0.6,
      size: 0.035 + Math.random() * 0.05, color,
    });
  }
}

function floater(x, y, text, color = '#ffe9b0') {
  G.floaters.push({ x, y, text, color, life: 0 });
}

function hurtPlayer() {
  G.hearts--;
  G.flash = 1;
  G.shake = 9;
  sound.hurt();
  burst(G.player.x, G.player.y, '#ff7d9c', 22, 2.6);
  if (G.hearts <= 0) {
    G.state = 'over';
    sound.gameOver();
    announce('The wraiths caught you. Game over.');
    return;
  }
  G.player.x = G.startCell.x + 0.5;
  G.player.y = G.startCell.y + 0.5;
  G.player.cellX = G.startCell.x;
  G.player.cellY = G.startCell.y;
  G.player.path = [];
  G.player.invuln = 2.2;
  for (const g of G.guards) { g.state = 'patrol'; g.alert = 0; g.path = []; }
  showMessage(`A wraith caught you! ${G.hearts} ${G.hearts === 1 ? 'heart' : 'hearts'} left — back to the start.`);
}

function levelClear() {
  const gemsHere = G.gems.filter((g) => g.taken).length;
  const bonus = 500 + gemsHere * 50 + (gemsHere === G.gems.length ? 300 : 0);
  G.run.score += bonus;
  burst(G.exitCell.x + 0.5, G.exitCell.y + 0.5, '#d8b4ff', 42, 3.4);
  burst(G.exitCell.x + 0.5, G.exitCell.y + 0.5, '#ffd98a', 30, 2.6);
  if (G.level >= 5) {
    const ratio = G.run.gems / Math.max(1, G.run.gemsTotal);
    G.rating = G.run.time < 780 && ratio > 0.8 && G.hearts >= 2 ? 'S'
      : ratio > 0.6 ? 'A' : ratio > 0.35 ? 'B' : 'C';
    G.state = 'victory';
    sound.victory();
    announce('You escaped the Lantern Labyrinth!');
  } else {
    G.state = 'clear';
    sound.levelClear();
    announce(`Level ${G.level} clear!`);
  }
}

function updateGuard(g, dt) {
  const p = G.player;
  const distP = Math.hypot(p.x - g.x, p.y - g.y);
  const sees = distP < 3.4 && lineOfSight(G.maze, g.x, g.y, p.x, p.y);
  if (sees && G.state === 'playing') {
    if (g.state !== 'chase') sound.alert();
    g.state = 'chase';
    g.lostSight = 0;
    g.alert = Math.min(1, g.alert + dt * 3);
  } else {
    g.lostSight += dt;
    if (g.lostSight > 2.6) g.state = 'patrol';
    g.alert = Math.max(0, g.alert - dt * 0.7);
  }

  g.repath -= dt;
  const myCell = G.maze.at(Math.floor(g.x), Math.floor(g.y));
  if (g.state === 'chase' && g.repath <= 0) {
    g.repath = 0.4;
    const target = G.maze.at(Math.floor(p.x), Math.floor(p.y));
    const path = myCell && target ? findPath(G.maze, myCell, target) : null;
    if (path) { g.path = path.slice(1); g.pathI = 0; }
  } else if (g.state === 'patrol' && g.pathI >= g.path.length) {
    g.wait -= dt;
    if (g.wait <= 0) {
      g.wait = 0.4 + Math.random() * 0.9;
      const dest = G.maze.cells[(Math.random() * G.maze.cells.length) | 0];
      const path = myCell ? findPath(G.maze, myCell, dest) : null;
      if (path && path.length > 2) { g.path = path.slice(1); g.pathI = 0; }
    }
  }

  const diff = DIFFICULTIES[G.difficulty];
  const speed = (g.state === 'chase' ? 2.42 : 1.5) * diff.guardSpeed;
  if (g.pathI < g.path.length) {
    const target = g.path[g.pathI];
    const tx = target.x + 0.5, ty = target.y + 0.5;
    const dx = tx - g.x, dy = ty - g.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.06) g.pathI++;
    else {
      g.x += (dx / d) * speed * dt;
      g.y += (dy / d) * speed * dt;
      if (Math.abs(dx) > 0.05) g.facing = dx > 0 ? 1 : -1;
      g.phase += dt * 6;
    }
  }

  if (G.state === 'playing' && distP < 0.52 && p.invuln <= 0) hurtPlayer();
}

function update(dt) {
  G.now += dt * 1000;
  // Ambient life runs in every state.
  for (const f of G.fireflies) {
    f.phase += dt * f.speed * 2;
    f.x += Math.cos(f.phase) * dt * f.speed;
    f.y += Math.sin(f.phase * 1.3) * dt * f.speed * 0.7;
    f.x = Math.max(0.2, Math.min(G.maze.cols - 0.2, f.x));
    f.y = Math.max(0.2, Math.min(G.maze.rows - 0.2, f.y));
  }
  for (const pt of G.particles) {
    pt.life += dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    pt.vy += dt * 1.1; pt.vx *= 0.985;
  }
  G.particles = G.particles.filter((pt) => pt.life < pt.maxLife);
  for (const fl of G.floaters) { fl.life += dt; fl.y -= dt * 0.55; }
  G.floaters = G.floaters.filter((fl) => fl.life < 1.5);
  G.shake = Math.max(0, G.shake - dt * 26);
  G.flash = Math.max(0, G.flash - dt * 2.2);
  if (G.comboTimer > 0) { G.comboTimer -= dt; if (G.comboTimer <= 0) sound.gemCombo = 0; }

  if (G.state === 'title') {
    for (const g of G.guards) updateGuard(g, dt * 0.7);
    return;
  }
  if (G.state !== 'playing') return;

  G.run.time += dt;
  const p = G.player;
  p.invuln = Math.max(0, p.invuln - dt);

  // --- movement: keys win over click-to-walk paths
  let dx = 0, dy = 0;
  if (G.keys.has('left')) dx -= 1;
  if (G.keys.has('right')) dx += 1;
  if (G.keys.has('up')) dy -= 1;
  if (G.keys.has('down')) dy += 1;
  const dashing = (G.keys.has('dash')) && p.stamina > 0.02 && (dx || dy || p.pathI < p.path.length);
  if (dx || dy) {
    p.path = [];
    const len = Math.hypot(dx, dy);
    dx /= len; dy /= len;
  } else if (p.pathI < p.path.length) {
    const target = p.path[p.pathI];
    const tx = target.x + 0.5, ty = target.y + 0.5;
    const ddx = tx - p.x, ddy = ty - p.y;
    const d = Math.hypot(ddx, ddy);
    if (d < 0.07) p.pathI++;
    else { dx = ddx / d; dy = ddy / d; }
  }

  const speed = 3.45 * (dashing ? 1.78 : 1);
  p.moving = !!(dx || dy);
  if (dashing && p.moving) {
    p.stamina = Math.max(0, p.stamina - dt * 0.42);
    if (Math.random() < 0.65) {
      G.particles.push({
        x: p.x - dx * 0.25, y: p.y - dy * 0.25 + 0.25,
        vx: -dx * 0.7, vy: -dy * 0.7 - 0.2, life: 0, maxLife: 0.4,
        size: 0.05, color: '#ffd98a',
      });
    }
  } else {
    p.stamina = Math.min(1, p.stamina + dt * 0.3);
  }

  if (p.moving) {
    p.x += dx * speed * dt;
    collide(p, 0.3);
    p.y += dy * speed * dt;
    collide(p, 0.3);
    if (Math.abs(dx) > 0.1) p.facing = dx > 0 ? 1 : -1;
    p.phase += dt * speed * 3.4;
    p.stepAcc += speed * dt;
    if (p.stepAcc > 0.52) { p.stepAcc = 0; sound.step(); }
    const cx = Math.floor(p.x), cy = Math.floor(p.y);
    if (cx !== p.cellX || cy !== p.cellY) {
      p.cellX = cx; p.cellY = cy;
      G.run.steps++;
    }
    markExplored(p.x, p.y, 2.7);
  }

  // --- pickups and the gate
  for (const gem of G.gems) {
    if (gem.taken) continue;
    if (Math.hypot(gem.cell.x + 0.5 - p.x, gem.cell.y + 0.5 - p.y) < 0.48) {
      gem.taken = true;
      G.run.gems++;
      G.run.score += 100;
      G.comboTimer = 2.4;
      sound.gem();
      burst(gem.cell.x + 0.5, gem.cell.y + 0.5, '#8feaff', 15, 1.9);
      floater(gem.cell.x + 0.5, gem.cell.y + 0.1, '+100', '#aef3ff');
    }
  }
  if (!G.hasKey && Math.hypot(G.keyCell.x + 0.5 - p.x, G.keyCell.y + 0.5 - p.y) < 0.55) {
    G.hasKey = true;
    G.run.score += 250;
    sound.key();
    burst(G.keyCell.x + 0.5, G.keyCell.y + 0.5, '#ffd98a', 24, 2.3);
    floater(G.keyCell.x + 0.5, G.keyCell.y, 'Golden key! +250', '#ffe9b0');
    showMessage('You have the golden key — reach the Moon Gate ✦');
  }
  const gateDist = Math.hypot(G.exitCell.x + 0.5 - p.x, G.exitCell.y + 0.5 - p.y);
  if (G.hasKey && G.gateOpen < 1 && gateDist < 1.15) {
    if (G.gateOpen === 0) { sound.unlockGate(); showMessage('The Moon Gate opens…'); }
    G.gateOpen = Math.min(1, G.gateOpen + dt * 1.4);
  }
  if (G.gateOpen > 0.75 && gateDist < 0.42) { levelClear(); return; }
  if (!G.hasKey && gateDist < 0.75 && G.now - (G.lastLockedMsg || 0) > 2600) {
    G.lastLockedMsg = G.now;
    showMessage('The Moon Gate is locked — find the golden key first.');
  }

  for (const g of G.guards) updateGuard(g, dt);
}

// ---------------------------------------------------------------- render

const px = (x) => G.ox + x * G.cell;
const py = (y) => G.oy + y * G.cell;

function roundRect(x, y, w, h, r, fill, stroke) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.4; ctx.stroke(); }
}

function text(str, x, y, { size = 16, color = '#e8ecf6', font = '600', align = 'left', family = '"Segoe UI", system-ui, sans-serif' } = {}) {
  ctx.font = `${font} ${size}px ${family}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function drawBackground(t) {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0a1226');
  bg.addColorStop(0.55, '#0b1a2e');
  bg.addColorStop(1, '#071120');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  for (const s of stars) {
    const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 0.001 + s.tw));
    ctx.fillStyle = `rgba(220,232,255,${a})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFloorAndWalls(t) {
  const { cols, rows } = G.maze;
  const c = G.cell;
  // Garden bed under the whole maze.
  roundRect(G.ox - 12, G.oy - 12, cols * c + 24, rows * c + 24, 18, '#0d2430', 'rgba(126,200,190,0.25)');

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const h1 = cellHash(x, y, G.level);
      const h2 = cellHash(x, y, G.level + 40);
      const base = h1 < 0.5 ? '#1f4a5c' : h1 < 0.8 ? '#235262' : '#1b4252';
      ctx.fillStyle = base;
      ctx.fillRect(px(x), py(y), c + 1, c + 1);
      // Flagstone inset with a worn edge.
      ctx.fillStyle = `rgba(255,255,255,${0.025 + h2 * 0.03})`;
      ctx.beginPath();
      ctx.roundRect(px(x) + 3, py(y) + 3, c - 6, c - 6, 6);
      ctx.fill();
      if (h2 > 0.86) { // pebbles
        ctx.fillStyle = 'rgba(190,205,220,0.35)';
        ctx.beginPath();
        ctx.arc(px(x) + c * (0.25 + h1 * 0.5), py(y) + c * 0.7, c * 0.045, 0, Math.PI * 2);
        ctx.arc(px(x) + c * 0.72, py(y) + c * (0.2 + h1 * 0.3), c * 0.035, 0, Math.PI * 2);
        ctx.fill();
      }
      if (h1 > 0.9) { // grass tuft
        ctx.strokeStyle = 'rgba(96,190,130,0.65)';
        ctx.lineWidth = Math.max(1, c * 0.03);
        ctx.lineCap = 'round';
        const gx = px(x) + c * 0.22, gy = py(y) + c * 0.85;
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(gx + i * c * 0.06, gy);
          ctx.quadraticCurveTo(gx + i * c * 0.1, gy - c * 0.16, gx + i * c * 0.14, gy - c * 0.24);
          ctx.stroke();
        }
      }
    }
  }

  // Start runestone.
  const sx = px(G.startCell.x + 0.5), sy = py(G.startCell.y + 0.5);
  ctx.strokeStyle = 'rgba(255,217,138,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(sx, sy, c * 0.36, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,217,138,0.3)';
  ctx.beginPath();
  ctx.arc(sx, sy, c * 0.26, t * 0.0004, t * 0.0004 + Math.PI * 1.5);
  ctx.stroke();

  // Click-to-walk path dots.
  const p = G.player;
  if (p.pathI < p.path.length && G.state === 'playing') {
    ctx.fillStyle = 'rgba(255,217,138,0.75)';
    for (let i = p.pathI; i < p.path.length; i++) {
      const cell = p.path[i];
      ctx.beginPath();
      ctx.arc(px(cell.x + 0.5), py(cell.y + 0.5), 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Walls: layered stone-and-hedge strokes with mossy highlights.
  const segments = [];
  for (const cell of G.maze.cells) {
    if (cell.n) segments.push([cell.x, cell.y, cell.x + 1, cell.y]);
    if (cell.w) segments.push([cell.x, cell.y, cell.x, cell.y + 1]);
    if (cell.y === rows - 1 && cell.s) segments.push([cell.x, cell.y + 1, cell.x + 1, cell.y + 1]);
    if (cell.x === cols - 1 && cell.e) segments.push([cell.x + 1, cell.y, cell.x + 1, cell.y + 1]);
  }
  const passes = [
    { w: 0.3, color: 'rgba(4,10,18,0.55)', dy: 0.045 },   // drop shadow
    { w: 0.26, color: '#3a5872', dy: 0 },                  // stone body
    { w: 0.17, color: '#527a94', dy: -0.02 },              // lit face
    { w: 0.075, color: '#74ac84', dy: -0.055 },            // mossy crest
  ];
  ctx.lineCap = 'round';
  for (const pass of passes) {
    ctx.strokeStyle = pass.color;
    ctx.lineWidth = Math.max(2, c * pass.w);
    ctx.beginPath();
    for (const [x0, y0, x1, y1] of segments) {
      ctx.moveTo(px(x0), py(y0 + pass.dy));
      ctx.lineTo(px(x1), py(y1 + pass.dy));
    }
    ctx.stroke();
  }
  // Moss speckles and tiny wall flowers, hashed so they never shimmer.
  for (const [x0, y0, x1, y1] of segments) {
    const h = cellHash(x0 * 3 + x1, y0 * 5 + y1, G.level + 90);
    if (h < 0.45) continue;
    const mx = px(x0 + (x1 - x0) * h), my = py(y0 + (y1 - y0) * h) - c * 0.07;
    ctx.fillStyle = h > 0.93 ? 'rgba(255,170,200,0.9)' : 'rgba(120,205,140,0.75)';
    ctx.beginPath();
    ctx.arc(mx, my, Math.max(1.2, c * 0.04), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawVisionCone(g) {
  const p = G.player;
  const angle = Math.atan2(p.y - g.y, p.x - g.x);
  const facingAngle = g.state === 'chase' ? angle : (g.facing > 0 ? 0 : Math.PI);
  const radius = 3.4 * G.cell;
  const grad = ctx.createRadialGradient(px(g.x), py(g.y), 4, px(g.x), py(g.y), radius);
  const hot = g.alert > 0.4;
  grad.addColorStop(0, hot ? 'rgba(255,90,90,0.30)' : 'rgba(190,150,255,0.20)');
  grad.addColorStop(1, 'rgba(190,150,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(px(g.x), py(g.y));
  ctx.arc(px(g.x), py(g.y), radius, facingAngle - 0.62, facingAngle + 0.62);
  ctx.closePath();
  ctx.fill();
}

function drawDarkness(t) {
  const { cols, rows } = G.maze;
  const c = G.cell;
  const p = G.player;
  // Unexplored cells are near-black; explored ones keep a memory of light.
  ctx.fillStyle = 'rgba(3,7,16,0.78)';
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (!G.explored[y * cols + x]) ctx.fillRect(px(x) - 0.5, py(y) - 0.5, c + 1, c + 1);
    }
  }
  // Lantern falloff over everything.
  const lx = px(p.x), ly = py(p.y);
  const grad = ctx.createRadialGradient(lx, ly, c * 1.6, lx, ly, c * 7.5);
  grad.addColorStop(0, 'rgba(5,10,22,0)');
  grad.addColorStop(0.45, 'rgba(5,10,22,0.14)');
  grad.addColorStop(1, 'rgba(4,8,18,0.44)');
  ctx.fillStyle = grad;
  ctx.fillRect(G.ox - 12, G.oy - 12, cols * c + 24, rows * c + 24);

  // Warm lantern glow, additive.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, c * 3.6);
  const flicker = 0.22 + Math.sin(t * 0.011) * 0.015 + Math.sin(t * 0.023) * 0.01;
  glow.addColorStop(0, `rgba(255,190,100,${flicker + 0.1})`);
  glow.addColorStop(0.55, `rgba(255,160,70,${flicker * 0.55})`);
  glow.addColorStop(1, 'rgba(255,140,50,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(lx - c * 3.6, ly - c * 3.6, c * 7.2, c * 7.2);

  // Fireflies drifting through the dark.
  for (const f of G.fireflies) {
    const a = 0.25 + 0.6 * (0.5 + 0.5 * Math.sin(t * 0.0022 + f.phase * 3));
    ctx.fillStyle = `rgba(255,240,170,${a})`;
    ctx.beginPath();
    ctx.arc(px(f.x), py(f.y), 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // The Moon Gate's beacon and the key's glint pierce the darkness, so the
  // goal is always marked even before you have charted the way there.
  const gx = px(G.exitCell.x + 0.5), gy = py(G.exitCell.y + 0.5);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const beacon = ctx.createRadialGradient(gx, gy, 2, gx, gy, c * 1.5);
  beacon.addColorStop(0, `rgba(205,170,255,${0.5 + 0.14 * Math.sin(t * 0.003)})`);
  beacon.addColorStop(1, 'rgba(160,100,255,0)');
  ctx.fillStyle = beacon;
  ctx.fillRect(gx - c * 1.5, gy - c * 1.5, c * 3, c * 3);
  if (!G.hasKey) {
    const kx = px(G.keyCell.x + 0.5), ky = py(G.keyCell.y + 0.5);
    const glint = 0.14 + 0.12 * (0.5 + 0.5 * Math.sin(t * 0.004));
    const kg = ctx.createRadialGradient(kx, ky, 1, kx, ky, c * 0.9);
    kg.addColorStop(0, `rgba(255,210,110,${glint})`);
    kg.addColorStop(1, 'rgba(255,190,80,0)');
    ctx.fillStyle = kg;
    ctx.fillRect(kx - c * 0.9, ky - c * 0.9, c * 1.8, c * 1.8);
  }
  ctx.restore();
}

function drawMazeScene(t) {
  const c = G.cell;
  drawFloorAndWalls(t);

  // Shards and key under the darkness layer (glints drawn later).
  for (const gem of G.gems) {
    if (!gem.taken) drawShard(ctx, px(gem.cell.x + 0.5), py(gem.cell.y + 0.5), c * 0.62, t, gem.phase);
  }
  if (!G.hasKey) drawKey(ctx, px(G.keyCell.x + 0.5), py(G.keyCell.y + 0.5), c * 0.72, t);

  drawMoonGate(ctx, px(G.exitCell.x + 0.5), py(G.exitCell.y + 0.5), c * 0.92, t, G.gateOpen);

  for (const g of G.guards) drawVisionCone(g);

  // Objective compass: a small chevron orbiting the keeper.
  if (G.state === 'playing') {
    const target = G.hasKey ? G.exitCell : G.keyCell;
    const p = G.player;
    const a = Math.atan2(target.y + 0.5 - p.y, target.x + 0.5 - p.x);
    const cxp = px(p.x) + Math.cos(a) * c * 0.78;
    const cyp = py(p.y) + Math.sin(a) * c * 0.78 + Math.sin(t * 0.005) * 2;
    ctx.save();
    ctx.translate(cxp, cyp);
    ctx.rotate(a);
    ctx.fillStyle = G.hasKey ? 'rgba(216,180,255,0.95)' : 'rgba(255,217,138,0.95)';
    ctx.beginPath();
    ctx.moveTo(c * 0.17, 0);
    ctx.lineTo(-c * 0.1, -c * 0.12);
    ctx.lineTo(-c * 0.04, 0);
    ctx.lineTo(-c * 0.1, c * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const p = G.player;
  const blink = p.invuln > 0 && Math.floor(t / 110) % 2 === 0;
  ctx.strokeStyle = 'rgba(255,190,100,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(px(p.x), py(p.y) + c * 0.42, c * 0.36, c * 0.13, 0, 0, Math.PI * 2);
  ctx.stroke();
  if (!blink) drawKeeper(ctx, px(p.x), py(p.y), c * 1.06, p.phase, p.facing, t);
  for (const g of G.guards) {
    drawWraith(ctx, px(g.x), py(g.y), c * 0.98, g.phase, g.facing, g.alert, t);
    if (g.alert > 0.35) {
      text('!', px(g.x), py(g.y) - c * 0.78, { size: c * 0.5, color: '#ff8fa3', align: 'center', font: '800' });
    }
  }

  drawDarkness(t);

  // The exit label rides above the darkness, clamped inside the garden.
  const labelX = Math.max(MAZE_BOX.x + 74, Math.min(MAZE_BOX.x + MAZE_BOX.w - 74, px(G.exitCell.x + 0.5)));
  const labelY = Math.max(MAZE_BOX.y + 16, py(G.exitCell.y) - c * 0.34);
  ctx.font = `800 ${Math.max(11, c * 0.32)}px "Segoe UI", system-ui, sans-serif`;
  const labelW = ctx.measureText('MOON GATE · EXIT').width + 22;
  roundRect(labelX - labelW / 2, labelY - 13, labelW, 26, 13, 'rgba(30,16,58,0.85)', 'rgba(201,167,255,0.7)');
  text('MOON GATE · EXIT', labelX, labelY + 1,
    { size: Math.max(11, c * 0.32), color: '#ecdfff', align: 'center', font: '800' });

  // Particles and floating score text ride above the darkness.
  for (const pt of G.particles) {
    const a = 1 - pt.life / pt.maxLife;
    ctx.globalAlpha = a;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(px(pt.x), py(pt.y), Math.max(1.4, pt.size * c), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const fl of G.floaters) {
    ctx.globalAlpha = Math.max(0, 1 - fl.life / 1.5);
    text(fl.text, px(fl.x), py(fl.y), { size: 17, color: fl.color, align: 'center', font: '800' });
  }
  ctx.globalAlpha = 1;

  // Corner torches on the garden frame.
  const { cols, rows } = G.maze;
  for (const [tx, ty] of [[G.ox - 12, G.oy - 12], [px(cols) + 12, G.oy - 12], [G.ox - 12, py(rows) + 12], [px(cols) + 12, py(rows) + 12]]) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const fl = ctx.createRadialGradient(tx, ty, 1, tx, ty, 30);
    fl.addColorStop(0, `rgba(255,190,100,${0.5 + Math.sin(t * 0.013 + tx) * 0.1})`);
    fl.addColorStop(1, 'rgba(255,140,50,0)');
    ctx.fillStyle = fl;
    ctx.fillRect(tx - 30, ty - 30, 60, 60);
    ctx.restore();
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath();
    ctx.ellipse(tx, ty, 3.4, 5.4 + Math.sin(t * 0.02 + tx) * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMinimap(x, y, w, h, big = false) {
  const { cols, rows } = G.maze;
  const s = Math.min(w / cols, h / rows);
  const ox = x + (w - s * cols) / 2, oy = y + (h - s * rows) / 2;
  roundRect(x - 6, y - 6, w + 12, h + 12, 12, 'rgba(8,18,32,0.85)', 'rgba(126,200,190,0.3)');
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const explored = G.explored[cy * cols + cx];
      ctx.fillStyle = explored ? '#26505e' : 'rgba(30,44,66,0.55)';
      ctx.fillRect(ox + cx * s, oy + cy * s, s - 0.5, s - 0.5);
    }
  }
  // Walls of charted cells.
  ctx.strokeStyle = 'rgba(190,225,220,0.8)';
  ctx.lineWidth = big ? 2 : 1.3;
  ctx.beginPath();
  for (const cell of G.maze.cells) {
    if (!G.explored[cell.y * cols + cell.x]) continue;
    if (cell.n) { ctx.moveTo(ox + cell.x * s, oy + cell.y * s); ctx.lineTo(ox + (cell.x + 1) * s, oy + cell.y * s); }
    if (cell.w) { ctx.moveTo(ox + cell.x * s, oy + cell.y * s); ctx.lineTo(ox + cell.x * s, oy + (cell.y + 1) * s); }
    if (cell.y === rows - 1 && cell.s) { ctx.moveTo(ox + cell.x * s, oy + (cell.y + 1) * s); ctx.lineTo(ox + (cell.x + 1) * s, oy + (cell.y + 1) * s); }
    if (cell.x === cols - 1 && cell.e) { ctx.moveTo(ox + (cell.x + 1) * s, oy + cell.y * s); ctx.lineTo(ox + (cell.x + 1) * s, oy + (cell.y + 1) * s); }
  }
  ctx.stroke();

  const dot = (cx, cy, r, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + cx * s, oy + cy * s, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const gem of G.gems) {
    if (!gem.taken && G.explored[gem.cell.y * cols + gem.cell.x]) {
      dot(gem.cell.x + 0.5, gem.cell.y + 0.5, big ? 4 : 2.6, '#8feaff');
    }
  }
  if (!G.hasKey && G.explored[G.keyCell.y * cols + G.keyCell.x]) {
    dot(G.keyCell.x + 0.5, G.keyCell.y + 0.5, big ? 6 : 4, '#ffd98a');
  }
  // The gate is always marked: it is the way out.
  const gx = ox + (G.exitCell.x + 0.5) * s, gy = oy + (G.exitCell.y + 0.5) * s;
  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#c9a7ff';
  const r = big ? 8 : 5.5;
  ctx.fillRect(-r / 1.4, -r / 1.4, r * 1.4, r * 1.4);
  ctx.restore();
  if (big) text('EXIT', Math.max(x + 26, gx), gy - 18 < y + 12 ? gy + 22 : gy - 18, { size: 13, color: '#e3ccff', align: 'center', font: '800' });

  const p = G.player;
  const pulse = 1 + 0.25 * Math.sin(G.now * 0.006);
  dot(p.x, p.y, (big ? 7 : 5) * pulse, 'rgba(255,190,100,0.35)');
  dot(p.x, p.y, big ? 5 : 3.6, '#ffbe64');
  return { ox, oy, s };
}

function drawButton(b) {
  const hover = G.mouse.x >= b.x && G.mouse.x <= b.x + b.w && G.mouse.y >= b.y && G.mouse.y <= b.y + b.h;
  const grad = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
  if (b.primary) {
    grad.addColorStop(0, hover ? '#ffc978' : '#f2b63c');
    grad.addColorStop(1, hover ? '#f09a2e' : '#d98324');
  } else {
    grad.addColorStop(0, hover ? 'rgba(70,105,135,0.95)' : 'rgba(38,62,88,0.92)');
    grad.addColorStop(1, hover ? 'rgba(48,80,108,0.95)' : 'rgba(26,46,68,0.92)');
  }
  roundRect(b.x, b.y, b.w, b.h, Math.min(14, b.h / 2), grad,
    b.primary ? 'rgba(255,236,190,0.8)' : 'rgba(150,200,215,0.45)');
  text(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, {
    size: b.size || 17, color: b.primary ? '#3a2405' : '#e8f2f8', align: 'center', font: '800',
  });
  G.buttons.push(b);
}

function drawHud(t) {
  roundRect(20, 16, W - 40, 62, 16, 'rgba(10,22,40,0.82)', 'rgba(126,200,190,0.35)');
  text('LANTERN LABYRINTH', 42, 38, { size: 19, color: '#ffe9b0', font: '800', family: 'Georgia, "Times New Roman", serif' });
  text(`Level ${G.level} · ${levelConfig(G.level).name}`, 42, 60, { size: 14, color: '#9fc6cf', font: '600' });

  const stat = (x, label, value, color = '#f4f7ff') => {
    text(label, x, 34, { size: 11, color: '#8fb4c4', font: '700' });
    text(value, x, 58, { size: 22, color, font: '800' });
  };
  stat(470, 'TIME', fmtTime(G.run.time));
  stat(600, 'STEPS', String(G.run.steps));
  const gemsHere = G.gems.filter((g) => g.taken).length;
  stat(720, 'SHARDS', `${gemsHere} / ${G.gems.length}`, '#aef3ff');
  stat(850, 'SCORE', String(G.run.score), '#ffe9b0');

  // Key state + hearts.
  if (G.hasKey) drawKey(ctx, 992, 47, 30, t);
  else {
    ctx.save();
    ctx.globalAlpha = 0.28;
    drawKey(ctx, 992, 47, 30, t);
    ctx.restore();
  }
  text(G.hasKey ? 'KEY HELD' : 'NO KEY', 1018, 47, { size: 12, color: G.hasKey ? '#ffe9b0' : '#7d93a8', font: '800' });
  const maxHearts = DIFFICULTIES[G.difficulty].hearts;
  for (let i = 0; i < maxHearts; i++) {
    drawHeart(ctx, 1116 + i * 30, 47, 24, i < G.hearts);
  }
}

function drawPanel(t) {
  roundRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 18, 'rgba(10,22,40,0.82)', 'rgba(126,200,190,0.35)');
  const x = PANEL.x + 20;
  text('EXPLORED MAP', x, PANEL.y + 28, { size: 14, color: '#ffe9b0', font: '800' });
  const pct = Math.round((G.exploredCount / (G.maze.cols * G.maze.rows)) * 100);
  text(`${pct}% charted`, PANEL.x + PANEL.w - 20, PANEL.y + 28, { size: 13, color: '#9fc6cf', align: 'right', font: '700' });
  drawMinimap(x, PANEL.y + 48, PANEL.w - 40, 252);
  text('The map fills in as you explore. Click for the big map.',
    PANEL.x + PANEL.w / 2, PANEL.y + 322, { size: 12.5, color: '#8fb4c4', align: 'center', font: '600' });

  // Objective checklist.
  let y = PANEL.y + 356;
  text('OBJECTIVE', x, y, { size: 14, color: '#ffe9b0', font: '800' });
  y += 30;
  const gemsHere = G.gems.filter((g) => g.taken).length;
  const rows = [
    [G.hasKey, G.hasKey ? 'Golden key in hand' : 'Find the golden key'],
    [gemsHere === G.gems.length, `Gather starlight shards  ${gemsHere}/${G.gems.length}`],
    [G.gateOpen > 0.75, G.gateOpen > 0.75 ? 'Moon Gate open — go!' : 'Escape through the Moon Gate'],
  ];
  for (const [done, label] of rows) {
    ctx.strokeStyle = done ? '#7fe0a8' : 'rgba(160,185,205,0.7)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(x + 9, y, 8, 0, Math.PI * 2);
    ctx.stroke();
    if (done) {
      ctx.strokeStyle = '#7fe0a8';
      ctx.beginPath();
      ctx.moveTo(x + 4.5, y);
      ctx.lineTo(x + 8, y + 4);
      ctx.lineTo(x + 14, y - 4.5);
      ctx.stroke();
    }
    text(label, x + 28, y, { size: 15, color: done ? '#b9e8cc' : '#e8ecf6', font: '600' });
    y += 30;
  }

  // Dash stamina.
  y += 8;
  text('DASH  (hold Shift)', x, y, { size: 12, color: '#8fb4c4', font: '700' });
  roundRect(x, y + 12, PANEL.w - 40, 12, 6, 'rgba(40,64,88,0.9)');
  if (G.player.stamina > 0.01) {
    const grad = ctx.createLinearGradient(x, 0, x + PANEL.w - 40, 0);
    grad.addColorStop(0, '#f2b63c');
    grad.addColorStop(1, '#ffd98a');
    roundRect(x, y + 12, (PANEL.w - 40) * G.player.stamina, 12, 6, grad);
  }

  y += 56;
  text('WASD / arrows — walk · click path to walk there', x, y, { size: 12.5, color: '#a9c4d4', font: '600' });
  text('Tab — map · P — pause · M — sound · R — restart', x, y + 22, { size: 12.5, color: '#a9c4d4', font: '600' });

  const by = PANEL.y + PANEL.h - 58;
  const bw = (PANEL.w - 40 - 24) / 4;
  const labels = [
    [G.state === 'paused' ? 'Resume' : 'Pause', 'pause'],
    ['Map', 'map'],
    [sound.muted ? 'Unmute' : 'Mute', 'mute'],
    ['Restart', 'restart'],
  ];
  labels.forEach(([label, action], i) => {
    drawButton({ x: x + i * (bw + 8), y: by, w: bw, h: 40, label, action, size: 14 });
  });
}

function drawMessage() {
  if (!G.message || G.now > G.messageUntil) return;
  const alpha = Math.min(1, (G.messageUntil - G.now) / 500);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '700 17px "Segoe UI", system-ui, sans-serif';
  const w = ctx.measureText(G.message).width + 44;
  const x = MAZE_BOX.x + (MAZE_BOX.w - w) / 2;
  roundRect(x, MAZE_BOX.y + MAZE_BOX.h - 52, w, 40, 20, 'rgba(8,18,34,0.88)', 'rgba(255,217,138,0.5)');
  text(G.message, MAZE_BOX.x + MAZE_BOX.w / 2, MAZE_BOX.y + MAZE_BOX.h - 31,
    { size: 17, color: '#ffe9b0', align: 'center', font: '700' });
  ctx.restore();
}

// ---------------------------------------------------------------- overlays

function overlayCard(w, h) {
  ctx.fillStyle = 'rgba(4,9,20,0.62)';
  ctx.fillRect(0, 0, W, H);
  const x = (W - w) / 2, y = (H - h) / 2;
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, 'rgba(16,34,58,0.97)');
  grad.addColorStop(1, 'rgba(9,20,38,0.97)');
  roundRect(x, y, w, h, 24, grad, 'rgba(255,217,138,0.45)');
  return { x, y, w, h };
}

function statRows(cx, y, rows, width = 380) {
  for (const [label, value] of rows) {
    text(label, cx - width / 2, y, { size: 16, color: '#9fc6cf', font: '600' });
    text(value, cx + width / 2, y, { size: 17, color: '#f4f7ff', align: 'right', font: '800' });
    y += 32;
  }
  return y;
}

function drawTitle(t) {
  ctx.fillStyle = 'rgba(4,9,20,0.45)';
  ctx.fillRect(0, 0, W, H);
  const card = overlayCard(880, 620);
  const cx = W / 2;

  drawMoonGate(ctx, card.x + 118, card.y + 150, 92, t, 1, false);
  drawKeeper(ctx, card.x + card.w - 118, card.y + 158, 118, t * 0.006, -1, t);
  drawShard(ctx, card.x + 96, card.y + 300, 44, t, 1.2);
  drawKey(ctx, card.x + card.w - 96, card.y + 300, 52, t);
  drawWraith(ctx, card.x + 110, card.y + 470, 84, 1, 1, 0.25, t);
  drawHeart(ctx, card.x + card.w - 110, card.y + 462, 40, true);

  text('LANTERN', cx, card.y + 96, { size: 64, color: '#ffe9b0', align: 'center', font: '800', family: 'Georgia, "Times New Roman", serif' });
  text('LABYRINTH', cx, card.y + 158, { size: 64, color: '#aef3ff', align: 'center', font: '800', family: 'Georgia, "Times New Roman", serif' });
  text('Five moonlit gardens. One golden key each. Mind the wraiths.',
    cx, card.y + 202, { size: 17, color: '#c4d8e4', align: 'center', font: '600' });

  const how = [
    'Walk with WASD / arrows, or click a path — Shift to dash',
    'Your lantern charts the map as you explore (Tab for the big map)',
    'Find the golden key, gather starlight shards, escape via the Moon Gate',
    'Wraiths patrol the dark: a touch costs a heart and sends you back',
    'Every run is timed and every step counted — chase the S rating',
  ];
  how.forEach((line, i) => {
    text(line, cx, card.y + 246 + i * 30, { size: 16.5, color: '#e8ecf6', align: 'center', font: '600' });
  });

  // Difficulty pills.
  const diffs = Object.entries(DIFFICULTIES);
  diffs.forEach(([key, d], i) => {
    const bw = 168;
    const bx = cx - (bw * 3 + 24) / 2 + i * (bw + 12);
    const selected = G.difficulty === key;
    drawButton({
      x: bx, y: card.y + 414, w: bw, h: 44,
      label: `${selected ? '✦ ' : ''}${d.label} · ${d.hearts}♥`,
      action: `difficulty:${key}`, primary: selected, size: 16,
    });
  });

  drawButton({ x: cx - 190, y: card.y + 482, w: 380, h: 60, label: 'Begin the Night Walk  →', action: 'start', primary: true, size: 21 });
  text('Enter to start · M for sound · a new maze grows every run',
    cx, card.y + 574, { size: 13.5, color: '#8fb4c4', align: 'center', font: '600' });
}

function drawPause() {
  const card = overlayCard(520, 430);
  const cx = W / 2;
  text('Paused', cx, card.y + 64, { size: 42, color: '#ffe9b0', align: 'center', font: '800', family: 'Georgia, serif' });
  text(`Level ${G.level} · ${levelConfig(G.level).name} · ${fmtTime(G.run.time)} · ${G.run.steps} steps`,
    cx, card.y + 108, { size: 15, color: '#9fc6cf', align: 'center', font: '600' });
  const btns = [
    ['Resume  (P)', 'resume', true],
    ['Restart level  (R)', 'restart', false],
    [sound.muted ? 'Unmute  (M)' : 'Mute  (M)', 'mute', false],
    ['Back to title', 'title', false],
  ];
  btns.forEach(([label, action, primary], i) => {
    drawButton({ x: cx - 170, y: card.y + 146 + i * 66, w: 340, h: 52, label, action, primary, size: 18 });
  });
}

function drawMapOverlay() {
  const card = overlayCard(860, 640);
  const cx = W / 2;
  text('THE GARDEN MAP', cx, card.y + 44, { size: 30, color: '#ffe9b0', align: 'center', font: '800', family: 'Georgia, serif' });
  const pct = Math.round((G.exploredCount / (G.maze.cols * G.maze.rows)) * 100);
  text(`Level ${G.level} · ${levelConfig(G.level).name} — ${pct}% charted, the rest is still dark`,
    cx, card.y + 78, { size: 15, color: '#9fc6cf', align: 'center', font: '600' });
  drawMinimap(card.x + 70, card.y + 104, card.w - 140, 400, true);

  const ly = card.y + 548;
  const legend = [
    ['#ffbe64', 'You'], ['#c9a7ff', 'Moon Gate (exit)'],
    ['#ffd98a', G.hasKey ? 'Key held' : 'Golden key'], ['#8feaff', 'Starlight shard'],
  ];
  legend.forEach(([color, label], i) => {
    const lx = card.x + 92 + i * 196;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(lx, ly, 7, 0, Math.PI * 2);
    ctx.fill();
    text(label, lx + 16, ly, { size: 14.5, color: '#e8ecf6', font: '600' });
  });
  drawButton({ x: cx - 130, y: card.y + 578, w: 260, h: 44, label: 'Back to the maze  (Tab)', action: 'close-map', primary: true, size: 16 });
}

function drawClear(t) {
  const card = overlayCard(600, 500);
  const cx = W / 2;
  drawMoonGate(ctx, cx, card.y + 104, 72, t, 1, false);
  text(`Level ${G.level} Clear!`, cx, card.y + 196, { size: 40, color: '#ffe9b0', align: 'center', font: '800', family: 'Georgia, serif' });
  const gemsHere = G.gems.filter((g) => g.taken).length;
  const y = statRows(cx, card.y + 248, [
    ['Time this level', fmtTime(G.run.time - G.levelStart.time)],
    ['Steps this level', String(G.run.steps - G.levelStart.steps)],
    ['Starlight shards', `${gemsHere} / ${G.gems.length}${gemsHere === G.gems.length ? '  ✦ all of them!' : ''}`],
    ['Score', String(G.run.score)],
    ['Hearts left', '♥'.repeat(G.hearts)],
  ]);
  drawButton({ x: cx - 190, y: y + 14, w: 380, h: 56, label: `Enter Level ${G.level + 1}  →`, action: 'next', primary: true, size: 19 });
}

function drawOver(t) {
  const card = overlayCard(600, 520);
  const cx = W / 2;
  drawWraith(ctx, cx, card.y + 110, 104, 2, 1, 1, t);
  text('The Wraiths Got You', cx, card.y + 208, { size: 38, color: '#ffb3c2', align: 'center', font: '800', family: 'Georgia, serif' });
  const y = statRows(cx, card.y + 258, [
    ['Reached', `Level ${G.level} · ${levelConfig(G.level).name}`],
    ['Time survived', fmtTime(G.run.time)],
    ['Steps walked', String(G.run.steps)],
    ['Starlight shards', `${G.run.gems} / ${G.run.gemsTotal}`],
    ['Score', String(G.run.score)],
  ]);
  drawButton({ x: cx - 290, y: y + 16, w: 276, h: 54, label: 'Try the night again', action: 'start', primary: true, size: 17 });
  drawButton({ x: cx + 14, y: y + 16, w: 276, h: 54, label: 'Back to title', action: 'title', size: 17 });
}

function drawVictory(t) {
  const card = overlayCard(680, 580);
  const cx = W / 2;
  drawMoonGate(ctx, card.x + 104, card.y + 118, 76, t, 1, false);
  drawKeeper(ctx, card.x + card.w - 104, card.y + 126, 96, t * 0.006, -1, t);
  text('You Escaped!', cx, card.y + 84, { size: 46, color: '#ffe9b0', align: 'center', font: '800', family: 'Georgia, serif' });
  text('All five gardens charted — you walk free.',
    cx, card.y + 126, { size: 16, color: '#c4d8e4', align: 'center', font: '600' });

  // Rating medallion.
  const my = card.y + 216;
  const grad = ctx.createRadialGradient(cx - 14, my - 16, 6, cx, my, 58);
  grad.addColorStop(0, '#fff3cf');
  grad.addColorStop(0.6, '#f2b63c');
  grad.addColorStop(1, '#b97e1e');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, my, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,240,200,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, my, 46, 0, Math.PI * 2);
  ctx.stroke();
  text(G.rating, cx, my + 3, { size: 56, color: '#4a3208', align: 'center', font: '800', family: 'Georgia, serif' });
  text('RUN RATING', cx, my + 76, { size: 12, color: '#8fb4c4', align: 'center', font: '800' });

  const y = statRows(cx, card.y + 330, [
    ['Total time', fmtTime(G.run.time)],
    ['Total steps', String(G.run.steps)],
    ['Starlight shards', `${G.run.gems} / ${G.run.gemsTotal}`],
    ['Hearts remaining', '♥'.repeat(Math.max(0, G.hearts)) || '—'],
    ['Final score', String(G.run.score)],
  ], 420);
  drawButton({ x: cx - 300, y: y + 12, w: 288, h: 54, label: 'Walk a new labyrinth', action: 'start', primary: true, size: 17 });
  drawButton({ x: cx + 12, y: y + 12, w: 288, h: 54, label: 'Keep wandering (endless)', action: 'endless', size: 17 });
}

function render(t) {
  G.buttons = [];
  ctx.save();
  if (G.shake > 0) {
    ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
  }
  drawBackground(t);
  drawMazeScene(t);
  drawHud(t);
  drawPanel(t);
  if (G.state === 'playing') drawMessage();
  if (G.flash > 0) {
    ctx.fillStyle = `rgba(230,59,92,${G.flash * 0.28})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (G.state === 'title') drawTitle(t);
  else if (G.state === 'paused') drawPause();
  else if (G.state === 'map') drawMapOverlay();
  else if (G.state === 'clear') drawClear(t);
  else if (G.state === 'over') drawOver(t);
  else if (G.state === 'victory') drawVictory(t);
  ctx.restore();
}

// ---------------------------------------------------------------- actions

function doAction(action) {
  sound.unlock();
  if (action.startsWith('difficulty:')) {
    G.difficulty = action.split(':')[1];
    G.hearts = DIFFICULTIES[G.difficulty].hearts;
    sound.click();
    return;
  }
  switch (action) {
    case 'start':
      G.seed = (Math.random() * 1e9) | 0;
      sound.click();
      startRun();
      break;
    case 'next': sound.click(); nextLevel(); break;
    case 'endless': sound.click(); nextLevel(); break;
    case 'pause':
      if (G.state === 'playing') { G.state = 'paused'; sound.click(); }
      else if (G.state === 'paused') { G.state = 'playing'; sound.click(); }
      break;
    case 'resume': G.state = 'playing'; sound.click(); break;
    case 'map':
      if (G.state === 'playing') { G.state = 'map'; sound.click(); }
      break;
    case 'close-map': G.state = 'playing'; sound.click(); break;
    case 'mute':
      sound.setMuted(!sound.muted);
      showMessage(sound.muted ? 'Sound off' : 'Sound on', 1400);
      break;
    case 'restart':
      if (['playing', 'paused', 'map'].includes(G.state)) {
        G.run.time = G.levelStart.time;
        G.run.steps = G.levelStart.steps;
        G.run.gems = G.levelStart.gems;
        G.run.score = G.levelStart.score;
        G.hearts = DIFFICULTIES[G.difficulty].hearts;
        setupLevel(G.level, (G.seed + G.level * 7919 + ((Math.random() * 999) | 0)) | 0);
        G.state = 'playing';
        sound.click();
        showMessage('The garden regrows around you…');
      }
      break;
    case 'title':
      G.state = 'title';
      setupLevel(1, G.seed);
      G.hearts = DIFFICULTIES[G.difficulty].hearts;
      sound.click();
      break;
  }
}

// ---------------------------------------------------------------- input

const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ShiftLeft: 'dash', ShiftRight: 'dash',
};

window.addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
  sound.unlock();
  const mapped = KEYMAP[e.code];
  if (mapped) { G.keys.add(mapped); return; }
  if (e.repeat) return;
  if (e.code === 'KeyM') doAction('mute');
  else if (e.code === 'KeyP' || e.code === 'Escape') {
    if (G.state === 'map') doAction('close-map');
    else doAction('pause');
  } else if (e.code === 'Tab' || e.code === 'KeyQ') {
    if (G.state === 'playing') doAction('map');
    else if (G.state === 'map') doAction('close-map');
  } else if (e.code === 'KeyR') doAction('restart');
  else if (e.code === 'Enter' || e.code === 'Space') {
    if (G.state === 'title' || G.state === 'over' || G.state === 'victory') doAction('start');
    else if (G.state === 'clear') doAction('next');
    else if (G.state === 'paused') doAction('resume');
  } else if (G.state === 'title' && ['Digit1', 'Digit2', 'Digit3'].includes(e.code)) {
    doAction(`difficulty:${['cozy', 'normal', 'perilous'][Number(e.code.slice(-1)) - 1]}`);
  }
});
window.addEventListener('keyup', (e) => {
  const mapped = KEYMAP[e.code];
  if (mapped) G.keys.delete(mapped);
});
window.addEventListener('blur', () => G.keys.clear());

function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * W,
    y: ((e.clientY - rect.top) / rect.height) * H,
  };
}

canvas.addEventListener('mousemove', (e) => { G.mouse = canvasPos(e); });
canvas.addEventListener('click', (e) => {
  sound.unlock();
  const { x, y } = canvasPos(e);
  for (const b of G.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      doAction(b.action);
      return;
    }
  }
  if (G.state !== 'playing') return;
  // Click the minimap to open the big map.
  if (x >= PANEL.x + 14 && x <= PANEL.x + PANEL.w - 14 && y >= PANEL.y + 42 && y <= PANEL.y + 312) {
    doAction('map');
    return;
  }
  // Click a maze cell to walk there along the shortest charted path.
  const cx = Math.floor((x - G.ox) / G.cell);
  const cy = Math.floor((y - G.oy) / G.cell);
  const target = G.maze.at(cx, cy);
  if (!target) return;
  const from = G.maze.at(Math.floor(G.player.x), Math.floor(G.player.y));
  const path = from ? findPath(G.maze, from, target) : null;
  if (path && path.length > 1) {
    G.player.path = path.slice(1);
    G.player.pathI = 0;
    burst(cx + 0.5, cy + 0.5, '#ffd98a', 8, 1.1);
  }
});

// ---------------------------------------------------------------- screenshots

// Deterministic staged states for ?shot=… so screenshots show the real game
// mid-run: a visible maze, a marked exit, a half-filled map, a timed and
// counted run. The world is frozen; only the render clock is fixed.
function applyShot(mode, seed) {
  G.frozen = true;
  G.seed = seed;
  G.difficulty = 'normal';
  G.hearts = 3;

  const exploreAlong = (path, upto, radius) => {
    for (let i = 0; i <= Math.min(upto, path.length - 1); i++) {
      markExplored(path[i].x + 0.5, path[i].y + 0.5, radius);
    }
  };

  if (mode === 'start') {
    setupLevel(1, seed);
    for (let i = 0; i < G.explored.length; i++) G.explored[i] = 1;
    G.exploredCount = G.explored.length;
    const path = findPath(G.maze, G.startCell, G.exitCell);
    const mid = path[Math.floor(path.length * 0.42)];
    G.player.x = mid.x + 0.5; G.player.y = mid.y + 0.5;
    G.run = { time: 0, steps: 0, gems: 0, gemsTotal: G.gems.length, score: 0 };
    G.state = 'title';
  } else if (mode === 'play') {
    setupLevel(2, seed);
    const toKey = findPath(G.maze, G.startCell, G.keyCell);
    const toGate = findPath(G.maze, G.keyCell, G.exitCell);
    const route = [...toKey, ...toGate.slice(1)];
    const at = Math.floor(route.length * 0.6);
    const here = route[at];
    G.player.x = here.x + 0.5; G.player.y = here.y + 0.5;
    G.player.cellX = here.x; G.player.cellY = here.y;
    G.player.phase = 2.4; G.player.facing = 1; G.player.stamina = 0.72;
    exploreAlong(route, at, 3.0);
    G.hasKey = true;
    let taken = 0;
    for (const gem of G.gems) {
      if (taken < 5 && G.explored[gem.cell.y * G.maze.cols + gem.cell.x]) { gem.taken = true; taken++; }
    }
    G.run = { time: 83.4, steps: 147, gems: taken, gemsTotal: G.gems.length, score: 1250 };
    // A wraith closing in, visible in the lantern light.
    const near = route[Math.max(0, at - 4)];
    if (G.guards[0]) {
      G.guards[0].x = near.x + 0.5; G.guards[0].y = near.y + 0.5;
      G.guards[0].alert = 0.85; G.guards[0].state = 'chase';
      G.guards[0].facing = near.x >= here.x ? -1 : 1;
    }
    burst(G.player.x + 0.4, G.player.y - 0.4, '#8feaff', 14, 1.4);
    floater(G.player.x + 0.55, G.player.y - 0.85, '+100', '#aef3ff');
    showMessage('You have the golden key — reach the Moon Gate ✦', 999999);
    G.state = 'playing';
  } else if (mode === 'map') {
    setupLevel(3, seed);
    const toKey = findPath(G.maze, G.startCell, G.keyCell);
    const toGate = findPath(G.maze, G.keyCell, G.exitCell);
    const route = [...toKey, ...toGate.slice(1)];
    const at = Math.floor(route.length * 0.82);
    const here = route[at];
    G.player.x = here.x + 0.5; G.player.y = here.y + 0.5;
    exploreAlong(route, at, 3.1);
    // Chart a few side branches too, like a real explorer would.
    const rng = mulberry32(seed * 31 + 5);
    for (let i = 0; i < 26; i++) {
      const c = route[Math.floor(rng() * at)];
      if (c) markExplored(c.x + 0.5 + (rng() - 0.5) * 5, c.y + 0.5 + (rng() - 0.5) * 5, 2.4);
    }
    G.hasKey = true;
    let taken = 0;
    for (const gem of G.gems) {
      if (taken < 7 && G.explored[gem.cell.y * G.maze.cols + gem.cell.x]) { gem.taken = true; taken++; }
    }
    G.run = { time: 214.7, steps: 386, gems: taken, gemsTotal: G.gems.length, score: 2950 };
    G.state = 'map';
  } else if (mode === 'end') {
    setupLevel(5, seed);
    for (let i = 0; i < G.explored.length; i++) G.explored[i] = 1;
    G.exploredCount = G.explored.length;
    G.hasKey = true;
    G.gateOpen = 1;
    for (const gem of G.gems) gem.taken = true;
    G.player.x = G.exitCell.x + 0.5; G.player.y = G.exitCell.y + 0.5;
    G.run = { time: 612.3, steps: 894, gems: 38, gemsTotal: 40, score: 8450 };
    G.rating = 'S';
    const rng = mulberry32(seed * 17 + 3);
    const colors = ['#ffd98a', '#8feaff', '#ffb3c2', '#b9e8cc', '#d8b4ff'];
    for (let i = 0; i < 90; i++) {
      G.particles.push({
        x: rng() * G.maze.cols, y: rng() * G.maze.rows,
        vx: (rng() - 0.5) * 0.4, vy: -0.2 - rng() * 0.4,
        life: rng() * 0.5, maxLife: 2.4,
        size: 0.04 + rng() * 0.05, color: colors[i % colors.length],
      });
    }
    G.state = 'victory';
  }
  G.messageUntil = mode === 'play' ? Number.POSITIVE_INFINITY : 0;
  if (mode !== 'play') G.message = '';
}

// ---------------------------------------------------------------- boot

function fitCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

if (shotMode) {
  applyShot(shotMode, shotSeed);
  G.now = 14000;
} else {
  setupLevel(1, G.seed);
  G.state = 'title';
}
window.__lanternLabyrinth = G;

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!G.frozen) update(dt);
  render(G.frozen ? 14000 : now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
