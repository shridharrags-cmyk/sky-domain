/**
 * Multi-Aircraft Real-Time Physical Aero & Exhaust Acoustics AudioWorkletProcessor
 *
 * Synthesizes three physical aircraft-specific acoustic phenomena sample-accurately on the audio thread:
 * 1. Supersonic Afterburner Shock-Cell Crackle: asymmetric pressure N-waves tailored per engine
 *    (suppressed on subsonic non-AB airframes like A-10C & B-2, amplified on quad-burner Tu-160 & B-1B).
 * 2. Aerodynamic Wing-Root AoA Vortex Buffet & Transonic Compressibility Flutter.
 * 3. Signature Duct/Rotor Acoustic Resonance & Multi-Engine Phase Beating:
 *    - F-22A S-duct vocalic Raptor howl (~430 Hz)
 *    - A-10C GE TF34 high-bypass fan-blade whistle (~2180 Hz)
 *    - PW-Mk.I Cordium harmonic shimmer (~660 Hz)
 *    - Tu-160 / B-1B / B-2 quad-engine low-frequency sub-harmonic phase beating (42–60 Hz)
 */
class JetPhysicsProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'afterburner', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'aftDirectivity', defaultValue: 0.5, minValue: 0, maxValue: 1.8, automationRate: 'k-rate' },
      { name: 'buffet', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'mach', defaultValue: 0.3, minValue: 0, maxValue: 2.5, automationRate: 'k-rate' },
      { name: 'inCockpit', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'throttle', defaultValue: 0.5, minValue: 0, maxValue: 1.2, automationRate: 'k-rate' },
      // Per-aircraft acoustic signature parameters
      { name: 'crackleGain', defaultValue: 1.0, minValue: 0, maxValue: 2.0, automationRate: 'k-rate' },
      { name: 'cracklePitch', defaultValue: 1.0, minValue: 0.4, maxValue: 1.8, automationRate: 'k-rate' },
      { name: 'howlFreqHz', defaultValue: 1350, minValue: 150, maxValue: 3400, automationRate: 'k-rate' },
      { name: 'howlGain', defaultValue: 0.0, minValue: 0, maxValue: 0.35, automationRate: 'k-rate' },
      { name: 'subBeatHz', defaultValue: 52, minValue: 28, maxValue: 120, automationRate: 'k-rate' },
      { name: 'subBeatGain', defaultValue: 0.0, minValue: 0, maxValue: 0.45, automationRate: 'k-rate' },
    ];
  }

  constructor() {
    super();
    this.seed = 0x1a2b3c4d;
    this.crackleEnvL = 0;
    this.crackleEnvR = 0;
    this.crackleRarefL = 0;
    this.crackleRarefR = 0;
    this.lpCrackleL = 0;
    this.lpCrackleR = 0;
    this.buffetLp1 = 0;
    this.buffetLp2 = 0;
    this.buffetPhase = 0;
    this.howlPhaseA = 0;
    this.howlPhaseB = 0;
    this.subPhaseA = 0;
    this.subPhaseB = 0;
    this.dcPrevL = 0;
    this.dcPrevR = 0;
    this.dcOutL = 0;
    this.dcOutR = 0;
  }

  nextRand() {
    let x = this.seed | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x;
    return (x >>> 0) / 4294967296;
  }

  process(_inputs, outputs, parameters) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const outL = output[0];
    const outR = output[1] || output[0];
    const len = outL.length;

    const ab = parameters.afterburner[0];
    const aft = parameters.aftDirectivity[0];
    const buffet = parameters.buffet[0];
    const mach = parameters.mach[0];
    const inCockpit = parameters.inCockpit[0];
    const throttle = parameters.throttle[0];
    const crackleGain = parameters.crackleGain[0];
    const cracklePitch = parameters.cracklePitch[0];
    const howlFreqHz = parameters.howlFreqHz[0];
    const howlGain = parameters.howlGain[0];
    const subBeatHz = parameters.subBeatHz[0];
    const subBeatGain = parameters.subBeatGain[0];

    const crackleIntensity = ab * crackleGain * Math.max(0.12, aft) * (1.0 - inCockpit * 0.55);
    const transonicBoost = Math.exp(-Math.pow((mach - 0.99) / 0.065, 2)) * 0.45;
    const totalBuffet = Math.min(1.0, buffet + transonicBoost * 0.55);

    const impulseRate = ((45 + ab * 140) * cracklePitch) / sampleRate;
    const hfAlpha = Math.min(0.72, (inCockpit > 0.5 ? 0.14 : 0.46) * cracklePitch);
    const buffetFreq = 18 + totalBuffet * 26 + transonicBoost * 18;
    const phaseInc = (2 * Math.PI * buffetFreq) / sampleRate;

    const thrScale = 0.72 + throttle * 0.42;
    const howlIncA = (2 * Math.PI * howlFreqHz * thrScale) / sampleRate;
    const howlIncB = (2 * Math.PI * (howlFreqHz * 1.498) * thrScale) / sampleRate;
    const subIncA = (2 * Math.PI * subBeatHz * (0.85 + throttle * 0.25)) / sampleRate;
    const subIncB = (2 * Math.PI * (subBeatHz * (0.85 + throttle * 0.25) + 2.6) ) / sampleRate;
    const cockpitMul = 1.0 - inCockpit * 0.36;

    for (let i = 0; i < len; i++) {
      let sigL = 0;
      let sigR = 0;

      // 1. Non-linear Shock-Cell Crackle (asymmetric N-waves)
      if (crackleIntensity > 0.015) {
        const rL = this.nextRand();
        const rR = this.nextRand();
        if (rL < impulseRate) {
          const amp = (0.45 + 0.55 * this.nextRand()) * crackleIntensity;
          this.crackleEnvL += amp * 0.95;
          this.crackleRarefL += amp * 0.36;
        }
        if (rR < impulseRate) {
          const amp = (0.45 + 0.55 * this.nextRand()) * crackleIntensity;
          this.crackleEnvR += amp * 0.95;
          this.crackleRarefR += amp * 0.36;
        }

        this.crackleEnvL *= 0.86;
        this.crackleEnvR *= 0.86;
        this.crackleRarefL *= 0.965;
        this.crackleRarefR *= 0.965;

        const rawL = Math.tanh((this.crackleEnvL - this.crackleRarefL * 0.52) * 1.7);
        const rawR = Math.tanh((this.crackleEnvR - this.crackleRarefR * 0.52) * 1.7);

        this.lpCrackleL += hfAlpha * (rawL - this.lpCrackleL);
        this.lpCrackleR += hfAlpha * (rawR - this.lpCrackleR);

        sigL += this.lpCrackleL * 0.34;
        sigR += this.lpCrackleR * 0.34;
      }

      // 2. Aerodynamic Wing-Root Vortex Buffet & Transonic Airframe Shake
      if (totalBuffet > 0.01) {
        const n = this.nextRand() * 2 - 1;
        this.buffetLp1 += 0.016 * (n - this.buffetLp1);
        this.buffetLp2 += 0.008 * (this.buffetLp1 - this.buffetLp2);
        this.buffetPhase += phaseInc;
        if (this.buffetPhase > 6.2831853) this.buffetPhase -= 6.2831853;

        const carrier = 0.65 + 0.35 * Math.sin(this.buffetPhase);
        const rum = Math.tanh(this.buffetLp2 * 7.5) * carrier * totalBuffet * 0.34;
        sigL += rum;
        sigR += rum * 0.96;
      }

      // 3. Aircraft Signature S-Duct Howl / Fan Whistle / Cordium Harmonic
      if (howlGain > 0.002) {
        this.howlPhaseA += howlIncA;
        this.howlPhaseB += howlIncB;
        if (this.howlPhaseA > 6.2831853) this.howlPhaseA -= 6.2831853;
        if (this.howlPhaseB > 6.2831853) this.howlPhaseB -= 6.2831853;
        const jitter = 0.92 + 0.08 * (this.nextRand() * 2 - 1);
        const hL = (Math.sin(this.howlPhaseA) * 0.72 + Math.sin(this.howlPhaseB) * 0.28) * jitter;
        const hR = (Math.sin(this.howlPhaseA + 0.45) * 0.72 + Math.sin(this.howlPhaseB + 0.85) * 0.28) * jitter;
        const hAmt = howlGain * (0.35 + throttle * 0.65) * cockpitMul;
        sigL += hL * hAmt;
        sigR += hR * hAmt;
      }

      // 4. Multi-Engine Quad/Heavy Sub-Harmonic Phase Beating (Tu-160, B-1B, B-2, PW-Mk.I)
      if (subBeatGain > 0.002) {
        this.subPhaseA += subIncA;
        this.subPhaseB += subIncB;
        if (this.subPhaseA > 6.2831853) this.subPhaseA -= 6.2831853;
        if (this.subPhaseB > 6.2831853) this.subPhaseB -= 6.2831853;
        const sL = (Math.sin(this.subPhaseA) + Math.sin(this.subPhaseB) * 0.85) * 0.5;
        const sR = (Math.sin(this.subPhaseA + 0.25) + Math.sin(this.subPhaseB - 0.25) * 0.85) * 0.5;
        const sAmt = subBeatGain * (0.45 + throttle * 0.55 + ab * 0.35) * cockpitMul;
        sigL += Math.tanh(sL * 1.4) * sAmt;
        sigR += Math.tanh(sR * 1.4) * sAmt;
      }

      // DC blocker (20Hz high-pass) to guarantee zero DC offset on master bus
      this.dcOutL = sigL - this.dcPrevL + 0.997 * this.dcOutL;
      this.dcPrevL = sigL;
      this.dcOutR = sigR - this.dcPrevR + 0.997 * this.dcOutR;
      this.dcPrevR = sigR;

      outL[i] = this.dcOutL;
      if (outR !== outL) outR[i] = this.dcOutR;
    }

    return true;
  }
}

registerProcessor('jet-physics-processor', JetPhysicsProcessor);
