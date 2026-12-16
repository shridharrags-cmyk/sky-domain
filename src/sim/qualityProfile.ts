import type { EffectiveQuality, QualityTier } from './types';

export interface ResolvedQualitySettings {
  effective: EffectiveQuality;
  maxPixelRatio: number;
  minPixelRatio: number;
  /** Internal 3D render scale before AMD FSR 1.0 EASU upsampling (HUD stays 100% native Retina!) */
  internalRenderScale: number;
  minInternalRenderScale: number;
  maxInternalRenderScale: number;
  enableFsrUpscale: boolean;
  enableBloom: boolean;
  bloomScale: number;
  enableShadows: boolean;
  shadowMapSize: number;
  enableVolumetricClouds: boolean;
  /** Bayer checkerboard interval: 4 = 4x4 (1/16 px/frame mobile), 2 = 2x2 (1/4 px/frame desktop) */
  cloudCheckerboardStep: 2 | 4;
  cloudRaySteps: number;
  enableGodRays: boolean;
  enableHeatHaze: boolean;
  mobileCloudShader: boolean;
  hudIntervalMs: number;
  maxActiveParticles: number;
  /** Target FPS floor for the zero-degradation adaptive governor */
  targetFpsFloor: number;
  targetFpsCeiling: number;
  /** If true, governor NEVER turns off bloom/shadows/clouds — adjusts only FSR internal scale */
  preserveAllFeatures: boolean;
}

export function detectMobileDevice(
  viewportWidth: number,
  coarsePointer: boolean,
  maxTouchPoints: number,
): boolean {
  return coarsePointer || (maxTouchPoints > 0 && viewportWidth <= 1024) || viewportWidth < 768;
}

