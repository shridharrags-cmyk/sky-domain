import {
  DOGFIGHT_ARENA_CENTER_X,
  DOGFIGHT_ARENA_CENTER_Z,
  DOGFIGHT_ARENA_RADIUS_M,
  forwardFromYawPitch,
  getTheaterTerrainHeight,
} from './terrainMath';
import { checkPointObstacleHit, getObstacleTopAt } from './cityCollision';
import { clamp, normalizeAngle } from './flightPhysics';
import { computeIsaAtmosphere, computeProNavVelocity, GRAVITY_MS2 } from './aeroModel';
import type {
  ActiveMissile,
  EnemyArchetype,
  EnemyUnit,
  FlareDecoy,
  GameMode,
  MapTheater,
  PlayerFlightState,
  Vec3,
} from './types';

interface ArchetypeSpec {
  label: string;
  callsignPrefix: string;
  cruiseSpeed: number;
  maxSpeed: number;
  turnRate: number;
  maxHp: number;
  rewardSl: number;
  isAce: boolean;
}

const ARCHETYPES: Record<EnemyArchetype, ArchetypeSpec> = {
  su27: {
    label: 'Su-27SK Flanker',
    callsignPrefix: 'BANDIT',
    cruiseSpeed: 185,
    maxSpeed: 265,
    turnRate: 0.78,
    maxHp: 85,
    rewardSl: 12500,
    isAce: false,
  },
  f14: {
    label: 'F-14B Tomcat',
    callsignPrefix: 'TOMCAT',
    cruiseSpeed: 195,
    maxSpeed: 280,
    turnRate: 0.72,
    maxHp: 95,
    rewardSl: 14500,
    isAce: false,
  },
  su37: {
    label: 'Su-37 Terminator',
    callsignPrefix: 'VIPER',
    cruiseSpeed: 205,
    maxSpeed: 295,
    turnRate: 0.96,
    maxHp: 92,
    rewardSl: 16800,
    isAce: false,
  },
  pwmk1: {
    label: 'PW-Mk.I Crimson-1',
    callsignPrefix: 'CRIMSON',
    cruiseSpeed: 222,
    maxSpeed: 325,
    turnRate: 1.15,
    maxHp: 135,
    rewardSl: 24500,
    isAce: true,
  },
};

export interface EnemyStepEvents {
  fireCannon: { pos: Vec3; vel: Vec3 } | null;
  fireMissile: { pos: Vec3; vel: Vec3 } | null;
  popFlare: { pos: Vec3; vel: Vec3 } | null;
  exploded: { pos: Vec3; label: string; rewardSl: number; isAce: boolean } | null;
}

