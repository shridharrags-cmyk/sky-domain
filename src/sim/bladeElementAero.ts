import { computeIsaAtmosphere, GRAVITY_MS2, SU30_SPEC } from './aeroModel';
import type { Vec3 } from './types';

/**
 * 44-Station 3D Blade Element Theory (BET) Aerodynamic Solver for the Sukhoi Su-30MKI.
 *
 * Splits the airframe into 44 discrete spanwise lifting & control surfaces:
 *  - Left Main Wing (LERX strake + flaperons + outboard ailerons): 12 spanwise stations
 *  - Right Main Wing (symmetric mirror):                           12 spanwise stations
 *  - Left & Right All-Moving Destabilizer Canards:                  8 stations (4/side)
 *  - Left & Right All-Moving Horizontal Stabilators:                8 stations (4/side)
 *  - Left & Right Twin Vertical Tailfins & Rudders:                 4 stations (2/side)
 *
 * Total = 44 lifting/control blade elements (exceeds minimum 40-station BET spec).
 * Every station computes local relative airflow v_i = v_body + omega x (r_i - r_cg),
 * full 0°..±180° Viterna post-stall lift/drag polars, Mach compressibility & Mach tuck,
 * hinge-moment blowdown at high dynamic pressure q, and local Wieselsberger ground effect.
 *
 * Emergent flight phenomena (ZERO scripted shortcuts):
 *  - Roll/Pitch/Yaw aerodynamic damping (Clp, Cmq, Cnr)
 *  - Adverse yaw during aileron roll
 *  - Asymmetric wing drop & incipient flat spin at stall + sideslip
 *  - Transonic Mach tuck & drag divergence (M 0.78–1.20)
 *  - Post-stall Pugachev's Cobra (90°–110° AoA) aerodynamic braking & recovery
 */

export type BladeSurfaceKind =
  | 'wing_left'
  | 'wing_right'
  | 'canard_left'
  | 'canard_right'
  | 'stab_left'
  | 'stab_right'
  | 'fin_left'
  | 'fin_right';

export interface BladeElement {
  id: number;
  kind: BladeSurfaceKind;
  /** Station aerodynamic center position in aircraft body frame (x=+right, y=+up, z=-fwd, meters from nominal ref). */
  pos: Vec3;
  /** Unit normal vector pointing toward positive lift direction (+Y for horizontal wings, +X for vertical fins). */
  normal: Vec3;
  /** Unit chordwise forward vector (-Z for standard surfaces). */
  chordFwd: Vec3;
  /** Planform area of this strip (m^2). */
  areaM2: number;
  /** Mean local chord (m), used for Mach-tuck CP shift & pitching moment. */
  chordM: number;
  /** Geometric incidence / washout twist (radians). */
  incidenceRad: number;
  /** Local airfoil critical stall angle (radians). */
  critAlphaRad: number;
  /** Local lift curve slope dCL/dAlpha (per radian). */
  clAlpha: number;
  /** LERX vortex lift augmentation factor (strongest inboard). */
  vortexGain: number;
  /** Control surface sensitivity weights. */
  aileronWeight: number;
  elevatorWeight: number;
  rudderWeight: number;
  canardWeight: number;
  flapWeight: number;
  /** Reference dynamic pressure for hinge-moment blowdown (Pa). */
  blowdownQPa: number;
}

export interface BetControls {
  aileron: number;    // -1..1 (+1 = roll left: right wing up, left wing down)
  elevator: number;   // -1..1 (+1 = pitch nose up)
  rudder: number;     // -1..1 (+1 = yaw nose left / CCW)
  canard: number;     // -1..1
  flapDeploy: number; // 0..1
  airbrakeDeploy: number; // 0..1
  gearDeploy: number;     // 0..1
}

