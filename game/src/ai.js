// Ember Drift — rival drivers.
// Each AI car steers toward a look-ahead point on the centreline and picks
// a target speed from how sharply the road bends ahead of it, so it brakes
// early for hairpins and floors it down the straights. A small rubber band
// keeps the field close for a whole race: a rival far behind the player
// gets a little extra pace, one far ahead eases off.

import { pointAtProgress, curvatureAhead } from './track.js';

// Per-driver personality: how far ahead they look, how late they brake,
// and how much of the car's pace they actually use.
export const DRIVER_STYLES = {
  teal: { lookAhead: 0.028, brakeMargin: 1.0, pace: 0.97, wobble: 0.012 },
  violet: { lookAhead: 0.032, brakeMargin: 0.92, pace: 1.0, wobble: 0.008 },
  amber: { lookAhead: 0.024, brakeMargin: 1.08, pace: 0.94, wobble: 0.02 },
};

function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Compute the control inputs for one rival this step. playerProgress is
// the player's unwrapped total progress, used only for the rubber band.
export function driveRival(car, style, track, dt, playerProgress) {
  // Look-ahead point, further ahead the faster we go.
  const speed01 = Math.min(1, Math.abs(car.speed) / car.tuning.topSpeed);
  const ahead = style.lookAhead * (0.6 + speed01 * 0.9);
  const target = pointAtProgress(track, car.progress + ahead);

  // A touch of human wobble so rivals do not trace the perfect line.
  const wob = Math.sin(car.totalProgress * 40 + car.x * 0.01) * style.wobble;
  const tx = target.x + Math.cos(target.angle + Math.PI / 2) * wob * 200;
  const ty = target.y + Math.sin(target.angle + Math.PI / 2) * wob * 200;

  const desired = Math.atan2(ty - car.y, tx - car.x);
  const steer = Math.max(-1, Math.min(1, angleDiff(car.angle, desired) * 2.2));

  // Target speed from the bend ahead: hairpins need a crawl, sweepers
  // only a lift. The driver brakes a little early, never at the corner.
  const bend = curvatureAhead(track, car.progress, 0.02) * 0.6
    + curvatureAhead(track, car.progress, 0.05) * 0.4;
  let targetSpeed = car.tuning.topSpeed * style.pace * (1 - bend * 0.62 * style.brakeMargin);
  if (car.offTrack) targetSpeed = Math.min(targetSpeed, 240);

  // Rubber band: keep the pack within about a third of a lap of the player.
  const gap = playerProgress - car.totalProgress;
  if (gap > 0.25) targetSpeed *= 1.07;
  else if (gap < -0.25) targetSpeed *= 0.94;

  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed + 40 ? 1 : 0;
  // A rival only handbrakes on the tightest hairpins, for the show of it.
  const handbrake = bend > 0.85 && car.speed > 380 && Math.abs(steer) > 0.8;

  return { throttle, brake, steer, handbrake };
}
