import { describe, expect, it } from 'vitest';
import type { SearchResultBundle, Track } from '@pmusic/core';
import { AudioStreamResolver, DeezerCatalog, scoreTrackForQuery } from '@pmusic/providers';
import { RecommendationEngine } from '@pmusic/recommendations';

describe('v0.36.63 popularity-first search ranking & fast HTML playback resolver', () => {
  it('ranks Melendi Un violinista en tu tejado above covers without leading article and alt versions', () => {
    const melendi: Track = {
      id: 'dz:3339455',
      title: 'Un violinista en tu tejado',
      artists: [{ id: '1', name: 'Melendi' }],
      album: { id: 'a1', name: 'Aún Más Curiosa La Cara De Tu Padre' },
      durationSec: 222,
      thumbnailUrl: '',
      source: 'ytmusic',
      popularity: 519178,
    };
    const rafaYChinin: Track = {
      id: 'dz:3056374011',
      title: 'Violinista en tu tejado (En Concierto)',
      artists: [{ id: '2', name: 'Rafa y Chinin' }],
      album: { id: 'a2', name: 'Tu jardín con enanitos' },
      durationSec: 280,
      thumbnailUrl: '',
      source: 'ytmusic',
      popularity: 15740,
    };
    const sonParana: Track = {
      id: 'dz:3338477571',
      title: 'Violinista en Tu Tejado',
      artists: [{ id: '3', name: 'Son Paraná' }],
      album: { id: 'a3', name: 'Violinista en Tu Tejado' },
      durationSec: 199,
      thumbnailUrl: '',
      source: 'ytmusic',
      popularity: 18020,
    };
    const cumbia: Track = {
      id: 'dz:999',
      title: 'Un Violinista En Tu Tejado (Versión Cumbia)',
      artists: [{ id: '4', name: 'Badlissi' }],
      album: { id: 'a4', name: 'Cumbia' },
      durationSec: 194,
      thumbnailUrl: '',
      source: 'ytmusic',
      popularity: 5000,
    };

    expect(scoreTrackForQuery(melendi, 'violinista en tu tejado')).toBeGreaterThan(
      scoreTrackForQuery(rafaYChinin, 'violinista en tu tejado')
    );
    expect(scoreTrackForQuery(melendi, 'violinista en tu tejado')).toBeGreaterThan(
      scoreTrackForQuery(cumbia, 'violinista en tu tejado')
    );

    const eng = new RecommendationEngine();
    const bundle: SearchResultBundle = {
      query: 'violinista en tu tejado',
      songs: [rafaYChinin, sonParana, cumbia, melendi],
      videos: [],
      artists: [],
      albums: [],
      playlists: [],
    };
    const rr = eng.rerankSearchBundle('violinista en tu tejado', bundle);
    expect(rr.songs[0]?.id).toBe(melendi.id);
    expect(rr.topResult?.kind).toBe('song');
    if (rr.topResult?.kind === 'song') {
      expect(rr.topResult.item.id).toBe(melendi.id);
    }
  });

  it('prevents cover bands matching title tokens from outranking The Weeknd on blinding lights', () => {
    const weeknd: Track = {
      id: 'dz:wknd',
      title: 'Blinding Lights',
      artists: [{ id: 'w1', name: 'The Weeknd' }],
      album: { id: 'aw1', name: 'After Hours' },
      durationSec: 200,
      thumbnailUrl: '',
      source: 'ytmusic',
      popularity: 984833,
    };
    const northernLights: Track = {
      id: 'dz:nlq',
      title: 'Blinding Lights',
      artists: [{ id: 'n1', name: 'The Northern Lights Quintet' }],
      album: { id: 'an1', name: 'Songs Vol. 2' },
      durationSec: 205,
      thumbnailUrl: '',
      source: 'ytmusic',
      popularity: 426918,
    };

    expect(scoreTrackForQuery(weeknd, 'blinding lights')).toBe(
      scoreTrackForQuery(northernLights, 'blinding lights')
    );

    const eng = new RecommendationEngine();
    const rr = eng.rerankSearchBundle('blinding lights', {
      query: 'blinding lights',
      songs: [northernLights, weeknd],
      videos: [],
      artists: [],
      albums: [],
      playlists: [],
    });
    expect(rr.songs[0]?.id).toBe(weeknd.id);
  });

  it('suppresses SEO-stuffed Spanish cover compilation albums below original artists', async () => {
    const fito: Track = {
      id: 'dz:3864858',
      title: 'Soldadito marinero',
      artists: [{ id: 'f1', name: 'Fito y Fitipaldis' }],
      album: { id: 'af1', name: 'Lo mas lejos a tu lado' },
      durationSec: 254,
      thumbnailUrl: '',
      source: 'ytmusic',
      popularity: 454947,
    };
    const granDenise: Track = {
      id: 'dz:2211288607',
      title: 'Soldadito Marinero',
      artists: [{ id: 'g1', name: 'Gran Denise' }],
      album: {
        id: 'ag1',
        name: 'Pop Rock Español de los 80 90 y 2000: La Mejor Música en Español, Éxitos y Baladas Románticas',
      },
      durationSec: 236,
      thumbnailUrl: '',
      source: 'ytmusic',
      popularity: 50053,
    };

    const eng = new RecommendationEngine();
    // Simulate Spanish-dominant taste profile that previously let SEO cover albums win
    await eng.recordSignal(fito, 'complete_listen', { actualPlayedSec: 254, nowMs: Date.now() });
    const rr = eng.rerankSearchBundle('soldadito marinero', {
      query: 'soldadito marinero',
      songs: [granDenise, fito],
      videos: [],
      artists: [],
      albums: [],
      playlists: [],
    });
    expect(rr.songs[0]?.id).toBe(fito.id);
  });

  it('parses duration text and extracts videoRenderers cleanly from YouTube HTML search', async () => {
    const resolver = new AudioStreamResolver(new DeezerCatalog());
    const parseDur = (AudioStreamResolver as unknown as {
      parseDurationTextSec: (raw?: string) => number;
    }).parseDurationTextSec;
    expect(parseDur('3:46')).toBe(226);
    expect(parseDur('1:02:05')).toBe(3725);
    expect(parseDur(undefined)).toBe(0);

    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      const payload = JSON.stringify({
        contents: {
          twoColumnSearchResultsRenderer: {
            primaryContents: {
              sectionListRenderer: {
                contents: [
                  {
                    itemSectionRenderer: {
                      contents: [
                        {
                          videoRenderer: {
                            videoId: 'tMqSXFomkBk',
                            title: { runs: [{ text: 'Melendi - Un Violinista en Tu Tejado (Audio)' }] },
                            ownerText: { runs: [{ text: 'Melendi' }] },
                            lengthText: { simpleText: '3:46' },
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
          },
        },
      });
      const html = `<html><script>var ytInitialData = ${payload};</script></html>`;
      return new Response(html, { status: 200, headers: { 'content-type': 'text/html' } });
    }) as typeof fetch;

    try {
      const list = await (
        resolver as unknown as {
          searchYoutubeHtml: (
            q: string,
            t?: number
          ) => Promise<Array<{ id: string; title: string; author: string; durationSec: number }>>;
        }
      ).searchYoutubeHtml('Melendi Un violinista en tu tejado audio', 1500);
      expect(list).toHaveLength(1);
      expect(list[0]).toEqual({
        id: 'tMqSXFomkBk',
        title: 'Melendi - Un Violinista en Tu Tejado (Audio)',
        author: 'Melendi',
        durationSec: 226,
      });
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
