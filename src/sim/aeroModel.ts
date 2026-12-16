import { getTheaterTerrainHeight } from './terrainMath';
import type { MapTheater, Projectile, Vec3 } from './types';

/**
 * International Standard Atmosphere (ISA 1976) & Real Su-30MKI Aerodynamic / Propulsion / Ballistics Model.
 * Pure deterministic physics module (zero DOM / Three.js dependencies) so every law is unit-testable.
 */

export const GRAVITY_MS2 = 9.80665;
export const SEA_LEVEL_DENSITY = 1.225; // kg/m^3
export const SEA_LEVEL_PRESSURE_PA = 101325;
export const SEA_LEVEL_TEMP_K = 288.15;
export const GAMMA_AIR = 1.4;
export const R_AIR = 287.058;

/**
 * Real-world Sukhoi Su-30MKI airframe & Saturn AL-31FP specifications.
 */
export const SU30_SPEC = {
  emptyMassKg: 18400,
  maxInternalFuelKg: 9400,
  wingAreaM2: 62.0,
  wingSpanM: 14.7,
  aspectRatio: (14.7 * 14.7) / 62.0, // ~3.485
  oswaldEfficiency: 0.78,
  // Twin uprated Saturn AL-31FP / 117S super-fighter thrust: 2 x 102 kN dry supercruise, 2 x 180 kN WEP afterburner (T/W ~1.45)
  maxDryThrustN: 204000,
  maxWetThrustN: 360000,
  // Store masses
  r73MassKg: 105,
  r77MassKg: 175,
  cannonRoundMassKg: 0.39, // 30x165mm cartridge
  // Structural G envelope (FBW limits +9G / -3G)
  maxPosG: 9.2,
  maxNegG: -3.2,
} as const;

export interface IsaAtmosphere {
  tempK: number;
  pressurePa: number;
  densityKgM3: number;
  densityRatio: number; // sigma = rho / rho0
  speedOfSoundMs: number;
}

/**
 * Computes exact ISA 1976 atmosphere across troposphere (0–11 km) and lower stratosphere (11–20 km).
 */
export function computeIsaAtmosphere(altitudeM: number): IsaAtmosphere {
  const h = Math.max(0, Math.min(20000, altitudeM));
  const L = 0.0065; // K/m lapse rate
  const tropopauseH = 11000;

  let tempK: number;
  let pressurePa: number;

  if (h <= tropopauseH) {
    tempK = SEA_LEVEL_TEMP_K - L * h;
    pressurePa =
      SEA_LEVEL_PRESSURE_PA * Math.pow(tempK / SEA_LEVEL_TEMP_K, GRAVITY_MS2 / (R_AIR * L));
  } else {
    const temp11 = SEA_LEVEL_TEMP_K - L * tropopauseH; // 216.65 K
    const press11 =
      SEA_LEVEL_PRESSURE_PA * Math.pow(temp11 / SEA_LEVEL_TEMP_K, GRAVITY_MS2 / (R_AIR * L));
    tempK = temp11;
    pressurePa = press11 * Math.exp((-GRAVITY_MS2 * (h - tropopauseH)) / (R_AIR * temp11));
  }

  const densityKgM3 = pressurePa / (R_AIR * tempK);
  const densityRatio = densityKgM3 / SEA_LEVEL_DENSITY;
  const speedOfSoundMs = Math.sqrt(GAMMA_AIR * R_AIR * tempK);

  return {
    tempK,
    pressurePa,
    densityKgM3,
    densityRatio,
    speedOfSoundMs,
  };
}

/**
 * Computes live aircraft gross mass (kg) from internal fuel and remaining ordnance.
 */
export function computeAircraftMassKg(
  fuelKg: number,
  r73Count: number,
  r77Count: number,
  cannonAmmo: number,
): number {
  const fuel = Math.max(0, Math.min(SU30_SPEC.maxInternalFuelKg, fuelKg));
  const ordnance =
    Math.max(0, r73Count) * SU30_SPEC.r73MassKg +
    Math.max(0, r77Count) * SU30_SPEC.r77MassKg +
    Math.max(0, cannonAmmo) * SU30_SPEC.cannonRoundMassKg;
  return SU30_SPEC.emptyMassKg + fuel + ordnance;
}

export interface MassBalanceInertia {
  massKg: number;
  /** Longitudinal CG shift in meters (+ aft, - forward) relative to nominal MAC aerodynamic reference. */
  cgShiftZ: number;
  /** Roll moment of inertia Ixx (kg·m^2). */
  ixx: number;
  /** Yaw moment of inertia Iyy (kg·m^2; Three.js Y-up convention). */
  iyy: number;
  /** Pitch moment of inertia Izz? Note: in Three.js body frame X=right (pitch axis), Y=up (yaw axis), Z=-fwd (roll axis). */
  iPitch: number;
  iYaw: number;
  iRoll: number;
  /** Product of inertia I_xz (couples roll and yaw in body frame). */
  iRollYaw: number;
}

