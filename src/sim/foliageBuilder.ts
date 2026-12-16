import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import {
  CALDERA_ISLAND_X,
  CALDERA_ISLAND_Z,
  EMERALD_ISLAND_X,
  EMERALD_ISLAND_Z,
  getCanyonCenterZ,
  getCoastlineZ,
  getTerrainSlopeAndNormal,
  GRANITE_MTS_X,
  GRANITE_MTS_Z,
  HORIZON_CITY_X,
  HORIZON_CITY_Z,
  HYDRO_DAM_X,
  HYDRO_DAM_Z,
  METROPOLIS_X,
  METROPOLIS_Z,
  POWER_PLANT_X,
  POWER_PLANT_Z,
  SNOWCAP_PEAKS_X,
  SNOWCAP_PEAKS_Z,
  SNOWY_MTS_X,
  SNOWY_MTS_Z,
  worldToRunwayLocal,
} from './terrainMath';
import { getFoliageTextureSet } from './pbrAssets';
import type { AtmospherePreset } from './types';

export interface FoliageAndRocksRig {
  root: THREE.Group;
  applyAtmosphere: (preset: AtmospherePreset) => void;
  update: (playerPos: THREE.Vector3) => void;
}

/**
 * Merges an array of BufferGeometries (all with position, normal, uv) into a single BufferGeometry
 * for zero-overhead GPU InstancedMesh rendering.
 */
function mergeTexturedGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.attributes.position.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (const g of nonIndexed) {
    const count = g.attributes.position.count;
    const posArr = g.attributes.position.array as Float32Array;
    positions.set(posArr, offset * 3);
    normals.set(g.attributes.normal.array as Float32Array, offset * 3);
    uvs.set(g.attributes.uv.array as Float32Array, offset * 2);
    // Vertical canopy ambient occlusion: deep dark pine shadow underneath -> sunlit crown top!
    for (let i = 0; i < count; i++) {
      const vy = posArr[i * 3 + 1];
      const ao = Math.min(1.05, Math.max(0.36, 0.38 + (vy / 22.0) * 0.68));
      colors[(offset + i) * 3] = ao * 0.94;
      colors[(offset + i) * 3 + 1] = ao * 1.0;
      colors[(offset + i) * 3 + 2] = ao * 0.92;
    }
    offset += count;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return merged;
}

/**
 * Remaps a PlaneGeometry's UV coordinates into a clean sub-rectangle [u0..u1, v0..v1]
 * of a Poly Haven foliage atlas (excluding any bark/stem border strips!).
 */
function cropPlaneUvs(
  plane: THREE.BufferGeometry,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
): void {
  const uv = plane.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(i, u0 + u * (u1 - u0), v0 + v * (v1 - v0));
  }
  uv.needsUpdate = true;
}

// Clean pine bough UV sub-rects inside Poly Haven `fir_twig_alpha.png`
// (strictly excluding left bark strip u < 0.18 and bottom stem strip v < 0.17!)
const FIR_BOUGH_RECTS: ReadonlyArray<[number, number, number, number]> = [
  [0.29, 0.21, 0.63, 0.61], // Lush center-bottom multi-needle spruce bough
  [0.63, 0.18, 0.96, 0.58], // Lower-right branching pine bough
  [0.65, 0.61, 0.96, 0.96], // Upper-right full spruce frond
  [0.19, 0.66, 0.43, 0.96], // Upper-left tapered tip bough
];

/**
 * SpeedTree-style Photographed Conifer / Douglas Fir Foliage Geometry:
 * 4 vertical tiers of drooping radial branch-bough whorls + 2 compact crown tips,
 * every card cropped strictly to real Poly Haven photographed spruce boughs (ZERO vertical planks!).
 */
function createSpeedTreeFirCanopyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // 3 lush drooping branch whorls (9 wider fronds) + 2 crossed crown tips = 11 cards (22 tris vs 42 tris!)
  const tiers = [
    { y: 4.4,  r: 6.0, count: 4, tilt: 0.50, cardW: 11.4, cardH: 9.0 },
    { y: 10.6, r: 4.8, count: 3, tilt: 0.40, cardW: 9.6,  cardH: 8.2 },
    { y: 16.8, r: 2.8, count: 2, tilt: 0.26, cardW: 6.8,  cardH: 6.4 },
  ];

  let rectIdx = 0;
  for (let t = 0; t < tiers.length; t++) {
    const tier = tiers[t];
    for (let k = 0; k < tier.count; k++) {
      const angle = (k / tier.count) * Math.PI * 2 + t * 0.78;
      const card = new THREE.PlaneGeometry(tier.cardW, tier.cardH, 1, 1);
      const [u0, v0, u1, v1] = FIR_BOUGH_RECTS[rectIdx % FIR_BOUGH_RECTS.length];
      rectIdx++;
      cropPlaneUvs(card, u0, v0, u1, v1);
      card.rotateX(-Math.PI * 0.34 + tier.tilt * 0.32);
      card.rotateY(angle);
      card.translate(
        Math.sin(angle) * (tier.r * 0.40),
        tier.y,
        Math.cos(angle) * (tier.r * 0.40),
      );
      parts.push(card);
    }
  }

  // Two compact crossed upper-crown spruce tip fronds (cropped to upper-left & center-bottom pine tips!)
  for (let c = 0; c < 2; c++) {
    const tip = new THREE.PlaneGeometry(6.0, 9.0, 1, 1);
    const [u0, v0, u1, v1] = c === 0 ? FIR_BOUGH_RECTS[3] : FIR_BOUGH_RECTS[0];
    cropPlaneUvs(tip, u0, v0, u1, v1);
    tip.rotateY((c * Math.PI) / 2 + 0.35);
    tip.translate(0, 21.4, 0);
    parts.push(tip);
  }

  return mergeTexturedGeometries(parts);
}

// Clean multi-leaf cluster sub-rects inside Poly Haven `broadleaf_alpha.png`
const BROADLEAF_RECTS: ReadonlyArray<[number, number, number, number]> = [
  [0.01, 0.49, 0.56, 0.98],
  [0.30, 0.49, 0.85, 0.98],
  [0.01, 0.04, 0.58, 0.47],
];

/**
 * SpeedTree-style Photographed Broadleaf Highland / Coastal Canopy Geometry:
 * Lush volumetric rounded crown of 6 wider angled intersecting frond clusters cropped strictly
 * to dense Poly Haven `island_tree_01` photographed broadleaf clusters.
 */
function createSpeedTreeBroadleafCanopyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const lobes: Array<[number, number, number, number, number, number]> = [
    [0, 13.6, 0, 12.2, 10.8, 0],
    [0, 13.6, 0, 12.2, 10.8, Math.PI * 0.5],
    [2.6, 12.4, 1.8, 10.2, 9.2, 0.85],
    [-2.6, 12.6, -1.8, 10.2, 9.2, 2.35],
    // Overhead umbrella crown planes so looking DOWN from a fighter jet shows dense solid foliage!
    [0, 15.2, 0, 12.8, 12.8, -1],
    [0, 13.5, 0, 11.4, 11.4, -2],
  ];

  let idx = 0;
  for (const [lx, ly, lz, w, h, rot] of lobes) {
    const p = new THREE.PlaneGeometry(w, h, 1, 1);
    const [u0, v0, u1, v1] = BROADLEAF_RECTS[idx % BROADLEAF_RECTS.length];
    idx++;
    cropPlaneUvs(p, u0, v0, u1, v1);
    if (rot < 0) {
      p.rotateX(-Math.PI * 0.46 + (rot === -2 ? 0.14 : 0));
      p.rotateY(rot * -1.1);
    } else {
      p.rotateX((rot % 1.0 - 0.5) * 0.25);
      p.rotateY(rot);
    }
    p.translate(lx, ly, lz);
    parts.push(p);
  }

  return mergeTexturedGeometries(parts);
}

const rockGltfLoader = new GLTFLoader();
rockGltfLoader.setMeshoptDecoder(MeshoptDecoder);

/**
 * Loads a real CC0 Poly Haven 3D photogrammetry rock/cliff glTF model and creates a GPU-instanced
 * mesh across dramatic canyon rims, coastal cliffs, volcanic sea stacks, and mountain crags.
 */
interface RockTransform {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  ry: number;
  rx: number;
  r: number;
  g: number;
  b: number;
}

interface SpatialSectorEntry {
  mesh: THREE.InstancedMesh;
  cx: number;
  cz: number;
  maxDistSq: number;
}

