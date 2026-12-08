// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { PlaylistRecord, Track } from '@pmusic/core';
import { App } from '../App.tsx';
import { FreeTrackDragOverlay } from '../components/FreeTrackDragOverlay.tsx';
import { LinerDailyMixCard } from '../components/LinerDailyMixCard.tsx';
import { SettingsModal } from '../components/SettingsModal.tsx';
import { LibraryScreen, SearchScreen } from '../components/Screens.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import {
  endFreeTrackDrag,
  getFreeTrackDragSnapshot,
  startFreeTrackDrag,
  updateFreeTrackDrag,
} from '../utils/free-track-drag.ts';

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

describe('v0.36.15: Liner Library Icons, Free Drag, Docked Right Panel & Unified Matte UI', () => {
  afterEach(() => {
    cleanup();
    endFreeTrackDrag();
    usePMusicStore.setState({
      settingsOpen: false,
      activeTab: 'Inicio',
      libraryCategory: 'Todo',
      searchQuery: '',
      activeDetailView: null,
      playlists: [],
    });
  });

  it('renders Library smart cards with abstract gradients, NO blurred song cover images, large icons and NO play button overlay', () => {
    const t1 = makeTrack('tr-lib1', 'RUN AWAY', 'La Pantera', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    act(() => {
      usePMusicStore.setState({
        libraryCategory: 'Todo',
        libraryFilterQuery: '',
        likedTracks: [{ trackId: t1.id, track: t1, likedAt: new Date().toISOString() }],
        playHistory: [
          {
            id: 'h-1',
            trackId: t1.id,
            track: t1,
            playedAt: new Date().toISOString(),
            playedSec: 90,
            completionRatio: 0.7,
            signalType: 'play',
          },
        ],
        offlineEntries: [{ trackId: t1.id, sizeBytes: 1_500_000 }],
      });
    });

    render(<LibraryScreen />);

    for (const tid of [
      'library-hero-card-likes',
      'library-hero-card-recent',
      'library-hero-card-offline',
    ]) {
      const card = screen.getByTestId(tid);
      expect(card.className).toContain('pm-card-lift');
      expect(card.querySelectorAll('img').length).toBe(0);
      expect(card.querySelector('button[aria-label*="Reproducir"]')).toBeNull();
      const svg = card.querySelector('svg');
      expect(svg).not.toBeNull();
      expect(svg?.getAttribute('class')).toContain('h-[76px]');
    }
  });

  it('removes hover play overlays and cover zoom while smoothing .pm-card-lift and capping top backdrop height', () => {
    const covers = [
      'https://cdn-images.dzcdn.net/images/cover/11111111111111111111111111111111/250x250-000000-80-0-0.jpg',
      'https://cdn-images.dzcdn.net/images/cover/22222222222222222222222222222222/250x250-000000-80-0-0.jpg',
    ];
    render(
      <LinerDailyMixCard
        id="daily-mix-1"
        labelLeft="MIX"
        labelRight="01"
        title="Daily Mix 1"
        subtitle="La Pantera"
        coverUrl={covers[0]!}
        coverUrls={covers}
        onOpen={() => {}}
        onPlay={() => {}}
      />
    );
    const card = screen.getByTestId('liner-daily-mix-card');
    expect(card.querySelector('button.pm-cover-play')).toBeNull();
    expect(within(card).getByTestId('liner-mix-collage-art').className).not.toContain(
      'group-hover:scale'
    );

    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    const backdropBlock = cssSrc.split('.pm-home-thematic-backdrop {')[1]?.split('}')[0] ?? '';
    expect(backdropBlock).toContain('height: 230px;');
    expect(backdropBlock).not.toContain('bottom: 0;');

    expect(cssSrc).toContain('cubic-bezier(0.22, 1, 0.36, 1)');
    expect(cssSrc).toContain('.pm-card-lift:hover');
    expect(cssSrc).toContain('translate3d(0, -2px, 0)');
  });

  it('renders FreeTrackDragOverlay at pointer coordinates and highlights sidebar playlist drop targets', () => {
    const tr = makeTrack('tr-free-1', 'HALO', 'Quevedo', '33333333333333333333333333333333');
    const pl: PlaylistRecord = {
      id: 'pl-drop-1',
      name: 'Favoritas VIP',
      description: '',
      source: 'local',
      tracks: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const dropNode = document.createElement('div');
    dropNode.setAttribute('data-track-drop-playlist-id', pl.id);
    dropNode.setAttribute('data-track-drop-playlist-name', pl.name);
    document.body.appendChild(dropNode);
    const origElementsFromPoint = document.elementsFromPoint;
    (document as any).elementsFromPoint = () => [dropNode];

    try {
      render(<FreeTrackDragOverlay />);
      act(() => {
        startFreeTrackDrag({ tracks: [tr], x: 240, y: 320 });
      });

      const ghost = screen.getByTestId('free-track-drag-ghost');
      expect(ghost.textContent).toContain('HALO');
      expect(ghost.textContent).toContain('+ Añadir a Favoritas VIP');
      expect(getFreeTrackDragSnapshot()?.dropPlaylistId).toBe(pl.id);

      act(() => {
        updateFreeTrackDrag(310, 410);
      });
      expect(ghost.style.transform).toContain('translate3d(310px, 410px, 0)');
    } finally {
      (document as any).elementsFromPoint = origElementsFromPoint;
      dropNode.remove();
    }
  });

  it('docks desktop right "En reproducción" panel cleanly on pure black symmetrical with left sidebar', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 900, writable: true, configurable: true });

    render(<App />);
    const rightPanel = screen.getByTestId('desktop-right-panel');
    expect(rightPanel.className).toContain('pm-right-panel-liner');
    expect(rightPanel.className).not.toContain('pm-glass-surface');
    expect(rightPanel.className).not.toContain('rounded-[20px]');
  });

  it('removes Liquid Glass / Frosted / Simple material controls, unifies matte Liner CSS surfaces & renders frameless Search cards', () => {
    act(() => {
      usePMusicStore.setState({ settingsOpen: true });
    });
    render(<SettingsModal />);
    fireEvent.click(screen.getByRole('tab', { name: /Apariencia/i }));
    expect(screen.queryByText('Material de cristal')).toBeNull();
    expect(screen.queryByTestId('surface-style-liquid-glass')).toBeNull();
    expect(screen.queryByTestId('liquid-glass-toggle')).toBeNull();
    cleanup();

    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    expect(cssSrc).not.toContain('html.pm-surface-frosted');
    expect(cssSrc).not.toContain('html.pm-surface-simple');
    const searchInputBlock = cssSrc.split('.pm-input,\n.pm-glass-search {')[1]?.split('}')[0]
      ?? cssSrc.split('.pm-input,\r\n.pm-glass-search {')[1]?.split('}')[0]
      ?? '';
    expect(searchInputBlock).toContain('background: #1C1C1C !important;');
    expect(searchInputBlock).toContain('backdrop-filter: none !important;');

    const s1 = makeTrack('tr-s1', 'YANKEE', 'Quevedo', '44444444444444444444444444444444');
    act(() => {
      usePMusicStore.setState({
        searchQuery: 'quevedo',
        searchScope: 'Todo',
        bestResult: {
          kind: 'artist',
          item: {
            id: 'ar-qvd',
            name: 'Quevedo',
            thumbnailUrl: s1.thumbnailUrl,
          },
        },
        searchResults: {
          query: 'quevedo',
          songs: [s1],
          videos: [],
          artists: [{ id: 'ar-qvd', name: 'Quevedo', thumbnailUrl: s1.thumbnailUrl }],
          albums: [],
          playlists: [],
        },
      });
    });
    render(<SearchScreen />);
    const bestCard = screen.getByTestId('best-result-card');
    expect(bestCard.className).toContain('pm-artist-banner-card');
    expect(bestCard.className).not.toContain('border-white');
  });
});
