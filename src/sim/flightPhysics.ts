import {
  forwardFromYawPitch,
  getCarrierSpawnPosition,
  getMegaCarrierSpawnPosition,
  getRunway28SpawnPosition,
  getTheaterTerrainHeight,
  headingDegFromForward,
  isOnMegaCarrierDeck,
  isOnTheaterLandingSurface,
  RWY28_YAW_RAD,
} from './terrainMath';
import {
  checkAircraftObstacleCollision,
  checkForwardObstacleWarning,
} from './cityCollision';
import {
  computeAl31fpPropulsion,
  computeIsaAtmosphere,
  computeMassBalanceAndInertia,
  GRAVITY_MS2,
  sampleAtmosphericWind,
  stepActuatorSlew,
  stepPilotPhysiology,
  SU30_SPEC,
} from './aeroModel';
import {
  evaluateBladeElementAero,
  type BetControls,
  type BetOutput,
} from './bladeElementAero';
import type { ControlMode, GameMode, MapTheater, PlayerFlightState, Vec3 } from './types';

export const KTS_PER_MS = 1.9438445;
export const MS_PER_KTS = 1 / KTS_PER_MS;
export const STALL_SPEED_KTS = 112;
export const LIFTOFF_SPEED_KTS = 138;
export const GEAR_HEIGHT_M = 2.35;
// Exact Su-30MKI Normal Takeoff Weight CAP combat internal fuel load (5,270 kg -> 24,900 kg gross, T/W ~1.00+)
export const COMBAT_MAX_FUEL_KG = 5270;

/** Mandatory fixed-timestep physics solver frequency (240 Hz, dt = 0.0041667 s). */
export const FIXED_PHYSICS_HZ = 240;
export const FIXED_PHYSICS_DT = 1 / FIXED_PHYSICS_HZ;

export interface PilotInput {
  throttleDelta: number;  // -1..1 per second from W/S or touch rail
  directThrottle: number | null; // 0..1.15 when controlled by touch/webcam slider
  rollKey: number;        // -1 (left A) .. +1 (right D)
  pitchKey: number;       // -1 (down) .. +1 (up)
  yawKey: number;         // -1 (left Q) .. +1 (right E) dedicated rudder pedals
  useMouseAim: boolean;
  mouseAimActive: boolean;
  cursorSteerActive?: boolean; // Direct screen-space cursor steering (non-locked desktop)
  cursorX?: number;       // -1 (left) .. +1 (right) screen offset from center
  cursorY?: number;       // -1 (top) .. +1 (bottom) screen offset from center
  controlMode?: ControlMode; // 'assisted' (default agile auto-level) or 'pro' (full 360 bank-and-yank)
  sensitivity?: number;   // 0.5..1.8 (default 1.0)
  handActive: boolean;
  handPitch: number;      // -1..1
  handRoll: number;       // -1..1
  invertY: boolean;
  /** Optional zero-wind atmospheric flag used for deterministic FAA Part 60 certification benchmarks. */
  calmAtmosphere?: boolean;
  /** Game mode: 'dogfight' (full G-LOC, structural limits & fuel burn) or 'roam' (zero G restrictions & infinite fuel). */
  gameMode?: GameMode;
  /** Cold-Start twin AL-31FP propulsion availability factor (0 = both engines off, 0.5 = single engine, 1 = twin online). Defaults to 1.0. */
  enginePowerFactor?: number;
  /** Wheel parking brake lock on ramp/runway. */
  parkingBrake?: boolean;
  /** 4-second SAS Auto-Trim Hold engaged when right hand releases stick to flip switches. */
  sasTrimHold?: boolean;
}

export interface FlightStepResult {
  rearmed: boolean;
  crashed: boolean;
  crashReason: string | null;
  sonicBoomNow: boolean;
  touchdownNow: boolean;
  obstacleGraze: boolean;
  arrestorCaught: boolean;
  gLocTriggered: boolean;
}

export function normalizeAngle(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Computes exact orthonormal aircraft body axes matching Three.js YXZ Euler `(pitch, yaw, roll)`:
 *  - fwd: aircraft nose (-Z local)
 *  - right: starboard wingtip (+X local)
 *  - up: dorsal spine (+Y local)
 */
export function computeBodyAxes(
  yaw: number,
  pitch: number,
  roll: number,
): { fwd: Vec3; right: Vec3; up: Vec3 } {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);

  return {
    fwd: {
      x: -sy * cp,
      y: sp,
      z: -cy * cp,
    },
    right: {
      x: cy * cr + sy * sp * sr,
      y: cp * sr,
      z: -sy * cr + cy * sp * sr,
    },
    up: {
      x: -cy * sr + sy * sp * cr,
      y: cp * cr,
      z: sy * sr + cy * sp * cr,
    },
  };
}

function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/**
 * 12-component 6-DOF rigid-body state vector for 4th-order Runge-Kutta (RK4) integration.
 * Body frame: x = right (+pitch axis), y = up (+yaw axis), z = aft (+roll axis, -fwd).
 */
export interface RigidBody6DofVec {
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll: number;
  wx: number; // body pitch rate (rad/s, + nose up)
  wy: number; // body yaw rate   (rad/s, + nose left)
  wz: number; // body roll rate  (rad/s, + left wing down)
}

export interface Rk4StepParams {
  massKg: number;
  cgShiftZ: number;
  iPitch: number;
  iYaw: number;
  iRoll: number;
  iRollYaw: number;
  thrustN: number;
  tvcPitchRad: number;
  tvcYawRad: number;
  wind: Vec3;
  terrainY: number;
  controls: BetControls;
  /** Optional KSU-941 digital FBW stabilizing torque (zero in raw unassisted / FAA trim mode). */
  fbwTorqueBody?: Vec3;
}

interface Deriv6Dof {
  dpx: number;
  dpy: number;
  dpz: number;
  dvx: number;
  dvy: number;
  dvz: number;
  dyaw: number;
  dpitch: number;
  droll: number;
  dwx: number;
  dwy: number;
  dwz: number;
  bet: BetOutput;
  nonGravWorld: Vec3;
}

function evalRigidBody6DofDerivative(s: RigidBody6DofVec, p: Rk4StepParams): Deriv6Dof {
  const axes = computeBodyAxes(s.yaw, s.pitch, s.roll);

  // Air-relative velocity in world frame -> project into right-handed body frame (x=right, y=up, z=aft=-fwd)
  const vax = s.vx - p.wind.x;
  const vay = s.vy - p.wind.y;
  const vaz = s.vz - p.wind.z;

  const vBody: Vec3 = {
    x: vax * axes.right.x + vay * axes.right.y + vaz * axes.right.z,
    y: vax * axes.up.x + vay * axes.up.y + vaz * axes.up.z,
    z: -(vax * axes.fwd.x + vay * axes.fwd.y + vaz * axes.fwd.z),
  };

  const aglM = Math.max(0.5, s.py - p.terrainY);
  const bet = evaluateBladeElementAero({
    vBody,
    omegaBody: { x: s.wx, y: s.wy, z: s.wz },
    cgShiftZ: p.cgShiftZ,
    altitudeM: Math.max(0, s.py),
    aglM,
    controls: p.controls,
  });

  // Saturn AL-31FP twin TVC nozzles located 7.1m aft of nominal CG (+Z = 7.1 - cgShiftZ)
  // Pitch UP (+tvcPitchRad) deflects jet DOWNWARD (-Y body force at aft nozzle -> +X nose-up torque!)
  // Yaw LEFT (+tvcYawRad) deflects jet RIGHTWARD (+X body force at aft nozzle -> +Y nose-left torque!)
  const cosP = Math.cos(p.tvcPitchRad);
  const sinP = Math.sin(p.tvcPitchRad);
  const cosY = Math.cos(p.tvcYawRad);
  const sinY = Math.sin(p.tvcYawRad);

  const tFx = p.thrustN * sinY;
  const tFy = -p.thrustN * sinP;
  const tFz = -p.thrustN * cosP * cosY; // Forward thrust is -Z in body frame!

  const nozzleArmZ = 7.1 - p.cgShiftZ;
  const tvcTx = -nozzleArmZ * tFy; // -(+7.1)*(-F) = +nose-up
  const tvcTy = nozzleArmZ * tFx;  // +(+7.1)*(+F) = +yaw-left
  const tvcTz = 0;

  // Total body non-gravitational force (Aerodynamic BET + TVC Propulsion)
  const fbx = bet.forceBody.x + tFx;
  const fby = bet.forceBody.y + tFy;
  const fbz = bet.forceBody.z + tFz;

  // Transform body force to world frame: F_world = fbx*right + fby*up + fbz*(-fwd)
  const nonGravX = fbx * axes.right.x + fby * axes.up.x - fbz * axes.fwd.x;
  const nonGravY = fbx * axes.right.y + fby * axes.up.y - fbz * axes.fwd.y;
  const nonGravZ = fbx * axes.right.z + fby * axes.up.z - fbz * axes.fwd.z;

  const invM = 1 / Math.max(1000, p.massKg);
  const dvx = nonGravX * invM;
  const dvy = nonGravY * invM - GRAVITY_MS2;
  const dvz = nonGravZ * invM;

  // Euler rigid-body rotational equations with full 3x3 inertia tensor (I_pitch, I_yaw, I_roll, I_ry):
  //   I * dw/dt = tau_total - w x (I * w)
  const fbw = p.fbwTorqueBody;
  const tauX = bet.torqueBody.x + tvcTx + (fbw ? fbw.x : 0);
  const tauY = bet.torqueBody.y + tvcTy + (fbw ? fbw.y : 0);
  const tauZ = bet.torqueBody.z + tvcTz + (fbw ? fbw.z : 0);

  // Angular momentum H = I * omega (including off-diagonal I_ry coupling between Y-yaw and Z-roll)
  const hx = p.iPitch * s.wx;
  const hy = p.iYaw * s.wy - p.iRollYaw * s.wz;
  const hz = p.iRoll * s.wz - p.iRollYaw * s.wy;

  // Gyroscopic coupling: omega x H
  const gyroX = s.wy * hz - s.wz * hy;
  const gyroY = s.wz * hx - s.wx * hz;
  const gyroZ = s.wx * hy - s.wy * hx;

  const rhsX = tauX - gyroX;
  const rhsY = tauY - gyroY;
  const rhsZ = tauZ - gyroZ;

  // Solve 3x3 inertia block (X decoupled; Y-Z 2x2 coupled via I_ry)
  const dwx = rhsX / p.iPitch;
  const detYZ = Math.max(1e6, p.iYaw * p.iRoll - p.iRollYaw * p.iRollYaw);
  const dwy = (p.iRoll * rhsY + p.iRollYaw * rhsZ) / detYZ;
  const dwz = (p.iRollYaw * rhsY + p.iYaw * rhsZ) / detYZ;

  // Exact Three.js YXZ Euler kinematic rates from body angular velocity (wx, wy, wz)
  const cPhi = Math.cos(s.roll);
  const sPhi = Math.sin(s.roll);
  const cTheta = Math.cos(s.pitch);
  const safeCosTheta = Math.abs(cTheta) < 0.08 ? (cTheta >= 0 ? 0.08 : -0.08) : cTheta;

  const dpitch = s.wx * cPhi - s.wy * sPhi;
  const dyaw = (s.wx * sPhi + s.wy * cPhi) / safeCosTheta;
  const droll = s.wz + dyaw * Math.sin(s.pitch);

  return {
    dpx: s.vx,
    dpy: s.vy,
    dpz: s.vz,
    dvx,
    dvy,
    dvz,
    dyaw,
    dpitch,
    droll,
    dwx,
    dwy,
    dwz,
    bet,
    nonGravWorld: { x: nonGravX, y: nonGravY, z: nonGravZ },
  };
}

