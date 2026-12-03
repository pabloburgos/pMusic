import type { Track } from '@pmusic/core';

export type PlaylistSortMode = 'custom' | 'recent' | 'title' | 'artist' | 'duration';

function stripDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const DUP_VERSION_PATTERNS: ReadonlyArray<[string, RegExp]> = [
  ['remix', /\b(remix|rmx|rework)\b/i],
  ['live', /\b(live|en vivo|directo)\b/i],
  ['acoustic', /\b(acoustic|ac[uú]stico|unplugged)\b/i],
  ['sped_up', /\b(sped\s*up|nightcore)\b/i],
  ['slowed', /\b(slowed|reverb)\b/i],
  ['instrumental', /\b(instrumental)\b/i],
  ['karaoke', /\b(karaoke)\b/i],
  ['vip', /\b(vip\s*mix|vip)\b/i],
  ['extended', /\b(extended\s*mix|extended)\b/i],
  ['radio_edit', /\b(radio\s*edit)\b/i],
];

function extractDuplicateVersionTag(title: string): string {
  const tags: string[] = [];
  for (const [label, re] of DUP_VERSION_PATTERNS) {
    if (re.test(title)) tags.push(label);
  }
  return tags.join('+');
}

export function getTrackDuplicateKey(track: Track): string {
  const rawTitle = track.title ?? '';
  const titleKey = stripDiacritics(rawTitle);
  const versionTag = extractDuplicateVersionTag(rawTitle);
  const artistKey = stripDiacritics(track.artists[0]?.name ?? '');
  return `${titleKey}::${versionTag}::${artistKey}`;
}

export interface DuplicateOccurrence {
  index: number;
  track: Track;
  isFirst: boolean;
}

export interface DuplicateTrackGroup {
  key: string;
  title: string;
  artist: string;
  count: number;
  occurrences: DuplicateOccurrence[];
}

export function findPlaylistDuplicates(tracks: readonly Track[]): {
  duplicateCount: number;
  duplicateIds: Set<string>;
  uniqueTracks: Track[];
  duplicateGroups: DuplicateTrackGroup[];
} {
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const duplicateIds = new Set<string>();
  const uniqueTracks: Track[] = [];
  const groupCounts = new Map<string, DuplicateTrackGroup>();
  let duplicateCount = 0;

  for (let index = 0; index < tracks.length; index++) {
    const track = tracks[index];
    if (!track?.id) continue;
    const key = getTrackDuplicateKey(track);
    const groupKey = key !== '::::' ? key : `id::${track.id}`;
    const isDuplicate = seenIds.has(track.id) || (key !== '::::' && seenKeys.has(key));

    const existingGroup = groupCounts.get(groupKey);
    if (existingGroup) {
      existingGroup.count++;
      existingGroup.occurrences.push({ index, track, isFirst: false });
    } else {
      groupCounts.set(groupKey, {
        key: groupKey,
        title: track.title || 'Sin título',
        artist: track.artists.map((a) => a.name).filter(Boolean).join(', ') || 'Artista',
        count: 1,
        occurrences: [{ index, track, isFirst: true }],
      });
    }

    if (isDuplicate) {
      duplicateCount++;
      duplicateIds.add(track.id);
      continue;
    }
    seenIds.add(track.id);
    if (key !== '::::') seenKeys.add(key);
    uniqueTracks.push(track);
  }

  const duplicateGroups = Array.from(groupCounts.values()).filter((g) => g.count > 1);
  return { duplicateCount, duplicateIds, uniqueTracks, duplicateGroups };
}

export function filterAndSortPlaylistTracks(
  tracks: readonly Track[],
  query: string,
  sortMode: PlaylistSortMode
): Array<{ track: Track; originalIndex: number }> {
  const indexed = tracks.map((track, originalIndex) => ({ track, originalIndex }));
  const cleanQuery = stripDiacritics(query);

  const filtered = cleanQuery
    ? indexed.filter(({ track }) => {
        const title = stripDiacritics(track.title ?? '');
        const album = stripDiacritics(track.album?.name ?? '');
        const artists = track.artists.map((a) => stripDiacritics(a.name ?? '')).join(' ');
        return (
          title.includes(cleanQuery) ||
          artists.includes(cleanQuery) ||
          album.includes(cleanQuery)
        );
      })
    : indexed;

  if (sortMode === 'custom') {
    return filtered;
  }

  const copy = [...filtered];
  if (sortMode === 'recent') {
    copy.reverse();
    return copy;
  }
  if (sortMode === 'title') {
    copy.sort((a, b) =>
      a.track.title.localeCompare(b.track.title, 'es', { sensitivity: 'base' })
    );
    return copy;
  }
  if (sortMode === 'artist') {
    copy.sort((a, b) => {
      const ar = (a.track.artists[0]?.name ?? '').localeCompare(
        b.track.artists[0]?.name ?? '',
        'es',
        { sensitivity: 'base' }
      );
      if (ar !== 0) return ar;
      return a.track.title.localeCompare(b.track.title, 'es', { sensitivity: 'base' });
    });
    return copy;
  }
  copy.sort((a, b) => (a.track.durationSec ?? 0) - (b.track.durationSec ?? 0));
  return copy;
}
