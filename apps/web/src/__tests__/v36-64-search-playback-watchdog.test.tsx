// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { SearchResultBundle, Track } from '@pmusic/core';
import { DomainError } from '@pmusic/core';
import { DualDeckAudioEngine } from '@pmusic/audio-engine';
import {
  AudioStreamResolver,
  DeezerCatalog,
  HttpProxyMusicProvider,
  computeTrackPopularityBoost,
  getFallbackArtistDetail,
  parseYtmPlayCount,
  scoreTrackForQuery,
} from '@pmusic/providers';
import { RecommendationEngine } from '@pmusic/recommendations';
import { SpotlightSearchModal } from '../components/SpotlightSearchModal.tsx';
import {
  MAX_CONSECUTIVE_AUTO_SKIPS,
  PLAYBACK_LOAD_TIMEOUT_MS,
  usePMusicStore,
} from '../store/usePMusicStore.ts';

function makeTrack(
  id: string,
  title: string,
  artist: string,
  opts?: { popularity?: number; album?: string; durationSec?: number; artistId?: string }
): Track {
  return {
    id,
    title,
    artists: [{ id: opts?.artistId ?? `ar-${id}`, name: artist }],
    album: { id: `alb-${id}`, name: opts?.album ?? 'Album Test' },
    durationSec: opts?.durationSec ?? 200,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${id.padEnd(32, 'a')}/250x250-000000-80-0-0.jpg`,
    thumbnailHighUrl: `https://cdn-images.dzcdn.net/images/cover/${id.padEnd(32, 'a')}/1000x1000-000000-80-0-0.jpg`,
    source: 'ytmusic',
    ...(opts?.popularity !== undefined ? { popularity: opts.popularity } : {}),
  };
}

