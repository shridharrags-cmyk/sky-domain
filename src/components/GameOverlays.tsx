import React from 'react';
import {
  Anchor,
  Camera,
  Compass,
  Crosshair,
  Eye,
  Flame,
  Gauge,
  Hand,
  Music,
  Plane,
  PlaneTakeoff,
  Play,
  Power,
  Radio,
  RotateCcw,
  Swords,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AudioMixSettings } from '../sim/audioMath';
import type { AudioStudioMode, AudioStudioState } from '../sim/audioEngine';
import type { AtmospherePreset, GameMode, HudSnapshot, QualityTier, StartMode } from '../sim/types';

interface GameOverlaysProps {
  hud: HudSnapshot;
  audioStudio: AudioStudioState | null;
  onStartSortie: (startMode: StartMode) => void;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onSelectGameMode: (mode: GameMode) => void;
  onSelectAtmosphere: (preset: AtmospherePreset) => void;
  onSelectQuality: (tier: QualityTier) => void;
  onToggleControlMode: () => void;
  onSetSensitivity: (value: number) => void;
  onToggleInvertY: () => void;
  onToggleMute: () => void;
  onUpdateAudioMix: (patch: Partial<AudioMixSettings>) => void;
  onSetAudioMode: (mode: AudioStudioMode) => void;
  onGenerateAiVoicePack: () => void;
  onGenerateLyriaScorePack: () => void;
  onDisconnectWso: () => void;
  onToggleWebcam: () => void;
  onLaunchChairFlyHands: () => void;
  onOpenHandSetup: () => void;
  onRequestCameraSetup: () => void;
  onOpenHangar: () => void;
}

const GAME_MODES: Array<{ id: GameMode; label: string; sub: string }> = [
  { id: 'dogfight', label: 'Dogfight Arena', sub: '5.8 km Tactical Combat' },
  { id: 'roam', label: 'Free Roam', sub: '160 km World · No G-Limit' },
  { id: 'squadron', label: 'Squadron Ops', sub: '6-Jet AI Wing + Live Swap' },
];

const ATMOSPHERES: Array<{ id: AtmospherePreset; label: string }> = [
  { id: 'daylight', label: 'Daylight' },
  { id: 'dawn', label: 'Dawn' },
  { id: 'cordium', label: 'Golden Dusk' },
  { id: 'twilight', label: 'Twilight' },
  { id: 'night', label: 'Night' },
];

const QUALITIES: Array<{ id: QualityTier; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'hyper', label: 'Hyper' },
  { id: 'mobile60', label: 'Mobile 60' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
];

const AUDIO_CHANNELS: Array<{ key: 'master' | 'engines' | 'sfx' | 'avionics' | 'music'; label: string }> = [
  { key: 'master', label: 'MASTER' },
  { key: 'engines', label: 'ENGINES' },
  { key: 'sfx', label: 'WEAPONS / SFX' },
  { key: 'avionics', label: 'AVIONICS' },
  { key: 'music', label: 'SCORE' },
];

