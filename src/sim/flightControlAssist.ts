import * as THREE from 'three';
import { computeIsaAtmosphere } from './aeroModel';
import { clamp, KTS_PER_MS, normalizeAngle } from './flightPhysics';
import { getTheaterTerrainHeight, headingDegFromForward } from './terrainMath';
import type { MapTheater, PlayerFlightState, Vec3 } from './types';

export type FollowTrackMode = 'off' | 'pursuit' | 'padlock';
export type TouchStickMode = 'floating' | 'fixed';

export interface TouchStickSample {
  /** Normalized roll axis (-1 left .. +1 right) with deadzone & precision curve applied */
  x: number;
  /** Normalized pitch axis (-1 up/forward .. +1 down/back) with deadzone & precision curve applied */
  y: number;
  /** Visual knob offset in CSS pixels */
  knobX: number;
  knobY: number;
  /** Radial magnitude 0..1 */
  magnitude: number;
  /** True when pilot pulls full aft deflection (useful for PSM / Cobra visual cue) */
  fullAftPull: boolean;
}

/**
 * Dual-zone precision virtual flight stick response mapper:
 * - Generous radial throw (default 64 px) so micro-aiming gun shots feels effortless
 * - Smooth radial deadzone (6.5%) eliminates thumb jitter without sudden jumps
 * - Cubic/quadratic expo curve gives ultra-fine center control & full 100% authority at outer rim
 */
export function computeTouchStickOutput(
  dx: number,
  dy: number,
  radiusPx = 64,
  deadzone = 0.065,
  expo = 0.58,
): TouchStickSample {
  const safeR = Math.max(24, radiusPx);
  const dist = Math.hypot(dx, dy);
  const clampedDist = Math.min(dist, safeR);
  const mag = clampedDist / safeR;

  const dirX = dist > 1e-4 ? dx / dist : 0;
  const dirY = dist > 1e-4 ? dy / dist : 0;
  const knobX = dirX * clampedDist;
  const knobY = dirY * clampedDist;

  if (mag <= deadzone) {
    return {
      x: 0,
      y: 0,
      knobX,
      knobY,
      magnitude: mag,
      fullAftPull: false,
    };
  }

  const scaledMag = clamp((mag - deadzone) / (1 - deadzone), 0, 1);
  // Smooth blend of linear + cubic response preserves fine center aiming while snapping hard at full throw
  const curvedMag = scaledMag * (1 - expo) + scaledMag * scaledMag * scaledMag * expo;

  const x = clamp(dirX * curvedMag, -1, 1);
  const y = clamp(dirY * curvedMag, -1, 1);

  return {
    x,
    y,
    knobX,
    knobY,
    magnitude: scaledMag,
    fullAftPull: y > 0.82 && Math.abs(x) < 0.45,
  };
}

export interface TrackableTarget {
  id: number;
  callsign: string;
  isFriendly: boolean;
  pos: Vec3;
  vel: Vec3;
  speedMs: number;
}

export interface FollowTrackSolution {
  /** Desired stick roll command (-1 left .. +1 right) for Assisted/Pro flight director */
  rollCmd: number;
  /** Desired stick pitch command (-1 nose down .. +1 nose up) */
  pitchCmd: number;
  /** Desired rudder yaw command (-1 left .. +1 right) */
  yawCmd: number;
  /** Desired throttle 0..1.15 (auto-closes when far, speed-matches on target's six!) */
  throttleCmd: number;
  /** True when airbrake should deploy to avoid overshooting a slow bandit */
  wantAirbrake: boolean;
  /** Straight-line slant range in meters */
  rangeM: number;
  /** Positive = closing toward target, negative = opening (knots) */
  closureKts: number;
  /** Off-boresight angle in degrees (0 = dead ahead in crosshair) */
  offBoresightDeg: number;
  /** True when nose & range are within lethal gun firing envelope */
  inGunEnvelope: boolean;
  /** True when nose & range are within missile lock/launch envelope */
  inMissileEnvelope: boolean;
  /** Status tag for crisp HUD readout */
  statusLabel: 'INTERCEPT' | 'CLOSING' | 'ON SIX · SHOOT' | 'MATCHING' | 'BREAK FLOOR';
}

/**
 * Computes closed-loop 3D Lead-Pursuit & Formation Follow-Track flight director commands.
 * Works seamlessly for both hostile bandits (pulls gun/missile lead onto their six) and
 * friendly squadron wingmen (smooth formation station-keeping behind their wing).
 * Includes active anti-CFIT terrain floor protection so pursuit never dives into ground/ocean.
 */
