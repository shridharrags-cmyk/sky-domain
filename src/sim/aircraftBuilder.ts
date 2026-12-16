import * as THREE from 'three';
import { createFighterLiveryTextures, createTurbineGlowTexture } from './textures';
import {
  createAfterburnerMaterial,
  createLexVortexMaterial,
  createVaporConeMaterial,
} from './shaders';
import type { AircraftId, ControlSurfaces, EnemyArchetype } from './types';
import { mergeStaticSubtree } from './geometryOptimizer';

let cachedVaporGeo: THREE.BufferGeometry | null = null;
function getSharedVaporConeGeo(): THREE.BufferGeometry {
  if (!cachedVaporGeo) {
    cachedVaporGeo = new THREE.CylinderGeometry(1.05, 4.35, 3.55, 36, 8, true);
    cachedVaporGeo.rotateX(-Math.PI / 2);
    cachedVaporGeo.userData.sharedCache = true;
  }
  return cachedVaporGeo;
}

export interface PlayerAircraftRig {
  root: THREE.Group;
  aileronLeft: THREE.Object3D;
  aileronRight: THREE.Object3D;
  elevatorLeft: THREE.Object3D;
  elevatorRight: THREE.Object3D;
  canardLeft: THREE.Object3D;
  canardRight: THREE.Object3D;
  rudderLeft: THREE.Object3D;
  rudderRight: THREE.Object3D;
  airbrakePivot: THREE.Object3D;
  gearGroup: THREE.Group;
  contactShadow: THREE.Mesh;
  pylonMissiles: THREE.Object3D[];
  afterburnerLeft: THREE.Object3D;
  afterburnerRight: THREE.Object3D;
  afterburnerMat: THREE.ShaderMaterial;
  burnerCoreMats: THREE.MeshBasicMaterial[];
  vaporCone: THREE.Mesh;
  vaporConeMat: THREE.ShaderMaterial;
  muzzleFlash: THREE.Mesh;
  muzzleLight: THREE.PointLight;
  afterburnerLight: THREE.PointLight;
  strobeLight: THREE.Mesh;
  wingtipLeftPos: THREE.Object3D;
  wingtipRightPos: THREE.Object3D;
  lexLeftPos: THREE.Object3D;
  lexRightPos: THREE.Object3D;
  attachGlb: (
    glbScene: THREE.Group,
    parts: Record<string, THREE.Object3D>,
    gearObjects?: THREE.Object3D[],
    layout?: {
      yOffset?: number;
      nozzleOffsets?: [number, number, number];
      nozzlePositions?: Array<[number, number, number]>;
      nozzleScale?: number;
      hasAfterburner?: boolean;
      wingtipOffsets?: [number, number, number];
      pylonOffsets?: Array<[number, number, number]>;
      hideExternalPylons?: boolean;
      strobeOffset?: [number, number, number];
      vaporScale?: [number, number, number];
      addFlankerNozzleShrouds?: boolean;
      addRecessedTurbineGlow?: boolean;
      gearClosedObjects?: THREE.Object3D[];
    },
  ) => void;
  updateControls: (
    surfaces: ControlSurfaces,
    afterburner: number,
    mach: number,
    time: number,
    aglM: number,
    aoaDeg?: number,
    dynamicPressureKpa?: number,
    altitudeM?: number,
    sunColor?: THREE.Color,
  ) => void;
}

export interface HostileAircraftRig {
  root: THREE.Group;
  afterburnerMat: THREE.ShaderMaterial;
  afterburnerMeshes: THREE.Mesh[];
  bodyMaterials: THREE.MeshStandardMaterial[];
  attachGlb: (glbScene: THREE.Group, glbMaterials: THREE.MeshStandardMaterial[]) => void;
}

/**
 * Helper: builds a smooth lofted fuselage BufferGeometry from elliptical cross-section stations.
 * Aircraft strictly oriented: -Z nose, +Y up, ±X wingspan.
 */
function buildLoftedFuselage(
  stations: Array<{ z: number; rx: number; ry: number; yOff: number; topFlat?: number }>,
  radialSegs = 20,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < stations.length; s++) {
    const st = stations[s];
    const v = s / (stations.length - 1);
    for (let r = 0; r <= radialSegs; r++) {
      const u = r / radialSegs;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const x = cosT * st.rx;
      let y = sinT * st.ry + st.yOff;
      if (st.topFlat && sinT > 0) {
        y = st.yOff + sinT * st.ry * st.topFlat;
      }
      positions.push(x, y, st.z);
      uvs.push(u * 2.0, v * 3.0);
    }
  }

  const stride = radialSegs + 1;
  for (let s = 0; s < stations.length - 1; s++) {
    for (let r = 0; r < radialSegs; r++) {
      const a = s * stride + r;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper: creates an extruded beveled airfoil wing or fin shape cleanly oriented in XZ plane.
 */
function createAirfoilPlate(
  pointsXZ: Array<[number, number]>,
  thickness: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pointsXZ[0][0], pointsXZ[0][1]);
  for (let i = 1; i < pointsXZ.length; i++) {
    shape.lineTo(pointsXZ[i][0], pointsXZ[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.35,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  // ExtrudeGeometry builds in XY (+Z depth). Rotate +90° X so X stays X, shape Y -> +Z, depth -> -Y.
  geo.rotateX(Math.PI / 2);
  geo.translate(0, thickness * 0.5, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper: builds an underwing R-73 / AIM-9X short-range IR air-to-air missile.
 */
function buildPylonMissile(
  bodyMat: THREE.Material,
  finMat: THREE.Material,
  seekerMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 2.75, 10), bodyMat);
  body.rotation.x = Math.PI / 2;
  g.add(body);

  const seeker = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), seekerMat);
  seeker.position.z = -1.38;
  g.add(seeker);

  // Cruciform forward & aft control fins
  for (const fz of [-0.95, 1.05]) {
    const finH = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.025, 0.34), finMat);
    finH.position.z = fz;
    const finV = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.54, 0.34), finMat);
    finV.position.z = fz;
    g.add(finH, finV);
  }
  return g;
}

/**
 * Helper: builds a detailed Project Wingman Ref 3 twin-engine exhaust nozzle with:
 * - Outer tapered dark titanium shroud
 * - Segmented vectoring petals
 * - Recessed glowing orange/amber turbine flameholder rings & radial burner spokes!
 */
function buildDetailedExhaustNozzle(
  nozzleMat: THREE.Material,
  petalMat: THREE.Material,
  burnerCoreMat: THREE.MeshBasicMaterial,
  scale = 1.0,
): THREE.Group {
  const g = new THREE.Group();

  // Outer converging metallic nozzle shroud
  const shroud = new THREE.Mesh(
    new THREE.CylinderGeometry(0.76 * scale, 0.90 * scale, 2.15 * scale, 18, 1, true),
    nozzleMat,
  );
  shroud.rotation.x = Math.PI / 2;
  g.add(shroud);

  // Dark inner duct lining
  const innerDuct = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68 * scale, 0.74 * scale, 2.0 * scale, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x120806, side: THREE.BackSide }),
  );
  innerDuct.rotation.x = Math.PI / 2;
  g.add(innerDuct);

  // Segmented vectoring nozzle petals (12 crisp ribs catching sunset rim light like Ref 3)
  const petalGeo = new THREE.BoxGeometry(0.11 * scale, 0.08 * scale, 1.45 * scale);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r = 0.79 * scale;
    const petal = new THREE.Mesh(petalGeo, petalMat);
    petal.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.28 * scale);
    petal.rotation.z = a;
    g.add(petal);
  }

  // Glowing inner turbine afterburner flameholder ring & hot center cone (Ref 3 orange glow!)
  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.46 * scale, 0.065 * scale, 8, 18),
    burnerCoreMat,
  );
  outerRing.position.z = 0.55 * scale;
  g.add(outerRing);

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.24 * scale, 0.055 * scale, 8, 16),
    burnerCoreMat,
  );
  innerRing.position.z = 0.45 * scale;
  g.add(innerRing);

  const hotCore = new THREE.Mesh(
    new THREE.CircleGeometry(0.56 * scale, 16),
    burnerCoreMat,
  );
  hotCore.position.z = 0.22 * scale;
  g.add(hotCore);

  // Radial flameholder spokes across the glowing ring
  const spokeGeo = new THREE.BoxGeometry(0.92 * scale, 0.045 * scale, 0.04 * scale);
  const spokeMat = new THREE.MeshBasicMaterial({ color: 0x26120c });
  for (let s = 0; s < 3; s++) {
    const spoke = new THREE.Mesh(spokeGeo, spokeMat);
    spoke.position.z = 0.58 * scale;
    spoke.rotation.z = (s * Math.PI) / 3;
    g.add(spoke);
  }

  return g;
}

