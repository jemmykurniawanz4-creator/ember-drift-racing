// Ember Drift — the race itself.
// State machine: title -> countdown -> racing -> finished. Owns the four
// cars, the lap clock, positions and results, and turns raw physics events
// (wall scrapes, drifts, leaving the road) into smoke, sparks and sound.
// Three laps of the Ember Ring; the finish line means something because
// the race only ends when the player crosses it after lap three.

import { buildTrack, pointAtProgress } from './track.js';
import { createCar, stepCar, placeOnGrid, TUNINGS } from './car.js';
import { driveRival, DRIVER_STYLES } from './ai.js';
import { createParticles, spawnSmoke, spawnSparks, addSkidMark, updateParticles } from './particles.js';
import { ensureAudio, updateEngineSound, playCountdownBeeps, playFinishFanfare } from './audio.js';
import { driveInput, wasPressed, consumePressed } from './input.js';

export const TOTAL_LAPS = 3;
export const KMH_PER_PX = 0.42; // px/s -> km/h on the HUD

const RIVALS = [
  { name: 'Mira', color: '#19b8a6', accent: '#0e7d72', tuning: 'teal', silhouette: 'wedge', style: 'teal' },
  { name: 'Vex', color: '#8b5cf6', accent: '#5b21b6', tuning: 'violet', silhouette: 'dart', style: 'violet' },
  { name: 'Juno', color: '#f5b301', accent: '#b45309', tuning: 'amber', silhouette: 'box', style: 'amber' },
];

export function createRace(audio) {
  const track = buildTrack();
  const player = createCar({
    name: 'You', color: '#ff5a1f', accent: '#ffd166', tuning: 'ember',
    silhouette: 'dart', isPlayer: true, x: 0, y: 0, angle: 0,
  });
  const rivals = RIVALS.map((def) => createCar({
    ...def, x: 0, y: 0, angle: 0,
  }));
  const cars = [player, ...rivals];
  const race = {
    track,
    cars,
    player,
    rivals,
    particles: createParticles(),
    audio,
    state: 'title', // title | countdown | racing | finished
    countdown: 0,
    countdownStep: -1,
    time: 0,
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    raceStartTime: 0,
    message: null,
    messageUntil: 0,
    positions: [player, ...rivals],
    finishedCount: 0,
    results: [],
    paused: false,
    finalLapAnnounced: false,
    cameraShake: 0,
  };
  resetGrid(race);
  return race;
}

function resetGrid(race) {
  // Player starts at the back of the four-car grid: overtaking is the game.
  const order = [race.rivals[0], race.rivals[1], race.rivals[2], race.player];
  order.forEach((car, i) => placeOnGrid(car, race.track, i, 4));
  race.time = 0;
  race.lapStart = 0;
  race.lapTimes = [];
  race.bestLap = null;
  race.results = [];
  race.finishedCount = 0;
  race.finalLapAnnounced = false;
  race.message = null;
  race.particles.smoke.length = 0;
  race.particles.sparks.length = 0;
  race.particles.marks.length = 0;
}

export function startCountdown(race) {
  resetGrid(race);
  race.state = 'countdown';
  race.countdown = 2.4;
  race.countdownStep = -1;
  playCountdownBeeps(race.audio);
}

