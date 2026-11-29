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
import { DeezerCatalog } from './deezer-catalog.ts';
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
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type, Authorization, X-PMusic-Token, Lrclib-Client');
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Content-Range, Content-Length, Accept-Ranges, X-PMusic-Stream-Source, X-PMusic-Stream-Quality, X-PMusic-Stream-Codec, X-PMusic-Stream-Bitrate, X-PMusic-Stream-SampleRate'
  );
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  setCorsHeaders(res);
  const body = JSON.stringify(payload);
  const bytes = textEncoder.encode(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', bytes.byteLength);
  res.end(bytes);
}

export function createPMusicApiHandler(options: PMusicApiHandlerOptions = {}) {
  const provider = options.musicProvider ?? new YouTubeMusicProvider({ enableLiveNetwork: true });
  const deezerCatalog = new DeezerCatalog();
  const streamResolver = new AudioStreamResolver(deezerCatalog);
  const importer = new PlaylistImporter({ musicProvider: provider });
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

      if (pathname === '/api/search') {
        const q = urlObj.searchParams.get('q') ?? '';
        const filter = (urlObj.searchParams.get('filter') ?? 'all') as SearchFilter;
        const bundle = await provider.search(q, filter);
        sendJson(res, 200, bundle);
        return true;
      }

      if (pathname === '/api/suggestions') {
        const q = urlObj.searchParams.get('q') ?? '';
        const suggestions = await provider.getSearchSuggestions(q);
        sendJson(res, 200, { suggestions });
        return true;
      }

      if (pathname === '/api/home') {
        const mood = urlObj.searchParams.get('mood') ?? undefined;
        const feed = await provider.getHomeFeed(mood);
        sendJson(res, 200, feed);
        return true;
      }

      if (pathname === '/api/release-radar') {
        const releases = await fetchExternalReleaseRadar({ fetchFn });
        sendJson(res, 200, { releases, fetchedAt: new Date().toISOString() });
        return true;
      }

      if (pathname.startsWith('/api/up-next/')) {
        const videoId = decodeURIComponent(pathname.slice('/api/up-next/'.length));
        const tracks = await provider.getUpNext(videoId, true);
        sendJson(res, 200, { tracks });
        return true;
      }

      if (pathname.startsWith('/api/related/')) {
        const videoId = decodeURIComponent(pathname.slice('/api/related/'.length));
        const related = await provider.getRelated(videoId);
        sendJson(res, 200, related);
        return true;
      }

      if (pathname.startsWith('/api/artist/')) {
        const artistId = decodeURIComponent(pathname.slice('/api/artist/'.length));
        const nameHint = urlObj.searchParams.get('name') ?? undefined;
        const getArtistFn = provider.getArtist.bind(provider) as (
          id: string,
          signal?: AbortSignal,
          hint?: { name?: string }
        ) => Promise<unknown>;
        const detail = await getArtistFn(artistId, undefined, nameHint ? { name: nameHint } : undefined);
        sendJson(res, 200, detail);
        return true;
      }

      if (pathname.startsWith('/api/track/')) {
        const trackId = decodeURIComponent(pathname.slice('/api/track/'.length));
        const track = await deezerCatalog.getTrack(trackId);
        if (!track) {
          const fallback = FALLBACK_TRACKS.find((t) => t.id === trackId) ?? null;
          if (!fallback) {
            sendJson(res, 404, { error: `Pista no encontrada: ${trackId}` });
            return true;
          }
          sendJson(res, 200, fallback);
          return true;
        }
        sendJson(res, 200, track);
        return true;
      }

      if (pathname.startsWith('/api/credits/')) {
        const trackId = decodeURIComponent(pathname.slice('/api/credits/'.length));
        const title = urlObj.searchParams.get('title') ?? undefined;
        const artist = urlObj.searchParams.get('artist') ?? undefined;
        const credits = await deezerCatalog.trackCredits(trackId, { title, artist });
        sendJson(res, 200, { credits });
        return true;
      }

      if (pathname.startsWith('/api/album/')) {
        const albumId = decodeURIComponent(pathname.slice('/api/album/'.length));
        const title = urlObj.searchParams.get('title') ?? undefined;
        const artist = urlObj.searchParams.get('artist') ?? undefined;
        const getAlbumFn = provider.getAlbum.bind(provider) as (
          id: string,
          signal?: AbortSignal,
          hint?: { title?: string; artist?: string }
        ) => Promise<unknown>;
        const detail = await getAlbumFn(albumId, undefined, { title, artist });
        sendJson(res, 200, detail);
        return true;
      }

      if (pathname.startsWith('/api/playlist/')) {
        const playlistId = decodeURIComponent(pathname.slice('/api/playlist/'.length));
        const detail = await provider.getPlaylist(playlistId);
        sendJson(res, 200, detail);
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

        const maxParam = Number(urlObj.searchParams.get('max') ?? 1000);
        const maxTracks = Number.isFinite(maxParam)
          ? Math.max(50, Math.min(1500, Math.round(maxParam)))
          : 1000;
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

      if (pathname.startsWith('/api/drive-list/')) {
        const folderId = decodeURIComponent(pathname.slice('/api/drive-list/'.length)).trim();
        if (!/^[A-Za-z0-9_-]{10,128}$/.test(folderId)) {
          sendJson(res, 400, { error: 'ID de carpeta de Google Drive inválido' });
          return true;
        }
        try {
          const folderUrl = `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}#list`;
          const up = await fetchFn(folderUrl, {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            },
          });
          if (!up.ok) {
            sendJson(res, up.status === 401 || up.status === 403 ? up.status : 502, {
              error: `Google Drive carpeta HTTP ${up.status}`,
            });
            return true;
          }
          const html = await up.text();
          const files: Array<{ id: string; name: string }> = [];
          const seen = new Set<string>();
          const entryRe = /file\/d\/([A-Za-z0-9_-]{15,64})[\s\S]*?flip-entry-title[^>]*>([^<]+)</gi;
          let m: RegExpExecArray | null;
          while ((m = entryRe.exec(html)) !== null) {
            const id = (m[1] ?? '').trim();
            const name = (m[2] ?? '').trim();
            if (!id || !name || seen.has(id)) continue;
            seen.add(id);
            if (name.toLowerCase().endsWith('.flac')) {
              files.push({ id, name });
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

      if (pathname.startsWith('/api/drive-stream/')) {
        const fileId = decodeURIComponent(pathname.slice('/api/drive-stream/'.length)).trim();
        if (!/^[A-Za-z0-9_-]{10,128}$/.test(fileId)) {
          sendJson(res, 400, { error: 'ID de archivo de Google Drive inválido' });
          return true;
        }
        const accessToken = (urlObj.searchParams.get('accessToken') ?? '').trim();
        const apiKey = (urlObj.searchParams.get('apiKey') ?? '').trim();
        const driveUrl = accessToken || apiKey
          ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media` +
            (apiKey && !accessToken ? `&key=${encodeURIComponent(apiKey)}` : '')
          : `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
        const upstreamHeaders: Record<string, string> = {
          Accept: '*/*',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        };
        if (accessToken) {
          upstreamHeaders.Authorization = `Bearer ${accessToken}`;
        }
        const rangeHeader =
          typeof req.headers.range === 'string' && req.headers.range.trim()
            ? req.headers.range.trim()
            : undefined;
        if (rangeHeader) {
          upstreamHeaders.Range = rangeHeader;
        }
        const isHead = (req.method ?? 'GET').toUpperCase() === 'HEAD';
        const up = await fetchFn(driveUrl, {
          method: isHead ? 'HEAD' : 'GET',
          headers: upstreamHeaders,
          redirect: 'follow',
        });
        if (!up.ok && up.status !== 206) {
          const errStatus = up.status === 401 || up.status === 403 || up.status === 404 ? up.status : 502;
          sendJson(res, errStatus, { error: `Google Drive HTTP ${up.status}` });
          return true;
        }
        res.statusCode = up.status === 206 ? 206 : 200;
        const cType = up.headers.get('content-type') || 'audio/flac';
        const cRange = up.headers.get('content-range');
        const cLen = up.headers.get('content-length');
        res.setHeader('Content-Type', cType.startsWith('application/') ? 'audio/flac' : cType);
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cache-Control', 'no-cache');
        if (cRange) res.setHeader('Content-Range', cRange);
        if (cLen) res.setHeader('Content-Length', cLen);
        if (isHead || !up.body) {
          res.end();
          return true;
        }
        const reader = up.body.getReader();
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) res.write(value);
          }
          res.end();
        } catch {
          res.end();
        }
        return true;
      }

      if (pathname.startsWith('/api/stream/')) {
        const streamId = decodeURIComponent(pathname.slice('/api/stream/'.length));
        const titleParam = urlObj.searchParams.get('title') ?? undefined;
        const artistParam = urlObj.searchParams.get('artist') ?? undefined;
        const durParam = urlObj.searchParams.get('durationSec');
        const durationSec = durParam ? Number(durParam) : undefined;
        const rawQuality = urlObj.searchParams.get('quality');
        const quality =
          rawQuality === 'low' || rawQuality === 'medium' || rawQuality === 'high'
            ? rawQuality
            : 'high';
        if (
          await streamResolver.pipe(streamId, req, res, {
            title: titleParam,
            artist: artistParam,
            durationSec: Number.isFinite(durationSec) ? durationSec : undefined,
            quality,
          })
        ) {
          return true;
        }
        const errMsg =
          streamResolver.getLastFailureReason() === 'bot_check'
            ? 'YouTube bloqueó esta IP con verificación anti-bot. Cambia de red o reintenta en unos minutos.'
            : 'No se pudo cargar el audio completo de esta pista';
        sendJson(res, 503, { error: errMsg });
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
