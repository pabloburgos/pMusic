import type {
  AlbumDetail,
  AlbumSummary,
  ArtistDetail,
  ArtistSummary,
  HomeFeedResult,
  PlaylistDetail,
  PlaylistSummary,
  RelatedResult,
  SearchFilter,
  SearchResultBundle,
  TopResultMatch,
  Track,
} from '@pmusic/core';
import { normalizeSearchText } from '@pmusic/core';

export const FALLBACK_TRACKS: readonly Track[] = [
  {
    id: 'cc_me_muevo_01',
    title: 'Me Muevo Con Dios',
    artists: [{ id: '73148212', name: 'Cruzzi' }],
    album: { id: '442746907', name: 'Me Muevo Con Dios' },
    durationSec: 388,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/31ce02d03c38ec93ed9d3cc45cb0b89f/250x250-000000-80-0-0.jpg',
    thumbnailHighUrl: 'https://cdn-images.dzcdn.net/images/cover/31ce02d03c38ec93ed9d3cc45cb0b89f/500x500-000000-80-0-0.jpg',
    isExplicit: true,
    source: 'ytmusic',
    releaseYear: 2023,
    genres: ['urbano_es', 'trap_canarias', 'hip_hop_es'],
  },
  {
    id: 'cc_cangrinaje_02',
    title: 'Cangrinaje',
    artists: [{ id: '73148212', name: 'Cruzzi' }],
    album: { id: '442746907', name: 'Me Muevo Con Dios' },
    durationSec: 212,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/31ce02d03c38ec93ed9d3cc45cb0b89f/250x250-000000-80-0-0.jpg',
    thumbnailHighUrl: 'https://cdn-images.dzcdn.net/images/cover/31ce02d03c38ec93ed9d3cc45cb0b89f/500x500-000000-80-0-0.jpg',
    isExplicit: true,
    source: 'ytmusic',
    releaseYear: 2023,
    genres: ['urbano_es', 'trap_canarias'],
  },
  {
    id: 'cc_dios_1_03',
    title: 'Dios #1',
    artists: [
      { id: '73148212', name: 'Cruzzi' },
      { id: '10177296', name: 'Miky Woodz' },
    ],
    album: { id: '442746907', name: 'Me Muevo Con Dios' },
    durationSec: 200,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/31ce02d03c38ec93ed9d3cc45cb0b89f/250x250-000000-80-0-0.jpg',
    thumbnailHighUrl: 'https://cdn-images.dzcdn.net/images/cover/31ce02d03c38ec93ed9d3cc45cb0b89f/500x500-000000-80-0-0.jpg',
    isExplicit: true,
    source: 'ytmusic',
    releaseYear: 2023,
    genres: ['urbano_es', 'trap_canarias'],
  },
  {
    id: 'lp_cayetano_04',
    title: 'Cayó La Noche',
    artists: [{ id: '7524936', name: 'La Pantera' }],
    album: { id: '282406512', name: 'Cayó La Noche' },
    durationSec: 215,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/fb0b401c1f8ec740a233a5428ae7965f/250x250-000000-80-0-0.jpg',
    thumbnailHighUrl: 'https://cdn-images.dzcdn.net/images/cover/fb0b401c1f8ec740a233a5428ae7965f/500x500-000000-80-0-0.jpg',
    isExplicit: true,
    source: 'ytmusic',
    releaseYear: 2022,
    genres: ['trap_canarias', 'urbano_es', 'reggaeton'],
  },
  {
    id: 'lp_una_bala_05',
    title: 'SHARINGAN',
    artists: [{ id: '7524936', name: 'La Pantera' }],
    album: { id: '1140153961', name: 'FILIPENSES' },
    durationSec: 107,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/73e0d8c0bc3bc98b2686ea6b1ec61a4f/250x250-000000-80-0-0.jpg',
    thumbnailHighUrl: 'https://cdn-images.dzcdn.net/images/cover/73e0d8c0bc3bc98b2686ea6b1ec61a4f/500x500-000000-80-0-0.jpg',
    isExplicit: true,
    source: 'ytmusic',
    releaseYear: 2025,
    genres: ['trap_canarias', 'urbano_es', 'drill_es'],
  },
  {
    id: 'bb_monaco_06',
    title: 'MONACO',
    artists: [{ id: '10583405', name: 'Bad Bunny' }],
    album: { id: 'MPR_NSLQVAPM_2023', name: 'nadie sabe lo que va a pasar mañana' },
    durationSec: 267,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/f840891b70f6e240b8ecaec49346bd6a/250x250-000000-80-0-0.jpg',
    thumbnailHighUrl: 'https://cdn-images.dzcdn.net/images/cover/f840891b70f6e240b8ecaec49346bd6a/500x500-000000-80-0-0.jpg',
    isExplicit: true,
    source: 'ytmusic',
    releaseYear: 2023,
    genres: ['trap_latino', 'reggaeton', 'urbano'],
  },
  {
    id: 'bb_perro_negro_07',
    title: 'PERRO NEGRO',
    artists: [
      { id: '10583405', name: 'Bad Bunny' },
      { id: '11246534', name: 'Feid' },
    ],
    album: { id: 'MPR_NSLQVAPM_2023', name: 'nadie sabe lo que va a pasar mañana' },
    durationSec: 162,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/f840891b70f6e240b8ecaec49346bd6a/250x250-000000-80-0-0.jpg',
    thumbnailHighUrl: 'https://cdn-images.dzcdn.net/images/cover/f840891b70f6e240b8ecaec49346bd6a/500x500-000000-80-0-0.jpg',
    isExplicit: true,
    source: 'ytmusic',
    releaseYear: 2023,
    genres: ['reggaeton', 'urbano', 'trap_latino'],
  },
  {
    id: 'qv_columbia_08',
    title: 'Columbia',
    artists: [{ id: '6705223', name: 'Quevedo' }],
    album: { id: '459659375', name: 'Donde Quiero Estar' },
    durationSec: 186,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/eec6fccccb5cdca0db12f5e579d1a94b/250x250-000000-80-0-0.jpg',
    thumbnailHighUrl: 'https://cdn-images.dzcdn.net/images/cover/eec6fccccb5cdca0db12f5e579d1a94b/500x500-000000-80-0-0.jpg',
    isExplicit: false,
    source: 'ytmusic',
    releaseYear: 2023,
    genres: ['urbano_es', 'trap_canarias', 'reggaeton'],
  },
  {
    id: 'sk_supernova_09',
    title: 'SUPERNOVA',
    artists: [{ id: '3340', name: 'Saiko' }],
    album: { id: '424235477', name: 'SAKURA' },
    durationSec: 190,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/cb875f669e36bf5907fb48a6ba0954b1/250x250-000000-80-0-0.jpg',
    thumbnailHighUrl: 'https://cdn-images.dzcdn.net/images/cover/cb875f669e36bf5907fb48a6ba0954b1/500x500-000000-80-0-0.jpg',
    isExplicit: false,
    source: 'ytmusic',
    releaseYear: 2024,
    genres: ['urbano_es', 'reggaeton', 'pop_urbano_es'],
  },
  {
    id: 'mr_pelele_10',
    title: 'Pelele',
    artists: [{ id: '111130212', name: 'Morad' }],
    album: { id: '989061291', name: 'Reinsertado' },
    durationSec: 216,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/786686d45b6429ffada5e4535b0f4b2f/250x250-000000-80-0-0.jpg',
    thumbnailHighUrl: 'https://cdn-images.dzcdn.net/images/cover/786686d45b6429ffada5e4535b0f4b2f/500x500-000000-80-0-0.jpg',
    isExplicit: true,
    source: 'ytmusic',
    releaseYear: 2022,
    genres: ['drill_es', 'urbano_es', 'mdlr'],
  },
  {
    id: 'df_consentia_11',
    title: 'Manos Rotas',
    artists: [{ id: '8376040', name: 'Dellafuente' }],
    album: { id: '512910191', name: 'Manos Rotas' },
    durationSec: 168,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/16eda4a51d9480a254b516827e622e5e/250x250-000000-80-0-0.jpg',
    thumbnailHighUrl: 'https://cdn-images.dzcdn.net/images/cover/16eda4a51d9480a254b516827e622e5e/500x500-000000-80-0-0.jpg',
    isExplicit: false,
    source: 'ytmusic',
    releaseYear: 2024,
    genres: ['flamenco_urbano', 'urbano_es', 'folk_urbano'],
  },
  {
    id: 'rb_a_mi_12',
    title: 'A Mí',
    artists: [{ id: '10580067', name: 'Rels B' }],
    album: { id: '121048802', name: 'A Mí' },
    durationSec: 209,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/460dfe68b79a8751019b98245edd1cb2/250x250-000000-80-0-0.jpg',
    thumbnailHighUrl: 'https://cdn-images.dzcdn.net/images/cover/460dfe68b79a8751019b98245edd1cb2/500x500-000000-80-0-0.jpg',
    isExplicit: false,
    source: 'ytmusic',
    releaseYear: 2020,
    genres: ['rnb_es', 'urbano_es', 'hip_hop_es'],
  },
] as const;

