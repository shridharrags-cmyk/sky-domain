import { getAircraftSpec, SQUADRON_CALLSIGNS } from './aircraftCatalog';
import type { AircraftId, SquadronMemberHud, SquadronOrder } from './types';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface SquadronPilotState {
  pos: Vec3Like;
  vel: Vec3Like;
  speed: number;
  yaw: number;
  pitch: number;
  roll: number;
  throttle: number;
  afterburner: number;
  hp: number;
  maxHp: number;
  fuelKg: number;
  missiles: number;
  bvrMissiles: number;
  cannonAmmo: number;
}

export interface SquadronMember {
  slot: number;
  callsign: string;
  aircraftId: AircraftId;
  alive: boolean;
  pos: { x: number; y: number; z: number };
  vel: { x: number; y: number; z: number };
  speed: number;
  yaw: number;
  pitch: number;
  roll: number;
  throttle: number;
  afterburner: number;
  hp: number;
  maxHp: number;
  fuelKg: number;
  missiles: number;
  bvrMissiles: number;
  cannonAmmo: number;
  aiAction: 'PILOT' | 'FORMATION' | 'ENGAGING' | 'ESCORT' | 'EVADING';
  targetEnemyId: number | null;
  fireCooldown: number;
  missileCooldown: number;
}

export interface SquadronEnemyTarget {
  id: number;
  alive: boolean;
  pos: Vec3Like;
  vel: Vec3Like;
}

export interface SquadronWeaponFire {
  shooterSlot: number;
  aircraftId: AircraftId;
  kind: 'cannon' | 'missile';
  pos: { x: number; y: number; z: number };
  dir: { x: number; y: number; z: number };
  targetEnemyId: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Pure TypeScript Squadron AI Director:
 * - Commands up to 6 friendly aircraft (fighters, stealth jets, A-10Cs, B-2/Tu-160/B-1B bombers).
 * - Player flies 1 active slot directly; all other slots fly realistic AI autopilot in
 *   formation, escort guard, or autonomous air-to-air engagement.
 * - Supports instant, seamless live aircraft switching: the jet you leave is handed over to
 *   Squadron AI at its exact position, velocity, attitude, HP, fuel & ammo, while you assume
 *   cockpit/chase control of the target wingman's live airframe.
 */
export class SquadronDirector {
  public members: SquadronMember[] = [];
  public activeSlot = 0;
  public order: SquadronOrder = 'formation';

  /**
   * Spawns a fresh squadron around the player's current flight state.
   */
  public spawnSquadron(
    roster: AircraftId[],
    anchor: SquadronPilotState,
    activeSlot = 0,
    terrainHeightFn?: (x: number, z: number) => number,
  ): void {
    const cleanRoster = roster.slice(0, 6);
    if (cleanRoster.length === 0) cleanRoster.push('su30mki');
    this.activeSlot = clamp(activeSlot, 0, cleanRoster.length - 1);

    const sinY = Math.sin(anchor.yaw);
    const cosY = Math.cos(anchor.yaw);
    // Forward is (-sinY, 0, -cosY), Right is (cosY, 0, -sinY)
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    // Echelon / V-wedge formation offsets in meters (lateral, aft, vertical)
    const offsets: Array<[number, number, number]> = [
      [0, 0, 0],
      [78, -68, 12],
      [-78, -68, 12],
      [158, -148, 34],
      [-158, -148, 34],
      [0, -215, 58],
    ];

    this.members = cleanRoster.map((aircraftId, slot) => {
      const spec = getAircraftSpec(aircraftId);
      const isActive = slot === this.activeSlot;
      const offsetIdx = isActive ? 0 : slot <= this.activeSlot ? slot + 1 : slot;
      const [lat, aft, vert] = isActive
        ? [0, 0, 0]
        : offsets[Math.min(offsetIdx, offsets.length - 1)];

      const wx = anchor.pos.x + rightX * lat + fwdX * aft;
      const wz = anchor.pos.z + rightZ * lat + fwdZ * aft;
      const groundY = terrainHeightFn ? terrainHeightFn(wx, wz) : 0;
      const wy = isActive
        ? anchor.pos.y
        : Math.max(anchor.pos.y + vert, groundY + 120, 85);

      const cruiseSpeed = isActive
        ? anchor.speed
        : Math.max(155, Math.min(anchor.speed || 210, spec.maxMach * 290));

      return {
        slot,
        callsign: SQUADRON_CALLSIGNS[slot] ?? `WING ${slot + 1}`,
        aircraftId,
        alive: true,
        pos: { x: wx, y: wy, z: wz },
        vel: {
          x: isActive ? anchor.vel.x : fwdX * cruiseSpeed,
          y: isActive ? anchor.vel.y : 0,
          z: isActive ? anchor.vel.z : fwdZ * cruiseSpeed,
        },
        speed: cruiseSpeed,
        yaw: anchor.yaw,
        pitch: isActive ? anchor.pitch : 0,
        roll: isActive ? anchor.roll : 0,
        throttle: isActive ? anchor.throttle : 0.78,
        afterburner: isActive ? anchor.afterburner : 0,
        hp: isActive ? anchor.hp : spec.maxHp,
        maxHp: spec.maxHp,
        fuelKg: isActive ? anchor.fuelKg : 6200,
        missiles: isActive ? anchor.missiles : spec.maxMissiles,
        bvrMissiles: isActive ? anchor.bvrMissiles : spec.maxBvrMissiles,
        cannonAmmo: isActive ? anchor.cannonAmmo : spec.maxCannonAmmo,
        aiAction: isActive ? 'PILOT' : 'FORMATION',
        targetEnemyId: null,
        fireCooldown: 0.4 + slot * 0.25,
        missileCooldown: 2.0 + slot * 0.6,
      };
    });
  }

