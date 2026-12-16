import {
  DEFAULT_AUDIO_MIX,
  VoiceCalloutScheduler,
  computeAdaptiveMusicWeights,
  computeAeroAcousticsEnvelope,
  computeDistanceAttenuation,
  computeDopplerRatio,
  computeExhaustAspectDirectivity,
  computeSoundPropagationDelaySec,
  sanitizeAudioMix,
  type AudioMixSettings,
  type VoiceCalloutId,
} from './audioMath';
import {
  fetchAudioCapabilities,
  loadAllCachedAudio,
  requestLyriaCombatStem,
  requestTacticalTts,
  saveCachedAudio,
  type AudioServerCapabilities,
} from './audioCache';
import { WsoLiveClient, type WsoLiveSnapshot } from './wsoLiveClient';
import type { AircraftId } from './types';
import { getAircraftAudioProfile, type AircraftAudioProfile } from './aircraftAudioProfiles';

const AUDIO_MIX_STORAGE_KEY = 'su30mki_audio_mix_v2';
const AUDIO_MODE_STORAGE_KEY = 'su30mki_audio_mode_v1';

export type MechanicalFoleyKind =
  | 'gear'
  | 'flaps'
  | 'airbrake'
  | 'brake'
  | 'switch'
  | 'catapult'
  | 'guard'
  | 'rotary'
  | 'mfd'
  | 'detent'
  | 'apu'
  | 'canopy'
  | 'eject';
export type AudioStudioMode = 'local' | 'hybrid-ai';
export type AiPackStatus = 'idle' | 'generating' | 'ready' | 'error';

export interface AudioStudioState {
  mode: AudioStudioMode;
  samplesLoaded: boolean;
  workletActive: boolean;
  serverCaps: AudioServerCapabilities | null;
  ttsPackStatus: AiPackStatus;
  ttsCachedCount: number;
  ttsTotalCount: number;
  ttsError: string | null;
  lyriaPackStatus: AiPackStatus;
  lyriaCachedCount: number;
  lyriaTotalCount: number;
  lyriaError: string | null;
  wso: WsoLiveSnapshot;
  activeRadioBanner: string | null;
}

const SAMPLE_URLS = {
  jetIntake: '/audio/sfx/jet_intake_whine_loop.mp3',
  jetCore: '/audio/sfx/jet_core_spool_loop.mp3',
  jetExhaust: '/audio/sfx/jet_exhaust_roar_loop.mp3',
  jetAfterburner: '/audio/sfx/jet_afterburner_crackle_loop.mp3',
  jetFlyby: '/audio/sfx/jet_flyby_real.mp3',
  gsh30Shot: '/audio/sfx/gsh30_shot.mp3',
  missileLaunch: '/audio/sfx/missile_launch.mp3',
  explosionClose: '/audio/sfx/explosion_close.mp3',
  explosionDistant: '/audio/sfx/explosion_distant.mp3',
  sonicBoom: '/audio/sfx/sonic_boom_real.mp3',
  rwrLock: '/audio/sfx/rwr_lock_real.mp3',
  rwrSearch: '/audio/sfx/rwr_search_real.mp3',
  irCanopy: '/audio/ir/ir_cockpit_canopy.wav',
  irValley: '/audio/ir/ir_alpine_valley.wav',
  musicPatrol: '/audio/music/score_patrol.mp3',
  musicDogfight: '/audio/music/score_dogfight.mp3',
  musicAce: '/audio/music/score_ace.mp3',
} as const;

type SampleKey = keyof typeof SAMPLE_URLS;

const TTS_PACK_IDS: Array<VoiceCalloutId | 'DOGFIGHT_CHATTER'> = [
  'PULL_UP',
  'MISSILE',
  'OVER_G',
  'STALL',
  'SPLASH',
  'ACE_ALERT',
  'BINGO_FLARES',
  'DOGFIGHT_CHATTER',
];

const LYRIA_STATES: Array<'patrol' | 'dogfight' | 'ace'> = ['patrol', 'dogfight', 'ace'];

function makeSoftClipCurve(drive = 2.6): Float32Array<ArrayBuffer> {
  const n = 2048;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * drive + 0.04 * x * x);
  }
  return curve;
}

/**
 * Strips LAME MP3 encoder delay (~45ms head & tail) and applies a 35ms equal-power
 * crossfade so AudioBufferSourceNode looping is 100% click-free across Chrome, Firefox & Safari.
 */
function makeSeamlessLoopBuffer(ctx: AudioContext, raw: AudioBuffer, trimMs = 45, xfadeMs = 35): AudioBuffer {
  const sr = raw.sampleRate;
  const nch = raw.numberOfChannels;
  const trimSamples = Math.min(Math.floor((trimMs / 1000) * sr), Math.floor(raw.length * 0.12));
  const usableLen = raw.length - trimSamples * 2;
  const xfadeSamples = Math.min(Math.floor((xfadeMs / 1000) * sr), Math.floor(usableLen * 0.25));
  const outLen = Math.max(256, usableLen - xfadeSamples);
  const out = ctx.createBuffer(nch, outLen, sr);

  for (let c = 0; c < nch; c++) {
    const src = raw.getChannelData(c);
    const dst = out.getChannelData(c);
    let mean = 0;
    for (let i = 0; i < outLen; i++) {
      let s = src[trimSamples + i];
      if (i < xfadeSamples) {
        const t = i / xfadeSamples;
        const wHead = Math.sin(t * Math.PI * 0.5);
        const wTail = Math.cos(t * Math.PI * 0.5);
        const sTail = src[trimSamples + outLen + i] ?? 0;
        s = s * wHead + sTail * wTail;
      }
      dst[i] = s;
      mean += s;
    }
    mean /= outLen;
    if (Math.abs(mean) > 1e-4) {
      for (let i = 0; i < outLen; i++) dst[i] -= mean;
    }
  }
  return out;
}

/**
 * 6-Bus Studio Flight Deck Audio Engine — Hybrid War Thunder Realism + Project Wingman Cinema
 *
 * Tier 1 (100% Offline-First Local Core, 0ms latency):
 * - Real recorded military fighter jet, afterburner, autocannon, missile, sonic boom,
 *   explosion, and JMSDF fire-control radar RWR samples + AudioWorklet shock-cell/buffet DSP
 * - Dual physically modeled Convolution IRs (Su-30MKI Polycarbonate Canopy & Himalayan Valley)
 * - Offline studio-mastered 3-stem 128 BPM orchestral/hybrid-synth adaptive combat soundtrack
 *
 * Tier 2 (Opt-In Cloud AI Studio Layer via server-side Express proxy):
 * - Gemini 3.8 Flash TTS Voice-Designed RI-65 Rita / AWACS Netra / Wingman pack (IndexedDB cached)
 * - Lyria 3 adaptive combat soundtrack stems (IndexedDB cached)
 * - Gemini 3.8 Live Push-to-Talk interactive Su-30MKI WSO Backseater ("Garuda-2")
 */
export class TacticalAudioEngine {
  private ctx: AudioContext | null = null;
  private initialized = false;
  private samplesLoading = false;
  private samplesLoaded = false;
  private workletActive = false;

  // Mix configuration & studio state
  private mix: AudioMixSettings = { ...DEFAULT_AUDIO_MIX };
  private mode: AudioStudioMode = 'local';
  private paused = false;
  private inCockpit = false;
  private prevAfterburner = 0;
  private prevCompressorStall = false;
  private lastSurgeSoundTime = -10;
  private lastRwrTime = -10;
  private lastMissileWarnTime = -10;
  private lastGpwsTime = -10;
  private lastBreathTime = -10;
  private lastFlybyTime = -10;
  private combatRecent = 0;
  private wsoSpeaking = false;

  // 6 Studio Mix Buses + Dual Convolution + Master Limiter
  private masterGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private canopyFilter: BiquadFilterNode | null = null;
  private canopyWarmth: BiquadFilterNode | null = null;
  private engineBus: GainNode | null = null;
  private airframeBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private avionicsBus: GainNode | null = null;
  private radioBus: GainNode | null = null;
  private radioEntry: AudioNode | null = null;
  private musicBus: GainNode | null = null;

  private canopyConvolver: ConvolverNode | null = null;
  private valleyConvolver: ConvolverNode | null = null;
  private canopyWetGain: GainNode | null = null;
  private valleyWetGain: GainNode | null = null;

  // Real-sample buffers, per-aircraft sound banks & AI-cached buffers
  private buffers = new Map<SampleKey, AudioBuffer>();
  private activeAircraftId: AircraftId = 'su30mki';
  private activeProfile: AircraftAudioProfile = getAircraftAudioProfile('su30mki');
  private planeBankCache = new Map<
    AircraftId,
    {
      intake?: AudioBuffer;
      core?: AudioBuffer;
      exhaust?: AudioBuffer;
      ab?: AudioBuffer;
      cannon?: AudioBuffer;
    }
  >();
  private planeBankLoading = new Set<AircraftId>();
  private aiTtsBuffers = new Map<string, AudioBuffer>();
  private lyriaBuffers = new Map<'patrol' | 'dogfight' | 'ace', AudioBuffer>();
  private noiseBuffer: AudioBuffer | null = null;
  private softClipCurve: Float32Array<ArrayBuffer> = makeSoftClipCurve(2.6);

  // Continuous Real-Sample Engine Layers (4-layer AL-31FP acoustic model)
  private intakeSrc: AudioBufferSourceNode | null = null;
  private intakeGain: GainNode | null = null;
  private intakeFilter: BiquadFilterNode | null = null;

  private coreSrc: AudioBufferSourceNode | null = null;
  private coreGain: GainNode | null = null;
  private coreFilter: BiquadFilterNode | null = null;

  private exhaustSrc: AudioBufferSourceNode | null = null;
  private exhaustGain: GainNode | null = null;
  private exhaustFilter: BiquadFilterNode | null = null;

  private abSrc: AudioBufferSourceNode | null = null;
  private abGain: GainNode | null = null;
  private abFilter: BiquadFilterNode | null = null;

  // AudioWorklet physical shock-cell crackle & wing-root buffet processor
  private jetPhysicsWorklet: AudioWorkletNode | null = null;
  private workletGain: GainNode | null = null;

  // Continuous Airframe Airflow & Fallback Synthesizer Layers (active before samples finish decoding)
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private fallbackTurbGain: GainNode | null = null;
  private fallbackTurbOsc: OscillatorNode | null = null;

  // Avionics continuous IR seeker & JMSDF RWR lock loop
  private seekerOsc: OscillatorNode | null = null;
  private seekerLfo: OscillatorNode | null = null;
  private seekerLfoDepth: GainNode | null = null;
  private seekerFilter: BiquadFilterNode | null = null;
  private seekerGain: GainNode | null = null;
  private rwrLockSrc: AudioBufferSourceNode | null = null;
  private rwrLockGain: GainNode | null = null;

