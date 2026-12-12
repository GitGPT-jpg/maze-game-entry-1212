// Lantern Labyrinth — all sound is synthesised with WebAudio at runtime:
// soft footsteps, pentatonic gem chimes, a golden key, the Moon Gate
// unlocking, wraith stings and a quiet night-garden pad. No audio files.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.stepAlt = false;
    this.gemCombo = 0;
  }

  // Must be called from a user gesture at least once.
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(this.ctx.destination);
    this.startPad();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.linearRampToValueAtTime(muted ? 0 : 0.55, this.ctx.currentTime + 0.08);
  }

  tone({ freq = 440, end = null, dur = 0.2, type = 'sine', vol = 0.2, delay = 0, attack = 0.008 }) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (end) osc.frequency.exponentialRampToValueAtTime(Math.max(20, end), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.12, vol = 0.12, delay = 0, freq = 900, q = 0.8, end = null }) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, t0);
    if (end) filter.frequency.exponentialRampToValueAtTime(end, t0 + dur);
    filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
  }

  // A slow two-oscillator pad in A minor, kept very quiet under the game.
  startPad() {
    const gain = this.ctx.createGain();
    gain.gain.value = 0.035;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    for (const freq of [110, 164.81, 220.5]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.connect(filter);
      osc.start();
    }
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();
    filter.connect(gain).connect(this.master);
  }

  click() { this.tone({ freq: 660, end: 520, dur: 0.07, type: 'triangle', vol: 0.12 }); }

  step() {
    this.stepAlt = !this.stepAlt;
    this.noise({ dur: 0.055, vol: 0.045, freq: this.stepAlt ? 480 : 390, q: 1.4 });
  }

  dash() { this.noise({ dur: 0.22, vol: 0.1, freq: 500, end: 1800, q: 1.1 }); }

  gem() {
    const scale = [659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760];
    const note = scale[Math.min(this.gemCombo, scale.length - 1)];
    this.gemCombo++;
    this.tone({ freq: note, dur: 0.34, type: 'sine', vol: 0.16 });
    this.tone({ freq: note * 2, dur: 0.2, type: 'sine', vol: 0.05 });
  }

  key() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      this.tone({ freq: f, dur: 0.32, type: 'triangle', vol: 0.15, delay: i * 0.09 }));
  }

  unlockGate() {
    this.noise({ dur: 0.5, vol: 0.14, freq: 240, end: 90, q: 2 });
    this.tone({ freq: 196, end: 392, dur: 0.55, type: 'triangle', vol: 0.16, delay: 0.1 });
    this.tone({ freq: 587.33, dur: 0.6, type: 'sine', vol: 0.12, delay: 0.32 });
  }

  alert() {
    this.tone({ freq: 932.33, end: 698.46, dur: 0.22, type: 'sawtooth', vol: 0.055 });
    this.tone({ freq: 466.16, end: 349.23, dur: 0.3, type: 'sawtooth', vol: 0.05, delay: 0.05 });
  }

  hurt() {
    this.tone({ freq: 330, end: 110, dur: 0.38, type: 'square', vol: 0.1 });
    this.noise({ dur: 0.25, vol: 0.12, freq: 300, end: 120 });
  }

  levelClear() {
    [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) =>
      this.tone({ freq: f, dur: 0.5, type: 'triangle', vol: 0.15, delay: i * 0.11 }));
  }

  victory() {
    [392, 523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.51].forEach((f, i) =>
      this.tone({ freq: f, dur: 0.65, type: 'triangle', vol: 0.15, delay: i * 0.14 }));
    this.tone({ freq: 261.63, dur: 1.6, type: 'sine', vol: 0.1, delay: 0.2 });
  }

  gameOver() {
    [392, 349.23, 311.13, 261.63].forEach((f, i) =>
      this.tone({ freq: f, dur: 0.55, type: 'triangle', vol: 0.14, delay: i * 0.2 }));
  }
}
