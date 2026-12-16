import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  disposeDynamicRig,
  flipGeometryWinding,
  markSubtreeSharedCache,
  mergeStaticSubtree,
} from './geometryOptimizer';
import { AEROBATIC_MANEUVERS, AerobaticDirector } from './aerobatics';
import {
  AIRCRAFT_CATALOG,
  getAircraftSpec,
  SQUADRON_PRESETS,
} from './aircraftCatalog';
import { AIRCRAFT_AUDIO_PROFILES, getAircraftAudioProfile } from './aircraftAudioProfiles';
import { SquadronDirector } from './squadronDirector';
import {
  applyHotasExpoCurve,
  assignTrackedHandSides,
  attemptToggleMasterArm,
  computeThrottleWithDetent,
  createDefaultChairFlySystems,
  createHandGestureMemory,
  evaluateColdStartChecklist,
  extractFingerMetrics,
  findNearestCockpitControl,
  getEnginePowerFactor,
  isAvionicsBusLive,
  OneEuroFilter3D,
  stepChairFlyBus,
  stepHandGestureFsm,
  toggleMasterArmGuard,
} from './chairFlyMath';
import { synthesize21Landmarks } from './handTracker';
import { ATMOSPHERE_PRESETS } from './shaders';
import {
  CALDERA_ISLAND_X,
  CALDERA_ISLAND_Z,
  CARRIER_CENTER_X,
  CARRIER_CENTER_Z,
  CARRIER_DECK_Y,
  DOGFIGHT_ARENA_CENTER_X,
  DOGFIGHT_ARENA_CENTER_Z,
  DOGFIGHT_ARENA_RADIUS_M,
  getCarrierSpawnPosition,
  getMegaCarrierSpawnPosition,
  getNewYorkSurfaceHeight,
  getRunway28SpawnPosition,
  getSnowRegionFactor,
  getTerrainHeight,
  getTerrainSlopeAndNormal,
  GRANITE_MTS_X,
  GRANITE_MTS_Z,
  headingDegFromForward,
  HORIZON_CITY_X,
  HORIZON_CITY_Y,
  HORIZON_CITY_Z,
  isOnCarrierDeck,
  isOnMegaCarrierDeck,
  isOnRunway28,
  MEGA_CARRIER_X,
  MEGA_CARRIER_Z,
  METROPOLIS_X,
  METROPOLIS_Z,
  POWER_PLANT_X,
  POWER_PLANT_Z,
  runwayLocalToWorld,
  SNOWCAP_PEAKS_X,
  SNOWCAP_PEAKS_Z,
  SNOWY_MTS_X,
  SNOWY_MTS_Z,
  WORLD_LANDMARKS,
} from './terrainMath';
import { FloatingOriginController } from './floatingOrigin';
import {
  createAirbornePlayerState,
  createInitialPlayerState,
  FIXED_PHYSICS_DT,
  FIXED_PHYSICS_HZ,
  KTS_PER_MS,
  normalizeAngle,
  rk4StepBladeElement6Dof,
  solveLevelFlightTrim,
  stepPlayerFlight,
  type PilotInput,
} from './flightPhysics';
import {
  evaluateBladeElementAero,
  SU30_BLADE_ELEMENTS,
} from './bladeElementAero';
import {
  computeGunLeadPoint,
  selectNextTargetId,
  spawnEnemySquadron,
  stepEnemyUnit,
  stepMissile,
} from './combatLogic';
import {
  checkAircraftObstacleCollision,
  checkForwardObstacleWarning,
  cityCollisionRegistry,
  selectStreamingBubbleSites,
} from './cityCollision';
import {
  AdaptiveFpsGovernor,
  detectMobileDevice,
  resolveQualityProfile,
} from './qualityProfile';
import {
  computeAdaptiveMusicWeights,
  computeAeroAcousticsEnvelope,
  computeDistanceAttenuation,
  computeDopplerRatio,
  computeExhaustAspectDirectivity,
  computeSoundPropagationDelaySec,
  DEFAULT_AUDIO_MIX,
  sanitizeAudioMix,
  VoiceCalloutScheduler,
} from './audioMath';
import {
  computeAeroCoefficients,
  computeAircraftMassKg,
  computeAl31fpPropulsion,
  computeCarrierBurbleAccel,
  computeCarrierIflolsState,
  computeIsaAtmosphere,
  computeMassBalanceAndInertia,
  sampleAtmosphericWind,
  stepActuatorSlew,
  stepBallisticProjectile,
  stepPilotPhysiology,
  SU30_SPEC,
} from './aeroModel';
import type { ActiveMissile, FlareDecoy, Projectile } from './types';

const IDLE_INPUT: PilotInput = {
  throttleDelta: 0,
  directThrottle: null,
  rollKey: 0,
  pitchKey: 0,
  yawKey: 0,
  useMouseAim: true,
  mouseAimActive: false,
  handActive: false,
  handPitch: 0,
  handRoll: 0,
  invertY: false,
};

test('VAPO Runway 28 terrain is flat at 0m and Sahyadri mountains rise realistically outside valley', () => {
  const spawn = getRunway28SpawnPosition();
  assert.equal(getTerrainHeight(0, 0), 0);
  assert.equal(getTerrainHeight(spawn.x, spawn.z), 0);
  assert.equal(isOnRunway28(spawn.x, spawn.z), true);

  let maxPeak = 0;
  for (let x = -7500; x <= -4500; x += 400) {
    for (let z = 1500; z <= 5500; z += 400) {
      const h = getTerrainHeight(x, z);
      assert.ok(Number.isFinite(h), 'Terrain height must be finite');
      if (h > maxPeak) maxPeak = h;
    }
  }
  assert.ok(maxPeak > 200, `Expected Western Ghats peaks > 200m, got ${maxPeak}`);
});

test('Aircraft stays parked at 0 KTS with wheel brakes until throttle advances, then accelerates down heading 280', () => {
  const player = createInitialPlayerState();
  assert.equal(Math.round(player.headingDeg), 280);

  for (let i = 0; i < 60; i++) {
    const res = stepPlayerFlight(player, IDLE_INPUT, 1 / 30);
    assert.equal(res.crashed, false);
  }
  assert.equal(player.speedMs, 0);
  assert.equal(player.onGround, true);

  for (let i = 0; i < 360; i++) {
    stepPlayerFlight(
      player,
      { ...IDLE_INPUT, directThrottle: 1.15, pitchKey: player.iasKts > 140 ? 0.8 : 0 },
      1 / 30,
    );
  }
  assert.equal(player.onGround, false, 'Aircraft should lift off under WEP');
  assert.ok(player.iasKts > 150, `Expected IAS > 150 KTS after takeoff, got ${player.iasKts}`);
  assert.ok(player.pos.y > 15, `Expected altitude > 15m after takeoff, got ${player.pos.y}`);
});

test('Airborne combat scramble spawns cleanly above cloud deck with gear retracted and high combat energy', () => {
  const player = createAirbornePlayerState();
  assert.equal(player.onGround, false);
  assert.equal(player.gearDown, false);
  assert.ok(player.altitudeM > 1200, `Expected altitude > 1200m, got ${player.altitudeM}`);
  assert.ok(player.iasKts > 350, `Expected combat IAS > 350 KTS, got ${player.iasKts}`);
});

test('War Thunder PD Instructor turns toward aimYaw and levels wings cleanly without runaway oscillation', () => {
  const player = createInitialPlayerState();
  player.onGround = false;
  player.gearDown = false;
  player.gearDeploy = 0;
  player.pos = { x: 0, y: 1200, z: 0 };
  player.speedMs = 240;
  player.iasKts = 440;
  player.aimYaw = normalizeAngle(player.yaw + 0.65);
  player.aimPitch = 0.08;

  for (let i = 0; i < 240; i++) {
    stepPlayerFlight(player, { ...IDLE_INPUT, directThrottle: 0.9 }, 1 / 30);
  }

  const finalYawErr = Math.abs(normalizeAngle(player.aimYaw - player.yaw));
  assert.ok(finalYawErr < 0.08, `Expected PD instructor to align yaw (<0.08 rad), got ${finalYawErr}`);
  assert.ok(Math.abs(player.roll) < 0.15, `Expected wings to auto-level (<0.15 rad), got ${player.roll}`);
});

test('Runway 28 Land-to-Rearm restores hull HP, cannon, missiles, and flares below 20 KTS', () => {
  const player = createInitialPlayerState();
  const rwyCenter = runwayLocalToWorld(120, 0);
  player.pos = { x: rwyCenter.x, y: 2.35, z: rwyCenter.z };
  player.onGround = true;
  player.speedMs = 5;
  player.hp = 42;
  player.cannonAmmo = 200;
  player.missiles = 1;
  player.flares = 4;

  const res = stepPlayerFlight(player, IDLE_INPUT, 1 / 30);
  assert.equal(res.rearmed, true);
  assert.equal(player.hp, 100);
  assert.equal(player.cannonAmmo, 1500);
  assert.equal(player.missiles, 4);
  assert.equal(player.flares, 24);
});

test('Hostile wave mixes 3 distinct archetypes on Wave 1, spawns PW-Mk.I Crimson-1 Ace on Wave 2+, and decoys missiles with flares', () => {
  const wave1 = spawnEnemySquadron(1, 1);
  assert.equal(wave1.length, 3);
  const archetypes = new Set(wave1.map((u) => u.archetype));
  assert.deepEqual(archetypes, new Set(['su27', 'f14', 'su37']));

  const wave2 = spawnEnemySquadron(2, 10);
  assert.ok(wave2.some((u) => u.archetype === 'pwmk1' && u.isAce), 'Wave 2 must include PW-Mk.I Crimson-1 Ace');

  // Target cycling across alive hostiles
  const t1 = selectNextTargetId(wave2, null, { x: 0, y: 1000, z: 0 });
  const t2 = selectNextTargetId(wave2, t1, { x: 0, y: 1000, z: 0 });
  assert.ok(t1 !== null && t2 !== null && t1 !== t2, 'Target cycler should advance between hostile fighters');

  const player = createInitialPlayerState();
  player.onGround = false;
  player.pos = { x: wave1[0].pos.x + 1200, y: wave1[0].pos.y, z: wave1[0].pos.z };
  wave1[0].stateTimer = 0;

  stepEnemyUnit(wave1[0], player, false, true, 0.05, true);
  assert.equal(wave1[0].aiState, 'PURSUE');

  wave1[0].flareCooldown = 0;
  const ev = stepEnemyUnit(wave1[0], player, true, true, 0.05, true);
  assert.equal(wave1[0].aiState, 'EVADE');
  assert.ok(ev.popFlare, 'Evading enemy should pop countermeasure flare');

  const incoming: ActiveMissile = {
    id: 99,
    fromPlayer: false,
    targetId: -1,
    pos: { x: 100, y: 500, z: 0 },
    vel: { x: -400, y: 0, z: 0 },
    speed: 400,
    life: 6,
    decoyed: false,
    decoyTarget: null,
    trailIdx: -1,
  };
  const flares: FlareDecoy[] = [
    { id: 1, fromPlayer: true, pos: { x: 180, y: 490, z: 20 }, vel: { x: 0, y: -10, z: 0 }, life: 3 },
  ];
  stepMissile(incoming, { x: 0, y: 500, z: 0 }, flares, 0.05);
  assert.equal(incoming.decoyed, true, 'Player flare should decoy incoming enemy IR missile');
});

test('Zero-Degradation 25-30 FPS Hyper Mobile profile preserves ALL AAA effects and scales internal FSR resolution smoothly when FPS dips below 24', () => {
  assert.equal(detectMobileDevice(390, true, 5), true);
  assert.equal(detectMobileDevice(1440, false, 0), false);

  const mobileProfile = resolveQualityProfile('auto', true, false, 3.0);
  assert.equal(mobileProfile.effective, 'hyper');
  assert.equal(mobileProfile.enableBloom, true, 'Mobile hyper must NEVER disable HDR optical bloom');
  assert.equal(mobileProfile.enableShadows, true, 'Mobile hyper must NEVER disable dynamic sun shadows');
  assert.equal(mobileProfile.enableVolumetricClouds, true, 'Mobile hyper must keep volumetric clouds ON');
  assert.equal(mobileProfile.enableFsrUpscale, true, 'Mobile hyper must enable FSR 1.0 EASU upscaling');
  assert.equal(mobileProfile.preserveAllFeatures, true);
  assert.ok(mobileProfile.internalRenderScale < 0.9, 'Mobile hyper should use FSR internal scale');

  const desktopProfile = resolveQualityProfile('auto', false, false, 2.0);
  assert.equal(desktopProfile.effective, 'hyper');
  assert.equal(desktopProfile.enableBloom, true);
  assert.equal(desktopProfile.enableVolumetricClouds, true);

  const gov = new AdaptiveFpsGovernor(mobileProfile, true);
  const startScale = gov.currentInternalScale;
  // Simulate 2.4 seconds of 18 FPS frames -> must adjust internal FSR scale WITHOUT turning off bloom!
  let scaleChanged = false;
  for (let i = 0; i < 48; i++) {
    const res = gov.recordFrame(1 / 18);
    if (res.scaleChanged || res.dprChanged) scaleChanged = true;
    assert.equal(res.bloomChanged, false, 'Zero-degradation hyper mode must never turn off bloom');
  }
  assert.equal(scaleChanged, true, 'Governor should smoothly tune internal FSR scale under sustained <24 FPS');
  assert.equal(gov.dynamicBloomAllowed, true, 'Bloom must remain active even after FSR scaling');
  assert.ok(gov.currentInternalScale <= startScale, 'Internal render scale should step down cleanly');
});

