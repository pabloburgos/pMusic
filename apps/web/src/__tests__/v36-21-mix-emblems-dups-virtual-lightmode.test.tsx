// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import { DailyMixHeroBanner } from '../components/DailyMixHeroBanner.tsx';
import { PlaylistImportFlow } from '../components/PlaylistImportFlow.tsx';
import { DetailViewPanel, HomeScreen } from '../components/Screens.tsx';
import { SettingsModal } from '../components/SettingsModal.tsx';
import { TrackArtwork } from '../components/TrackArtwork.tsx';
import { VirtualizedTrackList } from '../components/VirtualizedTrackList.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { PMUSIC_THEMES, normalizeThemeId } from '../utils/themes.ts';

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

describe('v0.36.21: Bubble Mix Emblems, Portaled Duplicates, Smooth Virtualization, Zero Shimmer & Cream Light Mode', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    usePMusicStore.setState({
      activeDetailView: null,
      playlists: [],
      importResult: null,
      importProgress: null,
      settingsOpen: false,
      themeId: 'obsidian',
      accentPreset: 'auto',
      homeFeedReady: false,
      playHistory: [],
      favoriteArtists: [],
    });
  });

  it('renders pMusic-style rounded bubble wordmark emblems with distinct colors per mix, zero FRESH/star suffixes, zero "pMusic Mixes" label, and expanded HeroMorePortalMenu options', () => {
    const tracks = [
      makeTrack('t-m1', 'Tema 1', 'Quevedo', '11111111111111111111111111111111'),
      makeTrack('t-m2', 'Tema 2', 'La Pantera', '22222222222222222222222222222222'),
    ];

    const { rerender } = render(
      <DailyMixHeroBanner
        playlist={{
          id: 'mix_descubre_lo_nuevo',
          title: 'Descubre lo Nuevo',
          author: 'pMusic Mixes',
        }}
        tracks={tracks}
        heroTintRgb={[240, 120, 40]}
        totalDurText="6 min"
        isPlayingThis={false}
        isDownloadingThis={false}
        allDownloaded={false}
        onPlayToggle={() => {}}
        onDownloadToggle={() => {}}
        onMoreClick={() => {}}
      />
    );

    const banner1 = screen.getByTestId('daily-mix-hero-banner');
    const title1 = screen.getByTestId('daily-mix-graffiti-title');
    expect(title1.textContent).toContain('Descubre');
    expect(title1.textContent).toContain('lo nuevo');
    expect(title1.textContent).not.toContain('FRESH');
    expect(banner1.textContent).not.toContain('pMusic Mixes');
    const color1 = banner1.style.getPropertyValue('--pm-mix-glow');

    rerender(
      <DailyMixHeroBanner
        playlist={{
          id: 'mix_daily_discover',
          title: 'Daily Discover',
          author: 'pMusic Mixes',
        }}
        tracks={tracks}
        heroTintRgb={[40, 140, 240]}
        totalDurText="6 min"
        isPlayingThis={false}
        isDownloadingThis={false}
        allDownloaded={false}
        onPlayToggle={() => {}}
        onDownloadToggle={() => {}}
        onMoreClick={() => {}}
      />
    );

    const banner2 = screen.getByTestId('daily-mix-hero-banner');
    const title2 = screen.getByTestId('daily-mix-graffiti-title');
    expect(title2.textContent).toContain('Daily');
    expect(title2.textContent).toContain('Discover');
    expect(title2.textContent).not.toContain('★');
    expect(banner2.textContent).not.toContain('pMusic Mixes');
    const color2 = banner2.style.getPropertyValue('--pm-mix-glow');
    expect(color2).not.toBe(color1);
    cleanup();

    // Expanded HeroMorePortalMenu inside DetailViewPanel
    const batchSpy = vi.fn(async () => 2);
    const insertSpy = vi.fn();
    act(() => {
      usePMusicStore.setState({
        playlists: [
          {
            id: 'pl-own',
            name: 'Favorita',
            description: '',
            source: 'local',
            createdAt: '2026-12-01T00:00:00Z',
            updatedAt: '2026-12-01T00:00:00Z',
            tracks: [],
          },
        ],
        addTracksToPlaylistBatch: batchSpy as never,
        insertTracksIntoQueueAt: insertSpy as never,
        activeDetailView: {
          kind: 'playlist',
          data: {
            playlist: {
              id: 'mix_daily_mix',
              title: 'Daily Mix 1',
              author: 'pMusic Mixes',
              trackCount: 2,
              thumbnailUrl: tracks[0]!.thumbnailUrl,
              source: 'mix',
            },
            tracks,
          },
        },
      });
    });

    render(<DetailViewPanel />);
    fireEvent.click(screen.getByLabelText('Más acciones para Daily Mix 1'));
    const menu = screen.getByTestId('hero-more-portal-menu');
    expect(within(menu).getByTestId('hero-more-add-to-playlist')).toBeDefined();
    expect(within(menu).getByTestId('hero-more-play-next')).toBeDefined();
    expect(within(menu).getByTestId('hero-more-add-queue')).toBeDefined();
    expect(within(menu).getByTestId('hero-more-like-all')).toBeDefined();

    fireEvent.click(within(menu).getByTestId('hero-more-add-to-playlist'));
    fireEvent.click(within(menu).getByText('Favorita'));
    expect(batchSpy).toHaveBeenCalledWith('pl-own', tracks);
  });

  it('portals playlist-duplicates-modal to document.body and allows interactive keep/remove selection', () => {
    const dupA = makeTrack('tr-dup-a', 'rang€ rov€r', 'Cruzzi', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    const dupB = makeTrack('tr-dup-b', 'UNICO', 'Quevedo', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
    const removeIdxSpy = vi.fn(async () => {});

    act(() => {
      usePMusicStore.setState({
        playlists: [
          {
            id: 'pl-dup-test',
            name: 'XD',
            description: '',
            source: 'local',
            createdAt: '2026-12-01T00:00:00Z',
            updatedAt: '2026-12-01T00:00:00Z',
            tracks: [dupA, dupB, { ...dupA }],
          },
        ],
        activeDetailView: { kind: 'local_playlist', playlistId: 'pl-dup-test' },
        removePlaylistTrackIndices: removeIdxSpy as never,
      });
    });

    render(<DetailViewPanel />);
    fireEvent.click(screen.getByTestId('playlist-review-duplicates-btn'));

    const modal = screen.getByTestId('playlist-duplicates-modal');
    expect(modal).toBeDefined();
    expect(modal.parentElement?.parentElement).toBe(document.body);
    expect(modal.textContent).toContain('Dejar solo 1');
    expect(modal.textContent).toContain('Conservar');
    expect(modal.textContent).toContain('Eliminar');

    // Toggle occurrence #1 so it also switches state interactively
    fireEvent.click(screen.getByTestId('dup-occurrence-0'));
    const delBtn = screen.getByTestId('dup-delete-selected-btn');
    expect(delBtn.textContent).toContain('2');

    // Toggle back so only #3 stays marked, then confirm deletion
    fireEvent.click(screen.getByTestId('dup-occurrence-0'));
    fireEvent.click(delBtn);
    expect(removeIdxSpy).toHaveBeenCalledWith('pl-dup-test', [2]);
  });

  it('virtualizes 1800+ songs in PlaylistImportFlow and renders VirtualizedTrackList without skeleton flash', () => {
    const hugeList = Array.from({ length: 1850 }, (_, idx) => ({
      source: { title: `Track ${idx}`, artists: ['Artista'] },
      confidence: idx % 3 === 0 ? 0.45 : 0.95,
      status: 'matched' as const,
      match: makeTrack(`tr-imp-${idx}`, `Track ${idx}`, 'Artista', 'cccccccccccccccccccccccccccccccc'),
    }));

    act(() => {
      usePMusicStore.setState({
        importResult: {
          name: 'XD',
          sourceUrl: 'https://open.spotify.com/playlist/xd',
          items: hugeList,
          truncated: false,
        } as never,
      });
    });

    render(<PlaylistImportFlow />);
    const renderedImportRows = screen.getAllByTestId('import-review-row');
    expect(renderedImportRows.length).toBeLessThan(60);
    expect(renderedImportRows.length).toBeGreaterThan(0);
    expect(screen.queryByTestId('track-row-skeleton')).toBeNull();
    cleanup();

    const simpleItems = Array.from({ length: 500 }, (_, i) => i);
    render(
      <VirtualizedTrackList
        items={simpleItems}
        listKey="no-skeleton-list"
        getKey={(n) => `item-${n}`}
        renderRow={(n) => <div data-testid="v-row">Row {n}</div>}
      />
    );
    expect(screen.queryByTestId('track-row-skeleton')).toBeNull();
    expect(screen.getAllByTestId('v-row').length).toBeGreaterThanOrEqual(20);
  });

  it('removes skeleton shimmer flashes from TrackArtwork swaps and avoids home-loading-skeleton when cached Home data exists', () => {
    const { container, rerender } = render(
      <TrackArtwork
        trackId="tr-art-1"
        src="https://cdn-images.dzcdn.net/images/cover/11111111111111111111111111111111/250x250-000000-80-0-0.jpg"
        title="Track One"
        alt="Track One"
        artistName="Quevedo"
        variant="card"
      />
    );
    expect(container.querySelector('.pm-skeleton-shimmer')).toBeNull();

    const img = container.querySelector('img')!;
    fireEvent.load(img);

    rerender(
      <TrackArtwork
        trackId="tr-art-2"
        src="https://cdn-images.dzcdn.net/images/cover/22222222222222222222222222222222/250x250-000000-80-0-0.jpg"
        title="Track Two"
        alt="Track Two"
        artistName="La Pantera"
        variant="card"
      />
    );
    expect(container.querySelector('.pm-skeleton-shimmer')).toBeNull();
    cleanup();

    const histTrack = makeTrack('tr-h1', 'HALO', 'Quevedo', 'dddddddddddddddddddddddddddddddd');
    act(() => {
      usePMusicStore.setState({
        homeFeedReady: false,
        playHistory: [
          {
            id: 'h-1',
            trackId: histTrack.id,
            track: histTrack,
            playedAt: '2026-12-08T10:00:00Z',
            playedSec: 180,
            completionRatio: 1,
            signalType: 'play',
          },
        ],
      });
    });

    render(<HomeScreen />);
    expect(screen.queryByTestId('home-loading-skeleton')).toBeNull();
  });

  it('provides Warm Cream Light Mode with matching Bricolage+Jakarta typography, strictly 2 themes (Oscuro/Claro), no Accent Color picker, and minimalist Settings', () => {
    expect(PMUSIC_THEMES.map((t) => t.id)).toEqual(['obsidian', 'nordic-light']);
    expect(PMUSIC_THEMES[0]!.name).toBe('Oscuro');
    expect(PMUSIC_THEMES[1]!.name).toBe('Claro');
    expect(PMUSIC_THEMES[1]!.fontLabel).toBe('Bricolage + Jakarta');
    expect(normalizeThemeId('vinyl-amber')).toBe('obsidian');
    expect(normalizeThemeId('nordic-light')).toBe('nordic-light');

    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    const lightBlock = cssSrc.split('[data-theme="nordic-light"] {')[1]?.split('}')[0] ?? '';
    expect(lightBlock).not.toContain('Instrument Serif');
    expect(lightBlock).toContain('"Bricolage Grotesque"');
    expect(lightBlock).toContain('#EBE4D7');
    expect(lightBlock).toContain('#F4EFE6');
    expect(lightBlock).not.toContain('#FFFFFF');

    Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 900, writable: true, configurable: true });

    act(() => {
      usePMusicStore.setState({ settingsOpen: true, themeId: 'nordic-light' });
    });

    render(<SettingsModal />);
    fireEvent.click(screen.getByRole('tab', { name: /Apariencia/i }));

    expect(screen.getByTestId('theme-card-obsidian')).toBeDefined();
    expect(screen.getByTestId('theme-card-nordic-light')).toBeDefined();
    expect(screen.queryByTestId('theme-card-vinyl-amber')).toBeNull();
    expect(screen.queryByTestId('theme-card-cyber-indigo')).toBeNull();
    expect(screen.queryByText('Color de acento personalizado')).toBeNull();
    expect(screen.queryByTestId('accent-preset-auto')).toBeNull();

    // Minimalist Settings strips verbose subtitles/descriptions
    expect(
      screen.queryByText('Mueve suavemente los brillos de la portada al ritmo de los graves.')
    ).toBeNull();
  });
});
