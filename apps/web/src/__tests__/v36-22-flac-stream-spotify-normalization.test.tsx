// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  DualDeckAudioEngine,
  PcmTrackAnalyzer,
  computeKWeightedIntegratedLufs,
} from '@pmusic/audio-engine';
import { extractYoutubeIntegratedLufs } from '@pmusic/providers';
import type { Track } from '@pmusic/core';
import { AudioQualityBadge } from '../components/AudioQualityBadge.tsx';
import { SettingsModal } from '../components/SettingsModal.tsx';
import { resolveTrackStreamUrl, usePMusicStore } from '../store/usePMusicStore.ts';

function makeTrack(id: string, title: string, artist: string): Track {
  return {
    id,
    title,
    artists: [{ id: `ar-${id}`, name: artist }],
    album: { id: `alb-${id}`, name: 'FILIPENSES' },
    durationSec: 190,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/77777777777777777777777777777777/250x250-000000-80-0-0.jpg',
    thumbnailHighUrl: 'https://cdn-images.dzcdn.net/images/cover/77777777777777777777777777777777/1000x1000-000000-80-0-0.jpg',
    source: 'ytmusic',
  };
}

describe('v0.36.22: FLAC Streaming Setting & Spotify-Grade BS.1770 Anti-Pumping Normalization', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('pmusic.trackLoudnessDb.v2');
    }
    usePMusicStore.setState({
      settingsOpen: false,
      settingsInitialCategory: 'cuenta',
      streamQuality: 'high',
      gdriveFlacEnabled: false,
      gdriveIndex: [],
    });
  });

  it('exposes explicit FLAC streaming option in SettingsModal & AudioQualityBadge and activates Drive FLAC routing', async () => {
    const tr = makeTrack('tr-flac-pref', 'RUN AWAY', 'La Pantera');
    usePMusicStore.setState({
      settingsOpen: true,
      settingsInitialCategory: 'audio',
      streamQuality: 'high',
      gdriveFlacEnabled: false,
      gdriveIndex: [
        {
          fileId: 'drive-file-001',
          fileName: 'La Pantera - RUN AWAY.flac',
          artist: 'La Pantera',
          title: 'RUN AWAY',
          normalizedTitle: 'run away',
          normalizedArtist: 'la pantera',
          normalizedKey: 'la pantera::run away',
          sizeBytes: 34_000_000,
          audioMeta: {
            codec: 'FLAC',
            sampleRateHz: 48000,
            channels: 2,
            bitDepth: 24,
            totalSamples: 48000 * 190,
            durationSec: 190,
            bitrateKbps: 1850,
            tier: 'hires',
          },
        },
      ],
    });

    render(<SettingsModal />);

    const flacBtn = screen.getByTestId('settings-stream-quality-lossless');
    expect(flacBtn.textContent).toBe('Máxima');
    fireEvent.click(flacBtn);

    expect(usePMusicStore.getState().streamQuality).toBe('lossless');
    expect(usePMusicStore.getState().gdriveFlacEnabled).toBe(true);
    expect(screen.getByTestId('settings-lossless-quality-status').textContent).toContain(
      'FLAC prioritario'
    );

    // Even if gdriveFlacEnabled flag were false, explicit streamQuality === 'lossless' prioritizes Drive FLAC
    usePMusicStore.setState({ gdriveFlacEnabled: false, streamQuality: 'lossless' });
    const resolvedLossless = await resolveTrackStreamUrl(tr);
    expect(resolvedLossless).toContain('/api/drive-stream/drive-file-001');

    // Explicit 'high' uses Opus 160k stream directly rather than forcing Drive FLAC
    usePMusicStore.setState({ gdriveFlacEnabled: true, streamQuality: 'high' });
    const resolvedHigh = await resolveTrackStreamUrl(tr);
    expect(resolvedHigh).toContain('/api/stream/tr-flac-pref?quality=high');

    cleanup();
    render(<AudioQualityBadge quality={null} />);
    fireEvent.click(screen.getByTestId('audio-quality-badge'));
    const popover = screen.getByTestId('audio-quality-tooltip');
    expect(popover.textContent).toContain('Máxima (FLAC)');
    fireEvent.click(popover.querySelector('button')!);
    expect(usePMusicStore.getState().streamQuality).toBe('lossless');
  });

  it('extracts YouTube audioConfig.loudnessDb accurately and measures ITU-R BS.1770 K-weighted LUFS', async () => {
    expect(extractYoutubeIntegratedLufs(6.2)).toBeCloseTo(-7.8, 2);
    expect(extractYoutubeIntegratedLufs(-6.0)).toBeCloseTo(-20.0, 2);
    expect(extractYoutubeIntegratedLufs(0)).toBeCloseTo(-14.0, 2);
    expect(extractYoutubeIntegratedLufs(undefined)).toBeUndefined();
    expect(extractYoutubeIntegratedLufs(99)).toBeUndefined();

    const fs = 16000;
    const n = fs * 3;
    const loud = new Float32Array(n);
    const quiet = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const s = Math.sin((2 * Math.PI * 1000 * i) / fs);
      loud[i] = s * 0.5;
      quiet[i] = s * 0.125; // -12.04 dB quieter
    }
    const loudLufs = computeKWeightedIntegratedLufs(loud, fs);
    const quietLufs = computeKWeightedIntegratedLufs(quiet, fs);
    expect(loudLufs - quietLufs).toBeCloseTo(12.0, 0);

    const analyzer = new PcmTrackAnalyzer();
    const res = await analyzer.analyzeFloatPcm('k-loud', loud, fs, 3);
    expect(res.loudnessDb).toBeCloseTo(loudLufs, 1);
  });

  it('matches hot and soft tracks to identical LUFS without mid-track upward intro pumping or heuristic -2.0 penalty', async () => {
    const engine = new DualDeckAudioEngine({
      resolveStreamUrl: async (track) =>
        track.id === 'tr-drive'
          ? `/api/drive-stream/file-xyz`
          : `/api/stream/${track.id}?quality=high`,
    });

    const trHot = makeTrack('tr-hot', 'Hot Master', 'Artist');
    const trSoft = makeTrack('tr-soft', 'Soft Master', 'Artist');
    const trDrive = makeTrack('tr-drive', 'Drive FLAC', 'Artist');

    // Hot track (-7 LUFS -> -7 dB) vs Soft track (-20 LUFS -> +6 dB) -> identical -14 LUFS output
    await engine.loadAndPlay(trHot, 0);
    engine.setNormalization(true, -14, undefined, { isFlac: false });
    engine.setTrackMeasuredLoudness(trHot.id, -7.0, { isFlac: false });
    expect((engine as unknown as { currentAppliedTrimDb: number }).currentAppliedTrimDb).toBeCloseTo(
      -7.0,
      1
    );

    await engine.loadAndPlay(trSoft, 0);
    engine.setNormalization(true, -14, undefined, { isFlac: false });
    engine.setTrackMeasuredLoudness(trSoft.id, -20.0, { isFlac: false });
    expect((engine as unknown as { currentAppliedTrimDb: number }).currentAppliedTrimDb).toBeCloseTo(
      6.0,
      1
    );

    // FLAC & YouTube with the same song loudness converge to identical trim
    await engine.loadAndPlay(trDrive, 0);
    engine.setNormalization(true, -14, undefined, { isFlac: true });
    engine.setTrackMeasuredLoudness(trDrive.id, -7.0, { isFlac: true });
    expect((engine as unknown as { currentAppliedTrimDb: number }).currentAppliedTrimDb).toBeCloseTo(
      -7.0,
      1
    );

    // Anti-pumping check: simulate 25 ticks of a very quiet intro (-24 dBFS) with a mock preMasterAnalyserNode
    const trPump = makeTrack('tr-pump', 'Quiet Intro Then Drop', 'Artist');
    await engine.loadAndPlay(trPump, 0);
    engine.setNormalization(true, -14, undefined, { isFlac: false });
    const startTrimDb = (engine as unknown as { currentAppliedTrimDb: number }).currentAppliedTrimDb;
    expect(startTrimDb).toBeCloseTo(-4.5, 1);

    const quietIntroBuf = new Float32Array(256).fill(0.03); // ~ -30 dB
    (engine as unknown as { isPlaying: boolean }).isPlaying = true;
    (engine as unknown as { preMasterAnalyserNode: unknown }).preMasterAnalyserNode = {
      fftSize: 256,
      getFloatTimeDomainData: (arr: Float32Array) => arr.set(quietIntroBuf),
    };
    const tick = () => (engine as unknown as { tickLoudnessLeveler: () => void }).tickLoudnessLeveler();
    for (let i = 0; i < 25; i++) tick();

    const afterIntroTrimDb = (engine as unknown as { currentAppliedTrimDb: number }).currentAppliedTrimDb;
    // Gain MUST NEVER surge upward during a soft intro!
    expect(afterIntroTrimDb).toBeLessThanOrEqual(startTrimDb);
    await engine.dispose();
  });
});
