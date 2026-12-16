export type AtmospherePreset = 'daylight' | 'dawn' | 'cordium' | 'twilight' | 'night';

export type MapTheater = 'newyork' | 'lohegaon';

export type GameMode = 'dogfight' | 'roam' | 'squadron';

export type CameraMode = 'chase' | 'cockpit' | 'nose' | 'orbit' | 'flyby';

export type AircraftId =
  | 'su30mki'
  | 'su27'
  | 'f14b'
  | 'f18f'
  | 'pwmk1'
  | 'f22'
  | 'a10'
  | 'b2'
  | 'tu160'
  | 'b1b';

export type AircraftRole = 'fighter' | 'interceptor' | 'stealth' | 'attacker' | 'bomber';

export type SquadronOrder = 'formation' | 'engage' | 'guard';

export interface SquadronMemberHud {
  slot: number;
  callsign: string;
  aircraftId: AircraftId;
  shortName: string;
  role: AircraftRole;
  isPlayer: boolean;
  hp: number;
  maxHp: number;
  alive: boolean;
  altM: number;
  iasKts: number;
  distM: number;
  aiAction: 'PLAYER' | 'ESCORT' | 'ENGAGE' | 'GUARD' | 'ORBIT';
  screenX: number;
  screenY: number;
  onScreen: boolean;
}

export type AerobaticManeuverId =
  | 'cobra'
  | 'ground_skim'
  | 'kulbit'
  | 'barrel_roll'
  | 'immelmann'
  | 'split_s'
  | 'tailslide'
  | 'j_turn';

export type AirshowSmokeMode = 'off' | 'white' | 'tricolor' | 'crimson';

export interface ActiveManeuverHud {
  id: AerobaticManeuverId;
  name: string;
  phaseLabel: string;
  progress: number; // 0..1
  peakAoaDeg: number;
  minAglM: number;
}

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type StartMode = 'airborne' | 'runway' | 'carrier' | 'cockpit' | 'coldstart';

export type HudMode = 'NAV' | 'AA' | 'LND';
export type LeftMfdPage = 'RADAR' | 'MAP' | 'RWR';
export type RightMfdPage = 'STORES' | 'ENG' | 'CHKLIST' | 'SQUADRON';
export type HandControlMode = 'IDLE' | 'GRIP_STICK' | 'GRIP_THROTTLE' | 'REACH';
export type HandTrackerBackend = 'off' | 'mediapipe-gpu' | 'mediapipe-cpu' | 'optical-fallback' | 'synthetic';

export type QualityTier = 'auto' | 'hyper' | 'mobile60' | 'high' | 'ultra';

export type EffectiveQuality = 'hyper' | 'mobile60' | 'high' | 'ultra';

export type EnemyArchetype = 'su27' | 'f14' | 'su37' | 'pwmk1';

export type EnemyAiState = 'PATROL' | 'PURSUE' | 'EVADE' | 'RECOVER';

export type ControlMode = 'assisted' | 'pro';

export type FlapSetting = 'up' | 'combat' | 'landing';

export type WeaponMode = 'r73' | 'r77';

export type RadarMode = 'OFF' | 'SRC' | 'TWS' | 'ACM';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ControlSurfaces {
  aileron: number;    // -1..1
  elevator: number;   // -1..1
  rudder: number;     // -1..1
  canard: number;     // -1..1
  airbrake: number;   // 0..1
  gearDeploy: number; // 0 (up) .. 1 (down)
  flapDeploy: number; // 0 (up) .. 1 (landing)
  tvcPitch?: number;  // -1..1 Saturn AL-31FP thrust vectoring pitch
  tvcYaw?: number;    // -1..1 Saturn AL-31FP thrust vectoring yaw
}

