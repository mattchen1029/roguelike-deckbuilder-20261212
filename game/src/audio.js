// Tiny synthesized sound effects: no audio files, just WebAudio blips.
// The context is created on the first user gesture so browsers allow it.

let ctx = null;

function ensureContext() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  const ac = ensureContext();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  click: () => tone(660, 0.06, 'triangle', 0.06),
  card: () => { tone(420, 0.09, 'triangle', 0.09, 760); },
  hit: () => { tone(180, 0.14, 'sawtooth', 0.14, 60); tone(90, 0.18, 'square', 0.08, 45); },
  block: () => tone(300, 0.12, 'square', 0.07, 210),
  poison: () => tone(520, 0.22, 'sine', 0.09, 180),
  heal: () => { tone(523, 0.16, 'sine', 0.09); tone(784, 0.22, 'sine', 0.09, null, 0.1); },
  coin: () => { tone(988, 0.08, 'square', 0.05); tone(1319, 0.16, 'square', 0.05, null, 0.07); },
  power: () => { tone(262, 0.3, 'triangle', 0.1, 523); tone(392, 0.3, 'triangle', 0.08, 784, 0.08); },
  hurt: () => tone(220, 0.2, 'sawtooth', 0.12, 90),
  death: () => tone(392, 0.5, 'triangle', 0.12, 65),
  victory: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.28, 'triangle', 0.1, null, i * 0.13)),
  defeat: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.34, 'triangle', 0.1, null, i * 0.17)),
};