export function computeFollowTrackCommand(
  player: Pick<PlayerFlightState, 'pos' | 'vel' | 'yaw' | 'pitch' | 'roll' | 'speedMs' | 'aglM'>,
  target: TrackableTarget,
  terrainHeightAheadM: number,
): FollowTrackSolution {
  const relX = target.pos.x - player.pos.x;
  const relY = target.pos.y - player.pos.y;
  const relZ = target.pos.z - player.pos.z;
  const rangeM = Math.max(1, Math.hypot(relX, relY, relZ));

  // Lead intercept point:
  // - Hostiles: aim at gun/missile lead point (proportional to projectile time-of-flight)
  // - Friendlies: aim for a clean trail/echelon offset 110 m behind wingman's tail!
  let aimX = target.pos.x;
  let aimY = target.pos.y;
  let aimZ = target.pos.z;

  if (target.isFriendly) {
    const tSpd = Math.max(1, Math.hypot(target.vel.x, target.vel.y, target.vel.z));
    const tx = target.vel.x / tSpd;
    const ty = target.vel.y / tSpd;
    const tz = target.vel.z / tSpd;
    // Right wing echelon trail offset: 95m behind, 28m right, 8m above
    const rx = -tz;
    const rz = tx;
    aimX = target.pos.x - tx * 95 + rx * 28;
    aimY = target.pos.y - ty * 95 + 8;
    aimZ = target.pos.z - tz * 95 + rz * 28;
  } else {
    // Pure-to-lead pursuit blend: lead more tightly inside 1.6 km for lethal cannon & R-73 tracks
    const leadSec = clamp(rangeM / 920, 0.08, 1.45);
    aimX = target.pos.x + target.vel.x * leadSec;
    aimY = target.pos.y + target.vel.y * leadSec;
    aimZ = target.pos.z + target.vel.z * leadSec;
  }

  // Strict Anti-CFIT terrain floor guard: lift aim point well above rising terrain/water
  const minSafeAlt = terrainHeightAheadM + 115;
  let terrainGuardActive = false;
  if (aimY < minSafeAlt) {
    aimY = minSafeAlt;
  }
  if (player.pos.y < terrainHeightAheadM + 95 && player.vel.y < 10) {
    terrainGuardActive = true;
    aimY = Math.max(aimY, terrainHeightAheadM + 260);
  }

  const dx = aimX - player.pos.x;
  const dy = aimY - player.pos.y;
  const dz = aimZ - player.pos.z;
  const aimDist = Math.max(1, Math.hypot(dx, dy, dz));
  const dirX = dx / aimDist;
  const dirY = dy / aimDist;
  const dirZ = dz / aimDist;

  // Player nose forward vector
  const cy = Math.cos(player.yaw);
  const sy = Math.sin(player.yaw);
  const cp = Math.cos(player.pitch);
  const sp = Math.sin(player.pitch);
  const fwdX = -sy * cp;
  const fwdY = sp;
  const fwdZ = -cy * cp;

  // True off-boresight angle to actual target aircraft
  const losX = relX / rangeM;
  const losY = relY / rangeM;
  const losZ = relZ / rangeM;
  const cosAngle = clamp(fwdX * losX + fwdY * losY + fwdZ * losZ, -1, 1);
  const offBoresightDeg = (Math.acos(cosAngle) * 180) / Math.PI;

  // Closure rate (+ = closing in knots)
  const relVelX = player.vel.x - target.vel.x;
  const relVelY = player.vel.y - target.vel.y;
  const relVelZ = player.vel.z - target.vel.z;
  const closureMs = relVelX * losX + relVelY * losY + relVelZ * losZ;
  const closureKts = closureMs * KTS_PER_MS;

  // Desired heading & pitch angle toward aim point
  const desiredYaw = Math.atan2(-dirX, -dirZ);
  const horizAim = Math.max(1e-3, Math.hypot(dirX, dirZ));
  const desiredPitch = clamp(Math.atan2(dirY, horizAim), -0.95, 1.05);

  const yawErr = normalizeAngle(desiredYaw - player.yaw);
  const pitchErr = clamp(desiredPitch - player.pitch, -1.2, 1.2);

  // Smooth proportional-derivative pursuit commands compatible with both Assisted & Pro modes:
  // Negative yawErr = target is to our RIGHT (+rollKey turns right)
  const rollCmd = clamp(-yawErr * 1.45, -1, 1);
  const pitchCmd = terrainGuardActive
    ? clamp(Math.max(0.65, pitchErr * 1.85), -1, 1)
    : clamp(pitchErr * 1.75, -1, 1);
  const yawCmd = clamp(-yawErr * 0.55, -0.5, 0.5);

  // Smart Energy & Distance-Keeping Throttle Controller
  const desiredRangeM = target.isFriendly ? 110 : 520;
  const rangeErr = rangeM - desiredRangeM;
  const desiredSpeedMs = clamp(
    target.speedMs + clamp(rangeErr * 0.14, -75, 155),
    125,
    460,
  );
  const speedErr = desiredSpeedMs - player.speedMs;

  let throttleCmd = clamp(0.76 + speedErr * 0.0085, 0.15, 1.15);
  if (rangeM > 1900 && !target.isFriendly) {
    throttleCmd = 1.15; // Full WEP intercept sprint
  } else if (rangeM < 280 && closureMs > 30) {
    throttleCmd = 0.2; // Pull power back so we don't overshoot!
  }
  const wantAirbrake = rangeM < 420 && closureMs > 42 && player.speedMs > 160;

  const inGunEnvelope = !target.isFriendly && rangeM < 1650 && offBoresightDeg < 14;
  const inMissileEnvelope = !target.isFriendly && rangeM < 8500 && offBoresightDeg < 26;

  let statusLabel: FollowTrackSolution['statusLabel'] = 'INTERCEPT';
  if (terrainGuardActive) {
    statusLabel = 'BREAK FLOOR';
  } else if (target.isFriendly) {
    statusLabel = rangeM < 320 ? 'MATCHING' : 'CLOSING';
  } else if (inGunEnvelope) {
    statusLabel = 'ON SIX · SHOOT';
  } else if (rangeM < 2200) {
    statusLabel = 'CLOSING';
  }

  return {
    rollCmd,
    pitchCmd,
    yawCmd,
    throttleCmd,
    wantAirbrake,
    rangeM,
    closureKts,
    offBoresightDeg,
    inGunEnvelope,
    inMissileEnvelope,
    statusLabel,
  };
}

