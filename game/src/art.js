// Lantern Labyrinth — hand-drawn vector art: the lantern keeper, the
// shadow wraiths that patrol the garden, starlight shards, the golden
// key and the Moon Gate. Everything is canvas paths and gradients;
// there are no image assets.

function ellipse(ctx, x, y, rx, ry, fill) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

// The player: a small hooded keeper in a teal cloak, carrying a swinging
// amber lantern. `phase` advances while walking; `facing` is -1 or 1.
export function drawKeeper(ctx, x, y, s, phase, facing, t) {
  const bob = Math.abs(Math.sin(phase)) * s * 0.05;
  const sway = Math.sin(phase * 0.5 + t * 0.002) * 0.16;
  ctx.save();
  ctx.translate(x, y - bob);
  ctx.scale(facing, 1);

  // Ground shadow
  ellipse(ctx, 0, s * 0.46 + bob, s * 0.34, s * 0.11, 'rgba(2,6,12,0.45)');

  // Cloak: a tapered bell with a lighter rim on the lantern side.
  const cloak = ctx.createLinearGradient(-s * 0.4, -s * 0.5, s * 0.45, s * 0.5);
  cloak.addColorStop(0, '#2f969a');
  cloak.addColorStop(0.55, '#1d6a70');
  cloak.addColorStop(1, '#12454e');
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.52);
  ctx.bezierCurveTo(s * 0.34, -s * 0.44, s * 0.4, s * 0.08, s * 0.44, s * 0.46);
  ctx.quadraticCurveTo(s * 0.2, s * 0.38, 0, s * 0.46);
  ctx.quadraticCurveTo(-s * 0.2, s * 0.38, -s * 0.44, s * 0.46);
  ctx.bezierCurveTo(-s * 0.4, s * 0.08, -s * 0.34, -s * 0.44, 0, -s * 0.52);
  ctx.fillStyle = cloak;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,130,0.45)';
  ctx.lineWidth = Math.max(1.2, s * 0.035);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,196,110,0.35)';
  ctx.lineWidth = Math.max(1, s * 0.035);
  ctx.beginPath();
  ctx.moveTo(s * 0.3, -s * 0.3);
  ctx.bezierCurveTo(s * 0.4, s * 0.05, s * 0.43, s * 0.3, s * 0.44, s * 0.45);
  ctx.stroke();

  // Scarf
  ctx.beginPath();
  ctx.moveTo(-s * 0.2, -s * 0.28);
  ctx.quadraticCurveTo(0, -s * 0.18, s * 0.22, -s * 0.28);
  ctx.quadraticCurveTo(0, -s * 0.36, -s * 0.2, -s * 0.28);
  ctx.fillStyle = '#e8a34c';
  ctx.fill();

  // Hood and face in shadow, lit warm from below by the lantern.
  const hood = ctx.createRadialGradient(s * 0.08, -s * 0.3, s * 0.05, 0, -s * 0.38, s * 0.34);
  hood.addColorStop(0, '#2a7a7c');
  hood.addColorStop(1, '#0e3a42');
  ellipse(ctx, 0, -s * 0.38, s * 0.27, s * 0.3, hood);
  ellipse(ctx, s * 0.05, -s * 0.34, s * 0.17, s * 0.2, '#20140d');
  ellipse(ctx, s * 0.1, -s * 0.36, s * 0.032, s * 0.045, '#ffd98a');
  ellipse(ctx, -s * 0.02, -s * 0.36, s * 0.032, s * 0.045, '#ffd98a');
  // Hood point
  ctx.beginPath();
  ctx.moveTo(-s * 0.1, -s * 0.62);
  ctx.quadraticCurveTo(s * 0.16, -s * 0.78, s * 0.3, -s * 0.58);
  ctx.quadraticCurveTo(s * 0.05, -s * 0.6, -s * 0.1, -s * 0.62);
  ctx.fillStyle = '#17565c';
  ctx.fill();

  // Arm reaching out with the lantern, swinging as she walks.
  const handX = s * 0.42, handY = -s * 0.05 + Math.sin(phase) * s * 0.03;
  ctx.strokeStyle = '#14474e';
  ctx.lineWidth = s * 0.13;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(s * 0.16, -s * 0.14);
  ctx.quadraticCurveTo(s * 0.34, -s * 0.1, handX, handY);
  ctx.stroke();

  ctx.save();
  ctx.translate(handX, handY);
  ctx.rotate(sway);
  ctx.strokeStyle = '#3a2c1c';
  ctx.lineWidth = Math.max(1, s * 0.04);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, s * 0.12);
  ctx.stroke();
  const lampGlow = ctx.createRadialGradient(0, s * 0.3, 1, 0, s * 0.3, s * 0.42);
  lampGlow.addColorStop(0, 'rgba(255,214,130,0.85)');
  lampGlow.addColorStop(0.4, 'rgba(255,170,70,0.28)');
  lampGlow.addColorStop(1, 'rgba(255,150,50,0)');
  ellipse(ctx, 0, s * 0.3, s * 0.42, s * 0.42, lampGlow);
  // Lantern cage
  ctx.fillStyle = '#2c2118';
  ctx.fillRect(-s * 0.11, s * 0.12, s * 0.22, s * 0.05);
  ctx.fillRect(-s * 0.11, s * 0.44, s * 0.22, s * 0.05);
  const glass = ctx.createLinearGradient(0, s * 0.16, 0, s * 0.46);
  glass.addColorStop(0, '#ffe9b0');
  glass.addColorStop(1, '#ff9d3c');
  ctx.fillStyle = glass;
  ctx.fillRect(-s * 0.085, s * 0.17, s * 0.17, s * 0.27);
  ctx.strokeStyle = 'rgba(44,33,24,0.8)';
  ctx.lineWidth = Math.max(1, s * 0.03);
  ctx.beginPath();
  ctx.moveTo(0, s * 0.17); ctx.lineTo(0, s * 0.44);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

