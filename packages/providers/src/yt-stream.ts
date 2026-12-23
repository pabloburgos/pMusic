import type { IncomingMessage, ServerResponse } from 'node:http';
import { stripTrackTitleNoise, type AudioStreamQuality } from '@pmusic/core';
import { FALLBACK_TRACKS } from './catalog-fallback.ts';
import type { DeezerCatalog } from './deezer-catalog.ts';
import { isDeezerTrackId } from './deezer-catalog.ts';
import { getLargeHeaderFetch } from './large-header-fetch.ts';

export interface AudioStreamMeta {
  title?: string;
  artist?: string;
  durationSec?: number;
  quality?: AudioStreamQuality;
  fresh?: boolean;
}

export type StreamSourceKind = 'youtube-full' | 'audius-full';

interface PreopenedUpstream {
  range: string;
  response: Response;
  controller: AbortController;
}

function discardPreopened(pre?: PreopenedUpstream): void {
  if (!pre) return;
  void pre.response.body?.cancel().catch(() => {});
  try {
    pre.controller.abort();
  } catch {
    // ignore
  }
}

interface Resolved {
  url: string;
  mime: string;
  source: StreamSourceKind;
  expiresAt: number;
  codec?: string;
  bitrate?: number;
  sampleRate?: number;
  itag?: number;
  loudnessLufs?: number;
  userAgent?: string;
  preopened?: PreopenedUpstream;
}

/**
 * Converts YouTube `playerConfig.audioConfig.loudnessDb` (offset relative to -14 LUFS)
 * into absolute integrated loudness in LUFS, e.g. +6.2 dB -> -7.8 LUFS, -6.0 dB -> -20.0 LUFS.
 */
export function extractYoutubeIntegratedLufs(rawLoudnessDb: unknown): number | undefined {
  if (rawLoudnessDb === null || rawLoudnessDb === undefined || rawLoudnessDb === '') return undefined;
  const val = Number(rawLoudnessDb);
  if (!Number.isFinite(val) || val < -25 || val > 20) return undefined;
  return Math.max(-32, Math.min(-2, Number((-14 + val).toFixed(2))));
}

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const AUDIO_CLIENTS = ['YTMUSIC', 'IOS', 'ANDROID', 'MWEB'] as const;

const DIRECT_MOBILE_PLAYER_CLIENTS = [
  {
    name: 'IOS',
    userAgent: 'com.google.ios.youtube/21.12.2 (iPhone16,2; U; CPU iOS 18_4_0 like Mac OS X;)',
    client: {
      clientName: 'IOS',
      clientVersion: '21.12.2',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.4.0.22E240',
      hl: 'es',
      gl: 'ES',
    },
  },
  {
    name: 'ANDROID',
    userAgent: 'com.google.android.youtube/21.12.38 (Linux; U; Android 15; es_ES) gzip',
    client: {
      clientName: 'ANDROID',
      clientVersion: '21.12.38',
      androidSdkVersion: 35,
      osName: 'Android',
      osVersion: '15',
      hl: 'es',
      gl: 'ES',
    },
  },
] as const;

export interface StreamFormatLike {
  url?: string;
  itag?: number;
  mime_type?: string;
  bitrate?: number;
  average_bitrate?: number;
  audio_sample_rate?: number | string;
  has_audio?: boolean;
  has_video?: boolean;
  approx_duration_ms?: number | string;
  decipher?: (player: any) => Promise<string | undefined> | string;
}

function getEffectiveBitrate(f: StreamFormatLike): number {
  const avg = Number(f.average_bitrate ?? 0);
  if (Number.isFinite(avg) && avg > 0) return avg;
  const raw = Number(f.bitrate ?? 0);
  return Number.isFinite(raw) && raw > 0 ? raw : 0;
}

function getSampleRateHz(f: StreamFormatLike): number {
  const sr = Number(f.audio_sample_rate ?? 0);
  return Number.isFinite(sr) && sr > 0 ? sr : 0;
}

function isOpusFormat(f: StreamFormatLike): boolean {
  const mime = String(f.mime_type ?? '').toLowerCase();
  return (
    mime.includes('opus') ||
    mime.includes('webm') ||
    f.itag === 251 ||
    f.itag === 250 ||
    f.itag === 249 ||
    f.itag === 774 ||
    f.itag === 600
  );
}

function isAacMp4Format(f: StreamFormatLike): boolean {
  const mime = String(f.mime_type ?? '').toLowerCase();
  return (
    mime.includes('mp4') ||
    mime.includes('mp4a') ||
    f.itag === 140 ||
    f.itag === 141 ||
    f.itag === 139 ||
    f.itag === 599
  );
}

function extractCodecLabel(mimeType?: string): string {
  const raw = String(mimeType ?? '').toLowerCase();
  const codecMatch = raw.match(/codecs="([^"]+)"/i);
  if (codecMatch?.[1]) {
    const c = codecMatch[1].trim();
    if (c.includes('opus')) return 'opus';
    if (c.includes('mp4a.40.2')) return 'aac-lc';
    if (c.includes('mp4a.40.5')) return 'he-aac';
    return c;
  }
  if (raw.includes('webm') || raw.includes('opus')) return 'opus';
  if (raw.includes('mp4')) return 'aac';
  if (raw.includes('mpeg')) return 'mp3';
  return raw.split(';')[0]?.trim() || 'audio';
}

/**
 * Orders candidate progressive and adaptive audio formats for the requested quality tier.
 * Adaptive audio-only formats come first in high/medium/low tiers so open-range verification
 * upgrades playback to Opus ~160 kbps / 48 kHz (or AAC 128 kbps) whenever YouTube permits it,
 * while retaining progressive itag 18 (mp4) as a rock-solid fallback.
 */
export function rankStreamFormatsForQuality<T extends StreamFormatLike>(
  progressiveFormats: readonly T[],
  adaptiveAudioFormats: readonly T[],
  quality: AudioStreamQuality = 'high'
): T[] {
  const progressiveSorted = [...progressiveFormats].sort((a, b) => {
    const aPref = a.itag === 18 || String(a.mime_type ?? '').toLowerCase().includes('mp4') ? 1 : 0;
    const bPref = b.itag === 18 || String(b.mime_type ?? '').toLowerCase().includes('mp4') ? 1 : 0;
    if (aPref !== bPref) return bPref - aPref;
    return getEffectiveBitrate(b) - getEffectiveBitrate(a);
  });

  if (quality === 'low') {
    // 3G/EDGE Ultra-Data-Saver: 32–56 kbps audio-only streams first (Opus 249/600 & HE-AAC 599/139)
    const adaptiveLow = [...adaptiveAudioFormats].sort((a, b) => {
      const aBps = getEffectiveBitrate(a);
      const bBps = getEffectiveBitrate(b);
      const lowTier = (bps: number) =>
        bps >= 24_000 && bps <= 56_000
          ? 3
          : bps > 56_000 && bps <= 85_000
            ? 2
            : bps > 0 && bps < 24_000
              ? 1
              : 0;
      const aTier = lowTier(aBps);
      const bTier = lowTier(bBps);
      if (aTier !== bTier) return bTier - aTier;
      if (aBps !== bBps) return aBps - bBps;
      return (isOpusFormat(b) ? 1 : 0) - (isOpusFormat(a) ? 1 : 0);
    });
    return [...adaptiveLow, ...progressiveSorted];
  }

  if (quality === 'medium' || quality === 'auto') {
    const goodMedium: T[] = [];
    const lowTail: T[] = [];
    for (const f of adaptiveAudioFormats) {
      if (getEffectiveBitrate(f) >= 55_000) goodMedium.push(f);
      else lowTail.push(f);
    }
    goodMedium.sort((a, b) => {
      const aBps = getEffectiveBitrate(a);
      const bBps = getEffectiveBitrate(b);
      const aTier =
        isAacMp4Format(a) && aBps >= 96_000 && aBps <= 165_000
          ? 3
          : isOpusFormat(a) && aBps >= 64_000 && aBps <= 170_000
            ? 2
            : 1;
      const bTier =
        isAacMp4Format(b) && bBps >= 96_000 && bBps <= 165_000
          ? 3
          : isOpusFormat(b) && bBps >= 64_000 && bBps <= 170_000
            ? 2
            : 1;
      if (aTier !== bTier) return bTier - aTier;
      return quality === 'auto' ? aBps - bBps : bBps - aBps;
    });
    lowTail.sort((a, b) => getEffectiveBitrate(b) - getEffectiveBitrate(a));
    return [...goodMedium, ...progressiveSorted, ...lowTail];
  }

  // 'high': Maximum perceptual fidelity (Opus >=110k 48kHz -> AAC >=110k -> high bitrate adaptive -> progressive fallback)
  const adaptiveHigh = [...adaptiveAudioFormats].sort((a, b) => {
    const aBps = getEffectiveBitrate(a);
    const bBps = getEffectiveBitrate(b);
    const aTier =
      isOpusFormat(a) && aBps >= 110_000
        ? 4
        : isAacMp4Format(a) && aBps >= 110_000
          ? 3
          : aBps >= 85_000
            ? 2
            : 1;
    const bTier =
      isOpusFormat(b) && bBps >= 110_000
        ? 4
        : isAacMp4Format(b) && bBps >= 110_000
          ? 3
          : bBps >= 85_000
            ? 2
            : 1;
    if (aTier !== bTier) return bTier - aTier;
    const aSr = getSampleRateHz(a);
    const bSr = getSampleRateHz(b);
    if (aSr !== bSr) return bSr - aSr;
    return bBps - aBps;
  });

  return [...adaptiveHigh, ...progressiveSorted];
}
const HARD_UNWANTED_RE =
  /\b(karaoke|instrumental|backing track|sin voz|minus one|pista karaoke|cover|tribute|parodia|parody|ai cover|tutorial|piano version|guitar cover|ukulele|reaction|reaccion|8d audio|slowed|sped up|nightcore|reverb|bass boosted|acapella|a capella|mashup|bootleg|megamix|mixtape|dj set|break intro|dj intro|intro edit|lyrics|letra)\b/g;
const REMIX_VERSION_RE =
  /\b(remix|rmx|rework|refix|flip|vip mix|club mix|extended mix|radio edit)\b/;
const LIVE_VERSION_RE = /\b(live|en vivo|en directo|concierto|acoustic|acustico|unplugged)\b/;
const BAD_VERSION_RE =
  /\b(karaoke|remix|rmx|mashup|bootleg|flip|rework|refix|vip mix|club mix|extended mix|break intro|dj intro|intro edit|acapella|a capella|live|en vivo|cover|reaction|sped up|slowed|nightcore|instrumental|letra|lyrics|tutorial|8d audio|reverb|bass boosted|dj set|mixtape|megamix|tribute|parodia|parody|ai cover|pitched|radio edit|edit|version)\b/;

function hasHardUnwantedCandidateTerm(rawNormTitle: string, candText: string): boolean {
  const matches = candText.match(HARD_UNWANTED_RE);
  if (!matches) return false;
  for (const term of matches) {
    if (!rawNormTitle.includes(term)) return true;
  }
  return false;
}

function isCandidateVersionDisallowed(rawNormTitle: string, candTitle: string, candArtistText = ''): boolean {
  const combined = `${candTitle} ${candArtistText}`.trim();
  if (hasHardUnwantedCandidateTerm(rawNormTitle, combined)) return true;
  if (!REMIX_VERSION_RE.test(rawNormTitle) && REMIX_VERSION_RE.test(candTitle)) return true;
  if (!LIVE_VERSION_RE.test(rawNormTitle) && LIVE_VERSION_RE.test(combined)) return true;
  return false;
}

