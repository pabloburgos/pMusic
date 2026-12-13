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
  error?: string;
}

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const PO_BLOCK_CIRCUIT_MS = 10 * 60_000;

let ytPromise: Promise<any> | null = null;
let ytCreatedAtMs = 0;
let adaptiveBlockedUntilMs = 0;
let bridgeRegistered = false;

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

  let method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  const headersObj: Record<string, string> = {};
  const rawHeaders = init?.headers ?? (input instanceof Request ? input.headers : undefined);
  if (rawHeaders instanceof Headers) {
    rawHeaders.forEach((v, k) => {
      headersObj[k] = v;
    });
  } else if (Array.isArray(rawHeaders)) {
    for (const [k, v] of rawHeaders) {
      headersObj[k] = v;
    }
  } else if (rawHeaders && typeof rawHeaders === 'object') {
    for (const [k, v] of Object.entries(rawHeaders)) {
      if (v !== undefined) headersObj[k] = String(v);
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

  const proxyRes = await fetch(`${base}/api/yt-net-proxy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: asciiBody,
    signal: init?.signal,
  });

  const upStatusRaw = Number(proxyRes.headers.get('X-PMusic-Upstream-Status') ?? '');
  const status = Number.isFinite(upStatusRaw) && upStatusRaw >= 100 && upStatusRaw <= 599
    ? upStatusRaw
    : proxyRes.status;
  const upCt = proxyRes.headers.get('X-PMusic-Upstream-Content-Type') ?? proxyRes.headers.get('Content-Type') ?? 'application/octet-stream';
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

async function probeDecipheredFormatUrl(
  url: string,
  expectedMinTotalBytes: number
): Promise<{ ok: boolean; status: number; totalLen: number }> {
  const probeRange = async (rangeSpec: string) => {
    const res = await proxiedYoutubeFetch(url, {
      method: 'GET',
      headers: { Range: rangeSpec },
      signal: AbortSignal.timeout(2200),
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
  };

  try {
    // Probe 4 KB past YouTube's 1 MB PO-token 403 wall without pulling megabytes through the proxy
    const mid = await probeRange('bytes=1100000-1104095');
    if (mid.status === 200 || mid.status === 206) {
      if (expectedMinTotalBytes > 1_200_000 && mid.totalLen > 0 && mid.totalLen < 1_000_000) {
        return { ok: false, status: 403, totalLen: 0 };
      }
      return { ok: true, status: mid.status, totalLen: mid.totalLen };
    }
    if (mid.status === 416) {
      const small = await probeRange('bytes=0-4095');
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

async function decipherVideoForAndroid(
  videoId: string,
  expectedDurSec = 0,
  quality: AudioStreamQuality = 'high'
): Promise<AndroidYtDecipherResult> {
  if (!YOUTUBE_ID_RE.test(videoId)) {
    return { ok: false, error: 'invalid_video_id' };
  }
  try {
    const yt = await getInnertube();
    const clients = ['YTMUSIC', 'IOS', 'ANDROID'] as const;
    for (const client of clients) {
      try {
        const info = await yt.getBasicInfo(videoId, { client });
        const statusStr = String(info?.playability_status?.status ?? '');
        if (statusStr && statusStr !== 'OK') continue;

        const matchesDur = (f: any): boolean => {
          if (!expectedDurSec || expectedDurSec < 45) return true;
          const approxSec = Number(f?.approx_duration_ms ?? 0) / 1000;
          if (!Number.isFinite(approxSec) || approxSec <= 10) return true;
          return Math.abs(approxSec - expectedDurSec) <= Math.max(35, expectedDurSec * 0.4);
        };

        const progressive = (info.streaming_data?.formats ?? []).filter(
          (f: any) => Boolean(f?.has_audio) && matchesDur(f)
        );
        const adaptiveAudio = (info.streaming_data?.adaptive_formats ?? []).filter(
          (f: any) => Boolean(f?.has_audio) && !f?.has_video && matchesDur(f)
        );

        const progSorted = [...progressive].sort((a: any, b: any) => {
          const ap = a?.itag === 18 ? 1 : 0;
          const bp = b?.itag === 18 ? 1 : 0;
          if (ap !== bp) return bp - ap;
          return Number(b?.bitrate ?? 0) - Number(a?.bitrate ?? 0);
        });

        const adapSorted = [...adaptiveAudio].sort((a: any, b: any) => {
          const ab = Number(a?.average_bitrate ?? a?.bitrate ?? 0);
          const bb = Number(b?.average_bitrate ?? b?.bitrate ?? 0);
          if (quality === 'low') return ab - bb;
          return bb - ab;
        });

        const tryAdaptive = Date.now() >= adaptiveBlockedUntilMs && quality !== 'low';
        const candidates = tryAdaptive
          ? [...progSorted.slice(0, 1), ...adapSorted.slice(0, 2)]
          : progSorted.length > 0
            ? progSorted.slice(0, 2)
            : adapSorted.slice(0, 2);

        // If high/medium requested and adaptive isn't circuit-broken, put best adaptive alongside itag=18
        if (tryAdaptive && adapSorted.length > 0 && progSorted.length > 0) {
          candidates.unshift(adapSorted[0]);
        }

        const uniqueCandidates = Array.from(new Set(candidates));
        let sawAdaptive403 = false;

        for (const fmt of uniqueCandidates) {
          const isProgFmt = Boolean(fmt?.has_video || fmt?.itag === 18);
          const url = await fmt?.decipher?.(yt.session.player);
          if (typeof url !== 'string' || !url.startsWith('http')) continue;
          const clenMatch = /[?&]clen=(\d+)/.exec(url);
          const expectedClen = clenMatch?.[1] ? Number(clenMatch[1]) || 0 : Number(fmt?.content_length ?? 0) || 0;
          const probe = await probeDecipheredFormatUrl(url, expectedClen);
          if (!probe.ok) {
            if (!isProgFmt && probe.status === 403) sawAdaptive403 = true;
            continue;
          }
          if (isProgFmt && sawAdaptive403) {
            adaptiveBlockedUntilMs = Date.now() + PO_BLOCK_CIRCUIT_MS;
          } else if (!isProgFmt) {
            adaptiveBlockedUntilMs = 0;
          }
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
          };
        }
      } catch {
        // try next InnerTube client
      }
    }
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
      quality: string
    ) => void;
  };

  win.__pmusicAndroidDecipherVideo = (
    reqId: string,
    videoId: string,
    expectedDurSec: number,
    quality: string
  ) => {
    const q: AudioStreamQuality =
      quality === 'low' || quality === 'medium' || quality === 'auto' ? quality : 'high';
    void decipherVideoForAndroid(videoId, Number(expectedDurSec) || 0, q)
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

  // Pre-warm Innertube player/cipher gently after UI settles so first Android song starts fast
  setTimeout(() => {
    void getInnertube().catch(() => {});
  }, 1200);
}
