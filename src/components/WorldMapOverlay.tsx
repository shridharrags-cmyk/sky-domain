import React, { useEffect, useRef } from 'react';
import { Compass, MapPin, Navigation, Plane, X } from 'lucide-react';
import {
  DOGFIGHT_ARENA_CENTER_X,
  DOGFIGHT_ARENA_CENTER_Z,
  DOGFIGHT_ARENA_RADIUS_M,
  getSnowRegionFactor,
  getTerrainHeight,
  headingDegFromForward,
  WORLD_LANDMARKS,
} from '../sim/terrainMath';
import type { HudSnapshot, WorldLandmark } from '../sim/types';

interface WorldMapOverlayProps {
  hud: HudSnapshot;
  open: boolean;
  onClose: () => void;
  onSelectWaypoint: (landmarkId: string | null) => void;
  onFastTravel: (landmarkId: string) => void;
}

// Covers the full 96 km x 96 km core continent (where all 11 distant biomes live!)
const MAP_WORLD_HALF_SPAN = 46000;
const MAP_RES = 384;

let cachedTerrainImage: ImageData | null = null;

function buildTopographicBitmap(ctx: CanvasRenderingContext2D): ImageData {
  if (cachedTerrainImage) return cachedTerrainImage;
  const img = ctx.createImageData(MAP_RES, MAP_RES);
  const data = img.data;

  for (let py = 0; py < MAP_RES; py++) {
    const wz = ((py / (MAP_RES - 1)) * 2 - 1) * MAP_WORLD_HALF_SPAN;
    for (let px = 0; px < MAP_RES; px++) {
      const wx = ((px / (MAP_RES - 1)) * 2 - 1) * MAP_WORLD_HALF_SPAN;
      const h = getTerrainHeight(wx, wz, false);
      const hDx = getTerrainHeight(wx + 240, wz, false);
      const hDz = getTerrainHeight(wx, wz + 240, false);

      // Subtle NW directional hillshade for genuine satellite topographic relief!
      const nx = (h - hDx) / 240;
      const nz = (h - hDz) / 240;
      const shade = Math.max(0.55, Math.min(1.28, 0.94 + (-nx * 0.55 - nz * 0.55) * 0.65));

      let r = 18;
      let g = 46;
      let b = 78;

      if (h < -0.6) {
        // Deep pelagic ocean -> sunlit turquoise coastal shallows
        const shallow = Math.max(0, Math.min(1, 1 + h / 22));
        r = 10 + shallow * 18;
        g = 34 + shallow * 74;
        b = 64 + shallow * 62;
      } else if (h < 12) {
        // Golden sandy coastal beaches
        r = 148 * shade;
        g = 136 * shade;
        b = 104 * shade;
      } else {
        const snow = getSnowRegionFactor(wx, wz, h);
        const isCanyon = wx > 6500 && wz < 2500 && h < 420;
        if (snow > 0.35) {
          // Boreal Snowy Mountains & Sentinel Snow-Capped Super-Peaks!
          const s = Math.min(1, (snow - 0.35) / 0.65);
          r = (128 + s * 114) * shade;
          g = (138 + s * 108) * shade;
          b = (152 + s * 98) * shade;
        } else if (isCanyon) {
          // Ironwood Grand Canyon red sandstone
          r = 128 * shade;
          g = 76 * shade;
          b = 54 * shade;
        } else if (h > 950) {
          // Exposed high granite alpine ridges
          r = 104 * shade;
          g = 100 * shade;
          b = 98 * shade;
        } else if (h > 340) {
          // High timberline & rocky foothills
          r = 62 * shade;
          g = 86 * shade;
          b = 54 * shade;
        } else {
          // Lush emerald valley & forest canopy
          r = 46 * shade;
          g = 82 * shade;
          b = 46 * shade;
        }
      }

      // Crisp contour lines every 350m elevation
      if (h > 40) {
        const mod = h % 350;
        if (mod < 16) {
          r *= 0.84;
          g *= 0.84;
          b *= 0.84;
        }
      }

      const idx = (py * MAP_RES + px) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[idx + 3] = 255;
    }
  }
  cachedTerrainImage = img;
  return img;
}