function normText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(s: string): string[] {
  const n = normText(s);
  return n ? n.split(' ') : [];
}

export interface StreamCandidateInput {
  candidateTitle: string;
  candidateArtists?: string;
  candidateAuthor?: string;
  candidateDurationSec: number;
  isYtMusicSong?: boolean;
}

const ARTIST_ALIASES: Record<string, readonly string[]> = {
  'cruz cafune': ['cruzzi', 'cruz cafune'],
  cruzzi: ['cruz cafune', 'cruzzi'],
  'la pantera': ['la pantera', 'lapantera'],
  'c tangana': ['c tangana', 'pucho', 'crema'],
  'd valentino': ['d valentino', 'dvalentino'],
  dvalentino: ['d valentino', 'dvalentino'],
  'lucho rk': ['lucho rk', 'luchork'],
  'bad bunny': ['bad bunny', 'benito'],
};

export function scoreAudioCandidate(
  target: { title: string; artist: string; durationSec: number },
  cand: StreamCandidateInput
): number {
  const rawNormTitle = normText(target.title);
  const strippedNormTitle = normText(stripTrackTitleNoise(target.title) || target.title);
  const cleanTitle = strippedNormTitle || rawNormTitle;
  const wantsSpecial = BAD_VERSION_RE.test(rawNormTitle);
  const wantsRemix = REMIX_VERSION_RE.test(rawNormTitle);

  const candTitle = normText(cand.candidateTitle);
  const candStrippedTitle = normText(stripTrackTitleNoise(cand.candidateTitle) || cand.candidateTitle);
  const candArtistNorm = normText(`${cand.candidateArtists ?? ''} ${cand.candidateAuthor ?? ''}`);
  if (!candTitle || cand.candidateDurationSec < 40) return -Infinity;

  if (isCandidateVersionDisallowed(rawNormTitle, candTitle, candArtistNorm)) {
    return -Infinity;
  }

  const titleTokens = tokenize(cleanTitle);
  const sigTokens = titleTokens.filter((tok) => tok.length >= 2);
  const checkTokens = sigTokens.length > 0 ? sigTokens : titleTokens;
  const candTitleWords = new Set(tokenize(cand.candidateTitle));

  const matchedTokens = checkTokens.filter(
    (tok) => candTitleWords.has(tok) || candTitle.includes(tok)
  ).length;
  const titleOverlap = checkTokens.length > 0 ? matchedTokens / checkTokens.length : 0;

  const exactTitle =
    candTitle === cleanTitle ||
    candStrippedTitle === cleanTitle ||
    candTitle === rawNormTitle;

  if (!exactTitle && titleOverlap < 0.5) {
    return -Infinity;
  }

  const rawArtistParts = target.artist
    .split(/,|&|\bfeat\.?\b|\bft\.?\b/i)
    .map((p) => normText(p))
    .filter(Boolean);
  const expandedArtistParts: string[] = [];
  for (const part of rawArtistParts) {
    expandedArtistParts.push(part);
    const aliases = ARTIST_ALIASES[part];
    if (aliases) {
      for (const al of aliases) {
        if (!expandedArtistParts.includes(al)) expandedArtistParts.push(al);
      }
    }
  }
  const candArtistBlob = normText(
    `${cand.candidateArtists ?? ''} ${cand.candidateAuthor ?? ''}`
  );
  const candFullBlob = `${candArtistBlob} ${candTitle}`.trim();

  let artistMatchCount = 0;
  for (const part of expandedArtistParts) {
    const partCollapsed = part.replace(/\s+/g, '');
    const candBlobCollapsed = candFullBlob.replace(/\s+/g, '');
    if (
      (part.length >= 2 && candFullBlob.includes(part)) ||
      (partCollapsed.length >= 3 && candBlobCollapsed.includes(partCollapsed))
    ) {
      artistMatchCount++;
    } else {
      const aToks = tokenize(part).filter((w) => w.length >= 3);
      if (aToks.length > 0 && aToks.every((w) => candFullBlob.includes(w))) {
        artistMatchCount++;
      }
    }
  }

  const artistMatched = rawArtistParts.length === 0 || artistMatchCount > 0;
  const targetDur = target.durationSec;
  const durDiff = targetDur > 0 ? Math.abs(cand.candidateDurationSec - targetDur) : 0;
  const candArtistPartsCount = (cand.candidateArtists ?? '')
    .split(/,|&|\bfeat\.?\b|\bft\.?\b/i)
    .map((p) => p.trim())
    .filter(Boolean).length;
  const candHasExtraCredits =
    candArtistPartsCount > rawArtistParts.length + 1 ||
    (candTitle !== rawNormTitle &&
      candTitle !== cleanTitle &&
      (candTitle.includes('feat') ||
        candTitle.includes('ft ') ||
        candTitle.includes('remix') ||
        candTitle.length > rawNormTitle.length + 10));

  if (targetDur > 45 && !wantsSpecial) {
    // Reject music videos or posse-cut remixes that deviate significantly from the real song duration.
    // Only allow a wider fallback tolerance on official YTMusic songs when the unstripped title is identical.
    const maxDurDiff =
      cand.isYtMusicSong && exactTitle && artistMatched && !candHasExtraCredits ? 180 : 28;
    if (durDiff > maxDurDiff) {
      return -Infinity;
    }
  }

  if (!artistMatched && !(exactTitle && durDiff <= 6)) {
    return -Infinity;
  }

  let score = cand.isYtMusicSong ? 4 : 0;
  if (candTitle === rawNormTitle || candTitle === cleanTitle) score += 10;
  else if (exactTitle) score += 6;
  else if (candTitle.includes(cleanTitle) || cleanTitle.includes(candStrippedTitle)) score += 4;
  score += Math.round(titleOverlap * 4);
  if (wantsRemix) {
    score += REMIX_VERSION_RE.test(candTitle) ? 8 : -6;
  }

  if (rawArtistParts.length > 0) {
    score += artistMatchCount > 0 ? 6 + Math.min(3, artistMatchCount) : 0;
  }
  if (/topic|vevo|official|oficial/.test(candArtistBlob)) score += 2;
  if (/audio|visualizer/.test(candTitle)) score += 2;
  if (!wantsSpecial && /video oficial|official video|music video|videoclip/.test(candTitle) && durDiff > 10) {
    score -= 10;
  }
  if (targetDur > 0) {
    const isVerifiedYtmExact = Boolean(cand.isYtMusicSong && exactTitle && artistMatched);
    if (
      targetDur >= 45 &&
      durDiff > Math.max(40, Math.round(targetDur * 0.45)) &&
      !isVerifiedYtmExact
    ) {
      return -Infinity;
    }
    if (durDiff <= 2) score += 16;
    else if (durDiff <= 5) score += 12;
    else if (durDiff <= 10) score += 6;
    else if (durDiff <= 18) score += 1;
    else if (durDiff <= 35) score -= Math.round(durDiff * 0.25);
    else score -= isVerifiedYtmExact
      ? Math.round(9 + (durDiff - 35) * 0.01)
      : Math.min(40, Math.round(9 + (durDiff - 35) * 0.25));
  }

  return score;
}

/**
 * Resuelve y retransmite el audio COMPLETO de cualquier canción (catálogo Deezer,
 * IDs de YouTube Music o pistas curadas):
 * 1) Si ya es un videoId de YouTube (11 chars), descifra directo.
 * 2) Busca primero canciones oficiales en YouTube Music (`yt.music.search`).
 * 3) Respaldo a búsqueda estándar de YouTube (`yt.search`) y clientes IOS/YTMUSIC/ANDROID_VR.
 * 4) Solo usa fragmento de 30s de Deezer si YouTube falla por completo.
 */
export class AudioStreamResolver {
  private static readonly MAX_CACHE_ENTRIES = 80;
  private static readonly MAX_HEAD_CACHE_ENTRIES = 12;
  private static readonly STREAM_HEAD_CHUNK_BYTES = 524_288;
  private static readonly PO_BLOCK_CIRCUIT_MS = 10 * 60_000;
  private static readonly VIDEO_ID_TTL_MS = 24 * 60 * 60_000;
  private static readonly FAILED_VIDEO_ID_TTL_MS = 10 * 60_000;

  private ytPromise: Promise<any> | null = null;
  private ytCreatedAtMs = 0;
  private readonly cache = new Map<string, Resolved>();
  private readonly streamHeadCache = new Map<
    string,
    { chunk: Uint8Array; totalSize: number; contentType: string; expiresAt: number }
  >();
  private readonly headPrefetchInflight = new Set<string>();
  private readonly videoIdCache = new Map<string, { videoId: string; cachedAtMs: number }>();
  private readonly metaVideoIdCache = new Map<string, { videoId: string; cachedAtMs: number }>();
  private readonly failedVideoIdsByKey = new Map<string, { ids: Set<string>; expiresAt: number }>();
  private readonly inflight = new Map<string, Promise<Resolved | null>>();
  private readonly catalog: DeezerCatalog;
  private lastFailureReason: 'bot_check' | 'not_found' | null = null;
  private botCheckCooldownUntilMs = 0;
  private directMobileBlockedUntilMs = 0;
  private adaptiveBlockedUntilMs = 0;
  private ytSearchBlockedUntilMs = 0;
  private preferredDirectClient: 'IOS' | 'ANDROID' | null = null;

  private static parseDurationTextSec(raw?: string): number {
    if (!raw) return 0;
    const parts = String(raw).trim().split(':').map((p) => Number.parseInt(p, 10));
    if (parts.length === 0 || parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
    if (parts.length === 2) return parts[0]! * 60 + parts[1]!;
    if (parts.length === 3) return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
    return parts[0]!;
  }

  private async searchYoutubeHtml(
    query: string,
    timeoutMs = 2400
  ): Promise<Array<{ id: string; title: string; author: string; durationSec: number }>> {
    const cleanQ = query.trim();
    if (!cleanQ) return [];
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const fetchImpl = getLargeHeaderFetch();
      const res = await fetchImpl(
        `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQ)}&hl=es&gl=ES`,
        {
          method: 'GET',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept-Language': 'es-ES,es;q=0.9',
          },
          signal: ac.signal,
        }
      );
      if (!res.ok) return [];
      const html = await res.text();
      const marker = 'var ytInitialData = ';
      let jsonStr = '';
      const startIdx = html.indexOf(marker);
      if (startIdx >= 0) {
        const jStart = startIdx + marker.length;
        const jEnd = html.indexOf(';</script>', jStart);
        if (jEnd > jStart) {
          jsonStr = html.slice(jStart, jEnd);
        }
      }
      if (!jsonStr) {
        const match = /var ytInitialData = (\{[\s\S]*?\});<\/script>/.exec(html);
        if (match?.[1]) jsonStr = match[1];
      }
      if (!jsonStr) return [];
      const data: any = JSON.parse(jsonStr);
      const sections =
        data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
          ?.contents ?? [];
      const out: Array<{ id: string; title: string; author: string; durationSec: number }> = [];
      for (const sec of sections) {
        for (const item of sec?.itemSectionRenderer?.contents ?? []) {
          const vr = item?.videoRenderer;
          const id = typeof vr?.videoId === 'string' ? vr.videoId : '';
          if (!id || !YOUTUBE_ID_RE.test(id)) continue;
          const title = Array.isArray(vr?.title?.runs)
            ? vr.title.runs.map((x: any) => String(x?.text ?? '')).join('')
            : '';
          const author = Array.isArray(vr?.ownerText?.runs)
            ? vr.ownerText.runs.map((x: any) => String(x?.text ?? '')).join('')
            : '';
          const durationSec = AudioStreamResolver.parseDurationTextSec(
            vr?.lengthText?.simpleText
          );
          if (!title || durationSec < 40) continue;
          out.push({ id, title, author, durationSec });
        }
      }
      return out;
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  public constructor(catalog: DeezerCatalog) {
    this.catalog = catalog;
  }

  private buildTrackMetaCacheKey(artist?: string, title?: string): string {
    const primaryArtist =
      String(artist ?? '')
        .split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0]
        ?.trim() ?? '';
    const cleanTitle = stripTrackTitleNoise(String(title ?? '')) || String(title ?? '');
    const normArt = normText(primaryArtist);
    const normTitle = normText(cleanTitle);
    return normArt && normTitle ? `${normArt}::${normTitle}` : '';
  }

