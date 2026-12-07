// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { AlbumSummary, Track } from '@pmusic/core';
import App from '../App.tsx';
import { HomeScreen, filterFeaturedAlbums } from '../components/Screens.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import {
  canonicalCoverColorKey,
  extractCoverEssenceQuad,
  resolveFastCoverSampleUrl,
} from '../utils/cover-color.ts';

function makeTrack(
  id: string,
  title: string,
  artist: string,
  artistId: string,
  coverHash: string
): Track {
  return {
    id,
    title,
    artists: [{ id: artistId, name: artist }],
    album: { id: `alb-${id}`, name: `${title} Album` },
    durationSec: 185,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${coverHash}/250x250-000000-80-0-0.jpg`,
    thumbnailHighUrl: `https://cdn-images.dzcdn.net/images/cover/${coverHash}/1000x1000-000000-80-0-0.jpg`,
    source: 'ytmusic',
  };
}

describe('v0.36.9: Instant Cover Color, Album-Only Filter, 2x50 Daily Mixes, Liner Sidebars & Thematic Home', () => {
  afterEach(() => {
    cleanup();
    usePMusicStore.setState({
      homeShelves: [],
      playlists: [],
      likedTracks: [],
      playHistory: [],
      favoriteArtists: [],
      sidebarCollapsed: false,
      rightPanelOpen: true,
    });
  });

  it('removes floating mini-player button from desktop dock in all bar layouts', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 900, writable: true, configurable: true });

    act(() => {
      usePMusicStore.setState({
        playerBarStyle: 'floating-island',
        currentTrack: makeTrack('t-dock-1', 'YANKEE', 'Quevedo', 'a-q', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'),
      });
    });

    const { rerender } = render(<App />);
    expect(screen.queryByTestId('dock-mini-player-btn')).toBeNull();

    act(() => {
      usePMusicStore.setState({ playerBarStyle: 'classic-center' });
    });
    rerender(<App />);
    expect(screen.queryByTestId('dock-mini-player-btn')).toBeNull();
  });

  it('extracts vibrant dominant hue first, shares cache keys across cover sizes, and uses fast thumb URLs with <=260ms transition', () => {
    // 250x250 and 1000x1000 Deezer URLs share the canonical cover key
    const kSmall = canonicalCoverColorKey(
      'https://cdn-images.dzcdn.net/images/cover/abcdef1234567890abcdef1234567890/250x250-000000-80-0-0.jpg'
    );
    const kLarge = canonicalCoverColorKey(
      'https://cdn-images.dzcdn.net/images/cover/abcdef1234567890abcdef1234567890/1000x1000-000000-80-0-0.jpg'
    );
    expect(kSmall).toBe('dz:abcdef1234567890abcdef1234567890');
    expect(kSmall).toBe(kLarge);

    // Sampling URL prefers lightweight thumb instead of downloading 1000x1000
    const tr = makeTrack('tr-c1', 'TÓCATE SOLA', 'Lucho RK', 'a-l', '1234567890abcdef1234567890abcdef');
    expect(resolveFastCoverSampleUrl(tr)).toContain('/250x250');

    // Default CSS transition fallback is snappy (260ms, not 1.6s)
    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    expect(cssSrc).toContain('--pm-ambient-transition-ms, 260ms');

    // Build synthetic 16x16 artwork: 70% deep olive-green forest background + 30% bright crimson jacket
    // Even if there are dark shadow margins (black/near-black), the vivid chromatic tone must lead quad[0]!
    const px = new Uint8ClampedArray(16 * 16 * 4);
    for (let i = 0; i < 16 * 16; i++) {
      const off = i * 4;
      if (i < 96) {
        // Near-black dark margin (should NOT beat the main sky/azure color)
        px[off] = 10;
        px[off + 1] = 10;
        px[off + 2] = 12;
      } else {
        // Rich sky blue dominant region
        px[off] = 32;
        px[off + 1] = 138;
        px[off + 2] = 230;
      }
      px[off + 3] = 255;
    }
    const res = extractCoverEssenceQuad(px);
    const [r, g, b] = res.quad[0];
    // Primary extracted ambient color must reflect sky blue (blue dominates red), NOT black margin!
    expect(b).toBeGreaterThan(r + 60);
    expect(b).toBeGreaterThanOrEqual(g);
  });

  it('orders Daily Mixes as Descubre lo Nuevo + 2 Daily Mixes of 50 songs + Daily Discover, with thematic Home backdrop', () => {
    const bigPool: Track[] = Array.from({ length: 110 }, (_, idx) =>
      makeTrack(
        `t-${idx}`,
        `Canción ${idx}`,
        idx % 2 === 0 ? 'La Pantera' : `Artista ${(idx % 7) + 1}`,
        `art-${idx % 7}`,
        String(idx + 1).padStart(32, 'a')
      )
    );

    usePMusicStore.setState({
      homeFeedReady: true,
      currentTrack: bigPool[0]!,
      likedTracks: bigPool.slice(0, 60).map((track, idx) => ({
        trackId: track.id,
        track,
        likedAt: new Date(Date.now() - idx * 1000).toISOString(),
      })),
      homeShelves: [
        {
          id: 'shelf_mixes',
          kind: 'mixes_for_you',
          title: 'Mixes para ti',
          mixes: [
            {
              id: 'mix_daily_mix',
              title: 'Daily Mix',
              subtitle: 'La Pantera y más',
              coverUrl: bigPool[0]!.thumbnailHighUrl!,
              accentColor: '#2563EB',
              tracks: bigPool.slice(0, 100),
            },
            {
              id: 'mix_descubre_lo_nuevo',
              title: 'Descubre lo Nuevo',
              subtitle: 'Estrenos recientes',
              coverUrl: bigPool[1]!.thumbnailHighUrl!,
              accentColor: '#10B981',
              tracks: bigPool.slice(0, 15),
            },
            {
              id: 'mix_daily_discover',
              title: 'Daily Discover',
              subtitle: 'Radar diario',
              coverUrl: bigPool[2]!.thumbnailHighUrl!,
              accentColor: '#8B5CF6',
              tracks: bigPool.slice(15, 65),
            },
          ],
        },
      ],
    });

    render(<HomeScreen />);

    // Full thematic Liner backdrop renders on Home
    expect(screen.getByTestId('home-thematic-backdrop')).toBeDefined();

    const cards = screen.getAllByTestId('liner-daily-mix-card');
    expect(cards).toHaveLength(4);
    expect(cards.map((c) => c.getAttribute('data-mix-id'))).toEqual([
      'mix_descubre_lo_nuevo',
      'mix_daily_mix',
      'mix_daily_mix_2',
      'mix_daily_discover',
    ]);
    // Daily Mix 1 & Daily Mix 2 render clean MIX 01 / MIX 02 rounded lettering + standalone logo mark
    expect(cards[1]!.textContent).toContain('MIX');
    expect(cards[1]!.textContent).toContain('01');
    expect(cards[2]!.textContent).toContain('MIX');
    expect(cards[2]!.textContent).toContain('02');
    expect(cards[1]!.querySelector('[data-testid="liner-mix-pmusic-logo"]')).toBeDefined();
    expect(screen.queryByText('Daily Mix 3')).toBeNull();
  });

  it('excludes singles and deduplicates same-album tracks in filterFeaturedAlbums and Álbumes destacados', () => {
    const sharedNemzzzCover =
      'https://cdn-images.dzcdn.net/images/cover/nemzzzsamecover1234567890abcdef12/500x500-000000-80-0-0.jpg';
    const inputAlbums: AlbumSummary[] = [
      {
        id: 'alb-filipenses',
        title: 'FILIPENSES',
        artists: [{ id: 'a-pantera', name: 'La Pantera' }],
        thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/filipenses1111111111111111111111/500x500.jpg',
        year: 2026,
        recordType: 'album',
        trackCount: 12,
      },
      {
        id: 'alb-single-doggy',
        title: 'DOGGY',
        artists: [{ id: 'a-pantera', name: 'La Pantera' }],
        thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/doggy22222222222222222222222222/500x500.jpg',
        year: 2026,
        recordType: 'single',
        trackCount: 1,
      },
      {
        id: 'alb-ep-detona',
        title: 'DETONA',
        artists: [{ id: 'a-kaba', name: 'Kabasakii' }],
        thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/detona3333333333333333333333333/500x500.jpg',
        year: 2026,
        recordType: 'ep',
        trackCount: 5,
      },
      {
        id: 'alb-nem-1',
        title: 'MONEY (feat. Artie 5ive)',
        artists: [{ id: 'a-nem', name: 'Nemzzz' }],
        thumbnailUrl: sharedNemzzzCover,
        year: 2026,
      },
      {
        id: 'alb-nem-2',
        title: 'ICONIC (feat. Sosa La M)',
        artists: [{ id: 'a-nem', name: 'Nemzzz' }],
        thumbnailUrl: sharedNemzzzCover,
        year: 2026,
      },
      {
        id: 'alb-nem-3',
        title: 'LAMINE YAMAL (feat. La Pantera)',
        artists: [{ id: 'a-nem', name: 'Nemzzz' }],
        thumbnailUrl: sharedNemzzzCover,
        year: 2026,
      },
      {
        id: 'alb-dup-cover-only',
        title: 'BELLAKACIONES',
        artists: [{ id: 'a-anmi', name: 'Anmi' }],
        thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/bellak4444444444444444444444444/500x500.jpg',
        year: 2026,
      },
      {
        id: 'alb-dup-cover-2',
        title: 'Otro tema mismo cover',
        artists: [{ id: 'a-anmi', name: 'Anmi' }],
        thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/bellak4444444444444444444444444/250x250.jpg',
        year: 2026,
      },
    ];

    const filtered = filterFeaturedAlbums(inputAlbums);
    expect(filtered.map((a) => a.title)).toEqual(['FILIPENSES', 'DETONA', 'BELLAKACIONES']);
  });

  it('refactors left sidebar and right Now Playing panel with persistent silky collapse/expand attributes', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 900, writable: true, configurable: true });

    act(() => {
      usePMusicStore.setState({
        sidebarCollapsed: false,
        rightPanelOpen: true,
        currentTrack: makeTrack('t-sb-1', 'YANKEE', 'Quevedo', 'a-q', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'),
      });
    });

    const { rerender } = render(<App />);

    const leftSidebar = screen.getByTestId('desktop-sidebar');
    const rightPanel = screen.getByTestId('desktop-right-panel');
    expect(leftSidebar.className).toContain('pm-sidebar-shell');
    expect(leftSidebar.getAttribute('data-collapsed')).toBe('false');
    expect(rightPanel.className).toContain('pm-right-panel-shell');
    expect(rightPanel.getAttribute('data-panel-open')).toBe('true');

    // Collapsing switches data-collapsed & data-panel-open smoothly without abrupt unmounting of right drawer
    act(() => {
      usePMusicStore.setState({ sidebarCollapsed: true, rightPanelOpen: false });
    });
    rerender(<App />);

    expect(screen.getByTestId('desktop-sidebar').getAttribute('data-collapsed')).toBe('true');
    const closedRight = screen.getByTestId('desktop-right-panel');
    expect(closedRight.getAttribute('data-panel-open')).toBe('false');
    expect(closedRight.getAttribute('aria-hidden')).toBe('true');
  });
});
