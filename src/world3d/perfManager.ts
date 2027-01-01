import * as THREE from 'three';

export type QualityPreset = 'auto' | 'high' | 'medium' | 'low';
export type EffectiveTier = 'high' | 'medium' | 'low';

export interface PerformanceSettings {
  pixelRatio: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  shadowUpdateInterval: number; // 1 = every frame, 2 = every 2nd frame, 0 = off
  reducedBackdropBlur: boolean;
}

const TIER_CONFIG: Record<EffectiveTier, Omit<PerformanceSettings, 'pixelRatio'> & { maxDpr: number }> = {
  high: {
    maxDpr: 1.25,
    shadowsEnabled: false,
    shadowMapSize: 512,
    shadowUpdateInterval: 0,
    reducedBackdropBlur: true,
  },
  medium: {
    maxDpr: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 512,
    shadowUpdateInterval: 0,
    reducedBackdropBlur: true,
  },
  low: {
    maxDpr: 0.75,
    shadowsEnabled: false,
    shadowMapSize: 512,
    shadowUpdateInterval: 0,
    reducedBackdropBlur: true,
  },
};

const STORAGE_KEY = 'pingu_gambler_quality_preset';

/**
 * Monitors real-time frame pacing and dynamically adjusts rendering resolution,
 * shadow update cadence, and expensive CSS backdrop filters on low-end hardware
 * while keeping full visual fidelity on capable PCs.
 */
export class PerformanceManager {
  private preset: QualityPreset = 'auto';
  private effectiveTier: EffectiveTier = 'high';
  private autoDprScale = 1.0;

  // Rolling FPS tracker (1-second windows)
  private frameCount = 0;
  private accumTime = 0;
  private currentFps = 60;
  private lowFpsStreak = 0;
  private highFpsStreak = 0;
  private warmupFrames = 90; // Skip initial shader compilation frames

  private readonly onSettingsChange: (settings: PerformanceSettings, tier: EffectiveTier) => void;

  constructor(onSettingsChange: (settings: PerformanceSettings, tier: EffectiveTier) => void) {
    this.onSettingsChange = onSettingsChange;

    try {
      const saved = localStorage.getItem(STORAGE_KEY) as QualityPreset | null;
      if (saved === 'auto' || saved === 'high' || saved === 'medium' || saved === 'low') {
        this.preset = saved;
      }
    } catch {
      // Ignore storage errors in private mode
    }

    // Default to 'medium' (1.0x DPR max, zero shadows/blur) in 'auto' mode for minimal resource usage
    if (this.preset === 'auto') {
      const cores = navigator.hardwareConcurrency || 4;
      const isCoarsePointer =
        typeof window !== 'undefined' &&
        (window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
      this.effectiveTier = cores <= 2 || isCoarsePointer ? 'low' : 'medium';
    } else {
      this.effectiveTier = this.preset;
    }

    this.applyCurrentSettings();
  }

  public getPreset(): QualityPreset {
    return this.preset;
  }

  public getEffectiveTier(): EffectiveTier {
    return this.effectiveTier;
  }

  public getFps(): number {
    return this.currentFps;
  }

  public setPreset(next: QualityPreset): void {
    this.preset = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore
    }

    this.lowFpsStreak = 0;
    this.highFpsStreak = 0;
    this.autoDprScale = 1.0;

    if (next === 'auto') {
      this.effectiveTier = 'medium';
      this.warmupFrames = 45;
    } else {
      this.effectiveTier = next;
    }

    this.applyCurrentSettings();
  }

  public cyclePreset(): QualityPreset {
    const order: QualityPreset[] = ['auto', 'high', 'medium', 'low'];
    const idx = order.indexOf(this.preset);
    const next = order[(idx + 1) % order.length];
    this.setPreset(next);
    return next;
  }