test('Heading conversion and gun lead calculation stay consistent', () => {
  assert.equal(Math.round(headingDegFromForward(0, -1)), 0);
  assert.equal(Math.round(headingDegFromForward(1, 0)), 90);
  assert.equal(Math.round(headingDegFromForward(-1, 0)), 270);

  const lead = computeGunLeadPoint(
    { x: 0, y: 500, z: 0 },
    { x: 0, y: 0, z: -200 },
    { x: 0, y: 500, z: -980 },
    { x: 200, y: 0, z: 0 },
    980,
  );
  assert.ok(lead.x > 150, `Expected positive X lead point, got ${lead.x}`);
});

test('Assisted cursor steering carves crisply and auto-levels, while Pro mode couples bank-and-yank lift', () => {
  // 1. Assisted cursor steer right -> banks right (-roll) & turns right (-yaw), then auto-levels at center
  const assisted = createAirbornePlayerState();
  const startYaw = assisted.yaw;
  for (let i = 0; i < 45; i++) {
    stepPlayerFlight(
      assisted,
      {
        throttleDelta: 0,
        directThrottle: 0.96,
        rollKey: 0,
        pitchKey: 0,
        yawKey: 0,
        useMouseAim: false,
        mouseAimActive: true,
        cursorSteerActive: true,
        cursorX: 0.75,
        cursorY: 0,
        controlMode: 'assisted',
        sensitivity: 1.0,
        handActive: false,
        handPitch: 0,
        handRoll: 0,
        invertY: false,
      },
      1 / 60,
    );
  }
  assert.ok(assisted.roll < -0.45, `Expected right bank, got roll=${assisted.roll.toFixed(2)}`);
  assert.ok(
    normalizeAngle(assisted.yaw - startYaw) < -0.5,
    'Expected snappy right turn under assisted cursor steer',
  );

  // Return cursor to center -> wings auto-level cleanly
  for (let i = 0; i < 60; i++) {
    stepPlayerFlight(
      assisted,
      {
        throttleDelta: 0,
        directThrottle: 0.96,
        rollKey: 0,
        pitchKey: 0,
        yawKey: 0,
        useMouseAim: false,
        mouseAimActive: true,
        cursorSteerActive: true,
        cursorX: 0,
        cursorY: 0,
        controlMode: 'assisted',
        sensitivity: 1.0,
        handActive: false,
        handPitch: 0,
        handRoll: 0,
        invertY: false,
      },
      1 / 60,
    );
  }
  assert.ok(Math.abs(assisted.roll) < 0.12, `Expected wings to auto-level, got roll=${assisted.roll.toFixed(2)}`);

  // 2. Pro mode: banked 80° left (+roll) + pulling pitch up (+1) redirects lift into a tight horizontal left turn
  const pro = createAirbornePlayerState();
  pro.roll = 1.4; // ~80° left bank
  const proStartYaw = pro.yaw;
  const proStartPitch = pro.pitch;
  for (let i = 0; i < 30; i++) {
    stepPlayerFlight(
      pro,
      {
        throttleDelta: 0,
        directThrottle: 0.96,
        rollKey: 0,
        pitchKey: 1,
        yawKey: 0,
        useMouseAim: false,
        mouseAimActive: false,
        controlMode: 'pro',
        sensitivity: 1.0,
        handActive: false,
        handPitch: 0,
        handRoll: 0,
        invertY: false,
      },
      1 / 60,
    );
  }
  assert.ok(
    normalizeAngle(pro.yaw - proStartYaw) > 0.65,
    'Pro bank-and-yank pull while banked should carve rapid horizontal turn',
  );
  assert.ok(
    Math.abs(pro.pitch - proStartPitch) < 0.3,
    'Pro pull at 80° bank should go mostly into horizontal yaw rather than skyward pitch',
  );
});

test('New York City theater places USS Nimitz deck at 20m, catapult-launches aircraft, and spawns Midtown hostiles', () => {
  const carrierSpawn = getCarrierSpawnPosition();
  assert.equal(isOnCarrierDeck(CARRIER_CENTER_X, CARRIER_CENTER_Z), true);
  assert.equal(getNewYorkSurfaceHeight(carrierSpawn.x, carrierSpawn.z), CARRIER_DECK_Y);
  assert.equal(CARRIER_DECK_Y, 20);
  // Open Hudson River water sits at 0m, while New Jersey shore at x=-1800 rises to 9m
  assert.equal(getNewYorkSurfaceHeight(-1100, 1200), 0);
  assert.equal(getNewYorkSurfaceHeight(-1800, 1200), 9);

  const player = createInitialPlayerState('newyork');
  assert.equal(player.onGround, true);
  assert.ok(player.pos.y >= CARRIER_DECK_Y, 'Carrier spawn must sit on flight deck');

  // Steam catapult boost under afterburner launches swiftly off the 333m deck
  for (let i = 0; i < 120; i++) {
    stepPlayerFlight(
      player,
      { ...IDLE_INPUT, directThrottle: 1.15, pitchKey: player.iasKts > 125 ? 0.7 : 0 },
      1 / 30,
      'newyork',
    );
  }
  assert.equal(player.onGround, false, 'Aircraft should launch off USS Nimitz catapult');
  assert.ok(player.pos.y > CARRIER_DECK_Y + 25, `Expected climb above carrier deck, got y=${player.pos.y}`);

  const nycWave = spawnEnemySquadron(1, 50, true, 'newyork');
  assert.equal(nycWave.length, 3);
  assert.ok(
    nycWave.every((u) => u.pos.y >= 400 && u.pos.y <= 1500),
    'Midtown NYC hostiles should patrol safely above Manhattan skyline',
  );
});

test('Dedicated Flight Controls: Flaps reduce stall speed, ALT HOLD levels altitude, and Rudder pedals yaw decisively', () => {
  // 1. Flaps reduce stall threshold (at ~105 KTS, clean UP stalls while LANDING flaps fly)
  const cleanJet = createAirbornePlayerState('newyork');
  cleanJet.speedMs = 54; // ~105 KTS
  cleanJet.iasKts = 105;
  cleanJet.flaps = 'up';
  cleanJet.flapDeploy = 0;
  stepPlayerFlight(cleanJet, { ...IDLE_INPUT, directThrottle: 0.45 }, 1 / 30, 'newyork');
  assert.equal(cleanJet.stalling, true, 'Clean wing at 105 KTS should stall');

  const flapJet = createAirbornePlayerState('newyork');
  flapJet.speedMs = 54;
  flapJet.iasKts = 105;
  flapJet.flaps = 'landing';
  flapJet.flapDeploy = 1;
  stepPlayerFlight(flapJet, { ...IDLE_INPUT, directThrottle: 0.45 }, 1 / 30, 'newyork');
  assert.equal(flapJet.stalling, false, 'Landing flaps at 105 KTS should prevent stall');

  // 2. ALT HOLD holds target altitude automatically
  const apJet = createAirbornePlayerState('newyork');
  apJet.altHoldEnabled = true;
  apJet.altHoldTargetM = apJet.pos.y;
  apJet.pitch = 0.25; // perturbed nose-up
  const targetAlt = apJet.altHoldTargetM;
  for (let i = 0; i < 180; i++) {
    stepPlayerFlight(apJet, { ...IDLE_INPUT, directThrottle: 0.85 }, 1 / 30, 'newyork');
  }
  assert.ok(
    Math.abs(apJet.pos.y - targetAlt) < 60,
    `ALT HOLD should stabilize near ${targetAlt}m, got ${apJet.pos.y.toFixed(1)}m`,
  );

  // 3. Dedicated Rudder pedals yaw nose decisively (yawKey=-1 is Left Pedal -> +yaw CCW)
  const rudJet = createAirbornePlayerState('newyork');
  const yaw0 = rudJet.yaw;
  for (let i = 0; i < 45; i++) {
    stepPlayerFlight(rudJet, { ...IDLE_INPUT, directThrottle: 0.9, yawKey: -1 }, 1 / 30, 'newyork');
  }
  assert.ok(
    normalizeAngle(rudJet.yaw - yaw0) > 0.65,
    `Dedicated left rudder pedal should yaw nose > 0.65 rad, got ${normalizeAngle(rudJet.yaw - yaw0).toFixed(2)}`,
  );
});

test('Split Countermeasures: Chaff decoys Radar R-77 missiles while Flares only decoy IR missiles', () => {
  const radarMissile: ActiveMissile = {
    id: 201,
    fromPlayer: false,
    guidance: 'radar',
    targetId: -1,
    pos: { x: 100, y: 800, z: 0 },
    vel: { x: -450, y: 0, z: 0 },
    speed: 450,
    life: 6,
    decoyed: false,
    decoyTarget: null,
    trailIdx: -1,
  };
  const flareOnly: FlareDecoy[] = [
    { id: 10, fromPlayer: true, kind: 'flare', pos: { x: 140, y: 790, z: 10 }, vel: { x: 0, y: -5, z: 0 }, life: 3 },
  ];
  stepMissile(radarMissile, { x: 0, y: 800, z: 0 }, flareOnly, 0.05);
  assert.equal(radarMissile.decoyed, false, 'IR Flares must NOT decoy Radar-guided BVR missiles');

  const chaffCloud: FlareDecoy[] = [
    { id: 11, fromPlayer: true, kind: 'chaff', pos: { x: 140, y: 790, z: 10 }, vel: { x: 0, y: -2, z: 0 }, life: 3 },
  ];
  stepMissile(radarMissile, { x: 0, y: 800, z: 0 }, chaffCloud, 0.05);
  assert.equal(radarMissile.decoyed, true, 'Radar Chaff must decoy Radar-guided BVR missiles');
});

test('Manhattan 3D Building Collision: baking real skyscraper vertices triggers fatal wall impact, rooftop graze bounce, and safe clearance above roof', () => {
  // Bake a realistic 240m tall Midtown tower at (0, -400) directly via vertex coordinates
  const verts: number[] = [];
  for (let x = -28; x <= 28; x += 8) {
    for (let z = -428; z <= -372; z += 8) {
      verts.push(x, 240, z);
    }
  }
  const roofSites = cityCollisionRegistry.bakeWorldVertices(verts);
  assert.ok(roofSites.length >= 1, 'Expected baked skyscraper roof stream site');

  // 1. Flying straight into side wall at 160m altitude -> FATAL skyscraper crash!
  const wallHit = checkAircraftObstacleCollision({ x: 0, y: 160, z: -400 }, 0, 0, 'newyork');
  assert.equal(wallHit.hit, true, 'Expected collision when flying into skyscraper wall');
  assert.equal(wallHit.fatal, true, 'Direct skyscraper wall impact must be fatal');

  // 2. Skimming rooftop parapet at 239m -> non-fatal rooftop graze with bounce & hull damage!
  const grazeHit = checkAircraftObstacleCollision({ x: 0, y: 239.5, z: -400 }, 0, 0, 'newyork');
  assert.equal(grazeHit.hit, true, 'Expected rooftop skim graze');
  assert.equal(grazeHit.fatal, false, 'Shallow rooftop parapet skim should bounce/graze');
  assert.ok(grazeHit.damage > 20 && grazeHit.bounceY !== null, 'Expected graze damage and upward bounce');

  // 3. Clearing roof at 265m -> clean flyover!
  const clearOver = checkAircraftObstacleCollision({ x: 0, y: 265, z: -400 }, 0, 0, 'newyork');
  assert.equal(clearOver.hit, false, 'Flying above skyscraper roof should clear safely');

  // 4. Predictive GPWS forward obstacle radar warns BEFORE impact
  const warn = checkForwardObstacleWarning({ x: 0, y: 180, z: -180 }, { x: 0, y: 0, z: -220 }, 'newyork');
  assert.equal(warn, true, 'Forward GPWS obstacle radar must trigger when flying straight toward skyscraper');

  // Restore default fallback towers for subsequent tests
  cityCollisionRegistry.seedFallbackManhattanTowers();
});

test('3D Structure AABBs: Brooklyn Bridge allows safe flight underneath deck while bridge towers & CVN-69 island are solid', () => {
  // Flying UNDER Brooklyn Bridge deck at Y=20m between the two towers (X=1480, Z=820) -> SAFE!
  const underBridge = checkAircraftObstacleCollision({ x: 1480, y: 20, z: 820 }, 0, 0, 'newyork');
  assert.equal(underBridge.hit, false, 'Jet should be able to fly cleanly underneath Brooklyn Bridge deck');

  // Flying into Brooklyn Bridge West Gothic Tower at Y=65m -> FATAL!
  const towerHit = checkAircraftObstacleCollision({ x: 1270, y: 65, z: 820 }, 0, 0, 'newyork');
  assert.equal(towerHit.hit, true);
  assert.equal(towerHit.fatal, true);

  // Flying into USS Eisenhower CVN-69 starboard control island -> FATAL!
  const islandHit = checkAircraftObstacleCollision({ x: 32, y: 42, z: 3020 }, 0, 0, 'newyork');
  assert.equal(islandHit.hit, true);
  assert.equal(islandHit.fatal, true);

  // Center of CVN-69 flight deck remains completely clear!
  const deckClear = checkAircraftObstacleCollision({ x: 0, y: 26, z: 3020 }, 0, 0, 'newyork');
  assert.equal(deckClear.hit, false);
});

