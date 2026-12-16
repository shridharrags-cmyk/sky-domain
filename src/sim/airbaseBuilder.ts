import * as THREE from 'three';
import {
  CARRIER_BEAM_M,
  CARRIER_LENGTH_M,
  EMERALD_ISLAND_X,
  EMERALD_ISLAND_Z,
  getTerrainHeight,
  HORIZON_CITY_X,
  HORIZON_CITY_Y,
  HORIZON_CITY_Z,
  MEGA_CARRIER_DECK_Y,
  MEGA_CARRIER_X,
  MEGA_CARRIER_Z,
  METROPOLIS_X,
  METROPOLIS_Y,
  METROPOLIS_Z,
  RUNWAY_LENGTH_M,
  RUNWAY_WIDTH_M,
  RWY28_FWD_X,
  RWY28_FWD_Z,
  RWY28_RIGHT_X,
  RWY28_RIGHT_Z,
  RWY28_YAW_RAD,
  runwayLocalToWorld,
  STRAIT_BRIDGE_X,
  STRAIT_BRIDGE_Z,
} from './terrainMath';
import {
  ATMOSPHERE_PRESETS,
  createCloudSeaMaterial,
  createGtaCityBuildingShaderMaterial,
  createSkyDomeMaterial,
  createTerrainShaderMaterial,
  createWaterShaderMaterial,
} from './shaders';
import { createDistanceSignTexture, createRunway28Textures } from './textures';
import { getOceanFftTextures, getPbrTextureSet, getV4TerrainPbrBundle } from './pbrAssets';
import { buildHostileFighter } from './aircraftBuilder';
import { buildVolumetricCloudBanks } from './newYorkBuilder';
import { buildPowerPlantAndInfrastructure } from './powerPlantBuilder';
import { buildHyperRealFloraAndCliffs } from './foliageBuilder';
import { buildHyperRealGrassField } from './grassBuilder';
import { loadWorldAssetGlb } from './glbAircraftLoader';
import { sampleAtmosphericWind } from './aeroModel';
import { mergeStaticSubtree } from './geometryOptimizer';
import type { AtmospherePreset } from './types';

export interface WorldEnvironmentRig {
  root: THREE.Group;
  skyMesh: THREE.Mesh;
  skyMat: THREE.ShaderMaterial;
  cloudMesh: THREE.Mesh;
  cloudMat: THREE.ShaderMaterial;
  cloudLowMesh: THREE.Mesh;
  cloudLowMat: THREE.ShaderMaterial;
  terrainMat: THREE.ShaderMaterial;
  waterMat: THREE.ShaderMaterial;
  beaconBeamPivot: THREE.Object3D;
  atcObstructionLight: THREE.Mesh;
  papiLights: THREE.MeshStandardMaterial[];
  rabbitStrobes: THREE.Mesh[];
  applyAtmosphere: (preset: AtmospherePreset) => void;
  setMobileMode: (mobile: boolean) => void;
  update: (time: number, playerPos: THREE.Vector3, floatingOrigin?: THREE.Vector3) => void;
}

/**
 * Builds the Unified 160 km x 160 km Giant Open-World Multi-Biome Theater:
 *   - Sector A: Grand Military Airbase & Runway 28 (0, 0, 0) with HAS, ATC, PAPI, ALSF-2 & Windsock
 *   - Sector B: Colossal Titan Mega Power Plant (4 x 148m cooling towers + steam plumes, 2 reactor domes,
 *               turbine hall, refinery flares, pylons) + Valkyrie Concrete Arch Hydro Dam & Alpine Reservoir
 *   - Sector C: Deep Carved Ironwood Grand River Canyon + Flyable Steel Arch Bridge
 *   - Sector D: Eroded 2,700 m Snow-Capped Alpine Cordillera + 10,000+ SpeedTree-grade Photographed Trees
 *               + Real CC0 Poly Haven 3D Photogrammetry Cliffs & Boulders
 *   - Sector E: Emerald Coastline, Golden Beaches, Volcanic Archipelago, Coastal Lighthouse,
 *               Emerald Strait Suspension Bridge & USS Dwight D. Eisenhower (CVN-69) Carrier Strike Group
 */
