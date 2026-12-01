// Pure browser Web Audio API 16-bit chiptune sound effects & cozy winter melody

class RetroAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.bgmPlaying = false;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
    if (this.muted) {
      this.stopBgm();
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  tone(freq, duration, type = "square", volume = 0.08, slideTo = null, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  noise(duration, volume = 0.07, filterFreq = 1200, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(filterFreq, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  playThrow(charged = false) {
    if (charged) {
      this.tone(360, 0.14, "sawtooth", 0.09, 130);
      this.noise(0.11, 0.08, 1600);
    } else {
      this.tone(480, 0.08, "triangle", 0.07, 220);
      this.noise(0.06, 0.05, 2200);
    }
  }

  playBuild() {
    this.tone(190, 0.06, "square", 0.07, 290);
    this.tone(320, 0.08, "triangle", 0.07, 460, 0.045);
  }

  playRefund() {
    this.tone(360, 0.07, "triangle", 0.06, 220);
  }

  playSnowHit() {
    this.noise(0.09, 0.09, 950);
    this.tone(240, 0.08, "square", 0.07, 110);
  }

  playEnemyKO() {
    this.noise(0.12, 0.09, 1300);
    this.tone(520, 0.07, "square", 0.07, 680);
    this.tone(720, 0.12, "square", 0.06, 980, 0.06);
  }

  playPlayerHit() {
    this.noise(0.16, 0.12, 650);
    this.tone(200, 0.18, "sawtooth", 0.1, 75);
  }

  playSpringTrap() {
    this.tone(180, 0.24, "sawtooth", 0.09, 640);
    this.tone(320, 0.16, "triangle", 0.08, 140, 0.08);
  }

  playCatapult() {
    this.tone(150, 0.15, "triangle", 0.1, 310);
    this.noise(0.1, 0.07, 700);
  }

  playPickup() {
    this.tone(587, 0.07, "square", 0.06, 587);
    this.tone(880, 0.12, "square", 0.06, 1046, 0.065);
  }

  playWaveStart(isBoss = false) {
    if (isBoss) {
      this.tone(146, 0.18, "sawtooth", 0.09, 130, 0);
      this.tone(130, 0.18, "sawtooth", 0.09, 110, 0.2);
      this.tone(110, 0.32, "sawtooth", 0.1, 82, 0.4);
    } else {
      this.tone(392, 0.08, "square", 0.06, 392, 0);
      this.tone(523, 0.08, "square", 0.06, 523, 0.09);
      this.tone(659, 0.16, "square", 0.07, 659, 0.18);
    }
  }

  playWaveClear() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, idx) => {
      this.tone(n, 0.12, "square", 0.06, n, idx * 0.09);
    });
  }

  playGameOver() {
    const notes = [392, 349, 311, 261];
    notes.forEach((n, idx) => {
      this.tone(n, 0.22, "sawtooth", 0.07, n * 0.92, idx * 0.17);
    });
  }

  startBgm() {
    if (this.muted || this.bgmPlaying) return;
    this.bgmPlaying = true;
    // Cheerful snowy NES-style arpeggio bass + bell motif (16 steps)
    const melody = [523, 0, 659, 587, 523, 0, 392, 0, 440, 523, 587, 659, 587, 0, 392, 0];
    const bass = [131, 131, 165, 165, 175, 175, 196, 196];
    this.bgmTimer = window.setInterval(() => {
      if (this.muted || !this.bgmPlaying) return;
      const m = melody[this.bgmStep % melody.length];
      const b = bass[Math.floor(this.bgmStep / 2) % bass.length];
      if (m > 0) {
        this.tone(m, 0.11, "triangle", 0.025);
      }
      if (this.bgmStep % 2 === 0) {
        this.tone(b, 0.16, "square", 0.015);
      }
      this.bgmStep += 1;
    }, 210);
  }

  stopBgm() {
    this.bgmPlaying = false;
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}

export const audio = new RetroAudio();
