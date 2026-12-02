// Ember Drift — synthesised sound.
// No audio files: the engine is a sawtooth oscillator through a low-pass
// filter, the skid is looped filtered noise, and the countdown and finish
// are short beep phrases. Everything starts on the first user gesture, so
// the browser's autoplay rules are never fought.

export function createAudio() {
  return {
    ctx: null,
    master: null,
    engineOsc: null,
    engineGain: null,
    engineFilter: null,
    skidSource: null,
    skidGain: null,
    muted: false,
    started: false,
  };
}

export function ensureAudio(a) {
  if (a.started) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    a.ctx = new Ctx();
    a.master = a.ctx.createGain();
    a.master.gain.value = 0.5;
    a.master.connect(a.ctx.destination);

    // Engine voice.
    a.engineOsc = a.ctx.createOscillator();
    a.engineOsc.type = 'sawtooth';
    a.engineOsc.frequency.value = 60;
    a.engineFilter = a.ctx.createBiquadFilter();
    a.engineFilter.type = 'lowpass';
    a.engineFilter.frequency.value = 500;
    a.engineGain = a.ctx.createGain();
    a.engineGain.gain.value = 0;
    a.engineOsc.connect(a.engineFilter);
    a.engineFilter.connect(a.engineGain);
    a.engineGain.connect(a.master);
    a.engineOsc.start();

    // Skid voice: white noise through a band-pass, gain driven by drift.
    const len = a.ctx.sampleRate;
    const buf = a.ctx.createBuffer(1, len, a.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    a.skidSource = a.ctx.createBufferSource();
    a.skidSource.buffer = buf;
    a.skidSource.loop = true;
    const skidFilter = a.ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 900;
    skidFilter.Q.value = 0.8;
    a.skidGain = a.ctx.createGain();
    a.skidGain.gain.value = 0;
    a.skidSource.connect(skidFilter);
    skidFilter.connect(a.skidGain);
    a.skidGain.connect(a.master);
    a.skidSource.start();

    a.started = true;
  } catch (e) {
    // No audio on this browser: the game plays on silently.
    a.started = false;
  }
}

// Called every frame while racing: engine pitch follows speed, the skid
// fades in while the player car slides.
export function updateEngineSound(a, speed01, drifting, racing) {
  if (!a.started || a.muted) return;
  const t = a.ctx.currentTime;
  const target = racing ? 0.05 + speed01 * 0.11 : 0.0;
  a.engineGain.gain.setTargetAtTime(target, t, 0.08);
  a.engineOsc.frequency.setTargetAtTime(55 + speed01 * 190, t, 0.06);
  a.engineFilter.frequency.setTargetAtTime(420 + speed01 * 1600, t, 0.1);
  a.skidGain.gain.setTargetAtTime(drifting && racing ? 0.14 : 0, t, 0.05);
}

export function playBeep(a, freq, when, dur) {
  if (!a.started || a.muted) return;
  const t0 = a.ctx.currentTime + when;
  const osc = a.ctx.createOscillator();
  const gain = a.ctx.createGain();
  osc.type = 'square';
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(0.22, t0 + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain);
  gain.connect(a.master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export function playCountdownBeeps(a) {
  playBeep(a, 440, 0, 0.16);
  playBeep(a, 440, 0.7, 0.16);
  playBeep(a, 440, 1.4, 0.16);
  playBeep(a, 880, 2.1, 0.4);
}

export function playFinishFanfare(a) {
  const notes = [523, 659, 784, 1047];
  notes.forEach((f, i) => playBeep(a, f, i * 0.13, 0.22));
}

export function toggleMute(a) {
  a.muted = !a.muted;
  if (a.master) a.master.gain.value = a.muted ? 0 : 0.5;
  return a.muted;
}