function formatTime(t) {
  if (t == null) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const ms = Math.floor((t * 1000) % 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function showMessage(race, text, seconds) {
  race.message = text;
  race.messageUntil = race.time + seconds;
}

function rankCars(race) {
  return [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
}

function playerPosition(race) {
  return rankCars(race).indexOf(race.player) + 1;
}

function crossLapLine(race, car) {
  const lapTime = race.time - race.lapStart;
  if (car.isPlayer) {
    race.lapTimes.push(lapTime);
    if (race.bestLap == null || lapTime < race.bestLap) race.bestLap = lapTime;
    race.lapStart = race.time;
    if (car.lap === TOTAL_LAPS) {
      finishRace(race, car);
    } else if (car.lap === TOTAL_LAPS - 1) {
      showMessage(race, 'FINAL LAP', 2.2);
      race.finalLapAnnounced = true;
    } else {
      showMessage(race, `LAP ${car.lap + 1}`, 1.6);
    }
  }
  car.lap += 1;
}

function finishRace(race, car) {
  car.finished = true;
  car.finishTime = race.time;
  race.results.push({ car, time: race.time });
  race.finishedCount += 1;
  if (car.isPlayer) {
    race.state = 'finished';
    playFinishFanfare(race.audio);
    showMessage(race, `FINISH — ${ordinal(playerPosition(race))} PLACE!`, 6);
  }
}

function ordinal(n) {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}

// One simulation step. input is the shared input state.
export function updateRace(race, input, dt) {
  if (race.paused) return;
  race.cameraShake = Math.max(0, race.cameraShake - dt * 3);

  if (race.state === 'title') {
    // The title screen idles the cars on the grid with their engines off.
    if (wasPressed(input, 'start') || wasPressed(input, 'click')) {
      ensureAudio(race.audio);
      startCountdown(race);
    }
    return;
  }

  if (race.state === 'countdown') {
    race.countdown -= dt;
    const step = race.countdown > 1.6 ? 3 : race.countdown > 0.8 ? 2 : race.countdown > 0 ? 1 : 0;
    if (step !== race.countdownStep) race.countdownStep = step;
    if (race.countdown <= 0) {
      race.state = 'racing';
      race.time = 0;
      race.lapStart = 0;
      race.raceStartTime = 0;
      showMessage(race, 'GO!', 1.2);
    }
    return;
  }

  if (race.state === 'finished') {
    // Rivals keep circulating behind the line while the results show.
    for (const rival of race.rivals) {
      if (!rival.finished) {
        const prevX = rival.x;
        const prevY = rival.y;
        const ctrl = driveRival(rival, DRIVER_STYLES[rival.style], race.track, dt, race.player.totalProgress);
        stepCar(rival, ctrl, dt, race.track);
        emitCarEffects(race, rival, prevX, prevY, dt);
        if (rival.totalProgress >= TOTAL_LAPS) finishRace(race, rival);
      }
    }
    updateParticles(race.particles, dt);
    if (wasPressed(input, 'restart') || wasPressed(input, 'click')) {
      startCountdown(race);
    }
    return;
  }

  // Racing.
  race.time += dt;
  const p = race.player;
  const prevX = p.x;
  const prevY = p.y;
  const ctrl = driveInput(input);
  const events = stepCar(p, ctrl, dt, race.track);
  emitCarEffects(race, p, prevX, prevY, dt, events);
  if (events.wall) race.cameraShake = 0.5;

  for (const rival of race.rivals) {
    if (rival.finished) continue;
    const rx = rival.x;
    const ry = rival.y;
    const rctrl = driveRival(rival, DRIVER_STYLES[rival.style], race.track, dt, p.totalProgress);
    const rev = stepCar(rival, rctrl, dt, race.track);
    emitCarEffects(race, rival, rx, ry, dt, rev);
    if (rival.totalProgress >= TOTAL_LAPS) finishRace(race, rival);
  }

  // Lap line: totalProgress crosses a whole number.
  for (const car of race.cars) {
    if (car.finished) continue;
    const crossed = Math.floor(car.totalProgress);
    if (crossed >= car.lap) crossLapLine(race, car);
  }

  race.positions = rankCars(race);
  updateParticles(race.particles, dt);
  updateEngineSound(race.audio, Math.abs(p.speed) / p.tuning.topSpeed, p.drifting, true);

  if (wasPressed(input, 'restart')) startCountdown(race);
}

function emitCarEffects(race, car, prevX, prevY, dt, events) {
  if (!events) return;
  // Tyre marks and smoke while the car slides.
  if (car.drifting && Math.abs(car.speed) > 160) {
    addSkidMark(race.particles, car, prevX, prevY);
    const bx = car.x - Math.cos(car.angle) * 18;
    const by = car.y - Math.sin(car.angle) * 18;
    spawnSmoke(race.particles, bx, by, car.vx, car.vy, 1);
  }
  // Sparks and a thud of speed loss on a wall scrape.
  if (events.wall) {
    const near = car;
    const nx = Math.cos(car.angle + Math.PI / 2);
    const ny = Math.sin(car.angle + Math.PI / 2);
    spawnSparks(race.particles, near.x + nx * 14, near.y + ny * 14, nx, ny);
  }
  // A puff of dust when the car runs off onto the grass.
  if (events.leftRoad) {
    spawnSmoke(race.particles, car.x, car.y, car.vx, car.vy, 0.6);
  }
}

// ---- Screenshot staging -------------------------------------------------
// The headless screenshot run loads the game with ?shot=1..3. Each stage
// puts real game state on screen — no fake DOM overlays, the same canvas
// the player sees — so the shots are true renders of the game.

export function stageShot(race, n) {
  if (n === 1) {
    race.state = 'title';
    resetGrid(race);
    return;
  }
  if (n === 2) {
    // Mid-race: lap 2 of 3, player mid-pack, drifting through a corner.
    startCountdown(race);
    race.state = 'racing';
    race.time = 74.32;
    race.lapStart = 38.10;
    race.lapTimes = [36.22];
    race.bestLap = 36.22;
    const spots = [0.62, 0.645, 0.60, 0.635];
    race.cars.forEach((car, i) => {
      const at = pointAtProgress(race.track, spots[i]);
      const side = i % 2 === 0 ? -40 : 40;
      car.x = at.x + Math.cos(at.angle + Math.PI / 2) * side;
      car.y = at.y + Math.sin(at.angle + Math.PI / 2) * side;
      car.angle = at.angle + (car.isPlayer ? 0.22 : 0.05);
      car.trackIndex = at.index;
      car.progress = spots[i];
      car.totalProgress = 1 + spots[i];
      car.lap = 2;
      car.vx = Math.cos(car.angle) * 430;
      car.vy = Math.sin(car.angle) * 430;
      car.speed = 430;
      if (car.isPlayer) {
        car.drifting = true;
        car.lateral = 170;
        car.steer = 0.9;
        addSkidMark(race.particles, car, car.x - Math.cos(car.angle) * 120, car.y - Math.sin(car.angle) * 120);
        addSkidMark(race.particles, car, car.x - Math.cos(car.angle) * 60, car.y - Math.sin(car.angle) * 60);
        spawnSmoke(race.particles, car.x - Math.cos(car.angle) * 30, car.y - Math.sin(car.angle) * 30, car.vx, car.vy, 1);
        spawnSmoke(race.particles, car.x - Math.cos(car.angle) * 55, car.y - Math.sin(car.angle) * 55, car.vx, car.vy, 1);
      }
    });
    race.positions = rankCars(race);
    return;
  }
  if (n === 3) {
    // The finish: the player crosses the line first, results on screen.
    startCountdown(race);
    race.state = 'finished';
    race.time = 112.48;
    race.lapTimes = [36.22, 37.91, 38.35];
    race.bestLap = 36.22;
    race.lapStart = 74.13;
    const at = pointAtProgress(race.track, 0.012);
    const p = race.player;
    p.x = at.x;
    p.y = at.y;
    p.angle = at.angle;
    p.trackIndex = at.index;
    p.progress = 0.012;
    p.totalProgress = 3.012;
    p.lap = 4;
    p.finished = true;
    p.finishTime = 112.48;
    p.speed = 480;
    p.vx = Math.cos(p.angle) * 480;
    p.vy = Math.sin(p.angle) * 480;
    race.results.push({ car: p, time: 112.48 });
    race.rivals.forEach((rival, i) => {
      const spot = 0.985 - i * 0.012;
      const rat = pointAtProgress(race.track, spot);
      const side = i % 2 === 0 ? -45 : 45;
      rival.x = rat.x + Math.cos(rat.angle + Math.PI / 2) * side;
      rival.y = rat.y + Math.sin(rat.angle + Math.PI / 2) * side;
      rival.angle = rat.angle;
      rival.trackIndex = rat.index;
      rival.progress = spot;
      rival.totalProgress = 2 + spot;
      rival.lap = 3;
      rival.speed = 400;
      rival.vx = Math.cos(rival.angle) * 400;
      rival.vy = Math.sin(rival.angle) * 400;
    });
    race.positions = rankCars(race);
    showMessage(race, 'FINISH — 1st PLACE!', 60);
  }
}

export { formatTime, ordinal, playerPosition };
