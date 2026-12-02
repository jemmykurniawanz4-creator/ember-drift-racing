// Ember Drift — track geometry.
// The Ember Ring circuit is a closed loop built from a Catmull-Rom spline
// through hand-placed control points, sampled into a dense centreline.
// Everything about "where am I on the track" (nearest point, progress,
// curvature ahead) lives here so the cars, the AI and the renderer all
// agree on the same road.

export const ROAD_HALF_WIDTH = 96;
export const SHOULDER = 26;

// Hand-placed control points of the Ember Ring, world coordinates (y down).
// The start/finish straight runs along the bottom, heading east.
const CONTROL_POINTS = [
  [600, 2050], [1500, 2100], [2600, 2080], [3200, 1950],
  [3380, 1500], [3300, 1000], [3050, 620], [2500, 420],
  [1900, 380], [1400, 520], [1050, 420], [620, 520],
  [380, 900], [420, 1400], [300, 1750], [380, 2000],
];

const SAMPLES_PER_SPAN = 48;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Build the sampled centreline and its cumulative lengths.
export function buildTrack() {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const samples = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SPAN; s++) {
      const [x, y] = catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SPAN);
      samples.push({ x, y });
    }
  }
  // Cumulative arc length, plus the heading of each sample.
  const cum = [0];
  for (let i = 1; i <= samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i % samples.length];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const length = cum[samples.length];
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    samples[i].angle = Math.atan2(b.y - a.y, b.x - a.x);
    samples[i].dist = cum[i];
  }
  return { points: samples, length, halfWidth: ROAD_HALF_WIDTH };
}

// Centreline point (with heading) at a fractional lap progress in [0, 1).
export function pointAtProgress(track, progress) {
  const p = ((progress % 1) + 1) % 1;
  const target = p * track.length;
  const pts = track.points;
  let lo = 0;
  let hi = pts.length - 1;
  // Binary search the cumulative distances for the enclosing sample.
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].dist < target) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.max(0, lo - 1);
  const a = pts[i];
  const b = pts[(i + 1) % pts.length];
  const span = (b.dist - a.dist) || 1;
  const t = Math.min(1, Math.max(0, (target - a.dist) / span));
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: a.angle,
    index: i,
  };
}

// Nearest centreline sample to (x, y), searching a window around a hint
// index so a car never snaps to the far side of the loop. Returns the
// fractional lap progress, the sideways distance from the centreline and
// the sample index.
export function nearestOnTrack(track, x, y, hintIndex) {
  const pts = track.points;
  const count = pts.length;
  const WINDOW = 60;
  let best = -1;
  let bestD2 = Infinity;
  const start = hintIndex == null ? 0 : hintIndex;
  const span = hintIndex == null ? count : WINDOW * 2 + 1;
  for (let k = 0; k < span; k++) {
    const i = hintIndex == null ? k : (start - WINDOW + k + count) % count;
    const dx = pts[i].x - x;
    const dy = pts[i].y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  // Refine with the two neighbouring segments for a smooth progress value.
  const i = best;
  const a = pts[i];
  const b = pts[(i + 1) % count];
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby || 1;
  const t = Math.min(1, Math.max(0, ((x - a.x) * abx + (y - a.y) * aby) / len2));
  const px = a.x + abx * t;
  const py = a.y + aby * t;
  const dist = Math.hypot(x - px, y - py);
  const progress = (((a.dist + t * Math.sqrt(len2)) / track.length) % 1 + 1) % 1;
  return { index: i, progress, dist, px, py };
}

// How sharply the road bends ahead of a progress value, 0 (straight) to 1
// (hairpin). The AI brakes on this; the renderer uses it for kerb colour.
export function curvatureAhead(track, progress, ahead) {
  const a = pointAtProgress(track, progress);
  const b = pointAtProgress(track, progress + ahead);
  let d = b.angle - a.angle;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.min(1, Math.abs(d) / 1.1);
}

// World-space bounds of the whole circuit, for the title overview camera.
export function trackBounds(track) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of track.points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}
