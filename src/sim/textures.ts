import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Computes a real Sobel tangent-space Normal Map from a grayscale height canvas.
 */
export function buildSobelNormalMap(heightCanvas: HTMLCanvasElement, strength = 2.6): THREE.DataTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const ctx = heightCanvas.getContext('2d')!;
  const src = ctx.getImageData(0, 0, w, h).data;
  const dst = new Uint8Array(w * h * 4);

  const sample = (x: number, y: number): number => {
    const cx = (x + w) % w;
    const cy = (y + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(dst, w, h, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates procedural PBR Albedo + Sobel Normal + Roughness maps for military fighter fuselages.
 * Includes IAF Su-30MKI air superiority livery, hostile splinter/flanker camos,
 * and Project Wingman PW-Mk.I weathered copper/charcoal superfighter livery (Ref 2).
 */
export function createFighterLiveryTextures(
  livery: 'su30mki' | 'su27' | 'f14' | 'su37' | 'pwmk1',
  maxAnisotropy = 8,
): PbrTextureSet {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const palettes: Record<typeof livery, [string, string, string, string]> = {
    su30mki: ['#5e6978', '#4c5664', '#727e8f', '#2c333d'], // IAF Air Superiority Grey + titanium panel contrast
    su27: ['#53708a', '#354f69', '#82a2be', '#293542'],    // Flanker splinter blue
    f14: ['#6b737e', '#555d68', '#838c98', '#2a2e36'],     // Low-vis Navy Gull Grey
    su37: ['#7a6144', '#4d3b29', '#997c54', '#2e2722'],    // Terminator desert-ochre splinter
    pwmk1: ['#7c504d', '#333036', '#9a6558', '#1e1b20'],   // PW-Mk.I weathered copper-rose & charcoal stealth (Ref 2)
  };
  const [baseHex, patchHex, accentHex, panelDark] = palettes[livery];

  actx.fillStyle = baseHex;
  actx.fillRect(0, 0, size, size);

  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, size, size);

  rctx.fillStyle = livery === 'pwmk1' ? '#666666' : '#808080';
  rctx.fillRect(0, 0, size, size);

  // Splinter / weathered tactical camouflage polygons
  if (livery === 'pwmk1') {
    // Charcoal dorsal chine armor panels + copper-rose wing surfaces (Ref 2)
    actx.fillStyle = patchHex;
    actx.fillRect(0, 0, size, 128);
    actx.fillRect(0, 384, size, 128);
    actx.beginPath();
    actx.moveTo(0, 140);
    actx.lineTo(290, 210);
    actx.lineTo(180, 370);
    actx.lineTo(0, 320);
    actx.closePath();
    actx.fill();

    // Accent copper edge strips & crisp tactical warning bands
    actx.fillStyle = accentHex;
    actx.fillRect(64, 154, 384, 14);
    actx.fillStyle = '#d4a337';
    actx.fillRect(0, 126, size, 5);
    actx.fillRect(0, 380, size, 5);

    // Squadron sunburst roundel emblem (Ref 2 yellow/black insignia)
    for (const [cx, cy] of [[156, 256], [356, 256]]) {
      actx.fillStyle = '#18181b';
      actx.beginPath();
      actx.arc(cx, cy, 24, 0, Math.PI * 2);
      actx.fill();
      actx.strokeStyle = '#e5b942';
      actx.lineWidth = 3.5;
      actx.stroke();
      actx.fillStyle = '#e5b942';
      actx.beginPath();
      actx.arc(cx, cy, 8, 0, Math.PI * 2);
      actx.fill();
    }
  } else if (livery !== 'su30mki') {
    actx.fillStyle = patchHex;
    const polys = [
      [[0, 40], [180, 0], [260, 140], [90, 220]],
      [[290, 90], [512, 30], [512, 230], [340, 280]],
      [[40, 310], [230, 260], [320, 440], [110, 512]],
      [[340, 340], [512, 310], [512, 512], [380, 490]],
    ];
    for (const poly of polys) {
      actx.beginPath();
      actx.moveTo(poly[0][0], poly[0][1]);
      for (let i = 1; i < poly.length; i++) actx.lineTo(poly[i][0], poly[i][1]);
      actx.closePath();
      actx.fill();
    }
    actx.fillStyle = accentHex;
    actx.fillRect(195, 185, 110, 44);
    actx.fillRect(42, 410, 120, 38);
  } else {
    // Subtle IAF Su-30MKI low-vis metallic panels, dielectric radome band & IAF tri-color roundel accent
    actx.fillStyle = patchHex;
    actx.fillRect(0, 0, 512, 96);
    actx.fillRect(0, 360, 512, 72);
    actx.fillStyle = accentHex;
    actx.fillRect(128, 128, 256, 64);

    // Subtle metallic brushed weathering streaks along airflow
    actx.strokeStyle = 'rgba(215, 226, 240, 0.08)';
    actx.lineWidth = 2;
    for (let x = 12; x < size; x += 22) {
      actx.beginPath();
      actx.moveTo(x, 0);
      actx.lineTo(x, size);
      actx.stroke();
    }

    // Crisp IAF Saffron-White-Green fin/wing flash strips
    actx.fillStyle = '#e87a24';
    actx.fillRect(396, 232, 18, 8);
    actx.fillStyle = '#eef2f7';
    actx.fillRect(396, 240, 18, 8);
    actx.fillStyle = '#1f8a4c';
    actx.fillRect(396, 248, 18, 8);
  }

  // Aircraft panel seams & rivet lines (albedo + height + roughness)
  actx.strokeStyle = panelDark;
  actx.lineWidth = 2;
  hctx.strokeStyle = '#383838';
  hctx.lineWidth = 2.5;
  rctx.strokeStyle = '#c4c4c4';
  rctx.lineWidth = 2.5;

  for (let x = 0; x <= size; x += 64) {
    actx.beginPath(); actx.moveTo(x, 0); actx.lineTo(x, size); actx.stroke();
    hctx.beginPath(); hctx.moveTo(x, 0); hctx.lineTo(x, size); hctx.stroke();
    rctx.beginPath(); rctx.moveTo(x, 0); rctx.lineTo(x, size); rctx.stroke();
  }
  for (let y = 0; y <= size; y += 64) {
    actx.beginPath(); actx.moveTo(0, y); actx.lineTo(size, y); actx.stroke();
    hctx.beginPath(); hctx.moveTo(0, y); hctx.lineTo(size, y); hctx.stroke();
    rctx.beginPath(); rctx.moveTo(0, y); rctx.lineTo(size, y); rctx.stroke();
  }

  // Maintenance hatches, inspection screws & metallic rivet stipple
  for (let y = 16; y < size; y += 64) {
    for (let x = 16; x < size; x += 64) {
      actx.fillStyle = 'rgba(255,255,255,0.06)';
      actx.fillRect(x, y, 24, 18);
      hctx.fillStyle = '#9a9a9a';
      hctx.fillRect(x, y, 24, 18);
      rctx.fillStyle = '#5e5e5e';
      rctx.fillRect(x, y, 24, 18);
    }
  }

  // Rivet dots along panel borders
  hctx.fillStyle = '#555555';
  for (let y = 8; y < size; y += 64) {
    for (let x = 8; x < size; x += 16) {
      hctx.fillRect(x, y, 2, 2);
    }
  }

  // Subtle grime & airflow weathering streaks
  for (let i = 0; i < 48; i++) {
    const sx = (i * 73) % size;
    const sy = (i * 137) % size;
    const grad = actx.createLinearGradient(sx, sy, sx, sy + 56);
    grad.addColorStop(0, 'rgba(12, 16, 24, 0.20)');
    grad.addColorStop(1, 'rgba(12, 16, 24, 0)');
    actx.fillStyle = grad;
    actx.fillRect(sx, sy, 5, 56);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  const normalMap = buildSobelNormalMap(heightCanvas, 2.4);
  normalMap.anisotropy = maxAnisotropy;

  return { map, normalMap, roughnessMap };
}

/**
 * Generates high-resolution VAPO Lohegaon Runway 28 asphalt texture with:
 * - Threshold piano keys
 * - Crisp painted "28" and "10" numbers
 * - Aiming point bars, touchdown zone markings, centerline dashes
 * - Tire rubber skid marks in touchdown zone + roughness variation
 */
export function createRunway28Textures(maxAnisotropy = 8): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = w;
  rCanvas.height = h;
  const rctx = rCanvas.getContext('2d')!;

  // Deterministic PRNG for realistic pavement weathering & tire rubber variation
  let seed = 28109;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Weathered dark military asphalt-concrete deck base
  ctx.fillStyle = '#252931';
  ctx.fillRect(0, 0, w, h);
  rctx.fillStyle = '#b8b8b8';
  rctx.fillRect(0, 0, w, h);

  // Subtle longitudinal paving lane tonal bands (real asphalt paver passes)
  for (let lane = 0; lane < 8; lane++) {
    const lx = (lane / 8) * w;
    const lw = w / 8;
    const shade = 34 + Math.floor(rand() * 9);
    ctx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 5}, 0.34)`;
    ctx.fillRect(lx, 0, lw, h);
  }

  // Concrete / asphalt expansion slab grid + tar-sealed transverse joints (authentic IAF Lohegaon look!)
  ctx.strokeStyle = 'rgba(12, 14, 18, 0.55)';
  ctx.lineWidth = 2;
  rctx.strokeStyle = '#606060';
  rctx.lineWidth = 2;
  for (let y = 0; y < h; y += 36) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    rctx.beginPath();
    rctx.moveTo(0, y);
    rctx.lineTo(w, y);
    rctx.stroke();
  }
  for (let x = 64; x < w; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  // Fine mineral aggregate grit & tar crack-seal ribbons
  for (let i = 0; i < 6500; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const v = 26 + Math.floor(rand() * 24);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2 + rand() * 3, 2 + rand() * 4);
  }
  for (let c = 0; c < 32; c++) {
    let cx = 70 + rand() * (w - 140);
    let cy = 60 + rand() * (h - 120);
    ctx.strokeStyle = 'rgba(10, 11, 14, 0.48)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (rand() - 0.5) * 44;
      cy += (rand() - 0.5) * 32;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  // Centerline oil/exhaust soot weathering ribbon down the active roll path
  const sootGrad = ctx.createLinearGradient(w * 0.36, 0, w * 0.64, 0);
  sootGrad.addColorStop(0, 'rgba(10, 12, 15, 0)');
  sootGrad.addColorStop(0.5, 'rgba(10, 12, 15, 0.34)');
  sootGrad.addColorStop(1, 'rgba(10, 12, 15, 0)');
  ctx.fillStyle = sootGrad;
  ctx.fillRect(w * 0.36, 90, w * 0.28, h - 180);

  // Authentic Layered Twin-Wheel Touchdown-Zone Rubber Tire Skid Marks (hundreds of fighter landings!)
  const drawSkids = (yStart: number, yEnd: number) => {
    const span = yEnd - yStart;
    const grad = ctx.createLinearGradient(0, yStart, 0, yEnd);
    grad.addColorStop(0, 'rgba(7, 8, 10, 0)');
    grad.addColorStop(0.35, 'rgba(7, 8, 10, 0.44)');
    grad.addColorStop(0.65, 'rgba(7, 8, 10, 0.42)');
    grad.addColorStop(1, 'rgba(7, 8, 10, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(w * 0.30, yStart, w * 0.40, span);

    for (let k = 0; k < 85; k++) {
      const centerOff = (rand() - 0.5) * (w * 0.14);
      const gearHalfTrack = 48 + rand() * 34;
      const sy = yStart + rand() * (span * 0.65);
      const len = 70 + rand() * 180;
      const alpha = 0.09 + rand() * 0.22;
      const lw = 3 + rand() * 6;
      const drawTrack = (tx: number) => {
        ctx.fillStyle = `rgba(5, 6, 8, ${alpha.toFixed(3)})`;
        ctx.fillRect(tx - lw * 0.5, sy, lw, len);
        rctx.fillStyle = 'rgba(72, 72, 72, 0.24)';
        rctx.fillRect(tx - lw * 0.5, sy + len * 0.12, lw, len * 0.72);
      };
      drawTrack(w * 0.5 + centerOff - gearHalfTrack);
      drawTrack(w * 0.5 + centerOff + gearHalfTrack);
      if (rand() > 0.55) {
        drawTrack(w * 0.5 + centerOff);
      }
    }
  };
  drawSkids(1340, 1830); // Runway 28 touchdown zone (+Z end)
  drawSkids(210, 700);   // Runway 10 touchdown zone (-Z end)

  // Blast-Pad Yellow Chevrons at extreme stopway ends
  ctx.strokeStyle = 'rgba(214, 168, 42, 0.72)';
  ctx.lineWidth = 10;
  for (const cy of [18, h - 18]) {
    const dir = cy < h * 0.5 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(110, cy + dir * 13);
    ctx.lineTo(w * 0.5, cy - dir * 10);
    ctx.lineTo(w - 110, cy + dir * 13);
    ctx.stroke();
  }

  // Realistic slightly weathered off-white ICAO airfield markings (not blinding pure #ffffff)
  ctx.fillStyle = '#cfd6de';
  ctx.fillRect(36, 0, 18, h);
  ctx.fillRect(w - 54, 0, 18, h);

  // Threshold Piano Keys (both ends)
  const drawPianoKeys = (y: number) => {
    for (let i = 0; i < 12; i++) {
      const kx = 86 + i * 72;
      if (i === 5 || i === 6) continue;
      ctx.fillRect(kx, y, 40, 90);
    }
  };
  drawPianoKeys(38);
  drawPianoKeys(h - 128);

  // Crisp Painted Runway Numbers: "28" at +Z start end (bottom), "10" at -Z far end (top)
  ctx.fillStyle = '#d4dbe4';
  ctx.font = 'bold 124px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('28', w * 0.5, h - 205);

  ctx.save();
  ctx.translate(w * 0.5, 205);
  ctx.rotate(Math.PI);
  ctx.fillText('10', 0, 0);
  ctx.restore();

  // Aiming point blocks (1000 ft markers)
  ctx.fillRect(172, h - 420, 88, 120);
  ctx.fillRect(w - 260, h - 420, 88, 120);
  ctx.fillRect(172, 300, 88, 120);
  ctx.fillRect(w - 260, 300, 88, 120);

  // Touchdown zone bars
  for (const ty of [h - 570, h - 710, 570, 710]) {
    ctx.fillRect(216, ty, 44, 52);
    ctx.fillRect(284, ty, 44, 52);
    ctx.fillRect(w - 328, ty, 44, 52);
    ctx.fillRect(w - 260, ty, 44, 52);
  }

  // Centerline dashes
  for (let y = 280; y < h - 280; y += 94) {
    ctx.fillRect(w * 0.5 - 9, y, 18, 52);
  }

  // Subtle scuffing / tire wear over painted markings in touchdown zones so paint looks bonded to asphalt!
  for (let s = 0; s < 220; s++) {
    const sx = 120 + rand() * (w - 240);
    const sy = 130 + rand() * (h - 260);
    ctx.fillStyle = `rgba(28, 31, 37, ${(0.12 + rand() * 0.24).toFixed(3)})`;
    ctx.fillRect(sx, sy, 3 + rand() * 9, 8 + rand() * 24);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(rCanvas);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, roughnessMap, bumpMap };
}

/**
 * Generates glowing distance-remaining runway marker sign texture ('8' down to '1').
 */
export function createDistanceSignTexture(num: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#090b0f';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 120, 120);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 84px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(num), 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft radial ground contact shadow texture placed beneath aircraft on Runway 28.
 */
export function createRadialShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.72)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/**
 * Photorealistic multi-octave fBm Stratocumulus / Cumulus Cloud Sprite (War Thunder Ref 1 & PW Ref 2/3):
 * True per-pixel turbulent fractal noise with wispy sunlit cauliflower crowns, fibrous feathered edges,
 * and sculpted shadowed undersides — ZERO smooth circular snowball blobs!
 */
export function createCumulusCloudTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const hash = (ix: number, iy: number): number => {
    const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  };

  const vnoise = (x: number, y: number): number => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy);
    const b = hash(ix + 1, iy);
    const c0 = hash(ix, iy + 1);
    const d = hash(ix + 1, iy + 1);
    return a + (b - a) * ux + (c0 - a) * uy + (a - b - c0 + d) * ux * uy;
  };

  const fbm = (x: number, y: number): number => {
    let val = 0;
    let amp = 0.52;
    let freq = 1;
    for (let o = 0; o < 5; o++) {
      val += amp * vnoise(x * freq + o * 17.3, y * freq + o * 9.7);
      freq *= 2.08;
      amp *= 0.5;
    }
    return val;
  };

  for (let py = 0; py < size; py++) {
    const ny = (py / (size - 1)) * 2 - 1; // -1 top, +1 bottom
    for (let px = 0; px < size; px++) {
      const nx = (px / (size - 1)) * 2 - 1;
      // Wide stratocumulus footprint (wider horizontally than tall) with flat base & billowed crown
      const ellipX = nx * 1.05;
      const ellipY = ny < 0 ? ny * 1.25 : ny * 1.65;
      const r = Math.hypot(ellipX, ellipY);

      const warpX = fbm(nx * 2.4 + 3.1, ny * 2.4 - 1.7) * 0.42;
      const warpY = fbm(nx * 2.4 - 5.2, ny * 2.4 + 4.3) * 0.42;
      const n = fbm((nx + warpX) * 3.1 + 11.2, (ny + warpY) * 3.1 + 6.4);
      const fine = fbm(nx * 9.5 + 2.1, ny * 9.5 - 3.4);

      const radialMask = Math.max(0, 1 - Math.pow(r, 1.55));
      const rawDensity = radialMask * (0.45 + n * 0.95) - (1 - radialMask) * 0.34;
      const alpha = Math.max(0, Math.min(1, (rawDensity - 0.14) * 2.35));

      // Directional top-lit cauliflower self-shading (bright crest -> cool shadowed belly)
      const topBias = Math.max(0, Math.min(1, 0.58 - ny * 0.48 + (n - 0.5) * 0.45 + (fine - 0.5) * 0.22));
      const lum = Math.round(168 + topBias * 87);
      const red = Math.min(255, lum + Math.round(topBias * 4));
      const grn = Math.min(255, lum + Math.round(topBias * 2));
      const blu = Math.min(255, lum + Math.round((1 - topBias) * 14));

      const idx = (py * size + px) * 4;
      data[idx] = red;
      data[idx + 1] = grn;
      data[idx + 2] = blu;
      data[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Project Wingman Ref 3 Recessed Fighter Exhaust Turbine Flameholder Ring Texture:
 * Dark carbon-titanium outer ring, glowing fiery-orange perforated flameholder concentric rings,
 * radial turbine stator spokes, and dark metallic central cone — replaces flat yellow circles!
 */
export function createTurbineGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Deep recessed soot-black interior background
  ctx.fillStyle = '#09070a';
  ctx.fillRect(0, 0, size, size);

  // Outer glowing fiery orange combustion halo inside nozzle wall
  const outerGlow = ctx.createRadialGradient(cx, cy, 18, cx, cy, 118);
  outerGlow.addColorStop(0.0, 'rgba(32, 12, 6, 1)');
  outerGlow.addColorStop(0.28, 'rgba(180, 52, 8, 0.95)');
  outerGlow.addColorStop(0.52, 'rgba(255, 118, 22, 1)');
  outerGlow.addColorStop(0.68, 'rgba(255, 196, 84, 1)');
  outerGlow.addColorStop(0.80, 'rgba(215, 68, 12, 0.92)');
  outerGlow.addColorStop(0.92, 'rgba(36, 18, 14, 1)');
  outerGlow.addColorStop(1.0, 'rgba(12, 10, 14, 1)');
  ctx.fillStyle = outerGlow;
  ctx.beginPath();
  ctx.arc(cx, cy, 122, 0, Math.PI * 2);
  ctx.fill();

  // Concentric dark perforated flameholder baffle rings (signature twin-engine detail!)
  ctx.strokeStyle = 'rgba(24, 10, 8, 0.78)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, cy, 56, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 224, 142, 0.95)';
  ctx.lineWidth = 4;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.arc(cx, cy, 78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // 16 radial turbine flameholder spray-bar spokes
  ctx.strokeStyle = 'rgba(26, 12, 10, 0.82)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * 20, cy + Math.sin(ang) * 20);
    ctx.lineTo(cx + Math.cos(ang) * 108, cy + Math.sin(ang) * 108);
    ctx.stroke();
  }

  // Dark metallic turbine exhaust center cone cap
  const hubGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 24);
  hubGrad.addColorStop(0, '#3a2218');
  hubGrad.addColorStop(0.65, '#191214');
  hubGrad.addColorStop(1, '#09070a');
  ctx.fillStyle = hubGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 24, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Photorealistic turbulent smoke / missile exhaust puff sprite texture (replaces Tron wireframe trails!).
 */
export function createSmokePuffTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Soft, billowing multi-lobed turbulent smoke cloudlet (no sharp stamp circle edges!)
  const puffs: Array<[number, number, number, number]> = [
    [128, 128, 92, 0.62],
    [94, 114, 68, 0.48],
    [160, 120, 66, 0.46],
    [120, 158, 66, 0.42],
    [136, 94, 62, 0.50],
    [98, 148, 52, 0.34],
    [156, 150, 50, 0.34],
    [128, 124, 58, 0.45],
  ];
  for (const [x, y, r, a] of puffs) {
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, `rgba(255, 255, 255, ${a})`);
    g.addColorStop(0.45, `rgba(242, 240, 238, ${a * 0.52})`);
    g.addColorStop(0.8, `rgba(220, 222, 228, ${a * 0.14})`);
    g.addColorStop(1, 'rgba(210, 212, 220, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates photorealistic New York City skyscraper architectural facade PBR maps
 * (Reflective blue-steel curtain wall, Art Deco limestone, and modern charcoal glass towers).
 */
export function createManhattanFacadeTextures(
  style: 'glass' | 'limestone' | 'darkglass',
  maxAnisotropy = 8,
): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const w = 256;
  const h = 512;
  const albedo = document.createElement('canvas');
  albedo.width = w;
  albedo.height = h;
  const actx = albedo.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = w;
  rough.height = h;
  const rctx = rough.getContext('2d')!;

  const emis = document.createElement('canvas');
  emis.width = w;
  emis.height = h;
  const ectx = emis.getContext('2d')!;

  const cfg =
    style === 'glass'
      ? { mullion: '#5a6878', glassA: '#7a95b0', glassB: '#516c88', roughBase: '#2a2a2a', roughMullion: '#9c9c9c' }
      : style === 'limestone'
        ? { mullion: '#b5a894', glassA: '#424c58', glassB: '#2d3540', roughBase: '#505050', roughMullion: '#d6d6d6' }
        : { mullion: '#2c323b', glassA: '#3d4c5c', glassB: '#25313e', roughBase: '#242424', roughMullion: '#888888' };

  actx.fillStyle = cfg.mullion;
  actx.fillRect(0, 0, w, h);
  rctx.fillStyle = cfg.roughMullion;
  rctx.fillRect(0, 0, w, h);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  const cols = style === 'limestone' ? 8 : 12;
  const rows = style === 'limestone' ? 24 : 32;
  const cw = w / cols;
  const rh = h / rows;

  for (let r = 0; r < rows; r++) {
    // Mechanical penthouse / structural spandrel band every 10 floors
    const isSpandrel = r % 11 === 0;
    for (let c = 0; c < cols; c++) {
      const seed = Math.sin(r * 127.1 + c * 311.7) * 43758.5453;
      const rnd = seed - Math.floor(seed);
      const px = c * cw + (style === 'limestone' ? 4 : 2);
      const py = r * rh + (isSpandrel ? 4 : 3);
      const pw = cw - (style === 'limestone' ? 8 : 3.5);
      const ph = rh - (isSpandrel ? 7 : 5);

      if (isSpandrel) {
        actx.fillStyle = style === 'limestone' ? '#9e907b' : '#3a424d';
        actx.fillRect(px, py, pw, ph);
        continue;
      }

      // Subtle sky/cloud reflection tonal variation per glass pane
      actx.fillStyle = rnd > 0.45 ? cfg.glassA : cfg.glassB;
      actx.fillRect(px, py, pw, ph);
      rctx.fillStyle = cfg.roughBase;
      rctx.fillRect(px, py, pw, ph);

      // Subtle interior warm office lights (controlled by emissiveIntensity for dusk/night)
      if (rnd > 0.72) {
        ectx.fillStyle = rnd > 0.88 ? '#ffe2b0' : '#ffcf86';
        ectx.fillRect(px + 1, py + 1, Math.max(2, pw - 2), Math.max(2, ph - 2));
      }
    }
  }

  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(rough);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  const emissiveMap = new THREE.CanvasTexture(emis);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;

  return { map, roughnessMap, emissiveMap };
}

/**
 * Photorealistic Nimitz-class Supercarrier Angled Flight Deck texture (Upper NY Bay).
 */
export function createCarrierDeckTexture(maxAnisotropy = 8): THREE.CanvasTexture {
  const w = 256;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#2d323a';
  ctx.fillRect(0, 0, w, h);

  // Non-skid steel grit variation
  for (let i = 0; i < 1800; i++) {
    const x = (i * 83) % w;
    const y = (i * 199) % h;
    const v = 38 + (i % 18);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 3, 5);
  }

  // Foul line (red/white dashed) & angled landing runway stripes
  ctx.strokeStyle = '#e8ecf2';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(w * 0.22, h - 30);
  ctx.lineTo(w * 0.14, 140);
  ctx.moveTo(w * 0.68, h - 30);
  ctx.lineTo(w * 0.56, 140);
  ctx.stroke();

  // Centerline dashed white + yellow catapult tracks
  ctx.setLineDash([28, 22]);
  ctx.strokeStyle = '#f2f5f9';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(w * 0.45, h - 40);
  ctx.lineTo(w * 0.35, 160);
  ctx.stroke();
  ctx.setLineDash([]);

  // Arrestor wires across stern touchdown zone
  ctx.strokeStyle = '#15181d';
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    const wy = h - 180 - i * 38;
    ctx.beginPath();
    ctx.moveTo(w * 0.22, wy);
    ctx.lineTo(w * 0.65, wy);
    ctx.stroke();
  }

  // Hull number "69" at bow (USS Dwight D. Eisenhower CVN-69)
  ctx.fillStyle = '#e5ebf2';
  ctx.font = 'bold 58px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('69', w * 0.5, 110);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * GTA 6 / RAGE 9 Macro Horizon Skyline Impostor Panorama Texture (1 draw call for entire outer-borough horizon!):
 * Renders Jersey City, Hoboken, Brooklyn Downtown, Long Island City & Queens skyline silhouettes
 * with alpha-masked rooflines + warm/cool distant window lights packed into an emissive map.
 */
export function createSkylineImpostorTexture(): {
  albedoMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const w = 2048;
  const h = 256;

  const colCanvas = document.createElement('canvas');
  colCanvas.width = w;
  colCanvas.height = h;
  const ctx = colCanvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const ectx = emCanvas.getContext('2d')!;
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  // Subtle dark metropolitan landmass shoreline base strip
  ctx.fillStyle = 'rgba(34, 38, 46, 0.96)';
  ctx.fillRect(0, h - 22, w, 22);

  let seed = 77421;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Draw dense multi-layered distant skyscraper clusters around 360 degrees
  // (Leaving open Atlantic ocean gap facing South around u ~ 0.45..0.58)
  for (let layer = 0; layer < 2; layer++) {
    const count = layer === 0 ? 150 : 210;
    for (let i = 0; i < count; i++) {
      const u = rand();
      // Keep southern open harbor/Atlantic mouth mostly low/open
      const southGap = Math.exp(-Math.pow((u - 0.5) / 0.08, 2));
      if (southGap > 0.65 && rand() < 0.8) continue;

      // Iconic outer-borough high-rise nodes (Jersey City Exchange Place, Downtown Brooklyn, LIC)
      const jcCluster = Math.exp(-Math.pow((u - 0.24) / 0.09, 2));
      const bkCluster = Math.exp(-Math.pow((u - 0.74) / 0.10, 2));
      const uptownCluster = Math.exp(-Math.pow((u - 0.02) / 0.10, 2)) + Math.exp(-Math.pow((u - 0.98) / 0.10, 2));
      const boost = Math.max(jcCluster, bkCluster, uptownCluster * 0.85);

      const bx = Math.floor(u * w);
      const bw = Math.floor(8 + rand() * 20);
      const bh = Math.floor((18 + rand() * 44 + boost * (55 + rand() * 115)) * (layer === 0 ? 1.0 : 0.72));
      const by = h - 18 - bh;

      const shade = layer === 0 ? 48 + Math.floor(rand() * 26) : 34 + Math.floor(rand() * 22);
      ctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 11})`;
      ctx.fillRect(bx, by, bw, bh + 18);

      // Subtle architectural setback crown or antenna spire on tall outer towers
      if (bh > 95 && rand() > 0.45) {
        const sw = Math.max(4, Math.floor(bw * 0.55));
        const sh = Math.floor(10 + rand() * 18);
        ctx.fillRect(bx + Math.floor((bw - sw) * 0.5), by - sh, sw, sh);
      }

      // Crisp warm/cool twinkling window rows on emissive impostor texture
      const rows = Math.floor(bh / 5);
      const cols = Math.max(1, Math.floor((bw - 2) / 3));
      for (let r = 0; r < rows; r++) {
        if (rand() < 0.35) continue;
        const wy = by + 3 + r * 5;
        for (let c = 0; c < cols; c++) {
          if (rand() < 0.48) continue;
          const wx = bx + 2 + c * 3;
          const warm = rand();
          ectx.fillStyle =
            warm < 0.62
              ? `rgba(255, ${186 + Math.floor(rand() * 45)}, ${105 + Math.floor(rand() * 40)}, ${0.55 + rand() * 0.45})`
              : `rgba(210, 232, 255, ${0.45 + rand() * 0.45})`;
          ectx.fillRect(wx, wy, 2, 2);
        }
      }
    }
  }

  // Warm waterfront highway / shore lights along the waterline
  for (let x = 0; x < w; x += 4) {
    if (rand() < 0.35) continue;
    const u = x / w;
    if (Math.abs(u - 0.5) < 0.065) continue;
    ectx.fillStyle = rand() < 0.78 ? 'rgba(255, 178, 88, 0.72)' : 'rgba(255, 235, 195, 0.65)';
    ectx.fillRect(x, h - 22 + Math.floor(rand() * 6), 2, 2);
  }

  const albedoMap = new THREE.CanvasTexture(colCanvas);
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.ClampToEdgeWrapping;
  albedoMap.colorSpace = THREE.SRGBColorSpace;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.ClampToEdgeWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  return { albedoMap, emissiveMap };
}