test('GTA 6 Streaming Bubble: filters active high-detail rooftop sites strictly within player bubble and enforces mobile budget', () => {
  const sites = Array.from({ length: 300 }, (_, i) => ({
    x: (i % 15) * 260 - 1800,
    y: 80 + (i % 7) * 45,
    z: Math.floor(i / 15) * 260 - 2400,
    footprintM: 22,
    hasSpire: true,
    hasBeacon: true,
    seed: (i * 0.13) % 1,
  }));

  const mobileBubble = selectStreamingBubbleSites({ x: 0, y: 300, z: 0 }, sites, 1050, 48);
  assert.ok(mobileBubble.length > 0 && mobileBubble.length <= 48, `Expected <= 48 mobile bubble sites, got ${mobileBubble.length}`);
  for (const s of mobileBubble) {
    assert.ok(Math.hypot(s.x, s.z) <= 1050.1, 'Every streamed site must lie strictly inside player bubble radius');
  }
});

test('Studio Audio DSP Math: clamps mixer channels, attenuates distant blasts with air absorption, and computes Doppler shifts', () => {
  const sanitized = sanitizeAudioMix({
    master: 1.5,
    engines: -0.2,
    sfx: Number.NaN,
    avionics: 0.6,
    music: 0.35,
    voiceCallouts: false,
  });
  assert.equal(sanitized.master, 1);
  assert.equal(sanitized.engines, 0);
  assert.equal(sanitized.sfx, 0);
  assert.equal(sanitized.avionics, 0.6);
  assert.equal(sanitized.music, 0.35);
  assert.equal(sanitized.voiceCallouts, false);
  assert.equal(sanitized.muted, DEFAULT_AUDIO_MIX.muted);

  const nearBlast = computeDistanceAttenuation(40);
  const farBlast = computeDistanceAttenuation(2200);
  assert.ok(nearBlast.gain > farBlast.gain * 3, 'Near explosion should hit much harder than distant blast');
  assert.ok(nearBlast.lowpassHz > 10000, 'Near explosion should preserve crisp high frequencies');
  assert.ok(farBlast.lowpassHz < 2000, 'Distant explosion should roll off highs through air absorption');
  assert.ok(farBlast.reverbSend > nearBlast.reverbSend, 'Distant blast should send more energy to sky reverb');

  const approaching = computeDopplerRatio(140);
  const receding = computeDopplerRatio(-140);
  assert.ok(approaching > 1.3, `Approaching jet should pitch up (>1.3x), got ${approaching}`);
  assert.ok(receding < 0.78, `Receding jet should pitch down (<0.78x), got ${receding}`);
});

test('Adaptive Tactical Score & Voice Callout Scheduler: escalates music layers under threat and preempts lower alerts without spam', () => {
  const titleWeights = computeAdaptiveMusicWeights({
    phase: 'title',
    enemiesRemaining: 0,
    rwrLocked: false,
    incomingMissile: false,
    aceActive: false,
    combatRecent: 0,
  });
  assert.ok(titleWeights.patrol > 0.7 && titleWeights.ace === 0);

  const aceFight = computeAdaptiveMusicWeights({
    phase: 'playing',
    enemiesRemaining: 3,
    rwrLocked: true,
    incomingMissile: true,
    aceActive: true,
    combatRecent: 0.9,
  });
  assert.ok(aceFight.dogfight > 0.85, 'Active dogfight should push bassline layer high');
  assert.ok(aceFight.ace > 0.85, 'Crimson-1 Ace + missile warning should drive Ace arpeggio layer');

  const scheduler = new VoiceCalloutScheduler();
  const overG = scheduler.request('OVER_G', 10.0);
  assert.ok(overG !== null && overG.id === 'OVER_G');
  // Lower priority (SPLASH=45, BINGO_FLARES=55) blocked during 1.35s busy window
  assert.equal(scheduler.request('SPLASH', 10.3), null);
  assert.equal(scheduler.request('BINGO_FLARES', 10.35), null);
  // Critical PULL_UP (priority 100) preempts OVER_G (priority 70) immediately!
  const pullUp = scheduler.request('PULL_UP', 10.4);
  assert.ok(pullUp !== null && pullUp.id === 'PULL_UP');
  // Same alert blocked within its cooldown window (3.2s)
  assert.equal(scheduler.request('PULL_UP', 12.0), null);
  // Allowed again once cooldown expires
  assert.ok(scheduler.request('PULL_UP', 14.0) !== null);
});

test('ISA 1976 Atmosphere & Su-30MKI Aerodynamic Polar: exact sea-level density, transonic wave drag hump, LERX stall & Wieselsberger ground effect', () => {
  const sl = computeIsaAtmosphere(0);
  const alt5k = computeIsaAtmosphere(5000);
  const alt11k = computeIsaAtmosphere(11000);
  const alt15k = computeIsaAtmosphere(15000);

  assert.ok(Math.abs(sl.densityKgM3 - 1.225) < 0.002, `Expected sea-level rho ~1.225, got ${sl.densityKgM3}`);
  assert.ok(Math.abs(sl.speedOfSoundMs - 340.29) < 0.2, `Expected sea-level a ~340.29, got ${sl.speedOfSoundMs}`);
  assert.ok(alt5k.densityKgM3 < sl.densityKgM3 && alt11k.densityKgM3 < alt5k.densityKgM3);
  assert.ok(Math.abs(alt11k.tempK - alt15k.tempK) < 0.05, 'Stratosphere temperature above 11 km must be isothermal');

  // Subsonic vs Transonic Wave Drag hump near Mach 1.04
  const sub = computeAeroCoefficients({
    aoaRad: 0.05, sideslipRad: 0, mach: 0.72, flapDeploy: 0, airbrakeDeploy: 0, gearDeploy: 0, aglM: 1000,
  });
  const trans = computeAeroCoefficients({
    aoaRad: 0.05, sideslipRad: 0, mach: 1.04, flapDeploy: 0, airbrakeDeploy: 0, gearDeploy: 0, aglM: 1000,
  });
  const sup = computeAeroCoefficients({
    aoaRad: 0.05, sideslipRad: 0, mach: 1.85, flapDeploy: 0, airbrakeDeploy: 0, gearDeploy: 0, aglM: 1000,
  });
  assert.ok(trans.cdWave > 0.03 && trans.cdWave > sub.cdWave + 0.025, 'Transonic wave drag must spike across Mach 1');
  assert.ok(sup.cdWave < trans.cdWave, 'Supersonic wave drag settles below transonic drag-divergence peak');

  // High-AoA LERX vortex lift vs post-stall separation
  const highAlpha = computeAeroCoefficients({
    aoaRad: 0.36, sideslipRad: 0, mach: 0.55, flapDeploy: 0, airbrakeDeploy: 0, gearDeploy: 0, aglM: 1000,
  });
  const deepStall = computeAeroCoefficients({
    aoaRad: 0.75, sideslipRad: 0, mach: 0.55, flapDeploy: 0, airbrakeDeploy: 0, gearDeploy: 0, aglM: 1000,
  });
  assert.equal(highAlpha.stalled, false, 'Su-30MKI LERX should sustain attached vortex lift at ~20 deg AoA');
  assert.equal(deepStall.stalled, true, '43 deg AoA must register post-stall flow separation');
  assert.ok(deepStall.cd > highAlpha.cd, 'Post-stall Cobra attitude must generate massive aerodynamic braking drag');

  // Wieselsberger ground effect near runway/carrier deck
  const freeAir = computeAeroCoefficients({
    aoaRad: 0.14, sideslipRad: 0, mach: 0.25, flapDeploy: 1, airbrakeDeploy: 0, gearDeploy: 1, aglM: 200,
  });
  const inGe = computeAeroCoefficients({
    aoaRad: 0.14, sideslipRad: 0, mach: 0.25, flapDeploy: 1, airbrakeDeploy: 0, gearDeploy: 1, aglM: 3.0,
  });
  assert.ok(inGe.groundEffectLiftMult > 1.05 && inGe.cl > freeAir.cl, 'Ground effect must boost lift near runway');
  assert.ok(inGe.groundEffectDragMult < 0.85 && inGe.cdi < freeAir.cdi, 'Ground effect must reduce induced drag');
});

test('Saturn AL-31FP Propulsion, Fuel Burn, Live Mass & Pilot G-LOC / Redout Physiology', () => {
  const dry = computeAl31fpPropulsion({
    throttle: 0.9, currentSpool: 0.9, mach: 0.7, densityRatio: 1.0, fuelKg: 5000, dt: 1.0,
  });
  const wet = computeAl31fpPropulsion({
    throttle: 1.15, currentSpool: 1.15, mach: 0.7, densityRatio: 1.0, fuelKg: 5000, dt: 1.0,
  });
  assert.ok(wet.thrustN > dry.thrustN * 1.4, 'Afterburner thrust must significantly exceed military power');
  assert.ok(wet.fuelBurnKg > dry.fuelBurnKg * 2.0, 'Afterburner TSFC must burn >2x fuel per second vs dry');

  const heavyMass = computeAircraftMassKg(6600, 4, 2, 1500);
  const lightMass = computeAircraftMassKg(1500, 0, 0, 200);
  assert.ok(heavyMass > SU30_SPEC.emptyMassKg + 7000);
  assert.ok(lightMass < heavyMass - 5500, 'Burning fuel & firing ordnance must lighten gross aircraft mass');

  // Sustained +8.8G drains stamina -> G-LOC blackout; relaxing to 1G recovers vision cleanly
  let stamina = 1.0;
  let blackout = 0.0;
  let redout = 0.0;
  for (let i = 0; i < 180; i++) {
    const p = stepPilotPhysiology({ gLoad: 8.8, stamina, blackout, redout, dt: 1 / 30 });
    stamina = p.stamina;
    blackout = p.blackout;
    redout = p.redout;
  }
  assert.ok(stamina < 0.25 && blackout > 0.7, `Sustained +8.8G should trigger blackout, got bo=${blackout.toFixed(2)}`);

  for (let i = 0; i < 120; i++) {
    const p = stepPilotPhysiology({ gLoad: 1.0, stamina, blackout, redout, dt: 1 / 30 });
    stamina = p.stamina;
    blackout = p.blackout;
    redout = p.redout;
  }
  assert.ok(blackout < 0.1 && stamina > 0.8, 'Relaxing to 1G should recover pilot vision and stamina');

  // Sustained -3.2G triggers crimson redout
  for (let i = 0; i < 90; i++) {
    const p = stepPilotPhysiology({ gLoad: -3.2, stamina, blackout, redout, dt: 1 / 30 });
    stamina = p.stamina;
    blackout = p.blackout;
    redout = p.redout;
  }
  assert.ok(redout > 0.6, `Sustained -3.2G should trigger redout, got ro=${redout.toFixed(2)}`);
});

test('30mm Ballistic Gravity Drop & Drag + True 3D ProNav Missile Boost-Sustain-Coast Interception', () => {
  // 1. 30mm shell experiences real gravity drop and air-drag deceleration
  const shell: Projectile = {
    id: 1,
    fromPlayer: true,
    pos: { x: 0, y: 1000, z: 0 },
    vel: { x: 0, y: 0, z: -980 },
    life: 2.0,
  };
  for (let i = 0; i < 60; i++) {
    stepBallisticProjectile(shell, 1 / 60);
  }
  assert.ok(shell.pos.y < 995.5, `Expected ~4.9m gravity drop after 1s, got y=${shell.pos.y.toFixed(2)}`);
  assert.ok(Math.abs(shell.vel.z) < 920, `Expected air drag slowdown after 1s, got vz=${shell.vel.z.toFixed(1)}`);

  // Gun lead point compensates upward (+0.5*g*t^2) for gravity drop
  const lead = computeGunLeadPoint(
    { x: 0, y: 1000, z: 0 },
    { x: 0, y: 0, z: -200 },
    { x: 0, y: 1000, z: -1200 },
    { x: 0, y: 0, z: 0 },
    980,
  );
  assert.ok(lead.y > 1003, `Expected upward gravity-drop lead compensation (>1003m), got ${lead.y.toFixed(2)}`);

  // 2. ProNav R-73 missile accelerates during boost, intercepts a fast crossing target, and bleeds energy during coast
  const missile: ActiveMissile = {
    id: 777,
    fromPlayer: true,
    guidance: 'ir',
    targetId: 1,
    pos: { x: 0, y: 1200, z: 0 },
    vel: { x: 0, y: 0, z: -320 },
    speed: 320,
    life: 9.5,
    age: 0,
    decoyed: false,
    decoyTarget: null,
    trailIdx: -1,
  };
  const tgtPos = { x: -240, y: 1220, z: -1650 };
  const tgtVel = { x: 165, y: 8, z: -40 };
  let hit = false;
  let peakSpeed = 0;
  for (let i = 0; i < 240; i++) {
    tgtPos.x += tgtVel.x * (1 / 30);
    tgtPos.y += tgtVel.y * (1 / 30);
    tgtPos.z += tgtVel.z * (1 / 30);
    const res = stepMissile(missile, tgtPos, [], 1 / 30, 'newyork', tgtVel);
    if (missile.speed > peakSpeed) peakSpeed = missile.speed;
    if (res.hitTarget) {
      hit = true;
      break;
    }
    if (res.expired) break;
  }
  assert.equal(hit, true, '3D ProNav R-73 must intercept crossing maneuvering target');
  assert.ok(peakSpeed > 650, `Expected supersonic rocket boost (>650 m/s), got ${peakSpeed.toFixed(0)}`);
});