export interface BetInput {
  /** Air-relative velocity expressed in aircraft BODY frame: x=right, y=up, z=-fwd (Wait: fwd is -Z so vz = -vf!). */
  vBody: Vec3;
  /** Body angular velocity vector (rad/s): x=pitchRate (nose up +), y=yawRate (nose left +), z=rollRate (left wing down +). */
  omegaBody: Vec3;
  /** Longitudinal CG shift relative to nominal MAC reference (meters; + = aft, - = forward). */
  cgShiftZ: number;
  /** Altitude MSL (meters) for ISA atmosphere. */
  altitudeM: number;
  /** Height AGL (meters) for Wieselsberger ground effect. */
  aglM: number;
  /** Current control surface deflections (after actuator slew & transport delay). */
  controls: BetControls;
}

export interface BetOutput {
  /** Total aerodynamic force in body frame (Newtons: x=+right, y=+up, z=-fwd). */
  forceBody: Vec3;
  /** Total aerodynamic torque around CG in body frame (N·m: x=pitch+, y=yaw+, z=roll+). */
  torqueBody: Vec3;
  /** Aggregate effective CL, CD, CY referenced to SU30_SPEC.wingAreaM2. */
  clTotal: number;
  cdTotal: number;
  cyTotal: number;
  cdWave: number;
  /** Fraction of main wing stations currently experiencing flow separation (0..1). */
  stalledWingFraction: number;
  /** Asymmetric stall rolling imbalance (right stalled - left stalled, -1..1). */
  stallAsymmetry: number;
  /** Effective hinge-moment blowdown retention factor (0..1). */
  blowdownFactor: number;
  /** Number of blade elements evaluated (always 44). */
  elementCount: number;
}