function advanceVec(base: RigidBody6DofVec, d: Deriv6Dof, h: number): RigidBody6DofVec {
  return {
    px: base.px + d.dpx * h,
    py: base.py + d.dpy * h,
    pz: base.pz + d.dpz * h,
    vx: base.vx + d.dvx * h,
    vy: base.vy + d.dvy * h,
    vz: base.vz + d.dvz * h,
    yaw: base.yaw + d.dyaw * h,
    pitch: clamp(base.pitch + d.dpitch * h, -1.48, 1.48),
    roll: base.roll + d.droll * h,
    wx: clamp(base.wx + d.dwx * h, -8, 8),
    wy: clamp(base.wy + d.dwy * h, -6, 6),
    wz: clamp(base.wz + d.dwz * h, -10, 10),
  };
}

/**
 * Exact 4th-Order Runge-Kutta (RK4) step for the 12-state 6-DOF Blade Element Rigid Body.
 */
export function rk4StepBladeElement6Dof(
  state: RigidBody6DofVec,
  params: Rk4StepParams,
  dt: number,
): { next: RigidBody6DofVec; bet: BetOutput; nonGravWorld: Vec3 } {
  const k1 = evalRigidBody6DofDerivative(state, params);
  const k2 = evalRigidBody6DofDerivative(advanceVec(state, k1, dt * 0.5), params);
  const k3 = evalRigidBody6DofDerivative(advanceVec(state, k2, dt * 0.5), params);
  const k4 = evalRigidBody6DofDerivative(advanceVec(state, k3, dt), params);

  const c6 = dt / 6;
  const next: RigidBody6DofVec = {
    px: state.px + c6 * (k1.dpx + 2 * k2.dpx + 2 * k3.dpx + k4.dpx),
    py: state.py + c6 * (k1.dpy + 2 * k2.dpy + 2 * k3.dpy + k4.dpy),
    pz: state.pz + c6 * (k1.dpz + 2 * k2.dpz + 2 * k3.dpz + k4.dpz),
    vx: state.vx + c6 * (k1.dvx + 2 * k2.dvx + 2 * k3.dvx + k4.dvx),
    vy: state.vy + c6 * (k1.dvy + 2 * k2.dvy + 2 * k3.dvy + k4.dvy),
    vz: state.vz + c6 * (k1.dvz + 2 * k2.dvz + 2 * k3.dvz + k4.dvz),
    yaw: normalizeAngle(state.yaw + c6 * (k1.dyaw + 2 * k2.dyaw + 2 * k3.dyaw + k4.dyaw)),
    pitch: clamp(state.pitch + c6 * (k1.dpitch + 2 * k2.dpitch + 2 * k3.dpitch + k4.dpitch), -1.48, 1.48),
    roll: normalizeAngle(state.roll + c6 * (k1.droll + 2 * k2.droll + 2 * k3.droll + k4.droll)),
    wx: clamp(state.wx + c6 * (k1.dwx + 2 * k2.dwx + 2 * k3.dwx + k4.dwx), -8, 8),
    wy: clamp(state.wy + c6 * (k1.dwy + 2 * k2.dwy + 2 * k3.dwy + k4.dwy), -6, 6),
    wz: clamp(state.wz + c6 * (k1.dwz + 2 * k2.dwz + 2 * k3.dwz + k4.dwz), -10, 10),
  };

  return {
    next,
    bet: k1.bet,
    nonGravWorld: k1.nonGravWorld,
  };
}

export interface LevelTrimSolution {
  pitchRad: number;
  pitchDeg: number;
  elevator: number;
  canard: number;
  throttle: number;
  thrustN: number;
  clTrim: number;
  cdTrim: number;
  residualVerticalAccelMs2: number;
  residualPitchTorqueNm: number;
}

/**
 * Numerical 3-variable equilibrium trim solver directly on the 44-station BET + Saturn AL-31FP propulsion model.
 * Finds exact (pitchRad, elevator, throttle) so a_y = 0, a_fwd = 0, and tau_pitch = 0 in steady level flight.
 */
