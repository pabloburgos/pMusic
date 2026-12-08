// @vitest-environment jsdom
import React from 'react';
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import { DailyMixHeroBanner } from '../components/DailyMixHeroBanner.tsx';
import { LinerDailyMixCard } from '../components/LinerDailyMixCard.tsx';
import { MIX_LOGO_SPECS, resolveMixLogoSpec } from '../utils/mix-logos.ts';

function makeTrack(id: string, title: string, artist: string): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${id}`, name: artist }],
    album: { id: `alb-${id}`, name: 'Mix Album' },
    durationSec: 180,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${id.padEnd(32, 'c')}/250x250-000000-80-0-0.jpg`,
    thumbnailHighUrl: `https://cdn-images.dzcdn.net/images/cover/${id.padEnd(32, 'c')}/1000x1000-000000-80-0-0.jpg`,
    source: 'ytmusic',
  };
}

describe('v0.36.25: Custom Glossy Mix Logos Inside Banners & Outside Multi-Cover Home Cards', () => {
  afterEach(() => {
    cleanup();
  });

  it('ships all four optimized Mix logo assets in public/mix-logos and resolves matching colors', () => {
    for (const key of ['descubre', 'mix01', 'mix02', 'discover'] as const) {
      const p = resolve(__dirname, `../../public/mix-logos/${key}.webp`);
      expect(existsSync(p)).toBe(true);
      expect(statSync(p).size).toBeGreaterThan(10_000);
      expect(MIX_LOGO_SPECS[key].src).toBe(`./mix-logos/${key}.webp`);
    }

    expect(resolveMixLogoSpec('mix_descubre_lo_nuevo', 'Descubre lo nuevo')?.accentHex).toBe(
      '#FACC15'
    );
    expect(resolveMixLogoSpec('mix_daily_mix', 'Daily Mix 1')?.accentHex).toBe('#A855F7');
    expect(resolveMixLogoSpec('mix_daily_mix_2', 'Daily Mix 2')?.accentHex).toBe('#FB923C');
    expect(resolveMixLogoSpec('mix_daily_discover', 'Daily Discover')?.accentHex).toBe('#3B82F6');
  });

  it('renders custom glossy logo image inside DailyMixHeroBanner for every Mix', () => {
    const cases = [
      { id: 'mix_descubre_lo_nuevo', title: 'Descubre lo nuevo', key: 'descubre', glow: '#FACC15' },
      { id: 'mix_daily_mix', title: 'Daily Mix 1', key: 'mix01', glow: '#A855F7' },
      { id: 'mix_daily_mix_2', title: 'Daily Mix 2', key: 'mix02', glow: '#FB923C' },
      { id: 'mix_daily_discover', title: 'Daily Discover', key: 'discover', glow: '#3B82F6' },
    ] as const;

    const tracks = [makeTrack('t1', 'Uno', 'Artista'), makeTrack('t2', 'Dos', 'Artista')];

    for (const c of cases) {
      render(
        <DailyMixHeroBanner
          playlist={{ id: c.id, title: c.title }}
          tracks={tracks}
          heroTintRgb={[80, 120, 220]}
          totalDurText="6 min"
          isPlayingThis={false}
          isDownloadingThis={false}
          allDownloaded={false}
          onPlayToggle={() => {}}
          onDownloadToggle={() => {}}
          onMoreClick={() => {}}
        />
      );

      const banner = screen.getByTestId('daily-mix-hero-banner');
      expect(banner.style.getPropertyValue('--pm-mix-glow')).toBe(c.glow);
      const img = screen.getByTestId(`daily-mix-logo-img-${c.key}`) as HTMLImageElement;
      expect(img.getAttribute('src')).toBe(`./mix-logos/${c.key}.webp`);
      cleanup();
    }
  });

  it('renders multi-cover banner-style Home cards (up to 9 covers) with top-left pMusic icon and custom glossy logo', () => {
    const nineCovers = Array.from(
      { length: 9 },
      (_, i) =>
        `https://cdn-images.dzcdn.net/images/cover/${String(i + 1).padStart(32, '0')}/250x250-000000-80-0-0.jpg`
    );

    render(
      <LinerDailyMixCard
        id="mix_daily_mix_2"
        title="Daily Mix 2"
        subtitle="Quevedo, La Pantera"
        coverUrl={nineCovers[0]!}
        coverUrls={nineCovers}
        variant="mix"
        labelLeft="MIX"
        labelRight="02"
        onOpen={() => {}}
      />
    );

    const collage = screen.getByTestId('liner-mix-collage-art');
    expect(collage.querySelectorAll('img')).toHaveLength(9);
    expect(collage.className).toContain('grid-cols-3');
    expect(screen.getByTestId('liner-mix-pmusic-logo')).toBeTruthy();
    const cardLogo = screen.getByTestId('liner-mix-logo-img-mix02') as HTMLImageElement;
    expect(cardLogo.getAttribute('src')).toBe('./mix-logos/mix02.webp');
  });
});
