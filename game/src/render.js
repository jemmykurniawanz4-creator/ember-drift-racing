// Ember Drift — canvas rendering.
// Draws the Ember Ring from above: grass, kerbs, asphalt, the checkered
// start/finish line, the four cars, smoke and sparks, then the HUD — lap
// counter, speed readout, position, race clock, lap times and the minimap.
// The camera chases the player with a little look-ahead and shakes on a
// wall scrape; at speed, motion lines streak past the edges of the frame.

import { trackBounds, pointAtProgress } from './track.js';
import { drawParticles } from './particles.js';
import { CAR_LENGTH, CAR_WIDTH } from './car.js';
import { TOTAL_LAPS, KMH_PER_PX, formatTime, playerPosition } from './race.js';

const VIEW_W = 1280;
const VIEW_H = 720;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const grass = makeGrassPattern(ctx);
  return { ctx, grass, camera: { x: 0, y: 0, zoom: 0.85 } };
}

// Pre-rendered grass: dark green with soft mottling, tiled under the world.
function makeGrassPattern(ctx) {
  const tile = document.createElement('canvas');
  tile.width = 256;
  tile.height = 256;
  const g = tile.getContext('2d');
  g.fillStyle = '#2c6e33';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) {
    const shade = Math.random();
    g.fillStyle = shade < 0.5 ? 'rgba(24, 96, 34, 0.5)' : 'rgba(74, 148, 66, 0.45)';
    const r = 4 + Math.random() * 16;
    g.beginPath();
    g.arc(Math.random() * 256, Math.random() * 256, r, 0, Math.PI * 2);
    g.fill();
  }
  return ctx.createPattern(tile, 'repeat');
}

function traceCentreline(ctx, track) {
  ctx.beginPath();
  const pts = track.points;
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function drawTrack(ctx, track) {
  // Kerbs: a wide red-white band under the asphalt edge.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#c0392b';
  ctx.lineWidth = track.halfWidth * 2 + 22;
  traceCentreline(ctx, track);
  ctx.stroke();
  // Asphalt.
  ctx.strokeStyle = '#3a3f47';
  ctx.lineWidth = track.halfWidth * 2;
  traceCentreline(ctx, track);
  ctx.stroke();
  // Centre dashes.
  ctx.strokeStyle = 'rgba(240, 240, 230, 0.55)';
  ctx.lineWidth = 5;
  ctx.setLineDash([34, 44]);
  traceCentreline(ctx, track);
  ctx.stroke();
  ctx.setLineDash([]);
  // Edge lines.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 4;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    const pts = track.points;
    for (let i = 0; i <= pts.length; i++) {
      const p = pts[i % pts.length];
      const nx = Math.cos(p.angle + Math.PI / 2) * track.halfWidth * side;
      const ny = Math.sin(p.angle + Math.PI / 2) * track.halfWidth * side;
      if (i === 0) ctx.moveTo(p.x + nx, p.y + ny);
      else ctx.lineTo(p.x + nx, p.y + ny);
    }
    ctx.closePath();
    ctx.stroke();
  }
  drawStartLine(ctx, track);
}

// Checkered start/finish band across the road at progress 0.
function drawStartLine(ctx, track) {
  const at = pointAtProgress(track, 0);
  const fx = Math.cos(at.angle);
  const fy = Math.sin(at.angle);
  const rx = -fy;
  const ry = fx;
  const cols = 8;
  const rows = 2;
  const cellW = (track.halfWidth * 2) / cols;
  const cellH = 12;
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(at.angle);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f5f5f0' : '#141414';
      ctx.fillRect(-track.halfWidth + c * cellW, -cellH + r * cellH, cellW, cellH);
    }
  }
  ctx.restore();
  // "EMBER RING" painted on the tarmac just past the line.
  ctx.save();
  ctx.translate(at.x + fx * 90, at.y + fy * 90);
  ctx.rotate(at.angle);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('EMBER RING', 0, 16);
  ctx.restore();
}