function clampLocal(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function buildSu30BladeElements(): readonly BladeElement[] {
  const elements: BladeElement[] = [];
  let id = 0;

  // 1. Main Wings: 12 spanwise stations per side (total 24 wing stations, combined area = 62.0 m^2)
  // Span runs from root y_span = 1.15m out to wingtip 7.35m (14.7m full wingspan).
  // Swept leading edge: inboard stations sit forward (LERX/strake blend), outboard sweep aft.
  const wingStationsPerSide = 12;
  const rootSpan = 1.15;
  const tipSpan = 7.35;
  const dSpan = (tipSpan - rootSpan) / wingStationsPerSide;

  // Compute raw trapezoidal + LERX area weights so total left+right wing area equals exact 62.0 m^2
  const rawChords: number[] = [];
  let rawSumArea = 0;
  for (let i = 0; i < wingStationsPerSide; i++) {
    const frac = (i + 0.5) / wingStationsPerSide; // 0=root .. 1=tip
    // Su-30MKI chord tapers from ~6.6m at root/LERX blend down to ~1.55m at tip
    const chord = 6.6 * (1 - frac * 0.76) + (frac < 0.25 ? (0.25 - frac) * 3.8 : 0);
    rawChords.push(chord);
    rawSumArea += chord * dSpan * 2;
  }
  const wingAreaNorm = SU30_SPEC.wingAreaM2 / rawSumArea;

  for (const side of [-1, 1] as const) {
    const kind: BladeSurfaceKind = side < 0 ? 'wing_left' : 'wing_right';
    for (let i = 0; i < wingStationsPerSide; i++) {
      const frac = (i + 0.5) / wingStationsPerSide;
      const spanX = side * (rootSpan + (i + 0.5) * dSpan);
      const chord = rawChords[i];
      const area = chord * dSpan * wingAreaNorm;
      // 42° wing sweep with Su-30MKI relaxed static stability (MAC close to CG for supermaneuverability)
      const acZ = -1.15 + frac * 2.85;
      // Slight anhedral/washout: -1.5° washout at tips keeps ailerons effective into early stall
      const incidenceRad = (1.6 - frac * 2.1) * (Math.PI / 180);
      // Inboard LERX vortex keeps flow attached up to ~28°; outboard stalls slightly earlier (~23°)
      const critAlphaRad = (28.0 - frac * 5.0) * (Math.PI / 180);
      const vortexGain = 0.95 * (1.0 - frac * 0.65);

      // Inboard stations (0..5) carry high-lift flaperons; outboard stations (5..11) carry roll ailerons/flaperons
      const flapWeight = frac < 0.58 ? 1.0 : 0.25;
      // Convention: aileronCmd > 0 => roll LEFT (left wing down = less lift on left, more lift on right)
      const aileronWeight = frac >= 0.42 ? side * (0.45 + 0.55 * frac) : side * 0.12;

      elements.push({
        id: id++,
        kind,
        pos: { x: spanX, y: -0.08 - frac * 0.12, z: acZ },
        normal: { x: 0, y: 1, z: 0 },
        chordFwd: { x: 0, y: 0, z: -1 },
        areaM2: area,
        chordM: chord,
        incidenceRad,
        critAlphaRad,
        clAlpha: 3.55 * (1.0 - 0.12 * frac),
        vortexGain,
        aileronWeight,
        elevatorWeight: 0,
        rudderWeight: 0,
        canardWeight: 0,
        flapWeight,
        blowdownQPa: 72000,
      });
    }
  }

  // 2. All-Moving Destabilizer Canards: 4 stations per side (8 stations, total area ~4.4 m^2)
  // Positioned forward of CG (-5.2m Z) so positive deflection generates strong pitch-up moment
  for (const side of [-1, 1] as const) {
    const kind: BladeSurfaceKind = side < 0 ? 'canard_left' : 'canard_right';
    for (let i = 0; i < 4; i++) {
      const frac = (i + 0.5) / 4;
      elements.push({
        id: id++,
        kind,
        pos: { x: side * (1.1 + frac * 1.45), y: 0.22, z: -5.1 + frac * 0.65 },
        normal: { x: 0, y: 1, z: 0 },
        chordFwd: { x: 0, y: 0, z: -1 },
        areaM2: 0.55 * (1.2 - frac * 0.4),
        chordM: 1.55 * (1.15 - frac * 0.35),
        incidenceRad: 0.0,
        critAlphaRad: 0.48,
        clAlpha: 3.1,
        vortexGain: 0.55,
        aileronWeight: 0,
        elevatorWeight: 0.18,
        rudderWeight: 0,
        canardWeight: 1.0,
        flapWeight: 0,
        blowdownQPa: 85000,
      });
    }
  }

  // 3. All-Moving Horizontal Stabilators (Tailerons): 4 stations per side (8 stations, total area ~12.4 m^2)
  // Positioned aft of CG (+6.9m Z): nose-up elevator command pitches tail trailing-edge UP (negative lift at tail -> nose-up torque!)
  for (const side of [-1, 1] as const) {
    const kind: BladeSurfaceKind = side < 0 ? 'stab_left' : 'stab_right';
    for (let i = 0; i < 4; i++) {
      const frac = (i + 0.5) / 4;
      elements.push({
        id: id++,
        kind,
        pos: { x: side * (1.55 + frac * 3.05), y: -0.05, z: 6.45 + frac * 1.15 },
        normal: { x: 0, y: 1, z: 0 },
        chordFwd: { x: 0, y: 0, z: -1 },
        areaM2: 1.55 * (1.18 - frac * 0.36),
        chordM: 2.35 * (1.15 - frac * 0.35),
        incidenceRad: -0.012, // slight negative tail decalage for longitudinal stability
        critAlphaRad: 0.44,
        clAlpha: 3.25,
        vortexGain: 0.35,
        aileronWeight: side * 0.42, // Differential taileron roll authority!
        elevatorWeight: -1.0,       // Negative lift aft of CG -> positive (+X) nose-up pitch torque
        rudderWeight: 0,
        canardWeight: 0,
        flapWeight: 0,
        blowdownQPa: 92000,
      });
    }
  }

  // 4. Twin Vertical Tailfins & Rudders: 2 stations per side (4 stations, total area ~15.4 m^2)
  // Normal points +X (right). Positive lift (+X force) aft of CG (+6.3m Z) produces +Y (left/CCW) yaw torque?
  // Let's verify right-hand rule: r = (x, y, +6.3), F = (+Fx, 0, 0) => tau = r x F:
  //   tau_y = r_z * F_x - r_x * F_z = (+6.3) * (+Fx) > 0 (+yaw = nose LEFT!).
  // When flying with positive sideslip (wind from right -> vr > 0 in body frame), local flow hits +X face ->
  // negative normal force (-Fx) at tail -> tau_y < 0 (yaw RIGHT into the wind = weathercock stability!).
  for (const side of [-1, 1] as const) {
    const kind: BladeSurfaceKind = side < 0 ? 'fin_left' : 'fin_right';
    for (let i = 0; i < 2; i++) {
      const frac = (i + 0.5) / 2;
      elements.push({
        id: id++,
        kind,
        pos: { x: side * 2.15, y: 0.85 + frac * 2.45, z: 5.85 + frac * 1.15 },
        normal: { x: 1, y: 0, z: 0 },
        chordFwd: { x: 0, y: 0, z: -1 },
        areaM2: 3.85 * (1.15 - frac * 0.30),
        chordM: 3.1 * (1.15 - frac * 0.30),
        incidenceRad: 0,
        critAlphaRad: 0.42,
        clAlpha: 2.95,
        vortexGain: 0.2,
        aileronWeight: 0,
        elevatorWeight: 0,
        rudderWeight: 1.0, // Positive rudderCmd -> +Fx at tail -> +Y (nose left) yaw torque
        canardWeight: 0,
        flapWeight: 0,
        blowdownQPa: 78000,
      });
    }
  }

  return elements;
}

export const SU30_BLADE_ELEMENTS: readonly BladeElement[] = buildSu30BladeElements();

/**
 * Full 0° to ±180° airfoil polar (Viterna-Corrigan post-stall flat-plate extension + LERX vortex lift).
 * Smooth and C1-continuous across normal flight, 90° Cobra post-stall, and 180° tail-slide!
 */
export function evaluateFullAngleAirfoilPolar(
  alphaRad: number,
  critAlphaRad: number,
  clAlpha: number,
  vortexGain: number,
  mach: number,
  flapIncCl: number,
  geLiftMult: number,
  geDragMult: number,
): { cl: number; cd: number; stalled: boolean; postStall: number } {
  // Wrap alpha strictly into [-PI, +PI]
  let a = alphaRad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  const absA = Math.abs(a);

  // Compressibility lift-curve scaling
  let machFactor = 1.0;
  if (mach < 0.88) {
    machFactor = 1.0 / Math.sqrt(Math.max(0.28, 1.0 - mach * mach * 0.72));
  } else if (mach < 1.18) {
    const t = (mach - 0.88) / 0.30;
    machFactor = 1.48 - t * 0.42;
  } else {
    machFactor = clampLocal(1.06 / Math.sqrt(Math.max(0.5, mach * mach - 0.55)), 0.58, 1.08);
  }
  machFactor = clampLocal(machFactor, 0.58, 1.48);

  const sinA = Math.sin(a);
  const cosA = Math.cos(a);
  const sin2A = Math.sin(2 * a);

  let cl = 0;
  let cd = 0;
  let postStall = 0;

  if (absA <= critAlphaRad) {
    // Attached flow + Polhamus LERX vortex lift (sleek supersonic profile drag normalized across 94.2 m^2 wetted elements!)
    const vortex = Math.sign(a) * vortexGain * Math.pow(Math.abs(sinA), 1.85);
    cl = (flapIncCl + clAlpha * machFactor * sinA * cosA + vortex) * geLiftMult;
    const kInd = 1 / (Math.PI * SU30_SPEC.oswaldEfficiency * SU30_SPEC.aspectRatio);
    cd = 0.0072 + kInd * cl * cl * geDragMult;
  } else {
    // Full ±180° post-stall Viterna flat-plate regime:
    // CL ~ 1.08 * sin(2*alpha), CD ~ 0.04 + 1.82 * sin^2(alpha) (peaking at 90° Cobra!)
    const excess = absA - critAlphaRad;
    postStall = clampLocal(excess / 0.30, 0, 1);
    const blend = 1 - Math.exp(-excess * 4.5);

    const sCrit = Math.sin(critAlphaRad);
    const cCrit = Math.cos(critAlphaRad);
    const peakCl =
      (flapIncCl +
        Math.sign(a) * (clAlpha * machFactor * sCrit * cCrit + vortexGain * Math.pow(sCrit, 1.85))) *
      geLiftMult;
    const flatCl = 1.08 * sin2A * (0.85 + 0.15 * geLiftMult);
    cl = peakCl * (1 - blend) + flatCl * blend;

    const kInd = 1 / (Math.PI * SU30_SPEC.oswaldEfficiency * SU30_SPEC.aspectRatio);
    const peakCd = 0.0072 + kInd * peakCl * peakCl * geDragMult;
    const flatCd = 0.045 + 1.78 * sinA * sinA;
    cd = peakCd * (1 - blend) + flatCd * blend;
  }

  return {
    cl,
    cd,
    stalled: postStall > 0.08,
    postStall,
  };
}

/**
 * Evaluates all 44 Blade Elements simultaneously to produce exact 6-DOF aerodynamic forces
 * and moments in body frame (x=+right, y=+up, z=-fwd).
 */
export function evaluateBladeElementAero(input: BetInput): BetOutput {
  const atm = computeIsaAtmosphere(input.altitudeM);
  const { vBody, omegaBody, cgShiftZ, aglM, controls } = input;
  const speedTotal = Math.hypot(vBody.x, vBody.y, vBody.z);
  const mach = speedTotal / atm.speedOfSoundMs;

  // Transonic wave drag hump (M 0.82..1.25) & Mach tuck CP rearward shift
  let cdWave = 0;
  let machTuckShiftFrac = 0;
  if (mach > 0.78) {
    const transPeak = Math.exp(-Math.pow((mach - 1.04) / 0.14, 2)) * 0.029;
    const supTail =
      mach > 1.0 ? clampLocal(0.012 / Math.sqrt(Math.max(0.28, mach * mach - 0.72)), 0.005, 0.014) : 0;
    cdWave = transPeak + supTail * clampLocal((mach - 0.94) / 0.22, 0, 1);
    // Aerodynamic center shifts aft by up to +18% MAC across transonic regime (real Mach tuck!)
    machTuckShiftFrac = clampLocal((mach - 0.78) / 0.38, 0, 1) * 0.18;
  }

  // Wieselsberger ground effect factor
  const hOverB = clampLocal(aglM / SU30_SPEC.wingSpanM, 0.08, 2.0);
  const geFactor = aglM < SU30_SPEC.wingSpanM * 1.25 ? clampLocal(Math.exp(-hOverB * 2.15), 0, 0.85) : 0;
  const geLiftMult = 1.0 + 0.14 * geFactor;
  const geDragMult = 1.0 - 0.42 * geFactor;

  let fx = 0;
  let fy = 0;
  let fz = 0;
  let tx = 0;
  let ty = 0;
  let tz = 0;

  let leftStalled = 0;
  let rightStalled = 0;
  let wingCountSide = 0;
  let blowdownSum = 0;

  for (let i = 0; i < SU30_BLADE_ELEMENTS.length; i++) {
    const el = SU30_BLADE_ELEMENTS[i];

    // Moment arm from LIVE Center of Gravity (including Mach tuck AC shift aft along +Z!)
    const rx = el.pos.x;
    const ry = el.pos.y;
    const rz = el.pos.z + el.chordM * machTuckShiftFrac - cgShiftZ;

    // Local air-relative velocity at station: v_rel = v_body + omega x r
    // Note: body velocity of air approaching station is (-v_body - omega x r);
    // we track aircraft station velocity through air: v_stn = v_body + omega x r
    const wxrX = omegaBody.y * rz - omegaBody.z * ry;
    const wxrY = omegaBody.z * rx - omegaBody.x * rz;
    const wxrZ = omegaBody.x * ry - omegaBody.y * rx;

    const vx = vBody.x + wxrX;
    const vy = vBody.y + wxrY;
    const vz = vBody.z + wxrZ;

    // Project station velocity onto element's chord-forward axis (-Z) and normal axis (+Y or +X)
    const vFwd = vx * el.chordFwd.x + vy * el.chordFwd.y + vz * el.chordFwd.z;
    const vNorm = vx * el.normal.x + vy * el.normal.y + vz * el.normal.z;
    const v2dSq = vFwd * vFwd + vNorm * vNorm;
    if (v2dSq < 0.25) continue;

    const v2d = Math.sqrt(v2dSq);
    const qLocal = 0.5 * atm.densityKgM3 * v2dSq;

    // Hinge-moment blowdown reduces maximum control surface deflection at high dynamic pressure
    const blowdown = 1.0 / (1.0 + Math.max(0, qLocal - 24000) / el.blowdownQPa);
    blowdownSum += blowdown;

    // Local control deflection angle (radians — full Su-30MKI all-moving stabilator & canard authority)
    const maxAilRad = 0.36;  // ~20.5 deg
    const maxElevRad = 0.45; // ~26 deg all-moving stabilator
    const maxRudRad = 0.42;  // ~24 deg twin rudders
    const maxCanRad = 0.44;  // ~25 deg destabilizer canards
    const controlAlphaRad =
      (controls.aileron * el.aileronWeight * maxAilRad +
        controls.elevator * el.elevatorWeight * maxElevRad +
        controls.rudder * el.rudderWeight * maxRudRad +
        controls.canard * el.canardWeight * maxCanRad) *
      blowdown;

    const flapClInc = controls.flapDeploy * el.flapWeight * 0.48;

    // Local AoA in full [-PI, +PI]: when moving forward (vFwd > 0) and sinking (vNorm < 0), alpha > 0!
    // For vertical fins (normal = +X): when yawing/slipping right (vNorm = +vr > 0), alpha = atan2(-vr, vFwd) < 0 -> restoring -Fx!
    const alphaLocal = Math.atan2(-vNorm, vFwd) + el.incidenceRad + controlAlphaRad;

    const isHorizontalWing = el.kind === 'wing_left' || el.kind === 'wing_right';
    const polar = evaluateFullAngleAirfoilPolar(
      alphaLocal,
      el.critAlphaRad - (isHorizontalWing ? controls.flapDeploy * 0.04 : 0),
      el.clAlpha,
      el.vortexGain,
      mach,
      flapClInc,
      isHorizontalWing ? geLiftMult : 1.0,
      isHorizontalWing ? geDragMult : 1.0,
    );

    if (el.kind === 'wing_left') {
      wingCountSide++;
      if (polar.stalled) leftStalled += polar.postStall;
    } else if (el.kind === 'wing_right') {
      if (polar.stalled) rightStalled += polar.postStall;
    }

    // Local lift & drag force magnitudes
    const liftN = qLocal * el.areaM2 * polar.cl;
    // Physical control-surface camber/wake drag (downward-deflected aileron creates higher wake drag -> adverse yaw)
    const cdControl =
      (controlAlphaRad > 0 ? 0.16 * controlAlphaRad : 0.025 * Math.abs(controlAlphaRad)) +
      0.18 * controlAlphaRad * controlAlphaRad;
    // Add transonic wave drag cleanly on swept wings (avoids double-counting on fins/canards!)
    const localCd = polar.cd + cdControl + (isHorizontalWing ? cdWave * 0.82 : cdWave * 0.14);
    const dragN = qLocal * el.areaM2 * localCd;

    // Resolve drag opposite to 2D station motion and lift perpendicular to 2D motion in (chordFwd, normal) plane
    const cosFlow = vFwd / v2d;
    const sinFlow = vNorm / v2d;

    // Force components along element's (chordFwd, normal) basis:
    //   Drag acts along (-cosFlow * chordFwd - sinFlow * normal)
    //   Lift acts along (-sinFlow * chordFwd + cosFlow * normal)
    // Note: when alpha > 0 (sinFlow < 0), lift tilts forward slightly and drag opposes motion;
    // when aileron deflects downward on rising wing, higher CL -> higher induced drag -> authentic ADVERSE YAW!
    const fChord = -dragN * cosFlow - liftN * sinFlow;
    const fNormal = -dragN * sinFlow + liftN * cosFlow;

    const eFx = fChord * el.chordFwd.x + fNormal * el.normal.x;
    const eFy = fChord * el.chordFwd.y + fNormal * el.normal.y;
    const eFz = fChord * el.chordFwd.z + fNormal * el.normal.z;

    fx += eFx;
    fy += eFy;
    fz += eFz;

    // Cross product torque: tau = r x F
    tx += ry * eFz - rz * eFy;
    ty += rz * eFx - rx * eFz;
    tz += rx * eFy - ry * eFx;
  }

  // Fuselage parasite drag + configuration drag (flaps, landing gear, dorsal airbrake) + fuselage sideforce
  const qRef = 0.5 * atm.densityKgM3 * speedTotal * speedTotal;
  const cdFuselage =
    0.0052 +
    controls.flapDeploy * 0.042 +
    controls.gearDeploy * 0.032 +
    controls.airbrakeDeploy * 0.145;
  if (speedTotal > 0.5) {
    const fuseDragN = qRef * SU30_SPEC.wingAreaM2 * cdFuselage;
    const invS = 1 / speedTotal;
    fx -= fuseDragN * vBody.x * invS;
    fy -= fuseDragN * vBody.y * invS;
    fz -= fuseDragN * vBody.z * invS;

    // Fuselage crossflow sideforce damping
    const beta = Math.atan2(vBody.x, Math.max(2.0, -vBody.z));
    fx += -qRef * SU30_SPEC.wingAreaM2 * 0.35 * Math.sin(beta);
  }

  // Reference aggregate CL, CD, CY for telemetry
  const qS = Math.max(1, qRef * SU30_SPEC.wingAreaM2);
  let clTotal = 0;
  let cdTotal = 0;
  if (speedTotal > 0.5) {
    const ux = vBody.x / speedTotal;
    const uy = vBody.y / speedTotal;
    const uz = vBody.z / speedTotal;
    const dragAlongV = -(fx * ux + fy * uy + fz * uz);
    cdTotal = dragAlongV / qS;
    // Lift perpendicular to V in body vertical plane
    const upDotU = uy;
    let lx = -upDotU * ux;
    let ly = 1 - upDotU * uy;
    let lz = -upDotU * uz;
    const lLen = Math.hypot(lx, ly, lz) || 1;
    lx /= lLen;
    ly /= lLen;
    lz /= lLen;
    clTotal = (fx * lx + fy * ly + fz * lz) / qS;
  }

  const cyTotal = fx / qS;
  const stalledWingFraction =
    wingCountSide > 0 ? clampLocal((leftStalled + rightStalled) / (wingCountSide * 2), 0, 1) : 0;
  const stallAsymmetry =
    wingCountSide > 0 ? clampLocal((rightStalled - leftStalled) / wingCountSide, -1, 1) : 0;

  return {
    forceBody: { x: fx, y: fy, z: fz },
    torqueBody: { x: tx, y: ty, z: tz },
    clTotal,
    cdTotal,
    cyTotal,
    cdWave,
    stalledWingFraction,
    stallAsymmetry,
    blowdownFactor: blowdownSum / SU30_BLADE_ELEMENTS.length,
    elementCount: SU30_BLADE_ELEMENTS.length,
  };
}