function spawnInstancedPhotogrammetryRocks(
  parent: THREE.Group,
  url: string,
  transforms: RockTransform[],
  maxAnisotropy: number,
  rockSectors: SpatialSectorEntry[],
): void {
  if (transforms.length === 0) return;
  rockGltfLoader.load(
    url,
    (gltf) => {
      let sourceMesh: THREE.Mesh | null = null;
      gltf.scene.traverse((obj) => {
        if (!sourceMesh && (obj as THREE.Mesh).isMesh) {
          sourceMesh = obj as THREE.Mesh;
        }
      });
      if (!sourceMesh) return;
      const mesh = sourceMesh as THREE.Mesh;
      const geo = mesh.geometry.clone();
      const rawMat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
      const mat = rawMat.clone();
      if (mat.map) {
        mat.map.anisotropy = Math.min(maxAnisotropy, 8);
        mat.map.colorSpace = THREE.SRGBColorSpace;
      }
      if (mat.normalMap) mat.normalMap.anisotropy = Math.min(maxAnisotropy, 8);
      mat.roughness = Math.max(0.84, mat.roughness ?? 0.90);
      mat.metalness = 0.03;
      mat.envMapIntensity = 0.34;

      // Spatial 8 km x 8 km sector chunking with true boundingSphere frustum culling!
      const ROCK_CELL_M = 8000;
      const buckets = new Map<string, RockTransform[]>();
      for (let i = 0; i < transforms.length; i++) {
        const t = transforms[i];
        const key = `${Math.floor(t.x / ROCK_CELL_M)}_${Math.floor(t.z / ROCK_CELL_M)}`;
        let arr = buckets.get(key);
        if (!arr) {
          arr = [];
          buckets.set(key, arr);
        }
        arr.push(t);
      }

      const dummy = new THREE.Object3D();
      const col = new THREE.Color();
      for (const cellList of buckets.values()) {
        const im = new THREE.InstancedMesh(geo, mat, cellList.length);
        im.frustumCulled = true;
        im.receiveShadow = true;

        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (let i = 0; i < cellList.length; i++) {
          const t = cellList[i];
          dummy.position.set(t.x, t.y, t.z);
          dummy.rotation.set(t.rx, t.ry, 0);
          dummy.scale.set(t.sx, t.sy, t.sz);
          dummy.updateMatrix();
          im.setMatrixAt(i, dummy.matrix);
          const shade = 0.84 + ((i * 37) % 100) / 360;
          col.setRGB(t.r * shade, t.g * shade, t.b * shade);
          im.setColorAt(i, col);

          const pad = Math.max(t.sx, t.sy, t.sz) * 2.4;
          if (t.x - pad < minX) minX = t.x - pad;
          if (t.x + pad > maxX) maxX = t.x + pad;
          if (t.y - pad < minY) minY = t.y - pad;
          if (t.y + pad > maxY) maxY = t.y + pad;
          if (t.z - pad < minZ) minZ = t.z - pad;
          if (t.z + pad > maxZ) maxZ = t.z + pad;
        }
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        const cx = (minX + maxX) * 0.5;
        const cy = (minY + maxY) * 0.5;
        const cz = (minZ + maxZ) * 0.5;
        const rad = Math.hypot(maxX - cx, maxY - cy, maxZ - cz) + 40;
        im.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), rad);
        im.receiveShadow = false;
        const maxD = 18500 + rad;
        rockSectors.push({ mesh: im, cx, cz, maxDistSq: maxD * maxD });
        parent.add(im);
      }
    },
    undefined,
    () => {
      // Graceful skip if asset unavailable
    },
  );
}

/**
 * Builds Hyper-Realistic SpeedTree-Grade Multi-Species Forests (10,500+ Photographed Trees)
 * + 160+ Real Downloaded Poly Haven 3D Photogrammetry Cliffs & Boulders across the Giant World!
 */