export interface PlayerFlightState {
  pos: Vec3;
  vel: Vec3;
  yaw: number;        // radians, 0 = -Z (North), +PI/2 = -X (West)
  pitch: number;      // radians, + = nose up
  roll: number;       // radians, + = left wing down
  yawRate: number;
  pitchRate: number;
  rollRate: number;
  speedMs: number;
  iasKts: number;
  mach: number;
  altitudeM: number;
  aglM: number;
  headingDeg: number;
  aoaDeg: number;
  sideslipDeg: number;
  vsiMs: number;
  tasKts: number;
  dynamicPressureKpa: number;
  gLoad: number;
  throttle: number;   // 0..1.15 (1.01..1.15 = WEP afterburner)
  engineSpool: number;// 0..1.15 lagged turbofan N2/AB response
  thrustKn: number;   // live twin AL-31FP thrust in kN
  afterburner: number;// 0..1 visual intensity
  fuelKg: number;
  maxFuelKg: number;
  massKg: number;
  cgShiftZ?: number;
  compressorStallTimer?: number;
  hydraulicPsi?: number;
  electricalVolts?: number;
  trimElevator?: number;
  tvcPitch: number;   // -1..1
  tvcYaw: number;     // -1..1
  gStamina: number;   // 0..1 pilot anti-G stamina
  blackout: number;   // 0..1 positive-G greyout/blackout
  redout: number;     // 0..1 negative-G redout
  groundEffect: number; // 0..1 Wieselsberger ground effect strength
  catapultActive: boolean;
  arrestorEngaged: boolean;
  windKts: number;
  windHeadingDeg: number;
  simTimeS: number;
  gearDown: boolean;
  gearDeploy: number; // 0..1 smooth animation
  flaps: FlapSetting;
  flapDeploy: number; // 0..1 smooth animation
  airbrakeOn: boolean;
  airbrakeDeploy: number;
  sasEnabled: boolean;
  altHoldEnabled: boolean;
  altHoldTargetM: number;
  onGround: boolean;
  wheelBrakes: boolean;
  stalling: boolean;
  gpwsWarning: boolean;
  hp: number;
  maxHp: number;
  cannonAmmo: number;
  maxCannonAmmo: number;
  missiles: number;        // R-73 Short-Range IR
  maxMissiles: number;
  bvrMissiles: number;     // R-77 Long-Range Radar BVR
  maxBvrMissiles: number;
  weaponMode: WeaponMode;
  flares: number;          // IR Countermeasures
  maxFlares: number;
  chaff: number;           // Radar Countermeasures
  maxChaff: number;
  pylonLoaded: [boolean, boolean, boolean, boolean];
  aimYaw: number;
  aimPitch: number;
  surfaces: ControlSurfaces;
  rearmFlashTimer: number;
  sonicBoomTriggered: boolean;
  damageFlashTimer: number;
  hitstopTimer: number;
  shakeTrauma: number;
}

export interface EnemyUnit {
  id: number;
  archetype: EnemyArchetype;
  callsign: string;
  label: string;
  isAce: boolean;
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  pitch: number;
  roll: number;
  speedMs: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  aiState: EnemyAiState;
  stateTimer: number;
  patrolAngle: number;
  patrolRadius: number;
  patrolAlt: number;
  gunCooldown: number;
  missileCooldown: number;
  flareCooldown: number;
  hitFlashTimer: number;
  dyingTimer: number;
  rewardSl: number;
}

export interface Projectile {
  id: number;
  fromPlayer: boolean;
  pos: Vec3;
  vel: Vec3;
  life: number;
}

export interface ActiveMissile {
  id: number;
  fromPlayer: boolean;
  guidance?: 'ir' | 'radar';
  targetId: number | null; // enemy id if fromPlayer, -1 if targeting player
  pos: Vec3;
  vel: Vec3;
  speed: number;
  life: number;
  age?: number;        // seconds since rail separation (drives boost -> sustain -> coast)
  decoyed: boolean;
  decoyTarget: Vec3 | null;
  trailIdx: number;
}

export interface FlareDecoy {
  id: number;
  fromPlayer: boolean;
  kind?: 'flare' | 'chaff';
  pos: Vec3;
  vel: Vec3;
  life: number;
}

export interface TargetScreenProjection {
  id: number;
  label: string;
  callsign: string;
  archetype: EnemyArchetype;
  isAce: boolean;
  screenX: number; // 0..1 viewport normalized
  screenY: number; // 0..1 viewport normalized
  inFront: boolean;
  onScreen: boolean;
  distanceM: number;
  hpRatio: number;
  isLocked: boolean;
  leadX: number | null;
  leadY: number | null;
  edgeAngleRad: number;
}