export interface ManualPsmInput {
  /** -1 nose down .. +1 nose up (pilot stick) */
  pitchStick: number;
  /** -1 left roll .. +1 right roll (pilot stick) */
  rollStick: number;
  /** -1 left yaw .. +1 right yaw (rudder pedals) */
  yawStick: number;
  /** 0..1.15 throttle setting */
  throttle: number;
  /** True when airbrake is held/engaged */
  airbrake: boolean;
}

export interface ManualPsmHudState {
  enabled: boolean;
  engaged: boolean; // True when actively inside post-stall quaternion envelope
  aoaDeg: number;
  cobraPeakDeg: number;
  statusText: string;
}

const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);
const _qStep = new THREE.Quaternion();
const _eulerScratch = new THREE.Euler(0, 0, 0, 'YXZ');
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _velDir = new THREE.Vector3();

/**
 * Pilot-Controlled Post-Stall Maneuvering (PSM / Direct-Stick Cobra & Kulbit) 6-DOF Quaternion Controller.
 *
 * Unlike canned autopilot tricks, the pilot flies EVERY DEGREE of Pugachev's Cobra, Kulbit 360° backflip,
 * and Herbst TVC J-Turn directly with their own touchscreen stick / keyboard / hand controls:
 *  - Pure world-space quaternion attitude eliminates Euler ±85° gimbal lock so you can pull past 90° -> 115° -> 360°!
 *  - Real high-AoA flat-plate braking decelerates forward momentum dramatically when nose whips past 40° AoA.
 *  - Releasing the stick gently weathervanes the nose back onto the flight vector OR holds high-AoA pitch authority
 *    while twin TVC nozzles visibly vector full deflection.
 */
export class ManualPsmController {
  private engaged = false;
  private readonly attitude = new THREE.Quaternion();
  private wx = 0; // body pitch rate rad/s (+ nose up)
  private wy = 0; // body yaw rate rad/s (+ nose left)
  private wz = 0; // body roll rate rad/s (+ left wing down)
  private cobraPeakDeg = 0;
  private settleTimer = 0;

  public isEngaged(): boolean {
    return this.engaged;
  }

  public getAttitudeQuaternion(): THREE.Quaternion | null {
    return this.engaged ? this.attitude : null;
  }

  public getPeakAoaDeg(): number {
    return this.cobraPeakDeg;
  }