  // 3-Deck Phase-Locked Adaptive Soundtrack Crossfader (Local Studio or Lyria 3)
  private musicSources: Partial<Record<'patrol' | 'dogfight' | 'ace', AudioBufferSourceNode>> = {};
  private musicDeckGains: Partial<Record<'patrol' | 'dogfight' | 'ace', GainNode>> = {};
  private musicDeckSourceMode: AudioStudioMode = 'local';
  private musicWeights = { patrol: 0.72, dogfight: 0, ace: 0 };

  // Voice scheduler & Cloud AI Studio status
  private voiceScheduler = new VoiceCalloutScheduler();
  private lastCalloutAudioTimes = new Map<VoiceCalloutId, number>();
  private serverCaps: AudioServerCapabilities | null = null;
  private ttsPackStatus: AiPackStatus = 'idle';
  private ttsError: string | null = null;
  private lyriaPackStatus: AiPackStatus = 'idle';
  private lyriaError: string | null = null;
  private activeRadioBanner: string | null = null;
  private bannerTimer: number | null = null;
  private stateListeners = new Set<(state: AudioStudioState) => void>();

  // Gemini 3.8 Live WSO Backseater client
  private wsoClient: WsoLiveClient;

  constructor() {
    this.mix = this.loadMixSettings();
    this.mode = this.loadAudioMode();
    this.wsoClient = new WsoLiveClient({
      onStateChange: () => this.emitStudioState(),
      onSpeakingActivity: (speaking) => {
        this.wsoSpeaking = speaking;
        if (speaking) {
          this.duckExterior(0.42, 1.4);
          this.showRadioBanner('UHF 243.0 · GARUDA-2 WSO RX');
        }
      },
    });
    void this.probeCapabilities();
  }

  private async probeCapabilities(): Promise<void> {
    this.serverCaps = await fetchAudioCapabilities();
    this.emitStudioState();
  }

