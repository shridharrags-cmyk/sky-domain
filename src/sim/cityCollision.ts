import type { MapTheater, Vec3 } from './types';

export interface ObstacleBox {
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface RoofStreamSite {
  x: number;
  y: number;
  z: number;
  footprintM: number;
  hasSpire: boolean;
  hasBeacon: boolean;
  seed: number;
}

export interface ObstacleCollisionResult {
  hit: boolean;
  fatal: boolean;
  damage: number;
  reason: string | null;
  bounceY: number | null;
}

// High-resolution 2D Spatial Building Heightfield covering Manhattan Island & adjacent waterfront
export const CITY_GRID_MIN_X = -1440;
export const CITY_GRID_MAX_X = 1440;
export const CITY_GRID_MIN_Z = -2560;
export const CITY_GRID_MAX_Z = 1600;
export const CITY_GRID_CELL_M = 16;

export const CITY_GRID_COLS = Math.ceil((CITY_GRID_MAX_X - CITY_GRID_MIN_X) / CITY_GRID_CELL_M);
export const CITY_GRID_ROWS = Math.ceil((CITY_GRID_MAX_Z - CITY_GRID_MIN_Z) / CITY_GRID_CELL_M);

// Explicit 3D non-heightfield structures (bridges with open airspace underneath, carrier island, Statue of Liberty)
const NEW_YORK_STRUCTURE_BOXES: ObstacleBox[] = [
  // Brooklyn Bridge West & East Gothic Stone Towers (solid 0..92m)
  {
    id: 'bk_tower_w',
    label: 'Brooklyn Bridge Tower',
    minX: 1254,
    maxX: 1286,
    minY: 0,
    maxY: 92,
    minZ: 800,
    maxZ: 840,
  },
  {
    id: 'bk_tower_e',
    label: 'Brooklyn Bridge Tower',
    minX: 1674,
    maxX: 1706,
    minY: 0,
    maxY: 92,
    minZ: 800,
    maxZ: 840,
  },
  // Brooklyn Bridge Elevated Roadway Deck (34m..43m — open airspace UNDERNEATH 0..33m!)
  {
    id: 'bk_deck',
    label: 'Brooklyn Bridge Deck',
    minX: 1040,
    maxX: 1920,
    minY: 34,
    maxY: 43,
    minZ: 804,
    maxZ: 836,
  },
  // Statue of Liberty pedestal & copper statue
  {
    id: 'liberty',
    label: 'Statue of Liberty',
    minX: -1198,
    maxX: -1162,
    minY: 0,
    maxY: 98,
    minZ: 2232,
    maxZ: 2268,
  },
  // USS Dwight D. Eisenhower CVN-69 Starboard Control Island (deck itself is clear for takeoff/landing!)
  {
    id: 'cvn69_island',
    label: 'USS Eisenhower CVN-69 Island',
    minX: 22,
    maxX: 43,
    minY: 20,
    maxY: 66,
    minZ: 2992,
    maxZ: 3054,
  },
];

// Unified Giant World structures (VAPO ATC, Titan Mega Power Plant towers & domes, Valkyrie Dam, Grand Canyon Bridge deck, CVN-69 island)
const LOHEGAON_STRUCTURE_BOXES: ObstacleBox[] = [
  {
    id: 'vapo_atc',
    label: 'Airbase ATC Control Tower',
    minX: -185,
    maxX: -145,
    minY: 0,
    maxY: 48,
    minZ: -255,
    maxZ: -215,
  },
  // 4 x 148m Hyperbolic Cooling Towers at Titan Mega Power Plant (-4200, 16, -3200)
  {
    id: 'titan_ct_1',
    label: 'Titan Cooling Tower #1',
    minX: -4438,
    maxX: -4352,
    minY: 16,
    maxY: 164,
    minZ: -3438,
    maxZ: -3352,
  },
  {
    id: 'titan_ct_2',
    label: 'Titan Cooling Tower #2',
    minX: -4273,
    maxX: -4187,
    minY: 16,
    maxY: 164,
    minZ: -3508,
    maxZ: -3422,
  },
  {
    id: 'titan_ct_3',
    label: 'Titan Cooling Tower #3',
    minX: -4463,
    maxX: -4377,
    minY: 16,
    maxY: 164,
    minZ: -3133,
    maxZ: -3047,
  },
  {
    id: 'titan_ct_4',
    label: 'Titan Cooling Tower #4',
    minX: -4293,
    maxX: -4207,
    minY: 16,
    maxY: 164,
    minZ: -3038,
    maxZ: -2952,
  },
  // Twin 62m Reactor Containment Domes
  {
    id: 'titan_reactor_1',
    label: 'Titan Reactor Containment #1',
    minX: -4156,
    maxX: -4084,
    minY: 16,
    maxY: 108,
    minZ: -3301,
    maxZ: -3229,
  },
  {
    id: 'titan_reactor_2',
    label: 'Titan Reactor Containment #2',
    minX: -4156,
    maxX: -4084,
    minY: 16,
    maxY: 108,
    minZ: -3171,
    maxZ: -3099,
  },
  // Valkyrie Concrete Arch Hydroelectric Dam Wall (-5350, -4350)
  {
    id: 'valkyrie_dam',
    label: 'Valkyrie Hydroelectric Dam',
    minX: -5440,
    maxX: -5260,
    minY: 12,
    maxY: 120,
    minZ: -4540,
    maxZ: -4160,
  },
  // Ironwood Grand Canyon Steel Arch Bridge Elevated Deck (open flyable airspace UNDERNEATH!)
  {
    id: 'canyon_bridge_deck',
    label: 'Ironwood Grand Canyon Bridge',
    minX: 12482,
    maxX: 12518,
    minY: 128,
    maxY: 142,
    minZ: -4090,
    maxZ: -3510,
  },
  // USS Dwight D. Eisenhower (CVN-69) Starboard Island in the Southern Ocean (+2,400, 20, +14,800)
  {
    id: 'mega_cvn69_island',
    label: 'USS Eisenhower CVN-69 Island',
    minX: 2422,
    maxX: 2443,
    minY: 20,
    maxY: 66,
    minZ: 14788,
    maxZ: 14852,
  },
];

class CitySpatialRegistry {
  private grid = new Float32Array(CITY_GRID_COLS * CITY_GRID_ROWS);
  private roofSites: RoofStreamSite[] = [];
  private glbBaked = false;