export const FALLBACK_ARTISTS: readonly ArtistSummary[] = [
  {
    id: '73148212',
    name: 'Cruzzi',
    thumbnailUrl: 'https://i.scdn.co/image/ab6761610000e5eb9f52199eefb0ccb6f69afe2c',
    subscribersText: '1,07 M usuarios mensuales',
  },
  {
    id: '7524936',
    name: 'La Pantera',
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/artist/a94524c08a3b37ea4b25577a5c8a0965/500x500-000000-80-0-0.jpg',
    subscribersText: '820 mil suscriptores',
  },
  {
    id: '10177296',
    name: 'Miky Woodz',
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/artist/73eaa50809fd74945739377560d065d5/500x500-000000-80-0-0.jpg',
    subscribersText: '427 mil fans',
  },
  {
    id: 'UC_BAD_BUNNY',
    name: 'Bad Bunny',
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/artist/044a3f315b041864887a8dd8709e6926/500x500-000000-80-0-0.jpg',
    subscribersText: '48,5 M de suscriptores',
  },
  {
    id: 'UC_QUEVEDO',
    name: 'Quevedo',
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/artist/79880cc1b999b15567e332203464c34e/500x500-000000-80-0-0.jpg',
    subscribersText: '4,9 M de suscriptores',
  },
  {
    id: 'UC_SAIKO',
    name: 'Saiko',
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/artist/3043a18022677b1fd95cb043d00bab63/500x500-000000-80-0-0.jpg',
    subscribersText: '2,1 M de suscriptores',
  },
  {
    id: 'UC_MORAD',
    name: 'Morad',
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/artist/4c4e5e8049c0d7ff36e9fb8924dff724/500x500-000000-80-0-0.jpg',
    subscribersText: '3,8 M de suscriptores',
  },
  {
    id: 'UC_DELLAFUENTE',
    name: 'Dellafuente',
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/artist/cc914a02907765512b5e9185e84b02df/500x500-000000-80-0-0.jpg',
    subscribersText: '1,1 M de suscriptores',
  },
  {
    id: 'UC_RELS_B',
    name: 'Rels B',
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/artist/d504648fd4842cfa7c89d9f835dac4e8/500x500-000000-80-0-0.jpg',
    subscribersText: '5,4 M de suscriptores',
  },
] as const;

