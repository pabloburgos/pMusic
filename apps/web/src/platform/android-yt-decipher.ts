import type { AudioStreamQuality } from '@pmusic/core';

interface AndroidYtDecipherResult {
  ok: boolean;
  url?: string;
  mime?: string;
  codec?: string;
  bitrate?: number;
  sampleRate?: number;
  loudnessLufs?: number;
  totalLen?: number;
  userAgent?: string;
  verifiedMid?: boolean;
  error?: string;
}

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const PO_BLOCK_CIRCUIT_MS = 90_000;
const YT_WEB_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const YT_IOS_UA =
  'com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)';
const DEFAULT_DECIPHER_BUDGET_MS = 3200;

let ytPromise: Promise<any> | null = null;
let ytCreatedAtMs = 0;
let adaptiveBlockedUntilMs = 0;
let bridgeRegistered = false;
const inflightDeciphers = new Map<string, Promise<AndroidYtDecipherResult>>();

function getNativeBridge(): {
  getStreamBaseUrl?: () => string;
  onYtDecipherResult?: (reqId: string, json: string) => void;
} | null {
  if (typeof window === 'undefined') return null;
  return (
    (window as unknown as {
      PMusicNative?: {
        getStreamBaseUrl?: () => string;
        onYtDecipherResult?: (reqId: string, json: string) => void;
      };
    }).PMusicNative ?? null
  );
}

function getStreamProxyBase(): string {
  const base = getNativeBridge()?.getStreamBaseUrl?.();
  return typeof base === 'string' && base.startsWith('http://127.0.0.1:')
    ? base.replace(/\/+$/, '')
    : '';
}

function extractCodecLabel(mimeType?: string): string {
  const raw = String(mimeType ?? '').toLowerCase();
  const m = raw.match(/codecs="([^"]+)"/i);
  if (m?.[1]) {
    const c = m[1].trim();
    if (c.includes('opus')) return 'opus';
    if (c.includes('mp4a.40.2')) return 'aac-lc';
    if (c.includes('mp4a.40.5')) return 'he-aac';
    return c;
  }
  if (raw.includes('webm') || raw.includes('opus')) return 'opus';
  if (raw.includes('mp4')) return 'aac';
  return 'audio';
}

function extractLoudnessLufs(rawVal: unknown): number | undefined {
  if (rawVal === null || rawVal === undefined || rawVal === '') return undefined;
  const n = Number(rawVal);
  if (!Number.isFinite(n) || n < -25 || n > 20) return undefined;
  return Math.max(-32, Math.min(-2, Number((-14 + n).toFixed(2))));
}

function clientUserAgent(client: 'YTMUSIC' | 'MWEB' | 'IOS'): string {
  return client === 'IOS' ? YT_IOS_UA : YT_WEB_UA;
}

function makeTimeoutSignal(timeoutMs: number, externalSignal?: AbortSignal | null): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const ac = new AbortController();
  const ms = Math.max(250, Math.round(timeoutMs));
  const timer = setTimeout(() => ac.abort(), ms);
  const onExtAbort = () => ac.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      ac.abort();
    } else {
      externalSignal.addEventListener('abort', onExtAbort, { once: true });
    }
  }
  return {
    signal: ac.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExtAbort);
      }
    },
  };
}

