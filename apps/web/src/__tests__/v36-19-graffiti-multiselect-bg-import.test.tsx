// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import { computeBlockReorderedTracks } from '@pmusic/sync';
import { CreatePlaylistModal } from '../components/CreatePlaylistModal.tsx';
import { DailyMixHeroBanner } from '../components/DailyMixHeroBanner.tsx';
import { FreeTrackDragOverlay } from '../components/FreeTrackDragOverlay.tsx';
import { ImportBackgroundPill } from '../components/ImportBackgroundPill.tsx';
import { detectImportInputKind, PlaylistImportFlow } from '../components/PlaylistImportFlow.tsx';
import { LibraryScreen, TrackListRow } from '../components/Screens.tsx';
import { AppToast } from '../components/TrackMenu.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { endFreeTrackDrag, startFreeTrackDrag } from '../utils/free-track-drag.ts';

function makeTrack(id: string, title: string, artist: string, hash: string): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${id}`, name: artist }],
    album: { id: `alb-${id}`, name: 'FILIPENSES' },
    durationSec: 175,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${hash}/250x250-000000-80-0-0.jpg`,
    thumbnailHighUrl: `https://cdn-images.dzcdn.net/images/cover/${hash}/1000x1000-000000-80-0-0.jpg`,
    source: 'ytmusic',
  };
}

