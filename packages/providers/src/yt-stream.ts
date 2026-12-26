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
const NON_YT_TRACK_PREFIX_RE =
  /^(?:dz_|dz:|it_|it:|sp_|sp:|sc_|sc:|trk_|tr_|bb_|cc_|mx_|yt_|lp_|pl_|ar_|al_)/i;
function isRawYoutubeVideoId(trackId: string): boolean {
  return YOUTUBE_ID_RE.test(trackId) && !NON_YT_TRACK_PREFIX_RE.test(trackId);
}
const AUDIO_CLIENTS = ['MWEB', 'YTMUSIC', 'ANDROID', 'IOS'] as const;
const EU_CONSENT_COOKIE =
  'CONSENT=PENDING+987; SOCS=CAESHAgBEhJnd3NfMjAyNDAxMDEtMF9SQzIaAmVzIAEaBgiA_LyaBg';
const RESOLVE_HARD_DEADLINE_MS = 3900;
const RESOLVE_COLD_START_DEADLINE_MS = 4600;
const UPSTREAM_CONNECT_TIMEOUT_MS = 4500;
const UPSTREAM_READ_STALL_TIMEOUT_MS = 8000;

function remainingBudgetMs(deadlineAtMs: number | undefined, capMs: number): number {
  if (!deadlineAtMs) return capMs;
  return Math.max(0, Math.min(capMs, deadlineAtMs - Date.now()));
}

function linkTimeoutAbort(
  timeoutMs: number,
  parentSignal?: AbortSignal
): { controller: AbortController; cleanup: () => void } {
  const controller = new AbortController();
  const onParentAbort = () => {
    try {
      controller.abort(parentSignal?.reason);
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
  const timer = setTimeout(() => {
    try {
      controller.abort(new DOMException('Operation timed out', 'TimeoutError'));
    } catch {
      // ignore
    }
  }, Math.max(50, timeoutMs));
  (timer as { unref?: () => void }).unref?.();
  return {
    controller,
    cleanup: () => {
      clearTimeout(timer);
      parentSignal?.removeEventListener('abort', onParentAbort);
    },
  };
}

async function raceWithTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallback: T
): Promise<{ timedOut: boolean; value: T }> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let timedOut = false;
  try {
    const value = await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => {
          timedOut = true;
          resolve(fallback);
        }, Math.max(50, timeoutMs));
        (timer as { unref?: () => void }).unref?.();
      }),
    ]);
    return { timedOut, value };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function readChunkWithTimeout(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  timeoutMs = UPSTREAM_READ_STALL_TIMEOUT_MS
): Promise<ReadableStreamReadResult<Uint8Array>> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      reader.read(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('UPSTREAM_READ_STALL'));
        }, Math.max(500, timeoutMs));
        (timer as { unref?: () => void }).unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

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
  /\b(karaoke|instrumental|backing track|sin voz|minus one|pista karaoke|cover|tribute|parodia|parody|ai cover|tutorial|piano version|guitar cover|ukulele|reaction|reaccion|8d audio|slowed|sped up|nightcore|reverb|bass boosted|acapella|a capella|mashup|bootleg|megamix|mixtape|dj set|break intro|dj intro|intro edit)\b/g;
const LYRICS_VIDEO_RE = /\b(lyrics|letra)\b/;
const REMIX_VERSION_RE =
  /\b(remix|rmx|rework|refix|flip|vip mix|club mix|extended mix|radio edit)\b/;
