import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@pmusic/core';
import { DeezerCatalog, SwrLruCache } from '../deezer-catalog.ts';
import { YouTubeMusicProvider } from '../ytmusic.ts';
import { createPMusicApiHandler } from '../api-handler.ts';
import { AudioStreamResolver } from '../yt-stream.ts';
import { buildInstantLocalSearchBundle } from '../../../../apps/web/src/utils/instant-search.ts';

function createMockRes() {
  const headers: Record<string, string> = {};
  let resolveEnd!: () => void;
  const ended = new Promise<void>((r) => {
    resolveEnd = r;
  });
  let bodyBuf = Buffer.alloc(0);
  const res = {
    statusCode: 200,
    writableEnded: false,
    setHeader(name: string, val: string | number) {
      headers[name.toLowerCase()] = String(val);
    },
    getHeader(name: string) {
      return headers[name.toLowerCase()];
    },
    write(chunk: Buffer | string) {
      const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bodyBuf = Buffer.concat([bodyBuf, b]);
      return true;
    },
    end(chunk?: Buffer | string) {
      if (chunk) {
        const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bodyBuf = Buffer.concat([bodyBuf, b]);
      }
      res.writableEnded = true;
      resolveEnd();
    },
    once() {
      return res;
    },
    removeListener() {
      return res;
    },
  };
  return {
    res: res as any,
    headers,
    ended,
    getBuffer: () => bodyBuf,
    getJson: () => JSON.parse(bodyBuf.toString('utf8')),
  };
}

function makeTrack(idx: number, title: string, artist: string): Track {
  return {
    id: `dz:${100000 + idx}`,
    title,
    artists: [{ id: `ar_${idx}`, name: artist }],
    album: { id: `al_${idx}`, name: `Album ${idx}` },
    durationSec: 195,
    thumbnailUrl: 'https://example.com/cover.jpg',
    source: 'ytmusic',
  };
}

