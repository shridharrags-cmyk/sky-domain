import * as THREE from 'three';
import type { AtmospherePreset } from './types';

export interface AtmospherePalette {
  name: string;
  sunDir: THREE.Vector3;
  zenith: THREE.Color;
  midSky: THREE.Color;
  horizon: THREE.Color;
  glow: THREE.Color;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  fog: THREE.Color;
  fogDensity: number;
  cloudBase: THREE.Color;
  cloudLit: THREE.Color;
  waterSky: THREE.Color;
  starIntensity: number;
  cityIntensity: number;
  sunGlareIntensity: number;
  exposure: number;
  nightMode: number;
}

export const ATMOSPHERE_PRESETS: Record<AtmospherePreset, AtmospherePalette> = {
  // Photorealistic High-Altitude Daylight (War Thunder & MSFS crisp alpine clarity):
  daylight: {
    name: 'Daylight',
    sunDir: new THREE.Vector3(0.56, 0.44, -0.70).normalize(),
    zenith: new THREE.Color(0x062d88),
    midSky: new THREE.Color(0x246fd6),
    horizon: new THREE.Color(0xaad6f8),
    glow: new THREE.Color(0xfff5dc),
    sunColor: new THREE.Color(0xfff8e6),
    sunIntensity: 3.95,
    hemiSky: new THREE.Color(0x7cb8f2),
    hemiGround: new THREE.Color(0x5c7592),
    hemiIntensity: 0.96,
    fog: new THREE.Color(0x9ac4ea),
    fogDensity: 0.000016,
    cloudBase: new THREE.Color(0x2c4e82),
    cloudLit: new THREE.Color(0xffffff),
    waterSky: new THREE.Color(0x144b96),
    starIntensity: 0.0,
    cityIntensity: 0.0,
    sunGlareIntensity: 0.82,
    exposure: 1.14,
    nightMode: 0.0,
  },
  // Crisp First-Light Alpine Dawn: deep sapphire zenith melting through pastel rose into golden sunrise over Sunrise Bay!
  dawn: {
    name: 'Dawn',
    sunDir: new THREE.Vector3(0.78, 0.145, 0.608).normalize(),
    zenith: new THREE.Color(0x12234b),
    midSky: new THREE.Color(0x526494),
    horizon: new THREE.Color(0xffb480),
    glow: new THREE.Color(0xffdba6),
    sunColor: new THREE.Color(0xffb874),
    sunIntensity: 2.85,
    hemiSky: new THREE.Color(0x889bc9),
    hemiGround: new THREE.Color(0x4e485c),
    hemiIntensity: 0.72,
    fog: new THREE.Color(0xc9968c),
    fogDensity: 0.000024,
    cloudBase: new THREE.Color(0x3a4060),
    cloudLit: new THREE.Color(0xffd9b4),
    waterSky: new THREE.Color(0x2d436e),
    starIntensity: 0.18,
    cityIntensity: 0.58,
    sunGlareIntensity: 0.92,
    exposure: 1.08,
    nightMode: 0.0,
  },
  // Project Wingman Rose-Violet-Amber High-Altitude Golden Dusk (rich plum zenith, fiery apricot horizon, sculpted silhouette rim!):
  cordium: {
    name: 'Golden Dusk',
    sunDir: new THREE.Vector3(0.40, 0.205, -0.892).normalize(),
    zenith: new THREE.Color(0x1f143c),
    midSky: new THREE.Color(0xae4c66),
    horizon: new THREE.Color(0xff9648),
    glow: new THREE.Color(0xffcc88),
    sunColor: new THREE.Color(0xff8432),
    sunIntensity: 2.65,
    hemiSky: new THREE.Color(0x785687),
    hemiGround: new THREE.Color(0x4a3446),
    hemiIntensity: 0.58,
    fog: new THREE.Color(0x8a5264),
    fogDensity: 0.000024,
    cloudBase: new THREE.Color(0x2f1c36),
    cloudLit: new THREE.Color(0xffcca0),
    waterSky: new THREE.Color(0x2c2244),
    starIntensity: 0.08,
    cityIntensity: 0.96,
    sunGlareIntensity: 0.98,
    exposure: 1.04,
    nightMode: 0.0,
  },
  // Crisp Blue-Hour Marine Twilight: deep cobalt zenith, glowing burnt-amber sunset ribbon, luminous coastal skylines!
  twilight: {
    name: 'Twilight',
    sunDir: new THREE.Vector3(-0.92, 0.075, -0.38).normalize(),
    zenith: new THREE.Color(0x070f22),
    midSky: new THREE.Color(0x182b50),
    horizon: new THREE.Color(0xc86a38),
    glow: new THREE.Color(0xffa95e),
    sunColor: new THREE.Color(0xf08e4a),
    sunIntensity: 1.48,
    hemiSky: new THREE.Color(0x4a6696),
    hemiGround: new THREE.Color(0x26324a),
    hemiIntensity: 0.58,
    fog: new THREE.Color(0x232d45),
    fogDensity: 0.000031,
    cloudBase: new THREE.Color(0x151e34),
    cloudLit: new THREE.Color(0xc97648),
    waterSky: new THREE.Color(0x14223d),
    starIntensity: 0.78,
    cityIntensity: 1.25,
    sunGlareIntensity: 0.62,
    exposure: 1.02,
    nightMode: 0.35,
  },
  // Authentic Moonlit Tactical Night Ops: deep ink-indigo sky, silver lunar glare path, blazing skylines & runways!
  night: {
    name: 'Night',
    sunDir: new THREE.Vector3(-0.52, 0.34, -0.78).normalize(),
    zenith: new THREE.Color(0x02050d),
    midSky: new THREE.Color(0x060d1c),
    horizon: new THREE.Color(0x0e1c33),
    glow: new THREE.Color(0x6c8db8),
    sunColor: new THREE.Color(0x7ba0cf),
    sunIntensity: 0.56,
    hemiSky: new THREE.Color(0x284066),
    hemiGround: new THREE.Color(0x121d2e),
    hemiIntensity: 0.36,
    fog: new THREE.Color(0x081120),
    fogDensity: 0.000025,
    cloudBase: new THREE.Color(0x060b16),
    cloudLit: new THREE.Color(0x263b5c),
    waterSky: new THREE.Color(0x071224),
    starIntensity: 1.45,
    cityIntensity: 1.75,
    sunGlareIntensity: 0.18,
    exposure: 0.94,
    nightMode: 1.0,
  },
};

/**
 * 1. Custom GLSL Rayleigh/Mie Atmospheric Sky Dome Shader
 * Features volumetric Mie sun glare + subtle anamorphic solar halo (War Thunder / Project Wingman).
 */
