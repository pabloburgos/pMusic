// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import {
  DEFAULT_NOW_PLAYING_CLEAN_PREFS,
  usePMusicStore,
} from '../store/usePMusicStore.ts';
import { THEME_SOLID_BG, syncNativeSystemBars } from '../utils/system-bars.ts';
import { optimizeArtworkUrl } from '../utils/image-opt.ts';
import { NowPlayingSheet } from '../components/Overlays.tsx';
import { HomeScreen } from '../components/Screens.tsx';
import { MobileFluidBackdropCanvas } from '../components/MobileFluidBackdropCanvas.tsx';
import { ExoticBackdropCanvas } from '../components/ExoticBackdropCanvas.tsx';

function makeTrack(id: string, title: string, artist: string, artistId = 'art-1'): Track {
  return {
    id,
    title,
    artists: [{ id: artistId, name: artist }],
    album: { id: `alb-${id}`, name: `${title} Album` },
    durationSec: 195,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${id}/250x250-000000-80-0-0.jpg`,
    thumbnailHighUrl: `https://cdn-images.dzcdn.net/images/cover/${id}/1000x1000-000000-80-0-0.jpg`,
    source: 'ytmusic',
  };
}

describe('v0.36.5 Home banners, Lo más escuchado, Android status bar, Solo música, Mobile backdrops & Android fast playback', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    delete (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
    delete (window as unknown as { PMusicNative?: unknown }).PMusicNative;
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1024,
    });
    usePMusicStore.setState({
      nowPlayingOpen: false,
      nowPlayingTab: 'Portada',
      eqSheetOpen: false,
      djPopoverOpen: false,
      nowPlayingCleanPrefs: { ...DEFAULT_NOW_PLAYING_CLEAN_PREFS },
      playlists: [],
      playlistPlayCounts: {},
      playHistory: [],
      favoriteArtists: [],
      homeShelves: [],
      artistHeroMetaById: {},
      isOfflineNetwork: false,
    });
  });

  it('aligns Android status bar colors exactly with CSS --pm-bg-canvas across themes and build-apk.mjs', () => {
    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    const buildApkSrc = readFileSync(
      resolve(__dirname, '../../../mobile/scripts/build-apk.mjs'),
      'utf-8'
    );

    expect(THEME_SOLID_BG.obsidian).toBe('#000000');
    expect(THEME_SOLID_BG['vinyl-amber']).toBe('#120C08');
    expect(cssSrc).toContain('--pm-bg-canvas: #000000;');
    expect(cssSrc).toContain('--pm-bg-canvas: #120C08;');
    expect(buildApkSrc).toContain('private String lastStatusBarHex = "#000000";');
    expect(buildApkSrc).toContain('private String lastNavBarHex = "#000000";');
    expect(buildApkSrc).toContain('decor.setBackgroundColor(decorBg);');

    const setBarsSpy = vi.fn();
    (window as unknown as { PMusicNative?: unknown }).PMusicNative = {
      setSystemBarsAppearance: setBarsSpy,
    };
    syncNativeSystemBars({ nowPlayingOpen: false, isLightBackdrop: false, themeId: 'obsidian' });
    expect(setBarsSpy).toHaveBeenCalledWith(false, '#000000', 'transparent');
  });

  it('renders Lo más escuchado with frequent playlists first, responsive 2-col vs large covers, no duplicate Escuchar de nuevo, and Thematic Artist Banners', () => {
    const t1 = makeTrack('abc1', 'DOGGY', 'La Pantera', 'art-pantera');
    const t2 = makeTrack('abc2', 'CAYÓ LA NOCHE', 'Quevedo', 'art-quevedo');
    const t3 = makeTrack('abc3', 'SHARINGAN', 'La Pantera', 'art-pantera');

    usePMusicStore.setState({
      homeFeedReady: true,
      currentTrack: t1,
      isPlaying: true,
      playlists: [
        {
          id: 'pl-gym',
          name: 'Gym Fuego',
          description: '',
          source: 'local',
          createdAt: '2026-12-01T10:00:00Z',
          updatedAt: '2026-12-06T10:00:00Z',
          tracks: [t1, t2],
        },
      ],
      playlistPlayCounts: {
        'gym fuego': { name: 'Gym Fuego', count: 9, lastPlayedAt: Date.now() },
      },
      playHistory: [
        { id: 'h1', trackId: t1.id, track: t1, playedAt: '2026-12-06T12:00:00Z', playedSec: 180, completionRatio: 1, signalType: 'play' },
        { id: 'h2', trackId: t1.id, track: t1, playedAt: '2026-12-06T11:00:00Z', playedSec: 180, completionRatio: 1, signalType: 'play' },
        { id: 'h3', trackId: t2.id, track: t2, playedAt: '2026-12-06T10:00:00Z', playedSec: 180, completionRatio: 1, signalType: 'play' },
      ],
      favoriteArtists: [
        {
          artistId: 'art-pantera',
          artistName: 'La Pantera',
          thumbnailUrl: 'https://cdn-images.dzcdn.net/images/artist/pantera/250x250.jpg',
          likedAt: '2026-12-01T00:00:00Z',
        },
      ],
      artistHeroMetaById: {
        'art-pantera': {
          bannerUrl: 'https://lh3.googleusercontent.com/pantera=w1440-h600-p-l90-rj',
          subscribersText: '2,6 M oyentes mensuales',
          topSong: t1,
        },
      },
      homeShelves: [
        { id: 'listen_again', kind: 'listen_again', title: 'Escuchar de nuevo', tracks: [t1, t2, t3] },
      ],
      prefetchTrackStream: vi.fn(),
      prefetchArtistDetail: vi.fn(),
    });

    // Wide layout -> 2 columns for Lo más escuchado
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1100 });
    const { rerender } = render(<HomeScreen />);

    expect(screen.getAllByRole('heading', { name: /Escuchar\s+de nuevo/i })).toHaveLength(1);
    const mostListened = screen.getByTestId('home-most-listened-section');
    expect(mostListened.getAttribute('data-layout')).toBe('two-col');
    expect(within(mostListened).getByText('Gym Fuego')).toBeTruthy();
    expect(within(mostListened).getByText('DOGGY')).toBeTruthy();

    // Thematic artist banner cards in "Tus artistas favoritos"
    const artistBannerCards = screen.getAllByTestId('home-artist-banner-card');
    expect(artistBannerCards.length).toBeGreaterThanOrEqual(1);
    expect(within(artistBannerCards[0]!).getByText('La Pantera')).toBeTruthy();
    expect(within(artistBannerCards[0]!).getByText('2,6 M')).toBeTruthy();

    // Tight / mobile layout -> large covers for Lo más escuchado + Mobile Quick Resume pill
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
    fireEvent(window, new Event('resize'));
    rerender(<HomeScreen />);
    expect(screen.getByTestId('home-most-listened-section').getAttribute('data-layout')).toBe('large-covers');
    expect(screen.queryByTestId('home-mobile-quick-resume')).toBeNull();
  });

  it('upgrades Now Playing artwork resolution and makes Solo música 1-click pure mode with borderless controls, window buttons & Letras support', () => {
    expect(
      optimizeArtworkUrl(
        'https://cdn-images.dzcdn.net/images/cover/abc/250x250-000000-80-0-0.jpg',
        'nowplaying',
        false
      )
    ).toContain('1000x1000-000000-80-0-0');
    expect(
      optimizeArtworkUrl(
        'https://cdn-images.dzcdn.net/images/cover/abc/250x250-000000-80-0-0.jpg',
        'nowplaying',
        true
      )
    ).toContain('1000x1000-000000-80-0-0');
    expect(
      optimizeArtworkUrl(
        'https://lh3.googleusercontent.com/xyz=w240-h240-l85-rj',
        'nowplaying',
        false
      )
    ).toContain('w1000-h1000-l90-rj');

    // Simulate Tauri Desktop custom window controls
    (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {
      invoke: vi.fn(async () => false),
    };

    const track = makeTrack('filipenses1', 'TOÓ', 'La Pantera', 'art-pantera');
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

    // Borderless window controls present inside Now Playing when not fullscreen
    const winCtrls = screen.getByTestId('np-window-controls');
    expect(within(winCtrls).getByTestId('np-win-minimize')).toBeTruthy();
    expect(within(winCtrls).getByTestId('np-win-maximize')).toBeTruthy();
    expect(within(winCtrls).getByTestId('np-win-close')).toBeTruthy();

    // 1 click on Solo música hides everything, blurs the toggle button & uses borderless cover hover controls
    const cleanBtn = screen.getByTestId('np-clean-mode-btn');
    cleanBtn.focus();
    fireEvent.click(cleanBtn);
    expect(document.activeElement).not.toBe(cleanBtn);
    expect(screen.queryByTestId('nowplaying-clean-mode-popover')).toBeNull();
    expect(usePMusicStore.getState().nowPlayingCleanPrefs.musicOnlyMode).toBe(true);
    rerender(<NowPlayingSheet />);

    // Top bar uses has-[:focus-visible] rather than focus-within so click doesn't pin it open
    const topInner = screen.getByTestId('nowplaying-top-header').firstElementChild as HTMLElement;
    expect(topInner.className).toContain('has-[:focus-visible]:opacity-100');
    expect(topInner.className).not.toContain('focus-within:opacity-100');

    // Ink transition stays crisp (<= 900ms) and title stays opaque white after crossfade
    const sheetEl = screen.getByTestId('now-playing-sheet');
    const inkMs = Number.parseInt(
      sheetEl.style.getPropertyValue('--pm-ink-transition-ms') || '0',
      10
    );
    expect(inkMs).toBeGreaterThan(0);
    expect(inkMs).toBeLessThanOrEqual(900);
    expect(screen.getByTestId('np-showcase-title').className).toContain('opacity-100');

    const hoverOverlay = screen.getByTestId('np-cover-hover-controls');
    expect(hoverOverlay.className).toContain('pm-hud-dark');
    expect(hoverOverlay.className).not.toContain('backdrop-blur');
    expect(hoverOverlay.innerHTML).not.toContain('bg-black/45');
    expect(hoverOverlay.innerHTML).not.toContain('bg-black/50');

    // Live 60fps progress fill & interactive volume slider inside Solo música hover overlay
    expect(within(hoverOverlay).getByTestId('np-cover-progress-section')).toBeTruthy();
    expect(within(hoverOverlay).getByTestId('nowplaying-progress-fill')).toBeTruthy();
    const volSlider = within(hoverOverlay).getByTestId('np-cover-volume-slider') as HTMLInputElement;
    fireEvent.change(volSlider, { target: { value: '0.62' } });
    expect(usePMusicStore.getState().volume).toBeCloseTo(0.62, 2);

    // Switching to Letras preserves Solo música + Letras stage
    usePMusicStore.setState({ nowPlayingTab: 'Letras' });
    rerender(<NowPlayingSheet />);
    expect(screen.getByTestId('np-lyrics-music-only-stage')).toBeTruthy();
    expect(screen.getByTestId('letras-left-deck')).toBeTruthy();
  });

  it('uses portrait-native shaders on mobile for Fluid, Paint and Pulse while preserving desktop shaders', () => {
    render(
      <>
        <MobileFluidBackdropCanvas
          desktopMode={false}
          coverUrl=""
          crossfadeMs={800}
          crossfadeLinear={false}
          ambientMotionEnabled
          reducedMotionPref={false}
        />
        <ExoticBackdropCanvas
          style="paint"
          mobileMode
          coverUrl=""
          isPlaying
          ambientMotionEnabled
          reducedMotionPref={false}
        />
        <ExoticBackdropCanvas
          style="pulse"
          mobileMode
          coverUrl=""
          isPlaying
          ambientMotionEnabled
          reducedMotionPref={false}
        />
      </>
    );

    expect(screen.getByTestId('live-backdrop-img').getAttribute('data-backdrop-variant')).toBe(
      'mobile-portrait-fluid'
    );
    const exoticCanvases = screen.getAllByTestId('exotic-backdrop-canvas');
    expect(exoticCanvases[0]?.getAttribute('data-backdrop-variant')).toBe('mobile-portrait-paint');
    expect(exoticCanvases[1]?.getAttribute('data-backdrop-variant')).toBe('mobile-portrait-pulse');
  });

  it('configures Android low-latency playback cache, prefetch routes, RAM headBytes serving & v0.36.5 build markers', () => {
    const buildApkSrc = readFileSync(
      resolve(__dirname, '../../../mobile/scripts/build-apk.mjs'),
      'utf-8'
    );

    expect(buildApkSrc).toContain('android:versionCode=$1142"');
    expect(buildApkSrc).toContain('android:versionName="0.36.39"');
    expect(buildApkSrc).toContain('NATIVE_APP_VERSION = "0.36.39"');
    expect(buildApkSrc).toContain('"/api/stream/prefetch/"');
    expect(buildApkSrc).toContain('"/api/drive-prefetch/"');
    expect(buildApkSrc).toContain('videoIdByMetaCache');
    expect(buildApkSrc).toContain('metaStreamCache');
    expect(buildApkSrc).toContain('probeAndCaptureHead');
    expect(buildApkSrc).toContain('"ANDROID_VR", "IOS", "ANDROID"');
  });
});
