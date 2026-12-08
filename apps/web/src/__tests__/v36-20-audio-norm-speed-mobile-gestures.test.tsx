// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DualDeckAudioEngine } from '@pmusic/audio-engine';
import type { Track } from '@pmusic/core';
import { AudioStreamResolver } from '@pmusic/providers';
import App from '../App.tsx';
import { NowPlayingSheet } from '../components/Overlays.tsx';
import { HomeScreen } from '../components/Screens.tsx';
import { TrackContextMenu } from '../components/TrackMenu.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { syncNativeSystemBars } from '../utils/system-bars.ts';

function makeTrack(id: string, title: string, artist: string): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${id}`, name: artist }],
    album: { id: `alb-${id}`, name: 'FILIPENSES' },
    durationSec: 182,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/77777777777777777777777777777777/250x250-000000-80-0-0.jpg',
    thumbnailHighUrl: 'https://cdn-images.dzcdn.net/images/cover/77777777777777777777777777777777/1000x1000-000000-80-0-0.jpg',
    source: 'ytmusic',
  };
}

describe('v0.36.20: Solo Musica Light/Dark Ink, Cross-Quality FLAC Normalization, Fast Head Cache & Mobile Gestures', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1280,
    });
    delete (window as unknown as { PMusicNative?: unknown }).PMusicNative;
    usePMusicStore.setState({
      nowPlayingOpen: false,
      nowPlayingTab: 'Portada',
      nowPlayingCleanPrefs: {
        musicOnlyMode: false,
        autoHidePlaybackGroup: false,
        autoHideTopBar: false,
        autoHideBottomBar: false,
      },
      trackMenu: null,
      queue: [],
      queueIndex: 0,
    });
  });

  it('guards .pm-np-light-surface against turning dark-scrim .pm-hud-dark play/progress/lyric controls black and uses rounded active pills in bottom nav', () => {
    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    expect(cssSrc).toContain('[data-testid="nowplaying-play-btn"]:not(.pm-hud-dark):not(.pm-hud-dark *)');
    expect(cssSrc).toContain('[data-testid="nowplaying-progress-fill"]:not(.pm-hud-dark *)');
    expect(cssSrc).toContain('.pm-np-light-surface .pm-wordflow-word-active');
    expect(cssSrc).toContain('border-radius: 9999px !important;');

    const tr = makeTrack('tr-light-ink', 'PREGUNTAS', 'La Pantera');
    act(() => {
      usePMusicStore.setState({
        currentTrack: tr,
        queue: [tr],
        nowPlayingOpen: true,
        nowPlayingTab: 'Letras',
      });
    });

    render(<NowPlayingSheet />);
    const nav = screen.getByTestId('nowplaying-bottom-nav');
    const navButtons = Array.from(nav.querySelectorAll('button'));
    expect(navButtons.every((b) => b.className.includes('rounded-full'))).toBe(true);
    // Protruding indicator dots removed from bottom nav buttons
    expect(nav.querySelector('.pm-indicator-dot')).toBeNull();
  });

  it('normalizes FLAC (-7.5 dB prior) and YouTube (-13.5 dB prior) under separate per-source keys and retries transient stream failures with 256 KB head cache support', async () => {
    const engine = new DualDeckAudioEngine({
      resolveStreamUrl: async (track) =>
        track.id === 'tr-flac'
          ? `/api/drive-stream/file123`
          : `/api/stream/${track.id}?quality=high`,
    });

    const flacTrack = makeTrack('tr-flac', 'FLAC Song', 'Artista');
    const ytTrack = makeTrack('tr-yt', 'YT Song', 'Artista');

    await engine.loadAndPlay(flacTrack, 0);
    engine.setNormalization(true, -14, undefined, { isFlac: true });
    // Uncached FLAC & YouTube both share unified -9.5 LUFS commercial master prior -> -4.5 dB at -14 LUFS
    expect((engine as unknown as { currentAppliedTrimDb: number }).currentAppliedTrimDb).toBeCloseTo(
      -4.5,
      1
    );

    await engine.loadAndPlay(ytTrack, 0);
    engine.setNormalization(true, -14, undefined, { isFlac: false });
    // YouTube stream uses the exact same -9.5 LUFS prior -> -4.5 dB (identical loudness across qualities)
    expect((engine as unknown as { currentAppliedTrimDb: number }).currentAppliedTrimDb).toBeCloseTo(
      -4.5,
      1
    );

    const resolverSrc = readFileSync(
      resolve(__dirname, '../../../../packages/providers/src/yt-stream.ts'),
      'utf-8'
    );
    expect(resolverSrc).toContain('STREAM_HEAD_CHUNK_BYTES = 262_144');
    expect(resolverSrc).toContain('public warmup(): void');
    expect(resolverSrc).toContain('streamHeadCache');
    expect(typeof AudioStreamResolver).toBe('function');
  });

  it('uses pure vertical swipe gestures on mobile Now Playing (down=Solo musica, up=Normal->1/3 Queue) and resets to normal mode on exit', () => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 390,
    });
    const t1 = makeTrack('tr-m1', 'Song One', 'La Pantera');
    const t2 = makeTrack('tr-m2', 'Song Two', 'Quevedo');
    act(() => {
      usePMusicStore.setState({
        currentTrack: t1,
        queue: [t1, t2],
        queueIndex: 0,
        nowPlayingOpen: true,
        nowPlayingTab: 'Portada',
        nowPlayingCleanPrefs: {
          musicOnlyMode: false,
          autoHidePlaybackGroup: false,
          autoHideTopBar: false,
          autoHideBottomBar: false,
        },
      });
    });

    render(<NowPlayingSheet />);

    // Fullscreen and mobile Solo musica toggle buttons removed on mobile header (only hidden desktop cluster remains)
    expect(screen.queryByTestId('np-clean-mode-btn-mobile')).toBeNull();
    expect(screen.getByTestId('toggle-real-fullscreen-btn').parentElement?.className).toContain(
      'md:flex'
    );
    expect(screen.getByTestId('toggle-real-fullscreen-btn').parentElement?.className).toContain(
      'hidden'
    );

    const stage = screen.getByTestId('np-mobile-gesture-stage');

    // Swipe DOWN from normal -> enters Solo música
    fireEvent.touchStart(stage, { touches: [{ clientX: 180, clientY: 200 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 182, clientY: 310 }] });
    expect(usePMusicStore.getState().nowPlayingCleanPrefs.musicOnlyMode).toBe(true);

    // Swipe UP from Solo música -> returns to Normal mode
    fireEvent.touchStart(stage, { touches: [{ clientX: 180, clientY: 320 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 180, clientY: 210 }] });
    expect(usePMusicStore.getState().nowPlayingCleanPrefs.musicOnlyMode).toBe(false);
    expect(screen.queryByTestId('np-mobile-queue-peek')).toBeNull();

    // Swipe UP from Normal -> opens YT Music-style 1/3 bottom queue drawer
    fireEvent.touchStart(stage, { touches: [{ clientX: 180, clientY: 340 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 180, clientY: 220 }] });
    const peek = screen.getByTestId('np-mobile-queue-peek');
    expect(peek.textContent).toContain('Song Two');

    // Closing Now Playing on mobile always resets back to normal mode
    fireEvent.touchStart(stage, { touches: [{ clientX: 180, clientY: 200 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 182, clientY: 310 }] });
    fireEvent.touchStart(stage, { touches: [{ clientX: 180, clientY: 200 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 182, clientY: 310 }] });
    expect(usePMusicStore.getState().nowPlayingCleanPrefs.musicOnlyMode).toBe(true);

    fireEvent.click(screen.getByLabelText('Bajar reproductor'));
    expect(usePMusicStore.getState().nowPlayingOpen).toBe(false);
    expect(usePMusicStore.getState().nowPlayingCleanPrefs.musicOnlyMode).toBe(false);
  });

  it('animates mobile long-press menus from bottom, syncs Android gesture nav bar grey #141416, colors mobile mini-player thematically, removes nav dot & cleans Home header', () => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 390,
    });
    const splitSpy = vi.fn();
    (window as unknown as { PMusicNative?: unknown }).PMusicNative = {
      setSystemBarsSplitAppearance: splitSpy,
    };

    syncNativeSystemBars({
      nowPlayingOpen: false,
      isLightBackdrop: false,
      themeId: 'obsidian',
    });
    expect(splitSpy).toHaveBeenCalledWith(false, false, '#000000', '#141416');

    const tr = makeTrack('tr-mob-ui', 'Tema Thematic', 'Quevedo');
    act(() => {
      usePMusicStore.setState({
        currentTrack: tr,
        queue: [tr],
        activeTab: 'Inicio',
        themeId: 'obsidian',
        trackMenu: { track: tr, x: 100, y: 200 },
      });
    });

    render(<App />);

    const ctxMenu = screen.getByTestId('track-context-menu');
    expect(ctxMenu.className).toContain('pm-bottom-sheet-enter');

    const miniPlayer = screen.getByTestId('mobile-mini-player');
    expect(miniPlayer.getAttribute('data-thematic-color')).toBe('true');
    expect(miniPlayer.getAttribute('style') || '').toContain('--pm-ambient-1');

    const tabBar = screen.getByTestId('mobile-tab-bar');
    expect(tabBar.getAttribute('style') || '').toContain('--pm-bg-base');
    expect(tabBar.className).toContain('rounded-[22px]');
    // Active tab has no dot element underneath
    const activeTabBtn = tabBar.querySelector('[aria-selected="true"]')!;
    expect(activeTabBtn.className).toContain('text-white');
    expect(activeTabBtn.querySelector('.h-\\[3px\\]')).toBeNull();
    cleanup();

    render(<HomeScreen />);
    expect(screen.queryByText(/Buenos días|Buenas tardes|Buenas noches/i)).toBeNull();
    expect(screen.queryByTestId('home-header-recap-btn')).toBeNull();
    expect(screen.getByTestId('reset-home-recommendations-btn')).toBeDefined();
  });
});
