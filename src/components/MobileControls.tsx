import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Eye,
  Flame,
  Navigation,
  Radio,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Timer,
  Video,
  Wind,
  Zap,
  ZoomIn,
} from 'lucide-react';
import { AEROBATIC_MANEUVERS } from '../sim/aerobatics';
import { getAircraftSpec } from '../sim/aircraftCatalog';
import {
  computeTouchStickOutput,
  type FollowTrackMode,
  type TouchStickMode,
} from '../sim/flightControlAssist';
import type { AerobaticManeuverId, HudSnapshot, MobileControlState } from '../sim/types';
import type { SimAction } from './FlightHud';

interface MobileControlsProps {
  hud: HudSnapshot;
  onControlChange: (patch: Partial<MobileControlState>) => void;
  onAction: (action: SimAction) => void;
  onSetThrottleDetent: (level: number) => void;
  onCycleTarget: () => void;
  onToggleZoom: () => void;
  onCycleFollowTrack: () => void;
  onSetFollowTrack: (mode: FollowTrackMode) => void;
  onTogglePsm: () => void;
  onToggleControlMode: () => void;
  onAdjustFreeLook: (dYawRad: number, dPitchRad: number) => void;
  onResetFreeLook: () => void;
  onTriggerManeuver: (id: AerobaticManeuverId) => void;
  onCancelManeuver: () => void;
  onCycleSmoke: () => void;
  onTriggerAngelFlares: () => void;
  onToggleSlowMo: () => void;
  onTriggerMachBoost: () => void;
  onToggleFlybyCam: () => void;
}

const STICK_RADIUS = 64;

const FLAP_SHORT = {
  up: 'UP',
  combat: 'CMB',
  landing: 'LDG',
} as const;

function haptic(ms = 12): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // ignore unsupported environments
  }
}

/**
 * Advanced Aviation Touchscreen Flight Deck (Phones, Tablets & Touchscreen Laptops):
 * - Zero-lag DOM-ref-driven 64px Dual-Curve Precision Cyclic Stick (Floating or Fixed Anchor)
 * - Direct-Stick PSM / Cobra Override (Toggle OR Hold-to-Whip 110° AoA Cobra, 360° Kulbit, Herbst J-Turn)
 * - Proportional Sliding Rudder Bar (smooth continuous -1..+1 yaw authority)
 * - Precision Left-Edge Throttle Quadrant (releases cleanly to Follow-Track / keyboard throttle)
 * - True Follow-Track Aircraft Director (OFF -> AUTO PURSUIT -> PADLOCK CAM) + Quick Target Cycle
 * - Right-Side Open-Sky Free-Look Camera Swipe (double-tap to center)
 * - Ergonomic >= 44px thumb-zone hitboxes, zero backdrop-blur over WebGL, uncluttered central viewport
 */
