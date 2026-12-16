import { GoogleGenAI, Modality } from '@google/genai';
import type { LiveServerMessage } from '@google/genai';

export interface GeminiApiErrorPayload {
  status: number;
  code: string;
  message: string;
}

const USER_AGENT_HEADERS = {
  'User-Agent': 'aistudio-build',
};

let cachedAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;
let cachedKeySignature = '';

function getApiKey(): string {
  return (process.env.GEMINI_API_KEY || '').trim();
}

export function isGeminiKeyConfigured(): boolean {
  return getApiKey().length > 0;
}

export function getGeminiClients(): { ai: GoogleGenAI; ttsAi: GoogleGenAI } {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw Object.assign(
      new Error(
        'Cloud AI Studio Audio requires a configured Gemini API key in Settings > Secrets. Local Studio Audio remains fully active.',
      ),
      { status: 503, code: 'API_KEY_NOT_CONFIGURED' },
    );
  }
  if (!cachedAi || !cachedTtsAi || cachedKeySignature !== apiKey) {
    cachedKeySignature = apiKey;
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: USER_AGENT_HEADERS,
      },
    });
    // Dedicated v1beta client required for Gemini 3.8 TTS speechMetadata & speechConfig
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: USER_AGENT_HEADERS,
      },
    });
  }
  return { ai: cachedAi, ttsAi: cachedTtsAi };
}

export function formatGeminiError(err: unknown, context: string): GeminiApiErrorPayload {
  const raw = err instanceof Error ? err.message : String(err);
  const statusHint =
    typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 0;
  const lower = raw.toLowerCase();

  if (statusHint === 503 || lower.includes('api_key_not_configured')) {
    return {
      status: 503,
      code: 'API_KEY_NOT_CONFIGURED',
      message: `${context}: Configure GEMINI_API_KEY in Settings > Secrets to use Cloud AI Studio Audio.`,
    };
  }
  if (statusHint === 403 || lower.includes('permission_denied') || lower.includes('api_key_invalid') || lower.includes('api key not valid')) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: `${context}: API key rejected or missing permission. Verify your key in Settings > Secrets.`,
    };
  }
  if (statusHint === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message: `${context}: Quota exceeded or paid tier required (Lyria 3 requires a billing-enabled API key in Settings > Secrets).`,
    };
  }
  if (statusHint === 404 || lower.includes('not_found')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message: `${context}: Requested Gemini audio model unavailable on this endpoint.`,
    };
  }
  return {
    status: statusHint >= 400 && statusHint < 600 ? statusHint : 502,
    code: 'UPSTREAM_ERROR',
    message: `${context}: Upstream Gemini audio service error.`,
  };
}

export type TacticalVoiceRole = 'rita' | 'awacs' | 'wingman' | 'dialogue';

export interface TtsPresetSpec {
  id: string;
  role: TacticalVoiceRole;
  text: string;
  style: string;
  voiceName: 'Kore' | 'Charon' | 'Fenrir' | 'Puck' | 'Zephyr';
  secondLine?: {
    speaker: string;
    text: string;
    style: string;
    voiceName: 'Kore' | 'Charon' | 'Fenrir' | 'Puck' | 'Zephyr';
  };
}

