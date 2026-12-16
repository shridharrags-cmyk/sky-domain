import * as THREE from 'three';
import {
  ATMOSPHERE_PRESETS,
  createFireballMaterial,
  createShockwaveMaterial,
  createSkyDomeMaterial,
} from './shaders';
import { CinemaPostProcessPipeline } from './postProcess';
import { buildHdriPmremEnvironment, preloadAllHdriSkies } from './pbrAssets';
import { buildLohegaonWorld, type WorldEnvironmentRig } from './airbaseBuilder';
import { buildNewYorkWorld } from './newYorkBuilder';
import { FloatingOriginController } from './floatingOrigin';
import {
  buildCatalogAircraftRig,
  buildHostileFighter,
  type HostileAircraftRig,
  type PlayerAircraftRig,
} from './aircraftBuilder';
import {
  loadCatalogAircraftGlb,
  loadHostileGlb,
  preloadAllFighterGlbs,
} from './glbAircraftLoader';
import { getAircraftSpec, SQUADRON_PRESETS } from './aircraftCatalog';
import { disposeDynamicRig } from './geometryOptimizer';
import { SquadronDirector, type SquadronPilotState } from './squadronDirector';
import {
  buildSu30Cockpit,
  COCKPIT_INTERACTABLE_LAYER,
  type CockpitRig,
} from './cockpitBuilder';
import { buildPilotHands3D, type PilotHandsRig } from './pilotHands3d';
import {
  attemptToggleMasterArm,
  createDefaultChairFlySystems,
  findNearestCockpitControl,
  getEnginePowerFactor,
  isAvionicsBusLive,
  stepChairFlyBus,
  toggleMasterArmGuard,
} from './chairFlyMath';
import { createRadialShadowTexture, createSmokePuffTexture } from './textures';
import {
  clamp,
  createAirbornePlayerState,
  createCarrierStartPlayerState,
  createInitialPlayerState,
  normalizeAngle,
  stepPlayerFlight,
  type PilotInput,
} from './flightPhysics';
import { AerobaticDirector } from './aerobatics';
import {
  computeFollowTrackCommand,
  ManualPsmController,
  type FollowTrackMode,
  type TrackableTarget,
} from './flightControlAssist';
import {
  computeGunLeadPoint,
  selectNextTargetId,
  spawnEnemySquadron,
  stepEnemyUnit,
  stepMissile,
} from './combatLogic';
import { computeCarrierBurbleAccel, stepBallisticProjectile } from './aeroModel';
import {
  AdaptiveFpsGovernor,
  detectMobileDevice,
  resolveQualityProfile,
  type ResolvedQualitySettings,
} from './qualityProfile';
import {
  CARRIER_CENTER_X,
  CARRIER_CENTER_Z,
  CARRIER_DECK_Y,
  CARRIER_LENGTH_M,
  DOGFIGHT_ARENA_CENTER_X,
  DOGFIGHT_ARENA_CENTER_Z,
  DOGFIGHT_ARENA_RADIUS_M,
  findNearestWorldLandmark,
  forwardFromYawPitch,
  getTheaterTerrainHeight,
  headingDegFromForward,
  isOnMegaCarrierDeck,
  MEGA_CARRIER_DECK_Y,
  MEGA_CARRIER_X,
  MEGA_CARRIER_Z,
  RUNWAY_LENGTH_M,
  runwayLocalToWorld,
  WORLD_LANDMARKS,
} from './terrainMath';
import { checkPointObstacleHit } from './cityCollision';
import { TacticalAudioEngine } from './audioEngine';
import type { AudioMixSettings } from './audioMath';
import {
  WebcamChairFlyTracker,
  type CameraEnvironmentInfo,
  type HandTrackSample,
  type SyntheticHandSpec,
} from './handTracker';
import type {
  ActiveMissile,
  ActiveWaypointProjection,
  AerobaticManeuverId,
  AircraftId,
  AirshowSmokeMode,
  AtmospherePreset,
  CameraMode,
  ChairFlySystems,
  ControlMode,
  EnemyUnit,
  FlareDecoy,
  FlapSetting,
  GameMode,
  GamePhase,
  HudMode,
  HudSnapshot,
  KillFeedItem,
  LeftMfdPage,
  MapTheater,
  MobileControlState,
  PlayerFlightState,
  Projectile,
  QualityTier,
  RadarMode,
  RightMfdPage,
  SquadronOrder,
  StartMode,
  TargetScreenProjection,
  Vec3,
  WorldLandmark,
} from './types';

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface PooledParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  size: number;
  color: THREE.Color;
}

/** War Thunder Ref 1 3-Layer Volumetric Explosion Pool Slot */
interface PooledExplosion {
  active: boolean;
  age: number;
  duration: number;
  scale: number;
  worldPos: THREE.Vector3;
  fireARise: number;
  fireBOffset: THREE.Vector3;
  shockMesh: THREE.Mesh;
  shockMat: THREE.ShaderMaterial;
  fireMeshA: THREE.Mesh;
  fireMatA: THREE.ShaderMaterial;
  fireMeshB: THREE.Mesh;
  fireMatB: THREE.ShaderMaterial;
  fireMeshC: THREE.Mesh;
  fireMatC: THREE.ShaderMaterial;
  fireCOffset: THREE.Vector3;
  fireCoreMesh: THREE.Mesh;
  fireCoreMat: THREE.MeshBasicMaterial;
}

/** Photorealistic Billowing Volumetric Smoke Puff Particle (replaces Tron wireframe lines!) */
interface PooledSmokePuff {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  startSize: number;
  endSize: number;
  rot: number;
  rotSpeed: number;
  tint: THREE.Color;
}

/**
 * Builds a single-draw-call fin-stabilized R-73/R-77 air-to-air missile BufferGeometry
 * (slender fuselage + seeker nose cone + 4 cruciform tail fins + 4 forward control canards).
 */
function createFinnedMissileGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const body = new THREE.CylinderGeometry(0.11, 0.12, 3.1, 8, 1, false);
  body.rotateX(Math.PI / 2);
  parts.push(body);

  const nose = new THREE.ConeGeometry(0.11, 0.72, 8);
  nose.rotateX(-Math.PI / 2);
  nose.translate(0, 0, -1.91);
  parts.push(nose);

  const nozzle = new THREE.CylinderGeometry(0.085, 0.11, 0.24, 8);
  nozzle.rotateX(Math.PI / 2);
  nozzle.translate(0, 0, 1.67);
  parts.push(nozzle);

  // 4 cruciform rear stabilizer fins
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.BoxGeometry(0.03, 0.42, 0.62);
    fin.translate(0, 0.24, 1.18);
    fin.rotateZ((i * Math.PI) / 2 + Math.PI / 4);
    parts.push(fin);
  }
  // 4 forward steering canards
  for (let i = 0; i < 4; i++) {
    const canard = new THREE.BoxGeometry(0.025, 0.24, 0.28);
    canard.translate(0, 0.16, -0.95);
    canard.rotateZ((i * Math.PI) / 2 + Math.PI / 4);
    parts.push(canard);
  }

  // Merge all non-indexed position & normal arrays into one crisp BufferGeometry
  let totalVerts = 0;
  const nonIndexed = parts.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g;
    ni.computeVertexNormals();
    totalVerts += ni.attributes.position.count;
    return ni;
  });

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (const g of nonIndexed) {
    const posArr = g.attributes.position.array as Float32Array;
    const normArr = g.attributes.normal.array as Float32Array;
    positions.set(posArr, offset * 3);
    normals.set(normArr, offset * 3);
    offset += g.attributes.position.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return merged;
}

const MAX_PARTICLES = 320;
const MAX_SMOKE = 520;
const MAX_TRACERS = 160;
const MAX_EXPLOSIONS = 7;

// Pre-allocated scratch math objects (Zero GC inside render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _velDir = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _nozL = new THREE.Vector3();
const _nozR = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _quat = new THREE.Quaternion();
const _invQuat = new THREE.Quaternion();
const _freeLookQuat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _freeLookEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _up = new THREE.Vector3(0, 1, 0);
const _originVec = new THREE.Vector3();
const _playerWorldVec = new THREE.Vector3();
const _playerTracerCol = new THREE.Color(0xffd260);
const _enemyTracerCol = new THREE.Color(0xff3b4e);

export class TacticalSimulatorEngine {
  private container: HTMLElement;
  private onHudUpdate: (snap: HudSnapshot) => void;
  private isSoftwareGl: boolean;
  private qaFrozen = false;
  private smoothDt = 1 / 60;
  private isMobileDevice: boolean;
  private qualityTier: QualityTier = 'auto';
  private qualitySettings: ResolvedQualitySettings;
  private fpsGovernor: AdaptiveFpsGovernor;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private postPipeline: CinemaPostProcessPipeline | null = null;
  private usePostPipeline = false;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private hdriEnvTargets: Partial<Record<AtmospherePreset, THREE.WebGLRenderTarget>> = {};
  private hdriLoadedPresets = new Set<AtmospherePreset>();

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private explosionFlashLight: THREE.PointLight;
  private explosionFlashWorldPos = new THREE.Vector3();
  private explosionFlashTimer = 0;

  private floatingOrigin = new FloatingOriginController();
  private lastStepDt = 0.016;

