import * as THREE from 'three';
import { computeIsaAtmosphere } from './aeroModel';
import { clamp, KTS_PER_MS, normalizeAngle } from './flightPhysics';
import { getTheaterTerrainHeight, headingDegFromForward } from './terrainMath';
import type {
  ActiveManeuverHud,
  AerobaticManeuverId,
  MapTheater,
  PlayerFlightState,
} from './types';

export interface AerobaticManeuverMeta {
  id: AerobaticManeuverId;
  name: string;
  shortLabel: string;
  keyHint: string;
  tagline: string;
}

export const AEROBATIC_MANEUVERS: readonly AerobaticManeuverMeta[] = [
  {
    id: 'cobra',
    name: "PUGACHEV'S COBRA",
    shortLabel: 'COBRA',
    keyHint: '4',
    tagline: '108° post-stall TVC pitch brake & burner snap',
  },
  {
    id: 'ground_skim',
    name: 'DECK BUZZ · GROUND SKIM',
    shortLabel: 'DECK SKIM',
    keyHint: '5',
    tagline: 'Steep dive to 18 m AGL & 10G last-second pull-up',
  },
  {
    id: 'kulbit',
    name: 'KULBIT 360° BACKFLIP',
    shortLabel: 'KULBIT',
    keyHint: '6',
    tagline: 'Tight thrust-vectored 360° vertical somersault',
  },
  {
    id: 'barrel_roll',
    name: 'DOUBLE SNAP BARREL ROLL',
    shortLabel: 'BARREL x2',
    keyHint: '7',
    tagline: '720° high-speed corkscrew combat roll',
  },
  {
    id: 'immelmann',
    name: 'IMMELMANN 180° CLIMB',
    shortLabel: 'IMMELMANN',
    keyHint: '8',
    tagline: 'Half-loop vertical climb + inverted snap roll-out',
  },
  {
    id: 'split_s',
    name: 'SPLIT-S DIVE REVERSAL',
    shortLabel: 'SPLIT-S',
    keyHint: '9',
    tagline: 'Roll inverted & pull hard into high-speed reversal',
  },
  {
    id: 'tailslide',
    name: 'KOLOKOL TAILSLIDE BELL',
    shortLabel: 'TAILSLIDE',
    keyHint: '0',
    tagline: 'Zero-airspeed vertical stall slide & TVC whip-out',
  },
  {
    id: 'j_turn',
    name: 'HERBST TVC J-TURN',
    shortLabel: 'J-TURN',
    keyHint: '-',
    tagline: 'Post-stall 180° flat yaw-whip & burner burst',
  },
];

export interface AerobaticStepOutput {
  active: boolean;
  finished: boolean;
  sonicBoomNow: boolean;
  groundSkimWash: boolean;
  pullUpAlert: boolean;
  notice: string | null;
}

export interface AerobaticCameraBias {
  sideOffset: number;
  distAdd: number;
  elevAdd: number;
}

// Pre-allocated scratch objects — zero GC in render/physics loop
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);
const _qStep = new THREE.Quaternion();
const _qTarget = new THREE.Quaternion();
const _eScratch = new THREE.Euler(0, 0, 0, 'YXZ');
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _velDir = new THREE.Vector3();
const _horizFwd = new THREE.Vector3();

function sampleForwardTerrainMax(
  x: number,
  z: number,
  hx: number,
  hz: number,
  theater: MapTheater,
): number {
  let maxH = getTheaterTerrainHeight(x, z, theater);
  const probes = [60, 140, 260, 420, 640];
  for (let i = 0; i < probes.length; i++) {
    const d = probes[i];
    const h = getTheaterTerrainHeight(x + hx * d, z + hz * d, theater);
    if (h > maxH) maxH = h;
  }
  return maxH;
}

function getManeuverMeta(id: AerobaticManeuverId): AerobaticManeuverMeta {
  return AEROBATIC_MANEUVERS.find((m) => m.id === id) ?? AEROBATIC_MANEUVERS[0];
}

/**
 * 6-DOF Thrust-Vectoring Aerobatics & Airshow Flight Director for the Su-30MKI.
 * Uses pure world-space quaternion attitude integration so over-the-top vertical
 * maneuvers (108° Cobra, 360° Kulbit, Immelmann, Split-S, Tailslide) execute
 * with zero Euler gimbal-lock snaps, then seamlessly hand back exact YXZ state
 * to the 240 Hz RK4 Blade Element flight dynamics engine.
 */
export class AerobaticDirector {
  private activeId: AerobaticManeuverId | null = null;
  private phase = 0;
  private elapsed = 0;
  private phaseElapsed = 0;
  private phaseLabel = '';
  private progress = 0;
  private peakAoaDeg = 0;
  private minAglM = 9999;

  private readonly attitude = new THREE.Quaternion();
  private entryYaw = 0;
  private entrySpeed = 240;
  private entryAlt = 800;
  private accumPitchRad = 0;
  private accumRollRad = 0;
  private accumYawRad = 0;
  private cobraAngleRad = 0;
  private diveTargetPitchRad = -0.78;
  private pullUpAlertSent = false;
  private skimFloorAlt = 20;

  private readonly camBias: AerobaticCameraBias = {
    sideOffset: 0,
    distAdd: 0,
    elevAdd: 0,
  };

  public isActive(): boolean {
    return this.activeId !== null;
  }

  public getActiveId(): AerobaticManeuverId | null {
    return this.activeId;
  }

  public getAttitudeQuaternion(): THREE.Quaternion | null {
    return this.activeId ? this.attitude : null;
  }

  public getCameraBias(): AerobaticCameraBias {
    return this.camBias;
  }

  public getHudState(): ActiveManeuverHud | null {
    if (!this.activeId) return null;
    const meta = getManeuverMeta(this.activeId);
    return {
      id: this.activeId,
      name: meta.name,
      phaseLabel: this.phaseLabel,
      progress: clamp(this.progress, 0, 1),
      peakAoaDeg: Math.round(this.peakAoaDeg),
      minAglM: Math.round(this.minAglM),
    };
  }

  public reset(): void {
    this.activeId = null;
    this.phase = 0;
    this.elapsed = 0;
    this.phaseElapsed = 0;
    this.progress = 0;
    this.phaseLabel = '';
    this.camBias.sideOffset = 0;
    this.camBias.distAdd = 0;
    this.camBias.elevAdd = 0;
  }

