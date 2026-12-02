// Ember Drift — car physics.
// One arcade model drives the player and every rival: a velocity vector
// split into forward and lateral parts, engine force along the heading,
// strong lateral grip on tarmac and loose grip while drifting, so a hard
// turn at speed slides the tail out and leaves smoke and tyre marks.
// The road is a ribbon around the track centreline: off it the car drags
// on grass, and past the shoulder it scrapes the wall and loses speed.

import { nearestOnTrack } from './track.js';

export const CAR_LENGTH = 46;
export const CAR_WIDTH = 24;

// Per-car tuning. The player car is the all-rounder; rivals differ in
// top speed, acceleration and cornering grip, so they play differently.
export const TUNINGS = {
  ember: { topSpeed: 560, accel: 420, brake: 700, reverse: 200, grip: 7.5, driftGrip: 2.2, turn: 2.9 },
  teal: { topSpeed: 545, accel: 440, brake: 700, reverse: 200, grip: 7.8, driftGrip: 2.4, turn: 3.0 },
  violet: { topSpeed: 575, accel: 400, brake: 680, reverse: 200, grip: 7.0, driftGrip: 2.0, turn: 2.7 },
  amber: { topSpeed: 530, accel: 470, brake: 720, reverse: 200, grip: 8.2, driftGrip: 2.6, turn: 3.2 },
};

export function createCar(def) {
  return {
    name: def.name,
    color: def.color,
    accent: def.accent,
    tuning: TUNINGS[def.tuning],
    silhouette: def.silhouette, // 'dart' | 'wedge' | 'box' — drawn differently
    style: def.style, // rival driver personality key (ai.js), undefined for the player
    isPlayer: !!def.isPlayer,
    x: def.x,
    y: def.y,
    angle: def.angle,
    vx: 0,
    vy: 0,
    steer: 0, // smoothed steering, -1..1
    speed: 0, // forward speed, px/s
    lateral: 0, // sideways speed, px/s (the drift meter)
    drifting: false,
    offTrack: false,
    trackIndex: def.trackIndex || 0,
    progress: 0, // fractional lap progress
    totalProgress: 0, // laps + progress, unwrapped
    lap: 1,
    finished: false,
    finishTime: null,
    wallHit: 0, // cooldown timer after a wall scrape
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// One physics step. input: {throttle 0..1, brake 0..1, steer -1..1,
// handbrake bool}. Returns events the race layer reacts to.
export function stepCar(car, input, dt, track) {
  const t = car.tuning;
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -fy;
  const ry = fx;
  let vF = car.vx * fx + car.vy * fy;
  let vL = car.vx * rx + car.vy * ry;

  // Steering: quicker at low speed, heavier at full speed; a drifting car
  // yaws more. Steer input smooths so the car does not snap.
  const steerTarget = clamp(input.steer, -1, 1);
  car.steer += (steerTarget - car.steer) * Math.min(1, dt * 10);
  const steerAuthority = clamp(Math.abs(vF) / 140, 0, 1) * (1 - clamp(Math.abs(vF) / t.topSpeed, 0, 1) * 0.45);
  const yaw = car.steer * t.turn * steerAuthority * (vF >= 0 ? 1 : -1);
  car.angle += yaw * dt * (car.drifting ? 1.25 : 1);

  // Engine and brakes along the heading.
  if (input.throttle > 0) vF += t.accel * input.throttle * dt * (vF < t.topSpeed ? 1 : 0.25);
  if (input.brake > 0) {
    if (vF > 20) vF -= t.brake * input.brake * dt;
    else vF -= t.reverse * input.brake * dt; // reverse gear
  }
  // Rolling drag and air drag.
  vF -= vF * (0.25 + Math.abs(vF) * 0.00045) * dt;

  // Drift: handbrake, or steering hard while fast, breaks rear grip.
  const hardTurn = Math.abs(car.steer) > 0.72 && Math.abs(vF) > 300;
  car.drifting = input.handbrake || hardTurn;
  const grip = car.drifting ? t.driftGrip : t.grip;
  vL *= Math.exp(-grip * dt);
  // A drifting car scrubs speed and throws its tail out a little.
  if (car.drifting) {
    vF -= Math.abs(vL) * 0.35 * dt;
    vL += car.steer * 90 * dt;
  }

  // Recompose the velocity vector from the (possibly rotated) heading.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  const nrx = -nfy;
  const nry = nfx;
  car.vx = nfx * vF + nrx * vL;
  car.vy = nfy * vF + nry * vL;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = vF;
  car.lateral = vL;

  // Where are we relative to the road?
  const near = nearestOnTrack(track, car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  const wasOff = car.offTrack;
  car.offTrack = near.dist > track.halfWidth;
  const events = { wall: false, offTrack: car.offTrack, drift: car.drifting };

  // Grass drag: the car bogs down off the tarmac.
  if (car.offTrack) {
    car.vx *= Math.exp(-1.6 * dt);
    car.vy *= Math.exp(-1.6 * dt);
  }

  // The wall: past the shoulder, push the car back onto the road, kill the
  // outward velocity and scrape speed off. A short cooldown stops the
  // scrape sound and sparks firing every frame.
  const wallDist = track.halfWidth + 26;
  if (near.dist > wallDist) {
    const nx = (car.x - near.px) / (near.dist || 1);
    const ny = (car.y - near.py) / (near.dist || 1);
    car.x = near.px + nx * wallDist;
    car.y = near.py + ny * wallDist;
    const out = car.vx * nx + car.vy * ny;
    if (out > 0) {
      car.vx -= nx * out * 1.4;
      car.vy -= ny * out * 1.4;
    }
    car.vx *= 0.92;
    car.vy *= 0.92;
    if (car.wallHit <= 0) {
      events.wall = true;
      car.wallHit = 0.35;
    }
  }
  if (car.wallHit > 0) car.wallHit -= dt;

  // Unwrapped lap progress: a delta near +-1 means we crossed the line.
  let delta = near.progress - car.progress;
  if (delta > 0.5) delta -= 1;
  if (delta < -0.5) delta += 1;
  car.progress = near.progress;
  car.totalProgress += delta;
  if (!wasOff && car.offTrack) events.leftRoad = true;

  return events;
}

// Reset a car to a grid slot just behind the start line.
export function placeOnGrid(car, track, slot, totalSlots) {
  const start = { x: track.points[0].x, y: track.points[0].y, angle: track.points[0].angle };
  const behind = 60 + Math.floor(slot / 2) * 70;
  const side = slot % 2 === 0 ? -55 : 55;
  const fx = Math.cos(start.angle);
  const fy = Math.sin(start.angle);
  car.x = start.x - fx * behind + -fy * side;
  car.y = start.y - fy * behind + fx * side;
  car.angle = start.angle;
  car.vx = 0;
  car.vy = 0;
  car.speed = 0;
  car.lateral = 0;
  car.steer = 0;
  car.drifting = false;
  car.offTrack = false;
  car.trackIndex = 0;
  car.progress = 0;
  car.totalProgress = 0;
  car.lap = 1;
  car.finished = false;
  car.finishTime = null;
}