export const GameOverlays: React.FC<GameOverlaysProps> = ({
  hud,
  audioStudio,
  onStartSortie,
  onResume,
  onRestart,
  onReturnTitle,
  onSelectGameMode,
  onSelectAtmosphere,
  onSelectQuality,
  onToggleControlMode,
  onSetSensitivity,
  onToggleInvertY,
  onToggleMute,
  onUpdateAudioMix,
  onSetAudioMode,
  onGenerateAiVoicePack,
  onGenerateLyriaScorePack,
  onDisconnectWso,
  onToggleWebcam,
  onLaunchChairFlyHands,
  onOpenHandSetup,
  onRequestCameraSetup,
  onOpenHangar,
}) => {
  const isRoam = hud.gameMode === 'roam';
  const isSquadron = hud.gameMode === 'squadron';

  if (hud.phase === 'title') {
    return (
      <div className="fixed inset-0 z-40 pointer-events-none flex items-end sm:items-center safe-top safe-bottom">
        {/* Soft left directional scrim so the live sunlit world & aircraft stay crisp */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(100deg, rgba(10, 13, 18, 0.86) 0%, rgba(14, 18, 24, 0.54) 46%, rgba(14, 18, 24, 0.08) 78%, rgba(10, 13, 18, 0) 100%)',
          }}
        />

        <div className="relative z-10 w-full max-w-[600px] px-5 sm:px-10 md:px-14 pb-6 sm:pb-0 pointer-events-auto">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 font-mono-tech text-[10px] sm:text-[11px] tracking-[0.16em] text-amber-300 uppercase hud-stroke whitespace-nowrap">
            <span>
              {isSquadron
                ? '6-SHIP SQUADRON COMMAND · LIVE AI SWAP'
                : isRoam
                  ? '160 KM UNIFIED OPEN WORLD · NO G-LIMIT'
                  : 'COMPACT 5.8 KM TACTICAL ARENA'}
            </span>
            <span className="text-stone-400">·</span>
            <span>{hud.activeAircraftName.toUpperCase()}</span>
          </div>

          <h1 className="mt-1.5 font-display text-4xl sm:text-6xl font-bold tracking-tight text-stone-50 leading-[0.94] hud-stroke">
            SKY DOMINION
          </h1>

          <p className="mt-2.5 text-xs sm:text-sm text-stone-200/95 leading-relaxed max-w-md hud-stroke">
            {isSquadron
              ? 'Lead a customizable 6-aircraft wing of Flankers, F-22A Raptors, F-14B Tomcats, A-10C gunships & B-2 / Tu-160 heavy bombers. Switch into any jet anytime while Squadron AI flies the rest.'
              : isRoam
                ? 'Unrestricted free flight across one continuous 160 km continent: Horizon City Waterfront, Bayview Metropolis, Titan Power Plant, Grand Canyon, snowy alpine peaks, and USS Eisenhower (CVN-69).'
                : 'High-intensity dogfight cauldron over the airbase valley and Horizon City coast with realistic G-forces, 10 flyable aircraft, dual R-73/R-77 ordnance, and spatial audio.'}
          </p>

          {/* Game Mode Selector (Dogfight Arena / Free Roam / Squadron Ops) */}
          <div className="mt-4 grid grid-cols-3 gap-2 max-w-[540px]">
            {GAME_MODES.map((m) => {
              const active = hud.gameMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  data-mode={m.id}
                  onClick={() => onSelectGameMode(m.id)}
                  className={`px-2.5 py-2 text-left border transition ${
                    active
                      ? m.id === 'roam'
                        ? 'bg-emerald-950/90 border-emerald-300/90 text-emerald-50'
                        : m.id === 'squadron'
                          ? 'bg-sky-950/90 border-sky-300/90 text-sky-50'
                          : 'bg-amber-950/90 border-amber-300/90 text-amber-50'
                      : 'bg-zinc-950/85 border-stone-200/20 text-stone-300 hover:border-stone-200/45'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-display text-[11px] sm:text-xs font-bold tracking-[0.04em] uppercase whitespace-nowrap">
                    {m.id === 'dogfight' ? (
                      <Swords className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-amber-300' : 'text-stone-400'}`} />
                    ) : m.id === 'squadron' ? (
                      <Users className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-sky-300' : 'text-stone-400'}`} />
                    ) : (
                      <Compass className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-emerald-300' : 'text-stone-400'}`} />
                    )}
                    <span>{m.label}</span>
                  </div>
                  <div className="mt-0.5 font-mono-tech text-[9px] text-stone-300/90 tracking-wide truncate">
                    {m.sub}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Primary Launch Actions */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-start="true"
              onClick={() => onStartSortie('airborne')}
              className={`min-h-[44px] px-4 py-2 active:scale-[0.98] text-zinc-950 font-display text-sm font-bold tracking-[0.12em] uppercase flex items-center gap-2 transition ${
                isSquadron
                  ? 'bg-sky-400 hover:bg-sky-300'
                  : isRoam
                    ? 'bg-emerald-400 hover:bg-emerald-300'
                    : 'bg-amber-500 hover:bg-amber-400'
              }`}
            >
              <Flame className="w-4 h-4" />
              <span>
                {isSquadron
                  ? 'Launch Squadron'
                  : isRoam
                    ? 'Airborne Free Roam'
                    : 'Airborne Scramble'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenHangar}
              className="min-h-[44px] px-3.5 py-2 bg-zinc-950/85 hover:bg-zinc-900 active:scale-[0.98] text-amber-200 border border-amber-400/55 font-display text-xs font-bold tracking-[0.1em] uppercase flex items-center gap-1.5 transition"
            >
              <Plane className="w-3.5 h-3.5 text-amber-300" />
              <span>Hangar (10)</span>
            </button>

            <button
              type="button"
              onClick={() => onStartSortie('runway')}
              className="min-h-[44px] px-3.5 py-2 bg-zinc-950/80 hover:bg-zinc-900 active:scale-[0.98] text-stone-100 border border-stone-200/25 font-display text-xs font-semibold tracking-[0.1em] uppercase flex items-center gap-1.5 transition"
            >
              <PlaneTakeoff className="w-3.5 h-3.5 text-amber-300" />
              <span>RWY 28</span>
            </button>

            <button
              type="button"
              onClick={() => onStartSortie('carrier')}
              className="min-h-[44px] px-3.5 py-2 bg-zinc-950/80 hover:bg-zinc-900 active:scale-[0.98] text-sky-200 border border-sky-400/35 font-display text-xs font-semibold tracking-[0.1em] uppercase flex items-center gap-1.5 transition"
            >
              <Anchor className="w-3.5 h-3.5 text-sky-300" />
              <span>CVN-69</span>
            </button>

            <button
              type="button"
              data-chairfly="true"
              onClick={onLaunchChairFlyHands}
              className="min-h-[44px] px-3.5 py-2 bg-emerald-400 hover:bg-emerald-300 active:scale-[0.98] text-zinc-950 font-display text-xs font-bold tracking-[0.1em] uppercase flex items-center gap-1.5 transition"
            >
              <Hand className="w-3.5 h-3.5" />
              <span>Chair-Fly (Hands)</span>
            </button>

            <button
              type="button"
              onClick={() => onStartSortie('cockpit')}
              className="min-h-[44px] px-3 py-2 bg-zinc-950/75 hover:bg-zinc-900 active:scale-[0.98] text-emerald-300 border border-emerald-400/45 font-display text-xs font-semibold tracking-[0.1em] uppercase flex items-center gap-1.5 transition"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Cockpit</span>
            </button>

            <button
              type="button"
              data-coldstart="true"
              onClick={() => onStartSortie('coldstart')}
              className="min-h-[44px] px-3 py-2 bg-zinc-950/80 hover:bg-zinc-900 active:scale-[0.98] text-amber-300 border border-amber-400/55 font-display text-xs font-semibold tracking-[0.1em] uppercase flex items-center gap-1.5 transition"
            >
              <Power className="w-3.5 h-3.5 text-amber-300" />
              <span>Cold &amp; Dark</span>
            </button>
          </div>

          {/* Dedicated Hand Detection & Camera Permission Setup Section */}
          <section
            aria-label="Set Up Hand Detection"
            data-hand-setup-section="true"
            className="mt-3.5 max-w-[540px] border border-emerald-400/45 bg-zinc-950/88 px-3.5 py-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-mono-tech text-[10px] font-bold tracking-[0.15em] text-emerald-300 uppercase">
                <Camera className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span>SET UP HAND DETECTION</span>
              </div>
              <span
                className={`font-mono-tech text-[9px] px-1.5 py-0.5 border uppercase whitespace-nowrap ${
                  hud.webcamActive
                    ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                    : hud.cameraPermission === 'denied' || hud.cameraPermission === 'unavailable'
                      ? 'border-red-400/60 bg-red-500/15 text-red-200'
                      : 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                }`}
              >
                {hud.webcamActive
                  ? 'CAMERA GRANTED'
                  : hud.cameraPermission === 'denied'
                    ? 'PERMISSION BLOCKED'
                    : hud.cameraPermission === 'unavailable'
                      ? 'NO CAMERA FOUND'
                      : 'CAMERA PERMISSION NEEDED'}
              </span>
            </div>

            <p className="mt-1 text-[11px] text-stone-300 leading-snug">
              Grant webcam access to fly with both hands (left throttle, right stick) and flip cockpit switches with 21-joint hand tracking.
            </p>

            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-setup-hand-detection="true"
                onClick={onRequestCameraSetup}
                className="min-h-[34px] px-3 py-1.5 bg-emerald-400 hover:bg-emerald-300 active:scale-[0.98] text-zinc-950 font-display text-[11px] font-bold tracking-[0.1em] uppercase flex items-center gap-1.5 transition"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>
                  {hud.webcamActive
                    ? 'Test & Calibrate Hands'
                    : hud.cameraPermission === 'denied'
                      ? 'Retry Camera Permission'
                      : 'Allow Camera & Set Up Hands'}
                </span>
              </button>

              <button
                type="button"
                data-open-hand-setup="true"
                onClick={onOpenHandSetup}
                className="min-h-[34px] px-2.5 py-1.5 border border-emerald-400/45 bg-zinc-900 hover:bg-zinc-800 text-emerald-200 font-mono-tech text-[10px] tracking-[0.08em] uppercase transition"
              >
                Open Setup Panel
              </button>

              {!hud.webcamActive && typeof window !== 'undefined' && (window.self !== window.top || hud.cameraPermission === 'denied') && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-open-full-tab-title="true"
                  className="min-h-[34px] px-2.5 py-1.5 border border-amber-400/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 font-mono-tech text-[10px] tracking-[0.08em] uppercase inline-flex items-center transition"
                >
                  Open Full Tab ↗
                </a>
              )}
            </div>
          </section>

          {/* Atmosphere & Performance Selectors */}
          <div className="mt-4 flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono-tech text-[10px] tracking-[0.18em] text-stone-300 uppercase mr-1">
                SKY
              </span>
              {ATMOSPHERES.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onSelectAtmosphere(a.id)}
                  className={`min-h-[32px] px-2.5 py-1 border font-mono-tech text-[10px] tracking-[0.1em] uppercase transition ${
                    hud.atmosphere === a.id
                      ? 'bg-amber-400/25 border-amber-300 text-amber-100 font-bold'
                      : 'bg-zinc-950/70 border-stone-200/20 text-stone-300 hover:border-stone-200/45'
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono-tech text-[10px] tracking-[0.18em] text-stone-300 uppercase mr-1 flex items-center gap-1">
                <Gauge className="w-3 h-3 text-emerald-300" />
                PERF
              </span>
              {QUALITIES.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => onSelectQuality(q.id)}
                  className={`min-h-[32px] px-2.5 py-1 border font-mono-tech text-[10px] tracking-[0.1em] uppercase transition ${
                    hud.qualityTier === q.id
                      ? 'bg-emerald-400/25 border-emerald-300 text-emerald-100 font-bold'
                      : 'bg-zinc-950/70 border-stone-200/20 text-stone-300 hover:border-stone-200/45'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>

          {hud.bestScoreSl > 0 && (
            <div className="mt-3.5 font-mono-tech text-[11px] tracking-[0.16em] text-amber-200 hud-stroke">
              HIGH SCORE · {hud.bestScoreSl.toLocaleString()} SL
            </div>
          )}
        </div>
      </div>
    );
  }

  if (hud.phase === 'paused') {
    return (
      <div className="fixed inset-0 z-50 bg-zinc-950/82 flex items-center justify-center p-4 overflow-y-auto">
        <div className="w-full max-w-lg bg-zinc-950 border border-stone-200/20 p-5 sm:p-6 my-auto">
          <div className="font-mono-tech text-[10px] tracking-[0.24em] text-amber-300 uppercase">
            {isRoam
              ? 'SORTIE PAUSED · FREE ROAM · 160 KM CONTINENT'
              : `SORTIE PAUSED · DOGFIGHT ARENA · WAVE ${hud.wave}`}
          </div>
          <h2 className="mt-1 font-display text-2xl font-bold text-stone-50 tracking-wide">
            FLIGHT DECK MENU
          </h2>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onResume}
              className="col-span-2 min-h-[44px] bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-bold tracking-[0.14em] uppercase flex items-center justify-center gap-2"
            >
              <Play className="w-4 h-4" />
              Resume Sortie
            </button>

            <button
              type="button"
              onClick={onOpenHangar}
              className="col-span-2 min-h-[40px] bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/55 text-sky-100 font-display text-xs font-bold tracking-[0.12em] uppercase flex items-center justify-center gap-2"
            >
              <Plane className="w-4 h-4 text-sky-300" />
              Aircraft Hangar &amp; Squadron Builder ({hud.activeAircraftName})
            </button>

            <button
              type="button"
              onClick={onRestart}
              className="min-h-[42px] bg-zinc-900 hover:bg-zinc-800 border border-stone-200/20 text-stone-100 font-display text-xs tracking-wider uppercase flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restart
            </button>

            <button
              type="button"
              onClick={onReturnTitle}
              className="min-h-[42px] bg-zinc-900 hover:bg-zinc-800 border border-stone-200/20 text-stone-200 font-display text-xs tracking-wider uppercase"
            >
              Title Screen
            </button>
          </div>

          <div className="mt-4 pt-4 border-t border-stone-200/15 space-y-2.5 font-mono-tech text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-stone-300">GAME MODE</span>
              <div className="flex flex-wrap justify-end gap-1">
                {GAME_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectGameMode(m.id)}
                    className={`px-2 py-1 border text-[10px] ${
                      hud.gameMode === m.id
                        ? m.id === 'roam'
                          ? 'border-emerald-300 text-emerald-100 bg-emerald-500/25 font-bold'
                          : m.id === 'squadron'
                            ? 'border-sky-300 text-sky-100 bg-sky-500/25 font-bold'
                            : 'border-amber-300 text-amber-100 bg-amber-500/25 font-bold'
                        : 'border-stone-200/15 text-stone-400'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-stone-300">ATMOSPHERE</span>
              <div className="flex flex-wrap justify-end gap-1">
                {ATMOSPHERES.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onSelectAtmosphere(a.id)}
                    className={`px-2 py-1 border text-[10px] ${
                      hud.atmosphere === a.id
                        ? 'border-amber-300 text-amber-100 bg-amber-500/20'
                        : 'border-stone-200/15 text-stone-400'
                    }`}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-stone-300">PERFORMANCE</span>
              <div className="flex flex-wrap justify-end gap-1">
                {QUALITIES.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onSelectQuality(q.id)}
                    className={`px-2 py-1 border text-[10px] ${
                      hud.qualityTier === q.id
                        ? 'border-emerald-300 text-emerald-100 bg-emerald-500/20 font-bold'
                        : 'border-stone-200/15 text-stone-400'
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-stone-300">FLIGHT MODEL</span>
              <button
                type="button"
                onClick={onToggleControlMode}
                className={`px-2.5 py-1 border text-[10px] font-bold tracking-wider ${
                  hud.controlMode === 'pro'
                    ? 'border-amber-300 text-amber-100 bg-amber-500/25'
                    : 'border-stone-200/35 text-stone-100 bg-zinc-900'
                }`}
              >
                {hud.controlMode === 'pro' ? 'PRO (360° BANK-AND-YANK)' : 'ASSISTED (AUTO-LEVEL)'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <label htmlFor="flight-sensitivity-range" className="text-stone-300 shrink-0">
                SENSITIVITY ({hud.controlSensitivity.toFixed(1)}×)
              </label>
              <input
                id="flight-sensitivity-range"
                type="range"
                min={0.5}
                max={1.8}
                step={0.1}
                value={hud.controlSensitivity}
                onChange={(e) => onSetSensitivity(Number(e.target.value))}
                className="w-40 accent-amber-400 cursor-pointer"
              />
            </div>

            {/* Studio 5-Channel Audio Mixer */}
            <div className="pt-3 mt-2 border-t border-stone-200/15 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] tracking-[0.2em] text-amber-300 font-bold uppercase">
                  STUDIO AUDIO MIXER
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onUpdateAudioMix({ voiceCallouts: !hud.audioMix.voiceCallouts })}
                    aria-pressed={hud.audioMix.voiceCallouts}
                    className={`px-2 py-0.5 border text-[10px] font-semibold tracking-wider ${
                      hud.audioMix.voiceCallouts
                        ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100'
                        : 'border-stone-200/20 bg-zinc-900 text-stone-400'
                    }`}
                  >
                    VOICE CALLOUTS: {hud.audioMix.voiceCallouts ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={onToggleMute}
                    aria-label={hud.muted ? 'Unmute Audio' : 'Mute Audio'}
                    className={`px-2 py-0.5 border text-[10px] font-semibold flex items-center gap-1 ${
                      hud.muted
                        ? 'border-rose-400/70 bg-rose-950/60 text-rose-200'
                        : 'border-stone-200/20 bg-zinc-900 text-stone-200'
                    }`}
                  >
                    {hud.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                    {hud.muted ? 'MUTED' : 'LIVE'}
                  </button>
                </div>
              </div>

              {AUDIO_CHANNELS.map((ch) => {
                const val = hud.audioMix[ch.key];
                const pct = Math.round(val * 100);
                return (
                  <div key={ch.key} className="flex items-center justify-between gap-3">
                    <label
                      htmlFor={`audio-mix-${ch.key}`}
                      className="text-[10px] text-stone-300 w-28 shrink-0"
                    >
                      {ch.label}
                    </label>
                    <input
                      id={`audio-mix-${ch.key}`}
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={pct}
                      onChange={(e) =>
                        onUpdateAudioMix({ [ch.key]: Number(e.target.value) / 100 })
                      }
                      className="flex-1 accent-amber-400 cursor-pointer"
                    />
                    <span className="text-[10px] text-stone-200 tabular-nums w-9 text-right">
                      {pct}%
                    </span>
                  </div>
                );
              })}
              {/* Dual Tier Audio Engine Mode: 100% Local Real-Sample Studio vs Opt-In Cloud AI Studio */}
              <div className="pt-2 mt-2 border-t border-stone-200/10 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] tracking-[0.16em] text-stone-300 uppercase">
                    ACOUSTIC ENGINE MODE
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onSetAudioMode('local')}
                      className={`px-2 py-0.5 border text-[10px] font-semibold tracking-wider ${
                        (audioStudio?.mode ?? 'local') === 'local'
                          ? 'border-emerald-400/75 bg-emerald-500/20 text-emerald-100'
                          : 'border-stone-200/20 bg-zinc-900 text-stone-400'
                      }`}
                    >
                      LOCAL STUDIO
                    </button>
                    <button
                      type="button"
                      onClick={() => onSetAudioMode('hybrid-ai')}
                      className={`px-2 py-0.5 border text-[10px] font-semibold tracking-wider ${
                        audioStudio?.mode === 'hybrid-ai'
                          ? 'border-amber-300/80 bg-amber-500/25 text-amber-100'
                          : 'border-stone-200/20 bg-zinc-900 text-stone-400'
                      }`}
                    >
                      HYBRID AI STUDIO
                    </button>
                  </div>
                </div>

                {audioStudio?.mode === 'hybrid-ai' && (
                  <div className="space-y-1.5 bg-zinc-950/75 border border-stone-200/15 p-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={audioStudio.ttsPackStatus === 'generating'}
                        onClick={onGenerateAiVoicePack}
                        className="flex-1 px-2 py-1 border border-stone-200/25 bg-zinc-900 hover:border-amber-300/70 text-[10px] text-stone-100 flex items-center justify-between gap-1.5 disabled:opacity-50"
                      >
                        <span className="flex items-center gap-1">
                          <Radio className="w-3 h-3 text-amber-300" />
                          <span>TTS RADIO PACK</span>
                        </span>
                        <span className="text-stone-400 tabular-nums">
                          {audioStudio.ttsPackStatus === 'generating'
                            ? `GEN ${audioStudio.ttsCachedCount}/${audioStudio.ttsTotalCount}`
                            : `${audioStudio.ttsCachedCount}/${audioStudio.ttsTotalCount}`}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={audioStudio.lyriaPackStatus === 'generating'}
                        onClick={onGenerateLyriaScorePack}
                        className="flex-1 px-2 py-1 border border-stone-200/25 bg-zinc-900 hover:border-amber-300/70 text-[10px] text-stone-100 flex items-center justify-between gap-1.5 disabled:opacity-50"
                      >
                        <span className="flex items-center gap-1">
                          <Music className="w-3 h-3 text-amber-300" />
                          <span>LYRIA 3 SCORE</span>
                        </span>
                        <span className="text-stone-400 tabular-nums">
                          {audioStudio.lyriaPackStatus === 'generating'
                            ? `GEN ${audioStudio.lyriaCachedCount}/${audioStudio.lyriaTotalCount}`
                            : `${audioStudio.lyriaCachedCount}/${audioStudio.lyriaTotalCount}`}
                        </span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-stone-300 pt-0.5">
                      <span>
                        WSO LIVE INTERCOM (HOLD Y):{' '}
                        <strong className="text-amber-200 uppercase">{audioStudio.wso.status}</strong>
                      </span>
                      {audioStudio.wso.status !== 'disconnected' && (
                        <button
                          type="button"
                          onClick={onDisconnectWso}
                          className="px-1.5 py-0.5 border border-stone-200/20 text-[9px] text-stone-300 hover:text-rose-200"
                        >
                          DISCONNECT
                        </button>
                      )}
                    </div>

                    {(audioStudio.ttsError || audioStudio.lyriaError || audioStudio.wso.errorMessage) && (
                      <div className="text-[10px] text-rose-300 leading-snug border-t border-rose-500/20 pt-1">
                        {audioStudio.ttsError || audioStudio.lyriaError || audioStudio.wso.errorMessage}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200/15">
              <button
                type="button"
                onClick={onToggleInvertY}
                className="px-2.5 py-1.5 border border-stone-200/20 text-stone-200 hover:border-stone-200/45"
              >
                INVERT Y: {hud.invertY ? 'ON' : 'OFF'}
              </button>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenHandSetup}
                  className="px-2.5 py-1.5 border border-emerald-400/55 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-100 flex items-center gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5 text-emerald-300" />
                  <span>SET UP HAND DETECTION</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleWebcam}
                  className="px-2.5 py-1.5 border border-stone-200/20 text-stone-200 hover:border-stone-200/45 flex items-center gap-1"
                >
                  <Hand className="w-3.5 h-3.5" />
                  HAND: {hud.webcamActive ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-stone-200/15 font-mono-tech text-[10px] text-stone-400 leading-relaxed">
            N World Map · Y Hold WSO Radio · Q/E Rudder · W/S Throttle · H Flaps · B Airbrake · G Gear · K SAS · U Alt Hold · 1 Arm · 2 R-73/R-77 · 3 Radar · F Flare · R Chaff · V Camera
          </div>
        </div>
      </div>
    );
  }

  if (hud.phase === 'gameover') {
    return (
      <div className="fixed inset-0 z-50 bg-zinc-950/85 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-zinc-950 border border-rose-500/45 p-6 text-center">
          <div className="font-mono-tech text-[10px] tracking-[0.26em] text-rose-400 uppercase">
            SORTIE TERMINATED
          </div>
          <h2 className="mt-1 font-display text-3xl font-bold text-stone-50 tracking-wide">
            AIRCRAFT LOST
          </h2>
          <p className="mt-1.5 font-mono-tech text-xs text-stone-300">
            {hud.defeatReason || 'Airframe lost in operational sector'}
          </p>

          <div className="mt-5 grid grid-cols-3 gap-2 border-y border-stone-200/15 py-3 font-mono-tech">
            <div>
              <div className="text-[10px] text-stone-400">KILLS</div>
              <div className="text-xl font-bold text-stone-50">{hud.kills}</div>
            </div>
            <div>
              <div className="text-[10px] text-stone-400">SCORE</div>
              <div className="text-xl font-bold text-amber-300">
                {hud.scoreSl.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-stone-400">WAVE</div>
              <div className="text-xl font-bold text-emerald-300">{hud.wave}</div>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={onRestart}
              className="min-h-[44px] px-5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display text-sm font-bold tracking-[0.14em] uppercase flex items-center gap-2"
            >
              <Crosshair className="w-4 h-4" />
              Re-Engage
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="min-h-[44px] px-4 bg-zinc-900 hover:bg-zinc-800 border border-stone-200/20 text-stone-200 font-display text-xs tracking-wider uppercase"
            >
              Hangar
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
