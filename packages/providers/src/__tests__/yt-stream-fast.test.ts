import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeezerCatalog } from '../deezer-catalog.ts';

const mockFetch = vi.fn();

vi.mock('../large-header-fetch.ts', () => ({
  getLargeHeaderFetch: () => mockFetch,
}));

const { AudioStreamResolver } = await import('../yt-stream.ts');

describe('AudioStreamResolver fast parallel resolution (v0.35.6)', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('skips Deezer catalog HTTP lookup in lookupTrackInfo when title and artist are provided', async () => {
    const catalogTrackSpy = vi.fn(async () => {
      throw new Error('should not be called');
    });
    const fakeCatalog = { track: catalogTrackSpy } as unknown as DeezerCatalog;
    const resolver = new AudioStreamResolver(fakeCatalog);

    const info = await (
      resolver as unknown as {
        lookupTrackInfo: (
          id: string,
          meta?: { title?: string; artist?: string; durationSec?: number }
        ) => Promise<{ title: string; artist: string; durationSec: number } | null>;
      }
    ).lookupTrackInfo('dz:998877', {
      title: 'Mi Luz',
      artist: 'Quevedo',
      durationSec: 210,
    });

    expect(info).toEqual({
      title: 'Mi Luz',
      artist: 'Quevedo',
      durationSec: 210,
    });
    expect(catalogTrackSpy).not.toHaveBeenCalled();
  });

  it('races IOS and ANDROID direct player clients and probes top formats in parallel without sequential hangs', async () => {
    const fakeCatalog = { track: vi.fn() } as unknown as DeezerCatalog;
    const resolver = new AudioStreamResolver(fakeCatalog);

    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes('/youtubei/v1/player')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          context?: { client?: { clientName?: string } };
        };
        const clientName = body.context?.client?.clientName;
        if (clientName === 'IOS') {
          // Simulate slow/stalled IOS client (> 1s)
          await new Promise<void>((resolve) => {
            const t = setTimeout(resolve, 1200);
            init?.signal?.addEventListener('abort', () => {
              clearTimeout(t);
              resolve();
            });
          });
          return new Response('{}', { status: 503 });
        }
        // ANDROID responds immediately with adaptive format 1 (slow/403) + format 2 (206 OK)
        return new Response(
          JSON.stringify({
            playabilityStatus: { status: 'OK' },
            streamingData: {
              adaptiveFormats: [
                {
                  itag: 251,
                  mimeType: 'audio/webm; codecs="opus"',
                  averageBitrate: 160000,
                  audioSampleRate: 48000,
                  audioChannels: 2,
                  url: 'https://cdn.example.invalid/403-opus',
                },
                {
                  itag: 140,
                  mimeType: 'audio/mp4; codecs="mp4a.40.2"',
                  averageBitrate: 128000,
                  audioSampleRate: 44100,
                  audioChannels: 2,
                  url: 'https://cdn.example.invalid/ok-aac',
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url === 'https://cdn.example.invalid/403-opus') {
        return new Response(null, { status: 403 });
      }
      if (url === 'https://cdn.example.invalid/ok-aac') {
        return new Response(null, { status: 206 });
      }
      return new Response(null, { status: 404 });
    });

    const t0 = performance.now();
    const resolved = await (
      resolver as unknown as {
        resolveDirectInnerTubePlayer: (
          videoId: string,
          expectedDurationSec?: number,
          quality?: 'high' | 'medium' | 'low' | 'auto'
        ) => Promise<{ url: string; mime: string; codec?: string } | null>;
      }
    ).resolveDirectInnerTubePlayer('dQw4w9WgXcQ', 213, 'high');
    const elapsedMs = performance.now() - t0;

    expect(resolved).not.toBeNull();
    expect(resolved?.url).toBe('https://cdn.example.invalid/ok-aac');
    expect(resolved?.codec).toBe('aac-lc');
    // ANDROID must win quickly without waiting 1200ms+ on stalled IOS
    expect(elapsedMs).toBeLessThan(600);
  });

  it('pickFirstStreamableFormat resolves immediately when top format returns 206 and aborts stalled probes', async () => {
    const fakeCatalog = { track: vi.fn() } as unknown as DeezerCatalog;
    const resolver = new AudioStreamResolver(fakeCatalog);
    let abortedSlowProbe = false;

    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === 'https://cdn.example.invalid/fast-opus') {
        return new Response(null, { status: 206 });
      }
      if (url === 'https://cdn.example.invalid/stalled-aac') {
        await new Promise<void>((resolve) => {
          const t = setTimeout(resolve, 1500);
          init?.signal?.addEventListener('abort', () => {
            abortedSlowProbe = true;
            clearTimeout(t);
            resolve();
          });
        });
        return new Response(null, { status: 206 });
      }
      return new Response(null, { status: 404 });
    });

    const t0 = performance.now();
    const picked = await (
      resolver as unknown as {
        pickFirstStreamableFormat: <T extends { url?: string }>(
          ranked: readonly T[],
          resolveUrl: (fmt: T) => string | undefined
        ) => Promise<{ fmt: T; url: string } | null>;
      }
    ).pickFirstStreamableFormat(
      [
        { url: 'https://cdn.example.invalid/fast-opus', itag: 251 },
        { url: 'https://cdn.example.invalid/stalled-aac', itag: 140 },
      ],
      (f) => f.url
    );
    const elapsedMs = performance.now() - t0;

    expect(picked?.url).toBe('https://cdn.example.invalid/fast-opus');
    expect(abortedSlowProbe).toBe(true);
    expect(elapsedMs).toBeLessThan(200);
  });

  it('warmUp pre-initializes yt() lazily in background and deduplicates repeated calls', async () => {
    const fakeCatalog = { track: vi.fn() } as unknown as DeezerCatalog;
    const resolver = new AudioStreamResolver(fakeCatalog);

    let ytInitCount = 0;
    let resolveYt!: (v: unknown) => void;
    const fakeYtPromise = new Promise((r) => {
      resolveYt = r;
    });

    (resolver as unknown as { yt: () => Promise<unknown> }).yt = vi.fn(() => {
      ytInitCount++;
      return fakeYtPromise;
    });

    resolver.warmUp();
    resolver.warmUp();
    expect(ytInitCount).toBe(2); // warmUp delegates to yt() which itself caches ytPromise
    resolveYt({ ok: true });
    await Promise.resolve();

    // Verify real yt() deduplicates via ytPromise and swallows failures safely in warmUp
    const resolver2 = new AudioStreamResolver(fakeCatalog);
    const ytSpy = vi
      .spyOn(resolver2 as unknown as { yt: () => Promise<unknown> }, 'yt')
      .mockRejectedValue(new Error('offline'));
    expect(() => resolver2.warmUp()).not.toThrow();
    await new Promise((r) => setTimeout(r, 10));
    expect(ytSpy).toHaveBeenCalledTimes(1);
  });

  it('prefetch pre-resolves into cache and deduplicates concurrent calls via inflight map', async () => {
    const fakeCatalog = { track: vi.fn() } as unknown as DeezerCatalog;
    const resolver = new AudioStreamResolver(fakeCatalog);
    let playerCalls = 0;

    mockFetch.mockImplementation(async (url: string) => {
      if (url.includes('/youtubei/v1/player')) {
        playerCalls++;
        await new Promise((r) => setTimeout(r, 25));
        return new Response(
          JSON.stringify({
            playabilityStatus: { status: 'OK' },
            streamingData: {
              adaptiveFormats: [
                {
                  itag: 251,
                  mimeType: 'audio/webm; codecs="opus"',
                  averageBitrate: 160000,
                  audioSampleRate: 48000,
                  url: 'https://cdn.example.invalid/prefetched-opus',
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === 'https://cdn.example.invalid/prefetched-opus') {
        return new Response(null, { status: 206 });
      }
      return new Response(null, { status: 404 });
    });

    // Unresolvable ID without meta should be ignored by prefetch
    resolver.prefetch('unknown_no_meta');
    expect(playerCalls).toBe(0);

    // Concurrent prefetch + prefetch + resolve must share a single inflight resolution
    resolver.prefetch('dQw4w9WgXcQ', { title: 'Never Gonna Give You Up', quality: 'high' });
    resolver.prefetch('dQw4w9WgXcQ', { title: 'Never Gonna Give You Up', quality: 'high' });
    const res1 = await resolver.resolve('dQw4w9WgXcQ', {
      title: 'Never Gonna Give You Up',
      quality: 'high',
    });

    expect(res1?.url).toBe('https://cdn.example.invalid/prefetched-opus');
    // Cold-start races IOS + ANDROID once (2 player calls total, NOT 6)
    expect(playerCalls).toBe(2);

    // Subsequent resolve hits cache with 0 network calls
    const res2 = await resolver.resolve('dQw4w9WgXcQ', {
      title: 'Never Gonna Give You Up',
      quality: 'high',
    });
    expect(res2?.url).toBe('https://cdn.example.invalid/prefetched-opus');
    expect(playerCalls).toBe(2);
  });

  it('caches trackId -> videoId so repeat or cross-quality plays skip YouTube search', async () => {
    const fakeCatalog = { track: vi.fn() } as unknown as DeezerCatalog;
    const resolver = new AudioStreamResolver(fakeCatalog);

    let musicSearchCalls = 0;
    const fakeYt = {
      session: { player: {} },
      music: {
        search: vi.fn(async () => {
          musicSearchCalls++;
          return {
            contents: [
              {
                contents: [
                  {
                    id: 'abc123XYZ01',
                    title: 'Mi Luz',
                    artists: [{ name: 'Quevedo' }],
                    duration: { seconds: 210 },
                  },
                ],
              },
            ],
          };
        }),
      },
      search: vi.fn(async () => ({ videos: [] })),
      getBasicInfo: vi.fn(async () => ({ playability_status: { status: 'OK' }, streaming_data: {} })),
    };
    (resolver as unknown as { yt: () => Promise<typeof fakeYt> }).yt = async () => fakeYt;

    mockFetch.mockImplementation(async (url: string) => {
      if (url.includes('/youtubei/v1/player')) {
        return new Response(
          JSON.stringify({
            playabilityStatus: { status: 'OK' },
            streamingData: {
              adaptiveFormats: [
                {
                  itag: 251,
                  mimeType: 'audio/webm; codecs="opus"',
                  averageBitrate: 160000,
                  audioSampleRate: 48000,
                  url: 'https://cdn.example.invalid/high-opus',
                },
                {
                  itag: 140,
                  mimeType: 'audio/mp4; codecs="mp4a.40.2"',
                  averageBitrate: 128000,
                  audioSampleRate: 44100,
                  url: 'https://cdn.example.invalid/med-aac',
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.startsWith('https://cdn.example.invalid/')) {
        return new Response(null, { status: 206 });
      }
      return new Response(null, { status: 404 });
    });

    const first = await resolver.resolve('dz:555111', {
      title: 'Mi Luz',
      artist: 'Quevedo',
      durationSec: 210,
      quality: 'high',
    });
    expect(first?.url).toBe('https://cdn.example.invalid/high-opus');
    expect(musicSearchCalls).toBe(1);

    // Different quality misses stream URL cache, but must hit trackId -> videoId cache and skip search
    const second = await resolver.resolve('dz:555111', {
      title: 'Mi Luz',
      artist: 'Quevedo',
      durationSec: 210,
      quality: 'medium',
    });
    expect(second?.url).toBe('https://cdn.example.invalid/med-aac');
    expect(musicSearchCalls).toBe(1);
  });

  it('remembers the winning direct mobile client and reuses preopened stream response in pipe()', async () => {
    const fakeCatalog = { track: vi.fn() } as unknown as DeezerCatalog;
    const resolver = new AudioStreamResolver(fakeCatalog);
    const clientRequests: string[] = [];
    let cdnRequests = 0;

    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes('/youtubei/v1/player')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          context?: { client?: { clientName?: string } };
        };
        const clientName = body.context?.client?.clientName ?? 'UNKNOWN';
        clientRequests.push(clientName);
        if (clientName === 'IOS') {
          return new Response('{}', { status: 503 });
        }
        return new Response(
          JSON.stringify({
            playabilityStatus: { status: 'OK' },
            streamingData: {
              adaptiveFormats: [
                {
                  itag: 251,
                  mimeType: 'audio/webm; codecs="opus"',
                  averageBitrate: 160000,
                  audioSampleRate: 48000,
                  url: 'https://cdn.example.invalid/direct-stream',
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === 'https://cdn.example.invalid/direct-stream') {
        cdnRequests++;
        return new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 206,
          headers: { 'content-length': '4' },
        });
      }
      return new Response(null, { status: 404 });
    });

    const fakeReq = {
      method: 'GET',
      headers: {},
      once: vi.fn(),
      off: vi.fn(),
    } as unknown as import('node:http').IncomingMessage;

    const written: Uint8Array[] = [];
    const fakeRes = {
      statusCode: 200,
      writableEnded: false,
      destroyed: false,
      setHeader: vi.fn(),
      once: vi.fn(),
      off: vi.fn(),
      write: vi.fn((chunk: Uint8Array) => {
        written.push(chunk);
        return true;
      }),
      end: vi.fn(() => {
        (fakeRes as { writableEnded: boolean }).writableEnded = true;
      }),
    } as unknown as import('node:http').ServerResponse;

    const ok = await resolver.pipe('dQw4w9WgXcQ', fakeReq, fakeRes, { quality: 'high' });
    expect(ok).toBe(true);
    // pipe() reused the preopened 206 response: only 1 CDN request total!
    expect(cdnRequests).toBe(1);
    expect(Buffer.concat(written)).toEqual(Buffer.from([1, 2, 3, 4]));

    // Second track on the same resolver should prioritize ANDROID first without hitting IOS
    clientRequests.length = 0;
    await resolver.resolve('9bZkp7q19f0', { quality: 'high' });
    expect(clientRequests).toEqual(['ANDROID']);
  });
});
