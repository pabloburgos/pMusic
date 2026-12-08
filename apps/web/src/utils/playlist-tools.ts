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
  ['remix', /\b(remix|rmx|re-?mix|rework|flip|bootleg|mashup)\b/i],
  ['live', /\b(live|en vivo|directo)\b/i],
  ['acoustic', /\b(acoustic|ac[uú]stico|unplugged|stripped)\b/i],
  ['sped_up', /\b(sped\s*up|speed\s*up|nightcore)\b/i],
  ['slowed', /\b(slowed|reverb)\b/i],
  ['instrumental', /\b(instrumental)\b/i],
  ['karaoke', /\b(karaoke)\b/i],
  ['vip', /\b(vip(?:\s*mix)?)\b/i],
  ['extended', /\b(extended(?:\s*mix)?)\b/i],
  ['radio_edit', /\b(radio\s*edit)\b/i],
  ['demo', /\b(demo)\b/i],
  ['sessions', /\b(sessions?)\b/i],
  ['deluxe', /\b(deluxe)\b/i],
  ['part2', /\b(pt\.?\s*2|part\s*2|parte\s*2|2\.0|v2)\b/i],
  ['version', /\b(version|versi[oó]n|edit|mix|cover)\b/i],
];

function extractDuplicateVersionTag(text: string): string {
  const tags: string[] = [];
  for (const [label, re] of DUP_VERSION_PATTERNS) {
    if (re.test(text)) tags.push(label);
  }
  return tags.join('+');
}

export function getTrackDuplicateKey(track: Track): string {
  const rawTitle = track.title ?? '';
  const titleKey = stripDiacritics(rawTitle);
  const versionTag = extractDuplicateVersionTag(`${rawTitle} ${track.album?.name ?? ''}`);
  const artistKey = stripDiacritics(track.artists[0]?.name ?? '');
  return `${titleKey}::${versionTag}::${artistKey}`;
}

export function areTracksDuplicate(a: Track, b: Track): boolean {
  if (!a?.id || !b?.id) return false;
  if (a.id === b.id) return true;
  const keyA = getTrackDuplicateKey(a);
  const keyB = getTrackDuplicateKey(b);
  if (!keyA || keyA === '::::' || keyA !== keyB) return false;
  if (
    typeof a.durationSec === 'number' &&
    a.durationSec > 0 &&
    typeof b.durationSec === 'number' &&
    b.durationSec > 0 &&
    Math.abs(a.durationSec - b.durationSec) > 8
  ) {
    return false;
  }
  const lenA = a.artists?.length ?? 0;
  const lenB = b.artists?.length ?? 0;
  if (Math.abs(lenA - lenB) >= 2) {
    return false;
  }
  return true;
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
  const uniqueTracks: Track[] = [];
  const duplicateIds = new Set<string>();
  const bucketsByKey = new Map<string, DuplicateTrackGroup[]>();
  const bucketsById = new Map<string, DuplicateTrackGroup>();
  const allGroups: DuplicateTrackGroup[] = [];
  let duplicateCount = 0;

  for (let index = 0; index < tracks.length; index++) {
    const track = tracks[index];
    if (!track?.id) continue;
    const key = getTrackDuplicateKey(track);
    const groupKey = key !== '::::' ? key : `id::${track.id}`;

    let matchedGroup = bucketsById.get(track.id);
    if (!matchedGroup && key !== '::::') {
      const candidates = bucketsByKey.get(groupKey) ?? [];
      matchedGroup = candidates.find((g) => {
        const anchor = g.occurrences[0]?.track;
        return anchor ? areTracksDuplicate(anchor, track) : false;
      });
    }

    if (matchedGroup) {
      matchedGroup.count++;
      matchedGroup.occurrences.push({ index, track, isFirst: false });
      duplicateCount++;
      duplicateIds.add(track.id);
      continue;
    }

    const newGroup: DuplicateTrackGroup = {
      key: `${groupKey}#${allGroups.length}`,
      title: track.title || 'Sin título',
      artist: track.artists.map((a) => a.name).filter(Boolean).join(', ') || 'Artista',
      count: 1,
      occurrences: [{ index, track, isFirst: true }],
    };
    allGroups.push(newGroup);
    bucketsById.set(track.id, newGroup);
    if (key !== '::::') {
      const list = bucketsByKey.get(groupKey) ?? [];
      list.push(newGroup);
      bucketsByKey.set(groupKey, list);
    }
    uniqueTracks.push(track);
  }

  const duplicateGroups = allGroups.filter((g) => g.count > 1);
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
