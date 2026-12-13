// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ArtistDetail, Track } from '@pmusic/core';
import { DeezerCatalog } from '@pmusic/providers';
import { DetailViewPanel, TrackListRow } from '../components/Screens.tsx';
import { NowPlayingQueuePanel } from '../components/NowPlayingQueuePanel.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { ARTIST_DETAIL_PERSIST_KEY } from '../utils/editorial-cache.ts';
import { APP_VERSION } from '../utils/app-updater.ts';

function makeTrack(
  id: string,
  title: string,
  artist: string,
  opts?: {
    durationSec?: number;
    albumId?: string;
    albumName?: string;
    addedBy?: { uid: string; displayName: string };
  }
): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${artist}`, name: artist }],
    ...(opts?.albumName
      ? { album: { id: opts.albumId ?? `al-${id}`, name: opts.albumName } }
      : {}),
    durationSec: opts?.durationSec ?? 185,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${id}/250x250-000000-80-0-0.jpg`,
    source: 'ytmusic',
    ...(opts?.addedBy ? { addedBy: opts.addedBy } : {}),
  };
}

describe('v0.36.32: Track album links, reliable EP classification & cache bump, persistent discography tabs/controls & solo queue addedBy hiding', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('bumps version to 0.36.32 / versionCode 135 and bumps ARTIST_DETAIL_PERSIST_KEY to v2', () => {
    expect(APP_VERSION).toBe('0.36.39');
    expect(ARTIST_DETAIL_PERSIST_KEY).toBe('pmusic_artist_detail_cache_v2');

    const rootPkg = JSON.parse(
      readFileSync(resolve(__dirname, '../../../../package.json'), 'utf-8')
    );
    expect(rootPkg.version).toBe('0.36.39');

    const buildApkSrc = readFileSync(
      resolve(__dirname, '../../../mobile/scripts/build-apk.mjs'),
      'utf-8'
    );
    expect(buildApkSrc).toContain('android:versionCode=$1142"');
    expect(buildApkSrc).toContain('android:versionName="0.36.39"');
  });

  it('allows clicking and prefetching the album name inside TrackListRow', () => {
    const openAlbumSpy = vi.fn().mockResolvedValue(undefined);
    const prefetchAlbumSpy = vi.fn();

    usePMusicStore.setState({
      openAlbumDetail: openAlbumSpy as any,
      prefetchAlbumDetail: prefetchAlbumSpy as any,
    });

    const track = makeTrack('t-album-1', 'ONDE MI', 'La Pantera', {
      albumId: 'alb-stone-boy',
      albumName: 'STONE BOY EUROPA',
    });

    render(
      <TrackListRow
        track={track}
        index={0}
        queueContext={[track]}
      />
    );

    const albumBtn = screen.getByTestId('track-row-album-link');
    expect(albumBtn.textContent).toBe('STONE BOY EUROPA');

    fireEvent.mouseEnter(albumBtn);
    expect(prefetchAlbumSpy).toHaveBeenCalledWith('alb-stone-boy', {
      title: 'STONE BOY EUROPA',
      artist: 'La Pantera',
      thumbnailUrl: track.thumbnailUrl,
    });

    fireEvent.click(albumBtn);
    expect(openAlbumSpy).toHaveBeenCalledWith('alb-stone-boy', {
      title: 'STONE BOY EUROPA',
      artist: 'La Pantera',
      thumbnailUrl: track.thumbnailUrl,
    });
  });

  it('counts topSongs/appearances per album in DeezerCatalog.artist() and promotes multi-track releases to EP even without /album/:id', async () => {
    const sharedAlbum = {
      id: '991122',
      title: 'STONE BOY EUROPA',
      cover_medium: 'https://e-cdns-images.dzcdn.net/images/cover/a/250x250-000000-80-0-0.jpg',
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/artist/77/top')) {
        return new Response(
          JSON.stringify({
            data: [
              { id: '101', title: 'Nadie Never', duration: 137, artist: { id: '77', name: 'La Pantera' }, album: sharedAlbum },
              { id: '102', title: '2 Toxicoz :(', duration: 134, artist: { id: '77', name: 'La Pantera' }, album: sharedAlbum },
              { id: '103', title: 'ONDE MI', duration: 163, artist: { id: '77', name: 'La Pantera' }, album: sharedAlbum },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/artist/77/albums')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: '991122',
                title: 'STONE BOY EUROPA',
                record_type: 'single',
                release_date: '2026-04-10',
                cover_medium: sharedAlbum.cover_medium,
                fans: 5000,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/artist/77') && !url.includes('/related')) {
        return new Response(
          JSON.stringify({ id: '77', name: 'La Pantera', nb_fan: 50000, picture_xl: '' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/album/991122')) {
        return new Response('{}', { status: 404 });
      }
      if (url.includes('itunes.apple.com')) {
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    });

    const catalog = new DeezerCatalog(fetchMock as unknown as typeof fetch);
    const detail = await catalog.artist('dz_art:77');
    const stoneBoy = detail.singles.find((s) => s.title === 'STONE BOY EUROPA');
    expect(stoneBoy).toBeDefined();
    expect(stoneBoy?.recordType).toBe('ep');
    expect(stoneBoy?.trackCount).toBeGreaterThanOrEqual(3);
  });

  it('keeps all 4 discography categories (Todo, Álbumes, EPs, Sencillos), Ver todo/Carrusel, and arrows visible, and re-classifies EPs from albumTrackCountById/topSongs', () => {
    const artistDetail: ArtistDetail = {
      artist: {
        id: 'ar-pantera',
        name: 'La Pantera',
        thumbnailUrl: 'https://e-cdns-images.dzcdn.net/images/artist/a/250x250-000000-80-0-0.jpg',
      },
      topSongs: [
        makeTrack('ep-1', 'Nadie Never', 'La Pantera', { albumId: 'al-stone', albumName: 'STONE BOY EUROPA' }),
        makeTrack('ep-2', 'ONDE MI', 'La Pantera', { albumId: 'al-stone', albumName: 'STONE BOY EUROPA' }),
      ],
      appearances: [],
      albums: [
        {
          id: 'al-full-1',
          title: 'UNA SEMANA INCREÍBLE',
          artists: [{ id: 'ar-pantera', name: 'La Pantera' }],
          year: 2024,
          thumbnailUrl: 'https://e-cdns-images.dzcdn.net/images/cover/b/250x250-000000-80-0-0.jpg',
          recordType: 'album',
        },
      ],
      singles: [
        {
          id: 'al-stone',
          title: 'STONE BOY EUROPA',
          artists: [{ id: 'ar-pantera', name: 'La Pantera' }],
          year: 2026,
          thumbnailUrl: 'https://e-cdns-images.dzcdn.net/images/cover/c/250x250-000000-80-0-0.jpg',
          recordType: 'single',
        },
      ],
      relatedArtists: [],
    };

    usePMusicStore.setState({
      activeDetailView: { kind: 'artist', data: artistDetail, isLoading: false },
      albumTrackCountById: { 'al-stone': 6 },
    });

    render(<DetailViewPanel />);

    const tablist = screen.getByRole('tablist', { name: /Filtrar discografía/i });
    expect(within(tablist).getByRole('tab', { name: 'Todo' })).toBeTruthy();
    expect(within(tablist).getByRole('tab', { name: 'Álbumes' })).toBeTruthy();
    expect(within(tablist).getByRole('tab', { name: 'EPs' })).toBeTruthy();
    expect(within(tablist).getByRole('tab', { name: 'Sencillos' })).toBeTruthy();

    // Expand to grid — arrows and Carrusel button stay visible
    const expandBtn = screen.getByTestId('artist-disco-expand-btn');
    expect(expandBtn.textContent).toBe('Ver todo');
    fireEvent.click(expandBtn);
    expect(screen.getByTestId('artist-disco-full-grid')).toBeTruthy();
    expect(screen.getByTestId('artist-disco-expand-btn').textContent).toBe('Carrusel');
    expect(screen.getByTestId('artist-disco-scroll-left')).toBeTruthy();
    expect(screen.getByTestId('artist-disco-scroll-right')).toBeTruthy();

    // Switch to Álbumes (count === 1): Ver todo / Carrusel must NOT vanish!
    fireEvent.click(within(tablist).getByRole('tab', { name: 'Álbumes' }));
    expect(screen.getByTestId('artist-disco-expand-btn')).toBeTruthy();
    expect(screen.getByTestId('artist-disco-scroll-left')).toBeTruthy();
    expect(screen.getByTestId('artist-disco-scroll-right')).toBeTruthy();

    // EPs tab shows STONE BOY EUROPA promoted to EP
    fireEvent.click(within(tablist).getByRole('tab', { name: 'EPs' }));
    const grid = screen.getByTestId('artist-disco-full-grid');
    expect(within(grid).getByText('STONE BOY EUROPA')).toBeTruthy();
    expect(within(grid).queryByText('UNA SEMANA INCREÍBLE')).toBeNull();

    // Sencillos tab has 0 singles here, yet tab stays visible and renders clean empty state
    fireEvent.click(within(tablist).getByRole('tab', { name: 'Sencillos' }));
    expect(screen.getByTestId('artist-disco-empty')).toBeTruthy();
  });

  it('hides addedBy friend badges in QueueTrackRow when solo (not in an active Jam) and shows them during an active Jam', () => {
    const qTrack = makeTrack('q-1', 'TOO', 'La Pantera', {
      addedBy: { uid: 'u-danny', displayName: 'danny' },
    });

    usePMusicStore.setState({
      nowPlayingOpen: true,
      queue: [qTrack],
      queueIndex: 0,
      currentTrack: qTrack,
      activeJamSession: null,
    });

    const { rerender } = render(<NowPlayingQueuePanel />);
    // Solo: addedBy badge ("danny") must NOT be rendered anywhere in the queue rows
    // First add a second queued item so QueueTrackRow actually renders "Siguiente"
    const nextTrack = makeTrack('q-2', 'RETRICA', 'Lucho RK', {
      addedBy: { uid: 'u-danny', displayName: 'danny' },
    });
    usePMusicStore.setState({
      queue: [qTrack, nextTrack],
      queueIndex: 0,
      currentTrack: qTrack,
      activeJamSession: null,
    });
    rerender(<NowPlayingQueuePanel />);
    expect(screen.queryByText('danny')).toBeNull();

    // Active Jam: addedBy badge ("danny") becomes visible
    usePMusicStore.setState({
      activeJamSession: {
        active: true,
        code: 'JAM123',
        hostUid: 'u-pablo',
        hostName: 'Pablete88',
        participants: [],
        queue: [],
        currentTrack: null,
        isPlaying: true,
        positionSec: 0,
        updatedAt: Date.now(),
      } as any,
    });
    rerender(<NowPlayingQueuePanel />);
    expect(screen.getAllByText('danny').length).toBeGreaterThanOrEqual(1);
  });
});
