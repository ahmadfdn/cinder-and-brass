// Procedural offline Web Audio synthesizer for brass impacts, voltaic shots, alchemy embers, and chimes.

let audioCtx = null;
let muted = false;

function ensureAudio() {
  if (muted) return null;
  if (!audioCtx && typeof window !== 'undefined') {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (Ctor) audioCtx = new Ctor();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(freqStart, freqEnd, duration, type = 'triangle', gainPeak = 0.14, delay = 0) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(24, freqEnd), now + duration);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.014);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

export function playMoveStep() {
  tone(175, 95, 0.075, 'triangle', 0.09);
}

export function playShieldBash() {
  tone(220, 62, 0.19, 'sawtooth', 0.18);
  tone(420, 140, 0.12, 'triangle', 0.12, 0.02);
}

export function playVoltShot() {
  tone(980, 260, 0.15, 'sawtooth', 0.11);
  tone(1420, 520, 0.11, 'sine', 0.09, 0.015);
}

export function playEmberFlask() {
  tone(320, 130, 0.22, 'triangle', 0.14);
  tone(540, 190, 0.18, 'sine', 0.09, 0.05);
}

export function playImpactHit() {
  tone(160, 52, 0.14, 'square', 0.12);
}

export function playCoverMiss() {
  tone(460, 310, 0.1, 'sine', 0.08);
}

export function playBurnSizzle() {
  tone(640, 290, 0.16, 'sawtooth', 0.07);
}

export function playCliffFall() {
  tone(290, 58, 0.34, 'triangle', 0.16);
}

export function playKegBlast() {
  tone(140, 38, 0.34, 'sawtooth', 0.2);
  tone(320, 72, 0.24, 'square', 0.12, 0.03);
}

export function playBossOverheat() {
  tone(110, 340, 0.36, 'sawtooth', 0.14);
  tone(220, 520, 0.28, 'triangle', 0.1, 0.05);
}

export function playTurnChime(isPlayer) {
  if (isPlayer) {
    tone(523.25, 659.25, 0.14, 'triangle', 0.08);
    tone(659.25, 783.99, 0.18, 'triangle', 0.08, 0.07);
  } else {
    tone(293.66, 220, 0.16, 'triangle', 0.07);
  }
}

export function playVictoryFanfare() {
  tone(523.25, 523.25, 0.14, 'triangle', 0.1, 0);
  tone(659.25, 659.25, 0.14, 'triangle', 0.1, 0.1);
  tone(783.99, 783.99, 0.16, 'triangle', 0.1, 0.2);
  tone(1046.5, 1046.5, 0.32, 'triangle', 0.12, 0.3);
}
