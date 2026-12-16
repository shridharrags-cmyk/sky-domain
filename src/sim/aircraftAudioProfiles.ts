import type { AircraftId } from './types';

export interface AircraftAudioProfile {
  id: AircraftId;
  signatureLabel: string;
  hasAfterburner: boolean;
  stems: {
    intake: string;
    core: string;
    exhaust: string;
    ab: string;
    cannon: string;
  };
  /** Playback rate multipliers applied on top of throttle curves */
  rateMult: {
    intake: number;
    core: number;
    exhaust: number;
    ab: number;
  };
  /** Filter cutoff multipliers for real-time sculpting */
  cutoffMult: {
    intake: number;
    core: number;
    exhaust: number;
    ab: number;
  };
  /** Layer balance multipliers */
  gainMult: {
    intake: number;
    core: number;
    exhaust: number;
    ab: number;
  };
  /** Real-time AudioWorklet signature parameters */
  worklet: {
    crackleGain: number;
    cracklePitch: number;
    howlFreqHz: number;
    howlGain: number;
    subBeatHz: number;
    subBeatGain: number;
  };
  /** Cannon acoustic character & cockpit mount pan (-1 left .. +1 right) */
  cannon: {
    baseRate: number;
    jitter: number;
    cockpitPan: number;
    gain: number;
    boltStartHz: number;
    boltEndHz: number;
    boltGain: number;
  };
  /** Afterburner ignition combustion chamber thump */
  abIgnition: {
    startHz: number;
    endHz: number;
    gain: number;
    filterHz: number;
  };
}

function planeStems(id: AircraftId) {
  return {
    intake: `/audio/sfx/planes/${id}/intake.mp3`,
    core: `/audio/sfx/planes/${id}/core.mp3`,
    exhaust: `/audio/sfx/planes/${id}/exhaust.mp3`,
    ab: `/audio/sfx/planes/${id}/ab.mp3`,
    cannon: `/audio/sfx/planes/${id}/cannon.mp3`,
  };
}

