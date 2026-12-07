// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { AlbumSummary, Track } from '@pmusic/core';
import App from '../App.tsx';
import { DetailViewPanel, LibraryScreen, SearchScreen } from '../components/Screens.tsx';
import { SocialScreen } from '../components/SocialScreen.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';

function makeTrack(
  id: string,
  title: string,
  artist: string,
  hash: string,
  albumName?: string
): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${id}`, name: artist }],
    album: { id: `alb-${id}`, name: albumName ?? `${title} Album` },
    durationSec: 185,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${hash}/250x250-000000-80-0-0.jpg`,
    thumbnailHighUrl: `https://cdn-images.dzcdn.net/images/cover/${hash}/1000x1000-000000-80-0-0.jpg`,
    source: 'ytmusic',
  };
}

describe('v0.36.12: Elevated Stage, Borderless Navbar Without Logo, Liner Library & No Explorar', () => {
  afterEach(() => {
    cleanup();
    usePMusicStore.setState({
      activeTab: 'Inicio',
      libraryCategory: 'Todo',
      sidebarCollapsed: false,
      activeDetailView: null,
    });
  });

  it('defines elevated stage tokens (--pm-bg-stage), borderless expanded navbar, tracklist cards & accent pills in CSS', () => {
    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    expect(cssSrc).toContain('--pm-bg-stage: #111115;');
    expect(cssSrc).toContain('--pm-bg-stage: #FFFFFF;');
    expect(cssSrc).toContain('.pm-stage-surface');
    expect(cssSrc).toContain('.pm-tracklist-card');
    expect(cssSrc).toContain('.pm-accent-pill');

    const expandedRule = cssSrc.split('.pm-sidebar-liner[data-collapsed="false"]')[1]?.split('}')[0] ?? '';
    expect(expandedRule).toContain('background: transparent !important');
    expect(expandedRule).toContain('border-color: transparent !important');
  });

  it('removes redundant logo inside desktop-sidebar, keeps sidebar-toggle-btn, uses pm-stage-surface & removes Explorar (redirecting to Inicio)', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 900, writable: true, configurable: true });

    act(() => {
      usePMusicStore.setState({
        sidebarCollapsed: true,
        activeTab: 'Explorar',
      });
    });

    const { rerender } = render(<App />);

    // Persisted activeTab 'Explorar' redirects cleanly to 'Inicio'
    expect(usePMusicStore.getState().activeTab).toBe('Inicio');
    expect(screen.queryByRole('tab', { name: /Explorar/i })).toBeNull();

    // Collapsed sidebar has toggle btn, NO sidebar-brand-toggle
    const asideCollapsed = screen.getByTestId('desktop-sidebar');
    expect(screen.getByTestId('sidebar-toggle-btn')).toBeDefined();
    expect(screen.queryByTestId('sidebar-brand-toggle')).toBeNull();
    expect(asideCollapsed.getAttribute('data-collapsed')).toBe('true');

    // Main stage uses pm-stage-surface for visual separation from pure black shell & navbar
    const stage = screen.getByTestId('main-content-frame');
    expect(stage.className).toContain('pm-stage-surface');

    // Expanded sidebar remains logo-free with sidebar-toggle-btn
    act(() => {
      usePMusicStore.setState({ sidebarCollapsed: false });
    });
    rerender(<App />);

    const asideExpanded = screen.getByTestId('desktop-sidebar');
    expect(asideExpanded.getAttribute('data-collapsed')).toBe('false');
    expect(screen.getByTestId('sidebar-toggle-btn')).toBeDefined();
    expect(screen.queryByTestId('sidebar-brand-toggle')).toBeNull();
  });

  it('renders redesigned Liner Library with backdrop, command bar, squircle hero cards & Álbumes filter', () => {
    const t1 = makeTrack('tr-lib-1', '4AM', 'Nemzzz', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'LOCKED IN');
    const t2 = makeTrack('tr-lib-2', 'TODAY', 'Nemzzz', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', 'LOCKED IN');
    const featAlbum: AlbumSummary = {
      id: 'alb-locked',
      title: 'LOCKED IN',
      artists: [{ id: 'ar-nemzzz', name: 'Nemzzz' }],
      recordType: 'album',
      trackCount: 21,
      thumbnailUrl: t1.thumbnailUrl,
    };

    act(() => {
      usePMusicStore.setState({
        libraryCategory: 'Todo',
        libraryFilterQuery: '',
        likedTracks: [{ trackId: t1.id, track: t1, likedAt: new Date().toISOString() }],
        playHistory: [
          {
            id: 'h-1',
            trackId: t2.id,
            track: t2,
            playedAt: new Date().toISOString(),
            playedSec: 120,
            completionRatio: 0.9,
            signalType: 'play',
          },
        ],
        offlineEntries: [{ trackId: t1.id, sizeBytes: 2_000_000 }],
        offlineTrackMeta: { [t1.id]: t1 },
        homeShelves: [
          {
            id: 'new_releases',
            title: 'Lanzamientos recientes',
            kind: 'favorite_new_releases',
            albums: [featAlbum],
          },
        ],
      });
    });

    render(<LibraryScreen />);

    expect(screen.getByTestId('library-thematic-backdrop')).toBeDefined();
    expect(screen.getByTestId('library-controls-bar')).toBeDefined();
    expect(screen.getByTestId('library-liner-grid')).toBeDefined();
    expect(screen.getByTestId('library-hero-card-likes')).toBeDefined();
    expect(screen.getByTestId('library-hero-card-recent')).toBeDefined();
    expect(screen.getByTestId('library-hero-card-offline')).toBeDefined();

    // Switch to Álbumes tab cleanly
    const albumsTab = screen.getByRole('tab', { name: 'Álbumes' });
    fireEvent.click(albumsTab);
    expect(usePMusicStore.getState().libraryCategory).toBe('Álbumes');
    expect(screen.getByTestId('library-albums-grid')).toBeDefined();
    expect(screen.getByTestId('library-albums-grid').textContent).toContain('LOCKED IN');
  });

  it('thematizes SearchScreen & SocialScreen and wraps DetailViewPanel tracklist in pm-tracklist-card', () => {
    render(<SearchScreen />);
    expect(screen.getByTestId('search-thematic-backdrop')).toBeDefined();
    cleanup();

    render(<SocialScreen />);
    expect(screen.getByTestId('social-thematic-backdrop')).toBeDefined();
    cleanup();

    const trAlbum = makeTrack('tr-det-1', '4AM', 'Nemzzz', 'cccccccccccccccccccccccccccccccc', 'LOCKED IN');
    act(() => {
      usePMusicStore.setState({
        activeDetailView: {
          kind: 'album',
          data: {
            album: {
              id: 'alb-det-1',
              title: 'LOCKED IN',
              artists: [{ id: 'ar-nemzzz', name: 'Nemzzz' }],
              thumbnailUrl: trAlbum.thumbnailUrl,
            },
            tracks: [trAlbum],
          },
        },
      });
    });

    render(<DetailViewPanel />);
    const tracklistCard = screen.getByTestId('detail-tracklist-card');
    expect(tracklistCard.className).toContain('pm-tracklist-card');
  });
});
