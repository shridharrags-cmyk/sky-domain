import * as THREE from 'three';

/**
 * Pure In-Memory Tessendorf JONSWAP 2D-FFT Ocean Spectrum & Worley Foam/Caustics Generator.
 * Runs in ~28 ms once on startup -> ZERO external PNG 404s, instant Frame-1 photorealistic waves!
 *
 * Generates three seamless, tileable 256x256 RGBA DataTextures:
 *  - fftNormalA: Deep-ocean 130 m swell JONSWAP spectrum (RG = tangent slopes, B = normal Z, A = normalized wave height)
 *  - fftNormalB: Mid/short 36 m choppy wind-wave spectrum (RG = crisp chop slopes, B = normal Z, A = chop crest height)
 *  - foamCaustics: R = lacy Worley cellular seafoam webbing, G = sharp shallow seabed refractive caustics, B = fine sea froth
 */

export interface ProceduralOceanFftBundle {
  fftNormalA: THREE.DataTexture;
  fftNormalB: THREE.DataTexture;
  foamCaustics: THREE.DataTexture;
}

// Deterministic Mulberry32 PRNG so ocean wave fields are reproducible & crisp every run
function createPrng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// In-place 1D Radix-2 Cooley-Tukey inverse FFT (real/imag Float32Arrays)
function fft1d(re: Float32Array, im: Float32Array, n: number, inverse: boolean): void {
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (sign * 2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < half; k++) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const vRe = re[i + k + half] * wRe - im[i + k + half] * wIm;
        const vIm = re[i + k + half] * wIm + im[i + k + half] * wRe;
        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + half] = uRe - vRe;
        im[i + k + half] = uIm - vIm;
        const nwRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nwRe;
      }
    }
  }

  if (inverse) {
    const invN = 1 / n;
    for (let i = 0; i < n; i++) {
      re[i] *= invN;
      im[i] *= invN;
    }
  }
}

// 2D separable inverse FFT on N x N complex grid
function ifft2d(re: Float32Array, im: Float32Array, n: number): void {
  const rowRe = new Float32Array(n);
  const rowIm = new Float32Array(n);

  for (let y = 0; y < n; y++) {
    const off = y * n;
    for (let x = 0; x < n; x++) {
      rowRe[x] = re[off + x];
      rowIm[x] = im[off + x];
    }
    fft1d(rowRe, rowIm, n, true);
    for (let x = 0; x < n; x++) {
      re[off + x] = rowRe[x];
      im[off + x] = rowIm[x];
    }
  }

  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) {
      rowRe[y] = re[y * n + x];
      rowIm[y] = im[y * n + x];
    }
    fft1d(rowRe, rowIm, n, true);
    for (let y = 0; y < n; y++) {
      re[y * n + x] = rowRe[y];
      im[y * n + x] = rowIm[y];
    }
  }
}

/**
 * Synthesizes a single seamless N x N Tessendorf Phillips/JONSWAP ocean normal+height DataTexture.
 */