export const AIRCRAFT_AUDIO_PROFILES: Record<AircraftId, AircraftAudioProfile> = {
  su30mki: {
    id: 'su30mki',
    signatureLabel: 'Twin Saturn AL-31FP TVC · GSh-30-1 30mm',
    hasAfterburner: true,
    stems: planeStems('su30mki'),
    rateMult: { intake: 1.0, core: 1.0, exhaust: 1.0, ab: 1.0 },
    cutoffMult: { intake: 1.0, core: 1.0, exhaust: 1.0, ab: 1.0 },
    gainMult: { intake: 1.05, core: 1.0, exhaust: 1.0, ab: 1.05 },
    worklet: {
      crackleGain: 1.05,
      cracklePitch: 1.0,
      howlFreqHz: 1360,
      howlGain: 0.028,
      subBeatHz: 54,
      subBeatGain: 0.04,
    },
    cannon: {
      baseRate: 1.0,
      jitter: 0.06,
      cockpitPan: 0.28,
      gain: 1.0,
      boltStartHz: 145,
      boltEndHz: 48,
      boltGain: 0.18,
    },
    abIgnition: { startHz: 84, endHz: 28, gain: 0.46, filterHz: 1400 },
  },

  su27: {
    id: 'su27',
    signatureLabel: 'Twin Saturn AL-31F Raw · GSh-30-1 30mm',
    hasAfterburner: true,
    stems: planeStems('su27'),
    rateMult: { intake: 1.06, core: 1.05, exhaust: 1.04, ab: 1.04 },
    cutoffMult: { intake: 1.18, core: 1.15, exhaust: 1.1, ab: 1.15 },
    gainMult: { intake: 1.16, core: 0.96, exhaust: 0.98, ab: 1.0 },
    worklet: {
      crackleGain: 1.0,
      cracklePitch: 1.14,
      howlFreqHz: 1680,
      howlGain: 0.04,
      subBeatHz: 60,
      subBeatGain: 0.02,
    },
    cannon: {
      baseRate: 1.05,
      jitter: 0.07,
      cockpitPan: 0.26,
      gain: 0.98,
      boltStartHz: 162,
      boltEndHz: 54,
      boltGain: 0.17,
    },
    abIgnition: { startHz: 94, endHz: 32, gain: 0.42, filterHz: 1650 },
  },

  f14b: {
    id: 'f14b',
    signatureLabel: 'Twin GE F110-GE-400 Deep Growl · M61A1 Vulcan 20mm',
    hasAfterburner: true,
    stems: planeStems('f14b'),
    rateMult: { intake: 0.92, core: 0.9, exhaust: 0.92, ab: 0.94 },
    cutoffMult: { intake: 0.78, core: 0.82, exhaust: 0.84, ab: 0.88 },
    gainMult: { intake: 0.92, core: 1.18, exhaust: 1.16, ab: 1.12 },
    worklet: {
      crackleGain: 1.15,
      cracklePitch: 0.82,
      howlFreqHz: 265,
      howlGain: 0.036,
      subBeatHz: 46,
      subBeatGain: 0.11,
    },
    cannon: {
      baseRate: 1.0,
      jitter: 0.03,
      cockpitPan: -0.22, // M61A1 mounted port side of Tomcat nose
      gain: 0.92,
      boltStartHz: 210,
      boltEndHz: 92,
      boltGain: 0.12,
    },
    abIgnition: { startHz: 68, endHz: 24, gain: 0.56, filterHz: 1100 },
  },

  f18f: {
    id: 'f18f',
    signatureLabel: 'Twin GE F414-GE-400 Raspy Howl · M61A2 Vulcan 20mm',
    hasAfterburner: true,
    stems: planeStems('f18f'),
    rateMult: { intake: 1.08, core: 1.07, exhaust: 1.06, ab: 1.08 },
    cutoffMult: { intake: 1.25, core: 1.22, exhaust: 1.18, ab: 1.24 },
    gainMult: { intake: 1.15, core: 1.02, exhaust: 1.04, ab: 1.06 },
    worklet: {
      crackleGain: 1.08,
      cracklePitch: 1.22,
      howlFreqHz: 1060,
      howlGain: 0.048,
      subBeatHz: 66,
      subBeatGain: 0.03,
    },
    cannon: {
      baseRate: 1.04,
      jitter: 0.03,
      cockpitPan: 0.0, // Centerline nose M61A2
      gain: 0.9,
      boltStartHz: 240,
      boltEndHz: 108,
      boltGain: 0.11,
    },
    abIgnition: { startHz: 98, endHz: 34, gain: 0.44, filterHz: 1800 },
  },

  pwmk1: {
    id: 'pwmk1',
    signatureLabel: 'Twin Cordium-Hybrid Turbofans · EM-30 Rail-Rotary',
    hasAfterburner: true,
    stems: planeStems('pwmk1'),
    rateMult: { intake: 1.12, core: 1.04, exhaust: 1.06, ab: 1.12 },
    cutoffMult: { intake: 1.35, core: 1.18, exhaust: 1.25, ab: 1.35 },
    gainMult: { intake: 1.18, core: 1.08, exhaust: 1.06, ab: 1.18 },
    worklet: {
      crackleGain: 1.32,
      cracklePitch: 1.38,
      howlFreqHz: 660,
      howlGain: 0.095,
      subBeatHz: 48,
      subBeatGain: 0.15,
    },
    cannon: {
      baseRate: 1.0,
      jitter: 0.04,
      cockpitPan: 0.0,
      gain: 1.06,
      boltStartHz: 320,
      boltEndHz: 52,
      boltGain: 0.2,
    },
    abIgnition: { startHz: 120, endHz: 30, gain: 0.58, filterHz: 2400 },
  },

  f22: {
    id: 'f22',
    signatureLabel: 'Twin P&W F119-PW-100 Raptor Howl · Internal M61A2',
    hasAfterburner: true,
    stems: planeStems('f22'),
    rateMult: { intake: 0.98, core: 0.96, exhaust: 0.95, ab: 0.98 },
    cutoffMult: { intake: 0.86, core: 0.9, exhaust: 0.92, ab: 0.96 },
    gainMult: { intake: 1.22, core: 1.08, exhaust: 1.08, ab: 1.08 },
    worklet: {
      crackleGain: 0.98,
      cracklePitch: 0.92,
      howlFreqHz: 418, // Signature F-22 S-duct vocalic howl!
      howlGain: 0.115,
      subBeatHz: 52,
      subBeatGain: 0.08,
    },
    cannon: {
      baseRate: 1.0,
      jitter: 0.03,
      cockpitPan: 0.24, // Starboard internal gun bay
      gain: 0.88,
      boltStartHz: 195,
      boltEndHz: 84,
      boltGain: 0.14,
    },
    abIgnition: { startHz: 76, endHz: 26, gain: 0.5, filterHz: 1250 },
  },

  a10: {
    id: 'a10',
    signatureLabel: 'Twin GE TF34-GE-100 High-Bypass Whistle · GAU-8/A 30mm BRRRRT',
    hasAfterburner: false,
    stems: planeStems('a10'),
    rateMult: { intake: 1.04, core: 1.02, exhaust: 0.95, ab: 0.95 },
    cutoffMult: { intake: 1.45, core: 1.12, exhaust: 0.72, ab: 0.65 },
    gainMult: { intake: 1.38, core: 0.95, exhaust: 0.72, ab: 0.18 },
    worklet: {
      crackleGain: 0.0, // Subsonic high-bypass turbofans NEVER crackle!
      cracklePitch: 0.7,
      howlFreqHz: 2160, // Unmistakable A-10 TF34 fan-blade whistle!
      howlGain: 0.085,
      subBeatHz: 58,
      subBeatGain: 0.03,
    },
    cannon: {
      baseRate: 1.0,
      jitter: 0.025,
      cockpitPan: 0.0, // Centerline GAU-8 under pilot's titanium bathtub!
      gain: 1.24,
      boltStartHz: 82, // Deep titanium hull shudder
      boltEndHz: 34,
      boltGain: 0.34,
    },
    abIgnition: { startHz: 60, endHz: 36, gain: 0.0, filterHz: 600 },
  },

  b2: {
    id: 'b2',
    signatureLabel: 'Quad GE F118-GE-100 Muffled Stealth Drone · Rotary Bomb Bay',
    hasAfterburner: false,
    stems: planeStems('b2'),
    rateMult: { intake: 0.86, core: 0.84, exhaust: 0.82, ab: 0.84 },
    cutoffMult: { intake: 0.55, core: 0.52, exhaust: 0.48, ab: 0.42 },
    gainMult: { intake: 0.52, core: 0.82, exhaust: 0.68, ab: 0.14 },
    worklet: {
      crackleGain: 0.0, // Buried non-AB stealth exhausts — zero crackle
      cracklePitch: 0.6,
      howlFreqHz: 180,
      howlGain: 0.022,
      subBeatHz: 58, // Eerie quad-core low sub-harmonic stealth hum
      subBeatGain: 0.18,
    },
    cannon: {
      baseRate: 0.95,
      jitter: 0.04,
      cockpitPan: 0.0,
      gain: 0.96,
      boltStartHz: 72,
      boltEndHz: 28,
      boltGain: 0.24,
    },
    abIgnition: { startHz: 52, endHz: 28, gain: 0.0, filterHz: 480 },
  },

  tu160: {
    id: 'tu160',
    signatureLabel: 'Quad Kuznetsov NK-32 Thunderwall · Heavy 30mm Defense Turret',
    hasAfterburner: true,
    stems: planeStems('tu160'),
    rateMult: { intake: 0.88, core: 0.84, exhaust: 0.85, ab: 0.88 },
    cutoffMult: { intake: 0.82, core: 0.78, exhaust: 0.84, ab: 0.92 },
    gainMult: { intake: 1.05, core: 1.28, exhaust: 1.32, ab: 1.36 },
    worklet: {
      crackleGain: 1.65, // Colossal 4× 245kN supersonic crackle storm
      cracklePitch: 0.74,
      howlFreqHz: 240,
      howlGain: 0.032,
      subBeatHz: 42, // Earth-shaking quad-engine phase beat
      subBeatGain: 0.26,
    },
    cannon: {
      baseRate: 0.94,
      jitter: 0.05,
      cockpitPan: 0.0,
      gain: 1.12,
      boltStartHz: 112,
      boltEndHz: 36,
      boltGain: 0.24,
    },
    abIgnition: { startHz: 58, endHz: 21, gain: 0.72, filterHz: 960 },
  },

  b1b: {
    id: 'b1b',
    signatureLabel: 'Quad GE F101-GE-102 Bone Tearing Roar · Heavy Penetrator Pod',
    hasAfterburner: true,
    stems: planeStems('b1b'),
    rateMult: { intake: 0.94, core: 0.92, exhaust: 0.92, ab: 0.96 },
    cutoffMult: { intake: 0.96, core: 0.92, exhaust: 1.04, ab: 1.12 },
    gainMult: { intake: 1.08, core: 1.24, exhaust: 1.28, ab: 1.38 },
    worklet: {
      crackleGain: 1.72, // Legendary B-1B tearing shock-diamond rip
      cracklePitch: 0.9,
      howlFreqHz: 520,
      howlGain: 0.052,
      subBeatHz: 56, // Quad F101 low-altitude chest punch
      subBeatGain: 0.24,
    },
    cannon: {
      baseRate: 0.98,
      jitter: 0.05,
      cockpitPan: 0.0,
      gain: 1.08,
      boltStartHz: 128,
      boltEndHz: 42,
      boltGain: 0.22,
    },
    abIgnition: { startHz: 66, endHz: 23, gain: 0.68, filterHz: 1220 },
  },
};

export function getAircraftAudioProfile(id: AircraftId): AircraftAudioProfile {
  return AIRCRAFT_AUDIO_PROFILES[id] ?? AIRCRAFT_AUDIO_PROFILES.su30mki;
}