  public subscribeStudioState(listener: (state: AudioStudioState) => void): () => void {
    this.stateListeners.add(listener);
    listener(this.getStudioState());
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  public getStudioState(): AudioStudioState {
    return {
      mode: this.mode,
      samplesLoaded: this.samplesLoaded,
      workletActive: this.workletActive,
      serverCaps: this.serverCaps,
      ttsPackStatus: this.ttsPackStatus,
      ttsCachedCount: this.aiTtsBuffers.size,
      ttsTotalCount: TTS_PACK_IDS.length,
      ttsError: this.ttsError,
      lyriaPackStatus: this.lyriaPackStatus,
      lyriaCachedCount: this.lyriaBuffers.size,
      lyriaTotalCount: LYRIA_STATES.length,
      lyriaError: this.lyriaError,
      wso: this.wsoClient.getSnapshot(),
      activeRadioBanner: this.activeRadioBanner,
    };
  }

  private emitStudioState(): void {
    const snap = this.getStudioState();
    for (const fn of this.stateListeners) {
      try {
        fn(snap);
      } catch {
        // ignore listener errors
      }
    }
  }

  private showRadioBanner(label: string, durationMs = 2600): void {
    this.activeRadioBanner = label;
    this.emitStudioState();
    if (this.bannerTimer !== null) {
      window.clearTimeout(this.bannerTimer);
    }
    this.bannerTimer = window.setTimeout(() => {
      this.activeRadioBanner = null;
      this.emitStudioState();
    }, durationMs);
  }

  private loadMixSettings(): AudioMixSettings {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_AUDIO_MIX };
      const raw = window.localStorage.getItem(AUDIO_MIX_STORAGE_KEY);
      if (!raw) return { ...DEFAULT_AUDIO_MIX };
      return sanitizeAudioMix(JSON.parse(raw) as Partial<AudioMixSettings>);
    } catch {
      return { ...DEFAULT_AUDIO_MIX };
    }
  }

  private saveMixSettings(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(AUDIO_MIX_STORAGE_KEY, JSON.stringify(this.mix));
      }
    } catch {
      // ignore storage quota failures
    }
  }

  private loadAudioMode(): AudioStudioMode {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage?.getItem(AUDIO_MODE_STORAGE_KEY) : null;
      return saved === 'hybrid-ai' ? 'hybrid-ai' : 'local';
    } catch {
      return 'local';
    }
  }

  public setAudioMode(mode: AudioStudioMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    try {
      window.localStorage?.setItem(AUDIO_MODE_STORAGE_KEY, mode);
    } catch {
      // ignore
    }
    if (mode === 'local') {
      this.wsoClient.disconnect();
    }
    this.rebuildMusicDecks();
    this.emitStudioState();
  }

  public getMixSettings(): AudioMixSettings {
    return { ...this.mix };
  }

  public updateMixSettings(patch: Partial<AudioMixSettings>): AudioMixSettings {
    this.mix = sanitizeAudioMix({ ...this.mix, ...patch });
    this.saveMixSettings();
    this.applyBusGains();
    this.wsoClient.setGain(this.mix.muted ? 0 : this.mix.master * this.mix.avionics * 1.05);
    return this.getMixSettings();
  }

  public setMuted(m: boolean): void {
    this.updateMixSettings({ muted: m });
  }

  public isMuted(): boolean {
    return this.mix.muted;
  }

  public setPaused(p: boolean): void {
    this.paused = p;
    this.applyBusGains();
  }

  public getDebugState() {
    return this.getDiagnostics();
  }

  public getActiveAircraftProfileId(): AircraftId {
    return this.activeAircraftId;
  }

  public setAircraftProfile(id: AircraftId): void {
    const changed = this.activeAircraftId !== id;
    this.activeAircraftId = id;
    this.activeProfile = getAircraftAudioProfile(id);
    this.prevAfterburner = 0;

    if (this.ctx && this.jetPhysicsWorklet) {
      this.pushWorkletAircraftProfile(this.ctx.currentTime);
    }

    if (!this.ctx || !this.initialized) return;

    if (this.planeBankCache.has(id)) {
      if (changed || !this.intakeSrc) {
        this.mountAircraftEngineLoops(id);
      }
      return;
    }

    void this.loadPlaneSoundBank(id);
  }

  private pushWorkletAircraftProfile(t: number): void {
    if (!this.jetPhysicsWorklet) return;
    const p = this.jetPhysicsWorklet.parameters;
    const w = this.activeProfile.worklet;
    p.get('crackleGain')?.setTargetAtTime(w.crackleGain, t, 0.06);
    p.get('cracklePitch')?.setTargetAtTime(w.cracklePitch, t, 0.06);
    p.get('howlFreqHz')?.setTargetAtTime(w.howlFreqHz, t, 0.08);
    p.get('howlGain')?.setTargetAtTime(w.howlGain, t, 0.08);
    p.get('subBeatHz')?.setTargetAtTime(w.subBeatHz, t, 0.08);
    p.get('subBeatGain')?.setTargetAtTime(w.subBeatGain, t, 0.08);
  }

  private async loadPlaneSoundBank(id: AircraftId): Promise<void> {
    if (!this.ctx || this.planeBankCache.has(id) || this.planeBankLoading.has(id)) return;
    this.planeBankLoading.add(id);
    const ctx = this.ctx;
    const prof = getAircraftAudioProfile(id);
    const bank: {
      intake?: AudioBuffer;
      core?: AudioBuffer;
      exhaust?: AudioBuffer;
      ab?: AudioBuffer;
      cannon?: AudioBuffer;
    } = {};

    const stemEntries: Array<['intake' | 'core' | 'exhaust' | 'ab' | 'cannon', string, boolean]> = [
      ['intake', prof.stems.intake, true],
      ['core', prof.stems.core, true],
      ['exhaust', prof.stems.exhaust, true],
      ['ab', prof.stems.ab, true],
      ['cannon', prof.stems.cannon, false],
    ];

    await Promise.all(
      stemEntries.map(async ([key, url, isLoop]) => {
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          if (!this.ctx || this.ctx !== ctx) return;
          const decoded = await ctx.decodeAudioData(arr);
          bank[key] = isLoop ? makeSeamlessLoopBuffer(ctx, decoded, 48, 36) : decoded;
        } catch {
          // Falls back gracefully to base jet/cannon stems if individual asset fails
        }
      }),
    );

    this.planeBankLoading.delete(id);
    if (!this.ctx || this.ctx !== ctx) return;
    this.planeBankCache.set(id, bank);

    if (this.activeAircraftId === id) {
      this.mountAircraftEngineLoops(id);
    }
  }

  public getDiagnostics(): {
    initialized: boolean;
    ctxState: string;
    inCockpit: boolean;
    samplesLoaded: boolean;
    workletActive: boolean;
    mode: AudioStudioMode;
    aircraftAudioProfile: AircraftId;
    aircraftSignatureLabel: string;
    musicWeights: { patrol: number; dogfight: number; ace: number };
  } {
    return {
      initialized: this.initialized,
      ctxState: this.ctx?.state ?? 'uninitialized',
      inCockpit: this.inCockpit,
      samplesLoaded: this.samplesLoaded,
      workletActive: this.workletActive,
      mode: this.mode,
      aircraftAudioProfile: this.activeAircraftId,
      aircraftSignatureLabel: this.activeProfile.signatureLabel,
      musicWeights: { ...this.musicWeights },
    };
  }

  private applyBusGains(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const masterVal = this.mix.muted ? 0 : this.mix.master * 0.78;
    this.masterGain.gain.setTargetAtTime(masterVal, t, 0.03);

    const pauseDamp = this.paused ? 0.24 : 1.0;
    this.engineBus?.gain.setTargetAtTime(this.mix.engines * pauseDamp, t, 0.04);
    this.airframeBus?.gain.setTargetAtTime(this.mix.engines * 0.88 * pauseDamp, t, 0.04);
    this.sfxBus?.gain.setTargetAtTime(this.mix.sfx * (this.paused ? 0.3 : 1.0), t, 0.035);
    this.avionicsBus?.gain.setTargetAtTime(this.mix.avionics * (this.paused ? 0.35 : 1.0), t, 0.035);
    this.radioBus?.gain.setTargetAtTime(this.mix.avionics * 1.15, t, 0.03);
    this.musicBus?.gain.setTargetAtTime(this.mix.music * (this.paused ? 0.22 : 0.72), t, 0.08);
    this.wsoClient.setGain(this.mix.muted ? 0 : this.mix.master * this.mix.avionics * 1.05);
  }

  private createPinkNoiseBuffer(ctx: AudioContext, seconds = 2.5): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.052;
        b6 = white * 0.115926;
      }
    }
    return buffer;
  }

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;
      this.noiseBuffer = this.createPinkNoiseBuffer(ctx, 2.5);

      // Master Chain: 24Hz Sub-Sonic HPF -> Studio Glue Compressor -> Brickwall True-Peak Limiter (-1.0 dBTP)
      const subClean = ctx.createBiquadFilter();
      subClean.type = 'highpass';
      subClean.frequency.value = 24;
      subClean.Q.value = 0.7;

      const glueComp = ctx.createDynamicsCompressor();
      glueComp.threshold.value = -14;
      glueComp.knee.value = 12;
      glueComp.ratio.value = 2.6;
      glueComp.attack.value = 0.012;
      glueComp.release.value = 0.16;

      const brickwall = ctx.createDynamicsCompressor();
      brickwall.threshold.value = -1.2;
      brickwall.knee.value = 0;
      brickwall.ratio.value = 20;
      brickwall.attack.value = 0.001;
      brickwall.release.value = 0.06;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.mix.muted ? 0 : this.mix.master * 0.78;
      this.masterGain = masterGain;

      subClean.connect(glueComp).connect(brickwall).connect(masterGain).connect(ctx.destination);

      // Exterior Sidechain Duck Bus (ducks engines & music cleanly for Rita/AWACS/WSO & shockwaves)
      const duckGain = ctx.createGain();
      duckGain.gain.value = 1.0;
      duckGain.connect(subClean);
      this.duckGain = duckGain;

      // Polycarbonate Canopy Acoustic Transfer Function (LPF + subtle warm hull resonance when inside cockpit)
      const canopyFilter = ctx.createBiquadFilter();
      canopyFilter.type = 'lowpass';
      canopyFilter.frequency.value = 18500;
      canopyFilter.Q.value = 0.65;

      const canopyWarmth = ctx.createBiquadFilter();
      canopyWarmth.type = 'peaking';
      canopyWarmth.frequency.value = 185;
      canopyWarmth.Q.value = 1.1;
      canopyWarmth.gain.value = 0;

      canopyFilter.connect(canopyWarmth).connect(duckGain);
      this.canopyFilter = canopyFilter;
      this.canopyWarmth = canopyWarmth;

      // Dual Physically Modeled Convolution Sends (Polycarbonate Cockpit vs Himalayan Alpine Valley)
      const canopyConvolver = ctx.createConvolver();
      const canopyWetGain = ctx.createGain();
      canopyWetGain.gain.value = 0.0;
      canopyConvolver.connect(canopyWetGain).connect(duckGain);
      this.canopyConvolver = canopyConvolver;
      this.canopyWetGain = canopyWetGain;

      const valleyConvolver = ctx.createConvolver();
      const valleyWetGain = ctx.createGain();
      valleyWetGain.gain.value = 0.24;
      valleyConvolver.connect(valleyWetGain).connect(duckGain);
      this.valleyConvolver = valleyConvolver;
      this.valleyWetGain = valleyWetGain;

      // 6 Independent Studio Mix Buses
      const engineBus = ctx.createGain();
      engineBus.connect(canopyFilter);
      const engCanopySend = ctx.createGain();
      engCanopySend.gain.value = 0.22;
      engineBus.connect(engCanopySend).connect(canopyConvolver);
      const engValleySend = ctx.createGain();
      engValleySend.gain.value = 0.14;
      engineBus.connect(engValleySend).connect(valleyConvolver);
      this.engineBus = engineBus;

      const airframeBus = ctx.createGain();
      airframeBus.connect(canopyFilter);
      this.airframeBus = airframeBus;

      const sfxBus = ctx.createGain();
      sfxBus.connect(canopyFilter);
      this.sfxBus = sfxBus;

      // Avionics bypass canopy filter so helmet SPO-15 RWR & R-73 seeker stay razor-sharp
      const avionicsBus = ctx.createGain();
      avionicsBus.connect(subClean);
      this.avionicsBus = avionicsBus;

      // Military VHF/UHF Radio Bus (320-3100Hz bandpass + 1650Hz presence + asymmetric clipper + compander)
      const radioHp = ctx.createBiquadFilter();
      radioHp.type = 'highpass';
      radioHp.frequency.value = 320;
      radioHp.Q.value = 0.85;

      const radioLp = ctx.createBiquadFilter();
      radioLp.type = 'lowpass';
      radioLp.frequency.value = 3150;
      radioLp.Q.value = 1.05;

      const radioPresence = ctx.createBiquadFilter();
      radioPresence.type = 'peaking';
      radioPresence.frequency.value = 1650;
      radioPresence.Q.value = 1.5;
      radioPresence.gain.value = 3.8;

      const radioShaper = ctx.createWaveShaper();
      radioShaper.curve = this.softClipCurve;
      radioShaper.oversample = '2x';

      const radioComp = ctx.createDynamicsCompressor();
      radioComp.threshold.value = -18;
      radioComp.ratio.value = 5.0;
      radioComp.attack.value = 0.004;
      radioComp.release.value = 0.09;

      const radioBus = ctx.createGain();
      radioHp
        .connect(radioLp)
        .connect(radioPresence)
        .connect(radioShaper)
        .connect(radioComp)
        .connect(radioBus)
        .connect(subClean);
      this.radioEntry = radioHp;
      this.radioBus = radioBus;

      const musicBus = ctx.createGain();
      musicBus.connect(duckGain);
      this.musicBus = musicBus;

      // Continuous Boundary-Layer Airflow Hiss (scaled by real dynamic pressure q)
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = this.noiseBuffer;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 950;
      windFilter.Q.value = 0.72;
      const windGain = ctx.createGain();
      windGain.gain.value = 0.001;
      windSrc.connect(windFilter).connect(windGain).connect(airframeBus);
      windSrc.start();
      this.windFilter = windFilter;
      this.windGain = windGain;

      // Quiet warm fallback turbine bed only active during the ~150ms before real MP3 samples finish decoding
      const fallbackOsc = ctx.createOscillator();
      fallbackOsc.type = 'triangle';
      fallbackOsc.frequency.value = 64;
      const fbLp = ctx.createBiquadFilter();
      fbLp.type = 'lowpass';
      fbLp.frequency.value = 180;
      const fbGain = ctx.createGain();
      fbGain.gain.value = 0.025;
      fallbackOsc.connect(fbLp).connect(fbGain).connect(engineBus);
      fallbackOsc.start();
      this.fallbackTurbOsc = fallbackOsc;
      this.fallbackTurbGain = fbGain;

      // Authentic R-73 Cryogenic IR Seeker Growl -> High-Clarity Lock Tone
      const seekerOsc = ctx.createOscillator();
      seekerOsc.type = 'sawtooth';
      seekerOsc.frequency.value = 310;
      const seekerLfo = ctx.createOscillator();
      seekerLfo.type = 'sine';
      seekerLfo.frequency.value = 42;
      const seekerLfoDepth = ctx.createGain();
      seekerLfoDepth.gain.value = 44;
      seekerLfo.connect(seekerLfoDepth).connect(seekerOsc.frequency);
      const seekerFilter = ctx.createBiquadFilter();
      seekerFilter.type = 'bandpass';
      seekerFilter.frequency.value = 920;
      seekerFilter.Q.value = 2.6;
      const seekerGain = ctx.createGain();
      seekerGain.gain.value = 0;
      seekerOsc.connect(seekerFilter).connect(seekerGain).connect(avionicsBus);
      seekerOsc.start();
      seekerLfo.start();
      this.seekerOsc = seekerOsc;
      this.seekerLfo = seekerLfo;
      this.seekerLfoDepth = seekerLfoDepth;
      this.seekerFilter = seekerFilter;
      this.seekerGain = seekerGain;

      this.initialized = true;
      this.applyBusGains();

      // Load real military samples, dual IRs, AudioWorklet, and IndexedDB AI audio cache asynchronously
      void this.loadRealSamplesAndWorklet();
      void this.hydrateAiAudioCache();
    } catch {
      // Gracefully ignore audio initialization failures in restricted headless environments
    }
  }

  private async loadRealSamplesAndWorklet(): Promise<void> {
    if (!this.ctx || this.samplesLoading || this.samplesLoaded) return;
    this.samplesLoading = true;
    const ctx = this.ctx;

    // 1. Register & mount AudioWorklet for sample-accurate shock-cell crackle & AoA buffet
    if (ctx.audioWorklet && this.engineBus) {
      try {
        await ctx.audioWorklet.addModule('/audio/worklets/jet-physics-processor.js');
        if (this.ctx === ctx) {
          const worklet = new AudioWorkletNode(ctx, 'jet-physics-processor', {
            numberOfInputs: 0,
            numberOfOutputs: 1,
            outputChannelCount: [2],
          });
          const wg = ctx.createGain();
          wg.gain.value = 0.65;
          worklet.connect(wg).connect(this.engineBus);
          this.jetPhysicsWorklet = worklet;
          this.workletGain = wg;
          this.workletActive = true;
        }
      } catch {
        this.workletActive = false;
      }
    }

    // 2. Fetch & decode all 17 bundled real military samples, IRs & studio score stems in parallel
    const loopKeys = new Set<SampleKey>([
      'jetIntake',
      'jetCore',
      'jetExhaust',
      'jetAfterburner',
      'rwrLock',
      'musicPatrol',
      'musicDogfight',
      'musicAce',
    ]);

    const entries = Object.entries(SAMPLE_URLS) as Array<[SampleKey, string]>;
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          if (!this.ctx || this.ctx !== ctx) return;
          const decoded = await ctx.decodeAudioData(arr);
          const finalBuf = loopKeys.has(key)
            ? makeSeamlessLoopBuffer(ctx, decoded, 48, 36)
            : decoded;
          this.buffers.set(key, finalBuf);
        } catch {
          // Individual asset load failure degrades gracefully
        }
      }),
    );

    if (!this.ctx || this.ctx !== ctx) return;

    // 3. Assign Dual Convolution Impulse Responses
    const canopyIr = this.buffers.get('irCanopy');
    if (canopyIr && this.canopyConvolver) {
      this.canopyConvolver.buffer = canopyIr;
    }
    const valleyIr = this.buffers.get('irValley');
    if (valleyIr && this.valleyConvolver) {
      this.valleyConvolver.buffer = valleyIr;
    }

    // 4. Start 4-Layer Continuous Real Military Jet Turbine Loops for the active aircraft (and fade out fallback osc)
    this.pushWorkletAircraftProfile(ctx.currentTime);
    await this.loadPlaneSoundBank(this.activeAircraftId);
    if (!this.intakeSrc) {
      this.mountAircraftEngineLoops(this.activeAircraftId);
    }
    if (this.fallbackTurbGain) {
      this.fallbackTurbGain.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
    }

    // 5. Start Real JMSDF Fire-Control Radar RWR Lock Loop (gated by gain)
    const rwrBuf = this.buffers.get('rwrLock');
    if (rwrBuf && this.avionicsBus && !this.rwrLockSrc) {
      const src = ctx.createBufferSource();
      src.buffer = rwrBuf;
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(g).connect(this.avionicsBus);
      src.start();
      this.rwrLockSrc = src;
      this.rwrLockGain = g;
    }

    // 6. Start 3-Deck Phase-Locked Studio Adaptive Combat Score
    this.rebuildMusicDecks();

    this.samplesLoaded = true;
    this.samplesLoading = false;
    this.emitStudioState();
  }

  private fadeOutAndStopLoop(
    src: AudioBufferSourceNode | null,
    gain: GainNode | null,
    flt: BiquadFilterNode | null,
  ): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (gain) {
      try {
        gain.gain.cancelScheduledValues(t);
        gain.gain.setTargetAtTime(0.0001, t, 0.032);
      } catch {
        // ignore
      }
    }
    if (src) {
      try {
        src.stop(t + 0.14);
      } catch {
        // ignore
      }
    }
    window.setTimeout(() => {
      try {
        src?.disconnect();
        flt?.disconnect();
        gain?.disconnect();
      } catch {
        // ignore
      }
    }, 190);
  }

  private mountAircraftEngineLoops(id: AircraftId): void {
    if (!this.ctx || !this.engineBus) return;
    const ctx = this.ctx;
    const bank = this.planeBankCache.get(id);

    // Smoothly crossfade out previous aircraft loops (zero click on Squadron Tab switch!)
    this.fadeOutAndStopLoop(this.intakeSrc, this.intakeGain, this.intakeFilter);
    this.fadeOutAndStopLoop(this.coreSrc, this.coreGain, this.coreFilter);
    this.fadeOutAndStopLoop(this.exhaustSrc, this.exhaustGain, this.exhaustFilter);
    this.fadeOutAndStopLoop(this.abSrc, this.abGain, this.abFilter);
    this.intakeSrc = null;
    this.coreSrc = null;
    this.exhaustSrc = null;
    this.abSrc = null;

    const mountLoop = (
      buf: AudioBuffer | undefined,
      filterType: BiquadFilterType,
      cutoff: number,
      q: number,
    ): { src: AudioBufferSourceNode; flt: BiquadFilterNode; gain: GainNode } | null => {
      if (!buf || !this.engineBus) return null;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const flt = ctx.createBiquadFilter();
      flt.type = filterType;
      flt.frequency.value = cutoff;
      flt.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0005, ctx.currentTime);
      src.connect(flt).connect(gain).connect(this.engineBus);
      src.start(ctx.currentTime, Math.random() * Math.max(0.1, buf.duration * 0.45));
      return { src, flt, gain };
    };

    const intake = mountLoop(bank?.intake ?? this.buffers.get('jetIntake'), 'bandpass', 1450, 0.72);
    if (intake) {
      this.intakeSrc = intake.src;
      this.intakeFilter = intake.flt;
      this.intakeGain = intake.gain;
    }

    const core = mountLoop(bank?.core ?? this.buffers.get('jetCore'), 'lowpass', 1100, 0.7);
    if (core) {
      this.coreSrc = core.src;
      this.coreFilter = core.flt;
      this.coreGain = core.gain;
    }

    const exhaust = mountLoop(bank?.exhaust ?? this.buffers.get('jetExhaust'), 'lowpass', 950, 0.65);
    if (exhaust) {
      this.exhaustSrc = exhaust.src;
      this.exhaustFilter = exhaust.flt;
      this.exhaustGain = exhaust.gain;
    }

    const ab = mountLoop(bank?.ab ?? this.buffers.get('jetAfterburner'), 'lowpass', 2400, 0.7);
    if (ab) {
      this.abSrc = ab.src;
      this.abFilter = ab.flt;
      this.abGain = ab.gain;
    }
  }

  private stopMusicDecks(): void {
    for (const key of LYRIA_STATES) {
      const src = this.musicSources[key];
      if (src) {
        try {
          src.stop();
          src.disconnect();
        } catch {
          // ignore
        }
      }
      const g = this.musicDeckGains[key];
      if (g) {
        try {
          g.disconnect();
        } catch {
          // ignore
        }
      }
    }
    this.musicSources = {};
    this.musicDeckGains = {};
  }

  private rebuildMusicDecks(): void {
    if (!this.ctx || !this.musicBus) return;
    const useLyria = this.mode === 'hybrid-ai' && this.lyriaBuffers.size > 0;
    const ctx = this.ctx;
    this.stopMusicDecks();
    this.musicDeckSourceMode = useLyria ? 'hybrid-ai' : 'local';

    const localMap: Record<'patrol' | 'dogfight' | 'ace', SampleKey> = {
      patrol: 'musicPatrol',
      dogfight: 'musicDogfight',
      ace: 'musicAce',
    };

    const syncStart = ctx.currentTime + 0.04;
    for (const state of LYRIA_STATES) {
      const buf = (useLyria ? this.lyriaBuffers.get(state) : undefined) ?? this.buffers.get(localMap[state]);
      if (!buf) continue;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = state === 'patrol' ? 0.35 : 0.0001;
      src.connect(g).connect(this.musicBus);
      src.start(syncStart);
      this.musicSources[state] = src;
      this.musicDeckGains[state] = g;
    }
  }

  public async hydrateAiAudioCache(): Promise<void> {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const entries = await loadAllCachedAudio();
    let ttsFound = 0;
    let lyriaFound = 0;

    for (const entry of entries) {
      try {
        const copy = entry.buffer.slice(0);
        const decoded = await ctx.decodeAudioData(copy);
        if (entry.key.startsWith('tts:')) {
          const id = entry.key.slice(4);
          this.aiTtsBuffers.set(id, decoded);
          ttsFound++;
        } else if (entry.key.startsWith('lyria:')) {
          const state = entry.key.slice(6) as 'patrol' | 'dogfight' | 'ace';
          if (LYRIA_STATES.includes(state)) {
            this.lyriaBuffers.set(state, makeSeamlessLoopBuffer(ctx, decoded, 60, 45));
            lyriaFound++;
          }
        }
      } catch {
        // Ignore corrupted cache entry
      }
    }

    if (ttsFound > 0) this.ttsPackStatus = 'ready';
    if (lyriaFound > 0) {
      this.lyriaPackStatus = 'ready';
      if (this.mode === 'hybrid-ai') {
        this.rebuildMusicDecks();
      }
    }
    this.emitStudioState();
  }

  public async generateAiVoicePack(): Promise<void> {
    this.unlock();
    if (!this.ctx) return;
    this.ttsPackStatus = 'generating';
    this.ttsError = null;
    this.emitStudioState();

    try {
      for (const id of TTS_PACK_IDS) {
        if (this.aiTtsBuffers.has(id)) continue;
        const result = await requestTacticalTts({ calloutId: id });
        await saveCachedAudio({
          key: `tts:${id}`,
          mimeType: result.mimeType,
          model: result.model,
          updatedAt: Date.now(),
          buffer: result.buffer.slice(0),
        });
        const decoded = await this.ctx.decodeAudioData(result.buffer.slice(0));
        this.aiTtsBuffers.set(id, decoded);
        this.emitStudioState();
      }
      this.ttsPackStatus = 'ready';
      this.mode = 'hybrid-ai';
      try {
        window.localStorage?.setItem(AUDIO_MODE_STORAGE_KEY, 'hybrid-ai');
      } catch {
        // ignore
      }
      this.emitStudioState();
      // Play confirmation dual-speaker tactical radio exchange
      this.playRadioBuffer('DOGFIGHT_CHATTER', 'UHF 243.0 · AWACS NETRA / GARUDA-2');
    } catch (err) {
      this.ttsPackStatus = 'error';
      this.ttsError = err instanceof Error ? err.message : 'Failed to synthesize Gemini 3.8 Flash TTS radio pack.';
      this.emitStudioState();
    }
  }

  public async generateLyriaScorePack(proMode = false): Promise<void> {
    this.unlock();
    if (!this.ctx) return;
    this.lyriaPackStatus = 'generating';
    this.lyriaError = null;
    this.emitStudioState();

    try {
      for (const state of LYRIA_STATES) {
        const result = await requestLyriaCombatStem(state, proMode);
        await saveCachedAudio({
          key: `lyria:${state}`,
          mimeType: result.mimeType,
          model: result.model,
          updatedAt: Date.now(),
          buffer: result.buffer.slice(0),
        });
        const decoded = await this.ctx.decodeAudioData(result.buffer.slice(0));
        this.lyriaBuffers.set(state, makeSeamlessLoopBuffer(this.ctx, decoded, 60, 45));
        this.emitStudioState();
      }
      this.lyriaPackStatus = 'ready';
      this.mode = 'hybrid-ai';
      try {
        window.localStorage?.setItem(AUDIO_MODE_STORAGE_KEY, 'hybrid-ai');
      } catch {
        // ignore
      }
      this.rebuildMusicDecks();
      this.emitStudioState();
    } catch (err) {
      this.lyriaPackStatus = 'error';
      this.lyriaError = err instanceof Error ? err.message : 'Failed to generate Lyria 3 combat soundtrack stems.';
      this.emitStudioState();
    }
  }

  public async startWsoPtt(telemetryBrief: string): Promise<void> {
    this.unlock();
    if (this.mode !== 'hybrid-ai') {
      this.setAudioMode('hybrid-ai');
    }
    this.duckExterior(0.42, 1.8);
    this.showRadioBanner('UHF 243.0 · GARUDA-1 TX -> WSO', 6000);
    await this.wsoClient.startTransmit(telemetryBrief);
  }

  public stopWsoPtt(): void {
    this.wsoClient.stopTransmit();
  }

  public disconnectWso(): void {
    this.wsoClient.disconnect();
  }

  private duckExterior(amount = 0.52, holdSec = 0.55): void {
    if (!this.ctx || !this.duckGain) return;
    const t = this.ctx.currentTime;
    this.duckGain.gain.cancelScheduledValues(t);
    this.duckGain.gain.setTargetAtTime(amount, t, 0.03);
    this.duckGain.gain.setTargetAtTime(1.0, t + holdSec, 0.28);
  }

  private playRadioSquelch(atTime: number, isEnd = false): void {
    if (!this.ctx || !this.radioEntry || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = isEnd ? 2100 : 1850;
    flt.Q.value = 1.4;
    const g = this.ctx.createGain();
    const dur = isEnd ? 0.065 : 0.038;
    g.gain.setValueAtTime(0.001, atTime);
    g.gain.linearRampToValueAtTime(isEnd ? 0.24 : 0.18, atTime + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, atTime + dur);
    src.connect(flt).connect(g).connect(this.radioEntry);
    src.start(atTime, Math.random() * 1.2, dur + 0.01);

    if (isEnd) {
      const beep = this.ctx.createOscillator();
      beep.type = 'sine';
      beep.frequency.setValueAtTime(1480, atTime + 0.012);
      const bg = this.ctx.createGain();
      bg.gain.setValueAtTime(0.065, atTime + 0.012);
      bg.gain.exponentialRampToValueAtTime(0.001, atTime + 0.062);
      beep.connect(bg).connect(this.radioEntry);
      beep.start(atTime + 0.012);
      beep.stop(atTime + 0.068);
    }
  }

  private playRadioBuffer(id: string, bannerLabel?: string): boolean {
    if (!this.ctx || !this.radioEntry || this.mix.muted) return false;
    const buf = this.aiTtsBuffers.get(id);
    if (!buf) return false;

    const t = this.ctx.currentTime;
    this.duckExterior(0.46, Math.min(3.5, buf.duration + 0.25));
    this.playRadioSquelch(t, false);

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = 1.05;
    src.connect(g).connect(this.radioEntry);
    src.start(t + 0.032);
    this.playRadioSquelch(t + 0.035 + buf.duration, true);

    if (bannerLabel) {
      this.showRadioBanner(bannerLabel, Math.max(1800, Math.round(buf.duration * 1000) + 500));
    }
    return true;
  }

  public updateContinuous(params: {
    throttle: number;
    afterburner: number;
    speedMs: number;
    dynamicPressureKpa?: number;
    mach?: number;
    gLoad?: number;
    aoaDeg?: number;
    gearDeploy?: number;
    flapDeploy?: number;
    airbrakeDeploy?: number;
    exhaustAspectDot?: number;
    compressorStallActive?: boolean;
    inCockpit: boolean;
    seekerProgress: number;
    rwrAlert: boolean;
    incomingMissile?: boolean;
    gpwsAlert: boolean;
    stalling?: boolean;
    phase?: 'title' | 'playing' | 'paused' | 'gameover';
    enemiesRemaining?: number;
    aceActive?: boolean;
  }): void {
    this.combatRecent = Math.max(0, this.combatRecent - 0.005);
    this.musicWeights = computeAdaptiveMusicWeights({
      phase: params.phase ?? 'playing',
      enemiesRemaining: params.enemiesRemaining ?? 0,
      rwrLocked: params.rwrAlert,
      incomingMissile: Boolean(params.incomingMissile),
      aceActive: Boolean(params.aceActive),
      combatRecent: this.combatRecent,
    });

    if (!this.initialized || !this.ctx || this.mix.muted) return;
    const t = this.ctx.currentTime;
    const gLoad = params.gLoad ?? 1.0;
    const aoaDeg = params.aoaDeg ?? 0;
    const dynamicPressureKpa =
      params.dynamicPressureKpa ?? 0.5 * 1.225 * params.speedMs * params.speedMs * 0.001;
    const mach = params.mach ?? params.speedMs / 340.3;

    // 3D Camera-to-Exhaust Aspect Directivity
    const directivity = params.inCockpit
      ? { intakeWhineMult: 0.98, exhaustRoarMult: 0.62, abCrackleMult: 0.52, exhaustCutoffMult: 0.78 }
      : computeExhaustAspectDirectivity(params.exhaustAspectDot ?? -0.85);

    const aeroEnv = computeAeroAcousticsEnvelope({
      dynamicPressureKpa,
      aoaDeg,
      mach,
      gearDeploy: params.gearDeploy ?? 0,
      flapDeploy: params.flapDeploy ?? 0,
      airbrakeDeploy: params.airbrakeDeploy ?? 0,
      gLoad,
    });

    // Polycarbonate Canopy Acoustic Transfer Function & Dual Convolution IR Crossfade
    this.inCockpit = params.inCockpit;
    if (this.canopyFilter && this.canopyWarmth) {
      this.canopyFilter.frequency.setTargetAtTime(params.inCockpit ? 1750 : 18500, t, 0.065);
      this.canopyWarmth.gain.setTargetAtTime(params.inCockpit ? 3.2 : 0.0, t, 0.08);
    }
    if (this.canopyWetGain && this.valleyWetGain) {
      this.canopyWetGain.gain.setTargetAtTime(params.inCockpit ? 0.28 : 0.0, t, 0.08);
      this.valleyWetGain.gain.setTargetAtTime(params.inCockpit ? 0.04 : 0.24, t, 0.08);
    }

    const cockpitDamp = params.inCockpit ? 0.66 : 1.0;

    // 1. 4-Layer Per-Aircraft Custom Turbine & Afterburner Acoustic Model
    const prof = this.activeProfile;
    const thr = Math.max(0, Math.min(1.15, params.throttle));
    const ab = prof.hasAfterburner ? Math.max(0, Math.min(1, params.afterburner)) : 0;

    if (this.intakeSrc && this.intakeFilter && this.intakeGain) {
      const rate = (0.78 + thr * 0.68 + Math.min(0.22, params.speedMs * 0.0005)) * prof.rateMult.intake;
      this.intakeSrc.playbackRate.setTargetAtTime(rate, t, 0.07);
      this.intakeFilter.frequency.setTargetAtTime(
        Math.min(14000, Math.max(180, (1100 + thr * 1950) * prof.cutoffMult.intake)),
        t,
        0.07,
      );
      this.intakeGain.gain.setTargetAtTime(
        (0.11 + thr * 0.16) * (params.inCockpit ? 0.85 : 0.58) * directivity.intakeWhineMult * prof.gainMult.intake,
        t,
        0.07,
      );
    }

    if (this.coreSrc && this.coreFilter && this.coreGain) {
      const rate = (0.74 + thr * 0.56 + ab * 0.16) * prof.rateMult.core;
      this.coreSrc.playbackRate.setTargetAtTime(rate, t, 0.06);
      this.coreFilter.frequency.setTargetAtTime(
        Math.min(12000, Math.max(140, (420 + thr * 1150 + ab * 550) * directivity.exhaustCutoffMult * prof.cutoffMult.core)),
        t,
        0.06,
      );
      this.coreGain.gain.setTargetAtTime(
        (0.14 + thr * 0.28) * cockpitDamp * (0.75 + 0.25 * directivity.exhaustRoarMult) * prof.gainMult.core,
        t,
        0.06,
      );
    }

    if (this.exhaustSrc && this.exhaustFilter && this.exhaustGain) {
      const rate = (0.82 + thr * 0.36 + ab * 0.22) * prof.rateMult.exhaust;
      this.exhaustSrc.playbackRate.setTargetAtTime(rate, t, 0.06);
      this.exhaustFilter.frequency.setTargetAtTime(
        Math.min(12000, Math.max(140, (360 + thr * 980 + ab * 1650) * directivity.exhaustCutoffMult * prof.cutoffMult.exhaust)),
        t,
        0.05,
      );
      this.exhaustGain.gain.setTargetAtTime(
        (0.06 + thr * 0.26 + ab * 0.26) * cockpitDamp * directivity.exhaustRoarMult * prof.gainMult.exhaust,
        t,
        0.05,
      );
    }

    // Afterburner ignition thump + continuous supersonic exhaust crackle stem (disabled for non-AB A-10C & B-2!)
    if (prof.hasAfterburner && ab > 0.38 && this.prevAfterburner <= 0.38) {
      this.playAfterburnerIgnition();
    }
    this.prevAfterburner = ab;

    if (this.abSrc && this.abFilter && this.abGain) {
      const effAb = prof.hasAfterburner ? ab : Math.max(0, thr - 0.85) * 1.4;
      this.abSrc.playbackRate.setTargetAtTime(
        (0.88 + effAb * 0.28 + Math.min(0.18, mach * 0.1)) * prof.rateMult.ab,
        t,
        0.05,
      );
      this.abFilter.frequency.setTargetAtTime(
        Math.min(14000, Math.max(180, (680 + effAb * 2900) * directivity.exhaustCutoffMult * prof.cutoffMult.ab)),
        t,
        0.05,
      );
      this.abGain.gain.setTargetAtTime(
        effAb * 0.42 * (params.inCockpit ? 0.54 : 1.0) * directivity.abCrackleMult * prof.gainMult.ab,
        t,
        0.05,
      );
    }

    // 2. Sample-Accurate AudioWorklet Non-Linear Shock-Cell Crackle, Wing-Root Buffet & Aircraft Signature Resonance
    if (this.jetPhysicsWorklet) {
      const p = this.jetPhysicsWorklet.parameters;
      p.get('afterburner')?.setTargetAtTime(ab, t, 0.04);
      p.get('aftDirectivity')?.setTargetAtTime(directivity.abCrackleMult, t, 0.05);
      const buffetCombined = Math.min(1, aeroEnv.buffetRumbleGain * 2.4 + aeroEnv.dragRoarGain * 1.9);
      p.get('buffet')?.setTargetAtTime(buffetCombined, t, 0.05);
      p.get('mach')?.setTargetAtTime(mach, t, 0.05);
      p.get('inCockpit')?.setTargetAtTime(params.inCockpit ? 1 : 0, t, 0.06);
      p.get('throttle')?.setTargetAtTime(thr, t, 0.05);
    }

    // Fallback osc frequency update if still decoding
    if (this.fallbackTurbOsc && !this.samplesLoaded) {
      this.fallbackTurbOsc.frequency.setTargetAtTime(52 + thr * 68 + ab * 16, t, 0.06);
    }

    // Compressor Stall Surge Bang
    const stallActive = Boolean(params.compressorStallActive);
    if (stallActive && (!this.prevCompressorStall || t - this.lastSurgeSoundTime > 0.42)) {
      this.lastSurgeSoundTime = t;
      this.playCompressorStall();
    }
    this.prevCompressorStall = stallActive;

    // 3. Dynamic-Pressure Boundary-Layer Airflow Hiss
    if (this.windFilter && this.windGain) {
      this.windFilter.frequency.setTargetAtTime(aeroEnv.airflowCutoffHz, t, 0.08);
      this.windGain.gain.setTargetAtTime(
        aeroEnv.airflowHissGain * (params.inCockpit ? 0.56 : 0.88),
        t,
        0.08,
      );
    }

    // 4. Pilot G-Suit Inflation Hiss & AGSM Straining Breathing
    if (aeroEnv.gStrainActive && t - this.lastBreathTime > aeroEnv.gStrainIntervalSec) {
      this.lastBreathTime = t;
      this.playPilotGStrain(aeroEnv.gStrainIntensity);
    }
    if (gLoad > 7.6) {
      this.triggerVoiceCallout('OVER_G');
    }

    // 5. Cryogenic R-73 IR Seeker Growl -> Lock Warble
    if (this.seekerOsc && this.seekerLfo && this.seekerLfoDepth && this.seekerFilter && this.seekerGain) {
      if (params.seekerProgress > 0.12) {
        const locked = params.seekerProgress >= 0.9;
        this.seekerOsc.frequency.setTargetAtTime(
          locked ? 1160 : 285 + params.seekerProgress * 370,
          t,
          0.035,
        );
        this.seekerLfo.frequency.setTargetAtTime(locked ? 15 : 36 + params.seekerProgress * 18, t, 0.04);
        this.seekerLfoDepth.gain.setTargetAtTime(locked ? 135 : 36, t, 0.04);
        this.seekerFilter.frequency.setTargetAtTime(locked ? 1480 : 720 + params.seekerProgress * 440, t, 0.04);
        this.seekerGain.gain.setTargetAtTime(locked ? 0.078 : 0.038, t, 0.035);
      } else {
        this.seekerGain.gain.setTargetAtTime(0, t, 0.04);
      }
    }

    // 6. Real Recorded JMSDF SPO-15 RWR Lock Loop + Search Radar Ping (calibrated comfortable cockpit gain)
    if (this.rwrLockGain) {
      const targetRwrGain = params.incomingMissile ? 0.16 : params.rwrAlert ? 0.075 : 0;
      this.rwrLockGain.gain.setTargetAtTime(targetRwrGain, t, 0.04);
      if (this.rwrLockSrc) {
        this.rwrLockSrc.playbackRate.setTargetAtTime(params.incomingMissile ? 1.24 : 1.0, t, 0.05);
      }
    }
    if (params.incomingMissile && t - this.lastMissileWarnTime > 0.38) {
      this.lastMissileWarnTime = t;
      if (!this.rwrLockSrc) {
        this.playAvionicsTone(1680, 0.05, 0.055, 'triangle', 1940);
      }
      this.triggerVoiceCallout('MISSILE');
    } else if (params.rwrAlert && !params.incomingMissile && t - this.lastRwrTime > 1.65) {
      this.lastRwrTime = t;
      this.playRwrSearchChirp();
    }

    // 7. GPWS Terrain Caution (subtle, authentic military Master Caution dual-chime — zero harsh sawtooth blare!)
    if (params.gpwsAlert && t - this.lastGpwsTime > 2.35) {
      this.lastGpwsTime = t;
      if (this.mix.voiceCallouts) {
        this.playAvionicsTone(740, 0.11, 0.048, 'sine', 620);
        window.setTimeout(() => this.playAvionicsTone(740, 0.11, 0.044, 'sine', 620), 175);
      }
      this.triggerVoiceCallout('PULL_UP');
    }

    if (params.stalling) {
      this.triggerVoiceCallout('STALL');
    }

    // 8. 3-Deck Phase-Locked Adaptive Combat Score Crossfade (Zero Oscillator Arpeggios!)
    const scoreScale = this.wsoSpeaking ? 0.32 : 0.62;
    const patrolG = this.musicDeckGains.patrol;
    const dogfightG = this.musicDeckGains.dogfight;
    const aceG = this.musicDeckGains.ace;
    if (patrolG) {
      patrolG.gain.setTargetAtTime(Math.max(0.0001, this.musicWeights.patrol * scoreScale), t, 0.45);
    }
    if (dogfightG) {
      dogfightG.gain.setTargetAtTime(Math.max(0.0001, this.musicWeights.dogfight * scoreScale * 1.08), t, 0.35);
    }
    if (aceG) {
      aceG.gain.setTargetAtTime(Math.max(0.0001, this.musicWeights.ace * scoreScale * 1.14), t, 0.35);
    }
  }

  private playRwrSearchChirp(): void {
    if (!this.ctx || !this.avionicsBus || this.mix.muted) return;
    const buf = this.buffers.get('rwrSearch');
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const g = this.ctx.createGain();
      g.gain.value = 0.22;
      src.connect(g).connect(this.avionicsBus);
      src.start();
    } else {
      this.playAvionicsTone(1520, 0.065, 0.07, 'triangle');
    }
  }

  private playAfterburnerIgnition(): void {
    const prof = this.activeProfile;
    if (!this.ctx || !this.engineBus || this.mix.muted || !prof.hasAfterburner || prof.abIgnition.gain <= 0) {
      return;
    }
    const t = this.ctx.currentTime;
    const ign = prof.abIgnition;

    // Aircraft-tailored combustion chamber chest thump (twin fighter vs colossal quad strategic bomber)
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(ign.startHz, t);
    osc.frequency.exponentialRampToValueAtTime(ign.endHz, t + 0.34);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(ign.gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    osc.connect(g).connect(this.engineBus);
    osc.start(t);
    osc.stop(t + 0.4);

    // Custom aircraft flame-front burst transient
    const abBuf = this.planeBankCache.get(this.activeAircraftId)?.ab ?? this.buffers.get('jetAfterburner') ?? this.noiseBuffer;
    if (abBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = abBuf;
      src.playbackRate.value = prof.rateMult.ab;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(ign.filterHz, t);
      flt.frequency.exponentialRampToValueAtTime(Math.max(220, ign.filterHz * 0.24), t + 0.42);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(Math.min(0.54, ign.gain * 0.78), t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.46);
      src.connect(flt).connect(ng).connect(this.engineBus);
      src.start(t, Math.random() * 0.8, 0.48);
    }
  }

  public playCompressorStall(): void {
    if (!this.ctx || !this.engineBus || this.mix.muted) return;
    const t = this.ctx.currentTime;
    const shotBuf = this.buffers.get('gsh30Shot') ?? this.noiseBuffer;

    for (const offset of [0, 0.145]) {
      const bang = this.ctx.createOscillator();
      bang.type = 'triangle';
      bang.frequency.setValueAtTime(offset === 0 ? 108 : 84, t + offset);
      bang.frequency.exponentialRampToValueAtTime(28, t + offset + 0.14);
      const bg = this.ctx.createGain();
      bg.gain.setValueAtTime(offset === 0 ? 0.42 : 0.28, t + offset);
      bg.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.16);
      bang.connect(bg).connect(this.engineBus);
      bang.start(t + offset);
      bang.stop(t + offset + 0.17);

      if (shotBuf) {
        const chug = this.ctx.createBufferSource();
        chug.buffer = shotBuf;
        chug.playbackRate.value = offset === 0 ? 0.62 : 0.54;
        const flt = this.ctx.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.value = 540;
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(offset === 0 ? 0.46 : 0.32, t + offset);
        ng.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.22);
        chug.connect(flt).connect(ng).connect(this.engineBus);
        chug.start(t + offset, 0, 0.24);
      }
    }
  }

  private playPilotGStrain(intensity = 0.7): void {
    if (!this.ctx || !this.avionicsBus || !this.noiseBuffer || this.mix.muted) return;
    const t = this.ctx.currentTime;
    const vol = Math.max(0.04, Math.min(0.14, 0.052 + intensity * 0.072));

    // Anti-G suit pressurized valve hiss + oxygen mask AGSM breath
    const inhale = this.ctx.createBufferSource();
    inhale.buffer = this.noiseBuffer;
    const inFlt = this.ctx.createBiquadFilter();
    inFlt.type = 'bandpass';
    inFlt.frequency.setValueAtTime(980, t);
    inFlt.frequency.linearRampToValueAtTime(1620, t + 0.14);
    inFlt.Q.value = 3.2;
    const inG = this.ctx.createGain();
    inG.gain.setValueAtTime(0.001, t);
    inG.gain.linearRampToValueAtTime(vol * 0.74, t + 0.045);
    inG.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    inhale.connect(inFlt).connect(inG).connect(this.avionicsBus);
    inhale.start(t, Math.random(), 0.2);

    const exStart = t + 0.19;
    const exhale = this.ctx.createBufferSource();
    exhale.buffer = this.noiseBuffer;
    const exFlt = this.ctx.createBiquadFilter();
    exFlt.type = 'bandpass';
    exFlt.frequency.setValueAtTime(440, exStart);
    exFlt.frequency.linearRampToValueAtTime(740, exStart + 0.24);
    exFlt.Q.value = 3.0;
    const exG = this.ctx.createGain();
    exG.gain.setValueAtTime(0.001, exStart);
    exG.gain.linearRampToValueAtTime(vol, exStart + 0.055);
    exG.gain.exponentialRampToValueAtTime(0.001, exStart + 0.36);
    exhale.connect(exFlt).connect(exG).connect(this.avionicsBus);
    exhale.start(exStart, Math.random(), 0.38);
  }

  private playAvionicsTone(
    freqStart: number,
    dur: number,
    vol: number,
    type: OscillatorType,
    freqEnd?: number,
  ): void {
    if (!this.ctx || !this.avionicsBus || this.mix.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = (freqStart + (freqEnd ?? freqStart)) * 0.5;
    flt.Q.value = 1.6;
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    }
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(flt).connect(g).connect(this.avionicsBus);
    osc.start(t);
    osc.stop(t + dur + 0.015);
  }

  public triggerVoiceCallout(id: VoiceCalloutId): void {
    if (this.mix.muted || this.paused) return;
    const nowSec = this.ctx ? this.ctx.currentTime : performance.now() * 0.001;
    const spec = this.voiceScheduler.request(id, nowSec);
    if (!spec) return;

    // Calm, realistic cockpit alert cadence (prevents repetitive warning fatigue during intense maneuvering)
    const calmCooldowns: Record<VoiceCalloutId, number> = {
      PULL_UP: 9.0,
      MISSILE: 7.5,
      OVER_G: 11.0,
      STALL: 12.0,
      BINGO_FLARES: 10.0,
      SPLASH: 4.5,
      ACE_ALERT: 14.0,
    };
    const prevPlayed = this.lastCalloutAudioTimes.get(id) ?? -999;
    if (nowSec - prevPlayed < calmCooldowns[id]) {
      return;
    }
    this.lastCalloutAudioTimes.set(id, nowSec);

    const label =
      id === 'ACE_ALERT'
        ? 'UHF 243.0 · AWACS NETRA'
        : id === 'SPLASH' || id === 'BINGO_FLARES'
          ? 'UHF 243.0 · GARUDA FLIGHT'
          : `MASTER CAUTION · ${spec.text.toUpperCase()}`;

    // Tier 2 Priority: Play real Gemini Flash TTS Voice-Designed WAV through VHF/UHF Radio DSP ONLY if explicitly generated
    if (this.mix.voiceCallouts && this.mode === 'hybrid-ai' && this.aiTtsBuffers.has(id)) {
      if (this.playRadioBuffer(id, label)) return;
    }

    // Clean visual HUD banner without grating browser robotic speechSynthesis or harsh audio ducking!
    this.showRadioBanner(label, 2100);
    if (!this.mix.voiceCallouts) return;

    // Authentic subtle military cockpit chime cues (F/A-18 & Su-30MKI soft Master Caution harmonics)
    if (id === 'PULL_UP' || id === 'MISSILE') {
      this.playAvionicsTone(880, 0.075, 0.052, 'sine', 660);
      window.setTimeout(() => this.playAvionicsTone(660, 0.085, 0.042, 'sine', 520), 95);
    } else if (id === 'SPLASH') {
      this.playAvionicsTone(784, 0.07, 0.048, 'sine');
      window.setTimeout(() => this.playAvionicsTone(1175, 0.12, 0.048, 'sine'), 85);
    } else if (id === 'ACE_ALERT') {
      this.playAvionicsTone(659, 0.09, 0.052, 'triangle', 988);
    } else {
      // OVER_G, STALL, BINGO_FLARES: crisp single low-profile cockpit Master Caution ding
      this.playAvionicsTone(820, 0.085, 0.042, 'sine', 740);
    }
  }

  public playCannonShot(): void {
    this.combatRecent = 1.0;
    if (!this.ctx || !this.sfxBus || this.mix.muted) return;
    const t = this.ctx.currentTime;
    const gun = this.activeProfile.cannon;
    const jitter = gun.baseRate * (1 - gun.jitter + Math.random() * gun.jitter * 2);
    const buf = this.planeBankCache.get(this.activeAircraftId)?.cannon ?? this.buffers.get('gsh30Shot');

    if (buf) {
      // 1. Aircraft-specific real/sculpted rotary cannon (GAU-8 BRRRRT, Vulcan 6000RPM, GSh-30-1, EM-30 Rail, etc.)
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = jitter;

      const g = this.ctx.createGain();
      g.gain.value = (this.inCockpit ? 0.54 : 0.72) * gun.gain;

      if (this.ctx.createStereoPanner) {
        const pan = this.ctx.createStereoPanner();
        pan.pan.value = this.inCockpit
          ? gun.cockpitPan + (Math.random() - 0.5) * 0.06
          : (Math.random() - 0.5) * 0.16;
        src.connect(g).connect(pan).connect(this.sfxBus);
      } else {
        src.connect(g).connect(this.sfxBus);
      }

      if (this.valleyConvolver && !this.inCockpit) {
        const rs = this.ctx.createGain();
        rs.gain.value = 0.24;
        g.connect(rs).connect(this.valleyConvolver);
      } else if (this.canopyConvolver && this.inCockpit) {
        const cs = this.ctx.createGain();
        cs.gain.value = 0.34;
        g.connect(cs).connect(this.canopyConvolver);
      }
      src.start(t);

      // 2. Airframe-specific mechanical breech-bolt / titanium hull shudder inside cockpit
      if (this.inCockpit && this.avionicsBus) {
        const bolt = this.ctx.createOscillator();
        bolt.type = 'triangle';
        bolt.frequency.setValueAtTime(gun.boltStartHz * jitter, t);
        bolt.frequency.exponentialRampToValueAtTime(gun.boltEndHz, t + 0.042);
        const bg = this.ctx.createGain();
        bg.gain.setValueAtTime(gun.boltGain, t);
        bg.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
        bolt.connect(bg).connect(this.avionicsBus);
        bolt.start(t);
        bolt.stop(t + 0.052);
      }
      return;
    }

    // Fallback before samples finish decoding
    if (!this.noiseBuffer) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(155 * jitter, t);
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.06);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.22, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    osc.connect(og).connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  public playMissileLaunch(isBvr = false): void {
    this.combatRecent = 1.0;
    if (!this.ctx || !this.sfxBus || this.mix.muted) return;
    const t = this.ctx.currentTime;

    // 1. Pneumatic underwing pylon release clunk
    const clunk = this.ctx.createOscillator();
    clunk.type = 'triangle';
    clunk.frequency.setValueAtTime(isBvr ? 132 : 186, t);
    clunk.frequency.exponentialRampToValueAtTime(46, t + 0.065);
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.26, t);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    clunk.connect(cg).connect(this.sfxBus);
    clunk.start(t);
    clunk.stop(t + 0.08);

    // 2. Real solid-rocket motor ignition & receding roar
    const buf = this.buffers.get('missileLaunch');
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.setValueAtTime(isBvr ? 0.92 : 1.08, t);
      // Realistic receding Doppler pitch drop as missile accelerates away at Mach 3+
      src.playbackRate.exponentialRampToValueAtTime(isBvr ? 0.62 : 0.72, t + 1.55);

      const g = this.ctx.createGain();
      g.gain.value = 0.68;
      src.connect(g).connect(this.sfxBus);

      if (this.valleyConvolver) {
        const rs = this.ctx.createGain();
        rs.gain.value = 0.28;
        g.connect(rs).connect(this.valleyConvolver);
      }
      src.start(t + 0.015);
      return;
    }

    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(1750, t);
    flt.frequency.exponentialRampToValueAtTime(300, t + 0.85);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.36, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    src.connect(flt).connect(g).connect(this.sfxBus);
    src.start(t, 0, 0.95);
  }

  public playFlarePop(kind: 'flare' | 'chaff' = 'flare'): void {
    if (!this.ctx || !this.sfxBus || !this.noiseBuffer || this.mix.muted) return;
    const t = this.ctx.currentTime;

    // Pyrotechnic cartridge ejection thump
    const pop = this.ctx.createOscillator();
    pop.type = 'sine';
    pop.frequency.setValueAtTime(kind === 'chaff' ? 240 : 185, t);
    pop.frequency.exponentialRampToValueAtTime(64, t + 0.045);
    const pg = this.ctx.createGain();
    pg.gain.setValueAtTime(0.2, t);
    pg.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    pop.connect(pg).connect(this.sfxBus);
    pop.start(t);
    pop.stop(t + 0.06);

    // Magnesium flare ignition hiss or chaff burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = kind === 'chaff' ? 'bandpass' : 'highpass';
    flt.frequency.value = kind === 'chaff' ? 2900 : 1650;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'chaff' ? 0.2 : 0.16));
    src.connect(flt).connect(g).connect(this.sfxBus);
    src.start(t, Math.random() * 1.4, 0.22);
  }

  public playHitMarker(): void {
    this.combatRecent = 1.0;
    this.playAvionicsTone(2240, 0.038, 0.12, 'triangle', 1760);
  }

  public playExplosion(distM = 120, scale = 1.6, speedOfSoundMs = 340.3): void {
    this.combatRecent = 1.0;
    if (!this.ctx || !this.sfxBus || this.mix.muted) return;

    // Real physical speed-of-sound propagation delay: visual fireball arrives before shockwave!
    const delaySec = computeSoundPropagationDelaySec(distM, speedOfSoundMs);
    const t = this.ctx.currentTime + delaySec;
    const atten = computeDistanceAttenuation(distM, 3200);
    const power = Math.min(1.45, Math.max(0.55, scale * 0.68)) * atten.gain;

    if (distM < 320 && this.duckGain) {
      this.duckGain.gain.cancelScheduledValues(t);
      this.duckGain.gain.setTargetAtTime(0.52, t, 0.025);
      this.duckGain.gain.setTargetAtTime(1.0, t + 0.42, 0.28);
    }

    const closeBuf = this.buffers.get('explosionClose');
    const distBuf = this.buffers.get('explosionDistant');
    const farMix = Math.max(0, Math.min(1, (distM - 160) / 850));

    if (closeBuf || distBuf) {
      if (closeBuf && farMix < 0.92) {
        const src = this.ctx.createBufferSource();
        src.buffer = closeBuf;
        src.playbackRate.value = 0.88 + Math.random() * 0.22;
        const flt = this.ctx.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.value = atten.lowpassHz;
        const g = this.ctx.createGain();
        g.gain.value = 0.82 * power * (1 - farMix * 0.82);
        src.connect(flt).connect(g).connect(this.sfxBus);
        if (this.valleyConvolver) {
          const rs = this.ctx.createGain();
          rs.gain.value = atten.reverbSend * 0.7;
          g.connect(rs).connect(this.valleyConvolver);
        }
        src.start(t);
      }

      if (distBuf && farMix > 0.12) {
        const src = this.ctx.createBufferSource();
        src.buffer = distBuf;
        src.playbackRate.value = 0.9 + Math.random() * 0.16;
        const flt = this.ctx.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.value = Math.min(2400, atten.lowpassHz);
        const g = this.ctx.createGain();
        g.gain.value = 0.78 * power * (0.35 + farMix * 0.65);
        src.connect(flt).connect(g).connect(this.sfxBus);
        if (this.valleyConvolver) {
          const rs = this.ctx.createGain();
          rs.gain.value = atten.reverbSend;
          g.connect(rs).connect(this.valleyConvolver);
        }
        src.start(t);
      }

      // Dedicated physical sub-bass pressure wave chest punch (28-72 Hz)
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(76, t);
      sub.frequency.exponentialRampToValueAtTime(24, t + 0.52);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.42 * power, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
      sub.connect(sg).connect(this.sfxBus);
      sub.start(t);
      sub.stop(t + 0.66);
      return;
    }

    // Fallback before sample decode
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(84, t);
    sub.frequency.exponentialRampToValueAtTime(24, t + 0.5);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.48 * power, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    sub.connect(sg).connect(this.sfxBus);
    sub.start(t);
    sub.stop(t + 0.64);
  }

  public playSonicBoom(): void {
    if (!this.ctx || !this.sfxBus || this.mix.muted) return;
    const t = this.ctx.currentTime;

    // 1. Eerie physical Mach-cone acoustic hush right as the jet punctures Mach 1.0!
    // Exterior roar drops momentarily behind the shock front before the double N-wave slams past.
    this.duckExterior(this.inCockpit ? 0.62 : 0.28, 0.42);

    // 2. Studio-mastered 48kHz Stereo Double N-Wave Sonic Boom (70ms bow + tail shock + rolling alpine thunder)
    const buf = this.buffers.get('sonicBoom');
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 0.96 + Math.random() * 0.08;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(this.inCockpit ? 1550 : 18500, t);
      filter.Q.value = 0.7;

      const g = this.ctx.createGain();
      g.gain.value = this.inCockpit ? 0.68 : 1.05;

      src.connect(filter).connect(g).connect(this.sfxBus);
      if (this.inCockpit && this.canopyConvolver) {
        const cs = this.ctx.createGain();
        cs.gain.value = 0.36;
        g.connect(cs).connect(this.canopyConvolver);
      } else if (this.valleyConvolver) {
        const rs = this.ctx.createGain();
        rs.gain.value = 0.62;
        g.connect(rs).connect(this.valleyConvolver);
      }
      src.start(t);
    }

    // 3. Physical Dual Sub-Bass Overpressure Chest Slam (Bow Shock @ 0ms + Tail Recompression Shock @ 70ms)
    const shocks = [
      { offset: 0.0, fStart: 92, fEnd: 23, gain: this.inCockpit ? 0.34 : 0.48, dur: 0.34 },
      { offset: 0.070, fStart: 74, fEnd: 20, gain: this.inCockpit ? 0.28 : 0.42, dur: 0.44 },
    ];
    for (const s of shocks) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(s.fStart, t + s.offset);
      osc.frequency.exponentialRampToValueAtTime(s.fEnd, t + s.offset + s.dur);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.001, t + s.offset);
      sg.gain.linearRampToValueAtTime(s.gain, t + s.offset + 0.004);
      sg.gain.exponentialRampToValueAtTime(0.001, t + s.offset + s.dur + 0.06);
      osc.connect(sg).connect(this.sfxBus);
      osc.start(t + s.offset);
      osc.stop(t + s.offset + s.dur + 0.08);
    }

    // 4. Crisp High-Altitude Atmospheric Shock Crack Transient (exterior / subtle canopy flex inside)
    if (this.noiseBuffer) {
      for (const offset of [0.0, 0.070]) {
        const nSrc = this.ctx.createBufferSource();
        nSrc.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(this.inCockpit ? 420 : 2100, t + offset);
        bp.frequency.exponentialRampToValueAtTime(this.inCockpit ? 140 : 480, t + offset + 0.14);
        bp.Q.value = 0.85;
        const ng = this.ctx.createGain();
        const peakG = (offset === 0 ? 0.34 : 0.26) * (this.inCockpit ? 0.45 : 1.0);
        ng.gain.setValueAtTime(0.001, t + offset);
        ng.gain.linearRampToValueAtTime(peakG, t + offset + 0.002);
        ng.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.18);
        nSrc.connect(bp).connect(ng).connect(this.sfxBus);
        nSrc.start(t + offset, Math.random() * 1.2, 0.2);
      }
    }
  }

  public playHostileFlyby(distM: number, closingSpeedMs: number, pan = 0): void {
    if (!this.ctx || !this.sfxBus || this.mix.muted) return;
    const t = this.ctx.currentTime;
    if (t - this.lastFlybyTime < 1.35) return;
    this.lastFlybyTime = t;

    const atten = computeDistanceAttenuation(distM, 460);
    const dopplerHigh = computeDopplerRatio(Math.abs(closingSpeedMs));
    const dopplerLow = computeDopplerRatio(-Math.abs(closingSpeedMs));

    const buf = this.buffers.get('jetFlyby');
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.setValueAtTime(Math.min(1.55, Math.max(0.75, dopplerHigh * 0.92)), t);
      src.playbackRate.exponentialRampToValueAtTime(Math.min(1.15, Math.max(0.58, dopplerLow * 0.96)), t + 1.85);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.74 * atten.gain, t + 0.32);
      g.gain.exponentialRampToValueAtTime(0.001, t + 2.2);

      if (this.ctx.createStereoPanner) {
        const panner = this.ctx.createStereoPanner();
        const clampedPan = Math.max(-0.92, Math.min(0.92, pan));
        panner.pan.setValueAtTime(clampedPan, t);
        panner.pan.linearRampToValueAtTime(-clampedPan * 0.8, t + 1.45);
        src.connect(g).connect(panner).connect(this.sfxBus);
      } else {
        src.connect(g).connect(this.sfxBus);
      }

      if (this.valleyConvolver) {
        const rs = this.ctx.createGain();
        rs.gain.value = 0.32;
        g.connect(rs).connect(this.valleyConvolver);
      }
      src.start(t, 0.25, 2.3);
      return;
    }

    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(620 * dopplerHigh, t);
    flt.frequency.exponentialRampToValueAtTime(240 * dopplerLow, t + 0.72);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32 * atten.gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.78);
    src.connect(flt).connect(g).connect(this.sfxBus);
    src.start(t, Math.random(), 0.8);
  }

  public playMechanicalFoley(kind: MechanicalFoleyKind): void {
    if (!this.ctx || !this.avionicsBus || !this.sfxBus || !this.noiseBuffer || this.mix.muted) return;
    const t = this.ctx.currentTime;

    if (kind === 'switch') {
      // Crisp Su-30MKI metallic toggle detent double-click
      this.playAvionicsTone(1920, 0.018, 0.085, 'triangle', 760);
      this.playAvionicsTone(3400, 0.008, 0.045, 'square', 1400);
      return;
    }

    if (kind === 'guard') {
      // Spring-loaded crimson safety guard cover flip snap
      this.playAvionicsTone(980, 0.024, 0.095, 'triangle', 410);
      this.playAvionicsTone(2650, 0.012, 0.06, 'sawtooth', 1200);
      const snap = this.ctx.createBufferSource();
      snap.buffer = this.noiseBuffer;
      const sFlt = this.ctx.createBiquadFilter();
      sFlt.type = 'bandpass';
      sFlt.frequency.setValueAtTime(1650, t);
      sFlt.Q.value = 3.2;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.11, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      snap.connect(sFlt).connect(sg).connect(this.avionicsBus);
      snap.start(t, 0.1, 0.05);
      return;
    }

    if (kind === 'rotary') {
      // Heavy knurled Russian rotary selector ker-clunk
      this.playAvionicsTone(340, 0.032, 0.11, 'triangle', 145);
      this.playAvionicsTone(1580, 0.012, 0.06, 'square', 890);
      return;
    }

    if (kind === 'mfd') {
      // Tactile Samtel MFD bezel OSB micro-switch chirp
      this.playAvionicsTone(2480, 0.011, 0.055, 'sine', 1750);
      return;
    }

    if (kind === 'detent') {
      // Physical throttle rail MIL / Afterburner gate metallic latch
      this.playAvionicsTone(210, 0.045, 0.14, 'triangle', 88);
      this.playAvionicsTone(1120, 0.016, 0.07, 'square', 520);
      return;
    }

    if (kind === 'apu') {
      // Rising TA-14 APU turbine spool whine + pneumatic air-start hiss
      const whine = this.ctx.createOscillator();
      whine.type = 'sawtooth';
      whine.frequency.setValueAtTime(340, t);
      whine.frequency.exponentialRampToValueAtTime(1820, t + 1.35);
      const wFlt = this.ctx.createBiquadFilter();
      wFlt.type = 'bandpass';
      wFlt.frequency.setValueAtTime(600, t);
      wFlt.frequency.exponentialRampToValueAtTime(2200, t + 1.35);
      wFlt.Q.value = 4.5;
      const wg = this.ctx.createGain();
      wg.gain.setValueAtTime(0.001, t);
      wg.gain.linearRampToValueAtTime(0.065, t + 0.25);
      wg.gain.exponentialRampToValueAtTime(0.001, t + 1.45);
      whine.connect(wFlt).connect(wg).connect(this.avionicsBus);
      whine.start(t);
      whine.stop(t + 1.48);

      const hiss = this.ctx.createBufferSource();
      hiss.buffer = this.noiseBuffer;
      const hFlt = this.ctx.createBiquadFilter();
      hFlt.type = 'bandpass';
      hFlt.frequency.setValueAtTime(1200, t);
      const hg = this.ctx.createGain();
      hg.gain.setValueAtTime(0.001, t);
      hg.gain.linearRampToValueAtTime(0.075, t + 0.2);
      hg.gain.exponentialRampToValueAtTime(0.001, t + 1.25);
      hiss.connect(hFlt).connect(hg).connect(this.avionicsBus);
      hiss.start(t, 0.3, 1.3);
      return;
    }

    if (kind === 'canopy') {
      // Pneumatic Sukhoi bubble canopy actuator + locking seal thud
      const hiss = this.ctx.createBufferSource();
      hiss.buffer = this.noiseBuffer;
      const cFlt = this.ctx.createBiquadFilter();
      cFlt.type = 'bandpass';
      cFlt.frequency.setValueAtTime(760, t);
      cFlt.frequency.exponentialRampToValueAtTime(340, t + 0.72);
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.001, t);
      cg.gain.linearRampToValueAtTime(0.11, t + 0.08);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.76);
      hiss.connect(cFlt).connect(cg).connect(this.avionicsBus);
      hiss.start(t, 0.15, 0.8);

      const lock = this.ctx.createOscillator();
      lock.type = 'sine';
      lock.frequency.setValueAtTime(135, t + 0.56);
      lock.frequency.exponentialRampToValueAtTime(48, t + 0.68);
      const lg = this.ctx.createGain();
      lg.gain.setValueAtTime(0.18, t + 0.56);
      lg.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
      lock.connect(lg).connect(this.avionicsBus);
      lock.start(t + 0.56);
      lock.stop(t + 0.72);
      return;
    }

    if (kind === 'eject') {
      // K-36DM pyrotechnic canopy jettison & rocket catapult blast
      const boom = this.ctx.createOscillator();
      boom.type = 'sawtooth';
      boom.frequency.setValueAtTime(140, t);
      boom.frequency.exponentialRampToValueAtTime(28, t + 0.42);
      const bg = this.ctx.createGain();
      bg.gain.setValueAtTime(0.45, t);
      bg.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
      boom.connect(bg).connect(this.sfxBus);
      boom.start(t);
      boom.stop(t + 0.5);

      const rocket = this.ctx.createBufferSource();
      rocket.buffer = this.noiseBuffer;
      const rFlt = this.ctx.createBiquadFilter();
      rFlt.type = 'bandpass';
      rFlt.frequency.setValueAtTime(1600, t);
      rFlt.frequency.exponentialRampToValueAtTime(420, t + 0.95);
      const rg = this.ctx.createGain();
      rg.gain.setValueAtTime(0.42, t);
      rg.gain.exponentialRampToValueAtTime(0.001, t + 1.0);
      rocket.connect(rFlt).connect(rg).connect(this.sfxBus);
      rocket.start(t, 0.05, 1.05);
      return;
    }

    if (kind === 'catapult') {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(1450, t);
      flt.frequency.exponentialRampToValueAtTime(400, t + 1.1);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.36, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.15);
      src.connect(flt).connect(g).connect(this.sfxBus);
      src.start(t, 0.2, 1.2);

      const slam = this.ctx.createOscillator();
      slam.type = 'sine';
      slam.frequency.setValueAtTime(98, t);
      slam.frequency.exponentialRampToValueAtTime(30, t + 0.18);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.42, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      slam.connect(sg).connect(this.sfxBus);
      slam.start(t);
      slam.stop(t + 0.24);
      return;
    }

    // Hydraulic actuator servo whir + mechanical lock clunk (gear / flaps / airbrake)
    const dur = kind === 'gear' ? 0.68 : kind === 'flaps' ? 0.4 : 0.3;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    const baseHz = kind === 'gear' ? 155 : kind === 'flaps' ? 235 : 205;
    osc.frequency.setValueAtTime(baseHz, t);
    osc.frequency.linearRampToValueAtTime(baseHz * 1.26, t + dur * 0.55);
    osc.frequency.linearRampToValueAtTime(baseHz * 0.85, t + dur);

    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = 480;
    flt.Q.value = 2.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.08, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(flt).connect(g).connect(this.avionicsBus);
    osc.start(t);
    osc.stop(t + dur + 0.02);

    // Hydraulic lock detent thud at end of gear/flap travel
    const thud = this.ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(110, t + dur * 0.85);
    thud.frequency.exponentialRampToValueAtTime(42, t + dur * 0.85 + 0.07);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.14, t + dur * 0.85);
    tg.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.85 + 0.08);
    thud.connect(tg).connect(this.avionicsBus);
    thud.start(t + dur * 0.85);
    thud.stop(t + dur * 0.85 + 0.09);
  }

  public playRearmChime(): void {
    this.playAvionicsTone(660, 0.1, 0.1, 'triangle');
    window.setTimeout(() => this.playAvionicsTone(880, 0.1, 0.1, 'triangle'), 95);
    window.setTimeout(() => this.playAvionicsTone(1320, 0.17, 0.1, 'triangle'), 190);
  }

  public dispose(): void {
    this.wsoClient.disconnect();
    this.stopMusicDecks();
    if (this.bannerTimer !== null) {
      window.clearTimeout(this.bannerTimer);
      this.bannerTimer = null;
    }
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // ignore
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}