  /**
   * Synchronizes the currently player-controlled slot with live player flight telemetry.
   */
  public syncPlayerSlot(playerState: SquadronPilotState): void {
    const active = this.members[this.activeSlot];
    if (!active) return;
    active.pos.x = playerState.pos.x;
    active.pos.y = playerState.pos.y;
    active.pos.z = playerState.pos.z;
    active.vel.x = playerState.vel.x;
    active.vel.y = playerState.vel.y;
    active.vel.z = playerState.vel.z;
    active.speed = playerState.speed;
    active.yaw = playerState.yaw;
    active.pitch = playerState.pitch;
    active.roll = playerState.roll;
    active.throttle = playerState.throttle;
    active.afterburner = playerState.afterburner;
    active.hp = playerState.hp;
    active.maxHp = playerState.maxHp;
    active.fuelKg = playerState.fuelKg;
    active.missiles = playerState.missiles;
    active.bvrMissiles = playerState.bvrMissiles;
    active.cannonAmmo = playerState.cannonAmmo;
    active.aiAction = 'PILOT';
    active.alive = playerState.hp > 0;
  }

  /**
   * Seamlessly transfers player control to `targetSlot` while handing the outgoing
   * aircraft to the Squadron AI autopilot at its exact live flight vector and ordnance state.
   */
  public swapActiveSlot(
    targetSlot: number,
    outgoingPlayerState: SquadronPilotState,
  ): {
    swapped: boolean;
    activeSlot: number;
    aircraftId: AircraftId;
    callsign: string;
    incomingState: SquadronPilotState;
  } | null {
    if (this.members.length === 0) return null;
    if (targetSlot < 0 || targetSlot >= this.members.length) return null;
    if (targetSlot === this.activeSlot) return null;

    const target = this.members[targetSlot];
    if (!target || !target.alive) return null;

    // 1. Hand off outgoing player aircraft to AI with exact live physics & combat state
    this.syncPlayerSlot(outgoingPlayerState);
    const outgoing = this.members[this.activeSlot];
    if (outgoing) {
      outgoing.aiAction =
        this.order === 'engage'
          ? 'ENGAGING'
          : this.order === 'guard'
            ? 'ESCORT'
            : 'FORMATION';
      // Ensure outgoing AI doesn't immediately stall if player swapped near zero airspeed on runway
      if (outgoing.speed < 120 && outgoing.pos.y > 40) {
        outgoing.speed = 155;
      }
    }

    // 2. Activate target slot for the player
    this.activeSlot = targetSlot;
    target.aiAction = 'PILOT';

    return {
      swapped: true,
      activeSlot: targetSlot,
      aircraftId: target.aircraftId,
      callsign: target.callsign,
      incomingState: {
        pos: { ...target.pos },
        vel: { ...target.vel },
        speed: Math.max(135, target.speed),
        yaw: target.yaw,
        pitch: target.pitch,
        roll: target.roll,
        throttle: Math.max(0.65, target.throttle),
        afterburner: target.afterburner,
        hp: target.hp,
        maxHp: target.maxHp,
        fuelKg: target.fuelKg,
        missiles: target.missiles,
        bvrMissiles: target.bvrMissiles,
        cannonAmmo: target.cannonAmmo,
      },
    };
  }