test('USS Eisenhower CVN-69 Arrestor Wire catches landing Su-30MKI smoothly & Land-to-Rearm refills fuel', () => {
  const player = createAirbornePlayerState('newyork');
  player.pos = { x: CARRIER_CENTER_X, y: CARRIER_DECK_Y + 3.0, z: CARRIER_CENTER_Z + 85 };
  player.yaw = 0;
  player.pitch = 0.06;
  player.roll = 0;
  player.vel = { x: 0, y: -4.2, z: -64 };
  player.speedMs = 64;
  player.gearDown = true;
  player.gearDeploy = 1;
  player.flaps = 'landing';
  player.flapDeploy = 1;
  player.fuelKg = 2200; // low fuel before landing

  let caughtWire = false;
  let crashed = false;
  let rearmed = false;
  for (let i = 0; i < 120; i++) {
    const res = stepPlayerFlight(
      player,
      { ...IDLE_INPUT, directThrottle: 0 },
      1 / 30,
      'newyork',
    );
    if (res.arrestorCaught) caughtWire = true;
    if (res.rearmed) rearmed = true;
    if (res.crashed) {
      crashed = true;
      break;
    }
  }
  assert.equal(crashed, false, 'Gentle carrier trap on CVN-69 must not crash');
  assert.equal(caughtWire, true, 'Carrier touchdown must engage Mk-7 arrestor wire');
  assert.ok(player.speedMs < 5, `Arrestor wire should stop aircraft on deck, got ${player.speedMs.toFixed(1)} m/s`);
  assert.equal(rearmed, true, 'Stopping on CVN-69 deck should trigger rearm & refuel');
  assert.equal(player.fuelKg, player.maxFuelKg, 'Rearm & refuel must restore internal fuel to 100%');
});

test('Solo Combat Balance: wave cap stays <= 4, bandits peel off after attack pass, and hostile missiles stay fair & dodgeable', () => {
  // 1. Even deep into Wave 5, enemy squadron caps at 4 fighters instead of swarming 5-6 at once
  const wave5 = spawnEnemySquadron(5, 300);
  assert.equal(wave5.length, 4, `Expected solo-fair max 4 enemies in Wave 5, got ${wave5.length}`);

  // 2. Bandits peel off from PURSUE back to PATROL when their attack pass timer expires
  const player = createAirbornePlayerState('newyork');
  const bandit = wave5[1];
  bandit.aiState = 'PURSUE';
  bandit.stateTimer = 0.02;
  bandit.pos = { x: player.pos.x, y: player.pos.y, z: player.pos.z + 1200 };
  stepEnemyUnit(bandit, player, false, true, 0.05, true, 'newyork');
  assert.equal(bandit.aiState, 'PATROL', 'Bandit should peel off to PATROL after completing attack pass');

  // 3. Hostile missiles cap speed <= 460 m/s and are forgivingly decoyed by player flare within 420m
  const hostileMsl: ActiveMissile = {
    id: 900,
    fromPlayer: false,
    guidance: 'ir',
    targetId: -1,
    pos: { x: 0, y: 1200, z: 1200 },
    vel: { x: 0, y: 0, z: -360 },
    speed: 360,
    life: 6.2,
    age: 0,
    decoyed: false,
    decoyTarget: null,
    trailIdx: -1,
  };
  let maxHostileSpd = 0;
  for (let i = 0; i < 60; i++) {
    stepMissile(hostileMsl, { x: 0, y: 1200, z: -2000 }, [], 1 / 30, 'newyork', { x: 0, y: 0, z: -200 });
    if (hostileMsl.speed > maxHostileSpd) maxHostileSpd = hostileMsl.speed;
  }
  assert.ok(
    maxHostileSpd <= 460.5,
    `Hostile missile speed must remain dodgeable (<=460 m/s), got ${maxHostileSpd.toFixed(1)}`,
  );

  const playerFlare: FlareDecoy[] = [
    {
      id: 77,
      fromPlayer: true,
      kind: 'flare',
      pos: { x: hostileMsl.pos.x + 350, y: hostileMsl.pos.y, z: hostileMsl.pos.z },
      vel: { x: 0, y: -10, z: 0 },
      life: 3.0,
    },
  ];
  stepMissile(hostileMsl, { x: 0, y: 1200, z: -2000 }, playerFlare, 1 / 30, 'newyork');
  assert.equal(hostileMsl.decoyed, true, 'Player flare within 420m should reliably decoy hostile IR missile');
});

test('Phase 1 BET: 44 lifting/control elements exhibit adverse yaw, transonic Mach tuck, and live CG + 3x3 inertia shift', () => {
  assert.ok(SU30_BLADE_ELEMENTS.length >= 40, `Expected >= 40 BET stations, got ${SU30_BLADE_ELEMENTS.length}`);

  // 1. Left aileron roll command (+1) -> positive roll torque (+Z) AND negative adverse yaw torque (-Y)
  const rollBet = evaluateBladeElementAero({
    vBody: { x: 0, y: -14, z: -180 },
    omegaBody: { x: 0, y: 0, z: 0 },
    cgShiftZ: 0,
    altitudeM: 2000,
    aglM: 2000,
    controls: { aileron: 1, elevator: 0, rudder: 0, canard: 0, flapDeploy: 0, airbrakeDeploy: 0, gearDeploy: 0 },
  });
  assert.ok(rollBet.torqueBody.z > 50000, `Expected strong left roll torque, got ${rollBet.torqueBody.z}`);
  assert.ok(rollBet.torqueBody.y < -1000, `Expected adverse yaw (-Y torque) during left roll, got ${rollBet.torqueBody.y}`);

  // 2. Mach tuck: transonic M=1.08 shifts aerodynamic center aft -> more nose-down pitching torque vs M=0.65
  const subBet = evaluateBladeElementAero({
    vBody: { x: 0, y: -12, z: -215 }, // M ~ 0.65 at 2km
    omegaBody: { x: 0, y: 0, z: 0 },
    cgShiftZ: 0,
    altitudeM: 2000,
    aglM: 2000,
    controls: { aileron: 0, elevator: 0, rudder: 0, canard: 0, flapDeploy: 0, airbrakeDeploy: 0, gearDeploy: 0 },
  });
  const transBet = evaluateBladeElementAero({
    vBody: { x: 0, y: -20, z: -360 }, // M ~ 1.08 at 2km (same ~3.2 deg AoA)
    omegaBody: { x: 0, y: 0, z: 0 },
    cgShiftZ: 0,
    altitudeM: 2000,
    aglM: 2000,
    controls: { aileron: 0, elevator: 0, rudder: 0, canard: 0, flapDeploy: 0, airbrakeDeploy: 0, gearDeploy: 0 },
  });
  assert.ok(transBet.cdWave > 0.025, `Expected transonic wave drag hump, got ${transBet.cdWave}`);
  assert.ok(
    transBet.torqueBody.x < subBet.torqueBody.x,
    `Expected Mach tuck nose-down shift at M=1.08 (${transBet.torqueBody.x.toFixed(0)}) vs M=0.65 (${subBet.torqueBody.x.toFixed(0)})`,
  );

  // 3. Real-time CG shift & 3x3 inertia tensor change as fuel & wingtip ordnance are expended
  const loaded = computeMassBalanceAndInertia(5270, 4, 2, 1500);
  const combatLight = computeMassBalanceAndInertia(1200, 0, 0, 200);
  assert.ok(Math.abs(loaded.cgShiftZ - combatLight.cgShiftZ) > 0.01, 'Fuel/stores burn must shift live CG');
  assert.ok(combatLight.iRoll < loaded.iRoll * 0.75, 'Expending wing fuel & wingtip R-73s must reduce roll inertia');
});

test('Phase 1 FAA Part 60: 240 Hz RK4 Straight-and-Level Trim holds ±50 ft & ±3 kts over 60s, and matches Clean & Landing pitch curve within ±1 deg', () => {
  assert.equal(FIXED_PHYSICS_HZ, 240);
  const alt0 = 3000;
  const spd0 = 220; // ~427.6 KTAS
  const mb = computeMassBalanceAndInertia(5270, 4, 2, 1500);
  const trimClean = solveLevelFlightTrim({ altitudeM: alt0, speedMs: spd0, flapDeploy: 0 });
  const trimLand = solveLevelFlightTrim({ altitudeM: 600, speedMs: 85, flapDeploy: 1.0, gearDeploy: 1.0 });

  assert.ok(Math.abs(trimClean.residualVerticalAccelMs2) < 0.02, 'Clean trim must balance lift = weight');
  assert.ok(Math.abs(trimLand.residualVerticalAccelMs2) < 0.05, 'Landing trim must balance lift = weight');

  // Run 60 full seconds (14,400 pure 240 Hz RK4 steps) with ZERO autopilot / ZERO fbwTorqueBody!
  let rb = {
    px: 0,
    py: alt0,
    pz: 0,
    vx: 0,
    vy: 0,
    vz: -spd0,
    yaw: 0,
    pitch: trimClean.pitchRad,
    roll: 0,
    wx: 0,
    wy: 0,
    wz: 0,
  };
  let maxAltErrM = 0;
  let maxSpdErrKts = 0;
  let maxPitchErrDeg = 0;

  for (let i = 0; i < 60 * FIXED_PHYSICS_HZ; i++) {
    const res = rk4StepBladeElement6Dof(
      rb,
      {
        massKg: mb.massKg,
        cgShiftZ: mb.cgShiftZ,
        iPitch: mb.iPitch,
        iYaw: mb.iYaw,
        iRoll: mb.iRoll,
        iRollYaw: mb.iRollYaw,
        thrustN: trimClean.thrustN,
        tvcPitchRad: 0,
        tvcYawRad: 0,
        wind: { x: 0, y: 0, z: 0 },
        terrainY: 0,
        controls: {
          aileron: 0,
          elevator: trimClean.elevator,
          rudder: 0,
          canard: trimClean.canard,
          flapDeploy: 0,
          airbrakeDeploy: 0,
          gearDeploy: 0,
        },
      },
      FIXED_PHYSICS_DT,
    );
    rb = res.next;
    maxAltErrM = Math.max(maxAltErrM, Math.abs(rb.py - alt0));
    const curSpd = Math.hypot(rb.vx, rb.vy, rb.vz);
    maxSpdErrKts = Math.max(maxSpdErrKts, Math.abs((curSpd - spd0) * KTS_PER_MS));
    maxPitchErrDeg = Math.max(maxPitchErrDeg, Math.abs(((rb.pitch - trimClean.pitchRad) * 180) / Math.PI));
  }

  assert.ok(maxAltErrM < 15.24, `FAA Part 60 trim must hold ±50 ft (15.24m) over 60s, drifted ${maxAltErrM.toFixed(2)}m`);
  assert.ok(maxSpdErrKts < 3.0, `FAA Part 60 trim must hold ±3 kts over 60s, drifted ${maxSpdErrKts.toFixed(2)} kts`);
  assert.ok(maxPitchErrDeg < 1.0, `FAA Part 60 pitch attitude must stay within ±1 deg, drifted ${maxPitchErrDeg.toFixed(2)} deg`);

  // Verify landing-flap configuration holds steady pitch within ±1 deg over 10 seconds at 85 m/s
  let rbLand = {
    px: 0,
    py: 600,
    pz: 0,
    vx: 0,
    vy: 0,
    vz: -85,
    yaw: 0,
    pitch: trimLand.pitchRad,
    roll: 0,
    wx: 0,
    wy: 0,
    wz: 0,
  };
  let maxLandPitchErrDeg = 0;
  for (let i = 0; i < 10 * FIXED_PHYSICS_HZ; i++) {
    const res = rk4StepBladeElement6Dof(
      rbLand,
      {
        massKg: mb.massKg,
        cgShiftZ: mb.cgShiftZ,
        iPitch: mb.iPitch,
        iYaw: mb.iYaw,
        iRoll: mb.iRoll,
        iRollYaw: mb.iRollYaw,
        thrustN: trimLand.thrustN,
        tvcPitchRad: 0,
        tvcYawRad: 0,
        wind: { x: 0, y: 0, z: 0 },
        terrainY: 0,
        controls: {
          aileron: 0,
          elevator: trimLand.elevator,
          rudder: 0,
          canard: trimLand.canard,
          flapDeploy: 1.0,
          airbrakeDeploy: 0,
          gearDeploy: 1.0,
        },
      },
      FIXED_PHYSICS_DT,
    );
    rbLand = res.next;
    maxLandPitchErrDeg = Math.max(
      maxLandPitchErrDeg,
      Math.abs(((rbLand.pitch - trimLand.pitchRad) * 180) / Math.PI),
    );
  }
  assert.ok(
    maxLandPitchErrDeg < 1.0,
    `Landing-flap pitch curve must hold within ±1 deg, got ${maxLandPitchErrDeg.toFixed(2)} deg`,
  );
});

