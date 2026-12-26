import {
  normalizeArtistKey,
  normalizeSearchText,
  type AlbumSummary,
  type ArtistAffinityRecord,
  type ArtistSummary,
  type FavoriteArtistRecord,
  type HomeEditorialShelf,
  type PlayHistoryRecord,
  type SearchResultBundle,
  type Track,
} from '@pmusic/core';
import {
  computeBoundedEditDistance,
  scoreFuzzyTokenMatch,
  type SearchPersonalSignals,
} from '@pmusic/recommendations';

export interface InstantRecentItemLike {
  kind: 'track' | 'artist';
  id: string;
  track?: Track;
  artistId?: string;
  name?: string;
  thumbnailUrl?: string;
}

export interface InstantPlaylistLike {
  tracks: readonly Track[];
}

export interface InstantLikedTrackLike {
  trackId: string;
  track: Track;
}

export interface InstantSearchContext {
  likedTracks: readonly InstantLikedTrackLike[];
  playHistory: readonly PlayHistoryRecord[];
  playlists: readonly InstantPlaylistLike[];
  recentSearchItems: readonly InstantRecentItemLike[];
  recentSearches: readonly string[];
  favoriteArtists: readonly FavoriteArtistRecord[];
  homeShelves: readonly HomeEditorialShelf[];
  affinityProfile: readonly ArtistAffinityRecord[];
  cachedBundles?: readonly SearchResultBundle[];
}

const NON_ASCII_RE = /[^\x00-\x7f]/;
const NON_ALNUM_SPACE_RE = /[^a-z0-9\s]+/g;
const MULTI_SPACE_RE = /\s+/g;

function fastFoldText(input: string): string {
  if (!input) return '';
  if (!NON_ASCII_RE.test(input)) {
    return input.toLowerCase().replace(MULTI_SPACE_RE, ' ').trim();
  }
  return normalizeSearchText(input);
}

function normTokens(input: string): string[] {
  const folded = fastFoldText(input);
  if (!folded) return [];
  const clean = folded.replace(NON_ALNUM_SPACE_RE, ' ').replace(MULTI_SPACE_RE, ' ').trim();
  return clean ? clean.split(' ') : [];
}

interface PrecomputedTrackMeta {
  normTitle: string;
  titleWords: Set<string>;
  normArtistsJoined: string;
  artistWords: Set<string>;
  albumNorm: string;
  albumWords: Set<string>;
  /** Combined folded haystack for ultra-fast prefilter checks. */
  haystack: string;
}

const trackHaystackCache = new WeakMap<Track, string>();

function getFastHaystack(track: Track): string {
  let hay = trackHaystackCache.get(track);
  if (hay !== undefined) return hay;
  const artists = track.artists;
  let artistPart = '';
  for (let i = 0; i < artists.length; i++) {
    const n = artists[i]?.name;
    if (n) artistPart = artistPart ? `${artistPart} ${n}` : n;
  }
  const alb = track.album?.name ?? '';
  const combined = alb ? `${track.title} ${artistPart} ${alb}` : `${track.title} ${artistPart}`;
  hay = fastFoldText(combined);
  trackHaystackCache.set(track, hay);
  return hay;
}

const trackMetaCache = new WeakMap<Track, PrecomputedTrackMeta>();

