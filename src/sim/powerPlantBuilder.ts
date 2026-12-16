import * as THREE from 'three';
import {
  CANYON_BRIDGE_X,
  CANYON_BRIDGE_Z,
  getCanyonCenterZ,
  getTerrainHeight,
  HYDRO_DAM_X,
  HYDRO_DAM_Z,
  HYDRO_RESERVOIR_Y,
  POWER_PLANT_X,
  POWER_PLANT_Y,
  POWER_PLANT_Z,
} from './terrainMath';
import { getPbrTextureSet } from './pbrAssets';
import { ATMOSPHERE_PRESETS, type AtmospherePalette } from './shaders';
import { mergeStaticSubtree } from './geometryOptimizer';
import type { AtmospherePreset } from './types';

export interface PowerPlantRig {
  root: THREE.Group;
  applyAtmosphere: (preset: AtmospherePreset) => void;
  update: (time: number, playerPos: THREE.Vector3) => void;
}

/**
 * Generates a realistic hyperbolic cooling-tower profile using LatheGeometry:
 * broad flared intake skirt -> waist pinch -> flared upper exhaust rim.
 */
function createHyperbolicTowerGeometry(
  heightM = 148,
  baseRadiusM = 54,
  waistRadiusM = 31,
  topRadiusM = 36,
  radialSegs = 28,
): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 18;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0 = bottom of shell, 1 = rim
    const y = 11 + t * (heightM - 11);
    // Asymmetric hyperboloid centered at waist t = 0.72
    const u = (t - 0.72) / 0.72;
    const r =
      t < 0.72
        ? waistRadiusM + (baseRadiusM - waistRadiusM) * Math.pow(Math.abs(u), 1.65)
        : waistRadiusM + (topRadiusM - waistRadiusM) * Math.pow((t - 0.72) / 0.28, 1.55);
    pts.push(new THREE.Vector2(r, y));
  }
  // Inner rim lip for photorealistic concrete wall thickness from above
  pts.push(new THREE.Vector2(topRadiusM - 2.6, heightM));
  pts.push(new THREE.Vector2(topRadiusM - 3.0, heightM - 22));
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Custom volumetric billowing steam plume shader for the 148 m cooling towers & hydro dam spillway.
 */