  public start(
    id: AerobaticManeuverId,
    player: PlayerFlightState,
    theater: MapTheater,
  ): { ok: boolean; notice: string } {
    if (player.onGround) {
      return {
        ok: false,
        notice: 'TAKE OFF FIRST · AIRBORNE REQUIRED FOR TRICKS',
      };
    }

    // Re-clicking active maneuver cancels cleanly
    if (this.activeId === id) {
      this.cancel(player);
      return { ok: true, notice: 'MANUAL FLIGHT CONTROL RESTORED' };
    }

    const meta = getManeuverMeta(id);
    this.activeId = id;
    this.phase = 0;
    this.elapsed = 0;
    this.phaseElapsed = 0;
    this.progress = 0;
    this.peakAoaDeg = Math.abs(player.aoaDeg);
    this.minAglM = Math.max(1, player.aglM);
    this.accumPitchRad = 0;
    this.accumRollRad = 0;
    this.accumYawRad = 0;
    this.cobraAngleRad = 0;
    this.pullUpAlertSent = false;

    _eScratch.set(player.pitch, player.yaw, player.roll, 'YXZ');
    this.attitude.setFromEuler(_eScratch);

    // Derive clean horizontal entry heading
    _fwd.set(0, 0, -1).applyQuaternion(this.attitude);
    this.entryYaw = Math.atan2(-_fwd.x, -_fwd.z);
    this.entrySpeed = clamp(player.speedMs, 155, 420);
    this.entryAlt = player.pos.y;

    // Retract landing gear & airbrake cleanly on stunt entry
    player.gearDown = false;
    player.altHoldEnabled = false;

    const terrainY = getTheaterTerrainHeight(player.pos.x, player.pos.z, theater);
    const agl = Math.max(5, player.pos.y - terrainY);

    if (id === 'ground_skim') {
      // Dynamic dive angle: steeper when high so we reach the deck swiftly & dramatically!
      this.diveTargetPitchRad = agl > 850 ? -0.92 : agl > 350 ? -0.74 : -0.56;
      this.phaseLabel = agl < 190 ? 'POP-UP ENTRY' : 'COMMITTING DIVE';
      this.phase = agl < 190 ? 0 : 1;
      this.skimFloorAlt = terrainY + 18;
    } else if (id === 'cobra') {
      this.phaseLabel = 'STABILIZING ENTRY';
    } else if (id === 'kulbit') {
      this.phaseLabel = 'TVC LOOP ENTRY';
    } else if (id === 'barrel_roll') {
      this.phaseLabel = '720° CORKSCREW';
    } else if (id === 'immelmann') {
      this.phaseLabel = 'VERTICAL HALF-LOOP';
    } else if (id === 'split_s') {
      this.phaseLabel = agl < 420 ? 'ALTITUDE GAIN' : 'ROLLING INVERTED';
      this.phase = agl < 420 ? 0 : 1;
    } else if (id === 'tailslide') {
      this.phaseLabel = 'VERTICAL ZOOM';
    } else if (id === 'j_turn') {
      this.phaseLabel = 'HIGH-AOA BRAKE';
    }

    return {
      ok: true,
      notice: `${meta.name} · ENGAGED`,
    };
  }

  public cancel(player: PlayerFlightState): void {
    if (!this.activeId) return;
    this.syncEulerBackToPlayer(player);
    player.airbrakeOn = false;
    player.tvcPitch = 0;
    player.tvcYaw = 0;
    player.pitchRate = 0;
    player.yawRate = 0;
    player.rollRate = 0;
    this.reset();
  }

  private syncEulerBackToPlayer(player: PlayerFlightState): void {
    _eScratch.setFromQuaternion(this.attitude, 'YXZ');
    player.pitch = clamp(_eScratch.x, -1.44, 1.44);
    player.yaw = normalizeAngle(_eScratch.y);
    player.roll = normalizeAngle(_eScratch.z);
    player.aimYaw = player.yaw;
    player.aimPitch = player.pitch;
  }