describe('Search & Catalog Speed Optimizations', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('caps slow upstream calls tightly so DeezerCatalog.search completes well under 5s when secondary endpoints stall', async () => {
    const wave1StartTimes: Record<string, number> = {};

    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = String(input);
      const now = performance.now();

      if (u.includes('/search/playlist') || u.includes('/search/album')) {
        wave1StartTimes.slow = now;
        // Simulate a 5-second stalled upstream that respects AbortSignal
        await new Promise<void>((resolve) => {
          const t = setTimeout(resolve, 5000);
          init?.signal?.addEventListener(
            'abort',
            () => {
              clearTimeout(t);
              resolve();
            },
            { once: true }
          );
        });
        return new Response(JSON.stringify({ data: [] }), { status: 504 });
      }

      if (u.includes('/search/track?')) {
        wave1StartTimes.structured = now;
        return new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      if (u.includes('/search/artist?')) {
        wave1StartTimes.artist = now;
        return new Response(
          JSON.stringify({
            data: [{ id: 100, name: 'Quevedo', nb_fan: 900_000, picture_big: 'https://e/q.jpg' }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      if (u.includes('api.deezer.com/search?')) {
        wave1StartTimes.songs = now;
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 555,
                title: 'Columbia',
                title_short: 'Columbia',
                duration: 186,
                artist: { id: 100, name: 'Quevedo' },
                contributors: [{ id: 100, name: 'Quevedo' }],
                album: { id: 200, title: 'Columbia', cover_medium: 'https://e/c.jpg' },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as typeof fetch;

    const catalog = new DeezerCatalog(mockFetch);
    const t0 = performance.now();
    const res = await catalog.search('Quevedo Columbia', 'all');
    const elapsedMs = performance.now() - t0;

    expect(res.songs[0]?.title).toBe('Columbia');
    expect(res.artists[0]?.name).toBe('Quevedo');
    // Must never stall 5s waiting on slow playlist/album upstreams
    expect(elapsedMs).toBeLessThan(1500);
    // Structured multi-token query must fire in parallel during Wave 1 (not in a sequential Wave 2)
    expect(Math.abs((wave1StartTimes.structured ?? 0) - (wave1StartTimes.songs ?? 0))).toBeLessThan(50);
  });

  it('SwrLruCache serves fresh hits immediately, serves stale values while revalidating in background, and evicts LRU', async () => {
    let fakeNow = 1_000_000;
    const dateSpy = vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);

    const cache = new SwrLruCache<string>({
      maxEntries: 2,
      freshTtlMs: 1000,
      staleTtlMs: 5000,
    });

    let loadCount = 0;
    const v1 = await cache.getOrLoad('a', async () => {
      loadCount++;
      return `val-${loadCount}`;
    });
    expect(v1).toBe('val-1');
    expect(loadCount).toBe(1);

    // Fresh hit (<1000ms) does not reload
    fakeNow += 500;
    const v2 = await cache.getOrLoad('a', async () => {
      loadCount++;
      return `val-${loadCount}`;
    });
    expect(v2).toBe('val-1');
    expect(loadCount).toBe(1);

    // Stale hit (1000ms..5000ms) returns stale immediately and triggers background refresh
    fakeNow += 1500;
    let resolveBg!: (s: string) => void;
    const bgPromise = new Promise<string>((r) => {
      resolveBg = r;
    });
    const v3 = await cache.getOrLoad('a', async () => {
      loadCount++;
      return bgPromise;
    });
    expect(v3).toBe('val-1');
    expect(loadCount).toBe(2);

    resolveBg('val-2');
    await Promise.resolve();
    await Promise.resolve();

    const v4 = await cache.getOrLoad('a', async () => {
      loadCount++;
      return 'val-3';
    });
    expect(v4).toBe('val-2');
    expect(loadCount).toBe(2);

    // LRU eviction with maxEntries=2: touching 'a' then adding 'b' and 'c' evicts 'b'? No, 'a' then 'b' then touch 'a' then 'c' evicts 'b'
    await cache.getOrLoad('b', async () => 'b-1');
    await cache.getOrLoad('a', async () => 'should-hit-a');
    await cache.getOrLoad('c', async () => 'c-1');
    expect(cache.size).toBe(2);
    expect(cache.peek('b')).toBeNull();
    expect(cache.peek('a')?.value).toBe('val-2');
    expect(cache.peek('c')?.value).toBe('c-1');

    dateSpy.mockRestore();
  });

  it('serves /api/search, /api/suggestions, /api/home, /api/explore, /api/artist, /api/album from SWR cache with Cache-Control headers', async () => {
    const searchSpy = vi.fn(async (q: string) => ({
      query: q,
      songs: [makeTrack(1, 'DIABLA', 'Pablete')],
      videos: [],
      artists: [],
      albums: [],
      playlists: [],
    }));
    const sugSpy = vi.fn(async () => ['Pablete', 'DIABLA']);
    const homeSpy = vi.fn(async () => ({ moods: ['Para ti'], shelves: [{ title: 'Top', items: [] }] }));
    const exploreSpy = vi.fn(async () => ({ moods: ['Tendencias'], shelves: [{ title: 'Explorar', items: [] }] }));
    const artistSpy = vi.fn(async (id: string) => ({
      artist: { id, name: 'Pablete', thumbnailUrl: '' },
      description: '',
      topSongs: [],
      albums: [],
      singles: [],
      relatedArtists: [],
    }));
    const albumSpy = vi.fn(async (id: string) => ({
      album: { id, title: 'DIABLA', artists: [{ name: 'Pablete' }], thumbnailUrl: '' },
      tracks: [],
    }));

    const handler = createPMusicApiHandler({
      musicProvider: {
        search: searchSpy,
        getSearchSuggestions: sugSpy,
        getHomeFeed: homeSpy,
        getExploreFeed: exploreSpy,
        getArtist: artistSpy,
        getAlbum: albumSpy,
        getPlaylist: vi.fn(),
        getRelated: vi.fn(),
        getUpNext: vi.fn(),
        getPlainLyricsFallback: vi.fn(),
        resolveAudioStream: vi.fn(),
      } as any,
    });

    const hit = async (url: string) => {
      const mock = createMockRes();
      await handler({ url, method: 'GET', headers: {} } as any, mock.res);
      await mock.ended;
      return mock;
    };

    const rSearch1 = await hit('/api/search?q=pablete&filter=all');
    const rSearch2 = await hit('/api/search?q=pablete&filter=all');
    expect(rSearch1.res.statusCode).toBe(200);
    expect(rSearch1.headers['cache-control']).toContain('stale-while-revalidate');
    expect(rSearch2.getJson().songs[0].title).toBe('DIABLA');
    expect(searchSpy).toHaveBeenCalledTimes(1);

    const rSug1 = await hit('/api/suggestions?q=pab');
    await hit('/api/suggestions?q=pab');
    expect(rSug1.headers['cache-control']).toContain('stale-while-revalidate');
    expect(sugSpy).toHaveBeenCalledTimes(1);

    const rHome1 = await hit('/api/home');
    await hit('/api/home');
    expect(rHome1.headers['cache-control']).toContain('stale-while-revalidate');
    expect(homeSpy).toHaveBeenCalledTimes(1);

    const rExp1 = await hit('/api/explore');
    await hit('/api/explore');
    expect(rExp1.headers['cache-control']).toContain('stale-while-revalidate');
    expect(exploreSpy).toHaveBeenCalledTimes(1);

    const rArt1 = await hit('/api/artist/501');
    await hit('/api/artist/501');
    expect(rArt1.headers['cache-control']).toContain('stale-while-revalidate');
    expect(artistSpy).toHaveBeenCalledTimes(1);

    const rAlb1 = await hit('/api/album/9901');
    await hit('/api/album/9901');
    expect(rAlb1.headers['cache-control']).toContain('stale-while-revalidate');
    expect(albumSpy).toHaveBeenCalledTimes(1);
  });

  it('calls streamResolver.warmUp at init and returns 204 immediately on GET /api/stream/prefetch/:id', async () => {
    const warmUpSpy = vi.fn();
    (AudioStreamResolver.prototype as any).warmUp = warmUpSpy;

    const resolveSpy = vi
      .spyOn(AudioStreamResolver.prototype, 'resolve')
      .mockImplementation(async () => {
        await new Promise((r) => setTimeout(r, 2000));
        return null;
      });

    try {
      const handler = createPMusicApiHandler({
        musicProvider: new YouTubeMusicProvider({ enableLiveNetwork: false }),
      });

      expect(warmUpSpy).toHaveBeenCalledTimes(1);

      const mock = createMockRes();
      const t0 = performance.now();
      await handler(
        {
          url: '/api/stream/prefetch/dz:998877?title=Mi+Luz&artist=Quevedo&duration=210&quality=high',
          method: 'GET',
          headers: {},
        } as any,
        mock.res
      );
      await mock.ended;
      const elapsedMs = performance.now() - t0;

      expect(mock.res.statusCode).toBe(204);
      expect(elapsedMs).toBeLessThan(80);
      expect(resolveSpy).toHaveBeenCalledWith('dz:998877', {
        title: 'Mi Luz',
        artist: 'Quevedo',
        durationSec: 210,
        quality: 'high',
      });
    } finally {
      delete (AudioStreamResolver.prototype as any).warmUp;
    }
  });

  it('completes instant-search in < 2 ms with 10k+ liked, history, and playlist tracks and ranks personalized top matches #1', () => {
    const likedTracks = Array.from({ length: 10_000 }, (_, i) => ({
      trackId: `dz:${100000 + i}`,
      track: makeTrack(i, i === 7777 ? 'Cayetano' : `Canción Genérica ${i}`, i === 7777 ? 'La Pantera' : `Artista ${i % 250}`),
    }));

    const playHistory = Array.from({ length: 10_000 }, (_, i) => {
      const tr =
        i < 15
          ? likedTracks[7777]!.track
          : makeTrack(100_000 + i, `Historial ${i}`, `Cantante ${i % 300}`);
      return {
        id: `hist_${i}`,
        trackId: tr.id,
        track: tr,
        playedSec: 180,
        completionRatio: 0.95,
        signalType: 'play' as const,
        playedAt: new Date(Date.now() - i * 1000).toISOString(),
      };
    });

    const playlists = [
      {
        tracks: Array.from({ length: 10_000 }, (_, i) =>
          makeTrack(200_000 + i, i === 5000 ? 'Cayetano Acoustic' : `Playlist Track ${i}`, `Grupo ${i % 200}`)
        ),
      },
    ];

    const ctx = {
      likedTracks,
      playHistory,
      playlists,
      recentSearchItems: [],
      recentSearches: ['Cayetano'],
      favoriteArtists: [
        { artistId: '7524936', artistName: 'La Pantera', likedAt: new Date().toISOString() },
      ],
      homeShelves: [],
      affinityProfile: [
        {
          artistKey: 'la pantera',
          artistName: 'La Pantera',
          score: 95,
          genres: ['urbano'],
          playCount: 15,
          skipCount: 0,
          updatedAt: new Date().toISOString(),
        },
      ],
    };

    // Warm pass (builds WeakMap indexes on first search)
    const warmRes = buildInstantLocalSearchBundle('cayetano', ctx);
    expect(warmRes.songs[0]?.title).toBe('Cayetano');

    // Measure hot/subsequent keystroke latency across 10k+ liked/history/playlist tracks
    const t0 = performance.now();
    const res = buildInstantLocalSearchBundle('cayetano la pantera', ctx);
    const elapsedMs = performance.now() - t0;

    expect(res.songs[0]?.title).toBe('Cayetano');
    expect(elapsedMs).toBeLessThan(2);
  });

  it('prefetches Google Drive FLAC head bytes via /api/drive-prefetch/:id and flushes immediately on /api/drive-stream/:id', async () => {
    const flacBytes = new Uint8Array([0x66, 0x4c, 0x61, 0x43, 1, 2, 3, 4, 5, 6, 7, 8]);
    let upstreamDriveGets = 0;
    const mockDriveFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('drive.usercontent.google.com') || url.includes('googleapis.com')) {
        upstreamDriveGets++;
        return new Response(flacBytes, {
          status: 206,
          headers: {
            'Content-Type': 'audio/flac',
            'Content-Range': `bytes 0-${flacBytes.byteLength - 1}/${flacBytes.byteLength}`,
            'Content-Length': String(flacBytes.byteLength),
          },
        });
      }
      return new Response('', { status: 404 });
    });

    const handler = createPMusicApiHandler({
      fetchFn: mockDriveFetch as unknown as typeof fetch,
      musicProvider: {
        search: vi.fn(),
        getSearchSuggestions: vi.fn(),
        getHomeFeed: vi.fn(),
        getArtist: vi.fn(),
        getAlbum: vi.fn(),
        getPlaylist: vi.fn(),
        getRelated: vi.fn(),
        getUpNext: vi.fn(),
        getPlainLyricsFallback: vi.fn(),
        resolveAudioStream: vi.fn(),
      } as any,
    });

    const preMock = createMockRes();
    await handler(
      { url: '/api/drive-prefetch/driveFileIdTest123456', method: 'GET', headers: {} } as any,
      preMock.res
    );
    await preMock.ended;
    expect(preMock.res.statusCode).toBe(204);

    // Wait a tick for background prefetch to populate memory head-chunk cache
    await new Promise((r) => setTimeout(r, 40));
    expect(upstreamDriveGets).toBe(1);

    const streamMock = createMockRes();
    await handler(
      {
        url: '/api/drive-stream/driveFileIdTest123456',
        method: 'GET',
        headers: { range: 'bytes=0-11' },
      } as any,
      streamMock.res
    );
    await streamMock.ended;
    expect(streamMock.res.statusCode).toBe(206);
    // Served directly from 512 KB head-chunk memory cache with ZERO extra upstream Drive GET!
    expect(upstreamDriveGets).toBe(1);
    expect(streamMock.getBuffer().subarray(0, 4).toString('utf8')).toBe('fLaC');
  });
});