  private world: WorldEnvironmentRig;
  private worldsByTheater: Partial<Record<MapTheater, WorldEnvironmentRig>> = {};
  private maxAniso = 8;
  private shadowTex!: THREE.CanvasTexture;
  private activeAircraftId: AircraftId = 'su30mki';
  private playerRig: PlayerAircraftRig;
  private playerRigBuildSeq = 0;
  private playerGlbReady = false;
  private cockpitRig: CockpitRig;
  private hudOverlayScene = new THREE.Scene();
  private hudOverlayCam = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 10);
  private enemyRigs = new Map<number, HostileAircraftRig>();
  private squadronDirector = new SquadronDirector();
  private squadronRosterIds: AircraftId[] = [...SQUADRON_PRESETS[0].roster];
  private squadronRigs = new Map<number, { aircraftId: AircraftId; rig: PlayerAircraftRig }>();

  // Pooled Zero-GC FX
  private particleMesh: THREE.InstancedMesh;
  private particles: PooledParticle[] = [];
  private particleCursor = 0;

  // Photorealistic Billowing Smoke / Contrail Puff Cloud (1 draw call GPU Points)
  private smokePoints: THREE.Points;
  private smokeMat: THREE.ShaderMaterial;
  private smokePosAttr: THREE.BufferAttribute;
  private smokeSizeAttr: THREE.BufferAttribute;
  private smokeColAttr: THREE.BufferAttribute;
  private smokeAlphaAttr: THREE.BufferAttribute;
  private smokeRotAttr: THREE.BufferAttribute;
  private smokePool: PooledSmokePuff[] = [];
  private smokeCursor = 0;
  private vaporSampleTimer = 0;
  private prevTipL = new THREE.Vector3();
  private prevTipR = new THREE.Vector3();
  private hasPrevTips = false;
  private catapultFoleyFired = false;

  private explosions: PooledExplosion[] = [];
  private explosionCursor = 0;

  private tracerMesh: THREE.InstancedMesh;
  private missileMeshPool: THREE.InstancedMesh;
  private flareMeshPool: THREE.InstancedMesh;
  private speedStreaksLine: THREE.LineSegments;
  private speedStreaksPosAttr: THREE.BufferAttribute;
  private speedStreaksMat: THREE.LineBasicMaterial;
  private speedStreakOffsets: Float32Array;

  // Core simulation state — ONE Unified 160km Giant World + Dogfight / Free Roam Modes!
  private phase: GamePhase = 'title';
  private theater: MapTheater = 'lohegaon';
  private gameMode: GameMode = 'dogfight';
  private activeWaypointId: string | null = 'plant';
  private atmosphere: AtmospherePreset = 'daylight';
  private cameraMode: CameraMode = 'chase';
  private lastStartMode: StartMode = 'airborne';
  private player: PlayerFlightState;
  private enemies: EnemyUnit[] = [];
  private projectiles: Projectile[] = [];
  private missiles: ActiveMissile[] = [];
  private flares: FlareDecoy[] = [];
  private killFeed: KillFeedItem[] = [];
  private nextEntityId = 1;

  private wave = 1;
  private kills = 0;
  private scoreSl = 0;
  private bestScoreSl = 0;
  private defeatReason: string | null = null;
  private waveNotice: string | null = null;
  private waveNoticeTimer = 0;
  private waveClearDelay = 0;

  // Combat & weapon timers
  private cannonCooldown = 0;
  private muzzleTimer = 0;
  private hitMarkerTimer = 0;
  private lockedTargetId: number | null = null;
  private manualTargetLockTimer = 0;
  private seekerLockProgress = 0;
  private rwrLocked = false;
  private incomingMissile = false;
  private incomingMissileBearingDeg = 0;
  private enemyMissileGlobalCooldown = 4.5;
  private playerDamageGraceTimer = 0;

  // Controls & Camera state
  private keys = new Set<string>();
  private mouseLeftDown = false;
  private mouseRightDown = false;
  private zoomToggleOn = false;
  private targetFov = 64;
  private currentFov = 64;
  private mouseNormX = 0;
  private mouseNormY = 0;
  private mouseActive = false;
  private pointerLocked = false;
  private invertY = false;
  private controlMode: ControlMode = 'assisted';
  private controlSensitivity = 1.0;
  private targetTrackCam = false;
  private followTrackMode: FollowTrackMode = 'off';
  private trackedWingmanSlot: number | null = null;
  private lastFollowTrackStatus: string | null = null;
  private lastFollowTrackRangeM = 0;
  private lastFollowTrackClosureKts = 0;
  private lastFollowTrackInEnvelope = false;
  private lastFollowTrackTargetName: string | null = null;
  private lastFollowTrackTargetFriendly = false;
  private psmEnabled = false;
  private manualPsm = new ManualPsmController();
  private touchControlsActive = false;
  private freeLookYaw = 0;
  private freeLookPitch = 0;
  private orbitAngle = 0;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private prevCamAnchor = new THREE.Vector3();
  private hasCamAnchor = false;
  private camRoll = 0;
  private headOffsetX = 0;
  private headOffsetY = 0;
  private sonicBoomPulse = 0;

  // Aerobatics, Showtime Smoke Pods, Angel Flares, Bullet-Time Slow-Mo & Airshow Flyby Cam
  private aerobatics = new AerobaticDirector();
  private smokeMode: AirshowSmokeMode = 'off';
  private airshowSmokeTimer = 0;
  private slowMo = false;
  private angelFlareRemaining = 0;
  private angelFlareTimer = 0;
  private angelFlareStep = 0;
  private stuntNotice: string | null = null;
  private stuntNoticeTimer = 0;
  private flybyCamPos = new THREE.Vector3();
  private flybyAnchored = false;
  private flybyWhooshFired = false;
  private flybySide = 1;

  private mobileInput: MobileControlState = {
    stickX: 0,
    stickY: 0,
    rudder: 0,
    throttle: null,
    firingCannon: false,
    gyroRoll: 0,
    gyroPitch: 0,
    gyroActive: false,
    psmHold: false,
  };

  private chairFly: ChairFlySystems = createDefaultChairFlySystems(false);
  private pilotHands!: PilotHandsRig;
  private cockpitRaycaster = new THREE.Raycaster();
  private cockpitMouseNdc = new THREE.Vector2();
  private hoveredCockpitControlId: string | null = null;
  private hoveredCockpitControlSource: 'hand' | 'mouse' | null = null;
  private leftHandHoverTarget: Vec3 | null = null;
  private rightHandHoverTarget: Vec3 | null = null;
  private lastCockpitRaycastMs = 0;
  private handCalibrationOpen = false;
  private prevRightHandMode: string = 'IDLE';
  private prevHandAfterburner = false;
  private lastHandSample: HandTrackSample | null = null;

  private audio = new TacticalAudioEngine();
  private handTracker = new WebcamChairFlyTracker(() => {
    if (!this.disposed && this.renderer) {
      this.emitHudSnapshot();
    }
  });

  // Loop & lifecycle
  private frameId = 0;
  private elapsedTime = 0;
  private lastPerfTime = 0;
  private lastHudEmitTime = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement, onHudUpdate: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    this.isMobileDevice = detectMobileDevice(width, coarse, navigator.maxTouchPoints || 0);

    this.qualitySettings = resolveQualityProfile(
      this.qualityTier,
      this.isMobileDevice,
      this.isSoftwareGl,
      window.devicePixelRatio || 1,
    );
    this.fpsGovernor = new AdaptiveFpsGovernor(
      this.qualitySettings,
      !this.isSoftwareGl && this.qualityTier === 'auto',
    );

    try {
      this.bestScoreSl = Number(window.localStorage.getItem('lohegaon28_best_sl') || 0) || 0;
      const savedMode = window.localStorage.getItem('lohegaon28_ctrl_mode');
      if (savedMode === 'assisted' || savedMode === 'pro') this.controlMode = savedMode;
      const savedSens = Number(window.localStorage.getItem('lohegaon28_ctrl_sens') || 1.0);
      if (Number.isFinite(savedSens) && savedSens >= 0.5 && savedSens <= 1.8) {
        this.controlSensitivity = savedSens;
      }
      this.invertY = window.localStorage.getItem('lohegaon28_invert_y') === '1';
    } catch {
      this.bestScoreSl = 0;
    }

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';
    const skyParam = params.get('sky') as AtmospherePreset | null;
    if (skyParam && ATMOSPHERE_PRESETS[skyParam]) {
      this.atmosphere = skyParam;
    }
    const mapParam = params.get('map') as MapTheater | null;
    if (mapParam === 'newyork' || mapParam === 'lohegaon') {
      this.theater = mapParam;
    }
    const modeParam = params.get('gamemode') as GameMode | null;
    if (modeParam === 'dogfight' || modeParam === 'roam') {
      this.gameMode = modeParam;
    }

    // 1. WebGLRenderer (Offscreen HDR post-pipeline + FSR EASU/RCAS handles AA -> disable wasted backbuffer MSAA!)
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(this.fpsGovernor.currentDpr);
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = ATMOSPHERE_PRESETS[this.atmosphere].exposure;
    this.renderer.shadowMap.enabled = this.qualitySettings.enableShadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = true;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.tabIndex = 0;
    this.container.appendChild(this.renderer.domElement);

    // 2. Scene, Camera & PBR Atmospheric Lighting
    this.scene = new THREE.Scene();
    const initPalette = ATMOSPHERE_PRESETS[this.atmosphere];
    this.scene.fog = new THREE.FogExp2(initPalette.fog.getHex(), initPalette.fogDensity);

    this.camera = new THREE.PerspectiveCamera(this.currentFov, width / height, 1.5, 90000);

    this.hemiLight = new THREE.HemisphereLight(
      initPalette.hemiSky,
      initPalette.hemiGround,
      initPalette.hemiIntensity,
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(initPalette.sunColor, initPalette.sunIntensity);
    this.sunLight.position.copy(initPalette.sunDir).multiplyScalar(120);
    this.sunLight.castShadow = this.qualitySettings.enableShadows;
    this.sunLight.shadow.mapSize.set(
      this.qualitySettings.shadowMapSize,
      this.qualitySettings.shadowMapSize,
    );
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    this.sunLight.shadow.camera.left = -30;
    this.sunLight.shadow.camera.right = 30;
    this.sunLight.shadow.camera.top = 30;
    this.sunLight.shadow.camera.bottom = -30;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Low-angle grazing golden-orange sunset backlight strictly ahead of jet (carves edge fire without washing out dorsal hull!)
    this.rimLight = new THREE.DirectionalLight(initPalette.sunColor, 1.25);
    this.rimLight.position.set(
      initPalette.sunDir.x * 120,
      6,
      initPalette.sunDir.z * 120,
    );
    this.scene.add(this.rimLight);

    // Dynamic transient point light for War Thunder explosions
    this.explosionFlashLight = new THREE.PointLight(0xffaa44, 0, 520);
    this.scene.add(this.explosionFlashLight);

    // 3. Kick off Active Hero Aircraft GLB FIRST (before HDRI / city / carrier GLBs) so it appears immediately on Title Screen!
    const maxAniso = this.isSoftwareGl
      ? 1
      : Math.min(this.renderer.capabilities.getMaxAnisotropy(), this.isMobileDevice ? 4 : 16);
    this.maxAniso = maxAniso;
    void loadCatalogAircraftGlb(this.activeAircraftId, maxAniso, this.isSoftwareGl);

    // Dynamic Real CC0 Poly Haven HDRI Sky Environment Map (with instant Frame-0 procedural PMREM fallback)
    preloadAllHdriSkies();
    this.rebuildEnvironmentMap(this.atmosphere);

    // 4. Build Active Theater World (New York City default / Lohegaon VAPO), Hero Su-30MKI & 3D Cockpit
    this.world = this.getOrBuildWorld(this.theater, maxAniso);
    this.world.setMobileMode(this.qualitySettings.mobileCloudShader);
    this.scene.add(this.world.root);

    this.shadowTex = createRadialShadowTexture();
    this.playerRig = buildCatalogAircraftRig(this.activeAircraftId, maxAniso, this.shadowTex, this.isSoftwareGl);
    this.scene.add(this.playerRig.root);

    // Attach active player aircraft GLB immediately, then warm the rest of the 10-aircraft hangar fleet in the background!
    this.attachActiveAircraftGlb(this.activeAircraftId, this.playerRig, ++this.playerRigBuildSeq);
    window.setTimeout(() => {
      if (!this.disposed) preloadAllFighterGlbs();
    }, 1800);

    this.cockpitRig = buildSu30Cockpit(maxAniso);
    this.cockpitRig.root.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) c.renderOrder = 0;
    });
    this.pilotHands = buildPilotHands3D();
    this.cockpitRig.root.add(this.pilotHands.root);
    this.cockpitRaycaster.layers.set(COCKPIT_INTERACTABLE_LAYER);
    this.cockpitRig.root.visible = false;
    this.camera.add(this.cockpitRig.root);
    this.hudOverlayScene.add(this.cockpitRig.hudGlass);
    this.scene.add(this.camera);

    // 5. Zero-GC Pooled VFX: Crisp Compact HDR Ember Sparks (rounded geometry -> ZERO jagged pink triangles or laser rods!)
    const pGeo = new THREE.SphereGeometry(0.28, 6, 5);
    const pMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.6, 1.85, 0.90),
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.renderOrder = 15;
    this.scene.add(this.particleMesh);

    // 5B. Subtle Peripheral Supersonic Airflow Mist Wisps (strictly outside central aircraft/HUD silhouette!)
    const STREAK_COUNT = 56;
    this.speedStreakOffsets = new Float32Array(STREAK_COUNT * 4);
    for (let i = 0; i < STREAK_COUNT; i++) {
      const ang = (i / STREAK_COUNT) * Math.PI * 2 + (i % 7) * 0.43;
      const rad = 26.0 + ((i * 29) % 19) * 2.2; // Outer periphery tunnel (26..68m, NEVER crossing aircraft!)
      this.speedStreakOffsets[i * 4 + 0] = Math.cos(ang) * rad;
      this.speedStreakOffsets[i * 4 + 1] = Math.sin(ang) * rad * 0.58;
      this.speedStreakOffsets[i * 4 + 2] = (i / STREAK_COUNT) * 180.0;
      this.speedStreakOffsets[i * 4 + 3] = 0.55 + ((i * 13) % 10) * 0.07;
    }
    const streakPositions = new Float32Array(STREAK_COUNT * 2 * 3);
    this.speedStreaksPosAttr = new THREE.BufferAttribute(streakPositions, 3);
    this.speedStreaksPosAttr.setUsage(THREE.DynamicDrawUsage);
    const streakGeo = new THREE.BufferGeometry();
    streakGeo.setAttribute('position', this.speedStreaksPosAttr);
    this.speedStreaksMat = new THREE.LineBasicMaterial({
      color: 0xd8ecff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.speedStreaksLine = new THREE.LineSegments(streakGeo, this.speedStreaksMat);
    this.speedStreaksLine.frustumCulled = false;
    this.scene.add(this.speedStreaksLine);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 1,
        size: 1,
        color: new THREE.Color(0xffaa33),
      });
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, this.particles[i].color);
    }

    // War Thunder Ref 3 4-layer volumetric explosion pool (Shockwave Shell + 3 Boiling Fireball Lobes + Blinding HDR Core!)
    const shockGeo = new THREE.SphereGeometry(1, 32, 20);
    const fireGeo = new THREE.IcosahedronGeometry(1, 4);
    const coreGeo = new THREE.SphereGeometry(1, 16, 12);
    for (let i = 0; i < MAX_EXPLOSIONS; i++) {
      const shockMat = createShockwaveMaterial();
      const shockMesh = new THREE.Mesh(shockGeo, shockMat);
      shockMesh.visible = false;
      shockMesh.frustumCulled = false;
      shockMesh.renderOrder = 16;
      this.scene.add(shockMesh);

      const fireMatA = createFireballMaterial();
      const fireMeshA = new THREE.Mesh(fireGeo, fireMatA);
      fireMeshA.visible = false;
      fireMeshA.frustumCulled = false;
      fireMeshA.renderOrder = 14;
      this.scene.add(fireMeshA);

      const fireMatB = createFireballMaterial();
      const fireMeshB = new THREE.Mesh(fireGeo, fireMatB);
      fireMeshB.visible = false;
      fireMeshB.frustumCulled = false;
      fireMeshB.renderOrder = 14;
      this.scene.add(fireMeshB);

      const fireMatC = createFireballMaterial();
      const fireMeshC = new THREE.Mesh(fireGeo, fireMatC);
      fireMeshC.visible = false;
      fireMeshC.frustumCulled = false;
      fireMeshC.renderOrder = 14;
      this.scene.add(fireMeshC);

      // Soft volumetric radial HDR incandescent white-gold detonation sun-orb (ZERO hard sphere border — Ref 3!)
      const fireCoreMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uOpacity: { value: 1.0 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vN = normalize(mat3(modelMatrix) * normal);
            vV = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          precision mediump float;
          uniform float uOpacity;
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            float ndv = max(dot(normalize(vN), normalize(vV)), 0.0);
            float core = pow(ndv, 4.4);
            float halo = pow(ndv, 1.95) * 0.32;
            vec3 col = mix(vec3(3.8, 0.95, 0.08), vec3(10.5, 7.6, 2.8), smoothstep(0.30, 0.88, core));
            float a = clamp((core + halo) * uOpacity, 0.0, 1.0);
            if (a < 0.008) discard;
            gl_FragColor = vec4(col * a, a);
          }
        `,
      }) as unknown as THREE.MeshBasicMaterial;
      const fireCoreMesh = new THREE.Mesh(coreGeo, fireCoreMat);
      fireCoreMesh.visible = false;
      fireCoreMesh.frustumCulled = false;
      fireCoreMesh.renderOrder = 15;
      this.scene.add(fireCoreMesh);

      this.explosions.push({
        active: false,
        age: 0,
        duration: 1.65,
        scale: 1,
        worldPos: new THREE.Vector3(),
        fireARise: 0,
        fireBOffset: new THREE.Vector3(),
        fireCOffset: new THREE.Vector3(),
        shockMesh,
        shockMat,
        fireMeshA,
        fireMatA,
        fireMeshB,
        fireMatB,
        fireMeshC,
        fireMatC,
        fireCoreMesh,
        fireCoreMat,
      });
    }

    // Photorealistic Directional Sun-Lit Rotated Billowing Smoke / Contrail Puff Pool (1 GPU draw call)
    const smokePositions = new Float32Array(MAX_SMOKE * 3);
    const smokeSizes = new Float32Array(MAX_SMOKE);
    const smokeColors = new Float32Array(MAX_SMOKE * 3);
    const smokeAlphas = new Float32Array(MAX_SMOKE);
    const smokeRots = new Float32Array(MAX_SMOKE);
    const smokeGeo = new THREE.BufferGeometry();
    this.smokePosAttr = new THREE.BufferAttribute(smokePositions, 3);
    this.smokeSizeAttr = new THREE.BufferAttribute(smokeSizes, 1);
    this.smokeColAttr = new THREE.BufferAttribute(smokeColors, 3);
    this.smokeAlphaAttr = new THREE.BufferAttribute(smokeAlphas, 1);
    this.smokeRotAttr = new THREE.BufferAttribute(smokeRots, 1);
    smokeGeo.setAttribute('position', this.smokePosAttr);
    smokeGeo.setAttribute('aSize', this.smokeSizeAttr);
    smokeGeo.setAttribute('aColor', this.smokeColAttr);
    smokeGeo.setAttribute('aAlpha', this.smokeAlphaAttr);
    smokeGeo.setAttribute('aRot', this.smokeRotAttr);

    const smokeTex = createSmokePuffTexture();
    this.smokeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uMap: { value: smokeTex },
        uSunDir: { value: initPalette.sunDir.clone().normalize() },
        uSunColor: { value: initPalette.sunColor.clone() },
        uShadowColor: { value: initPalette.hemiGround.clone() },
      },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute vec3 aColor;
        attribute float aAlpha;
        attribute float aRot;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vRot;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vRot = aRot;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPos;
          float dist = max(8.0, -mvPos.z);
          gl_PointSize = clamp((aSize * 540.0) / dist, 1.5, 165.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uShadowColor;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vRot;
        void main() {
          if (vAlpha <= 0.005) discard;
          vec2 p = gl_PointCoord - vec2(0.5);
          float c = cos(vRot);
          float s = sin(vRot);
          vec2 rotUv = vec2(p.x * c - p.y * s, p.x * s + p.y * c) + vec2(0.5);
          if (rotUv.x < 0.0 || rotUv.x > 1.0 || rotUv.y < 0.0 || rotUv.y > 1.0) discard;
          vec4 tex = texture2D(uMap, rotUv);
          float alpha = tex.a * vAlpha;
          if (alpha < 0.01) discard;

          // Pseudo-spherical puff normal for realistic directional sun-vs-shadow cloudlet shading
          vec2 sp = p * 2.0;
          float z = sqrt(max(0.06, 1.0 - clamp(dot(sp, sp), 0.0, 0.94)));
          vec3 puffN = normalize(vec3(sp.x, -sp.y, z));
          float sunWrap = clamp(dot(puffN, normalize(vec3(uSunDir.x, max(0.25, uSunDir.y), 0.55))) * 0.5 + 0.55, 0.0, 1.0);
          vec3 lightTint = mix(uShadowColor * 0.85 + vec3(0.25), uSunColor * 0.65 + vec3(0.45), sunWrap);
          gl_FragColor = vec4(vColor * tex.rgb * lightTint, alpha);
        }
      `,
    });

    this.smokePoints = new THREE.Points(smokeGeo, this.smokeMat);
    this.smokePoints.frustumCulled = false;
    this.smokePoints.renderOrder = 3;
    this.scene.add(this.smokePoints);

    for (let i = 0; i < MAX_SMOKE; i++) {
      this.smokePool.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 1,
        startSize: 3,
        endSize: 16,
        rot: 0,
        rotSpeed: 0,
        tint: new THREE.Color(0xe6e8ec),
      });
      smokeAlphas[i] = 0;
    }

    const tracerGeo = new THREE.BoxGeometry(0.22, 0.22, 13);
    const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.tracerMesh = new THREE.InstancedMesh(tracerGeo, tracerMat, MAX_TRACERS);
    this.tracerMesh.frustumCulled = false;
    this.scene.add(this.tracerMesh);

    const mslGeo = createFinnedMissileGeometry();
    const mslMat = new THREE.MeshStandardMaterial({
      color: 0xe6e8ec,
      metalness: 0.45,
      roughness: 0.3,
      emissive: 0xff8a2b,
      emissiveIntensity: 0.35,
    });
    this.missileMeshPool = new THREE.InstancedMesh(mslGeo, mslMat, 32);
    this.missileMeshPool.frustumCulled = false;
    this.scene.add(this.missileMeshPool);

    const flrGeo = new THREE.OctahedronGeometry(0.75, 1);
    const flrMat = new THREE.MeshBasicMaterial({
      color: 0xfff5cc,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.flareMeshPool = new THREE.InstancedMesh(flrGeo, flrMat, 64);
    this.flareMeshPool.frustumCulled = false;
    this.scene.add(this.flareMeshPool);

    // 6. Zero-Degradation Single-Pass Merged AAA Cinema Compositor
    //    (Checkerboard Temporal Volumetric Clouds + AMD FSR 1.0 EASU/RCAS + Bloom + God Rays + Heat Haze + ACES)
    this.setupPostProcessing(width, height);

    // 7. Initialize Simulation State (Hero airborne showcase over New York City skyline!)
    this.player = createAirbornePlayerState(this.theater);
    this.updateFloatingOrigin();
    this.syncPlayerMesh();
    this.spawnWave(1, true);
    this.resetCameraRig();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.installQaHook();

    if (autostart) {
      const startParam = (params.get('mode') as StartMode | null) || 'airborne';
      this.startSortie(startParam);
    } else {
      this.setPhase('title');
    }

    this.lastPerfTime = performance.now();
    this.emitHudSnapshot();
    this.tick();
  }

  private installQaHook(): void {
    const win = window as unknown as Record<string, unknown>;
    win.__simQa = {
      setTheater: (t: MapTheater) => this.setTheater(t),
      setGameMode: (gm: GameMode) => this.setGameMode(gm),
      selectAircraft: (id: AircraftId) => this.selectAircraft(id),
      setSquadronRoster: (ids: AircraftId[], activate = true) => this.setSquadronRoster(ids, activate),
      getAudioProfileId: () => this.audio.getActiveAircraftProfileId(),
      getAudioDiagnostics: () => this.audio.getDiagnostics(),
      isPlayerGlbReady: () => this.playerGlbReady,
      setInspectCam: (azimDeg: number, elevDeg: number, distM: number, targetYOff = 0.5) => {
        const az = (azimDeg * Math.PI) / 180;
        const el = (elevDeg * Math.PI) / 180;
        const cx = this.playerRig.root.position.x;
        const cy = this.playerRig.root.position.y + targetYOff;
        const cz = this.playerRig.root.position.z;
        const horiz = distM * Math.cos(el);
        this.camera.position.set(cx + Math.sin(az) * horiz, cy + Math.sin(el) * distM, cz + Math.cos(az) * horiz);
        this.camera.lookAt(cx, cy, cz);
        this.camera.updateMatrixWorld();
        this.postPipeline?.invalidateCloudHistory();
        this.renderScene();
      },
      setActiveWaypoint: (id: string | null) => this.setActiveWaypoint(id),
      setAtmosphere: (a: AtmospherePreset) => this.setAtmosphere(a),
      setCameraMode: (m: CameraMode) => this.setCameraMode(m),
      startSortie: (s: StartMode = 'airborne') => this.startSortie(s),
      setQualityTier: (q: QualityTier) => this.setQualityTier(q),
      injectHandPose: (
        pose: { left?: SyntheticHandSpec | null; right?: SyntheticHandSpec | null } | null,
        shouldRender = true,
      ) => {
        this.handTracker.injectSyntheticPose(pose);
        this.stepSimulation(0.016);
        if (shouldRender) {
          this.syncCockpitInstruments();
          this.emitHudSnapshot();
          this.renderScene();
        }
      },
      activateCockpitControl: (controlId: string, shouldRender = true) => {
        const res = this.activateCockpitControl(controlId);
        if (shouldRender) {
          this.syncCockpitInstruments();
          this.emitHudSnapshot();
          this.renderScene();
        }
        return res;
      },
      setHandCalibrationOpen: (open: boolean) => this.setHandCalibrationOpen(open),
      testMediaPipeInit: () => this.handTracker.preloadModel(),
      getChairFlyState: () => ({ ...this.chairFly }),
      getCockpitControlCount: () => this.cockpitRig.controls.length,
      getHoveredCockpitControl: () => this.hoveredCockpitControlId,
      getHandSample: () => this.handTracker.getLatestSample(),
      freezeLoop: (frozen: boolean) => {
        this.qaFrozen = frozen;
        if (frozen && this.frameId !== 0) {
          if (this.isSoftwareGl) window.clearTimeout(this.frameId);
          else cancelAnimationFrame(this.frameId);
          this.frameId = 0;
        } else if (!frozen && !this.disposed) {
          this.lastPerfTime = performance.now();
          this.tick();
        }
      },
      placeJet: (x: number, y: number, z: number, yaw = 0, pitch = 0, roll = 0, throttle = 0.96, onGround = false, speedMs?: number, aoaDeg = 2.0) => {
        this.player.pos.x = x;
        this.player.pos.y = y;
        this.player.pos.z = z;
        this.player.yaw = yaw;
        this.player.pitch = pitch;
        this.player.roll = roll;
        this.player.aimYaw = yaw;
        this.player.aimPitch = pitch;
        this.mouseNormX = 0;
        this.mouseNormY = 0;
        this.player.throttle = throttle;
        this.player.engineSpool = throttle;
        this.player.compressorStallTimer = 0;
        this.player.afterburner = throttle > 1.0 ? 1.0 : Math.max(0, (throttle - 0.8) * 3);
        this.player.onGround = onGround;
        this.player.gearDown = onGround;
        this.player.gearDeploy = onGround ? 1 : 0;
        const spd = onGround ? 0 : (speedMs ?? 210);
        const velPitch = pitch - (aoaDeg * Math.PI) / 180;
        const vDir = forwardFromYawPitch(yaw, velPitch);
        this.player.vel.x = vDir.x * spd;
        this.player.vel.y = vDir.y * spd;
        this.player.vel.z = vDir.z * spd;
        this.player.speedMs = spd;
        const rho = 1.225 * Math.exp(-Math.max(0, y) / 8500);
        const eas = spd * Math.sqrt(rho / 1.225);
        this.player.iasKts = Math.round(eas * 1.94384);
        const sos = Math.max(295, 340.3 - Math.min(Math.max(0, y), 11000) * 0.0041);
        this.player.mach = Number((spd / sos).toFixed(2));
        this.player.altitudeM = y;
        this.player.aoaDeg = onGround ? 0 : aoaDeg;
        this.player.sideslipDeg = 0;
        this.player.gLoad = onGround ? 1.0 : Math.max(1.0, 1.0 + Math.max(0, aoaDeg - 4) * 0.35);
        this.player.dynamicPressureKpa = 0.5 * rho * spd * spd * 0.001;
        this.player.stalling = false;
        this.player.gpwsWarning = false;
        const groundY = getTheaterTerrainHeight(x, z, this.theater);
        this.player.aglM = Math.max(0, y - groundY);
        if (this.phase === 'gameover') {
          this.phase = 'playing';
          this.player.hp = this.player.maxHp;
          this.defeatReason = null;
        }
        this.updateFloatingOrigin();
        this.world.update(this.elapsedTime, _playerWorldVec.set(x, y, z), _originVec);
        this.syncPlayerMesh();
        this.playerRig.updateControls(
          this.player.surfaces,
          this.player.afterburner,
          this.player.mach,
          this.elapsedTime,
          this.player.aglM,
          this.player.aoaDeg,
          this.player.dynamicPressureKpa,
          this.player.altitudeM,
          ATMOSPHERE_PRESETS[this.atmosphere].sunColor,
        );
        this.resetCameraRig();
        this.updateSunShadowPosition();
        if (this.cameraMode === 'cockpit') {
          this.updateCameraRig(0.016);
          this.syncCockpitInstruments();
        }
        this.postPipeline?.invalidateCloudHistory();
        this.emitHudSnapshot();
        this.renderScene();
      },
      triggerExplosionAhead: (distM = 95, scale = 2.6) => {
        const fwd = forwardFromYawPitch(this.player.yaw, this.player.pitch);
        this.spawnExplosion(
          this.player.pos.x + fwd.x * distM,
          this.player.pos.y + fwd.y * distM + 10,
          this.player.pos.z + fwd.z * distM,
          scale,
        );
      },
      stageDogfightAction: () => {
        // Positions nearest hostile directly in dramatic mid-range dogfight view with burning wing sparks,
        // explosion flash, and corkscrew white-rose missile smoke ribbons across the sunset sky!
        const fwd = forwardFromYawPitch(this.player.yaw, this.player.pitch);
        const rightX = Math.cos(this.player.yaw);
        const rightZ = -Math.sin(this.player.yaw);
        const target = this.enemies.find((e) => e.alive);
        if (target) {
          target.pos.x = this.player.pos.x + fwd.x * 118 + rightX * 8;
          target.pos.y = this.player.pos.y + fwd.y * 118 + 18;
          target.pos.z = this.player.pos.z + fwd.z * 118 + rightZ * 8;
          target.yaw = this.player.yaw + 0.52;
          target.pitch = 0.08;
          target.roll = -0.62;
          target.hp = Math.round(target.maxHp * 0.45);
          const rig = this.enemyRigs.get(target.id);
          if (rig) {
            const ox = this.floatingOrigin.originX;
            const oy = this.floatingOrigin.originY;
            const oz = this.floatingOrigin.originZ;
            rig.root.position.set(target.pos.x - ox, target.pos.y - oy, target.pos.z - oz);
            _euler.set(target.pitch, target.yaw, target.roll, 'YXZ');
            rig.root.quaternion.setFromEuler(_euler);
          }
          // Detached secondary burning debris fireball + billowing grey-charcoal smoke wake (Ref 3 signature!)
          this.spawnExplosion(
            target.pos.x + rightX * 26,
            target.pos.y + 8,
            target.pos.z + rightZ * 26,
            0.85,
          );
          for (let i = 0; i < 28; i++) {
            const frac = i / 28;
            const sx = target.pos.x + rightX * (8 + frac * 72) + fwd.x * frac * 22;
            const sy = target.pos.y + 10 + frac * 24 + (Math.random() - 0.5) * 4;
            const sz = target.pos.z + rightZ * (8 + frac * 72) + fwd.z * frac * 22;
            this.spawnSmokePuff(sx, sy, sz, 0, 2.5, 0, 3.2 + frac * 5.8, 18, 3.0, i % 3 === 0 ? 0x62666e : 0x26282e);
            if (i < 16) {
              this.spawnParticle(
                sx + (Math.random() - 0.5) * 8,
                sy + (Math.random() - 0.5) * 6,
                sz + (Math.random() - 0.5) * 8,
                (Math.random() - 0.5) * 32,
                (Math.random() - 0.5) * 24,
                (Math.random() - 0.5) * 32,
                0.75 + Math.random() * 0.65,
                1.2,
                i % 2 === 0 ? 0xffc850 : 0xff6a14,
              );
            }
          }
          // High-altitude corkscrew white-rose missile contrail arcing down right sky
          for (let i = 0; i < 46; i++) {
            const frac = i / 46;
            const spiral = frac * Math.PI * 9.0;
            const mx = this.player.pos.x + fwd.x * (240 + frac * 340) + rightX * (75 + frac * 140) + Math.cos(spiral) * 3.5;
            const my = this.player.pos.y + 38 + frac * 195 + Math.sin(spiral) * 3.5;
            const mz = this.player.pos.z + fwd.z * (240 + frac * 340) + rightZ * (75 + frac * 140);
            this.spawnSmokePuff(mx, my, mz, 0, 0.5, 0, 1.4, 7.2, 3.6, 0xfff0e8);
          }
          this.updateSmokePuffs(0.016);
          this.updateParticles(0.016);
          this.updateExplosions(0.18);
          this.renderScene();
        }
      },
      getAudioDebug: () => this.audio.getDebugState(),
      updateAudioMix: (patch: Partial<AudioMixSettings>) => this.updateAudioMix(patch),
      getPhysicsDebug: () => ({
        iasKts: Number(this.player.iasKts.toFixed(1)),
        tasKts: Number(this.player.tasKts.toFixed(1)),
        mach: Number(this.player.mach.toFixed(3)),
        aoaDeg: Number(this.player.aoaDeg.toFixed(2)),
        sideslipDeg: Number(this.player.sideslipDeg.toFixed(2)),
        vsiMs: Number(this.player.vsiMs.toFixed(2)),
        gLoad: Number(this.player.gLoad.toFixed(2)),
        thrustKn: Number(this.player.thrustKn.toFixed(1)),
        fuelKg: Math.round(this.player.fuelKg),
        massKg: Math.round(this.player.massKg),
        dynamicPressureKpa: Number(this.player.dynamicPressureKpa.toFixed(2)),
        tvcPitch: Number(this.player.tvcPitch.toFixed(2)),
        tvcYaw: Number(this.player.tvcYaw.toFixed(2)),
        gStamina: Number(this.player.gStamina.toFixed(2)),
        blackout: Number(this.player.blackout.toFixed(2)),
        redout: Number(this.player.redout.toFixed(2)),
        groundEffect: Number(this.player.groundEffect.toFixed(2)),
        catapultActive: this.player.catapultActive,
        arrestorEngaged: this.player.arrestorEngaged,
        windKts: Number(this.player.windKts.toFixed(1)),
      }),
      getTelemetry: () => ({
        drawCalls: this.postPipeline ? this.postPipeline.lastSceneDrawCalls : this.renderer.info.render.calls,
        triangles: this.postPipeline ? this.postPipeline.lastSceneTriangles : this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
        fps: this.fpsGovernor.currentFps,
        dpr: this.fpsGovernor.currentDpr,
        internalScale: this.fpsGovernor.currentInternalScale,
        effectiveQuality: this.qualitySettings.effective,
        usePostPipeline: this.usePostPipeline,
        hdriLoaded: Array.from(this.hdriLoadedPresets),
        theater: this.theater,
        atmosphere: this.atmosphere,
        cameraMode: this.cameraMode,
        phase: this.phase,
        isMobile: this.isMobileDevice,
        isSoftwareGl: this.isSoftwareGl,
        floatingOrigin: {
          x: this.floatingOrigin.originX,
          y: this.floatingOrigin.originY,
          z: this.floatingOrigin.originZ,
          rebases: this.floatingOrigin.rebaseCount,
        },
      }),
    };
  }

  private updateFloatingOrigin(): boolean {
    const rebased = this.floatingOrigin.update(
      this.player.pos.x,
      this.player.pos.y,
      this.player.pos.z,
    );
    const ox = this.floatingOrigin.originX;
    const oy = this.floatingOrigin.originY;
    const oz = this.floatingOrigin.originZ;
    _originVec.set(ox, oy, oz);
    this.world.root.position.set(-ox, -oy, -oz);
    if (rebased) {
      this.postPipeline?.invalidateCloudHistory();
    }
    return rebased;
  }

  private setupPostProcessing(width: number, height: number): void {
    const wantsPost =
      this.qualitySettings.enableVolumetricClouds ||
      this.qualitySettings.enableBloom ||
      this.qualitySettings.enableFsrUpscale ||
      this.qualitySettings.enableGodRays;

    if (!wantsPost) {
      this.usePostPipeline = false;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      return;
    }

    if (!this.postPipeline) {
      try {
        this.postPipeline = new CinemaPostProcessPipeline(
          this.renderer,
          width,
          height,
          this.fpsGovernor.currentDpr,
          this.fpsGovernor.currentInternalScale,
          this.atmosphere,
          this.qualitySettings.cloudCheckerboardStep,
          this.qualitySettings.cloudRaySteps,
        );
        this.postPipeline.setTheater(this.theater);
      } catch {
        this.postPipeline = null;
        this.usePostPipeline = false;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        return;
      }
    } else {
      this.postPipeline.setCloudQuality(
        this.qualitySettings.cloudCheckerboardStep,
        this.qualitySettings.cloudRaySteps,
      );
      this.postPipeline.resize(
        width,
        height,
        this.fpsGovernor.currentDpr,
        this.fpsGovernor.currentInternalScale,
      );
      this.postPipeline.setTheater(this.theater);
      this.postPipeline.applyAtmosphere(this.atmosphere);
    }

    this.usePostPipeline = true;
    // CinemaPostProcessPipeline performs ACES Filmic tone mapping + linear->sRGB in its merged final pass;
    // keep renderer linear when rendering into the HDR HalfFloat scene target so we never double-tonemap!
    this.renderer.toneMapping = THREE.NoToneMapping;
  }

  private applyQualityProfile(): void {
    const w = Math.max(this.container.clientWidth, 320);
    const h = Math.max(this.container.clientHeight, 240);
    this.qualitySettings = resolveQualityProfile(
      this.qualityTier,
      this.isMobileDevice,
      this.isSoftwareGl,
      window.devicePixelRatio || 1,
    );
    this.fpsGovernor.reconfigure(
      this.qualitySettings,
      !this.isSoftwareGl && this.qualityTier === 'auto',
    );
    this.renderer.setPixelRatio(this.fpsGovernor.currentDpr);
    this.renderer.shadowMap.enabled = this.qualitySettings.enableShadows;
    this.sunLight.castShadow = this.qualitySettings.enableShadows;
    this.renderer.shadowMap.needsUpdate = true;
    this.world.setMobileMode(this.qualitySettings.mobileCloudShader);
    this.setupPostProcessing(w, h);
    this.emitHudSnapshot();
  }

  public setQualityTier(tier: QualityTier): void {
    this.qualityTier = tier;
    this.applyQualityProfile();
  }

  public cycleQualityTier(): void {
    const order: QualityTier[] = ['auto', 'hyper', 'high', 'ultra', 'mobile60'];
    const idx = (order.indexOf(this.qualityTier) + 1) % order.length;
    this.setQualityTier(order[idx]);
  }

  private rebuildEnvironmentMap(presetKey: AtmospherePreset): void {
    // 1. If real CC0 Poly Haven HDRI PMREM is already cached for this preset, install instantly!
    const cachedHdri = this.hdriEnvTargets[presetKey];
    if (cachedHdri) {
      this.scene.environment = cachedHdri.texture;
      return;
    }

    // 2. Synchronous Frame-0 Rayleigh/Mie Sky PMREM fallback so zero black reflections ever appear
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const p = ATMOSPHERE_PRESETS[presetKey];
    const skyGeo = new THREE.SphereGeometry(50, 24, 16);
    const skyMat = createSkyDomeMaterial(p);
    envScene.add(new THREE.Mesh(skyGeo, skyMat));

    const newRt = pmrem.fromScene(envScene, 0.03);
    if (this.envRenderTarget) {
      this.envRenderTarget.dispose();
    }
    this.envRenderTarget = newRt;
    this.scene.environment = newRt.texture;
    skyGeo.dispose();
    skyMat.dispose();
    pmrem.dispose();

    // 3. Async upgrade to REAL CC0 Poly Haven .hdr Sky PMREM (true unclipped sun luminance & horizon reflections!)
    void buildHdriPmremEnvironment(this.renderer, presetKey).then((hdriRt) => {
      if (!hdriRt) return;
      if (this.disposed) {
        hdriRt.dispose();
        return;
      }
      this.hdriEnvTargets[presetKey] = hdriRt;
      this.hdriLoadedPresets.add(presetKey);
      if (this.atmosphere === presetKey) {
        this.scene.environment = hdriRt.texture;
      }
    });
  }

  private setPhase(next: GamePhase): void {
    this.phase = next;
    document.body.dataset.state = next;
    if (next !== 'playing') {
      this.keys.clear();
      this.mouseLeftDown = false;
      this.mouseRightDown = false;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    }
    this.audio.setPaused(next === 'paused');
    this.emitHudSnapshot();
  }

  public startSortie(startMode: StartMode = 'airborne'): void {
    this.audio.unlock();
    this.lastStartMode = startMode;
    const camMode: CameraMode = startMode === 'cockpit' || startMode === 'coldstart' ? 'cockpit' : 'chase';
    this.cameraMode = camMode;
    this.camera.near = camMode === 'cockpit' ? 0.2 : 1.5;
    this.camera.updateProjectionMatrix();
    this.cockpitRig.root.visible = camMode === 'cockpit';
    this.playerRig.root.visible = camMode !== 'cockpit';
    this.resetFlightState(startMode);
    this.setPhase('playing');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.renderer.domElement.focus?.();
  }

  public restartSortie(): void {
    this.startSortie(this.lastStartMode);
  }

  public returnToTitle(): void {
    this.cameraMode = 'chase';
    this.cockpitRig.root.visible = false;
    this.playerRig.root.visible = true;
    this.resetFlightState('airborne');
    this.setPhase('title');
  }

  public setPaused(paused: boolean): void {
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    this.setPhase(paused ? 'paused' : 'playing');
  }

  public setGameMode(nextMode: GameMode): void {
    if (this.gameMode === nextMode) return;
    this.gameMode = nextMode;
    if (nextMode === 'roam') {
      this.clearEnemies();
      this.clearSquadronRigs();
      this.squadronDirector.members = [];
      this.missiles = [];
      this.projectiles = [];
      this.lockedTargetId = null;
      this.rwrLocked = false;
      this.incomingMissile = false;
      this.player.gStamina = 1.0;
      this.player.blackout = 0;
      this.player.redout = 0;
      this.player.fuelKg = this.player.maxFuelKg;
      if (!this.activeWaypointId) {
        this.activeWaypointId = 'horizon_city';
      }
      this.waveNotice = 'FREE ROAM · 160 KM GIANT WORLD · UNRESTRICTED G';
      this.waveNoticeTimer = 3.6;
    } else if (nextMode === 'squadron') {
      this.clearEnemies();
      this.spawnSquadronAroundPlayer();
      this.spawnWave(1, !this.player.onGround);
      this.waveNotice = 'SQUADRON COMMAND · TAB OR SHIFT+1-6 TO SWAP AIRCRAFT';
      this.waveNoticeTimer = 4.2;
    } else {
      this.clearEnemies();
      this.clearSquadronRigs();
      this.squadronDirector.members = [];
      this.spawnWave(1, !this.player.onGround);
      this.waveNotice = 'DOGFIGHT ARENA · COMPACT ENGAGEMENT ZONE';
      this.waveNoticeTimer = 3.6;
    }
    this.emitHudSnapshot();
  }

  public setActiveWaypoint(landmarkId: string | null): void {
    this.activeWaypointId = landmarkId;
    this.emitHudSnapshot();
  }

  private attachActiveAircraftGlb(
    id: AircraftId,
    rig: PlayerAircraftRig,
    seq: number,
  ): void {
    const spec = getAircraftSpec(id);
    if (!spec.glbUrl) return;
    void loadCatalogAircraftGlb(id, this.maxAniso, this.isSoftwareGl).then((loaded) => {
      if (this.disposed || !loaded || seq !== this.playerRigBuildSeq || this.playerRig !== rig) return;
      rig.attachGlb(loaded.scene, loaded.parts, loaded.gearObjects, {
        yOffset: loaded.yOffset,
        nozzleOffsets: loaded.nozzleOffsets,
        nozzlePositions: loaded.nozzlePositions,
        nozzleScale: loaded.nozzleScale,
        hasAfterburner: loaded.hasAfterburner,
        wingtipOffsets: loaded.wingtipOffsets,
        pylonOffsets: loaded.pylonOffsets,
        hideExternalPylons: loaded.hideExternalPylons,
        strobeOffset: loaded.strobeOffset,
        vaporScale: loaded.vaporScale,
        addFlankerNozzleShrouds: id === 'su30mki',
        addRecessedTurbineGlow: loaded.addRecessedTurbineGlow,
        gearClosedObjects: loaded.gearClosedObjects,
      });
      this.playerGlbReady = true;
      this.syncPlayerMesh();
    });
  }

  private rebuildPlayerRig(id: AircraftId): void {
    this.scene.remove(this.playerRig.root);
    disposeDynamicRig(this.playerRig.root);
    this.activeAircraftId = id;
    this.playerGlbReady = false;
    this.audio.setAircraftProfile(id);
    const nextRig = buildCatalogAircraftRig(id, this.maxAniso, this.shadowTex, this.isSoftwareGl, true);
    nextRig.root.visible = this.cameraMode !== 'cockpit' && this.cameraMode !== 'nose';
    this.playerRig = nextRig;
    this.scene.add(nextRig.root);
    this.attachActiveAircraftGlb(id, nextRig, ++this.playerRigBuildSeq);
    this.syncPlayerMesh();
  }

  private applyAircraftSpecToPlayer(id: AircraftId, preserveRatio = false): void {
    const spec = getAircraftSpec(id);
    const hpRatio = preserveRatio && this.player.maxHp > 0 ? clamp(this.player.hp / this.player.maxHp, 0.2, 1) : 1;
    this.player.maxHp = spec.maxHp;
    this.player.hp = Math.round(spec.maxHp * hpRatio);
    this.player.maxCannonAmmo = spec.maxCannonAmmo;
    this.player.cannonAmmo = spec.maxCannonAmmo;
    this.player.maxMissiles = spec.maxMissiles;
    this.player.missiles = spec.maxMissiles;
    this.player.maxBvrMissiles = spec.maxBvrMissiles;
    this.player.bvrMissiles = spec.maxBvrMissiles;
    this.player.maxFlares = spec.maxFlares;
    this.player.flares = spec.maxFlares;
    this.player.maxChaff = spec.maxChaff;
    this.player.chaff = spec.maxChaff;
    this.player.pylonLoaded = [true, true, true, true];
  }

  public selectAircraft(id: AircraftId): void {
    const spec = getAircraftSpec(id);
    this.rebuildPlayerRig(id);
    this.applyAircraftSpecToPlayer(id, false);
    if (this.gameMode === 'squadron' && this.squadronDirector.members.length > 0) {
      const slot = this.squadronDirector.activeSlot;
      const m = this.squadronDirector.members[slot];
      if (m) {
        m.aircraftId = id;
        m.maxHp = spec.maxHp;
        m.hp = spec.maxHp;
        this.squadronRosterIds[slot] = id;
      }
      this.rebuildSquadronRigs();
    } else if (this.squadronRosterIds.length > 0) {
      this.squadronRosterIds[0] = id;
    }
    this.waveNotice = `ACTIVE AIRFRAME · ${spec.name.toUpperCase()} (${spec.roleLabel.toUpperCase()})`;
    this.waveNoticeTimer = 3.4;
    this.audio.playMechanicalFoley('switch');
    this.emitHudSnapshot();
  }

  private getPlayerPilotState(): SquadronPilotState {
    return {
      pos: { x: this.player.pos.x, y: this.player.pos.y, z: this.player.pos.z },
      vel: { x: this.player.vel.x, y: this.player.vel.y, z: this.player.vel.z },
      speed: this.player.speedMs,
      yaw: this.player.yaw,
      pitch: this.player.pitch,
      roll: this.player.roll,
      throttle: this.player.throttle,
      afterburner: this.player.afterburner,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      fuelKg: this.player.fuelKg,
      missiles: this.player.missiles,
      bvrMissiles: this.player.bvrMissiles,
      cannonAmmo: this.player.cannonAmmo,
    };
  }

  private clearSquadronRigs(): void {
    for (const entry of this.squadronRigs.values()) {
      this.scene.remove(entry.rig.root);
      disposeDynamicRig(entry.rig.root);
    }
    this.squadronRigs.clear();
  }

  private rebuildSquadronRigs(): void {
    this.clearSquadronRigs();
    const ox = this.floatingOrigin.originX;
    const oy = this.floatingOrigin.originY;
    const oz = this.floatingOrigin.originZ;
    for (const m of this.squadronDirector.members) {
      const rig = buildCatalogAircraftRig(m.aircraftId, this.maxAniso, this.shadowTex, this.isSoftwareGl, false);
      rig.root.position.set(m.pos.x - ox, m.pos.y - oy, m.pos.z - oz);
      rig.root.visible = m.alive && m.slot !== this.squadronDirector.activeSlot;
      this.scene.add(rig.root);
      this.squadronRigs.set(m.slot, { aircraftId: m.aircraftId, rig });
      const spec = getAircraftSpec(m.aircraftId);
      if (spec.glbUrl) {
        const slotId = m.slot;
        const planeId = m.aircraftId;
        void loadCatalogAircraftGlb(planeId, this.maxAniso, this.isSoftwareGl).then((loaded) => {
          const cur = this.squadronRigs.get(slotId);
          if (this.disposed || !loaded || !cur || cur.rig !== rig) return;
          rig.attachGlb(loaded.scene, loaded.parts, loaded.gearObjects, {
            yOffset: loaded.yOffset,
            nozzleOffsets: loaded.nozzleOffsets,
            nozzlePositions: loaded.nozzlePositions,
            nozzleScale: loaded.nozzleScale,
            hasAfterburner: loaded.hasAfterburner,
            wingtipOffsets: loaded.wingtipOffsets,
            pylonOffsets: loaded.pylonOffsets,
            hideExternalPylons: loaded.hideExternalPylons,
            strobeOffset: loaded.strobeOffset,
            vaporScale: loaded.vaporScale,
            addFlankerNozzleShrouds: planeId === 'su30mki',
            addRecessedTurbineGlow: loaded.addRecessedTurbineGlow,
            gearClosedObjects: loaded.gearClosedObjects,
          });
        });
      }
    }
  }

  private spawnSquadronAroundPlayer(): void {
    const roster =
      this.squadronRosterIds.length > 0 ? [...this.squadronRosterIds] : [...SQUADRON_PRESETS[0].roster];
    const leadId = roster[0] ?? 'su30mki';
    if (leadId !== this.activeAircraftId) {
      this.rebuildPlayerRig(leadId);
      this.applyAircraftSpecToPlayer(leadId, false);
    }
    this.squadronDirector.spawnSquadron(roster, this.getPlayerPilotState(), 0, (x, z) =>
      getTheaterTerrainHeight(x, z, this.theater),
    );
    this.rebuildSquadronRigs();
  }

  public setSquadronRoster(ids: AircraftId[], activateSquadronMode = false): void {
    const clean = ids.slice(0, 6);
    if (clean.length === 0) return;
    this.squadronRosterIds = clean;
    if (activateSquadronMode) {
      this.gameMode = 'squadron';
      this.spawnSquadronAroundPlayer();
      if (this.enemies.length === 0) {
        this.spawnWave(1, !this.player.onGround);
      }
      this.waveNotice = `SQUADRON DEPLOYED · ${clean.length} AIRCRAFT AIRBORNE · TAB TO SWITCH`;
      this.waveNoticeTimer = 4.0;
    } else if (this.gameMode === 'squadron') {
      this.spawnSquadronAroundPlayer();
      this.waveNotice = `SQUADRON ROSTER UPDATED · ${clean.length} AIRCRAFT`;
      this.waveNoticeTimer = 3.2;
    } else {
      this.selectAircraft(clean[0]);
      return;
    }
    this.audio.playMechanicalFoley('switch');
    this.emitHudSnapshot();
  }

  public setSquadronOrder(order: SquadronOrder): void {
    this.squadronDirector.order = order;
    const labels: Record<SquadronOrder, string> = {
      formation: 'SQUADRON ORDER · REJOIN FORMATION',
      engage: 'SQUADRON ORDER · WEAPONS FREE · ENGAGE HOSTILES',
      guard: 'SQUADRON ORDER · CLOSE ESCORT GUARD',
    };
    this.waveNotice = labels[order];
    this.waveNoticeTimer = 3.0;
    this.audio.playMechanicalFoley('switch');
    this.emitHudSnapshot();
  }

  public switchSquadronSlot(targetSlot: number): void {
    if (this.gameMode !== 'squadron' || this.squadronDirector.members.length <= 1) return;
    const res = this.squadronDirector.swapActiveSlot(targetSlot, this.getPlayerPilotState());
    if (!res) return;

    const inc = res.incomingState;
    const spec = getAircraftSpec(res.aircraftId);
    this.aerobatics.reset();
    this.player.pos.x = inc.pos.x;
    this.player.pos.y = inc.pos.y;
    this.player.pos.z = inc.pos.z;
    this.player.vel.x = inc.vel.x;
    this.player.vel.y = inc.vel.y;
    this.player.vel.z = inc.vel.z;
    this.player.speedMs = inc.speed;
    this.player.yaw = inc.yaw;
    this.player.pitch = inc.pitch;
    this.player.roll = inc.roll;
    this.player.aimYaw = inc.yaw;
    this.player.aimPitch = inc.pitch;
    this.player.throttle = inc.throttle;
    this.player.afterburner = inc.afterburner;
    this.player.onGround = false;
    this.player.gearDown = false;
    this.player.hp = inc.hp;
    this.player.maxHp = inc.maxHp;
    this.player.fuelKg = inc.fuelKg;
    this.player.missiles = inc.missiles;
    this.player.maxMissiles = spec.maxMissiles;
    this.player.bvrMissiles = inc.bvrMissiles;
    this.player.maxBvrMissiles = spec.maxBvrMissiles;
    this.player.cannonAmmo = inc.cannonAmmo;
    this.player.maxCannonAmmo = spec.maxCannonAmmo;
    this.player.altitudeM = inc.pos.y;
    this.player.aglM = Math.max(0, inc.pos.y - getTheaterTerrainHeight(inc.pos.x, inc.pos.z, this.theater));
    this.player.altHoldTargetM = inc.pos.y;

    this.rebuildPlayerRig(res.aircraftId);
    for (const [slot, entry] of this.squadronRigs.entries()) {
      const m = this.squadronDirector.members[slot];
      entry.rig.root.visible = Boolean(m?.alive) && slot !== res.activeSlot;
    }

    this.updateFloatingOrigin();
    this.syncPlayerMesh();
    this.resetCameraRig();
    this.postPipeline?.invalidateCloudHistory();
    this.waveNotice = `PILOTING ${res.callsign} · ${spec.name.toUpperCase()} · PREVIOUS JET ON AI AUTOPILOT`;
    this.waveNoticeTimer = 3.6;
    this.audio.playMechanicalFoley('switch');
    this.emitHudSnapshot();
  }

  public cycleSquadronSlot(): void {
    const next = this.squadronDirector.getNextAliveSlot();
    if (next !== null) {
      this.switchSquadronSlot(next);
    }
  }

  public fastTravelToLandmark(landmarkId: string): void {
    const lm = WORLD_LANDMARKS.find((w) => w.id === landmarkId);
    if (!lm) return;
    this.aerobatics.reset();
    // Arrive 1.8 km south of the landmark heading straight North (yaw = 0) at 215 m/s so the skyline/biome fills the view!
    const destX = lm.x;
    const destZ = lm.z + 1850;
    const groundY = getTheaterTerrainHeight(destX, destZ, this.theater);
    const destY = Math.max(lm.y + 420, groundY + 380, 440);

    this.player.pos.x = destX;
    this.player.pos.y = destY;
    this.player.pos.z = destZ;
    this.player.yaw = 0;
    this.player.pitch = -0.04;
    this.player.roll = 0;
    this.player.aimYaw = 0;
    this.player.aimPitch = -0.04;
    this.player.speedMs = 215;
    this.player.vel.x = 0;
    this.player.vel.y = 0;
    this.player.vel.z = -215;
    this.player.throttle = 0.85;
    this.player.afterburner = 0;
    this.player.onGround = false;
    this.player.gearDown = false;
    this.player.altitudeM = destY;
    this.player.aglM = Math.max(0, destY - groundY);
    this.player.altHoldTargetM = destY;
    this.activeWaypointId = lm.id;

    if (this.gameMode === 'squadron') {
      this.spawnSquadronAroundPlayer();
    }
    this.updateFloatingOrigin();
    this.syncPlayerMesh();
    this.resetCameraRig();
    this.postPipeline?.invalidateCloudHistory();
    this.waveNotice = `FAST TRAVEL · APPROACHING ${lm.name}`;
    this.waveNoticeTimer = 3.8;
    this.audio.playMechanicalFoley('switch');
    this.emitHudSnapshot();
  }

  private getOrBuildWorld(theater: MapTheater, maxAniso: number): WorldEnvironmentRig {
    let rig = this.worldsByTheater[theater];
    if (!rig) {
      rig =
        theater === 'newyork'
          ? buildNewYorkWorld(maxAniso, this.atmosphere)
          : buildLohegaonWorld(maxAniso, this.atmosphere);
      this.worldsByTheater[theater] = rig;
    }
    rig.applyAtmosphere(this.atmosphere);
    rig.setMobileMode(this.qualitySettings.mobileCloudShader);
    return rig;
  }

  public setTheater(nextTheater: MapTheater): void {
    if (this.theater === nextTheater) return;
    this.scene.remove(this.world.root);
    this.theater = nextTheater;
    const maxAniso = Math.min(this.renderer.capabilities.getMaxAnisotropy(), this.isMobileDevice ? 4 : 8);
    this.world = this.getOrBuildWorld(nextTheater, maxAniso);
    this.scene.add(this.world.root);
    this.postPipeline?.setTheater(nextTheater);
    this.postPipeline?.invalidateCloudHistory();

    const startMode: StartMode = this.phase === 'title' ? 'airborne' : this.lastStartMode;
    this.resetFlightState(startMode);
    this.emitHudSnapshot();
  }

  private resetFlightState(startMode: StartMode = 'airborne'): void {
    const airborne = startMode === 'airborne' || startMode === 'cockpit';
    const isColdStart = startMode === 'coldstart';
    if (startMode === 'carrier' && this.theater === 'lohegaon') {
      this.player = createCarrierStartPlayerState();
    } else if (airborne) {
      this.player = createAirbornePlayerState(this.theater);
      if (this.theater === 'lohegaon') {
        // Place airborne start overlooking Runway 28 & Titan Mega Power Plant toward the alpine peaks!
        this.player.pos = { x: 650, y: 980, z: 320 };
        this.player.altitudeM = 980;
        this.player.aglM = 980;
        this.player.altHoldTargetM = 980;
      }
    } else {
      this.player = createInitialPlayerState(this.theater);
    }
    this.applyAircraftSpecToPlayer(this.activeAircraftId, false);
    this.chairFly = createDefaultChairFlySystems(isColdStart);
    this.hoveredCockpitControlId = null;
    this.hoveredCockpitControlSource = null;
    this.leftHandHoverTarget = null;
    this.rightHandHoverTarget = null;
    this.prevRightHandMode = 'IDLE';
    this.prevHandAfterburner = false;
    if (isColdStart) {
      this.player.throttle = 0;
      this.player.engineSpool = 0;
      this.player.afterburner = 0;
      this.player.hydraulicPsi = 0;
      this.player.electricalVolts = 0;
      this.player.wheelBrakes = true;
    }
    this.wave = 1;
    this.kills = 0;
    this.scoreSl = 0;
    this.defeatReason = null;
    this.waveNotice = isColdStart
      ? 'COLD & DARK RAMP · BATT → APU → FUEL L/R → START L/R → CANOPY'
      : this.gameMode === 'roam'
        ? startMode === 'carrier'
          ? 'FREE ROAM · CVN-69 CATAPULT · NO G-LIMIT · PRESS N FOR MAP'
          : 'FREE ROAM · 160 KM WORLD · NO G-LIMIT · PRESS N FOR MAP'
        : this.gameMode === 'squadron'
          ? 'SQUADRON COMMAND · TAB OR SHIFT+1-6 TO SWITCH AIRCRAFT'
          : startMode === 'carrier'
            ? 'USS EISENHOWER CVN-69 · CATAPULT LAUNCH READY'
            : airborne
              ? 'DOGFIGHT ARENA · ENGAGE HOSTILE SQUADRON'
              : 'AIRBASE RWY 28 · CLEARED FOR TAKEOFF';
    this.waveNoticeTimer = isColdStart ? 6.5 : 3.8;
    this.waveClearDelay = 0;
    this.projectiles = [];
    this.missiles = [];
    this.flares = [];
    this.killFeed = [];
    this.lockedTargetId = null;
    this.manualTargetLockTimer = 0;
    this.seekerLockProgress = 0;
    this.enemyMissileGlobalCooldown = 4.5;
    this.playerDamageGraceTimer = 0;
    this.zoomToggleOn = false;
    this.targetFov = 64;
    this.currentFov = 64;
    this.mouseNormX = 0;
    this.mouseNormY = 0;
    this.mouseActive = false;
    this.freeLookYaw = 0;
    this.freeLookPitch = 0;
    this.hasPrevTips = false;
    this.catapultFoleyFired = false;
    this.aerobatics.reset();
    this.manualPsm.reset();
    this.psmEnabled = false;
    this.followTrackMode = 'off';
    this.targetTrackCam = false;
    this.trackedWingmanSlot = null;
    this.lastFollowTrackStatus = null;
    this.lastFollowTrackTargetName = null;
    this.slowMo = false;
    this.angelFlareRemaining = 0;
    this.angelFlareTimer = 0;
    this.stuntNotice = null;
    this.stuntNoticeTimer = 0;
    this.flybyAnchored = false;
    this.flybyWhooshFired = false;

    // Clear active smoke puffs & explosions
    for (let i = 0; i < MAX_SMOKE; i++) {
      this.smokePool[i].active = false;
      this.smokeAlphaAttr.setX(i, 0);
    }
    this.smokeAlphaAttr.needsUpdate = true;

    for (const ex of this.explosions) {
      ex.active = false;
      ex.shockMesh.visible = false;
      ex.fireMeshA.visible = false;
      ex.fireMeshB.visible = false;
    }

    this.clearEnemies();
    this.clearSquadronRigs();
    this.squadronDirector.members = [];
    this.floatingOrigin.reset();
    this.updateFloatingOrigin();
    if (this.gameMode === 'squadron') {
      this.spawnSquadronAroundPlayer();
    }
    this.spawnWave(1, airborne);
    this.syncPlayerMesh();
    this.resetCameraRig();
  }

  private clearEnemies(): void {
    for (const rig of this.enemyRigs.values()) {
      this.scene.remove(rig.root);
      disposeDynamicRig(rig.root);
    }
    this.enemyRigs.clear();
    this.enemies = [];
  }

  private spawnWave(waveNum: number, airborneStart = false): void {
    this.wave = waveNum;
    if (this.gameMode === 'roam') {
      return;
    }
    const maxAniso = Math.min(this.renderer.capabilities.getMaxAnisotropy(), this.isMobileDevice ? 4 : 8);
    const spawned = spawnEnemySquadron(waveNum, this.nextEntityId, airborneStart, this.theater, this.gameMode);
    this.nextEntityId += spawned.length + 1;
    const ox = this.floatingOrigin.originX;
    const oy = this.floatingOrigin.originY;
    const oz = this.floatingOrigin.originZ;

    for (const unit of spawned) {
      this.enemies.push(unit);
      const rig = buildHostileFighter(unit.archetype, maxAniso);
      rig.root.position.set(unit.pos.x - ox, unit.pos.y - oy, unit.pos.z - oz);
      this.scene.add(rig.root);
      this.enemyRigs.set(unit.id, rig);

      void loadHostileGlb(unit.archetype, maxAniso).then((loaded) => {
        if (!this.disposed && loaded && this.enemyRigs.get(unit.id) === rig) {
          rig.attachGlb(loaded.scene, loaded.bodyMaterials);
        }
      });
    }

    if (waveNum > 1) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 35);
      this.player.fuelKg = Math.min(
        this.player.maxFuelKg,
        this.player.fuelKg + this.player.maxFuelKg * 0.35,
      );
      this.player.cannonAmmo = this.player.maxCannonAmmo;
      this.player.missiles = this.player.maxMissiles;
      this.player.bvrMissiles = this.player.maxBvrMissiles;
      this.player.flares = this.player.maxFlares;
      this.player.chaff = this.player.maxChaff;
      this.player.pylonLoaded = [true, true, true, true];
      const hasAce = spawned.some((u) => u.isAce);
      this.waveNotice = hasAce
        ? `WARNING · PW-MK.I CRIMSON-1 ACE INBOUND · HULL REPAIRED`
        : `WAVE ${waveNum} INBOUND · HULL REPAIRED & ORDNANCE RESUPPLIED`;
      this.waveNoticeTimer = 4.6;
      this.audio.playRearmChime();
      if (hasAce) {
        this.audio.triggerVoiceCallout('ACE_ALERT');
      }
    }
  }

  public setAtmosphere(preset: AtmospherePreset): void {
    const safePreset: AtmospherePreset = ATMOSPHERE_PRESETS[preset] ? preset : 'daylight';
    this.atmosphere = safePreset;
    const p = ATMOSPHERE_PRESETS[safePreset];
    this.world.applyAtmosphere(safePreset);
    this.sunLight.color.copy(p.sunColor);
    this.sunLight.intensity = p.sunIntensity;
    this.hemiLight.color.copy(p.hemiSky);
    this.hemiLight.groundColor.copy(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity;
    this.rimLight.color.copy(
      safePreset === 'cordium'
        ? new THREE.Color(0xff6b24)
        : safePreset === 'dawn'
          ? new THREE.Color(0xffa672)
          : safePreset === 'night'
            ? new THREE.Color(0x7ca2d6)
            : safePreset === 'twilight'
              ? p.sunColor
              : p.glow,
    );
    this.rimLight.intensity =
      safePreset === 'cordium'
        ? 2.85
        : safePreset === 'dawn'
          ? 1.75
          : safePreset === 'twilight'
            ? 1.45
            : safePreset === 'night'
              ? 0.55
              : 1.05;
    this.rimLight.position.set(p.sunDir.x * 120, safePreset === 'cordium' ? 7.5 : 10, p.sunDir.z * 120);
    // Physically calibrated HDRI IBL intensity per time-of-day so aircraft undersides stay sculpted & legible
    this.scene.environmentIntensity =
      safePreset === 'daylight'
        ? 0.78
        : safePreset === 'dawn'
          ? 0.62
          : safePreset === 'cordium'
            ? 0.52
            : safePreset === 'twilight'
              ? 0.44
              : 0.22;
    this.renderer.toneMappingExposure = p.exposure;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(p.fog);
      this.scene.fog.density = p.fogDensity;
    }
    this.smokeMat.uniforms.uSunDir.value.copy(p.sunDir).normalize();
    this.smokeMat.uniforms.uSunColor.value.copy(p.sunColor);
    this.smokeMat.uniforms.uShadowColor.value.copy(p.hemiGround);
    this.rebuildEnvironmentMap(safePreset);
    this.postPipeline?.applyAtmosphere(safePreset);
    this.emitHudSnapshot();
  }

  public cycleAtmosphere(): void {
    const order: AtmospherePreset[] = ['daylight', 'dawn', 'cordium', 'twilight', 'night'];
    const idx = (order.indexOf(this.atmosphere) + 1) % order.length;
    this.setAtmosphere(order[idx]);
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.camera.near = mode === 'cockpit' ? 0.2 : 1.5;
    this.camera.updateProjectionMatrix();
    this.cockpitRig.root.visible = mode === 'cockpit';
    this.playerRig.root.visible = mode !== 'cockpit' && mode !== 'nose';
    if (mode === 'flyby') {
      this.flybyAnchored = false;
      this.flybyWhooshFired = false;
    }
    this.postPipeline?.invalidateCloudHistory();
    this.audio.playMechanicalFoley('switch');
    this.emitHudSnapshot();
  }

  public cycleCamera(): void {
    const order: CameraMode[] = ['chase', 'cockpit', 'nose', 'orbit', 'flyby'];
    const idx = (order.indexOf(this.cameraMode) + 1) % order.length;
    this.setCameraMode(order[idx]);
  }

  // -------------------------------------------------------------------------
  // Aerobatic Tricks, Cut-Ups & Airshow Sandbox Features
  // -------------------------------------------------------------------------
  private showStuntNotice(text: string, duration = 2.8): void {
    this.stuntNotice = text;
    this.stuntNoticeTimer = duration;
  }

  public triggerManeuver(id: AerobaticManeuverId): void {
    this.audio.unlock();
    if (this.phase !== 'playing') return;
    const res = this.aerobatics.start(id, this.player, this.theater);
    this.audio.playMechanicalFoley('switch');
    this.showStuntNotice(res.notice, 3.0);
    this.emitHudSnapshot();
  }

  public cancelManeuver(): void {
    if (!this.aerobatics.isActive()) return;
    this.aerobatics.cancel(this.player);
    this.audio.playMechanicalFoley('switch');
    this.showStuntNotice('MANUAL FLIGHT CONTROL RESTORED', 1.8);
    this.emitHudSnapshot();
  }

  public cycleSmokeMode(): void {
    this.audio.unlock();
    const order: AirshowSmokeMode[] = ['off', 'tricolor', 'white', 'crimson'];
    const next = order[(order.indexOf(this.smokeMode) + 1) % order.length];
    this.smokeMode = next;
    this.audio.playMechanicalFoley('switch');
    const labels: Record<AirshowSmokeMode, string> = {
      off: 'AIRSHOW SMOKE PODS · OFF',
      tricolor: 'IAF TRICOLOR AIRSHOW SMOKE · ON',
      white: 'WHITE AEROBATIC SMOKE · ON',
      crimson: 'CRIMSON CORDIUM SMOKE · ON',
    };
    this.showStuntNotice(labels[next], 2.2);
    this.emitHudSnapshot();
  }

  public triggerAngelFlares(): void {
    this.audio.unlock();
    if (this.phase !== 'playing') return;
    this.angelFlareRemaining = 8; // 8 symmetrical pairs = 16 glowing Angel Wing flares!
    this.angelFlareTimer = 0;
    this.angelFlareStep = 0;
    this.showStuntNotice('ANGEL FLARES · SHOWTIME SALVO', 2.4);
    this.emitHudSnapshot();
  }

  public toggleSlowMo(): void {
    this.audio.unlock();
    this.slowMo = !this.slowMo;
    this.audio.playMechanicalFoley('switch');
    this.showStuntNotice(
      this.slowMo ? 'CINEMATIC SLOW-MO · 0.35x' : 'REAL-TIME FLIGHT · 1.0x',
      2.0,
    );
    this.emitHudSnapshot();
  }

  public triggerMachBoost(): void {
    this.audio.unlock();
    if (this.phase !== 'playing') return;
    if (this.player.onGround) {
      this.player.throttle = 1.15;
      this.showStuntNotice('FULL WEP AFTERBURNER ENGAGED', 2.0);
      this.emitHudSnapshot();
      return;
    }
    this.player.throttle = 1.15;
    this.player.engineSpool = 1.15;
    this.player.afterburner = 1.0;
    this.player.airbrakeOn = false;
    const q = this.aerobatics.getAttitudeQuaternion();
    if (q) {
      _v1.set(0, 0, -1).applyQuaternion(q).normalize();
    } else {
      const f = forwardFromYawPitch(this.player.yaw, this.player.pitch);
      _v1.set(f.x, f.y, f.z).normalize();
    }
    const targetSpd = Math.max(this.player.speedMs + 125, 445); // ~Mach 1.32 blistering supersonic punch!
    this.player.vel.x = _v1.x * targetSpd;
    this.player.vel.y = _v1.y * targetSpd;
    this.player.vel.z = _v1.z * targetSpd;
    this.player.speedMs = targetSpd;
    this.player.sonicBoomTriggered = true;
    this.triggerSonicBoomFeedback(0.46);
    this.showStuntNotice('MACH 1.3+ OVERDRIVE · SONIC BOOM', 2.6);
    this.emitHudSnapshot();
  }

  private triggerSonicBoomFeedback(traumaAdd = 0.36): void {
    this.sonicBoomPulse = 1.0;
    this.player.shakeTrauma = Math.min(1, this.player.shakeTrauma + traumaAdd);
    this.audio.playSonicBoom();

    // Physical Prandtl-Glauert shockwave condensation ring burst around the fuselage & wings
    const fwd = forwardFromYawPitch(this.player.yaw, this.player.pitch);
    const rightX = Math.cos(this.player.yaw);
    const rightZ = -Math.sin(this.player.yaw);
    const px = this.player.pos.x - fwd.x * 2.5;
    const py = this.player.pos.y;
    const pz = this.player.pos.z - fwd.z * 2.5;
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      this.spawnSmokePuff(
        px + rightX * ca * 5.2,
        py + sa * 3.6,
        pz + rightZ * ca * 5.2,
        rightX * ca * 14 - fwd.x * 18,
        sa * 10 - fwd.y * 18,
        rightZ * ca * 14 - fwd.z * 18,
        3.2,
        13.5,
        0.52,
        0xeef5ff,
      );
    }
  }

  private getActiveAttitudeQuaternion(): THREE.Quaternion | null {
    return this.aerobatics.getAttitudeQuaternion() ?? this.manualPsm.getAttitudeQuaternion();
  }

  private resolveTrackedTarget(): TrackableTarget | null {
    // 1. Check explicitly tracked friendly wingman slot (Squadron mode)
    if (this.trackedWingmanSlot !== null && this.gameMode === 'squadron') {
      const member = this.squadronDirector.members[this.trackedWingmanSlot];
      if (member && member.alive && member.slot !== this.squadronDirector.activeSlot) {
        return {
          id: -(member.slot + 1),
          callsign: member.callsign,
          isFriendly: true,
          pos: member.pos,
          vel: member.vel,
          speedMs: member.speed,
        };
      }
      this.trackedWingmanSlot = null;
    }

    // 2. Check locked hostile enemy
    if (this.lockedTargetId !== null) {
      const enemy = this.enemies.find(
        (e) => e.id === this.lockedTargetId && e.alive && e.dyingTimer <= 0,
      );
      if (enemy) {
        return {
          id: enemy.id,
          callsign: enemy.callsign,
          isFriendly: false,
          pos: enemy.pos,
          vel: enemy.vel,
          speedMs: enemy.speedMs,
        };
      }
    }
    return null;
  }

  private autoAcquireTrackTarget(): TrackableTarget | null {
    const existing = this.resolveTrackedTarget();
    if (existing) return existing;

    // Try nearest live hostile first
    const nextEnemyId = selectNextTargetId(this.enemies, null, this.player.pos);
    if (nextEnemyId !== null) {
      this.lockedTargetId = nextEnemyId;
      this.trackedWingmanSlot = null;
      this.manualTargetLockTimer = 10.0;
      this.seekerLockProgress = Math.max(this.seekerLockProgress, 0.35);
      return this.resolveTrackedTarget();
    }

    // Fallback in Squadron mode: track nearest live friendly wingman for formation flying!
    if (this.gameMode === 'squadron' && this.squadronDirector.members.length > 1) {
      let bestSlot: number | null = null;
      let bestDistSq = Infinity;
      for (const m of this.squadronDirector.members) {
        if (!m.alive || m.slot === this.squadronDirector.activeSlot) continue;
        const dx = m.pos.x - this.player.pos.x;
        const dy = m.pos.y - this.player.pos.y;
        const dz = m.pos.z - this.player.pos.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestSlot = m.slot;
        }
      }
      if (bestSlot !== null) {
        this.trackedWingmanSlot = bestSlot;
        return this.resolveTrackedTarget();
      }
    }

    return null;
  }

  public selectTargetById(targetId: number, isFriendly = false): void {
    this.audio.unlock();
    if (isFriendly) {
      const member = this.squadronDirector.members[targetId];
      if (!member || !member.alive || member.slot === this.squadronDirector.activeSlot) return;
      this.trackedWingmanSlot = targetId;
      this.audio.playMechanicalFoley('switch');
      this.showStuntNotice(`TRACKING WINGMAN · ${member.callsign}`, 2.0);
      this.emitHudSnapshot();
      return;
    }
    const enemy = this.enemies.find((e) => e.id === targetId && e.alive && e.dyingTimer <= 0);
    if (!enemy) return;
    this.trackedWingmanSlot = null;
    this.lockedTargetId = enemy.id;
    this.manualTargetLockTimer = 12.0;
    this.seekerLockProgress = Math.max(this.seekerLockProgress, 0.38);
    this.audio.playMechanicalFoley('switch');
    this.showStuntNotice(`TARGET LOCKED · ${enemy.callsign}`, 1.8);
    this.emitHudSnapshot();
  }

  public cycleTarget(): void {
    this.trackedWingmanSlot = null;
    const nextId = selectNextTargetId(this.enemies, this.lockedTargetId, this.player.pos);
    if (nextId !== null) {
      this.lockedTargetId = nextId;
      this.manualTargetLockTimer = 8.0;
      this.seekerLockProgress = Math.max(this.seekerLockProgress, 0.32);
      this.audio.playMechanicalFoley('switch');
      this.emitHudSnapshot();
    } else if (this.gameMode === 'squadron' && this.squadronDirector.members.length > 1) {
      // Cycle friendly wingmen if no hostiles are up
      const aliveWingmen = this.squadronDirector.members.filter(
        (m) => m.alive && m.slot !== this.squadronDirector.activeSlot,
      );
      if (aliveWingmen.length > 0) {
        const curIdx = aliveWingmen.findIndex((m) => m.slot === this.trackedWingmanSlot);
        const next = aliveWingmen[(curIdx + 1) % aliveWingmen.length];
        this.trackedWingmanSlot = next.slot;
        this.audio.playMechanicalFoley('switch');
        this.showStuntNotice(`TRACKING WINGMAN · ${next.callsign}`, 2.0);
        this.emitHudSnapshot();
      }
    }
  }

  public toggleZoom(): void {
    this.zoomToggleOn = !this.zoomToggleOn;
    this.targetFov = this.zoomToggleOn ? 24 : 64;
    this.emitHudSnapshot();
  }

  public toggleInvertY(): void {
    this.invertY = !this.invertY;
    try {
      window.localStorage.setItem('lohegaon28_invert_y', this.invertY ? '1' : '0');
    } catch {
      // ignore
    }
    this.emitHudSnapshot();
  }

  public toggleControlMode(): void {
    this.controlMode = this.controlMode === 'assisted' ? 'pro' : 'assisted';
    try {
      window.localStorage.setItem('lohegaon28_ctrl_mode', this.controlMode);
    } catch {
      // ignore
    }
    this.emitHudSnapshot();
  }

  public setControlSensitivity(val: number): void {
    this.controlSensitivity = clamp(val, 0.5, 1.8);
    try {
      window.localStorage.setItem('lohegaon28_ctrl_sens', this.controlSensitivity.toFixed(2));
    } catch {
      // ignore
    }
    this.emitHudSnapshot();
  }

  public setFollowTrackMode(mode: FollowTrackMode): void {
    this.audio.unlock();
    if (mode === 'off') {
      this.followTrackMode = 'off';
      this.targetTrackCam = false;
      this.lastFollowTrackStatus = null;
      this.audio.playMechanicalFoley('switch');
      this.showStuntNotice('FOLLOW-TRACK DISENGAGED · MANUAL', 1.6);
      this.emitHudSnapshot();
      return;
    }

    if (this.player.onGround && mode === 'pursuit') {
      this.showStuntNotice('AIRBORNE REQUIRED FOR AUTO FOLLOW-TRACK', 2.2);
      this.emitHudSnapshot();
      return;
    }

    const acquired = this.autoAcquireTrackTarget();
    if (!acquired) {
      this.followTrackMode = 'off';
      this.targetTrackCam = false;
      this.showStuntNotice('NO AIRCRAFT IN SECTOR TO TRACK', 2.0);
      this.emitHudSnapshot();
      return;
    }

    if (mode === 'pursuit' && this.aerobatics.isActive()) {
      this.aerobatics.cancel(this.player);
    }
    this.followTrackMode = mode;
    this.targetTrackCam = mode === 'padlock';
    this.audio.playMechanicalFoley('switch');
    this.showStuntNotice(
      mode === 'pursuit'
        ? `FOLLOW-TRACK PURSUIT · ${acquired.callsign}`
        : `PADLOCK CAMERA · ${acquired.callsign}`,
      2.2,
    );
    this.emitHudSnapshot();
  }

  public cycleFollowTrackMode(): void {
    const next: FollowTrackMode =
      this.followTrackMode === 'off'
        ? 'pursuit'
        : this.followTrackMode === 'pursuit'
          ? 'padlock'
          : 'off';
    this.setFollowTrackMode(next);
  }

  public toggleTargetTrackCam(): void {
    this.cycleFollowTrackMode();
  }

  public togglePsmMode(): void {
    this.setPsmMode(!this.psmEnabled);
  }

  public setPsmMode(enabled: boolean): void {
    this.audio.unlock();
    if (enabled && this.player.onGround) {
      this.showStuntNotice('TAKE OFF FIRST · PSM COBRA REQUIRES FLIGHT', 2.0);
      this.emitHudSnapshot();
      return;
    }
    this.psmEnabled = enabled;
    if (enabled) {
      if (this.aerobatics.isActive()) this.aerobatics.cancel(this.player);
      if (this.followTrackMode === 'pursuit') this.followTrackMode = 'off';
      this.manualPsm.engageFromPlayer(this.player);
      this.showStuntNotice('PSM COBRA OVERRIDE · PULL STICK BACK FOR 110° AOA', 2.6);
    } else {
      this.showStuntNotice('KSU-941 FBW RESTORED', 1.6);
    }
    this.audio.playMechanicalFoley('detent');
    this.emitHudSnapshot();
  }

  public setTouchControlsActive(active: boolean): void {
    this.touchControlsActive = active;
    if (active) {
      this.mouseActive = false;
      this.mouseLeftDown = false;
      this.mouseRightDown = false;
    }
  }

  public adjustTouchFreeLook(dYawRad: number, dPitchRad: number): void {
    this.freeLookYaw = clamp(this.freeLookYaw + dYawRad, -2.5, 2.5);
    this.freeLookPitch = clamp(this.freeLookPitch + dPitchRad, -0.75, 1.05);
  }

  public resetTouchFreeLook(): void {
    this.freeLookYaw = 0;
    this.freeLookPitch = 0;
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.emitHudSnapshot();
  }

  public updateAudioMix(patch: Partial<AudioMixSettings>): void {
    this.audio.unlock();
    this.audio.updateMixSettings(patch);
    this.emitHudSnapshot();
  }

  public subscribeAudioStudio(listener: (state: import('./audioEngine').AudioStudioState) => void): () => void {
    return this.audio.subscribeStudioState(listener);
  }

  public setAudioMode(mode: import('./audioEngine').AudioStudioMode): void {
    this.audio.unlock();
    this.audio.setAudioMode(mode);
  }

  public async generateAiVoicePack(): Promise<void> {
    await this.audio.generateAiVoicePack();
  }

  public async generateLyriaScorePack(proMode = false): Promise<void> {
    await this.audio.generateLyriaScorePack(proMode);
  }

  public buildWsoTelemetryBrief(): string {
    const altM = Math.max(0, Math.round(this.player.altitudeM));
    const speedKts = Math.round(this.player.iasKts);
    const mach = this.player.mach.toFixed(2);
    const hdg = ((Math.round(this.player.headingDeg) % 360) + 360) % 360;
    const fuelPct = Math.round((this.player.fuelKg / Math.max(1, this.player.maxFuelKg)) * 100);
    const aliveEnemies = this.enemies.filter((e) => e.alive);
    let banditNote = 'No bandits on radar';
    if (aliveEnemies.length > 0) {
      const distOf = (p: { x: number; y: number; z: number }) =>
        Math.hypot(p.x - this.player.pos.x, p.y - this.player.pos.y, p.z - this.player.pos.z);
      let nearest = aliveEnemies[0];
      let bestD = distOf(nearest.pos);
      for (const e of aliveEnemies) {
        const d = distOf(e.pos);
        if (d < bestD) {
          bestD = d;
          nearest = e;
        }
      }
      const dx = nearest.pos.x - this.player.pos.x;
      const dz = nearest.pos.z - this.player.pos.z;
      const brg = Math.round(((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360);
      banditNote = `${aliveEnemies.length} bandits, nearest ${nearest.callsign} bearing ${String(brg).padStart(3, '0')}° at ${(bestD / 1000).toFixed(1)} km, alt ${Math.round(nearest.pos.y)}m`;
    }
    const rwr = this.incomingMissile ? 'MISSILE LAUNCH WARNING' : this.rwrLocked ? 'RADAR LOCK' : 'CLEAR';
    return `Alt ${altM}m, IAS ${speedKts} kts (Mach ${mach}), HDG ${String(hdg).padStart(3, '0')}°, ${this.player.gLoad.toFixed(1)}G, Fuel ${fuelPct}%, Weapon ${this.player.weaponMode.toUpperCase()} (${this.player.missiles} R-73 / ${this.player.bvrMissiles} Astra / ${this.player.cannonAmmo} 30mm), Flares ${this.player.flares}, RWR ${rwr}, Picture: ${banditNote}.`;
  }

  public async startWsoPtt(): Promise<void> {
    await this.audio.startWsoPtt(this.buildWsoTelemetryBrief());
  }

  public stopWsoPtt(): void {
    this.audio.stopWsoPtt();
  }

  public disconnectWso(): void {
    this.audio.disconnectWso();
  }

  public togglePointerLock(): void {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    } else {
      this.renderer.domElement.requestPointerLock?.();
    }
  }

  public async enableWebcam(deviceId?: string): Promise<boolean> {
    // CRITICAL: Trigger getUserMedia() synchronously FIRST while click user activation is fresh,
    // before React re-renders or opens overlays!
    const startPromise = this.handTracker.start(deviceId);
    this.handCalibrationOpen = true;
    this.emitHudSnapshot();
    const ok = await startPromise;
    this.emitHudSnapshot();
    return ok;
  }

  public getCameraEnvironment(): CameraEnvironmentInfo {
    return this.handTracker.getCameraEnvironment();
  }

  public disableWebcam(): void {
    this.handTracker.stop();
    this.handCalibrationOpen = false;
    this.emitHudSnapshot();
  }

  public async toggleWebcam(): Promise<void> {
    if (this.handTracker.getLatestSample().active) {
      if (this.handCalibrationOpen) {
        this.handCalibrationOpen = false;
      } else {
        this.handTracker.stop();
      }
      this.emitHudSnapshot();
    } else {
      await this.enableWebcam();
    }
  }

  public async listCameras(): Promise<Array<{ deviceId: string; label: string }>> {
    return this.handTracker.listCameras();
  }

  public preloadHandModel(): Promise<boolean> {
    return this.handTracker.preloadModel();
  }

  public setHandCalibrationOpen(open: boolean): void {
    this.handCalibrationOpen = open;
    if (open) {
      this.mouseLeftDown = false;
      void this.handTracker.preloadModel();
    }
    this.emitHudSnapshot();
  }

  public calibrateWebcam(): void {
    this.handTracker.calibrateCenter();
    this.handCalibrationOpen = false;
    this.audio.playMechanicalFoley('switch');
    this.showStuntNotice('CHAIR POSTURE CALIBRATED · HOTAS ZEROED', 2.4);
    this.emitHudSnapshot();
  }

  public getWebcamVideo(): HTMLVideoElement | null {
    return this.handTracker.getVideoElement();
  }

  public getHandTrackerSample(): HandTrackSample {
    return this.handTracker.getLatestSample();
  }

  public updateChairFlySystem(patch: Partial<ChairFlySystems>): void {
    this.chairFly = { ...this.chairFly, ...patch };
    this.audio.playMechanicalFoley('switch');
    this.emitHudSnapshot();
  }

  private triggerSafeEjection(): void {
    if (this.chairFly.ejected) return;
    this.chairFly = {
      ...this.chairFly,
      ejected: true,
      canopyClosed: false,
      canopyAngle: 1.0,
      ejectPullProgress: 1,
    };
    this.audio.playMechanicalFoley('eject');
    this.defeatReason = 'K-36DM ZERO-ZERO EJECTION · PILOT SAFE UNDER CHUTE';
    this.finishGameOver();
  }

  public activateCockpitControl(controlId: string): boolean {
    this.audio.unlock();
    const cf = this.chairFly;
    switch (controlId) {
      // Zone C: Left Front Flight Controls
      case 'gear_lever': {
        if (!this.player.onGround || this.player.iasKts < 10) {
          this.player.gearDown = !this.player.gearDown;
          this.audio.playMechanicalFoley('gear');
          this.showStuntNotice(this.player.gearDown ? 'LANDING GEAR · DOWN' : 'LANDING GEAR · UP', 1.8);
        }
        break;
      }
      case 'flaps_lever': {
        this.cycleFlaps();
        this.showStuntNotice(`FLAPS · ${this.player.flaps.toUpperCase()}`, 1.6);
        break;
      }
      case 'parking_brake': {
        this.chairFly = { ...cf, parkingBrake: !cf.parkingBrake };
        this.audio.playMechanicalFoley('brake');
        this.showStuntNotice(this.chairFly.parkingBrake ? 'PARKING BRAKE · SET' : 'PARKING BRAKE · RELEASED', 1.8);
        break;
      }
      case 'tailhook': {
        this.chairFly = { ...cf, tailhookDown: !cf.tailhookDown };
        this.audio.playMechanicalFoley('gear');
        this.showStuntNotice(this.chairFly.tailhookDown ? 'ARRESTOR HOOK · DOWN' : 'ARRESTOR HOOK · STOWED', 1.8);
        break;
      }
      case 'airbrake_switch': {
        this.player.airbrakeOn = !this.player.airbrakeOn;
        this.audio.playMechanicalFoley('brake');
        this.showStuntNotice(this.player.airbrakeOn ? 'AIRBRAKE · EXTENDED' : 'AIRBRAKE · RETRACTED', 1.6);
        break;
      }
      case 'canopy_latch': {
        this.chairFly = { ...cf, canopyClosed: !cf.canopyClosed };
        this.audio.playMechanicalFoley('canopy');
        this.showStuntNotice(this.chairFly.canopyClosed ? 'CANOPY · CLOSING & LOCKED' : 'CANOPY · OPENING', 2.0);
        break;
      }

      // Zone D: UFC & Glareshield
      case 'master_caution': {
        this.chairFly = { ...cf, masterCautionActive: false };
        this.audio.playMechanicalFoley('mfd');
        this.showStuntNotice('MASTER CAUTION · ACKNOWLEDGED', 1.5);
        break;
      }
      case 'hud_mode': {
        const order: HudMode[] = ['NAV', 'AA', 'LND'];
        const next = order[(order.indexOf(cf.hudMode) + 1) % order.length];
        this.chairFly = { ...cf, hudMode: next };
        this.audio.playMechanicalFoley('mfd');
        this.showStuntNotice(`HUD MODE · ${next}`, 1.6);
        break;
      }
      case 'hud_declutter': {
        this.chairFly = { ...cf, hudDeclutter: !cf.hudDeclutter };
        this.audio.playMechanicalFoley('mfd');
        this.showStuntNotice(this.chairFly.hudDeclutter ? 'HUD DECLUTTER · ON' : 'HUD DECLUTTER · OFF', 1.5);
        break;
      }
      case 'hud_brightness': {
        const steps = [0.55, 0.8, 1.0, 1.2];
        const curIdx = steps.findIndex((v) => Math.abs(v - cf.hudBrightness) < 0.08);
        const next = steps[(curIdx + 1) % steps.length];
        this.chairFly = { ...cf, hudBrightness: next };
        this.audio.playMechanicalFoley('rotary');
        this.showStuntNotice(`HUD BRIGHTNESS · ${Math.round(next * 100)}%`, 1.4);
        break;
      }
      case 'ap_sas': {
        this.toggleSas();
        this.showStuntNotice(this.player.sasEnabled ? 'KSU-941 SAS · ENGAGED' : 'KSU-941 SAS · DIRECT 6-DOF', 1.8);
        break;
      }
      case 'ap_alt_hold': {
        this.toggleAltHold();
        this.showStuntNotice(this.player.altHoldEnabled ? 'AUTOPILOT · ALT HOLD' : 'AUTOPILOT · MANUAL', 1.8);
        break;
      }
      case 'trick_cobra': {
        this.triggerManeuver('cobra');
        this.audio.playMechanicalFoley('mfd');
        break;
      }
      case 'trick_kulbit': {
        this.triggerManeuver('kulbit');
        this.audio.playMechanicalFoley('mfd');
        break;
      }
      case 'trick_skim': {
        this.triggerManeuver('ground_skim');
        this.audio.playMechanicalFoley('mfd');
        break;
      }

      // Zone E: Right Front Weapons & Countermeasures
      case 'master_arm_guard': {
        this.chairFly = toggleMasterArmGuard(cf);
        this.audio.playMechanicalFoley('guard');
        this.showStuntNotice(
          this.chairFly.masterArmGuardOpen ? 'MASTER ARM GUARD · OPEN' : 'MASTER ARM GUARD · SAFE & CLOSED',
          1.8,
        );
        break;
      }
      case 'master_arm_switch': {
        const res = attemptToggleMasterArm(cf);
        if (!res.changed) {
          this.audio.playMechanicalFoley('guard');
          this.showStuntNotice('FLIP RED SAFETY GUARD FIRST', 2.0);
        } else {
          this.chairFly = res.next;
          this.audio.playMechanicalFoley('switch');
          this.showStuntNotice(this.chairFly.masterArm ? 'MASTER ARM · LIVE ARMED' : 'MASTER ARM · SAFE', 1.8);
        }
        break;
      }
      case 'weapon_select': {
        this.toggleWeaponMode();
        this.showStuntNotice(this.player.weaponMode === 'r77' ? 'STORES · R-77 BVR ACTIVE' : 'STORES · R-73 IR ACTIVE', 1.6);
        break;
      }
      case 'radar_mode': {
        this.cycleRadarMode();
        this.showStuntNotice(`N011M BARS RADAR · ${this.chairFly.radarMode}`, 1.6);
        break;
      }
      case 'ecm_auto': {
        this.chairFly = { ...cf, ecmAutoFlare: !cf.ecmAutoFlare };
        this.audio.playMechanicalFoley('switch');
        this.showStuntNotice(this.chairFly.ecmAutoFlare ? 'KHIBINY ECM · AUTO FLARE' : 'KHIBINY ECM · MANUAL', 1.6);
        break;
      }
      case 'jettison_guard': {
        if (!cf.jettisonGuardOpen) {
          this.chairFly = { ...cf, jettisonGuardOpen: true };
          this.audio.playMechanicalFoley('guard');
          this.showStuntNotice('JETTISON GUARD OPEN · PINCH AGAIN TO JETTISON', 2.2);
        } else {
          this.player.missiles = 0;
          this.player.bvrMissiles = 0;
          this.player.pylonLoaded = [false, false, false, false];
          this.chairFly = { ...cf, jettisonGuardOpen: false };
          this.audio.playMechanicalFoley('catapult');
          this.showStuntNotice('EMERGENCY JETTISON · STORES CLEAN', 2.4);
        }
        break;
      }

      // Zone F-L: Left Side Console — Electrical & Engine Start
      case 'battery_master': {
        const nextBat = !cf.batteryOn;
        this.chairFly = {
          ...cf,
          batteryOn: nextBat,
          apuSwitch: nextBat ? cf.apuSwitch : false,
        };
        this.audio.playMechanicalFoley('switch');
        this.showStuntNotice(nextBat ? '28V DC BATTERY BUS · ONLINE' : 'BATTERY · OFF', 1.8);
        break;
      }
      case 'apu_start': {
        if (!cf.batteryOn && !cf.apuSwitch) {
          this.audio.playMechanicalFoley('switch');
          this.showStuntNotice('APU REQUIRES BATTERY MASTER ON', 2.0);
        } else {
          const nextApu = !cf.apuSwitch;
          this.chairFly = { ...cf, apuSwitch: nextApu };
          this.audio.playMechanicalFoley(nextApu ? 'apu' : 'switch');
          this.showStuntNotice(nextApu ? 'TA-14 APU · SPOOLING UP' : 'TA-14 APU · SHUTDOWN', 2.2);
        }
        break;
      }
      case 'fuel_left': {
        const next = !cf.leftEngineFuel;
        this.chairFly = { ...cf, leftEngineFuel: next, leftEngineStarter: next ? cf.leftEngineStarter : false };
        this.audio.playMechanicalFoley('switch');
        this.showStuntNotice(next ? 'ENG 1 FUEL VALVE · OPEN' : 'ENG 1 FUEL · CUTOFF', 1.6);
        break;
      }
      case 'fuel_right': {
        const next = !cf.rightEngineFuel;
        this.chairFly = { ...cf, rightEngineFuel: next, rightEngineStarter: next ? cf.rightEngineStarter : false };
        this.audio.playMechanicalFoley('switch');
        this.showStuntNotice(next ? 'ENG 2 FUEL VALVE · OPEN' : 'ENG 2 FUEL · CUTOFF', 1.6);
        break;
      }
      case 'start_left': {
        const hasBleed = cf.apuSpool >= 0.55 || cf.rightEngineRpm >= 0.55;
        if (!cf.leftEngineStarter && (!hasBleed || !cf.leftEngineFuel)) {
          this.audio.playMechanicalFoley('switch');
          this.showStuntNotice('ENG 1 START REQUIRES APU READY + FUEL L OPEN', 2.4);
        } else {
          const next = !cf.leftEngineStarter;
          this.chairFly = { ...cf, leftEngineStarter: next };
          this.audio.playMechanicalFoley(next ? 'apu' : 'switch');
          this.showStuntNotice(next ? 'AL-31FP ENG 1 · CRANKING TO IDLE' : 'ENG 1 · SHUTDOWN', 2.2);
        }
        break;
      }
      case 'start_right': {
        const hasBleed = cf.apuSpool >= 0.55 || cf.leftEngineRpm >= 0.55;
        if (!cf.rightEngineStarter && (!hasBleed || !cf.rightEngineFuel)) {
          this.audio.playMechanicalFoley('switch');
          this.showStuntNotice('ENG 2 START REQUIRES APU READY + FUEL R OPEN', 2.4);
        } else {
          const next = !cf.rightEngineStarter;
          this.chairFly = { ...cf, rightEngineStarter: next };
          this.audio.playMechanicalFoley(next ? 'apu' : 'switch');
          this.showStuntNotice(next ? 'AL-31FP ENG 2 · CRANKING TO IDLE' : 'ENG 2 · SHUTDOWN', 2.2);
        }
        break;
      }
      case 'flood_light': {
        const next = cf.floodLightLevel > 0.7 ? 0.15 : cf.floodLightLevel > 0.35 ? 1.0 : 0.55;
        this.chairFly = { ...cf, floodLightLevel: next };
        this.audio.playMechanicalFoley('rotary');
        this.showStuntNotice(`COCKPIT FLOODLIGHT · ${Math.round(next * 100)}%`, 1.5);
        break;
      }

      // Zone F-R: Right Side Console — Avionics, Sensors & Comms
      case 'avionics_bus': {
        this.chairFly = { ...cf, avionicsPower: !cf.avionicsPower };
        this.audio.playMechanicalFoley('switch');
        this.showStuntNotice(this.chairFly.avionicsPower ? 'AVIONICS BUS · POWERED' : 'AVIONICS BUS · OFF', 1.8);
        break;
      }
      case 'radar_power': {
        const next = !cf.radarPower;
        this.chairFly = {
          ...cf,
          radarPower: next,
          radarMode: next ? (cf.radarMode === 'OFF' ? 'TWS' : cf.radarMode) : 'OFF',
        };
        this.audio.playMechanicalFoley('switch');
        this.showStuntNotice(next ? 'N011M RADAR POWER · ON' : 'N011M RADAR POWER · STBY/OFF', 1.8);
        break;
      }
      case 'irst_power': {
        this.chairFly = { ...cf, irstActive: !cf.irstActive };
        this.audio.playMechanicalFoley('switch');
        this.showStuntNotice(this.chairFly.irstActive ? 'OLS-30 IRST · ACTIVE' : 'OLS-30 IRST · OFF', 1.6);
        break;
      }
      case 'rwr_audio': {
        this.chairFly = { ...cf, rwrAudioMuted: !cf.rwrAudioMuted };
        this.audio.playMechanicalFoley('switch');
        this.showStuntNotice(this.chairFly.rwrAudioMuted ? 'SPO-15 RWR AUDIO · MUTED' : 'SPO-15 RWR AUDIO · ON', 1.6);
        break;
      }
      case 'wso_ptt': {
        this.audio.playMechanicalFoley('mfd');
        this.showStuntNotice('WSO BACKSEAT · HOLD [Y] FOR LIVE INTERCOM', 2.0);
        break;
      }
      case 'smoke_mode': {
        this.cycleSmokeMode();
        this.audio.playMechanicalFoley('switch');
        break;
      }

      // Left MFD OSBs
      case 'lmfd_radar':
      case 'lmfd_map':
      case 'lmfd_rwr': {
        const pageMap: Record<string, LeftMfdPage> = {
          lmfd_radar: 'RADAR',
          lmfd_map: 'MAP',
          lmfd_rwr: 'RWR',
        };
        const page = pageMap[controlId];
        this.chairFly = { ...cf, leftMfdPage: page };
        this.audio.playMechanicalFoley('mfd');
        this.showStuntNotice(`L-MFD · ${page}`, 1.3);
        break;
      }
      case 'lmfd_range': {
        const ranges: Array<15 | 40 | 80> = [15, 40, 80];
        const next = ranges[(ranges.indexOf(cf.leftMfdRangeKm) + 1) % ranges.length];
        this.chairFly = { ...cf, leftMfdRangeKm: next };
        this.audio.playMechanicalFoley('mfd');
        this.showStuntNotice(`L-MFD RANGE · ${next} KM`, 1.3);
        break;
      }

      // Right MFD OSBs
      case 'rmfd_stores':
      case 'rmfd_eng':
      case 'rmfd_chklist':
      case 'rmfd_squadron': {
        const pageMap: Record<string, RightMfdPage> = {
          rmfd_stores: 'STORES',
          rmfd_eng: 'ENG',
          rmfd_chklist: 'CHKLIST',
          rmfd_squadron: 'SQUADRON',
        };
        const page = pageMap[controlId];
        this.chairFly = { ...cf, rightMfdPage: page };
        this.audio.playMechanicalFoley('mfd');
        this.showStuntNotice(`R-MFD · ${page}`, 1.3);
        break;
      }

      // K-36DM Ejection Handle (2-step pull safety for single-click/pinch)
      case 'eject_handle': {
        if (cf.ejectPullProgress < 0.45) {
          this.chairFly = { ...cf, ejectPullProgress: 0.6 };
          this.audio.playMechanicalFoley('guard');
          this.showStuntNotice('K-36DM EJECT ARMED · PULL AGAIN TO EJECT', 2.4);
        } else {
          this.triggerSafeEjection();
        }
        break;
      }
      default:
        return false;
    }

    this.emitHudSnapshot();
    return true;
  }

  private describeCockpitControl(controlId: string): { label: string; stateText: string; hintText: string } {
    const cf = this.chairFly;
    const ctrl = this.cockpitRig.controls.find((c) => c.id === controlId);
    const label = ctrl?.label ?? controlId.toUpperCase();
    const hint = this.hoveredCockpitControlSource === 'hand' ? 'PINCH TO ACTUATE' : 'CLICK TO ACTUATE';
    switch (controlId) {
      case 'gear_lever': return { label, stateText: this.player.gearDown ? 'DOWN (3-GREEN)' : 'RETRACTED', hintText: hint };
      case 'flaps_lever': return { label, stateText: this.player.flaps.toUpperCase(), hintText: hint };
      case 'parking_brake': return { label, stateText: cf.parkingBrake ? 'SET' : 'RELEASED', hintText: hint };
      case 'tailhook': return { label, stateText: cf.tailhookDown ? 'DEPLOYED' : 'STOWED', hintText: hint };
      case 'airbrake_switch': return { label, stateText: this.player.airbrakeOn ? 'EXTENDED' : 'CLOSED', hintText: hint };
      case 'canopy_latch': return { label, stateText: cf.canopyClosed ? 'LOCKED' : 'OPEN', hintText: hint };
      case 'master_caution': return { label, stateText: cf.masterCautionActive ? 'ALERT' : 'CLEAR', hintText: hint };
      case 'hud_mode': return { label, stateText: cf.hudMode, hintText: hint };
      case 'hud_declutter': return { label, stateText: cf.hudDeclutter ? 'DECLUTTER' : 'FULL', hintText: hint };
      case 'hud_brightness': return { label, stateText: `${Math.round(cf.hudBrightness * 100)}%`, hintText: hint };
      case 'ap_sas': return { label, stateText: this.player.sasEnabled ? 'FBW ON' : 'RAW 6-DOF', hintText: hint };
      case 'ap_alt_hold': return { label, stateText: this.player.altHoldEnabled ? 'ENGAGED' : 'OFF', hintText: hint };
      case 'master_arm_guard': return { label, stateText: cf.masterArmGuardOpen ? 'GUARD OPEN' : 'GUARD SAFE', hintText: hint };
      case 'master_arm_switch':
        return {
          label,
          stateText: cf.masterArm ? 'LIVE ARMED' : cf.masterArmGuardOpen ? 'SAFE (READY)' : 'LOCKED BY GUARD',
          hintText: cf.masterArmGuardOpen ? hint : 'OPEN RED GUARD FIRST',
        };
      case 'weapon_select': return { label, stateText: this.player.weaponMode === 'r77' ? 'R-77 BVR' : 'R-73 IR', hintText: hint };
      case 'radar_mode': return { label, stateText: cf.radarMode, hintText: hint };
      case 'ecm_auto': return { label, stateText: cf.ecmAutoFlare ? 'AUTO' : 'MANUAL', hintText: hint };
      case 'jettison_guard': return { label, stateText: cf.jettisonGuardOpen ? 'GUARD OPEN' : 'GUARDED', hintText: hint };
      case 'battery_master': return { label, stateText: cf.batteryOn ? '28V ON' : 'OFF', hintText: hint };
      case 'apu_start': return { label, stateText: cf.apuSwitch ? `RUN ${Math.round(cf.apuSpool * 100)}%` : 'OFF', hintText: hint };
      case 'fuel_left': return { label, stateText: cf.leftEngineFuel ? 'OPEN' : 'CUTOFF', hintText: hint };
      case 'fuel_right': return { label, stateText: cf.rightEngineFuel ? 'OPEN' : 'CUTOFF', hintText: hint };
      case 'start_left': return { label, stateText: `${Math.round(cf.leftEngineRpm * 100)}% RPM`, hintText: hint };
      case 'start_right': return { label, stateText: `${Math.round(cf.rightEngineRpm * 100)}% RPM`, hintText: hint };
      case 'flood_light': return { label, stateText: `${Math.round(cf.floodLightLevel * 100)}%`, hintText: hint };
      case 'avionics_bus': return { label, stateText: cf.avionicsPower ? 'ONLINE' : 'OFF', hintText: hint };
      case 'radar_power': return { label, stateText: cf.radarPower ? 'ON' : 'OFF', hintText: hint };
      case 'irst_power': return { label, stateText: cf.irstActive ? 'ACTIVE' : 'OFF', hintText: hint };
      case 'rwr_audio': return { label, stateText: cf.rwrAudioMuted ? 'MUTED' : 'ON', hintText: hint };
      case 'smoke_mode': return { label, stateText: this.smokeMode.toUpperCase(), hintText: hint };
      case 'lmfd_radar':
      case 'lmfd_map':
      case 'lmfd_rwr': return { label, stateText: `ACTIVE: ${cf.leftMfdPage}`, hintText: hint };
      case 'lmfd_range': return { label, stateText: `${cf.leftMfdRangeKm} KM`, hintText: hint };
      case 'rmfd_stores':
      case 'rmfd_eng':
      case 'rmfd_chklist':
      case 'rmfd_squadron': return { label, stateText: `ACTIVE: ${cf.rightMfdPage}`, hintText: hint };
      case 'eject_handle': return { label, stateText: cf.ejectPullProgress > 0.4 ? 'ARMED' : 'SAFE', hintText: 'PULL TWICE / DUAL-HAND' };
      default: return { label, stateText: 'READY', hintText: hint };
    }
  }

  public setMobileInput(patch: Partial<MobileControlState>): void {
    this.mobileInput = { ...this.mobileInput, ...patch };
    if (patch.throttle !== undefined && patch.throttle !== null) {
      this.player.throttle = clamp(patch.throttle, 0, 1.15);
    }
  }

  public setThrottleDetent(level: number): void {
    this.audio.unlock();
    if (this.phase !== 'playing') return;
    this.player.throttle = clamp(level, 0, 1.15);
    this.mobileInput.throttle = null;
    this.audio.playMechanicalFoley(level > 1.0 ? 'detent' : 'switch');
    this.emitHudSnapshot();
  }

  public cycleFlaps(): void {
    const order: FlapSetting[] = ['up', 'combat', 'landing'];
    const idx = (order.indexOf(this.player.flaps) + 1) % order.length;
    this.player.flaps = order[idx];
    this.audio.playMechanicalFoley('flaps');
    this.emitHudSnapshot();
  }

  public toggleSas(): void {
    this.player.sasEnabled = !this.player.sasEnabled;
    this.audio.playMechanicalFoley('switch');
    this.emitHudSnapshot();
  }

  public toggleAltHold(): void {
    if (this.player.onGround) return;
    this.player.altHoldEnabled = !this.player.altHoldEnabled;
    if (this.player.altHoldEnabled) {
      this.player.altHoldTargetM = this.player.pos.y;
    }
    this.audio.playMechanicalFoley('switch');
    this.emitHudSnapshot();
  }

  public toggleMasterArm(): void {
    const nextArm = !this.chairFly.masterArm;
    this.chairFly = {
      ...this.chairFly,
      masterArmGuardOpen: nextArm ? true : this.chairFly.masterArmGuardOpen,
      masterArm: nextArm,
    };
    this.audio.playMechanicalFoley('switch');
    this.emitHudSnapshot();
  }

  public toggleWeaponMode(): void {
    this.player.weaponMode = this.player.weaponMode === 'r73' ? 'r77' : 'r73';
    this.audio.playMechanicalFoley('switch');
    this.emitHudSnapshot();
  }

  public cycleRadarMode(): void {
    const order: RadarMode[] = ['TWS', 'ACM', 'SRC', 'OFF'];
    const idx = (order.indexOf(this.chairFly.radarMode) + 1) % order.length;
    this.chairFly = { ...this.chairFly, radarMode: order[idx], radarPower: order[idx] !== 'OFF' };
    if (order[idx] === 'OFF') {
      this.seekerLockProgress = 0;
    }
    this.audio.playMechanicalFoley('rotary');
    this.emitHudSnapshot();
  }

  public triggerAction(
    action:
      | 'missile'
      | 'flare'
      | 'chaff'
      | 'gear'
      | 'brake'
      | 'wep'
      | 'flaps'
      | 'sas'
      | 'althold'
      | 'arm'
      | 'weapon'
      | 'radar',
  ): void {
    this.audio.unlock();
    if (this.phase !== 'playing') return;
    if (action === 'missile') this.firePlayerMissile();
    else if (action === 'flare') this.deployPlayerFlare();
    else if (action === 'chaff') this.deployPlayerChaff();
    else if (action === 'gear') {
      if (!this.player.onGround || this.player.iasKts < 10) {
        this.player.gearDown = !this.player.gearDown;
        this.audio.playMechanicalFoley('gear');
      }
    } else if (action === 'brake') {
      this.player.airbrakeOn = !this.player.airbrakeOn;
      this.audio.playMechanicalFoley('brake');
    } else if (action === 'wep') {
      this.player.throttle = this.player.throttle > 1.0 ? 0.85 : 1.15;
      this.audio.playMechanicalFoley('switch');
    } else if (action === 'flaps') this.cycleFlaps();
    else if (action === 'sas') this.toggleSas();
    else if (action === 'althold') this.toggleAltHold();
    else if (action === 'arm') this.toggleMasterArm();
    else if (action === 'weapon') this.toggleWeaponMode();
    else if (action === 'radar') this.cycleRadarMode();
    this.emitHudSnapshot();
  }

  // -------------------------------------------------------------------------
  // Isolated Canvas Pointer & Global Keyboard Bindings
  // -------------------------------------------------------------------------
  private onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;

    if (code === 'Escape' && this.handCalibrationOpen) {
      e.preventDefault();
      this.handCalibrationOpen = false;
      this.emitHudSnapshot();
      return;
    }

    if (this.phase === 'title') {
      if (this.handCalibrationOpen) return;
      if (code === 'Enter' || code === 'Space') {
        e.preventDefault();
        this.startSortie('airborne');
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      e.preventDefault();
      if (this.phase === 'playing') this.setPaused(true);
      else if (this.phase === 'paused') this.setPaused(false);
      return;
    }

    if (this.phase === 'gameover') {
      if (code === 'Enter' || code === 'KeyR') {
        e.preventDefault();
        this.restartSortie();
      }
      return;
    }

    if (this.phase !== 'playing') return;

    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }

    const firstPress = !this.keys.has(code);
    this.keys.add(code);
    this.audio.unlock();

    if (!firstPress) return;

    if (e.shiftKey && this.gameMode === 'squadron') {
      const slotMap: Record<string, number> = {
        Digit1: 0,
        Digit2: 1,
        Digit3: 2,
        Digit4: 3,
        Digit5: 4,
        Digit6: 5,
      };
      if (code in slotMap) {
        this.switchSquadronSlot(slotMap[code]);
        return;
      }
    }

    if (code === 'KeyV') this.cycleCamera();
    else if (code === 'KeyX') this.firePlayerMissile();
    else if (code === 'KeyF') this.deployPlayerFlare();
    else if (code === 'KeyR') this.deployPlayerChaff();
    else if (code === 'Tab') {
      if (this.gameMode === 'squadron' && this.squadronDirector.members.length > 1) {
        this.cycleSquadronSlot();
      } else {
        this.cycleTarget();
      }
    } else if (code === 'KeyT') {
      if (e.shiftKey) this.cycleFollowTrackMode();
      else this.cycleTarget();
    } else if (code === 'KeyC' && e.shiftKey) {
      this.togglePsmMode();
    } else if (code === 'KeyG') {
      if (!this.player.onGround) {
        this.player.gearDown = !this.player.gearDown;
        this.audio.playMechanicalFoley('gear');
      }
      this.emitHudSnapshot();
    } else if (code === 'KeyB') {
      this.player.airbrakeOn = !this.player.airbrakeOn;
      this.audio.playMechanicalFoley('brake');
      this.emitHudSnapshot();
    } else if (code === 'KeyH') this.cycleFlaps();
    else if (code === 'KeyK') {
      if (this.handCalibrationOpen || this.handTracker.getLatestSample().active) {
        this.calibrateWebcam();
      } else {
        this.toggleSas();
      }
    } else if (code === 'KeyU') this.toggleAltHold();
    else if (code === 'Digit1') this.toggleMasterArm();
    else if (code === 'Digit2') this.toggleWeaponMode();
    else if (code === 'Digit3') this.cycleRadarMode();
    else if (code === 'Digit4') this.triggerManeuver('cobra');
    else if (code === 'Digit5') this.triggerManeuver('ground_skim');
    else if (code === 'Digit6') this.triggerManeuver('kulbit');
    else if (code === 'Digit7') this.triggerManeuver('barrel_roll');
    else if (code === 'Digit8') this.triggerManeuver('immelmann');
    else if (code === 'Digit9') this.triggerManeuver('split_s');
    else if (code === 'Digit0') this.triggerManeuver('tailslide');
    else if (code === 'Minus') this.triggerManeuver('j_turn');
    else if (code === 'KeyO') this.cycleSmokeMode();
    else if (code === 'KeyI') this.triggerAngelFlares();
    else if (code === 'KeyJ') this.toggleSlowMo();
    else if (code === 'Backspace') this.cancelManeuver();
    else if (code === 'KeyZ') this.toggleZoom();
    else if (code === 'KeyL') this.togglePointerLock();
    else if (code === 'KeyM') this.toggleMute();
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (e.code === 'KeyC') {
      this.freeLookYaw = 0;
      this.freeLookPitch = 0;
    }
  };

  private onCanvasMouseMove = (e: MouseEvent) => {
    if (this.phase !== 'playing') return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    if (this.touchControlsActive) {
      if (this.cameraMode === 'cockpit' && !this.handCalibrationOpen && !this.pointerLocked) {
        const now = performance.now();
        if (now - this.lastCockpitRaycastMs >= 24) {
          this.lastCockpitRaycastMs = now;
          const nx = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
          const ny = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
          this.cockpitMouseNdc.set(nx, -ny);
          this.cockpitRaycaster.setFromCamera(this.cockpitMouseNdc, this.camera);
          const hits = this.cockpitRaycaster.intersectObjects(this.cockpitRig.interactableMeshes, false);
          const prevHovered = this.hoveredCockpitControlId;
          if (hits.length > 0 && typeof hits[0].object.userData?.controlId === 'string') {
            this.hoveredCockpitControlId = hits[0].object.userData.controlId as string;
            this.hoveredCockpitControlSource = 'mouse';
          } else if (this.hoveredCockpitControlSource === 'mouse') {
            this.hoveredCockpitControlId = null;
            this.hoveredCockpitControlSource = null;
          }
          this.renderer.domElement.style.cursor = this.hoveredCockpitControlId ? 'pointer' : '';
          if (this.hoveredCockpitControlId !== prevHovered) {
            this.emitHudSnapshot();
          }
        }
      }
      return;
    }

    const zoomScale = this.currentFov / 64;
    const ySign = this.invertY ? -1 : 1;

    if (this.keys.has('KeyC')) {
      this.freeLookYaw = clamp(this.freeLookYaw - e.movementX * 0.0045, -2.4, 2.4);
      this.freeLookPitch = clamp(this.freeLookPitch - e.movementY * 0.0035, -0.7, 1.1);
      return;
    }

    this.mouseActive = true;
    if (this.pointerLocked) {
      const sensScale = this.controlSensitivity;
      const dx = e.movementX * 0.0024 * zoomScale * sensScale;
      const dy = e.movementY * 0.0021 * zoomScale * sensScale * ySign;
      this.player.aimYaw = normalizeAngle(this.player.aimYaw - dx);
      this.player.aimPitch = clamp(this.player.aimPitch - dy, -1.28, 1.28);
    } else {
      // Direct 1:1 Screen-Space Cursor Steering (Zero drift, reticle tracks cursor directly!)
      this.mouseNormX = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
      this.mouseNormY = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);

      // Mouse Clickable Cockpit parity: throttled Layer-1 raycast against all 43 cockpit controls
      if (this.cameraMode === 'cockpit' && !this.handCalibrationOpen) {
        const now = performance.now();
        if (now - this.lastCockpitRaycastMs >= 24) {
          this.lastCockpitRaycastMs = now;
          this.cockpitMouseNdc.set(this.mouseNormX, -this.mouseNormY);
          this.cockpitRaycaster.setFromCamera(this.cockpitMouseNdc, this.camera);
          const hits = this.cockpitRaycaster.intersectObjects(this.cockpitRig.interactableMeshes, false);
          const prevHovered = this.hoveredCockpitControlId;
          if (hits.length > 0 && typeof hits[0].object.userData?.controlId === 'string') {
            this.hoveredCockpitControlId = hits[0].object.userData.controlId as string;
            this.hoveredCockpitControlSource = 'mouse';
          } else if (this.hoveredCockpitControlSource === 'mouse') {
            this.hoveredCockpitControlId = null;
            this.hoveredCockpitControlSource = null;
          }
          this.renderer.domElement.style.cursor = this.hoveredCockpitControlId ? 'pointer' : '';
          if (this.hoveredCockpitControlId !== prevHovered) {
            this.emitHudSnapshot();
          }
        }
      } else {
        this.renderer.domElement.style.cursor = '';
      }
    }
  };

  private onCanvasMouseDown = (e: MouseEvent) => {
    if (this.phase !== 'playing') return;
    if (this.handCalibrationOpen) return;
    if (e.target !== this.renderer.domElement) return;
    this.audio.unlock();
    if (e.button === 0) {
      if (this.cameraMode === 'cockpit' && !this.pointerLocked) {
        const rect = this.renderer.domElement.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const ndcX = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
          const ndcY = -clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
          this.cockpitMouseNdc.set(ndcX, ndcY);
          this.cockpitRaycaster.setFromCamera(this.cockpitMouseNdc, this.camera);
          const hits = this.cockpitRaycaster.intersectObjects(this.cockpitRig.interactableMeshes, false);
          if (hits.length > 0 && typeof hits[0].object.userData?.controlId === 'string') {
            this.activateCockpitControl(hits[0].object.userData.controlId as string);
            return;
          }
        }
        // Clicking anywhere on the lower cockpit instrument dash should never fire the 30mm cannon
        if (this.mouseNormY > 0.06) return;
      }
      if (this.touchControlsActive) return;
      this.mouseLeftDown = true;
    } else if (e.button === 2) {
      this.mouseRightDown = true;
      this.targetFov = 24;
    }
  };

  private onCanvasMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.mouseLeftDown = false;
    else if (e.button === 2) {
      this.mouseRightDown = false;
      if (!this.zoomToggleOn) this.targetFov = 64;
    }
  };

  private onCanvasWheel = (e: WheelEvent) => {
    if (this.phase !== 'playing') return;
    e.preventDefault();
    this.targetFov = clamp(this.targetFov + Math.sign(e.deltaY) * 6, 20, 78);
    this.zoomToggleOn = this.targetFov < 44;
  };

  private onContextMenu = (e: MouseEvent) => {
    if (e.target === this.renderer.domElement) e.preventDefault();
  };

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHudSnapshot();
  };

  private onBlur = () => {
    this.keys.clear();
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
  };

  private onContextRestored = () => {
    this.rebuildEnvironmentMap(this.atmosphere);
    this.handleResize();
  };

  private handleResize = () => {
    const w = Math.max(this.container.clientWidth, 320);
    const h = Math.max(this.container.clientHeight, 240);
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    this.isMobileDevice = detectMobileDevice(w, coarse, navigator.maxTouchPoints || 0);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.postPipeline) {
      this.postPipeline.resize(
        w,
        h,
        this.fpsGovernor.currentDpr,
        this.fpsGovernor.currentInternalScale,
      );
    }
    this.renderScene();
  };

  private bindEvents(): void {
    const canvas = this.renderer.domElement;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mouseup', this.onCanvasMouseUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);

    canvas.addEventListener('mousemove', this.onCanvasMouseMove);
    canvas.addEventListener('mousedown', this.onCanvasMouseDown);
    canvas.addEventListener('wheel', this.onCanvasWheel, { passive: false });
    canvas.addEventListener('contextmenu', this.onContextMenu);
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  // -------------------------------------------------------------------------
  // Photorealistic Volumetric Smoke Plumes, War Thunder Explosions & Weapons
  // -------------------------------------------------------------------------
  private spawnSmokePuff(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    startSize: number,
    endSize: number,
    maxAge: number,
    hex: number,
  ): void {
    const s = this.smokePool[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % MAX_SMOKE;
    s.active = true;
    s.pos.set(x, y, z);
    s.vel.set(vx, vy, vz);
    s.age = 0;
    s.maxAge = maxAge;
    s.startSize = startSize;
    s.endSize = endSize;
    s.rot = Math.random() * Math.PI * 2;
    s.rotSpeed = (Math.random() - 0.5) * 0.9;
    s.tint.setHex(hex);
  }

  private updateSmokePuffs(dt: number): void {
    let anyChanged = false;
    for (let i = 0; i < MAX_SMOKE; i++) {
      const s = this.smokePool[i];
      if (!s.active) continue;
      anyChanged = true;
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        this.smokeAlphaAttr.setX(i, 0);
        continue;
      }
      const t = s.age / s.maxAge;
      s.pos.addScaledVector(s.vel, dt);
      s.vel.multiplyScalar(1 - Math.min(0.95, 1.15 * dt));
      s.rot += s.rotSpeed * dt;

      const size = s.startSize + (s.endSize - s.startSize) * Math.pow(t, 0.72);
      const alpha = Math.sin(Math.min(1, t * 5) * Math.PI * 0.5) * Math.pow(1 - t, 1.35) * 0.72;

      const ox = this.floatingOrigin.originX;
      const oy = this.floatingOrigin.originY;
      const oz = this.floatingOrigin.originZ;
      this.smokePosAttr.setXYZ(i, s.pos.x - ox, s.pos.y - oy, s.pos.z - oz);
      this.smokeSizeAttr.setX(i, size);
      this.smokeColAttr.setXYZ(i, s.tint.r, s.tint.g, s.tint.b);
      this.smokeAlphaAttr.setX(i, alpha);
      this.smokeRotAttr.setX(i, s.rot);
    }
    if (anyChanged) {
      this.smokePosAttr.needsUpdate = true;
      this.smokeSizeAttr.needsUpdate = true;
      this.smokeColAttr.needsUpdate = true;
      this.smokeAlphaAttr.needsUpdate = true;
      this.smokeRotAttr.needsUpdate = true;
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    maxAge: number,
    hex: number,
  ): void {
    const cap = Math.min(MAX_PARTICLES, this.qualitySettings.maxActiveParticles);
    const p = this.particles[this.particleCursor % cap];
    this.particleCursor = (this.particleCursor + 1) % cap;
    p.active = true;
    p.pos.set(x, y, z);
    p.vel.set(vx, vy, vz);
    p.age = 0;
    p.maxAge = maxAge;
    p.size = size;
    p.color.setHex(hex);
  }

  /**
   * War Thunder Ref 1 3-Layer Volumetric Aerial Explosion:
   * 1) Rapidly expanding translucent Fresnel Blast Shockwave Sphere
   * 2) Dual-lobed churned GLSL Volumetric Fireball (white-gold -> fiery orange -> charcoal smoke)
   * 3) High-velocity golden sparks + billowing smoke particles + dynamic flash light
   */
  private spawnExplosion(x: number, y: number, z: number, scale = 1.0): void {
    const ox = this.floatingOrigin.originX;
    const oy = this.floatingOrigin.originY;
    const oz = this.floatingOrigin.originZ;
    const distM = Math.hypot(
      x - (this.camera.position.x + ox),
      y - (this.camera.position.y + oy),
      z - (this.camera.position.z + oz),
    );
    const speedOfSoundMs = Math.max(295, 340.3 - Math.min(Math.max(0, this.player.altitudeM), 11000) * 0.0041);
    this.audio.playExplosion(distM, scale, speedOfSoundMs);

    // Layer 1 & 2: Pooled Shockwave Bubble + 3 Boiling Fireball Lobes + Blinding HDR Core (War Thunder Ref 3!)
    const ex = this.explosions[this.explosionCursor];
    this.explosionCursor = (this.explosionCursor + 1) % MAX_EXPLOSIONS;
    ex.active = true;
    ex.age = 0;
    ex.duration = 1.75 + scale * 0.25;
    ex.scale = scale;
    ex.worldPos.set(x, y, z);
    ex.fireARise = 0;
    ex.fireBOffset.set(
      (0.75 + Math.random() * 0.35) * 11.5 * scale,
      (0.55 + Math.random() * 0.45) * 10.5 * scale,
      (Math.random() - 0.5) * 5.5 * scale,
    );
    ex.fireCOffset.set(
      (-0.65 - Math.random() * 0.35) * 9.5 * scale,
      (-0.35 + Math.random() * 0.45) * 7.5 * scale,
      (Math.random() - 0.5) * 5.5 * scale,
    );

    ex.shockMesh.position.set(x - ox, y - oy, z - oz);
    ex.shockMesh.scale.setScalar(2.8 * scale);
    ex.shockMesh.visible = true;
    ex.shockMat.uniforms.uProgress.value = 0;

    ex.fireMeshA.position.set(x - ox, y - oy, z - oz);
    ex.fireMeshA.scale.setScalar(4.0 * scale);
    ex.fireMeshA.visible = true;
    ex.fireMatA.uniforms.uProgress.value = 0;
    ex.fireMatA.uniforms.uSeed.value = Math.random() * 10;

    ex.fireMeshB.position.set(
      x + ex.fireBOffset.x - ox,
      y + ex.fireBOffset.y - oy,
      z + ex.fireBOffset.z - oz,
    );
    ex.fireMeshB.scale.setScalar(3.2 * scale);
    ex.fireMeshB.visible = true;
    ex.fireMatB.uniforms.uProgress.value = 0;
    ex.fireMatB.uniforms.uSeed.value = Math.random() * 10 + 3.7;

    ex.fireMeshC.position.set(
      x + ex.fireCOffset.x - ox,
      y + ex.fireCOffset.y - oy,
      z + ex.fireCOffset.z - oz,
    );
    ex.fireMeshC.scale.setScalar(2.8 * scale);
    ex.fireMeshC.visible = true;
    ex.fireMatC.uniforms.uProgress.value = 0;
    ex.fireMatC.uniforms.uSeed.value = Math.random() * 10 + 7.4;

    // Offset soft radial incandescent white-gold detonation sun-orb slightly forward-left of main cluster (Ref 3!)
    ex.fireCoreMesh.position.set(x - 6.5 * scale - ox, y - 0.8 * scale - oy, z - 8.0 * scale - oz);
    ex.fireCoreMesh.scale.setScalar(5.8 * scale);
    ex.fireCoreMesh.visible = true;
    const coreUniforms = (ex.fireCoreMat as unknown as THREE.ShaderMaterial).uniforms;
    if (coreUniforms?.uOpacity) coreUniforms.uOpacity.value = 1.0;

    // Dramatic dynamic explosion flash illuminating nearby aircraft, cockpit & clouds
    this.explosionFlashWorldPos.set(x, y, z);
    this.explosionFlashLight.position.set(x - ox, y - oy, z - oz);
    this.explosionFlashLight.intensity = 34 * scale;
    this.explosionFlashTimer = 0.42;

    // Layer 3: Compact War Thunder Ref 3 radial glowing amber/orange ember sparks bursting uniformly around fireball!
    const count = this.isMobileDevice ? 40 : 88;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const b = (Math.random() - 0.5) * Math.PI;
      const isSpark = i < count * 0.78;
      const spd = (isSpark ? 26 + Math.random() * 76 : 16 + Math.random() * 44) * Math.min(1.6, scale);
      const col = isSpark
        ? (i % 3 === 0 ? 0xffe488 : i % 3 === 1 ? 0xff981c : 0xff4c08)
        : 0xff3b04;
      const spreadR = (4.5 + Math.random() * 9.5) * Math.min(2.0, scale);
      this.spawnParticle(
        x + Math.cos(a) * Math.cos(b) * spreadR,
        y + Math.sin(b) * spreadR,
        z + Math.sin(a) * Math.cos(b) * spreadR,
        Math.cos(a) * Math.cos(b) * spd,
        Math.sin(b) * spd + (isSpark ? 0 : 6),
        Math.sin(a) * Math.cos(b) * spd,
        isSpark ? 0.72 + Math.random() * 0.95 : 1.15 + Math.random() * 1.05,
        isSpark ? 0.72 + Math.random() * 0.65 : 1.05 + Math.random() * 1.15,
        col,
      );
    }

    // Offset dark carbon-soot smoke billows framing & trailing upper-right from fireball (matching Ref 3!)
    const smokeCount = this.isMobileDevice ? 10 : 16;
    for (let i = 0; i < smokeCount; i++) {
      const a = (i / smokeCount) * Math.PI * 2 + Math.random() * 0.35;
      const rOff = (10.5 + Math.random() * 9.5) * scale;
      const spd = (12 + Math.random() * 24) * scale;
      this.spawnSmokePuff(
        x + Math.cos(a) * rOff,
        y + (Math.random() - 0.25) * 8 * scale,
        z + Math.sin(a) * rOff,
        Math.cos(a) * spd,
        10 + Math.random() * 16,
        Math.sin(a) * spd,
        4.6 * scale,
        24 * scale,
        2.6 + Math.random() * 1.8,
        i % 3 === 0 ? 0x16161a : 0x0b0c0e,
      );
    }
  }

  private updateExplosions(dt: number): void {
    const ox = this.floatingOrigin.originX;
    const oy = this.floatingOrigin.originY;
    const oz = this.floatingOrigin.originZ;
    if (this.explosionFlashTimer > 0) {
      this.explosionFlashTimer = Math.max(0, this.explosionFlashTimer - dt);
      this.explosionFlashLight.intensity = (this.explosionFlashTimer / 0.36) * 26;
      this.explosionFlashLight.position.set(
        this.explosionFlashWorldPos.x - ox,
        this.explosionFlashWorldPos.y - oy,
        this.explosionFlashWorldPos.z - oz,
      );
    } else if (this.explosionFlashLight.intensity > 0) {
      this.explosionFlashLight.intensity = 0;
    }

    for (let i = 0; i < MAX_EXPLOSIONS; i++) {
      const ex = this.explosions[i];
      if (!ex.active) continue;
      ex.age += dt;
      const prog = ex.age / ex.duration;
      if (prog >= 1) {
        ex.active = false;
        ex.shockMesh.visible = false;
        ex.fireMeshA.visible = false;
        ex.fireMeshB.visible = false;
        ex.fireMeshC.visible = false;
        ex.fireCoreMesh.visible = false;
        continue;
      }

      // Razor-clean War Thunder Ref 3 expanding spherical pressure shockwave shell
      const shockProg = Math.min(1, ex.age / (0.64 + ex.scale * 0.12));
      ex.shockMesh.visible = shockProg < 1;
      ex.shockMesh.position.set(ex.worldPos.x - ox, ex.worldPos.y - oy, ex.worldPos.z - oz);
      if (shockProg < 1) {
        const easeOut = 1 - (1 - shockProg) * (1 - shockProg);
        ex.shockMesh.scale.setScalar((3.0 + easeOut * 28) * ex.scale);
        ex.shockMat.uniforms.uProgress.value = shockProg;
      }

      // Compact smooth circular HDR white-gold detonation sun-orb offset cleanly screen-lower-left (Ref 3 exact composition!)
      const coreFade = Math.max(0, 1 - ex.age / (0.68 + ex.scale * 0.08));
      ex.fireCoreMesh.visible = coreFade > 0.01;
      if (ex.fireCoreMesh.visible) {
        const coreGrow = 1 - (1 - (1 - coreFade)) * (1 - (1 - coreFade));
        const toCamX = this.camera.position.x - (ex.worldPos.x - ox);
        const toCamY = this.camera.position.y - (ex.worldPos.y - oy);
        const toCamZ = this.camera.position.z - (ex.worldPos.z - oz);
        const toCamLen = Math.max(1, Math.hypot(toCamX, toCamY, toCamZ));
        const pull = (10.5 * ex.scale) / toCamLen;
        const me = this.camera.matrixWorld.elements;
        const camRx = me[0];
        const camRy = me[1];
        const camRz = me[2];
        ex.fireCoreMesh.position.set(
          ex.worldPos.x - camRx * 6.8 * ex.scale + toCamX * pull - ox,
          ex.worldPos.y - camRy * 6.8 * ex.scale - 2.0 * ex.scale + ex.fireARise * 0.25 + toCamY * pull - oy,
          ex.worldPos.z - camRz * 6.8 * ex.scale + toCamZ * pull - oz,
        );
        ex.fireCoreMesh.scale.setScalar((3.2 + coreGrow * 4.2) * ex.scale);
        const coreU = (ex.fireCoreMat as unknown as THREE.ShaderMaterial).uniforms;
        if (coreU?.uOpacity) coreU.uOpacity.value = Math.pow(coreFade, 1.15);
      }

      // 3-Lobe boiling turbulent War Thunder fireball & charred soot plume
      const fireEase = 1 - Math.pow(1 - prog, 2.2);
      ex.fireARise += 7 * dt;
      ex.fireBOffset.y += 14 * dt;
      ex.fireCOffset.y += 10 * dt;
      ex.fireMeshA.scale.setScalar((4.0 + fireEase * 15.5) * ex.scale);
      ex.fireMeshA.position.set(
        ex.worldPos.x - ox,
        ex.worldPos.y + ex.fireARise - oy,
        ex.worldPos.z - oz,
      );
      ex.fireMatA.uniforms.uProgress.value = prog;
      ex.fireMatA.uniforms.uTime.value = this.elapsedTime;

      ex.fireMeshB.scale.setScalar((3.2 + fireEase * 13.0) * ex.scale);
      ex.fireMeshB.position.set(
        ex.worldPos.x + ex.fireBOffset.x - ox,
        ex.worldPos.y + ex.fireBOffset.y - oy,
        ex.worldPos.z + ex.fireBOffset.z - oz,
      );
      ex.fireMatB.uniforms.uProgress.value = Math.min(1, prog * 1.04);
      ex.fireMatB.uniforms.uTime.value = this.elapsedTime * 1.15;

      ex.fireMeshC.scale.setScalar((2.8 + fireEase * 11.5) * ex.scale);
      ex.fireMeshC.position.set(
        ex.worldPos.x + ex.fireCOffset.x - ox,
        ex.worldPos.y + ex.fireCOffset.y - oy,
        ex.worldPos.z + ex.fireCOffset.z - oz,
      );
      ex.fireMatC.uniforms.uProgress.value = Math.min(1, prog * 1.10);
      ex.fireMatC.uniforms.uTime.value = this.elapsedTime * 0.92;
    }
  }

  private firePlayerCannon(): void {
    if (!this.chairFly.masterArm || this.player.cannonAmmo <= 0 || this.cannonCooldown > 0) return;
    const spec = getAircraftSpec(this.activeAircraftId);
    this.cannonCooldown = spec.cannonCooldownSec;
    this.player.cannonAmmo = Math.max(0, this.player.cannonAmmo - 1);
    this.muzzleTimer = 0.045;
    this.audio.playCannonShot();

    const fwd = forwardFromYawPitch(this.player.yaw, this.player.pitch);
    let aimX = fwd.x;
    let aimY = fwd.y;
    let aimZ = fwd.z;

    // Subtle magnetic cannon convergence (within 3.6° of locked enemy's lead point) for crisp gun kills
    const locked = this.enemies.find((e) => e.id === this.lockedTargetId && e.alive && e.dyingTimer <= 0);
    if (locked) {
      const lead = computeGunLeadPoint(this.player.pos, this.player.vel, locked.pos, locked.vel, 980);
      const dx = lead.x - this.player.pos.x;
      const dy = lead.y - this.player.pos.y;
      const dz = lead.z - this.player.pos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 40 && dist < 2400) {
        const lx = dx / dist;
        const ly = dy / dist;
        const lz = dz / dist;
        const dot = lx * fwd.x + ly * fwd.y + lz * fwd.z;
        if (dot > 0.9975) {
          // Gentle magnetic convergence right onto the computed lead point
          const pull = this.isMobileDevice ? 0.82 : 0.65;
          aimX = fwd.x + (lx - fwd.x) * pull;
          aimY = fwd.y + (ly - fwd.y) * pull;
          aimZ = fwd.z + (lz - fwd.z) * pull;
          const nLen = Math.hypot(aimX, aimY, aimZ) || 1;
          aimX /= nLen;
          aimY /= nLen;
          aimZ /= nLen;
        }
      }
    }

    const muzzleSpeed = 980;
    const spread = 0.0065;
    this.projectiles.push({
      id: this.nextEntityId++,
      fromPlayer: true,
      pos: {
        x: this.player.pos.x + fwd.x * 9,
        y: this.player.pos.y + fwd.y * 9,
        z: this.player.pos.z + fwd.z * 9,
      },
      vel: {
        x: this.player.vel.x + (aimX + (Math.random() - 0.5) * spread) * muzzleSpeed,
        y: this.player.vel.y + (aimY + (Math.random() - 0.5) * spread) * muzzleSpeed,
        z: this.player.vel.z + (aimZ + (Math.random() - 0.5) * spread) * muzzleSpeed,
      },
      life: 2.3,
    });
  }

  private firePlayerMissile(): void {
    if (!this.chairFly.masterArm) return;
    const isBvr = this.player.weaponMode === 'r77';

    if (isBvr) {
      if (this.player.bvrMissiles <= 0) return;
      this.player.bvrMissiles = Math.max(0, this.player.bvrMissiles - 1);
    } else {
      if (this.player.missiles <= 0) return;
      const pylonIdx = this.player.pylonLoaded.findIndex(Boolean);
      if (pylonIdx !== -1) this.player.pylonLoaded[pylonIdx] = false;
      this.player.missiles = Math.max(0, this.player.missiles - 1);
    }

    this.audio.playMissileLaunch(isBvr);
    this.player.shakeTrauma = Math.min(1, this.player.shakeTrauma + 0.24);

    const fwd = forwardFromYawPitch(this.player.yaw, this.player.pitch);
    const initSpeed = Math.max(240, this.player.speedMs + (isBvr ? 220 : 140));
    const launchPos = this.playerRig.pylonMissiles[isBvr ? 1 : 0].getWorldPosition(_v1);
    // Convert render-space rail position back to 64-bit world meters
    launchPos.x += this.floatingOrigin.originX;
    launchPos.y += this.floatingOrigin.originY;
    launchPos.z += this.floatingOrigin.originZ;

    const canLock = isBvr
      ? this.chairFly.radarMode !== 'OFF' && this.seekerLockProgress > 0.35
      : this.seekerLockProgress > 0.35;

    // Initial rocket motor smoke burst on rail separation
    this.spawnSmokePuff(
      launchPos.x,
      launchPos.y,
      launchPos.z,
      -fwd.x * 16,
      -fwd.y * 16,
      -fwd.z * 16,
      3.5,
      14,
      1.6,
      0xf2f0eb,
    );

    this.missiles.push({
      id: this.nextEntityId++,
      fromPlayer: true,
      guidance: isBvr ? 'radar' : 'ir',
      targetId: canLock ? this.lockedTargetId : null,
      pos: { x: launchPos.x, y: launchPos.y, z: launchPos.z },
      vel: { x: fwd.x * initSpeed, y: fwd.y * initSpeed, z: fwd.z * initSpeed },
      speed: initSpeed,
      life: isBvr ? 14.0 : 9.5,
      decoyed: false,
      decoyTarget: null,
      trailIdx: -1,
    });
  }

  private deployPlayerFlare(): void {
    if (this.gameMode !== 'roam' && this.player.flares <= 0) return;
    if (this.gameMode !== 'roam') {
      this.player.flares = Math.max(0, this.player.flares - 1);
    }
    this.audio.playFlarePop('flare');
    if (this.gameMode !== 'roam' && this.player.flares === 0) {
      this.audio.triggerVoiceCallout('BINGO_FLARES');
    }
    const fwd = forwardFromYawPitch(this.player.yaw, this.player.pitch);
    for (const side of [-1, 1]) {
      this.flares.push({
        id: this.nextEntityId++,
        fromPlayer: true,
        kind: 'flare',
        pos: {
          x: this.player.pos.x - fwd.x * 7,
          y: this.player.pos.y - 1.5,
          z: this.player.pos.z - fwd.z * 7,
        },
        vel: {
          x: this.player.vel.x * 0.45 + side * 24 + (Math.random() - 0.5) * 14,
          y: this.player.vel.y * 0.35 - 18,
          z: this.player.vel.z * 0.45 + (Math.random() - 0.5) * 14,
        },
        life: 3.6,
      });
    }
  }

  private deployPlayerChaff(): void {
    if (this.gameMode !== 'roam' && this.player.chaff <= 0) return;
    if (this.gameMode !== 'roam') {
      this.player.chaff = Math.max(0, this.player.chaff - 1);
    }
    this.audio.playFlarePop('chaff');
    if (this.gameMode !== 'roam' && this.player.chaff === 0) {
      this.audio.triggerVoiceCallout('BINGO_FLARES');
    }
    const fwd = forwardFromYawPitch(this.player.yaw, this.player.pitch);
    for (let i = 0; i < 3; i++) {
      const px = this.player.pos.x - fwd.x * (7 + i * 3);
      const py = this.player.pos.y - 1.0 + (Math.random() - 0.5) * 2;
      const pz = this.player.pos.z - fwd.z * (7 + i * 3);
      this.flares.push({
        id: this.nextEntityId++,
        fromPlayer: true,
        kind: 'chaff',
        pos: { x: px, y: py, z: pz },
        vel: {
          x: this.player.vel.x * 0.25 + (Math.random() - 0.5) * 32,
          y: this.player.vel.y * 0.2 - 6,
          z: this.player.vel.z * 0.25 + (Math.random() - 0.5) * 32,
        },
        life: 4.5,
      });
      this.spawnSmokePuff(px, py, pz, 0, -2, 0, 5.5, 22, 3.2, 0xcbd5e1);
    }
  }

  // -------------------------------------------------------------------------
  // Main Simulation Step
  // -------------------------------------------------------------------------
  private stepSimulation(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.lastStepDt = dt;
    this.elapsedTime += dt;

    this.updateFloatingOrigin();
    this.world.update(
      this.elapsedTime,
      _playerWorldVec.set(this.player.pos.x, this.player.pos.y, this.player.pos.z),
      _originVec,
    );

    if (this.phase === 'title') {
      // Dramatic Project Wingman Ref 3 rear-3/4 airborne showcase cruising over sunset mountains & clouds!
      this.orbitAngle += dt * 0.11;
      const pPos = this.player.pos;
      const ox = this.floatingOrigin.originX;
      const oy = this.floatingOrigin.originY;
      const oz = this.floatingOrigin.originZ;
      const fwd = forwardFromYawPitch(this.player.yaw, this.player.pitch);
      const angle = 0.28 + Math.sin(this.orbitAngle) * 0.24;
      const dist = 21.5;
      // Position camera behind & slightly starboard so jet frames heroically in right 58% against sunset horizon
      this.camera.position.set(
        pPos.x - ox - fwd.x * dist + Math.sin(angle) * 7.5,
        pPos.y - oy + 4.4 + Math.sin(this.orbitAngle * 0.8) * 0.9,
        pPos.z - oz - fwd.z * dist + Math.cos(angle) * 6.5,
      );
      this.camera.lookAt(
        pPos.x - ox + fwd.x * 16 - 4.2,
        pPos.y - oy + 0.6,
        pPos.z - oz + fwd.z * 16,
      );

      // Gentle banking & glowing afterburner idle on title showcase
      this.player.roll = Math.sin(this.orbitAngle * 0.7) * 0.14;
      this.syncPlayerMesh();
      this.playerRig.updateControls(this.player.surfaces, 0.48, 0.82, this.elapsedTime, 1400);
      this.stepEnemiesInBackground(dt);
      this.updateSunShadowPosition();
      this.audio.updateContinuous({
        throttle: 0.45,
        afterburner: 0.25,
        speedMs: 185,
        gLoad: 1.0,
        aoaDeg: 2.0,
        inCockpit: false,
        seekerProgress: 0,
        rwrAlert: false,
        incomingMissile: false,
        gpwsAlert: false,
        stalling: false,
        phase: 'title',
        enemiesRemaining: 0,
        aceActive: false,
      });
      if (this.handCalibrationOpen || this.handTracker.getLatestSample().active) {
        this.lastHandSample = this.handTracker.update(dt);
      }
      return;
    }

    if (this.phase !== 'playing') {
      if (this.handCalibrationOpen || this.handTracker.getLatestSample().active) {
        this.lastHandSample = this.handTracker.update(dt);
      }
      return;
    }

    const simDt = this.slowMo ? dt * 0.35 : dt;

    if (this.hitMarkerTimer > 0) this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    if (this.manualTargetLockTimer > 0) {
      this.manualTargetLockTimer = Math.max(0, this.manualTargetLockTimer - dt);
    }
    if (this.waveNoticeTimer > 0) {
      this.waveNoticeTimer = Math.max(0, this.waveNoticeTimer - dt);
      if (this.waveNoticeTimer <= 0) this.waveNotice = null;
    }
    if (this.stuntNoticeTimer > 0) {
      this.stuntNoticeTimer = Math.max(0, this.stuntNoticeTimer - dt);
      if (this.stuntNoticeTimer <= 0) this.stuntNotice = null;
    }
    if (this.sonicBoomPulse > 0) {
      this.sonicBoomPulse = Math.max(0, this.sonicBoomPulse - dt * 1.18);
    }

    // Brief 45ms impact hitstop
    if (this.player.hitstopTimer > 0) {
      this.player.hitstopTimer = Math.max(0, this.player.hitstopTimer - dt);
      this.updateCameraRig(dt);
      return;
    }

    const hand = this.handTracker.update(dt);
    this.lastHandSample = hand;

    // Step Cold-Start Electrical, APU, Twin AL-31FP Spool, Canopy & SAS Auto-Trim Hold Bus
    this.chairFly = stepChairFlyBus(this.chairFly, dt, this.player.throttle);

    // 4-Second SAS Auto-Trim Hold when right hand releases flight stick to flip cockpit switches
    if (
      this.prevRightHandMode === 'GRIP_STICK' &&
      hand.right.mode !== 'GRIP_STICK' &&
      !this.player.onGround
    ) {
      this.chairFly.sasTrimHoldTimer = 4.0;
    }
    this.prevRightHandMode = hand.right.mode;

    // Hand HOTAS tactile actions & afterburner detent foley
    if (hand.active) {
      if (hand.left.mode === 'GRIP_THROTTLE' && hand.inAfterburner !== this.prevHandAfterburner) {
        this.audio.playMechanicalFoley('detent');
      }
      this.prevHandAfterburner = hand.left.mode === 'GRIP_THROTTLE' ? hand.inAfterburner : false;

      if (hand.justPickled) this.firePlayerMissile();
      if (hand.airbrakeTap) {
        this.player.airbrakeOn = !this.player.airbrakeOn;
        this.audio.playMechanicalFoley('brake');
      }
      if (hand.lockTargetTap) {
        this.cycleTarget();
      }
      if (hand.dualHandEjectPull) {
        this.chairFly.ejectPullProgress = Math.min(1, this.chairFly.ejectPullProgress + dt * 1.45);
        if (this.chairFly.ejectPullProgress >= 1.0 && !this.chairFly.ejected) {
          this.triggerSafeEjection();
          return;
        }
      } else if (this.chairFly.ejectPullProgress > 0 && this.chairFly.ejectPullProgress < 0.55) {
        this.chairFly.ejectPullProgress = Math.max(0, this.chairFly.ejectPullProgress - dt * 1.2);
      }
    }

    // 3D Hand Reach & Pinch Switch Interaction across all 43 Cockpit Controls
    this.leftHandHoverTarget = null;
    this.rightHandHoverTarget = null;
    if (this.cameraMode === 'cockpit' && hand.active) {
      let handHoveredId: string | null = null;
      if (hand.right.detected && hand.right.mode === 'REACH') {
        const hitR = findNearestCockpitControl(hand.right.cockpitIndexTip, this.cockpitRig.controls);
        if (hitR) {
          this.rightHandHoverTarget = { x: hitR.control.x, y: hitR.control.y, z: hitR.control.z };
          handHoveredId = hitR.control.id;
          if (hand.right.justPinched) {
            this.activateCockpitControl(hitR.control.id);
          }
        }
      }
      if (hand.left.detected && hand.left.mode === 'REACH') {
        const hitL = findNearestCockpitControl(hand.left.cockpitIndexTip, this.cockpitRig.controls);
        if (hitL) {
          this.leftHandHoverTarget = { x: hitL.control.x, y: hitL.control.y, z: hitL.control.z };
          if (!handHoveredId) handHoveredId = hitL.control.id;
          if (hand.left.justPinched) {
            this.activateCockpitControl(hitL.control.id);
          }
        }
      }
      if (handHoveredId) {
        this.hoveredCockpitControlId = handHoveredId;
        this.hoveredCockpitControlSource = 'hand';
      } else if (this.hoveredCockpitControlSource === 'hand') {
        this.hoveredCockpitControlId = null;
        this.hoveredCockpitControlSource = null;
      }
    } else if (this.cameraMode !== 'cockpit') {
      this.hoveredCockpitControlId = null;
      this.hoveredCockpitControlSource = null;
    }

    // Assemble PilotInput (Direct Cursor Steering + Keyboard + Full-Surface Mobile Stick + Gyro + Webcam)
    const throttleDelta =
      (this.keys.has('KeyW') || this.keys.has('ShiftLeft') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ControlLeft') ? 1 : 0);

    const mobileRoll =
      Math.abs(this.mobileInput.stickX) > 0.03
        ? this.mobileInput.stickX
        : this.mobileInput.gyroActive
          ? this.mobileInput.gyroRoll
          : 0;
    const rawMobilePitch =
      Math.abs(this.mobileInput.stickY) > 0.03
        ? this.mobileInput.stickY
        : this.mobileInput.gyroActive
          ? this.mobileInput.gyroPitch
          : 0;
    const mobilePitch = this.invertY ? -rawMobilePitch : rawMobilePitch;

    const rollKey =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) +
      mobileRoll;

    const arrowPitch =
      ((this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('ArrowDown') ? 1 : 0)) *
      (this.invertY ? -1 : 1);
    const pitchKey = arrowPitch + mobilePitch;

    const handStickGripped = hand.active && hand.rightDetected && hand.right.mode === 'GRIP_STICK';
    const handThrottleGripped = hand.active && hand.leftDetected && hand.left.mode === 'GRIP_THROTTLE';

    const yawKey = clamp(
      (this.keys.has('KeyE') ? 1 : 0) -
        (this.keys.has('KeyQ') ? 1 : 0) +
        this.mobileInput.rudder +
        (handStickGripped ? hand.yaw : 0),
      -1,
      1,
    );

    const inCockpitInstrumentZone =
      this.cameraMode === 'cockpit' &&
      (this.hoveredCockpitControlId !== null || this.mouseNormY > 0.04 || hand.active || this.handCalibrationOpen);

    const cursorSteerActive =
      !this.isMobileDevice &&
      !this.touchControlsActive &&
      this.mouseActive &&
      !this.pointerLocked &&
      !this.keys.has('KeyC') &&
      !this.handCalibrationOpen &&
      !inCockpitInstrumentZone &&
      Math.abs(mobileRoll) < 0.04 &&
      Math.abs(mobilePitch) < 0.04;

    // Resolve Follow-Track target telemetry & active Auto-Pursuit blending
    const psmRequested = (this.psmEnabled || Boolean(this.mobileInput.psmHold)) && !this.player.onGround;
    let effectiveRollKey = clamp(rollKey, -1, 1);
    let effectivePitchKey = clamp(pitchKey, -1, 1);
    let effectiveYawKey = yawKey;
    let effectiveDirectThrottle = handThrottleGripped ? hand.throttle : this.mobileInput.throttle;
    let effectiveControlMode = this.controlMode;

    const trackedTarget = this.followTrackMode !== 'off' ? this.autoAcquireTrackTarget() : null;
    if (trackedTarget && !this.player.onGround) {
      const fwdHorizX = -Math.sin(this.player.yaw);
      const fwdHorizZ = -Math.cos(this.player.yaw);
      let maxTerrAhead = getTheaterTerrainHeight(this.player.pos.x, this.player.pos.z, this.theater);
      for (const probeD of [120, 280, 520]) {
        const th = getTheaterTerrainHeight(
          this.player.pos.x + fwdHorizX * probeD,
          this.player.pos.z + fwdHorizZ * probeD,
          this.theater,
        );
        if (th > maxTerrAhead) maxTerrAhead = th;
      }

      const ftSol = computeFollowTrackCommand(this.player, trackedTarget, maxTerrAhead);
      this.lastFollowTrackTargetName = trackedTarget.callsign;
      this.lastFollowTrackTargetFriendly = trackedTarget.isFriendly;
      this.lastFollowTrackRangeM = Math.round(ftSol.rangeM);
      this.lastFollowTrackClosureKts = Math.round(ftSol.closureKts);
      this.lastFollowTrackStatus = ftSol.statusLabel;
      this.lastFollowTrackInEnvelope = ftSol.inGunEnvelope || ftSol.inMissileEnvelope;

      if (this.followTrackMode === 'pursuit' && !this.aerobatics.isActive() && !psmRequested) {
        // Seamless pilot-blended Follow-Track Pursuit: pilot can nudge aim anytime, releasing resumes lock-on!
        const pilotMag = clamp(Math.hypot(effectiveRollKey, effectivePitchKey) * 1.45, 0, 1);
        const autoW = 1 - pilotMag;
        effectiveRollKey = clamp(ftSol.rollCmd * autoW + effectiveRollKey, -1, 1);
        effectivePitchKey = clamp(ftSol.pitchCmd * autoW + effectivePitchKey, -1, 1);
        effectiveYawKey = clamp(ftSol.yawCmd * autoW + effectiveYawKey, -1, 1);
        effectiveControlMode = 'assisted'; // Use coordinated bank-to-turn pursuit cleanly
        if (effectiveDirectThrottle === null && throttleDelta === 0) {
          effectiveDirectThrottle = ftSol.throttleCmd;
          this.player.airbrakeOn = ftSol.wantAirbrake;
        }
      }
    } else {
      if (this.followTrackMode !== 'off' && !this.player.onGround) {
        // Target destroyed/gone -> cleanly disengage follow-track
        this.followTrackMode = 'off';
        this.targetTrackCam = false;
      }
      this.lastFollowTrackStatus = null;
      this.lastFollowTrackTargetName = null;
      this.lastFollowTrackTargetFriendly = false;
      this.lastFollowTrackRangeM = 0;
      this.lastFollowTrackClosureKts = 0;
      this.lastFollowTrackInEnvelope = false;
    }

    const pilotInput: PilotInput = {
      throttleDelta,
      directThrottle: effectiveDirectThrottle,
      rollKey: effectiveRollKey,
      pitchKey: effectivePitchKey,
      yawKey: effectiveYawKey,
      useMouseAim:
        !this.touchControlsActive &&
        this.followTrackMode !== 'pursuit' &&
        this.mouseActive &&
        this.pointerLocked &&
        Math.abs(mobileRoll) < 0.04 &&
        Math.abs(mobilePitch) < 0.04,
      mouseAimActive: this.mouseActive && !this.touchControlsActive,
      cursorSteerActive: cursorSteerActive && this.followTrackMode !== 'pursuit',
      cursorX: this.mouseNormX,
      cursorY: this.mouseNormY,
      controlMode: effectiveControlMode,
      sensitivity: this.controlSensitivity,
      handActive: handStickGripped,
      handPitch: hand.pitch,
      handRoll: hand.roll,
      invertY: this.invertY,
      gameMode: this.gameMode,
      enginePowerFactor: getEnginePowerFactor(this.chairFly),
      parkingBrake: this.chairFly.parkingBrake,
      sasTrimHold: this.chairFly.sasTrimHoldTimer > 0,
    };

    // 1. Flight Physics Step (Aerobatics Director OR Manual Direct-Stick PSM Cobra OR 240 Hz RK4 BET Engine!)
    const wasAirborne = !this.player.onGround;
    const preTouchdownSink = Math.max(0, -this.player.vel.y);

    // Strong manual stick/keyboard override cancels any active scripted trick cleanly
    if (
      this.aerobatics.isActive() &&
      (Math.abs(rollKey) > 0.5 || Math.abs(pitchKey) > 0.5 || psmRequested)
    ) {
      this.aerobatics.cancel(this.player);
      this.showStuntNotice(
        psmRequested ? 'PSM COBRA · DIRECT STICK ACTIVE' : 'MANUAL OVERRIDE · PILOT CONTROL',
        1.6,
      );
    }

    let flightRes = {
      rearmed: false,
      crashed: false,
      crashReason: null as string | null,
      sonicBoomNow: false,
      touchdownNow: false,
      obstacleGraze: false,
      arrestorCaught: false,
      gLocTriggered: false,
    };

    if (this.aerobatics.isActive()) {
      const aeroOut = this.aerobatics.step(this.player, simDt, this.theater);
      flightRes.sonicBoomNow = aeroOut.sonicBoomNow;
      if (aeroOut.pullUpAlert) {
        this.audio.triggerVoiceCallout('PULL_UP');
      }
      if (aeroOut.groundSkimWash) {
        // Visceral ground-effect jet-blast dust & mist cloud swirling off the deck below the Su-30MKI!
        const gY = getTheaterTerrainHeight(this.player.pos.x, this.player.pos.z, this.theater);
        for (let w = 0; w < 2; w++) {
          this.spawnSmokePuff(
            this.player.pos.x + (Math.random() - 0.5) * 14,
            gY + 1.8 + Math.random() * 2.5,
            this.player.pos.z + (Math.random() - 0.5) * 14,
            (Math.random() - 0.5) * 16,
            3.5 + Math.random() * 4.5,
            (Math.random() - 0.5) * 16,
            4.5,
            19.0,
            1.65,
            0xd6d3c8,
          );
        }
      }
      if (aeroOut.notice) {
        this.showStuntNotice(aeroOut.notice, 3.0);
      }
    } else if (!this.player.onGround && (psmRequested || this.manualPsm.isEngaged())) {
      if (!this.manualPsm.isEngaged()) {
        this.manualPsm.engageFromPlayer(this.player);
      }
      const psmThrottle =
        effectiveDirectThrottle !== null
          ? effectiveDirectThrottle
          : clamp(this.player.throttle + throttleDelta * 1.48 * simDt, 0, 1.15);
      const psmOut = this.manualPsm.step(
        this.player,
        {
          pitchStick: clamp(pitchKey * this.controlSensitivity, -1, 1),
          rollStick: clamp(rollKey * this.controlSensitivity, -1, 1),
          yawStick: clamp(yawKey * this.controlSensitivity, -1, 1),
          throttle: psmThrottle,
          airbrake: this.player.airbrakeOn || (pitchKey > 0.78 && this.player.speedMs > 175),
        },
        psmRequested,
        simDt,
        this.theater,
      );
      flightRes.sonicBoomNow = psmOut.sonicBoomNow;
    } else {
      flightRes = stepPlayerFlight(this.player, pilotInput, simDt, this.theater);
      // Apply active catalogue aircraft envelope tuning (subsonic A-10C/B-2 vs Mach 2.5+ PW-Mk.I & Tu-160)
      const activeSpec = getAircraftSpec(this.activeAircraftId);
      if (activeSpec.id !== 'su30mki') {
        const maxAirspeedMs = activeSpec.maxMach * 336;
        if (this.player.speedMs > maxAirspeedMs && !this.player.onGround) {
          const damp = 1 - Math.min(0.45, simDt * 1.4);
          this.player.vel.x *= damp;
          this.player.vel.y *= damp;
          this.player.vel.z *= damp;
          this.player.speedMs = Math.hypot(this.player.vel.x, this.player.vel.y, this.player.vel.z);
        }
        if (!activeSpec.hasAfterburner) {
          this.player.afterburner = 0;
        }
      }
    }

    // Authentic CVN-69 supercarrier stern airwake ("the burble") on final carrier approach
    if (!this.player.onGround && !this.aerobatics.isActive() && !this.manualPsm.isEngaged()) {
      const cX = this.theater === 'newyork' ? CARRIER_CENTER_X : MEGA_CARRIER_X;
      const cZ = this.theater === 'newyork' ? CARRIER_CENTER_Z : MEGA_CARRIER_Z;
      const cY = this.theater === 'newyork' ? CARRIER_DECK_Y : MEGA_CARRIER_DECK_Y;
      const burble = computeCarrierBurbleAccel(
        this.player.pos.x,
        this.player.pos.y,
        this.player.pos.z,
        cX,
        cZ,
        cY,
        this.elapsedTime,
      );
      if (burble.intensity > 0.02) {
        this.player.vel.y += burble.ayMs2 * simDt;
        this.player.vel.x += burble.axMs2 * simDt;
        this.player.shakeTrauma = Math.min(1, this.player.shakeTrauma + burble.intensity * 0.14 * simDt);
      }
    }

    // Physical main-gear rubber tire smoke bursts on runway/carrier touchdown!
    if (wasAirborne && this.player.onGround && !flightRes.crashed && this.player.speedMs > 18) {
      const rightX = Math.cos(this.player.yaw);
      const rightZ = -Math.sin(this.player.yaw);
      const puffScale = 1.0 + Math.min(1.4, preTouchdownSink * 0.18);
      for (const side of [-1, 1] as const) {
        const wx = this.player.pos.x + rightX * side * 2.15;
        const wz = this.player.pos.z + rightZ * side * 2.15;
        const wy = this.player.pos.y - 2.1;
        for (let k = 0; k < 3; k++) {
          this.spawnSmokePuff(
            wx + (Math.random() - 0.5) * 0.9,
            wy + k * 0.25,
            wz + (Math.random() - 0.5) * 0.9,
            (Math.random() - 0.5) * 3.5 + rightX * side * 1.8,
            1.4 + Math.random() * 1.8,
            (Math.random() - 0.5) * 3.5 + rightZ * side * 1.8,
            1.6 * puffScale,
            7.8 * puffScale,
            1.9 + Math.random() * 0.9,
            0xe4e9f0,
          );
        }
      }
      this.player.shakeTrauma = Math.min(1, this.player.shakeTrauma + Math.min(0.45, 0.14 + preTouchdownSink * 0.04));
      this.audio.playMechanicalFoley('gear');
    }

    const onAnyCarrierNow =
      this.theater === 'newyork' || isOnMegaCarrierDeck(this.player.pos.x, this.player.pos.z, 12);
    if (
      onAnyCarrierNow &&
      !this.catapultFoleyFired &&
      this.player.onGround &&
      this.player.throttle > 0.92 &&
      this.player.speedMs > 8
    ) {
      this.catapultFoleyFired = true;
      this.audio.playMechanicalFoley('catapult');
    }
    if (flightRes.sonicBoomNow) {
      this.triggerSonicBoomFeedback(0.38);
    }
    if (flightRes.arrestorCaught) {
      this.audio.playMechanicalFoley('brake');
    }
    if (flightRes.gLocTriggered) {
      this.audio.triggerVoiceCallout('OVER_G');
    }
    if (flightRes.rearmed) {
      this.audio.playRearmChime();
    }
    if (flightRes.obstacleGraze) {
      this.audio.playExplosion(22, 1.3);
      for (let s = 0; s < 18; s++) {
        this.spawnParticle(
          this.player.pos.x + (Math.random() - 0.5) * 8,
          this.player.pos.y - 2,
          this.player.pos.z + (Math.random() - 0.5) * 8,
          (Math.random() - 0.5) * 60,
          12 + Math.random() * 40,
          (Math.random() - 0.5) * 60,
          1.6 + Math.random() * 1.4,
          0.45 + Math.random() * 0.35,
          0xffb84d,
        );
      }
    }
    if (flightRes.crashed) {
      this.spawnExplosion(this.player.pos.x, this.player.pos.y, this.player.pos.z, 2.2);
      this.defeatReason = flightRes.crashReason || 'Aircraft destroyed';
      this.finishGameOver();
      return;
    }

    // 2. Player Weapons Firing
    if (this.cannonCooldown > 0) this.cannonCooldown = Math.max(0, this.cannonCooldown - dt);
    if (this.muzzleTimer > 0) this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);
    if (
      this.mouseLeftDown ||
      this.keys.has('Space') ||
      this.mobileInput.firingCannon ||
      (hand.active && hand.firing)
    ) {
      this.firePlayerCannon();
    }
    this.playerRig.muzzleFlash.visible = this.muzzleTimer > 0;
    this.playerRig.muzzleLight.intensity = this.muzzleTimer > 0 ? 7.5 : 0;

    const showExternalPylons =
      this.playerGlbReady && !this.playerRig.root.userData.hideExternalPylons;
    for (let i = 0; i < 4; i++) {
      this.playerRig.pylonMissiles[i].visible = showExternalPylons && this.player.pylonLoaded[i];
    }

    // 3. Target Acquisition & IR/Radar Seeker Lock
    this.updateSeekerLock(simDt);

    // 4. Combat Entities, Friendly Squadron AI Wingmen, Angel Flares, Volumetric Smoke & Explosions
    this.stepSquadron(simDt);
    this.stepAngelFlareSalvo(simDt);
    this.stepCombatEntities(simDt);
    this.updateSmokePuffs(simDt);
    this.updateExplosions(simDt);

    // 5. Visual Meshes, Continuous LEX/Wingtip Vortices, Airshow Smoke Pods, Particles & Shadow Frustum
    this.syncPlayerMesh();
    this.playerRig.updateControls(
      this.player.surfaces,
      this.player.afterburner,
      this.player.mach,
      this.elapsedTime,
      this.player.aglM,
      this.player.aoaDeg,
      this.player.dynamicPressureKpa,
      this.player.altitudeM,
      ATMOSPHERE_PRESETS[this.atmosphere].sunColor,
    );
    this.updateWingtipVapor(simDt);
    this.updateAirshowSmoke(simDt);
    this.updateSpeedStreaks();
    this.updateParticles(simDt);
    this.updateSunShadowPosition();

    // 6. Camera & 3D Cockpit Instruments
    this.updateCameraRig(dt);
    if (this.cameraMode === 'cockpit') {
      this.syncCockpitInstruments();
    }

    // 7. Continuous Studio-Grade Procedural Web Audio & Adaptive Tactical Score
    let aliveCountAudio = 0;
    let aceActiveAudio = false;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      aliveCountAudio++;
      if (e.isAce) aceActiveAudio = true;
    }
    // 3D camera-to-exhaust aspect dot product for physical AL-31FP intake vs aft-cone directivity
    const ox = this.floatingOrigin.originX;
    const oy = this.floatingOrigin.originY;
    const oz = this.floatingOrigin.originZ;
    const camDx = this.camera.position.x + ox - this.player.pos.x;
    const camDy = this.camera.position.y + oy - this.player.pos.y;
    const camDz = this.camera.position.z + oz - this.player.pos.z;
    const camDist = Math.hypot(camDx, camDy, camDz);
    const fwdAudio = forwardFromYawPitch(this.player.yaw, this.player.pitch);
    const exhaustAspectDot =
      camDist > 0.5
        ? (camDx * fwdAudio.x + camDy * fwdAudio.y + camDz * fwdAudio.z) / camDist
        : -0.85;

    this.audio.updateContinuous({
      throttle: this.player.throttle,
      afterburner: this.player.afterburner,
      speedMs: this.player.speedMs,
      dynamicPressureKpa: this.player.dynamicPressureKpa,
      mach: this.player.mach,
      gLoad: this.player.gLoad,
      aoaDeg: this.player.aoaDeg,
      gearDeploy: this.player.gearDeploy,
      flapDeploy: this.player.flapDeploy,
      airbrakeDeploy: this.player.airbrakeDeploy,
      exhaustAspectDot,
      compressorStallActive: (this.player.compressorStallTimer ?? 0) > 0.05,
      inCockpit: this.cameraMode === 'cockpit',
      seekerProgress: this.seekerLockProgress,
      rwrAlert: this.rwrLocked,
      incomingMissile: this.incomingMissile,
      gpwsAlert: this.player.gpwsWarning,
      stalling: this.player.stalling,
      phase: this.phase,
      enemiesRemaining: aliveCountAudio,
      aceActive: aceActiveAudio,
    });
  }

  private stepEnemiesInBackground(dt: number): void {
    const ox = this.floatingOrigin.originX;
    const oy = this.floatingOrigin.originY;
    const oz = this.floatingOrigin.originZ;
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      stepEnemyUnit(enemy, this.player, false, false, dt, false, this.theater);
      const rig = this.enemyRigs.get(enemy.id);
      if (rig) {
        rig.root.position.set(enemy.pos.x - ox, enemy.pos.y - oy, enemy.pos.z - oz);
        _euler.set(enemy.pitch, enemy.yaw, enemy.roll, 'YXZ');
        rig.root.quaternion.setFromEuler(_euler);
        rig.afterburnerMat.uniforms.uTime.value = this.elapsedTime;
      }
    }
  }

  private updateSeekerLock(dt: number): void {
    const fwd = forwardFromYawPitch(this.player.yaw, this.player.pitch);
    const isBvr = this.player.weaponMode === 'r77';
    const rdrMode = this.chairFly.radarMode;
    const maxRange = isBvr ? (rdrMode === 'TWS' ? 9500 : 7500) : rdrMode === 'ACM' ? 4200 : 6200;
    const lockRate = rdrMode === 'ACM' ? 1.65 : isBvr ? 0.95 : 1.15;

    // Dark avionics bus or Radar OFF prevents seeker lock (IR R-73 still locks passively when avionics + IRST/bus are live)
    if (!isAvionicsBusLive(this.chairFly) || (isBvr && (!this.chairFly.radarPower || rdrMode === 'OFF'))) {
      this.seekerLockProgress = Math.max(0, this.seekerLockProgress - dt * 2.4);
      return;
    }

    if (this.manualTargetLockTimer > 0 && this.lockedTargetId !== null) {
      const manual = this.enemies.find(
        (e) => e.id === this.lockedTargetId && e.alive && e.dyingTimer <= 0,
      );
      if (manual) {
        const dx = manual.pos.x - this.player.pos.x;
        const dy = manual.pos.y - this.player.pos.y;
        const dz = manual.pos.z - this.player.pos.z;
        const dist = Math.hypot(dx, dy, dz);
        const dot = dist > 1 ? (dx * fwd.x + dy * fwd.y + dz * fwd.z) / dist : 0;
        if (dist < maxRange && dot > 0.7) {
          this.seekerLockProgress = Math.min(1, this.seekerLockProgress + dt * lockRate);
        } else {
          this.seekerLockProgress = Math.max(0.1, this.seekerLockProgress - dt * 0.75);
        }
        return;
      }
    }

    let bestId: number | null = null;
    let bestScore = -1;

    for (const e of this.enemies) {
      if (!e.alive || e.dyingTimer > 0) continue;
      const dx = e.pos.x - this.player.pos.x;
      const dy = e.pos.y - this.player.pos.y;
      const dz = e.pos.z - this.player.pos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > maxRange || dist < 60) continue;
      const dot = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / dist;
      if (dot > 0.74) {
        const score = dot * 2 - dist / maxRange + (e.isAce ? 0.15 : 0);
        if (score > bestScore) {
          bestScore = score;
          bestId = e.id;
        }
      }
    }

    if (bestId !== null && bestId === this.lockedTargetId) {
      this.seekerLockProgress = Math.min(1, this.seekerLockProgress + dt * lockRate);
    } else if (bestId !== null) {
      this.lockedTargetId = bestId;
      this.seekerLockProgress = 0.28;
    } else {
      this.lockedTargetId = null;
      this.seekerLockProgress = Math.max(0, this.seekerLockProgress - dt * 1.8);
    }
  }

  private stepCombatEntities(dt: number): void {
    const canEngagePlayer = !this.player.onGround && this.player.aglM > 35;
    if (this.enemyMissileGlobalCooldown > 0) {
      this.enemyMissileGlobalCooldown = Math.max(0, this.enemyMissileGlobalCooldown - dt);
    }
    if (this.playerDamageGraceTimer > 0) {
      this.playerDamageGraceTimer = Math.max(0, this.playerDamageGraceTimer - dt);
    }

    let activePursuers = this.enemies.filter((e) => e.alive && e.aiState === 'PURSUE').length;
    // Solo-fair engagement pacing: 1 active attacker in Waves 1-2, max 2 from Wave 3+
    const maxPursuers = this.wave >= 3 ? 2 : 1;
    let activeHostileMissiles = this.missiles.filter((m) => !m.fromPlayer && !m.decoyed).length;

    this.rwrLocked = false;
    let aliveCount = 0;

    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      aliveCount++;

      const hasThreatMissile = this.missiles.some(
        (m) => m.fromPlayer && m.targetId === enemy.id && !m.decoyed,
      );
      const tokenAvailable = enemy.aiState === 'PURSUE' || activePursuers < maxPursuers;
      const prevState = enemy.aiState;

      const ev = stepEnemyUnit(
        enemy,
        this.player,
        hasThreatMissile,
        canEngagePlayer,
        dt,
        tokenAvailable,
        this.theater,
      );
      if (prevState !== 'PURSUE' && enemy.aiState === 'PURSUE') activePursuers++;
      if (enemy.aiState === 'PURSUE') this.rwrLocked = true;

      if (ev.fireCannon) {
        this.projectiles.push({
          id: this.nextEntityId++,
          fromPlayer: false,
          pos: ev.fireCannon.pos,
          vel: ev.fireCannon.vel,
          life: 1.7,
        });
      }
      // Enforce max 1 live hostile missile + global launch spacing so solo players aren't missile-spammed
      if (ev.fireMissile && this.enemyMissileGlobalCooldown <= 0 && activeHostileMissiles < 1) {
        const isHostileRadar = this.wave >= 2 && (enemy.archetype === 'f14' || enemy.isAce);
        activeHostileMissiles++;
        this.enemyMissileGlobalCooldown = this.wave >= 3 ? 5.5 : 7.5;
        this.missiles.push({
          id: this.nextEntityId++,
          fromPlayer: false,
          guidance: isHostileRadar ? 'radar' : 'ir',
          targetId: -1,
          pos: ev.fireMissile.pos,
          vel: ev.fireMissile.vel,
          speed: 360,
          life: 6.2,
          decoyed: false,
          decoyTarget: null,
          trailIdx: -1,
        });
        if (this.chairFly.ecmAutoFlare) {
          if (isHostileRadar && this.player.chaff > 0) this.deployPlayerChaff();
          else if (this.player.flares > 0) this.deployPlayerFlare();
        }
      }
      if (ev.popFlare) {
        this.flares.push({
          id: this.nextEntityId++,
          fromPlayer: false,
          kind: 'flare',
          pos: ev.popFlare.pos,
          vel: ev.popFlare.vel,
          life: 3.2,
        });
      }
      if (ev.exploded) {
        this.spawnExplosion(
          ev.exploded.pos.x,
          ev.exploded.pos.y,
          ev.exploded.pos.z,
          ev.exploded.isAce ? 2.6 : 2.1,
        );
        const rig = this.enemyRigs.get(enemy.id);
        if (rig) {
          this.scene.remove(rig.root);
          this.enemyRigs.delete(enemy.id);
        }
        this.recordKill(ev.exploded.label, ev.exploded.rewardSl, ev.exploded.isAce);
        continue;
      }

      // Damaged or dying enemy trailing sunset-backlit dark oil smoke + fiery golden ember spark stream!
      if ((enemy.hp < enemy.maxHp * 0.72 || enemy.dyingTimer > 0) && Math.random() < dt * 32) {
        const isDusk = this.atmosphere === 'cordium' || this.atmosphere === 'twilight';
        this.spawnSmokePuff(
          enemy.pos.x,
          enemy.pos.y,
          enemy.pos.z,
          (Math.random() - 0.5) * 6,
          4 + Math.random() * 6,
          (Math.random() - 0.5) * 6,
          3.2,
          17.5,
          2.5,
          enemy.hp < enemy.maxHp * 0.35 || enemy.dyingTimer > 0
            ? (isDusk ? 0x3b262a : 0x2d2a28)
            : (isDusk ? 0xa36d6b : 0x4b5058),
        );
        // Fiery golden ember sparks peeling off burning fuselage (Project Wingman signature!)
        this.spawnParticle(
          enemy.pos.x + (Math.random() - 0.5) * 4,
          enemy.pos.y + (Math.random() - 0.5) * 3,
          enemy.pos.z + (Math.random() - 0.5) * 4,
          (Math.random() - 0.5) * 18,
          (Math.random() - 0.5) * 12,
          (Math.random() - 0.5) * 18,
          1.1 + Math.random() * 1.2,
          0.65 + Math.random() * 0.45,
          Math.random() < 0.5 ? 0xffd166 : 0xff7b29,
        );
      }

      const rig = this.enemyRigs.get(enemy.id);
      if (rig) {
        const ox = this.floatingOrigin.originX;
        const oy = this.floatingOrigin.originY;
        const oz = this.floatingOrigin.originZ;
        rig.root.position.set(enemy.pos.x - ox, enemy.pos.y - oy, enemy.pos.z - oz);
        _euler.set(enemy.pitch, enemy.yaw, enemy.roll, 'YXZ');
        rig.root.quaternion.setFromEuler(_euler);
        rig.afterburnerMat.uniforms.uTime.value = this.elapsedTime;
        const flashHex = enemy.hitFlashTimer > 0 ? 0xffb347 : 0x000000;
        for (const m of rig.bodyMaterials) {
          m.emissive.setHex(flashHex);
          m.emissiveIntensity = enemy.hitFlashTimer > 0 ? 0.95 : 0;
        }
      }

      // Doppler stereo hostile jet flyby whoosh when an enemy screams past within 210m!
      const relX = enemy.pos.x - this.player.pos.x;
      const relY = enemy.pos.y - this.player.pos.y;
      const relZ = enemy.pos.z - this.player.pos.z;
      const flyDist = Math.hypot(relX, relY, relZ);
      if (flyDist > 12 && flyDist < 210) {
        const rvX = this.player.vel.x - enemy.vel.x;
        const rvY = this.player.vel.y - enemy.vel.y;
        const rvZ = this.player.vel.z - enemy.vel.z;
        const closingSpd = (relX * rvX + relY * rvY + relZ * rvZ) / flyDist;
        if (closingSpd > 75) {
          const rightX = Math.cos(this.player.yaw);
          const rightZ = -Math.sin(this.player.yaw);
          const pan = clamp((relX * rightX + relZ * rightZ) / flyDist, -0.9, 0.9);
          this.audio.playHostileFlyby(flyDist, closingSpd, pan);
        }
      }
    }

    if (this.gameMode === 'dogfight' && aliveCount === 0) {
      this.waveClearDelay += dt;
      if (this.waveClearDelay >= 3.2) {
        this.waveClearDelay = 0;
        this.spawnWave(this.wave + 1, false);
      }
    }

    // Step Cannon Projectiles (real 30mm gravity drop + ISA quadratic aerodynamic drag)
    const keptProj: Projectile[] = [];
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      stepBallisticProjectile(p, dt);

      let hit = false;
      if (p.pos.y <= getTheaterTerrainHeight(p.pos.x, p.pos.z, this.theater)) {
        hit = true;
      } else if (p.fromPlayer) {
        for (const e of this.enemies) {
          if (!e.alive || e.dyingTimer > 0) continue;
          const d = Math.hypot(e.pos.x - p.pos.x, e.pos.y - p.pos.y, e.pos.z - p.pos.z);
          if (d < 23) {
            this.damageEnemy(e, 24);
            hit = true;
            break;
          }
        }
      } else {
        const d = Math.hypot(
          this.player.pos.x - p.pos.x,
          this.player.pos.y - p.pos.y,
          this.player.pos.z - p.pos.z,
        );
        if (d < 11) {
          if (this.playerDamageGraceTimer <= 0) {
            this.damagePlayer(3, 'Shot down by hostile cannon fire');
            this.playerDamageGraceTimer = 0.35;
          }
          hit = true;
        }
      }

      // Cannon rounds strike solid skyscrapers with bright concrete/glass sparks!
      if (!hit && checkPointObstacleHit(p.pos.x, p.pos.y, p.pos.z, this.theater, 1.5).hit) {
        hit = true;
        this.spawnParticle(
          p.pos.x,
          p.pos.y,
          p.pos.z,
          (Math.random() - 0.5) * 28,
          8 + Math.random() * 20,
          (Math.random() - 0.5) * 28,
          2.2,
          0.32,
          0xffc46b,
        );
      }

      if (!hit) keptProj.push(p);
    }
    this.projectiles = keptProj;

    // Step Active Homing IR & Radar BVR Missiles (3D Augmented ProNav + Boost-Sustain-Coast!)
    this.incomingMissile = false;
    const keptMissiles: ActiveMissile[] = [];
    for (let i = 0; i < this.missiles.length; i++) {
      const m = this.missiles[i];
      let targetPos = null;
      let targetVel = null;
      if (m.fromPlayer && m.targetId !== null) {
        const e = this.enemies.find((u) => u.id === m.targetId && u.alive);
        if (e) {
          targetPos = e.pos;
          targetVel = e.vel;
        }
      } else if (!m.fromPlayer) {
        targetPos = this.player.pos;
        targetVel = this.player.vel;
        if (!m.decoyed) {
          this.incomingMissile = true;
          const bx = m.pos.x - this.player.pos.x;
          const bz = m.pos.z - this.player.pos.z;
          this.incomingMissileBearingDeg = ((Math.atan2(bx, -bz) * 180) / Math.PI + 360) % 360;
        }
      }

      const prevMx = m.pos.x;
      const prevMy = m.pos.y;
      const prevMz = m.pos.z;
      const res = stepMissile(m, targetPos, this.flares, dt, this.theater, targetVel);

      // Sub-stepped continuous corkscrew rocket smoke ribbon (2 interpolated puffs eliminate dot gaps!)
      const isWarmSky = this.atmosphere === 'cordium' || this.atmosphere === 'twilight';
      const trailHex = m.fromPlayer
        ? (isWarmSky ? 0xffeae0 : 0xf2f0eb)
        : (isWarmSky ? 0xf2a68d : 0xd9c8bd);
      for (const frac of [0.5, 1.0]) {
        const spiralPhase = (this.elapsedTime - (1 - frac) * dt) * 28 + m.id * 3.1;
        const corkX = Math.cos(spiralPhase) * 1.05;
        const corkY = Math.sin(spiralPhase) * 1.05;
        this.spawnSmokePuff(
          prevMx + (m.pos.x - prevMx) * frac + corkX,
          prevMy + (m.pos.y - prevMy) * frac + corkY,
          prevMz + (m.pos.z - prevMz) * frac,
          (Math.random() - 0.5) * 3.0,
          1.0 + (Math.random() - 0.5) * 2.0,
          (Math.random() - 0.5) * 3.0,
          2.2,
          13.2,
          3.2,
          trailHex,
        );
      }

      // Fiery rocket exhaust core spark
      if (Math.random() < dt * (this.isMobileDevice ? 22 : 36)) {
        this.spawnParticle(
          m.pos.x,
          m.pos.y,
          m.pos.z,
          0,
          0,
          0,
          1.4,
          0.18,
          0xffcc70,
        );
      }

      if (res.hitTarget) {
        this.spawnExplosion(m.pos.x, m.pos.y, m.pos.z, 1.65);
        if (m.fromPlayer && m.targetId !== null) {
          const e = this.enemies.find((u) => u.id === m.targetId && u.alive);
          if (e) this.damageEnemy(e, m.guidance === 'radar' ? 120 : 95);
        } else if (!m.fromPlayer) {
          if (this.playerDamageGraceTimer <= 0) {
            this.damagePlayer(
              18,
              m.guidance === 'radar' ? 'Struck by hostile BVR radar missile' : 'Struck by hostile IR missile',
            );
            this.playerDamageGraceTimer = 1.0;
          }
        }
        continue;
      }
      if (res.hitObstacle) {
        this.spawnExplosion(m.pos.x, m.pos.y, m.pos.z, 1.35);
        continue;
      }
      if (!res.expired) {
        keptMissiles.push(m);
      }
    }
    this.missiles = keptMissiles;

    // Step Decoy Flares & Chaff Clouds
    const keptFlares: FlareDecoy[] = [];
    for (let i = 0; i < this.flares.length; i++) {
      const f = this.flares[i];
      f.life -= dt;
      if (f.life <= 0) continue;
      const isChaff = f.kind === 'chaff';
      f.vel.y -= 9.81 * (isChaff ? 0.12 : 0.45) * dt;
      f.vel.x *= 1 - (isChaff ? 1.4 : 0.6) * dt;
      f.vel.z *= 1 - (isChaff ? 1.4 : 0.6) * dt;
      f.pos.x += f.vel.x * dt;
      f.pos.y += f.vel.y * dt;
      f.pos.z += f.vel.z * dt;
      keptFlares.push(f);

      if (Math.random() < dt * 26) {
        if (isChaff) {
          this.spawnParticle(f.pos.x, f.pos.y, f.pos.z, 0, 0, 0, 0.9, 0.25, 0xe2e8f0);
        } else {
          this.spawnSmokePuff(f.pos.x, f.pos.y, f.pos.z, 0, 1.2, 0, 1.4, 6.2, 1.2, 0xe5e3de);
        }
      }
    }
    this.flares = keptFlares;

    this.syncInstancedCombatMeshes();
  }

  private damageEnemy(enemy: EnemyUnit, amount: number): void {
    enemy.hp -= amount;
    enemy.hitFlashTimer = 0.08;
    this.hitMarkerTimer = 0.18;
    this.audio.playHitMarker();

    if (enemy.hp <= 0 && enemy.dyingTimer <= 0) {
      enemy.dyingTimer = 0.55;
      this.player.hitstopTimer = 0.045;
      this.player.shakeTrauma = Math.min(1, this.player.shakeTrauma + 0.36);
      this.spawnExplosion(enemy.pos.x, enemy.pos.y, enemy.pos.z, enemy.isAce ? 1.85 : 1.4);
    }
  }

  private recordKill(label: string, rewardSl: number, isAce: boolean): void {
    this.kills++;
    this.scoreSl += rewardSl;
    if (this.scoreSl > this.bestScoreSl) {
      this.bestScoreSl = this.scoreSl;
      try {
        window.localStorage.setItem('lohegaon28_best_sl', String(this.bestScoreSl));
      } catch {
        // ignore
      }
    }
    this.killFeed.unshift({
      id: this.nextEntityId++,
      text: isAce
        ? `+${rewardSl.toLocaleString()} SL · ★ ACE SPLASHED ★`
        : `+${rewardSl.toLocaleString()} SL · AIRCRAFT DESTROYED`,
      subtext: `${label} neutralized`,
      rewardSl,
      timestamp: this.elapsedTime,
    });
    if (this.killFeed.length > 4) this.killFeed.pop();
    this.audio.triggerVoiceCallout('SPLASH');
    this.emitHudSnapshot();
  }

  private damagePlayer(amount: number, reason: string): void {
    this.player.hp = Math.max(0, this.player.hp - amount);
    this.player.damageFlashTimer = 0.32;
    this.player.shakeTrauma = Math.min(1, this.player.shakeTrauma + 0.45);
    if (this.player.hp <= 0) {
      this.spawnExplosion(this.player.pos.x, this.player.pos.y, this.player.pos.z, 2.2);
      this.defeatReason = reason;
      this.finishGameOver();
    }
  }

  private finishGameOver(): void {
    this.setPhase('gameover');
  }

  private syncInstancedCombatMeshes(): void {
    const ox = this.floatingOrigin.originX;
    const oy = this.floatingOrigin.originY;
    const oz = this.floatingOrigin.originZ;
    const tCount = Math.min(this.projectiles.length, MAX_TRACERS);
    for (let i = 0; i < MAX_TRACERS; i++) {
      if (i < tCount) {
        const p = this.projectiles[i];
        _dummy.position.set(p.pos.x - ox, p.pos.y - oy, p.pos.z - oz);
        _v1.set(p.vel.x, p.vel.y, p.vel.z).normalize();
        _dummy.quaternion.setFromUnitVectors(_v2.set(0, 0, -1), _v1);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.tracerMesh.setMatrixAt(i, _dummy.matrix);
        this.tracerMesh.setColorAt(i, p.fromPlayer ? _playerTracerCol : _enemyTracerCol);
      } else {
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.tracerMesh.setMatrixAt(i, _dummy.matrix);
      }
    }
    this.tracerMesh.instanceMatrix.needsUpdate = true;
    if (this.tracerMesh.instanceColor) this.tracerMesh.instanceColor.needsUpdate = true;

    const mCount = Math.min(this.missiles.length, 32);
    for (let i = 0; i < 32; i++) {
      if (i < mCount) {
        const m = this.missiles[i];
        _dummy.position.set(m.pos.x - ox, m.pos.y - oy, m.pos.z - oz);
        _v1.set(m.vel.x, m.vel.y, m.vel.z).normalize();
        _dummy.quaternion.setFromUnitVectors(_v2.set(0, 0, -1), _v1);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        this.missileMeshPool.setMatrixAt(i, _dummy.matrix);
      } else {
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.missileMeshPool.setMatrixAt(i, _dummy.matrix);
      }
    }
    this.missileMeshPool.instanceMatrix.needsUpdate = true;

    const fCount = Math.min(this.flares.length, 64);
    for (let i = 0; i < 64; i++) {
      if (i < fCount) {
        const f = this.flares[i];
        _dummy.position.set(f.pos.x - ox, f.pos.y - oy, f.pos.z - oz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(0.85 + Math.random() * 0.45);
        _dummy.updateMatrix();
        this.flareMeshPool.setMatrixAt(i, _dummy.matrix);
      } else {
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.flareMeshPool.setMatrixAt(i, _dummy.matrix);
      }
    }
    this.flareMeshPool.instanceMatrix.needsUpdate = true;
  }

  private updateParticles(dt: number): void {
    const ox = this.floatingOrigin.originX;
    const oy = this.floatingOrigin.originY;
    const oz = this.floatingOrigin.originZ;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.pos.addScaledVector(p.vel, dt);
      p.vel.y -= 18 * dt;
      p.vel.multiplyScalar(1 - Math.min(0.6, 0.85 * dt));

      const lifeRatio = 1 - p.age / p.maxAge;
      const spd = p.vel.length();
      _dummy.position.set(p.pos.x - ox, p.pos.y - oy, p.pos.z - oz);
      if (spd > 3.5) {
        _velDir.copy(p.vel).divideScalar(spd);
        _dummy.quaternion.setFromUnitVectors(_zAxis, _velDir);
        const radius = Math.min(0.68, Math.max(0.16, p.size * 0.38 * lifeRatio));
        const streakLen = Math.min(2.6, Math.max(radius * 1.15, spd * 0.022 * (0.45 + lifeRatio * 0.55)));
        _dummy.scale.set(radius, radius, streakLen);
      } else {
        _dummy.quaternion.identity();
        const s = Math.min(0.75, Math.max(0.16, p.size * 0.45 * lifeRatio));
        _dummy.scale.set(s, s, s);
      }
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, p.color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
  }

  private updateWingtipVapor(dt: number): void {
    const highG = !this.player.onGround && (this.player.gLoad > 2.9 || this.player.aoaDeg > 10.5);
    if (!highG) {
      this.hasPrevTips = false;
      return;
    }
    this.vaporSampleTimer += dt;
    if (this.vaporSampleTimer < 0.025) return;
    this.vaporSampleTimer = 0;

    const ox = this.floatingOrigin.originX;
    const oy = this.floatingOrigin.originY;
    const oz = this.floatingOrigin.originZ;
    this.playerRig.wingtipLeftPos.getWorldPosition(_v1);
    this.playerRig.wingtipRightPos.getWorldPosition(_v2);
    _v1.x += ox; _v1.y += oy; _v1.z += oz;
    _v2.x += ox; _v2.y += oy; _v2.z += oz;

    // Sub-step midpoint puff between consecutive ticks for seamless wingtip ribbons
    if (this.hasPrevTips && this.prevTipL.distanceToSquared(_v1) < 900) {
      this.spawnSmokePuff(
        (this.prevTipL.x + _v1.x) * 0.5,
        (this.prevTipL.y + _v1.y) * 0.5,
        (this.prevTipL.z + _v1.z) * 0.5,
        0,
        0,
        0,
        1.2,
        5.2,
        0.74,
        0xf2f6fa,
      );
      this.spawnSmokePuff(
        (this.prevTipR.x + _v2.x) * 0.5,
        (this.prevTipR.y + _v2.y) * 0.5,
        (this.prevTipR.z + _v2.z) * 0.5,
        0,
        0,
        0,
        1.2,
        5.2,
        0.74,
        0xf2f6fa,
      );
    }
    this.spawnSmokePuff(_v1.x, _v1.y, _v1.z, 0, 0, 0, 1.25, 5.6, 0.76, 0xf2f6fa);
    this.spawnSmokePuff(_v2.x, _v2.y, _v2.z, 0, 0, 0, 1.25, 5.6, 0.76, 0xf2f6fa);
    this.prevTipL.copy(_v1);
    this.prevTipR.copy(_v2);
    this.hasPrevTips = true;

    // High-AoA LERX strake condensation vapor clouds sweeping over the twin Su-30MKI wings!
    if (this.player.gLoad > 4.2 || this.player.aoaDeg > 14.5) {
      this.playerRig.lexLeftPos.getWorldPosition(_v1);
      this.playerRig.lexRightPos.getWorldPosition(_v2);
      _v1.x += ox; _v1.y += oy; _v1.z += oz;
      _v2.x += ox; _v2.y += oy; _v2.z += oz;
      this.spawnSmokePuff(_v1.x, _v1.y, _v1.z, 0, 0.4, 0, 1.6, 6.2, 0.48, 0xeef4fb);
      this.spawnSmokePuff(_v2.x, _v2.y, _v2.z, 0, 0.4, 0, 1.6, 6.2, 0.48, 0xeef4fb);
    }
  }

  private stepAngelFlareSalvo(dt: number): void {
    if (this.angelFlareRemaining <= 0) return;
    this.angelFlareTimer -= dt;
    if (this.angelFlareTimer > 0) return;
    this.angelFlareTimer = 0.075;
    this.angelFlareRemaining--;
    const idx = this.angelFlareStep++;

    this.audio.playFlarePop('flare');
    const q = this.getActiveAttitudeQuaternion();
    if (q) {
      _quat.copy(q);
    } else {
      _euler.set(this.player.pitch, this.player.yaw, this.player.roll, 'YXZ');
      _quat.setFromEuler(_euler);
    }
    const fwdV = _v1.set(0, 0, -1).applyQuaternion(_quat);
    const rightV = _v2.set(1, 0, 0).applyQuaternion(_quat);
    const upV = _up.set(0, 1, 0).applyQuaternion(_quat);

    // Fan-arc spread creates the iconic "Angel of Death" glowing flare wings!
    const spreadFrac = 0.45 + (idx / 7) * 0.95;
    const lateralSpd = 26 + spreadFrac * 24;
    const vertBoost = (3.5 - idx) * 3.8 - 10;

    for (const side of [-1, 1] as const) {
      const fx = this.player.pos.x - fwdV.x * 6.5 + rightV.x * side * 1.4;
      const fy = this.player.pos.y - fwdV.y * 6.5 + rightV.y * side * 1.4 - 0.8;
      const fz = this.player.pos.z - fwdV.z * 6.5 + rightV.z * side * 1.4;
      this.flares.push({
        id: this.nextEntityId++,
        fromPlayer: true,
        kind: 'flare',
        pos: { x: fx, y: fy, z: fz },
        vel: {
          x: this.player.vel.x * 0.5 + rightV.x * side * lateralSpd + upV.x * vertBoost,
          y: this.player.vel.y * 0.45 + rightV.y * side * lateralSpd + upV.y * vertBoost,
          z: this.player.vel.z * 0.5 + rightV.z * side * lateralSpd + upV.z * vertBoost,
        },
        life: 4.4,
      });
      // Luminous flare smoke bloom behind each angel flare
      this.spawnSmokePuff(fx, fy, fz, rightV.x * side * 8, -4, rightV.z * side * 8, 2.0, 9.5, 2.2, 0xfff3d1);
    }
  }

  private updateAirshowSmoke(dt: number): void {
    if (this.smokeMode === 'off' || this.player.onGround) return;
    this.airshowSmokeTimer += dt;
    if (this.airshowSmokeTimer < 0.022) return;
    this.airshowSmokeTimer = 0;

    const ox = this.floatingOrigin.originX;
    const oy = this.floatingOrigin.originY;
    const oz = this.floatingOrigin.originZ;

    this.playerRig.wingtipLeftPos.getWorldPosition(_v1);
    this.playerRig.wingtipRightPos.getWorldPosition(_v2);
    _v1.x += ox; _v1.y += oy; _v1.z += oz;
    _v2.x += ox; _v2.y += oy; _v2.z += oz;

    // Color palette: IAF Surya Kiran Tricolor (Saffron / White / Emerald), Pure White, or Project Wingman Crimson
    const leftCol =
      this.smokeMode === 'tricolor' ? 0xff8a1c : this.smokeMode === 'crimson' ? 0xff4e1f : 0xf4f7fb;
    const rightCol =
      this.smokeMode === 'tricolor' ? 0x18b955 : this.smokeMode === 'crimson' ? 0xffa629 : 0xf4f7fb;
    const centerCol =
      this.smokeMode === 'tricolor' ? 0xf8fafc : this.smokeMode === 'crimson' ? 0xff6b2c : 0xf4f7fb;

    this.spawnSmokePuff(_v1.x, _v1.y, _v1.z, 0, 0.3, 0, 2.1, 10.5, 3.6, leftCol);
    this.spawnSmokePuff(_v2.x, _v2.y, _v2.z, 0, 0.3, 0, 2.1, 10.5, 3.6, rightCol);

    // Center stinger dense plume between twin AL-31FP nozzles
    const cx = (_v1.x + _v2.x) * 0.5;
    const cy = (_v1.y + _v2.y) * 0.5 - 0.35;
    const cz = (_v1.z + _v2.z) * 0.5;
    this.spawnSmokePuff(cx, cy, cz, 0, 0.25, 0, 2.4, 12.2, 4.0, centerCol);
  }

  private syncPlayerMesh(): void {
    this.playerRig.root.position.set(
      this.player.pos.x - this.floatingOrigin.originX,
      this.player.pos.y - this.floatingOrigin.originY,
      this.player.pos.z - this.floatingOrigin.originZ,
    );
    const aeroQuat = this.getActiveAttitudeQuaternion();
    if (aeroQuat) {
      this.playerRig.root.quaternion.copy(aeroQuat);
    } else {
      _euler.set(this.player.pitch, this.player.yaw, this.player.roll, 'YXZ');
      this.playerRig.root.quaternion.setFromEuler(_euler);
    }
  }

  private updateSunShadowPosition(): void {
    const p = ATMOSPHERE_PRESETS[this.atmosphere];
    const px = this.player.pos.x - this.floatingOrigin.originX;
    const py = this.player.pos.y - this.floatingOrigin.originY;
    const pz = this.player.pos.z - this.floatingOrigin.originZ;
    this.sunLight.target.position.set(px, py, pz);
    this.sunLight.position.set(
      px + p.sunDir.x * 110,
      py + Math.max(24, p.sunDir.y * 110 + 30),
      pz + p.sunDir.z * 110,
    );
    // Always keep real-time self-shadows enabled on the hero fighter (crisp tailfin/wing shadows in mid-air!)
    this.sunLight.castShadow = this.qualitySettings.enableShadows;
  }

  private resetCameraRig(): void {
    const ox = this.floatingOrigin.originX;
    const oy = this.floatingOrigin.originY;
    const oz = this.floatingOrigin.originZ;
    const fwd = forwardFromYawPitch(this.player.yaw, this.player.pitch);
    this.camPos.set(
      this.player.pos.x - fwd.x * 16.0,
      this.player.pos.y + 2.85,
      this.player.pos.z - fwd.z * 16.0,
    );
    this.camLook.set(
      this.player.pos.x + fwd.x * 58,
      this.player.pos.y + 2.15,
      this.player.pos.z + fwd.z * 58,
    );
    this.prevCamAnchor.set(this.player.pos.x, this.player.pos.y, this.player.pos.z);
    this.hasCamAnchor = true;
    this.camera.position.set(this.camPos.x - ox, this.camPos.y - oy, this.camPos.z - oz);
    this.camera.lookAt(this.camLook.x - ox, this.camLook.y - oy, this.camLook.z - oz);
  }

  private updateSpeedStreaks(): void {
    const spd = this.player.speedMs;
    const lowAltBoost = clamp(1 - this.player.aglM / 2200, 0, 1) * 0.35;
    const intensity =
      this.player.onGround || spd < 310
        ? 0
        : clamp((spd - 310) / 260 + this.player.afterburner * 0.22 + lowAltBoost * clamp((spd - 290) / 140, 0, 1), 0, 1);

    if (intensity <= 0.01) {
      this.speedStreaksLine.visible = false;
      return;
    }
    this.speedStreaksLine.visible = true;
    this.speedStreaksMat.opacity = intensity * 0.11;

    const fwd = forwardFromYawPitch(this.player.yaw, this.player.pitch);
    const rightX = Math.cos(this.player.yaw);
    const rightZ = -Math.sin(this.player.yaw);
    const upX = -fwd.y * Math.sin(this.player.yaw);
    const upY = Math.cos(this.player.pitch);
    const upZ = -fwd.y * Math.cos(this.player.yaw);

    const ox = this.floatingOrigin.originX;
    const oy = this.floatingOrigin.originY;
    const oz = this.floatingOrigin.originZ;
    const px = this.player.pos.x - ox;
    const py = this.player.pos.y - oy;
    const pz = this.player.pos.z - oz;

    const arr = this.speedStreaksPosAttr.array as Float32Array;
    const count = this.speedStreakOffsets.length / 4;
    const tunnelLen = 180.0;
    const travel = (this.elapsedTime * spd * 1.15) % tunnelLen;
    const baseLen = 7.0 + intensity * 16.0;

    for (let i = 0; i < count; i++) {
      const rx = this.speedStreakOffsets[i * 4 + 0];
      const ry = this.speedStreakOffsets[i * 4 + 1];
      const phase = this.speedStreakOffsets[i * 4 + 2];
      const lenScale = this.speedStreakOffsets[i * 4 + 3];

      const zAlong = 115.0 - ((phase + travel) % tunnelLen);
      const bx = px + rightX * rx + upX * ry + fwd.x * zAlong;
      const by = py + upY * ry + fwd.y * zAlong;
      const bz = pz + rightZ * rx + upZ * ry + fwd.z * zAlong;
      const sl = baseLen * lenScale;

      const idx = i * 6;
      arr[idx + 0] = bx;
      arr[idx + 1] = by;
      arr[idx + 2] = bz;
      arr[idx + 3] = bx - fwd.x * sl;
      arr[idx + 4] = by - fwd.y * sl;
      arr[idx + 5] = bz - fwd.z * sl;
    }
    this.speedStreaksPosAttr.needsUpdate = true;
  }

  private updateCameraRig(dt: number): void {
    const machFrac = clamp((this.player.mach - 0.68) / 1.52, 0, 1);
    const lowAltRush =
      !this.player.onGround
        ? clamp(1 - this.player.aglM / 1800, 0, 1) * clamp((this.player.speedMs - 220) / 260, 0, 1)
        : 0;
    const boomFovKick = this.sonicBoomPulse * this.sonicBoomPulse * 5.2;
    const speedFovBoost =
      !this.zoomToggleOn && !this.mouseRightDown
        ? this.player.afterburner * 11.5 + machFrac * 15.5 + lowAltRush * 6.0 + boomFovKick
        : boomFovKick * 0.4;
    const maxFov = this.cameraMode === 'cockpit' ? 84 : 96;
    const desiredFov = clamp(this.targetFov + speedFovBoost, 20, maxFov);
    this.currentFov += (desiredFov - this.currentFov) * (1 - Math.exp(-8.5 * dt));
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    const ox = this.floatingOrigin.originX;
    const oy = this.floatingOrigin.originY;
    const oz = this.floatingOrigin.originZ;
    const transonicRumble =
      !this.player.onGround && Math.abs(this.player.mach - 1.0) < 0.055
        ? (1 - Math.abs(this.player.mach - 1.0) / 0.055) * 0.20
        : 0;
    const traumaSq =
      this.player.shakeTrauma * this.player.shakeTrauma +
      transonicRumble * transonicRumble +
      this.sonicBoomPulse * this.sonicBoomPulse * 0.14;
    // Smooth multi-octave physical airframe buffet (eliminates harsh raw Math.random() pixel-jitter glitches!)
    const bt = this.elapsedTime;
    const waveX = Math.sin(bt * 43.7) * 0.55 + Math.sin(bt * 79.3 + 1.3) * 0.30 + Math.sin(bt * 127.1 + 2.7) * 0.15;
    const waveY = Math.cos(bt * 51.1 + 0.6) * 0.55 + Math.cos(bt * 89.7 + 2.1) * 0.30 + Math.cos(bt * 139.3 + 0.4) * 0.15;
    const shakeX = waveX * traumaSq * 0.46;
    const shakeY = waveY * traumaSq * 0.46;

    if (this.cameraMode === 'cockpit') {
      const aeroQuat = this.getActiveAttitudeQuaternion();
      if (aeroQuat) {
        _quat.copy(aeroQuat);
      } else {
        _euler.set(this.player.pitch, this.player.yaw, this.player.roll, 'YXZ');
        _quat.setFromEuler(_euler);
      }
      // Physical pilot head inertia under G-load, sideslip, afterburner pushback & stall/transonic buffet!
      const targetHeadSag = clamp((this.player.gLoad - 1.0) * -0.011, -0.085, 0.045);
      const targetLatShift = clamp(this.player.sideslipDeg * -0.0028, -0.045, 0.045);
      const headBlend = 1 - Math.exp(-11 * dt);
      this.headOffsetX += (targetLatShift - this.headOffsetX) * headBlend;
      this.headOffsetY += (targetHeadSag - this.headOffsetY) * headBlend;

      const aoaBuffet =
        !this.player.onGround && this.player.aoaDeg > 13.5
          ? clamp((this.player.aoaDeg - 13.5) / 20.0, 0, 1) * 0.016
          : 0;
      const transonicBuffet =
        Math.abs(this.player.mach - 1.0) < 0.06 ? (1 - Math.abs(this.player.mach - 1.0) / 0.06) * 0.015 : 0;
      const surgeBuffet = (this.player.compressorStallTimer ?? 0) > 0.05 ? 0.022 : 0;
      const totalBuffet = aoaBuffet + transonicBuffet + surgeBuffet;
      const bufX = Math.sin(this.elapsedTime * 57.3) * totalBuffet;
      const bufY = Math.cos(this.elapsedTime * 71.1) * totalBuffet;

      const abHeadPush = this.player.afterburner * 0.045 + (this.player.catapultActive ? 0.055 : 0);
      _v1
        .set(
          this.headOffsetX + bufX,
          1.38 + this.headOffsetY + bufY,
          -4.75 + abHeadPush,
        )
        .applyQuaternion(_quat);
      this.camera.position.set(
        this.player.pos.x - ox + _v1.x + shakeX * 0.18,
        this.player.pos.y - oy + _v1.y + shakeY * 0.18,
        this.player.pos.z - oz + _v1.z,
      );
      if (Math.abs(this.freeLookYaw) > 0.005 || Math.abs(this.freeLookPitch) > 0.005) {
        _freeLookEuler.set(this.freeLookPitch, this.freeLookYaw, 0, 'YXZ');
        _freeLookQuat.setFromEuler(_freeLookEuler);
        this.camera.quaternion.copy(_quat).multiply(_freeLookQuat);
      } else {
        this.camera.quaternion.copy(_quat);
      }
      return;
    }

    if (this.cameraMode === 'nose') {
      const aeroQuat = this.getActiveAttitudeQuaternion();
      if (aeroQuat) {
        _quat.copy(aeroQuat);
      } else {
        _euler.set(this.player.pitch, this.player.yaw, this.player.roll, 'YXZ');
        _quat.setFromEuler(_euler);
      }
      _v1.set(0, 0.65, -9.2).applyQuaternion(_quat);
      this.camera.position.set(
        this.player.pos.x - ox + _v1.x + shakeX * 0.12,
        this.player.pos.y - oy + _v1.y + shakeY * 0.12,
        this.player.pos.z - oz + _v1.z,
      );
      this.camera.quaternion.copy(_quat);
      return;
    }

    if (this.cameraMode === 'orbit') {
      this.orbitAngle += dt * 0.35;
      const r = 25;
      this.camera.position.set(
        this.player.pos.x - ox + Math.cos(this.orbitAngle) * r,
        this.player.pos.y - oy + 6.0,
        this.player.pos.z - oz + Math.sin(this.orbitAngle) * r,
      );
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(
        this.player.pos.x - ox,
        this.player.pos.y - oy + 0.8,
        this.player.pos.z - oz,
      );
      return;
    }

    if (this.cameraMode === 'flyby') {
      // Airshow Telephoto Flyby Camera: plants ahead of your trajectory, pans as you tear past with Doppler roar!
      const spd = Math.max(40, Math.hypot(this.player.vel.x, this.player.vel.y, this.player.vel.z));
      const vx = spd > 42 ? this.player.vel.x / spd : -Math.sin(this.player.yaw);
      const vy = spd > 42 ? this.player.vel.y / spd : 0;
      const vz = spd > 42 ? this.player.vel.z / spd : -Math.cos(this.player.yaw);
      const dxC = this.player.pos.x - this.flybyCamPos.x;
      const dyC = this.player.pos.y - this.flybyCamPos.y;
      const dzC = this.player.pos.z - this.flybyCamPos.z;
      const camDist = Math.hypot(dxC, dyC, dzC);
      const passedDist = dxC * vx + dyC * vy + dzC * vz;

      if (!this.flybyAnchored || camDist > 420 || passedDist > 210) {
        this.flybySide *= -1;
        const leadDist = clamp(spd * 0.85, 130, 230);
        const sideX = -vz * this.flybySide;
        const sideZ = vx * this.flybySide;
        const tx = this.player.pos.x + vx * leadDist + sideX * 26;
        const tz = this.player.pos.z + vz * leadDist + sideZ * 26;
        const gY = getTheaterTerrainHeight(tx, tz, this.theater);
        const ty = Math.max(gY + 5.5, this.player.pos.y + vy * leadDist * 0.45 + 7.0);
        this.flybyCamPos.set(tx, ty, tz);
        this.flybyAnchored = true;
        this.flybyWhooshFired = false;
      }

      if (!this.flybyWhooshFired && camDist < 82) {
        this.flybyWhooshFired = true;
        this.audio.playHostileFlyby(camDist, spd, this.flybySide * 0.45);
      }

      this.camera.position.set(
        this.flybyCamPos.x - ox + shakeX * 0.35,
        this.flybyCamPos.y - oy + shakeY * 0.35,
        this.flybyCamPos.z - oz,
      );
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(
        this.player.pos.x - ox,
        this.player.pos.y - oy + 0.6,
        this.player.pos.z - oz,
      );
      return;
    }

    // Project Wingman / Ace Combat Dynamic Banking Chase Cam + Follow-Track / Padlock (Hold Alt or Follow-Track)
    const padlockHeld =
      this.followTrackMode === 'padlock' ||
      this.keys.has('AltLeft') ||
      this.keys.has('AltRight');
    const trackedCamTarget =
      padlockHeld || this.followTrackMode === 'pursuit'
        ? this.resolveTrackedTarget()
        : null;

    const lookYaw = this.player.yaw + this.freeLookYaw;
    const lookPitch = clamp(this.player.pitch + this.freeLookPitch, -1.22, 1.22);
    // During dramatic aerobatic tricks OR manual high-AoA PSM Cobra, anchor chase camera along flight velocity vector!
    const aeroActive = this.aerobatics.isActive();
    const psmHighAoa = this.manualPsm.isEngaged() && Math.abs(this.player.aoaDeg) > 26;
    const psmAoaFrac = psmHighAoa ? clamp((Math.abs(this.player.aoaDeg) - 26) / 60, 0, 1) : 0;
    const aeroBias = this.aerobatics.getCameraBias();
    let fwd = forwardFromYawPitch(lookYaw, lookPitch);
    if (aeroActive || psmHighAoa) {
      const hSpd = Math.hypot(this.player.vel.x, this.player.vel.z);
      if (hSpd > 20) {
        const velFwd = {
          x: this.player.vel.x / hSpd,
          y: clamp(this.player.vel.y / Math.max(80, this.player.speedMs), -0.55, 0.55),
          z: this.player.vel.z / hSpd,
        };
        const blendV = aeroActive ? 1.0 : psmAoaFrac;
        fwd = {
          x: fwd.x * (1 - blendV) + velFwd.x * blendV,
          y: fwd.y * (1 - blendV) + velFwd.y * blendV,
          z: fwd.z * (1 - blendV) + velFwd.z * blendV,
        };
        const fLen = Math.hypot(fwd.x, fwd.y, fwd.z) || 1;
        fwd.x /= fLen;
        fwd.y /= fLen;
        fwd.z /= fLen;
      }
    }

    // Subtle lateral turn lead + hero airshow 3/4 side offset during tricks & manual Cobra pulls
    const rightX = Math.cos(lookYaw);
    const rightZ = -Math.sin(lookYaw);
    const turnSideShift =
      clamp(this.player.yawRate * 1.45, -2.6, 2.6) +
      (aeroActive ? aeroBias.sideOffset : psmAoaFrac * 7.8);

    // Elastic supersonic chase framing scaled cleanly for fighters vs colossal 40m heavy bombers!
    const activeSpec = getAircraftSpec(this.activeAircraftId);
    const chaseDist =
      15.2 +
      activeSpec.chaseDistAdd +
      this.player.afterburner * 4.4 +
      machFrac * 2.8 -
      this.player.airbrakeDeploy * 1.6 +
      (aeroActive ? aeroBias.distAdd : psmAoaFrac * 4.2);

    if (trackedCamTarget && padlockHeld) {
      // Ace Combat Target Padlock Cam: smoothly places camera behind jet along target sightline
      const toTgtX = trackedCamTarget.pos.x - this.player.pos.x;
      const toTgtY = trackedCamTarget.pos.y - this.player.pos.y;
      const toTgtZ = trackedCamTarget.pos.z - this.player.pos.z;
      const toLen = Math.hypot(toTgtX, toTgtY, toTgtZ) || 1;
      const tx = toTgtX / toLen;
      const ty = toTgtY / toLen;
      const tz = toTgtZ / toLen;
      _v1.set(
        this.player.pos.x - tx * (chaseDist + 2.0),
        Math.max(2.0, this.player.pos.y - ty * (chaseDist + 2.0) + 3.1 + activeSpec.chaseElevAdd),
        this.player.pos.z - tz * (chaseDist + 2.0),
      );
      _v2.set(
        this.player.pos.x + tx * 65,
        this.player.pos.y + ty * 65 + 1.8,
        this.player.pos.z + tz * 65,
      );
    } else {
      const groundFloorCam = getTheaterTerrainHeight(this.player.pos.x, this.player.pos.z, this.theater) + 2.4;
      let camDirX = fwd.x;
      let camDirY = fwd.y;
      let camDirZ = fwd.z;
      // In Follow-Track Pursuit mode, apply gentle 34% target-framing bias so both crosshair & tracked aircraft stay framed!
      if (trackedCamTarget && this.followTrackMode === 'pursuit') {
        const toTgtX = trackedCamTarget.pos.x - this.player.pos.x;
        const toTgtY = trackedCamTarget.pos.y - this.player.pos.y;
        const toTgtZ = trackedCamTarget.pos.z - this.player.pos.z;
        const toLen = Math.hypot(toTgtX, toTgtY, toTgtZ) || 1;
        camDirX = camDirX * 0.66 + (toTgtX / toLen) * 0.34;
        camDirY = camDirY * 0.66 + (toTgtY / toLen) * 0.34;
        camDirZ = camDirZ * 0.66 + (toTgtZ / toLen) * 0.34;
        const cLen = Math.hypot(camDirX, camDirY, camDirZ) || 1;
        camDirX /= cLen;
        camDirY /= cLen;
        camDirZ /= cLen;
      }
      _v1.set(
        this.player.pos.x - camDirX * chaseDist + rightX * turnSideShift,
        Math.max(
          groundFloorCam,
          this.player.pos.y -
            camDirY * chaseDist +
            2.85 +
            activeSpec.chaseElevAdd +
            (aeroActive ? aeroBias.elevAdd : psmAoaFrac * 1.1),
        ),
        this.player.pos.z - camDirZ * chaseDist + rightZ * turnSideShift,
      );
      _v2.set(
        this.player.pos.x + camDirX * (aeroActive || psmHighAoa ? 12 : 64) - rightX * (aeroActive || psmHighAoa ? 0 : turnSideShift * 1.35),
        this.player.pos.y + camDirY * (aeroActive || psmHighAoa ? 12 : 64) + (aeroActive || psmHighAoa ? 0.8 : 2.15),
        this.player.pos.z + camDirZ * (aeroActive || psmHighAoa ? 12 : 64) - rightZ * (aeroActive || psmHighAoa ? 0 : turnSideShift * 1.35),
      );
    }

    // Advance camera anchor by exact per-frame aircraft displacement BEFORE spring damping!
    // Eliminates high-speed Mach 1-2.5 velocity lag rubber-banding & frame-dt micro-stutter completely.
    if (this.hasCamAnchor) {
      const moveX = this.player.pos.x - this.prevCamAnchor.x;
      const moveY = this.player.pos.y - this.prevCamAnchor.y;
      const moveZ = this.player.pos.z - this.prevCamAnchor.z;
      const moveDistSq = moveX * moveX + moveY * moveY + moveZ * moveZ;
      if (moveDistSq < 350 * 350) {
        this.camPos.x += moveX;
        this.camPos.y += moveY;
        this.camPos.z += moveZ;
        this.camLook.x += moveX;
        this.camLook.y += moveY;
        this.camLook.z += moveZ;
      } else {
        this.camPos.copy(_v1);
        this.camLook.copy(_v2);
      }
    } else {
      this.camPos.copy(_v1);
      this.camLook.copy(_v2);
      this.hasCamAnchor = true;
    }
    this.prevCamAnchor.set(this.player.pos.x, this.player.pos.y, this.player.pos.z);

    const camBlend = 1 - Math.exp(-12.5 * dt);
    this.camPos.lerp(_v1, camBlend);
    this.camLook.lerp(_v2, 1 - Math.exp(-15.5 * dt));

    // Smooth visceral horizon roll follow (22% of bank in Assisted, 35% in Pro) so turns feel electric
    const targetCamRoll = (trackedCamTarget && padlockHeld)
      ? 0
      : this.player.roll * (this.controlMode === 'pro' ? 0.35 : 0.22);
    this.camRoll += (targetCamRoll - this.camRoll) * (1 - Math.exp(-8.5 * dt));

    this.camera.position.set(
      this.camPos.x - ox + shakeX,
      this.camPos.y - oy + shakeY,
      this.camPos.z - oz,
    );
    // Compute rolled up-vector perpendicular to forward axis
    _up.set(0, 1, 0);
    if (Math.abs(this.camRoll) > 0.002) {
      const lookDir = _v1.copy(this.camLook).sub(this.camPos).normalize();
      _up.applyAxisAngle(lookDir, this.camRoll);
    }
    this.camera.up.copy(_up);
    this.camera.lookAt(this.camLook.x - ox, this.camLook.y - oy, this.camLook.z - oz);
  }

  private syncCockpitInstruments(): void {
    const radarData = this.buildRadarData();
    const lockedEnemy = this.enemies.find((e) => e.id === this.lockedTargetId && e.alive);
    let lockedTargetDistM = 0;
    let lockedTargetHudOffset: { dxDeg: number; dyDeg: number } | null = null;
    if (lockedEnemy) {
      const dx = lockedEnemy.pos.x - this.player.pos.x;
      const dy = lockedEnemy.pos.y - this.player.pos.y;
      const dz = lockedEnemy.pos.z - this.player.pos.z;
      lockedTargetDistM = Math.hypot(dx, dy, dz);
      _euler.set(this.player.pitch, this.player.yaw, this.player.roll, 'YXZ');
      _invQuat.setFromEuler(_euler).invert();
      _v1.set(dx, dy, dz).applyQuaternion(_invQuat);
      if (_v1.z < -5) {
        lockedTargetHudOffset = {
          dxDeg: (Math.atan2(_v1.x, -_v1.z) * 180) / Math.PI,
          dyDeg: (Math.atan2(_v1.y, -_v1.z) * 180) / Math.PI,
        };
      }
    }
    this.cockpitRig.setHoveredControl(this.hoveredCockpitControlId);
    this.cockpitRig.updateInstruments({
      player: this.player,
      chairFly: this.chairFly,
      radarBlips: radarData.blips,
      runwayVec: radarData.runwayVec,
      rwrLocked: this.rwrLocked,
      incomingMissile: this.incomingMissile,
      lockedTargetName: lockedEnemy ? lockedEnemy.label : null,
      lockedTargetDistM,
      time: this.elapsedTime,
      headOffsetX: this.headOffsetX,
      headOffsetY: this.headOffsetY,
      freeLookYaw: this.freeLookYaw,
      freeLookPitch: this.freeLookPitch,
      atmosphere: this.atmosphere,
      lockedTargetHudOffset,
      squadronRoster: this.squadronDirector.toHudRoster(this.player.pos),
      aircraftId: this.activeAircraftId,
    });

    const hand = this.lastHandSample ?? this.handTracker.getLatestSample();
    this.pilotHands.update({
      left: hand.left,
      right: hand.right,
      stickAnchorLocal: this.cockpitRig.stickAnchorLocal,
      throttleAnchorLocal: this.cockpitRig.throttleAnchorLocal,
      leftHoverTarget: this.leftHandHoverTarget,
      rightHoverTarget: this.rightHandHoverTarget,
      dt: this.lastStepDt || 0.016,
      visible: this.cameraMode === 'cockpit' && hand.active,
    });
  }

  // -------------------------------------------------------------------------
  // HUD Telemetry & Screen Projection Snapshot
  // -------------------------------------------------------------------------
  private projectWorldToScreen(x: number, y: number, z: number): {
    sx: number;
    sy: number;
    inFront: boolean;
    onScreen: boolean;
  } {
    _proj
      .set(
        x - this.floatingOrigin.originX,
        y - this.floatingOrigin.originY,
        z - this.floatingOrigin.originZ,
      )
      .project(this.camera);
    const inFront = _proj.z >= -1 && _proj.z <= 1;
    const sx = (_proj.x + 1) * 0.5;
    const sy = (1 - _proj.y) * 0.5;
    const onScreen = inFront && sx >= 0.03 && sx <= 0.97 && sy >= 0.03 && sy <= 0.97;
    return { sx, sy, inFront, onScreen };
  }

  private buildRadarData(): {
    blips: Array<{ dx: number; dz: number; isLocked: boolean; isMissile: boolean; isAce?: boolean }>;
    landmarkBlips: Array<{
      id: string;
      dx: number;
      dz: number;
      shortName: string;
      category: WorldLandmark['category'];
      isActiveWaypoint?: boolean;
    }>;
    runwayVec: { x1: number; z1: number; x2: number; z2: number };
  } {
    // Wide 38 km Compass-Nav scope in Free Roam so distant cities, mountains & snowy peaks are visible!
    const rangeM = this.gameMode === 'roam' ? 38000 : 6500;
    const hRad = (this.player.headingDeg * Math.PI) / 180;
    const cosH = Math.cos(hRad);
    const sinH = Math.sin(hRad);

    const toRadar = (wx: number, wz: number) => {
      const rx = (wx - this.player.pos.x) / rangeM;
      const rz = (wz - this.player.pos.z) / rangeM;
      const dx = rx * cosH + rz * sinH;
      const dz = -rx * sinH + rz * cosH;
      return { dx, dz };
    };

    const blips: Array<{ dx: number; dz: number; isLocked: boolean; isMissile: boolean; isAce?: boolean }> = [];
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const p = toRadar(e.pos.x, e.pos.z);
      const len = Math.hypot(p.dx, p.dz);
      const scale = len > 0.94 ? 0.94 / len : 1;
      blips.push({
        dx: p.dx * scale,
        dz: p.dz * scale,
        isLocked: e.id === this.lockedTargetId,
        isMissile: false,
        isAce: e.isAce,
      });
    }
    for (const m of this.missiles) {
      if (m.fromPlayer) continue;
      const p = toRadar(m.pos.x, m.pos.z);
      if (Math.hypot(p.dx, p.dz) <= 1.0) {
        blips.push({ dx: p.dx, dz: p.dz, isLocked: false, isMissile: true });
      }
    }

    const landmarkBlips: Array<{
      id: string;
      dx: number;
      dz: number;
      shortName: string;
      category: WorldLandmark['category'];
      isActiveWaypoint?: boolean;
    }> = [];
    if (this.theater === 'lohegaon') {
      for (const lm of WORLD_LANDMARKS) {
        const p = toRadar(lm.x, lm.z);
        const len = Math.hypot(p.dx, p.dz);
        const isActive = lm.id === this.activeWaypointId;
        // Clamp active waypoint to rim so you always have a directional compass guide; show others within 1.15x range
        if (!isActive && len > 1.12) continue;
        const scale = len > 0.88 ? 0.88 / len : 1;
        landmarkBlips.push({
          id: lm.id,
          dx: p.dx * scale,
          dz: p.dz * scale,
          shortName: lm.shortName,
          category: lm.category,
          isActiveWaypoint: isActive,
        });
      }
    }

    const r1 =
      this.theater === 'newyork'
        ? { x: CARRIER_CENTER_X, z: CARRIER_CENTER_Z - CARRIER_LENGTH_M * 0.5 }
        : runwayLocalToWorld(-RUNWAY_LENGTH_M * 0.5, 0);
    const r2 =
      this.theater === 'newyork'
        ? { x: CARRIER_CENTER_X, z: CARRIER_CENTER_Z + CARRIER_LENGTH_M * 0.5 }
        : runwayLocalToWorld(RUNWAY_LENGTH_M * 0.5, 0);
    const p1 = toRadar(r1.x, r1.z);
    const p2 = toRadar(r2.x, r2.z);

    return {
      blips,
      landmarkBlips,
      runwayVec: {
        x1: clamp(p1.dx, -0.95, 0.95),
        z1: clamp(p1.dz, -0.95, 0.95),
        x2: clamp(p2.dx, -0.95, 0.95),
        z2: clamp(p2.dz, -0.95, 0.95),
      },
    };
  }

  private emitHudSnapshot(): void {
    const fwd = forwardFromYawPitch(this.player.yaw, this.player.pitch);
    const aimFwd = forwardFromYawPitch(this.player.aimYaw, this.player.aimPitch);

    const boresightProj = this.projectWorldToScreen(
      this.player.pos.x + fwd.x * 600,
      this.player.pos.y + fwd.y * 600,
      this.player.pos.z + fwd.z * 600,
    );
    const aimProj = this.projectWorldToScreen(
      this.player.pos.x + aimFwd.x * 600,
      this.player.pos.y + aimFwd.y * 600,
      this.player.pos.z + aimFwd.z * 600,
    );

    const targets: TargetScreenProjection[] = [];
    let lockedName: string | null = null;
    let lockedDist = 0;
    let aceActive = false;

    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.isAce) aceActive = true;
      const distM = Math.hypot(
        e.pos.x - this.player.pos.x,
        e.pos.y - this.player.pos.y,
        e.pos.z - this.player.pos.z,
      );
      const isLocked = e.id === this.lockedTargetId;
      if (isLocked) {
        lockedName = e.label;
        lockedDist = distM;
      }

      const proj = this.projectWorldToScreen(e.pos.x, e.pos.y, e.pos.z);
      let leadX: number | null = null;
      let leadY: number | null = null;
      if (isLocked && distM < 2400) {
        const leadPt = computeGunLeadPoint(this.player.pos, this.player.vel, e.pos, e.vel, 980);
        const lp = this.projectWorldToScreen(leadPt.x, leadPt.y, leadPt.z);
        if (lp.inFront) {
          leadX = lp.sx;
          leadY = lp.sy;
        }
      }

      let dx = proj.sx - 0.5;
      let dy = proj.sy - 0.5;
      if (!proj.inFront) {
        dx = -dx;
        dy = -dy;
      }
      const edgeAngleRad = Math.atan2(dy, dx);

      targets.push({
        id: e.id,
        label: e.label,
        callsign: e.callsign,
        archetype: e.archetype,
        isAce: e.isAce,
        screenX: proj.sx,
        screenY: proj.sy,
        inFront: proj.inFront,
        onScreen: proj.onScreen,
        distanceM: distM,
        hpRatio: clamp(e.hp / e.maxHp, 0, 1),
        isLocked,
        leadX,
        leadY,
        edgeAngleRad,
      });
    }

    const radar = this.buildRadarData();
    const hand = this.handTracker.update(0);
    const activeKillFeed = this.killFeed.filter((k) => this.elapsedTime - k.timestamp < 5.5);

    const combatZoneDistM = Math.hypot(
      this.player.pos.x - DOGFIGHT_ARENA_CENTER_X,
      this.player.pos.z - DOGFIGHT_ARENA_CENTER_Z,
    );
    const outOfCombatZone =
      this.gameMode === 'dogfight' && combatZoneDistM > DOGFIGHT_ARENA_RADIUS_M;
    const nearestLandmark =
      this.theater === 'lohegaon'
        ? findNearestWorldLandmark(this.player.pos.x, this.player.pos.z)
        : null;

    let activeWaypoint: ActiveWaypointProjection | null = null;
    if (this.activeWaypointId && this.theater === 'lohegaon') {
      const lm = WORLD_LANDMARKS.find((w) => w.id === this.activeWaypointId);
      if (lm) {
        const distM = Math.hypot(lm.x - this.player.pos.x, lm.z - this.player.pos.z);
        const brg = Math.round(
          headingDegFromForward(lm.x - this.player.pos.x, lm.z - this.player.pos.z),
        ) % 360;
        const proj = this.projectWorldToScreen(lm.x, Math.max(lm.y + 180, 320), lm.z);
        activeWaypoint = {
          id: lm.id,
          name: lm.name,
          shortName: lm.shortName,
          distKm: distM / 1000,
          bearingDeg: brg,
          etaSec: Math.round(distM / Math.max(80, this.player.speedMs)),
          screenX: proj.sx,
          screenY: proj.sy,
          inFront: proj.inFront,
          onScreen: proj.onScreen,
        };
      }
    }

    this.onHudUpdate({
      phase: this.phase,
      theater: this.theater,
      gameMode: this.gameMode,
      playerWorldX: Math.round(this.player.pos.x),
      playerWorldZ: Math.round(this.player.pos.z),
      outOfCombatZone,
      combatZoneDistM: Math.round(combatZoneDistM),
      combatZoneRadiusM: DOGFIGHT_ARENA_RADIUS_M,
      nearestLandmark,
      activeWaypoint,
      landmarkBlips: radar.landmarkBlips,
      atmosphere: this.atmosphere,
      cameraMode: this.cameraMode,
      qualityTier: this.qualityTier,
      effectiveQuality: this.qualitySettings.effective,
      fps: this.fpsGovernor.currentFps,
      iasKts: Math.round(this.player.iasKts),
      mach: this.player.mach,
      altM: Math.round(this.player.altitudeM),
      aglM: Math.round(this.player.aglM),
      headingDeg: Math.round(this.player.headingDeg) % 360,
      throttlePct: Math.round(this.player.throttle * 100),
      wepActive: this.player.throttle > 1.0,
      gLoad: this.player.gLoad,
      aoaDeg: this.player.aoaDeg,
      sideslipDeg: this.player.sideslipDeg,
      vsiMs: this.player.vsiMs,
      fuelPct: Math.round((this.player.fuelKg / Math.max(1, this.player.maxFuelKg)) * 100),
      thrustKn: Math.round(this.player.thrustKn),
      massTons: Number((this.player.massKg / 1000).toFixed(1)),
      blackout: this.player.blackout,
      redout: this.player.redout,
      tvcActive: Math.hypot(this.player.tvcPitch, this.player.tvcYaw) > 0.25 && this.player.thrustKn > 40,
      groundEffect: this.player.groundEffect,
      catapultActive: this.player.catapultActive,
      arrestorEngaged: this.player.arrestorEngaged,
      windKts: Math.round(this.player.windKts),
      hp: Math.round(this.player.hp),
      maxHp: this.player.maxHp,
      damageFlash: this.player.damageFlashTimer,
      cannonAmmo: this.player.cannonAmmo,
      maxCannonAmmo: this.player.maxCannonAmmo,
      missiles: this.player.missiles,
      maxMissiles: this.player.maxMissiles,
      bvrMissiles: this.player.bvrMissiles,
      maxBvrMissiles: this.player.maxBvrMissiles,
      weaponMode: this.player.weaponMode,
      pylonLoaded: [...this.player.pylonLoaded] as [boolean, boolean, boolean, boolean],
      flares: this.player.flares,
      maxFlares: this.player.maxFlares,
      chaff: this.player.chaff,
      maxChaff: this.player.maxChaff,
      gearDown: this.player.gearDown,
      flaps: this.player.flaps,
      airbrakeOn: this.player.airbrakeOn,
      sasEnabled: this.player.sasEnabled,
      altHoldEnabled: this.player.altHoldEnabled,
      onGround: this.player.onGround,
      stalling: this.player.stalling,
      gpwsWarning: this.player.gpwsWarning,
      rwrLocked: this.rwrLocked,
      incomingMissile: this.incomingMissile,
      incomingMissileBearingDeg: Math.round(this.incomingMissileBearingDeg),
      seekerLockProgress: this.seekerLockProgress,
      lockedTargetId: this.lockedTargetId,
      lockedTargetName: lockedName,
      lockedTargetDistM: Math.round(lockedDist),
      aceActive,
      wave: this.wave,
      enemiesRemaining: this.enemies.filter((e) => e.alive).length,
      kills: this.kills,
      scoreSl: this.scoreSl,
      bestScoreSl: this.bestScoreSl,
      zoomFov: Math.round(this.currentFov),
      isZoomed: this.currentFov < 48,
      hitMarkerTimer: this.hitMarkerTimer,
      rearmNotice:
        this.player.rearmFlashTimer > 0
          ? this.theater === 'newyork'
            ? 'USS EISENHOWER CVN-69 · REPAIRED & REARMED'
            : 'VAPO RWY 28 · REPAIRED & REARMED'
          : null,
      waveNotice: this.waveNotice,
      killFeed: activeKillFeed,
      aimScreenX:
        !this.pointerLocked && this.mouseActive && !this.isMobileDevice
          ? clamp((this.mouseNormX + 1) * 0.5, 0.04, 0.96)
          : clamp(aimProj.inFront ? aimProj.sx : 0.5, 0.06, 0.94),
      aimScreenY:
        !this.pointerLocked && this.mouseActive && !this.isMobileDevice
          ? clamp((this.mouseNormY + 1) * 0.5, 0.06, 0.94)
          : clamp(aimProj.inFront ? aimProj.sy : 0.5, 0.08, 0.92),
      boresightX: clamp(boresightProj.inFront ? boresightProj.sx : 0.5, 0.05, 0.95),
      boresightY: clamp(boresightProj.inFront ? boresightProj.sy : 0.5, 0.05, 0.95),
      targets,
      radarBlips: radar.blips,
      runwayRadarVec: radar.runwayVec,
      chairFly: { ...this.chairFly },
      webcamActive: hand.active,
      webcamStatus: hand.status,
      cameraPermission: hand.permissionState,
      cameraError: hand.errorMessage,
      handModelReady: hand.modelReady,
      handBackend: hand.backend,
      handLatencyMs: Math.round(hand.latencyMs * 10) / 10,
      handCalibrated: hand.calibrated,
      handCalibrationOpen: this.handCalibrationOpen,
      handLeftMode: hand.left.mode,
      handRightMode: hand.right.mode,
      handPitch: hand.pitch,
      handRoll: hand.roll,
      handYaw: hand.yaw,
      handThrottle: hand.throttle,
      handAfterburnerDetent: hand.atAfterburnerDetent,
      hoveredCockpitControl: (() => {
        if (this.cameraMode !== 'cockpit' || !this.hoveredCockpitControlId) return null;
        const ctrl = this.cockpitRig.controls.find((c) => c.id === this.hoveredCockpitControlId);
        if (!ctrl) return null;
        ctrl.hitbox.getWorldPosition(_v2);
        _v2.project(this.camera);
        if (_v2.z < -1 || _v2.z > 1) return null;
        const desc = this.describeCockpitControl(ctrl.id);
        return {
          id: ctrl.id,
          label: desc.label,
          stateText: desc.stateText,
          hintText: desc.hintText,
          screenX: clamp((_v2.x + 1) * 0.5, 0.08, 0.92),
          screenY: clamp((1 - _v2.y) * 0.5, 0.1, 0.88),
        };
      })(),
      invertY: this.invertY,
      controlMode: this.controlMode,
      controlSensitivity: this.controlSensitivity,
      targetTrackCam: this.followTrackMode !== 'off',
      followTrackMode: this.followTrackMode,
      followTrackTargetName: this.lastFollowTrackTargetName,
      followTrackTargetIsFriendly: this.lastFollowTrackTargetFriendly,
      followTrackRangeM: this.lastFollowTrackRangeM,
      followTrackClosureKts: this.lastFollowTrackClosureKts,
      followTrackStatus: this.lastFollowTrackStatus,
      followTrackInEnvelope: this.lastFollowTrackInEnvelope,
      psmEnabled: this.psmEnabled || Boolean(this.mobileInput.psmHold),
      psmEngaged: this.manualPsm.isEngaged(),
      psmPeakAoaDeg: Math.round(this.manualPsm.getPeakAoaDeg()),
      pointerLocked: this.pointerLocked,
      muted: this.audio.isMuted(),
      audioMix: this.audio.getMixSettings(),
      activeManeuver: this.aerobatics.getHudState(),
      smokeMode: this.smokeMode,
      slowMo: this.slowMo,
      angelFlaresActive: this.angelFlareRemaining > 0,
      stuntNotice: this.stuntNotice,
      activeAircraftId: this.activeAircraftId,
      activeAircraftName: getAircraftSpec(this.activeAircraftId).name,
      activeAircraftRole: getAircraftSpec(this.activeAircraftId).role,
      squadronOrder: this.squadronDirector.order,
      activeSquadronSlot: this.squadronDirector.activeSlot,
      squadronRoster: this.squadronDirector.toHudRoster(this.player.pos).map((item) => {
        const m = this.squadronDirector.members[item.slot];
        if (!m || item.isPlayer || !item.alive) return item;
        const proj = this.projectWorldToScreen(m.pos.x, m.pos.y, m.pos.z);
        return {
          ...item,
          screenX: proj.sx,
          screenY: proj.sy,
          onScreen: proj.onScreen,
        };
      }),
      defeatReason: this.defeatReason,
    });
  }

  /**
   * Steps all AI-controlled friendly squadron wingmen, synchronizes their 3D PBR rigs,
   * and spawns live cannon tracers & homing missiles when AI wingmen engage hostiles.
   */
  private stepSquadron(dt: number): void {
    if (this.gameMode !== 'squadron' || this.squadronDirector.members.length === 0) return;

    const fires = this.squadronDirector.update(
      dt,
      this.getPlayerPilotState(),
      this.enemies,
      (x, z) => getTheaterTerrainHeight(x, z, this.theater),
    );

    const ox = this.floatingOrigin.originX;
    const oy = this.floatingOrigin.originY;
    const oz = this.floatingOrigin.originZ;
    const sunColor = ATMOSPHERE_PRESETS[this.atmosphere].sunColor;

    for (const m of this.squadronDirector.members) {
      const entry = this.squadronRigs.get(m.slot);
      if (!entry) continue;
      const isVisibleWingman = m.alive && m.slot !== this.squadronDirector.activeSlot;
      entry.rig.root.visible = isVisibleWingman;
      if (!isVisibleWingman) continue;

      entry.rig.root.position.set(m.pos.x - ox, m.pos.y - oy, m.pos.z - oz);
      _euler.set(m.pitch, m.yaw, m.roll, 'YXZ');
      entry.rig.root.quaternion.setFromEuler(_euler);

      const agl = Math.max(0, m.pos.y - getTheaterTerrainHeight(m.pos.x, m.pos.z, this.theater));
      entry.rig.updateControls(
        {
          aileron: clamp(-m.roll * 0.6, -1, 1),
          elevator: clamp(m.pitch * 0.5, -1, 1),
          rudder: 0,
          canard: clamp(m.pitch * 0.4, -1, 1),
          flapDeploy: 0,
          airbrake: 0,
          gearDeploy: 0,
          tvcPitch: clamp(m.pitch * 0.35, -1, 1),
          tvcYaw: 0,
        },
        m.afterburner,
        m.speed / 335,
        this.elapsedTime,
        agl,
        Math.abs(m.roll) * 8,
        18,
        m.pos.y,
        sunColor,
      );
    }

    for (const fire of fires) {
      if (fire.kind === 'cannon') {
        this.projectiles.push({
          id: this.nextEntityId++,
          fromPlayer: true,
          pos: { ...fire.pos },
          vel: {
            x: fire.dir.x * 1020,
            y: fire.dir.y * 1020,
            z: fire.dir.z * 1020,
          },
          life: 1.9,
        });
      } else {
        this.missiles.push({
          id: this.nextEntityId++,
          fromPlayer: true,
          guidance: 'ir',
          targetId: fire.targetEnemyId,
          pos: { ...fire.pos },
          vel: {
            x: fire.dir.x * 540,
            y: fire.dir.y * 540,
            z: fire.dir.z * 540,
          },
          speed: 560,
          life: 10.5,
          age: 0,
          decoyed: false,
          decoyTarget: null,
          trailIdx: -1,
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // Lossless Render Loop with Adaptive Mobile 60-FPS Governor & Software GL Pacing
  // -------------------------------------------------------------------------
  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 8);
      } else {
        if (sync) gl.deleteSync(sync);
        if (!this.qaFrozen) {
          this.frameId = window.setTimeout(cb, 160);
        }
      }
    };
    this.frameId = window.setTimeout(poll, 8);
  }

  private renderScene(): void {
    if (this.usePostPipeline && this.postPipeline) {
      try {
        const palette = ATMOSPHERE_PRESETS[this.atmosphere];
        const showHeat =
          this.qualitySettings.enableHeatHaze &&
          this.cameraMode !== 'cockpit' &&
          this.cameraMode !== 'nose' &&
          this.player.afterburner > 0.22;
        if (showHeat) {
          this.playerRig.afterburnerLeft.getWorldPosition(_nozL);
          this.playerRig.afterburnerRight.getWorldPosition(_nozR);
        }
        const lowAltZoom =
          !this.player.onGround
            ? clamp(1 - this.player.aglM / 1800, 0, 1) * clamp((this.player.speedMs - 260) / 240, 0, 1)
            : 0;
        const speedBlurVal = this.player.onGround
          ? 0
          : clamp((this.player.mach - 0.90) / 1.15 * 0.72 + this.player.afterburner * 0.24 + lowAltZoom * 0.28, 0, 1);
        const machShockVal = Math.max(
          this.sonicBoomPulse,
          !this.player.onGround && Math.abs(this.player.mach - 1.0) < 0.035
            ? (1 - Math.abs(this.player.mach - 1.0) / 0.035) * 0.24
            : 0,
        );
        // Subtle peripheral cloud mist strictly deep inside cumulus core (never washes out crisp high-altitude skies!)
        const cloudBotY = this.theater === 'newyork' ? 1450 : 1850;
        const cloudTopY = this.theater === 'newyork' ? 3200 : 3750;
        const camWorldY = this.player.pos.y;
        const inCloudFrac =
          camWorldY > cloudBotY && camWorldY < cloudTopY
            ? Math.pow(Math.sin(((camWorldY - cloudBotY) / (cloudTopY - cloudBotY)) * Math.PI), 2.0)
            : 0;
        const cloudMistVal = this.qualitySettings.enableVolumetricClouds
          ? clamp(inCloudFrac * 0.38 * Math.max(0, Math.sin(this.player.pos.x * 0.0005 + this.player.pos.z * 0.0004)), 0, 0.35)
          : 0;

        this.postPipeline.render({
          scene: this.scene,
          camera: this.camera,
          time: this.elapsedTime,
          dt: this.lastStepDt,
          sunDir: palette.sunDir,
          sunColor: palette.glow,
          sunGlare: palette.sunGlareIntensity,
          exposure: palette.exposure,
          afterburner: this.player.afterburner,
          speedBlur: speedBlurVal,
          machShock: machShockVal,
          cloudMist: cloudMistVal,
          blackout: this.player.blackout,
          redout: this.player.redout,
          isCockpit: this.cameraMode === 'cockpit',
          worldOrigin: _originVec,
          nozzleLeftWorld: showHeat ? _nozL : null,
          nozzleRightWorld: showHeat ? _nozR : null,
          enableVolumetricClouds: this.qualitySettings.enableVolumetricClouds,
          enableBloom: this.fpsGovernor.dynamicBloomAllowed && this.qualitySettings.enableBloom,
          enableGodRays: this.qualitySettings.enableGodRays,
          enableHeatHaze: showHeat,
          enableFsrUpscale: this.qualitySettings.enableFsrUpscale,
        });
      } catch {
        this.usePostPipeline = false;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.setRenderTarget(null);
        this.renderer.render(this.scene, this.camera);
      }
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Collimated ILS-31 HUD Combiner Glass rendered cleanly OVER clouds & ACES tone-mapping (1 draw call, cockpit only)
    if (this.cameraMode === 'cockpit') {
      this.hudOverlayCam.fov = this.camera.fov;
      this.hudOverlayCam.aspect = this.camera.aspect;
      this.hudOverlayCam.updateProjectionMatrix();
      const prevAutoClear = this.renderer.autoClear;
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.hudOverlayScene, this.hudOverlayCam);
      this.renderer.autoClear = prevAutoClear;
    }
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastPerfTime) / 1000);
    this.lastPerfTime = now;

    // Smooth clamped frame dt eliminates browser scheduling & GC micro-stutters in flight/camera motion!
    const clampedDt = Math.min(rawDt, 0.04);
    this.smoothDt = this.smoothDt * 0.72 + clampedDt * 0.28;

    // Zero-Degradation Adaptive FPS Governor (tunes FSR internal scale / DPR without turning off AAA visuals!)
    const govRes = this.fpsGovernor.recordFrame(rawDt);
    if (govRes.dprChanged) {
      this.renderer.setPixelRatio(this.fpsGovernor.currentDpr);
    }
    if (govRes.dprChanged || govRes.scaleChanged) {
      if (this.postPipeline) {
        const w = Math.max(this.container.clientWidth, 320);
        const h = Math.max(this.container.clientHeight, 240);
        this.postPipeline.resize(
          w,
          h,
          this.fpsGovernor.currentDpr,
          this.fpsGovernor.currentInternalScale,
        );
      }
    }

    this.stepSimulation(this.smoothDt);
    this.renderScene();

    if (now - this.lastHudEmitTime >= this.qualitySettings.hudIntervalMs) {
      this.lastHudEmitTime = now;
      this.emitHudSnapshot();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mouseup', this.onCanvasMouseUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('mousemove', this.onCanvasMouseMove);
    canvas.removeEventListener('mousedown', this.onCanvasMouseDown);
    canvas.removeEventListener('wheel', this.onCanvasWheel);
    canvas.removeEventListener('contextmenu', this.onContextMenu);
    canvas.removeEventListener('webglcontextlost', this.onContextLost);
    canvas.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.resizeObserver?.disconnect();
    this.handTracker.stop();
    this.audio.dispose();
    this.postPipeline?.dispose();
    if (this.envRenderTarget) this.envRenderTarget.dispose();
    for (const rt of Object.values(this.hdriEnvTargets)) {
      rt?.dispose();
    }
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
