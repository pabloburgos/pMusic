// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { SearchResultBundle, Track } from '@pmusic/core';
import { AudioStreamResolver, DeezerCatalog } from '@pmusic/providers';
import {
  DEFAULT_NOW_PLAYING_CLEAN_PREFS,
  usePMusicStore,
} from '../store/usePMusicStore.ts';
import {
  parseArtistSubscribersCount,
  preferExactArtistTopResult,
} from '../utils/instant-search.ts';
import { NowPlayingSheet } from '../components/Overlays.tsx';

function makeTrack(id: string, title: string, artist: string): Track {
  return {
    id,
    title,
    artists: [{ id: '7524936', name: artist }],
    album: { id: '1140153961', name: 'FILIPENSES' },
    durationSec: 203,
    thumbnailUrl: 'https://img.example.invalid/thumb.jpg',
    thumbnailHighUrl: 'https://img.example.invalid/thumb-xl.jpg',
    source: 'ytmusic',
  };
}

describe('v0.36.4 single vs album stream sharing, ghost artist search fix & clean Now Playing mode', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      writable: true,
      value: null,
    });
    usePMusicStore.setState({
      nowPlayingOpen: false,
      nowPlayingTab: 'Portada',
      eqSheetOpen: false,
      djPopoverOpen: false,
      nowPlayingCleanPrefs: { ...DEFAULT_NOW_PLAYING_CLEAN_PREFS },
    });
  });

  it('shares verified videoIds across single and album editions and blacklists failing videoIds when fresh=true', async () => {
    const catalog = new DeezerCatalog();
    const resolver = new AudioStreamResolver(catalog);
    const anyResolver = resolver as any;

    const fakePlayerRes = (url: string) => ({
      url,
      mime: 'audio/mp4',
      source: 'youtube-full' as const,
      expiresAt: Date.now() + 60_000,
    });

    const directSpy = vi
      .spyOn(anyResolver, 'resolveDirectInnerTubePlayer')
      .mockImplementation(async (vid: unknown) =>
        String(vid) === 'workCand001' ? fakePlayerRes('https://cdn.example.invalid/work1') : null
      );

    const fakeYt = {
      music: {
        search: vi.fn(async () => ({
          contents: [
            {
              contents: [
                {
                  id: 'badCand0001',
                  title: 'DOGGY',
                  artists: [{ name: 'La Pantera' }, { name: 'Quevedo' }],
                  duration: { seconds: 203 },
                },
                {
                  id: 'workCand001',
                  title: 'DOGGY',
                  artists: [{ name: 'La Pantera' }, { name: 'Quevedo' }],
                  duration: { seconds: 203 },
                },
              ],
            },
          ],
        })),
      },
      search: vi.fn(async () => ({ videos: [] })),
    };

    vi.spyOn(anyResolver, 'yt').mockResolvedValue(fakeYt);
    vi.spyOn(anyResolver, 'decipherVideo').mockImplementation(async (_yt: unknown, vid: unknown) => {
      const vidStr = String(vid);
      if (vidStr === 'workCand001') return fakePlayerRes('https://cdn.example.invalid/work1');
      if (vidStr === 'bkpCand0002') return fakePlayerRes('https://cdn.example.invalid/backup2');
      return null;
    });

    // 1. Resolve Album edition of DOGGY
    const albumResolved = await resolver.resolve('dz:4395328871', {
      title: 'DOGGY',
      artist: 'La Pantera, Quevedo',
      durationSec: 203,
      quality: 'high',
    });
    expect(albumResolved?.url).toBe('https://cdn.example.invalid/work1');
    expect(fakeYt.music.search).toHaveBeenCalledTimes(1);

    // 2. Resolving Single edition (different Deezer ID) reuses cached videoId without re-searching!
    const singleResolved = await resolver.resolve('dz:4366542101', {
      title: 'DOGGY',
      artist: 'La Pantera, Quevedo',
      durationSec: 203,
      quality: 'high',
    });
    expect(singleResolved?.url).toBe('https://cdn.example.invalid/work1');
    expect(directSpy).toHaveBeenCalledWith('workCand001', 203, 'high', undefined);
    expect(fakeYt.music.search).toHaveBeenCalledTimes(1);

    // 3. When retried with fresh=true because that stream failed at runtime, blacklists workCand001 and resolves bkpCand0002
    (fakeYt.music.search as any).mockResolvedValueOnce({
      contents: [
        {
          contents: [
            {
              id: 'workCand001',
              title: 'DOGGY',
              artists: [{ name: 'La Pantera' }, { name: 'Quevedo' }],
              duration: { seconds: 203 },
            },
            {
              id: 'bkpCand0002',
              title: 'DOGGY (Audio)',
              artists: [{ name: 'La Pantera' }],
              duration: { seconds: 203 },
            },
          ],
        },
      ],
    });
    const freshResolved = await resolver.resolve('dz:4366542101', {
      title: 'DOGGY',
      artist: 'La Pantera, Quevedo',
      durationSec: 203,
      quality: 'medium',
      fresh: true,
    });
    expect(freshResolved?.url).toBe('https://cdn.example.invalid/backup2');
  });

  it('prevents 0-fan ghost artist profiles (e.g. Queve) from beating major prefix artists (Quevedo) or stealing YTM visuals', async () => {
    expect(parseArtistSubscribersCount('306.000 fans')).toBe(306_000);
    expect(parseArtistSubscribersCount('20,4 M usuarios mensuales')).toBe(20_400_000);
    expect(parseArtistSubscribersCount('820 mil suscriptores')).toBe(820_000);

    const ghostQueve = {
      id: '59066172',
      name: 'Queve',
      thumbnailUrl: 'https://img.example.invalid/empty.jpg',
    };
    const realQuevedo = {
      id: '6705223',
      name: 'Quevedo',
      thumbnailUrl: 'https://img.example.invalid/quevedo.jpg',
      subscribersText: '306.000 fans',
    };

    const bundle: Pick<SearchResultBundle, 'artists' | 'songs' | 'topResult'> = {
      artists: [ghostQueve, realQuevedo],
      songs: [
        makeTrack('dz:1', 'Cayó La Noche', 'Quevedo'),
        makeTrack('dz:2', 'PLAYA DEL INGLÉS', 'Quevedo'),
      ],
      topResult: { kind: 'artist', item: ghostQueve },
    };

    const picked = preferExactArtistTopResult('queve', bundle, bundle.topResult);
    expect(picked?.kind).toBe('artist');
    expect(picked?.kind === 'artist' && picked.item.id).toBe('6705223');
    expect(picked?.kind === 'artist' && picked.item.name).toBe('Quevedo');

    // Verify YTMusic visuals lookup does not attach Quevedo's profile onto "Queve"
    const mockFetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        contents: [
          {
            musicResponsiveListItemRenderer: {
              navigationEndpoint: { browseEndpoint: { browseId: 'UCquevedo' } },
              flexColumns: [
                {
                  musicResponsiveListItemFlexColumnRenderer: {
                    text: { runs: [{ text: 'Quevedo' }] },
                  },
                },
                {
                  musicResponsiveListItemFlexColumnRenderer: {
                    text: { runs: [{ text: 'Artista • 20,4 M usuarios mensuales' }] },
                  },
                },
              ],
            },
          },
        ],
      }),
    }));
    const cat = new DeezerCatalog(mockFetch as unknown as typeof fetch);
    const visuals = await (cat as any).fetchYtMusicArtistVisuals('Queve');
    expect(visuals).toBeNull();
  });

  it('exits fullscreen when minimizing NowPlayingSheet and supports granular Modo solo música cover-hover layout', async () => {
    const exitFullscreenMock = vi.fn(async () => {
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        writable: true,
        value: null,
      });
    });
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      writable: true,
      value: document.documentElement,
    });
    (document as unknown as { exitFullscreen: () => Promise<void> }).exitFullscreen =
      exitFullscreenMock;

    const track = makeTrack('dz:4395328871', 'DOGGY', 'La Pantera');
    usePMusicStore.setState({
      nowPlayingOpen: true,
      nowPlayingTab: 'Portada',
      currentTrack: track,
      queue: [track],
      queueIndex: 0,
      isPlaying: true,
      nowPlayingCleanPrefs: { ...DEFAULT_NOW_PLAYING_CLEAN_PREFS },
    });

    const { rerender } = render(<NowPlayingSheet />);

    // 1. Standard mode: bottom progress section is present & fullscreen button at top-right
    expect(screen.getByTestId('np-bottom-progress-section')).toBeTruthy();
    const fsBtn = screen.getByTestId('toggle-real-fullscreen-btn');
    expect(fsBtn.parentElement?.className).toContain('ml-auto');

    // 2. Enable granular "Modo solo música"
    fireEvent.click(screen.getByTestId('np-clean-mode-btn'));
    expect(screen.getByTestId('nowplaying-clean-mode-popover')).toBeTruthy();
    fireEvent.click(screen.getByTestId('np-clean-master-switch'));

    rerender(<NowPlayingSheet />);
    expect(usePMusicStore.getState().nowPlayingCleanPrefs).toEqual({
      musicOnlyMode: true,
      autoHideTopBar: true,
      autoHidePlaybackGroup: true,
      autoHideBottomBar: true,
    });

    // Bottom progress section removed; centered showcase title + cover-hover overlay present
    expect(screen.queryByTestId('np-bottom-progress-section')).toBeNull();
    expect(screen.getByTestId('np-showcase-title').textContent).toBe('DOGGY');
    expect(screen.getByTestId('np-cover-hover-controls')).toBeTruthy();
    expect(screen.getByTestId('nowplaying-top-header').className).toContain('group/nptop');
    expect(screen.getByTestId('nowplaying-bottom-nav').className).toContain('group/npbottom');

    // Opening audio settings directly from cover-hover overlay works
    fireEvent.click(screen.getByTestId('np-cover-settings-btn'));
    expect(usePMusicStore.getState().eqSheetOpen).toBe(true);

    // 3. Clicking Minimize exits fullscreen and closes NowPlayingSheet
    fireEvent.click(screen.getByTestId('nowplaying-minimize-btn'));
    await waitFor(() => {
      expect(usePMusicStore.getState().nowPlayingOpen).toBe(false);
    });
    await waitFor(() => {
      expect(exitFullscreenMock).toHaveBeenCalled();
    });
  });
});
