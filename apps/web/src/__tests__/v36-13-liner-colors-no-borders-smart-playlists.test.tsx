// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import { DetailViewPanel, LibraryScreen } from '../components/Screens.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';

function makeTrack(id: string, title: string, artist: string, hash: string): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${id}`, name: artist }],
    album: { id: `alb-${id}`, name: 'FILIPENSES' },
    durationSec: 170,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${hash}/250x250-000000-80-0-0.jpg`,
    thumbnailHighUrl: `https://cdn-images.dzcdn.net/images/cover/${hash}/1000x1000-000000-80-0-0.jpg`,
    source: 'ytmusic',
  };
}

describe('v0.36.13: Literal Liner Palette, Zero Borders, Clean Track Rows & Smart Playlist Views', () => {
  afterEach(() => {
    cleanup();
    usePMusicStore.setState({
      libraryCategory: 'Todo',
      libraryFilterQuery: '',
      activeDetailView: null,
    });
  });

  it('uses literal Liner grayscale tokens, removes borders on stage & tracklist cards, and removes left line on active nav items', () => {
    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    expect(cssSrc).toContain('--pm-bg-canvas: #000000;');
    expect(cssSrc).toContain('--pm-bg-stage: #0A0A0A;');
    expect(cssSrc).toContain('--pm-bg-surface: #141414;');
    expect(cssSrc).toContain('--pm-bg-hover: #262626;');

    const stageBlock = cssSrc.split('.pm-stage-surface {')[1]?.split('}')[0] ?? '';
    expect(stageBlock).toContain('border: none !important');

    const tracklistBlock = cssSrc.split('.pm-tracklist-card {')[1]?.split('}')[0] ?? '';
    expect(tracklistBlock).toContain('border: none !important');
    expect(tracklistBlock).toContain('background: transparent');

    expect(cssSrc).not.toContain('.pm-sidebar-nav-item[aria-selected="true"]::before');
  });

  it('renders clean playlist track rows with NO track numbers and NO GripVertical dots while staying draggable', async () => {
    const tr = makeTrack('tr-row-1', 'SHARINGAN', 'La Pantera', 'dddddddddddddddddddddddddddddddd');
    act(() => {
      usePMusicStore.setState({
        activeDetailView: {
          kind: 'album',
          data: {
            album: {
              id: 'alb-filipenses',
              title: 'FILIPENSES',
              artists: [{ id: 'ar-lp', name: 'La Pantera' }],
              thumbnailUrl: tr.thumbnailUrl,
            },
            tracks: [tr],
          },
        },
      });
    });

    const { container } = render(<DetailViewPanel />);
    let row: HTMLElement | null = null;
    await waitFor(() => {
      row = container.querySelector('[data-track-row-id="tr-row-1"]') as HTMLElement | null;
      expect(row).not.toBeNull();
    });
    expect(row!.className).toContain('cursor-grab');
    expect(row!.getAttribute('data-track-row-id')).toBe('tr-row-1');
    // No GripVertical svg or track index number "1"
    expect(row!.querySelector('svg.lucide-grip-vertical')).toBeNull();
    expect(row!.textContent?.startsWith('1')).toBe(false);
  });

  it('hides inline downloads list from Library Todo, keeps large frameless hero icons, and opens Likes/Recent/Downloads as full playlist views', async () => {
    const tr1 = makeTrack('tr-smart-1', 'RUN AWAY', 'La Pantera', 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee');
    const tr2 = makeTrack('tr-smart-2', 'SHARINGAN', 'La Pantera', 'ffffffffffffffffffffffffffffffff');

    act(() => {
      usePMusicStore.setState({
        libraryCategory: 'Todo',
        libraryFilterQuery: '',
        likedTracks: [{ trackId: tr1.id, track: tr1, likedAt: new Date().toISOString() }],
        playHistory: [
          {
            id: 'hist-1',
            trackId: tr2.id,
            track: tr2,
            playedAt: new Date().toISOString(),
            playedSec: 90,
            completionRatio: 0.7,
            signalType: 'play',
          },
        ],
        offlineEntries: [{ trackId: tr1.id, sizeBytes: 3_000_000 }],
        offlineTrackMeta: { [tr1.id]: tr1 },
      });
    });

    render(<LibraryScreen />);

    // Inline downloads section must NOT appear at the bottom of Library Todo
    expect(screen.queryByTestId('library-downloads-section')).toBeNull();

    // Large frameless icons without border/ring wrappers
    const likesCard = screen.getByTestId('library-hero-card-likes');
    const likesIconSvg = likesCard.querySelector('svg.lucide-heart');
    expect(likesIconSvg?.getAttribute('class')).toContain('h-[76px]');

    // Opening Likes shows full Playlist-style smart view
    fireEvent.click(likesCard);
    expect(screen.getByTestId('library-smart-playlist-view')).toBeDefined();
    expect(screen.getByTestId('detail-tracklist-card')).toBeDefined();
    await waitFor(() => {
      expect(screen.getByTestId('library-smart-playlist-view').textContent).toContain('RUN AWAY');
    });

    // Return to Biblioteca and open Descargas playlist view
    fireEvent.click(screen.getByRole('button', { name: 'Biblioteca' }));
    fireEvent.click(screen.getByTestId('library-hero-card-offline'));
    expect(screen.getByTestId('library-smart-playlist-view')).toBeDefined();
    expect(screen.getByTestId('library-downloads-section')).toBeDefined();
    expect(screen.getByTestId('clear-all-offline-btn')).toBeDefined();

    // Return to Biblioteca and open Recent playlist view
    fireEvent.click(screen.getByRole('button', { name: 'Biblioteca' }));
    fireEvent.click(screen.getByTestId('library-hero-card-recent'));
    expect(screen.getByTestId('library-smart-playlist-view')).toBeDefined();
    await waitFor(() => {
      expect(screen.getByTestId('library-smart-playlist-view').textContent).toContain('SHARINGAN');
    });
  });
});
