/**
 * Pure Web Audio API sound synthesizer for Pingu-Gambler ("Iceberg Lounge").
 * Zero external audio assets — all SFX, footsteps, polar wind, and mellow arctic lounge jazz chords
 * are synthesized procedurally.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private ambienceGain: GainNode | null = null;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private ambienceActive = false;
  private loungeTimer: number | null = null;
  private chordStep = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && !this.ambienceActive && !this.muted) {
      this.startAmbience();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) {
      this.stopAmbience();
    } else {
      this.ensureContext();
      this.startAmbience();
    }
    return this.muted;
  }

  /** Subtle polar wind + mellow procedural arctic lounge jazz chords */
  public startAmbience(): void {
    if (this.muted || this.ambienceActive) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const bufferSize = ctx.sampleRate * 4;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        output[i] = (lastOut + 0.025 * white) / 1.025;
        lastOut = output[i];
        output[i] *= 2.2;
      }

      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 300;
      filter.Q.value = 1.9;

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.11;
      lfoGain.gain.value = 95;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.02, ctx.currentTime + 1.5);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start();

      this.ambienceSource = noise;
      this.ambienceGain = gain;
      this.ambienceActive = true;

      this.startLoungeJazzLoop();
    } catch {
      // Ignore audio init errors
    }
  }

  private startLoungeJazzLoop(): void {
    if (this.loungeTimer !== null) return;
    // Mellow midnight jazz progression: Dm9 -> G13 -> Cmaj9 -> A7alt
    const chords = [
      [146.83, 220.0, 261.63, 329.63, 349.23],
      [196.0, 246.94, 329.63, 349.23, 440.0],
      [130.81, 196.0, 246.94, 293.66, 329.63],
      [110.0, 196.0, 246.94, 277.18, 329.63],
    ];

    const playChord = () => {
      if (this.muted || !this.ambienceActive) return;
      const ctx = this.ensureContext();
      if (!ctx) return;

      const chord = chords[this.chordStep % chords.length];
      this.chordStep++;

      const now = ctx.currentTime;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 780;
      lp.connect(ctx.destination);

      chord.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        const t = now + idx * 0.045;
        osc.frequency.setValueAtTime(freq, t);

        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(idx === 0 ? 0.016 : 0.009, t + 0.35);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 4.3);

        osc.connect(gain);
        gain.connect(lp);
        osc.start(t);
        osc.stop(t + 4.4);
      });
    };

    playChord();
    this.loungeTimer = window.setInterval(playChord, 4400);
  }

  public stopAmbience(): void {
    if (this.loungeTimer !== null) {
      window.clearInterval(this.loungeTimer);
      this.loungeTimer = null;
    }
    if (!this.ambienceActive) return;
    try {
      if (this.ambienceGain && this.ctx) {
        this.ambienceGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.15);
      }
      if (this.ambienceSource) {
        const src = this.ambienceSource;
        setTimeout(() => {
          try {
            src.stop();
          } catch {
            // Already stopped
          }
        }, 300);
      }
    } catch {
      // Ignore
    }
    this.ambienceSource = null;
    this.ambienceGain = null;
    this.ambienceActive = false;
  }

  /** Soft penguin footstep on polished ice/marble floor */
  public playFootstep(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const baseFreq = 125 + Math.random() * 35;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.045);

    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.05);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  /** Crisp linen card flick/slide on felt */
  public playCardDeal(delayOffset = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delayOffset;
    const duration = 0.085;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.pow(1 - i / bufferSize, 2.2);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.frequency.exponentialRampToValueAtTime(900, now + duration);
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  /** Ceramic/ice poker chip clink */
  public playChipBet(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freqs = [2650, 3920, 5180];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      const t = now + idx * 0.018;
      osc.frequency.setValueAtTime(f + Math.random() * 140, t);
      gain.gain.setValueAtTime(0.075 / (idx + 1), t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.09);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.095);
    });
  }

  /** Soft double wooden knock on the table for Check */
  public playCheck(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    [0, 0.11].forEach((offset) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(175, t);
      osc.frequency.exponentialRampToValueAtTime(72, t + 0.065);

      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.075);
    });
  }

  /** Soft muted whoosh for Fold */
  public playFold(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = 0.16;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.sin((i / bufferSize) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  /** Crystalline warm lounge chord on win */
  public playWin(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66];
    notes.forEach((freq, i) => {
      const t = now + i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.085, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.55);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.58);
    });
  }

  /** Subtle icy shimmer for showdown reveal */
  public playShowdown(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [440, 554.37, 659.25];
    notes.forEach((freq, i) => {
      const t = now + i * 0.05;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.05, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.35);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  /** Mechanical ratchet & spring release when pulling the slot lever */
  public playLeverPull(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Ratchet clicks
    [0, 0.055, 0.11, 0.17].forEach((offset, idx) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(360 + idx * 80, t);
      osc.frequency.exponentialRampToValueAtTime(140, t + 0.04);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.05);
    });
  }

  /** Soft rhythmic reel spin click */
  public playReelTick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(920 + Math.random() * 140, now);
    gain.gain.setValueAtTime(0.022, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.022);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.025);
  }

  /** Firm mechanical thud when a 3D slot reel locks into place */
  public playReelStop(reelIndex: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const startFreq = 165 + reelIndex * 28;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.09);

    gain.gain.setValueAtTime(0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  /** Escalating crystalline slot win melody */
  public playSlotWin(tier: 'small' | 'big' | 'jackpot'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes =
      tier === 'jackpot'
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093.0]
        : tier === 'big'
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : [523.25, 659.25, 783.99];

    notes.forEach((freq, i) => {
      const t = now + i * (tier === 'jackpot' ? 0.075 : 0.085);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tier === 'jackpot' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(tier === 'jackpot' ? 0.11 : 0.08, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.45);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  /** Metallic cascading coins clattering into the payout tray */
  public playCoinClatter(count = 6): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    for (let i = 0; i < count; i++) {
      const t = now + i * 0.068 + Math.random() * 0.02;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(3200 + Math.random() * 1400, t);
      gain.gain.setValueAtTime(0.05, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.085);
    }
  }

  /** Crisp ivory ball click against brass roulette wheel pockets */
  public playBallTick(intensity = 0.7): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1950 + Math.random() * 280, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.025);

    const vol = Math.max(0.015, Math.min(0.12, intensity * 0.095));
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.03);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  /** Soft subtle reverse-clink when removing/clearing chips */
  public playChipRemove(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1850, now);
    osc.frequency.exponentialRampToValueAtTime(1120, now + 0.06);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.065);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  /** Soft glassy release pop when dropping a Plinko ice-pearl */
  public playPlinkoDrop(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.06);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.07);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  /** Crystalline peg clack whose pitch subtly ascends down the Plinko rows */
  public playPlinkoPeg(row: number, totalRows: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const ratio = row / Math.max(1, totalRows - 1);
    const freq = 660 + ratio * 720 + (Math.random() - 0.5) * 35;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + 0.045);

    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.05);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  private lastScratchGrainAt = 0;

  /** Thermal ticket print & crisp paper slide when buying a Glacial Scratch ticket */
  public playTicketBuy(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Quick crisp paper feed zip
    const dur = 0.14;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const t = i / bufferSize;
      const env = Math.sin(t * Math.PI) * (0.65 + 0.35 * Math.sin(t * Math.PI * 12));
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2100, now);
    filter.frequency.exponentialRampToValueAtTime(3400, now + dur);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);

    // Bright confirmation chime
    [659.25, 987.77].forEach((freq, idx) => {
      const t = now + 0.07 + idx * 0.055;
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      og.gain.setValueAtTime(0.001, t);
      og.gain.linearRampToValueAtTime(0.065, t + 0.015);
      og.gain.exponentialRampToValueAtTime(0.0008, t + 0.2);
      osc.connect(og);
      og.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  /**
   * Soft, textured metallic/frost scraping grain (filtered white noise).
   * Throttled internally so continuous dragging produces a smooth realistic scratch texture.
   */
  public playScratchGrain(intensity = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const nowMs = performance.now();
    if (nowMs - this.lastScratchGrainAt < 42) return;
    this.lastScratchGrainAt = nowMs;

    const now = ctx.currentTime;
    const dur = 0.068;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.sin((i / bufferSize) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(2200 + Math.random() * 1100, now);
    bandpass.Q.value = 1.9;

    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 1100;

    const clamped = Math.max(0.35, Math.min(1.2, intensity));
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.075 * clamped, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(bandpass);
    bandpass.connect(highpass);
    highpass.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  /** Scaled Glacial Scratch victory chord/fanfare */
  public playScratchWin(tier: 'small' | 'big' | 'jackpot'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes =
      tier === 'jackpot'
        ? [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0, 2637.02]
        : tier === 'big'
        ? [523.25, 659.25, 783.99, 987.77, 1318.51, 1567.98]
        : [523.25, 659.25, 783.99, 1046.5];

    const step = tier === 'jackpot' ? 0.065 : tier === 'big' ? 0.075 : 0.08;
    notes.forEach((freq, i) => {
      const t = now + i * step;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tier === 'small' ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(
        tier === 'jackpot' ? 0.11 : tier === 'big' ? 0.09 : 0.07,
        t + 0.02
      );
      gain.gain.exponentialRampToValueAtTime(0.0008, t + (tier === 'jackpot' ? 0.65 : 0.48));

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.7);
    });

    if (tier === 'jackpot') {
      this.playCoinClatter(10);
    } else if (tier === 'big') {
      this.playCoinClatter(5);
    }
  }

  /** Soft sympathetic descending two-note sigh on a non-winning scratch ticket */
  public playScratchLose(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    [392.0, 329.63].forEach((freq, idx) => {
      const t = now + idx * 0.12;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.92, t + 0.18);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.055, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  /** Bubbly aquatic impulse + ascending pitch chime per safe lane in Glacial Fish Run */
  public playFishSwim(step: number, totalSteps = 10): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const ratio = Math.max(0, Math.min(1, step / Math.max(1, totalSteps)));

    // 1. Short bubble pop burst
    [0, 0.045, 0.095].forEach((offset, idx) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const base = 310 + idx * 95 + ratio * 180;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.65, t + 0.055);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.065, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.065);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.07);
    });

    // 2. Ascending glassy multiplier ping
    const noteFreq = 440 * Math.pow(2, (step * 1.5) / 12);
    const chime = ctx.createOscillator();
    const chimeGain = ctx.createGain();
    chime.type = 'triangle';
    chime.frequency.setValueAtTime(noteFreq, now + 0.07);
    chimeGain.gain.setValueAtTime(0.001, now + 0.07);
    chimeGain.gain.linearRampToValueAtTime(0.085, now + 0.09);
    chimeGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.32);
    chime.connect(chimeGain);
    chimeGain.connect(ctx.destination);
    chime.start(now + 0.07);
    chime.stop(now + 0.34);
  }

  /** Dramatic splash + heavy low-end predator chomp when the big fish eats the player's fish */
  public playFishPredatorChomp(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Water splash noise burst
    const dur = 0.28;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.pow(1 - i / bufferSize, 1.5);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400, now);
    bp.frequency.exponentialRampToValueAtTime(340, now + dur);
    bp.Q.value = 0.9;

    const splashGain = ctx.createGain();
    splashGain.gain.setValueAtTime(0.24, now);
    splashGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(bp);
    bp.connect(splashGain);
    splashGain.connect(ctx.destination);
    noise.start(now);

    // 2. Heavy jaw snap / low sub chomp
    const chompTime = now + 0.14;
    const jaw = ctx.createOscillator();
    const jawGain = ctx.createGain();
    jaw.type = 'sawtooth';
    jaw.frequency.setValueAtTime(155, chompTime);
    jaw.frequency.exponentialRampToValueAtTime(38, chompTime + 0.22);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, chompTime);
    lp.frequency.exponentialRampToValueAtTime(110, chompTime + 0.22);

    jawGain.gain.setValueAtTime(0.001, chompTime);
    jawGain.gain.linearRampToValueAtTime(0.28, chompTime + 0.015);
    jawGain.gain.exponentialRampToValueAtTime(0.0008, chompTime + 0.26);

    jaw.connect(lp);
    lp.connect(jawGain);
    jawGain.connect(ctx.destination);
    jaw.start(chompTime);
    jaw.stop(chompTime + 0.28);
  }

  /** Clean triumphant aquatic cash-out chord */
  public playFishCashOut(multiplier: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const isHigh = multiplier >= 3.0;
    const notes = isHigh
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98]
      : [523.25, 659.25, 783.99, 1046.5];

    notes.forEach((freq, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isHigh ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(isHigh ? 0.1 : 0.08, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.5);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.54);
    });

    if (isHigh) {
      this.playCoinClatter(6);
    }
  }

  /** Crisp putter strike + soft icy roll glide for Glacial Golf */
  public playGolfPutt(power = 0.5): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const p = Math.max(0.15, Math.min(1, power));

    // 1. Putter head strike (wood/metal click)
    const click = ctx.createOscillator();
    const clickGain = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(520 + p * 260, now);
    click.frequency.exponentialRampToValueAtTime(165, now + 0.055);

    clickGain.gain.setValueAtTime(0.001, now);
    clickGain.gain.linearRampToValueAtTime(0.13 + p * 0.06, now + 0.005);
    clickGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.065);

    click.connect(clickGain);
    clickGain.connect(ctx.destination);
    click.start(now);
    click.stop(now + 0.07);

    // 2. Soft frosted green rolling hiss
    const dur = 0.45 + p * 0.35;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const t = i / bufferSize;
      const env = Math.sin(Math.min(1, t * 5) * (Math.PI / 2)) * Math.pow(1 - t, 1.4);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(920 + p * 380, now + 0.03);
    bp.frequency.exponentialRampToValueAtTime(360, now + dur);
    bp.Q.value = 1.6;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.045, now + 0.03);
    nGain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now + 0.03);
  }

  /** Satisfying hollow cup rattle when the golf ball drops into the hole */
  public playGolfCupDrop(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const taps = [
      { delay: 0, freq: 380, vol: 0.14 },
      { delay: 0.065, freq: 520, vol: 0.11 },
      { delay: 0.125, freq: 310, vol: 0.09 },
    ];
    for (const tap of taps) {
      const t = now + tap.delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(tap.freq, t);
      osc.frequency.exponentialRampToValueAtTime(tap.freq * 0.55, t + 0.07);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(tap.vol, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.085);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.09);
    }
  }

  /** Fast aerodynamic whistle/whoosh when launching a 3D dart */
  public playDartThrow(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const dur = 0.22;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const t = i / bufferSize;
      const env = Math.sin(t * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1900, now);
    bp.frequency.exponentialRampToValueAtTime(680, now + dur);
    bp.Q.value = 2.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    noise.connect(bp);
    bp.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  /** Dry board thud when a dart sticks cleanly into the target */
  public playDartImpact(isScoringHit: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isScoringHit ? 240 : 155, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.075);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isScoringHit ? 0.19 : 0.13, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.085);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /** Musical chord proportional to the precision multiplier (0x..15x) */
  public playPrecisionResult(multiplier: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (multiplier <= 0) {
      [277.18, 207.65].forEach((freq, idx) => {
        const t = now + idx * 0.09;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.92, t + 0.16);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.06, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.19);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.21);
      });
      return;
    }

    let notes: number[];
    let coinCount = 0;
    if (multiplier >= 15) {
      notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
      coinCount = 9;
    } else if (multiplier >= 5) {
      notes = [523.25, 659.25, 783.99, 1046.5];
      coinCount = 5;
    } else if (multiplier >= 2.5) {
      notes = [440.0, 554.37, 659.25, 880.0];
      coinCount = 3;
    } else if (multiplier >= 1.2) {
      notes = [440.0, 554.37, 659.25];
      coinCount = 0;
    } else {
      notes = [392.0, 493.88];
      coinCount = 0;
    }

    notes.forEach((freq, idx) => {
      const t = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = multiplier >= 2.5 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(multiplier >= 15 ? 0.11 : 0.08, t + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.44);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.46);
    });

    if (coinCount > 0) {
      this.playCoinClatter(coinCount);
    }
  }

  /** Subtle crisp mechanical tick for Glacial Dice slider & rolling readout */
  public playDiceSliderTick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1250 + Math.random() * 140, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.025);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.04, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.028);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.032);
  }

  /** Crisp whoosh-snap when launching the 3D Glacial Die */
  public playDiceLaunch(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  /** Tactile frosted-crystal bounce thud on the Glacial Dice felt mat */
  public playDiceBounce(intensity = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const amp = Math.max(0.2, Math.min(1, intensity));

    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(165 + amp * 55, now);
    thump.frequency.exponentialRampToValueAtTime(52, now + 0.085);

    thumpGain.gain.setValueAtTime(0.001, now);
    thumpGain.gain.linearRampToValueAtTime(0.14 * amp, now + 0.008);
    thumpGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.095);

    thump.connect(thumpGain);
    thumpGain.connect(ctx.destination);
    thump.start(now);
    thump.stop(now + 0.1);
  }

  /** Glacial Dice win/loss resolution chord */
  public playDiceResult(won: boolean, tier: 'small' | 'big' | 'jackpot' = 'small'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (won) {
      const notes =
        tier === 'jackpot'
          ? [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98]
          : tier === 'big'
          ? [523.25, 659.25, 783.99, 1046.5]
          : [440.0, 554.37, 659.25];

      notes.forEach((freq, idx) => {
        const t = now + idx * 0.048;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = tier === 'small' ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, t);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(tier === 'jackpot' ? 0.1 : 0.075, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.42);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.45);
      });

      if (tier !== 'small') {
        this.playCoinClatter(tier === 'jackpot' ? 8 : 4);
      }
    } else {
      [293.66, 220.0].forEach((freq, idx) => {
        const t = now + idx * 0.095;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.92, t + 0.16);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.06, t + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.2);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.22);
      });
    }
  }

  /** Crisp glacial ice tile click when selecting a block in Glacial Mines */
  public playMinesIceClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1680 + Math.random() * 180, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.045);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /** Ascending crystalline ding for each safe gem revealed in Glacial Mines */
  public playMinesSafeDing(revealedCount: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const semitones = Math.min(20, Math.max(0, revealedCount - 1));
    const baseFreq = 523.25 * Math.pow(2, semitones / 12);

    [1, 1.5].forEach((mult, idx) => {
      const t = now + idx * 0.032;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(baseFreq * mult, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.11 : 0.055, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  /** Deep sub boom + icy shard burst when detonating a hidden mine */
  public playMinesExplosion(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(140, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.42);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);
    lp.frequency.exponentialRampToValueAtTime(85, now + 0.42);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.28, now + 0.015);
    subGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.46);

    sub.connect(lp);
    lp.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.48);

    const dur = 0.34;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.pow(1 - i / bufferSize, 1.8);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1200, now);
    bp.frequency.exponentialRampToValueAtTime(280, now + dur);
    bp.Q.value = 0.85;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.22, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
  }

  /** Clean triumphant chord on Glacial Mines Cash Out */
  public playMinesCashOut(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    chord.forEach((freq, idx) => {
      const t = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx < 3 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.016);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.52);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.55);
    });

    this.playCoinClatter(5);
  }

  /** Smooth ascending aquatic sonar/bubble pulse synchronized with Dolphin Crash multiplier */
  public playDolphinPulse(multiplier: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const clampedMult = Math.max(1, Math.min(25, multiplier));
    const logProgress = Math.log2(clampedMult) / Math.log2(25); // 0..1
    const baseFreq = 260 + logProgress * 660;

    // Gentle aquatic bubble pop
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq * 0.88, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.24, now + 0.085);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055 + logProgress * 0.025, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.13);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);

    // Subtle crystalline overtone at higher multipliers (>= 2.0x)
    if (clampedMult >= 2.0) {
      const shimmer = ctx.createOscillator();
      const sGain = ctx.createGain();
      shimmer.type = 'triangle';
      shimmer.frequency.setValueAtTime(baseFreq * 1.5, now + 0.015);
      sGain.gain.setValueAtTime(0.001, now + 0.015);
      sGain.gain.linearRampToValueAtTime(0.028, now + 0.03);
      sGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
      shimmer.connect(sGain);
      sGain.connect(ctx.destination);
      shimmer.start(now + 0.015);
      shimmer.stop(now + 0.17);
    }
  }

  /** Clean, satisfying cash-register chime + bright harmonic chord on Dolphin Cash Out */
  public playDolphinCashOut(multiplier: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const isBig = multiplier >= 3.0;
    const isMega = multiplier >= 8.0;

    // Crisp metallic register bell
    const bell = ctx.createOscillator();
    const bellGain = ctx.createGain();
    bell.type = 'sine';
    bell.frequency.setValueAtTime(isMega ? 2093 : 1760, now);
    bellGain.gain.setValueAtTime(0.001, now);
    bellGain.gain.linearRampToValueAtTime(0.095, now + 0.008);
    bellGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);
    bell.connect(bellGain);
    bellGain.connect(ctx.destination);
    bell.start(now);
    bell.stop(now + 0.3);

    // Uplifting harmonic chord
    const notes = isMega
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98]
      : isBig
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
      : [523.25, 659.25, 783.99, 1046.5];

    notes.forEach((freq, idx) => {
      const t = now + 0.03 + idx * 0.042;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.085, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.48);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.5);
    });

    this.playCoinClatter(isMega ? 8 : isBig ? 5 : 3);
  }

  /** Deep splash + abyssal downward sweep when the dolphin crashes / dives away */
  public playDolphinCrash(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Deep descending sub-bass dive
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(195, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.48);

    const subFilter = ctx.createBiquadFilter();
    subFilter.type = 'lowpass';
    subFilter.frequency.setValueAtTime(480, now);
    subFilter.frequency.exponentialRampToValueAtTime(110, now + 0.48);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.16, now + 0.025);
    subGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.52);

    sub.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.55);

    // 2. Filtered white-noise water splash burst
    const dur = 0.52;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const t = i / bufferSize;
      const env = Math.pow(1 - t, 1.45) * (0.65 + 0.35 * Math.sin(t * 28));
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1650, now);
    bp.frequency.exponentialRampToValueAtTime(280, now + dur);
    bp.Q.value = 1.1;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.24, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
  }

  /** Subtle shimmering rising hum as a Glacial Box levitates and trembles */
  public playBoxLevitate(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.24);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.26);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.27);
  }

  /** Crisp latch pop and airy flip as the 3D box lid swings open */
  public playBoxOpen(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const pop = ctx.createOscillator();
    const popGain = ctx.createGain();
    pop.type = 'triangle';
    pop.frequency.setValueAtTime(420, now);
    pop.frequency.exponentialRampToValueAtTime(760, now + 0.065);

    popGain.gain.setValueAtTime(0.001, now);
    popGain.gain.linearRampToValueAtTime(0.11, now + 0.008);
    popGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.08);

    pop.connect(popGain);
    popGain.connect(ctx.destination);
    pop.start(now);
    pop.stop(now + 0.085);
  }

  /** Ascending crystalline prize ding for Glacial Boxes (scales pitch with combo) */
  public playBoxPrizeDing(openedCount: number, isCleared = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const semitone = Math.min(14, Math.max(0, (openedCount - 1) * 1.5));
    const baseFreq = 523.25 * Math.pow(2, semitone / 12);
    const notes = isCleared
      ? [baseFreq, baseFreq * 1.25, baseFreq * 1.5, baseFreq * 2, baseFreq * 2.5]
      : [baseFreq, baseFreq * 1.25, baseFreq * 1.5];

    notes.forEach((freq, idx) => {
      const t = now + idx * 0.05;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isCleared ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(isCleared ? 0.1 : 0.08, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + (isCleared ? 0.52 : 0.34));

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.55);
    });

    if (isCleared) {
      this.playCoinClatter(8);
    }
  }

  /** Dry low-end thud + cold frost hiss when opening a trap box */
  public playBoxTrapBust(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Dry low thud
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'sawtooth';
    thud.frequency.setValueAtTime(165, now);
    thud.frequency.exponentialRampToValueAtTime(42, now + 0.24);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);
    lp.frequency.exponentialRampToValueAtTime(95, now + 0.24);

    thudGain.gain.setValueAtTime(0.001, now);
    thudGain.gain.linearRampToValueAtTime(0.24, now + 0.012);
    thudGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);

    thud.connect(lp);
    lp.connect(thudGain);
    thudGain.connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.3);

    // 2. Cold frost hiss
    const dur = 0.26;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.pow(1 - i / bufferSize, 1.8);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.11, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
  }

  /** Warm triumphant chord when cashing out in Glacial Boxes */
  public playBoxCashOut(multiplier: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const isBig = multiplier >= 2.5;
    const notes = isBig
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98]
      : [523.25, 659.25, 783.99, 1046.5];

    notes.forEach((freq, idx) => {
      const t = now + idx * 0.05;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isBig ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(isBig ? 0.105 : 0.085, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.52);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.56);
    });

    if (isBig) {
      this.playCoinClatter(6);
    }
  }

  /** Crisp icy step/tap when selecting a slab on La Torre del Oso Polar */
  public playTowerIceStep(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1180 + Math.random() * 140, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.055);

    gain.gain.setValueAtTime(0.095, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.06);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  /** Ascending crystalline ding as the player climbs each safe floor of Polar Bear Tower */
  public playTowerFloorDing(climbedFloors: number, totalFloors = 9): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const semitones = Math.min(18, Math.max(0, climbedFloors - 1) * 2);
    const rootFreq = 440 * Math.pow(2, semitones / 12);
    const harmonics = [rootFreq, rootFreq * 1.5];

    harmonics.forEach((freq, idx) => {
      const t = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      const peak = idx === 0 ? 0.095 : 0.055;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.32 + (climbedFloors / totalFloors) * 0.14);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.5);
    });
  }

  /** Ice crack + deep guttural polar bear roar when stepping on a trap tile */
  public playTowerBearRoar(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Sharp ice slab fracture crack
    const crackDur = 0.16;
    const crackBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * crackDur), ctx.sampleRate);
    const crackData = crackBuf.getChannelData(0);
    for (let i = 0; i < crackData.length; i++) {
      const env = Math.pow(1 - i / crackData.length, 2.2);
      crackData[i] = (Math.random() * 2 - 1) * env;
    }
    const crackSrc = ctx.createBufferSource();
    crackSrc.buffer = crackBuf;

    const crackFilter = ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime(2400, now);
    crackFilter.frequency.exponentialRampToValueAtTime(520, now + crackDur);
    crackFilter.Q.value = 1.3;

    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(0.22, now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + crackDur);

    crackSrc.connect(crackFilter);
    crackFilter.connect(crackGain);
    crackGain.connect(ctx.destination);
    crackSrc.start(now);

    // 2. Deep sawtooth polar bear roar with growl LFO modulation
    const roarStart = now + 0.04;
    const roarDur = 0.62;
    const roarOsc = ctx.createOscillator();
    roarOsc.type = 'sawtooth';
    roarOsc.frequency.setValueAtTime(145, roarStart);
    roarOsc.frequency.exponentialRampToValueAtTime(64, roarStart + roarDur);

    const growlLfo = ctx.createOscillator();
    const growlDepth = ctx.createGain();
    growlLfo.frequency.value = 26;
    growlDepth.gain.value = 18;
    growlLfo.connect(growlDepth);
    growlDepth.connect(roarOsc.frequency);

    const roarFilter = ctx.createBiquadFilter();
    roarFilter.type = 'lowpass';
    roarFilter.frequency.setValueAtTime(520, roarStart);
    roarFilter.frequency.exponentialRampToValueAtTime(160, roarStart + roarDur);
    roarFilter.Q.value = 2.4;

    const roarGain = ctx.createGain();
    roarGain.gain.setValueAtTime(0.001, roarStart);
    roarGain.gain.linearRampToValueAtTime(0.22, roarStart + 0.08);
    roarGain.gain.exponentialRampToValueAtTime(0.0008, roarStart + roarDur);

    roarOsc.connect(roarFilter);
    roarFilter.connect(roarGain);
    roarGain.connect(ctx.destination);
    roarOsc.start(roarStart);
    growlLfo.start(roarStart);
    roarOsc.stop(roarStart + roarDur + 0.02);
    growlLfo.stop(roarStart + roarDur + 0.02);

    // 3. Sub-bass paw slam thud
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(110, now + 0.02);
    thud.frequency.exponentialRampToValueAtTime(34, now + 0.28);
    thudGain.gain.setValueAtTime(0.26, now + 0.02);
    thudGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.3);
    thud.connect(thudGain);
    thudGain.connect(ctx.destination);
    thud.start(now + 0.02);
    thud.stop(now + 0.32);
  }

  /** Bright chord on Cash Out or celebratory fanfare on crowning the Polar Bear Tower summit */
  public playTowerCashOut(multiplier: number, isSummit = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const isBig = isSummit || multiplier >= 4.0;
    const notes = isSummit
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0]
      : isBig
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
      : [523.25, 659.25, 783.99, 1046.5];

    const step = isSummit ? 0.055 : 0.05;
    notes.forEach((freq, idx) => {
      const t = now + idx * step;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isBig ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(isSummit ? 0.115 : 0.09, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + (isSummit ? 0.65 : 0.48));

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.7);
    });

    if (isSummit) {
      this.playCoinClatter(10);
    } else if (isBig) {
      this.playCoinClatter(5);
    }
  }
}
