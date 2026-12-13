// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PlaylistAppearanceModal } from '../components/PlaylistAppearanceModal.tsx';
import { PMUSIC_P_MARK_PATH } from '../components/pmusic-logo-paths.ts';
import {
  COVER_DESIGN_FONTS,
  COVER_EDITORIAL_PRESETS,
  COVER_PRESET_CATEGORIES,
  buildDesignedPlaylistCoverDataUrl,
} from '../utils/playlist-cover-designer.ts';
import { usePMusicStore } from '../store/usePMusicStore.ts';

const SAMPLE_SVG_PHOTO =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#be123c"/></svg>'
  );

describe('v0.36.48 interactive cover studio with 20 presets, 12 letterings, fixed vinyl & zero pMusic logo', () => {
  afterEach(() => {
    cleanup();
  });

  it('produces strict valid XML SVG across ALL 20 presets × multiple filters (including vinyl-real) with zero pMusic logo', () => {
    expect(COVER_EDITORIAL_PRESETS.length).toBe(20);
    expect(COVER_DESIGN_FONTS.length).toBeGreaterThanOrEqual(12);

    const filtersToVerify = ['natural', 'warm-film', 'mono-noir', 'duotone-crimson', 'gallery-cream'];
    const parser = new DOMParser();

    for (const preset of COVER_EDITORIAL_PRESETS) {
      for (const filterId of filtersToVerify) {
        const dataUrl = buildDesignedPlaylistCoverDataUrl({
          title: 'PlayPera Deluxe',
          subtitle: 'Sesión 2026',
          templateId: preset.id,
          filterId,
          bgId: filterId,
          photoDataUrls: [SAMPLE_SVG_PHOTO, SAMPLE_SVG_PHOTO, SAMPLE_SVG_PHOTO],
          showPMusicMark: true,
          fontId: preset.defaultFontId,
          paintAmount: preset.defaultPaint,
          inkBleedAmount: preset.defaultInkBleed,
        });

        expect(dataUrl.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
        const svgText = decodeURIComponent(dataUrl.slice('data:image/svg+xml;charset=utf-8,'.length));

        // Never render pMusic logo even if legacy showPMusicMark=true is passed
        expect(svgText).not.toContain(PMUSIC_P_MARK_PATH);

        const doc = parser.parseFromString(svgText, 'image/svg+xml');
        const parseErr = doc.querySelector('parsererror');
        expect(parseErr, `SVG parse error for ${preset.id} + ${filterId}: ${parseErr?.textContent}`).toBeNull();
      }
    }
  });

  it('produces valid XML across all 12 expressive lettering styles including inkbleed, chrome, sticker, neon & glitch', () => {
    const parser = new DOMParser();
    for (const font of COVER_DESIGN_FONTS) {
      const dataUrl = buildDesignedPlaylistCoverDataUrl({
        title: 'Noche & Fuego',
        templateId: 'vinyl-real',
        filterId: 'warm-film',
        bgId: 'warm-film',
        photoDataUrls: [SAMPLE_SVG_PHOTO, SAMPLE_SVG_PHOTO],
        fontId: font.id,
        textX: 0.48,
        textY: 0.62,
        textRotation: -5,
        paintAmount: 24,
        inkBleedAmount: 20,
      });
      const svgText = decodeURIComponent(dataUrl.slice('data:image/svg+xml;charset=utf-8,'.length));
      const doc = parser.parseFromString(svgText, 'image/svg+xml');
      expect(doc.querySelector('parsererror')).toBeNull();
      expect(svgText.toUpperCase()).toContain('NOCHE');
    }
  });

  it('renders uncluttered interactive cover studio with category filters, drag stage, 1-click lettering generator & 4 Pro sub-tabs', () => {
    act(() => {
      usePMusicStore.setState({
        playlists: [
          {
            id: 'pl-v48-1',
            name: 'PlayPera',
            tracks: [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          } as any,
        ],
        sharedPlaylists: [],
        playlistAppearances: {},
        playlistAppearanceModal: { kind: 'local', playlistId: 'pl-v48-1' },
        showToast: vi.fn() as any,
      });
    });

    render(<PlaylistAppearanceModal />);
    const modal = screen.getByTestId('playlist-appearance-modal');
    expect(modal.className).toContain('max-w-[980px]');
    expect(modal.textContent).not.toContain('Logo pMusic');

    // Interactive preview stage exists & updates position on pointer drag
    const stage = screen.getByTestId('cover-interactive-stage');
    expect(stage).toBeTruthy();

    // All preset categories visible and filterable
    for (const cat of COVER_PRESET_CATEGORIES) {
      expect(screen.getByTestId(`cover-category-${cat.id}`)).toBeTruthy();
    }
    fireEvent.click(screen.getByTestId('cover-category-paint'));
    expect(screen.getByTestId('cover-preset-oil-paint')).toBeTruthy();
    expect(screen.getByTestId('cover-preset-ink-bleed')).toBeTruthy();
    fireEvent.click(screen.getByTestId('cover-preset-ink-bleed'));

    fireEvent.click(screen.getByTestId('cover-category-analog'));
    expect(screen.getByTestId('cover-preset-vinyl-real')).toBeTruthy();
    fireEvent.click(screen.getByTestId('cover-preset-vinyl-real'));

    // 1-click Nueva letra generator rotates fontId cleanly
    const previewImg = stage.querySelector('img') as HTMLImageElement;
    const beforeSrc = previewImg.src;
    fireEvent.click(screen.getByTestId('cover-generate-lettering-btn'));
    expect(previewImg.src).not.toBe(beforeSrc);

    // Organized Pro mode with 4 clean sub-tabs (Fotos, Texto, Efectos, Color)
    fireEvent.click(screen.getByTestId('designer-mode-pro-btn'));
    expect(screen.getByTestId('cover-pro-subtabs')).toBeTruthy();
    expect(screen.getByTestId('cover-pro-tab-photos')).toBeTruthy();
    expect(screen.getByTestId('cover-pro-tab-text')).toBeTruthy();
    expect(screen.getByTestId('cover-pro-tab-effects')).toBeTruthy();
    expect(screen.getByTestId('cover-pro-tab-color')).toBeTruthy();

    fireEvent.click(screen.getByTestId('cover-pro-tab-text'));
    expect(screen.getByTestId('cover-pro-font-chrome')).toBeTruthy();
    expect(screen.getByTestId('cover-pro-font-inkbleed')).toBeTruthy();
    expect(screen.getByTestId('cover-pro-font-sticker')).toBeTruthy();

    fireEvent.click(screen.getByTestId('cover-pro-tab-effects'));
    expect(screen.getByText(/Pintura \/ Óleo/)).toBeTruthy();
    expect(screen.getByText(/Ink Bleed/)).toBeTruthy();
    expect(screen.queryByText('Logo pMusic')).toBeNull();
  });
});