export function resolveQualityProfile(
  tier: QualityTier,
  isMobile: boolean,
  isSoftwareGl: boolean,
  devicePixelRatio: number,
): ResolvedQualitySettings {
  // Zero-degradation hyper-photorealism is now the default for BOTH mobile (25-30 FPS target) & desktop!
  const effective: EffectiveQuality =
    tier === 'auto' ? 'hyper' : tier;

  const safeDpr = Math.max(1, Math.min(devicePixelRatio || 1, 2.25));

  if (isSoftwareGl) {
    // Keep all AAA visual pillars intact for headless Playwright visual audits; push Ultra higher for Roast QA!
    const isUltraSw = effective === 'ultra';
    return {
      effective,
      maxPixelRatio: 1,
      minPixelRatio: 1,
      internalRenderScale: 1.0,
      minInternalRenderScale: 0.9,
      maxInternalRenderScale: 1.0,
      enableFsrUpscale: true,
      enableBloom: true,
      bloomScale: isUltraSw ? 0.52 : 0.4,
      enableShadows: true,
      shadowMapSize: isUltraSw ? 2048 : 1024,
      enableVolumetricClouds: true,
      cloudCheckerboardStep: 2,
      cloudRaySteps: isUltraSw ? 28 : 18,
      enableGodRays: true,
      enableHeatHaze: true,
      mobileCloudShader: false,
      hudIntervalMs: 80,
      maxActiveParticles: isUltraSw ? 340 : 260,
      targetFpsFloor: 24,
      targetFpsCeiling: 32,
      preserveAllFeatures: true,
    };
  }

  if (effective === 'mobile60') {
    // Explicit high-framerate performance mode (still keeps volumetric clouds & FSR upscaling)
    return {
      effective: 'mobile60',
      maxPixelRatio: Math.min(safeDpr, 1.35),
      minPixelRatio: 0.9,
      internalRenderScale: 0.76,
      minInternalRenderScale: 0.66,
      maxInternalRenderScale: 0.84,
      enableFsrUpscale: true,
      enableBloom: true,
      bloomScale: 0.35,
      enableShadows: false,
      shadowMapSize: 512,
      enableVolumetricClouds: true,
      cloudCheckerboardStep: 4,
      cloudRaySteps: 14,
      enableGodRays: true,
      enableHeatHaze: false,
      mobileCloudShader: true,
      hudIntervalMs: 75,
      maxActiveParticles: 240,
      targetFpsFloor: 46,
      targetFpsCeiling: 57,
      preserveAllFeatures: false,
    };
  }

  if (effective === 'ultra') {
    // Uncompromised Maximum Cinema Photorealism on Ultra regardless of mobile FPS!
    return {
      effective: 'ultra',
      maxPixelRatio: Math.min(safeDpr, 2.0),
      minPixelRatio: Math.min(safeDpr, 1.5),
      internalRenderScale: 1.0,
      minInternalRenderScale: 0.95,
      maxInternalRenderScale: 1.0,
      enableFsrUpscale: true,
      enableBloom: true,
      bloomScale: 0.54,
      enableShadows: true,
      shadowMapSize: 4096,
      enableVolumetricClouds: true,
      cloudCheckerboardStep: 2,
      cloudRaySteps: 40,
      enableGodRays: true,
      enableHeatHaze: true,
      mobileCloudShader: false,
      hudIntervalMs: 60,
      maxActiveParticles: 360,
      targetFpsFloor: 18,
      targetFpsCeiling: 55,
      preserveAllFeatures: true,
    };
  }

  if (effective === 'high') {
    return {
      effective: 'high',
      maxPixelRatio: Math.min(safeDpr, 1.75),
      minPixelRatio: 1.0,
      internalRenderScale: isMobile ? 0.84 : 0.96,
      minInternalRenderScale: 0.76,
      maxInternalRenderScale: 1.0,
      enableFsrUpscale: true,
      enableBloom: true,
      bloomScale: 0.45,
      enableShadows: true,
      shadowMapSize: 1024,
      enableVolumetricClouds: true,
      cloudCheckerboardStep: isMobile ? 4 : 2,
      cloudRaySteps: isMobile ? 18 : 24,
      enableGodRays: true,
      enableHeatHaze: true,
      mobileCloudShader: isMobile,
      hudIntervalMs: 70,
      maxActiveParticles: 300,
      targetFpsFloor: isMobile ? 25 : 26,
      targetFpsCeiling: isMobile ? 32 : 52,
      preserveAllFeatures: true,
    };
  }

  // 'hyper' — Smooth 40-60 FPS Desktop & 25-30 FPS Mobile AAA Preservation Profile (Default!)
  // Bloom, Sun Shadows, Volumetric Checkerboard Clouds, God Rays, Heat Shimmer & PBR stay 100% ON!
  // On Desktop, capping DPR to 1.25 + FSR 0.85 cuts fill-rate by ~60% while FSR EASU+RCAS stays razor-sharp!
  return {
    effective: 'hyper',
    maxPixelRatio: isMobile ? Math.min(safeDpr, 1.4) : Math.min(safeDpr, 1.25),
    minPixelRatio: isMobile ? 1.0 : 1.0,
    internalRenderScale: isMobile ? 0.80 : 0.85,
    minInternalRenderScale: isMobile ? 0.65 : 0.65,
    maxInternalRenderScale: isMobile ? 0.90 : 1.0,
    enableFsrUpscale: true,
    enableBloom: true,
    bloomScale: isMobile ? 0.38 : 0.42,
    enableShadows: true,
    shadowMapSize: 1024,
    enableVolumetricClouds: true,
    cloudCheckerboardStep: isMobile ? 4 : 2,
    cloudRaySteps: isMobile ? 14 : 16,
    enableGodRays: true,
    enableHeatHaze: true,
    mobileCloudShader: isMobile,
    hudIntervalMs: isMobile ? 85 : 95,
    maxActiveParticles: isMobile ? 240 : 280,
    targetFpsFloor: isMobile ? 24 : 46,
    targetFpsCeiling: isMobile ? 31 : 57,
    preserveAllFeatures: true,
  };
}

/**
 * Zero-Degradation Adaptive FPS Governor:
 * - In 'hyper' / 'high' / 'ultra' (preserveAllFeatures = true): NEVER turns off bloom, shadows, or clouds!
 *   Instead gently tunes the FSR-EASU internal render scale to keep frame pacing butter-smooth
 *   while FSR-EASU + RCAS reconstructs razor-sharp native output.
 * - Uses anti-thrash cooldown so GPU render targets never reallocate repeatedly and cause frame hitches!
 */