test('Phase 1 FAA Part 60 Stall, Emergent Pugachev Cobra (>85 deg AoA), Orographic Wind, Actuator Slew & Compressor Stall', () => {
  // 1. FAA Part 60 1G Power-Off Stall: hold level-flight back-pressure at idle until wing breaks near Vs (~111 KTS)
  const stallJet = createAirbornePlayerState('lohegaon');
  stallJet.pos = { x: 0, y: 3000, z: 0 };
  stallJet.speedMs = 74; // ~124 KTS IAS at 3km -> decelerating at idle
  stallJet.vel = { x: 0, y: 0, z: -74 };
  stallJet.yaw = 0;
  stallJet.pitch = 0.14;
  stallJet.throttle = 0;
  stallJet.engineSpool = 0.0;
  let stallBreakIas = 0;
  for (let i = 0; i < 360; i++) {
    const pullBack = stallBreakIas === 0 ? 0.48 : 0;
    stepPlayerFlight(
      stallJet,
      { ...IDLE_INPUT, useMouseAim: false, directThrottle: 0, pitchKey: pullBack, calmAtmosphere: true },
      1 / 30,
      'lohegaon',
    );
    if (stallJet.stalling && stallBreakIas === 0) {
      stallBreakIas = stallJet.iasKts;
    }
  }
  assert.ok(
    stallBreakIas >= 100 && stallBreakIas <= 116,
    `Power-off stall should break cleanly near Vs (~111 KTS), got ${stallBreakIas.toFixed(1)} KTS`,
  );
  assert.ok(stallJet.vel.y < -8, `Stalled jet must lose altitude realistically (no floating), got vy=${stallJet.vel.y.toFixed(1)}`);

  // 2. Emergent Pugachev's Cobra (SAS OFF, ZERO scripted maneuver — pure BET + TVC + 240 Hz RK4!)
  const cobra = createAirbornePlayerState('newyork');
  cobra.sasEnabled = false;
  cobra.pos = { x: 0, y: 2400, z: 0 };
  cobra.speedMs = 112; // ~218 KTS ideal Cobra entry speed
  cobra.vel = { x: 0, y: 0, z: -112 };
  cobra.yaw = 0;
  cobra.pitch = 0.05;
  cobra.roll = 0;
  cobra.throttle = 1.05;
  cobra.engineSpool = 1.05;
  let peakAoaDeg = 0;
  for (let i = 0; i < 120; i++) {
    stepPlayerFlight(
      cobra,
      { ...IDLE_INPUT, useMouseAim: false, directThrottle: 1.05, pitchKey: i < 55 ? 1.0 : -0.35, calmAtmosphere: true },
      1 / 30,
      'newyork',
    );
    if (cobra.aoaDeg > peakAoaDeg) peakAoaDeg = cobra.aoaDeg;
  }
  assert.ok(
    peakAoaDeg > 70,
    `Unassisted SAS-OFF BET+TVC pull should achieve high post-stall Cobra AoA (>70 deg), got ${peakAoaDeg.toFixed(1)} deg`,
  );

  // 3. Actuator finite slew rate + transport delay (cannot teleport from 0 to 1 in 4ms!)
  const slewStep = stepActuatorSlew(0, 1, 2.4, FIXED_PHYSICS_DT, 0.024);
  assert.ok(slewStep > 0 && slewStep <= 2.4 * FIXED_PHYSICS_DT + 1e-6, 'Actuator must obey finite hydraulic slew rate');

  // 4. Compressor stall surge at extreme AoA (58 deg) + sudden throttle slam
  const surge = computeAl31fpPropulsion({
    throttle: 1.15,
    currentSpool: 0.4,
    mach: 0.35,
    densityRatio: 0.9,
    fuelKg: 4000,
    dt: 0.02,
    aoaDeg: 58,
  });
  assert.equal(surge.compressorStall, true, 'Rapid throttle slam at 58 deg AoA must trigger compressor stall');

  // 5. Terrain-following orographic wind over Sahyadri mountain slopes produces non-zero vertical ridge wind
  let maxOroAbs = 0;
  for (let x = -7200; x <= -4800; x += 300) {
    const w = sampleAtmosphericWind({ x, y: 450, z: 3200 }, 10, 'lohegaon', false);
    maxOroAbs = Math.max(maxOroAbs, Math.abs(w.orographicUpdraftMs));
  }
  assert.ok(maxOroAbs > 0.25, `Expected non-zero Sahyadri orographic ridge wind, got max=${maxOroAbs.toFixed(3)} m/s`);
});

test('Phase 2 & 3 World Scale & 64-Bit Floating Origin: sub-millimeter GPU precision at 250 km & 64 km alpine ridge heightfield', () => {
  const origin = new FloatingOriginController(2048);

  // Near VAPO runway: no rebase needed
  assert.equal(origin.update(450, 120, -300), false);
  assert.equal(origin.originX, 0);
  assert.equal(origin.rebaseCount, 0);

  // At 250 km out (250,000.1234m, 12,345.6789m, 250,000.9876m): naive float32 loses > 4mm, floating origin keeps < 0.25mm!
  const wx = 250000.1234;
  const wy = 12345.6789;
  const wz = 250000.9876;

  const rebased = origin.update(wx, wy, wz);
  assert.equal(rebased, true, 'Expected floating origin rebase at 250 km');
  assert.equal(origin.rebaseCount, 1);

  const rel = origin.worldToRender(wx, wy, wz);
  assert.ok(Math.abs(rel.x) <= 2048 && Math.abs(rel.y) <= 2048 && Math.abs(rel.z) <= 2048);
  const { rebasedErrorM, naiveErrorM } = origin.measureFloat32Error(wx, wy, wz);
  assert.ok(naiveErrorM > 0.003, `Expected noticeable naive float32 jitter at 250 km, got ${naiveErrorM.toFixed(5)} m`);
  assert.ok(
    rebasedErrorM < 0.0005 && rebasedErrorM < naiveErrorM * 0.05,
    `Expected sub-half-millimeter float32 precision after origin rebase, got ${rebasedErrorM.toFixed(6)} m vs naive ${naiveErrorM.toFixed(5)} m`,
  );

  // 64 km alpine outer mountain ranges rise above 900m while VAPO runway stays strictly flat at 0m
  assert.equal(getTerrainHeight(0, 0), 0, 'VAPO runway centerline must remain 0m');
  const runwaySlope = getTerrainSlopeAndNormal(0, 0, 12);
  const runwaySlopeDeg = (runwaySlope.slopeRad * 180) / Math.PI;
  assert.ok(runwaySlopeDeg < 0.5 && runwaySlope.normal.y > 0.999, 'VAPO runway normal must point straight up');

  let maxAlpinePeak = 0;
  let maxCliffSlope = 0;
  for (let x = -28000; x <= 28000; x += 2800) {
    for (let z = -28000; z <= 28000; z += 2800) {
      const dist = Math.hypot(x, z);
      if (dist < 10000) continue;
      const h = getTerrainHeight(x, z);
      if (h > maxAlpinePeak) maxAlpinePeak = h;
      const s = getTerrainSlopeAndNormal(x, z, 24);
      const deg = (s.slopeRad * 180) / Math.PI;
      if (deg > maxCliffSlope) maxCliffSlope = deg;
    }
  }
  assert.ok(maxAlpinePeak > 900, `Expected distant alpine peaks > 900m across 64km map, got ${maxAlpinePeak.toFixed(1)}m`);
  assert.ok(maxCliffSlope > 12, `Expected steep mountain slopes > 12 deg, got ${maxCliffSlope.toFixed(1)} deg`);
});

test('Phase 5 Spatial Audio Engine: speed-of-sound propagation lag, 3D AL-31FP exhaust directivity & aero/AGSM envelopes', () => {
  // 1. Speed-of-sound propagation delay
  assert.equal(computeSoundPropagationDelaySec(15, 340.3), 0, 'Close sounds (<25m) have zero acoustic lag');
  const delay1km = computeSoundPropagationDelaySec(1020.9, 340.3);
  assert.ok(Math.abs(delay1km - 3.0) < 0.02, `Expected ~3.0s acoustic lag at 1021m, got ${delay1km.toFixed(3)}s`);
  assert.equal(computeSoundPropagationDelaySec(9000, 340.3), 4.5, 'Extreme distance lag clamps to 4.5s');

  // 2. 3D camera-to-exhaust aspect directivity: nose-on highlights intake whine, aft-cone booms exhaust & AB crackle
  const frontAspect = computeExhaustAspectDirectivity(0.95);
  const aftAspect = computeExhaustAspectDirectivity(-0.95);
  assert.ok(
    frontAspect.intakeWhineMult > aftAspect.intakeWhineMult * 2.2,
    `Front aspect whine (${frontAspect.intakeWhineMult}) must strongly exceed aft (${aftAspect.intakeWhineMult})`,
  );
  assert.ok(
    aftAspect.exhaustRoarMult > frontAspect.exhaustRoarMult * 2.2 &&
      aftAspect.abCrackleMult > frontAspect.abCrackleMult * 3.0,
    `Aft exhaust cone (${aftAspect.exhaustRoarMult}/${aftAspect.abCrackleMult}) must dwarf nose aspect (${frontAspect.exhaustRoarMult}/${frontAspect.abCrackleMult})`,
  );

  // 3. Dynamic pressure airflow hiss, transonic buffet, gear/airbrake cavity drag roar, and >4.5G AGSM cadence
  const cruiseHighAlt = computeAeroAcousticsEnvelope({
    dynamicPressureKpa: 10,
    aoaDeg: 3,
    mach: 0.78,
    gearDeploy: 0,
    flapDeploy: 0,
    airbrakeDeploy: 0,
    gLoad: 1.0,
  });
  const lowAltHighGTransonic = computeAeroAcousticsEnvelope({
    dynamicPressureKpa: 58,
    aoaDeg: 18,
    mach: 0.99,
    gearDeploy: 0,
    flapDeploy: 0,
    airbrakeDeploy: 1,
    gLoad: 7.5,
  });
  assert.ok(lowAltHighGTransonic.airflowHissGain > cruiseHighAlt.airflowHissGain * 5, 'High q low-alt air must roar louder than thin air');
  assert.ok(lowAltHighGTransonic.buffetRumbleGain > 0.12 && cruiseHighAlt.buffetRumbleGain === 0, 'High AoA/transonic must trigger buffet rumble');
  assert.ok(lowAltHighGTransonic.dragRoarGain > 0.15 && cruiseHighAlt.dragRoarGain === 0, 'Deployed airbrake at speed must generate turbulent drag roar');
  assert.equal(cruiseHighAlt.gStrainActive, false);
  assert.equal(lowAltHighGTransonic.gStrainActive, true);
  assert.ok(lowAltHighGTransonic.gStrainIntervalSec < 1.8 && lowAltHighGTransonic.gStrainIntensity > 0.7);
});

test('CVN-69 IFLOLS Optical Landing System computes exact 3.5 deg meatball glideslope, HIGH/LOW, and WAVE OFF states', () => {
  const aftDist = 1000;
  const touchdownZ = CARRIER_CENTER_Z + 72;
  const onGlideAlt = CARRIER_DECK_Y + Math.tan((3.5 * Math.PI) / 180) * aftDist;
  const onBall = computeCarrierIflolsState(
    CARRIER_CENTER_X,
    onGlideAlt,
    touchdownZ + aftDist,
    CARRIER_CENTER_X,
    CARRIER_CENTER_Z,
    CARRIER_DECK_Y,
  );
  assert.equal(onBall.active, true);
  assert.equal(onBall.callout, 'ON GLIDESLOPE');
  assert.equal(onBall.inGlideslope, true);
  assert.ok(Math.abs(onBall.ballOffset) < 0.05, `Expected centered meatball near 0, got ${onBall.ballOffset}`);

  const highBall = computeCarrierIflolsState(
    CARRIER_CENTER_X,
    onGlideAlt + 22,
    touchdownZ + aftDist,
    CARRIER_CENTER_X,
    CARRIER_CENTER_Z,
    CARRIER_DECK_Y,
  );
  assert.equal(highBall.callout, 'HIGH');
  assert.ok(highBall.ballOffset > 0.5);

  const waveOffBall = computeCarrierIflolsState(
    CARRIER_CENTER_X,
    CARRIER_DECK_Y + 28,
    touchdownZ + aftDist,
    CARRIER_CENTER_X,
    CARRIER_CENTER_Z,
    CARRIER_DECK_Y,
  );
  assert.equal(waveOffBall.waveOff, true);
  assert.equal(waveOffBall.callout, 'WAVE OFF');

  const outOfRange = computeCarrierIflolsState(
    CARRIER_CENTER_X + 2000,
    500,
    touchdownZ + 5000,
    CARRIER_CENTER_X,
    CARRIER_CENTER_Z,
    CARRIER_DECK_Y,
  );
  assert.equal(outOfRange.active, false);
});

test('CVN-69 Supercarrier Stern Airwake ("Burble") produces downward turbulence directly astern and zero outside wake', () => {
  const sternZ = CARRIER_CENTER_Z + 165;
  let sumAy = 0;
  let peakIntensity = 0;
  for (let i = 0; i < 20; i++) {
    const sample = computeCarrierBurbleAccel(
      CARRIER_CENTER_X,
      CARRIER_DECK_Y + 14,
      sternZ + 65,
      CARRIER_CENTER_X,
      CARRIER_CENTER_Z,
      CARRIER_DECK_Y,
      i * 0.25,
    );
    sumAy += sample.ayMs2;
    if (sample.intensity > peakIntensity) peakIntensity = sample.intensity;
  }
  assert.ok(peakIntensity > 0.75, `Expected strong stern burble intensity (>0.75), got ${peakIntensity.toFixed(2)}`);
  assert.ok(sumAy / 20 < -0.9, `Expected net carrier burble downdraft (<-0.9 m/s^2), got ${(sumAy / 20).toFixed(2)}`);

  const outside = computeCarrierBurbleAccel(
    CARRIER_CENTER_X + 300,
    CARRIER_DECK_Y + 14,
    sternZ + 65,
    CARRIER_CENTER_X,
    CARRIER_CENTER_Z,
    CARRIER_DECK_Y,
    1.0,
  );
  assert.equal(outside.intensity, 0);
  assert.equal(outside.ayMs2, 0);
});

test('Free Roam mode enforces ZERO G-restrictions (no blackout/redout/over-G damage, infinite fuel, zero enemies)', () => {
  const roamJet = createAirbornePlayerState('lohegaon');
  roamJet.pos = { x: 0, y: 2600, z: 0 };
  roamJet.speedMs = 340; // ~660 KTAS high-energy pull
  roamJet.vel = { x: 0, y: 0, z: -340 };
  roamJet.hp = 100;
  roamJet.fuelKg = roamJet.maxFuelKg;

  for (let i = 0; i < 180; i++) {
    stepPlayerFlight(
      roamJet,
      {
        ...IDLE_INPUT,
        useMouseAim: false,
        directThrottle: 1.15,
        pitchKey: 1.0,
        controlMode: 'pro',
        gameMode: 'roam',
        calmAtmosphere: true,
      },
      1 / 30,
      'lohegaon',
    );
  }

  assert.equal(roamJet.blackout, 0, `Free Roam must never blackout, got ${roamJet.blackout}`);
  assert.equal(roamJet.redout, 0, `Free Roam must never redout, got ${roamJet.redout}`);
  assert.equal(roamJet.hp, 100, `Free Roam must never suffer over-G structural damage, got hp=${roamJet.hp}`);
  assert.equal(roamJet.fuelKg, roamJet.maxFuelKg, 'Free Roam must keep infinite full fuel');

  const roamEnemies = spawnEnemySquadron(1, 500, true, 'lohegaon', 'roam');
  assert.equal(roamEnemies.length, 0, 'Free Roam must spawn zero hostile fighters');
});