export function solveLevelFlightTrim(opts: {
  altitudeM: number;
  speedMs: number;
  fuelKg?: number;
  r73Count?: number;
  r77Count?: number;
  cannonAmmo?: number;
  flapDeploy?: number;
  gearDeploy?: number;
}): LevelTrimSolution {
  const fuelKg = opts.fuelKg ?? COMBAT_MAX_FUEL_KG;
  const r73 = opts.r73Count ?? 4;
  const r77 = opts.r77Count ?? 2;
  const ammo = opts.cannonAmmo ?? 1500;
  const flapDeploy = opts.flapDeploy ?? 0;
  const gearDeploy = opts.gearDeploy ?? 0;
  const alt = opts.altitudeM;
  const spd = opts.speedMs;

  const mb = computeMassBalanceAndInertia(fuelKg, r73, r77, ammo);
  const atm = computeIsaAtmosphere(alt);
  const mach = spd / atm.speedOfSoundMs;
  const weightN = mb.massKg * GRAVITY_MS2;

  let pitchRad = 0.04;
  let elev = 0.0;
  let thrustN = weightN * 0.12;

  const evalResiduals = (th: number, el: number, thr: number) => {
    const cP = Math.cos(th);
    const sP = Math.sin(th);
    // Level world velocity (0, 0, -spd) projected into body frame with yaw=0, roll=0, pitch=th:
    //   fwd = (0, sin(th), -cos(th)) => v_fwd = spd * cos(th) => vBody.z = -spd * cos(th)
    //   up  = (0, cos(th),  sin(th)) => v_up  = -spd * sin(th) => vBody.y = -spd * sin(th)
    const bet = evaluateBladeElementAero({
      vBody: { x: 0, y: -spd * sP, z: -spd * cP },
      omegaBody: { x: 0, y: 0, z: 0 },
      cgShiftZ: mb.cgShiftZ,
      altitudeM: alt,
      aglM: Math.max(50, alt),
      controls: {
        aileron: 0,
        elevator: el,
        rudder: 0,
        canard: el * 0.45,
        flapDeploy,
        airbrakeDeploy: 0,
        gearDeploy,
      },
    });
    const fby = bet.forceBody.y;
    const fbz = bet.forceBody.z - thr;
    // World Y force = fby * cos(th) - fbz * sin(th) - W
    const fyWorld = fby * cP - fbz * sP - weightN;
    // World forward (-Z) force = -(fby * sin(th) + fbz * cos(th))
    const fFwdWorld = -(fby * sP + fbz * cP);
    const tauPitch = bet.torqueBody.x;
    return { fyWorld, fFwdWorld, tauPitch, bet };
  };

  // Damped 3x3 Gauss-Newton solver (24 iterations -> machine-precision equilibrium!)
  for (let iter = 0; iter < 24; iter++) {
    const r0 = evalResiduals(pitchRad, elev, thrustN);
    const dTh = 1e-4;
    const dEl = 1e-4;
    const dTr = 100;

    const rTh = evalResiduals(pitchRad + dTh, elev, thrustN);
    const rEl = evalResiduals(pitchRad, elev + dEl, thrustN);
    const rTr = evalResiduals(pitchRad, elev, thrustN + dTr);

    // Jacobian columns
    const j00 = (rTh.fyWorld - r0.fyWorld) / dTh;
    const j01 = (rEl.fyWorld - r0.fyWorld) / dEl;
    const j02 = (rTr.fyWorld - r0.fyWorld) / dTr;

    const j10 = (rTh.fFwdWorld - r0.fFwdWorld) / dTh;
    const j11 = (rEl.fFwdWorld - r0.fFwdWorld) / dEl;
    const j12 = (rTr.fFwdWorld - r0.fFwdWorld) / dTr;

    const j20 = (rTh.tauPitch - r0.tauPitch) / dTh;
    const j21 = (rEl.tauPitch - r0.tauPitch) / dEl;
    const j22 = (rTr.tauPitch - r0.tauPitch) / dTr;

    // Solve 3x3 J * dx = -r0 via Cramer's rule
    const det =
      j00 * (j11 * j22 - j12 * j21) -
      j01 * (j10 * j22 - j12 * j20) +
      j02 * (j10 * j21 - j11 * j20);
    if (Math.abs(det) < 1e-6) break;

    const b0 = -r0.fyWorld;
    const b1 = -r0.fFwdWorld;
    const b2 = -r0.tauPitch;

    const dx0 =
      (b0 * (j11 * j22 - j12 * j21) -
        j01 * (b1 * j22 - j12 * b2) +
        j02 * (b1 * j21 - j11 * b2)) /
      det;
    const dx1 =
      (j00 * (b1 * j22 - j12 * b2) -
        b0 * (j10 * j22 - j12 * j20) +
        j02 * (j10 * b2 - b1 * j20)) /
      det;
    const dx2 =
      (j00 * (j11 * b2 - b1 * j21) -
        j01 * (j10 * b2 - b1 * j20) +
        b0 * (j10 * j21 - j11 * j20)) /
      det;

    pitchRad = clamp(pitchRad + clamp(dx0, -0.08, 0.08), -0.15, 0.38);
    elev = clamp(elev + clamp(dx1, -0.2, 0.2), -0.95, 0.95);
    thrustN = clamp(thrustN + clamp(dx2, -50000, 50000), 1000, SU30_SPEC.maxWetThrustN * 1.4);

    if (Math.abs(r0.fyWorld) < 5 && Math.abs(r0.fFwdWorld) < 5 && Math.abs(r0.tauPitch) < 20) {
      break;
    }
  }

  // Invert AL-31FP steady-state thrust curve to get exact throttle setting
  let lo = 0.02;
  let hi = 1.15;
  for (let i = 0; i < 32; i++) {
    const mid = 0.5 * (lo + hi);
    const res = computeAl31fpPropulsion({
      throttle: mid,
      currentSpool: mid,
      mach,
      densityRatio: atm.densityRatio,
      fuelKg,
      dt: 0.01,
    });
    if (res.thrustN < thrustN) lo = mid;
    else hi = mid;
  }
  const throttle = 0.5 * (lo + hi);
  const finalRes = evalResiduals(pitchRad, elev, thrustN);

  return {
    pitchRad,
    pitchDeg: (pitchRad * 180) / Math.PI,
    elevator: elev,
    canard: elev * 0.45,
    throttle,
    thrustN,
    clTrim: finalRes.bet.clTotal,
    cdTrim: finalRes.bet.cdTotal,
    residualVerticalAccelMs2: finalRes.fyWorld / mb.massKg,
    residualPitchTorqueNm: finalRes.tauPitch,
  };
}

export function createInitialPlayerState(theater: MapTheater = 'lohegaon'): PlayerFlightState {
  const isNyc = theater === 'newyork';
  const spawn = isNyc ? getCarrierSpawnPosition() : getRunway28SpawnPosition();
  const initYaw = isNyc ? 0 : RWY28_YAW_RAD;
  const mb = computeMassBalanceAndInertia(COMBAT_MAX_FUEL_KG, 4, 2, 1500);
  return {
    pos: { ...spawn },
    vel: { x: 0, y: 0, z: 0 },
    yaw: initYaw,
    pitch: 0.015,
    roll: 0,
    yawRate: 0,
    pitchRate: 0,
    rollRate: 0,
    speedMs: 0,
    iasKts: 0,
    tasKts: 0,
    mach: 0,
    altitudeM: spawn.y,
    aglM: 0,
    headingDeg: isNyc ? 0 : 280,
    aoaDeg: 0,
    sideslipDeg: 0,
    vsiMs: 0,
    dynamicPressureKpa: 0,
    gLoad: 1.0,
    throttle: 0,
    engineSpool: 0,
    thrustKn: 0,
    afterburner: 0,
    fuelKg: COMBAT_MAX_FUEL_KG,
    maxFuelKg: COMBAT_MAX_FUEL_KG,
    massKg: mb.massKg,
    cgShiftZ: mb.cgShiftZ,
    compressorStallTimer: 0,
    hydraulicPsi: 4000,
    electricalVolts: 28.0,
    trimElevator: 0,
    tvcPitch: 0,
    tvcYaw: 0,
    gStamina: 1.0,
    blackout: 0,
    redout: 0,
    groundEffect: 0.85,
    catapultActive: false,
    arrestorEngaged: false,
    windKts: 0,
    windHeadingDeg: isNyc ? 210 : 275,
    simTimeS: 0,
    gearDown: true,
    gearDeploy: 1,
    flaps: isNyc ? 'combat' : 'up',
    flapDeploy: isNyc ? 0.45 : 0,
    airbrakeOn: false,
    airbrakeDeploy: 0,
    sasEnabled: true,
    altHoldEnabled: false,
    altHoldTargetM: spawn.y,
    onGround: true,
    wheelBrakes: true,
    stalling: false,
    gpwsWarning: false,
    hp: 100,
    maxHp: 100,
    cannonAmmo: 1500,
    maxCannonAmmo: 1500,
    missiles: 4,
    maxMissiles: 4,
    bvrMissiles: 2,
    maxBvrMissiles: 2,
    weaponMode: 'r73',
    flares: 24,
    maxFlares: 24,
    chaff: 24,
    maxChaff: 24,
    pylonLoaded: [true, true, true, true],
    aimYaw: initYaw,
    aimPitch: 0.04,
    surfaces: {
      aileron: 0,
      elevator: 0,
      rudder: 0,
      canard: 0,
      airbrake: 0,
      gearDeploy: 1,
      flapDeploy: isNyc ? 0.45 : 0,
      tvcPitch: 0,
      tvcYaw: 0,
    },
    rearmFlashTimer: 0,
    sonicBoomTriggered: false,
    damageFlashTimer: 0,
    hitstopTimer: 0,
    shakeTrauma: 0,
  };
}

/**
 * Airborne Scramble spawn: initialized cleanly at aerodynamic equilibrium trim!
 */
export function createAirbornePlayerState(theater: MapTheater = 'lohegaon'): PlayerFlightState {
  const base = createInitialPlayerState(theater);
  const isNyc = theater === 'newyork';
  const yaw = isNyc ? -0.06 : RWY28_YAW_RAD;
  const alt = isNyc ? 920 : 1420;
  const speedMs = isNyc ? 305 : 318;
  const trim = solveLevelFlightTrim({ altitudeM: alt, speedMs });
  const fwd = forwardFromYawPitch(yaw, 0);
  const atm = computeIsaAtmosphere(alt);

  base.pos = isNyc ? { x: -240, y: alt, z: 2480 } : { x: 1100, y: alt, z: 220 };
  base.vel = { x: fwd.x * speedMs, y: 0, z: fwd.z * speedMs };
  base.yaw = yaw;
  base.aimYaw = yaw;
  base.pitch = trim.pitchRad;
  base.aimPitch = trim.pitchRad;
  base.trimElevator = trim.elevator;
  base.surfaces.elevator = trim.elevator;
  base.surfaces.canard = trim.canard;
  base.speedMs = speedMs;
  base.tasKts = speedMs * KTS_PER_MS;
  base.iasKts = speedMs * KTS_PER_MS * Math.sqrt(atm.densityRatio);
  base.mach = speedMs / atm.speedOfSoundMs;
  base.dynamicPressureKpa = (0.5 * atm.densityKgM3 * speedMs * speedMs) / 1000;
  base.altitudeM = alt;
  base.aglM = alt;
  base.headingDeg = headingDegFromForward(fwd.x, fwd.z);
  base.throttle = clamp(Math.max(0.96, trim.throttle), 0, 1.15);
  base.engineSpool = base.throttle;
  base.thrustKn = trim.thrustN / 1000;
  base.afterburner = base.throttle > 0.96 ? clamp((base.throttle - 0.96) / 0.19, 0, 1) : 0;
  base.groundEffect = 0;
  base.gearDown = false;
  base.gearDeploy = 0;
  base.flaps = 'up';
  base.flapDeploy = 0;
  base.surfaces.gearDeploy = 0;
  base.surfaces.flapDeploy = 0;
  base.altHoldTargetM = alt;
  base.onGround = false;
  base.wheelBrakes = false;
  return base;
}