  public step(
    player: PlayerFlightState,
    rawDt: number,
    theater: MapTheater,
  ): AerobaticStepOutput {
    if (!this.activeId) {
      return {
        active: false,
        finished: false,
        sonicBoomNow: false,
        groundSkimWash: false,
        pullUpAlert: false,
        notice: null,
      };
    }

    const dt = Math.min(Math.max(rawDt, 0.0005), 0.05);
    this.elapsed += dt;
    this.phaseElapsed += dt;

    const prevMach = player.mach;
    let finished = false;
    let groundSkimWash = false;
    let pullUpAlert = false;
    let finishNotice: string | null = null;

    // Extract current orthonormal basis from quaternion
    _fwd.set(0, 0, -1).applyQuaternion(this.attitude).normalize();
    _up.set(0, 1, 0).applyQuaternion(this.attitude).normalize();
    _right.set(1, 0, 0).applyQuaternion(this.attitude).normalize();

    const horizLen = Math.hypot(_fwd.x, _fwd.z);
    const hx = horizLen > 0.05 ? _fwd.x / horizLen : -Math.sin(this.entryYaw);
    const hz = horizLen > 0.05 ? _fwd.z / horizLen : -Math.cos(this.entryYaw);
    _horizFwd.set(hx, 0, hz).normalize();

    const terrainUnder = getTheaterTerrainHeight(player.pos.x, player.pos.z, theater);
    const maxTerrainAhead = sampleForwardTerrainMax(player.pos.x, player.pos.z, hx, hz, theater);
    const curAgl = Math.max(0, player.pos.y - terrainUnder);
    this.minAglM = Math.min(this.minAglM, curAgl);

    // Defaults for control surfaces & camera bias
    let elevCmd = 0;
    let ailCmd = 0;
    let rudCmd = 0;
    let tvcPitchCmd = 0;
    let tvcYawCmd = 0;
    let targetThrottle = 1.0;
    let airbrake = false;
    let targetG = 1.0;
    let targetSideOffset = 0;
    let targetDistAdd = 2.0;
    let targetElevAdd = 0.5;
    let simPitchRate = 0;
    let simYawRate = 0;
    let simRollRate = 0;

    // =========================================================================
    // MANEUVER 1: PUGACHEV'S COBRA (108° Post-Stall TVC Airbrake & Snap Exit)
    // =========================================================================
    if (this.activeId === 'cobra') {
      targetSideOffset = 10.5;
      targetDistAdd = 5.5;
      targetElevAdd = 1.4;
      const trackFwdX = -Math.sin(this.entryYaw);
      const trackFwdZ = -Math.cos(this.entryYaw);

      if (this.phase === 0) {
        // Level wings & set crisp entry (~0.35s)
        this.phaseLabel = 'COBRA ENTRY · LEVEL';
        _eScratch.set(0.05, this.entryYaw, 0, 'YXZ');
        _qTarget.setFromEuler(_eScratch);
        this.attitude.slerp(_qTarget, 1 - Math.exp(-10 * dt));
        const spd = clamp(player.speedMs, 175, 255);
        player.vel.x += (trackFwdX * spd - player.vel.x) * (1 - Math.exp(-6 * dt));
        player.vel.y += (4 - player.vel.y) * (1 - Math.exp(-6 * dt));
        player.vel.z += (trackFwdZ * spd - player.vel.z) * (1 - Math.exp(-6 * dt));
        targetThrottle = 0.38;
        airbrake = true;
        this.progress = clamp(this.phaseElapsed / 0.35, 0, 1) * 0.14;
        if (this.phaseElapsed >= 0.35) {
          this.phase = 1;
          this.phaseElapsed = 0;
          this.cobraAngleRad = 0.05;
        }
      } else if (this.phase === 1) {
        // Violent TVC Pitch-Up to 108° AoA while flying horizontally along track!
        this.phaseLabel = 'HIGH-AOA BRAKE · 108°';
        const targetRad = (108 * Math.PI) / 180;
        const rate = 2.55; // ~146 deg/s AL-31FP TVC pitch whip
        this.cobraAngleRad = Math.min(targetRad, this.cobraAngleRad + rate * dt);
        simPitchRate = rate;
        _eScratch.set(0, this.entryYaw, 0, 'YXZ');
        this.attitude.setFromEuler(_eScratch);
        this.attitude.multiply(_qStep.setFromAxisAngle(_axisX, this.cobraAngleRad));

        // Massive flat-plate aerodynamic braking along horizontal flight path + subtle altitude balloon
        const curSpd = Math.hypot(player.vel.x, player.vel.z);
        const brakedSpd = Math.max(82, curSpd - (95 + Math.sin(this.cobraAngleRad) * 65) * dt);
        const climbV = Math.sin(clamp(this.phaseElapsed / 0.8, 0, 1) * Math.PI) * 18;
        player.vel.x = trackFwdX * brakedSpd;
        player.vel.y = climbV;
        player.vel.z = trackFwdZ * brakedSpd;

        elevCmd = 1.0;
        tvcPitchCmd = 1.0;
        targetThrottle = 0.25;
        airbrake = true;
        targetG = 5.4;
        player.shakeTrauma = Math.max(player.shakeTrauma, 0.34);
        this.progress = 0.14 + (this.cobraAngleRad / targetRad) * 0.38;

        if (this.cobraAngleRad >= targetRad - 0.01) {
          this.phase = 2;
          this.phaseElapsed = 0;
        }
      } else if (this.phase === 2) {
        // Dramatic vertical cobra hang (~0.48s) — nose past 105°!
        this.phaseLabel = 'POST-STALL HANG';
        const wobble = Math.sin(this.phaseElapsed * 14) * 0.025;
        _eScratch.set(0, this.entryYaw, 0, 'YXZ');
        this.attitude.setFromEuler(_eScratch);
        this.attitude.multiply(_qStep.setFromAxisAngle(_axisX, this.cobraAngleRad + wobble));

        const curSpd = Math.hypot(player.vel.x, player.vel.z);
        const brakedSpd = Math.max(76, curSpd - 52 * dt);
        player.vel.x = trackFwdX * brakedSpd;
        player.vel.y = -4.5 * this.phaseElapsed;
        player.vel.z = trackFwdZ * brakedSpd;

        elevCmd = 0.65;
        tvcPitchCmd = 0.35;
        targetThrottle = 0.85;
        airbrake = false;
        targetG = 2.1;
        player.shakeTrauma = Math.max(player.shakeTrauma, 0.42);
        this.progress = 0.52 + clamp(this.phaseElapsed / 0.48, 0, 1) * 0.16;

        if (this.phaseElapsed >= 0.48) {
          this.phase = 3;
          this.phaseElapsed = 0;
        }
      } else {
        // Full 115% WEP Afterburner & TVC Nose-Down Snap Recovery!
        this.phaseLabel = 'WEP BURNER SNAP RECOVERY';
        const rate = 2.45;
        this.cobraAngleRad = Math.max(0.03, this.cobraAngleRad - rate * dt);
        simPitchRate = -rate;
        _eScratch.set(0, this.entryYaw, 0, 'YXZ');
        this.attitude.setFromEuler(_eScratch);
        this.attitude.multiply(_qStep.setFromAxisAngle(_axisX, this.cobraAngleRad));

        const curSpd = Math.hypot(player.vel.x, player.vel.z);
        const accelSpd = Math.min(265, curSpd + 118 * dt);
        player.vel.x = trackFwdX * accelSpd;
        player.vel.y += (6 - player.vel.y) * (1 - Math.exp(-5 * dt));
        player.vel.z = trackFwdZ * accelSpd;

        elevCmd = -0.95;
        tvcPitchCmd = -1.0;
        targetThrottle = 1.15;
        airbrake = false;
        targetG = 3.2;
        this.progress = 0.68 + clamp(1 - this.cobraAngleRad / ((108 * Math.PI) / 180), 0, 1) * 0.32;

        if (this.cobraAngleRad <= 0.04 && this.phaseElapsed > 0.72) {
          finished = true;
          finishNotice = `COBRA COMPLETE · PEAK α ${Math.round(this.peakAoaDeg)}°`;
        }
      }
    }

    // =========================================================================
    // MANEUVER 2: GROUND SKIM / DECK BUZZ (Steep Dive -> 18m AGL 10G Pull-Up!)
    // =========================================================================
    else if (this.activeId === 'ground_skim') {
      targetSideOffset = this.phase === 2 ? 9.5 : 5.5;
      targetDistAdd = this.phase === 2 ? 5.2 : 2.5;
      targetElevAdd = this.phase === 2 ? -0.4 : 1.0;
      const trackFwdX = -Math.sin(this.entryYaw);
      const trackFwdZ = -Math.cos(this.entryYaw);

      // Slope-compensated terrain envelope: hugs 18m AGL over flats & gentle slopes while flaring early for steep walls!
      let skimTargetY = terrainUnder + 17.5;
      let hardFloorY = terrainUnder + 14.8;
      const skimProbes: readonly [number, number][] = [
        [25, 0.25],
        [65, 0.28],
        [130, 0.30],
        [220, 0.32],
      ];
      for (let i = 0; i < skimProbes.length; i++) {
        const [d, climbSlope] = skimProbes[i];
        const h = getTheaterTerrainHeight(
          player.pos.x + trackFwdX * d,
          player.pos.z + trackFwdZ * d,
          theater,
        );
        const reqY = h + 17.5 - d * climbSlope;
        if (reqY > skimTargetY) skimTargetY = reqY;
        const reqFloor = h + 14.5 - d * (climbSlope + 0.05);
        if (reqFloor > hardFloorY) hardFloorY = reqFloor;
      }
      const localClearance = Math.max(0, player.pos.y - (skimTargetY - 17.5));

      if (this.phase === 0) {
        // Starting very low (< 190m AGL): brisk pop-up climb to 260m AGL first so the dive feels huge!
        this.phaseLabel = 'POP-UP FOR DIVE';
        _eScratch.set(0.46, this.entryYaw, 0, 'YXZ');
        _qTarget.setFromEuler(_eScratch);
        this.attitude.slerp(_qTarget, 1 - Math.exp(-6.5 * dt));
        const spd = clamp(player.speedMs + 45 * dt, 220, 310);
        _fwd.set(0, 0, -1).applyQuaternion(this.attitude);
        player.vel.x = _fwd.x * spd;
        player.vel.y = _fwd.y * spd;
        player.vel.z = _fwd.z * spd;
        targetThrottle = 1.15;
        elevCmd = 0.55;
        targetG = 3.5;
        this.progress = clamp((curAgl / 260) * 0.16, 0, 0.16);
        if (curAgl >= 255 || this.phaseElapsed > 2.2) {
          this.phase = 1;
          this.phaseElapsed = 0;
          this.diveTargetPitchRad = -0.68;
        }
      } else if (this.phase === 1) {
        // Steep heart-stopping dive straight toward the deck!
        this.phaseLabel = `TERMINAL DIVE · ${Math.round(curAgl)}m AGL`;
        _eScratch.set(this.diveTargetPitchRad, this.entryYaw, 0, 'YXZ');
        _qTarget.setFromEuler(_eScratch);
        this.attitude.slerp(_qTarget, 1 - Math.exp(-5.6 * dt));
        _fwd.set(0, 0, -1).applyQuaternion(this.attitude);

        // Accelerate in dive up to ~Mach 0.96 for blistering ground-rush speed
        const curSpd = Math.hypot(player.vel.x, player.vel.y, player.vel.z);
        const spd = clamp(curSpd + 46 * dt, 240, 335);
        player.vel.x = _fwd.x * spd;
        player.vel.y = _fwd.y * spd;
        player.vel.z = _fwd.z * spd;

        targetThrottle = 0.92;
        elevCmd = -0.65;
        tvcPitchCmd = -0.45;
        targetG = 0.2;

        // Wait until the last thrilling ~105m AGL before initiating the 10G flare arc!
        const flareStartClearance = 105;
        this.skimFloorAlt = skimTargetY;

        const distFrac = clamp(
          1 - (localClearance - flareStartClearance) / Math.max(140, this.entryAlt - this.skimFloorAlt),
          0,
          1,
        );
        this.progress = 0.16 + distFrac * 0.36;

        if (localClearance <= flareStartClearance + 65 && !this.pullUpAlertSent) {
          this.pullUpAlertSent = true;
          pullUpAlert = true;
        }

        if (localClearance <= flareStartClearance || curAgl <= 96 || this.phaseElapsed > 6.5) {
          this.phase = 2;
          this.phaseElapsed = 0;
        }
      } else if (this.phase === 2) {
        // RAZOR-EDGE 10G FLARE DOWN TO 18m AGL -> BRIEF DECK SKIM -> SKYWARD BLAST!
        const spd = clamp(Math.hypot(player.vel.x, player.vel.y, player.vel.z) + 34 * dt, 265, 365);

        const isFlaringAndSkimming = this.phaseElapsed < 0.95;
        if (isFlaringAndSkimming) {
          this.phaseLabel = `DECK SKIM FLARE · ${Math.round(curAgl)}m AGL`;
          // Critically-damped downward flare that kisses ~18m AGL smoothly and skims right above the ground!
          const errY = skimTargetY - player.pos.y;
          const desiredVy = clamp(errY * 3.8, -160, 62);
          player.vel.y += (desiredVy - player.vel.y) * (1 - Math.exp(-9.5 * dt));
          const horizSpd = Math.sqrt(Math.max(1600, spd * spd - player.vel.y * player.vel.y));
          player.vel.x = trackFwdX * horizSpd;
          player.vel.z = trackFwdZ * horizSpd;

          // Nose tracks flight path + slight flare AoA so pilot sees the dramatic pull-up right above the deck!
          const pathPitch = Math.atan2(player.vel.y, horizSpd);
          const nosePitch = clamp(pathPitch + 0.11, -0.65, 0.32);
          _eScratch.set(nosePitch, this.entryYaw, 0, 'YXZ');
          _qTarget.setFromEuler(_eScratch);
          this.attitude.slerp(_qTarget, 1 - Math.exp(-10.5 * dt));
          targetG = 9.8;
          simPitchRate = 2.1;
        } else {
          // 10G full-WEP skyward pull-up away from the deck!
          this.phaseLabel = `10G AFTERBURNER PULL-UP · ${Math.round(curAgl)}m`;
          _eScratch.set(0.64, this.entryYaw, 0, 'YXZ');
          _qTarget.setFromEuler(_eScratch);
          this.attitude.slerp(_qTarget, 1 - Math.exp(-6.8 * dt));
          _fwd.set(0, 0, -1).applyQuaternion(this.attitude).normalize();
          const climbVy = Math.max(85, _fwd.y * spd);
          const horizSpd = Math.sqrt(Math.max(1600, spd * spd - climbVy * climbVy));
          player.vel.x = trackFwdX * horizSpd;
          player.vel.y += (climbVy - player.vel.y) * (1 - Math.exp(-7.5 * dt));
          player.vel.z = trackFwdZ * horizSpd;
          targetG = 8.6;
          simPitchRate = 1.6;
        }

        if (player.pos.y < hardFloorY) {
          player.pos.y = hardFloorY;
          player.vel.y = Math.max(10, player.vel.y);
        }

        targetThrottle = 1.15;
        elevCmd = 1.0;
        tvcPitchCmd = 1.0;
        player.shakeTrauma = Math.max(player.shakeTrauma, curAgl < 45 ? 0.42 : 0.28);
        if (curAgl < 44) groundSkimWash = true;
        this.progress = 0.52 + clamp(this.phaseElapsed / 1.75, 0, 1) * 0.32;

        if (this.phaseElapsed >= 1.55 && curAgl > 110) {
          this.phase = 3;
          this.phaseElapsed = 0;
        }
      } else {
        // Victorious skyward climb & smooth level-out
        this.phaseLabel = 'ZOOM CLIMB RECOVERY';
        _eScratch.set(0.14, this.entryYaw, 0, 'YXZ');
        _qTarget.setFromEuler(_eScratch);
        this.attitude.slerp(_qTarget, 1 - Math.exp(-4.8 * dt));
        _fwd.set(0, 0, -1).applyQuaternion(this.attitude);
        const spd = clamp(Math.hypot(player.vel.x, player.vel.y, player.vel.z), 255, 340);
        player.vel.x = _fwd.x * spd;
        player.vel.y = _fwd.y * spd;
        player.vel.z = _fwd.z * spd;
        targetThrottle = 1.05;
        elevCmd = -0.2;
        targetG = 1.8;
        this.progress = 0.84 + clamp(this.phaseElapsed / 0.8, 0, 1) * 0.16;
        if (this.phaseElapsed >= 0.8) {
          finished = true;
          finishNotice = `DECK SKIM COMPLETE · LOWEST ${Math.max(14, Math.round(this.minAglM))}m AGL`;
        }
      }
    }

    // =========================================================================
    // MANEUVER 3: KULBIT 360° SOMERSAULT (Tight TVC Vertical Backflip!)
    // =========================================================================
    else if (this.activeId === 'kulbit') {
      targetSideOffset = 11.5;
      targetDistAdd = 6.5;
      targetElevAdd = 1.2;

      if (this.phase === 0) {
        this.phaseLabel = 'KULBIT · LEVEL ENTRY';
        _eScratch.set(0.06, this.entryYaw, 0, 'YXZ');
        _qTarget.setFromEuler(_eScratch);
        this.attitude.slerp(_qTarget, 1 - Math.exp(-10 * dt));
        const spd = clamp(player.speedMs, 170, 235);
        _fwd.set(0, 0, -1).applyQuaternion(this.attitude);
        player.vel.x = _fwd.x * spd;
        player.vel.y = _fwd.y * spd;
        player.vel.z = _fwd.z * spd;
        targetThrottle = 0.95;
        this.progress = clamp(this.phaseElapsed / 0.3, 0, 1) * 0.1;
        if (this.phaseElapsed >= 0.3) {
          this.phase = 1;
          this.phaseElapsed = 0;
          this.accumPitchRad = 0;
        }
      } else {
        // Pure quaternion 360° pitch-up flip — ZERO gimbal lock!
        const deg = Math.round((this.accumPitchRad * 180) / Math.PI);
        this.phaseLabel = deg < 180 ? `TVC BACKFLIP · ${deg}°` : `INVERTED PULL-THROUGH · ${deg}°`;
        const rate = 2.15; // Full 360° in ~2.92 seconds!
        const stepRad = Math.min(Math.PI * 2 - this.accumPitchRad, rate * dt);
        this.accumPitchRad += stepRad;
        this.attitude.multiply(_qStep.setFromAxisAngle(_axisX, stepRad));
        simPitchRate = rate;

        _fwd.set(0, 0, -1).applyQuaternion(this.attitude).normalize();
        // Tight loop velocity trails slightly behind nose (~26° post-stall AoA) so the Kulbit looks authentically Sukhoi!
        const loopSpd = 128 + Math.cos(this.accumPitchRad) * 42;
        const desiredVx = _fwd.x * loopSpd;
        const desiredVy = _fwd.y * loopSpd + 14; // slight upward bias prevents ground drop
        const desiredVz = _fwd.z * loopSpd;
        const lagBlend = 1 - Math.exp(-3.4 * dt);
        player.vel.x += (desiredVx - player.vel.x) * lagBlend;
        player.vel.y += (desiredVy - player.vel.y) * lagBlend;
        player.vel.z += (desiredVz - player.vel.z) * lagBlend;

        // Ground clearance guard
        if (player.pos.y < maxTerrainAhead + 65 && player.vel.y < 10) {
          player.vel.y = 24;
        }

        elevCmd = 1.0;
        tvcPitchCmd = 1.0;
        targetThrottle = 1.15;
        targetG = 7.4;
        player.shakeTrauma = Math.max(player.shakeTrauma, 0.28);
        this.progress = 0.1 + (this.accumPitchRad / (Math.PI * 2)) * 0.9;

        if (this.accumPitchRad >= Math.PI * 2 - 0.01) {
          _eScratch.set(0.06, this.entryYaw, 0, 'YXZ');
          this.attitude.setFromEuler(_eScratch);
          finished = true;
          finishNotice = 'KULBIT 360° SOMERSAULT COMPLETE';
        }
      }
    }

    // =========================================================================
    // MANEUVER 4: DOUBLE SNAP BARREL ROLL (720° Helical Corkscrew!)
    // =========================================================================
    else if (this.activeId === 'barrel_roll') {
      targetSideOffset = 2.5;
      targetDistAdd = 3.8;
      targetElevAdd = 1.0;

      const totalRoll = Math.PI * 4; // 720° double roll
      const rollRate = 5.4; // crisp fighter snap roll (~310°/s)
      const stepRoll = Math.min(totalRoll - this.accumRollRad, rollRate * dt);
      this.accumRollRad += stepRoll;
      this.attitude.multiply(_qStep.setFromAxisAngle(_axisZ, stepRoll));
      // Slight subtle nose-up pitch during corkscrew so the jet carves a visible barrel helix
      const helixPhase = this.accumRollRad;
      this.attitude.multiply(_qStep.setFromAxisAngle(_axisX, 0.18 * dt));
      simRollRate = rollRate;

      _fwd.set(0, 0, -1).applyQuaternion(this.attitude).normalize();
      _up.set(0, 1, 0).applyQuaternion(this.attitude).normalize();
      const spd = clamp(player.speedMs + 22 * dt, 240, 360);
      player.vel.x = _fwd.x * spd + _up.x * 26;
      player.vel.y = Math.max(player.pos.y < maxTerrainAhead + 70 ? 25 : -40, _fwd.y * spd + _up.y * 26);
      player.vel.z = _fwd.z * spd + _up.z * 26;

      ailCmd = 1.0;
      elevCmd = 0.25;
      targetThrottle = 1.15;
      targetG = 2.8 + Math.sin(helixPhase) * 1.1;
      this.phaseLabel = `720° CORKSCREW · ${Math.round((this.accumRollRad * 180) / Math.PI)}°`;
      this.progress = this.accumRollRad / totalRoll;

      if (this.accumRollRad >= totalRoll - 0.01) {
        _eScratch.set(0.05, this.entryYaw, 0, 'YXZ');
        this.attitude.setFromEuler(_eScratch);
        finished = true;
        finishNotice = 'DOUBLE SNAP BARREL ROLL COMPLETE';
      }
    }

    // =========================================================================
    // MANEUVER 5: IMMELMANN 180° REVERSAL (Half-Loop Up + Crisp Roll Upright)
    // =========================================================================
    else if (this.activeId === 'immelmann') {
      targetSideOffset = 8.0;
      targetDistAdd = 4.5;
      targetElevAdd = 0.8;

      if (this.phase === 0) {
        // Smooth 180° vertical half-loop climbing straight over the top!
        const deg = Math.round((this.accumPitchRad * 180) / Math.PI);
        this.phaseLabel = `HALF-LOOP CLIMB · ${deg}°`;
        const rate = 1.48;
        const stepP = Math.min(Math.PI - this.accumPitchRad, rate * dt);
        this.accumPitchRad += stepP;
        this.attitude.multiply(_qStep.setFromAxisAngle(_axisX, stepP));
        simPitchRate = rate;

        _fwd.set(0, 0, -1).applyQuaternion(this.attitude).normalize();
        const spd = clamp(this.entrySpeed - Math.sin(this.accumPitchRad * 0.5) * 45 + 35, 195, 340);
        player.vel.x = _fwd.x * spd;
        player.vel.y = _fwd.y * spd;
        player.vel.z = _fwd.z * spd;

        elevCmd = 0.9;
        tvcPitchCmd = 0.75;
        targetThrottle = 1.15;
        targetG = 6.2;
        this.progress = (this.accumPitchRad / Math.PI) * 0.68;

        if (this.accumPitchRad >= Math.PI - 0.01) {
          this.phase = 1;
          this.phaseElapsed = 0;
          this.accumRollRad = 0;
        }
      } else {
        // Crisp 180° roll from inverted back to upright heading opposite direction!
        this.phaseLabel = 'INVERTED SNAP ROLL-OUT';
        const rollRate = 4.2;
        const stepR = Math.min(Math.PI - this.accumRollRad, rollRate * dt);
        this.accumRollRad += stepR;
        this.attitude.multiply(_qStep.setFromAxisAngle(_axisZ, stepR));
        simRollRate = rollRate;

        _fwd.set(0, 0, -1).applyQuaternion(this.attitude).normalize();
        const spd = clamp(player.speedMs + 38 * dt, 215, 330);
        player.vel.x = _fwd.x * spd;
        player.vel.y = _fwd.y * spd;
        player.vel.z = _fwd.z * spd;

        ailCmd = 1.0;
        targetThrottle = 1.15;
        targetG = 1.6;
        this.progress = 0.68 + (this.accumRollRad / Math.PI) * 0.32;

        if (this.accumRollRad >= Math.PI - 0.01) {
          _eScratch.set(0.04, normalizeAngle(this.entryYaw + Math.PI), 0, 'YXZ');
          this.attitude.setFromEuler(_eScratch);
          finished = true;
          finishNotice = 'IMMELMANN 180° REVERSAL COMPLETE';
        }
      }
    }

    // =========================================================================
    // MANEUVER 6: SPLIT-S DIVE REVERSAL (Roll Inverted -> High-G Dive Half-Loop)
    // =========================================================================
    else if (this.activeId === 'split_s') {
      targetSideOffset = 7.5;
      targetDistAdd = 4.5;
      targetElevAdd = 1.0;

      if (this.phase === 0) {
        // Safety pop-up if starting below 420 m AGL so Split-S never kisses terrain unintentionally
        this.phaseLabel = 'GAINING SPLIT-S ALTITUDE';
        _eScratch.set(0.55, this.entryYaw, 0, 'YXZ');
        _qTarget.setFromEuler(_eScratch);
        this.attitude.slerp(_qTarget, 1 - Math.exp(-6 * dt));
        _fwd.set(0, 0, -1).applyQuaternion(this.attitude);
        const spd = clamp(player.speedMs + 45 * dt, 240, 330);
        player.vel.x = _fwd.x * spd;
        player.vel.y = _fwd.y * spd;
        player.vel.z = _fwd.z * spd;
        targetThrottle = 1.15;
        elevCmd = 0.6;
        targetG = 4.0;
        this.progress = clamp(curAgl / 430, 0, 1) * 0.16;
        if (curAgl >= 425 || this.phaseElapsed > 2.2) {
          this.phase = 1;
          this.phaseElapsed = 0;
          this.accumRollRad = 0;
        }
      } else if (this.phase === 1) {
        // Snap 180° roll inverted!
        this.phaseLabel = 'SNAP ROLL INVERTED';
        const rollRate = 5.2;
        const stepR = Math.min(Math.PI - this.accumRollRad, rollRate * dt);
        this.accumRollRad += stepR;
        this.attitude.multiply(_qStep.setFromAxisAngle(_axisZ, stepR));
        simRollRate = rollRate;

        _fwd.set(0, 0, -1).applyQuaternion(this.attitude).normalize();
        const spd = clamp(player.speedMs, 210, 320);
        player.vel.x = _fwd.x * spd;
        player.vel.y = _fwd.y * spd;
        player.vel.z = _fwd.z * spd;
        ailCmd = 1.0;
        targetThrottle = 0.9;
        targetG = -0.4;
        this.progress = 0.16 + (this.accumRollRad / Math.PI) * 0.24;

        if (this.accumRollRad >= Math.PI - 0.01) {
          this.phase = 2;
          this.phaseElapsed = 0;
          this.accumPitchRad = 0;
        }
      } else {
        // Pull hard (+pitch in inverted frame = dives downward & reverses heading 180°!)
        const deg = Math.round((this.accumPitchRad * 180) / Math.PI);
        this.phaseLabel = `SPLIT-S DIVE PULL · ${deg}°`;
        const rate = 1.65;
        const stepP = Math.min(Math.PI - this.accumPitchRad, rate * dt);
        this.accumPitchRad += stepP;
        this.attitude.multiply(_qStep.setFromAxisAngle(_axisX, stepP));
        simPitchRate = rate;

        _fwd.set(0, 0, -1).applyQuaternion(this.attitude).normalize();
        const spd = clamp(player.speedMs + 58 * dt, 240, 395);
        player.vel.x = _fwd.x * spd;
        player.vel.y = _fwd.y * spd;
        player.vel.z = _fwd.z * spd;

        // Terrain safety floor during dive pull-out
        const floorY = maxTerrainAhead + 32;
        if (player.pos.y < floorY && player.vel.y < 0) {
          player.pos.y = floorY;
          player.vel.y = Math.max(12, player.vel.y);
          groundSkimWash = true;
        }

        elevCmd = 1.0;
        tvcPitchCmd = 0.85;
        targetThrottle = 1.15;
        targetG = 8.4;
        player.shakeTrauma = Math.max(player.shakeTrauma, 0.24);
        this.progress = 0.4 + (this.accumPitchRad / Math.PI) * 0.6;

        if (this.accumPitchRad >= Math.PI - 0.01) {
          _eScratch.set(0.05, normalizeAngle(this.entryYaw + Math.PI), 0, 'YXZ');
          this.attitude.setFromEuler(_eScratch);
          finished = true;
          finishNotice = 'SPLIT-S DIVE REVERSAL COMPLETE';
        }
      }
    }

    // =========================================================================
    // MANEUVER 7: KOLOKOL TAILSLIDE / BELL (Vertical Stall -> Slide Backward -> Whip!)
    // =========================================================================
    else if (this.activeId === 'tailslide') {
      targetSideOffset = 12.0;
      targetDistAdd = 7.0;
      targetElevAdd = 0.5;

      if (this.phase === 0) {
        // Pull straight vertical (+85° pitch) and bleed speed to zero!
        this.phaseLabel = 'VERTICAL ZOOM · BLEEDING SPEED';
        _eScratch.set(1.47, this.entryYaw, 0, 'YXZ');
        _qTarget.setFromEuler(_eScratch);
        this.attitude.slerp(_qTarget, 1 - Math.exp(-5.4 * dt));
        _fwd.set(0, 0, -1).applyQuaternion(this.attitude).normalize();

        const curSpd = Math.hypot(player.vel.x, player.vel.y, player.vel.z);
        const bleedSpd = Math.max(6, curSpd - 125 * dt);
        player.vel.x = _fwd.x * bleedSpd;
        player.vel.y = _fwd.y * bleedSpd;
        player.vel.z = _fwd.z * bleedSpd;

        elevCmd = 0.85;
        tvcPitchCmd = 0.8;
        targetThrottle = 0.12;
        airbrake = true;
        targetG = 3.2;
        this.progress = clamp(this.phaseElapsed / 1.5, 0, 1) * 0.34;

        if (bleedSpd <= 14 || this.phaseElapsed >= 1.55) {
          this.phase = 1;
          this.phaseElapsed = 0;
        }
      } else if (this.phase === 1) {
        // Zero-airspeed apex -> TAIL-FIRST BACKWARD SLIDE!
        this.phaseLabel = 'TAILSLIDE · SLIDING BACKWARD';
        const jitterRoll = Math.sin(this.phaseElapsed * 11) * 0.06;
        _eScratch.set(1.48, this.entryYaw, jitterRoll, 'YXZ');
        this.attitude.setFromEuler(_eScratch);

        player.vel.x *= 1 - Math.min(0.8, 3 * dt);
        player.vel.z *= 1 - Math.min(0.8, 3 * dt);
        player.vel.y = Math.max(-36, player.vel.y - 26 * dt);

        elevCmd = -0.35;
        tvcPitchCmd = -0.4;
        targetThrottle = 0.08;
        airbrake = false;
        targetG = -0.6;
        player.shakeTrauma = Math.max(player.shakeTrauma, 0.38);
        this.progress = 0.34 + clamp(this.phaseElapsed / 1.15, 0, 1) * 0.28;

        if (this.phaseElapsed >= 1.15 || player.pos.y < maxTerrainAhead + 180) {
          this.phase = 2;
          this.phaseElapsed = 0;
          this.accumPitchRad = 0;
        }
      } else {
        // TVC Whip Nose-Down into Diving Recovery -> Level Out on Full WEP!
        this.phaseLabel = 'TVC WHIP & BURNER RECOVERY';
        const targetPitch = this.phaseElapsed < 0.75 ? -0.45 : 0.08;
        _eScratch.set(targetPitch, this.entryYaw, 0, 'YXZ');
        _qTarget.setFromEuler(_eScratch);
        this.attitude.slerp(_qTarget, 1 - Math.exp(-4.6 * dt));
        _fwd.set(0, 0, -1).applyQuaternion(this.attitude).normalize();

        const spd = clamp(Math.hypot(player.vel.x, player.vel.y, player.vel.z) + 120 * dt, 55, 285);
        player.vel.x = _fwd.x * spd;
        player.vel.y = Math.max(player.pos.y < maxTerrainAhead + 75 ? 25 : -120, _fwd.y * spd);
        player.vel.z = _fwd.z * spd;

        elevCmd = this.phaseElapsed < 0.75 ? -0.95 : 0.7;
        tvcPitchCmd = this.phaseElapsed < 0.75 ? -1.0 : 0.8;
        targetThrottle = 1.15;
        targetG = this.phaseElapsed < 0.75 ? -1.2 : 5.6;
        this.progress = 0.62 + clamp(this.phaseElapsed / 1.45, 0, 1) * 0.38;

        if (this.phaseElapsed >= 1.45) {
          _eScratch.set(0.06, this.entryYaw, 0, 'YXZ');
          this.attitude.setFromEuler(_eScratch);
          finished = true;
          finishNotice = 'KOLOKOL TAILSLIDE COMPLETE';
        }
      }
    }

    // =========================================================================
    // MANEUVER 8: HERBST TVC J-TURN (Post-Stall 180° Mid-Air Flat Yaw Whip!)
    // =========================================================================
    else if (this.activeId === 'j_turn') {
      targetSideOffset = 10.5;
      targetDistAdd = 6.2;
      targetElevAdd = 2.6;
      const trackFwdX = -Math.sin(this.entryYaw);
      const trackFwdZ = -Math.cos(this.entryYaw);

      if (this.phase === 0) {
        // High-AoA TVC pitch-up brake (~0.65s)
        this.phaseLabel = 'J-TURN · HIGH-AOA BRAKE';
        this.cobraAngleRad = Math.min(1.18, this.cobraAngleRad + 2.1 * dt);
        _eScratch.set(this.cobraAngleRad, this.entryYaw, 0, 'YXZ');
        this.attitude.setFromEuler(_eScratch);

        const curSpd = Math.hypot(player.vel.x, player.vel.z);
        const braked = Math.max(92, curSpd - 115 * dt);
        player.vel.x = trackFwdX * braked;
        player.vel.y = 14;
        player.vel.z = trackFwdZ * braked;

        elevCmd = 1.0;
        tvcPitchCmd = 1.0;
        targetThrottle = 0.35;
        airbrake = true;
        targetG = 5.0;
        player.shakeTrauma = Math.max(player.shakeTrauma, 0.3);
        this.progress = clamp(this.phaseElapsed / 0.65, 0, 1) * 0.28;

        if (this.phaseElapsed >= 0.65) {
          this.phase = 1;
          this.phaseElapsed = 0;
          this.accumYawRad = 0;
        }
      } else if (this.phase === 1) {
        // Differential AL-31FP TVC Yaw Whip: spins the entire Su-30MKI 180° around its tail!
        const deg = Math.round((this.accumYawRad * 180) / Math.PI);
        this.phaseLabel = `TVC 180° YAW WHIP · ${deg}°`;
        const yawRate = 3.25; // blazing post-stall TVC yaw spin
        const stepY = Math.min(Math.PI - this.accumYawRad, yawRate * dt);
        this.accumYawRad += stepY;
        const frac = this.accumYawRad / Math.PI;
        const curPitch = 1.18 * (1 - frac * 0.85);
        const curRoll = Math.sin(frac * Math.PI) * 0.68;
        _eScratch.set(curPitch, normalizeAngle(this.entryYaw + this.accumYawRad), curRoll, 'YXZ');
        this.attitude.setFromEuler(_eScratch);
        simYawRate = yawRate;

        // Momentum carries jet sideways/aft while nose whips around, then WEP catches it!
        _fwd.set(0, 0, -1).applyQuaternion(this.attitude).normalize();
        const driftBlend = clamp(frac * 1.1, 0, 1);
        const newSpd = 95 + driftBlend * 95;
        player.vel.x = trackFwdX * 85 * (1 - driftBlend) + _fwd.x * newSpd * driftBlend;
        player.vel.y = (1 - driftBlend) * 6;
        player.vel.z = trackFwdZ * 85 * (1 - driftBlend) + _fwd.z * newSpd * driftBlend;

        rudCmd = 1.0;
        tvcYawCmd = 1.0;
        tvcPitchCmd = 0.5;
        targetThrottle = 1.15;
        airbrake = false;
        targetG = 4.4;
        player.shakeTrauma = Math.max(player.shakeTrauma, 0.36);
        this.progress = 0.28 + frac * 0.52;

        if (this.accumYawRad >= Math.PI - 0.01) {
          this.phase = 2;
          this.phaseElapsed = 0;
        }
      } else {
        // Full Afterburner Escape on Reversed Heading!
        this.phaseLabel = 'WEP REVERSAL BURST';
        const revYaw = normalizeAngle(this.entryYaw + Math.PI);
        _eScratch.set(0.05, revYaw, 0, 'YXZ');
        _qTarget.setFromEuler(_eScratch);
        this.attitude.slerp(_qTarget, 1 - Math.exp(-8 * dt));
        _fwd.set(0, 0, -1).applyQuaternion(this.attitude).normalize();
        const spd = clamp(Math.hypot(player.vel.x, player.vel.y, player.vel.z) + 125 * dt, 185, 310);
        player.vel.x = _fwd.x * spd;
        player.vel.y = _fwd.y * spd;
        player.vel.z = _fwd.z * spd;

        targetThrottle = 1.15;
        targetG = 2.2;
        this.progress = 0.8 + clamp(this.phaseElapsed / 0.55, 0, 1) * 0.2;

        if (this.phaseElapsed >= 0.55) {
          finished = true;
          finishNotice = 'HERBST TVC J-TURN COMPLETE';
        }
      }
    }

    // Integrate world position & enforce strict anti-CFIT terrain floor
    player.pos.x += player.vel.x * dt;
    player.pos.y += player.vel.y * dt;
    player.pos.z += player.vel.z * dt;

    const postTerrainY = getTheaterTerrainHeight(player.pos.x, player.pos.z, theater);
    const hardMinY = postTerrainY + 14.0;
    if (player.pos.y < hardMinY) {
      player.pos.y = hardMinY;
      if (player.vel.y < 10) player.vel.y = 14;
      groundSkimWash = true;
    }

    // Re-extract live body axes from updated quaternion & compute real telemetry
    _fwd.set(0, 0, -1).applyQuaternion(this.attitude).normalize();
    _up.set(0, 1, 0).applyQuaternion(this.attitude).normalize();
    _right.set(1, 0, 0).applyQuaternion(this.attitude).normalize();

    const speedMs = Math.hypot(player.vel.x, player.vel.y, player.vel.z);
    const atm = computeIsaAtmosphere(player.pos.y);
    player.speedMs = speedMs;
    player.tasKts = speedMs * KTS_PER_MS;
    player.iasKts = speedMs * KTS_PER_MS * Math.sqrt(atm.densityRatio);
    player.mach = speedMs / atm.speedOfSoundMs;
    player.dynamicPressureKpa = (0.5 * atm.densityKgM3 * speedMs * speedMs) / 1000;
    player.altitudeM = Math.max(0, player.pos.y);
    player.aglM = Math.max(0, player.pos.y - postTerrainY);
    player.vsiMs = player.vel.y;
    player.headingDeg = headingDegFromForward(_fwd.x, _fwd.z);
    player.groundEffect = player.aglM < 25 ? clamp(1 - player.aglM / 25, 0, 1) : 0;

    // Live true Angle of Attack & Sideslip from quaternion vs velocity vector!
    if (speedMs > 4) {
      _velDir.set(player.vel.x, player.vel.y, player.vel.z).divideScalar(speedMs);
      const vf = _velDir.dot(_fwd);
      const vu = _velDir.dot(_up);
      const vr = _velDir.dot(_right);
      const rawAoa = (Math.atan2(-vu, vf) * 180) / Math.PI;
      const rawBeta = (Math.atan2(vr, Math.max(0.05, Math.abs(vf))) * 180) / Math.PI;
      player.aoaDeg += (clamp(rawAoa, -179, 179) - player.aoaDeg) * (1 - Math.exp(-14 * dt));
      player.sideslipDeg += (clamp(rawBeta, -90, 90) - player.sideslipDeg) * (1 - Math.exp(-14 * dt));
    }
    this.peakAoaDeg = Math.max(this.peakAoaDeg, Math.abs(player.aoaDeg));

    // Smooth propulsion, control surfaces, TVC nozzles & G-load telemetry
    const blend = 1 - Math.exp(-10 * dt);
    player.throttle += (targetThrottle - player.throttle) * blend;
    player.engineSpool += (player.throttle - player.engineSpool) * (1 - Math.exp(-4.5 * dt));
    player.afterburner = player.throttle > 0.96 ? clamp((player.throttle - 0.96) / 0.19, 0, 1) : 0;
    player.thrustKn = (45 + player.engineSpool * 205) * Math.max(0.35, atm.densityRatio);
    player.airbrakeOn = airbrake;
    player.airbrakeDeploy += ((airbrake ? 1 : 0) - player.airbrakeDeploy) * blend;
    player.gearDeploy += (0 - player.gearDeploy) * (1 - Math.exp(-5 * dt));
    player.gLoad += (targetG - player.gLoad) * (1 - Math.exp(-8 * dt));
    player.blackout = Math.max(0, player.blackout - dt * 1.2);
    player.redout = Math.max(0, player.redout - dt * 1.2);
    player.stalling = Math.abs(player.aoaDeg) > 26 || player.iasKts < 110;
    player.gpwsWarning = this.activeId === 'ground_skim' && this.phase === 1 && player.aglM < 130;

    player.surfaces.elevator += (elevCmd - player.surfaces.elevator) * blend;
    player.surfaces.aileron += (ailCmd - player.surfaces.aileron) * blend;
    player.surfaces.rudder += (rudCmd - player.surfaces.rudder) * blend;
    player.surfaces.canard += (elevCmd * 0.9 - player.surfaces.canard) * blend;
    player.surfaces.airbrake = player.airbrakeDeploy;
    player.surfaces.gearDeploy = player.gearDeploy;
    player.tvcPitch += (tvcPitchCmd - player.tvcPitch) * blend;
    player.tvcYaw += (tvcYawCmd - player.tvcYaw) * blend;
    player.surfaces.tvcPitch = player.tvcPitch;
    player.surfaces.tvcYaw = player.tvcYaw;
    player.pitchRate = simPitchRate;
    player.yawRate = simYawRate;
    player.rollRate = simRollRate;

    // Keep Euler synced for HUD/radar/audio compass while quaternion drives visual mesh!
    this.syncEulerBackToPlayer(player);

    // Smooth camera hero framing bias during maneuvers
    const camBlend = 1 - Math.exp(-3.8 * dt);
    this.camBias.sideOffset += (targetSideOffset - this.camBias.sideOffset) * camBlend;
    this.camBias.distAdd += (targetDistAdd - this.camBias.distAdd) * camBlend;
    this.camBias.elevAdd += (targetElevAdd - this.camBias.elevAdd) * camBlend;

    let sonicBoomNow = false;
    if (prevMach < 1.0 && player.mach >= 1.0 && !player.sonicBoomTriggered) {
      sonicBoomNow = true;
      player.sonicBoomTriggered = true;
    } else if (player.mach < 0.94) {
      player.sonicBoomTriggered = false;
    }

    if (player.shakeTrauma > 0) player.shakeTrauma = Math.max(0, player.shakeTrauma - dt * 1.4);
    if (player.damageFlashTimer > 0) player.damageFlashTimer = Math.max(0, player.damageFlashTimer - dt);

    if (finished) {
      this.cancel(player);
    }

    return {
      active: this.activeId !== null,
      finished,
      sonicBoomNow,
      groundSkimWash,
      pullUpAlert,
      notice: finishNotice,
    };
  }
}
