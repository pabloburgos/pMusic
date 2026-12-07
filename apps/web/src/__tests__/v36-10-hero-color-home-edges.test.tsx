// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { AlbumDetail } from '@pmusic/core';
import { DetailViewPanel, HomeScreen } from '../components/Screens.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { extractVividBackgroundOrBlendColor } from '../utils/cover-color.ts';

describe('v0.36.10: Seamless Home Edges (Zero Dots), Classic Sidebars/Mix Covers with pMusic Lettering & Vivid/Blended Hero Color', () => {
  afterEach(() => {
    cleanup();
    usePMusicStore.setState({
      homeShelves: [],
      playlists: [],
      likedTracks: [],
      playHistory: [],
      favoriteArtists: [],
      activeDetailView: null,
    });
  });

  it('renders clean Home backdrop without halftone dots and aligns flush with main-content-frame edges', () => {
    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    expect(cssSrc).not.toContain('.pm-home-thematic-mesh');
    expect(cssSrc).toContain('.pm-home-thematic-backdrop');
    expect(cssSrc).toContain('border-radius: 0');

    usePMusicStore.setState({ homeFeedReady: true });
    render(<HomeScreen />);

    const backdrop = screen.getByTestId('home-thematic-backdrop');
    expect(backdrop).toBeDefined();
    expect(backdrop.querySelector('.pm-home-thematic-mesh')).toBeNull();
    expect(backdrop.querySelector('.pm-home-thematic-aurora')).toBeDefined();
  });

  it('restores classic sidebar & mix cover aesthetics while preserving pMusic rounded mix lettering and smooth collapse', () => {
    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    // Rounded pMusic display font kept on Mix lettering
    const mixTypeBlock = cssSrc.split('.pm-liner-mix-type {')[1]?.split('}')[0] ?? '';
    expect(mixTypeBlock).toContain('--pm-font-recap-hero');
    // Left active bar returns to clean accent-primary without neon shadow
    const navBeforeBlock = cssSrc.split('.pm-sidebar-nav-item[aria-selected="true"]::before {')[1]?.split('}')[0] ?? '';
    expect(navBeforeBlock).toContain('var(--pm-accent-primary)');
    expect(navBeforeBlock).not.toContain('box-shadow:');

    // LinerDailyMixCard restores standalone mark without extra SVG rings or corner pill/kicker
    const mixCardSrc = readFileSync(resolve(__dirname, '../components/LinerDailyMixCard.tsx'), 'utf-8');
    expect(mixCardSrc).toContain('<PMusicLogo variant="mark"');
    expect(mixCardSrc).not.toContain('15 DÍAS');
    expect(mixCardSrc).not.toContain('strokeDasharray');
  });

  it('picks vivid background hue around 0/360 red wraparound first, and blends balanced multicolor covers gracefully', () => {
    // Case A: 32x32 cover with bright red/vermilion background around perimeter & blue jacket center (like SORDO DE UN PIE)
    const w = 32;
    const h = 32;
    const redBgPx = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const off = (y * w + x) * 4;
        const inCenter = x >= 8 && x < 24 && y >= 8 && y < 24;
        if (inCenter) {
          // Deep denim blue subject
          redBgPx[off] = 28;
          redBgPx[off + 1] = 68;
          redBgPx[off + 2] = 148;
        } else {
          // Alternating crisp red (356°) and scarlet-orange (8°) to test circular mean around 0°!
          redBgPx[off] = 242;
          redBgPx[off + 1] = (x + y) % 2 === 0 ? 18 : 34;
          redBgPx[off + 2] = (x + y) % 2 === 0 ? 32 : 12;
        }
        redBgPx[off + 3] = 255;
      }
    }
    const vividRes = extractVividBackgroundOrBlendColor(redBgPx, w, h);
    expect(vividRes.isVividBackground).toBe(true);
    // Hero color must stay strictly warm red/crimson (R dominates G and B)
    expect(vividRes.heroRgb[0]).toBeGreaterThan(vividRes.heroRgb[1] + 55);
    expect(vividRes.heroRgb[0]).toBeGreaterThan(vividRes.heroRgb[2] + 55);

    // Case B: Balanced muted pastel multi-tone cover with no vivid background -> blends smoothly
    const mutedPx = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const off = i * 4;
      if (i % 3 === 0) {
        mutedPx[off] = 180;
        mutedPx[off + 1] = 165;
        mutedPx[off + 2] = 150;
      } else if (i % 3 === 1) {
        mutedPx[off] = 135;
        mutedPx[off + 1] = 148;
        mutedPx[off + 2] = 162;
      } else {
        mutedPx[off] = 158;
        mutedPx[off + 1] = 150;
        mutedPx[off + 2] = 144;
      }
      mutedPx[off + 3] = 255;
    }
    const blendRes = extractVividBackgroundOrBlendColor(mutedPx, w, h);
    expect(blendRes.isVividBackground).toBe(false);
    expect(blendRes.heroRgb[0]).toBeGreaterThan(20);
  });

  it('renders clean characteristic gradient backdrop instead of blotchy blur-2xl image on album hero banners', () => {
    const albumDetail: AlbumDetail = {
      album: {
        id: 'alb-sordo',
        title: 'SORDO DE UN PIE',
        artists: [{ id: 'a-lucho', name: 'Lucho RK' }],
        year: 2026,
        thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/sordo1111111111111111111111111/500x500.jpg',
        recordType: 'album',
        trackCount: 16,
      },
      tracks: [
        {
          id: 'tr-contigo',
          title: 'CONTIGO',
          artists: [{ id: 'a-lucho', name: 'Lucho RK' }],
          album: { id: 'alb-sordo', name: 'SORDO DE UN PIE' },
          durationSec: 177,
          thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/sordo1111111111111111111111111/250x250.jpg',
          source: 'ytmusic',
        },
      ],
    };

    usePMusicStore.setState({
      activeDetailView: { kind: 'album', data: albumDetail },
      nowPlayingOpen: false,
    });

    render(<DetailViewPanel />);

    const heroBanner = screen.getByTestId('album-hero-banner');
    expect(heroBanner.querySelector('[data-testid="hero-characteristic-backdrop"]')).toBeDefined();
    // Should NOT render a blur-2xl full-bleed img background
    expect(heroBanner.querySelector('img.blur-2xl')).toBeNull();
  });
});
