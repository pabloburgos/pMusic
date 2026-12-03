import { describe, expect, it } from 'vitest';
import type { Track } from '@pmusic/core';
import {
  fetchSpotifyPathfinderPlaylist,
  scoreTrackCandidateMatch,
} from '../importer.ts';

describe('Spotify importer limits, concurrency & remix differentiation', () => {
  it('penalizes original vs REMIX mismatch so remixes never collapse onto original tracks', () => {
    const sourceRemix = {
      title: 'Dile - REMIX',
      artists: ['Cruz Cafuné'],
      durationSec: 210,
    };
    const originalCandidate: Track = {
      id: 'trk_orig',
      title: 'Dile',
      artists: [{ name: 'Cruz Cafuné' }],
      durationSec: 210,
      thumbnailUrl: 'https://img.test/orig.jpg',
      source: 'ytmusic',
    };
    const remixCandidate: Track = {
      id: 'trk_rmx',
      title: 'Dile (Remix)',
      artists: [{ name: 'Cruz Cafuné' }],
      durationSec: 210,
      thumbnailUrl: 'https://img.test/rmx.jpg',
      source: 'ytmusic',
    };

    const origScore = scoreTrackCandidateMatch(sourceRemix, originalCandidate);
    const rmxScore = scoreTrackCandidateMatch(sourceRemix, remixCandidate);

    expect(rmxScore).toBeGreaterThan(0.85);
    expect(origScore).toBeLessThan(0.6);
    expect(rmxScore - origScore).toBeGreaterThan(0.3);
  });

  it('fetches playlists over 1,500 tracks completely via parallel Pathfinder pagination', async () => {
    const TOTAL = 1800;
    const requestedOffsets: number[] = [];

    const mockFetch: typeof fetch = async (input) => {
      const url = new URL(String(input));
      const varsRaw = url.searchParams.get('variables') ?? '{}';
      const vars = JSON.parse(varsRaw) as { offset?: number; limit?: number };
      const offset = vars.offset ?? 0;
      const limit = vars.limit ?? 100;
      requestedOffsets.push(offset);

      const count = Math.max(0, Math.min(limit, TOTAL - offset));
      const items = Array.from({ length: count }, (_, idx) => {
        const num = offset + idx + 1;
        return {
          uid: `uid_${num}`,
          itemV2: {
            data: {
              __typename: 'Track',
              uri: `spotify:track:trk_${num}`,
              name: `Canción ${num}`,
              trackDuration: { totalMilliseconds: 185000 },
              artists: { items: [{ profile: { name: `Artista ${num}` } }] },
            },
          },
        };
      });

      return new Response(
        JSON.stringify({
          data: {
            playlistV2: {
              name: 'Mega Playlist 1800',
              ownerV2: { data: { name: 'Tester' } },
              content: { totalCount: TOTAL, items },
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const extracted = await fetchSpotifyPathfinderPlaylist('pl_1800', 'anon_token', {
      fetchFn: mockFetch,
    });

    expect(extracted).not.toBeNull();
    expect(extracted!.tracks).toHaveLength(1800);
    expect(extracted!.tracks[0]?.title).toBe('Canción 1');
    expect(extracted!.tracks[1799]?.title).toBe('Canción 1800');
    expect(extracted!.truncated).toBe(false);
    expect(extracted!.warning).toBeUndefined();
    expect(requestedOffsets).toHaveLength(18);
  });
});