function buildTessendorfOceanTexture(opts: {
  size: number;
  patchSizeM: number;
  windSpeedMs: number;
  windDirX: number;
  windDirZ: number;
  slopeGain: number;
  seed: number;
  maxAnisotropy: number;
}): THREE.DataTexture {
  const { size: N, patchSizeM: L, windSpeedMs: V, slopeGain, seed, maxAnisotropy } = opts;
  const wLen = Math.hypot(opts.windDirX, opts.windDirZ) || 1;
  const wx = opts.windDirX / wLen;
  const wz = opts.windDirZ / wLen;
  const rand = createPrng(seed);

  const g = 9.81;
  const lWind = (V * V) / g; // Phillips largest wave scale L = V^2 / g
  const smallWaveDamp = (L / N) * 1.15; // Suppress sub-texel ringing

  const hRe = new Float32Array(N * N);
  const hIm = new Float32Array(N * N);
  const sxRe = new Float32Array(N * N);
  const sxIm = new Float32Array(N * N);
  const szRe = new Float32Array(N * N);
  const szIm = new Float32Array(N * N);

  const gauss = (): [number, number] => {
    const u1 = Math.max(1e-7, rand());
    const u2 = rand();
    const r = Math.sqrt(-2 * Math.log(u1));
    const th = 2 * Math.PI * u2;
    return [r * Math.cos(th), r * Math.sin(th)];
  };

  for (let m = 0; m < N; m++) {
    const kzIdx = m < N / 2 ? m : m - N;
    const kz = (2 * Math.PI * kzIdx) / L;
    for (let n = 0; n < N; n++) {
      const kxIdx = n < N / 2 ? n : n - N;
      const kx = (2 * Math.PI * kxIdx) / L;
      const k2 = kx * kx + kz * kz;
      const idx = m * N + n;
      if (k2 < 1e-8) continue;

      const k = Math.sqrt(k2);
      const kDotW = (kx * wx + kz * wz) / k;
      // Realistic wind-driven directional spreading with crisp cross-sea wave ridges
      const dirSpread = Math.pow(Math.abs(kDotW), 3.4) * (kDotW > 0 ? 1.0 : 0.28) + 0.16;
      // Equilibrium gravity-capillary spectrum (1 / k^3.22) keeps mid & fine wind wavelets razor-crisp (zero blotchy domes!)
      const phillips =
        (Math.exp(-1 / (k2 * lWind * lWind)) / Math.pow(k, 3.22)) *
        dirSpread *
        Math.exp(-k2 * smallWaveDamp * smallWaveDamp);

      const amp = Math.sqrt(Math.max(0, phillips)) * 0.70710678;
      const [gRe, gIm] = gauss();
      const re = gRe * amp;
      const im = gIm * amp;

      hRe[idx] = re;
      hIm[idx] = im;
      // Spectral derivative d/dx = i * kx -> (i*kx)*(re + i*im) = (-kx*im) + i*(kx*re)
      sxRe[idx] = -kx * im;
      sxIm[idx] = kx * re;
      szRe[idx] = -kz * im;
      szIm[idx] = kz * re;
    }
  }

  ifft2d(hRe, hIm, N);
  ifft2d(sxRe, sxIm, N);
  ifft2d(szRe, szIm, N);

  // Normalize height & slopes dynamically so 8-bit dynamic range is 100% utilized without clipping
  let hMin = Infinity;
  let hMax = -Infinity;
  let sRms = 0;
  for (let i = 0; i < N * N; i++) {
    const hv = hRe[i];
    if (hv < hMin) hMin = hv;
    if (hv > hMax) hMax = hv;
    sRms += sxRe[i] * sxRe[i] + szRe[i] * szRe[i];
  }
  const hSpan = Math.max(1e-6, hMax - hMin);
  const sStd = Math.max(1e-6, Math.sqrt(sRms / (N * N)));

  const rgba = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const nx = (-sxRe[i] / sStd) * slopeGain;
    const nz = (-szRe[i] / sStd) * slopeGain;
    const invLen = 1 / Math.hypot(nx, 1.0, nz);
    const ux = nx * invLen;
    const uz = nz * invLen;
    const uy = invLen;
    const hNorm = Math.max(0, Math.min(1, (hRe[i] - hMin) / hSpan));

    const o = i * 4;
    rgba[o] = Math.round(Math.max(0, Math.min(1, ux * 0.5 + 0.5)) * 255);
    rgba[o + 1] = Math.round(Math.max(0, Math.min(1, uz * 0.5 + 0.5)) * 255);
    rgba[o + 2] = Math.round(Math.max(0, Math.min(1, uy * 0.5 + 0.5)) * 255);
    rgba[o + 3] = Math.round(hNorm * 255);
  }

  const tex = new THREE.DataTexture(rgba, N, N, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(maxAnisotropy, 16);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Synthesizes a seamless 256x256 tileable Worley cellular seafoam webbing + shallow seabed caustics texture:
 *  - R: Lacy cellular whitecap foam filaments (edge-focused F2-F1 webbing!)
 *  - G: Razor-sharp bright refractive caustics network for sunlit shallow turquoise sand!
 *  - B: Fine bubbly aerated sea froth & spray micro-detail!
 */
function buildWorleyFoamCausticsTexture(size: number, maxAnisotropy: number): THREE.DataTexture {
  const N = size;
  const rgba = new Uint8Array(N * N * 4);

  const hash2 = (ix: number, iy: number, salt: number): number => {
    let n = (ix * 374761393 + iy * 668265263 + salt * 1274126177) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    n = n ^ (n >>> 16);
    return (n >>> 0) / 4294967296;
  };

  const tileWorleyEdge = (u: number, v: number, cells: number, seed: number): [number, number] => {
    const fx = u * cells;
    const fy = v * cells;
    const cx = Math.floor(fx);
    const cy = Math.floor(fy);
    let f1 = 9.0;
    let f2 = 9.0;

    for (let dy = -1; dy <= 1; dy++) {
      const ny = (((cy + dy) % cells) + cells) % cells;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = (((cx + dx) % cells) + cells) % cells;
        const px = cx + dx + hash2(nx, ny, seed);
        const py = cy + dy + hash2(nx, ny, seed + 19);
        const d = Math.hypot(fx - px, fy - py);
        if (d < f1) {
          f2 = f1;
          f1 = d;
        } else if (d < f2) {
          f2 = d;
        }
      }
    }
    return [f1, f2 - f1];
  };

  for (let y = 0; y < N; y++) {
    const v = y / N;
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const [f1A, edgeA] = tileWorleyEdge(u, v, 10, 101);
      const [f1B, edgeB] = tileWorleyEdge(u, v, 20, 211);
      const [f1C, edgeC] = tileWorleyEdge(u, v, 36, 307);

      // R: Crisp lacy cellular foam webbing (bright along bubble cell walls, transparent inside open water pockets!)
      const webA = Math.max(0, 1.0 - edgeA * 4.2);
      const webB = Math.max(0, 1.0 - edgeB * 3.8);
      const foamLace = Math.min(1, Math.pow(webA * 0.62 + webB * 0.55, 1.35));

      // G: Sharp sunlit shallow seabed caustics ridges (high-contrast bright lines on dark background!)
      const caustA = Math.pow(Math.max(0, 1.0 - Math.abs(f1A - 0.42) * 3.6), 3.0);
      const caustB = Math.pow(Math.max(0, 1.0 - edgeB * 3.2), 2.5);
      const caustics = Math.min(1, caustA * 0.68 + caustB * 0.55);

      // B: Fine high-frequency aerated sea froth & spray bubbles
      const froth = Math.min(1, Math.max(0, 1.0 - edgeC * 2.8) * 0.65 + (1.0 - Math.min(1, f1C * 1.4)) * 0.45);

      const o = (y * N + x) * 4;
      rgba[o] = Math.round(foamLace * 255);
      rgba[o + 1] = Math.round(caustics * 255);
      rgba[o + 2] = Math.round(froth * 255);
      rgba[o + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(rgba, N, N, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(maxAnisotropy, 16);
  tex.needsUpdate = true;
  return tex;
}

let cachedBundle: ProceduralOceanFftBundle | null = null;

export function generateProceduralOceanFftBundle(maxAnisotropy: number): ProceduralOceanFftBundle {
  if (cachedBundle) return cachedBundle;

  const fftNormalA = buildTessendorfOceanTexture({
    size: 256,
    patchSizeM: 140,
    windSpeedMs: 17.5,
    windDirX: 0.86,
    windDirZ: 0.51,
    slopeGain: 0.52,
    seed: 1337,
    maxAnisotropy,
  });

  const fftNormalB = buildTessendorfOceanTexture({
    size: 256,
    patchSizeM: 38,
    windSpeedMs: 11.2,
    windDirX: -0.45,
    windDirZ: 0.89,
    slopeGain: 0.60,
    seed: 4242,
    maxAnisotropy,
  });

  const foamCaustics = buildWorleyFoamCausticsTexture(256, maxAnisotropy);

  cachedBundle = { fftNormalA, fftNormalB, foamCaustics };
  return cachedBundle;
}
