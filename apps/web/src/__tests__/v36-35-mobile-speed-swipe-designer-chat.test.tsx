// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import { PlaylistAppearanceModal } from '../components/PlaylistAppearanceModal.tsx';
import { PlaylistCoverArt } from '../components/PlaylistCoverArt.tsx';
import { SwipeableTrackRow } from '../components/SwipeableTrackRow.tsx';
import { matchTrackToDriveFlac, buildFlacEntry } from '../services/google-drive-flac.ts';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import * as appUpdater from '../utils/app-updater.ts';
import { resolvePlaylistCoverInfo } from '../utils/playlist-artwork.ts';
import { buildDesignedPlaylistCoverDataUrl } from '../utils/playlist-cover-designer.ts';

function readRepoFile(relPath: string): string {
  return readFileSync(resolve(__dirname, '../../../..', relPath), 'utf-8');
}

function mkTrack(n: number, overrides?: Partial<Track>): Track {
  return {
    id: `dz:${n}`,
    title: `Cancion ${n}`,
    artists: [{ id: `art-${n}`, name: `Artista ${n}` }],
    durationSec: 195,
    thumbnailUrl: `https://example.com/cover-${n}.jpg`,
    thumbnailHighUrl: `https://example.com/cover-${n}-hd.jpg`,
    source: 'ytmusic',
    album: { id: `alb-${n}`, name: `Album ${n}` },
    ...overrides,
  };
}