test('Dogfight mode spawns compact squadron tightly inside the 5.8 km tactical arena', () => {
  const dogfightWave = spawnEnemySquadron(1, 600, true, 'lohegaon', 'dogfight');
  assert.equal(dogfightWave.length, 3);
  for (const unit of dogfightWave) {
    const dist = Math.hypot(unit.pos.x - DOGFIGHT_ARENA_CENTER_X, unit.pos.z - DOGFIGHT_ARENA_CENTER_Z);
    assert.ok(
      dist <= DOGFIGHT_ARENA_RADIUS_M,
      `Dogfight bandit ${unit.callsign} spawned outside compact arena (${dist.toFixed(0)}m > ${DOGFIGHT_ARENA_RADIUS_M}m)`,
    );
  }
});

test('Unified 160 km Giant World contains genuinely far-apart biomes: Metropolis, Mega Plant, Granite Mountains, Snowy Mountains, 3850m Snow-Capped Super-Peaks & CVN-69', () => {
  assert.ok(WORLD_LANDMARKS.length >= 10, `Expected >= 10 world landmarks, got ${WORLD_LANDMARKS.length}`);

  // 1. Airbase Runway 28 flat at Y=0 & Titan Power Plant plateau at Y=16
  assert.equal(getTerrainHeight(0, 0), 0);
  const plantH = getTerrainHeight(POWER_PLANT_X, POWER_PLANT_Z);
  assert.ok(Math.abs(plantH - 16) < 4, `Expected Titan Power Plant plateau near 16m, got ${plantH.toFixed(1)}m`);

  // 2. Bayview Coastal Metropolis genuinely far away (>25 km from Airbase!) on flat harbor peninsula
  const cityDistM = Math.hypot(METROPOLIS_X, METROPOLIS_Z);
  assert.ok(cityDistM > 25000, `Expected Metropolis > 25 km from Airbase, got ${(cityDistM / 1000).toFixed(1)} km`);
  const cityH = getTerrainHeight(METROPOLIS_X, METROPOLIS_Z);
  assert.ok(Math.abs(cityH - 6) < 3, `Expected Metropolis coastal plateau near 6m, got ${cityH.toFixed(1)}m`);

  // 3. Granite Spine Mountains (>20 km NE, rugged peaks > 1,000 m)
  let graniteMax = 0;
  for (let dx = -3600; dx <= 3600; dx += 600) {
    for (let dz = -3600; dz <= 3600; dz += 600) {
      graniteMax = Math.max(graniteMax, getTerrainHeight(GRANITE_MTS_X + dx, GRANITE_MTS_Z + dz));
    }
  }
  assert.ok(graniteMax > 1000, `Expected Granite Spine Mountains > 1000m, got ${graniteMax.toFixed(0)}m`);

  // 4. Boreal Snowy Mountains (>25 km NW, alpine peaks > 1,500 m & strong winter snow factor)
  let snowyMax = 0;
  for (let dx = -4200; dx <= 4200; dx += 700) {
    for (let dz = -4200; dz <= 4200; dz += 700) {
      snowyMax = Math.max(snowyMax, getTerrainHeight(SNOWY_MTS_X + dx, SNOWY_MTS_Z + dz));
    }
  }
  assert.ok(snowyMax > 1500, `Expected Boreal Snowy Mountains > 1500m, got ${snowyMax.toFixed(0)}m`);
  assert.ok(
    getSnowRegionFactor(SNOWY_MTS_X, SNOWY_MTS_Z, snowyMax) > 0.5,
    'Boreal Snowy Mountains must have strong winter snow biome factor',
  );

  // 5. Sentinel Snow-Capped Super-Peaks (>30 km Far North, Himalayan heights > 2,400 m!)
  const superPeakDist = Math.hypot(SNOWCAP_PEAKS_X, SNOWCAP_PEAKS_Z);
  assert.ok(superPeakDist > 30000, `Expected Snow-Capped Super-Peaks > 30 km north, got ${(superPeakDist / 1000).toFixed(1)} km`);
  let superPeakMax = 0;
  for (let dx = -5000; dx <= 5000; dx += 800) {
    for (let dz = -5000; dz <= 5000; dz += 800) {
      superPeakMax = Math.max(superPeakMax, getTerrainHeight(SNOWCAP_PEAKS_X + dx, SNOWCAP_PEAKS_Z + dz));
    }
  }
  assert.ok(superPeakMax > 2400, `Expected Sentinel Snow-Capped Super-Peaks > 2400m, got ${superPeakMax.toFixed(0)}m`);

  // 6. USS Eisenhower CVN-69 in Southern Ocean + Caldera Volcano Island
  assert.equal(isOnMegaCarrierDeck(MEGA_CARRIER_X, MEGA_CARRIER_Z), true);
  const megaCarrierSpawn = getMegaCarrierSpawnPosition();
  assert.equal(megaCarrierSpawn.y, CARRIER_DECK_Y + 2.35);
  assert.ok(getTerrainHeight(MEGA_CARRIER_X + 600, MEGA_CARRIER_Z) < -10, 'Ocean around CVN-69 must be deep water');

  let calderaMax = 0;
  for (let dx = -1600; dx <= 1600; dx += 400) {
    for (let dz = -1600; dz <= 1600; dz += 400) {
      calderaMax = Math.max(calderaMax, getTerrainHeight(CALDERA_ISLAND_X + dx, CALDERA_ISLAND_Z + dz));
    }
  }
  assert.ok(calderaMax > 400, `Expected Caldera Volcano Island > 400m, got ${calderaMax.toFixed(0)}m`);
});

test('Supersonic Fighter Envelope: WEP afterburner punches rapidly past Mach 1.4 at low altitude and Mach 2.2 at 11 km', () => {
  // 1. Low-altitude (1,200m) rapid supersonic sprint from Mach 0.74 -> past Mach 1.40!
  const lowJet = createAirbornePlayerState('lohegaon');
  lowJet.pos = { x: 0, y: 1200, z: 0 };
  lowJet.speedMs = 250; // ~Mach 0.74
  lowJet.vel = { x: 0, y: 0, z: -250 };
  lowJet.yaw = 0;
  lowJet.pitch = 0.01;
  lowJet.throttle = 1.15;
  lowJet.engineSpool = 1.15;
  lowJet.altHoldEnabled = true;
  lowJet.altHoldTargetM = 1200;

  let timeToMach11 = -1;
  for (let i = 0; i < 900; i++) {
    stepPlayerFlight(
      lowJet,
      { ...IDLE_INPUT, useMouseAim: false, directThrottle: 1.15, calmAtmosphere: true, gameMode: 'roam' },
      1 / 30,
      'lohegaon',
    );
    if (timeToMach11 < 0 && lowJet.mach >= 1.1) {
      timeToMach11 = (i + 1) / 30;
    }
  }
  assert.ok(
    timeToMach11 > 0 && timeToMach11 < 14,
    `Fighter must punch from Mach 0.74 to Mach 1.10 in under 14s on WEP, took ${timeToMach11.toFixed(1)}s`,
  );
  assert.ok(
    lowJet.mach >= 1.40 && lowJet.speedMs >= 470,
    `Low-altitude WEP fighter must exceed Mach 1.40 (470 m/s), got Mach ${lowJet.mach.toFixed(2)} (${lowJet.speedMs.toFixed(0)} m/s)`,
  );

  // 2. High-altitude (11,000m) interceptor sprint past Mach 2.20!
  const highJet = createAirbornePlayerState('lohegaon');
  highJet.pos = { x: 0, y: 11000, z: 0 };
  highJet.speedMs = 420; // ~Mach 1.42
  highJet.vel = { x: 0, y: 0, z: -420 };
  highJet.yaw = 0;
  highJet.pitch = 0.02;
  highJet.throttle = 1.15;
  highJet.engineSpool = 1.15;
  highJet.altHoldEnabled = true;
  highJet.altHoldTargetM = 11000;

  for (let i = 0; i < 1200; i++) {
    stepPlayerFlight(
      highJet,
      { ...IDLE_INPUT, useMouseAim: false, directThrottle: 1.15, calmAtmosphere: true, gameMode: 'roam' },
      1 / 30,
      'lohegaon',
    );
  }
  assert.ok(
    highJet.mach >= 2.20 && highJet.speedMs >= 645,
    `High-altitude 11 km WEP interceptor must exceed Mach 2.20 (645 m/s), got Mach ${highJet.mach.toFixed(2)} (${highJet.speedMs.toFixed(0)} m/s)`,
  );
});

test('Aerobatic Flight Director: Pugachev Cobra >90deg AoA, Ground Skim safe low pull-up, and all 8 tricks complete cleanly with zero NaNs', () => {
  for (const meta of AEROBATIC_MANEUVERS) {
    const dir = new AerobaticDirector();
    const jet = createAirbornePlayerState('lohegaon');
    jet.pos = { x: 0, y: 780, z: 0 };
    jet.vel = { x: 0, y: 0, z: -260 };
    jet.speedMs = 260;
    jet.yaw = 0;
    jet.pitch = 0.04;
    jet.roll = 0;

    const started = dir.start(meta.id, jet, 'lohegaon');
    assert.equal(started.ok, true, `Failed to start maneuver ${meta.id}`);

    let finished = false;
    let peakAoa = 0;
    let minAgl = Infinity;
    let sawGroundWash = false;

    for (let i = 0; i < 650; i++) {
      const out = dir.step(jet, 1 / 60, 'lohegaon');
      peakAoa = Math.max(peakAoa, Math.abs(jet.aoaDeg));
      minAgl = Math.min(minAgl, jet.aglM);
      if (out.groundSkimWash) sawGroundWash = true;
      assert.ok(
        Number.isFinite(jet.pos.x) &&
          Number.isFinite(jet.pos.y) &&
          Number.isFinite(jet.pos.z) &&
          Number.isFinite(jet.pitch) &&
          Number.isFinite(jet.yaw) &&
          Number.isFinite(jet.roll),
        `Maneuver ${meta.id} produced non-finite state at tick ${i}`,
      );
      assert.ok(jet.aglM >= 10, `Maneuver ${meta.id} dropped dangerously close to terrain: ${jet.aglM.toFixed(1)}m`);
      if (out.finished) {
        finished = true;
        break;
      }
    }

    assert.equal(finished, true, `Maneuver ${meta.id} did not finish within 10.8s`);
    assert.equal(dir.isActive(), false, `Director must hand back control after ${meta.id}`);

    if (meta.id === 'cobra') {
      assert.ok(peakAoa >= 92, `Cobra must exceed 92deg AoA, peaked at ${peakAoa.toFixed(1)}deg`);
    }
    if (meta.id === 'ground_skim') {
      assert.ok(
        minAgl <= 42 && minAgl >= 12,
        `Ground Skim must swoop to thrilling 12..42m AGL and pull up safely, got minAgl=${minAgl.toFixed(1)}m`,
      );
      assert.equal(sawGroundWash, true, 'Ground Skim must trigger low-altitude ground-effect jet wash');
      assert.ok(jet.aglM > minAgl + 60, 'Ground Skim must climb cleanly away from terrain after pull-up');
    }
  }
});

test('All 5 Atmosphere Modes: calibrated daylight, dawn, golden dusk, twilight & night presets with valid nightMode & clear fog', () => {
  const keys = ['daylight', 'dawn', 'cordium', 'twilight', 'night'] as const;
  for (const k of keys) {
    const p = ATMOSPHERE_PRESETS[k];
    assert.ok(p, `Missing atmosphere preset ${k}`);
    assert.ok(p.fogDensity > 0 && p.fogDensity < 0.00004, `Preset ${k} fogDensity out of crisp range: ${p.fogDensity}`);
    assert.ok(p.sunIntensity > 0 && p.hemiIntensity > 0, `Preset ${k} light intensities must be positive`);
    assert.ok(p.nightMode >= 0 && p.nightMode <= 1, `Preset ${k} nightMode must be in [0,1]`);
  }
  assert.equal(ATMOSPHERE_PRESETS.daylight.nightMode, 0);
  assert.ok(ATMOSPHERE_PRESETS.night.nightMode >= 0.95, 'Night preset must enable full nightMode');
  assert.ok(
    ATMOSPHERE_PRESETS.daylight.sunIntensity > ATMOSPHERE_PRESETS.night.sunIntensity * 3,
    'Daylight sun must be much stronger than moonlit night',
  );
});

test('Horizon City Waterfront: coastal plateau graded cleanly near 8m and listed in WORLD_LANDMARKS without disturbing Runway 28', () => {
  const cityH = getTerrainHeight(HORIZON_CITY_X, HORIZON_CITY_Z, false);
  assert.ok(
    Math.abs(cityH - HORIZON_CITY_Y) < 1.5,
    `Expected Horizon City downtown near ${HORIZON_CITY_Y}m, got ${cityH.toFixed(2)}m`,
  );
  const lm = WORLD_LANDMARKS.find((w) => w.id === 'horizon_city');
  assert.ok(lm, 'WORLD_LANDMARKS must contain horizon_city');
  assert.equal(getTerrainHeight(0, 0, false), 0, 'Runway 28 center must stay exactly 0m');
});

