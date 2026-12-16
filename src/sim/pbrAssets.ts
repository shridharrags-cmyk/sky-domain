import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { generateProceduralOceanFftBundle } from './oceanFftGenerator';
import type { AtmospherePreset } from './types';

export type PbrMaterialKind =
  | 'asphalt'
  | 'rock'
  | 'grass'
  | 'concrete'
  | 'metal'
  | 'snow'
  | 'sand'
  | 'cliff'
  | 'alpine_grass'
  | 'forest'
  | 'soil'
  | 'plant_concrete'
  | 'corrugated'
  | 'rust';

export interface PbrTextureSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

export interface V4TerrainPbrBundle {
  cliffDiff: THREE.Texture;
  cliffNor: THREE.Texture;
  cliffDisp: THREE.Texture;
  graniteDiff: THREE.Texture;
  graniteNor: THREE.Texture;
  meadowDiff: THREE.Texture;
  meadowNor: THREE.Texture;
  meadowDisp: THREE.Texture;
  alpineGrassDiff: THREE.Texture;
  snowDiff: THREE.Texture;
  snowNor: THREE.Texture;
  snowDisp: THREE.Texture;
  snowAerialDiff: THREE.Texture;
  beachDiff: THREE.Texture;
  forestDiff: THREE.Texture;
  soilDiff: THREE.Texture;
}

export interface OceanFftTextureBundle {
  fftNormalA: THREE.Texture;
  fftNormalB: THREE.Texture;
  foamCaustics: THREE.Texture;
}

export interface FoliageTextureSet {
  leafMap: THREE.Texture;
  leafAlphaMap: THREE.Texture;
  leafNormalMap: THREE.Texture;
  barkMap: THREE.Texture;
  barkNormalMap: THREE.Texture;
}

const HDRI_PATHS: Record<AtmospherePreset, string> = {
  daylight: '/hdri/daylight.hdr',
  dawn: '/hdri/cordium.hdr',
  cordium: '/hdri/cordium.hdr',
  twilight: '/hdri/twilight.hdr',
  night: '/hdri/night.hdr',
};

const textureLoader = new THREE.TextureLoader();
const hdrLoader = new HDRLoader();
hdrLoader.setDataType(THREE.HalfFloatType);

const pbrCache = new Map<string, PbrTextureSet>();
const foliageCache = new Map<string, FoliageTextureSet>();
const hdriRawCache = new Map<AtmospherePreset, Promise<THREE.DataTexture | null>>();
let v4TerrainCache: V4TerrainPbrBundle | null = null;
let oceanFftCache: OceanFftTextureBundle | null = null;

