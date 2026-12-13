// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ArtistDetail, SearchResultBundle, Track } from '@pmusic/core';
import { DeezerCatalog, YouTubeMusicProvider } from '@pmusic/providers';
import { RecommendationEngine } from '@pmusic/recommendations';
import {
  dedupeReleaseNotifications,
  type ReleaseNotificationItem,
} from '../utils/release-notifications.ts';
import { areTracksDuplicate, findPlaylistDuplicates } from '../utils/playlist-tools.ts';
import { DetailViewPanel } from '../components/Screens.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { APP_VERSION } from '../utils/app-updater.ts';

function makeTrack(
  id: string,
  title: string,
  artist: string,
  durationSec = 185,
  albumName?: string
): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${artist}`, name: artist }],
    ...(albumName ? { album: { id: `al-${id}`, name: albumName } } : {}),
    durationSec,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${id}/250x250-000000-80-0-0.jpg`,
    source: 'ytmusic',
  };
}

describe('v0.36.31: Windows SMTC identity, notif dedup, fav artist banners, remix/duration dups, artist EPs, heavy-lib Daily Discover & multi-catalog search', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('wires Tauri souvlaki SMTC identity ("pMusic") and disables Chromium HardwareMediaKeyHandling', () => {
    const tauriConfSrc = readFileSync(
      resolve(__dirname, '../../../desktop-tauri/src-tauri/tauri.conf.json'),
      'utf-8'
    );
    expect(tauriConfSrc).toContain('--disable-features=HardwareMediaKeyHandling');

    const cargoSrc = readFileSync(
      resolve(__dirname, '../../../desktop-tauri/src-tauri/Cargo.toml'),
      'utf-8'
    );
    expect(cargoSrc).toContain('souvlaki = "0.9"');
    expect(cargoSrc).toContain('raw-window-handle = "0.6"');

    const libRsSrc = readFileSync(
      resolve(__dirname, '../../../desktop-tauri/src-tauri/src/lib.rs'),
      'utf-8'
    );
    expect(libRsSrc).toContain('display_name: "pMusic"');
    expect(libRsSrc).toContain('fn update_media_session');
    expect(libRsSrc).toContain('__pmusicNativeMediaAction');

    const bridgeSrc = readFileSync(
      resolve(__dirname, '../platform/web-bridge.ts'),
      'utf-8'
    );
    expect(bridgeSrc).toContain("tauriInvoke('update_media_session'");

    expect(APP_VERSION).toBe('0.36.39');
    const buildApkSrc = readFileSync(
      resolve(__dirname, '../../../mobile/scripts/build-apk.mjs'),
      'utf-8'
    );
    expect(buildApkSrc).toContain('android:versionCode=$1142"');
    expect(buildApkSrc).toContain('android:versionName="0.36.39"');
  });

  it('deduplicates collaboration release notifications into a single merged item', () => {
    const baseCov = 'https://cdn-images.dzcdn.net/images/cover/abcdef1234567890abcdef1234567890/500x500-000000-80-0-0.jpg';
    const items: ReleaseNotificationItem[] = [
      {
        id: 'dz-al:999001:2026-11-19',
        artistName: 'Myke Towers',
        artistId: '1',
        title: 'Tremendo Desastre',
        albumId: '999001',
        coverUrl: baseCov,
        releaseDate: '2026-11-19',
        recordType: 'single',
        detectedAt: '2026-11-19T12:00:00Z',
        read: false,
      },
      {
        id: 'dz-al:999002:2026-11-19',
        artistName: 'Rauw Alejandro',
        artistId: '2',
        title: 'Tremendo Desastre (feat. Myke Towers)',
        albumId: '999002',
        coverUrl: baseCov,
        releaseDate: '2026-11-19',
        recordType: 'single',
        detectedAt: '2026-11-19T12:05:00Z',
        read: false,
      },
    ];

    const deduped = dedupeReleaseNotifications(items);
    expect(deduped).toHaveLength(1);
    expect(deduped[0]!.artistName).toBe('Myke Towers, Rauw Alejandro');
  });

  it('uses HomeArtistBannerImg with no-referrer, candidate fallback & zero broken alt text', () => {
    const screensSrc = readFileSync(resolve(__dirname, '../components/Screens.tsx'), 'utf-8');
    expect(screensSrc).toContain('HomeArtistBannerImg');
    expect(screensSrc).toContain('referrerPolicy="no-referrer"');
    expect(screensSrc).toContain('artistCards.slice(0, 12)');
    expect(screensSrc).toContain('home-artist-banner-fallback-bg');
  });

  it('does not flag Range Rover vs Range Rover (Remix) or >8s different durations as duplicates', () => {
    const original = makeTrack('rr-1', 'Range Rover', 'Cruzzi', 185, 'Range Rover');
    const remixInTitle = makeTrack('rr-2', 'Range Rover (Remix)', 'Cruzzi', 245, 'Range Rover (Remix)');
    const remixInAlbum = makeTrack('rr-3', 'Range Rover', 'Cruzzi', 242, 'Range Rover (Remix)');
    const diffDurationSameTitle = makeTrack('rr-4', 'Range Rover', 'Cruzzi', 245, 'Range Rover');
    const exactDup = makeTrack('rr-5', 'Range Rover', 'Cruzzi', 186, 'Range Rover');

    expect(areTracksDuplicate(original, remixInTitle)).toBe(false);
    expect(areTracksDuplicate(original, remixInAlbum)).toBe(false);
    expect(areTracksDuplicate(original, diffDurationSameTitle)).toBe(false);
    expect(areTracksDuplicate(original, exactDup)).toBe(true);

    const scan = findPlaylistDuplicates([original, remixInTitle, diffDurationSameTitle, exactDup]);
    expect(scan.duplicateCount).toBe(1);
    expect(scan.uniqueTracks.map((t) => t.id)).toEqual(['rr-1', 'rr-2', 'rr-4']);
  });

  it('promotes multi-track singles (>1 track) to EP and renders separate EPs discography filter tab', () => {
    const epAlbum: any = {
      id: 'ep-1',
      title: 'TA FÁCIL',
      artists: [{ id: 'ar-1', name: 'La Pantera' }],
      year: 2026,
      releaseDate: '2026-10-01',
      recordType: 'ep',
      trackCount: 7,
      thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/ep1111/500x500-000000-80-0-0.jpg',
    };
    const multiTrackSinglePromoted: any = {
      id: 'ep-2',
      title: 'PACK DOBLE',
      artists: [{ id: 'ar-1', name: 'La Pantera' }],
      year: 2026,
      releaseDate: '2026-09-01',
      recordType: 'single',
      trackCount: 3,
      thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/ep2222/500x500-000000-80-0-0.jpg',
    };
    const pureSingle: any = {
      id: 'sg-1',
      title: 'TÓCATE SOLA',
      artists: [{ id: 'ar-1', name: 'La Pantera' }],
      year: 2026,
      releaseDate: '2026-08-01',
      recordType: 'single',
      trackCount: 1,
      thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/sg1111/500x500-000000-80-0-0.jpg',
    };

    const artistDetail: ArtistDetail = {
      artist: { id: 'ar-1', name: 'La Pantera', thumbnailUrl: epAlbum.thumbnailUrl },
      topSongs: [makeTrack('top-1', 'Cayó La Noche', 'La Pantera', 210)],
      albums: [
        {
          id: 'al-1',
          title: 'LOS QUE NO FALLAN',
          artists: [{ id: 'ar-1', name: 'La Pantera' }],
          year: 2025,
          releaseDate: '2025-05-01',
          recordType: 'album',
          trackCount: 14,
          thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/al1111/500x500-000000-80-0-0.jpg',
        },
      ],
      singles: [epAlbum, multiTrackSinglePromoted, pureSingle],
      relatedArtists: [],
    };

    usePMusicStore.setState({
      activeDetailView: { kind: 'artist', data: artistDetail, isLoading: false, transitionKey: 'ar-1' },
    });

    render(<DetailViewPanel />);

    const discoSection = screen.getByRole('heading', { name: 'Discografía' }).closest('section')!;
    const epsTab = within(discoSection).getByRole('tab', { name: 'EPs' });
    const singlesTab = within(discoSection).getByRole('tab', { name: 'Sencillos' });
    expect(epsTab).toBeDefined();
    expect(singlesTab).toBeDefined();

    fireEvent.click(epsTab);
    expect(within(discoSection).getAllByText('TA FÁCIL').length).toBeGreaterThan(0);
    expect(within(discoSection).getAllByText('PACK DOBLE').length).toBeGreaterThan(0);
    expect(within(discoSection).queryByText('TÓCATE SOLA')).toBeNull();

    fireEvent.click(singlesTab);
    expect(within(discoSection).getAllByText('TÓCATE SOLA').length).toBeGreaterThan(0);
    expect(within(discoSection).queryByText('TA FÁCIL')).toBeNull();
  });

  it('populates non-empty Daily Discover even for heavy playlists with 1,850 owned tracks', async () => {
    const owned: Track[] = [];
    for (let i = 0; i < 1850; i++) {
      owned.push(makeTrack(`own-${i}`, `Owned Track ${i}`, `OwnedArtist${i % 25}`, 190));
    }

    const freshHomeTracks: Track[] = Array.from({ length: 45 }, (_, i) =>
      makeTrack(`fresh-${i}`, `Discovery Gem ${i}`, `EmergingArtist${i}`, 205)
    );

    const engine = new RecommendationEngine({
      musicProvider: {
        search: async (q) => ({
          query: q,
          songs: [makeTrack(`search-${q}`, `${q} Hit`, `Emerg_${q}`, 195)],
          videos: [],
          artists: [],
          albums: [],
          playlists: [],
        }),
        getHomeFeed: async () => ({
          moods: ['Para ti'],
          shelves: [{ title: 'Novedades', items: freshHomeTracks }],
        }),
        getUpNext: async () => [],
        getRelated: async () => ({ tracks: [], artists: [], playlists: [] }),
        getArtist: async (_id, _sig, hint) => ({
          artist: { id: `art-${hint?.name ?? 'x'}`, name: hint?.name ?? 'Art', thumbnailUrl: '' },
          topSongs: [owned[0]!, owned[1]!],
          albums: [],
          singles: [],
          relatedArtists: Array.from({ length: 6 }, (_, idx) => ({
            id: `rel-${idx}`,
            name: `EmergingArtist${idx}`,
            thumbnailUrl: '',
          })),
        }),
      },
    });
    engine.setUserLibraryContext({ libraryTracks: owned, likedTracks: owned.slice(0, 30) });

    const shelves = await engine.buildHomeShelves();
    const mixesShelf = shelves.find((s) => s.kind === 'mixes_for_you');
    const dailyDiscover = mixesShelf?.mixes?.find((m) => m.id === 'mix_daily_discover');
    expect(dailyDiscover).toBeDefined();
    expect(dailyDiscover!.tracks.length).toBeGreaterThan(0);
    const ownedIds = new Set(owned.map((t) => t.id));
    for (const tr of dailyDiscover!.tracks) {
      expect(ownedIds.has(tr.id)).toBe(false);
    }
  });

  it('penalizes karaoke covers and merges fallback catalog results when primary Deezer search misses famous tracks', async () => {
    const dzFetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('itunes.apple.com/search')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                trackId: 888111,
                trackName: 'Blinding Lights',
                artistName: 'The Weeknd',
                collectionName: 'After Hours',
                artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/x/100x100bb.jpg',
                trackTimeMillis: 200000,
                releaseDate: '2019-11-29T08:00:00Z',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      // Simulate Deezer returning only 1 low-quality karaoke cover
      if (url.includes('api.deezer.com/search')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 555001,
                title: 'Blinding Lights (Karaoke Version)',
                title_short: 'Blinding Lights (Karaoke Version)',
                duration: 200,
                rank: 500,
                artist: { id: 99, name: 'Karaoke Star' },
                album: { id: 88, title: 'Karaoke Tribute', cover_medium: 'https://cdn-images.dzcdn.net/images/cover/k1/250x250-000000-80-0-0.jpg' },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    });

    const dz = new DeezerCatalog(dzFetchMock as unknown as typeof fetch);
    const bundle = await dz.search('Blinding Lights', 'song');
    expect(bundle.songs.length).toBeGreaterThanOrEqual(2);
    expect(bundle.songs[0]!.title).toBe('Blinding Lights');
    expect(bundle.songs[0]!.artists[0]!.name).toBe('The Weeknd');

    const weakBundle: SearchResultBundle = {
      query: 'Blinding Lights',
      songs: [],
      videos: [],
      artists: [],
      albums: [],
      playlists: [],
    };
    const fakeCatalog = {
      search: vi.fn(async () => weakBundle),
    } as unknown as DeezerCatalog;
    const provider = new YouTubeMusicProvider({ enableLiveNetwork: true, catalog: fakeCatalog });
    (provider as unknown as { innertubePromise: Promise<unknown> }).innertubePromise = Promise.resolve({
      music: {
        search: vi.fn(async () => ({
          contents: [
            {
              contents: [
                {
                  video_id: 'yt_blinding_1',
                  title: 'Blinding Lights',
                  artists: [{ name: 'The Weeknd', channel_id: 'UC_tw' }],
                  duration: { seconds: 201 },
                },
              ],
            },
          ],
        })),
      },
    });

    const ytRes = await provider.search('Blinding Lights', 'song');
    expect(ytRes.songs.some((s) => s.id === 'yt_blinding_1')).toBe(true);
  });
});
