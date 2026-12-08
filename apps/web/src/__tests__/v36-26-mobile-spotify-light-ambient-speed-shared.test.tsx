// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { AudioQualityBadge } from '../components/AudioQualityBadge.tsx';
import { TrackListRow } from '../components/Screens.tsx';
import { SocialScreen } from '../components/SocialScreen.tsx';

function makeTrack(id: string, title: string, artist: string, withAddedBy = true): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${id}`, name: artist }],
    album: { id: `alb-${id}`, name: 'Test Album' },
    durationSec: 185,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${id.padEnd(32, 'b')}/250x250-000000-80-0-0.jpg`,
    thumbnailHighUrl: `https://cdn-images.dzcdn.net/images/cover/${id.padEnd(32, 'b')}/1000x1000-000000-80-0-0.jpg`,
    source: 'ytmusic',
    ...(withAddedBy
      ? {
          addedBy: {
            userId: 'usr-1',
            username: 'pablo',
            displayName: 'Pablo Burgos',
          },
        }
      : {}),
  };
}

describe('v0.36.26: Spotify Mobile Mini-Player, Floating Nav, Light Theme Polish, Ambient GPU Expand, Android Stream Speed & Shared addedBy', () => {
  afterEach(() => {
    cleanup();
    usePMusicStore.setState({
      themeId: 'obsidian',
      streamQuality: 'high',
      socialSubTab: 'jam',
      activeJamSession: null,
      authState: {
        ...usePMusicStore.getState().authState,
        connected: false,
        userId: null,
        email: null,
      },
    });
  });

  it('uses solid thematic color, white text/icons, bare Play/Pause icon and flush white progress bar on mobile mini-player + floating mobile nav pill + bare desktop update icon', () => {
    const appSrc = readFileSync(resolve(__dirname, '../App.tsx'), 'utf-8');

    // Solid backgroundColor instead of gradient wash on mobile mini-player
    expect(appSrc).toContain(
      "backgroundColor: 'color-mix(in srgb, var(--pm-ambient-1, #27272f) 66%, #14141A)'"
    );
    expect(appSrc).not.toContain('linear-gradient(135deg, color-mix(in srgb, var(--pm-ambient-1');
    // Bare white Play/Pause button on mini-player (no pm-btn-primary white circle box)
    expect(appSrc).toContain('data-testid="mobile-play-btn"');
    const mobilePlayIdx = appSrc.indexOf('data-testid="mobile-play-btn"');
    const mobilePlaySnippet = appSrc.slice(mobilePlayIdx, mobilePlayIdx + 380);
    expect(mobilePlaySnippet).toContain('bg-transparent !text-white');
    expect(mobilePlaySnippet).not.toContain('pm-btn-primary');

    // Flush-bottom always-white MobileMiniProgressBar
    const miniProgIdx = appSrc.indexOf('const MobileMiniProgressBar');
    const miniProgSnippet = appSrc.slice(miniProgIdx, miniProgIdx + 680);
    expect(miniProgSnippet).toContain('absolute inset-x-2.5 bottom-0');
    expect(miniProgSnippet).toContain("backgroundColor: '#FFFFFF'");

    // Floating glass pill nav bar + theme-adaptive bottom scrim + no profile shadow
    expect(appSrc).toContain('data-testid="mobile-tab-bar"');
    const tabBarIdx = appSrc.indexOf('data-testid="mobile-tab-bar"');
    const tabBarSnippet = appSrc.slice(tabBarIdx, tabBarIdx + 420);
    expect(tabBarSnippet).toContain('rounded-[22px]');
    expect(tabBarSnippet).toContain('backdrop-blur-2xl');
    expect(appSrc).toContain('var(--pm-bg-base)');

    const profileBtnIdx = appSrc.indexOf('data-testid="mobile-profile-btn"');
    const profileBtnSnippet = appSrc.slice(profileBtnIdx, profileBtnIdx + 280);
    expect(profileBtnSnippet).not.toContain('drop-shadow-[0_4px_14px_rgba(0,0,0,0.45)]');

    // Bare emerald green desktop update button with no ring, circle bg or dot
    const updBtnIdx = appSrc.indexOf('data-testid="desktop-update-available-btn"');
    const updBtnSnippet = appSrc.slice(updBtnIdx, updBtnIdx + 460);
    expect(updBtnSnippet).toContain('text-emerald-500');
    expect(updBtnSnippet).not.toContain('ring-1');
    expect(updBtnSnippet).not.toContain('bg-emerald-500/18');
    expect(updBtnSnippet).not.toContain('h-2 w-2 rounded-full bg-emerald-400');
  });

  it('renders high-contrast AudioQualityBadge accents & dark popover typography in nordic-light', () => {
    usePMusicStore.setState({ themeId: 'nordic-light', streamQuality: 'high' });

    render(
      <AudioQualityBadge
        quality={{
          tier: 'high',
          codec: 'Opus',
          bitrateKbps: 160,
          sampleRateHz: 48_000,
          source: 'stream',
          isOffline: false,
        }}
      />
    );

    const badge = screen.getByTestId('audio-quality-badge');
    // Cobalt #3B5BDB converts to rgb(59, 91, 219) in jsdom style
    expect(badge.style.color).toBe('rgb(59, 91, 219)');
    fireEvent.click(badge);

    const popover = screen.getByTestId('audio-quality-tooltip');
    expect(popover.innerHTML).toContain('text-[#1C1915]');
    expect(popover.innerHTML).toContain('text-[#575046]');
    expect(popover.innerHTML).not.toContain('text-white/65');
  });

  it('fixes volume slider thickness, defines --pm-page-stage-bg for light banner blending & adapts SocialScreen for nordic-light', () => {
    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    const heroSrc = readFileSync(resolve(__dirname, '../components/DailyMixHeroBanner.tsx'), 'utf-8');

    expect(cssSrc).toContain('height: 6px !important;');
    expect(cssSrc).toContain('min-height: 6px !important;');
    expect(cssSrc).toContain('.pm-range-liner-volume::-webkit-slider-runnable-track');
    expect(cssSrc).toContain('--pm-page-stage-bg: #F4EFE6;');
    expect(cssSrc).toContain('html[data-theme="nordic-light"] .pm-glass-regular:not(.pm-hud-dark)');
    expect(heroSrc).toContain('var(--pm-page-stage-bg, var(--pm-bg-stage))');

    usePMusicStore.setState({
      themeId: 'nordic-light',
      socialSubTab: 'jam',
      authState: {
        ...usePMusicStore.getState().authState,
        connected: true,
        userId: 'usr-light',
        email: 'light@pmusic.app',
      },
    });
    render(<SocialScreen />);
    const container = document.body.innerHTML;
    expect(container).toContain('text-emerald-700');
    expect(container).toContain('bg-black/[0.04]');
    expect(container).not.toContain('bg-black/35');
  });

  it('hides track-added-by-pill on local playlists and shows it vertically centered right of metadata when showAddedBy is enabled', () => {
    const t = makeTrack('tr1', 'Lucy', 'Lucho RK, La Pantera', true);

    render(<TrackListRow track={t} index={0} />);
    expect(screen.queryByTestId('track-added-by-pill')).toBeNull();
    cleanup();

    render(<TrackListRow track={t} index={0} showAddedBy />);
    const pill = screen.getByTestId('track-added-by-pill');
    expect(pill).toBeTruthy();
    expect(pill.className).toContain('self-center');
    expect(pill.textContent).toContain('Pablo Burgos');
  });

  it('guards NowPlaying initial mount animations, keeps Ambiental at balanced mid-height with GPU-only expand transform & speeds up Android stream proxy', () => {
    const overlaysSrc = readFileSync(resolve(__dirname, '../components/Overlays.tsx'), 'utf-8');
    const storeSrc = readFileSync(resolve(__dirname, '../store/usePMusicStore.ts'), 'utf-8');
    const buildApkSrc = readFileSync(
      resolve(__dirname, '../../../mobile/scripts/build-apk.mjs'),
      'utf-8'
    );

    // Overlays: initial mount animation guard + thematic base + GPU-only Ambiental expand
    expect(overlaysSrc).toContain('sheetTabAnimEnabled');
    expect(overlaysSrc).toContain('hasTrackChangedInSheetRef');
    expect(overlaysSrc).toContain('aspect-square w-full max-h-[58dvh]');
    expect(overlaysSrc).toContain('h-[calc(100vw-4.25rem)] max-h-[43dvh] min-h-[26dvh]');
    expect(overlaysSrc).toContain("'-translate-y-[15dvh]'");
    expect(overlaysSrc).toContain('-translate-y-[8%] scale-[0.96]');

    // Store: no duplicate same-signature shelf/library swaps on startup
    expect(storeSrc).toContain('getShelfSignature');
    expect(storeSrc).toContain('plSig(prev.playlists)');

    // Android stream proxy speed & reliability
    expect(buildApkSrc).not.toContain('tailFuture');
    expect(buildApkSrc).toContain('"bytes=0-65535"');
    expect(buildApkSrc).toContain('"ANDROID_VR", "IOS", "ANDROID", "ANDROID_21"');
    expect(buildApkSrc).toContain('Math.min(2, orderedJson.size())');
    expect(buildApkSrc).toContain('searchStandardYoutube(ytPrimaryQuery');
    expect(buildApkSrc).toContain('ytBotCooldownUntilMs = System.currentTimeMillis() + 8000L');
  });
});