export const TACTICAL_TTS_PRESETS: Record<string, TtsPresetSpec> = {
  PULL_UP: {
    id: 'PULL_UP',
    role: 'rita',
    text: 'Terrain ahead. Pull up. Pull up.',
    style: 'Calm, crisp, slightly metallic Slavic-accented Russian RI-65 Betty/Rita fighter cockpit voice warning system, brisk and urgent',
    voiceName: 'Kore',
  },
  MISSILE: {
    id: 'MISSILE',
    role: 'rita',
    text: 'Missile launch! Break and deploy countermeasures!',
    style: 'Crisp, urgent Su-30MKI RI-65 cockpit voice alert, authoritative and fast',
    voiceName: 'Kore',
  },
  OVER_G: {
    id: 'OVER_G',
    role: 'rita',
    text: 'Limit angle of attack. Over G.',
    style: 'Measured, clinical Sukhoi RI-65 cockpit voice synthesizer, steady cadence',
    voiceName: 'Kore',
  },
  STALL: {
    id: 'STALL',
    role: 'rita',
    text: 'Speed low. Watch angle of attack.',
    style: 'Firm, clear Sukhoi cockpit warning voice, urgent but composed',
    voiceName: 'Kore',
  },
  SPLASH: {
    id: 'SPLASH',
    role: 'wingman',
    text: '<breath> Splash one! Good kill, Garuda One! Bandit down in flames!',
    style: 'Exhilarated Indian Air Force fighter pilot speaking through an oxygen mask over tactical UHF radio under high G',
    voiceName: 'Puck',
  },
  ACE_ALERT: {
    id: 'ACE_ALERT',
    role: 'awacs',
    text: 'All callsigns, AWACS Netra. Picture is hot! Hostile ace flight inbound bearing zero-nine-zero, angels twenty. Weapons free.',
    style: 'Commanding, razor-sharp Indian Air Force AWACS radar controller over military UHF radio, calm professionalism with tension',
    voiceName: 'Charon',
  },
  BINGO_FLARES: {
    id: 'BINGO_FLARES',
    role: 'wingman',
    text: '<gasp> Countermeasures bingo! Watch your six, lead!',
    style: 'Tense combat fighter pilot inside helmet oxygen mask during high-G dogfight',
    voiceName: 'Fenrir',
  },
  DOGFIGHT_CHATTER: {
    id: 'DOGFIGHT_CHATTER',
    role: 'dialogue',
    text: 'Netra: Garuda One, spike twelve o clock, twenty miles hot! <breath> Cleared to engage.',
    style: 'Commanding AWACS tactical air battle manager over crisp military radio',
    voiceName: 'Charon',
    secondLine: {
      speaker: 'GarudaTwo',
      text: 'GarudaTwo: Copy Netra, |yeah| tally two bandits! Master arm on, going burner!',
      style: 'Focused Indian Air Force WSO backseater over cockpit intercom with energetic resolve',
      voiceName: 'Fenrir',
    },
  },
};

export async function generateTacticalTts(input: {
  calloutId?: string;
  role?: TacticalVoiceRole;
  customText?: string;
  fastLite?: boolean;
}): Promise<{ audioBase64: string; mimeType: string; model: string; calloutId: string }> {
  const { ttsAi } = getGeminiClients();
  const preset = input.calloutId ? TACTICAL_TTS_PRESETS[input.calloutId] : undefined;

  if (!preset && !input.customText) {
    throw Object.assign(new Error('Invalid calloutId or empty text.'), { status: 400 });
  }

  // Dual-speaker tactical radio exchange using flagship gemini-3.8-flash-tts
  if (preset?.role === 'dialogue' && preset.secondLine) {
    const response = await ttsAi.models.generateContent({
      model: 'gemini-3.8-flash-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: preset.text,
              speechMetadata: {
                speaker: 'Netra',
                style: preset.style,
              },
            },
            {
              text: preset.secondLine.text,
              speechMetadata: {
                speaker: preset.secondLine.speaker,
                style: preset.secondLine.style,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: [
              {
                speaker: 'Netra',
                voiceConfig: { prebuiltVoiceConfig: { voiceName: preset.voiceName } },
              },
              {
                speaker: preset.secondLine.speaker,
                voiceConfig: { prebuiltVoiceConfig: { voiceName: preset.secondLine.voiceName } },
              },
            ],
          },
        },
      },
    });

    const data = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!data) {
      throw Object.assign(new Error('TTS model returned no audio data.'), { status: 502 });
    }
    return {
      audioBase64: data,
      mimeType: 'audio/wav',
      model: 'gemini-3.8-flash-tts',
      calloutId: preset.id,
    };
  }

  const useLite = Boolean(input.fastLite && !preset);
  const model = useLite ? 'gemini-3.8-flash-lite-tts' : 'gemini-3.8-flash-tts';
  const text = (preset ? preset.text : input.customText ?? '').trim().slice(0, 220);
  const role: TacticalVoiceRole = preset?.role ?? input.role ?? 'awacs';
  const style =
    preset?.style ??
    (role === 'rita'
      ? 'Calm, crisp Sukhoi Su-30MKI RI-65 cockpit voice alert system'
      : role === 'wingman'
        ? 'Focused fighter pilot speaking through oxygen mask over military radio'
        : 'Commanding Indian Air Force AWACS radar controller over military UHF radio');
  const voiceName = preset?.voiceName ?? (role === 'rita' ? 'Kore' : role === 'wingman' ? 'Puck' : 'Charon');

  const response = await ttsAi.models.generateContent({
    model,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text,
            speechMetadata: { style },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
    },
  });

  const data = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!data) {
    throw Object.assign(new Error('TTS model returned no audio data.'), { status: 502 });
  }
  return {
    audioBase64: data,
    mimeType: 'audio/wav',
    model,
    calloutId: preset?.id ?? 'CUSTOM',
  };
}