/**
 * Builds the Hero Indian Air Force Sukhoi Su-30MKI (Flanker-H) with:
 * - Sculpted lofted fuselage, LERX strakes, twin AL-31FP nacelles, detailed orange-glow turbine nozzles
 * - Gold-tinted reflective tandem bubble canopy
 * - Hinged animated canards, ailerons, all-moving stabilators, twin rudders, dorsal airbrake, retractable tricycle gear
 * - 4 launchable underwing R-73 IR missiles, glowing green night slime lights, nav lights, dorsal strobe
 * - Turbulent GLSL afterburner plasma + Prandtl-Glauert Mach vapor cone + gun muzzle flash
 */
export function buildSu30MKI(
  maxAnisotropy: number,
  shadowTex: THREE.CanvasTexture,
  isSoftwareGl: boolean,
  hideFallbackUntilGlb = false,
  includePointLights = true,
): PlayerAircraftRig {
  const root = new THREE.Group();
  const tex = createFighterLiveryTextures('su30mki', maxAnisotropy);

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.map,
    normalMap: tex.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: tex.roughnessMap,
    roughness: 0.42,
    metalness: 0.52,
  });

  const darkCompositeMat = new THREE.MeshStandardMaterial({
    color: 0x262e39,
    normalMap: tex.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.48,
    metalness: 0.46,
  });

  // Deep blackened oxidized gunmetal-titanium Saturn AL-31FP exhaust shrouds (calibrated MeshStandardMaterial -> faster PBR shader!)
  const nozzleMetalMat = new THREE.MeshStandardMaterial({
    color: 0x161a22,
    roughness: 0.36,
    metalness: 0.88,
    envMapIntensity: 0.85,
    side: THREE.DoubleSide,
  });

  const nozzlePetalMat = new THREE.MeshStandardMaterial({
    color: 0x1f242e,
    roughness: 0.40,
    metalness: 0.86,
    envMapIntensity: 0.78,
  });

  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x8f6b24,
    emissive: 0x241705,
    emissiveIntensity: 0.28,
    metalness: 0.32,
    roughness: 0.08,
    transparent: true,
    opacity: 0.76,
    envMapIntensity: 1.55,
  });

  const slimeMat = new THREE.MeshBasicMaterial({ color: 0x4dff9b });
  const redNavMat = new THREE.MeshBasicMaterial({ color: 0xff2b3a });
  const greenNavMat = new THREE.MeshBasicMaterial({ color: 0x22ff77 });
  const strobeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mslBodyMat = new THREE.MeshStandardMaterial({ color: 0xe6ecf5, roughness: 0.35, metalness: 0.35 });
  const mslFinMat = new THREE.MeshStandardMaterial({ color: 0x2d3440, roughness: 0.5, metalness: 0.6 });
  const mslSeekerMat = new THREE.MeshStandardMaterial({ color: 0x11151d, roughness: 0.15, metalness: 0.85 });

  // 1. Sculpted Lofted Forward/Center Fuselage (-Z nose at -11.4m to tail stinger +10.2m)
  const fuselageGeo = buildLoftedFuselage([
    { z: -11.4, rx: 0.02, ry: 0.02, yOff: -0.05 },
    { z: -9.8, rx: 0.44, ry: 0.40, yOff: -0.04 },
    { z: -7.5, rx: 0.78, ry: 0.68, yOff: 0.02 },
    { z: -4.8, rx: 1.05, ry: 0.88, yOff: 0.16 },
    { z: -1.8, rx: 1.52, ry: 0.92, yOff: 0.18 },
    { z: 2.2, rx: 1.66, ry: 0.84, yOff: 0.12 },
    { z: 6.2, rx: 1.28, ry: 0.62, yOff: 0.04 },
    { z: 8.6, rx: 0.42, ry: 0.34, yOff: 0.02 },
    { z: 10.6, rx: 0.12, ry: 0.14, yOff: 0.02 }, // iconic Flanker tailboom radar stinger
  ]);
  const fuselage = new THREE.Mesh(fuselageGeo, hullMat);
  fuselage.castShadow = !isSoftwareGl;
  fuselage.receiveShadow = !isSoftwareGl;
  root.add(fuselage);

  // Dark radar-absorbent nose cone cap + pitot probe
  const radome = new THREE.Mesh(new THREE.ConeGeometry(0.47, 2.2, 16), darkCompositeMat);
  radome.rotation.x = -Math.PI / 2;
  radome.position.set(0, -0.03, -10.45);
  root.add(radome);

  const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.03, 1.35, 6), nozzleMetalMat);
  pitot.rotation.x = Math.PI / 2;
  pitot.position.set(0, -0.03, -12.1);
  root.add(pitot);

  // IRST OLS-30 optical sensor ball offset right of windshield
  const irst = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), mslSeekerMat);
  irst.position.set(0.24, 0.76, -6.55);
  root.add(irst);

  // 2. Tandem Gold-Tinted Bubble Canopy + Spine Fairing
  const canopyGeo = buildLoftedFuselage([
    { z: -6.7, rx: 0.06, ry: 0.05, yOff: 0.66 },
    { z: -5.6, rx: 0.56, ry: 0.52, yOff: 0.86 },
    { z: -3.9, rx: 0.64, ry: 0.60, yOff: 0.98 },
    { z: -2.1, rx: 0.56, ry: 0.50, yOff: 0.92 },
    { z: -0.7, rx: 0.34, ry: 0.25, yOff: 0.82 },
  ], 16);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  root.add(canopy);

  // Canopy bow frames
  for (const bz of [-5.2, -3.5]) {
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.045, 8, 16, Math.PI), darkCompositeMat);
    bow.position.set(0, 0.85, bz);
    root.add(bow);
  }

  // 3. Blended LERX (Leading-Edge Root Extensions) & Swept Delta Main Wings
  const buildWingSide = (side: -1 | 1) => {
    const lerx = createAirfoilPlate(
      [
        [side * 0.72, -5.8],
        [side * 1.45, -2.9],
        [side * 2.05, -0.4],
        [side * 0.9, -0.2],
      ],
      0.24,
    );
    const lerxMesh = new THREE.Mesh(lerx, hullMat);
    lerxMesh.position.y = 0.08;
    root.add(lerxMesh);

    const wing = createAirfoilPlate(
      [
        [side * 1.45, -1.6],
        [side * 7.35, 3.1],
        [side * 7.35, 4.45],
        [side * 1.55, 3.55],
      ],
      0.22,
    );
    const wingMesh = new THREE.Mesh(wing, hullMat);
    wingMesh.position.y = 0.02;
    wingMesh.castShadow = !isSoftwareGl;
    wingMesh.receiveShadow = !isSoftwareGl;
    root.add(wingMesh);

    // Subtle IAF wing roundel decal on upper wing surface
    const rGroup = new THREE.Group();
    rGroup.position.set(side * 4.55, 0.22, 2.35);
    rGroup.rotation.x = -Math.PI / 2;
    const outerR = new THREE.Mesh(
      new THREE.CircleGeometry(0.56, 18),
      new THREE.MeshBasicMaterial({ color: 0xd97324 }),
    );
    const midR = new THREE.Mesh(
      new THREE.CircleGeometry(0.36, 18),
      new THREE.MeshBasicMaterial({ color: 0xe6edf5 }),
    );
    midR.position.z = 0.005;
    const innerR = new THREE.Mesh(
      new THREE.CircleGeometry(0.18, 18),
      new THREE.MeshBasicMaterial({ color: 0x1e8749 }),
    );
    innerR.position.z = 0.01;
    rGroup.add(outerR, midR, innerR);
    root.add(rGroup);

    // Wingtip Sorbtsiya ECM pod + nav light
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.55, 10), darkCompositeMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(side * 7.42, 0.08, 3.75);
    root.add(pod);

    const nav = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 8, 8),
      side < 0 ? redNavMat : greenNavMat,
    );
    nav.position.set(side * 7.48, 0.14, 3.25);
    root.add(nav);

    // Wingtip slime light strip
    const slime = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.95), slimeMat);
    slime.position.set(side * 7.25, 0.21, 3.8);
    root.add(slime);
  };
  buildWingSide(-1);
  buildWingSide(1);

  // Hinged Ailerons (exact local hinge pivot along trailing edge)
  const makeAileron = (side: -1 | 1) => {
    const pivot = new THREE.Object3D();
    pivot.position.set(side * 4.65, 0.04, 3.92);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.11, 0.72), darkCompositeMat);
    flap.position.set(0, 0, 0.34);
    pivot.add(flap);
    root.add(pivot);
    return pivot;
  };
  const aileronLeft = makeAileron(-1);
  const aileronRight = makeAileron(1);

  // 4. Su-30MKI Signature Foreplanes (Animated Canards on LERX shoulders)
  const makeCanard = (side: -1 | 1) => {
    const pivot = new THREE.Object3D();
    pivot.position.set(side * 1.48, 0.22, -2.55);
    const geo = createAirfoilPlate(
      [
        [0, -0.55],
        [side * 1.95, 0.35],
        [side * 1.85, 0.95],
        [0, 0.55],
      ],
      0.1,
    );
    pivot.add(new THREE.Mesh(geo, hullMat));
    root.add(pivot);
    return pivot;
  };
  const canardLeft = makeCanard(-1);
  const canardRight = makeCanard(1);

  // 5. Twin Underslung Engine Nacelles, Intakes & Detailed Ref-3 Vectoring Exhaust Nozzles
  const afterburnerMat = createAfterburnerMaterial(0x5daeff, 0.0);
  const afterburnerRibbonMat = createAfterburnerMaterial(0x5daeff, 1.0);
  const afterburnerDiscMat = createAfterburnerMaterial(0x7cc0ff, 2.0);
  const burnerCoreMats: THREE.MeshBasicMaterial[] = [];
  const tvcNozzlePivots: THREE.Object3D[] = [];

  const makeEnginePod = (side: -1 | 1) => {
    const x = side * 1.24;
    const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.92, 9.4, 16), hullMat);
    nacelle.rotation.x = Math.PI / 2;
    nacelle.position.set(x, -0.46, 2.35);
    nacelle.castShadow = !isSoftwareGl;
    root.add(nacelle);

    // Wedge supersonic air intake
    const intake = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.06, 2.6), darkCompositeMat);
    intake.position.set(x, -0.55, -2.9);
    root.add(intake);

    // Detailed nozzle with glowing orange turbine flameholder rings & segmented titanium petals (TVC gimbaled!)
    const burnerCoreMat = new THREE.MeshBasicMaterial({
      color: 0xff7b22,
      side: THREE.DoubleSide,
    });
    burnerCoreMats.push(burnerCoreMat);
    const nozzle = buildDetailedExhaustNozzle(nozzleMetalMat, nozzlePetalMat, burnerCoreMat, 1.0);
    nozzle.position.set(x, -0.46, 7.65);
    tvcNozzlePivots.push(nozzle);
    root.add(nozzle);

    // Volumetric Multi-Angle GLSL Afterburner Plasma Plume Group (visible from side, 3/4, AND dead-aft chase view!)
    const abGroup = new THREE.Group();
    abGroup.position.set(x, -0.46, 8.68);

    // (a) Slim sculpted supersonic plasma sheath cone (zero bulky milky blobs!)
    const abGeo = new THREE.ConeGeometry(0.42, 3.85, 20, 1, true);
    abGeo.rotateX(Math.PI / 2);
    abGeo.translate(0, 0, 1.92);
    const abCone = new THREE.Mesh(abGeo, afterburnerMat);
    abCone.renderOrder = 3;
    abGroup.add(abCone);

    // (b) Perpendicular axial plasma ribbon quads (crisp ionized Mach-diamond spine from chase & side!)
    const buildRibbonGeo = () => {
      const g = new THREE.PlaneGeometry(0.76, 3.85, 1, 1);
      g.rotateX(Math.PI / 2);
      g.translate(0, 0, 1.92);
      return g;
    };
    const ribbonH = new THREE.Mesh(buildRibbonGeo(), afterburnerRibbonMat);
    ribbonH.renderOrder = 3;
    const ribbonV = new THREE.Mesh(buildRibbonGeo(), afterburnerRibbonMat);
    ribbonV.rotation.z = Math.PI / 2;
    ribbonV.renderOrder = 3;
    abGroup.add(ribbonH, ribbonV);

    // (c) 5 tight transverse Mach shock-diamond core beads
    const diamondZ = [0.36, 0.92, 1.50, 2.12, 2.74];
    const diamondR = [0.34, 0.28, 0.23, 0.18, 0.13];
    for (let d = 0; d < diamondZ.length; d++) {
      const dGeo = new THREE.PlaneGeometry(diamondR[d] * 2.0, diamondR[d] * 2.0);
      const dMesh = new THREE.Mesh(dGeo, afterburnerDiscMat);
      dMesh.position.z = diamondZ[d];
      dMesh.renderOrder = 3;
      abGroup.add(dMesh);
    }

    root.add(abGroup);
    return abGroup;
  };
  const afterburnerLeft = makeEnginePod(-1);
  const afterburnerRight = makeEnginePod(1);

  // 6. Twin Vertical Tailfins + Hinged Rudders + All-Moving Stabilators
  const makeVerticalTail = (side: -1 | 1) => {
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo(3.4, 0);
    finShape.lineTo(3.9, 3.25);
    finShape.lineTo(2.45, 3.35);
    finShape.closePath();
    const finGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 1,
    });
    finGeo.rotateY(-Math.PI / 2);
    finGeo.translate(0.07, 0, 0);
    const fin = new THREE.Mesh(finGeo, hullMat);
    fin.position.set(side * 1.48, 0.25, 4.1);
    fin.rotation.z = side * -0.05;
    fin.castShadow = !isSoftwareGl;
    root.add(fin);

    // Fin slime light & anti-collision tip
    const finSlime = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.14), slimeMat);
    finSlime.position.set(side * 1.56, 2.7, 7.2);
    root.add(finSlime);

    // Hinged rudder pivot
    const rudderPivot = new THREE.Object3D();
    rudderPivot.position.set(side * 1.52, 1.55, 7.55);
    const rudderMesh = new THREE.Mesh(new THREE.BoxGeometry(0.13, 2.35, 0.78), darkCompositeMat);
    rudderMesh.position.set(0, 0, 0.36);
    rudderPivot.add(rudderMesh);
    root.add(rudderPivot);

    // All-moving horizontal stabilator pivot
    const elevPivot = new THREE.Object3D();
    elevPivot.position.set(side * 1.65, -0.04, 7.15);
    const elevGeo = createAirfoilPlate(
      [
        [0, -1.05],
        [side * 3.15, 0.55],
        [side * 3.05, 1.55],
        [0, 1.05],
      ],
      0.13,
    );
    elevPivot.add(new THREE.Mesh(elevGeo, hullMat));
    root.add(elevPivot);

    return { rudderPivot, elevPivot };
  };
  const tailL = makeVerticalTail(-1);
  const tailR = makeVerticalTail(1);

  // 7. Hinged Dorsal Airbrake behind Canopy Spine
  const airbrakePivot = new THREE.Object3D();
  airbrakePivot.position.set(0, 0.88, -0.1);
  const brakePlate = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.09, 2.45), darkCompositeMat);
  brakePlate.position.set(0, 0.05, 1.22);
  airbrakePivot.add(brakePlate);
  root.add(airbrakePivot);

  // Dorsal blinking anti-collision strobe + fuselage slime lights
  const strobeLight = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), strobeMat);
  strobeLight.position.set(0, 1.12, 1.8);
  root.add(strobeLight);

  for (const side of [-1, 1]) {
    const bodySlime = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 1.35), slimeMat);
    bodySlime.position.set(side * 1.04, 0.25, -4.6);
    root.add(bodySlime);
  }

  // 8. Retractable Tricycle Landing Gear (Nose + Twin Main Struts & Tires)
  const gearGroup = new THREE.Group();
  const strutMat = new THREE.MeshStandardMaterial({ color: 0xb6c0cc, metalness: 0.8, roughness: 0.3 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.92, metalness: 0.05 });

  const addWheelLeg = (x: number, z: number, height: number, wheelRadius: number, twin = false) => {
    const leg = new THREE.Group();
    leg.position.set(x, -0.65, z);
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, height, 8), strutMat);
    strut.position.y = -height * 0.5;
    leg.add(strut);

    const offsets = twin ? [-0.18, 0.18] : [0];
    for (const ox of offsets) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.24, 14), tireMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(ox, -height, 0);
      leg.add(wheel);
    }
    gearGroup.add(leg);
  };
  addWheelLeg(0, -6.15, 1.48, 0.36, true);
  addWheelLeg(-2.15, 1.35, 1.42, 0.52, false);
  addWheelLeg(2.15, 1.35, 1.42, 0.52, false);
  root.add(gearGroup);

  // Soft Ground Contact Shadow Disc
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 22),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = -2.3;
  root.add(contactShadow);

  // 9. Four Launchable Underwing R-73 IR Missiles
  const pylonOffsets: Array<[number, number, number]> = [
    [-3.15, -0.42, 1.25],
    [3.15, -0.42, 1.25],
    [-5.15, -0.34, 2.55],
    [5.15, -0.34, 2.55],
  ];
  const pylonMissiles: THREE.Object3D[] = [];
  for (const [px, py, pz] of pylonOffsets) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 1.45), darkCompositeMat);
    pylon.position.set(px, py + 0.24, pz);
    root.add(pylon);

    const msl = buildPylonMissile(mslBodyMat, mslFinMat, mslSeekerMat);
    msl.position.set(px, py - 0.04, pz);
    root.add(msl);
    pylonMissiles.push(msl);
  }

  // 10. GSh-30-1 30mm Starboard LERX Muzzle Flash & Dynamic Light
  const muzzleFlash = new THREE.Mesh(
    new THREE.ConeGeometry(0.45, 2.8, 8),
    new THREE.MeshBasicMaterial({
      color: 0xffd275,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  muzzleFlash.rotation.x = -Math.PI / 2;
  muzzleFlash.position.set(1.22, 0.24, -4.4);
  muzzleFlash.visible = false;
  root.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(0xffb44c, 0, 26);
  muzzleLight.position.set(1.22, 0.35, -4.5);

  // Dynamic Afterburner Bounce PointLight illuminating twin rudders, tailplanes & wet Runway 28 tarmac!
  // Only attached to the player rig so NUM_POINT_LIGHTS stays constant (zero shader recompiles when spawning squadron wingmen!)
  const afterburnerLight = new THREE.PointLight(0xff9244, 0, 40, 1.4);
  afterburnerLight.position.set(0, 0.22, 10.6);
  if (includePointLights) {
    root.add(muzzleLight);
    root.add(afterburnerLight);
  }

  // 11. Aerodynamically Flattened Wing-Hugging Prandtl-Glauert Supersonic Vapor Collar (Mach 0.94 - 1.09!)
  // Elliptical shock bell sweeps wide across blended LERX & inner wings while staying cleanly BELOW vertical tail tips!
  const vaporConeMat = createVaporConeMaterial();
  const vaporCone = new THREE.Mesh(getSharedVaporConeGeo(), vaporConeMat);
  vaporCone.scale.set(1.24, 0.54, 1.0);
  vaporCone.position.set(0, 0.16, 1.65);
  vaporCone.renderOrder = 6;
  vaporCone.visible = false;
  root.add(vaporCone);

  // 12. Continuous Volumetric LEX Strake & Wingtip Condensation Vortex Ribbons
  const lexVortexMatL = createLexVortexMaterial();
  lexVortexMatL.uniforms.uSideSign.value = -1.0;
  const lexVortexMatR = createLexVortexMaterial();
  lexVortexMatR.uniforms.uSideSign.value = 1.0;

  const buildVortexTube = (
    curvePts: THREE.Vector3[],
    startRadius: number,
    endRadius: number,
    mat: THREE.ShaderMaterial,
  ): THREE.Mesh => {
    const curve = new THREE.CatmullRomCurve3(curvePts);
    const tubularSegs = 22;
    const radialSegs = 12;
    const geo = new THREE.TubeGeometry(curve, tubularSegs, 1.0, radialSegs, false);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const frames = curve.computeFrenetFrames(tubularSegs, false);
    const pt = new THREE.Vector3();
    for (let i = 0; i <= tubularSegs; i++) {
      const t = i / tubularSegs;
      curve.getPointAt(t, pt);
      const radius = startRadius + (endRadius - startRadius) * Math.pow(t, 0.72);
      const N = frames.normals[i];
      const B = frames.binormals[i];
      for (let j = 0; j <= radialSegs; j++) {
        const idx = i * (radialSegs + 1) + j;
        const angle = (j / radialSegs) * Math.PI * 2;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        pos.setXYZ(
          idx,
          pt.x + (N.x * cosA + B.x * sinA) * radius,
          pt.y + (N.y * cosA + B.y * sinA) * radius,
          pt.z + (N.z * cosA + B.z * sinA) * radius,
        );
      }
    }
    // Swap UV axes so vUv.y runs 0..1 along tube length (matching fragment shader!)
    const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
    for (let k = 0; k < uvAttr.count; k++) {
      const u = uvAttr.getX(k);
      const v = uvAttr.getY(k);
      uvAttr.setXY(k, v, u);
    }
    uvAttr.needsUpdate = true;
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    mesh.renderOrder = 2;
    return mesh;
  };

  const lexVortexLeft = buildVortexTube(
    [
      new THREE.Vector3(-1.38, 0.50, -3.5),
      new THREE.Vector3(-2.18, 0.72, -0.3),
      new THREE.Vector3(-2.82, 0.98, 3.4),
      new THREE.Vector3(-3.45, 1.18, 8.2),
    ],
    0.22,
    1.12,
    lexVortexMatL,
  );
  const lexVortexRight = buildVortexTube(
    [
      new THREE.Vector3(1.38, 0.50, -3.5),
      new THREE.Vector3(2.18, 0.72, -0.3),
      new THREE.Vector3(2.82, 0.98, 3.4),
      new THREE.Vector3(3.45, 1.18, 8.2),
    ],
    0.22,
    1.12,
    lexVortexMatR,
  );
  const tipVortexMatL = createLexVortexMaterial();
  tipVortexMatL.uniforms.uSideSign.value = 1.0;
  const tipVortexMatR = createLexVortexMaterial();
  tipVortexMatR.uniforms.uSideSign.value = -1.0;
  const tipVortexLeft = buildVortexTube(
    [
      new THREE.Vector3(-7.18, 0.30, 5.1),
      new THREE.Vector3(-7.22, 0.36, 9.8),
      new THREE.Vector3(-7.28, 0.48, 16.5),
    ],
    0.11,
    0.46,
    tipVortexMatL,
  );
  const tipVortexRight = buildVortexTube(
    [
      new THREE.Vector3(7.18, 0.30, 5.1),
      new THREE.Vector3(7.22, 0.36, 9.8),
      new THREE.Vector3(7.28, 0.48, 16.5),
    ],
    0.11,
    0.46,
    tipVortexMatR,
  );
  root.add(lexVortexLeft, lexVortexRight, tipVortexLeft, tipVortexRight);

  // Wingtip & LEX strake marker nodes for high-G condensation vortices
  const wingtipLeftPos = new THREE.Object3D();
  wingtipLeftPos.position.set(-7.42, 0.1, 4.4);
  const wingtipRightPos = new THREE.Object3D();
  wingtipRightPos.position.set(7.42, 0.1, 4.4);
  const lexLeftPos = new THREE.Object3D();
  lexLeftPos.position.set(-1.95, 0.35, -1.6);
  const lexRightPos = new THREE.Object3D();
  lexRightPos.position.set(1.95, 0.35, -1.6);
  root.add(wingtipLeftPos, wingtipRightPos, lexLeftPos, lexRightPos);

  const keepSet = new Set<THREE.Object3D>([
    contactShadow,
    afterburnerLeft,
    afterburnerRight,
    vaporCone,
    lexVortexLeft,
    lexVortexRight,
    tipVortexLeft,
    tipVortexRight,
    muzzleFlash,
    muzzleLight,
    afterburnerLight,
    strobeLight,
    wingtipLeftPos,
    wingtipRightPos,
    lexLeftPos,
    lexRightPos,
    ...pylonMissiles,
  ]);
  if (hideFallbackUntilGlb) {
    for (const child of root.children) {
      if (!keepSet.has(child)) {
        child.visible = false;
      }
    }
    for (const msl of pylonMissiles) {
      msl.visible = false;
    }
  }

  let glbParts: Record<string, THREE.Object3D> | null = null;
  let glbGearObjects: THREE.Object3D[] = [];
  let glbGearClosedObjects: THREE.Object3D[] = [];
  let glbHasVisibleGearMeshes = false;
  let glbAttached = false;
  let turbineGlowMat: THREE.MeshBasicMaterial | null = null;
  let activeBurners: THREE.Object3D[] = [afterburnerLeft, afterburnerRight];
  let activeNozzleScale = 1.0;
  let activeHasAfterburner = true;

  const attachGlb = (
    glbScene: THREE.Group,
    parts: Record<string, THREE.Object3D>,
    gearObjects: THREE.Object3D[] = [],
    layout?: {
      yOffset?: number;
      nozzleOffsets?: [number, number, number];
      nozzlePositions?: Array<[number, number, number]>;
      nozzleScale?: number;
      hasAfterburner?: boolean;
      wingtipOffsets?: [number, number, number];
      pylonOffsets?: Array<[number, number, number]>;
      hideExternalPylons?: boolean;
      strobeOffset?: [number, number, number];
      vaporScale?: [number, number, number];
      addFlankerNozzleShrouds?: boolean;
      addRecessedTurbineGlow?: boolean;
      gearClosedObjects?: THREE.Object3D[];
    },
  ) => {
    if (glbAttached) return;
    glbAttached = true;

    // Hide fallback procedural airframe while preserving persistent VFX, lights & pylon ordnance
    for (const child of root.children) {
      if (!keepSet.has(child)) {
        child.visible = false;
      }
    }

    const yOff = layout?.yOffset ?? 1.26;
    glbScene.position.set(0, yOff, 0);
    // Front-to-back Early-Z priority (player jet shades first -> discards occluded ocean/city pixels!)
    glbScene.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.renderOrder = 0;
      }
    });
    root.add(glbScene);
    glbParts = parts;
    glbGearObjects = gearObjects;
    glbGearClosedObjects = layout?.gearClosedObjects ?? [];
    glbHasVisibleGearMeshes = glbGearObjects.some((gObj) => {
      let foundMesh = false;
      gObj.traverse((node) => {
        if ((node as THREE.Mesh).isMesh) foundMesh = true;
      });
      return foundMesh;
    });
    // Default to clean airborne closed-bay silhouette until first updateControls syncs actual gearDeploy
    for (const gObj of glbGearObjects) {
      gObj.visible = false;
    }
    for (const gClosed of glbGearClosedObjects) {
      gClosed.visible = true;
    }
    activeNozzleScale = layout?.nozzleScale ?? 1.0;
    activeHasAfterburner = layout?.hasAfterburner ?? true;

    // Align or hide external underwing pylon missiles depending on aircraft stealth/internal bay config
    root.userData.hideExternalPylons = Boolean(layout?.hideExternalPylons);
    if (layout?.hideExternalPylons) {
      pylonMissiles.forEach((msl) => {
        msl.visible = false;
      });
    } else {
      const glbPylonCoords: Array<[number, number, number]> = layout?.pylonOffsets ?? [
        [-3.15, -0.22, 2.05],
        [3.15, -0.22, 2.05],
        [-4.95, -0.18, 3.35],
        [4.95, -0.18, 3.35],
      ];
      pylonMissiles.forEach((msl, idx) => {
        const c = glbPylonCoords[idx];
        if (c) {
          msl.visible = true;
          msl.position.set(c[0], c[1], c[2]);
        } else {
          msl.visible = false;
        }
      });
    }

    // Configure 2 or 4 exhaust burner plumes cleanly at exact GLB nozzle stations
    const nozzleCoords: Array<[number, number, number]> = layout?.nozzlePositions ?? [
      [-(layout?.nozzleOffsets?.[0] ?? 1.25), layout?.nozzleOffsets?.[1] ?? -0.175, layout?.nozzleOffsets?.[2] ?? 9.28],
      [layout?.nozzleOffsets?.[0] ?? 1.25, layout?.nozzleOffsets?.[1] ?? -0.175, layout?.nozzleOffsets?.[2] ?? 9.28],
    ];
    activeBurners = [];
    for (let i = 0; i < nozzleCoords.length; i++) {
      const [nx, ny, nz] = nozzleCoords[i];
      let plume: THREE.Object3D;
      if (i === 0) {
        plume = afterburnerLeft;
      } else if (i === 1) {
        plume = afterburnerRight;
      } else {
        plume = afterburnerLeft.clone(true);
        root.add(plume);
      }
      plume.position.set(nx, ny, nz);
      plume.visible = activeHasAfterburner;
      activeBurners.push(plume);
    }
    if (!activeHasAfterburner) {
      afterburnerLeft.visible = false;
      afterburnerRight.visible = false;
    }

    // Scale Prandtl-Glauert vapor cone to fit larger strategic bombers cleanly
    if (layout?.vaporScale) {
      vaporCone.scale.set(layout.vaporScale[0], layout.vaporScale[1], layout.vaporScale[2]);
    }

    // Position dorsal anti-collision strobe cleanly flush on each aircraft's spine/tail
    const [sx, sy, sz] = layout?.strobeOffset ?? [0, 1.52, 2.0];
    strobeLight.position.set(sx, sy, sz);
    strobeLight.scale.setScalar(0.55);

    const [wx, wy, wz] = layout?.wingtipOffsets ?? [7.15, 0.29, 5.54];
    wingtipLeftPos.position.set(-wx, wy, wz);
    wingtipRightPos.position.set(wx, wy, wz);

    // Move dynamic afterburner bounce light cleanly behind the aircraft's tail nozzles
    const avgNozZ = nozzleCoords.reduce((acc, c) => acc + c[2], 0) / Math.max(1, nozzleCoords.length);
    afterburnerLight.position.set(0, nozzleCoords[0]?.[1] ?? 0.22, avgNozZ + 1.45);

    if (layout?.addFlankerNozzleShrouds === false) {
      if (layout.addRecessedTurbineGlow) {
        const turbineTex = createTurbineGlowTexture();
        turbineGlowMat = new THREE.MeshBasicMaterial({
          map: turbineTex,
          color: new THREE.Color(0x983e14),
          side: THREE.FrontSide, // Strictly faces +Z aft so NEVER visible looking back from front 3/4 angles!
        });
        for (const [nx, ny, nz] of nozzleCoords) {
          const glowDisc = new THREE.Mesh(
            new THREE.CircleGeometry(0.36 * activeNozzleScale, 20),
            turbineGlowMat,
          );
          glowDisc.position.set(nx, ny, nz - 0.08);
          root.add(glowDisc);
        }
      }
      return;
    }

    const [nozX, nozY, nozZ] = layout?.nozzleOffsets ?? [1.25, -0.175, 9.28];

    // Smooth 512x512 brushed heat-blued gunmetal-titanium AL-31FP shroud (ZERO soap-bubble green/red bands!)
    const heatCanvas = document.createElement('canvas');
    heatCanvas.width = 512;
    heatCanvas.height = 512;
    const hCtx = heatCanvas.getContext('2d')!;
    const grad = hCtx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0.0, '#11151d');
    grad.addColorStop(0.24, '#242b38');
    grad.addColorStop(0.48, '#363a46');
    grad.addColorStop(0.68, '#463f39'); // subtle authentic straw-bronze heat temper
    grad.addColorStop(0.86, '#1f2839'); // heat-blued dark steel
    grad.addColorStop(1.0, '#0c0f15');  // charred carbon-soot aft lip
    hCtx.fillStyle = grad;
    hCtx.fillRect(0, 0, 512, 512);
    // Clean radial turkey-feather titanium leaves with brushed metallic sheen (18 crisp petals around 512px)
    const leafW = 512 / 18;
    for (let p = 0; p < 18; p++) {
      const lx = p * leafW;
      const lg = hCtx.createLinearGradient(lx, 0, lx + leafW, 0);
      lg.addColorStop(0.0, 'rgba(6,8,12,0.82)');
      lg.addColorStop(0.16, 'rgba(155,172,196,0.28)');
      lg.addColorStop(0.55, 'rgba(42,48,60,0.08)');
      lg.addColorStop(0.86, 'rgba(10,12,18,0.56)');
      lg.addColorStop(1.0, 'rgba(5,7,11,0.86)');
      hCtx.fillStyle = lg;
      hCtx.fillRect(lx, 0, leafW, 512);
    }
    const heatTex = new THREE.CanvasTexture(heatCanvas);
    heatTex.colorSpace = THREE.SRGBColorSpace;
    heatTex.generateMipmaps = true;
    heatTex.minFilter = THREE.LinearMipmapLinearFilter;
    heatTex.anisotropy = Math.min(maxAnisotropy, 16);

    const turbineTex = createTurbineGlowTexture();
    turbineGlowMat = new THREE.MeshBasicMaterial({
      map: turbineTex,
      color: new THREE.Color(0x983e14),
      side: THREE.DoubleSide,
    });
    const darkShroudMat = new THREE.MeshStandardMaterial({
      color: 0xd0d6e0,
      map: heatTex,
      roughness: 0.38,
      metalness: 0.84,
      envMapIntensity: 0.68,
      side: THREE.FrontSide,
    });
    const aftLipMat = new THREE.MeshStandardMaterial({
      color: 0x0c0e13,
      roughness: 0.58,
      metalness: 0.68,
      envMapIntensity: 0.32,
    });
    const innerCarbonMat = new THREE.MeshStandardMaterial({
      color: 0x050608,
      roughness: 0.96,
      metalness: 0.06,
      envMapIntensity: 0.12,
      side: THREE.BackSide,
    });

    for (const side of [-1, 1] as const) {
      const nx = side * nozX;
      // Gimbaled TVC nozzle pivot cleanly framing GLB AL-31FP exhaust (non-overlapping radii -> ZERO Z-fighting!)
      const glbNozzlePivot = new THREE.Group();
      glbNozzlePivot.position.set(nx, nozY, nozZ - 0.10);

      // Tapered outer titanium turkey-feather shroud (clean clearance outside GLB sleeve)
      const shroud = new THREE.Mesh(
        new THREE.CylinderGeometry(0.575, 0.655, 0.84, 32, 1, true),
        darkShroudMat,
      );
      shroud.rotation.x = Math.PI / 2;
      glbNozzlePivot.add(shroud);

      // Machined deep blackened carbon-soot inner exhaust liner strictly inside outer shroud (Ref 2 signature!)
      const innerLiner = new THREE.Mesh(
        new THREE.CylinderGeometry(0.545, 0.595, 0.82, 24, 1, true),
        innerCarbonMat,
      );
      innerLiner.rotation.x = Math.PI / 2;
      glbNozzlePivot.add(innerLiner);

      // Crisp blackened charred aft nozzle lip ring closing the shroud rim cleanly (Ref 2 dark outer ring!)
      const aftRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.562, 0.026, 10, 32),
        aftLipMat,
      );
      aftRim.position.set(0, 0, 0.41);
      glbNozzlePivot.add(aftRim);

      // Deeply recessed glowing turbine flameholder face & compact concentric burner ring inside dark shroud
      const turbineDisc = new THREE.Mesh(
        new THREE.CircleGeometry(0.45, 24),
        turbineGlowMat,
      );
      turbineDisc.position.set(0, 0, -0.32);
      glbNozzlePivot.add(turbineDisc);

      const burnerRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.27, 0.032, 8, 22),
        turbineGlowMat,
      );
      burnerRing.position.set(0, 0, -0.18);
      glbNozzlePivot.add(burnerRing);

      tvcNozzlePivots.push(glbNozzlePivot);
      root.add(glbNozzlePivot);
    }
  };

  const updateControls = (
    surfaces: ControlSurfaces,
    afterburner: number,
    mach: number,
    time: number,
    aglM: number,
    aoaDeg = 0,
    dynamicPressureKpa = 18,
    altitudeM = 500,
    sunColor?: THREE.Color,
  ) => {
    if (glbParts) {
      // Animate any rigged GLB hinged control surfaces if present
      if (glbParts.aileron_r) glbParts.aileron_r.rotation.x = surfaces.aileron * 0.42;
      if (glbParts.aileron_l) glbParts.aileron_l.rotation.x = -surfaces.aileron * 0.42;
      if (glbParts.elev_r) glbParts.elev_r.rotation.x = -surfaces.elevator * 0.36;
      if (glbParts.elev_l) glbParts.elev_l.rotation.x = -surfaces.elevator * 0.36;
      if (glbParts.canard_r) glbParts.canard_r.rotation.x = surfaces.canard * 0.30;
      if (glbParts.canard_l) glbParts.canard_l.rotation.x = surfaces.canard * 0.30;
      if (glbParts.rudder_r) glbParts.rudder_r.rotation.y = surfaces.rudder * 0.40;
      if (glbParts.rudder_l) glbParts.rudder_l.rotation.y = surfaces.rudder * 0.40;
      if (glbParts.airbrake) glbParts.airbrake.rotation.x = surfaces.airbrake * 0.85;
      const showGear = surfaces.gearDeploy > 0.05;
      if (glbParts.gear) {
        glbParts.gear.visible = showGear;
        glbParts.gear.scale.y = Math.max(0.05, surfaces.gearDeploy);
      }
      for (const gObj of glbGearObjects) {
        gObj.visible = showGear;
      }
      // Only hide closed belly gear doors if the model actually has open landing-gear meshes to replace them!
      const hideClosedDoors = showGear && glbHasVisibleGearMeshes;
      for (const gClosed of glbGearClosedObjects) {
        gClosed.visible = !hideClosedDoors;
      }
    } else {
      // Hinged animated control surfaces (pre-GLB fallback)
      aileronLeft.rotation.x = surfaces.aileron * 0.42;
      aileronRight.rotation.x = -surfaces.aileron * 0.42;
      tailL.elevPivot.rotation.x = -surfaces.elevator * 0.38;
      tailR.elevPivot.rotation.x = -surfaces.elevator * 0.38;
      canardLeft.rotation.x = surfaces.canard * 0.32;
      canardRight.rotation.x = surfaces.canard * 0.32;
      tailL.rudderPivot.rotation.y = surfaces.rudder * 0.42;
      tailR.rudderPivot.rotation.y = surfaces.rudder * 0.42;
      airbrakePivot.rotation.x = surfaces.airbrake * 0.88;

      gearGroup.visible = surfaces.gearDeploy > 0.03;
      gearGroup.scale.y = Math.max(0.05, surfaces.gearDeploy);
      gearGroup.position.y = (1 - surfaces.gearDeploy) * 0.55;
    }

    // Ground contact shadow fades with AGL
    const shadowAlpha = Math.max(0, 1 - aglM / 35);
    contactShadow.visible = shadowAlpha > 0.02;
    (contactShadow.material as THREE.MeshBasicMaterial).opacity = shadowAlpha * 0.78;
    contactShadow.position.y = -(2.32 + Math.min(aglM, 35));

    // Physically authentic inner nozzle cavity:
    const effAb = activeHasAfterburner ? afterburner : 0;
    const abActive = Math.max(0, Math.min(1, (effAb - 0.06) / 0.94));
    if (turbineGlowMat) {
      turbineGlowMat.color.setRGB(
        0.42 + abActive * 1.38,
        0.14 + abActive * 0.76,
        0.03 + abActive * 0.36,
      );
    }
    for (const mat of burnerCoreMats) {
      mat.color.setRGB(
        0.44 + abActive * 1.36,
        0.15 + abActive * 0.78,
        0.03 + abActive * 0.38,
      );
    }

    // Dynamic afterburner PointLight bounce illumination onto twin rudders, tailplanes & tarmac!
    const abFlicker = 0.92 + 0.08 * Math.sin(time * 47.0);
    afterburnerLight.intensity = activeHasAfterburner ? (0.35 + abActive * 4.8) * abFlicker : 0;
    afterburnerLight.color.setRGB(1.0, 0.54 + abActive * 0.16, 0.22 + abActive * 0.32);

    // Afterburner shader length, intensity & 2D Thrust-Vectoring gimbal!
    const awaitingGlb = hideFallbackUntilGlb && !glbAttached;
    const abScale = (0.44 + effAb * 1.06) * activeNozzleScale;
    const abRad = (0.66 + effAb * 0.18) * activeNozzleScale;
    const abVis = !awaitingGlb && activeHasAfterburner && effAb > 0.05;
    const tvcP = -(surfaces.tvcPitch ?? 0) * 0.26;
    const tvcY = (surfaces.tvcYaw ?? 0) * 0.16;
    for (const np of tvcNozzlePivots) {
      np.rotation.set(tvcP, tvcY, 0);
    }
    for (const burner of activeBurners) {
      burner.visible = abVis;
      burner.rotation.set(tvcP, tvcY, 0);
      burner.scale.set(abRad, abRad, abScale);
    }
    const abInt = 0.36 + effAb * 0.94;
    for (const m of [afterburnerMat, afterburnerRibbonMat, afterburnerDiscMat]) {
      m.uniforms.uTime.value = time;
      m.uniforms.uIntensity.value = abInt;
    }

    // Physical tropospheric humidity decay + dynamic pressure scaling for condensation effects
    const humidity = Math.exp(-Math.max(0, altitudeM) / 6200);
    const qFactor = Math.min(1.0, Math.max(0.0, (dynamicPressureKpa - 3.2) / 13.0));

    // Continuous Volumetric LEX Strake Vortices (ignite smoothly above 7.8 deg AoA)
    const lexStrength =
      !awaitingGlb && aglM > 3
        ? Math.min(1.0, Math.max(0.0, (aoaDeg - 7.8) / 13.0)) * qFactor * (0.38 + 0.62 * humidity)
        : 0;
    const showLex = lexStrength > 0.03;
    lexVortexLeft.visible = showLex;
    lexVortexRight.visible = showLex;
    if (showLex) {
      const swirlSpd = 0.6 + Math.min(2.2, mach * 1.8);
      for (const m of [lexVortexMatL, lexVortexMatR]) {
        m.uniforms.uTime.value = time;
        m.uniforms.uOpacity.value = lexStrength * 0.72;
        m.uniforms.uSwirlSpeed.value = swirlSpd;
        if (sunColor) m.uniforms.uSunColor.value.copy(sunColor);
      }
    }

    // Continuous Slender Wingtip Condensation Vortices (ignite smoothly above 6.8 deg AoA)
    const tipStrength =
      !awaitingGlb && aglM > 3
        ? Math.min(1.0, Math.max(0.0, (aoaDeg - 6.8) / 11.5)) * qFactor * (0.34 + 0.66 * humidity)
        : 0;
    const showTip = tipStrength > 0.03;
    tipVortexLeft.visible = showTip;
    tipVortexRight.visible = showTip;
    if (showTip) {
      const swirlSpd = 0.8 + Math.min(2.4, mach * 2.0);
      for (const m of [tipVortexMatL, tipVortexMatR]) {
        m.uniforms.uTime.value = time;
        m.uniforms.uOpacity.value = tipStrength * 0.56;
        m.uniforms.uSwirlSpeed.value = swirlSpd;
        if (sunColor) m.uniforms.uSunColor.value.copy(sunColor);
      }
    }

    // Dual-Shell Prandtl-Glauert transonic condensation cone strictly across Mach 0.967 - 1.043 (peaks sharply at Mach 0.99 - 1.02!)
    const machDist = Math.abs(mach - 1.005);
    const rawBand =
      !awaitingGlb && machDist < 0.038 ? Math.min(1.0, Math.pow(1 - machDist / 0.038, 0.72) * 1.35) : 0;
    const coneStrength = rawBand * (0.76 + 0.24 * humidity);
    vaporCone.visible = coneStrength > 0.02;
    vaporConeMat.uniforms.uOpacity.value = coneStrength;
    vaporConeMat.uniforms.uTime.value = time;
    if (sunColor && vaporConeMat.uniforms.uSunColor) {
      vaporConeMat.uniforms.uSunColor.value.copy(sunColor);
    }

    // Blinking dorsal anti-collision strobe (double flash every 1.2s)
    const phase = time % 1.2;
    strobeLight.visible = phase < 0.07 || (phase > 0.14 && phase < 0.21);
  };

  return {
    root,
    aileronLeft,
    aileronRight,
    elevatorLeft: tailL.elevPivot,
    elevatorRight: tailR.elevPivot,
    canardLeft,
    canardRight,
    rudderLeft: tailL.rudderPivot,
    rudderRight: tailR.rudderPivot,
    airbrakePivot,
    gearGroup,
    contactShadow,
    pylonMissiles,
    afterburnerLeft,
    afterburnerRight,
    afterburnerMat,
    burnerCoreMats,
    vaporCone,
    vaporConeMat,
    muzzleFlash,
    muzzleLight,
    afterburnerLight,
    strobeLight,
    wingtipLeftPos,
    wingtipRightPos,
    lexLeftPos,
    lexRightPos,
    attachGlb,
    updateControls,
  };
}

