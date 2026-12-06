// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { SearchResultBundle, Track } from '@pmusic/core';
import {
  LAST_PLAYBACK_STORAGE_KEY,
  usePMusicStore,
  writeLastPlaybackSnapshot,
} from '../store/usePMusicStore.ts';
import { SpotlightSearchModal } from '../components/SpotlightSearchModal.tsx';
import { SearchScreen } from '../components/Screens.tsx';

function makeTrack(id: string, title: string, artist: string): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${artist.toLowerCase()}`, name: artist }],
    durationSec: 195,
    thumbnailUrl: 'https://img.example.invalid/thumb.jpg',
    source: 'ytmusic',
  };
}

describe('v0.36.2 zero-lag typing, thematic artist banner & restored playback protection', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.removeItem(LAST_PLAYBACK_STORAGE_KEY);
    usePMusicStore.setState({
      spotlightOpen: false,
      searchQuery: '',
      searchScope: 'Todo',
      isSearching: false,
      bestResult: undefined,
      artistHeroMetaById: {},
    });
  });

  it('updates SearchScreen and SpotlightSearchModal inputs at 0ms without dropping rapid keystrokes', async () => {
    vi.useFakeTimers();
    const setSearchSpy = vi.fn(async () => {});
    const originalSetSearch = usePMusicStore.getState().setSearchQuery;
    usePMusicStore.setState({
      spotlightOpen: false,
      searchQuery: '',
      setSearchQuery: setSearchSpy,
    });

    const { rerender } = render(<SearchScreen />);
    const searchInput = screen.getByRole('searchbox') as HTMLInputElement;

    fireEvent.change(searchInput, { target: { value: 'l' } });
    fireEvent.change(searchInput, { target: { value: 'la ' } });
    fireEvent.change(searchInput, { target: { value: 'la pant' } });
    fireEvent.change(searchInput, { target: { value: 'la pantera' } });

    expect(searchInput.value).toBe('la pantera');
    expect(setSearchSpy).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(65);
    });
    expect(setSearchSpy).toHaveBeenCalledTimes(1);
    expect(setSearchSpy).toHaveBeenCalledWith('la pantera');

    usePMusicStore.setState({ spotlightOpen: true, searchQuery: '' });
    rerender(<SpotlightSearchModal />);
    const spotInput = screen.getByRole('searchbox') as HTMLInputElement;
    fireEvent.change(spotInput, { target: { value: 'cruz' } });
    fireEvent.change(spotInput, { target: { value: 'cruzzi' } });
    expect(spotInput.value).toBe('cruzzi');

    usePMusicStore.setState({ setSearchQuery: originalSetSearch });
  });

  it('renders a thematic full-bleed Artist Banner in SearchScreen using artistHeroMetaById', () => {
    const artist = {
      id: 'art-pantera',
      name: 'La Pantera',
      thumbnailUrl: 'https://img.example.invalid/avatar.jpg',
    };
    const song = makeTrack('dz:11', 'Cayó La Noche', 'La Pantera');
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
      spotlightOpen: false,
      searchQuery: 'la pantera',
      searchScope: 'Todo',
      searchResults: bundle,
      bestResult: { kind: 'artist', item: artist },
      artistHeroMetaById: {
        'art-pantera': {
          bannerUrl: 'https://img.example.invalid/la-pantera-wide-banner.jpg',
          subscribersText: '2,6 M usuarios mensuales',
          topSong: song,
        },
      },
    });

    render(<SearchScreen />);
    const bannerImg = screen.getByTestId('best-result-artist-banner') as HTMLImageElement;
    expect(bannerImg.src).toContain('la-pantera-wide-banner.jpg');
    expect(screen.getByTestId('best-result-card').textContent).toContain('2,6 M usuarios mensuales');
  });

  it('preserves restored last-played track instead of clobbering it during refreshHomeRecommendations', async () => {
    const restored = makeTrack('dz:999', 'Última Escuchada', 'Cruzzi');
    writeLastPlaybackSnapshot(restored, 34, [restored], 0);
    usePMusicStore.setState({
      currentTrack: restored,
      queue: [restored],
      queueIndex: 0,
      isPlaying: false,
    });

    await usePMusicStore.getState().refreshHomeRecommendations(false);
    expect(usePMusicStore.getState().currentTrack.id).toBe('dz:999');
  });
});
