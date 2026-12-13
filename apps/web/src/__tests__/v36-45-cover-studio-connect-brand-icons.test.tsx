// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ConnectMarkIcon, ConnectWordmark } from '../components/ConnectLogo.tsx';
import { AnimatedDownloadIcon } from '../components/AnimatedDownloadIcon.tsx';
import { AudioQualityBadge } from '../components/AudioQualityBadge.tsx';
import { PlaylistAppearanceModal } from '../components/PlaylistAppearanceModal.tsx';
import { ReleaseNotificationsModal } from '../components/ReleaseNotificationsModal.tsx';
import { DevicesConnectSheet } from '../components/Overlays.tsx';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { buildDesignedPlaylistCoverDataUrl } from '../utils/playlist-cover-designer.ts';

const readRepoFile = (rel: string) =>
  readFileSync(resolve(__dirname, '../../../..', rel), 'utf8');

describe('v0.36.45 Connect vector branding, PC Cover Studio, desktop notifications dropdown & unified chunky animated icons', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders transparent vector Connect wordmark and rotating symbol mark', () => {
    const { rerender } = render(
      <>
        <ConnectWordmark />
        <ConnectMarkIcon animate={false} />
      </>
    );

    const wordmark = screen.getByTestId('connect-wordmark-logo');
    const mark = screen.getByTestId('connect-mark-icon');

    expect(wordmark.tagName.toLowerCase()).toBe('svg');
    expect(wordmark.querySelector('path')?.getAttribute('fill')).toBe('currentColor');
    expect(wordmark.querySelector('path')?.getAttribute('fill-rule')).toBe('evenodd');
    expect(mark.getAttribute('class') ?? '').not.toContain('pm-connect-spin-flip');

    rerender(
      <>
        <ConnectWordmark />
        <ConnectMarkIcon animate={true} />
      </>
    );
    expect(screen.getByTestId('connect-mark-icon').getAttribute('class') ?? '').toContain(
      'pm-connect-spin-flip'
    );
  });

  it('brands DevicesConnectSheet with ConnectWordmark without Demo local or legacy Wifi icon', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true, configurable: true });
    act(() => {
      usePMusicStore.setState({
        devicesSheetOpen: true,
        authState: { connected: false, email: '', userId: null } as any,
      });
    });

    render(<DevicesConnectSheet />);
    const sheet = screen.getByTestId('devices-sheet');
    expect(sheet.querySelector('[data-testid="connect-wordmark-logo"]')).toBeTruthy();
    expect(sheet.textContent).not.toContain('Demo local');
    expect(sheet.textContent).not.toContain('pMusic Connect');

    const overlaysSrc = readRepoFile('apps/web/src/components/Overlays.tsx');
    const connectIdx = overlaysSrc.indexOf('DevicesConnectSheetInner');
    const connectEnd = overlaysSrc.indexOf('export const JamInviteModal', connectIdx);
    const connectSlice = overlaysSrc.slice(connectIdx, connectEnd);
    expect(connectSlice).not.toContain('<Wifi');
    expect(connectSlice).not.toContain('Demo local');
  });

  it('renders PC-optimized borderless Editorial Cover Studio without tags or corner icons', async () => {
    const updatePlaylistAppearanceSpy = vi.fn().mockResolvedValue(undefined);
    act(() => {
      usePMusicStore.setState({
        playlists: [
          {
            id: 'pl-studio-1',
            name: 'Noche Studio',
            tracks: [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          } as any,
        ],
        sharedPlaylists: [],
        playlistAppearances: {},
        playlistAppearanceModal: { kind: 'local', playlistId: 'pl-studio-1' },
        updatePlaylistAppearance: updatePlaylistAppearanceSpy as any,
        showToast: vi.fn() as any,
      });
    });

    render(<PlaylistAppearanceModal />);
    const modal = screen.getByTestId('playlist-appearance-modal');
    expect(modal.className).toContain('max-w-[980px]');
    expect(modal.textContent).not.toContain('Etiqueta rápida');
    expect(modal.textContent).not.toContain('Icono de esquina');

    expect(screen.getByTestId('cover-preset-daily-mix-9')).toBeTruthy();
    fireEvent.click(screen.getByTestId('cover-preset-daily-mix-9'));

    fireEvent.click(screen.getByTestId('designer-mode-pro-btn'));
    expect(screen.getByText('Portadas de la playlist')).toBeTruthy();

    fireEvent.click(screen.getByTestId('save-designed-cover-btn'));
    await waitFor(() => {
      expect(updatePlaylistAppearanceSpy).toHaveBeenCalledWith(
        'local',
        'pl-studio-1',
        expect.objectContaining({
          collageUrls: [],
          coverUrl: expect.stringContaining('data:image/svg+xml;charset=utf-8,'),
        })
      );
    });

    const sampleSvg = decodeURIComponent(
      buildDesignedPlaylistCoverDataUrl({
        title: 'Test Editorial',
        templateId: 'daily-mix-9',
        filterId: 'duotone-cobalt',
        bgId: 'duotone-cobalt',
        fontId: 'bubble3d',
      })
    );
    expect(sampleSvg).toContain('>Test<');
    expect(sampleSvg).toContain('>Editorial<');
  });

  it('renders AudioQualityBadge with visible bars only (sr-only tag) and animates on click', async () => {
    render(
      <AudioQualityBadge
        quality={{
          tier: 'lossless',
          codec: 'FLAC',
          bitrateKbps: 1411,
          sampleRateHz: 44_100,
          bitDepth: 16,
          source: 'stream',
          isOffline: false,
        }}
      />
    );

    const badge = screen.getByTestId('audio-quality-badge');
    const srTag = badge.querySelector('span.sr-only');
    expect(srTag?.textContent).toBe('HiFi');
    expect(badge.querySelectorAll('.pm-qbar-1, .pm-qbar-2, .pm-qbar-3').length).toBe(3);

    fireEvent.click(badge);
    await waitFor(() => {
      const bars = badge.querySelector('.pm-quality-bars-pop');
      expect(bars).toBeTruthy();
    });
  });

  it('transitions AnimatedDownloadIcon from idle -> downloading -> emerald green circle with completion animation', () => {
    const { container, rerender } = render(<AnimatedDownloadIcon status="idle" size="lg" />);
    expect(container.querySelector('[data-download-state="idle"]')).toBeTruthy();

    rerender(<AnimatedDownloadIcon status="downloading" size="lg" />);
    expect(container.querySelector('[data-download-state="downloading"]')).toBeTruthy();

    rerender(<AnimatedDownloadIcon status="downloaded" size="lg" />);
    const doneEl = container.querySelector('[data-download-state="downloaded"]');
    expect(doneEl).toBeTruthy();
    expect(doneEl?.getAttribute('class') ?? '').toContain('text-emerald-400');
    expect(doneEl?.getAttribute('class') ?? '').not.toContain('bg-emerald-500');
    expect(doneEl?.getAttribute('class') ?? '').toContain('pm-dl-complete-pop');
    expect(container.querySelector('.pm-dl-check-draw')).toBeTruthy();
    expect(container.querySelector('.pm-dl-halo-burst')).toBeTruthy();
  });

  it('renders ReleaseNotificationsModal as a borderless desktop anchored dropdown popover', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1440, writable: true, configurable: true });
    act(() => {
      usePMusicStore.setState({
        notificationsPanelOpen: true,
        releaseNotifications: [],
        globalActiveJams: [],
        themeId: 'oled-black' as any,
      });
    });

    render(<ReleaseNotificationsModal />);
    const dropdown = screen.getByTestId('release-notifications-modal');
    expect(dropdown.getAttribute('data-layout')).toBe('dropdown');
    expect(dropdown.className).not.toContain('border-white');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(usePMusicStore.getState().notificationsPanelOpen).toBe(false);
  });
});
