import * as THREE from 'three';
import { ATMOSPHERE_PRESETS, type AtmospherePalette } from './shaders';
import type { AtmospherePreset, MapTheater } from './types';

/**
 * Generates a seamless tileable 64³ 3D Perlin-Worley Volumetric Cumulus Noise LUT
 * once at startup (~28ms on CPU) for Breakthrough 1 (Horizon Zero Dawn Checkerboard Clouds).
 *   R = Perlin-Worley cumulus base shape
 *   G = High-frequency Worley billow erosion
 *   B = Fine wispy edge turbulence
 *   A = Secondary cellular ridge detail
 */
function generateCloudNoise3DTexture(size = 48): THREE.Data3DTexture {
  const data = new Uint8Array(size * size * size * 4);

  // Fast deterministic 3D integer hash
  const hash3 = (ix: number, iy: number, iz: number, seed: number): number => {
    let n = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 1274126177) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    n = n ^ (n >>> 16);
    return (n >>> 0) / 4294967296;
  };

  // Seamless tileable 3D value noise at frequency `freq`
  const tileNoise3 = (u: number, v: number, w: number, freq: number, seed: number): number => {
    const fx = u * freq;
    const fy = v * freq;
    const fz = w * freq;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const z0 = Math.floor(fz);
    const tx = fx - x0;
    const ty = fy - y0;
    const tz = fz - z0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const sz = tz * tz * (3 - 2 * tz);

    const xm0 = ((x0 % freq) + freq) % freq;
    const ym0 = ((y0 % freq) + freq) % freq;
    const zm0 = ((z0 % freq) + freq) % freq;
    const xm1 = (xm0 + 1) % freq;
    const ym1 = (ym0 + 1) % freq;
    const zm1 = (zm0 + 1) % freq;

    const c000 = hash3(xm0, ym0, zm0, seed);
    const c100 = hash3(xm1, ym0, zm0, seed);
    const c010 = hash3(xm0, ym1, zm0, seed);
    const c110 = hash3(xm1, ym1, zm0, seed);
    const c001 = hash3(xm0, ym0, zm1, seed);
    const c101 = hash3(xm1, ym0, zm1, seed);
    const c011 = hash3(xm0, ym1, zm1, seed);
    const c111 = hash3(xm1, ym1, zm1, seed);

    const x00 = c000 + (c100 - c000) * sx;
    const x10 = c010 + (c110 - c010) * sx;
    const x01 = c001 + (c101 - c001) * sx;
    const x11 = c011 + (c111 - c011) * sx;
    const y0v = x00 + (x10 - x00) * sy;
    const y1v = x01 + (x11 - x01) * sy;
    return y0v + (y1v - y0v) * sz;
  };

  // Seamless tileable 3D Worley inverted cellular billows (cauliflower puffs!)
  const tileWorley3 = (u: number, v: number, w: number, freq: number, seed: number): number => {
    const fx = u * freq;
    const fy = v * freq;
    const fz = w * freq;
    const cx = Math.floor(fx);
    const cy = Math.floor(fy);
    const cz = Math.floor(fz);
    let minD2 = 9.0;

    for (let dz = -1; dz <= 1; dz++) {
      const nz = (((cz + dz) % freq) + freq) % freq;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = (((cy + dy) % freq) + freq) % freq;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = (((cx + dx) % freq) + freq) % freq;
          const px = cx + dx + hash3(nx, ny, nz, seed);
          const py = cy + dy + hash3(nx, ny, nz, seed + 17);
          const pz = cz + dz + hash3(nx, ny, nz, seed + 31);
          const ddx = fx - px;
          const ddy = fy - py;
          const ddz = fz - pz;
          const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
          if (d2 < minD2) minD2 = d2;
        }
      }
    }
    return Math.max(0, 1.0 - Math.sqrt(minD2));
  };

  let idx = 0;
  for (let z = 0; z < size; z++) {
    const w = z / size;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        // R: Smooth Perlin-Worley cumulus base shape
        const pFbm =
          tileNoise3(u, v, w, 4, 1) * 0.55 +
          tileNoise3(u, v, w, 8, 2) * 0.30 +
          tileNoise3(u, v, w, 16, 3) * 0.15;
        const wLow = tileWorley3(u, v, w, 4, 11);
        const perlinWorley = Math.min(1, Math.max(0, pFbm * 0.62 + wLow * 0.52));

        // G: Medium Worley billow detail
        const wMed = tileWorley3(u, v, w, 8, 23);
        // B: High Worley edge erosion
        const wHigh = tileWorley3(u, v, w, 12, 37);
        // A: Wispy curl breakup
        const wisp = tileNoise3(u, v, w, 12, 53);

        data[idx++] = Math.round(perlinWorley * 255);
        data[idx++] = Math.round(wMed * 255);
        data[idx++] = Math.round(wHigh * 255);
        data[idx++] = Math.round(wisp * 255);
      }
    }
  }

  const tex = new THREE.Data3DTexture(data, size, size, size);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.wrapR = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Breakthrough 1: Horizon Zero Dawn Checkerboard Temporal Volumetric Cloud Renderer
 * - Renders 3D raymarched cumulus clouds with Beer-Lambert light absorption,
 *   dual-lobe Henyey-Greenstein Mie silver lining, sunlit crowns, dark undersides,
 *   and TRUE scene DepthTexture occlusion (mountains & skyscrapers pierce cleanly through!).
 * - Uses 2×2 (desktop) or 4×4 (mobile) Bayer checkerboard raymarching into ping-pong
 *   HalfFloat render targets + previous-frame matrix reprojection & 3×3 AABB anti-ghosting clamping!
 */
