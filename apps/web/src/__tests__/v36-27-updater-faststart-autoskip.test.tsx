// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Track } from '@pmusic/core';
import { AudioQualityBadge } from '../components/AudioQualityBadge.tsx';
import { SettingsModal } from '../components/SettingsModal.tsx';
import {
  APP_VERSION,
  checkForAvailableUpdate,
  compareSemver,
} from '../utils/app-updater.ts';
import { DualDeckAudioEngine } from '@pmusic/audio-engine';
import { usePMusicStore } from '../store/usePMusicStore.ts';

function makeTrack(id: string, title: string, artist: string): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${id}`, name: artist }],
    album: { id: `alb-${id}`, name: 'Album Test' },
    durationSec: 190,
    thumbnailUrl: `https://cdn-images.dzcdn.net/images/cover/${id.padEnd(32, 'a')}/250x250-000000-80-0-0.jpg`,
    thumbnailHighUrl: `https://cdn-images.dzcdn.net/images/cover/${id.padEnd(32, 'a')}/1000x1000-000000-80-0-0.jpg`,
    source: 'ytmusic',
  };
}

describe('v0.36.27: Auto-synced Updater Version, Fast-Start Progressive Quality & Unplayable Track Auto-Skip', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    usePMusicStore.setState({
      settingsOpen: false,
      settingsInitialCategory: null,
      streamQuality: 'high',
      fastStartMode: false,
      currentAudioQuality: null,
      isOfflineNetwork: false,
      queue: [],
      queueIndex: 0,
      recommendedQueue: [],
      toastMessage: null,
      activeJamSession: null,
      activeJamRole: null,
      isRecapPlayback: false,
    });
  });

  it('keeps APP_VERSION auto-synced from root package.json (no infinite update loop) and hardens Android OTA cache-busting', async () => {
    const rootPkg = JSON.parse(
      readFileSync(resolve(__dirname, '../../../../package.json'), 'utf-8')
    ) as { version: string };
    const tauriConf = JSON.parse(
      readFileSync(resolve(__dirname, '../../../desktop-tauri/src-tauri/tauri.conf.json'), 'utf-8')
    ) as { version: string };
    const buildApkSrc = readFileSync(
      resolve(__dirname, '../../../mobile/scripts/build-apk.mjs'),
      'utf-8'
    );
    const updaterSrc = readFileSync(resolve(__dirname, '../utils/app-updater.ts'), 'utf-8');

    expect(APP_VERSION).toBe(rootPkg.version);
    expect(APP_VERSION).toBe(tauriConf.version);
    expect(buildApkSrc).toContain(`NATIVE_APP_VERSION = "${APP_VERSION}"`);
    expect(buildApkSrc).toContain('android:versionCode=$1142"');
    expect(compareSemver(APP_VERSION, rootPkg.version)).toBe(0);

    // Same-version remote manifest must NEVER trigger an update prompt
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            version: APP_VERSION,
            bundleUrl: 'https://raw.githubusercontent.com/pabloburgos/pMusic/main/ota/pMusic-web-bundle.zip',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );
    const found = await checkForAvailableUpdate();
    expect(found).toBeNull();

    // Android OTA hardens cache busting + fallback recursive copy + error reporting
    expect(updaterSrc).toContain('freshBundleUrl');
    expect(updaterSrc).toContain('__pmusicUpdateError');
    expect(buildApkSrc).toContain('copyDirRecursive');
    expect(buildApkSrc).toContain('__pmusicUpdateError');
  });

  it('exposes Modo rápido toggle in SettingsModal and persists state to store & localStorage', () => {
    usePMusicStore.setState({
      settingsOpen: true,
      settingsInitialCategory: 'audio',
      fastStartMode: false,
    });

    render(<SettingsModal />);
    const toggle = screen.getByTestId('settings-fast-start-toggle');
    expect(toggle.getAttribute('aria-checked')).toBe('false');

    fireEvent.click(toggle);
    expect(usePMusicStore.getState().fastStartMode).toBe(true);
    expect(localStorage.getItem('pmusic_fast_start_mode_v1')).toBe('true');
  });

  it('displays live quality tier in AudioQualityBadge (ECO -> MEDIA -> ALTA -> HiFi -> MAX) independently of requested target', () => {
    usePMusicStore.setState({ streamQuality: 'lossless', themeId: 'obsidian' });

    const { rerender } = render(
      <AudioQualityBadge
        quality={{
          tier: 'low',
          codec: 'Opus',
          bitrateKbps: 64,
          sampleRateHz: 48_000,
          source: 'stream',
          isOffline: false,
        }}
      />
    );
    expect(screen.getByTestId('audio-quality-badge').textContent).toContain('ECO');

    rerender(
      <AudioQualityBadge
        quality={{
          tier: 'medium',
          codec: 'AAC',
          bitrateKbps: 128,
          sampleRateHz: 44_100,
          source: 'stream',
          isOffline: false,
        }}
      />
    );
    expect(screen.getByTestId('audio-quality-badge').textContent).toContain('MEDIA');

    rerender(
      <AudioQualityBadge
        quality={{
          tier: 'high',
          codec: 'Opus',
          bitrateKbps: 160,
          sampleRateHz: 48_000,
          source: 'stream',
          isOffline: false,
        }}
      />
    );
    expect(screen.getByTestId('audio-quality-badge').textContent).toContain('ALTA');

    rerender(
      <AudioQualityBadge
        quality={{
          tier: 'lossless',
          codec: 'FLAC',
          bitrateKbps: 980,
          sampleRateHz: 44_100,
          bitDepth: 16,
          source: 'gdrive_flac',
          isOffline: false,
        }}
      />
    );
    expect(screen.getByTestId('audio-quality-badge').textContent).toContain('HiFi');

    rerender(
      <AudioQualityBadge
        quality={{
          tier: 'hires',
          codec: 'FLAC',
          bitrateKbps: 2800,
          sampleRateHz: 96_000,
          bitDepth: 24,
          source: 'gdrive_flac',
          isOffline: false,
        }}
      />
    );
    expect(screen.getByTestId('audio-quality-badge').textContent).toContain('MAX');
  });

  it('wires fastStart progressive upgrade & seamless DualDeck reloadCurrentTrackSeamless(explicitUrl) + auto-skip on unplayable error', () => {
    const storeSrc = readFileSync(resolve(__dirname, '../store/usePMusicStore.ts'), 'utf-8');
    const engineSrc = readFileSync(
      resolve(__dirname, '../../../../packages/audio-engine/src/dual-deck-engine.ts'),
      'utf-8'
    );

    expect(engineSrc).toContain('explicitStreamUrl?: string');
    expect(engineSrc).toContain('const streamUrl = explicitStreamUrl || (await this.resolveStreamUrlFn(track));');
    expect(storeSrc).toContain('fastUpgradeEpoch');
    expect(storeSrc).toContain('runProgressiveQualityUpgrade');
    expect(storeSrc).toContain('skipQualityStateUpdate');
    expect(storeSrc).toContain('Saltando «${failedTrack.title}» — no disponible');
    expect(storeSrc).toContain('consecutivePlaybackErrors < 5');
  });

  it('automatically skips to the next queued track when audioEngine fires TRACK_UNPLAYABLE', async () => {
    vi.useFakeTimers();
    try {
      const t1 = makeTrack('t-err-1', 'Rotísima', 'Artista A');
      const t2 = makeTrack('t-err-2', 'Siguiente Buena', 'Artista B');

      let capturedEngine: DualDeckAudioEngine | null = null;
      vi.spyOn(DualDeckAudioEngine.prototype, 'loadAndPlay').mockImplementationOnce(async function (
        this: DualDeckAudioEngine
      ) {
        capturedEngine = this;
      });

      await usePMusicStore.getState().playTrack(t1, [t1, t2]);
      expect(capturedEngine).toBeTruthy();

      const nextSpy = vi.spyOn(usePMusicStore.getState(), 'nextTrack').mockResolvedValue();
      const listeners = (
        capturedEngine as unknown as {
          errorListeners: Set<(err: { code: string; message: string }) => void>;
        }
      ).errorListeners;
      expect(listeners.size).toBeGreaterThan(0);

      for (const listener of listeners) {
        listener({ code: 'TRACK_UNPLAYABLE', message: 'No disponible' });
      }

      expect(usePMusicStore.getState().toastMessage).toContain('Saltando «Rotísima»');
      vi.advanceTimersByTime(200);
      expect(nextSpy).toHaveBeenCalledWith(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
