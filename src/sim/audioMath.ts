/**
 * Pure, deterministic DSP math & state helpers for the AAA Web Audio soundscape.
 * Decoupled from browser AudioContext so every curve, Doppler shift, tension mix,
 * and voice alert priority rule is unit-tested under node:test.
 */

export interface AudioMixSettings {
  master: number;        // 0..1
  engines: number;       // 0..1
  sfx: number;           // 0..1
  avionics: number;      // 0..1
  music: number;         // 0..1
  voiceCallouts: boolean;
  muted: boolean;
}

export const DEFAULT_AUDIO_MIX: AudioMixSettings = {
  master: 0.85,
  engines: 0.85,
  sfx: 0.92,
  avionics: 0.85,
  music: 0.42,
  voiceCallouts: true,
  muted: false,
};

export function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function sanitizeAudioMix(
  raw: Partial<AudioMixSettings> | null | undefined,
  fallback: AudioMixSettings = DEFAULT_AUDIO_MIX,
): AudioMixSettings {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  return {
    master: raw.master !== undefined ? clamp01(Number(raw.master)) : fallback.master,
    engines: raw.engines !== undefined ? clamp01(Number(raw.engines)) : fallback.engines,
    sfx: raw.sfx !== undefined ? clamp01(Number(raw.sfx)) : fallback.sfx,
    avionics: raw.avionics !== undefined ? clamp01(Number(raw.avionics)) : fallback.avionics,
    music: raw.music !== undefined ? clamp01(Number(raw.music)) : fallback.music,
    voiceCallouts:
      typeof raw.voiceCallouts === 'boolean' ? raw.voiceCallouts : fallback.voiceCallouts,
    muted: typeof raw.muted === 'boolean' ? raw.muted : fallback.muted,
  };
}

export interface DistanceAudioParams {
  gain: number;       // 0.08..1.0
  lowpassHz: number;  // 340..14000 Hz (air absorption at long range)
  reverbSend: number; // 0.14..0.68 (wider canyon/sky echo afar)
}

/**
 * Computes physical inverse-distance rolloff, atmospheric high-frequency air absorption,
 * and reverb send for distant explosions, missile blasts, and flybys.
 */
export function computeDistanceAttenuation(
  distM: number,
  maxDistM = 2800,
): DistanceAudioParams {
  const d = Math.max(0, Number.isFinite(distM) ? distM : 0);
  const norm = clamp01(d / Math.max(100, maxDistM));
  // Reference distance ~90m = full punch, smooth inverse rolloff beyond
  const invGain = 1 / (1 + Math.pow(d / 185, 1.35));
  const gain = Math.max(0.08, Math.min(1.0, invGain));
  // High frequencies absorb faster over long air columns
  const lowpassHz = Math.round(340 + (14000 - 340) * Math.pow(1 - norm, 2.2));
  const reverbSend = Number((0.16 + 0.52 * Math.sqrt(norm)).toFixed(3));
  return { gain, lowpassHz, reverbSend };
}

/**
 * Computes relativistic acoustic Doppler pitch multiplier from radial closing velocity.
 * Positive closingSpeedMs = approaching (higher pitch), negative = receding (lower pitch).
 */
export function computeDopplerRatio(closingSpeedMs: number, speedOfSoundMs = 343): number {
  const clampedV = Math.max(-240, Math.min(240, Number.isFinite(closingSpeedMs) ? closingSpeedMs : 0));
  const denom = Math.max(80, speedOfSoundMs - clampedV);
  const ratio = speedOfSoundMs / denom;
  return Math.max(0.62, Math.min(1.58, ratio));
}

/**
 * Physical speed-of-sound acoustic travel delay in seconds.
 * Distant aerial explosions flash visually before their rolling shockwave arrives.
 */
export function computeSoundPropagationDelaySec(
  distM: number,
  speedOfSoundMs = 340.3,
): number {
  const d = Math.max(0, Number.isFinite(distM) ? distM : 0);
  if (d < 25) return 0;
  const c = Math.max(280, Number.isFinite(speedOfSoundMs) ? speedOfSoundMs : 340.3);
  return Math.min(4.5, d / c);
}

export interface ExhaustAspectDirectivity {
  intakeWhineMult: number;
  exhaustRoarMult: number;
  abCrackleMult: number;
  exhaustCutoffMult: number;
}

