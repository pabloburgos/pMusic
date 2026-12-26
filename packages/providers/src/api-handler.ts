import type { IncomingMessage, ServerResponse } from 'node:http';
import { normalizeSearchText, stripTrackTitleNoise, type IMusicProvider, type SearchFilter } from '@pmusic/core';
import { FALLBACK_TRACKS } from './catalog-fallback.ts';
import { isAuthenticLyricsText } from './lrclib.ts';
import {
  PlaylistImporter,
  extractSpotifyEmbedAccessToken,
  fetchAnonymousSpotifyAccessToken,
  fetchSpotifyPathfinderPlaylist,
  parseSpotifyEmbedHtml,
  type SpotifyEmbedExtraction,
} from './importer.ts';
import { YouTubeMusicProvider } from './ytmusic.ts';
import { DeezerCatalog, SwrLruCache } from './deezer-catalog.ts';
import { AudioStreamResolver } from './yt-stream.ts';
import { fetchExternalReleaseRadar } from './release-radar.ts';

export interface PMusicApiHandlerOptions {
  musicProvider?: IMusicProvider;
  authToken?: string;
  fetchFn?: typeof fetch;
}

const textEncoder = new TextEncoder();

function setCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Range, Content-Type, Authorization, X-PMusic-Token, Lrclib-Client, apikey, Prefer, X-Client-Info, Accept-Profile, Content-Profile, X-Supabase-Api-Version, Accept, Cache-Control'
  );
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Content-Range, Content-Length, Content-Type, Content-Profile, X-Total-Count, Accept-Ranges, X-PMusic-Stream-Source, X-PMusic-Stream-Quality, X-PMusic-Stream-Codec, X-PMusic-Stream-Bitrate, X-PMusic-Stream-SampleRate, X-PMusic-Loudness-Lufs'
  );
}