export function spawnEnemySquadron(
  wave: number,
  startId: number,
  airborneStart = false,
  theater: MapTheater = 'lohegaon',
  gameMode: GameMode = 'dogfight',
): EnemyUnit[] {
  // Free Roam mode: peaceful giant open world with ZERO hostile fighters!
  if (gameMode === 'roam') {
    return [];
  }

  const roster: EnemyArchetype[] =
    wave === 1
      ? ['su27', 'f14', 'su37']
      : ['pwmk1', 'su37', 'f14', 'su27'];
  const count = Math.min(4, 2 + wave);
  const units: EnemyUnit[] = [];
  const isNyc = theater === 'newyork';

  for (let i = 0; i < count; i++) {
    const archetype = roster[i % roster.length];
    const spec = ARCHETYPES[archetype];

    let x = 0;
    let z = 0;
    let alt = 1100;
    let baseAngle = (i / count) * Math.PI * 2 + wave * 0.7;
    let radius = 2100;

    if (isNyc) {
      const spreadX = (i - (count - 1) * 0.5) * 580;
      x = airborneStart ? spreadX : Math.cos(baseAngle) * 2100;
      z = airborneStart ? -450 - (i % 3) * 480 : -650 + Math.sin(baseAngle) * 1900;
      alt = airborneStart ? 920 + (i % 3) * 150 : 880 + (i % 3) * 190 + wave * 50;
      radius = 2200 + (i % 3) * 380;
      baseAngle = Math.atan2(z + 650, x);
    } else {
      // Compact Dogfight Arena Cauldron centered between Airbase & Titan Mega Power Plant!
      // Planes spawn closely together (1.5 km - 2.9 km) so intense dogfighting starts immediately!
      baseAngle = airborneStart
        ? Math.PI * 0.88 + (i - (count - 1) * 0.5) * 0.36
        : (i / count) * Math.PI * 2 + wave * 0.7;
      radius = airborneStart ? 1550 + (i % 3) * 340 : 1900 + (i % 3) * 420;
      alt = airborneStart ? 1080 + (i % 3) * 165 : 860 + (i % 3) * 210 + wave * 45;
      x = DOGFIGHT_ARENA_CENTER_X + Math.cos(baseAngle) * radius;
      z = DOGFIGHT_ARENA_CENTER_Z + Math.sin(baseAngle) * radius;
    }

    const tangentYaw = isNyc && airborneStart
      ? Math.PI + (i % 2 === 0 ? 0.25 : -0.25)
      : Math.atan2(-Math.sin(baseAngle), -Math.cos(baseAngle));
    const fwd = forwardFromYawPitch(tangentYaw, 0);

    units.push({
      id: startId + i,
      archetype,
      callsign: `${spec.callsignPrefix}-${wave}${i + 1}`,
      label: spec.label,
      isAce: spec.isAce,
      pos: { x, y: alt, z },
      vel: { x: fwd.x * spec.cruiseSpeed, y: 0, z: fwd.z * spec.cruiseSpeed },
      yaw: tangentYaw,
      pitch: 0,
      roll: 0,
      speedMs: spec.cruiseSpeed,
      hp: spec.maxHp + (wave - 1) * 10,
      maxHp: spec.maxHp + (wave - 1) * 10,
      alive: true,
      aiState: airborneStart && i === 0 ? 'PURSUE' : 'PATROL',
      stateTimer: airborneStart ? (i === 0 ? 7.5 : 2.8 + i * 1.1) : 3.0 + i * 1.3,
      patrolAngle: baseAngle,
      patrolRadius: Math.min(2850, Math.max(1500, radius)),
      patrolAlt: alt,
      gunCooldown: 1.8 + i * 0.9,
      missileCooldown: spec.isAce ? 7.5 : 10.5 + i * 2.5,
      flareCooldown: 0,
      hitFlashTimer: 0,
      dyingTimer: 0,
      rewardSl: spec.rewardSl + (wave - 1) * 2200,
    });
  }

  return units;
}

/**
 * Cycles target selection cleanly across alive hostile units sorted by proximity to player.
 */
export function selectNextTargetId(
  enemies: EnemyUnit[],
  currentLockedId: number | null,
  playerPos: Vec3,
): number | null {
  const alive = enemies
    .filter((e) => e.alive && e.dyingTimer <= 0)
    .map((e) => ({
      id: e.id,
      dist: Math.hypot(e.pos.x - playerPos.x, e.pos.y - playerPos.y, e.pos.z - playerPos.z),
    }))
    .sort((a, b) => a.dist - b.dist);

  if (alive.length === 0) return null;
  if (currentLockedId === null) return alive[0].id;
  const idx = alive.findIndex((a) => a.id === currentLockedId);
  return alive[(idx + 1) % alive.length].id;
}

/**
 * Computes ballistic lead point with aerodynamic shell drag + gravity-drop compensation
 * (+0.5 * g * t^2) for the GSh-30-1 30mm cannon deflection pipper.
 */