  /**
   * Finds the next living squadron slot after the currently active one.
   */
  public getNextAliveSlot(): number | null {
    if (this.members.length <= 1) return null;
    for (let step = 1; step < this.members.length; step++) {
      const idx = (this.activeSlot + step) % this.members.length;
      if (this.members[idx]?.alive) return idx;
    }
    return null;
  }

  /**
   * Advances all AI-piloted squadron members for one simulation tick and returns
   * any weapon fire events triggered by AI wingmen.
   */
  public update(
    dt: number,
    playerState: SquadronPilotState,
    enemies: readonly SquadronEnemyTarget[],
    terrainHeightFn: (x: number, z: number) => number,
  ): SquadronWeaponFire[] {
    const safeDt = clamp(dt, 0.001, 0.05);
    this.syncPlayerSlot(playerState);

    const fires: SquadronWeaponFire[] = [];
    const aliveEnemies = enemies.filter((e) => e.alive);

    const pSin = Math.sin(playerState.yaw);
    const pCos = Math.cos(playerState.yaw);
    const pFwdX = -pSin;
    const pFwdZ = -pCos;
    const pRightX = pCos;
    const pRightZ = -pSin;

    const formationOffsets: Array<[number, number, number]> = [
      [82, -72, 14],
      [-82, -72, 14],
      [168, -155, 36],
      [-168, -155, 36],
      [0, -230, 60],
    ];

    let wingIdx = 0;
    for (const m of this.members) {
      if (m.slot === this.activeSlot || !m.alive) continue;

      const spec = getAircraftSpec(m.aircraftId);
      const isHeavy = spec.role === 'bomber';
      const [lat, aft, vert] = formationOffsets[Math.min(wingIdx, formationOffsets.length - 1)];
      wingIdx++;

      m.fireCooldown = Math.max(0, m.fireCooldown - safeDt);
      m.missileCooldown = Math.max(0, m.missileCooldown - safeDt);

      // Determine desired waypoint & target speed based on squadron tactical order
      let goalX = playerState.pos.x + pRightX * lat + pFwdX * aft;
      let goalZ = playerState.pos.z + pRightZ * lat + pFwdZ * aft;
      let goalY = Math.max(playerState.pos.y + vert, 180);
      let desiredSpeed = Math.max(155, playerState.speed);
      let chosenEnemy: SquadronEnemyTarget | null = null;

      if (aliveEnemies.length > 0 && (this.order === 'engage' || this.order === 'guard')) {
        const engageRadius = this.order === 'engage' ? 14000 : 3200;
        let bestDistSq = engageRadius * engageRadius;
        for (const e of aliveEnemies) {
          const refX = this.order === 'guard' ? playerState.pos.x : m.pos.x;
          const refZ = this.order === 'guard' ? playerState.pos.z : m.pos.z;
          const dx = e.pos.x - refX;
          const dy = e.pos.y - (this.order === 'guard' ? playerState.pos.y : m.pos.y);
          const dz = e.pos.z - refZ;
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            chosenEnemy = e;
          }
        }
      }

      if (chosenEnemy) {
        m.targetEnemyId = chosenEnemy.id;
        m.aiAction = this.order === 'guard' ? 'ESCORT' : 'ENGAGING';
        // Lead target slightly based on relative distance
        const dist = Math.hypot(
          chosenEnemy.pos.x - m.pos.x,
          chosenEnemy.pos.y - m.pos.y,
          chosenEnemy.pos.z - m.pos.z,
        );
        const leadSec = clamp(dist / 620, 0.2, 2.2);
        goalX = chosenEnemy.pos.x + chosenEnemy.vel.x * leadSec;
        goalY = Math.max(chosenEnemy.pos.y + (isHeavy ? 180 : 15), 220);
        goalZ = chosenEnemy.pos.z + chosenEnemy.vel.z * leadSec;
        desiredSpeed = isHeavy ? 255 : Math.min(345, spec.maxMach * 240);
      } else {
        m.targetEnemyId = null;
        m.aiAction = this.order === 'guard' ? 'ESCORT' : 'FORMATION';
        const distToSlot = Math.hypot(goalX - m.pos.x, goalZ - m.pos.z);
        if (distToSlot > 260) {
          desiredSpeed = Math.min(spec.maxMach * 290, Math.max(210, playerState.speed + 95));
        } else if (distToSlot < 55) {
          desiredSpeed = Math.max(145, playerState.speed * 0.98);
        }
      }

      // Compute terrain clearance along current & lookahead track
      const sinY = Math.sin(m.yaw);
      const cosY = Math.cos(m.yaw);
      const fwdX = -sinY;
      const fwdZ = -cosY;
      const groundNow = terrainHeightFn(m.pos.x, m.pos.z);
      const groundAhead = terrainHeightFn(m.pos.x + fwdX * 520, m.pos.z + fwdZ * 520);
      const safeAlt = Math.max(groundNow, groundAhead) + (isHeavy ? 240 : 140);
      if (goalY < safeAlt) goalY = safeAlt;

      // Soft separation from other squadron mates to prevent overlapping fuselages
      for (const other of this.members) {
        if (other.slot === m.slot || !other.alive) continue;
        const sx = m.pos.x - other.pos.x;
        const sy = m.pos.y - other.pos.y;
        const sz = m.pos.z - other.pos.z;
        const sep = Math.hypot(sx, sy, sz);
        const minSep = isHeavy ? 68 : 42;
        if (sep > 0.5 && sep < minSep) {
          const push = ((minSep - sep) / minSep) * 140;
          goalX += (sx / sep) * push;
          goalY += (sy / sep) * push * 0.4;
          goalZ += (sz / sep) * push;
        }
      }

      // Steer yaw, pitch, and aerodynamic bank roll smoothly
      const toX = goalX - m.pos.x;
      const toY = goalY - m.pos.y;
      const toZ = goalZ - m.pos.z;
      const horizDist = Math.max(1, Math.hypot(toX, toZ));
      const targetYaw = Math.atan2(-toX, -toZ);
      const yawErr = wrapAngle(targetYaw - m.yaw);

      const maxTurnRate = (isHeavy ? 0.52 : 1.18) * spec.agilityScale;
      const yawStep = clamp(yawErr * 1.85, -maxTurnRate, maxTurnRate);
      m.yaw = wrapAngle(m.yaw + yawStep * safeDt);

      const maxBank = isHeavy ? 0.52 : 1.18;
      const targetRoll = clamp(-yawStep * (isHeavy ? 0.85 : 0.92), -maxBank, maxBank);
      m.roll += (targetRoll - m.roll) * Math.min(1, safeDt * 4.5);

      let targetPitch = clamp(Math.atan2(toY, horizDist), isHeavy ? -0.34 : -0.62, isHeavy ? 0.36 : 0.68);
      if (m.pos.y < safeAlt - 15) {
        targetPitch = Math.max(targetPitch, 0.38);
        m.aiAction = 'EVADING';
      }
      m.pitch += (targetPitch - m.pitch) * Math.min(1, safeDt * 3.6);

      // Speed & afterburner modulation
      const maxSpd = Math.max(210, spec.maxMach * 315);
      const minSpd = isHeavy ? 135 : 125;
      const clampedDesired = clamp(desiredSpeed, minSpd, maxSpd);
      const accel = (clampedDesired > m.speed ? 48 : 34) * spec.thrustScale;
      m.speed += clamp(clampedDesired - m.speed, -accel * safeDt, accel * safeDt);
      m.throttle = clamp((m.speed - 90) / (maxSpd - 90), 0.35, 1.0);
      m.afterburner =
        spec.hasAfterburner && (clampedDesired - m.speed > 18 || m.speed > maxSpd * 0.72)
          ? clamp((m.throttle - 0.68) * 3.1, 0, 1)
          : 0;

      // Integrate 3D flight velocity & position
      const cosP = Math.cos(m.pitch);
      const vx = -Math.sin(m.yaw) * cosP * m.speed;
      const vy = Math.sin(m.pitch) * m.speed;
      const vz = -Math.cos(m.yaw) * cosP * m.speed;
      m.vel.x = vx;
      m.vel.y = vy;
      m.vel.z = vz;
      m.pos.x += vx * safeDt;
      m.pos.y = Math.max(groundNow + 28, m.pos.y + vy * safeDt);
      m.pos.z += vz * safeDt;

      // Weapon engagement when tracking a hostile inside firing cone
      if (chosenEnemy) {
        const dx = chosenEnemy.pos.x - m.pos.x;
        const dy = chosenEnemy.pos.y - m.pos.y;
        const dz = chosenEnemy.pos.z - m.pos.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > 40) {
          const invD = 1 / dist;
          const dirX = dx * invD;
          const dirY = dy * invD;
          const dirZ = dz * invD;
          const nFwdX = -Math.sin(m.yaw) * cosP;
          const nFwdY = Math.sin(m.pitch);
          const nFwdZ = -Math.cos(m.yaw) * cosP;
          const align = dirX * nFwdX + dirY * nFwdY + dirZ * nFwdZ;

          // Launch missile at mid-range if aligned
          if (
            align > 0.9 &&
            dist > 550 &&
            dist < 4200 &&
            m.missileCooldown <= 0 &&
            (m.missiles > 0 || m.bvrMissiles > 0)
          ) {
            if (m.missiles > 0) m.missiles--;
            else if (m.bvrMissiles > 0) m.bvrMissiles--;
            m.missileCooldown = isHeavy ? 6.5 : 4.8;
            fires.push({
              shooterSlot: m.slot,
              aircraftId: m.aircraftId,
              kind: 'missile',
              pos: { x: m.pos.x + nFwdX * 12, y: m.pos.y - 1.2, z: m.pos.z + nFwdZ * 12 },
              dir: { x: dirX, y: dirY, z: dirZ },
              targetEnemyId: chosenEnemy.id,
            });
          } else if (
            !isHeavy &&
            align > 0.94 &&
            dist < 1450 &&
            m.fireCooldown <= 0 &&
            m.cannonAmmo > 0
          ) {
            m.cannonAmmo = Math.max(0, m.cannonAmmo - 4);
            m.fireCooldown = 0.24;
            fires.push({
              shooterSlot: m.slot,
              aircraftId: m.aircraftId,
              kind: 'cannon',
              pos: { x: m.pos.x + nFwdX * 11, y: m.pos.y, z: m.pos.z + nFwdZ * 11 },
              dir: { x: dirX, y: dirY, z: dirZ },
              targetEnemyId: chosenEnemy.id,
            });
          }
        }
      }
    }