  public reset(): void {
    this.engaged = false;
    this.wx = 0;
    this.wy = 0;
    this.wz = 0;
    this.cobraPeakDeg = 0;
    this.settleTimer = 0;
  }

  public engageFromPlayer(player: PlayerFlightState): void {
    if (this.engaged) return;
    _eulerScratch.set(player.pitch, player.yaw, player.roll, 'YXZ');
    this.attitude.setFromEuler(_eulerScratch);
    this.wx = clamp(player.pitchRate, -3.0, 3.0);
    this.wy = clamp(player.yawRate, -2.5, 2.5);
    this.wz = clamp(player.rollRate, -4.5, 4.5);
    this.cobraPeakDeg = Math.abs(player.aoaDeg);
    this.settleTimer = 0;
    this.engaged = true;
  }

  public disengageToPlayer(player: PlayerFlightState): void {
    if (!this.engaged) return;
    this.syncEulerBack(player);
    this.engaged = false;
    this.settleTimer = 0;
  }

  private syncEulerBack(player: PlayerFlightState): void {
    _eulerScratch.setFromQuaternion(this.attitude, 'YXZ');
    player.pitch = clamp(_eulerScratch.x, -1.44, 1.44);
    player.yaw = normalizeAngle(_eulerScratch.y);
    player.roll = normalizeAngle(_eulerScratch.z);
    player.aimYaw = player.yaw;
    player.aimPitch = player.pitch;
  }

