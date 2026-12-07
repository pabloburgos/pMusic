// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import App from '../App.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';

function makeTrack(id: string, title: string, artist: string, hash: string): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${id}`, name: artist }],
    album: { id: `alb-${id}`, name: `${title} Album` },
    durationSec: 180,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${hash}/250x250-000000-80-0-0.jpg`,
    thumbnailHighUrl: `https://cdn-images.dzcdn.net/images/cover/${hash}/1000x1000-000000-80-0-0.jpg`,
    source: 'ytmusic',
  };
}

describe('v0.36.11: Fix Next-Track Color Overwrite & Liner Compressed Rail / Epic Expanded Sidebar', () => {
  afterEach(() => {
    cleanup();
    usePMusicStore.setState({
      sidebarCollapsed: false,
      rightPanelOpen: true,
    });
  });

  it('prefetches upcoming crossfade track palette into cache WITHOUT applying next-track colors early', () => {
    const storeSrc = readFileSync(resolve(__dirname, '../store/usePMusicStore.ts'), 'utf-8');
    const cfPreloadSegment =
      storeSrc.split('const cfPreloadKey =')[1]?.split('audioEngine.preloadNextDeck')[0] ?? '';
    expect(cfPreloadSegment).toContain('prefetchAmbientPaletteFromCover(');
    expect(cfPreloadSegment).not.toContain('applyAmbientPaletteForTrack(nextTrack');
  });

  it('renders Liner-style compressed rail with pMusic brand mark, squircle blurred tiles & profile squircle, and expands into epic pMusic sidebar', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 900, writable: true, configurable: true });

    const cssSrc = readFileSync(resolve(__dirname, '../styles/index.css'), 'utf-8');
    expect(cssSrc).toContain('.pm-sidebar-liner[data-collapsed="true"]');
    expect(cssSrc).toContain('.pm-sidebar-liner[data-collapsed="false"]');
    expect(cssSrc).toContain('.pm-sidebar-squircle-tile');

    const cur = makeTrack('tr-now-1', 'YANKEE', 'Quevedo', '11111111111111111111111111111111');
    act(() => {
      usePMusicStore.setState({
        sidebarCollapsed: true,
        currentTrack: cur,
        likedTracks: [
          { trackId: cur.id, track: cur, likedAt: new Date().toISOString() },
        ],
      });
    });

    const { rerender } = render(<App />);

    const asideCollapsed = screen.getByTestId('desktop-sidebar');
    expect(asideCollapsed.className).toContain('pm-sidebar-liner');
    expect(asideCollapsed.getAttribute('data-collapsed')).toBe('true');
    expect(screen.getByTestId('sidebar-toggle-btn')).toBeDefined();
    expect(screen.queryByTestId('sidebar-brand-toggle')).toBeNull();
    expect(screen.getByTestId('sidebar-collapsed-likes-btn').className).toContain(
      'pm-sidebar-squircle-tile'
    );
    expect(screen.getByTestId('sidebar-collapsed-downloads-btn').className).toContain(
      'pm-sidebar-squircle-tile'
    );
    expect(screen.getByTestId('sidebar-profile-squircle')).toBeDefined();

    // Expand sidebar -> switches cleanly to borderless expanded Liner drawer (no redundant logo inside navbar)
    act(() => {
      usePMusicStore.setState({ sidebarCollapsed: false });
    });
    rerender(<App />);

    const asideExpanded = screen.getByTestId('desktop-sidebar');
    expect(asideExpanded.getAttribute('data-collapsed')).toBe('false');
    expect(screen.queryByTestId('sidebar-brand-toggle')).toBeNull();
    expect(screen.getByTestId('sidebar-toggle-btn')).toBeDefined();
    expect(screen.getByTestId('sidebar-expanded-likes-btn')).toBeDefined();
    expect(screen.getByTestId('sidebar-expanded-downloads-btn')).toBeDefined();
    expect(screen.getByTestId('sidebar-profile-squircle')).toBeDefined();
  });
});
