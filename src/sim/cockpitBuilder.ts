import * as THREE from 'three';
import { getPbrTextureSet } from './pbrAssets';
import {
  evaluateColdStartChecklist,
  isAvionicsBusLive,
  type CockpitControlAnchor,
} from './chairFlyMath';
import type { AircraftId, AtmospherePreset, ChairFlySystems, PlayerFlightState, SquadronMemberHud } from './types';
import { getAircraftSpec } from './aircraftCatalog';
import { mergeStaticSubtree } from './geometryOptimizer';

export const COCKPIT_INTERACTABLE_LAYER = 1;

export interface CockpitInteractiveControl extends CockpitControlAnchor {
  hitbox: THREE.Mesh;
}

export interface CockpitRig {
  root: THREE.Group;
  hudGlass: THREE.Mesh;
  stickPivot: THREE.Object3D;
  throttlePivot: THREE.Object3D;
  stickAnchorLocal: THREE.Vector3;
  throttleAnchorLocal: THREE.Vector3;
  controls: CockpitInteractiveControl[];
  interactableMeshes: THREE.Object3D[];
  hudTexture: THREE.CanvasTexture;
  leftMfdTexture: THREE.CanvasTexture;
  rightMfdTexture: THREE.CanvasTexture;
  setHoveredControl: (controlId: string | null) => void;
  updateInstruments: (params: {
    player: PlayerFlightState;
    chairFly: ChairFlySystems;
    radarBlips: Array<{ dx: number; dz: number; isLocked: boolean; isMissile: boolean }>;
    runwayVec: { x1: number; z1: number; x2: number; z2: number };
    rwrLocked: boolean;
    incomingMissile: boolean;
    lockedTargetName: string | null;
    lockedTargetDistM: number;
    time: number;
    headOffsetX?: number;
    headOffsetY?: number;
    freeLookYaw?: number;
    freeLookPitch?: number;
    atmosphere?: AtmospherePreset;
    lockedTargetHudOffset?: { dxDeg: number; dyDeg: number } | null;
    squadronRoster?: SquadronMemberHud[];
    aircraftId?: AircraftId;
  }) => void;
}

/**
 * Museum-Grade Indian Air Force Sukhoi Su-30MKI (Flanker-H) Cockpit:
 *  - Authentic matte Sukhoi blue-grey (#455b6d) anodized aluminum instrument dash + Poly Haven brushed metal PBR
 *  - Anti-glare ribbed dark composite glareshield with illuminated Up-Front Controller (UFC) keypad & warning rail
 *  - Thales/Elbit VEH3000 Wide-Angle Holographic HUD (dual machined forks, bullseye projector, 1024px emerald glass)
 *  - Twin recessed Samtel/Thales Color MFDs (20 OSBs each, live N011M Bars PESA Radar & Su-30MKI Stores/AL-31FP Monitor)
 *  - Dedicated circular Tarang / SPO-15LM RWR threat azimuth scope
 *  - 5 Live Electromechanical Russian Standby Gauges (IKP-81 ADI, US-1600 IAS/Mach, VM-15K ALT, DA-200 VSI, ITE-2T RPM)
 *  - Left wheeled Landing Gear Lever + 3-Green lamps, Right Red-Guarded Master Arm Toggle, AoA Indexer Pod
 *  - 3-Mirror riveted Sukhoi canopy arch, starboard OLS-30 IRST sapphire turret, drooping radome & pitot
 *  - Ergonomic sculpted Flanker stick, split AL-31FP detent throttles on machined rails, K-36DM ejection pull loop
 */