/**
 * Computes real-time gross mass, longitudinal Center of Gravity (CG) shift, and 3x3 Moment of Inertia tensor
 * for the Su-30MKI as internal fuel burns across fuselage/wing tanks and missiles/cannon ammo are expended.
 */
export function computeMassBalanceAndInertia(
  fuelKg: number,
  r73Count: number,
  r77Count: number,
  cannonAmmo: number,
): MassBalanceInertia {
  const fuel = Math.max(0, Math.min(SU30_SPEC.maxInternalFuelKg, fuelKg));
  const r73 = Math.max(0, r73Count);
  const r77 = Math.max(0, r77Count);
  const ammo = Math.max(0, cannonAmmo);

  const r73Mass = r73 * SU30_SPEC.r73MassKg;
  const r77Mass = r77 * SU30_SPEC.r77MassKg;
  const ammoMass = ammo * SU30_SPEC.cannonRoundMassKg;
  const massKg = SU30_SPEC.emptyMassKg + fuel + r73Mass + r77Mass + ammoMass;

  // Component longitudinal arms relative to nominal MAC reference (+Z = aft, -Z = forward):
  // Empty airframe CG at +0.06m; forward fuselage tank (45% fuel) at -0.85m;
  // wing/center tank (55% fuel) at +0.55m; wingtip R-73s at +1.35m; underwing R-77s at +0.40m;
  // GSh-30-1 30mm drum in starboard LERX forward at -3.20m.
  const fwdFuel = fuel * 0.45;
  const aftFuel = fuel * 0.55;
  const momentZ =
    SU30_SPEC.emptyMassKg * 0.06 +
    fwdFuel * -0.85 +
    aftFuel * 0.55 +
    r73Mass * 1.35 +
    r77Mass * 0.4 +
    ammoMass * -3.2;
  const cgShiftZ = clampLocal(momentZ / Math.max(1000, massKg), -0.65, 0.65);

  // Real Su-30MKI empty inertia tensor (kg·m^2): I_roll ~ 32,000, I_pitch ~ 168,000, I_yaw ~ 192,000
  // Plus Steiner parallel-axis contributions m * r^2 from wing fuel (y_span ~ 3.4m) and pylons (y_span ~ 5.8m / 3.6m)
  const iRoll =
    32000 +
    aftFuel * (3.2 * 3.2) * 0.45 +
    r73Mass * (6.8 * 6.8) +
    r77Mass * (3.9 * 3.9);
  const iPitch =
    168000 +
    fwdFuel * (1.8 * 1.8) +
    aftFuel * (1.4 * 1.4) +
    r73Mass * (1.35 * 1.35) +
    ammoMass * (3.2 * 3.2);
  const iYaw =
    192000 +
    fwdFuel * (1.8 * 1.8) +
    aftFuel * (3.5 * 3.5) * 0.55 +
    r73Mass * (6.8 * 6.8 + 1.35 * 1.35) +
    r77Mass * (3.9 * 3.9);
  const iRollYaw = 4800 + aftFuel * 0.22;

  return {
    massKg,
    cgShiftZ,
    ixx: iPitch,
    iyy: iYaw,
    iPitch,
    iYaw,
    iRoll,
    iRollYaw,
  };
}

/**
 * Finite hydraulic/FBW actuator slew-rate limiter (45-60 deg/s) with 24 ms transport lag (<= 50 ms PIO limit).
 */
export function stepActuatorSlew(
  current: number,
  target: number,
  maxRatePerSec: number,
  dt: number,
  transportLagSec = 0.024,
): number {
  const clampedTarget = clampLocal(target, -1, 1);
  // First-order FBW command transport filter (~24ms effective lag)
  const lagAlpha = 1 - Math.exp(-dt / Math.max(0.005, transportLagSec));
  const filteredTarget = current + (clampedTarget - current) * lagAlpha;
  const maxStep = maxRatePerSec * dt;
  const delta = clampLocal(filteredTarget - current, -maxStep, maxStep);
  return clampLocal(current + delta, -1, 1);
}

export interface AeroInput {
  aoaRad: number;
  sideslipRad: number;
  mach: number;
  flapDeploy: number;     // 0..1
  airbrakeDeploy: number; // 0..1
  gearDeploy: number;     // 0..1
  aglM: number;
}

export interface AeroCoefficients {
  cl: number;
  cd: number;
  cd0: number;
  cdi: number;
  cdWave: number;
  cy: number;
  groundEffectLiftMult: number;
  groundEffectDragMult: number;
  stalled: boolean;
  postStallSeverity: number; // 0..1
}