  private markVideoIdFailed(key: string, videoId: string): void {
    if (!key || !YOUTUBE_ID_RE.test(videoId)) return;
    const now = Date.now();
    const existing = this.failedVideoIdsByKey.get(key);
    const ids =
      existing && existing.expiresAt > now ? existing.ids : new Set<string>();
    ids.add(videoId);
    this.failedVideoIdsByKey.set(key, {
      ids,
      expiresAt: now + AudioStreamResolver.FAILED_VIDEO_ID_TTL_MS,
    });
  }

  private getFailedVideoIds(trackId: string, metaKey: string): Set<string> {
    const now = Date.now();
    const out = new Set<string>();
    for (const key of [trackId, metaKey]) {
      if (!key) continue;
      const entry = this.failedVideoIdsByKey.get(key);
      if (!entry) continue;
      if (entry.expiresAt <= now) {
        this.failedVideoIdsByKey.delete(key);
        continue;
      }
      for (const vid of entry.ids) out.add(vid);
    }
    return out;
  }

  public getLastFailureReason(): 'bot_check' | 'not_found' | null {
    return this.lastFailureReason;
  }

  /**
   * Pre-initializes the InnerTube player/cipher lazily in the background on startup
   * so the first non-YouTube-ID play does not pay the cold-start penalty.
   */
  public warmUp(): void {
    if (Date.now() < this.botCheckCooldownUntilMs) return;
    void this.yt().catch(() => {});
  }

  private static readonly MAX_VIDEO_ID_CACHE_ENTRIES = 500;