function configureTiledTexture(
  tex: THREE.Texture,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX: number,
  repeatY: number,
  clampEdge = false,
): THREE.Texture {
  tex.wrapS = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(maxAnisotropy, 16);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * Loads and caches a real CC0 Poly Haven PBR texture triplet (diffuse, normal, roughness)
 * from /textures/pbr/{kind}_{diff,nor,rough}.jpg with optimal mobile/desktop anisotropy & wrapping.
 */
export function getPbrTextureSet(
  kind: PbrMaterialKind,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
): PbrTextureSet {
  const key = `${kind}_${repeatX}x${repeatY}`;
  const cached = pbrCache.get(key);
  if (cached) return cached;

  const map = configureTiledTexture(
    textureLoader.load(`/textures/pbr/${kind}_diff.webp`),
    true,
    maxAnisotropy,
    repeatX,
    repeatY,
  );
  const normalMap = configureTiledTexture(
    textureLoader.load(`/textures/pbr/${kind}_nor.webp`),
    false,
    maxAnisotropy,
    repeatX,
    repeatY,
  );
  const roughnessMap = configureTiledTexture(
    textureLoader.load(`/textures/pbr/${kind}_rough.webp`),
    false,
    maxAnisotropy,
    repeatX,
    repeatY,
  );

  const set: PbrTextureSet = { map, normalMap, roughnessMap };
  pbrCache.set(key, set);
  return set;
}

/**
 * V4 Photorealism Poly Haven Photogrammetry Terrain Bundle
 * Uses 100%-persisted CC0 Poly Haven diffuse + normal + roughness/cavity maps (ZERO 404s!).
 */
export function getV4TerrainPbrBundle(maxAnisotropy: number): V4TerrainPbrBundle {
  if (v4TerrainCache) return v4TerrainCache;

  const loadTex = (path: string, isColor: boolean) =>
    configureTiledTexture(textureLoader.load(path), isColor, maxAnisotropy, 1, 1);

  v4TerrainCache = {
    cliffDiff: loadTex('/textures/pbr/cliff_diff.webp', true),
    cliffNor: loadTex('/textures/pbr/cliff_nor.webp', false),
    cliffDisp: loadTex('/textures/pbr/cliff_rough.webp', false),
    graniteDiff: loadTex('/textures/pbr/rock_diff.webp', true),
    graniteNor: loadTex('/textures/pbr/rock_nor.webp', false),
    meadowDiff: loadTex('/textures/pbr/grass_diff.webp', true),
    meadowNor: loadTex('/textures/pbr/grass_nor.webp', false),
    meadowDisp: loadTex('/textures/pbr/grass_rough.webp', false),
    alpineGrassDiff: loadTex('/textures/pbr/alpine_grass_diff.webp', true),
    snowDiff: loadTex('/textures/pbr/snow_diff.webp', true),
    snowNor: loadTex('/textures/pbr/snow_nor.webp', false),
    snowDisp: loadTex('/textures/pbr/snow_rough.webp', false),
    snowAerialDiff: loadTex('/textures/pbr/snow_diff.webp', true),
    beachDiff: loadTex('/textures/pbr/sand_diff.webp', true),
    forestDiff: loadTex('/textures/pbr/forest_diff.webp', true),
    soilDiff: loadTex('/textures/pbr/soil_diff.webp', true),
  };

  return v4TerrainCache;
}

/**
 * V4 Instant In-Memory Tessendorf JONSWAP 2D-FFT Ocean Wave Normal+Height Maps & Worley Foam/Caustics Bundle.
 */
export function getOceanFftTextures(maxAnisotropy: number): OceanFftTextureBundle {
  if (oceanFftCache) return oceanFftCache;
  oceanFftCache = generateProceduralOceanFftBundle(maxAnisotropy);
  return oceanFftCache;
}

/**
 * Loads real photographed CC0 Poly Haven SpeedTree-grade foliage leaf/twig cards
 * (diffuse + alpha mask + normal) and tree bark maps for hyper-realistic GPU-instanced forests.
 */
export function getFoliageTextureSet(
  species: 'fir' | 'broadleaf',
  maxAnisotropy: number,
): FoliageTextureSet {
  const cached = foliageCache.get(species);
  if (cached) return cached;

  const leafPrefix = species === 'fir' ? 'fir_twig' : 'broadleaf';
  const barkPrefix = species === 'fir' ? 'fir_bark' : 'broadleaf_bark';

  const set: FoliageTextureSet = {
    leafMap: configureTiledTexture(
      textureLoader.load(`/textures/foliage/${leafPrefix}_diff.webp`),
      true,
      maxAnisotropy,
      1,
      1,
      true,
    ),
    leafAlphaMap: configureTiledTexture(
      textureLoader.load(`/textures/foliage/${leafPrefix}_alpha.webp`),
      false,
      maxAnisotropy,
      1,
      1,
      true,
    ),
    leafNormalMap: configureTiledTexture(
      textureLoader.load(`/textures/foliage/${leafPrefix}_nor.webp`),
      false,
      maxAnisotropy,
      1,
      1,
      true,
    ),
    barkMap: configureTiledTexture(
      textureLoader.load(`/textures/foliage/${barkPrefix}_diff.webp`),
      true,
      maxAnisotropy,
      2,
      4,
      false,
    ),
    barkNormalMap: configureTiledTexture(
      textureLoader.load(`/textures/foliage/${barkPrefix}_nor.webp`),
      false,
      maxAnisotropy,
      2,
      4,
      false,
    ),
  };

  foliageCache.set(species, set);
  return set;
}

/**
 * Loads raw equirectangular CC0 Poly Haven HDRI sky texture (cached per atmosphere preset).
 */
export function loadHdriEquirectangular(
  preset: AtmospherePreset,
): Promise<THREE.DataTexture | null> {
  const existing = hdriRawCache.get(preset);
  if (existing) return existing;

  const promise = new Promise<THREE.DataTexture | null>((resolve) => {
    hdrLoader.load(
      HDRI_PATHS[preset],
      (tex) => {
        tex.mapping = THREE.EquirectangularReflectionMapping;
        resolve(tex);
      },
      undefined,
      () => {
        resolve(null);
      },
    );
  });
  hdriRawCache.set(preset, promise);
  return promise;
}

export function preloadAllHdriSkies(): void {
  (['cordium', 'dawn', 'daylight', 'twilight', 'night'] as AtmospherePreset[]).forEach((p) => {
    void loadHdriEquirectangular(p);
  });
}

export async function buildHdriPmremEnvironment(
  renderer: THREE.WebGLRenderer,
  preset: AtmospherePreset,
): Promise<THREE.WebGLRenderTarget | null> {
  const raw = await loadHdriEquirectangular(preset);
  if (!raw) return null;
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromEquirectangular(raw);
    pmrem.dispose();
    return rt;
  } catch {
    return null;
  }
}
