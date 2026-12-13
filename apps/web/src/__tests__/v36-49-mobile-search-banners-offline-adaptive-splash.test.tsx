// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import { SpotlightSearchModal } from '../components/SpotlightSearchModal.tsx';
import { MobileNavIcon } from '../components/MobileNavIcons.tsx';
import { PlaylistAppearanceModal } from '../components/PlaylistAppearanceModal.tsx';
import {
  COVER_BANNER_PRESETS,
  buildDesignedPlaylistBannerDataUrl,
} from '../utils/playlist-banner-designer.ts';
import { usePMusicStore } from '../store/usePMusicStore.ts';

const readRepoFile = (rel: string) =>
  readFileSync(resolve(__dirname, '../../../..', rel), 'utf8');

function makeTrack(id: string, title = 'TOTY'): Track {
  return {
    id,
    title,
    artists: [{ id: 'art-pantera', name: 'La Pantera' }],
    album: { id: 'alb-filipenses', name: 'FILIPENSES' },
    durationSec: 195,
    thumbnailUrl: 'https://cdn.example.com/art.jpg',
    source: 'ytmusic',
  };
}

const SAMPLE_SVG_PHOTO =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#1d4ed8"/></svg>'
  );

describe('v0.36.49 mobile search spacing & albums, clean Biblioteca icon, panoramic banner studio, unified YTM visuals, native Android offline & adaptive splash', () => {
  afterEach(() => {
    cleanup();
  });

  it('fixes Spotlight track title button pm-text-btn class, removes Me gusta pills, keeps Buscado, and adds filter chips + ÁLBUMES', () => {
    const likedTrack = makeTrack('tr-liked-1', 'TOTY');
    const searchedTrack = makeTrack('tr-searched-2', 'ONDE MI');

    act(() => {
      usePMusicStore.setState({
        spotlightOpen: true,
        searchQuery: 'la pantera',
        isSearching: false,
        likedTracks: [{ trackId: likedTrack.id, track: likedTrack, likedAt: new Date().toISOString() }],
        recentSearchItems: [{ id: 'rec-2', kind: 'track', track: searchedTrack, addedAtMs: Date.now() }],
        bestResult: {
          kind: 'artist',
          item: {
            id: 'art-pantera',
            name: 'La Pantera',
            thumbnailUrl: 'https://cdn.example.com/pantera.jpg',
            subscribersText: '2,55 M usuarios mensuales',
          },
        },
        searchResults: {
          query: 'la pantera',
          songs: [likedTrack, searchedTrack],
          videos: [],
          artists: [
            {
              id: 'art-pantera',
              name: 'La Pantera',
              thumbnailUrl: 'https://cdn.example.com/pantera.jpg',
            },
          ],
          albums: [
            {
              id: 'alb-filipenses',
              title: 'FILIPENSES',
              artists: [{ id: 'art-pantera', name: 'La Pantera' }],
              thumbnailUrl: 'https://cdn.example.com/filipenses.jpg',
            },
          ],
          playlists: [],
        },
        openAlbumDetail: vi.fn() as any,
        openArtistDetail: vi.fn() as any,
      });
    });

    render(<SpotlightSearchModal />);
    const panel = screen.getByTestId('spotlight-search-panel');

    // No "Me gusta" pills, "Buscado" pill preserved
    expect(panel.textContent).not.toContain('Me gusta');
    expect(panel.textContent).toContain('Buscado');

    // Inline track title buttons carry pm-text-btn to avoid mobile 44px gap stretch
    const totyBtn = screen.getByRole('button', { name: 'TOTY' });
    expect(totyBtn.className).toContain('pm-text-btn');

    // Quick category filter tabs + ÁLBUMES section
    const filterBar = screen.getByTestId('spotlight-filter-tabs');
    expect(filterBar.textContent).toContain('Todo');
    expect(filterBar.textContent).toContain('Canciones');
    expect(filterBar.textContent).toContain('Artistas');
    expect(filterBar.textContent).toContain('Álbumes');
    expect(panel.textContent).toContain('ÁLBUMES');
    expect(panel.textContent).toContain('FILIPENSES');
  });

  it('renders clean Biblioteca mobile icon without musical note in both outline and filled states', () => {
    const { container, rerender } = render(<MobileNavIcon tab="Biblioteca" active={false} />);
    const inactiveSvg = container.querySelector('svg[data-icon-filled="false"]');
    expect(inactiveSvg).toBeTruthy();
    expect(inactiveSvg?.querySelectorAll('circle').length).toBe(0);

    rerender(<MobileNavIcon tab="Biblioteca" active={true} />);
    const activeSvg = container.querySelector('svg[data-icon-filled="true"]');
    expect(activeSvg).toBeTruthy();
    expect(activeSvg?.getAttribute('fill-rule')).toBe('evenodd');
    expect(activeSvg?.querySelectorAll('circle').length).toBe(0);
  });

  it('generates strict valid XML SVG across all 12 panoramic banner presets and integrates interactive Banner editor into PlaylistAppearanceModal', () => {
    expect(COVER_BANNER_PRESETS.length).toBe(12);
    const parser = new DOMParser();

    for (const preset of COVER_BANNER_PRESETS) {
      for (const filterId of ['natural', 'warm-film', 'mono-noir', 'duotone-crimson', 'gallery-cream']) {
        const url = buildDesignedPlaylistBannerDataUrl({
          templateId: preset.id,
          filterId,
          photoDataUrls: [SAMPLE_SVG_PHOTO, SAMPLE_SVG_PHOTO, SAMPLE_SVG_PHOTO],
          focalX: 0.4,
          focalY: 0.55,
          paintAmount: preset.defaultPaint,
          inkBleedAmount: preset.defaultInkBleed,
        });
        expect(url.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
        const svgText = decodeURIComponent(url.slice('data:image/svg+xml;charset=utf-8,'.length));
        const doc = parser.parseFromString(svgText, 'image/svg+xml');
        const parseErr = doc.querySelector('parsererror');
        expect(parseErr, `Banner SVG error for ${preset.id} + ${filterId}`).toBeNull();
      }
    }

    const updatePlaylistAppearanceSpy = vi.fn().mockResolvedValue(undefined);
    act(() => {
      usePMusicStore.setState({
        playlists: [
          {
            id: 'pl-banner-1',
            name: 'Banner Test',
            tracks: [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          } as any,
        ],
        sharedPlaylists: [],
        playlistAppearances: {},
        playlistAppearanceModal: { kind: 'local', playlistId: 'pl-banner-1' },
        updatePlaylistAppearance: updatePlaylistAppearanceSpy as any,
        showToast: vi.fn() as any,
      });
    });

    render(<PlaylistAppearanceModal />);
    fireEvent.click(screen.getByTestId('cover-mode-banner-btn'));
    expect(screen.getByTestId('banner-interactive-stage')).toBeTruthy();
    expect(screen.getByTestId('playlist-banner-designer')).toBeTruthy();
    expect(screen.getByTestId('save-designed-banner-btn')).toBeTruthy();

    // Ensure floating mobile edit icon was removed from playlist hero cover in Screens.tsx
    const screensSrc = readRepoFile('apps/web/src/components/Screens.tsx');
    const coverBtnStart = screensSrc.indexOf('const renderCoverButton');
    const coverBtnSlice = screensSrc.slice(coverBtnStart, coverBtnStart + 900);
    expect(coverBtnSlice).not.toContain('md:hidden');
  });

  it('wires YTMusic mobile banner consistency, bounded 206 streaming, native offline downloads, adaptive icon & Android splash', () => {
    const deezerSrc = readRepoFile('packages/providers/src/deezer-catalog.ts');
    expect(deezerSrc).toContain('pmusic:ytm-artist-visuals:v1');

    const apkScriptSrc = readRepoFile('apps/mobile/scripts/build-apk.mjs');
    // YTMusic EU consent + client headers on mobile proxy
    expect(apkScriptSrc).toContain('SOCS=CAI');
    expect(apkScriptSrc).toContain('X-YouTube-Client-Name');
    expect(apkScriptSrc).toContain('sYtmProxyCache');

    // Native Android offline storage & streaming stability
    expect(apkScriptSrc).toContain('/api/offline/download');
    expect(apkScriptSrc).toContain('/api/offline/audio/');
    expect(apkScriptSrc).toContain('isValidAudioHeader');
    expect(apkScriptSrc).toContain('lowerUpMime.contains("text/html")');

    // Adaptive icons & Android 12+ SplashScreen resources
    expect(apkScriptSrc).toContain('mipmap-anydpi-v26');
    expect(apkScriptSrc).toContain('ic_launcher_foreground.xml');
    expect(apkScriptSrc).toContain('ic_launcher_background.xml');
    expect(apkScriptSrc).toContain('android:roundIcon="@mipmap/ic_launcher_round"');
    expect(apkScriptSrc).toContain('windowSplashScreenAnimatedIcon');
    expect(apkScriptSrc).toContain('ic_splash_logo.xml');
  });
});
