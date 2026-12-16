import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { markSubtreeSharedCache, mergeStaticSubtree } from './geometryOptimizer';
import type { AircraftId, EnemyArchetype } from './types';

export interface LoadedFighterModel {
  scene: THREE.Group;
  parts: Record<string, THREE.Object3D>;
  gearObjects: THREE.Object3D[];
  gearClosedObjects?: THREE.Object3D[];
  nozzleOffsets?: [number, number, number];
  nozzlePositions?: Array<[number, number, number]>;
  nozzleScale?: number;
  hasAfterburner?: boolean;
  yOffset?: number;
  wingtipOffsets?: [number, number, number];
  pylonOffsets?: Array<[number, number, number]>;
  hideExternalPylons?: boolean;
  strobeOffset?: [number, number, number];
  vaporScale?: [number, number, number];
  addRecessedTurbineGlow?: boolean;
}

const MODEL_PATHS: Record<'su30mki' | EnemyArchetype, string> = {
  su30mki: '/models/su30mki.glb',
  su27: '/models/su27.glb',
  f14: '/models/f14b.glb',
  su37: '/models/f18f.glb', // Distinct real Sketchfab F/A-18F Super Hornet PBR model
  pwmk1: '/models/pwmk1.glb',
};

interface CatalogGlbEntry {
  url: string;
  yOffset: number;
  nozzleOffsets: [number, number, number];
  nozzlePositions?: Array<[number, number, number]>;
  nozzleScale?: number;
  hasAfterburner?: boolean;
  wingtipOffsets: [number, number, number];
  pylonOffsets?: Array<[number, number, number]>;
  hideExternalPylons?: boolean;
  strobeOffset?: [number, number, number];
  vaporScale?: [number, number, number];
  normalizeTargetLengthM?: number;
  rotateYRad?: number;
  centerXZ?: boolean;
  isPwMk1?: boolean;
  albedoTintHex: number;
  albedoBoost?: number;
  envIntensity: number;
  roughnessTarget?: number;
  metalnessTarget?: number;
  bakeWeathering?: boolean;
  glassTintHex?: number;
  glassOpacity?: number;
  glassIridescence?: number;
  addRecessedTurbineGlow?: boolean;
}