// A shadow wraith: tattered violet cloak, pale mask, burning eyes.
// `alert` 0..1 reddens the eyes and raises the claws.
export function drawWraith(ctx, x, y, s, phase, facing, alert, t) {
  const hover = Math.sin(t * 0.003 + phase) * s * 0.05;
  ctx.save();
  ctx.translate(x, y + hover);
  ctx.scale(facing, 1);
  ellipse(ctx, 0, s * 0.5 - hover, s * 0.36, s * 0.1, 'rgba(2,4,10,0.5)');

  const body = ctx.createLinearGradient(0, -s * 0.62, 0, s * 0.52);
  body.addColorStop(0, alert > 0.5 ? '#4a2358' : '#37204e');
  body.addColorStop(0.6, '#241238');
  body.addColorStop(1, 'rgba(18,8,32,0.25)');
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.62);
  ctx.bezierCurveTo(s * 0.4, -s * 0.5, s * 0.44, s * 0.1, s * 0.4, s * 0.4);
  // Tattered hem
  const teeth = 6;
  for (let i = 0; i <= teeth; i++) {
    const hx = s * 0.4 - (i / teeth) * s * 0.8;
    const hy = s * (0.34 + 0.14 * Math.abs(Math.sin(phase + i * 1.7)));
    ctx.lineTo(hx, hy);
  }
  ctx.bezierCurveTo(-s * 0.44, s * 0.1, -s * 0.4, -s * 0.5, 0, -s * 0.62);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = 'rgba(178,132,255,0.4)';
  ctx.lineWidth = Math.max(1, s * 0.03);
  ctx.beginPath();
  ctx.moveTo(s * 0.32, -s * 0.42);
  ctx.bezierCurveTo(s * 0.44, -s * 0.05, s * 0.42, s * 0.2, s * 0.4, s * 0.38);
  ctx.stroke();

  // Pale mask
  const mask = ctx.createRadialGradient(s * 0.06, -s * 0.42, s * 0.04, 0, -s * 0.38, s * 0.3);
  mask.addColorStop(0, '#e9e4f5');
  mask.addColorStop(1, '#9a8fc0');
  ellipse(ctx, s * 0.04, -s * 0.38, s * 0.19, s * 0.25, mask);
  const eye = alert > 0.5 ? '#ff4d4d' : '#c9a7ff';
  ellipse(ctx, s * 0.12, -s * 0.42, s * 0.035, s * 0.055, eye);
  ellipse(ctx, -s * 0.05, -s * 0.42, s * 0.035, s * 0.055, eye);
  ctx.strokeStyle = 'rgba(40,26,64,0.85)';
  ctx.lineWidth = Math.max(1, s * 0.03);
  ctx.beginPath();
  ctx.moveTo(s * 0.1, -s * 0.24);
  ctx.quadraticCurveTo(s * 0.03, -s * (0.2 + alert * 0.06), -s * 0.04, -s * 0.24);
  ctx.stroke();

  // Claws
  ctx.strokeStyle = '#cbbce8';
  ctx.lineWidth = Math.max(1, s * 0.045);
  ctx.lineCap = 'round';
  const raise = alert * s * 0.16;
  for (const side of [1, -1]) {
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(side * s * 0.38, s * 0.08 - raise);
      ctx.quadraticCurveTo(
        side * s * 0.52, s * (0.16 - raise / s) + i * s * 0.07,
        side * s * 0.5, s * 0.3 - raise + i * s * 0.09);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// A starlight shard: faceted cyan crystal with a sparkle.
export function drawShard(ctx, x, y, s, t, seedPhase) {
  const bob = Math.sin(t * 0.004 + seedPhase) * s * 0.08;
  ctx.save();
  ctx.translate(x, y + bob);
  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, s * 0.85);
  glow.addColorStop(0, 'rgba(120,230,255,0.5)');
  glow.addColorStop(1, 'rgba(120,230,255,0)');
  ellipse(ctx, 0, 0, s * 0.85, s * 0.85, glow);
  const facets = [
    ['#bffbff', [[0, -0.52], [0.3, -0.08], [0, 0.1]]],
    ['#5fd8f2', [[0, -0.52], [0, 0.1], [-0.3, -0.08]]],
    ['#2ea8cf', [[-0.3, -0.08], [0, 0.1], [0, 0.55]]],
    ['#8feaff', [[0.3, -0.08], [0, 0.55], [0, 0.1]]],
  ];
  for (const [fill, pts] of facets) {
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px * s, py * s) : ctx.moveTo(px * s, py * s)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(220,255,255,0.8)';
  ctx.lineWidth = Math.max(1, s * 0.03);
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.52); ctx.lineTo(s * 0.3, -s * 0.08); ctx.lineTo(0, s * 0.55);
  ctx.lineTo(-s * 0.3, -s * 0.08); ctx.closePath();
  ctx.stroke();
  // Sparkle cross
  const tw = 0.5 + 0.5 * Math.sin(t * 0.006 + seedPhase * 2);
  ctx.strokeStyle = `rgba(255,255,255,${0.35 + tw * 0.55})`;
  ctx.lineWidth = Math.max(1, s * 0.035);
  const r = s * (0.14 + tw * 0.12);
  ctx.beginPath();
  ctx.moveTo(s * 0.34 - r, -s * 0.42); ctx.lineTo(s * 0.34 + r, -s * 0.42);
  ctx.moveTo(s * 0.34, -s * 0.42 - r); ctx.lineTo(s * 0.34, -s * 0.42 + r);
  ctx.stroke();
  ctx.restore();
}

