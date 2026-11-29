// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { IMusicProvider, Track } from '@pmusic/core';
import {
  PlaylistImporter,
  fetchAnonymousSpotifyAccessToken,
  fetchSpotifyPathfinderPlaylist,
} from '@pmusic/providers';
import { VirtualizedTrackList } from '../components/VirtualizedTrackList.tsx';
import { DevicesConnectSheet, NowPlayingSheet } from '../components/Overlays.tsx';
import App from '../App.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';

function makeTrack(id: string, title = `Track ${id}`, artist = 'La Pantera', durationSec = 195): Track {
  return {
    id,
    title,
    artists: [{ id: `ar_${id}`, name: artist }],
    durationSec,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/abc123/250x250-000000-80-0-0.jpg',
    isExplicit: false,
    source: 'ytmusic',
  };
}

const initialTrack = makeTrack('t-v2416-init', 'Cangrinaje', 'Cruzzi', 195);
const origSeekTo = usePMusicStore.getState().seekTo;
const origSendRemoteDeviceCommand = usePMusicStore.getState().sendRemoteDeviceCommand;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
  act(() => {
    usePMusicStore.setState({
      seekTo: origSeekTo,
      sendRemoteDeviceCommand: origSendRemoteDeviceCommand,
      currentTrack: initialTrack,
      durationSec: 195,
      positionSec: 12,
      isPlaying: false,
      playerBarStyle: 'ambient-dock',
      nowPlayingOpen: false,
      devicesSheetOpen: false,
      onlineDevices: [],
      remoteControlledDeviceId: null,
      remoteDeviceSnapshot: null,
      remoteDeviceSnapshotsById: {},
      activeJamSession: null,
      activeJamRole: null,
      activeJamRequests: [],
      jamGuestAudioMode: 'local_and_host',
    });
  });
});