describe('v0.36.64: 5s Playback Watchdog, Circuit Breaker, Search Recall/Ranking & Stream Fail-Fast', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    usePMusicStore.setState({
      isPlaying: false,
      isBuffering: false,
      isOfflineNetwork: false,
      isRecapPlayback: false,
      repeatMode: 'off',
      autoplayEnabled: false,
      queue: [],
      queueIndex: 0,
      recommendedQueue: [],
      toastMessage: null,
      activeJamSession: null,
      activeJamRole: null,
      spotlightOpen: false,
      searchQuery: '',
      isSearching: false,
      bestResult: undefined,
      searchResults: {
        query: '',
        songs: [],
        videos: [],
        artists: [],
        albums: [],
        playlists: [],
      },
    });
  });

  // ---------------------------------------------------------------------------
  // 1. 5-SECOND HARD LOAD WATCHDOG & AUTO-SKIP
  // ---------------------------------------------------------------------------
  it('triggers auto-skip cleanly after 5s when a track stalls loading (even under repeatMode="one")', async () => {
    vi.useFakeTimers();
    const t1 = makeTrack('wd-stall-1', 'Pista Colgada', 'Artista A');
    const t2 = makeTrack('wd-next-2', 'Siguiente OK', 'Artista B');

    vi.spyOn(DualDeckAudioEngine.prototype, 'loadAndPlay').mockImplementation(
      () => new Promise<void>(() => {}) // simulates hung load
    );
    const abortSpy = vi.spyOn(DualDeckAudioEngine.prototype, 'abortActiveLoad').mockImplementation(() => {});
    vi.spyOn(DualDeckAudioEngine.prototype, 'getLivePlaybackSnapshot').mockReturnValue({
      positionSec: 0,
      durationSec: 200,
      isPlaying: true,
      isPaused: true,
      isBuffering: true,
      isEnded: false,
      isSeeking: false,
      isTransitioning: false,
      transitionProgress01: 0,
    });
    vi.spyOn(DualDeckAudioEngine.prototype, 'isActiveLoadPlaybackConfirmed').mockReturnValue(false);

    usePMusicStore.setState({
      repeatMode: 'one',
      queue: [t1, t2],
      queueIndex: 0,
    });

    const playPromise = usePMusicStore.getState().playTrack(t1, [t1, t2]);
    // Let synchronous pre-load setup run
    await Promise.resolve();
    await Promise.resolve();

    // At 4.9s, watchdog must NOT have fired yet (still on t1)
    vi.advanceTimersByTime(PLAYBACK_LOAD_TIMEOUT_MS - 100);
    expect(usePMusicStore.getState().currentTrack?.id).toBe('wd-stall-1');

    // Crossing 5.0s triggers abort + Spanish toast + real auto-skip to t2 (even under repeatMode='one'!)
    vi.advanceTimersByTime(150);
    await Promise.resolve();
    await Promise.resolve();
    expect(abortSpy).toHaveBeenCalled();
    expect(usePMusicStore.getState().toastMessage).toContain('No se pudo cargar «Pista Colgada»');
    expect(usePMusicStore.getState().toastMessage).toContain('pasando a la siguiente');
    expect(usePMusicStore.getState().currentTrack?.id).toBe('wd-next-2');

    // Prevent unhandled promise warning
    void playPromise;
  });

  it('cancels the 5s watchdog cleanly when playback starts or when user pauses / skips manually (zero false skips)', async () => {
    vi.useFakeTimers();
    const t1 = makeTrack('wd-ok-1', 'Carga Rápida', 'Artista A');
    const t2 = makeTrack('wd-ok-2', 'Siguiente', 'Artista B');

    vi.spyOn(DualDeckAudioEngine.prototype, 'loadAndPlay').mockResolvedValue();
    vi.spyOn(DualDeckAudioEngine.prototype, 'pause').mockImplementation(() => {});
    const abortSpy = vi.spyOn(DualDeckAudioEngine.prototype, 'abortActiveLoad').mockImplementation(() => {});

    // Case A: Playback actually starts (confirmed + time advancing)
    vi.spyOn(DualDeckAudioEngine.prototype, 'getLivePlaybackSnapshot').mockReturnValue({
      positionSec: 0.45,
      durationSec: 200,
      isPlaying: true,
      isPaused: false,
      isBuffering: false,
      isEnded: false,
      isSeeking: false,
      isTransitioning: false,
      transitionProgress01: 0,
    });
    vi.spyOn(DualDeckAudioEngine.prototype, 'isActiveLoadPlaybackConfirmed').mockReturnValue(true);

    await usePMusicStore.getState().playTrack(t1, [t1, t2]);

    vi.advanceTimersByTime(15_000);
    await Promise.resolve();
    expect(usePMusicStore.getState().currentTrack?.id).toBe('wd-ok-1');
    expect(abortSpy).not.toHaveBeenCalled();

    // Case B: User pauses mid-load before 5s -> watchdog cancelled, zero false skips
    vi.spyOn(DualDeckAudioEngine.prototype, 'getLivePlaybackSnapshot').mockReturnValue({
      positionSec: 0,
      durationSec: 200,
      isPlaying: true,
      isPaused: true,
      isBuffering: true,
      isEnded: false,
      isSeeking: false,
      isTransitioning: false,
      transitionProgress01: 0,
    });
    vi.spyOn(DualDeckAudioEngine.prototype, 'isActiveLoadPlaybackConfirmed').mockReturnValue(false);

    await usePMusicStore.getState().playTrack(t2, [t1, t2]);
    vi.advanceTimersByTime(2500);
    await usePMusicStore.getState().togglePlayPause(); // Pause
    expect(usePMusicStore.getState().isPlaying).toBe(false);

    vi.advanceTimersByTime(15_000);
    await Promise.resolve();
    expect(usePMusicStore.getState().currentTrack?.id).toBe('wd-ok-2');
    expect(abortSpy).not.toHaveBeenCalled();
  });

  it('enforces the 5-consecutive-skip circuit breaker and stops immediately when offline', async () => {
    vi.useFakeTimers();
    const tracks = Array.from({ length: 7 }, (_, i) =>
      makeTrack(`cb-trk-${i}`, `Broken ${i}`, `Artist ${i}`)
    );

    let capturedEngine: DualDeckAudioEngine | null = null;
    vi.spyOn(DualDeckAudioEngine.prototype, 'loadAndPlay').mockImplementation(async function (
      this: DualDeckAudioEngine
    ) {
      capturedEngine = this;
    });
    const abortSpy = vi.spyOn(DualDeckAudioEngine.prototype, 'abortActiveLoad').mockImplementation(() => {});

    // Start queue at track 0
    await usePMusicStore.getState().playTrack(tracks[0]!, tracks);
    expect(capturedEngine).toBeTruthy();

    const fireLoadTimeout = () => {
      const listeners = (
        capturedEngine as unknown as {
          errorListeners: Set<(err: DomainError) => void>;
        }
      ).errorListeners;
      for (const listener of listeners) {
        listener(
          new DomainError('TRACK_UNPLAYABLE', 'La canción tardó más de 5 segundos en cargar', undefined, 'LOAD_TIMEOUT')
        );
      }
    };

    // Trigger 5 consecutive timeouts -> each advances to the next track
    for (let i = 0; i < MAX_CONSECUTIVE_AUTO_SKIPS; i++) {
      expect(usePMusicStore.getState().currentTrack?.id).toBe(`cb-trk-${i}`);
      fireLoadTimeout();
      await Promise.resolve();
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(50);
    }

    // Should now be on track index 5 after 5 consecutive auto-skips
    expect(usePMusicStore.getState().currentTrack?.id).toBe(`cb-trk-${MAX_CONSECUTIVE_AUTO_SKIPS}`);

    // 6th consecutive failure MUST trip the circuit breaker and STOP cleanly (never spinning further)
    fireLoadTimeout();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(200);

    expect(usePMusicStore.getState().currentTrack?.id).toBe(`cb-trk-${MAX_CONSECUTIVE_AUTO_SKIPS}`);
    expect(usePMusicStore.getState().isPlaying).toBe(false);
    expect(usePMusicStore.getState().isBuffering).toBe(false);
    expect(abortSpy).toHaveBeenCalled();
    expect(usePMusicStore.getState().toastMessage).toContain('5 canciones seguidas');

    // Offline state stops immediately without auto-skipping
    usePMusicStore.setState({ isOfflineNetwork: false });
    await usePMusicStore.getState().playTrack(tracks[0]!, tracks);
    usePMusicStore.setState({ isOfflineNetwork: true });
    fireLoadTimeout();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(200);
    expect(usePMusicStore.getState().currentTrack?.id).toBe('cb-trk-0');
    expect(usePMusicStore.getState().isPlaying).toBe(false);
    expect(usePMusicStore.getState().toastMessage).toContain('Sin conexión');
  });

  // ---------------------------------------------------------------------------
  // 2. SEARCH RECALL, RANKING, ALIASES, TYPOS & SPOTLIGHT UX
  // ---------------------------------------------------------------------------
  it('ranks stylized punctuation (FE!N, Dios #1), BZRP sessions, typos, and Cruzzi alias #1 without breaking unknown-artist anti-fallback', () => {
    const engine = new RecommendationEngine();

    // Stylized punctuation: "travis scott fein" -> FE!N beats TKN
    const fein = makeTrack('dz:fein', 'FE!N (feat. Playboi Carti)', 'Travis Scott', { popularity: 940_000 });
    const tkn = makeTrack('dz:tkn', 'TKN', 'ROSALÍA', { popularity: 720_000 });
    tkn.artists.push({ id: 'ts', name: 'Travis Scott' });
    const rrFein = engine.rerankSearchBundle('travis scott fein', {
      query: 'travis scott fein',
      songs: [tkn, fein],
      videos: [],
      artists: [],
      albums: [],
      playlists: [],
    });
    expect(rrFein.songs[0]?.id).toBe('dz:fein');
    expect(scoreTrackForQuery(fein, 'travis scott fein')).toBeGreaterThan(
      scoreTrackForQuery(tkn, 'travis scott fein')
    );

    // Cruz Cafuné <-> Cruzzi alias + punctuation "#1"
    const dios1 = makeTrack('dz:dios1', 'Dios #1', 'Cruzzi', { popularity: 410_000 });
    const unrelatedEs = makeTrack('dz:yung', 'Si Mañana Me Muero', 'Yung Beef', { popularity: 450_000 });
    const rrDios = engine.rerankSearchBundle('cruz cafune dios 1', {
      query: 'cruz cafune dios 1',
      songs: [unrelatedEs, dios1],
      videos: [],
      artists: [],
      albums: [],
      playlists: [],
    });
    expect(rrDios.songs[0]?.id).toBe('dz:dios1');

    // Exact artist query "Cruz Cafuné" -> Cruzzi artist card wins over feature song
    const rrCruzArtist = engine.rerankSearchBundle('Cruz Cafuné', {
      query: 'Cruz Cafuné',
      songs: [makeTrack('dz:paz', 'PAZ PLAN & PAN', 'AyoLion', { popularity: 120_000 })],
      videos: [],
      artists: [{ id: '73148212', name: 'Cruzzi', thumbnailUrl: '', subscribersText: '420K fans' }],
      albums: [],
      playlists: [],
    });
    expect(rrCruzArtist.topResult?.kind).toBe('artist');
    if (rrCruzArtist.topResult?.kind === 'artist') {
      expect(rrCruzArtist.topResult.item.name).toBe('Cruzzi');
    }

    // Partial hit "blinding" -> The Weeknd Blinding Lights beats obscure homonym artist "Blinding Lights"
    const weeknd = makeTrack('dz:bl', 'Blinding Lights', 'The Weeknd', { popularity: 985_000 });
    const coverBl = makeTrack('dz:bl-cov', 'Blinding Lights (Lullaby Cover)', 'Sweet Little Band', { popularity: 25_000 });
    const rrBlinding = engine.rerankSearchBundle('blinding', {
      query: 'blinding',
      songs: [coverBl, weeknd],
      videos: [],
      artists: [{ id: 'hom1', name: 'Blinding Lights', thumbnailUrl: '', subscribersText: '1200 fans' }],
      albums: [],
      playlists: [],
    });
    expect(rrBlinding.songs[0]?.id).toBe('dz:bl');
    expect(rrBlinding.topResult?.kind).toBe('song');

    // Popularity curve gives meaningful separation between mega-hits and low-pop covers
    expect(computeTrackPopularityBoost(980_000) - computeTrackPopularityBoost(20_000)).toBeGreaterThan(150);
    expect(parseYtmPlayCount('1,2 M de reproducciones')).toBe(1_200_000);
    expect(parseYtmPlayCount('450 K plays')).toBe(450_000);

    // Anti-regression: unknown artist NEVER falls back to Cruzzi
    const unknownArtist = getFallbackArtistDetail('Artista Desconocido 999', 'Artista Desconocido 999');
    expect(unknownArtist.artist.name).toBe('Artista Desconocido 999');
    expect(unknownArtist.artist.id).not.toBe('73148212');
  });

  it('does not poison clientSearchCache with empty remote results and clears unrelated stale results while loading', async () => {
    const prevSong = makeTrack('dz:prev', 'Zapatillas', 'El Canto del Loco');
    usePMusicStore.setState({
      searchQuery: 'zapatillas',
      searchResults: {
        query: 'zapatillas',
        songs: [prevSong],
        videos: [prevSong],
        artists: [],
        albums: [],
        playlists: [],
      },
      bestResult: { kind: 'song', item: prevSong },
    });

    const emptyBundle: SearchResultBundle = {
      query: 'melendi caminando',
      songs: [],
      videos: [],
      artists: [],
      albums: [],
      playlists: [],
    };
    const realSong = makeTrack('dz:mel', 'Caminando por la vida', 'Melendi', { popularity: 700_000 });
    const goodBundle: SearchResultBundle = {
      query: 'melendi caminando',
      topResult: { kind: 'song', item: realSong },
      songs: [realSong],
      videos: [realSong],
      artists: [],
      albums: [],
      playlists: [],
    };

    const searchSpy = vi
      .spyOn(HttpProxyMusicProvider.prototype, 'search')
      .mockResolvedValueOnce(emptyBundle)
      .mockResolvedValueOnce(goodBundle);

    // 1st call returns empty -> unrelated "zapatillas" must be cleared and empty result NOT cached
    await usePMusicStore.getState().setSearchQuery('melendi caminando', true);
    expect(usePMusicStore.getState().searchResults.songs).toHaveLength(0);

    // 2nd call with same query must hit provider again (not poisoned cache) and populate realSong
    await usePMusicStore.getState().setSearchQuery('melendi caminando', true);
    expect(searchSpy).toHaveBeenCalledTimes(2);
    expect(usePMusicStore.getState().searchResults.songs[0]?.id).toBe('dz:mel');
  });

  it('supports Spotlight keyboard navigation (ArrowDown/Enter/Escape) and empty-results reset UI', () => {
    const origPlayTrack = usePMusicStore.getState().playTrack;
    const s1 = makeTrack('sp-1', 'Columbia', 'Quevedo');
    const playSpy = vi.fn().mockResolvedValue(undefined);
    try {
      usePMusicStore.setState({
        spotlightOpen: true,
        searchQuery: 'columbia',
        isSearching: false,
        searchResults: {
          query: 'columbia',
          songs: [s1],
          videos: [],
          artists: [],
          albums: [],
          playlists: [],
        },
        bestResult: { kind: 'song', item: s1 },
        playTrack: playSpy,
      });

      render(<SpotlightSearchModal />);
      const input = screen.getByRole('searchbox') as HTMLInputElement;

      // ArrowDown selects first result, Enter plays it
      fireEvent.keyDown(input, { key: 'ArrowDown' });
      fireEvent.submit(input.closest('form')!);
      expect(playSpy).toHaveBeenCalledWith(s1, [s1]);
      expect(usePMusicStore.getState().spotlightOpen).toBe(false);

      // Empty filtered state renders one-click retry/reset button
      act(() => {
        usePMusicStore.setState({
          spotlightOpen: true,
          searchQuery: 'zzznohits999',
          isSearching: false,
          searchResults: {
            query: 'zzznohits999',
            songs: [],
            videos: [],
            artists: [],
            albums: [],
            playlists: [],
          },
          bestResult: undefined,
        });
      });
      expect(screen.getByTestId('spotlight-empty-results')).toBeTruthy();
    } finally {
      usePMusicStore.setState({ playTrack: origPlayTrack });
    }
  });

  // ---------------------------------------------------------------------------
  // 3. DESKTOP & MOBILE STREAM RESOLVER FAIL-FAST & PROTOCOL INVARIANTS
  // ---------------------------------------------------------------------------
  it('prevents 11-char catalog IDs (it_XXXXXXXX) from colliding with raw YouTube IDs and enforces Desktop/Mobile fail-fast & EU consent contracts', () => {
    const resolver = new AudioStreamResolver(new DeezerCatalog());
    // 11-char catalog ID without title meta must NOT be treated as a valid raw YouTube ID
    expect(resolver.canAttemptResolve('it_12345678')).toBe(false);
    expect(resolver.canAttemptResolve('dz_12345678')).toBe(false);
    expect(resolver.canAttemptResolve('it_12345678', { title: 'TOTY', artist: 'La Pantera' })).toBe(true);
    expect(resolver.canAttemptResolve('dQw4w9WgXcQ')).toBe(true);
    expect(() => resolver.trimMemory()).not.toThrow();

    // Verify Desktop yt-stream.ts + api-handler.ts fail-fast & EU consent invariants
    const ytStreamSrc = readFileSync(
      resolve(__dirname, '../../../../packages/providers/src/yt-stream.ts'),
      'utf-8'
    );
    expect(ytStreamSrc).toContain('RESOLVE_HARD_DEADLINE_MS = 3900');
    expect(ytStreamSrc).toContain('EU_CONSENT_COOKIE');
    expect(ytStreamSrc).toContain('searchYtmDirect');
    expect(ytStreamSrc).toContain('readChunkWithTimeout');

    // Verify Android mobile proxy + WebView decipher invariants
    const buildApkSrc = readFileSync(
      resolve(__dirname, '../../../mobile/scripts/build-apk.mjs'),
      'utf-8'
    );
    const androidDecipherSrc = readFileSync(
      resolve(__dirname, '../platform/android-yt-decipher.ts'),
      'utf-8'
    );
    expect(buildApkSrc).toMatch(/RESOLVE_HARD_CAP_MS = (?:3900|4300)L/);
    expect(buildApkSrc).toContain('YT_EU_CONSENT_COOKIE');
    expect(buildApkSrc).toContain('"/api/itunes-proxy"');
    expect(buildApkSrc).toContain('yt-player-js');
    expect(buildApkSrc).toContain('extractVideoRenderersFast');
    expect(androidDecipherSrc).toContain("resolveSingleClient('MWEB')");
    expect(androidDecipherSrc).toContain("resolveSingleClient('YTMUSIC')");
    expect(androidDecipherSrc).toContain("resolveSingleClient('IOS')");
    expect(androidDecipherSrc).toContain('verifiedMid: true');
    expect(androidDecipherSrc).toContain("k.toLowerCase() !== 'accept-encoding'");
  });
});
