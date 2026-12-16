import React, { useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  CloudSun,
  Crosshair,
  Eye,
  Flame,
  Gauge,
  Hand,
  Map,
  Mic,
  Navigation,
  Pause,
  Plane,
  Radio,
  SlidersHorizontal,
  Smartphone,
  Timer,
  Users,
  Video,
  Volume2,
  VolumeX,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { AEROBATIC_MANEUVERS } from '../sim/aerobatics';
import { getAircraftSpec } from '../sim/aircraftCatalog';
import type { FollowTrackMode } from '../sim/flightControlAssist';
import type { AudioStudioState } from '../sim/audioEngine';
import type {
  AerobaticManeuverId,
  AirshowSmokeMode,
  AtmospherePreset,
  ChairFlySystems,
  HudSnapshot,
  QualityTier,
  SquadronOrder,
} from '../sim/types';
import { RadarScope } from './RadarScope';

export type SimAction =
  | 'missile'
  | 'flare'
  | 'chaff'
  | 'gear'
  | 'brake'
  | 'wep'
  | 'flaps'
  | 'sas'
  | 'althold'
  | 'arm'
  | 'weapon'
  | 'radar';

interface FlightHudProps {
  hud: HudSnapshot;
  audioStudio: AudioStudioState | null;
  touchDeckActive: boolean;
  onToggleTouchDeck: () => void;
  onOpenWorldMap: () => void;
  onCycleAtmosphere: () => void;
  onCycleCamera: () => void;
  onCycleQuality: () => void;
  onCycleTarget: () => void;
  onSelectTarget: (targetId: number, isFriendly?: boolean) => void;
  onToggleControlMode: () => void;
  onToggleZoom: () => void;
  onToggleTargetTrack: () => void;
  onSetFollowTrack: (mode: FollowTrackMode) => void;
  onTogglePsm: () => void;
  onToggleMute: () => void;
  onStartWsoPtt: () => void;
  onStopWsoPtt: () => void;
  onPause: () => void;
  onToggleWebcam: () => void;
  onCalibrateWebcam: () => void;
  onUpdateChairFly: (patch: Partial<ChairFlySystems>) => void;
  onAction: (action: SimAction) => void;
  onSetThrottleDetent: (level: number) => void;
  onTriggerManeuver: (id: AerobaticManeuverId) => void;
  onCancelManeuver: () => void;
  onCycleSmoke: () => void;
  onTriggerAngelFlares: () => void;
  onToggleSlowMo: () => void;
  onTriggerMachBoost: () => void;
  onToggleFlybyCam: () => void;
  onOpenHangar: () => void;
  onSwitchSquadronSlot: (slot: number) => void;
  onSetSquadronOrder: (order: SquadronOrder) => void;
}

const ATMOSPHERE_LABELS: Record<AtmospherePreset, string> = {
  daylight: 'DAY',
  dawn: 'DAWN',
  cordium: 'DUSK',
  twilight: 'TWILIGHT',
  night: 'NIGHT',
};

const QUALITY_LABELS: Record<QualityTier, string> = {
  auto: 'AUTO',
  hyper: 'HYPER',
  mobile60: '60FPS',
  high: 'HIGH',
  ultra: 'ULTRA',
};

const FLAP_LABELS = {
  up: 'UP',
  combat: 'CMBT',
  landing: 'LDG',
} as const;

const SMOKE_LABELS: Record<AirshowSmokeMode, string> = {
  off: 'OFF',
  tricolor: 'TRICOLOR',
  white: 'WHITE',
  crimson: 'CRIMSON',
};

function getCompassLabel(deg: number): string {
  const n = ((Math.round(deg) % 360) + 360) % 360;
  const dirs: Record<number, string> = {
    0: 'N',
    45: 'NE',
    90: 'E',
    135: 'SE',
    180: 'S',
    225: 'SW',
    270: 'W',
    315: 'NW',
  };
  return dirs[n] ?? String(n).padStart(3, '0');
}

/**
 * Crisp Military Su-30MKI Airframe Damage Schematic
 */
const AirframeSchematic: React.FC<{ hpRatio: number }> = ({ hpRatio }) => {
  const strokeCol =
    hpRatio > 0.6 ? '#e7e5e0' : hpRatio > 0.3 ? '#f5b841' : '#f43f5e';
  const fillCol =
    hpRatio > 0.6
      ? 'rgba(231, 229, 224, 0.14)'
      : hpRatio > 0.3
        ? 'rgba(245, 184, 65, 0.22)'
        : 'rgba(244, 63, 94, 0.28)';
  return (
    <svg viewBox="0 0 64 76" className="w-11 h-13 shrink-0" aria-hidden="true">
      <path
        d="M32 3 L35 16 L39 24 L48 29 L40 31 L59 46 L59 51 L41 47 L40 58 L51 64 L51 68 L37 64 L36 71 L33 67 L32 73 L31 67 L28 71 L27 64 L13 68 L13 64 L24 58 L23 47 L5 51 L5 46 L24 31 L16 29 L25 24 L29 16 Z"
        fill={fillCol}
        stroke={strokeCol}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <line x1="32" y1="15" x2="32" y2="28" stroke={strokeCol} strokeWidth="1.2" opacity="0.8" />
    </svg>
  );
};

export const FlightHud: React.FC<FlightHudProps> = ({
  hud,
  audioStudio,
  touchDeckActive,
  onToggleTouchDeck,
  onOpenWorldMap,
  onCycleAtmosphere,
  onCycleCamera,
  onCycleQuality,
  onCycleTarget,
  onSelectTarget,
  onToggleControlMode,
  onToggleZoom,
  onToggleTargetTrack,
  onSetFollowTrack,
  onTogglePsm,
  onToggleMute,
  onStartWsoPtt,
  onStopWsoPtt,
  onPause,
  onToggleWebcam,
  onCalibrateWebcam,
  onUpdateChairFly,
  onAction,
  onSetThrottleDetent,
  onTriggerManeuver,
  onCancelManeuver,
  onCycleSmoke,
  onTriggerAngelFlares,
  onToggleSlowMo,
  onTriggerMachBoost,
  onToggleFlybyCam,
  onOpenHangar,
  onSwitchSquadronSlot,
  onSetSquadronOrder,
}) => {
  const [bottomPanel, setBottomPanel] = useState<'none' | 'tricks' | 'deck'>('none');

  const isRoam = hud.gameMode === 'roam';
  const activeSpec = getAircraftSpec(hud.activeAircraftId);
  const hpRatio = Math.max(0, Math.min(1, hud.hp / Math.max(1, hud.maxHp)));
  const hullPct = Math.round(hpRatio * 100);
  const hullColor =
    hpRatio > 0.6 ? 'bg-stone-200' : hpRatio > 0.3 ? 'bg-amber-400' : 'bg-rose-500';
  const inCockpit = hud.cameraMode === 'cockpit';

  // Compass ticks spaced every 15° around current heading
  const baseHeading = Math.floor(hud.headingDeg / 15) * 15;
  const compassTicks: Array<{ deg: number; offsetPx: number; label: string; major: boolean }> = [];
  for (let step = -4; step <= 4; step++) {
    const d = baseHeading + step * 15;
    const norm = ((d % 360) + 360) % 360;
    const diff = d - hud.headingDeg;
    compassTicks.push({
      deg: norm,
      offsetPx: diff * 2.4,
      label: getCompassLabel(norm),
      major: norm % 45 === 0,
    });
  }

  // Shortest angular offset (-180..+180) from player heading to active NAV waypoint bearing
  let waypointTapeOffsetPx: number | null = null;
  if (hud.activeWaypoint) {
    let delta = hud.activeWaypoint.bearingDeg - hud.headingDeg;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    waypointTapeOffsetPx = Math.max(-108, Math.min(108, delta * 2.4));
  }

  const warningText =
    !isRoam && hud.incomingMissile
      ? `MISSILE ALERT · ${String(hud.incomingMissileBearingDeg).padStart(3, '0')}°`
      : hud.gpwsWarning
        ? 'PULL UP · TERRAIN'
        : !isRoam && hud.outOfCombatZone
          ? `RETURN TO COMBAT ZONE · ${(hud.combatZoneDistM / 1000).toFixed(1)} KM`
          : !isRoam && hud.blackout > 0.65
            ? 'G-LOC · EASE STICK'
            : !isRoam && hud.redout > 0.5
              ? 'NEGATIVE G · REDOUT'
              : hud.stalling
                ? 'STALL · AIRSPEED LOW'
                : !isRoam && hud.fuelPct <= 15
                  ? `BINGO FUEL · ${hud.fuelPct}%`
                  : hud.catapultActive
                    ? 'C-13 CATAPULT · LAUNCH'
                    : hud.arrestorEngaged
                      ? 'MK-7 ARRESTOR WIRE'
                      : !isRoam && !hud.chairFly.masterArm
                        ? 'MASTER ARM · SAFE'
                        : !isRoam && hud.aceActive && hud.rwrLocked
                          ? 'WARNING · CRIMSON-1 LOCK'
                          : !isRoam && hud.rwrLocked
                            ? 'WARNING · RADAR LOCK'
                            : null;

  const isIdle = hud.throttlePct <= 5;
  const isMil = hud.throttlePct >= 95 && !hud.wepActive;
  const isAb = hud.wepActive;

  return (
    <div className="fixed inset-0 pointer-events-none z-20 select-none overflow-hidden">
      {/* Pilot Anti-G Physiology: Positive-G Tunnel Vision / Blackout Vignette (Zero Blur) */}
      {hud.blackout > 0.04 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            opacity: Math.min(0.94, hud.blackout * 0.96),
            background: `radial-gradient(circle at center, rgba(0, 0, 0, ${Math.max(0, (hud.blackout - 0.55) * 1.65).toFixed(2)}) ${Math.round(52 - hud.blackout * 36)}%, rgba(0, 0, 0, 0.96) 100%)`,
          }}
        />
      )}

      {/* Pilot Anti-G Physiology: Negative-G Crimson Redout Vignette */}
      {hud.redout > 0.04 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            opacity: Math.min(0.85, hud.redout * 0.88),
            background:
              'radial-gradient(circle at center, rgba(165, 16, 24, 0.25) 30%, rgba(190, 18, 28, 0.82) 100%)',
          }}
        />
      )}

      {/* Subtle Crimson Damage Vignette on Hit */}
      {hud.damageFlash > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            opacity: Math.min(0.85, hud.damageFlash * 2.8),
            background:
              'radial-gradient(circle at center, transparent 52%, rgba(220, 34, 52, 0.62) 100%)',
          }}
        />
      )}

      {/* ================================================================= */}
      {/* 1. TOP BAR (Objectives + Flight Surface States · Compass · Score) */}
      {/* ================================================================= */}
      <div className="safe-top safe-x flex items-start justify-between gap-1.5 sm:gap-2">
        {/* Top-Left: Mode Objective / Roam Navigation + Active Systems Readout */}
        <div className="flex flex-col gap-0.5 max-w-[116px] sm:max-w-[380px] shrink-0">
          <div
            className={`hidden sm:block font-display text-[10px] font-semibold tracking-[0.22em] uppercase hud-stroke ${
              isRoam ? 'text-emerald-300/95' : 'text-amber-200/95'
            }`}
          >
            {isRoam ? 'FREE ROAM · UNRESTRICTED G' : 'DOGFIGHT ARENA · 5.8 KM'}
          </div>
          <div className="font-mono-tech text-[10px] sm:text-[12px] font-semibold tracking-[0.04em] sm:tracking-[0.06em] text-stone-100 hud-stroke leading-tight">
            {isRoam ? (
              <>
                <span className="text-amber-300">
                  {hud.activeWaypoint
                    ? `NAV ${hud.activeWaypoint.shortName} · ${hud.activeWaypoint.distKm.toFixed(1)} KM`
                    : (hud.nearestLandmark?.name ?? '160 KM CONTINENT')}
                </span>
                {hud.activeWaypoint && (
                  <span className="hidden sm:inline text-stone-300 text-[10px] ml-1.5">
                    HDG {String(hud.activeWaypoint.bearingDeg).padStart(3, '0')}°
                  </span>
                )}
              </>
            ) : (
              <>
                <span className="hidden sm:inline">
                  {hud.aceActive ? 'ELIMINATE CRIMSON-1 ACE' : 'CLEAR HOSTILE SQUADRON'}{' '}
                </span>
                <span className="text-amber-300">
                  W{hud.wave} · {hud.enemiesRemaining}
                  <span className="hidden sm:inline"> {hud.aceActive ? 'ACE' : 'LEFT'}</span>
                </span>
              </>
            )}
          </div>
          {!touchDeckActive && (
            <div className="hidden sm:flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono-tech text-[10px] tracking-[0.1em] text-stone-200/90 hud-stroke mt-0.5">
              <span className="truncate max-w-[235px]">
                {hud.nearestLandmark ? hud.nearestLandmark.name : 'CENTRAL AIRBASE'}
              </span>
            <span className="text-stone-400">·</span>
            <span className={hud.wepActive ? 'text-amber-300 font-bold' : 'text-stone-100'}>
              {hud.wepActive ? `AB ${hud.thrustKn}kN` : `THR ${hud.throttlePct}%`}
            </span>
            <span className="text-stone-400">·</span>
            <span
              className={
                isRoam
                  ? 'text-emerald-300 font-semibold'
                  : hud.fuelPct <= 20
                    ? 'text-rose-300 font-bold'
                    : 'text-stone-200'
              }
            >
              {isRoam ? 'FUEL INF' : `FUEL ${hud.fuelPct}%`}
            </span>
            {hud.tvcActive && <span className="text-amber-200 font-semibold">TVC</span>}
            {hud.flaps !== 'up' && (
              <span className="text-amber-300 font-semibold">FLP {FLAP_LABELS[hud.flaps]}</span>
            )}
            {hud.airbrakeOn && <span className="text-amber-300 font-semibold">BRK</span>}
            {hud.gearDown && <span className="text-emerald-300 font-semibold">GEAR</span>}
            {hud.chairFly.parkingBrake && <span className="text-amber-300 font-semibold">PARK BRK</span>}
            {!hud.chairFly.canopyClosed && <span className="text-amber-300 font-semibold">CANOPY</span>}
            {hud.chairFly.sasTrimHoldTimer > 0 && (
              <span className="text-sky-300 font-semibold">
                TRIM HOLD {hud.chairFly.sasTrimHoldTimer.toFixed(1)}S
              </span>
            )}
              {hud.altHoldEnabled && <span className="text-emerald-300 font-semibold">ALT HOLD</span>}
              {!hud.sasEnabled && <span className="text-rose-300 font-semibold">SAS OFF</span>}
            </div>
          )}
        </div>

        {/* Top-Center: Slim Military Compass Tape + Waypoint Caret + Contextual Warning */}
        <div className="flex flex-col items-center min-w-0">
          <div className="relative w-24 sm:w-60 h-5 sm:h-6 overflow-hidden">
            {compassTicks.map((t) => (
              <div
                key={`${t.deg}-${t.offsetPx.toFixed(1)}`}
                className="absolute top-0 flex flex-col items-center -translate-x-1/2"
                style={{ left: `calc(50% + ${t.offsetPx}px)` }}
              >
                <span
                  className={`font-mono-tech leading-none hud-stroke ${
                    t.major ? 'text-[10px] text-stone-100 font-bold' : 'text-[8px] text-stone-300/80'
                  }`}
                >
                  {t.label}
                </span>
                <div
                  className={`mt-0.5 w-px ${t.major ? 'h-2 bg-stone-100/90' : 'h-1 bg-stone-300/55'}`}
                />
              </div>
            ))}
            {/* Active NAV Waypoint Golden Diamond Caret on Compass Tape */}
            {waypointTapeOffsetPx !== null && (
              <div
                className="absolute bottom-0.5 -translate-x-1/2 w-2 h-2 rotate-45 bg-amber-400 border border-amber-100 shadow-sm"
                style={{ left: `calc(50% + ${waypointTapeOffsetPx}px)` }}
                title={hud.activeWaypoint?.name}
              />
            )}
            <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[4px] border-r-[4px] border-b-[5px] border-l-transparent border-r-transparent border-b-amber-300" />
          </div>
          <div className="font-mono-tech text-[11px] font-bold tracking-[0.16em] text-amber-200 hud-stroke leading-none">
            {String(hud.headingDeg).padStart(3, '0')}°
          </div>
        </div>

        {/* Top-Right: Total Score / Distance + Slim Action Strip */}
        <div className="flex flex-col items-end gap-1 pointer-events-auto">
          {!touchDeckActive && (
            <div className="flex items-baseline gap-2 font-mono-tech hud-stroke pointer-events-none">
              <span className="hidden sm:inline text-[10px] tracking-[0.18em] text-stone-200/85">
                {isRoam ? 'WORLD NAV' : 'TOTAL SCORE'}
              </span>
              <span className="text-sm sm:text-base font-bold text-stone-100 tracking-wider">
                {isRoam
                  ? hud.activeWaypoint
                    ? `${hud.activeWaypoint.distKm.toFixed(1)} KM`
                    : '160 KM'
                  : hud.scoreSl.toLocaleString()}
              </span>
            </div>
          )}

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenWorldMap}
              aria-label="Open 160 km World Navigation Map"
              title="Open 160 km Satellite World Map & Waypoints (N)"
              className="min-h-[28px] px-1.5 sm:px-2 flex items-center gap-1 bg-zinc-950/85 hover:bg-zinc-900 active:scale-95 text-amber-300 border border-amber-400/70 font-mono-tech text-[10px] font-bold tracking-wider transition whitespace-nowrap shrink-0"
            >
              <Map className="w-3.5 h-3.5" />
              <span>MAP</span>
              {!touchDeckActive && <span className="hidden md:inline text-[9px] text-amber-200">[N]</span>}
            </button>

            <button
              type="button"
              onClick={onOpenHangar}
              aria-label="Open Aircraft Hangar"
              title={`Aircraft Hangar & Squadron Builder (Active: ${hud.activeAircraftName})`}
              className="min-h-[28px] px-1.5 sm:px-2 flex items-center gap-1 bg-zinc-950/82 hover:bg-zinc-900 active:scale-95 text-sky-200 border border-sky-400/35 font-mono-tech text-[10px] tracking-wider transition whitespace-nowrap shrink-0"
            >
              <Plane className="w-3.5 h-3.5 text-sky-300" />
              {!touchDeckActive && <span className="hidden md:inline">HANGAR</span>}
            </button>

            {!touchDeckActive && (
              <>
                <button
                  type="button"
                  onClick={onCycleAtmosphere}
                  aria-label="Cycle Atmosphere"
                  title="Cycle Atmosphere (Daylight / Dawn / Dusk / Twilight / Night)"
                  className="min-h-[28px] px-1.5 sm:px-2 flex items-center gap-1 bg-zinc-950/82 hover:bg-zinc-900 active:scale-95 text-amber-200 border border-stone-200/20 font-mono-tech text-[10px] tracking-wider transition whitespace-nowrap shrink-0"
                >
                  <CloudSun className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{ATMOSPHERE_LABELS[hud.atmosphere]}</span>
                </button>

                <button
                  type="button"
                  onClick={onCycleQuality}
                  aria-label="Cycle Quality"
                  title={`Graphics Quality (${hud.effectiveQuality.toUpperCase()} · ${hud.fps} FPS)`}
                  className="min-h-[28px] px-1.5 sm:px-2 flex items-center gap-1 bg-zinc-950/82 hover:bg-zinc-900 active:scale-95 text-stone-200 border border-stone-200/20 font-mono-tech text-[10px] tracking-wider transition whitespace-nowrap shrink-0"
                >
                  <Gauge className="w-3.5 h-3.5 text-emerald-300" />
                  <span className="hidden sm:inline">{QUALITY_LABELS[hud.qualityTier]}</span>
                  <span className="text-[9px] text-stone-300/90">{hud.fps}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleControlMode}
                  aria-label="Toggle Flight Model"
                  title="Flight Control Model: Assisted Auto-Level vs Pro 360° Bank-and-Yank"
                  className={`min-h-[28px] px-1.5 sm:px-2 flex items-center gap-1 border font-mono-tech text-[10px] tracking-wider transition active:scale-95 whitespace-nowrap shrink-0 ${
                    hud.controlMode === 'pro'
                      ? 'bg-amber-500/25 border-amber-300/75 text-amber-100 font-bold'
                      : 'bg-zinc-950/82 hover:bg-zinc-900 border-stone-200/20 text-stone-100'
                  }`}
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {hud.controlMode === 'pro' ? 'PRO' : 'ASSIST'}
                  </span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onCycleCamera}
              aria-label="Switch Camera View"
              title="Switch Camera (V): Chase / Cockpit / Nose / Orbit"
              className="min-h-[28px] px-1.5 sm:px-2 flex items-center gap-1 bg-zinc-950/82 hover:bg-zinc-900 active:scale-95 text-stone-100 border border-stone-200/20 font-mono-tech text-[10px] tracking-wider transition whitespace-nowrap shrink-0"
            >
              <Camera className="w-3.5 h-3.5" />
              <span className="hidden lg:inline uppercase">{hud.cameraMode}</span>
            </button>

            <button
              type="button"
              onClick={onToggleTouchDeck}
              aria-label="Toggle Touchscreen Flight Deck"
              title="Toggle Touchscreen Flight Controls (Stick, Throttle, PSM Cobra & Follow-Track)"
              className={`min-h-[28px] px-1.5 sm:px-2 flex items-center gap-1 border font-mono-tech text-[10px] tracking-wider transition active:scale-95 whitespace-nowrap shrink-0 ${
                touchDeckActive
                  ? 'bg-emerald-500/30 border-emerald-400/80 text-emerald-100 font-bold'
                  : 'bg-zinc-950/82 hover:bg-zinc-900 border-stone-200/20 text-stone-100'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">TOUCH</span>
            </button>

            {!touchDeckActive && (
              <>
                <button
                  type="button"
                  onClick={onToggleTargetTrack}
                  aria-label="Cycle Follow-Track Aircraft"
                  title="Cycle Follow-Track Mode (Shift+T): Auto-Pursuit / Padlock Cam / Off"
                  className={`min-h-[28px] px-2 flex items-center gap-1 border font-mono-tech text-[10px] tracking-wider transition whitespace-nowrap shrink-0 ${
                    hud.followTrackMode === 'pursuit'
                      ? 'bg-emerald-500/35 border-emerald-300 text-emerald-100 font-bold'
                      : hud.followTrackMode === 'padlock'
                        ? 'bg-amber-500/35 border-amber-300 text-amber-100 font-bold'
                        : 'bg-zinc-950/82 hover:bg-zinc-900 border-stone-200/20 text-stone-100'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>
                    {hud.followTrackMode === 'pursuit'
                      ? 'FOLLOW'
                      : hud.followTrackMode === 'padlock'
                        ? 'PADLOCK'
                        : 'TRACK'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onCycleTarget}
                  aria-label="Cycle Target"
                  title="Cycle Target (Tab / T)"
                  className="min-h-[28px] px-2 flex items-center gap-1 bg-zinc-950/82 hover:bg-zinc-900 text-stone-100 border border-stone-200/20 font-mono-tech text-[10px] tracking-wider transition whitespace-nowrap shrink-0"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>TGT</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleWebcam}
                  aria-label="Toggle Hand Controls"
                  title="Webcam Chair-Flying Hand Controls"
                  className={`min-h-[28px] px-2 flex items-center gap-1 border font-mono-tech text-[10px] tracking-wider transition whitespace-nowrap shrink-0 ${
                    hud.webcamActive
                      ? 'bg-emerald-500/30 border-emerald-400/75 text-emerald-100'
                      : 'bg-zinc-950/82 hover:bg-zinc-900 border-stone-200/20 text-stone-100'
                  }`}
                >
                  <Hand className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">HAND</span>
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    onStartWsoPtt();
                  }}
                  onPointerUp={onStopWsoPtt}
                  onPointerLeave={onStopWsoPtt}
                  onPointerCancel={onStopWsoPtt}
                  aria-label="Push-to-Talk WSO Intercom"
                  title="Hold to Talk to Garuda-2 WSO Backseater (Hold Y)"
                  className={`min-h-[28px] px-1.5 sm:px-2 flex items-center gap-1 border font-mono-tech text-[10px] tracking-wider transition whitespace-nowrap shrink-0 ${
                    audioStudio?.wso.status === 'transmitting'
                      ? 'bg-amber-500/35 border-amber-300 text-amber-100 font-bold'
                      : audioStudio?.wso.status === 'speaking'
                        ? 'bg-emerald-500/30 border-emerald-400 text-emerald-100 font-bold'
                        : 'bg-zinc-950/82 hover:bg-zinc-900 border-stone-200/20 text-stone-100'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">WSO</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={hud.muted ? 'Unmute Audio' : 'Mute Audio'}
              title="Mute / Unmute Audio (M)"
              className="min-h-[28px] px-1.5 sm:px-2 flex items-center justify-center bg-zinc-950/82 hover:bg-zinc-900 text-stone-100 border border-stone-200/20 transition shrink-0"
            >
              {hud.muted ? (
                <VolumeX className="w-3.5 h-3.5 text-rose-300" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onPause}
              aria-label="Pause Menu"
              title="Pause / Flight Deck Menu (Esc)"
              className="min-h-[28px] px-1.5 sm:px-2 flex items-center justify-center bg-zinc-950/82 hover:bg-zinc-900 text-stone-100 border border-stone-200/20 transition shrink-0"
            >
              <Pause className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 2. CENTER FLANKING SPD / ALT BRACKETS                             */}
      {/* ================================================================= */}
      {!inCockpit && (
        <div className="fixed inset-0 pointer-events-none flex items-center justify-center">
          <div className="relative w-[min(74vw,540px)] h-28 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="text-right font-mono-tech hud-stroke">
                <div className="text-[9px] sm:text-[10px] tracking-[0.18em] text-stone-200/85">
                  SPD
                </div>
                <div className="text-base sm:text-xl font-bold text-stone-50 leading-none">
                  {hud.iasKts}
                </div>
                <div className="text-[9px] text-amber-200/95 mt-0.5">
                  M {hud.mach.toFixed(2)}
                </div>
              </div>
              <div className="w-2 h-14 border-l-2 border-y-2 border-stone-100/60" />
            </div>

            <div className="flex items-center gap-2">
              <div className="w-2 h-14 border-r-2 border-y-2 border-stone-100/60" />
              <div className="text-left font-mono-tech hud-stroke">
                <div className="text-[9px] sm:text-[10px] tracking-[0.18em] text-stone-200/85">
                  ALT
                </div>
                <div className="text-base sm:text-xl font-bold text-stone-50 leading-none">
                  {hud.altM}
                </div>
                <div
                  className={`text-[9px] mt-0.5 ${
                    hud.gLoad > 6.5 || hud.gLoad < -1.5 ? 'text-amber-300 font-bold' : 'text-stone-200/90'
                  }`}
                >
                  {hud.gLoad.toFixed(1)}G · α{hud.aoaDeg.toFixed(0)}°
                </div>
                <div className="text-[8px] text-stone-300/85">
                  VS {hud.vsiMs >= 0 ? '+' : ''}
                  {Math.round(hud.vsiMs)}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* 3. MILITARY WAR THUNDER CURSOR AIM RING & BORESIGHT (ZERO CYAN)   */}
      {/* ================================================================= */}
      {!inCockpit && !touchDeckActive && (
        <>
          {Math.hypot(hud.aimScreenX - hud.boresightX, hud.aimScreenY - hud.boresightY) > 0.028 && (
            <svg className="fixed inset-0 w-full h-full pointer-events-none" aria-hidden="true">
              <line
                x1={`${hud.boresightX * 100}%`}
                y1={`${hud.boresightY * 100}%`}
                x2={`${hud.aimScreenX * 100}%`}
                y2={`${hud.aimScreenY * 100}%`}
                stroke="rgba(240, 237, 230, 0.34)"
                strokeWidth="1.2"
                strokeDasharray="4 4"
              />
            </svg>
          )}
          <div
            className="fixed -translate-x-1/2 -translate-y-1/2 pointer-events-none"
            style={{ left: `${hud.aimScreenX * 100}%`, top: `${hud.aimScreenY * 100}%` }}
          >
            <div className="w-8 h-8 rounded-full border border-stone-100/75 flex items-center justify-center">
              <div className="w-1 h-1 rounded-full bg-amber-200" />
            </div>
          </div>
        </>
      )}

      {/* Aircraft Gun Boresight + Seeker Lock Ring */}
      <div
        className="fixed -translate-x-1/2 -translate-y-1/2 pointer-events-none"
        style={{ left: `${hud.boresightX * 100}%`, top: `${hud.boresightY * 100}%` }}
      >
        <div className="relative w-12 h-12 flex items-center justify-center">
          <div className="w-4 h-[1.5px] bg-stone-100/90" />
          <div className="h-4 w-[1.5px] bg-stone-100/90 absolute" />
          <div className="w-1.5 h-1.5 rounded-full bg-amber-300/95" />

          {hud.seekerLockProgress > 0.05 && (
            <svg className="absolute inset-0 w-12 h-12 -rotate-90" viewBox="0 0 48 48">
              <circle
                cx="24"
                cy="24"
                r="20"
                fill="none"
                stroke={hud.seekerLockProgress > 0.85 ? '#f43f5e' : '#f5b841'}
                strokeWidth="2"
                strokeDasharray={`${hud.seekerLockProgress * 125.6} 126`}
              />
            </svg>
          )}

          {hud.hitMarkerTimer > 0 && (
            <svg className="absolute inset-0 w-10 h-10 m-auto" viewBox="0 0 40 40">
              <path
                d="M11 11 L16 16 M29 11 L24 16 M11 29 L16 24 M29 29 L24 24"
                stroke="#f5b841"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* 3B. SQUADRON COMMAND SWITCHER BAR & FRIENDLY 3D WINGMAN BRACKETS  */}
      {/* ================================================================= */}
      {hud.gameMode === 'squadron' && hud.squadronRoster.length > 0 && (
        <>
          {/* 3D Friendly Wingman Diamond Markers (Tap to Follow-Track!) */}
          {hud.squadronRoster.map((wing) => {
            if (wing.isPlayer || !wing.alive || !wing.onScreen) return null;
            return (
              <button
                key={`wing-${wing.slot}`}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectTarget(wing.slot, true);
                }}
                aria-label={`Track Wingman ${wing.callsign}`}
                className="fixed -translate-x-1/2 -translate-y-1/2 pointer-events-auto min-w-[44px] min-h-[44px] flex flex-col items-center justify-center focus-visible:outline focus-visible:outline-sky-300"
                style={{ left: `${wing.screenX * 100}%`, top: `${wing.screenY * 100}%` }}
              >
                <div className="relative flex flex-col items-center">
                  <div className="w-4 h-4 rotate-45 border border-sky-300/90 bg-sky-400/15" />
                  <div className="mt-1 whitespace-nowrap font-mono-tech text-[9px] font-bold text-sky-200 tracking-wider hud-stroke">
                    {wing.callsign} · {wing.shortName} · {(wing.distM / 1000).toFixed(1)}KM
                  </div>
                </div>
              </button>
            );
          })}

          {/* Compact Left-Side Squadron Switcher & Tactical Orders */}
          <div className="fixed left-3 top-24 sm:top-20 z-30 pointer-events-auto flex flex-col gap-1.5 max-w-[205px]">
            <div className="bg-zinc-950/88 border border-sky-400/40 px-2 py-1.5">
              <div className="flex items-center justify-between gap-2 font-mono-tech text-[9px] text-sky-200 tracking-[0.14em] uppercase">
                <span className="flex items-center gap-1 font-bold">
                  <Users className="w-3 h-3 text-sky-300" />
                  <span>SQUADRON</span>
                </span>
                <span className="text-stone-400">TAB SWAP</span>
              </div>

              {/* Tactical Orders: FORM / ENGAGE / GUARD */}
              <div className="mt-1.5 grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'formation', label: 'FORM' },
                    { id: 'engage', label: 'ENGAGE' },
                    { id: 'guard', label: 'GUARD' },
                  ] as const
                ).map((ord) => (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => onSetSquadronOrder(ord.id)}
                    className={`py-0.5 border font-mono-tech text-[8px] font-bold tracking-wider transition ${
                      hud.squadronOrder === ord.id
                        ? 'bg-sky-400/25 border-sky-300 text-sky-100'
                        : 'bg-zinc-900 border-stone-200/15 text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {ord.label}
                  </button>
                ))}
              </div>

              {/* Clickable Wingman Slots */}
              <div className="mt-1.5 flex flex-col gap-1">
                {hud.squadronRoster.map((member) => {
                  const mHpPct = Math.max(0, Math.min(100, Math.round((member.hp / Math.max(1, member.maxHp)) * 100)));
                  return (
                    <button
                      key={member.slot}
                      type="button"
                      disabled={!member.alive || member.isPlayer}
                      onClick={() => onSwitchSquadronSlot(member.slot)}
                      title={
                        member.isPlayer
                          ? 'Currently Piloting'
                          : `Click or press Shift+${member.slot + 1} to switch into ${member.shortName}`
                      }
                      className={`w-full text-left px-1.5 py-1 border font-mono-tech transition ${
                        member.isPlayer
                          ? 'bg-amber-500/20 border-amber-300 text-amber-50 cursor-default'
                          : member.alive
                            ? 'bg-zinc-900/90 hover:bg-sky-500/20 border-stone-200/15 hover:border-sky-300 text-stone-200'
                            : 'bg-zinc-950/60 border-rose-500/30 text-stone-500 opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[9px] leading-tight">
                        <span className="font-bold truncate">
                          [{member.slot + 1}] {member.shortName}
                        </span>
                        <span
                          className={`text-[8px] px-1 shrink-0 ${
                            member.isPlayer
                              ? 'bg-amber-400 text-zinc-950 font-bold'
                              : 'text-sky-300'
                          }`}
                        >
                          {member.isPlayer ? 'PILOT' : member.aiAction}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-1.5">
                        <div className="flex-1 h-1 bg-zinc-950">
                          <div
                            className={`h-full ${member.isPlayer ? 'bg-amber-300' : 'bg-sky-400'}`}
                            style={{ width: `${mHpPct}%` }}
                          />
                        </div>
                        <span className="text-[8px] text-stone-400 tabular-nums">
                          {member.isPlayer ? member.callsign : `${(member.distM / 1000).toFixed(1)}K`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

      {/* ================================================================= */}
      {/* 4. 3D PROJECTED TARGET LOCK BOXES, LEAD PIPPERS & EDGE ARROWS     */}
      {/* ================================================================= */}
      {hud.targets.map((t) => {
        if (t.onScreen) {
          const isLocked = t.isLocked;
          const distKm = (t.distanceM / 1000).toFixed(1);
          const boxColor = t.isAce
            ? 'border-rose-400 text-rose-200'
            : isLocked
              ? 'border-emerald-300 text-emerald-200'
              : 'border-amber-300/90 text-amber-200';
          return (
            <React.Fragment key={t.id}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectTarget(t.id, false);
                }}
                aria-label={`Lock Target ${t.callsign}`}
                className="fixed -translate-x-1/2 -translate-y-1/2 pointer-events-auto min-w-[46px] min-h-[46px] flex items-center justify-center focus-visible:outline focus-visible:outline-emerald-300"
                style={{ left: `${t.screenX * 100}%`, top: `${t.screenY * 100}%` }}
              >
                <div
                  className={`relative w-9 h-9 sm:w-11 sm:h-11 border ${boxColor} ${
                    isLocked ? 'scale-105' : 'opacity-85'
                  }`}
                >
                  <span className="absolute -top-0.5 -left-0.5 w-2 h-2 border-t-2 border-l-2 border-current" />
                  <span className="absolute -top-0.5 -right-0.5 w-2 h-2 border-t-2 border-r-2 border-current" />
                  <span className="absolute -bottom-0.5 -left-0.5 w-2 h-2 border-b-2 border-l-2 border-current" />
                  <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 border-b-2 border-r-2 border-current" />

                  <div className="absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap font-mono-tech text-[9px] sm:text-[10px] font-bold tracking-wider hud-stroke">
                    {t.isAce ? '★ ' : ''}
                    {t.callsign} · {distKm}KM
                  </div>

                  <div className="absolute -bottom-2 left-0 right-0 h-[3px] bg-black/75">
                    <div
                      className={`h-full ${t.isAce ? 'bg-rose-400' : 'bg-amber-300'}`}
                      style={{ width: `${Math.round(t.hpRatio * 100)}%` }}
                    />
                  </div>
                </div>
              </button>

              {isLocked && t.leadX !== null && t.leadY !== null && (
                <div
                  className="fixed -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ left: `${t.leadX * 100}%`, top: `${t.leadY * 100}%` }}
                >
                  <div className="w-5 h-5 rounded-full border-2 border-amber-300/95 flex items-center justify-center">
                    <div className="w-1 h-1 rounded-full bg-amber-200" />
                  </div>
                </div>
              )}
            </React.Fragment>
          );
        }

        const ex = 50 + Math.cos(t.edgeAngleRad) * 44;
        const ey = 50 + Math.sin(t.edgeAngleRad) * 42;
        return (
          <div
            key={t.id}
            className="fixed -translate-x-1/2 -translate-y-1/2 pointer-events-none"
            style={{ left: `${ex}%`, top: `${ey}%` }}
          >
            <div
              className={`w-0 h-0 border-l-[5px] border-r-[5px] border-b-[9px] border-l-transparent border-r-transparent ${
                t.isAce
                  ? 'border-b-rose-400'
                  : t.isLocked
                    ? 'border-b-emerald-300'
                    : 'border-b-amber-300/90'
              }`}
              style={{ transform: `rotate(${t.edgeAngleRad + Math.PI / 2}rad)` }}
            />
          </div>
        );
      })}

      {/* ================================================================= */}
      {/* 4B. 3D PROJECTED ACTIVE NAV WAYPOINT DIAMOND (ROAM & EXPLORATION) */}
      {/* ================================================================= */}
      {hud.activeWaypoint && hud.activeWaypoint.onScreen && (
        <div
          className="fixed -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          style={{
            left: `${hud.activeWaypoint.screenX * 100}%`,
            top: `${hud.activeWaypoint.screenY * 100}%`,
          }}
        >
          <div className="relative flex flex-col items-center">
            <div className="w-4 h-4 rotate-45 border-[1.5px] border-amber-300/90 bg-amber-400/15 flex items-center justify-center">
              <div className="w-1 h-1 bg-amber-200" />
            </div>
            <div className="mt-1 whitespace-nowrap font-mono-tech text-[9px] font-bold tracking-[0.12em] text-amber-200 hud-stroke">
              {hud.activeWaypoint.shortName} · {hud.activeWaypoint.distKm.toFixed(1)} KM
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* 5. KILL FEED & WAVE / REARM NOTICES                               */}
      {/* ================================================================= */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 pointer-events-none max-w-[82vw] ${
          touchDeckActive ? 'top-[44px]' : 'top-[68px]'
        }`}
      >
        {warningText && (
          <div
            className={`px-2.5 sm:px-3 py-0.5 whitespace-nowrap font-display text-[9px] sm:text-[11px] font-bold tracking-[0.14em] sm:tracking-[0.2em] uppercase border-y ${
              hud.incomingMissile || hud.gpwsWarning || hud.outOfCombatZone
                ? 'border-rose-400/85 text-rose-100 bg-rose-950/85 hud-crimson-glow'
                : 'border-amber-300/80 text-amber-100 bg-zinc-950/85 hud-amber-glow'
            }`}
          >
            {warningText}
          </div>
        )}
        {(audioStudio?.activeRadioBanner ||
          audioStudio?.wso.status === 'transmitting' ||
          audioStudio?.wso.status === 'speaking' ||
          audioStudio?.wso.status === 'error') && (
          <div
            className={`px-2.5 py-0.5 flex items-center gap-1.5 border-y font-mono-tech text-[10px] tracking-[0.14em] uppercase ${
              audioStudio?.wso.status === 'error'
                ? 'border-rose-400/70 bg-rose-950/90 text-rose-200'
                : audioStudio?.wso.status === 'transmitting'
                  ? 'border-amber-300/80 bg-amber-950/90 text-amber-100'
                  : 'border-emerald-400/70 bg-zinc-950/90 text-emerald-200'
            }`}
          >
            <Radio className="w-3 h-3 shrink-0" />
            <span className="truncate max-w-[320px]">
              {audioStudio?.wso.status === 'error'
                ? audioStudio.wso.errorMessage
                : audioStudio?.wso.status === 'transmitting'
                  ? 'UHF 243.0 · GARUDA-1 TX [HOLD Y]'
                  : audioStudio?.activeRadioBanner || audioStudio?.wso.lastTranscript || 'UHF 243.0 · GARUDA-2 RX'}
            </span>
          </div>
        )}
        {/* Live Active Follow-Track Pursuit / Padlock Telemetry Strip */}
        {hud.followTrackMode !== 'off' && hud.followTrackTargetName && (
          <div className="pointer-events-auto px-2.5 py-1 bg-zinc-950/90 border border-emerald-400/75 flex items-center gap-2 font-mono-tech text-[9px] sm:text-[10px]">
            <span
              className={`font-bold tracking-[0.14em] whitespace-nowrap ${
                hud.followTrackInEnvelope
                  ? 'text-rose-300'
                  : hud.followTrackMode === 'pursuit'
                    ? 'text-emerald-300'
                    : 'text-amber-300'
              }`}
            >
              {hud.followTrackMode === 'pursuit' ? 'FOLLOW-TRACK' : 'PADLOCK'} · {hud.followTrackTargetName}
            </span>
            <span className="text-stone-300 tabular-nums whitespace-nowrap">
              {(hud.followTrackRangeM / 1000).toFixed(2)}KM · {hud.followTrackClosureKts >= 0 ? '+' : ''}
              {hud.followTrackClosureKts}KT
            </span>
            {hud.followTrackStatus && (
              <span className="hidden sm:inline text-amber-200 font-bold tracking-wider whitespace-nowrap">
                · {hud.followTrackStatus}
              </span>
            )}
            <button
              type="button"
              onClick={() => onSetFollowTrack('off')}
              aria-label="Disengage Follow-Track"
              className="px-1.5 py-0.5 border border-stone-200/30 bg-zinc-900 hover:border-rose-400 text-stone-200 hover:text-rose-200 text-[9px] font-bold tracking-wider whitespace-nowrap"
            >
              BREAK
            </button>
          </div>
        )}

        {/* Live Direct-Stick Manual PSM / Cobra Telemetry Strip */}
        {hud.psmEnabled && (
          <div className="pointer-events-auto px-2.5 py-1 bg-rose-950/88 border border-rose-400/80 flex items-center gap-2 font-mono-tech text-[9px] sm:text-[10px]">
            <span className="font-bold tracking-[0.14em] text-rose-100 whitespace-nowrap">
              PSM DIRECT STICK · α {Math.round(hud.aoaDeg)}°
            </span>
            <span className="text-rose-200/90 tabular-nums whitespace-nowrap">
              PEAK {hud.psmPeakAoaDeg}° · PULL BACK FOR COBRA
            </span>
            <button
              type="button"
              onClick={onTogglePsm}
              aria-label="Exit Manual PSM Cobra Mode"
              className="px-1.5 py-0.5 border border-rose-300/50 bg-zinc-950/75 text-rose-100 text-[9px] font-bold tracking-wider whitespace-nowrap"
            >
              EXIT
            </button>
          </div>
        )}

        {hud.activeManeuver && (
          <div className="pointer-events-auto min-w-[240px] sm:min-w-[320px] px-3 py-1.5 bg-zinc-950/88 border border-amber-300/70 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-3 font-mono-tech">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[10px] sm:text-[11px] font-bold tracking-[0.16em] text-amber-200 whitespace-nowrap">
                  {hud.activeManeuver.name}
                </span>
                <span className="text-[9px] text-stone-300 tracking-wider truncate">
                  {hud.activeManeuver.phaseLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={onCancelManeuver}
                aria-label="Cancel Active Maneuver"
                title="Cancel Maneuver (Backspace or move stick)"
                className="px-1.5 py-0.5 border border-stone-200/30 bg-zinc-900 hover:border-rose-400 text-stone-200 hover:text-rose-200 text-[9px] font-bold tracking-wider flex items-center gap-0.5 whitespace-nowrap shrink-0 transition"
              >
                <X className="w-2.5 h-2.5" />
                <span>ABORT</span>
              </button>
            </div>
            <div className="w-full h-[3px] bg-stone-800 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-[width] duration-75"
                style={{ width: `${Math.round(hud.activeManeuver.progress * 100)}%` }}
              />
            </div>
          </div>
        )}
        {!hud.activeManeuver && !hud.psmEnabled && hud.followTrackMode === 'off' && hud.stuntNotice && (
          <div className="px-3 py-0.5 bg-zinc-950/85 border-x-2 border-amber-300 font-display text-[10px] sm:text-xs font-bold tracking-[0.16em] text-amber-200 text-center">
            {hud.stuntNotice}
          </div>
        )}
        {hud.waveNotice && hud.followTrackMode === 'off' && !hud.psmEnabled && (
          <div className="px-2.5 sm:px-4 py-0.5 bg-zinc-950/82 border-x-2 border-amber-300 font-display text-[9px] sm:text-xs font-bold tracking-[0.12em] sm:tracking-[0.18em] text-amber-200 hud-amber-glow text-center">
            {hud.waveNotice}
          </div>
        )}
        {hud.rearmNotice && (
          <div className="px-4 py-1 bg-zinc-950/85 border-x-2 border-emerald-400 font-display text-xs font-bold tracking-[0.18em] text-emerald-200">
            {hud.rearmNotice}
          </div>
        )}
        {hud.killFeed.slice(0, 2).map((k) => (
          <div key={k.id} className="text-center font-mono-tech hud-stroke">
            <div className="text-xs sm:text-sm font-bold text-amber-300 tracking-wider">
              {k.text}
            </div>
            <div className="text-[10px] text-stone-100/90 uppercase tracking-widest">
              {k.subtext}
            </div>
          </div>
        ))}
      </div>

      {/* ================================================================= */}
      {/* 6. BOTTOM-LEFT: HEADING-UP COMPASS-MAP / RADAR SCOPE (CLICK -> MAP)*/}
      {/* ================================================================= */}
      <div
        className={`fixed pointer-events-auto ${
          touchDeckActive ? 'top-[42px] left-2' : 'bottom-4 left-4'
        }`}
      >
        <RadarScope
          hud={hud}
          size={touchDeckActive ? 68 : 144}
          labelBottom={touchDeckActive}
          onOpenWorldMap={onOpenWorldMap}
        />
      </div>

      {/* ================================================================= */}
      {/* 7. DESKTOP BOTTOM-CENTER UNIFIED STUNTS & FLIGHT DECK DOCK        */}
      {/* ================================================================= */}
      {!touchDeckActive && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 pointer-events-auto flex flex-col items-center gap-1 z-30">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setBottomPanel((v) => (v === 'tricks' ? 'none' : 'tricks'))}
              aria-expanded={bottomPanel === 'tricks'}
              aria-label={bottomPanel === 'tricks' ? 'Collapse Stunts Dock' : 'Expand Stunts Dock'}
              className={`px-2.5 py-0.5 border font-mono-tech text-[9px] tracking-[0.16em] uppercase flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                bottomPanel === 'tricks' || hud.activeManeuver
                  ? 'bg-amber-500/25 border-amber-300/80 text-amber-100 font-bold'
                  : 'bg-zinc-950/85 hover:bg-zinc-900 border-stone-200/20 text-stone-200'
              }`}
            >
              <Zap className="w-3 h-3 text-amber-300" />
              <span>TRICKS &amp; SHOW</span>
              {bottomPanel === 'tricks' ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronUp className="w-3 h-3" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setBottomPanel((v) => (v === 'deck' ? 'none' : 'deck'))}
              aria-expanded={bottomPanel === 'deck'}
              aria-label={bottomPanel === 'deck' ? 'Collapse Flight Deck' : 'Expand Flight Deck'}
              className={`px-2.5 py-0.5 border font-mono-tech text-[9px] tracking-[0.16em] uppercase flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                bottomPanel === 'deck'
                  ? 'bg-zinc-900 border-stone-200/50 text-stone-100 font-bold'
                  : 'bg-zinc-950/85 hover:bg-zinc-900 border-stone-200/20 text-stone-200'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3 text-stone-300" />
              <span>FLIGHT DECK</span>
              {bottomPanel === 'deck' ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronUp className="w-3 h-3" />
              )}
            </button>
          </div>

          {bottomPanel === 'tricks' && (
            <div className="bg-zinc-950/88 border border-stone-200/20 px-2.5 py-2 flex flex-col gap-1.5 font-mono-tech text-[10px] max-w-[min(74vw,860px)]">
              {/* Row 1: 8 One-Click Thrust-Vectoring Aerobatic Tricks & Cut-Ups */}
              <div className="flex flex-wrap items-center justify-center gap-1">
                {AEROBATIC_MANEUVERS.map((m) => {
                  const isRunning = hud.activeManeuver?.id === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onTriggerManeuver(m.id)}
                      title={`${m.name} [${m.keyHint}] — ${m.tagline}`}
                      className={`px-2 py-1 border text-[9px] font-semibold tracking-wider whitespace-nowrap shrink-0 transition active:scale-95 ${
                        isRunning
                          ? 'bg-amber-500/35 border-amber-300 text-amber-100 font-bold'
                          : 'bg-zinc-900/90 border-stone-200/18 text-stone-200 hover:border-amber-300/65 hover:text-amber-100'
                      }`}
                    >
                      {m.shortLabel}{' '}
                      <span className="text-[8px] text-stone-400">[{m.keyHint}]</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={onTogglePsm}
                  title="Manual Direct-Stick Post-Stall Cobra Override (Shift+C): pull stick back to fly 110° Cobra & 360° Kulbit yourself!"
                  className={`px-2 py-1 border text-[9px] font-bold tracking-wider whitespace-nowrap shrink-0 transition active:scale-95 ${
                    hud.psmEnabled
                      ? 'bg-rose-600/75 border-rose-300 text-white'
                      : 'bg-zinc-900/90 border-rose-400/55 text-rose-200 hover:border-rose-300'
                  }`}
                >
                  {hud.psmEnabled ? `PSM COBRA ON (α${Math.round(hud.aoaDeg)}°)` : 'MANUAL PSM COBRA [Shift+C]'}
                </button>
              </div>

              {/* Row 2: Airshow Smoke Pods, Angel Flares, Bullet-Time Slow-Mo, Mach Boost & Flyby Cam */}
              <div className="flex flex-wrap items-center justify-center gap-1 pt-1 border-t border-stone-200/10">
                <button
                  type="button"
                  onClick={onCycleSmoke}
                  title="Cycle Airshow Wingtip & Tail Smoke Pods (O): Tricolor / White / Crimson / Off"
                  className={`px-2 py-1 border text-[9px] font-semibold tracking-wider flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95 ${
                    hud.smokeMode !== 'off'
                      ? 'bg-emerald-500/25 border-emerald-400/80 text-emerald-100'
                      : 'bg-zinc-900/90 border-stone-200/18 text-stone-300 hover:border-stone-200/45'
                  }`}
                >
                  <Wind className="w-3 h-3" />
                  <span>SMOKE: {SMOKE_LABELS[hud.smokeMode]} [O]</span>
                </button>

                <button
                  type="button"
                  onClick={onTriggerAngelFlares}
                  title="Launch 16-Flare Symmetrical Angel Wings Salvo (I)"
                  className={`px-2 py-1 border text-[9px] font-semibold tracking-wider flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95 ${
                    hud.angelFlaresActive
                      ? 'bg-amber-500/35 border-amber-300 text-amber-100 font-bold'
                      : 'bg-zinc-900/90 border-stone-200/18 text-amber-200 hover:border-amber-300/70'
                  }`}
                >
                  <Flame className="w-3 h-3" />
                  <span>ANGEL FLARES [I]</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleSlowMo}
                  title="Toggle 0.35x Cinematic Bullet-Time Slow Motion (J)"
                  className={`px-2 py-1 border text-[9px] font-semibold tracking-wider flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95 ${
                    hud.slowMo
                      ? 'bg-amber-500/35 border-amber-300 text-amber-100 font-bold'
                      : 'bg-zinc-900/90 border-stone-200/18 text-stone-300 hover:border-stone-200/45'
                  }`}
                >
                  <Timer className="w-3 h-3" />
                  <span>SLOW-MO {hud.slowMo ? '0.35x' : 'OFF'} [J]</span>
                </button>

                <button
                  type="button"
                  onClick={onTriggerMachBoost}
                  title="Instant Twin AL-31FP Mach 1.3+ Sonic Boom Punch"
                  className="px-2 py-1 border border-amber-400/55 bg-amber-500/15 hover:bg-amber-500/30 text-amber-100 text-[9px] font-bold tracking-wider flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95"
                >
                  <Zap className="w-3 h-3" />
                  <span>MACH BOOST</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleFlybyCam}
                  title="Toggle Stationary Telephoto Airshow Flyby Camera with Doppler Roar"
                  className={`px-2 py-1 border text-[9px] font-semibold tracking-wider flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95 ${
                    hud.cameraMode === 'flyby'
                      ? 'bg-amber-500/35 border-amber-300 text-amber-100 font-bold'
                      : 'bg-zinc-900/90 border-stone-200/18 text-stone-300 hover:border-stone-200/45'
                  }`}
                >
                  <Video className="w-3 h-3" />
                  <span>FLYBY CAM</span>
                </button>
              </div>
            </div>
          )}

          {bottomPanel === 'deck' && (
            <div className="bg-zinc-950/88 border border-stone-200/20 px-2.5 py-2 flex flex-col gap-1.5 font-mono-tech text-[10px] max-w-[min(64vw,760px)]">
              {/* Row 1: Flight Controls & Autopilot */}
              <div className="flex flex-wrap items-center justify-center gap-1">
                <span className="text-[9px] text-stone-400 tracking-wider mr-1">THR</span>
                <button
                  type="button"
                  onClick={() => onSetThrottleDetent(0)}
                  className={`px-2 py-1 border text-[9px] font-semibold tracking-wider transition ${
                    isIdle
                      ? 'bg-amber-400/25 border-amber-300 text-amber-100'
                      : 'bg-zinc-900/90 border-stone-200/15 text-stone-300 hover:border-stone-200/40'
                  }`}
                >
                  IDLE
                </button>
                <button
                  type="button"
                  onClick={() => onSetThrottleDetent(1.0)}
                  className={`px-2 py-1 border text-[9px] font-semibold tracking-wider transition ${
                    isMil
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                      : 'bg-zinc-900/90 border-stone-200/15 text-stone-300 hover:border-stone-200/40'
                  }`}
                >
                  MIL
                </button>
                <button
                  type="button"
                  onClick={() => onSetThrottleDetent(1.15)}
                  className={`px-2 py-1 border text-[9px] font-semibold tracking-wider transition ${
                    isAb
                      ? 'bg-amber-500/35 border-amber-300 text-amber-100'
                      : 'bg-zinc-900/90 border-stone-200/15 text-stone-300 hover:border-stone-200/40'
                  }`}
                >
                  AB
                </button>

                <span className="w-px h-4 bg-stone-200/15 mx-1" />

                <button
                  type="button"
                  onClick={() => onAction('flaps')}
                  title="Cycle Flaps (H): UP / COMBAT / LANDING"
                  className={`px-2 py-1 border text-[9px] font-semibold tracking-wider transition ${
                    hud.flaps !== 'up'
                      ? 'bg-amber-400/25 border-amber-300 text-amber-100'
                      : 'bg-zinc-900/90 border-stone-200/15 text-stone-300 hover:border-stone-200/40'
                  }`}
                >
                  FLP: {FLAP_LABELS[hud.flaps]} [H]
                </button>

                <button
                  type="button"
                  onClick={() => onAction('brake')}
                  title="Toggle Airbrake (B)"
                  className={`px-2 py-1 border text-[9px] font-semibold tracking-wider transition ${
                    hud.airbrakeOn
                      ? 'bg-amber-500/30 border-amber-300 text-amber-100'
                      : 'bg-zinc-900/90 border-stone-200/15 text-stone-300 hover:border-stone-200/40'
                  }`}
                >
                  BRK [B]
                </button>

                <button
                  type="button"
                  onClick={() => onAction('gear')}
                  title="Toggle Landing Gear (G)"
                  className={`px-2 py-1 border text-[9px] font-semibold tracking-wider transition ${
                    hud.gearDown
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                      : 'bg-zinc-900/90 border-stone-200/15 text-stone-300 hover:border-stone-200/40'
                  }`}
                >
                  GEAR [G]
                </button>

                <button
                  type="button"
                  onClick={() => onAction('sas')}
                  title="Toggle Stability Augmentation System (K)"
                  className={`px-2 py-1 border text-[9px] font-semibold tracking-wider transition ${
                    hud.sasEnabled
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                      : 'bg-rose-500/25 border-rose-400 text-rose-200'
                  }`}
                >
                  SAS: {hud.sasEnabled ? 'ON' : 'OFF'} [K]
                </button>

                <button
                  type="button"
                  onClick={() => onAction('althold')}
                  title="Toggle Altitude Hold Autopilot (U)"
                  className={`px-2 py-1 border text-[9px] font-semibold tracking-wider transition ${
                    hud.altHoldEnabled
                      ? 'bg-emerald-500/30 border-emerald-300 text-emerald-100'
                      : 'bg-zinc-900/90 border-stone-200/15 text-stone-300 hover:border-stone-200/40'
                  }`}
                >
                  ALT HOLD [U]
                </button>
              </div>

              {/* Row 2: Combat Avionics, Ordnance Selector, Countermeasures & Optics */}
              <div className="flex flex-wrap items-center justify-center gap-1">
                <button
                  type="button"
                  onClick={() => onAction('arm')}
                  title="Master Arm Safe / Live (1)"
                  className={`px-2 py-1 border text-[9px] font-bold tracking-wider transition ${
                    hud.chairFly.masterArm
                      ? 'bg-amber-500/30 border-amber-300 text-amber-100'
                      : 'bg-rose-950/70 border-rose-400/60 text-rose-200'
                  }`}
                >
                  ARM: {hud.chairFly.masterArm ? 'LIVE' : 'SAFE'} [1]
                </button>

                <button
                  type="button"
                  onClick={() => onAction('weapon')}
                  title={`Switch Missile Bus (2): ${activeSpec.irMissileLabel} vs ${activeSpec.bvrMissileLabel}`}
                  className="px-2 py-1 border border-amber-300/65 bg-amber-500/20 text-amber-100 text-[9px] font-bold tracking-wider transition hover:bg-amber-500/30"
                >
                  WPN: {hud.weaponMode === 'r77' ? `${activeSpec.bvrMissileLabel} (${hud.bvrMissiles})` : `${activeSpec.irMissileLabel} (${hud.missiles})`} [2]
                </button>

                <button
                  type="button"
                  onClick={() => onAction('radar')}
                  title="Cycle N011M Radar Mode (3): TWS / ACM / SRC / OFF"
                  className={`px-2 py-1 border text-[9px] font-semibold tracking-wider transition ${
                    hud.chairFly.radarMode === 'OFF'
                      ? 'bg-zinc-900/90 border-stone-200/15 text-stone-400'
                      : 'bg-emerald-500/20 border-emerald-400/55 text-emerald-100'
                  }`}
                >
                  RDR: {hud.chairFly.radarMode} [3]
                </button>

                <button
                  type="button"
                  onClick={() => onAction('flare')}
                  title="Pop IR Flare Countermeasure (F)"
                  className="px-2 py-1 border border-stone-200/20 bg-zinc-900/90 hover:border-amber-300/60 text-amber-100 text-[9px] font-semibold tracking-wider transition"
                >
                  FLARE ({hud.flares}) [F]
                </button>

                <button
                  type="button"
                  onClick={() => onAction('chaff')}
                  title="Pop Radar Chaff Countermeasure (R)"
                  className="px-2 py-1 border border-stone-200/20 bg-zinc-900/90 hover:border-stone-200/55 text-stone-100 text-[9px] font-semibold tracking-wider transition"
                >
                  CHAFF ({hud.chaff}) [R]
                </button>

                <button
                  type="button"
                  onClick={() => onUpdateChairFly({ ecmAutoFlare: !hud.chairFly.ecmAutoFlare })}
                  className={`px-2 py-1 border text-[9px] font-semibold tracking-wider transition ${
                    hud.chairFly.ecmAutoFlare
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                      : 'bg-zinc-900/90 border-stone-200/15 text-stone-400'
                  }`}
                >
                  AUTO-CM
                </button>

                <button
                  type="button"
                  onClick={onToggleTargetTrack}
                  title="Toggle Target Padlock Camera (Alt)"
                  className={`px-2 py-1 border text-[9px] font-semibold tracking-wider flex items-center gap-1 transition ${
                    hud.targetTrackCam
                      ? 'bg-amber-400/25 border-amber-300 text-amber-100'
                      : 'bg-zinc-900/90 border-stone-200/15 text-stone-300 hover:border-stone-200/40'
                  }`}
                >
                  <Eye className="w-3 h-3" />
                  <span>TRK</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleZoom}
                  title="Toggle Sniper Optics Zoom (Z / RMB)"
                  className={`px-2 py-1 border text-[9px] font-semibold tracking-wider transition ${
                    hud.isZoomed
                      ? 'bg-amber-400/25 border-amber-300 text-amber-100'
                      : 'bg-zinc-900/90 border-stone-200/15 text-stone-300 hover:border-stone-200/40'
                  }`}
                >
                  ZOOM [Z]
                </button>

                {hud.webcamActive && (
                  <button
                    type="button"
                    onClick={onCalibrateWebcam}
                    className="px-2 py-1 border border-emerald-400/60 text-emerald-200 bg-emerald-500/20 text-[9px] font-semibold"
                  >
                    ZERO HAND
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* 8. BOTTOM-RIGHT: DUAL ORDNANCE + COUNTERMEASURES + AIRFRAME       */}
      {/* ================================================================= */}
      {!touchDeckActive ? (
        <div className="fixed bottom-4 right-5 flex items-end gap-3 pointer-events-none">
          <div className="flex flex-col items-end font-mono-tech hud-stroke">
            {/* Gun + Split Countermeasures (IR Flare & Radar Chaff) */}
            <div className="flex items-center gap-2.5 text-[10px] tracking-[0.12em] text-stone-200">
              <span>
                {activeSpec.gunShortLabel} <strong className="text-stone-50">{hud.cannonAmmo}</strong>
              </span>
              <span className={hud.flares > 0 ? 'text-amber-200' : 'text-rose-400'}>
                FLR {hud.flares}
              </span>
              <span className={hud.chaff > 0 ? 'text-stone-100' : 'text-rose-400'}>
                CHF {hud.chaff}
              </span>
            </div>

            {/* Dual Missile Readout: Short-Range IR + Long-Range BVR / Standoff */}
            <div className="flex items-end gap-3.5 mt-1.5">
              {/* Short-Range IR */}
              <div
                className={`flex items-end gap-1.5 px-1.5 py-0.5 border ${
                  hud.weaponMode === 'r73'
                    ? 'border-amber-300/80 bg-zinc-950/60'
                    : 'border-transparent opacity-65'
                }`}
              >
                <div className="flex items-end gap-0.5 pb-0.5">
                  {hud.pylonLoaded.map((loaded, idx) => (
                    <div
                      key={idx}
                      className={`w-[4px] rounded-t-sm transition-all ${
                        loaded ? 'h-5 bg-stone-100' : 'h-2.5 bg-zinc-600/50'
                      }`}
                    />
                  ))}
                </div>
                <div className="text-right">
                  <div className="text-[9px] tracking-[0.14em] text-amber-200 leading-none">
                    {activeSpec.irMissileLabel}
                  </div>
                  <div className="text-xl font-bold text-stone-50 leading-none mt-0.5">
                    {hud.missiles}
                  </div>
                </div>
              </div>

              {/* Long-Range BVR / Standoff */}
              <div
                className={`flex items-end gap-1.5 px-1.5 py-0.5 border ${
                  hud.weaponMode === 'r77'
                    ? 'border-amber-300/80 bg-zinc-950/60'
                    : 'border-transparent opacity-65'
                }`}
              >
                <div className="flex items-end gap-0.5 pb-0.5">
                  {[0, 1].map((idx) => (
                    <div
                      key={idx}
                      className={`w-[4px] rounded-t-sm transition-all ${
                        idx < hud.bvrMissiles ? 'h-6 bg-amber-300' : 'h-2.5 bg-zinc-600/50'
                      }`}
                    />
                  ))}
                </div>
                <div className="text-right">
                  <div className="text-[9px] tracking-[0.14em] text-stone-200 leading-none">
                    {activeSpec.bvrMissileLabel}
                  </div>
                  <div className="text-xl font-bold text-stone-50 leading-none mt-0.5">
                    {hud.bvrMissiles}
                  </div>
                </div>
              </div>
            </div>

            {/* Hull Integrity Bar (normalized 0–100% across light fighters & heavy bombers) */}
            <div className="w-44 mt-2">
              <div className="flex items-center justify-between text-[10px] tracking-[0.16em] text-stone-200 mb-0.5">
                <span>HULL</span>
                <span className="font-bold text-stone-50">{hullPct}%</span>
              </div>
              <div className="w-full h-1.5 bg-black/70 border border-stone-200/25 overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${hullColor}`}
                  style={{ width: `${hullPct}%` }}
                />
              </div>
            </div>

            <div className="mt-1 text-[9px] tracking-[0.1em] text-stone-300/80">
              Q/E RUDDER · W/S THR · A/D BANK · LMB GUN · X MSL
            </div>
          </div>

          <AirframeSchematic hpRatio={hpRatio} />
        </div>
      ) : (
        /* Compact Touch Weapon/Hull Telemetry cleanly below Top-Right Strip */
        <div className="fixed top-[42px] right-2 flex flex-col items-end font-mono-tech hud-stroke pointer-events-none">
          <div className="flex items-center gap-1.5 text-[9px] text-stone-100">
            <span>{activeSpec.gunShortLabel} {hud.cannonAmmo}</span>
            <span className="text-amber-300 font-bold">
              {hud.weaponMode === 'r77'
                ? `${activeSpec.bvrMissileLabel.split(' ')[0]} ${hud.bvrMissiles}`
                : `${activeSpec.irMissileLabel.split(' ')[0]} ${hud.missiles}`}
            </span>
            <span className="text-stone-200">
              F{hud.flares}/C{hud.chaff}
            </span>
          </div>
          <div className="w-24 h-1.5 bg-black/70 border border-stone-200/25 mt-0.5 overflow-hidden">
            <div
              className={`h-full ${hullColor}`}
              style={{ width: `${hullPct}%` }}
            />
          </div>
          <div className="text-[8px] text-stone-200/90 mt-0.5">
            HULL {hullPct}% · {hud.wepActive ? 'AB' : `${hud.throttlePct}%`} · {hud.chairFly.radarMode}
          </div>
        </div>
      )}
    </div>
  );
};