export function computeGunLeadPoint(
  shooterPos: Vec3,
  shooterVel: Vec3,
  targetPos: Vec3,
  targetVel: Vec3,
  muzzleSpeed: number,
): Vec3 {
  const dx = targetPos.x - shooterPos.x;
  const dy = targetPos.y - shooterPos.y;
  const dz = targetPos.z - shooterPos.z;
  const dist = Math.hypot(dx, dy, dz);
  const relVx = targetVel.x - shooterVel.x;
  const relVy = targetVel.y - shooterVel.y;
  const relVz = targetVel.z - shooterVel.z;

  // Altitude-adjusted average shell speed accounting for 30mm aerodynamic drag over flight time
  const atm = computeIsaAtmosphere(Math.max(0, shooterPos.y));
  let t = dist / Math.max(100, muzzleSpeed);
  for (let i = 0; i < 3; i++) {
    const avgShellSpeed = Math.max(
      260,
      muzzleSpeed * (1 - 0.11 * atm.densityRatio * clamp(t, 0, 2.2)),
    );
    const px = dx + relVx * t;
    const py = dy + relVy * t + 0.5 * GRAVITY_MS2 * t * t;
    const pz = dz + relVz * t;
    t = clamp(Math.hypot(px, py, pz) / avgShellSpeed, 0.02, 2.4);
  }

  return {
    x: targetPos.x + targetVel.x * t,
    y: targetPos.y + targetVel.y * t + 0.5 * GRAVITY_MS2 * t * t,
    z: targetPos.z + targetVel.z * t,
  };
}

/**
 * Advances one hostile fighter through PATROL -> PURSUE -> EVADE -> RECOVER FSM.
 */