  /**
   * Advances 1 frame of pilot-controlled Post-Stall TVC physics.
   * Returns `{ exited: true }` when pilot smoothly recovers back to normal forward flight
   * (or when PSM toggle is switched OFF and attitude is upright & low AoA).
   */
  public step(
    player: PlayerFlightState,
    input: ManualPsmInput,
    psmEnabled: boolean,
    rawDt: number,
    theater: MapTheater,
  ): { exited: boolean; sonicBoomNow: boolean } {
    if (!this.engaged) {
      return { exited: true, sonicBoomNow: false };
    }

    const dt = Math.min(Math.max(rawDt, 0.0005), 0.05);
    const prevMach = player.mach;

    // Extract orthonormal aircraft axes
    _fwd.set(0, 0, -1).applyQuaternion(this.attitude).normalize();
    _up.set(0, 1, 0).applyQuaternion(this.attitude).normalize();
    _right.set(1, 0, 0).applyQuaternion(this.attitude).normalize();

    const speedPre = Math.max(1, Math.hypot(player.vel.x, player.vel.y, player.vel.z));
    _velDir.set(player.vel.x / speedPre, player.vel.y / speedPre, player.vel.z / speedPre);

    const vf = _velDir.dot(_fwd);
    const vu = _velDir.dot(_up);
    const vr = _velDir.dot(_right);
    const aoaRad = Math.atan2(-vu, vf);
    const aoaDeg = (aoaRad * 180) / Math.PI;
    const betaRad = Math.atan2(vr, Math.max(0.08, Math.abs(vf)));

    // Twin AL-31FP TVC Post-Stall Angular Authority:
    // - Pulling full back whips pitch up to ~150 deg/s (real Su-30MKI Cobra rate!)
    // - Rudder/roll at high AoA creates authentic Herbst J-Turn yaw-whip!
    const highAoaFactor = clamp((Math.abs(aoaDeg) - 22) / 55, 0, 1);
    const pitchStick = clamp(input.pitchStick, -1, 1);
    const rollStick = clamp(input.rollStick, -1, 1);
    const yawStick = clamp(input.yawStick, -1, 1);

    // Subtle aerodynamic weathervane restoring torque when stick is released (lets pilot recover naturally!)
    const weathervanePitch = Math.abs(pitchStick) < 0.08 ? clamp(-aoaRad * 1.45, -1.8, 1.8) : 0;
    const targetWx = pitchStick * (2.55 + highAoaFactor * 0.45) + weathervanePitch;
    // At high AoA (>35°), rolling the stick also couples into TVC yaw so one thumb can pull Herbst J-Turns!
    const coupledTvcYaw = -yawStick * 2.15 - rollStick * highAoaFactor * 1.35;
    const targetWy = clamp(coupledTvcYaw - betaRad * 0.9, -2.4, 2.4);
    const targetWz = -rollStick * (3.95 - highAoaFactor * 0.9);

    const rateResp = 1 - Math.exp(-9.5 * dt);
    this.wx += (targetWx - this.wx) * rateResp;
    this.wy += (targetWy - this.wy) * rateResp;
    this.wz += (targetWz - this.wz) * rateResp;

    // Integrate quaternion in aircraft body axes (ZERO gimbal lock — supports 110° Cobra & 360° Kulbit!)
    this.attitude.multiply(_qStep.setFromAxisAngle(_axisX, this.wx * dt));
    this.attitude.multiply(_qStep.setFromAxisAngle(_axisY, this.wy * dt));
    this.attitude.multiply(_qStep.setFromAxisAngle(_axisZ, this.wz * dt));
    this.attitude.normalize();

    // Re-extract updated axes after rotation
    _fwd.set(0, 0, -1).applyQuaternion(this.attitude).normalize();
    _up.set(0, 1, 0).applyQuaternion(this.attitude).normalize();
    _right.set(1, 0, 0).applyQuaternion(this.attitude).normalize();

    // Physics:
    // 1. Twin engine thrust along nose vector (+ afterburner recovery surge!)
    const atm = computeIsaAtmosphere(player.pos.y);
    const throttleTarget = clamp(input.throttle, 0, 1.15);
    player.throttle += (throttleTarget - player.throttle) * (1 - Math.exp(-8 * dt));
    player.engineSpool += (player.throttle - player.engineSpool) * (1 - Math.exp(-4.5 * dt));
    player.afterburner = player.throttle > 0.96 ? clamp((player.throttle - 0.96) / 0.19, 0, 1) : 0;
    const thrustAccel = (3.8 + player.engineSpool * 18.5 + player.afterburner * 8.5) * Math.max(0.45, atm.densityRatio);

    // 2. Real high-AoA flat-plate aerodynamic braking (the iconic Cobra speed-dump!)
    const sinAoa = Math.sin(aoaRad);
    const dragCoeff = 0.00024 + sinAoa * sinAoa * 0.0036 + (input.airbrake ? 0.0014 : 0);
    const dragDecel = Math.min(145, dragCoeff * speedPre * speedPre * Math.max(0.35, atm.densityRatio));

    // 3. Wing lift + post-stall vortex lift redirects velocity smoothly toward nose as AoA reduces
    const liftAlignRate = (0.65 + (1 - highAoaFactor) * 1.45) * clamp(speedPre / 150, 0.3, 1.2);
    const desiredVx = _fwd.x * speedPre;
    const desiredVy = _fwd.y * speedPre;
    const desiredVz = _fwd.z * speedPre;
    const alignBlend = 1 - Math.exp(-liftAlignRate * dt);

    // Apply velocity alignment + thrust + high-AoA drag + gravity
    let vx = player.vel.x + (desiredVx - player.vel.x) * alignBlend;
    let vy = player.vel.y + (desiredVy - player.vel.y) * alignBlend;
    let vz = player.vel.z + (desiredVz - player.vel.z) * alignBlend;

    // Thrust along nose
    vx += _fwd.x * thrustAccel * dt;
    vy += _fwd.y * thrustAccel * dt;
    vz += _fwd.z * thrustAccel * dt;

    // Aerodynamic drag opposing velocity
    const vLen = Math.max(1, Math.hypot(vx, vy, vz));
    const speedAfterDrag = Math.max(58, vLen - dragDecel * dt);
    const scaleDrag = speedAfterDrag / vLen;
    vx *= scaleDrag;
    vy *= scaleDrag;
    vz *= scaleDrag;

    // Reduced gravity bleed during high-thrust TVC hang so pilot has thrilling hang-time without instant plummet
    const gravScale = 0.42 + (1 - highAoaFactor) * 0.38;
    vy -= 9.81 * gravScale * dt;

    // Clamp max supersonic speed & integrate position
    const finalSpd = Math.hypot(vx, vy, vz);
    if (finalSpd > 480) {
      const s = 480 / finalSpd;
      vx *= s;
      vy *= s;
      vz *= s;
    }

    player.vel.x = vx;
    player.vel.y = vy;
    player.vel.z = vz;
    player.pos.x += vx * dt;
    player.pos.y += vy * dt;
    player.pos.z += vz * dt;

    // Terrain floor safety guard (keeps pilot alive during low-altitude Cobra stunts!)
    const terrainY = getTheaterTerrainHeight(player.pos.x, player.pos.z, theater);
    const minY = terrainY + 18;
    if (player.pos.y < minY) {
      player.pos.y = minY;
      if (player.vel.y < 8) player.vel.y = 12;
    }

    // Recompute live telemetry
    const speedMs = Math.hypot(player.vel.x, player.vel.y, player.vel.z);
    player.speedMs = speedMs;
    player.tasKts = speedMs * KTS_PER_MS;
    player.iasKts = speedMs * KTS_PER_MS * Math.sqrt(atm.densityRatio);
    player.mach = speedMs / atm.speedOfSoundMs;
    player.dynamicPressureKpa = (0.5 * atm.densityKgM3 * speedMs * speedMs) / 1000;
    player.altitudeM = Math.max(0, player.pos.y);
    player.aglM = Math.max(0, player.pos.y - terrainY);
    player.vsiMs = player.vel.y;
    player.headingDeg = headingDegFromForward(_fwd.x, _fwd.z);
    player.thrustKn = (45 + player.engineSpool * 205) * Math.max(0.35, atm.densityRatio);

    if (speedMs > 4) {
      _velDir.set(player.vel.x / speedMs, player.vel.y / speedMs, player.vel.z / speedMs);
      const rawAoa = (Math.atan2(-_velDir.dot(_up), _velDir.dot(_fwd)) * 180) / Math.PI;
      const rawBeta = (Math.atan2(_velDir.dot(_right), Math.max(0.05, Math.abs(_velDir.dot(_fwd)))) * 180) / Math.PI;
      player.aoaDeg += (clamp(rawAoa, -175, 175) - player.aoaDeg) * (1 - Math.exp(-16 * dt));
      player.sideslipDeg += (clamp(rawBeta, -90, 90) - player.sideslipDeg) * (1 - Math.exp(-14 * dt));
    }
    this.cobraPeakDeg = Math.max(this.cobraPeakDeg, Math.abs(player.aoaDeg));

    // Control surfaces & twin TVC nozzle animation!
    const surfBlend = 1 - Math.exp(-12 * dt);
    player.surfaces.elevator += (pitchStick - player.surfaces.elevator) * surfBlend;
    player.surfaces.aileron += (-rollStick - player.surfaces.aileron) * surfBlend;
    player.surfaces.rudder += (-yawStick - player.surfaces.rudder) * surfBlend;
    player.surfaces.canard += (pitchStick * 0.95 - player.surfaces.canard) * surfBlend;
    player.tvcPitch += (clamp(pitchStick * 1.15, -1, 1) - player.tvcPitch) * surfBlend;
    player.tvcYaw += (clamp(-yawStick - rollStick * highAoaFactor * 0.7, -1, 1) - player.tvcYaw) * surfBlend;
    player.surfaces.tvcPitch = player.tvcPitch;
    player.surfaces.tvcYaw = player.tvcYaw;
    player.airbrakeOn = input.airbrake;
    player.airbrakeDeploy += ((input.airbrake ? 1 : 0) - player.airbrakeDeploy) * surfBlend;
    player.surfaces.airbrake = player.airbrakeDeploy;

    player.pitchRate = this.wx;
    player.yawRate = this.wy;
    player.rollRate = this.wz;

    // Realistic G-load & subtle cockpit buffet during high-AoA Cobra
    const targetG = clamp(1.0 + Math.abs(this.wx) * (speedMs / 75) + highAoaFactor * 2.2, -3.0, 9.5);
    player.gLoad += (targetG - player.gLoad) * (1 - Math.exp(-8 * dt));
    player.stalling = Math.abs(player.aoaDeg) > 28;
    if (Math.abs(player.aoaDeg) > 42) {
      player.shakeTrauma = Math.max(player.shakeTrauma, clamp((Math.abs(player.aoaDeg) - 40) / 140, 0.12, 0.36));
    }

    this.syncEulerBack(player);

    // Check smooth auto-exit back to normal 240 Hz BET physics once PSM is toggled off
    // AND attitude is upright with low AoA
    let exited = false;
    if (!psmEnabled) {
      const upright = _up.y > 0.45 && Math.abs(_fwd.y) < 0.75;
      if (upright && Math.abs(player.aoaDeg) < 20) {
        this.settleTimer += dt;
        if (this.settleTimer > 0.25) {
          this.disengageToPlayer(player);
          exited = true;
        }
      } else {
        this.settleTimer = 0;
      }
    }

    let sonicBoomNow = false;
    if (prevMach < 1.0 && player.mach >= 1.0 && !player.sonicBoomTriggered) {
      sonicBoomNow = true;
      player.sonicBoomTriggered = true;
    } else if (player.mach < 0.94) {
      player.sonicBoomTriggered = false;
    }

    return { exited, sonicBoomNow };
  }
}
