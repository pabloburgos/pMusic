import { normalizeSearchText, stripTrackTitleNoise, type AudioPlaybackQualityInfo, type Track } from '@pmusic/core';

export const DEFAULT_GDRIVE_FLAC_FOLDER_ID = '18FibvKrLNt74tkjmS_1gVEsQucdgsah6';

export interface FlacStreamInfoMeta {
  codec: 'FLAC';
  sampleRateHz: number;
  channels: number;
  bitDepth: number;
  totalSamples: number;
  durationSec: number;
  bitrateKbps?: number;
  tier: 'hires' | 'lossless';
}

export interface DriveFlacEntry {
  fileId: string;
  fileName: string;
  sizeBytes: number;
  artist: string;
  title: string;
  normalizedTitle: string;
  normalizedArtist: string;
  normalizedKey: string;
  modifiedTime?: string;
  audioMeta?: FlacStreamInfoMeta;
}

export interface DriveFlacAuth {
  accessToken?: string;
  apiKey?: string;
}

const FOLDER_MIME = 'application/vnd.google-apps.folder';

export function extractGoogleDriveFolderId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const folderMatch = /\/folders\/([A-Za-z0-9_-]{10,80})/.exec(trimmed);
  if (folderMatch?.[1]) return folderMatch[1];
  const idParamMatch = /[?&]id=([A-Za-z0-9_-]{10,80})/.exec(trimmed);
  if (idParamMatch?.[1]) return idParamMatch[1];
  if (/^[A-Za-z0-9_-]{15,80}$/.test(trimmed)) return trimmed;
  return null;
}

function stripFeaturingSuffix(text: string): string {
  return text
    .replace(/\s*[\(\[]\s*(?:feat\.?|ft\.?|featuring|with|con)\s+[^\)\]]+[\)\]]/gi, '')
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/gi, '')
    .trim();
}

export function parseFlacFilename(
  fileName: string,
  parentFolderName?: string
): { artist: string; title: string } {
  let base = fileName.replace(/\.(?:flac|wav|alac|m4a|aiff?)$/i, '').trim();
  // Remove leading disc/track numbers like "01 - " or "01. "
  base = base.replace(/^(?:\d{1,2}\s*-\s*\d{1,2}|\d{1,3})\s*[.\-_]\s+/, '').trim();
  const dashIdx = base.indexOf(' - ');
  if (dashIdx > 0) {
    const artist = base.slice(0, dashIdx).trim();
    const title = base.slice(dashIdx + 3).trim();
    if (artist && title) {
      return { artist, title };
    }
  }
  const enDashIdx = base.indexOf(' – ');
  if (enDashIdx > 0) {
    const artist = base.slice(0, enDashIdx).trim();
    const title = base.slice(enDashIdx + 3).trim();
    if (artist && title) {
      return { artist, title };
    }
  }
  return {
    artist: parentFolderName?.trim() || '',
    title: base,
  };
}

/**
 * Parses the 42-byte FLAC header + STREAMINFO metadata block cleanly from the first 64 bytes:
 * - Bytes 0..3: 'fLaC' magic (0x66 0x4C 0x61 0x43)
 * - Byte  4: metadata block header (bits 0..6 = block type 0 for STREAMINFO)
 * - Bytes 8..41 (34 bytes STREAMINFO):
 *   - Bytes 18..25 (offsets +10..+17 inside STREAMINFO):
 *     - 20 bits sampleRateHz
 *     - 3  bits channels - 1
 *     - 5  bits bitsPerSample - 1
 *     - 36 bits totalSamples
 */