  constructor() {
    this.seedFallbackManhattanTowers();
  }

  public isGlbBaked(): boolean {
    return this.glbBaked;
  }

  public getRoofSites(): readonly RoofStreamSite[] {
    return this.roofSites;
  }

  public clearGrid(): void {
    this.grid.fill(0);
    this.roofSites = [];
    this.glbBaked = false;
  }

  /**
   * Stamps an axis-aligned building footprint into the O(1) spatial heightfield grid.
   */
  public stampBox(cx: number, cz: number, halfW: number, halfD: number, topY: number): void {
    if (topY <= 12) return;
    const c0 = Math.max(0, Math.floor((cx - halfW - CITY_GRID_MIN_X) / CITY_GRID_CELL_M));
    const c1 = Math.min(CITY_GRID_COLS - 1, Math.floor((cx + halfW - CITY_GRID_MIN_X) / CITY_GRID_CELL_M));
    const r0 = Math.max(0, Math.floor((cz - halfD - CITY_GRID_MIN_Z) / CITY_GRID_CELL_M));
    const r1 = Math.min(CITY_GRID_ROWS - 1, Math.floor((cz + halfD - CITY_GRID_MIN_Z) / CITY_GRID_CELL_M));

    for (let r = r0; r <= r1; r++) {
      const rowOffset = r * CITY_GRID_COLS;
      for (let c = c0; c <= c1; c++) {
        const idx = rowOffset + c;
        if (topY > this.grid[idx]) {
          this.grid[idx] = topY;
        }
      }
    }
  }