/**
 * Models 3D directional acoustics of twin Saturn AL-31FP turbofans.
 * `camDirDotForward` is dot(normalize(cameraWorldPos - aircraftPos), aircraftForward):
 *   +1.0 -> camera directly ahead of nose (sharp N1/N2 intake compressor whine dominates)
 *    0.0 -> beam / abeam profile
 *   -1.0 -> camera aft inside the 45°-60° exhaust cone (violent deep jet roar + shock-diamond crackle)
 */
export function computeExhaustAspectDirectivity(
  camDirDotForward: number,
): ExhaustAspectDirectivity {
  const dot = Math.max(-1, Math.min(1, Number.isFinite(camDirDotForward) ? camDirDotForward : -0.85));
  // Smooth front (0..1) and aft (0..1) lobes
  const frontFactor = Math.pow(clamp01((dot + 0.25) / 1.25), 1.35);
  // Real jet exhaust peaks strongly inside the 120°-165° aft cone (dot around -0.5 to -0.97)
  const aftCone = Math.pow(clamp01((-dot + 0.15) / 1.15), 1.25);

  return {
    intakeWhineMult: Number((0.42 + frontFactor * 1.38).toFixed(3)),
    exhaustRoarMult: Number((0.44 + aftCone * 1.18).toFixed(3)),
    abCrackleMult: Number((0.36 + aftCone * 1.44).toFixed(3)),
    exhaustCutoffMult: Number((0.68 + aftCone * 0.56).toFixed(3)),
  };
}

export interface AeroAcousticsInput {
  dynamicPressureKpa: number;
  aoaDeg: number;
  mach: number;
  gearDeploy: number;
  flapDeploy: number;
  airbrakeDeploy: number;
  gLoad: number;
}

export interface AeroAcousticsEnvelope {
  airflowHissGain: number;
  airflowCutoffHz: number;
  buffetRumbleGain: number;
  buffetFreqHz: number;
  dragRoarGain: number;
  gStrainActive: boolean;
  gStrainIntervalSec: number;
  gStrainIntensity: number;
}

/**
 * Computes physically grounded airframe & physiological cockpit audio envelopes from dynamic pressure q,
 * AoA separation, transonic Mach shock buffeting, landing gear/flap/airbrake cavity turbulence, and G-load.
 */
export function computeAeroAcousticsEnvelope(
  input: AeroAcousticsInput,
): AeroAcousticsEnvelope {
  const qKpa = Math.max(0, Number.isFinite(input.dynamicPressureKpa) ? input.dynamicPressureKpa : 0);
  const absAoa = Math.abs(Number.isFinite(input.aoaDeg) ? input.aoaDeg : 0);
  const mach = Math.max(0, Number.isFinite(input.mach) ? input.mach : 0);
  const gLoad = Number.isFinite(input.gLoad) ? input.gLoad : 1;

  // Dynamic pressure normalization (q = 35 kPa is brisk ~480 kt at sea level; 85 kPa is supersonic low alt)
  const qNorm = clamp01(qKpa / 68);
  const airflowHissGain = Number((Math.pow(qNorm, 1.35) * 0.19).toFixed(4));
  const airflowCutoffHz = Math.round(680 + qNorm * 2250);

  // Stall / high-AoA + high-G + transonic Mach 0.94..1.06 shockwave buffet
  const aoaBuffet = clamp01((absAoa - 11.0) / 14.0) * clamp01(qKpa / 3.5);
  const gBuffet = clamp01((gLoad - 3.6) / 5.2);
  const transonicDist = Math.abs(mach - 0.995);
  const transonicBuffet = transonicDist < 0.065 ? (1 - transonicDist / 0.065) * 0.68 : 0;
  const buffetLevel = clamp01(Math.max(aoaBuffet, gBuffet * 0.85, transonicBuffet));
  const buffetRumbleGain = Number((buffetLevel * 0.25).toFixed(4));
  const buffetFreqHz = Math.round(22 + buffetLevel * 24 + transonicBuffet * 14);

  // Turbulent drag cavity roar when gear, flaps, or dorsal airbrake deploy into airstream
  const dragExposure =
    clamp01(input.gearDeploy) * 0.95 +
    clamp01(input.airbrakeDeploy) * 1.1 +
    clamp01(input.flapDeploy) * 0.45;
  const dragRoarGain = Number((clamp01(dragExposure) * Math.pow(clamp01(qKpa / 26), 1.15) * 0.24).toFixed(4));

  // Pilot Anti-G Straining Maneuver (AGSM) breathing begins above +4.5 G
  const gStrainActive = gLoad > 4.5;
  const gNorm = clamp01((gLoad - 4.5) / 4.5);
  const gStrainIntervalSec = Number((2.35 - gNorm * 1.15).toFixed(2));
  const gStrainIntensity = Number((gStrainActive ? 0.38 + gNorm * 0.62 : 0).toFixed(3));

  return {
    airflowHissGain,
    airflowCutoffHz,
    buffetRumbleGain,
    buffetFreqHz,
    dragRoarGain,
    gStrainActive,
    gStrainIntervalSec,
    gStrainIntensity,
  };
}