export function createSkyDomeMaterial(palette: AtmospherePalette): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: palette.sunDir.clone() },
      uZenithColor: { value: palette.zenith.clone() },
      uMidSkyColor: { value: palette.midSky.clone() },
      uHorizonColor: { value: palette.horizon.clone() },
      uGlowColor: { value: palette.glow.clone() },
      uStarIntensity: { value: palette.starIntensity },
      uSunGlare: { value: palette.sunGlareIntensity },
      uNightMode: { value: palette.nightMode },
      uCameraAlt: { value: 600.0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uMidSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGlowColor;
      uniform float uStarIntensity;
      uniform float uSunGlare;
      uniform float uNightMode;
      uniform float uCameraAlt;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float cirrusFbm(vec2 p) {
        float v = 0.0;
        float a = 0.55;
        mat2 rot = mat2(0.84, -0.54, 0.54, 0.84);
        for (int i = 0; i < 4; i++) {
          v += a * vnoise2(p);
          p = rot * p * 2.12 + vec2(13.7, 7.3);
          a *= 0.48;
        }
        return v;
      }

      // Henyey-Greenstein Mie scattering phase function
      float miePhase(float cosTheta, float g) {
        float g2 = g * g;
        return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(0.0008, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        vec3 sunDir = normalize(uSunDir);
        float h = clamp(dir.y, 0.0, 1.0);
        float sunElev = sunDir.y;
        float cosTheta = dot(dir, sunDir);

        // Bruneton / Hillaire physical optical airmass & scale-height density falloff with altitude
        float altKm = max(0.0, uCameraAlt) * 0.001;
        float airDensity = exp(-altKm / 8.5); // Rayleigh scale height H_R = 8.5 km
        float stratDarken = smoothstep(5.5, 18.5, altKm); // Stratosphere darkening above 18,000 ft -> 60,000 ft!

        // Chapman-approximated relative optical airmass (peaks strongly at horizon, thin at zenith)
        float optDepth = 1.0 / (max(dir.y, 0.012) + 0.14 * pow(max(0.0, dir.y * 90.0 + 3.885), -1.253));
        float rayleighPhase = 0.75 * (1.0 + cosTheta * cosTheta);

        // Wavelength-dependent Rayleigh extinction tint (blue scatters strongly, red penetrates long horizon paths)
        vec3 betaR = vec3(5.8e-3, 13.5e-3, 33.1e-3);
        vec3 transmittance = exp(-betaR * optDepth * (18.0 * airDensity));

        // Physically grounded Rayleigh vertical gradient + dramatic Bruneton stratosphere indigo-black transition
        vec3 zenithCol = mix(uZenithColor, vec3(0.004, 0.011, 0.036), stratDarken * 0.94);
        vec3 midCol = mix(uMidSkyColor, mix(uZenithColor * 0.42, vec3(0.014, 0.038, 0.11), 0.65), stratDarken * 0.72);
        vec3 col = mix(uHorizonColor, midCol, smoothstep(0.0, 0.24, h));
        col = mix(col, zenithCol, smoothstep(0.16, 0.72, h));

        // Modulate sky with subtle physical Rayleigh phase & HDR daylight sky radiance (suppressed cleanly in Night!)
        float dayBoost = mix(mix(1.0, 1.34, smoothstep(0.16, 0.38, sunElev)), 1.0, uNightMode);
        col *= (0.88 + 0.14 * rayleighPhase) * dayBoost;

        // Warm atmospheric horizon band + Kelvin extinction shift near sunset/twilight
        float horizonBand = exp(-abs(dir.y) * mix(9.5, 18.0, stratDarken));
        float dayHorizLift = mix(mix(1.0, 1.22, smoothstep(0.16, 0.38, sunElev)), 0.85, uNightMode);
        vec3 horizonScatter = mix(uHorizonColor * 1.12, uHorizonColor * (vec3(1.16, 1.04, 0.92) + (1.0 - transmittance) * 0.14), 0.52) * dayHorizLift;
        col = mix(col, horizonScatter, horizonBand * (0.42 + 0.14 * airDensity) * (1.0 - uNightMode * 0.35));

        // Belt of Venus / Earth's shadow rose-indigo anti-solar band during low-sun dawn/dusk & twilight
        float lowSunMask = (1.0 - smoothstep(0.04, 0.28, sunElev)) * smoothstep(-0.08, 0.04, sunElev) * (1.0 - uNightMode);
        float antiSolar = pow(max(-cosTheta, 0.0), 2.2);
        float venusBand = exp(-pow((dir.y - 0.055) * 18.0, 2.0)) * antiSolar * lowSunMask;
        float earthShadow = smoothstep(0.06, -0.01, dir.y) * antiSolar * lowSunMask;
        col += vec3(0.28, 0.12, 0.18) * venusBand * 0.52;
        col = mix(col, col * vec3(0.55, 0.62, 0.78), earthShadow * 0.36);

        // Physically based Mie forward scattering (Day/Dawn/Dusk blazing sun OR Night crisp silver moon + soft halo!)
        float sunDot = max(cosTheta, 0.0);
        float mieAureole = clamp(miePhase(cosTheta, 0.80) * 0.28, 0.0, 2.4) * uSunGlare * (0.45 + 0.55 * airDensity);
        float mieCorona = pow(sunDot, 110.0) * 1.65 * uSunGlare;
        float solarDisc = (smoothstep(0.9987, 0.99968, sunDot) * 13.5 + pow(sunDot, 360.0) * 4.8) * (1.0 - uNightMode);
        float moonDisc = (smoothstep(0.9990, 0.99972, sunDot) * 2.6 + pow(sunDot, 420.0) * 0.65) * uNightMode;
        float elevDiff = abs(dir.y - sunElev);
        float horizonGlowStreak = exp(-elevDiff * 34.0) * pow(sunDot, 8.0) * 0.44 * uSunGlare * airDensity * (1.0 - uNightMode * 0.85);
        vec3 solarKelvin = mix(vec3(1.0, 0.90, 0.66), vec3(1.0, 0.98, 0.94), smoothstep(0.06, 0.35, sunElev));
        vec3 moonKelvin = vec3(0.84, 0.92, 1.0);
        col += uGlowColor * (mieAureole + mieCorona + horizonGlowStreak) + solarKelvin * solarDisc + moonKelvin * moonDisc;

        // Organic non-periodic high-altitude ice-crystal cirrus veils (domain-warped fBm — ZERO radiating sine stripes!)
        if (dir.y > 0.05 && stratDarken < 0.86) {
          vec2 skyUv = dir.xz / (dir.y + 0.34);
          vec2 wind = vec2(uTime * 0.0035, -uTime * 0.0014);
          vec2 rotUv = vec2(skyUv.x * 0.86 + skyUv.y * 0.51, -skyUv.x * 0.51 + skyUv.y * 0.86) + wind;
          vec2 warp = vec2(
            cirrusFbm(rotUv * 0.65 + vec2(3.1, 1.7)),
            cirrusFbm(rotUv * 0.65 + vec2(-4.2, 5.9))
          ) - 0.5;
          // Gently stretched along jet stream but broken by organic turbulence so zero straight spokes form
          vec2 wispCoord = vec2(rotUv.x * 0.62, rotUv.y * 1.48) + warp * 1.15;
          float fineWisps = cirrusFbm(wispCoord * 1.35);
          float macroVeil = cirrusFbm(rotUv * 0.36 - warp * 0.45);
          float cirrusMask = smoothstep(0.56, 0.86, fineWisps * 0.68 + macroVeil * 0.32) * smoothstep(0.42, 0.72, macroVeil);
          float elevMask = smoothstep(0.06, 0.28, dir.y) * (1.0 - smoothstep(0.60, 0.90, dir.y));
          float duskSoften = mix(0.38, 1.0, smoothstep(0.18, 0.34, sunElev));
          vec3 cirrusTint = mix(mix(uHorizonColor, vec3(0.95, 0.98, 1.0), 0.72), uGlowColor * 1.14, clamp(0.22 + pow(sunDot, 5.0) * 0.62, 0.0, 1.0));
          col += cirrusTint * cirrusMask * elevMask * 0.095 * duskSoften * (1.0 - stratDarken) * (1.0 - uStarIntensity * 0.84);
        }

        // Smooth Milky Way dust band + crisp twinkling stars (smooth continuous clouds, ZERO blocky floor grid!)
        float effectiveStarVis = max(uStarIntensity, stratDarken * 0.55);
        if (effectiveStarVis > 0.01 && dir.y > 0.04) {
          float mwCoord = abs(dot(dir, normalize(vec3(0.42, 0.65, -0.63))));
          float milkyWay = exp(-mwCoord * 5.4) * smoothstep(0.08, 0.42, dir.y);
          float dustSmooth = 0.5 + 0.28 * sin(dir.x * 14.0 + dir.z * 9.0) * cos(dir.y * 12.0 - dir.x * 7.0)
                           + 0.22 * sin(dir.z * 23.0 - dir.y * 17.0);
          col += vec3(0.14, 0.20, 0.34) * milkyWay * clamp(dustSmooth, 0.15, 1.0) * uStarIntensity * 0.42;

          vec3 starGrid = dir * 340.0;
          vec3 starCell = floor(starGrid);
          vec3 starFrac = fract(starGrid) - 0.5;
          float r = hash31(starCell);
          if (r > 0.992) {
            vec3 jitterOff = vec3(hash31(starCell + 1.7), hash31(starCell + 9.3), hash31(starCell + 21.1)) - 0.5;
            float starDist = length(starFrac - jitterOff * 0.45);
            float pinpoint = exp(-starDist * starDist * 75.0);
            float twinkle = 0.68 + 0.32 * sin(uTime * (2.2 + fract(r * 97.0) * 3.8) + r * 62.0);
            float starVis = smoothstep(0.05, 0.35, dir.y) * effectiveStarVis;
            vec3 starTint = mix(vec3(0.76, 0.87, 1.0), vec3(1.0, 0.90, 0.74), fract(r * 131.0));
            col += starTint * pinpoint * twinkle * starVis * 1.45;
          }
        }

        // Seamless below-horizon atmospheric haze match (eliminates hard dark horizon cut!)
        if (dir.y < 0.0) {
          vec3 belowCol = mix(uHorizonColor * 1.04, uMidSkyColor * 0.68, smoothstep(0.0, -0.28, dir.y));
          col = mix(col, belowCol, smoothstep(0.0, -0.05, dir.y));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * 2. Custom GLSL Volumetric FBM Cumulus Cloud Sea Shader
 * Supports mobile fast-path octave reduction (`uMobileMode`) for locked 60 FPS on mobile GPUs.
 */
export function createCloudSeaMaterial(
  palette: AtmospherePalette,
  layerOpacity = 0.86,
  scaleFactor = 0.00027,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: palette.sunDir.clone() },
      uCloudBase: { value: palette.cloudBase.clone() },
      uCloudLit: { value: palette.cloudLit.clone() },
      uFogColor: { value: palette.fog.clone() },
      uOpacity: { value: layerOpacity },
      uScale: { value: scaleFactor },
      uMobileMode: { value: 0.0 },
      uWorldOrigin: { value: new THREE.Vector3() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vRenderPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vRenderPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uCloudBase;
      uniform vec3 uCloudLit;
      uniform vec3 uFogColor;
      uniform float uOpacity;
      uniform float uScale;
      uniform float uMobileMode;
      uniform vec3 uWorldOrigin;
      varying vec3 vRenderPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        v += a * vnoise(p); p = p * 2.04 + vec2(13.1, 7.7); a *= 0.5;
        v += a * vnoise(p); p = p * 2.04 + vec2(13.1, 7.7); a *= 0.5;
        v += a * vnoise(p);
        if (uMobileMode < 0.5) {
          p = p * 2.04 + vec2(13.1, 7.7); a *= 0.5;
          v += a * vnoise(p);
        }
        return v;
      }

      void main() {
        vec3 trueWorld = vRenderPos + uWorldOrigin;
        vec2 uv = trueWorld.xz * uScale;
        vec2 drift = vec2(uTime * 0.0085, uTime * 0.004);
        float n1 = fbm(uv + drift);
        float n2 = fbm(uv * 1.85 - drift * 1.3 + vec2(4.2, -3.1));
        float density = smoothstep(0.36, 0.78, n1 * 0.68 + n2 * 0.36);

        // Soft radial horizon fade matching 90 km draw distance
        float dist = length(vRenderPos.xz - cameraPosition.xz);
        float radialFade = 1.0 - smoothstep(12000.0, 44000.0, dist);
        float alpha = density * radialFade * uOpacity;
        if (alpha < 0.015) discard;

        // Silver-lining & sunset ridge lighting along sun vector
        vec3 toFrag = normalize(vRenderPos - cameraPosition);
        float sunForward = pow(max(dot(toFrag, normalize(uSunDir)), 0.0), 4.0);
        float litEdge = clamp(smoothstep(0.32, 0.84, n2) * 0.72 + sunForward * 0.78, 0.0, 1.0);
        vec3 col = mix(uCloudBase, uCloudLit, litEdge);

        // Distance aerial perspective blend
        float fogAmt = smoothstep(6500.0, 42000.0, dist);
        col = mix(col, uFogColor, fogAmt * 0.68);

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export interface TerrainPbrMaps {
  rockDiff: THREE.Texture;
  rockNor: THREE.Texture;
  rockDisp?: THREE.Texture;
  graniteDiff?: THREE.Texture;
  grassDiff: THREE.Texture;
  grassNor: THREE.Texture;
  grassDisp?: THREE.Texture;
  alpineGrassDiff?: THREE.Texture;
  snowDiff?: THREE.Texture;
  snowNor?: THREE.Texture;
  snowDisp?: THREE.Texture;
  snowAerialDiff?: THREE.Texture;
  sandDiff?: THREE.Texture;
  forestDiff?: THREE.Texture;
  soilDiff?: THREE.Texture;
}

export interface OceanWaterFftMaps {
  fftNormalA: THREE.Texture;
  fftNormalB: THREE.Texture;
  foamCaustics: THREE.Texture;
}

/**
 * 3. V4 Absolute Photorealism Multi-Biome Terrain & Snowy Alpine Mountain Shader
 *  - Genuine 2K CC0 Poly Haven photogrammetry diffuse + normal + displacement maps
 *  - True Height-Based Splat Blending (jagged granite crags & boulders poke crisply through snowdrifts & grass!)
 *  - Dual-scale stochastic anti-tiling (zero repetition across 160 km)
 *  - Wind-scoured snowdrifts, razor-sharp dark slate-granite cliff buttresses, turquoise glacial crevasses,
 *    Rayleigh sky-blue snow subsurface shadows, and view-dependent crystalline snow micro-glints!
 *  - Rich 2K leafy meadow + clover/soil breakup + subtle wind-wave sheen seamlessly matching 3D grass!
 */
export function createTerrainShaderMaterial(
  palette: AtmospherePalette,
  rwyFwdX: number,
  rwyFwdZ: number,
  rwyRightX: number,
  rwyRightZ: number,
  pbrMaps?: TerrainPbrMaps,
): THREE.ShaderMaterial {
  const fallbackTex = pbrMaps?.grassDiff ?? pbrMaps?.rockDiff ?? null;
  const fallbackNor = pbrMaps?.rockNor ?? pbrMaps?.grassNor ?? null;
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: palette.sunDir.clone() },
      uSunColor: { value: palette.sunColor.clone() },
      uHemiSky: { value: palette.hemiSky.clone() },
      uHemiGround: { value: palette.hemiGround.clone() },
      uFogColor: { value: palette.fog.clone() },
      uHorizonColor: { value: palette.horizon.clone() },
      uFogDensity: { value: palette.fogDensity },
      uCityIntensity: { value: palette.cityIntensity },
      uNightMode: { value: palette.nightMode },
      uTime: { value: 0 },
      uWorldOrigin: { value: new THREE.Vector3() },
      uRwyFwd: { value: new THREE.Vector2(rwyFwdX, rwyFwdZ) },
      uRwyRight: { value: new THREE.Vector2(rwyRightX, rwyRightZ) },
      uHasPbr: { value: pbrMaps ? 1.0 : 0.0 },
      uRockDiff: { value: pbrMaps?.rockDiff ?? null },
      uRockNor: { value: pbrMaps?.rockNor ?? null },
      uRockDisp: { value: pbrMaps?.rockDisp ?? fallbackTex },
      uGraniteDiff: { value: pbrMaps?.graniteDiff ?? pbrMaps?.rockDiff ?? null },
      uGrassDiff: { value: pbrMaps?.grassDiff ?? null },
      uGrassNor: { value: pbrMaps?.grassNor ?? null },
      uGrassDisp: { value: pbrMaps?.grassDisp ?? fallbackTex },
      uAlpineGrassDiff: { value: pbrMaps?.alpineGrassDiff ?? fallbackTex },
      uSnowDiff: { value: pbrMaps?.snowDiff ?? fallbackTex },
      uSnowNor: { value: pbrMaps?.snowNor ?? fallbackNor },
      uSnowDisp: { value: pbrMaps?.snowDisp ?? fallbackTex },
      uSnowAerialDiff: { value: pbrMaps?.snowAerialDiff ?? pbrMaps?.snowDiff ?? fallbackTex },
      uSandDiff: { value: pbrMaps?.sandDiff ?? fallbackTex },
      uForestDiff: { value: pbrMaps?.forestDiff ?? fallbackTex },
    },
    vertexShader: /* glsl */ `
      varying vec3 vRenderPos;
      varying vec3 vWorldNormal;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vRenderPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uHemiSky;
      uniform vec3 uHemiGround;
      uniform vec3 uFogColor;
      uniform vec3 uHorizonColor;
      uniform float uFogDensity;
      uniform float uCityIntensity;
      uniform float uNightMode;
      uniform float uTime;
      uniform vec3 uWorldOrigin;
      uniform vec2 uRwyFwd;
      uniform vec2 uRwyRight;
      uniform float uHasPbr;
      uniform sampler2D uRockDiff;
      uniform sampler2D uRockNor;
      uniform sampler2D uRockDisp;
      uniform sampler2D uGraniteDiff;
      uniform sampler2D uGrassDiff;
      uniform sampler2D uGrassNor;
      uniform sampler2D uGrassDisp;
      uniform sampler2D uAlpineGrassDiff;
      uniform sampler2D uSnowDiff;
      uniform sampler2D uSnowNor;
      uniform sampler2D uSnowDisp;
      uniform sampler2D uSnowAerialDiff;
      uniform sampler2D uSandDiff;
      uniform sampler2D uForestDiff;

      varying vec3 vRenderPos;
      varying vec3 vWorldNormal;

      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      vec2 hash22(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.xx + p3.yz) * p3.zy);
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

      float fbmTerrain(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        v += a * vnoise(p); p = rot * p * 2.07 + vec2(4.1, -2.7); a *= 0.48;
        v += a * vnoise(p); p = rot * p * 2.07 + vec2(-3.3, 5.2); a *= 0.48;
        v += a * vnoise(p);
        return v;
      }

      // Ridged erosion noise for sharp alpine couloirs, glacial fractures & wind-scoured snow flutes
      float ridgedFbm(vec2 p) {
        float v = 0.0;
        float a = 0.55;
        mat2 rot = mat2(0.78, -0.625, 0.625, 0.78);
        for (int i = 0; i < 3; i++) {
          float n = 1.0 - abs(vnoise(p) * 2.0 - 1.0);
          v += n * n * a;
          p = rot * p * 2.12 + vec2(3.7, -5.1);
          a *= 0.48;
        }
        return v;
      }

      // Stochastic dual-rotated anti-tiling fetch (eliminates visible satellite tiling across 160 km!)
      vec3 sampleStochastic(sampler2D tex, vec2 xz, float nearScale, float farScale, float nearWeight, float breakup) {
        mat2 rotB = mat2(0.766, -0.643, 0.643, 0.766);
        mat2 rotC = mat2(-0.574, -0.819, 0.819, -0.574);
        vec3 cFarA = texture2D(tex, xz * farScale).rgb;
        vec3 cFarB = texture2D(tex, (rotB * xz) * (farScale * 0.63) + vec2(0.37, 0.71)).rgb;
        vec3 cFar = mix(cFarA, cFarB, smoothstep(0.22, 0.78, breakup));
        if (nearWeight < 0.02) return cFar;
        vec3 cNearA = texture2D(tex, xz * nearScale).rgb;
        vec3 cNearB = texture2D(tex, (rotC * xz) * (nearScale * 0.73) + vec2(0.19, 0.53)).rgb;
        vec3 cNear = mix(cNearA, cNearB, smoothstep(0.25, 0.75, breakup));
        return mix(cFar, cNear * 0.68 + cFar * 0.32, nearWeight * 0.84);
      }

      // Crisp Height-Based Splat Weight (replaces blurry linear mix with sharp natural rock-through-snow/grass!)
      float heightBlendFactor(float maskB, float heightA, float heightB, float contrast) {
        float m = clamp(maskB, 0.0, 1.0);
        if (m <= 0.002) return 0.0;
        if (m >= 0.998) return 1.0;
        float aScore = (1.0 - m) + heightA * contrast;
        float bScore = m + heightB * contrast;
        return smoothstep(-0.08, 0.08, bScore - aScore);
      }

      // Real-time analytical cloud-to-ground shadow projection (synchronized with 1,850m cumulus cloud deck!)
      float sampleCloudShadow(vec3 worldP, vec3 sunDir) {
        float cloudPlaneY = 1880.0;
        if (worldP.y >= cloudPlaneY + 260.0) return 1.0;
        float sunSin = max(0.14, sunDir.y);
        vec2 shadowPos = worldP.xz + sunDir.xz * ((cloudPlaneY - worldP.y) / sunSin);
        vec2 wind = vec2(uTime * 9.0, uTime * 4.5);
        vec2 p = (shadowPos + wind) * 0.000185;
        float macroCloud = fbmTerrain(p * 1.15 + vec2(2.3, -1.7));
        float detailCloud = vnoise(p * 3.1 + vec2(-4.1, 6.2));
        float cov = smoothstep(0.50, 0.82, macroCloud * 0.72 + detailCloud * 0.28);
        float altFade = 1.0 - smoothstep(cloudPlaneY - 120.0, cloudPlaneY + 260.0, worldP.y);
        return 1.0 - cov * 0.50 * altFade;
      }

      // World-space 3-axis domain-warped anti-tiling tri-planar albedo fetch (ZERO vertical cliff stretching!)
      mediump vec3 sampleTriplanar(sampler2D tex, vec3 wp, vec3 wN, float scale) {
        vec3 blend = pow(abs(wN), vec3(4.5));
        blend /= max(0.0001, blend.x + blend.y + blend.z);
        vec2 warp = vec2(
          vnoise(wp.xz * 0.00062 + vec2(wp.y * 0.00072, 1.3)),
          vnoise(wp.xz * 0.00062 + vec2(-wp.y * 0.00072, 7.9))
        ) * 0.55;
        vec3 cx = texture2D(tex, wp.zy * scale + warp).rgb;
        vec3 cy = texture2D(tex, wp.xz * scale + warp).rgb;
        vec3 cz = texture2D(tex, wp.xy * scale + warp).rgb;
        return cx * blend.x + cy * blend.y + cz * blend.z;
      }

      float sampleTriplanarHeight(sampler2D dispTex, vec3 wp, vec3 wN, float scale) {
        vec3 blend = pow(abs(wN), vec3(4.0));
        blend /= max(0.0001, blend.x + blend.y + blend.z);
        float hx = texture2D(dispTex, wp.zy * scale).r;
        float hy = texture2D(dispTex, wp.xz * scale).r;
        float hz = texture2D(dispTex, wp.xy * scale).r;
        return hx * blend.x + hy * blend.y + hz * blend.z;
      }

      // True world-space tri-planar Whiteout normal blending for razor-sharp craggy cliff relief!
      vec3 sampleTriplanarNormal(sampler2D norTex, vec3 wp, vec3 wN, float scale, float strength) {
        vec3 blend = pow(abs(wN), vec3(4.5));
        blend /= max(0.0001, blend.x + blend.y + blend.z);
        vec3 tX = texture2D(norTex, wp.zy * scale).rgb * 2.0 - 1.0;
        vec3 tY = texture2D(norTex, wp.xz * scale).rgb * 2.0 - 1.0;
        vec3 tZ = texture2D(norTex, wp.xy * scale).rgb * 2.0 - 1.0;
        vec3 nX = vec3(0.0, tX.y, tX.x);
        vec3 nY = vec3(tY.x, 0.0, tY.y);
        vec3 nZ = vec3(tZ.x, tZ.y, 0.0);
        return normalize(wN + (nX * blend.x + nY * blend.y + nZ * blend.z) * strength);
      }

      void main() {
        vec3 trueWorld = vRenderPos + uWorldOrigin;
        vec3 geomN = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);
        float h = trueWorld.y;
        float slope = 1.0 - clamp(geomN.y, 0.0, 1.0);
        float camDist = length(cameraPosition - vRenderPos);
        float nearPbr = 1.0 - smoothstep(1800.0, 14000.0, camDist);
        float closePbr = 1.0 - smoothstep(180.0, 1600.0, camDist);

        float macro = fbmTerrain(trueWorld.xz * 0.00046);
        float midNoise = fbmTerrain(trueWorld.xz * 0.0023);
        float detail = fbmTerrain(trueWorld.xz * 0.0092);
        float micro = vnoise(trueWorld.xz * 0.042 + vec2(macro * 3.1, midNoise * 2.7));
        float ridgedAlpine = ridgedFbm(trueWorld.xz * 0.0018 + vec2(h * 0.0008, -h * 0.0006));
        float fineCouloir = ridgedFbm(trueWorld.xz * 0.0058 + vec2(macro * 2.2, -midNoise * 1.9));

        // Restrict Ironwood Grand Canyon red sandstone STRICTLY to the actual canyon corridor (+12.5 km East, z ~ -3800)
        // so Granite Spine Mountains (+22 km, -14 km) & Sentinel Peaks stay dramatic cool alpine charcoal-slate granite!
        float canyonAxisZ = -3800.0
          + sin((trueWorld.x - 12500.0) * 0.00032) * 1450.0
          + cos((trueWorld.x - 12500.0) * 0.00072 + 0.5) * 420.0;
        float canyonCorridorZ = 1.0 - smoothstep(1550.0, 3200.0, abs(trueWorld.z - canyonAxisZ));
        float canyonCorridorX = smoothstep(4600.0, 7800.0, trueWorld.x) * (1.0 - smoothstep(16800.0, 20400.0, trueWorld.x));
        float canyonZone = canyonCorridorX * canyonCorridorZ * (1.0 - smoothstep(680.0, 960.0, h));

        // Geological sedimentary strata ONLY inside Ironwood Grand Canyon;
        // High Alpine mountains use sharp fractured diagonal granite fissures + erosion ribs!
        float strataWave = sin(h * 0.125 + macro * 5.8 + midNoise * 2.8);
        float strataLedge = smoothstep(0.35, 0.85, abs(sin(h * 0.25 + midNoise * 2.1)));
        float canyonStrata = clamp(strataWave * 0.36 + strataLedge * 0.22 + 0.48, 0.0, 1.0);
        float graniteFissure = ridgedAlpine * 0.65 + fineCouloir * 0.35;

        // Base fallback biome colors (natural earthy War Thunder / DCS desaturated sage-olive & dark spruce!)
        vec3 grassCol = mix(vec3(0.056, 0.088, 0.044), vec3(0.108, 0.132, 0.068), macro * 0.65 + micro * 0.35);
        vec3 forestCol = mix(vec3(0.022, 0.048, 0.024), vec3(0.052, 0.082, 0.038), midNoise);
        vec3 alpineGranite = mix(vec3(0.064, 0.074, 0.094), vec3(0.21, 0.228, 0.258), graniteFissure);
        vec3 canyonRed = mix(vec3(0.34, 0.135, 0.072), vec3(0.58, 0.32, 0.17), canyonStrata);
        vec3 canyonSandstone = mix(canyonRed, vec3(0.44, 0.24, 0.13), strataLedge * 0.45);
        vec3 rockCol = mix(alpineGranite, canyonSandstone, canyonZone * 0.85);
        vec3 sandCol = mix(vec3(0.48, 0.42, 0.31), vec3(0.60, 0.54, 0.41), midNoise);
        vec3 glacialIce = vec3(0.32, 0.68, 0.90);
        vec3 snowCol = mix(vec3(0.86, 0.92, 0.99), vec3(0.99, 0.995, 1.0), detail * 0.45 + micro * 0.25 + 0.30);
        vec3 soilCol = mix(vec3(0.115, 0.092, 0.068), vec3(0.185, 0.152, 0.112), midNoise);

        // Displacement/height signals for TRUE Height-Based Splat Blending!
        float rockHeight = 0.5;
        float grassHeight = 0.5;
        float snowHeight = 0.5;

        // Precompute cheap analytical biome masks BEFORE PBR texture sampling so unused textures are 100% skipped!
        float woodlandMask = smoothstep(16.0, 62.0, h) * (1.0 - smoothstep(540.0, 880.0, h)) * smoothstep(0.28, 0.06, slope);
        float outcropRaw = smoothstep(0.42, 0.70, midNoise * 0.48 + ridgedAlpine * 0.52) * smoothstep(65.0, 260.0, h) * smoothstep(0.025, 0.105, slope);
        float screeRaw = smoothstep(0.042, 0.125, slope) * smoothstep(65.0, 280.0, h);
        float cliffRaw = smoothstep(0.065, 0.155, slope);
        float highAlpineRock = smoothstep(540.0, 960.0, h);
        float rawRockWeight = clamp(cliffRaw + highAlpineRock * 0.96 + outcropRaw * 0.55 + screeRaw * 0.42, 0.0, 1.0);

        float calderaDist = length((trueWorld.xz - vec2(-14800.0, 28500.0)) / vec2(3750.0, 3550.0));
        float calderaZone = 1.0 - smoothstep(0.58, 1.18, calderaDist);

        float cityPenT = 8200.0 * exp(-pow((trueWorld.x + 24000.0) / 7200.0, 2.0));
        float coastZT = 8200.0 + cityPenT
          + sin(trueWorld.x * 0.00021) * 1450.0
          + cos(trueWorld.x * 0.00047 + 1.1) * 720.0
          + sin(trueWorld.x * 0.00105 - 0.6) * 280.0;
        float coastalZone = smoothstep(coastZT - 2400.0, coastZT - 420.0, trueWorld.z);

        float borealSnowZone = 1.0 - smoothstep(0.35, 1.28, length((trueWorld.xz - vec2(-18000.0, -24000.0)) / vec2(15000.0, 12500.0)));
        float peaksSnowZone  = 1.0 - smoothstep(0.38, 1.32, length((trueWorld.xz - vec2(6500.0, -34000.0)) / vec2(19000.0, 15500.0)));
        float windwardDrift = dot(normalize(geomN.xz + vec2(0.0001)), normalize(vec2(-0.72, -0.69))) * 0.055;
        float snowLine = 1120.0 - borealSnowZone * 760.0 - peaksSnowZone * 360.0 + (macro - 0.5) * 240.0 + geomN.z * 110.0;
        float snowAlt = smoothstep(snowLine - 90.0, snowLine + 190.0, h);

        vec3 N = geomN;
        if (uHasPbr > 0.5) {
          bool needGrass = (rawRockWeight < 0.96) && (snowAlt < 0.96);
          bool needForest = (woodlandMask > 0.01) || (h < 78.0 && slope < 0.09);
          bool needRock = (rawRockWeight > 0.008) || (canyonZone > 0.01);
          bool needSand = ((coastalZone > 0.01) && (h < 12.0)) || ((canyonZone > 0.01) && (h < 46.0));
          bool needSnow = (snowAlt > 0.005) && (calderaZone < 0.98);

          // 1. REAL Poly Haven Leafy Meadow + Rocky Alpine Grass (skipped completely on high snow & sheer rock!)
          vec3 gAlpine = vec3(0.0);
          if (needGrass) {
            vec3 gLeafy = sampleStochastic(uGrassDiff, trueWorld.xz, 0.056, 0.0068, max(nearPbr, closePbr), macro);
            float alpineGrassMix = smoothstep(85.0, 420.0, h) * 0.64 + smoothstep(0.04, 0.14, slope) * 0.34;
            vec3 gTex = gLeafy;
            if (alpineGrassMix > 0.01) {
              gAlpine = sampleStochastic(uAlpineGrassDiff, trueWorld.xz, 0.018, 0.0032, nearPbr, midNoise);
              gTex = mix(gLeafy, gAlpine, clamp(alpineGrassMix, 0.0, 0.85));
            }
            float meadowWindWave = sin(trueWorld.x * 0.032 + trueWorld.z * 0.024 - uTime * 1.9 + macro * 5.0) * 0.032 * nearPbr;
            float meadowPatch = smoothstep(0.22, 0.78, fbmTerrain(trueWorld.xz * 0.0085));
            float dryEarthPatch = smoothstep(0.42, 0.82, fbmTerrain(trueWorld.xz * 0.0044 + vec2(4.1, -2.8)));
            float fineBrush = vnoise(trueWorld.xz * 0.10) * 0.55 + micro * 0.45;
            // Desaturated War Thunder / MSFS cool temperate sage-meadow turf + dusty clay earth (ZERO yellow-olive tint!)
            vec3 grassMood = mix(vec3(0.14, 0.24, 0.19), vec3(0.21, 0.29, 0.23), meadowPatch);
            grassMood = mix(grassMood, vec3(0.29, 0.27, 0.23), dryEarthPatch * 0.58);
            grassMood *= (0.80 + fineBrush * 0.34);
            grassCol = mix(grassCol, gTex * grassMood * (1.0 + meadowWindWave), 0.96);
            if (rawRockWeight > 0.005) {
              grassHeight = (1.0 - texture2D(uGrassDisp, trueWorld.xz * 0.036).r) * 0.65 + detail * 0.35;
            }
          }

          // 2. Real Deep Alpine Conifer Forest Floor PBR (deep shadowed moss/soil undergrowth!)
          vec3 fTex = forestCol;
          if (needForest) {
            fTex = sampleStochastic(uForestDiff, trueWorld.xz, 0.022, 0.0038, nearPbr, midNoise);
            float coniferCanopy = smoothstep(0.26, 0.76, vnoise(trueWorld.xz * 0.065) * 0.55 + detail * 0.45);
            vec3 deepPine = mix(vec3(0.11, 0.21, 0.13), vec3(0.20, 0.30, 0.17), coniferCanopy);
            forestCol = mix(forestCol, fTex * deepPine, 0.94);
            if (h < 78.0 && slope < 0.09) {
              soilCol = mix(soilCol, mix(fTex, needGrass ? grassCol : fTex, 0.35) * vec3(0.44, 0.38, 0.29), 0.85);
            }
          }

          // 3. REAL 3-Axis Triplanar Cliff Rock + Fractured Alpine Granite (skipped on flat sea-level meadows!)
          if (needRock) {
            vec3 rCliffFar = sampleTriplanar(uRockDiff, trueWorld, geomN, 0.0038);
            vec3 rGranite  = sampleTriplanar(uGraniteDiff, trueWorld, geomN, 0.0052);
            vec3 rTex = mix(rCliffFar, rGranite, 0.52 + 0.32 * smoothstep(220.0, 1200.0, h));
            if (nearPbr > 0.02) {
              vec3 rCliffNear = sampleTriplanar(uRockDiff, trueWorld, geomN, 0.0155);
              rTex = mix(rTex, rCliffNear, nearPbr * 0.65);
            }
            float roughSample = sampleTriplanarHeight(uRockDisp, trueWorld, geomN, 0.0075);
            rockHeight = (1.0 - roughSample) * 0.52 + graniteFissure * 0.48;

            float rLuma = dot(rTex, vec3(0.299, 0.587, 0.114));
            float coolGranite = smoothstep(140.0, 740.0, h) * (1.0 - canyonZone);
            float highColdAlpine = smoothstep(520.0, 1180.0, h) * (1.0 - canyonZone);
            vec3 rTexBalanced = mix(rTex, vec3(pow(clamp(rLuma, 0.0, 1.0), 1.24)), clamp(coolGranite * 0.80 + highColdAlpine * 0.18, 0.0, 0.96));
            float fractureVein = smoothstep(0.22, 0.78, ridgedAlpine * 0.52 + fineCouloir * 0.30 + detail * 0.18);
            float screeSpeck = vnoise(trueWorld.xz * 0.095) * 0.55 + micro * 0.45;
            float creviceContrast = smoothstep(0.14, 0.84, rockHeight * 0.62 + fractureVein * 0.38);
            float rockShadeMod = mix((0.18 + creviceContrast * 0.96) * (0.82 + screeSpeck * 0.36), 0.52 + canyonStrata * 0.64, canyonZone);
            vec3 alpineTint = mix(vec3(0.42, 0.46, 0.52), vec3(0.28, 0.33, 0.42), highColdAlpine);
            vec3 rockTint = mix(alpineTint, vec3(1.12, 0.56, 0.34), canyonZone * 0.82);
            rockCol = mix(rockCol, rTexBalanced * rockTint * rockShadeMod, 0.95);
          }

          // 4. Real Beach Sand & Canyon Sandbars (skipped everywhere inland outside canyon!)
          if (needSand) {
            vec3 sTex = sampleStochastic(uSandDiff, trueWorld.xz, 0.024, 0.0046, nearPbr, detail);
            sandCol = mix(sandCol, sTex * vec3(0.90, 0.85, 0.76), 0.88);
          }

          // 5. REAL Crystalline Snow + Wind-Sculpted Sastrugi Alpine Drift PBR (skipped below snowline!)
          if (needSnow) {
            vec3 snowMacro = sampleStochastic(uSnowAerialDiff, trueWorld.xz, 0.0062, 0.0016, nearPbr, macro);
            vec3 snowTex = snowMacro;
            if (nearPbr > 0.02) {
              vec3 snowFine = sampleStochastic(uSnowDiff, trueWorld.xz, 0.022, 0.0042, nearPbr, detail);
              snowTex = mix(snowMacro, snowFine, 0.48 + 0.34 * nearPbr);
            }
            snowHeight = (1.0 - texture2D(uSnowDisp, trueWorld.xz * 0.0095).r) * 0.45 + (1.0 - fineCouloir) * 0.55;
            snowCol = mix(snowCol, snowTex * vec3(0.97, 0.99, 1.04), 0.78);
          }

          // Crisp Multi-Scale PBR Normal Mapping (strictly mask-gated per biome!)
          float mountainNorDist = 1.0 - smoothstep(2400.0, 22000.0, camDist);
          if (mountainNorDist > 0.01) {
            float cliffW = smoothstep(0.050, 0.145, slope);
            float snowNW = snowAlt * (1.0 - smoothstep(0.18, 0.34, slope));

            vec3 baseN = geomN;
            if (cliffW < 0.98 && snowNW < 0.95 && nearPbr > 0.02) {
              vec3 gNor = texture2D(uGrassNor, trueWorld.xz * 0.042).rgb * 2.0 - 1.0;
              vec3 tangent = normalize(cross(vec3(0.0, 0.0, 1.0), geomN) + vec3(0.0001, 0.0, 0.0));
              vec3 bitangent = normalize(cross(geomN, tangent));
              baseN = normalize(geomN + (tangent * gNor.x + bitangent * gNor.y) * (0.86 * nearPbr));
            }
            if (cliffW > 0.01 && snowNW < 0.95) {
              vec3 rockNFar = sampleTriplanarNormal(uRockNor, trueWorld, geomN, 0.0042, 1.12 * mountainNorDist);
              vec3 rockN = rockNFar;
              if (nearPbr > 0.02) {
                vec3 rockNClose = sampleTriplanarNormal(uRockNor, trueWorld, geomN, 0.014, 1.38 * nearPbr);
                rockN = normalize(mix(rockNFar, rockNClose, nearPbr * 0.65));
              }
              baseN = normalize(mix(baseN, rockN, cliffW));
            }
            if (snowNW > 0.01) {
              vec3 snowN = sampleTriplanarNormal(uSnowNor, trueWorld, geomN, 0.013, 0.82 * mountainNorDist);
              baseN = normalize(mix(baseN, snowN, snowNW * 0.76));
            }
            N = baseN;
          }
        }

        // Crisp 4-scale geological crag, arête, strata & micro-fracture cliff relief normals (strictly weight-gated!)
        float alpineFacetW = smoothstep(100.0, 820.0, h) * 1.32 + smoothstep(0.045, 0.19, slope) * 1.05;
        float fineCragW = (smoothstep(80.0, 650.0, h) * 0.92 + smoothstep(0.035, 0.17, slope) * 1.05) * (1.0 - smoothstep(4500.0, 26000.0, camDist));
        float microCragW = (smoothstep(60.0, 720.0, h) * 0.72 + smoothstep(0.04, 0.18, slope) * 0.85) * (1.0 - smoothstep(1400.0, 10500.0, camDist));
        float ultraCragW = smoothstep(0.04, 0.22, slope) * 0.62 * (1.0 - smoothstep(450.0, 3800.0, camDist));
        float meadowReliefW = (1.0 - smoothstep(420.0, 780.0, h)) * (1.0 - smoothstep(0.14, 0.26, slope)) * (1.0 - smoothstep(650.0, 4600.0, camDist)) * 0.34;

        vec3 reliefPerturb = vec3(0.0);
        if (alpineFacetW > 0.01) {
          float e1 = 24.0;
          float mDx1 = ridgedFbm((trueWorld.xz + vec2(e1, 0.0)) * 0.0019) - ridgedFbm((trueWorld.xz - vec2(e1, 0.0)) * 0.0019);
          float mDz1 = ridgedFbm((trueWorld.xz + vec2(0.0, e1)) * 0.0019) - ridgedFbm((trueWorld.xz - vec2(0.0, e1)) * 0.0019);
          reliefPerturb += vec3(mDx1, 0.0, mDz1) * alpineFacetW;
        }
        if (fineCragW > 0.01) {
          float e2 = 8.0;
          float mDx2 = ridgedFbm((trueWorld.xz + vec2(e2, 0.0)) * 0.0062) - ridgedFbm((trueWorld.xz - vec2(e2, 0.0)) * 0.0062);
          float mDz2 = ridgedFbm((trueWorld.xz + vec2(0.0, e2)) * 0.0062) - ridgedFbm((trueWorld.xz - vec2(0.0, e2)) * 0.0062);
          reliefPerturb += vec3(mDx2, 0.0, mDz2) * fineCragW;
        }
        float w3 = microCragW + meadowReliefW * 0.65;
        if (w3 > 0.01) {
          float e3 = 2.6;
          float mDx3 = ridgedFbm((trueWorld.xz + vec2(e3, 0.0)) * 0.0185) - ridgedFbm((trueWorld.xz - vec2(e3, 0.0)) * 0.0185);
          float mDz3 = ridgedFbm((trueWorld.xz + vec2(0.0, e3)) * 0.0185) - ridgedFbm((trueWorld.xz - vec2(0.0, e3)) * 0.0185);
          reliefPerturb += vec3(mDx3, 0.0, mDz3) * w3;
        }
        float w4 = ultraCragW + meadowReliefW;
        if (w4 > 0.01) {
          float e4 = 0.85;
          float mDx4 = vnoise((trueWorld.xz + vec2(e4, 0.0)) * 0.068) - vnoise((trueWorld.xz - vec2(e4, 0.0)) * 0.068);
          float mDz4 = vnoise((trueWorld.xz + vec2(0.0, e4)) * 0.068) - vnoise((trueWorld.xz - vec2(0.0, e4)) * 0.068);
          reliefPerturb += vec3(mDx4, 0.0, mDz4) * w4;
        }
        N = normalize(N + reliefPerturb * 1.24);

        // === BIOME COMPOSITION WITH TRUE HEIGHT-BASED SPLAT BLENDING ===
        float groveCluster = smoothstep(0.20, 0.60, macro * 0.52 + midNoise * 0.36 + detail * 0.12);
        float canopyShadowAO = 1.0 - smoothstep(0.38, 0.78, midNoise * 0.58 + detail * 0.42) * woodlandMask * 0.50;
        float shrubSpeckle = smoothstep(0.22, 0.78, detail * 0.48 + micro * 0.52);
        // Natural sunlit dry-meadow & olive scrubland patches break up uniform green hills around Runway 28!
        float dryMeadow = smoothstep(0.42, 0.78, fbmTerrain(trueWorld.xz * 0.00065 + vec2(4.7, -2.3)));
        float warmPatch = smoothstep(0.48, 0.84, fbmTerrain(trueWorld.xz * 0.0021 + vec2(-3.1, 6.2)));
        vec3 dryGrassTone = mix(grassCol * vec3(1.16, 1.02, 0.66), soilCol * vec3(1.08, 0.98, 0.78), 0.38);
        vec3 richGrass = mix(grassCol * 0.58, grassCol * vec3(1.04, 1.00, 0.74), shrubSpeckle);
        richGrass = mix(richGrass, dryGrassTone, dryMeadow * 0.44 + warmPatch * 0.18);
        vec3 richForest = mix(forestCol * 0.44, forestCol * 1.06, shrubSpeckle) * canopyShadowAO;
        vec3 albedo = mix(richGrass, richForest, woodlandMask * (0.52 + 0.48 * groveCluster));

        // Scree / Talus & Jagged Granite Outcrops poking CRISPLY through meadow grass via Height Blending!
        float hillOutcrop = smoothstep(0.13, 0.28, slope) * smoothstep(0.48, 0.80, midNoise * 0.55 + detail * 0.45) * 0.58;
        float rockSplat = heightBlendFactor(clamp(rawRockWeight + hillOutcrop, 0.0, 1.0), grassHeight, rockHeight, 0.40);
        albedo = mix(albedo, rockCol, rockSplat);

        // === CALDERA VOLCANO ISLAND (-14,800, +28,500) DARK VOLCANIC BASALT, SCORIA & MAGMA CRATER ===
        float calderaBasalt = calderaZone * smoothstep(95.0, 380.0, h);
        float calderaCraterRim = (1.0 - smoothstep(0.16, 0.36, calderaDist)) * smoothstep(520.0, 880.0, h);
        float calderaHeat = (1.0 - smoothstep(0.08, 0.25, calderaDist)) * smoothstep(780.0, 1080.0, h) * smoothstep(0.56, 0.88, detail);
        if (calderaZone > 0.01) {
          vec3 basaltCol = mix(vec3(0.032, 0.034, 0.040), vec3(0.11, 0.10, 0.098), graniteFissure * 0.65 + detail * 0.35);
          vec3 rustScoria = mix(vec3(0.16, 0.065, 0.042), vec3(0.28, 0.12, 0.065), midNoise);
          vec3 sulfurAsh = mix(vec3(0.24, 0.20, 0.11), vec3(0.42, 0.31, 0.12), detail);
          vec3 volcCol = mix(basaltCol, rustScoria, smoothstep(0.42, 0.78, macro) * 0.45);
          volcCol = mix(volcCol, sulfurAsh, calderaCraterRim * 0.42);
          albedo = mix(albedo, volcCol, clamp(calderaBasalt * 0.96 + calderaZone * cliffRaw * 0.88, 0.0, 0.98));
        }

        // === ORGANIC VALLEY PASTORAL MEADOWS ===
        vec2 p2Base = trueWorld.xz;
        float alongRwyPre = abs(dot(p2Base, uRwyFwd));
        float crossRwyPre = abs(dot(p2Base, uRwyRight));
        float outsideRwyZone = clamp(smoothstep(1680.0, 2180.0, alongRwyPre) + smoothstep(540.0, 840.0, crossRwyPre), 0.0, 1.0);
        float plantDist = length((trueWorld.xz - vec2(-4200.0, -3200.0)) / vec2(960.0, 760.0));
        float outsidePlant = smoothstep(0.85, 1.35, plantDist);
        float valleyDistFade = 1.0 - smoothstep(2800.0, 9500.0, camDist);
        float valleyFlat = smoothstep(72.0, 14.0, h) * smoothstep(10.0, 22.0, h) * smoothstep(0.08, 0.02, slope) * outsideRwyZone * outsidePlant * (0.35 + 0.65 * valleyDistFade);
        if (valleyFlat > 0.01) {
          float patchA = fbmTerrain(trueWorld.xz * 0.0011 + vec2(3.2, -1.9));
          float patchB = fbmTerrain(trueWorld.xz * 0.0028 + vec2(-5.4, 4.1));
          vec3 pastoralCol = mix(soilCol, grassCol * 0.92, smoothstep(0.28, 0.72, patchA));
          pastoralCol = mix(pastoralCol, forestCol * 1.12, smoothstep(0.55, 0.84, patchB) * 0.45);
          albedo = mix(albedo, pastoralCol, valleyFlat * 0.34);
        }

        // === GOLDEN COASTAL BEACHES, VOLCANIC HEADLANDS & WET SHORELINE SWASH ===
        float beachBand = 0.0;
        float wetShore = 0.0;
        if (coastalZone > 0.005) {
          beachBand = (1.0 - smoothstep(2.2, 9.5, h)) * smoothstep(-6.0, 0.6, h) * smoothstep(0.13, 0.035, slope) * coastalZone;
          wetShore = (1.0 - smoothstep(0.0, 3.8, h)) * coastalZone;
          vec3 warmSand = sandCol * vec3(0.76, 0.68, 0.52);
          vec3 beachCol = mix(warmSand, warmSand * vec3(0.46, 0.44, 0.40), wetShore * 0.85);
          albedo = mix(albedo, beachCol, beachBand * 0.88);
          float basaltRim = (1.0 - smoothstep(1.0, 14.0, h)) * smoothstep(-5.0, 1.5, h) * smoothstep(0.075, 0.16, slope) * coastalZone;
          albedo = mix(albedo, vec3(0.055, 0.062, 0.070) * (0.75 + detail * 0.50), basaltRim * 0.86);
          float submergedMask = (1.0 - smoothstep(-6.0, 0.8, h)) * coastalZone;
          albedo = mix(albedo, vec3(0.05, 0.12, 0.13), submergedMask * 0.78);
        }

        // === IRONWOOD GRAND CANYON WET RED-ROCK RIVERBANKS & SILT SANDBARS (zero green lawn teeth!) ===
        if (canyonZone > 0.01) {
          float canyonBank = canyonZone * (1.0 - smoothstep(14.0, 44.0, h));
          float canyonWetSilt = canyonZone * (1.0 - smoothstep(-2.0, 11.5, h));
          vec3 canyonDryBar = mix(canyonSandstone * 0.56, sandCol * vec3(0.66, 0.42, 0.26), detail * 0.58 + micro * 0.42);
          vec3 canyonWetBar = vec3(0.105, 0.064, 0.046) * (0.76 + detail * 0.30 + micro * 0.28);
          vec3 canyonRiverEdge = mix(canyonDryBar, canyonWetBar, canyonWetSilt * 0.88);
          albedo = mix(albedo, canyonRiverEdge, canyonBank * 0.96);
        }

        // === VALKYRIE HYDRO DAM TAILRACE GORGE COBBLES & ALPINE RESERVOIR SHORELINE ===
        vec2 damRel = trueWorld.xz - vec2(-5350.0, -4350.0);
        float alongDam = (damRel.x + damRel.y) * 0.70710678;
        float perpDam = abs(damRel.x - damRel.y) * 0.70710678;
        float damGorgeMask = smoothstep(-200.0, 35.0, alongDam)
          * (1.0 - smoothstep(1060.0, 1660.0, alongDam))
          * (1.0 - smoothstep(235.0, 440.0, perpDam))
          * (1.0 - smoothstep(18.0, 44.0, h));
        float resShoreMask = (1.0 - smoothstep(0.62, 1.48, length((trueWorld.xz - vec2(-6750.0, -5650.0)) / vec2(1950.0, 1750.0))))
          * smoothstep(-10.0, -140.0, alongDam)
          * (1.0 - smoothstep(115.5, 130.0, h))
          * smoothstep(96.0, 112.0, h);
        float hydroCobbleMask = clamp(damGorgeMask + resShoreMask, 0.0, 1.0);
        if (hydroCobbleMask > 0.01) {
          float cobbleTex = detail * 0.52 + micro * 0.48;
          vec3 alpineShingle = mix(vec3(0.10, 0.115, 0.128), vec3(0.25, 0.26, 0.268), cobbleTex);
          float wetEdge = clamp((1.0 - smoothstep(13.5, 22.0, h)) * damGorgeMask + (1.0 - smoothstep(113.5, 119.5, h)) * resShoreMask, 0.0, 1.0);
          alpineShingle = mix(alpineShingle, alpineShingle * vec3(0.46, 0.50, 0.54), wetEdge * 0.78);
          albedo = mix(albedo, alpineShingle, hydroCobbleMask * 0.94);
        }

        // === V5 PHOTOREALISTIC SNOWY MOUNTAINS & SENTINEL 3,950m HIMALAYAN SUPER-PEAKS ===
        float summitBonus = smoothstep(1380.0, 3150.0, h) * 0.145;
        float rockRibBreak = (ridgedAlpine - 0.48) * 0.140 + (fineCouloir - 0.50) * 0.068;
        // High-frequency fractured rock-edge roughness prevents smooth plastic snow boundaries!
        float snowEdgeFrac = (detail - 0.5) * 0.065 + (micro - 0.5) * 0.032;
        float snowSlopeRaw = 1.0 - smoothstep(
          0.115 + borealSnowZone * 0.036 + summitBonus + windwardDrift,
          0.255 + borealSnowZone * 0.048 + summitBonus + windwardDrift,
          slope + rockRibBreak + snowEdgeFrac
        );
        // Natural horizontal rock-strata snow shelves & snow-filled vertical gullies (STRICTLY connected to upper snowpack — ZERO isolated polka-dots!)
        float strataShelf = smoothstep(0.58, 0.90, sin(h * 0.042 + macro * 5.2 + midNoise * 2.4) * 0.5 + 0.5);
        float shelfSnow = strataShelf * smoothstep(0.08, 0.55, snowSlopeRaw) * snowAlt * (1.0 - smoothstep(0.22, 0.36, slope)) * 0.65;
        // Delicate powdery spindrift frost dusting ONLY along the immediate transition band of exposed granite ledges!
        float frostDust = snowAlt * smoothstep(0.05, 0.48, snowSlopeRaw)
                        * smoothstep(0.42, 0.80, detail * 0.55 + (1.0 - rockHeight) * 0.45) * 0.45;

        float rawSnowMask = clamp(max(snowAlt * snowSlopeRaw, shelfSnow) * (1.0 - calderaZone * 0.98), 0.0, 1.0);
        // Tight fractured height-based rock-vs-snow splat so dark granite teeth bite crisply out of snow!
        float rockCrackH = rockHeight * 0.72 + detail * 0.28;
        float snowMask = heightBlendFactor(rawSnowMask, rockCrackH * 0.88, snowHeight, 0.32);
        // Wind-sculpted sastrugi snow ripples perturb normal on snowfields for crisp 3D sunlit/cobalt-blue drift relief!
        if (snowMask > 0.05) {
          vec2 windP = vec2(dot(trueWorld.xz, vec2(0.72, 0.69)) * 0.020, dot(trueWorld.xz, vec2(-0.69, 0.72)) * 0.088);
          float s0 = vnoise(windP);
          float sx = vnoise(windP + vec2(0.18, 0.0)) - s0;
          float sz = vnoise(windP + vec2(0.0, 0.18)) - s0;
          vec2 driftP = trueWorld.xz * 0.0055;
          float d0 = vnoise(driftP);
          float dx = vnoise(driftP + vec2(0.24, 0.0)) - d0;
          float dz = vnoise(driftP + vec2(0.0, 0.24)) - d0;
          N = normalize(N + (vec3(sx * 1.10 + dx * 0.58, 0.0, sz * 1.38 + dz * 0.58)) * snowMask);
        }

        // Deep Glacial Turquoise-Cyan Ice Crevasses & Serac Bands in high-altitude alpine chutes (1,350–3,900m)
        float crevassePattern = smoothstep(0.50, 0.84, fineCouloir) * smoothstep(0.28, 0.68, ridgedAlpine);
        float glacierCrevasse = smoothstep(1250.0, 2450.0, h) * smoothstep(0.05, 0.20, slope) * snowMask * (0.30 + 0.70 * crevassePattern);
        vec3 finalSnow = mix(snowCol, glacialIce, clamp(glacierCrevasse * 0.66, 0.0, 0.72));
        albedo = mix(albedo, mix(albedo, snowCol * 0.90, frostDust * (1.0 - calderaZone)), smoothstep(0.0, 0.2, snowAlt));
        albedo = mix(albedo, finalSnow, snowMask);
        albedo += vec3(0.45, 0.12, 0.02) * calderaHeat;

        // Sharp geological gully & couloir cavity ambient occlusion (carves dramatic 3D depth into every ridge!)
        float gullyAO = (1.0 - smoothstep(0.24, 0.62, fineCouloir)) * smoothstep(85.0, 340.0, h) * smoothstep(0.04, 0.18, slope);
        albedo *= (1.0 - gullyAO * (0.34 - snowMask * 0.16));

        // === BAYVIEW COASTAL METROPOLIS (-24,000, +16,500) & HORIZON CITY · SUNRISE BAY (+5,600, +6,200) ===
        vec2 metroRel = trueWorld.xz - vec2(-24000.0, 16500.0);
        float metroDist = length(metroRel / vec2(2150.0, 2760.0));
        float bayviewMask = (1.0 - smoothstep(0.78, 1.05, metroDist)) * smoothstep(38.0, 0.6, h);

        vec2 horizonRel = trueWorld.xz - vec2(5600.0, 6200.0);
        float horizonDist = length(horizonRel / vec2(1280.0, 1180.0));
        float horizonCityMask = (1.0 - smoothstep(0.76, 1.04, horizonDist)) * smoothstep(32.0, 1.5, h);

        float metroMask = max(bayviewMask, horizonCityMask);
        vec2 activeCityRel = horizonCityMask > bayviewMask ? horizonRel : metroRel;
        float metroRoadMask = 0.0;
        if (metroMask > 0.01) {
          vec2 blockCoord = fract(activeCityRel / vec2(62.0, 108.0));
          vec2 blockId = floor(activeCityRel / vec2(62.0, 108.0));
          float bHash = hash21(blockId);
          float isRoadX = 1.0 - smoothstep(0.09, 0.13, min(blockCoord.x, 1.0 - blockCoord.x));
          float isRoadZ = 1.0 - smoothstep(0.06, 0.09, min(blockCoord.y, 1.0 - blockCoord.y));
          float isRoad = clamp(isRoadX + isRoadZ, 0.0, 1.0);
          metroRoadMask = isRoad;
          float isSidewalk = clamp(
            (1.0 - smoothstep(0.13, 0.17, min(blockCoord.x, 1.0 - blockCoord.x))) +
            (1.0 - smoothstep(0.09, 0.125, min(blockCoord.y, 1.0 - blockCoord.y))),
            0.0, 1.0
          ) * (1.0 - isRoad);
          float laneDash = step(0.45, fract(activeCityRel.y * 0.07)) * (1.0 - smoothstep(0.008, 0.018, abs(blockCoord.x - 0.0)));
          vec3 asphaltCol = vec3(0.056, 0.060, 0.068) * (0.88 + micro * 0.24) + vec3(0.24, 0.20, 0.08) * laneDash * isRoadX * 0.5;
          vec3 sidewalkCol = vec3(0.19, 0.19, 0.195) * (0.90 + detail * 0.18);
          vec3 blockInterior = bHash > 0.82
            ? mix(vec3(0.075, 0.145, 0.065), vec3(0.12, 0.18, 0.085), detail)
            : vec3(0.115, 0.120, 0.130) * (0.85 + bHash * 0.30);
          vec3 urbanBase = mix(blockInterior, sidewalkCol, isSidewalk * 0.85);
          urbanBase = mix(urbanBase, asphaltCol, isRoad);
          albedo = mix(albedo, urbanBase, metroMask * 0.96);
        }

        // Natural military airfield cool desaturated sage-meadow turf + compacted dusty loam verge along Runway 28!
        float tightAirfieldTurf = (1.0 - smoothstep(1420.0, 1780.0, alongRwyPre)) * (1.0 - smoothstep(260.0, 460.0, crossRwyPre));
        float mowStripes = sin(crossRwyPre * 0.34) * 0.5 + 0.5;
        float fineTurfGrain = vnoise(trueWorld.xz * 0.18) * 0.65 + vnoise(trueWorld.xz * 0.42) * 0.35;
        vec3 deepTurf = grassCol * vec3(0.56, 0.68, 0.66);
        vec3 airfieldTurfCol = mix(deepTurf * 0.80, deepTurf * vec3(0.94, 1.00, 0.96), mowStripes * 0.12 + fineTurfGrain * 0.42);
        airfieldTurfCol = mix(airfieldTurfCol, soilCol * 0.86, smoothstep(0.44, 0.82, detail) * 0.46);
        albedo = mix(albedo, airfieldTurfCol, tightAirfieldTurf * 0.82);
        // Realistic compacted gravel/earth shoulder transitioning cleanly from tarmac & concrete apron to grass!
        float rwyGravelEdge = (1.0 - smoothstep(1275.0, 1345.0, alongRwyPre)) * smoothstep(23.0, 29.0, crossRwyPre) * (1.0 - smoothstep(35.0, 48.0, crossRwyPre));
        float apronShoulder = (1.0 - smoothstep(560.0, 740.0, abs(dot(p2Base, uRwyFwd) - 360.0))) * smoothstep(125.0, 145.0, crossRwyPre) * (1.0 - smoothstep(305.0, 335.0, crossRwyPre));
        albedo = mix(albedo, soilCol * (0.92 + fineTurfGrain * 0.28), clamp(rwyGravelEdge * 0.82 + apronShoulder * 0.52, 0.0, 0.84));
        float plantPad = (1.0 - outsidePlant) * smoothstep(95.0, 10.0, h);
        albedo = mix(albedo, vec3(0.165, 0.168, 0.172), clamp(plantPad * 0.56, 0.0, 0.58));

        // === REGIONAL MULTI-LANE ASPHALT HIGHWAY NETWORK ===
        float hwyMask = 0.0;
        float hwyCenter = 0.0;
        if (h > 2.5 && h < 360.0 && outsideRwyZone > 0.35 && metroMask < 0.75) {
          vec2 p1A = vec2(-850.0, -450.0);
          vec2 p1B = vec2(-4050.0, -2950.0);
          vec2 ba1 = p1B - p1A;
          float t1 = clamp(dot(trueWorld.xz - p1A, ba1) / dot(ba1, ba1), 0.0, 1.0);
          float d1 = length(trueWorld.xz - (p1A + ba1 * t1) + vec2(sin(t1 * 6.2) * 140.0, -sin(t1 * 6.2) * 95.0));

          vec2 p2A = vec2(-1200.0, 850.0);
          vec2 p2B = vec2(-22800.0, 15200.0);
          vec2 ba2 = p2B - p2A;
          float t2 = clamp(dot(trueWorld.xz - p2A, ba2) / dot(ba2, ba2), 0.0, 1.0);
          float d2 = length(trueWorld.xz - (p2A + ba2 * t2) + vec2(sin(t2 * 9.5) * 420.0, cos(t2 * 7.2) * 320.0));

          vec2 p3A = vec2(950.0, 420.0);
          vec2 p3B = vec2(8800.0, 10200.0);
          vec2 ba3 = p3B - p3A;
          float t3 = clamp(dot(trueWorld.xz - p3A, ba3) / dot(ba3, ba3), 0.0, 1.0);
          float d3 = length(trueWorld.xz - (p3A + ba3 * t3) + vec2(sin(t3 * 5.8) * 260.0, -sin(t3 * 5.8) * 180.0));

          float dHwy = min(d1, min(d2, d3));
          float hwyShoulder = (1.0 - smoothstep(14.0, 26.0, dHwy)) * smoothstep(0.26, 0.08, slope);
          hwyMask = (1.0 - smoothstep(7.5, 13.5, dHwy)) * smoothstep(0.24, 0.06, slope);
          hwyCenter = (1.0 - smoothstep(0.8, 2.2, dHwy)) * hwyMask;
          vec3 hwyAsphalt = vec3(0.072, 0.075, 0.082) * (0.88 + micro * 0.24) + vec3(0.45, 0.36, 0.10) * hwyCenter * 0.65;
          albedo = mix(albedo, vec3(0.19, 0.18, 0.16), hwyShoulder * 0.55 * outsideRwyZone);
          albedo = mix(albedo, hwyAsphalt, hwyMask * 0.94 * outsideRwyZone);
        }

        albedo *= (0.86 + detail * 0.18 + micro * 0.12);

        // === PHYSICAL LIGHTING: SUN + CLOUD SHADOWS + RAYLEIGH BLUE SNOW SHADOWS + ICE CRYSTAL SPARKLE ===
        float cloudShadow = sampleCloudShadow(trueWorld, L);
        float ndlRaw = dot(N, L);
        float ndl = max(ndlRaw, 0.0);
        vec3 V = normalize(cameraPosition - vRenderPos);
        vec3 H = normalize(L + V);

        float rockSpec = pow(max(dot(N, H), 0.0), 36.0) * (0.04 + 0.16 * rockSplat) * (1.0 - snowMask);
        float snowBroadSpec = pow(max(dot(N, H), 0.0), 72.0) * 0.32 * snowMask;
        // Crystalline snow ice-facet micro-glint sparkles (view-dependent high-frequency glint!)
        vec2 glintCell = floor(trueWorld.xz * 0.38 + V.xz * 2.8);
        vec2 glintRand = hash22(glintCell);
        vec3 microFacetN = normalize(N + vec3((glintRand.x - 0.5) * 0.42, 0.0, (glintRand.y - 0.5) * 0.42));
        float crystalGlint = pow(max(dot(microFacetN, H), 0.0), 220.0) * smoothstep(0.68, 0.96, glintRand.x) * snowMask * (1.0 - smoothstep(600.0, 9500.0, camDist)) * 2.2;
        float wetSpec = pow(max(dot(N, H), 0.0), 84.0) * 0.36 * wetShore * beachBand;
        float spec = (rockSpec + snowBroadSpec + crystalGlint + wetSpec) * ndl * cloudShadow;

        // Physically authentic snow subsurface lighting & calibrated Day/Dawn/Dusk/Twilight/Night attenuation:
        float nightDim = 1.0 - uNightMode * 0.78;
        vec3 baseShadowTint = mix(vec3(0.72, 0.84, 1.0), vec3(1.0), 0.38 + 0.62 * cloudShadow);
        vec3 snowBlueShadow = mix(vec3(0.36, 0.58, 0.94), vec3(0.84, 0.92, 1.0), clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
        vec3 hemi = mix(uHemiGround * 0.72, uHemiSky * 1.04, clamp(N.y * 0.5 + 0.5, 0.0, 1.0)) * baseShadowTint;
        hemi *= mix(1.0, 0.42, uNightMode);
        // Blend vivid sky-blue subsurface fill into snow shadows (scaled cleanly by nightDim so night snow isn't neon blue!)
        hemi = mix(hemi, snowBlueShadow * max(uHemiSky.b, 0.18) * 1.24 * nightDim, snowMask * (1.0 - ndl * 0.72) * 0.72);
        // Authentic Grand Canyon warm red-rock radiosity bounce inside shadowed sandstone walls!
        hemi += vec3(0.28, 0.12, 0.06) * canyonZone * (1.0 - ndl * 0.65) * 0.72 * nightDim;
        // Subtle warm bounce on sunlit snow ridges + calibrated moonlight intensity at night
        vec3 sunWarmSnow = mix(uSunColor, uSunColor * vec3(1.05, 1.01, 0.94), snowMask);
        float directGain = mix(1.78 + snowMask * 0.22, 0.46 + snowMask * 0.12, uNightMode);
        vec3 directSun = sunWarmSnow * ndl * directGain * cloudShadow;
        vec3 col = albedo * (hemi * (0.78 - rockSplat * 0.12) + directSun) + sunWarmSnow * spec * mix(1.0, 0.28, uNightMode);

        // Crisp sunlit / moonlit rim scattering on alpine snow ridges & knife-edge arêtes
        float rim = pow(1.0 - max(dot(N, V), 0.0), 3.2) * pow(max(dot(L, -V) * 0.5 + 0.5, 0.0), 1.6);
        col += uSunColor * rim * smoothstep(220.0, 1200.0, h) * (0.28 + snowMask * 0.24) * (0.4 + 0.6 * cloudShadow) * mix(1.0, 0.25, uNightMode);

        // Subtle atmospheric valley depth mist ONLY in deep low-elevation river basins (never washes out peaks!)
        float valleyMist = smoothstep(220.0, 10.0, h) * smoothstep(4200.0, 16500.0, camDist) * (0.12 + 0.14 * macro);
        col = mix(col, mix(uFogColor, uHemiSky, 0.26 * (1.0 - uNightMode * 0.7)), clamp(valleyMist, 0.0, 0.26));

        // Multi-temperature Night Metropolis (Bayview + Horizon City) & Highway Lights
        if (h > 2.0 && h < 110.0 && outsideRwyZone > 0.1 && uCityIntensity > 0.15) {
          float flatMask = smoothstep(110.0, 12.0, h) * smoothstep(0.18, 0.04, slope) * outsideRwyZone;
          float radialMask = 1.0 - smoothstep(14000.0, 42000.0, length(trueWorld.xz));
          float cluster = smoothstep(0.56, 0.80, fbmTerrain(trueWorld.xz * 0.0012));
          float pinpoint = smoothstep(0.76, 0.95, vnoise(trueWorld.xz * 0.052));
          float warmGlow = (cluster * 0.10 + cluster * pinpoint * 0.68) * flatMask * radialMask * (1.0 - metroMask) * uCityIntensity;
          float ledZone = smoothstep(0.45, 0.72, fbmTerrain(trueWorld.xz * 0.0022));
          float lampSpacing = smoothstep(0.58, 0.92, vnoise(trueWorld.xz * 0.068));
          float avenueLamps = metroRoadMask * (0.14 + 0.86 * lampSpacing);
          vec3 streetTemp = mix(vec3(1.0, 0.68, 0.28), vec3(0.84, 0.92, 1.0), ledZone * 0.56);
          float metroGlow = metroMask * (avenueLamps * 0.82 + pinpoint * 0.34) * uCityIntensity;
          float hwyLamps = hwyMask * smoothstep(0.45, 0.88, sin((trueWorld.x + trueWorld.z) * 0.095)) * uCityIntensity * 0.82;
          float trafficHead = (metroRoadMask * metroMask + hwyMask) * smoothstep(0.92, 0.99, sin(trueWorld.z * 0.14 - uTime * 2.8 + trueWorld.x * 0.03)) * uCityIntensity;
          float trafficTail = (metroRoadMask * metroMask + hwyMask) * smoothstep(0.93, 0.99, sin(trueWorld.z * 0.14 + uTime * 2.4 - trueWorld.x * 0.03)) * uCityIntensity;
          col += vec3(1.0, 0.70, 0.30) * (warmGlow + hwyLamps)
               + streetTemp * metroGlow
               + vec3(1.0, 0.94, 0.78) * trafficHead * 0.95
               + vec3(1.0, 0.18, 0.12) * trafficTail * 0.85;
        }
        float craterGlow = (1.0 - smoothstep(0.0, 0.19, calderaDist)) * smoothstep(890.0, 620.0, h);
        col += vec3(1.65, 0.36, 0.06) * craterGlow * (0.45 + 0.55 * detail);

        // Subtle Project Wingman Golden Dusk grazing plum-amber atmosphere (preserves natural biome & rock detail!)
        float goldenDuskMask = smoothstep(0.30, 0.19, L.y) * smoothstep(0.08, 0.15, L.y) * smoothstep(0.45, 0.78, uSunColor.r - uSunColor.b) * (1.0 - uNightMode);
        if (goldenDuskMask > 0.01) {
          float lum = dot(col, vec3(0.299, 0.587, 0.114));
          vec3 duskShadow = vec3(0.065, 0.044, 0.082);
          vec3 duskMid = vec3(0.18, 0.115, 0.145);
          vec3 duskRim = vec3(0.54, 0.29, 0.20);
          vec3 silhouetteCol = mix(duskShadow, duskMid, smoothstep(0.02, 0.34, lum));
          silhouetteCol = mix(silhouetteCol, duskRim, smoothstep(0.36, 0.92, lum) * (0.28 + 0.72 * ndl));
          col = mix(col, silhouetteCol, goldenDuskMask * (0.36 + snowMask * 0.14));
        }

        // Calibrated crisp Bruneton Rayleigh aerial perspective matching sky dome horizon (ZERO grey horizon wall!)
        vec3 rayView = normalize(vRenderPos - cameraPosition);
        float sunHorizGlow = pow(max(dot(rayView, L), 0.0), 5.0) * 0.20 * (1.0 - uNightMode * 0.85);
        vec3 skyHorizonMatch = uHorizonColor * (1.0 - uNightMode * 0.16) + uSunColor * sunHorizGlow;
        float altClarity = 1.0 - smoothstep(650.0, 3200.0, h) * (0.36 - goldenDuskMask * 0.16);
        float duskHazeBoost = 1.0 + goldenDuskMask * 0.85;
        float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity * 0.44 * altClarity * duskHazeBoost, 1.38));
        float horizonMelt = smoothstep(28000.0, 74000.0, camDist);
        vec3 targetHaze = mix(uFogColor, skyHorizonMatch, clamp(horizonMelt * 0.85 + 0.15, 0.0, 1.0));
        col = mix(col, targetHaze, clamp(max(fogFactor, horizonMelt), 0.0, 0.995));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * 4. V4 Photorealistic 3D Gerstner + Tessendorf 2D-FFT Ocean & Coastal Surf Shader
 *  - Real 3D vertex Gerstner trochoidal wave displacement (6 directional deep-ocean swell trains + analytic normals!)
 *  - Dual counter-scrolling 512x512 Tessendorf JONSWAP 2D-FFT ocean wave normal+height maps across 3 spatial scales!
 *  - 512x512 Worley cellular lacy seafoam & shimmering shallow-water seabed caustics!
 *  - Preserves crisp wave facets at grazing angles (zero flat oil-slick flattening!) via GGX roughness AA!
 *  - Beer-Lambert depth absorption (deep Atlantic sapphire troughs -> emerald SSS crests -> turquoise coastal reefs!)
 */
export function createWaterShaderMaterial(
  palette: AtmospherePalette,
  oceanFft?: OceanWaterFftMaps,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uWorldOrigin: { value: new THREE.Vector3() },
      uOceanCenter: { value: new THREE.Vector2(0, 0) },
      uSunDir: { value: palette.sunDir.clone() },
      uSunColor: { value: palette.sunColor.clone() },
      uSkyColor: { value: palette.waterSky.clone() },
      uHorizonColor: { value: palette.horizon.clone() },
      uFogColor: { value: palette.fog.clone() },
      uFogDensity: { value: palette.fogDensity },
      uNightMode: { value: palette.nightMode },
      uHasFft: { value: oceanFft ? 1.0 : 0.0 },
      uOceanFftA: { value: oceanFft?.fftNormalA ?? null },
      uOceanFftB: { value: oceanFft?.fftNormalB ?? null },
      uOceanFoamTex: { value: oceanFft?.foamCaustics ?? null },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uWorldOrigin;
      uniform vec2 uOceanCenter;

      varying vec3 vRenderPos;
      varying vec3 vGerstnerN;
      varying float vWaveHeight;
      varying float vWaveCrest;

      // Analytical 3D Gerstner wave helper: accumulates horizontal trochoidal displacement, vertical height & tangent derivatives
      void addGerstnerWave(
        vec2 p,
        float t,
        vec2 dir,
        float wavelength,
        float steepness,
        float ampScale,
        inout vec3 disp,
        inout vec3 tangentX,
        inout vec3 tangentZ,
        inout float crestAccum
      ) {
        float k = 6.2831853 / wavelength;
        float c = sqrt(9.81 / k);
        vec2 d = normalize(dir);
        float f = k * (dot(d, p) - c * t);
        float a = (steepness / k) * ampScale;
        float cosF = cos(f);
        float sinF = sin(f);

        disp.x += d.x * (a * cosF);
        disp.y += a * sinF;
        disp.z += d.y * (a * cosF);

        float wa = k * a;
        tangentX += vec3(-d.x * d.x * wa * sinF, d.x * wa * cosF, -d.x * d.y * wa * sinF);
        tangentZ += vec3(-d.x * d.y * wa * sinF, d.y * wa * cosF, -d.y * d.y * wa * sinF);
        crestAccum += max(0.0, sinF) * steepness * ampScale;
      }

      void main() {
        // Snap world-space ocean mesh around player XZ while keeping exact world coordinates for waves!
        vec3 localPos = position;
        vec3 trueWorldBase = vec3(
          localPos.x + uOceanCenter.x,
          localPos.y,
          localPos.z + uOceanCenter.y
        );

        // Nyquist-safe distance attenuation per wavelength band!
        // Prevents coarse far-field vertices from aliasing short waves while 2D-FFT normals stay infinite-res!
        float distFromCenter = length(localPos.xz);
        float ampLong  = 1.0 - smoothstep(900.0, 3200.0, distFromCenter);
        float ampMid   = 1.0 - smoothstep(320.0, 1100.0, distFromCenter);
        float ampShort = 1.0 - smoothstep(110.0, 340.0, distFromCenter);

        // Calm down waves slightly near immediate coastline & inside canyon river
        float cityPen = 8200.0 * exp(-pow((trueWorldBase.x + 24000.0) / 7200.0, 2.0));
        float coastZ = 8200.0 + cityPen + sin(trueWorldBase.x * 0.00021) * 1450.0 + cos(trueWorldBase.x * 0.00047 + 1.1) * 720.0;
        float openSeaMask = smoothstep(-180.0, 850.0, trueWorldBase.z - coastZ);
        float seaScale = 0.20 + 0.80 * openSeaMask;
        ampLong  *= seaScale;
        ampMid   *= seaScale;
        ampShort *= seaScale;

        vec3 disp = vec3(0.0);
        vec3 tanX = vec3(1.0, 0.0, 0.0);
        vec3 tanZ = vec3(0.0, 0.0, 1.0);
        float crestAccum = 0.0;

        if (ampLong > 0.005) {
          vec2 wp2 = trueWorldBase.xz;
          addGerstnerWave(wp2, uTime, vec2( 0.86,  0.51), 118.0, 0.18, ampLong,  disp, tanX, tanZ, crestAccum);
          addGerstnerWave(wp2, uTime, vec2(-0.42,  0.91),  76.0, 0.16, ampLong,  disp, tanX, tanZ, crestAccum);
          if (ampMid > 0.005) {
            addGerstnerWave(wp2, uTime, vec2( 0.95, -0.31),  44.0, 0.14, ampMid,   disp, tanX, tanZ, crestAccum);
            addGerstnerWave(wp2, uTime, vec2( 0.24, -0.97),  28.0, 0.11, ampMid,   disp, tanX, tanZ, crestAccum);
          }
          if (ampShort > 0.005) {
            addGerstnerWave(wp2, uTime, vec2(-0.79, -0.61),  16.0, 0.08, ampShort, disp, tanX, tanZ, crestAccum);
            addGerstnerWave(wp2, uTime, vec2( 0.58,  0.81),  10.5, 0.06, ampShort, disp, tanX, tanZ, crestAccum);
          }
        }

        vec3 displacedLocal = localPos + disp;
        // Hardware Early-Z Optimization: depress strictly inland non-canyon vertices below terrain so ZERO fragment discard is needed!
        float canyonZv = -3800.0
          + sin((trueWorldBase.x - 12500.0) * 0.00032) * 1450.0
          + cos((trueWorldBase.x - 12500.0) * 0.00072 + 0.5) * 420.0;
        bool inCanyonV = (trueWorldBase.x > 4200.0 && trueWorldBase.x < 25200.0 && abs(trueWorldBase.z - canyonZv) < 620.0);
        if (trueWorldBase.z < coastZ - 1400.0 && !inCanyonV) {
          displacedLocal.y = -180.0;
        }
        vec4 wp = modelMatrix * vec4(displacedLocal, 1.0);
        vRenderPos = wp.xyz;
        vGerstnerN = normalize(cross(tanZ, tanX));
        vWaveHeight = disp.y;
        vWaveCrest = clamp(crestAccum * 1.45, 0.0, 1.0);

        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform vec3 uWorldOrigin;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uNightMode;
      uniform float uHasFft;
      uniform sampler2D uOceanFftA;
      uniform sampler2D uOceanFftB;
      uniform sampler2D uOceanFoamTex;

      varying vec3 vRenderPos;
      varying vec3 vGerstnerN;
      varying float vWaveHeight;
      varying float vWaveCrest;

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

      // Synchronized analytical cloud shadow projection onto ocean surface
      float sampleOceanCloudShadow(vec2 worldXZ, vec3 sunDir) {
        float sunSin = max(0.14, sunDir.y);
        vec2 sp = worldXZ + sunDir.xz * (1150.0 / sunSin) + vec2(uTime * 9.0, uTime * 4.5);
        float c1 = vnoise(sp * 0.00022 + vec2(2.3, -1.7));
        float c2 = vnoise(sp * 0.00058 + vec2(-4.1, 6.2));
        float cov = smoothstep(0.48, 0.80, c1 * 0.68 + c2 * 0.32);
        return 1.0 - cov * 0.50;
      }

      // Exact analytical shoreline & volcanic island shallow reef distance matched to terrainMath.ts!
      // Returns shallowFactor in [0 = deep abyssal Pacific ocean, 1 = water's edge kissing wet sand]
      float sampleCoastalShallows(vec2 xz) {
        float cityPeninsula = 8200.0 * exp(-pow((xz.x + 24000.0) / 7200.0, 2.0));
        float coastZ = 8200.0
          + cityPeninsula
          + sin(xz.x * 0.00021) * 1450.0
          + cos(xz.x * 0.00047 + 1.1) * 720.0
          + sin(xz.x * 0.00105 - 0.6) * 280.0;
        float distFromCoast = xz.y - coastZ;
        // Crisp 0..780 m coastal continental shelf drop-off from golden beach into deep sapphire sea
        float coastShallow = 1.0 - smoothstep(-60.0, 820.0, distFromCoast);

        // Matched EXACTLY (including radial cove coastWarp!) to terrainMath.ts so surf kisses the TRUE indented shoreline!
        vec2 relIsl1 = xz - vec2(-6800.0, 16200.0);
        float dIsl1 = length(relIsl1 / vec2(2150.0, 1850.0));
        float angIsl1 = atan(relIsl1.y, relIsl1.x);
        float dIsl1W = dIsl1 + sin(angIsl1 * 3.0 + 0.6) * 0.11 + cos(angIsl1 * 5.0 - 0.9) * 0.055;

        float dIsl2 = length((xz - vec2(-14800.0, 28500.0)) / vec2(3600.0, 3400.0));
        vec2 relIsl3 = xz - vec2(10600.0, 12600.0);
        float dIsl3 = length(relIsl3 / vec2(1950.0, 1700.0));
        float angIsl3 = atan(relIsl3.y, relIsl3.x);
        float dIsl3W = dIsl3 + sin(angIsl3 * 4.0) * 0.06;
        float dIsl4 = length((xz - vec2(19500.0, 22400.0)) / vec2(2850.0, 2600.0));

        float reefJitter = (vnoise(xz * 0.0012) - 0.5) * 0.065;
        float rIsl1 = 1.0 - smoothstep(1.03 + reefJitter * 0.5, 1.52 + reefJitter, dIsl1W);
        float rIsl2 = 1.0 - smoothstep(1.08 + reefJitter * 0.5, 1.48 + reefJitter, dIsl2);
        float rIsl3 = 1.0 - smoothstep(1.04 + reefJitter * 0.5, 1.48 + reefJitter, dIsl3W);
        float rIsl4 = 1.0 - smoothstep(0.84 + reefJitter, 1.42 + reefJitter, dIsl4);
        float reef = max(max(rIsl1, rIsl2), max(rIsl3, rIsl4));
        float inlandRiver = smoothstep(700.0, -350.0, distFromCoast);
        return clamp(max(max(coastShallow, reef), inlandRiver), 0.0, 1.0);
      }

      // GGX / Trowbridge-Reitz Microfacet Specular Distribution for photorealistic ocean sun-path glints!
      float distributionGGX(float ndh, float roughness) {
        float a = roughness * roughness;
        float a2 = a * a;
        float denom = (ndh * ndh * (a2 - 1.0) + 1.0);
        return a2 / max(0.0001, 3.14159265 * denom * denom);
      }

      void main() {
        vec3 trueWorld = vRenderPos + uWorldOrigin;
        // ZERO discard -> Hardware Early-Z / TBDR HSR rejects 100% of occluded & inland ocean pixels automatically!
        bool inCanyonRiver = (trueWorld.x > 4500.0 && trueWorld.x < 24800.0 && trueWorld.z < 1400.0);
        float camDist = length(cameraPosition - vRenderPos);
        vec3 V = normalize(cameraPosition - vRenderPos);
        vec3 L = normalize(uSunDir);

        // 1. MULTI-SCALE TESSENDORF 2D-FFT NORMAL + CREST HEIGHT SYNTHESIS (distance-gated taps!)
        vec2 wp = trueWorld.xz;
        float distMacro = 1.0 - smoothstep(5500.0, 38000.0, camDist);
        float distMid   = 1.0 - smoothstep(1400.0, 12500.0, camDist);
        float distFine  = 1.0 - smoothstep(260.0, 2800.0, camDist);

        vec3 fftN = vec3(0.0, 1.0, 0.0);
        float fftHeight = 0.5;
        vec3 foamTexVal = vec3(0.5);

        if (uHasFft > 0.5) {
          // Octave 1: Multi-directional macro deep-ocean swells (3 non-aligned angles break up horizontal striping completely!)
          vec2 uvMacro1 = wp * 0.0044 + vec2(uTime * 0.022,  uTime * 0.015);
          vec2 uvMacro2 = (mat2(0.82, -0.57, 0.57, 0.82) * wp) * 0.0065 + vec2(-uTime * 0.018, uTime * 0.026);
          vec2 uvMacro3 = (mat2(0.42, 0.91, -0.91, 0.42) * wp) * 0.0098 + vec2(uTime * 0.014, -uTime * 0.021);
          vec4 sM1 = texture2D(uOceanFftA, uvMacro1);
          vec4 sM2 = texture2D(uOceanFftA, uvMacro2);
          vec4 sM3 = texture2D(uOceanFftA, uvMacro3);
          float swellPatch = 0.72 + 0.56 * vnoise(wp * 0.00052 + vec2(uTime * 0.004, -uTime * 0.003));

          // Octave 2: Mid-scale choppy wind waves (26 m tile, orthogonal cross-sea!)
          vec2 uvMid1 = wp * 0.023 + vec2(uTime * 0.072, -uTime * 0.046);
          vec2 uvMid2 = (mat2(0.68, 0.73, -0.73, 0.68) * wp) * 0.033 + vec2(-uTime * 0.056, -uTime * 0.074);
          vec4 sC1 = texture2D(uOceanFftB, uvMid1);
          vec4 sC2 = texture2D(uOceanFftB, uvMid2);

          // Octave 3: Crisp near-field wind capillary ripples (6.5 m tile — skipped beyond 2.8 km!)
          vec2 slopeFine = vec2(0.0);
          if (distFine > 0.01) {
            vec2 uvFine = wp * 0.092 + vec2(-uTime * 0.21, uTime * 0.15);
            vec4 sF = texture2D(uOceanFftB, uvFine);
            slopeFine = (sF.xy * 2.0 - 1.0) * 0.66 * distFine;
          }

          vec2 slopeMacro = ((sM1.xy * 2.0 - 1.0) * 0.72 + (sM2.xy * 2.0 - 1.0) * 0.68 + (sM3.xy * 2.0 - 1.0) * 0.58) * swellPatch * (0.34 + 0.66 * distMacro);
          vec2 slopeMid   = ((sC1.xy * 2.0 - 1.0) + (sC2.xy * 2.0 - 1.0) * 0.88) * (0.26 + 0.74 * distMid);

          vec2 totalSlope = slopeMacro * 0.30 + slopeMid * 0.54 + slopeFine * 0.42;
          fftN = normalize(vec3(totalSlope.x, 1.0, totalSlope.y));
          fftHeight = (sM1.a * 0.22 + sM2.a * 0.20 + sM3.a * 0.16 + sC1.a * 0.22 + sC2.a * 0.20);

          // Dual-scrolled Worley cellular seafoam webbing + shallow seabed caustics (skipped on ultra-far horizon!)
          if (distMid > 0.01) {
            vec3 fmA = texture2D(uOceanFoamTex, wp * 0.034 + vec2(uTime * 0.028, -uTime * 0.016) + totalSlope * 0.10).rgb;
            vec3 fmB = texture2D(uOceanFoamTex, wp * 0.082 + vec2(-uTime * 0.042, uTime * 0.026) - totalSlope * 0.07).rgb;
            foamTexVal = vec3(
              clamp(fmA.r * fmB.r * 2.25 + fmA.r * 0.20, 0.0, 1.0),
              clamp(fmA.g * 0.56 + fmB.g * 0.64, 0.0, 1.0),
              clamp(fmA.b * 0.52 + fmB.b * 0.48, 0.0, 1.0)
            );
          }
        } else {
          float n0 = vnoise(wp * 0.045 + vec2(uTime * 0.35, -uTime * 0.22));
          float nx = vnoise((wp + vec2(1.2, 0.0)) * 0.045 + vec2(uTime * 0.35, -uTime * 0.22));
          float nz = vnoise((wp + vec2(0.0, 1.2)) * 0.045 + vec2(uTime * 0.35, -uTime * 0.22));
          fftN = normalize(vec3((nx - n0) * 1.4, 1.0, (nz - n0) * 1.4));
          fftHeight = n0;
        }

        // Combine 3D Vertex Gerstner normal + High-Res Tessendorf FFT normal!
        vec3 gN = normalize(vGerstnerN);
        vec3 N = normalize(vec3(gN.x * 0.80 + fftN.x * 0.96, max(0.38, gN.y * fftN.y), gN.z * 0.80 + fftN.z * 0.96));
        if (dot(N, V) < 0.04) {
          N = normalize(N + V * (0.05 - dot(N, V)));
        }

        vec3 H = normalize(L + V);
        float cloudShadow = sampleOceanCloudShadow(wp, L);
        float shallow = sampleCoastalShallows(wp);
        float waveElevation = clamp(fftHeight * 0.68 + (vWaveHeight * 0.26 + 0.32) * 0.32, 0.0, 1.0);
        float waveSteepness = clamp(length(N.xz) * 1.95, 0.0, 1.0);
        float ndl = max(dot(N, L), 0.0);

        // 2. PHYSICALLY CALIBRATED SCHLICK FRESNEL + DEEP SAPPHIRE SKY REFLECTION (ZERO milky glare!)
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 4.8);
        // Keep deep sapphire ocean & jewel-emerald shallows richly saturated even at shallow low-pass angles!
        float reflWeight = clamp(fresnel * (inCanyonRiver ? 0.34 : (0.48 - shallow * 0.24)), 0.02, 0.44);

        vec3 R = reflect(-V, N);
        float rElev = clamp(R.y, 0.0, 1.0);
        // Deep crisp cerulean-cobalt & golden dawn/dusk horizon sky reflection
        vec3 deepSkyRefl = mix(uSkyColor * 0.48, uSkyColor * 0.84, smoothstep(0.04, 0.52, rElev));
        vec3 skyRefl = mix(uHorizonColor * 0.66, deepSkyRefl, smoothstep(0.0, 0.30, rElev));
        vec2 cloudReflUv = (wp + R.xz * (2600.0 / max(0.22, rElev + 0.18))) * 0.00016 + vec2(uTime * 0.003, uTime * 0.0015);
        float reflCloud = smoothstep(0.56, 0.88, vnoise(cloudReflUv) * 0.65 + vnoise(cloudReflUv * 2.4 + 3.1) * 0.35);
        skyRefl = mix(skyRefl, mix(uSkyColor, vec3(0.84, 0.89, 0.95), 0.36) * (0.66 + 0.34 * cloudShadow), reflCloud * 0.14 * smoothstep(0.06, 0.36, rElev));
        float sunRefl = pow(max(dot(R, L), 0.0), 56.0) * 0.78 * cloudShadow;
        skyRefl += uSunColor * sunRefl;

        // 3. BEER-LAMBERT DEPTH ABSORPTION + JEWEL EMERALD-TURQUOISE CORAL REEF (scaled cleanly for Moonlit Night!)
        float waterDayScale = 1.0 - uNightMode * 0.84;
        float depthMeters = mix(52.0, 0.25, pow(shallow, 1.32));
        vec3 transmittance = exp(-depthMeters * vec3(0.48, 0.135, 0.068));
        vec3 deepTroughCol = vec3(0.0012, 0.011, 0.038);
        vec3 deepSlopeCol  = vec3(0.0055, 0.034, 0.084);
        vec3 deepOceanCol  = mix(deepTroughCol, deepSlopeCol, clamp(waveElevation * 0.62 + ndl * 0.38, 0.0, 1.0));
        vec3 seabedSand = vec3(0.42, 0.40, 0.26) * (0.78 + 0.92 * foamTexVal.g * cloudShadow) * waterDayScale;
        vec3 reefEmerald = mix(vec3(0.005, 0.145, 0.195), vec3(0.022, 0.315, 0.295), pow(shallow, 1.15)) * waterDayScale;
        vec3 waterBody = mix(deepOceanCol * mix(1.0, 0.35, uNightMode), reefEmerald, smoothstep(0.04, 0.86, shallow));
        waterBody = mix(waterBody, seabedSand, clamp(transmittance.g * smoothstep(0.62, 0.96, shallow) * 0.58, 0.0, 0.52));
        waterBody *= (0.56 + 0.44 * cloudShadow);

        if (inCanyonRiver) {
          waterBody = vec3(0.010, 0.084, 0.094) * (0.68 + 0.32 * cloudShadow) * waterDayScale;
        }

        // Vivid Wave-Crest Subsurface Scattering (SSS): sunlit jade-emerald crests (dimmed cleanly at night)
        float backScatter = pow(clamp(dot(V, -L + N * 0.42), 0.0, 1.0), 2.6);
        float crestThin = smoothstep(0.48, 0.86, waveElevation) * (0.35 + 0.65 * waveSteepness) + vWaveCrest * 0.42;
        vec3 sssTint = mix(vec3(0.010, 0.23, 0.25), vec3(0.048, 0.38, 0.32), shallow);
        waterBody += sssTint * (backScatter * 1.24 + 0.24) * clamp(crestThin, 0.0, 1.0) * uSunColor * cloudShadow * waterDayScale;

        // Crisp 3D swell trough-to-crest modeling
        float troughShadow = mix(0.50, 1.26, smoothstep(0.16, 0.84, waveElevation * 0.60 + ndl * 0.40));
        waterBody *= troughShadow;

        vec3 col = mix(waterBody, skyRefl, reflWeight);

        // 4. CRISP DUAL-LOBE GGX SUN/MOON-PATH GLITTER + OFF-SUN SKY-CREST CAPILLARY SHIMMER!
        float ndh = max(dot(N, H), 0.0);
        float roughTight = mix(0.018, 0.080, smoothstep(240.0, 14000.0, camDist));
        float roughBroad = mix(0.085, 0.22, smoothstep(500.0, 20000.0, camDist));
        float ggxSharp = min(distributionGGX(ndh, roughTight) * 0.11, 7.6);
        float ggxBroad = min(distributionGGX(ndh, roughBroad) * 0.16, 1.45);
        float microGlint = pow(max(dot(normalize(N + vec3(fftN.x, 0.0, fftN.z) * 0.48), H), 0.0), 140.0) * 2.15;
        float skyCrestGlint = pow(max(waveSteepness * 0.72 + waveElevation * 0.42, 0.0), 4.2) * (0.16 + 0.55 * fresnel) * (0.45 + 0.55 * cloudShadow);
        float specScale = mix(1.0, 0.28, uNightMode);
        col += uSunColor * (ggxSharp + ggxBroad + microGlint) * (0.30 + 0.70 * ndl) * cloudShadow * specScale
             + mix(uHorizonColor, vec3(0.95, 0.98, 1.0), 0.55) * skyCrestGlint * 0.42 * mix(1.0, 0.16, uNightMode);

        // 5. LACY OPEN-OCEAN WHITECAPS + RAZOR-SHARP BREAKING COASTAL SURF WAVE TRAINS
        float breakEnergy = waveElevation * 0.64 + waveSteepness * 0.36 + vWaveCrest * 0.42;
        float crestCore = smoothstep(0.84, 1.08, breakEnergy);
        float foamLace = smoothstep(0.36, 0.78, foamTexVal.r) * (0.45 + 0.55 * foamTexVal.b);
        float crestWhitecap = crestCore * foamLace * (0.14 + 0.86 * distMid) * 0.92;
        float windStreak = smoothstep(0.78, 0.95, vnoise(wp * vec2(0.012, 0.048) + vec2(uTime * 0.06, 0.0)))
                         * smoothstep(0.62, 0.88, waveElevation) * foamTexVal.b * distMid * 0.16;

        float surfPhase = shallow * 76.0 - uTime * 2.8 + (foamTexVal.r - 0.5) * 4.2;
        float breakerWave = pow(sin(surfPhase) * 0.5 + 0.5, 4.8);
        float secondaryWave = pow(sin(shallow * 124.0 - uTime * 3.7 - foamTexVal.b * 3.4) * 0.5 + 0.5, 5.4);
        float surfBand = smoothstep(0.72, 0.93, shallow) * (1.0 - smoothstep(0.96, 0.996, shallow));
        float surfRibbons = surfBand * (breakerWave * 0.76 + secondaryWave * 0.38) * smoothstep(0.32, 0.80, foamTexVal.r * 0.65 + foamTexVal.b * 0.35);
        float shoreKiss = smoothstep(0.955, 0.996, shallow) * smoothstep(0.24, 0.74, foamTexVal.r * 0.70 + foamTexVal.b * 0.30);
        float coastFoam = clamp(surfRibbons + shoreKiss * 0.78, 0.0, 0.88);
        float totalFoam = clamp(crestWhitecap + windStreak + coastFoam, 0.0, 0.88);

        vec3 foamLit = mix(uHorizonColor * 0.80, vec3(0.96, 0.985, 1.0), 0.80) * (0.68 + 0.32 * cloudShadow) * mix(1.0, 0.22, uNightMode);
        col = mix(col, foamLit, totalFoam);

        // 6. SEAMLESS AERIAL PERSPECTIVE MATCHING SKY DOME HORIZON (ZERO pale grey horizon wall!)
        vec3 rayView = normalize(vRenderPos - cameraPosition);
        float sunHorizGlow = pow(max(dot(rayView, L), 0.0), 5.0) * 0.20 * (1.0 - uNightMode * 0.85);
        vec3 skyHorizonMatch = uHorizonColor * (1.0 - uNightMode * 0.16) + uSunColor * sunHorizGlow;
        float fogAmt = 1.0 - exp(-pow(camDist * uFogDensity * 0.34, 1.50));
        float horizonMelt = smoothstep(26000.0, 72000.0, camDist);
        vec3 targetHaze = mix(uFogColor * 0.94, skyHorizonMatch, clamp(horizonMelt * 0.88 + 0.12, 0.0, 1.0));
        col = mix(col, targetHaze, clamp(max(fogAmt, horizonMelt), 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * 4B. Animated Turbulent Kelvin V-Wake Shader trailing USS Dwight D. Eisenhower (CVN-69)
 */
export function createCarrierWakeShaderMaterial(palette: AtmospherePalette): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSunColor: { value: palette.sunColor.clone() },
      uSkyColor: { value: palette.horizon.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform float uTime;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      varying vec2 vUv;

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

      void main() {
        // vUv.y = 1.0 at carrier stern -> 0.0 far astern
        float along = 1.0 - vUv.y;
        float xNorm = (vUv.x - 0.5) * 2.0; // -1..1 across wake width

        // Expanding Kelvin V-wake envelope
        float spread = 0.16 + along * 0.78;
        float distFromCenter = abs(xNorm);
        float insideV = 1.0 - smoothstep(spread * 0.65, spread, distFromCenter);

        // Two bright frothy Kelvin V-arms + churning white propeller wash down center
        float armMask = exp(-pow((distFromCenter - spread * 0.72) * 7.5, 2.0));
        float propWash = exp(-pow(distFromCenter / max(0.08, 0.18 + along * 0.22), 2.0));

        vec2 flowUv = vec2(xNorm * 5.5, along * 14.0 - uTime * 1.45);
        float foamA = vnoise(flowUv);
        float foamB = vnoise(flowUv * 2.4 + vec2(3.1, -uTime * 0.9));
        float turb = smoothstep(0.28, 0.85, foamA * 0.65 + foamB * 0.45);

        float sternFade = smoothstep(0.0, 0.05, along) * (1.0 - smoothstep(0.42, 1.0, along));
        float alpha = (armMask * 0.75 + propWash * 0.85 + insideV * 0.22) * turb * sternFade * 0.78;
        if (alpha < 0.012) discard;

        vec3 foamCol = mix(uSkyColor * 0.88, vec3(0.95, 0.98, 1.0), 0.72) + uSunColor * 0.18;
        gl_FragColor = vec4(foamCol, alpha);
      }
    `,
  });
}

/**
 * 5. Custom GLSL Turbulent Afterburner Plasma Exhaust Shader (Multi-Mode: 0=Cone, 1=Axial Ribbon, 2=Mach Disc)
 * Renders incandescent blue-violet/amber Mach shock diamonds visible from EVERY angle including straight-aft chase view!
 */
export function createAfterburnerMaterial(accentHex = 0x5ea8ff, mode = 0.0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.7 },
      uAccent: { value: new THREE.Color(accentHex) },
      uMode: { value: mode },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vAlong;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        // Cone & axial ribbons: uv.y = 0 at nozzle mouth (-Z), uv.y = 1 at plume tip (+Z)
        vAlong = clamp(uv.y, 0.0, 1.0);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uAccent;
      uniform float uMode;
      varying vec2 vUv;
      varying float vAlong;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      void main() {
        float t = uTime * 38.0;
        float powerCurve = pow(clamp(uIntensity, 0.0, 1.0), 1.25);

        // Mode 2: Soft Sculpted Conical Mach Shock-Diamond Node (blends smoothly inside plasma core — ZERO hard 2D rings!)
        if (uMode > 1.5) {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          float core = exp(-r * r * 7.5);
          float halo = exp(-r * r * 2.6) * 0.28;
          float ndv = clamp(abs(dot(normalize(vViewNormal), normalize(vViewDir))), 0.0, 1.0);
          float faceVis = smoothstep(0.20, 0.76, ndv);
          float flick = 0.92 + 0.08 * sin(t + r * 9.0);
          vec3 discCol = mix(vec3(0.28, 0.56, 2.2), vec3(1.8, 1.45, 1.15), core);
          float alpha = (core * 0.38 + halo * 0.22) * faceVis * flick * powerCurve;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(discCol * (0.72 + powerCurve * 0.45), alpha);
          return;
        }

        // Axial coordinate: 0.0 at nozzle exit -> 1.0 at tapered tail tip
        float axial = vAlong;
        float flicker = 0.91 + 0.09 * sin(t + vUv.x * 16.0);
        float ndv = clamp(abs(dot(normalize(vViewNormal), normalize(vViewDir))), 0.0, 1.0);

        float plasmaEnvelope;
        float coreMask;
        if (uMode > 0.5) {
          // Mode 1: Crossed axial plasma ribbon (crisp Mach shock-diamond beads along centerline!)
          float taper = max(0.12, 1.0 - axial * 0.88);
          float radial = abs(vUv.x * 2.0 - 1.0) / taper;
          if (radial > 1.0) discard;
          float radSoft = pow(1.0 - radial, 2.4);
          float radCore = exp(-radial * radial * 9.5);
          float viewFade = smoothstep(0.08, 0.42, ndv);
          plasmaEnvelope = radSoft * viewFade * 0.62;
          coreMask = radCore * (0.40 + 0.60 * viewFade);
        } else {
          // Mode 0: Translucent outer plasma sheath cone (fiery amber-orange rim framing ionized blue core)
          float viewSoft = mix(0.24, 1.0, smoothstep(0.04, 0.60, ndv));
          plasmaEnvelope = pow(viewSoft, 1.55) * 0.58;
          coreMask = pow(viewSoft, 2.6) * 0.55;
        }

        // Sharp, distinct supersonic Mach shock diamonds (6 crisp pulsating plasma nodes streaking aft!)
        float acousticJitter = 0.93 + 0.07 * sin(t * 1.9 + axial * 22.0);
        float shockWave = pow(max(sin(axial * 38.0 - t * 0.78), 0.0), 8.5);
        float diamonds = shockWave * coreMask * smoothstep(0.92, 0.04, axial);
        float continuousCore = coreMask * smoothstep(0.84, 0.02, axial);
        float throatGlow = exp(-axial * 14.0) * coreMask;

        // Authentic AL-31FP spectral color separation calibrated for AgX Filmic (ZERO milky peach wash!):
        // Vivid electric sapphire-violet outer plasma sheath -> incandescent cyan-white throat -> blazing gold-white Mach diamonds!
        vec3 outerFlame = mix(vec3(0.18, 0.46, 2.35), vec3(0.44, 0.16, 2.05), smoothstep(0.08, 0.80, axial));
        vec3 ionizedBlue = mix(vec3(0.16, 0.62, 2.55), vec3(0.56, 0.28, 2.25), smoothstep(0.0, 0.62, axial));
        vec3 col = mix(outerFlame, ionizedBlue, clamp(continuousCore * 0.85 * (1.0 - axial * 0.30), 0.0, 1.0));
        col += vec3(0.85, 0.94, 1.35) * throatGlow * 1.95;
        col += mix(vec3(2.85, 1.42, 0.22), vec3(2.60, 2.35, 1.95), smoothstep(0.25, 0.85, shockWave)) * diamonds * 1.65;

        float axialFade = smoothstep(1.0, 0.12, axial) * smoothstep(0.0, 0.035, axial);
        float alpha = axialFade * flicker * acousticJitter * powerCurve * clamp(plasmaEnvelope * 0.32 + continuousCore * 0.36 + diamonds * 0.92 + throatGlow * 0.54, 0.0, 0.88);
        if (alpha < 0.01) discard;

        gl_FragColor = vec4(col * (0.95 + powerCurve * 0.65), alpha);
      }
    `,
  });
}

/**
 * 6. War Thunder Expanding Spherical Blast Shockwave Bubble Shader (Ref 3 Signature!)
 * Renders a razor-crisp translucent Fresnel condensation/pressure shock shell expanding rapidly on kills.
 */
export function createShockwaveMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uProgress: { value: 0 }, // 0 -> 1 over shockwave lifetime
      uColor: { value: new THREE.Color(0xd8eeff) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalDir;
      varying vec3 vViewDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalDir = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      uniform vec3 uColor;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;

      void main() {
        float ndv = abs(dot(normalize(vNormalDir), normalize(vViewDir)));
        // Gossamer War Thunder Ref 3 refractive supersonic condensation bubble:
        // Softly feathered outer silhouette dissolves cleanly into sky — ZERO hard 2px vector circle!
        float outerFeather = smoothstep(0.0, 0.24, ndv);
        float softBand = pow(1.0 - ndv, 2.35) * outerFeather;
        float glassGlow = exp(-pow((ndv - 0.24) * 5.2, 2.0)) * 0.42;
        float domeMist = pow(1.0 - ndv, 1.45) * outerFeather * 0.14;
        float fade = (1.0 - smoothstep(0.32, 1.0, uProgress)) * smoothstep(0.0, 0.03, uProgress);

        vec3 warmHint = vec3(1.0, 0.88, 0.78);
        vec3 glassBlue = mix(uColor, vec3(0.86, 0.93, 1.0), 0.65);
        vec3 col = mix(warmHint, glassBlue, smoothstep(0.0, 0.30, uProgress) * 0.65 + (1.0 - ndv) * 0.35);
        float alpha = clamp((softBand * 0.46 + glassGlow + domeMist) * fade, 0.0, 0.38);
        if (alpha < 0.006) discard;
        gl_FragColor = vec4(col * 0.96, alpha);
      }
    `,
  });
}