const CATEGORY_COLORS: Record<WorldLandmark['category'], string> = {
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

export const WorldMapOverlay: React.FC<WorldMapOverlayProps> = ({
  hud,
  open,
  onClose,
  onSelectWaypoint,
  onFastTravel,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bmp = buildTopographicBitmap(ctx);
    ctx.putImageData(bmp, 0, 0);

    const toPx = (wx: number, wz: number) => ({
      x: ((wx / MAP_WORLD_HALF_SPAN) * 0.5 + 0.5) * MAP_RES,
      y: ((wz / MAP_WORLD_HALF_SPAN) * 0.5 + 0.5) * MAP_RES,
    });

    // Subtle latitude / longitude tactical navigation grid (every 10 km)
    ctx.strokeStyle = 'rgba(226, 238, 248, 0.14)';
    ctx.lineWidth = 1;
    for (let km = -40; km <= 40; km += 10) {
      const p = toPx(km * 1000, km * 1000);
      ctx.beginPath();
      ctx.moveTo(p.x, 0);
      ctx.lineTo(p.x, MAP_RES);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p.y);
      ctx.lineTo(MAP_RES, p.y);
      ctx.stroke();
    }

    // Dogfight Arena Circle (when in Dogfight mode)
    if (hud.gameMode === 'dogfight') {
      const ac = toPx(DOGFIGHT_ARENA_CENTER_X, DOGFIGHT_ARENA_CENTER_Z);
      const ar = (DOGFIGHT_ARENA_RADIUS_M / (MAP_WORLD_HALF_SPAN * 2)) * MAP_RES;
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.85)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(ac.x, ac.y, ar, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Active Waypoint Flight Path Bearing Guide Line
    const playerP = toPx(hud.playerWorldX, hud.playerWorldZ);
    if (hud.activeWaypoint) {
      const lm = WORLD_LANDMARKS.find((l) => l.id === hud.activeWaypoint?.id);
      if (lm) {
        const lp = toPx(lm.x, lm.z);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.92)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(playerP.x, playerP.y);
        ctx.lineTo(lp.x, lp.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Draw all 11 World Landmarks across all distant biomes!
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    for (const lm of WORLD_LANDMARKS) {
      const p = toPx(lm.x, lm.z);
      const isSelected = hud.activeWaypoint?.id === lm.id;
      const col = CATEGORY_COLORS[lm.category] || '#fbbf24';

      if (isSelected) {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(p.x, p.y, isSelected ? 4.2 : 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090d14';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Label with dark outline + smart offsets so close neighbors (DAM / PLANT / RWY28) never overlap!
      const lxOff = lm.id === 'dam' ? -20 : lm.id === 'plant' ? -18 : lm.id === 'airbase' ? 20 : 0;
      const lyOff = lm.id === 'dam' ? -10 : lm.id === 'plant' ? 12 : lm.id === 'airbase' ? 11 : -7;
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = 'rgba(8, 12, 18, 0.92)';
      ctx.strokeText(lm.shortName, p.x + lxOff, p.y + lyOff);
      ctx.fillStyle = isSelected ? '#fef08a' : '#f8fafc';
      ctx.fillText(lm.shortName, p.x + lxOff, p.y + lyOff);
    }

    // Draw Player Fighter Icon + Heading Vector Cone
    const hRad = (hud.headingDeg * Math.PI) / 180;
    ctx.save();
    ctx.translate(playerP.x, playerP.y);
    ctx.rotate(hRad);
    // Heading sightline
    ctx.strokeStyle = 'rgba(74, 245, 168, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -34);
    ctx.stroke();
    // Player fighter chevron
    ctx.fillStyle = '#4af5a8';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(-6, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [open, hud]);

  if (!open) return null;

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const nz = (e.clientY - rect.top) / rect.height;
    const clickX = (nx * 2 - 1) * MAP_WORLD_HALF_SPAN;
    const clickZ = (nz * 2 - 1) * MAP_WORLD_HALF_SPAN;

    let closest: WorldLandmark | null = null;
    let closestDist = 9500;
    for (const lm of WORLD_LANDMARKS) {
      const d = Math.hypot(lm.x - clickX, lm.z - clickZ);
      if (d < closestDist) {
        closestDist = d;
        closest = lm;
      }
    }
    if (closest) {
      onSelectWaypoint(hud.activeWaypoint?.id === closest.id ? null : closest.id);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950/84 flex items-center justify-center p-3 sm:p-6 pointer-events-auto">
      <div className="w-full max-w-4xl bg-zinc-950 border border-stone-200/25 p-4 sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto">
        <div className="flex items-center justify-between gap-2 border-b border-stone-200/15 pb-2.5">
          <div className="flex items-center gap-2">
            <Compass className="w-5 h-5 text-amber-300" />
            <div>
              <div className="font-mono-tech text-[10px] tracking-[0.22em] text-amber-300 uppercase">
                160 KM CONTINENT · TACTICAL NAVIGATION CHART
              </div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-stone-50 tracking-wide">
                WORLD BIOME &amp; COMPASS MAP
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close World Map"
            className="min-h-[36px] px-3 bg-zinc-900 hover:bg-zinc-800 border border-stone-200/25 text-stone-100 font-mono-tech text-[11px] flex items-center gap-1.5"
          >
            <span>CLOSE [N]</span>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[1.15fr_1fr] gap-4 items-start">
          {/* Live Satellite Topographic Canvas */}
          <div className="relative border border-stone-200/25 bg-slate-950 aspect-square w-full max-w-[460px] mx-auto">
            <canvas
              ref={canvasRef}
              width={MAP_RES}
              height={MAP_RES}
              onClick={handleCanvasClick}
              className="w-full h-full cursor-crosshair block"
            />
            <div className="absolute top-2 left-1/2 -translate-x-1/2 bg-zinc-950/82 border border-stone-200/20 px-2.5 py-0.5 font-mono-tech text-[10px] font-bold text-stone-100 pointer-events-none whitespace-nowrap">
              N · 000° (SNOW-CAPPED PEAKS)
            </div>
            <div className="absolute bottom-2 left-1/2 -translate-x-1/2 bg-zinc-950/82 border border-stone-200/20 px-2.5 py-0.5 font-mono-tech text-[10px] font-bold text-stone-100 pointer-events-none whitespace-nowrap">
              S · 180° (OCEAN · CVN-69 · VOLCANO)
            </div>
            <div className="absolute top-2 right-2 bg-zinc-950/80 border border-stone-200/20 px-2 py-0.5 font-mono-tech text-[9px] text-emerald-300 pointer-events-none">
              GRID: 10 KM
            </div>
          </div>

          {/* Clickable Landmark Waypoint Directory */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between font-mono-tech text-[10px] tracking-[0.16em] text-stone-300 uppercase mb-0.5">
              <span>CLICK DESTINATION TO SET COMPASS GUIDE</span>
              {hud.activeWaypoint && (
                <button
                  type="button"
                  onClick={() => onSelectWaypoint(null)}
                  className="text-amber-300 hover:text-amber-200 underline"
                >
                  CLEAR NAV
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-1.5 max-h-[395px] overflow-y-auto pr-1">
              {WORLD_LANDMARKS.map((lm) => {
                const distKm = Math.hypot(lm.x - hud.playerWorldX, lm.z - hud.playerWorldZ) / 1000;
                const brg = Math.round(
                  headingDegFromForward(lm.x - hud.playerWorldX, lm.z - hud.playerWorldZ),
                ) % 360;
                const isActive = hud.activeWaypoint?.id === lm.id;
                const dotColor = CATEGORY_COLORS[lm.category] || '#fbbf24';

                return (
                  <div
                    key={lm.id}
                    className={`w-full px-3 py-2 border transition flex items-center justify-between gap-2 ${
                      isActive
                        ? 'bg-amber-500/20 border-amber-300 text-amber-50'
                        : 'bg-zinc-900/80 border-stone-200/15 text-stone-200 hover:border-stone-200/45'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectWaypoint(isActive ? null : lm.id)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: dotColor }}
                      />
                      <div className="min-w-0">
                        <div className="font-mono-tech text-[11px] font-bold tracking-wider truncate">
                          {lm.name}
                        </div>
                        {lm.description && (
                          <div className="font-mono-tech text-[9px] text-stone-400 truncate">
                            {lm.description}
                          </div>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right font-mono-tech">
                        <div className="text-[11px] font-bold text-amber-200">
                          {distKm.toFixed(1)} KM
                        </div>
                        <div className="text-[9px] text-stone-300 flex items-center justify-end gap-1">
                          <Navigation className="w-2.5 h-2.5" />
                          <span>HDG {String(brg).padStart(3, '0')}°</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onFastTravel(lm.id);
                          onClose();
                        }}
                        title={`Warp directly to ${lm.name}`}
                        className="min-h-[30px] px-2 bg-sky-500/20 hover:bg-sky-400 hover:text-zinc-950 border border-sky-400/50 text-sky-200 font-mono-tech text-[9px] font-bold tracking-wider uppercase flex items-center gap-1 whitespace-nowrap transition"
                      >
                        <Plane className="w-3 h-3" />
                        <span>FLY HERE</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {hud.activeWaypoint && (
              <div className="mt-1 px-3 py-2 bg-emerald-950/50 border border-emerald-400/50 font-mono-tech text-[10px] text-emerald-100 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-emerald-300" />
                  <span>NAV LOCKED: {hud.activeWaypoint.name}</span>
                </span>
                <span className="font-bold text-amber-200">
                  {String(hud.activeWaypoint.bearingDeg).padStart(3, '0')}° · {hud.activeWaypoint.distKm.toFixed(1)} KM
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