const LIVE_VERSION_RE = /\b(live|en vivo|en directo|concierto|acoustic|acustico|unplugged)\b/;
const BAD_VERSION_RE =
  /\b(karaoke|remix|rmx|mashup|bootleg|flip|rework|refix|vip mix|club mix|extended mix|break intro|dj intro|intro edit|acapella|a capella|live|en vivo|en directo|concierto|acoustic|acustico|unplugged|cover|reaction|sped up|slowed|nightcore|instrumental|letra|lyrics|tutorial|8d audio|reverb|bass boosted|dj set|mixtape|megamix|tribute|parodia|parody|ai cover|pitched|radio edit|edit|version)\b/;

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
  // Check live/acoustic on candidate title (avoids rejecting bands/channels whose name contains "Live")
  if (!LIVE_VERSION_RE.test(rawNormTitle) && LIVE_VERSION_RE.test(candTitle)) return true;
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
  const wantsLive = LIVE_VERSION_RE.test(rawNormTitle);

  const candTitle = normText(cand.candidateTitle);
  const candStrippedTitle = normText(stripTrackTitleNoise(cand.candidateTitle) || cand.candidateTitle);
  const candArtistNorm = normText(`${cand.candidateArtists ?? ''} ${cand.candidateAuthor ?? ''}`);
  const minCandDur =
    target.durationSec > 0 && target.durationSec < 45
      ? Math.max(10, Math.floor(target.durationSec * 0.5))
      : 35;
  if (!candTitle || cand.candidateDurationSec < minCandDur) return -Infinity;

  if (isCandidateVersionDisallowed(rawNormTitle, candTitle, candArtistNorm)) {
    return -Infinity;
  }

  const titleTokens = tokenize(cleanTitle);
  const sigTokens = titleTokens.filter((tok) => tok.length >= 2);
  const checkTokens = sigTokens.length > 0 ? sigTokens : titleTokens;
  const candTitleWords = new Set(tokenize(cand.candidateTitle));
  const cleanTitleCollapsed = cleanTitle.replace(/\s+/g, '');
  const candTitleCollapsed = candTitle.replace(/\s+/g, '');
  const candStrippedCollapsed = candStrippedTitle.replace(/\s+/g, '');

  const matchedTokens = checkTokens.filter(
    (tok) => candTitleWords.has(tok) || candTitle.includes(tok)
  ).length;
  const titleOverlap = checkTokens.length > 0 ? matchedTokens / checkTokens.length : 0;

  const exactTitle =
    candTitle === cleanTitle ||
    candStrippedTitle === cleanTitle ||
    candTitle === rawNormTitle ||
    (cleanTitleCollapsed.length >= 3 &&
      (candTitleCollapsed === cleanTitleCollapsed ||
        candStrippedCollapsed === cleanTitleCollapsed));

  if (!exactTitle && titleOverlap < 0.5 && !(cleanTitleCollapsed.length >= 4 && candTitleCollapsed.includes(cleanTitleCollapsed))) {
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
    // Allow wider tolerance on official YTMusic songs when title & artist match.
    const maxDurDiff =
      cand.isYtMusicSong && exactTitle && artistMatched && !candHasExtraCredits
        ? 180
        : cand.isYtMusicSong && artistMatched
          ? 45
          : 35;
    if (durDiff > maxDurDiff) {
      return -Infinity;
    }
  }

  if (!artistMatched && !(exactTitle && durDiff <= 6)) {
    return -Infinity;
  }

  let score = cand.isYtMusicSong ? 6 : 0;
  if (candTitle === rawNormTitle || candTitle === cleanTitle) score += 10;
  else if (exactTitle) score += 7;
  else if (candTitle.includes(cleanTitle) || cleanTitle.includes(candStrippedTitle)) score += 4;
  score += Math.round(titleOverlap * 4);
  if (wantsRemix) {
    score += REMIX_VERSION_RE.test(candTitle) ? 10 : -10;
  }
  if (wantsLive) {
    score += LIVE_VERSION_RE.test(candTitle) ? 10 : -10;
  }
  if (!LYRICS_VIDEO_RE.test(rawNormTitle) && LYRICS_VIDEO_RE.test(candTitle)) {
    score -= 8;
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
  private static readonly MAX_CONCURRENT_PREFETCHES = 2;
  private static readonly STREAM_HEAD_CHUNK_BYTES = 524_288;
  private static readonly PO_BLOCK_CIRCUIT_MS = 10 * 60_000;
  private static readonly VIDEO_ID_TTL_MS = 24 * 60 * 60_000;
  private static readonly FAILED_VIDEO_ID_TTL_MS = 10 * 60_000;

  private ytPromise: Promise<any> | null = null;
  private ytReady = false;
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
  private preferredYtClient: 'MWEB' | 'YTMUSIC' | null = null;
  private activePrefetches = 0;
  private diskCacheReadyPromise: Promise<void> | null = null;
  private persistVideoIdTimer: ReturnType<typeof setTimeout> | null = null;

  private static isPersistentDiskCacheEnabled(): boolean {
    return (
      typeof process !== 'undefined' &&
      Boolean(process.versions?.node) &&
      !process.env.VITEST
    );
  }

  private static parseDurationTextSec(raw?: string): number {
    if (!raw) return 0;
    const parts = String(raw).trim().split(':').map((p) => Number.parseInt(p, 10));
    if (parts.length === 0 || parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
    if (parts.length === 2) return parts[0]! * 60 + parts[1]!;
    if (parts.length === 3) return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
    return parts[0]!;
  }

  /**
   * Direct YouTube Music song search via `WEB_REMIX` with EU consent cookie (~250-380ms).
   * Avoids both the 1.4MB HTML scrape and the >3.5s EU consent stall on uncookied requests.
   */
  private async searchYtmDirect(
    query: string,
    timeoutMs = 1600,
    parentSignal?: AbortSignal,
    minDurSec = 35
  ): Promise<{
    ok: boolean;
    items: Array<{ id: string; title: string; artists: string; durationSec: number }>;
  }> {
    const cleanQ = query.trim();
    if (!cleanQ) return { ok: false, items: [] };
    const { controller, cleanup } = linkTimeoutAbort(timeoutMs, parentSignal);
    try {
      const fetchImpl = getLargeHeaderFetch();
      const res = await fetchImpl('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Origin: 'https://music.youtube.com',
          Referer: 'https://music.youtube.com/',
          'Accept-Language': 'es-ES,es;q=0.9',
          Cookie: EU_CONSENT_COOKIE,
        },
        body: JSON.stringify({
          query: cleanQ,
          params: 'EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D',
          context: {
            client: {
              clientName: 'WEB_REMIX',
              clientVersion: '1.20250310.01.00',
              hl: 'es',
              gl: 'ES',
            },
          },
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        void res.body?.cancel().catch(() => {});
        return { ok: false, items: [] };
      }
      const json: any = await res.json();
      const items: Array<{ id: string; title: string; artists: string; durationSec: number }> = [];
      const seen = new Set<string>();
      const walk = (node: any, depth = 0): void => {
        if (!node || typeof node !== 'object' || depth > 14 || items.length >= 16) return;
        const r = node.musicResponsiveListItemRenderer;
        if (r && typeof r === 'object') {
          const vid =
            r?.playlistItemData?.videoId ??
            r?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
              ?.playNavigationEndpoint?.watchEndpoint?.videoId ??
            r?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]
              ?.navigationEndpoint?.watchEndpoint?.videoId;
          if (typeof vid === 'string' && YOUTUBE_ID_RE.test(vid) && !seen.has(vid)) {
            const titleRuns =
              r?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [];
            const title = Array.isArray(titleRuns)
              ? titleRuns.map((x: any) => String(x?.text ?? '')).join('').trim()
              : '';
            const col1Runs =
              r?.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [];
            const tokens = Array.isArray(col1Runs)
              ? col1Runs
                  .map((x: any) => String(x?.text ?? '').trim())
                  .filter((t: string) => t && t !== '•' && t !== '·')
              : [];
            let durationSec = 0;
            const artists: string[] = [];
            for (const tok of tokens) {
              if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(tok)) {
                durationSec = AudioStreamResolver.parseDurationTextSec(tok);
              } else if (
                !/^(Canción|Song|Vídeo|Video|Reproducciones|plays|\d+[\.,]?\d*\s*[KMBkmb]?)/i.test(
                  tok
                )
              ) {
                artists.push(tok);
              }
            }
            if (title && durationSec >= minDurSec) {
              seen.add(vid);
              items.push({ id: vid, title, artists: artists.join(', '), durationSec });
            }
          }
          return;
        }
        if (Array.isArray(node)) {
          for (const el of node) walk(el, depth + 1);
        } else {
          for (const val of Object.values(node)) walk(val, depth + 1);
        }
      };
      walk(json);
      return { ok: true, items };
    } catch {
      return { ok: false, items: [] };
    } finally {
      cleanup();
    }
  }

  /**
   * Direct YouTube JSON video search via `WEB` with EU consent cookie (~400-550ms, 3x smaller than HTML).
   */
  private async searchYoutubeWebApi(
    query: string,
    timeoutMs = 1800,
    parentSignal?: AbortSignal,
    minDurSec = 35
  ): Promise<{
    ok: boolean;
    items: Array<{ id: string; title: string; author: string; durationSec: number }>;
  }> {
    const cleanQ = query.trim();
    if (!cleanQ) return { ok: false, items: [] };
    const { controller, cleanup } = linkTimeoutAbort(timeoutMs, parentSignal);
    try {
      const fetchImpl = getLargeHeaderFetch();
      const res = await fetchImpl('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Origin: 'https://www.youtube.com',
          'Accept-Language': 'es-ES,es;q=0.9',
          Cookie: EU_CONSENT_COOKIE,
        },
        body: JSON.stringify({
          query: cleanQ,
          context: {
            client: {
              clientName: 'WEB',
              clientVersion: '2.20250310.01.00',
              hl: 'es',
              gl: 'ES',
            },
          },
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        void res.body?.cancel().catch(() => {});
        return { ok: false, items: [] };
      }
      const data: any = await res.json();
      const sections =
        data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
          ?.contents ?? [];
      const items: Array<{ id: string; title: string; author: string; durationSec: number }> = [];
      const seen = new Set<string>();
      for (const sec of sections) {
        for (const item of sec?.itemSectionRenderer?.contents ?? []) {
          const vr = item?.videoRenderer;
          const id = typeof vr?.videoId === 'string' ? vr.videoId : '';
          if (!id || !YOUTUBE_ID_RE.test(id) || seen.has(id)) continue;
          const title = Array.isArray(vr?.title?.runs)
            ? vr.title.runs.map((x: any) => String(x?.text ?? '')).join('')
            : '';
          const author = Array.isArray(vr?.ownerText?.runs)
            ? vr.ownerText.runs.map((x: any) => String(x?.text ?? '')).join('')
            : '';
          const durationSec = AudioStreamResolver.parseDurationTextSec(vr?.lengthText?.simpleText);
          if (!title || durationSec < minDurSec) continue;
          seen.add(id);
          items.push({ id, title, author, durationSec });
          if (items.length >= 18) break;
        }
        if (items.length >= 18) break;
      }
      return { ok: true, items };
    } catch {
      return { ok: false, items: [] };
    } finally {
      cleanup();
    }
  }

  private async searchYoutubeHtml(
    query: string,
    timeoutMs = 2000,
    parentSignal?: AbortSignal,
    minDurSec = 35
  ): Promise<Array<{ id: string; title: string; author: string; durationSec: number }>> {
    const cleanQ = query.trim();
    if (!cleanQ) return [];
    const { controller, cleanup } = linkTimeoutAbort(timeoutMs, parentSignal);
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
            Cookie: EU_CONSENT_COOKIE,
          },
          signal: controller.signal,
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
          if (!title || durationSec < minDurSec) continue;
          out.push({ id, title, author, durationSec });
        }
      }
      return out;
    } catch {
      return [];
    } finally {
      cleanup();
    }
  }

  public constructor(catalog: DeezerCatalog) {
    this.catalog = catalog;
    if (AudioStreamResolver.isPersistentDiskCacheEnabled()) {
      this.diskCacheReadyPromise = this.loadDiskVideoIdCache().finally(() => {
        this.diskCacheReadyPromise = null;
      });
    }
  }

  private async loadDiskVideoIdCache(): Promise<void> {
    try {
      const [{ tmpdir }, { join }, { readFile }] = await Promise.all([
        import('node:os'),
        import('node:path'),
        import('node:fs/promises'),
      ]);
      const raw = await readFile(join(tmpdir(), 'pmusic-videoid-cache-v1.json'), 'utf8');
      const parsed = JSON.parse(raw) as {
        track?: Array<[string, { videoId?: string; cachedAtMs?: number }]>;
        meta?: Array<[string, { videoId?: string; cachedAtMs?: number }]>;
      };
      const now = Date.now();
      const ingest = (
        rows: Array<[string, { videoId?: string; cachedAtMs?: number }]> | undefined,
        target: Map<string, { videoId: string; cachedAtMs: number }>
      ) => {
        if (!Array.isArray(rows)) return;
        for (const row of rows.slice(-AudioStreamResolver.MAX_VIDEO_ID_CACHE_ENTRIES)) {
          if (!Array.isArray(row) || row.length < 2) continue;
          const [key, val] = row;
          if (
            typeof key === 'string' &&
            key &&
            val &&
            typeof val.videoId === 'string' &&
            YOUTUBE_ID_RE.test(val.videoId) &&
            typeof val.cachedAtMs === 'number' &&
            now - val.cachedAtMs <= AudioStreamResolver.VIDEO_ID_TTL_MS &&
            !target.has(key)
          ) {
            target.set(key, { videoId: val.videoId, cachedAtMs: val.cachedAtMs });
          }
        }
      };
      ingest(parsed?.track, this.videoIdCache);
      ingest(parsed?.meta, this.metaVideoIdCache);
    } catch {
      // ignore missing/corrupt disk cache
    }
  }

  private schedulePersistVideoIdCache(): void {
    if (!AudioStreamResolver.isPersistentDiskCacheEnabled()) return;
    if (this.persistVideoIdTimer) return;
    this.persistVideoIdTimer = setTimeout(() => {
      this.persistVideoIdTimer = null;
      void this.persistDiskVideoIdCache();
    }, 1200);
    (this.persistVideoIdTimer as { unref?: () => void }).unref?.();
  }

  private async persistDiskVideoIdCache(): Promise<void> {
    try {
      const [{ tmpdir }, { join }, { writeFile, rename }] = await Promise.all([
        import('node:os'),
        import('node:path'),
        import('node:fs/promises'),
      ]);
      const now = Date.now();
      const filterLive = (map: Map<string, { videoId: string; cachedAtMs: number }>) =>
        Array.from(map.entries())
          .filter(([, v]) => now - v.cachedAtMs <= AudioStreamResolver.VIDEO_ID_TTL_MS)
          .slice(-AudioStreamResolver.MAX_VIDEO_ID_CACHE_ENTRIES);
      const payload = JSON.stringify({
        track: filterLive(this.videoIdCache),
        meta: filterLive(this.metaVideoIdCache),
      });
      const dest = join(tmpdir(), 'pmusic-videoid-cache-v1.json');
      const tmp = `${dest}.${process.pid}.tmp`;
      await writeFile(tmp, payload, 'utf8');
      await rename(tmp, dest);
    } catch {
      // ignore disk write error
    }
  }

  /**
   * Releases buffered audio head chunks during memory pressure while keeping lightweight videoId cache.
   */
  public trimMemory(): void {
    this.streamHeadCache.clear();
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
          const { done, value } = await readChunkWithTimeout(reader, 2600);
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
   * Fire-and-forget pre-resolution + 512 KB head-chunk caching for near-0ms track startup.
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
    if (this.activePrefetches >= AudioStreamResolver.MAX_CONCURRENT_PREFETCHES) return;
    this.activePrefetches++;
    void this.resolveInternal(trackId, meta)
      .then((res) => {
        if (res) {
          void this.captureHeadChunk(cacheKey, res);
        }
      })
      .catch(() => {})
      .finally(() => {
        this.activePrefetches = Math.max(0, this.activePrefetches - 1);
      });
  }

  private getCachedVideoId(trackId: string, metaKey = ''): string | null {
    if (isRawYoutubeVideoId(trackId)) return trackId;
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
    if (trackId && !isRawYoutubeVideoId(trackId)) {
      putEntry(this.videoIdCache, trackId);
    }
    if (metaKey) {
      putEntry(this.metaVideoIdCache, metaKey);
    }
    this.schedulePersistVideoIdCache();
  }

  private async yt(): Promise<any> {
    // Periodically refresh InnerTube player/cipher during multi-hour listening sessions
    if (this.ytPromise && this.ytCreatedAtMs > 0 && Date.now() - this.ytCreatedAtMs > 45 * 60_000) {
      this.ytPromise = null;
      this.ytReady = false;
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
        let ytCache: unknown = undefined;
        if (
          AudioStreamResolver.isPersistentDiskCacheEnabled() &&
          typeof mod.UniversalCache === 'function'
        ) {
          try {
            const [{ tmpdir }, { join }, { mkdirSync, readdirSync, statSync, unlinkSync }] =
              await Promise.all([import('node:os'), import('node:path'), import('node:fs')]);
            const ytCacheDir = join(tmpdir(), 'pmusic-yt-player-cache');
            mkdirSync(ytCacheDir, { recursive: true });
            try {
              const entries = readdirSync(ytCacheDir)
                .map((name) => {
                  const full = join(ytCacheDir, name);
                  return { full, mtimeMs: statSync(full).mtimeMs };
                })
                .sort((a, b) => b.mtimeMs - a.mtimeMs);
              for (const old of entries.slice(6)) {
                try {
                  unlinkSync(old.full);
                } catch {
                  // ignore
                }
              }
            } catch {
              // ignore prune failure
            }
            ytCache = new mod.UniversalCache(true, ytCacheDir);
          } catch {
            ytCache = undefined;
          }
        }
        const createOpts: Record<string, unknown> = {
          lang: 'es',
          location: 'ES',
          retrieve_player: true,
          fetch: getLargeHeaderFetch(),
        };
        if (ytCache) {
          createOpts.cache = ytCache;
        }
        const createTask = (async () => {
          const ytClient = await Innertube.create(createOpts);
          return ytClient;
        })();
        let initTimer: ReturnType<typeof setTimeout> | null = null;
        const ytClient = await Promise.race([
          createTask,
          new Promise<never>((_, reject) => {
            initTimer = setTimeout(() => reject(new Error('INNERTUBE_INIT_TIMEOUT')), 7000);
            (initTimer as { unref?: () => void }).unref?.();
          }),
        ]).finally(() => {
          if (initTimer) clearTimeout(initTimer);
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
        this.ytReady = true;
        return ytClient;
      })().catch((e) => {
        this.ytPromise = null;
        this.ytReady = false;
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
    respectAdaptiveBreaker = true,
    probeTimeoutMs = 1100,
    parentSignal?: AbortSignal
  ): Promise<{ fmt: T; url: string; preopened?: PreopenedUpstream } | null> {
    if (rankedFormats.length === 0 || parentSignal?.aborted) return null;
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
    let adaptiveFailedCount = 0;
    const controllers = Array.from({ length: n }, () => new AbortController());

    return await new Promise<ProbeHit | null>((resolve) => {
      let finished = false;
      let graceTimer: ReturnType<typeof setTimeout> | null = null;

      const onParentAbort = () => {
        if (!finished) finishWithWinner(-1);
      };
      if (parentSignal) {
        if (parentSignal.aborted) {
          resolve(null);
          return;
        }
        parentSignal.addEventListener('abort', onParentAbort, { once: true });
      }

      const cleanupLosers = (winnerIdx: number) => {
        parentSignal?.removeEventListener('abort', onParentAbort);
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
        if (
          hit &&
          isProg(hit.fmt) &&
          (adaptiveStatuses.some((st) => st === 403) ||
            (adaptiveList.length > 0 && adaptiveFailedCount > 0))
        ) {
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
            if (!url || finished) {
              if (!isProg(fmt) && !finished) adaptiveFailedCount++;
              return;
            }
            const clenMatch = /[?&]clen=(\d+)/.exec(url);
            const expectedMinTotal = clenMatch?.[1] ? Number(clenMatch[1]) || 0 : 0;
            const probe = await this.probeStreamableOpenRange(
              url,
              userAgent,
              Math.max(400, probeTimeoutMs),
              controllers[idx]!.signal,
              retainResponse,
              expectedMinTotal
            );
            if (!isProg(fmt)) {
              adaptiveStatuses[idx] = probe.status;
              if (!probe.ok) adaptiveFailedCount++;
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
            if (!isProg(fmt)) adaptiveFailedCount++;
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
    retainForRange?: string,
    deadlineAtMs?: number,
    parentSignal?: AbortSignal
  ): Promise<Resolved | null> {
    const budget = remainingBudgetMs(deadlineAtMs, 1800);
    if (budget < 300 || parentSignal?.aborted) return null;
    const fetchImpl = getLargeHeaderFetch();
    const retainResponse = retainForRange === 'bytes=0-';
    let sawPlayableOkWithoutStream = false;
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
      const onParent = () => {
        try {
          clientAc.abort();
        } catch {
          // ignore
        }
      };
      if (parentSignal) {
        if (parentSignal.aborted) onParent();
        else parentSignal.addEventListener('abort', onParent, { once: true });
      }
      const timer = setTimeout(() => clientAc.abort(), remainingBudgetMs(deadlineAtMs, 1800));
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

        const rawProgressive = (data?.streamingData?.formats ?? [])
          .map(toDirectFormat)
          .filter((f: any): f is StreamFormatLike & { url: string } => Boolean(f?.has_audio));
        const rawAdaptiveAudio = (data?.streamingData?.adaptiveFormats ?? [])
          .map(toDirectFormat)
          .filter(
            (f: any): f is StreamFormatLike & { url: string } =>
              Boolean(f?.has_audio) && !f?.has_video
          );
        const notShortPreview = (f: StreamFormatLike): boolean => {
          if (!expectedDurationSec || expectedDurationSec < 60) return true;
          const approxSec = Number(f?.approx_duration_ms ?? 0) / 1000;
          return !Number.isFinite(approxSec) || approxSec <= 10 || approxSec >= 35;
        };
        const matchedProg = rawProgressive.filter(formatMatchesDuration);
        const matchedAdapt = rawAdaptiveAudio.filter(formatMatchesDuration);
        const progressive =
          matchedProg.length + matchedAdapt.length > 0
            ? matchedProg
            : rawProgressive.filter(notShortPreview);
        const adaptiveAudio =
          matchedProg.length + matchedAdapt.length > 0
            ? matchedAdapt
            : rawAdaptiveAudio.filter(notShortPreview);
        const rankedFormats = rankStreamFormatsForQuality(progressive, adaptiveAudio, quality);
        const picked = await this.pickFirstStreamableFormat(
          rankedFormats,
          (f) => f.url,
          cfg.userAgent,
          retainResponse,
          false,
          remainingBudgetMs(deadlineAtMs, 900),
          clientAc.signal
        );
        if (!picked) {
          if (statusStr === 'OK') {
            sawPlayableOkWithoutStream = true;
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
        parentSignal?.removeEventListener('abort', onParent);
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
        if (sawPlayableOkWithoutStream) {
          this.directMobileBlockedUntilMs =
            Date.now() + AudioStreamResolver.PO_BLOCK_CIRCUIT_MS;
        }
        return null;
      }
    }

    // Prioritize the most recently successful client and only race the secondary client
    // if the primary fails or exceeds a 180ms stagger window.
    const result = await new Promise<Resolved | null>((resolve) => {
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
    if (!result && sawPlayableOkWithoutStream) {
      this.directMobileBlockedUntilMs =
        Date.now() + AudioStreamResolver.PO_BLOCK_CIRCUIT_MS;
    }
    return result;
  }

  private async decipherVideo(
    yt: any,
    videoId: string,
    expectedDurationSec?: number,
    quality: AudioStreamQuality = 'high',
    skipDirectMobile = false,
    retainForRange?: string,
    deadlineAtMs?: number,
    parentSignal?: AbortSignal
  ): Promise<Resolved | null> {
    if (parentSignal?.aborted || remainingBudgetMs(deadlineAtMs, 1000) < 250) {
      return null;
    }
    if (!skipDirectMobile && Date.now() >= this.directMobileBlockedUntilMs) {
      const directMobile = await this.resolveDirectInnerTubePlayer(
        videoId,
        expectedDurationSec,
        quality,
        retainForRange,
        deadlineAtMs,
        parentSignal
      );
      if (directMobile) return directMobile;
    }
    if (!yt || parentSignal?.aborted || remainingBudgetMs(deadlineAtMs, 1000) < 250) {
      return null;
    }
    const retainResponse = retainForRange === 'bytes=0-';
    const formatMatchesDuration = (f: any): boolean => {
      if (!expectedDurationSec || expectedDurationSec < 45) return true;
      const approxSec = Number(f?.approx_duration_ms ?? 0) / 1000;
      if (!Number.isFinite(approxSec) || approxSec <= 10) return true;
      return Math.abs(approxSec - expectedDurationSec) <= Math.max(35, expectedDurationSec * 0.4);
    };

    let botCheckRejects = 0;
    let triedClients = 0;
    let videoExplicitlyUnavailable = false;

    const tryInnerTubeClient = async (
      client: (typeof AUDIO_CLIENTS)[number]
    ): Promise<Resolved | null> => {
      const infoBudget = remainingBudgetMs(deadlineAtMs, 1800);
      if (parentSignal?.aborted || infoBudget < 250) return null;
      triedClients++;
      try {
        const infoRes = await raceWithTimeout<any>(
          yt.getBasicInfo(videoId, { client }).catch(() => null),
          infoBudget,
          null
        );
        const info = infoRes.value;
        if (!info || parentSignal?.aborted) return null;
        const statusStr = String(info?.playability_status?.status ?? '');
        const reasonStr = String(info?.playability_status?.reason ?? '').toLowerCase();
        if (
          statusStr === 'LOGIN_REQUIRED' &&
          (reasonStr.includes('bot') || reasonStr.includes('inicia sesi') || reasonStr.includes('sign in'))
        ) {
          botCheckRejects++;
          return null;
        }
        if (
          statusStr === 'ERROR' ||
          (statusStr === 'UNPLAYABLE' &&
            (reasonStr.includes('no est') ||
              reasonStr.includes('unavailable') ||
              reasonStr.includes('private') ||
              reasonStr.includes('privado') ||
              reasonStr.includes('removed')))
        ) {
          videoExplicitlyUnavailable = true;
          return null;
        }

        const rawProgressive = (info.streaming_data?.formats ?? []).filter(
          (f: any) => Boolean(f?.has_audio)
        );
        const rawAdaptiveAudio = (info.streaming_data?.adaptive_formats ?? []).filter(
          (f: any) => Boolean(f?.has_audio) && !f?.has_video
        );
        const notShortPreview = (f: any): boolean => {
          if (!expectedDurationSec || expectedDurationSec < 60) return true;
          const approxSec = Number(f?.approx_duration_ms ?? 0) / 1000;
          return !Number.isFinite(approxSec) || approxSec <= 10 || approxSec >= 35;
        };
        const matchedProg = rawProgressive.filter(formatMatchesDuration);
        const matchedAdapt = rawAdaptiveAudio.filter(formatMatchesDuration);
        const progressive =
          matchedProg.length + matchedAdapt.length > 0
            ? matchedProg
            : rawProgressive.filter(notShortPreview);
        const adaptiveAudio =
          matchedProg.length + matchedAdapt.length > 0
            ? matchedAdapt
            : rawAdaptiveAudio.filter(notShortPreview);
        const rankedFormats = rankStreamFormatsForQuality(progressive, adaptiveAudio, quality);
        const probeBudget = remainingBudgetMs(deadlineAtMs, 1100);
        if (probeBudget < 200) return null;
        const picked = await this.pickFirstStreamableFormat(
          rankedFormats,
          async (fmt) => {
            const dec = fmt?.decipher?.(yt.session.player);
            if (!dec || typeof dec === 'string') return dec;
            const out = await raceWithTimeout<string | undefined>(
              Promise.resolve(dec).catch(() => undefined),
              Math.min(900, remainingBudgetMs(deadlineAtMs, 900)),
              undefined
            );
            return out.value;
          },
          undefined,
          retainResponse,
          true,
          probeBudget,
          parentSignal
        );
        if (!picked) return null;

        if (client === 'MWEB' || client === 'YTMUSIC') {
          this.preferredYtClient = client;
        }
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

    // Wave 1: MWEB (110-150ms) and YTMUSIC (175-235ms) — proven 100% streamable on real music tracks.
    // Once a preferred client is learned, launch it first and stagger backup by 110ms to avoid double calls.
    let primaryHit: Resolved | null = null;
    if (this.preferredYtClient === null) {
      primaryHit = await raceInnerTubeWave(['MWEB', 'YTMUSIC']);
    } else {
      const firstClient: 'MWEB' | 'YTMUSIC' = this.preferredYtClient;
      const backupClient: 'MWEB' | 'YTMUSIC' = firstClient === 'MWEB' ? 'YTMUSIC' : 'MWEB';
      primaryHit = await new Promise<Resolved | null>((resolve) => {
        let finished = false;
        let backupStarted = false;
        let pending = 1;
        let staggerTimer: ReturnType<typeof setTimeout> | null = null;

        const finish = (hit: Resolved | null) => {
          if (finished) {
            if (hit?.preopened) {
              discardPreopened(hit.preopened);
              hit.preopened = undefined;
            }
            return;
          }
          finished = true;
          if (staggerTimer) {
            clearTimeout(staggerTimer);
            staggerTimer = null;
          }
          resolve(hit);
        };

        const launchBackup = () => {
          if (finished || backupStarted || videoExplicitlyUnavailable || parentSignal?.aborted) {
            return;
          }
          backupStarted = true;
          pending++;
          void tryInnerTubeClient(backupClient)
            .then((hit) => {
              pending--;
              if (hit) finish(hit);
              else if (pending === 0) finish(null);
            })
            .catch(() => {
              pending--;
              if (pending === 0) finish(null);
            });
        };

        staggerTimer = setTimeout(launchBackup, 110);
        (staggerTimer as { unref?: () => void }).unref?.();

        void tryInnerTubeClient(firstClient)
          .then((hit) => {
            pending--;
            if (hit) {
              finish(hit);
            } else {
              if (staggerTimer) {
                clearTimeout(staggerTimer);
                staggerTimer = null;
              }
              if (videoExplicitlyUnavailable) {
                finish(null);
                return;
              }
              launchBackup();
              if (pending === 0) finish(null);
            }
          })
          .catch(() => {
            pending--;
            if (pending === 0) finish(null);
          });
      });
    }
    if (primaryHit) return primaryHit;
    if (videoExplicitlyUnavailable) return null;

    if (
      botCheckRejects === 0 &&
      !parentSignal?.aborted &&
      remainingBudgetMs(deadlineAtMs, 1000) > 650
    ) {
      const secondaryHit = await raceInnerTubeWave(['ANDROID', 'IOS']);
      if (secondaryHit) return secondaryHit;
    }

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
    const validMetaDur =
      typeof meta?.durationSec === 'number' && Number.isFinite(meta.durationSec) && meta.durationSec > 0
        ? meta.durationSec
        : 0;
    // Fast-path when UI already supplied title + artist metadata (saves a 300-800ms Deezer HTTP call)
    if (meta?.title?.trim() && meta?.artist?.trim()) {
      return {
        title: meta.title.trim(),
        artist: meta.artist.trim(),
        durationSec: validMetaDur,
      };
    }

    if (isDeezerTrackId(trackId)) {
      try {
        const t = await this.catalog.track(trackId);
        return {
          title: t.title,
          artist: t.artists.map((a) => a.name).join(', ') || meta?.artist || '',
          durationSec: t.durationSec || validMetaDur,
        };
      } catch {
        if (meta?.title) {
          return {
            title: meta.title,
            artist: meta.artist ?? '',
            durationSec: validMetaDur,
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
        durationSec: validMetaDur,
      };
    }

    return null;
  }

  private async resolveYoutube(
    trackId: string,
    meta?: AudioStreamMeta,
    retainForRange?: string,
    deadlineAtMs?: number,
    parentSignal?: AbortSignal
  ): Promise<Resolved | null> {
    this.lastFailureReason = null;
    if (parentSignal?.aborted || remainingBudgetMs(deadlineAtMs, 1000) < 250) {
      this.lastFailureReason = 'not_found';
      return null;
    }
    if (this.diskCacheReadyPromise) {
      await this.diskCacheReadyPromise.catch(() => {});
    }
    const quality: AudioStreamQuality = meta?.quality ?? 'high';
    const isDirectYtId = isRawYoutubeVideoId(trackId);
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
      const removedTrack = this.videoIdCache.delete(trackId);
      const removedMeta = metaKey ? this.metaVideoIdCache.delete(metaKey) : false;
      if (removedTrack || removedMeta) {
        this.schedulePersistVideoIdCache();
      }
    }

    const cachedVideoId = isDirectYtId
      ? trackId
      : meta?.fresh
        ? null
        : this.getCachedVideoId(trackId, metaKey);

    // Start yt() in parallel for non-raw catalog IDs so cold restart doesn't wait sequentially behind direct mobile probes
    const earlyYtPromise = !isDirectYtId ? this.yt().catch(() => null) : null;

    // Bypass Innertube cold-start & YouTube search when we already have a videoId and direct mobile is unblocked
    let triedDirectMobileForYtId = false;
    if (cachedVideoId && Date.now() >= this.directMobileBlockedUntilMs) {
      if (isDirectYtId) triedDirectMobileForYtId = true;
      const directFast = await this.resolveDirectInnerTubePlayer(
        cachedVideoId,
        meta?.durationSec,
        quality,
        retainForRange,
        deadlineAtMs,
        parentSignal
      );
      if (directFast) return directFast;
    }

    // Build early search queries when title + artist are already supplied so search runs IN PARALLEL with yt() init!
    const buildSearchPlan = (titleStr: string, artistStr: string, durationSec: number) => {
      const strippedTitle = stripTrackTitleNoise(titleStr) || titleStr.trim();
      const artistParts = artistStr
        .split(/,|&|\bfeat\.?\b|\bft\.?\b/i)
        .map((s) => s.trim())
        .filter(Boolean);
      const primaryArtist = artistParts[0] || artistStr.trim();
      const allArtistsSpace = artistParts.slice(0, 3).join(' ').trim();
      const focusedQuery = `${primaryArtist} ${strippedTitle}`.trim();
      const multiArtistQuery =
        allArtistsSpace && allArtistsSpace !== primaryArtist
          ? `${allArtistsSpace} ${strippedTitle}`.trim()
          : '';
      const rawNormTitle = normText(titleStr);
      const wantsSpecial = BAD_VERSION_RE.test(rawNormTitle);
      const minDur = durationSec > 0 && durationSec < 45 ? Math.max(10, Math.floor(durationSec * 0.5)) : 35;
      const ytmPrimaryQuery =
        meta?.fresh && multiArtistQuery
          ? multiArtistQuery
          : wantsSpecial && titleStr.trim() !== strippedTitle
            ? `${primaryArtist} ${titleStr.trim()}`.trim()
            : focusedQuery;
      const webPrimaryQuery = wantsSpecial
        ? `${primaryArtist} ${titleStr.trim()}`.trim()
        : primaryArtist
          ? `${primaryArtist} ${strippedTitle} audio`
          : strippedTitle;
      return {
        strippedTitle,
        primaryArtist,
        focusedQuery,
        multiArtistQuery,
        rawNormTitle,
        wantsSpecial,
        minDur,
        ytmPrimaryQuery,
        webPrimaryQuery,
      };
    };

    const earlyPlan =
      !isDirectYtId && !cachedVideoId && meta?.title?.trim() && meta?.artist?.trim()
        ? buildSearchPlan(meta.title.trim(), meta.artist.trim(), meta.durationSec ?? 200)
        : null;

    const webParallelAc = new AbortController();
    const onParentAbortWeb = () => {
      try {
        webParallelAc.abort();
      } catch {
        // ignore
      }
    };
    if (parentSignal) {
      if (parentSignal.aborted) onParentAbortWeb();
      else parentSignal.addEventListener('abort', onParentAbortWeb, { once: true });
    }

    const earlyYtmPromise = earlyPlan
      ? this.searchYtmDirect(
          earlyPlan.ytmPrimaryQuery,
          remainingBudgetMs(deadlineAtMs, 1700),
          parentSignal,
          earlyPlan.minDur
        )
      : null;

    let earlyWebTimer: ReturnType<typeof setTimeout> | null = null;
    const earlyWebPromise: Promise<{
      ok: boolean;
      items: Array<{ id: string; title: string; author: string; durationSec: number }>;
    }> | null = earlyPlan
      ? earlyPlan.wantsSpecial || Boolean(meta?.fresh)
        ? this.searchYoutubeWebApi(
            earlyPlan.webPrimaryQuery,
            remainingBudgetMs(deadlineAtMs, 1800),
            webParallelAc.signal,
            earlyPlan.minDur
          )
        : new Promise((resolve) => {
            earlyWebTimer = setTimeout(() => {
              earlyWebTimer = null;
              if (webParallelAc.signal.aborted) {
                resolve({ ok: false, items: [] });
                return;
              }
              void this.searchYoutubeWebApi(
                earlyPlan.webPrimaryQuery,
                remainingBudgetMs(deadlineAtMs, 1700),
                webParallelAc.signal,
                earlyPlan.minDur
              ).then(resolve, () => resolve({ ok: false, items: [] }));
            }, 140);
            (earlyWebTimer as { unref?: () => void }).unref?.();
            webParallelAc.signal.addEventListener(
              'abort',
              () => {
                if (earlyWebTimer) {
                  clearTimeout(earlyWebTimer);
                  earlyWebTimer = null;
                  resolve({ ok: false, items: [] });
                }
              },
              { once: true }
            );
          })
      : null;

    const cancelEarlyWeb = () => {
      if (earlyWebTimer) {
        clearTimeout(earlyWebTimer);
        earlyWebTimer = null;
      }
      try {
        webParallelAc.abort();
      } catch {
        // ignore
      }
    };

    try {
      const [yt, info] = await Promise.all([
        earlyYtPromise ?? this.yt().catch(() => null),
        isDirectYtId
          ? Promise.resolve(null)
          : raceWithTimeout(
              this.lookupTrackInfo(trackId, meta).catch(() => null),
              remainingBudgetMs(deadlineAtMs, 1500),
              null
            ).then((r) => r.value),
      ]);

      if (parentSignal?.aborted) {
        this.lastFailureReason = 'not_found';
        return null;
      }

      if (!metaKey && info) {
        metaKey = this.buildTrackMetaCacheKey(info.artist, info.title);
      }

      if (cachedVideoId) {
        cancelEarlyWeb();
        const deciphered = await this.decipherVideo(
          yt,
          cachedVideoId,
          meta?.durationSec ?? info?.durationSec,
          quality,
          isDirectYtId ? triedDirectMobileForYtId : true,
          retainForRange,
          deadlineAtMs,
          parentSignal
        );
        if (deciphered) return deciphered;
        if (this.lastFailureReason === 'bot_check') return null;
        if (!isDirectYtId) {
          // Cached videoId went stale/unavailable; purge, blacklist and re-search cleanly
          this.markVideoIdFailed(trackId, cachedVideoId);
          if (metaKey) this.markVideoIdFailed(metaKey, cachedVideoId);
          this.videoIdCache.delete(trackId);
          if (metaKey) this.metaVideoIdCache.delete(metaKey);
          this.schedulePersistVideoIdCache();
        }
      }

      if (!yt || isDirectYtId || !info) {
        cancelEarlyWeb();
        this.lastFailureReason = 'not_found';
        return null;
      }

      const metaCachedVid = !meta?.fresh ? this.getCachedVideoId(trackId, metaKey) : null;
      if (metaCachedVid && metaCachedVid !== cachedVideoId) {
        cancelEarlyWeb();
        const hitFromMeta = await this.decipherVideo(
          yt,
          metaCachedVid,
          info.durationSec,
          quality,
          false,
          retainForRange,
          deadlineAtMs,
          parentSignal
        );
        if (hitFromMeta) {
          this.setCachedVideoId(trackId, metaCachedVid, metaKey);
          return hitFromMeta;
        }
        if (this.lastFailureReason === 'bot_check') return null;
        this.markVideoIdFailed(trackId, metaCachedVid);
        if (metaKey) this.markVideoIdFailed(metaKey, metaCachedVid);
        this.metaVideoIdCache.delete(metaKey);
        this.schedulePersistVideoIdCache();
      }

      const plan = buildSearchPlan(info.title, info.artist, info.durationSec);
      const {
        strippedTitle,
        primaryArtist,
        focusedQuery,
        multiArtistQuery,
        rawNormTitle: rawNormInfoTitle,
        wantsSpecial,
        minDur,
        ytmPrimaryQuery,
        webPrimaryQuery,
      } = plan;
      const skipIds = this.getFailedVideoIds(trackId, metaKey);
      const maxRelaxDelta =
        info.durationSec >= 45 ? Math.max(35, Math.round(info.durationSec * 0.3)) : 120;
      const isRelaxDurationOk = (dur: number): boolean =>
        info.durationSec >= 45
          ? Math.abs(dur - info.durationSec) <= maxRelaxDelta
          : dur >= minDur && dur <= 600;

      const artistTokens = tokenize(primaryArtist).filter((t) => t.length >= 2);
      const relaxedYtm: Array<{ id: string; score: number }> = [];
      const relaxedYt: Array<{ id: string; score: number }> = [];
      const triedVideoIds = new Set<string>();

      const tryCandidates = async (
        list: Array<{ id: string; score: number }>,
        maxAttempts: number
      ): Promise<Resolved | null> => {
        list.sort((a, b) => b.score - a.score);
        let attempts = 0;
        for (const c of list) {
          if (parentSignal?.aborted || remainingBudgetMs(deadlineAtMs, 1000) < 300) break;
          if (triedVideoIds.has(c.id) || skipIds.has(c.id)) continue;
          triedVideoIds.add(c.id);
          attempts++;
          const resolved = await this.decipherVideo(
            yt,
            c.id,
            info.durationSec,
            quality,
            false,
            retainForRange,
            deadlineAtMs,
            parentSignal
          );
          if (resolved) {
            this.setCachedVideoId(trackId, c.id, metaKey);
            return resolved;
          }
          if (this.lastFailureReason === 'bot_check') return null;
          if (attempts >= maxAttempts) break;
        }
        return null;
      };

      const scoreAndCollectYtm = (
        items: Array<{ id: string; title: string; artists: string; durationSec: number }>
      ): Array<{ id: string; score: number; title: string }> => {
        const strict: Array<{ id: string; score: number; title: string }> = [];
        for (const item of items) {
          if (skipIds.has(item.id)) continue;
          const sc = scoreAudioCandidate(info, {
            candidateTitle: item.title,
            candidateArtists: item.artists,
            candidateDurationSec: item.durationSec,
            isYtMusicSong: true,
          });
          if (sc >= 6) {
            strict.push({ id: item.id, score: sc, title: item.title });
          } else if (isRelaxDurationOk(item.durationSec)) {
            const normCand = normText(item.title);
            const normArt = normText(item.artists);
            const normCombined = normText(`${item.title} ${item.artists}`);
            const normTok = tokenize(strippedTitle).filter((t) => t.length >= 3);
            const artistOk =
              artistTokens.length === 0 || artistTokens.some((a) => normCombined.includes(a));
            if (
              normTok.some((t) => normCand.includes(t)) &&
              artistOk &&
              !isCandidateVersionDisallowed(rawNormInfoTitle, normCand, normArt)
            ) {
              relaxedYtm.push({ id: item.id, score: Number.isFinite(sc) ? sc : 0 });
            }
          }
        }
        strict.sort((a, b) => b.score - a.score);
        return strict;
      };

      const scoreAndCollectWeb = (
        items: Array<{ id: string; title: string; author: string; durationSec: number }>
      ): Array<{ id: string; score: number }> => {
        const strict: Array<{ id: string; score: number }> = [];
        for (const v of items) {
          if (skipIds.has(v.id)) continue;
          const sc = scoreAudioCandidate(info, {
            candidateTitle: v.title,
            candidateAuthor: v.author,
            candidateDurationSec: v.durationSec,
            isYtMusicSong: false,
          });
          if (sc >= 6) {
            strict.push({ id: v.id, score: sc });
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
        strict.sort((a, b) => b.score - a.score);
        return strict;
      };

      // 0) Ultra-fast Direct YouTube Music Song API with EU Consent Cookie (~250-380ms)
      const ytmDirectRes = earlyYtmPromise
        ? await earlyYtmPromise
        : await this.searchYtmDirect(
            ytmPrimaryQuery,
            remainingBudgetMs(deadlineAtMs, 1700),
            parentSignal,
            minDur
          );
      const ytmStrict = scoreAndCollectYtm(ytmDirectRes.items);

      const topYtm = ytmStrict[0];
      const topYtmMatchesSpecial =
        !wantsSpecial ||
        !topYtm ||
        (REMIX_VERSION_RE.test(rawNormInfoTitle) && REMIX_VERSION_RE.test(normText(topYtm.title))) ||
        (LIVE_VERSION_RE.test(rawNormInfoTitle) && LIVE_VERSION_RE.test(normText(topYtm.title)));

      if (topYtm && topYtm.score >= 16 && topYtmMatchesSpecial) {
        cancelEarlyWeb();
        const fastHit = await tryCandidates(ytmStrict, 2);
        if (fastHit) return fastHit;
        if (this.lastFailureReason === 'bot_check') return null;
      }

      // 1) Direct YouTube WEB JSON API (~400-550ms, already in-flight if earlyPlan ran!)
      const webRes =
        earlyWebPromise && !webParallelAc.signal.aborted
          ? await earlyWebPromise
          : remainingBudgetMs(deadlineAtMs, 1500) >= 450
            ? await this.searchYoutubeWebApi(
                webPrimaryQuery,
                remainingBudgetMs(deadlineAtMs, 1600),
                parentSignal,
                minDur
              )
            : { ok: false, items: [] };
      const webStrict = scoreAndCollectWeb(webRes.items);
      const directApiWorked = ytmDirectRes.ok || webRes.ok;

      const mergedDirect = [...ytmStrict, ...webStrict];
      if (mergedDirect.length > 0) {
        const directHit = await tryCandidates(mergedDirect, 3);
        if (directHit) return directHit;
        if (this.lastFailureReason === 'bot_check') return null;
      }

      // 2) Secondary direct query for multi-artist / noisy titles if still unresolved and budget allows
      if (
        directApiWorked &&
        relaxedYtm.length === 0 &&
        relaxedYt.length === 0 &&
        remainingBudgetMs(deadlineAtMs, 1200) > 700
      ) {
        const altQuery =
          multiArtistQuery && multiArtistQuery !== ytmPrimaryQuery
            ? multiArtistQuery
            : focusedQuery !== ytmPrimaryQuery
              ? focusedQuery
              : '';
        if (altQuery) {
          const altRes = await this.searchYtmDirect(
            altQuery,
            remainingBudgetMs(deadlineAtMs, 1100),
            parentSignal,
            minDur
          );
          const altStrict = scoreAndCollectYtm(altRes.items);
          if (altStrict.length > 0) {
            const altHit = await tryCandidates(altStrict, 2);
            if (altHit) return altHit;
            if (this.lastFailureReason === 'bot_check') return null;
          }
        }
      }

      // 3) Legacy fallbacks (HTML scrape + youtubei.js search) ONLY when direct JSON APIs failed/errored!
      // When direct JSON APIs returned 200 OK with zero matching tracks, skip redundant YouTube re-queries so bogus tracks fail fast (<1.5s).
      if (!directApiWorked && !parentSignal?.aborted && remainingBudgetMs(deadlineAtMs, 1200) > 600) {
        const htmlHits = await this.searchYoutubeHtml(
          webPrimaryQuery,
          remainingBudgetMs(deadlineAtMs, 1500),
          parentSignal,
          minDur
        );
        const htmlStrict = scoreAndCollectWeb(htmlHits);
        if (htmlStrict.length > 0) {
          const htmlHit = await tryCandidates(htmlStrict, 2);
          if (htmlHit) return htmlHit;
          if (this.lastFailureReason === 'bot_check') return null;
        }

        if (Date.now() >= this.ytSearchBlockedUntilMs && remainingBudgetMs(deadlineAtMs, 1200) > 600) {
          try {
            const ytmResWrap = await raceWithTimeout<any>(
              yt.music.search(focusedQuery, { type: 'song' }).catch(() => null),
              remainingBudgetMs(deadlineAtMs, 1400),
              null
            );
            if (ytmResWrap.timedOut) {
              this.ytSearchBlockedUntilMs = Date.now() + 5 * 60_000;
            } else if (ytmResWrap.value) {
              const musicItems: Array<{ id: string; title: string; artists: string; durationSec: number }> = [];
              for (const sec of ytmResWrap.value?.contents ?? []) {
                for (const item of sec?.contents ?? []) {
                  const id = item?.id ?? item?.video_id;
                  const dur = Number(item?.duration?.seconds ?? 0);
                  if (typeof id !== 'string' || !YOUTUBE_ID_RE.test(id) || dur < minDur || skipIds.has(id)) {
                    continue;
                  }
                  const artistArr = Array.isArray(item?.artists) ? item.artists : [];
                  const itemArtists = artistArr
                    .map((a: any) => a?.name ?? '')
                    .filter(Boolean)
                    .join(', ');
                  musicItems.push({
                    id,
                    title: String(item?.title ?? item?.name ?? ''),
                    artists: itemArtists,
                    durationSec: dur,
                  });
                }
              }
              const musicStrict = scoreAndCollectYtm(musicItems);
              if (musicStrict.length > 0) {
                const mHit = await tryCandidates(musicStrict, 3);
                if (mHit) return mHit;
                if (this.lastFailureReason === 'bot_check') return null;
              }
            }
          } catch {
            // fall through to yt.search
          }
        }

        if (Date.now() >= this.ytSearchBlockedUntilMs && remainingBudgetMs(deadlineAtMs, 1200) > 600) {
          const ytSearchWrap = await raceWithTimeout<any>(
            yt.search(webPrimaryQuery, { type: 'video' }).catch(() => null),
            remainingBudgetMs(deadlineAtMs, 1400),
            null
          );
          if (ytSearchWrap.timedOut) {
            this.ytSearchBlockedUntilMs = Date.now() + 5 * 60_000;
          } else if (ytSearchWrap.value?.videos) {
            const vidItems: Array<{ id: string; title: string; author: string; durationSec: number }> = [];
            for (const v of ytSearchWrap.value.videos) {
              const vid = String(v?.id ?? '');
              const dur = Number(v?.duration?.seconds ?? 0);
              if (!vid || dur < minDur || skipIds.has(vid)) continue;
              vidItems.push({
                id: vid,
                title: String(v.title?.text ?? ''),
                author: String(v.author?.name ?? ''),
                durationSec: dur,
              });
            }
            const vStrict = scoreAndCollectWeb(vidItems);
            if (vStrict.length > 0) {
              const vHit = await tryCandidates(vStrict, 2);
              if (vHit) return vHit;
              if (this.lastFailureReason === 'bot_check') return null;
            }
          }
        }
      }

      // 4) Underground / obscure rescue pass (title token + artist + duration matched)
      const allRelaxed = [...relaxedYtm, ...relaxedYt];
      if (allRelaxed.length > 0 && remainingBudgetMs(deadlineAtMs, 1000) > 350) {
        const rescueHit = await tryCandidates(allRelaxed, 2);
        if (rescueHit) return rescueHit;
      }

      this.lastFailureReason = 'not_found';
      return null;
    } finally {
      cancelEarlyWeb();
      parentSignal?.removeEventListener('abort', onParentAbortWeb);
    }
  }

  private async resolveAudius(
    info: {
      title: string;
      artist: string;
      durationSec: number;
    },
    deadlineAtMs?: number,
    parentSignal?: AbortSignal
  ): Promise<Resolved | null> {
    if (parentSignal?.aborted || remainingBudgetMs(deadlineAtMs, 1400) < 400) {
      return null;
    }
    const strippedTitle = stripTrackTitleNoise(info.title) || info.title.trim();
    const primaryArtist =
      info.artist.split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0]?.trim() || info.artist.trim();
    const focusedQuery = `${primaryArtist} ${strippedTitle}`.trim();
    const queries = Array.from(new Set([focusedQuery, strippedTitle].filter(Boolean)));
    const rawNormTitle = normText(info.title);
    const minDur =
      info.durationSec > 0 && info.durationSec < 45
        ? Math.max(10, Math.floor(info.durationSec * 0.5))
        : 35;

    const strictMatches: Array<{ id: string; score: number }> = [];

    for (const q of queries) {
      const qBudget = remainingBudgetMs(deadlineAtMs, 1300);
      if (parentSignal?.aborted || qBudget < 350) break;
      const { controller, cleanup } = linkTimeoutAbort(qBudget, parentSignal);
      try {
        const res = await fetch(
          `https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(q)}&app_name=pMusic`,
          {
            headers: { Accept: 'application/json' },
            signal: controller.signal,
          }
        );
        if (!res.ok) continue;
        const json = (await res.json()) as { data?: Array<Record<string, any>> };
        const items = Array.isArray(json?.data) ? json.data : [];

        for (const item of items.slice(0, 12)) {
          const id = String(item?.id ?? '').trim();
          const dur = Number(item?.duration ?? 0);
          if (!id || item?.is_streamable === false || dur < minDur) continue;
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
      } finally {
        cleanup();
      }
    }

    const ordered = strictMatches.sort((a, b) => b.score - a.score);

    const seen = new Set<string>();
    for (const cand of ordered) {
      const probeBudget = remainingBudgetMs(deadlineAtMs, 1000);
      if (parentSignal?.aborted || probeBudget < 300) break;
      if (seen.has(cand.id)) continue;
      seen.add(cand.id);
      const streamUrl = `https://api.audius.co/v1/tracks/${encodeURIComponent(cand.id)}/stream?app_name=pMusic`;
      if (await this.isStreamableOpenRange(streamUrl, undefined, probeBudget)) {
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
      if (seen.size >= 2) break;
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
        const budgetMs = this.ytReady
          ? RESOLVE_HARD_DEADLINE_MS
          : RESOLVE_COLD_START_DEADLINE_MS;
        const deadlineAtMs = Date.now() + budgetMs;
        const resolveAc = new AbortController();
        let hardTimedOut = false;

        const work = (async (): Promise<Resolved | null> => {
          let r: Resolved | null = null;
          if (Date.now() >= this.botCheckCooldownUntilMs) {
            try {
              r = await this.resolveYoutube(
                trackId,
                meta,
                retainForRange,
                deadlineAtMs,
                resolveAc.signal
              );
            } catch {
              r = null;
            }
          } else {
            this.lastFailureReason = 'bot_check';
          }
          if (!r && !resolveAc.signal.aborted && remainingBudgetMs(deadlineAtMs, 1400) >= 450) {
            const info = await raceWithTimeout(
              this.lookupTrackInfo(trackId, meta).catch(() => null),
              remainingBudgetMs(deadlineAtMs, 700),
              null
            ).then((res) => res.value);
            if (info && !resolveAc.signal.aborted) {
              const audius = await this.resolveAudius(info, deadlineAtMs, resolveAc.signal);
              if (audius) {
                r = audius;
                this.lastFailureReason = null;
              }
            }
          }
          if (hardTimedOut) {
            if (r?.preopened) {
              discardPreopened(r.preopened);
              r.preopened = undefined;
            }
            return null;
          }
          return r;
        })();

        const outcome = await raceWithTimeout<Resolved | null>(
          work,
          budgetMs + 100,
          null
        );
        if (outcome.timedOut) {
          hardTimedOut = true;
          try {
            resolveAc.abort();
          } catch {
            // ignore
          }
          if (!this.lastFailureReason) {
            this.lastFailureReason = 'not_found';
          }
          return null;
        }

        const r = outcome.value;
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
    if (isDeezerTrackId(trackId) || isRawYoutubeVideoId(trackId)) return true;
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
    const activeUpstreamRef: { current: AbortController | null } = { current: null };
    const fetchUpstreamWithTimeout = async (
      url: string,
      headers: Record<string, string>
    ): Promise<Response | null> => {
      const reqAc = new AbortController();
      activeUpstreamRef.current = reqAc;
      const onOuterAbort = () => {
        try {
          reqAc.abort();
        } catch {
          // ignore
        }
      };
      if (ac.signal.aborted) {
        onOuterAbort();
        return null;
      }
      ac.signal.addEventListener('abort', onOuterAbort, { once: true });
      const connectTimer = setTimeout(() => {
        try {
          reqAc.abort(new DOMException('Upstream connect timeout', 'TimeoutError'));
        } catch {
          // ignore
        }
      }, UPSTREAM_CONNECT_TIMEOUT_MS);
      (connectTimer as { unref?: () => void }).unref?.();
      try {
        const resp = await fetchImpl(url, {
          headers,
          signal: reqAc.signal,
        });
        clearTimeout(connectTimer);
        return resp;
      } catch {
        clearTimeout(connectTimer);
        ac.signal.removeEventListener('abort', onOuterAbort);
        return null;
      }
    };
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
        activeUpstreamRef.current = controller;
        return response;
      }
      if (item.preopened) {
        discardPreopened(item.preopened);
        item.preopened = undefined;
      }
      preopenedController = null;
      return fetchUpstreamWithTimeout(item.url, buildUpstreamHeaders(item));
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
            let tailUpstream = await fetchUpstreamWithTimeout(resolved!.url, {
              Range: curRange,
              ...(resolved!.userAgent ? { 'User-Agent': resolved!.userAgent } : {}),
            });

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
                tailUpstream = await fetchUpstreamWithTimeout(resolved.url, {
                  Range: curRange,
                  ...(resolved.userAgent ? { 'User-Agent': resolved.userAgent } : {}),
                });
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
                const { done, value } = await readChunkWithTimeout(
                  tailReader,
                  UPSTREAM_READ_STALL_TIMEOUT_MS
                );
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
              void tailReader.cancel().catch(() => {});
              try {
                activeUpstreamRef.current?.abort();
              } catch {
                // ignore
              }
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
            const { done, value } = await readChunkWithTimeout(
              reader,
              UPSTREAM_READ_STALL_TIMEOUT_MS
            );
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
          void reader.cancel().catch(() => {});
          try {
            activeUpstreamRef.current?.abort();
          } catch {
            // ignore
          }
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
        let nextUp = await fetchUpstreamWithTimeout(resolved.url, {
          Range: resumeRange,
          ...(resolved.userAgent ? { 'User-Agent': resolved.userAgent } : {}),
        });
        if (
          !clientClosed &&
          (!nextUp || (!nextUp.ok && nextUp.status !== 206) || (nextUp.status === 200 && cursor > 0))
        ) {
          void nextUp?.body?.cancel().catch(() => {});
          this.cache.delete(cacheKey);
          const refreshed = await this.resolveInternal(trackId, meta);
          if (refreshed && !clientClosed) {
            resolved = refreshed;
            nextUp = await fetchUpstreamWithTimeout(resolved.url, {
              Range: resumeRange,
              ...(resolved.userAgent ? { 'User-Agent': resolved.userAgent } : {}),
            });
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
