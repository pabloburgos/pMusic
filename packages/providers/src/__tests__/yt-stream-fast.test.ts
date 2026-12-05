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
});
