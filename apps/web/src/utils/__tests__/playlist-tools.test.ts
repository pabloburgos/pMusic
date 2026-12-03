import { describe, expect, it } from 'vitest';
import type { Track } from '@pmusic/core';
import { findPlaylistDuplicates } from '../playlist-tools.ts';

function makeTrack(id: string, title: string, artist = 'Quevedo'): Track {
  return {
    id,
    title,
    artists: [{ name: artist }],
    durationSec: 195,
    thumbnailUrl: 'https://img.test/cover.jpg',
    source: 'ytmusic',
  };
}

describe('findPlaylistDuplicates', () => {
  it('never flags "Song" vs "Song - REMIX" (or Live/Acoustic) as duplicates', () => {
    const tracks = [
      makeTrack('t1', 'Cayetano', 'La Pantera'),
      makeTrack('t2', 'Cayetano - REMIX', 'La Pantera'),
      makeTrack('t3', 'Cayetano (En Vivo)', 'La Pantera'),
      makeTrack('t4', 'Cayetano (Acoustic)', 'La Pantera'),
    ];

    const res = findPlaylistDuplicates(tracks);
    expect(res.duplicateCount).toBe(0);
    expect(res.duplicateGroups).toHaveLength(0);
    expect(res.uniqueTracks).toHaveLength(4);
  });

  it('collects all duplicate groups and exact occurrence indices for interactive review', () => {
    const tracks = [
      makeTrack('t1', 'Columbia', 'Quevedo'),
      makeTrack('t2', 'MONACO', 'Bad Bunny'),
      makeTrack('t1_copy', 'Columbia', 'Quevedo'),
      makeTrack('t2_copy', 'MONACO', 'Bad Bunny'),
      makeTrack('t1_copy2', 'Columbia', 'Quevedo'),
    ];

    const res = findPlaylistDuplicates(tracks);
    expect(res.duplicateCount).toBe(3);
    expect(res.uniqueTracks.map((t) => t.id)).toEqual(['t1', 't2']);
    expect(res.duplicateGroups).toHaveLength(2);

    const colGroup = res.duplicateGroups.find((g) => g.title === 'Columbia');
    expect(colGroup).toBeDefined();
    expect(colGroup!.count).toBe(3);
    expect(colGroup!.occurrences.map((o) => ({ index: o.index, isFirst: o.isFirst }))).toEqual([
      { index: 0, isFirst: true },
      { index: 2, isFirst: false },
      { index: 4, isFirst: false },
    ]);
  });
});
