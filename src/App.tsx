import { useCallback, useEffect, useRef, useState } from 'react';
import { TacticalSimulatorEngine } from './sim/simulatorEngine';
import { FlightHud, type SimAction } from './components/FlightHud';
import { GameOverlays } from './components/GameOverlays';
import { MobileControls } from './components/MobileControls';
import { WorldMapOverlay } from './components/WorldMapOverlay';
import { AircraftHangarModal } from './components/AircraftHangarModal';
import { SQUADRON_PRESETS } from './sim/aircraftCatalog';
import type { AudioMixSettings } from './sim/audioMath';
import type { AudioStudioMode, AudioStudioState } from './sim/audioEngine';
import type { FollowTrackMode } from './sim/flightControlAssist';
import type {
  AerobaticManeuverId,
  AircraftId,
  AtmospherePreset,
  ChairFlySystems,
  GameMode,
  HudSnapshot,
  MobileControlState,
  QualityTier,
  SquadronOrder,
  StartMode,
} from './sim/types';

function detectMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  return coarse || window.innerWidth < 900;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TacticalSimulatorEngine | null>(null);
  const webcamCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const modalWebcamCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [audioStudio, setAudioStudio] = useState<AudioStudioState | null>(null);
  const [isMobile, setIsMobile] = useState<boolean>(detectMobileViewport);
  const [touchOverride, setTouchOverride] = useState<boolean | null>(null);
  const [worldMapOpen, setWorldMapOpen] = useState<boolean>(false);
  const [hangarOpen, setHangarOpen] = useState<boolean>(false);
  const [pipHidden, setPipHidden] = useState<boolean>(false);
  const [cameras, setCameras] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [calCountdown, setCalCountdown] = useState<number | null>(null);
  const [squadronRoster, setSquadronRoster] = useState<AircraftId[]>([...SQUADRON_PRESETS[0].roster]);

  const touchDeckActive = touchOverride ?? isMobile;

  useEffect(() => {
    const onResize = () => setIsMobile(detectMobileViewport());
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        setTouchOverride((prev) => (prev === null ? true : prev));
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new TacticalSimulatorEngine(container, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    engine.setTouchControlsActive(detectMobileViewport());
    const unsubAudio = engine.subscribeAudioStudio((st) => {
      setAudioStudio(st);
    });

    return () => {
      unsubAudio();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setTouchControlsActive(touchDeckActive);
  }, [touchDeckActive]);

  // Keyboard shortcuts: [N] World Map · Hold [Y] Push-to-Talk Gemini 3.8 Live WSO Backseater
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'KeyN' && hud?.phase === 'playing' && !hangarOpen) {
        e.preventDefault();
        setWorldMapOpen((prev) => !prev);
      } else if (e.code === 'Escape' && hangarOpen) {
        e.preventDefault();
        setHangarOpen(false);
      } else if (e.code === 'Escape' && worldMapOpen) {
        setWorldMapOpen(false);
      } else if (e.code === 'KeyY' && hud?.phase === 'playing' && !hangarOpen) {
        e.preventDefault();
        void engineRef.current?.startWsoPtt();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyY') {
        engineRef.current?.stopWsoPtt();
      }
    };
    const onBlur = () => {
      engineRef.current?.stopWsoPtt();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [hud?.phase, worldMapOpen, hangarOpen]);

  // Auto-close world map if player leaves active flight
  useEffect(() => {
    if (hud?.phase !== 'playing' && worldMapOpen) {
      setWorldMapOpen(false);
    }
  }, [hud?.phase, worldMapOpen]);

  // Live 21-joint MediaPipe Hand Skeleton Renderer (drives BOTH the bottom-left PIP & the big Camera Setup Modal preview!)
  useEffect(() => {
    const showPip = Boolean(hud?.webcamActive && !pipHidden);
    const showModalPreview = Boolean(hud?.handCalibrationOpen);
    if (!showPip && !showModalPreview) return;

    const BONES: ReadonlyArray<[number, number]> = [
      [0, 1], [1, 2], [2, 3], [3, 4],
      [0, 5], [5, 6], [6, 7], [7, 8],
      [0, 9], [9, 10], [10, 11], [11, 12],
      [0, 13], [13, 14], [14, 15], [15, 16],
      [0, 17], [17, 18], [18, 19], [19, 20],
      [5, 9], [9, 13], [13, 17],
    ];

    const renderToCanvas = (canvas: HTMLCanvasElement | null, video: HTMLVideoElement | null, sample: ReturnType<TacticalSimulatorEngine['getHandTrackerSample']> | undefined, large: boolean) => {
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      if (video && video.readyState >= 2) {
        ctx.save();
        ctx.scale(-1, 1);
        ctx.drawImage(video, -w, 0, w, h);
        ctx.restore();
        ctx.fillStyle = 'rgba(8, 12, 16, 0.22)';
        ctx.fillRect(0, 0, w, h);
      } else {
        ctx.fillStyle = '#090e14';
        ctx.fillRect(0, 0, w, h);
        if (large) {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
          ctx.font = '600 12px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('CAMERA PREVIEW STANDBY', w / 2, h / 2 - 6);
          ctx.fillStyle = 'rgba(52, 245, 149, 0.72)';
          ctx.font = '500 10px monospace';
          ctx.fillText('CLICK "ALLOW CAMERA" BELOW TO ACTIVATE HANDS', w / 2, h / 2 + 14);
        }
      }

      // Center HOTAS zone divider (Left Throttle | Right Stick)
      ctx.strokeStyle = 'rgba(245, 184, 65, 0.45)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, h);
      ctx.stroke();
      ctx.setLineDash([]);

      if (large) {
        ctx.fillStyle = 'rgba(251, 191, 36, 0.75)';
        ctx.font = '700 10px monospace';
        ctx.textAlign = 'left';
        ctx.fillText('LEFT · THROTTLE ZONE', 8, 16);
        ctx.fillStyle = 'rgba(52, 211, 153, 0.85)';
        ctx.textAlign = 'right';
        ctx.fillText('RIGHT · STICK ZONE', w - 8, 16);
      }

      const drawSkeleton = (
        lm: ReadonlyArray<{ x: number; y: number }> | null,
        color: string,
        pinching: boolean,
      ) => {
        if (!lm || lm.length < 21) return;
        ctx.strokeStyle = color;
        ctx.lineWidth = large ? 2.2 : 1.6;
        ctx.beginPath();
        for (const [a, b] of BONES) {
          ctx.moveTo(lm[a].x * w, lm[a].y * h);
          ctx.lineTo(lm[b].x * w, lm[b].y * h);
        }
        ctx.stroke();
        ctx.fillStyle = pinching ? '#fbbf24' : '#ecfdf5';
        for (let i = 0; i < 21; i++) {
          const r = i === 4 || i === 8 ? (large ? 3.8 : 2.6) : (large ? 2.2 : 1.5);
          ctx.beginPath();
          ctx.arc(lm[i].x * w, lm[i].y * h, r, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      if (sample) {
        if (sample.left.detected) {
          drawSkeleton(
            sample.left.landmarks21,
            sample.left.mode === 'REACH' ? '#38bdf8' : '#fbbf24',
            sample.left.pinching,
          );
        }
        if (sample.right.detected) {
          drawSkeleton(
            sample.right.landmarks21,
            sample.right.mode === 'REACH' ? '#38bdf8' : '#34d399',
            sample.right.pinching,
          );
        }
      }
    };

    let raf = 0;
    let lastDrawMs = -100;
    const draw = (now: number) => {
      if (now - lastDrawMs >= 40) {
        lastDrawMs = now;
        const video = engineRef.current?.getWebcamVideo() ?? null;
        const sample = engineRef.current?.getHandTrackerSample();
        if (showPip) renderToCanvas(webcamCanvasRef.current, video, sample, false);
        if (showModalPreview) renderToCanvas(modalWebcamCanvasRef.current, video, sample, true);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [hud?.webcamActive, hud?.handCalibrationOpen, pipHidden]);

  // Refresh available camera devices whenever permission is granted or calibration modal opens
  useEffect(() => {
    if (!hud?.handCalibrationOpen && !hud?.webcamActive) return;
    void engineRef.current?.listCameras().then((list) => {
      setCameras(list);
      if (list.length > 0 && !selectedCameraId) {
        setSelectedCameraId(list[0].deviceId);
      }
    });
  }, [hud?.handCalibrationOpen, hud?.webcamActive, selectedCameraId]);

  // 3-second countdown posture calibration timer
  useEffect(() => {
    if (calCountdown === null) return;
    if (calCountdown <= 0) {
      engineRef.current?.calibrateWebcam();
      setCalCountdown(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setCalCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [calCountdown]);

  const handleStartSortie = useCallback((startMode: StartMode) => {
    setWorldMapOpen(false);
    engineRef.current?.startSortie(startMode);
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.setPaused(false);
  }, []);

  const handlePause = useCallback(() => {
    setWorldMapOpen(false);
    engineRef.current?.setPaused(true);
  }, []);

  const handleRestart = useCallback(() => {
    setWorldMapOpen(false);
    engineRef.current?.restartSortie();
  }, []);

  const handleReturnTitle = useCallback(() => {
    setWorldMapOpen(false);
    engineRef.current?.returnToTitle();
  }, []);

  const handleSelectGameMode = useCallback((mode: GameMode) => {
    engineRef.current?.setGameMode(mode);
  }, []);

  const handleSelectWaypoint = useCallback((landmarkId: string | null) => {
    engineRef.current?.setActiveWaypoint(landmarkId);
  }, []);

  const handleFastTravel = useCallback((landmarkId: string) => {
    engineRef.current?.fastTravelToLandmark(landmarkId);
  }, []);

  const handleToggleWorldMap = useCallback(() => {
    setHangarOpen(false);
    setWorldMapOpen((prev) => !prev);
  }, []);

  const handleOpenHangar = useCallback(() => {
    setWorldMapOpen(false);
    setHangarOpen(true);
  }, []);

  const handleSelectAircraft = useCallback((id: AircraftId) => {
    engineRef.current?.selectAircraft(id);
  }, []);

  const handleDeploySquadron = useCallback((roster: AircraftId[], activateSquadronMode: boolean) => {
    setSquadronRoster(roster);
    engineRef.current?.setSquadronRoster(roster, activateSquadronMode);
    if (hud?.phase === 'title') {
      engineRef.current?.startSortie('airborne');
    } else if (hud?.phase === 'paused') {
      engineRef.current?.setPaused(false);
    }
  }, [hud?.phase]);

  const handleSwitchSquadronSlot = useCallback((slot: number) => {
    engineRef.current?.switchSquadronSlot(slot);
  }, []);

  const handleSetSquadronOrder = useCallback((order: SquadronOrder) => {
    engineRef.current?.setSquadronOrder(order);
  }, []);

  const handleSelectAtmosphere = useCallback((preset: AtmospherePreset) => {
    engineRef.current?.setAtmosphere(preset);
  }, []);

  const handleCycleAtmosphere = useCallback(() => {
    engineRef.current?.cycleAtmosphere();
  }, []);

  const handleSelectQuality = useCallback((tier: QualityTier) => {
    engineRef.current?.setQualityTier(tier);
  }, []);

  const handleCycleQuality = useCallback(() => {
    engineRef.current?.cycleQualityTier();
  }, []);

  const handleCycleCamera = useCallback(() => {
    engineRef.current?.cycleCamera();
  }, []);

  const handleCycleTarget = useCallback(() => {
    engineRef.current?.cycleTarget();
  }, []);

  const handleSelectTarget = useCallback((targetId: number, isFriendly = false) => {
    engineRef.current?.selectTargetById(targetId, isFriendly);
  }, []);

  const handleToggleZoom = useCallback(() => {
    engineRef.current?.toggleZoom();
  }, []);

  const handleToggleInvertY = useCallback(() => {
    engineRef.current?.toggleInvertY();
  }, []);

  const handleToggleControlMode = useCallback(() => {
    engineRef.current?.toggleControlMode();
  }, []);

  const handleSetSensitivity = useCallback((value: number) => {
    engineRef.current?.setControlSensitivity(value);
  }, []);

  const handleToggleTargetTrack = useCallback(() => {
    engineRef.current?.cycleFollowTrackMode();
  }, []);

  const handleSetFollowTrack = useCallback((mode: FollowTrackMode) => {
    engineRef.current?.setFollowTrackMode(mode);
  }, []);

  const handleTogglePsm = useCallback(() => {
    engineRef.current?.togglePsmMode();
  }, []);

  const handleToggleTouchDeck = useCallback(() => {
    setTouchOverride((prev) => !(prev ?? isMobile));
  }, [isMobile]);

  const handleAdjustFreeLook = useCallback((dYawRad: number, dPitchRad: number) => {
    engineRef.current?.adjustTouchFreeLook(dYawRad, dPitchRad);
  }, []);

  const handleResetFreeLook = useCallback(() => {
    engineRef.current?.resetTouchFreeLook();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleUpdateAudioMix = useCallback((patch: Partial<AudioMixSettings>) => {
    engineRef.current?.updateAudioMix(patch);
  }, []);

  const handleSetAudioMode = useCallback((mode: AudioStudioMode) => {
    engineRef.current?.setAudioMode(mode);
  }, []);

  const handleGenerateAiVoicePack = useCallback(() => {
    void engineRef.current?.generateAiVoicePack();
  }, []);

  const handleGenerateLyriaScorePack = useCallback(() => {
    void engineRef.current?.generateLyriaScorePack(false);
  }, []);

  const handleStartWsoPtt = useCallback(() => {
    void engineRef.current?.startWsoPtt();
  }, []);

  const handleStopWsoPtt = useCallback(() => {
    engineRef.current?.stopWsoPtt();
  }, []);

  const handleDisconnectWso = useCallback(() => {
    engineRef.current?.disconnectWso();
  }, []);

  const handleToggleWebcam = useCallback(() => {
    void engineRef.current?.toggleWebcam();
  }, []);

  const handleEnableWebcam = useCallback((deviceId?: string) => {
    void engineRef.current?.enableWebcam(deviceId);
  }, []);

  const handleDisableWebcam = useCallback(() => {
    setCalCountdown(null);
    engineRef.current?.disableWebcam();
  }, []);

  const handleLaunchChairFlyHands = useCallback(() => {
    setWorldMapOpen(false);
    // CRITICAL: Trigger getUserMedia() synchronously FIRST while click user activation is fresh!
    void engineRef.current?.enableWebcam();
    engineRef.current?.startSortie('cockpit');
  }, []);

  const handleCalibrateWebcam = useCallback(() => {
    setCalCountdown(null);
    engineRef.current?.calibrateWebcam();
  }, []);

  const handleStartCountdownCalibration = useCallback(() => {
    setCalCountdown(3);
  }, []);

  const handleCloseHandCalibration = useCallback(() => {
    setCalCountdown(null);
    engineRef.current?.setHandCalibrationOpen(false);
  }, []);

  const handleOpenHandCalibration = useCallback(() => {
    engineRef.current?.setHandCalibrationOpen(true);
    void engineRef.current?.preloadHandModel();
  }, []);

  const handleRequestCameraSetup = useCallback(() => {
    // enableWebcam() synchronously invokes getUserMedia() first, then opens the setup panel!
    void engineRef.current?.enableWebcam(selectedCameraId || undefined);
  }, [selectedCameraId]);

  const handleUpdateChairFly = useCallback((patch: Partial<ChairFlySystems>) => {
    engineRef.current?.updateChairFlySystem(patch);
  }, []);

  const handleMobileControl = useCallback((patch: Partial<MobileControlState>) => {
    engineRef.current?.setMobileInput(patch);
  }, []);

  const handleSetThrottleDetent = useCallback((level: number) => {
    engineRef.current?.setThrottleDetent(level);
  }, []);

  const handleAction = useCallback((action: SimAction) => {
    engineRef.current?.triggerAction(action);
  }, []);

  const handleTriggerManeuver = useCallback((id: AerobaticManeuverId) => {
    engineRef.current?.triggerManeuver(id);
  }, []);

  const handleCancelManeuver = useCallback(() => {
    engineRef.current?.cancelManeuver();
  }, []);

  const handleCycleSmoke = useCallback(() => {
    engineRef.current?.cycleSmokeMode();
  }, []);

  const handleTriggerAngelFlares = useCallback(() => {
    engineRef.current?.triggerAngelFlares();
  }, []);

  const handleToggleSlowMo = useCallback(() => {
    engineRef.current?.toggleSlowMo();
  }, []);

  const handleTriggerMachBoost = useCallback(() => {
    engineRef.current?.triggerMachBoost();
  }, []);

  const handleSetFlybyCam = useCallback(() => {
    engineRef.current?.setCameraMode(
      hud?.cameraMode === 'flyby' ? 'chase' : 'flyby',
    );
  }, [hud?.cameraMode]);

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-[#101318]">
      {/* Isolated Full-Bleed WebGL Canvas Container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Live Tactical HUD + Desktop Flight Deck Switchboard */}
      {hud && hud.phase === 'playing' && (
        <FlightHud
          hud={hud}
          audioStudio={audioStudio}
          touchDeckActive={touchDeckActive}
          onToggleTouchDeck={handleToggleTouchDeck}
          onOpenWorldMap={handleToggleWorldMap}
          onCycleAtmosphere={handleCycleAtmosphere}
          onCycleCamera={handleCycleCamera}
          onCycleQuality={handleCycleQuality}
          onCycleTarget={handleCycleTarget}
          onSelectTarget={handleSelectTarget}
          onToggleControlMode={handleToggleControlMode}
          onToggleZoom={handleToggleZoom}
          onToggleTargetTrack={handleToggleTargetTrack}
          onSetFollowTrack={handleSetFollowTrack}
          onTogglePsm={handleTogglePsm}
          onToggleMute={handleToggleMute}
          onStartWsoPtt={handleStartWsoPtt}
          onStopWsoPtt={handleStopWsoPtt}
          onPause={handlePause}
          onToggleWebcam={handleToggleWebcam}
          onCalibrateWebcam={handleCalibrateWebcam}
          onUpdateChairFly={handleUpdateChairFly}
          onAction={handleAction}
          onSetThrottleDetent={handleSetThrottleDetent}
          onTriggerManeuver={handleTriggerManeuver}
          onCancelManeuver={handleCancelManeuver}
          onCycleSmoke={handleCycleSmoke}
          onTriggerAngelFlares={handleTriggerAngelFlares}
          onToggleSlowMo={handleToggleSlowMo}
          onTriggerMachBoost={handleTriggerMachBoost}
          onToggleFlybyCam={handleSetFlybyCam}
          onOpenHangar={handleOpenHangar}
          onSwitchSquadronSlot={handleSwitchSquadronSlot}
          onSetSquadronOrder={handleSetSquadronOrder}
        />
      )}

      {/* Interactive 160 km Satellite Topographic World Navigation Map ([N] or click Compass-Map) */}
      {hud && hud.phase === 'playing' && (
        <WorldMapOverlay
          hud={hud}
          open={worldMapOpen}
          onClose={() => setWorldMapOpen(false)}
          onSelectWaypoint={handleSelectWaypoint}
          onFastTravel={handleFastTravel}
        />
      )}

      {/* Advanced Touchscreen Flight Deck (64px Dual-Curve Stick, Direct-Stick PSM Cobra & Follow-Track) */}
      {hud && hud.phase === 'playing' && touchDeckActive && !worldMapOpen && !hangarOpen && (
        <MobileControls
          hud={hud}
          onControlChange={handleMobileControl}
          onAction={handleAction}
          onSetThrottleDetent={handleSetThrottleDetent}
          onCycleTarget={handleCycleTarget}
          onToggleZoom={handleToggleZoom}
          onCycleFollowTrack={handleToggleTargetTrack}
          onSetFollowTrack={handleSetFollowTrack}
          onTogglePsm={handleTogglePsm}
          onToggleControlMode={handleToggleControlMode}
          onAdjustFreeLook={handleAdjustFreeLook}
          onResetFreeLook={handleResetFreeLook}
          onTriggerManeuver={handleTriggerManeuver}
          onCancelManeuver={handleCancelManeuver}
          onCycleSmoke={handleCycleSmoke}
          onTriggerAngelFlares={handleTriggerAngelFlares}
          onToggleSlowMo={handleToggleSlowMo}
          onTriggerMachBoost={handleTriggerMachBoost}
          onToggleFlybyCam={handleSetFlybyCam}
        />
      )}

      {/* Floating 3D Cockpit Switch Hover Tooltip (Hand Reach or Mouse Hover) */}
      {hud && hud.phase === 'playing' && hud.cameraMode === 'cockpit' && hud.hoveredCockpitControl && (
        <div
          className="fixed z-30 pointer-events-none -translate-x-1/2 -translate-y-[128%] border border-emerald-400/75 bg-zinc-950/92 px-2.5 py-1 shadow-lg"
          style={{
            left: `${hud.hoveredCockpitControl.screenX * 100}%`,
            top: `${hud.hoveredCockpitControl.screenY * 100}%`,
          }}
        >
          <div className="font-mono-tech text-[10px] font-bold tracking-[0.12em] text-stone-100 whitespace-nowrap">
            {hud.hoveredCockpitControl.label}
          </div>
          <div className="flex items-center justify-between gap-2 mt-0.5 font-mono-tech text-[9px] whitespace-nowrap">
            <span className="text-emerald-300 font-semibold">{hud.hoveredCockpitControl.stateText}</span>
            <span className="text-amber-300/90">{hud.hoveredCockpitControl.hintText}</span>
          </div>
        </div>
      )}

      {/* Cockpit Quick-Access "ENABLE HAND CAM" Button when webcam is not yet active */}
      {hud && hud.phase === 'playing' && hud.cameraMode === 'cockpit' && !hud.webcamActive && !hud.handCalibrationOpen && !touchDeckActive && (
        <button
          type="button"
          data-enable-handcam="true"
          onClick={() => handleEnableWebcam()}
          className="fixed bottom-48 left-4 z-30 border border-emerald-400/70 bg-zinc-950/92 hover:bg-emerald-500/20 px-3 py-2 text-left transition"
        >
          <div className="font-mono-tech text-[10px] font-bold tracking-[0.14em] text-emerald-300 uppercase">
            ENABLE HAND CAM · CHAIR-FLY
          </div>
          <div className="font-mono-tech text-[8px] text-stone-300 mt-0.5">
            CLICK TO ALLOW WEBCAM &amp; TRACK 21 HAND JOINTS
          </div>
        </button>
      )}

      {/* 21-Joint Spatial Chair-Fly Webcam Skeleton Micro-Monitor */}
      {hud && hud.phase === 'playing' && hud.webcamActive && !touchDeckActive && (
        pipHidden ? (
          <button
            type="button"
            onClick={() => setPipHidden(false)}
            className="fixed bottom-48 left-4 z-30 border border-emerald-400/55 bg-zinc-950/90 px-2 py-1 font-mono-tech text-[9px] tracking-wider text-emerald-200 hover:bg-zinc-900"
          >
            HAND CAM · {hud.handLatencyMs.toFixed(0)}ms
          </button>
        ) : (
          <div className="fixed bottom-48 left-4 z-30 border border-emerald-400/55 bg-zinc-950/92 p-1.5">
            <canvas ref={webcamCanvasRef} width={176} height={112} className="block border border-stone-700/70" />
            <div className="mt-1 flex items-center justify-between gap-1 font-mono-tech text-[9px] text-stone-200">
              <span className={hud.handLeftMode === 'GRIP_THROTTLE' ? 'text-amber-300' : 'text-sky-300'}>
                L:{hud.handLeftMode === 'GRIP_THROTTLE' ? `THR ${Math.round(hud.handThrottle * 100)}%` : hud.handLeftMode}
              </span>
              <span className={hud.handRightMode === 'GRIP_STICK' ? 'text-emerald-300' : 'text-sky-300'}>
                R:{hud.handRightMode === 'GRIP_STICK' ? 'STICK' : hud.handRightMode}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-1">
              <span className="font-mono-tech text-[8px] text-stone-400 uppercase">
                {hud.handBackend} · {hud.handLatencyMs.toFixed(1)}ms
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleOpenHandCalibration}
                  className="px-1.5 py-0.5 border border-emerald-400/50 bg-emerald-500/15 hover:bg-emerald-500/30 font-mono-tech text-[8px] text-emerald-200"
                >
                  SETUP [K]
                </button>
                <button
                  type="button"
                  onClick={() => setPipHidden(true)}
                  className="px-1.5 py-0.5 border border-stone-600/70 bg-zinc-900 hover:bg-zinc-800 font-mono-tech text-[8px] text-stone-300"
                >
                  HIDE
                </button>
              </div>
            </div>
          </div>
        )
      )}

      {/* Interactive Hand Detection Setup & Camera Permission Modal (works from Title Screen, Pause Menu & Cockpit!) */}
      {hud && hud.handCalibrationOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-zinc-950/84 p-3">
          <div className="w-full max-w-[500px] max-h-[94dvh] overflow-y-auto border border-emerald-400/65 bg-zinc-950 p-4 text-stone-100">
            <div className="flex items-center justify-between gap-2">
              <div className="font-mono-tech text-[10px] tracking-[0.16em] text-emerald-300 uppercase whitespace-nowrap">
                SET UP HAND DETECTION · 21-JOINT CAMERA SETUP
              </div>
              <span className={`font-mono-tech text-[9px] px-1.5 py-0.5 border uppercase ${
                hud.webcamActive
                  ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                  : hud.cameraPermission === 'requesting'
                    ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                    : hud.cameraPermission === 'denied' || hud.cameraPermission === 'unavailable'
                      ? 'border-red-400/60 bg-red-500/15 text-red-200'
                      : 'border-stone-600 bg-zinc-900 text-stone-300'
              }`}>
                {hud.webcamActive ? 'CAMERA LIVE' : hud.cameraPermission.toUpperCase()}
              </span>
            </div>

            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-stone-50">
              {hud.webcamActive ? 'TEST HANDS & CALIBRATE HOTAS' : 'ALLOW CAMERA FOR HAND DETECTION'}
            </h2>

            {/* 3-Step Guided Setup Indicator */}
            <div className="mt-2 grid grid-cols-3 gap-1.5 font-mono-tech text-[9px] uppercase">
              <div className={`px-2 py-1 border ${hud.webcamActive ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200' : 'border-amber-400/70 bg-amber-500/15 text-amber-200'}`}>
                1. CAMERA {hud.webcamActive ? 'OK' : 'ALLOW'}
              </div>
              <div className={`px-2 py-1 border ${hud.handLeftMode !== 'IDLE' || hud.handRightMode !== 'IDLE' ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200' : 'border-stone-700 bg-zinc-900 text-stone-400'}`}>
                2. DETECT HANDS
              </div>
              <div className={`px-2 py-1 border ${hud.handCalibrated ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200' : 'border-stone-700 bg-zinc-900 text-stone-400'}`}>
                3. CALIBRATE
              </div>
            </div>

            {/* Live Mirrored Webcam + 21-Joint Skeleton Preview */}
            <div className="mt-2 relative border border-stone-700/80 bg-zinc-900 overflow-hidden">
              <canvas
                ref={modalWebcamCanvasRef}
                width={460}
                height={164}
                className="block w-full h-[164px]"
              />
              {calCountdown !== null && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950/55">
                  <div className="font-mono-tech text-[11px] tracking-[0.2em] text-emerald-300 uppercase">
                    HOLD SEATED HOTAS POSTURE
                  </div>
                  <div className="font-display text-6xl font-bold text-amber-300 mt-1">
                    {calCountdown}
                  </div>
                </div>
              )}
            </div>

            {/* Camera Error / Permission Recovery Box + Embedded Preview Escape Hatch */}
            {!hud.webcamActive && (() => {
              const camEnv = engineRef.current?.getCameraEnvironment();
              const isEmbedded = Boolean(camEnv?.inIframe);
              const showFullTabAction = isEmbedded || hud.cameraPermission === 'denied' || hud.cameraPermission === 'unavailable';
              if (!hud.cameraError && !isEmbedded) return null;
              return (
                <div className={`mt-2.5 border p-2.5 text-[11px] leading-snug ${
                  hud.cameraError
                    ? 'border-red-400/60 bg-red-950/45 text-red-100'
                    : 'border-amber-400/55 bg-amber-950/35 text-amber-100'
                }`}>
                  <div>
                    {hud.cameraError ??
                      'Running inside an embedded preview frame. If your browser does not show a camera permission popup when you click "Allow Camera", open the simulator in a full browser tab.'}
                  </div>
                  {camEnv?.lastErrorCode && (
                    <div className="mt-1 font-mono-tech text-[9px] text-stone-300/85">
                      BROWSER: {camEnv.lastErrorCode}
                      {camEnv.inIframe ? ' · EMBEDDED FRAME' : ''}
                      {camEnv.browserPermission !== 'unsupported' ? ` · PERM:${camEnv.browserPermission.toUpperCase()}` : ''}
                    </div>
                  )}
                  {showFullTabAction && typeof window !== 'undefined' && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <a
                        href={window.location.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-open-full-tab="true"
                        className="inline-flex items-center justify-center px-2.5 py-1 bg-amber-400 hover:bg-amber-300 text-zinc-950 font-display text-[10px] font-bold tracking-[0.1em] uppercase"
                      >
                        Open Full Tab To Allow Camera ↗
                      </a>
                      <span className="font-mono-tech text-[9px] text-stone-300">
                        Opens standalone HTTPS tab where browser always prompts
                      </span>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Camera Device Selector when multiple webcams are available */}
            {cameras.length > 1 && (
              <div className="mt-2.5 flex items-center gap-2">
                <label className="font-mono-tech text-[9px] text-stone-400 uppercase whitespace-nowrap">
                  CAMERA
                </label>
                <select
                  value={selectedCameraId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedCameraId(nextId);
                    handleEnableWebcam(nextId);
                  }}
                  className="flex-1 bg-zinc-900 border border-stone-700 px-2 py-1 font-mono-tech text-[10px] text-stone-100"
                >
                  {cameras.map((cam) => (
                    <option key={cam.deviceId} value={cam.deviceId}>
                      {cam.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <p className="mt-2.5 text-[11px] text-stone-300 leading-relaxed">
              Close fists to grip left throttle &amp; right stick. Open your palm to reach any of the 43 cockpit switches,
              and pinch thumb + index finger to flip toggles or pull the crimson Master Arm guard.
            </p>

            <div className="mt-3 grid grid-cols-2 gap-2 font-mono-tech text-[10px]">
              <div className={`border p-2 ${hud.handLeftMode !== 'IDLE' ? 'border-amber-400/70 bg-amber-500/10 text-amber-100' : 'border-stone-700 bg-zinc-900/80 text-stone-400'}`}>
                <div className="text-[9px] text-stone-400">LEFT HAND · THROTTLE</div>
                <div className="mt-0.5 font-bold">{hud.handLeftMode !== 'IDLE' ? hud.handLeftMode : 'SHOW LEFT HAND'}</div>
              </div>
              <div className={`border p-2 ${hud.handRightMode !== 'IDLE' ? 'border-emerald-400/70 bg-emerald-500/10 text-emerald-100' : 'border-stone-700 bg-zinc-900/80 text-stone-400'}`}>
                <div className="text-[9px] text-stone-400">RIGHT HAND · STICK</div>
                <div className="mt-0.5 font-bold">{hud.handRightMode !== 'IDLE' ? hud.handRightMode : 'SHOW RIGHT HAND'}</div>
              </div>
            </div>

            <div className="mt-2 font-mono-tech text-[9px] text-stone-400 flex items-center justify-between">
              <span>ENGINE: {hud.webcamStatus}</span>
              <span>{hud.handBackend.toUpperCase()} · {hud.handLatencyMs.toFixed(1)} ms</span>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              {!hud.webcamActive ? (
                <button
                  type="button"
                  data-allow-camera="true"
                  onClick={() => handleEnableWebcam(selectedCameraId || undefined)}
                  className="flex-1 min-h-[42px] px-3 py-2 bg-emerald-400 hover:bg-emerald-300 text-zinc-950 font-display text-xs font-bold tracking-[0.12em] uppercase"
                >
                  {hud.cameraPermission === 'requesting'
                    ? 'Waiting For Browser Permission...'
                    : hud.cameraPermission === 'denied'
                      ? 'Retry Camera Permission'
                      : 'Allow Camera & Start Tracking'}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleStartCountdownCalibration}
                    className="flex-1 min-h-[40px] px-3 py-2 bg-emerald-400 hover:bg-emerald-300 text-zinc-950 font-display text-xs font-bold tracking-[0.1em] uppercase"
                  >
                    {calCountdown !== null ? `Calibrating (${calCountdown}s)...` : '3s Auto-Calibrate [K]'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCalibrateWebcam}
                    className="min-h-[40px] px-3 py-2 border border-emerald-400/60 bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-100 font-display text-xs font-semibold tracking-[0.08em] uppercase"
                  >
                    Zero Now &amp; Fly
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  handleCloseHandCalibration();
                  handleStartSortie('coldstart');
                }}
                className="min-h-[40px] px-3 py-2 border border-amber-400/60 bg-zinc-900 hover:bg-zinc-800 text-amber-200 font-display text-xs font-semibold tracking-[0.08em] uppercase"
              >
                Cold &amp; Dark
              </button>

              <div className="w-full flex items-center gap-2">
                {hud.phase === 'title' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        handleCloseHandCalibration();
                        handleStartSortie('cockpit');
                      }}
                      className="flex-1 min-h-[36px] px-3 py-1.5 border border-emerald-400/60 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 font-display text-xs font-bold tracking-[0.1em] uppercase"
                    >
                      {hud.webcamActive ? 'Fly Cockpit With Hands' : 'Enter Cockpit (Mouse / Hands)'}
                    </button>
                    <button
                      type="button"
                      onClick={handleCloseHandCalibration}
                      className="min-h-[36px] px-3 py-1.5 border border-stone-700 bg-zinc-900/80 hover:bg-zinc-800 text-stone-300 font-mono-tech text-[10px] tracking-[0.1em] uppercase"
                    >
                      Close
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleCloseHandCalibration}
                    className="flex-1 min-h-[34px] px-3 py-1.5 border border-stone-700 bg-zinc-900/80 hover:bg-zinc-800 text-stone-300 font-mono-tech text-[10px] tracking-[0.1em] uppercase"
                  >
                    {hud.webcamActive ? 'Close & Fly With Hands' : 'Continue With Clickable Mouse Cockpit'}
                  </button>
                )}
                {hud.webcamActive && (
                  <button
                    type="button"
                    onClick={handleDisableWebcam}
                    className="min-h-[34px] px-3 py-1.5 border border-red-400/45 bg-zinc-900 hover:bg-red-950/60 text-red-300 font-mono-tech text-[10px] uppercase"
                  >
                    Cam Off
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Title, Pause & Post-Sortie Overlays */}
      {hud && (
        <GameOverlays
          hud={hud}
          audioStudio={audioStudio}
          onStartSortie={handleStartSortie}
          onResume={handleResume}
          onRestart={handleRestart}
          onReturnTitle={handleReturnTitle}
          onSelectGameMode={handleSelectGameMode}
          onSelectAtmosphere={handleSelectAtmosphere}
          onSelectQuality={handleSelectQuality}
          onToggleControlMode={handleToggleControlMode}
          onSetSensitivity={handleSetSensitivity}
          onToggleInvertY={handleToggleInvertY}
          onToggleMute={handleToggleMute}
          onUpdateAudioMix={handleUpdateAudioMix}
          onSetAudioMode={handleSetAudioMode}
          onGenerateAiVoicePack={handleGenerateAiVoicePack}
          onGenerateLyriaScorePack={handleGenerateLyriaScorePack}
          onDisconnectWso={handleDisconnectWso}
          onToggleWebcam={handleToggleWebcam}
          onLaunchChairFlyHands={handleLaunchChairFlyHands}
          onOpenHandSetup={handleOpenHandCalibration}
          onRequestCameraSetup={handleRequestCameraSetup}
          onOpenHangar={handleOpenHangar}
        />
      )}

      {/* 10-Aircraft Tactical Hangar & 6-Ship Squadron Builder */}
      {hud && (
        <AircraftHangarModal
          open={hangarOpen}
          hud={hud}
          currentRoster={squadronRoster}
          onClose={() => setHangarOpen(false)}
          onSelectAircraft={handleSelectAircraft}
          onDeploySquadron={handleDeploySquadron}
        />
      )}
    </div>
  );
}