export interface AdaptiveMusicWeights {
  patrol: number;
  dogfight: number;
  ace: number;
}

export interface MusicIntensityInput {
  phase: 'title' | 'playing' | 'paused' | 'gameover';
  enemiesRemaining: number;
  rwrLocked: boolean;
  incomingMissile: boolean;
  aceActive: boolean;
  combatRecent: number; // 0..1 decaying timer after weapon fire / hit
}

/**
 * Evaluates smooth 3-layer adaptive soundtrack crossfade weights (Patrol / Dogfight / Crimson Ace).
 */
export function computeAdaptiveMusicWeights(input: MusicIntensityInput): AdaptiveMusicWeights {
  if (input.phase === 'paused' || input.phase === 'gameover') {
    return { patrol: 0.2, dogfight: 0, ace: 0 };
  }
  if (input.phase === 'title') {
    return { patrol: 0.85, dogfight: 0.08, ace: 0 };
  }

  let tension = 0.15;
  if (input.enemiesRemaining > 0) tension += 0.25;
  if (input.rwrLocked) tension += 0.28;
  if (input.incomingMissile) tension += 0.35;
  if (input.aceActive) tension += 0.35;
  tension += clamp01(input.combatRecent) * 0.28;
  tension = clamp01(tension);

  const patrol = Number((0.55 + (1 - tension) * 0.45).toFixed(3));
  const dogfight = Number(clamp01((tension - 0.22) / 0.55).toFixed(3));
  const ace = Number(
    (input.aceActive ? Math.max(0.55, clamp01((tension - 0.45) / 0.45)) : clamp01((tension - 0.72) / 0.28) * 0.65).toFixed(3),
  );
  return { patrol, dogfight, ace };
}

export type VoiceCalloutId =
  | 'PULL_UP'
  | 'MISSILE'
  | 'STALL'
  | 'OVER_G'
  | 'BINGO_FLARES'
  | 'SPLASH'
  | 'ACE_ALERT';

export interface VoiceCalloutSpec {
  id: VoiceCalloutId;
  text: string;
  priority: number;   // higher preempts lower
  cooldownSec: number;
}

export const VOICE_CALLOUT_SPECS: Record<VoiceCalloutId, VoiceCalloutSpec> = {
  PULL_UP: { id: 'PULL_UP', text: 'Pull up! Pull up!', priority: 100, cooldownSec: 3.2 },
  MISSILE: { id: 'MISSILE', text: 'Missile! Missile!', priority: 95, cooldownSec: 3.6 },
  STALL: { id: 'STALL', text: 'Stall warning. Airspeed low.', priority: 80, cooldownSec: 4.5 },
  OVER_G: { id: 'OVER_G', text: 'Over G.', priority: 70, cooldownSec: 4.2 },
  BINGO_FLARES: { id: 'BINGO_FLARES', text: 'Countermeasures depleted.', priority: 55, cooldownSec: 8.0 },
  ACE_ALERT: { id: 'ACE_ALERT', text: 'Warning. Crimson One inbound.', priority: 65, cooldownSec: 12.0 },
  SPLASH: { id: 'SPLASH', text: 'Splash one.', priority: 45, cooldownSec: 2.8 },
};

/**
 * Priority-aware cooldown scheduler so cockpit voice alerts never overlap or spam.
 */
export class VoiceCalloutScheduler {
  private lastFiredByType = new Map<VoiceCalloutId, number>();
  private busyUntil = 0;
  private activePriority = 0;

  public reset(): void {
    this.lastFiredByType.clear();
    this.busyUntil = 0;
    this.activePriority = 0;
  }

  public request(id: VoiceCalloutId, nowSec: number): VoiceCalloutSpec | null {
    const spec = VOICE_CALLOUT_SPECS[id];
    const last = this.lastFiredByType.get(id) ?? -999;
    if (nowSec - last < spec.cooldownSec) return null;

    if (nowSec < this.busyUntil && spec.priority <= this.activePriority) {
      return null;
    }

    this.lastFiredByType.set(id, nowSec);
    this.busyUntil = nowSec + 1.35;
    this.activePriority = spec.priority;
    return spec;
  }
}