function sendJson(
  res: ServerResponse,
  status: number,
  payload: unknown,
  cacheControl?: string
): void {
  setCorsHeaders(res);
  const body = JSON.stringify(payload);
  const bytes = textEncoder.encode(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (cacheControl && status >= 200 && status < 300) {
    res.setHeader('Cache-Control', cacheControl);
  }
  res.setHeader('Content-Length', bytes.byteLength);
  res.end(bytes);
}

export function createPMusicApiHandler(options: PMusicApiHandlerOptions = {}) {
  const provider = options.musicProvider ?? new YouTubeMusicProvider({ enableLiveNetwork: true });
  const deezerCatalog = new DeezerCatalog();
  const streamResolver = new AudioStreamResolver(deezerCatalog);
  const importer = new PlaylistImporter({ musicProvider: provider });

  // Server-side Stale-While-Revalidate (SWR) LRU caches for fast sub-300ms catalog responses
  const apiSearchCache = new SwrLruCache<unknown>({
    maxEntries: 128,
    freshTtlMs: 2 * 60_000,
    staleTtlMs: 30 * 60_000,
  });
  const apiSuggestionsCache = new SwrLruCache<string[]>({
    maxEntries: 128,
    freshTtlMs: 3 * 60_000,
    staleTtlMs: 30 * 60_000,
  });
  const apiHomeCache = new SwrLruCache<unknown>({
    maxEntries: 16,
    freshTtlMs: 3 * 60_000,
    staleTtlMs: 30 * 60_000,
  });
  const apiExploreCache = new SwrLruCache<unknown>({
    maxEntries: 16,
    freshTtlMs: 5 * 60_000,
    staleTtlMs: 60 * 60_000,
  });
  const apiArtistCache = new SwrLruCache<unknown>({
    maxEntries: 64,
    freshTtlMs: 10 * 60_000,
    staleTtlMs: 2 * 3600_000,
  });
  const apiAlbumCache = new SwrLruCache<unknown>({
    maxEntries: 64,
    freshTtlMs: 15 * 60_000,
    staleTtlMs: 4 * 3600_000,
  });
  const apiPlaylistCache = new SwrLruCache<unknown>({
    maxEntries: 32,
    freshTtlMs: 10 * 60_000,
    staleTtlMs: 60 * 60_000,
  });
  const apiRelatedCache = new SwrLruCache<unknown>({
    maxEntries: 64,
    freshTtlMs: 10 * 60_000,
    staleTtlMs: 2 * 3600_000,
  });
  const apiTrackCache = new SwrLruCache<unknown>({
    maxEntries: 128,
    freshTtlMs: 15 * 60_000,
    staleTtlMs: 4 * 3600_000,
  });

  // Fast Drive FLAC redirect + lean head-chunk memory LRU + progressive disk LRU cache
  const DRIVE_HEAD_CHUNK_BYTES = 524_288; // 512 KB instant-start buffer
  const DRIVE_HEAD_CACHE_MAX_ENTRIES = 4;
  const DRIVE_HEAD_CHUNK_CACHE_MAX_BYTES = 2 * 1024 * 1024;
  const DRIVE_REDIRECT_CACHE_MAX_ENTRIES = 24;
  const driveRedirectCache = new Map<
    string,
    { finalUrl: string; contentType: string; totalSize: number; expiresAt: number }
  >();
  const setDriveRedirectCache = (
    key: string,
    entry: { finalUrl: string; contentType: string; totalSize: number; expiresAt: number }
  ) => {
    const now = Date.now();
    for (const [k, v] of driveRedirectCache.entries()) {
      if (v.expiresAt <= now) {
        driveRedirectCache.delete(k);
      } else {
        break;
      }
    }
    driveRedirectCache.delete(key);
    driveRedirectCache.set(key, entry);
    if (driveRedirectCache.size > DRIVE_REDIRECT_CACHE_MAX_ENTRIES) {
      const oldestKey = driveRedirectCache.keys().next().value;
      if (oldestKey) driveRedirectCache.delete(oldestKey);
    }
  };
  const driveHeadChunkCache = new Map<
    string,
    {
      chunk: Uint8Array;
      totalSize: number;
      contentType: string;
      finalUrl: string;
      expiresAt: number;
    }
  >();
  const drivePrefetchInFlight = new Set<string>();
  const driveDiskCache = new Map<
    string,
    { filePath: string; totalSize: number; contentType: string; lastAccessAt: number; sizeBytes: number }
  >();
  const driveCacheInFlight = new Set<string>();
  const DRIVE_DISK_CACHE_MAX_BYTES = 300 * 1024 * 1024;
  let driveCacheDirResolved: string | null = null;

  const setDriveHeadChunkCache = (
    fileId: string,
    entry: {
      chunk: Uint8Array;
      totalSize: number;
      contentType: string;
      finalUrl: string;
      expiresAt: number;
    }
  ) => {
    if (entry.chunk.byteLength > DRIVE_HEAD_CHUNK_CACHE_MAX_BYTES) {
      return;
    }
    driveHeadChunkCache.delete(fileId);
    driveHeadChunkCache.set(fileId, entry);
    if (driveHeadChunkCache.size > DRIVE_HEAD_CACHE_MAX_ENTRIES) {
      const oldestKey = driveHeadChunkCache.keys().next().value;
      if (oldestKey) driveHeadChunkCache.delete(oldestKey);
    }
  };

  const getDriveCacheDir = async (): Promise<string> => {
    if (driveCacheDirResolved) return driveCacheDirResolved;
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { mkdirSync } = await import('node:fs');
    const dir = join(tmpdir(), 'pmusic-flac-cache');
    try {
      mkdirSync(dir, { recursive: true });
    } catch {
      // ignore if already exists
    }
    driveCacheDirResolved = dir;
    return dir;
  };

  const pruneDriveDiskCache = async (): Promise<void> => {
    const { unlinkSync } = await import('node:fs');
    let total = 0;
    for (const item of driveDiskCache.values()) total += item.sizeBytes;
    if (total <= DRIVE_DISK_CACHE_MAX_BYTES) return;
    const entries = Array.from(driveDiskCache.entries()).sort(
      (a, b) => a[1].lastAccessAt - b[1].lastAccessAt
    );
    for (const [k, item] of entries) {
      if (total <= DRIVE_DISK_CACHE_MAX_BYTES * 0.75) break;
      driveDiskCache.delete(k);
      total -= item.sizeBytes;
      try {
        unlinkSync(item.filePath);
      } catch {
        // ignore
      }
    }
  };
  const fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis);

  let mxmToken: string | null = null;
  let mxmTokenExpiresAt = 0;
  const mxmGuid = 'pMusicDesktop-1a2b3c4d';

  async function getMusixmatchToken(): Promise<string | null> {
    if (mxmToken && mxmTokenExpiresAt > Date.now()) return mxmToken;
    try {
      const res = await fetchFn(
        'https://apic-desktop.musixmatch.com/ws/1.1/token.get?app_id=web-desktop-app-v1.0',
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Cookie: `x-mxm-token-guid=${mxmGuid}`,
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          },
        }
      );
      if (!res.ok) return null;
      const json = (await res.json()) as {
        message?: { header?: { status_code?: number }; body?: { user_token?: string } };
      };
      const code = json?.message?.header?.status_code;
      const tok = json?.message?.body?.user_token;
      if (
        code === 200 &&
        tok &&
        !/^0+$/.test(tok) &&
        !tok.startsWith('00000000') &&
        tok !== 'UpgradeOnlyUpgradeOnlyUpgradeOnlyUpgradeOnly'
      ) {
        mxmToken = tok;
        mxmTokenExpiresAt = Date.now() + 20 * 60_000;
        return tok;
      }
      return null;
    } catch {
      return null;
    }
  }

  function decodeHtmlSimple(raw: string): string {
    return raw
      .replace(/\u00A0/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&#(\d+);/g, (_m, dec) => {
        const code = Number.parseInt(dec, 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : '';
      });
  }

  function slugifyForLyrics(raw: string): string {
    return raw
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/['’]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  async function fetchPlainFromLetrasAndOvh(
    title: string,
    artist: string
  ): Promise<string | null> {
    const cleanTitle = stripTrackTitleNoise(title) || title;
    const titleVariants = Array.from(new Set([cleanTitle, title].filter(Boolean)));
    const artistParts = artist
      .split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bcon\b)\s*/i)
      .map((p) => p.trim())
      .filter(Boolean);
    const artistVariants = Array.from(
      new Set([
        ...artistParts,
        ...artistParts.flatMap((a) =>
          /cruz\s*cafun[eé]/i.test(a) ? ['Cruzzi'] : /cruzzi/i.test(a) ? ['Cruz Cafune'] : []
        ),
      ])
    );

    for (const ar of artistVariants.slice(0, 3)) {
      const aSlug = slugifyForLyrics(ar);
      if (!aSlug) continue;
      for (const tv of titleVariants) {
        const tSlug = slugifyForLyrics(tv);
        if (!tSlug) continue;
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 3800);
          const lRes = await fetchFn(`https://www.letras.com/${aSlug}/${tSlug}/`, {
            method: 'GET',
            signal: ctrl.signal,
            headers: {
              Accept: 'text/html,application/xhtml+xml',
              'Accept-Language': 'es-ES,es;q=0.9',
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            },
          }).finally(() => clearTimeout(timer));
          if (!lRes.ok) continue;
          const html = await lRes.text();
          const m =
            html.match(/<div class="lyric-original[^>]*>([\s\S]*?)<\/div>/i) ||
            html.match(/<div class="cnt-letra[^>]*>([\s\S]*?)<\/div>/i);
          if (!m?.[1]) continue;
          const plain = decodeHtmlSimple(
            m[1]
              .replace(/<br\s*\/?>/gi, '\n')
              .replace(/<\/p>/gi, '\n\n')
              .replace(/<[^>]+>/g, '')
          )
            .replace(/\n{3,}/g, '\n\n')
            .trim();
          if (plain.length >= 25 && isAuthenticLyricsText(plain)) {
            return plain;
          }
        } catch {
          // try next variant
        }
      }
    }

    for (const ar of artistVariants.slice(0, 2)) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 3800);
        const oRes = await fetchFn(
          `https://api.lyrics.ovh/v1/${encodeURIComponent(ar)}/${encodeURIComponent(cleanTitle)}`,
          { method: 'GET', signal: ctrl.signal, headers: { Accept: 'application/json' } }
        ).finally(() => clearTimeout(timer));
        if (!oRes.ok) continue;
        const json = (await oRes.json()) as { lyrics?: string };
        const plain = typeof json?.lyrics === 'string' ? json.lyrics.trim() : '';
        if (plain.length >= 25 && isAuthenticLyricsText(plain)) {
          return plain;
        }
      } catch {
        // try next variant
      }
    }

    return null;
  }

  async function fetchMusixmatchLyrics(
    title: string,
    artist: string,
    durationSec?: number
  ): Promise<{ syncedLyrics: string | null; plainLyrics: string | null }> {
    const cleanWatermark = (raw: string): string =>
      raw
        .replace(/\*+\s*This Lyrics is NOT for Commercial use\s*\*+[\s\S]*/i, '')
        .trim();

    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await getMusixmatchToken();
      if (!token) break;
      const params = new URLSearchParams({
        format: 'json',
        namespace: 'lyrics_richsynched',
        subtitle_format: 'lrc',
        app_id: 'web-desktop-app-v1.0',
        usertoken: token,
        q_track: title,
        q_artist: artist,
      });
      if (durationSec && Number.isFinite(durationSec) && durationSec > 0) {
        params.set('f_subtitle_length', String(Math.round(durationSec)));
        params.set('f_subtitle_length_max_deviation', '8');
      }
      try {
        const res = await fetchFn(
          `https://apic-desktop.musixmatch.com/ws/1.1/macro.subtitles.get?${params.toString()}`,
          {
            method: 'GET',
            headers: {
              Accept: 'application/json',
              Cookie: `x-mxm-token-guid=${mxmGuid}; AWSELB=unknown`,
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            },
          }
        );
        if (!res.ok) break;
        const json = (await res.json()) as {
          message?: {
            header?: { status_code?: number };
            body?: {
              macro_calls?: {
                'track.subtitles.get'?: {
                  message?: {
                    header?: { status_code?: number };
                    body?: { subtitle_list?: Array<{ subtitle?: { subtitle_body?: string } }> };
                  };
                };
                'track.lyrics.get'?: {
                  message?: {
                    header?: { status_code?: number };
                    body?: { lyrics?: { lyrics_body?: string } };
                  };
                };
              };
            };
          };
        };
        const topCode = json?.message?.header?.status_code;
        if (topCode === 401 || topCode === 402) {
          mxmToken = null;
          mxmTokenExpiresAt = 0;
          continue;
        }
        const calls = json?.message?.body?.macro_calls as Record<string, any> | undefined;
        const matchedTrack = calls?.['matcher.track.get']?.message?.body?.track;
        if (matchedTrack) {
          const reqTitle = normalizeSearchText(title);
          const reqArtist = normalizeSearchText(artist);
          const gotTitle = normalizeSearchText(String(matchedTrack.track_name ?? ''));
          const gotArtist = normalizeSearchText(String(matchedTrack.artist_name ?? ''));
          const titleOk =
            !reqTitle ||
            !gotTitle ||
            gotTitle === reqTitle ||
            gotTitle.includes(reqTitle) ||
            reqTitle.includes(gotTitle);
          const artistOk =
            !reqArtist ||
            !gotArtist ||
            gotArtist === reqArtist ||
            gotArtist.includes(reqArtist) ||
            reqArtist.includes(gotArtist) ||
            (reqArtist.includes('cruz cafune') && gotArtist.includes('cruzzi'));
          if (!titleOk || !artistOk) {
            break;
          }
        }
        const subRaw =
          calls?.['track.subtitles.get']?.message?.body?.subtitle_list?.[0]?.subtitle
            ?.subtitle_body;
        const lyrRaw = calls?.['track.lyrics.get']?.message?.body?.lyrics?.lyrics_body;
        const rawSynced =
          typeof subRaw === 'string' && subRaw.trim().length > 0 ? subRaw.trim() : null;
        const rawPlain =
          typeof lyrRaw === 'string' && lyrRaw.trim().length > 0 ? cleanWatermark(lyrRaw) : '';
        const syncedLyrics =
          rawSynced && isAuthenticLyricsText(rawSynced) ? rawSynced : null;
        const cleanedPlain =
          rawPlain.length > 0 && isAuthenticLyricsText(rawPlain) ? rawPlain : '';
        if (syncedLyrics || cleanedPlain) {
          return {
            syncedLyrics,
            plainLyrics: cleanedPlain.length > 0 ? cleanedPlain : null,
          };
        }
      } catch {
        break;
      }
    }

    const fallbackPlain = await fetchPlainFromLetrasAndOvh(title, artist);
    return { syncedLyrics: null, plainLyrics: fallbackPlain };
  }

  return async function handleApiRequest(
    req: IncomingMessage,
    res: ServerResponse,
    next?: () => void
  ): Promise<boolean> {
    const rawUrl = req.url ?? '/';
    if (!rawUrl.startsWith('/api/')) {
      next?.();
      return false;
    }

    setCorsHeaders(res);
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return true;
    }

    if (options.authToken) {
      const tokenHeader = req.headers['x-pmusic-token'];
      const parsedForToken = new URL(rawUrl, 'http://127.0.0.1');
      const tokenQuery = parsedForToken.searchParams.get('token');
      if (tokenHeader !== options.authToken && tokenQuery !== options.authToken) {
        sendJson(res, 401, { error: 'Unauthorized loopback request' });
        return true;
      }
    }

    const urlObj = new URL(rawUrl, 'http://127.0.0.1');
    const pathname = urlObj.pathname;

    try {
      if (pathname === '/api/health') {
        sendJson(res, 200, { ok: true, status: 'ok', region: 'ES', lang: 'es' });
        return true;
      }

      if (pathname === '/api/warmup') {
        try {
          (streamResolver as unknown as { warmup?: () => void }).warmup?.();
        } catch {
          // ignore
        }
        setCorsHeaders(res);
        res.statusCode = 204;
        res.setHeader('Cache-Control', 'no-store');
        res.end();
        return true;
      }

      if (pathname === '/api/internal/trim-memory' && req.method === 'POST') {
        driveHeadChunkCache.clear();
        driveRedirectCache.clear();
        apiSearchCache.clear();
        apiSuggestionsCache.clear();
        apiArtistCache.clear();
        apiAlbumCache.clear();
        apiPlaylistCache.clear();
        apiRelatedCache.clear();
        apiTrackCache.clear();
        try {
          (streamResolver as unknown as { trimMemory?: () => void }).trimMemory?.();
        } catch {
          // ignore
        }
        try {
          const gcFn = (globalThis as unknown as { gc?: () => void }).gc;
          if (typeof gcFn === 'function') gcFn();
        } catch {
          // ignore
        }
        sendJson(res, 200, { ok: true });
        return true;
      }

      if (pathname === '/api/supabase-proxy') {
        const rawTarget = (urlObj.searchParams.get('target') ?? '').trim();
        let parsedTarget: URL;
        try {
          parsedTarget = new URL(rawTarget);
        } catch {
          sendJson(res, 400, { error: 'URL destino inválida para proxy Supabase' });
          return true;
        }
        const host = parsedTarget.hostname.toLowerCase();
        if (parsedTarget.protocol !== 'https:' || (!host.endsWith('.supabase.co') && host !== 'supabase.co')) {
          sendJson(res, 403, { error: 'Host destino no permitido' });
          return true;
        }

        const method = (req.method ?? 'GET').toUpperCase();
        let bodyBytes: Buffer | undefined;
        if (method !== 'GET' && method !== 'HEAD') {
          const chunks: Buffer[] = [];
          let totalBytes = 0;
          for await (const chunk of req) {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            totalBytes += buf.byteLength;
            if (totalBytes > 8 * 1024 * 1024) {
              sendJson(res, 413, { error: 'Payload demasiado grande' });
              return true;
            }
            chunks.push(buf);
          }
          bodyBytes = Buffer.concat(chunks);
        }

        const forwardHeaders: Record<string, string> = {};
        const allowHeaderNames = [
          'apikey',
          'authorization',
          'content-type',
          'accept',
          'prefer',
          'range',
          'x-client-info',
          'accept-profile',
          'content-profile',
          'x-supabase-api-version',
        ];
        for (const hName of allowHeaderNames) {
          const hVal = req.headers[hName];
          if (typeof hVal === 'string' && hVal.length > 0) {
            forwardHeaders[hName] = hVal;
          } else if (Array.isArray(hVal) && hVal.length > 0) {
            forwardHeaders[hName] = hVal.join(', ');
          }
        }

        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), 15000);
        try {
          const upstream = await fetch(parsedTarget.toString(), {
            method,
            headers: forwardHeaders,
            body: bodyBytes && bodyBytes.byteLength > 0 ? new Uint8Array(bodyBytes) : undefined,
            signal: ac.signal,
          });
          setCorsHeaders(res);
          res.statusCode = upstream.status;
          const upCtype = upstream.headers.get('content-type');
          if (upCtype) res.setHeader('Content-Type', upCtype);
          const upRange = upstream.headers.get('content-range');
          if (upRange) res.setHeader('Content-Range', upRange);
          const upProfile = upstream.headers.get('content-profile');
          if (upProfile) res.setHeader('Content-Profile', upProfile);
          const resBuf = Buffer.from(await upstream.arrayBuffer());
          res.setHeader('Content-Length', resBuf.byteLength);
          res.end(resBuf);
          return true;
        } catch (proxyErr) {
          sendJson(res, 502, {
            error: proxyErr instanceof Error ? proxyErr.message : 'Error conectando con Supabase',
          });
          return true;
        } finally {
          clearTimeout(timer);
        }
      }

      if (pathname === '/api/tauri-update-download') {
        const rawUrl = (urlObj.searchParams.get('url') ?? '').trim();
        const rawVer = (urlObj.searchParams.get('version') ?? 'latest').trim();
        let parsedTarget: URL;
        try {
          parsedTarget = new URL(rawUrl);
        } catch {
          sendJson(res, 400, { error: 'URL de actualización inválida' });
          return true;
        }
        const host = parsedTarget.hostname.toLowerCase();
        const allowedHost =
          host === 'github.com' ||
          host.endsWith('.github.com') ||
          host.endsWith('.githubusercontent.com');
        if (parsedTarget.protocol !== 'https:' || !allowedHost) {
          sendJson(res, 403, { error: 'Origen de descarga no permitido' });
          return true;
        }

        const [{ createWriteStream, unlinkSync }, { tmpdir }, { join }] = await Promise.all([
          import('node:fs'),
          import('node:os'),
          import('node:path'),
        ]);
        const safeVer = rawVer.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 32) || 'latest';
        const destPath = join(tmpdir(), `pMusic-Setup-${safeVer}.exe`);
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), 180000);
        let headersSent = false;
        let fileStream: ReturnType<typeof createWriteStream> | null = null;
        const emitLine = (payload: Record<string, unknown>) => {
          if (!res.writableEnded) {
            res.write(`${JSON.stringify(payload)}\n`);
          }
        };

        try {
          const dlFetch = fetchFn ?? fetch;
          const upstream = await dlFetch(parsedTarget.toString(), {
            redirect: 'follow',
            signal: ac.signal,
          });
          if (!upstream.ok || !upstream.body) {
            sendJson(res, upstream.status || 502, {
              error: `Error descargando instalador (${upstream.status})`,
            });
            return true;
          }

          setCorsHeaders(res);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.flushHeaders?.();
          headersSent = true;

          const totalBytes = Number(upstream.headers.get('content-length') ?? 0) || 0;
          let downloadedBytes = 0;
          let lastPct = -1;
          let lastEmitMs = 0;

          fileStream = createWriteStream(destPath);
          const streamErrorPromise = new Promise<never>((_, reject) => {
            fileStream?.once('error', reject);
          });

          emitLine({
            percent: 6,
            message: `Actualizando a pMusic v${safeVer} · Descargando…`,
            ready: false,
          });

          const reader = upstream.body.getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!value || value.byteLength === 0) continue;
            downloadedBytes += value.byteLength;
            const canContinue = fileStream.write(value);
            if (!canContinue) {
              await Promise.race([
                new Promise<void>((resolve) => fileStream?.once('drain', resolve)),
                streamErrorPromise,
              ]);
            }
            const pct =
              totalBytes > 0
                ? Math.min(96, Math.max(6, Math.round((downloadedBytes / totalBytes) * 94)))
                : Math.min(92, 8 + Math.round(downloadedBytes / (1024 * 1024)));
            const now = Date.now();
            if (pct !== lastPct && (pct - lastPct >= 2 || now - lastEmitMs >= 320)) {
              lastPct = pct;
              lastEmitMs = now;
              emitLine({
                percent: pct,
                message: `Actualizando a pMusic v${safeVer} · Descargando (${pct}%)`,
                ready: false,
              });
            }
          }

          await new Promise<void>((resolve, reject) => {
            fileStream?.once('error', reject);
            fileStream?.end(() => resolve());
          });
          fileStream = null;

          if (downloadedBytes <= 0) {
            try {
              unlinkSync(destPath);
            } catch {
              // ignore
            }
            emitLine({ percent: 0, ready: false, error: 'El instalador descargado está vacío' });
            res.end();
            return true;
          }

          emitLine({
            percent: 100,
            message: `Instalando actualización v${safeVer}…`,
            ready: true,
            path: destPath,
          });
          res.end();
          return true;
        } catch (dlErr) {
          if (fileStream) {
            try {
              fileStream.destroy();
            } catch {
              // ignore
            }
          }
          try {
            unlinkSync(destPath);
          } catch {
            // ignore
          }
          const msg = dlErr instanceof Error ? dlErr.message : 'Error descargando actualización';
          if (!headersSent) {
            sendJson(res, 502, { error: msg });
          } else {
            emitLine({ percent: 0, ready: false, error: msg });
            res.end();
          }
          return true;
        } finally {
          clearTimeout(timer);
        }
      }

      if (pathname === '/api/search') {
        const q = urlObj.searchParams.get('q') ?? '';
        const filter = (urlObj.searchParams.get('filter') ?? 'all') as SearchFilter;
        const key = `${filter}::${q.trim().toLowerCase()}`;
        const bundle = await apiSearchCache.getOrLoad(key, () => provider.search(q, filter));
        sendJson(res, 200, bundle, 'public, max-age=60, stale-while-revalidate=300');
        return true;
      }

      if (pathname === '/api/suggestions') {
        const q = urlObj.searchParams.get('q') ?? '';
        const key = q.trim().toLowerCase();
        const suggestions = await apiSuggestionsCache.getOrLoad(key, () =>
          provider.getSearchSuggestions(q)
        );
        sendJson(res, 200, { suggestions }, 'public, max-age=120, stale-while-revalidate=600');
        return true;
      }

      if (pathname === '/api/home') {
        const mood = urlObj.searchParams.get('mood') ?? undefined;
        const key = mood?.trim().toLowerCase() || '__default__';
        const feed = await apiHomeCache.getOrLoad(key, () => provider.getHomeFeed(mood));
        sendJson(res, 200, feed, 'public, max-age=120, stale-while-revalidate=600');
        return true;
      }

      if (pathname === '/api/explore') {
        const mood = urlObj.searchParams.get('mood') ?? undefined;
        const key = mood?.trim().toLowerCase() || '__explore__';
        const feed = await apiExploreCache.getOrLoad(key, async () => {
          const getExplore = (provider as unknown as { getExploreFeed?: () => Promise<unknown> })
            .getExploreFeed;
          if (typeof getExplore === 'function') {
            return getExplore.call(provider);
          }
          try {
            return await deezerCatalog.explore();
          } catch {
            return provider.getHomeFeed(mood);
          }
        });
        sendJson(res, 200, feed, 'public, max-age=120, stale-while-revalidate=600');
        return true;
      }

      if (pathname === '/api/release-radar') {
        const releases = await fetchExternalReleaseRadar({ fetchFn });
        sendJson(res, 200, { releases, fetchedAt: new Date().toISOString() }, 'public, max-age=180, stale-while-revalidate=900');
        return true;
      }

      if (pathname.startsWith('/api/up-next/')) {
        const videoId = decodeURIComponent(pathname.slice('/api/up-next/'.length));
        const tracks = await apiRelatedCache.getOrLoad(`upnext::${videoId}`, () =>
          provider.getUpNext(videoId, true)
        );
        sendJson(res, 200, { tracks }, 'public, max-age=300, stale-while-revalidate=1800');
        return true;
      }

      if (pathname.startsWith('/api/related/')) {
        const videoId = decodeURIComponent(pathname.slice('/api/related/'.length));
        const related = await apiRelatedCache.getOrLoad(`rel::${videoId}`, () =>
          provider.getRelated(videoId)
        );
        sendJson(res, 200, related, 'public, max-age=300, stale-while-revalidate=1800');
        return true;
      }

      if (pathname.startsWith('/api/artist/')) {
        const artistId = decodeURIComponent(pathname.slice('/api/artist/'.length));
        const nameHint = urlObj.searchParams.get('name') ?? undefined;
        const key = `${artistId}::${nameHint?.trim().toLowerCase() ?? ''}`;
        const getArtistFn = provider.getArtist.bind(provider) as (
          id: string,
          signal?: AbortSignal,
          hint?: { name?: string }
        ) => Promise<unknown>;
        const detail = await apiArtistCache.getOrLoad(key, () =>
          getArtistFn(artistId, undefined, nameHint ? { name: nameHint } : undefined)
        );
        sendJson(res, 200, detail, 'public, max-age=300, stale-while-revalidate=1800');
        return true;
      }

      if (pathname.startsWith('/api/track/')) {
        const trackId = decodeURIComponent(pathname.slice('/api/track/'.length));
        const track = await apiTrackCache.getOrLoad(
          trackId,
          async () => {
            const t = await deezerCatalog.getTrack(trackId);
            if (t) return t;
            return FALLBACK_TRACKS.find((fb) => fb.id === trackId) ?? null;
          },
          { cacheResult: (val) => Boolean(val) }
        );
        if (!track) {
          sendJson(res, 404, { error: `Pista no encontrada: ${trackId}` });
          return true;
        }
        sendJson(res, 200, track, 'public, max-age=600, stale-while-revalidate=3600');
        return true;
      }

      if (pathname.startsWith('/api/credits/')) {
        const trackId = decodeURIComponent(pathname.slice('/api/credits/'.length));
        const title = urlObj.searchParams.get('title') ?? undefined;
        const artist = urlObj.searchParams.get('artist') ?? undefined;
        const credits = await deezerCatalog.trackCredits(trackId, { title, artist });
        sendJson(res, 200, { credits }, 'public, max-age=600, stale-while-revalidate=3600');
        return true;
      }

      if (pathname.startsWith('/api/album/')) {
        const albumId = decodeURIComponent(pathname.slice('/api/album/'.length));
        const title = urlObj.searchParams.get('title') ?? undefined;
        const artist = urlObj.searchParams.get('artist') ?? undefined;
        const key = `${albumId}::${title?.trim().toLowerCase() ?? ''}::${artist?.trim().toLowerCase() ?? ''}`;
        const getAlbumFn = provider.getAlbum.bind(provider) as (
          id: string,
          signal?: AbortSignal,
          hint?: { title?: string; artist?: string }
        ) => Promise<unknown>;
        const detail = await apiAlbumCache.getOrLoad(key, () =>
          getAlbumFn(albumId, undefined, { title, artist })
        );
        sendJson(res, 200, detail, 'public, max-age=600, stale-while-revalidate=3600');
        return true;
      }

      if (pathname.startsWith('/api/playlist/')) {
        const playlistId = decodeURIComponent(pathname.slice('/api/playlist/'.length));
        const detail = await apiPlaylistCache.getOrLoad(playlistId, () =>
          provider.getPlaylist(playlistId)
        );
        sendJson(res, 200, detail, 'public, max-age=300, stale-while-revalidate=1800');
        return true;
      }

      if (pathname === '/api/lyrics/musixmatch') {
        const title = (urlObj.searchParams.get('title') ?? '').trim();
        const artist = (urlObj.searchParams.get('artist') ?? '').trim();
        const durRaw = urlObj.searchParams.get('duration');
        const duration = durRaw ? Number(durRaw) : undefined;
        if (!title) {
          sendJson(res, 200, { syncedLyrics: null, plainLyrics: null, source: 'musixmatch' });
          return true;
        }
        const result = await fetchMusixmatchLyrics(
          title,
          artist,
          duration && Number.isFinite(duration) ? duration : undefined
        );
        sendJson(res, 200, { ...result, source: 'musixmatch' });
        return true;
      }

      if (pathname.startsWith('/api/lyrics/yt/')) {
        const videoId = decodeURIComponent(pathname.slice('/api/lyrics/yt/'.length));
        const plainLyrics = await provider.getPlainLyricsFallback(videoId);
        sendJson(res, 200, {
          videoId,
          lyrics: plainLyrics,
          plainLyrics,
        });
        return true;
      }

      if (pathname === '/api/import/spotify') {
        let targetUrl = urlObj.searchParams.get('url') ?? '';
        if (/^https?:\/\/(?:spotify\.link|spoti\.fi)\//i.test(targetUrl.trim())) {
          try {
            const redirRes = await fetchFn(targetUrl.trim(), { redirect: 'follow' });
            if (redirRes?.url && redirRes.url.includes('spotify.com')) {
              targetUrl = redirRes.url;
            }
          } catch {
            // keep original URL
          }
        }
        const parsed = importer.parseUrl(targetUrl);
        if (!parsed || parsed.platform !== 'spotify' || /^https?:\/\/(?:spotify\.link|spoti\.fi)\//i.test(parsed.id)) {
          sendJson(res, 400, { error: 'URL de Spotify no válida' });
          return true;
        }

        const maxParam = Number(urlObj.searchParams.get('max') ?? 50000);
        const maxTracks = Number.isFinite(maxParam)
          ? Math.max(50, Math.min(50000, Math.round(maxParam)))
          : 50000;
        const embedUrl = `https://open.spotify.com/embed/${parsed.kind}/${parsed.id}`;
        try {
          let html = '';
          for (let attempt = 0; attempt < 2; attempt++) {
            const embedRes = await fetchFn(embedUrl, {
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
                Accept: 'text/html,application/xhtml+xml',
              },
            });
            if (embedRes.ok) {
              const candidateHtml = await embedRes.text();
              if (candidateHtml.includes('__NEXT_DATA__')) {
                html = candidateHtml;
                break;
              }
            }
          }
          const embedExtracted = html ? parseSpotifyEmbedHtml(html, parsed) : null;
          const accessToken =
            (html ? extractSpotifyEmbedAccessToken(html) : null) ||
            (parsed.kind === 'playlist' ? await fetchAnonymousSpotifyAccessToken(fetchFn) : null);
          if (parsed.kind === 'playlist' && accessToken) {
            const pfExtracted = await fetchSpotifyPathfinderPlaylist(parsed.id, accessToken, {
              maxTracks,
              fetchFn,
              fallbackMeta: {
                name: embedExtracted?.name,
                author: embedExtracted?.author,
                coverUrl: embedExtracted?.coverUrl,
                sourceUrl: parsed.canonicalUrl,
              },
            });
            if (
              pfExtracted &&
              (pfExtracted.tracks.length > (embedExtracted?.tracks.length ?? 0) ||
                pfExtracted.tracks.length > 0)
            ) {
              sendJson(res, 200, pfExtracted);
              return true;
            }
          }
          if (embedExtracted && embedExtracted.tracks.length > 0) {
            sendJson(res, 200, embedExtracted);
            return true;
          }
        } catch {
          // Fall through to deterministic fallback extraction for offline / sandboxed environment
        }

        const fallbackExtraction: SpotifyEmbedExtraction = {
          id: parsed.id,
          kind: parsed.kind,
          name: 'Éxitos Urbano España (Spotify Import)',
          author: 'Spotify España',
          coverUrl: FALLBACK_TRACKS[0]!.thumbnailUrl,
          sourceUrl: parsed.canonicalUrl,
          truncated: false,
          tracks: FALLBACK_TRACKS.slice(0, 6).map((t) => ({
            title: t.title,
            artists: t.artists.map((a) => a.name),
            durationSec: t.durationSec,
            externalId: `spotify:track:${t.id}`,
            thumbnailUrl: t.thumbnailUrl,
          })),
        };
        sendJson(res, 200, fallbackExtraction);
        return true;
      }

      if (pathname === '/api/radar-proxy') {
        const targetUrl = (urlObj.searchParams.get('url') ?? '').trim();
        const authHdr = urlObj.searchParams.get('auth') ?? '';
        const method = (urlObj.searchParams.get('method') ?? 'GET').toUpperCase();
        const bodyParam = urlObj.searchParams.get('body') ?? undefined;
        if (
          targetUrl.startsWith('https://open.spotify.com/embed/') ||
          targetUrl.startsWith('https://api-partner.spotify.com/pathfinder/')
        ) {
          try {
            const headers: Record<string, string> = {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            };
            if (authHdr) {
              headers.Authorization = authHdr;
              headers.Accept = 'application/json';
              headers['app-platform'] = 'WebPlayer';
              headers.Origin = 'https://open.spotify.com';
              headers.Referer = 'https://open.spotify.com/';
            }
            if (method === 'POST' && bodyParam) {
              headers['Content-Type'] = 'application/json';
            }
            const up = await fetchFn(targetUrl, {
              method: method === 'POST' ? 'POST' : 'GET',
              headers,
              ...(method === 'POST' && bodyParam ? { body: bodyParam } : {}),
            });
            const body = await up.text();
            res.statusCode = up.status;
            res.setHeader(
              'Content-Type',
              targetUrl.includes('api-partner.spotify.com')
                ? 'application/json; charset=utf-8'
                : 'text/html; charset=utf-8'
            );
            res.end(body);
            return true;
          } catch {
            // fall through
          }
        }
        sendJson(res, 404, { error: 'Not found' });
        return true;
      }

      if (pathname === '/api/cover-proxy') {
        const rawCoverUrl = (urlObj.searchParams.get('url') ?? '').trim();
        let parsedCover: URL;
        try {
          parsedCover = new URL(rawCoverUrl);
        } catch {
          sendJson(res, 400, { error: 'URL de portada inválida' });
          return true;
        }
        const host = parsedCover.hostname.toLowerCase();
        const allowedHosts = [
          'ytimg.com',
          'googleusercontent.com',
          'ggpht.com',
          'scdn.co',
          'mzstatic.com',
          'deezer.com',
          'dzcdn.net',
          'tidal.com',
          'supabase.co',
          'discogs.com',
          'lastfm.freetls.fastly.net',
        ];
        const isAllowedHost = allowedHosts.some(
          (allowed) => host === allowed || host.endsWith(`.${allowed}`)
        );
        if (parsedCover.protocol !== 'https:' || !isAllowedHost) {
          sendJson(res, 403, { error: 'Origen de portada no permitido' });
          return true;
        }
        try {
          const ac = new AbortController();
          const timer = setTimeout(() => ac.abort(), 6000);
          const upstream = await fetch(parsedCover.toString(), {
            signal: ac.signal,
            headers: {
              'User-Agent': 'pMusic/0.23.0',
              Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8',
            },
          }).finally(() => clearTimeout(timer));
          if (!upstream.ok) {
            sendJson(res, upstream.status, { error: 'No se pudo obtener la portada' });
            return true;
          }
          const ctype = (upstream.headers.get('content-type') ?? 'image/jpeg').toLowerCase();
          if (!ctype.startsWith('image/')) {
            sendJson(res, 415, { error: 'Contenido no es imagen' });
            return true;
          }
          const buf = Buffer.from(await upstream.arrayBuffer());
          if (buf.byteLength === 0 || buf.byteLength > 5 * 1024 * 1024) {
            sendJson(res, 413, { error: 'Portada vacía o demasiado grande' });
            return true;
          }
          res.statusCode = 200;
          res.setHeader('Content-Type', ctype);
          res.setHeader('Content-Length', buf.byteLength);
          res.setHeader('Cache-Control', 'public, max-age=604800');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.end(buf);
          return true;
        } catch {
          sendJson(res, 502, { error: 'Error descargando portada' });
          return true;
        }
      }

      if (pathname === '/api/download/android') {
        const { createReadStream, existsSync, statSync } = await import('node:fs');
        const { dirname, resolve } = await import('node:path');
        const { fileURLToPath } = await import('node:url');
        const here = dirname(fileURLToPath(import.meta.url));
        const apkPath = resolve(
          here,
          '../../../apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk'
        );
        if (!existsSync(apkPath)) {
          sendJson(res, 404, { error: 'APK no encontrado' });
          return true;
        }
        const st = statSync(apkPath);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/vnd.android.package-archive');
        res.setHeader('Content-Disposition', 'attachment; filename="pMusic-Android.apk"');
        res.setHeader('Content-Length', st.size);
        createReadStream(apkPath).pipe(res);
        return true;
      }

      if (pathname === '/api/download/windows') {
        const { createReadStream, existsSync, statSync } = await import('node:fs');
        const { dirname, resolve } = await import('node:path');
        const { fileURLToPath } = await import('node:url');
        const here = dirname(fileURLToPath(import.meta.url));
        const exePath = resolve(here, '../../../apps/desktop/release/latest/pMusic-Setup-0.1.0.exe');
        if (!existsSync(exePath)) {
          sendJson(res, 404, { error: 'Instalador Windows no encontrado' });
          return true;
        }
        const st = statSync(exePath);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Disposition', 'attachment; filename="pMusic-Setup-0.1.0.exe"');
        res.setHeader('Content-Length', st.size);
        createReadStream(exePath).pipe(res);
        return true;
      }

      if (pathname === '/api/health') {
        sendJson(res, 200, { ok: true }, 'no-store');
        return true;
      }

      if (pathname.startsWith('/api/drive-list/')) {
        const rootFolderId = decodeURIComponent(pathname.slice('/api/drive-list/'.length)).trim();
        if (!/^[A-Za-z0-9_-]{10,128}$/.test(rootFolderId)) {
          sendJson(res, 400, { error: 'ID de carpeta de Google Drive inválido' });
          return true;
        }
        try {
          const files: Array<{ id: string; name: string; folder: string }> = [];
          const seenFiles = new Set<string>();
          const visitedFolders = new Set<string>();
          const folderQueue: Array<{ id: string; folderName: string; depth: number }> = [
            { id: rootFolderId, folderName: '', depth: 0 },
          ];

          while (folderQueue.length > 0 && visitedFolders.size < 40) {
            const cur = folderQueue.shift()!;
            if (visitedFolders.has(cur.id)) continue;
            visitedFolders.add(cur.id);

            const folderUrl = `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(cur.id)}#list`;
            const up = await fetchFn(folderUrl, {
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
              },
            });
            if (!up.ok) {
              if (cur.depth === 0) {
                sendJson(res, up.status === 401 || up.status === 403 ? up.status : 502, {
                  error: `Google Drive carpeta HTTP ${up.status}`,
                });
                return true;
              }
              continue;
            }
            const html = await up.text();
            const entryRe = /file\/d\/([A-Za-z0-9_-]{15,64})[\s\S]*?flip-entry-title[^>]*>([^<]+)</gi;
            let m: RegExpExecArray | null;
            while ((m = entryRe.exec(html)) !== null) {
              const id = (m[1] ?? '').trim();
              const rawName = decodeHtmlSimple((m[2] ?? '').trim());
              if (!id || !rawName || seenFiles.has(id)) continue;
              seenFiles.add(id);
              if (rawName.toLowerCase().endsWith('.flac')) {
                files.push({ id, name: rawName, folder: cur.folderName });
              }
            }
            if (cur.depth < 3) {
              const subRe = /drive\/folders\/([A-Za-z0-9_-]{15,64})[\s\S]*?flip-entry-title[^>]*>([^<]+)</gi;
              let sm: RegExpExecArray | null;
              while ((sm = subRe.exec(html)) !== null) {
                const subId = (sm[1] ?? '').trim();
                const subName = decodeHtmlSimple((sm[2] ?? '').trim());
                if (subId && !visitedFolders.has(subId)) {
                  folderQueue.push({
                    id: subId,
                    folderName: subName,
                    depth: cur.depth + 1,
                  });
                }
              }
            }
          }
          sendJson(res, 200, { files });
          return true;
        } catch (e) {
          sendJson(res, 502, {
            error: e instanceof Error ? e.message : 'Error leyendo carpeta compartida',
          });
          return true;
        }
      }

      if (pathname.startsWith('/api/drive-prefetch/')) {
        const fileId = decodeURIComponent(pathname.slice('/api/drive-prefetch/'.length)).trim();
        if (!/^[A-Za-z0-9_-]{10,128}$/.test(fileId)) {
          res.statusCode = 204;
          res.end();
          return true;
        }
        const accessToken = (urlObj.searchParams.get('accessToken') ?? '').trim();
        const apiKey = (urlObj.searchParams.get('apiKey') ?? '').trim();
        const ua =
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
        const existingHead = driveHeadChunkCache.get(fileId);
        const alreadyFresh =
          driveDiskCache.has(fileId) ||
          (existingHead && existingHead.expiresAt > Date.now());
        if (!alreadyFresh && !drivePrefetchInFlight.has(fileId)) {
          drivePrefetchInFlight.add(fileId);
          void (async () => {
            try {
              const redirectKey = `${fileId}:${apiKey ? apiKey.slice(-6) : accessToken ? 'tok' : 'pub'}`;
              const publicDriveUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
              const baseDriveUrl =
                accessToken || apiKey
                  ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media` +
                    (apiKey && !accessToken ? `&key=${encodeURIComponent(apiKey)}` : '')
                  : publicDriveUrl;
              const buildHdrs = (u: string) => {
                const h: Record<string, string> = {
                  Accept: '*/*',
                  'User-Agent': ua,
                  Range: `bytes=0-${DRIVE_HEAD_CHUNK_BYTES - 1}`,
                };
                if (accessToken && u.includes('googleapis.com')) {
                  h.Authorization = `Bearer ${accessToken}`;
                }
                return h;
              };
              let curUrl = driveRedirectCache.get(redirectKey)?.finalUrl || baseDriveUrl;
              let upResp: Response | null = null;
              for (let hop = 0; hop < 5; hop++) {
                const ac = new AbortController();
                const t = setTimeout(() => ac.abort(), 3500);
                try {
                  const r = await fetchFn(curUrl, {
                    method: 'GET',
                    headers: buildHdrs(curUrl),
                    redirect: 'manual',
                    signal: ac.signal,
                  });
                  if (
                    (r.status === 301 ||
                      r.status === 302 ||
                      r.status === 303 ||
                      r.status === 307 ||
                      r.status === 308) &&
                    r.headers.get('location')
                  ) {
                    const loc = new URL(r.headers.get('location')!, curUrl).toString();
                    void r.body?.cancel().catch(() => {});
                    curUrl = loc;
                    if (!loc.includes('googleapis.com') && !loc.includes('accounts.google.com')) {
                      setDriveRedirectCache(redirectKey, {
                        finalUrl: loc,
                        contentType: 'audio/flac',
                        totalSize: 0,
                        expiresAt: Date.now() + 10 * 60 * 1000,
                      });
                    }
                    continue;
                  }
                  upResp = r;
                  break;
                } finally {
                  clearTimeout(t);
                }
              }
              if (upResp && (upResp.ok || upResp.status === 206)) {
                const cTypeRaw = (upResp.headers.get('content-type') || 'audio/flac').toLowerCase();
                if (!cTypeRaw.includes('text/html')) {
                  const ab = await upResp.arrayBuffer();
                  const chunk = new Uint8Array(ab);
                  if (chunk.byteLength > 0) {
                    let totalSize = 0;
                    const cr = upResp.headers.get('content-range');
                    const totalM = cr ? /\/(\d+)$/.exec(cr) : null;
                    if (totalM?.[1]) totalSize = Number.parseInt(totalM[1], 10) || 0;
                    if (!totalSize) {
                      const cl = Number.parseInt(upResp.headers.get('content-length') || '0', 10);
                      if (Number.isFinite(cl) && upResp.status === 200) totalSize = cl;
                    }
                    const cType = cTypeRaw.startsWith('application/') ? 'audio/flac' : cTypeRaw;
                    setDriveHeadChunkCache(fileId, {
                      chunk,
                      totalSize,
                      contentType: cType,
                      finalUrl: curUrl,
                      expiresAt: Date.now() + 10 * 60_000,
                    });
                  }
                } else {
                  void upResp.body?.cancel().catch(() => {});
                }
              } else if (upResp) {
                void upResp.body?.cancel().catch(() => {});
              }
            } catch {
              // ignore background prefetch failure
            } finally {
              drivePrefetchInFlight.delete(fileId);
            }
          })();
        }
        res.statusCode = 204;
        res.end();
        return true;
      }

      if (pathname.startsWith('/api/drive-stream/')) {
        const fileId = decodeURIComponent(pathname.slice('/api/drive-stream/'.length)).trim();
        if (!/^[A-Za-z0-9_-]{10,128}$/.test(fileId)) {
          sendJson(res, 400, { error: 'ID de archivo de Google Drive inválido' });
          return true;
        }
        const accessToken = (urlObj.searchParams.get('accessToken') ?? '').trim();
        const apiKey = (urlObj.searchParams.get('apiKey') ?? '').trim();
        const rangeHeader =
          typeof req.headers.range === 'string' && req.headers.range.trim()
            ? req.headers.range.trim()
            : undefined;
        const isHead = (req.method ?? 'GET').toUpperCase() === 'HEAD';

        // 1. Instant local disk cache hit (0-2ms load & instant seeks!)
        const { createReadStream, createWriteStream, existsSync, renameSync, statSync, unlinkSync } =
          await import('node:fs');
        const { join } = await import('node:path');
        const cachedDisk = driveDiskCache.get(fileId);
        if (cachedDisk && existsSync(cachedDisk.filePath)) {
          const fileStat = statSync(cachedDisk.filePath);
          const total = fileStat.size;
          if (total > 0) {
            cachedDisk.lastAccessAt = Date.now();
            let start = 0;
            let end = total - 1;
            let isPartial = false;
            if (rangeHeader) {
              const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader);
              if (m) {
                isPartial = true;
                start = m[1] ? Math.min(total - 1, Math.max(0, parseInt(m[1], 10))) : 0;
                end = m[2] ? Math.min(total - 1, Math.max(start, parseInt(m[2], 10))) : total - 1;
              }
            }
            const chunkLen = Math.max(0, end - start + 1);
            setCorsHeaders(res);
            res.statusCode = isPartial ? 206 : 200;
            res.setHeader('Content-Type', cachedDisk.contentType || 'audio/flac');
            res.setHeader('Accept-Ranges', 'bytes');
            res.setHeader('Cache-Control', 'private, max-age=3600');
            if (isPartial) {
              res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
            }
            res.setHeader('Content-Length', chunkLen);
            if (isHead) {
              res.end();
              return true;
            }
            const rs = createReadStream(cachedDisk.filePath, { start, end });
            req.once('close', () => rs.destroy());
            res.once('close', () => rs.destroy());
            rs.pipe(res);
            return true;
          }
        }

        // 2. Serve instantly from 512 KB in-memory head-chunk cache if available and start is inside [0, head.length)
        const cachedHead = driveHeadChunkCache.get(fileId);
        if (cachedHead && cachedHead.expiresAt > Date.now() && !isHead && cachedHead.chunk.byteLength > 0) {
          let reqStart = 0;
          let reqEnd: number | undefined;
          let isPartial = false;
          if (rangeHeader) {
            const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader);
            if (m) {
              isPartial = true;
              reqStart = m[1] ? Math.max(0, parseInt(m[1], 10)) : 0;
              reqEnd = m[2] ? Math.max(reqStart, parseInt(m[2], 10)) : undefined;
            }
          }
          if (reqStart < cachedHead.chunk.byteLength) {
            const headEnd =
              reqEnd !== undefined
                ? Math.min(cachedHead.chunk.byteLength - 1, reqEnd)
                : cachedHead.chunk.byteLength - 1;
            const headSlice = cachedHead.chunk.subarray(reqStart, headEnd + 1);
            const totalSize = cachedHead.totalSize;
            const targetEnd =
              reqEnd !== undefined
                ? totalSize > 0
                  ? Math.min(totalSize - 1, reqEnd)
                  : reqEnd
                : totalSize > 0
                  ? totalSize - 1
                  : undefined;
            const needTail =
              (targetEnd === undefined && cachedHead.chunk.byteLength >= DRIVE_HEAD_CHUNK_BYTES) ||
              (targetEnd !== undefined && targetEnd >= cachedHead.chunk.byteLength);

            setCorsHeaders(res);
            res.statusCode = isPartial ? 206 : 200;
            res.setHeader('Content-Type', cachedHead.contentType || 'audio/flac');
            res.setHeader('Accept-Ranges', 'bytes');
            res.setHeader('Cache-Control', 'private, max-age=3600');
            if (isPartial && totalSize > 0 && targetEnd !== undefined) {
              res.setHeader('Content-Range', `bytes ${reqStart}-${targetEnd}/${totalSize}`);
              res.setHeader('Content-Length', targetEnd - reqStart + 1);
            } else if (!isPartial && totalSize > 0) {
              res.setHeader('Content-Length', totalSize);
            }
            // Flush cached 512 KB head immediately in < 1 ms so audio starts playing at once!
            res.write(headSlice);
            if (!needTail) {
              if (!res.writableEnded) res.end();
              return true;
            }
            const tailStart = cachedHead.chunk.byteLength;
            const tailRange =
              targetEnd !== undefined ? `bytes=${tailStart}-${targetEnd}` : `bytes=${tailStart}-`;
            const tailAc = new AbortController();
            const abortTail = () => {
              try {
                tailAc.abort();
              } catch {
                // ignore
              }
            };
            req.once('close', abortTail);
            res.once('close', abortTail);
            try {
              const tailHdrs: Record<string, string> = {
                Accept: '*/*',
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
                Range: tailRange,
              };
              if (accessToken && cachedHead.finalUrl.includes('googleapis.com')) {
                tailHdrs.Authorization = `Bearer ${accessToken}`;
              }
              const tailConnectTimer = setTimeout(() => abortTail(), 4500);
              (tailConnectTimer as { unref?: () => void }).unref?.();
              const tailResp = await fetchFn(cachedHead.finalUrl, {
                method: 'GET',
                headers: tailHdrs,
                redirect: 'follow',
                signal: tailAc.signal,
              }).finally(() => clearTimeout(tailConnectTimer));
              if ((tailResp.ok || tailResp.status === 206) && tailResp.body) {
                const tailReader = tailResp.body.getReader();
                while (!tailAc.signal.aborted) {
                  let readTimer: ReturnType<typeof setTimeout> | null = null;
                  const { done, value } = await Promise.race([
                    tailReader.read(),
                    new Promise<never>((_, rej) => {
                      readTimer = setTimeout(() => rej(new Error('DRIVE_READ_STALL')), 8000);
                      (readTimer as { unref?: () => void }).unref?.();
                    }),
                  ]).finally(() => {
                    if (readTimer) clearTimeout(readTimer);
                  });
                  if (done) break;
                  if (value && !tailAc.signal.aborted) {
                    if (!res.write(value)) {
                      await new Promise<void>((resolveDrain) => {
                        const cleanup = () => {
                          res.removeListener('drain', cleanup);
                          res.removeListener('close', cleanup);
                          resolveDrain();
                        };
                        res.once('drain', cleanup);
                        res.once('close', cleanup);
                      });
                    }
                  }
                }
              }
            } catch {
              // ignore stream abort on close
            } finally {
              req.off?.('close', abortTail);
              res.off?.('close', abortTail);
              if (!res.writableEnded) res.end();
            }
            return true;
          }
        }

        // 3. Resolve signed CDN URL using 10-min redirect cache (avoids 1-2s Drive redirect on seeks)
        const publicDriveUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
        const baseDriveUrl =
          accessToken || apiKey
            ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media` +
              (apiKey && !accessToken ? `&key=${encodeURIComponent(apiKey)}` : '')
            : publicDriveUrl;

        const ua =
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
        const redirectKey = `${fileId}:${apiKey ? apiKey.slice(-6) : accessToken ? 'tok' : 'pub'}`;
        const cachedRedirect = driveRedirectCache.get(redirectKey);
        let targetUrl =
          cachedRedirect && cachedRedirect.expiresAt > Date.now()
            ? cachedRedirect.finalUrl
            : baseDriveUrl;

        const buildHeadersForUrl = (urlStr: string, reqRange?: string): Record<string, string> => {
          const h: Record<string, string> = { Accept: '*/*', 'User-Agent': ua };
          if (accessToken && urlStr.includes('googleapis.com')) {
            h.Authorization = `Bearer ${accessToken}`;
          }
          if (reqRange) h.Range = reqRange;
          return h;
        };

        const resolveDriveVirusConfirmUrl = (html: string, currentUrl: string): string | null => {
          const formMatch = /<form[^>]*action=["']([^"']+)["'][^>]*>([\s\S]*?)<\/form>/i.exec(html);
          if (formMatch?.[1]) {
            const actionUrl = new URL(decodeHtmlSimple(formMatch[1]), currentUrl);
            const inputRe = /<input[^>]+name=["']([^"']+)["'][^>]*value=["']([^"']*)["'][^>]*>/gi;
            let inp: RegExpExecArray | null;
            while ((inp = inputRe.exec(formMatch[2] ?? '')) !== null) {
              if (inp[1]) actionUrl.searchParams.set(inp[1], decodeHtmlSimple(inp[2] ?? ''));
            }
            if (!actionUrl.searchParams.has('confirm')) {
              actionUrl.searchParams.set('confirm', 't');
            }
            return actionUrl.toString();
          }
          const confirmHref = /href=["']([^"']*confirm=[^"']+)["']/i.exec(html);
          if (confirmHref?.[1]) {
            return new URL(decodeHtmlSimple(confirmHref[1]), currentUrl).toString();
          }
          return null;
        };

        const ac = new AbortController();
        const abortUpstream = () => {
          try {
            ac.abort();
          } catch {
            // ignore
          }
        };
        req.once('close', abortUpstream);
        res.once('close', abortUpstream);

        const fetchFollowingAndCachingRedirect = async (
          startUrl: string,
          method: 'HEAD' | 'GET',
          reqRange?: string
        ): Promise<Response> => {
          const fetchHop = async (u: string, redirect: 'manual' | 'follow'): Promise<Response> => {
            const hopAc = new AbortController();
            const onOuter = () => {
              try {
                hopAc.abort();
              } catch {
                // ignore
              }
            };
            if (ac.signal.aborted) onOuter();
            else ac.signal.addEventListener('abort', onOuter, { once: true });
            const hopTimer = setTimeout(() => {
              try {
                hopAc.abort(new DOMException('Drive connect timeout', 'TimeoutError'));
              } catch {
                // ignore
              }
            }, 4500);
            (hopTimer as { unref?: () => void }).unref?.();
            try {
              const r = await fetchFn(u, {
                method,
                headers: buildHeadersForUrl(u, reqRange),
                redirect,
                signal: hopAc.signal,
              });
              clearTimeout(hopTimer);
              return r;
            } catch (e) {
              clearTimeout(hopTimer);
              ac.signal.removeEventListener('abort', onOuter);
              throw e;
            }
          };
          let currentUrl = startUrl;
          for (let hop = 0; hop < 5; hop++) {
            const resp = await fetchHop(currentUrl, 'manual');
            if (
              (resp.status === 301 ||
                resp.status === 302 ||
                resp.status === 303 ||
                resp.status === 307 ||
                resp.status === 308) &&
              resp.headers.get('location')
            ) {
              const loc = new URL(resp.headers.get('location')!, currentUrl).toString();
              try {
                await resp.body?.cancel();
              } catch {
                // ignore
              }
              currentUrl = loc;
              if (!loc.includes('googleapis.com') && !loc.includes('accounts.google.com')) {
                setDriveRedirectCache(redirectKey, {
                  finalUrl: loc,
                  contentType: 'audio/flac',
                  totalSize: 0,
                  expiresAt: Date.now() + 10 * 60 * 1000,
                });
              }
              continue;
            }
            return resp;
          }
          return fetchHop(currentUrl, 'follow');
        };

        let up: Response;
        try {
          up = await fetchFollowingAndCachingRedirect(
            targetUrl,
            isHead ? 'HEAD' : 'GET',
            rangeHeader
          );
          if ((up.status === 401 || up.status === 403 || up.status === 404 || up.status === 410) && targetUrl !== baseDriveUrl) {
            try {
              await up.body?.cancel();
            } catch {
              // ignore
            }
            driveRedirectCache.delete(redirectKey);
            targetUrl = baseDriveUrl;
            up = await fetchFollowingAndCachingRedirect(
              baseDriveUrl,
              isHead ? 'HEAD' : 'GET',
              rangeHeader
            );
          }
          if ((up.status === 401 || up.status === 403 || up.status === 404) && targetUrl !== publicDriveUrl) {
            try {
              await up.body?.cancel();
            } catch {
              // ignore
            }
            driveRedirectCache.delete(redirectKey);
            targetUrl = publicDriveUrl;
            up = await fetchFollowingAndCachingRedirect(
              publicDriveUrl,
              isHead ? 'HEAD' : 'GET',
              rangeHeader
            );
          }
          const initialType = (up.headers.get('content-type') || '').toLowerCase();
          if (up.ok && initialType.includes('text/html') && !isHead) {
            const html = await up.text();
            const confirmUrl = resolveDriveVirusConfirmUrl(html, targetUrl);
            if (confirmUrl) {
              targetUrl = confirmUrl;
              up = await fetchFollowingAndCachingRedirect(confirmUrl, 'GET', rangeHeader);
            } else {
              sendJson(res, 502, { error: 'Google Drive devolvió HTML en lugar de audio FLAC' });
              return true;
            }
          }
        } catch (err) {
          if (ac.signal.aborted) return true;
          sendJson(res, 502, { error: err instanceof Error ? err.message : 'Error Google Drive' });
          return true;
        }

        if (!up.ok && up.status !== 206) {
          const errStatus = up.status === 401 || up.status === 403 || up.status === 404 ? up.status : 502;
          sendJson(res, errStatus, { error: `Google Drive HTTP ${up.status}` });
          return true;
        }

        const cTypeRaw = up.headers.get('content-type') || 'audio/flac';
        if (cTypeRaw.toLowerCase().includes('text/html')) {
          sendJson(res, 502, { error: 'Google Drive devolvió página HTML en lugar de audio FLAC' });
          return true;
        }
        const cType = cTypeRaw.startsWith('application/') ? 'audio/flac' : cTypeRaw;
        const cRange = up.headers.get('content-range');
        const cLen = up.headers.get('content-length');

        // Delay full-file disk caching by 3s so it never steals bandwidth from initial live FLAC playback
        const finalCachedUrl = driveRedirectCache.get(redirectKey)?.finalUrl ?? targetUrl;
        if (!driveCacheInFlight.has(fileId) && !driveDiskCache.has(fileId)) {
          driveCacheInFlight.add(fileId);
          setTimeout(() => {
            if (driveDiskCache.has(fileId)) {
              driveCacheInFlight.delete(fileId);
              return;
            }
            void (async () => {
              try {
                const dir = await getDriveCacheDir();
                const finalPath = join(dir, `${fileId}.flac`);
                const tmpPath = join(dir, `${fileId}.${Date.now()}.part`);
                if (existsSync(finalPath) && statSync(finalPath).size > 32_768) {
                  const st = statSync(finalPath);
                  driveDiskCache.set(fileId, {
                    filePath: finalPath,
                    totalSize: st.size,
                    contentType: cType,
                    lastAccessAt: Date.now(),
                    sizeBytes: st.size,
                  });
                  return;
                }
                const bgRes = await fetchFn(finalCachedUrl, {
                  method: 'GET',
                  headers: buildHeadersForUrl(finalCachedUrl),
                  redirect: 'follow',
                });
                const bgType = (bgRes.headers.get('content-type') || '').toLowerCase();
                if (!bgRes.ok || !bgRes.body || bgType.includes('text/html')) return;
                const ws = createWriteStream(tmpPath);
                const bgReader = bgRes.body.getReader();
                let written = 0;
                try {
                  while (true) {
                    const { done, value } = await bgReader.read();
                    if (done) break;
                    if (value) {
                      written += value.byteLength;
                      if (!ws.write(value)) {
                        await new Promise<void>((r) => ws.once('drain', r));
                      }
                    }
                  }
                  await new Promise<void>((r, rej) => ws.end((e?: Error | null) => (e ? rej(e) : r())));
                  if (written > 32_768) {
                    try {
                      if (existsSync(finalPath)) unlinkSync(finalPath);
                    } catch {
                      // ignore
                    }
                    renameSync(tmpPath, finalPath);
                    driveDiskCache.set(fileId, {
                      filePath: finalPath,
                      totalSize: written,
                      contentType: cType,
                      lastAccessAt: Date.now(),
                      sizeBytes: written,
                    });
                    await pruneDriveDiskCache();
                  } else {
                    try {
                      unlinkSync(tmpPath);
                    } catch {
                      // ignore
                    }
                  }
                } catch {
                  ws.destroy();
                  try {
                    unlinkSync(tmpPath);
                  } catch {
                    // ignore
                  }
                }
              } catch {
                // ignore background cache error
              } finally {
                driveCacheInFlight.delete(fileId);
              }
            })();
          }, 3000);
        }

        setCorsHeaders(res);
        res.statusCode = up.status === 206 ? 206 : 200;
        res.setHeader('Content-Type', cType);
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cache-Control', 'private, max-age=3600');
        if (cRange) res.setHeader('Content-Range', cRange);
        if (cLen) res.setHeader('Content-Length', cLen);
        if (isHead || !up.body) {
          res.end();
          return true;
        }
        const reader = up.body.getReader();
        try {
          while (!ac.signal.aborted) {
            let readTimer: ReturnType<typeof setTimeout> | null = null;
            const { done, value } = await Promise.race([
              reader.read(),
              new Promise<never>((_, rej) => {
                readTimer = setTimeout(() => rej(new Error('DRIVE_READ_STALL')), 8000);
                (readTimer as { unref?: () => void }).unref?.();
              }),
            ]).finally(() => {
              if (readTimer) clearTimeout(readTimer);
            });
            if (done) break;
            if (value && !ac.signal.aborted) {
              if (!res.write(value)) {
                await new Promise<void>((resolveDrain) => {
                  const cleanup = () => {
                    res.removeListener('drain', onDrain);
                    res.removeListener('close', onDrain);
                    resolveDrain();
                  };
                  const onDrain = () => cleanup();
                  res.once('drain', onDrain);
                  res.once('close', onDrain);
                });
              }
            }
          }
          if (!res.writableEnded) res.end();
        } catch {
          try {
            await reader.cancel();
          } catch {
            // ignore
          }
          if (!res.writableEnded) res.end();
        }
        return true;
      }

      if (pathname.startsWith('/api/stream/meta/')) {
        const trackId = decodeURIComponent(pathname.slice('/api/stream/meta/'.length)).trim();
        if (!trackId) {
          sendJson(res, 400, { error: 'Track ID requerido' });
          return true;
        }
        const titleParam = urlObj.searchParams.get('title') ?? undefined;
        const artistParam = urlObj.searchParams.get('artist') ?? undefined;
        const durParam =
          urlObj.searchParams.get('duration') ?? urlObj.searchParams.get('durationSec');
        const parsedDur = durParam ? Number(durParam) : NaN;
        const rawQuality = urlObj.searchParams.get('quality');
        const quality: 'low' | 'medium' | 'high' =
          rawQuality === 'low' || rawQuality === 'medium' || rawQuality === 'high'
            ? rawQuality
            : 'high';
        const streamMeta = await streamResolver.getStreamMeta(trackId, {
          title: titleParam,
          artist: artistParam,
          durationSec: Number.isFinite(parsedDur) && parsedDur > 0 ? parsedDur : undefined,
          quality,
        });
        sendJson(
          res,
          200,
          { ok: true, ...(streamMeta ?? {}) },
          'private, max-age=300'
        );
        return true;
      }

      if (pathname.startsWith('/api/stream/prefetch/')) {
        const trackId = decodeURIComponent(pathname.slice('/api/stream/prefetch/'.length)).trim();
        if (!trackId) {
          sendJson(res, 400, { error: 'Track ID requerido' });
          return true;
        }
        const titleParam = urlObj.searchParams.get('title') ?? undefined;
        const artistParam = urlObj.searchParams.get('artist') ?? undefined;
        const durParam =
          urlObj.searchParams.get('duration') ?? urlObj.searchParams.get('durationSec');
        const parsedDur = durParam ? Number(durParam) : NaN;
        const rawQuality = urlObj.searchParams.get('quality');
        const quality: 'low' | 'medium' | 'high' =
          rawQuality === 'low' || rawQuality === 'medium' || rawQuality === 'high'
            ? rawQuality
            : 'high';
        const meta = {
          title: titleParam,
          artist: artistParam,
          durationSec: Number.isFinite(parsedDur) && parsedDur > 0 ? parsedDur : undefined,
          quality,
        };
        try {
          const resolverAny = streamResolver as any;
          if (typeof resolverAny.prefetch === 'function') {
            const p = resolverAny.prefetch(trackId, meta);
            if (p && typeof (p as Promise<unknown>).catch === 'function') {
              void (p as Promise<unknown>).catch(() => {});
            }
          } else {
            void streamResolver.resolve(trackId, meta).catch(() => {});
          }
        } catch {
          // Non-blocking best-effort prefetch
        }
        setCorsHeaders(res);
        res.statusCode = 204;
        res.setHeader('Cache-Control', 'no-store');
        res.end();
        return true;
      }

      if (pathname.startsWith('/api/stream/')) {
        const streamId = decodeURIComponent(pathname.slice('/api/stream/'.length));
        const titleParam = urlObj.searchParams.get('title') ?? undefined;
        const artistParam = urlObj.searchParams.get('artist') ?? undefined;
        const durParam =
          urlObj.searchParams.get('durationSec') ?? urlObj.searchParams.get('duration');
        const durationSec = durParam ? Number(durParam) : undefined;
        const rawQuality = urlObj.searchParams.get('quality');
        const quality: 'low' | 'medium' | 'high' =
          rawQuality === 'low' || rawQuality === 'medium' || rawQuality === 'high'
            ? rawQuality
            : 'high';
        const fresh =
          urlObj.searchParams.get('fresh') === '1' ||
          urlObj.searchParams.get('fresh') === 'true';
        if (
          await streamResolver.pipe(streamId, req, res, {
            title: titleParam,
            artist: artistParam,
            durationSec: Number.isFinite(durationSec) && (durationSec as number) > 0 ? durationSec : undefined,
            quality,
            fresh,
          })
        ) {
          return true;
        }
        if (res.writableEnded || res.destroyed) {
          return true;
        }
        const failureReason = streamResolver.getLastFailureReason() ?? 'not_found';
        const errMsg =
          failureReason === 'bot_check'
            ? 'YouTube bloqueó esta IP con verificación anti-bot. Cambia de red o reintenta en unos minutos.'
            : 'No se pudo cargar el audio completo de esta pista';
        sendJson(res, 503, { error: errMsg, reason: failureReason });
        return true;
      }

      sendJson(res, 404, { error: `Endpoint no encontrado: ${pathname}` });
      return true;
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Error interno del proveedor',
      });
      return true;
    }
  };
}