describe('pMusic v0.24.16 Virtualization, Spotify >100 Import, Connect Player, Realtime Jam & Scrub-on-Release', () => {
  it('renders only a windowed slice for 300-track playlists and shows shimmer skeletons during fast scroll', async () => {
    const tracks = Array.from({ length: 300 }, (_, idx) =>
      makeTrack(`vt-${idx}`, `Cancion ${idx + 1}`, 'Cruzzi')
    );

    const { container } = render(
      <div
        data-testid="scroll-parent"
        style={{ overflowY: 'auto', height: '660px' }}
      >
        <VirtualizedTrackList
          items={tracks}
          rowHeight={66}
          overscan={4}
          initialChunk={24}
          getKey={(item) => item.id}
          renderRow={(item) => <div data-testid="vt-row">{item.title}</div>}
          testId="vt-container"
        />
      </div>
    );

    // Must not mount all 300 rows upfront
    const initialRows = screen.getAllByTestId('vt-row');
    expect(initialRows.length).toBeLessThanOrEqual(24);
    expect(screen.getByTestId('virtual-bottom-spacer')).toBeTruthy();

    // Simulate fast scroll into unhydrated rows (> hydratedEnd)
    const scrollParent = screen.getByTestId('scroll-parent');
    const vtContainer = screen.getByTestId('vt-container');
    Object.defineProperty(scrollParent, 'clientHeight', { value: 660, configurable: true });
    Object.defineProperty(scrollParent, 'scrollTop', { value: 13200, configurable: true });
    scrollParent.getBoundingClientRect = () =>
      ({ top: 0, bottom: 660, left: 0, right: 800, width: 800, height: 660, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    vtContainer.getBoundingClientRect = () =>
      ({ top: -13200, bottom: 6600, left: 0, right: 800, width: 800, height: 19800, x: 0, y: -13200, toJSON: () => ({}) }) as DOMRect;

    await act(async () => {
      fireEvent.scroll(scrollParent);
      await new Promise((r) => setTimeout(r, 40));
    });

    const skeletons = container.querySelectorAll('[data-testid="track-row-skeleton"]');
    expect(skeletons.length).toBeGreaterThan(0);
  });

  it('extracts anonymous Spotify token, paginates >100 songs across Pathfinder v1/v2 with multi-artist credits, and survives individual match errors', async () => {
    const htmlWithToken = `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
      props: {
        pageProps: {
          state: {
            settings: {
              session: { accessToken: 'BQA_anonymous_webplayer_token_v2416' },
            },
          },
        },
      },
    })}</script></html>`;

    const tokFetch = vi.fn(async () => new Response(htmlWithToken, { status: 200 }));
    const anonToken = await fetchAnonymousSpotifyAccessToken(tokFetch as unknown as typeof fetch);
    expect(anonToken).toBe('BQA_anonymous_webplayer_token_v2416');

    // 250 tracks: page 0 via v1 GET (100), page 1 v1 returns 401 -> v2 POST succeeds (100), page 2 via v1 GET (50)
    const total = 250;
    const makePfPage = (offset: number, count: number) => ({
      data: {
        playlistV2: {
          name: 'Mega Canarias 250',
          ownerV2: { data: { name: 'Pablo' } },
          images: { items: [{ sources: [{ url: 'https://img.example/cover.jpg' }] }] },
          content: {
            totalCount: total,
            items: Array.from({ length: count }, (_, i) => {
              const n = offset + i + 1;
              return {
                uid: `uid-${n}`,
                itemV2: {
                  data: {
                    __typename: 'Track',
                    uri: `spotify:track:sp${n}`,
                    name: `Tema ${n}`,
                    trackDuration: { totalMilliseconds: 185000 },
                    artists: {
                      items: [
                        { profile: { name: 'La Pantera' } },
                        { profile: { name: 'Quevedo' } },
                      ],
                    },
                    albumOfTrack: {
                      coverArt: { sources: [{ url: 'https://img.example/t1.jpg' }] },
                    },
                  },
                },
              };
            }),
          },
        },
      },
    });

    const seenCalls: string[] = [];
    const pfFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      seenCalls.push(`${init?.method ?? 'GET'}:${url}`);
      if (url.includes('/pathfinder/v1/query')) {
        const match = /offset%22%3A(\d+)/.exec(url);
        const offset = match ? Number(match[1]) : 0;
        if (offset === 100) {
          return new Response('Unauthorized', { status: 401 });
        }
        const count = Math.min(100, total - offset);
        return new Response(JSON.stringify(makePfPage(offset, count)), { status: 200 });
      }
      if (url.includes('/pathfinder/v2/query') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        const offset = Number(body.variables?.offset ?? 0);
        const count = Math.min(100, total - offset);
        return new Response(JSON.stringify(makePfPage(offset, count)), { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    });

    const pfResult = await fetchSpotifyPathfinderPlaylist(
      '4rnleEAOdmFAbRcNCgZMpY',
      anonToken!,
      { fetchFn: pfFetch as unknown as typeof fetch, maxTracks: 1000 }
    );

    expect(pfResult).not.toBeNull();
    expect(pfResult!.tracks.length).toBe(250);
    expect(pfResult!.truncated).toBe(false);
    expect(pfResult!.tracks[0]?.artists).toEqual(['La Pantera', 'Quevedo']);
    expect(seenCalls.some((c) => c.startsWith('POST:https://api-partner.spotify.com/pathfinder/v2/query'))).toBe(true);

    // Individual lookup rejection must not abort batch import
    const searchMock = vi.fn(async (query: string) => {
      if (query.includes('Failing Track')) {
        throw new Error('Upstream transient 503');
      }
      const cleanTitle = query.replace(/\s+(La Pantera|Quevedo)$/i, '').trim();
      const artistName = query.includes('Quevedo') ? 'Quevedo' : 'La Pantera';
      const track = makeTrack(`ok-${query.slice(0, 6)}`, cleanTitle, artistName);
      return { query, songs: [track], videos: [], artists: [], albums: [], playlists: [] };
    });
    const fakeProvider: Pick<IMusicProvider, 'search' | 'getPlaylist' | 'getAlbum'> = {
      search: searchMock,
      getPlaylist: vi.fn(),
      getAlbum: vi.fn(),
    };
    const importer = new PlaylistImporter({ musicProvider: fakeProvider });
    const imported = await importer.importFromSourceTracks({
      name: 'Resilient Mix',
      sourcePlatform: 'spotify',
      sourceUrl: 'https://open.spotify.com/playlist/resilient',
      tracks: [
        { title: 'Good One', artists: ['La Pantera'] },
        { title: 'Failing Track', artists: ['Nobody'] },
        { title: 'Good Two', artists: ['Quevedo'] },
      ],
    });
    expect(imported.items.length).toBe(3);
    expect(imported.items[0]?.status).toBe('matched');
    expect(imported.items[1]?.status).toBe('unmatched');
    expect(imported.items[2]?.status).toBe('matched');
  });

  it('renders pMusic Connect player controls with live duration and commits remote seek only on pointerUp', async () => {
    const remoteCmdSpy = vi.fn().mockResolvedValue(undefined);

    act(() => {
      usePMusicStore.setState({
        sendRemoteDeviceCommand: remoteCmdSpy,
        devicesSheetOpen: true,
        selfDeviceId: 'dev-self',
        authState: { connected: true, userId: 'u-1', email: 'pablo@pmusic.es' },
        onlineDevices: [
          {
            device_id: 'dev-self',
            device_name: 'Este PC',
            platform: 'windows',
            is_active: true,
            is_playing: false,
            track_title: 'DOGGY',
            updated_at: Date.now(),
          },
          {
            device_id: 'peer-android',
            device_name: 'Pixel de Pablo',
            platform: 'android',
            is_active: false,
            is_playing: true,
            track_title: 'Cangrinaje — Cruzzi',
            updated_at: Date.now(),
          },
        ],
        remoteDeviceSnapshotsById: {
          'peer-android': {
            deviceId: 'peer-android',
            deviceName: 'Pixel de Pablo',
            trackTitle: 'Cangrinaje',
            trackArtist: 'Cruzzi',
            isPlaying: true,
            positionMs: 45_000,
            durationMs: 210_000,
            volume: 0.72,
            receivedAtMs: Date.now(),
          },
        },
      });
    });

    render(<DevicesConnectSheet />);

    const card = screen.getByTestId('connect-remote-player');
    expect(card.textContent).toContain('Cangrinaje');
    expect(card.textContent).toContain('Cruzzi');
    expect(card.textContent).toContain('3:30');

    expect(screen.getByLabelText('Anterior en Pixel de Pablo')).toBeTruthy();
    expect(screen.getByLabelText('Play/Pausa en Pixel de Pablo')).toBeTruthy();
    expect(screen.getByLabelText('Siguiente en Pixel de Pablo')).toBeTruthy();

    const seekbar = screen.getByTestId('connect-remote-seekbar') as HTMLInputElement;
    remoteCmdSpy.mockClear();

    fireEvent.change(seekbar, { target: { value: '120' } });
    // Scrubbing must not fire remote seek while dragging
    expect(remoteCmdSpy).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.pointerUp(seekbar);
    });

    expect(remoteCmdSpy).toHaveBeenCalledWith('peer-android', 'seek', undefined, 120_000);
  });

  it('uses deterministic pmusic-jam-room channel with clock calibration and preserves guest Play state under pending guard', async () => {
    const repoRoot = resolve(__dirname, '../../../../');
    const storeSrc = readFileSync(resolve(repoRoot, 'apps/web/src/store/usePMusicStore.ts'), 'utf-8');
    const guestSrc = readFileSync(resolve(repoRoot, 'apps/web/src/components/PublicJamGuestPage.tsx'), 'utf-8');

    expect(storeSrc).toContain('`pmusic-jam-room:${cleanCode}`');
    expect(guestSrc).toContain('`pmusic-jam-room:${cleanCode}`');
    expect(storeSrc).toContain('jamClockOffsetMs');
    expect(guestSrc).toContain('guestClockOffsetMsRef');
    expect(storeSrc).toContain('broadcastHostJamState({ forceSeek: true })');

    const t = makeTrack('t-jam-play', 'Cangrinaje', 'Cruzzi', 200);
    act(() => {
      usePMusicStore.setState({
        currentTrack: t,
        durationSec: 200,
        positionSec: 22,
        isPlaying: false,
        activeJamRole: 'guest',
        jamGuestAudioMode: 'local_and_host',
        activeJamSession: {
          code: 'LIVE16',
          hostUserId: 'host-u1',
          hostName: 'Pablo',
          currentTrack: t,
          queue: [t],
          isPlaying: false,
          allowGuestDirectAdd: true,
          allowGuestPlaybackControls: true,
          maxRequestsPerGuest: 0,
          active: true,
          updatedAt: new Date().toISOString(),
        },
      });
    });

    await act(async () => {
      await usePMusicStore.getState().togglePlayPause();
    });

    const st = usePMusicStore.getState();
    expect(st.isPlaying).toBe(true);
    expect(st.activeJamSession?.isPlaying).toBe(true);
  });

  it('previews seek position during drag and commits seekTo ONLY on pointer release across dock, classic, and NowPlaying seekbars', () => {
    const seekSpy = vi.fn();

    // 1. Desktop ambient-dock bar
    act(() => {
      usePMusicStore.setState({
        seekTo: seekSpy,
        playerBarStyle: 'ambient-dock',
        nowPlayingOpen: false,
        durationSec: 200,
        positionSec: 10,
      });
    });

    const { rerender } = render(<App />);
    const dockBar = screen.getByTestId('desktop-player-bar');
    dockBar.getBoundingClientRect = () =>
      ({ left: 0, width: 200, top: 600, height: 80, right: 200, bottom: 680, x: 0, y: 600, toJSON: () => ({}) }) as DOMRect;

    fireEvent(dockBar, new MouseEvent('pointerdown', { bubbles: true, clientX: 40 }));
    fireEvent(dockBar, new MouseEvent('pointermove', { bubbles: true, clientX: 100 }));
    fireEvent(dockBar, new MouseEvent('pointermove', { bubbles: true, clientX: 150 }));
    expect(seekSpy).not.toHaveBeenCalled();

    fireEvent(dockBar, new MouseEvent('pointerup', { bubbles: true, clientX: 150 }));
    expect(seekSpy).toHaveBeenCalledTimes(1);
    expect(seekSpy).toHaveBeenCalledWith(150);

    // 2. Desktop classic-center range slider
    seekSpy.mockClear();
    act(() => {
      usePMusicStore.setState({ playerBarStyle: 'classic-center' });
    });
    rerender(<App />);

    const classicSlider = screen.getByLabelText('Posición de reproducción') as HTMLInputElement;
    fireEvent.pointerDown(classicSlider);
    fireEvent.change(classicSlider, { target: { value: '50' } });
    fireEvent.change(classicSlider, { target: { value: '120' } });
    expect(seekSpy).not.toHaveBeenCalled();

    fireEvent.pointerUp(classicSlider);
    expect(seekSpy).toHaveBeenCalledTimes(1);
    expect(seekSpy).toHaveBeenCalledWith(120);

    // 3. NowPlayingSheet range slider
    cleanup();
    seekSpy.mockClear();
    act(() => {
      usePMusicStore.setState({
        seekTo: seekSpy,
        nowPlayingOpen: true,
        durationSec: 200,
        positionSec: 10,
      });
    });

    render(<NowPlayingSheet />);
    const sheetSlider = screen.getByLabelText('Progreso de la canción') as HTMLInputElement;
    fireEvent.pointerDown(sheetSlider);
    fireEvent.change(sheetSlider, { target: { value: '45' } });
    fireEvent.change(sheetSlider, { target: { value: '95' } });
    expect(seekSpy).not.toHaveBeenCalled();

    fireEvent.pointerUp(sheetSlider);
    expect(seekSpy).toHaveBeenCalledTimes(1);
    expect(seekSpy).toHaveBeenCalledWith(95);
  });
});
