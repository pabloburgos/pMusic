// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import { App } from '../App.tsx';
import { AudioQualityBadge } from '../components/AudioQualityBadge.tsx';
import { DailyMixHeroBanner } from '../components/DailyMixHeroBanner.tsx';
import { DesktopRightPanel } from '../components/DesktopRightPanel.tsx';
import { NowPlayingQueuePanel } from '../components/NowPlayingQueuePanel.tsx';
import { NowPlayingSheet } from '../components/Overlays.tsx';
import { SettingsModal } from '../components/SettingsModal.tsx';
import { UpdateModal } from '../components/UpdateModal.tsx';
import { shouldPreferDriveFlacForQuality, usePMusicStore } from '../store/usePMusicStore.ts';

function makeTrack(id: string, title: string, artist: string): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${id}`, name: artist }],
    album: { id: `alb-${id}`, name: 'Album 24' },
    durationSec: 195,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${id.padEnd(32, 'b')}/250x250-000000-80-0-0.jpg`,
    thumbnailHighUrl: `https://cdn-images.dzcdn.net/images/cover/${id.padEnd(32, 'b')}/1000x1000-000000-80-0-0.jpg`,
    source: 'ytmusic',
  };
}

describe('v0.36.24: FLAC Sync & Order, Fast Mixes, Mobile Ambiental Polish, Android Safe-Area Modals & Discord Update Icon', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('pmusic_stream_quality_v1');
    }
    usePMusicStore.setState({
      settingsOpen: false,
      nowPlayingOpen: false,
      nowPlayingTab: 'Portada',
      nowPlayingBackdropStyle: 'pulse',
      streamQuality: 'high',
      gdriveFlacEnabled: false,
      gdriveIndex: [],
      recommendedQueue: [],
    });
  });

  it('persists streamQuality to localStorage immediately, routes lossless even before gdriveFlacEnabled flip, and orders quality menus Máxima > Alta > Media > Ahorro > Auto', () => {
    usePMusicStore.getState().setStreamQuality('lossless');
    expect(localStorage.getItem('pmusic_stream_quality_v1')).toBe('lossless');
    expect(shouldPreferDriveFlacForQuality('lossless', false, true)).toBe(true);
    expect(shouldPreferDriveFlacForQuality('high', true, true)).toBe(false);

    render(<AudioQualityBadge quality={null} />);
    fireEvent.click(screen.getByTestId('audio-quality-badge'));
    const popover = screen.getByTestId('audio-quality-tooltip');
    const optionTexts = Array.from(popover.querySelectorAll('button')).map((b) =>
      b.textContent?.trim()
    );
    expect(optionTexts).toEqual([
      'Máxima (FLAC)',
      'Alta (YouTube)',
      'Media',
      'Ahorro',
      'Automática',
    ]);

    cleanup();
    usePMusicStore.setState({ settingsOpen: true, settingsInitialCategory: 'audio' });
    render(<SettingsModal />);
    const segButtons = Array.from(
      document.querySelectorAll('[data-testid^="settings-stream-quality-"]')
    ).map((el) => el.textContent?.trim());
    expect(segButtons).toEqual(['Máxima', 'Alta', 'Media', 'Ahorro', 'Auto']);
  });

  it('renders icon-only frameless buttons in DailyMixHeroBanner with zero per-tile blur classes', () => {
    const tracks = [
      makeTrack('mix-a', 'Luna', 'Quevedo'),
      makeTrack('mix-b', 'Sol', 'La Pantera'),
    ];
    render(
      <DailyMixHeroBanner
        playlist={{ id: 'mix_discover', title: 'Daily Discover' }}
        tracks={tracks}
        heroTintRgb={[64, 128, 255]}
        totalDurText="6 min"
        isPlayingThis={false}
        isDownloadingThis={false}
        allDownloaded={false}
        onPlayToggle={() => {}}
        onDownloadToggle={() => {}}
        onMoreClick={() => {}}
      />
    );

    const actions = screen.getByTestId('daily-mix-hero-actions');
    expect(actions.textContent).not.toContain('Reproducir');
    expect(actions.textContent).not.toContain('Descargar');
    expect(screen.getByLabelText('Reproducir')).toBeTruthy();
    expect(screen.getByLabelText('Descargar mix para escuchar sin conexión')).toBeTruthy();
    expect(screen.getByLabelText('Más acciones para Daily Discover')).toBeTruthy();

    const tiles = screen.getAllByTestId('daily-mix-mosaic-tile');
    expect(tiles).toHaveLength(50);
    expect(tiles.every((t) => !t.className.includes('blur-[2px]'))).toBe(true);
  });

  it('keeps Mobile Ambiental unfiltered with bottom nav hidden when queue peek opens, and supports interactive Cola infinita reorder/dismiss across all views', () => {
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

    const q1 = makeTrack('amb-1', 'TONY STARK', 'La Pantera');
    const r1 = makeTrack('inf-1', 'Infinita A', 'Artista A');
    const r2 = makeTrack('inf-2', 'Infinita B', 'Artista B');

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
      queue: [q1],
      queueIndex: 0,
      recommendedQueue: [r1, r2],
    });

    render(<NowPlayingSheet />);
    expect(screen.getByTestId('bright-media-scrim').style.background).toBe('none');
    expect(screen.getByTestId('nowplaying-bottom-nav').className).not.toContain('hidden md:flex');

    const gestureStage = screen.getByTestId('np-mobile-gesture-stage');
    fireEvent.touchStart(gestureStage, { touches: [{ clientX: 180, clientY: 500 }] });
    fireEvent.touchMove(gestureStage, { touches: [{ clientX: 180, clientY: 420 }] });
    fireEvent.touchEnd(gestureStage, { changedTouches: [{ clientX: 180, clientY: 420 }] });

    expect(screen.getByTestId('np-mobile-queue-peek')).toBeTruthy();
    expect(screen.getByTestId('nowplaying-bottom-nav').className).toContain('hidden md:flex');
    expect(screen.getAllByTestId('mobile-infinite-drag-handle')).toHaveLength(2);
    expect(screen.getAllByTestId('mobile-infinite-remove-btn')).toHaveLength(2);

    // Reorder and dismiss Cola infinita tracks
    act(() => {
      usePMusicStore.getState().moveRecommendedQueueItem(0, 1);
    });
    expect(usePMusicStore.getState().recommendedQueue.map((t) => t.id)).toEqual(['inf-2', 'inf-1']);

    fireEvent.click(screen.getByLabelText('Quitar Infinita A de cola infinita'));
    expect(usePMusicStore.getState().recommendedQueue.map((t) => t.id)).toEqual(['inf-2']);

    cleanup();
    usePMusicStore.setState({ recommendedQueue: [r1, r2] });
    render(
      <>
        <DesktopRightPanel isShortViewport={false} />
        <NowPlayingQueuePanel />
      </>
    );
    expect(screen.getAllByTestId('sidebar-infinite-drag-handle')).toHaveLength(2);
    expect(screen.getAllByTestId('recommended-queue-drag-handle')).toHaveLength(2);
  });

  it('adds Android bottom safe-area inset to UpdateModal and displays persistent Discord-style desktop update icon after dismissing', () => {
    const updateInfo = {
      version: '0.36.99',
      tag: 'v0.36.99',
      releaseUrl: 'https://github.com/pabloburgos/pMusic/releases/tag/v0.36.99',
      channel: 'web' as const,
    };

    render(<UpdateModal update={updateInfo} onDismiss={() => {}} />);
    const dialog = screen.getByTestId('update-modal');
    expect(dialog.className).toContain('--pm-safe-bottom');
    cleanup();

    Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true, configurable: true });
    render(<App initialAvailableUpdate={updateInfo} />);

    expect(screen.getByTestId('update-modal')).toBeTruthy();
    const updateBtn = screen.getByTestId('desktop-update-available-btn');
    expect(updateBtn).toBeTruthy();

    // Dismissing modal keeps Discord-style icon visible in desktop top bar and lets user reopen it
    fireEvent.click(screen.getByTestId('update-dismiss-btn'));
    expect(screen.queryByTestId('update-modal')).toBeNull();
    expect(screen.getByTestId('desktop-update-available-btn')).toBeTruthy();

    fireEvent.click(screen.getByTestId('desktop-update-available-btn'));
    expect(screen.getByTestId('update-modal')).toBeTruthy();
  });
});
