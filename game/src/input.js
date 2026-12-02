// Ember Drift — keyboard and mouse input.
// Arrow keys / WASD drive, Space is the handbrake, Enter starts, R
// restarts, M mutes, P pauses. Mouse clicks hit the on-screen buttons
// (start, restart, mute) so the game is fully playable with keyboard
// plus mouse. The module only reports state; the race owns the buttons.

export function createInput() {
  return {
    keys: new Set(),
    pressed: new Set(), // keys pressed since the last frame was consumed
    mouse: { x: 0, y: 0, clicked: false, clickX: 0, clickY: 0 },
  };
}

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'handbrake',
  Enter: 'start',
  KeyR: 'restart',
  KeyM: 'mute',
  KeyP: 'pause',
};

export function bindInput(input, canvas) {
  window.addEventListener('keydown', (e) => {
    const action = KEYMAP[e.code];
    if (!action) return;
    if (['up', 'down', 'left', 'right', 'handbrake', 'start'].includes(action)) {
      e.preventDefault();
    }
    if (!e.repeat) {
      input.keys.add(action);
      input.pressed.add(action);
    }
  });
  window.addEventListener('keyup', (e) => {
    const action = KEYMAP[e.code];
    if (action) input.keys.delete(action);
  });
  window.addEventListener('blur', () => {
    input.keys.clear();
  });
  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    input.mouse.x = (e.clientX - rect.left) * (canvas.width / rect.width);
    input.mouse.y = (e.clientY - rect.top) * (canvas.height / rect.height);
  });
  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    input.mouse.clickX = (e.clientX - rect.left) * (canvas.width / rect.width);
    input.mouse.clickY = (e.clientY - rect.top) * (canvas.height / rect.height);
    input.mouse.clicked = true;
    input.pressed.add('click');
  });
}

// Driving controls, read fresh every frame.
export function driveInput(input) {
  return {
    throttle: input.keys.has('up') ? 1 : 0,
    brake: input.keys.has('down') ? 1 : 0,
    steer: (input.keys.has('left') ? -1 : 0) + (input.keys.has('right') ? 1 : 0),
    handbrake: input.keys.has('handbrake'),
  };
}

export function wasPressed(input, action) {
  return input.pressed.has(action);
}

export function consumePressed(input) {
  input.pressed.clear();
  input.mouse.clicked = false;
}
