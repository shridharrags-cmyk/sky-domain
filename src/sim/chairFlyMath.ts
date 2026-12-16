/**
 * Pure-Logic Spatial Chair-Flying Kinematics, Adaptive One-Euro Filter,
 * Hysteresis Gesture FSM, 3D Cockpit Proximity Magnetism & Cold-Start Avionics Bus.
 *
 * 100% DOM-free and Three.js-free so every calculation is verified deterministically
 * in millisecond node:test unit tests before touching WebGL or a webcam.
 */
import type { ChairFlySystems, HandControlMode, Vec3 } from './types';

export interface Landmark3D {
  x: number; // 0..1 mirrored image-space (0 = pilot left, 1 = pilot right)
  y: number; // 0..1 image-space (0 = top, 1 = bottom)
  z: number; // relative depth (negative = closer to camera / forward reach!)
}

export interface ChairCalibration {
  calibrated: boolean;
  leftNeutralX: number;
  leftNeutralY: number;
  leftNeutralZ: number;
  rightNeutralX: number;
  rightNeutralY: number;
  rightNeutralZ: number;
  shoulderSpan: number; // normalized image span between hands (default ~0.44)
}

export const DEFAULT_CHAIR_CALIBRATION: ChairCalibration = {
  calibrated: false,
  leftNeutralX: 0.27,
  leftNeutralY: 0.62,
  leftNeutralZ: -0.02,
  rightNeutralX: 0.72,
  rightNeutralY: 0.62,
  rightNeutralZ: -0.02,
  shoulderSpan: 0.45,
};

/**
 * Adaptive One-Euro Filter (Casiez, Roussel & Vogel, CHI 2012)
 * Eliminates high-frequency hand tremor while hovering over small switches
 * yet snaps with near-zero lag during fast stick pulls.
 */
export class OneEuroFilter {
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;
  private xPrev: number | null = null;
  private dxPrev = 0;

  constructor(minCutoff = 1.6, beta = 0.048, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  private static alpha(cutoff: number, dt: number): number {
    const tau = 1.0 / (2.0 * Math.PI * Math.max(0.01, cutoff));
    return 1.0 / (1.0 + tau / Math.max(1e-4, dt));
  }

  public reset(value?: number): void {
    this.xPrev = value ?? null;
    this.dxPrev = 0;
  }

  public filter(x: number, dt: number): number {
    if (this.xPrev === null || !Number.isFinite(this.xPrev)) {
      this.xPrev = x;
      this.dxPrev = 0;
      return x;
    }
    const safeDt = Math.max(1 / 240, Math.min(0.1, dt));
    const dx = (x - this.xPrev) / safeDt;
    const aD = OneEuroFilter.alpha(this.dCutoff, safeDt);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const aX = OneEuroFilter.alpha(cutoff, safeDt);
    const xHat = aX * x + (1 - aX) * this.xPrev;
    this.xPrev = xHat;
    this.dxPrev = dxHat;
    return xHat;
  }

  public getVelocity(): number {
    return this.dxPrev;
  }
}

export class OneEuroFilter3D {
  private fx: OneEuroFilter;
  private fy: OneEuroFilter;
  private fz: OneEuroFilter;

  constructor(minCutoff = 1.6, beta = 0.048, dCutoff = 1.0) {
    this.fx = new OneEuroFilter(minCutoff, beta, dCutoff);
    this.fy = new OneEuroFilter(minCutoff, beta, dCutoff);
    this.fz = new OneEuroFilter(minCutoff, beta, dCutoff);
  }

  public reset(v?: Vec3): void {
    this.fx.reset(v?.x);
    this.fy.reset(v?.y);
    this.fz.reset(v?.z);
  }

