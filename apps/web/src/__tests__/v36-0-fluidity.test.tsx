// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import type { SearchResultBundle, Track } from '@pmusic/core';
import { DjCuePlanner, DualDeckAudioEngine } from '@pmusic/audio-engine';
import { HttpProxyMusicProvider } from '@pmusic/providers';
import { defaultPlatformBridge } from '../platform/web-bridge.ts';
import {
  getMemoizedPersonalSearchSignals,
  resolveTrackStreamUrl,
  usePMusicStore,
} from '../store/usePMusicStore.ts';
import { TrackListRow } from '../components/Screens.tsx';

function makeTrack(id: string, title: string, artist = 'Cruzzi'): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${artist.toLowerCase()}`, name: artist }],
    album: { id: `al-${id}`, name: `${title} EP` },
    durationSec: 195,
    thumbnailUrl: 'https://example.com/cover.jpg',
    source: 'ytmusic',
  };
}

function deferred<T>() {
  let resolve!: (val: T) => void;
  let reject!: (err?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('v0.36.0 fluidity: 0ms play start, decoupled personalized search, memoized signals & prefetch', () => {
  const initialTrack = usePMusicStore.getState().currentTrack;

  beforeEach(() => {
    Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
    usePMusicStore.setState({
      currentTrack: initialTrack,
      queue: [initialTrack],
      queueIndex: 0,
      isPlaying: false,
      isOfflineNetwork: false,
      offlineDownloads: {},
      offlineEntries: [],
      offlineTrackQualityMap: {},
      trackAnalyses: {},
      searchQuery: '',
      isSearching: false,
      autocompleteSuggestions: [],
      likedTracks: [],
      playHistory: [],
      favoriteArtists: [],
      recentSearches: ['Cruzzi'],
      recentSearchItems: [],
      isRecapPlayback: false,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('playTrack calls loadAndPlay and resolves without waiting on offlineStorage.getAudioUrl or djPlanner.analyzeTrack', async () => {
    const t1 = makeTrack('yt:fast-play-1', 'Primera Llama');
    const t2 = makeTrack('yt:fast-next-2', 'Segunda Ola');
    const t3 = makeTrack('yt:fast-next-3', 'Tercera Ola');

    const getAudioSpy = vi
      .spyOn(defaultPlatformBridge.offlineStorage, 'getAudioUrl')
      .mockResolvedValue(null);
    vi.spyOn(defaultPlatformBridge, 'getApiBaseUrl').mockResolvedValue('http://127.0.0.1:47820');
    vi.spyOn(defaultPlatformBridge, 'getAuthHeaders').mockResolvedValue({});

    const pendingAnalyze = deferred<Awaited<ReturnType<DjCuePlanner['analyzeTrack']>>>();
    const analyzeSpy = vi
      .spyOn(DjCuePlanner.prototype, 'analyzeTrack')
      .mockReturnValue(pendingAnalyze.promise);

    const loadAndPlaySpy = vi
      .spyOn(DualDeckAudioEngine.prototype, 'loadAndPlay')
      .mockResolvedValue(undefined);
    vi.spyOn(DualDeckAudioEngine.prototype, 'preloadNextDeck').mockResolvedValue(undefined);

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 204 }));

    // Resolve stream URL directly for an online track: must NOT touch IndexedDB getAudioUrl
    const streamUrl = await resolveTrackStreamUrl(t1);
    expect(streamUrl).toContain('/api/stream/yt%3Afast-play-1');
    expect(getAudioSpy).not.toHaveBeenCalled();

    // playTrack must finish while djPlanner.analyzeTrack is still pending!
    await usePMusicStore.getState().playTrack(t1, [t1, t2, t3]);

    const st = usePMusicStore.getState();
    expect(st.currentTrack.id).toBe(t1.id);
    expect(st.isPlaying).toBe(true);
    expect(loadAndPlaySpy).toHaveBeenCalledWith(expect.objectContaining({ id: t1.id }), 0);
    expect(analyzeSpy).toHaveBeenCalled();
    expect(getAudioSpy).not.toHaveBeenCalled();

    // Should also fire-and-forget prefetch for next 1-2 upcoming queue tracks
    await vi.waitFor(() => {
      const prefetchUrls = fetchMock.mock.calls.map((c) => String(c[0]));
      expect(prefetchUrls.some((u) => u.includes('/api/stream/prefetch/yt%3Afast-next-2'))).toBe(true);
      expect(prefetchUrls.some((u) => u.includes('/api/stream/prefetch/yt%3Afast-next-3'))).toBe(true);
    });

    // Resolve background DJ analysis later and verify it populates trackAnalyses asynchronously
    pendingAnalyze.resolve({
      trackId: t1.id,
      durationSec: t1.durationSec,
      bpm: 120,
      bpmConfidence: 0.9,
      meanEnergy: 0.65,
      peakEnergy: 0.92,
      rmsEnvelope: [0.5, 0.7],
      introEndSec: 12,
      primaryDropSec: 42,
      chorusStartSec: 42,
      chorusEndSec: 110,
      outroStartSec: 170,
      camelotKey: '8A',
      loudnessDb: -11,
      source: 'heuristic',
      analyzedAtMs: Date.now(),
    });
    await vi.waitFor(() => {
      expect(usePMusicStore.getState().trackAnalyses[t1.id]?.bpm).toBe(120);
    });
  });

  it('resolveTrackStreamUrl still checks offlineStorage.getAudioUrl when track is marked downloaded', async () => {
    const dlTrack = makeTrack('yt:dl-fast-1', 'Descargada');
    usePMusicStore.setState({
      offlineDownloads: { [dlTrack.id]: 'downloaded' },
    });
    const getAudioSpy = vi
      .spyOn(defaultPlatformBridge.offlineStorage, 'getAudioUrl')
      .mockResolvedValue('blob:http://localhost/dl-fast-1');

    const url = await resolveTrackStreamUrl(dlTrack);
    expect(url).toBe('blob:http://localhost/dl-fast-1');
    expect(getAudioSpy).toHaveBeenCalledWith(dlTrack.id);
  });

  it('decouples musicProvider.search from getSearchSuggestions so searchResults update immediately', async () => {
    const songHit = makeTrack('dz:hit-1', 'Eclipse Urbano', 'Saiko');
    const searchBundle: SearchResultBundle = {
      query: 'eclipse',
      songs: [songHit],
      videos: [],
      artists: [],
      albums: [],
      playlists: [],
    };
    const searchSpy = vi
      .spyOn(HttpProxyMusicProvider.prototype, 'search')
      .mockResolvedValue(searchBundle);

    const pendingSuggestions = deferred<string[]>();
    const suggSpy = vi
      .spyOn(HttpProxyMusicProvider.prototype, 'getSearchSuggestions')
      .mockReturnValue(pendingSuggestions.promise);

    await usePMusicStore.getState().setSearchQuery('eclipse', true);

    // Search results and isSearching=false MUST already be committed while suggestions are still pending!
    const midState = usePMusicStore.getState();
    expect(searchSpy).toHaveBeenCalled();
    expect(suggSpy).toHaveBeenCalled();
    expect(midState.isSearching).toBe(false);
    expect(midState.searchResults.songs.some((s) => s.id === songHit.id)).toBe(true);

    // Now resolve suggestions independently and verify autocomplete updates
    pendingSuggestions.resolve(['eclipse saiko', 'eclipse urbano remix']);
    await vi.waitFor(() => {
      expect(
        usePMusicStore
          .getState()
          .autocompleteSuggestions.some((s) => s.text === 'eclipse saiko')
      ).toBe(true);
    });
  });

  it('memoizes buildPersonalSearchSignals across repeated keystrokes with unchanged library refs/lengths', () => {
    const tA = makeTrack('yt:memo-a', 'Track A', 'Cruzzi');
    const likedTracks = [
      { trackId: tA.id, track: tA, likedAt: '2026-01-01T00:00:00Z' },
    ];
    const playHistory = [
      {
        id: 'h1',
        trackId: tA.id,
        track: tA,
        playedAt: '2026-01-02T00:00:00Z',
        playedSec: 195,
        completionRatio: 1,
        signalType: 'play' as const,
      },
    ];
    const recentSearches = ['Cruzzi'];
    const recentSearchItems = [
      { kind: 'track' as const, id: `track:${tA.id}`, track: tA, addedAtMs: 1000 },
    ];
    const favoriteArtists = [
      {
        artistId: 'ar-cruzzi',
        artistName: 'Cruzzi',
        thumbnailUrl: '',
        likedAt: '2026-01-01T00:00:00Z',
      },
    ];

    const first = getMemoizedPersonalSearchSignals({
      likedTracks,
      playHistory,
      recentSearches,
      recentSearchItems,
      favoriteArtists,
    });
    const second = getMemoizedPersonalSearchSignals({
      likedTracks,
      playHistory,
      recentSearches,
      recentSearchItems,
      favoriteArtists,
    });
    expect(second).toBe(first);

    // Changing any array ref/length invalidates memoization and returns updated signals
    const tB = makeTrack('yt:memo-b', 'Track B', 'Saiko');
    const updatedLiked = [
      ...likedTracks,
      { trackId: tB.id, track: tB, likedAt: '2026-01-03T00:00:00Z' },
    ];
    const third = getMemoizedPersonalSearchSignals({
      likedTracks: updatedLiked,
      playHistory,
      recentSearches,
      recentSearchItems,
      favoriteArtists,
    });
    expect(third).not.toBe(first);
    expect(third.likedTrackIds?.has(tB.id)).toBe(true);
  });

  it('prefetches track stream on debounced TrackListRow hover', async () => {
    vi.useFakeTimers();
    const rowTrack = makeTrack('yt:hover-row-1', 'Noche en Canarias', 'La Pantera');
    vi.spyOn(defaultPlatformBridge, 'getApiBaseUrl').mockResolvedValue('http://127.0.0.1:47820');
    vi.spyOn(defaultPlatformBridge, 'getAuthHeaders').mockResolvedValue({});
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 204 }));

    const { container } = render(<TrackListRow track={rowTrack} index={0} />);
    const rowEl = container.querySelector('[data-track-row-id="yt:hover-row-1"]')!;
    expect(rowEl).toBeTruthy();

    fireEvent.mouseEnter(rowEl);
    // Debounced: should not fire synchronously before 80ms
    expect(fetchMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(100);
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/stream/prefetch/yt%3Ahover-row-1'),
        expect.objectContaining({ method: 'GET' })
      );
    });
  });
});