export function stepEnemyUnit(
  unit: EnemyUnit,
  player: PlayerFlightState,
  incomingPlayerMissile: boolean,
  canEngagePlayer: boolean,
  dt: number,
  pursuitTokenAvailable: boolean,
  theater: MapTheater = 'lohegaon',
): EnemyStepEvents {
  const events: EnemyStepEvents = {
    fireCannon: null,
    fireMissile: null,
    popFlare: null,
    exploded: null,
  };

  if (!unit.alive) return events;

  if (unit.hitFlashTimer > 0) unit.hitFlashTimer = Math.max(0, unit.hitFlashTimer - dt);
  if (unit.gunCooldown > 0) unit.gunCooldown = Math.max(0, unit.gunCooldown - dt);
  if (unit.missileCooldown > 0) unit.missileCooldown = Math.max(0, unit.missileCooldown - dt);
  if (unit.flareCooldown > 0) unit.flareCooldown = Math.max(0, unit.flareCooldown - dt);

  // Dying spiral animation before final aerial explosion
  if (unit.dyingTimer > 0) {
    unit.dyingTimer -= dt;
    unit.roll = normalizeAngle(unit.roll + 4.8 * dt);
    unit.pitch = clamp(unit.pitch - 0.85 * dt, -1.2, 0.6);
    const fwd = forwardFromYawPitch(unit.yaw, unit.pitch);
    unit.pos.x += fwd.x * unit.speedMs * dt;
    unit.pos.y += fwd.y * unit.speedMs * dt - 18 * dt;
    unit.pos.z += fwd.z * unit.speedMs * dt;
    const terrainY = Math.max(
      getTheaterTerrainHeight(unit.pos.x, unit.pos.z, theater),
      getObstacleTopAt(unit.pos.x, unit.pos.z, theater),
    );
    if (unit.dyingTimer <= 0 || unit.pos.y <= terrainY + 12) {
      unit.alive = false;
      events.exploded = {
        pos: { ...unit.pos },
        label: unit.label,
        rewardSl: unit.rewardSl,
        isAce: unit.isAce,
      };
    }
    return events;
  }

  const spec = ARCHETYPES[unit.archetype];
  const dxP = player.pos.x - unit.pos.x;
  const dyP = player.pos.y - unit.pos.y;
  const dzP = player.pos.z - unit.pos.z;
  const distToPlayer = Math.hypot(dxP, dyP, dzP);
  const terrainY = Math.max(
    getTheaterTerrainHeight(unit.pos.x, unit.pos.z, theater),
    getObstacleTopAt(unit.pos.x, unit.pos.z, theater),
  );
  const agl = unit.pos.y - terrainY;

  unit.stateTimer -= dt;

  // 1. State Machine Transitions
  if (agl < 210) {
    unit.aiState = 'RECOVER';
    unit.stateTimer = 2.0;
  } else if (incomingPlayerMissile && unit.aiState !== 'EVADE') {
    unit.aiState = 'EVADE';
    unit.stateTimer = 3.2;
    if (unit.flareCooldown <= 0) {
      unit.flareCooldown = spec.isAce ? 3.2 : 5.5;
      const fwd = forwardFromYawPitch(unit.yaw, unit.pitch);
      events.popFlare = {
        pos: { x: unit.pos.x - fwd.x * 8, y: unit.pos.y - 2, z: unit.pos.z - fwd.z * 8 },
        vel: { x: unit.vel.x * 0.4, y: -14, z: unit.vel.z * 0.4 },
      };
    }
  } else if (unit.aiState === 'RECOVER' && agl > 360 && unit.stateTimer <= 0) {
    unit.aiState = canEngagePlayer && pursuitTokenAvailable ? 'PURSUE' : 'PATROL';
    unit.stateTimer = 4.0;
  } else if (unit.aiState === 'EVADE' && unit.stateTimer <= 0) {
    unit.aiState = canEngagePlayer && pursuitTokenAvailable ? 'PURSUE' : 'PATROL';
    unit.stateTimer = 4.5;
  } else if (unit.aiState === 'PATROL' && canEngagePlayer && pursuitTokenAvailable && unit.stateTimer <= 0) {
    unit.aiState = 'PURSUE';
    unit.stateTimer = spec.isAce ? 8.5 : 6.5;
  } else if (unit.aiState === 'PURSUE' && (!canEngagePlayer || distToPlayer < 340)) {
    // Break off cleanly before ramming player
    unit.aiState = 'EVADE';
    unit.stateTimer = 3.2;
  } else if (unit.aiState === 'PURSUE' && unit.stateTimer <= 0) {
    // Realistic slashing-pass rhythm: peel off to patrol so bandits don't stay permanently glued to your six
    unit.aiState = 'PATROL';
    unit.stateTimer = spec.isAce ? 3.2 : 4.6;
  }

  // 2. Desired Aim Point per AI State
  let desiredYaw = unit.yaw;
  let desiredPitch = 0;
  let desiredSpeed = spec.cruiseSpeed;

  if (unit.aiState === 'RECOVER') {
    desiredPitch = 0.48;
    desiredSpeed = spec.maxSpeed;
  } else if (unit.aiState === 'EVADE') {
    const awayYaw = Math.atan2(-dxP, -dzP) + (unit.id % 2 === 0 ? 1.15 : -1.15);
    desiredYaw = normalizeAngle(awayYaw);
    desiredPitch = agl < 650 ? 0.32 : -0.15;
    desiredSpeed = spec.maxSpeed;
  } else if (unit.aiState === 'PURSUE') {
    const lead = computeGunLeadPoint(unit.pos, unit.vel, player.pos, player.vel, 820);
    const lx = lead.x - unit.pos.x;
    const ly = lead.y - unit.pos.y;
    const lz = lead.z - unit.pos.z;
    const horiz = Math.max(1, Math.hypot(lx, lz));
    desiredYaw = Math.atan2(-lx, -lz);
    desiredPitch = clamp(Math.atan2(ly, horiz), -0.68, 0.68);
    desiredSpeed = clamp(distToPlayer > 1400 ? spec.maxSpeed : spec.cruiseSpeed + 28, 175, spec.maxSpeed);
  } else {
    // PATROL tight combat air patrol orbit inside the Compact Dogfight Arena Cauldron!
    const arenaCx = theater === 'newyork' ? 0 : DOGFIGHT_ARENA_CENTER_X;
    const arenaCz = theater === 'newyork' ? -650 : DOGFIGHT_ARENA_CENTER_Z;
    unit.patrolAngle += (unit.id % 2 === 0 ? 1 : -1) * 0.11 * dt;
    const wpX = arenaCx + Math.cos(unit.patrolAngle) * unit.patrolRadius;
    const wpZ = arenaCz + Math.sin(unit.patrolAngle) * unit.patrolRadius;
    const wpY = unit.patrolAlt;
    const wx = wpX - unit.pos.x;
    const wy = wpY - unit.pos.y;
    const wz = wpZ - unit.pos.z;
    const horiz = Math.max(1, Math.hypot(wx, wz));
    desiredYaw = Math.atan2(-wx, -wz);
    desiredPitch = clamp(Math.atan2(wy, horiz), -0.35, 0.35);
    desiredSpeed = spec.cruiseSpeed;
  }

  // 3. Real Energy-Maneuverability Aerodynamics (Gravity Climb/Dive Exchange + Turn Induced Drag)
  const yawErr = normalizeAngle(desiredYaw - unit.yaw);
  // Corner-speed turn authority: slow bandits turn slightly tighter up to stall, fast bandits widen radius
  const cornerMult = clamp(1.08 - Math.abs(unit.speedMs - 210) / 360, 0.68, 1.12);
  const maxTurn = spec.turnRate * cornerMult * dt;
  const appliedYaw = clamp(yawErr, -maxTurn, maxTurn);
  unit.yaw = normalizeAngle(unit.yaw + appliedYaw);

  const pitchErr = desiredPitch - unit.pitch;
  const appliedPitch = clamp(pitchErr, -0.92 * dt, 0.92 * dt);
  unit.pitch = clamp(unit.pitch + appliedPitch, -0.85, 0.85);

  const targetRoll = clamp(yawErr * 2.1, -1.25, 1.25);
  unit.roll += (targetRoll - unit.roll) * (1 - Math.exp(-5.0 * dt));

  // Real specific excess power (Ps): thrust vs parasite drag, turn induced drag, and gravity climb/dive
  const atm = computeIsaAtmosphere(unit.pos.y);
  const turnRateMag = Math.hypot(appliedYaw / Math.max(0.001, dt), appliedPitch / Math.max(0.001, dt));
  const estG = 1.0 + (turnRateMag * unit.speedMs) / GRAVITY_MS2;
  const thrustCmd = clamp((desiredSpeed - unit.speedMs) * 0.055 + 0.62, 0.15, 1.15);
  const maxThrustAccel = (spec.isAce ? 13.5 : 10.6) * Math.pow(atm.densityRatio, 0.72);
  const thrustAccel = thrustCmd * maxThrustAccel;
  const parasiteDrag = 0.00011 * unit.speedMs * unit.speedMs * atm.densityRatio;
  const inducedDrag = Math.max(0, estG - 1.0) * 1.15;
  const gravityAccel = -GRAVITY_MS2 * Math.sin(unit.pitch);
  unit.speedMs = clamp(
    unit.speedMs + (thrustAccel - parasiteDrag - inducedDrag + gravityAccel) * dt,
    115,
    spec.maxSpeed + 35,
  );

  const fwd = forwardFromYawPitch(unit.yaw, unit.pitch);
  unit.vel.x = fwd.x * unit.speedMs;
  unit.vel.y = fwd.y * unit.speedMs;
  unit.vel.z = fwd.z * unit.speedMs;

  unit.pos.x += unit.vel.x * dt;
  unit.pos.y = Math.max(terrainY + 65, unit.pos.y + unit.vel.y * dt);
  unit.pos.z += unit.vel.z * dt;

  // Keep bandits tightly inside the compact Dogfight Arena Cauldron so planes stay engaged!
  const leashCx = theater === 'newyork' ? 0 : DOGFIGHT_ARENA_CENTER_X;
  const leashCz = theater === 'newyork' ? -650 : DOGFIGHT_ARENA_CENTER_Z;
  const leashLimit = theater === 'newyork' ? 6200 : DOGFIGHT_ARENA_RADIUS_M * 0.85;
  const dxArena = unit.pos.x - leashCx;
  const dzArena = unit.pos.z - leashCz;
  const radial = Math.hypot(dxArena, dzArena);
  if (radial > leashLimit) {
    const inwardYaw = Math.atan2(dxArena, dzArena);
    unit.yaw = normalizeAngle(unit.yaw + clamp(normalizeAngle(inwardYaw - unit.yaw), -1.4 * dt, 1.4 * dt));
  }

  // 4. Hostile Weapon Employment (only when airborne player is cleanly in forward cone)
  if (unit.aiState === 'PURSUE' && canEngagePlayer && distToPlayer > 300) {
    const invD = 1 / Math.max(1, distToPlayer);
    const dotFwd = (dxP * fwd.x + dyP * fwd.y + dzP * fwd.z) * invD;

    // Cannon burst within 980 m — visible tracer streams with realistic spread & cadence
    if (dotFwd > 0.965 && distToPlayer < 980 && unit.gunCooldown <= 0) {
      unit.gunCooldown = spec.isAce ? 0.30 : 0.44;
      const spread = spec.isAce ? 0.032 : 0.048;
      const vx = (fwd.x + (Math.random() - 0.5) * spread) * 840 + unit.vel.x * 0.25;
      const vy = (fwd.y + (Math.random() - 0.5) * spread) * 840 + unit.vel.y * 0.25;
      const vz = (fwd.z + (Math.random() - 0.5) * spread) * 840 + unit.vel.z * 0.25;
      events.fireCannon = {
        pos: { x: unit.pos.x + fwd.x * 11, y: unit.pos.y + fwd.y * 11, z: unit.pos.z + fwd.z * 11 },
        vel: { x: vx, y: vy, z: vz },
      };
    }

    // Homing Missile between 1,050 m and 2,900 m — telegraphed with generous dodge window
    if (dotFwd > 0.93 && distToPlayer > 1050 && distToPlayer < 2900 && unit.missileCooldown <= 0) {
      unit.missileCooldown = spec.isAce ? 11.5 : 16.5;
      events.fireMissile = {
        pos: { x: unit.pos.x + fwd.x * 9, y: unit.pos.y - 1.5, z: unit.pos.z + fwd.z * 9 },
        vel: { x: fwd.x * 360, y: fwd.y * 360, z: fwd.z * 360 },
      };
    }
  }

  return events;
}

