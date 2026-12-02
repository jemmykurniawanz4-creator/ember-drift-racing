# Ember Drift — Racing Game

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/jemmykurniawanz4-creator/ember-drift-racing/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/jemmykurniawanz4-creator/ember-drift-racing/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

An entry for the [make.fun](https://make.fun) bounty
["Make the best racing game"](https://make.fun/bounty/best-racing-game-20261202-2000).

**Ember Drift** is an original top-down 2D racing game drawn entirely
with canvas shapes — no image or audio files. You race the Ember Ring,
a hand-shaped circuit with a long start straight, a hairpin, S-curves
and a fast sweeper, against three rivals — Mira, Vex and Juno — each
with their own car, pace and braking style. Three laps, a live race
clock, lap times with a best lap, positions, and a checkered finish
line that ends the race.

Corners reward braking early: the rivals brake for the hairpin and
floor it down the straights, and a rubber band keeps the pack close
for the whole race. Steering hard at speed — or tapping the handbrake
— breaks the rear loose into a drift that leaves tyre marks and smoke
and scrubs speed, so a drift is fast through a sweeper and slow through
a hairpin. Run wide onto the grass and the car bogs down; scrape the
wall and you lose speed in a shower of sparks. The start is a real
start: three red lights, then GO, with engine, skid and countdown
sounds synthesized live in WebAudio.

## Play it

```sh
node serve.ts
```

then open http://localhost:8080 in a desktop browser. The game is the
static site in `game/` and plays fully offline.

- **↑ / W** — accelerate, **↓ / S** — brake & reverse
- **← → / A D** — steer, **Space** — handbrake drift
- **Enter / click** — start, **R** — restart, **M** — mute, **P** — pause

## Hand it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22, standard library only) copies `game/` and
`screenshots/` to the output directory and writes `dossier.json` there
with the vendored make.fun game library (`vendor/makefun-game.ts`,
copied from the competition kit unchanged). The screenshots are real
renders of the game, taken in headless Chromium from its staged
screenshot scenes (`?shot=1..3`).
