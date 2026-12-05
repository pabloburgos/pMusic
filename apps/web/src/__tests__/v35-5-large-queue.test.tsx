// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import { NowPlayingQueuePanel } from '../components/NowPlayingQueuePanel.tsx';
import { diversifyAndShuffleTracks, usePMusicStore } from '../store/usePMusicStore.ts';

function makeBulkTracks(count: number): Track[] {
  const out: Track[] = new Array(count);
  for (let i = 0; i < count; i++) {
    out[i] = {
      id: `bulk-trk-${i}`,
      title: `Track Title ${i}`,
      artists: [{ id: `art-${i % 250}`, name: `Artist ${i % 250}` }],
      album: { id: `alb-${i % 400}`, name: `Album ${i % 400}` },
      durationSec: 180 + (i % 90),
      thumbnailUrl: '',
      source: 'ytmusic',
    };
  }
  return out;
}

describe('v0.35.5 large queue performance & windowing', () => {
  afterEach(() => {
    cleanup();
    const initial = usePMusicStore.getState();
    usePMusicStore.setState({
      queue: [initial.currentTrack],
      unshuffledQueue: [],
      queueIndex: 0,
      userQueueCount: 0,
      shuffleEnabled: false,
      isPlaying: false,
    });
  });

  it('shuffles 10,000 tracks via diversifyAndShuffleTracks quickly without hanging', () => {
    const tracks = makeBulkTracks(10_000);
    const t0 = performance.now();
    const shuffled = diversifyAndShuffleTracks(tracks);
    const elapsedMs = performance.now() - t0;

    expect(shuffled).toHaveLength(10_000);
    expect(new Set(shuffled.map((t) => t.id)).size).toBe(10_000);
    expect(elapsedMs).toBeLessThan(1000);
  });

  it('plays a 5,000-track collection with shuffle enabled quickly while preserving full logical queue', async () => {
    const tracks = makeBulkTracks(5_000);
    usePMusicStore.setState({ shuffleEnabled: true, isOfflineNetwork: false });

    const t0 = performance.now();
    await usePMusicStore.getState().playCollection(tracks, { isPlaylist: true });
    const elapsedMs = performance.now() - t0;

    const st = usePMusicStore.getState();
    expect(st.queue).toHaveLength(5_000);
    expect(st.queueIndex).toBe(0);
    expect(elapsedMs).toBeLessThan(2000);
  });

  it('windows NowPlayingQueuePanel rows for a 5,000-track queue and loads more on click', () => {
    const tracks = makeBulkTracks(5_000);
    usePMusicStore.setState({
      currentTrack: tracks[0]!,
      queue: tracks,
      queueIndex: 0,
      userQueueCount: 0,
      shuffleEnabled: false,
      recommendedQueue: [],
      activeJamSession: null,
      activeJamRole: null,
    });

    const { container } = render(<NowPlayingQueuePanel />);
    const initialRows = container.querySelectorAll('[data-queue-row-key]');
    expect(initialRows.length).toBe(60);

    const userQueueSection = screen.getByTestId('user-queue-section');
    expect(userQueueSection.textContent).toContain('4999');

    const loadMoreBtn = screen.getByTestId('queue-load-more-btn');
    fireEvent.click(loadMoreBtn);

    const expandedRows = container.querySelectorAll('[data-queue-row-key]');
    expect(expandedRows.length).toBe(120);
  });
});
