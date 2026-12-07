// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { PlaylistRecord, Track } from '@pmusic/core';
import { LinerDailyMixCard } from '../components/LinerDailyMixCard.tsx';
import { CreatePlaylistModal } from '../components/CreatePlaylistModal.tsx';
import { TrackContextMenu } from '../components/TrackMenu.tsx';
import { VolumeHoverPopover } from '../components/VolumeHoverPopover.tsx';
import { DetailViewPanel, HomeScreen } from '../components/Screens.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';

function makeTrack(id: string, title: string, artist: string, hash: string): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${id}`, name: artist }],
    album: { id: `alb-${id}`, name: 'FILIPENSES' },
    durationSec: 185,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${hash}/250x250-000000-80-0-0.jpg`,
    thumbnailHighUrl: `https://cdn-images.dzcdn.net/images/cover/${hash}/1000x1000-000000-80-0-0.jpg`,
    source: 'ytmusic',
  };
}

describe('v0.36.14: 2x2 Mix Collages, Instant Liner Drag Reorder, Liner Menus/Import & Mobile Polish', () => {
  afterEach(() => {
    cleanup();
    usePMusicStore.setState({
      trackMenu: null,
      createPlaylistModalOpen: false,
      importModalOpen: false,
      importProgress: null,
      importResult: null,
      importError: null,
      activeDetailView: null,
      playlists: [],
    });
  });

  it('renders 2x2 4-song cover collages on Daily Mix cards with pMusic logo and zero outer borders', () => {
    const covers = [
      'https://cdn-images.dzcdn.net/images/cover/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/250x250-000000-80-0-0.jpg',
      'https://cdn-images.dzcdn.net/images/cover/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb/250x250-000000-80-0-0.jpg',
      'https://cdn-images.dzcdn.net/images/cover/cccccccccccccccccccccccccccccccc/250x250-000000-80-0-0.jpg',
      'https://cdn-images.dzcdn.net/images/cover/dddddddddddddddddddddddddddddddd/250x250-000000-80-0-0.jpg',
    ];

    render(
      <LinerDailyMixCard
        id="daily-mix-1"
        labelLeft="MIX"
        labelRight="01"
        title="Daily Mix 1"
        subtitle="La Pantera, Quevedo, Omar Courtz"
        coverUrl={covers[0]!}
        coverUrls={covers}
        onOpen={() => {}}
      />
    );

    const card = screen.getByTestId('liner-daily-mix-card');
    expect(card.getAttribute('data-mix-id')).toBe('daily-mix-1');
    expect(card.className).not.toContain('ring-1');
    expect(card.innerHTML).not.toContain('ring-1');
    const collage = within(card).getByTestId('liner-mix-collage-art');
    const imgs = collage.querySelectorAll('img');
    expect(imgs.length).toBe(4);
    expect(imgs[0]?.getAttribute('src')).toBe(covers[0]);
    expect(imgs[3]?.getAttribute('src')).toBe(covers[3]);
    expect(within(card).getByTestId('liner-mix-halftone-art')).toBeTruthy();
  });

  it('reorders playlist tracks synchronously (0ms optimistic update) and marks local playlist rows for live Liner pointer drag', async () => {
    const tr1 = makeTrack('tr-drag-1', 'RUN AWAY', 'La Pantera', '11111111111111111111111111111111');
    const tr2 = makeTrack('tr-drag-2', 'SHARINGAN', 'La Pantera', '22222222222222222222222222222222');
    const tr3 = makeTrack('tr-drag-3', 'PORCELANA 5', 'Anubiis', '33333333333333333333333333333333');
    const playlist: PlaylistRecord = {
      id: 'pl-liner-drag',
      name: 'Mix Urbano',
      description: '',
      source: 'local',
      tracks: [tr1, tr2, tr3],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    act(() => {
      usePMusicStore.setState({
        playlists: [playlist],
        activeDetailView: { kind: 'local_playlist', playlistId: playlist.id },
      });
    });

    // Trigger reorder and assert synchronous store mutation before async IndexedDB persistence resolves
    let pending: Promise<void> | undefined;
    act(() => {
      pending = usePMusicStore.getState().reorderPlaylistTrack('pl-liner-drag', 0, 2);
    });
    expect(usePMusicStore.getState().playlists[0]?.tracks.map((t) => t.id)).toEqual([
      'tr-drag-2',
      'tr-drag-3',
      'tr-drag-1',
    ]);
    await act(async () => {
      await pending;
    });

    const { container } = render(<DetailViewPanel />);
    await waitFor(() => {
      expect(container.querySelector('[data-pl-row-idx="0"]')).not.toBeNull();
    });

    const overlaySrc = readFileSync(
      resolve(__dirname, '../components/FreeTrackDragOverlay.tsx'),
      'utf-8'
    );
    expect(overlaySrc).toContain('#262626');
    const queueSrc = readFileSync(
      resolve(__dirname, '../components/NowPlayingQueuePanel.tsx'),
      'utf-8'
    );
    expect(queueSrc).toContain('cubic-bezier(0.22, 1, 0.36, 1)');
  });

  it('renders Liner-styled TrackContextMenu on desktop without song thumbnail header while keeping all options', () => {
    const tr = makeTrack('tr-menu-1', 'Midsommar', 'Serchito trambotiko', '44444444444444444444444444444444');
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });

    act(() => {
      usePMusicStore.setState({
        trackMenu: {
          track: tr,
          x: 320,
          y: 220,
        },
      });
    });

    render(<TrackContextMenu />);
    const menu = screen.getByTestId('track-context-menu');
    expect(menu.className).toContain('pm-liner-menu');
    // Desktop menu omits thumbnail artwork header from Liner style
    expect(menu.querySelector('img')).toBeNull();
    expect(screen.getByText('Reproducir a continuación')).toBeTruthy();
    expect(screen.getByText('Añadir a la cola')).toBeTruthy();
    expect(screen.getByText('Copiar título y artista')).toBeTruthy();

    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    expect(cssSrc).toContain('.pm-liner-menu');
    expect(cssSrc).toContain('background: #181818;');
    expect(cssSrc).toContain('.pm-liner-menu-item:hover');
    expect(cssSrc).toContain('background: #2A2A2A;');
  });

  it('renders compact CreatePlaylistModal with Desde cero / Importar tabs and Liner import review actions', async () => {
    const srcTrack = makeTrack(
      'tr-imp-src',
      'VERANO - INVIERNO',
      'La Pantera',
      '55555555555555555555555555555555'
    );
    const matchTrack = makeTrack(
      'tr-imp-match',
      'VERANO - INVIERNO',
      'La Pantera, Lucho RK',
      '66666666666666666666666666666666'
    );

    act(() => {
      usePMusicStore.setState({ createPlaylistModalOpen: true });
    });

    render(<CreatePlaylistModal />);
    expect(screen.getByTestId('create-playlist-modal')).toBeTruthy();
    expect(screen.getByTestId('create-playlist-tab-scratch')).toBeTruthy();
    const importTab = screen.getByTestId('create-playlist-tab-import');
    fireEvent.click(importTab);

    act(() => {
      usePMusicStore.setState({
        importProgress: {
          phase: 'matching_tracks',
          completed: 4,
          total: 10,
          matchedCount: 3,
          unmatchedCount: 1,
          currentTrackTitle: 'VERANO - INVIERNO',
        },
      });
    });

    expect(screen.getByTestId('import-progress-card')).toBeTruthy();
    expect(screen.getByTestId('import-progress-bar')).toBeTruthy();

    act(() => {
      usePMusicStore.setState({
        importProgress: null,
        importResult: {
          name: 'Mi Lista',
          sourcePlatform: 'spotify',
          sourceUrl: 'https://open.spotify.com/playlist/test',
          truncated: false,
          items: [
            {
              source: {
                title: srcTrack.title,
                artists: ['La Pantera'],
                durationSec: 185,
              },
              match: matchTrack,
              confidence: 0.45,
              status: 'low_confidence',
            },
          ],
        },
      });
    });

    expect(screen.getByTestId('import-review-panel')).toBeTruthy();
    expect(screen.getByTestId('import-filter-low-confidence')).toBeTruthy();
    expect(screen.getByText('Importar (1)')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: `Omitir ${matchTrack.title}` }));
    expect(screen.getByText('Importar (0)')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: `Añadir ${matchTrack.title}` }));
    expect(screen.getByText('Importar (1)')).toBeTruthy();
  });

  it('uses Liner volume pill, pure black mobile Home background, removes Seguir escuchando & artist borders, and guards notification badge top offset', () => {
    render(
      <VolumeHoverPopover
        volume={0.7}
        onChangeVolume={() => {}}
        onToggleMute={() => {}}
      />
    );
    const volSlider = screen.getByTestId('dock-volume-slider');
    expect(volSlider.className).toContain('pm-range-liner-volume');

    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    expect(cssSrc).toContain('@media (max-width: 767px)');
    expect(cssSrc).toContain('.pm-home-thematic-backdrop');
    expect(cssSrc).toContain('.pm-range-liner-volume');

    render(<HomeScreen />);
    expect(screen.queryByTestId('home-mobile-quick-resume')).toBeNull();
    expect(screen.queryByText('Seguir escuchando')).toBeNull();

    const screensSrc = readFileSync(resolve(__dirname, '../components/Screens.tsx'), 'utf-8');
    const artistCardSnippet = screensSrc.split('data-testid="home-artist-banner-card"')[1]?.slice(0, 260) ?? '';
    expect(artistCardSnippet).not.toContain('border-white');

    const appSrc = readFileSync(resolve(__dirname, '../App.tsx'), 'utf-8');
    const headerSnippet = appSrc.split('data-testid="mobile-top-header"')[1]?.slice(0, 420) ?? '';
    expect(headerSnippet).toContain('--pm-safe-top');
    const badgeSnippet = appSrc.split('data-testid="mobile-notifications-badge"')[1]?.slice(0, 220) ?? '';
    expect(badgeSnippet).toContain('top-0.5');
  });
});