export interface KillFeedItem {
  id: number;
  text: string;
  subtext: string;
  rewardSl: number;
  timestamp: number;
}

export interface ChairFlySystems {
  // Core Combat & Sensors
  masterArmGuardOpen: boolean;
  masterArm: boolean;
  jettisonGuardOpen: boolean;
  radarMode: RadarMode;
  radarPower: boolean;
  irstActive: boolean;
  ecmAutoFlare: boolean;
  rwrAudioMuted: boolean;
  hudMode: HudMode;
  hudBrightness: number; // 0.25..1.0
  hudDeclutter: boolean;
  flapsAuto: boolean;
  // Cold-Start Electrical, APU, Hydraulics & Dual AL-31FP Propulsion
  batteryOn: boolean;
  apuSwitch: boolean;
  apuSpool: number;        // 0..1
  avionicsPower: boolean;
  leftEngineFuel: boolean;
  rightEngineFuel: boolean;
  leftEngineStarter: boolean;
  rightEngineStarter: boolean;
  leftEngineRpm: number;   // 0..1 (idle ~0.62, mil ~0.98)
  rightEngineRpm: number;  // 0..1
  hydraulicPsi: number;    // 0..3000
  // Airframe, Canopy, Lighting & Safety
  canopyClosed: boolean;
  canopyAngle: number;     // 0 (closed) .. 1 (open)
  parkingBrake: boolean;
  tailhookDown: boolean;
  floodLightLevel: number; // 0..1
  masterCautionActive: boolean;
  ejectPullProgress: number; // 0..1
  ejected: boolean;
  // Twin MFD Active Pages & Range
  leftMfdPage: LeftMfdPage;
  leftMfdRangeKm: 15 | 40 | 80;
  rightMfdPage: RightMfdPage;
  // Chair-Fly Trim Hold & Checklist Telemetry
  sasTrimHoldTimer: number; // 0..4 seconds when hand leaves stick to hit switches
}

export interface WorldLandmark {
  id: string;
  name: string;
  shortName: string;
  x: number;
  y: number;
  z: number;
  category: 'airbase' | 'plant' | 'carrier' | 'canyon' | 'mountain' | 'snow' | 'island' | 'bridge' | 'city';
  description?: string;
}

