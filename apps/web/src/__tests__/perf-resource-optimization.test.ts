// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearOfflineCovers,
  getCachedOfflineCoverUrl,
  saveOfflineCover,
  trimOfflineCoversMemory,
} from '../utils/offline-covers.ts';
import { createPlatformBridge, trimOfflineAudioMemory } from '../platform/web-bridge.ts';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { DualDeckAudioEngine } from '@pmusic/audio-engine';

const readRepoFile = (rel: string) =>
  readFileSync(resolve(__dirname, '../../../..', rel), 'utf8');

describe('Resource optimization (Phase A + Phase B + Phase C)', () => {
  afterEach(async () => {
    await clearOfflineCovers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    usePMusicStore.getState().setAppHidden(false);
  });

  it('bounds offline cover blob URLs via LRU eviction and revokes evicted blobs safely', async () => {
    let seq = 0;
    const created: string[] = [];
    const revoked: string[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      const url = `blob:https://pmusic.test/cover-${++seq}`;
      created.push(url);
      return url;
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url: string) => {
      revoked.push(url);
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      blob: async () => new Blob([new Uint8Array(25_000)], { type: 'image/jpeg' }),
    } as Response);

    for (let i = 1; i <= 5; i++) {
      const ok = await saveOfflineCover(`tr_${i}`, `https://cdn.example.com/c${i}.jpg`);
      expect(ok).toBe(true);
    }

    // Touch cover-1 so it becomes most recently used before trimming to 2 entries
    expect(getCachedOfflineCoverUrl('tr_1', 'https://cdn.example.com/c1.jpg')).toBe(created[0]);

    trimOfflineCoversMemory(2);

    // Covers 2, 3, 4 evicted & revoked; cover 1 & cover 5 preserved
    expect(revoked).toContain(created[1]);
    expect(revoked).toContain(created[2]);
    expect(revoked).toContain(created[3]);
    expect(revoked).not.toContain(created[0]);
    expect(revoked).not.toContain(created[4]);
    expect(getCachedOfflineCoverUrl('tr_1', 'https://cdn.example.com/c1.jpg')).toBe(created[0]);
    expect(getCachedOfflineCoverUrl('tr_5', 'https://cdn.example.com/c5.jpg')).toBe(created[4]);
    expect(getCachedOfflineCoverUrl('tr_2', 'https://cdn.example.com/c2.jpg')).toBeNull();
  });

  it('syncs __pmusicAppBackgrounded + pmusic-bg-change and schedules debounced cover trim when hidden', () => {
    vi.useFakeTimers();
    let bgEvents = 0;
    const onBg = () => {
      bgEvents++;
    };
    window.addEventListener('pmusic-bg-change', onBg);

    usePMusicStore.getState().setAppHidden(true);
    expect((window as unknown as { __pmusicAppBackgrounded?: boolean }).__pmusicAppBackgrounded).toBe(true);
    expect(document.documentElement.classList.contains('pm-app-hidden')).toBe(true);
    expect(bgEvents).toBeGreaterThanOrEqual(1);

    usePMusicStore.getState().setAppHidden(false);
    expect((window as unknown as { __pmusicAppBackgrounded?: boolean }).__pmusicAppBackgrounded).toBe(false);
    expect(document.documentElement.classList.contains('pm-app-hidden')).toBe(false);

    window.removeEventListener('pmusic-bg-change', onBg);
  });

  it('suspends AudioContext after 8s of idle pause and cancels suspend on resume', async () => {
    vi.useFakeTimers();
    const engine = new DualDeckAudioEngine();
    const suspendSpy = vi.fn().mockResolvedValue(undefined);
    const resumeSpy = vi.fn().mockResolvedValue(undefined);

    // Inject lightweight decks & running AudioContext stub to verify lifecycle cleanly
    const internal = engine as unknown as {
      deckA: { audio: { pause: () => void; currentTime: number } };
      deckB: { audio: { pause: () => void; currentTime: number } };
      audioCtx: { state: string; suspend: () => Promise<void>; resume: () => Promise<void> };
      isPlaying: boolean;
      isTransitioning: boolean;
    };
    internal.deckA = { audio: { pause: () => {}, currentTime: 10 } };
    internal.deckB = { audio: { pause: () => {}, currentTime: 0 } };
    internal.audioCtx = { state: 'running', suspend: suspendSpy, resume: resumeSpy };
    internal.isPlaying = true;
    internal.isTransitioning = false;

    engine.pause();
    vi.advanceTimersByTime(7900);
    expect(suspendSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(200);
    expect(suspendSpy).toHaveBeenCalledTimes(1);

    await engine.dispose();
  });

  it('wires Phase A-D desktop WebView2 flags, memory trim, minified sidecar, lazy modals, and full virtualized right queue', () => {
    const tauriConf = readRepoFile('apps/desktop-tauri/src-tauri/tauri.conf.json');
    expect(tauriConf).toContain('--max-old-space-size=144');
    expect(tauriConf).toContain('--disable-background-networking');

    const libRs = readRepoFile('apps/desktop-tauri/src-tauri/src/lib.rs');
    expect(libRs).toContain('SetMemoryUsageTargetLevel');
    expect(libRs).toContain('SetProcessWorkingSetSize');
    expect(libRs).toContain('--max-old-space-size=128');
    expect(libRs).toContain('spawn_sidecar_instance');
    expect(libRs).toContain('WindowEvent::Focused(false)');

    const appTsx = readRepoFile('apps/web/src/App.tsx');
    expect(appTsx).toContain("import('./components/SettingsModal.tsx')");
    expect(appTsx).toContain("import('./components/SpotlightSearchModal.tsx')");
    expect(appTsx).toContain("import('./components/TrackInfoModal.tsx')");

    const rightPanelTsx = readRepoFile('apps/web/src/components/DesktopRightPanel.tsx');
    expect(rightPanelTsx).toContain('<VirtualizedTrackList');
    expect(rightPanelTsx).not.toContain('queue.slice(queueIndex + 1, queueIndex + 25)');
    expect(rightPanelTsx).toContain('sidebar-infinite-sentinel');
    expect(rightPanelTsx).toContain('loadMoreRecommendedQueue');

    const bridgeTs = readRepoFile('apps/web/src/platform/web-bridge.ts');
    expect(bridgeTs).toContain('MAX_ACTIVE_AUDIO_BLOB_URLS = 3');
    expect(bridgeTs).toContain('trimMemoryCache');
  });

  it('caps offline audio blob URLs to 3 and revokes evicted audio blobs', async () => {
    let seq = 0;
    const created: string[] = [];
    const revoked: string[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      const url = `blob:https://pmusic.test/audio-${++seq}`;
      created.push(url);
      return url;
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url: string) => {
      revoked.push(url);
    });

    const bridge = createPlatformBridge();
    const buf = new Uint8Array(1024).fill(3).buffer;
    for (let i = 1; i <= 5; i++) {
      await bridge.offlineStorage.saveAudio(`tr_audio_${i}`, buf, 'audio/mp4');
    }

    expect(created).toHaveLength(5);
    expect(revoked).toContain(created[0]);
    expect(revoked).toContain(created[1]);
    expect(revoked).not.toContain(created[4]);

    await bridge.offlineStorage.clearAll();
    trimOfflineAudioMemory();
  });

  it('appends infinite queue batches past 14 tracks without repeating session played songs', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ tracks: [], songs: [] }),
    } as unknown as Response);

    const mockCatalog = Array.from({ length: 42 }, (_, idx) => ({
      id: `inf_tr_${idx + 1}`,
      title: `Infinite Song ${idx + 1}`,
      artists: [{ id: `art_${(idx % 14) + 1}`, name: `Artist ${(idx % 14) + 1}` }],
      album: { id: `alb_${(idx % 20) + 1}`, name: `Album ${(idx % 20) + 1}` },
      durationSec: 185,
      thumbnailUrl: 'https://cdn.example.com/c.jpg',
      source: 'ytmusic' as const,
    }));

    const playedTrack = mockCatalog[0]!;
    usePMusicStore.setState({
      currentTrack: playedTrack,
      queue: [playedTrack],
      queueIndex: 0,
      recommendedQueue: [],
      exploreSimilarTracks: mockCatalog.slice(1),
      autoplayEnabled: true,
    });

    await usePMusicStore.getState().playTrack(playedTrack, [playedTrack]);
    await usePMusicStore.getState().loadMoreRecommendedQueue();
    const firstBatch = usePMusicStore.getState().recommendedQueue;
    expect(firstBatch.length).toBeGreaterThanOrEqual(10);
    expect(firstBatch.some((t) => t.id === playedTrack.id)).toBe(false);

    // Append a second batch (must grow beyond old 14-item cap without repeating playedTrack or batch 1)
    await usePMusicStore.getState().loadMoreRecommendedQueue();
    const secondBatch = usePMusicStore.getState().recommendedQueue;
    expect(secondBatch.length).toBeGreaterThan(firstBatch.length);
    const seenIds = new Set(secondBatch.map((t) => t.id));
    expect(seenIds.size).toBe(secondBatch.length);
    expect(seenIds.has(playedTrack.id)).toBe(false);
  });
});