  /**
   * Filters 3D coordinates and optionally applies bounded linear-velocity lead
   * compensation (e.g. 0.010..0.012s) to cancel camera exposure & inference delay.
   */
  public filterWithLead(v: Vec3, dt: number, leadSec = 0.011, maxLeadOffset = 0.045): Vec3 {
    const x = this.fx.filter(v.x, dt);
    const y = this.fy.filter(v.y, dt);
    const z = this.fz.filter(v.z, dt);
    if (leadSec <= 0) return { x, y, z };
    const lx = clampVal(this.fx.getVelocity() * leadSec, -maxLeadOffset, maxLeadOffset);
    const ly = clampVal(this.fy.getVelocity() * leadSec, -maxLeadOffset, maxLeadOffset);
    const lz = clampVal(this.fz.getVelocity() * leadSec, -maxLeadOffset, maxLeadOffset);
    return { x: x + lx, y: y + ly, z: z + lz };
  }
}

export function clampVal(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist3(a: Landmark3D, b: Landmark3D): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export interface FingerMetrics {
  palmCenter: Landmark3D;
  indexTip: Landmark3D;
  thumbTip: Landmark3D;
  palmScale: number;
  pinchDistNorm: number; // thumb(4) to index(8) divided by palmScale
  thumbPickleNorm: number; // thumb(4) to index MCP(5) divided by palmScale
  indexCurl: number;     // 0 (extended) .. 1 (curled)
  middleCurl: number;
  ringCurl: number;
  pinkyCurl: number;
  gripScore: number;     // 0 (open palm) .. 1 (tight fist/HOTAS grip)
  wristRollRad: number;  // pronation/supination twist (-1..1 rad)
  wristPitchRad: number; // wrist flexion/extension
}

/**
 * Extracts normalized biomechanical finger curls, pinch ratio, fist grip score,
 * and wrist orientation from MediaPipe's 21-joint hand skeleton.
 */
export function extractFingerMetrics(lm: Landmark3D[]): FingerMetrics {
  const wrist = lm[0];
  const thumbTip = lm[4];
  const indexMcp = lm[5];
  const indexPip = lm[6];
  const indexTip = lm[8];
  const middleMcp = lm[9];
  const middlePip = lm[10];
  const middleTip = lm[12];
  const ringMcp = lm[13];
  const ringPip = lm[14];
  const ringTip = lm[16];
  const pinkyMcp = lm[17];
  const pinkyPip = lm[18];
  const pinkyTip = lm[20];

  const palmCenter: Landmark3D = {
    x: (wrist.x + indexMcp.x + middleMcp.x + pinkyMcp.x) * 0.25,
    y: (wrist.y + indexMcp.y + middleMcp.y + pinkyMcp.y) * 0.25,
    z: (wrist.z + indexMcp.z + middleMcp.z + pinkyMcp.z) * 0.25,
  };

  // Scale-invariant hand size (wrist to middle knuckle)
  const palmScale = Math.max(0.055, dist3(wrist, middleMcp));

  const curlOf = (mcp: Landmark3D, pip: Landmark3D, tip: Landmark3D): number => {
    const tipToWrist = dist3(tip, wrist);
    const pipToWrist = dist3(pip, wrist);
    const mcpToWrist = dist3(mcp, wrist);
    // Extended finger: tipToWrist ~= 1.85 * mcpToWrist; Curled finger: tipToWrist <= 1.05 * mcpToWrist
    const ratio = (tipToWrist - mcpToWrist * 0.92) / Math.max(0.02, palmScale * 0.98);
    const tipPastPip = tipToWrist < pipToWrist * 1.06 ? 0.22 : 0;
    return clampVal(1.0 - ratio + tipPastPip, 0, 1);
  };

  const indexCurl = curlOf(indexMcp, indexPip, indexTip);
  const middleCurl = curlOf(middleMcp, middlePip, middleTip);
  const ringCurl = curlOf(ringMcp, ringPip, ringTip);
  const pinkyCurl = curlOf(pinkyMcp, pinkyPip, pinkyTip);

  // HOTAS grip uses middle + ring + pinky strongly curled (index can stay semi-ready on trigger!)
  const gripScore = clampVal(middleCurl * 0.40 + ringCurl * 0.35 + pinkyCurl * 0.25, 0, 1);

  const pinchDistNorm = dist3(thumbTip, indexTip) / palmScale;
  const thumbPickleNorm = dist3(thumbTip, indexMcp) / palmScale;

  // Wrist roll angle from index MCP -> pinky MCP vector
  const dxKnuckle = pinkyMcp.x - indexMcp.x;
  const dyKnuckle = pinkyMcp.y - indexMcp.y;
  const wristRollRad = clampVal(Math.atan2(dyKnuckle, Math.abs(dxKnuckle) + 0.03), -0.9, 0.9);
  const wristPitchRad = clampVal((middleMcp.y - wrist.y) * 3.0, -0.9, 0.9);

  return {
    palmCenter,
    indexTip,
    thumbTip,
    palmScale,
    pinchDistNorm,
    thumbPickleNorm,
    indexCurl,
    middleCurl,
    ringCurl,
    pinkyCurl,
    gripScore,
    wristRollRad,
    wristPitchRad,
  };
}

export interface HandGestureMemory {
  mode: HandControlMode;
  pinching: boolean;
  justPinched: boolean;
  triggerStage: 0 | 1 | 2;
  picklePressed: boolean;
  justPickled: boolean;
  flareTap: boolean;
  airbrakeTap: boolean;
  lockTargetTap: boolean;
  pinchCooldown: number;
  pickleCooldown: number;
}

export function createHandGestureMemory(): HandGestureMemory {
  return {
    mode: 'IDLE',
    pinching: false,
    justPinched: false,
    triggerStage: 0,
    picklePressed: false,
    justPickled: false,
    flareTap: false,
    airbrakeTap: false,
    lockTargetTap: false,
    pinchCooldown: 0,
    pickleCooldown: 0,
  };
}

/**
 * Spatial Continuity Hand-Side Assignment Solver:
 * Prevents MediaPipe's palm-vs-dorsal handedness classifier from flipping Left/Right
 * mid-flight when the back of the pilot's hand faces the webcam during HOTAS grip!
 *  - 2 hands visible: leftmost palmX ALWAYS maps to 'left' (Throttle), rightmost to 'right' (Stick).
 *  - 1 hand visible: sticks to nearest previous hand within continuity radius (0.26), otherwise uses
 *    horizontal half with center hysteresis.
 */
export function assignTrackedHandSides(
  candidates: ReadonlyArray<{ landmarks: Landmark3D[]; rawLabel: string }>,
  prevLeftPalm: { x: number; y: number } | null,
  prevRightPalm: { x: number; y: number } | null,
): { left: Landmark3D[] | null; right: Landmark3D[] | null } {
  if (candidates.length === 0) {
    return { left: null, right: null };
  }

  const palmOf = (lm: Landmark3D[]) => ({
    x: (lm[0].x + lm[5].x + lm[9].x + lm[17].x) * 0.25,
    y: (lm[0].y + lm[5].y + lm[9].y + lm[17].y) * 0.25,
  });

  if (candidates.length >= 2) {
    const p0 = palmOf(candidates[0].landmarks);
    const p1 = palmOf(candidates[1].landmarks);
    if (p0.x <= p1.x) {
      return { left: candidates[0].landmarks, right: candidates[1].landmarks };
    }
    return { left: candidates[1].landmarks, right: candidates[0].landmarks };
  }

  // Exactly 1 hand visible: prefer spatial continuity over noisy dorsal handedness flips
  const only = candidates[0];
  const p = palmOf(only.landmarks);
  const dLeft = prevLeftPalm ? Math.hypot(p.x - prevLeftPalm.x, p.y - prevLeftPalm.y) : Infinity;
  const dRight = prevRightPalm ? Math.hypot(p.x - prevRightPalm.x, p.y - prevRightPalm.y) : Infinity;

  let side: 'left' | 'right';
  if (Math.min(dLeft, dRight) < 0.26) {
    side = dLeft <= dRight ? 'left' : 'right';
  } else if (p.x < 0.46) {
    side = 'left';
  } else if (p.x > 0.54) {
    side = 'right';
  } else if (only.rawLabel === 'left') {
    // In mirrored selfie view, MediaPipe 'Left' corresponds to user's right hand
    side = 'right';
  } else if (only.rawLabel === 'right') {
    side = 'left';
  } else {
    side = p.x < 0.5 ? 'left' : 'right';
  }

  return side === 'left'
    ? { left: only.landmarks, right: null }
    : { left: null, right: only.landmarks };
}

/**
 * Hysteresis Gesture FSM:
 *  - Prevents chatter/flicker when hovering near grip or pinch thresholds
 *  - GRIP engages > 0.56, releases < 0.38 (reliable even with back-of-hand facing webcam)
 *  - PINCH engages < 0.46 (normalized by palmScale), releases > 0.62
 *  - In GRIP_STICK (right hand): index curl fires 2-stage cannon; thumb tap pickles missile
 *  - In GRIP_THROTTLE (left hand): thumb tap toggles airbrake; index curl locks target
 */
export function stepHandGestureFsm(
  side: 'left' | 'right',
  metrics: FingerMetrics | null,
  mem: HandGestureMemory,
  dt: number,
  reachForwardDepth: number, // positive when hand reaches forward toward instrument dash
): HandGestureMemory {
  mem.justPinched = false;
  mem.justPickled = false;
  mem.flareTap = false;
  mem.airbrakeTap = false;
  mem.lockTargetTap = false;
  mem.pinchCooldown = Math.max(0, mem.pinchCooldown - dt);
  mem.pickleCooldown = Math.max(0, mem.pickleCooldown - dt);

  if (!metrics) {
    mem.mode = 'IDLE';
    mem.pinching = false;
    mem.triggerStage = 0;
    mem.picklePressed = false;
    return mem;
  }

  const gripMode: HandControlMode = side === 'right' ? 'GRIP_STICK' : 'GRIP_THROTTLE';
  const currentlyGripping = mem.mode === gripMode;

  // Only treat as pointing at dash if fingers are NOT firmly clenched in a 3-finger HOTAS grip!
  const pointingAtDash = metrics.indexCurl < 0.35 && metrics.gripScore < 0.72 && reachForwardDepth > 0.16;

  if (currentlyGripping) {
    if (metrics.gripScore < 0.38 || pointingAtDash) {
      mem.mode = 'REACH';
    }
  } else {
    if (metrics.gripScore > 0.56 && !pointingAtDash) {
      mem.mode = gripMode;
    } else {
      mem.mode = 'REACH';
    }
  }

  // Hysteresis Thumb-Index Pinch (used in REACH mode to flip switches / push OSBs)
  if (mem.mode === 'REACH') {
    mem.triggerStage = 0;
    mem.picklePressed = false;
    const prevPinch = mem.pinching;
    if (!mem.pinching && metrics.pinchDistNorm < 0.46) {
      mem.pinching = true;
      if (!prevPinch && mem.pinchCooldown <= 0) {
        mem.justPinched = true;
        mem.pinchCooldown = 0.20;
      }
    } else if (mem.pinching && metrics.pinchDistNorm > 0.62) {
      mem.pinching = false;
    }
  } else {
    mem.pinching = false;
    if (side === 'right') {
      // 2-Stage GSh-30-1 30mm Cannon Trigger via index finger curl while gripping stick
      mem.triggerStage = metrics.indexCurl > 0.72 ? 2 : metrics.indexCurl > 0.45 ? 1 : 0;
      // Weapon Pickle via thumb press inward against index base
      const thumbIn = metrics.thumbPickleNorm < 0.48;
      if (thumbIn && !mem.picklePressed && mem.pickleCooldown <= 0) {
        mem.justPickled = true;
        mem.pickleCooldown = 0.45;
      }
      mem.picklePressed = thumbIn;
    } else {
      // Left Throttle HOTAS Finger Controls: thumb inward = airbrake, index tap = target lock
      const thumbIn = metrics.thumbPickleNorm < 0.46;
      if (thumbIn && !mem.picklePressed && mem.pickleCooldown <= 0) {
        mem.airbrakeTap = true;
        mem.pickleCooldown = 0.50;
      }
      mem.picklePressed = thumbIn;

      const idxTap = metrics.indexCurl > 0.78;
      if (idxTap && mem.triggerStage < 2 && mem.pinchCooldown <= 0) {
        mem.lockTargetTap = true;
        mem.pinchCooldown = 0.45;
      }
      mem.triggerStage = idxTap ? 2 : 0;
    }
  }

  return mem;
}

/**
 * Non-linear Exponential HOTAS Response Curve (center deadzone + fine center precision + full authority).
 */
export function applyHotasExpoCurve(raw: number, deadzone = 0.04, expo = 1.65): number {
  const clamped = clampVal(raw, -1, 1);
  const abs = Math.abs(clamped);
  if (abs <= deadzone) return 0;
  const norm = (abs - deadzone) / (1 - deadzone);
  const shaped = Math.pow(norm, expo);
  return Math.sign(clamped) * shaped;
}

/**
 * Split AL-31FP Throttle Quadrant Mapping with Afterburner MIL Detent Gate:
 *  - Lower travel 0..0.78 maps smoothly to IDLE (0.00) .. MIL (1.00)
 *  - Magnetic detent shelf at [0.78..0.85] holds cleanly at 1.00 MIL so pilot doesn't burn fuel accidentally
 *  - Deliberate push past 0.85 breaks into Afterburner WEP (1.02..1.15)
 */
export function computeThrottleWithDetent(normalizedPush: number): {
  throttle: number;
  inAfterburner: boolean;
  atDetent: boolean;
} {
  const u = clampVal(normalizedPush, 0, 1);
  if (u <= 0.78) {
    return {
      throttle: (u / 0.78) * 1.0,
      inAfterburner: false,
      atDetent: u >= 0.74,
    };
  }
  if (u <= 0.85) {
    return {
      throttle: 1.0,
      inAfterburner: false,
      atDetent: true,
    };
  }
  const wepFrac = (u - 0.85) / 0.15;
  return {
    throttle: 1.02 + wepFrac * 0.13,
    inAfterburner: true,
    atDetent: false,
  };
}

/**
 * Maps a mirrored normalized webcam fingertip/palm coordinate into exact 3D Su-30MKI
 * cockpit local coordinates (meters relative to camera eye at [0, 0, 0]).
 *
 * Cockpit front dash sits at z = -0.82..-0.70, x = -0.58..+0.58, y = -0.45..+0.08.
 * Center stick sits at [0, -0.46, -0.46]; Left throttle sits at [-0.44, -0.24, -0.50].
 */
export function mapWebcamToCockpit3D(
  side: 'left' | 'right',
  pt: Landmark3D,
  palmScale: number,
  cal: ChairCalibration,
): Vec3 {
  const refX = side === 'left' ? cal.leftNeutralX : cal.rightNeutralX;
  const refY = side === 'left' ? cal.leftNeutralY : cal.rightNeutralY;
  const span = Math.max(0.24, cal.shoulderSpan);

  // Horizontal span: map neutral left/right hand cleanly onto cockpit console width
  const baseCockpitX = side === 'left' ? -0.34 : 0.24;
  const cockpitX = clampVal(baseCockpitX + ((pt.x - refX) / span) * 0.72, -0.58, 0.58);

  // Vertical span: natural open fingertip sweeps from lower side consoles (-0.46) up to glareshield (-0.06)
  const cockpitY = clampVal(-0.34 + (refY - pt.y) * 0.92, -0.50, -0.04);

  // Forward reach depth: open hand at normal chair distance sits right at the front dash plane (-0.65..-0.78)
  const reachFactor = clampVal((palmScale - 0.11) * 2.5 + (-pt.z - 0.005) * 2.1, -0.15, 1.0);
  const cockpitZ = clampVal(-0.62 - reachFactor * 0.16, -0.79, -0.36);

  return { x: cockpitX, y: cockpitY, z: cockpitZ };
}

export interface CockpitControlAnchor {
  id: string;
  label: string;
  zone: string;
  x: number;
  y: number;
  z: number;
  hitRadiusM: number;
}

/**
 * 3D Euclidean Proximity Magnetism Solver:
 * Finds the nearest interactive cockpit switch within a forgiving ergonomic reach sphere
 * (accounting for natural webcam Z-depth variance via anisotropic Z tolerance).
 */
export function findNearestCockpitControl(
  fingerPos: Vec3,
  controls: readonly CockpitControlAnchor[],
  extraMagnetM = 0.044,
): { control: CockpitControlAnchor; distanceM: number; magnetStrength: number } | null {
  let best: CockpitControlAnchor | null = null;
  let bestMetric = Infinity;
  let bestRawDist = Infinity;

  for (let i = 0; i < controls.length; i++) {
    const c = controls[i];
    const dx = fingerPos.x - c.x;
    const dy = fingerPos.y - c.y;
    // Slight 0.65 Z-weight absorbs webcam depth estimation jitter while keeping XY razor-accurate
    const dz = (fingerPos.z - c.z) * 0.65;
    const metric = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const maxReach = c.hitRadiusM + extraMagnetM;
    if (metric <= maxReach && metric < bestMetric) {
      best = c;
      bestMetric = metric;
      bestRawDist = Math.sqrt(dx * dx + dy * dy + (fingerPos.z - c.z) * (fingerPos.z - c.z));
    }
  }

  if (!best) return null;
  const maxReach = best.hitRadiusM + extraMagnetM;
  const magnetStrength = clampVal(1 - bestMetric / Math.max(0.01, maxReach), 0, 1);
  return { control: best, distanceM: bestRawDist, magnetStrength };
}

/**
 * Creates either a Hot-Start Combat Ready or Cold-and-Dark Ramp Avionics Bus state.
 */
export function createDefaultChairFlySystems(coldAndDark = false): ChairFlySystems {
  if (coldAndDark) {
    return {
      masterArmGuardOpen: false,
      masterArm: false,
      jettisonGuardOpen: false,
      radarMode: 'OFF',
      radarPower: false,
      irstActive: false,
      ecmAutoFlare: false,
      rwrAudioMuted: false,
      hudMode: 'NAV',
      hudBrightness: 0.88,
      hudDeclutter: false,
      flapsAuto: false,
      batteryOn: false,
      apuSwitch: false,
      apuSpool: 0,
      avionicsPower: false,
      leftEngineFuel: false,
      rightEngineFuel: false,
      leftEngineStarter: false,
      rightEngineStarter: false,
      leftEngineRpm: 0,
      rightEngineRpm: 0,
      hydraulicPsi: 0,
      canopyClosed: false,
      canopyAngle: 1.0,
      parkingBrake: true,
      tailhookDown: false,
      floodLightLevel: 0.35,
      masterCautionActive: false,
      ejectPullProgress: 0,
      ejected: false,
      leftMfdPage: 'RADAR',
      leftMfdRangeKm: 40,
      rightMfdPage: 'CHKLIST',
      sasTrimHoldTimer: 0,
    };
  }
  return {
    masterArmGuardOpen: true,
    masterArm: true,
    jettisonGuardOpen: false,
    radarMode: 'TWS',
    radarPower: true,
    irstActive: true,
    ecmAutoFlare: true,
    rwrAudioMuted: false,
    hudMode: 'AA',
    hudBrightness: 0.92,
    hudDeclutter: false,
    flapsAuto: false,
    batteryOn: true,
    apuSwitch: false,
    apuSpool: 0,
    avionicsPower: true,
    leftEngineFuel: true,
    rightEngineFuel: true,
    leftEngineStarter: false,
    rightEngineStarter: false,
    leftEngineRpm: 0.68,
    rightEngineRpm: 0.68,
    hydraulicPsi: 3000,
    canopyClosed: true,
    canopyAngle: 0,
    parkingBrake: false,
    tailhookDown: false,
    floodLightLevel: 0.45,
    masterCautionActive: false,
    ejectPullProgress: 0,
    ejected: false,
    leftMfdPage: 'RADAR',
    leftMfdRangeKm: 40,
    rightMfdPage: 'STORES',
    sasTrimHoldTimer: 0,
  };
}

/**
 * Safe guarded Master Arm transition:
 * Cannot arm weapons while the crimson safety guard is closed!
 */
export function attemptToggleMasterArm(state: ChairFlySystems): {
  next: ChairFlySystems;
  changed: boolean;
  reason: string;
} {
  if (!state.masterArm && !state.masterArmGuardOpen) {
    return {
      next: state,
      changed: false,
      reason: 'Lift crimson Master Arm safety guard first',
    };
  }
  return {
    next: { ...state, masterArm: !state.masterArm },
    changed: true,
    reason: !state.masterArm ? 'MASTER ARM LIVE' : 'MASTER ARM SAFE',
  };
}

/**
 * Closing the crimson Master Arm safety guard physically pushes the steel toggle back to SAFE.
 */
export function toggleMasterArmGuard(state: ChairFlySystems): ChairFlySystems {
  const nextOpen = !state.masterArmGuardOpen;
  return {
    ...state,
    masterArmGuardOpen: nextOpen,
    masterArm: nextOpen ? state.masterArm : false,
  };
}

export function isAvionicsBusLive(state: ChairFlySystems): boolean {
  const hasGen = state.leftEngineRpm >= 0.45 || state.rightEngineRpm >= 0.45 || state.apuSpool >= 0.65;
  return (state.batteryOn || hasGen) && state.avionicsPower;
}

export function getEnginePowerFactor(state: ChairFlySystems): number {
  const l = state.leftEngineRpm >= 0.50 ? 0.5 : 0;
  const r = state.rightEngineRpm >= 0.50 ? 0.5 : 0;
  return l + r;
}

/**
 * Steps the Cold-Start Electrical, APU, Twin Saturn AL-31FP Engine Spool, Hydraulics,
 * Canopy Actuator, and SAS Auto-Trim Hold timers deterministically.
 */
export function stepChairFlyBus(
  state: ChairFlySystems,
  dt: number,
  throttleCmd: number,
): ChairFlySystems {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  const next = { ...state };

  // 1. APU Spool (requires Battery Master ON)
  const apuTarget = next.batteryOn && next.apuSwitch ? 1.0 : 0.0;
  const apuRate = apuTarget > next.apuSpool ? 0.28 : 0.35;
  next.apuSpool = clampVal(next.apuSpool + Math.sign(apuTarget - next.apuSpool) * Math.min(Math.abs(apuTarget - next.apuSpool), apuRate * safeDt), 0, 1);

  // Bleed-air start pressure available from APU (>60%) or cross-bleed from other running engine (>55%)
  const bleedForLeft = next.apuSpool >= 0.60 || next.rightEngineRpm >= 0.55;
  const bleedForRight = next.apuSpool >= 0.60 || next.leftEngineRpm >= 0.55;

  const targetActiveRpm = 0.62 + clampVal(throttleCmd, 0, 1.15) * 0.34;

  // 2. Left AL-31FP Engine Spool
  if (next.leftEngineFuel && (next.leftEngineRpm >= 0.52 || (next.leftEngineStarter && bleedForLeft))) {
    const rate = next.leftEngineRpm < 0.60 ? 0.24 : 0.55;
    next.leftEngineRpm = clampVal(next.leftEngineRpm + (targetActiveRpm - next.leftEngineRpm) * Math.min(1, rate * safeDt * 2.4), 0, 1);
    if (next.leftEngineRpm >= 0.60) next.leftEngineStarter = false;
  } else {
    next.leftEngineRpm = clampVal(next.leftEngineRpm - 0.18 * safeDt, 0, 1);
  }

  // 3. Right AL-31FP Engine Spool
  if (next.rightEngineFuel && (next.rightEngineRpm >= 0.52 || (next.rightEngineStarter && bleedForRight))) {
    const rate = next.rightEngineRpm < 0.60 ? 0.24 : 0.55;
    next.rightEngineRpm = clampVal(next.rightEngineRpm + (targetActiveRpm - next.rightEngineRpm) * Math.min(1, rate * safeDt * 2.4), 0, 1);
    if (next.rightEngineRpm >= 0.60) next.rightEngineStarter = false;
  } else {
    next.rightEngineRpm = clampVal(next.rightEngineRpm - 0.18 * safeDt, 0, 1);
  }

  // 4. Dual Hydraulic Pressure (3000 PSI nominal once either engine >= 50%)
  const targetHyd = Math.max(next.leftEngineRpm, next.rightEngineRpm) >= 0.45 ? 3000 : next.apuSpool * 950;
  next.hydraulicPsi = clampVal(next.hydraulicPsi + (targetHyd - next.hydraulicPsi) * Math.min(1, safeDt * 1.8), 0, 3000);

  // 5. Bubble Canopy Hydraulic Actuator (0 = closed, 1 = raised)
  const canopyTarget = next.canopyClosed ? 0 : 1;
  next.canopyAngle = clampVal(
    next.canopyAngle + Math.sign(canopyTarget - next.canopyAngle) * Math.min(Math.abs(canopyTarget - next.canopyAngle), 0.55 * safeDt),
    0,
    1,
  );

  // 6. Auto-drop radar mode if avionics/radar power turned off
  if (!isAvionicsBusLive(next) || !next.radarPower) {
    next.radarMode = 'OFF';
  } else if (next.radarPower && next.radarMode === 'OFF') {
    next.radarMode = 'TWS';
  }

  // 7. SAS Auto-Trim Hold countdown when pilot releases virtual stick to touch switches
  if (next.sasTrimHoldTimer > 0) {
    next.sasTrimHoldTimer = Math.max(0, next.sasTrimHoldTimer - safeDt);
  }

  return next;
}

export interface ColdStartChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export function evaluateColdStartChecklist(state: ChairFlySystems): ColdStartChecklistItem[] {
  return [
    { id: 'bat', label: '1. BATTERY MASTER · ON', done: state.batteryOn },
    { id: 'apu', label: '2. APU SPOOL > 60%', done: state.apuSpool >= 0.60 || (state.leftEngineRpm >= 0.55 && state.rightEngineRpm >= 0.55) },
    { id: 'engL', label: '3. LEFT AL-31FP FUEL + START', done: state.leftEngineRpm >= 0.55 },
    { id: 'engR', label: '4. RIGHT AL-31FP FUEL + START', done: state.rightEngineRpm >= 0.55 },
    { id: 'avio', label: '5. AVIONICS & HUD BUS · ON', done: isAvionicsBusLive(state) },
    { id: 'rdr', label: '6. N011M RADAR POWER · ON', done: state.radarPower && state.radarMode !== 'OFF' },
    { id: 'canopy', label: '7. CANOPY SEALED & LOCKED', done: state.canopyClosed && state.canopyAngle < 0.05 },
    { id: 'brk', label: '8. PARKING BRAKE · RELEASE', done: !state.parkingBrake },
  ];
}
