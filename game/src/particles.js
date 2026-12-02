// Ember Drift — particles and tyre marks.
// Drift smoke, wall sparks and the skid marks a sliding car leaves on the
// tarmac. Marks persist on the road for the rest of the race (capped, so
// memory stays flat); smoke and sparks fade within a second.

export function createParticles() {
  return {
    smoke: [], // {x, y, vx, vy, r, life, maxLife}
    sparks: [], // {x, y, vx, vy, life}
    marks: [], // {x1, y1, x2, y2, alpha}
  };
}

const MAX_MARKS = 900;

export function spawnSmoke(p, x, y, vx, vy, strength) {
  if (p.smoke.length > 220) return;
  p.smoke.push({
    x: x + (Math.random() - 0.5) * 14,
    y: y + (Math.random() - 0.5) * 14,
    vx: vx * 0.25 + (Math.random() - 0.5) * 40,
    vy: vy * 0.25 + (Math.random() - 0.5) * 40,
    r: 7 + Math.random() * 9,
    life: 0.55 + Math.random() * 0.35,
    maxLife: 0.9,
    strength,
  });
}

export function spawnSparks(p, x, y, nx, ny) {
  for (let i = 0; i < 10; i++) {
    if (p.sparks.length > 160) return;
    const a = Math.atan2(ny, nx) + (Math.random() - 0.5) * 1.8;
    const sp = 140 + Math.random() * 260;
    p.sparks.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: 0.25 + Math.random() * 0.3,
    });
  }
}

// Lay a tyre mark between the car's two rear wheels, from its last spot.
export function addSkidMark(p, car, prevX, prevY) {
  if (p.marks.length >= MAX_MARKS) p.marks.splice(0, 40);
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -fy;
  const ry = fx;
  const half = 9;
  for (const side of [-1, 1]) {
    const ox = rx * half * side;
    const oy = ry * half * side;
    p.marks.push({
      x1: prevX + ox - fx * 16,
      y1: prevY + oy - fy * 16,
      x2: car.x + ox - fx * 16,
      y2: car.y + oy - fy * 16,
      alpha: 0.5,
    });
  }
}

export function updateParticles(p, dt) {
  for (let i = p.smoke.length - 1; i >= 0; i--) {
    const s = p.smoke[i];
    s.life -= dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.r += 26 * dt;
    if (s.life <= 0) p.smoke.splice(i, 1);
  }
  for (let i = p.sparks.length - 1; i >= 0; i--) {
    const s = p.sparks[i];
    s.life -= dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.vx *= 0.92;
    s.vy *= 0.92;
    if (s.life <= 0) p.sparks.splice(i, 1);
  }
  // Old marks fade out slowly so the road never turns solid black.
  for (const m of p.marks) m.alpha = Math.max(0.12, m.alpha - dt * 0.012);
}

export function drawParticles(ctx, p) {
  ctx.lineCap = 'round';
  for (const m of p.marks) {
    ctx.strokeStyle = `rgba(20, 20, 24, ${m.alpha})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(m.x1, m.y1);
    ctx.lineTo(m.x2, m.y2);
    ctx.stroke();
  }
  for (const s of p.smoke) {
    const a = Math.max(0, (s.life / s.maxLife) * 0.34 * s.strength);
    ctx.fillStyle = `rgba(235, 235, 240, ${a})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const s of p.sparks) {
    ctx.strokeStyle = `rgba(255, 196, 66, ${Math.min(1, s.life * 4)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x - s.vx * 0.03, s.y - s.vy * 0.03);
    ctx.stroke();
  }
}