function createCoolingSteamMaterial(palette: AtmospherePalette, opacityScale = 0.72): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: palette.sunDir.clone() },
      uLitColor: { value: palette.cloudLit.clone() },
      uBaseColor: { value: palette.cloudBase.clone() },
      uOpacity: { value: opacityScale },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalW;
      void main() {
        vUv = uv;
        vec3 p = position;
        float h = uv.y;
        // Wind drift & organic billowing expansion as steam rises 360m into the sky
        float sway = sin(uTime * 0.55 - h * 4.2 + position.x * 0.04) * (10.0 + h * 34.0);
        float spread = 1.0 + pow(h, 1.25) * 2.15;
        p.x = p.x * spread + h * h * 85.0 + sway * 0.45;
        p.z = p.z * spread - h * h * 42.0 + cos(uTime * 0.42 - h * 3.5) * (8.0 + h * 26.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uLitColor;
      uniform vec3 uBaseColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalW;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = p * 2.05 + vec2(5.1, 3.7);
          a *= 0.48;
        }
        return v;
      }

      void main() {
        float h = vUv.y;
        vec2 uvFlow = vec2(vUv.x * 5.0, h * 3.8 - uTime * 0.24);
        float n = fbm(uvFlow);
        float n2 = fbm(uvFlow * 2.1 - vec2(uTime * 0.08, uTime * 0.35));
        float billow = smoothstep(0.24, 0.78, n * 0.65 + n2 * 0.35);

        float baseFade = smoothstep(0.0, 0.14, h);
        float topFade = 1.0 - smoothstep(0.45, 1.0, h);
        float alpha = billow * baseFade * topFade * uOpacity;
        if (alpha < 0.015) discard;

        float ndl = clamp(dot(normalize(vNormalW), normalize(uSunDir)) * 0.5 + 0.5, 0.0, 1.0);
        // Sunlit bright white condensation plumes with cool atmospheric blue shadow undersides
        vec3 col = mix(uBaseColor * 1.28, uLitColor * 1.48, clamp(ndl * 0.68 + h * 0.32, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Builds:
 *  1. TITAN MEGA NUCLEAR & THERMAL POWER PLANT (-4200, 16, -3200):
 *     - 4 colossal 148 m Hyperbolic Concrete Cooling Towers with towering animated volumetric steam plumes
 *     - 2 reinforced 62 m Reactor Containment Domes with ribs & crane gantries
 *     - 220 m Corrugated-Steel Turbine Hall & illuminated high-bay windows
 *     - Refinery Distillation Stacks with safety flare flames, 4 spherical LNG tanks, heavy pipe racks
 *     - High-Voltage Switchyard & 14 galvanized steel lattice transmission pylons running toward Airbase
 *  2. VALKYRIE CONCRETE ARCH HYDROELECTRIC DAM (-5350, -4350):
 *     - 460 m wide x 124 m tall curved concrete arch dam, spillway gates, powerhouse,
 *       elevated alpine turquoise reservoir lake (Y = 114 m) & animated cascading waterfall spray!
 *  3. IRONWOOD GRAND CANYON STEEL ARCH HIGHWAY BRIDGE (6400, -2450) — flyable underneath!
 */
export function buildPowerPlantAndInfrastructure(
  maxAnisotropy: number,
  initialPreset: AtmospherePreset,
): PowerPlantRig {
  const root = new THREE.Group();
  const palette = ATMOSPHERE_PRESETS[initialPreset];

  const plantConcrete = getPbrTextureSet('plant_concrete', maxAnisotropy, 6, 4);
  const damConcrete = getPbrTextureSet('plant_concrete', maxAnisotropy, 12, 4);
  const corrugatedPbr = getPbrTextureSet('corrugated', maxAnisotropy, 8, 3);
  const rustPbr = getPbrTextureSet('rust', maxAnisotropy, 3, 3);
  const asphaltPbr = getPbrTextureSet('asphalt', maxAnisotropy, 14, 14);

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xd2cfc8,
    map: plantConcrete.map,
    normalMap: plantConcrete.normalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: plantConcrete.roughnessMap,
    roughness: 0.90,
    metalness: 0.04,
  });

  const damConcreteMat = new THREE.MeshStandardMaterial({
    color: 0xc2beb5,
    map: damConcrete.map,
    normalMap: damConcrete.normalMap,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: damConcrete.roughnessMap,
    roughness: 0.92,
    metalness: 0.04,
  });

  const hallSteelMat = new THREE.MeshStandardMaterial({
    color: 0x87929e,
    map: corrugatedPbr.map,
    normalMap: corrugatedPbr.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: corrugatedPbr.roughnessMap,
    roughness: 0.56,
    metalness: 0.58,
  });

  const rustPipeMat = new THREE.MeshStandardMaterial({
    color: 0x9c8b7e,
    map: rustPbr.map,
    normalMap: rustPbr.normalMap,
    roughnessMap: rustPbr.roughnessMap,
    roughness: 0.68,
    metalness: 0.64,
  });

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x2c333c,
    roughness: 0.48,
    metalness: 0.78,
  });

  const tankWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xd8dce0,
    roughness: 0.42,
    metalness: 0.34,
  });

  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x5c5d5a,
    map: asphaltPbr.map,
    normalMap: asphaltPbr.normalMap,
    roughnessMap: asphaltPbr.roughnessMap,
    roughness: 0.92,
    metalness: 0.04,
  });

  const nightWindowMat = new THREE.MeshStandardMaterial({
    color: 0x3b4859,
    emissive: new THREE.Color(0xffc778),
    emissiveIntensity: palette.cityIntensity > 0.2 ? 1.8 : 0.15,
    roughness: 0.25,
    metalness: 0.7,
  });

  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2822 });
  const flareMat = new THREE.MeshBasicMaterial({ color: 0xffa638 });

  const steamMat = createCoolingSteamMaterial(palette, 0.76);
  const waterfallSteamMat = createCoolingSteamMaterial(palette, 0.55);

  const beacons: THREE.Mesh[] = [];
  const flares: THREE.Mesh[] = [];
  const dynamicSkipSet = new Set<THREE.Object3D>();

  // ===========================================================================
  // 1. TITAN MEGA POWER PLANT COMPLEX (-4200, 16, -3200)
  // ===========================================================================
  const plantGroup = new THREE.Group();
  plantGroup.position.set(POWER_PLANT_X, POWER_PLANT_Y, POWER_PLANT_Z);
  root.add(plantGroup);

  // Graded reinforced concrete & asphalt plant yard (1,280m x 960m)
  const yardSlab = new THREE.Mesh(new THREE.BoxGeometry(1180, 4.0, 900), apronMat);
  yardSlab.position.set(0, -1.85, 0);
  yardSlab.receiveShadow = true;
  plantGroup.add(yardSlab);

  // 4 Colossal 148 m Hyperbolic Cooling Towers + Support Colonnades + Steam Plumes
  const towerGeo = createHyperbolicTowerGeometry(148, 54, 31, 36, 28);
  const plumeGeo = new THREE.CylinderGeometry(31, 25, 360, 16, 14, true);
  plumeGeo.translate(0, 180, 0);

  const towerCoords: Array<[number, number]> = [
    [-310, -210],
    [-125, -210],
    [-310, 45],
    [-125, 45],
  ];

  const beaconGeo = new THREE.SphereGeometry(2.4, 8, 6);
  const legGeo = new THREE.CylinderGeometry(1.4, 1.8, 16, 6);
  for (const [tx, tz] of towerCoords) {
    const tower = new THREE.Mesh(towerGeo, concreteMat);
    tower.position.set(tx, 0, tz);
    tower.castShadow = true;
    tower.receiveShadow = true;
    plantGroup.add(tower);

    // Concrete basin ring & diagonal intake support columns around base
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(58, 60, 4.5, 24), damConcreteMat);
    basin.position.set(tx, 2.2, tz);
    plantGroup.add(basin);

    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const leg = new THREE.Mesh(legGeo, darkSteelMat);
      leg.position.set(tx + Math.cos(a) * 53, 8, tz + Math.sin(a) * 53);
      leg.rotation.z = (k % 2 === 0 ? 1 : -1) * 0.24 * Math.cos(a);
      leg.rotation.x = (k % 2 === 0 ? 1 : -1) * 0.24 * Math.sin(a);
      plantGroup.add(leg);
    }

    // 4 FAA red aircraft obstruction strobes around each 148 m rim
    for (let b = 0; b < 4; b++) {
      const ba = (b / 4) * Math.PI * 2;
      const bm = new THREE.Mesh(beaconGeo, beaconMat);
      bm.position.set(tx + Math.cos(ba) * 36.2, 150.5, tz + Math.sin(ba) * 36.2);
      plantGroup.add(bm);
      beacons.push(bm);
      dynamicSkipSet.add(bm);
    }

    // Towering volumetric billowing white condensation steam plume (visible 25 km away!)
    const plume = new THREE.Mesh(plumeGeo, steamMat);
    plume.position.set(tx, 134, tz);
    plume.rotation.y = tx * 0.01 + tz * 0.02;
    plume.renderOrder = 6;
    plantGroup.add(plume);
    dynamicSkipSet.add(plume);
  }

  // 2 Reinforced Pressurized Reactor Containment Domes
  const domeCoords: Array<[number, number]> = [
    [95, -165],
    [95, 25],
  ];
  for (const [dx, dz] of domeCoords) {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(30, 32, 48, 22), concreteMat);
    cyl.position.set(dx, 24, dz);
    cyl.castShadow = true;
    cyl.receiveShadow = true;
    plantGroup.add(cyl);

    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(30, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
      concreteMat,
    );
    cap.position.set(dx, 48, dz);
    cap.castShadow = true;
    plantGroup.add(cap);

    // Steel exterior polar crane ring & gantry buttresses
    const ring = new THREE.Mesh(new THREE.TorusGeometry(31.2, 1.4, 8, 24), darkSteelMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(dx, 47, dz);
    plantGroup.add(ring);

    const auxBox = new THREE.Mesh(new THREE.BoxGeometry(44, 28, 36), hallSteelMat);
    auxBox.position.set(dx + 38, 14, dz);
    auxBox.castShadow = true;
    plantGroup.add(auxBox);

    const domeBeacon = new THREE.Mesh(beaconGeo, beaconMat);
    domeBeacon.position.set(dx, 79.5, dz);
    plantGroup.add(domeBeacon);
    beacons.push(domeBeacon);
    dynamicSkipSet.add(domeBeacon);
  }

  // Colossal 240 m Main Turbine Hall + Illuminated Industrial High-Bay Windows
  const turbineHall = new THREE.Mesh(new THREE.BoxGeometry(92, 40, 260), hallSteelMat);
  turbineHall.position.set(225, 20, -70);
  turbineHall.castShadow = true;
  turbineHall.receiveShadow = true;
  plantGroup.add(turbineHall);

  const hallRoofMonitor = new THREE.Mesh(new THREE.BoxGeometry(34, 10, 236), darkSteelMat);
  hallRoofMonitor.position.set(225, 45, -70);
  plantGroup.add(hallRoofMonitor);

  // Glowing horizontal clerestory window strips along both sides of Turbine Hall
  const winStripGeo = new THREE.BoxGeometry(93.6, 5.2, 240);
  const winStrip = new THREE.Mesh(winStripGeo, nightWindowMat);
  winStrip.position.set(225, 29, -70);
  plantGroup.add(winStrip);

  // Petrochemical / Auxiliary Thermal Cracking & Refinery Unit (South-East Wing)
  const stackPositions: Array<[number, number, number]> = [
    [355, -185, 118],
    [395, -135, 102],
    [365, 145, 96],
  ];
  const redStripeMat = new THREE.MeshStandardMaterial({ color: 0xcc2c22, roughness: 0.48, metalness: 0.12 });
  const whiteStripeMat = new THREE.MeshStandardMaterial({ color: 0xe6e8ec, roughness: 0.48, metalness: 0.08 });
  for (const [sx, sz, sh] of stackPositions) {
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 6.2, sh, 14), rustPipeMat);
    stack.position.set(sx, sh * 0.5, sz);
    stack.castShadow = true;
    plantGroup.add(stack);

    // High-visibility aviation red-white-red warning bands near top
    const bandTop = new THREE.Mesh(new THREE.CylinderGeometry(3.45, 3.72, 10, 14), redStripeMat);
    bandTop.position.set(sx, sh - 8, sz);
    plantGroup.add(bandTop);

    const bandMid = new THREE.Mesh(new THREE.CylinderGeometry(3.75, 4.02, 10, 14), whiteStripeMat);
    bandMid.position.set(sx, sh - 18, sz);
    plantGroup.add(bandMid);

    const bandBot = new THREE.Mesh(new THREE.CylinderGeometry(4.05, 4.32, 10, 14), redStripeMat);
    bandBot.position.set(sx, sh - 28, sz);
    plantGroup.add(bandBot);

    // Live gas flare flame at refinery stack tip
    const flare = new THREE.Mesh(new THREE.ConeGeometry(4.2, 14, 8), flareMat);
    flare.position.set(sx, sh + 6.5, sz);
    plantGroup.add(flare);
    flares.push(flare);
    dynamicSkipSet.add(flare);
  }

  // 4 Colossal Spherical Pressurized Gas / Coolant Storage Tanks
  const tankGeo = new THREE.SphereGeometry(20, 18, 14);
  const tankCoords: Array<[number, number]> = [
    [310, 225],
    [372, 225],
    [310, 288],
    [372, 288],
  ];
  for (const [kx, kz] of tankCoords) {
    const tank = new THREE.Mesh(tankGeo, tankWhiteMat);
    tank.position.set(kx, 24, kz);
    tank.castShadow = true;
    plantGroup.add(tank);

    for (let l = 0; l < 6; l++) {
      const la = (l / 6) * Math.PI * 2;
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 22, 6), darkSteelMat);
      strut.position.set(kx + Math.cos(la) * 16, 11, kz + Math.sin(la) * 16);
      plantGroup.add(strut);
    }
  }

  // Elevated Steel Pipe Racks connecting Reactor Domes -> Turbine Hall -> Cooling Towers
  for (let p = 0; p < 3; p++) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 460, 10), rustPipeMat);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(20, 14 + p * 4.5, -68 + p * 12);
    plantGroup.add(pipe);
  }

  // High-Voltage Switchyard & 14 Galvanized 4-Legged Steel Lattice Transmission Pylons marching toward Airbase!
  const galvanizedSteelMat = new THREE.MeshStandardMaterial({
    color: 0x9aa3ab,
    roughness: 0.42,
    metalness: 0.72,
  });
  const insulatorMat = new THREE.MeshStandardMaterial({
    color: 0xe6edf2,
    roughness: 0.25,
    metalness: 0.1,
  });
  const legStrutGeo = new THREE.CylinderGeometry(0.32, 0.55, 58, 5);
  const horizontalTieGeo = new THREE.BoxGeometry(5.6, 0.45, 5.6);
  const crossArmLowGeo = new THREE.BoxGeometry(27, 1.3, 1.4);
  const crossArmHighGeo = new THREE.BoxGeometry(20, 1.1, 1.2);
  const insulatorGeo = new THREE.CylinderGeometry(0.35, 0.35, 3.4, 6);

  const pylonGroup = new THREE.Group();
  root.add(pylonGroup);

  for (let i = 0; i < 14; i++) {
    const frac = i / 13;
    const px = THREE.MathUtils.lerp(POWER_PLANT_X + 430, -1480, frac);
    const pz = THREE.MathUtils.lerp(POWER_PLANT_Z + 90, -1120, frac);
    const py = getTerrainHeight(px, pz);
    if (py < 1) continue;
    const pylon = new THREE.Group();
    pylon.position.set(px, py - 1.5, pz);
    pylon.rotation.y = Math.atan2(-1480 - (POWER_PLANT_X + 430), -1120 - (POWER_PLANT_Z + 90));

    // 4 tapered corner lattice legs (open see-through silhouette instead of dark solid column!)
    const corners: Array<[number, number]> = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ];
    for (const [cx, cz] of corners) {
      const leg = new THREE.Mesh(legStrutGeo, galvanizedSteelMat);
      leg.position.set(cx * 3.2, 28, cz * 3.2);
      leg.rotation.z = cx * 0.088;
      leg.rotation.x = -cz * 0.088;
      pylon.add(leg);
    }

    // Horizontal truss collars along the lattice mast
    for (const [hy, sc] of [
      [14, 1.48],
      [28, 1.05],
      [42, 0.68],
      [54, 0.35],
    ]) {
      const tie = new THREE.Mesh(horizontalTieGeo, galvanizedSteelMat);
      tie.position.y = hy;
      tie.scale.set(sc, 1, sc);
      pylon.add(tie);
    }

    // Dual cantilevered steel cross-arms + hanging white ceramic insulators
    const armLow = new THREE.Mesh(crossArmLowGeo, galvanizedSteelMat);
    armLow.position.y = 37;
    pylon.add(armLow);

    const armHigh = new THREE.Mesh(crossArmHighGeo, galvanizedSteelMat);
    armHigh.position.y = 49;
    pylon.add(armHigh);

    for (const ix of [-12.5, 12.5]) {
      const ins = new THREE.Mesh(insulatorGeo, insulatorMat);
      ins.position.set(ix, 34.8, 0);
      pylon.add(ins);
    }
    for (const ix of [-9.2, 9.2]) {
      const ins = new THREE.Mesh(insulatorGeo, insulatorMat);
      ins.position.set(ix, 46.8, 0);
      pylon.add(ins);
    }

    pylonGroup.add(pylon);
  }

  // ===========================================================================
  // 2. VALKYRIE CONCRETE ARCH HYDROELECTRIC DAM (-5350, -4350) & ALPINE RESERVOIR
  // ===========================================================================
  const damGroup = new THREE.Group();
  damGroup.position.set(HYDRO_DAM_X, 0, HYDRO_DAM_Z);
  damGroup.rotation.y = Math.PI * 0.25; // Faces Southeast toward Power Plant valley!
  root.add(damGroup);

  // Curved Concrete Arch Dam Wall (720 m monumental Hoover-class span, 146 m tall, thick buttressed crest!)
  const archSegments = 18;
  const archRadius = 560;
  const archSpanRad = 1.28;
  for (let i = 0; i < archSegments; i++) {
    const t0 = (i / archSegments - 0.5) * archSpanRad;
    const t1 = ((i + 1) / archSegments - 0.5) * archSpanRad;
    const tm = (t0 + t1) * 0.5;
    const segLen = archRadius * (t1 - t0) * 1.09;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(segLen, 148, 34), damConcreteMat);
    wall.position.set(Math.sin(tm) * archRadius, 72, Math.cos(tm) * archRadius - archRadius);
    wall.rotation.y = tm;
    wall.castShadow = true;
    wall.receiveShadow = true;
    damGroup.add(wall);
  }

  // Hydro Powerhouse & Intake Penstocks at foot of the dam
  const hydroHouse = new THREE.Mesh(new THREE.BoxGeometry(240, 32, 56), hallSteelMat);
  hydroHouse.position.set(0, 22, 42);
  hydroHouse.castShadow = true;
  damGroup.add(hydroHouse);

  const penstockGeo = new THREE.CylinderGeometry(4.8, 4.8, 134, 10);
  for (let s = -4; s <= 4; s++) {
    const pen = new THREE.Mesh(penstockGeo, darkSteelMat);
    pen.position.set(s * 24, 70, 20);
    pen.rotation.x = 0.24;
    damGroup.add(pen);
  }

  // Concrete spillway sluice-gate piers & overhead dam crest floodlight standards
  for (let s = -4; s <= 4; s++) {
    const gatePier = new THREE.Mesh(new THREE.BoxGeometry(7.2, 16, 36), damConcreteMat);
    gatePier.position.set(s * 24, 148, 2);
    damGroup.add(gatePier);
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(2.5, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffc864 }),
    );
    lamp.position.set(s * 24, 158, 10);
    damGroup.add(lamp);
  }

  // Animated roaring white waterfall spillway cascades & dark recessed steel radial tainter gates!
  for (let g = -3; g <= 3; g++) {
    const tainterGate = new THREE.Mesh(new THREE.BoxGeometry(20, 18, 8), darkSteelMat);
    tainterGate.position.set(g * 24, 144, 6);
    damGroup.add(tainterGate);
  }
  // Illuminated hydro powerhouse turbine hall windows & switchyard gantry on downstream apron
  const turbineGlowStrip = new THREE.Mesh(new THREE.BoxGeometry(240, 10, 3), nightWindowMat);
  turbineGlowStrip.position.set(0, 32, 82);
  damGroup.add(turbineGlowStrip);
  for (const px of [-145, 145]) {
    const pylon = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 3.8, 48, 4), darkSteelMat);
    pylon.position.set(px, 48, 72);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(22, 1.4, 1.4), darkSteelMat);
    arm.position.set(px, 66, 72);
    damGroup.add(pylon, arm);
  }

  const spillGeo = new THREE.PlaneGeometry(184, 132, 8, 10);
  const spillMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSunColor: { value: palette.sunColor.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform vec3 uSunColor;
      varying vec2 vUv;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i+vec2(1.,0.)), u.x), mix(h2(i+vec2(0.,1.)), h2(i+vec2(1.,1.)), u.x), u.y);
      }
      void main() {
        // 7 vertical roaring spillway water chutes between the concrete sluice piers!
        float chuteWave = abs(sin(vUv.x * 21.991));
        float chuteMask = smoothstep(0.18, 0.55, chuteWave);
        vec2 flow = vec2(vUv.x * 28.0, vUv.y * 12.0 + uTime * 3.8);
        float s1 = vn(flow);
        float s2 = vn(flow * 2.4 + vec2(1.7, uTime * 5.2));
        float streaks = smoothstep(0.25, 0.85, s1 * 0.55 + s2 * 0.45);
        float edge = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
        float plunge = smoothstep(0.0, 0.22, vUv.y);
        float alpha = edge * clamp(chuteMask * (0.58 + 0.42 * streaks) + (1.0 - plunge) * 0.65, 0.0, 0.94);
        vec3 waterCol = mix(vec3(0.45, 0.72, 0.82), vec3(0.95, 0.98, 1.0), streaks * 0.75 + (1.0 - plunge) * 0.35);
        gl_FragColor = vec4(waterCol * (0.65 + 0.35 * uSunColor), alpha);
      }
    `,
  });
  const spillway = new THREE.Mesh(spillGeo, spillMat);
  spillway.position.set(0, 78, 28);
  spillway.rotation.x = -0.15;
  spillway.renderOrder = 4;
  damGroup.add(spillway);
  dynamicSkipSet.add(spillway);

  const damMist = new THREE.Mesh(new THREE.CylinderGeometry(118, 72, 165, 14, 8, true), waterfallSteamMat);
  damMist.position.set(0, 68, 56);
  damMist.renderOrder = 6;
  damGroup.add(damMist);
  dynamicSkipSet.add(damMist);

  // Hyper-Realistic 5-Octave Domain-Warped fBm Fresnel Alpine River & Reservoir Water Shader (ZERO polka-dots!)
  const createAlpineWaterMat = (isRiver: boolean) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: palette.sunDir.clone() },
        uSunColor: { value: palette.sunColor.clone() },
        uSkyColor: { value: palette.waterSky.clone() },
        uDeepColor: { value: new THREE.Color(0x093445) },
        uShallowColor: { value: new THREE.Color(0x166a7a) },
        uIsRiver: { value: isRiver ? 1.0 : 0.0 },
      },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform float uIsRiver;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        float h2(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float vn(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(h2(i), h2(i + vec2(1.0, 0.0)), u.x),
            mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbmWater(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            s += a * vn(p);
            p = m * p * 2.07 + vec2(1.7, 9.2);
            a *= 0.5;
          }
          return s;
        }
        float distributionGGX(float ndh, float roughness) {
          float a = roughness * roughness;
          float a2 = a * a;
          float denom = ndh * ndh * (a2 - 1.0) + 1.0;
          return a2 / max(0.0001, 3.14159265 * denom * denom);
        }
        void main() {
          // Multi-scale wind-driven capillary ripples & river-flow streaks (glacial Swiss Alps hydro lake!)
          vec2 baseP = uIsRiver > 0.5
            ? vec2(vUv.x * 42.0, vUv.y * 26.0 - uTime * 2.4)
            : vWorldPos.xz * 0.036 + vec2(uTime * 0.14, -uTime * 0.10);
          vec2 warp = vec2(fbmWater(baseP * 0.65), fbmWater(baseP * 0.65 + vec2(5.2, 1.3)));
          float hC = fbmWater(baseP + warp * 1.35);
          float hX = fbmWater(baseP + warp * 1.35 + vec2(0.16, 0.0));
          float hZ = fbmWater(baseP + warp * 1.35 + vec2(0.0, 0.16));
          float fineRip = vn(baseP * 5.6 - vec2(uTime * 0.45, uTime * 3.6));
          float microRip = vn(baseP * 14.0 + vec2(uTime * 0.8, -uTime * 1.1));

          vec3 N = normalize(vec3(
            (hC - hX) * 1.85 + (fineRip - 0.5) * 0.16,
            1.0,
            (hC - hZ) * 1.85 + (microRip - 0.5) * 0.16
          ));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);
          vec3 H = normalize(L + V);
          vec3 R = reflect(-V, N);

          // Calibrated Schlick Fresnel + deep sapphire-alpine sky reflection (zero milky washout!)
          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float fres = clamp(0.02 + 0.98 * pow(1.0 - ndv, 4.6), 0.02, 0.46);
          vec3 skyRefl = mix(uSkyColor * 0.52, uSkyColor * 0.90, clamp(R.y * 1.6, 0.0, 1.0));

          // Dual-lobe GGX sun-path glitter across glacial turquoise water facets
          float ndh = max(dot(N, H), 0.0);
          float ggxSharp = min(distributionGGX(ndh, 0.032) * 0.042, 4.2);
          float ggxBroad = min(distributionGGX(ndh, 0.13) * 0.068, 0.65);

          // Physically lit alpine lake body (deep slate-teal modulated by sun elevation & color so dusk/night look authentic!)
          float radial = length(vUv - vec2(0.5)) * 2.0;
          float shoreShallow = uIsRiver > 0.5
            ? (1.0 - smoothstep(0.06, 0.34, min(vUv.x, 1.0 - vUv.x)))
            : smoothstep(0.56, 0.94, radial);
          float sunElevLight = clamp(L.y * 2.2, 0.12, 1.0);
          float sunLum = dot(uSunColor, vec3(0.299, 0.587, 0.114));
          vec3 lightTint = mix(vec3(sunLum), uSunColor, 0.42) * (0.28 + 0.72 * sunElevLight);
          vec3 deepAlpine = vec3(0.004, 0.028, 0.056);
          vec3 glacialTurq = vec3(0.012, 0.105, 0.132);
          vec3 baseCol = mix(deepAlpine, glacialTurq, clamp(shoreShallow * 0.62 + hC * 0.32, 0.0, 1.0)) * lightTint;
          baseCol *= mix(0.68, 1.18, smoothstep(0.20, 0.82, hC));
          float fresStrong = clamp(fres * 1.25 + 0.08, 0.08, 0.68);
          vec3 col = mix(baseCol, skyRefl * (0.55 + 0.45 * sunElevLight), fresStrong) + uSunColor * (ggxSharp + ggxBroad) * max(dot(N, L), 0.12);

          float alpha = 0.96;
          if (uIsRiver > 0.5) {
            float bankDist = min(vUv.x, 1.0 - vUv.x);
            float bankFeather = smoothstep(0.0, 0.20, bankDist);
            float endFeather = smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
            // Organic streaky spillway turbulence & aerated whitewater plunge-pool foam!
            float plungeZone = smoothstep(0.28, 0.0, vUv.y);
            float foamRibbon = smoothstep(0.56, 0.84, hC * 0.68 + fineRip * 0.32) * (0.18 + 0.82 * plungeZone);
            float bankSurf = (1.0 - smoothstep(0.04, 0.14, bankDist)) * smoothstep(0.45, 0.75, fineRip) * 0.45;
            float foam = clamp(plungeZone * smoothstep(0.28, 0.70, hC) * 0.92 + foamRibbon * 0.66 + bankSurf, 0.0, 0.94);
            vec3 foamCol = mix(uSkyColor * 0.55, vec3(0.92, 0.96, 1.0), 0.55) * lightTint;
            col = mix(col, foamCol, foam);
            alpha = bankFeather * endFeather * (0.94 + 0.06 * foam);
          } else {
            // Subtle shoreline foam lap tinted by ambient sky/sun color
            float lakeShoreFoam = smoothstep(0.86, 0.96, radial) * smoothstep(0.46, 0.80, fineRip) * 0.32;
            col = mix(col, mix(uSkyColor * 0.6, vec3(0.85, 0.90, 0.94), 0.45) * lightTint, lakeShoreFoam);
            alpha = smoothstep(1.0, 0.84, radial) * 0.96;
          }
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

  const tailraceWaterMat = createAlpineWaterMat(true);
  const tailraceRiver = new THREE.Mesh(new THREE.PlaneGeometry(320, 1240, 8, 16), tailraceWaterMat);
  tailraceRiver.rotation.x = -Math.PI / 2;
  tailraceRiver.position.set(0, 17.5, 640);
  tailraceRiver.renderOrder = 3;
  damGroup.add(tailraceRiver);
  dynamicSkipSet.add(tailraceRiver);

  // Elevated Deep Alpine Reservoir Water Plane seated cleanly inside the carved valley basin behind Valkyrie Dam
  const reservoirWaterMat = createAlpineWaterMat(false);
  const reservoirMesh = new THREE.Mesh(new THREE.CircleGeometry(1180, 40), reservoirWaterMat);
  reservoirMesh.rotation.x = -Math.PI / 2;
  reservoirMesh.position.set(-6680, HYDRO_RESERVOIR_Y - 3.5, -5580);
  reservoirMesh.renderOrder = 3;
  root.add(reservoirMesh);

  // ===========================================================================
  // 2B. CALDERA VOLCANO ISLAND (-14,800, +28,500) — MOLTEN LAVA CRATER & ASH PLUME!
  // ===========================================================================
  const lavaMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      varying vec2 vUv;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i+vec2(1.,0.)), u.x), mix(h2(i+vec2(0.,1.)), h2(i+vec2(1.,1.)), u.x), u.y);
      }
      void main() {
        float r = length(vUv - vec2(0.5)) * 2.0;
        if (r > 1.0) discard;
        vec2 p = (vUv - vec2(0.5)) * 12.0;
        float n1 = vn(p + vec2(uTime * 0.15, -uTime * 0.11));
        float n2 = vn(p * 2.3 - vec2(uTime * 0.22, uTime * 0.18));
        float crack = smoothstep(0.36, 0.72, n1 * 0.6 + n2 * 0.4);
        float pulse = 0.85 + 0.15 * sin(uTime * 1.9 + n1 * 4.0);
        vec3 crust = vec3(0.07, 0.04, 0.03);
        vec3 magma = mix(vec3(1.15, 0.22, 0.02), vec3(2.4, 1.35, 0.28), crack) * pulse;
        vec3 col = mix(crust, magma, smoothstep(0.28, 0.75, crack) * (1.0 - r * 0.45));
        gl_FragColor = vec4(col, smoothstep(1.0, 0.72, r));
      }
    `,
    transparent: true,
  });
  const calderaLavaLake = new THREE.Mesh(new THREE.CircleGeometry(460, 32), lavaMat);
  calderaLavaLake.rotation.x = -Math.PI / 2;
  calderaLavaLake.position.set(-14800, 915, 28500);
  root.add(calderaLavaLake);

  const volcanicPlumeMat = createCoolingSteamMaterial(palette, 0.78);
  volcanicPlumeMat.uniforms.uLitColor.value.setRGB(0.68, 0.64, 0.60);
  volcanicPlumeMat.uniforms.uBaseColor.value.setRGB(0.28, 0.25, 0.24);
  const volcanicPlume = new THREE.Mesh(new THREE.CylinderGeometry(520, 175, 1180, 16, 12, true), volcanicPlumeMat);
  volcanicPlume.position.set(-14800, 1460, 28500);
  volcanicPlume.renderOrder = 6;
  root.add(volcanicPlume);

  // ===========================================================================
  // 3. IRONWOOD GRAND CANYON STEEL ARCH HIGHWAY BRIDGE (6400, -2450) — FLY UNDER!
  // ===========================================================================
  const bridgeGroup = new THREE.Group();
  const canyonZ = getCanyonCenterZ(CANYON_BRIDGE_X);
  const canyonSpan = 720;
  const deckY = 178;
  bridgeGroup.position.set(CANYON_BRIDGE_X, 0, canyonZ);
  // Orient perpendicular across the twisting river gorge
  const dzDx = (getCanyonCenterZ(CANYON_BRIDGE_X + 60) - getCanyonCenterZ(CANYON_BRIDGE_X - 60)) / 120;
  bridgeGroup.rotation.y = Math.atan(dzDx);
  root.add(bridgeGroup);

  const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(26, 6.5, canyonSpan), apronMat);
  deckMesh.position.set(0, deckY, 0);
  deckMesh.castShadow = true;
  bridgeGroup.add(deckMesh);

  // Double-yellow highway centerline & twin steel crash guardrails along the canyon bridge deck
  const roadStripeMat = new THREE.MeshBasicMaterial({ color: 0xeab308 });
  const roadCenter = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, canyonSpan - 12), roadStripeMat);
  roadCenter.position.set(0, deckY + 3.4, 0);
  bridgeGroup.add(roadCenter);
  for (const side of [-12.2, 12.2]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.6, canyonSpan), darkSteelMat);
    rail.position.set(side, deckY + 4.4, 0);
    bridgeGroup.add(rail);
  }

  // Massive stepped reinforced concrete cliff abutment piers anchoring both bridge ends solidly into canyon walls!
  for (const endSign of [-1, 1]) {
    const abutZ = endSign * (canyonSpan * 0.47);
    const abutment = new THREE.Mesh(new THREE.BoxGeometry(34, 185, 48), damConcreteMat);
    abutment.position.set(0, deckY - 94, abutZ);
    abutment.castShadow = true;
    abutment.receiveShadow = true;
    bridgeGroup.add(abutment);
  }

  // Twin graceful parabolic steel truss arch ribs underneath the roadway (massive 145m clearance above river!)
  const archRibPoints: THREE.Vector3[] = [];
  for (let i = 0; i <= 20; i++) {
    const u = (i / 20) * 2 - 1; // -1..1
    const z = u * (canyonSpan * 0.46);
    const y = deckY - 12 - (1 - u * u) * 0 + (1 - u * u) * 86 - 86;
    archRibPoints.push(new THREE.Vector3(0, y, z));
  }
  const archCurve = new THREE.CatmullRomCurve3(archRibPoints);
  const archTubeGeo = new THREE.TubeGeometry(archCurve, 28, 3.4, 8, false);
  for (const side of [-10, 10]) {
    const rib = new THREE.Mesh(archTubeGeo, rustPipeMat);
    rib.position.x = side;
    bridgeGroup.add(rib);
  }
  // Vertical spandrel columns connecting arch ribs up to roadway deck
  for (let i = -8; i <= 8; i++) {
    const u = i / 9;
    const z = u * (canyonSpan * 0.44);
    const archY = deckY - 12 - u * u * 86;
    const colH = Math.max(4, deckY - archY);
    for (const side of [-10, 10]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(2.2, colH, 2.2), darkSteelMat);
      col.position.set(side, archY + colH * 0.5, z);
      bridgeGroup.add(col);
    }
  }
  // Bridge aviation beacon lights
  for (const endZ of [-canyonSpan * 0.45, 0, canyonSpan * 0.45]) {
    const bb = new THREE.Mesh(beaconGeo, beaconMat);
    bb.position.set(0, deckY + 12, endZ);
    bridgeGroup.add(bb);
    beacons.push(bb);
    dynamicSkipSet.add(bb);
  }

  // Batch ~450 static power plant, pylon, hydro dam, and canyon bridge meshes down to ~18 draw calls!
  const skipDynamic = (obj: THREE.Object3D) => dynamicSkipSet.has(obj);
  mergeStaticSubtree(plantGroup, { shouldSkip: skipDynamic, freezeMatrices: true });
  mergeStaticSubtree(pylonGroup, { freezeMatrices: true });
  mergeStaticSubtree(damGroup, { shouldSkip: skipDynamic, freezeMatrices: true });
  mergeStaticSubtree(bridgeGroup, { shouldSkip: skipDynamic, freezeMatrices: true });

  const applyAtmosphere = (preset: AtmospherePreset) => {
    const p = ATMOSPHERE_PRESETS[preset];
    const steamScale = preset === 'night' ? 0.42 : preset === 'twilight' ? 0.72 : 1.0;
    steamMat.uniforms.uSunDir.value.copy(p.sunDir);
    steamMat.uniforms.uLitColor.value.copy(p.cloudLit).multiplyScalar(steamScale);
    steamMat.uniforms.uBaseColor.value.copy(p.cloudBase).multiplyScalar(steamScale);
    waterfallSteamMat.uniforms.uSunDir.value.copy(p.sunDir);
    waterfallSteamMat.uniforms.uLitColor.value.copy(p.cloudLit).multiplyScalar(steamScale);
    waterfallSteamMat.uniforms.uBaseColor.value.copy(p.cloudBase).multiplyScalar(steamScale);
    volcanicPlumeMat.uniforms.uSunDir.value.copy(p.sunDir);
    volcanicPlumeMat.uniforms.uLitColor.value.copy(p.cloudLit).multiplyScalar(0.68 * steamScale);
    volcanicPlumeMat.uniforms.uBaseColor.value.copy(p.cloudBase).multiplyScalar(0.52 * steamScale);
    spillMat.uniforms.uSunColor.value.copy(p.sunColor).multiplyScalar(preset === 'night' ? 0.35 : 1.0);
    nightWindowMat.emissiveIntensity = p.cityIntensity > 0.25 ? 1.6 + p.cityIntensity * 0.85 : 0.14;
    for (const wMat of [tailraceWaterMat, reservoirWaterMat]) {
      wMat.uniforms.uSunDir.value.copy(p.sunDir);
      wMat.uniforms.uSunColor.value.copy(p.sunColor).multiplyScalar(preset === 'night' ? 0.32 : 1.0);
      wMat.uniforms.uSkyColor.value.copy(p.waterSky);
      wMat.uniforms.uDeepColor.value.setHex(
        preset === 'night' ? 0x030b14 : preset === 'twilight' ? 0x071a2b : preset === 'dawn' ? 0x102e42 : preset === 'cordium' ? 0x1a3444 : 0x0c3d4d,
      );
      wMat.uniforms.uShallowColor.value.setHex(
        preset === 'night' ? 0x061924 : preset === 'twilight' ? 0x0f3447 : preset === 'dawn' ? 0x184858 : preset === 'cordium' ? 0x264856 : 0x164e5e,
      );
    }
  };

  let cullTick = 0;
  const update = (time: number, playerPos: THREE.Vector3) => {
    // Sector-level distance culling so landmarks hidden by horizon haze cost 0 draw calls!
    if ((cullTick++ & 7) === 0) {
      const dPlant = Math.hypot(playerPos.x - POWER_PLANT_X, playerPos.z - POWER_PLANT_Z);
      const dDam = Math.hypot(playerPos.x - HYDRO_DAM_X, playerPos.z - HYDRO_DAM_Z);
      const dBridge = Math.hypot(playerPos.x - CANYON_BRIDGE_X, playerPos.z - canyonZ);
      const dVolcano = Math.hypot(playerPos.x + 14800, playerPos.z - 28500);
      plantGroup.visible = dPlant < 24000;
      pylonGroup.visible = dPlant < 15000;
      damGroup.visible = dDam < 22000;
      reservoirMesh.visible = dDam < 24000;
      bridgeGroup.visible = dBridge < 20000;
      calderaLavaLake.visible = dVolcano < 34000;
      volcanicPlume.visible = dVolcano < 42000;
    }

    steamMat.uniforms.uTime.value = time;
    waterfallSteamMat.uniforms.uTime.value = time * 1.45;
    volcanicPlumeMat.uniforms.uTime.value = time * 0.65;
    spillMat.uniforms.uTime.value = time;
    tailraceWaterMat.uniforms.uTime.value = time;
    reservoirWaterMat.uniforms.uTime.value = time;
    lavaMat.uniforms.uTime.value = time;

    for (let i = 0; i < beacons.length; i++) {
      beacons[i].visible = ((time + i * 0.19) % 1.6) < 0.75;
    }
    if (plantGroup.visible) {
      for (let i = 0; i < flares.length; i++) {
        const flicker = 0.85 + 0.35 * Math.sin(time * 13.0 + i * 2.1);
        flares[i].scale.set(0.9 + 0.15 * flicker, flicker, 0.9 + 0.15 * flicker);
      }
    }
  };

  return {
    root,
    applyAtmosphere,
    update,
  };
}
