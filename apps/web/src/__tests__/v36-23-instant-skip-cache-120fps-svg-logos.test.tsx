// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import { DailyMixHeroBanner } from '../components/DailyMixHeroBanner.tsx';
import { DesktopRightPanel } from '../components/DesktopRightPanel.tsx';
import { NowPlayingQueuePanel } from '../components/NowPlayingQueuePanel.tsx';
import { NowPlayingSheet } from '../components/Overlays.tsx';
import {
  resolveTrackStreamUrl,
  shouldPreferDriveFlacForQuality,
  usePMusicStore,
} from '../store/usePMusicStore.ts';
import {
  getCachedDailyMixBannerUrl,
  getLocalDayKey,
  pruneStaleDailyBannerCache,
  setCachedDailyMixBannerUrlForTest,
} from '../utils/daily-mix-banner-cache.ts';
import { DAILY_MIX_LOGO_SVGS } from '../components/daily-mix-logo-paths.ts';

function makeTrack(id: string, title: string, artist: string): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${id}`, name: artist }],
    album: { id: `alb-${id}`, name: 'Album Test' },
    durationSec: 185,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${id.padEnd(32, 'a')}/250x250-000000-80-0-0.jpg`,
    thumbnailHighUrl: `https://cdn-images.dzcdn.net/images/cover/${id.padEnd(32, 'a')}/1000x1000-000000-80-0-0.jpg`,
    source: 'ytmusic',
  };
}