const CATALOG_GLB_CONFIG: Record<AircraftId, CatalogGlbEntry> = {
  su30mki: {
    url: '/models/su30mki.glb',
    yOffset: 1.26,
    nozzleOffsets: [1.25, -0.175, 9.28],
    nozzlePositions: [
      [-1.25, -0.175, 9.28],
      [1.25, -0.175, 9.28],
    ],
    nozzleScale: 1.0,
    hasAfterburner: true,
    wingtipOffsets: [7.15, 0.29, 5.54],
    pylonOffsets: [
      [-3.15, -0.22, 2.05],
      [3.15, -0.22, 2.05],
      [-4.95, -0.18, 3.35],
      [4.95, -0.18, 3.35],
    ],
    strobeOffset: [0, 1.52, 2.0],
    albedoTintHex: 0x94aac4,
    envIntensity: 0.92,
  },
  su27: {
    url: '/models/su27.glb',
    yOffset: 1.15,
    nozzleOffsets: [1.19, -0.28, 8.97],
    nozzlePositions: [
      [-1.19, -0.28, 8.97],
      [1.19, -0.28, 8.97],
    ],
    nozzleScale: 0.98,
    hasAfterburner: true,
    wingtipOffsets: [7.2, 0.15, 4.4],
    pylonOffsets: [
      [-3.1, -0.26, 2.1],
      [3.1, -0.26, 2.1],
      [-4.85, -0.22, 3.3],
      [4.85, -0.22, 3.3],
    ],
    strobeOffset: [0, 1.22, 1.55],
    albedoTintHex: 0x9cb4cf,
    envIntensity: 0.94,
    addRecessedTurbineGlow: true,
  },
  f14b: {
    url: '/models/f14b.glb',
    yOffset: 0.96,
    nozzleOffsets: [1.43, -0.02, 8.85],
    nozzlePositions: [
      [-1.43, -0.02, 8.85],
      [1.43, -0.02, 8.85],
    ],
    nozzleScale: 1.02,
    hasAfterburner: true,
    wingtipOffsets: [8.4, 0.14, 2.2],
    // Authentic Grumman F-14B wing-glove & ventral fuselage tunnel stations (never floating under swing-wings!)
    pylonOffsets: [
      [-2.15, -0.42, 0.6],
      [2.15, -0.42, 0.6],
      [-0.88, -0.68, 1.1],
      [0.88, -0.68, 1.1],
    ],
    strobeOffset: [0, 1.02, 1.05],
    albedoTintHex: 0xb6c2cf,
    envIntensity: 0.92,
    addRecessedTurbineGlow: true,
  },
  f18f: {
    url: '/models/f18f.glb',
    yOffset: 0.84,
    nozzleOffsets: [0.68, -0.02, 8.22],
    nozzlePositions: [
      [-0.68, -0.02, 8.22],
      [0.68, -0.02, 8.22],
    ],
    nozzleScale: 0.88,
    hasAfterburner: true,
    wingtipOffsets: [6.8, 0.14, 3.1],
    pylonOffsets: [
      [-2.48, -0.26, 1.35],
      [2.48, -0.26, 1.35],
      [-4.12, -0.22, 2.05],
      [4.12, -0.22, 2.05],
    ],
    strobeOffset: [0, 0.88, 0.9],
    albedoTintHex: 0xb2becb,
    envIntensity: 0.92,
    addRecessedTurbineGlow: true,
  },
  pwmk1: {
    url: '/models/pwmk1.glb',
    yOffset: 0.95,
    nozzleOffsets: [1.68, -0.04, 8.04],
    nozzlePositions: [
      [-1.68, -0.04, 8.04],
      [1.68, -0.04, 8.04],
    ],
    nozzleScale: 0.96,
    hasAfterburner: true,
    wingtipOffsets: [7.4, 0.18, 4.2],
    hideExternalPylons: true,
    strobeOffset: [0, 1.25, 1.4],
    isPwMk1: true,
    albedoTintHex: 0xffffff,
    envIntensity: 1.15,
    addRecessedTurbineGlow: true,
  },
  f22: {
    url: '/models/f22.glb',
    yOffset: 0.15,
    nozzleOffsets: [0.78, -0.27, 7.12],
    nozzlePositions: [
      [-0.78, -0.27, 7.12],
      [0.78, -0.27, 7.12],
    ],
    nozzleScale: 0.84,
    hasAfterburner: true,
    wingtipOffsets: [6.7, 0.16, 3.4],
    hideExternalPylons: true,
    strobeOffset: [0, 1.25, 0.9],
    normalizeTargetLengthM: 18.9,
    rotateYRad: Math.PI, // Nose was at +Z in raw asset; rotate 180 deg so nose points cleanly to -Z
    centerXZ: true,
    albedoTintHex: 0xc2cbd6, // Authentic USAF Have-Glass V metallic raptor stealth sheen
    envIntensity: 1.05,
    roughnessTarget: 0.40,
    metalnessTarget: 0.50,
    bakeWeathering: true,
    glassTintHex: 0xa27a24, // Iconic gold ITO F-22 Raptor bubble canopy
    glassOpacity: 0.62,
    glassIridescence: 0.58,
    addRecessedTurbineGlow: true,
  },
  a10: {
    url: '/models/a10.glb',
    yOffset: 0.45,
    nozzleOffsets: [1.38, 1.22, 4.45],
    nozzlePositions: [
      [-1.38, 1.22, 4.45],
      [1.38, 1.22, 4.45],
    ],
    nozzleScale: 0.78,
    hasAfterburner: false, // High-bypass GE TF34 turbofans — NO supersonic afterburner cones!
    wingtipOffsets: [8.7, 0.25, 0.6],
    hideExternalPylons: true, // Real FlightGear A-10C GLB carries its own authentic wing stations & centerline tank
    strobeOffset: [0, 1.48, 2.2],
    albedoTintHex: 0xe2e6ec, // Preserve FlightGear Ghost Grey + Shark Mouth Warthog livery cleanly
    envIntensity: 0.85,
    roughnessTarget: 0.58,
    metalnessTarget: 0.24,
    bakeWeathering: true,
    glassTintHex: 0x2a3b48,
    glassOpacity: 0.54,
    glassIridescence: 0.22,
  },
  b2: {
    url: '/models/b2.glb',
    yOffset: 0.25,
    nozzleOffsets: [3.2, 0.42, 3.85],
    nozzlePositions: [
      [-3.8, 0.42, 3.6],
      [-2.3, 0.42, 3.9],
      [2.3, 0.42, 3.9],
      [3.8, 0.42, 3.6],
    ],
    nozzleScale: 0.72,
    hasAfterburner: false, // Subsonic stealth quad GE F118 buried troughs — NO afterburner cones!
    wingtipOffsets: [18.9, 0.1, 4.8],
    hideExternalPylons: true,
    strobeOffset: [0, 1.25, -0.8],
    vaporScale: [2.2, 0.68, 1.25],
    albedoTintHex: 0xffffff, // Lift dark FlightGear B-2 stealth charcoal texture to sculpted USAF slate-grey
    albedoBoost: 2.55,
    envIntensity: 1.32,
    roughnessTarget: 0.42,
    metalnessTarget: 0.28,
    bakeWeathering: false,
    glassTintHex: 0x524528,
    glassOpacity: 0.64,
    glassIridescence: 0.38,
  },
  tu160: {
    url: '/models/tu160.glb',
    yOffset: 0.4,
    nozzleOffsets: [3.4, -1.96, 6.98],
    nozzlePositions: [
      [-4.09, -1.96, 6.98],
      [-2.73, -1.96, 6.98],
      [2.73, -1.96, 6.98],
      [4.08, -1.96, 6.98],
    ],
    nozzleScale: 1.04,
    hasAfterburner: true,
    wingtipOffsets: [19.8, 0.3, 6.2],
    hideExternalPylons: true,
    strobeOffset: [0, 3.2, 10.5],
    vaporScale: [2.35, 0.92, 1.85],
    albedoTintHex: 0xf8fafc, // Gleaming anti-flash White Swan nuclear-thermal white coating!
    envIntensity: 0.88,
    roughnessTarget: 0.36,
    metalnessTarget: 0.16,
    bakeWeathering: false,
    glassTintHex: 0x263442,
    glassOpacity: 0.62,
    glassIridescence: 0.25,
    addRecessedTurbineGlow: true,
  },
  b1b: {
    url: '/models/b1b.glb',
    yOffset: 0.45,
    nozzleOffsets: [2.75, -1.58, 8.0],
    nozzlePositions: [
      [-3.18, -1.58, 8.0],
      [-2.31, -1.58, 8.0],
      [2.31, -1.58, 8.0],
      [3.18, -1.58, 8.0],
    ],
    nozzleScale: 0.92,
    hasAfterburner: true,
    wingtipOffsets: [15.5, 0.25, 5.4],
    hideExternalPylons: true,
    strobeOffset: [0, 2.75, 8.8],
    vaporScale: [1.95, 0.85, 1.65],
    albedoTintHex: 0xd0d8e2, // USAF ACC Gunship Grey strategic dash bomber finish with sculpted underside
    albedoBoost: 1.28,
    envIntensity: 1.06,
    roughnessTarget: 0.46,
    metalnessTarget: 0.28,
    bakeWeathering: true,
    glassTintHex: 0x24303c,
    glassOpacity: 0.62,
    glassIridescence: 0.24,
    addRecessedTurbineGlow: true,
  },
};

const gltfLoader = new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);
const templateCache = new Map<string, Promise<THREE.Group | null>>();

export function loadGlbTemplate(url: string): Promise<THREE.Group | null> {
  const existing = templateCache.get(url);
  if (existing) return existing;

  const promise = new Promise<THREE.Group | null>((resolve) => {
    gltfLoader.load(
      url,
      (gltf) => {
        // Protect shared template BufferGeometries & Materials so disposeDynamicRig never deletes live GPU VBOs!
        markSubtreeSharedCache(gltf.scene);
        resolve(gltf.scene);
      },
      undefined,
      () => {
        resolve(null);
      },
    );
  });
  templateCache.set(url, promise);
  return promise;
}

/**
 * Preloads core fighter GLBs on boot (heavy bombers load lazily on demand to keep initial boot snappy).
 */
export function preloadAllFighterGlbs(): void {
  for (const url of new Set(Object.values(MODEL_PATHS))) {
    void loadGlbTemplate(url);
  }
}

let cachedAirframeMicroMaps: {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  albedoOverlayCanvas: HTMLCanvasElement;
} | null = null;

/**
 * Generates high-resolution 1024x1024 aerospace airframe micro-weathering maps:
 *  - Staggered non-uniform fuselage/wing access panels, maintenance hatches & inspection ports
 *  - Precision double-row flush countersunk rivets catching grazing sunlight
 *  - Seam cavity AO grime, chipped-paint metallic edge-wear highlights, and airflow oil streaks
 *  - True Sobel-derived tangent-space Normal Map + Diffuse Weathering Overlay for War Thunder / Project Wingman relief!
 */