  /**
   * Pre-seeds Manhattan Financial District & Midtown skyscraper heights before the GLB finishes streaming.
   * Replaced atomically with exact real vertex heights as soon as nyc_manhattan.glb attaches.
   */
  public seedFallbackManhattanTowers(): void {
    this.grid.fill(0);
    // One World Trade Center (Lower Manhattan FiDi), Empire State (Midtown), Chrysler (Midtown East)
    this.stampBox(840, 820, 36, 36, 545);
    this.stampBox(280, -320, 44, 32, 448);
    this.stampBox(760, -680, 30, 30, 322);

    // Deterministic Midtown + FiDi core envelope
    let seed = 90210;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let gz = -2300; gz <= 1340; gz += 98) {
      const halfW = gz > 700 ? Math.max(110, 680 - (gz - 700) * 0.68) : 680;
      for (let gx = -halfW; gx <= halfW; gx += 88) {
        if (Math.abs(gx) < 315 && gz < -1650) continue;
        if (rand() < 0.12) continue;
        const x = gx + (rand() - 0.5) * 26;
        const z = gz + (rand() - 0.5) * 24;
        const fidi = Math.exp(-Math.pow((z - 1020) / 480, 2));
        const midtown = Math.exp(-Math.pow((z + 920) / 820, 2));
        const spine = Math.exp(-Math.pow(x / 460, 2));
        const boost = Math.max(fidi, midtown) * (0.45 + 0.55 * spine);
        const h = Math.min(340, 28 + rand() * 58 + boost * (rand() > 0.35 ? 110 + rand() * 195 : 55));
        const hw = 18 + rand() * 16;
        this.stampBox(x, z, hw, hw, h + 4);
      }
    }
    this.rebuildRoofStreamSites();
  }

  /**
   * Bakes an array of world-space XYZ vertex coordinates (e.g. directly from nyc_manhattan.glb!)
   * into the exact O(1) spatial collision grid & extracts authentic skyscraper rooftop sites
   * for the GTA-6-style dynamic player streaming bubble.
   */
  public bakeWorldVertices(worldCoords: ArrayLike<number>): RoofStreamSite[] {
    this.grid.fill(0);
    const len = worldCoords.length;

    // Sample all mesh vertices (and triangle midpoints when stride is triangle list) into the 16m grid
    for (let i = 0; i + 2 < len; i += 3) {
      const wx = worldCoords[i];
      const wy = worldCoords[i + 1];
      const wz = worldCoords[i + 2];
      if (wy < 15) continue;

      const c = Math.floor((wx - CITY_GRID_MIN_X) / CITY_GRID_CELL_M);
      const r = Math.floor((wz - CITY_GRID_MIN_Z) / CITY_GRID_CELL_M);
      if (c < 0 || c >= CITY_GRID_COLS || r < 0 || r >= CITY_GRID_ROWS) continue;

      const idx = r * CITY_GRID_COLS + c;
      if (wy > this.grid[idx]) {
        this.grid[idx] = wy;
      }
    }

    // Light 1-cell morphological dilation ONLY across interior building gaps where tall walls meet roofs
    // (closes any tiny 1-cell hole inside wide flat skyscraper rooftops without bloating alleys)
    const copy = new Float32Array(this.grid);
    for (let r = 1; r < CITY_GRID_ROWS - 1; r++) {
      const row = r * CITY_GRID_COLS;
      for (let c = 1; c < CITY_GRID_COLS - 1; c++) {
        const idx = row + c;
        const cur = copy[idx];
        const n = copy[idx - CITY_GRID_COLS];
        const s = copy[idx + CITY_GRID_COLS];
        const w = copy[idx - 1];
        const e = copy[idx + 1];
        // Fill interior roof holes if opposite sides are taller than current cell
        const horizBridge = Math.min(w, e);
        const vertBridge = Math.min(n, s);
        const bridge = Math.max(horizBridge, vertBridge);
        if (bridge > cur) {
          this.grid[idx] = bridge;
        }
      }
    }

    this.glbBaked = true;
    this.rebuildRoofStreamSites();
    return this.roofSites;
  }

