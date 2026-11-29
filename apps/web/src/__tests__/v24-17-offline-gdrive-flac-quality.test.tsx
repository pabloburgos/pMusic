// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { IPreferencesStorageBridge, Track } from '@pmusic/core';
import { createPMusicApiHandler } from '@pmusic/providers';
import { LibraryStore, SyncEngine } from '@pmusic/sync';
import { AudioQualityBadge } from '../components/AudioQualityBadge.tsx';
import { defaultPlatformBridge } from '../platform/web-bridge.ts';
import {
  DEFAULT_GDRIVE_FLAC_FOLDER_ID,
  buildFlacEntry,
  extractGoogleDriveFolderId,
  listGoogleDriveFlacFiles,
  matchTrackToDriveFlac,
  parseFlacFilename,
  parseFlacStreamInfoHeader,
} from '../services/google-drive-flac.ts';
import { resolveTrackStreamUrl, usePMusicStore } from '../store/usePMusicStore.ts';

function makeTrack(id: string, title: string, artists: string[]): Track {
  return {
    id,
    title,
    artists: artists.map((name, idx) => ({ id: `ar_${id}_${idx}`, name })),
    durationSec: 185,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/abc123/250x250-000000-80-0-0.jpg',
    isExplicit: false,
    source: 'ytmusic',
  };
}

function makeSyntheticFlacHeader(
  sampleRateHz: number,
  channels: number,
  bitDepth: number,
  durationSec: number
): Uint8Array {
  const bytes = new Uint8Array(64);
  bytes[0] = 0x66; // f
  bytes[1] = 0x4c; // L
  bytes[2] = 0x61; // a
  bytes[3] = 0x43; // C
  bytes[4] = 0x80; // last block + STREAMINFO (type 0)
  bytes[7] = 34;

  const totalSamples = BigInt(Math.round(sampleRateHz * durationSec));
  const packed =
    (BigInt(sampleRateHz) << 44n) |
    (BigInt(channels - 1) << 41n) |
    (BigInt(bitDepth - 1) << 36n) |
    totalSamples;

  for (let i = 0; i < 8; i++) {
    bytes[18 + i] = Number((packed >> BigInt(56 - i * 8)) & 0xffn);
  }
  return bytes;
}

function createMemoryPrefs(): IPreferencesStorageBridge {
  const map = new Map<string, string>();
  return {
    async getItem(k) {
      return map.get(k) ?? null;
    },
    async setItem(k, v) {
      map.set(k, v);
    },
    async removeItem(k) {
      map.delete(k);
    },
  };
}

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
  await defaultPlatformBridge.offlineStorage.clearAll();
  act(() => {
    usePMusicStore.setState({
      isOfflineNetwork: false,
      downloadQuality: 'high',
      streamQuality: 'high',
      gdriveFlacEnabled: true,
      gdriveFolderId: DEFAULT_GDRIVE_FLAC_FOLDER_ID,
      gdriveApiKey: '',
      gdriveIndex: [],
      gdriveConnected: false,
      offlineDownloads: {},
      offlineEntries: [],
      offlineTrackQualityMap: {},
      currentAudioQuality: null,
    });
  });
});