// One car, drawn top-down: body silhouette by type, cabin, spoiler,
// headlights and a number roundel. The player car carries a flame stripe.
function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Soft shadow.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  roundRect(ctx, -CAR_LENGTH / 2 + 3, -CAR_WIDTH / 2 + 4, CAR_LENGTH, CAR_WIDTH, 8);
  ctx.fill();
  // Body.
  ctx.fillStyle = car.color;
  if (car.silhouette === 'dart') {
    ctx.beginPath();
    ctx.moveTo(CAR_LENGTH / 2, 0);
    ctx.lineTo(CAR_LENGTH / 2 - 12, -CAR_WIDTH / 2);
    ctx.lineTo(-CAR_LENGTH / 2 + 6, -CAR_WIDTH / 2);
    ctx.lineTo(-CAR_LENGTH / 2, 0);
    ctx.lineTo(-CAR_LENGTH / 2 + 6, CAR_WIDTH / 2);
    ctx.lineTo(CAR_LENGTH / 2 - 12, CAR_WIDTH / 2);
    ctx.closePath();
    ctx.fill();
  } else if (car.silhouette === 'wedge') {
    ctx.beginPath();
    ctx.moveTo(CAR_LENGTH / 2 - 4, -CAR_WIDTH / 2 + 3);
    ctx.lineTo(-CAR_LENGTH / 2 + 10, -CAR_WIDTH / 2 + 2);
    ctx.lineTo(-CAR_LENGTH / 2, -CAR_WIDTH / 2 + 8);
    ctx.lineTo(-CAR_LENGTH / 2, CAR_WIDTH / 2 - 8);
    ctx.lineTo(-CAR_LENGTH / 2 + 10, CAR_WIDTH / 2 - 2);
    ctx.lineTo(CAR_LENGTH / 2 - 4, CAR_WIDTH / 2 - 3);
    ctx.closePath();
    ctx.fill();
  } else {
    roundRect(ctx, -CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 6);
    ctx.fill();
  }
  // Flame stripe on the player car, accent stripe on rivals.
  ctx.fillStyle = car.accent;
  ctx.fillRect(-CAR_LENGTH / 2 + 6, -3, CAR_LENGTH - 14, 6);
  // Cabin.
  ctx.fillStyle = '#1b2430';
  roundRect(ctx, -6, -9, 18, 18, 5);
  ctx.fill();
  // Spoiler.
  ctx.fillStyle = 'rgba(20, 20, 24, 0.9)';
  ctx.fillRect(-CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 - 2, 5, CAR_WIDTH + 4);
  // Headlights.
  ctx.fillStyle = '#fff6c9';
  ctx.fillRect(CAR_LENGTH / 2 - 4, -CAR_WIDTH / 2 + 3, 4, 5);
  ctx.fillRect(CAR_LENGTH / 2 - 4, CAR_WIDTH / 2 - 8, 4, 5);
  // Wheels.
  ctx.fillStyle = '#101014';
  for (const [wx, wy] of [[14, -13], [14, 9], [-14, -13], [-14, 9]]) {
    ctx.fillRect(wx, wy, 10, 5);
  }
  // Player marker: a small arrow above the car.
  if (car.isPlayer) {
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(0, -CAR_WIDTH / 2 - 16);
    ctx.lineTo(-7, -CAR_WIDTH / 2 - 26);
    ctx.lineTo(7, -CAR_WIDTH / 2 - 26);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawMinimap(ctx, race) {
  const b = trackBounds(race.track);
  const w = 190;
  const h = 130;
  const x0 = VIEW_W - w - 18;
  const y0 = VIEW_H - h - 18;
  const sx = w / (b.maxX - b.minX);
  const sy = h / (b.maxY - b.minY);
  const s = Math.min(sx, sy);
  const ox = x0 + (w - (b.maxX - b.minX) * s) / 2;
  const oy = y0 + (h - (b.maxY - b.minY) * s) / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(10, 14, 18, 0.72)';
  roundRect(ctx, x0 - 8, y0 - 8, w + 16, h + 16, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  race.track.points.forEach((p, i) => {
    const px = ox + (p.x - b.minX) * s;
    const py = oy + (p.y - b.minY) * s;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.stroke();
  for (const car of race.cars) {
    ctx.fillStyle = car.isPlayer ? '#ffd166' : car.color;
    ctx.beginPath();
    ctx.arc(ox + (car.x - b.minX) * s, oy + (car.y - b.minY) * s, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawHud(ctx, race) {
  const p = race.player;
  const pos = playerPosition(race);
  const kmh = Math.round(Math.abs(p.speed) * KMH_PER_PX);
  ctx.save();
  ctx.textBaseline = 'alphabetic';

  // Top-left: lap counter.
  hudPanel(ctx, 16, 16, 210, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'left';
  const lapText = race.state === 'finished' ? `LAP ${TOTAL_LAPS}/${TOTAL_LAPS}` : `LAP ${Math.min(p.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`;
  ctx.fillText(lapText, 32, 54);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(race.state === 'finished' ? 'RACE COMPLETE' : `BEST LAP  ${formatTime(race.bestLap)}`, 32, 82);

  // Top-centre: position.
  hudPanel(ctx, VIEW_W / 2 - 80, 16, 160, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const ord = pos === 1 ? '1st' : pos === 2 ? '2nd' : pos === 3 ? '3rd' : '4th';
  ctx.fillText(ord, VIEW_W / 2, 56);
  ctx.fillStyle = '#9fb3c8';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('OF 4 RACERS', VIEW_W / 2, 82);

  // Top-right: speed readout.
  hudPanel(ctx, VIEW_W - 226, 16, 210, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(String(kmh), VIEW_W - 80, 58);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('km/h', VIEW_W - 72, 58);
  // Speed bar.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.fillRect(VIEW_W - 210, 78, 178, 8);
  ctx.fillStyle = kmh > 200 ? '#ff5a1f' : '#19b8a6';
  ctx.fillRect(VIEW_W - 210, 78, 178 * Math.min(1, kmh / 240), 8);

  // Race clock, under the lap panel.
  ctx.fillStyle = 'rgba(10, 14, 18, 0.72)';
  roundRect(ctx, 16, 112, 210, 40, 8);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`TIME  ${formatTime(race.time)}`, 30, 140);

  // Lap times, bottom-left.
  if (race.lapTimes.length > 0) {
    ctx.fillStyle = 'rgba(10, 14, 18, 0.72)';
    roundRect(ctx, 16, VIEW_H - 40 - race.lapTimes.length * 26, 210, 24 + race.lapTimes.length * 26, 8);
    ctx.fill();
    ctx.fillStyle = '#9fb3c8';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText('LAP TIMES', 30, VIEW_H - 40 - race.lapTimes.length * 26 + 22);
    race.lapTimes.forEach((t, i) => {
      ctx.fillStyle = t === race.bestLap ? '#ffd166' : '#ffffff';
      ctx.font = '15px system-ui, sans-serif';
      ctx.fillText(`Lap ${i + 1}   ${formatTime(t)}`, 30, VIEW_H - 40 - race.lapTimes.length * 26 + 46 + i * 24);
    });
  }

  // Off-track warning.
  if (p.offTrack && race.state === 'racing') {
    ctx.fillStyle = '#ffcf3f';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('OFF TRACK — SLOWING DOWN', VIEW_W / 2, VIEW_H - 170);
  }

  // Centre message (GO!, FINAL LAP...). The results panel speaks for
  // itself once the race is finished, so the message stays out of its way.
  if (race.message && race.time < race.messageUntil && race.state !== 'finished') {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 12;
    ctx.fillText(race.message, VIEW_W / 2, 190);
    ctx.shadowBlur = 0;
  }

  drawMinimap(ctx, race);
  ctx.restore();
}

function hudPanel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10, 14, 18, 0.72)';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
}

function drawCountdown(ctx, race) {
  const step = race.countdownStep;
  const labels = ['3', '2', '1'];
  ctx.save();
  ctx.textAlign = 'center';
  // Three lights across the top of the screen.
  const cx = VIEW_W / 2;
  for (let i = 0; i < 3; i++) {
    const lit = step > 0 && i < 4 - step;
    ctx.fillStyle = lit ? '#ff3b30' : 'rgba(255, 255, 255, 0.25)';
    ctx.beginPath();
    ctx.arc(cx - 70 + i * 70, 150, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  if (step >= 1 && step <= 3) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 110px system-ui, sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 16;
    ctx.fillText(labels[step - 1], cx, 330);
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.shadowBlur = 8;
  ctx.fillText('GET READY — LIGHTS OUT SOON', cx, 400);
  ctx.restore();
}

function drawTitle(ctx, race) {
  ctx.save();
  ctx.fillStyle = 'rgba(8, 12, 16, 0.45)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('MAKE.FUN BOUNTY — BEST RACING GAME', VIEW_W / 2, 120);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 96px system-ui, sans-serif';
  ctx.shadowColor = 'rgba(255, 90, 31, 0.8)';
  ctx.shadowBlur = 30;
  ctx.fillText('EMBER DRIFT', VIEW_W / 2, 225);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ff5a1f';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText('3 LAPS · 4 RACERS · ONE RING', VIEW_W / 2, 272);
  ctx.fillStyle = '#e8eef4';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('Out-brake the pack into the hairpins, drift the sweepers, and take the', VIEW_W / 2, 340);
  ctx.fillText('checkered flag first. The whole Ember Ring is yours to learn.', VIEW_W / 2, 368);
  // Controls card.
  ctx.fillStyle = 'rgba(10, 14, 18, 0.78)';
  roundRect(ctx, VIEW_W / 2 - 330, 410, 660, 150, 12);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.fillText('HOW TO PLAY', VIEW_W / 2, 444);
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText('↑ / W  accelerate      ↓ / S  brake & reverse', VIEW_W / 2, 478);
  ctx.fillText('← → / A D  steer      SPACE  handbrake drift', VIEW_W / 2, 508);
  ctx.fillText('R  restart      M  mute      Click the button or press Enter to race', VIEW_W / 2, 538);
  // Start button.
  ctx.fillStyle = '#ff5a1f';
  roundRect(ctx, VIEW_W / 2 - 150, 590, 300, 64, 12);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText('START RACE', VIEW_W / 2, 632);
  ctx.restore();
}

function drawResults(ctx, race) {
  ctx.save();
  ctx.fillStyle = 'rgba(8, 12, 16, 0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 560;
  const h = 330;
  const x0 = VIEW_W / 2 - w / 2;
  const y0 = 150;
  ctx.fillStyle = 'rgba(10, 14, 18, 0.92)';
  roundRect(ctx, x0, y0, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 2;
  roundRect(ctx, x0, y0, w, h, 14);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.fillText('RACE RESULTS', VIEW_W / 2, y0 + 56);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText(`Your time  ${formatTime(race.player.finishTime)}   ·   Best lap  ${formatTime(race.bestLap)}`, VIEW_W / 2, y0 + 96);
  const rows = race.positions.slice(0, 4);
  rows.forEach((car, i) => {
    const y = y0 + 140 + i * 44;
    ctx.textAlign = 'left';
    ctx.fillStyle = car.isPlayer ? '#ffd166' : '#ffffff';
    ctx.font = 'bold 21px system-ui, sans-serif';
    const ord = i === 0 ? '1st' : i === 1 ? '2nd' : i === 2 ? '3rd' : '4th';
    ctx.fillText(`${ord}`, x0 + 40, y);
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(x0 + 130, y - 7, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = car.isPlayer ? '#ffd166' : '#e8eef4';
    ctx.fillText(car.isPlayer ? 'You — Ember' : `${car.name}`, x0 + 152, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9fb3c8';
    ctx.font = '19px system-ui, sans-serif';
    ctx.fillText(car.finished ? formatTime(car.finishTime) : '—', x0 + w - 40, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8eef4';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText('Click anywhere or press R to race again', VIEW_W / 2, y0 + h - 24);
  ctx.restore();
}

function drawSpeedLines(ctx, race) {
  const p = race.player;
  const speed01 = Math.min(1, Math.abs(p.speed) / p.tuning.topSpeed);
  if (speed01 < 0.72 || race.state !== 'racing') return;
  const n = Math.floor((speed01 - 0.72) * 40);
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const r0 = 300 + Math.random() * 180;
    const r1 = r0 + 40 + Math.random() * 80;
    const cx = VIEW_W / 2 + Math.cos(a) * r0;
    const cy = VIEW_H / 2 + Math.sin(a) * r0;
    const ex = VIEW_W / 2 + Math.cos(a) * r1;
    const ey = VIEW_H / 2 + Math.sin(a) * r1;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
  }
  ctx.restore();
}

// Main draw. The title screen shows the whole ring; racing follows the
// player car with a look-ahead in the direction of travel.
export function drawGame(renderer, race) {
  const { ctx, grass, camera } = renderer;
  const p = race.player;
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);

  if (race.state === 'title') {
    const b = trackBounds(race.track);
    const s = Math.min(VIEW_W / (b.maxX - b.minX + 500), VIEW_H / (b.maxY - b.minY + 500));
    camera.x = (b.minX + b.maxX) / 2;
    camera.y = (b.minY + b.maxY) / 2;
    camera.zoom = s;
  } else {
    const look = 90;
    const tx = p.x + Math.cos(p.angle) * look;
    const ty = p.y + Math.sin(p.angle) * look;
    camera.x += (tx - camera.x) * 0.12;
    camera.y += (ty - camera.y) * 0.12;
    camera.zoom = 0.85;
  }

  const shakeX = race.cameraShake > 0 ? (Math.random() - 0.5) * 10 * race.cameraShake : 0;
  const shakeY = race.cameraShake > 0 ? (Math.random() - 0.5) * 10 * race.cameraShake : 0;

  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x + shakeX, -camera.y + shakeY);
  // Grass background, tiled across the visible world.
  const viewW = VIEW_W / camera.zoom;
  const viewH = VIEW_H / camera.zoom;
  ctx.fillStyle = grass;
  ctx.fillRect(camera.x - viewW / 2 - 60, camera.y - viewH / 2 - 60, viewW + 120, viewH + 120);
  drawTrack(ctx, race.track);
  drawParticles(ctx, race.particles);
  // Rivals first, player on top.
  for (const car of race.cars) {
    if (!car.isPlayer) drawCar(ctx, car);
  }
  drawCar(ctx, p);
  ctx.restore();

  drawSpeedLines(ctx, race);
  if (race.state === 'title') {
    drawTitle(ctx, race);
  } else {
    drawHud(ctx, race);
    if (race.state === 'countdown') drawCountdown(ctx, race);
    if (race.state === 'finished') drawResults(ctx, race);
  }
}
