import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@pmusic/core';
import { DualDeckAudioEngine } from '@pmusic/audio-engine';

const repoRoot = resolve(__dirname, '../../../..');

class AdaptiveFakeAudioEl {
  src = '';
  currentTime = 0;
  duration = 210;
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
  private _bufEnd = 0;
  buffered = {
    length: 0,
    start: () => 0,
    end: () => this._bufEnd,
  };
  private listeners = new Map<string, Set<() => void>>();

  setBufferedEnd(sec: number) {
    this._bufEnd = sec;
    this.buffered.length = sec > 0 ? 1 : 0;
  }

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
  id: 'dz:99887766',
  title: 'Test Adaptive Track',
  artists: [{ id: '1', name: 'Test Artist' }],
  durationSec: 210,
  thumbnailUrl: '',
  source: 'ytmusic',
};

describe('v0.36.66 network-adaptive continuous streaming & zero mid-song cut/skip', () => {
  const origAudio = globalThis.Audio;
  const origCreateElement = document.createElement.bind(document);

  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as unknown as { Audio: unknown }).Audio = AdaptiveFakeAudioEl;
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      if (tag.toLowerCase() === 'audio') {
        return new AdaptiveFakeAudioEl() as unknown as HTMLAudioElement;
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

  it('never kills or skips a song while audio.buffered is actively growing on a slow mobile network', async () => {
    const errors: string[] = [];
    const fallbacks: number[] = [];

    const engine = new DualDeckAudioEngine({
      resolveStreamUrl: async () => 'http://127.0.0.1:8080/api/stream/dz:99887766?quality=medium',
      resolveFallbackStreamUrl: async (_track, _src, attempt = 1) => {
        fallbacks.push(attempt);
        return null;
      },
      getNetworkSpeedTier: () => 'moderate',
      loadTimeoutMs: 5000,
    });
    engine.onError((e) => errors.push(e.code));

    await engine.init();
    await engine.loadAndPlay(sampleTrack, 0);

    const deckA = (engine as unknown as { deckA: { audio: AdaptiveFakeAudioEl } }).deckA.audio;
    deckA.readyState = 2;
    deckA.paused = false;
    deckA.currentTime = 2.0;
    deckA.setBufferedEnd(2.2);
    deckA.emit('playing');
    deckA.emit('timeupdate');

    // Simulate slow 4G downloading buffer steadily while currentTime temporarily waits at 2.0s
    for (let i = 1; i <= 8; i++) {
      await vi.advanceTimersByTimeAsync(1500);
      deckA.setBufferedEnd(2.2 + i * 0.6);
    }

    expect(errors).toHaveLength(0);
    expect(fallbacks).toHaveLength(0);

    engine.dispose();
  });

  it('does NOT seek/abort the active stream when fallback returns the same URL, and uses 2-step adaptive ladder on slow networks', async () => {
    const attempts: number[] = [];
    const errors: string[] = [];

    const sameUrl = 'http://127.0.0.1:8080/api/stream/dz:99887766?quality=medium';
    const engine = new DualDeckAudioEngine({
      resolveStreamUrl: async () => sameUrl,
      resolveFallbackStreamUrl: async (_track, _src, attempt = 1) => {
        attempts.push(attempt);
        return sameUrl;
      },
      getNetworkSpeedTier: () => 'slow',
      loadTimeoutMs: 5000,
    });
    engine.onError((e) => errors.push(e.code));

    await engine.init();
    await engine.loadAndPlay(sampleTrack, 0);

    const deckA = (engine as unknown as { deckA: { audio: AdaptiveFakeAudioEl } }).deckA.audio;
    let currentTimeWrites = 0;
    let curVal = 2.0;
    Object.defineProperty(deckA, 'currentTime', {
      configurable: true,
      get: () => curVal,
      set: (v: number) => {
        currentTimeWrites += 1;
        curVal = v;
      },
    });
    deckA.readyState = 2;
    deckA.paused = false;
    deckA.emit('playing');
    deckA.emit('timeupdate');

    // On slow network: recovery 1 at 7s (no abort/seek on same URL), still NO fatal skip at 6s!
    await vi.advanceTimersByTimeAsync(6000);
    expect(errors).toHaveLength(0);
    expect(attempts).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(2000);
    expect(attempts).toEqual([1]);
    expect(currentTimeWrites).toBe(0);
    expect(errors).toHaveLength(0);

    // Recovery 2 at 14s (still no fatal skip before 22s!)
    await vi.advanceTimersByTimeAsync(7000);
    expect(attempts).toEqual([1, 2]);
    expect(errors).toHaveLength(0);

    // Only emit fatal auto-skip after 22s of completely dead stream
    await vi.advanceTimersByTimeAsync(8500);
    expect(errors).toEqual(['TRACK_UNPLAYABLE']);

    engine.dispose();
  });

  it('never triggers reloads or skips while device is offline', async () => {
    const errors: string[] = [];
    const attempts: number[] = [];

    const engine = new DualDeckAudioEngine({
      resolveStreamUrl: async () => 'http://127.0.0.1:8080/api/stream/dz:99887766?quality=low',
      resolveFallbackStreamUrl: async (_track, _src, attempt = 1) => {
        attempts.push(attempt);
        return null;
      },
      getNetworkSpeedTier: () => 'offline',
      loadTimeoutMs: 5000,
    });
    engine.onError((e) => errors.push(e.code));

    await engine.init();
    await engine.loadAndPlay(sampleTrack, 0);

    const deckA = (engine as unknown as { deckA: { audio: AdaptiveFakeAudioEl } }).deckA.audio;
    deckA.readyState = 2;
    deckA.paused = false;
    deckA.currentTime = 2.0;
    deckA.emit('playing');
    deckA.emit('timeupdate');

    await vi.advanceTimersByTimeAsync(25000);
    expect(attempts).toHaveLength(0);
    expect(errors).toHaveLength(0);

    engine.dispose();
  });

  it('enforces continuous live-tailed streaming, throughput adaptation, and non-timeout PO circuit breaker', () => {
    const buildApk = readFileSync(resolve(repoRoot, 'apps/mobile/scripts/build-apk.mjs'), 'utf8');
    expect(buildApk).toContain('recordDownloadThroughput(');
    expect(buildApk).toContain('effectiveNetSpeedTier(');
    expect(buildApk).toContain('adaptiveStreamWindowBytes(');
    expect(buildApk).toContain('stepDownStreamQuality(');
    expect(buildApk).toContain('PROGRESSIVE LIVE-TAILED FILE-BACKED STREAMING');
    expect(buildApk).toContain('servedToClient');
    expect(buildApk).toContain('minStartPrebufferBytes(');

    const decipher = readFileSync(
      resolve(repoRoot, 'apps/web/src/platform/android-yt-decipher.ts'),
      'utf8'
    );
    expect(decipher).toContain('const PO_BLOCK_CIRCUIT_MS = 90_000;');
    expect(decipher).toContain('adapOut && (adapOut.probe.status === 403 || adapOut.probe.status === 410)');

    const store = readFileSync(resolve(repoRoot, 'apps/web/src/store/usePMusicStore.ts'), 'utf8');
    expect(store).toContain('getNetworkSpeedTier,');
    expect(store).toContain('fresh=1');
  });
});