  /**
   * Finds genuine local skyscraper rooftop peaks from the live collision heightfield so our
   * GTA-6 Streaming Bubble places 3D spires, HVAC penthouses, and FAA beacons on REAL roofs!
   */
  private rebuildRoofStreamSites(): void {
    const sites: RoofStreamSite[] = [];
    for (let r = 2; r < CITY_GRID_ROWS - 2; r += 2) {
      for (let c = 2; c < CITY_GRID_COLS - 2; c += 2) {
        const h = this.grid[r * CITY_GRID_COLS + c];
        if (h < 96) continue;

        // Check 3x3 neighborhood so we place one crisp rooftop cluster per distinct tower peak
        let isPeak = true;
        for (let dr = -2; dr <= 2 && isPeak; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            if (dr === 0 && dc === 0) continue;
            if (this.grid[(r + dr) * CITY_GRID_COLS + (c + dc)] > h + 3.5) {
              isPeak = false;
              break;
            }
          }
        }
        if (!isPeak) continue;

        const wx = CITY_GRID_MIN_X + (c + 0.5) * CITY_GRID_CELL_M;
        const wz = CITY_GRID_MIN_Z + (r + 0.5) * CITY_GRID_CELL_M;
        const hash = Math.abs(Math.sin(wx * 12.9898 + wz * 78.233) * 43758.5453) % 1;

        sites.push({
          x: wx,
          y: h,
          z: wz,
          footprintM: 14 + hash * 14,
          hasSpire: h > 135 || (h > 92 && hash > 0.52),
          hasBeacon: h > 115,
          seed: hash,
        });
      }
    }

    // Sort tallest first so hero skyscrapers always win streaming slots when crowded
    sites.sort((a, b) => b.y - a.y);
    this.roofSites = sites;
  }

  /**
   * O(1) lookup of Manhattan skyscraper roof elevation at (x, z). Returns 0 outside buildings.
   */
  public sampleManhattanHeight(x: number, z: number): number {
    if (
      x < CITY_GRID_MIN_X ||
      x >= CITY_GRID_MAX_X ||
      z < CITY_GRID_MIN_Z ||
      z >= CITY_GRID_MAX_Z
    ) {
      return 0;
    }
    const c = Math.floor((x - CITY_GRID_MIN_X) / CITY_GRID_CELL_M);
    const r = Math.floor((z - CITY_GRID_MIN_Z) / CITY_GRID_CELL_M);
    if (c < 0 || c >= CITY_GRID_COLS || r < 0 || r >= CITY_GRID_ROWS) return 0;
    return this.grid[r * CITY_GRID_COLS + c];
  }
}

export const cityCollisionRegistry = new CitySpatialRegistry();

/**
 * Returns the maximum solid structure height directly at (x, z) for AI clearance,
 * projectile impacts, and building collision queries.
 */
export function getObstacleTopAt(x: number, z: number, theater: MapTheater): number {
  let maxTop = 0;
  if (theater === 'newyork') {
    maxTop = cityCollisionRegistry.sampleManhattanHeight(x, z);
    for (let i = 0; i < NEW_YORK_STRUCTURE_BOXES.length; i++) {
      const b = NEW_YORK_STRUCTURE_BOXES[i];
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
        if (b.maxY > maxTop) maxTop = b.maxY;
      }
    }
  } else {
    for (let i = 0; i < LOHEGAON_STRUCTURE_BOXES.length; i++) {
      const b = LOHEGAON_STRUCTURE_BOXES[i];
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
        if (b.maxY > maxTop) maxTop = b.maxY;
      }
    }
  }
  return maxTop;
}