// The golden key to the Moon Gate.
export function drawKey(ctx, x, y, s, t) {
  const bob = Math.sin(t * 0.0035) * s * 0.07;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.rotate(-0.5 + Math.sin(t * 0.002) * 0.08);
  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, s * 0.95);
  glow.addColorStop(0, 'rgba(255,205,90,0.55)');
  glow.addColorStop(1, 'rgba(255,205,90,0)');
  ellipse(ctx, 0, 0, s * 0.95, s * 0.95, glow);
  ctx.strokeStyle = '#f2b63c';
  ctx.lineWidth = s * 0.13;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(-s * 0.3, 0, s * 0.24, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-s * 0.08, 0);
  ctx.lineTo(s * 0.52, 0);
  ctx.stroke();
  ctx.lineWidth = s * 0.11;
  ctx.beginPath();
  ctx.moveTo(s * 0.36, 0); ctx.lineTo(s * 0.36, s * 0.24);
  ctx.moveTo(s * 0.52, 0); ctx.lineTo(s * 0.52, s * 0.32);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,190,0.9)';
  ctx.lineWidth = Math.max(1, s * 0.045);
  ctx.beginPath();
  ctx.arc(-s * 0.3, 0, s * 0.24, Math.PI * 0.9, Math.PI * 1.7);
  ctx.stroke();
  ctx.restore();
}