async function proxiedYoutubeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

  const base = getStreamProxyBase();
  if (!base || !url.startsWith('http')) {
    return fetch(input, init);
  }

  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  const headersObj: Record<string, string> = {};
  const rawHeaders = init?.headers ?? (input instanceof Request ? input.headers : undefined);
  if (rawHeaders instanceof Headers) {
    rawHeaders.forEach((v, k) => {
      if (k.toLowerCase() !== 'accept-encoding') headersObj[k] = v;
    });
  } else if (Array.isArray(rawHeaders)) {
    for (const [k, v] of rawHeaders) {
      if (k.toLowerCase() !== 'accept-encoding') headersObj[k] = v;
    }
  } else if (rawHeaders && typeof rawHeaders === 'object') {
    for (const [k, v] of Object.entries(rawHeaders)) {
      if (v !== undefined && k.toLowerCase() !== 'accept-encoding') headersObj[k] = String(v);
    }
  }

  let bodyStr: string | undefined;
  const rawBody = init?.body;
  if (typeof rawBody === 'string') {
    bodyStr = rawBody;
  } else if (rawBody instanceof URLSearchParams) {
    bodyStr = rawBody.toString();
  } else if (rawBody !== undefined && rawBody !== null && typeof rawBody !== 'function') {
    if (rawBody instanceof Uint8Array) {
      bodyStr = new TextDecoder().decode(rawBody);
    } else if (rawBody instanceof ArrayBuffer) {
      bodyStr = new TextDecoder().decode(new Uint8Array(rawBody));
    } else if (typeof (rawBody as { text?: () => Promise<string> }).text === 'function') {
      bodyStr = await (rawBody as { text: () => Promise<string> }).text();
    }
  }

  if (input instanceof Request && !bodyStr && method !== 'GET' && method !== 'HEAD') {
    try {
      bodyStr = await input.clone().text();
    } catch {
      // ignore
    }
  }

  const asciiBody = JSON.stringify({
    url,
    method,
    headers: headersObj,
    body: bodyStr ?? null,
  }).replace(/[\u0080-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

  const isPlayerJs = url.includes('/s/player/') && url.includes('.js');
  const { signal, cleanup } = makeTimeoutSignal(isPlayerJs ? 8500 : 4200, init?.signal ?? null);
  try {
    const proxyRes = await fetch(`${base}/api/yt-net-proxy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: asciiBody,
      signal,
    });

    const upStatusRaw = Number(proxyRes.headers.get('X-PMusic-Upstream-Status') ?? '');
    const status =
      Number.isFinite(upStatusRaw) && upStatusRaw >= 100 && upStatusRaw <= 599
        ? upStatusRaw
        : proxyRes.status;
    const upCt =
      proxyRes.headers.get('X-PMusic-Upstream-Content-Type') ??
      proxyRes.headers.get('Content-Type') ??
      'application/octet-stream';
    const upCr = proxyRes.headers.get('X-PMusic-Upstream-Content-Range');
    const upCl = proxyRes.headers.get('X-PMusic-Upstream-Content-Length');
    const outHeaders = new Headers();
    outHeaders.set('content-type', upCt);
    if (upCr) outHeaders.set('content-range', upCr);
    if (upCl) outHeaders.set('content-length', upCl);

    const buf = await proxyRes.arrayBuffer();
    return new Response(buf, {
      status: status === 204 || status === 304 ? 200 : status,
      headers: outHeaders,
    });
  } finally {
    cleanup();
  }
}

async function getInnertube(): Promise<any> {
  if (ytPromise && ytCreatedAtMs > 0 && Date.now() - ytCreatedAtMs > 45 * 60_000) {
    ytPromise = null;
  }
  if (!ytPromise) {
    ytCreatedAtMs = Date.now();
    ytPromise = (async () => {
      const mod: any = await import('youtubei.js/web');
      if (mod.Platform?.shim) {
        mod.Platform.shim.eval = async (data: { output: string }, env: Record<string, unknown>) =>
          new Function(...Object.keys(env), data.output)(...Object.values(env));
      }
      mod.Parser?.setParserErrorHandler?.(() => {});
      mod.Log?.setLevel?.(mod.Log.Level.NONE);
      const Innertube = mod.Innertube ?? mod.default;
      return Innertube.create({
        lang: 'es',
        location: 'ES',
        retrieve_player: true,
        fetch: proxiedYoutubeFetch,
      });
    })().catch((err) => {
      ytPromise = null;
      ytCreatedAtMs = 0;
      throw err;
    });
  }
  return ytPromise;
}

function awaitWithBudget<T>(promise: Promise<T>, maxMs: number): Promise<T | null> {
  if (maxMs <= 0) return Promise.resolve(null);
  return new Promise<T | null>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, maxMs);
    promise.then(
      (val) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(val);
        }
      },
      () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      }
    );
  });
}

async function probeDecipheredFormatUrl(
  url: string,
  expectedMinTotalBytes: number,
  userAgent: string,
  maxTimeoutMs: number
): Promise<{ ok: boolean; status: number; totalLen: number }> {
  const probeRange = async (rangeSpec: string, timeoutMs: number) => {
    const { signal, cleanup } = makeTimeoutSignal(timeoutMs);
    try {
      const res = await proxiedYoutubeFetch(url, {
        method: 'GET',
        headers: {
          Range: rangeSpec,
          'User-Agent': userAgent,
        },
        signal,
      });
      const status = res.status;
      let totalLen = 0;
      const cr = res.headers.get('content-range');
      const crMatch = cr ? /\/(\d+)$/.exec(cr) : null;
      if (crMatch?.[1]) {
        totalLen = Number(crMatch[1]) || 0;
      } else {
        totalLen = Number(res.headers.get('content-length') ?? 0) || 0;
      }
      void res.body?.cancel().catch(() => {});
      return { status, totalLen };
    } finally {
      cleanup();
    }
  };

  try {
    const t0 = Date.now();
    const firstTimeout = Math.max(400, Math.min(1600, maxTimeoutMs));
    // Probe 4 KB past YouTube's 1 MB PO-token 403 wall without pulling megabytes through the proxy
    const mid = await probeRange('bytes=1100000-1104095', firstTimeout);
    if (mid.status === 200 || mid.status === 206) {
      if (expectedMinTotalBytes > 1_200_000 && mid.totalLen > 0 && mid.totalLen < 1_000_000) {
        return { ok: false, status: 403, totalLen: 0 };
      }
      return { ok: true, status: mid.status, totalLen: mid.totalLen };
    }
    if (mid.status === 416) {
      const rem = maxTimeoutMs - (Date.now() - t0);
      if (rem < 300) return { ok: false, status: 416, totalLen: 0 };
      const small = await probeRange('bytes=0-4095', Math.min(1200, rem));
      if (small.status === 200 || small.status === 206) {
        return { ok: true, status: small.status, totalLen: small.totalLen };
      }
      return { ok: false, status: small.status, totalLen: 0 };
    }
    return { ok: false, status: mid.status, totalLen: 0 };
  } catch {
    return { ok: false, status: 0, totalLen: 0 };
  }
}

interface CandidateProbeOutcome {
  fmt: any;
  isProg: boolean;
  url: string;
  expectedClen: number;
  probe: { ok: boolean; status: number; totalLen: number };
}

async function decipherAndProbeFormat(
  yt: any,
  fmt: any,
  ua: string,
  deadlineMs: number
): Promise<CandidateProbeOutcome | null> {
  const rem = deadlineMs - Date.now();
  if (rem < 300) return null;
  const isProg = Boolean(fmt?.has_video || fmt?.itag === 18);
  let url: string | undefined;
  try {
    const raw = await fmt?.decipher?.(yt.session.player);
    if (typeof raw === 'string' && raw.startsWith('http')) {
      url = raw;
    }
  } catch {
    return null;
  }
  if (!url) return null;

  const remAfterDecipher = deadlineMs - Date.now();
  if (remAfterDecipher < 250) return null;

  const clenMatch = /[?&]clen=(\d+)/.exec(url);
  const expectedClen = clenMatch?.[1]
    ? Number(clenMatch[1]) || 0
    : Number(fmt?.content_length ?? 0) || 0;
  const probe = await probeDecipheredFormatUrl(
    url,
    expectedClen,
    ua,
    Math.min(1600, remAfterDecipher)
  );
  return { fmt, isProg, url, expectedClen, probe };
}

function buildSuccessResult(
  info: any,
  outcome: CandidateProbeOutcome,
  ua: string
): AndroidYtDecipherResult {
  const { fmt, url, expectedClen, probe } = outcome;
  const mime = String(fmt?.mime_type ?? 'video/mp4').split(';')[0] || 'video/mp4';
  const bitrate = Number(fmt?.average_bitrate ?? fmt?.bitrate ?? 0) || 0;
  const sampleRate = Number(fmt?.audio_sample_rate ?? 0) || 0;
  const loudnessLufs = extractLoudnessLufs(
    info?.player_config?.audio_config?.loudness_db ??
      (info as any)?.playerConfig?.audioConfig?.loudnessDb
  );
  return {
    ok: true,
    url,
    mime,
    codec: extractCodecLabel(fmt?.mime_type),
    bitrate: bitrate > 0 ? bitrate : undefined,
    sampleRate: sampleRate > 0 ? sampleRate : undefined,
    loudnessLufs,
    totalLen: probe.totalLen > 0 ? probe.totalLen : expectedClen > 0 ? expectedClen : undefined,
    userAgent: ua,
    verifiedMid: true,
  };
}

async function decipherVideoForAndroid(
  videoId: string,
  expectedDurSec = 0,
  quality: AudioStreamQuality = 'high',
  budgetMs = DEFAULT_DECIPHER_BUDGET_MS
): Promise<AndroidYtDecipherResult> {
  if (!YOUTUBE_ID_RE.test(videoId)) {
    return { ok: false, error: 'invalid_video_id' };
  }

  const clampedBudget = Math.max(1200, Math.min(9000, Math.round(budgetMs || DEFAULT_DECIPHER_BUDGET_MS)));
  const deadlineMs = Date.now() + clampedBudget;

  try {
    const yt = await awaitWithBudget(getInnertube(), Math.max(400, deadlineMs - Date.now() - 400));
    if (!yt) {
      return { ok: false, error: 'innertube_timeout' };
    }

    const resolveSingleClient = async (
      client: 'YTMUSIC' | 'MWEB' | 'IOS'
    ): Promise<AndroidYtDecipherResult | null> => {
      const remForClient = deadlineMs - Date.now();
      if (remForClient < 350) return null;

      try {
        const info: any = await awaitWithBudget<any>(
          yt.getBasicInfo(videoId, { client }),
          Math.min(2200, Math.max(400, remForClient - 150))
        );
        if (!info) return null;

        const statusStr = String(info?.playability_status?.status ?? '');
        if (statusStr && statusStr !== 'OK') return null;

        const matchesDur = (f: any): boolean => {
          if (!expectedDurSec || expectedDurSec < 45) return true;
          const approxSec = Number(f?.approx_duration_ms ?? 0) / 1000;
          if (!Number.isFinite(approxSec) || approxSec <= 10) return true;
          return Math.abs(approxSec - expectedDurSec) <= Math.max(35, expectedDurSec * 0.45);
        };
        const minValidDur = (f: any): boolean => {
          const approxSec = Number(f?.approx_duration_ms ?? 0) / 1000;
          return !Number.isFinite(approxSec) || approxSec <= 0 || approxSec >= 35;
        };

        const rawProg = (info.streaming_data?.formats ?? []).filter((f: any) => Boolean(f?.has_audio));
        const rawAdap = (info.streaming_data?.adaptive_formats ?? []).filter(
          (f: any) => Boolean(f?.has_audio) && !f?.has_video
        );
        const progMatched = rawProg.filter(matchesDur);
        const adapMatched = rawAdap.filter(matchesDur);
        // If strict duration window rejects every format (e.g. remixes/live/extended), fall back to any >=35s audio
        const progressive =
          progMatched.length > 0 || adapMatched.length > 0 ? progMatched : rawProg.filter(minValidDur);
        const adaptiveAudio =
          progMatched.length > 0 || adapMatched.length > 0 ? adapMatched : rawAdap.filter(minValidDur);

        const progSorted = [...progressive].sort((a: any, b: any) => {
          const ap = a?.itag === 18 ? 1 : 0;
          const bp = b?.itag === 18 ? 1 : 0;
          if (ap !== bp) return bp - ap;
          return Number(b?.bitrate ?? 0) - Number(a?.bitrate ?? 0);
        });

        const adapSorted = [...adaptiveAudio].sort((a: any, b: any) => {
          const ab = Number(a?.average_bitrate ?? a?.bitrate ?? 0);
          const bb = Number(b?.average_bitrate ?? b?.bitrate ?? 0);
          if (quality === 'low') {
            const aTier = ab >= 24000 && ab <= 68000 ? 2 : ab > 68000 ? 1 : 0;
            const bTier = bb >= 24000 && bb <= 68000 ? 2 : bb > 68000 ? 1 : 0;
            if (aTier !== bTier) return bTier - aTier;
            return ab - bb;
          }
          if (quality === 'medium' || quality === 'auto') {
            const aTier = ab >= 64000 && ab <= 140000 ? 2 : ab >= 40000 ? 1 : 0;
            const bTier = bb >= 64000 && bb <= 140000 ? 2 : bb >= 40000 ? 1 : 0;
            if (aTier !== bTier) return bTier - aTier;
            return quality === 'auto' ? ab - bb : bb - ab;
          }
          return bb - ab;
        });

        const ua = clientUserAgent(client);
        const tryAdaptive = Date.now() >= adaptiveBlockedUntilMs;

        // Fast parallel probe: on YTMUSIC/MWEB, race best audio-only adaptive alongside progressive itag=18
        // so adaptive PO-token 403 NEVER adds sequential latency, while avoiding giant 15-25MB video+audio
        // MP4s whenever audio-only (~2-3MB) succeeds!
        if (client !== 'IOS' && progSorted.length > 0) {
          const bestProg = progSorted[0];
          const bestAdap = tryAdaptive && adapSorted.length > 0 ? adapSorted[0] : null;

          if (bestAdap) {
            const adapDeadline = Math.min(deadlineMs, Date.now() + 1200);
            const adapTask = decipherAndProbeFormat(yt, bestAdap, ua, adapDeadline);
            const progTask = decipherAndProbeFormat(yt, bestProg, ua, deadlineMs);
            const progOut = await progTask;
            const adapOut = await awaitWithBudget(
              adapTask,
              progOut?.probe.ok ? 350 : Math.max(300, adapDeadline - Date.now())
            );
            if (adapOut?.probe.ok) {
              adaptiveBlockedUntilMs = 0;
              return buildSuccessResult(info, adapOut, ua);
            }
            if (progOut?.probe.ok) {
              // Only trip the circuit breaker on CONFIRMED HTTP 403/410, NEVER on transient slow-4G timeouts!
              if (adapOut && (adapOut.probe.status === 403 || adapOut.probe.status === 410)) {
                adaptiveBlockedUntilMs = Date.now() + PO_BLOCK_CIRCUIT_MS;
              }
              return buildSuccessResult(info, progOut, ua);
            }
          } else {
            const progOut = await decipherAndProbeFormat(yt, bestProg, ua, deadlineMs);
            if (progOut?.probe.ok) {
              return buildSuccessResult(info, progOut, ua);
            }
          }
          return null;
        }

        const seqCandidates =
          client === 'IOS'
            ? adapSorted.slice(0, 2)
            : [...progSorted.slice(0, 1), ...adapSorted.slice(0, 1)];

        for (const fmt of seqCandidates) {
          if (deadlineMs - Date.now() < 300) break;
          const out = await decipherAndProbeFormat(yt, fmt, ua, deadlineMs);
          if (out?.probe.ok) {
            return buildSuccessResult(info, out, ua);
          }
        }
        return null;
      } catch {
        return null;
      }
    };

    // Race YTMUSIC and MWEB in parallel (120ms stagger favors YTMUSIC loudness_db when fast,
    // while MWEB rescues immediately if YTMUSIC is slow or rejects on 4G!)
    const primaryRace = await new Promise<AndroidYtDecipherResult | null>((resolve) => {
      let settled = false;
      let mwebStarted = false;
      let pending = 1;
      let staggerTimer: ReturnType<typeof setTimeout> | null = null;

      const finish = (res: AndroidYtDecipherResult | null) => {
        if (settled) return;
        settled = true;
        if (staggerTimer) {
          clearTimeout(staggerTimer);
          staggerTimer = null;
        }
        resolve(res);
      };

      const startMweb = () => {
        if (settled || mwebStarted) return;
        mwebStarted = true;
        pending++;
        void resolveSingleClient('MWEB')
          .then((res) => {
            if (res?.ok) finish(res);
            else if (--pending === 0) finish(null);
          })
          .catch(() => {
            if (--pending === 0) finish(null);
          });
      };

      staggerTimer = setTimeout(startMweb, 120);
      (staggerTimer as { unref?: () => void }).unref?.();

      void resolveSingleClient('YTMUSIC')
        .then((res) => {
          if (res?.ok) finish(res);
          else {
            pending--;
            startMweb();
            if (pending === 0) finish(null);
          }
        })
        .catch(() => {
          pending--;
          startMweb();
          if (pending === 0) finish(null);
        });
    });
    if (primaryRace?.ok) return primaryRace;

    // Last resort: IOS audio-only adaptive formats
    const iosHit = await resolveSingleClient('IOS');
    if (iosHit?.ok) return iosHit;

    return { ok: false, error: 'no_streamable_format' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'decipher_failed' };
  }
}

export function initAndroidYtDecipherBridge(): void {
  if (typeof window === 'undefined' || bridgeRegistered) return;
  const nativeBridge = getNativeBridge();
  if (!nativeBridge?.onYtDecipherResult) return;
  bridgeRegistered = true;

  const win = window as unknown as {
    __pmusicAndroidDecipherVideo?: (
      reqId: string,
      videoId: string,
      expectedDurSec: number,
      quality: string,
      timeoutMs?: number
    ) => void;
  };

  win.__pmusicAndroidDecipherVideo = (
    reqId: string,
    videoId: string,
    expectedDurSec: number,
    quality: string,
    timeoutMs?: number
  ) => {
    const q: AudioStreamQuality =
      quality === 'low' || quality === 'medium' || quality === 'auto' ? quality : 'high';
    const dedupeKey = `${videoId}::${q}`;
    let task = inflightDeciphers.get(dedupeKey);
    if (!task) {
      task = decipherVideoForAndroid(
        videoId,
        Number(expectedDurSec) || 0,
        q,
        typeof timeoutMs === 'number' && Number.isFinite(timeoutMs)
          ? timeoutMs
          : DEFAULT_DECIPHER_BUDGET_MS
      ).finally(() => {
        if (inflightDeciphers.get(dedupeKey) === task) {
          inflightDeciphers.delete(dedupeKey);
        }
      });
      inflightDeciphers.set(dedupeKey, task);
    }

    void task
      .then((res) => {
        getNativeBridge()?.onYtDecipherResult?.(reqId, JSON.stringify(res));
      })
      .catch(() => {
        getNativeBridge()?.onYtDecipherResult?.(
          reqId,
          JSON.stringify({ ok: false, error: 'unhandled' })
        );
      });
  };

  // Pre-warm Innertube player/cipher promptly (50ms) so first Android song resolves fast
  // (Java caches base.js on disk so subsequent launches initialize in ~250ms)
  setTimeout(() => {
    void getInnertube().catch(() => {});
  }, 50);
}