describe('pMusic v0.24.17 Offline Persistence, Download Quality, Google Drive FLAC/Hi-Res & Quality Badge', () => {
  it('preserves logged-in session offline without dropping to Guest or wiping local library', async () => {
    const prefs = createMemoryPrefs();
    const lib = new LibraryStore(prefs);
    await lib.hydrate();
    await lib.setOwnerUserId('user-offline-123');
    const savedPl = await lib.createPlaylist({
      name: 'Offline Mix',
      source: 'local',
      tracks: [makeTrack('off-1', 'DOGGY', ['La Pantera'])],
    });

    await prefs.setItem(
      'pmusic.sync.lastAuthState.v1',
      JSON.stringify({
        userId: 'user-offline-123',
        email: 'pablo@pmusic.es',
        displayName: 'Pablo',
        avatarUrl: null,
        connected: true,
        updatedAt: Date.now(),
      })
    );

    Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });

    const engine = new SyncEngine({
      supabaseUrl: 'https://example.supabase.co',
      supabaseAnonKey: 'anon_key_test',
      preferencesStorage: prefs,
      libraryStore: lib,
    });

    const backend = (engine as any).supabaseBackend;
    let authCallback: ((event: string, sess: unknown) => void) | undefined;
    vi.spyOn(backend.client.auth, 'getSession').mockRejectedValue(
      new Error('Failed to fetch (offline)')
    );
    vi.spyOn(backend.client.auth, 'onAuthStateChange').mockImplementation((cb: any) => {
      authCallback = cb;
      return { data: { subscription: { unsubscribe: () => {} } } };
    });

    const restored = await engine.restoreSession({ deferSync: true });
    expect(restored.connected).toBe(true);
    expect(restored.userId).toBe('user-offline-123');
    expect(lib.getPlaylists().some((p) => p.id === savedPl.id)).toBe(true);

    // Simulate Supabase SDK firing SIGNED_OUT(null) while still offline -> MUST NOT wipe or logout
    const triggerAuth = authCallback as ((event: string, sess: unknown) => void) | undefined;
    triggerAuth?.('SIGNED_OUT', null);
    expect(engine.getAuthState().connected).toBe(true);
    expect(engine.getAuthState().userId).toBe('user-offline-123');
    expect(lib.getPlaylists().length).toBe(1);
  });

  it('always resolves downloaded tracks from local offline storage even when online', async () => {
    Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
    const track = makeTrack('loc-priority-1', 'TOTY', ['La Pantera']);
    const fakeBlobUrl = 'blob:http://127.0.0.1/offline-toty-flac';
    const getAudioSpy = vi
      .spyOn(defaultPlatformBridge.offlineStorage, 'getAudioUrl')
      .mockResolvedValue(fakeBlobUrl);
    const buildStreamSpy = vi.spyOn(defaultPlatformBridge, 'buildStreamUrl');

    act(() => {
      usePMusicStore.setState({
        currentTrack: track,
        offlineTrackQualityMap: {
          [track.id]: {
            tier: 'hires',
            codec: 'FLAC',
            bitDepth: 24,
            sampleRateHz: 96_000,
            bitrateKbps: 2800,
            source: 'offline_flac',
            isOffline: true,
          },
        },
      });
    });

    const resolved = await resolveTrackStreamUrl(track);
    expect(resolved).toBe(fakeBlobUrl);
    expect(getAudioSpy).toHaveBeenCalledWith(track.id);
    expect(buildStreamSpy).not.toHaveBeenCalled();
    expect(usePMusicStore.getState().currentAudioQuality?.tier).toBe('hires');
    expect(usePMusicStore.getState().currentAudioQuality?.isOffline).toBe(true);
  });

  it('respects downloadQuality selector and downloads FLAC with parsed metadata into offline cache', async () => {
    const track = makeTrack('dl-flac-1', 'Quiero más', ['La Pantera']);
    const driveEntry = {
      ...buildFlacEntry({
        id: '1abcDriveFileId123',
        name: 'La Pantera - Quiero más.flac',
        size: 31_000_000,
      }),
    };

    act(() => {
      usePMusicStore.getState().setDownloadQuality('lossless');
      usePMusicStore.setState({
        gdriveFlacEnabled: true,
        gdriveApiKey: 'AIza_test_key',
        gdriveIndex: [driveEntry],
      });
    });
    expect(usePMusicStore.getState().downloadQuality).toBe('lossless');

    // Create 40KB synthetic FLAC audio payload (above 32KB integrity threshold)
    const flacHeader = makeSyntheticFlacHeader(96_000, 2, 24, 180);
    const flacPayload = new Uint8Array(40_960);
    flacPayload.set(flacHeader, 0);

    const origFetch = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const u = String(input);
        if (u.includes('/api/drive-stream/1abcDriveFileId123')) {
          return new Response(flacPayload.buffer, {
            status: 200,
            headers: { 'content-type': 'audio/flac' },
          });
        }
        return new Response('', { status: 404 });
      })
    );

    const saveAudioSpy = vi
      .spyOn(defaultPlatformBridge.offlineStorage, 'saveAudio')
      .mockResolvedValue({ uri: 'idb://dl-flac-1', sizeBytes: flacPayload.byteLength });
    vi.spyOn(defaultPlatformBridge.offlineStorage, 'listOfflineIds').mockResolvedValue([
      { trackId: track.id, sizeBytes: flacPayload.byteLength },
    ]);

    try {
      await act(async () => {
        await usePMusicStore.getState().downloadTrackOffline(track);
      });

      expect(saveAudioSpy).toHaveBeenCalledWith(track.id, expect.any(ArrayBuffer), 'audio/flac');
      const savedQ = usePMusicStore.getState().offlineTrackQualityMap[track.id];
      expect(savedQ?.tier).toBe('hires');
      expect(savedQ?.codec).toBe('FLAC');
      expect(savedQ?.bitDepth).toBe(24);
      expect(savedQ?.sampleRateHz).toBe(96_000);
      expect(savedQ?.source).toBe('offline_flac');

      // Standard low download quality mode forwards low quality
      act(() => {
        usePMusicStore.getState().setDownloadQuality('low');
      });
      expect(usePMusicStore.getState().downloadQuality).toBe('low');
    } finally {
      vi.stubGlobal('fetch', origFetch);
    }
  });

  it('extracts Drive folder ID, parses FLAC STREAMINFO headers (Lossless vs Hi-Res), matches user tracks, and lists paginated Drive folders', async () => {
    expect(
      extractGoogleDriveFolderId(
        'https://drive.google.com/drive/u/3/folders/18FibvKrLNt74tkjmS_1gVEsQucdgsah6?usp=sharing'
      )
    ).toBe('18FibvKrLNt74tkjmS_1gVEsQucdgsah6');

    expect(parseFlacFilename('La Pantera - DOGGY.flac')).toEqual({
      artist: 'La Pantera',
      title: 'DOGGY',
    });
    expect(parseFlacFilename('Nemzzz - LAMINE YAMAL (feat. La Pantera).flac')).toEqual({
      artist: 'Nemzzz',
      title: 'LAMINE YAMAL (feat. La Pantera)',
    });

    const entries = [
      buildFlacEntry({ id: 'id_doggy', name: 'La Pantera - DOGGY.flac', size: 22_000_000 }),
      buildFlacEntry({ id: 'id_quiero', name: 'La Pantera - Quiero más.flac', size: 29_600_000 }),
      buildFlacEntry({ id: 'id_toty', name: 'La Pantera - TOTY.flac', size: 33_800_000 }),
      buildFlacEntry({
        id: 'id_yamal',
        name: 'Nemzzz - LAMINE YAMAL (feat. La Pantera).flac',
        size: 15_000_000,
      }),
    ];

    expect(matchTrackToDriveFlac(makeTrack('1', 'DOGGY', ['La Pantera', 'Quevedo']), entries)?.fileId).toBe('id_doggy');
    expect(matchTrackToDriveFlac(makeTrack('2', 'Quiero mas', ['La Pantera']), entries)?.fileId).toBe('id_quiero');
    expect(matchTrackToDriveFlac(makeTrack('3', 'TOTY (Official Audio)', ['La Pantera']), entries)?.fileId).toBe('id_toty');
    expect(matchTrackToDriveFlac(makeTrack('4', 'LAMINE YAMAL', ['Nemzzz', 'La Pantera']), entries)?.fileId).toBe('id_yamal');

    const cdMeta = parseFlacStreamInfoHeader(
      makeSyntheticFlacHeader(44_100, 2, 16, 180),
      21_000_000
    );
    expect(cdMeta).toMatchObject({
      codec: 'FLAC',
      sampleRateHz: 44_100,
      channels: 2,
      bitDepth: 16,
      durationSec: 180,
      tier: 'lossless',
    });

    const hiResMeta = parseFlacStreamInfoHeader(
      makeSyntheticFlacHeader(96_000, 2, 24, 200),
      65_000_000
    );
    expect(hiResMeta).toMatchObject({
      codec: 'FLAC',
      sampleRateHz: 96_000,
      channels: 2,
      bitDepth: 24,
      durationSec: 200,
      tier: 'hires',
    });

    const mockDriveFetch = vi.fn(async (input: RequestInfo | URL) => {
      const u = String(input);
      if (u.includes('pageToken=p2')) {
        return new Response(
          JSON.stringify({
            files: [
              { id: 'f3', name: 'La Pantera - TOTY.flac', mimeType: 'audio/flac', size: '33800000' },
            ],
          }),
          { status: 200 }
        );
      }
      if (u.includes('sub1')) {
        return new Response(
          JSON.stringify({
            files: [
              { id: 'f4', name: 'Nemzzz - LAMINE YAMAL (feat. La Pantera).flac', mimeType: 'audio/flac', size: '15000000' },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          nextPageToken: 'p2',
          files: [
            { id: 'f1', name: 'La Pantera - DOGGY.flac', mimeType: 'audio/flac', size: '22000000' },
            { id: 'sub1', name: 'Collabs', mimeType: 'application/vnd.google-apps.folder' },
            { id: 'txt1', name: 'readme.txt', mimeType: 'text/plain' },
          ],
        }),
        { status: 200 }
      );
    });

    const listed = await listGoogleDriveFlacFiles(
      DEFAULT_GDRIVE_FLAC_FOLDER_ID,
      { accessToken: 'ya29.test_drive_token' },
      mockDriveFetch as unknown as typeof fetch
    );
    expect(listed.map((f) => f.fileId)).toEqual(['f1', 'f3', 'f4']);

    await expect(
      listGoogleDriveFlacFiles(
        DEFAULT_GDRIVE_FLAC_FOLDER_ID,
        { accessToken: 'expired' },
        (async () => new Response('Unauthorized', { status: 401 })) as unknown as typeof fetch
      )
    ).rejects.toThrow('GDRIVE_AUTH_EXPIRED');
  });

  it('streams Google Drive FLAC files with Bearer auth and HTTP Range support on /api/drive-stream/:fileId', async () => {
    const headerBytes = makeSyntheticFlacHeader(96_000, 2, 24, 210);
    let capturedAuth = '';
    let capturedRange = '';
    const handler = createPMusicApiHandler({
      fetchFn: (async (_input: RequestInfo | URL, init?: RequestInit) => {
        const hdrs = (init?.headers ?? {}) as Record<string, string>;
        capturedAuth = hdrs.Authorization ?? '';
        capturedRange = hdrs.Range ?? '';
        return new Response(headerBytes.buffer as ArrayBuffer, {
          status: 206,
          headers: {
            'content-type': 'audio/flac',
            'content-range': 'bytes 0-63/65000000',
            'content-length': '64',
          },
        });
      }) as unknown as typeof fetch,
    });

    const resHeaders: Record<string, string> = {};
    const chunks: Uint8Array[] = [];
    const mockRes = {
      statusCode: 200,
      setHeader(k: string, v: string | number) {
        resHeaders[k.toLowerCase()] = String(v);
      },
      write(chunk: Uint8Array) {
        chunks.push(chunk);
        return true;
      },
      end(chunk?: unknown) {
        if (chunk instanceof Uint8Array) chunks.push(chunk);
      },
    } as any;

    const handled = await handler(
      {
        method: 'GET',
        url: '/api/drive-stream/18FibvKrLNt74tkjmS_valid?accessToken=tok_secret_123',
        headers: { host: '127.0.0.1', range: 'bytes=0-63' },
      } as any,
      mockRes
    );

    expect(handled).toBe(true);
    expect(capturedAuth).toBe('Bearer tok_secret_123');
    expect(capturedRange).toBe('bytes=0-63');
    expect(mockRes.statusCode).toBe(206);
    expect(resHeaders['content-type']).toBe('audio/flac');
    expect(resHeaders['accept-ranges']).toBe('bytes');
    expect(Buffer.concat(chunks).byteLength).toBe(64);
  });

  it('renders AudioQualityBadge cleanly with hover tooltip for Hi-Res, Lossless, and Standard audio', () => {
    const { rerender } = render(
      <AudioQualityBadge
        quality={{
          tier: 'hires',
          codec: 'FLAC',
          bitDepth: 24,
          sampleRateHz: 96_000,
          bitrateKbps: 2650,
          source: 'gdrive_flac',
          fileName: 'La Pantera - TOTY.flac',
          isOffline: false,
        }}
      />
    );

    const badge = screen.getByTestId('audio-quality-badge');
    expect(badge.textContent).toContain('HI-RES FLAC');
    fireEvent.mouseEnter(badge.parentElement!);

    const tooltip = screen.getByTestId('audio-quality-tooltip');
    expect(tooltip.textContent).toContain('FLAC Hi-Res');
    expect(tooltip.textContent).toContain('24-bit · 96 kHz');
    expect(tooltip.textContent).toContain('Google Drive FLAC');

    rerender(
      <AudioQualityBadge
        quality={{
          tier: 'lossless',
          codec: 'FLAC',
          bitDepth: 16,
          sampleRateHz: 44_100,
          bitrateKbps: 920,
          source: 'offline_flac',
          isOffline: true,
        }}
      />
    );
    expect(screen.getByTestId('audio-quality-badge').textContent).toContain('FLAC');
    expect(screen.getByTestId('audio-quality-tooltip').textContent).toContain('FLAC Lossless');
    expect(screen.getByTestId('audio-quality-tooltip').textContent).toContain('16-bit · 44.1 kHz');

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
    expect(screen.getByTestId('audio-quality-tooltip').textContent).toContain('Audio estándar');
    expect(screen.getByTestId('audio-quality-tooltip').textContent).toContain('Opus');
  });
});