    return fires;
  }

  /**
   * Builds HUD roster entries (projection coordinates can be filled in by the 3D engine).
   */
  public toHudRoster(playerPos: Vec3Like): SquadronMemberHud[] {
    return this.members.map((m) => {
      const spec = getAircraftSpec(m.aircraftId);
      const distM = Math.hypot(
        m.pos.x - playerPos.x,
        m.pos.y - playerPos.y,
        m.pos.z - playerPos.z,
      );
      const hudAction: SquadronMemberHud['aiAction'] =
        m.slot === this.activeSlot
          ? 'PLAYER'
          : m.aiAction === 'ENGAGING'
            ? 'ENGAGE'
            : m.aiAction === 'ESCORT'
              ? 'GUARD'
              : m.aiAction === 'EVADING'
                ? 'ORBIT'
                : 'ESCORT';
      return {
        slot: m.slot,
        callsign: m.callsign,
        aircraftId: m.aircraftId,
        shortName: spec.shortName,
        role: spec.role,
        hp: Math.round(m.hp),
        maxHp: m.maxHp,
        alive: m.alive,
        isPlayer: m.slot === this.activeSlot,
        altM: Math.round(m.pos.y),
        iasKts: Math.round(m.speed * 1.94384),
        aiAction: hudAction,
        distM: Math.round(distM),
        screenX: 0.5,
        screenY: 0.5,
        onScreen: false,
      };
    });
  }
}