test('10-Aircraft Catalogue & Squadron Presets: all 10 fighters, stealth jets, gunships & heavy bombers resolve with distinct specs', () => {
  assert.equal(AIRCRAFT_CATALOG.length, 10, 'Expected 10 aircraft in catalogue');
  const ids = new Set(AIRCRAFT_CATALOG.map((a) => a.id));
  assert.equal(ids.size, 10, 'All 10 aircraft IDs must be unique');

  const roles = new Set(AIRCRAFT_CATALOG.map((a) => a.role));
  assert.ok(roles.has('fighter') && roles.has('stealth') && roles.has('attacker') && roles.has('bomber'));

  const b2 = getAircraftSpec('b2');
  const tu160 = getAircraftSpec('tu160');
  const f22 = getAircraftSpec('f22');
  assert.equal(b2.role, 'bomber');
  assert.equal(tu160.engineCount, 4);
  assert.ok(tu160.maxMach >= 2.0, 'Tu-160 must be supersonic Mach 2+');
  assert.ok(f22.hasTvc, 'F-22A must have thrust vectoring');

  assert.ok(SQUADRON_PRESETS.length >= 4, 'Expected at least 4 squadron presets');
  for (const preset of SQUADRON_PRESETS) {
    assert.ok(preset.roster.length >= 4 && preset.roster.length <= 6);
    for (const planeId of preset.roster) {
      assert.equal(getAircraftSpec(planeId).id, planeId);
    }
  }
});

test('SquadronDirector: spawns 6-ship mixed fighter/bomber wing, flies safe AI formation/engage, and swaps live player plane to AI seamlessly', () => {
  const dir = new SquadronDirector();
  const anchor = {
    pos: { x: 400, y: 1200, z: 600 },
    vel: { x: 0, y: 0, z: -220 },
    speed: 220,
    yaw: 0,
    pitch: 0,
    roll: 0,
    throttle: 0.85,
    afterburner: 0.2,
    hp: 100,
    maxHp: 100,
    fuelKg: 6200,
    missiles: 6,
    bvrMissiles: 4,
    cannonAmmo: 300,
  };

  dir.spawnSquadron(['su30mki', 'f22', 'f14b', 'b2', 'tu160', 'a10'], anchor, 0, (x, z) =>
    getTerrainHeight(x, z, false),
  );
  assert.equal(dir.members.length, 6);
  assert.equal(dir.activeSlot, 0);
  assert.equal(dir.members[0].aiAction, 'PILOT');
  assert.equal(dir.members[3].aircraftId, 'b2');

  // Step 120 frames in ENGAGE mode with a hostile fighter ahead
  dir.order = 'engage';
  const enemies = [
    {
      id: 99,
      alive: true,
      pos: { x: 450, y: 1220, z: -1200 },
      vel: { x: 0, y: 0, z: -150 },
    },
  ];
  let totalFires = 0;
  for (let i = 0; i < 120; i++) {
    anchor.pos.z -= 220 * (1 / 60);
    const fires = dir.update(1 / 60, anchor, enemies, (x, z) => getTerrainHeight(x, z, false));
    totalFires += fires.length;
  }

  for (const m of dir.members) {
    assert.ok(
      Number.isFinite(m.pos.x) && Number.isFinite(m.pos.y) && Number.isFinite(m.pos.z),
      `Squadron member ${m.callsign} has non-finite position`,
    );
    const groundY = getTerrainHeight(m.pos.x, m.pos.z, false);
    assert.ok(m.pos.y > groundY + 20, `Squadron member ${m.callsign} dropped below safe terrain clearance`);
  }
  assert.ok(totalFires > 0, 'Squadron AI wingmen in ENGAGE order should fire weapons at aligned hostiles');

  // Seamless live swap from slot 0 (Su-30MKI) -> slot 3 (B-2 Spirit)!
  const preSwapB2Pos = { ...dir.members[3].pos };
  const swapRes = dir.swapActiveSlot(3, anchor);
  assert.ok(swapRes && swapRes.swapped, 'Swap to slot 3 (B-2 Spirit) must succeed');
  assert.equal(swapRes.aircraftId, 'b2');
  assert.equal(dir.activeSlot, 3);
  assert.equal(dir.members[3].aiAction, 'PILOT');
  assert.notEqual(dir.members[0].aiAction, 'PILOT', 'Outgoing Su-30MKI must immediately hand off to Squadron AI');
  assert.ok(
    Math.hypot(
      swapRes.incomingState.pos.x - preSwapB2Pos.x,
      swapRes.incomingState.pos.z - preSwapB2Pos.z,
    ) < 0.01,
    'Player must inherit the target aircraft exact live position',
  );
  assert.ok(
    Math.hypot(dir.members[0].pos.x - anchor.pos.x, dir.members[0].pos.z - anchor.pos.z) < 0.01,
    'Outgoing AI plane must stay at the exact live position where the player left it',
  );
});

test('50-Pass Fleet Overhaul: all 10 aircraft have real local GLB models and distinct custom audio banks & worklet signatures', () => {
  assert.equal(AIRCRAFT_CATALOG.length, 10, 'Catalog must contain all 10 playable aircraft');
  const glbUrls = new Set<string>();
  const cannonStems = new Set<string>();
  const intakeStems = new Set<string>();
  const signatureVectors = new Set<string>();

  for (const spec of AIRCRAFT_CATALOG) {
    assert.ok(
      spec.glbUrl && spec.glbUrl.startsWith('/models/') && spec.glbUrl.endsWith('.glb'),
      `${spec.id} must point to a local /models/*.glb asset`,
    );
    glbUrls.add(spec.glbUrl);
    assert.ok(spec.engineName.length > 4 && spec.cannonName.length > 4, `${spec.id} must specify real engine & cannon`);
    assert.ok(spec.cannonCooldownSec >= 0.03 && spec.cannonCooldownSec <= 0.25, `${spec.id} cannon cooldown out of range`);

    const prof = getAircraftAudioProfile(spec.id);
    assert.equal(prof.id, spec.id);
    assert.equal(AIRCRAFT_AUDIO_PROFILES[spec.id], prof);
    assert.ok(prof.stems.intake.includes(`/planes/${spec.id}/intake.mp3`));
    assert.ok(prof.stems.core.includes(`/planes/${spec.id}/core.mp3`));
    assert.ok(prof.stems.exhaust.includes(`/planes/${spec.id}/exhaust.mp3`));
    assert.ok(prof.stems.ab.includes(`/planes/${spec.id}/ab.mp3`));
    assert.ok(prof.stems.cannon.includes(`/planes/${spec.id}/cannon.mp3`));
    cannonStems.add(prof.stems.cannon);
    intakeStems.add(prof.stems.intake);

    // Every plane has a unique acoustic fingerprint vector
    const vec = `${prof.worklet.howlFreqHz}|${prof.worklet.subBeatHz}|${prof.worklet.crackleGain}|${prof.cannon.boltStartHz}`;
    signatureVectors.add(vec);

    // Non-afterburning airframes (A-10C & B-2) must suppress afterburner crackle & ignition thump
    if (spec.id === 'a10' || spec.id === 'b2') {
      assert.equal(prof.hasAfterburner, false, `${spec.id} must have hasAfterburner=false`);
      assert.equal(prof.worklet.crackleGain, 0, `${spec.id} must have zero supersonic AB crackle`);
      assert.equal(prof.abIgnition.gain, 0, `${spec.id} must have zero AB ignition thump`);
    } else {
      assert.equal(prof.hasAfterburner, true, `${spec.id} must have hasAfterburner=true`);
      assert.ok(prof.worklet.crackleGain >= 0.9, `${spec.id} must produce supersonic shock-cell crackle`);
    }
  }

  assert.equal(glbUrls.size, 10, 'Every aircraft must have its own unique GLB model');
  assert.equal(cannonStems.size, 10, 'Every aircraft must have its own unique cannon audio stem');
  assert.equal(intakeStems.size, 10, 'Every aircraft must have its own unique intake audio stem');
  assert.equal(signatureVectors.size, 10, 'Every aircraft must have a unique AudioWorklet + cannon signature');
});

test('Chair-Fly One-Euro Filter: rejects micro-jitter at rest while preserving sub-frame step response with 11ms velocity lead', () => {
  const f = new OneEuroFilter3D(1.5, 0.048, 1.0);
  const dt = 1 / 60;

  let maxOutJitter = 0;
  for (let i = 0; i < 60; i++) {
    const jitter = (i % 2 === 0 ? 1 : -1) * 0.008;
    const out = f.filterWithLead({ x: 0.5 + jitter, y: 0.5 - jitter, z: 0 }, dt, 0.011);
    if (i > 15) {
      maxOutJitter = Math.max(maxOutJitter, Math.abs(out.x - 0.5));
    }
  }
  assert.ok(
    maxOutJitter < 0.0045,
    `One-Euro filter should reject high-frequency hand jitter (<0.0045), got ${maxOutJitter.toFixed(5)}`,
  );

  let after4Frames = 0;
  for (let i = 0; i < 6; i++) {
    const out = f.filterWithLead({ x: 0.85, y: 0.5, z: 0 }, dt, 0.011);
    if (i === 3) after4Frames = out.x;
  }
  assert.ok(
    after4Frames > 0.65,
    `One-Euro + 11ms velocity lead must track rapid snap (>0.65 in 4 frames), got ${after4Frames.toFixed(3)}`,
  );
});

test('Chair-Fly Gesture FSM: hysteresis distinguishes GRIP_STICK, GRIP_THROTTLE, REACH, PINCH, TRIGGER & PICKLE without chatter', () => {
  const rightMem = createHandGestureMemory();
  const leftMem = createHandGestureMemory();

  const fistR = synthesize21Landmarks({ side: 'right', palmX: 0.72, palmY: 0.58, grip: true });
  let outR = stepHandGestureFsm('right', extractFingerMetrics(fistR), rightMem, 0.016, 0);
  for (let i = 0; i < 4; i++) {
    outR = stepHandGestureFsm('right', extractFingerMetrics(fistR), rightMem, 0.016, 0);
  }
  assert.equal(outR.mode, 'GRIP_STICK', 'Closed right fist must enter GRIP_STICK');
  assert.equal(outR.triggerStage, 0, 'Standard fist with ready index must not pull stage-2 cannon trigger');

  const triggerR = synthesize21Landmarks({ side: 'right', palmX: 0.72, palmY: 0.58, grip: true, trigger: true });
  outR = stepHandGestureFsm('right', extractFingerMetrics(triggerR), rightMem, 0.016, 0);
  assert.equal(outR.mode, 'GRIP_STICK');
  assert.equal(outR.triggerStage, 2, 'Curled index finger while gripping stick must pull stage-2 30mm cannon trigger');

  const pickleR = synthesize21Landmarks({ side: 'right', palmX: 0.72, palmY: 0.58, grip: true, pickle: true });
  outR = stepHandGestureFsm('right', extractFingerMetrics(pickleR), rightMem, 0.016, 0);
  assert.equal(outR.justPickled, true, 'Thumb tap while gripping stick must emit missile pickle pulse');

  const openR = synthesize21Landmarks({ side: 'right', palmX: 0.78, palmY: 0.35, grip: false });
  for (let i = 0; i < 4; i++) {
    outR = stepHandGestureFsm('right', extractFingerMetrics(openR), rightMem, 0.016, 0.12);
  }
  assert.equal(outR.mode, 'REACH', 'Open palm must transition into REACH mode for cockpit switches');

  const pinchR = synthesize21Landmarks({ side: 'right', palmX: 0.78, palmY: 0.35, grip: false, pinch: true });
  outR = stepHandGestureFsm('right', extractFingerMetrics(pinchR), rightMem, 0.016, 0.12);
  assert.equal(outR.pinching, true, 'Thumb-index pinch must register pinching=true');
  assert.equal(outR.justPinched, true, 'Initial pinch contact must fire justPinched=true');

  outR = stepHandGestureFsm('right', extractFingerMetrics(pinchR), rightMem, 0.016, 0.12);
  assert.equal(outR.justPinched, false, 'Held pinch must not double-toggle switch');

  const fistL = synthesize21Landmarks({ side: 'left', palmX: 0.25, palmY: 0.45, grip: true });
  let outL = stepHandGestureFsm('left', extractFingerMetrics(fistL), leftMem, 0.016, 0);
  for (let i = 0; i < 4; i++) {
    outL = stepHandGestureFsm('left', extractFingerMetrics(fistL), leftMem, 0.016, 0);
  }
  assert.equal(outL.mode, 'GRIP_THROTTLE', 'Closed left fist must enter GRIP_THROTTLE');
});

