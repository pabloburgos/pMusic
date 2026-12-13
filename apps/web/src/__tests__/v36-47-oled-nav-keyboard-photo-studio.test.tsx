// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import { App } from '../App.tsx';
import { MobileNavIcon } from '../components/MobileNavIcons.tsx';
import { CreatePlaylistModal } from '../components/CreatePlaylistModal.tsx';
import { SpotlightSearchModal } from '../components/SpotlightSearchModal.tsx';
import {
  COVER_EDITORIAL_PRESETS,
  COVER_PHOTO_FILTERS,
  buildDesignedPlaylistCoverDataUrl,
} from '../utils/playlist-cover-designer.ts';
import { usePMusicStore } from '../store/usePMusicStore.ts';

const readRepoFile = (rel: string) =>
  readFileSync(resolve(__dirname, '../../../..', rel), 'utf8');

function makeTrack(id: string, title = 'FANTASMA | AVC'): Track {
  return {
    id,
    title,
    artists: [{ id: `art_${id}`, name: 'Tainy' }],
    album: { id: `alb_${id}`, name: 'DATA' },
    durationSec: 210,
    thumbnailUrl: 'https://cdn.example.com/art.jpg',
    source: 'ytmusic',
  };
}

const SAMPLE_SVG_PHOTO =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#2563eb"/></svg>'
  );

describe('v0.36.47 OLED-fade mobile nav + top Spotlight, keyboard-safe modals, photo-driven cover studio, and unified mobile icons', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders OLED-fade mobile navbar with zero active dots, solid filled Buscar & redesigned Biblioteca icons, and opens top Spotlight', () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, writable: true, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 844, writable: true, configurable: true });

    const { container: iconContainer, rerender: rerenderIcon } = render(
      <MobileNavIcon tab="Buscar" active={true} />
    );
    const activeSearchSvg = iconContainer.querySelector('svg[data-icon-filled="true"]');
    expect(activeSearchSvg).toBeTruthy();
    expect(activeSearchSvg?.getAttribute('fill-rule')).toBe('evenodd');

    rerenderIcon(<MobileNavIcon tab="Biblioteca" active={true} />);
    const activeLibSvg = iconContainer.querySelector('svg[data-icon-filled="true"]');
    expect(activeLibSvg).toBeTruthy();
    expect(activeLibSvg?.getAttribute('fill-rule')).toBe('evenodd');
    cleanup();

    const tr = makeTrack('tr-v47-1');
    act(() => {
      usePMusicStore.setState({
        currentTrack: tr,
        queue: [tr],
        queueIndex: 0,
        activeTab: 'Inicio',
        themeId: 'obsidian' as any,
        nowPlayingOpen: false,
        spotlightOpen: false,
      });
    });

    render(<App />);

    const nav = screen.getByTestId('mobile-tab-bar');
    expect(nav.getAttribute('data-mobile-nav-style')).toBe('oled-fade');
    expect(nav.querySelector('.h-1.w-1.rounded-full')).toBeNull();
    expect(screen.queryByTestId('mobile-split-nav-pill')).toBeNull();

    const searchBtn = Array.from(nav.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Buscar')
    );
    expect(searchBtn).toBeTruthy();
    fireEvent.click(searchBtn!);
    expect(usePMusicStore.getState().spotlightOpen).toBe(true);

    // Mini-player heart no longer renders pink rose-500 on mobile
    const miniPlayer = screen.getByTestId('mobile-mini-player');
    expect(miniPlayer.innerHTML).not.toContain('text-rose-500');
  });

  it('anchors SpotlightSearchModal and CreatePlaylistModal at top on mobile with --pm-keyboard-inset spacing', () => {
    act(() => {
      usePMusicStore.setState({
        spotlightOpen: true,
        createPlaylistModalOpen: true,
        showToast: vi.fn() as any,
      });
    });

    render(
      <>
        <SpotlightSearchModal />
        <CreatePlaylistModal />
      </>
    );

    const spotlight = screen.getByTestId('spotlight-search-modal');
    expect(spotlight.className).toContain('items-start');
    expect(spotlight.className).toContain('pb-[calc(0.75rem+var(--pm-keyboard-inset,0px))]');

    const createDialog = screen.getByTestId('create-playlist-modal');
    const createOverlay = createDialog.parentElement!;
    expect(createOverlay.className).toContain('items-start');
    expect(createOverlay.className).toContain('sm:items-center');
    expect(createOverlay.className).toContain('--pm-keyboard-inset');

    const appSrc = readRepoFile('apps/web/src/App.tsx');
    expect(appSrc).toContain('visualViewport');
    expect(appSrc).toContain('--pm-keyboard-inset');
    expect(appSrc).not.toContain('text-rose-500');

    const mobileHubSrc = readRepoFile('apps/web/src/components/MobileHubPage.tsx');
    expect(mobileHubSrc).toContain('<AnimatedSlidersIcon');

    const desktopRightSrc = readRepoFile('apps/web/src/components/DesktopRightPanel.tsx');
    expect(desktopRightSrc).not.toContain('text-rose-500');
  });

  it('provides pro photo-driven cover studio presets (Daily Mix 3x3, Galería, Vinilo, Polaroids) with zero generic AI neon blobs', () => {
    const presetIds = COVER_EDITORIAL_PRESETS.map((p) => p.id);
    expect(presetIds).toContain('daily-mix-9');
    expect(presetIds).toContain('gallery-multi');
    expect(presetIds).toContain('vinyl-real');
    expect(presetIds).toContain('polaroid-fan');
    expect(presetIds).not.toContain('obsidian-aura');
    expect(presetIds).not.toContain('prism-glow');
    expect(COVER_PHOTO_FILTERS.length).toBeGreaterThanOrEqual(10);

    for (const templateId of ['daily-mix-9', 'gallery-multi', 'vinyl-real', 'polaroid-fan'] as const) {
      const svg = decodeURIComponent(
        buildDesignedPlaylistCoverDataUrl({
          title: 'Verano PlayPera',
          templateId,
          filterId: 'natural',
          bgId: 'natural',
          photoDataUrls: [SAMPLE_SVG_PHOTO, SAMPLE_SVG_PHOTO, SAMPLE_SVG_PHOTO],
          fontId: 'bubble3d',
        })
      );
      expect(svg).toContain('<image');
      expect(svg).toContain('Verano');
      expect(svg).toContain('PlayPera');
    }
  });
});
