// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { HomeEditorialShelf, Track } from '@pmusic/core';
import {
  DESCUBRE_ALGO_VERSION,
  applySyncedMixesToShelves,
  evolveDailyPlaylistForNewDay,
  hasHealthyDailyMixes,
  isDailyEditorialLockedForToday,
  toCompactSyncedTrack,
  type SyncedEditorialMixesState,
} from '../utils/editorial-cache.ts';

const readRepoFile = (rel: string) =>
  readFileSync(resolve(__dirname, '../../../..', rel), 'utf8');

function makeTrack(n: number): Track {
  return {
    id: `trk_${n}`,
    title: `Track ${n}`,
    artists: [{ id: `art_${n % 7}`, name: `Artist ${n % 7}` }],
    album: { id: `alb_${n % 5}`, name: `Album ${n % 5}` },
    durationSec: 185,
    thumbnailUrl: `https://cdn.example.com/${n}.jpg`,
    source: 'ytmusic',
  };
}

describe('v0.36.58 Daily Mix generated strictly once per day & never empty', () => {
  it('locks Daily Mix & Daily Discover for the entire calendar day even if <35 fresh 15-day tracks exist, and unlocks next day', () => {
    const today = '2026-12-14';
    const tomorrow = '2026-12-15';
    const thirtyA = Array.from({ length: 30 }, (_, i) => toCompactSyncedTrack(makeTrack(100 + i)));
    const thirtyB = Array.from({ length: 30 }, (_, i) => toCompactSyncedTrack(makeTrack(200 + i)));

    const state: SyncedEditorialMixesState = {
      version: 1,
      ownerUserId: 'user_1',
      updatedAt: 1000,
      descubre: {
        lastScanAt: 1000,
        lastScanDay: today,
        algoVersion: DESCUBRE_ALGO_VERSION,
        tracks: Array.from({ length: 4 }, (_, i) => toCompactSyncedTrack(makeTrack(i + 1))),
      },
      dailyMix: {
        dayKey: today,
        generatedAt: 1000,
        subtitle: 'Mix del día',
        tracks: thirtyA,
      },
      dailyDiscover: {
        dayKey: today,
        generatedAt: 1000,
        subtitle: 'Discover del día',
        tracks: thirtyB,
      },
    };

    expect(isDailyEditorialLockedForToday(state, today)).toBe(true);
    expect(isDailyEditorialLockedForToday(state, tomorrow)).toBe(false);
    expect(
      isDailyEditorialLockedForToday(
        {
          ...state,
          dailyDiscover: { dayKey: today, generatedAt: 1000, subtitle: 'Empty', tracks: [] },
        },
        today
      )
    ).toBe(false);
  });

  it('never stamps dayKey=today on an empty or weak (<15) cold-start Daily Mix result and preserves previous day mix', () => {
    const today = '2026-12-14';
    const yesterday = '2026-12-13';
    const coldEmpty = evolveDailyPlaylistForNewDay(null, [], 'Empty', today, 0.65);
    expect(coldEmpty.dayKey).toBe('');
    expect(coldEmpty.tracks).toEqual([]);

    const prevHealthy = Array.from({ length: 30 }, (_, i) => toCompactSyncedTrack(makeTrack(300 + i)));
    const preservedOnWeak = evolveDailyPlaylistForNewDay(
      { dayKey: yesterday, generatedAt: 500, subtitle: 'Prev', tracks: prevHealthy },
      [makeTrack(999)],
      'Weak',
      today,
      0.65
    );
    expect(preservedOnWeak.dayKey).toBe(yesterday);
    expect(preservedOnWeak.tracks.length).toBe(30);
  });

  it('synthesizes shelf_mixes_for_you in applySyncedMixesToShelves when warm shelves lack mixes_for_you', () => {
    const thirtyA = Array.from({ length: 30 }, (_, i) => toCompactSyncedTrack(makeTrack(400 + i)));
    const thirtyB = Array.from({ length: 30 }, (_, i) => toCompactSyncedTrack(makeTrack(500 + i)));
    const state: SyncedEditorialMixesState = {
      version: 1,
      ownerUserId: null,
      updatedAt: 2000,
      descubre: {
        lastScanAt: 2000,
        lastScanDay: '2026-12-14',
        algoVersion: DESCUBRE_ALGO_VERSION,
        tracks: [],
      },
      dailyMix: { dayKey: '2026-12-14', generatedAt: 2000, subtitle: 'DM', tracks: thirtyA },
      dailyDiscover: { dayKey: '2026-12-14', generatedAt: 2000, subtitle: 'DD', tracks: thirtyB },
    };

    const rawShelves: HomeEditorialShelf[] = [
      {
        id: 'listen_again',
        kind: 'listen_again',
        title: 'Volver a escuchar',
        tracks: [makeTrack(1)],
      },
    ];
    const hydrated = applySyncedMixesToShelves(rawShelves, state);
    const mixShelf = hydrated.find((s) => s.kind === 'mixes_for_you');
    expect(mixShelf).toBeTruthy();
    expect(mixShelf?.mixes?.find((m) => m.id === 'mix_daily_mix')?.tracks.length).toBe(30);
    expect(mixShelf?.mixes?.find((m) => m.id === 'mix_daily_discover')?.tracks.length).toBe(30);
    expect(hasHealthyDailyMixes(hydrated)).toBe(true);
  });

  it('guards store mutations (toggleLike / toggleFavoriteArtist / initApp) so daily mixes stay locked once generated today', () => {
    const storeSrc = readRepoFile('apps/web/src/store/usePMusicStore.ts');
    expect(storeSrc).toContain('isDailyEditorialLockedForToday(syncedNow, todayLocalIso)');
    expect(storeSrc).toContain('if (!isDailyEditorialLockedForToday(lockedFavState))');
    expect(storeSrc).toContain('waitForLocalApiReady(2500)');

    // toggleLike must not call buildHomeShelves() to overwrite locked mixes mid-day
    const toggleLikeStart = storeSrc.indexOf('toggleLike: async (track) =>');
    const downloadStart = storeSrc.indexOf('downloadTrackOffline: async (track', toggleLikeStart);
    expect(toggleLikeStart).toBeGreaterThan(-1);
    expect(downloadStart).toBeGreaterThan(toggleLikeStart);
    const toggleLikeBody = storeSrc.slice(toggleLikeStart, downloadStart);
    expect(toggleLikeBody).not.toContain('buildHomeShelves');

    const recSrc = readRepoFile('packages/recommendations/src/recommendation-engine.ts');
    expect(recSrc).toContain('if (dailyMixTracks.length < 30)');
  });
});
