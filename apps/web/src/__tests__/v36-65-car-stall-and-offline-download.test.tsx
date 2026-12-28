import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@pmusic/core';
import { DualDeckAudioEngine } from '@pmusic/audio-engine';

const repoRoot = resolve(__dirname, '../../../..');

class FakeAudioEl {
  src = '';
  currentTime = 0;
  duration = 180;
  paused = true;
  ended = false;
  seeking = false;
  readyState = 3;
  volume = 1;
  loop = false;
  playbackRate = 1;
  preload = 'auto';
  crossOrigin: string | null = null;
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  buffered = { length: 0, start: () => 0, end: () => 0 };
  private listeners = new Map<string, Set<() => void>>();

  setAttribute() {}
  remove() {}

  addEventListener(type: string, cb: () => void) {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(cb);
  }
  removeEventListener(type: string, cb: () => void) {
    this.listeners.get(type)?.delete(cb);
  }
  removeAttribute(attr: string) {
    if (attr === 'src') this.src = '';
  }
  load() {}
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  emit(type: string) {
    this.listeners.get(type)?.forEach((cb) => cb());
  }
}

const sampleTrack: Track = {
  id: 'dz:3339455',
  title: 'Un violinista en tu tejado',
  artists: [{ id: '1', name: 'Melendi' }],
  durationSec: 180,
  thumbnailUrl: '',
  source: 'ytmusic',
};

describe('v0.36.65 Android car 2s stall recovery, background media wake & offline download resilience', () => {
  const origAudio = globalThis.Audio;
  const origCreateElement = document.createElement.bind(document);

  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as unknown as { Audio: unknown }).Audio = FakeAudioEl;
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      if (tag.toLowerCase() === 'audio') {
        return new FakeAudioEl() as unknown as HTMLAudioElement;
      }
      return origCreateElement(tag);
    }) as typeof document.createElement);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node) => node);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    (globalThis as unknown as { Audio: unknown }).Audio = origAudio;
  });

  it('recovers once at >=2.8s and emits fatal TRACK_UNPLAYABLE at >=5.5s when currentTime stays frozen even with stale readyState=3', async () => {
    const fallbackCalls: Array<{ id: string; failedSrc: string; attempt?: number }> = [];
    const errors: Array<{ code: string; cause?: unknown }> = [];

    const engine = new DualDeckAudioEngine({
      resolveStreamUrl: async () => 'http://127.0.0.1:8080/api/stream/dz:3339455?quality=high',
      resolveFallbackStreamUrl: async (track, failedSrc, attempt) => {
        fallbackCalls.push({ id: track.id, failedSrc, attempt });
        return null;
      },
      loadTimeoutMs: 5000,
    });
    engine.onError((err) => {
      errors.push({ code: err.code, cause: err.cause });
    });

    await engine.init();
    await engine.loadAndPlay(sampleTrack, 0);

    const deckA = (engine as unknown as { deckA: { audio: FakeAudioEl } }).deckA.audio;
    deckA.readyState = 3;
    deckA.paused = false;
    deckA.currentTime = 2.0;
    deckA.emit('playing');
    deckA.emit('timeupdate');

    // Freeze currentTime at 2.0s while keeping stale readyState === 3
    // (first watchdog tick at 250ms latches curSrc, so 250 + 2800 = 3050ms -> fires on 3250ms tick)
    await vi.advanceTimersByTimeAsync(3300);
    expect(fallbackCalls).toHaveLength(1);
    expect(fallbackCalls[0]?.id).toBe('dz:3339455');
    expect(errors).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(3000);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe('TRACK_UNPLAYABLE');
    expect(errors[0]?.cause).toBe('LOAD_TIMEOUT');

    engine.dispose();
  });

  it('resets mid-playback stall detector cleanly with zero error when currentTime advances after recovery', async () => {
    let recovered = false;
    const errors: string[] = [];

    const engine = new DualDeckAudioEngine({
      resolveStreamUrl: async () => 'http://127.0.0.1:8080/api/stream/dz:3339455?quality=high',
      resolveFallbackStreamUrl: async () => {
        recovered = true;
        return 'http://127.0.0.1:8080/api/stream/dz:3339455?quality=high&fresh=1';
      },
      loadTimeoutMs: 5000,
    });
    engine.onError((err) => errors.push(err.code));

    await engine.init();
    await engine.loadAndPlay(sampleTrack, 0);

    const deckA = (engine as unknown as { deckA: { audio: FakeAudioEl } }).deckA.audio;
    deckA.readyState = 3;
    deckA.paused = false;
    deckA.currentTime = 2.0;
    deckA.emit('playing');
    deckA.emit('timeupdate');

    await vi.advanceTimersByTimeAsync(3300);
    expect(recovered).toBe(true);

    // Stream resumes advancing after recovery
    deckA.currentTime = 3.5;
    deckA.emit('timeupdate');
    await vi.advanceTimersByTimeAsync(3500);
    expect(errors).toHaveLength(0);

    engine.dispose();
  });

  it('keeps Android WebView/locks awake on media actions and uses resilient download caps', () => {
    const buildApk = readFileSync(resolve(repoRoot, 'apps/mobile/scripts/build-apk.mjs'), 'utf8');
    expect(buildApk).toContain('DOWNLOAD_RESOLVE_HARD_CAP_MS = 11500L');
    expect(buildApk).toContain('FAST_HEAD_CAPTURE_BYTES = 65536');
    expect(buildApk).toContain('static boolean shouldKeepWebViewAwake()');
    expect(buildApk).toContain('extendWebViewAwakeWindow(60000L)');
    expect(buildApk).toContain('MainActivity.shouldKeepWebViewAwake()');
    expect(buildApk).toContain('webView.resumeTimers();');
    expect(buildApk).toContain('download=1');
  });
});
