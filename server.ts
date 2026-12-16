import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import {
  connectWsoLiveSession,
  formatGeminiError,
  generateLyriaCombatStem,
  generateTacticalTts,
  isGeminiKeyConfigured,
  TACTICAL_TTS_PRESETS,
} from './server/geminiAudio.js';
import type { CombatMusicState, TacticalVoiceRole } from './server/geminiAudio.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_ROLES = new Set<TacticalVoiceRole>(['rita', 'awacs', 'wingman', 'dialogue']);
const ALLOWED_MUSIC_STATES = new Set<CombatMusicState>(['patrol', 'dogfight', 'ace']);

// Simple sliding-window rate guard for AI generation routes
const rateHits = new Map<string, number[]>();
function checkRateLimit(key: string, maxPerMin: number): boolean {
  const now = Date.now();
  const cutoff = now - 60_000;
  const arr = (rateHits.get(key) ?? []).filter((ts) => ts > cutoff);
  if (arr.length >= maxPerMin) {
    rateHits.set(key, arr);
    return false;
  }
  arr.push(now);
  rateHits.set(key, arr);
  return true;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));

  // Capability inspection endpoint (never leaks secrets)
  app.get('/api/audio/capabilities', (_req, res) => {
    res.json({
      serverReady: true,
      apiKeyConfigured: isGeminiKeyConfigured(),
      presets: Object.keys(TACTICAL_TTS_PRESETS),
      models: {
        tts: 'gemini-3.8-flash-tts',
        ttsLite: 'gemini-3.8-flash-lite-tts',
        music: 'lyria-3-clip-preview',
        musicPro: 'lyria-3-pro-preview',
        live: 'gemini-3.8-live',
      },
    });
  });

  // Gemini 3.8 Flash TTS endpoint (Rita / AWACS Netra / Wingman / Multi-Speaker Chatter)
  app.post('/api/audio/tts', async (req, res) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`tts:${ip}`, 30)) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: 'Too many TTS synthesis requests. Please wait a moment.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const calloutId = typeof body?.calloutId === 'string' ? body.calloutId.trim() : undefined;
    const customText = typeof body?.text === 'string' ? body.text.trim().slice(0, 220) : undefined;
    const rawRole = typeof body?.role === 'string' ? body.role.trim() : undefined;
    const role = rawRole && ALLOWED_ROLES.has(rawRole as TacticalVoiceRole)
      ? (rawRole as TacticalVoiceRole)
      : undefined;
    const fastLite = Boolean(body?.fastLite);

    if (calloutId && !(calloutId in TACTICAL_TTS_PRESETS)) {
      res.status(400).json({ code: 'INVALID_CALLOUT', message: 'Unknown tactical callout preset.' });
      return;
    }
    if (!calloutId && !customText) {
      res.status(400).json({ code: 'EMPTY_INPUT', message: 'Provide a valid calloutId or text.' });
      return;
    }

    try {
      const result = await generateTacticalTts({ calloutId, role, customText, fastLite });
      res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err, 'Gemini 3.8 Flash TTS');
      res.status(formatted.status).json(formatted);
    }
  });

  // Lyria 3 Adaptive Combat Soundtrack Stem endpoint (Patrol / Dogfight / Ace)
  app.post('/api/audio/music', async (req, res) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`music:${ip}`, 10)) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: 'Too many Lyria 3 music generation requests. Please wait a moment.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const rawState = typeof body?.combatState === 'string' ? body.combatState.trim() : '';
    if (!ALLOWED_MUSIC_STATES.has(rawState as CombatMusicState)) {
      res.status(400).json({
        code: 'INVALID_COMBAT_STATE',
        message: 'combatState must be one of: patrol, dogfight, ace.',
      });
      return;
    }
    const proMode = Boolean(body?.proMode);

    try {
      const result = await generateLyriaCombatStem({
        combatState: rawState as CombatMusicState,
        proMode,
      });
      res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err, 'Lyria 3 Combat Score');
      res.status(formatted.status).json(formatted);
    }
  });

  const server = http.createServer(app);

  // Gemini 3.8 Live WSO Backseater ("Garuda-2") WebSocket Bridge
  const wss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024 });

  server.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url || '').split('?')[0];
    if (urlPath !== '/api/wso-live') {
      return;
    }
    // Same-origin verification for browser WebSocket upgrades
    const origin = request.headers.origin;
    const host = (request.headers['x-forwarded-host'] as string) || request.headers.host || '';
    if (origin && host) {
      try {
        const originHost = new URL(origin).host;
        const expectedHost = host.split(',')[0].trim();
        if (originHost !== expectedHost) {
          socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
          socket.destroy();
          return;
        }
      } catch {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
        socket.destroy();
        return;
      }
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', async (clientWs: WebSocket) => {
    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    let liveSession: Awaited<ReturnType<typeof connectWsoLiveSession>> | null = null;
    let closed = false;

    try {
      liveSession = await connectWsoLiveSession({
        onAudioChunk: (audio) => safeSend({ type: 'audio', audio }),
        onInterrupted: () => safeSend({ type: 'interrupted' }),
        onInputTranscript: (text) => safeSend({ type: 'inputTranscript', text }),
        onOutputTranscript: (text) => safeSend({ type: 'outputTranscript', text }),
        onError: (err) => {
          const formatted = formatGeminiError(err, 'Gemini 3.8 Live WSO');
          safeSend({ type: 'error', ...formatted });
        },
        onClose: () => {
          if (!closed) {
            safeSend({ type: 'closed' });
          }
        },
      });
      if (closed) {
        liveSession.close();
        return;
      }
      safeSend({ type: 'ready', model: 'gemini-3.8-live', callsign: 'GARUDA-2 WSO' });
    } catch (err) {
      const formatted = formatGeminiError(err, 'Gemini 3.8 Live WSO');
      safeSend({ type: 'error', ...formatted });
      clientWs.close(1011, formatted.code);
      return;
    }

    clientWs.on('message', (raw) => {
      if (!liveSession) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          audio?: unknown;
          telemetry?: unknown;
          turnEnd?: unknown;
        };
        if (typeof msg.telemetry === 'string' && msg.telemetry.trim().length > 0) {
          liveSession.sendRealtimeInput({
            text: `[COCKPIT TELEMETRY] ${msg.telemetry.trim().slice(0, 420)}`,
          });
        }
        if (typeof msg.audio === 'string' && msg.audio.length > 0 && msg.audio.length < 260_000) {
          liveSession.sendRealtimeInput({
            audio: {
              data: msg.audio,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        }
        if (msg.turnEnd === true) {
          liveSession.sendRealtimeInput({ audioStreamEnd: true });
        }
      } catch {
        safeSend({ type: 'error', code: 'MALFORMED_MESSAGE', message: 'Invalid WSO message payload.' });
      }
    });

    clientWs.on('close', () => {
      closed = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        liveSession = null;
      }
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Su-30MKI Tactical Simulator Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
