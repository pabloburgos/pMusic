// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ArtistDetail, SearchResultBundle, Track } from '@pmusic/core';
import {
  DeezerCatalog,
  HttpProxyMusicProvider,
  getFallbackArtistDetail,
  isStrictArtistMatch,
  parseNaturalMusicQuery,
  scoreTrackForQuery,
} from '@pmusic/providers';
import { buildInstantLocalSearchBundle } from '../utils/instant-search.ts';
import { usePMusicStore } from '../store/usePMusicStore.ts';

function makeTrack(
  id: string,
  title: string,
  artistName: string,
  opts?: { artistId?: string; albumName?: string; albumId?: string }
): Track {
  return {
    id,
    title,
    artists: [
      opts?.artistId
        ? { id: opts.artistId, name: artistName }
        : { name: artistName },
    ],
    album: opts?.albumName
      ? { id: opts.albumId ?? `alb_${id}`, name: opts.albumName }
      : undefined,
    durationSec: 210,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/abc/250x250-000000-80-0-0.jpg',
    thumbnailHighUrl: 'https://cdn-images.dzcdn.net/images/cover/abc/500x500-000000-80-0-0.jpg',
    source: 'ytmusic',
  };
}

describe('v0.36.62 Spotify-grade artist profiles, anti-pollution, zero Cruzzi fallback & quick search', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('parses natural Spanish prepositional queries ("zapatillas del canto del loco")', () => {
    const parsed = parseNaturalMusicQuery('zapatillas del canto del loco');
    expect(parsed.strippedQuery.toLowerCase()).toBe('zapatillas el canto del loco');
    expect(parsed.significantTokens).toEqual(['zapatillas', 'canto', 'loco']);
    expect(parsed.structuredPairs).toEqual(
      expect.arrayContaining([
        { track: 'zapatillas', artist: 'el canto del loco' },
        { track: 'zapatillas', artist: 'canto del loco' },
      ])
    );
  });

  it('ranks Zapatillas by El Canto del Loco #1 over karaoke/tribute/live/unrelated tracks', () => {
    const query = 'zapatillas del canto del loco';
    const real = makeTrack('dz:1', 'Zapatillas', 'El Canto del Loco', {
      artistId: '2619',
      albumName: 'Zapatillas',
    });
    const karaoke = makeTrack('dz:2', 'Zapatillas (Karaoke Version)', 'Karaoke Hits', {
      albumName: 'Karaoke Español',
    });
    const live = makeTrack('dz:3', 'Zapatillas (En Vivo)', 'El Canto del Loco', {
      artistId: '2619',
    });
    const unrelated = makeTrack('dz:4', 'Loco', 'Enrique Iglesias');

    const ranked = [unrelated, karaoke, live, real].sort(
      (a, b) => scoreTrackForQuery(b, query) - scoreTrackForQuery(a, query)
    );
    expect(ranked[0]?.id).toBe('dz:1');
    expect(scoreTrackForQuery(real, query)).toBeGreaterThan(scoreTrackForQuery(live, query));
    expect(scoreTrackForQuery(live, query)).toBeGreaterThan(scoreTrackForQuery(karaoke, query));
  });

  it('prevents Spanish stopword false positives in instant local search while keeping real hits instant', () => {
    const liked = [
      makeTrack('dz:10', 'EL BAIFO', 'Quevedo'),
      makeTrack('dz:11', 'Cayó La Noche', 'La Pantera'),
      makeTrack('dz:12', 'Loco', 'Cruzzi'),
      makeTrack('dz:13', 'DOGGY', 'La Pantera'),
      makeTrack('dz:14', 'Columbia', 'Quevedo'),
    ].map((track) => ({ trackId: track.id, track, likedAt: new Date().toISOString() }));

    const ctx = {
      likedTracks: liked,
      playHistory: [],
      playlists: [],
      recentSearchItems: [],
      recentSearches: [],
      favoriteArtists: [],
      homeShelves: [],
      affinityProfile: [],
    };

    const miss = buildInstantLocalSearchBundle('zapatillas del canto del loco', ctx);
    expect(miss.songs).toHaveLength(0);

    const doggy = buildInstantLocalSearchBundle('DOGGY', ctx);
    expect(doggy.songs[0]?.id).toBe('dz:13');

    const typo = buildInstantLocalSearchBundle('colmbia', ctx);
    expect(typo.songs[0]?.id).toBe('dz:14');
  });

  it('surfaces remote Zapatillas at #1 in setSearchQuery even if library has weak partial matches', async () => {
    const partialLocal = makeTrack('dz:99', 'Zapatillas del Barrio', 'Otro Artista');
    usePMusicStore.setState({
      likedTracks: [
        { trackId: partialLocal.id, track: partialLocal, likedAt: new Date().toISOString() },
      ],
      playHistory: [],
      playlists: [],
      homeShelves: [],
      favoriteArtists: [],
      recentSearchItems: [],
      recentSearches: [],
    });

    const remoteReal = makeTrack('dz:261901', 'Zapatillas', 'El Canto del Loco', {
      artistId: '2619',
      albumName: 'Zapatillas',
    });
    const remoteBundle: SearchResultBundle = {
      query: 'zapatillas del canto del loco',
      topResult: { kind: 'song', item: remoteReal },
      songs: [remoteReal],
      videos: [remoteReal],
      artists: [{ id: '2619', name: 'El Canto del Loco', thumbnailUrl: '' }],
      albums: [],
      playlists: [],
    };
    vi.spyOn(HttpProxyMusicProvider.prototype, 'search').mockResolvedValue(remoteBundle);

    await usePMusicStore.getState().setSearchQuery('zapatillas del canto del loco', true);
    const st = usePMusicStore.getState();
    expect(st.searchResults.songs[0]?.title).toBe('Zapatillas');
    expect(st.searchResults.songs[0]?.artists[0]?.name).toBe('El Canto del Loco');
  });

  it('never falls back to Cruzzi for unknown artists while keeping Cruzzi canonical ID', () => {
    const unknown = getFallbackArtistDetail('El Canto del Loco', 'El Canto del Loco');
    expect(unknown.artist.name).toBe('El Canto del Loco');
    expect(unknown.artist.name).not.toBe('Cruzzi');
    expect(unknown.artist.id).not.toBe('73148212');
    expect(unknown.topSongs).toEqual([]);
    expect(unknown.albums).toEqual([]);

    const cruzzi = getFallbackArtistDetail('73148212');
    expect(cruzzi.artist.name).toBe('Cruzzi');
  });

  it('replaces optimistic artist navHistory entry in-place so Back never shows an empty ghost profile', async () => {
    usePMusicStore.setState({
      activeTab: 'Buscar',
      activeDetailView: null,
      detailViewHistory: [],
      navHistory: [{ tab: 'Buscar', detailView: null }],
      navHistoryIndex: 0,
      canGoBack: false,
      canGoForward: false,
      likedTracks: [],
      playHistory: [],
      playlists: [],
      homeShelves: [],
      queue: [],
      favoriteArtists: [],
      searchResults: {
        query: '',
        songs: [],
        videos: [],
        artists: [],
        albums: [],
        playlists: [],
      },
    });

    const resolvedDetail: ArtistDetail = {
      artist: { id: '2619', name: 'El Canto del Loco', thumbnailUrl: 'https://img.invalid/ecdl.jpg' },
      topSongs: [
        makeTrack('dz:261901', 'Zapatillas', 'El Canto del Loco', { artistId: '2619' }),
      ],
      albums: [
        {
          id: '26190',
          title: 'Zapatillas',
          artists: [{ id: '2619', name: 'El Canto del Loco' }],
          thumbnailUrl: 'https://img.invalid/ecdl-alb.jpg',
        },
      ],
      singles: [],
      relatedArtists: [],
    };
    vi.spyOn(HttpProxyMusicProvider.prototype, 'getArtist').mockResolvedValue(resolvedDetail);

    await usePMusicStore.getState().openArtistDetail('El Canto del Loco', {
      name: 'El Canto del Loco',
    });

    const afterOpen = usePMusicStore.getState();
    expect(afterOpen.activeDetailView?.kind).toBe('artist');
    if (afterOpen.activeDetailView?.kind === 'artist') {
      expect(afterOpen.activeDetailView.data.artist.id).toBe('2619');
      expect(afterOpen.activeDetailView.isLoading).toBe(false);
    }
    // Must only have [Buscar (null), Buscar (El Canto del Loco resolved)] — NO empty ghost entry in between!
    expect(afterOpen.navHistory).toHaveLength(2);

    usePMusicStore.getState().navigateBack();
    const afterBack = usePMusicStore.getState();
    expect(afterBack.activeTab).toBe('Buscar');
    expect(afterBack.activeDetailView).toBeNull();
  });

  it('enforces strict Spotify-grade artist credit matching with zero substring or tribute leaks', () => {
    expect(isStrictArtistMatch('El Canto del Loco', 'El Canto del Loco')).toBe(true);
    expect(isStrictArtistMatch('Quevedo, La Pantera', 'La Pantera')).toBe(true);
    expect(isStrictArtistMatch('Cruz Cafuné', 'Cruzzi')).toBe(true);
    expect(isStrictArtistMatch('Tributo a El Canto del Loco', 'El Canto del Loco')).toBe(false);
    expect(isStrictArtistMatch('Canto', 'El Canto del Loco')).toBe(false);
    expect(isStrictArtistMatch('Loco', 'El Canto del Loco')).toBe(false);
    expect(isStrictArtistMatch('El Canto del Loco Karaoke Band', 'El Canto del Loco')).toBe(false);
  });

  it('filters out mis-attributed topSongs, tribute/homonym albums, and loose appearances in DeezerCatalog.artist()', async () => {
    const mockFetch = (async (input: RequestInfo | URL) => {
      const u = String(input);
      if (u.includes('api.deezer.com/artist/2619/top')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 1001,
                title: 'Zapatillas',
                duration: 185,
                artist: { id: 2619, name: 'El Canto del Loco' },
                album: { id: 500, title: 'Zapatillas', cover_medium: 'https://img.invalid/z.jpg' },
              },
              {
                id: 1002,
                title: 'Fake Song',
                duration: 180,
                artist: { id: 9999, name: 'Impostor Band' },
                album: { id: 501, title: 'Wrong Album', cover_medium: 'https://img.invalid/w.jpg' },
              },
              {
                id: 1003,
                title: 'Zapatillas (Karaoke)',
                duration: 185,
                artist: { id: 2619, name: 'El Canto del Loco' },
                album: { id: 502, title: 'Karaoke Hits', cover_medium: 'https://img.invalid/k.jpg' },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (u.includes('api.deezer.com/artist/2619/albums')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 500,
                title: 'Zapatillas',
                record_type: 'album',
                release_date: '2005-06-21',
                fans: 50000,
                artist: { id: 2619, name: 'El Canto del Loco' },
              },
              {
                id: 509,
                title: 'Random Homonym Album',
                record_type: 'album',
                release_date: '2018-01-01',
                fans: 2,
                artist: { id: 2619, name: 'El Canto del Loco' },
              },
              {
                id: 510,
                title: 'Wrong Owner Album',
                record_type: 'album',
                release_date: '2020-01-01',
                fans: 500,
                artist: { id: 8888, name: 'Other Artist' },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (u.includes('api.deezer.com/artist/2619/related')) {
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }
      if (u.includes('api.deezer.com/artist/2619')) {
        return new Response(
          JSON.stringify({
            id: 2619,
            name: 'El Canto del Loco',
            nb_fan: 900000,
            picture_xl: 'https://img.invalid/ecdl-xl.jpg',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (u.includes('itunes.apple.com/search') && u.includes('entity=musicArtist')) {
        return new Response(
          JSON.stringify({
            results: [
              { artistId: 33333, artistName: 'El Canto del Loco' },
              { artistId: 44444, artistName: 'Tributo a El Canto del Loco' },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (u.includes('itunes.apple.com/lookup') && u.includes('id=33333') && u.includes('entity=album')) {
        return new Response(
          JSON.stringify({
            results: [
              { wrapperType: 'artist', artistId: 33333, artistName: 'El Canto del Loco' },
              { wrapperType: 'collection', artistId: 33333, artistName: 'El Canto del Loco', collectionId: 1, collectionName: 'Zapatillas', trackCount: 12, releaseDate: '2005-06-21T07:00:00Z' },
              { wrapperType: 'collection', artistId: 33333, artistName: 'El Canto del Loco', collectionId: 2, collectionName: 'Estados de Ánimo', trackCount: 12, releaseDate: '2003-05-26T07:00:00Z' },
              { wrapperType: 'collection', artistId: 33333, artistName: 'El Canto del Loco', collectionId: 3, collectionName: 'Personas', trackCount: 13, releaseDate: '2008-04-01T07:00:00Z' },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ data: [], results: [] }), { status: 200 });
    }) as typeof fetch;

    const catalog = new DeezerCatalog(mockFetch);
    const detail = await catalog.artist('2619', undefined, 'El Canto del Loco');

    expect(detail.artist.name).toBe('El Canto del Loco');
    expect(detail.topSongs.map((t) => t.title)).toEqual(['Zapatillas']);
    expect(detail.albums.map((a) => a.title)).toEqual(['Zapatillas']);
  });
});