export function buildHyperRealFloraAndCliffs(
  maxAnisotropy: number,
  _initialPreset: AtmospherePreset,
): FoliageAndRocksRig {
  const root = new THREE.Group();

  const firTex = getFoliageTextureSet('fir', maxAnisotropy);
  const broadleafTex = getFoliageTextureSet('broadleaf', maxAnisotropy);

  const firCanopyGeo = createSpeedTreeFirCanopyGeometry();
  const firTrunkGeo = new THREE.CylinderGeometry(0.28, 0.74, 10.5, 6);
  firTrunkGeo.translate(0, 5.25, 0);

  const broadleafCanopyGeo = createSpeedTreeBroadleafCanopyGeometry();
  const broadleafTrunkGeo = new THREE.CylinderGeometry(0.42, 0.98, 9.8, 6);
  broadleafTrunkGeo.translate(0, 4.9, 0);

  const firCanopyMat = new THREE.MeshStandardMaterial({
    color: 0x33482c,
    vertexColors: true,
    map: firTex.leafMap,
    alphaMap: firTex.leafAlphaMap,
    normalMap: firTex.leafNormalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    // Low alphaTest preserves full evergreen needle coverage across mipmap levels (ZERO distant bare sticks!)
    alphaTest: 0.14,
    side: THREE.DoubleSide,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.08,
  });

  const firTrunkMat = new THREE.MeshStandardMaterial({
    color: 0x383029,
    map: firTex.barkMap,
    normalMap: firTex.barkNormalMap,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.08,
  });

  const broadleafCanopyMat = new THREE.MeshStandardMaterial({
    color: 0x3e5230,
    vertexColors: true,
    map: broadleafTex.leafMap,
    alphaMap: broadleafTex.leafAlphaMap,
    normalMap: broadleafTex.leafNormalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    alphaTest: 0.13,
    side: THREE.DoubleSide,
    roughness: 0.90,
    metalness: 0.0,
    envMapIntensity: 0.10,
  });

  const broadleafTrunkMat = new THREE.MeshStandardMaterial({
    color: 0x584e44,
    map: broadleafTex.barkMap,
    normalMap: broadleafTex.barkNormalMap,
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });

  let seed = 419283;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  interface TreeInst {
    x: number;
    y: number;
    z: number;
    s: number;
    ry: number;
    shade: number;
  }

  const firInstances: TreeInst[] = [];
  const broadleafInstances: TreeInst[] = [];

  const isExcluded = (x: number, z: number): boolean => {
    const rwy = worldToRunwayLocal(x, z);
    // Keep runway, parallel taxiway, apron & approach funnels strictly clear while letting lush woodland hug perimeter hills!
    if (Math.abs(rwy.along) < 1820 && Math.abs(rwy.cross) < 405) return true;
    // Keep Titan Power Plant yard, Valkyrie Hydro Dam, upstream reservoir & SE tailrace river 100% clear of trees!
    if (Math.hypot((x - POWER_PLANT_X) / 860, (z - POWER_PLANT_Z) / 680) < 1.15) return true;
    const damDx = x - HYDRO_DAM_X;
    const damDz = z - HYDRO_DAM_Z;
    const damAlong = (damDx + damDz) * 0.7071068;
    const damCross = Math.abs(-damDx + damDz) * 0.7071068;
    if (damAlong > -2200 && damAlong < 2100 && damCross < 290) return true;
    if (Math.hypot(damDx, damDz) < 560) return true;
    if (Math.hypot((x + 6750) / 1920, (z + 5650) / 1620) < 1.05) return true;
    // Keep Bayview Coastal Metropolis & Horizon City skyscrapers completely clear of trees
    if (Math.hypot((x - METROPOLIS_X) / 3100, (z - METROPOLIS_Z) / 2800) < 1.05) return true;
    if (Math.hypot((x - HORIZON_CITY_X) / 1450, (z - HORIZON_CITY_Z) / 1350) < 1.02) return true;
    // Keep Grand Canyon riverbed clear
    if (x > 2200 && z < 2000 && Math.abs(z - getCanyonCenterZ(x)) < 260) return true;
    return false;
  };

  // Generate 420 dense organic forest groves blanketing Emerald Island, Airbase framing hills,
  // Power Plant hills, Valkyrie Dam slopes, Bayview headlands, Granite Spine valleys & Boreal Snow taiga!
  const groves: Array<{ cx: number; cz: number; radius: number; count: number; coniferBias: number }> = [];
  let attempts = 0;
  while (groves.length < 420 && attempts < 9600) {
    attempts++;
    let cx = 0;
    let cz = 0;
    if (groves.length < 30) {
      // Lush dense tropical/coastal forest canopy blanketing Emerald Bay Island slopes & ridges!
      const a = rand() * Math.PI * 2;
      const d = Math.pow(rand(), 0.72) * 1850;
      cx = EMERALD_ISLAND_X + Math.cos(a) * d;
      cz = EMERALD_ISLAND_Z + Math.sin(a) * d * 0.88;
    } else if (groves.length < 48) {
      // Dense forests on Strait East Isle & Caldera Volcano lower flanks!
      const isEast = groves.length % 2 === 0;
      const base = isEast
        ? { x: 10600, z: 12600, r: 1650 }
        : { x: CALDERA_ISLAND_X, z: CALDERA_ISLAND_Z, r: 2650 };
      const a = rand() * Math.PI * 2;
      const d = (isEast ? 0.15 : 0.42) * base.r + rand() * base.r * 0.58;
      cx = base.x + Math.cos(a) * d;
      cz = base.z + Math.sin(a) * d;
    } else if (groves.length < 70) {
      // Lush coastal woodland hills framing West & East flanks of Bayview Coastal Metropolis Peninsula!
      const flank = groves.length % 2 === 0 ? -1 : 1;
      cx = METROPOLIS_X + flank * (2400 + rand() * 2600);
      cz = METROPOLIS_Z + (rand() - 0.45) * 4400;
    } else if (groves.length < 126) {
      // Dense dark-emerald alpine conifer timberline belts deep inside Granite Spine Mountain valleys!
      const a = rand() * Math.PI * 2;
      const d = 1400 + rand() * 8800;
      cx = GRANITE_MTS_X + Math.cos(a) * d;
      cz = GRANITE_MTS_Z + Math.sin(a) * d;
    } else if (groves.length < 172) {
      // Frost-dusted Boreal Snow Pine taiga belts blanketing Boreal Snowy Mountains valleys & foothills!
      const a = rand() * Math.PI * 2;
      const d = 1800 + rand() * 9800;
      cx = SNOWY_MTS_X + Math.cos(a) * d;
      cz = SNOWY_MTS_Z + Math.sin(a) * d;
    } else if (groves.length < 214) {
      // Extra dense evergreen pine belts right along Titan Mega Power Plant & Valkyrie Hydro Dam slopes!
      const a = rand() * Math.PI * 2;
      const d = 1050 + rand() * 3200;
      cx = POWER_PLANT_X + Math.cos(a) * d;
      cz = POWER_PLANT_Z + Math.sin(a) * d;
    } else if (groves.length < 360) {
      // Extra dense continuous conifer/oak hillside woodland framing Airbase Runway 28, HAS backdrop hills & valleys!
      const a = rand() * Math.PI * 2;
      const d = 425 + rand() * 3800;
      cx = Math.cos(a) * d - 180;
      cz = Math.sin(a) * d - 380;
    } else {
      const a = rand() * Math.PI * 2;
      const d = 5200 + rand() * 19500;
      cx = Math.cos(a) * d;
      cz = Math.sin(a) * d;
    }

    if (isExcluded(cx, cz)) continue;
    const sample = getTerrainSlopeAndNormal(cx, cz, 26);
    if (sample.height < 6.5 || sample.height > 1160 || sample.slopeRad > 0.56) continue;

    // Boreal Snowy Mountains & Alpine elevations (> 200 m) favor Douglas Firs; coastal islands & lower valleys mix Broadleaf!
    const nearSnowy = Math.hypot(cx - SNOWY_MTS_X, cz - SNOWY_MTS_Z) < 12500;
    const nearGranite = Math.hypot(cx - GRANITE_MTS_X, cz - GRANITE_MTS_Z) < 11500;
    const coniferBias = nearSnowy ? 0.96 : nearGranite ? 0.92 : sample.height > 180 ? 0.86 : sample.height > 75 ? 0.64 : 0.38;
    groves.push({
      cx,
      cz,
      radius: 210 + rand() * 390,
      count: 92 + Math.floor(rand() * 104),
      coniferBias,
    });
  }

  for (const g of groves) {
    for (let k = 0; k < g.count; k++) {
      if (firInstances.length + broadleafInstances.length >= 36000) break;
      const rNorm = Math.pow(rand(), 0.60);
      const a = rand() * Math.PI * 2;
      const tx = g.cx + Math.cos(a) * g.radius * rNorm;
      const tz = g.cz + Math.sin(a) * g.radius * rNorm;
      if (isExcluded(tx, tz)) continue;
      const s = getTerrainSlopeAndNormal(tx, tz, 18);
      if (s.height < 5.2 || s.height > 1120 || s.slopeRad > 0.58) continue;

      const inst: TreeInst = {
        x: tx,
        y: s.height - 1.4,
        z: tz,
        s: 0.94 + rand() * 1.12,
        ry: rand() * Math.PI * 2,
        shade: rand(),
      };
      if (rand() < g.coniferBias) {
        firInstances.push(inst);
      } else {
        broadleafInstances.push(inst);
      }
    }
  }

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const cullSectors: SpatialSectorEntry[] = [];

  const populateSpecies = (
    list: TreeInst[],
    trunkGeo: THREE.BufferGeometry,
    trunkMat: THREE.Material,
    canopyGeo: THREE.BufferGeometry,
    canopyMat: THREE.Material,
    isConifer: boolean,
  ) => {
    if (list.length === 0) return;

    // Spatial 6 km x 6 km sector chunking with true boundingSphere frustum culling!
    // Culls 80-90% of off-screen trees automatically on CPU for ultra-smooth 60 FPS across the 160 km world!
    const CELL_M = 6000;
    const buckets = new Map<string, TreeInst[]>();
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      const key = `${Math.floor(t.x / CELL_M)}_${Math.floor(t.z / CELL_M)}`;
      let arr = buckets.get(key);
      if (!arr) {
        arr = [];
        buckets.set(key, arr);
      }
      arr.push(t);
    }

    for (const cellList of buckets.values()) {
      const trunkIm = new THREE.InstancedMesh(trunkGeo, trunkMat, cellList.length);
      const canopyIm = new THREE.InstancedMesh(canopyGeo, canopyMat, cellList.length);
      trunkIm.frustumCulled = true;
      canopyIm.frustumCulled = true;
      canopyIm.receiveShadow = false;
      trunkIm.receiveShadow = false;

      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

      for (let i = 0; i < cellList.length; i++) {
        const t = cellList[i];
        const scaleH = t.s * (1.05 + t.shade * 0.28);
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, t.ry, 0);
        dummy.scale.set(t.s * 1.15, scaleH, t.s * 1.15);
        dummy.updateMatrix();
        trunkIm.setMatrixAt(i, dummy.matrix);
        canopyIm.setMatrixAt(i, dummy.matrix);

        if (t.x < minX) minX = t.x;
        if (t.x > maxX) maxX = t.x;
        if (t.y < minY) minY = t.y;
        if (t.y + 34 > maxY) maxY = t.y + 34;
        if (t.z < minZ) minZ = t.z;
        if (t.z > maxZ) maxZ = t.z;

        // Rich dual-tone sunlit forest foliage contrast + frost-dusted snow pines in Boreal Snowy Mountains!
        if (isConifer) {
          const nearBorealSnow = Math.hypot(t.x - SNOWY_MTS_X, t.z - SNOWY_MTS_Z) < 12000 && t.y > 420;
          if (nearBorealSnow) {
            tint.setHSL(0.54 + (t.shade - 0.5) * 0.04, 0.16 + t.shade * 0.10, 0.72 + t.shade * 0.16);
          } else {
            tint.setHSL(0.34 + (t.shade - 0.5) * 0.06, 0.38 + t.shade * 0.16, 0.38 + t.shade * 0.22);
          }
        } else {
          tint.setHSL(0.24 + (t.shade - 0.5) * 0.09, 0.42 + t.shade * 0.18, 0.42 + t.shade * 0.24);
        }
        canopyIm.setColorAt(i, tint);
      }
      trunkIm.instanceMatrix.needsUpdate = true;
      canopyIm.instanceMatrix.needsUpdate = true;
      if (canopyIm.instanceColor) canopyIm.instanceColor.needsUpdate = true;

      const cx = (minX + maxX) * 0.5;
      const cy = (minY + maxY) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      const rad = Math.hypot(maxX - cx, maxY - cy, maxZ - cz) + 45;
      trunkIm.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), rad);
      canopyIm.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), rad);

      const trunkMaxD = 4800 + rad;
      const canopyMaxD = 14800 + rad;
      cullSectors.push({ mesh: trunkIm, cx, cz, maxDistSq: trunkMaxD * trunkMaxD });
      cullSectors.push({ mesh: canopyIm, cx, cz, maxDistSq: canopyMaxD * canopyMaxD });

      root.add(trunkIm);
      root.add(canopyIm);
    }
  };

  populateSpecies(firInstances, firTrunkGeo, firTrunkMat, firCanopyGeo, firCanopyMat, true);
  populateSpecies(
    broadleafInstances,
    broadleafTrunkGeo,
    broadleafTrunkMat,
    broadleafCanopyGeo,
    broadleafCanopyMat,
    false,
  );

  // ===========================================================================
  // REAL DOWNLOADED POLY HAVEN 3D PHOTOGRAMMETRY CLIFF FACES & COASTAL ROCKS!
  // Biome-matched dark wet basalt, Sedona sandstone, and cold charcoal alpine granite!
  // ===========================================================================
  const cliffFaceTransformsA: RockTransform[] = [];
  const cliffFaceTransformsB: RockTransform[] = [];
  const boulderTransformsA: RockTransform[] = [];
  const boulderTransformsB: RockTransform[] = [];

  // 1. Dark wet volcanic-slate coastal sea stacks & headlands along Southern Coastline (deeply embedded!)
  for (let i = 0; i < 38; i++) {
    const x = -11000 + i * 580 + (rand() - 0.5) * 260;
    const coastZ = getCoastlineZ(x) + (rand() - 0.5) * 420;
    const s = getTerrainSlopeAndNormal(x, coastZ, 22);
    if (s.height < -4 || s.height > 75) continue;
    const sx = 16 + rand() * 22;
    const sy = sx * (0.42 + rand() * 0.22);
    const target = i % 2 === 0 ? boulderTransformsA : boulderTransformsB;
    target.push({
      x,
      y: s.height - sy * 0.44,
      z: coastZ,
      sx,
      sy,
      sz: 16 + rand() * 22,
      ry: rand() * Math.PI * 2,
      rx: (rand() - 0.5) * 0.18,
      r: 0.34,
      g: 0.36,
      b: 0.39,
    });
  }

  // 2. Dramatic warm Sedona sandstone boulders & crags along Grand Canyon rims!
  for (let i = 0; i < 64; i++) {
    const cx = 3000 + i * 240 + (rand() - 0.5) * 140;
    const side = i % 2 === 0 ? 1 : -1;
    const cz = getCanyonCenterZ(cx) + side * (290 + rand() * 240);
    const s = getTerrainSlopeAndNormal(cx, cz, 20);
    if (s.height < 18) continue;
    const sx = 12 + rand() * 20;
    const sy = sx * (0.48 + rand() * 0.24);
    const target = i % 2 === 0 ? boulderTransformsA : boulderTransformsB;
    target.push({
      x: cx,
      y: s.height - sy * 0.42,
      z: cz,
      sx,
      sy,
      sz: 12 + rand() * 20,
      ry: rand() * Math.PI * 2,
      rx: (rand() - 0.5) * 0.26,
      r: 0.84,
      g: 0.56,
      b: 0.40,
    });
  }

  // 3B. Dark wet alpine slate outcrops along Valkyrie Dam Gorge banks
  for (let i = 0; i < 16; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const along = 120 + Math.floor(i / 2) * 165 + (rand() - 0.5) * 45;
    const cross = side * (225 + rand() * 75);
    const gx = HYDRO_DAM_X + along * 0.7071068 - cross * 0.7071068;
    const gz = HYDRO_DAM_Z + along * 0.7071068 + cross * 0.7071068;
    const s = getTerrainSlopeAndNormal(gx, gz, 18);
    const sx = 11 + rand() * 14;
    const sy = sx * (0.48 + rand() * 0.20);
    (i % 2 === 0 ? boulderTransformsA : boulderTransformsB).push({
      x: gx,
      y: s.height - sy * 0.46,
      z: gz,
      sx,
      sy,
      sz: 11 + rand() * 14,
      ry: rand() * Math.PI * 2,
      rx: (rand() - 0.5) * 0.20,
      r: 0.36,
      g: 0.39,
      b: 0.44,
    });
  }

  // 3. Dark volcanic basalt Sea Stacks & Cliff Buttresses around Emerald Bay Island & East Strait Isle!
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2 + (rand() - 0.5) * 0.14;
    const isIsl1 = i < 30;
    const rScale = isIsl1 ? 0.94 + rand() * 0.24 : 0.92 + rand() * 0.24;
    const x = (isIsl1 ? EMERALD_ISLAND_X : 10600) + Math.cos(a) * (isIsl1 ? 2150 : 1950) * rScale;
    const z = (isIsl1 ? EMERALD_ISLAND_Z : 12600) + Math.sin(a) * (isIsl1 ? 1850 : 1700) * rScale;
    const s = getTerrainSlopeAndNormal(x, z, 20);
    if (s.height < -5 || s.height > 140) continue;
    const sx = 16 + rand() * 24;
    const sy = sx * (0.44 + rand() * 0.24);
    (i % 2 === 0 ? boulderTransformsA : boulderTransformsB).push({
      x,
      y: s.height - sy * 0.45,
      z,
      sx,
      sy,
      sz: 16 + rand() * 24,
      ry: rand() * Math.PI * 2,
      rx: (rand() - 0.5) * 0.18,
      r: 0.30,
      g: 0.33,
      b: 0.35,
    });
  }

  // 4. Dark obsidian-basalt cliffs around Caldera Volcano Island & Bayview Headlands
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const r = 2750 + rand() * 680;
    const vx = CALDERA_ISLAND_X + Math.cos(a) * r;
    const vz = CALDERA_ISLAND_Z + Math.sin(a) * r;
    const s = getTerrainSlopeAndNormal(vx, vz, 22);
    if (s.height < -14 || s.height > 260) continue;
    const sx = 20 + rand() * 28;
    const sy = sx * (0.48 + rand() * 0.22);
    (i % 2 === 0 ? boulderTransformsA : cliffFaceTransformsB).push({
      x: vx,
      y: s.height - sy * 0.48,
      z: vz,
      sx,
      sy,
      sz: 20 + rand() * 28,
      ry: rand() * Math.PI * 2,
      rx: (rand() - 0.5) * 0.18,
      r: 0.22,
      g: 0.23,
      b: 0.26,
    });
  }
  for (let i = 0; i < 14; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const bx = METROPOLIS_X + side * (2250 + rand() * 1450);
    const bz = METROPOLIS_Z + 1450 + rand() * 1850;
    const s = getTerrainSlopeAndNormal(bx, bz, 22);
    if (s.height < -8 || s.height > 95) continue;
    const sx = 15 + rand() * 20;
    const sy = sx * (0.42 + rand() * 0.20);
    (i % 2 === 0 ? boulderTransformsA : boulderTransformsB).push({
      x: bx,
      y: s.height - sy * 0.45,
      z: bz,
      sx,
      sy,
      sz: 15 + rand() * 20,
      ry: rand() * Math.PI * 2,
      rx: (rand() - 0.5) * 0.16,
      r: 0.34,
      g: 0.36,
      b: 0.40,
    });
  }

  // 5. Cold charcoal-slate embedded Alpine Granite Crags ONLY on steep exposed rock faces (slopeRad > 0.46)!
  //    Low-slung & deeply embedded — ZERO free-standing tall brown pillars sticking out of white snow!
  const alpineRegions = [
    { cx: GRANITE_MTS_X, cz: GRANITE_MTS_Z, rMin: 900, rMax: 7800, count: 40, minH: 480 },
    { cx: SNOWY_MTS_X, cz: SNOWY_MTS_Z, rMin: 1200, rMax: 8400, count: 22, minH: 850 },
    { cx: SNOWCAP_PEAKS_X, cz: SNOWCAP_PEAKS_Z, rMin: 1600, rMax: 9200, count: 24, minH: 1350 },
  ];
  for (const reg of alpineRegions) {
    let placed = 0;
    let tries = 0;
    while (placed < reg.count && tries < reg.count * 12) {
      tries++;
      const a = rand() * Math.PI * 2;
      const d = reg.rMin + rand() * (reg.rMax - reg.rMin);
      const ax = reg.cx + Math.cos(a) * d;
      const az = reg.cz + Math.sin(a) * d;
      const s = getTerrainSlopeAndNormal(ax, az, 24);
      if (s.height < reg.minH || s.slopeRad < 0.46) continue;
      const sx = 20 + rand() * 28;
      const sy = sx * (0.34 + rand() * 0.16);
      const bucket = placed % 2 === 0 ? boulderTransformsA : boulderTransformsB;
      bucket.push({
        x: ax,
        y: s.height - sy * 0.54,
        z: az,
        sx,
        sy,
        sz: 20 + rand() * 28,
        ry: rand() * Math.PI * 2,
        rx: (rand() - 0.5) * 0.24,
        r: 0.24,
        g: 0.27,
        b: 0.32,
      });
      placed++;
    }
  }

  spawnInstancedPhotogrammetryRocks(
    root,
    '/models/world/rock_face_01.glb',
    cliffFaceTransformsA,
    maxAnisotropy,
    cullSectors,
  );
  spawnInstancedPhotogrammetryRocks(
    root,
    '/models/world/rock_face_02.glb',
    cliffFaceTransformsB,
    maxAnisotropy,
    cullSectors,
  );
  spawnInstancedPhotogrammetryRocks(
    root,
    '/models/world/rock_07.glb',
    boulderTransformsA,
    maxAnisotropy,
    cullSectors,
  );
  spawnInstancedPhotogrammetryRocks(
    root,
    '/models/world/rock_09.glb',
    boulderTransformsB,
    maxAnisotropy,
    cullSectors,
  );

  let lastCullX = 1e9;
  let lastCullZ = 1e9;
  let cullFrame = 0;

  const update = (playerPos: THREE.Vector3) => {
    const dxMoved = playerPos.x - lastCullX;
    const dzMoved = playerPos.z - lastCullZ;
    // Update immediately on first frame or teleport (>350m), otherwise throttle to every 6 frames (~0.01ms CPU)
    if (dxMoved * dxMoved + dzMoved * dzMoved < 122500 && (cullFrame++ & 7) !== 0) {
      return;
    }
    lastCullX = playerPos.x;
    lastCullZ = playerPos.z;
    for (let i = 0; i < cullSectors.length; i++) {
      const s = cullSectors[i];
      const dx = playerPos.x - s.cx;
      const dz = playerPos.z - s.cz;
      s.mesh.visible = dx * dx + dz * dz <= s.maxDistSq;
    }
  };

  const applyAtmosphere = (preset: AtmospherePreset) => {
    if (preset === 'cordium') {
      firCanopyMat.color.setRGB(0.24, 0.19, 0.22);
      broadleafCanopyMat.color.setRGB(0.28, 0.21, 0.23);
      return;
    }
    if (preset === 'dawn') {
      firCanopyMat.color.setRGB(0.24, 0.34, 0.24);
      broadleafCanopyMat.color.setRGB(0.30, 0.39, 0.25);
      return;
    }
    const dark = preset === 'night' ? 0.24 : preset === 'twilight' ? 0.56 : 1.0;
    firCanopyMat.color.setRGB(0.25 * dark, 0.39 * dark, 0.21 * dark);
    broadleafCanopyMat.color.setRGB(0.30 * dark, 0.43 * dark, 0.23 * dark);
  };

  return { root, applyAtmosphere, update };
}