export interface ActiveWaypointProjection {
  id: string;
  name: string;
  shortName: string;
  distKm: number;
  bearingDeg: number;
  etaSec: number;
  screenX: number;
  screenY: number;
  inFront: boolean;
  onScreen: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  theater: MapTheater;
  gameMode: GameMode;
  playerWorldX: number;
  playerWorldZ: number;
  outOfCombatZone: boolean;
  combatZoneDistM: number;
  combatZoneRadiusM: number;
  nearestLandmark: { name: string; distKm: number; bearingDeg: number } | null;
  activeWaypoint: ActiveWaypointProjection | null;
  landmarkBlips: Array<{
    id: string;
    dx: number;
    dz: number;
    shortName: string;
    category: WorldLandmark['category'];
    isActiveWaypoint?: boolean;
  }>;
  atmosphere: AtmospherePreset;
  cameraMode: CameraMode;
  qualityTier: QualityTier;
  effectiveQuality: EffectiveQuality;
  fps: number;
  iasKts: number;
  mach: number;
  altM: number;
  aglM: number;
  headingDeg: number;
  throttlePct: number;
  wepActive: boolean;
  gLoad: number;
  aoaDeg: number;
  sideslipDeg: number;
  vsiMs: number;
  fuelPct: number;
  thrustKn: number;
  massTons: number;
  blackout: number;
  redout: number;
  tvcActive: boolean;
  groundEffect: number;
  catapultActive: boolean;
  arrestorEngaged: boolean;
  windKts: number;
  hp: number;
  maxHp: number;
  damageFlash: number;
  cannonAmmo: number;
  maxCannonAmmo: number;
  missiles: number;
  maxMissiles: number;
  bvrMissiles: number;
  maxBvrMissiles: number;
  weaponMode: WeaponMode;
  pylonLoaded: [boolean, boolean, boolean, boolean];
  flares: number;
  maxFlares: number;
  chaff: number;
  maxChaff: number;
  gearDown: boolean;
  flaps: FlapSetting;
  airbrakeOn: boolean;
  sasEnabled: boolean;
  altHoldEnabled: boolean;
  onGround: boolean;
  stalling: boolean;
  gpwsWarning: boolean;
  rwrLocked: boolean;
  incomingMissile: boolean;
  incomingMissileBearingDeg: number;
  seekerLockProgress: number; // 0..1
  lockedTargetId: number | null;
  lockedTargetName: string | null;
  lockedTargetDistM: number;
  aceActive: boolean;
  wave: number;
  enemiesRemaining: number;
  kills: number;
  scoreSl: number;
  bestScoreSl: number;
  zoomFov: number;
  isZoomed: boolean;
  hitMarkerTimer: number;
  rearmNotice: string | null;
  waveNotice: string | null;
  killFeed: KillFeedItem[];
  aimScreenX: number;
  aimScreenY: number;
  boresightX: number;
  boresightY: number;
  targets: TargetScreenProjection[];
  radarBlips: Array<{
    dx: number;
    dz: number;
    isLocked: boolean;
    isMissile: boolean;
    isAce?: boolean;
  }>;
  runwayRadarVec: { x1: number; z1: number; x2: number; z2: number };
  chairFly: ChairFlySystems;
  webcamActive: boolean;
  webcamStatus: string;
  cameraPermission: 'idle' | 'requesting' | 'granted' | 'denied' | 'unavailable';
  cameraError: string | null;
  handModelReady: boolean;
  handBackend: HandTrackerBackend;
  handLatencyMs: number;
  handCalibrated: boolean;
  handCalibrationOpen: boolean;
  handLeftMode: HandControlMode;
  handRightMode: HandControlMode;
  handPitch: number;
  handRoll: number;
  handYaw: number;
  handThrottle: number;
  handAfterburnerDetent: boolean;
  hoveredCockpitControl: {
    id: string;
    label: string;
    stateText: string;
    hintText: string;
    screenX: number;
    screenY: number;
  } | null;
  invertY: boolean;
  controlMode: ControlMode;
  controlSensitivity: number;
  targetTrackCam: boolean;
  followTrackMode: 'off' | 'pursuit' | 'padlock';
  followTrackTargetName: string | null;
  followTrackTargetIsFriendly: boolean;
  followTrackRangeM: number;
  followTrackClosureKts: number;
  followTrackStatus: string | null;
  followTrackInEnvelope: boolean;
  psmEnabled: boolean;
  psmEngaged: boolean;
  psmPeakAoaDeg: number;
  pointerLocked: boolean;
  muted: boolean;
  audioMix: {
    master: number;
    engines: number;
    sfx: number;
    avionics: number;
    music: number;
    voiceCallouts: boolean;
    muted: boolean;
  };
  activeManeuver: ActiveManeuverHud | null;
  smokeMode: AirshowSmokeMode;
  slowMo: boolean;
  angelFlaresActive: boolean;
  stuntNotice: string | null;
  activeAircraftId: AircraftId;
  activeAircraftName: string;
  activeAircraftRole: AircraftRole;
  squadronOrder: SquadronOrder;
  squadronRoster: SquadronMemberHud[];
  activeSquadronSlot: number;
  defeatReason: string | null;
}

export interface MobileControlState {
  stickX: number;         // -1..1 (Roll)
  stickY: number;         // -1..1 (Pitch)
  rudder: number;         // -1..1 (Dedicated Yaw Pedals)
  throttle: number | null;// 0..1.15 while actively dragging; null on release
  firingCannon: boolean;
  gyroRoll: number;       // -1..1
  gyroPitch: number;      // -1..1
  gyroActive: boolean;
  psmHold?: boolean;      // Momentary Post-Stall / Direct-Stick Cobra override paddle
}