// The Moon Gate: a swirling violet portal in a stone ring. When locked,
// iron bars and a padlock cross it; `openAmount` 0..1 slides them away.
export function drawMoonGate(ctx, x, y, s, t, openAmount, withPillar = true) {
  ctx.save();
  ctx.translate(x, y);
  // Light pillar so the way out is always marked, even through darkness.
  if (withPillar) {
    const pillar = ctx.createLinearGradient(0, -s * 2.6, 0, 0);
    pillar.addColorStop(0, 'rgba(190,150,255,0)');
    pillar.addColorStop(1, `rgba(190,150,255,${0.1 + openAmount * 0.16})`);
    ctx.fillStyle = pillar;
    ctx.fillRect(-s * 0.3, -s * 2.6, s * 0.6, s * 2.6);
  }

  const halo = ctx.createRadialGradient(0, 0, s * 0.1, 0, 0, s * 1.05);
  halo.addColorStop(0, `rgba(216,180,255,${0.35 + openAmount * 0.3})`);
  halo.addColorStop(1, 'rgba(150,90,255,0)');
  ellipse(ctx, 0, 0, s * 1.05, s * 1.05, halo);

  // Portal disc with rotating swirl arcs.
  const disc = ctx.createRadialGradient(0, 0, 1, 0, 0, s * 0.52);
  disc.addColorStop(0, '#f3e8ff');
  disc.addColorStop(0.35, '#b983ff');
  disc.addColorStop(0.75, '#6d3fd4');
  disc.addColorStop(1, '#3c1d80');
  ellipse(ctx, 0, 0, s * 0.52, s * 0.52, disc);
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.52, 0, Math.PI * 2);
  ctx.clip();
  for (let i = 0; i < 5; i++) {
    const r = s * (0.12 + i * 0.1);
    const a0 = t * 0.0016 * (i % 2 ? -1 : 1) + i * 1.3;
    ctx.strokeStyle = `rgba(255,240,255,${0.5 - i * 0.07})`;
    ctx.lineWidth = s * 0.055;
    ctx.beginPath();
    ctx.arc(0, 0, r, a0, a0 + Math.PI * 1.15);
    ctx.stroke();
  }
  ctx.restore();

  // Stone ring: individual voussoirs with mossy tops.
  const stones = 12;
  for (let i = 0; i < stones; i++) {
    const a = (i / stones) * Math.PI * 2;
    const sx = Math.cos(a) * s * 0.62, sy = Math.sin(a) * s * 0.62;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(a + Math.PI / 2);
    const g = ctx.createLinearGradient(0, -s * 0.11, 0, s * 0.11);
    g.addColorStop(0, i % 3 ? '#7d8aa0' : '#6d8a72');
    g.addColorStop(1, '#3d4a5e');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(-s * 0.16, -s * 0.11, s * 0.32, s * 0.22, s * 0.05);
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,16,28,0.6)';
    ctx.lineWidth = Math.max(1, s * 0.025);
    ctx.stroke();
    ctx.restore();
  }
  // Crescent moon crest (even-odd cut-out so the sky shows through).
  ctx.save();
  ctx.translate(0, -s * 0.86);
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.17, 0, Math.PI * 2);
  ctx.arc(s * 0.145, -s * 0.07, s * 0.145, 0, Math.PI * 2);
  ctx.fill('evenodd');
  ctx.restore();

  // Iron bars + padlock while locked.
  if (openAmount < 1) {
    const slide = openAmount * s * 0.55;
    ctx.strokeStyle = 'rgba(24,28,38,0.92)';
    ctx.lineWidth = s * 0.07;
    ctx.lineCap = 'round';
    for (const bx of [-0.3, -0.1, 0.1, 0.3]) {
      ctx.beginPath();
      ctx.moveTo(bx * s + slide * Math.sign(bx), -s * 0.5);
      ctx.lineTo(bx * s + slide * Math.sign(bx), s * 0.5);
      ctx.stroke();
    }
    ctx.lineWidth = s * 0.06;
    ctx.beginPath();
    ctx.moveTo(-s * 0.48, 0); ctx.lineTo(s * 0.48, 0);
    ctx.stroke();
    // Padlock
    ctx.save();
    ctx.translate(0, s * 0.05);
    ctx.strokeStyle = '#c8cfdd';
    ctx.lineWidth = s * 0.06;
    ctx.beginPath();
    ctx.arc(0, -s * 0.1, s * 0.13, Math.PI, 0);
    ctx.stroke();
    const lockG = ctx.createLinearGradient(0, -s * 0.1, 0, s * 0.24);
    lockG.addColorStop(0, '#f6c453');
    lockG.addColorStop(1, '#b97e1e');
    ctx.fillStyle = lockG;
    ctx.beginPath();
    ctx.roundRect(-s * 0.17, -s * 0.1, s * 0.34, s * 0.34, s * 0.06);
    ctx.fill();
    ellipse(ctx, 0, s * 0.04, s * 0.05, s * 0.06, '#4a3208');
    ctx.fillRect(-s * 0.02, s * 0.04, s * 0.04, s * 0.1);
    ctx.restore();
  }
  ctx.restore();
}

export function drawHeart(ctx, x, y, s, filled) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s / 20, s / 20);
  ctx.beginPath();
  ctx.moveTo(0, 7);
  ctx.bezierCurveTo(-11, -3, -7, -11, 0, -5);
  ctx.bezierCurveTo(7, -11, 11, -3, 0, 7);
  if (filled) {
    const g = ctx.createLinearGradient(0, -11, 0, 8);
    g.addColorStop(0, '#ff8fa3');
    g.addColorStop(1, '#e63b5c');
    ctx.fillStyle = g;
    ctx.fill();
    ellipse(ctx, -3.5, -4.5, 2.4, 1.6, 'rgba(255,255,255,0.75)');
  } else {
    ctx.fillStyle = 'rgba(120,130,155,0.25)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(160,170,195,0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  ctx.restore();
}
