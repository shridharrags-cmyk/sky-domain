import * as THREE from 'three';
import {
  ATMOSPHERE_PRESETS,
  createCarrierWakeShaderMaterial,
  createCloudSeaMaterial,
  createGtaCityBuildingShaderMaterial,
  createSkyDomeMaterial,
  createSkylineImpostorMaterial,
  createWaterShaderMaterial,
} from './shaders';
import {
  createCarrierDeckTexture,
  createCumulusCloudTexture,
  createManhattanFacadeTextures,
  createSkylineImpostorTexture,
} from './textures';
import { getPbrTextureSet } from './pbrAssets';
import {
  CARRIER_BEAM_M,
  CARRIER_CENTER_X,
  CARRIER_CENTER_Z,
  CARRIER_DECK_Y,
  CARRIER_LENGTH_M,
} from './terrainMath';
import { computeCarrierIflolsState } from './aeroModel';
import {
  cityCollisionRegistry,
  selectStreamingBubbleSites,
  type RoofStreamSite,
} from './cityCollision';
import { loadWorldAssetGlb } from './glbAircraftLoader';
import { mergeStaticSubtree } from './geometryOptimizer';
import type { WorldEnvironmentRig } from './airbaseBuilder';
import type { AtmospherePreset } from './types';

export interface VolumetricCloudRig {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  applyAtmosphere: (preset: AtmospherePreset) => void;
  update: (time: number) => void;
}

/**
 * Single-draw-call GPU-billboarded 3D Volumetric Cumulus Cloud Banks (War Thunder Ref 1 & PW Ref 2).
 * Builds towering cauliflower cloud clusters you can actually fly around and straight through,
 * with sunlit upper domes, cool shadowed bases, Mie silver-lining toward the sun, and smooth
 * near-camera alpha fade so piercing a cloud feels genuinely photographic.
 */