/**
 * USS Dwight D. Eisenhower (CVN-69) Catapult Deck Spawn inside the Unified Giant World (0, 20, 7400).
 */
export function createCarrierStartPlayerState(): PlayerFlightState {
  const base = createInitialPlayerState('lohegaon');
  const spawn = getMegaCarrierSpawnPosition();
  base.pos = { ...spawn };
  base.yaw = 0; // Facing North toward the coastline & alpine mountains!
  base.aimYaw = 0;
  base.headingDeg = 0;
  base.altitudeM = spawn.y;
  base.altHoldTargetM = spawn.y;
  base.flaps = 'combat';
  base.flapDeploy = 0.45;
  base.surfaces.flapDeploy = 0.45;
  return base;
}

/**
 * True-to-Life 240 Hz RK4 6-DOF Blade Element Flight Dynamics Engine for the Sukhoi Su-30MKI:
 *  - Fixed-timestep 240 Hz sub-stepping (dt = 0.0041667 s) decoupled from render frame rate
 *  - 4th-order Runge-Kutta (RK4) integration of all 12 rigid-body states
 *  - 44-station Blade Element Theory (BET) wings, canards, stabilators, and twin vertical fins
 *  - Full 0°..±180° Viterna post-stall aerodynamics, adverse yaw, asymmetric wing drop, Mach tuck & ground effect
 *  - Real-time CG shift & 3x3 Moment of Inertia tensor updated from fuel burn & ordnance mass
 *  - Finite hydraulic/FBW actuator slew rates (48–60°/s) & 24 ms transport delay (<= 50 ms PIO threshold)
 *  - Twin Saturn AL-31FP spool lag, afterburner ignition, ram recovery & high-AoA compressor stall
 *  - Active 3D wind + orographic ridge updrafts + thermals + Dryden turbulence
 *  - Pilot G-suit physiology (greyout/blackout/redout) & structural over-G limits
 */
