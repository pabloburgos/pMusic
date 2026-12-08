// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import { App } from '../App.tsx';
import { CollectionContextMenu } from '../components/CollectionContextMenu.tsx';
import { FreeTrackDragOverlay } from '../components/FreeTrackDragOverlay.tsx';
import { LinerDailyMixCard } from '../components/LinerDailyMixCard.tsx';
import { SpotlightSearchModal } from '../components/SpotlightSearchModal.tsx';
import { VolumeHoverPopover } from '../components/VolumeHoverPopover.tsx';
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
    album: { id: `alb-${id}`, name: 'DONDE QUIERO ESTAR' },
    durationSec: 194,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${hash}/250x250-000000-80-0-0.jpg`,
    thumbnailHighUrl: `https://cdn-images.dzcdn.net/images/cover/${hash}/1000x1000-000000-80-0-0.jpg`,
    source: 'ytmusic',
  };
}

describe('v0.36.16: Borderless Spotlight, Dock Polish, Morphing Drag & Collection Menu/Drag', () => {
  afterEach(() => {
    cleanup();
    endFreeTrackDrag();
    usePMusicStore.setState({
      spotlightOpen: false,
      searchQuery: '',
      bestResult: undefined,
      searchResults: {
        query: '',
        songs: [],
        videos: [],
        artists: [],
        albums: [],
        playlists: [],
      },
      collectionMenu: null,
      playlists: [],
      likedTracks: [],
      queue: [],
    });
  });

  it('renders borderless Liner MEJOR RESULTADO artist card and song card without cover scale zoom', () => {
    const tr = makeTrack('tr-sp-1', 'PLAYA DEL INGLÉS', 'Quevedo', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    act(() => {
      usePMusicStore.setState({
        spotlightOpen: true,
        searchQuery: 'Quevedo',
        bestResult: {
          kind: 'artist',
          item: {
            id: 'ar-qvd',
            name: 'Quevedo',
            thumbnailUrl: tr.thumbnailUrl,
          },
        },
        searchResults: {
          query: 'Quevedo',
          songs: [tr],
          videos: [],
          artists: [{ id: 'ar-qvd', name: 'Quevedo', thumbnailUrl: tr.thumbnailUrl }],
          albums: [],
          playlists: [],
        },
      });
    });

    render(<SpotlightSearchModal />);
    const card = screen.getByTestId('best-result-card');
    expect(card.className).toContain('bg-[#141414]');
    expect(card.className).not.toContain('border');
    const bannerImg = screen.getByTestId('spotlight-best-artist-banner');
    expect(bannerImg.className).not.toContain('group-hover:scale');
    const pillBadge = screen.getByText('Artista');
    expect(pillBadge.className).not.toContain('border-white');

    cleanup();

    act(() => {
      usePMusicStore.setState({
        spotlightOpen: true,
        searchQuery: 'Playa',
        bestResult: {
          kind: 'song',
          item: tr,
        },
      });
    });

    render(<SpotlightSearchModal />);
    const songCard = screen.getByTestId('best-result-card');
    expect(songCard.className).toContain('bg-[#181818]');
    expect(songCard.className).not.toContain('pm-border');
    expect(songCard.className).not.toMatch(/\bborder\b/);
  });

  it('uses clean understated LiquidHeartIcon in dock without pm-heart-burst-epic/sparkle burst and enlarges dock speaker icon', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 900, writable: true, configurable: true });

    const tr = makeTrack('tr-dock-1', 'COLUMBIA', 'Quevedo', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
    act(() => {
      usePMusicStore.setState({
        currentTrack: tr,
        queue: [tr],
        queueIndex: 0,
      });
    });

    render(<App />);
    const likeBtn = screen.getByTestId('dock-like-btn');
    expect(likeBtn.className).not.toContain('pm-heart-burst-epic');
    expect(likeBtn.className).not.toContain('pm-dock-heart-in');
    fireEvent.click(likeBtn);
    expect(likeBtn.className).not.toContain('pm-heart-burst-epic');
    expect(likeBtn.querySelector('.pm-sparkle-dot')).toBeNull();

    cleanup();

    render(
      <VolumeHoverPopover
        volume={0.7}
        inlineBreakpoint="lg"
        onChangeVolume={() => {}}
        onToggleMute={() => {}}
      />
    );
    const volBtn = screen.getByTestId('dock-volume-btn');
    const speakerSvg = volBtn.querySelector('svg');
    expect(speakerSvg?.getAttribute('class')).toContain('h-[18px] w-[18px]');
  });

  it('starts playlist row drag in full-row presentation and compresses smoothly into compact pill outside list or over drop targets', () => {
    const tr = makeTrack('tr-morph-1', 'Porcelana 5', 'La Pantera', 'cccccccccccccccccccccccccccccccc');
    const queueNode = document.createElement('div');
    queueNode.setAttribute('data-track-drop-queue', 'true');
    document.body.appendChild(queueNode);
    const origElementsFromPoint = document.elementsFromPoint;

    try {
      (document as any).elementsFromPoint = () => [];
      render(<FreeTrackDragOverlay />);

      act(() => {
        startFreeTrackDrag({
          tracks: [tr],
          presentation: 'full-row',
          fullRowWidth: 720,
          fullRowHeight: 64,
          anchorOffsetX: 180,
          anchorOffsetY: 32,
          x: 420,
          y: 360,
          sourcePlaylistId: 'pl-1',
        });
      });

      const ghost = screen.getByTestId('free-track-drag-ghost');
      const card = screen.getByTestId('free-track-drag-card');
      expect(ghost.getAttribute('data-presentation')).toBe('full-row');
      expect(card.style.width).toBe('720px');
      expect(card.style.transition).toContain('width 210ms');

      // Exiting the playlist list triggers smooth compression to compact 268px pill
      act(() => {
        updateFreeTrackDrag(160, 320, 'pl-1', { presentation: 'compact' });
      });
      expect(ghost.getAttribute('data-presentation')).toBe('compact');
      expect(card.style.width).toBe('268px');

      // Moving over right sidebar queue shows "+ Añadir a la cola"
      (document as any).elementsFromPoint = () => [queueNode];
      act(() => {
        updateFreeTrackDrag(1180, 420, 'pl-1', { presentation: 'full-row' });
      });
      expect(ghost.getAttribute('data-presentation')).toBe('compact');
      expect(ghost.textContent).toContain('+ Añadir a la cola');
      expect(getFreeTrackDragSnapshot()?.dropQueue).toBe(true);

      // Reordering inside the queue itself ignores data-track-drop-queue
      act(() => {
        startFreeTrackDrag({
          tracks: [tr],
          sourceIsQueue: true,
          presentation: 'compact',
          x: 1180,
          y: 420,
        });
      });
      expect(getFreeTrackDragSnapshot()?.dropQueue).toBe(false);
    } finally {
      (document as any).elementsFromPoint = origElementsFromPoint;
      queueNode.remove();
    }
  });

  it('hides dragged source rows completely with opacity: 0 (not 0.2) across playlists and queues', () => {
    const screensSrc = readFileSync(resolve(__dirname, '../components/Screens.tsx'), 'utf-8');
    const npqSrc = readFileSync(resolve(__dirname, '../components/NowPlayingQueuePanel.tsx'), 'utf-8');
    const rightPanelSrc = readFileSync(resolve(__dirname, '../components/DesktopRightPanel.tsx'), 'utf-8');

    expect(screensSrc).toContain('opacity: 0,');
    expect(screensSrc).not.toContain('opacity: 0.2');
    expect(npqSrc).toContain('opacity: 0,');
    expect(npqSrc).not.toContain('opacity: 0.2');
    expect(rightPanelSrc).toContain('opacity: 0,');
    expect(rightPanelSrc).not.toContain('opacity: 0.2');
  });

  it('opens Liner CollectionContextMenu on Daily Mix right-click and supports compact-pill free drag drop into playlists', async () => {
    const t1 = makeTrack('tr-mix-1', 'TEMA A', 'Artista Uno', 'dddddddddddddddddddddddddddddddd');
    const t2 = makeTrack('tr-mix-2', 'TEMA B', 'Artista Dos', 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee');
    const targetPl = await usePMusicStore.getState().createPlaylist('Gym 2026', '');

    const plDropEl = document.createElement('div');
    plDropEl.setAttribute('data-track-drop-playlist-id', targetPl.id);
    plDropEl.setAttribute('data-track-drop-playlist-name', targetPl.name);
    document.body.appendChild(plDropEl);
    const origElementsFromPoint = document.elementsFromPoint;
    (document as any).elementsFromPoint = () => [plDropEl];

    try {
      render(
        <>
          <LinerDailyMixCard
            id="mix_daily_1"
            labelLeft="MIX"
            labelRight="01"
            title="Daily Mix 1"
            subtitle="Artista Uno, Artista Dos"
            coverUrl={t1.thumbnailUrl}
            coverUrls={[t1.thumbnailUrl, t2.thumbnailUrl]}
            selectableKey="mix:mix_daily_1"
            selectableCollection={{
              key: 'mix:mix_daily_1',
              kind: 'mix',
              id: 'mix_daily_1',
              title: 'Daily Mix 1',
              artist: 'pMusic Mixes',
              thumbnailUrl: t1.thumbnailUrl,
              tracks: [t1, t2],
            }}
            onOpen={() => {}}
          />
          <CollectionContextMenu />
          <FreeTrackDragOverlay />
        </>
      );

      const mixCard = screen.getByTestId('liner-daily-mix-card');
      fireEvent.contextMenu(mixCard, { clientX: 200, clientY: 180 });

      const menu = screen.getByTestId('collection-context-menu');
      expect(within(menu).getByText('Daily Mix 1')).toBeDefined();
      expect(within(menu).getByRole('menuitem', { name: 'Reproducir' })).toBeDefined();
      expect(within(menu).getByRole('menuitem', { name: /Añadir a playlist/i })).toBeDefined();
      expect(within(menu).getByRole('menuitem', { name: /Añadir a la cola/i })).toBeDefined();

      // Test queue action resolves & adds both tracks from the Daily Mix
      await act(async () => {
        fireEvent.click(within(menu).getByRole('menuitem', { name: /^Añadir a la cola$/i }));
      });
      expect(usePMusicStore.getState().queue.map((t) => t.id)).toEqual([t1.id, t2.id]);

      // Test compact-pill drag of whole collection onto sidebar playlist
      act(() => {
        mixCard.dispatchEvent(
          new MouseEvent('pointerdown', {
            bubbles: true,
            cancelable: true,
            clientX: 100,
            clientY: 100,
            button: 0,
          })
        );
      });
      act(() => {
        window.dispatchEvent(
          new MouseEvent('pointermove', {
            bubbles: true,
            cancelable: true,
            clientX: 120,
            clientY: 120,
            button: 0,
          })
        );
      });

      const ghost = screen.getByTestId('free-track-drag-ghost');
      expect(ghost.getAttribute('data-presentation')).toBe('compact');
      expect(ghost.textContent).toContain('Daily Mix 1');
      expect(ghost.textContent).toContain('Mix');
      expect(ghost.textContent).toContain('+ Añadir a Gym 2026');

      await act(async () => {
        window.dispatchEvent(
          new MouseEvent('pointerup', {
            bubbles: true,
            cancelable: true,
            clientX: 120,
            clientY: 120,
            button: 0,
          })
        );
        await new Promise((r) => setTimeout(r, 20));
      });

      const updatedPl = usePMusicStore.getState().playlists.find((p) => p.id === targetPl.id);
      expect(updatedPl?.tracks.map((t) => t.id)).toEqual([t1.id, t2.id]);
    } finally {
      (document as any).elementsFromPoint = origElementsFromPoint;
      plDropEl.remove();
      await usePMusicStore.getState().deletePlaylist(targetPl.id);
    }
  });
});