export class AdaptiveFpsGovernor {
  private accumTime = 0;
  private frames = 0;
  private lowStreak = 0;
  private highStreak = 0;
  private resizeCooldown = 0;
  public currentFps = 60;
  public currentDpr: number;
  public currentInternalScale: number;
  public dynamicBloomAllowed: boolean;

  constructor(
    private settings: ResolvedQualitySettings,
    private enabled: boolean,
  ) {
    this.currentDpr = settings.maxPixelRatio;
    this.currentInternalScale = settings.internalRenderScale;
    this.dynamicBloomAllowed = settings.enableBloom;
  }

  public reconfigure(settings: ResolvedQualitySettings, enabled: boolean): void {
    this.settings = settings;
    this.enabled = enabled;
    this.currentDpr = settings.maxPixelRatio;
    this.currentInternalScale = settings.internalRenderScale;
    this.dynamicBloomAllowed = settings.enableBloom;
    this.accumTime = 0;
    this.frames = 0;
    this.lowStreak = 0;
    this.highStreak = 0;
    this.resizeCooldown = 0;
  }

  public recordFrame(dtSec: number): {
    dprChanged: boolean;
    scaleChanged: boolean;
    bloomChanged: boolean;
  } {
    this.accumTime += dtSec;
    this.frames++;
    if (this.resizeCooldown > 0) {
      this.resizeCooldown = Math.max(0, this.resizeCooldown - dtSec);
    }

    if (this.accumTime < 1.0) {
      return { dprChanged: false, scaleChanged: false, bloomChanged: false };
    }

    this.currentFps = Math.round(this.frames / this.accumTime);
    this.accumTime = 0;
    this.frames = 0;

    if (!this.enabled || this.resizeCooldown > 0) {
      return { dprChanged: false, scaleChanged: false, bloomChanged: false };
    }

    let dprChanged = false;
    let scaleChanged = false;
    let bloomChanged = false;

    if (this.currentFps < this.settings.targetFpsFloor) {
      this.lowStreak++;
      this.highStreak = 0;
      const severeDrop = this.currentFps < 24;
      if (this.lowStreak >= (severeDrop ? 1 : 2)) {
        this.lowStreak = 0;
        const scaleStep = severeDrop ? 0.10 : 0.06;
        // Priority 1: Lower FSR internal scale (EASU + RCAS keeps image razor sharp!)
        if (this.currentInternalScale > this.settings.minInternalRenderScale + 0.015) {
          this.currentInternalScale = Math.max(
            this.settings.minInternalRenderScale,
            Math.round((this.currentInternalScale - scaleStep) * 100) / 100,
          );
          scaleChanged = true;
          this.resizeCooldown = severeDrop ? 2.0 : 3.0;
        } else if (this.currentDpr > this.settings.minPixelRatio + 0.02) {
          this.currentDpr = Math.max(
            this.settings.minPixelRatio,
            Math.round((this.currentDpr - 0.12) * 100) / 100,
          );
          dprChanged = true;
          this.resizeCooldown = 3.0;
        } else if (!this.settings.preserveAllFeatures && this.dynamicBloomAllowed) {
          // Only explicit non-preserving mode ever drops bloom
          this.dynamicBloomAllowed = false;
          bloomChanged = true;
        }
      }
    } else if (this.currentFps >= this.settings.targetFpsCeiling) {
      this.highStreak++;
      this.lowStreak = 0;
      if (this.highStreak >= 4) {
        this.highStreak = 0;
        if (this.currentInternalScale < this.settings.maxInternalRenderScale - 0.015) {
          this.currentInternalScale = Math.min(
            this.settings.maxInternalRenderScale,
            Math.round((this.currentInternalScale + 0.04) * 100) / 100,
          );
          scaleChanged = true;
          this.resizeCooldown = 4.0;
        } else if (this.currentDpr < this.settings.maxPixelRatio - 0.02) {
          this.currentDpr = Math.min(
            this.settings.maxPixelRatio,
            Math.round((this.currentDpr + 0.1) * 100) / 100,
          );
          dprChanged = true;
          this.resizeCooldown = 4.0;
        }
      }
    } else {
      this.lowStreak = 0;
      this.highStreak = 0;
    }

    return { dprChanged, scaleChanged, bloomChanged };
  }
}