  private async captureHeadChunk(cacheKey: string, item: Resolved): Promise<void> {
    if (this.headPrefetchInflight.has(cacheKey)) return;
    const existing = this.streamHeadCache.get(cacheKey);
    if (existing && existing.expiresAt > Date.now()) return;
    this.headPrefetchInflight.add(cacheKey);
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 3800);
    try {
      const fetchImpl = getLargeHeaderFetch();
      const headers: Record<string, string> = {
        Range: `bytes=0-${AudioStreamResolver.STREAM_HEAD_CHUNK_BYTES - 1}`,
      };
      if (item.userAgent) headers['User-Agent'] = item.userAgent;
      const res = await fetchImpl(item.url, { headers, signal: ac.signal });
      if (!res.ok && res.status !== 206) {
        void res.body?.cancel().catch(() => {});
        return;
      }
      let totalSize = 0;
      const cr = res.headers.get('content-range');
      if (cr) {
        const m = /\/(\d+)$/.exec(cr);
        if (m?.[1]) totalSize = Number(m[1]) || 0;
      }
      if (!totalSize) {
        totalSize = Number(res.headers.get('content-length') ?? 0) || 0;
      }
      const reader = res.body?.getReader();
      if (!reader) return;
      const parts: Uint8Array[] = [];
      let received = 0;
      try {
        while (received < AudioStreamResolver.STREAM_HEAD_CHUNK_BYTES) {
          const { done, value } = await reader.read();
          if (done || !value) break;
          const remaining = AudioStreamResolver.STREAM_HEAD_CHUNK_BYTES - received;
          const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
          parts.push(slice);
          received += slice.byteLength;
          if (value.byteLength >= remaining) break;
        }
      } finally {
        void reader.cancel().catch(() => {});
      }
      if (received <= 0) return;
      const merged = new Uint8Array(received);
      let off = 0;
      for (const p of parts) {
        merged.set(p, off);
        off += p.byteLength;
      }
      this.streamHeadCache.delete(cacheKey);
      if (this.streamHeadCache.size >= AudioStreamResolver.MAX_HEAD_CACHE_ENTRIES) {
        const oldest = this.streamHeadCache.keys().next().value;
        if (oldest !== undefined) this.streamHeadCache.delete(oldest);
      }
      this.streamHeadCache.set(cacheKey, {
        chunk: merged,
        totalSize,
        contentType: item.mime || 'audio/mp4',
        expiresAt: item.expiresAt,
      });
    } catch {
      // ignore background head cache error
    } finally {
      clearTimeout(timer);
      this.headPrefetchInflight.delete(cacheKey);
    }
  }

  /**
   * Pre-warms InnerTube client & player decryptor on startup so first track click is fast.
   */
  public warmup(): void {
    void this.yt().catch(() => {});
  }

  /**
   * Fire-and-forget pre-resolution + 256 KB head-chunk caching for near-0ms track startup.
   */
  public prefetch(trackId: string, meta?: AudioStreamMeta): void {
    if (!this.canAttemptResolve(trackId, meta)) return;
    const quality: AudioStreamQuality = meta?.quality ?? 'high';
    const cacheKey = `${trackId}::${meta?.title ?? ''}::${quality}`;
    const hit = this.cache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      const headHit = this.streamHeadCache.get(cacheKey);
      if (!headHit || headHit.expiresAt <= Date.now()) {
        void this.captureHeadChunk(cacheKey, hit);
      }
      return;
    }
    if (this.inflight.has(cacheKey)) return;
    void this.resolveInternal(trackId, meta)
      .then((res) => {
        if (res) {
          void this.captureHeadChunk(cacheKey, res);
        }
      })
      .catch(() => {});
  }

  private getCachedVideoId(trackId: string, metaKey = ''): string | null {
    if (YOUTUBE_ID_RE.test(trackId)) return trackId;
    const failed = this.getFailedVideoIds(trackId, metaKey);
    const readEntry = (
      map: Map<string, { videoId: string; cachedAtMs: number }>,
      key: string
    ): string | null => {
      if (!key) return null;
      const hit = map.get(key);
      if (!hit) return null;
      if (
        Date.now() - hit.cachedAtMs > AudioStreamResolver.VIDEO_ID_TTL_MS ||
        failed.has(hit.videoId)
      ) {
        map.delete(key);
        return null;
      }
      map.delete(key);
      map.set(key, hit);
      return hit.videoId;
    };
    const byTrack = readEntry(this.videoIdCache, trackId);
    if (byTrack) return byTrack;
    const byMeta = readEntry(this.metaVideoIdCache, metaKey);
    if (byMeta) {
      this.setCachedVideoId(trackId, byMeta, metaKey);
      return byMeta;
    }
    return null;
  }

  private setCachedVideoId(trackId: string, videoId: string, metaKey = ''): void {
    if (!YOUTUBE_ID_RE.test(videoId)) return;
    const putEntry = (
      map: Map<string, { videoId: string; cachedAtMs: number }>,
      key: string
    ) => {
      if (!key) return;
      map.delete(key);
      if (map.size >= AudioStreamResolver.MAX_VIDEO_ID_CACHE_ENTRIES) {
        const oldestKey = map.keys().next().value;
        if (oldestKey) map.delete(oldestKey);
      }
      map.set(key, { videoId, cachedAtMs: Date.now() });
    };
    if (trackId && !YOUTUBE_ID_RE.test(trackId)) {
      putEntry(this.videoIdCache, trackId);
    }
    if (metaKey) {
      putEntry(this.metaVideoIdCache, metaKey);
    }
  }

  private async yt(): Promise<any> {
    // Periodically refresh InnerTube player/cipher during multi-hour listening sessions
    if (this.ytPromise && this.ytCreatedAtMs > 0 && Date.now() - this.ytCreatedAtMs > 45 * 60_000) {
      this.ytPromise = null;
    }
    if (!this.ytPromise) {
      this.ytCreatedAtMs = Date.now();
      this.ytPromise = (async () => {
        const mod: any = await import('youtubei.js');
        if (mod.Platform?.shim) {
          mod.Platform.shim.eval = async (data: { output: string }, env: Record<string, unknown>) =>
            new Function(...Object.keys(env), data.output)(...Object.values(env));
        }
        mod.Parser?.setParserErrorHandler?.(() => {});
        mod.Log?.setLevel?.(mod.Log.Level.NONE);
        const Innertube = mod.Innertube ?? mod.default;
        const ytClient = await Innertube.create({
          lang: 'es',
          location: 'ES',
          retrieve_player: true,
          fetch: getLargeHeaderFetch(),
        });
        // Reclaim temporary AST parse garbage from youtubei.js player compilation
        const gcTimer = setTimeout(() => {
          try {
            (globalThis as { gc?: () => void }).gc?.();
          } catch {
            // ignore when --expose-gc is disabled
          }
        }, 150);
        (gcTimer as { unref?: () => void }).unref?.();
        return ytClient;
      })().catch((e) => {
        this.ytPromise = null;
        this.ytCreatedAtMs = 0;
        throw e;
      });
    }
    return this.ytPromise;
  }

  private async probeStreamableOpenRange(
    url: string,
    userAgent?: string,
    timeoutMs = 2600,
    parentSignal?: AbortSignal,
    retainResponse = false,
    expectedMinTotalBytes = 0
  ): Promise<{ ok: boolean; status: number; response?: Response; controller: AbortController }> {
    const controller = new AbortController();
    const onParentAbort = () => {
      try {
        controller.abort();
      } catch {
        // ignore
      }
    };
    if (parentSignal) {
      if (parentSignal.aborted) {
        onParentAbort();
      } else {
        parentSignal.addEventListener('abort', onParentAbort, { once: true });
      }
    }
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const fetchImpl = getLargeHeaderFetch();
      const headers: Record<string, string> = { Range: 'bytes=0-' };
      if (userAgent) headers['User-Agent'] = userAgent;
      const res = await fetchImpl(url, {
        headers,
        signal: controller.signal,
      });
      clearTimeout(timer);
      let ok = res.status === 200 || res.status === 206;
      if (ok && expectedMinTotalBytes > 1_200_000) {
        const cr = res.headers.get('content-range');
        const mTotal = cr ? /\/(\d+)$/.exec(cr) : null;
        const reportedTotal = mTotal?.[1]
          ? Number(mTotal[1])
          : Number(res.headers.get('content-length') ?? 0);
        if (reportedTotal > 0 && reportedTotal < 1_000_000) {
          ok = false;
        }
      }
      if (!ok || !retainResponse) {
        void res.body?.cancel().catch(() => {});
        return { ok, status: res.status, controller };
      }
      return { ok: true, status: res.status, response: res, controller };
    } catch {
      return { ok: false, status: 0, controller };
    } finally {
      clearTimeout(timer);
      parentSignal?.removeEventListener('abort', onParentAbort);
    }
  }

  private async isStreamableOpenRange(url: string, userAgent?: string, timeoutMs = 2600): Promise<boolean> {
    const res = await this.probeStreamableOpenRange(url, userAgent, timeoutMs, undefined, false);
    return res.ok;
  }

  private async pickFirstStreamableFormat<T extends StreamFormatLike>(
    rankedFormats: readonly T[],
    resolveUrl: (fmt: T) => Promise<string | undefined> | string | undefined,
    userAgent?: string,
    retainResponse = false,
    respectAdaptiveBreaker = true
  ): Promise<{ fmt: T; url: string; preopened?: PreopenedUpstream } | null> {
    if (rankedFormats.length === 0) return null;
    const isProg = (f: T): boolean => Boolean(f.has_video || f.itag === 18);
    const adaptiveList = rankedFormats.filter((f) => !isProg(f));
    const progList = rankedFormats.filter((f) => isProg(f));

    let shortlist: T[] = [];
    if (respectAdaptiveBreaker && Date.now() < this.adaptiveBlockedUntilMs && progList.length > 0) {
      shortlist = progList.slice(0, 2);
    } else {
      shortlist = adaptiveList.slice(0, 2);
      if (progList.length > 0) shortlist.push(progList[0]!);
      if (shortlist.length < 3 && adaptiveList.length > 2) shortlist.push(adaptiveList[2]!);
      if (shortlist.length === 0) shortlist = rankedFormats.slice(0, 3);
    }

    const n = shortlist.length;
    type ProbeHit = { fmt: T; url: string; preopened?: PreopenedUpstream };
    const settled = new Array<boolean>(n).fill(false);
    const hits = new Array<ProbeHit | null>(n).fill(null);
    const adaptiveStatuses = new Array<number>(n).fill(0);
    const controllers = Array.from({ length: n }, () => new AbortController());

    return await new Promise<ProbeHit | null>((resolve) => {
      let finished = false;
      let graceTimer: ReturnType<typeof setTimeout> | null = null;

      const cleanupLosers = (winnerIdx: number) => {
        if (graceTimer) {
          clearTimeout(graceTimer);
          graceTimer = null;
        }
        for (let j = 0; j < n; j++) {
          if (j === winnerIdx) continue;
          try {
            controllers[j]!.abort();
          } catch {
            // ignore
          }
          const pre = hits[j]?.preopened;
          if (pre) {
            discardPreopened(pre);
            hits[j]!.preopened = undefined;
          }
        }
      };

      const finishWithWinner = (idx: number) => {
        const hit = idx >= 0 ? hits[idx] : null;
        if (hit && isProg(hit.fmt) && adaptiveStatuses.some((st) => st === 403)) {
          this.adaptiveBlockedUntilMs = Date.now() + AudioStreamResolver.PO_BLOCK_CIRCUIT_MS;
        } else if (hit && !isProg(hit.fmt)) {
          this.adaptiveBlockedUntilMs = 0;
        }
        finished = true;
        cleanupLosers(idx);
        resolve(hit ?? null);
      };

      const tryFinish = () => {
        if (finished) return;
        for (let i = 0; i < n; i++) {
          if (!settled[i]) break;
          const hit = hits[i];
          if (hit) {
            finishWithWinner(i);
            return;
          }
        }
        if (settled.every(Boolean)) {
          finishWithWinner(-1);
          return;
        }
        if (!graceTimer && hits.some((h) => h !== null)) {
          // Give higher-ranked formats a tiny 50ms window so Opus/AAC rank stays accurate
          // without blocking when adaptive formats are 403-blocked and progressive itag=18 wins.
          graceTimer = setTimeout(() => {
            if (finished) return;
            const firstHitIdx = hits.findIndex((h) => h !== null);
            finishWithWinner(firstHitIdx);
          }, 50);
          (graceTimer as { unref?: () => void }).unref?.();
        }
      };

      shortlist.forEach((fmt, idx) => {
        void (async () => {
          try {
            const url = await resolveUrl(fmt);
            if (!url || finished) return;
            const clenMatch = /[?&]clen=(\d+)/.exec(url);
            const expectedMinTotal = clenMatch?.[1] ? Number(clenMatch[1]) || 0 : 0;
            const probe = await this.probeStreamableOpenRange(
              url,
              userAgent,
              1200,
              controllers[idx]!.signal,
              retainResponse,
              expectedMinTotal
            );
            if (!isProg(fmt)) {
              adaptiveStatuses[idx] = probe.status;
            }
            if (!probe.ok || finished) {
              if (probe.response) {
                discardPreopened({ range: 'bytes=0-', response: probe.response, controller: probe.controller });
              }
              return;
            }
            hits[idx] = {
              fmt,
              url,
              preopened: probe.response
                ? { range: 'bytes=0-', response: probe.response, controller: probe.controller }
                : undefined,
            };
          } catch {
            hits[idx] = null;
          } finally {
            settled[idx] = true;
            tryFinish();
          }
        })();
      });
    });
  }

  private async resolveDirectInnerTubePlayer(
    videoId: string,
    expectedDurationSec?: number,
    quality: AudioStreamQuality = 'high',
    retainForRange?: string
  ): Promise<Resolved | null> {
    const fetchImpl = getLargeHeaderFetch();
    const retainResponse = retainForRange === 'bytes=0-';
    const formatMatchesDuration = (f: StreamFormatLike): boolean => {
      if (!expectedDurationSec || expectedDurationSec < 45) return true;
      const approxSec = Number(f?.approx_duration_ms ?? 0) / 1000;
      if (!Number.isFinite(approxSec) || approxSec <= 10) return true;
      return Math.abs(approxSec - expectedDurationSec) <= Math.max(35, expectedDurationSec * 0.4);
    };

    const toDirectFormat = (f: any): (StreamFormatLike & { url: string }) | null => {
      const url = typeof f?.url === 'string' ? f.url.trim() : '';
      if (!url) return null;
      const mimeType = String(f?.mimeType ?? '');
      const hasAudio =
        mimeType.startsWith('audio/') ||
        Boolean(f?.audioQuality) ||
        Number(f?.audioChannels ?? 0) > 0;
      const hasVideo = mimeType.startsWith('video/') || Number(f?.width ?? 0) > 0;
      return {
        url,
        itag: Number(f?.itag ?? 0) || undefined,
        mime_type: mimeType,
        bitrate: Number(f?.bitrate ?? 0) || undefined,
        average_bitrate: Number(f?.averageBitrate ?? 0) || undefined,
        audio_sample_rate: f?.audioSampleRate,
        has_audio: hasAudio,
        has_video: hasVideo,
        approx_duration_ms: f?.approxDurationMs,
      };
    };

    const tryClient = async (
      cfg: (typeof DIRECT_MOBILE_PLAYER_CLIENTS)[number],
      clientAc: AbortController
    ): Promise<Resolved> => {
      const timer = setTimeout(() => clientAc.abort(), 4200);
      try {
        const res = await fetchImpl('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': cfg.userAgent,
            Origin: 'https://www.youtube.com',
          },
          body: JSON.stringify({
            videoId,
            context: { client: cfg.client },
            contentCheckOk: true,
            racyCheckOk: true,
          }),
          signal: clientAc.signal,
        });
        if (!res.ok) throw new Error(`HTTP_${res.status}`);
        const data: any = await res.json();
        const statusStr = String(data?.playabilityStatus?.status ?? '');
        if (statusStr && statusStr !== 'OK') throw new Error(`STATUS_${statusStr}`);
        const loudnessLufs = extractYoutubeIntegratedLufs(
          data?.playerConfig?.audioConfig?.loudnessDb
        );

        const progressive = (data?.streamingData?.formats ?? [])
          .map(toDirectFormat)
          .filter((f: any): f is StreamFormatLike & { url: string } => Boolean(f?.has_audio) && formatMatchesDuration(f));
        const adaptiveAudio = (data?.streamingData?.adaptiveFormats ?? [])
          .map(toDirectFormat)
          .filter(
            (f: any): f is StreamFormatLike & { url: string } =>
              Boolean(f?.has_audio) && !f?.has_video && formatMatchesDuration(f)
          );
        const rankedFormats = rankStreamFormatsForQuality(progressive, adaptiveAudio, quality);
        const picked = await this.pickFirstStreamableFormat(
          rankedFormats,
          (f) => f.url,
          cfg.userAgent,
          retainResponse,
          false
        );
        if (!picked) {
          if (progressive.length + adaptiveAudio.length > 0) {
            this.directMobileBlockedUntilMs =
              Date.now() + AudioStreamResolver.PO_BLOCK_CIRCUIT_MS;
          }
          throw new Error('NO_STREAMABLE_FORMAT');
        }
        this.directMobileBlockedUntilMs = 0;

        const { fmt, url, preopened } = picked;
        this.preferredDirectClient = cfg.name;
        this.lastFailureReason = null;
        this.botCheckCooldownUntilMs = 0;
        const bitrate = getEffectiveBitrate(fmt);
        const sampleRate = getSampleRateHz(fmt);
        return {
          url,
          mime: String(fmt.mime_type ?? 'video/mp4').split(';')[0]!,
          source: 'youtube-full',
          expiresAt: Date.now() + 35 * 60_000,
          codec: extractCodecLabel(fmt.mime_type),
          bitrate: bitrate > 0 ? bitrate : undefined,
          sampleRate: sampleRate > 0 ? sampleRate : undefined,
          itag: Number(fmt.itag ?? 0) || undefined,
          loudnessLufs,
          userAgent: cfg.userAgent,
          preopened,
        };
      } finally {
        clearTimeout(timer);
      }
    };

    const orderedClients =
      this.preferredDirectClient === 'ANDROID'
        ? ([DIRECT_MOBILE_PLAYER_CLIENTS[1], DIRECT_MOBILE_PLAYER_CLIENTS[0]] as const)
        : ([DIRECT_MOBILE_PLAYER_CLIENTS[0], DIRECT_MOBILE_PLAYER_CLIENTS[1]] as const);

    const ac0 = new AbortController();
    const ac1 = new AbortController();

    const releaseUnusedPreopened = (res: Resolved | null) => {
      if (res?.preopened) {
        discardPreopened(res.preopened);
        res.preopened = undefined;
      }
    };

    if (this.preferredDirectClient === null) {
      let winnerSettled = false;
      try {
        return await Promise.any([
          tryClient(orderedClients[0], ac0).then((r) => {
            if (winnerSettled) {
              releaseUnusedPreopened(r);
            } else {
              winnerSettled = true;
              ac1.abort();
            }
            return r;
          }),
          tryClient(orderedClients[1], ac1).then((r) => {
            if (winnerSettled) {
              releaseUnusedPreopened(r);
            } else {
              winnerSettled = true;
              ac0.abort();
            }
            return r;
          }),
        ]);
      } catch {
        return null;
      }
    }

    // Prioritize the most recently successful client and only race the secondary client
    // if the primary fails or exceeds a 300ms stagger window.
    return await new Promise<Resolved | null>((resolve) => {
      let finished = false;
      let secondaryStarted = false;
      let pendingCount = 1;
      let staggerTimer: ReturnType<typeof setTimeout> | null = null;

      const onWin = (r: Resolved, loserAc: AbortController) => {
        if (finished) {
          releaseUnusedPreopened(r);
          return;
        }
        finished = true;
        if (staggerTimer) {
          clearTimeout(staggerTimer);
          staggerTimer = null;
        }
        try {
          loserAc.abort();
        } catch {
          // ignore
        }
        resolve(r);
      };

      const startSecondary = () => {
        if (finished || secondaryStarted) return;
        secondaryStarted = true;
        pendingCount++;
        void tryClient(orderedClients[1], ac1)
          .then((r) => onWin(r, ac0))
          .catch(() => {
            pendingCount--;
            if (!finished && pendingCount === 0) {
              finished = true;
              resolve(null);
            }
          });
      };

      staggerTimer = setTimeout(startSecondary, 180);
      (staggerTimer as { unref?: () => void }).unref?.();

      void tryClient(orderedClients[0], ac0)
        .then((r) => onWin(r, ac1))
        .catch(() => {
          pendingCount--;
          if (!finished) {
            if (staggerTimer) {
              clearTimeout(staggerTimer);
              staggerTimer = null;
            }
            startSecondary();
            if (pendingCount === 0) {
              finished = true;
              resolve(null);
            }
          }
        });
    });
  }

  private async decipherVideo(
    yt: any,
    videoId: string,
    expectedDurationSec?: number,
    quality: AudioStreamQuality = 'high',
    skipDirectMobile = false,
    retainForRange?: string
  ): Promise<Resolved | null> {
    if (!skipDirectMobile && Date.now() >= this.directMobileBlockedUntilMs) {
      const directMobile = await this.resolveDirectInnerTubePlayer(
        videoId,
        expectedDurationSec,
        quality,
        retainForRange
      );
      if (directMobile) return directMobile;
    }
    if (!yt) return null;
    const retainResponse = retainForRange === 'bytes=0-';
    const formatMatchesDuration = (f: any): boolean => {
      if (!expectedDurationSec || expectedDurationSec < 45) return true;
      const approxSec = Number(f?.approx_duration_ms ?? 0) / 1000;
      if (!Number.isFinite(approxSec) || approxSec <= 10) return true;
      return Math.abs(approxSec - expectedDurationSec) <= Math.max(35, expectedDurationSec * 0.4);
    };

    let botCheckRejects = 0;
    let triedClients = 0;

    const tryInnerTubeClient = async (client: (typeof AUDIO_CLIENTS)[number]): Promise<Resolved | null> => {
      triedClients++;
      try {
        const info = await yt.getBasicInfo(videoId, { client });
        const statusStr = String(info?.playability_status?.status ?? '');
        const reasonStr = String(info?.playability_status?.reason ?? '').toLowerCase();
        if (
          statusStr === 'LOGIN_REQUIRED' &&
          (reasonStr.includes('bot') || reasonStr.includes('inicia sesi') || reasonStr.includes('sign in'))
        ) {
          botCheckRejects++;
          return null;
        }

        const progressive = (info.streaming_data?.formats ?? []).filter(
          (f: any) => Boolean(f?.has_audio) && formatMatchesDuration(f)
        );
        const adaptiveAudio = (info.streaming_data?.adaptive_formats ?? []).filter(
          (f: any) => Boolean(f?.has_audio) && !f?.has_video && formatMatchesDuration(f)
        );
        const rankedFormats = rankStreamFormatsForQuality(progressive, adaptiveAudio, quality);
        const picked = await this.pickFirstStreamableFormat(
          rankedFormats,
          (fmt) => fmt?.decipher?.(yt.session.player),
          undefined,
          retainResponse
        );
        if (!picked) return null;

        const { fmt, url, preopened } = picked;
        const loudnessLufs = extractYoutubeIntegratedLufs(
          info?.player_config?.audio_config?.loudness_db ??
            (info as any)?.playerConfig?.audioConfig?.loudnessDb
        );
        this.lastFailureReason = null;
        this.botCheckCooldownUntilMs = 0;
        const bitrate = getEffectiveBitrate(fmt);
        const sampleRate = getSampleRateHz(fmt);
        return {
          url,
          mime: String(fmt.mime_type ?? 'video/mp4').split(';')[0]!,
          source: 'youtube-full',
          expiresAt: Date.now() + 35 * 60_000,
          codec: extractCodecLabel(fmt.mime_type),
          bitrate: bitrate > 0 ? bitrate : undefined,
          sampleRate: sampleRate > 0 ? sampleRate : undefined,
          itag: Number(fmt.itag ?? 0) || undefined,
          loudnessLufs,
          preopened,
        };
      } catch {
        return null;
      }
    };

    const raceInnerTubeWave = async (
      clients: readonly (typeof AUDIO_CLIENTS)[number][]
    ): Promise<Resolved | null> => {
      try {
        let settledWinner = false;
        return await Promise.any(
          clients.map(async (c) => {
            const hit = await tryInnerTubeClient(c);
            if (!hit) throw new Error('NO_HIT');
            if (settledWinner && hit.preopened) {
              discardPreopened(hit.preopened);
              hit.preopened = undefined;
            }
            settledWinner = true;
            return hit;
          })
        );
      } catch {
        return null;
      }
    };

    const primaryHit =
      Date.now() < this.adaptiveBlockedUntilMs
        ? (await tryInnerTubeClient('YTMUSIC')) ?? (await raceInnerTubeWave(['ANDROID']))
        : await raceInnerTubeWave(['YTMUSIC', 'ANDROID']);
    if (primaryHit) return primaryHit;

    const secondaryHit = await raceInnerTubeWave(['IOS', 'MWEB']);
    if (secondaryHit) return secondaryHit;

    if (triedClients > 0 && botCheckRejects === triedClients) {
      this.lastFailureReason = 'bot_check';
      this.botCheckCooldownUntilMs = Date.now() + 45_000;
    }
    return null;
  }

  private async lookupTrackInfo(
    trackId: string,
    meta?: AudioStreamMeta
  ): Promise<{ title: string; artist: string; durationSec: number } | null> {
    // Fast-path when UI already supplied title + artist metadata (saves a 300-800ms Deezer HTTP call)
    if (meta?.title?.trim() && meta?.artist?.trim()) {
      return {
        title: meta.title.trim(),
        artist: meta.artist.trim(),
        durationSec: meta.durationSec ?? 200,
      };
    }

    if (isDeezerTrackId(trackId)) {
      try {
        const t = await this.catalog.track(trackId);
        return {
          title: t.title,
          artist: t.artists.map((a) => a.name).join(', ') || meta?.artist || '',
          durationSec: t.durationSec || meta?.durationSec || 200,
        };
      } catch {
        if (meta?.title) {
          return {
            title: meta.title,
            artist: meta.artist ?? '',
            durationSec: meta.durationSec ?? 200,
          };
        }
        return null;
      }
    }

    const fallback = FALLBACK_TRACKS.find((t) => t.id === trackId);
    if (fallback) {
      return {
        title: fallback.title,
        artist: fallback.artists.map((a) => a.name).join(', '),
        durationSec: fallback.durationSec,
      };
    }

    if (meta?.title?.trim()) {
      return {
        title: meta.title.trim(),
        artist: meta.artist?.trim() ?? '',
        durationSec: meta.durationSec ?? 200,
      };
    }

    return null;
  }

  private async resolveYoutube(
    trackId: string,
    meta?: AudioStreamMeta,
    retainForRange?: string
  ): Promise<Resolved | null> {
    this.lastFailureReason = null;
    const quality: AudioStreamQuality = meta?.quality ?? 'high';
    const isDirectYtId = YOUTUBE_ID_RE.test(trackId);
    let metaKey = this.buildTrackMetaCacheKey(meta?.artist, meta?.title);

    if (meta?.fresh && !isDirectYtId) {
      const prevTrackVid = this.videoIdCache.get(trackId)?.videoId;
      const prevMetaVid = metaKey ? this.metaVideoIdCache.get(metaKey)?.videoId : undefined;
      for (const badVid of [prevTrackVid, prevMetaVid]) {
        if (badVid) {
          this.markVideoIdFailed(trackId, badVid);
          if (metaKey) this.markVideoIdFailed(metaKey, badVid);
        }
      }
      this.videoIdCache.delete(trackId);
      if (metaKey) this.metaVideoIdCache.delete(metaKey);
    }

    const cachedVideoId = isDirectYtId
      ? trackId
      : meta?.fresh
        ? null
        : this.getCachedVideoId(trackId, metaKey);

    // Bypass heavy Innertube player cold-start & YouTube search when we already have a videoId
    let triedDirectMobileForYtId = false;
    if (cachedVideoId && Date.now() >= this.directMobileBlockedUntilMs) {
      if (isDirectYtId) triedDirectMobileForYtId = true;
      const directFast = await this.resolveDirectInnerTubePlayer(
        cachedVideoId,
        meta?.durationSec,
        quality,
        retainForRange
      );
      if (directFast) return directFast;
    }

    // Fast parallel kick-off: start YouTube HTML search (~550ms) AT THE SAME TIME as Innertube init
    // when metadata is already known so the very first track of the session doesn't pay sequential latency.
    const htmlTimeoutMs = !this.ytPromise ? 4500 : 3200;
    const canParallelHtml =
      !isDirectYtId && !cachedVideoId && Boolean(meta?.title?.trim() && meta?.artist?.trim());
    const parallelHtmlPromise = canParallelHtml
      ? (() => {
          const sTitle = stripTrackTitleNoise(meta!.title!.trim()) || meta!.title!.trim();
          const aParts = meta!.artist!.trim().split(/,|&|\bfeat\.?\b|\bft\.?\b/i).map((s) => s.trim()).filter(Boolean);
          const pArtist = aParts[0] || meta!.artist!.trim();
          const mArtist = aParts.slice(0, 3).join(' ').trim();
          const fQuery = `${pArtist} ${sTitle}`.trim();
          const hQueries = Array.from(
            new Set([
              pArtist ? `${pArtist} ${sTitle} audio` : sTitle,
              fQuery,
              mArtist && mArtist !== pArtist ? `${mArtist} ${sTitle} audio` : '',
            ].filter(Boolean))
          );
          return Promise.allSettled(hQueries.slice(0, 2).map((q) => this.searchYoutubeHtml(q, htmlTimeoutMs)));
        })()
      : null;

    const [yt, info] = await Promise.all([
      this.yt().catch(() => null),
      isDirectYtId ? Promise.resolve(null) : this.lookupTrackInfo(trackId, meta),
    ]);

    if (!metaKey && info) {
      metaKey = this.buildTrackMetaCacheKey(info.artist, info.title);
    }

    if (cachedVideoId) {
      const deciphered = await this.decipherVideo(
        yt,
        cachedVideoId,
        meta?.durationSec ?? info?.durationSec,
        quality,
        isDirectYtId ? triedDirectMobileForYtId : true,
        retainForRange
      );
      if (deciphered) return deciphered;
      if (this.lastFailureReason === 'bot_check') return null;
      if (!isDirectYtId) {
        // Cached videoId went stale/unavailable; purge, blacklist and re-search cleanly
        this.markVideoIdFailed(trackId, cachedVideoId);
        if (metaKey) this.markVideoIdFailed(metaKey, cachedVideoId);
        this.videoIdCache.delete(trackId);
        if (metaKey) this.metaVideoIdCache.delete(metaKey);
      }
    }

    if (!yt || isDirectYtId) {
      this.lastFailureReason = 'not_found';
      return null;
    }

    if (!info) {
      this.lastFailureReason = 'not_found';
      return null;
    }

    const metaCachedVid = !meta?.fresh ? this.getCachedVideoId(trackId, metaKey) : null;
    if (metaCachedVid && metaCachedVid !== cachedVideoId) {
      const hitFromMeta = await this.decipherVideo(
        yt,
        metaCachedVid,
        info.durationSec,
        quality,
        false,
        retainForRange
      );
      if (hitFromMeta) {
        this.setCachedVideoId(trackId, metaCachedVid, metaKey);
        return hitFromMeta;
      }
      if (this.lastFailureReason === 'bot_check') return null;
      this.markVideoIdFailed(trackId, metaCachedVid);
      if (metaKey) this.markVideoIdFailed(metaKey, metaCachedVid);
      this.metaVideoIdCache.delete(metaKey);
    }

    const skipIds = this.getFailedVideoIds(trackId, metaKey);
    const strippedTitle = stripTrackTitleNoise(info.title) || info.title.trim();
    const artistParts = info.artist
      .split(/,|&|\bfeat\.?\b|\bft\.?\b/i)
      .map((s) => s.trim())
      .filter(Boolean);
    const primaryArtist = artistParts[0] || info.artist.trim();
    const allArtistsSpace = artistParts.slice(0, 3).join(' ').trim();
    const focusedQuery = `${primaryArtist} ${strippedTitle}`.trim();
    const multiArtistQuery =
      allArtistsSpace && allArtistsSpace !== primaryArtist
        ? `${allArtistsSpace} ${strippedTitle}`.trim()
        : '';
    const maxRelaxDelta =
      info.durationSec >= 45 ? Math.max(25, Math.round(info.durationSec * 0.25)) : 120;
    const isRelaxDurationOk = (dur: number): boolean =>
      info.durationSec >= 45
        ? Math.abs(dur - info.durationSec) <= maxRelaxDelta
        : dur >= 45 && dur <= 600;

    const rawNormInfoTitle = normText(info.title);
    const artistTokens = tokenize(primaryArtist).filter((t) => t.length >= 2);
    const relaxedYtm: Array<{ id: string; score: number }> = [];
    const relaxedYt: Array<{ id: string; score: number }> = [];

    // 0) Ultra-fast HTML YouTube search (~550-750ms) runs BEFORE potentially hanging youtubei/v1/search endpoints!
    const htmlQueries = Array.from(
      new Set([
        primaryArtist ? `${primaryArtist} ${strippedTitle} audio` : strippedTitle,
        focusedQuery,
        multiArtistQuery ? `${multiArtistQuery} audio` : '',
      ].filter(Boolean))
    );
    let htmlResults = parallelHtmlPromise
      ? await parallelHtmlPromise
      : await Promise.allSettled(
          htmlQueries.slice(0, 2).map((q) => this.searchYoutubeHtml(q, htmlTimeoutMs))
        );
    const totalParallelHtmlHits = htmlResults.reduce(
      (sum, r) => sum + (r.status === 'fulfilled' ? r.value.length : 0),
      0
    );
    if (parallelHtmlPromise && totalParallelHtmlHits === 0) {
      // Cold-start event-loop stall during Innertube.create() can starve the first fetch; retry once warm
      htmlResults = await Promise.allSettled([this.searchYoutubeHtml(focusedQuery, 3000)]);
    }
    const htmlCandidates: Array<{ id: string; score: number }> = [];
    for (const hRes of htmlResults) {
      if (hRes.status !== 'fulfilled') continue;
      for (const v of hRes.value) {
        if (skipIds.has(v.id)) continue;
        const sc = scoreAudioCandidate(info, {
          candidateTitle: v.title,
          candidateAuthor: v.author,
          candidateDurationSec: v.durationSec,
          isYtMusicSong: false,
        });
        if (sc >= 6) {
          htmlCandidates.push({ id: v.id, score: sc });
        } else if (isRelaxDurationOk(v.durationSec)) {
          const normCand = normText(v.title);
          const normAuth = normText(v.author);
          const normCombined = normText(`${v.title} ${v.author}`);
          const normTok = tokenize(strippedTitle).filter((t) => t.length >= 3);
          const artistOk =
            artistTokens.length === 0 || artistTokens.some((a) => normCombined.includes(a));
          if (
            normTok.some((t) => normCand.includes(t)) &&
            artistOk &&
            !isCandidateVersionDisallowed(rawNormInfoTitle, normCand, normAuth)
          ) {
            relaxedYt.push({ id: v.id, score: Number.isFinite(sc) ? sc : 0 });
          }
        }
      }
    }
    htmlCandidates.sort((a, b) => b.score - a.score);
    const triedHtmlIds = new Set<string>();
    for (const c of htmlCandidates) {
      if (triedHtmlIds.has(c.id)) continue;
      triedHtmlIds.add(c.id);
      const resolved = await this.decipherVideo(
        yt,
        c.id,
        info.durationSec,
        quality,
        false,
        retainForRange
      );
      if (resolved) {
        this.setCachedVideoId(trackId, c.id, metaKey);
        return resolved;
      }
      if (this.lastFailureReason === 'bot_check') return null;
      if (triedHtmlIds.size >= 3) break;
    }

    // 1) Fallback: YouTube Music official songs search (tight 2.2s timeout + circuit breaker)
    const ytmSearchQueries = Array.from(
      new Set(
        meta?.fresh && multiArtistQuery
          ? [multiArtistQuery, focusedQuery]
          : [focusedQuery, multiArtistQuery].filter(Boolean)
      )
    );
    if (Date.now() >= this.ytSearchBlockedUntilMs) {
      try {
        const musicCandidates: Array<{ id: string; score: number }> = [];
        for (const ytmQuery of ytmSearchQueries) {
          let timedOut = false;
          const ytMusicRes: any = await Promise.race([
            yt.music.search(ytmQuery, { type: 'song' }).catch(() => null),
            new Promise<null>((resolve) => {
              const t = setTimeout(() => {
                timedOut = true;
                resolve(null);
              }, 2200);
              (t as { unref?: () => void }).unref?.();
            }),
          ]);
          if (timedOut) {
            this.ytSearchBlockedUntilMs = Date.now() + 5 * 60_000;
            break;
          }
          for (const sec of ytMusicRes?.contents ?? []) {
            for (const item of sec?.contents ?? []) {
              const id = item?.id ?? item?.video_id;
              const dur = Number(item?.duration?.seconds ?? 0);
              if (typeof id !== 'string' || !YOUTUBE_ID_RE.test(id) || dur < 40 || skipIds.has(id)) {
                continue;
              }
              const artistArr = Array.isArray(item?.artists) ? item.artists : [];
              const itemArtists = artistArr
                .map((a: any) => a?.name ?? '')
                .filter(Boolean)
                .join(', ');
              const candTitleStr = String(item?.title ?? item?.name ?? '');
              const score = scoreAudioCandidate(info, {
                candidateTitle: candTitleStr,
                candidateArtists: itemArtists,
                candidateDurationSec: dur,
                isYtMusicSong: true,
              });
              if (score >= 6) {
                musicCandidates.push({ id, score });
              } else if (isRelaxDurationOk(dur)) {
                const normCand = normText(candTitleStr);
                const normArt = normText(itemArtists);
                const normCombined = normText(`${candTitleStr} ${itemArtists}`);
                const normTok = tokenize(strippedTitle).filter((t) => t.length >= 3);
                const artistOk =
                  artistTokens.length === 0 || artistTokens.some((a) => normCombined.includes(a));
                if (
                  normTok.some((t) => normCand.includes(t)) &&
                  artistOk &&
                  !isCandidateVersionDisallowed(rawNormInfoTitle, normCand, normArt)
                ) {
                  relaxedYtm.push({ id, score: Number.isFinite(score) ? score : 0 });
                }
              }
            }
          }
          if (musicCandidates.length > 0 && !meta?.fresh) break;
        }
        musicCandidates.sort((a, b) => b.score - a.score);
        const triedMusicIds = new Set<string>();
        for (const c of musicCandidates) {
          if (triedMusicIds.has(c.id)) continue;
          triedMusicIds.add(c.id);
          const resolved = await this.decipherVideo(
            yt,
            c.id,
            info.durationSec,
            quality,
            false,
            retainForRange
          );
          if (resolved) {
            this.setCachedVideoId(trackId, c.id, metaKey);
            return resolved;
          }
          if (this.lastFailureReason === 'bot_check') return null;
          if (triedMusicIds.size >= 5) break;
        }
      } catch {
        // fall through to standard YouTube video search
      }
    }

    // 2) Fallback: Standard YouTube video search (tight timeout + circuit breaker)
    const queries = Array.from(
      new Set([
        primaryArtist ? `${primaryArtist} - ${strippedTitle} audio` : strippedTitle,
        multiArtistQuery ? `${multiArtistQuery} audio` : '',
        primaryArtist ? `${primaryArtist} ${strippedTitle} topic` : '',
        focusedQuery,
        primaryArtist ? `${strippedTitle} ${primaryArtist}` : '',
      ].filter(Boolean))
    );
    const primaryQueries = queries.slice(0, 2);
    const secondaryQueries = queries.slice(2);

    const runSearchQueries = async (batch: string[]): Promise<Resolved | null> => {
      if (Date.now() < this.ytSearchBlockedUntilMs) return null;
      let anyTimedOut = false;
      const searchResults = await Promise.allSettled(
        batch.map((q) =>
          Promise.race([
            yt.search(q, { type: 'video' }),
            new Promise<never>((_, reject) => {
              const t = setTimeout(() => {
                anyTimedOut = true;
                reject(new Error('YT_SEARCH_TIMEOUT'));
              }, 2200);
              (t as { unref?: () => void }).unref?.();
            }),
          ])
        )
      );
      if (anyTimedOut) {
        this.ytSearchBlockedUntilMs = Date.now() + 5 * 60_000;
      }
      const candidates: Array<{ id: string; score: number }> = [];
      for (const sRes of searchResults) {
        if (sRes.status !== 'fulfilled') continue;
        for (const v of sRes.value?.videos ?? []) {
          const vid = String(v?.id ?? '');
          const dur = Number(v?.duration?.seconds ?? 0);
          if (!vid || dur < 40 || skipIds.has(vid)) continue;
          const candTitleStr = String(v.title?.text ?? '');
          const candAuthor = String(v.author?.name ?? '');
          const sc = scoreAudioCandidate(info, {
            candidateTitle: candTitleStr,
            candidateAuthor: candAuthor,
            candidateDurationSec: dur,
            isYtMusicSong: false,
          });
          if (sc >= 6) {
            candidates.push({ id: vid, score: sc });
          } else if (isRelaxDurationOk(dur)) {
            const normCand = normText(candTitleStr);
            const normAuth = normText(candAuthor);
            const normCombined = normText(`${candTitleStr} ${candAuthor}`);
            const normTok = tokenize(strippedTitle).filter((t) => t.length >= 3);
            const artistOk =
              artistTokens.length === 0 || artistTokens.some((a) => normCombined.includes(a));
            if (
              normTok.some((t) => normCand.includes(t)) &&
              artistOk &&
              !isCandidateVersionDisallowed(rawNormInfoTitle, normCand, normAuth)
            ) {
              relaxedYt.push({ id: vid, score: Number.isFinite(sc) ? sc : 0 });
            }
          }
        }
      }
      candidates.sort((a, b) => b.score - a.score);
      const seenCandIds = new Set<string>();
      for (const c of candidates) {
        if (seenCandIds.has(c.id)) continue;
        seenCandIds.add(c.id);
        const resolved = await this.decipherVideo(
          yt,
          c.id,
          info.durationSec,
          quality,
          false,
          retainForRange
        );
        if (resolved) {
          this.setCachedVideoId(trackId, c.id, metaKey);
          return resolved;
        }
        if (this.lastFailureReason === 'bot_check') return null;
        if (seenCandIds.size >= 5) break;
      }
      return null;
    };

    const hit1 = await runSearchQueries(primaryQueries);
    if (hit1) return hit1;
    if (this.lastFailureReason === 'bot_check') return null;
    if (secondaryQueries.length > 0) {
      const hit2 = await runSearchQueries(secondaryQueries);
      if (hit2) return hit2;
      if (this.lastFailureReason === 'bot_check') return null;
    }

    // 3) Underground / obscure rescue pass (strict title token & duration matched)
    const allRelaxed = [...relaxedYtm, ...relaxedYt].sort((a, b) => b.score - a.score);
    const seenIds = new Set<string>();
    for (const c of allRelaxed) {
      if (seenIds.has(c.id) || skipIds.has(c.id)) continue;
      seenIds.add(c.id);
      const resolved = await this.decipherVideo(
        yt,
        c.id,
        info.durationSec,
        quality,
        false,
        retainForRange
      );
      if (resolved) {
        this.setCachedVideoId(trackId, c.id, metaKey);
        return resolved;
      }
      if (this.lastFailureReason === 'bot_check') return null;
      if (seenIds.size >= 5) break;
    }

    this.lastFailureReason = 'not_found';
    return null;
  }

  private async resolveAudius(info: {
    title: string;
    artist: string;
    durationSec: number;
  }): Promise<Resolved | null> {
    const strippedTitle = stripTrackTitleNoise(info.title) || info.title.trim();
    const primaryArtist =
      info.artist.split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0]?.trim() || info.artist.trim();
    const focusedQuery = `${primaryArtist} ${strippedTitle}`.trim();
    const queries = Array.from(new Set([focusedQuery, strippedTitle].filter(Boolean)));
    const rawNormTitle = normText(info.title);

    const strictMatches: Array<{ id: string; score: number }> = [];

    for (const q of queries) {
      try {
        const res = await fetch(
          `https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(q)}&app_name=pMusic`,
          {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(4000),
          }
        );
        if (!res.ok) continue;
        const json = (await res.json()) as { data?: Array<Record<string, any>> };
        const items = Array.isArray(json?.data) ? json.data : [];

        for (const item of items.slice(0, 12)) {
          const id = String(item?.id ?? '').trim();
          const dur = Number(item?.duration ?? 0);
          if (!id || item?.is_streamable === false || dur < 40) continue;
          const candTitle = String(item?.title ?? '');
          const candArtist = String(item?.user?.name ?? '');
          const candHandle = String(item?.user?.handle ?? '');
          if (isCandidateVersionDisallowed(rawNormTitle, normText(candTitle), normText(candArtist))) {
            continue;
          }
          // Require the Audius uploader itself to match the track artist so third-party DJ edits cannot masquerade
          if (primaryArtist) {
            const normPrimary = normText(primaryArtist);
            const normUploader = normText(`${candArtist} ${candHandle}`);
            const uploaderMatch =
              normUploader.includes(normPrimary) ||
              normUploader.replace(/\s+/g, '').includes(normPrimary.replace(/\s+/g, '')) ||
              tokenize(primaryArtist)
                .filter((t) => t.length >= 3)
                .some((t) => normUploader.includes(t));
            if (!uploaderMatch) continue;
          }
          const sc = scoreAudioCandidate(info, {
            candidateTitle: candTitle,
            candidateArtists: candArtist,
            candidateDurationSec: dur,
            isYtMusicSong: true,
          });
          if (sc >= 8) {
            strictMatches.push({ id, score: sc });
          }
        }
        if (strictMatches.length > 0) break;
      } catch {
        // try next Audius search query
      }
    }

    const ordered = strictMatches.sort((a, b) => b.score - a.score);

    const seen = new Set<string>();
    for (const cand of ordered) {
      if (seen.has(cand.id)) continue;
      seen.add(cand.id);
      const streamUrl = `https://api.audius.co/v1/tracks/${encodeURIComponent(cand.id)}/stream?app_name=pMusic`;
      if (await this.isStreamableOpenRange(streamUrl)) {
        return {
          url: streamUrl,
          mime: 'audio/mpeg',
          source: 'audius-full',
          expiresAt: Date.now() + 90 * 60_000,
          codec: 'mp3',
          bitrate: 320_000,
          sampleRate: 44_100,
        };
      }
      if (seen.size >= 3) break;
    }
    return null;
  }

  public async resolve(trackId: string, meta?: AudioStreamMeta): Promise<Resolved | null> {
    return this.resolveInternal(trackId, meta);
  }

  private async resolveInternal(
    trackId: string,
    meta?: AudioStreamMeta,
    retainForRange?: string
  ): Promise<Resolved | null> {
    const quality: AudioStreamQuality = meta?.quality ?? 'high';
    const cacheKey = `${trackId}::${meta?.title ?? ''}::${quality}`;
    if (meta?.fresh) {
      this.cache.delete(cacheKey);
    }
    const hit = meta?.fresh ? undefined : this.cache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      // Refresh LRU recency
      this.cache.delete(cacheKey);
      this.cache.set(cacheKey, hit);
      return hit;
    }

    let p = this.inflight.get(cacheKey);
    if (!p) {
      p = (async () => {
        let r: Resolved | null = null;
        if (Date.now() >= this.botCheckCooldownUntilMs) {
          try {
            r = await this.resolveYoutube(trackId, meta, retainForRange);
          } catch {
            r = null;
          }
        } else {
          this.lastFailureReason = 'bot_check';
        }
        if (!r) {
          const info = await this.lookupTrackInfo(trackId, meta);
          if (info) {
            const audius = await this.resolveAudius(info);
            if (audius) {
              r = audius;
              this.lastFailureReason = null;
            }
          }
        }
        if (r) {
          this.cache.delete(cacheKey);
          if (this.cache.size >= AudioStreamResolver.MAX_CACHE_ENTRIES) {
            const oldestKey = this.cache.keys().next().value;
            if (oldestKey) this.cache.delete(oldestKey);
          }
          // Never store an open stream Response in the long-lived URL cache
          this.cache.set(cacheKey, r.preopened ? { ...r, preopened: undefined } : r);
        }
        return r;
      })().finally(() => this.inflight.delete(cacheKey));
      this.inflight.set(cacheKey, p);
    }
    return p;
  }

  public canAttemptResolve(trackId: string, meta?: AudioStreamMeta): boolean {
    if (isDeezerTrackId(trackId) || YOUTUBE_ID_RE.test(trackId)) return true;
    if (FALLBACK_TRACKS.some((t) => t.id === trackId)) return true;
    return Boolean(meta?.title?.trim());
  }

  public async getStreamMeta(
    trackId: string,
    meta?: AudioStreamMeta
  ): Promise<{
    loudnessLufs?: number;
    codec?: string;
    bitrate?: number;
    sampleRate?: number;
    source: StreamSourceKind;
  } | null> {
    if (!this.canAttemptResolve(trackId, meta)) return null;
    const quality: AudioStreamQuality = meta?.quality ?? 'high';
    const cacheKey = `${trackId}::${meta?.title ?? ''}::${quality}`;
    const now = Date.now();
    let item: Resolved | null | undefined = this.cache.get(cacheKey);
    if (!item || item.expiresAt <= now) {
      item = undefined;
      for (const [k, v] of this.cache.entries()) {
        if (k.startsWith(`${trackId}::`) && v.expiresAt > now) {
          item = v;
          break;
        }
      }
    }
    if (!item) {
      const pending = this.inflight.get(cacheKey);
      item = pending ? await pending : await this.resolveInternal(trackId, meta);
    }
    if (!item) return null;
    return {
      loudnessLufs: item.loudnessLufs,
      codec: item.codec,
      bitrate: item.bitrate,
      sampleRate: item.sampleRate,
      source: item.source,
    };
  }

  /** Streams audio with HTTP Range support; returns true if handled. */
  public async pipe(
    trackId: string,
    req: IncomingMessage,
    res: ServerResponse,
    meta?: AudioStreamMeta
  ): Promise<boolean> {
    if (!this.canAttemptResolve(trackId, meta)) return false;

    const quality: AudioStreamQuality = meta?.quality ?? 'high';
    const cacheKey = `${trackId}::${meta?.title ?? ''}::${quality}`;
    const hasClientRange = typeof req.headers.range === 'string' && req.headers.range.trim().length > 0;
    const range = hasClientRange ? req.headers.range!.trim() : 'bytes=0-';
    const retainForRange = req.method !== 'HEAD' && range === 'bytes=0-' ? range : undefined;

    const ac = new AbortController();
    let preopenedController: AbortController | null = null;
    let clientClosed = false;
    let resolveDrain: (() => void) | null = null;
    const onClientClose = () => {
      clientClosed = true;
      try {
        ac.abort();
      } catch {
        // ignore abort failure
      }
      try {
        preopenedController?.abort();
      } catch {
        // ignore abort failure
      }
      if (resolveDrain) {
        const fn = resolveDrain;
        resolveDrain = null;
        fn();
      }
    };
    req.once?.('close', onClientClose);
    res.once?.('close', onClientClose);

    const fetchImpl = getLargeHeaderFetch();
    const buildUpstreamHeaders = (item: Resolved): Record<string, string> => {
      const headers: Record<string, string> = { Range: range };
      if (item.userAgent) headers['User-Agent'] = item.userAgent;
      return headers;
    };

    const takeOrFetchUpstream = async (item: Resolved): Promise<Response | null> => {
      if (item.preopened && req.method !== 'HEAD' && item.preopened.range === range) {
        const { response, controller } = item.preopened;
        item.preopened = undefined;
        preopenedController = controller;
        return response;
      }
      if (item.preopened) {
        discardPreopened(item.preopened);
        item.preopened = undefined;
      }
      preopenedController = null;
      return fetchImpl(item.url, {
        headers: buildUpstreamHeaders(item),
        signal: ac.signal,
      }).catch(() => null);
    };

    const abortAndCleanup = (item?: Resolved | null): false => {
      if (item?.preopened) {
        discardPreopened(item.preopened);
        item.preopened = undefined;
      }
      req.off?.('close', onClientClose);
      res.off?.('close', onClientClose);
      return false;
    };

    let resolved = await this.resolveInternal(trackId, meta, retainForRange);
    if (!resolved || clientClosed) {
      return abortAndCleanup(resolved);
    }

    // Serve instantly from 256 KB in-memory head chunk when request starts at byte 0 (< 1 ms startup!)
    const cachedHead = this.streamHeadCache.get(cacheKey);
    if (
      req.method !== 'HEAD' &&
      cachedHead &&
      cachedHead.expiresAt > Date.now() &&
      cachedHead.chunk.byteLength > 0
    ) {
      const rangeMatch = /^bytes=(\d*)-(\d*)$/i.exec(range);
      const reqStart = rangeMatch?.[1] ? Math.max(0, parseInt(rangeMatch[1], 10)) : 0;
      const reqEnd = rangeMatch?.[2] ? Math.max(reqStart, parseInt(rangeMatch[2], 10)) : undefined;
      if (reqStart < cachedHead.chunk.byteLength) {
        if (resolved.preopened) {
          discardPreopened(resolved.preopened);
          resolved.preopened = undefined;
        }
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
          (targetEnd === undefined &&
            (totalSize <= 0 || cachedHead.chunk.byteLength < totalSize)) ||
          (targetEnd !== undefined && targetEnd >= cachedHead.chunk.byteLength);

        res.setHeader('Content-Type', resolved.mime || cachedHead.contentType);
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('X-PMusic-Stream-Source', resolved.source);
        res.setHeader('X-PMusic-Stream-Quality', quality);
        if (resolved.codec) res.setHeader('X-PMusic-Stream-Codec', resolved.codec);
        if (resolved.bitrate) res.setHeader('X-PMusic-Stream-Bitrate', String(resolved.bitrate));
        if (resolved.sampleRate) res.setHeader('X-PMusic-Stream-SampleRate', String(resolved.sampleRate));
        if (resolved.loudnessLufs !== undefined) {
          res.setHeader('X-PMusic-Loudness-Lufs', String(resolved.loudnessLufs));
        }

        if (!hasClientRange && totalSize > 0) {
          res.statusCode = 200;
          res.setHeader('content-length', String(totalSize));
        } else if (hasClientRange && totalSize > 0 && targetEnd !== undefined) {
          res.statusCode = 206;
          res.setHeader('content-range', `bytes ${reqStart}-${targetEnd}/${totalSize}`);
          res.setHeader('content-length', String(targetEnd - reqStart + 1));
        } else {
          res.statusCode = 200;
        }
        res.write(headSlice);

        if (!needTail) {
          req.off?.('close', onClientClose);
          res.off?.('close', onClientClose);
          if (!res.writableEnded && !res.destroyed) res.end();
          return true;
        }

        const streamTailResumably = async (): Promise<void> => {
          let cursor = cachedHead.chunk.byteLength;
          let recoveries = 0;
          const tailExpectedEnd = targetEnd;
          while (!clientClosed && !res.destroyed && !res.writableEnded) {
            if (tailExpectedEnd !== undefined && cursor > tailExpectedEnd) break;
            if (totalSize > 0 && cursor >= totalSize) break;
            const curRange =
              tailExpectedEnd !== undefined
                ? `bytes=${cursor}-${tailExpectedEnd}`
                : `bytes=${cursor}-`;
            let tailUpstream = await fetchImpl(resolved!.url, {
              headers: {
                Range: curRange,
                ...(resolved!.userAgent ? { 'User-Agent': resolved!.userAgent } : {}),
              },
              signal: ac.signal,
            }).catch(() => null);

            if (
              !clientClosed &&
              (!tailUpstream ||
                (!tailUpstream.ok && tailUpstream.status !== 206) ||
                (tailUpstream.status === 200 && cursor > 0))
            ) {
              void tailUpstream?.body?.cancel().catch(() => {});
              this.cache.delete(cacheKey);
              const refreshed = await this.resolveInternal(trackId, meta);
              if (refreshed && !clientClosed) {
                resolved = refreshed;
                tailUpstream = await fetchImpl(resolved.url, {
                  headers: {
                    Range: curRange,
                    ...(resolved.userAgent ? { 'User-Agent': resolved.userAgent } : {}),
                  },
                  signal: ac.signal,
                }).catch(() => null);
              }
            }

            if (
              clientClosed ||
              !tailUpstream ||
              (!tailUpstream.ok && tailUpstream.status !== 206) ||
              (tailUpstream.status === 200 && cursor > 0) ||
              !tailUpstream.body
            ) {
              void tailUpstream?.body?.cancel().catch(() => {});
              break;
            }

            const tailReader = tailUpstream.body.getReader();
            let premature = false;
            try {
              for (;;) {
                if (clientClosed || res.destroyed || res.writableEnded) break;
                const { done, value } = await tailReader.read();
                if (done) {
                  const missingTail =
                    (tailExpectedEnd !== undefined && cursor <= tailExpectedEnd) ||
                    (tailExpectedEnd === undefined && totalSize > 0 && cursor < totalSize);
                  if (missingTail) premature = true;
                  break;
                }
                if (clientClosed || res.destroyed || res.writableEnded) break;
                cursor += value.byteLength;
                if (!res.write(value)) {
                  await new Promise<void>((r) => {
                    if (clientClosed || res.destroyed || res.writableEnded) {
                      r();
                      return;
                    }
                    resolveDrain = r;
                    const onDrain = () => {
                      if (resolveDrain === r) resolveDrain = null;
                      r();
                    };
                    res.once?.('drain', onDrain);
                  });
                }
              }
            } catch {
              const missingTail =
                (tailExpectedEnd !== undefined && cursor <= tailExpectedEnd) ||
                (tailExpectedEnd === undefined && totalSize > 0 && cursor < totalSize);
              if (missingTail && !clientClosed && !res.destroyed && !res.writableEnded) {
                premature = true;
              }
            } finally {
              try {
                tailReader.releaseLock();
              } catch {
                // ignore
              }
            }

            if (!premature || clientClosed || res.destroyed || res.writableEnded || recoveries >= 3) {
              break;
            }
            recoveries++;
          }
        };

        try {
          await streamTailResumably();
        } finally {
          req.off?.('close', onClientClose);
          res.off?.('close', onClientClose);
          resolveDrain = null;
          if (!res.writableEnded && !res.destroyed) res.end();
        }
        return true;
      }
    }

    let upstream = await takeOrFetchUpstream(resolved);

    // Retry once with fresh decipher if cached YouTube URL expired (403/410)
    if (!clientClosed && (!upstream || (!upstream.ok && upstream.status !== 206))) {
      void upstream?.body?.cancel().catch(() => {});
      this.cache.delete(cacheKey);
      resolved = await this.resolveInternal(trackId, meta, retainForRange);
      if (!resolved || clientClosed) {
        return abortAndCleanup(resolved);
      }
      upstream = await takeOrFetchUpstream(resolved);
    }

    if (clientClosed || !upstream || (!upstream.ok && upstream.status !== 206)) {
      void upstream?.body?.cancel().catch(() => {});
      this.cache.delete(cacheKey);
      return abortAndCleanup(resolved);
    }

    res.setHeader('Content-Type', resolved.mime);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-PMusic-Stream-Source', resolved.source);
    res.setHeader('X-PMusic-Stream-Quality', quality);
    if (resolved.codec) res.setHeader('X-PMusic-Stream-Codec', resolved.codec);
    if (resolved.bitrate) res.setHeader('X-PMusic-Stream-Bitrate', String(resolved.bitrate));
    if (resolved.sampleRate) res.setHeader('X-PMusic-Stream-SampleRate', String(resolved.sampleRate));
    if (resolved.loudnessLufs !== undefined) {
      res.setHeader('X-PMusic-Loudness-Lufs', String(resolved.loudnessLufs));
    }

    const reqMatch = /^bytes=(\d*)-(\d*)$/i.exec(range);
    const reqStartOffset = reqMatch?.[1] ? Math.max(0, parseInt(reqMatch[1], 10)) : 0;
    const reqEndCap = reqMatch?.[2] ? Math.max(reqStartOffset, parseInt(reqMatch[2], 10)) : undefined;
    const crHeader = upstream.headers.get('content-range');
    const clHeader = upstream.headers.get('content-length');
    const crTotalMatch = crHeader ? /\/(\d+)$/.exec(crHeader) : null;
    const totalResourceBytes = crTotalMatch?.[1] ? Number(crTotalMatch[1]) || 0 : 0;
    const expectedRespBytes = clHeader ? Number(clHeader) || 0 : 0;
    const targetByteEnd =
      reqEndCap !== undefined
        ? reqEndCap
        : totalResourceBytes > 0
          ? totalResourceBytes - 1
          : expectedRespBytes > 0
            ? reqStartOffset + expectedRespBytes - 1
            : undefined;

    if (!hasClientRange && upstream.status === 206) {
      res.statusCode = 200;
      if (clHeader) res.setHeader('content-length', clHeader);
    } else {
      res.statusCode = upstream.status;
      for (const h of ['content-length', 'content-range']) {
        const v = upstream.headers.get(h);
        if (v) res.setHeader(h, v);
      }
    }

    if (req.method === 'HEAD' || !upstream.body) {
      req.off?.('close', onClientClose);
      res.off?.('close', onClientClose);
      if (!res.writableEnded && !res.destroyed) res.end();
      return true;
    }

    let cursor = reqStartOffset;
    let recoveries = 0;
    let activeUpstream: Response | null = upstream;
    try {
      while (!clientClosed && !res.destroyed && !res.writableEnded && activeUpstream?.body) {
        const reader = activeUpstream.body.getReader();
        let needResume = false;
        try {
          for (;;) {
            if (clientClosed || res.destroyed || res.writableEnded) break;
            const { done, value } = await reader.read();
            if (done) {
              const missingMain =
                targetByteEnd !== undefined && cursor <= targetByteEnd && recoveries < 3;
              if (missingMain) needResume = true;
              break;
            }
            if (clientClosed || res.destroyed || res.writableEnded) break;
            cursor += value.byteLength;
            if (!res.write(value)) {
              await new Promise<void>((r) => {
                if (clientClosed || res.destroyed || res.writableEnded) {
                  r();
                  return;
                }
                resolveDrain = r;
                const onDrain = () => {
                  if (resolveDrain === r) resolveDrain = null;
                  r();
                };
                res.once?.('drain', onDrain);
              });
            }
          }
        } catch {
          const missingMain =
            targetByteEnd !== undefined &&
            cursor <= targetByteEnd &&
            recoveries < 3 &&
            !clientClosed &&
            !res.destroyed &&
            !res.writableEnded;
          if (missingMain) needResume = true;
        } finally {
          try {
            reader.releaseLock();
          } catch {
            // ignore lock release failure
          }
        }

        if (!needResume || clientClosed || res.destroyed || res.writableEnded) {
          break;
        }
        recoveries++;
        const resumeRange =
          targetByteEnd !== undefined ? `bytes=${cursor}-${targetByteEnd}` : `bytes=${cursor}-`;
        let nextUp = await fetchImpl(resolved.url, {
          headers: {
            Range: resumeRange,
            ...(resolved.userAgent ? { 'User-Agent': resolved.userAgent } : {}),
          },
          signal: ac.signal,
        }).catch(() => null);
        if (
          !clientClosed &&
          (!nextUp || (!nextUp.ok && nextUp.status !== 206) || (nextUp.status === 200 && cursor > 0))
        ) {
          void nextUp?.body?.cancel().catch(() => {});
          this.cache.delete(cacheKey);
          const refreshed = await this.resolveInternal(trackId, meta);
          if (refreshed && !clientClosed) {
            resolved = refreshed;
            nextUp = await fetchImpl(resolved.url, {
              headers: {
                Range: resumeRange,
                ...(resolved.userAgent ? { 'User-Agent': resolved.userAgent } : {}),
              },
              signal: ac.signal,
            }).catch(() => null);
          }
        }
        if (
          !nextUp ||
          (!nextUp.ok && nextUp.status !== 206) ||
          (nextUp.status === 200 && cursor > 0) ||
          !nextUp.body
        ) {
          void nextUp?.body?.cancel().catch(() => {});
          break;
        }
        activeUpstream = nextUp;
      }
    } finally {
      req.off?.('close', onClientClose);
      res.off?.('close', onClientClose);
      resolveDrain = null;
      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
    }
    return true;
  }
}