export function buildVolumetricCloudBanks(
  initialPreset: AtmospherePreset,
  spreadRadius = 9600,
  minAlt = 620,
  maxAlt = 2100,
  bankCount = 40,
): VolumetricCloudRig {
  const puffsPerBank = 12;
  const totalPuffs = bankCount * puffsPerBank;

  const centers = new Float32Array(totalPuffs * 4 * 3);
  const corners = new Float32Array(totalPuffs * 4 * 2);
  const uvs = new Float32Array(totalPuffs * 4 * 2);
  const sizes = new Float32Array(totalPuffs * 4);
  const shades = new Float32Array(totalPuffs * 4);
  const phases = new Float32Array(totalPuffs * 4);
  const indices: number[] = [];

  // Deterministic PRNG so clouds frame heroically every launch
  let seed = 133742;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  let puffIdx = 0;
  for (let b = 0; b < bankCount; b++) {
    // Sweeping War Thunder-grade cumulus cloud banks framing flanks and distant horizon
    const ring = b < 14 ? 0.24 + rand() * 0.36 : 0.48 + rand() * 0.58;
    const angle = (b / bankCount) * Math.PI * 2 + (rand() - 0.5) * 0.36;
    const bx = Math.cos(angle) * spreadRadius * ring;
    const bz = Math.sin(angle) * spreadRadius * ring - 950;
    const by = minAlt + rand() * (maxAlt - minAlt);
    const bankSpread = 420 + rand() * 520;

    for (let p = 0; p < puffsPerBank; p++) {
      const layerFrac = p / (puffsPerBank - 1); // 0 = wide shadowed base, 1 = sunlit cauliflower crest
      const pAngle = rand() * Math.PI * 2;
      const pRad = (1.0 - layerFrac * 0.52) * bankSpread * (0.2 + rand() * 0.8);
      const px = bx + Math.cos(pAngle) * pRad;
      const pz = bz + Math.sin(pAngle) * pRad;
      const py = by + layerFrac * (185 + rand() * 175) - 65;
      const size = (340 + rand() * 380) * (1.16 - layerFrac * 0.24);
      const shade = Math.min(1, Math.max(0, 0.28 + layerFrac * 0.72 + (rand() - 0.5) * 0.12));
      const phase = rand() * Math.PI * 2;

      const vBase = puffIdx * 4;
      const cornerCoords: Array<[number, number, number, number]> = [
        [-1, -1, 0, 0],
        [1, -1, 1, 0],
        [1, 1, 1, 1],
        [-1, 1, 0, 1],
      ];

      for (let c = 0; c < 4; c++) {
        const vi = vBase + c;
        centers[vi * 3] = px;
        centers[vi * 3 + 1] = py;
        centers[vi * 3 + 2] = pz;
        corners[vi * 2] = cornerCoords[c][0];
        corners[vi * 2 + 1] = cornerCoords[c][1];
        uvs[vi * 2] = cornerCoords[c][2];
        uvs[vi * 2 + 1] = cornerCoords[c][3];
        sizes[vi] = size;
        shades[vi] = shade;
        phases[vi] = phase;
      }

      indices.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
      puffIdx++;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(centers, 3));
  geo.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aShade', new THREE.BufferAttribute(shades, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geo.setIndex(indices);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1500, 0), 22000);

  const cloudTex = createCumulusCloudTexture();
  const palette = ATMOSPHERE_PRESETS[initialPreset];

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: cloudTex },
      uTime: { value: 0 },
      uSunDir: { value: palette.sunDir.clone() },
      uCloudBase: { value: palette.cloudBase.clone() },
      uCloudLit: { value: palette.cloudLit.clone() },
      uSunGlow: { value: palette.glow.clone() },
      uFogColor: { value: palette.fog.clone() },
      uFogDensity: { value: palette.fogDensity },
    },
    vertexShader: /* glsl */ `
      attribute vec2 aCorner;
      attribute float aSize;
      attribute float aShade;
      attribute float aPhase;

      uniform float uTime;
      uniform vec3 uSunDir;

      varying vec2 vUv;
      varying float vShade;
      varying float vDist;
      varying float vSunDot;

      void main() {
        vUv = uv;
        vShade = aShade;

        // Gentle atmospheric cloud drift
        vec3 center = position;
        center.x += sin(uTime * 0.04 + aPhase) * 28.0 + mod(uTime * 4.5, 4000.0) * 0.0;

        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        // Natural wide horizontal stratocumulus aspect ratio (feathery cloud banks, never round snowballs)
        vec3 worldPos = center + (camRight * aCorner.x * 1.48 + camUp * aCorner.y * 0.68) * aSize;

        vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);
        vDist = length(mvPos.xyz);

        vec3 viewDir = normalize(center - cameraPosition);
        vSunDot = max(dot(viewDir, normalize(uSunDir)), 0.0);

        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uCloudBase;
      uniform vec3 uCloudLit;
      uniform vec3 uSunGlow;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec2 vUv;
      varying float vShade;
      varying float vDist;
      varying float vSunDot;

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.02) discard;

        // Soft top-lit cumulus crown vs luminous atmospheric belly (never dark muddy blobs)
        float verticalLit = clamp(vUv.y * 0.72 + vShade * 0.55, 0.0, 1.0);
        vec3 col = mix(uCloudBase, uCloudLit, smoothstep(0.12, 0.88, verticalLit));

        // Bright golden/silver Mie forward-scattering halo toward the sun (Ref 1 & Ref 3!)
        float silverLining = pow(vSunDot, 4.0) * (1.0 - tex.a * 0.42) * 0.95;
        col += uSunGlow * silverLining;

        // Smooth aerial perspective fog fade into sunset/daylight horizon
        float fogAmt = 1.0 - exp(-vDist * uFogDensity * 0.65);
        col = mix(col, uFogColor, clamp(fogAmt, 0.0, 0.85));

        // Soft wispy close-up parallax clouds complementing the primary raymarched VolumetricCloudPass
        float nearFade = smoothstep(85.0, 340.0, vDist);
        float farFade = 1.0 - smoothstep(8500.0, 14000.0, vDist);
        float alpha = tex.a * 0.24 * nearFade * farFade;
        if (alpha < 0.01) discard;

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;

  const applyAtmosphere = (presetKey: AtmospherePreset) => {
    const p = ATMOSPHERE_PRESETS[presetKey];
    material.uniforms.uSunDir.value.copy(p.sunDir);
    material.uniforms.uCloudBase.value.copy(p.cloudBase);
    material.uniforms.uCloudLit.value.copy(p.cloudLit);
    material.uniforms.uSunGlow.value.copy(p.glow);
    material.uniforms.uFogColor.value.copy(p.fog);
    material.uniforms.uFogDensity.value = p.fogDensity;
  };

  const update = (time: number) => {
    material.uniforms.uTime.value = time;
  };

  return { mesh, material, applyAtmosphere, update };
}

/**
 * Builds a Photorealistic New York City Airspace Theater:
 *  - Shimmering Hudson River, East River, Upper New York Bay & Atlantic Ocean
 *  - Manhattan Island, Central Park, Brooklyn/Queens & New Jersey Shorelines
 *  - Iconic multi-part architectural landmarks: One World Trade Center (541m),
 *    Empire State Building (443m), Chrysler Building (319m), Brooklyn Bridge, Statue of Liberty
 *  - 1,150+ Instanced PBR Glass, Limestone & Charcoal Skyscrapers (3 InstancedMesh draw calls)
 *  - USS Nimitz Supercarrier (CVN-68) in Upper NY Bay aligned North toward Lower Manhattan
 *  - 3D Volumetric Sunlit Cumulus Cloud Banks
 */
export function buildNewYorkWorld(
  maxAnisotropy: number,
  initialPreset: AtmospherePreset,
): WorldEnvironmentRig {
  const root = new THREE.Group();
  const palette = ATMOSPHERE_PRESETS[initialPreset];

  // 1. Bruneton/Hillaire Rayleigh/Mie Photorealistic Sky Dome (78 km radius for 90 km draw distance!)
  const skyMat = createSkyDomeMaterial(palette);
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(78000, 64, 48), skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = 10;
  root.add(skyMesh);

  // 2. Subtle High-Altitude Cirrus Wisps (96 km span) + Close-Up Parallax Accents (Primary 3D Cumulus comes from VolumetricCloudPass!)
  const cloudMat = createCloudSeaMaterial(palette, 0.24, 0.00022);
  const cloudGeo = new THREE.PlaneGeometry(96000, 96000, 1, 1);
  cloudGeo.rotateX(-Math.PI / 2);
  const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
  cloudMesh.position.y = 3300;
  cloudMesh.frustumCulled = false;
  cloudMesh.renderOrder = 8;
  root.add(cloudMesh);

  const cloudLowMat = createCloudSeaMaterial(palette, 0.16, 0.0003);
  const cloudLowMesh = new THREE.Mesh(cloudGeo, cloudLowMat);
  cloudLowMesh.position.y = 1480;
  cloudLowMesh.frustumCulled = false;
  cloudLowMesh.visible = false; // Replaced by real raymarched 3D VolumetricCloudPass
  root.add(cloudLowMesh);

  const volumetricClouds = buildVolumetricCloudBanks(initialPreset, 9600, 680, 2050, 26);
  volumetricClouds.mesh.renderOrder = 7;
  volumetricClouds.mesh.visible = false; // Replaced by true 3D raymarched VolumetricCloudPass!
  root.add(volumetricClouds.mesh);

  // 3. Hudson River, East River, Upper NY Bay & Atlantic Ocean Reflective Water (150 km x 150 km horizon!)
  const waterMat = createWaterShaderMaterial(palette);
  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(150000, 150000), waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = 0;
  waterMesh.receiveShadow = false;
  waterMesh.renderOrder = 4;
  root.add(waterMesh);

  // 4. Manhattan Island, Central Park, Brooklyn & Jersey Landmasses with Aerial Satellite Ground Texture
  const createUrbanGroundTexture = (aniso: number): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 1024;
    const ctx = c.getContext('2d')!;
    // Base muted metropolitan granite/asphalt
    ctx.fillStyle = '#383d45';
    ctx.fillRect(0, 0, 1024, 1024);

    let s = 41299;
    const r = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const blockW = 64;
    const blockH = 44;
    for (let y = 0; y < 1024; y += blockH) {
      for (let x = 0; x < 1024; x += blockW) {
        // Sidewalk concrete perimeter around each city block
        ctx.fillStyle = '#62676f';
        ctx.fillRect(x + 4, y + 3, blockW - 8, blockH - 6);

        const pick = r();
        if (pick < 0.16) {
          // Lush park plaza / tree canopy courtyard
          const g = 72 + Math.floor(r() * 24);
          ctx.fillStyle = `rgb(${46 + Math.floor(r() * 14)}, ${g}, ${45 + Math.floor(r() * 14)})`;
          ctx.fillRect(x + 7, y + 6, blockW - 14, blockH - 12);
        } else {
          // Subdivided brownstone / mid-rise rooftops + inner air-shaft courtyards
          const subs = 2 + Math.floor(r() * 3);
          const sw = (blockW - 14) / subs;
          for (let k = 0; k < subs; k++) {
            const v = pick < 0.56 ? 88 + Math.floor(r() * 36) : 56 + Math.floor(r() * 26);
            ctx.fillStyle = `rgb(${v + 3}, ${v}, ${v - 2})`;
            ctx.fillRect(x + 7 + k * sw + 1, y + 6, sw - 2, blockH - 12);
            // Rooftop mechanical penthouse / HVAC unit silhouette
            if (r() > 0.45) {
              const hv = Math.max(36, v - 16);
              ctx.fillStyle = `rgb(${hv}, ${hv + 1}, ${hv + 3})`;
              ctx.fillRect(x + 9 + k * sw, y + 9, Math.max(4, sw * 0.45), Math.max(4, (blockH - 18) * 0.42));
            }
          }
        }
      }
    }
    // Major avenues & cross-streets with subtle dashed centerlines
    ctx.fillStyle = 'rgba(26, 30, 36, 0.92)';
    for (let x = 0; x < 1024; x += 128) ctx.fillRect(x - 3, 0, 7, 1024);
    for (let y = 0; y < 1024; y += 88) ctx.fillRect(0, y - 2, 1024, 5);
    ctx.fillStyle = 'rgba(182, 162, 114, 0.24)';
    for (let x = 0; x < 1024; x += 128) {
      for (let y = 0; y < 1024; y += 16) ctx.fillRect(x, y, 1, 8);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(10, 18);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(aniso, 8);
    return tex;
  };

  const urbanGroundTex = createUrbanGroundTexture(maxAnisotropy);
  const boroughGroundTex = urbanGroundTex.clone();
  boroughGroundTex.needsUpdate = true;
  boroughGroundTex.repeat.set(16, 32);

  const landMat = new THREE.MeshStandardMaterial({
    map: urbanGroundTex,
    color: 0xc8ccd0,
    roughness: 0.92,
    metalness: 0.04,
  });
  const boroughLandMat = new THREE.MeshStandardMaterial({
    map: boroughGroundTex,
    color: 0xbec4c8,
    roughness: 0.94,
    metalness: 0.03,
  });
  const concretePbr = getPbrTextureSet('concrete', maxAnisotropy, 4, 4);
  const metalPbr = getPbrTextureSet('metal', maxAnisotropy, 3, 3);
  const grassPbr = getPbrTextureSet('grass', maxAnisotropy, 6, 6);

  const parkMat = new THREE.MeshStandardMaterial({
    color: 0x5c7c52,
    map: grassPbr.map,
    normalMap: grassPbr.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: grassPbr.roughnessMap,
    roughness: 0.92,
    metalness: 0.02,
  });
  const seawallMat = new THREE.MeshStandardMaterial({
    color: 0x9fa4aa,
    map: concretePbr.map,
    normalMap: concretePbr.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: concretePbr.roughnessMap,
    roughness: 0.86,
    metalness: 0.08,
  });

  // Group for procedural Manhattan buildings/landmass (auto-hidden once real Sketchfab nyc_manhattan.glb loads!)
  const proceduralManhattanGroup = new THREE.Group();
  root.add(proceduralManhattanGroup);

  // Tapered Manhattan Island polygon shape (authentic Battery Park southern point)
  const manShape = new THREE.Shape();
  manShape.moveTo(-760, -5600);
  manShape.lineTo(760, -5600);
  manShape.lineTo(760, 720);
  manShape.lineTo(420, 1340);
  manShape.lineTo(60, 1590);
  manShape.lineTo(-260, 1540);
  manShape.lineTo(-680, 920);
  manShape.lineTo(-760, 720);
  manShape.closePath();

  const manGeo = new THREE.ExtrudeGeometry(manShape, { depth: 4.5, bevelEnabled: false });
  manGeo.rotateX(Math.PI / 2);
  const manhattanLand = new THREE.Mesh(manGeo, landMat);
  manhattanLand.position.y = 4.2;
  manhattanLand.receiveShadow = true;
  proceduralManhattanGroup.add(manhattanLand);

  // Central Park (Lush Green Belt + Jacqueline Kennedy Onassis Reservoir)
  const centralPark = new THREE.Mesh(new THREE.BoxGeometry(560, 1.4, 2100), parkMat);
  centralPark.position.set(0, 4.4, -2750);
  proceduralManhattanGroup.add(centralPark);

  const cpReservoir = new THREE.Mesh(
    new THREE.PlaneGeometry(320, 540),
    new THREE.MeshStandardMaterial({ color: 0x264b6e, roughness: 0.14, metalness: 0.55 }),
  );
  cpReservoir.rotation.x = -Math.PI / 2;
  cpReservoir.position.set(10, 5.25, -3150);
  proceduralManhattanGroup.add(cpReservoir);

  // Battery Park green tip
  const batteryPark = new THREE.Mesh(new THREE.CylinderGeometry(185, 220, 1.2, 12), parkMat);
  batteryPark.position.set(-60, 4.4, 1380);
  proceduralManhattanGroup.add(batteryPark);

  // Keep procedural borough slabs strictly inside fallback group so real Sketchfab Manhattan
  // sits cleanly surrounded by shimmering open Hudson/East Rivers & NY Harbor with ZERO straight grey box borders!
  const brooklynShore = new THREE.Mesh(new THREE.BoxGeometry(8800, 6.2, 16800), boroughLandMat);
  brooklynShore.position.set(6250, 3.0, -1400);
  proceduralManhattanGroup.add(brooklynShore);

  const jerseyShore = new THREE.Mesh(new THREE.BoxGeometry(9200, 9.2, 17400), boroughLandMat);
  jerseyShore.position.set(-6550, 4.5, -1200);
  proceduralManhattanGroup.add(jerseyShore);

  // Liberty Island (exact coordinates directly under Statue of Liberty at -1180, 2250!) with Fort Wood 11-Point Star Bastion
  const libertyBaseGroup = new THREE.Group();
  libertyBaseGroup.position.set(-1180, 0, 2250);

  const libertySeawall = new THREE.Mesh(new THREE.CylinderGeometry(86, 98, 4.6, 22), seawallMat);
  libertySeawall.position.y = 2.3;
  libertySeawall.renderOrder = 2;
  libertyBaseGroup.add(libertySeawall);

  const libertyPark = new THREE.Mesh(new THREE.CylinderGeometry(80, 84, 0.9, 22), parkMat);
  libertyPark.position.y = 4.7;
  libertyPark.renderOrder = 2;
  libertyBaseGroup.add(libertyPark);

  // Iconic 11-point star-shaped granite Fort Wood bastion walls surrounding the pedestal
  const fortShape = new THREE.Shape();
  const starPts = 11;
  for (let i = 0; i < starPts * 2; i++) {
    const a = (i / (starPts * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? 50 : 35;
    const sx = Math.cos(a) * r;
    const sy = Math.sin(a) * r;
    if (i === 0) fortShape.moveTo(sx, sy);
    else fortShape.lineTo(sx, sy);
  }
  fortShape.closePath();
  const fortGeo = new THREE.ExtrudeGeometry(fortShape, { depth: 6.2, bevelEnabled: false });
  fortGeo.rotateX(Math.PI / 2);
  const fortGraniteMat = new THREE.MeshStandardMaterial({
    color: 0x8f8578,
    roughness: 0.86,
    metalness: 0.08,
  });
  const fortWood = new THREE.Mesh(fortGeo, fortGraniteMat);
  fortWood.position.y = 10.6;
  fortWood.renderOrder = 2;
  libertyBaseGroup.add(fortWood);

  // Harbor ferry pier & concrete jetty extending northwest toward Battery Park / NJ
  const pierMesh = new THREE.Mesh(new THREE.BoxGeometry(46, 2.2, 16), seawallMat);
  pierMesh.position.set(-92, 2.8, -14);
  pierMesh.rotation.y = 0.24;
  pierMesh.renderOrder = 2;
  libertyBaseGroup.add(pierMesh);

  // 28 Lush dark-emerald parkland trees ringing Liberty Island promenade (1 InstancedMesh!)
  const lTreeGeo = new THREE.ConeGeometry(5.2, 11.5, 6);
  lTreeGeo.translate(0, 5.75, 0);
  const lTreeMat = new THREE.MeshStandardMaterial({ color: 0x1b341c, roughness: 0.92, metalness: 0.02 });
  const lTreeIm = new THREE.InstancedMesh(lTreeGeo, lTreeMat, 28);
  const ltDummy = new THREE.Object3D();
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2 + 0.14;
    const rr = 58 + (i % 3) * 7.2;
    ltDummy.position.set(Math.cos(a) * rr, 4.9, Math.sin(a) * rr);
    const sc = 0.82 + ((i * 37) % 10) * 0.05;
    ltDummy.scale.set(sc, sc * 1.05, sc);
    ltDummy.updateMatrix();
    lTreeIm.setMatrixAt(i, ltDummy.matrix);
  }
  lTreeIm.instanceMatrix.needsUpdate = true;
  lTreeIm.renderOrder = 2;
  libertyBaseGroup.add(lTreeIm);
  mergeStaticSubtree(libertyBaseGroup, { freezeMatrices: true });
  root.add(libertyBaseGroup);

  const govIsland = new THREE.Mesh(new THREE.CylinderGeometry(240, 280, 4.5, 12), parkMat);
  govIsland.position.set(420, 2.2, 2180);
  govIsland.renderOrder = 2;
  proceduralManhattanGroup.add(govIsland);

  // 5. Three Photorealistic Architectural PBR Skyscraper Facade Materials
  const glassTex = createManhattanFacadeTextures('glass', maxAnisotropy);
  const stoneTex = createManhattanFacadeTextures('limestone', maxAnisotropy);
  const darkTex = createManhattanFacadeTextures('darkglass', maxAnisotropy);

  const glassMat = new THREE.MeshStandardMaterial({
    map: glassTex.map,
    roughnessMap: glassTex.roughnessMap,
    emissiveMap: glassTex.emissiveMap,
    emissive: new THREE.Color(0xffdfa8),
    emissiveIntensity: palette.cityIntensity * 1.2,
    roughness: 0.28,
    metalness: 0.72,
  });

  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex.map,
    roughnessMap: stoneTex.roughnessMap,
    emissiveMap: stoneTex.emissiveMap,
    emissive: new THREE.Color(0xffd292),
    emissiveIntensity: palette.cityIntensity * 1.0,
    roughness: 0.76,
    metalness: 0.12,
  });

  const darkGlassMat = new THREE.MeshStandardMaterial({
    map: darkTex.map,
    roughnessMap: darkTex.roughnessMap,
    emissiveMap: darkTex.emissiveMap,
    emissive: new THREE.Color(0xffe4b8),
    emissiveIntensity: palette.cityIntensity * 1.35,
    roughness: 0.24,
    metalness: 0.78,
  });

  // 6. 1,150+ Instanced PBR Skyscrapers (Manhattan Financial District + Midtown + Uptown + Brooklyn + Jersey City)
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  boxGeo.translate(0, 0.5, 0);

  const glassPlacements: Array<[number, number, number, number, number]> = [];
  const stonePlacements: Array<[number, number, number, number, number]> = [];
  const darkPlacements: Array<[number, number, number, number, number]> = [];

  let bSeed = 90210;
  const bRand = () => {
    bSeed = (bSeed * 1664525 + 1013904223) >>> 0;
    return bSeed / 4294967296;
  };

  const heroExclusions: Array<[number, number, number]> = [
    [840, 820, 145],   // One WTC (Lower Manhattan FiDi)
    [280, -320, 130],  // Empire State Building (Midtown)
    [760, -680, 115],  // Chrysler Building (Midtown East)
  ];

  // Manhattan Avenue/Street Grid Blocks
  for (let gz = -5250; gz <= 1360; gz += 98) {
    const halfW = gz > 700 ? Math.max(110, 680 - (gz - 700) * 0.68) : 680;
    for (let gx = -halfW; gx <= halfW; gx += 88) {
      // Leave Central Park completely open!
      if (Math.abs(gx) < 315 && gz < -1650 && gz > -3850) continue;
      // Leave Broadway / 5th Ave corridors & landmark plazas clear
      if (heroExclusions.some(([hx, hz, hr]) => Math.hypot(gx - hx, gz - hz) < hr)) continue;
      if (bRand() < 0.12) continue;

      const x = gx + (bRand() - 0.5) * 26;
      const z = gz + (bRand() - 0.5) * 24;

      // Realistic NYC Skyline Density Profile:
      // Peak 1: Financial District (z ~ +950)
      // Peak 2: Midtown Manhattan (z ~ -850, especially Billionaires' Row around -1550)
      const fidiFactor = Math.exp(-Math.pow((z - 1020) / 480, 2));
      const midtownFactor = Math.exp(-Math.pow((z + 920) / 820, 2));
      const centralSpine = Math.exp(-Math.pow(x / 460, 2));
      const skylineBoost = Math.max(fidiFactor, midtownFactor) * (0.45 + 0.55 * centralSpine);

      const baseH = 26 + bRand() * 58;
      const tallH = skylineBoost > 0.25 && bRand() > 0.35
        ? skylineBoost * (110 + bRand() * 195)
        : skylineBoost * 55;
      const h = Math.min(340, baseH + tallH);
      const w = 32 + bRand() * 32;
      const d = 32 + bRand() * 34;

      const pick = bRand();
      if (h > 135 && pick < 0.48) {
        glassPlacements.push([x, 4.0, z, w, h, d] as unknown as [number, number, number, number, number]);
      } else if (pick < 0.72) {
        stonePlacements.push([x, 4.0, z, w, h, d] as unknown as [number, number, number, number, number]);
      } else {
        darkPlacements.push([x, 4.0, z, w, h, d] as unknown as [number, number, number, number, number]);
      }
    }
  }

  // Brooklyn Downtown, Williamsburg, Long Island City & Jersey City / Hoboken Waterfront clusters
  for (let i = 0; i < 420; i++) {
    const isJersey = i % 2 === 0;
    const depth = Math.pow(bRand(), 1.35) * 2600;
    const x = isJersey ? -1620 - depth : 1540 + depth;
    const z = -4400 + bRand() * 6800;
    const w = 36 + bRand() * 48;
    const nearWater = depth < 650;
    const h = 18 + bRand() * (nearWater && Math.abs(z - 200) < 1600 ? 128 : 48);
    const list = i % 3 === 0 ? glassPlacements : i % 3 === 1 ? stonePlacements : darkPlacements;
    list.push([x, isJersey ? 8.8 : 5.8, z, w, h, w] as unknown as [number, number, number, number, number]);
  }

  const buildInstancedTowers = (
    items: Array<number[]>,
    mat: THREE.MeshStandardMaterial,
    targetParent: THREE.Object3D = proceduralManhattanGroup,
  ) => {
    const im = new THREE.InstancedMesh(boxGeo, mat, items.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < items.length; i++) {
      const [x, y, z, w, h, d] = items[i];
      dummy.position.set(x, y, z);
      dummy.scale.set(w, h, d ?? w);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    targetParent.add(im);
  };

  buildInstancedTowers(glassPlacements as unknown as number[][], glassMat);
  buildInstancedTowers(stonePlacements as unknown as number[][], stoneMat);
  buildInstancedTowers(darkPlacements as unknown as number[][], darkGlassMat);

  // 7. Iconic Multi-Part New York City Architectural Landmarks
  // Real Blender/Sketchfab Hero GLBs stream into heroLandmarksGroup and stay permanently visible
  // atop the photogrammetric Manhattan base so every iconic silhouette is razor-sharp!
  const heroLandmarksGroup = new THREE.Group();
  root.add(heroLandmarksGroup);

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x46505e,
    normalMap: metalPbr.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: metalPbr.roughnessMap,
    roughness: 0.46,
    metalness: 0.72,
    envMapIntensity: 0.85,
  });
  const redBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
  const aviationBeacons: THREE.Mesh[] = [];
  const heroEmissiveMats: THREE.MeshStandardMaterial[] = [];

  // Stamp hero skyscraper footprints into spatial collision registry so they are NEVER pass-through
  const stampHeroLandmarks = () => {
    cityCollisionRegistry.stampBox(840, 820, 36, 36, 545);
    cityCollisionRegistry.stampBox(280, -320, 46, 34, 448);
    cityCollisionRegistry.stampBox(760, -680, 32, 32, 324);
  };
  stampHeroLandmarks();

  // A. One World Trade Center (Freedom Tower — 541m tall squarely on Lower Manhattan FiDi land!)
  const wtcGroup = new THREE.Group();
  wtcGroup.position.set(840, 4, 820);
  const wtcBase = new THREE.Mesh(new THREE.BoxGeometry(62, 58, 62), stoneMat);
  wtcBase.position.y = 29;
  const wtcShaft = new THREE.Mesh(new THREE.CylinderGeometry(28, 38, 359, 8), glassMat);
  wtcShaft.position.y = 58 + 179.5;
  wtcShaft.rotation.y = Math.PI / 8;
  const wtcRing = new THREE.Mesh(new THREE.CylinderGeometry(26, 28, 12, 8), steelMat);
  wtcRing.position.y = 420;
  const wtcSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 3.8, 124, 8), steelMat);
  wtcSpire.position.y = 426 + 62;
  const wtcBeacon = new THREE.Mesh(new THREE.SphereGeometry(2.6, 8, 8), redBeaconMat);
  wtcBeacon.position.set(840, 549, 820);
  aviationBeacons.push(wtcBeacon);
  heroLandmarksGroup.add(wtcBeacon);
  wtcGroup.add(wtcBase, wtcShaft, wtcRing, wtcSpire);
  heroLandmarksGroup.add(wtcGroup);

  // B. Empire State Building (443m Art Deco stepped limestone icon on Midtown Manhattan land!)
  const esbGroup = new THREE.Group();
  esbGroup.position.set(280, 4, -320);
  const esbTiers: Array<[number, number, number, number]> = [
    [94, 42, 62, 21],
    [62, 252, 46, 42 + 126],
    [46, 48, 36, 294 + 24],
    [32, 38, 26, 342 + 19],
    [16, 24, 16, 380 + 12],
  ];
  for (const [w, h, d, cy] of esbTiers) {
    const tier = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stoneMat);
    tier.position.y = cy;
    esbGroup.add(tier);
  }
  const esbSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 3.2, 64, 8), steelMat);
  esbSpire.position.y = 404 + 32;
  const esbBeacon = new THREE.Mesh(new THREE.SphereGeometry(2.2, 8, 8), redBeaconMat);
  esbBeacon.position.set(280, 450, -320);
  aviationBeacons.push(esbBeacon);
  heroLandmarksGroup.add(esbBeacon);
  esbGroup.add(esbSpire);
  heroLandmarksGroup.add(esbGroup);

  // C. Chrysler Building (319m Art Deco Sunburst Crown on Midtown East land!)
  const chryslerGroup = new THREE.Group();
  chryslerGroup.position.set(760, 4, -680);
  const cBase = new THREE.Mesh(new THREE.BoxGeometry(58, 92, 58), stoneMat);
  cBase.position.y = 46;
  const cTower = new THREE.Mesh(new THREE.BoxGeometry(40, 152, 40), stoneMat);
  cTower.position.y = 92 + 76;
  const cCrown = new THREE.Mesh(new THREE.ConeGeometry(22, 46, 8), steelMat);
  cCrown.position.y = 244 + 23;
  const cNeedle = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 1.8, 38, 6), steelMat);
  cNeedle.position.y = 290 + 19;
  chryslerGroup.add(cBase, cTower, cCrown, cNeedle);
  heroLandmarksGroup.add(chryslerGroup);

  // Helper to stream & attach each Blender/Sketchfab Hero Landmark GLB cleanly with PBR enrichment
  const attachHeroLandmarkGlb = (
    url: string,
    pos: [number, number, number],
    fallbackGroup: THREE.Object3D,
    opts: {
      roughness: number;
      metalness: number;
      envIntensity: number;
      addGlow?: boolean;
      useConcreteNormal?: boolean;
      tintHex?: number;
      useGlassFacade?: boolean;
    },
  ) => {
    void loadWorldAssetGlb(url, maxAnisotropy, {
      roughness: opts.roughness,
      metalness: opts.metalness,
      envIntensity: opts.envIntensity,
      receiveShadow: true,
    }).then((loaded) => {
      if (!loaded) return;
      loaded.scene.position.set(pos[0], pos[1], pos[2]);
      loaded.scene.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          mesh.renderOrder = 1; // Front-to-back Early-Z priority!
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const rawMat of mats) {
            const m = rawMat as THREE.MeshStandardMaterial;
            if (!m || !m.isMeshStandardMaterial) continue;
            if (opts.tintHex !== undefined && m.color) {
              m.color.setHex(opts.tintHex);
            }
            if (opts.useGlassFacade && !m.map) {
              m.map = glassTex.map;
              m.roughnessMap = glassTex.roughnessMap;
            }
            if (!m.normalMap && opts.useConcreteNormal) {
              m.normalMap = concretePbr.normalMap;
              m.normalScale = new THREE.Vector2(0.45, 0.45);
            }
            if (opts.addGlow && m.emissive && m.emissive.r + m.emissive.g + m.emissive.b > 0.05) {
              heroEmissiveMats.push(m);
            } else if (opts.addGlow && m.roughness < 0.42) {
              // Subtle warm interior window glow on glass hero towers at dusk/night
              m.emissiveMap = glassTex.emissiveMap;
              m.emissive = new THREE.Color(0xffcf88);
              m.emissiveIntensity = palette.cityIntensity * 0.85;
              heroEmissiveMats.push(m);
            }
            m.needsUpdate = true;
          }
        }
      });
      heroLandmarksGroup.add(loaded.scene);
      fallbackGroup.visible = false;
    });
  };

  attachHeroLandmarkGlb('/models/wtc.glb', [840, 4, 820], wtcGroup, {
    roughness: 0.18,
    metalness: 0.78,
    envIntensity: 1.45,
    addGlow: true,
    tintHex: 0x22384e,
    useGlassFacade: true,
  });
  attachHeroLandmarkGlb('/models/empire_state.glb', [280, 4, -320], esbGroup, {
    roughness: 0.66,
    metalness: 0.18,
    envIntensity: 1.05,
    addGlow: true,
    tintHex: 0x8c8172,
    useConcreteNormal: true,
  });
  attachHeroLandmarkGlb('/models/chrysler.glb', [760, 4, -680], chryslerGroup, {
    roughness: 0.36,
    metalness: 0.58,
    envIntensity: 1.28,
    addGlow: true,
    tintHex: 0x767d88,
  });

  // =========================================================================
  // GTA 6 / RAGE 9 3-TIER CITY ARCHITECTURE:
  //   Tier 0: 360° Distant Outer-Borough Horizon Skyline Impostor (1 draw call)
  //   Tier 1: Real Photogrammetric Manhattan GLB with Tri-Planar Parallax Interior Shader
  //   Tier 2: Dynamic Player Streaming Bubble (Pooled 3D Rooftop Penthouses, Spires & FAA Beacons)
  // =========================================================================

  // TIER 0: Macro 360° Horizon Skyline Impostor Ring (Jersey City, Brooklyn, Queens, Bronx)
  const impostorTex = createSkylineImpostorTexture();
  const impostorMat = createSkylineImpostorMaterial(
    palette,
    impostorTex.albedoMap,
    impostorTex.emissiveMap,
  );
  const impostorRing = new THREE.Mesh(
    new THREE.CylinderGeometry(11800, 11800, 960, 48, 1, true),
    impostorMat,
  );
  impostorRing.position.set(0, 465, -350);
  impostorRing.renderOrder = 5;
  root.add(impostorRing);

  // TIER 1: GTA-6 Parallax Interior-Mapped Skyscraper Shader Material (applied directly to real Manhattan GLB!)
  let isMobileBubble = false;
  let bubbleRadiusM = 1750;
  const gtaCityMat = createGtaCityBuildingShaderMaterial(palette, bubbleRadiusM);

  // TIER 2: Dynamic Player Streaming Bubble — Pooled Zero-GC Instanced 3D Rooftop Detail
  // Only renders high-detail 3D rooftop penthouses, broadcast spires, and FAA beacons INSIDE the player bubble!
  const MAX_BUBBLE_ROOFS = 220;
  const MAX_BUBBLE_SPIRES = 120;
  const MAX_BUBBLE_BEACONS = 120;

  const penthouseGeo = new THREE.BoxGeometry(1, 1, 1);
  penthouseGeo.translate(0, 0.5, 0);
  const penthouseMat = new THREE.MeshStandardMaterial({
    color: 0x7c8592,
    map: concretePbr.map,
    normalMap: concretePbr.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: concretePbr.roughnessMap,
    roughness: 0.78,
    metalness: 0.22,
  });
  const bubblePenthouseMesh = new THREE.InstancedMesh(penthouseGeo, penthouseMat, MAX_BUBBLE_ROOFS);
  bubblePenthouseMesh.count = 0;
  bubblePenthouseMesh.frustumCulled = false;
  bubblePenthouseMesh.renderOrder = 2;
  root.add(bubblePenthouseMesh);

  const spireGeo = new THREE.CylinderGeometry(0.35, 1.35, 1, 6);
  spireGeo.translate(0, 0.5, 0);
  const bubbleSpireMesh = new THREE.InstancedMesh(spireGeo, steelMat, MAX_BUBBLE_SPIRES);
  bubbleSpireMesh.count = 0;
  bubbleSpireMesh.frustumCulled = false;
  root.add(bubbleSpireMesh);

  const beaconGeo = new THREE.SphereGeometry(1.75, 6, 6);
  const bubbleBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
  const bubbleBeaconMesh = new THREE.InstancedMesh(beaconGeo, bubbleBeaconMat, MAX_BUBBLE_BEACONS);
  bubbleBeaconMesh.count = 0;
  bubbleBeaconMesh.frustumCulled = false;
  root.add(bubbleBeaconMesh);

  let streamSites: readonly RoofStreamSite[] = cityCollisionRegistry.getRoofSites();
  let lastBubbleX = Number.NaN;
  let lastBubbleZ = Number.NaN;
  const bubbleDummy = new THREE.Object3D();

  const refreshStreamingBubble = (playerX: number, playerZ: number, force = false) => {
    if (!force && !Number.isNaN(lastBubbleX)) {
      const dx = playerX - lastBubbleX;
      const dz = playerZ - lastBubbleZ;
      if (dx * dx + dz * dz < 42 * 42) return;
    }
    lastBubbleX = playerX;
    lastBubbleZ = playerZ;

    const maxRoofs = isMobileBubble ? 96 : MAX_BUBBLE_ROOFS;
    const activeSites = selectStreamingBubbleSites(
      { x: playerX, y: 0, z: playerZ },
      streamSites,
      bubbleRadiusM,
      maxRoofs,
    );

    let roofCount = 0;
    let spireCount = 0;
    let beaconCount = 0;
    const maxSpires = isMobileBubble ? 52 : MAX_BUBBLE_SPIRES;
    const maxBeacons = isMobileBubble ? 52 : MAX_BUBBLE_BEACONS;

    for (let i = 0; i < activeSites.length; i++) {
      const s = activeSites[i];
      // 1. Rooftop mechanical penthouse / crown setback structure (deeply seated so it never floats!)
      const pw = s.footprintM * (0.42 + s.seed * 0.30);
      const pd = s.footprintM * (0.42 + ((s.seed * 3.7) % 1) * 0.30);
      const ph = 5.8 + s.seed * 7.8;
      bubbleDummy.position.set(s.x, s.y - 2.6, s.z);
      bubbleDummy.rotation.set(0, s.seed * Math.PI * 0.5, 0);
      bubbleDummy.scale.set(pw, ph, pd);
      bubbleDummy.updateMatrix();
      bubblePenthouseMesh.setMatrixAt(roofCount++, bubbleDummy.matrix);

      // 2. Broadcast antenna spire on tall skyscrapers inside bubble
      let topTipY = s.y - 2.6 + ph;
      if (s.hasSpire && spireCount < maxSpires) {
        const spireH = 22 + s.seed * 48 + (s.y > 240 ? 32 : 0);
        bubbleDummy.position.set(s.x, topTipY - 1.2, s.z);
        bubbleDummy.rotation.set(0, 0, 0);
        bubbleDummy.scale.set(1, spireH, 1);
        bubbleDummy.updateMatrix();
        bubbleSpireMesh.setMatrixAt(spireCount++, bubbleDummy.matrix);
        topTipY = s.y + ph + spireH;
      }

      // 3. Blinking FAA red aviation obstruction beacon atop tall buildings/spires inside bubble
      if (s.hasBeacon && beaconCount < maxBeacons) {
        bubbleDummy.position.set(s.x, topTipY + 1.2, s.z);
        bubbleDummy.rotation.set(0, 0, 0);
        bubbleDummy.scale.set(1, 1, 1);
        bubbleDummy.updateMatrix();
        bubbleBeaconMesh.setMatrixAt(beaconCount++, bubbleDummy.matrix);
      }
    }

    bubblePenthouseMesh.count = roofCount;
    bubblePenthouseMesh.instanceMatrix.needsUpdate = true;
    bubbleSpireMesh.count = spireCount;
    bubbleSpireMesh.instanceMatrix.needsUpdate = true;
    bubbleBeaconMesh.count = beaconCount;
    bubbleBeaconMesh.instanceMatrix.needsUpdate = true;
  };

  // Stream REAL Sketchfab Photogrammetric Manhattan GLB (78k tris, 1 merged draw call!)
  // Upgraded live with GTA 6 Parallax Interior Mapping + Baked Exact 3D Spatial Building Collisions!
  void loadWorldAssetGlb('/models/nyc_manhattan.glb', maxAnisotropy, {
    roughness: 0.48,
    metalness: 0.36,
    envIntensity: 1.32,
    overrideMaterial: gtaCityMat,
    mergeStatic: true,
  }).then((loaded) => {
    if (!loaded) return;
    // Center Manhattan over Battery Park (+1300) through Midtown (-2200) cleanly above harbor water
    loaded.scene.position.set(0, 9.0, -450);
    loaded.scene.updateMatrixWorld(true);

    // Collect world-space vertices to bake EXACT real skyscraper collisions + rooftop streaming coordinates!
    let totalVerts = 0;
    loaded.scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.renderOrder = 2; // Early-Z before ocean/impostor/sky
        const pos = mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
        if (pos) totalVerts += pos.count;
      }
    });

    if (totalVerts > 0) {
      const worldCoords = new Float32Array(totalVerts * 3);
      const tmp = new THREE.Vector3();
      let offset = 0;
      loaded.scene.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          const pos = mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
          if (!pos) return;
          for (let i = 0; i < pos.count; i++) {
            tmp.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
            worldCoords[offset++] = tmp.x;
            worldCoords[offset++] = tmp.y;
            worldCoords[offset++] = tmp.z;
          }
        }
      });
      streamSites = cityCollisionRegistry.bakeWorldVertices(worldCoords);
      // Re-stamp hero skyscraper footprints after bake so WTC / ESB / Chrysler are always solid
      stampHeroLandmarks();
      refreshStreamingBubble(lastBubbleX || 0, lastBubbleZ || 2200, true);
    }

    root.add(loaded.scene);
    // Cleanly replace procedural Manhattan boxes & flat gray slabs with real parallax-shaded Manhattan!
    proceduralManhattanGroup.visible = false;
  });

  // D. Brooklyn Bridge (Spanning the East River from Lower Manhattan to Brooklyn — Flyable Underneath!)
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(1480, 0, 820);
  const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(880, 4.5, 28), seawallMat);
  bridgeDeck.position.y = 38;
  bridgeGroup.add(bridgeDeck);
  for (const tx of [-210, 210]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(24, 88, 36), stoneMat);
    tower.position.set(tx, 44, 0);
    bridgeGroup.add(tower);
    for (const dir of [-1, 1]) {
      for (const zOff of [-12, 12]) {
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 225, 5), steelMat);
        cable.position.set(tx + dir * 105, 62, zOff);
        cable.rotation.z = dir * 1.32;
        bridgeGroup.add(cable);
      }
    }
  }
  heroLandmarksGroup.add(bridgeGroup);
  attachHeroLandmarkGlb('/models/brooklyn_bridge.glb', [1480, 0, 820], bridgeGroup, {
    roughness: 0.78,
    metalness: 0.26,
    envIntensity: 0.92,
    tintHex: 0x6f675d,
    useConcreteNormal: true,
  });

  // E. Statue of Liberty (Grounded squarely on Liberty Island in Upper New York Bay!)
  const libertyGroup = new THREE.Group();
  libertyGroup.position.set(-1180, 4.8, 2250);
  const pedMat = new THREE.MeshStandardMaterial({ color: 0xb8a995, roughness: 0.88 });
  const copperMat = new THREE.MeshStandardMaterial({ color: 0x6ba694, roughness: 0.52, metalness: 0.35 });
  const ped = new THREE.Mesh(new THREE.BoxGeometry(26, 46, 26), pedMat);
  ped.position.y = 23;
  const robe = new THREE.Mesh(new THREE.ConeGeometry(9.5, 36, 10), copperMat);
  robe.position.y = 46 + 18;
  const head = new THREE.Mesh(new THREE.SphereGeometry(3.8, 10, 8), copperMat);
  head.position.y = 84;
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 14, 6), copperMat);
  arm.position.set(3.2, 88, 0);
  arm.rotation.z = -0.18;
  const torchFlame = new THREE.Mesh(
    new THREE.SphereGeometry(1.9, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffc857 }),
  );
  torchFlame.position.set(4.4, 96, 0);
  libertyGroup.add(ped, robe, head, arm, torchFlame);
  heroLandmarksGroup.add(libertyGroup);
  attachHeroLandmarkGlb('/models/statue_liberty.glb', [-1180, 4.8, 2250], libertyGroup, {
    roughness: 0.54,
    metalness: 0.38,
    envIntensity: 1.28,
  });

  // 8. USS Dwight D. Eisenhower Supercarrier (CVN-69) in Upper NY Bay facing North (-Z) toward Manhattan!
  const carrierGroup = new THREE.Group();
  carrierGroup.position.set(CARRIER_CENTER_X, 0, CARRIER_CENTER_Z);
  const proceduralCarrierGroup = new THREE.Group();
  carrierGroup.add(proceduralCarrierGroup);

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x47515c,
    roughness: 0.72,
    metalness: 0.32,
  });
  const hullLower = new THREE.Mesh(
    new THREE.BoxGeometry(44, CARRIER_DECK_Y - 1, CARRIER_LENGTH_M - 30),
    hullMat,
  );
  hullLower.position.y = (CARRIER_DECK_Y - 1) * 0.5;
  proceduralCarrierGroup.add(hullLower);

  const deckTex = createCarrierDeckTexture(maxAnisotropy);
  const deckMat = new THREE.MeshStandardMaterial({
    map: deckTex,
    roughness: 0.74,
    metalness: 0.16,
  });
  const flightDeck = new THREE.Mesh(
    new THREE.BoxGeometry(CARRIER_BEAM_M, 2.2, CARRIER_LENGTH_M),
    deckMat,
  );
  flightDeck.position.y = CARRIER_DECK_Y - 1.1;
  flightDeck.receiveShadow = true;
  proceduralCarrierGroup.add(flightDeck);

  // Starboard Superstructure Island + Radar Mast (fallback while CVN-69 GLB loads)
  const island = new THREE.Mesh(new THREE.BoxGeometry(12, 24, 48), hullMat);
  island.position.set(31, CARRIER_DECK_Y + 12, 18);
  const bridgeGlass = new THREE.Mesh(
    new THREE.BoxGeometry(12.4, 3.2, 16),
    new THREE.MeshStandardMaterial({ color: 0x162433, roughness: 0.15, metalness: 0.8 }),
  );
  bridgeGlass.position.set(31, CARRIER_DECK_Y + 20, 6);
  const radarMast = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 2.2, 22, 6), steelMat);
  radarMast.position.set(31, CARRIER_DECK_Y + 34, 18);
  const mastBeacon = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 8), redBeaconMat);
  mastBeacon.position.set(31, CARRIER_DECK_Y + 46, 18);
  aviationBeacons.push(mastBeacon);
  proceduralCarrierGroup.add(island, bridgeGlass, radarMast, mastBeacon);

  // Stream REAL Sketchfab USS Dwight D. Eisenhower CVN-69 GLB (deck flush at local y = 0!)
  void loadWorldAssetGlb('/models/cvn69.glb', maxAnisotropy, {
    roughness: 0.62,
    metalness: 0.36,
    envIntensity: 1.22,
    receiveShadow: true,
  }).then((loaded) => {
    if (!loaded) return;
    loaded.scene.position.set(0, CARRIER_DECK_Y, 0);
    loaded.scene.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) c.renderOrder = 1;
    });
    carrierGroup.add(loaded.scene);
    proceduralCarrierGroup.visible = false;
  });

  // 8B. US Navy IFLOLS ("Meatball") Optical Landing System on CVN-69 Port Sponson + Catapult Steam + JBDs + Deck Edge Lights
  const iflolsGroup = new THREE.Group();
  iflolsGroup.position.set(-28.5, CARRIER_DECK_Y + 2.4, 44);
  const iflolsHousing = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 4.6, 1.4),
    new THREE.MeshStandardMaterial({ color: 0x15191f, roughness: 0.85, metalness: 0.25 }),
  );
  iflolsGroup.add(iflolsHousing);

  const datumGreenMat = new THREE.MeshBasicMaterial({ color: 0x22ff88 });
  for (const sx of [-4.4, -3.4, 3.4, 4.4]) {
    const datum = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.36, 0.24), datumGreenMat);
    datum.position.set(sx, 0, 0.72);
    iflolsGroup.add(datum);
  }
  const meatballMat = new THREE.MeshBasicMaterial({ color: 0xffb830 });
  const meatballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.56, 12, 10), meatballMat);
  meatballMesh.position.set(0, 0, 0.78);
  iflolsGroup.add(meatballMesh);

  const waveOffRedMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const waveOffLights: THREE.Mesh[] = [];
  for (const sx of [-2.0, 2.0]) {
    for (const sy of [-1.4, 0, 1.4]) {
      const wl = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.72, 0.22), waveOffRedMat);
      wl.position.set(sx, sy, 0.76);
      wl.visible = false;
      waveOffLights.push(wl);
      iflolsGroup.add(wl);
    }
  }
  carrierGroup.add(iflolsGroup);

  // Raised hydraulic steel Jet Blast Deflectors (JBDs) behind Catapults 1 & 2
  const jbdMat = new THREE.MeshStandardMaterial({ color: 0x2b323b, roughness: 0.62, metalness: 0.55 });
  for (const cx of [-8.5, 9.5]) {
    const jbd = new THREE.Mesh(new THREE.BoxGeometry(8.8, 3.4, 0.45), jbdMat);
    jbd.position.set(cx, CARRIER_DECK_Y + 1.25, -44);
    jbd.rotation.x = 0.62;
    jbd.renderOrder = 2;
    carrierGroup.add(jbd);
  }

  // Animated billowing steam catapult vapor plumes rising gently along Catapult Tracks 1 & 2
  const steamTex = createCumulusCloudTexture();
  const catSteamPuffs: Array<{ mesh: THREE.Mesh; baseX: number; baseZ: number; phase: number; speed: number }> = [];
  const catSteamGeo = new THREE.PlaneGeometry(7.5, 7.5);
  for (let i = 0; i < 14; i++) {
    const sMat = new THREE.MeshBasicMaterial({
      map: steamTex,
      color: 0xeaf2f8,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const puff = new THREE.Mesh(catSteamGeo, sMat);
    const catX = i % 2 === 0 ? -8.5 : 9.5;
    const catZ = -58 - (i % 7) * 14.5;
    puff.position.set(catX, CARRIER_DECK_Y + 1.4, catZ);
    puff.renderOrder = 4;
    carrierGroup.add(puff);
    catSteamPuffs.push({
      mesh: puff,
      baseX: catX,
      baseZ: catZ,
      phase: (i * 0.37) % 1.0,
      speed: 0.24 + (i % 3) * 0.05,
    });
  }

  // Carrier deck-edge night/dusk lighting beads along port & starboard catwalks
  const deckLightGeo = new THREE.SphereGeometry(0.42, 6, 6);
  const deckAmberMat = new THREE.MeshBasicMaterial({ color: 0xffc668 });
  const deckWhiteMat = new THREE.MeshBasicMaterial({ color: 0xe6f4ff });
  const deckLightsGroup = new THREE.Group();
  for (let lz = -140; lz <= 140; lz += 28) {
    const lPort = new THREE.Mesh(deckLightGeo, lz > 20 ? deckWhiteMat : deckAmberMat);
    lPort.position.set(-CARRIER_BEAM_M * 0.47, CARRIER_DECK_Y + 0.45, lz);
    const lStbd = new THREE.Mesh(deckLightGeo, deckAmberMat);
    lStbd.position.set(CARRIER_BEAM_M * 0.47, CARRIER_DECK_Y + 0.45, lz);
    deckLightsGroup.add(lPort, lStbd);
  }
  mergeStaticSubtree(deckLightsGroup, { freezeMatrices: true });
  carrierGroup.add(deckLightsGroup);

  // Animated turbulent Kelvin V-wake churning behind CVN-69's stern!
  const wakeMat = createCarrierWakeShaderMaterial(palette);
  const wakeMesh = new THREE.Mesh(new THREE.PlaneGeometry(118, 560), wakeMat);
  wakeMesh.rotation.x = -Math.PI / 2;
  wakeMesh.position.set(0, 0.42, CARRIER_LENGTH_M * 0.5 + 275);
  wakeMesh.renderOrder = 5;
  carrierGroup.add(wakeMesh);

  root.add(carrierGroup);

  // Dummy placeholders for Lohegaon-only interface fields
  const dummyPivot = new THREE.Object3D();
  const dummyTerrainMat = new THREE.ShaderMaterial();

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

    cloudMat.uniforms.uSunDir.value.copy(p.sunDir);
    cloudMat.uniforms.uCloudBase.value.copy(p.cloudBase);
    cloudMat.uniforms.uCloudLit.value.copy(p.cloudLit);
    cloudMat.uniforms.uFogColor.value.copy(p.fog);

    cloudLowMat.uniforms.uSunDir.value.copy(p.sunDir);
    cloudLowMat.uniforms.uCloudBase.value.copy(p.cloudBase);
    cloudLowMat.uniforms.uCloudLit.value.copy(p.cloudLit);
    cloudLowMat.uniforms.uFogColor.value.copy(p.fog);

    volumetricClouds.applyAtmosphere(presetKey);

    waterMat.uniforms.uSunDir.value.copy(p.sunDir);
    waterMat.uniforms.uSunColor.value.copy(p.sunColor);
    waterMat.uniforms.uSkyColor.value.copy(p.waterSky);
    waterMat.uniforms.uHorizonColor.value.copy(p.horizon);
    waterMat.uniforms.uFogColor.value.copy(p.fog);
    waterMat.uniforms.uFogDensity.value = p.fogDensity;
    if (waterMat.uniforms.uNightMode) waterMat.uniforms.uNightMode.value = p.nightMode;

    wakeMat.uniforms.uSunColor.value.copy(p.sunColor);
    wakeMat.uniforms.uSkyColor.value.copy(p.horizon);

    // Brighten Manhattan office window lights smoothly at dusk/night, glass-reflection dominated in bright daylight!
    const winGlow = p.cityIntensity;
    glassMat.emissiveIntensity = winGlow * 1.15;
    stoneMat.emissiveIntensity = winGlow * 0.95;
    darkGlassMat.emissiveIntensity = winGlow * 1.3;
    for (const hm of heroEmissiveMats) {
      hm.emissiveIntensity = Math.max(0.35, winGlow * 1.1);
    }

    // Sync GTA-6 Parallax Skyscraper Shader & Horizon Impostor Ring with live atmosphere
    gtaCityMat.uniforms.uSunDir.value.copy(p.sunDir);
    gtaCityMat.uniforms.uSunColor.value.copy(p.sunColor);
    gtaCityMat.uniforms.uHemiSky.value.copy(p.hemiSky);
    gtaCityMat.uniforms.uHemiGround.value.copy(p.hemiGround);
    gtaCityMat.uniforms.uSkyColor.value.copy(p.midSky);
    gtaCityMat.uniforms.uHorizonColor.value.copy(p.horizon);
    gtaCityMat.uniforms.uFogColor.value.copy(p.fog);
    gtaCityMat.uniforms.uFogDensity.value = p.fogDensity;
    gtaCityMat.uniforms.uCityIntensity.value = winGlow;

    impostorMat.uniforms.uSunDir.value.copy(p.sunDir);
    impostorMat.uniforms.uFogColor.value.copy(p.fog);
    impostorMat.uniforms.uHorizonColor.value.copy(p.horizon);
    impostorMat.uniforms.uCityIntensity.value = winGlow;
  };

  const setMobileMode = (mobile: boolean) => {
    isMobileBubble = mobile;
    // GTA-6 Adaptive Mobile Bubble: preserves full visual fidelity while sizing rooftop bubble efficiently
    bubbleRadiusM = mobile ? 1300 : 1850;
    gtaCityMat.uniforms.uBubbleRadius.value = bubbleRadiusM;
    cloudMat.uniforms.uMobileMode.value = mobile ? 1.0 : 0.0;
    cloudLowMat.uniforms.uMobileMode.value = mobile ? 1.0 : 0.0;
    cloudMesh.visible = true;
    cloudLowMesh.visible = false;
    if (!Number.isNaN(lastBubbleX)) {
      refreshStreamingBubble(lastBubbleX, lastBubbleZ, true);
    }
  };

  const update = (time: number, playerPos: THREE.Vector3, floatingOrigin?: THREE.Vector3) => {
    skyMat.uniforms.uTime.value = time;
    skyMat.uniforms.uCameraAlt.value = Math.max(0, playerPos.y);
    cloudMat.uniforms.uTime.value = time;
    cloudLowMat.uniforms.uTime.value = time;
    waterMat.uniforms.uTime.value = time;
    wakeMat.uniforms.uTime.value = time;
    gtaCityMat.uniforms.uTime.value = time;
    gtaCityMat.uniforms.uPlayerPos.value.copy(playerPos);
    if (floatingOrigin) {
      waterMat.uniforms.uWorldOrigin.value.copy(floatingOrigin);
      cloudMat.uniforms.uWorldOrigin.value.copy(floatingOrigin);
      cloudLowMat.uniforms.uWorldOrigin.value.copy(floatingOrigin);
      gtaCityMat.uniforms.uWorldOrigin.value.copy(floatingOrigin);
    }
    volumetricClouds.update(time);
    skyMesh.position.copy(playerPos);

    // Dynamically stream high-detail 3D rooftop architecture & FAA beacons strictly inside player bubble!
    refreshStreamingBubble(playerPos.x, playerPos.z);

    const blink = (time % 1.4) < 0.7;
    bubbleBeaconMesh.visible = blink;
    for (const b of aviationBeacons) {
      b.visible = blink;
    }

    // Update live CVN-69 IFLOLS optical meatball & wave-off lights
    const iflols = computeCarrierIflolsState(
      playerPos.x,
      playerPos.y,
      playerPos.z,
      CARRIER_CENTER_X,
      CARRIER_CENTER_Z,
      CARRIER_DECK_Y,
    );
    meatballMesh.position.y = iflols.ballOffset * 1.45;
    meatballMat.color.setHex(iflols.waveOff ? 0xff3b30 : iflols.inGlideslope ? 0xffcc44 : 0xff9f1c);
    const waveBlink = iflols.waveOff && (time % 0.36) < 0.18;
    for (const wl of waveOffLights) {
      wl.visible = waveBlink;
    }

    // Animate rising steam catapult vapor plumes drifting aft across bow tracks
    for (const p of catSteamPuffs) {
      const life = (time * p.speed + p.phase) % 1.0;
      p.mesh.position.set(
        p.baseX + Math.sin(time * 0.9 + p.phase * 6.2) * 1.6 + life * 4.2,
        CARRIER_DECK_Y + 0.7 + life * 6.2,
        p.baseZ + life * 11.5,
      );
      const sc = 0.55 + life * 1.35;
      p.mesh.scale.setScalar(sc);
      p.mesh.rotation.y = (playerPos.x - CARRIER_CENTER_X) * 0.0005;
      (p.mesh.material as THREE.MeshBasicMaterial).opacity =
        Math.sin(life * Math.PI) * 0.24;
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
    terrainMat: dummyTerrainMat,
    waterMat,
    beaconBeamPivot: dummyPivot,
    atcObstructionLight: wtcBeacon,
    papiLights: [],
    rabbitStrobes: [],
    applyAtmosphere,
    setMobileMode,
    update,
  };
}