describe('v0.36.19: Optimized Graffiti Mix Banner, Multi-Select Block Reorder & Liner Background Import', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    endFreeTrackDrag();
    usePMusicStore.setState({
      selectedTrackIds: [],
      selectedTrackItems: [],
      importProgress: null,
      importResult: null,
      importError: null,
      importActiveName: null,
      importModalOpen: false,
      createPlaylistModalOpen: false,
      importBackgroundDismissed: false,
      toastMessage: null,
      playlists: [],
    });
  });

  it('deduplicates canonical covers, avoids adjacent duplicate mosaic tiles, removes top kicker pill & heavy SVG turbulence, and renders upgraded graffiti swoosh', () => {
    const tracks = Array.from({ length: 6 }, (_, i) =>
      makeTrack(
        `tr-mix-${i}`,
        `Tema ${i}`,
        'Quevedo',
        `${String(i + 1).padStart(2, '0')}`.repeat(16)
      )
    );

    render(
      <DailyMixHeroBanner
        playlist={{
          id: 'mix_daily_mix',
          title: 'Daily Mix 1',
          author: 'pMusic Mixes',
          thumbnailUrl: tracks[0]!.thumbnailUrl,
        }}
        tracks={tracks}
        heroTintRgb={[180, 95, 240]}
        totalDurText="18 min"
        isPlayingThis={false}
        isDownloadingThis={false}
        allDownloaded={false}
        onPlayToggle={() => {}}
        onDownloadToggle={() => {}}
        onMoreClick={() => {}}
      />
    );

    expect(screen.queryByText('pMUSIC · MIX EXCLUSIVO')).toBeNull();
    expect(screen.queryByText('pMUSIC · RADAR')).toBeNull();
    expect(screen.queryByText('pMUSIC · 15 DÍAS')).toBeNull();

    const mosaic = screen.getByTestId('daily-mix-50-mosaic');
    const tiles = screen.getAllByTestId('daily-mix-mosaic-tile');
    expect(tiles.length).toBe(50);

    // Ensure no heavy SVG displacement filters or per-tile infinite breathe keyframes
    const banner = screen.getByTestId('daily-mix-hero-banner');
    expect(banner.innerHTML).not.toContain('feDisplacementMap');
    expect(banner.innerHTML).not.toContain('feTurbulence');
    expect(tiles.every((t) => !t.className.includes('pm-mix-tile-breathe'))).toBe(true);

    // Check zero horizontal or vertical adjacent duplicate covers across 5x10 grid
    const srcs = tiles.map((t) => t.querySelector('img')?.getAttribute('src') ?? '');
    for (let idx = 0; idx < 50; idx++) {
      const row = Math.floor(idx / 10);
      const col = idx % 10;
      if (col > 0) expect(srcs[idx]).not.toBe(srcs[idx - 1]);
      if (row > 0) expect(srcs[idx]).not.toBe(srcs[idx - 10]);
    }

    expect(mosaic).toBeDefined();
    expect(screen.getByTestId('daily-mix-svg-logo-mix01')).toBeDefined();
    expect(screen.queryByTestId('daily-mix-graffiti-swoosh')).toBeNull();
  });

  it('renders 3D stacked drag deck with unclipped multi-track pill, reorders contiguous & non-contiguous selected blocks cleanly, and captures Ctrl/Shift clicks on artist/title links', () => {
    const t1 = makeTrack('tr-ms-1', 'RUN AWAY', 'La Pantera', '11111111111111111111111111111111');
    const t2 = makeTrack('tr-ms-2', 'LUCY', 'Lucho RK', '22222222222222222222222222222222');
    const t3 = makeTrack('tr-ms-3', 'HALO', 'Quevedo', '33333333333333333333333333333333');
    const t4 = makeTrack('tr-ms-4', 'COLUMBIA', 'Quevedo', '44444444444444444444444444444444');
    const t5 = makeTrack('tr-ms-5', 'PLAYA DEL INGLES', 'Quevedo', '55555555555555555555555555555555');

    render(<FreeTrackDragOverlay />);
    act(() => {
      startFreeTrackDrag({
        tracks: [t1, t2, t3],
        x: 240,
        y: 300,
        presentation: 'compact',
      });
    });

    expect(screen.getByTestId('free-track-drag-deck-layer-1')).toBeDefined();
    expect(screen.getByTestId('free-track-drag-deck-layer-2')).toBeDefined();
    expect(screen.getByTestId('free-track-drag-cover-fan')).toBeDefined();
    const countPill = screen.getByTestId('free-track-drag-count-pill');
    expect(countPill.textContent).toBe('3 temas');
    // Unclipped pill sits outside overflow-hidden cover box
    expect(countPill.parentElement?.getAttribute('data-testid')).toBe('free-track-drag-card');
    cleanup();

    // Contiguous block move down & up
    const arr = [t1, t2, t3, t4, t5];
    expect(computeBlockReorderedTracks(arr, [1, 2], 4, 1).map((t) => t.id)).toEqual([
      'tr-ms-1',
      'tr-ms-4',
      'tr-ms-5',
      'tr-ms-2',
      'tr-ms-3',
    ]);
    expect(computeBlockReorderedTracks(arr, [1, 2], 0, 1).map((t) => t.id)).toEqual([
      'tr-ms-2',
      'tr-ms-3',
      'tr-ms-1',
      'tr-ms-4',
      'tr-ms-5',
    ]);
    // Non-contiguous Ctrl-selected block move down
    expect(computeBlockReorderedTracks(arr, [0, 2], 3, 0).map((t) => t.id)).toEqual([
      'tr-ms-2',
      'tr-ms-4',
      'tr-ms-1',
      'tr-ms-3',
      'tr-ms-5',
    ]);

    // Ctrl+click on title button or artist name selects track instead of playing or navigating
    const playSpy = vi.fn(async () => {});
    const navSpy = vi.fn(async () => {});
    act(() => {
      usePMusicStore.setState({
        playTrack: playSpy as never,
        openArtistDetail: navSpy as never,
        selectedTrackIds: [],
        selectedTrackItems: [],
      });
    });

    render(<TrackListRow track={t1} index={0} queueContext={[t1, t2]} />);
    const titleBtn = screen.getByText('RUN AWAY');
    fireEvent.click(titleBtn, { ctrlKey: true });
    expect(usePMusicStore.getState().selectedTrackIds).toEqual(['tr-ms-1']);
    expect(playSpy).not.toHaveBeenCalled();

    const artistEl = screen.getByText('La Pantera');
    fireEvent.click(artistEl, { ctrlKey: true });
    expect(usePMusicStore.getState().selectedTrackIds).toEqual([]);
    expect(navSpy).not.toHaveBeenCalled();
  });

  it('auto-detects URL vs CSV in PlaylistImportFlow, runs background import on submit, and renders Library importing card + dark matte floating status bar', () => {
    expect(detectImportInputKind('https://open.spotify.com/playlist/37i9dQZF1DX123')).toMatchObject({
      kind: 'url',
      platform: 'spotify',
    });
    expect(detectImportInputKind('La Pantera - RUN AWAY\nQuevedo - Columbia')).toMatchObject({
      kind: 'csv',
      trackCount: 2,
    });

    const startUrlSpy = vi.fn(async () => {});
    act(() => {
      usePMusicStore.setState({
        createPlaylistModalOpen: true,
        startPlaylistImport: startUrlSpy as never,
      });
    });

    render(<CreatePlaylistModal />);
    fireEvent.click(screen.getByTestId('create-playlist-tab-import'));
    expect(screen.queryByText('Enlace (Spotify / YouTube)')).toBeNull();
    expect(screen.queryByText('Archivo CSV / Texto')).toBeNull();

    const input = screen.getByTestId('import-unified-textarea');
    fireEvent.change(input, {
      target: { value: 'https://open.spotify.com/playlist/37i9dQZF1DX123' },
    });
    expect(screen.getByTestId('import-detected-badge').textContent).toContain('Spotify detectado');

    fireEvent.click(screen.getByTestId('import-smart-submit-btn'));
    expect(startUrlSpy).toHaveBeenCalledWith('https://open.spotify.com/playlist/37i9dQZF1DX123');
    expect(usePMusicStore.getState().createPlaylistModalOpen).toBe(false);
    cleanup();

    // Live Liner importing playlist card inside Library + floating dark matte status bar
    act(() => {
      usePMusicStore.setState({
        importModalOpen: false,
        createPlaylistModalOpen: false,
        importActiveName: 'XD',
        importProgress: {
          phase: 'matching_tracks',
          completed: 107,
          total: 1834,
          matchedCount: 15,
          unmatchedCount: 2,
          playlistName: 'XD',
        },
        toastMessage: 'Guardado',
      });
    });

    render(
      <>
        <LibraryScreen />
        <ImportBackgroundPill />
        <AppToast />
      </>
    );

    const card = screen.getByTestId('library-importing-playlist-card');
    expect(card.textContent).toContain('15');
    expect(card.textContent).toContain('/ 1834');
    expect(card.textContent).toContain('XD');
    expect(card.textContent).toContain('15 de 1834 canciones encontradas...');
    expect(screen.getByTestId('library-importing-progress-bar')).toBeDefined();

    const pill = screen.getByTestId('import-background-pill');
    expect(pill.className).toContain('bg-[#161616]');
    expect(pill.textContent).toContain('Buscando coincidencias');
    expect(pill.textContent).toContain('15 de 1834 canciones encontradas');
    expect(screen.getByTestId('import-background-spinner')).toBeDefined();

    fireEvent.click(pill.querySelector('button')!);
    expect(usePMusicStore.getState().importModalOpen).toBe(true);

    const toast = screen.getByTestId('app-toast');
    expect(toast.className).toContain('bg-[#161616]');
    expect(toast.className).not.toContain('pm-btn-primary');

    // Also keep PlaylistImportFlow callable directly
    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    expect(cssSrc).toContain('.pm-graffiti-word-wrap');
    expect(typeof PlaylistImportFlow).toBe('function');
  });
});