export const MobileControls: React.FC<MobileControlsProps> = ({
  hud,
  onControlChange,
  onAction,
  onSetThrottleDetent,
  onCycleTarget,
  onToggleZoom,
  onCycleFollowTrack,
  onSetFollowTrack,
  onTogglePsm,
  onToggleControlMode,
  onAdjustFreeLook,
  onResetFreeLook,
  onTriggerManeuver,
  onCancelManeuver,
  onCycleSmoke,
  onTriggerAngelFlares,
  onToggleSlowMo,
  onTriggerMachBoost,
  onToggleFlybyCam,
}) => {
  // Stick refs (zero-re-render 120Hz touch tracking!)
  const stickZoneRef = useRef<HTMLDivElement | null>(null);
  const fixedAnchorRef = useRef<HTMLDivElement | null>(null);
  const stickRingRef = useRef<HTMLDivElement | null>(null);
  const stickKnobRef = useRef<HTMLDivElement | null>(null);
  const stickStemRef = useRef<SVGLineElement | null>(null);
  const stickPointerIdRef = useRef<number | null>(null);
  const stickOriginRef = useRef<{ x: number; y: number } | null>(null);
  const [stickActive, setStickActive] = useState(false);
  const [stickCobraPull, setStickCobraPull] = useState(false);
  const [stickMode, setStickMode] = useState<TouchStickMode>('floating');

  // Proportional rudder bar refs
  const rudderRef = useRef<HTMLDivElement | null>(null);
  const rudderKnobRef = useRef<HTMLDivElement | null>(null);
  const rudderPointerIdRef = useRef<number | null>(null);
  const [rudderActive, setRudderActive] = useState(false);

  // Throttle quadrant refs
  const throttleRef = useRef<HTMLDivElement | null>(null);
  const throttlePointerIdRef = useRef<number | null>(null);
  const [throttleVal, setThrottleVal] = useState<number>(hud.throttlePct / 100);
  const [throttleDragging, setThrottleDragging] = useState(false);

  // Right-side sky free-look camera swipe refs
  const lookPointerIdRef = useRef<number | null>(null);
  const lookLastRef = useRef<{ x: number; y: number } | null>(null);
  const lastLookTapMsRef = useRef<number>(0);

  // Tactical states & drawers
  const [firing, setFiring] = useState(false);
  const [gyroOn, setGyroOn] = useState(false);
  const [psmHold, setPsmHold] = useState(false);
  const [openDrawer, setOpenDrawer] = useState<'none' | 'tricks' | 'sys'>('none');

  // Keep throttle visual synced with live engine telemetry when pilot is not actively dragging
  useEffect(() => {
    if (throttlePointerIdRef.current === null) {
      setThrottleVal(hud.throttlePct / 100);
    }
  }, [hud.throttlePct]);

  // Clean up held inputs if component unmounts or window loses focus
  useEffect(() => {
    const clearAll = () => {
      stickPointerIdRef.current = null;
      stickOriginRef.current = null;
      rudderPointerIdRef.current = null;
      throttlePointerIdRef.current = null;
      lookPointerIdRef.current = null;
      setStickActive(false);
      setStickCobraPull(false);
      setRudderActive(false);
      setThrottleDragging(false);
      setFiring(false);
      setPsmHold(false);
      onControlChange({
        stickX: 0,
        stickY: 0,
        rudder: 0,
        throttle: null,
        firingCannon: false,
        psmHold: false,
      });
    };
    window.addEventListener('blur', clearAll);
    return () => {
      window.removeEventListener('blur', clearAll);
      clearAll();
    };
  }, [onControlChange]);

  // Optional DeviceOrientation Gyro Tilt-to-Fly
  useEffect(() => {
    if (!gyroOn) {
      onControlChange({ gyroActive: false, gyroRoll: 0, gyroPitch: 0 });
      return;
    }

    const onOrientation = (e: DeviceOrientationEvent) => {
      const beta = e.beta ?? 0;
      const gamma = e.gamma ?? 0;
      const landscape = window.innerWidth > window.innerHeight;
      const rawRoll = landscape ? beta / 30 : gamma / 30;
      const rawPitch = landscape ? (gamma + 35) / 28 : (beta - 45) / 28;
      const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));
      onControlChange({
        gyroActive: true,
        gyroRoll: clamp1(rawRoll),
        gyroPitch: clamp1(-rawPitch),
      });
    };

    window.addEventListener('deviceorientation', onOrientation);
    return () => {
      window.removeEventListener('deviceorientation', onOrientation);
      onControlChange({ gyroActive: false, gyroRoll: 0, gyroPitch: 0 });
    };
  }, [gyroOn, onControlChange]);

  const toggleGyro = async () => {
    haptic(14);
    if (!gyroOn) {
      const devOri = DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof devOri?.requestPermission === 'function') {
        try {
          const perm = await devOri.requestPermission();
          if (perm !== 'granted') return;
        } catch {
          return;
        }
      }
      setGyroOn(true);
    } else {
      setGyroOn(false);
    }
  };

  // Update visual stick knob & stem directly via DOM refs (zero 60Hz React reconciliation lag!)
  const applyStickVisuals = useCallback(
    (originX: number, originY: number, knobX: number, knobY: number) => {
      if (stickRingRef.current) {
        stickRingRef.current.style.left = `${originX}px`;
        stickRingRef.current.style.top = `${originY}px`;
      }
      if (stickKnobRef.current) {
        stickKnobRef.current.style.transform = `translate3d(${knobX.toFixed(1)}px, ${knobY.toFixed(1)}px, 0)`;
      }
      if (stickStemRef.current) {
        stickStemRef.current.setAttribute('x2', knobX.toFixed(1));
        stickStemRef.current.setAttribute('y2', knobY.toFixed(1));
      }
    },
    [],
  );

  const handleStickDown = (e: React.PointerEvent) => {
    if (stickPointerIdRef.current !== null) return;
    e.stopPropagation();
    stickPointerIdRef.current = e.pointerId;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

    let originX = e.clientX;
    let originY = e.clientY;
    if (stickMode === 'fixed' && fixedAnchorRef.current) {
      const rect = fixedAnchorRef.current.getBoundingClientRect();
      originX = rect.left + rect.width * 0.5;
      originY = rect.top + rect.height * 0.5;
    }

    stickOriginRef.current = { x: originX, y: originY };
    setStickActive(true);
    setOpenDrawer('none');

    const sample = computeTouchStickOutput(e.clientX - originX, e.clientY - originY, STICK_RADIUS);
    requestAnimationFrame(() => applyStickVisuals(originX, originY, sample.knobX, sample.knobY));
    onControlChange({ stickX: sample.x, stickY: sample.y });
    setStickCobraPull(sample.fullAftPull);
  };

  const handleStickMove = (e: React.PointerEvent) => {
    if (e.pointerId !== stickPointerIdRef.current || !stickOriginRef.current) return;
    const origin = stickOriginRef.current;
    const sample = computeTouchStickOutput(e.clientX - origin.x, e.clientY - origin.y, STICK_RADIUS);
    applyStickVisuals(origin.x, origin.y, sample.knobX, sample.knobY);
    onControlChange({ stickX: sample.x, stickY: sample.y });
    if (sample.fullAftPull !== stickCobraPull) {
      setStickCobraPull(sample.fullAftPull);
      if (sample.fullAftPull && hud.psmEnabled) haptic(16);
    }
  };

  const handleStickUp = (e: React.PointerEvent) => {
    if (e.pointerId !== stickPointerIdRef.current) return;
    stickPointerIdRef.current = null;
    stickOriginRef.current = null;
    setStickActive(false);
    setStickCobraPull(false);
    onControlChange({ stickX: 0, stickY: 0 });
  };

  // Proportional Continuous Rudder Slider (-1 left .. +1 right)
  const updateRudderFromEvent = (clientX: number) => {
    const rect = rudderRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const norm = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
    const dead = Math.abs(norm) < 0.08 ? 0 : norm;
    if (rudderKnobRef.current) {
      rudderKnobRef.current.style.left = `${(norm * 0.5 + 0.5) * 100}%`;
    }
    onControlChange({ rudder: dead });
  };

  const handleRudderDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    rudderPointerIdRef.current = e.pointerId;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    haptic(8);
    setRudderActive(true);
    updateRudderFromEvent(e.clientX);
  };

  const handleRudderMove = (e: React.PointerEvent) => {
    if (e.pointerId !== rudderPointerIdRef.current) return;
    updateRudderFromEvent(e.clientX);
  };

  const handleRudderUp = (e: React.PointerEvent) => {
    if (e.pointerId !== rudderPointerIdRef.current) return;
    rudderPointerIdRef.current = null;
    setRudderActive(false);
    if (rudderKnobRef.current) {
      rudderKnobRef.current.style.left = '50%';
    }
    onControlChange({ rudder: 0 });
  };

  // Vertical Throttle Quadrant (releases cleanly to null so Follow-Track / keyboard aren't locked out!)
  const updateThrottle = (clientY: number) => {
    const rect = throttleRef.current?.getBoundingClientRect();
    if (!rect || rect.height <= 0) return;
    const frac = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const val = frac * 1.15;
    setThrottleVal(val);
    onControlChange({ throttle: val });
  };

  const handleThrottleDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    throttlePointerIdRef.current = e.pointerId;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setThrottleDragging(true);
    haptic(10);
    updateThrottle(e.clientY);
  };

  const handleThrottleMove = (e: React.PointerEvent) => {
    if (e.pointerId !== throttlePointerIdRef.current) return;
    updateThrottle(e.clientY);
  };

  const handleThrottleUp = (e: React.PointerEvent) => {
    if (e.pointerId !== throttlePointerIdRef.current) return;
    throttlePointerIdRef.current = null;
    setThrottleDragging(false);
    // Commit current throttle & release direct override lock
    onSetThrottleDetent(throttleVal);
  };

  const setDetent = (val: number) => {
    haptic(14);
    setThrottleVal(val);
    onSetThrottleDetent(val);
  };

  // Right-side Open-Sky Camera Free-Look Swipe (double-tap to re-center)
  const handleLookDown = (e: React.PointerEvent) => {
    if (lookPointerIdRef.current !== null) return;
    const now = performance.now();
    if (now - lastLookTapMsRef.current < 280) {
      onResetFreeLook();
      haptic(8);
    }
    lastLookTapMsRef.current = now;
    lookPointerIdRef.current = e.pointerId;
    lookLastRef.current = { x: e.clientX, y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleLookMove = (e: React.PointerEvent) => {
    if (e.pointerId !== lookPointerIdRef.current || !lookLastRef.current) return;
    const dx = e.clientX - lookLastRef.current.x;
    const dy = e.clientY - lookLastRef.current.y;
    lookLastRef.current = { x: e.clientX, y: e.clientY };
    onAdjustFreeLook(-dx * 0.0065, -dy * 0.005);
  };

  const handleLookUp = (e: React.PointerEvent) => {
    if (e.pointerId !== lookPointerIdRef.current) return;
    lookPointerIdRef.current = null;
    lookLastRef.current = null;
  };

  const thrPct = Math.round(Math.min(1.15, Math.max(0, throttleVal)) * 100);
  const thrFillPct = Math.round((Math.min(1.15, Math.max(0, throttleVal)) / 1.15) * 100);
  const lockReady = hud.seekerLockProgress > 0.35;
  const activeMslCount = hud.weaponMode === 'r77' ? hud.bvrMissiles : hud.missiles;
  const psmActive = hud.psmEnabled || psmHold;
  const followMode = hud.followTrackMode;

  return (
    <div
      className="fixed inset-0 pointer-events-none select-none"
      data-testid="touch-flight-deck"
    >
      {/* 0. Right-Side Open-Sky Camera Free-Look Swipe Surface (z-10: behind HUD banners & tap-to-lock targets) */}
      <div
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookUp}
        onPointerCancel={handleLookUp}
        className="fixed right-0 top-24 bottom-48 w-[34vw] pointer-events-auto touch-none z-10"
        aria-label="Touch Camera Free-Look Zone"
      />

      {/* 1. Left-Edge Precision Throttle Quadrant (AB / Slider / IDLE) */}
      <div className="fixed left-2 bottom-3 pointer-events-auto flex flex-col items-center gap-1.5 z-30">
        <div
          className={`font-mono-tech text-[10px] font-bold tabular-nums px-1.5 py-0.5 bg-zinc-950/90 border ${
            thrPct > 100
              ? 'border-amber-300 text-amber-200'
              : 'border-stone-200/25 text-stone-100'
          }`}
        >
          {thrPct}%
        </div>

        <button
          type="button"
          onClick={() => setDetent(1.15)}
          aria-label="Afterburner Throttle"
          className={`w-11 min-h-[36px] border font-mono-tech text-[10px] font-bold tracking-wider active:scale-95 transition-transform ${
            thrPct > 100
              ? 'bg-amber-500/45 border-amber-300 text-amber-50'
              : 'bg-zinc-950/88 border-stone-200/25 text-stone-200'
          }`}
        >
          AB
        </button>

        <div
          ref={throttleRef}
          onPointerDown={handleThrottleDown}
          onPointerMove={handleThrottleMove}
          onPointerUp={handleThrottleUp}
          onPointerCancel={handleThrottleUp}
          data-testid="touch-throttle-rail"
          className={`relative w-11 h-[min(30dvh,152px)] bg-zinc-950/82 border overflow-hidden touch-none flex items-end ${
            throttleDragging ? 'border-amber-300' : 'border-stone-200/30'
          }`}
          aria-label="Throttle Slider"
        >
          {/* MIL 100% Detent Gate */}
          <div className="absolute left-0 right-0 top-[13%] h-[2px] bg-amber-300/90 z-10 pointer-events-none" />
          <div className="absolute right-1 top-[14%] font-mono-tech text-[7px] text-amber-200/80 pointer-events-none">
            MIL
          </div>
          {/* Live Fill */}
          <div
            className={`w-full ${
              thrPct > 100
                ? 'bg-amber-400/90'
                : thrPct >= 95
                  ? 'bg-emerald-400/80'
                  : 'bg-stone-300/80'
            }`}
            style={{ height: `${thrFillPct}%` }}
          />
          {/* Tactile Handle Bar */}
          <div
            className="absolute left-0.5 right-0.5 h-2 bg-stone-50 border border-zinc-950 pointer-events-none"
            style={{ bottom: `calc(${thrFillPct}% - 4px)` }}
          />
        </div>

        <button
          type="button"
          onClick={() => setDetent(0)}
          aria-label="Idle Throttle"
          className={`w-11 min-h-[36px] border font-mono-tech text-[10px] font-bold tracking-wider active:scale-95 transition-transform ${
            thrPct <= 5
              ? 'bg-amber-400/35 border-amber-300 text-amber-100'
              : 'bg-zinc-950/88 border-stone-200/25 text-stone-300'
          }`}
        >
          IDLE
        </button>
      </div>

      {/* 2. Precision Left-Half Cyclic Flight Stick Zone (Floating or Fixed, 64px throw, Zero React Lag) */}
      <div
        ref={stickZoneRef}
        onPointerDown={handleStickDown}
        onPointerMove={handleStickMove}
        onPointerUp={handleStickUp}
        onPointerCancel={handleStickUp}
        data-testid="touch-stick-zone"
        className="fixed left-14 top-28 bottom-16 w-[38vw] max-w-[300px] pointer-events-auto touch-none z-10"
        aria-label="Touch Flight Stick Zone"
      >
        {/* Idle Anchor Target Visual */}
        <div
          ref={fixedAnchorRef}
          className={`absolute left-3 bottom-24 sm:bottom-3 w-28 h-28 sm:w-32 sm:h-32 rounded-full border flex flex-col items-center justify-center pointer-events-none transition-opacity ${
            stickActive ? 'opacity-0' : 'opacity-100'
          } ${
            psmActive
              ? 'border-rose-400/75 bg-rose-950/35'
              : 'border-dashed border-stone-200/35 bg-zinc-950/30'
          }`}
        >
          {/* Crosshair Axis Hairlines */}
          <div className="absolute inset-x-4 top-1/2 h-px bg-stone-200/15" />
          <div className="absolute inset-y-4 left-1/2 w-px bg-stone-200/15" />

          <div
            className={`w-11 h-11 rounded-full border-2 flex items-center justify-center ${
              psmActive
                ? 'border-rose-300 bg-rose-500/25 text-rose-100'
                : 'border-amber-300/80 bg-amber-400/15 text-amber-100'
            }`}
          >
            <div className="w-2 h-2 rounded-full bg-current" />
          </div>

          <span className="mt-1.5 font-mono-tech text-[9px] font-bold tracking-[0.14em] text-stone-100 hud-stroke">
            {psmActive
              ? 'PSM · PULL COBRA'
              : hud.controlMode === 'pro'
                ? 'PRO 360° STICK'
                : 'FLIGHT STICK'}
          </span>
          {psmActive && (
            <span className="font-mono-tech text-[8px] text-rose-200/95 tracking-wider">
              ▼ PULL BACK 110° α
            </span>
          )}
        </div>
      </div>

      {/* Live Active Stick Gimbal Overlay (DOM-Ref Driven at Native Touch Refresh Rate) */}
      <div
        ref={stickRingRef}
        className={`fixed -translate-x-1/2 -translate-y-1/2 w-36 h-36 rounded-full border-2 pointer-events-none flex items-center justify-center z-30 ${
          stickActive ? 'opacity-100' : 'opacity-0'
        } ${
          psmActive
            ? stickCobraPull
              ? 'border-rose-400 bg-rose-950/45'
              : 'border-rose-300/80 bg-zinc-950/45'
            : 'border-stone-200/75 bg-zinc-950/40'
        }`}
        style={{ left: -999, top: -999 }}
      >
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="-72 -72 144 144">
          <circle
            cx="0"
            cy="0"
            r="64"
            fill="none"
            stroke={psmActive ? 'rgba(251, 113, 133, 0.4)' : 'rgba(231, 229, 224, 0.2)'}
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />
          {psmActive && (
            <path
              d="M -32 55 A 64 64 0 0 0 32 55"
              fill="none"
              stroke={stickCobraPull ? '#fb7185' : 'rgba(251, 113, 133, 0.65)'}
              strokeWidth="4"
              strokeLinecap="round"
            />
          )}
          <line
            ref={stickStemRef}
            x1="0"
            y1="0"
            x2="0"
            y2="0"
            stroke={psmActive ? '#fb7185' : '#f5b841'}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </svg>
        <div
          ref={stickKnobRef}
          className={`w-12 h-12 rounded-full border-2 ${
            psmActive
              ? 'bg-rose-500/55 border-rose-200'
              : 'bg-amber-400/50 border-amber-200'
          }`}
        />
        {psmActive && stickCobraPull && (
          <div className="absolute -bottom-5 font-mono-tech text-[9px] font-bold tracking-[0.14em] text-rose-200 hud-stroke whitespace-nowrap">
            COBRA PULL · α{Math.round(hud.aoaDeg)}°
          </div>
        )}
      </div>

      {/* 3. Bottom-Left Tactical Bar: Proportional Rudder Slider + PSM COBRA + TRICKS + SYS */}
      <div
        className={`fixed left-14 bottom-3 pointer-events-auto flex flex-col items-start gap-1.5 ${
          openDrawer !== 'none' ? 'z-40' : 'z-30'
        }`}
      >
        {/* Expandable Aerobatic Tricks Drawer */}
        {openDrawer === 'tricks' && (
          <div className="bg-zinc-950/94 border border-amber-300/55 p-2 flex flex-col gap-1.5 w-[min(78vw,312px)] font-mono-tech">
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-stone-200/15">
              <span className="text-[10px] font-bold tracking-[0.14em] text-amber-200">
                AEROBATIC TRICKS · 1-TAP OR MANUAL PSM
              </span>
              <button
                type="button"
                onClick={() => setOpenDrawer('none')}
                aria-label="Close Tricks Drawer"
                className="min-w-[32px] min-h-[32px] px-1.5 border border-stone-200/20 bg-zinc-900 text-stone-300 text-[10px] font-bold"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {AEROBATIC_MANEUVERS.map((m) => {
                const running = hud.activeManeuver?.id === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      haptic(16);
                      onTriggerManeuver(m.id);
                      setOpenDrawer('none');
                    }}
                    className={`min-h-[44px] px-2 py-1 border text-left transition-colors active:scale-95 ${
                      running
                        ? 'bg-amber-500/40 border-amber-300 text-amber-50'
                        : 'bg-zinc-900/95 border-stone-200/20 text-stone-100'
                    }`}
                  >
                    <div className="text-[10px] font-bold tracking-wider">{m.shortLabel}</div>
                    <div className="text-[8px] text-stone-400 truncate">{m.tagline}</div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-1 pt-1 border-t border-stone-200/15 text-[9px]">
              <button
                type="button"
                onClick={() => {
                  haptic(12);
                  onCycleSmoke();
                }}
                className={`min-h-[38px] px-1.5 border font-bold flex items-center justify-center gap-1 ${
                  hud.smokeMode !== 'off'
                    ? 'bg-emerald-500/30 border-emerald-400 text-emerald-100'
                    : 'bg-zinc-900 border-stone-200/20 text-stone-200'
                }`}
              >
                <Wind className="w-3 h-3" />
                <span>{hud.smokeMode === 'off' ? 'SMOKE' : hud.smokeMode.toUpperCase()}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  haptic(18);
                  onTriggerAngelFlares();
                  setOpenDrawer('none');
                }}
                className="min-h-[38px] px-1.5 border border-amber-300/50 bg-zinc-900 text-amber-200 font-bold flex items-center justify-center gap-1"
              >
                <Flame className="w-3 h-3" />
                <span>ANGEL FLR</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  haptic(12);
                  onToggleSlowMo();
                }}
                className={`min-h-[38px] px-1.5 border font-bold flex items-center justify-center gap-1 ${
                  hud.slowMo
                    ? 'bg-amber-500/35 border-amber-300 text-amber-100'
                    : 'bg-zinc-900 border-stone-200/20 text-stone-200'
                }`}
              >
                <Timer className="w-3 h-3" />
                <span>{hud.slowMo ? '0.35x' : 'SLOW-MO'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  haptic(20);
                  onTriggerMachBoost();
                  setOpenDrawer('none');
                }}
                className="min-h-[38px] px-1.5 border border-amber-400/60 bg-amber-500/20 text-amber-100 font-bold flex items-center justify-center gap-1"
              >
                <Zap className="w-3 h-3" />
                <span>MACH 1.3</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  haptic(12);
                  onToggleFlybyCam();
                  setOpenDrawer('none');
                }}
                className={`min-h-[38px] px-1.5 border font-bold flex items-center justify-center gap-1 ${
                  hud.cameraMode === 'flyby'
                    ? 'bg-amber-500/35 border-amber-300 text-amber-100'
                    : 'bg-zinc-900 border-stone-200/20 text-stone-200'
                }`}
              >
                <Video className="w-3 h-3" />
                <span>FLYBY</span>
              </button>
              {hud.activeManeuver ? (
                <button
                  type="button"
                  onClick={() => {
                    haptic(12);
                    onCancelManeuver();
                    setOpenDrawer('none');
                  }}
                  className="min-h-[38px] px-1.5 border border-rose-400/80 bg-rose-950/85 text-rose-100 font-bold"
                >
                  ABORT
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    haptic(12);
                    onResetFreeLook();
                    setOpenDrawer('none');
                  }}
                  className="min-h-[38px] px-1.5 border border-stone-200/20 bg-zinc-900 text-stone-200 font-bold flex items-center justify-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>CTR CAM</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Expandable Systems & Flight Control Settings Drawer */}
        {openDrawer === 'sys' && (
          <div className="bg-zinc-950/94 border border-stone-200/30 p-2 flex flex-col gap-1.5 w-[min(78vw,300px)] font-mono-tech text-[9px]">
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-stone-200/15">
              <span className="text-[10px] font-bold tracking-[0.14em] text-stone-200">
                TOUCH FLIGHT DECK &amp; SYSTEMS
              </span>
              <button
                type="button"
                onClick={() => setOpenDrawer('none')}
                aria-label="Close Systems Drawer"
                className="min-w-[32px] min-h-[32px] px-1.5 border border-stone-200/20 bg-zinc-900 text-stone-300 text-[10px] font-bold"
              >
                ✕
              </button>
            </div>

            {/* Control Mode & Touch Ergonomics Row */}
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => {
                  haptic(12);
                  onToggleControlMode();
                }}
                className={`min-h-[40px] px-1.5 border font-bold flex items-center justify-center gap-1 ${
                  hud.controlMode === 'pro'
                    ? 'bg-amber-500/30 border-amber-300 text-amber-100'
                    : 'bg-zinc-900 border-stone-200/20 text-stone-200'
                }`}
              >
                <Navigation className="w-3 h-3" />
                <span>{hud.controlMode === 'pro' ? 'PRO 360°' : 'ASSIST'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  haptic(10);
                  setStickMode((m) => (m === 'floating' ? 'fixed' : 'floating'));
                }}
                className="min-h-[40px] px-1.5 border border-stone-200/20 bg-zinc-900 text-stone-100 font-bold"
              >
                {stickMode === 'floating' ? 'FLOAT STK' : 'FIXED STK'}
              </button>
              <button
                type="button"
                onClick={toggleGyro}
                className={`min-h-[40px] px-1.5 border font-bold flex items-center justify-center gap-1 ${
                  gyroOn
                    ? 'bg-emerald-500/30 border-emerald-400 text-emerald-100'
                    : 'bg-zinc-900 border-stone-200/20 text-stone-200'
                }`}
              >
                <Compass className="w-3 h-3" />
                <span>{gyroOn ? 'GYRO ON' : 'GYRO'}</span>
              </button>
            </div>

            {/* Airframe & Avionics Switches */}
            <div className="grid grid-cols-4 gap-1">
              <button
                type="button"
                onClick={() => {
                  haptic(10);
                  onAction('flaps');
                }}
                className={`min-h-[38px] px-1 border font-bold ${
                  hud.flaps !== 'up'
                    ? 'bg-amber-400/30 border-amber-300 text-amber-100'
                    : 'bg-zinc-900 border-stone-200/20 text-stone-200'
                }`}
              >
                FLP:{FLAP_SHORT[hud.flaps]}
              </button>
              <button
                type="button"
                onClick={() => {
                  haptic(10);
                  onAction('brake');
                }}
                className={`min-h-[38px] px-1 border font-bold ${
                  hud.airbrakeOn
                    ? 'bg-amber-500/35 border-amber-300 text-amber-100'
                    : 'bg-zinc-900 border-stone-200/20 text-stone-200'
                }`}
              >
                BRK
              </button>
              <button
                type="button"
                onClick={() => {
                  haptic(10);
                  onAction('gear');
                }}
                className={`min-h-[38px] px-1 border font-bold ${
                  hud.gearDown
                    ? 'bg-emerald-500/30 border-emerald-400 text-emerald-100'
                    : 'bg-zinc-900 border-stone-200/20 text-stone-200'
                }`}
              >
                GEAR
              </button>
              <button
                type="button"
                onClick={() => {
                  haptic(10);
                  onAction('sas');
                }}
                className={`min-h-[38px] px-1 border font-bold ${
                  hud.sasEnabled
                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                    : 'bg-rose-500/35 border-rose-400 text-rose-100'
                }`}
              >
                SAS
              </button>
              <button
                type="button"
                onClick={() => {
                  haptic(10);
                  onAction('althold');
                }}
                className={`min-h-[38px] px-1 border font-bold ${
                  hud.altHoldEnabled
                    ? 'bg-emerald-500/30 border-emerald-300 text-emerald-100'
                    : 'bg-zinc-900 border-stone-200/20 text-stone-200'
                }`}
              >
                ALT
              </button>
              <button
                type="button"
                onClick={() => {
                  haptic(10);
                  onAction('arm');
                }}
                className={`min-h-[38px] px-1 border font-bold ${
                  hud.chairFly.masterArm
                    ? 'bg-amber-500/30 border-amber-300 text-amber-100'
                    : 'bg-rose-950/85 border-rose-400 text-rose-200'
                }`}
              >
                {hud.chairFly.masterArm ? 'ARM' : 'SAFE'}
              </button>
              <button
                type="button"
                onClick={() => {
                  haptic(10);
                  onAction('radar');
                }}
                className={`col-span-2 min-h-[38px] px-1 border font-bold ${
                  hud.chairFly.radarMode !== 'OFF'
                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                    : 'bg-zinc-900 border-stone-200/20 text-stone-400'
                }`}
              >
                RDR:{hud.chairFly.radarMode}
              </button>
            </div>
          </div>
        )}

        {/* Responsive Bottom Control Bar: 2 compact rows on <640px Portrait, single crisp row on Landscape/Desktop */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-1.5">
          {/* Proportional Continuous Rudder Bar (Slide Left/Right for Yaw & J-Turns) */}
          <div
            ref={rudderRef}
            onPointerDown={handleRudderDown}
            onPointerMove={handleRudderMove}
            onPointerUp={handleRudderUp}
            onPointerCancel={handleRudderUp}
            data-testid="touch-rudder-bar"
            aria-label="Proportional Rudder Slider"
            className={`relative w-[142px] sm:w-[116px] h-[40px] sm:h-[44px] bg-zinc-950/86 border touch-none flex items-center justify-between px-2 font-mono-tech text-[9px] font-bold ${
              rudderActive ? 'border-amber-300 text-amber-200' : 'border-stone-200/25 text-stone-300'
            }`}
          >
            <span>◄</span>
            <span className="text-[8px] tracking-widest opacity-80">YAW</span>
            <span>►</span>
            <div className="absolute left-1/2 top-1.5 bottom-1.5 w-px bg-stone-200/25 pointer-events-none" />
            <div
              ref={rudderKnobRef}
              className={`absolute top-1.5 bottom-1.5 w-3 -translate-x-1/2 pointer-events-none ${
                rudderActive ? 'bg-amber-300' : 'bg-stone-200/70'
              }`}
              style={{ left: '50%' }}
            />
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5">
            {/* Direct-Stick PSM / COBRA Override Button (Tap Toggle OR Hold while Pulling Stick!) */}
            <button
              type="button"
              data-testid="touch-psm-button"
              onClick={() => {
                haptic(18);
                onTogglePsm();
              }}
              onPointerDown={() => {
                setPsmHold(true);
                onControlChange({ psmHold: true });
              }}
              onPointerUp={() => {
                setPsmHold(false);
                onControlChange({ psmHold: false });
              }}
              onPointerCancel={() => {
                setPsmHold(false);
                onControlChange({ psmHold: false });
              }}
              aria-label="Toggle Direct-Stick PSM Cobra Mode"
              className={`min-h-[44px] px-1.5 sm:px-2.5 border font-mono-tech text-[9px] sm:text-[10px] font-bold tracking-wider flex flex-col items-center justify-center leading-tight active:scale-95 transition-transform whitespace-nowrap ${
                psmActive
                  ? 'bg-rose-600/75 border-rose-300 text-white'
                  : 'bg-zinc-950/90 border-rose-400/55 text-rose-200'
              }`}
            >
              <span>{psmActive ? `COBRA α${Math.round(hud.aoaDeg)}°` : 'PSM'}</span>
              <span className="text-[7px] opacity-85">
                {psmActive ? 'UNLOCKED' : 'COBRA'}
              </span>
            </button>

            {/* 1-Tap Stunts / Tricks Drawer Trigger */}
            <button
              type="button"
              data-testid="touch-tricks-button"
              onClick={() => {
                haptic(12);
                setOpenDrawer((prev) => (prev === 'tricks' ? 'none' : 'tricks'));
              }}
              aria-expanded={openDrawer === 'tricks'}
              aria-label="Open Aerobatic Tricks"
              className={`min-h-[44px] px-1.5 sm:px-2.5 border font-mono-tech text-[9px] sm:text-[10px] font-bold tracking-wider flex items-center gap-1 active:scale-95 whitespace-nowrap ${
                openDrawer === 'tricks' || hud.activeManeuver
                  ? 'bg-amber-500/40 border-amber-300 text-amber-50'
                  : 'bg-zinc-950/90 border-amber-400/50 text-amber-200'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>TRICKS</span>
            </button>

            {/* Systems & Stick Settings Drawer Trigger */}
            <button
              type="button"
              data-testid="touch-sys-button"
              onClick={() => {
                haptic(10);
                setOpenDrawer((prev) => (prev === 'sys' ? 'none' : 'sys'));
              }}
              aria-expanded={openDrawer === 'sys'}
              aria-label="Open Touch Flight Deck Settings"
              className={`min-h-[44px] px-1.5 sm:px-2 border font-mono-tech text-[10px] font-bold tracking-wider flex items-center gap-0.5 active:scale-95 whitespace-nowrap ${
                openDrawer === 'sys'
                  ? 'bg-amber-400/30 border-amber-300 text-amber-100'
                  : 'bg-zinc-950/88 border-stone-200/25 text-stone-200'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {openDrawer === 'sys' ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
            </button>
          </div>
        </div>
      </div>

      {/* 4. Ergonomic Right-Thumb Combat & Follow-Track Cluster */}
      <div className="fixed right-2 bottom-3 pointer-events-auto flex flex-col items-end gap-1.5 sm:gap-2 z-30">
        {/* Upper Tactical Row: FOLLOW-TRACK, TGT, ZOOM, WPN */}
        <div className="flex flex-wrap sm:flex-nowrap justify-end items-center gap-1 sm:gap-1.5 max-w-[162px] sm:max-w-none">
          <button
            type="button"
            data-testid="touch-follow-button"
            onClick={() => {
              haptic(16);
              onCycleFollowTrack();
            }}
            aria-label="Cycle Follow-Track Aircraft Mode"
            className={`min-h-[44px] px-2.5 border flex items-center gap-1.5 font-mono-tech text-[10px] font-bold tracking-wider active:scale-95 transition-transform whitespace-nowrap ${
              followMode === 'pursuit'
                ? 'bg-emerald-500/40 border-emerald-300 text-emerald-50'
                : followMode === 'padlock'
                  ? 'bg-amber-500/40 border-amber-300 text-amber-50'
                  : 'bg-zinc-950/90 border-emerald-400/50 text-emerald-200'
            }`}
          >
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <div className="flex flex-col items-start leading-tight">
              <span>
                {followMode === 'pursuit'
                  ? 'FOLLOW ON'
                  : followMode === 'padlock'
                    ? 'PADLOCK'
                    : 'FOLLOW'}
              </span>
              <span className="text-[7px] opacity-80">
                {followMode === 'pursuit'
                  ? hud.followTrackTargetName ?? 'TRACKING'
                  : followMode === 'padlock'
                    ? 'CAM LOCK'
                    : 'AUTO-TRACK'}
              </span>
            </div>
          </button>

          {followMode !== 'off' && (
            <button
              type="button"
              onClick={() => {
                haptic(10);
                onSetFollowTrack('off');
              }}
              aria-label="Break Off Follow-Track"
              className="min-h-[44px] min-w-[44px] px-2 border border-rose-400/60 bg-rose-950/80 text-rose-100 font-mono-tech text-[9px] font-bold active:scale-95"
            >
              OFF
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              haptic(12);
              onCycleTarget();
            }}
            aria-label="Cycle Target Aircraft"
            className="w-11 h-11 rounded-full border border-emerald-300/65 bg-zinc-950/88 text-emerald-200 flex flex-col items-center justify-center font-mono-tech text-[8px] font-bold active:scale-95"
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>TGT</span>
          </button>

          <button
            type="button"
            onClick={() => {
              haptic(10);
              onToggleZoom();
            }}
            aria-label="Toggle Optics Zoom"
            className={`w-11 h-11 rounded-full border flex flex-col items-center justify-center font-mono-tech text-[8px] font-bold active:scale-95 ${
              hud.isZoomed
                ? 'bg-amber-500/40 border-amber-300 text-amber-100'
                : 'bg-zinc-950/88 border-stone-200/25 text-stone-200'
            }`}
          >
            <ZoomIn className="w-3.5 h-3.5" />
            <span>ZOOM</span>
          </button>

          <button
            type="button"
            onClick={() => {
              haptic(12);
              onAction('weapon');
            }}
            aria-label="Switch Active Missile"
            className="w-11 h-11 rounded-full border border-amber-300/65 bg-zinc-950/88 text-amber-200 flex flex-col items-center justify-center font-mono-tech text-[8px] font-bold active:scale-95"
          >
            <Radio className="w-3.5 h-3.5" />
            <span>
              {(() => {
                const sp = getAircraftSpec(hud.activeAircraftId);
                return (hud.weaponMode === 'r77' ? sp.bvrMissileLabel : sp.irMissileLabel).split(' ')[0];
              })()}
            </span>
          </button>
        </div>

        {/* Lower Primary Combat Triggers: FLR/CHF + MSL + 30MM GUN */}
        <div className="flex items-end gap-1 sm:gap-2">
          {/* Split Countermeasures Stack */}
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => {
                haptic(16);
                onAction('flare');
              }}
              aria-label="Deploy IR Flares"
              className={`min-w-[44px] sm:min-w-[52px] min-h-[32px] sm:min-h-[34px] px-1 sm:px-1.5 border flex items-center justify-center gap-1 font-mono-tech text-[9px] font-bold active:scale-95 ${
                hud.incomingMissile
                  ? 'bg-rose-600/85 border-rose-300 text-white'
                  : 'bg-zinc-950/88 border-amber-300/50 text-amber-200'
              }`}
            >
              <Shield className="w-3 h-3" />
              <span className="tabular-nums">F {hud.flares}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                haptic(16);
                onAction('chaff');
              }}
              aria-label="Deploy Radar Chaff"
              className="min-w-[44px] sm:min-w-[52px] min-h-[32px] sm:min-h-[34px] px-1 sm:px-1.5 border border-stone-200/35 bg-zinc-950/88 text-stone-200 flex items-center justify-center gap-1 font-mono-tech text-[9px] font-bold active:scale-95"
            >
              <span className="tabular-nums">C {hud.chaff}</span>
            </button>
          </div>

          {/* Active Missile Launch Trigger with Live Seeker Lock Ring */}
          <button
            type="button"
            onClick={() => {
              haptic(26);
              onAction('missile');
            }}
            aria-label="Launch Selected Missile"
            className={`relative w-[50px] h-[50px] sm:w-[56px] sm:h-[56px] rounded-full border-2 flex flex-col items-center justify-center font-mono-tech text-[9px] font-bold active:scale-95 ${
              lockReady
                ? 'bg-rose-600/80 border-rose-300 text-white'
                : 'bg-zinc-950/88 border-amber-300/75 text-amber-200'
            }`}
          >
            {hud.seekerLockProgress > 0.05 && (
              <svg className="absolute -inset-1 w-[54px] h-[54px] sm:w-[60px] sm:h-[60px] -rotate-90 pointer-events-none" viewBox="0 0 60 60">
                <circle
                  cx="30"
                  cy="30"
                  r="27"
                  fill="none"
                  stroke={hud.seekerLockProgress > 0.85 ? '#f43f5e' : '#f5b841'}
                  strokeWidth="3.2"
                  strokeDasharray={`${hud.seekerLockProgress * 169.6} 170`}
                />
              </svg>
            )}
            <Flame className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span className="tabular-nums text-[8px]">
              {(() => {
                const sp = getAircraftSpec(hud.activeAircraftId);
                const tag = (hud.weaponMode === 'r77' ? sp.bvrMissileLabel : sp.irMissileLabel)
                  .split(' ')[0]
                  .replace('-', '');
                return `${tag} ${activeMslCount}`;
              })()}
            </span>
          </button>

          {/* Primary Cannon Hold-to-Fire Trigger */}
          <button
            type="button"
            aria-label="Fire Primary Cannon"
            onPointerDown={(e) => {
              e.stopPropagation();
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              setFiring(true);
              haptic(14);
              onControlChange({ firingCannon: true });
            }}
            onPointerUp={() => {
              setFiring(false);
              onControlChange({ firingCannon: false });
            }}
            onPointerCancel={() => {
              setFiring(false);
              onControlChange({ firingCannon: false });
            }}
            className={`w-[58px] h-[58px] sm:w-[64px] sm:h-[64px] rounded-full border-2 flex flex-col items-center justify-center font-display text-[10px] sm:text-[11px] font-bold tracking-wider transition-transform touch-none ${
              firing
                ? 'bg-amber-400 border-amber-100 text-zinc-950 scale-95'
                : 'bg-amber-500/35 border-amber-300/90 text-amber-50'
            }`}
          >
            <span>{getAircraftSpec(hud.activeAircraftId).gunShortLabel}</span>
            <span className="font-mono-tech text-[9px] tabular-nums opacity-95">{hud.cannonAmmo}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