describe('v0.36.23: Vectorized Mix SVGs, Cached Banners, Instant Skip, Ambient Mobile Gestures & Quality Refactor', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    usePMusicStore.setState({
      nowPlayingOpen: false,
      nowPlayingTab: 'Portada',
      nowPlayingBackdropStyle: 'pulse',
      nowPlayingCleanPrefs: {
        musicOnlyMode: false,
        autoHideTopBar: false,
        autoHidePlaybackGroup: false,
        autoHideBottomBar: false,
      },
      streamQuality: 'high',
      gdriveFlacEnabled: false,
      gdriveIndex: [],
      shuffleEnabled: false,
    });
  });

  it('renders custom vectorized SVG logos without PMusic square stamp/underline and uses 0ms cached banner image', async () => {
    expect(DAILY_MIX_LOGO_SVGS.mix01.whitePath.length).toBeGreaterThan(100);
    expect(DAILY_MIX_LOGO_SVGS.mix02.accentPath.length).toBeGreaterThan(100);
    expect(DAILY_MIX_LOGO_SVGS.descubre.whitePath.length).toBeGreaterThan(100);
    expect(DAILY_MIX_LOGO_SVGS.discover.whitePath.length).toBeGreaterThan(100);

    const tracks = [makeTrack('m1', 'Song One', 'Artist One'), makeTrack('m2', 'Song Two', 'Artist Two')];
    const optUrls = tracks
      .map((t) => t.thumbnailUrl || t.thumbnailHighUrl)
      .filter((u): u is string => Boolean(u));
    const dayKey = getLocalDayKey();
    setCachedDailyMixBannerUrlForTest('mix_1', dayKey, optUrls, 'blob:https://pmusic.local/cached-mix1');
    expect(getCachedDailyMixBannerUrl('mix_1', dayKey, optUrls)).toBe(
      'blob:https://pmusic.local/cached-mix1'
    );

    const { container } = render(
      <DailyMixHeroBanner
        playlist={{ id: 'mix_1', title: 'Daily Mix 01' }}
        tracks={tracks}
        heroTintRgb={[68, 128, 255]}
        totalDurText="6 min"
        isPlayingThis={false}
        isDownloadingThis={false}
        allDownloaded={false}
        onPlayToggle={() => {}}
        onDownloadToggle={() => {}}
        onMoreClick={() => {}}
      />
    );

    const cachedImg = screen.getByTestId('daily-mix-cached-mosaic') as HTMLImageElement;
    expect(cachedImg.getAttribute('src')).toBe('blob:https://pmusic.local/cached-mix1');
    const logoImg = screen.getByTestId('daily-mix-logo-img-mix01');
    expect(logoImg.tagName.toLowerCase()).toBe('img');
    expect(logoImg.getAttribute('src')).toBe('./mix-logos/mix01.webp');
    expect(container.querySelector('[data-testid="pmusic-logo-icon"]')).toBeNull();

    // Daily cache rollover clears entries from yesterday
    await pruneStaleDailyBannerCache('2099-01-01');
    expect(getCachedDailyMixBannerUrl('mix_1', dayKey, optUrls)).toBeNull();
  });

  it('shows Cola infinita in DesktopRightPanel with right drag handle and preserves queue order on nextTrack', async () => {
    const q1 = makeTrack('q1', 'Track Uno', 'Artist A');
    const q2 = makeTrack('q2', 'Track Dos', 'Artist B');
    const q3 = makeTrack('q3', 'Track Tres', 'Artist C');
    const rec1 = makeTrack('rec1', 'Infinita Uno', 'Artist D');

    usePMusicStore.setState({
      currentTrack: q1,
      queue: [q1, q2, q3],
      queueIndex: 0,
      recommendedQueue: [rec1],
      shuffleEnabled: true,
    });

    render(<DesktopRightPanel isShortViewport={false} />);

    expect(screen.getByTestId('sidebar-infinite-queue-section')).toBeTruthy();
    expect(screen.getByText('Infinita Uno')).toBeTruthy();

    render(<NowPlayingQueuePanel />);
    const dragHandles = screen.getAllByTestId('queue-drag-handle');
    expect(dragHandles.length).toBeGreaterThanOrEqual(2);

    await usePMusicStore.getState().nextTrack();
    const after = usePMusicStore.getState();
    expect(after.currentTrack.id).toBe('q2');
    expect(after.queue.map((t) => t.id)).toEqual(['q1', 'q2', 'q3'].slice(1));
  });

  it('routes Máxima -> Drive FLAC, Alta -> YouTube Opus 160k always, and Auto -> RAM-cached Drive FLAC only', async () => {
    const tr = makeTrack('tr-qual', 'RUN AWAY', 'La Pantera');
    const mockDriveEntry = {
      fileId: 'drive-flac-99',
      fileName: 'La Pantera - RUN AWAY.flac',
      artist: 'La Pantera',
      title: 'RUN AWAY',
      normalizedTitle: 'run away',
      normalizedArtist: 'la pantera',
      normalizedKey: 'la pantera::run away',
      sizeBytes: 31_000_000,
    };

    expect(shouldPreferDriveFlacForQuality('lossless', false, false)).toBe(true);
    expect(shouldPreferDriveFlacForQuality('high', true, true)).toBe(false);
    expect(shouldPreferDriveFlacForQuality('auto', true, false)).toBe(false);
    expect(shouldPreferDriveFlacForQuality('auto', true, true)).toBe(true);

    usePMusicStore.setState({
      gdriveFlacEnabled: true,
      gdriveIndex: [mockDriveEntry],
      streamQuality: 'high',
    });
    const highUrl = await resolveTrackStreamUrl(tr);
    expect(highUrl).toContain('/api/stream/tr-qual?quality=high');

    usePMusicStore.setState({ streamQuality: 'lossless' });
    const maxUrl = await resolveTrackStreamUrl(tr);
    expect(maxUrl).toContain('/api/drive-stream/drive-flac-99');

    usePMusicStore.setState({ streamQuality: 'auto', gdriveIndex: [] });
    const autoNoRamUrl = await resolveTrackStreamUrl(tr);
    expect(autoNoRamUrl).toContain('/api/stream/tr-qual?quality=high');

    usePMusicStore.setState({ streamQuality: 'auto', gdriveIndex: [mockDriveEntry] });
    const autoWarmUrl = await resolveTrackStreamUrl(tr);
    expect(autoWarmUrl).toContain('/api/drive-stream/drive-flac-99');
  });

  it('supports Ambiental full-bleed backdrop, zero-delay mobile touchMove gestures, and YT-style drag handles in mobile peek queue', () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('max-width: 767px'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    fireEvent(window, new Event('resize'));

    const q1 = makeTrack('m-cur', 'Adiós', 'Jay Wheeler');
    const q2 = makeTrack('m-nxt1', 'Carnaval', 'Easykid');
    const q3 = makeTrack('m-nxt2', 'Aquel diciembre', 'Rauw Alejandro');

    usePMusicStore.setState({
      nowPlayingOpen: true,
      nowPlayingTab: 'Portada',
      nowPlayingBackdropStyle: 'ambient',
      nowPlayingCleanPrefs: {
        musicOnlyMode: false,
        autoHideTopBar: false,
        autoHidePlaybackGroup: false,
        autoHideBottomBar: false,
      },
      currentTrack: q1,
      queue: [q1, q2, q3],
      queueIndex: 0,
      recommendedQueue: [],
    });

    render(<NowPlayingSheet />);

    expect(screen.getByTestId('np-ambient-fullbleed-backdrop')).toBeTruthy();
    expect(screen.getByTestId('np-ambient-mobile-stage-spacer')).toBeTruthy();

    const gestureStage = screen.getByTestId('np-mobile-gesture-stage');
    expect(gestureStage.style.touchAction).toBe('pan-x');

    // Immediate swipe UP on touchMove (before touchEnd) opens 1/3 mobile queue peek
    fireEvent.touchStart(gestureStage, { touches: [{ clientX: 180, clientY: 500 }] });
    fireEvent.touchMove(gestureStage, { touches: [{ clientX: 180, clientY: 430 }] });
    fireEvent.touchEnd(gestureStage, { changedTouches: [{ clientX: 180, clientY: 430 }] });

    const peekDrawer = screen.getByTestId('np-mobile-queue-peek');
    expect(peekDrawer).toBeTruthy();
    const peekHandles = screen.getAllByTestId('mobile-queue-drag-handle');
    expect(peekHandles).toHaveLength(2);
    expect(screen.queryByLabelText('Subir Carnaval')).toBeNull();
  });
});