export function parseFlacStreamInfoHeader(
  bytes: Uint8Array,
  fileSizeBytes?: number
): FlacStreamInfoMeta | null {
  if (!bytes || bytes.length < 26) return null;
  if (
    bytes[0] !== 0x66 || // f
    bytes[1] !== 0x4c || // L
    bytes[2] !== 0x61 || // a
    bytes[3] !== 0x43    // C
  ) {
    return null;
  }
  const blockType = bytes[4]! & 0x7f;
  if (blockType !== 0) return null;

  const offset = 8 + 10; // 4 magic + 4 block header + 10 bytes min/max block/frame sizes
  if (bytes.length < offset + 8) return null;

  const b0 = bytes[offset]!;
  const b1 = bytes[offset + 1]!;
  const b2 = bytes[offset + 2]!;
  const b3 = bytes[offset + 3]!;
  const b4 = bytes[offset + 4]!;
  const b5 = bytes[offset + 5]!;
  const b6 = bytes[offset + 6]!;
  const b7 = bytes[offset + 7]!;

  const sampleRateHz = (b0 << 12) | (b1 << 4) | (b2 >>> 4);
  const channels = ((b2 >>> 1) & 0x07) + 1;
  const bitDepth = (((b2 & 0x01) << 4) | (b3 >>> 4)) + 1;
  const totalSamples =
    (b3 & 0x0f) * 4_294_967_296 +
    ((b4 << 24) >>> 0) +
    (b5 << 16) +
    (b6 << 8) +
    b7;

  if (sampleRateHz <= 0 || bitDepth <= 0) return null;

  const durationSec = totalSamples > 0 ? Math.round(totalSamples / sampleRateHz) : 0;
  const bitrateKbps =
    fileSizeBytes && fileSizeBytes > 0 && durationSec > 0
      ? Math.round((fileSizeBytes * 8) / (durationSec * 1000))
      : undefined;
  const tier: 'hires' | 'lossless' =
    bitDepth > 16 || sampleRateHz > 48_000 ? 'hires' : 'lossless';

  return {
    codec: 'FLAC',
    sampleRateHz,
    channels,
    bitDepth,
    totalSamples,
    durationSec,
    bitrateKbps,
    tier,
  };
}

export function buildFlacEntry(
  raw: {
    id: string;
    name: string;
    size?: string | number;
    modifiedTime?: string;
    mimeType?: string;
  },
  parentFolderName?: string
): DriveFlacEntry {
  const parsed = parseFlacFilename(raw.name, parentFolderName);
  const cleanTitle = stripFeaturingSuffix(stripTrackTitleNoise(parsed.title));
  const normalizedTitle = normalizeSearchText(cleanTitle || parsed.title);
  const normalizedArtist = normalizeSearchText(parsed.artist);
  return {
    fileId: raw.id,
    fileName: raw.name,
    sizeBytes: Number(raw.size ?? 0) || 0,
    artist: parsed.artist,
    title: parsed.title,
    normalizedTitle,
    normalizedArtist,
    normalizedKey: `${normalizedArtist}::${normalizedTitle}`,
    modifiedTime: raw.modifiedTime,
  };
}

function buildDriveRequestHeadersAndUrl(
  baseUrl: string,
  auth: DriveFlacAuth
): { url: string; headers: Record<string, string> } {
  const headers: Record<string, string> = {};
  let finalUrl = baseUrl;
  if (auth.accessToken?.trim()) {
    headers.Authorization = `Bearer ${auth.accessToken.trim()}`;
  } else if (auth.apiKey?.trim()) {
    const sep = finalUrl.includes('?') ? '&' : '?';
    finalUrl = `${finalUrl}${sep}key=${encodeURIComponent(auth.apiKey.trim())}`;
  }
  return { url: finalUrl, headers };
}