/**
 * True 3D Augmented Proportional Navigation (ProNav) IR & Radar BVR Missile Physics:
 *  - Authentic boost -> sustain -> aerodynamic coast rocket motor phases
 *  - ISA altitude-dependent parasite drag + high-G turn induced energy bleed
 *  - Dynamic-pressure-limited G-envelope (R-73 40G TVC, R-77 35G grid-fin, hostile 22G)
 *  - Split countermeasures: Flares decoy IR seekers, Chaff clouds decoy Radar BVR seekers
 */
export function stepMissile(
  missile: ActiveMissile,
  targetPos: Vec3 | null,
  flares: FlareDecoy[],
  dt: number,
  theater: MapTheater = 'lohegaon',
  targetVel: Vec3 | null = null,
): { hitTarget: boolean; expired: boolean; hitObstacle?: boolean } {
  missile.life -= dt;
  missile.age = (missile.age ?? 0) + dt;
  if (missile.life <= 0) return { hitTarget: false, expired: true };

  const isRadar = missile.guidance === 'radar';
  const atm = computeIsaAtmosphere(Math.max(0, missile.pos.y));

  // Match countermeasure type to missile seeker head!
  if (!missile.decoyed) {
    for (const f of flares) {
      if (f.fromPlayer === missile.fromPlayer) continue;
      const decoyKind = f.kind ?? 'flare';
      if (isRadar && decoyKind !== 'chaff') continue;
      if (!isRadar && decoyKind !== 'flare') continue;
      const d = Math.hypot(
        f.pos.x - missile.pos.x,
        f.pos.y - missile.pos.y,
        f.pos.z - missile.pos.z,
      );
      const decoyRadius = missile.fromPlayer
        ? (isRadar ? 260 : 220)
        : (isRadar ? 460 : 420);
      if (d < decoyRadius) {
        missile.decoyed = true;
        missile.decoyTarget = { ...f.pos };
        break;
      }
    }
  }

  const steerGoal = missile.decoyed ? missile.decoyTarget : targetPos;
  const steerVel: Vec3 = missile.decoyed ? { x: 0, y: -8, z: 0 } : (targetVel ?? { x: 0, y: 0, z: 0 });
  const curSpd = Math.hypot(missile.vel.x, missile.vel.y, missile.vel.z) || missile.speed;

  // Dynamic-pressure-scaled maneuver envelope (player R-73/R-77 stay razor-sharp; hostile missiles stay dodgeable at 10.5G)
  const qNorm = clamp((0.5 * atm.densityKgM3 * curSpd * curSpd) / 55000, 0.28, 1.35);
  const boostEnd = isRadar ? 3.2 : 2.6;
  const sustainEnd = isRadar ? 8.0 : 4.2;
  const motorBurning = missile.age <= sustainEnd;
  const baseMaxG = missile.fromPlayer ? (isRadar ? 35 : 40) : 10.5;
  const tvcFloor = missile.fromPlayer ? (!isRadar && motorBurning ? 16 : 6) : 4.5;
  const maxLateralG = Math.max(tvcFloor, baseMaxG * Math.min(1.0, qNorm));

  let lateralG = 0;
  if (steerGoal) {
    const proNav = computeProNavVelocity({
      missilePos: missile.pos,
      missileVel: missile.vel,
      targetPos: steerGoal,
      targetVel: steerVel,
      navGain: missile.fromPlayer ? (isRadar ? 4.2 : 3.9) : 3.1,
      maxLateralAccelMs2: maxLateralG * GRAVITY_MS2,
      dt,
    });
    missile.vel = proNav.vel;
    lateralG = proNav.lateralG;
  }

  // Real Boost -> Sustain -> Coast rocket motor acceleration + ISA aerodynamic & induced turn drag + gravity
  let motorAccel = 0;
  if (missile.age <= boostEnd) {
    motorAccel = missile.fromPlayer ? (isRadar ? 360 : 290) : 145;
  } else if (missile.age <= sustainEnd) {
    motorAccel = missile.fromPlayer ? (isRadar ? 115 : 55) : 28;
  }

  const spdNow = Math.hypot(missile.vel.x, missile.vel.y, missile.vel.z) || 1;
  const ux = missile.vel.x / spdNow;
  const uy = missile.vel.y / spdNow;
  const uz = missile.vel.z / spdNow;

  // Slender missile drag (CD0 ~ 0.00018/m scaled by density + induced drag from hard G pulls)
  const aeroDragAccel = 0.00016 * atm.densityRatio * spdNow * spdNow;
  const inducedTurnBleed = lateralG * 1.45;
  const gravityAlong = -GRAVITY_MS2 * uy;
  const maxSpd = missile.fromPlayer ? (isRadar ? 1120 : 820) : 460;

  const nextSpd = clamp(
    spdNow + (motorAccel - aeroDragAccel - inducedTurnBleed + gravityAlong) * dt,
    130,
    maxSpd,
  );
  missile.speed = nextSpd;
  missile.vel.x = ux * nextSpd;
  missile.vel.y = uy * nextSpd;
  missile.vel.z = uz * nextSpd;

  missile.pos.x += missile.vel.x * dt;
  missile.pos.y += missile.vel.y * dt;
  missile.pos.z += missile.vel.z * dt;

  // Ground/water/skyscraper impact check
  if (
    missile.pos.y <= getTheaterTerrainHeight(missile.pos.x, missile.pos.z, theater) + 2 ||
    checkPointObstacleHit(missile.pos.x, missile.pos.y, missile.pos.z, theater, 2.5).hit
  ) {
    return { hitTarget: false, expired: true, hitObstacle: true };
  }

  // Proximity fuze detonation check against intended target
  if (!missile.decoyed && targetPos) {
    const dist = Math.hypot(
      targetPos.x - missile.pos.x,
      targetPos.y - missile.pos.y,
      targetPos.z - missile.pos.z,
    );
    const fuzeRadius = missile.fromPlayer ? (isRadar ? 44 : 38) : 16;
    if (dist <= fuzeRadius) {
      return { hitTarget: true, expired: true };
    }
  }

  return { hitTarget: false, expired: false };
}