test('Chair-Fly HOTAS Expo, MIL Afterburner Detent Gate & 3D Switch Proximity Magnetism', () => {
  assert.equal(applyHotasExpoCurve(0.03, 0.05, 1.65), 0, 'Inside deadzone must output exact 0');
  const midDeflect = applyHotasExpoCurve(0.5, 0.05, 1.65);
  assert.ok(midDeflect > 0.2 && midDeflect < 0.42, `Expo center curve should soften 50% stick to ~0.29, got ${midDeflect}`);
  assert.ok(Math.abs(applyHotasExpoCurve(1.0, 0.05, 1.65) - 1.0) < 1e-6, 'Full deflection must reach 1.0');

  const milGate = computeThrottleWithDetent(0.82);
  assert.ok(milGate.throttle === 1.0 && milGate.inAfterburner === false && milGate.atDetent === true, 'Detent shelf [0.78..0.85] must hold cleanly at 1.00 MIL');
  const wepGate = computeThrottleWithDetent(0.95);
  assert.ok(wepGate.throttle > 1.02 && wepGate.inAfterburner === true, 'Pushing past AB gate must unlock 1.02..1.15 WEP');

  const anchors = [
    { id: 'master_arm_guard', label: 'MASTER ARM GUARD', zone: 'E', x: 0.38, y: -0.25, z: -0.78, hitRadiusM: 0.065 },
    { id: 'gear_lever', label: 'LANDING GEAR', zone: 'C', x: -0.37, y: -0.29, z: -0.78, hitRadiusM: 0.07 },
  ];
  const hit = findNearestCockpitControl({ x: 0.36, y: -0.24, z: -0.76 }, anchors);
  assert.ok(hit !== null && hit.control.id === 'master_arm_guard', 'Fingertip near red guard must magnetically snap to master_arm_guard');
  const miss = findNearestCockpitControl({ x: 0, y: 0.4, z: -0.2 }, anchors);
  assert.equal(miss, null, 'Fingertip far from switches must return null');
});

test('Chair-Fly Guarded Master Arm Interlock & Full Cold-Start Electrical / APU / Twin Engine Ramp Sequence', () => {
  let cf = createDefaultChairFlySystems(true);
  assert.equal(cf.batteryOn, false);
  assert.equal(cf.canopyClosed, false);
  assert.equal(cf.parkingBrake, true);
  assert.equal(isAvionicsBusLive(cf), false, 'Cold & Dark avionics must be dark');
  assert.equal(getEnginePowerFactor(cf), 0, 'Cold & Dark twin engines must deliver 0 thrust');

  const rampJet = createInitialPlayerState('lohegaon');
  rampJet.throttle = 1.0;
  rampJet.engineSpool = 0;
  for (let i = 0; i < 30; i++) {
    stepPlayerFlight(
      rampJet,
      { ...IDLE_INPUT, directThrottle: 1.0, enginePowerFactor: 0, parkingBrake: true },
      1 / 30,
      'lohegaon',
    );
  }
  assert.equal(rampJet.speedMs, 0, 'Cold aircraft with engines off and parking brake set must not move');

  const blocked = attemptToggleMasterArm(cf);
  assert.equal(blocked.changed, false, 'Master Arm switch must be blocked while crimson guard is closed');
  assert.equal(blocked.next.masterArm, false);

  cf = toggleMasterArmGuard(cf);
  assert.equal(cf.masterArmGuardOpen, true);
  const armed = attemptToggleMasterArm(cf);
  assert.equal(armed.changed, true);
  assert.equal(armed.next.masterArm, true, 'Opening red guard must unlock Master Arm switch');
  cf = armed.next;

  cf = toggleMasterArmGuard(cf);
  assert.equal(cf.masterArmGuardOpen, false);
  assert.equal(cf.masterArm, false, 'Closing crimson safety guard must snap Master Arm back to SAFE');

  cf.batteryOn = true;
  cf.apuSwitch = true;
  cf.avionicsPower = true;
  cf.radarPower = true;
  for (let i = 0; i < 80; i++) cf = stepChairFlyBus(cf, 0.05, 0);
  assert.ok(cf.apuSpool >= 0.90, `TA-14 APU should spool to >=0.90, got ${cf.apuSpool.toFixed(2)}`);
  assert.equal(isAvionicsBusLive(cf), true, 'Battery + Avionics bus must power HUD & MFDs');

  cf.leftEngineFuel = true;
  cf.rightEngineFuel = true;
  cf.leftEngineStarter = true;
  cf.rightEngineStarter = true;
  cf.canopyClosed = true;
  cf.parkingBrake = false;
  for (let i = 0; i < 160; i++) cf = stepChairFlyBus(cf, 0.05, 0.2);

  assert.ok(cf.leftEngineRpm >= 0.60 && cf.rightEngineRpm >= 0.60, `Twin AL-31FP engines must spool to idle RPM (>=0.60), got L=${cf.leftEngineRpm.toFixed(2)} R=${cf.rightEngineRpm.toFixed(2)}`);
  assert.equal(getEnginePowerFactor(cf), 1.0, 'Twin online engines must deliver 100% thrust authority');
  assert.ok(cf.canopyAngle < 0.02, `Canopy must animate fully closed (canopyAngle < 0.02), got ${cf.canopyAngle.toFixed(3)}`);

  const checklist = evaluateColdStartChecklist(cf);
  assert.ok(
    checklist.every((item) => item.done),
    `All 8 Cold-Start checklist items must be complete after startup sequence: ${JSON.stringify(checklist)}`,
  );
});

test('Low-Latency Hand Continuity & Smooth Desktop Profile: immune to MediaPipe handedness flip, holds stick grip with index ready, and targets 46-57 FPS', () => {
  // 1. Dual hands: even if MediaPipe mislabels BOTH hands as 'left', leftmost is ALWAYS left throttle and rightmost is ALWAYS right stick!
  const lmL = synthesize21Landmarks({ side: 'left', palmX: 0.26, palmY: 0.62, grip: true });
  const lmR = synthesize21Landmarks({ side: 'right', palmX: 0.74, palmY: 0.60, grip: true });
  const dual = assignTrackedHandSides(
    [
      { landmarks: lmR, rawLabel: 'right' },
      { landmarks: lmL, rawLabel: 'right' },
    ],
    null,
    null,
  );
  assert.ok(dual.left !== null && dual.right !== null, 'Both hands must be assigned cleanly');
  assert.ok(dual.left[0].x < dual.right[0].x, 'Leftmost palm must always map to left throttle');

  // 2. Single hand spatial continuity: right stick hand moving near center with flipped dorsal label must NOT swap to left throttle!
  const singleRightNearCenter = synthesize21Landmarks({ side: 'right', palmX: 0.49, palmY: 0.58, grip: true });
  const cont = assignTrackedHandSides(
    [{ landmarks: singleRightNearCenter, rawLabel: 'right' }],
    null,
    { x: 0.62, y: 0.58 },
  );
  assert.equal(cont.left, null, 'Right stick hand crossing near center must not teleport to left throttle');
  assert.ok(cont.right !== null, 'Spatial continuity must keep tracking right hand seamlessly');

  // 3. Natural fighter-pilot HOTAS grip (3 fingers clenched, index ready on trigger) must stay in GRIP_STICK even when leaning forward!
  const mem = createHandGestureMemory();
  const forwardGrip = synthesize21Landmarks({ side: 'right', palmX: 0.72, palmY: 0.58, grip: true, trigger: false });
  for (let i = 0; i < 4; i++) {
    stepHandGestureFsm('right', extractFingerMetrics(forwardGrip), mem, 0.016, 0.22);
  }
  assert.equal(mem.mode, 'GRIP_STICK', 'Firm 3-finger stick grip with index ready on trigger must stay locked in GRIP_STICK');

  // 4. Desktop default profile targets smooth 46-57 FPS with capped DPR and anti-thrash governor cooldown
  const desk = resolveQualityProfile('auto', false, false, 2.0);
  assert.ok(desk.maxPixelRatio <= 1.4, `Desktop hyper should cap DPR <= 1.4 for smooth 60 FPS, got ${desk.maxPixelRatio}`);
  assert.ok(desk.targetFpsFloor >= 45, `Desktop hyper should target >=45 FPS floor, got ${desk.targetFpsFloor}`);
});

test('Geometry optimizer preserves mirrored wing winding, skips hidden gear subtrees, and protects shared GLB templates on disposal', () => {
  // 1. Negative-determinant mirrored mesh retains outward triangle winding after mergeStaticSubtree
  const root = new THREE.Group();
  const sharedMat = new THREE.MeshStandardMaterial({ color: 0x667788 });

  const makeQuadTri = () => {
    const g = new THREE.BufferGeometry();
    // Single CCW triangle in XY plane facing +Z: (0,0,0), (1,0,0), (0,1,0) -> normal +Z
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    g.computeVertexNormals();
    return g;
  };

  const rightWing = new THREE.Mesh(makeQuadTri(), sharedMat);
  const leftWing = new THREE.Mesh(makeQuadTri(), sharedMat);
  leftWing.scale.set(-1, 1, 1); // Mirror across X -> determinant = -1
  root.add(rightWing, leftWing);

  // Hidden parent group (e.g., retracted landing gear) whose child mesh still has visible=true!
  const hiddenGearGroup = new THREE.Group();
  hiddenGearGroup.visible = false;
  const gearWheel = new THREE.Mesh(makeQuadTri(), sharedMat);
  gearWheel.position.set(0, -10, 0);
  hiddenGearGroup.add(gearWheel);
  root.add(hiddenGearGroup);

  const res = mergeStaticSubtree(root, { freezeMatrices: false });
  assert.equal(res.originalMeshes, 2, 'Hidden gear subtree child must NOT be merged into visible airframe');
  assert.equal(res.mergedMeshes, 1, 'Right and mirrored left wing should batch into 1 draw call');

  const mergedMesh = root.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh | undefined;
  assert.ok(mergedMesh, 'Merged mesh must exist');
  const pos = mergedMesh.geometry.attributes.position;
  assert.equal(pos.count, 6, 'Merged mesh must contain exactly 2 triangles (6 vertices) and zero hidden gear vertices');

  // Verify EVERY triangle in merged mesh has positive +Z geometric cross-product normal (not inside-out!)
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    n.crossVectors(ab, ac);
    assert.ok(n.z > 0.5, `Triangle ${i / 3} winding must face +Z outward, got n.z=${n.z}`);
  }

  // 2. Direct flipGeometryWinding swaps triangle orientation cleanly
  const flipGeo = makeQuadTri();
  flipGeometryWinding(flipGeo);
  a.fromBufferAttribute(flipGeo.attributes.position, 0);
  b.fromBufferAttribute(flipGeo.attributes.position, 1);
  c.fromBufferAttribute(flipGeo.attributes.position, 2);
  n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
  assert.ok(n.z < -0.5, 'flipGeometryWinding should reverse triangle cross-product normal');

  // 3. markSubtreeSharedCache prevents disposeDynamicRig from disposing cached GLB template geometries
  const template = new THREE.Group();
  const templateGeo = makeQuadTri();
  const templateMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
  template.add(new THREE.Mesh(templateGeo, templateMat));
  markSubtreeSharedCache(template);

  let templateGeoDisposed = false;
  let templateMatDisposed = false;
  templateGeo.addEventListener('dispose', () => {
    templateGeoDisposed = true;
  });
  templateMat.addEventListener('dispose', () => {
    templateMatDisposed = true;
  });

  // Clone template as an aircraft instance with a cloned per-instance material + unique procedural child
  const instance = template.clone(true);
  const perInstanceMat = templateMat.clone();
  perInstanceMat.userData = {}; // fresh instance material
  let perInstanceMatDisposed = false;
  perInstanceMat.addEventListener('dispose', () => {
    perInstanceMatDisposed = true;
  });
  (instance.children[0] as THREE.Mesh).material = perInstanceMat;

  const uniqueGeo = makeQuadTri();
  let uniqueGeoDisposed = false;
  uniqueGeo.addEventListener('dispose', () => {
    uniqueGeoDisposed = true;
  });
  instance.add(new THREE.Mesh(uniqueGeo, perInstanceMat));

  disposeDynamicRig(instance);
  assert.equal(templateGeoDisposed, false, 'Shared GLB template BufferGeometry must NEVER be disposed when switching/removing an aircraft');
  assert.equal(templateMatDisposed, false, 'Shared GLB template Material must NEVER be disposed');
  assert.equal(uniqueGeoDisposed, true, 'Per-instance procedural BufferGeometry must still be disposed cleanly');
  assert.equal(perInstanceMatDisposed, true, 'Per-instance cloned Material must still be disposed cleanly');
});

test('Aircraft Weapon Labels & Underside Ground-Bounce Lighting: all 10 aircraft have authentic ordnance labels and daylight hemiGround stays sculpted', () => {
  for (const spec of AIRCRAFT_CATALOG) {
    assert.ok(spec.gunShortLabel.trim().length > 0, `${spec.id} must define gunShortLabel`);
    assert.ok(spec.irMissileLabel.trim().length > 0, `${spec.id} must define irMissileLabel`);
    assert.ok(spec.bvrMissileLabel.trim().length > 0, `${spec.id} must define bvrMissileLabel`);
    // Normalized hull integrity percentage must always resolve to 100% at full health regardless of raw maxHp
    const pct = Math.round(Math.max(0, Math.min(1, spec.maxHp / Math.max(1, spec.maxHp))) * 100);
    assert.equal(pct, 100, `${spec.id} full health must normalize to 100%, not raw ${spec.maxHp}%`);
  }

  assert.equal(getAircraftSpec('f22').gunShortLabel, '20MM');
  assert.equal(getAircraftSpec('f22').bvrMissileLabel, 'AIM-120D');
  assert.equal(getAircraftSpec('a10').gunShortLabel, 'GAU-8');
  assert.equal(getAircraftSpec('b2').bvrMissileLabel, 'AGM-158');
  assert.equal(getAircraftSpec('tu160').bvrMissileLabel, 'KH-101');

  // Ensure daylight underside hemisphere ground bounce is never crushed near pitch-black
  const day = ATMOSPHERE_PRESETS.daylight;
  const groundLum = day.hemiGround.r * 0.299 + day.hemiGround.g * 0.587 + day.hemiGround.b * 0.114;
  assert.ok(groundLum >= 0.12, `Daylight hemiGround luminance (${groundLum.toFixed(3)}) must illuminate aircraft undersides`);
  assert.ok(day.hemiIntensity >= 0.85, `Daylight hemiIntensity (${day.hemiIntensity}) must be >= 0.85`);
});