export function buildSu30Cockpit(maxAnisotropy = 4): CockpitRig {
  const root = new THREE.Group();
  const metalPbr = getPbrTextureSet('metal', maxAnisotropy, 2, 2);

  // Fine-grain matte anti-glare suede/composite bump texture for glareshield
  const leatherCanvas = document.createElement('canvas');
  leatherCanvas.width = 128;
  leatherCanvas.height = 128;
  const lCtx = leatherCanvas.getContext('2d')!;
  const lImg = lCtx.createImageData(128, 128);
  let seed = 4219;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < lImg.data.length; i += 4) {
    const v = 112 + Math.floor(rnd() * 34);
    lImg.data[i] = v;
    lImg.data[i + 1] = v;
    lImg.data[i + 2] = v;
    lImg.data[i + 3] = 255;
  }
  lCtx.putImageData(lImg, 0, 0);
  const leatherBump = new THREE.CanvasTexture(leatherCanvas);
  leatherBump.wrapS = THREE.RepeatWrapping;
  leatherBump.wrapT = THREE.RepeatWrapping;
  leatherBump.repeat.set(8, 8);
  leatherBump.anisotropy = Math.min(maxAnisotropy, 4);

  // Brushed Sukhoi aluminum micro-grain bump texture
  const brushCanvas = document.createElement('canvas');
  brushCanvas.width = 128;
  brushCanvas.height = 128;
  const bCtx = brushCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y++) {
    const lum = 108 + Math.floor(rnd() * 40);
    bCtx.fillStyle = `rgb(${lum},${lum},${lum})`;
    bCtx.fillRect(0, y, 128, 1);
  }
  const brushBump = new THREE.CanvasTexture(brushCanvas);
  brushBump.wrapS = THREE.RepeatWrapping;
  brushBump.wrapT = THREE.RepeatWrapping;
  brushBump.repeat.set(4, 4);
  brushBump.anisotropy = Math.min(maxAnisotropy, 4);

  // High-res 512px Sukhoi Su-30MKI side console avionics switchboard texture (stencils, Dzus screws, backlit switches)
  const consoleCanvas = document.createElement('canvas');
  consoleCanvas.width = 512;
  consoleCanvas.height = 512;
  const cCtx = consoleCanvas.getContext('2d')!;
  cCtx.fillStyle = '#364b5c';
  cCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4200; i++) {
    const px = Math.floor(rnd() * 512);
    const py = Math.floor(rnd() * 512);
    const a = 0.03 + rnd() * 0.07;
    cCtx.fillStyle = rnd() > 0.5 ? `rgba(195,218,236,${a})` : `rgba(8,14,20,${a})`;
    cCtx.fillRect(px, py, 2 + Math.floor(rnd() * 5), 1);
  }
  const consoleLabels = ['FUEL SYS', 'ECM/EW', 'INS/GPS', 'COM VHF', 'RADAR', 'HYD 1/2', 'ELEC DC', 'ECS/OBOGS'];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const x = 8 + col * 124;
      const y = 8 + row * 124;
      cCtx.fillStyle = '#1b2733';
      cCtx.fillRect(x, y, 112, 112);
      cCtx.strokeStyle = '#536c82';
      cCtx.lineWidth = 2;
      cCtx.strokeRect(x + 1, y + 1, 110, 110);
      for (const [dx, dy] of [[9, 9], [103, 9], [9, 103], [103, 103]]) {
        cCtx.fillStyle = '#7e8f9f';
        cCtx.beginPath();
        cCtx.arc(x + dx, y + dy, 3.2, 0, Math.PI * 2);
        cCtx.fill();
        cCtx.strokeStyle = '#0e141c';
        cCtx.lineWidth = 1;
        cCtx.beginPath();
        cCtx.moveTo(x + dx - 2.2, y + dy - 1);
        cCtx.lineTo(x + dx + 2.2, y + dy + 1);
        cCtx.stroke();
      }
      cCtx.fillStyle = 'rgba(225,236,245,0.84)';
      cCtx.font = '700 10px monospace';
      cCtx.textAlign = 'center';
      cCtx.fillText(consoleLabels[(row * 4 + col) % consoleLabels.length], x + 56, y + 20);
      for (let k = 0; k < 3; k++) {
        const cx = x + 26 + k * 30;
        const cy = y + 58;
        cCtx.strokeStyle = 'rgba(195,214,228,0.68)';
        cCtx.lineWidth = 1.6;
        cCtx.beginPath();
        cCtx.arc(cx, cy, 10, Math.PI * 0.75, Math.PI * 2.25);
        cCtx.stroke();
        cCtx.fillStyle = '#0c1118';
        cCtx.beginPath();
        cCtx.arc(cx, cy, 6.5, 0, Math.PI * 2);
        cCtx.fill();
        cCtx.fillStyle = k === 1 ? '#34f595' : '#f59e0b';
        cCtx.fillRect(cx - 4, y + 86, 8, 4);
      }
    }
  }
  const consoleTex = new THREE.CanvasTexture(consoleCanvas);
  consoleTex.colorSpace = THREE.SRGBColorSpace;
  consoleTex.wrapS = THREE.RepeatWrapping;
  consoleTex.wrapT = THREE.RepeatWrapping;
  consoleTex.repeat.set(1.0, 3.4);
  consoleTex.anisotropy = Math.min(maxAnisotropy, 4);

  // Yellow/Black Hazard-Striped K-36DM Ejection Handle Texture
  const ejectCanvas = document.createElement('canvas');
  ejectCanvas.width = 128;
  ejectCanvas.height = 32;
  const eCtx = ejectCanvas.getContext('2d')!;
  eCtx.fillStyle = '#facc15';
  eCtx.fillRect(0, 0, 128, 32);
  eCtx.fillStyle = '#111317';
  for (let x = -32; x < 160; x += 22) {
    eCtx.beginPath();
    eCtx.moveTo(x, 0);
    eCtx.lineTo(x + 11, 0);
    eCtx.lineTo(x + 25, 32);
    eCtx.lineTo(x + 14, 32);
    eCtx.closePath();
    eCtx.fill();
  }
  const ejectTex = new THREE.CanvasTexture(ejectCanvas);
  ejectTex.colorSpace = THREE.SRGBColorSpace;
  ejectTex.wrapS = THREE.RepeatWrapping;
  ejectTex.repeat.set(3, 1);

  // Illuminated Up-Front Controller (UFC) Keypad Texture under HUD glare lip
  const ufcCanvas = document.createElement('canvas');
  ufcCanvas.width = 512;
  ufcCanvas.height = 128;
  const uCtx = ufcCanvas.getContext('2d')!;
  uCtx.fillStyle = '#10161e';
  uCtx.fillRect(0, 0, 512, 128);
  uCtx.strokeStyle = '#334658';
  uCtx.lineWidth = 4;
  uCtx.strokeRect(3, 3, 506, 122);
  // Left mode keys
  const ufcModes = ['NAV', 'A/A', 'A/G', 'ILS'];
  uCtx.font = '700 17px "JetBrains Mono", monospace';
  uCtx.textAlign = 'center';
  uCtx.textBaseline = 'middle';
  for (let i = 0; i < 4; i++) {
    const bx = 18 + (i % 2) * 62;
    const by = 18 + Math.floor(i / 2) * 52;
    uCtx.fillStyle = i === 1 ? '#133827' : '#1b2430';
    uCtx.fillRect(bx, by, 54, 40);
    uCtx.strokeStyle = i === 1 ? '#34f595' : '#4a5e72';
    uCtx.lineWidth = 2;
    uCtx.strokeRect(bx, by, 54, 40);
    uCtx.fillStyle = i === 1 ? '#5bffaa' : '#9ed4b8';
    uCtx.fillText(ufcModes[i], bx + 27, by + 20);
  }
  // Center green LED scratchpad readout
  uCtx.fillStyle = '#04140d';
  uCtx.fillRect(148, 16, 168, 36);
  uCtx.strokeStyle = '#2d5c46';
  uCtx.strokeRect(148, 16, 168, 36);
  uCtx.fillStyle = '#34f595';
  uCtx.font = '700 20px "JetBrains Mono", monospace';
  uCtx.fillText('VHF 124.85', 232, 35);
  // Bottom row UFC softkeys
  const subKeys = ['IFF', 'D/L', 'HUD', 'TCN'];
  uCtx.font = '700 15px "JetBrains Mono", monospace';
  for (let i = 0; i < 4; i++) {
    const bx = 148 + i * 43;
    uCtx.fillStyle = '#19222d';
    uCtx.fillRect(bx, 66, 38, 44);
    uCtx.strokeStyle = '#485b6e';
    uCtx.strokeRect(bx, 66, 38, 44);
    uCtx.fillStyle = '#7de8b2';
    uCtx.fillText(subKeys[i], bx + 19, 88);
  }
  // Right 3x3 numeric scratchpad keypad
  const nums = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'E'];
  uCtx.font = '700 15px "JetBrains Mono", monospace';
  for (let i = 0; i < 12; i++) {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const bx = 330 + col * 42;
    const by = 14 + row * 34;
    uCtx.fillStyle = '#1b2430';
    uCtx.fillRect(bx, by, 36, 28);
    uCtx.strokeStyle = '#4a5e72';
    uCtx.strokeRect(bx, by, 36, 28);
    uCtx.fillStyle = nums[i] === 'E' ? '#34f595' : nums[i] === 'C' ? '#fbbf24' : '#d2ece0';
    uCtx.fillText(nums[i], bx + 18, by + 14);
  }
  const ufcTex = new THREE.CanvasTexture(ufcCanvas);
  ufcTex.colorSpace = THREE.SRGBColorSpace;
  ufcTex.anisotropy = Math.min(maxAnisotropy, 4);

  // Helper to build crisp Russian/IAF electromechanical standby dial faces
  const makeStandbyDialTex = (kind: 'ias' | 'alt' | 'vsi' | 'rpm') => {
    const dc = document.createElement('canvas');
    dc.width = 256;
    dc.height = 256;
    const ctx = dc.getContext('2d')!;
    ctx.fillStyle = '#0a0f15';
    ctx.fillRect(0, 0, 256, 256);

    // Subtle matte black instrument ring face
    ctx.strokeStyle = '#24303c';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(128, 128, 120, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#e2eef8';
    ctx.fillStyle = '#e2eef8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (kind === 'ias') {
      // US-1600 Airspeed / Mach Indicator (0..16 x100 km/h / kts)
      ctx.font = '700 21px monospace';
      for (let i = 0; i < 16; i++) {
        const ang = -Math.PI * 0.5 + (i / 16) * Math.PI * 2;
        const major = i % 2 === 0;
        const r0 = major ? 86 : 98;
        ctx.lineWidth = major ? 4 : 2;
        ctx.beginPath();
        ctx.moveTo(128 + Math.cos(ang) * r0, 128 + Math.sin(ang) * r0);
        ctx.lineTo(128 + Math.cos(ang) * 114, 128 + Math.sin(ang) * 114);
        ctx.stroke();
        if (major) {
          ctx.fillText(String(i), 128 + Math.cos(ang) * 66, 128 + Math.sin(ang) * 66);
        }
      }
      ctx.font = '700 16px monospace';
      ctx.fillStyle = '#4df5a2';
      ctx.fillText('IAS · M', 128, 168);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 13px monospace';
      ctx.fillText('US-1600', 128, 92);
    } else if (kind === 'alt') {
      // VM-15K Barometric Altimeter
      ctx.font = '700 22px monospace';
      for (let i = 0; i < 20; i++) {
        const ang = -Math.PI * 0.5 + (i / 20) * Math.PI * 2;
        const major = i % 2 === 0;
        const r0 = major ? 86 : 98;
        ctx.lineWidth = major ? 4 : 2;
        ctx.beginPath();
        ctx.moveTo(128 + Math.cos(ang) * r0, 128 + Math.sin(ang) * r0);
        ctx.lineTo(128 + Math.cos(ang) * 114, 128 + Math.sin(ang) * 114);
        ctx.stroke();
        if (major) {
          ctx.fillText(String(i / 2), 128 + Math.cos(ang) * 66, 128 + Math.sin(ang) * 66);
        }
      }
      ctx.fillStyle = '#16212c';
      ctx.fillRect(154, 114, 46, 26);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(154, 114, 46, 26);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 13px monospace';
      ctx.fillText('1013', 177, 128);
      ctx.fillStyle = '#4df5a2';
      ctx.font = '700 15px monospace';
      ctx.fillText('ALT x1K', 128, 168);
    } else if (kind === 'vsi') {
      // DA-200 Vertical Speed & Turn/Slip Indicator (0 at 9 o'clock, +up / -down)
      ctx.font = '700 18px monospace';
      const labels = ['0', '10', '20', '40', '60', '40', '20', '10'];
      for (let i = 0; i < 16; i++) {
        const ang = Math.PI + (i / 16) * Math.PI * 2;
        const major = i % 2 === 0;
        const r0 = major ? 88 : 99;
        ctx.lineWidth = major ? 4 : 2;
        ctx.beginPath();
        ctx.moveTo(128 + Math.cos(ang) * r0, 128 + Math.sin(ang) * r0);
        ctx.lineTo(128 + Math.cos(ang) * 114, 128 + Math.sin(ang) * 114);
        ctx.stroke();
        if (major) {
          const idx = i / 2;
          ctx.fillText(labels[idx], 128 + Math.cos(ang) * 68, 128 + Math.sin(ang) * 68);
        }
      }
      // Curved slip ball inclinometer trough at bottom
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.strokeRect(86, 168, 84, 16);
      ctx.fillStyle = '#e2eef8';
      ctx.beginPath();
      ctx.arc(128, 176, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4df5a2';
      ctx.font = '700 15px monospace';
      ctx.fillText('VSI m/s', 128, 92);
    } else {
      // ITE-2T Dual AL-31FP Engine RPM% Tachometer (0..110% with crimson AB arc!)
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(128, 128, 108, Math.PI * 0.14, Math.PI * 0.42);
      ctx.stroke();

      ctx.strokeStyle = '#e2eef8';
      ctx.font = '700 18px monospace';
      for (let i = 0; i <= 11; i++) {
        const ang = Math.PI * 0.78 + (i / 11) * Math.PI * 1.62;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(128 + Math.cos(ang) * 88, 128 + Math.sin(ang) * 88);
        ctx.lineTo(128 + Math.cos(ang) * 114, 128 + Math.sin(ang) * 114);
        ctx.stroke();
        if (i % 2 === 0 || i === 11) {
          ctx.fillText(String(i * 10), 128 + Math.cos(ang) * 66, 128 + Math.sin(ang) * 66);
        }
      }
      ctx.fillStyle = '#f59e0b';
      ctx.font = '700 15px monospace';
      ctx.fillText('RPM % 1·2', 128, 174);
    }

    const t = new THREE.CanvasTexture(dc);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(maxAnisotropy, 4);
    return t;
  };

  const iasDialTex = makeStandbyDialTex('ias');
  const altDialTex = makeStandbyDialTex('alt');
  const vsiDialTex = makeStandbyDialTex('vsi');
  const rpmDialTex = makeStandbyDialTex('rpm');

  // Dynamic Live IKP-81 Attitude Director Indicator (ADI) Canvas (rotating sky/earth sphere + pitch bars!)
  const adiCanvas = document.createElement('canvas');
  adiCanvas.width = 256;
  adiCanvas.height = 256;
  const adiCtx = adiCanvas.getContext('2d')!;
  const adiDialTex = new THREE.CanvasTexture(adiCanvas);
  adiDialTex.colorSpace = THREE.SRGBColorSpace;
  adiDialTex.anisotropy = Math.min(maxAnisotropy, 4);

  // Dynamic Live Circular Tarang / SPO-15LM RWR Threat Scope Canvas!
  const rwrCanvas = document.createElement('canvas');
  rwrCanvas.width = 256;
  rwrCanvas.height = 256;
  const rwrCtx = rwrCanvas.getContext('2d')!;
  const rwrTex = new THREE.CanvasTexture(rwrCanvas);
  rwrTex.colorSpace = THREE.SRGBColorSpace;
  rwrTex.anisotropy = Math.min(maxAnisotropy, 4);

  // Procedural 512px Authentic Sukhoi Su-30MKI Weathered Blue-Turquoise Anodized Aluminum Panel Texture
  const dashTexCanvas = document.createElement('canvas');
  dashTexCanvas.width = 512;
  dashTexCanvas.height = 512;
  const dCtx = dashTexCanvas.getContext('2d')!;
  const dashGrad = dCtx.createLinearGradient(0, 0, 0, 512);
  dashGrad.addColorStop(0, '#2a4354');
  dashGrad.addColorStop(0.5, '#243a49');
  dashGrad.addColorStop(1, '#1b2c38');
  dCtx.fillStyle = dashGrad;
  dCtx.fillRect(0, 0, 512, 512);
  // Subtle micro-speckle powder-coat military finish + light wear patina
  for (let i = 0; i < 14000; i++) {
    const px = Math.floor(rnd() * 512);
    const py = Math.floor(rnd() * 512);
    const a = 0.03 + rnd() * 0.055;
    dCtx.fillStyle = rnd() > 0.48 ? `rgba(130,174,196,${a})` : `rgba(8,14,20,${a})`;
    dCtx.fillRect(px, py, 2, 2);
  }
  // Machined panel seams with subtle top highlight & bottom crevice shadow + countersunk Dzuz fasteners
  for (const gx of [170, 342]) {
    dCtx.strokeStyle = 'rgba(6,10,15,0.72)';
    dCtx.lineWidth = 2;
    dCtx.beginPath(); dCtx.moveTo(gx, 0); dCtx.lineTo(gx, 512); dCtx.stroke();
    dCtx.strokeStyle = 'rgba(138,180,204,0.22)';
    dCtx.lineWidth = 1;
    dCtx.beginPath(); dCtx.moveTo(gx + 2, 0); dCtx.lineTo(gx + 2, 512); dCtx.stroke();
  }
  for (const gy of [168, 340]) {
    dCtx.strokeStyle = 'rgba(6,10,15,0.72)';
    dCtx.lineWidth = 2;
    dCtx.beginPath(); dCtx.moveTo(0, gy); dCtx.lineTo(512, gy); dCtx.stroke();
    dCtx.strokeStyle = 'rgba(138,180,204,0.20)';
    dCtx.lineWidth = 1;
    dCtx.beginPath(); dCtx.moveTo(0, gy + 2); dCtx.lineTo(512, gy + 2); dCtx.stroke();
    for (let fx = 22; fx < 512; fx += 48) {
      dCtx.fillStyle = 'rgba(8,12,18,0.65)';
      dCtx.beginPath(); dCtx.arc(fx, gy + 10, 3.6, 0, Math.PI * 2); dCtx.fill();
      dCtx.fillStyle = '#687f92';
      dCtx.beginPath(); dCtx.arc(fx, gy + 10, 2.5, 0, Math.PI * 2); dCtx.fill();
      dCtx.strokeStyle = '#0c1118';
      dCtx.lineWidth = 1.1;
      dCtx.beginPath(); dCtx.moveTo(fx - 1.9, gy + 9); dCtx.lineTo(fx + 1.9, gy + 11); dCtx.stroke();
    }
  }
  const sukhoiDashTex = new THREE.CanvasTexture(dashTexCanvas);
  sukhoiDashTex.colorSpace = THREE.SRGBColorSpace;
  sukhoiDashTex.wrapS = THREE.RepeatWrapping;
  sukhoiDashTex.wrapT = THREE.RepeatWrapping;
  sukhoiDashTex.repeat.set(1.6, 1.2);
  sukhoiDashTex.anisotropy = Math.min(maxAnisotropy, 8);

  // Subtle Darkened Aerospace Rear-View Mirror Glass Reflection Texture (deep realistic sky/horizon glint, zero Lego-blue brightness!)
  const mirrorCanvas = document.createElement('canvas');
  mirrorCanvas.width = 256;
  mirrorCanvas.height = 128;
  const mCtx = mirrorCanvas.getContext('2d')!;
  const mGrad = mCtx.createLinearGradient(0, 0, 0, 128);
  mGrad.addColorStop(0.0, '#162944');
  mGrad.addColorStop(0.46, '#395d86');
  mGrad.addColorStop(0.60, '#7292b2');
  mGrad.addColorStop(0.64, '#242e38');
  mGrad.addColorStop(1.0, '#10161d');
  mCtx.fillStyle = mGrad;
  mCtx.fillRect(0, 0, 256, 128);
  // Subtle wispy reflected cloud & crisp curved specular highlight band
  mCtx.fillStyle = 'rgba(210,230,248,0.22)';
  mCtx.beginPath(); mCtx.ellipse(72, 40, 44, 10, 0, 0, Math.PI * 2); mCtx.fill();
  mCtx.beginPath(); mCtx.ellipse(186, 48, 48, 11, 0, 0, Math.PI * 2); mCtx.fill();
  const glareGrad = mCtx.createLinearGradient(0, 0, 256, 128);
  glareGrad.addColorStop(0.0, 'rgba(220,238,255,0.22)');
  glareGrad.addColorStop(0.32, 'rgba(255,255,255,0.02)');
  glareGrad.addColorStop(0.52, 'rgba(220,238,255,0.16)');
  glareGrad.addColorStop(1.0, 'rgba(120,160,200,0.04)');
  mCtx.fillStyle = glareGrad;
  mCtx.fillRect(0, 0, 256, 128);
  mCtx.strokeStyle = 'rgba(18,24,32,0.92)';
  mCtx.lineWidth = 8;
  mCtx.strokeRect(4, 4, 248, 120);
  const mirrorTex = new THREE.CanvasTexture(mirrorCanvas);
  mirrorTex.colorSpace = THREE.SRGBColorSpace;
  mirrorTex.anisotropy = Math.min(maxAnisotropy, 8);

  // Tactile Deep Charcoal Matte Anti-Glare Suede/Carbon Coaming Texture
  const glareTexCanvas = document.createElement('canvas');
  glareTexCanvas.width = 256;
  glareTexCanvas.height = 256;
  const gCtx = glareTexCanvas.getContext('2d')!;
  gCtx.fillStyle = '#0a0d12';
  gCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 16000; i++) {
    const gx = Math.floor(rnd() * 256);
    const gy = Math.floor(rnd() * 256);
    const gv = 9 + Math.floor(rnd() * 14);
    gCtx.fillStyle = `rgb(${gv},${gv + 1},${gv + 2})`;
    gCtx.fillRect(gx, gy, 1.5, 1.5);
  }
  const glareTex = new THREE.CanvasTexture(glareTexCanvas);
  glareTex.colorSpace = THREE.SRGBColorSpace;
  glareTex.wrapS = THREE.RepeatWrapping;
  glareTex.wrapT = THREE.RepeatWrapping;
  glareTex.repeat.set(6, 3);
  glareTex.anisotropy = Math.min(maxAnisotropy, 8);

  // Helper to synthesize crisp mil-spec silkscreened avionics sub-panel faceplates with corner screws
  const makePlacardTex = (
    title: string,
    rows: Array<{ label: string; accent?: string }>,
    w = 256,
    h = 512,
  ): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#131922';
    ctx.fillRect(0, 0, w, h);
    // Fine anodized grain
    for (let i = 0; i < 3000; i++) {
      const gx = Math.floor(rnd() * w);
      const gy = Math.floor(rnd() * h);
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(120,145,170,0.04)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(gx, gy, 2, 2);
    }
    // Outer white mil-spec border & header bar
    ctx.strokeStyle = 'rgba(205,220,235,0.48)';
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = 'rgba(215,230,245,0.12)';
    ctx.fillRect(10, 10, w - 20, 30);
    ctx.fillStyle = '#d8e6f2';
    ctx.font = '700 15px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, w / 2, 26);

    // Corner Dzuz fasteners
    for (const [fx, fy] of [[18, 18], [w - 18, 18], [18, h - 18], [w - 18, h - 18]] as const) {
      ctx.fillStyle = '#5c6b7a';
      ctx.beginPath(); ctx.arc(fx, fy, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#0b1016';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(fx - 3, fy - 2); ctx.lineTo(fx + 3, fy + 2); ctx.stroke();
    }

    const rowSpan = (h - 58) / Math.max(1, rows.length);
    for (let i = 0; i < rows.length; i++) {
      const ry = 48 + i * rowSpan;
      if (i > 0) {
        ctx.strokeStyle = 'rgba(180,200,220,0.16)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(14, ry); ctx.lineTo(w - 14, ry); ctx.stroke();
      }
      ctx.fillStyle = rows[i].accent ?? '#cfe0ee';
      ctx.font = '700 14px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(rows[i].label, 18, ry + rowSpan * 0.52);
      ctx.fillStyle = 'rgba(160,185,205,0.48)';
      ctx.font = '600 10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText('ON / OFF', w - 18, ry + rowSpan * 0.52);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(maxAnisotropy, 4);
    return tex;
  };

  // Dedicated Silkscreened Side Console & Front Cheek Placard Textures
  const leftConsoleLabelTex = makePlacardTex('ENG / ELEC / APU', [
    { label: 'BATT MSTR', accent: '#34f595' },
    { label: 'APU START', accent: '#fbbf24' },
    { label: 'FUEL L', accent: '#34f595' },
    { label: 'FUEL R', accent: '#34f595' },
    { label: 'START L', accent: '#fbbf24' },
    { label: 'START R', accent: '#fbbf24' },
    { label: 'FLOOD LT', accent: '#93c5fd' },
  ], 256, 512);

  const rightConsoleLabelTex = makePlacardTex('AVIONICS / SENSORS', [
    { label: 'AVIONICS', accent: '#34f595' },
    { label: 'N011M RDR', accent: '#34f595' },
    { label: 'OLS-30 IR', accent: '#34f595' },
    { label: 'RWR AUDIO', accent: '#fbbf24' },
    { label: 'WSO COMMS', accent: '#38bdf8' },
    { label: 'SMOKE SEL', accent: '#cbd5e1' },
  ], 256, 512);

  // Illuminated Twin AL-31FP Throttle Quadrant Scale Plate (CUTOFF / IDLE / MIL / MAX AB)
  const thrScaleCanvas = document.createElement('canvas');
  thrScaleCanvas.width = 128;
  thrScaleCanvas.height = 512;
  const tsCtx = thrScaleCanvas.getContext('2d')!;
  tsCtx.fillStyle = '#0f141c';
  tsCtx.fillRect(0, 0, 128, 512);
  tsCtx.strokeStyle = 'rgba(180,200,220,0.32)';
  tsCtx.lineWidth = 2;
  tsCtx.strokeRect(4, 4, 120, 504);
  const thrMarks: Array<{ y: number; text: string; col: string }> = [
    { y: 58, text: 'MAX AB', col: '#f59e0b' },
    { y: 148, text: 'MIL 100', col: '#34f595' },
    { y: 260, text: '75%', col: '#cbd5e1' },
    { y: 365, text: 'IDLE', col: '#94a3b8' },
    { y: 458, text: 'STOP', col: '#ef4444' },
  ];
  for (let y = 40; y <= 470; y += 22) {
    tsCtx.strokeStyle = y <= 150 ? 'rgba(245,158,11,0.55)' : 'rgba(200,220,240,0.35)';
    tsCtx.lineWidth = 2;
    tsCtx.beginPath(); tsCtx.moveTo(8, y); tsCtx.lineTo(28, y); tsCtx.stroke();
  }
  for (const tm of thrMarks) {
    tsCtx.fillStyle = tm.col;
    tsCtx.font = '700 18px monospace';
    tsCtx.textAlign = 'left';
    tsCtx.textBaseline = 'middle';
    tsCtx.fillText(tm.text, 34, tm.y);
  }
  const thrScaleTex = new THREE.CanvasTexture(thrScaleCanvas);
  thrScaleTex.colorSpace = THREE.SRGBColorSpace;
  thrScaleTex.anisotropy = Math.min(maxAnisotropy, 4);

  // --- Materials ---
  // Deep matte anti-glare dark charcoal suede/composite glareshield
  const glareMat = new THREE.MeshStandardMaterial({
    color: 0xb8c0ca,
    map: glareTex,
    bumpMap: leatherBump,
    bumpScale: 0.011,
    roughness: 0.96,
    metalness: 0.04,
    envMapIntensity: 0.08,
  });

  // Authentic Sukhoi Flanker Weathered Matte Blue-Turquoise Anodized Aluminum Dashboard
  const sukhoiDashMat = new THREE.MeshStandardMaterial({
    color: 0xaec8d9,
    map: sukhoiDashTex,
    normalMap: metalPbr.normalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughnessMap: metalPbr.roughnessMap,
    roughness: 0.76,
    metalness: 0.34,
    envMapIntensity: 0.24,
  });

  // Dedicated Isotropic Matte Sukhoi Blue-Grey Hull Sidewall & Console Skirt (ZERO stretched texture lines!)
  const sideWallMat = new THREE.MeshStandardMaterial({
    color: 0x1b2733,
    bumpMap: leatherBump,
    bumpScale: 0.004,
    normalMap: metalPbr.normalMap,
    normalScale: new THREE.Vector2(0.22, 0.22),
    roughness: 0.86,
    metalness: 0.24,
    envMapIntensity: 0.14,
  });

  // Solid dark charcoal inner cockpit tub & sidewall armor lining
  const tubDarkMat = new THREE.MeshStandardMaterial({
    color: 0x161f29,
    bumpMap: brushBump,
    bumpScale: 0.0025,
    roughness: 0.84,
    metalness: 0.28,
    envMapIntensity: 0.16,
  });

  // Darker charcoal structural sub-panel & side bolster alloy
  const panelMetalMat = new THREE.MeshStandardMaterial({
    color: 0x212c38,
    bumpMap: brushBump,
    bumpScale: 0.0028,
    roughness: 0.64,
    metalness: 0.44,
    envMapIntensity: 0.34,
  });

  const switchDeckMat = new THREE.MeshStandardMaterial({
    color: 0xb2c0ce,
    map: consoleTex,
    bumpMap: brushBump,
    bumpScale: 0.0018,
    roughness: 0.50,
    metalness: 0.34,
    envMapIntensity: 0.48,
  });

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x151d26,
    bumpMap: brushBump,
    bumpScale: 0.0030,
    roughness: 0.36,
    metalness: 0.80,
    envMapIntensity: 1.05,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xb8c5d4,
    roughness: 0.22,
    metalness: 0.92,
    envMapIntensity: 1.35,
  });

  const rivetMat = new THREE.MeshStandardMaterial({
    color: 0x7c8a9a,
    roughness: 0.26,
    metalness: 0.88,
  });

  const bezelMat = new THREE.MeshStandardMaterial({
    color: 0x0e131b,
    roughness: 0.38,
    metalness: 0.54,
  });

  const buttonMat = new THREE.MeshStandardMaterial({
    color: 0x2a3545,
    roughness: 0.44,
    metalness: 0.32,
  });

  const redGuardMat = new THREE.MeshStandardMaterial({
    color: 0xc81e1e,
    roughness: 0.36,
    metalness: 0.32,
    envMapIntensity: 0.72,
  });

  const radomeMat = new THREE.MeshStandardMaterial({
    color: 0x252d38,
    roughness: 0.72,
    metalness: 0.24,
    envMapIntensity: 0.44,
  });

  const mirrorMat = new THREE.MeshStandardMaterial({
    color: 0x9ec0e0,
    map: mirrorTex,
    emissiveMap: mirrorTex,
    emissive: new THREE.Color(0x6288b4),
    emissiveIntensity: 0.28,
    roughness: 0.05,
    metalness: 0.92,
    envMapIntensity: 1.55,
  });

  // Subtle dark-tinted optical sheen strictly for recessed analog standby dials (calibrated Standard shader!)
  const instrumentGlassMat = new THREE.MeshStandardMaterial({
    color: 0x182636,
    transparent: true,
    opacity: 0.04,
    roughness: 0.06,
    metalness: 0.25,
    depthWrite: false,
  });

  const accentAmber = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const accentGreen = new THREE.MeshBasicMaterial({ color: 0x34f595 });
  const accentRed = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const accentWhite = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });

  const addCockpitMesh = <T extends THREE.Object3D>(obj: T): T => {
    obj.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = false;
        c.receiveShadow = false;
      }
    });
    root.add(obj);
    return obj;
  };

  // Floodlight illumination uses calibrated emissive modulation on dash/consoles below (zero extra scene PointLights -> zero shader overhead!)

  // Lift cockpit assembly slightly so full dual MFDs, 5 standby dials, RWR & UFC frame cleanly in FOV
  root.position.y = 0.044;

  // Declarative 43-Control Interactive Cockpit Registry + Invisible Layer-1 Hitboxes + Hover Glow Ring
  const controls: CockpitInteractiveControl[] = [];
  const interactableMeshes: THREE.Object3D[] = [];
  const hitboxMat = new THREE.MeshBasicMaterial({ visible: false });
  const hoverRingMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.92,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const hoverRing = new THREE.Mesh(new THREE.RingGeometry(0.017, 0.023, 24), hoverRingMat);
  hoverRing.visible = false;
  hoverRing.renderOrder = 18;
  root.add(hoverRing);

  const registerControl = (
    id: string,
    label: string,
    zone: string,
    x: number,
    y: number,
    z: number,
    hitRadiusM = 0.036,
  ): THREE.Mesh => {
    const clickR = Math.max(0.026, hitRadiusM + 0.006);
    const hb = new THREE.Mesh(new THREE.SphereGeometry(clickR, 8, 8), hitboxMat);
    hb.position.set(x, y, z);
    hb.layers.set(COCKPIT_INTERACTABLE_LAYER);
    hb.userData.controlId = id;
    root.add(hb);
    controls.push({ id, label, zone, x, y, z, hitRadiusM: clickR, hitbox: hb });
    interactableMeshes.push(hb);
    return hb;
  };

  let hoveredControlId: string | null = null;
  const setHoveredControl = (controlId: string | null): void => {
    hoveredControlId = controlId;
    if (!controlId) {
      hoverRing.visible = false;
      return;
    }
    const found = controls.find((c) => c.id === controlId);
    if (!found) {
      hoverRing.visible = false;
      return;
    }
    hoverRing.visible = true;
    hoverRing.position.set(found.x, found.y, found.z + 0.014);
    hoverRing.lookAt(0, 0, 0);
    hoverRing.scale.setScalar(Math.max(0.75, Math.min(1.65, found.hitRadiusM / 0.028)));
  };

  // =========================================================================
  // 1. SCULPTED ANTI-GLARE COAMING ARCH, VISIBLE UFC KEYPAD & ANNUNCIATOR STRIP
  // =========================================================================
  const glareShape = new THREE.Shape();
  glareShape.moveTo(-0.62, -0.018);
  glareShape.lineTo(-0.56, 0.032);
  glareShape.quadraticCurveTo(-0.24, 0.068, 0, 0.074);
  glareShape.quadraticCurveTo(0.24, 0.068, 0.56, 0.032);
  glareShape.lineTo(0.62, -0.018);
  glareShape.closePath();

  const glareGeo = new THREE.ExtrudeGeometry(glareShape, {
    depth: 0.24,
    curveSegments: 52,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.014,
    bevelSegments: 8,
  });
  glareGeo.translate(0, 0, -0.12);
  glareGeo.computeVertexNormals();
  const glareshield = new THREE.Mesh(glareGeo, glareMat);
  glareshield.position.set(0, -0.148, -0.84);
  glareshield.rotation.x = 0.05;
  addCockpitMesh(glareshield);

  // Molded glare-hood coaming ribs & machined metallic lip trim with flush hex rivets
  for (const rx of [-0.28, 0.28]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.012, 0.24), bezelMat);
    rib.position.set(rx, -0.088, -0.84);
    addCockpitMesh(rib);
  }
  const glareLipTrim = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.008, 0.014), frameMat);
  glareLipTrim.position.set(0, -0.088, -0.715);
  addCockpitMesh(glareLipTrim);
  for (let gx = -0.46; gx <= 0.461; gx += 0.115) {
    const gBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.006, 6), rivetMat);
    gBolt.rotation.x = Math.PI / 2;
    gBolt.position.set(gx, -0.088, -0.707);
    root.add(gBolt);
  }

  // Illuminated Thales/IAF Up-Front Controller (UFC) Panel proudly visible directly beneath HUD glareshield lip!
  const ufcHousing = new THREE.Mesh(new THREE.BoxGeometry(0.210, 0.054, 0.026), bezelMat);
  ufcHousing.position.set(0, -0.162, -0.692);
  ufcHousing.rotation.x = -0.16;
  const ufcFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.198, 0.046),
    new THREE.MeshStandardMaterial({
      map: ufcTex,
      emissiveMap: ufcTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.85,
      roughness: 0.26,
      metalness: 0.14,
    }),
  );
  ufcFace.position.set(0, -0.162, -0.678);
  ufcFace.rotation.x = -0.16;
  addCockpitMesh(ufcHousing);
  addCockpitMesh(ufcFace);

  // Live-illuminated caution/warning annunciator strip with crisp backlit legends flanking the UFC!
  // [0: ARM, 1: RWR, 2: WEP, 3: MASTER, 4: PULL, 5: BRK, 6: GEAR]
  const annunciatorMats: THREE.MeshStandardMaterial[] = [];
  const annBaseColors = [0x10b981, 0xf59e0b, 0xf59e0b, 0xef4444, 0xef4444, 0xf59e0b, 0x10b981];
  const annLabels = ['ARM', 'RWR', 'WEP', 'MSTR', 'PULL', 'BRK', 'GEAR'];
  const annCss = ['#34f595', '#fbbf24', '#fbbf24', '#ff4d4d', '#ff4d4d', '#fbbf24', '#34f595'];
  const annOffsetsX = [-0.28, -0.225, -0.17, 0.0, 0.17, 0.225, 0.28];
  for (let i = 0; i < 7; i++) {
    const col = annBaseColors[i];
    const ac = document.createElement('canvas');
    ac.width = 128;
    ac.height = 48;
    const actx = ac.getContext('2d')!;
    actx.fillStyle = '#0c1016';
    actx.fillRect(0, 0, 128, 48);
    actx.strokeStyle = annCss[i];
    actx.lineWidth = 3;
    actx.strokeRect(4, 4, 120, 40);
    actx.fillStyle = annCss[i];
    actx.font = '700 24px monospace';
    actx.textAlign = 'center';
    actx.textBaseline = 'middle';
    actx.fillText(annLabels[i], 64, 25);
    const annTex = new THREE.CanvasTexture(ac);
    annTex.colorSpace = THREE.SRGBColorSpace;

    const annMat = new THREE.MeshStandardMaterial({
      color: 0x1a2028,
      map: annTex,
      emissiveMap: annTex,
      emissive: col,
      emissiveIntensity: 0.24,
      roughness: 0.18,
      metalness: 0.15,
    });
    annunciatorMats.push(annMat);
    const ax = annOffsetsX[i];
    const ay = i === 3 ? -0.122 : -0.150;
    const az = i === 3 ? -0.692 : -0.694;
    const annHousing = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.017, 0.014), bezelMat);
    annHousing.position.set(ax, ay, az);
    const ann = new THREE.Mesh(new THREE.PlaneGeometry(0.036, 0.012), annMat);
    ann.position.set(ax, ay, az + 0.0085);
    root.add(annHousing, ann);
  }

  // Register Glareshield & UFC Interactive Pushbuttons (Zone D — 9 controls)
  registerControl('master_caution', 'MASTER CAUTION RESET', 'GLARESHIELD', 0.0, -0.122, -0.684, 0.028);
  registerControl('hud_mode', 'HUD MODE (NAV/A-A/LND)', 'UFC', -0.072, -0.162, -0.674, 0.022);
  registerControl('hud_declutter', 'HUD DECLUTTER', 'UFC', -0.036, -0.162, -0.674, 0.022);
  registerControl('hud_brightness', 'HUD BRIGHTNESS', 'UFC', 0.0, -0.162, -0.674, 0.022);
  registerControl('ap_sas', 'SAS STABILIZER', 'UFC', 0.036, -0.162, -0.674, 0.022);
  registerControl('ap_alt_hold', 'ALTITUDE HOLD AP', 'UFC', 0.072, -0.162, -0.674, 0.022);

  // 3 Tactile Illuminated Glareshield Aerobatic Director Pushbuttons with Crisp Backlit Legends (COBRA / KULBIT / SKIM)
  const glareTrickDefs: Array<{ id: string; label: string; short: string; x: number; hex: number; css: string }> = [
    { id: 'trick_cobra', label: 'PUGACHEV COBRA', short: 'COBRA', x: -0.148, hex: 0xf59e0b, css: '#fbbf24' },
    { id: 'trick_kulbit', label: 'FROLOV KULBIT', short: 'KULBIT', x: 0.148, hex: 0x38bdf8, css: '#38bdf8' },
    { id: 'trick_skim', label: 'GROUND SKIM', short: 'SKIM', x: 0.212, hex: 0x34f595, css: '#34f595' },
  ];
  for (const td of glareTrickDefs) {
    const gc = document.createElement('canvas');
    gc.width = 128;
    gc.height = 48;
    const gctx = gc.getContext('2d')!;
    gctx.fillStyle = '#0d1219';
    gctx.fillRect(0, 0, 128, 48);
    gctx.strokeStyle = td.css;
    gctx.lineWidth = 3;
    gctx.strokeRect(4, 4, 120, 40);
    gctx.fillStyle = td.css;
    gctx.font = '700 22px monospace';
    gctx.textAlign = 'center';
    gctx.textBaseline = 'middle';
    gctx.fillText(td.short, 64, 25);
    const gTex = new THREE.CanvasTexture(gc);
    gTex.colorSpace = THREE.SRGBColorSpace;

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.017, 0.014), bezelMat);
    cap.position.set(td.x, -0.104, -0.708);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(0.036, 0.012),
      new THREE.MeshStandardMaterial({
        map: gTex,
        emissiveMap: gTex,
        emissive: new THREE.Color(td.hex),
        emissiveIntensity: 0.72,
        roughness: 0.25,
      }),
    );
    face.position.set(td.x, -0.104, -0.700);
    root.add(cap, face);
    registerControl(td.id, td.label, 'GLARESHIELD', td.x, -0.104, -0.704, 0.026);
  }

  // =========================================================================
  // 2. SEALED SUKHOI BLUE-GREY COCKPIT TUB, DASHBOARD + 5 LIVE STANDBY GAUGES + TARANG RWR
  // =========================================================================
  // Completely enclosed fuselage cockpit tub (floor pan, full front bulkhead, lower footwell shroud & corner gussets -> ZERO gaps!)
  const tubFloor = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.08, 1.80), tubDarkMat);
  tubFloor.position.set(0, -0.58, -0.24);
  addCockpitMesh(tubFloor);

  const frontBulkhead = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.42, 0.10), tubDarkMat);
  frontBulkhead.position.set(0, -0.44, -0.92);
  addCockpitMesh(frontBulkhead);

  // Dark matte lower knee-well panel beneath left/right MFDs so zero bright panel seams distract under screens
  const lowerKneePanel = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.26, 0.16), tubDarkMat);
  lowerKneePanel.position.set(0, -0.535, -0.785);
  lowerKneePanel.rotation.x = -0.14;
  addCockpitMesh(lowerKneePanel);

  // Armored corner gusset baffles sealing the triangular junctions flush beneath glareshield & canopy sills
  for (const gx of [-0.58, 0.58]) {
    const cornerSeal = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.32), tubDarkMat);
    cornerSeal.position.set(gx, -0.30, -0.78);
    addCockpitMesh(cornerSeal);
  }

  const mainDash = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.38, 0.14), sukhoiDashMat);
  mainDash.position.set(0, -0.365, -0.84);
  mainDash.rotation.x = -0.14;
  addCockpitMesh(mainDash);

  // Machined structural sub-panel trim frames & hex bolts on Sukhoi dash for authentic aircraft metal depth
  for (const sx of [-0.46, 0.46]) {
    const cheekPanel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.40, 0.05), panelMetalMat);
    cheekPanel.position.set(sx, -0.35, -0.775);
    cheekPanel.rotation.set(-0.14, sx < 0 ? 0.16 : -0.16, 0);
    addCockpitMesh(cheekPanel);
  }
  for (const bx of [-0.52, -0.37, -0.10, 0.10, 0.37, 0.52]) {
    for (const by of [-0.19, -0.44]) {
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.008, 6), rivetMat);
      bolt.rotation.x = Math.PI / 2;
      bolt.position.set(bx, by, -0.768);
      root.add(bolt);
    }
  }

  // Dark recessed center instrument pedestal housing ALL 5 electromechanical Russian standby gauges (100% unobstructed!)
  const centerPedestal = new THREE.Mesh(new THREE.BoxGeometry(0.186, 0.255, 0.048), bezelMat);
  centerPedestal.position.set(0, -0.315, -0.764);
  centerPedestal.rotation.x = -0.14;
  addCockpitMesh(centerPedestal);

  // Helper to mount a lathe-turned analog standby dial with glass lens and live needle(s)
  const dialRingGeo = new THREE.TorusGeometry(0.031, 0.0048, 10, 26);
  const dialFaceGeo = new THREE.CircleGeometry(0.030, 26);
  const dialSmallRingGeo = new THREE.TorusGeometry(0.027, 0.0042, 10, 24);
  const dialSmallFaceGeo = new THREE.CircleGeometry(0.026, 24);

  const mountStandbyGauge = (
    x: number,
    y: number,
    z: number,
    tex: THREE.CanvasTexture,
    small: boolean,
    needleKind: 'none' | 'single' | 'dual',
  ): THREE.Mesh[] => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.x = -0.14;

    const ring = new THREE.Mesh(small ? dialSmallRingGeo : dialRingGeo, frameMat);
    const faceMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.72,
      roughness: 0.12,
      metalness: 0.18,
    });
    const face = new THREE.Mesh(small ? dialSmallFaceGeo : dialFaceGeo, faceMat);
    face.position.z = -0.002;
    // Convex optical cover glass & 4 corner mounting screws around every standby dial
    const glass = new THREE.Mesh(small ? dialSmallFaceGeo : dialFaceGeo, instrumentGlassMat);
    glass.position.z = 0.0058;
    const screwOff = small ? 0.023 : 0.0265;
    for (const [sx, sy] of [[-screwOff, screwOff], [screwOff, screwOff], [-screwOff, -screwOff], [screwOff, -screwOff]] as const) {
      const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.0020, 0.0020, 0.003, 6), rivetMat);
      sc.rotation.x = Math.PI / 2;
      sc.position.set(sx, sy, 0.002);
      g.add(sc);
    }
    g.add(ring, face, glass);

    const needles: THREE.Mesh[] = [];
    if (needleKind !== 'none') {
      const len = small ? 0.019 : 0.022;
      const n1Geo = new THREE.BoxGeometry(0.0028, len, 0.002);
      n1Geo.translate(0, len * 0.36, 0);
      const n1 = new THREE.Mesh(n1Geo, accentWhite);
      n1.position.z = 0.003;
      g.add(n1);
      needles.push(n1);

      if (needleKind === 'dual') {
        const n2Geo = new THREE.BoxGeometry(0.0024, len * 0.85, 0.002);
        n2Geo.translate(0, len * 0.32, 0);
        const n2 = new THREE.Mesh(n2Geo, accentAmber);
        n2.position.z = 0.0045;
        g.add(n2);
        needles.push(n2);
      }
      // Center brass/matte cap
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0036, 0.003, 10), bezelMat);
      cap.rotation.x = Math.PI / 2;
      cap.position.z = 0.005;
      g.add(cap);
    }

    addCockpitMesh(g);
    return needles;
  };

  // 1. IKP-81 Live Attitude Director Indicator (top-center pedestal — rotating canvas sphere!)
  mountStandbyGauge(0, -0.232, -0.736, adiDialTex, false, 'none');
  // 2. US-1600 Airspeed / Mach Indicator (mid-left pedestal)
  const iasNeedle = mountStandbyGauge(-0.047, -0.296, -0.728, iasDialTex, true, 'single')[0];
  // 3. VM-15K Barometric Altimeter (mid-right pedestal)
  const altNeedle = mountStandbyGauge(0.047, -0.296, -0.728, altDialTex, true, 'single')[0];
  // 4. DA-200 Vertical Speed Indicator (lower-left pedestal)
  const vsiNeedle = mountStandbyGauge(-0.047, -0.358, -0.720, vsiDialTex, true, 'single')[0];
  // 5. ITE-2T Twin AL-31FP Engine RPM% Tachometer (lower-right pedestal — dual needles 1 & 2!)
  const rpmNeedles = mountStandbyGauge(0.047, -0.358, -0.720, rpmDialTex, true, 'dual');

  // Dedicated Circular Tarang / SPO-15LM RWR Threat Azimuth Scope (Upper-Right Sub-Panel beside Right MFD!)
  const rwrGroup = new THREE.Group();
  rwrGroup.position.set(0.415, -0.228, -0.746);
  rwrGroup.rotation.set(-0.14, -0.18, 0);
  const rwrBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.024, 24), bezelMat);
  rwrBezel.rotation.x = Math.PI / 2;
  const rwrRim = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.0052, 10, 28), frameMat);
  rwrRim.position.z = 0.011;
  const rwrScreen = new THREE.Mesh(
    new THREE.CircleGeometry(0.043, 28),
    new THREE.MeshBasicMaterial({ map: rwrTex }),
  );
  rwrScreen.position.z = 0.0125;
  rwrGroup.add(rwrBezel, rwrRim, rwrScreen);
  addCockpitMesh(rwrGroup);

  // =========================================================================
  // 3. ICONIC HARDWARE: WHEELED GEAR LEVER + 3-GREEN LAMPS + RED-GUARDED MASTER ARM
  // =========================================================================
  // Left-side Wheeled Landing Gear Lever + 3-Green Gear Status Lamps (Left of Left MFD!)
  const gearPanel = new THREE.Group();
  gearPanel.position.set(-0.415, -0.268, -0.744);
  gearPanel.rotation.set(-0.14, 0.18, 0);
  const gearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.115, 0.014), bezelMat);
  gearPanel.add(gearPlate);

  // 3-Green Landing Gear Position Lamps (Nose, Left Main, Right Main)
  const gearLampMats: THREE.MeshStandardMaterial[] = [];
  for (const [gx, gy] of [[0, 0.036], [-0.018, 0.018], [0.018, 0.018]] as const) {
    const lMat = new THREE.MeshStandardMaterial({
      color: 0x091610,
      emissive: 0x22ff88,
      emissiveIntensity: 1.5,
      roughness: 0.22,
    });
    gearLampMats.push(lMat);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.008, 12), lMat);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(gx, gy, 0.009);
    gearPanel.add(lamp);
  }

  // Animated Mechanical Landing Gear Lever with miniature wheel-shaped grip!
  const gearLeverPivot = new THREE.Group();
  gearLeverPivot.position.set(0, -0.022, 0.008);
  const gearShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.044, 8), chromeMat);
  gearShaft.rotation.x = Math.PI / 2;
  gearShaft.position.z = 0.022;
  const gearWheelTire = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.010, 16), glareMat);
  gearWheelTire.rotation.z = Math.PI / 2;
  gearWheelTire.position.set(0, 0, 0.044);
  const gearWheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.012, 12), accentWhite);
  gearWheelHub.rotation.z = Math.PI / 2;
  gearWheelHub.position.set(0, 0, 0.044);
  gearLeverPivot.add(gearShaft, gearWheelTire, gearWheelHub);
  gearPanel.add(gearLeverPivot);
  addCockpitMesh(gearPanel);

  // Right-side Flip-Up Red-Guarded Master Arm Toggle Switch (Below Tarang RWR!)
  const armPanel = new THREE.Group();
  armPanel.position.set(0.415, -0.328, -0.735);
  armPanel.rotation.set(-0.14, -0.18, 0);
  const armPlate = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.074, 0.014), bezelMat);
  armPanel.add(armPlate);

  const armGuardPivot = new THREE.Group();
  armGuardPivot.position.set(0, 0.018, 0.008);
  const armGuardCover = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.036, 0.018), redGuardMat);
  armGuardCover.position.set(0, -0.016, 0.012);
  armGuardPivot.add(armGuardCover);
  armPanel.add(armGuardPivot);

  const armSwitchPivot = new THREE.Group();
  armSwitchPivot.position.set(0, -0.002, 0.008);
  const armBat = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0044, 0.026, 8), chromeMat);
  armBat.rotation.x = Math.PI / 2;
  armBat.position.z = 0.013;
  armSwitchPivot.add(armBat);
  armPanel.add(armSwitchPivot);

  const armLedMat = new THREE.MeshStandardMaterial({
    color: 0x1a0808,
    emissive: 0xef4444,
    emissiveIntensity: 1.4,
    roughness: 0.25,
  });
  const armLed = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.009, 0.006), armLedMat);
  armLed.position.set(0, -0.026, 0.009);
  armPanel.add(armLed);
  addCockpitMesh(armPanel);

  // Register Left Front Flight Controls (Zone C — Gear, Flaps, Brakes, Tailhook, Airbrake)
  registerControl('gear_lever', 'LANDING GEAR LEVER', 'LEFT FRONT', -0.415, -0.290, -0.712, 0.034);

  // Sculpted 3-Position Flaps Selector Panel below Gear Lever
  const flapsPivot = new THREE.Group();
  flapsPivot.position.set(-0.415, -0.358, -0.728);
  flapsPivot.rotation.set(-0.14, 0.18, 0);
  const flapsPlate = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.052, 0.014), bezelMat);
  const flapsBat = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0046, 0.032, 8), chromeMat);
  flapsBat.rotation.x = Math.PI / 2;
  flapsBat.position.z = 0.016;
  const flapsTip = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.008, 0.012), accentAmber);
  flapsTip.position.z = 0.032;
  const flapsLeverPivot = new THREE.Group();
  flapsLeverPivot.add(flapsBat, flapsTip);
  flapsPivot.add(flapsPlate, flapsLeverPivot);
  addCockpitMesh(flapsPivot);
  registerControl('flaps_lever', 'FLAPS (UP/COMBAT/LND)', 'LEFT FRONT', -0.415, -0.358, -0.712, 0.030);

  // Parking / Wheel Brake Yellow T-Handle
  const brakeGroup = new THREE.Group();
  brakeGroup.position.set(-0.415, -0.416, -0.722);
  brakeGroup.rotation.set(-0.14, 0.18, 0);
  const brakeStem = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.032, 8), chromeMat);
  brakeStem.rotation.x = Math.PI / 2;
  const brakeHandle = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.010, 0.010), accentAmber);
  brakeHandle.position.z = 0.018;
  brakeGroup.add(brakeStem, brakeHandle);
  addCockpitMesh(brakeGroup);
  registerControl('parking_brake', 'PARKING / WHEEL BRAKE', 'LEFT FRONT', -0.415, -0.416, -0.710, 0.028);

  // Tailhook & Airbrake Override Toggles on outer left cheek
  const airbrakeBat = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0042, 0.026, 8), chromeMat);
  airbrakeBat.position.set(-0.482, -0.285, -0.735);
  airbrakeBat.rotation.x = Math.PI / 2;
  const tailhookBat = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0042, 0.026, 8), chromeMat);
  tailhookBat.position.set(-0.482, -0.345, -0.730);
  tailhookBat.rotation.x = Math.PI / 2;
  root.add(airbrakeBat, tailhookBat);
  registerControl('airbrake_switch', 'SPEEDBRAKE OVERRIDE', 'LEFT FRONT', -0.482, -0.285, -0.722, 0.026);
  registerControl('tailhook', 'CARRIER TAILHOOK', 'LEFT FRONT', -0.482, -0.345, -0.718, 0.026);

  // Register Right Front Weapons Panel (Zone E — 2-Step Red Guard + Master Arm + Weapon + Radar Rotary + ECM + Jettison)
  registerControl('master_arm_guard', 'MASTER ARM RED GUARD', 'RIGHT FRONT', 0.415, -0.312, -0.712, 0.024);
  registerControl('master_arm_switch', 'MASTER ARM TOGGLE', 'RIGHT FRONT', 0.415, -0.342, -0.712, 0.024);

  const weaponBat = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0042, 0.026, 8), chromeMat);
  weaponBat.position.set(0.480, -0.295, -0.732);
  weaponBat.rotation.x = Math.PI / 2;
  const radarKnobPivot = new THREE.Group();
  radarKnobPivot.position.set(0.480, -0.348, -0.728);
  const radarKnobCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.016, 12), frameMat);
  radarKnobCyl.rotation.x = Math.PI / 2;
  const radarKnobPtr = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.013, 0.006), accentWhite);
  radarKnobPtr.position.set(0, 0.004, 0.009);
  radarKnobPivot.add(radarKnobCyl, radarKnobPtr);

  const ecmBat = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0042, 0.026, 8), chromeMat);
  ecmBat.position.set(0.415, -0.398, -0.722);
  ecmBat.rotation.x = Math.PI / 2;
  const jettGuardPivot = new THREE.Group();
  jettGuardPivot.position.set(0.480, -0.398, -0.722);
  const jettGuard = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.028, 0.014), redGuardMat);
  jettGuard.position.z = 0.008;
  jettGuardPivot.add(jettGuard);
  root.add(weaponBat, radarKnobPivot, ecmBat, jettGuardPivot);

  registerControl('weapon_select', 'WEAPON SEL (R-73/R-77)', 'RIGHT FRONT', 0.480, -0.295, -0.720, 0.026);
  registerControl('radar_mode', 'RADAR MODE (OFF/SRC/TWS/ACM)', 'RIGHT FRONT', 0.480, -0.348, -0.716, 0.028);
  registerControl('ecm_auto', 'ECM AUTO-FLARE JAMMER', 'RIGHT FRONT', 0.415, -0.398, -0.712, 0.026);
  registerControl('jettison_guard', 'EMERGENCY JETTISON', 'RIGHT FRONT', 0.480, -0.398, -0.712, 0.026);

  // =========================================================================
  // 4. SEALED SOLID SIDE CONSOLES, INNER FUSELAGE SIDEWALLS & 13 LIVE CONSOLE SWITCHES
  // =========================================================================
  const toggleGeo = new THREE.CylinderGeometry(0.0028, 0.0038, 0.024, 8);
  const leftConsoleControls: Array<{ id: string; label: string }> = [
    { id: 'battery_master', label: 'BATTERY MASTER PWR' },
    { id: 'apu_start', label: 'APU AUX POWER START' },
    { id: 'fuel_left', label: 'LEFT AL-31FP FUEL' },
    { id: 'fuel_right', label: 'RIGHT AL-31FP FUEL' },
    { id: 'start_left', label: 'LEFT ENG STARTER' },
    { id: 'start_right', label: 'RIGHT ENG STARTER' },
    { id: 'flood_light', label: 'COCKPIT FLOODLIGHT' },
  ];
  const rightConsoleControls: Array<{ id: string; label: string }> = [
    { id: 'avionics_bus', label: 'AVIONICS & HUD BUS' },
    { id: 'radar_power', label: 'N011M RADAR POWER' },
    { id: 'irst_power', label: 'OLS-30 IRST OPTICS' },
    { id: 'rwr_audio', label: 'TARANG RWR AUDIO' },
    { id: 'wso_ptt', label: 'WSO GARUDA-2 COMMS' },
    { id: 'smoke_mode', label: 'AIRSHOW SMOKE SEL' },
  ];
  const consoleSwitchRefs = new Map<string, { bat: THREE.Mesh; ledMat: THREE.MeshStandardMaterial }>();

  for (const side of [-1, 1] as const) {
    // Solid armored inner fuselage sidewall sealing completely from floor (-0.64) right up to canopy sill (-0.15) -> ZERO gaps!
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.54, 1.72), tubDarkMat);
    sideWall.position.set(side * 0.675, -0.39, -0.26);
    addCockpitMesh(sideWall);

    // Upper slanted Sukhoi inner coaming wall
    const upperWall = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.17, 1.56), sideWallMat);
    upperWall.position.set(side * 0.635, -0.235, -0.26);
    upperWall.rotation.z = side * 0.16;
    addCockpitMesh(upperWall);

    // Structural armored vertical cockpit longeron ribs & canopy lock latch levers along inner walls
    for (let r = 0; r < 4; r++) {
      const ribZ = -0.66 + r * 0.24;
      const wallRib = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.16, 0.026), frameMat);
      wallRib.position.set(side * 0.592, -0.238, ribZ);
      wallRib.rotation.z = side * 0.16;
      addCockpitMesh(wallRib);
    }
    const latchBase = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.024, 0.095), frameMat);
    latchBase.position.set(side * 0.60, -0.195, -0.44);
    const latchHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.065, 8), chromeMat);
    latchHandle.rotation.x = Math.PI / 2;
    latchHandle.position.set(side * 0.585, -0.195, -0.42);
    addCockpitMesh(latchBase);
    addCockpitMesh(latchHandle);

    // Solid side console body
    const consoleMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 1.48), sideWallMat);
    consoleMesh.position.set(side * 0.535, -0.46, -0.30);
    addCockpitMesh(consoleMesh);

    const deckPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 1.28), switchDeckMat);
    deckPlate.rotation.set(-Math.PI / 2, 0, 0);
    deckPlate.position.set(side * 0.53, -0.278, -0.30);
    addCockpitMesh(deckPlate);

    // Crisp backlit silkscreened console placard plate mounted flush along each side console switch bay
    const consolePlacardTex = side === -1 ? leftConsoleLabelTex : rightConsoleLabelTex;
    const consolePlacardMat = new THREE.MeshStandardMaterial({
      map: consolePlacardTex,
      emissiveMap: consolePlacardTex,
      emissive: new THREE.Color(0xc8e8ff),
      emissiveIntensity: 0.42,
      roughness: 0.44,
      metalness: 0.22,
    });
    const consolePlacard = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.84), consolePlacardMat);
    consolePlacard.rotation.set(-Math.PI / 2, 0, 0);
    consolePlacard.position.set(side * 0.525, -0.2765, -0.42);
    addCockpitMesh(consolePlacard);

    const innerAvionicsPanel = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.14, 1.18), panelMetalMat);
    innerAvionicsPanel.position.set(side * 0.382, -0.365, -0.32);
    innerAvionicsPanel.rotation.z = side * -0.10;
    addCockpitMesh(innerAvionicsPanel);

    const sideTrim = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.042, 1.38), frameMat);
    sideTrim.position.set(side * 0.40, -0.282, -0.30);
    addCockpitMesh(sideTrim);

    // Real Individually Named & Animated Su-30MKI Side-Console Toggle Switches with Hex Collars & Guard Fences!
    const defs = side === -1 ? leftConsoleControls : rightConsoleControls;
    const zoneLabel = side === -1 ? 'LEFT CONSOLE' : 'RIGHT CONSOLE';
    const hexCollarGeo = new THREE.CylinderGeometry(0.0068, 0.0074, 0.008, 6);
    for (let i = 0; i < defs.length; i++) {
      const def = defs[i];
      const zPos = -0.74 + i * 0.115;
      const sx = side * 0.51;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.012, 0.062), bezelMat);
      cap.position.set(sx, -0.274, zPos);
      const collar = new THREE.Mesh(hexCollarGeo, chromeMat);
      collar.position.set(sx, -0.266, zPos - 0.01);
      const bat = new THREE.Mesh(toggleGeo, chromeMat);
      bat.position.set(sx, -0.254, zPos - 0.01);
      // Protective metallic U-guard fence rails flanking critical power & fuel toggles
      if (i === 0 || i === 2 || i === 3) {
        for (const gx of [-0.014, 0.014]) {
          const fence = new THREE.Mesh(new THREE.BoxGeometry(0.0026, 0.016, 0.028), rivetMat);
          fence.position.set(sx + gx, -0.262, zPos - 0.01);
          root.add(fence);
        }
      }
      const rotary = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.012, 0.014, 12), frameMat);
      rotary.position.set(side * 0.568, -0.268, zPos);
      const rotaryStripe = new THREE.Mesh(new THREE.BoxGeometry(0.0024, 0.004, 0.009), accentWhite);
      rotaryStripe.position.set(side * 0.568, -0.260, zPos - 0.003);
      const ledMat = new THREE.MeshStandardMaterial({
        color: 0x0c1412,
        emissive: i === 1 || i === 4 || i === 5 ? 0xf59e0b : 0x34f595,
        emissiveIntensity: 0.12,
        roughness: 0.25,
      });
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.006, 0.009), ledMat);
      led.position.set(sx, -0.266, zPos + 0.019);
      root.add(cap, collar, bat, rotary, rotaryStripe, led);
      consoleSwitchRefs.set(def.id, { bat, ledMat });
      registerControl(def.id, def.label, zoneLabel, sx, -0.254, zPos, 0.038);
    }
  }
  registerControl('canopy_latch', 'CANOPY OPEN / LOCK', 'LEFT SILL', -0.585, -0.195, -0.42, 0.038);
  // Sleek ribbed OBOGS oxygen supply conduit hose tucked realistically down along lower right sill
  const oxyHose = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 0.85, 10), glareMat);
  oxyHose.rotation.x = Math.PI / 2;
  oxyHose.position.set(0.618, -0.256, -0.28);
  addCockpitMesh(oxyHose);
  for (let oz = -0.64; oz <= 0.08; oz += 0.042) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0108, 0.0018, 6, 12), frameMat);
    ring.position.set(0.618, -0.256, oz);
    root.add(ring);
  }

  // Twin Machined Aluminum Throttle Detent Rails + Illuminated CUTOFF / IDLE / MIL / MAX AB Scale Plate
  const railSlot = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.018, 0.35), frameMat);
  railSlot.position.set(-0.445, -0.286, -0.52);
  addCockpitMesh(railSlot);
  for (const rx of [-0.028, 0.028]) {
    const groove = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.020, 0.31), glareMat);
    groove.position.set(-0.445 + rx, -0.284, -0.52);
    addCockpitMesh(groove);
  }
  const thrScalePlate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.056, 0.30),
    new THREE.MeshStandardMaterial({
      map: thrScaleTex,
      emissiveMap: thrScaleTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.55,
      roughness: 0.38,
      metalness: 0.18,
    }),
  );
  thrScalePlate.rotation.set(-Math.PI / 2, 0, 0);
  thrScalePlate.position.set(-0.365, -0.275, -0.52);
  addCockpitMesh(thrScalePlate);

  // =========================================================================
  // 5. RIVETED 3-MIRROR SUKHOI CANOPY ARCH, AOA INDEXER POD & K-36DM EJECTION LOOP
  // =========================================================================
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.028, 12, 42, Math.PI), frameMat);
  bow.position.set(0, -0.17, -0.72);
  bow.rotation.x = -0.16;
  addCockpitMesh(bow);

  const innerBow = new THREE.Mesh(new THREE.TorusGeometry(0.624, 0.012, 8, 38, Math.PI), glareMat);
  innerBow.position.set(0, -0.17, -0.70);
  innerBow.rotation.x = -0.16;
  addCockpitMesh(innerBow);

  // 19 Machined Hex Canopy Arch Rivets
  const bowRivetGeo = new THREE.CylinderGeometry(0.0042, 0.0042, 0.0075, 6);
  bowRivetGeo.rotateX(Math.PI / 2);
  for (let r = 1; r <= 19; r++) {
    const theta = (r / 20) * Math.PI;
    const rx = Math.cos(theta) * 0.648;
    const ry = -0.17 + Math.sin(theta) * 0.648;
    const rivet = new THREE.Mesh(bowRivetGeo, rivetMat);
    rivet.position.set(rx, ry, -0.688 + Math.sin(theta) * -0.104);
    root.add(rivet);
  }

  // Sculpted Aerospace Rounded-Bevel Sukhoi Rear-View Mirrors with Ball-Joint Stems (replaces boxy placeholders!)
  const makeMirrorPodGeo = (w: number, h: number): THREE.ExtrudeGeometry => {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const r = Math.min(hw, hh) * 0.42;
    const s = new THREE.Shape();
    s.moveTo(-hw + r, -hh);
    s.lineTo(hw - r, -hh);
    s.quadraticCurveTo(hw, -hh, hw, -hh + r);
    s.lineTo(hw, hh - r);
    s.quadraticCurveTo(hw, hh, hw - r, hh);
    s.lineTo(-hw + r, hh);
    s.quadraticCurveTo(-hw, hh, -hw, hh - r);
    s.lineTo(-hw, -hh + r);
    s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.011,
      bevelEnabled: true,
      bevelThickness: 0.0035,
      bevelSize: 0.003,
      bevelSegments: 3,
      curveSegments: 10,
    });
    geo.translate(0, 0, -0.006);
    return geo;
  };
  const mirrorConfigs: Array<{ pos: [number, number, number]; rot: [number, number, number]; w: number; h: number; stemLen: number }> = [
    { pos: [-0.36, 0.214, -0.68], rot: [0.10, 0.24, 0.24], w: 0.088, h: 0.038, stemLen: 0.056 },
    { pos: [0.0, 0.244, -0.65], rot: [0.12, 0.0, 0.0], w: 0.096, h: 0.034, stemLen: 0.088 },
    { pos: [0.36, 0.214, -0.68], rot: [0.10, -0.24, -0.24], w: 0.088, h: 0.038, stemLen: 0.056 },
  ];
  for (const mc of mirrorConfigs) {
    const mGroup = new THREE.Group();
    mGroup.position.set(mc.pos[0], mc.pos[1], mc.pos[2]);
    mGroup.rotation.set(mc.rot[0], mc.rot[1], mc.rot[2]);
    const mHousing = new THREE.Mesh(makeMirrorPodGeo(mc.w, mc.h), frameMat);
    const mGasket = new THREE.Mesh(new THREE.BoxGeometry(mc.w - 0.006, mc.h - 0.006, 0.012), bezelMat);
    mGasket.position.z = 0.003;
    const mGlass = new THREE.Mesh(new THREE.PlaneGeometry(mc.w - 0.014, mc.h - 0.012), mirrorMat);
    mGlass.position.z = 0.0098;
    const mBall = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 10, 10), bezelMat);
    mBall.position.set(0, mc.h * 0.5 + 0.003, -0.004);
    const mBracket = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0042, mc.stemLen, 8), frameMat);
    mBracket.position.set(0, mc.h * 0.5 + mc.stemLen * 0.5, -0.004);
    mGroup.add(mHousing, mGasket, mGlass, mBall, mBracket);
    addCockpitMesh(mGroup);
  }

  for (const side of [-1, 1] as const) {
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.048, 1.50), frameMat);
    sill.position.set(side * 0.65, -0.175, -0.15);
    addCockpitMesh(sill);

    // Slim authentic Sukhoi canopy arch grab handles tucked flush along inner bow rail
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.0052, 8, 18, Math.PI), frameMat);
    handle.position.set(side * 0.562, 0.032, -0.685);
    handle.rotation.set(0.08, side * -0.25, side * 1.42);
    addCockpitMesh(handle);
  }

  // Subtle curved armored polycarbonate bubble canopy glass (calibrated Standard shader -> crisp grazing reflection without physical overhead)
  const canopyBubbleMat = new THREE.MeshStandardMaterial({
    color: 0xd8ecff,
    transparent: true,
    opacity: 0.045,
    roughness: 0.05,
    metalness: 0.22,
    envMapIntensity: 1.45,
    depthWrite: false,
    side: THREE.BackSide,
  });
  const canopyBubble = new THREE.Mesh(
    new THREE.CylinderGeometry(0.655, 0.665, 1.25, 32, 1, true, -Math.PI * 0.48, Math.PI * 0.96),
    canopyBubbleMat,
  );
  canopyBubble.rotation.x = Math.PI / 2;
  const canopyPivot = new THREE.Group();
  canopyPivot.position.set(0, -0.165, 0.42);
  canopyBubble.position.set(0, 0, -0.60);
  canopyPivot.add(canopyBubble);
  addCockpitMesh(canopyPivot);

  // Left-of-HUD Live Illuminated AoA Indexer Pod (Amber High / Green On-Speed / Red Slow)
  const aoaPod = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.096, 0.026), bezelMat);
  aoaPod.position.set(-0.218, 0.055, -0.77);
  aoaPod.rotation.x = -0.15;
  addCockpitMesh(aoaPod);

  const aoaLampMats: THREE.MeshStandardMaterial[] = [];
  for (let idx = 0; idx < 3; idx++) {
    const hex = idx === 0 ? 0xf59e0b : idx === 1 ? 0x34f595 : 0xef4444;
    const lm = new THREE.MeshStandardMaterial({
      color: 0x10141a,
      emissive: hex,
      emissiveIntensity: idx === 1 ? 1.5 : 0.15,
      roughness: 0.22,
    });
    aoaLampMats.push(lm);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.015, 0.006), lm);
    lamp.position.set(-0.218, 0.081 - idx * 0.026, -0.756);
    lamp.rotation.x = -0.15;
    root.add(lamp);
  }

  // Striped Yellow/Black K-36DM Ejection Handle Pull Loop at Lower Center (Interactive!)
  const ejectMat = new THREE.MeshStandardMaterial({
    map: ejectTex,
    roughness: 0.42,
    metalness: 0.16,
  });
  const ejectLoop = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.0075, 10, 20), ejectMat);
  ejectLoop.position.set(0, -0.455, -0.64);
  ejectLoop.rotation.x = 0.45;
  addCockpitMesh(ejectLoop);
  registerControl('eject_handle', 'K-36DM EJECTION HANDLE', 'CENTER SEAT', 0, -0.455, -0.635, 0.042);

  // =========================================================================
  // 6. VISIBLE DROOPING SU-30MKI NOSE RADOME, PITOT PROBE & STARBOARD OLS-30 IRST TURRET
  // =========================================================================
  const visibleNose = new THREE.Mesh(
    new THREE.ConeGeometry(0.29, 3.9, 24).rotateX(-Math.PI / 2),
    radomeMat,
  );
  visibleNose.position.set(0, -0.45, -3.08);
  visibleNose.rotation.x = -0.055;
  addCockpitMesh(visibleNose);

  const nosePitot = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.010, 0.65, 8), chromeMat);
  nosePitot.rotation.x = Math.PI / 2;
  nosePitot.position.set(0, -0.55, -5.28);
  addCockpitMesh(nosePitot);

  // Authentic Starboard-Offset OLS-30 Electro-Optical IRST Sapphire Dome Turret proudly atop nose fairing!
  const irstGroup = new THREE.Group();
  irstGroup.position.set(0.175, -0.098, -1.04);
  const irstBase = new THREE.Mesh(new THREE.CylinderGeometry(0.050, 0.072, 0.082, 18), frameMat);
  const irstCollar = new THREE.Mesh(new THREE.TorusGeometry(0.050, 0.0075, 8, 20), chromeMat);
  irstCollar.rotation.x = Math.PI / 2;
  irstCollar.position.y = 0.038;
  const irstOptic = new THREE.Mesh(
    new THREE.SphereGeometry(0.052, 20, 16),
    new THREE.MeshStandardMaterial({
      color: 0x0b182e,
      roughness: 0.04,
      metalness: 0.90,
      envMapIntensity: 2.0,
    }),
  );
  irstOptic.position.y = 0.046;
  irstGroup.add(irstBase, irstCollar, irstOptic);
  addCockpitMesh(irstGroup);

  // =========================================================================
  // 7. THALES/ELBIT VEH3000 WIDE-ANGLE COLLIMATED HUD COMBINER + PROJECTOR LENS
  // =========================================================================
  const hudCanvas = document.createElement('canvas');
  hudCanvas.width = 512;
  hudCanvas.height = 512;
  const hudCtx = hudCanvas.getContext('2d')!;
  const hudTexture = new THREE.CanvasTexture(hudCanvas);
  hudTexture.colorSpace = THREE.SRGBColorSpace;
  hudTexture.anisotropy = Math.min(maxAnisotropy, 4);

  const hudGlassMat = new THREE.MeshBasicMaterial({
    map: hudTexture,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });

  // Recessed VEH3000 optical bullseye projector lens in glareshield crown
  const projectorRim = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.008, 8, 24), frameMat);
  projectorRim.rotation.x = Math.PI / 2;
  projectorRim.position.set(0, -0.076, -0.78);
  const projectorLens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.064, 0.068, 0.022, 24),
    new THREE.MeshStandardMaterial({
      color: 0x082a1c,
      emissive: 0x1ad97a,
      emissiveIntensity: 0.62,
      roughness: 0.06,
      metalness: 0.88,
    }),
  );
  projectorLens.position.set(0, -0.084, -0.78);
  addCockpitMesh(projectorRim);
  addCockpitMesh(projectorLens);

  // Raised cleanly ABOVE glareshield coaming so zero HUD text overlaps the solid dash!
  const hudGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.340, 0.270), hudGlassMat);
  hudGlass.position.set(0, 0.088, -0.78);
  hudGlass.rotation.x = -0.15;

  // Machined VEH3000 dual combiner forks with cross-brace bolts
  for (const side of [-1, 1] as const) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.295, 0.022), frameMat);
    post.position.set(side * 0.176, 0.076, -0.78);
    post.rotation.x = -0.15;
    addCockpitMesh(post);

    const mountBracket = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.066, 0.056), frameMat);
    mountBracket.position.set(side * 0.176, -0.074, -0.76);
    addCockpitMesh(mountBracket);

    for (const by of [-0.01, 0.08, 0.17]) {
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.018, 6), rivetMat);
      bolt.rotation.z = Math.PI / 2;
      bolt.position.set(side * 0.176, by, -0.78);
      root.add(bolt);
    }
  }

  // =========================================================================
  // 8. TWIN RECESSED SAMTEL/THALES COLOR MFDS WITH 20 OSBs & BRIGHTNESS KNOBS
  // =========================================================================
  const leftMfdCanvas = document.createElement('canvas');
  leftMfdCanvas.width = 512;
  leftMfdCanvas.height = 512;
  const leftMfdCtx = leftMfdCanvas.getContext('2d')!;
  const leftMfdTexture = new THREE.CanvasTexture(leftMfdCanvas);
  leftMfdTexture.colorSpace = THREE.SRGBColorSpace;
  leftMfdTexture.anisotropy = Math.min(maxAnisotropy, 4);

  const rightMfdCanvas = document.createElement('canvas');
  rightMfdCanvas.width = 512;
  rightMfdCanvas.height = 512;
  const rightMfdCtx = rightMfdCanvas.getContext('2d')!;
  const rightMfdTexture = new THREE.CanvasTexture(rightMfdCanvas);
  rightMfdTexture.colorSpace = THREE.SRGBColorSpace;
  rightMfdTexture.anisotropy = Math.min(maxAnisotropy, 4);

  const osbGeo = new THREE.BoxGeometry(0.011, 0.010, 0.007);
  const knobGeo = new THREE.CylinderGeometry(0.0075, 0.0085, 0.014, 12);
  knobGeo.rotateX(Math.PI / 2);

  const buildMfdUnit = (xPos: number, tex: THREE.CanvasTexture) => {
    const mfdGroup = new THREE.Group();
    mfdGroup.position.set(xPos, -0.312, -0.750);
    mfdGroup.scale.setScalar(0.92);
    mfdGroup.rotation.x = -0.14;
    mfdGroup.rotation.y = xPos < 0 ? 0.11 : -0.11;

    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.264, 0.244, 0.038), bezelMat);
    mfdGroup.add(bezel);

    // Recessed cast-aluminum sun-hood frame + machined corner Philips screws
    const topLip = new THREE.Mesh(new THREE.BoxGeometry(0.266, 0.016, 0.028), frameMat);
    topLip.position.set(0, 0.114, 0.025);
    const botLip = new THREE.Mesh(new THREE.BoxGeometry(0.266, 0.016, 0.020), frameMat);
    botLip.position.set(0, -0.114, 0.022);
    const leftLip = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.214, 0.020), frameMat);
    leftLip.position.set(-0.124, 0, 0.022);
    const rightLip = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.214, 0.020), frameMat);
    rightLip.position.set(0.124, 0, 0.022);
    mfdGroup.add(topLip, botLip, leftLip, rightLip);

    for (const [cx, cy] of [[-0.122, 0.112], [0.122, 0.112], [-0.122, -0.112], [0.122, -0.112]] as const) {
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.006, 6), rivetMat);
      screw.rotation.x = Math.PI / 2;
      screw.position.set(cx, cy, 0.036);
      mfdGroup.add(screw);
    }

    // 20 Sleek Low-Profile Option Select Buttons (5 per side recessed cleanly into MFD frame)
    for (let b = 0; b < 5; b++) {
      const off = -0.072 + b * 0.036;
      const bTop = new THREE.Mesh(osbGeo, buttonMat);
      bTop.position.set(off, 0.114, 0.036);
      const bBot = new THREE.Mesh(osbGeo, buttonMat);
      bBot.position.set(off, -0.114, 0.032);
      const bL = new THREE.Mesh(osbGeo, buttonMat);
      bL.position.set(-0.124, off, 0.032);
      const bR = new THREE.Mesh(osbGeo, buttonMat);
      bR.position.set(0.124, off, 0.032);
      mfdGroup.add(bTop, bBot, bL, bR);
    }

    // Corner BRT / CONT knurled rotary knobs
    for (const [kx, ky] of [[-0.112, -0.114], [0.112, -0.114]] as const) {
      const knob = new THREE.Mesh(knobGeo, frameMat);
      knob.position.set(kx, ky, 0.030);
      mfdGroup.add(knob);
    }

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.216, 0.198),
      new THREE.MeshBasicMaterial({ map: tex }),
    );
    screen.position.z = 0.020;
    mfdGroup.add(screen);
    addCockpitMesh(mfdGroup);
  };

  buildMfdUnit(-0.242, leftMfdTexture);
  buildMfdUnit(0.242, rightMfdTexture);

  // Register 8 Interactive Top Bezel OSBs across Left & Right MFDs
  const leftOsbDefs: Array<{ id: string; label: string; xOff: number }> = [
    { id: 'lmfd_radar', label: 'L-MFD: RADAR PAGE', xOff: -0.066 },
    { id: 'lmfd_map', label: 'L-MFD: TACTICAL MAP', xOff: -0.033 },
    { id: 'lmfd_rwr', label: 'L-MFD: RWR SCOPE', xOff: 0.0 },
    { id: 'lmfd_range', label: 'L-MFD: RANGE 15/40/80K', xOff: 0.033 },
  ];
  for (const od of leftOsbDefs) {
    registerControl(od.id, od.label, 'LEFT MFD', -0.242 + od.xOff, -0.207, -0.715, 0.020);
  }
  const rightOsbDefs: Array<{ id: string; label: string; xOff: number }> = [
    { id: 'rmfd_stores', label: 'R-MFD: STORES SMS', xOff: -0.066 },
    { id: 'rmfd_eng', label: 'R-MFD: ENGINE / APU', xOff: -0.033 },
    { id: 'rmfd_chklist', label: 'R-MFD: START CHECKLIST', xOff: 0.0 },
    { id: 'rmfd_squadron', label: 'R-MFD: SQUADRON OPS', xOff: 0.033 },
  ];
  for (const od of rightOsbDefs) {
    registerControl(od.id, od.label, 'RIGHT MFD', 0.242 + od.xOff, -0.207, -0.715, 0.020);
  }

  // =========================================================================
  // 9. ERGONOMIC SCULPTED FLANKER STICK (BELOW STANDBY DIALS!), SPLIT AL-31FP THROTTLES & RUDDERS
  // =========================================================================
  const stickPivot = new THREE.Object3D();
  // Positioned so sculpted Sukhoi RUS-27 stick crown (hat switch, red pickle, ribbed grip) rises cleanly at bottom-center WITHOUT occluding standby dials!
  stickPivot.position.set(0, -0.578, -0.53);
  const stickBoot = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.085, 16), glareMat);
  stickBoot.position.y = 0.042;
  // Accordion rubber dust-boot pleats for authentic fighter stick base silhouette
  for (let p = 0; p < 4; p++) {
    const pleat = new THREE.Mesh(new THREE.TorusGeometry(0.044 - p * 0.007, 0.006, 8, 18), glareMat);
    pleat.rotation.x = Math.PI / 2;
    pleat.position.y = 0.018 + p * 0.018;
    stickPivot.add(pleat);
  }
  const stickShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.019, 0.16, 14), frameMat);
  stickShaft.position.y = 0.105;
  // Ergonomic curved Sukhoi RUS-27 pistol grip with ribbed tactile grip bands & flared palm rest
  const stickGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.016, 0.095, 16), bezelMat);
  stickGrip.position.set(0, 0.202, 0.012);
  stickGrip.rotation.x = 0.18;
  for (let rb = 0; rb < 4; rb++) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.0185, 0.0022, 6, 16), glareMat);
    band.rotation.x = Math.PI / 2 + 0.18;
    band.position.set(0, 0.178 + rb * 0.017, 0.010 + rb * 0.002);
    stickPivot.add(band);
  }
  const palmRest = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.019, 0.015, 14), glareMat);
  palmRest.position.set(0, 0.164, 0.008);
  const stickHead = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.020, 0.040, 14), frameMat);
  stickHead.position.set(0, 0.258, 0.015);
  stickHead.rotation.x = 0.30;
  // 4-way Trim Castle Hat Switch + Shrouded Red Weapon Pickle Button + Pinky Paddle + Two-Stage Trigger + Guard Loop
  const hatSwitch = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.0085, 0.014, 8), chromeMat);
  hatSwitch.position.set(-0.010, 0.280, 0.024);
  const pickleShroud = new THREE.Mesh(new THREE.CylinderGeometry(0.0092, 0.0092, 0.006, 12), frameMat);
  pickleShroud.position.set(0.012, 0.275, 0.021);
  const pickleBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.0064, 0.0064, 0.010, 10), redGuardMat);
  pickleBtn.position.set(0.012, 0.279, 0.021);
  const pinkyLever = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.032, 0.010), chromeMat);
  pinkyLever.position.set(0, 0.182, -0.020);
  pinkyLever.rotation.x = 0.20;
  const redTrigger = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.024, 0.018), accentRed);
  redTrigger.position.set(0, 0.236, -0.018);
  stickPivot.add(stickBoot, stickShaft, stickGrip, palmRest, stickHead, hatSwitch, pickleShroud, pickleBtn, pinkyLever, redTrigger);
  addCockpitMesh(stickPivot);

  // Split Contoured Twin AL-31FP Throttles with Curved Rubber Grips, Thumb Hats & Afterburner Finger-Lifts
  const throttlePivot = new THREE.Object3D();
  throttlePivot.position.set(-0.445, -0.34, -0.52);
  for (const lx of [-0.028, 0.028]) {
    const tArm = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.013, 0.132, 10), frameMat);
    tArm.position.set(lx, 0.060, 0);
    const tGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.022, 0.052, 12), bezelMat);
    tGrip.rotation.z = Math.PI / 2;
    tGrip.position.set(lx, 0.126, 0);
    const tHat = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.010, 8), chromeMat);
    tHat.position.set(lx + (lx < 0 ? -0.012 : 0.012), 0.144, 0.006);
    const abLift = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.014, 0.022), chromeMat);
    abLift.position.set(lx, 0.106, -0.026);
    throttlePivot.add(tArm, tGrip, tHat, abLift);
  }
  addCockpitMesh(throttlePivot);

  const rudderPedalLeft = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.125, 0.022), frameMat);
  rudderPedalLeft.position.set(-0.16, -0.58, -0.82);
  const rudderPedalRight = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.125, 0.022), frameMat);
  rudderPedalRight.position.set(0.16, -0.58, -0.82);
  addCockpitMesh(rudderPedalLeft);
  addCockpitMesh(rudderPedalRight);

  // Live anchor vectors in cockpit local coordinates so 3D gloved hands wrap onto moving stick & throttle!
  const stickAnchorLocal = new THREE.Vector3(0, -0.34, -0.51);
  const throttleAnchorLocal = new THREE.Vector3(-0.445, -0.21, -0.52);

  // Batch ~150+ static cockpit chassis, bezel, OSB, screw, glareshield, MFD housing & console meshes into ~16 material draw calls!
  const dynamicCockpitSkip = new Set<THREE.Object3D>([
    hoverRing,
    stickPivot,
    throttlePivot,
    rudderPedalLeft,
    rudderPedalRight,
    canopyPivot,
    ejectLoop,
    gearLeverPivot,
    flapsLeverPivot,
    brakeGroup,
    airbrakeBat,
    tailhookBat,
    armGuardPivot,
    armSwitchPivot,
    weaponBat,
    radarKnobPivot,
    ecmBat,
    jettGuardPivot,
    iasNeedle,
    altNeedle,
    vsiNeedle,
    ...rpmNeedles,
    ...interactableMeshes,
  ]);
  for (const swRef of consoleSwitchRefs.values()) {
    dynamicCockpitSkip.add(swRef.bat);
  }
  mergeStaticSubtree(root, {
    shouldSkip: (obj) => dynamicCockpitSkip.has(obj),
    freezeMatrices: true,
  });

  // Staggered round-robin avionics canvas scheduler: spreads texture uploads across frames so ZERO frame spikes occur!
  let lastDrawTime = -1;
  let drawPhase = -1;
  let peakGLoad = 1.0;

  const updateInstruments: CockpitRig['updateInstruments'] = ({
    player,
    chairFly,
    radarBlips,
    runwayVec,
    rwrLocked,
    incomingMissile,
    lockedTargetName,
    lockedTargetDistM,
    time,
    headOffsetX = 0,
    headOffsetY = 0,
    freeLookYaw = 0,
    freeLookPitch = 0,
    atmosphere = 'cordium',
    lockedTargetHudOffset = null,
    squadronRoster = [],
    aircraftId = 'su30mki',
  }) => {
    const avionicsLive = isAvionicsBusLive(chairFly);

    // 1. Live Mechanical Controls Animation (Stick, Split Throttles, Rudders, Gear, Flaps, Canopy, Master Arm Guard!)
    stickPivot.rotation.z = -player.surfaces.aileron * 0.28;
    stickPivot.rotation.x = -player.surfaces.elevator * 0.25;
    throttlePivot.rotation.x = -0.35 + player.throttle * 0.65;
    stickAnchorLocal.set(
      stickPivot.position.x + Math.sin(-stickPivot.rotation.z) * 0.21,
      stickPivot.position.y + 0.22,
      stickPivot.position.z + Math.sin(stickPivot.rotation.x) * 0.21,
    );
    throttleAnchorLocal.set(
      throttlePivot.position.x,
      throttlePivot.position.y + 0.135,
      throttlePivot.position.z + Math.sin(throttlePivot.rotation.x) * 0.12,
    );

    const rudShift = player.surfaces.rudder * 0.055;
    rudderPedalLeft.position.z = -0.82 + rudShift;
    rudderPedalRight.position.z = -0.82 - rudShift;
    peakGLoad = player.onGround ? 1.0 : Math.max(peakGLoad, player.gLoad);

    // Hinged bubble canopy smoothly opens/closes on ramp!
    canopyPivot.rotation.x = chairFly.canopyAngle * 0.62;
    ejectLoop.position.y = -0.455 + chairFly.ejectPullProgress * 0.085;

    // Gear Lever up/down + 3-Green Gear Status Lamps
    gearLeverPivot.rotation.x = player.gearDown ? 0.38 : -0.38;
    flapsLeverPivot.rotation.x = player.flaps === 'up' ? -0.36 : player.flaps === 'combat' ? 0.0 : 0.38;
    brakeGroup.position.z = chairFly.parkingBrake ? -0.706 : -0.722;
    airbrakeBat.rotation.x = Math.PI / 2 + (player.airbrakeOn ? -0.38 : 0.38);
    tailhookBat.rotation.x = Math.PI / 2 + (chairFly.tailhookDown ? 0.38 : -0.38);

    const gearInTransit = player.surfaces.gearDeploy > 0.05 && player.surfaces.gearDeploy < 0.95;
    for (const lm of gearLampMats) {
      if (!chairFly.batteryOn && !avionicsLive) {
        lm.emissiveIntensity = 0.02;
      } else if (gearInTransit) {
        lm.emissive.setHex(0xef4444);
        lm.emissiveIntensity = Math.sin(time * 12) > 0 ? 1.8 : 0.25;
      } else if (player.gearDown) {
        lm.emissive.setHex(0x22ff88);
        lm.emissiveIntensity = 1.55;
      } else {
        lm.emissive.setHex(0x22ff88);
        lm.emissiveIntensity = 0.06;
      }
    }

    // 2-Step Master Arm Flip-Up Crimson Safety Guard & Switch Bat
    armGuardPivot.rotation.x = chairFly.masterArmGuardOpen ? -1.48 : 0.0;
    armSwitchPivot.rotation.x = chairFly.masterArm ? -0.38 : 0.38;
    armLedMat.emissiveIntensity = avionicsLive && chairFly.masterArm ? 1.75 : 0.05;
    weaponBat.rotation.x = Math.PI / 2 + (player.weaponMode === 'r73' ? -0.35 : 0.35);
    const rdrStep = chairFly.radarMode === 'OFF' ? 0 : chairFly.radarMode === 'SRC' ? 1 : chairFly.radarMode === 'TWS' ? 2 : 3;
    radarKnobPivot.rotation.z = -0.9 + rdrStep * 0.6;
    ecmBat.rotation.x = Math.PI / 2 + (chairFly.ecmAutoFlare ? -0.36 : 0.36);
    jettGuardPivot.rotation.x = chairFly.jettisonGuardOpen ? -1.35 : 0.0;

    // Animate all 13 Named Side Console Switches & Status LEDs
    const setConsoleSwitch = (id: string, active: boolean) => {
      const ref = consoleSwitchRefs.get(id);
      if (!ref) return;
      ref.bat.rotation.x = active ? -0.38 : 0.38;
      ref.ledMat.emissiveIntensity = active && (chairFly.batteryOn || id === 'battery_master') ? 1.45 : 0.06;
    };
    setConsoleSwitch('battery_master', chairFly.batteryOn);
    setConsoleSwitch('apu_start', chairFly.apuSwitch || chairFly.apuSpool > 0.2);
    setConsoleSwitch('fuel_left', chairFly.leftEngineFuel);
    setConsoleSwitch('fuel_right', chairFly.rightEngineFuel);
    setConsoleSwitch('start_left', chairFly.leftEngineStarter || chairFly.leftEngineRpm > 0.5);
    setConsoleSwitch('start_right', chairFly.rightEngineStarter || chairFly.rightEngineRpm > 0.5);
    setConsoleSwitch('flood_light', chairFly.floodLightLevel > 0.25);
    setConsoleSwitch('avionics_bus', chairFly.avionicsPower);
    setConsoleSwitch('radar_power', chairFly.radarPower);
    setConsoleSwitch('irst_power', chairFly.irstActive);
    setConsoleSwitch('rwr_audio', !chairFly.rwrAudioMuted);
    setConsoleSwitch('wso_ptt', avionicsLive);
    setConsoleSwitch('smoke_mode', avionicsLive);

    // Subtle rotation pulse on hovered 3D control ring
    if (hoverRing.visible && hoveredControlId) {
      hoverRing.rotation.z = time * 1.8;
    }

    // Live AoA Indexer Pod Lamps (dark when avionics off!)
    aoaLampMats[0].emissiveIntensity = avionicsLive && player.aoaDeg < 7.0 ? 1.45 : 0.05;
    aoaLampMats[1].emissiveIntensity = avionicsLive && player.aoaDeg >= 6.0 && player.aoaDeg <= 13.5 ? 1.65 : 0.05;
    aoaLampMats[2].emissiveIntensity = avionicsLive && player.aoaDeg > 12.5 ? 1.75 : 0.05;

    // 2. Live Electromechanical Standby Gauge Needles (Independent Dual AL-31FP Engine RPM!)
    iasNeedle.rotation.z = -Math.min(Math.PI * 1.85, (player.iasKts / 850) * Math.PI * 1.85);
    altNeedle.rotation.z = -((player.altitudeM % 1000) / 1000) * Math.PI * 2;
    const vsiNorm = Math.max(-1, Math.min(1, player.vsiMs / 60));
    vsiNeedle.rotation.z = Math.PI * 0.5 - vsiNorm * Math.PI * 0.82;
    const rpmL = Math.max(0, Math.min(1.0, chairFly.leftEngineRpm));
    const rpmR = Math.max(0, Math.min(1.0, chairFly.rightEngineRpm));
    rpmNeedles[0].rotation.z = -(Math.PI * 0.28 + rpmL * Math.PI * 1.62);
    rpmNeedles[1].rotation.z = -(Math.PI * 0.28 + rpmR * Math.PI * 1.62);

    // 3. Live Backlit Caution/Warning Annunciator Strip
    const blinkFast = Math.sin(time * 16) > 0 ? 1.85 : 0.22;
    const blinkMed = Math.sin(time * 8) > 0 ? 1.55 : 0.25;
    const pwrScale = chairFly.batteryOn || avionicsLive ? 1.0 : 0.03;
    annunciatorMats[0].emissiveIntensity = (chairFly.masterArm ? 1.4 : 0.08) * pwrScale;
    annunciatorMats[1].emissiveIntensity = (rwrLocked ? blinkMed : 0.08) * pwrScale;
    annunciatorMats[2].emissiveIntensity = (player.afterburner > 0.2 ? 1.6 : 0.08) * pwrScale;
    annunciatorMats[3].emissiveIntensity = (incomingMissile || chairFly.masterCautionActive ? blinkFast : 0.08) * pwrScale;
    annunciatorMats[4].emissiveIntensity = (player.gpwsWarning || player.stalling ? blinkFast : 0.08) * pwrScale;
    annunciatorMats[5].emissiveIntensity = (player.airbrakeOn || chairFly.parkingBrake ? 1.35 : 0.08) * pwrScale;
    annunciatorMats[6].emissiveIntensity = (player.gearDown ? 1.35 : 0.08) * pwrScale;

    // 4. Dynamic Interior Cockpit Floodlighting via calibrated console/dash emissive tint (zero PointLight shader cost!)
    const isNight = atmosphere === 'night';
    const isTwilight = atmosphere === 'twilight';
    const isDawn = atmosphere === 'dawn';
    const isBrightDay = atmosphere === 'daylight';
    const floodGain = chairFly.batteryOn ? 0.35 + chairFly.floodLightLevel * 1.15 : 0.12;
    const floodBase = (isNight ? 0.42 : isTwilight ? 0.28 : isDawn ? 0.16 : isBrightDay ? 0.06 : 0.14) * floodGain;
    const floodHex = isNight ? 0x2de88a : isTwilight ? 0x45e8a2 : isDawn ? 0x9ac2f0 : 0xa6c8e8;
    sukhoiDashMat.emissive.setHex(floodHex);
    sukhoiDashMat.emissiveIntensity = floodBase * 0.22;
    switchDeckMat.emissive.setHex(floodHex);
    switchDeckMat.emissiveIntensity = floodBase * 0.30;
    panelMetalMat.emissive.setHex(floodHex);
    panelMetalMat.emissiveIntensity = floodBase * 0.16;

    const firstDraw = drawPhase < 0;
    if (!firstDraw && time - lastDrawTime < 0.024) return;
    lastDrawTime = time;
    const phase = firstDraw ? -1 : drawPhase;
    drawPhase = firstDraw ? 0 : (drawPhase + 1) & 3;
    const drawHud = firstDraw || phase === 0 || phase === 2;
    const drawLeftAndAdi = firstDraw || phase === 1;
    const drawRightAndRwr = firstDraw || phase === 3;
    const pitchDeg = (player.pitch * 180) / Math.PI;

    // --- LIVE IKP-81 ATTITUDE DIRECTOR INDICATOR (Rotating Artificial Horizon Sphere) ---
    if (drawLeftAndAdi) {
    adiCtx.save();
    adiCtx.fillStyle = '#080c12';
    adiCtx.fillRect(0, 0, 256, 256);
    adiCtx.beginPath();
    adiCtx.arc(128, 128, 114, 0, Math.PI * 2);
    adiCtx.clip();

    const pitchPx = Math.max(-72, Math.min(72, pitchDeg * 2.4));
    adiCtx.save();
    adiCtx.translate(128, 128);
    adiCtx.rotate(player.roll);
    adiCtx.fillStyle = '#1d69a8';
    adiCtx.fillRect(-180, -240 + pitchPx, 360, 240);
    adiCtx.fillStyle = '#633c1e';
    adiCtx.fillRect(-180, pitchPx, 360, 240);
    adiCtx.strokeStyle = '#ffffff';
    adiCtx.lineWidth = 4;
    adiCtx.beginPath();
    adiCtx.moveTo(-160, pitchPx);
    adiCtx.lineTo(160, pitchPx);
    adiCtx.stroke();
    adiCtx.lineWidth = 2.5;
    for (const d of [-30, -15, 15, 30]) {
      const py = pitchPx - d * 2.4;
      adiCtx.beginPath();
      adiCtx.moveTo(-36, py);
      adiCtx.lineTo(36, py);
      adiCtx.stroke();
    }
    adiCtx.restore();

    // Fixed yellow Russian miniature aircraft wings reticle on glass face
    adiCtx.strokeStyle = '#facc15';
    adiCtx.lineWidth = 5;
    adiCtx.beginPath();
    adiCtx.moveTo(70, 128);
    adiCtx.lineTo(106, 128);
    adiCtx.lineTo(116, 138);
    adiCtx.moveTo(186, 128);
    adiCtx.lineTo(150, 128);
    adiCtx.lineTo(140, 138);
    adiCtx.stroke();
    adiCtx.fillStyle = '#facc15';
    adiCtx.beginPath();
    adiCtx.arc(128, 128, 5, 0, Math.PI * 2);
    adiCtx.fill();
    adiCtx.restore();
    adiDialTex.needsUpdate = true;
    }

    // --- LIVE TARANG / SPO-15LM RWR THREAT AZIMUTH SCOPE ---
    if (drawRightAndRwr) {
    rwrCtx.save();
    rwrCtx.fillStyle = '#040a09';
    rwrCtx.fillRect(0, 0, 256, 256);
    rwrCtx.strokeStyle = 'rgba(48, 224, 138, 0.35)';
    rwrCtx.lineWidth = 2;
    for (const r of [42, 78, 112]) {
      rwrCtx.beginPath();
      rwrCtx.arc(128, 128, r, 0, Math.PI * 2);
      rwrCtx.stroke();
    }
    // 8 azimuth bearing spokes
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      rwrCtx.beginPath();
      rwrCtx.moveTo(128 + Math.cos(a) * 32, 128 + Math.sin(a) * 32);
      rwrCtx.lineTo(128 + Math.cos(a) * 114, 128 + Math.sin(a) * 114);
      rwrCtx.stroke();
    }
    // Center Su-30MKI mini silhouette
    rwrCtx.strokeStyle = '#34f595';
    rwrCtx.lineWidth = 3;
    rwrCtx.beginPath();
    rwrCtx.moveTo(128, 110);
    rwrCtx.lineTo(128, 146);
    rwrCtx.moveTo(110, 132);
    rwrCtx.lineTo(146, 132);
    rwrCtx.moveTo(118, 144);
    rwrCtx.lineTo(138, 144);
    rwrCtx.stroke();

    // Plot RWR emitters & incoming missile warning rings
    for (const b of radarBlips) {
      const ang = Math.atan2(b.dz, b.dx);
      const dist = Math.min(1.0, Math.hypot(b.dx, b.dz));
      const rr = b.isMissile ? 52 : 68 + dist * 34;
      const ex = 128 + Math.cos(ang) * rr;
      const ey = 128 + Math.sin(ang) * rr;
      rwrCtx.fillStyle = b.isMissile ? '#ff3b30' : b.isLocked ? '#fbbf24' : '#34f595';
      rwrCtx.font = '700 18px monospace';
      rwrCtx.textAlign = 'center';
      rwrCtx.textBaseline = 'middle';
      rwrCtx.fillText(b.isMissile ? 'M' : 'F', ex, ey);
      if (b.isMissile || b.isLocked) {
        rwrCtx.strokeStyle = b.isMissile ? '#ff3b30' : '#fbbf24';
        rwrCtx.lineWidth = 2.5;
        rwrCtx.beginPath();
        rwrCtx.arc(ex, ey, 14, 0, Math.PI * 2);
        rwrCtx.stroke();
      }
    }
    if (incomingMissile && Math.sin(time * 16) > 0) {
      rwrCtx.strokeStyle = '#ff3b30';
      rwrCtx.lineWidth = 6;
      rwrCtx.beginPath();
      rwrCtx.arc(128, 128, 114, 0, Math.PI * 2);
      rwrCtx.stroke();
    } else if (rwrLocked) {
      rwrCtx.strokeStyle = '#f59e0b';
      rwrCtx.lineWidth = 4;
      rwrCtx.beginPath();
      rwrCtx.arc(128, 128, 114, 0, Math.PI * 2);
      rwrCtx.stroke();
    }
    rwrCtx.fillStyle = '#34f595';
    rwrCtx.font = '700 13px monospace';
    rwrCtx.textAlign = 'center';
    rwrCtx.fillText('TARANG', 128, 224);
    rwrCtx.restore();
    rwrTex.needsUpdate = true;
    }

    // --- A. 512px COLLIMATED VEH3000 HUD COMBINER GLASS (Zero CPU shadowBlur -> 6x faster!) ---
    if (drawHud) {
    const pxPerDeg = 5.6;
    const parallaxX = -headOffsetX * 520 + ((freeLookYaw * 180) / Math.PI) * pxPerDeg;
    const parallaxY = headOffsetY * 520 + ((freeLookPitch * 180) / Math.PI) * pxPerDeg;

    hudCtx.save();
    hudCtx.clearRect(0, 0, 512, 512);

    // Ultra-clean anti-reflective optical VEH3000 combiner glass (minimal tint + crisp emerald beveled edge glint!)
    hudCtx.fillStyle = isNight
      ? 'rgba(4, 24, 14, 0.025)'
      : isBrightDay
        ? 'rgba(4, 30, 18, 0.045)'
        : 'rgba(5, 28, 16, 0.036)';
    hudCtx.fillRect(6, 6, 500, 500);
    hudCtx.strokeStyle = isNight ? 'rgba(72, 232, 148, 0.30)' : 'rgba(92, 255, 168, 0.42)';
    hudCtx.lineWidth = 1.4;
    hudCtx.strokeRect(7, 7, 498, 498);

    hudCtx.beginPath();
    hudCtx.rect(10, 10, 492, 492);
    hudCtx.clip();

    if (!avionicsLive) {
      // Cold & Dark: VEH3000 combiner glass is optically clear with zero phosphor symbology
      hudCtx.restore();
      hudTexture.needsUpdate = true;
    } else {
    const brt = Math.max(0.25, Math.min(1.0, chairFly.hudBrightness));
    hudCtx.globalAlpha = brt;
    const hudPhosphor = isNight
      ? 'rgba(76, 238, 152, 0.92)'
      : isBrightDay
        ? 'rgba(54, 255, 128, 0.98)'
        : 'rgba(68, 255, 144, 0.96)';
    hudCtx.strokeStyle = hudPhosphor;
    hudCtx.fillStyle = isNight
      ? 'rgba(84, 244, 160, 0.94)'
      : isBrightDay
        ? 'rgba(68, 255, 138, 0.98)'
        : 'rgba(80, 255, 152, 0.98)';
    hudCtx.lineWidth = isBrightDay ? 2.2 : 1.9;

    const drawHudText = (text: string, x: number, y: number) => {
      if (isBrightDay) {
        hudCtx.save();
        hudCtx.strokeStyle = 'rgba(0, 20, 8, 0.85)';
        hudCtx.lineWidth = 2.4;
        hudCtx.lineJoin = 'round';
        hudCtx.strokeText(text, x, y);
        hudCtx.restore();
      }
      hudCtx.fillText(text, x, y);
    };

    const colCx = 256 + parallaxX;
    const colCy = 256 + parallaxY;

    // Corner alignment ticks
    hudCtx.beginPath();
    hudCtx.moveTo(16, 48); hudCtx.lineTo(16, 16); hudCtx.lineTo(48, 16);
    hudCtx.moveTo(464, 16); hudCtx.lineTo(496, 16); hudCtx.lineTo(496, 48);
    hudCtx.moveTo(16, 464); hudCtx.lineTo(16, 496); hudCtx.lineTo(48, 496);
    hudCtx.moveTo(464, 496); hudCtx.lineTo(496, 496); hudCtx.lineTo(496, 464);
    hudCtx.stroke();

    // Bank-angle roll scale arc + pointer + slip bar
    hudCtx.beginPath();
    hudCtx.arc(256, 256, 178, Math.PI * 0.34, Math.PI * 0.66);
    hudCtx.stroke();
    const clampedRoll = Math.max(-0.52, Math.min(0.52, player.roll));
    const ptrAng = Math.PI * 0.5 + clampedRoll;
    const pxArc = 256 + Math.cos(ptrAng) * 172;
    const pyArc = 256 + Math.sin(ptrAng) * 172;
    hudCtx.beginPath();
    hudCtx.moveTo(pxArc, pyArc);
    hudCtx.lineTo(pxArc - 6, pyArc - 10);
    hudCtx.lineTo(pxArc + 6, pyArc - 10);
    hudCtx.closePath();
    hudCtx.fill();
    const slipShift = Math.max(-24, Math.min(24, player.sideslipDeg * 2.2));
    hudCtx.fillRect(pxArc - 8 + slipShift, pyArc - 16, 16, 3.5);

    // Pitch ladder
    hudCtx.save();
    hudCtx.translate(colCx, colCy);
    hudCtx.rotate(player.roll);
    hudCtx.font = '700 13px "JetBrains Mono", monospace';
    for (let deg = -40; deg <= 40; deg += 5) {
      if (deg !== 0 && deg % 10 !== 0) continue;
      const y = (pitchDeg - deg) * pxPerDeg;
      if (Math.abs(y) > 165) continue;
      hudCtx.beginPath();
      if (deg === 0) {
        hudCtx.moveTo(-132, y); hudCtx.lineTo(-28, y);
        hudCtx.moveTo(28, y); hudCtx.lineTo(132, y);
      } else {
        hudCtx.setLineDash(deg < 0 ? [8, 5] : []);
        const tickDir = deg > 0 ? 7 : -7;
        hudCtx.moveTo(-72, y + tickDir); hudCtx.lineTo(-72, y); hudCtx.lineTo(-24, y);
        hudCtx.moveTo(24, y); hudCtx.lineTo(72, y); hudCtx.lineTo(72, y + tickDir);
        hudCtx.textAlign = 'right';
        drawHudText(`${deg > 0 ? '+' : ''}${deg}`, -78, y + 4);
        hudCtx.textAlign = 'left';
        drawHudText(`${deg > 0 ? '+' : ''}${deg}`, 78, y + 4);
      }
      hudCtx.stroke();
      hudCtx.setLineDash([]);
    }
    hudCtx.restore();

    // Waterline Boresight W
    hudCtx.beginPath();
    hudCtx.moveTo(colCx - 22, colCy);
    hudCtx.lineTo(colCx - 12, colCy);
    hudCtx.lineTo(colCx - 6, colCy + 7);
    hudCtx.lineTo(colCx, colCy);
    hudCtx.lineTo(colCx + 6, colCy + 7);
    hudCtx.lineTo(colCx + 12, colCy);
    hudCtx.lineTo(colCx + 22, colCy);
    hudCtx.stroke();

    // Flight Path Marker (Velocity Vector)
    const fpmX = colCx + Math.max(-120, Math.min(120, player.sideslipDeg * pxPerDeg));
    const fpmY = colCy + Math.max(-130, Math.min(130, player.aoaDeg * pxPerDeg));
    hudCtx.beginPath();
    hudCtx.arc(fpmX, fpmY, 11, 0, Math.PI * 2);
    hudCtx.moveTo(fpmX - 24, fpmY); hudCtx.lineTo(fpmX - 11, fpmY);
    hudCtx.moveTo(fpmX + 11, fpmY); hudCtx.lineTo(fpmX + 24, fpmY);
    hudCtx.moveTo(fpmX, fpmY - 11); hudCtx.lineTo(fpmX, fpmY - 22);
    hudCtx.stroke();

    if (player.gearDown || player.flaps !== 'up') {
      const targetAoaDeg = 10.5;
      const eY = colCy + targetAoaDeg * pxPerDeg;
      const eX = fpmX - 38;
      hudCtx.beginPath();
      hudCtx.moveTo(eX + 8, eY - 16);
      hudCtx.lineTo(eX, eY - 16);
      hudCtx.lineTo(eX, eY + 16);
      hudCtx.lineTo(eX + 8, eY + 16);
      hudCtx.moveTo(eX, eY);
      hudCtx.lineTo(eX + 9, eY);
      hudCtx.stroke();
    }

    if (lockedTargetHudOffset && lockedTargetName) {
      const tdX = colCx + lockedTargetHudOffset.dxDeg * pxPerDeg;
      const tdY = colCy - lockedTargetHudOffset.dyDeg * pxPerDeg;
      if (tdX > 36 && tdX < 476 && tdY > 64 && tdY < 450) {
        hudCtx.save();
        hudCtx.strokeStyle = '#fbbf24';
        hudCtx.fillStyle = '#fbbf24';
        hudCtx.beginPath();
        hudCtx.moveTo(tdX, tdY - 15);
        hudCtx.lineTo(tdX + 15, tdY);
        hudCtx.lineTo(tdX, tdY + 15);
        hudCtx.lineTo(tdX - 15, tdY);
        hudCtx.closePath();
        hudCtx.stroke();
        hudCtx.font = '700 12px "JetBrains Mono", monospace';
        hudCtx.textAlign = 'center';
        drawHudText(`${(lockedTargetDistM / 1000).toFixed(1)}K`, tdX, tdY + 29);
        hudCtx.restore();
      }
    }

    // Left Airspeed, Mach, G & AoA
    hudCtx.font = '700 30px "JetBrains Mono", monospace';
    hudCtx.textAlign = 'left';
    drawHudText(`${Math.round(player.iasKts)}`, 24, 258);
    hudCtx.font = '700 16px "JetBrains Mono", monospace';
    drawHudText(`M ${player.mach.toFixed(2)}`, 24, 286);
    drawHudText(`G ${player.gLoad.toFixed(1)} (${peakGLoad.toFixed(1)})`, 24, 308);
    drawHudText(`α ${player.aoaDeg.toFixed(1)}°`, 24, 330);
    if (Math.abs(player.sideslipDeg) > 1.0) {
      drawHudText(`β ${player.sideslipDeg >= 0 ? '+' : ''}${player.sideslipDeg.toFixed(0)}°`, 24, 352);
    }

    // Right Altitude, AGL, VSI & Weapons Status
    const vsiSign = player.vsiMs >= 0 ? '+' : '';
    hudCtx.font = '700 30px "JetBrains Mono", monospace';
    hudCtx.textAlign = 'right';
    drawHudText(`${Math.round(player.altitudeM)}m`, 488, 258);
    hudCtx.font = '700 16px "JetBrains Mono", monospace';
    drawHudText(`R ${Math.round(player.aglM)}m`, 488, 286);
    drawHudText(`VS ${vsiSign}${Math.round(player.vsiMs)}`, 488, 308);
    drawHudText(chairFly.masterArm ? 'ARM' : 'SAFE', 488, 330);
    drawHudText(chairFly.radarMode, 488, 352);

    // Top Heading Box
    hudCtx.strokeRect(216, 22, 80, 34);
    hudCtx.textAlign = 'center';
    hudCtx.font = '700 26px "JetBrains Mono", monospace';
    drawHudText(`${String(Math.round(player.headingDeg) % 360).padStart(3, '0')}°`, 256, 48);

    if (lockedTargetName) {
      hudCtx.font = '700 15px "JetBrains Mono", monospace';
      drawHudText(`TGT ${lockedTargetName} · ${(lockedTargetDistM / 1000).toFixed(1)}KM`, 256, 478);
    }

    if (player.gpwsWarning) {
      hudCtx.fillStyle = '#ff4b3e';
      hudCtx.font = '700 25px "Chakra Petch", sans-serif';
      drawHudText('PULL UP — OBSTACLE', 256, 434);
    } else if (incomingMissile) {
      hudCtx.fillStyle = '#ff4b3e';
      hudCtx.font = '700 24px "Chakra Petch", sans-serif';
      drawHudText('MISSILE ALERT · FLARE', 256, 434);
    } else if ((player.compressorStallTimer ?? 0) > 0.05) {
      hudCtx.fillStyle = '#fbbf24';
      hudCtx.font = '700 23px "Chakra Petch", sans-serif';
      drawHudText('ENG COMP SURGE · REDUCE THR', 256, 434);
    } else if (player.stalling) {
      hudCtx.fillStyle = '#fbbf24';
      hudCtx.font = '700 24px "Chakra Petch", sans-serif';
      drawHudText('AOA LIMIT · STALL BUFFET', 256, 434);
    }
    if (chairFly.sasTrimHoldTimer > 0.05) {
      hudCtx.fillStyle = '#34f595';
      hudCtx.font = '700 15px "JetBrains Mono", monospace';
      drawHudText(`TRIM HOLD ${chairFly.sasTrimHoldTimer.toFixed(1)}S`, 256, 78);
    }
    hudCtx.font = '700 13px "JetBrains Mono", monospace';
    hudCtx.textAlign = 'left';
    drawHudText(`MODE:${chairFly.hudMode}`, 24, 48);

    hudCtx.restore();
    hudTexture.needsUpdate = true;
    }
    }

    // --- B. LEFT MFD: MULTI-PAGE (RADAR / MAP / RWR) + COLD-START DARKENING ---
    if (drawLeftAndAdi) {
    leftMfdCtx.save();
    leftMfdCtx.scale(512 / 384, 512 / 384);
    leftMfdCtx.fillStyle = '#040a0e';
    leftMfdCtx.fillRect(0, 0, 384, 384);

    if (!avionicsLive) {
      leftMfdCtx.fillStyle = chairFly.batteryOn ? '#334155' : '#0b1016';
      leftMfdCtx.font = '700 16px "JetBrains Mono", monospace';
      leftMfdCtx.textAlign = 'center';
      if (chairFly.batteryOn) {
        leftMfdCtx.fillText('AVIONICS BUS OFF', 192, 186);
        leftMfdCtx.font = '600 13px "JetBrains Mono", monospace';
        leftMfdCtx.fillText('FLIP RIGHT CONSOLE AVIONICS', 192, 212);
      }
      leftMfdCtx.restore();
      leftMfdTexture.needsUpdate = true;
    } else {
    // Top & Bottom OSB softkey legend bars
    leftMfdCtx.font = '700 13px "JetBrains Mono", monospace';
    leftMfdCtx.textAlign = 'center';
    const topOsbL = ['RDR', 'MAP', 'RWR', `${chairFly.leftMfdRangeKm}K`, 'IFF'];
    const activeLIdx = chairFly.leftMfdPage === 'RADAR' ? 0 : chairFly.leftMfdPage === 'MAP' ? 1 : 2;
    const botOsbL = [chairFly.radarMode, `${chairFly.leftMfdRangeKm}KM`, chairFly.hudDeclutter ? 'DCL' : 'FULL', chairFly.irstActive ? 'IRST' : 'OPT', 'MENU'];
    for (let i = 0; i < 5; i++) {
      const ox = 56 + i * 68;
      leftMfdCtx.fillStyle = i === activeLIdx ? '#fbbf24' : '#34f595';
      leftMfdCtx.fillText(topOsbL[i], ox, 18);
      leftMfdCtx.fillStyle = '#5eead4';
      leftMfdCtx.fillText(botOsbL[i], ox, 374);
    }

    const cx = 192;
    const cy = 200;
    const rad = 132;
    leftMfdCtx.strokeStyle = 'rgba(42, 224, 134, 0.28)';
    leftMfdCtx.lineWidth = 1.5;
    for (const frac of [0.33, 0.66, 1.0]) {
      leftMfdCtx.beginPath();
      leftMfdCtx.arc(cx, cy, rad * frac, 0, Math.PI * 2);
      leftMfdCtx.stroke();
    }
    leftMfdCtx.beginPath();
    leftMfdCtx.moveTo(cx - rad, cy); leftMfdCtx.lineTo(cx + rad, cy);
    leftMfdCtx.moveTo(cx, cy - rad); leftMfdCtx.lineTo(cx, cy + rad);
    leftMfdCtx.stroke();

    // PESA Azimuth Cone Sector Lines
    leftMfdCtx.strokeStyle = 'rgba(52, 245, 149, 0.36)';
    leftMfdCtx.beginPath();
    leftMfdCtx.moveTo(cx, cy);
    leftMfdCtx.lineTo(cx - rad * 0.72, cy - rad * 0.72);
    leftMfdCtx.moveTo(cx, cy);
    leftMfdCtx.lineTo(cx + rad * 0.72, cy - rad * 0.72);
    leftMfdCtx.stroke();

    const sweep = (time * 2.2) % (Math.PI * 2);
    leftMfdCtx.strokeStyle = 'rgba(52, 245, 149, 0.72)';
    leftMfdCtx.lineWidth = 2;
    leftMfdCtx.beginPath();
    leftMfdCtx.moveTo(cx, cy);
    leftMfdCtx.lineTo(cx + Math.cos(sweep) * rad, cy + Math.sin(sweep) * rad);
    leftMfdCtx.stroke();

    leftMfdCtx.strokeStyle = 'rgba(245, 180, 52, 0.76)';
    leftMfdCtx.lineWidth = 3;
    leftMfdCtx.beginPath();
    leftMfdCtx.moveTo(cx + runwayVec.x1 * rad, cy + runwayVec.z1 * rad);
    leftMfdCtx.lineTo(cx + runwayVec.x2 * rad, cy + runwayVec.z2 * rad);
    leftMfdCtx.stroke();

    for (const b of radarBlips) {
      const bx = cx + b.dx * rad;
      const by = cy + b.dz * rad;
      if (b.isMissile) {
        leftMfdCtx.fillStyle = '#ff3b30';
        leftMfdCtx.beginPath();
        leftMfdCtx.arc(bx, by, 5, 0, Math.PI * 2);
        leftMfdCtx.fill();
      } else {
        leftMfdCtx.fillStyle = b.isLocked ? '#fbbf24' : '#ef4444';
        leftMfdCtx.fillRect(bx - 5, by - 5, 10, 10);
        if (b.isLocked) {
          leftMfdCtx.strokeStyle = '#fbbf24';
          leftMfdCtx.strokeRect(bx - 9, by - 9, 18, 18);
          leftMfdCtx.beginPath();
          leftMfdCtx.moveTo(cx, cy);
          leftMfdCtx.lineTo(bx, by);
          leftMfdCtx.stroke();
        }
      }
    }

    leftMfdCtx.fillStyle = '#34f595';
    leftMfdCtx.beginPath();
    leftMfdCtx.moveTo(cx, cy - 8);
    leftMfdCtx.lineTo(cx - 7, cy + 7);
    leftMfdCtx.lineTo(cx + 7, cy + 7);
    leftMfdCtx.closePath();
    leftMfdCtx.fill();

    leftMfdCtx.fillStyle = '#34f595';
    leftMfdCtx.font = '700 15px "JetBrains Mono", monospace';
    leftMfdCtx.textAlign = 'left';
    leftMfdCtx.fillText(`${chairFly.leftMfdPage} · ${chairFly.radarMode} · ${chairFly.leftMfdRangeKm}KM`, 14, 42);
    leftMfdCtx.textAlign = 'right';
    leftMfdCtx.fillStyle = incomingMissile ? '#ff3b30' : rwrLocked ? '#f59e0b' : '#34f595';
    leftMfdCtx.fillText(incomingMissile ? 'MSL!' : rwrLocked ? 'LOCK' : 'CLR', 370, 42);

    if (lockedTargetName) {
      leftMfdCtx.fillStyle = '#fbbf24';
      leftMfdCtx.textAlign = 'left';
      leftMfdCtx.font = '700 14px "JetBrains Mono", monospace';
      leftMfdCtx.fillText(`TGT ${lockedTargetName} ${(lockedTargetDistM / 1000).toFixed(1)}km`, 14, 352);
    }
    leftMfdCtx.restore();
    leftMfdTexture.needsUpdate = true;
    }
    }

    // --- C. RIGHT MFD: MULTI-PAGE (SMS STORES / ENGINE & APU / COLD-START CHECKLIST / SQUADRON) ---
    if (drawRightAndRwr) {
    rightMfdCtx.save();
    rightMfdCtx.scale(512 / 384, 512 / 384);
    rightMfdCtx.fillStyle = '#060a0e';
    rightMfdCtx.fillRect(0, 0, 384, 384);

    if (!avionicsLive && !chairFly.batteryOn) {
      rightMfdCtx.restore();
      rightMfdTexture.needsUpdate = true;
    } else if (!avionicsLive && chairFly.batteryOn) {
      // On battery alone, show live Cold-Start Checklist on Right MFD so pilot can follow ramp startup!
      rightMfdCtx.fillStyle = '#f59e0b';
      rightMfdCtx.font = '700 16px "JetBrains Mono", monospace';
      rightMfdCtx.textAlign = 'left';
      rightMfdCtx.fillText('BAT PWR · COLD-START CHECKLIST', 18, 36);
      const items = evaluateColdStartChecklist(chairFly);
      rightMfdCtx.font = '700 14px "JetBrains Mono", monospace';
      for (let idx = 0; idx < items.length; idx++) {
        const it = items[idx];
        rightMfdCtx.fillStyle = it.done ? '#34f595' : '#94a3b8';
        rightMfdCtx.fillText(`${it.done ? '[OK]' : '[  ]'} ${it.label}`, 18, 76 + idx * 32);
      }
      rightMfdCtx.fillStyle = '#38bdf8';
      rightMfdCtx.fillText(`APU ${Math.round(chairFly.apuSpool * 100)}% · L:${Math.round(chairFly.leftEngineRpm * 100)}% · R:${Math.round(chairFly.rightEngineRpm * 100)}%`, 18, 356);
      rightMfdCtx.restore();
      rightMfdTexture.needsUpdate = true;
    } else {
    // OSB softkey labels
    rightMfdCtx.font = '700 13px "JetBrains Mono", monospace';
    rightMfdCtx.textAlign = 'center';
    const topOsbR = ['SMS', 'ENG', 'CHK', 'SQD', 'BIT'];
    const activeRIdx = chairFly.rightMfdPage === 'STORES' ? 0 : chairFly.rightMfdPage === 'ENG' ? 1 : chairFly.rightMfdPage === 'CHKLIST' ? 2 : 3;
    for (let i = 0; i < 5; i++) {
      rightMfdCtx.fillStyle = i === activeRIdx ? '#f5b841' : '#5eead4';
      rightMfdCtx.fillText(topOsbR[i], 56 + i * 68, 18);
    }

    if (chairFly.rightMfdPage === 'CHKLIST') {
      const items = evaluateColdStartChecklist(chairFly);
      rightMfdCtx.textAlign = 'left';
      rightMfdCtx.fillStyle = '#38bdf8';
      rightMfdCtx.font = '700 15px "JetBrains Mono", monospace';
      rightMfdCtx.fillText('SU-30MKI STARTUP & FLIGHT CHECKLIST', 18, 52);
      rightMfdCtx.font = '700 14px "JetBrains Mono", monospace';
      for (let idx = 0; idx < items.length; idx++) {
        const it = items[idx];
        rightMfdCtx.fillStyle = it.done ? '#34f595' : '#e2e8f0';
        rightMfdCtx.fillText(`${it.done ? '[OK]' : '[  ]'} ${it.label}`, 18, 88 + idx * 31);
      }
      rightMfdCtx.fillStyle = '#f59e0b';
      rightMfdCtx.fillText(`HYD ${Math.round(chairFly.hydraulicPsi)} PSI · CANOPY ${chairFly.canopyClosed ? 'LOCKED' : 'OPEN'}`, 18, 356);
      rightMfdCtx.restore();
      rightMfdTexture.needsUpdate = true;
    } else if (chairFly.rightMfdPage === 'ENG') {
      rightMfdCtx.textAlign = 'left';
      rightMfdCtx.fillStyle = '#38bdf8';
      rightMfdCtx.font = '700 16px "JetBrains Mono", monospace';
      rightMfdCtx.fillText('SATURN AL-31FP PROPULSION & BUS', 18, 52);
      const drawBar = (label: string, val: number, y: number, col: string) => {
        rightMfdCtx.fillStyle = '#cbd5e1';
        rightMfdCtx.font = '700 14px "JetBrains Mono", monospace';
        rightMfdCtx.fillText(`${label} ${Math.round(val * 100)}%`, 18, y);
        rightMfdCtx.strokeStyle = 'rgba(148,163,184,0.4)';
        rightMfdCtx.strokeRect(18, y + 6, 344, 16);
        rightMfdCtx.fillStyle = col;
        rightMfdCtx.fillRect(20, y + 8, Math.max(0, Math.min(1, val)) * 340, 12);
      };
      drawBar('AL-31FP LEFT RPM ', chairFly.leftEngineRpm, 92, chairFly.leftEngineRpm >= 0.55 ? '#34f595' : '#f59e0b');
      drawBar('AL-31FP RIGHT RPM', chairFly.rightEngineRpm, 146, chairFly.rightEngineRpm >= 0.55 ? '#34f595' : '#f59e0b');
      drawBar('APU BLEED SPOOL  ', chairFly.apuSpool, 200, '#38bdf8');
      drawBar('HYDRAULIC 3000PSI', chairFly.hydraulicPsi / 3000, 254, chairFly.hydraulicPsi >= 2200 ? '#34f595' : '#ef4444');
      rightMfdCtx.fillStyle = '#e2e8f0';
      rightMfdCtx.fillText(`FUEL L:${chairFly.leftEngineFuel ? 'OPEN' : 'SHUT'} · R:${chairFly.rightEngineFuel ? 'OPEN' : 'SHUT'} · BAT:${chairFly.batteryOn ? '28V' : '0V'}`, 18, 316);
      rightMfdCtx.fillStyle = '#f59e0b';
      rightMfdCtx.fillText(`THRUST ${Math.round(player.thrustKn)} kN · FUEL ${Math.round((player.fuelKg / Math.max(1, player.maxFuelKg)) * 100)}%`, 18, 348);
      rightMfdCtx.restore();
      rightMfdTexture.needsUpdate = true;
    } else if (chairFly.rightMfdPage === 'SQUADRON') {
      rightMfdCtx.textAlign = 'left';
      rightMfdCtx.fillStyle = '#38bdf8';
      rightMfdCtx.font = '700 15px "JetBrains Mono", monospace';
      rightMfdCtx.fillText('SQUADRON DATALINK ROSTER', 18, 52);
      if (squadronRoster.length === 0) {
        rightMfdCtx.fillStyle = '#94a3b8';
        rightMfdCtx.fillText('SOLO SORTIE · DEPLOY SQUADRON IN HANGAR', 18, 120);
      } else {
        rightMfdCtx.font = '700 14px "JetBrains Mono", monospace';
        for (let idx = 0; idx < Math.min(6, squadronRoster.length); idx++) {
          const m = squadronRoster[idx];
          rightMfdCtx.fillStyle = m.isPlayer ? '#fbbf24' : m.alive ? '#34f595' : '#ef4444';
          rightMfdCtx.fillText(`${idx + 1}. ${m.callsign} ${m.shortName} · ${m.aiAction} · ${Math.round(m.hp)}%`, 18, 92 + idx * 38);
        }
      }
      rightMfdCtx.restore();
      rightMfdTexture.needsUpdate = true;
    } else {

    // Crisp Su-30MKI Top-Down Planform Silhouette with Live Pylon Ordnance Status!
    rightMfdCtx.strokeStyle = '#38bdf8';
    rightMfdCtx.lineWidth = 2.2;
    rightMfdCtx.beginPath();
    rightMfdCtx.moveTo(96, 52);
    rightMfdCtx.lineTo(106, 98);
    rightMfdCtx.lineTo(126, 110); // Stbd canard
    rightMfdCtx.lineTo(112, 122);
    rightMfdCtx.lineTo(164, 158); // Stbd main wing
    rightMfdCtx.lineTo(164, 174);
    rightMfdCtx.lineTo(114, 170);
    rightMfdCtx.lineTo(132, 194); // Stbd tailplane
    rightMfdCtx.lineTo(108, 202);
    rightMfdCtx.lineTo(96, 212);  // Tail stinger
    rightMfdCtx.lineTo(84, 202);
    rightMfdCtx.lineTo(60, 194);  // Port tailplane
    rightMfdCtx.lineTo(78, 170);
    rightMfdCtx.lineTo(28, 174);  // Port main wing
    rightMfdCtx.lineTo(28, 158);
    rightMfdCtx.lineTo(80, 122);
    rightMfdCtx.lineTo(66, 110);  // Port canard
    rightMfdCtx.lineTo(86, 98);
    rightMfdCtx.closePath();
    rightMfdCtx.stroke();

    // Plot all 4 live wing pylon stations on silhouette
    const pylonXY: Array<[number, number]> = [
      [62, 160],
      [130, 160],
      [42, 166],
      [150, 166],
    ];
    for (let p = 0; p < 4; p++) {
      const loaded = player.pylonLoaded[p];
      rightMfdCtx.fillStyle = loaded ? '#34f595' : '#334155';
      rightMfdCtx.fillRect(pylonXY[p][0] - 4, pylonXY[p][1] - 8, 8, 18);
    }

    // Twin AL-31FP Engine Bars (Right Side)
    const thrPct = Math.round(player.throttle * 100);
    const barCol = player.throttle > 1.0 ? '#f59e0b' : '#34f595';
    for (let e = 0; e < 2; e++) {
      const bx = 198 + e * 46;
      rightMfdCtx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
      rightMfdCtx.strokeRect(bx, 48, 28, 124);
      const fillH = Math.min(1, player.throttle / 1.15) * 120;
      rightMfdCtx.fillStyle = barCol;
      rightMfdCtx.fillRect(bx + 2, 170 - fillH, 24, fillH);
      rightMfdCtx.fillStyle = '#e2e8f0';
      rightMfdCtx.font = '700 13px "JetBrains Mono", monospace';
      rightMfdCtx.textAlign = 'center';
      rightMfdCtx.fillText(`AL${e + 1}`, bx + 14, 190);
    }

    const fuelPct = Math.round((player.fuelKg / Math.max(1, player.maxFuelKg)) * 100);
    const massT = (player.massKg / 1000).toFixed(1);
    rightMfdCtx.textAlign = 'left';
    rightMfdCtx.fillStyle = '#e8e4da';
    rightMfdCtx.font = '700 14px "JetBrains Mono", monospace';
    rightMfdCtx.fillText(`${Math.round(player.thrustKn)}kN`, 292, 68);
    rightMfdCtx.fillStyle = player.afterburner > 0.1 ? '#f59e0b' : '#34f595';
    rightMfdCtx.fillText(`${thrPct}%${player.afterburner > 0.1 ? 'AB' : ''}`, 292, 92);
    rightMfdCtx.fillStyle = fuelPct < 20 ? '#ef4444' : '#38bdf8';
    rightMfdCtx.fillText(`F:${fuelPct}%`, 292, 118);
    rightMfdCtx.fillStyle = '#e8e4da';
    rightMfdCtx.fillText(`${massT}t`, 292, 144);
    rightMfdCtx.fillText(`FLR ${player.flares}`, 292, 170);

    // Stores & Gun summary (authentic per-aircraft designations!)
    const activeSpec = getAircraftSpec(aircraftId);
    const activeWpnTag =
      player.weaponMode === 'r77'
        ? activeSpec.bvrMissileLabel
        : player.weaponMode === 'r73'
          ? activeSpec.irMissileLabel
          : activeSpec.gunShortLabel;
    rightMfdCtx.fillStyle = '#f8fafc';
    rightMfdCtx.font = '700 14px "JetBrains Mono", monospace';
    rightMfdCtx.fillText(
      `${activeSpec.irMissileLabel}:${player.missiles}/${player.maxMissiles}  ${activeSpec.bvrMissileLabel}:${player.bvrMissiles}/${player.maxBvrMissiles}`,
      20,
      234,
    );
    rightMfdCtx.fillText(
      `${activeSpec.gunShortLabel}:${player.cannonAmmo} · ${activeWpnTag} · CHF:${player.chaff}`,
      20,
      258,
    );

    const hpFrac = Math.max(0, Math.min(1, player.hp / Math.max(1, player.maxHp)));
    rightMfdCtx.fillStyle = '#94a3b8';
    rightMfdCtx.font = '700 14px "JetBrains Mono", monospace';
    rightMfdCtx.fillText(`HULL INTEGRITY ${Math.round(hpFrac * 100)}%`, 20, 288);
    rightMfdCtx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    rightMfdCtx.strokeRect(20, 296, 344, 18);
    rightMfdCtx.fillStyle = hpFrac > 0.5 ? '#34f595' : hpFrac > 0.25 ? '#f59e0b' : '#ef4444';
    rightMfdCtx.fillRect(22, 298, 340 * hpFrac, 14);

    rightMfdCtx.fillStyle = player.gearDown ? '#34f595' : '#64748b';
    rightMfdCtx.fillText(`GEAR:${player.gearDown ? 'DN' : 'UP'}`, 20, 340);
    rightMfdCtx.fillStyle = player.airbrakeOn ? '#f59e0b' : '#64748b';
    rightMfdCtx.fillText(`BRK:${player.airbrakeOn ? 'OUT' : 'IN'}`, 132, 340);
    rightMfdCtx.fillStyle = chairFly.masterArm ? '#ef4444' : '#34f595';
    rightMfdCtx.fillText(chairFly.masterArm ? 'MASTER:ARM' : 'MASTER:SAFE', 238, 340);

    rightMfdCtx.fillStyle = '#38bdf8';
    rightMfdCtx.font = '700 13px "JetBrains Mono", monospace';
    rightMfdCtx.fillText(`FLP:${player.flaps.toUpperCase()} · SAS:${player.sasEnabled ? 'ON' : 'OFF'} · ALT:${player.altHoldEnabled ? 'HOLD' : 'MAN'}`, 20, 368);
    rightMfdCtx.restore();
    rightMfdTexture.needsUpdate = true;
    }
    }
    }
  };

  return {
    root,
    hudGlass,
    stickPivot,
    throttlePivot,
    stickAnchorLocal,
    throttleAnchorLocal,
    controls,
    interactableMeshes,
    hudTexture,
    leftMfdTexture,
    rightMfdTexture,
    setHoveredControl,
    updateInstruments,
  };
}