/**
 * 7. War Thunder Volumetric Turbulent Fireball Shader (Ref 3 Signature!)
 * Full per-pixel 3D fBm cauliflower pockets calibrated specifically for AgX Filmic so fire stays
 * SEARING FIERY ORANGE-GOLD framed by deep PITCH-BLACK CHARRED SOOT (NEVER flat pastel cream!)
 * Writes TRUE hardware depth (depthWrite: true) so distant volumetric clouds NEVER wash it out!
 */
export function createFireballMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: false,
    depthWrite: true,
    side: THREE.FrontSide,
    uniforms: {
      uProgress: { value: 0 },
      uTime: { value: 0 },
      uSeed: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uProgress;
      uniform float uTime;
      uniform float uSeed;
      varying vec3 vSamplePos;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;
      varying float vNoise;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      void main() {
        vec3 p = position * 2.5 + vec3(uSeed * 5.0, -uTime * 1.8, uSeed * 3.1);
        float n1 = noise3(p);
        float n2 = noise3(p * 2.4 + 4.3);
        float n = n1 * 0.62 + n2 * 0.38;
        vNoise = n;
        vSamplePos = position * 3.1 + vec3(uSeed * 7.3, -uTime * 1.4, uSeed * 4.7);
        float disp = (n - 0.32) * (0.56 + uProgress * 0.64);
        vec3 displaced = position + normal * disp;
        vec4 wp = modelMatrix * vec4(displaced, 1.0);
        vNormalDir = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uProgress;
      varying vec3 vSamplePos;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;
      varying float vNoise;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      void main() {
        float ndv = max(dot(normalize(vNormalDir), normalize(vViewDir)), 0.0);
        float fade = (1.0 - smoothstep(0.66, 1.0, uProgress)) * smoothstep(0.0, 0.015, uProgress);

        // Full pixel-resolution 3-octave chunky boiling cauliflower billows (Ref 3 fiery orange-gold + pitch-black soot!)
        float f1 = noise3(vSamplePos * 0.88);
        float f2 = noise3(vSamplePos * 1.95 + vec3(3.7, -2.1, 1.9));
        float f3 = noise3(vSamplePos * 4.40 - vec3(1.4, 4.3, -2.8));
        float fbm = f1 * 0.54 + f2 * 0.30 + f3 * 0.16;

        // Jagged boiling cauliflower silhouette cutout (writes true depth -> ZERO cloud wash-out!)
        float edgeMask = smoothstep(0.05, 0.34, ndv + fbm * 0.42 + f3 * 0.12) * fade;
        if (edgeMask < 0.28) discard;

        // Chunky volumetric War Thunder Ref 3 blackbody temperature calibrated specifically for AgX:
        // Deep fiery crimson-orange & molten amber billows (~58%) carved by jet-black carbon soot pockets (~42%) — ZERO pale cream wash!
        float coolAge = 1.0 - uProgress * 0.62;
        float heatField = clamp((fbm * 1.18 + ndv * 0.36 - 0.36) * 1.32 * coolAge, 0.0, 1.0);
        float sootPocket = smoothstep(0.42, 0.70, (1.0 - f1) * 0.58 + (1.0 - f2) * 0.26 + (1.0 - ndv) * 0.44);

        vec3 pitchSoot    = vec3(0.005, 0.004, 0.006);
        vec3 crimsonEmber = vec3(2.35, 0.11, 0.002);
        vec3 moltenOrange = vec3(3.60, 0.46, 0.006);
        vec3 blazingGold  = vec3(4.55, 1.35, 0.030);
        vec3 hotPocket    = vec3(5.80, 2.55, 0.18);

        vec3 fireCol = mix(crimsonEmber, moltenOrange, smoothstep(0.22, 0.56, heatField));
        fireCol = mix(fireCol, blazingGold, smoothstep(0.56, 0.84, heatField));
        fireCol = mix(fireCol, hotPocket, smoothstep(0.86, 0.99, heatField));

        // Razor-crisp pitch-black carbon smoke billows carving outer crevices (matches Ref 3 dramatic contrast!)
        float fireMask = smoothstep(0.16, 0.48, heatField - sootPocket * 0.62);
        vec3 col = mix(pitchSoot, fireCol, fireMask);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * 8. Photorealistic Volumetric Prandtl-Glauert Transonic Condensation Shock Collar Shader (Mach 0.94 - 1.09)
 * Compact wing-hugging 3D shock bell with crisp sunlit snow-white outer shock rim,
 * rich cool steel-blue aerodynamic shadow inside the rear cavity facing the chase camera, and sharp radial wisps!
 */
export function createVaporConeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uSunColor: { value: new THREE.Color(0xfff7e6) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vLocalPos = position;
        float ang = atan(position.y, position.x);
        float along = clamp(1.0 - uv.y, 0.0, 1.0);
        // Subtle crisp conical shock-wave flutter along trailing rim (never balloons into a giant umbrella!)
        float billow = sin(ang * 9.0 + uTime * 20.0) * 0.10 + cos(ang * 17.0 - uTime * 28.0) * 0.06;
        vec3 radial = normalize(vec3(position.x, position.y, 0.0001));
        vec3 displaced = position + radial * (billow * smoothstep(0.30, 0.95, along));
        vec4 wp = modelMatrix * vec4(displaced, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uOpacity;
      uniform float uTime;
      uniform vec3 uSunColor;
      varying vec2 vUv;
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      float hash31(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), f.x),
              mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
              mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      float fbm3(vec3 p) {
        float s = 0.0;
        float a = 0.55;
        for (int i = 0; i < 4; i++) {
          s += a * noise3(p);
          p = p * 2.08 + vec3(1.7, -2.3, 3.1);
          a *= 0.48;
        }
        return s;
      }

      void main() {
        float ang = atan(vLocalPos.y, vLocalPos.x);
        // Axial progress along cone: 0.0 at forward narrow fuselage collar (-Z) -> 1.0 at wide rear rim (+Z)
        float along = clamp(1.0 - vUv.y, 0.0, 1.0);
        vec3 seamFreeP = vec3(cos(ang) * 5.0, sin(ang) * 5.0, along * 5.8 - uTime * 16.0);
        float billowN = fbm3(seamFreeP);
        float radialStreak = fbm3(vec3(cos(ang) * 14.0, sin(ang) * 14.0, along * 1.6 - uTime * 24.0));
        float turb = billowN * 0.52 + radialStreak * 0.48;

        // Crisp tight leading shock jump + razor-defined flared conical collar + frayed trailing edge
        float leadingEdge = smoothstep(0.05, 0.16, along);
        float rearCut = 1.0 - smoothstep(0.62 + turb * 0.30, 0.98, along);
        float outerShockRim = exp(-pow((along - 0.68) * 6.5, 2.0)) * (0.72 + 0.55 * radialStreak);
        float wispCarve = smoothstep(0.24, 0.72, turb);

        float density = (leadingEdge * rearCut * (0.58 + 0.72 * wispCarve) + outerShockRim * 0.78);
        float alpha = clamp(density * uOpacity * 0.94, 0.0, 0.92);
        if (alpha < 0.02) discard;

        // Sculptural 3D aerodynamic lighting: deep cool steel-blue shadowed inner rear funnel facing chase camera
        // vs. blazing snow-white sunlit outer shock lip so the elliptical shock collar pops crisply even over white clouds!
        vec3 wn = normalize(vWorldNormal);
        float frontFacing = gl_FrontFacing ? 1.0 : 0.0;
        float sunWrap = clamp(dot(wn, normalize(vec3(0.56, 0.44, -0.70))) * 0.55 + 0.50, 0.0, 1.0);
        float rimLit = smoothstep(0.42, 0.84, along) * (0.35 + 0.65 * sunWrap);
        vec3 cavityShadowCol = vec3(0.22, 0.36, 0.56);
        vec3 outerMidCol = vec3(0.58, 0.71, 0.86);
        vec3 sunlitRimCol = mix(vec3(1.0, 1.0, 1.02), uSunColor, 0.12) * 1.34;
        vec3 mistCol = mix(cavityShadowCol, outerMidCol, clamp(frontFacing * 0.68 + rimLit * 0.52 + billowN * 0.24, 0.0, 1.0));
        mistCol = mix(mistCol, sunlitRimCol, smoothstep(0.42, 0.86, rimLit + outerShockRim * 0.58 + frontFacing * 0.26));
        gl_FragColor = vec4(mistCol, alpha);
      }
    `,
  });
}

/**
 * 9. Subtle Post-Processing Vignette Pass Shader (GPU path)
 */
export const VignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    uOffset: { value: 1.08 },
    uDarkness: { value: 0.42 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uOffset;
    uniform float uDarkness;
    varying vec2 vUv;
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec2 uv = (vUv - 0.5) * uOffset;
      float vig = clamp(1.0 - dot(uv, uv) * uDarkness, 0.45, 1.0);
      gl_FragColor = vec4(tex.rgb * vig, tex.a);
    }
  `,
};

/**
 * 10. GTA 6 / RAGE 9 Architectural Skyscraper Shader:
 *   - World-Space Tri-Planar Facades (Modern Blue-Steel Glass, Dark Obsidian, Art Deco Limestone, Pre-War Brick)
 *   - True 3D Parallax Interior Mapping inside the Player's Streaming Bubble (`uBubbleRadius`)
 *   - Dynamic Lit Office & Penthouse Windows, Fresnel Sunset/Sky Curtain-Wall Reflections,
 *     Weathered Rooftop Parapets/HVAC, and Animated Avenue Streetlight + Traffic Glow
 *   - Automatically switches to ultra-cheap far-field shading outside the player's bubble for 60 FPS mobile!
 */
export function createGtaCityBuildingShaderMaterial(
  palette: AtmospherePalette,
  bubbleRadius = 1650,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: palette.sunDir.clone() },
      uSunColor: { value: palette.sunColor.clone() },
      uHemiSky: { value: palette.hemiSky.clone() },
      uHemiGround: { value: palette.hemiGround.clone() },
      uSkyColor: { value: palette.midSky.clone() },
      uHorizonColor: { value: palette.horizon.clone() },
      uFogColor: { value: palette.fog.clone() },
      uFogDensity: { value: palette.fogDensity },
      uCityIntensity: { value: palette.cityIntensity },
      uPlayerPos: { value: new THREE.Vector3(0, 500, 2400) },
      uWorldOrigin: { value: new THREE.Vector3() },
      uBubbleRadius: { value: bubbleRadius },
    },
    vertexShader: /* glsl */ `
      varying vec3 vRenderPos;
      varying vec3 vWorldNormal;
      void main() {
        vec4 localPos = vec4(position, 1.0);
        vec3 localNorm = normal;
        #ifdef USE_INSTANCING
          localPos = instanceMatrix * localPos;
          localNorm = mat3(instanceMatrix) * localNorm;
        #endif
        vec4 wp = modelMatrix * localPos;
        vRenderPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * localNorm);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uHemiSky;
      uniform vec3 uHemiGround;
      uniform vec3 uSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uCityIntensity;
      uniform vec3 uPlayerPos;
      uniform vec3 uWorldOrigin;
      uniform float uBubbleRadius;

      varying vec3 vRenderPos;
      varying vec3 vWorldNormal;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float cityNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec3 vWorldPos = vRenderPos + uWorldOrigin;
        vec3 N = normalize(gl_FrontFacing ? vWorldNormal : -vWorldNormal);
        vec3 V = normalize(cameraPosition - vRenderPos);
        vec3 L = normalize(uSunDir);
        float camDist = length(cameraPosition - vRenderPos);
        float playerDist = length(uPlayerPos - vWorldPos);

        // GTA 6 Streaming Bubble Factor (1.0 inside player bubble -> 0.0 outside)
        float bubbleFactor = 1.0 - smoothstep(uBubbleRadius * 0.55, uBubbleRadius * 1.10, playerDist);
        // Analytical mip-level distance fade: keeps architectural floor ribbons & curtain walls crisp out to 3.8 km!
        float microDetail = 1.0 - smoothstep(1100.0, 3600.0, camDist);
        float midDetail = 1.0 - smoothstep(2200.0, 6200.0, camDist);

        // Organic city-block architectural identity (58m block footprint gives distinct neighboring tower facades!)
        vec2 manhattanBlock = vec2(vWorldPos.x / 58.0, vWorldPos.z / 52.0);
        vec2 blockId = floor(manhattanBlock);
        float bSeed = hash21(blockId);
        float bSeed2 = hash21(blockId + vec2(19.7, 43.1));

        // 4 Photorealistic Architectural Materials (sapphire glass, bronze curtain wall, bright limestone, warm masonry)
        vec3 wallBase;
        vec3 glassTint;
        float glassRatio;
        float wallSpecPow;
        float wallReflect;
        if (bSeed < 0.36) {
          // Modern Architectural Steel & Sapphire Curtain Wall (Waterfront Corporate Towers)
          wallBase = vec3(0.30, 0.33, 0.38);
          glassTint = vec3(0.08, 0.14, 0.22);
          glassRatio = 0.74;
          wallSpecPow = 104.0;
          wallReflect = 0.72;
        } else if (bSeed < 0.62) {
          // Sleek Smoked Bronze & Anodized Aluminum High-Rise
          wallBase = vec3(0.24, 0.22, 0.21);
          glassTint = vec3(0.07, 0.10, 0.15);
          glassRatio = 0.68;
          wallSpecPow = 110.0;
          wallReflect = 0.68;
        } else if (bSeed < 0.84) {
          // Bright Architectural Limestone & Precast Concrete (crisp daylight contrast!)
          wallBase = mix(vec3(0.56, 0.52, 0.46), vec3(0.42, 0.41, 0.39), bSeed2);
          glassTint = vec3(0.08, 0.12, 0.18);
          glassRatio = 0.48;
          wallSpecPow = 54.0;
          wallReflect = 0.38;
        } else {
          // Warm Brick, Terracotta & Coastal Sandstone
          wallBase = mix(vec3(0.45, 0.29, 0.22), vec3(0.36, 0.30, 0.26), bSeed2);
          glassTint = vec3(0.07, 0.10, 0.15);
          glassRatio = 0.46;
          wallSpecPow = 46.0;
          wallReflect = 0.34;
        }

        // Smooth vertical-wall vs rooftop vs ground-street classification (zero diagonal shards on low-rise roofs!)
        float upDot = abs(N.y);
        float isWall = 1.0 - smoothstep(0.42, 0.70, upDot);
        float isStreet = (1.0 - smoothstep(10.5, 16.5, vWorldPos.y)) * smoothstep(0.78, 0.94, upDot);

        // Dominant horizontal facade axis (World-Space Tri-Planar — zero stretched UVs)
        float useX = step(abs(N.x), abs(N.z));
        float horizCoord = mix(vWorldPos.z, vWorldPos.x, useX);
        float floorH = mix(4.6, 5.4, bSeed2);
        float bayW = mix(3.8, 4.8, fract(bSeed * 13.7));

        vec2 cellCoord = vec2(horizCoord / bayW, max(0.0, vWorldPos.y - 6.0) / floorH);
        vec2 cellId = floor(cellCoord);
        vec2 cellUv = fract(cellCoord);

        // Crisp anti-aliased floor spandrel bands & vertical mullions readable from 3 km!
        float aa = mix(0.14, 0.035, microDetail);
        float spandrel = mix(0.34, 0.24, glassRatio);
        float mullion = mix(0.18, 0.10, glassRatio);
        float mechFloor = step(0.93, fract(cellId.y / 14.0 + bSeed));

        float winY = smoothstep(spandrel - aa, spandrel + aa, cellUv.y)
                   * (1.0 - smoothstep(0.90 - aa, 0.90 + aa, cellUv.y));
        float winX = smoothstep(mullion - aa, mullion + aa, cellUv.x)
                   * (1.0 - smoothstep(1.0 - mullion - aa, 1.0 - mullion + aa, cellUv.x));
        float windowMask = winY * mix(glassRatio * 0.88, winX, microDetail);
        float isWindow = windowMask * isWall * (1.0 - mechFloor) * (1.0 - isStreet * 0.85);

        // Realistic clustered office-suite illumination: 55% dark unlit obsidian glass + warm amber/gold office strips!
        float suiteBand = hash21(vec2(floor(cellId.x * 0.14) + blockId.x * 5.0, cellId.y + blockId.y * 9.0));
        float floorOcc = hash21(vec2(blockId.x * 13.0 + blockId.y * 7.0, floor(cellId.y * 0.38)));
        float roomHash = hash31(vec3(cellId.x, cellId.y, bSeed * 64.0));
        float macroLit = smoothstep(0.60, 0.84, suiteBand * 0.56 + floorOcc * 0.44);
        float microLit = smoothstep(0.56, 0.80, suiteBand * 0.52 + floorOcc * 0.26 + roomHash * 0.22);
        // Smoothly transition from individual lit rooms inside bubble -> calm architectural floor ribbons afar!
        float windowLit = mix(macroLit * 0.72, microLit, microDetail) * isWindow;

        // Subtle warm ground-floor lobby strip
        float lobbyBand = smoothstep(12.0, 15.0, vWorldPos.y) * (1.0 - smoothstep(20.0, 25.0, vWorldPos.y));
        windowLit = clamp(windowLit + lobbyBand * isWindow * 0.44, 0.0, 1.0);

        // Authentic photographic NYC night Kelvin palette: rich tungsten gold, warm amber, and sparing warm-white suites!
        vec3 roomGold = vec3(1.0, 0.74, 0.34);
        vec3 roomWarmWhite = vec3(1.0, 0.90, 0.74);
        vec3 roomAmber = vec3(1.0, 0.54, 0.20);
        vec3 roomColor = mix(
          roomGold,
          roomHash < 0.58 ? roomAmber : roomWarmWhite,
          smoothstep(0.42, 0.80, suiteBand)
        );

        // === GTA 6 PARALLAX INTERIOR MAPPING (Active strictly inside Player Streaming Bubble!) ===
        vec3 interiorCol = roomColor * (0.55 + 0.45 * cellUv.y) * windowLit;
        if (bubbleFactor > 0.05 && microDetail > 0.08 && isWindow > 0.15) {
          vec2 wUv = clamp(vec2(
            (cellUv.x - mullion) / max(0.08, 1.0 - 2.0 * mullion),
            (cellUv.y - spandrel) / max(0.08, 0.90 - spandrel)
          ), 0.0, 1.0) * 2.0 - 1.0;

          vec3 T = mix(vec3(0.0, 0.0, N.x >= 0.0 ? 1.0 : -1.0), vec3(N.z >= 0.0 ? 1.0 : -1.0, 0.0, 0.0), useX);
          vec3 B = vec3(0.0, 1.0, 0.0);
          vec3 rd = vec3(dot(-V, T), dot(-V, B), -max(0.22, abs(dot(V, N))));
          vec3 ro = vec3(wUv.x, wUv.y, 1.0);

          vec3 invRd = 1.0 / (rd + vec3(0.0001));
          vec3 tMax = (sign(rd) - ro) * invRd;
          tMax.z = (-0.55 - ro.z) * invRd.z;
          float tHit = min(min(tMax.x, tMax.y), tMax.z);
          vec3 hitPos = ro + rd * tHit;

          float isCeil = step(0.90, hitPos.y);
          float isFloor = step(hitPos.y, -0.90);
          float isBack = step(hitPos.z, -0.46);
          float ceilFixture = isCeil * smoothstep(0.65, 0.22, abs(hitPos.x)) * smoothstep(0.48, 0.06, abs(hitPos.z - 0.2));
          float deskBand = isBack * step(-0.9, hitPos.y) * step(hitPos.y, -0.22) * step(0.35, fract(hitPos.x * 2.0 + roomHash));
          float depthShade = clamp(0.45 + 0.55 * ((hitPos.z + 0.55) / 1.55), 0.34, 1.0);

          vec3 parallaxRoom = roomColor * (0.46 + 0.42 * isBack + 0.95 * ceilFixture - 0.28 * isFloor - 0.20 * deskBand) * depthShade;
          vec3 darkOffice = vec3(0.05, 0.07, 0.10) * (0.65 + 0.35 * isBack + 0.25 * isCeil);
          vec3 finalInterior = mix(darkOffice, parallaxRoom, windowLit);
          interiorCol = mix(interiorCol, finalInterior, bubbleFactor * microDetail);
        }

        // === ROOFTOP & REALISTIC NYC STREET-LEVEL ASPHALT + PARK CANOPY ===
        vec2 roofCell = floor(vWorldPos.xz * 0.09);
        float roofNoise = hash21(roofCell);
        vec3 roofCol = mix(vec3(0.13, 0.14, 0.17), vec3(0.22, 0.23, 0.25), roofNoise);
        float hvacPad = step(0.78, hash21(floor(vWorldPos.xz * 0.20))) * bubbleFactor * microDetail;
        roofCol = mix(roofCol, vec3(0.28, 0.30, 0.34), hvacPad * 0.5);

        // Dark weathered Manhattan asphalt + subtle sidewalk concrete + deep park greenery (Battery & Central Park)
        float aveStripe = smoothstep(0.86, 0.94, abs(fract(vWorldPos.x / 92.0) * 2.0 - 1.0))
                        + smoothstep(0.88, 0.96, abs(fract(vWorldPos.z / 58.0) * 2.0 - 1.0));
        vec3 asphalt = mix(vec3(0.065, 0.072, 0.085), vec3(0.11, 0.115, 0.13), roofNoise);
        vec3 sidewalk = vec3(0.16, 0.165, 0.175);
        vec3 streetCol = mix(sidewalk, asphalt, clamp(aveStripe, 0.0, 1.0));
        // Subtle lush dark park foliage in Battery Park (z > 1060) & Central Park (z < -1500, |x| < 320)
        float isPark = max(
          smoothstep(1060.0, 1180.0, vWorldPos.z) * (1.0 - smoothstep(220.0, 380.0, abs(vWorldPos.x - 200.0))),
          smoothstep(-1520.0, -1620.0, vWorldPos.z) * (1.0 - smoothstep(260.0, 340.0, abs(vWorldPos.x)))
        );
        streetCol = mix(streetCol, mix(vec3(0.06, 0.11, 0.06), vec3(0.10, 0.16, 0.08), roofNoise), isPark * 0.82);

        vec3 surfaceAlbedo = mix(roofCol, wallBase, isWall);
        surfaceAlbedo = mix(surfaceAlbedo, streetCol, isStreet);
        surfaceAlbedo = mix(surfaceAlbedo, surfaceAlbedo * 0.56, mechFloor * isWall);
        surfaceAlbedo = mix(surfaceAlbedo, glassTint, isWindow * 0.88);

        // === HIGH-CONTRAST 3D ARCHITECTURAL LIGHTING + REAL-TIME CLOUD SHADOWS ===
        float sunSin = max(0.14, L.y);
        vec2 cldPos = vWorldPos.xz + L.xz * ((1150.0 - vWorldPos.y) / sunSin) + vec2(uTime * 9.0, uTime * 4.5);
        float cldCov = smoothstep(0.46, 0.80, cityNoise(cldPos * 0.00022 + vec2(2.3, -1.7)) * 0.68 + cityNoise(cldPos * 0.00058 + vec2(-4.1, 6.2)) * 0.32);
        float cloudShadow = 1.0 - cldCov * 0.52;

        float ndl = max(dot(N, L), 0.0);
        float bldNight = smoothstep(0.95, 1.55, uCityIntensity);
        vec3 hemi = mix(uHemiGround * 0.78, uHemiSky * 1.04, clamp(N.y * 0.5 + 0.5, 0.0, 1.0)) * mix(1.0, 0.42, bldNight);
        float canyonAO = smoothstep(2.0, 72.0, vWorldPos.y) * 0.36 + 0.64;
        vec3 litCol = surfaceAlbedo * (hemi * 0.72 + uSunColor * ndl * mix(1.92, 0.42, bldNight) * cloudShadow) * canyonAO;

        // Crisp Fresnel sky/sunset reflections & warm sun specular glints off glass curtain walls
        vec3 H = normalize(L + V);
        float ndv = max(dot(N, V), 0.0);
        float fresnel = pow(1.0 - ndv, 2.8);
        vec3 skyRefl = mix(uSkyColor * 0.88, uHorizonColor * 1.22, smoothstep(0.0, 0.72, fresnel)) * mix(1.0, 0.36, bldNight);
        float spec = pow(max(dot(N, H), 0.0), wallSpecPow) * (isWindow * 1.68 + 0.14) * cloudShadow * mix(1.0, 0.28, bldNight);
        litCol = mix(litCol, skyRefl, isWindow * (0.22 + fresnel * wallReflect * 0.64));
        litCol += uSunColor * spec * (0.48 + 0.52 * isWindow);
        // Warm sunset rim bounce along upper skyscraper crowns
        float crownBounce = smoothstep(65.0, 260.0, vWorldPos.y) * fresnel * 0.24 * (1.0 - bldNight * 0.72);
        litCol += uHorizonColor * crownBounce;

        // === BALANCED PHOTOGRAPHIC WINDOW GLOW (Rich amber/gold at Dawn/Dusk/Twilight/Night!) ===
        float duskNightGain = smoothstep(0.0, 0.50, uCityIntensity) * (0.55 + uCityIntensity * 0.68);
        litCol += interiorCol * (0.04 + duskNightGain * (0.68 + 0.36 * midDetail));

        // Subtle warm sodium streetlamp pools + moving traffic points ONLY inside real avenues
        if (uCityIntensity > 0.18 && isStreet > 0.15) {
          float lampCell = hash21(floor(vWorldPos.xz * 0.065));
          float lampDot = smoothstep(0.86, 0.98, lampCell) * isStreet * midDetail;
          float carMove = smoothstep(0.88, 0.99, sin(vWorldPos.z * 0.24 + uTime * 4.2 + floor(vWorldPos.x * 0.065) * 7.0));
          vec3 lampGlow = vec3(1.0, 0.72, 0.34) * lampDot * 0.65 * uCityIntensity;
          vec3 carGlow = mix(vec3(1.0, 0.92, 0.78), vec3(1.0, 0.24, 0.18), step(0.5, lampCell))
                       * lampDot * carMove * 0.90 * uCityIntensity * bubbleFactor;
          litCol += lampGlow + carGlow;
        }

        // Seamless Rayleigh aerial perspective haze matching sky & ocean horizon
        float fogAmt = 1.0 - exp(-pow(camDist * uFogDensity * 1.08, 1.42));
        vec3 targetHaze = mix(uFogColor, uHorizonColor * mix(1.04, 0.85, bldNight), smoothstep(5000.0, 18000.0, camDist));
        litCol = mix(litCol, targetHaze, clamp(fogAmt, 0.0, 0.94));

        gl_FragColor = vec4(litCol, 1.0);
      }
    `,
  });
}