export type CombatMusicState = 'patrol' | 'dogfight' | 'ace';

const LYRIA_PROMPTS: Record<CombatMusicState, string> = {
  patrol:
    'Instrumental cinematic modern military aviation soundtrack in D minor at 128 BPM, inspired by Project Wingman and Ace Combat. Wide atmospheric low string swells, subtle sonar radar synth pulse, distant warm French horns, restrained tension over high Himalayan mountains at twilight, seamless loopable instrumental score, zero vocals.',
  dogfight:
    'Instrumental high-octane fighter jet dogfight combat soundtrack in D minor at 128 BPM, inspired by Project Wingman and Jose Pavli. Driving 16th-note analog bass synth ostinato, pounding taiko and orchestral war percussion, aggressive staccato low strings, urgent brass swells, soaring aerial combat energy, zero vocals.',
  ace:
    'Instrumental climactic boss-duel fighter jet ace squadron soundtrack in D minor at 128 BPM, inspired by Project Wingman Kings and Ace Combat Zero. Heroic soaring French horn and trumpet brass fanfare, furious hybrid orchestral strings and electric guitar harmonics, thunderous cinematic drums, monumental aerial showdown, zero vocals.',
};

export async function generateLyriaCombatStem(input: {
  combatState: CombatMusicState;
  proMode?: boolean;
}): Promise<{ audioBase64: string; mimeType: string; model: string; combatState: CombatMusicState; notes: string }> {
  const { ai } = getGeminiClients();
  const prompt = LYRIA_PROMPTS[input.combatState];
  if (!prompt) {
    throw Object.assign(new Error('Invalid combatState.'), { status: 400 });
  }

  const model = input.proMode ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview';
  const stream = await ai.models.generateContentStream({
    model,
    contents: prompt,
  });

  const chunks: Buffer[] = [];
  let mimeType = 'audio/mpeg';
  let notes = '';

  for await (const chunk of stream) {
    const parts = chunk.candidates?.[0]?.content?.parts;
    if (!parts) continue;
    for (const part of parts) {
      if (part.inlineData?.data) {
        if (chunks.length === 0 && part.inlineData.mimeType) {
          mimeType = part.inlineData.mimeType;
        }
        chunks.push(Buffer.from(part.inlineData.data, 'base64'));
      }
      if (part.text) {
        notes += part.text;
      }
    }
  }

  if (chunks.length === 0) {
    throw Object.assign(new Error('Lyria 3 returned no audio data.'), { status: 502 });
  }

  return {
    audioBase64: Buffer.concat(chunks).toString('base64'),
    mimeType,
    model,
    combatState: input.combatState,
    notes: notes.trim(),
  };
}

export async function connectWsoLiveSession(handlers: {
  onAudioChunk: (base64Pcm24k: string) => void;
  onInterrupted: () => void;
  onInputTranscript: (text: string) => void;
  onOutputTranscript: (text: string) => void;
  onError: (err: unknown) => void;
  onClose: () => void;
}) {
  const { ai } = getGeminiClients();

  return ai.live.connect({
    model: 'gemini-3.8-live',
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: 'Fenrir' },
        },
      },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      systemInstruction:
        'You are Garuda-2, the Indian Air Force Weapons Systems Officer (WSO) sitting in the rear cockpit of a Sukhoi Su-30MKI Flanker-H flying out of Lohegaon Air Force Station, Pune. Speak with authentic, razor-sharp fighter aviation brevity over the cockpit intercom: maximum 1 to 2 crisp tactical sentences per reply. Reference the latest cockpit telemetry context (altitude, Mach, fuel, G-load, weapon loadout, nearest bandit bearing/distance, RWR alerts) whenever provided. Use crisp fighter terminology (Tally, Angels, Fox Two, Fox Three, Spike, Break, Bingo, Copy). Never mention AI, models, or simulation.',
    },
    callbacks: {
      onmessage: (message: LiveServerMessage) => {
        const content = message.serverContent;
        if (content?.inputTranscription?.text) {
          handlers.onInputTranscript(content.inputTranscription.text);
        }
        if (content?.outputTranscription?.text) {
          handlers.onOutputTranscript(content.outputTranscription.text);
        }
        for (const part of content?.modelTurn?.parts ?? []) {
          if (part.inlineData?.data) {
            handlers.onAudioChunk(part.inlineData.data);
          }
        }
        if (content?.interrupted) {
          handlers.onInterrupted();
        }
      },
      onerror: (err: unknown) => {
        handlers.onError(err);
      },
      onclose: () => {
        handlers.onClose();
      },
    },
  });
}