function foldStylizedLocal(input: string): string {
  return fastFoldText(input)
    .replace(/(?<=[a-z0-9])!(?=[a-z0-9])/g, 'i')
    .replace(/(?<=[a-z0-9])\$/g, 's')
    .replace(/\$(?=[a-z0-9])/g, 's')
    .replace(/(?<=[a-z0-9])@(?=[a-z0-9])/g, 'a')
    .replace(/['’]/g, '')
    .replace(/(?<=[a-z0-9])\.(?=[a-z0-9])/g, '');
}

function isSameArtistAliasLocal(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  return (
    (a === 'cruz cafune' || a === 'cruzzi') &&
    (b === 'cruz cafune' || b === 'cruzzi')
  );
}

const LOCAL_LOW_QUALITY_COVER_RE =
  /\b(karaoke|tribute|tributo|cover\s+version|cover\s+of|piano\s+cover|lullaby|8-?bit|ringtone|music\s+box|made\s+famous\s+by|originally\s+performed\s+by|homenaje\s+a|sweet\s+little\s+band|parodia|parody)\b|\(\s*cover\b|\[\s*cover\b/i;

const LOCAL_ALT_VERSION_RE =
  /\b(live|en\s+vivo|en\s+directo|directo|en\s+concierto|concierto|ac[uú]stic[oa]|acoustic|unplugged|cumbia|salsa|bachata|sped\s+up|slowed|nightcore|8d|instrumental|remix|demo|cover)\b/i;

function getTrackMeta(track: Track): PrecomputedTrackMeta {
  let cached = trackMetaCache.get(track);
  if (cached) return cached;

  const normTitle = fastFoldText(track.title);
  const titleWords = new Set(normTokens(track.title));
  const stylizedTitle = foldStylizedLocal(track.title);
  if (stylizedTitle !== normTitle) {
    const sToks = normTokens(stylizedTitle);
    for (let j = 0; j < sToks.length; j++) titleWords.add(sToks[j]!);
  }

  let normArtistsJoined = '';
  const artistWords = new Set<string>();
  const artists = track.artists;
  for (let i = 0; i < artists.length; i++) {
    const rawName = artists[i]?.name;
    if (!rawName) continue;
    const na = fastFoldText(rawName);
    if (!na) continue;
    normArtistsJoined = normArtistsJoined ? `${normArtistsJoined} ${na}` : na;
    const toks = normTokens(na);
    for (let j = 0; j < toks.length; j++) {
      artistWords.add(toks[j]!);
    }
    const styA = foldStylizedLocal(rawName);
    if (styA !== na) {
      const sToks = normTokens(styA);
      for (let j = 0; j < sToks.length; j++) artistWords.add(sToks[j]!);
    }
    if (na === 'cruzzi') {
      artistWords.add('cruz');
      artistWords.add('cafune');
      normArtistsJoined = `${normArtistsJoined} cruz cafune`;
    } else if (na === 'cruz cafune') {
      artistWords.add('cruzzi');
      normArtistsJoined = `${normArtistsJoined} cruzzi`;
    }
  }

  const albumName = track.album?.name;
  const albumNorm = albumName ? fastFoldText(albumName) : '';
  const albumWords = new Set(albumNorm ? normTokens(albumNorm) : []);
  const haystack = albumNorm
    ? `${normTitle} ${normArtistsJoined} ${albumNorm}`
    : `${normTitle} ${normArtistsJoined}`;

  cached = {
    normTitle,
    titleWords,
    normArtistsJoined,
    artistWords,
    albumNorm,
    albumWords,
    haystack,
  };
  trackMetaCache.set(track, cached);
  return cached;
}

const likedIdsCache = new WeakMap<readonly InstantLikedTrackLike[], Set<string>>();
function getLikedIdSet(likedTracks: readonly InstantLikedTrackLike[]): Set<string> {
  let set = likedIdsCache.get(likedTracks);
  if (set) return set;
  set = new Set<string>();
  for (let i = 0, len = likedTracks.length; i < len; i++) {
    const id = likedTracks[i]?.trackId;
    if (id) set.add(id);
  }
  likedIdsCache.set(likedTracks, set);
  return set;
}

interface PlayHistoryIndex {
  counts: Map<string, number>;
  uniqueTracks: Track[];
}
const playHistoryIndexCache = new WeakMap<readonly PlayHistoryRecord[], PlayHistoryIndex>();
function getPlayHistoryIndex(playHistory: readonly PlayHistoryRecord[]): PlayHistoryIndex {
  let idx = playHistoryIndexCache.get(playHistory);
  if (idx) return idx;
  const counts = new Map<string, number>();
  const uniqueTracks: Track[] = [];
  const seenTrackIds = new Set<string>();
  for (let i = 0, len = playHistory.length; i < len; i++) {
    const h = playHistory[i];
    if (!h?.trackId) continue;
    counts.set(h.trackId, (counts.get(h.trackId) ?? 0) + 1);
    if (h.track?.id && h.track.title && !seenTrackIds.has(h.track.id)) {
      seenTrackIds.add(h.track.id);
      uniqueTracks.push(h.track);
    }
  }
  idx = { counts, uniqueTracks };
  playHistoryIndexCache.set(playHistory, idx);
  return idx;
}

const favArtistKeysCache = new WeakMap<readonly FavoriteArtistRecord[], Set<string>>();
function getFavArtistKeySet(favoriteArtists: readonly FavoriteArtistRecord[]): Set<string> {
  let set = favArtistKeysCache.get(favoriteArtists);
  if (set) return set;
  set = new Set<string>();
  for (let i = 0, len = favoriteArtists.length; i < len; i++) {
    const k = normalizeArtistKey(favoriteArtists[i]!.artistName);
    if (k) set.add(k);
  }
  favArtistKeysCache.set(favoriteArtists, set);
  return set;
}

const affinityMapCache = new WeakMap<readonly ArtistAffinityRecord[], Map<string, number>>();
function getAffinityMap(affinityProfile: readonly ArtistAffinityRecord[]): Map<string, number> {
  let map = affinityMapCache.get(affinityProfile);
  if (map) return map;
  map = new Map<string, number>();
  for (let i = 0, len = affinityProfile.length; i < len; i++) {
    const rec = affinityProfile[i]!;
    map.set(normalizeArtistKey(rec.artistKey), rec.score);
  }
  affinityMapCache.set(affinityProfile, map);
  return map;
}

/**
 * Inverted word-head/tail index cached per collection reference for O(1) candidate lookup
 * across 10k+ track libraries while preserving exact, prefix, substring, and fuzzy matching.
 */
interface TrackCollectionIndex {
  byPrefix2: Map<string, number[]>;
  byHead3: Map<string, number[]>;
  byTail3: Map<string, number[]>;
  tracks: readonly Track[];
}

const TOKEN_SPLIT_RE = /[^a-z0-9]+/;

function pushIndexEntry(map: Map<string, number[]>, key: string, idx: number): void {
  let list = map.get(key);
  if (!list) {
    map.set(key, [idx]);
  } else if (list[list.length - 1] !== idx) {
    list.push(idx);
  }
}

function buildCollectionIndex(tracks: readonly Track[]): TrackCollectionIndex {
  const byPrefix2 = new Map<string, number[]>();
  const byHead3 = new Map<string, number[]>();
  const byTail3 = new Map<string, number[]>();

  for (let i = 0, len = tracks.length; i < len; i++) {
    const tr = tracks[i];
    if (!tr?.id || !tr.title) continue;
    const hay = getFastHaystack(tr);
    const words = hay.split(TOKEN_SPLIT_RE);
    for (let w = 0; w < words.length; w++) {
      const word = words[w]!;
      if (word.length < 2) continue;
      pushIndexEntry(byPrefix2, word.slice(0, 2), i);
      if (word.length >= 3) {
        pushIndexEntry(byHead3, word.slice(0, 3), i);
        if (word.length >= 5) {
          pushIndexEntry(byTail3, word.slice(-3), i);
        }
      }
    }
  }

  return { byPrefix2, byHead3, byTail3, tracks };
}

const likedPoolIndexCache = new WeakMap<readonly InstantLikedTrackLike[], TrackCollectionIndex>();
function getLikedCollectionIndex(likedTracks: readonly InstantLikedTrackLike[]): TrackCollectionIndex {
  let idx = likedPoolIndexCache.get(likedTracks);
  if (idx) return idx;
  const tracks = new Array<Track>(likedTracks.length);
  for (let i = 0, len = likedTracks.length; i < len; i++) {
    tracks[i] = likedTracks[i]!.track;
  }
  idx = buildCollectionIndex(tracks);
  likedPoolIndexCache.set(likedTracks, idx);
  return idx;
}

const historyPoolIndexCache = new WeakMap<readonly Track[], TrackCollectionIndex>();
function getTrackArrayIndex(tracks: readonly Track[]): TrackCollectionIndex {
  let idx = historyPoolIndexCache.get(tracks);
  if (idx) return idx;
  idx = buildCollectionIndex(tracks);
  historyPoolIndexCache.set(tracks, idx);
  return idx;
}

const playlistsPoolIndexCache = new WeakMap<readonly InstantPlaylistLike[], TrackCollectionIndex>();
function getPlaylistsCollectionIndex(playlists: readonly InstantPlaylistLike[]): TrackCollectionIndex {
  let idx = playlistsPoolIndexCache.get(playlists);
  if (idx) return idx;
  let total = 0;
  for (let p = 0; p < playlists.length; p++) total += playlists[p]!.tracks.length;
  const tracks = new Array<Track>(total);
  let cursor = 0;
  for (let p = 0; p < playlists.length; p++) {
    const pt = playlists[p]!.tracks;
    for (let i = 0; i < pt.length; i++) {
      tracks[cursor++] = pt[i]!;
    }
  }
  idx = buildCollectionIndex(tracks);
  playlistsPoolIndexCache.set(playlists, idx);
  return idx;
}

function collectIndexedCandidates(
  index: TrackCollectionIndex,
  sortedTokens: readonly string[],
  originBoost: number,
  candidatePool: Map<string, { track: Track; originBoost: number }>
): void {
  const tracks = index.tracks;
  if (tracks.length === 0) return;

  // Pick the longest (most selective) query token to narrow candidate set in O(1)
  const primaryTok = sortedTokens[0]!;
  let matchedLists: number[][] = [];
  if (primaryTok.length >= 6) {
    const h = index.byHead3.get(primaryTok.slice(0, 3));
    const t = index.byTail3.get(primaryTok.slice(-3));
    if (h) matchedLists.push(h);
    if (t && t !== h) matchedLists.push(t);
    if (primaryTok.length >= 9) {
      const m = index.byHead3.get(primaryTok.slice(3, 6));
      if (m) matchedLists.push(m);
    }
  } else if (primaryTok.length >= 3) {
    const h = index.byHead3.get(primaryTok.slice(0, 3));
    if (h) matchedLists.push(h);
    if (primaryTok.length >= 4) {
      const p2 = index.byPrefix2.get(primaryTok.slice(0, 2));
      if (p2 && p2.length <= 200) matchedLists.push(p2);
    }
  } else {
    const p2 = index.byPrefix2.get(primaryTok);
    if (p2) matchedLists.push(p2);
  }

  for (let l = 0; l < matchedLists.length; l++) {
    const list = matchedLists[l]!;
    for (let k = 0; k < list.length; k++) {
      const tr = tracks[list[k]!]!;
      const prev = candidatePool.get(tr.id);
      if (!prev || originBoost > prev.originBoost) {
        candidatePool.set(tr.id, { track: tr, originBoost });
      }
    }
  }
}

/**
 * Pigeonhole needles per token sorted longest-token-first.
 * Uses 3-char chunks for >=6-char tokens to avoid 2-char noise matches like "ca" in "generica".
 */
function buildTokenNeedles(qTokens: readonly string[]): string[][] {
  const sorted = [...qTokens].sort((a, b) => b.length - a.length);
  const needles: string[][] = [];
  for (let i = 0; i < sorted.length; i++) {
    const tok = sorted[i]!;
    if (tok.length < 4) {
      needles.push([tok]);
    } else if (tok.length < 6) {
      needles.push([tok.slice(0, 2), tok.slice(-2)]);
    } else if (tok.length < 9) {
      needles.push([tok.slice(0, 3), tok.slice(-3)]);
    } else {
      needles.push([tok.slice(0, 3), tok.slice(3, 6), tok.slice(-3)]);
    }
  }
  return needles;
}

function fastTrackMightMatch(track: Track, tokenNeedles: readonly string[][]): boolean {
  const hay = getFastHaystack(track);
  const len = tokenNeedles.length;
  if (len === 1) {
    const group = tokenNeedles[0]!;
    for (let j = 0; j < group.length; j++) {
      if (hay.includes(group[j]!)) return true;
    }
    return false;
  }
  // Multi-token query: tokenNeedles[0] is the longest (most selective) token.
  // Require at least 2 tokens to match, OR the longest token to match.
  let matched = 0;
  let longestMatched = false;
  for (let i = 0; i < len; i++) {
    const group = tokenNeedles[i]!;
    let hit = false;
    for (let j = 0; j < group.length; j++) {
      if (hay.includes(group[j]!)) {
        hit = true;
        break;
      }
    }
    if (hit) {
      if (i === 0) longestMatched = true;
      matched++;
      if (matched >= 2 || (longestMatched && len === 2)) return true;
    }
  }
  return longestMatched;
}

function dedupeTrackKey(t: Track): string {
  return `${fastFoldText(t.title)}::${normalizeArtistKey(t.artists[0]?.name ?? '')}`;
}

export function buildPersonalSearchSignals(ctx: {
  likedTracks: readonly InstantLikedTrackLike[];
  playHistory: readonly PlayHistoryRecord[];
  recentSearches: readonly string[];
  recentSearchItems: readonly InstantRecentItemLike[];
  favoriteArtists: readonly FavoriteArtistRecord[];
}): SearchPersonalSignals {
  const likedTrackIds = getLikedIdSet(ctx.likedTracks);
  const personalTracks: Track[] = [];
  const seenPersonalIds = new Set<string>();

  const likedCap = Math.min(ctx.likedTracks.length, 60);
  for (let i = 0; i < likedCap; i++) {
    const t = ctx.likedTracks[i]?.track;
    if (t && !seenPersonalIds.has(t.id)) {
      seenPersonalIds.add(t.id);
      personalTracks.push(t);
    }
  }

  const playCountsByTrackId = getPlayHistoryIndex(ctx.playHistory).counts;

  const recentTrackIds = new Set<string>();
  for (let i = 0; i < ctx.recentSearchItems.length; i++) {
    const item = ctx.recentSearchItems[i]!;
    if (item.kind === 'track' && item.track) {
      recentTrackIds.add(item.track.id);
      if (personalTracks.length < 60 && !seenPersonalIds.has(item.track.id)) {
        seenPersonalIds.add(item.track.id);
        personalTracks.push(item.track);
      }
    }
  }

  const favoriteArtistKeys = getFavArtistKeySet(ctx.favoriteArtists);

  return {
    likedTrackIds,
    playCountsByTrackId,
    recentSearchQueries: ctx.recentSearches,
    recentTrackIds,
    favoriteArtistKeys,
    personalTracks,
  };
}

const LOCAL_SEARCH_STOPWORDS = new Set([
  'el', 'la', 'los', 'las', 'de', 'del', 'al', 'en', 'y', 'e', 'o', 'a',
  'un', 'una', 'unos', 'unas', 'con', 'por', 'para', 'the', 'of', 'and',
  'to', 'in', 'by', 'ft', 'feat', 'featuring',
]);

function scoreLocalTrack(
  qTokens: readonly string[],
  normQuery: string,
  track: Track
): number {
  const { normTitle, titleWords, normArtistsJoined, artistWords, albumNorm, albumWords } =
    getTrackMeta(track);

  const sigRaw = qTokens.filter((t) => !LOCAL_SEARCH_STOPWORDS.has(t));
  const evalTokens = sigRaw.length > 0 ? sigRaw : qTokens;
  if (evalTokens.length === 0) return 0;

  let longestToken = evalTokens[0]!;
  for (let i = 1; i < evalTokens.length; i++) {
    if (evalTokens[i]!.length > longestToken.length) longestToken = evalTokens[i]!;
  }

  const normTitleCore = normTitle.replace(/^(?:un|una|unos|unas|el|la|los|las|the|a|an)\s+/i, '').trim();
  const normQueryCore = normQuery.replace(/^(?:un|una|unos|unas|el|la|los|las|the|a|an)\s+/i, '').trim();
  let score = 0;
  if (normTitle === normQuery || (normQueryCore.length >= 4 && normTitleCore === normQueryCore)) {
    score += 220;
  } else if (
    (normTitle.startsWith(normQuery) && normQuery.length >= 2) ||
    (normQueryCore.length >= 4 && normTitleCore.startsWith(normQueryCore))
  ) {
    score += 130;
  }
  if (
    normArtistsJoined === normQuery ||
    track.artists.some((a) => {
      const na = fastFoldText(a.name);
      return na === normQuery || isSameArtistAliasLocal(na, normQuery);
    })
  ) {
    score += 110;
  }

  let covered = 0;
  let titleHits = 0;
  let artistHits = 0;
  let longestMatched = false;
  for (let i = 0; i < evalTokens.length; i++) {
    const tok = evalTokens[i]!;
    const tSim = scoreFuzzyTokenMatch(tok, titleWords, normTitle);
    const aSim = scoreFuzzyTokenMatch(tok, artistWords, normArtistsJoined);
    const albSim = albumNorm ? scoreFuzzyTokenMatch(tok, albumWords, albumNorm) : 0;
    const matched = tSim >= 0.68 || aSim >= 0.68 || albSim >= 0.68;
    if (tok === longestToken && matched) longestMatched = true;
    if (tSim >= 0.68) {
      titleHits++;
      score += Math.round(60 * tSim);
    } else if (tSim > 0) {
      score += Math.round(22 * tSim);
    }
    if (aSim >= 0.68) {
      artistHits++;
      score += Math.round(52 * aSim);
    } else if (aSim > 0) {
      score += Math.round(18 * aSim);
    }
    if (tSim < 0.68 && aSim < 0.68 && albSim >= 0.68) {
      score += 20;
    }
    if (matched) {
      covered++;
    }
  }

  if (covered === 0) return 0;
  if (evalTokens.length <= 2) {
    if (covered < evalTokens.length) return 0;
  } else {
    const required = Math.ceil(evalTokens.length * 0.75);
    if (covered < required || !longestMatched) return 0;
  }
  if (evalTokens.length >= 2 && titleHits >= 1 && artistHits >= 1) score += 140;
  else if (covered === evalTokens.length) score += 85;
  return score;
}

/**
 * Pure query-match score without personal affinity/like boosts so Spotlight can compare
 * instant local hits fairly against freshly fetched catalog results.
 */
export function scoreLocalTrackQueryOnly(query: string, track: Track): number {
  const trimmed = query.trim();
  const normQuery = fastFoldText(trimmed);
  const qTokens = normTokens(trimmed);
  if (!normQuery || qTokens.length === 0) return 0;
  let score = scoreLocalTrack(qTokens, normQuery, track);
  if (score <= 0) return 0;
  const hay = `${track.title} ${track.artists.map((a) => a.name).join(' ')} ${track.album?.name ?? ''}`;
  if (LOCAL_LOW_QUALITY_COVER_RE.test(hay) && !LOCAL_LOW_QUALITY_COVER_RE.test(trimmed)) {
    score -= 180;
  } else if (LOCAL_ALT_VERSION_RE.test(track.title) && !LOCAL_ALT_VERSION_RE.test(trimmed)) {
    score -= 55;
  }
  if (typeof track.popularity === 'number' && Number.isFinite(track.popularity) && track.popularity > 0) {
    score += Math.round(Math.pow(Math.min(1, track.popularity / 1_000_000), 0.72) * 80);
  }
  return Math.max(0, score);
}

export function buildInstantLocalSearchBundle(
  query: string,
  ctx: InstantSearchContext
): SearchResultBundle {
  const trimmed = query.trim();
  const normQuery = fastFoldText(trimmed);
  const qTokens = normTokens(trimmed);
  if (!normQuery || qTokens.length === 0) {
    const recs = buildSearchHomeRecommendations(ctx);
    return {
      query,
      topResult: recs.recommendedTracks[0]
        ? { kind: 'song', item: recs.recommendedTracks[0] }
        : recs.recommendedArtists[0]
          ? { kind: 'artist', item: recs.recommendedArtists[0] }
          : undefined,
      songs: recs.recommendedTracks,
      videos: [],
      artists: recs.recommendedArtists,
      albums: [],
      playlists: [],
    };
  }

  const likedIds = getLikedIdSet(ctx.likedTracks);
  const recentTrackIds = new Set<string>();
  for (let i = 0; i < ctx.recentSearchItems.length; i++) {
    const item = ctx.recentSearchItems[i]!;
    if (item.kind === 'track' && item.track) {
      recentTrackIds.add(item.track.id);
    }
  }
  const historyIdx = getPlayHistoryIndex(ctx.playHistory);
  const playCounts = historyIdx.counts;
  const favArtistKeys = getFavArtistKeySet(ctx.favoriteArtists);
  const affinityByArtist = getAffinityMap(ctx.affinityProfile);

  // Use WeakMap-cached inverted head/tail index for large collections (sub-millisecond on 10k+ tracks)
  const sortedTokens = [...qTokens].sort((a, b) => b.length - a.length);
  const tokenNeedles = buildTokenNeedles(qTokens);
  const candidatePool = new Map<string, { track: Track; originBoost: number }>();
  const considerTrack = (track: Track | undefined, originBoost: number) => {
    if (!track?.id || !track.title) return;
    if (!fastTrackMightMatch(track, tokenNeedles)) return;
    const prev = candidatePool.get(track.id);
    if (!prev || originBoost > prev.originBoost) {
      candidatePool.set(track.id, { track, originBoost });
    }
  };

  for (let i = 0; i < ctx.recentSearchItems.length; i++) {
    const item = ctx.recentSearchItems[i]!;
    if (item.kind === 'track' && item.track) considerTrack(item.track, 90);
  }
  if (ctx.likedTracks.length >= 250) {
    collectIndexedCandidates(getLikedCollectionIndex(ctx.likedTracks), sortedTokens, 95, candidatePool);
  } else {
    for (let i = 0, len = ctx.likedTracks.length; i < len; i++) {
      considerTrack(ctx.likedTracks[i]!.track, 95);
    }
  }
  if (historyIdx.uniqueTracks.length >= 250) {
    collectIndexedCandidates(getTrackArrayIndex(historyIdx.uniqueTracks), sortedTokens, 75, candidatePool);
  } else {
    for (let i = 0, len = historyIdx.uniqueTracks.length; i < len; i++) {
      considerTrack(historyIdx.uniqueTracks[i], 75);
    }
  }
  if (ctx.playlists.length > 0) {
    const totalPlaylistTracks = ctx.playlists.reduce((sum, p) => sum + p.tracks.length, 0);
    if (totalPlaylistTracks >= 250) {
      collectIndexedCandidates(getPlaylistsCollectionIndex(ctx.playlists), sortedTokens, 65, candidatePool);
    } else {
      for (let p = 0; p < ctx.playlists.length; p++) {
        const tracks = ctx.playlists[p]!.tracks;
        for (let i = 0, len = tracks.length; i < len; i++) {
          considerTrack(tracks[i], 65);
        }
      }
    }
  }
  for (let s = 0; s < ctx.homeShelves.length; s++) {
    const shelf = ctx.homeShelves[s]!;
    const sTracks = shelf.tracks;
    if (sTracks) {
      for (let i = 0; i < sTracks.length; i++) considerTrack(sTracks[i], 50);
    }
    const mixes = shelf.mixes;
    if (mixes) {
      for (let m = 0; m < mixes.length; m++) {
        const mTracks = mixes[m]!.tracks;
        if (mTracks) {
          for (let i = 0; i < mTracks.length; i++) considerTrack(mTracks[i], 45);
        }
      }
    }
  }
  if (ctx.cachedBundles) {
    for (let b = 0; b < ctx.cachedBundles.length; b++) {
      const cSongs = ctx.cachedBundles[b]!.songs;
      if (cSongs) {
        for (let i = 0; i < cSongs.length; i++) considerTrack(cSongs[i], 25);
      }
    }
  }

  const scoredSongs: Array<{ track: Track; score: number }> = [];
  for (const { track, originBoost } of candidatePool.values()) {
    const matchScore = scoreLocalTrack(qTokens, normQuery, track);
    if (matchScore <= 0) continue;
    let personalBoost = originBoost;
    if (likedIds.has(track.id)) personalBoost += 70;
    if (recentTrackIds.has(track.id)) personalBoost += 45;
    personalBoost += Math.min(60, (playCounts.get(track.id) ?? 0) * 12);
    let maxArtAff = 0;
    for (let i = 0; i < track.artists.length; i++) {
      const aKey = normalizeArtistKey(track.artists[i]!.name);
      const aff = affinityByArtist.get(aKey) ?? 0;
      const fav = favArtistKeys.has(aKey) ? 10 : 0;
      if (aff > maxArtAff) maxArtAff = aff;
      if (fav > maxArtAff) maxArtAff = fav;
    }
    personalBoost += Math.min(60, maxArtAff * 4);
    scoredSongs.push({ track, score: matchScore + personalBoost });
  }
  scoredSongs.sort((a, b) => b.score - a.score);

  const artistPool = new Map<string, { artist: ArtistSummary; originBoost: number }>();
  const addArtistCandidate = (artist: ArtistSummary | undefined, originBoost: number) => {
    if (!artist?.id || !artist.name) return;
    const key = normalizeArtistKey(artist.name) || artist.id;
    const prev = artistPool.get(key);
    if (!prev || originBoost > prev.originBoost || (!prev.artist.thumbnailUrl && artist.thumbnailUrl)) {
      artistPool.set(key, {
        artist: {
          ...artist,
          thumbnailUrl: artist.thumbnailUrl || prev?.artist.thumbnailUrl || '',
        },
        originBoost: Math.max(originBoost, prev?.originBoost ?? 0),
      });
    }
  };

  for (const item of ctx.recentSearchItems) {
    if (item.kind === 'artist' && item.artistId && item.name) {
      addArtistCandidate(
        { id: item.artistId, name: item.name, thumbnailUrl: item.thumbnailUrl ?? '' },
        105
      );
    }
  }
  for (const fa of ctx.favoriteArtists) {
    addArtistCandidate(
      { id: fa.artistId, name: fa.artistName, thumbnailUrl: fa.thumbnailUrl ?? '' },
      115
    );
  }
  for (const shelf of ctx.homeShelves) {
    for (const t of shelf.tracks ?? []) {
      const firstAr = t.artists[0];
      if (firstAr?.name) {
        addArtistCandidate(
          { id: firstAr.id ?? firstAr.name.toLowerCase(), name: firstAr.name, thumbnailUrl: t.thumbnailUrl ?? '' },
          55
        );
      }
    }
    for (const m of shelf.mixes ?? []) {
      for (const t of m.tracks ?? []) {
        const firstAr = t.artists[0];
        if (firstAr?.name) {
          addArtistCandidate(
            { id: firstAr.id ?? firstAr.name.toLowerCase(), name: firstAr.name, thumbnailUrl: t.thumbnailUrl ?? '' },
            45
          );
        }
      }
    }
  }
  for (const cached of ctx.cachedBundles ?? []) {
    for (const a of cached.artists ?? []) addArtistCandidate(a, 30);
  }

  const collapsedQuery = normQuery.replace(/[^a-z0-9]+/g, '');
  const scoredArtists: Array<{ artist: ArtistSummary; score: number }> = [];
  for (const { artist, originBoost } of artistPool.values()) {
    const normName = normalizeSearchText(artist.name);
    const collapsedName = normName.replace(/[^a-z0-9]+/g, '');
    const words = new Set(normTokens(artist.name));
    let matchScore = 0;
    if (normName === normQuery || (collapsedQuery.length >= 4 && collapsedName === collapsedQuery)) {
      matchScore = 300;
    } else if (qTokens.every((t) => words.has(t))) {
      matchScore = 240;
    } else if (normName.startsWith(normQuery) || collapsedName.startsWith(collapsedQuery)) {
      matchScore = 200;
    } else if (normName.includes(normQuery) || (collapsedQuery.length >= 4 && collapsedName.includes(collapsedQuery))) {
      matchScore = 135;
    } else if (
      qTokens.every((t) => scoreFuzzyTokenMatch(t, words, normName) >= 0.68) ||
      (collapsedQuery.length >= 4 && computeBoundedEditDistance(collapsedQuery, collapsedName, 1) <= 1)
    ) {
      matchScore = 175;
    }
    if (matchScore <= 0) continue;
    const aff = affinityByArtist.get(normalizeArtistKey(artist.name)) ?? 0;
    const fav = favArtistKeys.has(normalizeArtistKey(artist.name)) ? 100 : 0;
    scoredArtists.push({ artist, score: matchScore + originBoost + fav + Math.min(80, aff * 5) });
  }
  scoredArtists.sort((a, b) => b.score - a.score);

  const albumsPool = new Map<string, AlbumSummary>();
  for (const shelf of ctx.homeShelves) {
    for (const al of shelf.albums ?? []) albumsPool.set(al.id, al);
  }
  for (const cached of ctx.cachedBundles ?? []) {
    for (const al of cached.albums ?? []) albumsPool.set(al.id, al);
  }
  const scoredAlbums = Array.from(albumsPool.values())
    .map((album) => {
      const normTitle = normalizeSearchText(album.title);
      const words = new Set(normTokens(album.title));
      const allArtist = album.artists.map((a) => normalizeSearchText(a.name)).join(' ');
      let s = 0;
      if (normTitle === normQuery) s = 220;
      else if (qTokens.every((t) => scoreFuzzyTokenMatch(t, words, normTitle) >= 0.68 || allArtist.includes(t))) {
        s = 130;
      }
      return { album, score: s };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.album);

  const songs = scoredSongs.slice(0, 20).map((x) => x.track);
  const artists = scoredArtists.slice(0, 12).map((x) => x.artist);
  const bestSongScore = scoredSongs[0]?.score ?? -1;
  const bestArtistScore = scoredArtists[0]?.score ?? -1;
  const topResult: SearchResultBundle['topResult'] =
    bestArtistScore >= bestSongScore && artists[0]
      ? { kind: 'artist', item: artists[0] }
      : songs[0]
        ? { kind: 'song', item: songs[0] }
        : scoredAlbums[0]
          ? { kind: 'album', item: scoredAlbums[0] }
          : undefined;

  return {
    query,
    topResult,
    songs,
    videos: songs.slice(0, 4),
    artists,
    albums: scoredAlbums.slice(0, 10),
    playlists: [],
  };
}

export function parseArtistSubscribersCount(subscribersText?: string): number {
  const raw = (subscribersText ?? '').trim().toLowerCase();
  if (!raw) return 0;
  const numMatch = /(\d[\d.,\s]*)/.exec(raw);
  if (!numMatch?.[1]) return 0;
  let cleaned = numMatch[1].replace(/\s+/g, '');
  if (/\d\.\d{3}/.test(cleaned) && !cleaned.includes(',')) {
    cleaned = cleaned.replace(/\./g, '');
  } else {
    cleaned = cleaned.replace(/,/g, '.');
  }
  const val = Number.parseFloat(cleaned);
  if (!Number.isFinite(val)) return 0;
  if (/\b(?:m|millones|millions)\b/i.test(raw) || /\d\s*m\b/i.test(raw)) {
    return Math.round(val * 1_000_000);
  }
  if (/\b(?:k|mil|thousand)\b/i.test(raw)) {
    return Math.round(val * 1_000);
  }
  return Math.round(val);
}

export function preferExactArtistTopResult(
  query: string,
  bundle: Pick<SearchResultBundle, 'artists' | 'songs' | 'topResult'>,
  candidate?: SearchResultBundle['topResult']
): SearchResultBundle['topResult'] {
  const norm = (s?: string) =>
    (s ?? '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const qNorm = norm(query);
  const artists = bundle.artists ?? [];
  const songs = bundle.songs ?? [];
  if (qNorm.length >= 2) {
    const hasAnyPop = songs.some((s) => typeof s.popularity === 'number' && s.popularity > 0);
    const artistSongHits = new Map<string, number>();
    let bestExactSongPop = 0;
    for (const s of songs) {
      const isSubstantial = !hasAnyPop || (s.popularity ?? 0) >= 40_000;
      const cleanT = norm(
        (s?.title ?? '').replace(/\s*[([]\s*(?:feat\.?|ft\.?|featuring|with|con)\s+[^)\]]+[)\]]/gi, '')
      );
      if (cleanT === qNorm) {
        bestExactSongPop = Math.max(bestExactSongPop, s.popularity ?? 0);
      }
      if (!isSubstantial) continue;
      for (const ar of s.artists ?? []) {
        const aNorm = norm(ar?.name);
        if (aNorm) artistSongHits.set(aNorm, (artistSongHits.get(aNorm) ?? 0) + 1);
      }
    }

    const prefixMatches = artists
      .filter((a) => {
        const aNorm = norm(a?.name);
        return (
          aNorm !== qNorm &&
          !isSameArtistAliasLocal(aNorm, qNorm) &&
          (aNorm.startsWith(qNorm) || aNorm.split(' ').some((w) => w.startsWith(qNorm)))
        );
      })
      .sort((a, b) => {
        const sa =
          (artistSongHits.get(norm(a.name)) ?? 0) * 1000 +
          Math.log10(parseArtistSubscribersCount(a.subscribersText) + 1) * 100;
        const sb =
          (artistSongHits.get(norm(b.name)) ?? 0) * 1000 +
          Math.log10(parseArtistSubscribersCount(b.subscribersText) + 1) * 100;
        return sb - sa;
      });
    const bestPrefixArtist = prefixMatches[0];
    const bestPrefixPop = bestPrefixArtist
      ? parseArtistSubscribersCount(bestPrefixArtist.subscribersText)
      : 0;
    const bestPrefixHits = bestPrefixArtist
      ? (artistSongHits.get(norm(bestPrefixArtist.name)) ?? 0)
      : 0;

    const hasHitSongMatchingPrefix = songs.some((s) => {
      const tNorm = norm(s?.title);
      if (tNorm === qNorm && (s.popularity ?? 0) >= 50_000) return true;
      if (qNorm.length >= 4 && tNorm.startsWith(`${qNorm} `) && (s.popularity ?? 0) >= 200_000) {
        return true;
      }
      return false;
    });

    // 1. Exact or alias artist match surfaces Artist card — UNLESS it is a ghost/obscure homonym/compound collab
    const exactArtist = artists.find((a) => {
      const aNorm = norm(a?.name);
      return aNorm === qNorm || isSameArtistAliasLocal(aNorm, qNorm);
    });
    if (exactArtist) {
      const exactPop = parseArtistSubscribersCount(exactArtist.subscribersText);
      const exactHits = artistSongHits.get(norm(exactArtist.name)) ?? 0;
      const isCompoundCollab = /,|&|\bfeat\.?\b/i.test(exactArtist.name);
      const isGhostEclipsed =
        Boolean(bestPrefixArtist) &&
        bestPrefixArtist!.id !== exactArtist.id &&
        ((exactHits === 0 && exactPop < 300 && (bestPrefixPop >= 1500 || bestPrefixHits >= 2)) ||
          (exactHits <= 1 &&
            exactPop < 20_000 &&
            bestPrefixPop >= Math.max(50_000, exactPop * 25) &&
            bestPrefixHits >= exactHits) ||
          (exactPop < 20_000 && bestPrefixPop >= Math.max(200_000, exactPop * 50)));
      const candidateSongIncludesExactArtist =
        candidate?.kind === 'song' &&
        candidate.item.artists.some((a) => {
          const an = norm(a?.name);
          return an === qNorm || isSameArtistAliasLocal(an, qNorm);
        });
      const isHomonymEclipsedByFamousSong =
        candidate?.kind === 'song' &&
        !candidateSongIncludesExactArtist &&
        ((isCompoundCollab && exactPop < 25_000) ||
          (exactPop < 30_000 &&
            (bestExactSongPop >= 50_000 || (hasHitSongMatchingPrefix && bestPrefixPop < 30_000))));
      if (isHomonymEclipsedByFamousSong) {
        return candidate;
      }
      if (!isGhostEclipsed) {
        return { kind: 'artist', item: exactArtist };
      }
      if (bestPrefixArtist) {
        // Don't promote a tiny prefix artist (e.g. "Blinding Sunrise", 1660 fans) over a mega-hit song ("Blinding Lights")
        if (
          candidate?.kind === 'song' &&
          hasHitSongMatchingPrefix &&
          bestPrefixPop < 30_000 &&
          bestPrefixHits === 0
        ) {
          return candidate;
        }
        return { kind: 'artist', item: bestPrefixArtist };
      }
    }
    // 2. Strong artist prefix match promotes Artist when no exact/mega-hit prefix song title matches qNorm
    if (qNorm.length >= 3 && bestPrefixArtist) {
      const matchingHitSong = songs.find((s) => {
        const tNorm = norm(s?.title);
        if (tNorm === qNorm) return true;
        if (qNorm.length >= 4 && tNorm.startsWith(`${qNorm} `) && (s.popularity ?? 0) >= 200_000) {
          return true;
        }
        return false;
      });
      if (!matchingHitSong) {
        return { kind: 'artist', item: bestPrefixArtist };
      }
    }
  }
  return candidate ?? bundle.topResult;
}

export function mergeSearchBundles(
  local: SearchResultBundle,
  remote: SearchResultBundle
): SearchResultBundle {
  const remoteSongById = new Map<string, Track>();
  const remoteSongByKey = new Map<string, Track>();
  for (const t of remote.songs ?? []) {
    if (!t?.id) continue;
    remoteSongById.set(t.id, t);
    remoteSongByKey.set(dedupeTrackKey(t), t);
  }

  const seenSongIds = new Set<string>();
  const seenSongKeys = new Set<string>();
  const songs: Track[] = [];
  const pushSong = (t: Track) => {
    if (!t?.id || seenSongIds.has(t.id)) return;
    const key = dedupeTrackKey(t);
    if (seenSongKeys.has(key)) return;
    seenSongIds.add(t.id);
    seenSongKeys.add(key);
    songs.push(t);
  };

  // Anchor instant local hits first (upgrading artwork/album in-place from remote) so visible rows never jump
  for (const lt of local.songs ?? []) {
    if (!lt?.id) continue;
    const rt = remoteSongById.get(lt.id) ?? remoteSongByKey.get(dedupeTrackKey(lt));
    if (rt) {
      pushSong({
        ...lt,
        thumbnailUrl: rt.thumbnailUrl || lt.thumbnailUrl,
        thumbnailHighUrl: rt.thumbnailHighUrl || lt.thumbnailHighUrl || rt.thumbnailUrl || lt.thumbnailUrl,
        album: lt.album?.name ? lt.album : rt.album,
        isExplicit: lt.isExplicit || rt.isExplicit,
        ...(rt.popularity !== undefined || lt.popularity !== undefined
          ? { popularity: Math.max(rt.popularity ?? 0, lt.popularity ?? 0) || undefined }
          : {}),
      });
    } else {
      pushSong(lt);
    }
  }
  for (const rt of remote.songs ?? []) pushSong(rt);

  const remoteArtistByKey = new Map<string, ArtistSummary>();
  for (const a of remote.artists ?? []) {
    if (!a?.id || !a.name) continue;
    const key = normalizeArtistKey(a.name) || a.id;
    if (!remoteArtistByKey.has(key)) remoteArtistByKey.set(key, a);
  }

  const seenArtistKeys = new Set<string>();
  const artists: ArtistSummary[] = [];
  const pushArtist = (a: ArtistSummary) => {
    if (!a?.id || !a.name) return;
    const key = normalizeArtistKey(a.name) || a.id;
    if (seenArtistKeys.has(key)) return;
    seenArtistKeys.add(key);
    artists.push(a);
  };
  for (const la of local.artists ?? []) {
    if (!la?.name) continue;
    const key = normalizeArtistKey(la.name) || la.id;
    const ra = remoteArtistByKey.get(key);
    if (ra) {
      pushArtist({
        ...la,
        id: ra.id || la.id,
        thumbnailUrl: ra.thumbnailUrl || la.thumbnailUrl,
        subscribersText: ra.subscribersText || la.subscribersText,
      });
    } else {
      pushArtist(la);
    }
  }
  for (const ra of remote.artists ?? []) pushArtist(ra);

  const seenAlbumIds = new Set<string>();
  const albums: AlbumSummary[] = [];
  for (const al of [...(local.albums ?? []), ...(remote.albums ?? [])]) {
    if (!al?.id || seenAlbumIds.has(al.id)) continue;
    seenAlbumIds.add(al.id);
    albums.push(al);
  }

  const mergedQuery = remote.query || local.query;
  const localTop = local.topResult;
  const candidateTop = localTop
    ? localTop.kind === 'artist'
      ? {
          kind: 'artist' as const,
          item:
            artists.find(
              (a) =>
                a.id === localTop.item.id ||
                normalizeArtistKey(a.name) === normalizeArtistKey(localTop.item.name)
            ) ?? localTop.item,
        }
      : localTop.kind === 'song'
        ? {
            kind: 'song' as const,
            item:
              songs.find(
                (s) => s.id === localTop.item.id || dedupeTrackKey(s) === dedupeTrackKey(localTop.item)
              ) ?? localTop.item,
          }
        : localTop
    : remote.topResult;

  const resolvedTop = preferExactArtistTopResult(
    mergedQuery,
    { artists, songs, topResult: candidateTop },
    candidateTop
  );

  return {
    query: mergedQuery,
    topResult: resolvedTop,
    songs,
    videos: songs.slice(0, 4),
    artists,
    albums,
    playlists: remote.playlists ?? [],
  };
}

export function buildSearchHomeRecommendations(ctx: InstantSearchContext): {
  recommendedTracks: Track[];
  recommendedArtists: ArtistSummary[];
} {
  const seenTrackIds = new Set<string>();
  const seenTrackKeys = new Set<string>();
  const recommendedTracks: Track[] = [];
  const pushTrack = (t: Track | undefined) => {
    if (!t?.id || !t.title || seenTrackIds.has(t.id)) return;
    const key = dedupeTrackKey(t);
    if (seenTrackKeys.has(key)) return;
    seenTrackIds.add(t.id);
    seenTrackKeys.add(key);
    recommendedTracks.push(t);
  };

  // Prioritize personalized home shelves ("Recomendado para ti", "Descubre lo Nuevo", "Daily Mix")
  const prioritizedShelves = [...ctx.homeShelves].sort((a, b) => {
    const scoreTitle = (t: string) =>
      /recomendado/i.test(t) ? 3 : /descubre|mix|reciente|para ti/i.test(t) ? 2 : 1;
    return scoreTitle(b.title) - scoreTitle(a.title);
  });
  for (const shelf of prioritizedShelves) {
    for (const t of (shelf.tracks ?? []).slice(0, 4)) pushTrack(t);
    for (const mix of (shelf.mixes ?? []).slice(0, 2)) {
      for (const t of (mix.tracks ?? []).slice(0, 3)) pushTrack(t);
    }
    if (recommendedTracks.length >= 10) break;
  }
  for (const liked of ctx.likedTracks) {
    pushTrack(liked.track);
    if (recommendedTracks.length >= 12) break;
  }
  for (const pl of ctx.playlists) {
    for (const t of pl.tracks) {
      pushTrack(t);
      if (recommendedTracks.length >= 12) break;
    }
    if (recommendedTracks.length >= 12) break;
  }

  // Personalized artists (Favorites first, then top affinity & shelf track artists with art)
  const seenArtistKeys = new Set<string>();
  const recommendedArtists: ArtistSummary[] = [];
  const artLookup = new Map<string, ArtistSummary>();
  const recordTrackArtist = (t: Track) => {
    for (const a of t.artists) {
      const k = normalizeArtistKey(a.name);
      if (k && t.thumbnailUrl && !artLookup.has(k)) {
        artLookup.set(k, {
          id: a.id ?? k,
          name: a.name,
          thumbnailUrl: t.thumbnailUrl,
        });
      }
    }
  };
  for (const shelf of ctx.homeShelves) {
    for (const t of shelf.tracks ?? []) recordTrackArtist(t);
    for (const m of shelf.mixes ?? []) {
      for (const t of m.tracks ?? []) recordTrackArtist(t);
    }
  }
  const likedCap = Math.min(ctx.likedTracks.length, 150);
  for (let i = 0; i < likedCap && artLookup.size < 40; i++) {
    const t = ctx.likedTracks[i]?.track;
    if (t) recordTrackArtist(t);
  }
  for (const item of ctx.recentSearchItems) {
    if (item.kind === 'artist' && item.name && item.thumbnailUrl) {
      const k = normalizeArtistKey(item.name);
      if (k && !artLookup.has(k)) {
        artLookup.set(k, {
          id: item.artistId ?? k,
          name: item.name,
          thumbnailUrl: item.thumbnailUrl,
        });
      }
    }
  }

  const pushArtist = (a: ArtistSummary | undefined) => {
    if (!a?.name) return;
    const k = normalizeArtistKey(a.name);
    if (!k || seenArtistKeys.has(k)) return;
    seenArtistKeys.add(k);
    const enriched = artLookup.get(k);
    recommendedArtists.push({
      id: a.id || enriched?.id || k,
      name: a.name,
      thumbnailUrl: a.thumbnailUrl || enriched?.thumbnailUrl || '',
      subscribersText: a.subscribersText ?? enriched?.subscribersText,
    });
  };

  for (const fa of ctx.favoriteArtists) {
    pushArtist({
      id: fa.artistId,
      name: fa.artistName,
      thumbnailUrl: fa.thumbnailUrl ?? '',
      subscribersText: 'Artista favorito',
    });
  }
  for (const rec of ctx.affinityProfile) {
    const k = normalizeArtistKey(rec.artistKey);
    const hit = artLookup.get(k);
    if (hit) {
      pushArtist({ ...hit, subscribersText: hit.subscribersText ?? 'Para ti' });
    }
  }
  for (const art of artLookup.values()) {
    pushArtist(art);
    if (recommendedArtists.length >= 10) break;
  }

  return {
    recommendedTracks: recommendedTracks.slice(0, 10),
    recommendedArtists: recommendedArtists.slice(0, 10),
  };
}