/**
 * Builds distinct hostile aircraft archetypes:
 * - 'su27'  (Su-27SK Flanker — splinter blue twin tail)
 * - 'f14'   (F-14B Tomcat — wide twin-fuselage swept variable wing & canted twin fins)
 * - 'su37'  (Su-37 Terminator — desert-ochre splinter camo with canards)
 * - 'pwmk1' (PW-Mk.I Crimson-1 Ace — Project Wingman Ref 2 chined superfighter with copper/charcoal stealth livery & glowing crimson canopy visor!)
 */
export function buildHostileFighter(
  archetype: EnemyArchetype,
  maxAnisotropy: number,
): HostileAircraftRig {
  const root = new THREE.Group();
  const tex = createFighterLiveryTextures(archetype, maxAnisotropy);

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.map,
    normalMap: tex.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: tex.roughnessMap,
    roughness: archetype === 'pwmk1' ? 0.34 : 0.48,
    metalness: archetype === 'pwmk1' ? 0.64 : 0.45,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: archetype === 'pwmk1' ? 0x1d1a21 : 0x252b34,
    roughness: 0.44,
    metalness: 0.58,
  });

  const canopyMat =
    archetype === 'pwmk1'
      ? new THREE.MeshStandardMaterial({
          color: 0x3b0c12,
          emissive: 0xff2233,
          emissiveIntensity: 1.45,
          roughness: 0.1,
          metalness: 0.75,
        })
      : new THREE.MeshStandardMaterial({
          color: 0x182638,
          emissive: 0x0b1626,
          roughness: 0.14,
          metalness: 0.75,
        });

  const isTomcat = archetype === 'f14';
  const isPwMk1 = archetype === 'pwmk1';

  // Sculpted Lofted Fuselage
  const fuselageGeo = buildLoftedFuselage(
    isPwMk1
      ? [
          { z: -12.6, rx: 0.02, ry: 0.02, yOff: -0.02 },
          { z: -10.2, rx: 0.56, ry: 0.30, yOff: 0.0 },
          { z: -6.8, rx: 1.15, ry: 0.56, yOff: 0.08 },
          { z: -2.4, rx: 2.05, ry: 0.76, yOff: 0.14 },
          { z: 3.2, rx: 1.85, ry: 0.72, yOff: 0.12 },
          { z: 7.4, rx: 1.25, ry: 0.56, yOff: 0.06 },
          { z: 9.2, rx: 0.55, ry: 0.28, yOff: 0.04 },
        ]
      : isTomcat
        ? [
            { z: -10.2, rx: 0.02, ry: 0.02, yOff: 0 },
            { z: -8.0, rx: 0.65, ry: 0.58, yOff: 0.04 },
            { z: -4.2, rx: 1.15, ry: 0.85, yOff: 0.14 },
            { z: 0.5, rx: 2.15, ry: 0.78, yOff: 0.1 },
            { z: 5.5, rx: 2.05, ry: 0.72, yOff: 0.08 },
            { z: 8.2, rx: 1.35, ry: 0.48, yOff: 0.04 },
          ]
        : [
            { z: -11.0, rx: 0.02, ry: 0.02, yOff: -0.04 },
            { z: -8.6, rx: 0.58, ry: 0.52, yOff: 0.0 },
            { z: -4.4, rx: 1.04, ry: 0.86, yOff: 0.14 },
            { z: 0.6, rx: 1.62, ry: 0.86, yOff: 0.12 },
            { z: 5.8, rx: 1.32, ry: 0.62, yOff: 0.05 },
            { z: 9.6, rx: 0.15, ry: 0.15, yOff: 0.02 },
          ],
    14,
  );
  root.add(new THREE.Mesh(fuselageGeo, hullMat));

  // Canopy (PW-Mk.I has sleek armored COFFIN visor with glowing crimson optical slits — Ref 2!)
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(isPwMk1 ? 0.68 : 0.62, 12, 10),
    canopyMat,
  );
  canopy.scale.set(isPwMk1 ? 0.85 : 0.92, isPwMk1 ? 0.55 : 0.72, isPwMk1 ? 3.5 : 3.2);
  canopy.position.set(0, isPwMk1 ? 0.72 : 0.82, isPwMk1 ? -4.8 : -4.1);
  root.add(canopy);

  if (isPwMk1) {
    // Glowing crimson nose sensor optic + forward canopy crest like Ref 2
    const optic = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff2b44 }),
    );
    optic.position.set(0, 0.52, -7.2);
    root.add(optic);
  }

  // Distinct Wing Planforms
  for (const side of [-1, 1] as const) {
    const wingPts: Array<[number, number]> = isPwMk1
      ? [
          [side * 1.45, -2.5],
          [side * 4.5, -0.2],
          [side * 8.1, 2.3],
          [side * 8.1, 3.45],
          [side * 4.6, 3.7],
          [side * 1.6, 4.35],
        ]
      : isTomcat
        ? [
            [side * 1.8, -1.4],
            [side * 8.4, 1.8],
            [side * 8.2, 3.0],
            [side * 1.9, 2.3],
          ]
        : [
            [side * 1.35, -1.8],
            [side * 7.2, 3.0],
            [side * 7.2, 4.3],
            [side * 1.5, 3.5],
          ];
    const wing = new THREE.Mesh(createAirfoilPlate(wingPts, 0.2), hullMat);
    wing.position.y = 0.05;
    root.add(wing);

    // Horizontal tailplane
    const htail = new THREE.Mesh(
      createAirfoilPlate(
        [
          [side * 1.5, 6.2],
          [side * 4.65, 7.6],
          [side * 4.55, 8.6],
          [side * 1.5, 8.1],
        ],
        0.12,
      ),
      hullMat,
    );
    root.add(htail);

    // Vertical tailfins (canted outward sharply on PW-Mk.I & F-14)
    const fin = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, isPwMk1 ? 3.15 : 2.95, isPwMk1 ? 2.85 : 2.4),
      hullMat,
    );
    fin.position.set(side * (isTomcat ? 1.85 : isPwMk1 ? 1.72 : 1.42), 1.68, isPwMk1 ? 5.95 : 6.1);
    fin.rotation.z = side * (isPwMk1 ? -0.34 : isTomcat ? -0.22 : -0.04);
    root.add(fin);

    // Canards on Su-37 & dorsal/ventral strake fins on PW-Mk.I
    if (archetype === 'su37') {
      const canard = new THREE.Mesh(
        createAirfoilPlate(
          [
            [side * 1.35, -3.1],
            [side * 3.25, -2.2],
            [side * 3.15, -1.6],
            [side * 1.35, -2.0],
          ],
          0.1,
        ),
        hullMat,
      );
      canard.position.y = 0.22;
      root.add(canard);
    } else if (isPwMk1) {
      // Ventral intake armor chine + underwing missile rail (Ref 2)
      const strake = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.95, 3.1), trimMat);
      strake.position.set(side * 1.35, -0.78, -0.4);
      strake.rotation.z = side * 0.25;
      root.add(strake);

      const msl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.09, 2.7, 8),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35 }),
      );
      msl.rotation.x = Math.PI / 2;
      msl.position.set(side * 3.85, -0.35, 1.5);
      root.add(msl);
    }

    // Wingtip Nav Light
    const nav = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 6, 6),
      new THREE.MeshBasicMaterial({ color: side < 0 ? 0xff2b3a : 0x22ff77 }),
    );
    nav.position.set(side * (isTomcat ? 8.3 : isPwMk1 ? 8.05 : 7.25), 0.14, isTomcat ? 2.2 : 3.2);
    root.add(nav);
  }

  // Twin Afterburner Nozzles & Custom GLSL Flame Cones
  const abAccent = isPwMk1 ? 0xff3b52 : archetype === 'su37' ? 0xff8c42 : 0xff6b35;
  const afterburnerMat = createAfterburnerMaterial(abAccent);
  const afterburnerMeshes: THREE.Mesh[] = [];
  const nozzleX = isTomcat ? 1.55 : isPwMk1 ? 1.15 : 1.18;

  for (const side of [-1, 1] as const) {
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.82, 1.8, 12), trimMat);
    noz.rotation.x = Math.PI / 2;
    noz.position.set(side * nozzleX, -0.25, 7.6);
    root.add(noz);

    const abGeo = new THREE.ConeGeometry(0.72, isPwMk1 ? 7.2 : 5.6, 12, 1, true);
    abGeo.rotateX(Math.PI / 2);
    abGeo.translate(0, 0, isPwMk1 ? 3.6 : 2.8);
    const ab = new THREE.Mesh(abGeo, afterburnerMat);
    ab.position.set(side * nozzleX, -0.25, 8.45);
    root.add(ab);
    afterburnerMeshes.push(ab);
  }

  const bodyMaterials: THREE.MeshStandardMaterial[] = [hullMat, trimMat];
  const abKeep = new Set<THREE.Object3D>(afterburnerMeshes);
  // Batch fallback procedural hostile fighter geometry into ~3 draw calls by material!
  mergeStaticSubtree(root, {
    shouldSkip: (obj) => abKeep.has(obj),
    freezeMatrices: false,
  });
  let hostileGlbAttached = false;

  const attachGlb = (glbScene: THREE.Group, glbMaterials: THREE.MeshStandardMaterial[]) => {
    if (hostileGlbAttached) return;
    hostileGlbAttached = true;
    for (const child of root.children) {
      if (!abKeep.has(child)) {
        child.visible = false;
      }
    }
    root.add(glbScene);
    // Align twin GLSL afterburner plumes to exact Blender-exported Sketchfab GLB nozzle openings
    const abOffsets: Record<EnemyArchetype, [number, number, number]> = {
      su27: [1.19, -1.43, 8.97],
      f14: [1.43, -0.96, 8.80],
      su37: [0.72, -0.84, 8.21],
      pwmk1: [1.28, -0.95, 8.15],
    };
    const [ax, ay, az] = abOffsets[archetype];
    if (afterburnerMeshes[0]) afterburnerMeshes[0].position.set(-ax, ay, az);
    if (afterburnerMeshes[1]) afterburnerMeshes[1].position.set(ax, ay, az);

    bodyMaterials.length = 0;
    bodyMaterials.push(...glbMaterials);
  };

  return {
    root,
    afterburnerMat,
    afterburnerMeshes,
    bodyMaterials,
    attachGlb,
  };
}

/**
 * Factory building a flyable PlayerAircraftRig for ALL 10 catalogue aircraft.
 * Every single aircraft hosts its real artist-built high-poly PBR GLB model from /public/models/<id>.glb.
 */
export function buildCatalogAircraftRig(
  id: AircraftId,
  maxAnisotropy: number,
  shadowTex: THREE.CanvasTexture,
  isSoftwareGl: boolean,
  includePointLights = true,
): PlayerAircraftRig {
  return buildSu30MKI(maxAnisotropy, shadowTex, isSoftwareGl, true, includePointLights);
}

