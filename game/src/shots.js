// Ember Drift — screenshot staging.
// A headless run loads the game with ?shot=1, 2 or 3 and screenshots the
// canvas. This module reads that parameter and hands the number to the
// race, which stages real game state for it: title screen, a mid-race
// drift, or the finish. A normal player never passes ?shot, so the game
// always opens on the title screen.

import { stageShot } from './race.js';

export function shotFromUrl() {
  try {
    const n = Number(new URLSearchParams(window.location.search).get('shot'));
    if (n === 1 || n === 2 || n === 3) return n;
  } catch (e) {
    // No query string available: play normally.
  }
  return 0;
}

export function applyShot(race, n) {
  if (n >= 1 && n <= 3) stageShot(race, n);
}