export const FALLBACK_ALBUMS: readonly AlbumSummary[] = [
  {
    id: 'MPR_MMCD_2023',
    title: 'Me Muevo Con Dios',
    artists: [{ id: '73148212', name: 'Cruzzi' }],
    year: 2023,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/31ce02d03c38ec93ed9d3cc45cb0b89f/500x500-000000-80-0-0.jpg',
  },
  {
    id: 'MPR_UNA_BALA_2024',
    title: 'FILIPENSES',
    artists: [{ id: '7524936', name: 'La Pantera' }],
    year: 2025,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/73e0d8c0bc3bc98b2686ea6b1ec61a4f/500x500-000000-80-0-0.jpg',
  },
  {
    id: 'MPR_NSLQVAPM_2023',
    title: 'nadie sabe lo que va a pasar mañana',
    artists: [{ id: 'UC_BAD_BUNNY', name: 'Bad Bunny' }],
    year: 2023,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/f840891b70f6e240b8ecaec49346bd6a/500x500-000000-80-0-0.jpg',
  },
  {
    id: 'MPR_DONDE_QUIERO_2023',
    title: 'Donde Quiero Estar',
    artists: [{ id: 'UC_QUEVEDO', name: 'Quevedo' }],
    year: 2023,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/eec6fccccb5cdca0db12f5e579d1a94b/500x500-000000-80-0-0.jpg',
  },
  {
    id: 'MPR_SAKURA_2024',
    title: 'SAKURA',
    artists: [{ id: 'UC_SAIKO', name: 'Saiko' }],
    year: 2024,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/cb875f669e36bf5907fb48a6ba0954b1/500x500-000000-80-0-0.jpg',
  },
] as const;

