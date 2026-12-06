// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { SearchResultBundle, Track } from '@pmusic/core';
import { HttpProxyMusicProvider } from '@pmusic/providers';
import {
  mergeSearchBundles,
  preferExactArtistTopResult,
} from '../utils/instant-search.ts';
import {
  matchTrackToDriveFlac,
  type DriveFlacEntry,
} from '../services/google-drive-flac.ts';
import {
  LAST_PLAYBACK_STORAGE_KEY,
  readLastPlaybackSnapshot,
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

describe('v0.36.1 artist top result, stable search, restore & UI', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.removeItem(LAST_PLAYBACK_STORAGE_KEY);
    usePMusicStore.setState({
      spotlightOpen: false,
      searchQuery: '',
      searchScope: 'Todo',
      isSearching: false,
      bestResult: undefined,
      autocompleteSuggestions: [],
    });
  });

  it('always promotes an exact artist match ("La Pantera") to Mejor resultado even when a song matches the query', () => {
    const panteraArtist = {
      id: 'art-pantera',
      name: 'La Pantera',
      thumbnailUrl: 'https://img.example.invalid/pantera.jpg',
    };
    const sameNameSong = makeTrack('trk-same', 'La Pantera', 'La Pantera');
    const cayoSong = makeTrack('trk-cayo', 'Cayó La Noche', 'La Pantera');

    const top = preferExactArtistTopResult('la pantera', {
      artists: [panteraArtist],
      songs: [cayoSong, sameNameSong],
      topResult: { kind: 'song', item: cayoSong },
    });
    expect(top).toEqual({ kind: 'artist', item: panteraArtist });

    const prefixTop = preferExactArtistTopResult('la pant', {
      artists: [panteraArtist],
      songs: [cayoSong],
      topResult: { kind: 'song', item: cayoSong },
    });
    expect(prefixTop).toEqual({ kind: 'artist', item: panteraArtist });
  });

  it('keeps instant local songs anchored first when remote results arrive (zero-jump search merge)', () => {
    const localSong1 = makeTrack('loc-1', 'Cayó La Noche', 'La Pantera');
    localSong1.thumbnailUrl = '';
    const localSong2 = makeTrack('loc-2', 'DOGGY', 'La Pantera');
    const remoteSong2 = makeTrack('loc-2', 'DOGGY', 'La Pantera');
    remoteSong2.thumbnailHighUrl = 'https://img.example.invalid/doggy-hd.jpg';
    const remoteSongNew = makeTrack('rem-3', 'TOO', 'La Pantera');

    const merged = mergeSearchBundles(
      {
        query: 'la pantera',
        topResult: {
          kind: 'artist',
          item: { id: 'art-1', name: 'La Pantera', thumbnailUrl: '' },
        },
        songs: [localSong1, localSong2],
        videos: [],
        artists: [{ id: 'art-1', name: 'La Pantera', thumbnailUrl: '' }],
        albums: [],
        playlists: [],
      },
      {
        query: 'la pantera',
        topResult: { kind: 'song', item: remoteSongNew },
        songs: [remoteSongNew, remoteSong2],
        videos: [],
        artists: [{ id: 'art-dz-1', name: 'La Pantera', thumbnailUrl: 'https://img.example.invalid/p.jpg' }],
        albums: [],
        playlists: [],
      }
    );

    expect(merged.songs.map((s) => s.id)).toEqual(['loc-1', 'loc-2', 'rem-3']);
    expect(merged.songs[1]?.thumbnailHighUrl).toBe('https://img.example.invalid/doggy-hd.jpg');
    expect(merged.topResult?.kind).toBe('artist');
    expect((merged.topResult?.item as { thumbnailUrl: string }).thumbnailUrl).toBe(
      'https://img.example.invalid/p.jpg'
    );
  });

  it('keeps visible instant hits at top in setSearchQuery without jumping when remote resolves', async () => {
    const likedTrack = makeTrack('dz:777', 'DOGGY', 'La Pantera');
    usePMusicStore.setState({
      likedTracks: [{ trackId: likedTrack.id, track: likedTrack, likedAt: new Date().toISOString() }],
      favoriteArtists: [
        { artistId: 'art-pantera', artistName: 'La Pantera', likedAt: new Date().toISOString() },
      ],
      playHistory: [],
      playlists: [],
      homeShelves: [],
    });

    const remoteTrack = makeTrack('dz:888', 'Otro Tema', 'Artista X');
    let preRemoteIds: string[] = [];
    vi.spyOn(HttpProxyMusicProvider.prototype, 'search').mockImplementation(async () => {
      preRemoteIds = usePMusicStore.getState().searchResults.songs.map((s) => s.id);
      return {
        query: 'la pantera',
        topResult: { kind: 'song', item: remoteTrack },
        songs: [remoteTrack, likedTrack],
        videos: [],
        artists: [{ id: 'art-pantera', name: 'La Pantera', thumbnailUrl: 'https://cdn/p.jpg' }],
        albums: [],
        playlists: [],
      };
    });

    await usePMusicStore.getState().setSearchQuery('la pantera', true);
    const st = usePMusicStore.getState();
    const afterIds = st.searchResults.songs.map((s) => s.id);
    expect(st.autocompleteSuggestions).toEqual([]);
    expect(st.bestResult?.kind).toBe('artist');
    expect(st.bestResult?.kind === 'artist' ? st.bestResult.item.name : '').toBe('La Pantera');
    expect(preRemoteIds.length).toBeGreaterThan(0);
    expect(afterIds.slice(0, preRemoteIds.length)).toEqual(preRemoteIds);
    expect(afterIds.indexOf('dz:777')).toBeGreaterThanOrEqual(0);
    expect(afterIds.indexOf('dz:777')).toBeLessThan(afterIds.indexOf('dz:888'));
  });

  it('persists and restores the last played track snapshot instead of defaulting to Me Muevo Con Dios', () => {
    const lastTrack = makeTrack('dz:555', 'Cayó La Noche', 'La Pantera');
    const q = [lastTrack, makeTrack('dz:556', 'DOGGY', 'La Pantera')];
    writeLastPlaybackSnapshot(lastTrack, 47.5, q, 0);

    const snap = readLastPlaybackSnapshot();
    expect(snap).not.toBeNull();
    expect(snap?.track.id).toBe('dz:555');
    expect(snap?.track.title).toBe('Cayó La Noche');
    expect(snap?.positionSec).toBe(47.5);
    expect(snap?.queue.map((t) => t.id)).toEqual(['dz:555', 'dz:556']);
  });

  it('indexes Google Drive FLAC entries in O(1) via WeakMap without losing exact artist matches', () => {
    const entries: DriveFlacEntry[] = [];
    for (let i = 0; i < 500; i++) {
      entries.push({
        fileId: `file-${i}`,
        fileName: `Artist ${i} - Song ${i}.flac`,
        sizeBytes: 24_000_000,
        artist: `Artist ${i}`,
        title: `Song ${i}`,
        normalizedTitle: `song ${i}`,
        normalizedArtist: `artist ${i}`,
        normalizedKey: `artist ${i}::song ${i}`,
      });
    }
    entries.push({
      fileId: 'drive-cayo',
      fileName: 'La Pantera - Cayo La Noche.flac',
      sizeBytes: 28_000_000,
      artist: 'La Pantera',
      title: 'Cayó La Noche',
      normalizedTitle: 'cayo la noche',
      normalizedArtist: 'la pantera',
      normalizedKey: 'la pantera::cayo la noche',
    });

    const hit = matchTrackToDriveFlac(
      makeTrack('dz:1', 'Cayó La Noche', 'La Pantera'),
      entries
    );
    expect(hit?.fileId).toBe('drive-cayo');
  });

  it('removes quick suggestion pills from SpotlightSearchModal and renders refactored SearchScreen layout', () => {
    const s1 = makeTrack('trk-1', 'Cayó La Noche', 'La Pantera');
    const s2 = makeTrack('trk-2', 'DOGGY', 'La Pantera');
    const s3 = makeTrack('trk-3', 'TOO', 'La Pantera');
    const s4 = makeTrack('trk-4', 'GOUT', 'La Pantera');
    const s5 = makeTrack('trk-5', 'TONY STARK', 'La Pantera');
    const s6 = makeTrack('trk-6', 'NO ME GUILLO v2', 'La Pantera');
    const artist = {
      id: 'ar-pantera',
      name: 'La Pantera',
      thumbnailUrl: 'https://img.example.invalid/p.jpg',
    };
    const bundle: SearchResultBundle = {
      query: 'la pantera',
      topResult: { kind: 'artist', item: artist },
      songs: [s1, s2, s3, s4, s5, s6],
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
      autocompleteSuggestions: [{ text: 'SHARINGAN', kind: 'history', boostScore: 90 }],
    });

    const { rerender } = render(<SpotlightSearchModal />);
    expect(screen.queryByTestId('spotlight-autocomplete-chips')).toBeNull();
    expect(screen.getByTestId('best-result-card').textContent).toContain('La Pantera');

    usePMusicStore.setState({ spotlightOpen: false });
    rerender(<SearchScreen />);
    expect(screen.getByText('Canciones principales')).toBeTruthy();
    expect(screen.getByText('Más canciones')).toBeTruthy();
    expect(screen.getByTestId('best-result-card').textContent).toContain('La Pantera');
  });
});