export function buildLohegaonWorld(
  maxAnisotropy: number,
  initialPreset: AtmospherePreset,
): WorldEnvironmentRig {
  const root = new THREE.Group();
  const palette = ATMOSPHERE_PRESETS[initialPreset];

  // 1. Bruneton/Hillaire Rayleigh/Mie Atmospheric Sky Dome (82 km radius for vast horizon!)
  const skyMat = createSkyDomeMaterial(palette);
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(82000, 64, 48), skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = 10;
  root.add(skyMesh);

  // 2. High-altitude cirrus canopy (140 km span); primary 3D cumulus rendered by VolumetricCloudPass
  const cloudMat = createCloudSeaMaterial(palette, 0.22, 0.00018);
  const cloudGeo = new THREE.PlaneGeometry(140000, 140000, 1, 1);
  cloudGeo.rotateX(-Math.PI / 2);
  const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
  cloudMesh.position.y = 4850;
  cloudMesh.frustumCulled = false;
  cloudMesh.renderOrder = 8;
  root.add(cloudMesh);

  const cloudLowMat = createCloudSeaMaterial(palette, 0.14, 0.00028);
  const cloudLowMesh = new THREE.Mesh(cloudGeo, cloudLowMat);
  cloudLowMesh.position.y = 980;
  cloudLowMesh.frustumCulled = false;
  cloudLowMesh.visible = false;
  root.add(cloudLowMesh);

  const volumetricClouds = buildVolumetricCloudBanks(initialPreset, 9000, 960, 2150, 22);
  volumetricClouds.mesh.renderOrder = 7;
  volumetricClouds.mesh.visible = false;
  root.add(volumetricClouds.mesh);

  // 3. V4 Photorealistic 160 km Multi-Biome Terrain + 260 km Outer Horizon Skirt
  //    Powered by REAL 2K CC0 Poly Haven Photogrammetry PBR + Displacement Maps!
  const v4TerrainPbr = getV4TerrainPbrBundle(maxAnisotropy);
  const asphaltPbr = getPbrTextureSet('asphalt', maxAnisotropy, 4, 96);
  const taxiAsphaltPbr = getPbrTextureSet('asphalt', maxAnisotropy, 6, 48);
  const concretePbr = getPbrTextureSet('concrete', maxAnisotropy, 2, 2);
  const plantConcretePbr = getPbrTextureSet('plant_concrete', maxAnisotropy, 3, 2);
  const corrugatedPbr = getPbrTextureSet('corrugated', maxAnisotropy, 2, 2);
  const rustPbr = getPbrTextureSet('rust', maxAnisotropy, 2, 2);
  const metalPbr = getPbrTextureSet('metal', maxAnisotropy, 2, 2);

  // Player-Centered Double-Buffered High-Density 200x200 Dynamic CDLOD Clipmap Terrain:
  // Radial non-linear warp concentrates crisp lidar-grade triangle resolution directly around the aircraft
  // while cutting vertex/triangle count by 2.56x vs 320x320 for smooth 40-60 FPS!
  const terrainSegs = 200;
  const terrainCols = terrainSegs + 1;
  const terrainHalfSpan = 64000;
  const buildClipmapGeo = () => {
    const g = new THREE.PlaneGeometry(2, 2, terrainSegs, terrainSegs);
    g.rotateX(-Math.PI / 2);
    return g;
  };
  const terrainGeoA = buildClipmapGeo();
  const terrainGeoB = buildClipmapGeo();
  const vertCount = terrainCols * terrainCols;
  const clipOffX = new Float32Array(vertCount);
  const clipOffZ = new Float32Array(vertCount);
  {
    const basePos = terrainGeoA.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < vertCount; i++) {
      const ux = basePos.getX(i); // -1..+1
      const uz = basePos.getZ(i); // -1..+1
      clipOffX[i] = Math.sign(ux) * Math.pow(Math.abs(ux), 1.88) * terrainHalfSpan;
      clipOffZ[i] = Math.sign(uz) * Math.pow(Math.abs(uz), 1.88) * terrainHalfSpan;
    }
  }

  const fillClipmapRows = (
    geo: THREE.BufferGeometry,
    cx: number,
    cz: number,
    startRow: number,
    endRow: number,
  ) => {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let row = startRow; row <= endRow; row++) {
      const rowOff = row * terrainCols;
      for (let col = 0; col < terrainCols; col++) {
        const i = rowOff + col;
        const wx = cx + clipOffX[i];
        const wz = cz + clipOffZ[i];
        const idx3 = i * 3;
        arr[idx3] = wx;
        arr[idx3 + 1] = getTerrainHeight(wx, wz, false);
        arr[idx3 + 2] = wz;
      }
    }
  };

  fillClipmapRows(terrainGeoA, 0, 0, 0, terrainSegs);
  terrainGeoA.attributes.position.needsUpdate = true;
  terrainGeoA.computeVertexNormals();
  terrainGeoA.computeBoundingSphere();

  const terrainMat = createTerrainShaderMaterial(
    palette,
    RWY28_FWD_X,
    RWY28_FWD_Z,
    RWY28_RIGHT_X,
    RWY28_RIGHT_Z,
    {
      rockDiff: v4TerrainPbr.cliffDiff,
      rockNor: v4TerrainPbr.cliffNor,
      rockDisp: v4TerrainPbr.cliffDisp,
      graniteDiff: v4TerrainPbr.graniteDiff,
      grassDiff: v4TerrainPbr.meadowDiff,
      grassNor: v4TerrainPbr.meadowNor,
      grassDisp: v4TerrainPbr.meadowDisp,
      alpineGrassDiff: v4TerrainPbr.alpineGrassDiff,
      snowDiff: v4TerrainPbr.snowDiff,
      snowNor: v4TerrainPbr.snowNor,
      snowDisp: v4TerrainPbr.snowDisp,
      snowAerialDiff: v4TerrainPbr.snowAerialDiff,
      sandDiff: v4TerrainPbr.beachDiff,
      forestDiff: v4TerrainPbr.forestDiff,
      soilDiff: v4TerrainPbr.soilDiff,
    },
  );
  const terrainMeshA = new THREE.Mesh(terrainGeoA, terrainMat);
  terrainMeshA.receiveShadow = true;
  terrainMeshA.frustumCulled = false;
  terrainMeshA.renderOrder = 2;
  root.add(terrainMeshA);

  const terrainMeshB = new THREE.Mesh(terrainGeoB, terrainMat);
  terrainMeshB.receiveShadow = true;
  terrainMeshB.frustumCulled = false;
  terrainMeshB.visible = false;
  terrainMeshB.renderOrder = 2;
  root.add(terrainMeshB);

  let activeTerrainIsA = true;
  let activeClipX = 0;
  let activeClipZ = 0;
  let stagingActive = false;
  let stagingTargetX = 0;
  let stagingTargetZ = 0;
  let stagingRow = 0;

  // Far-horizon 260 km x 260 km outer alpine/ocean skirt follows the clipmap seamlessly!
  const outerSkirtGeo = new THREE.RingGeometry(61500, 130000, 72, 14);
  outerSkirtGeo.rotateX(-Math.PI / 2);
  const skirtBaseX = new Float32Array(outerSkirtGeo.attributes.position.count);
  const skirtBaseZ = new Float32Array(outerSkirtGeo.attributes.position.count);
  {
    const skirtPos = outerSkirtGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < skirtPos.count; i++) {
      skirtBaseX[i] = skirtPos.getX(i);
      skirtBaseZ[i] = skirtPos.getZ(i);
    }
  }
  const updateOuterSkirt = (cx: number, cz: number) => {
    const skirtPos = outerSkirtGeo.attributes.position as THREE.BufferAttribute;
    const arr = skirtPos.array as Float32Array;
    for (let i = 0; i < skirtPos.count; i++) {
      const wx = cx + skirtBaseX[i];
      const wz = cz + skirtBaseZ[i];
      const idx3 = i * 3;
      arr[idx3] = wx;
      arr[idx3 + 1] = getTerrainHeight(wx, wz, false);
      arr[idx3 + 2] = wz;
    }
    skirtPos.needsUpdate = true;
    outerSkirtGeo.computeVertexNormals();
  };
  updateOuterSkirt(0, 0);
  const outerSkirtMesh = new THREE.Mesh(outerSkirtGeo, terrainMat);
  outerSkirtMesh.frustumCulled = false;
  outerSkirtMesh.renderOrder = 2;
  root.add(outerSkirtMesh);

  const updateDynamicTerrainClipmap = (px: number, pz: number) => {
    const dist = Math.hypot(px - activeClipX, pz - activeClipZ);
    const snapX = Math.round(px / 400) * 400;
    const snapZ = Math.round(pz / 400) * 400;

    // Large teleport / instant jump (> 5.2 km): immediately build & swap full high-detail clipmap!
    if (dist > 5200) {
      const targetGeo = activeTerrainIsA ? terrainGeoB : terrainGeoA;
      fillClipmapRows(targetGeo, snapX, snapZ, 0, terrainSegs);
      targetGeo.attributes.position.needsUpdate = true;
      targetGeo.computeVertexNormals();
      targetGeo.computeBoundingSphere();
      activeTerrainIsA = !activeTerrainIsA;
      terrainMeshA.visible = activeTerrainIsA;
      terrainMeshB.visible = !activeTerrainIsA;
      activeClipX = snapX;
      activeClipZ = snapZ;
      stagingActive = false;
      updateOuterSkirt(snapX, snapZ);
      return;
    }

    // Smooth continuous cruise: trigger background 16-row time-sliced rebuild when > 3.2 km from center
    if (!stagingActive && dist > 3200) {
      stagingActive = true;
      stagingTargetX = snapX;
      stagingTargetZ = snapZ;
      stagingRow = 0;
    }

    if (stagingActive) {
      const targetGeo = activeTerrainIsA ? terrainGeoB : terrainGeoA;
      const endRow = Math.min(terrainSegs, stagingRow + 15);
      fillClipmapRows(targetGeo, stagingTargetX, stagingTargetZ, stagingRow, endRow);
      stagingRow = endRow + 1;
      if (stagingRow > terrainSegs) {
        targetGeo.attributes.position.needsUpdate = true;
        targetGeo.computeVertexNormals();
        targetGeo.computeBoundingSphere();
        activeTerrainIsA = !activeTerrainIsA;
        terrainMeshA.visible = activeTerrainIsA;
        terrainMeshB.visible = !activeTerrainIsA;
        activeClipX = stagingTargetX;
        activeClipZ = stagingTargetZ;
        stagingActive = false;
        updateOuterSkirt(stagingTargetX, stagingTargetZ);
      }
    }
  };

  // 3B. Hyper-Realistic Photographed Multi-Species Forests (~10,200 SpeedTree-grade Fir & Broadleaf Trees)
  //     + Real CC0 Poly Haven 3D Photogrammetry Cliffs & Boulders + V4 Real 3D GPU-Instanced Grass Field!
  const floraAndRocks = buildHyperRealFloraAndCliffs(maxAnisotropy, initialPreset);
  root.add(floraAndRocks.root);

  const grassField = buildHyperRealGrassField(initialPreset, maxAnisotropy <= 1);
  root.add(grassField.root);

  // 3C. Titan Mega Power Plant (4 x 148m Hyperbolic Cooling Towers + Volumetric Steam Plumes,
  //     2 Reactor Domes, Turbine Hall, Refinery Flares, Pylons) + Valkyrie Hydro Dam + Grand Canyon Bridge!
  const powerPlantRig = buildPowerPlantAndInfrastructure(maxAnisotropy, initialPreset);
  root.add(powerPlantRig.root);

  // 4. V4 Photorealistic 3D Gerstner + Tessendorf 2D-FFT Ocean Mesh (112x112 radial-warped mesh following player!)
  //    Concentrates dense 3D wave vertex geometry around the aircraft & carrier at 3x lower vertex cost!
  const oceanFft = getOceanFftTextures(maxAnisotropy);
  const waterMat = createWaterShaderMaterial(palette, oceanFft);
  const oceanSegs = 112;
  const oceanGeo = new THREE.PlaneGeometry(2, 2, oceanSegs, oceanSegs);
  oceanGeo.rotateX(-Math.PI / 2);
  {
    const oPos = oceanGeo.attributes.position as THREE.BufferAttribute;
    const oHalfSpan = 120000;
    for (let i = 0; i < oPos.count; i++) {
      const ux = oPos.getX(i); // -1..+1
      const uz = oPos.getZ(i); // -1..+1
      // Steep cubic-radial warp concentrates tight 3D Gerstner wave resolution within 0..4 km around camera!
      const wx = Math.sign(ux) * Math.pow(Math.abs(ux), 2.35) * oHalfSpan;
      const wz = Math.sign(uz) * Math.pow(Math.abs(uz), 2.35) * oHalfSpan;
      oPos.setXYZ(i, wx, 0, wz);
    }
    oPos.needsUpdate = true;
    oceanGeo.computeBoundingSphere();
  }
  const waterMesh = new THREE.Mesh(oceanGeo, waterMat);
  waterMesh.position.set(0, -0.45, 0);
  waterMesh.frustumCulled = false;
  waterMesh.renderOrder = 4;
  root.add(waterMesh);

  // 4B. USS Dwight D. Eisenhower (CVN-69) Carrier Strike Group in the Southern Strait (0, 0, 7400)
  const carrierGroup = new THREE.Group();
  carrierGroup.position.set(MEGA_CARRIER_X, 0, MEGA_CARRIER_Z);
  root.add(carrierGroup);

  const deckAsphaltPbr = getPbrTextureSet('asphalt', maxAnisotropy, 3, 14);
  const carrierDeckMat = new THREE.MeshStandardMaterial({
    color: 0x3b4048,
    map: deckAsphaltPbr.map,
    normalMap: deckAsphaltPbr.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: deckAsphaltPbr.roughnessMap,
    roughness: 0.72,
    metalness: 0.22,
  });
  const hullSteelMat = new THREE.MeshStandardMaterial({
    color: 0x56606b,
    roughness: 0.62,
    metalness: 0.45,
  });

  // Fallback carrier hull & flight deck (replaced cleanly when Sketchfab CVN-69 GLB attaches)
  const fallbackCarrier = new THREE.Group();
  const hullBox = new THREE.Mesh(
    new THREE.BoxGeometry(CARRIER_BEAM_M * 0.68, MEGA_CARRIER_DECK_Y, CARRIER_LENGTH_M * 0.94),
    hullSteelMat,
  );
  hullBox.position.y = MEGA_CARRIER_DECK_Y * 0.5;
  fallbackCarrier.add(hullBox);

  const flightDeck = new THREE.Mesh(
    new THREE.BoxGeometry(CARRIER_BEAM_M, 1.4, CARRIER_LENGTH_M),
    carrierDeckMat,
  );
  flightDeck.position.y = MEGA_CARRIER_DECK_Y - 0.7;
  flightDeck.receiveShadow = true;
  fallbackCarrier.add(flightDeck);

  const islandMesh = new THREE.Mesh(new THREE.BoxGeometry(16, 44, 58), hullSteelMat);
  islandMesh.position.set(31, MEGA_CARRIER_DECK_Y + 22, 18);
  fallbackCarrier.add(islandMesh);
  carrierGroup.add(fallbackCarrier);

  // Async attach real Sketchfab USS Dwight D. Eisenhower (CVN-69) PBR Supercarrier GLB!
  // Pre-normalized to 333 m Nimitz-class scale with flight deck at Y = 0 (same mount as newYorkBuilder.ts!)
  void loadWorldAssetGlb('/models/cvn69.glb', maxAnisotropy, {
    roughness: 0.56,
    metalness: 0.34,
    envIntensity: 1.15,
    receiveShadow: true,
  }).then((loaded) => {
    if (!loaded) return;
    loaded.scene.position.set(0, MEGA_CARRIER_DECK_Y, 0);
    loaded.scene.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) c.renderOrder = 2;
    });
    fallbackCarrier.visible = false;
    carrierGroup.add(loaded.scene);
  });

  const dynamicWorldSkip = new Set<THREE.Object3D>();
  dynamicWorldSkip.add(fallbackCarrier);

  // 4 Parked Carrier Strike Fighters arrayed along the CVN-69 starboard deck apron
  for (let i = 0; i < 4; i++) {
    const deckJet = buildHostileFighter('su27', maxAnisotropy);
    deckJet.afterburnerMeshes.forEach((m) => (m.visible = false));
    deckJet.root.scale.setScalar(0.88);
    deckJet.root.position.set(22, MEGA_CARRIER_DECK_Y + 2.1, -92 + i * 32);
    deckJet.root.rotation.y = -Math.PI * 0.32;
    carrierGroup.add(deckJet.root);
    dynamicWorldSkip.add(deckJet.root);
  }

  // Crisp CVN-69 Deck Markings, Painted Bow "69" Numeral, Angled Landing Area & Rotating Island Radar
  const deckStripeMat = new THREE.MeshBasicMaterial({ color: 0xf6f7f9 });
  const deckYellowMat = new THREE.MeshBasicMaterial({ color: 0xffc83d });
  const centerDeckStripe = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, CARRIER_LENGTH_M - 32),
    deckStripeMat,
  );
  centerDeckStripe.rotation.x = -Math.PI / 2;
  centerDeckStripe.position.set(-4, MEGA_CARRIER_DECK_Y + 0.16, 0);
  carrierGroup.add(centerDeckStripe);

  // Angled 9-degree port landing runway centerline + white foul stripes
  const angledStrip = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 215), deckStripeMat);
  angledStrip.rotation.x = -Math.PI / 2;
  angledStrip.rotation.z = 0.155;
  angledStrip.position.set(-10.5, MEGA_CARRIER_DECK_Y + 0.18, 42);
  carrierGroup.add(angledStrip);

  for (const sx of [-CARRIER_BEAM_M * 0.44, CARRIER_BEAM_M * 0.44]) {
    const edgeStripe = new THREE.Mesh(
      new THREE.PlaneGeometry(0.75, CARRIER_LENGTH_M - 24),
      deckYellowMat,
    );
    edgeStripe.rotation.x = -Math.PI / 2;
    edgeStripe.position.set(sx, MEGA_CARRIER_DECK_Y + 0.16, 0);
    carrierGroup.add(edgeStripe);
  }

  // Painted white "69" Nimitz-class bow hull numeral on the forward flight deck!
  const numCanvas = document.createElement('canvas');
  numCanvas.width = 256;
  numCanvas.height = 256;
  const nCtx = numCanvas.getContext('2d');
  if (nCtx) {
    nCtx.clearRect(0, 0, 256, 256);
    nCtx.font = '900 170px sans-serif';
    nCtx.textAlign = 'center';
    nCtx.textBaseline = 'middle';
    nCtx.lineWidth = 14;
    nCtx.strokeStyle = 'rgba(18, 22, 28, 0.85)';
    nCtx.strokeText('69', 128, 134);
    nCtx.fillStyle = '#f2f5f8';
    nCtx.fillText('69', 128, 134);
  }
  const numTex = new THREE.CanvasTexture(numCanvas);
  numTex.colorSpace = THREE.SRGBColorSpace;
  const bowNumMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(22, 22),
    new THREE.MeshBasicMaterial({ map: numTex, transparent: true, depthWrite: false }),
  );
  bowNumMesh.rotation.x = -Math.PI / 2;
  bowNumMesh.position.set(14, MEGA_CARRIER_DECK_Y + 0.22, -124);
  bowNumMesh.renderOrder = 3;
  carrierGroup.add(bowNumMesh);

  // Rotating SPS-48E 3D Air-Search Radar Dish atop CVN-69 Island Mast
  const carrierRadarPivot = new THREE.Object3D();
  carrierRadarPivot.position.set(31, MEGA_CARRIER_DECK_Y + 51, 16);
  const radarDish = new THREE.Mesh(
    new THREE.BoxGeometry(8.5, 4.2, 1.1),
    new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.45, metalness: 0.45 }),
  );
  radarDish.rotation.x = -0.22;
  carrierRadarPivot.add(radarDish);
  carrierGroup.add(carrierRadarPivot);
  dynamicWorldSkip.add(carrierRadarPivot);

  // Jet Blast Deflectors (JBDs) & 4 Mk-7 Arrestor Wires
  const jbdMat = new THREE.MeshStandardMaterial({ color: 0x2f353d, roughness: 0.52, metalness: 0.65 });
  for (const jx of [-12, 8]) {
    const jbd = new THREE.Mesh(new THREE.BoxGeometry(11, 3.4, 0.7), jbdMat);
    jbd.position.set(jx, MEGA_CARRIER_DECK_Y + 1.4, 134);
    jbd.rotation.x = -0.58;
    carrierGroup.add(jbd);
  }
  const wireMat = new THREE.MeshBasicMaterial({ color: 0x16191f });
  for (let w = 0; w < 4; w++) {
    const wire = new THREE.Mesh(new THREE.BoxGeometry(32, 0.14, 0.24), wireMat);
    wire.position.set(-6, MEGA_CARRIER_DECK_Y + 0.12, 88 + w * 14);
    carrierGroup.add(wire);
  }

  // Animated 3D IFLOLS Optical Landing System ("Meatball") on port sponson
  const iflolsGroup = new THREE.Group();
  iflolsGroup.position.set(-CARRIER_BEAM_M * 0.5 - 3.5, MEGA_CARRIER_DECK_Y + 3.2, 42);
  const datumMat = new THREE.MeshBasicMaterial({ color: 0x22ff77 });
  const datumBar = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.45, 0.45), datumMat);
  iflolsGroup.add(datumBar);
  const meatballMat = new THREE.MeshBasicMaterial({ color: 0xffaa22 });
  const meatballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.68, 10, 10), meatballMat);
  iflolsGroup.add(meatballMesh);
  carrierGroup.add(iflolsGroup);
  dynamicWorldSkip.add(iflolsGroup);

  // 14 Animated C-13 Steam Catapult Plumes rising from the carrier bow tracks
  const catSteamMat = new THREE.MeshBasicMaterial({
    color: 0xeaf0f6,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const catSteamPuffs: THREE.Mesh[] = [];
  const catPuffGeo = new THREE.SphereGeometry(2.1, 8, 6);
  for (let i = 0; i < 14; i++) {
    const puff = new THREE.Mesh(catPuffGeo, catSteamMat);
    puff.position.set(i % 2 === 0 ? -12 : 8, MEGA_CARRIER_DECK_Y + 1.2, -110 + i * 16);
    carrierGroup.add(puff);
    catSteamPuffs.push(puff);
    dynamicWorldSkip.add(puff);
  }

  // Animated Turbulent Frothy Kelvin V-Wake trailing behind USS Eisenhower CVN-69 & DDG-51 Escorts
  const wakeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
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
      float wHash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }
      float wNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x),
          mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float wFbm(vec2 p) {
        float v = 0.0;
        v += 0.55 * wNoise(p);
        v += 0.30 * wNoise(p * 2.15 + vec2(4.3, -2.7));
        v += 0.15 * wNoise(p * 4.5 + vec2(-1.9, 6.1));
        return v;
      }
      void main() {
        float y = vUv.y; // 0 = stern, 1 = far astern
        float xRel = abs(vUv.x - 0.5);
        float spread = 0.13 + y * 0.35;
        vec2 flowUv = vec2(vUv.x * 16.0, y * 44.0 - uTime * 2.4);
        float frothA = wFbm(flowUv);
        float frothB = wFbm(flowUv * 2.3 + vec2(frothA * 1.4, -uTime * 1.6));
        float lacyFoam = smoothstep(0.32, 0.78, frothA * 0.58 + frothB * 0.42);
        float bubbleSpecks = smoothstep(0.46, 0.88, frothB);

        // Divergent Kelvin bow/stern wave crests with organic undulating width
        float armDist = abs(xRel - spread + (frothA - 0.5) * 0.045);
        float vArms = smoothstep(0.085, 0.0, armDist) * pow(1.0 - y, 0.85) * (0.35 + 0.65 * lacyFoam);

        // Churning aerated twin-screw propeller wash with turquoise subsurface tint + white foam lace
        float propEnvelope = smoothstep(0.11 + y * 0.09, 0.0, xRel) * pow(1.0 - y, 1.15);
        float propTurbulence = propEnvelope * (0.28 + 0.72 * lacyFoam);

        float alpha = clamp((vArms * 0.58 + propTurbulence * 0.76) * smoothstep(0.0, 0.045, y), 0.0, 0.78);
        if (alpha < 0.025) discard;
        // Aerated turquoise-emerald churn in deep wash -> crisp sunlit white breaking foam crests!
        vec3 churnTint = vec3(0.46, 0.68, 0.74);
        vec3 whiteFoam = vec3(0.93, 0.96, 0.99);
        vec3 col = mix(churnTint, whiteFoam, clamp(bubbleSpecks * 0.85 + vArms * 0.55, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const wakeMesh = new THREE.Mesh(new THREE.PlaneGeometry(175, 860), wakeMat);
  wakeMesh.rotation.x = -Math.PI / 2;
  wakeMesh.position.set(0, 0.15, CARRIER_LENGTH_M * 0.5 + 420);
  wakeMesh.renderOrder = 5;
  carrierGroup.add(wakeMesh);

  // Two High-Detail Arleigh Burke-Class Guided Missile Destroyers (DDG-51) flanking CVN-69!
  const navalHullLightMat = new THREE.MeshStandardMaterial({ color: 0x76818c, roughness: 0.54, metalness: 0.36 });
  const navalHullLowerMat = new THREE.MeshStandardMaterial({ color: 0x5d6873, roughness: 0.60, metalness: 0.38 });
  const navalBootTopMat = new THREE.MeshStandardMaterial({ color: 0x6b2622, roughness: 0.72, metalness: 0.16 });
  const navalDeckMat = new THREE.MeshStandardMaterial({ color: 0x383e46, roughness: 0.78, metalness: 0.22 });
  const navalBridgeGlassMat = new THREE.MeshStandardMaterial({ color: 0x0e1824, roughness: 0.12, metalness: 0.88 });
  const navalRadarFaceMat = new THREE.MeshStandardMaterial({ color: 0x454e58, roughness: 0.42, metalness: 0.55 });
  const navalWhiteMat = new THREE.MeshStandardMaterial({ color: 0xedf1f6, roughness: 0.40, metalness: 0.10 });
  const navalStackCapMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.75, metalness: 0.35 });

  for (const [ex, ez] of [
    [-640, 260],
    [720, -340],
  ] as const) {
    const ddg = new THREE.Group();
    ddg.position.set(ex, 0, ez);

    // Sculpted flared warship hull + red anti-fouling boot-top + sleek raked bow + weather deck
    const dBootTop = new THREE.Mesh(new THREE.BoxGeometry(19.4, 2.2, 122), navalBootTopMat);
    dBootTop.position.set(0, 0.9, 10);
    const dHullMid = new THREE.Mesh(new THREE.BoxGeometry(19.2, 9.2, 120), navalHullLightMat);
    dHullMid.position.set(0, 5.8, 12);
    const dBow = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 13.0, 48, 4), navalHullLightMat);
    dBow.rotation.x = -Math.PI / 2;
    dBow.rotation.z = Math.PI / 4;
    dBow.scale.set(0.74, 1, 0.46);
    dBow.position.set(0, 5.8, -68);
    const dBowBoot = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 12.6, 44, 4), navalBootTopMat);
    dBowBoot.rotation.x = -Math.PI / 2;
    dBowBoot.rotation.z = Math.PI / 4;
    dBowBoot.scale.set(0.72, 1, 0.14);
    dBowBoot.position.set(0, 1.0, -67);
    const dDeck = new THREE.Mesh(new THREE.BoxGeometry(18.4, 0.8, 118), navalDeckMat);
    dDeck.position.set(0, 10.6, 12);

    // Forward 5-inch Mk-45 stealth turret & elevated barrel + 32-cell Mk-41 VLS missile deck
    const dGunTurret = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.2, 5.4), navalHullLightMat);
    dGunTurret.position.set(0, 12.4, -50);
    const dGunBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 8.2, 6), jbdMat);
    dGunBarrel.rotation.x = Math.PI * 0.44;
    dGunBarrel.position.set(0, 13.0, -56);
    const dVls = new THREE.Mesh(new THREE.BoxGeometry(8.8, 1.3, 13.5), jbdMat);
    dVls.position.set(0, 11.4, -35);

    // Stepped Aegis SPY-1D octagonal deckhouse + 4 angled phased-array radar faces + wraparound bridge windows
    const dSuperBase = new THREE.Mesh(new THREE.BoxGeometry(15.2, 10.5, 58), navalHullLowerMat);
    dSuperBase.position.set(0, 16.0, 2);
    const dDeckhouse = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 10.6, 10.2, 8), navalHullLightMat);
    dDeckhouse.rotation.y = Math.PI / 8;
    dDeckhouse.position.set(0, 22.8, -14);
    // 4 SPY-1D octagonal flat phased-array radar panels mounted on the chamfered deckhouse corners
    for (const [rx, rz, ry] of [
      [-6.8, -20.6, -Math.PI * 0.25],
      [6.8, -20.6, Math.PI * 0.25],
      [-6.8, -7.4, -Math.PI * 0.75],
      [6.8, -7.4, Math.PI * 0.75],
    ] as const) {
      const spyPanel = new THREE.Mesh(new THREE.BoxGeometry(4.4, 4.0, 0.55), navalRadarFaceMat);
      spyPanel.position.set(rx, 21.6, rz);
      spyPanel.rotation.y = ry;
      ddg.add(spyPanel);
    }
    const dGlass = new THREE.Mesh(new THREE.BoxGeometry(13.2, 1.7, 9.2), navalBridgeGlassMat);
    dGlass.position.set(0, 25.4, -20.5);

    // Raked stealth lattice mast + yardarms + white SATCOM radomes + Phalanx CIWS mounts + twin heat-stained stacks
    const dMast = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 2.4, 25, 4), navalHullLightMat);
    dMast.position.set(0, 37.0, -10);
    dMast.rotation.x = 0.14;
    const dCross = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.65, 0.85), jbdMat);
    dCross.position.set(0, 40.5, -9);
    const dCross2 = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.55, 0.75), jbdMat);
    dCross2.position.set(0, 44.5, -8.2);
    const dRadomeFwd = new THREE.Mesh(new THREE.SphereGeometry(2.0, 10, 8), navalWhiteMat);
    dRadomeFwd.position.set(0, 29.4, -21);
    const dCiwsFwd = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 3.6, 8), navalWhiteMat);
    dCiwsFwd.position.set(0, 29.0, -24.5);
    const dCiwsAft = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 3.6, 8), navalWhiteMat);
    dCiwsAft.position.set(0, 22.8, 34);

    const dStack1 = new THREE.Mesh(new THREE.BoxGeometry(6.6, 8.2, 10.5), navalHullLightMat);
    dStack1.position.set(0, 24.4, 4);
    dStack1.rotation.x = -0.14;
    const dStack1Cap = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.8, 10.7), navalStackCapMat);
    dStack1Cap.position.set(0, 28.6, 3.4);
    const dStack2 = new THREE.Mesh(new THREE.BoxGeometry(6.2, 7.6, 9.8), navalHullLightMat);
    dStack2.position.set(0, 23.8, 22);
    dStack2.rotation.x = -0.14;
    const dStack2Cap = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.8, 10.0), navalStackCapMat);
    dStack2Cap.position.set(0, 27.8, 21.4);

    // Aft MH-60R Seahawk helicopter hangar doors + landing deck circle + painted white "H"
    const dHangar = new THREE.Mesh(new THREE.BoxGeometry(14.0, 7.4, 16.0), navalHullLowerMat);
    dHangar.position.set(0, 14.6, 34);
    const dHeloRing = new THREE.Mesh(new THREE.RingGeometry(4.6, 5.4, 18), deckYellowMat);
    dHeloRing.rotation.x = -Math.PI / 2;
    dHeloRing.position.set(0, 11.12, 55);
    const dHeloH1 = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 5.2), deckStripeMat);
    dHeloH1.rotation.x = -Math.PI / 2;
    dHeloH1.position.set(-1.6, 11.14, 55);
    const dHeloH2 = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 5.2), deckStripeMat);
    dHeloH2.rotation.x = -Math.PI / 2;
    dHeloH2.position.set(1.6, 11.14, 55);
    const dHeloHBar = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.85), deckStripeMat);
    dHeloHBar.rotation.x = -Math.PI / 2;
    dHeloHBar.position.set(0, 11.14, 55);

    const dWake = new THREE.Mesh(new THREE.PlaneGeometry(64, 420), wakeMat);
    dWake.rotation.x = -Math.PI / 2;
    dWake.position.set(0, 0.15, 276);

    ddg.add(
      dBootTop, dHullMid, dBow, dBowBoot, dDeck, dGunTurret, dGunBarrel, dVls,
      dSuperBase, dDeckhouse, dGlass, dMast, dCross, dCross2, dRadomeFwd, dCiwsFwd, dCiwsAft,
      dStack1, dStack1Cap, dStack2, dStack2Cap, dHangar, dHeloRing, dHeloH1, dHeloH2, dHeloHBar, dWake,
    );
    carrierGroup.add(ddg);
  }

  // Collapse static carrier deck markings, JBDs, arrestor wires & both DDG-51 escorts (~68 meshes -> ~11 draw calls!)
  mergeStaticSubtree(carrierGroup, {
    shouldSkip: (obj) => dynamicWorldSkip.has(obj),
    freezeMatrices: true,
  });

  // 4C. Emerald Strait Suspension Bridge (Real Sketchfab Brooklyn Bridge GLB spanning the East Strait!)
  const straitBridgeGroup = new THREE.Group();
  straitBridgeGroup.position.set(STRAIT_BRIDGE_X, 0, STRAIT_BRIDGE_Z);
  straitBridgeGroup.rotation.y = 0.24;
  root.add(straitBridgeGroup);

  void loadWorldAssetGlb('/models/brooklyn_bridge.glb', maxAnisotropy, {
    roughness: 0.72,
    metalness: 0.28,
    envIntensity: 0.95,
  }).then((loaded) => {
    if (!loaded) return;
    const b = new THREE.Box3().setFromObject(loaded.scene);
    const s = b.getSize(new THREE.Vector3());
    const targetSpan = 1280;
    const sc = targetSpan / Math.max(s.x, s.z, 1);
    loaded.scene.scale.setScalar(sc);
    loaded.scene.updateMatrixWorld(true);
    const sb = new THREE.Box3().setFromObject(loaded.scene);
    const c = sb.getCenter(new THREE.Vector3());
    loaded.scene.position.set(-c.x, -sb.min.y - 2.5, -c.z);
    straitBridgeGroup.add(loaded.scene);
  });

  // 4D. Coastal Lighthouse with Rotating Fresnel Beam on Emerald Bay Island (-6,800, +16,200)
  const lighthousePivot = new THREE.Object3D();
  const lhX = EMERALD_ISLAND_X;
  const lhZ = EMERALD_ISLAND_Z;
  const lhY = Math.max(20, getTerrainHeight(lhX, lhZ, false));
  const lighthouseGroup = new THREE.Group();
  lighthouseGroup.position.set(lhX, lhY - 2, lhZ);
  const lhTower = new THREE.Mesh(
    new THREE.CylinderGeometry(3.2, 5.4, 38, 14),
    new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.65 }),
  );
  lhTower.position.y = 19;
  const lhBand = new THREE.Mesh(
    new THREE.CylinderGeometry(4.0, 4.5, 11, 14),
    new THREE.MeshStandardMaterial({ color: 0xb52d26, roughness: 0.58 }),
  );
  lhBand.position.y = 22;
  const lhLantern = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xfff2c2 }),
  );
  lhLantern.position.y = 40;
  lighthousePivot.position.y = 40;
  const lhBeamMat = new THREE.MeshBasicMaterial({
    color: 0xffe9a8,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const lhBeamGeo = new THREE.ConeGeometry(14, 240, 12, 1, true);
  lhBeamGeo.rotateX(Math.PI / 2);
  lhBeamGeo.translate(0, 0, 120);
  const lhBeam1 = new THREE.Mesh(lhBeamGeo, lhBeamMat);
  const lhBeam2 = new THREE.Mesh(lhBeamGeo, lhBeamMat);
  lhBeam2.rotation.y = Math.PI;
  lighthousePivot.add(lhBeam1, lhBeam2);
  lighthouseGroup.add(lhTower, lhBand, lhLantern, lighthousePivot);
  root.add(lighthouseGroup);

  // 4E. Bayview Coastal Metropolis (-24,000, +16,500) — Full Real-Scale Skyscraper Cityscape 29 km SW!
  //     Uses real artist-built Sketchfab Manhattan skyline GLB + procedural high-rise facade shader + harbor piers!
  const metropolisGroup = new THREE.Group();
  metropolisGroup.position.set(METROPOLIS_X, METROPOLIS_Y, METROPOLIS_Z);
  root.add(metropolisGroup);

  const metropolisFacadeMat = createGtaCityBuildingShaderMaterial(palette, 3200);
  // Crisp coastal seawall apron & piers extending into Bayview Harbor
  const seawallMat = new THREE.MeshStandardMaterial({
    color: 0x3b4047,
    map: concretePbr.map,
    normalMap: concretePbr.normalMap,
    roughness: 0.82,
    metalness: 0.08,
  });
  const craneRedMat = new THREE.MeshStandardMaterial({ color: 0xc93b2b, roughness: 0.48, metalness: 0.35 });
  const craneWhiteMat = new THREE.MeshStandardMaterial({ color: 0xe6e8ec, roughness: 0.52, metalness: 0.20 });
  // Long concrete commercial harbor bulkhead quay + western granite breakwater embankment anchored cleanly into baybed
  const seawallQuay = new THREE.Mesh(new THREE.BoxGeometry(2240, 22.0, 145), seawallMat);
  seawallQuay.position.set(-140, -8.2, 2500);
  const westPromenade = new THREE.Mesh(new THREE.BoxGeometry(140, 20.0, 1380), seawallMat);
  westPromenade.position.set(-1240, -7.8, 1860);
  metropolisGroup.add(seawallQuay, westPromenade);

  const pierLampGeo = new THREE.SphereGeometry(2.4, 6, 6);
  const pierLampMat = new THREE.MeshBasicMaterial({ color: 0xffc66b });
  const shipNavRedMat = new THREE.MeshBasicMaterial({ color: 0xff3344 });
  const shipNavGreenMat = new THREE.MeshBasicMaterial({ color: 0x34f595 });
  const shipBridgeGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe49e });

  // High-mast harbor floodlight pole & dockside container stacks on Bayview commercial piers
  const containerColors = [0xb8382a, 0x265c80, 0xc97f26, 0x266e52, 0x45505e, 0x8e3b46];
  const containerMats = containerColors.map(
    (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.66, metalness: 0.24 }),
  );
  const mastPoleMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.55, metalness: 0.68 });
  const mastPoleGeo = new THREE.CylinderGeometry(0.45, 0.9, 26, 6);

  for (let p = 0; p < 6; p++) {
    const px = -700 + p * 280;
    const pier = new THREE.Mesh(new THREE.BoxGeometry(44, 18.0, 340), seawallMat);
    pier.position.set(px, -6.8, 2690);
    metropolisGroup.add(pier);

    // Elevated harbor high-mast sodium floodlights illuminating piers & container stacks at night
    for (const lz of [2555, 2680, 2815]) {
      const pole = new THREE.Mesh(mastPoleGeo, mastPoleMat);
      pole.position.set(px + (p % 2 === 0 ? -17 : 17), 15.0, lz);
      const lamp = new THREE.Mesh(pierLampGeo, pierLampMat);
      lamp.position.set(px + (p % 2 === 0 ? -17 : 17), 28.4, lz);
      metropolisGroup.add(pole, lamp);
    }

    // Dockside ISO intermodal container storage yards lined neatly on the piers
    for (let cy = 0; cy < 3; cy++) {
      const cH = 4.2 + ((p + cy) % 3) * 2.6;
      const yardStack = new THREE.Mesh(
        new THREE.BoxGeometry(11.5, cH, 36),
        containerMats[(p * 2 + cy) % containerMats.length],
      );
      yardStack.position.set(px + (cy === 1 ? 10 : -10), 2.2 + cH * 0.5, 2585 + cy * 56);
      metropolisGroup.add(yardStack);
    }

    // Towering Panamax Ship-to-Shore Container Gantry Crane straddling each deep-water pier!
    const gantry = new THREE.Group();
    gantry.position.set(px, 2.1, 2750);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(2.8, 48, 2.8), craneRedMat);
    legL.position.set(-11, 24, -12);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(2.8, 48, 2.8), craneRedMat);
    legR.position.set(11, 24, -12);
    const legL2 = new THREE.Mesh(new THREE.BoxGeometry(2.8, 48, 2.8), craneRedMat);
    legL2.position.set(-11, 24, 12);
    const legR2 = new THREE.Mesh(new THREE.BoxGeometry(2.8, 48, 2.8), craneRedMat);
    legR2.position.set(11, 24, 12);
    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(25, 2.6, 2.6), craneRedMat);
    crossBeam.position.set(0, 38, 0);
    const boom = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.4, 96), craneWhiteMat);
    boom.position.set(0, 46, 18);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(7.8, 4.6, 11.0), craneWhiteMat);
    cab.position.set(0, 50, -6);
    const craneBeacon = new THREE.Mesh(pierLampGeo, shipNavRedMat);
    craneBeacon.position.set(0, 54.5, -6);
    gantry.add(legL, legR, legL2, legR2, crossBeam, boom, cab, craneBeacon);
    metropolisGroup.add(gantry);
  }

  // Sculpted 230 m Panamax Ocean Container Ships (flared tapered bow, red bulbous forefoot, stepped bridge wings, funnel & multi-row ISO stacks!)
  const cargoHullMat = new THREE.MeshStandardMaterial({ color: 0x1d2733, roughness: 0.64, metalness: 0.36 });
  const cargoDeckMat = new THREE.MeshStandardMaterial({ color: 0x3f474f, roughness: 0.82, metalness: 0.14 });
  const cargoRedHullMat = new THREE.MeshStandardMaterial({ color: 0x7d231e, roughness: 0.68, metalness: 0.22 });
  const funnelMat = new THREE.MeshStandardMaterial({ color: 0xd96b27, roughness: 0.50, metalness: 0.26 });

  const buildShipHullGeo = (width: number, height: number, length: number): THREE.BufferGeometry => {
    const hw = width * 0.5;
    const hl = length * 0.5;
    const shape = new THREE.Shape();
    shape.moveTo(-hw * 0.78, -hl); // transom stern port
    shape.lineTo(hw * 0.78, -hl);  // transom stern stbd
    shape.lineTo(hw, -hl * 0.68);
    shape.lineTo(hw, hl * 0.58);
    shape.quadraticCurveTo(hw * 0.86, hl * 0.86, 0, hl); // pointed flared bow!
    shape.quadraticCurveTo(-hw * 0.86, hl * 0.86, -hw, hl * 0.58);
    shape.lineTo(-hw, -hl * 0.68);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
    geo.rotateX(Math.PI / 2);
    geo.translate(0, height, 0);
    geo.computeVertexNormals();
    return geo;
  };
  const panamaxHullGeo = buildShipHullGeo(32, 13.5, 228);
  const panamaxRedGeo = buildShipHullGeo(32.5, 4.2, 230);
  const panamaxDeckGeo = buildShipHullGeo(30.6, 1.0, 224);

  for (const [fx, fz, frot, seedOff] of [
    [-490, 2990, Math.PI * 0.44, 0],
    [540, 3060, -Math.PI * 0.40, 2],
  ] as const) {
    const ship = new THREE.Group();
    ship.position.set(fx, -6.4, fz);
    ship.rotation.y = frot;

    const fHull = new THREE.Mesh(panamaxHullGeo, cargoHullMat);
    const fWaterline = new THREE.Mesh(panamaxRedGeo, cargoRedHullMat);
    const fDeck = new THREE.Mesh(panamaxDeckGeo, cargoDeckMat);
    fDeck.position.y = 13.4;

    // Red hydrodynamic bulbous bow forefoot peeking cleanly at the waterline
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(4.2, 12, 10), cargoRedHullMat);
    bulb.scale.set(0.85, 0.72, 2.2);
    bulb.position.set(0, 2.2, 114);

    // Raised forecastle breakwater deck at bow
    const forecastle = new THREE.Mesh(new THREE.BoxGeometry(20, 4.2, 22), cargoHullMat);
    forecastle.position.set(0, 15.5, 92);

    // 5-deck white accommodation superstructure + overhanging navigation bridge wings + funnel + radar mast
    const superBase = new THREE.Mesh(new THREE.BoxGeometry(26, 20, 22), craneWhiteMat);
    superBase.position.set(0, 23.5, -66);
    const superUpper = new THREE.Mesh(new THREE.BoxGeometry(22, 10, 16), craneWhiteMat);
    superUpper.position.set(0, 38.5, -66);
    const bridgeWings = new THREE.Mesh(new THREE.BoxGeometry(36, 3.6, 6.5), craneWhiteMat);
    bridgeWings.position.set(0, 42.2, -62);
    const fWin = new THREE.Mesh(new THREE.BoxGeometry(22.4, 2.4, 1.6), shipBridgeGlowMat);
    fWin.position.set(0, 42.4, -58.4);
    const funnel = new THREE.Mesh(new THREE.BoxGeometry(6.8, 12, 9.5), funnelMat);
    funnel.position.set(0, 43.0, -79);
    const funnelCap = new THREE.Mesh(new THREE.BoxGeometry(7.0, 2.4, 9.7), cargoHullMat);
    funnelCap.position.set(0, 50.0, -79);
    const radarMast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.75, 14, 6), mastPoleMat);
    radarMast.position.set(0, 50.5, -63);
    const navPort = new THREE.Mesh(pierLampGeo, shipNavRedMat);
    navPort.position.set(-17.8, 44.5, -62);
    const navStbd = new THREE.Mesh(pierLampGeo, shipNavGreenMat);
    navStbd.position.set(17.8, 44.5, -62);
    const mastLamp = new THREE.Mesh(pierLampGeo, pierLampMat);
    mastLamp.position.set(0, 57.6, -63);

    ship.add(
      fHull,
      fWaterline,
      fDeck,
      bulb,
      forecastle,
      superBase,
      superUpper,
      bridgeWings,
      fWin,
      funnel,
      funnelCap,
      radarMast,
      navPort,
      navStbd,
      mastLamp,
    );

    // Multi-bay staggered rows of realistic colorful ISO shipping containers along fore & aft deck!
    for (let bay = 0; bay < 6; bay++) {
      const bz = -36 + bay * 21;
      for (const colIdx of [-1, 0, 1]) {
        const stackH = 5.5 + ((bay * 3 + colIdx + 5 + seedOff) % 4) * 2.8;
        const stack = new THREE.Mesh(
          new THREE.BoxGeometry(8.4, stackH, 17.5),
          containerMats[(bay * 2 + colIdx + 6 + seedOff) % containerMats.length],
        );
        stack.position.set(colIdx * 9.0, 14.0 + stackH * 0.5, bz);
        ship.add(stack);
      }
    }
    metropolisGroup.add(ship);
  }

  // Dense Mid-Rise Waterfront Commercial Towers & Harbor Logistics Ring (bridges harbor piers seamlessly into Midtown!)
  const metroFallbackGeo = new THREE.BoxGeometry(1, 1, 1);
  metroFallbackGeo.translate(0, 0.5, 0);
  const metroMidriseRing = new THREE.InstancedMesh(metroFallbackGeo, metropolisFacadeMat, 340);
  const mDummy = new THREE.Object3D();
  let mSeed = 40961;
  const mRand = () => {
    mSeed = (mSeed * 1664525 + 1013904223) >>> 0;
    return mSeed / 4294967296;
  };
  let ringIdx = 0;
  // Waterfront Battery Park / Embarcadero commercial & port district right behind the bulkhead quay (z=1620..2380)
  for (let i = 0; i < 120 && ringIdx < 120; i++) {
    const gx = (mRand() - 0.5) * 1680;
    const gz = 1620 + mRand() * 760;
    // Step heights down naturally toward the seawall piers (90 m near Midtown -> 24 m at port warehouses)
    const quayT = Math.max(0, Math.min(1, (2400 - gz) / 820));
    const h = 18 + mRand() * 28 + quayT * (24 + mRand() * 48);
    const w = 34 + mRand() * 42;
    const d = 34 + mRand() * 42;
    mDummy.position.set(gx, -1.0, gz);
    mDummy.rotation.set(0, 0, 0);
    mDummy.scale.set(w, h, d);
    mDummy.updateMatrix();
    metroMidriseRing.setMatrixAt(ringIdx++, mDummy.matrix);
  }
  // Outer urban & residential flanks wrapping the entire Bayview skyline
  for (let i = 0; i < 620 && ringIdx < 340; i++) {
    const ang = mRand() * Math.PI * 2;
    const radX = 760 + mRand() * 680;
    const radZ = 980 + mRand() * 1120;
    const gx = Math.cos(ang) * radX;
    const gz = Math.sin(ang) * radZ;
    if (gz > 2360) continue;
    const h = 22 + mRand() * 62;
    const w = 32 + mRand() * 40;
    const d = 32 + mRand() * 40;
    mDummy.position.set(gx, -1.0, gz);
    mDummy.rotation.set(0, 0, 0);
    mDummy.scale.set(w, h, d);
    mDummy.updateMatrix();
    metroMidriseRing.setMatrixAt(ringIdx++, mDummy.matrix);
  }
  metroMidriseRing.count = ringIdx;
  metroMidriseRing.instanceMatrix.needsUpdate = true;
  metroMidriseRing.computeBoundingSphere();
  metropolisGroup.add(metroMidriseRing);

  // Procedural downtown high-rise fallback (replaced seamlessly when nyc_manhattan.glb attaches!)
  const metroFallback = new THREE.InstancedMesh(metroFallbackGeo, metropolisFacadeMat, 110);
  for (let i = 0; i < 110; i++) {
    const gx = (mRand() - 0.5) * 1450;
    const gz = (mRand() - 0.5) * 2400;
    const core = Math.exp(-(gx * gx) / (580 * 580) - (gz * gz) / (950 * 950));
    const h = 48 + mRand() * 90 + core * (120 + mRand() * 240);
    const w = 36 + mRand() * 44;
    const d = 36 + mRand() * 44;
    mDummy.position.set(gx, 0, gz);
    mDummy.scale.set(w, h, d);
    mDummy.updateMatrix();
    metroFallback.setMatrixAt(i, mDummy.matrix);
  }
  metroFallback.instanceMatrix.needsUpdate = true;
  metroFallback.computeBoundingSphere();
  metropolisGroup.add(metroFallback);

  // Stream REAL artist-built Sketchfab Manhattan Skyscraper GLB into Bayview Coastal Metropolis (1 merged draw call!)
  void loadWorldAssetGlb('/models/nyc_manhattan.glb', maxAnisotropy, {
    roughness: 0.42,
    metalness: 0.35,
    envIntensity: 1.05,
    overrideMaterial: metropolisFacadeMat,
    mergeStatic: true,
  }).then((loaded) => {
    if (!loaded) return;
    const box = new THREE.Box3().setFromObject(loaded.scene);
    const size = box.getSize(new THREE.Vector3());
    const targetLen = 4600;
    const sc = targetLen / Math.max(size.x, size.z, 1);
    loaded.scene.scale.setScalar(sc);
    loaded.scene.updateMatrixWorld(true);
    const sb = new THREE.Box3().setFromObject(loaded.scene);
    const c = sb.getCenter(new THREE.Vector3());
    loaded.scene.position.set(-c.x, -sb.min.y - 1.5, -c.z);
    metroFallback.visible = false;
    metropolisGroup.add(loaded.scene);
  });

  // ===========================================================================
  // 2C. HORIZON CITY · SUNRISE BAY (+5,600, +6,200) — VIBRANT COASTAL DOWNTOWN,
  //     SPORTS STADIUM, ROTATING OBSERVATION FERRIS WHEEL, HELIPADS & LANDMARKS!
  // ===========================================================================
  const horizonCityGroup = new THREE.Group();
  horizonCityGroup.position.set(HORIZON_CITY_X, HORIZON_CITY_Y, HORIZON_CITY_Z);
  root.add(horizonCityGroup);

  const cityNeonCyanMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const cityNeonAmberMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  const cityHelipadMat = new THREE.MeshStandardMaterial({
    color: 0x16a34a,
    emissive: new THREE.Color(0x22c55e),
    emissiveIntensity: 0.75,
    roughness: 0.45,
  });
  const stadiumBeamMat = new THREE.MeshBasicMaterial({
    color: 0xfff3d4,
    transparent: true,
    opacity: palette.cityIntensity > 0.35 ? 0.14 : 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const stadiumLampMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e7,
    emissive: new THREE.Color(0xffefca),
    emissiveIntensity: palette.cityIntensity > 0.3 ? 3.2 : 0.4,
    roughness: 0.2,
  });

  // Waterfront seawall promenade & yacht marina piers along Horizon City's southern bayfront
  const hcQuay = new THREE.Mesh(new THREE.BoxGeometry(1680, 14.0, 92), seawallMat);
  hcQuay.position.set(0, -6.2, 860);
  horizonCityGroup.add(hcQuay);
  for (let p = 0; p < 5; p++) {
    const px = -560 + p * 280;
    const marinaPier = new THREE.Mesh(new THREE.BoxGeometry(24, 10.0, 210), seawallMat);
    marinaPier.position.set(px, -4.4, 995);
    horizonCityGroup.add(marinaPier);
    // Warm golden waterfront promenade lamps
    for (const lz of [900, 985, 1070]) {
      const pLamp = new THREE.Mesh(pierLampGeo, pierLampMat);
      pLamp.position.set(px + 9, 10.5, lz);
      horizonCityGroup.add(pLamp);
    }
    // White coastal yachts moored beside each marina finger pier
    const yachtHull = new THREE.Mesh(new THREE.BoxGeometry(7.5, 4.2, 24), craneWhiteMat);
    yachtHull.position.set(px + 22, -1.8, 1010 + (p % 2) * 32);
    const yachtCabin = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.2, 11), cargoHullMat);
    yachtCabin.position.set(px + 22, 1.4, 1007 + (p % 2) * 32);
    horizonCityGroup.add(yachtHull, yachtCabin);
  }

  // 175 Instanced GTA-6 Parallax Skyscrapers & Coastal High-Rises forming Horizon City Skyline
  const hcTowers = new THREE.InstancedMesh(metroFallbackGeo, metropolisFacadeMat, 175);
  let hcSeed = 77129;
  const hcRand = () => {
    hcSeed = (hcSeed * 1664525 + 1013904223) >>> 0;
    return hcSeed / 4294967296;
  };
  let hcIdx = 0;
  const hcHelipadCoords: Array<[number, number, number]> = [];
  const hcSpireCoords: Array<[number, number, number]> = [];
  for (let gx = -9; gx <= 9 && hcIdx < 175; gx++) {
    for (let gz = -7; gz <= 6 && hcIdx < 175; gz++) {
      const bx = gx * 98 + (hcRand() - 0.5) * 26;
      const bz = gz * 108 + (hcRand() - 0.5) * 24;
      const radial = Math.hypot(bx / 980, bz / 880);
      if (radial > 1.02) continue;
      // Leave clean open plazas for Horizon Arena Stadium (East +520, +180), Waterfront Ferris Wheel (0, +840), & Central Park (-440, -180)
      if (Math.hypot(bx - 520, bz - 180) < 210) continue;
      if (Math.hypot(bx, bz - 820) < 155) continue;
      if (Math.hypot(bx + 440, bz + 180) < 175) continue;
      // Leave clean clear pads for Sketchfab Hero Landmarks
      if (Math.hypot(bx - 10, bz + 120) < 95) continue;
      if (Math.hypot(bx - 210, bz + 260) < 95) continue;
      if (Math.hypot(bx + 210, bz + 40) < 95) continue;

      const core = Math.exp(-(bx * bx) / (460 * 460) - (bz * bz) / (440 * 440));
      const h = 28 + hcRand() * 58 + core * (125 + hcRand() * 175);
      const w = 34 + hcRand() * 34;
      const d = 34 + hcRand() * 36;
      mDummy.position.set(bx, -0.8, bz);
      mDummy.rotation.set(0, 0, 0);
      mDummy.scale.set(w, h, d);
      mDummy.updateMatrix();
      hcTowers.setMatrixAt(hcIdx++, mDummy.matrix);
      if (h > 145 && hcHelipadCoords.length < 8 && hcRand() > 0.52) {
        hcHelipadCoords.push([bx, h - 0.5, bz]);
      }
      if (h > 175 && hcSpireCoords.length < 14) {
        hcSpireCoords.push([bx, h, bz]);
      }
    }
  }
  hcTowers.count = hcIdx;
  hcTowers.instanceMatrix.needsUpdate = true;
  hcTowers.computeBoundingSphere();
  horizonCityGroup.add(hcTowers);

  // Illuminated Green Rooftop Helipads + Communications Spires across Horizon City
  const helipadRingGeo = new THREE.RingGeometry(8.5, 11.5, 20);
  helipadRingGeo.rotateX(-Math.PI / 2);
  const hBarVGeo = new THREE.BoxGeometry(1.8, 0.35, 10.5);
  const hBarHGeo = new THREE.BoxGeometry(6.8, 0.35, 1.8);
  for (const [hx, hy, hz] of hcHelipadCoords) {
    const pad = new THREE.Mesh(helipadRingGeo, cityHelipadMat);
    pad.position.set(hx, hy + 0.4, hz);
    const barL = new THREE.Mesh(hBarVGeo, cityHelipadMat);
    barL.position.set(hx - 3.2, hy + 0.45, hz);
    const barR = new THREE.Mesh(hBarVGeo, cityHelipadMat);
    barR.position.set(hx + 3.2, hy + 0.45, hz);
    const barM = new THREE.Mesh(hBarHGeo, cityHelipadMat);
    barM.position.set(hx, hy + 0.45, hz);
    horizonCityGroup.add(pad, barL, barR, barM);
  }
  const spireMastGeo = new THREE.CylinderGeometry(0.45, 1.35, 36, 6);
  for (const [sx, sy, sz] of hcSpireCoords) {
    const mast = new THREE.Mesh(spireMastGeo, mastPoleMat);
    mast.position.set(sx, sy + 18, sz);
    const crownRing = new THREE.Mesh(new THREE.BoxGeometry(24, 1.8, 24), sy > 215 ? cityNeonCyanMat : cityNeonAmberMat);
    crownRing.position.set(sx, sy - 2.2, sz);
    horizonCityGroup.add(mast, crownRing);
  }

  // Helper: Build Illuminated Coastal Sports Stadium + Rotating Giant Waterfront Ferris Wheel
  const ferrisWheelPivots: THREE.Group[] = [];
  const addStadiumAndFerrisWheel = (
    parent: THREE.Group,
    stadiumPos: [number, number],
    wheelPos: [number, number],
  ) => {
    // 1. Illuminated Sports Arena Stadium (elliptical concrete bowl, bright emerald pitch, 4 floodlight pylons + light beams!)
    const stadium = new THREE.Group();
    stadium.position.set(stadiumPos[0], 0, stadiumPos[1]);
    const bowlWall = new THREE.Mesh(
      new THREE.CylinderGeometry(114, 102, 34, 28, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.72, metalness: 0.14, side: THREE.DoubleSide }),
    );
    bowlWall.scale.set(1.18, 1, 0.92);
    bowlWall.position.y = 17;
    const roofCanopy = new THREE.Mesh(
      new THREE.TorusGeometry(106, 11.5, 10, 32),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.25 }),
    );
    roofCanopy.rotation.x = Math.PI / 2;
    roofCanopy.scale.set(1.18, 0.92, 0.45);
    roofCanopy.position.y = 35;
    const pitch = new THREE.Mesh(
      new THREE.PlaneGeometry(132, 90),
      new THREE.MeshStandardMaterial({
        color: 0x1e8e44,
        emissive: new THREE.Color(0x0b3a1c),
        emissiveIntensity: 0.65,
        roughness: 0.85,
      }),
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.y = 1.1;
    const midLine = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 88), craneWhiteMat);
    midLine.rotation.x = -Math.PI / 2;
    midLine.position.y = 1.25;
    const centerCircle = new THREE.Mesh(new THREE.RingGeometry(11.5, 12.8, 24), craneWhiteMat);
    centerCircle.rotation.x = -Math.PI / 2;
    centerCircle.position.y = 1.25;
    stadium.add(bowlWall, roofCanopy, pitch, midLine, centerCircle);

    // 4 Towering Corner Floodlight Pylons + Additive Night Sky Light Cones
    for (const [fx, fz] of [[-96, -72], [96, -72], [-96, 72], [96, 72]] as const) {
      const pylon = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.4, 66, 8), mastPoleMat);
      pylon.position.set(fx, 33, fz);
      const lampBank = new THREE.Mesh(new THREE.BoxGeometry(16, 7.5, 4.2), stadiumLampMat);
      lampBank.position.set(fx, 67, fz);
      lampBank.lookAt(stadiumPos[0], 10, stadiumPos[1]);
      const beamCone = new THREE.Mesh(new THREE.ConeGeometry(42, 85, 12, 1, true), stadiumBeamMat);
      beamCone.position.set(fx * 0.62, 34, fz * 0.62);
      beamCone.rotation.z = fx > 0 ? 0.46 : -0.46;
      beamCone.rotation.x = fz > 0 ? -0.38 : 0.38;
      stadium.add(pylon, lampBank, beamCone);
    }
    parent.add(stadium);

    // 2. Giant 118 m Waterfront Observation Ferris Wheel (A-Frame Legs, Spoked Steel Wheel, Glowing LED Rim & 16 Pods!)
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(wheelPos[0], 0, wheelPos[1]);
    for (const side of [-1, 1] as const) {
      const legA = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.5, 74, 8), craneWhiteMat);
      legA.position.set(side * 12, 35, -14);
      legA.rotation.x = 0.22;
      const legB = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.5, 74, 8), craneWhiteMat);
      legB.position.set(side * 12, 35, 14);
      legB.rotation.x = -0.22;
      wheelGroup.add(legA, legB);
    }
    const wheelPivot = new THREE.Group();
    wheelPivot.position.set(0, 68, 0);
    const outerRim = new THREE.Mesh(new THREE.TorusGeometry(48, 1.8, 10, 40), craneWhiteMat);
    const neonRim = new THREE.Mesh(new THREE.TorusGeometry(45.5, 0.95, 8, 40), cityNeonCyanMat);
    const innerRim = new THREE.Mesh(new THREE.TorusGeometry(26, 1.0, 8, 32), cityNeonAmberMat);
    wheelPivot.add(outerRim, neonRim, innerRim);
    for (let s = 0; s < 16; s++) {
      const a = (s / 16) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 96, 6), craneWhiteMat);
      spoke.rotation.z = a;
      wheelPivot.add(spoke);
      const pod = new THREE.Mesh(
        new THREE.SphereGeometry(2.6, 8, 6),
        s % 2 === 0 ? cityNeonAmberMat : cityNeonCyanMat,
      );
      pod.position.set(Math.cos(a) * 48, Math.sin(a) * 48, 0);
      wheelPivot.add(pod);
    }
    wheelGroup.add(wheelPivot);
    ferrisWheelPivots.push(wheelPivot);
    dynamicWorldSkip.add(wheelPivot);
    parent.add(wheelGroup);
  };

  addStadiumAndFerrisWheel(horizonCityGroup, [520, 180], [0, 845]);
  addStadiumAndFerrisWheel(metropolisGroup, [960, 1480], [-880, 2410]);

  // Stream Real Bundled Sketchfab Architectural Landmarks into Horizon City & Bayview Metropolis!
  const attachCityLandmarkGlb = (
    parent: THREE.Group,
    url: string,
    x: number,
    z: number,
    targetHeightM: number,
    rotY = 0,
    useCityFacadeShader = false,
  ) => {
    void loadWorldAssetGlb(url, maxAnisotropy, {
      roughness: 0.42,
      metalness: 0.36,
      envIntensity: 1.0,
      overrideMaterial: useCityFacadeShader ? metropolisFacadeMat : undefined,
      mergeStatic: true,
    }).then((loaded) => {
      if (!loaded) return;
      const box = new THREE.Box3().setFromObject(loaded.scene);
      const size = box.getSize(new THREE.Vector3());
      const sc = targetHeightM / Math.max(size.y, 1);
      loaded.scene.scale.setScalar(sc);
      loaded.scene.updateMatrixWorld(true);
      const sb = new THREE.Box3().setFromObject(loaded.scene);
      const c = sb.getCenter(new THREE.Vector3());
      loaded.scene.position.set(x - c.x, -sb.min.y - 0.8, z - c.z);
      loaded.scene.rotation.y = rotY;
      parent.add(loaded.scene);
    });
  };

  // Horizon City Landmark Quartet (World Trade Center Spire, Empire State, Chrysler Crown, Waterfront Liberty)
  attachCityLandmarkGlb(horizonCityGroup, '/models/wtc.glb', 10, -120, 420, 0.25, true);
  attachCityLandmarkGlb(horizonCityGroup, '/models/empire_state.glb', 210, -260, 355, -0.15, true);
  attachCityLandmarkGlb(horizonCityGroup, '/models/chrysler.glb', -210, -40, 295, 0.4, true);
  attachCityLandmarkGlb(horizonCityGroup, '/models/statue_liberty.glb', -540, 860, 88, 0.45, false);
  // Bayview Coastal Metropolis Hero Landmark Spires
  attachCityLandmarkGlb(metropolisGroup, '/models/wtc.glb', 180, -320, 510, 0.1, true);
  attachCityLandmarkGlb(metropolisGroup, '/models/empire_state.glb', -260, -760, 420, 0, true);

  // Glowing crimson FAA rooftop obstruction beacons across Bayview & Horizon City spires
  const metroBeacons: THREE.Mesh[] = [];
  const mbGeo = new THREE.SphereGeometry(2.6, 8, 8);
  const mbMat = new THREE.MeshBasicMaterial({ color: 0xff2b38 });
  for (const [bx, by, bz] of [
    [0, 445, -180],
    [-260, 390, 420],
    [340, 355, 680],
    [-420, 310, -760],
    [290, 330, -540],
  ] as const) {
    const b = new THREE.Mesh(mbGeo, mbMat);
    b.position.set(bx, by, bz);
    metropolisGroup.add(b);
    metroBeacons.push(b);
    dynamicWorldSkip.add(b);
  }

  // Batch ~300 static piers, gantry cranes, container ships, stadiums, helipads & spires into ~24 draw calls!
  mergeStaticSubtree(metropolisGroup, {
    shouldSkip: (obj) => dynamicWorldSkip.has(obj),
    freezeMatrices: true,
  });
  mergeStaticSubtree(horizonCityGroup, {
    shouldSkip: (obj) => dynamicWorldSkip.has(obj),
    freezeMatrices: true,
  });

  // 5. VAPO Runway 28 Complex Group (rotated strictly along heading 280°)
  const airbaseGroup = new THREE.Group();
  airbaseGroup.rotation.y = RWY28_YAW_RAD;
  root.add(airbaseGroup);

  const rwyTextures = createRunway28Textures(maxAnisotropy);
  const rwyMat = new THREE.MeshStandardMaterial({
    color: 0xa2aab2,
    map: rwyTextures.map,
    normalMap: asphaltPbr.normalMap,
    normalScale: new THREE.Vector2(0.70, 0.70),
    roughnessMap: rwyTextures.roughnessMap,
    roughness: 0.78,
    metalness: 0.05,
    envMapIntensity: 0.52,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const runwayMesh = new THREE.Mesh(new THREE.PlaneGeometry(RUNWAY_WIDTH_M, RUNWAY_LENGTH_M), rwyMat);
  runwayMesh.rotation.x = -Math.PI / 2;
  runwayMesh.position.y = 0.08;
  runwayMesh.receiveShadow = true;
  runwayMesh.renderOrder = 1;
  airbaseGroup.add(runwayMesh);

  // Graded paved asphalt/gravel Runway 28 shoulders framing both sides seamlessly into airfield grass
  const rwyShoulderMat = new THREE.MeshStandardMaterial({
    color: 0x3b4047,
    map: asphaltPbr.map,
    normalMap: asphaltPbr.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.88,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  for (const sx of [-(RUNWAY_WIDTH_M * 0.5 + 4.5), RUNWAY_WIDTH_M * 0.5 + 4.5]) {
    const shoulder = new THREE.Mesh(new THREE.PlaneGeometry(9.2, RUNWAY_LENGTH_M + 40), rwyShoulderMat);
    shoulder.rotation.x = -Math.PI / 2;
    shoulder.position.set(sx, 0.05, 0);
    shoulder.receiveShadow = true;
    shoulder.renderOrder = 1;
    airbaseGroup.add(shoulder);
  }

  // Parallel Taxiway, Connector Ramps & Alert Apron with real CC0 weathered asphalt PBR
  const taxiMat = new THREE.MeshStandardMaterial({
    color: 0x626872,
    map: taxiAsphaltPbr.map,
    normalMap: taxiAsphaltPbr.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: taxiAsphaltPbr.roughnessMap,
    roughness: 0.64,
    metalness: 0.12,
    envMapIntensity: 1.15,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const parallelTaxiway = new THREE.Mesh(new THREE.PlaneGeometry(24, RUNWAY_LENGTH_M - 120), taxiMat);
  parallelTaxiway.rotation.x = -Math.PI / 2;
  parallelTaxiway.position.set(132, 0.06, 0);
  parallelTaxiway.receiveShadow = true;
  parallelTaxiway.renderOrder = 1;
  airbaseGroup.add(parallelTaxiway);

  for (const zConn of [-1140, -480, 480, 1140]) {
    const conn = new THREE.Mesh(new THREE.PlaneGeometry(110, 24), taxiMat);
    conn.rotation.x = -Math.PI / 2;
    conn.position.set(76, 0.065, zConn);
    conn.renderOrder = 1;
    airbaseGroup.add(conn);
  }

  // Photorealistic Weathered Military Concrete Alert Apron (slab expansion joints, jet oil stains, tire arcs & grime!)
  const apronCanvas = document.createElement('canvas');
  apronCanvas.width = 1024;
  apronCanvas.height = 1024;
  const apCtx = apronCanvas.getContext('2d')!;
  apCtx.fillStyle = '#5a6066';
  apCtx.fillRect(0, 0, 1024, 1024);
  const slabs = 16;
  const slabSz = 1024 / slabs;
  let apSeed = 9182;
  const apRand = () => {
    apSeed = (apSeed * 1664525 + 1013904223) >>> 0;
    return apSeed / 4294967296;
  };
  for (let sy = 0; sy < slabs; sy++) {
    for (let sx = 0; sx < slabs; sx++) {
      const tone = 68 + Math.floor(apRand() * 34);
      const warm = Math.floor(apRand() * 9) - 4;
      apCtx.fillStyle = `rgb(${tone + warm},${tone + 2},${tone + 4})`;
      apCtx.fillRect(sx * slabSz + 3, sy * slabSz + 3, slabSz - 5, slabSz - 5);
      // Bold dark tarred expansion joint seams between concrete slabs (clearly legible from 42m altitude!)
      apCtx.strokeStyle = 'rgba(12,15,18,0.90)';
      apCtx.lineWidth = 4;
      apCtx.strokeRect(sx * slabSz + 1.5, sy * slabSz + 1.5, slabSz - 3, slabSz - 3);
      // Random jet fuel / hydraulic oil puddle stains & exhaust scorch streaks
      if (apRand() > 0.52) {
        const ox = (sx + 0.25 + apRand() * 0.5) * slabSz;
        const oy = (sy + 0.25 + apRand() * 0.5) * slabSz;
        const rad = 16 + apRand() * 28;
        const og = apCtx.createRadialGradient(ox, oy, 2, ox, oy, rad);
        og.addColorStop(0, 'rgba(14,16,18,0.58)');
        og.addColorStop(0.6, 'rgba(22,24,26,0.24)');
        og.addColorStop(1, 'rgba(22,24,26,0.0)');
        apCtx.fillStyle = og;
        apCtx.beginPath();
        apCtx.arc(ox, oy, rad, 0, Math.PI * 2);
        apCtx.fill();
      }
    }
  }
  // Fine weathered concrete aggregate speckle + tire rubber turn marks
  for (let i = 0; i < 6500; i++) {
    const x = Math.floor(apRand() * 1024);
    const y = Math.floor(apRand() * 1024);
    const a = 0.06 + apRand() * 0.09;
    apCtx.fillStyle = apRand() > 0.5 ? `rgba(215,220,225,${a})` : `rgba(14,18,22,${a})`;
    apCtx.fillRect(x, y, 2, 2);
  }
  apCtx.strokeStyle = 'rgba(16,18,20,0.46)';
  apCtx.lineWidth = 7;
  for (let t = 0; t < 12; t++) {
    const ty = 55 + t * 84;
    apCtx.beginPath();
    apCtx.moveTo(0, ty);
    apCtx.quadraticCurveTo(512, ty + (t % 2 === 0 ? 36 : -30), 1024, ty);
    apCtx.stroke();
  }
  const apronTex = new THREE.CanvasTexture(apronCanvas);
  apronTex.colorSpace = THREE.SRGBColorSpace;
  apronTex.wrapS = THREE.RepeatWrapping;
  apronTex.wrapT = THREE.RepeatWrapping;
  apronTex.repeat.set(2, 6);
  apronTex.anisotropy = Math.min(maxAnisotropy, 16);

  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x7a828b,
    map: apronTex,
    normalMap: taxiAsphaltPbr.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: taxiAsphaltPbr.roughnessMap,
    roughness: 0.86,
    metalness: 0.04,
    envMapIntensity: 0.34,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const apron = new THREE.Mesh(new THREE.PlaneGeometry(175, 580), apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(225, 0.06, 360);
  apron.receiveShadow = true;
  apron.renderOrder = 1;
  airbaseGroup.add(apron);

  // Graded compacted dark asphalt/gravel overrun shoulders flanking Runway 28 & Alert Apron perimeter (breaks harsh tarmac-to-grass seams!)
  const shoulderMat = new THREE.MeshStandardMaterial({
    color: 0x3b3832,
    map: taxiAsphaltPbr.map,
    normalMap: taxiAsphaltPbr.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  for (const sx of [-(RUNWAY_WIDTH_M * 0.5 + 4.5), RUNWAY_WIDTH_M * 0.5 + 4.5]) {
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(9.0, RUNWAY_LENGTH_M + 40), shoulderMat);
    sh.rotation.x = -Math.PI / 2;
    sh.position.set(sx, 0.042, 0);
    sh.receiveShadow = true;
    sh.renderOrder = 1;
    airbaseGroup.add(sh);
  }
  // Weathered gravel/asphalt transition skirt wrapping Alert Apron hillside & north/south ends
  const apronEastSkirt = new THREE.Mesh(new THREE.PlaneGeometry(14, 594), shoulderMat);
  apronEastSkirt.rotation.x = -Math.PI / 2;
  apronEastSkirt.position.set(318, 0.046, 360);
  apronEastSkirt.receiveShadow = true;
  apronEastSkirt.renderOrder = 1;
  airbaseGroup.add(apronEastSkirt);
  for (const az of [66, 654]) {
    const apronEndSkirt = new THREE.Mesh(new THREE.PlaneGeometry(188, 12), shoulderMat);
    apronEndSkirt.rotation.x = -Math.PI / 2;
    apronEndSkirt.position.set(228, 0.046, az);
    apronEndSkirt.receiveShadow = true;
    apronEndSkirt.renderOrder = 1;
    airbaseGroup.add(apronEndSkirt);
  }

  // Crisp painted ICAO yellow taxiway centerline stripes & alert apron parking stand lines
  const taxiStripeMat = new THREE.MeshStandardMaterial({
    color: 0xe6b422,
    roughness: 0.72,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const taxiCenterLine = new THREE.Mesh(new THREE.PlaneGeometry(0.65, RUNWAY_LENGTH_M - 160), taxiStripeMat);
  taxiCenterLine.rotation.x = -Math.PI / 2;
  taxiCenterLine.position.set(132, 0.085, 0);
  airbaseGroup.add(taxiCenterLine);

  for (const zConn of [-1140, -480, 480, 1140]) {
    const connLine = new THREE.Mesh(new THREE.PlaneGeometry(104, 0.65), taxiStripeMat);
    connLine.rotation.x = -Math.PI / 2;
    connLine.position.set(76, 0.088, zConn);
    airbaseGroup.add(connLine);
  }

  for (let stand = 0; stand < 6; stand++) {
    const sz = 140 + stand * 84;
    const standLine = new THREE.Mesh(new THREE.PlaneGeometry(78, 0.55), taxiStripeMat);
    standLine.rotation.x = -Math.PI / 2;
    standLine.position.set(220, 0.085, sz);
    airbaseGroup.add(standLine);
  }

  // 6. Authentic Night Runway & Taxiway Lighting with Yellow Frangible Stanchions (InstancedMesh for 60 FPS!)
  const lightBulbGeo = new THREE.SphereGeometry(0.42, 6, 6);
  const stanchionGeo = new THREE.CylinderGeometry(0.10, 0.16, 0.65, 6);
  const stanchionMat = new THREE.MeshStandardMaterial({ color: 0xd4a428, roughness: 0.52, metalness: 0.45 });
  const addInstancedLights = (positions: Array<[number, number, number]>, colorHex: number, withPosts = false) => {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    const im = new THREE.InstancedMesh(lightBulbGeo, mat, positions.length);
    const posts = withPosts ? new THREE.InstancedMesh(stanchionGeo, stanchionMat, positions.length) : null;
    const dummy = new THREE.Object3D();
    positions.forEach(([lx, ly, lz], idx) => {
      dummy.position.set(lx, ly, lz);
      dummy.updateMatrix();
      im.setMatrixAt(idx, dummy.matrix);
      if (posts) {
        dummy.position.set(lx, ly * 0.5, lz);
        dummy.updateMatrix();
        posts.setMatrixAt(idx, dummy.matrix);
      }
    });
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    airbaseGroup.add(im);
    if (posts) {
      posts.instanceMatrix.needsUpdate = true;
      posts.computeBoundingSphere();
      airbaseGroup.add(posts);
    }
  };

  const whiteEdgeLights: Array<[number, number, number]> = [];
  const amberEdgeLights: Array<[number, number, number]> = [];
  const centerLights: Array<[number, number, number]> = [];
  const greenThreshLights: Array<[number, number, number]> = [];
  const blueTaxiLights: Array<[number, number, number]> = [];

  const halfL = RUNWAY_LENGTH_M * 0.5;
  for (let z = -halfL + 40; z <= halfL - 40; z += 65) {
    if (z < -halfL + 600) {
      amberEdgeLights.push([-25.5, 0.68, z], [25.5, 0.68, z]);
    } else {
      whiteEdgeLights.push([-25.5, 0.68, z], [25.5, 0.68, z]);
    }
    centerLights.push([0, 0.18, z]);
  }
  for (let x = -22; x <= 22; x += 4.4) {
    greenThreshLights.push([x, 0.52, halfL - 6]);
    amberEdgeLights.push([x, 0.52, -halfL + 6]);
  }
  for (let z = -halfL + 90; z <= halfL - 90; z += 78) {
    blueTaxiLights.push([118, 0.58, z], [146, 0.58, z]);
  }

  addInstancedLights(whiteEdgeLights, 0xf8fbff, true);
  addInstancedLights(amberEdgeLights, 0xffaa33, true);
  addInstancedLights(centerLights, 0xdbe9ff, false);
  addInstancedLights(greenThreshLights, 0x22ff88, true);
  addInstancedLights(blueTaxiLights, 0x3b82f6, true);

  // 4-Light PAPI Glideslope Indicator inside Realistic Louvered Matte-Black Steel Optical Housings!
  const papiLights: THREE.MeshStandardMaterial[] = [];
  const papiCaseMat = new THREE.MeshStandardMaterial({ color: 0x1b1f25, roughness: 0.62, metalness: 0.55 });
  const papiLegMat = new THREE.MeshStandardMaterial({ color: 0xd4a428, roughness: 0.52, metalness: 0.45 });
  for (let i = 0; i < 4; i++) {
    const px = -34 - i * 4.2;
    const pz = halfL - 320;
    const casing = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.72, 1.35), papiCaseMat);
    casing.position.set(px, 0.78, pz);
    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.55, 6), papiLegMat);
    legL.position.set(px - 0.55, 0.28, pz);
    const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.55, 6), papiLegMat);
    legR.position.set(px + 0.55, 0.28, pz);
    const mat = new THREE.MeshStandardMaterial({
      color: i < 2 ? 0xffffff : 0xff2b2b,
      emissive: i < 2 ? 0xffffff : 0xff2b2b,
      emissiveIntensity: 1.55,
      roughness: 0.18,
    });
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.36), mat);
    lens.position.set(px, 0.78, pz + 0.70);
    airbaseGroup.add(casing, legL, legR, lens);
    papiLights.push(mat);
    dynamicWorldSkip.add(lens);
  }

  // Racing ALSF-2 "Rabbit" Sequenced Approach Strobes
  const rabbitStrobes: THREE.Mesh[] = [];
  const strobeGeo = new THREE.SphereGeometry(1.05, 8, 8);
  const alsfBarGeo = new THREE.SphereGeometry(0.58, 6, 6);
  const alsfBarMat = new THREE.MeshBasicMaterial({ color: 0xffd194 });
  for (let i = 0; i < 14; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const m = new THREE.Mesh(strobeGeo, mat);
    m.position.set(0, 1.8, halfL + 65 + (13 - i) * 62);
    airbaseGroup.add(m);
    rabbitStrobes.push(m);
    dynamicWorldSkip.add(m);

    if (i % 3 === 0) {
      for (const sx of [-14, -7, 7, 14]) {
        const bar = new THREE.Mesh(alsfBarGeo, alsfBarMat);
        bar.position.set(sx, 1.5, m.position.z);
        airbaseGroup.add(bar);
      }
    }
  }

  // Distance-Remaining Signs ('8' down to '1') mounted on realistic frangible steel pedestals
  for (let n = 8; n >= 1; n--) {
    const zPos = halfL - (9 - n) * 280;
    const signTex = createDistanceSignTexture(n);
    const signMat = new THREE.MeshBasicMaterial({ map: signTex });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(3.0, 3.0, 0.32), signMat);
    sign.position.set(32, 1.95, zPos);
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.75, 6), papiCaseMat);
    postL.position.set(31.1, 0.38, zPos);
    const postR = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.75, 6), papiCaseMat);
    postR.position.set(32.9, 0.38, zPos);
    airbaseGroup.add(sign, postL, postR);
  }

  // 7. Photorealistic Military Hardened Aircraft Shelters (HAS) — Weathered Plant-Concrete Arch Vaults,
  //    Armored Corrugated Steel Blast Doors, Rusted Exhaust Chimneys, Earth Berms & Apron Floodlights!
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x8e9296,
    map: plantConcretePbr.map,
    normalMap: plantConcretePbr.normalMap,
    normalScale: new THREE.Vector2(1.18, 1.18),
    roughnessMap: plantConcretePbr.roughnessMap,
    roughness: 0.90,
    metalness: 0.05,
  });
  const concreteDarkMat = new THREE.MeshStandardMaterial({
    color: 0x5c6066,
    map: concretePbr.map,
    normalMap: concretePbr.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: concretePbr.roughnessMap,
    roughness: 0.92,
    metalness: 0.08,
  });
  const blastDoorMat = new THREE.MeshStandardMaterial({
    color: 0x626c75,
    map: corrugatedPbr.map,
    normalMap: corrugatedPbr.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: corrugatedPbr.roughnessMap,
    roughness: 0.52,
    metalness: 0.64,
  });
  const rustSteelMat = new THREE.MeshStandardMaterial({
    color: 0x7c5a46,
    map: rustPbr.map,
    normalMap: rustPbr.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: rustPbr.roughnessMap,
    roughness: 0.78,
    metalness: 0.42,
  });
  const brushedFuelTankMat = new THREE.MeshStandardMaterial({
    color: 0xb6bdc4,
    map: metalPbr.map,
    normalMap: metalPbr.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: metalPbr.roughnessMap,
    roughness: 0.58,
    metalness: 0.48,
  });
  const darkBayMat = new THREE.MeshStandardMaterial({
    color: 0x121519,
    roughness: 0.95,
    metalness: 0.15,
  });
  const hazardStripeMat = new THREE.MeshStandardMaterial({
    color: 0xd99b26,
    roughness: 0.58,
    metalness: 0.18,
  });
  const warmBayLightMat = new THREE.MeshStandardMaterial({
    color: 0xffe4b0,
    emissive: 0xffb85c,
    emissiveIntensity: 1.4,
    roughness: 0.25,
  });
  const bermGrassMat = new THREE.MeshStandardMaterial({
    color: 0x4b5c34,
    roughness: 0.95,
    metalness: 0.0,
  });

  // Smooth multi-segment concrete arch vault + extruded exterior reinforcing arch ribs!
  const archShape = new THREE.Shape();
  archShape.moveTo(-13.6, 0);
  archShape.absarc(0, 0, 13.6, Math.PI, 0, true);
  archShape.lineTo(13.6, 0);
  archShape.closePath();
  const hasGeo = new THREE.ExtrudeGeometry(archShape, { depth: 28, bevelEnabled: false, curveSegments: 24 });
  hasGeo.translate(0, 0, -14);

  const ribShape = new THREE.Shape();
  ribShape.moveTo(-14.25, 0);
  ribShape.absarc(0, 0, 14.25, Math.PI, 0, true);
  ribShape.lineTo(13.4, 0);
  ribShape.absarc(0, 0, 13.4, 0, Math.PI, false);
  ribShape.closePath();
  const hasRibGeo = new THREE.ExtrudeGeometry(ribShape, { depth: 0.95, bevelEnabled: false, curveSegments: 24 });
  hasRibGeo.translate(0, 0, -0.475);

  const hasHeadwallGeo = new THREE.BoxGeometry(28.4, 14.2, 1.35);
  const hasLintelGeo = new THREE.BoxGeometry(21.4, 1.45, 2.2);
  const hasPillarGeo = new THREE.BoxGeometry(2.6, 9.6, 2.1);
  const hasDoorLeafGeo = new THREE.BoxGeometry(9.3, 8.6, 0.72);
  const hasDoorRibGeo = new THREE.BoxGeometry(0.35, 8.4, 0.92);
  const hasExhaustGeo = new THREE.BoxGeometry(5.6, 3.4, 4.2);
  const hasBermGeo = new THREE.CylinderGeometry(1.2, 4.6, 27.6, 4);

  for (let i = 0; i < 6; i++) {
    const hasGroup = new THREE.Group();
    hasGroup.position.set(275, 0, -150 + i * 115);
    hasGroup.rotation.y = -Math.PI / 2;

    // Reinforced concrete barrel vault
    const archMesh = new THREE.Mesh(hasGeo, concreteMat);
    archMesh.castShadow = true;
    archMesh.receiveShadow = true;
    archMesh.renderOrder = 1;
    hasGroup.add(archMesh);

    // 5 External reinforced concrete structural arch ribs
    for (let r = 0; r < 5; r++) {
      const rib = new THREE.Mesh(hasRibGeo, concreteDarkMat);
      rib.position.z = -12.6 + r * 6.3;
      rib.castShadow = true;
      rib.receiveShadow = true;
      hasGroup.add(rib);
    }

    // Sloped grass-covered earth blast berms flanking both sides of the concrete shelter!
    for (const side of [-1, 1]) {
      const berm = new THREE.Mesh(hasBermGeo, bermGrassMat);
      berm.rotation.x = Math.PI / 2;
      berm.rotation.z = Math.PI / 4;
      berm.scale.set(1.15, 1.0, 0.78);
      berm.position.set(side * 15.2, 2.2, -0.5);
      berm.receiveShadow = true;
      hasGroup.add(berm);
    }

    // Architectural concrete front portal fascia + heavy concrete door jamb piers + recessed steel track lintel
    const portalWall = new THREE.Mesh(hasHeadwallGeo, concreteDarkMat);
    portalWall.position.set(0, 7.1, 13.7);
    // Clip portal top cleanly under arch silhouette using narrower box + side piers
    portalWall.scale.set(0.84, 0.72, 1.0);
    portalWall.position.set(0, 5.1, 13.6);
    hasGroup.add(portalWall);

    const lintel = new THREE.Mesh(hasLintelGeo, concreteDarkMat);
    lintel.position.set(0, 9.5, 14.3);
    hasGroup.add(lintel);

    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(hasPillarGeo, concreteMat);
      pillar.position.set(side * 10.6, 4.8, 14.2);
      hasGroup.add(pillar);
      const hazard = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.4, 2.18), hazardStripeMat);
      hazard.position.set(side * 9.55, 1.5, 14.2);
      hasGroup.add(hazard);
    }

    // Dark recessed interior bay + sliding twin-leaf armored corrugated blast doors (some slightly ajar!)
    const bayBack = new THREE.Mesh(new THREE.BoxGeometry(18.6, 8.6, 0.6), darkBayMat);
    bayBack.position.set(0, 4.3, 13.2);
    hasGroup.add(bayBack);

    const ajar = i === 1 || i === 4 ? 1.8 : 0.08;
    for (const side of [-1, 1]) {
      const leaf = new THREE.Mesh(hasDoorLeafGeo, blastDoorMat);
      leaf.position.set(side * (4.72 + ajar), 4.3, 13.95);
      leaf.receiveShadow = true;
      hasGroup.add(leaf);
      for (let dRib = -3; dRib <= 3; dRib += 2) {
        const dr = new THREE.Mesh(hasDoorRibGeo, concreteDarkMat);
        dr.position.set(side * (4.72 + ajar) + dRib * 1.1, 4.3, 14.02);
        hasGroup.add(dr);
      }
    }

    // Warm recessed concrete canopy floodlight fixture under lintel + rear jet exhaust blast chimney
    const canopyLight = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, 0.55), warmBayLightMat);
    canopyLight.position.set(0, 8.78, 14.65);
    hasGroup.add(canopyLight);

    const exhaust = new THREE.Mesh(hasExhaustGeo, rustSteelMat);
    exhaust.position.set(0, 12.6, -11.4);
    hasGroup.add(exhaust);

    // Concrete tarmac apron pad connecting HAS doorway to taxiway
    const hasPad = new THREE.Mesh(new THREE.PlaneGeometry(28, 36), taxiMat);
    hasPad.rotation.x = -Math.PI / 2;
    hasPad.position.set(0, 0.055, 28);
    hasPad.receiveShadow = true;
    hasGroup.add(hasPad);

    airbaseGroup.add(hasGroup);
  }

  // Weathered Tarmac Tire-Skid & Hydraulic Oil-Stain Apron Patches
  const oilStainCanvas = document.createElement('canvas');
  oilStainCanvas.width = 128;
  oilStainCanvas.height = 128;
  const oCtx = oilStainCanvas.getContext('2d')!;
  const oGrad = oCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  oGrad.addColorStop(0, 'rgba(12, 13, 16, 0.68)');
  oGrad.addColorStop(0.55, 'rgba(20, 21, 24, 0.34)');
  oGrad.addColorStop(1, 'rgba(20, 21, 24, 0.0)');
  oCtx.fillStyle = oGrad;
  oCtx.fillRect(0, 0, 128, 128);
  const oilStainTex = new THREE.CanvasTexture(oilStainCanvas);
  const oilStainMat = new THREE.MeshBasicMaterial({
    map: oilStainTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  for (const [sx, sz, sw, sh] of [
    [205, 280, 18, 22],
    [205, 375, 18, 22],
    [132, 140, 10, 32],
    [132, -240, 10, 28],
    [0, 620, 20, 95],
    [0, -680, 18, 85],
  ] as const) {
    const stain = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), oilStainMat);
    stain.rotation.x = -Math.PI / 2;
    stain.position.set(sx, 0.092, sz);
    airbaseGroup.add(stain);
  }

  // Parked Alert Fighters + Ground Support Equipment (Aviation Fuel Bowser, GPU Cart, Rusted Blast Deflectors) on Apron
  const gseOliveMat = new THREE.MeshStandardMaterial({ color: 0x4b5640, roughness: 0.72, metalness: 0.22 });
  const gseYellowMat = new THREE.MeshStandardMaterial({ color: 0xdba222, roughness: 0.48, metalness: 0.35 });
  for (let i = 0; i < 2; i++) {
    const parked = buildHostileFighter('su27', maxAnisotropy);
    parked.afterburnerMeshes.forEach((m) => (m.visible = false));
    parked.root.position.set(205, 2.35, 280 + i * 95);
    parked.root.rotation.y = Math.PI * 0.45;
    airbaseGroup.add(parked.root);
    dynamicWorldSkip.add(parked.root);

    // Heat-scorched rusted steel jet-blast deflector fence behind each parked alert stand
    const deflector = new THREE.Mesh(new THREE.BoxGeometry(16, 4.2, 0.8), rustSteelMat);
    deflector.position.set(234, 2.1, 280 + i * 95);
    deflector.rotation.y = Math.PI / 2;
    deflector.rotation.x = -0.35;
    deflector.castShadow = true;
    deflector.receiveShadow = true;
    airbaseGroup.add(deflector);
  }

  // Aviation Fuel Tanker Bowser parked neatly beside HAS Bay #1 with olive tank, hazard stripe, tires & contact shadow
  const bowser = new THREE.Group();
  bowser.position.set(214, 0, 148);
  bowser.rotation.y = 0.06;
  const bowserShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 13.4),
    new THREE.MeshBasicMaterial({ color: 0x0b0e12, transparent: true, opacity: 0.52, depthWrite: false }),
  );
  bowserShadow.rotation.x = -Math.PI / 2;
  bowserShadow.position.set(0, 0.09, 0.2);
  const bowserCab = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.6, 3.2), gseOliveMat);
  bowserCab.position.set(0, 1.7, 4.2);
  const bowserTank = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 8.2, 12), gseOliveMat);
  bowserTank.rotation.x = Math.PI / 2;
  bowserTank.position.set(0, 2.1, -1.6);
  const bowserBand = new THREE.Mesh(new THREE.CylinderGeometry(1.39, 1.39, 1.1, 12), gseYellowMat);
  bowserBand.rotation.x = Math.PI / 2;
  bowserBand.position.set(0, 2.1, -1.6);
  const bowserChassis = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.8, 11.4), papiCaseMat);
  bowserChassis.position.set(0, 0.7, 0.2);
  bowser.add(bowserShadow, bowserCab, bowserTank, bowserBand, bowserChassis);
  airbaseGroup.add(bowser);

  const gpuCart = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.4, 3.1), gseYellowMat);
  gpuCart.position.set(188, 0.8, 294);
  gpuCart.rotation.y = -0.4;
  airbaseGroup.add(gpuCart);

  // Weathered Military JP-8 Aviation Fuel Storage Tank Farm inside Concrete Containment Bund (prominently beside ATC & HAS line!)
  const fuelFarm = new THREE.Group();
  fuelFarm.position.set(222, 0, -185);
  const bundBase = new THREE.Mesh(new THREE.BoxGeometry(62, 1.8, 48), concreteDarkMat);
  bundBase.position.y = 0.9;
  bundBase.receiveShadow = true;
  fuelFarm.add(bundBase);
  for (const [tx, tz] of [[-15, -11], [15, -11], [-15, 11], [15, 11]] as const) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 8.6, 12.2, 20), brushedFuelTankMat);
    tank.position.set(tx, 7.1, tz);
    tank.castShadow = true;
    tank.receiveShadow = true;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(8.72, 8.72, 1.3, 20), craneRedMat);
    band.position.set(tx, 10.2, tz);
    const roofCap = new THREE.Mesh(new THREE.ConeGeometry(8.7, 1.9, 20), rustSteelMat);
    roofCap.position.set(tx, 14.1, tz);
    fuelFarm.add(tank, band, roofCap);
  }
  // Rusted overhead transfer pipe bridge connecting tanks
  const pipeBridge = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 34, 8), rustSteelMat);
  pipeBridge.rotation.z = Math.PI / 2;
  pipeBridge.position.set(0, 4.8, 0);
  fuelFarm.add(pipeBridge);
  airbaseGroup.add(fuelFarm);

  // 4 High-Mast Military Apron Sodium Floodlight Towers lining Alert Apron & HAS Row!
  const floodMastGeo = new THREE.CylinderGeometry(0.30, 0.68, 26, 8);
  const floodHeadGeo = new THREE.BoxGeometry(4.4, 1.3, 1.5);
  for (const fz of [-80, 95, 255, 420]) {
    const tower = new THREE.Group();
    tower.position.set(252, 0, fz);
    const pole = new THREE.Mesh(floodMastGeo, mastPoleMat);
    pole.position.y = 13;
    pole.castShadow = true;
    const head = new THREE.Mesh(floodHeadGeo, papiCaseMat);
    head.position.set(-0.6, 26.2, 0);
    const lampBank = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.76, 0.38), warmBayLightMat);
    lampBank.position.set(-1.3, 26.0, 0);
    lampBank.rotation.y = Math.PI / 2;
    tower.add(pole, head, lampBank);
    airbaseGroup.add(tower);
  }

  // 8. Architectural VAPO ATC Control Tower — Stepped Operations Wing, Fluted Concrete Shaft,
  //    8-Mullion Reflective Sloped Glass Cab, Exterior Catwalk & Handrail, Geodesic Radome & Rotating ASR Radar!
  const atcGroup = new THREE.Group();
  atcGroup.position.set(192, 0, -320);

  // Stepped 2-story concrete operations wing + recessed dark ribbon windows + roof parapet
  const atcBase = new THREE.Mesh(new THREE.BoxGeometry(22, 9.5, 19), concreteMat);
  atcBase.position.y = 4.75;
  atcBase.castShadow = true;
  atcBase.receiveShadow = true;
  atcGroup.add(atcBase);

  const atcBaseBand = new THREE.Mesh(new THREE.BoxGeometry(22.3, 1.8, 19.3), darkBayMat);
  atcBaseBand.position.y = 5.6;
  atcGroup.add(atcBaseBand);

  const atcBaseRoof = new THREE.Mesh(new THREE.BoxGeometry(23.2, 0.9, 20.2), concreteDarkMat);
  atcBaseRoof.position.y = 9.9;
  atcGroup.add(atcBaseRoof);

  // Tapered octagonal reinforced concrete shaft + 4 architectural vertical concrete fins + stairwell core
  const atcShaft = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 5.8, 26, 8), concreteMat);
  atcShaft.position.y = 22.5;
  atcShaft.castShadow = true;
  atcGroup.add(atcShaft);

  for (let f = 0; f < 4; f++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(1.1, 25.5, 11.4), concreteDarkMat);
    fin.position.y = 22.4;
    fin.rotation.y = (f * Math.PI) / 4;
    atcGroup.add(fin);
  }

  // Equipment sub-deck collar + cantilevered wraparound observation catwalk + safety railing ring
  const atcSubDeck = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 5.2, 3.2, 8), concreteDarkMat);
  atcSubDeck.position.y = 35.6;
  atcGroup.add(atcSubDeck);

  const atcCatwalk = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 9.2, 0.55, 8), blastDoorMat);
  atcCatwalk.position.y = 37.3;
  atcGroup.add(atcCatwalk);

  const catwalkRailMat = new THREE.MeshStandardMaterial({ color: 0xb8c2cc, roughness: 0.42, metalness: 0.72 });
  const atcRailRing = new THREE.Mesh(new THREE.TorusGeometry(9.35, 0.12, 6, 16), catwalkRailMat);
  atcRailRing.rotation.x = Math.PI / 2;
  atcRailRing.position.y = 38.65;
  atcGroup.add(atcRailRing);

  // Dark tinted reflective sloped octagonal ATC glass cab framed by 8 crisp angled steel mullions!
  const cabGlassMat = new THREE.MeshStandardMaterial({
    color: 0x16293a,
    emissive: 0xffb866,
    emissiveIntensity: 0.24,
    roughness: 0.08,
    metalness: 0.88,
    envMapIntensity: 1.65,
  });
  const atcCab = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 6.4, 5.8, 8), cabGlassMat);
  atcCab.position.y = 40.3;
  atcGroup.add(atcCab);

  for (let m = 0; m < 8; m++) {
    const ang = (m / 8) * Math.PI * 2 + Math.PI / 8;
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.28, 6.1, 0.34), blastDoorMat);
    mullion.position.set(Math.sin(ang) * 7.55, 40.3, Math.cos(ang) * 7.55);
    mullion.rotation.y = ang;
    mullion.rotation.x = -0.34;
    atcGroup.add(mullion);
  }

  // Overhanging aerodynamic radar roof cap + upper equipment penthouse
  const atcRoof = new THREE.Mesh(new THREE.CylinderGeometry(9.8, 8.7, 1.8, 8), concreteDarkMat);
  atcRoof.position.y = 44.1;
  atcGroup.add(atcRoof);

  const atcPenthouse = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.0, 2.0, 8), concreteMat);
  atcPenthouse.position.y = 45.8;
  atcGroup.add(atcPenthouse);

  // White geodesic SATCOM/weather radome + VHF communication whip masts
  const radomeBall = new THREE.Mesh(
    new THREE.IcosahedronGeometry(2.7, 2),
    new THREE.MeshStandardMaterial({ color: 0xdce2e9, roughness: 0.44, metalness: 0.08 }),
  );
  radomeBall.position.set(-3.4, 48.8, 0.8);
  atcGroup.add(radomeBall);

  for (const [ax, az, ah] of [
    [3.8, -2.4, 6.4],
    [4.4, 2.2, 5.2],
    [-4.2, -3.1, 4.8],
  ] as const) {
    const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, ah, 6), catwalkRailMat);
    whip.position.set(ax, 46.8 + ah * 0.5, az);
    atcGroup.add(whip);
  }

  const atcObstructionLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.65, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xff2b2b }),
  );
  atcObstructionLight.position.set(3.8, 53.4, -2.4);
  atcGroup.add(atcObstructionLight);

  // Rotating ASR-11 Primary Surveillance Radar Dish + Subtle Rotating Airport Beacon
  const beaconBeamPivot = new THREE.Object3D();
  beaconBeamPivot.position.set(1.2, 47.8, 0);
  const radarPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 2.4, 8), blastDoorMat);
  radarPedestal.position.y = 0.6;
  const atcRadarDish = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.1, 0.35), hazardStripeMat);
  atcRadarDish.position.set(0, 2.4, 0);
  const radarIffBar = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.42, 0.28), catwalkRailMat);
  radarIffBar.position.set(0, 3.8, 0);
  beaconBeamPivot.add(radarPedestal, atcRadarDish, radarIffBar);

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xd8f5e3,
    transparent: true,
    opacity: palette.cityIntensity > 0.4 ? 0.11 : 0.025,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamGeo = new THREE.ConeGeometry(7.2, 120, 14, 1, true);
  beamGeo.rotateX(Math.PI / 2 - 0.16);
  beamGeo.translate(0, 9.6, 60);
  const beam1 = new THREE.Mesh(beamGeo, beamMat);
  const beam2 = new THREE.Mesh(beamGeo, beamMat);
  beam2.rotation.y = Math.PI;
  beaconBeamPivot.add(beam1, beam2);
  atcGroup.add(beaconBeamPivot);

  airbaseGroup.add(atcGroup);

  // 8B. Animated Airfield Windsock beside VAPO Runway 28
  const windsockGroup = new THREE.Group();
  windsockGroup.position.set(-66, 0, -340);
  const wsPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.2, 9.5, 8),
    new THREE.MeshStandardMaterial({ color: 0xd4dbe2, roughness: 0.42, metalness: 0.65 }),
  );
  wsPole.position.y = 4.75;
  windsockGroup.add(wsPole);

  const windsockPivot = new THREE.Group();
  windsockPivot.position.set(0, 9.3, 0);
  const wsOrange = new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.72, side: THREE.DoubleSide });
  const wsWhite = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.72, side: THREE.DoubleSide });
  for (let s = 0; s < 5; s++) {
    const r0 = 0.56 - s * 0.065;
    const r1 = 0.56 - (s + 1) * 0.065;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 0.92, 10, 1, true), s % 2 === 0 ? wsOrange : wsWhite);
    seg.rotation.x = Math.PI / 2;
    seg.position.z = 0.65 + s * 0.9;
    windsockPivot.add(seg);
  }
  windsockGroup.add(windsockPivot);
  airbaseGroup.add(windsockGroup);

  dynamicWorldSkip.add(beaconBeamPivot);
  dynamicWorldSkip.add(atcObstructionLight);
  dynamicWorldSkip.add(windsockPivot);

  // Batch ~180 static VAPO airbase meshes (HAS shelters, ATC tower, fuel farm, signs, tarmac, floodlights) into ~22 draw calls!
  mergeStaticSubtree(airbaseGroup, {
    shouldSkip: (obj) => dynamicWorldSkip.has(obj),
    freezeMatrices: true,
  });

  const applyAtmosphere = (presetKey: AtmospherePreset) => {
    const p = ATMOSPHERE_PRESETS[presetKey];
    skyMat.uniforms.uSunDir.value.copy(p.sunDir);
    skyMat.uniforms.uZenithColor.value.copy(p.zenith);
    skyMat.uniforms.uMidSkyColor.value.copy(p.midSky);
    skyMat.uniforms.uHorizonColor.value.copy(p.horizon);
    skyMat.uniforms.uGlowColor.value.copy(p.glow);
    skyMat.uniforms.uStarIntensity.value = p.starIntensity;
    skyMat.uniforms.uSunGlare.value = p.sunGlareIntensity;
    if (skyMat.uniforms.uNightMode) skyMat.uniforms.uNightMode.value = p.nightMode;

    for (const cm of [cloudMat, cloudLowMat]) {
      cm.uniforms.uSunDir.value.copy(p.sunDir);
      cm.uniforms.uCloudBase.value.copy(p.cloudBase);
      cm.uniforms.uCloudLit.value.copy(p.cloudLit);
      cm.uniforms.uFogColor.value.copy(p.fog);
    }
    volumetricClouds.applyAtmosphere(presetKey);
    floraAndRocks.applyAtmosphere(presetKey);
    grassField.applyAtmosphere(presetKey);
    powerPlantRig.applyAtmosphere(presetKey);

    terrainMat.uniforms.uSunDir.value.copy(p.sunDir);
    terrainMat.uniforms.uSunColor.value.copy(p.sunColor);
    terrainMat.uniforms.uHemiSky.value.copy(p.hemiSky);
    terrainMat.uniforms.uHemiGround.value.copy(p.hemiGround);
    terrainMat.uniforms.uFogColor.value.copy(p.fog);
    terrainMat.uniforms.uHorizonColor.value.copy(p.horizon);
    terrainMat.uniforms.uFogDensity.value = p.fogDensity;
    terrainMat.uniforms.uCityIntensity.value = p.cityIntensity;
    if (terrainMat.uniforms.uNightMode) terrainMat.uniforms.uNightMode.value = p.nightMode;

    waterMat.uniforms.uSunDir.value.copy(p.sunDir);
    waterMat.uniforms.uSunColor.value.copy(p.sunColor);
    waterMat.uniforms.uSkyColor.value.copy(p.waterSky);
    waterMat.uniforms.uHorizonColor.value.copy(p.horizon);
    waterMat.uniforms.uFogColor.value.copy(p.fog);
    waterMat.uniforms.uFogDensity.value = p.fogDensity;
    if (waterMat.uniforms.uNightMode) waterMat.uniforms.uNightMode.value = p.nightMode;

    metropolisFacadeMat.uniforms.uSunDir.value.copy(p.sunDir);
    metropolisFacadeMat.uniforms.uSunColor.value.copy(p.sunColor);
    metropolisFacadeMat.uniforms.uHemiSky.value.copy(p.hemiSky);
    metropolisFacadeMat.uniforms.uHemiGround.value.copy(p.hemiGround);
    metropolisFacadeMat.uniforms.uSkyColor.value.copy(p.midSky);
    metropolisFacadeMat.uniforms.uFogColor.value.copy(p.fog);
    metropolisFacadeMat.uniforms.uHorizonColor.value.copy(p.horizon);
    metropolisFacadeMat.uniforms.uFogDensity.value = p.fogDensity;
    metropolisFacadeMat.uniforms.uCityIntensity.value = p.cityIntensity;

    beamMat.opacity = p.cityIntensity > 0.4 ? 0.14 : 0.02;
    lhBeamMat.opacity = p.cityIntensity > 0.3 ? 0.24 : 0.05;
    stadiumBeamMat.opacity = p.cityIntensity > 0.35 ? Math.min(0.22, p.cityIntensity * 0.13) : 0.0;
    stadiumLampMat.emissiveIntensity = p.cityIntensity > 0.3 ? 1.8 + p.cityIntensity * 1.4 : 0.35;
    cityHelipadMat.emissiveIntensity = 0.45 + p.cityIntensity * 0.85;
  };

  const setMobileMode = (mobile: boolean) => {
    const v = mobile ? 1.0 : 0.0;
    cloudMat.uniforms.uMobileMode.value = v;
    cloudLowMat.uniforms.uMobileMode.value = v;
    cloudMesh.visible = true;
    cloudLowMesh.visible = false;
    metropolisFacadeMat.uniforms.uBubbleRadius.value = mobile ? 1400 : 3200;
  };

  const papiAnchor = runwayLocalToWorld(-RUNWAY_LENGTH_M * 0.5 + 320, 0);

  let sectorCullTick = 0;
  const update = (time: number, playerPos: THREE.Vector3, floatingOrigin?: THREE.Vector3) => {
    skyMat.uniforms.uTime.value = time;
    skyMat.uniforms.uCameraAlt.value = Math.max(0, playerPos.y + 592);
    cloudMat.uniforms.uTime.value = time;
    cloudLowMat.uniforms.uTime.value = time * 1.15;
    terrainMat.uniforms.uTime.value = time;
    waterMat.uniforms.uTime.value = time;
    wakeMat.uniforms.uTime.value = time;
    if (floatingOrigin) {
      terrainMat.uniforms.uWorldOrigin.value.copy(floatingOrigin);
      waterMat.uniforms.uWorldOrigin.value.copy(floatingOrigin);
      cloudMat.uniforms.uWorldOrigin.value.copy(floatingOrigin);
      cloudLowMat.uniforms.uWorldOrigin.value.copy(floatingOrigin);
      metropolisFacadeMat.uniforms.uWorldOrigin.value.copy(floatingOrigin);
    }
    metropolisFacadeMat.uniforms.uPlayerPos.value.copy(playerPos);
    metropolisFacadeMat.uniforms.uTime.value = time;

    // Distance-cull distant world sectors & forest chunks every 8 frames (invisible behind horizon fog -> 0 draw calls!)
    if ((sectorCullTick++ & 7) === 0) {
      const dCarrier = Math.hypot(playerPos.x - MEGA_CARRIER_X, playerPos.z - MEGA_CARRIER_Z);
      const dStrait = Math.hypot(playerPos.x - STRAIT_BRIDGE_X, playerPos.z - STRAIT_BRIDGE_Z);
      const dLighthouse = Math.hypot(playerPos.x - lhX, playerPos.z - lhZ);
      const dMetro = Math.hypot(playerPos.x - METROPOLIS_X, playerPos.z - METROPOLIS_Z);
      const dHorizon = Math.hypot(playerPos.x - HORIZON_CITY_X, playerPos.z - HORIZON_CITY_Z);
      carrierGroup.visible = dCarrier < 24000;
      straitBridgeGroup.visible = dStrait < 22000;
      lighthouseGroup.visible = dLighthouse < 19000;
      metropolisGroup.visible = dMetro < 26500;
      horizonCityGroup.visible = dHorizon < 24000;
      floraAndRocks.update(playerPos);
    }

    if (metropolisGroup.visible) {
      for (let i = 0; i < metroBeacons.length; i++) {
        metroBeacons[i].visible = ((time + i * 0.27) % 1.6) < 0.72;
      }
    }
    volumetricClouds.update(time);
    powerPlantRig.update(time, playerPos);
    grassField.update(time, playerPos, floatingOrigin);
    updateDynamicTerrainClipmap(playerPos.x, playerPos.z);

    // Snap 3D Gerstner ocean radial mesh to player XZ so high-density 3D waves follow everywhere!
    const snapOceanX = Math.round(playerPos.x / 20) * 20;
    const snapOceanZ = Math.round(playerPos.z / 20) * 20;
    waterMesh.position.set(snapOceanX, -0.45, snapOceanZ);
    waterMat.uniforms.uOceanCenter.value.set(snapOceanX, snapOceanZ);

    // Sky dome stays centered on player inside world root
    skyMesh.position.copy(playerPos);

    beaconBeamPivot.rotation.y = time * 1.15;
    if (lighthouseGroup.visible) lighthousePivot.rotation.y = time * 0.85;
    if (carrierGroup.visible) carrierRadarPivot.rotation.y = time * 1.65;
    if (horizonCityGroup.visible || metropolisGroup.visible) {
      for (let i = 0; i < ferrisWheelPivots.length; i++) {
        ferrisWheelPivots[i].rotation.z = time * (i % 2 === 0 ? 0.14 : -0.12);
      }
    }
    atcObstructionLight.visible = (time % 1.4) < 0.7;

    // Animate USS Eisenhower CVN-69 C-13 catapult steam plumes & IFLOLS meatball glideslope
    for (let i = 0; i < catSteamPuffs.length; i++) {
      const p = catSteamPuffs[i];
      const phase = (time * 0.65 + i * 0.17) % 1;
      p.position.y = MEGA_CARRIER_DECK_Y + 0.8 + phase * 6.5;
      const sc = 0.45 + phase * 1.65;
      p.scale.set(sc, sc * 0.72, sc * 1.35);
    }
    const carrierDistZ = Math.max(30, playerPos.z - MEGA_CARRIER_Z);
    const carrierGlideDeg =
      (Math.atan2(Math.max(0, playerPos.y - MEGA_CARRIER_DECK_Y), carrierDistZ) * 180) / Math.PI;
    const ballOffset = Math.max(-2.0, Math.min(2.0, (carrierGlideDeg - 3.5) * 0.85));
    meatballMesh.position.y = ballOffset;
    meatballMat.color.setHex(carrierGlideDeg < 2.6 ? 0xff2233 : 0xffbb22);

    // Orient & inflate VAPO Runway 28 windsock according to live 3D atmospheric wind vector
    const wSample = sampleAtmosphericWind(
      { x: playerPos.x, y: 12, z: playerPos.z },
      time,
      'lohegaon',
      false,
    );
    const wSpd = Math.hypot(wSample.vx, wSample.vz);
    const windHeadingWorld = Math.atan2(wSample.vx, wSample.vz);
    windsockPivot.rotation.y = windHeadingWorld - RWY28_YAW_RAD + Math.sin(time * 5.2) * 0.06;
    const droop = Math.max(0.06, 0.72 - Math.min(0.66, wSpd * 0.055));
    windsockPivot.rotation.x = droop + Math.sin(time * 7.8) * 0.04;

    const activeIdx = Math.floor((time * 24) % rabbitStrobes.length);
    for (let i = 0; i < rabbitStrobes.length; i++) {
      const dist = (activeIdx - i + rabbitStrobes.length) % rabbitStrobes.length;
      const isLit = dist === 0 || dist === 1;
      rabbitStrobes[i].visible = isLit;
      rabbitStrobes[i].scale.setScalar(dist === 0 ? 1.55 : 0.85);
    }

    const distToTouchdown = Math.max(40, Math.hypot(playerPos.x - papiAnchor.x, playerPos.z - papiAnchor.z));
    const glideDeg = (Math.atan2(Math.max(0, playerPos.y), distToTouchdown) * 180) / Math.PI;
    const thresholds = [2.5, 2.83, 3.17, 3.5];
    for (let i = 0; i < 4; i++) {
      const isWhite = glideDeg >= thresholds[i];
      const hex = isWhite ? 0xffffff : 0xff2b2b;
      papiLights[i].color.setHex(hex);
      papiLights[i].emissive.setHex(hex);
    }
  };

  return {
    root,
    skyMesh,
    skyMat,
    cloudMesh,
    cloudMat,
    cloudLowMesh,
    cloudLowMat,
    terrainMat,
    waterMat,
    beaconBeamPivot,
    atcObstructionLight,
    papiLights,
    rabbitStrobes,
    applyAtmosphere,
    setMobileMode,
    update,
  };
}
