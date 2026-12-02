// Ember Drift — bootstrap and game loop.
// Wires the canvas, input, audio and race together and runs the loop at
// the browser's refresh rate with a clamped delta so a slow frame never
// teleports a car. M mutes, P pauses, R restarts, Enter starts.

import { createRace, updateRace } from './race.js';
import { createRenderer, drawGame } from './render.js';
import { createInput, bindInput, wasPressed, consumePressed } from './input.js';
import { createAudio, toggleMute } from './audio.js';
import { shotFromUrl, applyShot } from './shots.js';

const canvas = document.getElementById('game');
const audio = createAudio();
const race = createRace(audio);
const renderer = createRenderer(canvas);
const input = createInput();
bindInput(input, canvas);

const shot = shotFromUrl();
if (shot > 0) {
  // Screenshot mode: the canvas fills the whole window so the shot is
  // exactly the game, with no page chrome below it.
  document.getElementById('bar').style.display = 'none';
  canvas.style.width = '100vw';
  canvas.style.height = '100vh';
  applyShot(race, shot);
  // Snap the chase camera onto the player so the first rendered frame is
  // already framed on the action instead of lerping in from the origin.
  renderer.camera.x = race.player.x;
  renderer.camera.y = race.player.y;
}

// The mute button under the canvas does the same as the M key.
document.getElementById('mute-label').addEventListener('click', () => {
  const muted = toggleMute(audio);
  document.getElementById('mute-label').textContent = muted ? 'Unmute (M)' : 'Mute (M)';
});

let last = performance.now();

function frame(now) {
  const dt = Math.min(0.05, Math.max(0.0001, (now - last) / 1000));
  last = now;

  if (wasPressed(input, 'mute')) {
    const muted = toggleMute(audio);
    document.getElementById('mute-label').textContent = muted ? 'Unmute (M)' : 'Mute (M)';
  }
  if (wasPressed(input, 'pause') && race.state === 'racing') {
    race.paused = !race.paused;
  }

  if (!race.paused) updateRace(race, input, dt);
  drawGame(renderer, race);
  consumePressed(input);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
