export interface AudioServerCapabilities {
  serverReady: boolean;
  apiKeyConfigured: boolean;
  presets: string[];
  models: {
    tts: string;
    ttsLite: string;
    music: string;
    musicPro: string;
    live: string;
  };
}

export interface CachedAudioEntry {
  key: string;
  mimeType: string;
  model: string;
  updatedAt: number;
  buffer: ArrayBuffer;
}

const DB_NAME = 'su30mki_ai_audio_v1';
const STORE_NAME = 'clips';

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadAllCachedAudio(): Promise<CachedAudioEntry[]> {
  const db = await openCacheDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as CachedAudioEntry[]) ?? []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveCachedAudio(entry: CachedAudioEntry): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function fetchAudioCapabilities(): Promise<AudioServerCapabilities | null> {
  try {
    const res = await fetch('/api/audio/capabilities');
    if (!res.ok) return null;
    return (await res.json()) as AudioServerCapabilities;
  } catch {
    return null;
  }
}

export async function requestTacticalTts(params: {
  calloutId?: string;
  role?: 'rita' | 'awacs' | 'wingman' | 'dialogue';
  text?: string;
  fastLite?: boolean;
}): Promise<{ buffer: ArrayBuffer; mimeType: string; model: string; calloutId: string }> {
  const res = await fetch('/api/audio/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const payload = (await res.json()) as {
    audioBase64?: string;
    mimeType?: string;
    model?: string;
    calloutId?: string;
    message?: string;
    code?: string;
  };
  if (!res.ok || !payload.audioBase64) {
    throw new Error(payload.message || `TTS request failed (HTTP ${res.status})`);
  }
  return {
    buffer: base64ToArrayBuffer(payload.audioBase64),
    mimeType: payload.mimeType || 'audio/wav',
    model: payload.model || 'gemini-3.8-flash-tts',
    calloutId: payload.calloutId || params.calloutId || 'CUSTOM',
  };
}

export async function requestLyriaCombatStem(
  combatState: 'patrol' | 'dogfight' | 'ace',
  proMode = false,
): Promise<{ buffer: ArrayBuffer; mimeType: string; model: string; combatState: string }> {
  const res = await fetch('/api/audio/music', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ combatState, proMode }),
  });
  const payload = (await res.json()) as {
    audioBase64?: string;
    mimeType?: string;
    model?: string;
    combatState?: string;
    message?: string;
  };
  if (!res.ok || !payload.audioBase64) {
    throw new Error(payload.message || `Lyria 3 request failed (HTTP ${res.status})`);
  }
  return {
    buffer: base64ToArrayBuffer(payload.audioBase64),
    mimeType: payload.mimeType || 'audio/mpeg',
    model: payload.model || 'lyria-3-clip-preview',
    combatState: payload.combatState || combatState,
  };
}