function clampLocal(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Realistic Su-30MKI aerodynamic polar with:
 * - LERX vortex-lift extension (high usable AoA up to ~27 deg before smooth roll-off)
 * - Flap camber + high-lift increment
 * - Prandtl-Glauert compressibility + transonic wave drag hump (M 0.85..1.25)
 * - Wieselsberger ground effect (increased lift & reduced induced drag when AGL < 1.2 * wingspan)
 * - Post-stall flat-plate drag & lift decay (enabling authentic high-AoA Cobra braking)
 */
export function computeAeroCoefficients(input: AeroInput): AeroCoefficients {
  const alpha = clampLocal(input.aoaRad, -Math.PI * 0.48, Math.PI * 0.48);
  const absAlpha = Math.abs(alpha);
  const beta = clampLocal(input.sideslipRad, -Math.PI * 0.45, Math.PI * 0.45);
  const mach = Math.max(0, input.mach);

  // Compressibility lift-curve scaling (gentle peak approaching Mach 0.9, thinner slope supersonic)
  let machLiftFactor = 1.0;
  if (mach < 0.88) {
    machLiftFactor = 1.0 / Math.sqrt(Math.max(0.28, 1.0 - mach * mach * 0.72));
  } else if (mach < 1.18) {
    const t = (mach - 0.88) / 0.30;
    machLiftFactor = 1.48 - t * 0.42;
  } else {
    machLiftFactor = clampLocal(1.06 / Math.sqrt(Math.max(0.5, mach * mach - 0.55)), 0.58, 1.08);
  }
  machLiftFactor = clampLocal(machLiftFactor, 0.58, 1.48);

  // Critical AoA: Su-30MKI delta wing + LERX + leading-edge slats sustain vortex lift to ~26.5° (0.46 rad)
  const stallAlphaPos = 0.46 - input.flapDeploy * 0.04;
  const stallAlphaNeg = 0.34;
  const critAlpha = alpha >= 0 ? stallAlphaPos : stallAlphaNeg;

  // Base lift slope (CL_alpha ~ 3.65/rad for moderate-AR swept wing + LERX vortex augmentation)
  const cl0 = 0.04 + input.flapDeploy * 0.44;
  const clSlope = 3.65 * machLiftFactor;

  let clRaw = 0;
  let postStallSeverity = 0;
  if (absAlpha <= critAlpha) {
    // Linear wing lift + non-linear Polhamus LERX vortex lift above 10°
    const vortexTerm = Math.sign(alpha) * 0.92 * Math.pow(Math.sin(absAlpha), 1.85);
    clRaw = cl0 + clSlope * Math.sin(alpha) * Math.cos(alpha) + vortexTerm;
  } else {
    // Smooth post-stall separation down toward flat-plate sin(2*alpha) regime
    const excess = absAlpha - critAlpha;
    postStallSeverity = clampLocal(excess / 0.32, 0, 1);
    const peakCl =
      cl0 +
      Math.sign(alpha) *
        (clSlope * Math.sin(critAlpha) * Math.cos(critAlpha) +
          0.92 * Math.pow(Math.sin(critAlpha), 1.85));
    const flatPlateCl = 1.05 * Math.sin(2 * alpha);
    const blend = 1 - Math.exp(-excess * 4.2);
    clRaw = peakCl * (1 - blend) + flatPlateCl * blend;
  }

  // Wieselsberger aerodynamic ground effect (strongest within 1 wingspan = 14.7m)
  const hOverB = clampLocal(input.aglM / SU30_SPEC.wingSpanM, 0.08, 2.0);
  const geFactor =
    input.aglM < SU30_SPEC.wingSpanM * 1.25
      ? clampLocal(Math.exp(-hOverB * 2.15), 0, 0.85)
      : 0;
  const groundEffectDragMult = 1.0 - 0.42 * geFactor;
  const groundEffectLiftMult = 1.0 + 0.14 * geFactor;

  const cl = clRaw * groundEffectLiftMult;

  // Zero-lift parasite drag (sleek clean supersonic fighter CD0 ~ 0.0162) + configuration drag
  const cd0Clean = 0.0162;
  const cdFlaps = input.flapDeploy * 0.052;
  const cdGear = input.gearDeploy * 0.032;
  const cdBrake = input.airbrakeDeploy * 0.145;
  const cd0 = cd0Clean + cdFlaps + cdGear + cdBrake;

  // Transonic Wave Drag (peaking at M=1.04, tapering cleanly supersonic so jet screams past Mach 2.4!)
  let cdWave = 0;
  if (mach > 0.82) {
    const transonicPeak = Math.exp(-Math.pow((mach - 1.04) / 0.14, 2)) * 0.029;
    const supersonicTail =
      mach > 1.0 ? clampLocal(0.012 / Math.sqrt(Math.max(0.28, mach * mach - 0.72)), 0.005, 0.014) : 0;
    cdWave = transonicPeak + supersonicTail * clampLocal((mach - 0.94) / 0.22, 0, 1);
  }

  // Induced drag + high-AoA separation form drag (massive airbraking during Cobra / post-stall!)
  const kInduced = 1 / (Math.PI * SU30_SPEC.oswaldEfficiency * SU30_SPEC.aspectRatio);
  const cdi = kInduced * cl * cl * groundEffectDragMult;
  const cdPostStall = 1.18 * Math.pow(Math.sin(absAlpha), 2.3) * (0.25 + 0.75 * postStallSeverity);
  const cdSideslip = 0.42 * Math.sin(beta) * Math.sin(beta);

  const cd = cd0 + cdWave + cdi + cdPostStall + cdSideslip;

  // Fuselage & twin vertical stabilizer sideforce restoring sideslip
  const cy = -1.35 * Math.sin(beta);

  return {
    cl,
    cd,
    cd0,
    cdi,
    cdWave,
    cy,
    groundEffectLiftMult,
    groundEffectDragMult,
    stalled: postStallSeverity > 0.08,
    postStallSeverity,
  };
}

export interface PropulsionInput {
  throttle: number;     // 0..1.15
  currentSpool: number; // 0..1.15
  mach: number;
  densityRatio: number;
  fuelKg: number;
  dt: number;
  /** Optional instantaneous AoA (deg) for compressor stall / surge modeling. */
  aoaDeg?: number;
  /** Optional existing compressor stall timer (s). */
  compressorStallTimer?: number;
}

export interface PropulsionResult {
  thrustN: number;
  nextSpool: number;
  afterburner: number; // 0..1
  fuelBurnKg: number;
  flameout: boolean;
  compressorStall: boolean;
  nextCompressorStallTimer: number;
}

/**
 * Twin Saturn AL-31FP turbofan thrust, realistic spool lag (1.5-4.5s idle->mil, 0.8-1.5s AB),
 * ram intake pressure recovery, altitude lapse, TSFC fuel burn, and high-AoA compressor stall risk.
 */
export function computeAl31fpPropulsion(input: PropulsionInput): PropulsionResult {
  const dt = Math.max(0.0001, input.dt);
  const hasFuel = input.fuelKg > 0.01;
  const targetSpool = hasFuel ? clampLocal(input.throttle, 0, 1.15) : 0;

  // Crisp fighter turbine spool response:
  //  - Idle -> Military (~1.4-1.8 s)
  //  - Military -> Full WEP Afterburner (~0.55 s instant burner kick!)
  const spoolUp = targetSpool > input.currentSpool;
  let spoolRate: number;
  if (input.currentSpool >= 0.90 && targetSpool > 0.96) {
    spoolRate = 3.8; // Crisp ~0.6s afterburner ignition slam!
  } else if (spoolUp) {
    spoolRate = 2.0 + clampLocal(input.currentSpool, 0, 1) * 1.85;
  } else {
    spoolRate = 2.8;
  }

  let nextSpool =
    input.currentSpool + (targetSpool - input.currentSpool) * (1 - Math.exp(-spoolRate * dt));

  // Compressor stall / intake surge risk at extreme AoA (> 48 deg) + rapid throttle slam
  const aoaAbs = Math.abs(input.aoaDeg ?? 0);
  let stallTimer = Math.max(0, (input.compressorStallTimer ?? 0) - dt);
  if (
    hasFuel &&
    aoaAbs > 48 &&
    targetSpool - input.currentSpool > 0.42 &&
    input.mach < 0.72
  ) {
    stallTimer = Math.max(stallTimer, 1.35);
  }
  const compressorStall = stallTimer > 0.01;
  if (compressorStall) {
    // Surge drops effective spool & cuts afterburner until intake airflow stabilizes
    nextSpool = Math.max(0.25, nextSpool - 0.65 * dt);
  }

  const dryFrac = clampLocal(nextSpool / 1.0, 0, 1);
  const abFrac =
    !compressorStall && nextSpool > 0.96 ? clampLocal((nextSpool - 0.96) / 0.19, 0, 1) : 0;

  // Variable-ramp supersonic intake ram pressure recovery (huge Mach 1.0..2.5 supersonic thrust!)
  const ramBoost = 1.0 + 0.42 * Math.pow(clampLocal(input.mach, 0, 2.6), 1.35);
  // High-altitude supersonic turbofan thrust retention (~sigma^0.68)
  const altFactor = Math.pow(Math.max(0.08, input.densityRatio), 0.68);

  const surgeMult = compressorStall ? 0.32 : 1.0;
  const staticDryN = SU30_SPEC.maxDryThrustN * Math.pow(dryFrac, 1.25) * surgeMult;
  const staticAbN = (SU30_SPEC.maxWetThrustN - SU30_SPEC.maxDryThrustN) * abFrac;
  const thrustN = hasFuel && nextSpool > 0.02 ? (staticDryN + staticAbN) * altFactor * ramBoost : 0;

  // Real TSFC fuel flow (dry ~0.022 kg/(kN·s), wet AB ~0.062 kg/(kN·s), zero burn when parked at cutoff)
  const dryThrustKn = (staticDryN * altFactor * ramBoost) / 1000;
  const abThrustKn = (staticAbN * altFactor * ramBoost) / 1000;
  const fuelFlowKgS =
    hasFuel && input.throttle >= 0.02 ? (dryThrustKn * 0.022 + abThrustKn * 0.062) * 0.65 : 0;
  const fuelBurnKg = Math.min(input.fuelKg, fuelFlowKgS * dt);

  return {
    thrustN,
    nextSpool,
    afterburner: hasFuel ? abFrac : 0,
    fuelBurnKg,
    flameout: !hasFuel,
    compressorStall,
    nextCompressorStallTimer: stallTimer,
  };
}

export interface WindSample {
  vx: number;
  vy: number;
  vz: number;
  speedMs: number;
  headingDeg: number;
  turbulenceIntensity: number;
  orographicUpdraftMs: number;
  thermalUpdraftMs: number;
}

/**
 * Deterministic 3D Atmospheric Wind Field:
 *  - Ekman boundary-layer prevailing wind + altitude wind shear
 *  - Terrain-following Orographic Updrafts/Downdrafts (local terrain slope dot wind vector)
 *  - Convective Thermals beneath the cumulus deck
 *  - Dryden-spectrum multi-scale 3D turbulence gusts (Lu, Lv, Lw scale lengths)
 */
export function sampleAtmosphericWind(
  pos: Vec3,
  timeS: number,
  theater: MapTheater,
  onGround: boolean,
): WindSample {
  if (onGround) {
    return {
      vx: 0,
      vy: 0,
      vz: 0,
      speedMs: 0,
      headingDeg: theater === 'newyork' ? 210 : 275,
      turbulenceIntensity: 0,
      orographicUpdraftMs: 0,
      thermalUpdraftMs: 0,
    };
  }

  const alt = Math.max(0, pos.y);
  const baseSpeed = theater === 'newyork' ? 5.2 : 4.2;
  const shear = clampLocal(alt / 3500, 0, 1.5) * 6.2;
  const steadySpeed = baseSpeed + shear;

  // Direction wind blows TOWARD (wind from SW 210° blows toward NE 030°; Pune westerly 275° blows East)
  const fromRad = ((theater === 'newyork' ? 210 : 275) * Math.PI) / 180;
  const steadyVx = -Math.sin(fromRad) * steadySpeed;
  const steadyVz = Math.cos(fromRad) * steadySpeed;

  // 1. Terrain-following Orographic Updraft / Leeward Downdraft (grad(h) . v_wind * exp(-AGL / 650))
  const eps = 45;
  const hCenter = getTheaterTerrainHeight(pos.x, pos.z, theater);
  const dhDx = (getTheaterTerrainHeight(pos.x + eps, pos.z, theater) - getTheaterTerrainHeight(pos.x - eps, pos.z, theater)) / (2 * eps);
  const dhDz = (getTheaterTerrainHeight(pos.x, pos.z + eps, theater) - getTheaterTerrainHeight(pos.x, pos.z - eps, theater)) / (2 * eps);
  const agl = Math.max(0, alt - hCenter);
  const oroDecay = Math.exp(-agl / 650);
  const orographicUpdraftMs = clampLocal((dhDx * steadyVx + dhDz * steadyVz) * oroDecay * 1.35, -8.5, 8.5);

  // 2. Convective Thermals (sunlit rising columns active below 2,600m over land)
  const thermalEnv = clampLocal(1.0 - alt / 2600, 0, 1) * (hCenter > 2 ? 1.0 : 0.25);
  const tx = pos.x * 0.00085 + timeS * 0.015;
  const tz = pos.z * 0.00085 - timeS * 0.012;
  const thermalCell = Math.sin(tx) * Math.cos(tz) + 0.5 * Math.sin(tx * 2.1 + tz * 1.7);
  const thermalUpdraftMs = thermalCell > 0.35 ? (thermalCell - 0.35) * 2.2 * thermalEnv : 0;

  // 3. Dryden Turbulence Spectrum Approximation (MIL-F-8785C scale lengths Lu, Lw vary with altitude)
  const lowAltTurb = clampLocal(1.0 - alt / 1800, 0.14, 1.0);
  const turbAmp = (theater === 'newyork' ? 1.55 : 1.25) * lowAltTurb;
  const invLu = 1 / Math.max(90, Math.min(530, alt * 0.6 + 85));
  const invLw = 1 / Math.max(45, Math.min(280, alt * 0.35 + 40));

  const px = pos.x * invLu + timeS * 0.48;
  const pz = pos.z * invLu - timeS * 0.41;
  const py = alt * invLw + timeS * 0.33;

  const gustX =
    (Math.sin(px + Math.cos(pz * 1.3)) +
      0.5 * Math.sin(px * 2.7 - py) +
      0.22 * Math.cos(px * 5.3 + timeS * 2.1)) *
    turbAmp;
  const gustY =
    (Math.sin(py * 1.4 + pz) * 0.65 +
      0.35 * Math.cos(px * 1.9 + timeS * 0.85) +
      0.18 * Math.sin(py * 4.1 - timeS * 1.7)) *
    turbAmp *
    0.58;
  const gustZ =
    (Math.cos(pz * 1.1 - Math.sin(px * 1.5)) +
      0.5 * Math.cos(pz * 2.4 + py) +
      0.22 * Math.sin(pz * 4.9 - timeS * 1.9)) *
    turbAmp;

  const vx = steadyVx + gustX;
  const vy = gustY + orographicUpdraftMs + thermalUpdraftMs;
  const vz = steadyVz + gustZ;
  const speedMs = Math.hypot(vx, vz);

  return {
    vx,
    vy,
    vz,
    speedMs,
    headingDeg: theater === 'newyork' ? 210 : 275,
    turbulenceIntensity: clampLocal(Math.hypot(gustX, gustY, gustZ) / 3.5, 0, 1),
    orographicUpdraftMs,
    thermalUpdraftMs,
  };
}

export interface PhysiologyInput {
  gLoad: number;
  stamina: number;  // 0..1 (1 = fully fresh)
  blackout: number; // 0..1
  redout: number;   // 0..1
  dt: number;
}

export interface PhysiologyResult {
  stamina: number;
  blackout: number;
  redout: number;
  gLocActive: boolean;
}

/**
 * Real-world Fighter Pilot Anti-G Suit & Cerebrovascular G-LOC / Redout Model:
 * - Sustained > +5.5G drains G-stamina quadratically with excess G -> progressive greyout -> blackout.
 * - Sustained < -1.8G builds negative-G blood pooling -> crimson redout.
 * - Relaxing back into [-1.0G, +4.2G] recovers vision & stamina smoothly.
 */
export function stepPilotPhysiology(input: PhysiologyInput): PhysiologyResult {
  const dt = Math.max(0.0001, input.dt);
  let { stamina, blackout, redout } = input;
  const g = input.gLoad;

  if (g > 5.4) {
    const excess = g - 5.4; // at 9G -> 3.6
    const drainRate = 0.065 * excess * excess * 0.28 + 0.075 * excess;
    stamina = clampLocal(stamina - drainRate * dt, 0, 1);
    const targetBlackout = clampLocal((1.0 - stamina) * 1.22 - 0.12, 0, 1);
    blackout += (targetBlackout - blackout) * (1 - Math.exp(-3.4 * dt));
    redout = Math.max(0, redout - 1.8 * dt);
  } else if (g < -1.8) {
    const negExcess = -1.8 - g;
    const redRate = 0.28 * negExcess;
    redout = clampLocal(redout + redRate * dt, 0, 1);
    stamina = clampLocal(stamina - 0.14 * negExcess * dt, 0, 1);
    blackout = Math.max(0, blackout - 1.6 * dt);
  } else {
    // Normal G envelope: smooth physiological recovery
    const recoverRate = g < 3.5 ? 0.34 : 0.12;
    stamina = clampLocal(stamina + recoverRate * dt, 0, 1);
    blackout = Math.max(0, blackout - 0.72 * dt);
    redout = Math.max(0, redout - 0.85 * dt);
  }

  return {
    stamina,
    blackout: clampLocal(blackout, 0, 1),
    redout: clampLocal(redout, 0, 1),
    gLocActive: blackout > 0.82,
  };
}

/**
 * Advances a 30mm GSh-30-1 ballistic projectile under real gravity drop (-9.81 m/s^2)
 * and altitude-dependent quadratic aerodynamic drag.
 */
export function stepBallisticProjectile(p: Projectile, dt: number): void {
  const atm = computeIsaAtmosphere(Math.max(0, p.pos.y));
  const speed = Math.hypot(p.vel.x, p.vel.y, p.vel.z);
  // 30mm HEI shell ballistic coefficient (~0.00028 m^-1 at sea level -> loses ~18% velocity over 1.2 km)
  const dragDecel = 0.00024 * atm.densityRatio * speed;
  const dragFactor = Math.max(0.5, 1.0 - dragDecel * dt);

  p.vel.x *= dragFactor;
  p.vel.y = p.vel.y * dragFactor - GRAVITY_MS2 * dt;
  p.vel.z *= dragFactor;

  p.pos.x += p.vel.x * dt;
  p.pos.y += p.vel.y * dt;
  p.pos.z += p.vel.z * dt;
}

export interface ProNavInput {
  missilePos: Vec3;
  missileVel: Vec3;
  targetPos: Vec3;
  targetVel: Vec3;
  navGain: number;       // Typically 3.5 - 4.5
  maxLateralAccelMs2: number;
  dt: number;
}

/**
 * True 3D Proportional Navigation (ProNav) Guidance Law:
 *   a_cmd = N * V_c * (Omega_LOS x u_hat) + gravity_comp
 * where Omega_LOS = (R x V_rel) / |R|^2 is the 3D line-of-sight rotation vector.
 * Returns the new velocity vector direction after applying G-limited lateral acceleration.
 */
export function computeProNavVelocity(input: ProNavInput): { vel: Vec3; lateralG: number } {
  const { missilePos, missileVel, targetPos, targetVel, navGain, maxLateralAccelMs2, dt } = input;
  const spd = Math.hypot(missileVel.x, missileVel.y, missileVel.z);
  if (spd < 1) {
    return { vel: { ...missileVel }, lateralG: 0 };
  }

  const rx = targetPos.x - missilePos.x;
  const ry = targetPos.y - missilePos.y;
  const rz = targetPos.z - missilePos.z;
  const rSq = rx * rx + ry * ry + rz * rz;
  const r = Math.sqrt(rSq);
  if (r < 1e-3) {
    return { vel: { ...missileVel }, lateralG: 0 };
  }

  // Relative velocity V_rel = V_target - V_missile
  const vrx = targetVel.x - missileVel.x;
  const vry = targetVel.y - missileVel.y;
  const vrz = targetVel.z - missileVel.z;

  // Closing speed V_c = -(R . V_rel) / |R|
  const closingSpeed = Math.max(spd * 0.45, -(rx * vrx + ry * vry + rz * vrz) / r);

  // LOS rotation vector Omega = (R x V_rel) / R^2
  const ox = (ry * vrz - rz * vry) / rSq;
  const oy = (rz * vrx - rx * vrz) / rSq;
  const oz = (rx * vry - ry * vrx) / rSq;

  // Missile velocity unit vector u_hat
  const ux = missileVel.x / spd;
  const uy = missileVel.y / spd;
  const uz = missileVel.z / spd;

  // Pure ProNav lateral acceleration: a_pn = N * V_c * (Omega x u_hat)
  let ax = navGain * closingSpeed * (oy * uz - oz * uy);
  let ay = navGain * closingSpeed * (oz * ux - ox * uz) + GRAVITY_MS2; // gravity bias compensation
  let az = navGain * closingSpeed * (ox * uy - oy * ux);

  // Add subtle pursuit bias when LOS is badly off-axis right off the rail
  const losX = rx / r;
  const losY = ry / r;
  const losZ = rz / r;
  const alignDot = losX * ux + losY * uy + losZ * uz;
  if (alignDot < 0.82) {
    const pursuitScale = (0.82 - alignDot) * maxLateralAccelMs2 * 1.4;
    ax += (losX - ux * alignDot) * pursuitScale;
    ay += (losY - uy * alignDot) * pursuitScale;
    az += (losZ - uz * alignDot) * pursuitScale;
  }

  // Project acceleration strictly perpendicular to missile velocity (pure aerodynamic normal force)
  const aAlong = ax * ux + ay * uy + az * uz;
  ax -= aAlong * ux;
  ay -= aAlong * uy;
  az -= aAlong * uz;

  const aMag = Math.hypot(ax, ay, az);
  const clampedMag = Math.min(aMag, maxLateralAccelMs2);
  if (aMag > 1e-4) {
    const s = clampedMag / aMag;
    ax *= s;
    ay *= s;
    az *= s;
  }

  // Apply lateral acceleration and preserve missile scalar speed (drag/thrust handled separately)
  let nvx = missileVel.x + ax * dt;
  let nvy = missileVel.y + ay * dt;
  let nvz = missileVel.z + az * dt;
  const nSpd = Math.hypot(nvx, nvy, nvz) || 1;
  nvx = (nvx / nSpd) * spd;
  nvy = (nvy / nSpd) * spd;
  nvz = (nvz / nSpd) * spd;

  return {
    vel: { x: nvx, y: nvy, z: nvz },
    lateralG: clampedMag / GRAVITY_MS2,
  };
}

export interface CarrierIflolsState {
  active: boolean;
  glideAngleDeg: number;
  targetGlideDeg: number;
  ballOffset: number; // -1.0 (dangerously low) .. 0.0 (centered meatball) .. +1.0 (high)
  inGlideslope: boolean;
  waveOff: boolean;
  callout: 'OFF' | 'ON GLIDESLOPE' | 'HIGH' | 'LOW' | 'WAVE OFF';
}

/**
 * Pure US Navy IFLOLS (Improved Fresnel Lens Optical Landing System) "Meatball" computation
 * for USS Dwight D. Eisenhower (CVN-69) oriented along North (-Z) with a 3.5 deg glideslope
 * centered on the #3 arrestor wire touchdown point (carrierZ + 72m).
 */
export function computeCarrierIflolsState(
  playerX: number,
  playerY: number,
  playerZ: number,
  carrierX: number,
  carrierZ: number,
  deckY: number,
): CarrierIflolsState {
  const targetGlideDeg = 3.5;
  const touchdownZ = carrierZ + 72;
  const aftDist = playerZ - touchdownZ; // positive astern of carrier (+Z)
  const lateralOffset = Math.abs(playerX - carrierX);
  const altAboveDeck = playerY - deckY;

  if (aftDist < 25 || aftDist > 3800 || lateralOffset > 750 || altAboveDeck < -5 || altAboveDeck > 480) {
    return {
      active: false,
      glideAngleDeg: 0,
      targetGlideDeg,
      ballOffset: 0,
      inGlideslope: false,
      waveOff: false,
      callout: 'OFF',
    };
  }

  const glideAngleDeg = (Math.atan2(Math.max(0, altAboveDeck), aftDist) * 180) / Math.PI;
  const devDeg = glideAngleDeg - targetGlideDeg;
  // Standard IFLOLS lens cell spans ±0.85 deg vertically around the 3.5 deg datum
  const ballOffset = clampLocal(devDeg / 0.85, -1, 1);
  const waveOff = devDeg < -0.78 || (aftDist < 320 && altAboveDeck < 8);
  const inGlideslope = !waveOff && Math.abs(devDeg) <= 0.35;
  const callout: CarrierIflolsState['callout'] = waveOff
    ? 'WAVE OFF'
    : inGlideslope
      ? 'ON GLIDESLOPE'
      : devDeg > 0
        ? 'HIGH'
        : 'LOW';

  return {
    active: true,
    glideAngleDeg,
    targetGlideDeg,
    ballOffset,
    inGlideslope,
    waveOff,
    callout,
  };
}

export interface CarrierBurbleSample {
  intensity: number; // 0..1
  ayMs2: number;     // vertical downdraft & turbulent heave (m/s^2)
  axMs2: number;     // lateral island wake shear (m/s^2)
}

/**
 * Authentic supercarrier stern airwake ("the burble") caused by airflow spilling off the
 * CVN-69 island superstructure and square stern ramp 15..280m astern of the carrier.
 */
export function computeCarrierBurbleAccel(
  playerX: number,
  playerY: number,
  playerZ: number,
  carrierX: number,
  carrierZ: number,
  deckY: number,
  timeSec: number,
): CarrierBurbleSample {
  const sternZ = carrierZ + 165; // aft edge of CVN-69 flight deck
  const distAstern = playerZ - sternZ;
  const dx = playerX - carrierX;
  const dy = playerY - deckY;

  if (distAstern < -25 || distAstern > 280 || Math.abs(dx) > 95 || dy < -4 || dy > 68) {
    return { intensity: 0, ayMs2: 0, axMs2: 0 };
  }

  const aftEnv =
    distAstern < 35
      ? clampLocal((distAstern + 25) / 60, 0, 1)
      : clampLocal(1 - (distAstern - 35) / 245, 0, 1);
  const latEnv = Math.exp(-Math.pow(dx / 48, 2));
  const altEnv = Math.exp(-Math.pow((dy - 14) / 26, 2));
  const intensity = clampLocal(aftEnv * latEnv * altEnv, 0, 1);

  // Characteristic carrier burble: steady downdraft (-1.65 m/s^2 peak) + unsteady shedding eddies
  const eddyY =
    Math.sin(timeSec * 5.4 + distAstern * 0.08) * 0.72 +
    Math.cos(timeSec * 9.1 - dx * 0.12) * 0.45;
  const eddyX =
    Math.sin(timeSec * 4.3 - distAstern * 0.06) * 0.58 +
    Math.cos(timeSec * 7.8 + dy * 0.14) * 0.35;

  return {
    intensity,
    ayMs2: (-1.65 + eddyY) * intensity,
    axMs2: eddyX * intensity,
  };
}