export const FALLBACK_PLAYLISTS: readonly PlaylistSummary[] = [
  {
    id: 'PL_URBANO_ES_2026',
    title: 'Urbano España & Canarias',
    author: 'pMusic Editorial',
    trackCount: 12,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/31ce02d03c38ec93ed9d3cc45cb0b89f/500x500-000000-80-0-0.jpg',
    source: 'ytmusic',
  },
  {
    id: 'PL_SESION_DJ_CLUB',
    title: 'Sesión DJ Club Urbano',
    author: 'pMusic AutoMix',
    trackCount: 10,
    thumbnailUrl: 'https://cdn-images.dzcdn.net/images/cover/73e0d8c0bc3bc98b2686ea6b1ec61a4f/500x500-000000-80-0-0.jpg',
    source: 'ytmusic',
  },
] as const;

export function searchFallbackCatalog(
  query: string,
  filter: SearchFilter = 'all'
): SearchResultBundle {
  const norm = normalizeSearchText(query);
  if (!norm) {
    return {
      query,
      topResult: { kind: 'artist', item: FALLBACK_ARTISTS[0]! },
      songs: [...FALLBACK_TRACKS],
      videos: FALLBACK_TRACKS.slice(0, 4),
      artists: [...FALLBACK_ARTISTS],
      albums: [...FALLBACK_ALBUMS],
      playlists: [...FALLBACK_PLAYLISTS],
    };
  }

  const matchedSongs = FALLBACK_TRACKS.filter((t) => {
    const hay = normalizeSearchText(
      `${t.title} ${t.artists.map((a) => a.name).join(' ')} ${t.album?.name ?? ''} ${(t.genres ?? []).join(' ')}`
    );
    return hay.includes(norm) || norm.split(' ').some((tok) => tok.length >= 2 && hay.includes(tok));
  });

  const matchedArtists = FALLBACK_ARTISTS.filter((a) => {
    const hay = normalizeSearchText(a.name);
    return hay.includes(norm) || norm.includes(hay);
  });

  const matchedAlbums = FALLBACK_ALBUMS.filter((al) => {
    const hay = normalizeSearchText(`${al.title} ${al.artists.map((a) => a.name).join(' ')}`);
    return hay.includes(norm);
  });

  const matchedPlaylists = FALLBACK_PLAYLISTS.filter((pl) => {
    const hay = normalizeSearchText(`${pl.title} ${pl.author ?? ''}`);
    return hay.includes(norm);
  });

  const songs = matchedSongs;
  const artists = matchedArtists;
  const albums = matchedAlbums;
  const playlists = matchedPlaylists;

  let topResult: TopResultMatch | undefined;
  if (artists[0]) {
    topResult = { kind: 'artist', item: artists[0] };
  } else if (songs[0]) {
    topResult = { kind: 'song', item: songs[0] };
  }

  return {
    query,
    topResult,
    songs: filter === 'all' || filter === 'song' ? songs : [],
    videos: filter === 'all' || filter === 'video' ? songs.slice(0, 4) : [],
    artists: filter === 'all' || filter === 'artist' ? artists : [],
    albums: filter === 'all' || filter === 'album' ? albums : [],
    playlists: filter === 'all' || filter === 'playlist' ? playlists : [],
  };
}

export function getFallbackHomeFeed(): HomeFeedResult {
  return {
    moods: ['Urbano ES', 'Trap Canarias', 'Energía', 'Chill', 'Sesión DJ'],
    shelves: [
      {
        title: 'Escuchar de nuevo',
        items: FALLBACK_TRACKS.slice(0, 6),
      },
      {
        title: 'Tendencias en España',
        items: FALLBACK_TRACKS.slice(2, 10),
      },
      {
        title: 'Artistas destacados',
        items: [...FALLBACK_ARTISTS],
      },
      {
        title: 'Álbumes recomendados',
        items: [...FALLBACK_ALBUMS],
      },
    ],
  };
}