/**
 * Checks whether a single 3D point (e.g., cannon round or missile) impacts any solid building or structure.
 */
export function checkPointObstacleHit(
  x: number,
  y: number,
  z: number,
  theater: MapTheater,
  padM = 1.5,
): { hit: boolean; label: string | null } {
  if (theater === 'newyork') {
    const bldTop = cityCollisionRegistry.sampleManhattanHeight(x, z);
    if (bldTop > 14 && y <= bldTop + padM) {
      return { hit: true, label: 'Manhattan Skyscraper' };
    }
    for (let i = 0; i < NEW_YORK_STRUCTURE_BOXES.length; i++) {
      const b = NEW_YORK_STRUCTURE_BOXES[i];
      if (
        x >= b.minX - padM &&
        x <= b.maxX + padM &&
        z >= b.minZ - padM &&
        z <= b.maxZ + padM &&
        y >= b.minY - padM &&
        y <= b.maxY + padM
      ) {
        return { hit: true, label: b.label };
      }
    }
    return { hit: false, label: null };
  }

  for (let i = 0; i < LOHEGAON_STRUCTURE_BOXES.length; i++) {
    const b = LOHEGAON_STRUCTURE_BOXES[i];
    if (
      x >= b.minX - padM &&
      x <= b.maxX + padM &&
      z >= b.minZ - padM &&
      z <= b.maxZ + padM &&
      y >= b.minY - padM &&
      y <= b.maxY + padM
    ) {
      return { hit: true, label: b.label };
    }
  }
  return { hit: false, label: null };
}

/**
 * Exact multi-point Su-30MKI airframe collision check (fuselage center, nose, left & right wingtips)
 * against Manhattan's baked building heightfield and 3D bridge/island structures.
 * Supports non-fatal rooftop skimming grazes (sparks + bounce + hull damage) vs fatal wall impacts.
 */
export function checkAircraftObstacleCollision(
  pos: Vec3,
  yaw: number,
  roll: number,
  theater: MapTheater,
  wingspanHalfM = 6.8,
  noseHalfLenM = 8.2,
): ObstacleCollisionResult {
  // Fast vertical reject when well above tallest Manhattan spire (560m)
  if (pos.y > 575) {
    return { hit: false, fatal: false, damage: 0, reason: null, bounceY: null };
  }

  const fwdX = -Math.sin(yaw);
  const fwdZ = -Math.cos(yaw);
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  const wingRollY = Math.sin(roll) * wingspanHalfM;
  const wingHoriz = Math.cos(roll) * wingspanHalfM;

  // 4 airframe probe points: fuselage CoG, nose radome, left wingtip, right wingtip
  const probes: Array<[number, number, number]> = [
    [pos.x, pos.y - 1.5, pos.z],
    [pos.x + fwdX * noseHalfLenM, pos.y, pos.z + fwdZ * noseHalfLenM],
    [pos.x - rightX * wingHoriz, pos.y + wingRollY, pos.z - rightZ * wingHoriz],
    [pos.x + rightX * wingHoriz, pos.y - wingRollY, pos.z + rightZ * wingHoriz],
  ];

  // 1. Check 3D explicit structures (bridges, Statue of Liberty, CVN-69 island, VAPO ATC)
  const boxes = theater === 'newyork' ? NEW_YORK_STRUCTURE_BOXES : LOHEGAON_STRUCTURE_BOXES;
  for (let p = 0; p < probes.length; p++) {
    const [px, py, pz] = probes[p];
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (
        px >= b.minX - 2.0 &&
        px <= b.maxX + 2.0 &&
        pz >= b.minZ - 2.0 &&
        pz <= b.maxZ + 2.0 &&
        py >= b.minY - 1.5 &&
        py <= b.maxY + 1.5
      ) {
        return {
          hit: true,
          fatal: true,
          damage: 100,
          reason: `Impact with ${b.label}`,
          bounceY: null,
        };
      }
    }
  }

  // 2. Check baked Manhattan skyscraper heightfield
  if (theater === 'newyork') {
    let deepestPenetration = 0;
    let highestRoofHit = 0;

    for (let p = 0; p < probes.length; p++) {
      const [px, py, pz] = probes[p];
      const roofY = cityCollisionRegistry.sampleManhattanHeight(px, pz);
      if (roofY > 15 && py <= roofY + 1.8) {
        const pen = roofY + 1.8 - py;
        if (pen > deepestPenetration) {
          deepestPenetration = pen;
          highestRoofHit = roofY;
        }
      }
    }

    if (deepestPenetration > 0) {
      // Skimming the very top rooftop parapet (< 4.8m penetration) causes violent graze damage & bounce!
      if (deepestPenetration <= 4.8) {
        return {
          hit: true,
          fatal: false,
          damage: 36,
          reason: 'Rooftop impact — Manhattan skyline',
          bounceY: highestRoofHit + 5.5,
        };
      }
      return {
        hit: true,
        fatal: true,
        damage: 100,
        reason: 'Skyscraper collision — Manhattan',
        bounceY: null,
      };
    }
  }

  return { hit: false, fatal: false, damage: 0, reason: null, bounceY: null };
}