export function getAirframeMicroWeatheringMaps(maxAnisotropy: number): {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  albedoOverlayCanvas: HTMLCanvasElement;
} {
  if (cachedAirframeMicroMaps) return cachedAirframeMicroMaps;
  const size = 1024;
  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const hCtx = hCanvas.getContext('2d')!;
  hCtx.fillStyle = '#848484';
  hCtx.fillRect(0, 0, size, size);

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  rCtx.fillStyle = '#828282';
  rCtx.fillRect(0, 0, size, size);

  // Albedo panel-seam AO + subtle per-panel tonal modulation + rivet dots + oil streaks (composited onto GLB map!)
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;
  aCtx.fillStyle = '#dcdcdc';
  aCtx.fillRect(0, 0, size, size);

  let s = 918273;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  // 1. Brushed aerospace aluminum/composite micro-grain across entire skin
  for (let i = 0; i < 7200; i++) {
    const gx = Math.floor(rand() * size);
    const gy = Math.floor(rand() * size);
    const gl = 6 + Math.floor(rand() * 26);
    const rv = 108 + Math.floor(rand() * 54);
    rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.25)`;
    rCtx.fillRect(gx, gy, 2, gl);
    const av = rand() > 0.5 ? 235 : 170;
    aCtx.fillStyle = `rgba(${av},${av},${av},0.07)`;
    aCtx.fillRect(gx, gy, 1.5, gl);
  }

  // 2. Staggered non-uniform aerospace structural panels
  const rowHeights = [144, 112, 160, 96, 128, 152, 116, 116];
  let curY = 0;
  for (let rIdx = 0; rIdx < rowHeights.length; rIdx++) {
    const ph = rowHeights[rIdx];
    const colCount = rIdx % 2 === 0 ? 6 : 7;
    const baseW = size / colCount;
    let curX = rIdx % 2 === 0 ? 0 : -baseW * 0.45;
    while (curX < size) {
      const pw = baseW * (0.78 + rand() * 0.44);
      const x0 = Math.round(curX);
      const y0 = curY;
      const w = Math.round(pw);
      const h = ph;

      // Per-panel subtle operational tonal & roughness variation (sun-bleached matte vs fresh paint vs bare metal!)
      const panelRough = Math.floor(78 + rand() * 88);
      rCtx.fillStyle = `rgb(${panelRough},${panelRough},${panelRough})`;
      rCtx.fillRect(x0 + 2, y0 + 2, Math.max(4, w - 4), Math.max(4, h - 4));

      const panelTone = Math.floor(194 + (rand() - 0.5) * 44);
      aCtx.fillStyle = `rgb(${panelTone},${panelTone + 3},${panelTone + 6})`;
      aCtx.fillRect(x0 + 2, y0 + 2, Math.max(4, w - 4), Math.max(4, h - 4));

      // Subtle oil-canning height bevel across panel center
      const panelHeight = Math.floor(128 + (rand() - 0.5) * 18);
      hCtx.fillStyle = `rgb(${panelHeight},${panelHeight},${panelHeight})`;
      hCtx.fillRect(x0 + 2, y0 + 2, Math.max(4, w - 4), Math.max(4, h - 4));

      // Chipped bare-metal paint edge wear along leading/trailing panel seams
      rCtx.strokeStyle = 'rgba(46,46,46,0.78)';
      rCtx.lineWidth = 3.6;
      rCtx.strokeRect(x0 + 2.5, y0 + 2.5, Math.max(2, w - 5), Math.max(2, h - 5));
      aCtx.strokeStyle = 'rgba(248,252,255,0.22)';
      aCtx.lineWidth = 2.0;
      aCtx.strokeRect(x0 + 2.5, y0 + 2.5, Math.max(2, w - 5), Math.max(2, h - 5));

      // Hair-fine recessed panel seam groove (authentic scale without chunky dark stripes!)
      hCtx.strokeStyle = '#222222';
      hCtx.lineWidth = 1.6;
      hCtx.strokeRect(x0 + 0.5, y0 + 0.5, w, h);
      rCtx.strokeStyle = '#d4d4d4';
      rCtx.lineWidth = 1.6;
      rCtx.strokeRect(x0 + 0.5, y0 + 0.5, w, h);
      aCtx.strokeStyle = 'rgba(24,30,38,0.44)';
      aCtx.lineWidth = 1.4;
      aCtx.strokeRect(x0 + 0.5, y0 + 0.5, w, h);

      // Hair-fine countersunk flush aerospace rivets (ZERO oversized border polka-dots on stabilators!)
      const rivetStep = 14;
      for (let rx = x0 + 8; rx < x0 + w - 6; rx += rivetStep) {
        hCtx.fillStyle = '#484848';
        hCtx.fillRect(rx, y0 + 5, 1.5, 1.5);
        hCtx.fillRect(rx, y0 + h - 7, 1.5, 1.5);
        rCtx.fillStyle = '#585858';
        rCtx.fillRect(rx, y0 + 5, 1.5, 1.5);
        rCtx.fillRect(rx, y0 + h - 7, 1.5, 1.5);
        aCtx.fillStyle = 'rgba(26,32,42,0.28)';
        aCtx.fillRect(rx, y0 + 5, 1.5, 1.5);
        aCtx.fillRect(rx, y0 + h - 7, 1.5, 1.5);
      }
      for (let ry = y0 + 10; ry < y0 + h - 8; ry += rivetStep) {
        hCtx.fillStyle = '#484848';
        hCtx.fillRect(x0 + 5, ry, 1.5, 1.5);
        hCtx.fillRect(x0 + w - 7, ry, 1.5, 1.5);
        aCtx.fillStyle = 'rgba(26,32,42,0.26)';
        aCtx.fillRect(x0 + 5, ry, 1.5, 1.5);
        aCtx.fillRect(x0 + w - 7, ry, 1.5, 1.5);
      }

      // Recessed avionics maintenance hatch / oval fuel access port inside larger panels
      if (rand() < 0.36 && w > 90 && h > 90) {
        const hx = x0 + 18 + Math.floor(rand() * (w - 58));
        const hy = y0 + 18 + Math.floor(rand() * (h - 56));
        const hw = 28 + Math.floor(rand() * 26);
        const hh = 22 + Math.floor(rand() * 20);
        hCtx.strokeStyle = '#141414';
        hCtx.lineWidth = 2.4;
        hCtx.strokeRect(hx, hy, hw, hh);
        rCtx.fillStyle = 'rgb(70,70,70)';
        rCtx.fillRect(hx + 1, hy + 1, hw - 2, hh - 2);
        aCtx.fillStyle = 'rgba(55,66,80,0.22)';
        aCtx.fillRect(hx + 1, hy + 1, hw - 2, hh - 2);
        aCtx.strokeStyle = 'rgba(18,22,28,0.72)';
        aCtx.lineWidth = 2.0;
        aCtx.strokeRect(hx, hy, hw, hh);
        // Corner Dzus fasteners
        hCtx.fillStyle = '#242424';
        aCtx.fillStyle = 'rgba(20,25,32,0.68)';
        for (const [fx, fy] of [[4, 4], [hw - 6, 4], [4, hh - 6], [hw - 6, hh - 6]]) {
          hCtx.fillRect(hx + fx, hy + fy, 2.8, 2.8);
          aCtx.fillRect(hx + fx, hy + fy, 2.8, 2.8);
        }
      }

      curX += pw;
    }
    curY += ph;
  }

  // 3. Airflow grime, exhaust soot & hydraulic fluid streaks running aft along airframe
  for (let i = 0; i < 190; i++) {
    const sx = rand() * size;
    const sy = rand() * size;
    const len = 34 + rand() * 130;
    const w = 2.0 + rand() * 5.8;
    const g = rCtx.createLinearGradient(sx, sy, sx, sy + len);
    g.addColorStop(0, 'rgba(225,225,225,0.52)');
    g.addColorStop(0.65, 'rgba(180,180,180,0.20)');
    g.addColorStop(1, 'rgba(130,130,130,0)');
    rCtx.fillStyle = g;
    rCtx.fillRect(sx, sy, w, len);

    const ag = aCtx.createLinearGradient(sx, sy, sx, sy + len);
    ag.addColorStop(0, 'rgba(28,32,38,0.38)');
    ag.addColorStop(0.55, 'rgba(38,42,48,0.16)');
    ag.addColorStop(1, 'rgba(40,44,50,0)');
    aCtx.fillStyle = ag;
    aCtx.fillRect(sx, sy, w, len);
  }

  // 4. Convert height buffer into a crisp tangent-space Sobel Normal Map!
  const hData = hCtx.getImageData(0, 0, size, size).data;
  const nCanvas = document.createElement('canvas');
  nCanvas.width = size;
  nCanvas.height = size;
  const nCtx = nCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);
  const nOut = nImg.data;
  const strength = 2.05;

  const sampleH = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return hData[(wy * size + wx) * 4] / 255.0;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);
      const nx = -dX * strength;
      const ny = -dY * strength;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);

      const idx = (y * size + x) * 4;
      nOut[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      nOut[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      nOut[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      nOut[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(3, 3);
  normalMap.generateMipmaps = true;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.anisotropy = Math.min(maxAnisotropy, 16);

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 3);
  roughnessMap.generateMipmaps = true;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.anisotropy = Math.min(maxAnisotropy, 16);

  cachedAirframeMicroMaps = { normalMap, roughnessMap, albedoOverlayCanvas: aCanvas };
  return cachedAirframeMicroMaps;
}

/**
 * Composites our 1024px aerospace panel-seam AO, flush rivet rows, and airflow grime directly
 * onto a GLB material's diffuse texture so markings stay intact while skin relief pops at every angle!
 */
function compositeWeatheredDiffuse(
  srcMap: THREE.Texture | null,
  aoCanvas: HTMLCanvasElement,
  maxAnisotropy: number,
  tileRepeat = 3,
): THREE.CanvasTexture | null {
  if (!srcMap || !srcMap.image) return null;
  const img = srcMap.image as HTMLImageElement | ImageBitmap | HTMLCanvasElement;
  const outSize = 1024;
  const c = document.createElement('canvas');
  c.width = outSize;
  c.height = outSize;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  try {
    ctx.drawImage(img, 0, 0, outSize, outSize);
  } catch {
    return null;
  }

  // Multiply tiled aerospace panel seams, rivets & airflow grime cleanly onto the GLB livery without darkening undersides
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = 0.40;
  const step = outSize / tileRepeat;
  for (let ty = 0; ty < tileRepeat; ty++) {
    for (let tx = 0; tx < tileRepeat; tx++) {
      ctx.drawImage(aoCanvas, tx * step, ty * step, step, step);
    }
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.flipY = srcMap.flipY;
  tex.wrapS = srcMap.wrapS;
  tex.wrapT = srcMap.wrapT;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = Math.min(maxAnisotropy, 16);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Enhances an artist-authored Sketchfab PBR MeshStandardMaterial while preserving
 * its original embedded markings and injecting crisp riveted aerospace skin relief!
 */
function enhanceArtistPbrMaterial(
  srcMat: THREE.Material,
  maxAnisotropy: number,
  opts: {
    isGlass?: boolean;
    isBareMetal?: boolean;
    isSoftwareGl?: boolean;
    metalFloor?: number;
    roughnessTarget?: number;
    envIntensity?: number;
    albedoTintHex?: number;
    albedoBoost?: number;
    bakeWeathering?: boolean;
    glassTintHex?: number;
    glassOpacity?: number;
    glassIridescence?: number;
  } = {},
): THREE.MeshStandardMaterial {
  const stdSrc = srcMat as THREE.MeshStandardMaterial;

  // Calibrated fast MeshStandardMaterial for exhaust titanium shrouds & reflective ITO canopy glass
  // (avoids expensive MeshPhysicalMaterial clearcoat/iridescence shader variants while keeping crisp HDR env reflections!)
  if (opts.isGlass || opts.isBareMetal) {
    const std = new THREE.MeshStandardMaterial({
      name: srcMat.name,
      color: stdSrc.color ? stdSrc.color.clone() : new THREE.Color(0xffffff),
      map: stdSrc.map ?? null,
      normalMap: stdSrc.normalMap ?? null,
      roughnessMap: stdSrc.roughnessMap ?? null,
      metalnessMap: stdSrc.metalnessMap ?? null,
      aoMap: stdSrc.aoMap ?? null,
      alphaMap: stdSrc.alphaMap ?? null,
      alphaTest: stdSrc.alphaTest ?? 0,
      // CRITICAL: always render both sides of thin aircraft canopies, nozzles, intakes & belly shells so undersides never backface-cull!
      side: THREE.DoubleSide,
    });
    if (std.map) {
      std.map.anisotropy = maxAnisotropy;
      std.map.colorSpace = THREE.SRGBColorSpace;
    }
    if (std.normalMap) std.normalMap.anisotropy = maxAnisotropy;
    if (std.roughnessMap) std.roughnessMap.anisotropy = maxAnisotropy;

    if (opts.isGlass) {
      // Gold-tinted ITO / smoked armored fighter bubble canopy with crisp HDR sky envMap sheen
      std.color.setHex(opts.glassTintHex ?? 0x755622);
      std.map = null;
      std.transparent = true;
      std.opacity = opts.glassOpacity ?? 0.56;
      std.roughness = 0.05;
      std.metalness = 0.42;
      std.envMapIntensity = 1.85;
      std.depthWrite = false;
    } else {
      // Deep oxidized blackened gunmetal-titanium exhaust shrouds & intake ducts
      std.color.multiply(new THREE.Color(opts.albedoTintHex ?? 0x28303d));
      std.metalness = 0.84;
      std.roughness = 0.42;
      std.envMapIntensity = opts.envIntensity ?? 0.85;
      std.transparent = false;
      std.opacity = 1.0;
      std.depthWrite = true;
    }
    std.needsUpdate = true;
    return std;
  }

  const mat = srcMat.clone() as THREE.MeshStandardMaterial;
  mat.userData = { ...mat.userData, sharedCache: false };
  // CRITICAL: enforce DoubleSide + opaque depthWrite on all non-glass GLB airframe/belly materials
  // so thin FlightGear/Sketchfab wing/belly/intake shells NEVER backface-cull or turn see-through from below!
  mat.side = THREE.DoubleSide;
  mat.transparent = false;
  mat.opacity = 1.0;
  mat.depthWrite = true;
  mat.alphaTest = 0;

  const microMaps = getAirframeMicroWeatheringMaps(maxAnisotropy);
  if (opts.bakeWeathering && mat.map) {
    const weathered = compositeWeatheredDiffuse(mat.map, microMaps.albedoOverlayCanvas, maxAnisotropy, 3);
    if (weathered) {
      mat.map = weathered;
    }
  }
  if (mat.map) {
    mat.map.anisotropy = maxAnisotropy;
    mat.map.colorSpace = THREE.SRGBColorSpace;
  }
  if (opts.bakeWeathering || !mat.normalMap) {
    mat.normalMap = microMaps.normalMap;
    mat.normalScale = new THREE.Vector2(0.32, 0.32);
  } else {
    mat.normalMap.anisotropy = maxAnisotropy;
  }
  if (opts.bakeWeathering || !mat.roughnessMap) {
    mat.roughnessMap = microMaps.roughnessMap;
  } else {
    mat.roughnessMap.anisotropy = maxAnisotropy;
  }

  const baseMetal = typeof mat.metalness === 'number' ? mat.metalness : 0.30;
  const baseRough = typeof mat.roughness === 'number' ? mat.roughness : 0.54;
  mat.metalness = opts.metalFloor !== undefined
    ? Math.min(0.58, opts.metalFloor)
    : Math.max(0.20, Math.min(0.40, baseMetal));
  mat.roughness = opts.roughnessTarget !== undefined
    ? opts.roughnessTarget
    : Math.max(0.48, Math.min(0.68, baseRough + 0.08));
  mat.envMapIntensity = opts.envIntensity ?? 0.90;
  if (mat.color) {
    mat.color.multiply(new THREE.Color(opts.albedoTintHex ?? 0x9aaec4));
    if (opts.albedoBoost && opts.albedoBoost !== 1) {
      mat.color.multiplyScalar(opts.albedoBoost);
    }
  }
  mat.needsUpdate = true;
  return mat;
}

/**
 * Loads & hydrates the real Ace Combat 7 Sukhoi Su-30SM GLB with its authentic PBR textures,
 * reflective ITO canopy glass, heat-charred oxidized titanium AL-31FP exhausts,
 * 1024px riveted Sobel weathering composited directly into albedo/normal/roughness, and retractable landing gear.
 */
export async function loadPlayerSu30Glb(
  maxAnisotropy: number,
  isSoftwareGl: boolean,
): Promise<LoadedFighterModel | null> {
  const template = await loadGlbTemplate(MODEL_PATHS.su30mki);
  if (!template) return null;

  const clone = template.clone(true);
  const parts: Record<string, THREE.Object3D> = {};
  const gearObjects: THREE.Object3D[] = [];
  const gearClosedObjects: THREE.Object3D[] = [];
  const clonedMatCache = new Map<string, THREE.MeshStandardMaterial>();

  const getEnhanced = (
    m: THREE.Material,
    isGlass: boolean,
    isBareMetal: boolean,
  ): THREE.MeshStandardMaterial => {
    const cacheKey = `${m.uuid}_${isGlass ? 'g' : isBareMetal ? 'm' : 'p'}`;
    const cached = clonedMatCache.get(cacheKey);
    if (cached) return cached;
    const enh = enhanceArtistPbrMaterial(m, maxAnisotropy, {
      isGlass,
      isBareMetal,
      isSoftwareGl,
      bakeWeathering: !isGlass && !isBareMetal,
      metalFloor: isBareMetal ? 0.84 : 0.34,
      envIntensity: isBareMetal ? 0.85 : 0.92,
      albedoTintHex: isBareMetal ? 0x262d38 : CATALOG_GLB_CONFIG.su30mki.albedoTintHex,
    });
    if (!isBareMetal && !isGlass) {
      enh.roughness = 0.54;
    } else if (isBareMetal) {
      enh.roughness = 0.44;
    }
    clonedMatCache.set(cacheKey, enh);
    return enh;
  };

  clone.traverse((child) => {
    const n = (child.name || '').toLowerCase();
    if (n) {
      parts[n] = child;
    }
    if (n.includes('gear')) {
      gearObjects.push(child);
    }
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      const matName = Array.isArray(mesh.material)
        ? (mesh.material[0]?.name || '').toLowerCase()
        : ((mesh.material as THREE.Material)?.name || '').toLowerCase();
      const isGlass =
        matName.includes('canopy') ||
        matName.includes('glass') ||
        matName.includes('hud') ||
        n.includes('canopy');
      const isBareMetal =
        matName.includes('nozzle') ||
        matName.includes('engine') ||
        matName.includes('exhaust') ||
        matName.includes('metal') ||
        n.includes('nozzle') ||
        n.includes('engine');
      const isLight = matName.includes('landinglight');
      const isClosedBellyDoors = matName === 'close';

      if (isLight) {
        gearObjects.push(mesh);
      }
      if (isClosedBellyDoors) {
        // Ace Combat 7 Su-30SM GLB stores closed gear-bay doors & belly hatches in Object_7 ("CLOSE") with opacity=0;
        // restore full opaque PBR material & toggle cleanly opposite to open landing gear!
        gearClosedObjects.push(mesh);
      }

      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => getEnhanced(m, isGlass, isBareMetal));
      } else if (mesh.material) {
        mesh.material = getEnhanced(mesh.material, isGlass, isBareMetal);
      }

      mesh.castShadow = !isSoftwareGl && !isGlass;
      mesh.receiveShadow = !isSoftwareGl;
    }
  });

  return { scene: clone, parts, gearObjects, gearClosedObjects };
}

/**
 * Helper building clean, non-checkerboard satin obsidian-carbon + dark smoked ruby COFFIN visor
 * materials for the PW-Mk.I Crimson prototype.
 */
function buildPwMk1Materials(maxAnisotropy: number) {
  const microMaps = getAirframeMicroWeatheringMaps(maxAnisotropy);
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x444c5e, // Deep stealth carbon-graphite composite with clear underside sculpting
    normalMap: microMaps.normalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughnessMap: microMaps.roughnessMap,
    roughness: 0.42,
    metalness: 0.52,
    envMapIntensity: 1.24,
    side: THREE.DoubleSide, // CRITICAL: pwmk1.glb flags doubleSided=true; prevents entire underside belly from culling!
  });
  const nozzleMat = new THREE.MeshStandardMaterial({
    color: 0x22202a,
    roughness: 0.34,
    metalness: 0.84,
    envMapIntensity: 0.85,
    side: THREE.DoubleSide,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x24070c,
    emissive: 0x8f1426,
    emissiveIntensity: 0.58,
    roughness: 0.06,
    metalness: 0.46,
    envMapIntensity: 1.55,
    side: THREE.DoubleSide,
  });
  return { hullMat, nozzleMat, canopyMat };
}

/**
 * Loads & hydrates a real artist-built Sketchfab hostile fighter GLB
 * (Su-35 Flanker, F-14 Tomcat, F/A-18F Super Hornet, or PW-Mk.I Crimson-1 Ace)
 * preserving authentic PBR artist maps where embedded and returning mutable body materials for hit-flash.
 */
export async function loadHostileGlb(
  archetype: EnemyArchetype,
  maxAnisotropy: number,
): Promise<{ scene: THREE.Group; bodyMaterials: THREE.MeshStandardMaterial[] } | null> {
  const template = await loadGlbTemplate(MODEL_PATHS[archetype]);
  if (!template) return null;

  const clone = template.clone(true);
  const isPwMk1 = archetype === 'pwmk1';
  const bodyMaterials: THREE.MeshStandardMaterial[] = [];

  if (isPwMk1) {
    const { hullMat, nozzleMat, canopyMat } = buildPwMk1Materials(maxAnisotropy);
    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        const n = mesh.name.toLowerCase();
        if (n.includes('canopy')) mesh.material = canopyMat;
        else if (n.includes('nozzle')) mesh.material = nozzleMat;
        else mesh.material = hullMat;
      }
    });
    mergeStaticSubtree(clone, { freezeMatrices: false });
    return { scene: clone, bodyMaterials: [hullMat, nozzleMat] };
  }

  // Real Sketchfab PBR models (Su-35, F-14, F/A-18F): preserve real artist textures!
  const matCache = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  clone.traverse((child) => {
    const n = (child.name || '').toLowerCase();
    const isGearClosed = n.includes('gearoff') || n.includes('landingoff');
    const isGearOpen = !isGearClosed && (n.includes('gear') || n.includes('landingon'));
    if (isGearOpen) {
      child.visible = false;
      return;
    }
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      const enhanceOne = (src: THREE.Material): THREE.MeshStandardMaterial => {
        const mName = (src.name || '').toLowerCase();
        const isGlass = mName.includes('glass') || mName.includes('canopy') || mName.includes('hud');
        let enh = matCache.get(src);
        if (!enh) {
          enh = enhanceArtistPbrMaterial(src, maxAnisotropy, {
            isGlass,
            metalFloor: 0.4,
            envIntensity: 1.45,
          });
          matCache.set(src, enh);
          if (!isGlass) bodyMaterials.push(enh);
        }
        return enh;
      };
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => (m ? enhanceOne(m) : m));
      } else if (mesh.material) {
        mesh.material = enhanceOne(mesh.material);
      }
    }
  });

  // Collapse 20-40 sub-meshes per hostile GLB into 1-3 draw calls while preserving hit-flash materials!
  mergeStaticSubtree(clone, { freezeMatrices: false });
  return { scene: clone, bodyMaterials };
}

/**
 * Loads a world landmark / vehicle GLB (e.g. Sketchfab Manhattan skyline or USS CVN-69 supercarrier)
 * with enhanced PBR anisotropy, crisp environmental reflections, and automatic static geometry batching.
 */
export async function loadWorldAssetGlb(
  url: string,
  maxAnisotropy: number,
  opts: {
    roughness?: number;
    metalness?: number;
    envIntensity?: number;
    receiveShadow?: boolean;
    emissiveHex?: number;
    emissiveIntensity?: number;
    overrideMaterial?: THREE.Material;
    mergeStatic?: boolean;
  } = {},
): Promise<{ scene: THREE.Group; materials: THREE.MeshStandardMaterial[] } | null> {
  const template = await loadGlbTemplate(url);
  if (!template) return null;

  const clone = template.clone(true);
  const materials: THREE.MeshStandardMaterial[] = [];
  const matCache = new Map<THREE.Material, THREE.MeshStandardMaterial>();

  clone.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      if (opts.overrideMaterial) {
        mesh.material = opts.overrideMaterial;
      } else {
        const src = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        if (src) {
          let mat = matCache.get(src);
          if (!mat) {
            mat = src.clone() as THREE.MeshStandardMaterial;
            mat.userData = { ...mat.userData, sharedCache: false };
            if (mat.map) {
              mat.map.anisotropy = maxAnisotropy;
              mat.map.colorSpace = THREE.SRGBColorSpace;
            }
            if (opts.roughness !== undefined) mat.roughness = opts.roughness;
            if (opts.metalness !== undefined) mat.metalness = opts.metalness;
            mat.envMapIntensity = opts.envIntensity ?? 1.15;
            if (opts.emissiveHex !== undefined) {
              mat.emissive = new THREE.Color(opts.emissiveHex);
              mat.emissiveIntensity = opts.emissiveIntensity ?? 0;
            }
            mat.needsUpdate = true;
            matCache.set(src, mat);
            materials.push(mat);
          }
          mesh.material = mat;
        }
      }
      mesh.receiveShadow = Boolean(opts.receiveShadow);
      mesh.castShadow = false;
    }
  });

  if (opts.mergeStatic !== false) {
    mergeStaticSubtree(clone, { freezeMatrices: false });
  }

  return { scene: clone, materials };
}

/**
 * Builds watertight, flush PBR closed gear-bay & weapons-bay belly door plates for FlightGear
 * bomber/attacker GLBs whose retracted `gear_*` nodes leave open wheel-well cutouts in the hull.
 * Registered in `gearClosedObjects` so they automatically seal the belly in flight and open on gear down.
 */
function buildClosedBellyBayCovers(
  id: AircraftId,
  maxAnisotropy: number,
): THREE.Group | null {
  const microMaps = getAirframeMicroWeatheringMaps(maxAnisotropy);
  const makeDoorMat = (colorHex: number, roughness: number, metalness: number) =>
    new THREE.MeshStandardMaterial({
      color: colorHex,
      normalMap: microMaps.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughnessMap: microMaps.roughnessMap,
      roughness,
      metalness,
      envMapIntensity: 0.92,
      side: THREE.DoubleSide,
    });

  if (id === 'b2') {
    const grp = new THREE.Group();
    grp.name = 'b2_closed_belly_doors';
    // Matches the lifted USAF stealth slate-charcoal underside cleanly
    const mat = makeDoorMat(0x464e5a, 0.44, 0.28);
    // Exact vertex-measured belly heights: central belly y=-1.15..-1.19, outboard main gear bays y=-0.74
    const panels: Array<[number, number, number, number, number, number]> = [
      [0, -1.14, -5.25, 1.25, 0.14, 2.35],
      [-4.28, -0.72, 0.25, 1.18, 0.14, 3.65],
      [4.28, -0.72, 0.25, 1.18, 0.14, 3.65],
      [0, -1.16, -1.35, 3.92, 0.14, 6.05],
    ];
    for (const [px, py, pz, sx, sy, sz] of panels) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      m.position.set(px, py, pz);
      grp.add(m);
    }
    return grp;
  }

  if (id === 'b1b') {
    const grp = new THREE.Group();
    grp.name = 'b1b_closed_belly_doors';
    const mat = makeDoorMat(0x525b68, 0.48, 0.28);
    // Exact vertex-measured B-1B centerline belly sits at y=-1.83 from z=-6..+8
    const noseBay = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.24, 4.6), mat);
    noseBay.position.set(0, -1.68, -10.8);
    noseBay.rotation.x = 0.05;
    grp.add(noseBay);

    const fwdWeaponsBay = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.24, 6.2), mat);
    fwdWeaponsBay.position.set(0, -1.82, -5.4);
    grp.add(fwdWeaponsBay);

    const midWeaponsBay = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.26, 7.6), mat);
    midWeaponsBay.position.set(0, -1.83, 1.0);
    grp.add(midWeaponsBay);

    const mainGearSeal = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.24, 4.2), mat);
    mainGearSeal.position.set(0, -1.82, 5.6);
    grp.add(mainGearSeal);
    return grp;
  }

  if (id === 'a10') {
    const grp = new THREE.Group();
    grp.name = 'a10_closed_belly_doors';
    // Darker matching USAF Ghost Grey tucked cleanly inside the right-offset nose gear bay (x=+0.16..+0.58)
    const mat = makeDoorMat(0x4e5762, 0.60, 0.22);
    const noseDoor = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 2.45), mat);
    noseDoor.position.set(0.34, -0.86, -5.65);
    noseDoor.rotation.x = 0.05;
    grp.add(noseDoor);

    const cockpitFloor = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 3.0), mat);
    cockpitFloor.position.set(0, -0.44, -4.6);
    grp.add(cockpitFloor);
    return grp;
  }

  if (id === 'tu160') {
    const grp = new THREE.Group();
    grp.name = 'tu160_closed_belly_doors';
    // Gleaming anti-flash white closed bomb-bay & gear belly doors aligned to exact GLB belly (y=-3.76 aft, y=-3.08 fwd)
    const mat = makeDoorMat(0xd6dce4, 0.38, 0.16);
    // Main centerline bomb bay between twin engine nacelles (z=+0.0..+9.8, y=-3.72)
    const aftBombBayDoors = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.28, 9.8), mat);
    aftBombBayDoors.position.set(0, -3.72, 4.9);
    grp.add(aftBombBayDoors);

    // Tapered transition ramp bridging forward fuselage belly (y=-3.08) to aft nacelle belly (y=-3.72)
    const rampFairing = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.24, 2.2), mat);
    rampFairing.position.set(0, -3.40, -0.15);
    rampFairing.rotation.x = 0.28;
    grp.add(rampFairing);

    // Forward weapons bay & nose gear bay flush white doors (z=-13.8..-0.8, y=-3.06)
    const fwdBombBayDoors = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.24, 9.6), mat);
    fwdBombBayDoors.position.set(0, -3.06, -5.6);
    grp.add(fwdBombBayDoors);

    const noseGearDoors = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.22, 4.4), mat);
    noseGearDoors.position.set(0, -3.14, -12.2);
    noseGearDoors.rotation.x = -0.05;
    grp.add(noseGearDoors);
    return grp;
  }

  return null;
}

/**
 * Loads ANY of the 10 artist-built high-poly PBR GLB aircraft from the Catalogue
 * (`su30mki`, `su27`, `f14b`, `f18f`, `pwmk1`, `f22`, `a10`, `b2`, `tu160`, `b1b`)
 * with auto-normalization, open/closed gear bay separation, calibrated PBR glass/paint, and exact nozzle layouts.
 */
export async function loadCatalogAircraftGlb(
  id: AircraftId,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
): Promise<LoadedFighterModel | null> {
  const cfg = CATALOG_GLB_CONFIG[id];
  if (!cfg) return null;

  if (id === 'su30mki') {
    const res = await loadPlayerSu30Glb(maxAnisotropy, isSoftwareGl);
    if (!res) return null;
    return {
      ...res,
      yOffset: cfg.yOffset,
      nozzleOffsets: cfg.nozzleOffsets,
      nozzlePositions: cfg.nozzlePositions,
      nozzleScale: cfg.nozzleScale,
      hasAfterburner: cfg.hasAfterburner,
      wingtipOffsets: cfg.wingtipOffsets,
      pylonOffsets: cfg.pylonOffsets,
      hideExternalPylons: cfg.hideExternalPylons,
      strobeOffset: cfg.strobeOffset,
      vaporScale: cfg.vaporScale,
    };
  }

  const template = await loadGlbTemplate(cfg.url);
  if (!template) return null;

  const clone = template.clone(true);
  const parts: Record<string, THREE.Object3D> = {};
  const gearObjects: THREE.Object3D[] = [];
  const gearClosedObjects: THREE.Object3D[] = [];

  if (cfg.isPwMk1) {
    const { hullMat, nozzleMat, canopyMat } = buildPwMk1Materials(maxAnisotropy);
    clone.traverse((child) => {
      const n = (child.name || '').toLowerCase();
      if (n) parts[n] = child;
      if (n.includes('gear')) gearObjects.push(child);
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (n.includes('canopy')) mesh.material = canopyMat;
        else if (n.includes('nozzle')) mesh.material = nozzleMat;
        else mesh.material = hullMat;
        mesh.castShadow = !isSoftwareGl;
        mesh.receiveShadow = !isSoftwareGl;
      }
    });
    return {
      scene: clone,
      parts,
      gearObjects,
      gearClosedObjects,
      yOffset: cfg.yOffset,
      nozzleOffsets: cfg.nozzleOffsets,
      nozzlePositions: cfg.nozzlePositions,
      nozzleScale: cfg.nozzleScale,
      hasAfterburner: cfg.hasAfterburner,
      wingtipOffsets: cfg.wingtipOffsets,
      pylonOffsets: cfg.pylonOffsets,
      hideExternalPylons: cfg.hideExternalPylons,
      strobeOffset: cfg.strobeOffset,
      vaporScale: cfg.vaporScale,
      addRecessedTurbineGlow: cfg.addRecessedTurbineGlow,
    };
  }

  const clonedMatCache = new Map<string, THREE.MeshStandardMaterial>();
  clone.traverse((child) => {
    const n = (child.name || '').toLowerCase();
    if (n) parts[n] = child;

    const isGearClosed = n.includes('gearoff') || n.includes('landingoff');
    const isGearOpen = !isGearClosed && (n.includes('gear') || n.includes('landingon'));
    if (isGearClosed) {
      gearClosedObjects.push(child);
    } else if (isGearOpen) {
      gearObjects.push(child);
    }

    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      const firstSrc = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!firstSrc) return;
      const firstMatName = (firstSrc.name || '').toLowerCase();

      // Hide stray editor floor grid or ground plane artifacts if present in raw Sketchfab exports
      if (id === 'f22' && firstMatName === 'grid') {
        mesh.visible = false;
        return;
      }

      // Mark wheel/tyre sub-meshes in F-22A as retractable landing gear
      if (
        id === 'f22' &&
        (firstMatName.includes('tyre') || firstMatName.includes('white_disk') || firstMatName.includes('wheel'))
      ) {
        gearObjects.push(mesh);
      }

      let anyGlass = false;
      const processCatalogMat = (src: THREE.Material): THREE.Material => {
        const matName = (src.name || '').toLowerCase();
        const isGlass =
          matName.includes('canopy') ||
          matName.includes('glass') ||
          matName.includes('hud') ||
          matName.includes('windshield') ||
          n.includes('canopy');
        if (isGlass) anyGlass = true;
        const isBareMetal =
          matName.includes('nozzle') ||
          matName.includes('engine') ||
          matName.includes('exhaust') ||
          matName.includes('air_tube') ||
          n.includes('nozzle');
        const isTireOrRubber = matName.includes('tyre') || matName.includes('tire');
        const isNavLamp = matName.includes('navlight') || matName.includes('taillamp');

        if (isNavLamp) {
          const lampColor = matName.includes('navlight-l')
            ? 0xff2b3a
            : matName.includes('navlight-r')
              ? 0x22ff77
              : 0xffffff;
          return new THREE.MeshBasicMaterial({ color: lampColor });
        }

        const cacheKey = `${src.uuid}_${isGlass ? 'g' : isBareMetal ? 'm' : isTireOrRubber ? 't' : 'p'}`;
        let enh = clonedMatCache.get(cacheKey);
        if (!enh) {
          if (isTireOrRubber) {
            enh = new THREE.MeshStandardMaterial({
              color: 0x181b20,
              roughness: 0.92,
              metalness: 0.05,
            });
          } else {
            const hasTexture = Boolean((src as THREE.MeshStandardMaterial).map);
            enh = enhanceArtistPbrMaterial(src, maxAnisotropy, {
              isGlass,
              isBareMetal,
              isSoftwareGl,
              bakeWeathering: !isGlass && !isBareMetal && (cfg.bakeWeathering ?? true) && hasTexture,
              metalFloor: isBareMetal ? 0.85 : (cfg.metalnessTarget ?? 0.36),
              roughnessTarget: isBareMetal ? 0.42 : cfg.roughnessTarget,
              envIntensity: isBareMetal ? 0.65 : cfg.envIntensity,
              albedoTintHex: isBareMetal ? 0x181d25 : cfg.albedoTintHex,
              albedoBoost: isBareMetal ? 1.0 : cfg.albedoBoost,
              glassTintHex: cfg.glassTintHex,
              glassOpacity: cfg.glassOpacity,
              glassIridescence: cfg.glassIridescence,
            });
          }
          clonedMatCache.set(cacheKey, enh);
        }
        return enh;
      };

      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => (m ? processCatalogMat(m) : m));
      } else {
        mesh.material = processCatalogMat(mesh.material);
      }
      mesh.castShadow = !isSoftwareGl && !anyGlass;
      mesh.receiveShadow = !isSoftwareGl;
    }
  });

  // Seal open gear-bay / bomb-bay belly cutouts on FlightGear bomber & attacker GLBs when airborne
  const bellyCovers = buildClosedBellyBayCovers(id, maxAnisotropy);
  if (bellyCovers) {
    clone.add(bellyCovers);
    gearClosedObjects.push(bellyCovers);
  }

  // Collapse high-mesh-count static GLB subtrees (e.g. F-22A's 83 sub-meshes -> ~10 draw calls) while keeping gear nodes untouched
  if (id === 'f22') {
    const dynamicSet = new Set<THREE.Object3D>([...gearObjects, ...gearClosedObjects]);
    mergeStaticSubtree(clone, {
      freezeMatrices: false,
      shouldSkip: (obj) => dynamicSet.has(obj),
    });
  }

  // Wrap in a normalized pivot when orientation rotation, auto-scaling, or XZ centering is requested
  let finalScene: THREE.Group = clone;
  if (cfg.rotateYRad || cfg.normalizeTargetLengthM || cfg.centerXZ) {
    const wrapper = new THREE.Group();
    if (cfg.rotateYRad) {
      clone.rotation.y = cfg.rotateYRad;
    }
    wrapper.add(clone);
    wrapper.updateMatrixWorld(true);

    // Measure visible airframe bounds (excluding hidden stray grids)
    const box = new THREE.Box3();
    clone.traverse((c) => {
      if ((c as THREE.Mesh).isMesh && c.visible) {
        box.expandByObject(c);
      }
    });
    if (!box.isEmpty()) {
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      let s = 1.0;
      if (cfg.normalizeTargetLengthM && size.z > 0.05) {
        s = cfg.normalizeTargetLengthM / size.z;
        clone.scale.multiplyScalar(s);
      }
      if (cfg.centerXZ) {
        clone.position.x -= center.x * s;
        clone.position.z -= center.z * s;
        clone.position.y -= center.y * s;
      }
    }
    finalScene = wrapper;
  }

  return {
    scene: finalScene,
    parts,
    gearObjects,
    gearClosedObjects,
    yOffset: cfg.yOffset,
    nozzleOffsets: cfg.nozzleOffsets,
    nozzlePositions: cfg.nozzlePositions,
    nozzleScale: cfg.nozzleScale,
    hasAfterburner: cfg.hasAfterburner,
    wingtipOffsets: cfg.wingtipOffsets,
    pylonOffsets: cfg.pylonOffsets,
    hideExternalPylons: cfg.hideExternalPylons,
    strobeOffset: cfg.strobeOffset,
    vaporScale: cfg.vaporScale,
    addRecessedTurbineGlow: cfg.addRecessedTurbineGlow,
  };
}