export async function listGoogleDriveFlacFiles(
  folderId: string,
  auth: DriveFlacAuth,
  fetchFn: typeof fetch = globalThis.fetch.bind(globalThis)
): Promise<DriveFlacEntry[]> {
  if (!auth.accessToken?.trim() && !auth.apiKey?.trim()) {
    throw new Error('GDRIVE_AUTH_MISSING');
  }
  const entries: DriveFlacEntry[] = [];
  const visitedFolders = new Set<string>();
  const queue: Array<{ id: string; name?: string; depth: number }> = [
    { id: folderId, depth: 0 },
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (visitedFolders.has(cur.id)) continue;
    visitedFolders.add(cur.id);

    let pageToken: string | undefined;
    do {
      const q = `'${cur.id.replace(/'/g, "\\'")}' in parents and trashed = false`;
      const base =
        `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}` +
        `&fields=${encodeURIComponent('nextPageToken,files(id,name,mimeType,size,modifiedTime)')}` +
        `&pageSize=1000&includeItemsFromAllDrives=true&supportsAllDrives=true` +
        (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '');
      const { url, headers } = buildDriveRequestHeadersAndUrl(base, auth);
      const res = await fetchFn(url, { headers });
      if (res.status === 401 || res.status === 403) {
        throw new Error('GDRIVE_AUTH_EXPIRED');
      }
      if (!res.ok) {
        throw new Error(`GDRIVE_HTTP_${res.status}`);
      }
      const data = (await res.json()) as {
        nextPageToken?: string;
        files?: Array<{
          id?: string;
          name?: string;
          mimeType?: string;
          size?: string;
          modifiedTime?: string;
        }>;
      };

      for (const f of data.files ?? []) {
        if (!f?.id || !f?.name) continue;
        if (f.mimeType === FOLDER_MIME && cur.depth < 3) {
          queue.push({ id: f.id, name: f.name, depth: cur.depth + 1 });
          continue;
        }
        const lowName = f.name.toLowerCase();
        const lowMime = (f.mimeType ?? '').toLowerCase();
        if (lowName.endsWith('.flac') || lowMime === 'audio/flac' || lowMime === 'audio/x-flac') {
          entries.push(
            buildFlacEntry(
              {
                id: f.id,
                name: f.name,
                size: f.size,
                modifiedTime: f.modifiedTime,
                mimeType: f.mimeType,
              },
              cur.name
            )
          );
        }
      }
      pageToken = data.nextPageToken;
    } while (pageToken);
  }

  return entries;
}

export async function listPublicSharedDriveFlacFiles(
  folderId: string,
  apiBaseUrl = '',
  authHeaders: Record<string, string> = {},
  fetchFn: typeof fetch = globalThis.fetch.bind(globalThis)
): Promise<DriveFlacEntry[]> {
  const token = authHeaders['X-PMusic-Token'] ?? authHeaders['x-pmusic-token'];
  const tokenQuery = token ? `?token=${encodeURIComponent(token)}` : '';
  const url = `${apiBaseUrl.replace(/\/+$/, '')}/api/drive-list/${encodeURIComponent(folderId.trim())}${tokenQuery}`;
  const res = await fetchFn(url, { headers: authHeaders });
  if (res.status === 401 || res.status === 403) {
    throw new Error('GDRIVE_PUBLIC_OR_AUTH_NEEDED');
  }
  if (!res.ok) {
    throw new Error(`GDRIVE_HTTP_${res.status}`);
  }
  const data = (await res.json()) as { files?: Array<{ id: string; name: string }> };
  return (data.files ?? []).map((f) =>
    buildFlacEntry({ id: f.id, name: f.name, size: 0 })
  );
}

export async function probeGoogleDriveFlacMetadata(
  fileId: string,
  fileSizeBytes: number,
  auth: DriveFlacAuth,
  fetchFn: typeof fetch = globalThis.fetch.bind(globalThis),
  proxyBaseUrl?: string
): Promise<FlacStreamInfoMeta | null> {
  if (proxyBaseUrl !== undefined && !auth.accessToken?.trim() && !auth.apiKey?.trim()) {
    try {
      const res = await fetchFn(
        `${proxyBaseUrl.replace(/\/+$/, '')}/api/drive-stream/${encodeURIComponent(fileId)}`,
        { headers: { Range: 'bytes=0-63' } }
      );
      if (!res.ok) return null;
      const buf = new Uint8Array(await res.arrayBuffer());
      return parseFlacStreamInfoHeader(buf, fileSizeBytes);
    } catch {
      return null;
    }
  }
  if (!auth.accessToken?.trim() && !auth.apiKey?.trim()) return null;
  const base = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
  const { url, headers } = buildDriveRequestHeadersAndUrl(base, auth);
  headers.Range = 'bytes=0-63';
  try {
    const res = await fetchFn(url, { headers });
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    return parseFlacStreamInfoHeader(buf, fileSizeBytes);
  } catch {
    return null;
  }
}

interface DriveMatchIndex {
  byExactTitle: Map<string, Array<{ entry: DriveFlacEntry; haystack: string }>>;
  allEntries: Array<{ entry: DriveFlacEntry; haystack: string }>;
}

const driveMatchIndexCache = new WeakMap<readonly DriveFlacEntry[], DriveMatchIndex>();

