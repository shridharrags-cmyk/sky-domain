import React, { useEffect, useRef } from 'react';
import type { HudSnapshot, WorldLandmark } from '../sim/types';

interface RadarScopeProps {
  hud: HudSnapshot;
  size?: number;
  labelBottom?: boolean;
  onOpenWorldMap?: () => void;
}

const LANDMARK_COLORS: Record<WorldLandmark['category'], string> = {
  airbase: '#fbbf24',
  plant: '#fb923c',
  carrier: '#38bdf8',
  canyon: '#f87171',
  mountain: '#a3e635',
  snow: '#e0f2fe',
  island: '#2dd4bf',
  bridge: '#fcd34d',
  city: '#c084fc',
};

export const RadarScope: React.FC<RadarScopeProps> = ({
  hud,
  size = 140,
  labelBottom = false,
  onOpenWorldMap,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const r = w * 0.44;
    const isRoam = hud.gameMode === 'roam';

    ctx.clearRect(0, 0, w, h);

    // Subtle crisp transparent aviation compass-map disc
    const bg = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    bg.addColorStop(0, isRoam ? 'rgba(10, 24, 34, 0.62)' : 'rgba(12, 22, 30, 0.58)');
    bg.addColorStop(0.75, 'rgba(9, 15, 24, 0.72)');
    bg.addColorStop(1, 'rgba(6, 10, 16, 0.84)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    // Forward radar / vision cone wedge (±38° heading-up)
    ctx.fillStyle = isRoam ? 'rgba(56, 189, 248, 0.08)' : 'rgba(72, 245, 168, 0.08)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, -Math.PI / 2 - 0.64, -Math.PI / 2 + 0.64);
    ctx.closePath();
    ctx.fill();

    // Range rings
    ctx.strokeStyle = 'rgba(215, 235, 245, 0.22)';
    ctx.lineWidth = 1;
    for (const frac of [0.34, 0.67, 1.0]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle crosshairs
    ctx.strokeStyle = 'rgba(215, 235, 245, 0.14)';
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    ctx.stroke();

    // Rotating Cardinal Compass Rose Letters (N/E/S/W) around inner rim!
    const hRad = (hud.headingDeg * Math.PI) / 180;
    const cardinals: Array<{ label: string; deg: number; col: string }> = [
      { label: 'N', deg: 0, col: '#fbbf24' },
      { label: 'E', deg: 90, col: 'rgba(226,238,248,0.72)' },
      { label: 'S', deg: 180, col: 'rgba(226,238,248,0.72)' },
      { label: 'W', deg: 270, col: 'rgba(226,238,248,0.72)' },
    ];
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const c of cardinals) {
      const a = (c.deg * Math.PI) / 180 - hRad - Math.PI / 2;
      const tx = cx + Math.cos(a) * (r - 8);
      const ty = cy + Math.sin(a) * (r - 8);
      ctx.fillStyle = c.col;
      ctx.fillText(c.label, tx, ty);
    }

    // Sweeping beam (only in Dogfight combat mode)
    if (!isRoam) {
      const sweep = ((performance.now() * 0.0022) % (Math.PI * 2)) - Math.PI / 2;
      ctx.strokeStyle = 'rgba(72, 245, 168, 0.34)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(sweep) * r, cy + Math.sin(sweep) * r);
      ctx.stroke();
    }

    // Runway 28 heading-up vector line
    const rv = hud.runwayRadarVec;
    ctx.strokeStyle = 'rgba(255, 196, 108, 0.85)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx + rv.x1 * r, cy + rv.z1 * r);
    ctx.lineTo(cx + rv.x2 * r, cy + rv.z2 * r);
    ctx.stroke();

    // World Landmarks (City, Snowy Mountains, Snow-Capped Peaks, Power Plant, Dam, Canyon, CVN-69, Volcano)
    ctx.font = 'bold 7.5px monospace';
    ctx.textAlign = 'center';
    for (const lm of hud.landmarkBlips) {
      const lx = cx + lm.dx * r;
      const ly = cy + lm.dz * r;
      const col = LANDMARK_COLORS[lm.category] || '#fbbf24';

      if (lm.isActiveWaypoint) {
        // Dashed golden compass guide vector from player nose straight to chosen landmark!
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(lx, ly);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(lx, ly, 5.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(lx, ly, lm.isActiveWaypoint ? 3.2 : 2.3, 0, Math.PI * 2);
      ctx.fill();

      if (isRoam || lm.isActiveWaypoint) {
        ctx.fillStyle = lm.isActiveWaypoint ? '#fef08a' : 'rgba(241, 245, 249, 0.88)';
        ctx.fillText(lm.shortName, lx, ly - 7);
      }
    }

    // Combat Blips (Hostiles, Ace boss diamond, Incoming missiles)
    for (const blip of hud.radarBlips) {
      const bx = cx + blip.dx * r;
      const by = cy + blip.dz * r;
      if (blip.isMissile) {
        ctx.fillStyle = '#ff3b4e';
        ctx.beginPath();
        ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (blip.isAce) {
        ctx.fillStyle = '#ff5468';
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(bx, by - 5.2);
        ctx.lineTo(bx + 5.2, by);
        ctx.lineTo(bx, by + 5.2);
        ctx.lineTo(bx - 5.2, by);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = blip.isLocked ? '#4af5a8' : '#ff9f43';
        ctx.fillRect(bx - 3, by - 3, 6, 6);
        if (blip.isLocked) {
          ctx.strokeStyle = '#4af5a8';
          ctx.lineWidth = 1.3;
          ctx.strokeRect(bx - 6.5, by - 6.5, 13, 13);
        }
      }
    }

    // Center player fighter chevron
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx - 4.5, cy + 4.5);
    ctx.lineTo(cx, cy + 2);
    ctx.lineTo(cx + 4.5, cy + 4.5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // Outer crisp rim
    ctx.strokeStyle = hud.incomingMissile
      ? 'rgba(255, 68, 88, 0.92)'
      : hud.outOfCombatZone
        ? 'rgba(244, 63, 94, 0.92)'
        : hud.rwrLocked
          ? 'rgba(255, 180, 76, 0.85)'
          : isRoam
            ? 'rgba(56, 189, 248, 0.55)'
            : 'rgba(226, 238, 248, 0.45)';
    ctx.lineWidth = hud.incomingMissile || hud.outOfCombatZone ? 2.2 : 1.3;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }, [hud]);

  return (
    <div
      className="relative select-none pointer-events-auto"
      style={{ width: size, height: size }}
    >
      <button
        type="button"
        onClick={onOpenWorldMap}
        title="Click or press N to open full 160km World Navigation Map"
        aria-label="Open World Navigation Map"
        className="w-full h-full block cursor-pointer focus:outline-none"
      >
        <canvas ref={canvasRef} width={172} height={172} className="w-full h-full" />
      </button>
      <div
        className={`absolute left-1/2 -translate-x-1/2 font-mono-tech text-[9px] tracking-[0.14em] text-slate-200/90 hud-stroke whitespace-nowrap pointer-events-none ${
          labelBottom ? '-bottom-3.5' : '-top-3.5'
        }`}
      >
        {hud.incomingMissile ? (
          <span className="text-rose-400 font-bold">MSL {String(hud.incomingMissileBearingDeg).padStart(3, '0')}°</span>
        ) : hud.gameMode === 'roam' ? (
          <span className="text-sky-200 font-semibold">NAV · 38KM [N]</span>
        ) : (
          <span>N011M · 6.5KM</span>
        )}
      </div>
    </div>
  );
};