  public getSettings(): PerformanceSettings {
    const cfg = TIER_CONFIG[this.effectiveTier];
    const nativeDpr = window.devicePixelRatio || 1;
    const baseDpr = Math.min(nativeDpr, cfg.maxDpr);
    const pixelRatio =
      this.preset === 'auto'
        ? Math.max(0.75, Math.min(cfg.maxDpr, baseDpr * this.autoDprScale))
        : baseDpr;

    return {
      pixelRatio,
      shadowsEnabled: cfg.shadowsEnabled,
      shadowMapSize: cfg.shadowMapSize,
      shadowUpdateInterval: cfg.shadowUpdateInterval,
      reducedBackdropBlur: cfg.reducedBackdropBlur,
    };
  }

  /** Called once per animation frame with raw frame delta (in seconds). */
  public recordFrame(rawDt: number): void {
    if (rawDt <= 0 || rawDt > 0.5) return; // Ignore tab-switch spikes

    if (this.warmupFrames > 0) {
      this.warmupFrames--;
      return;
    }

    this.frameCount++;
    this.accumTime += rawDt;

    if (this.accumTime < 1.0) return;

    this.currentFps = Math.round(this.frameCount / this.accumTime);
    this.frameCount = 0;
    this.accumTime = 0;

    if (this.preset !== 'auto') return;

    if (this.currentFps < 44) {
      this.lowFpsStreak++;
      this.highFpsStreak = 0;

      if (this.lowFpsStreak >= 2) {
        this.lowFpsStreak = 0;
        this.stepDownAutoQuality();
      }
    } else if (this.currentFps >= 56) {
      this.highFpsStreak++;
      this.lowFpsStreak = 0;

      if (this.highFpsStreak >= 6) {
        this.highFpsStreak = 0;
        this.stepUpAutoQuality();
      }
    } else {
      this.lowFpsStreak = 0;
      this.highFpsStreak = 0;
    }
  }

  private stepDownAutoQuality(): void {
    if (this.autoDprScale > 0.85) {
      this.autoDprScale = Math.max(0.78, this.autoDprScale - 0.15);
      this.applyCurrentSettings();
      return;
    }
    if (this.effectiveTier === 'high') {
      this.effectiveTier = 'medium';
      this.autoDprScale = 1.0;
      this.applyCurrentSettings();
    } else if (this.effectiveTier === 'medium') {
      this.effectiveTier = 'low';
      this.autoDprScale = 1.0;
      this.applyCurrentSettings();
    }
  }

  private stepUpAutoQuality(): void {
    if (this.autoDprScale < 1.0) {
      this.autoDprScale = Math.min(1.0, this.autoDprScale + 0.1);
      this.applyCurrentSettings();
      return;
    }
    if (this.effectiveTier === 'low') {
      this.effectiveTier = 'medium';
      this.applyCurrentSettings();
    } else if (this.effectiveTier === 'medium') {
      this.effectiveTier = 'high';
      this.applyCurrentSettings();
    }
  }

  public applyToRenderer(
    renderer: THREE.WebGLRenderer,
    spotLight?: THREE.SpotLight
  ): PerformanceSettings {
    const settings = this.getSettings();
    renderer.setPixelRatio(settings.pixelRatio);
    renderer.shadowMap.enabled = settings.shadowsEnabled;

    if (spotLight && spotLight.shadow) {
      if (spotLight.shadow.mapSize.width !== settings.shadowMapSize) {
        spotLight.shadow.mapSize.set(settings.shadowMapSize, settings.shadowMapSize);
        if (spotLight.shadow.map) {
          spotLight.shadow.map.dispose();
          spotLight.shadow.map = null;
        }
      }
    }

    document.body.classList.toggle('perf-reduced-blur', settings.reducedBackdropBlur);
    return settings;
  }

  private applyCurrentSettings(): void {
    const settings = this.getSettings();
    document.body.classList.toggle('perf-reduced-blur', settings.reducedBackdropBlur);
    this.onSettingsChange(settings, this.effectiveTier);
  }
}
