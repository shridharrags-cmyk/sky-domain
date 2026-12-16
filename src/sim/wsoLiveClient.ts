/**
 * Gemini 3.8 Live Push-to-Talk WSO Backseater ("Garuda-2") Browser Client
 *
 * Strictly follows Gemini Live API audio contracts:
 * - Separate 16 kHz AudioContext for microphone PCM capture (audio/pcm;rate=16000)
 * - Separate 24 kHz AudioContext for gapless nextStartTime playback of model output
 * - Authentic Su-30MKI cockpit helmet VHF/UHF radio bandpass + clipper + squelch DSP
 * - Clean barge-in interruption handling and strict Push-to-Talk mic gating
 */

export type WsoLiveStatus =
  | 'disconnected'
  | 'connecting'
  | 'ready'
  | 'transmitting'
  | 'speaking'
  | 'error';

export interface WsoLiveSnapshot {
  status: WsoLiveStatus;
  lastTranscript: string;
  errorMessage: string | null;
}

function float32ToInt16Base64(float32: Float32Array): string {
  const buf = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64Pcm24kToFloat32(b64: string): Float32Array<ArrayBuffer> {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(len / 2);
  const out = new Float32Array(new ArrayBuffer(sampleCount * 4));
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

function makeRadioClipperCurve(): Float32Array<ArrayBuffer> {
  const n = 2048;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    // Asymmetric military VHF/UHF carbon-mic / helmet intercom saturation
    curve[i] = Math.tanh(x * 2.4 + 0.06 * x * x);
  }
  return curve;
}

export class WsoLiveClient {
  private ws: WebSocket | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private outputBus: GainNode | null = null;
  private micStream: MediaStream | null = null;
  private micProcessor: ScriptProcessorNode | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;

  private activeSources: AudioBufferSourceNode[] = [];
  private nextStartTime = 0;
  private speakingResetTimer: number | null = null;

  private status: WsoLiveStatus = 'disconnected';
  private lastTranscript = '';
  private errorMessage: string | null = null;
  private transmitting = false;
  private radioGain = 0.85;
  private onStateChange?: (snap: WsoLiveSnapshot) => void;
  private onSpeakingActivity?: (speaking: boolean) => void;

  constructor(opts?: {
    onStateChange?: (snap: WsoLiveSnapshot) => void;
    onSpeakingActivity?: (speaking: boolean) => void;
  }) {
    this.onStateChange = opts?.onStateChange;
    this.onSpeakingActivity = opts?.onSpeakingActivity;
  }

  public getSnapshot(): WsoLiveSnapshot {
    return {
      status: this.status,
      lastTranscript: this.lastTranscript,
      errorMessage: this.errorMessage,
    };
  }

  public setGain(gain: number): void {
    this.radioGain = Math.max(0, Math.min(1.5, gain));
    if (this.outputBus && this.outputCtx) {
      this.outputBus.gain.setTargetAtTime(this.radioGain, this.outputCtx.currentTime, 0.03);
    }
  }

  private emit(): void {
    this.onStateChange?.(this.getSnapshot());
  }

  private ensureOutputChain(): AudioContext {
    if (!this.outputCtx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      // 24 kHz dedicated context matching Gemini 3.8 Live native PCM output
      this.outputCtx = new AudioCtx({ sampleRate: 24000 });

      const hp = this.outputCtx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 320;
      hp.Q.value = 0.9;

      const lp = this.outputCtx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3150;
      lp.Q.value = 1.1;

      const presence = this.outputCtx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = 1650;
      presence.Q.value = 1.6;
      presence.gain.value = 4.2;

      const shaper = this.outputCtx.createWaveShaper();
      shaper.curve = makeRadioClipperCurve();
      shaper.oversample = '2x';

      const comp = this.outputCtx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 5.5;
      comp.attack.value = 0.004;
      comp.release.value = 0.09;

      const gain = this.outputCtx.createGain();
      gain.gain.value = this.radioGain;

      hp.connect(lp).connect(presence).connect(shaper).connect(comp).connect(gain).connect(this.outputCtx.destination);
      this.outputBus = gain;
      // Store entry node on outputBus via helper property
      (this.outputBus as unknown as { _entry: AudioNode })._entry = hp;
    }
    if (this.outputCtx.state === 'suspended') {
      this.outputCtx.resume().catch(() => {});
    }
    return this.outputCtx;
  }

  private playSquelchClick(isEnd = false): void {
    if (!this.outputCtx || !this.outputBus) return;
    const ctx = this.outputCtx;
    const entry = (this.outputBus as unknown as { _entry: AudioNode })._entry;
    const t = ctx.currentTime;
    const dur = isEnd ? 0.055 : 0.032;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) {
      const env = Math.sin((i / ch.length) * Math.PI);
      ch[i] = (Math.random() * 2 - 1) * 0.22 * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = 0.42;
    src.connect(g).connect(entry);
    src.start(t);

    if (isEnd) {
      // Crisp military UHF roger-beep chirp
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1420, t + 0.01);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.08, t + 0.01);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      osc.connect(og).connect(entry);
      osc.start(t + 0.01);
      osc.stop(t + 0.06);
    }
  }

  private clearPlaybackQueue(): void {
    for (const s of this.activeSources) {
      try {
        s.stop();
      } catch {
        // ignore
      }
    }
    this.activeSources = [];
    this.nextStartTime = 0;
    this.onSpeakingActivity?.(false);
  }

  private schedulePcm24kChunk(b64: string): void {
    const ctx = this.ensureOutputChain();
    const entry = (this.outputBus as unknown as { _entry: AudioNode })._entry;
    const pcm = base64Pcm24kToFloat32(b64);
    if (pcm.length === 0) return;

    const audioBuf = ctx.createBuffer(1, pcm.length, 24000);
    audioBuf.copyToChannel(pcm, 0);

    const src = ctx.createBufferSource();
    src.buffer = audioBuf;
    src.connect(entry);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.02, this.nextStartTime);
    if (this.nextStartTime <= now) {
      this.playSquelchClick(false);
    }
    src.start(startAt);
    this.nextStartTime = startAt + audioBuf.duration;

    this.activeSources.push(src);
    src.onended = () => {
      this.activeSources = this.activeSources.filter((item) => item !== src);
    };

    if (!this.transmitting) {
      this.status = 'speaking';
      this.emit();
    }
    this.onSpeakingActivity?.(true);

    if (this.speakingResetTimer !== null) {
      window.clearTimeout(this.speakingResetTimer);
    }
    const remainingMs = Math.max(220, (this.nextStartTime - ctx.currentTime) * 1000 + 180);
    this.speakingResetTimer = window.setTimeout(() => {
      this.playSquelchClick(true);
      this.onSpeakingActivity?.(false);
      if (this.status === 'speaking') {
        this.status = this.ws?.readyState === WebSocket.OPEN ? 'ready' : 'disconnected';
        this.emit();
      }
    }, remainingMs);
  }

  public async connect(): Promise<void> {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.status = 'connecting';
    this.errorMessage = null;
    this.emit();
    this.ensureOutputChain();

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/api/wso-live`;

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;
      let settled = false;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            audio?: string;
            text?: string;
            message?: string;
          };
          if (msg.type === 'ready') {
            this.status = 'ready';
            this.errorMessage = null;
            this.emit();
            if (!settled) {
              settled = true;
              resolve();
            }
          } else if (msg.type === 'audio' && msg.audio) {
            this.schedulePcm24kChunk(msg.audio);
          } else if (msg.type === 'interrupted') {
            this.clearPlaybackQueue();
          } else if (msg.type === 'outputTranscript' && msg.text) {
            this.lastTranscript = `GARUDA-2: ${msg.text.trim()}`;
            this.emit();
          } else if (msg.type === 'error') {
            this.status = 'error';
            this.errorMessage = msg.message || 'WSO Live radio error.';
            this.emit();
            if (!settled) {
              settled = true;
              reject(new Error(this.errorMessage));
            }
          } else if (msg.type === 'closed') {
            this.status = 'disconnected';
            this.emit();
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onerror = () => {
        this.status = 'error';
        this.errorMessage = 'Unable to connect to WSO Live Intercom server.';
        this.emit();
        if (!settled) {
          settled = true;
          reject(new Error(this.errorMessage));
        }
      };

      ws.onclose = () => {
        this.transmitting = false;
        if (this.status !== 'error') {
          this.status = 'disconnected';
        }
        this.emit();
        if (!settled) {
          settled = true;
          reject(new Error(this.errorMessage || 'WSO Intercom disconnected.'));
        }
      };
    });
  }

  public async startTransmit(telemetryBrief: string): Promise<void> {
    if (this.transmitting) return;
    try {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        await this.connect();
      }
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

      if (!this.micStream) {
        this.micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            sampleRate: 16000,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      }

      if (!this.inputCtx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.inputCtx = new AudioCtx({ sampleRate: 16000 });
        this.micSource = this.inputCtx.createMediaStreamSource(this.micStream);
        this.micProcessor = this.inputCtx.createScriptProcessor(2048, 1, 1);
        const silentGain = this.inputCtx.createGain();
        silentGain.gain.value = 0;

        this.micProcessor.onaudioprocess = (ev) => {
          if (!this.transmitting || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
          const samples = ev.inputBuffer.getChannelData(0);
          const b64 = float32ToInt16Base64(samples);
          this.ws.send(JSON.stringify({ audio: b64 }));
        };

        this.micSource.connect(this.micProcessor);
        this.micProcessor.connect(silentGain);
        silentGain.connect(this.inputCtx.destination);
      }

      if (this.inputCtx.state === 'suspended') {
        await this.inputCtx.resume();
      }

      this.clearPlaybackQueue();
      this.playSquelchClick(false);
      this.ws.send(JSON.stringify({ telemetry: telemetryBrief }));
      this.transmitting = true;
      this.status = 'transmitting';
      this.errorMessage = null;
      this.emit();
    } catch (err) {
      this.transmitting = false;
      this.status = 'error';
      this.errorMessage =
        err instanceof Error ? err.message : 'Microphone or WSO Live connection failed.';
      this.emit();
    }
  }

  public stopTransmit(): void {
    if (!this.transmitting) return;
    this.transmitting = false;
    this.playSquelchClick(true);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ turnEnd: true }));
      this.status = 'ready';
    } else {
      this.status = 'disconnected';
    }
    this.emit();
  }

  public disconnect(): void {
    this.transmitting = false;
    this.clearPlaybackQueue();
    if (this.speakingResetTimer !== null) {
      window.clearTimeout(this.speakingResetTimer);
      this.speakingResetTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    if (this.micProcessor) {
      this.micProcessor.onaudioprocess = null;
      this.micProcessor.disconnect();
      this.micProcessor = null;
    }
    if (this.micSource) {
      this.micSource.disconnect();
      this.micSource = null;
    }
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) track.stop();
      this.micStream = null;
    }
    if (this.inputCtx) {
      this.inputCtx.close().catch(() => {});
      this.inputCtx = null;
    }
    if (this.outputCtx) {
      this.outputCtx.close().catch(() => {});
      this.outputCtx = null;
      this.outputBus = null;
    }
    this.status = 'disconnected';
    this.emit();
  }
}