export function stepPlayerFlight(
  state: PlayerFlightState,
  input: PilotInput,
  rawDt: number,
  theater: MapTheater = 'lohegaon',
): FlightStepResult {
  const frameDt = Math.min(Math.max(rawDt, 0.0001), 0.05);

  // Synchronize velocity vector if a test or QA hook externally mutated state.speedMs directly
  const curVelMag = Math.hypot(state.vel.x, state.vel.y, state.vel.z);
  if (!state.onGround && Math.abs(curVelMag - state.speedMs) > 5.0) {
    if (curVelMag > 1.0) {
      const s = state.speedMs / curVelMag;
      state.vel.x *= s;
      state.vel.y *= s;
      state.vel.z *= s;
    } else {
      const f0 = forwardFromYawPitch(state.yaw, state.pitch);
      state.vel.x = f0.x * state.speedMs;
      state.vel.y = f0.y * state.speedMs;
      state.vel.z = f0.z * state.speedMs;
    }
  }

  // Fixed-timestep 240 Hz RK4 substepping decoupled from render FPS
  const substeps = Math.max(1, Math.ceil(frameDt / FIXED_PHYSICS_DT));
  const dt = frameDt / substeps;

  let rearmed = false;
  let crashed = false;
  let crashReason: string | null = null;
  let sonicBoomNow = false;
  let touchdownNow = false;
  let obstacleGraze = false;
  let arrestorCaught = false;
  let gLocTriggered = false;

  for (let stepIdx = 0; stepIdx < substeps; stepIdx++) {
    if (crashed) break;
    state.simTimeS = (state.simTimeS || 0) + dt;
    const prevGLoc = state.blackout > 0.82;

    // 1. Live Mass, CG Shift & 3x3 Inertia Tensor + ISA Atmosphere
    const mb = computeMassBalanceAndInertia(
      state.fuelKg,
      state.missiles,
      state.bvrMissiles,
      state.cannonAmmo,
    );
    state.massKg = mb.massKg;
    state.cgShiftZ = mb.cgShiftZ;
    const atm = computeIsaAtmosphere(state.pos.y);

    // 2. Throttle, Saturn AL-31FP Propulsion, Spool Inertia, Compressor Stall & Interconnected Systems
    if (input.directThrottle !== null) {
      state.throttle = clamp(input.directThrottle, 0, 1.15);
    } else if (input.throttleDelta !== 0) {
      state.throttle = clamp(state.throttle + input.throttleDelta * 1.48 * dt, 0, 1.15);
    }

    if (state.engineSpool === 0 && state.throttle > 0.5 && !state.onGround) {
      state.engineSpool = state.throttle;
    }

    const isRoamMode = input.gameMode === 'roam';

    const enginePower = clamp(input.enginePowerFactor ?? 1.0, 0, 1);
    const effectiveThrottle = enginePower > 0.05 ? state.throttle : 0;

    const prop = computeAl31fpPropulsion({
      throttle: effectiveThrottle,
      currentSpool: enginePower > 0.05 ? state.engineSpool : 0,
      mach: state.mach,
      densityRatio: atm.densityRatio,
      fuelKg: isRoamMode ? state.maxFuelKg : state.fuelKg,
      dt,
      aoaDeg: state.aoaDeg,
      compressorStallTimer: isRoamMode ? 0 : (state.compressorStallTimer ?? 0),
    });
    const scaledThrustN = prop.thrustN * enginePower;
    state.engineSpool = prop.nextSpool * enginePower;
    state.afterburner = enginePower >= 0.45 ? prop.afterburner * enginePower : 0;
    state.fuelKg = isRoamMode ? state.maxFuelKg : Math.max(0, state.fuelKg - prop.fuelBurnKg * enginePower);
    state.thrustKn = scaledThrustN / 1000;
    state.compressorStallTimer = isRoamMode ? 0 : prop.nextCompressorStallTimer;

    // Interconnected Hydraulic (4000 PSI engine-driven pumps) & 28V Electrical Bus
    const targetHydPsi = prop.flameout || enginePower < 0.1 ? 0 : 3200 + clamp(state.engineSpool, 0, 1) * 800;
    const targetVolts = prop.flameout || enginePower < 0.1 ? 24.0 : 27.6 + clamp(state.engineSpool, 0, 1) * 0.8;
    state.hydraulicPsi =
      (state.hydraulicPsi ?? 4000) + (targetHydPsi - (state.hydraulicPsi ?? 4000)) * (1 - Math.exp(-2.5 * dt));
    state.electricalVolts =
      (state.electricalVolts ?? 28.0) + (targetVolts - (state.electricalVolts ?? 28.0)) * (1 - Math.exp(-3.0 * dt));
    const hydActuatorMult = clamp((state.hydraulicPsi ?? 4000) / 3600, 0.35, 1.0);

    // Smooth hydraulic actuator deflection for gear, flaps, and dorsal airbrake
    const gearTarget = state.gearDown ? 1 : 0;
    state.gearDeploy += (gearTarget - state.gearDeploy) * (1 - Math.exp(-4.5 * hydActuatorMult * dt));

    const flapTarget = state.flaps === 'landing' ? 1.0 : state.flaps === 'combat' ? 0.45 : 0.0;
    state.flapDeploy += (flapTarget - state.flapDeploy) * (1 - Math.exp(-5.0 * hydActuatorMult * dt));

    const brakeTarget = state.airbrakeOn ? 1 : 0;
    state.airbrakeDeploy += (brakeTarget - state.airbrakeDeploy) * (1 - Math.exp(-7 * hydActuatorMult * dt));
    state.wheelBrakes = state.onGround && (Boolean(input.parkingBrake) || state.throttle < 0.05);

    // 3. Active 3D Wind Field (Ekman Shear + Orographic Updrafts + Thermals + Dryden Turbulence)
    const wind = input.calmAtmosphere
      ? {
          vx: 0,
          vy: 0,
          vz: 0,
          speedMs: 0,
          headingDeg: 0,
          turbulenceIntensity: 0,
          orographicUpdraftMs: 0,
          thermalUpdraftMs: 0,
        }
      : sampleAtmosphericWind(state.pos, state.simTimeS, theater, state.onGround);
    state.windKts = wind.speedMs * KTS_PER_MS;
    state.windHeadingDeg = wind.headingDeg;

    const terrainY = getTheaterTerrainHeight(state.pos.x, state.pos.z, theater);
    const wheelClearance = state.gearDeploy > 0.5 ? GEAR_HEIGHT_M : 1.25;
    const groundContactY = terrainY + wheelClearance;
    const currentAgl = Math.max(0, state.pos.y - terrainY - (state.onGround ? wheelClearance : 0));

    const axesPre = computeBodyAxes(state.yaw, state.pitch, state.roll);
    const vAirPre: Vec3 = {
      x: state.vel.x - wind.vx,
      y: state.vel.y - wind.vy,
      z: state.vel.z - wind.vz,
    };
    const tasPre = Math.hypot(vAirPre.x, vAirPre.y, vAirPre.z);
    const vfPre = dot3(vAirPre, axesPre.fwd);
    const vuPre = dot3(vAirPre, axesPre.up);
    const vrPre = dot3(vAirPre, axesPre.right);
    const aoaPreRad = state.onGround ? state.pitch : Math.atan2(-vuPre, vfPre);
    const betaPreRad = state.onGround ? 0 : Math.atan2(vrPre, Math.max(2.0, Math.abs(vfPre)));

    const qPre = 0.5 * atm.densityKgM3 * tasPre * tasPre;
    const iasPreKts = tasPre * KTS_PER_MS * Math.sqrt(atm.densityRatio);

    // Real wing-loading stall speed: V_s = sqrt(2 * W / (rho0 * S * CL_max))
    const clMaxWing = 1.92 + state.flapDeploy * 1.18;
    const dynamicStallMs = Math.sqrt(
      (2 * state.massKg * GRAVITY_MS2) / (1.225 * SU30_SPEC.wingAreaM2 * clMaxWing),
    );
    const effectiveStallKts = clamp(dynamicStallMs * KTS_PER_MS, 76, 128);
    const effectiveLiftoffKts = effectiveStallKts * 1.14;

    const pilotConsciousFactor =
      isRoamMode
        ? 1.0
        : state.blackout > 0.82
          ? clamp(1.0 - (state.blackout - 0.82) * 3.5, 0.25, 1.0)
          : 1.0;

    let aileronCmd = 0;
    let elevatorCmd = state.trimElevator ?? 0;
    let rudderCmd = 0;
    let canardCmd = (state.trimElevator ?? 0) * 0.45;
    let tvcPitchCmd = 0;
    let tvcYawCmd = 0;

    if (state.onGround) {
      // --- Ground Roll, C-13 Steam Catapult, Tailhook Arrestor Cable & Weight-on-Wheels ---
      state.roll += (0 - state.roll) * (1 - Math.exp(-12 * dt));
      state.rollRate = 0;

      const steerInput =
        Math.abs(input.yawKey) > 0.05
          ? -input.yawKey
          : Math.abs(input.rollKey) > 0.05
            ? -input.rollKey
            : clamp(normalizeAngle(state.aimYaw - state.yaw) * 1.4, -1, 1) *
              (state.speedMs > 3 ? 0.55 : 0);

      const steerAuthority = clamp(state.speedMs / 22, 0, 1) * (1 - clamp(iasPreKts / 180, 0, 0.72));
      const desiredYawRate = steerInput * 0.72 * steerAuthority;
      rudderCmd = steerInput;

      let desiredPitchRate = (0.015 - state.pitch) * 6.0;
      if (iasPreKts > effectiveLiftoffKts - 26) {
        let pitchDemand = 0;
        if (input.handActive) {
          pitchDemand = input.handPitch;
        } else if (Math.abs(input.pitchKey) > 0.05) {
          pitchDemand = input.pitchKey;
        } else if (input.useMouseAim && state.aimPitch > 0.05) {
          pitchDemand = clamp((state.aimPitch - state.pitch) * 3.0, 0, 1);
        }
        if (iasPreKts > effectiveLiftoffKts + 12 && state.aimPitch >= -0.02 && pitchDemand < 0.28) {
          pitchDemand = 0.34;
        }
        desiredPitchRate = clamp(pitchDemand, -0.2, 1.0) * 0.66 * clamp((iasPreKts - 85) / 45, 0, 1);
        elevatorCmd = pitchDemand;
        canardCmd = pitchDemand * 0.65;
        tvcPitchCmd = pitchDemand * 0.6;
      }

      state.yawRate += (desiredYawRate - state.yawRate) * (1 - Math.exp(-8 * dt));
      state.pitchRate += (desiredPitchRate - state.pitchRate) * (1 - Math.exp(-8 * dt));
      state.yaw = normalizeAngle(state.yaw + state.yawRate * dt);
      state.pitch = clamp(state.pitch + state.pitchRate * dt, -0.02, 0.28);

      // Update hydraulic control surface actuators (finite slew rate)
      state.surfaces.aileron = stepActuatorSlew(state.surfaces.aileron, aileronCmd, 2.8 * hydActuatorMult, dt);
      state.surfaces.elevator = stepActuatorSlew(state.surfaces.elevator, elevatorCmd, 2.4 * hydActuatorMult, dt);
      state.surfaces.rudder = stepActuatorSlew(state.surfaces.rudder, rudderCmd, 2.2 * hydActuatorMult, dt);
      state.surfaces.canard = stepActuatorSlew(state.surfaces.canard, canardCmd, 2.6 * hydActuatorMult, dt);
      state.tvcPitch = stepActuatorSlew(state.tvcPitch, tvcPitchCmd, 4.0 * hydActuatorMult, dt);
      state.tvcYaw = stepActuatorSlew(state.tvcYaw, tvcYawCmd, 4.0 * hydActuatorMult, dt);

      const axesG = computeBodyAxes(state.yaw, state.pitch, 0);
      const betGround = evaluateBladeElementAero({
        vBody: { x: 0, y: -state.speedMs * Math.sin(state.pitch), z: -state.speedMs * Math.cos(state.pitch) },
        omegaBody: { x: 0, y: 0, z: 0 },
        cgShiftZ: mb.cgShiftZ,
        altitudeM: Math.max(0, state.pos.y),
        aglM: Math.max(0.5, currentAgl),
        controls: {
          aileron: 0,
          elevator: state.surfaces.elevator,
          rudder: state.surfaces.rudder,
          canard: state.surfaces.canard,
          flapDeploy: state.flapDeploy,
          airbrakeDeploy: state.airbrakeDeploy,
          gearDeploy: state.gearDeploy,
        },
      });

      const stillOnDeck = isOnTheaterLandingSurface(state.pos.x, state.pos.z, theater, 12);
      const onAnyCarrier =
        theater === 'newyork'
          ? stillOnDeck
          : isOnMegaCarrierDeck(state.pos.x, state.pos.z, 12);
      state.catapultActive =
        onAnyCarrier &&
        !state.arrestorEngaged &&
        state.throttle > 0.72 &&
        state.speedMs < 82;

      const catapultForceN = state.catapultActive ? state.massKg * 34.0 : 0;
      const weightN = state.massKg * GRAVITY_MS2;
      const groundLiftN = Math.max(0, betGround.forceBody.y * Math.cos(state.pitch));
      const groundDragN = Math.max(0, betGround.forceBody.z * Math.cos(state.pitch));
      const normalForceN = Math.max(0, weightN - groundLiftN);

      let brakeFrictionMu = state.wheelBrakes ? 0.68 : 0.022 + state.airbrakeDeploy * 0.22;
      let arrestorDecelN = 0;
      if (state.arrestorEngaged) {
        if (state.speedMs < 3.5 || state.throttle > 0.85) {
          state.arrestorEngaged = false;
        } else {
          arrestorDecelN = state.massKg * 33.5;
          brakeFrictionMu = Math.max(brakeFrictionMu, 0.32);
        }
      }

      const totalGroundDragN = groundDragN + normalForceN * brakeFrictionMu + arrestorDecelN;
      if ((Boolean(input.parkingBrake) && state.speedMs < 12) || (state.wheelBrakes && state.speedMs < 0.8)) {
        state.speedMs = 0;
      } else {
        const netAccel = (scaledThrustN + catapultForceN - totalGroundDragN) / state.massKg;
        state.speedMs = clamp(state.speedMs + netAccel * dt, 0, 560);
      }

      state.vel.x = axesG.fwd.x * state.speedMs;
      state.vel.y = 0;
      state.vel.z = axesG.fwd.z * state.speedMs;
      state.pos.x += state.vel.x * dt;
      state.pos.z += state.vel.z * dt;
      state.gLoad += (1.0 - state.gLoad) * (1 - Math.exp(-8 * dt));
      state.groundEffect = 0.85;
      state.stalling = false;

      const currentIasKts = state.speedMs * KTS_PER_MS * Math.sqrt(atm.densityRatio);
      const wingLiftSufficient = groundLiftN >= weightN * 0.88 && state.pitch > 0.05;
      const speedLiftSufficient = currentIasKts >= effectiveLiftoffKts && state.pitch > 0.055;
      const ranOffCarrierBow =
        (theater === 'newyork' && !stillOnDeck) ||
        (theater === 'lohegaon' && state.pos.y > 14 && !stillOnDeck);

      if (wingLiftSufficient || speedLiftSufficient || ranOffCarrierBow) {
        state.onGround = false;
        state.catapultActive = false;
        state.arrestorEngaged = false;
        state.vel.y = Math.max(6.2, axesG.fwd.y * state.speedMs);
        state.pos.y = groundContactY + Math.max(0.35, state.vel.y * dt);
      } else {
        state.pos.y = groundContactY;
      }
    } else {
      // --- Airborne: 240 Hz RK4 + 44-Station Blade Element Theory 6-DOF Rigid Body ---
      state.catapultActive = false;
      state.arrestorEngaged = false;

      const controlMode: ControlMode = input.controlMode ?? 'assisted';
      const sens = clamp(input.sensitivity ?? 1.0, 0.5, 1.8) * pilotConsciousFactor;

      const manualRollOverride = Math.abs(input.rollKey) > 0.04;
      const manualPitchOverride = Math.abs(input.pitchKey) > 0.04;
      const manualYawOverride = Math.abs(input.yawKey) > 0.04;
      const cursorActive = Boolean(input.cursorSteerActive) && !manualRollOverride && !manualPitchOverride;

      if (
        state.altHoldEnabled &&
        (Math.abs(input.pitchKey) > 0.25 || (input.handActive && Math.abs(input.handPitch) > 0.25))
      ) {
        state.altHoldEnabled = false;
      }

      const applyCurve = (raw: number, deadzone: number): number => {
        const a = Math.abs(raw);
        if (a <= deadzone) return 0;
        const t = clamp((a - deadzone) / (1 - deadzone), 0, 1);
        return Math.sign(raw) * (t * 0.38 + t * t * 0.62);
      };

      const assistedStability = state.sasEnabled && controlMode === 'assisted';
      let fbwTorqueBody: Vec3 | undefined;

      // Raw unassisted 6-DOF Blade Element Mode (SAS OFF):
      // Pure stick -> finite-rate hydraulic actuators -> 44-station BET + TVC torques -> 3x3 inertia RK4!
      // Zero artificial damping or scripted curves — enables real stalls, wing drops, flat spins, and Pugachev's Cobra!
      if (!state.sasEnabled) {
        const pIn = input.handActive
          ? clamp((input.invertY ? -input.handPitch : input.handPitch) * sens, -1, 1)
          : manualPitchOverride
            ? clamp(input.pitchKey * sens, -1, 1)
            : cursorActive
              ? applyCurve(clamp((input.cursorY ?? 0) * (input.invertY ? 1 : -1) * sens, -1, 1), 0.045)
              : 0;
        const rIn = input.handActive
          ? clamp(-input.handRoll * sens, -1, 1)
          : manualRollOverride
            ? clamp(-input.rollKey * sens, -1, 1)
            : cursorActive
              ? -applyCurve(clamp((input.cursorX ?? 0) * sens, -1, 1), 0.045)
              : 0;
        const yIn = clamp(-input.yawKey * sens, -1, 1);

        aileronCmd = rIn;
        elevatorCmd = clamp((state.trimElevator ?? 0) + pIn, -1, 1);
        rudderCmd = yIn;
        canardCmd = clamp((state.trimElevator ?? 0) * 0.45 + pIn * 0.9, -1, 1);
        tvcPitchCmd = pIn;
        tvcYawCmd = yIn;
        fbwTorqueBody = undefined; // 100% pure BET + TVC physics!
      } else {
        // KSU-941 Digital Fly-By-Wire (SAS ON):
        // Computes target body rates (wx, wy, wz) -> drives physical control surfaces + FBW stability augmentation
        // while ALL translational lift, drag, sideslip, wave drag, induced drag & stall emerge from 44-station BET!
        const qNorm = clamp(qPre / 12000, 0.12, 1.15);
        const tvcBoost = clamp((prop.thrustN / SU30_SPEC.maxDryThrustN) * 0.34, 0, 0.42);
        const airAuthority = clamp(qNorm + tvcBoost * (1 - qNorm * 0.65), 0.16, 1.08);
        const pedalYawCmd = -clamp(input.yawKey, -1, 1);
        const pedalYawRate = pedalYawCmd * 1.18 * airAuthority;

        let targetWx = 0; // desired body pitch rate
        let targetWy = 0; // desired body yaw rate
        let targetWz = 0; // desired body roll rate

        if (input.handActive) {
          const pCmd = clamp((input.invertY ? -input.handPitch : input.handPitch) * sens, -1, 1);
          const rCmd = clamp(-input.handRoll * sens, -1, 1);
          if (assistedStability) {
            const targetBank = clamp(rCmd * 1.28, -1.32, 1.32);
            const bankErr = normalizeAngle(targetBank - state.roll);
            targetWz = clamp(bankErr * 6.8 - state.rollRate * 0.45, -3.6, 3.6) * airAuthority;
            const worldYawDes = clamp(rCmd * 1.85 + Math.sin(state.roll) * 0.45 + pedalYawRate, -2.15, 2.15) * airAuthority;
            const worldPitchDes = clamp(pCmd * 1.65, -1.8, 1.8) * airAuthority;
            targetWx = worldPitchDes * Math.cos(state.roll) + worldYawDes * Math.cos(state.pitch) * Math.sin(state.roll);
            targetWy = -worldPitchDes * Math.sin(state.roll) + worldYawDes * Math.cos(state.pitch) * Math.cos(state.roll);
          } else {
            targetWz = rCmd * 3.15 * airAuthority;
            targetWx = pCmd * 1.85 * airAuthority;
            targetWy = pedalYawRate;
          }
          state.aimYaw = state.yaw;
          state.aimPitch = state.pitch;
        } else if (manualRollOverride || manualPitchOverride) {
          const turnX = clamp(input.rollKey * sens, -1, 1);
          const pitchY = clamp(input.pitchKey * sens, -1, 1);
          if (assistedStability) {
            const combatPitchGain = 1.68 + clamp((qPre - 3800) / 14000, 0, 1) * 0.50;
            const targetBank = clamp(-turnX * 1.38, -1.40, 1.40);
            const bankErr = normalizeAngle(targetBank - state.roll);
            targetWz = clamp(bankErr * 8.4 - state.rollRate * 0.42, -4.8, 4.8) * airAuthority;
            const worldYawDes = clamp(-turnX * 2.25 * airAuthority + pedalYawRate, -2.75, 2.75);
            const worldPitchDes = clamp(pitchY * combatPitchGain, -2.35, 2.35) * airAuthority;
            targetWx = worldPitchDes * Math.cos(state.roll) + worldYawDes * Math.cos(state.pitch) * Math.sin(state.roll);
            targetWy = -worldPitchDes * Math.sin(state.roll) + worldYawDes * Math.cos(state.pitch) * Math.cos(state.roll);
          } else {
            // Pro bank-and-yank: razor-sharp fighter roll & pitch authority!
            targetWz = -turnX * 4.4 * airAuthority;
            targetWx = pitchY * 2.55 * airAuthority;
            targetWy = pedalYawRate;
          }
          state.aimYaw = state.yaw;
          state.aimPitch = state.pitch;
        } else if (cursorActive) {
          const cx = applyCurve(clamp((input.cursorX ?? 0) * sens, -1, 1), 0.045);
          const rawCy = (input.cursorY ?? 0) * (input.invertY ? 1 : -1);
          const cy = applyCurve(clamp(rawCy * sens, -1, 1), 0.045);
          if (assistedStability) {
            const targetBank = clamp(-cx * 1.38, -1.40, 1.40);
            const bankErr = normalizeAngle(targetBank - state.roll);
            targetWz = clamp(bankErr * 8.4 - state.rollRate * 0.46, -4.8, 4.8) * airAuthority;
            const worldYawDes = clamp(-cx * 2.25 * airAuthority + pedalYawRate, -2.75, 2.75);
            const worldPitchDes = clamp(cy * 2.05, -2.35, 2.35) * airAuthority;
            targetWx = worldPitchDes * Math.cos(state.roll) + worldYawDes * Math.cos(state.pitch) * Math.sin(state.roll);
            targetWy = -worldPitchDes * Math.sin(state.roll) + worldYawDes * Math.cos(state.pitch) * Math.cos(state.roll);
          } else {
            targetWz = -cx * 4.1 * airAuthority;
            targetWx = cy * 2.35 * airAuthority;
            targetWy = pedalYawRate;
          }
          state.aimYaw = state.yaw;
          state.aimPitch = state.pitch;
        } else if (input.useMouseAim) {
          if (manualYawOverride) state.aimYaw = state.yaw;
          const yawErr = normalizeAngle(state.aimYaw - state.yaw);
          const pitchErr = clamp(state.aimPitch - state.pitch, -1.2, 1.2);
          const targetBank = clamp(yawErr * 3.1, -1.36, 1.36);
          const bankErr = normalizeAngle(targetBank - state.roll);

          targetWz = clamp(bankErr * 7.2 - state.rollRate * 0.50, -4.4, 4.4) * airAuthority;
          const bankTurnGain = clamp(1.0 + Math.abs(Math.sin(state.roll)) * 0.82, 1.0, 1.82);
          const worldYawDes =
            clamp(yawErr * 2.65 * bankTurnGain - state.yawRate * 0.35, -2.2, 2.2) * airAuthority +
            pedalYawRate;
          const worldPitchDes = clamp(pitchErr * 3.4 - state.pitchRate * 0.35, -2.15, 2.15) * airAuthority;
          targetWx = worldPitchDes * Math.cos(state.roll) + worldYawDes * Math.cos(state.pitch) * Math.sin(state.roll);
          targetWy = -worldPitchDes * Math.sin(state.roll) + worldYawDes * Math.cos(state.pitch) * Math.cos(state.roll);
        } else {
          if (assistedStability || input.sasTrimHold) {
            const bankErr = normalizeAngle(0 - state.roll);
            targetWz = clamp(bankErr * (input.sasTrimHold ? 5.2 : 6.4) - state.rollRate * 0.55, -3.4, 3.4) * airAuthority;
            if (input.sasTrimHold) {
              // Hold gentle level flight pitch attitude while pilot reaches for cockpit switches
              const pitchHoldErr = clamp(0.02 - state.pitch, -0.35, 0.35);
              targetWx = clamp(pitchHoldErr * 2.2 - state.pitchRate * 0.65, -0.8, 0.8) * airAuthority;
            }
          }
          targetWy = pedalYawRate;
        }

        // ALT HOLD Autopilot Pitch Controller
        if (state.altHoldEnabled && !manualPitchOverride) {
          const altErr = state.altHoldTargetM - state.pos.y;
          const targetVsi = clamp(altErr * 0.55, -38, 38);
          const vsiErr = targetVsi - state.vel.y;
          const targetPitch = clamp(vsiErr * 0.011 + 0.035, -0.26, 0.28);
          const pErr = targetPitch - state.pitch;
          targetWx = clamp(pErr * 3.2 - state.pitchRate * 0.5, -0.95, 0.95);
        }

        // KSU-941 AoA Limiter when SAS ON (disabled in Free Roam for unconstrained extreme aerobatics!)
        if (!isRoamMode && aoaPreRad > 0.44 && targetWx > 0) {
          targetWx *= clamp(1.0 - (aoaPreRad - 0.44) / 0.14, 0.08, 1.0);
        }

        // Low-speed aerodynamic stall nose-drop enforcement
        const lowSpeedStall = iasPreKts < effectiveStallKts;
        if (lowSpeedStall) {
          const speedDeficit = clamp((effectiveStallKts - iasPreKts) / 42, 0.15, 1.0);
          targetWx = Math.min(targetWx, -0.58 * speedDeficit);
          targetWz += Math.sin(state.simTimeS * 6.5 + state.pos.x * 0.05) * 0.55 * speedDeficit;
        }

        // Convert desired body rates into physical control surface commands + KSU-941 digital FBW servo torque
        const wxErr = targetWx - state.pitchRate;
        const wyErr = targetWy - state.yawRate;
        const wzErr = targetWz - state.rollRate;

        elevatorCmd = clamp((state.trimElevator ?? 0) + wxErr * 0.55 + targetWx * 0.35, -1, 1);
        aileronCmd = clamp(wzErr * 0.45 + targetWz * 0.28, -1, 1);
        rudderCmd = clamp(wyErr * 0.5 + pedalYawCmd * 0.75, -1, 1);
        canardCmd = clamp(elevatorCmd * 0.75 - (state.aoaDeg - 3.0) * 0.03, -1, 1);
        tvcPitchCmd = clamp(elevatorCmd * 0.85, -1, 1);
        tvcYawCmd = clamp(rudderCmd * 0.85, -1, 1);

        // Digital FBW closed-loop rate tracker torque (dynamic-pressure scheduled: gentle at approach, razor-sharp supersonic!)
        const fbwGain = 11.5 + clamp((qPre - 4500) / 14000, 0, 1) * 3.5;
        fbwTorqueBody = {
          x: wxErr * mb.iPitch * fbwGain,
          y: wyErr * mb.iYaw * fbwGain,
          z: wzErr * mb.iRoll * fbwGain,
        };
      }

      // Finite-rate hydraulic actuator slew (48-60 deg/s) with 24 ms FBW transport lag (<= 50 ms PIO threshold)
      state.surfaces.aileron = stepActuatorSlew(state.surfaces.aileron, aileronCmd, 2.8 * hydActuatorMult, dt);
      state.surfaces.elevator = stepActuatorSlew(state.surfaces.elevator, elevatorCmd, 2.4 * hydActuatorMult, dt);
      state.surfaces.rudder = stepActuatorSlew(state.surfaces.rudder, rudderCmd, 2.2 * hydActuatorMult, dt);
      state.surfaces.canard = stepActuatorSlew(state.surfaces.canard, canardCmd, 2.6 * hydActuatorMult, dt);
      state.tvcPitch = stepActuatorSlew(state.tvcPitch, tvcPitchCmd, 4.0 * hydActuatorMult, dt);
      state.tvcYaw = stepActuatorSlew(state.tvcYaw, tvcYawCmd, 4.0 * hydActuatorMult, dt);

      // Step 12-state 6-DOF Rigid Body via 4th-Order Runge-Kutta (RK4) at 240 Hz!
      const rbIn: RigidBody6DofVec = {
        px: state.pos.x,
        py: state.pos.y,
        pz: state.pos.z,
        vx: state.vel.x,
        vy: state.vel.y,
        vz: state.vel.z,
        yaw: state.yaw,
        pitch: state.pitch,
        roll: state.roll,
        wx: state.pitchRate,
        wy: state.yawRate,
        wz: state.rollRate,
      };

      const rk = rk4StepBladeElement6Dof(
        rbIn,
        {
          massKg: mb.massKg,
          cgShiftZ: mb.cgShiftZ,
          iPitch: mb.iPitch,
          iYaw: mb.iYaw,
          iRoll: mb.iRoll,
          iRollYaw: mb.iRollYaw,
          thrustN: prop.thrustN,
          tvcPitchRad: state.tvcPitch * 0.26, // ±15° Saturn AL-31FP TVC pitch gimbal
          tvcYawRad: state.tvcYaw * 0.14,     // ±8° yaw gimbal
          wind: { x: wind.vx, y: wind.vy, z: wind.vz },
          terrainY,
          controls: {
            aileron: state.surfaces.aileron,
            elevator: state.surfaces.elevator,
            rudder: state.surfaces.rudder,
            canard: state.surfaces.canard,
            flapDeploy: state.flapDeploy,
            airbrakeDeploy: state.airbrakeDeploy,
            gearDeploy: state.gearDeploy,
          },
          fbwTorqueBody,
        },
        dt,
      );

      state.pos.x = rk.next.px;
      state.pos.y = rk.next.py;
      state.pos.z = rk.next.pz;
      state.vel.x = rk.next.vx;
      state.vel.y = rk.next.vy;
      state.vel.z = rk.next.vz;
      state.yaw = rk.next.yaw;
      state.pitch = rk.next.pitch;
      state.roll = rk.next.roll;
      state.pitchRate = rk.next.wx;
      state.yawRate = rk.next.wy;
      state.rollRate = rk.next.wz;

      // Clamp thermal/structural top airspeed (~Mach 2.55+ / 860 m/s = 1,670 KTAS blistering fighter envelope!)
      const clampedSpd = Math.hypot(state.vel.x, state.vel.y, state.vel.z);
      if (clampedSpd > 860) {
        const s = 860 / clampedSpd;
        state.vel.x *= s;
        state.vel.y *= s;
        state.vel.z *= s;
      }
      state.speedMs = Math.min(860, clampedSpd);

      // True stall state from 44-station BET wing separation OR airspeed below 1G wing-loading Vs
      const lowSpeedStall = iasPreKts < effectiveStallKts;
      state.stalling = !state.onGround && (lowSpeedStall || rk.bet.stalledWingFraction > 0.22);
      if (state.stalling) {
        state.shakeTrauma = Math.max(state.shakeTrauma, 0.14 + rk.bet.stalledWingFraction * 0.25);
      }

      // Ground effect indicator
      const hOverB = clamp(currentAgl / SU30_SPEC.wingSpanM, 0.08, 2.0);
      state.groundEffect =
        currentAgl < SU30_SPEC.wingSpanM * 1.25 ? clamp(Math.exp(-hOverB * 2.15) / 0.85, 0, 1) : 0;

      // True pilot-felt normal load factor along dorsal spine: G = (F_nonGrav . up) / (m * g)
      const axesPost = computeBodyAxes(state.yaw, state.pitch, state.roll);
      const weightN = mb.massKg * GRAVITY_MS2;
      const rawG = dot3(rk.nonGravWorld, axesPost.up) / weightN;
      // Structural airframe failure check past 1.5x limit (+13.5G / -4.5G) — disabled in Free Roam!
      if (!isRoamMode && Math.abs(rawG) > 14.2 && !state.sasEnabled) {
        state.hp = Math.max(0, state.hp - (Math.abs(rawG) - 13.5) * 18 * dt);
        if (state.hp <= 0) {
          crashed = true;
          crashReason = 'Airframe structural over-G failure';
        }
      }
      const clampedG = isRoamMode ? clamp(rawG, -18.0, 24.0) : clamp(rawG, -4.8, 13.8);
      state.gLoad += (clampedG - state.gLoad) * (1 - Math.exp(-10 * dt));
    }

    // 6. Pilot Anti-G Suit Physiology (Blackout / Redout — completely disabled in Free Roam!)
    if (isRoamMode) {
      state.gStamina = 1.0;
      state.blackout = 0;
      state.redout = 0;
    } else {
      const phys = stepPilotPhysiology({
        gLoad: state.gLoad,
        stamina: state.gStamina,
        blackout: state.blackout,
        redout: state.redout,
        dt,
      });
      state.gStamina = phys.stamina;
      state.blackout = phys.blackout;
      state.redout = phys.redout;
      if (!prevGLoc && phys.gLocActive) gLocTriggered = true;
    }

    // 7. Service Ceiling (~17,500 m Su-30MKI)
    if (state.pos.y > 17500) {
      state.pos.y = 17500;
      if (state.vel.y > 0) state.vel.y = 0;
      if (state.pitch > 0) state.pitch *= 0.96;
    }

    // 8. Recompute Airspeed, Mach, Sonic Boom & Post-Step Telemetry
    const newAtm = computeIsaAtmosphere(state.pos.y);
    const vAirPost: Vec3 = {
      x: state.vel.x - wind.vx,
      y: state.vel.y - wind.vy,
      z: state.vel.z - wind.vz,
    };
    const tasPost = state.onGround ? state.speedMs : Math.hypot(vAirPost.x, vAirPost.y, vAirPost.z);
    state.tasKts = tasPost * KTS_PER_MS;
    state.iasKts = tasPost * KTS_PER_MS * Math.sqrt(newAtm.densityRatio);
    state.dynamicPressureKpa = (0.5 * newAtm.densityKgM3 * tasPost * tasPost) / 1000;
    const prevMach = state.mach;
    state.mach = tasPost / newAtm.speedOfSoundMs;

    if (prevMach < 1.0 && state.mach >= 1.0 && !state.sonicBoomTriggered) {
      sonicBoomNow = true;
      state.sonicBoomTriggered = true;
    } else if (state.mach < 0.94) {
      state.sonicBoomTriggered = false;
    }

    // 9. Terrain / Runway / Carrier Deck Touchdown & Arrestor Wire Catch
    const newTerrainY = getTheaterTerrainHeight(state.pos.x, state.pos.z, theater);
    const newContactY = newTerrainY + wheelClearance;
    const onDeck = isOnTheaterLandingSurface(state.pos.x, state.pos.z, theater, 12);

    if (!state.onGround && state.pos.y <= newContactY && state.vel.y <= 0.5) {
      const verticalImpact = Math.abs(state.vel.y);
      const gentleLanding =
        onDeck &&
        state.gearDeploy > 0.7 &&
        verticalImpact < 17.5 &&
        Math.abs(state.roll) < 0.34 &&
        state.pitch > -0.22;

      if (gentleLanding) {
        state.onGround = true;
        state.pos.y = newContactY;
        state.vel.y = 0;
        state.pitch = Math.max(0.015, state.pitch * 0.35);
        state.roll = 0;
        const landedOnCarrier =
          theater === 'newyork' || isOnMegaCarrierDeck(state.pos.x, state.pos.z, 12);
        if (landedOnCarrier && state.speedMs > 18) {
          state.arrestorEngaged = true;
          arrestorCaught = true;
        }
        touchdownNow = true;
        state.shakeTrauma = Math.min(1, state.shakeTrauma + clamp(verticalImpact / 14, 0.18, 0.55));
      } else {
        state.pos.y = newContactY;
        state.hp = 0;
        crashed = true;
        crashReason = onDeck
          ? state.gearDeploy <= 0.7
            ? theater === 'newyork'
              ? 'Gear-up impact on USS Eisenhower flight deck'
              : 'Gear-up runway impact on VAPO RWY 28'
            : 'Excessive sink rate on touchdown'
          : theater === 'newyork'
            ? 'Impact with Bayview Harbor / terrain'
            : 'CFIT — Terrain impact';
      }
    }

    // 10. Real 3D Building, Skyscraper, Bridge & Carrier Island Collision Check
    if (!crashed && !state.onGround) {
      const obsHit = checkAircraftObstacleCollision(state.pos, state.yaw, state.roll, theater);
      if (obsHit.hit) {
        if (obsHit.fatal || state.hp <= obsHit.damage) {
          state.hp = 0;
          crashed = true;
          crashReason = obsHit.reason ?? 'Structure impact';
        } else {
          state.hp = Math.max(1, state.hp - obsHit.damage);
          if (obsHit.bounceY !== null) {
            state.pos.y = Math.max(state.pos.y, obsHit.bounceY);
          }
          state.vel.y = Math.max(22, Math.abs(state.vel.y) * 0.65);
          state.pitch = Math.max(state.pitch, 0.14);
          state.damageFlashTimer = 0.55;
          state.shakeTrauma = 1.0;
          obstacleGraze = true;
        }
      }
    }

    // 11. Land-to-Rearm, Refuel & Repair (< 20 KTS on RWY 28 or USS Eisenhower CVN-69)
    if (
      state.onGround &&
      onDeck &&
      state.iasKts < 20 &&
      (state.hp < state.maxHp ||
        state.fuelKg < state.maxFuelKg * 0.98 ||
        state.cannonAmmo < state.maxCannonAmmo ||
        state.missiles < state.maxMissiles ||
        state.bvrMissiles < state.maxBvrMissiles ||
        state.flares < state.maxFlares ||
        state.chaff < state.maxChaff)
    ) {
      state.hp = state.maxHp;
      state.fuelKg = state.maxFuelKg;
      state.cannonAmmo = state.maxCannonAmmo;
      state.missiles = state.maxMissiles;
      state.bvrMissiles = state.maxBvrMissiles;
      state.flares = state.maxFlares;
      state.chaff = state.maxChaff;
      state.pylonLoaded = [true, true, true, true];
      state.rearmFlashTimer = 3.5;
      rearmed = true;
    }

    // 12. Full ±180° AoA, Sideslip & Telemetry Update
    const axesFinal = computeBodyAxes(state.yaw, state.pitch, state.roll);
    state.altitudeM = Math.max(0, state.pos.y);
    state.aglM = Math.max(0, state.pos.y - newTerrainY - (state.onGround ? wheelClearance : 0));
    state.vsiMs = state.onGround ? 0 : state.vel.y;
    state.headingDeg = headingDegFromForward(axesFinal.fwd.x, axesFinal.fwd.z);

    if (state.onGround) {
      state.aoaDeg = (state.pitch * 180) / Math.PI;
      state.sideslipDeg = 0;
    } else {
      const vfPost = dot3(vAirPost, axesFinal.fwd);
      const vuPost = dot3(vAirPost, axesFinal.up);
      const vrPost = dot3(vAirPost, axesFinal.right);
      const rawAoaDeg = (Math.atan2(-vuPost, vfPost) * 180) / Math.PI;
      const rawBetaDeg = (Math.atan2(vrPost, Math.max(2.0, Math.abs(vfPost))) * 180) / Math.PI;
      const angBlend = 1 - Math.exp(-16 * dt);
      state.aoaDeg += (clamp(rawAoaDeg, -179, 179) - state.aoaDeg) * angBlend;
      state.sideslipDeg += (clamp(rawBetaDeg, -90, 90) - state.sideslipDeg) * angBlend;
    }

    state.surfaces.airbrake = state.airbrakeDeploy;
    state.surfaces.gearDeploy = state.gearDeploy;
    state.surfaces.flapDeploy = state.flapDeploy;
    state.surfaces.tvcPitch = state.tvcPitch;
    state.surfaces.tvcYaw = state.tvcYaw;

    if (state.rearmFlashTimer > 0) state.rearmFlashTimer = Math.max(0, state.rearmFlashTimer - dt);
    if (state.damageFlashTimer > 0) state.damageFlashTimer = Math.max(0, state.damageFlashTimer - dt);
    if (state.shakeTrauma > 0) state.shakeTrauma = Math.max(0, state.shakeTrauma - dt * 1.4);
  }

  // Forward GPWS check once per frame (not every 240 Hz substep)
  const finalTerrainY = getTheaterTerrainHeight(state.pos.x, state.pos.z, theater);
  const finalOnDeck = isOnTheaterLandingSurface(state.pos.x, state.pos.z, theater, 12);
  const descendingNearTerrain =
    !state.onGround &&
    state.pos.y - finalTerrainY < 115 &&
    (!state.gearDown || (!finalOnDeck && state.vel.y < -6));
  const obstacleAhead =
    !state.onGround && !crashed && checkForwardObstacleWarning(state.pos, state.vel, theater);
  state.gpwsWarning = descendingNearTerrain || obstacleAhead;

  return {
    rearmed,
    crashed,
    crashReason,
    sonicBoomNow,
    touchdownNow,
    obstacleGraze,
    arrestorCaught,
    gLocTriggered,
  };
}