/**
 * Predictive Forward Obstacle Radar (GPWS) — casts 4 samples along velocity vector (120m..480m ahead)
 * so the HUD warns "OBSTACLE · PULL UP" before the jet slams into a skyscraper!
 */
export function checkForwardObstacleWarning(
  pos: Vec3,
  vel: Vec3,
  theater: MapTheater,
): boolean {
  if (pos.y > 590) return false;
  const speed = Math.hypot(vel.x, vel.y, vel.z);
  if (speed < 25) return false;

  const inv = 1 / speed;
  const dx = vel.x * inv;
  const dy = vel.y * inv;
  const dz = vel.z * inv;

  const distances = [110, 210, 320, 440];
  for (let i = 0; i < distances.length; i++) {
    const d = distances[i];
    const sx = pos.x + dx * d;
    const sy = pos.y + dy * d;
    const sz = pos.z + dz * d;
    const hit = checkPointObstacleHit(sx, sy, sz, theater, 12);
    if (hit.hit) return true;
  }
  return false;
}

/**
 * GTA 6 / RAGE 9 Streaming Bubble Selector:
 * Given the player's current world position, selects ONLY the nearest high-detail rooftop/landmark sites
 * within `bubbleRadiusM` up to the platform budget `maxCount` (zero allocations beyond output array).
 */
export function selectStreamingBubbleSites(
  playerPos: Vec3,
  allSites: readonly RoofStreamSite[],
  bubbleRadiusM: number,
  maxCount: number,
): RoofStreamSite[] {
  const rSq = bubbleRadiusM * bubbleRadiusM;
  const candidates: Array<{ site: RoofStreamSite; distSq: number }> = [];

  for (let i = 0; i < allSites.length; i++) {
    const s = allSites[i];
    const dx = s.x - playerPos.x;
    const dz = s.z - playerPos.z;
    const dSq = dx * dx + dz * dz;
    if (dSq <= rSq) {
      candidates.push({ site: s, distSq: dSq });
    }
  }

  if (candidates.length > maxCount) {
    // Prioritize tall iconic towers close to the player (distance minus height weight)
    candidates.sort((a, b) => a.distSq - a.site.y * 1600 - (b.distSq - b.site.y * 1600));
    candidates.length = maxCount;
  }

  const out: RoofStreamSite[] = new Array(candidates.length);
  for (let i = 0; i < candidates.length; i++) {
    out[i] = candidates[i].site;
  }
  return out;
}