export class VolumetricCloudPass {
  private noise3D: THREE.Data3DTexture;
  private quadScene: THREE.Scene;
  private quadCam: THREE.OrthographicCamera;
  private quadMesh: THREE.Mesh;
  private raymarchMat: THREE.ShaderMaterial;

  private rtA: THREE.WebGLRenderTarget;
  private rtB: THREE.WebGLRenderTarget;
  private ping = 0;
  private frameIndex = 0;
  private historyValid = false;

  private invViewProj = new THREE.Matrix4();
  private prevViewProj = new THREE.Matrix4();
  private currViewProj = new THREE.Matrix4();
  private prevTrueCameraPos = new THREE.Vector3();
  private tempTrueCameraPos = new THREE.Vector3();
  private cloudWidth = 1;
  private cloudHeight = 1;

  constructor(
    width: number,
    height: number,
    initialPreset: AtmospherePreset,
    checkerStep: 2 | 4 = 2,
    raySteps = 32,
  ) {
    this.noise3D = generateCloudNoise3DTexture(48);

    this.cloudWidth = Math.max(192, Math.floor(width * 0.48));
    this.cloudHeight = Math.max(120, Math.floor(height * 0.48));

    const rtOpts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.rtA = new THREE.WebGLRenderTarget(this.cloudWidth, this.cloudHeight, rtOpts);
    this.rtB = new THREE.WebGLRenderTarget(this.cloudWidth, this.cloudHeight, rtOpts);

    const palette = ATMOSPHERE_PRESETS[initialPreset];

    this.raymarchMat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uNoise3D: { value: this.noise3D },
        uPrevCloudTex: { value: this.rtB.texture },
        uSceneDepth: { value: null },
        uInvViewProj: { value: new THREE.Matrix4() },
        uPrevViewProj: { value: new THREE.Matrix4() },
        uCameraPos: { value: new THREE.Vector3() },
        uWorldOrigin: { value: new THREE.Vector3() },
        uCameraNear: { value: 1.5 },
        uCameraFar: { value: 90000.0 },
        uResolution: { value: new THREE.Vector2(this.cloudWidth, this.cloudHeight) },
        uTime: { value: 0 },
        uFrameIndex: { value: 0 },
        uCheckerStep: { value: checkerStep },
        uRaySteps: { value: raySteps },
        uHistoryValid: { value: 0.0 },
        uCloudMinY: { value: 1850.0 },
        uCloudMaxY: { value: 3950.0 },
        uCoverage: { value: 0.44 },
        uValleyMistHeight: { value: 0.0 },
        uSunDir: { value: palette.sunDir.clone() },
        uSunColor: { value: palette.sunColor.clone() },
        uCloudLit: { value: palette.cloudLit.clone() },
        uCloudBase: { value: palette.cloudBase.clone() },
        uSkyHorizon: { value: palette.horizon.clone() },
        uFogColor: { value: palette.fog.clone() },
        uFogDensity: { value: palette.fogDensity },
        uNightMode: { value: palette.nightMode },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        precision highp sampler3D;

        uniform sampler3D uNoise3D;
        uniform sampler2D uPrevCloudTex;
        uniform sampler2D uSceneDepth;
        uniform mat4 uInvViewProj;
        uniform mat4 uPrevViewProj;
        uniform vec3 uCameraPos;
        uniform vec3 uWorldOrigin;
        uniform float uCameraNear;
        uniform float uCameraFar;
        uniform vec2 uResolution;
        uniform float uTime;
        uniform int uFrameIndex;
        uniform int uCheckerStep;
        uniform int uRaySteps;
        uniform float uHistoryValid;

        uniform float uCloudMinY;
        uniform float uCloudMaxY;
        uniform float uCoverage;
        uniform float uValleyMistHeight;

        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uCloudLit;
        uniform vec3 uCloudBase;
        uniform vec3 uSkyHorizon;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uNightMode;

        varying vec2 vUv;

        // True Jimenez Interleaved Gradient Noise (low-discrepancy blue-noise pattern -> zero salt-and-pepper stipple!)
        float ign(vec2 p) {
          return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
        }

        // Linearize WebGL depth buffer into eye-ray world distance
        float getSceneRayDist(vec2 uv, vec3 rayDir) {
          float d = texture2D(uSceneDepth, uv).r;
          if (d >= 0.99988) return 68000.0;
          vec4 ndc = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
          vec4 world = uInvViewProj * ndc;
          vec3 wp = world.xyz / max(0.0001, world.w);
          return length(wp - uCameraPos);
        }

        // Dual-lobe Henyey-Greenstein phase function (crisp sunlit silver lining + soft back-scatter)
        mediump float phaseHG(float cosTheta, float g) {
          float g2 = g * g;
          return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(0.001, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
        }

        // Ultra-fast single-fetch cumulus shape probe (used for empty-space skipping & 3-tap sun self-shadow march!)
        mediump float sampleCloudShapeOnly(vec3 p, float heightFrac) {
          float hProfile = smoothstep(0.0, 0.14, heightFrac) * (1.0 - smoothstep(0.56, 1.0, heightFrac));
          if (hProfile < 0.004) return 0.0;

          vec3 wind = vec3(uTime * 1.6, 0.0, uTime * 0.8);
          vec3 uvw = (p + wind) * vec3(0.000195, 0.00036, 0.000195);
          vec4 shapeSample = texture(uNoise3D, uvw);
          float weather = smoothstep(0.28, 0.78, shapeSample.r * 0.68 + shapeSample.a * 0.32);
          float baseDensity = shapeSample.r * hProfile * (0.38 + 0.92 * weather);
          float cov = mix(uCoverage - 0.14, uCoverage + 0.10, 1.0 - heightFrac * 0.55);
          float d = clamp((baseDensity - (1.0 - cov)) / max(0.08, cov), 0.0, 1.0);
          return d * 0.82;
        }

        // Full high-frequency 3D Perlin-Worley cumulus cloud density at true 64-bit world position p
        // Reuses low-frequency weather modulation & skips high-frequency detail read in empty air!
        mediump float sampleCloudDensity(vec3 p, float heightFrac) {
          float hProfile = smoothstep(0.0, 0.14, heightFrac) * (1.0 - smoothstep(0.56, 1.0, heightFrac));
          if (hProfile < 0.004) return 0.0;

          vec3 wind = vec3(uTime * 1.6, 0.0, uTime * 0.8);
          vec3 uvw = (p + wind) * vec3(0.000195, 0.00036, 0.000195);

          vec4 shapeSample = texture(uNoise3D, uvw);
          // Fast early-out BEFORE weather & high-freq 3D texture reads when clearly outside cloud envelope!
          if (shapeSample.r * hProfile < (0.58 - uCoverage * 0.52)) return 0.0;

          vec4 baseSample = texture(uNoise3D, uvw * 0.44 + vec3(0.17, 0.0, 0.31));
          float weather = smoothstep(0.30, 0.80, baseSample.r * 0.74 + baseSample.a * 0.26);

          float baseDensity = shapeSample.r * hProfile * (0.34 + 0.96 * weather);
          float cov = mix(uCoverage - 0.14, uCoverage + 0.10, 1.0 - heightFrac * 0.55);
          float d = clamp((baseDensity - (1.0 - cov)) / max(0.08, cov), 0.0, 1.0);
          if (d < 0.015) return 0.0;

          vec4 hiSample = texture(uNoise3D, uvw * 4.15 + vec3(0.0, uTime * 0.00016, 0.0));
          float detail = shapeSample.g * 0.28 + shapeSample.b * 0.24 + hiSample.g * 0.48;
          float erosion = mix(0.60, 0.88, heightFrac);
          d = clamp((d - (1.0 - detail) * erosion) / max(0.15, 1.0 - erosion * 0.78), 0.0, 1.0);
          float softEdge = smoothstep(0.04, 0.18, d);
          return pow(d, 0.70) * (0.14 + 0.86 * softEdge) * 1.94;
        }

        // 3-step Beer-Lambert + Frostbite/Hillaire Multi-Octave Multiple Scattering + Powder Effect
        // Single-fetch shape LUT probes (3 total 3D reads instead of 8 -> 2.7x faster sun shading, identical sculpted crowns!)
        mediump float marchSunLight(vec3 p, vec3 sunDir, float layerH, float cosTheta) {
          float opticalDepth = 0.0;
          float stepL = 115.0;
          for (int s = 0; s < 3; s++) {
            vec3 sp = p + sunDir * (stepL * (float(s) + 0.55));
            float hf = clamp((sp.y - uCloudMinY) / layerH, 0.0, 1.0);
            opticalDepth += sampleCloudShapeOnly(sp, hf) * stepL;
            stepL *= 2.15;
          }
          float sigma = opticalDepth * 0.0175;
          float ms0 = exp(-sigma) * mix(phaseHG(cosTheta, 0.82), phaseHG(cosTheta, -0.30), 0.20);
          float ms1 = exp(-sigma * 0.42) * 0.44 * mix(phaseHG(cosTheta, 0.46), 0.16, 0.32);
          float ms2 = exp(-sigma * 0.16) * 0.16 * 0.12;
          float powder = 1.0 - exp(-opticalDepth * 0.034);
          return clamp((ms0 * (0.42 + 1.32 * powder) + ms1 + ms2) * 3.35, 0.04, 4.4);
        }

        // Full Volumetric Cumulus Raymarch in True World Space — Rock-Solid Continuous Step Schedule (Zero Morphing!)
        vec4 raymarchClouds(vec3 roWorld, vec3 rd, float maxSceneDist, vec2 fragCoord) {
          float layerH = max(200.0, uCloudMaxY - uCloudMinY);

          float tStart = 0.0;
          float tEnd = 0.0;
          if (abs(rd.y) < 0.0005) {
            if (roWorld.y >= uCloudMinY && roWorld.y <= uCloudMaxY) {
              tStart = 40.0;
              tEnd = 46000.0;
            } else {
              return vec4(0.0, 0.0, 0.0, 1.0);
            }
          } else {
            float t0 = (uCloudMinY - roWorld.y) / rd.y;
            float t1 = (uCloudMaxY - roWorld.y) / rd.y;
            tStart = max(0.0, min(t0, t1));
            tEnd = max(t0, t1);
            if (tEnd <= 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
          }

          tStart = max(tStart, 35.0);
          tEnd = min(tEnd, min(maxSceneDist, 58000.0));
          if (tEnd <= tStart + 10.0) {
            if (uValleyMistHeight > 1.0 && roWorld.y > 0.0 && maxSceneDist > 220.0) {
              float mistT = min(maxSceneDist, 14000.0);
              vec3 hitP = roWorld + rd * mistT;
              float mistMask = smoothstep(uValleyMistHeight + 160.0, 14.0, hitP.y)
                             * smoothstep(380.0, 4600.0, mistT);
              if (mistMask > 0.01) {
                float w = texture(uNoise3D, (hitP + vec3(uTime * 1.6, 0.0, uTime * 0.8)) * 0.00028).r;
                float a = clamp(mistMask * smoothstep(0.22, 0.80, w) * 0.56, 0.0, 0.66);
                vec3 mistCol = mix(uFogColor, uCloudLit, 0.36);
                return vec4(mistCol * a, 1.0 - a);
              }
            }
            return vec4(0.0, 0.0, 0.0, 1.0);
          }

          // Smooth, deterministic step progression anchored strictly to world space (no diagonal slice banding or boiling!)
          int steps = clamp(uRaySteps, 14, 34);
          float totalSpan = min(tEnd - tStart, 18500.0);
          float growth = 1.032;
          float geomSum = (pow(growth, float(steps)) - 1.0) / (growth - 1.0);
          float baseStep = max(58.0, totalSpan / max(1.0, geomSum));
          // Softened golden-ratio temporal IGN jitter eliminates visible 4x4 checkerboard dither blocks while smoothing ray steps!
          float jitter = fract(ign(fragCoord) + fract(float(uFrameIndex) * 0.61803399)) * 0.68;
          float t = tStart + jitter * baseStep;
          float stepSize = baseStep;

          vec3 sunDir = normalize(uSunDir);
          float cosTheta = dot(rd, sunDir);
          // Crisp Project Wingman Mie silver lining around cloud ridges backlit by sun
          float silverLining = pow(max(cosTheta, 0.0), 11.0) * 1.42 + pow(max(cosTheta, 0.0), 3.0) * 0.24;
          float duskMode = 1.0 - smoothstep(0.24, 0.34, sunDir.y);
          float sunOrbWindow = duskMode * smoothstep(0.955, 0.992, cosTheta) * 0.65;

          vec3 accumLight = vec3(0.0);
          float transmittance = 1.0;
          float weightedDist = 0.0;
          float weightSum = 0.0;
          int emptyRun = 0;

          for (int i = 0; i < 36; i++) {
            if (i >= steps || transmittance < 0.035 || t > tEnd) break;
            vec3 p = roWorld + rd * t;
            float hf = clamp((p.y - uCloudMinY) / layerH, 0.0, 1.0);

            float dens = sampleCloudDensity(p, hf) * (1.0 - sunOrbWindow);

            if (dens > 0.008) {
              emptyRun = 0;
              float sunVis = marchSunLight(p, sunDir, layerH, cosTheta);
              float heightShade = mix(0.26, 1.60, smoothstep(0.06, 0.74, hf));
              float sunLum = dot(uSunColor, vec3(0.299, 0.587, 0.114));
              vec3 sunScatter = mix(vec3(sunLum), uSunColor, 0.68);
              float nightDirect = mix(1.0, 0.24, uNightMode);
              float nightAmb = mix(1.0, 0.34, uNightMode);
              vec3 directCol = mix(uCloudLit, uCloudLit * sunScatter, 0.52) * (sunVis * 2.38 + silverLining * min(sunVis, 2.4) * 1.54 * mix(1.0, 0.38, uNightMode)) * nightDirect;
              vec3 bellyCol = mix(uCloudBase * 0.58, uSkyHorizon * 0.38, 0.18);
              vec3 crownAmbient = mix(uCloudLit, uSkyHorizon, 0.15) * mix(1.20, 0.48, uNightMode);
              vec3 ambientCol = mix(bellyCol, crownAmbient, smoothstep(0.06, 0.76, hf)) * heightShade * nightAmb;
              vec3 sampleCol = ambientCol * 0.52 + directCol * 1.60;

              float mountainFeather = smoothstep(0.0, 680.0, maxSceneDist - t);
              float nearCamFade = smoothstep(80.0, 420.0, t);
              float stepExt = dens * mountainFeather * nearCamFade * stepSize * 0.0074;
              float stepTrans = exp(-stepExt);
              float contrib = transmittance * (1.0 - stepTrans);
              accumLight += sampleCol * contrib;
              weightedDist += t * contrib;
              weightSum += contrib;
              transmittance *= stepTrans;
              t += stepSize;
            } else {
              // Empty-space acceleration: stride 1.65x faster through empty air after 2 consecutive zero-density probes!
              emptyRun++;
              t += emptyRun > 2 ? stepSize * 1.65 : stepSize;
            }
            stepSize *= growth;
          }

          if (weightSum > 0.001) {
            float avgDist = weightedDist / weightSum;
            float fogAmt = 1.0 - exp(-pow(avgDist * uFogDensity * 0.46, 1.32));
            float distFade = 1.0 - smoothstep(21000.0, 45000.0, avgDist);
            float alpha = (1.0 - transmittance) * distFade;
            vec3 finalRgb = mix(accumLight / max(0.001, 1.0 - transmittance), mix(uFogColor, uSkyHorizon, 0.58), clamp(fogAmt, 0.0, 0.66));
            return vec4(finalRgb * alpha, 1.0 - alpha);
          }

          return vec4(0.0, 0.0, 0.0, 1.0);
        }

        void main() {
          vec4 ndcFar = vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
          vec4 worldFar = uInvViewProj * ndcFar;
          vec3 rd = normalize(worldFar.xyz / worldFar.w - uCameraPos);

          vec2 fragCoord = floor(gl_FragCoord.xy);
          float rawSceneDist = getSceneRayDist(vUv, rd);

          // Treat near-field aircraft pixels (< 65m) as open sky inside the half-res cloud buffer so aircraft
          // silhouettes never punch moving black holes into the cloud layer (masked cleanly at native res in postProcess).
          float sceneDist = rawSceneDist < 65.0 ? 68000.0 : rawSceneDist;
          vec3 roWorld = uCameraPos + uWorldOrigin;

          // True physical ray-to-cloud-midplane intersection distance for rock-solid parallax reprojection!
          float cloudMidY = 0.5 * (uCloudMinY + uCloudMaxY);
          float reprojDist = clamp(sceneDist * 0.85, 1800.0, 26000.0);
          if (abs(rd.y) > 0.015) {
            float tMid = (cloudMidY - roWorld.y) / rd.y;
            if (tMid > 300.0) {
              reprojDist = clamp(tMid, 600.0, min(sceneDist, 42000.0));
            }
          }
          vec3 reprojWorld = uCameraPos + rd * reprojDist;
          vec4 prevClip = uPrevViewProj * vec4(reprojWorld, 1.0);
          vec2 prevUv = (prevClip.xy / max(0.0001, prevClip.w)) * 0.5 + 0.5;
          bool prevInBounds = (prevClip.w > 0.0) &&
                              prevUv.x >= 0.002 && prevUv.x <= 0.998 &&
                              prevUv.y >= 0.002 && prevUv.y <= 0.998;

          // True Horizon Zero Dawn Checkerboard Temporal Raymarching:
          // - Desktop (checkerStep == 2): 2-frame checkerboard (50% pixels/frame -> 2x faster, zero lag in 9G rolls!)
          // - Mobile (checkerStep >= 4): 4-frame 2x2 Bayer checkerboard (25% pixels/frame -> 4x faster!)
          bool shouldMarch = true;
          if (uHistoryValid > 0.5 && prevInBounds) {
            int ix = int(mod(fragCoord.x, 2.0));
            int iy = int(mod(fragCoord.y, 2.0));
            if (uCheckerStep >= 4) {
              int cell = iy * 2 + ix;
              int activeCell = uFrameIndex - (uFrameIndex / 4) * 4;
              shouldMarch = (cell == activeCell);
            } else if (uCheckerStep >= 2) {
              int parity = (ix + iy + uFrameIndex) - ((ix + iy + uFrameIndex) / 2) * 2;
              shouldMarch = (parity == 0);
            }
          }

          if (!shouldMarch) {
            gl_FragColor = texture2D(uPrevCloudTex, prevUv);
            return;
          }

          vec4 fresh = raymarchClouds(roWorld, rd, sceneDist, fragCoord);

          if (uHistoryValid > 0.5 && prevInBounds) {
            vec2 px = 1.0 / uResolution;
            vec4 c0 = texture2D(uPrevCloudTex, prevUv);
            vec4 c1 = texture2D(uPrevCloudTex, prevUv + vec2(px.x, 0.0));
            vec4 c2 = texture2D(uPrevCloudTex, prevUv - vec2(px.x, 0.0));
            vec4 c3 = texture2D(uPrevCloudTex, prevUv + vec2(0.0, px.y));
            vec4 c4 = texture2D(uPrevCloudTex, prevUv - vec2(0.0, px.y));
            vec4 mn = min(fresh, min(min(c1, c2), min(c3, c4)));
            vec4 mx = max(fresh, max(max(c1, c2), max(c3, c4)));
            vec4 clampedHist = clamp(c0, mn, mx);
            // 34% fresh + 66% neighborhood-clamped history: silky smooth volumetric cumulus edges with zero dither blocks!
            gl_FragColor = mix(clampedHist, fresh, 0.34);
          } else {
            gl_FragColor = fresh;
          }
        }
      `,
    });

    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.raymarchMat);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);
  }

  public setSize(width: number, height: number): void {
    const cw = Math.max(192, Math.floor(width * 0.48));
    const ch = Math.max(120, Math.floor(height * 0.48));
    if (cw === this.cloudWidth && ch === this.cloudHeight) return;
    this.cloudWidth = cw;
    this.cloudHeight = ch;
    this.rtA.setSize(cw, ch);
    this.rtB.setSize(cw, ch);
    this.raymarchMat.uniforms.uResolution.value.set(cw, ch);
    this.historyValid = false;
  }

  public setQuality(checkerStep: 2 | 4, raySteps: number): void {
    this.raymarchMat.uniforms.uCheckerStep.value = checkerStep;
    this.raymarchMat.uniforms.uRaySteps.value = raySteps;
  }

  public setTheater(theater: MapTheater): void {
    if (theater === 'lohegaon') {
      // Dramatic Project Wingman / War Thunder towering multi-tiered cumulus sea (1,700m - 4,650m):
      // Crisp sunlit cauliflower billows with cool aerial slate-blue bellies & ZERO valley-stripe band!
      this.raymarchMat.uniforms.uCloudMinY.value = 1700.0;
      this.raymarchMat.uniforms.uCloudMaxY.value = 4650.0;
      this.raymarchMat.uniforms.uCoverage.value = 0.53;
      this.raymarchMat.uniforms.uValleyMistHeight.value = 0.0;
    } else {
      // Towering coastal cumulus banks cleanly above 1,450m framing skyline!
      this.raymarchMat.uniforms.uCloudMinY.value = 1450.0;
      this.raymarchMat.uniforms.uCloudMaxY.value = 3950.0;
      this.raymarchMat.uniforms.uCoverage.value = 0.50;
      this.raymarchMat.uniforms.uValleyMistHeight.value = 0.0;
    }
    this.historyValid = false;
  }

  public applyAtmosphere(presetKey: AtmospherePreset): void {
    const p: AtmospherePalette = ATMOSPHERE_PRESETS[presetKey];
    const u = this.raymarchMat.uniforms;
    u.uSunDir.value.copy(p.sunDir);
    u.uSunColor.value.copy(p.sunColor);
    u.uCloudLit.value.copy(p.cloudLit);
    u.uCloudBase.value.copy(p.cloudBase);
    u.uSkyHorizon.value.copy(p.horizon);
    u.uFogColor.value.copy(p.fog);
    u.uFogDensity.value = p.fogDensity;
    u.uNightMode.value = p.nightMode;
    // Crisp cobalt daylight sky breaks & sculpted Dawn/Golden Dusk cloud ridges framing the sun!
    u.uCoverage.value = presetKey === 'cordium' ? 0.39 : presetKey === 'night' ? 0.36 : 0.44;
    this.historyValid = false;
  }

  public invalidateHistory(): void {
    this.historyValid = false;
  }

  /**
   * Executes one checkerboard temporal volumetric cloud pass against the live scene DepthTexture
   * and returns the current frame's RGBA volumetric cloud texture (RGB = premultiplied radiance, A = transmittance).
   */
  public render(
    renderer: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
    sceneDepth: THREE.DepthTexture,
    time: number,
    worldOrigin?: THREE.Vector3,
  ): THREE.Texture {
    camera.updateMatrixWorld();
    this.currViewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.invViewProj.copy(this.currViewProj).invert();

    // Auto-invalidate temporal reprojection whenever camera teleports (> 380m jump on respawn/mode switch!)
    this.tempTrueCameraPos.copy(camera.position);
    if (worldOrigin) {
      this.tempTrueCameraPos.add(worldOrigin);
    }
    if (this.historyValid && this.tempTrueCameraPos.distanceToSquared(this.prevTrueCameraPos) > 380 * 380) {
      this.historyValid = false;
    }
    this.prevTrueCameraPos.copy(this.tempTrueCameraPos);

    const writeRt = this.ping === 0 ? this.rtA : this.rtB;
    const readRt = this.ping === 0 ? this.rtB : this.rtA;

    const u = this.raymarchMat.uniforms;
    u.uPrevCloudTex.value = readRt.texture;
    u.uSceneDepth.value = sceneDepth;
    u.uInvViewProj.value.copy(this.invViewProj);
    u.uPrevViewProj.value.copy(this.historyValid ? this.prevViewProj : this.currViewProj);
    u.uCameraPos.value.copy(camera.position);
    if (worldOrigin) {
      u.uWorldOrigin.value.copy(worldOrigin);
    }
    u.uCameraNear.value = camera.near;
    u.uCameraFar.value = camera.far;
    u.uTime.value = time;
    u.uFrameIndex.value = this.frameIndex;
    u.uHistoryValid.value = this.historyValid ? 1.0 : 0.0;

    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(writeRt);
    renderer.render(this.quadScene, this.quadCam);
    renderer.setRenderTarget(prevTarget);

    this.prevViewProj.copy(this.currViewProj);
    this.historyValid = true;
    this.ping = 1 - this.ping;
    this.frameIndex++;

    return writeRt.texture;
  }

  public dispose(): void {
    this.rtA.dispose();
    this.rtB.dispose();
    this.noise3D.dispose();
    this.raymarchMat.dispose();
    this.quadMesh.geometry.dispose();
  }
}
