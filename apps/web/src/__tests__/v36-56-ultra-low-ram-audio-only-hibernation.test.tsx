// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { DualDeckAudioEngine } from '@pmusic/audio-engine';

const readRepoFile = (rel: string) =>
  readFileSync(resolve(__dirname, '../../../..', rel), 'utf8');

describe('v0.36.56 ultra-low RAM (<300MB active watchdog) & minimized audio-only hibernation', () => {
  it('releases paused inactive deck media buffer via releaseInactiveDeckMemory() while preserving imminent crossfade preload <= 22s', () => {
    const engine = new DualDeckAudioEngine();
    const internal = engine as unknown as {
      activeDeck: 'A' | 'B';
      deckA: {
        audio: {
          paused: boolean;
          src: string;
          currentTime: number;
          duration: number;
          pause: () => void;
          removeAttribute: (name: string) => void;
          load: () => void;
        };
        track: { id: string } | null;
      };
      deckB: {
        audio: {
          paused: boolean;
          src: string;
          currentTime: number;
          duration: number;
          pause: () => void;
          removeAttribute: (name: string) => void;
          load: () => void;
        };
        track: { id: string } | null;
      };
      isPlaying: boolean;
      isTransitioning: boolean;
      durationSec: number;
      positionSec: number;
      preloadedSrcByDeck: Record<string, { trackId: string; src: string }>;
    };

    const removeAttrA = vi.fn(() => {
      internal.deckA.audio.src = '';
    });
    const loadA = vi.fn();
    const removeAttrB = vi.fn(() => {
      internal.deckB.audio.src = '';
    });
    const loadB = vi.fn();

    internal.activeDeck = 'A';
    internal.isPlaying = true;
    internal.isTransitioning = false;
    internal.durationSec = 210;
    internal.positionSec = 195;
    internal.deckA = {
      track: { id: 'tA' },
      audio: {
        paused: false,
        src: 'https://cdn.example.com/a.flac',
        currentTime: 195,
        duration: 210,
        pause: vi.fn(),
        removeAttribute: removeAttrA,
        load: loadA,
      },
    };
    internal.deckB = {
      track: { id: 'tB' },
      audio: {
        paused: true,
        src: 'https://cdn.example.com/b.flac',
        currentTime: 0,
        duration: 200,
        pause: vi.fn(),
        removeAttribute: removeAttrB,
        load: loadB,
      },
    };
    internal.preloadedSrcByDeck = {
      B: { trackId: 'tB', src: 'https://cdn.example.com/b.flac' },
    };

    // Within 22s of ending -> must keep preloaded inactive deck B intact for crossfade
    engine.releaseInactiveDeckMemory();
    expect(removeAttrB).not.toHaveBeenCalled();
    expect(internal.deckB.audio.src).toBe('https://cdn.example.com/b.flac');

    // Early in the track (15s of 210s) -> must release paused inactive deck B without touching deck A
    internal.deckA.audio.currentTime = 15;
    internal.positionSec = 15;
    engine.releaseInactiveDeckMemory();
    expect(removeAttrB).toHaveBeenCalledWith('src');
    expect(loadB).toHaveBeenCalledTimes(1);
    expect(internal.deckB.track).toBeNull();
    expect(internal.preloadedSrcByDeck['B']).toBeUndefined();
    expect(removeAttrA).not.toHaveBeenCalled();
    expect(internal.deckA.audio.src).toBe('https://cdn.example.com/a.flac');
  });

  it('caps sidecar head-chunk LRU to 4 entries and exposes /api/internal/trim-memory', () => {
    const apiSrc = readRepoFile('packages/providers/src/api-handler.ts');
    expect(apiSrc).toContain('const DRIVE_HEAD_CACHE_MAX_ENTRIES = 4;');
    expect(apiSrc).toContain('const DRIVE_REDIRECT_CACHE_MAX_ENTRIES = 24;');
    expect(apiSrc).toContain("pathname === '/api/internal/trim-memory'");
  });

  it('unmounts inactive tabs and provides audio-only UI hibernation & deep background cache flush', () => {
    const appSrc = readRepoFile('apps/web/src/App.tsx');
    expect(appSrc).not.toContain('visitedTabs.Buscar');
    expect(appSrc).toContain('data-testid="pm-audio-only-hibernated"');

    const storeSrc = readRepoFile('apps/web/src/store/usePMusicStore.ts');
    expect(storeSrc).toContain('performSoftMemoryTrim(');
    expect(storeSrc).toContain('performDeepBackgroundMemoryFlush(');
    expect(storeSrc).toContain("window.addEventListener('pmusic:soft-memory-trim'");
    expect(storeSrc).toContain("window.addEventListener('pmusic:background-gc-tick'");

    const coversSrc = readRepoFile('apps/web/src/utils/offline-covers.ts');
    expect(coversSrc).toContain('const MAX_MEMORY_COVER_BLOBS = 20;');

    const colorSrc = readRepoFile('apps/web/src/utils/cover-color.ts');
    expect(colorSrc).toContain('const MAX_SHARED_CORS_COVER_CACHE = 4;');
    expect(colorSrc).toContain('export function clearSharedCorsCoverCache()');
  });

  it('enforces <300MB active watchdog, WebView2 SetIsVisible(false), and CPU-safe minimized trimming in Rust', () => {
    const tauriConf = readRepoFile('apps/desktop-tauri/src-tauri/tauri.conf.json');
    expect(tauriConf).toContain('SpareRendererForSitePerProcess');
    expect(tauriConf).toContain('--max-old-space-size=224');
    expect(tauriConf).toContain('--disk-cache-size=26214400');
    expect(tauriConf).not.toContain('--disable-gpu-shader-disk-cache');
    expect(tauriConf).not.toContain('--force-gpu-mem-available-mb=64');

    const cargoToml = readRepoFile('apps/desktop-tauri/src-tauri/Cargo.toml');
    expect(cargoToml).toContain('"Win32_System_ProcessStatus"');

    const libRs = readRepoFile('apps/desktop-tauri/src-tauri/src/lib.rs');
    expect(libRs).toContain('SetIsVisible');
    expect(libRs).toContain('K32EmptyWorkingSet');
    expect(libRs).toContain('K32GetProcessMemoryInfo');
    expect(libRs).toContain('PROCESS_MEMORY_COUNTERS_EX');
    expect(libRs).toContain('PrivateUsage');
    expect(libRs).toContain('ACTIVE_FOCUSED_THRESHOLD_BYTES: u64 = 275 * 1024 * 1024');
    expect(libRs).toContain('TRIM_COOLDOWN');
    expect(libRs).toContain('spawn_active_memory_watchdog');
    expect(libRs).toContain('pmusic:background-gc-tick');
  });
});