export function getFallbackArtistDetail(artistId: string, hintName?: string): ArtistDetail {
  const cleanId = String(artistId ?? '').trim();
  const normId = normalizeSearchText(cleanId);
  const normHint = normalizeSearchText(hintName ?? '');
  const canonicalId =
    cleanId === '10125390' ||
    normId === 'cruz cafune' ||
    normId === 'cruzzi' ||
    normHint === 'cruz cafune' ||
    normHint === 'cruzzi'
      ? '73148212'
      : cleanId;
  const normCanon = normalizeSearchText(canonicalId);
  const exactArtist = FALLBACK_ARTISTS.find(
    (a) =>
      a.id === canonicalId ||
      (normCanon.length > 0 && normalizeSearchText(a.name) === normCanon) ||
      (normHint.length > 0 && normalizeSearchText(a.name) === normHint)
  );
  if (!exactArtist) {
    const fallbackName =
      hintName?.trim() ||
      (cleanId.startsWith('UC_')
        ? cleanId.slice(3).replace(/_/g, ' ')
        : !/^\d+$/.test(cleanId) && !cleanId.startsWith('UC')
          ? cleanId
          : 'Artista');
    return {
      artist: {
        id: cleanId || fallbackName || 'artist',
        name: fallbackName || 'Artista',
        thumbnailUrl: '',
      },
      description: '',
      topSongs: [],
      appearances: [],
      albums: [],
      singles: [],
      relatedArtists: [],
    };
  }
  const topSongs = FALLBACK_TRACKS.filter((t) =>
    t.artists.some((a) => a.id === exactArtist.id || normalizeSearchText(a.name) === normalizeSearchText(exactArtist.name))
  );
  return {
    artist: exactArtist,
    bannerUrl: exactArtist.thumbnailUrl,
    description: `${exactArtist.name} — Escena urbana y tendencias en pMusic.`,
    topSongs: topSongs.length > 0 ? topSongs : FALLBACK_TRACKS.slice(0, 5),
    albums: FALLBACK_ALBUMS.filter((al) =>
      al.artists.some((a) => a.id === exactArtist.id || normalizeSearchText(a.name) === normalizeSearchText(exactArtist.name))
    ),
    singles: [],
    relatedArtists: FALLBACK_ARTISTS.filter((a) => a.id !== exactArtist.id).slice(0, 5),
  };
}

export function getFallbackAlbumDetail(albumId: string): AlbumDetail {
  const album = FALLBACK_ALBUMS.find((a) => a.id === albumId) ?? FALLBACK_ALBUMS[0]!;
  const tracks = FALLBACK_TRACKS.filter((t) => t.album?.id === album.id);
  return {
    album,
    tracks: tracks.length > 0 ? tracks : FALLBACK_TRACKS.slice(0, 6),
  };
}

export function getFallbackPlaylistDetail(playlistId: string): PlaylistDetail {
  const cleanId = playlistId.replace(/^VL/, '');
  const playlist =
    FALLBACK_PLAYLISTS.find((p) => p.id === cleanId) ?? {
      id: cleanId,
      title: 'Playlist Urbana pMusic',
      author: 'pMusic',
      trackCount: FALLBACK_TRACKS.length,
      thumbnailUrl: FALLBACK_TRACKS[0]!.thumbnailUrl,
      source: 'ytmusic',
    };
  return {
    playlist,
    tracks: [...FALLBACK_TRACKS],
  };
}

export function getFallbackRelated(videoId: string): RelatedResult {
  const others = FALLBACK_TRACKS.filter((t) => t.id !== videoId);
  return {
    tracks: others.length > 0 ? others : [...FALLBACK_TRACKS],
    artists: FALLBACK_ARTISTS.slice(0, 4),
    playlists: [...FALLBACK_PLAYLISTS],
  };
}

/**
 * Generates a real playable 16-bit PCM WAV buffer with clear rhythmic beat pulses (120 BPM)
 * and intro/drop/outro envelope so `<audio crossOrigin="anonymous">` and Web Audio API
 * decodeAudioData / AnalyserNode always work deterministically even offline.
 */
export function synthesizeDeterministicWavBuffer(durationSec = 12, bpm = 120): Uint8Array {
  const sampleRate = 22050;
  const numSamples = Math.max(sampleRate, Math.floor(durationSec * sampleRate));
  const dataBytes = numSamples * 2;
  const ab = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(ab);
  const bytes = new Uint8Array(ab);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      bytes[offset + i] = str.charCodeAt(i);
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);

  const beatPeriodSec = 60 / Math.max(60, Math.min(180, bpm));
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const progress = t / durationSec;
    const sectionGain =
      progress < 0.15 ? 0.35 : progress < 0.8 ? 0.85 : 0.3;
    const beatPhase = (t % beatPeriodSec) / beatPeriodSec;
    const kickEnv = beatPhase < 0.18 ? Math.exp(-beatPhase * 18) : 0.15;
    const bassSample = Math.sin(2 * Math.PI * 110 * t) * 0.55;
    const leadSample = Math.sin(2 * Math.PI * 220 * t) * 0.35;
    const sample = Math.max(-1, Math.min(1, (bassSample + leadSample) * kickEnv * sectionGain));
    view.setInt16(44 + i * 2, Math.round(sample * 28000), true);
  }

  if (typeof Buffer !== 'undefined') {
    return Buffer.from(ab);
  }
  return bytes;
}
