// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import { LinerDailyMixCard } from '../components/LinerDailyMixCard.tsx';
import { DetailViewPanel, TrackListRow } from '../components/Screens.tsx';
import { SwipeableTrackRow } from '../components/SwipeableTrackRow.tsx';
import { UpdateModal } from '../components/UpdateModal.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import * as appUpdater from '../utils/app-updater.ts';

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

describe('v0.36.18: Reorder Fix, Frameless Tracklists, Update Prompt Modal & Graffiti Mix Hero', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    usePMusicStore.setState({
      activeDetailView: null,
      playlists: [],
    });
  });

  it('prevents neighbor track disappearance by using overflow-visible and outer wrapperStyle on SwipeableTrackRow, and removes tracklist box background', () => {
    const tr = makeTrack('tr-sw-1', 'RUN AWAY', 'La Pantera', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    render(
      <SwipeableTrackRow wrapperStyle={{ transform: 'translate3d(0, 66px, 0)' }}>
        <div data-testid="inner-row">Row</div>
      </SwipeableTrackRow>
    );
    const swWrapper = screen.getByTestId('swipeable-track-row');
    expect(swWrapper.className).toContain('overflow-visible');
    expect(swWrapper.className).not.toContain('overflow-hidden');
    expect(swWrapper.style.transform).toContain('translate3d(0, 66px, 0)');
    cleanup();

    render(
      <TrackListRow
        track={tr}
        index={1}
        hasActivePointerDrag
        pointerShiftY={66}
      />
    );
    const wrappedRow = screen.getByTestId('swipeable-track-row');
    expect(wrappedRow.style.transform).toContain('translate3d(0, 66px, 0)');

    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    const tracklistBlock = cssSrc.split('.pm-tracklist-card {')[1]?.split('}')[0] ?? '';
    expect(tracklistBlock).toContain('background: transparent;');
    expect(tracklistBlock).toContain('padding: 0;');
  });

  it('prompts before updating and shows Actualizando progress modal when confirmed', async () => {
    const onDismiss = vi.fn();
    let resolveApply!: (v: { ok: boolean }) => void;
    const applySpy = vi.spyOn(appUpdater, 'applyAvailableUpdate').mockImplementation(
      async (_info, onProgress) => {
        onProgress?.({ percent: 42, message: 'Descargando pMusic v0.36.19…' });
        return new Promise((r) => {
          resolveApply = r;
        });
      }
    );

    render(
      <UpdateModal
        update={{ version: '0.36.19', channel: 'tauri', exeUrl: 'https://example.com/setup.exe' }}
        onDismiss={onDismiss}
      />
    );

    expect(screen.getByTestId('update-prompt-modal')).toBeDefined();
    expect(screen.getByText('¿Hay una actualización disponible, quieres actualizar?')).toBeDefined();

    fireEvent.click(screen.getByTestId('update-confirm-btn'));
    expect(applySpy).toHaveBeenCalledTimes(1);

    const progressView = screen.getByTestId('update-progress-view');
    expect(progressView.textContent).toContain('Actualizando pMusic…');
    expect(screen.getByTestId('update-progress-bar')).toBeDefined();
    expect(screen.getByTestId('update-progress-percent').textContent).toBe('42%');

    resolveApply({ ok: true });
    await act(async () => {
      await Promise.resolve();
    });
  });

  it('applies painterly brush distortion overlay on LinerDailyMixCard and swaps failed cover URLs gracefully', () => {
    const brokenUrl = 'https://cdn-images.dzcdn.net/images/cover/broken/250x250-000000-80-0-0.jpg';
    const goodUrl = 'https://cdn-images.dzcdn.net/images/cover/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb/250x250-000000-80-0-0.jpg';

    render(
      <LinerDailyMixCard
        id="mix_daily_mix"
        labelLeft="MIX"
        labelRight="01"
        title="Daily Mix 1"
        subtitle="La Pantera"
        coverUrl={brokenUrl}
        coverUrls={[brokenUrl, goodUrl]}
        onOpen={() => {}}
      />
    );

    const collage = screen.getByTestId('liner-mix-collage-art');
    expect(collage.getAttribute('data-paint-effect')).toBe('true');
    expect(screen.getByTestId('liner-mix-paint-overlay')).toBeDefined();

    const imgsBefore = collage.querySelectorAll('img');
    expect(imgsBefore.length).toBe(4);
    fireEvent.error(imgsBefore[0]!);

    const imgsAfter = Array.from(collage.querySelectorAll('img'));
    expect(imgsAfter.length).toBe(4);
    expect(imgsAfter.every((img) => img.getAttribute('src')?.includes('bbbbbbbb'))).toBe(true);
  });

  it('renders 50-cover animated multi-effect graffiti banner inside Daily Mix detail with NO square left cover', () => {
    const tracks = Array.from({ length: 12 }, (_, idx) =>
      makeTrack(
        `tr-dm-${idx}`,
        `Track ${idx}`,
        'Artista',
        `${String(idx).padStart(2, '0')}`.repeat(16)
      )
    );

    act(() => {
      usePMusicStore.setState({
        activeDetailView: {
          kind: 'playlist',
          data: {
            playlist: {
              id: 'mix_daily_mix',
              title: 'Daily Mix 1',
              author: 'pMusic Mixes',
              trackCount: 50,
              thumbnailUrl: tracks[0]!.thumbnailUrl,
              source: 'mix',
            },
            tracks,
          },
        },
      });
    });

    render(<DetailViewPanel />);

    expect(screen.queryByTestId('playlist-hero-banner')).toBeNull();
    const dmBanner = screen.getByTestId('daily-mix-hero-banner');
    expect(dmBanner).toBeDefined();

    const tiles = screen.getAllByTestId('daily-mix-mosaic-tile');
    expect(tiles.length).toBe(50);

    const graffitiTitle = screen.getByTestId('daily-mix-graffiti-title');
    expect(graffitiTitle.style.transform).toContain('rotate(-4.5deg)');
    expect(graffitiTitle.textContent).toContain('DAILY');
    expect(graffitiTitle.textContent).toContain('MIX');
    expect(graffitiTitle.textContent).toContain('01');
  });
});
