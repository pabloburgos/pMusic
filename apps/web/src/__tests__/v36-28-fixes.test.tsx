// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import { DesktopRightPanel } from '../components/DesktopRightPanel.tsx';
import {
  buildDailyBannerCacheKey,
  canonicalizeBannerCoverUrls,
  getCachedDailyMixBannerUrl,
  getLocalDayKey,
  setCachedDailyMixBannerUrlForTest,
} from '../utils/daily-mix-banner-cache.ts';
import { APP_VERSION } from '../utils/app-updater.ts';
import { usePMusicStore } from '../store/usePMusicStore.ts';

function makeTrack(id: string, title: string, artist: string): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${id}`, name: artist }],
    album: { id: `alb-${id}`, name: 'Test Album' },
    durationSec: 205,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${id.padEnd(32, 'a')}/250x250-000000-80-0-0.jpg`,
    thumbnailHighUrl: `https://cdn-images.dzcdn.net/images/cover/${id.padEnd(32, 'a')}/1000x1000-000000-80-0-0.jpg`,
    source: 'ytmusic',
  };
}

describe('v0.36.28: Dark volume slider, Modo Rápido race protection, Now Playing zero-flash, 0ms Daily Mix cache & mobile framing', () => {
  afterEach(() => {
    cleanup();
    usePMusicStore.setState({
      rightPanelOpen: true,
      currentTrack: makeTrack('t1', 'First Track', 'Artist One'),
      queue: [],
      queueIndex: 0,
      recommendedQueue: [],
    });
  });

  it('fixes dark mode volume slider specificity and removes Now Playing track-swap unmount keys/flashes', () => {
    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    expect(cssSrc).toContain('input[type="range"].pm-range-liner-volume');
    expect(cssSrc).toContain('html[data-theme="nordic-light"] input[type="range"].pm-range-liner-volume');
    expect(cssSrc).toContain('#FFFFFF var(--pm-fill, 80%)');
    expect(cssSrc).toContain('rgba(255, 255, 255, 0.22) var(--pm-fill, 80%)');
    expect(cssSrc).toContain('#1C1915 var(--pm-fill, 80%)');
    expect(cssSrc).toContain('rgba(28, 25, 21, 0.18) var(--pm-fill, 80%)');

    const t1 = makeTrack('t1', 'Track Alpha', 'Cruz Cafuné');
    const t2 = makeTrack('t2', 'Track Beta', 'Quevedo');
    usePMusicStore.setState({
      rightPanelOpen: true,
      currentTrack: t1,
      queue: [t1, t2],
      queueIndex: 0,
    });

    render(<DesktopRightPanel isShortViewport={false} />);
    const panel = screen.getByTestId('desktop-right-panel');
    expect(panel.innerHTML).not.toContain('pm-np-track-swap');

    const rightPanelSrc = readFileSync(
      resolve(__dirname, '../components/DesktopRightPanel.tsx'),
      'utf-8'
    );
    expect(rightPanelSrc).not.toContain('pm-np-track-swap');
    expect(rightPanelSrc).not.toContain('key={`np-meta-${currentTrack.id}`}');
    expect(rightPanelSrc).not.toContain('key={`np-meta-compact-${currentTrack.id}`}');

    const overlaysSrc = readFileSync(
      resolve(__dirname, '../components/Overlays.tsx'),
      'utf-8'
    );
    expect(overlaysSrc).not.toContain('key={`np-showcase-title-${currentTrack.id}`}');
  });

  it('provides synchronous 0ms Daily Mix banner lookup via canonicalized URLs and day-scoped playlist cache, plus removes Daily Mix fade delay', () => {
    const today = getLocalDayKey();
    const rawList = [
      'https://cdn-images.dzcdn.net/images/cover/abc123/250x250-000000-80-0-0.jpg',
      'https://cdn-images.dzcdn.net/images/cover/abc123/1000x1000-000000-80-0-0.jpg',
      'https://lh3.googleusercontent.com/xyz=w120-h120-l90-rj',
    ];
    const canon = canonicalizeBannerCoverUrls(
      rawList,
      'https://lh3.googleusercontent.com/xyz=w544-h544-l90-rj'
    );
    expect(canon).toHaveLength(2);

    setCachedDailyMixBannerUrlForTest('mix_daily_mix', today, canon, 'blob:pmusic-test-banner');
    // Same playlist/day hits immediately even with differing trailing fallback covers
    expect(
      getCachedDailyMixBannerUrl('mix_daily_mix', today, [canon[0]!])
    ).toBe('blob:pmusic-test-banner');
    // Different day misses cleanly
    expect(getCachedDailyMixBannerUrl('mix_daily_mix', '1999-01-01', canon)).toBeNull();
    expect(buildDailyBannerCacheKey('mix_daily_mix', today, canon)).toContain(
      `mix_daily_mix::${today}::`
    );

    const storeSrc = readFileSync(resolve(__dirname, '../store/usePMusicStore.ts'), 'utf-8');
    expect(storeSrc).toContain("canonicalShelves.find((s) => s.kind === 'mixes_for_you')");
    expect(storeSrc).toContain('hydrateDailyMixBannerCacheFromDb');
    expect(storeSrc).toContain('fastUpgradeInFlightTrackId');

    const screensSrc = readFileSync(resolve(__dirname, '../components/Screens.tsx'), 'utf-8');
    expect(screensSrc).toContain("isDailyMix ? 'space-y-6' : 'pm-page-enter space-y-6'");
    expect(screensSrc).toContain('prewarmDailyMixBannersInBackground');

    const appSrc = readFileSync(resolve(__dirname, '../App.tsx'), 'utf-8');
    expect(appSrc).toContain("activeDetailView.data.playlist.source === 'mix'");
  });

  it('frames Mobile Ambiental cover normally expanded and full-square on queue expand, keeps mobile nav bar pill, and bumps versions to 0.36.29 / 132', () => {
    const overlaysSrc = readFileSync(resolve(__dirname, '../components/Overlays.tsx'), 'utf-8');
    expect(overlaysSrc).toContain('h-[56dvh] w-full');
    expect(overlaysSrc).toContain('aspect-square w-full max-h-[46dvh]');

    const appSrc = readFileSync(resolve(__dirname, '../App.tsx'), 'utf-8');
    expect(appSrc).toContain('bg-[#141418]/90');

    const rootPkg = JSON.parse(
      readFileSync(resolve(__dirname, '../../../../package.json'), 'utf-8')
    ) as { version: string };
    expect(APP_VERSION).toBe('0.36.32');
    expect(rootPkg.version).toBe('0.36.32');
  });
});
