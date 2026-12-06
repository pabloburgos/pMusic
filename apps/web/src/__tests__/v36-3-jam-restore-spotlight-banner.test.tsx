// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { SearchResultBundle, Track } from '@pmusic/core';
import {
  JAM_IDLE_TIMEOUT_MS,
  LAST_PLAYBACK_STORAGE_KEY,
  readLastPlaybackSnapshot,
  usePMusicStore,
  writeLastPlaybackSnapshot,
} from '../store/usePMusicStore.ts';
import {
  JAM_IDLE_CLOSE_MS,
  isJamSessionIdleExpired,
  type JamSessionRecord,
} from '../services/social-service.ts';
import { SpotlightSearchModal } from '../components/SpotlightSearchModal.tsx';
import { SearchScreen } from '../components/Screens.tsx';
import { formatCompactArtistListeners } from '../utils/artist-listeners.ts';

function makeTrack(id: string, title: string, artist: string): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${artist.toLowerCase()}`, name: artist }],
    durationSec: 205,
    thumbnailUrl: 'https://img.example.invalid/thumb.jpg',
    source: 'ytmusic',
  };
}

describe('v0.36.3 Jam 1h idle auto-close, disk vault track restore & thematic full-name artist banners', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.removeItem(LAST_PLAYBACK_STORAGE_KEY);
    delete (window as unknown as { pmusicDesktop?: unknown }).pmusicDesktop;
    usePMusicStore.setState({
      spotlightOpen: false,
      searchQuery: '',
      searchScope: 'Todo',
      isSearching: false,
      bestResult: undefined,
      artistHeroMetaById: {},
      activeJamRole: null,
      activeJamSession: null,
      activeJamCode: null,
    });
  });

  it('auto-closes idle Jams only after 1 full hour when nothing is playing', async () => {
    expect(JAM_IDLE_TIMEOUT_MS).toBe(60 * 60 * 1000);
    expect(JAM_IDLE_CLOSE_MS).toBe(60 * 60 * 1000);

    const baseJam: JamSessionRecord = {
      code: 'IDLE1H',
      hostUserId: 'host-1',
      hostName: 'Pablo',
      currentTrack: makeTrack('dz:10', 'Cayó La Noche', 'La Pantera'),
      queue: [],
      isPlaying: false,
      allowGuestDirectAdd: true,
      maxRequestsPerGuest: 0,
      active: true,
      updatedAt: new Date(1_000_000).toISOString(),
    };

    expect(isJamSessionIdleExpired(baseJam, 1_000_000 + 59 * 60 * 1000)).toBe(false);
    expect(isJamSessionIdleExpired(baseJam, 1_000_000 + 60 * 60 * 1000)).toBe(true);
    expect(
      isJamSessionIdleExpired({ ...baseJam, isPlaying: true }, 1_000_000 + 120 * 60 * 1000)
    ).toBe(false);

    const origLeaveOrEnd = usePMusicStore.getState().leaveOrEndJam;
    const leaveSpy = vi.fn(async () => {});
    const t0 = 5_000_000;
    act(() => {
      usePMusicStore.setState({
        activeJamRole: 'host',
        activeJamSession: {
          ...baseJam,
          updatedAt: new Date(t0).toISOString(),
        },
        isPlaying: false,
        leaveOrEndJam: leaveSpy,
      });
    });

    expect(await usePMusicStore.getState().checkJamIdleAutoEnd(t0)).toBe(false);
    expect(await usePMusicStore.getState().checkJamIdleAutoEnd(t0 + 59 * 60 * 1000)).toBe(false);
    expect(await usePMusicStore.getState().checkJamIdleAutoEnd(t0 + JAM_IDLE_TIMEOUT_MS)).toBe(true);
    expect(leaveSpy).toHaveBeenCalledTimes(1);

    usePMusicStore.setState({ leaveOrEndJam: origLeaveOrEnd });
  });

  it('ignores non-user-initiated fallback snapshot and restores last played track from desktop disk vault after task kill', async () => {
    const fallbackTrack = makeTrack('cc_me_muevo_01', 'Me Muevo Con Dios', 'Cruzzi');
    writeLastPlaybackSnapshot(fallbackTrack, 0, [fallbackTrack], 0);
    expect(localStorage.getItem(LAST_PLAYBACK_STORAGE_KEY)).toBeNull();

    // Poison localStorage manually with legacy un-flagged fallback snapshot
    localStorage.setItem(
      LAST_PLAYBACK_STORAGE_KEY,
      JSON.stringify({
        track: fallbackTrack,
        positionSec: 0,
        queue: [fallbackTrack],
        queueIndex: 0,
        savedAt: 100,
      })
    );
    expect(readLastPlaybackSnapshot()).toBeNull();

    const realTrack = makeTrack('dz:777', 'TOCASTE EL CIELO', 'La Pantera');
    const vaultPayload = JSON.stringify({
      track: realTrack,
      positionSec: 47,
      queue: [realTrack],
      queueIndex: 0,
      savedAt: Date.now(),
      userInitiated: true,
    });

    (window as unknown as { pmusicDesktop?: unknown }).pmusicDesktop = {
      runtime: 'electron',
      vaultGet: vi.fn(async (key: string) =>
        key === LAST_PLAYBACK_STORAGE_KEY ? vaultPayload : null
      ),
      vaultSet: vi.fn(async () => {}),
      readPrefsFile: vi.fn(async () => null),
      writePrefsFile: vi.fn(async () => {}),
    };

    usePMusicStore.setState({
      currentTrack: fallbackTrack,
      queue: [fallbackTrack],
      queueIndex: 0,
      positionSec: 0,
      isPlaying: false,
    });

    await act(async () => {
      await usePMusicStore.getState().initApp();
    });

    expect(usePMusicStore.getState().currentTrack.id).toBe('dz:777');
    expect(usePMusicStore.getState().currentTrack.title).toBe('TOCASTE EL CIELO');
    expect(usePMusicStore.getState().positionSec).toBe(47);
  });

  it('renders thematic artist banner, full non-truncated artist name & headphones listener badge in Spotlight and SearchScreen', () => {
    expect(formatCompactArtistListeners('2,6 M usuarios mensuales')).toBe('2,6 M');
    expect(formatCompactArtistListeners('7553 fans')).toBe('7553');
    expect(formatCompactArtistListeners('Perfil oficial')).toBeNull();

    const artist = {
      id: 'art-pantera-full',
      name: 'La Pantera De Canarias Extended',
      thumbnailUrl: 'https://img.example.invalid/avatar.jpg',
    };
    const song = makeTrack('dz:21', 'Cayó La Noche', artist.name);
    const bundle: SearchResultBundle = {
      query: 'la pantera',
      topResult: { kind: 'artist', item: artist },
      songs: [song],
      videos: [],
      artists: [artist],
      albums: [],
      playlists: [],
    };

    usePMusicStore.setState({
      spotlightOpen: true,
      searchQuery: 'la pantera',
      searchScope: 'Todo',
      searchResults: bundle,
      bestResult: { kind: 'artist', item: artist },
      artistHeroMetaById: {
        'art-pantera-full': {
          bannerUrl: 'https://img.example.invalid/spotlight-banner-hero.jpg',
          subscribersText: '2,6 M usuarios mensuales',
          topSong: song,
        },
      },
    });

    const { unmount } = render(<SpotlightSearchModal />);
    const spotBanner = screen.getByTestId('spotlight-best-artist-banner') as HTMLImageElement;
    expect(spotBanner.src).toContain('spotlight-banner-hero.jpg');
    const spotName = screen.getByTestId('spotlight-best-artist-name');
    expect(spotName.textContent).toBe(artist.name);
    expect(spotName.className).not.toContain('truncate');
    expect(screen.getByTestId('spotlight-artist-listeners-badge').textContent).toContain('2,6 M');

    unmount();
    usePMusicStore.setState({ spotlightOpen: false });
    render(<SearchScreen />);

    const searchName = screen.getByTestId('best-result-artist-name');
    expect(searchName.textContent).toBe(artist.name);
    expect(searchName.className).not.toContain('truncate');
    expect(screen.getByTestId('artist-listeners-badge').textContent).toContain('2,6 M');
  });
});
