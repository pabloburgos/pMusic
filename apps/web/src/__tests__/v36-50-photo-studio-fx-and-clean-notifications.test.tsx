// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  COVER_DESIGN_FONTS,
  COVER_EDITORIAL_PRESETS,
  COVER_FRAME_STYLE_OPTIONS,
  COVER_LIGHT_LEAK_OPTIONS,
  buildDesignedPlaylistCoverDataUrl,
} from '../utils/playlist-cover-designer.ts';
import {
  COVER_BANNER_PRESETS,
  buildDesignedPlaylistBannerDataUrl,
} from '../utils/playlist-banner-designer.ts';
import {
  buildCanonicalReleaseDedupKeys,
  checkArtistNewReleases,
} from '../utils/release-notifications.ts';
import { PlaylistCoverDesigner } from '../components/PlaylistCoverDesigner.tsx';

const readRepoFile = (rel: string) =>
  readFileSync(resolve(__dirname, '../../../..', rel), 'utf8');

const SAMPLE_PHOTO =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#0f766e"/></svg>'
  );

describe('v0.36.50 photographic studio presets, clean fonts, darkroom effects & duplicate-free app-entry notifications', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('hoists all <defs> to a single root block across all 20 cover presets and removes ambient blurred circles', () => {
    const parser = new DOMParser();
    const filters = ['natural', 'warm-film', 'mono-noir', 'duotone-crimson', 'gallery-cream'];
    const nonDiscPresets = COVER_EDITORIAL_PRESETS.filter(
      (p) => p.id !== 'vinyl-real' && p.id !== 'cassette-tape'
    );

    for (const preset of COVER_EDITORIAL_PRESETS) {
      for (const filterId of filters) {
        const url = buildDesignedPlaylistCoverDataUrl({
          title: 'Edición Nocturna',
          subtitle: '2026',
          templateId: preset.id,
          filterId,
          bgId: filterId,
          photoDataUrls: [SAMPLE_PHOTO, SAMPLE_PHOTO, SAMPLE_PHOTO],
          paintAmount: preset.defaultPaint || 20,
          inkBleedAmount: preset.defaultInkBleed || 15,
          fontId: preset.defaultFontId,
          exposure: 8,
          contrast: 108,
          saturation: 112,
          warmth: 10,
          vignette: 34,
          bloomAmount: 30,
          lightLeak: 'warm-edge',
          frameStyle: 'hairline',
        });

        const svgText = decodeURIComponent(url.slice('data:image/svg+xml;charset=utf-8,'.length));
        const doc = parser.parseFromString(svgText, 'image/svg+xml');
        expect(doc.querySelector('parsererror')).toBeNull();
        expect(doc.querySelectorAll('defs').length).toBe(1);

        if (nonDiscPresets.some((p) => p.id === preset.id)) {
          expect(
            doc.querySelectorAll('circle').length,
            `Unexpected ambient <circle> in cover preset ${preset.id}`
          ).toBe(0);
        }
      }
    }
  });

  it('hoists all <defs> to root across all 12 banner presets with ZERO circles and supports photographic studio controls', () => {
    const parser = new DOMParser();
    const filters = ['natural', 'warm-film', 'mono-noir', 'duotone-crimson', 'gallery-cream'];

    for (const preset of COVER_BANNER_PRESETS) {
      for (const filterId of filters) {
        const url = buildDesignedPlaylistBannerDataUrl({
          templateId: preset.id,
          filterId,
          photoDataUrls: [SAMPLE_PHOTO, SAMPLE_PHOTO],
          paintAmount: 20,
          inkBleedAmount: 15,
          exposure: -6,
          contrast: 115,
          saturation: 110,
          warmth: -12,
          vignette: 40,
          bloomAmount: 36,
          lightLeak: 'cinema-cool',
          frameStyle: 'film-35mm',
        });
        const svgText = decodeURIComponent(url.slice('data:image/svg+xml;charset=utf-8,'.length));
        const doc = parser.parseFromString(svgText, 'image/svg+xml');
        expect(doc.querySelector('parsererror')).toBeNull();
        expect(doc.querySelectorAll('defs').length).toBe(1);
        expect(doc.querySelectorAll('circle').length).toBe(0);
        expect(svgText).toContain('bnToneGrade');
        expect(svgText).toContain('bnFilmBloom');
        expect(svgText).toContain('bnLightLeak');
      }
    }
  });

  it('uses clean typography across all 13 lettering styles and exposes photographic studio FX controls', () => {
    for (const font of COVER_DESIGN_FONTS) {
      const url = buildDesignedPlaylistCoverDataUrl({
        title: 'Noche Clara',
        templateId: 'magazine-cover',
        filterId: 'natural',
        bgId: 'natural',
        fontId: font.id,
      });
      const svgText = decodeURIComponent(url.slice('data:image/svg+xml;charset=utf-8,'.length));
      expect(svgText).not.toContain('Brush Script MT');
    }

    const onChange = vi.fn();
    render(
      <PlaylistCoverDesigner
        config={{
          title: 'Test Studio',
          templateId: 'magazine-cover',
          filterId: 'natural',
          bgId: 'natural',
          fontId: 'editorial',
        }}
        onChange={onChange}
        tabMode="pro"
        onTabModeChange={vi.fn()}
        availablePhotos={[SAMPLE_PHOTO]}
        onAddPhoto={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTestId('cover-pro-tab-effects'));
    expect(screen.getByText('Exposición')).toBeTruthy();
    expect(screen.getByText('Contraste')).toBeTruthy();
    expect(screen.getByText('Saturación')).toBeTruthy();
    expect(screen.getByText('Calidez')).toBeTruthy();
    expect(screen.getByText('Bloom película')).toBeTruthy();
    for (const leak of COVER_LIGHT_LEAK_OPTIONS) {
      expect(screen.getByTestId(`cover-leak-${leak.id}`)).toBeTruthy();
    }
    for (const fr of COVER_FRAME_STYLE_OPTIONS) {
      expect(screen.getByTestId(`cover-frame-${fr.id}`)).toBeTruthy();
    }
  });

  it('deduplicates identical releases across consecutive days and Radar vs Deezer without collapsing remixes', async () => {
    const originalKeys = buildCanonicalReleaseDedupKeys({
      id: 'radar:la pantera:range rover:2026-12-12',
      artistName: 'La Pantera',
      title: 'Range Rover (feat. Quevedo)',
      albumId: '998877',
      trackId: 'dz_12345',
    });
    const remixKeys = buildCanonicalReleaseDedupKeys({
      id: 'dz-al:998899:2026-12-12',
      artistName: 'La Pantera',
      title: 'Range Rover (Remix)',
      albumId: '998899',
    });

    expect(originalKeys).toContain('sig:la pantera::range rover');
    expect(originalKeys).toContain('al:998877');
    expect(remixKeys).toContain('sig:la pantera::range rover remix');
    expect(originalKeys.some((k) => remixKeys.includes(k))).toBe(false);

    // Same release returned on Dec 13 (next day) under a different source prefix must be skipped
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/release-radar')) {
        return new Response(
          JSON.stringify({
            releases: [
              {
                title: 'Range Rover',
                artists: ['La Pantera'],
                releaseDate: '2026-12-13',
                kind: 'single',
              },
              {
                title: 'Range Rover (Remix)',
                artists: ['La Pantera'],
                releaseDate: '2026-12-13',
                kind: 'single',
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    });

    const results = await checkArtistNewReleases(
      [{ name: 'La Pantera', normName: 'la pantera', artistId: '1234', score: 10 }],
      originalKeys,
      { fetchFn: mockFetch as any, now: new Date('2026-12-13T12:00:00Z') }
    );

    expect(results.map((r) => r.title)).toEqual(['Range Rover (Remix)']);
  });

  it('clears Android & web notifications on app entry and enforces canonical dedup in build-apk.mjs', () => {
    const buildApkSrc = readRepoFile('apps/mobile/scripts/build-apk.mjs');
    expect(buildApkSrc).toContain('private void clearAppNotifications()');
    expect(buildApkSrc).toContain('if (sbn == null || sbn.getId() == PMusicPlaybackService.NOTIFICATION_ID) continue;');
    expect(buildApkSrc).toContain('public String getSeenReleaseIds()');
    expect(buildApkSrc).toContain('static List<String> buildReleaseDedupKeys(');
    expect(buildApkSrc).toContain('keys.add("sig:" + na + "::" + nt)');
    expect(buildApkSrc).toContain('public static final int NOTIFICATION_ID = 1001;');

    const appSrc = readRepoFile('apps/web/src/App.tsx');
    expect(appSrc).toContain('clearNativeAppNotifications()');
    expect(appSrc).toContain('markAllReleaseNotificationsRead()');
  });
});