describe('v0.36.39: Strict mobile track match, 0s prefetch, Drive auto-sync, swipe gestures, unified playlist icon + designer, mobile chat lock & hidden scrollbars', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('bumps version to 0.36.39 / versionCode 138 and configures strict Android stream matching, non-blocking 204 prefetch, loopback drive-list & hidden scrollbars', () => {
    expect(appUpdater.APP_VERSION).toBe('0.36.39');
    const rootPkg = JSON.parse(readRepoFile('package.json'));
    expect(rootPkg.version).toBe('0.36.39');

    const buildApkSrc = readRepoFile('apps/mobile/scripts/build-apk.mjs');
    expect(buildApkSrc).toContain('android:versionCode=$1142"');
    expect(buildApkSrc).toContain('android:versionName="0.36.39"');
    expect(buildApkSrc).toContain('NATIVE_APP_VERSION = "0.36.39"');

    // Strict matching & stale vid cache reset
    expect(buildApkSrc).toContain('NON_STUDIO_VERSION_PATTERN');
    expect(buildApkSrc).toContain('pmusic_vid_cache_v2');
    expect(buildApkSrc).toContain('Math.round(targetDurSec * 0.22)');

    // 0ms mobile optimization & loopback public Drive FLAC support
    expect(buildApkSrc).toContain('setVerticalScrollBarEnabled(false)');
    expect(buildApkSrc).toContain('setHorizontalScrollBarEnabled(false)');
    expect(buildApkSrc).toContain('client.setTcpNoDelay(true)');
    expect(buildApkSrc).toContain('fetchPublicDriveFlacListJson');
    expect(buildApkSrc).toContain('Executors.newFixedThreadPool(16)');
    expect(buildApkSrc).toContain('HTTP/1.1 204 No Content');
    expect(buildApkSrc).toContain('131071');
  });

  it('rejects remix/original mismatches and loose substring false positives in matchTrackToDriveFlac', () => {
    const entries = [
      buildFlacEntry({ id: 'f-rmx', name: 'La Pantera - Range Rover (Remix).flac' }),
      buildFlacEntry({ id: 'f-long', name: 'Artista X - Mi Vida Entera Contigo.flac' }),
      buildFlacEntry({ id: 'f-orig', name: 'La Pantera - Range Rover.flac' }),
    ];

    const matchedOrig = matchTrackToDriveFlac(
      {
        title: 'Range Rover',
        artists: [{ name: 'La Pantera' }],
      },
      entries
    );
    expect(matchedOrig?.fileId).toBe('f-orig');

    const matchedRemix = matchTrackToDriveFlac(
      {
        title: 'Range Rover (Remix)',
        artists: [{ name: 'La Pantera' }],
      },
      entries
    );
    expect(matchedRemix?.fileId).toBe('f-rmx');

    const falseSub = matchTrackToDriveFlac(
      {
        title: 'Mi Vida',
        artists: [{ name: 'Artista X' }],
      },
      entries
    );
    expect(falseSub).toBeNull();
  });

  it('enforces touchAction pan-y, diagonal tolerance, 52px threshold & preserves wrapperStyle on SwipeableTrackRow', () => {
    const onSwipeRight = vi.fn();
    const onSwipeLeft = vi.fn();
    render(
      <SwipeableTrackRow
        onSwipeRight={onSwipeRight}
        onSwipeLeft={onSwipeLeft}
        wrapperStyle={{ transform: 'translate3d(0, 64px, 0)' }}
      >
        <div>Track Row Content</div>
      </SwipeableTrackRow>
    );

    const wrapper = screen.getByTestId('swipeable-track-row');
    expect(wrapper.style.touchAction).toBe('pan-y');
    expect(wrapper.style.transform).toBe('translate3d(0, 64px, 0)');

    // Swipe right >= 52px with slight diagonal thumb drift -> add to queue
    fireEvent.touchStart(wrapper, { touches: [{ clientX: 40, clientY: 100 }] });
    fireEvent.touchMove(wrapper, { touches: [{ clientX: 105, clientY: 118 }] });
    expect(screen.getByTestId('swipe-icon-queue')).toBeTruthy();
    fireEvent.touchEnd(wrapper);
    expect(onSwipeRight).toHaveBeenCalledTimes(1);
    expect(onSwipeLeft).toHaveBeenCalledTimes(0);

    // Swipe left <= -52px -> add to playlist
    fireEvent.touchStart(wrapper, { touches: [{ clientX: 200, clientY: 100 }] });
    fireEvent.touchMove(wrapper, { touches: [{ clientX: 135, clientY: 108 }] });
    expect(screen.getByTestId('swipe-icon-playlist')).toBeTruthy();
    fireEvent.touchEnd(wrapper);
    expect(onSwipeLeft).toHaveBeenCalledTimes(1);
  });

  it('renders unified single-icon default playlist cover instead of 4-song collage and saves Daily-Mix-style designed covers', async () => {
    const tracks = [mkTrack(1), mkTrack(2), mkTrack(3), mkTrack(4)];
    const defaultInfo = resolvePlaylistCoverInfo({
      id: 'pl-1',
      name: 'Mis Temazos',
      collageUrls: tracks.map((t) => t.thumbnailUrl),
      tracks,
    });
    expect(defaultInfo.hasCustomCover).toBe(false);
    expect(defaultInfo.url).toBe('');
    expect(defaultInfo.collageUrls).toBeUndefined();

    render(<PlaylistCoverArt coverInfo={defaultInfo} title="Mis Temazos" />);
    expect(screen.getByTestId('playlist-default-icon-cover')).toBeTruthy();
    expect(screen.queryByTestId('playlist-mosaic-cover')).toBeNull();
    cleanup();

    const designedSvgUrl = buildDesignedPlaylistCoverDataUrl({
      title: 'Noche Urbana',
      badge: 'MIX',
      bgId: 'dailymix-neon',
      patternId: 'dailymix',
      fontId: 'impact',
      iconId: 'sparkles',
    });
    expect(designedSvgUrl.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(decodeURIComponent(designedSvgUrl)).toContain('Noche Urbana');

    const updatePlaylistAppearanceSpy = vi.fn().mockResolvedValue(undefined);
    usePMusicStore.setState({
      playlists: [
        {
          id: 'pl-custom-1',
          name: 'Noche Urbana',
          tracks,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        } as any,
      ],
      sharedPlaylists: [],
      playlistAppearances: {},
      playlistAppearanceModal: { kind: 'local', playlistId: 'pl-custom-1' },
      updatePlaylistAppearance: updatePlaylistAppearanceSpy as any,
      showToast: vi.fn() as any,
    });

    render(<PlaylistAppearanceModal />);
    expect(screen.getByTestId('playlist-cover-designer')).toBeTruthy();
    fireEvent.click(screen.getByTestId('save-designed-cover-btn'));
    await vi.waitFor(() => {
      expect(updatePlaylistAppearanceSpy).toHaveBeenCalledWith(
        'local',
        'pl-custom-1',
        expect.objectContaining({
          collageUrls: [],
          coverUrl: expect.stringContaining('data:image/svg+xml;charset=utf-8,'),
        })
      );
    });
  });

  it('locks mobile chat container height without outer scroll and hides mobile scrollbars globally in CSS', () => {
    const cssSrc = readRepoFile('apps/web/src/styles/index.css');
    expect(cssSrc).toContain('.pm-playlist-default-tile');
    expect(cssSrc).toContain('@media (max-width: 767px), (hover: none) and (pointer: coarse)');
    expect(cssSrc).toContain('scrollbar-width: none !important');

    const appSrc = readRepoFile('apps/web/src/App.tsx');
    expect(appSrc).toContain('const isMobileChatView =');
    expect(appSrc).toContain('flex h-[100dvh] min-h-0 flex-1 flex-col overflow-hidden');

    const chatPanelSrc = readRepoFile('apps/web/src/components/FriendChatPanel.tsx');
    expect(chatPanelSrc).toContain('grid h-full min-h-0 flex-1 grid-cols-1');
    expect(chatPanelSrc).not.toContain('calc(100dvh-235px)');
  });
});