/**
 * 11. GTA 6 / RAGE 9 Distant Macro Horizon Skyline Impostor Ring Shader (1 Draw Call, ~64 Tris):
 * Renders outer-borough skylines (Jersey City, Brooklyn, Queens) beyond the streaming bubble
 * as a crisp silhouetted panorama with atmospheric haze and dusk/night city lights.
 */
export function createSkylineImpostorMaterial(
  palette: AtmospherePalette,
  albedoMap: THREE.Texture,
  emissiveMap: THREE.Texture,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    uniforms: {
      uAlbedoMap: { value: albedoMap },
      uEmissiveMap: { value: emissiveMap },
      uSunDir: { value: palette.sunDir.clone() },
      uFogColor: { value: palette.fog.clone() },
      uHorizonColor: { value: palette.horizon.clone() },
      uCityIntensity: { value: palette.cityIntensity },
    },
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
      uniform sampler2D uAlbedoMap;
      uniform sampler2D uEmissiveMap;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform vec3 uHorizonColor;
      uniform float uCityIntensity;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        vec4 base = texture2D(uAlbedoMap, vUv);
        if (base.a < 0.05) discard;
        vec3 em = texture2D(uEmissiveMap, vUv).rgb;

        vec3 dir = normalize(vWorldPos - cameraPosition);
        float sunGlow = pow(max(dot(dir, normalize(uSunDir)), 0.0), 4.0);

        // Distant silhouette tinted cleanly by atmospheric aerial perspective haze
        vec3 silhouette = mix(base.rgb * 0.85, uFogColor, 0.58);
        silhouette = mix(silhouette, uHorizonColor * 1.08, sunGlow * 0.42);

        // Subtle distant outer-borough city lights at dusk/twilight/night (blends naturally into horizon mist)
        vec3 col = silhouette + em * (0.06 + uCityIntensity * 0.38);

        // Soft fade at very bottom waterline so it fuses seamlessly into the ocean
        float waterFade = smoothstep(0.0, 0.07, vUv.y);
        gl_FragColor = vec4(col, base.a * waterFade * 0.92);
      }
    `,
  });
}

/**
 * 12. Continuous Physics-Driven Volumetric LEX Strake & Wingtip Condensation Vortex Ribbon Shader
 * Driven by real AoA (>9.5 deg), dynamic pressure q, and tropospheric humidity exp(-alt/5200m).
 * Renders helical swirling vapor mist with soft Fresnel edges and sun forward scattering (zero hard cone edges!).
 */
export function createLexVortexMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uSwirlSpeed: { value: 1.0 },
      uSunColor: { value: new THREE.Color(0xfff1dc) },
      uSideSign: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uSwirlSpeed;
      uniform vec3 uSunColor;
      uniform float uSideSign;
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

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

      void main() {
        if (uOpacity < 0.008) discard;
        // vUv.y = 0 at LERX leading edge -> 1.0 trailing aft over wing
        float along = clamp(vUv.y, 0.0, 1.0);

        // Soft volumetric tube core (high opacity along centerline, visible even from aft chase grazing angles!)
        float ndv = clamp(abs(dot(normalize(vViewNormal), normalize(vViewDir))), 0.0, 1.0);
        float volCore = pow(smoothstep(0.02, 0.70, ndv), 0.95) * (0.45 + 0.55 * ndv);

        // Helical swirling aerodynamic vortex wisps advecting rapidly aft along fuselage airflow
        float flowT = uTime * (11.0 + uSwirlSpeed * 9.0);
        float twistAngle = vUv.x * 6.283185 + along * 8.5 * uSideSign - flowT * 0.42 * uSideSign;
        vec2 helicalUv = vec2(cos(twistAngle) * 1.35 + sin(twistAngle) * 0.85, along * 5.2 - flowT * 0.35);
        float n1 = vnoise(helicalUv * 1.9);
        float n2 = vnoise(helicalUv * 4.1 + vec2(2.7, -flowT * 0.25));
        float wisp = smoothstep(0.22, 0.86, n1 * 0.62 + n2 * 0.38);

        // Smooth leading-edge condensation onset & turbulent aft dissipation
        float axialEnv = smoothstep(0.0, 0.12, along) * (1.0 - smoothstep(0.50, 1.0, along));
        float alpha = uOpacity * volCore * axialEnv * (0.48 + 0.52 * wisp);
        if (alpha < 0.008) discard;

        vec3 vaporCol = mix(vec3(0.86, 0.92, 0.98), uSunColor * 0.48 + vec3(0.64), 0.54);
        gl_FragColor = vec4(vaporCol, clamp(alpha, 0.0, 0.72));
      }
    `,
  });
}