function getDriveMatchIndex(entries: readonly DriveFlacEntry[]): DriveMatchIndex {
  const cached = driveMatchIndexCache.get(entries);
  if (cached) return cached;
  const byExactTitle = new Map<string, Array<{ entry: DriveFlacEntry; haystack: string }>>();
  const allEntries: Array<{ entry: DriveFlacEntry; haystack: string }> = [];
  for (const entry of entries) {
    if (!entry.normalizedTitle) continue;
    const item = {
      entry,
      haystack: `${entry.normalizedArtist} ${normalizeSearchText(entry.fileName)}`,
    };
    allEntries.push(item);
    const list = byExactTitle.get(entry.normalizedTitle);
    if (list) list.push(item);
    else byExactTitle.set(entry.normalizedTitle, [item]);
  }
  const built = { byExactTitle, allEntries };
  driveMatchIndexCache.set(entries, built);
  return built;
}

export function matchTrackToDriveFlac(
  track: Pick<Track, 'title' | 'artists'>,
  entries: readonly DriveFlacEntry[]
): DriveFlacEntry | null {
  if (!track?.title || entries.length === 0) return null;

  const trackTitleNorm = normalizeSearchText(
    stripFeaturingSuffix(stripTrackTitleNoise(track.title)) || track.title
  );
  if (!trackTitleNorm) return null;

  const artistNames = (track.artists ?? [])
    .map((a) => normalizeSearchText(a.name))
    .filter(Boolean);

  // Also include featuring artists mentioned inside either title or filename
  const featInTrackTitle = /\(\s*(?:feat\.?|ft\.?)\s+([^)]+)\)/i.exec(track.title);
  if (featInTrackTitle?.[1]) {
    for (const part of featInTrackTitle[1].split(/[,&]/)) {
      const n = normalizeSearchText(part);
      if (n) artistNames.push(n);
    }
  }

  const index = getDriveMatchIndex(entries);
  const exactBucket = index.byExactTitle.get(trackTitleNorm);
  const scorePool = (
    pool: Array<{ entry: DriveFlacEntry; haystack: string }>,
    exactOnly: boolean
  ): DriveFlacEntry | null => {
    let best: DriveFlacEntry | null = null;
    let bestScore = 0;
    for (const { entry, haystack } of pool) {
      const entryTitle = entry.normalizedTitle;
      let titleScore = 0;
      if (entryTitle === trackTitleNorm) {
        titleScore = 100;
      } else if (
        !exactOnly &&
        entryTitle.length >= 4 &&
        trackTitleNorm.length >= 4 &&
        (entryTitle.includes(trackTitleNorm) || trackTitleNorm.includes(entryTitle))
      ) {
        titleScore = 72;
      }
      if (titleScore === 0) continue;

      let artistScore = 0;
      if (artistNames.length === 0) {
        artistScore = 10;
      } else {
        for (let i = 0; i < artistNames.length; i++) {
          const a = artistNames[i]!;
          if (entry.normalizedArtist === a) {
            artistScore = Math.max(artistScore, i === 0 ? 50 : 38);
          } else if (haystack.includes(a)) {
            artistScore = Math.max(artistScore, 32);
          }
        }
      }

      if (artistNames.length > 0 && artistScore === 0) continue;
      const totalScore = titleScore + artistScore;
      if (totalScore > bestScore) {
        bestScore = totalScore;
        best = entry;
      }
    }
    return best;
  };

  if (exactBucket && exactBucket.length > 0) {
    const exactHit = scorePool(exactBucket, true);
    if (exactHit) return exactHit;
  }
  return scorePool(index.allEntries, false);
}

export function buildDriveFlacQualityInfo(
  entry: DriveFlacEntry,
  isOffline: boolean
): AudioPlaybackQualityInfo {
  const meta = entry.audioMeta;
  return {
    tier: meta?.tier ?? 'lossless',
    codec: 'FLAC',
    bitDepth: meta?.bitDepth ?? 16,
    sampleRateHz: meta?.sampleRateHz ?? 44_100,
    bitrateKbps:
      meta?.bitrateKbps ??
      (entry.sizeBytes > 0 && meta?.durationSec
        ? Math.round((entry.sizeBytes * 8) / (meta.durationSec * 1000))
        : undefined),
    source: isOffline ? 'offline_flac' : 'gdrive_flac',
    fileName: entry.fileName,
    isOffline,
  };
}
