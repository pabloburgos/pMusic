// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { AlbumSummary, Track } from '@pmusic/core';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { HomeScreen } from '../components/Screens.tsx';

function makeTrack(
  id: string,
  title: string,
  artist: string,
  artistId: string,
  coverId = id
): Track {
  return {
    id,
    title,
    artists: [{ id: artistId, name: artist }],
    album: { id: `alb-${id}`, name: `${title} Album` },
    durationSec: 192,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${coverId}/250x250-000000-80-0-0.jpg`,
    thumbnailHighUrl: `https://cdn-images.dzcdn.net/images/cover/${coverId}/1000x1000-000000-80-0-0.jpg`,
    source: 'ytmusic',
  };
}

describe('v0.36.8 Liner-inspired Home redesign & halftone Daily Mixes with pMusic logo', () => {
  afterEach(() => {
    cleanup();
    usePMusicStore.setState({
      homeShelves: [],
      playlists: [],
      likedTracks: [],
      playHistory: [],
      favoriteArtists: [],
    });
  });

  it('defines Liner two-weight heading & halftone dot-matrix cover classes in index.css', () => {
    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    expect(cssSrc).toContain('--pm-liner-heading-accent:');
    expect(cssSrc).toContain('.pm-liner-heading {');
    expect(cssSrc).toContain('.pm-liner-heading-accent {');
    expect(cssSrc).toContain('.pm-liner-halftone-img {');
    expect(cssSrc).toContain('.pm-liner-halftone-fallback {');
    expect(cssSrc).toContain('.pm-liner-mix-type {');
    expect(cssSrc).toContain('.pm-liner-mix-word {');
    expect(cssSrc).toContain('.pm-liner-mix-num {');
  });

  it('renders Home without filter chips, displays Liner headings, and generates 5+ halftone Daily Mix cards with pMusic logo', () => {
    const pool: Track[] = [
      makeTrack('t1', 'DOGGY', 'La Pantera', 'a-pantera', 'c1'),
      makeTrack('t2', 'PLAYA DEL INGLÉS', 'Quevedo', 'a-quevedo', 'c2'),
      makeTrack('t3', 'TÓCATE SOLA', 'Lucho RK', 'a-lucho', 'c3'),
      makeTrack('t4', 'POLARIS', 'Saiko', 'a-saiko', 'c4'),
      makeTrack('t5', 'MONACO', 'Bad Bunny', 'a-badbunny', 'c5'),
      makeTrack('t6', 'MODELITO', 'Mora', 'a-mora', 'c6'),
      makeTrack('t7', 'QLONA', 'Karol G', 'a-karol', 'c7'),
    ];
    const albums: AlbumSummary[] = [
      {
        id: 'al-1',
        title: 'Filipenses',
        artists: [{ id: 'a-pantera', name: 'La Pantera' }],
        thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/al1/500x500-000000-80-0-0.jpg',
        year: 2025,
      },
    ];

    usePMusicStore.setState({
      homeFeedReady: true,
      currentTrack: pool[0]!,
      likedTracks: pool.map((track, idx) => ({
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
              subtitle: 'La Pantera, Quevedo y más',
              coverUrl: pool[0]!.thumbnailHighUrl!,
              accentColor: '#1D4ED8',
              tracks: pool,
            },
            {
              id: 'mix_descubre_lo_nuevo',
              title: 'Descubre lo Nuevo',
              subtitle: 'Estrenos recientes',
              coverUrl: pool[1]!.thumbnailHighUrl!,
              accentColor: '#7C3AED',
              tracks: [pool[1]!, pool[2]!, pool[3]!, pool[4]!],
            },
            {
              id: 'mix_daily_discover',
              title: 'Daily Discover',
              subtitle: 'Nuevos sonidos para ti',
              coverUrl: pool[2]!.thumbnailHighUrl!,
              accentColor: '#0EA5E9',
              tracks: [pool[4]!, pool[5]!, pool[6]!, pool[0]!],
            },
          ],
        },
        {
          id: 'shelf_releases',
          kind: 'favorite_new_releases',
          title: 'Álbumes destacados',
          albums,
        },
      ],
    });

    render(<HomeScreen />);

    // Filter chips must be completely removed
    expect(screen.queryByRole('tablist', { name: /Filtros de inicio/i })).toBeNull();

    // Two-weight Liner editorial headings must render (greeting removed in v0.36.20)
    const headings = Array.from(document.querySelectorAll('h1.pm-liner-heading, h2.pm-liner-heading'));
    expect(headings.length).toBeGreaterThanOrEqual(2);
    expect(headings.some((h) => /Mixes\s+diarios/i.test(h.textContent ?? ''))).toBe(true);
    expect(headings.some((h) => /Álbumes\s+destacados/i.test(h.textContent ?? ''))).toBe(true);

    // Exactly 4 ordered Liner mix cards: Descubre lo Nuevo -> Daily Mix 1 -> Daily Mix 2 -> Daily Discover
    const mixCards = screen.getAllByTestId('liner-daily-mix-card');
    expect(mixCards.length).toBe(4);

    const mixTitles = mixCards.map((c) => {
      const btn = c.querySelector('button[aria-label^="Abrir "]');
      return btn?.getAttribute('aria-label')?.replace(/^Abrir\s+/, '') ?? '';
    });
    expect(mixTitles).toEqual(['Descubre lo Nuevo', 'Daily Mix 1', 'Daily Mix 2', 'Daily Discover']);

    const mix1 = mixCards[1]!;
    expect(within(mix1).getByTestId('liner-mix-pmusic-logo')).toBeDefined();
    expect(within(mix1).getByTestId('liner-mix-halftone-art')).toBeDefined();
    expect(mix1.textContent).toContain('MIX');
    expect(mix1.textContent).toContain('01');
    expect(mix1.textContent).toContain('Daily Mix 1');
    expect(screen.queryByText('Daily Mix 3')).toBeNull();
  });
});
