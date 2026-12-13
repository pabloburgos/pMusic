// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import { App } from '../App.tsx';
import { ConnectMarkIcon } from '../components/ConnectLogo.tsx';
import { AnimatedDownloadIcon } from '../components/AnimatedDownloadIcon.tsx';
import {
  AnimatedSlidersIcon,
  PMusicSettingsIcon,
} from '../components/PMusicUtilityIcons.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';

const readRepoFile = (rel: string) =>
  readFileSync(resolve(__dirname, '../../../..', rel), 'utf8');

function makeTrack(id: string, title = 'FANTASMA | AVC'): Track {
  return {
    id,
    title,
    artists: [{ id: `art_${id}`, name: 'Tainy' }],
    album: { id: `alb_${id}`, name: 'DATA' },
    durationSec: 210,
    thumbnailUrl: 'https://cdn.example.com/art.jpg',
    source: 'ytmusic',
  };
}

describe('v0.36.46 mobile Split-Island expanding Spotlight search, sleeker Connect mark, custom rounded Settings & gliding EQ faders, and bare green check download', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders sleeker medium-weight ConnectMarkIcon with 360 spin-flip animation', () => {
    const { rerender } = render(<ConnectMarkIcon animate={false} />);
    const icon = screen.getByTestId('connect-mark-icon');
    expect(icon.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(icon.querySelectorAll('path[stroke-width="2.15"]').length).toBe(4);
    expect(icon.querySelector('circle[fill="currentColor"]')).toBeTruthy();
    expect(icon.getAttribute('class') ?? '').not.toContain('pm-connect-spin-flip');

    rerender(<ConnectMarkIcon animate={true} />);
    expect(screen.getByTestId('connect-mark-icon').getAttribute('class') ?? '').toContain(
      'pm-connect-spin-flip'
    );
  });

  it('renders custom rounded PMusicSettingsIcon and mechanical gliding AnimatedSlidersIcon', () => {
    const { rerender } = render(
      <>
        <PMusicSettingsIcon animate={false} />
        <AnimatedSlidersIcon animate={false} />
      </>
    );

    const gear = screen.getByTestId('pmusic-settings-icon');
    const sliders = screen.getByTestId('animated-sliders-icon');
    expect(gear.getAttribute('class') ?? '').not.toContain('pm-gear-turn-pop');
    expect(sliders.querySelector('.pm-fader-knob-1')).toBeNull();

    rerender(
      <>
        <PMusicSettingsIcon animate={true} />
        <AnimatedSlidersIcon animate={true} />
      </>
    );
    expect(screen.getByTestId('pmusic-settings-icon').getAttribute('class') ?? '').toContain(
      'pm-gear-turn-pop'
    );
    const activeSliders = screen.getByTestId('animated-sliders-icon');
    expect(activeSliders.querySelector('.pm-fader-knob-1')).toBeTruthy();
    expect(activeSliders.querySelector('.pm-fader-knob-2')).toBeTruthy();
    expect(activeSliders.querySelector('.pm-fader-knob-3')).toBeTruthy();
  });

  it('keeps classic bare emerald checkmark for downloaded tracks with smooth completion animation', () => {
    const { container, rerender } = render(<AnimatedDownloadIcon status="downloading" size="sm" />);
    expect(container.querySelector('[data-download-state="downloading"]')).toBeTruthy();

    rerender(<AnimatedDownloadIcon status="downloaded" size="sm" />);
    const doneEl = container.querySelector('[data-download-state="downloaded"]');
    expect(doneEl).toBeTruthy();
    expect(doneEl?.getAttribute('class') ?? '').toContain('text-emerald-500');
    expect(doneEl?.getAttribute('class') ?? '').not.toContain('bg-emerald-500');
    expect(doneEl?.getAttribute('class') ?? '').toContain('pm-dl-complete-pop');
    expect(container.querySelector('.pm-dl-check-draw')).toBeTruthy();
    expect(container.querySelector('.pm-dl-halo-burst')).toBeTruthy();
  });

  it('renders mobile Split-Island navbar with rectangular mini-player and expanding Spotlight search orb', () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, writable: true, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 844, writable: true, configurable: true });

    const tr = makeTrack('tr-mob-1');
    act(() => {
      usePMusicStore.setState({
        currentTrack: tr,
        queue: [tr],
        queueIndex: 0,
        activeTab: 'Inicio',
        themeId: 'obsidian' as any,
        nowPlayingOpen: false,
      });
    });

    render(<App />);

    // Rectangular thematic mini-player stays rounded-[14px], NOT pill rounded-full
    const miniPlayer = screen.getByTestId('mobile-mini-player');
    expect(miniPlayer.className).toContain('rounded-[14px]');
    expect(miniPlayer.className).not.toContain('rounded-full');

    // Split Island mobile navbar
    const nav = screen.getByTestId('mobile-tab-bar');
    expect(nav.getAttribute('data-mobile-nav-style')).toBe('split-island');
    expect(nav.getAttribute('data-search-expanded')).toBe('false');

    const leftPill = screen.getByTestId('mobile-split-nav-pill');
    expect(leftPill.className).not.toContain('opacity-0');

    // Tap detached right Search orb -> expands Spotlight bar & hides other nav tabs
    const searchOrb = screen.getByTestId('mobile-split-search-orb');
    fireEvent.click(searchOrb);

    expect(nav.getAttribute('data-search-expanded')).toBe('true');
    expect(leftPill.className).toContain('opacity-0');
    expect(screen.getByTestId('mobile-spotlight-input')).toBeTruthy();
    expect(screen.getByTestId('mobile-spotlight-sheet')).toBeTruthy();

    // Closing collapses cleanly back to Split Island
    fireEvent.click(screen.getByTestId('mobile-spotlight-close-btn'));
    expect(nav.getAttribute('data-search-expanded')).toBe('false');
    expect(screen.queryByTestId('mobile-spotlight-sheet')).toBeNull();

    // Ensure App.tsx wired AnimatedSlidersIcon & PMusicSettingsIcon without old wobbles
    const appSrc = readRepoFile('apps/web/src/App.tsx');
    expect(appSrc).toContain('<AnimatedSlidersIcon');
    expect(appSrc).toContain('<PMusicSettingsIcon');
    expect(appSrc).not.toContain('pm-eq-sliders-pop');
  });
});
