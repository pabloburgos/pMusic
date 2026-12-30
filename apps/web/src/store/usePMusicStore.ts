import { create } from 'zustand';
import type { ProfileLookupResult, WrappedListenEvent } from '@pmusic/core';
import type { SelectableCollectionItem } from '../components/TrackMarqueeSelector.tsx';
import {
  clearOfflineCovers,
  deleteOfflineCover,
  hydrateOfflineCoversMemory,
  saveOfflineCover,
  trimOfflineCoversMemory,
} from '../utils/offline-covers.ts';
import {
  DESCUBRE_ALGO_VERSION,
  DETAIL_STALE_REFRESH_MS,
  applySyncedMixesToShelves,
  evolveDailyPlaylistForNewDay,
  getLocalDayKey,
  getRollingDaysAgoIso,
  hasHealthyDailyMixes,
  isDailyEditorialLockedForToday,
  mergeCloudEditorialMixes,
  mergeIncrementalDescubrePool,
  mergeProtectedEditorialShelves,
  readPersistedAlbumCache,
  readPersistedArtistCache,
  readSyncedEditorialMixes,
  toCompactSyncedTrack,
  writePersistedAlbumCache,
  writePersistedArtistCache,
  writeSyncedEditorialMixes,
  type SyncedEditorialMixesState,
} from '../utils/editorial-cache.ts';
import {
  canonicalizeBannerCoverUrls,
  hydrateDailyMixBannerCacheFromDb,
  prewarmDailyMixBannersInBackground,
} from '../utils/daily-mix-banner-cache.ts';
import { optimizeArtworkUrl, setDataSaverMode, upgradeCoverUrlToHd } from '../utils/image-opt.ts';
import { pickRandomCollageCovers } from '../utils/playlist-artwork.ts';
import { areTracksDuplicate, findPlaylistDuplicates } from '../utils/playlist-tools.ts';
import {
  buildInstantLocalSearchBundle,
  buildPersonalSearchSignals,
  mergeSearchBundles,
  preferExactArtistTopResult,
  scoreLocalTrackQueryOnly,
} from '../utils/instant-search.ts';
import {
  areReleaseNotificationsSameRelease,
  buildCanonicalReleaseDedupKeys,
  checkArtistNewReleases,
  dedupeReleaseNotifications,
  extractPriorityArtists,
  loadReleaseNotificationsState,
  saveReleaseNotificationsState,
  type ReleaseNotificationItem,
} from '../utils/release-notifications.ts';

const WIFI_ONLY_STORAGE_KEY = 'pmusic.offline.wifiOnly';
const AUTO_OFFLINE_PLAYLISTS_KEY = 'pmusic.offline.autoPlaylists';
let hiddenCoverTrimTimer: ReturnType<typeof setTimeout> | null = null;

function readWifiOnlyDownloadsPref(): boolean {
  try {
    return (
      typeof localStorage !== 'undefined' &&
      localStorage.getItem(WIFI_ONLY_STORAGE_KEY) === '1'
    );
  } catch {
    return false;
  }
}

function readOfflineAutoPlaylistIds(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(AUTO_OFFLINE_PLAYLISTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string' && id.length > 0)
      : [];
  } catch {
    return [];
  }
}

function writeOfflineAutoPlaylistIds(ids: string[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AUTO_OFFLINE_PLAYLISTS_KEY, JSON.stringify(ids));
    }
  } catch {
    // ignore storage errors
  }
}

const OFFLINE_TRACK_META_KEY = 'pmusic_offline_track_meta_v1';

function readOfflineTrackMeta(): Record<string, Track> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(OFFLINE_TRACK_META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, Track>) : {};
  } catch {
    return {};
  }
}

function writeOfflineTrackMeta(map: Record<string, Track>): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(OFFLINE_TRACK_META_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore storage quota errors
  }
}

const STREAM_QUALITY_STORAGE_KEY = 'pmusic_stream_quality_v1';
const FAST_START_MODE_STORAGE_KEY = 'pmusic_fast_start_mode_v1';
const DOWNLOAD_QUALITY_STORAGE_KEY = 'pmusic_download_quality_v1';
const GDRIVE_CONFIG_STORAGE_KEY = 'pmusic_gdrive_config_v1';
const GDRIVE_INDEX_STORAGE_KEY = 'pmusic_gdrive_index_v2';
const GDRIVE_INDEX_LEGACY_STORAGE_KEY = 'pmusic_gdrive_index_v1';
const GDRIVE_INDEX_SYNCED_AT_KEY = 'pmusic_gdrive_index_synced_at_v1';
const OFFLINE_QUALITY_MAP_KEY = 'pmusic_offline_quality_map_v1';

interface GDriveFlacConfigStored {
  enabled: boolean;
  folderId: string;
  apiKey: string;
}

function readStreamQualityPref(): AudioStreamQuality {
  try {
    if (typeof localStorage === 'undefined') return 'auto';
    const raw = localStorage.getItem(STREAM_QUALITY_STORAGE_KEY);
    if (
      raw === 'lossless' ||
      raw === 'auto' ||
      raw === 'high' ||
      raw === 'medium' ||
      raw === 'low'
    ) {
      return raw;
    }
  } catch {
    // ignore
  }
  return 'auto';
}

function writeStreamQualityPref(q: AudioStreamQuality): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STREAM_QUALITY_STORAGE_KEY, q);
    }
  } catch {
    // ignore
  }
}

function readFastStartModePref(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(FAST_START_MODE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeFastStartModePref(enabled: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(FAST_START_MODE_STORAGE_KEY, enabled ? 'true' : 'false');
    }
  } catch {
    // ignore
  }
}

function readDownloadQualityPref(): AudioDownloadQuality {
  try {
    if (typeof localStorage === 'undefined') return 'high';
    const raw = localStorage.getItem(DOWNLOAD_QUALITY_STORAGE_KEY);
    if (raw === 'lossless' || raw === 'high' || raw === 'medium' || raw === 'low') {
      return raw;
    }
  } catch {
    // ignore
  }
  return 'high';
}

function writeDownloadQualityPref(q: AudioDownloadQuality): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DOWNLOAD_QUALITY_STORAGE_KEY, q);
    }
  } catch {
    // ignore
  }
}

function readGdriveConfigPref(): GDriveFlacConfigStored {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(GDRIVE_CONFIG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GDriveFlacConfigStored>;
        return {
          enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
          folderId:
            typeof parsed.folderId === 'string' && parsed.folderId.trim()
              ? parsed.folderId.trim()
              : DEFAULT_GDRIVE_FLAC_FOLDER_ID,
          apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
        };
      }
    }
  } catch {
    // ignore
  }
  return {
    enabled: true,
    folderId: DEFAULT_GDRIVE_FLAC_FOLDER_ID,
    apiKey: '',
  };
}

function writeGdriveConfigPref(cfg: GDriveFlacConfigStored): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(GDRIVE_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
    }
  } catch {
    // ignore
  }
}

function readGdriveIndexCache(): DriveFlacEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw =
      localStorage.getItem(GDRIVE_INDEX_STORAGE_KEY) ??
      localStorage.getItem(GDRIVE_INDEX_LEGACY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as DriveFlacEntry[]) : [];
  } catch {
    return [];
  }
}

function readGdriveIndexSyncedAt(): number {
  try {
    if (typeof localStorage === 'undefined') return 0;
    const raw = Number(localStorage.getItem(GDRIVE_INDEX_SYNCED_AT_KEY) ?? 0);
    return Number.isFinite(raw) ? raw : 0;
  } catch {
    return 0;
  }
}

function writeGdriveIndexSyncedAt(ts: number): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(GDRIVE_INDEX_SYNCED_AT_KEY, String(ts));
    }
  } catch {
    // ignore
  }
}

function writeGdriveIndexCache(entries: DriveFlacEntry[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(GDRIVE_INDEX_STORAGE_KEY, JSON.stringify(entries));
    }
  } catch {
    // ignore
  }
}

function readOfflineQualityMap(): Record<string, AudioPlaybackQualityInfo> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(OFFLINE_QUALITY_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, AudioPlaybackQualityInfo>)
      : {};
  } catch {
    return {};
  }
}

function writeOfflineQualityMap(map: Record<string, AudioPlaybackQualityInfo>): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(OFFLINE_QUALITY_MAP_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore
  }
}

import {
  DEFAULT_GDRIVE_FLAC_FOLDER_ID,
  buildDriveFlacQualityInfo,
  extractGoogleDriveFolderId,
  listGoogleDriveFlacFiles,
  listPublicSharedDriveFlacFiles,
  matchTrackToDriveFlac,
  parseFlacStreamInfoHeader,
  probeGoogleDriveFlacMetadata,
  type DriveFlacEntry,
} from '../services/google-drive-flac.ts';
import {
  getNetworkSpeedTier,
  isMeteredOrCellularNetwork,
  recordStreamLoadTelemetry,
  resolveEffectiveStreamQuality,
  type ConcreteStreamQuality,
} from '../utils/network-quality.ts';
import {
  DEFAULT_DJ_MODE_CONFIG,
  DEFAULT_SAFE_CROSSFADE_CONFIG,
  DEFAULT_SPANISH_URBAN_SEEDS,
  DEFAULT_USER_EQ_CONFIG,
  USER_EQ_PRESET_MAP,
  type AlbumDetail,
  type AlbumSummary,
  type ArtistAffinityRecord,
  type ArtistDetail,
  type ArtistSummary,
  type AudioAnalyserData,
  type AudioDownloadQuality,
  type AudioEngineState,
  type AudioPlaybackQualityInfo,
  type AudioStreamQuality,
  type AutocompleteSuggestion,
  type DeckId,
  type DeckTransitionPlan,
  type DevicePresenceState,
  type DiscordRpcStatus,
  type DjFxToggles,
  type DjModeConfig,
  type DjSessionStyle,
  type DjTransitionType,
  type FavoriteArtistRecord,
  type HomeEditorialShelf,
  type ImportProgressEvent,
  type LikedTrackRecord,
  type LyricsDocument,
  type OfflineAudioEntry,
  type PlaybackTransferSnapshot,
  type PlayHistoryRecord,
  type PlaylistDetail,
  type PlaylistImportResult,
  type PlaylistRecord,
  type SafeCrossfadeConfig,
  type SearchResultBundle,
  type SeedArtistConfig,
  type SyncAuthState,
  type SyncMode,
  type TopResultMatch,
  type Track,
  type TrackAnalysis,
  type TrackCredits,
  type UserEqBandsDb,
  type UserEqConfig,
  type UserEqPresetId,
  type UserProfile,
} from '@pmusic/core';
import {
  appendLocalWrappedEvent,
  buildWrappedListenEvent,
  computePeriodTopStats,
  computeWrappedSummary,
  isWrappedSeason,
  loadLocalWrappedEvents,
  mergeWrappedEvents,
  type PeriodTopStats,
  type TopStatsWindow,
  type WrappedSummary,
} from '../lib/wrapped-stats.ts';
import {
  computeRecapSummary,
  fuseRecapListenEvents,
  splitArtistCreditsForRecap,
  type RecapPeriod,
  type RecapSummary,
} from '../lib/recap-stats.ts';
import {
  buildCompactAccountTasteProfile,
  mergeAccountTasteProfiles,
  normalizePlaylistStatKey,
  type AccountTasteProfile,
  type PlaylistPlayStat,
} from '../lib/taste-sync.ts';
import {
  FALLBACK_ALBUMS,
  FALLBACK_ARTISTS,
  FALLBACK_PLAYLISTS,
  FALLBACK_TRACKS,
  HttpProxyMusicProvider,
  LrcParser,
  LrclibLyricsProvider,
  PlaylistImporter,
} from '@pmusic/providers';
import {
  DjCuePlanner,
  DualDeckAudioEngine,
  MediaSessionController,
} from '@pmusic/audio-engine';
import {
  RecommendationEngine,
  type SearchPersonalSignals,
} from '@pmusic/recommendations';
import {
  computeBlockReorderedTracks,
  LibraryStore,
  SyncEngine,
  type SavedAccountSlot,
} from '@pmusic/sync';
import {
  addTrackToSharedPlaylist,
  buildCurated100Blend,
  computeBlendScoreAndTracks,
  createJamSession,
  createSharedPlaylist,
  deleteOrLeaveSharedPlaylist,
  ensureOwnProfileExists,
  fetchActiveHostJamSession,
  fetchFriendPublicProfile,
  fetchJamRequests,
  fetchPublicJamRequests,
  fetchPublicJamSession,
  fetchSharedPlaylistByCode,
  getAnonSupabaseClient,
  inviteMemberToSharedPlaylist,
  isJamQueueOpRequest,
  isJamSessionIdleExpired,
  joinSharedPlaylistByCode,
  listAllRecentDirectMessages,
  listDirectMessagesWithFriend,
  listFriendships,
  listSharedPlaylists,
  listActiveGlobalJamSessions,
  markDirectMessagesRead,
  mergeJamParticipants,
  publishOrUpdateSharedPlaylistLink,
  type JamParticipant,
  removeTrackFromSharedPlaylist,
  respondFriendRequest,
  searchPublicCatalog,
  sendDirectMessage,
  sendFriendRequest,
  stampTrackAddedBy,
  submitPublicJamPlaybackOp,
  submitPublicJamQueueOp,
  submitPublicJamRequest,
  subscribeDirectMessages,
  subscribeGlobalActiveJams,
  syncOwnPublicProfileSnapshot,
  extractJamSyncMeta,
  updateJamRequestStatus,
  updateJamSessionState,
  type DirectMessagePayload,
  type DirectMessageRecord,
  type DirectMessageType,
  type FriendListeningActivity,
  type FriendPublicProfile,
  type FriendRecord,
  type JamQueueOpPayload,
  type JamRequestRecord,
  type JamSessionRecord,
  type PublicPlaylistSummary,
  type SharedPlaylistRecord,
  type TrackAdderIdentity,
} from '../services/social-service.ts';
import {
  clearDesktopAuthState,
  clearNativeAppNotifications,
  consumeDesktopPendingAuthCallback,
  createResilientSupabaseFetch,
  defaultPlatformBridge,
  downloadNativeAndroidOffline,
  getCachedTauriApiBaseUrl,
  getDesktopTrayPrefs,
  isAndroidAppAssetsHost,
  isDesktopRuntime,
  isElectronDesktopRuntime,
  isTauriDesktopRuntime,
  openExternalUrl,
  readDesktopPrefsFile,
  readDesktopVaultItem,
  setDesktopTrayPrefs,
  showNativeReleaseNotification,
  startDesktopOAuthLoopback,
  syncAndroidReleaseArtists,
  waitForLocalApiReady,
  trimOfflineAudioMemory,
  writeDesktopPrefsFile,
  writeDesktopVaultItem,
} from '../platform/web-bridge.ts';
import {
  applyAmbientPaletteFromCover,
  getActiveAmbientTrackKey,
  prebakeMobileBackdrop,
  prefetchAmbientPaletteFromCover,
  prefetchSharedCorsCoverImage,
  trimBackdropMemoryCaches,
} from '../utils/cover-color.ts';
import {
  applyAccentOverride,
  applyPMusicTheme,
  normalizeThemeId,
  type PMusicAccentPresetId,
  type PMusicPlayerBarStyle,
  type PMusicThemeId,
} from '../utils/themes.ts';

export type MainNavTab = 'Inicio' | 'Explorar' | 'Buscar' | 'Biblioteca' | 'Social';
export type SocialSubTab = 'jam' | 'amigos' | 'mensajes' | 'compartidas' | 'top';
export type NowPlayingSubTab = 'Portada' | 'Letras' | 'Cola';
export type SearchScopeTab = 'Todo' | 'Canciones' | 'Artistas' | 'Álbumes' | 'Playlists';
export type LibraryCategoryTab =
  | 'Todo'
  | 'Playlists'
  | 'Álbumes'
  | 'Artistas'
  | 'Me gusta'
  | 'Descargas'
  | 'Historial';
export type OfflineDownloadStatus = 'idle' | 'downloading' | 'downloaded' | 'error';
export type PMusicSurfaceStyle = 'liquid-glass' | 'frosted-glass' | 'simple';

function applySurfaceStyleClasses(style: PMusicSurfaceStyle): void {
  if (typeof document === 'undefined') return;
  const cls = document.documentElement.classList;
  cls.remove('pm-surface-balloon');
  cls.toggle('pm-surface-liquid', style === 'liquid-glass');
  cls.toggle('pm-surface-frosted', style === 'frosted-glass');
  cls.toggle('pm-surface-simple', style === 'simple');
  cls.toggle('pm-liquid-glass-all', style === 'liquid-glass');
  cls.toggle('pm-solid-modern', style === 'simple');
  cls.toggle('pm-reduced-transparency', style === 'simple');
}

export type RecentSearchItem =
  | { kind: 'track'; id: string; track: Track; addedAtMs: number }
  | {
      kind: 'artist';
      id: string;
      artistId: string;
      name: string;
      thumbnailUrl: string;
      addedAtMs: number;
    };

const RECENT_SEARCH_ITEMS_STORAGE_KEY = 'pmusic_recent_search_items_v1';
const CLIENT_SEARCH_CACHE_TTL_MS = 10 * 60_000;
const clientSearchCache = new Map<
  string,
  { at: number; bundle: SearchResultBundle; best?: TopResultMatch; suggestions: AutocompleteSuggestion[] }
>();
let activeSearchAbort: AbortController | null = null;

function buildDefaultRecentSearchItems(): RecentSearchItem[] {
  const now = Date.now();
  const trackItems: RecentSearchItem[] = FALLBACK_TRACKS.slice(0, 4).map((track, idx) => ({
    kind: 'track',
    id: `track:${track.id}`,
    track,
    addedAtMs: now - idx * 60_000,
  }));
  const firstArtist = FALLBACK_ARTISTS[0];
  if (firstArtist) {
    trackItems.splice(1, 0, {
      kind: 'artist',
      id: `artist:${firstArtist.id}`,
      artistId: firstArtist.id,
      name: firstArtist.name,
      thumbnailUrl: firstArtist.thumbnailUrl,
      addedAtMs: now - 30_000,
    });
  }
  return trackItems;
}

function persistRecentSearchItems(items: RecentSearchItem[]): void {
  void defaultPlatformBridge.preferencesStorage
    .setItem(RECENT_SEARCH_ITEMS_STORAGE_KEY, JSON.stringify(items))
    .catch(() => {});
}

export type ActiveDetailView =
  | { kind: 'artist'; data: ArtistDetail; isLoading?: boolean; transitionKey?: string }
  | { kind: 'album'; data: AlbumDetail; isLoading?: boolean; transitionKey?: string }
  | { kind: 'playlist'; data: PlaylistDetail; isLoading?: boolean }
  | { kind: 'local_playlist'; playlistId: string }
  | { kind: 'shared_playlist'; sharedId: string }
  | { kind: 'friend_profile'; userId: string }
  | {
      kind: 'friend_playlist';
      playlist: PublicPlaylistSummary;
      ownerUsername: string;
      ownerDisplayName: string;
    }
  | null;

export interface NavHistoryEntry {
  tab: MainNavTab;
  detailView: ActiveDetailView;
}

function navDetailSignature(v: ActiveDetailView): string {
  if (!v) return 'none';
  if (v.kind === 'artist') return `artist:${v.data.artist.id}`;
  if (v.kind === 'album') return `album:${v.data.album.id}`;
  if (v.kind === 'playlist') return `playlist:${v.data.playlist.id}`;
  if (v.kind === 'local_playlist') return `local:${v.playlistId}`;
  if (v.kind === 'shared_playlist') return `shared:${v.sharedId}`;
  if (v.kind === 'friend_profile') return `friend:${v.userId}`;
  return `friend_pl:${v.playlist.id}`;
}

function buildNavPatch(
  s: { navHistory: NavHistoryEntry[]; navHistoryIndex: number },
  tab: MainNavTab,
  detailView: ActiveDetailView
) {
  const nextEntry: NavHistoryEntry = { tab, detailView };
  const cur = s.navHistory[s.navHistoryIndex];
  const curSig = cur ? `${cur.tab}::${navDetailSignature(cur.detailView)}` : '';
  const nextSig = `${tab}::${navDetailSignature(detailView)}`;
  if (cur && curSig === nextSig) {
    const updated = s.navHistory.slice();
    updated[s.navHistoryIndex] = nextEntry;
    return {
      navHistory: updated,
      navHistoryIndex: s.navHistoryIndex,
      canGoBack: s.navHistoryIndex > 0,
      canGoForward: s.navHistoryIndex < updated.length - 1,
    };
  }
  const base = s.navHistory.slice(0, s.navHistoryIndex + 1);
  const nextHistory = [...base, nextEntry].slice(-14);
  const nextIndex = nextHistory.length - 1;
  return {
    navHistory: nextHistory,
    navHistoryIndex: nextIndex,
    canGoBack: nextIndex > 0,
    canGoForward: false,
    selectedTrackIds: [] as string[],
    selectedTrackItems: [] as Track[],
    selectedCollections: [] as SelectableCollectionItem[],
    lastSelectedAnchorId: null,
    selectedPlaylistId: detailView?.kind === 'local_playlist' ? detailView.playlistId : null,
  };
}

function replaceCurrentNavEntry(
  s: { navHistory: NavHistoryEntry[]; navHistoryIndex: number },
  tab: MainNavTab,
  detailView: ActiveDetailView
) {
  const updated = s.navHistory.slice();
  if (updated.length === 0) {
    updated.push({ tab, detailView });
    return {
      navHistory: updated,
      navHistoryIndex: 0,
      canGoBack: false,
      canGoForward: false,
    };
  }
  const idx = Math.max(0, Math.min(updated.length - 1, s.navHistoryIndex));
  updated[idx] = { tab, detailView };
  return {
    navHistory: updated,
    navHistoryIndex: idx,
    canGoBack: idx > 0,
    canGoForward: idx < updated.length - 1,
  };
}

const PLAYLIST_ORDER_STORAGE_KEY = 'pmusic_playlist_order_v1';

function readSavedPlaylistOrder(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(PLAYLIST_ORDER_STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeSavedPlaylistOrder(ids: string[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PLAYLIST_ORDER_STORAGE_KEY, JSON.stringify(ids));
    }
  } catch {
    // ignore storage errors
  }
}

function sortPlaylistsWithSavedOrder(list: PlaylistRecord[]): PlaylistRecord[] {
  const order = readSavedPlaylistOrder();
  if (order.length === 0) return list;
  const rank = new Map<string, number>();
  order.forEach((id, idx) => rank.set(id, idx));
  return list.slice().sort((a, b) => {
    const ra = rank.get(a.id);
    const rb = rank.get(b.id);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return 0;
  });
}

function getOrderedPlaylists(): PlaylistRecord[] {
  return sortPlaylistsWithSavedOrder(libraryStore.getPlaylists());
}

const DETAIL_CLIENT_CACHE_TTL_MS = 15 * 60_000;
const artistClientCache = new Map<string, { at: number; data: ArtistDetail }>();
const albumClientCache = new Map<string, { at: number; data: AlbumDetail }>();
const playlistClientCache = new Map<string, { at: number; data: PlaylistDetail }>();
const inFlightArtistPrefetch = new Set<string>();
const inFlightAlbumPrefetch = new Set<string>();
const inFlightPlaylistPrefetch = new Set<string>();
let detailRequestSeq = 0;

const STREAM_PREFETCH_TTL_MS = 5 * 60_000;
const prefetchedStreamMap = new Map<string, number>();
const inFlightStreamPrefetch = new Set<string>();
let hoverStreamPrefetchTimer: ReturnType<typeof setTimeout> | null = null;
let hoverStreamPrefetchTrackId: string | null = null;

interface MemoizedPersonalSignalsEntry {
  likedTracks: readonly LikedTrackRecord[];
  likedLen: number;
  playHistory: readonly PlayHistoryRecord[];
  historyLen: number;
  recentSearches: readonly string[];
  recentSearchesLen: number;
  recentSearchItems: readonly RecentSearchItem[];
  recentItemsLen: number;
  favoriteArtists: readonly FavoriteArtistRecord[];
  favoriteArtistsLen: number;
  signals: SearchPersonalSignals;
}
let memoizedPersonalSignals: MemoizedPersonalSignalsEntry | null = null;

export function getMemoizedPersonalSearchSignals(ctx: {
  likedTracks: readonly LikedTrackRecord[];
  playHistory: readonly PlayHistoryRecord[];
  recentSearches: readonly string[];
  recentSearchItems: readonly RecentSearchItem[];
  favoriteArtists: readonly FavoriteArtistRecord[];
}): SearchPersonalSignals {
  if (
    memoizedPersonalSignals &&
    memoizedPersonalSignals.likedTracks === ctx.likedTracks &&
    memoizedPersonalSignals.likedLen === ctx.likedTracks.length &&
    memoizedPersonalSignals.playHistory === ctx.playHistory &&
    memoizedPersonalSignals.historyLen === ctx.playHistory.length &&
    memoizedPersonalSignals.recentSearches === ctx.recentSearches &&
    memoizedPersonalSignals.recentSearchesLen === ctx.recentSearches.length &&
    memoizedPersonalSignals.recentSearchItems === ctx.recentSearchItems &&
    memoizedPersonalSignals.recentItemsLen === ctx.recentSearchItems.length &&
    memoizedPersonalSignals.favoriteArtists === ctx.favoriteArtists &&
    memoizedPersonalSignals.favoriteArtistsLen === ctx.favoriteArtists.length
  ) {
    return memoizedPersonalSignals.signals;
  }
  const signals = buildPersonalSearchSignals(ctx);
  memoizedPersonalSignals = {
    likedTracks: ctx.likedTracks,
    likedLen: ctx.likedTracks.length,
    playHistory: ctx.playHistory,
    historyLen: ctx.playHistory.length,
    recentSearches: ctx.recentSearches,
    recentSearchesLen: ctx.recentSearches.length,
    recentSearchItems: ctx.recentSearchItems,
    recentItemsLen: ctx.recentSearchItems.length,
    favoriteArtists: ctx.favoriteArtists,
    favoriteArtistsLen: ctx.favoriteArtists.length,
    signals,
  };
  return signals;
}

const EXPLORE_CACHE_STORAGE_KEY = 'pmusic_explore_cache_v1';
const EXPLORE_CACHE_TTL_MS = 10 * 60_000;
interface CachedExploreEntry {
  at: number;
  similarTracks: Track[];
  emergingArtists: ArtistSummary[];
}

function readExploreCache(): CachedExploreEntry | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(EXPLORE_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedExploreEntry> | null;
    if (
      !parsed ||
      !Array.isArray(parsed.similarTracks) ||
      !Array.isArray(parsed.emergingArtists)
    ) {
      return null;
    }
    return {
      at: typeof parsed.at === 'number' ? parsed.at : 0,
      similarTracks: parsed.similarTracks,
      emergingArtists: parsed.emergingArtists,
    };
  } catch {
    return null;
  }
}

function writeExploreCache(similarTracks: Track[], emergingArtists: ArtistSummary[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const entry: CachedExploreEntry = {
      at: Date.now(),
      similarTracks: similarTracks.slice(0, 12),
      emergingArtists: emergingArtists.slice(0, 12),
    };
    localStorage.setItem(EXPLORE_CACHE_STORAGE_KEY, JSON.stringify(entry));
  } catch {
    // ignore storage quota errors
  }
}

function readClientCache<T>(map: Map<string, { at: number; data: T }>, key: string): T | null {
  const hit = map.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at >= DETAIL_CLIENT_CACHE_TTL_MS) {
    map.delete(key);
    return null;
  }
  return hit.data;
}

function trimMapToMax<K, V>(map: Map<K, V>, maxEntries: number): void {
  while (map.size > maxEntries) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

function writeClientCache<T>(
  map: Map<string, { at: number; data: T }>,
  key: string,
  data: T,
  maxEntries = 6
): void {
  map.delete(key);
  map.set(key, { at: Date.now(), data });
  trimMapToMax(map, maxEntries);
}

function notifySidecarTrimMemory(): void {
  if (typeof fetch !== 'function' || !isTauriDesktopRuntime()) return;
  const apiBase = (getCachedTauriApiBaseUrl() || 'http://127.0.0.1:47820').replace(/\/+$/, '');
  void fetch(`${apiBase}/api/internal/trim-memory`, { method: 'POST' }).catch(() => {});
}

function performSoftMemoryTrim(
  currentTrackId?: string,
  nextTrackId?: string
): void {
  trimBackdropMemoryCaches(false);
  trimOfflineCoversMemory(14);
  trimMapToMax(artistClientCache, 3);
  trimMapToMax(albumClientCache, 3);
  trimMapToMax(playlistClientCache, 3);
  trimMapToMax(clientSearchCache, 4);
  trimMapToMax(prefetchedStreamMap, 6);
  const keepIds = [currentTrackId, nextTrackId].filter((id): id is string => Boolean(id));
  trimOfflineAudioMemory(keepIds);
  audioEngine.releaseInactiveDeckMemory();
}

function performDeepBackgroundMemoryFlush(
  currentTrackId?: string,
  nextTrackId?: string
): void {
  trimBackdropMemoryCaches(true);
  trimOfflineCoversMemory(0);
  artistClientCache.clear();
  albumClientCache.clear();
  playlistClientCache.clear();
  clientSearchCache.clear();
  prefetchedStreamMap.clear();
  const keepIds = [currentTrackId, nextTrackId].filter((id): id is string => Boolean(id));
  trimOfflineAudioMemory(keepIds);
  audioEngine.releaseInactiveDeckMemory();
  notifySidecarTrimMemory();
}

// Instantiate domain services once
const musicProvider = new HttpProxyMusicProvider({
  platformBridge: defaultPlatformBridge,
});
const lrcParser = new LrcParser();
const lyricsProvider = new LrclibLyricsProvider({
  parser: lrcParser,
  musicProvider,
});
const playlistImporter = new PlaylistImporter({
  musicProvider,
  getApiBaseUrl: () => defaultPlatformBridge.getApiBaseUrl(),
  getAuthHeaders: () => defaultPlatformBridge.getAuthHeaders(),
});
const libraryStore = new LibraryStore(defaultPlatformBridge.preferencesStorage);

const DEFAULT_USER_SUPABASE_URL = 'https://zlaxnxkfwngmwqnqnqtu.supabase.co';
const DEFAULT_USER_SUPABASE_KEY = 'sb_publishable_FksjG7J-ZnFPpsT07uLg3g_kzCzgBdJ';
const envMeta = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
const resolvedSupabaseUrl = envMeta.VITE_SUPABASE_URL ?? DEFAULT_USER_SUPABASE_URL;
const resolvedSupabaseKey = envMeta.VITE_SUPABASE_ANON_KEY ?? DEFAULT_USER_SUPABASE_KEY;

const syncEngine = new SyncEngine({
  supabaseUrl: resolvedSupabaseUrl,
  supabaseAnonKey: resolvedSupabaseKey,
  preferencesStorage: defaultPlatformBridge.preferencesStorage,
  libraryStore,
  customFetch: createResilientSupabaseFetch(),
});

export function getSyncSupabaseClient() {
  return syncEngine.getSupabaseClient();
}

const recommendationEngine = new RecommendationEngine({
  musicProvider,
  storage: {
    loadAffinities: async () => libraryStore.getAffinities(),
    saveAffinities: async (recs) => libraryStore.setAffinities(recs),
    loadHistory: async () => libraryStore.getPlayHistory(),
    saveHistory: async (recs) => libraryStore.setPlayHistory(recs),
  },
});

let currentStreamQualityPref: AudioStreamQuality = readStreamQualityPref();
let currentDownloadQualityPref: AudioDownloadQuality = readDownloadQualityPref();
let currentGdriveConfigPref: GDriveFlacConfigStored = readGdriveConfigPref();
let currentGdriveIndex: DriveFlacEntry[] = readGdriveIndexCache();
let currentGdriveAccessToken: string | null = null;
let gdriveIndexSyncPromise: Promise<number> | null = null;
let offlineQualityMapCache: Record<string, AudioPlaybackQualityInfo> = readOfflineQualityMap();
const resolvedTrackQualityById = new Map<string, AudioPlaybackQualityInfo>();
let fastUpgradeEpoch = 0;
let fastUpgradeInFlightTrackId: string | null = null;
let fastStartOverrideForTrack: {
  trackId: string;
  quality: ConcreteStreamQuality;
  skipDrive: boolean;
} | null = null;
export const PLAYBACK_LOAD_TIMEOUT_MS = 5000;
export const MAX_CONSECUTIVE_AUTO_SKIPS = 5;
const SEARCH_REQUEST_TIMEOUT_MS = 9000;

let consecutivePlaybackErrors = 0;
let lastErrorSkipGuard: { trackId: string; atMs: number } = { trackId: '', atMs: 0 };
let firstTrackColdRetryId = '';
let hasSuccessfulAudioPlay = false;
let playbackWatchdogTicket = 0;
let playbackWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
let playbackWatchdogTrackId = '';
let playbackWatchdogStartSec = 0;
let playbackWatchdogStartedAtMs = 0;
let playbackWatchdogTimeoutMs = PLAYBACK_LOAD_TIMEOUT_MS;
let playbackWatchdogConfirmed = false;
let playbackWatchdogAutoSkipTimer: ReturnType<typeof setTimeout> | null = null;
let pendingLoadFailureSkipContext: { failedTrackId: string } | null = null;
let queuePrefetchDelayTimer: ReturnType<typeof setTimeout> | null = null;

function isFlacQualityInfo(q?: AudioPlaybackQualityInfo | null): boolean {
  if (!q) return false;
  return q.codec === 'FLAC' || q.tier === 'lossless' || q.tier === 'hires';
}

function standardQualityInfoForPref(
  quality: ConcreteStreamQuality,
  isOffline: boolean
): AudioPlaybackQualityInfo {
  if (quality === 'high') {
    return {
      tier: 'high',
      codec: 'Opus',
      bitrateKbps: 160,
      sampleRateHz: 48_000,
      source: isOffline ? 'offline_standard' : 'stream',
      isOffline,
    };
  }
  if (quality === 'medium') {
    return {
      tier: 'medium',
      codec: 'AAC',
      bitrateKbps: 128,
      sampleRateHz: 44_100,
      source: isOffline ? 'offline_standard' : 'stream',
      isOffline,
    };
  }
  return {
    tier: 'low',
    codec: 'Opus',
    bitrateKbps: 64,
    sampleRateHz: 44_100,
    source: isOffline ? 'offline_standard' : 'stream',
    isOffline,
  };
}

function getVerifiedTrackLoudnessDb(ana?: TrackAnalysis | null): number | undefined {
  if (!ana || ana.source !== 'pcm') return undefined;
  return typeof ana.loudnessDb === 'number' && Number.isFinite(ana.loudnessDb)
    ? ana.loudnessDb
    : undefined;
}

async function fetchAndApplyStreamLoudnessMeta(track: Track, isFlac: boolean): Promise<void> {
  if (!isLiveRuntime() || isVitestEnv() || isFlac || !track?.id) return;
  try {
    const [resolvedBase, authHeaders] = await Promise.all([
      defaultPlatformBridge.getApiBaseUrl().catch(() => ''),
      defaultPlatformBridge.getAuthHeaders().catch(() => ({} as Record<string, string>)),
    ]);
    let base = resolvedBase;
    if (!base && typeof window !== 'undefined') {
      const nativeBridge = (
        window as unknown as { PMusicNative?: { getStreamBaseUrl?: () => string } }
      ).PMusicNative;
      const nativeBase = nativeBridge?.getStreamBaseUrl?.();
      if (typeof nativeBase === 'string' && nativeBase.startsWith('http://127.0.0.1:')) {
        base = nativeBase;
      }
    }
    const artist =
      track.artists
        .slice(0, 3)
        .map((a) => a.name)
        .filter(Boolean)
        .join(', ') || '';
    const effQual = resolveEffectiveStreamQuality(currentStreamQualityPref);
    const params = new URLSearchParams({
      title: track.title || '',
      artist,
      durationSec: String(Math.round(track.durationSec || 200)),
      quality: effQual,
    });
    const metaUrl = `${base.replace(/\/+$/, '')}/api/stream/meta/${encodeURIComponent(track.id)}?${params.toString()}`;
    const res = await fetch(metaUrl, { headers: authHeaders });
    if (!res.ok) return;
    const data = (await res.json()) as { loudnessLufs?: unknown };
    if (typeof data?.loudnessLufs === 'number' && Number.isFinite(data.loudnessLufs)) {
      audioEngine.setTrackMeasuredLoudness(track.id, data.loudnessLufs, { isFlac: false });
    }
  } catch {
    // Non-blocking best-effort metadata loudness lookup
  }
}

function recordResolvedTrackQuality(trackId: string, info: AudioPlaybackQualityInfo): void {
  resolvedTrackQualityById.set(trackId, info);
  try {
    const st = usePMusicStore.getState();
    if (st.currentTrack?.id === trackId) {
      const flacFlag = isFlacQualityInfo(info);
      usePMusicStore.setState({ currentAudioQuality: info });
      audioEngine.setNormalization(
        st.audioNormalization,
        normTargetToDb(st.normalizationTarget),
        getVerifiedTrackLoudnessDb(st.trackAnalyses[trackId]),
        { isFlac: flacFlag }
      );
    }
  } catch {
    // Store may still be initializing
  }
}

async function buildDriveProxyStreamUrl(
  fileId: string,
  accessToken: string | null,
  apiKey: string
): Promise<string> {
  if (isLiveRuntime() && !isVitestEnv()) {
    await waitForLocalApiReady(1200);
  }
  const [resolvedBase, authHeaders] = await Promise.all([
    defaultPlatformBridge.getApiBaseUrl().catch(() => ''),
    defaultPlatformBridge.getAuthHeaders().catch(() => ({} as Record<string, string>)),
  ]);
  let base = resolvedBase;
  if (!base && typeof window !== 'undefined') {
    const nativeBridge = (window as unknown as { PMusicNative?: { getStreamBaseUrl?: () => string } }).PMusicNative;
    const nativeBase = nativeBridge?.getStreamBaseUrl?.();
    if (typeof nativeBase === 'string' && nativeBase.startsWith('http://127.0.0.1:')) {
      base = nativeBase;
    }
  }
  const loopTok = authHeaders['X-PMusic-Token'] ?? authHeaders['x-pmusic-token'];
  const params = new URLSearchParams();
  if (accessToken?.trim()) {
    params.set('accessToken', accessToken.trim());
  } else if (apiKey.trim()) {
    params.set('apiKey', apiKey.trim());
  }
  if (loopTok) {
    params.set('token', loopTok);
  }
  return `${base.replace(/\/+$/, '')}/api/drive-stream/${encodeURIComponent(fileId)}?${params.toString()}`;
}

export interface ResolveStreamOptions {
  skipOffline?: boolean;
  skipDrive?: boolean;
  skipQualityStateUpdate?: boolean;
  forDownload?: boolean;
  overrideDownloadQuality?: AudioDownloadQuality;
}

async function buildOnlineStreamBaseUrl(
  videoId: string,
  quality: ConcreteStreamQuality
): Promise<string> {
  if (isLiveRuntime() && !isVitestEnv()) {
    await waitForLocalApiReady(1200);
  }
  const [resolvedBase, authHeaders] = await Promise.all([
    defaultPlatformBridge.getApiBaseUrl().catch(() => ''),
    defaultPlatformBridge.getAuthHeaders().catch(() => ({} as Record<string, string>)),
  ]);
  let base = resolvedBase;
  if (!base && typeof window !== 'undefined') {
    const nativeBridge = (
      window as unknown as { PMusicNative?: { getStreamBaseUrl?: () => string } }
    ).PMusicNative;
    const nativeBase = nativeBridge?.getStreamBaseUrl?.();
    if (typeof nativeBase === 'string' && nativeBase.startsWith('http://127.0.0.1:')) {
      base = nativeBase;
    }
  }
  const token = authHeaders['X-PMusic-Token'] ?? authHeaders['x-pmusic-token'];
  const tokenQuery = token ? `&token=${encodeURIComponent(token)}` : '';
  return `${base.replace(/\/+$/, '')}/api/stream/${encodeURIComponent(videoId)}?quality=${quality}${tokenQuery}`;
}

export function shouldPreferDriveFlacForQuality(
  pref: AudioStreamQuality,
  gdriveEnabled: boolean,
  hasIndexInRam: boolean
): boolean {
  if (pref === 'lossless') return true;
  if (pref === 'auto') {
    return gdriveEnabled && hasIndexInRam && resolveEffectiveStreamQuality('auto') === 'high';
  }
  return false;
}

export async function resolveTrackStreamUrl(
  track: Track,
  overrideQuality?: ConcreteStreamQuality,
  options?: ResolveStreamOptions
): Promise<string> {
  let storeSnap: Partial<PMusicStoreState> | null = null;
  try {
    storeSnap = usePMusicStore.getState();
  } catch {
    storeSnap = null;
  }
  const activeStreamPref = storeSnap?.streamQuality ?? currentStreamQualityPref;
  const activeDownloadPref = storeSnap?.downloadQuality ?? currentDownloadQualityPref;
  const activeOfflineQualityMap = storeSnap?.offlineTrackQualityMap ?? offlineQualityMapCache;
  const activeGdriveEnabled = storeSnap?.gdriveFlacEnabled ?? currentGdriveConfigPref.enabled;
  let activeGdriveIndex = storeSnap?.gdriveIndex ?? currentGdriveIndex;
  const activeGdriveApiKey = storeSnap?.gdriveApiKey ?? currentGdriveConfigPref.apiKey;

  const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
  const isKnownOffline = Boolean(
    activeOfflineQualityMap[track.id] ||
      storeSnap?.offlineDownloads?.[track.id] === 'downloaded' ||
      storeSnap?.offlineEntries?.some((e) => e.trackId === track.id)
  );

  // Fast-path: skip IndexedDB lookup completely for online tracks not marked downloaded
  if (!options?.skipOffline && (isKnownOffline || offlineNow)) {
    const offlineUrl = await defaultPlatformBridge.offlineStorage.getAudioUrl(track.id);
    if (offlineUrl) {
      const savedMeta = activeOfflineQualityMap[track.id];
      const info: AudioPlaybackQualityInfo = savedMeta
        ? { ...savedMeta, isOffline: true }
        : standardQualityInfoForPref('high', true);
      recordResolvedTrackQuality(track.id, info);
      return offlineUrl;
    }
    const reqMetaKey = normalizeTrackMetaKey(track);
    const reqVersionRe = /\b(remix|rmx|live|en vivo|acoustic|acustico|sped up|slowed|instrumental)\b/i;
    const reqVer = (reqVersionRe.exec(track.title) ?? [''])[0].toLowerCase();
    const altOfflineMeta =
      reqMetaKey !== '::'
        ? Object.values(storeSnap?.offlineTrackMeta ?? {}).find((m) => {
            if (!m?.id || m.id === track.id || normalizeTrackMetaKey(m) !== reqMetaKey) return false;
            const mVer = (reqVersionRe.exec(m.title ?? '') ?? [''])[0].toLowerCase();
            if (reqVer !== mVer) return false;
            if ((track.durationSec ?? 0) > 0 && (m.durationSec ?? 0) > 0) {
              if (Math.abs((track.durationSec ?? 0) - (m.durationSec ?? 0)) > 6) return false;
            }
            return true;
          })
        : undefined;
    if (altOfflineMeta) {
      const altUrl = await defaultPlatformBridge.offlineStorage.getAudioUrl(altOfflineMeta.id);
      if (altUrl) {
        const savedMeta = activeOfflineQualityMap[altOfflineMeta.id];
        const info: AudioPlaybackQualityInfo = savedMeta
          ? { ...savedMeta, isOffline: true }
          : standardQualityInfoForPref('high', true);
        recordResolvedTrackQuality(track.id, info);
        return altUrl;
      }
    }
  }

  if (offlineNow) {
    throw new Error('TRACK_OFFLINE_UNAVAILABLE');
  }

  const fastOverride =
    !overrideQuality &&
    !options?.forDownload &&
    fastStartOverrideForTrack?.trackId === track.id
      ? fastStartOverrideForTrack
      : null;

  const dlQual = options?.overrideDownloadQuality ?? activeDownloadPref;
  const wantLossless = options?.forDownload
    ? dlQual === 'lossless'
    : !overrideQuality &&
      !fastOverride &&
      shouldPreferDriveFlacForQuality(
        activeStreamPref,
        activeGdriveEnabled,
        activeGdriveIndex.length > 0
      );
  const allowDriveForTrack = !options?.skipDrive && !fastOverride?.skipDrive && wantLossless;

  if (allowDriveForTrack) {
    // Only wait briefly during downloads or when a GDrive sync is already in-flight;
    // during live playback, kick off background sync and let syncGoogleDriveFlacIndex upgrade seamlessly.
    if (
      activeGdriveIndex.length === 0 &&
      (options?.forDownload || activeStreamPref === 'lossless') &&
      (gdriveIndexSyncPromise || storeSnap?.gdriveFolderId)
    ) {
      if (options?.forDownload) {
        const syncTask =
          gdriveIndexSyncPromise ??
          storeSnap?.syncGoogleDriveFlacIndex?.({ silent: true }) ??
          null;
        if (syncTask) {
          await Promise.race([
            syncTask.catch(() => 0),
            new Promise<void>((r) => setTimeout(r, 900)),
          ]);
          try {
            activeGdriveIndex = usePMusicStore.getState().gdriveIndex;
          } catch {
            activeGdriveIndex = currentGdriveIndex;
          }
        }
      } else if (gdriveIndexSyncPromise) {
        await Promise.race([
          gdriveIndexSyncPromise.catch(() => 0),
          new Promise<void>((r) => setTimeout(r, 250)),
        ]);
        try {
          activeGdriveIndex = usePMusicStore.getState().gdriveIndex;
        } catch {
          activeGdriveIndex = currentGdriveIndex;
        }
      } else {
        void storeSnap?.syncGoogleDriveFlacIndex?.({ silent: true });
      }
    }
    const match = activeGdriveIndex.length > 0 ? matchTrackToDriveFlac(track, activeGdriveIndex) : null;
    if (match) {
      if (
        !currentGdriveAccessToken &&
        !activeGdriveApiKey &&
        options?.forDownload
      ) {
        await Promise.race([
          syncEngine
            .getGoogleProviderToken()
            .then((tok) => {
              if (tok?.accessToken) currentGdriveAccessToken = tok.accessToken;
            })
            .catch(() => {}),
          new Promise<void>((r) => setTimeout(r, 450)),
        ]);
      } else if (!currentGdriveAccessToken && !activeGdriveApiKey) {
        void syncEngine
          .getGoogleProviderToken()
          .then((tok) => {
            if (tok?.accessToken) currentGdriveAccessToken = tok.accessToken;
          })
          .catch(() => {});
      }
      const driveUrl = await buildDriveProxyStreamUrl(
        match.fileId,
        currentGdriveAccessToken,
        activeGdriveApiKey
      );
      if (!options?.skipQualityStateUpdate) {
        recordResolvedTrackQuality(track.id, buildDriveFlacQualityInfo(match, false));
      }
      if (!match.audioMeta && !options?.forDownload) {
        setTimeout(() => {
          void defaultPlatformBridge.getApiBaseUrl().catch(() => '').then((apiBase) =>
            probeGoogleDriveFlacMetadata(
              match.fileId,
              match.sizeBytes,
              {
                accessToken: currentGdriveAccessToken ?? undefined,
                apiKey: activeGdriveApiKey || undefined,
              },
              undefined,
              apiBase
            ).then((meta) => {
              if (!meta) return;
              match.audioMeta = meta;
              currentGdriveIndex = currentGdriveIndex.map((e) =>
                e.fileId === match.fileId ? { ...e, audioMeta: meta } : e
              );
              writeGdriveIndexCache(currentGdriveIndex);
              const updatedInfo = buildDriveFlacQualityInfo({ ...match, audioMeta: meta }, false);
              recordResolvedTrackQuality(track.id, updatedInfo);
              try {
                usePMusicStore.setState({ gdriveIndex: currentGdriveIndex });
              } catch {
                // ignore
              }
            })
          );
        }, 900);
      }
      return driveUrl;
    }
  }

  const quality =
    overrideQuality ??
    fastOverride?.quality ??
    (options?.forDownload
      ? dlQual === 'lossless'
        ? 'high'
        : dlQual
      : resolveEffectiveStreamQuality(activeStreamPref));
  const baseUrl = await buildOnlineStreamBaseUrl(track.id, quality);
  if (baseUrl.startsWith('blob:') || baseUrl.startsWith('data:')) {
    const savedMeta = activeOfflineQualityMap[track.id];
    if (!options?.skipQualityStateUpdate) {
      recordResolvedTrackQuality(
        track.id,
        savedMeta ? { ...savedMeta, isOffline: true } : standardQualityInfoForPref(quality, true)
      );
    }
    return baseUrl;
  }
  if (!options?.skipQualityStateUpdate) {
    recordResolvedTrackQuality(track.id, standardQualityInfoForPref(quality, false));
  }
  const sep = baseUrl.includes('?') ? '&' : '?';
  const artist =
    track.artists
      .slice(0, 3)
      .map((a) => a.name)
      .filter(Boolean)
      .join(', ') || '';
  return `${baseUrl}${sep}title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(artist)}&durationSec=${Math.round(track.durationSec || 200)}`;
}

const djPlanner = new DjCuePlanner();
const audioEngine = new DualDeckAudioEngine({
  resolveStreamUrl: resolveTrackStreamUrl,
  loadTimeoutMs: PLAYBACK_LOAD_TIMEOUT_MS,
  getNetworkSpeedTier,
  onStreamTelemetry: (durationMs, failed) => {
    recordStreamLoadTelemetry(durationMs, failed);
  },
  resolveFallbackStreamUrl: async (track, failedSrc, attempt = 1) => {
    const withFresh = (u: string | null | undefined): string | null => {
      if (!u) return null;
      const cleaned = u.replace(/([?&])fresh=\d+(&|$)/g, (_, sep, tail) =>
        tail === '&' ? sep : ''
      );
      if (!cleaned.includes('/api/stream/')) return cleaned;
      return `${cleaned}${cleaned.includes('?') ? '&' : '?'}fresh=1`;
    };
    if (failedSrc.includes('/api/drive-stream/')) {
      if (attempt === 1) {
        const tok = await syncEngine.getGoogleProviderToken().catch(() => null);
        if (tok?.accessToken && tok.accessToken !== currentGdriveAccessToken) {
          currentGdriveAccessToken = tok.accessToken;
        } else {
          currentGdriveAccessToken = null;
          if (isAndroidAppAssetsHost()) {
            return withFresh(
              await resolveTrackStreamUrl(track, 'medium', { skipOffline: true, skipDrive: true })
            );
          }
        }
        return resolveTrackStreamUrl(track, undefined, { skipOffline: true, skipDrive: false });
      }
      return withFresh(
        await resolveTrackStreamUrl(track, 'low', { skipOffline: true, skipDrive: true })
      );
    }
    if (failedSrc.includes('/api/stream/')) {
      const netTier = getNetworkSpeedTier();
      if (attempt === 1) {
        if (netTier === 'slow') {
          return withFresh(
            await resolveTrackStreamUrl(track, 'low', { skipOffline: true, skipDrive: true })
          );
        }
        if (netTier === 'moderate' && !failedSrc.includes('quality=medium') && !failedSrc.includes('quality=low')) {
          return withFresh(
            await resolveTrackStreamUrl(track, 'medium', { skipOffline: true, skipDrive: true })
          );
        }
        if (failedSrc.includes('quality=low')) {
          if (fastStartOverrideForTrack?.trackId === track.id) {
            fastStartOverrideForTrack = null;
          }
          return withFresh(
            await resolveTrackStreamUrl(track, 'medium', { skipOffline: true, skipDrive: true })
          );
        }
        // Always append &fresh=1 so the proxy refreshes broken URLs/downloads instead of returning the exact same stream
        return withFresh(
          await resolveTrackStreamUrl(track, undefined, { skipOffline: true, skipDrive: true })
        );
      }
      if (failedSrc.includes('quality=low')) {
        return withFresh(
          await resolveTrackStreamUrl(track, 'medium', { skipOffline: true, skipDrive: true })
        );
      }
      return withFresh(
        await resolveTrackStreamUrl(track, 'low', { skipOffline: true, skipDrive: true })
      );
    }
    return null;
  },
});

export function getLiveAnalyserData(): AudioAnalyserData {
  return audioEngine.getAnalyserData();
}

export function getLivePlaybackPosition(): {
  positionSec: number;
  durationSec: number;
  isPlaying: boolean;
  isBuffering: boolean;
  isPaused: boolean;
  isEnded: boolean;
  isSeeking: boolean;
  isTransitioning: boolean;
  transitionProgress01: number;
  incomingPositionSec?: number;
  incomingDurationSec?: number;
} {
  return audioEngine.getLivePlaybackSnapshot();
}

function isLiveRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = window.location?.protocol ?? '';
  return proto.startsWith('http') || proto === 'file:' || isElectronDesktopRuntime();
}

function isVitestEnv(): boolean {
  return Boolean((import.meta as any).vitest) || (import.meta as any).env?.MODE === 'test';
}

function isMobileHardwareVolumeRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location?.hostname === 'appassets.pmusic.local') return true;
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(max-width: 767px), (hover: none) and (pointer: coarse)').matches
  ) {
    return true;
  }
  return false;
}

export const DEFAULT_DISCORD_CLIENT_ID = '1574169804590416005';

export interface DiscordRpcConfig {
  clientId: string;
  showTimestamps: boolean;
  showArtwork: boolean;
  showWhenPaused: boolean;
  displayMode: 'song' | 'artist' | 'app';
  displayModeUserSet?: boolean;
}

const USER_PREFS_STORAGE_KEY = 'pmusic_user_prefs_v1';
const HOME_HISTORY_MIGRATION_KEY = 'pmusic_home_history_clean_v3';
const validFallbackTrackMap = new Map(FALLBACK_TRACKS.map((t) => [t.id, t]));

function isLegacySyntheticTrackId(id: string | undefined | null): boolean {
  if (!id) return true;
  if (
    id.startsWith('dz:') ||
    id.startsWith('yt:') ||
    id.startsWith('local:') ||
    id.startsWith('offline:')
  ) {
    return false;
  }
  return !validFallbackTrackMap.has(id);
}

function isLegacyOutdatedTrack(track: Track | undefined | null): boolean {
  if (!track) return true;
  if (isLegacySyntheticTrackId(track.id)) return true;
  if (track.album?.name === 'Cayetano Remix') return true;
  const fallback = validFallbackTrackMap.get(track.id);
  if (fallback && fallback.title !== track.title) return true;
  return false;
}
let lastWrappedTrackId = '';
let lastWrappedRecordedAtMs = 0;

interface RecapPlaybackSnapshot {
  track: Track;
  positionSec: number;
  queue: Track[];
  unshuffledQueue: Track[];
  queueIndex: number;
  userQueueCount: number;
  isPlaying: boolean;
  shuffleEnabled: boolean;
  repeatMode: RepeatMode;
  volume: number;
}
let recapPlaybackSnapshot: RecapPlaybackSnapshot | null = null;
let recapNeedsTrackReloadOnPlay = false;
let suppressNextWrappedListenTrackId = '';
const RECAP_REMOTE_CACHE_TTL_MS = 5 * 60_000;
const recapRemoteEventsCache = new Map<number, { fetchedAt: number; events: WrappedListenEvent[] }>();
let recapOpenSeq = 0;

function detectDevicePlatform(): 'windows' | 'android' | 'web' {
  if (typeof window === 'undefined') return 'web';
  if (window.location?.hostname === 'appassets.pmusic.local') return 'android';
  if ((window as any).pmusicDesktop?.runtime === 'electron') return 'windows';
  if (typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)) return 'android';
  return 'web';
}

function recordWrappedListenIfEligible(
  track: Track | null | undefined,
  playedSec: number,
  sourceContext = 'library',
  isRepeatLoop = false
): void {
  if (!track || !track.id) return;
  if (usePMusicStore.getState().isRecapPlayback) return;
  const dur = Math.max(1, track.durationSec || 180);
  const minThreshold = dur < 60 ? dur * 0.5 : 30;
  if (playedSec < minThreshold) return;
  const nowMs = Date.now();
  if (track.id === lastWrappedTrackId && nowMs - lastWrappedRecordedAtMs < 20_000 && !isRepeatLoop) {
    return;
  }
  lastWrappedTrackId = track.id;
  lastWrappedRecordedAtMs = nowMs;

  const event = buildWrappedListenEvent({
    track,
    playedSec,
    deviceType: detectDevicePlatform(),
    sourceContext,
    isRepeatLoop,
  });
  const nextList = appendLocalWrappedEvent(event);
  usePMusicStore.setState({ wrappedLocalCount: nextList.length });
  void syncEngine.recordListenEvent?.(event);
}

export interface TrackBookmark {
  id: string;
  timeSec: number;
  label: string;
}

export interface TrackTrimRange {
  startSec?: number;
  endSec?: number;
}

export interface AbLoopRange {
  trackId: string;
  startSec: number;
  endSec: number | null;
}

let sleepTimerInterval: ReturnType<typeof setInterval> | null = null;
let seekAutoTriggerTimer: ReturnType<typeof setTimeout> | null = null;
let lastAbLoopSeekAtMs = 0;

function normTargetToDb(target: 'quiet' | 'normal' | 'loud'): number {
  if (target === 'quiet') return -19;
  if (target === 'loud') return -11;
  return -14;
}

let importAbortController: AbortController | null = null;
let searchTicket = 0;
let lyricsTicket = 0;
let djAutoTransitionInFlight = false;
let djAutoTransitionStartedAtMs = 0;
let autoAdvanceInFlight = false;
let autoAdvanceEpoch = 0;
let manualTrackSwitchInFlight = false;
let manualSwitchEpoch = 0;
let djPreloadedKey = '';
let djSessionEpoch = 0;
let suppressedAutoTransitionTrackId: string | null = null;
let lastObservedPlayback: { trackId: string; posSec: number } | null = null;
let lastAutoAdvanceGuard: { trackId: string; atMs: number } = { trackId: '', atMs: 0 };
let engineBindingsAttached = false;
let playbackMonitorTimer: ReturnType<typeof setInterval> | null = null;
let hiddenSkipTick = 0;
let lastMediaSessionSyncKey = '';
let lastMediaSessionSyncWallMs = 0;
let homeShelvesBuildEpoch = 0;
let dailyMixRetryScheduledForDay = '';
let socialRealtimeChannel: any = null;
let socialSubscribedUserId = '';
let friendPresenceChannel: any = null;
let friendPresenceReady = false;
let friendPresenceUserId = '';
let triggerPresenceSync: (() => void) | null = null;
const SHARE_LISTENING_STORAGE_KEY = 'pmusic.social.shareListening';

function readShareListeningPref(): boolean {
  try {
    return (
      typeof localStorage === 'undefined' ||
      localStorage.getItem(SHARE_LISTENING_STORAGE_KEY) !== '0'
    );
  } catch {
    return true;
  }
}

export const JAM_IDLE_TIMEOUT_MS = 10 * 60 * 1000;

let jamRealtimeChannel: any = null;
let jamFallbackPollTimer: ReturnType<typeof setInterval> | null = null;
let jamHostPushTimer: ReturnType<typeof setTimeout> | null = null;
let jamHeartbeatTimer: ReturnType<typeof setInterval> | null = null;
let jamClockPingTimer: ReturnType<typeof setInterval> | null = null;
let jamIdleSinceMs: number | null = null;
let jamIdleCheckTimer: ReturnType<typeof setInterval> | null = null;
let jamClockOffsetMs = 0;
let jamBroadcastSeq = 0;
let lastAppliedJamSeq = -1;
let lastAppliedJamBroadcastMs = 0;
let guestPendingOpGuard: { expectedPlaying?: boolean; expectedSeekSec?: number; untilMs: number } | null = null;
const jamClientId = `jc_${Math.random().toString(36).slice(2, 10)}`;
const processedJamRequestIds = new Set<string>();
const processedJamCmdIds = new Set<string>();
const decodedAudioAnalyzedIds = new Set<string>();
const decodedAudioInFlightIds = new Set<string>();
const hydratedContributorIds = new Set<string>();
let activePlaylistDownloadCancelled = false;

export interface PlaylistAppearanceEntry {
  coverUrl?: string | null;
  collageUrls?: string[] | null;
  bannerUrl?: string | null;
  bannerEnabled?: boolean;
  coverStyleSeed?: number;
}

export type LyricsVisualStyle =
  | 'classic'
  | 'wordflow'
  | 'kinetic'
  | 'neon'
  | 'typewriter'
  | 'poster'
  | 'focus'
  | 'editorial';
export type NowPlayingBackdropStyle =
  | 'ambient'
  | 'fluid'
  | 'paint'
  | 'pulse'
  | 'minimal';
export type RepeatMode = 'off' | 'all' | 'one';

const BACKDROP_STYLES: readonly NowPlayingBackdropStyle[] = [
  'ambient',
  'pulse',
  'fluid',
  'paint',
  'minimal',
];

export interface NowPlayingCleanPrefs {
  musicOnlyMode: boolean;
  autoHideTopBar: boolean;
  autoHidePlaybackGroup: boolean;
  autoHideBottomBar: boolean;
}

export const DEFAULT_NOW_PLAYING_CLEAN_PREFS: NowPlayingCleanPrefs = {
  musicOnlyMode: false,
  autoHideTopBar: false,
  autoHidePlaybackGroup: false,
  autoHideBottomBar: false,
};

function parseNowPlayingCleanPrefs(
  value: unknown,
  fallback: NowPlayingCleanPrefs = DEFAULT_NOW_PLAYING_CLEAN_PREFS
): NowPlayingCleanPrefs {
  if (!value || typeof value !== 'object') return fallback;
  const raw = value as Record<string, unknown>;
  const autoHideTopBar =
    typeof raw.autoHideTopBar === 'boolean' ? raw.autoHideTopBar : fallback.autoHideTopBar;
  const autoHidePlaybackGroup =
    typeof raw.autoHidePlaybackGroup === 'boolean'
      ? raw.autoHidePlaybackGroup
      : fallback.autoHidePlaybackGroup;
  const autoHideBottomBar =
    typeof raw.autoHideBottomBar === 'boolean' ? raw.autoHideBottomBar : fallback.autoHideBottomBar;
  return {
    musicOnlyMode: autoHideTopBar && autoHidePlaybackGroup && autoHideBottomBar,
    autoHideTopBar,
    autoHidePlaybackGroup,
    autoHideBottomBar,
  };
}

function parseNowPlayingBackdropStyle(
  value: unknown,
  fallback: NowPlayingBackdropStyle = 'pulse'
): NowPlayingBackdropStyle {
  if (typeof value !== 'string') return fallback;
  if ((BACKDROP_STYLES as readonly string[]).includes(value)) {
    return value as NowPlayingBackdropStyle;
  }
  if (
    value === 'prism' ||
    value === 'nebula' ||
    value === 'rhythm' ||
    value === 'mesh' ||
    value === 'vinyl' ||
    value === 'waves'
  ) {
    return 'pulse';
  }
  return fallback;
}

function canonicalizeArtistRefName(id: string | undefined, name: string): { id?: string; name: string } {
  const norm = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (norm === 'cruz cafune' || norm === 'cruzzi' || id === '10125390') {
    return { id: '73148212', name: 'Cruzzi' };
  }
  return id ? { id, name } : { name };
}

function canonicalizeTrackArtists(track: Track): Track {
  let changed = false;
  const nextArtists = track.artists.map((ar) => {
    const canon = canonicalizeArtistRefName(ar.id, ar.name);
    if (canon.name !== ar.name || canon.id !== ar.id) changed = true;
    return canon;
  });
  return changed ? { ...track, artists: nextArtists } : track;
}

const HOME_SHELVES_CACHE_KEY = 'pmusic_home_shelves_cache_v3';
const HOME_SHELVES_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

interface CachedHomeShelvesEntry {
  ownerUserId: string | null;
  savedAt: number;
  shelves: HomeEditorialShelf[];
}

function isLegacyOrFallbackShelves(shelves: HomeEditorialShelf[]): boolean {
  if (!Array.isArray(shelves) || shelves.length === 0) return true;
  const hasLegacyMixId = shelves.some((s) =>
    (s.mixes ?? []).some((m) => m.id === 'mix_cruz_urbano_es')
  );
  if (hasLegacyMixId) return true;
  const hasSyntheticFallback = shelves.some((s) =>
    (s.tracks ?? []).some((t) => t.id.startsWith('trk_fb_') || t.id.startsWith('fallback_'))
  );
  return hasSyntheticFallback;
}

function readCachedHomeShelves(
  expectedOwnerUserId?: string | null
): CachedHomeShelvesEntry | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    localStorage.removeItem('pmusic_home_shelves_cache_v1');
    localStorage.removeItem('pmusic_home_shelves_cache_v2');
    const raw = localStorage.getItem(HOME_SHELVES_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedHomeShelvesEntry> | null;
    if (
      !parsed ||
      !Array.isArray(parsed.shelves) ||
      parsed.shelves.length === 0 ||
      isLegacyOrFallbackShelves(parsed.shelves)
    ) {
      return null;
    }
    const storedOwner = parsed.ownerUserId ?? null;
    if (expectedOwnerUserId !== undefined && storedOwner !== (expectedOwnerUserId ?? null)) {
      return null;
    }
    return {
      ownerUserId: storedOwner,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : 0,
      shelves: parsed.shelves,
    };
  } catch {
    return null;
  }
}

function saveCachedHomeShelves(
  shelves: HomeEditorialShelf[],
  ownerUserId?: string | null
): void {
  try {
    if (
      typeof localStorage === 'undefined' ||
      !shelves ||
      shelves.length === 0 ||
      isLegacyOrFallbackShelves(shelves)
    ) {
      return;
    }
    const entry: CachedHomeShelvesEntry = {
      ownerUserId: ownerUserId ?? null,
      savedAt: Date.now(),
      shelves: shelves.slice(0, 6),
    };
    localStorage.setItem(HOME_SHELVES_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // ignore storage quota errors
  }
}

const CACHED_PROFILE_STORAGE_KEY = 'pmusic.cached_profile.v1';
const CACHED_SHARED_PLAYLISTS_KEY = 'pmusic.cached_shared_playlists.v1';
const CACHED_FRIENDS_STORAGE_KEY = 'pmusic.cached_friends.v1';

async function writeCachedFriends(
  ownerUserId: string | null | undefined,
  friends: FriendRecord[]
): Promise<void> {
  if (!ownerUserId) return;
  try {
    await defaultPlatformBridge.preferencesStorage.setItem(
      CACHED_FRIENDS_STORAGE_KEY,
      JSON.stringify({ ownerUserId, friends })
    );
  } catch {
    // ignore storage quota errors
  }
}

async function writeCachedProfile(
  ownerUserId: string | null | undefined,
  profile: UserProfile | null
): Promise<void> {
  if (!ownerUserId || !profile) return;
  try {
    await defaultPlatformBridge.preferencesStorage.setItem(
      CACHED_PROFILE_STORAGE_KEY,
      JSON.stringify({ ownerUserId, profile })
    );
  } catch {
    // ignore storage quota errors
  }
}

async function writeCachedSharedPlaylists(
  ownerUserId: string | null | undefined,
  sharedPlaylists: SharedPlaylistRecord[]
): Promise<void> {
  if (!ownerUserId) return;
  try {
    await defaultPlatformBridge.preferencesStorage.setItem(
      CACHED_SHARED_PLAYLISTS_KEY,
      JSON.stringify({ ownerUserId, sharedPlaylists })
    );
  } catch {
    // ignore storage quota errors
  }
}

async function clearCachedAccountArtifacts(): Promise<void> {
  try {
    await Promise.all([
      defaultPlatformBridge.preferencesStorage.removeItem(CACHED_PROFILE_STORAGE_KEY),
      defaultPlatformBridge.preferencesStorage.removeItem(CACHED_SHARED_PLAYLISTS_KEY),
      defaultPlatformBridge.preferencesStorage.removeItem(CACHED_FRIENDS_STORAGE_KEY),
    ]);
  } catch {
    // ignore storage errors
  }
}

function parseCachedForOwner<T>(raw: string | null | undefined, expectedUserId: string | null): T | null {
  if (!raw || !expectedUserId) return null;
  try {
    const parsed = JSON.parse(raw) as { ownerUserId?: string; profile?: T; sharedPlaylists?: T };
    if (parsed.ownerUserId !== expectedUserId) return null;
    if ('profile' in parsed) return (parsed.profile ?? null) as T | null;
    if ('sharedPlaylists' in parsed) return (parsed.sharedPlaylists ?? null) as T | null;
    return null;
  } catch {
    return null;
  }
}

async function preloadTopHomeCovers(shelves: HomeEditorialShelf[]): Promise<void> {
  if (typeof Image === 'undefined') return;
  const urls: string[] = [];
  const seen = new Set<string>();
  for (const shelf of shelves) {
    for (const t of shelf.tracks ?? []) {
      const u = optimizeArtworkUrl(t.thumbnailUrl, 'row');
      if (u && !seen.has(u)) {
        seen.add(u);
        urls.push(u);
      }
      if (urls.length >= 8) break;
    }
    if (urls.length >= 8) break;
  }
  if (urls.length === 0) return;
  const loaders = urls.map(
    (u) =>
      new Promise<void>((resolve) => {
        try {
          const img = new Image();
          img.decoding = 'async';
          img.onload = () => resolve();
          img.onerror = () => resolve();
          img.src = u;
          if (img.complete) resolve();
        } catch {
          resolve();
        }
      })
  );
  await Promise.race([
    Promise.all(loaders),
    new Promise<void>((resolve) => setTimeout(resolve, 900)),
  ]);
}

function fisherYatesShuffle<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

function normalizeTrackShuffleTitle(title: string): string {
  return String(title ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*(?:feat\.?|ft\.?|con|with|official|audio|video)[^)]*\)/gi, ' ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Diversifies shuffled queues across albums/releases and removes duplicate song titles
 * (e.g. a single release appearing alongside its album version) so shuffle truly spans
 * an artist's catalog instead of clustering onto one latest album.
 */
export function diversifyAndShuffleTracks(
  tracks: readonly Track[],
  avoidFirstTrackId?: string
): Track[] {
  if (tracks.length <= 1) return [...tracks];

  // For very large queues (> 2,000 tracks), skip regex title normalization and O(N*B^2) bucket passes.
  // Instead run O(N) ID dedupe + Fisher-Yates shuffle + O(1)-bounded 80-track head de-clustering.
  if (tracks.length > 2000) {
    const dedupedFast: Track[] = [];
    const seenIdsFast = new Set<string>();
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      if (!t?.id || seenIdsFast.has(t.id)) continue;
      seenIdsFast.add(t.id);
      dedupedFast.push(t);
    }
    if (dedupedFast.length <= 1) return dedupedFast;

    const shuffled = fisherYatesShuffle(dedupedFast);
    const headLimit = Math.min(80, shuffled.length);
    for (let i = 1; i < headLimit; i++) {
      const prev = shuffled[i - 1]!;
      const cur = shuffled[i]!;
      const prevAlbum = prev.album?.id || prev.album?.name?.toLowerCase().trim() || '';
      const curAlbum = cur.album?.id || cur.album?.name?.toLowerCase().trim() || '';
      const prevArtist = prev.artists[0]?.name?.toLowerCase().trim() || '';
      const curArtist = cur.artists[0]?.name?.toLowerCase().trim() || '';
      const sameAlbum = Boolean(prevAlbum && curAlbum && prevAlbum === curAlbum);
      const sameArtist = Boolean(prevArtist && curArtist && prevArtist === curArtist);
      if (sameAlbum || sameArtist) {
        const searchEnd = Math.min(shuffled.length, i + 40);
        for (let j = i + 1; j < searchEnd; j++) {
          const cand = shuffled[j]!;
          const candAlbum = cand.album?.id || cand.album?.name?.toLowerCase().trim() || '';
          const candArtist = cand.artists[0]?.name?.toLowerCase().trim() || '';
          if (
            (!prevAlbum || candAlbum !== prevAlbum) &&
            (!prevArtist || candArtist !== prevArtist)
          ) {
            shuffled[i] = cand;
            shuffled[j] = cur;
            break;
          }
        }
      }
    }
    if (avoidFirstTrackId && shuffled[0]?.id === avoidFirstTrackId && shuffled.length > 1) {
      const altIdx = 1 + Math.floor(Math.random() * (shuffled.length - 1));
      const tmp = shuffled[0]!;
      shuffled[0] = shuffled[altIdx]!;
      shuffled[altIdx] = tmp;
    }
    return shuffled;
  }

  const deduped: Track[] = [];
  const seenIds = new Set<string>();
  const seenTitleArtist = new Set<string>();
  for (const t of tracks) {
    if (!t?.id || seenIds.has(t.id)) continue;
    const normTitle = normalizeTrackShuffleTitle(t.title);
    const primaryArtist = (t.artists[0]?.name ?? '').toLowerCase().trim();
    const titleKey = `${normTitle}::${primaryArtist}`;
    if (normTitle && seenTitleArtist.has(titleKey)) continue;
    seenIds.add(t.id);
    if (normTitle) seenTitleArtist.add(titleKey);
    deduped.push(t);
  }
  if (deduped.length <= 1) return deduped;

  // For medium-large queues (251..2000 tracks), keep full title+artist dedupe above,
  // then Fisher-Yates shuffle + 80-track head de-clustering in O(N).
  if (deduped.length > 250) {
    const shuffled = fisherYatesShuffle(deduped);
    const headLimit = Math.min(80, shuffled.length);
    for (let i = 1; i < headLimit; i++) {
      const prev = shuffled[i - 1]!;
      const cur = shuffled[i]!;
      const prevAlbum = prev.album?.id || prev.album?.name?.toLowerCase().trim() || '';
      const curAlbum = cur.album?.id || cur.album?.name?.toLowerCase().trim() || '';
      const prevArtist = prev.artists[0]?.name?.toLowerCase().trim() || '';
      const curArtist = cur.artists[0]?.name?.toLowerCase().trim() || '';
      if (
        (prevAlbum && curAlbum && prevAlbum === curAlbum) ||
        (prevArtist && curArtist && prevArtist === curArtist)
      ) {
        const searchEnd = Math.min(shuffled.length, i + 40);
        for (let j = i + 1; j < searchEnd; j++) {
          const cand = shuffled[j]!;
          const candAlbum = cand.album?.id || cand.album?.name?.toLowerCase().trim() || '';
          const candArtist = cand.artists[0]?.name?.toLowerCase().trim() || '';
          if (
            (!prevAlbum || candAlbum !== prevAlbum) &&
            (!prevArtist || candArtist !== prevArtist)
          ) {
            shuffled[i] = cand;
            shuffled[j] = cur;
            break;
          }
        }
      }
    }
    if (avoidFirstTrackId && shuffled[0]?.id === avoidFirstTrackId && shuffled.length > 1) {
      const altIdx = 1 + Math.floor(Math.random() * (shuffled.length - 1));
      const tmp = shuffled[0]!;
      shuffled[0] = shuffled[altIdx]!;
      shuffled[altIdx] = tmp;
    }
    return shuffled;
  }

  const buckets = new Map<string, Track[]>();
  for (const t of deduped) {
    const albumKey =
      (t.album?.id && `id:${t.album.id}`) ||
      (t.album?.name && `name:${t.album.name.toLowerCase().trim()}`) ||
      `single:${t.id}`;
    const bucket = buckets.get(albumKey);
    if (bucket) bucket.push(t);
    else buckets.set(albumKey, [t]);
  }

  for (const [k, list] of buckets.entries()) {
    buckets.set(k, fisherYatesShuffle(list));
  }

  let totalRemaining = deduped.length;
  const result: Track[] = [];
  let prevAlbumKey: string | null = null;
  while (buckets.size > 0) {
    const allKeys = Array.from(buckets.keys());
    const eligible = allKeys.filter((k) => k !== prevAlbumKey);
    const basePoolKeys = eligible.length > 0 ? eligible : allKeys;

    // Prevent exhausting smaller buckets early and stranding >=2 tracks of one album at the tail (O(B) check).
    const remainingAfterPick = totalRemaining - 1;
    const maxOtherAfterPick = Math.ceil(remainingAfterPick / 2);
    let largestKey: string | null = null;
    let largestLen = 0;
    let secondLargestLen = 0;
    for (const [k, list] of buckets.entries()) {
      const len = list.length;
      if (len > largestLen) {
        secondLargestLen = largestLen;
        largestLen = len;
        largestKey = k;
      } else if (len > secondLargestLen) {
        secondLargestLen = len;
      }
    }
    const safeKeys =
      largestLen > maxOtherAfterPick
        ? basePoolKeys.filter((k) =>
            k === largestKey ? secondLargestLen <= maxOtherAfterPick : false
          )
        : basePoolKeys;
    const poolKeys = safeKeys.length > 0 ? safeKeys : basePoolKeys;

    let totalWeight = 0;
    for (const k of poolKeys) totalWeight += buckets.get(k)!.length;
    let pick = Math.random() * totalWeight;
    let chosenKey = poolKeys[0]!;
    for (const k of poolKeys) {
      pick -= buckets.get(k)!.length;
      if (pick <= 0) {
        chosenKey = k;
        break;
      }
    }

    const bucket = buckets.get(chosenKey)!;
    const nextTrack = bucket.pop()!;
    result.push(nextTrack);
    totalRemaining -= 1;
    prevAlbumKey = chosenKey;
    if (bucket.length === 0) {
      buckets.delete(chosenKey);
    }
  }

  if (avoidFirstTrackId && result[0]?.id === avoidFirstTrackId && result.length > 1) {
    const altIdx = 1 + Math.floor(Math.random() * (result.length - 1));
    const tmp = result[0]!;
    result[0] = result[altIdx]!;
    result[altIdx] = tmp;
  }

  return result;
}

let activeArtistShuffleToken = 0;

const preloadedCoverUrls = new Set<string>();
function preloadTrackCoverArt(track: Track | null | undefined): void {
  if (!track || typeof Image === 'undefined') return;
  const shouldPrebakeMobile = isMobileHardwareVolumeRuntime();
  const isMobile = typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth < 768;
  const inkPrefetchUrl = track.thumbnailHighUrl ?? track.thumbnailUrl;
  if (inkPrefetchUrl && resolveEffectiveStreamQuality(currentStreamQualityPref) !== 'low') {
    prefetchSharedCorsCoverImage(
      isMobile ? optimizeArtworkUrl(inkPrefetchUrl, 'card') : inkPrefetchUrl
    );
  }
  for (const url of [track.thumbnailHighUrl, track.thumbnailUrl]) {
    if (!url || preloadedCoverUrls.has(url)) continue;
    preloadedCoverUrls.add(url);
    if (preloadedCoverUrls.size > 12) {
      const oldest = preloadedCoverUrls.values().next().value;
      if (oldest) preloadedCoverUrls.delete(oldest);
    }
    try {
      const img = new Image();
      img.decoding = 'async';
      if (shouldPrebakeMobile) {
        img.onload = () => {
          prebakeMobileBackdrop(url, img);
        };
      }
      img.src = url;
      if (shouldPrebakeMobile && img.complete && img.naturalWidth > 0) {
        prebakeMobileBackdrop(url, img);
      }
    } catch {
      // ignore image preload errors
    }
  }
}
export type TrackMenuState = {
  track: Track;
  x: number;
  y: number;
  playlistId?: string;
} | null;

let toastTimer: ReturnType<typeof setTimeout> | null = null;
let cloudPrefsSaveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingCloudPrefsPayload: Record<string, unknown> | null = null;
let cloudLibrarySyncTimer: ReturnType<typeof setTimeout> | null = null;
let prefsUnloadBound = false;
let lastLocalPrefsSavedAt = 0;
let cloudFocusSyncAt = 0;
let oauthCallbackInFlight = false;
const handledOAuthTokens = new Set<string>();

function extractOAuthTokenKey(callbackUrl: string): string | null {
  try {
    const normalized = callbackUrl.replace('#', '?');
    const parsed = new URL(normalized.includes('://') ? normalized : `https://pmusic.local/${normalized}`);
    const code = parsed.searchParams.get('code');
    if (code) return `code:${code}`;
    const accessToken = parsed.searchParams.get('access_token');
    if (accessToken) return `token:${accessToken.slice(0, 32)}`;
  } catch {
    // ignore malformed url
  }
  return null;
}

function scheduleLibraryCloudSync(immediate = false): void {
  if (cloudLibrarySyncTimer) {
    clearTimeout(cloudLibrarySyncTimer);
    cloudLibrarySyncTimer = null;
  }
  const runSync = () => {
    cloudLibrarySyncTimer = null;
    if (!syncEngine.getAuthState().connected) return;
    void syncEngine.syncNow().then(() => {
      void syncEngine.sendRemoteCommand({ targetDeviceId: '*', type: 'library_sync' });
    });
  };
  if (immediate) {
    runSync();
    return;
  }
  cloudLibrarySyncTimer = setTimeout(runSync, 350);
}

function applyAmbientPaletteForTrack(track: Track | null, durationMs = 260): void {
  applyAmbientPaletteFromCover(track, durationMs);
}

function normalizeTrackMetaKey(t: Track): string {
  const title = (t.title ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\((feat|ft|with|official|video|audio|lyric|visualizer|en vivo)[^)]*\)/gi, '')
    .replace(/\[(official|video|audio|lyric|visualizer)[^\]]*\]/gi, '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const artist = (t.artists?.[0]?.name ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${title}::${artist}`;
}

const sessionPlayedTrackIds = new Set<string>();
const sessionPlayedTrackKeys = new Set<string>();
const activePlaylistExcludedIds = new Set<string>();
const activePlaylistExcludedKeys = new Set<string>();
const infiniteSeedUsedIds = new Set<string>();
const infiniteSearchUsedQueries = new Set<string>();
let replenishQueueInflightPromise: Promise<void> | null = null;

function recordSessionPlayedTrack(t: Track | null | undefined): void {
  if (!t?.id) return;
  sessionPlayedTrackIds.add(t.id);
  const k = normalizeTrackMetaKey(t);
  if (k !== '::') sessionPlayedTrackKeys.add(k);
}

function clearSessionTrackMemory(): void {
  sessionPlayedTrackIds.clear();
  sessionPlayedTrackKeys.clear();
  activePlaylistExcludedIds.clear();
  activePlaylistExcludedKeys.clear();
  infiniteSeedUsedIds.clear();
  infiniteSearchUsedQueries.clear();
}

function isArtistAliasMatch(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (
    (na === 'cruzzi' || na === 'cruz cafune') &&
    (nb === 'cruzzi' || nb === 'cruz cafune')
  ) {
    return true;
  }
  return false;
}

function parseFanCountText(txt?: string): number {
  if (!txt) return 0;
  const low = txt.trim().toLowerCase();
  const numMatch = low.match(/([\d.,]+)/);
  if (!numMatch) return 0;
  const cleanNum = Number.parseFloat(numMatch[1]!.replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.'));
  if (!Number.isFinite(cleanNum)) return 0;
  if (/\bm\b|\bmill/i.test(low)) return Math.round(cleanNum * 1_000_000);
  if (/\bmil\b|\bk\b/i.test(low)) return Math.round(cleanNum * 1_000);
  return Math.round(cleanNum);
}

export interface RemoteDeviceSnapshotItem {
  deviceId: string;
  deviceName: string;
  trackTitle: string;
  trackArtist: string;
  thumbnailUrl?: string;
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  volume: number;
  receivedAtMs?: number;
}

function sanitizeHeroImgUrl(u?: string | null): string | undefined {
  const clean = String(u ?? '').trim();
  if (!clean) return undefined;
  if (/\/images\/artist\/\/|\/artist\/d41d8cd98f00b204e9800998ecf8427e/i.test(clean)) {
    return undefined;
  }
  return clean;
}

export interface PMusicStoreState {
  // Navigation & Sheets
  activeTab: MainNavTab;
  appReady: boolean;
  homeFeedReady: boolean;
  carModeOpen: boolean;
  sidebarCollapsed: boolean;
  rightPanelOpen: boolean;
  nowPlayingOpen: boolean;
  nowPlayingTab: NowPlayingSubTab;
  eqSheetOpen: boolean;
  djPopoverOpen: boolean;
  audioPanelTab: 'dj' | 'eq' | 'display' | 'moments';
  abLoop: AbLoopRange | null;
  trackBookmarksById: Record<string, TrackBookmark[]>;
  trackTrimById: Record<string, TrackTrimRange>;
  outgoingTransitionTrack: Track | null;
  incomingTransitionTrack: Track | null;
  devicesSheetOpen: boolean;
  importModalOpen: boolean;
  createPlaylistModalOpen: boolean;
  settingsOpen: boolean;
  settingsReturnToMobileHub: boolean;
  settingsInitialCategory:
    | 'apariencia'
    | 'audio'
    | 'dj'
    | 'discord'
    | 'reproduccion'
    | 'cuenta'
    | null;
  mobileHubOpen: boolean;
  spotlightOpen: boolean;
  activeDetailView: ActiveDetailView;
  detailViewHistory: Exclude<ActiveDetailView, null>[];
  navHistory: NavHistoryEntry[];
  navHistoryIndex: number;
  canGoBack: boolean;
  canGoForward: boolean;
  selectedTrackIds: string[];
  selectedTrackItems: Track[];
  selectedCollections: SelectableCollectionItem[];
  lastSelectedAnchorId: string | null;
  selectedPlaylistId: string | null;
  isOfflineNetwork: boolean;
  isAppHidden: boolean;
  surfaceStyle: PMusicSurfaceStyle;
  liquidGlassMode: boolean;
  ambientMotionEnabled: boolean;
  graphicSaverMode: boolean;
  reducedMotionPref: boolean;
  themeId: PMusicThemeId;
  playerBarStyle: PMusicPlayerBarStyle;
  accentPreset: PMusicAccentPresetId;
  lastTrackDirection: 'next' | 'prev' | 'none';
  visualizerEnabled: boolean;
  lyricsSize: 'normal' | 'large' | 'xl';
  lyricsBlurEnabled: boolean;
  lyricsStyle: LyricsVisualStyle;
  nowPlayingBackdropStyle: NowPlayingBackdropStyle;
  nowPlayingForceDark: boolean;
  nowPlayingCleanPrefs: NowPlayingCleanPrefs;
  alwaysShuffle: boolean;
  skipSameAlbumCoverTransition: boolean;
  marqueeTextEnabled: boolean;
  showRemainingTime: boolean;
  discordRpcEnabled: boolean;
  discordRpcConfig: DiscordRpcConfig;
  discordRpcStatus: DiscordRpcStatus;
  playbackRate: number;
  preservesPitch: boolean;
  audioNormalization: boolean;
  normalizationTarget: 'quiet' | 'normal' | 'loud';
  stereoBalance: number;
  monoAudio: boolean;
  streamQuality: AudioStreamQuality;
  fastStartMode: boolean;
  downloadQuality: AudioDownloadQuality;
  currentAudioQuality: AudioPlaybackQualityInfo | null;
  offlineTrackQualityMap: Record<string, AudioPlaybackQualityInfo>;
  gdriveFlacEnabled: boolean;
  gdriveFolderId: string;
  gdriveApiKey: string;
  gdriveConnected: boolean;
  gdriveSyncing: boolean;
  gdriveIndex: DriveFlacEntry[];
  gdriveLastError: string | null;
  sleepTimerMode: 'off' | 'minutes' | 'end_of_track';
  sleepTimerRemainingSec: number;
  trackInfoModalTrack: Track | null;
  addToPlaylistModalTrack: Track | null;
  trackMenu: TrackMenuState;
  toastMessage: string | null;

  // Playback & Audio
  currentTrack: Track;
  queue: Track[];
  userQueueCount: number;
  recommendedQueue: Track[];
  sessionPrevStack: Track[];
  isLoadingRecommendedQueue: boolean;
  unshuffledQueue: Track[];
  queueIndex: number;
  shuffleEnabled: boolean;
  repeatMode: RepeatMode;
  isPlaying: boolean;
  isBuffering: boolean;
  positionSec: number;
  durationSec: number;
  volume: number;
  activeDeck: DeckId;
  isTransitioning: boolean;
  activeTransitionType?: DjTransitionType;
  transitionProgress01: number;
  transitionDurationSec: number;
  autoplayEnabled: boolean;

  // Audio Modes (DJ AutoMix, Safe Crossfade, 5-Band EQ)
  djMode: DjModeConfig;
  safeCrossfade: SafeCrossfadeConfig;
  userEq: UserEqConfig;
  trackAnalyses: Record<string, TrackAnalysis>;
  activeTransitionPlan: DeckTransitionPlan | null;

  // Synced Lyrics
  currentLyrics: LyricsDocument | null;
  activeLyricIndex: number;
  lyricsUserScrolled: boolean;

  // Home & Search & Recommendations
  homeShelves: HomeEditorialShelf[];
  searchQuery: string;
  isSearching: boolean;
  searchScope: SearchScopeTab;
  searchResults: SearchResultBundle;
  bestResult?: TopResultMatch;
  autocompleteSuggestions: AutocompleteSuggestion[];
  recentSearches: string[];
  recentSearchItems: RecentSearchItem[];
  seedArtists: SeedArtistConfig[];
  affinityProfile: ArtistAffinityRecord[];
  exploreSimilarTracks: Track[];
  exploreEmergingArtists: ArtistSummary[];
  isLoadingExplore: boolean;

  // Library & Offline Cache
  libraryCategory: LibraryCategoryTab;
  libraryFilterQuery: string;
  playlists: PlaylistRecord[];
  playlistPlayCounts: Record<string, PlaylistPlayStat>;
  dismissedPlaylistRecs: Record<string, string[]>;
  playlistAppearances: Record<string, PlaylistAppearanceEntry>;
  playlistContextMenu: { kind: 'local' | 'shared'; playlistId: string; x: number; y: number } | null;
  collectionMenu: { collection: SelectableCollectionItem; x: number; y: number } | null;
  playlistAppearanceModal: { kind: 'local' | 'shared'; playlistId: string } | null;
  playlistDownloadProgress: { playlistId: string; completed: number; total: number } | null;
  likedTracks: LikedTrackRecord[];
  playHistory: PlayHistoryRecord[];
  offlineDownloads: Record<string, OfflineDownloadStatus>;
  offlineEntries: OfflineAudioEntry[];
  offlineTrackMeta: Record<string, Track>;
  wifiOnlyDownloads: boolean;
  offlineAutoPlaylistIds: string[];

  // Importer
  importUrlInput: string;
  importProgress: ImportProgressEvent | null;
  importResult: PlaylistImportResult | null;
  importError: string | null;
  importActiveName: string | null;
  importBackgroundDismissed: boolean;

  // Sync & Connect Devices
  syncMode: SyncMode;
  selfDeviceId: string;
  deviceName: string;
  supabaseUrlInput: string;
  supabaseAnonKeyInput: string;
  authState: SyncAuthState;
  onlineDevices: DevicePresenceState[];
  lastTransferBanner: string | null;
  remoteControlledDeviceId: string | null;
  remoteDeviceSnapshot: RemoteDeviceSnapshotItem | null;
  remoteDeviceSnapshotsById: Record<string, RemoteDeviceSnapshotItem>;

  // Onboarding, Profile, Social & Wrapped
  authOnboardingOpen: boolean;
  needsProfileSetup: boolean;
  userProfile: UserProfile | null;
  authCallbackError: string | null;
  favoriteArtists: FavoriteArtistRecord[];
  friends: FriendRecord[];
  sharedPlaylists: SharedPlaylistRecord[];
  socialSubTab: SocialSubTab;
  shareListeningActivity: boolean;
  publicProfileEnabled: boolean;
  friendActivities: Record<string, FriendListeningActivity>;
  friendProfilesCache: Record<string, FriendPublicProfile>;
  blendGeneratingForUserId: string | null;
  activeChatFriendId: string | null;
  directMessagesByFriend: Record<string, DirectMessageRecord[]>;
  unreadDmCounts: Record<string, number>;
  personalTopStats: Record<TopStatsWindow, PeriodTopStats | null>;
  minimizeToTrayOnClose: boolean;
  desktopTrackNotifications: boolean;
  releaseNotificationsEnabled: boolean;
  releaseNotifications: ReleaseNotificationItem[];
  releaseNotificationsChecking: boolean;
  notificationsPanelOpen: boolean;
  activeJamCode: string | null;
  activeJamSession: JamSessionRecord | null;
  activeJamRole: 'host' | 'guest' | null;
  activeJamRequests: JamRequestRecord[];
  activeJamParticipants: JamParticipant[];
  jamInviteModalOpen: boolean;
  jamAllowGuestPlaybackControls: boolean;
  jamGuestAudioMode: 'local_and_host' | 'host_only';
  pendingJamJoinCode: string | null;
  globalActiveJams: JamSessionRecord[];
  wrappedModalOpen: boolean;
  recapLoading: boolean;
  isRecapPlayback: boolean;
  recapAudioSilent: boolean;
  recapMuted: boolean;
  wrappedSummary: WrappedSummary | null;
  recapSummary: RecapSummary | null;
  recapPeriod: RecapPeriod;
  wrappedSoundtrackTracks: Track[];
  wrappedSeasonActive: boolean;
  wrappedLocalCount: number;
  artistHeroMetaById: Record<string, { bannerUrl?: string; avatarUrl?: string; subscribersText?: string; topSong?: Track }>;
  albumTrackCountById: Record<string, number>;

  // Actions
  initApp: () => Promise<void>;
  setActiveTab: (tab: MainNavTab) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setRightPanelOpen: (open: boolean) => void;
  setNowPlayingOpen: (open: boolean) => void;
  setNowPlayingTab: (tab: NowPlayingSubTab) => void;
  setEqSheetOpen: (open: boolean) => void;
  setDjPopoverOpen: (open: boolean) => void;
  setAudioPanelTab: (tab: 'dj' | 'eq' | 'display' | 'moments') => void;
  setAbLoopPointA: (sec?: number) => void;
  setAbLoopPointB: (sec?: number) => void;
  clearAbLoop: () => void;
  addTrackBookmark: (timeSec?: number, label?: string) => void;
  removeTrackBookmark: (trackId: string, bookmarkId: string) => void;
  setTrackTrim: (trackId: string, patch: { startSec?: number | null; endSec?: number | null }) => void;
  clearTrackTrim: (trackId: string) => void;
  setCarModeOpen: (open: boolean) => void;
  setAppHidden: (hidden: boolean) => void;
  playFromVoiceQuery: (query: string) => Promise<void>;
  setDevicesSheetOpen: (open: boolean) => void;
  setImportModalOpen: (open: boolean) => void;
  setCreatePlaylistModalOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setMobileHubOpen: (open: boolean) => void;
  openSettingsCategory: (
    cat: 'apariencia' | 'audio' | 'dj' | 'discord' | 'reproduccion' | 'cuenta'
  ) => void;
  clearPlayHistory: () => Promise<void>;
  setSpotlightOpen: (open: boolean) => void;
  openArtistDetail: (
    artistId: string,
    hint?: { name?: string; thumbnailUrl?: string }
  ) => Promise<void>;
  prefetchArtistDetail: (
    artistId: string,
    hint?: { name?: string; thumbnailUrl?: string }
  ) => void;
  openAlbumDetail: (
    albumId: string,
    hint?: { title?: string; artist?: string; thumbnailUrl?: string }
  ) => Promise<void>;
  prefetchAlbumDetail: (
    albumId: string,
    hint?: { title?: string; artist?: string; thumbnailUrl?: string }
  ) => void;
  openPlaylistDetail: (
    playlistId: string,
    hint?: { title?: string; author?: string; thumbnailUrl?: string; trackCount?: number }
  ) => Promise<void>;
  prefetchPlaylistDetail: (playlistId: string) => void;
  prefetchTrackStream: (track: Track, immediate?: boolean, disk?: boolean) => void;
  cancelPrefetchTrackStream: (trackId?: string) => void;
  openEditorialMixDetail: (playlist: PlaylistDetail['playlist'], tracks: Track[]) => void;
  fetchTrackCredits: (track: Track) => Promise<TrackCredits | null>;
  openLocalPlaylistDetail: (playlistId: string) => void;
  openSharedPlaylistDetail: (sharedId: string) => void;
  openFriendPlaylistDetail: (
    playlist: PublicPlaylistSummary,
    ownerUsername: string,
    ownerDisplayName: string
  ) => void;
  closeDetailView: () => void;
  navigateBack: () => void;
  navigateForward: () => void;
  selectTrackExplorer: (
    track: Track,
    pool: Track[],
    opts?: { ctrl?: boolean; shift?: boolean; playlistId?: string | null }
  ) => void;
  selectAllTracks: (pool: Track[], playlistId?: string | null) => void;
  setTrackSelectionBatch: (
    tracks: Track[],
    playlistId?: string | null,
    collections?: SelectableCollectionItem[]
  ) => void;
  resolveCollectionTracks: (collection: SelectableCollectionItem) => Promise<Track[]>;
  resolveSelectedTracks: () => Promise<Track[]>;
  clearTrackSelection: () => void;
  addTracksToPlaylistBatch: (playlistId: string, tracks: Track[]) => Promise<number>;
  reorderPlaylists: (fromId: string, toId: string) => void;
  showToast: (message: string) => void;
  openTrackMenu: (track: Track, x: number, y: number, playlistId?: string) => void;
  closeTrackMenu: () => void;
  openCollectionMenu: (collection: SelectableCollectionItem, x: number, y: number) => void;
  closeCollectionMenu: () => void;

  // Playback Actions
  playTrack: (
    track: Track,
    newQueue?: Track[],
    startSec?: number,
    direction?: 'next' | 'prev',
    opts?: {
      preserveQueueOrder?: boolean;
      isAutoErrorSkip?: boolean;
      isAutoAdvance?: boolean;
      loadTimeoutMs?: number;
    }
  ) => Promise<void>;
  playCollection: (
    tracks: Track[],
    options?: {
      forceShuffle?: boolean;
      isPlaylist?: boolean;
      startIndex?: number;
    }
  ) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  nextTrack: (isAutoAdvance?: boolean) => Promise<void>;
  prevTrack: () => Promise<void>;
  toggleShuffle: () => void;
  cycleRepeatMode: () => void;
  seekTo: (positionSec: number) => void;
  setVolume: (volume01: number) => void;
  toggleMute: () => void;
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  removeQueueItem: (index: number) => void;
  clearUpNextQueue: () => void;
  addToQueue: (track: Track) => void;
  addTracksToQueue: (tracks: Track[], label?: string) => void;
  enqueueCollectionItem: (item: SelectableCollectionItem) => Promise<void>;
  playNextInQueue: (track: Track) => void;
  insertTracksIntoQueueAt: (tracks: Track[], targetRealIndex: number) => void;
  playQueueIndex: (index: number) => Promise<void>;
  replenishRecommendedQueue: (force?: boolean, opts?: { append?: boolean }) => Promise<void>;
  loadMoreRecommendedQueue: () => Promise<void>;
  promoteRecommendedTrack: (trackId: string) => void;
  dismissRecommendedTrack: (trackId: string) => void;
  moveRecommendedQueueItem: (fromIndex: number, toIndex: number) => void;
  startTrackRadio: (track: Track, withDj?: boolean) => Promise<void>;
  playArtistShuffled: (
    artist: ArtistSummary,
    topSongs: Track[],
    albums?: AlbumSummary[],
    singles?: AlbumSummary[]
  ) => Promise<void>;
  startFullDjRadio: () => Promise<void>;
  setAutoplayEnabled: (enabled: boolean) => void;
  setAmbientMotionEnabled: (enabled: boolean) => void;
  setNowPlayingBackdropStyle: (style: NowPlayingBackdropStyle) => void;
  setNowPlayingForceDark: (enabled: boolean) => void;
  setNowPlayingMusicOnlyMode: (enabled: boolean) => void;
  setNowPlayingCleanPrefs: (patch: Partial<NowPlayingCleanPrefs>) => void;
  setAlwaysShuffle: (enabled: boolean) => void;
  setSkipSameAlbumCoverTransition: (enabled: boolean) => void;
  setMarqueeTextEnabled: (enabled: boolean) => void;
  setShowRemainingTime: (enabled: boolean) => void;

  // DJ AutoMix & EQ Actions
  toggleDjMode: (enabled?: boolean) => Promise<void>;
  setDjSessionStyle: (style: DjSessionStyle) => Promise<void>;
  toggleDjFx: (fx: keyof DjFxToggles) => void;
  triggerDjMixNow: () => Promise<void>;
  setSafeCrossfade: (config: Partial<SafeCrossfadeConfig>) => void;
  setEqPreset: (presetId: UserEqPresetId) => void;
  setEqBandGain: (bandIndex: number, gainDb: number) => void;
  setEqEnabled: (enabled: boolean) => void;

  // Lyrics Actions
  loadLyricsForTrack: (track: Track) => Promise<void>;
  setLyricsUserScrolled: (scrolled: boolean) => void;

  // Search & Recommendations Actions
  setSearchQuery: (query: string, immediate?: boolean) => Promise<void>;
  submitSearch: (query?: string) => Promise<void>;
  setSearchScope: (scope: SearchScopeTab) => void;
  clearRecentSearches: () => void;
  addRecentSearchTrack: (track: Track) => void;
  addRecentSearchArtist: (artist: { id: string; name: string; thumbnailUrl: string }) => void;
  removeRecentSearchItem: (id: string) => void;
  clearRecentSearchItems: () => void;
  toggleFavoriteArtist: (artist: {
    id: string;
    name: string;
    thumbnailUrl?: string;
  }) => Promise<boolean>;
  isArtistFavorite: (artistIdOrName: string) => boolean;
  setPlaylistShareMetadata: (
    playlistId: string,
    patch: { shareCode?: string | null; isCollaborative?: boolean; isPublicLink?: boolean }
  ) => Promise<void>;
  setSocialSubTab: (tab: SocialSubTab) => void;
  setActiveJamCode: (code: string | null) => void;
  openJamView: () => void;
  setJamInviteModalOpen: (open: boolean) => void;
  hydrateSocialAndSubscribe: () => Promise<void>;
  startJam: (opts?: {
    allowGuestDirectAdd?: boolean;
    allowGuestPlaybackControls?: boolean;
    maxRequestsPerGuest?: number;
    openSheet?: boolean;
  }) => Promise<JamSessionRecord | null>;
  joinJamInApp: (
    code: string,
    audioMode?: 'local_and_host' | 'host_only'
  ) => Promise<JamSessionRecord | null>;
  setJamAllowGuestPlaybackControls: (enabled: boolean) => void;
  setJamGuestAudioMode: (mode: 'local_and_host' | 'host_only') => void;
  openJamJoinPrompt: (code: string) => void;
  closeJamJoinPrompt: () => void;
  refreshGlobalActiveJams: () => Promise<void>;
  leaveOrEndJam: (reason?: string) => Promise<void>;
  checkJamIdleAutoEnd: (nowMs?: number) => Promise<boolean>;
  addTrackToActiveJam: (track: Track, playNext?: boolean) => Promise<void>;
  modifyJamQueueAsGuest: (
    op: 'move' | 'remove' | 'add_next',
    targetTrackId: string,
    toUpNextIndex?: number,
    track?: Track
  ) => Promise<void>;
  approveJamRequest: (req: JamRequestRecord) => Promise<void>;
  rejectJamRequest: (req: JamRequestRecord) => Promise<void>;
  updateJamSettings: (patch: {
    allowGuestDirectAdd?: boolean;
    maxRequestsPerGuest?: number;
  }) => Promise<void>;
  sendFriendRequestToUser: (targetUserId: string) => Promise<void>;
  respondToFriendRequest: (
    friendshipId: string,
    status: 'accepted' | 'declined',
    username?: string
  ) => Promise<void>;
  togglePlaylistCollaborative: (playlistId: string) => Promise<SharedPlaylistRecord | null>;
  inviteFriendToPlaylist: (
    playlistIdOrSharedId: string,
    friendUserId: string
  ) => Promise<SharedPlaylistRecord | null>;
  createCollaborativePlaylist: (
    name: string,
    friendIds?: string[],
    initialTracks?: Track[]
  ) => Promise<SharedPlaylistRecord | null>;
  createBlendWithFriend: (friend: FriendRecord) => Promise<SharedPlaylistRecord | null>;
  setPublicProfileEnabled: (enabled: boolean) => void;
  openFriendProfile: (userId: string) => Promise<void>;
  syncOwnPublicSocialProfile: () => Promise<void>;
  openChatWithFriend: (friendUserId: string) => Promise<void>;
  loadDirectMessagesWithFriend: (friendUserId: string) => Promise<void>;
  sendFriendChatMessage: (
    friendUserId: string,
    input: {
      messageType: DirectMessageType;
      body?: string;
      payload?: DirectMessagePayload | null;
    }
  ) => Promise<DirectMessageRecord | null>;
  sendJamInviteToFriendChat: (friendUserId: string) => Promise<DirectMessageRecord | null>;
  addTrackToCollaborativePlaylist: (sharedId: string, track: Track) => Promise<void>;
  removeTrackFromCollaborativePlaylist: (sharedId: string, trackId: string) => Promise<void>;
  joinSharedPlaylistLink: (shareCode: string) => Promise<SharedPlaylistRecord | null>;
  updateUserProfile: (input: {
    displayName: string;
    avatarUrl?: string | null;
    username?: string;
  }) => Promise<UserProfile>;
  addSeedArtist: (name: string) => Promise<void>;
  removeSeedArtist: (artistKey: string) => Promise<void>;
  resetTasteProfile: () => Promise<void>;
  refreshHomeRecommendations: (clearHistory?: boolean) => Promise<void>;

  // Library & Offline Actions
  setLibraryCategory: (cat: LibraryCategoryTab) => void;
  setLibraryFilterQuery: (q: string) => void;
  recordPlaylistPlay: (playlist: Pick<PlaylistRecord, 'id' | 'name'>) => void;
  createPlaylist: (name: string, description?: string, tracks?: Track[]) => Promise<PlaylistRecord>;
  renamePlaylist: (playlistId: string, name: string) => Promise<void>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  deleteOrLeaveSharedPlaylistById: (sharedId: string) => Promise<void>;
  duplicatePlaylist: (playlistId: string) => Promise<PlaylistRecord | null>;
  openPlaylistContextMenu: (
    kind: 'local' | 'shared',
    playlistId: string,
    x: number,
    y: number
  ) => void;
  closePlaylistContextMenu: () => void;
  openPlaylistAppearanceModal: (kind: 'local' | 'shared', playlistId: string) => void;
  closePlaylistAppearanceModal: () => void;
  updatePlaylistAppearance: (
    kind: 'local' | 'shared',
    playlistId: string,
    patch: PlaylistAppearanceEntry
  ) => Promise<void>;
  downloadPlaylistOffline: (
    playlistId: string,
    tracks: Track[],
    playlistName?: string
  ) => Promise<void>;
  cancelPlaylistDownload: () => void;
  copyPlaylistTracksTo: (sourcePlaylistId: string, targetPlaylistId: string) => Promise<number>;
  addTrackToPlaylist: (playlistId: string, track: Track) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  removePlaylistDuplicates: (playlistId: string) => Promise<number>;
  removePlaylistTrackIndices: (playlistId: string, indices: number[]) => Promise<number>;
  reorderPlaylistTrack: (playlistId: string, fromIndex: number, toIndex: number) => Promise<void>;
  reorderPlaylistTracksBlock: (
    playlistId: string,
    fromIndices: number[],
    targetIndex: number,
    anchorIndex?: number
  ) => Promise<void>;
  likeTrackIfNeeded: (track: Track) => Promise<void>;
  searchTracksForPlaylist: (query: string) => Promise<Track[]>;
  dismissPlaylistRecommendation: (playlistId: string, trackId: string) => void;
  fetchPlaylistRecommendations: (
    playlistId: string,
    options?: { seedTrack?: Track; excludeIds?: string[] }
  ) => Promise<Track[]>;
  toggleLike: (track?: Track) => Promise<void>;
  downloadTrackOffline: (track: Track, options?: { silent?: boolean; skipPostScan?: boolean }) => Promise<void>;
  removeOfflineTrack: (trackId: string) => Promise<void>;
  clearAllOfflineTracks: () => Promise<void>;
  removePlaylistOffline: (playlistId: string) => Promise<void>;
  setWifiOnlyDownloads: (enabled: boolean) => void;
  clearOfflineCache: () => Promise<void>;

  // Importer Actions
  setImportUrlInput: (url: string) => void;
  setImportBackgroundDismissed: (dismissed: boolean) => void;
  startPlaylistImport: (url?: string) => Promise<void>;
  startRawTracksPlaylistImport: (
    name: string,
    tracks: Array<{ title: string; artists: string[]; durationSec?: number }>
  ) => Promise<void>;
  cancelPlaylistImport: () => void;
  saveImportedPlaylistToLibrary: (selectedIndices?: number[]) => Promise<void>;

  // Sync & Connect Actions
  savedAccounts: SavedAccountSlot[];
  configureSupabase: (url: string, anonKey: string, deviceName?: string) => Promise<void>;
  setDeviceName: (deviceName: string) => Promise<void>;
  signInSupabase: (email: string, password: string) => Promise<void>;
  signUpSupabase: (
    email: string,
    password: string
  ) => Promise<{ userId: string; needsEmailConfirmation: boolean }>;
  signInWithGoogle: () => Promise<void>;
  handleAuthCallbackUrl: (callbackUrl: string) => Promise<void>;
  signOutSupabase: () => Promise<void>;
  switchSavedAccount: (userId: string) => Promise<void>;
  prepareAddSecondaryAccount: () => Promise<void>;
  removeSavedAccount: (userId: string) => Promise<void>;
  setAuthOnboardingOpen: (open: boolean) => void;
  continueAsGuest: () => void;
  saveUserProfile: (input: {
    username: string;
    displayName: string;
    avatarUrl?: string | null;
  }) => Promise<void>;
  recheckUserProfile: () => Promise<'found' | 'not_found' | 'error'>;
  checkUsernameAvailable: (username: string) => Promise<boolean>;
  openRecapModal: (period?: RecapPeriod) => Promise<void>;
  closeRecapModal: () => void;
  enterRecapPreview: (
    track: Track | null,
    options?: { startSec?: number; silentOnOfflineMiss?: boolean; crossfade?: boolean }
  ) => Promise<'playing' | 'silent_offline' | 'muted' | 'none'>;
  restorePlaybackAfterRecap: () => Promise<void>;
  setRecapMuted: (muted: boolean) => void;
  openWrappedModal: (year?: number) => Promise<void>;
  closeWrappedModal: () => void;
  setMinimizeToTrayOnClose: (enabled: boolean) => void;
  setDesktopTrackNotifications: (enabled: boolean) => void;
  setReleaseNotificationsEnabled: (enabled: boolean) => void;
  setNotificationsPanelOpen: (open: boolean) => void;
  checkNewArtistReleases: (force?: boolean) => Promise<void>;
  markReleaseNotificationRead: (id: string) => void;
  markAllReleaseNotificationsRead: () => void;
  playReleaseNotification: (item: ReleaseNotificationItem) => Promise<void>;
  setShareListeningActivity: (enabled: boolean) => void;
  loadPersonalTopStats: (window: TopStatsWindow) => Promise<PeriodTopStats>;
  playFriendActivityTrack: (activity: FriendListeningActivity) => Promise<void>;
  pairDemoCompanionDevice: () => void;
  sendRemoteDeviceCommand: (
    targetDeviceId: string,
    action:
      | 'play'
      | 'pause'
      | 'toggle'
      | 'next'
      | 'prev'
      | 'seek'
      | 'volume'
      | 'request_state'
      | 'pull_transfer',
    volume01?: number,
    positionMs?: number
  ) => Promise<void>;
  transferPlaybackToDevice: (targetDeviceId: string) => Promise<void>;
  pullPlaybackFromDevice: (sourceDeviceId: string) => Promise<void>;
  setRemoteControlledDevice: (deviceId: string | null) => void;
  setSurfaceStyle: (style: PMusicSurfaceStyle) => void;
  setLiquidGlassMode: (enabled: boolean) => void;
  setGraphicSaverMode: (enabled: boolean) => void;
  setReducedMotionPref: (enabled: boolean) => void;
  setTheme: (themeId: PMusicThemeId) => void;
  setPlayerBarStyle: (style: PMusicPlayerBarStyle) => void;
  setAccentPreset: (accent: PMusicAccentPresetId) => void;
  setVisualizerEnabled: (enabled: boolean) => void;
  setLyricsSize: (size: 'normal' | 'large' | 'xl') => void;
  setLyricsBlurEnabled: (enabled: boolean) => void;
  setLyricsStyle: (style: LyricsVisualStyle) => void;
  setPlaybackRate: (rate: number) => void;
  setPreservesPitch: (preserves: boolean) => void;
  setAudioNormalization: (enabled: boolean) => void;
  setNormalizationTarget: (target: 'quiet' | 'normal' | 'loud') => void;
  setStereoBalance: (pan: number) => void;
  setMonoAudio: (enabled: boolean) => void;
  setStreamQuality: (quality: AudioStreamQuality) => void;
  setFastStartMode: (enabled: boolean) => void;
  setDownloadQuality: (quality: AudioDownloadQuality) => void;
  setGdriveConfig: (patch: { enabled?: boolean; folderUrlOrId?: string; apiKey?: string }) => void;
  connectGoogleDriveFlac: () => Promise<void>;
  syncGoogleDriveFlacIndex: (opts?: { silent?: boolean }) => Promise<number>;
  disconnectGoogleDriveFlac: () => Promise<void>;
  setDjStemSculpting: (enabled: boolean) => void;
  setDjVocalClashProtection: (enabled: boolean) => void;
  setDjAutoReorder: (enabled: boolean) => void;
  setDiscordRpcEnabled: (enabled: boolean) => void;
  setDiscordRpcConfig: (patch: Partial<DiscordRpcConfig>, reconnect?: boolean) => Promise<void>;
  reconnectDiscordRpc: () => Promise<void>;
  refreshDiscordRpcStatus: () => Promise<void>;
  setSleepTimer: (minutes: number | 'end_of_track') => void;
  cancelSleepTimer: () => void;
  setTrackInfoModalTrack: (track: Track | null) => void;
  setAddToPlaylistModalTrack: (track: Track | null) => void;
  exportLibraryJson: () => string;
  importLibraryJson: (rawJson: string) => Promise<number>;
  refreshExploreDiscovery: (force?: boolean) => Promise<void>;
}

export const LAST_PLAYBACK_STORAGE_KEY = 'pmusic_last_playback_v1';
const FALLBACK_DEFAULT_TRACK_ID = FALLBACK_TRACKS[0]?.id ?? 'cc_me_muevo_01';

export interface LastPlaybackSnapshot {
  track: Track;
  positionSec: number;
  queue: Track[];
  queueIndex: number;
  savedAt: number;
  userInitiated?: boolean;
}

function isFallbackDefaultTrack(track: Track | null | undefined): boolean {
  return Boolean(track?.id && track.id === FALLBACK_DEFAULT_TRACK_ID);
}

export function isRealPlaybackSnapshot(
  snap: LastPlaybackSnapshot | null | undefined
): snap is LastPlaybackSnapshot {
  return Boolean(
    snap?.track?.id &&
      snap.track.title &&
      (!isFallbackDefaultTrack(snap.track) || snap.userInitiated === true)
  );
}

export function parseLastPlaybackSnapshotJson(
  raw: string | null | undefined
): LastPlaybackSnapshot | null {
  try {
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastPlaybackSnapshot>;
    if (!parsed?.track?.id || !parsed.track.title) return null;
    const track = canonicalizeTrackArtists(parsed.track);
    const rawQueue = Array.isArray(parsed.queue)
      ? parsed.queue.filter((t): t is Track => Boolean(t?.id && t?.title)).map(canonicalizeTrackArtists)
      : [track];
    const queue = rawQueue.length > 0 ? rawQueue : [track];
    let queueIndex =
      typeof parsed.queueIndex === 'number' && Number.isFinite(parsed.queueIndex)
        ? Math.max(0, Math.min(queue.length - 1, Math.round(parsed.queueIndex)))
        : queue.findIndex((t) => t.id === track.id);
    if (queueIndex < 0) queueIndex = 0;
    const positionSec =
      typeof parsed.positionSec === 'number' && Number.isFinite(parsed.positionSec)
        ? Math.max(0, parsed.positionSec)
        : 0;
    const snap: LastPlaybackSnapshot = {
      track,
      positionSec,
      queue,
      queueIndex,
      savedAt: Number(parsed.savedAt ?? Date.now()),
      ...(parsed.userInitiated === true ? { userInitiated: true } : {}),
    };
    return isRealPlaybackSnapshot(snap) ? snap : null;
  } catch {
    return null;
  }
}

export function readLastPlaybackSnapshot(): LastPlaybackSnapshot | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return parseLastPlaybackSnapshotJson(localStorage.getItem(LAST_PLAYBACK_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function writeLastPlaybackSnapshot(
  track: Track | null | undefined,
  positionSec: number,
  queue: readonly Track[],
  queueIndex: number,
  options?: { userInitiated?: boolean; persistToDisk?: boolean }
): void {
  try {
    if (!track?.id) return;
    if (isFallbackDefaultTrack(track) && options?.userInitiated !== true) {
      return;
    }
    // Slice at most 20 tracks around queueIndex so localStorage writes stay tiny (<10KB) even on 100k queues
    const safeIdx = Math.max(0, Math.min(Math.max(0, queue.length - 1), queueIndex));
    const sliceStart = Math.max(0, safeIdx - 3);
    const sliceEnd = Math.min(queue.length, sliceStart + 20);
    const compactQueue = queue.length > 0 ? queue.slice(sliceStart, sliceEnd) : [track];
    const compactIdx = Math.max(0, Math.min(compactQueue.length - 1, safeIdx - sliceStart));
    const payload: LastPlaybackSnapshot = {
      track,
      positionSec: Number.isFinite(positionSec) ? Math.max(0, positionSec) : 0,
      queue: compactQueue,
      queueIndex: compactIdx,
      savedAt: Date.now(),
      userInitiated: Boolean(options?.userInitiated || !isFallbackDefaultTrack(track)),
    };
    const json = JSON.stringify(payload);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LAST_PLAYBACK_STORAGE_KEY, json);
    }
    if (options?.persistToDisk !== false) {
      void writeDesktopVaultItem(LAST_PLAYBACK_STORAGE_KEY, json).catch(() => {});
      if (!isDesktopRuntime()) {
        void defaultPlatformBridge.preferencesStorage
          .setItem(LAST_PLAYBACK_STORAGE_KEY, json)
          .catch(() => {});
      }
    }
  } catch {
    // ignore storage quota errors
  }
}

const canonicalFallbackQueue = FALLBACK_TRACKS.map(canonicalizeTrackArtists);
let lastTransferReceivedAtMs = 0;
let lastTransferOriginDeviceId = '';
let lastPersistedSessionAtMs = 0;

function persistActivePlaybackSession(force = false): void {
  const st = usePMusicStore.getState();
  if (!st.currentTrack?.id || st.isOfflineNetwork || st.isRecapPlayback) return;
  if (!syncEngine.getAuthState().connected) return;
  const now = Date.now();
  if (!force && now - lastPersistedSessionAtMs < 12_000) return;
  lastPersistedSessionAtMs = now;
  const livePos = getLivePlaybackPosition();
  void syncEngine
    .persistDeviceSession({
      track: st.currentTrack,
      queue: st.queue,
      queueIndex: st.queueIndex,
      positionMs: Math.round(Math.max(0, livePos.positionSec) * 1000),
      isPlaying: st.isPlaying,
      volume: st.volume,
      djModeEnabled: st.djMode.enabled,
      djSessionStyle: st.djMode.style,
      sentAtEpochMs: now,
    })
    .catch(() => {});
}
const restoredPlaybackSnapshot = readLastPlaybackSnapshot();
const initialTrack = restoredPlaybackSnapshot?.track ?? canonicalFallbackQueue[0]!;
const initialQueue = restoredPlaybackSnapshot?.queue ?? canonicalFallbackQueue;
const initialQueueIndex = restoredPlaybackSnapshot?.queueIndex ?? 0;
const initialPositionSec = restoredPlaybackSnapshot?.positionSec ?? 0;
const initialBundle = {
  query: '',
  topResult: { kind: 'artist' as const, item: FALLBACK_ARTISTS[0]! },
  songs: [...canonicalFallbackQueue],
  videos: canonicalFallbackQueue.slice(0, 4),
  artists: [...FALLBACK_ARTISTS],
  albums: [...FALLBACK_ALBUMS],
  playlists: [...FALLBACK_PLAYLISTS],
};

let initialized = false;
let previousVolumeBeforeMute = 0.85;
let pendingNextUserQueueCount: number | null = null;
let hasUserPlayedThisSession = false;
let lastDiskPlaybackSaveAtMs = 0;

async function fetchCloudProfileStatus(): Promise<ProfileLookupResult> {
  if (typeof syncEngine.getProfileStatus === 'function') {
    return syncEngine.getProfileStatus();
  }
  const prof = (await syncEngine.getProfile?.()) ?? null;
  return prof ? { status: 'found', profile: prof } : { status: 'not_found' };
}

export const usePMusicStore = create<PMusicStoreState>((set, get) => {
  let mediaController: MediaSessionController | null = null;
  function getMediaController(): MediaSessionController {
    if (!mediaController) {
      mediaController = new MediaSessionController({
        platformBridge: defaultPlatformBridge,
        onAction: (action) => {
          const stNow = get();
          const playing = stNow.isPlaying;
          if (action.type === 'toggle' || action.type === 'play') {
            if (action.type === 'play' && playing) return;
            if (!playing && !stNow.currentTrack?.id) {
              const fallback =
                stNow.queue[0] ??
                stNow.playHistory[0]?.track ??
                stNow.likedTracks[0]?.track ??
                stNow.homeShelves.flatMap((s) => s.tracks ?? [])[0];
              if (fallback) {
                void stNow.playTrack(
                  fallback,
                  stNow.queue.length > 0 ? stNow.queue : [fallback]
                );
                return;
              }
            }
            void stNow.togglePlayPause();
          } else if (action.type === 'pause') {
            if (playing) void stNow.togglePlayPause();
          } else if (action.type === 'stop') {
            if (playing) void stNow.togglePlayPause();
          } else if (action.type === 'nexttrack') {
            void stNow.nextTrack();
          } else if (action.type === 'previoustrack') {
            void stNow.prevTrack();
          } else if (action.type === 'seekto' && typeof action.seekTimeSec === 'number') {
            stNow.seekTo(action.seekTimeSec);
          } else if (action.type === 'shuffle') {
            stNow.toggleShuffle();
          } else if (action.type === 'repeat') {
            stNow.cycleRepeatMode();
          }
        },
      });
    }
    return mediaController;
  }

  function cancelPlaybackLoadWatchdog(): void {
    ++playbackWatchdogTicket;
    if (playbackWatchdogTimer) {
      clearTimeout(playbackWatchdogTimer);
      playbackWatchdogTimer = null;
    }
    if (playbackWatchdogAutoSkipTimer) {
      clearTimeout(playbackWatchdogAutoSkipTimer);
      playbackWatchdogAutoSkipTimer = null;
    }
    playbackWatchdogTrackId = '';
    playbackWatchdogStartSec = 0;
    playbackWatchdogStartedAtMs = 0;
    playbackWatchdogTimeoutMs = PLAYBACK_LOAD_TIMEOUT_MS;
    playbackWatchdogConfirmed = false;
  }

  function confirmPlaybackLoadStarted(trackId: string): void {
    if (!trackId || playbackWatchdogTrackId !== trackId || playbackWatchdogConfirmed) return;
    playbackWatchdogConfirmed = true;
    if (playbackWatchdogTimer) {
      clearTimeout(playbackWatchdogTimer);
      playbackWatchdogTimer = null;
    }
  }

  function handlePlaybackLoadFailure(
    failedTrack: Track | null | undefined,
    reason: 'timeout' | 'error',
    errMessage?: string
  ): void {
    const loadStartedAt = playbackWatchdogStartedAtMs;
    cancelPlaybackLoadWatchdog();
    const st = get();
    if (!failedTrack?.id || st.currentTrack?.id !== failedTrack.id) {
      return;
    }
    const onlineNow =
      !st.isOfflineNetwork && (typeof navigator === 'undefined' || navigator.onLine !== false);
    const isGuest = st.activeJamRole === 'guest' && st.activeJamSession?.active;
    const hasNextInQueue = Boolean(
      getUpcomingDjTarget(st) || (st.autoplayEnabled && onlineNow && st.recommendedQueue.length > 0)
    );
    const nowMs = Date.now();
    const isDuplicateErr =
      lastErrorSkipGuard.trackId === failedTrack.id && nowMs - lastErrorSkipGuard.atMs < 1200;
    if (isDuplicateErr) return;

    // On very first track after app launch/update, allow at most ONE quick cold-start retry
    // ONLY when the failure arrived fast (< 2.2s elapsed) and strictly within the original 5s deadline.
    const elapsedSinceLoadStart =
      loadStartedAt > 0 ? nowMs - loadStartedAt : PLAYBACK_LOAD_TIMEOUT_MS;
    const originalDeadlineMs =
      loadStartedAt > 0 ? loadStartedAt + PLAYBACK_LOAD_TIMEOUT_MS : nowMs;
    if (
      reason === 'error' &&
      isLiveRuntime() &&
      !isVitestEnv() &&
      onlineNow &&
      !isGuest &&
      !st.isRecapPlayback &&
      !hasSuccessfulAudioPlay &&
      firstTrackColdRetryId !== failedTrack.id &&
      elapsedSinceLoadStart < 2200 &&
      originalDeadlineMs - nowMs >= 2000
    ) {
      firstTrackColdRetryId = failedTrack.id;
      fastStartOverrideForTrack = null;
      const coldRetryTrack = failedTrack;
      const probeWaitMs = Math.min(1000, Math.max(250, originalDeadlineMs - nowMs - 1600));
      set({ isBuffering: true });
      void waitForLocalApiReady(probeWaitMs).then(() => {
        const cur = get();
        if (cur.currentTrack?.id !== coldRetryTrack.id || (!cur.isPlaying && !cur.isBuffering)) {
          return;
        }
        const remainingAfterReadyMs = originalDeadlineMs - Date.now();
        if (remainingAfterReadyMs < 1600) {
          handlePlaybackLoadFailure(coldRetryTrack, 'error', errMessage);
          return;
        }
        void cur.playTrack(
          coldRetryTrack,
          cur.queue.length > 0 ? cur.queue : undefined,
          cur.positionSec || 0,
          'next',
          {
            preserveQueueOrder: true,
            isAutoErrorSkip: true,
            loadTimeoutMs: remainingAfterReadyMs,
          }
        );
      });
      return;
    }

    if (!onlineNow) {
      audioEngine.abortActiveLoad();
      set({ isBuffering: false, isPlaying: false });
      syncDiscordPresenceState();
      st.showToast('Sin conexión — reproducción detenida');
      return;
    }

    if (
      !isGuest &&
      !st.isRecapPlayback &&
      hasNextInQueue &&
      consecutivePlaybackErrors < 5
    ) {
      consecutivePlaybackErrors += 1;
      lastErrorSkipGuard = { trackId: failedTrack.id, atMs: nowMs };
      if (reason === 'timeout') {
        st.showToast(`No se pudo cargar «${failedTrack.title}» — pasando a la siguiente`);
      } else {
        st.showToast(`Saltando «${failedTrack.title}» — no disponible`);
      }
      const failedId = failedTrack.id;
      if (reason === 'timeout') {
        if (get().currentTrack?.id === failedId) {
          pendingLoadFailureSkipContext = { failedTrackId: failedId };
          void get().nextTrack(true);
        }
      } else {
        playbackWatchdogAutoSkipTimer = setTimeout(() => {
          playbackWatchdogAutoSkipTimer = null;
          if (get().currentTrack?.id === failedId) {
            pendingLoadFailureSkipContext = { failedTrackId: failedId };
            void get().nextTrack(true);
          }
        }, 120);
        (playbackWatchdogAutoSkipTimer as { unref?: () => void }).unref?.();
      }
      return;
    }

    audioEngine.abortActiveLoad();
    set({ isBuffering: false, isPlaying: false });
    syncDiscordPresenceState();
    if (hasNextInQueue && consecutivePlaybackErrors >= MAX_CONSECUTIVE_AUTO_SKIPS) {
      st.showToast(
        'No se pudieron cargar 5 canciones seguidas. Comprueba tu conexión e inténtalo de nuevo.'
      );
    } else if (reason === 'timeout') {
      st.showToast(`No se pudo cargar «${failedTrack.title}» — no hay más canciones en la cola`);
    } else {
      st.showToast(errMessage || 'No se pudo cargar el audio completo de esta pista');
    }
  }

  function armPlaybackLoadWatchdog(
    track: Track,
    startSec: number,
    timeoutMs = PLAYBACK_LOAD_TIMEOUT_MS
  ): void {
    cancelPlaybackLoadWatchdog();
    if (!track?.id) return;
    const safeTimeoutMs =
      typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
        ? Math.max(250, timeoutMs)
        : PLAYBACK_LOAD_TIMEOUT_MS;
    const ticket = ++playbackWatchdogTicket;
    playbackWatchdogTrackId = track.id;
    playbackWatchdogStartSec = Math.max(0, startSec);
    playbackWatchdogStartedAtMs = Date.now();
    playbackWatchdogTimeoutMs = safeTimeoutMs;
    playbackWatchdogConfirmed = false;

    if (typeof setTimeout === 'function') {
      playbackWatchdogTimer = setTimeout(() => {
        playbackWatchdogTimer = null;
        if (ticket !== playbackWatchdogTicket || playbackWatchdogConfirmed) return;
        const cur = get();
        if (
          cur.currentTrack?.id !== track.id ||
          cur.isTransitioning ||
          cur.isRecapPlayback ||
          (!cur.isPlaying && !cur.isBuffering)
        ) {
          return;
        }
        const snap = audioEngine.getLivePlaybackSnapshot();
        if (
          !snap.isPaused &&
          !snap.isBuffering &&
          (snap.positionSec >= playbackWatchdogStartSec + 0.08 ||
            audioEngine.isActiveLoadPlaybackConfirmed())
        ) {
          confirmPlaybackLoadStarted(track.id);
          return;
        }
        audioEngine.abortActiveLoad();
        handlePlaybackLoadFailure(
          track,
          'timeout',
          'La canción tardó más de 5 segundos en cargar'
        );
      }, safeTimeoutMs);
      (playbackWatchdogTimer as { unref?: () => void }).unref?.();
    }
  }

  function checkLivePlaybackTriggers(engineStateOverride?: Partial<AudioEngineState>): void {
    if (
      djAutoTransitionInFlight &&
      djAutoTransitionStartedAtMs > 0 &&
      Date.now() - djAutoTransitionStartedAtMs > 20_000
    ) {
      djAutoTransitionInFlight = false;
      djAutoTransitionStartedAtMs = 0;
      audioEngine.cancelActiveTransition();
    }

    const baseEngine = audioEngine.getState();
    const engineState: AudioEngineState = engineStateOverride
      ? { ...baseEngine, ...engineStateOverride }
      : baseEngine;
    const snap = audioEngine.getLivePlaybackSnapshot();

    const useIncomingClock = Boolean(
      engineState.isTransitioning &&
        engineState.transitionProgress01 >= 0.5 &&
        typeof snap.incomingPositionSec === 'number' &&
        typeof snap.incomingDurationSec === 'number' &&
        snap.incomingDurationSec > 0
    );

    const safeDur = useIncomingClock
      ? snap.incomingDurationSec!
      : Number.isFinite(snap.durationSec) && snap.durationSec > 2
        ? snap.durationSec
        : Number.isFinite(engineState.durationSec) && engineState.durationSec > 2
          ? engineState.durationSec
          : get().currentTrack.durationSec;

    const rawPos = useIncomingClock
      ? snap.incomingPositionSec!
      : snap.positionSec > 0 || engineState.positionSec === 0
        ? snap.positionSec
        : engineState.positionSec;
    const safePos =
      safeDur > 0 ? Math.max(0, Math.min(safeDur, rawPos)) : Math.max(0, rawPos);

    const lyrics = get().currentLyrics;
    const activeIdx =
      lyrics && lyrics.status === 'synced'
        ? lrcParser.findActiveLineIndex(lyrics.lines, safePos * 1000)
        : -1;

    const curBeforeUpdate = get();
    const appHidden = curBeforeUpdate.isAppHidden;
    const durationChanged =
      !engineState.isTransitioning &&
      Number.isFinite(safeDur) &&
      safeDur > 2 &&
      Math.abs(safeDur - curBeforeUpdate.currentTrack.durationSec) >= 1.5;

    const isAwaitingInitialEngineStart = Boolean(
      !engineStateOverride &&
        playbackWatchdogTrackId === curBeforeUpdate.currentTrack.id &&
        !playbackWatchdogConfirmed &&
        !engineState.isPlaying &&
        !engineState.isBuffering &&
        (curBeforeUpdate.isPlaying || curBeforeUpdate.isBuffering)
    );
    const effectiveEngineIsPlaying = isAwaitingInitialEngineStart
      ? curBeforeUpdate.isPlaying
      : engineState.isPlaying;
    const effectiveEngineIsBuffering = isAwaitingInitialEngineStart
      ? curBeforeUpdate.isBuffering
      : Boolean(engineState.isBuffering);

    const criticalStateChanged =
      curBeforeUpdate.activeDeck !== engineState.activeDeck ||
      curBeforeUpdate.isPlaying !== effectiveEngineIsPlaying ||
      curBeforeUpdate.isBuffering !== effectiveEngineIsBuffering ||
      curBeforeUpdate.volume !== engineState.volume ||
      curBeforeUpdate.isTransitioning !== engineState.isTransitioning ||
      durationChanged;

    const needsStorePatch =
      criticalStateChanged ||
      ((!appHidden || engineState.isTransitioning) &&
        (Math.floor(curBeforeUpdate.positionSec) !== Math.floor(safePos) ||
          Math.abs(curBeforeUpdate.positionSec - safePos) >= 0.95 ||
          Math.abs(curBeforeUpdate.durationSec - safeDur) >= 0.25 ||
          (engineState.transitionProgress01 === 0 && curBeforeUpdate.transitionProgress01 !== 0) ||
          (engineState.transitionProgress01 === 1 && curBeforeUpdate.transitionProgress01 !== 1) ||
          curBeforeUpdate.activeLyricIndex !== activeIdx));

    if (needsStorePatch) {
      set((prev) => ({
        activeDeck: engineState.activeDeck,
        isPlaying: effectiveEngineIsPlaying,
        isBuffering: effectiveEngineIsBuffering,
        positionSec: safePos,
        durationSec: safeDur,
        volume: engineState.volume,
        isTransitioning: engineState.isTransitioning,
        activeTransitionType: engineState.activeTransitionType,
        transitionProgress01: engineState.transitionProgress01,
        activeLyricIndex: activeIdx,
        ...(durationChanged
          ? {
              currentTrack: {
                ...prev.currentTrack,
                durationSec: Math.round(safeDur),
              },
              queue: prev.queue.map((qItem) =>
                qItem.id === prev.currentTrack.id
                  ? { ...qItem, durationSec: Math.round(safeDur) }
                  : qItem
              ),
            }
          : {}),
      }));
    }

    if (durationChanged && get().djMode.enabled && !engineState.isTransitioning) {
      void recomputeActiveDjPlan();
    }

    const stLive = get();
    const activeTrack = stLive.currentTrack;
    if (
      !stLive.isPlaying &&
      !stLive.isBuffering &&
      !engineState.isPlaying &&
      !engineState.isBuffering &&
      playbackWatchdogTrackId
    ) {
      cancelPlaybackLoadWatchdog();
    } else if (
      (stLive.isPlaying || engineState.isPlaying) &&
      !engineState.isTransitioning &&
      playbackWatchdogTrackId === activeTrack.id &&
      !playbackWatchdogConfirmed
    ) {
      const progressedSinceLoad =
        !snap.isPaused && snap.positionSec >= playbackWatchdogStartSec + 0.08;
      const confirmedByEngine =
        !snap.isPaused &&
        !engineState.isBuffering &&
        audioEngine.isActiveLoadPlaybackConfirmed();
      if (progressedSinceLoad || confirmedByEngine) {
        confirmPlaybackLoadStarted(activeTrack.id);
      } else if (
        playbackWatchdogStartedAtMs > 0 &&
        Date.now() - playbackWatchdogStartedAtMs >= playbackWatchdogTimeoutMs
      ) {
        audioEngine.abortActiveLoad();
        handlePlaybackLoadFailure(
          activeTrack,
          'timeout',
          'La canción tardó más de 5 segundos en cargar'
        );
        return;
      }
    }
    const mediaSessionKey = `${activeTrack.id}|${engineState.isPlaying}|${Math.round(safeDur)}|${get().shuffleEnabled}|${get().repeatMode}`;
    const nowWallMs = Date.now();
    const minSessionIntervalMs = appHidden ? 15_000 : 1000;
    if (
      Boolean(engineStateOverride) ||
      mediaSessionKey !== lastMediaSessionSyncKey ||
      nowWallMs - lastMediaSessionSyncWallMs >= minSessionIntervalMs
    ) {
      lastMediaSessionSyncKey = mediaSessionKey;
      lastMediaSessionSyncWallMs = nowWallMs;
      void getMediaController().updateSession({
        track: activeTrack,
        isPlaying: engineState.isPlaying,
        positionSec: safePos,
        durationSec: safeDur,
        shuffleEnabled: get().shuffleEnabled,
        repeatMode: get().repeatMode,
      });
    }

    const liveState = get();
    if (
      engineState.isPlaying &&
      !engineState.isTransitioning &&
      !djAutoTransitionInFlight &&
      liveState.autoplayEnabled &&
      liveState.recommendedQueue.length < 10 &&
      !liveState.isLoadingRecommendedQueue &&
      isLiveRuntime()
    ) {
      void liveState.loadMoreRecommendedQueue();
    }

    if (
      !engineState.isPlaying ||
      engineState.isBuffering ||
      engineState.isTransitioning ||
      djAutoTransitionInFlight ||
      manualTrackSwitchInFlight ||
      autoAdvanceInFlight
    ) {
      return;
    }

    const prevObsPos =
      lastObservedPlayback && lastObservedPlayback.trackId === liveState.currentTrack.id
        ? lastObservedPlayback.posSec
        : null;
    lastObservedPlayback = { trackId: liveState.currentTrack.id, posSec: safePos };

    if (nowWallMs - lastDiskPlaybackSaveAtMs >= 10_000) {
      lastDiskPlaybackSaveAtMs = nowWallMs;
      writeLastPlaybackSnapshot(
        liveState.currentTrack,
        safePos,
        liveState.queue,
        liveState.queueIndex,
        {
          userInitiated: hasUserPlayedThisSession || !isFallbackDefaultTrack(liveState.currentTrack),
          persistToDisk: true,
        }
      );
    }

    if (
      liveState.djMode.enabled &&
      liveState.repeatMode !== 'one' &&
      suppressedAutoTransitionTrackId !== liveState.currentTrack.id
    ) {
      const target = getUpcomingDjTarget(liveState);
      const nextTrack = target?.track;
      const nextIdx = target?.nextIdx ?? 0;
      if (nextTrack && nextTrack.id !== liveState.currentTrack.id) {
        const plan = liveState.activeTransitionPlan;
        const liveDur = safeDur;
        if (
          !plan ||
          plan.fromTrackId !== liveState.currentTrack.id ||
          plan.toTrackId !== nextTrack.id
        ) {
          void recomputeActiveDjPlan();
        } else {
          const effectiveCueOut =
            liveDur > 6
              ? Math.max(
                  4,
                  Math.min(
                    plan.cueOutSec,
                    Math.max(4, liveDur - Math.min(plan.transitionDurationSec, liveDur * 0.42) - 1.0)
                  )
                )
              : plan.cueOutSec;
          const preloadKey = `${liveState.currentTrack.id}->${nextTrack.id}@${plan.cueInSec}`;
          const allowPreloadNext =
            fastUpgradeInFlightTrackId !== liveState.currentTrack.id &&
            (safePos >= 5 || safeDur <= 18 || safePos >= safeDur - 45);
          if (allowPreloadNext && djPreloadedKey !== preloadKey) {
            djPreloadedKey = preloadKey;
            preloadTrackCoverArt(nextTrack);
            void analyzeTrackAudioInBackground(nextTrack);
            void audioEngine.preloadNextDeck(nextTrack, plan.cueInSec);
          }
          if (safePos >= effectiveCueOut - 0.25) {
            if (prevObsPos !== null && prevObsPos >= effectiveCueOut + 1.25) {
              suppressedAutoTransitionTrackId = liveState.currentTrack.id;
            } else {
              void executeDjTransition(
                effectiveCueOut !== plan.cueOutSec ? { ...plan, cueOutSec: effectiveCueOut } : plan,
                nextTrack,
                nextIdx
              );
              return;
            }
          }
        }
      }
    } else if (
      !liveState.djMode.enabled &&
      liveState.safeCrossfade.enabled &&
      liveState.safeCrossfade.durationSec > 0 &&
      liveState.repeatMode !== 'one' &&
      suppressedAutoTransitionTrackId !== liveState.currentTrack.id
    ) {
      const target = getUpcomingDjTarget(liveState);
      const nextTrack = target?.track;
      const nextIdx = target?.nextIdx ?? 0;
      if (nextTrack && nextTrack.id !== liveState.currentTrack.id) {
        const cfPreloadKey = `${liveState.currentTrack.id}->${nextTrack.id}@0`;
        const allowCfPreload =
          fastUpgradeInFlightTrackId !== liveState.currentTrack.id &&
          (safePos >= 5 || safeDur <= 18 || safePos >= safeDur - 45);
        if (allowCfPreload && djPreloadedKey !== cfPreloadKey) {
          djPreloadedKey = cfPreloadKey;
          preloadTrackCoverArt(nextTrack);
          prefetchAmbientPaletteFromCover(nextTrack.thumbnailUrl || nextTrack.thumbnailHighUrl);
          void audioEngine.preloadNextDeck(nextTrack, 0).then(() => {
            if (
              shouldPreferDriveFlacForQuality(
                liveState.streamQuality,
                liveState.gdriveFlacEnabled,
                liveState.gdriveIndex.length > 0
              ) &&
              matchTrackToDriveFlac(nextTrack, liveState.gdriveIndex)
            ) {
              void resolveTrackStreamUrl(nextTrack).then(async (u) => {
                if (u.includes('/api/drive-stream/')) {
                  const hdrs = await defaultPlatformBridge.getAuthHeaders().catch(() => ({}));
                  void fetch(u, { headers: { ...hdrs, Range: 'bytes=0-1' } }).catch(() => {});
                }
              }).catch(() => {});
            }
          });
        }
        const triggerPos = safeDur - liveState.safeCrossfade.durationSec - 0.35;
        if (safeDur > 10 && safePos >= triggerPos) {
          if (prevObsPos !== null && prevObsPos >= triggerPos + 1.25) {
            suppressedAutoTransitionTrackId = liveState.currentTrack.id;
          } else {
            const cfPlan: DeckTransitionPlan = {
              fromTrackId: liveState.currentTrack.id,
              toTrackId: nextTrack.id,
              cueInSec: 0,
              cueOutSec: Math.max(6, Math.round(safeDur - liveState.safeCrossfade.durationSec)),
              transitionDurationSec: Math.max(1.5, Math.min(12, liveState.safeCrossfade.durationSec)),
              transitionBars: 4,
              transitionType: 'eq_swap',
              tempoNudgeRate: 1.0,
              echoSubdivision: 0.5,
              compatibilityScore: 0.85,
              isPlainCrossfade: true,
            };
            void executeDjTransition(cfPlan, nextTrack, nextIdx, true);
            return;
          }
        }
      }
    } else if (liveState.repeatMode !== 'one') {
      const target = getUpcomingDjTarget(liveState);
      const nextTrack = target?.track;
      if (
        nextTrack &&
        nextTrack.id !== liveState.currentTrack.id &&
        fastUpgradeInFlightTrackId !== liveState.currentTrack.id &&
        safeDur > 15 &&
        safePos >= Math.max(0, safeDur - 20)
      ) {
        const normPreloadKey = `${liveState.currentTrack.id}->${nextTrack.id}@0`;
        if (djPreloadedKey !== normPreloadKey) {
          djPreloadedKey = normPreloadKey;
          preloadTrackCoverArt(nextTrack);
          void audioEngine.preloadNextDeck(nextTrack, 0);
        }
      }
    }

    // Active A-B Loop check (session-scoped loop between A and B for current track)
    const curAbLoop = liveState.abLoop;
    if (
      engineState.isPlaying &&
      !engineState.isTransitioning &&
      curAbLoop &&
      curAbLoop.trackId === liveState.currentTrack.id &&
      curAbLoop.endSec !== null &&
      curAbLoop.endSec > curAbLoop.startSec + 0.8 &&
      safePos >= curAbLoop.endSec - 0.15 &&
      Date.now() - lastAbLoopSeekAtMs > 450
    ) {
      lastAbLoopSeekAtMs = Date.now();
      liveState.seekTo(curAbLoop.startSec);
      return;
    }

    const circuitBreakerResetThresholdSec =
      playbackWatchdogTrackId === liveState.currentTrack.id
        ? playbackWatchdogStartSec + 1.0
        : 1.0;
    if (
      engineState.isPlaying &&
      !engineState.isBuffering &&
      safePos >= circuitBreakerResetThresholdSec
    ) {
      consecutivePlaybackErrors = 0;
      hasSuccessfulAudioPlay = true;
    }

    const activeTrackTrim = liveState.trackTrimById[liveState.currentTrack.id];
    const hasCompletedAbLoop = Boolean(
      curAbLoop && curAbLoop.trackId === liveState.currentTrack.id && curAbLoop.endSec !== null
    );
    const effectiveEndSec =
      !hasCompletedAbLoop &&
      activeTrackTrim?.endSec &&
      activeTrackTrim.endSec > 3 &&
      safeDur > 4 &&
      activeTrackTrim.endSec < safeDur - 0.4
        ? activeTrackTrim.endSec
        : safeDur;

    if (
      !engineState.isBuffering &&
      !autoAdvanceInFlight &&
      (snap.isEnded || (effectiveEndSec > 4 && safePos >= effectiveEndSec - 0.3))
    ) {
      if (liveState.sleepTimerMode === 'end_of_track') {
        audioEngine.pause();
        set({
          isPlaying: false,
          isBuffering: false,
          sleepTimerMode: 'off',
          sleepTimerRemainingSec: 0,
        });
        syncDiscordPresenceState();
        liveState.showToast('Temporizador finalizado');
        return;
      }
      const nowMs = Date.now();
      if (
        lastAutoAdvanceGuard.trackId === liveState.currentTrack.id &&
        nowMs - lastAutoAdvanceGuard.atMs < 1800
      ) {
        return;
      }
      lastAutoAdvanceGuard = { trackId: liveState.currentTrack.id, atMs: nowMs };
      void recommendationEngine.recordSignal(liveState.currentTrack, 'complete_listen', {
        completionRatio: 1.0,
      });
      void liveState.nextTrack(true);
    }
  }

  function ensureAudioEngineBindings(): void {
    if (engineBindingsAttached) return;
    engineBindingsAttached = true;

    audioEngine.onStateChange((engineState) => {
      syncJamIdleClock(engineState.isPlaying);
      checkLivePlaybackTriggers(engineState);
    });

    audioEngine.onTrackEnded(() => {
      cancelPlaybackLoadWatchdog();
      const st = get();
      if (st.sleepTimerMode === 'end_of_track') {
        audioEngine.pause();
        set({
          isPlaying: false,
          isBuffering: false,
          sleepTimerMode: 'off',
          sleepTimerRemainingSec: 0,
        });
        syncDiscordPresenceState();
        st.showToast('Temporizador finalizado');
        return;
      }
      if (
        st.isTransitioning ||
        djAutoTransitionInFlight ||
        autoAdvanceInFlight ||
        manualTrackSwitchInFlight
      ) {
        return;
      }
      const nowMs = Date.now();
      if (
        lastAutoAdvanceGuard.trackId === st.currentTrack.id &&
        nowMs - lastAutoAdvanceGuard.atMs < 1800
      ) {
        return;
      }
      lastAutoAdvanceGuard = { trackId: st.currentTrack.id, atMs: nowMs };
      if (st.isRecapPlayback) {
        if (st.wrappedModalOpen) {
          audioEngine.seek(0);
          void audioEngine.play().catch(() => {});
        }
        return;
      }
      recordWrappedListenIfEligible(
        st.currentTrack,
        Math.max(st.positionSec, st.durationSec || st.currentTrack.durationSec || 0),
        st.activeTab.toLowerCase(),
        st.repeatMode === 'one'
      );
      void recommendationEngine.recordSignal(st.currentTrack, 'complete_listen', {
        completionRatio: 1.0,
      });
      void st.nextTrack(true);
    });

    audioEngine.onError?.((err) => {
      const reason = err?.cause === 'LOAD_TIMEOUT' ? 'timeout' : 'error';
      handlePlaybackLoadFailure(get().currentTrack, reason, err?.message);
    });

    syncEngine.onDevicesChanged((devices) => {
      const curRemote = get().remoteControlledDeviceId;
      const remoteStillOnline = curRemote ? devices.some((d) => d.device_id === curRemote) : false;
      set({
        onlineDevices: devices,
        ...(curRemote && !remoteStillOnline
          ? { remoteControlledDeviceId: null, remoteDeviceSnapshot: null }
          : {}),
      });
    });

    syncEngine.onAuthStateChanged((auth) => {
      set({ authState: auth, onlineDevices: syncEngine.getOnlineDevices() });
    });

    syncEngine.onLibraryChanged((table) => {
      if (table === 'playlists' || table === 'playlist_tracks') {
        set({ playlists: getOrderedPlaylists() });
      } else if (table === 'liked_tracks') {
        set({ likedTracks: libraryStore.getLikedTracks() });
      }
    });

    syncEngine.onRemoteCommand((cmd) => {
      const st = get();
      const sendPulseBack = () => {
        const cur = get();
        const livePos = getLivePlaybackPosition();
        const durSec = audioEngine.getState().durationSec || cur.durationSec || cur.currentTrack.durationSec || 0;
        void syncEngine.sendRemoteCommand({
          targetDeviceId: cmd.originDeviceId,
          type: 'state_pulse',
          deviceName: cur.deviceName,
          trackTitle: cur.currentTrack.title,
          trackArtist: cur.currentTrack.artists.map((a) => a.name).join(', '),
          thumbnailUrl: cur.currentTrack.thumbnailUrl,
          isPlaying: cur.isPlaying,
          positionMs: Math.round(Math.max(0, livePos.positionSec) * 1000),
          durationMs: Math.round(Math.max(0, durSec) * 1000),
          volume: cur.volume,
        });
      };

      if (cmd.type === 'play' && !st.isPlaying) {
        void st.togglePlayPause().then(sendPulseBack);
      } else if (cmd.type === 'pause' && st.isPlaying) {
        void st.togglePlayPause().then(sendPulseBack);
      } else if (cmd.type === 'toggle') {
        void st.togglePlayPause().then(sendPulseBack);
      } else if (cmd.type === 'next') {
        void st.nextTrack().then(() => {
          sendPulseBack();
          setTimeout(sendPulseBack, 180);
        });
      } else if (cmd.type === 'prev') {
        void st.prevTrack().then(() => {
          sendPulseBack();
          setTimeout(sendPulseBack, 180);
        });
      } else if (cmd.type === 'seek') {
        st.seekTo(cmd.positionMs / 1000);
        sendPulseBack();
      } else if (cmd.type === 'volume') {
        st.setVolume(cmd.volume01);
        sendPulseBack();
      } else if (cmd.type === 'set_dj_mode') {
        void st.toggleDjMode(cmd.enabled);
        void st.setDjSessionStyle(cmd.style);
      } else if (cmd.type === 'pull_transfer') {
        void st.transferPlaybackToDevice(cmd.originDeviceId);
      } else if (cmd.type === 'request_state') {
        sendPulseBack();
      } else if (cmd.type === 'state_pulse') {
        const snapItem = {
          deviceId: cmd.originDeviceId,
          deviceName: cmd.deviceName,
          trackTitle: cmd.trackTitle,
          trackArtist: cmd.trackArtist,
          thumbnailUrl: cmd.thumbnailUrl,
          isPlaying: cmd.isPlaying,
          positionMs: cmd.positionMs,
          durationMs: cmd.durationMs,
          volume: cmd.volume,
          receivedAtMs: Date.now(),
        };
        set((prev) => ({
          remoteDeviceSnapshot: snapItem,
          remoteDeviceSnapshotsById: {
            ...prev.remoteDeviceSnapshotsById,
            [cmd.originDeviceId]: snapItem,
          },
        }));
      } else if (cmd.type === 'transfer') {
        const snap = cmd.snapshot;
        if (!snap?.track) return;
        lastTransferReceivedAtMs = Date.now();
        lastTransferOriginDeviceId = cmd.originDeviceId;
        const safeQueue =
          Array.isArray(snap.queue) && snap.queue.length > 0 ? snap.queue : [snap.track];
        const finalQueue = safeQueue.some((t) => t?.id === snap.track.id)
          ? safeQueue
          : [snap.track, ...safeQueue];
        const safeQueueIdx = Math.max(
          0,
          finalQueue.findIndex((t) => t?.id === snap.track.id)
        );
        const startSec = Math.max(0, (snap.positionMs || 0) / 1000);
        set({
          currentTrack: snap.track,
          queue: finalQueue,
          queueIndex: safeQueueIdx,
          volume: snap.volume,
          remoteControlledDeviceId: null,
          remoteDeviceSnapshot: null,
          lastTransferBanner: `Reproducción recibida en ${Math.round(startSec)}s`,
        });
        void st
          .playTrack(snap.track, finalQueue, startSec, 'next', {
            preserveQueueOrder: true,
          })
          .then(() => sendPulseBack());
        st.showToast(`Escuchando aquí: ${snap.track.title}`);
      } else if (cmd.type === 'library_sync') {
        void Promise.all([
          syncEngine.syncNow(),
          syncEngine.loadAccountPreferences?.(),
        ]).then(([, cloudPrefs]) => {
          set((prev) => ({
            playlists: getOrderedPlaylists(),
            likedTracks: libraryStore.getLikedTracks(),
            playHistory: libraryStore.getPlayHistory(),
            ...(cloudPrefs?.playlistAppearances &&
            typeof cloudPrefs.playlistAppearances === 'object' &&
            Number(cloudPrefs.savedAt ?? 0) >= lastLocalPrefsSavedAt
              ? {
                  playlistAppearances: cloudPrefs.playlistAppearances as Record<
                    string,
                    PlaylistAppearanceEntry
                  >,
                }
              : {}),
          }));
        });
      }
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => set({ isOfflineNetwork: false }));
      window.addEventListener('offline', () => set({ isOfflineNetwork: true }));
      window.addEventListener('resize', () => {
        if (window.innerWidth < 1024 && !get().sidebarCollapsed) {
          set({ sidebarCollapsed: true });
        } else if (window.innerWidth >= 1024 && get().sidebarCollapsed) {
          set({ sidebarCollapsed: false });
        }
      });
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          get().setAppHidden(Boolean(document.hidden));
        });
      }
      const desktopBridge = (window as {
        pmusicDesktop?: { onWindowVisibilityChanged?: (cb: (visible: boolean) => void) => () => void };
      }).pmusicDesktop;
      desktopBridge?.onWindowVisibilityChanged?.((visible: boolean) => {
        get().setAppHidden(!visible);
      });
      window.addEventListener('pmusic:window-visibility', (ev: Event) => {
        const detail = (ev as CustomEvent<{ visible?: boolean }>).detail;
        if (typeof detail?.visible === 'boolean') {
          get().setAppHidden(!detail.visible);
        }
      });
      window.addEventListener('pmusic:soft-memory-trim', () => {
        const stMem = get();
        performSoftMemoryTrim(
          stMem.currentTrack?.id,
          stMem.queue[stMem.queueIndex + 1]?.id
        );
      });
      window.addEventListener('pmusic:background-gc-tick', () => {
        const stMem = get();
        if (stMem.isAppHidden) {
          performDeepBackgroundMemoryFlush(
            stMem.currentTrack?.id,
            stMem.queue[stMem.queueIndex + 1]?.id
          );
        }
      });
      (window as unknown as { __pmusicOnAppResume?: () => void }).__pmusicOnAppResume = () => {
        get().setAppHidden(false);
        clearNativeAppNotifications();
        if (get().releaseNotifications.some((n) => !n.read)) {
          get().markAllReleaseNotificationsRead();
        }
        audioEngine.recoverAfterAppResume();
      };
    }

    if (!playbackMonitorTimer && typeof setInterval === 'function') {
      playbackMonitorTimer = setInterval(() => {
        const st = get();
        const eng = audioEngine.getState();
        if (!st.isPlaying && !eng.isPlaying) return;
        if (st.isAppHidden && !eng.isTransitioning) {
          const rem = Math.max(0, (eng.durationSec || 0) - (eng.positionSec || 0));
          if (rem > 16) {
            hiddenSkipTick = (hiddenSkipTick + 1) % 4;
            if (hiddenSkipTick !== 0) return;
          }
        }
        checkLivePlaybackTriggers();
      }, 250);
      (playbackMonitorTimer as { unref?: () => void }).unref?.();
    }
  }
  async function analyzeTrackAudioInBackground(track: Track): Promise<void> {
    if (decodedAudioAnalyzedIds.has(track.id) || decodedAudioInFlightIds.has(track.id)) {
      return;
    }
    if (
      typeof window === 'undefined' ||
      typeof window.AudioContext === 'undefined' ||
      !isLiveRuntime()
    ) {
      return;
    }
    // Avoid heavy full-track fetch + decodeAudioData unless DJ Mode is active
    if (!get().djMode.enabled) {
      return;
    }
    decodedAudioInFlightIds.add(track.id);
    try {
      const url = await resolveTrackStreamUrl(track);
      const headers = await defaultPlatformBridge.getAuthHeaders();
      const res = await fetch(url, { headers });
      if (!res.ok) return;
      const buf = await res.arrayBuffer();
      const pcmAnalysis = await djPlanner.analyzeEncodedAudio(track.id, buf, track.durationSec);
      decodedAudioAnalyzedIds.add(track.id);
      if (decodedAudioAnalyzedIds.size > 24) {
        const oldest = decodedAudioAnalyzedIds.values().next().value;
        if (oldest) decodedAudioAnalyzedIds.delete(oldest);
      }
      set((prev) => {
        const nextAnalyses = { ...prev.trackAnalyses, [track.id]: pcmAnalysis };
        const keys = Object.keys(nextAnalyses);
        if (keys.length > 16) {
          for (const k of keys.slice(0, keys.length - 16)) {
            if (k !== track.id && k !== prev.currentTrack.id) {
              delete nextAnalyses[k];
            }
          }
        }
        return { trackAnalyses: nextAnalyses };
      });
      void recomputeActiveDjPlan();
      if (typeof pcmAnalysis.loudnessDb === 'number' && Number.isFinite(pcmAnalysis.loudnessDb)) {
        audioEngine.setTrackMeasuredLoudness(track.id, pcmAnalysis.loudnessDb, {
          isFlac: isFlacQualityInfo(get().currentAudioQuality),
          applyImmediatelyIfEarly: get().currentTrack?.id === track.id,
        });
      }
    } catch {
      // Ignore network/codec failures and keep heuristic analysis
    } finally {
      decodedAudioInFlightIds.delete(track.id);
    }
  }

  function getUpcomingDjTarget(
    st: PMusicStoreState
  ): { track: Track; nextIdx: number; fromRecommended: boolean } | null {
    for (let i = st.queueIndex + 1; i < st.queue.length; i++) {
      const next = st.queue[i];
      if (next && next.id !== st.currentTrack.id) {
        return { track: next, nextIdx: i, fromRecommended: false };
      }
    }
    if (st.queueIndex + 1 < st.queue.length && st.queue[st.queueIndex + 1]) {
      return {
        track: st.queue[st.queueIndex + 1]!,
        nextIdx: st.queueIndex + 1,
        fromRecommended: false,
      };
    }
    if (st.repeatMode === 'all' && st.queue.length > 1) {
      const wrap = st.queue[0];
      if (wrap && wrap.id !== st.currentTrack.id) {
        return { track: wrap, nextIdx: 0, fromRecommended: false };
      }
    }
    if (st.autoplayEnabled && st.recommendedQueue.length > 0) {
      const rec =
        st.recommendedQueue.find((t) => t.id !== st.currentTrack.id) ??
        st.recommendedQueue[0];
      if (rec) {
        return { track: rec, nextIdx: 0, fromRecommended: true };
      }
    }
    return null;
  }

  async function recomputeActiveDjPlan(): Promise<DeckTransitionPlan | null> {
    const st = get();
    if (!st.djMode.enabled || st.repeatMode === 'one') {
      if (st.activeTransitionPlan !== null) set({ activeTransitionPlan: null });
      return null;
    }
    const target = getUpcomingDjTarget(st);
    const nextTrack = target?.track;
    if (!nextTrack || nextTrack.id === st.currentTrack.id) {
      if (st.activeTransitionPlan !== null) set({ activeTransitionPlan: null });
      return null;
    }

    const engineDur = audioEngine.getState().durationSec;
    const effDuration =
      engineDur > 2 ? engineDur : st.durationSec > 2 ? st.durationSec : st.currentTrack.durationSec;

    const cachedFrom = st.trackAnalyses[st.currentTrack.id];
    const needDurationRefresh =
      !cachedFrom || Math.abs(cachedFrom.durationSec - effDuration) >= 1.5;
    const fromAna = needDurationRefresh
      ? await djPlanner.analyzeTrack(st.currentTrack.id, null, effDuration)
      : cachedFrom;

    const cachedTo = st.trackAnalyses[nextTrack.id];
    const toAna =
      cachedTo ??
      (await djPlanner.analyzeTrack(nextTrack.id, null, nextTrack.durationSec));

    if (needDurationRefresh || !cachedTo) {
      set((prev) => ({
        trackAnalyses: {
          ...prev.trackAnalyses,
          [st.currentTrack.id]: fromAna,
          [nextTrack.id]: toAna,
        },
      }));
    }

    let plan = djPlanner.planTransition(
      fromAna,
      toAna,
      st.djMode.style,
      st.djMode.preferredTransition,
      st.djMode.enabledTransitions
    );

    const latest = get();
    if (!latest.djMode.enabled) {
      if (latest.activeTransitionPlan !== null) set({ activeTransitionPlan: null });
      return null;
    }
    const latestDurRaw = audioEngine.getState().durationSec;
    const latestEffDuration =
      latestDurRaw > 2 ? latestDurRaw : latest.durationSec > 2 ? latest.durationSec : fromAna.durationSec;
    const safeTransDur = Math.min(plan.transitionDurationSec, Math.max(2, latestEffDuration * 0.35));
    const maxSafeCueOut = Math.max(4, Math.floor(latestEffDuration - safeTransDur - 1.4));
    let nextCueOut = Math.max(4, Math.min(plan.cueOutSec, maxSafeCueOut));

    const existingPlan = latest.activeTransitionPlan;
    const samePair =
      existingPlan &&
      existingPlan.fromTrackId === latest.currentTrack.id &&
      existingPlan.toTrackId === nextTrack.id;

    if (
      samePair &&
      !needDurationRefresh &&
      existingPlan.cueOutSec <= maxSafeCueOut &&
      latest.positionSec < existingPlan.cueOutSec - 0.2
    ) {
      nextCueOut = Math.max(4, Math.min(maxSafeCueOut, existingPlan.cueOutSec));
    }

    plan = {
      ...plan,
      transitionDurationSec: safeTransDur,
      cueOutSec: nextCueOut,
    };

    if (!get().djMode.enabled) return null;
    set({ activeTransitionPlan: plan });
    return plan;
  }

  async function runWithTimeout(promise: Promise<void>, timeoutMs: number): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const outcome = await Promise.race([
        promise.then(() => true),
        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => resolve(false), timeoutMs);
        }),
      ]);
      return outcome;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function executeDjTransition(
    plan: DeckTransitionPlan,
    nextTrack: Track,
    nextIdx: number,
    isPlainCrossfade = false
  ): Promise<void> {
    if (djAutoTransitionInFlight) return;
    const startDjEpoch = djSessionEpoch;
    const trackDjCancellation = !isPlainCrossfade;
    const isCancelled = () =>
      startDjEpoch !== djSessionEpoch || (trackDjCancellation && !get().djMode.enabled);

    djAutoTransitionInFlight = true;
    djAutoTransitionStartedAtMs = Date.now();
    let handoffTimer: ReturnType<typeof setTimeout> | null = null;
    let swapped = false;

    const prevTrack = get().currentTrack;
    const commitTrackSwap = () => {
      if (swapped || isCancelled()) return;
      swapped = true;
      if (handoffTimer) {
        clearTimeout(handoffTimer);
        handoffTimer = null;
      }
      const curState = get();
      if (curState.currentTrack.id === nextTrack.id) return;
      const updatedPrevStack = [...curState.sessionPrevStack, prevTrack].slice(-20);
      const fromRecommended = !curState.queue.some(
        (t, idx) => idx === nextIdx && t.id === nextTrack.id
      );
      let nextQueue: Track[];
      let nextQueueIndex = 0;
      let nextRecommended = curState.recommendedQueue;

      if (fromRecommended) {
        nextQueue = [nextTrack];
        nextQueueIndex = 0;
        nextRecommended = curState.recommendedQueue.filter((t) => t.id !== nextTrack.id);
      } else if (curState.repeatMode === 'all' && nextIdx === 0 && curState.queue.length > 1) {
        nextQueue = curState.queue;
        nextQueueIndex = 0;
      } else {
        nextQueue = curState.queue.slice(Math.max(0, nextIdx));
        nextQueueIndex = 0;
      }

      const liveSnap = audioEngine.getLivePlaybackSnapshot();
      const handoffPosSec =
        typeof liveSnap.incomingPositionSec === 'number'
          ? liveSnap.incomingPositionSec
          : plan.cueInSec;
      const handoffDurSec =
        typeof liveSnap.incomingDurationSec === 'number' && liveSnap.incomingDurationSec > 2
          ? liveSnap.incomingDurationSec
          : nextTrack.durationSec;

      const nextQualityInfo =
        offlineQualityMapCache[nextTrack.id] ??
        resolvedTrackQualityById.get(nextTrack.id) ??
        standardQualityInfoForPref(resolveEffectiveStreamQuality(currentStreamQualityPref), false);

      set({
        currentTrack: nextTrack,
        currentAudioQuality: nextQualityInfo,
        lastTrackDirection: 'next',
        queue: nextQueue,
        recommendedQueue: nextRecommended,
        sessionPrevStack: updatedPrevStack,
        queueIndex: nextQueueIndex,
        positionSec: handoffPosSec,
        durationSec: handoffDurSec,
        isPlaying: true,
        activeTransitionPlan: null,
        currentLyrics: null,
        activeLyricIndex: -1,
        lyricsUserScrolled: false,
      });

      suppressedAutoTransitionTrackId = null;
      lastObservedPlayback = { trackId: nextTrack.id, posSec: handoffPosSec };
      writeLastPlaybackSnapshot(nextTrack, handoffPosSec, nextQueue, nextQueueIndex);
      const settleDelayMs = Math.max(480, Math.round(plan.transitionDurationSec * 520));
      setTimeout(() => {
        if (isCancelled()) return;
        const expectedPaletteKey = `${nextTrack.id}::${nextTrack.thumbnailHighUrl ?? nextTrack.thumbnailUrl ?? ''}`;
        if (getActiveAmbientTrackKey() !== expectedPaletteKey) {
          applyAmbientPaletteForTrack(nextTrack, Math.round(Math.max(0.8, plan.transitionDurationSec * 0.5) * 1000));
        }
        void get().loadLyricsForTrack(nextTrack);
        if (nextRecommended.length < 6) {
          void get().replenishRecommendedQueue();
        }
        void syncEngine.updatePresence({
          is_active: true,
          is_playing: true,
          track_title: `${nextTrack.title} — ${nextTrack.artists.map((a) => a.name).join(', ')}`,
        });
        persistActivePlaybackSession(true);
        syncDiscordPresenceState();
      }, settleDelayMs);
    };

    try {
      void recommendationEngine.recordSignal(prevTrack, 'complete_listen', {
        completionRatio: 1.0,
      });

      try {
        const preloadedOk = await runWithTimeout(
          audioEngine.preloadNextDeck(nextTrack, plan.cueInSec),
          5000
        );
        if (isCancelled()) {
          djAutoTransitionInFlight = false;
          djAutoTransitionStartedAtMs = 0;
          set({ outgoingTransitionTrack: null, incomingTransitionTrack: null, isTransitioning: false, activeTransitionPlan: null });
          return;
        }
        if (!preloadedOk) {
          djAutoTransitionInFlight = false;
          djAutoTransitionStartedAtMs = 0;
          set({ outgoingTransitionTrack: null, incomingTransitionTrack: null });
          await get().playTrack(nextTrack, get().queue, plan.cueInSec);
          return;
        }
      } catch {
        djAutoTransitionInFlight = false;
        djAutoTransitionStartedAtMs = 0;
        set({ outgoingTransitionTrack: null, incomingTransitionTrack: null });
        if (isCancelled()) return;
        await get().playTrack(nextTrack, get().queue, plan.cueInSec);
        return;
      }

      if (isCancelled()) return;

      // Sync visual transition (InkBleed, backdrop, and 50% track swap) strictly to the exact moment
      // the incoming audio deck finishes buffering and begins its real crossfade!
      let visualFadeStarted = false;
      const startVisualFade = (effectiveDurSec: number) => {
        if (visualFadeStarted || isCancelled()) return;
        visualFadeStarted = true;
        const syncDurSec = Math.max(1.2, effectiveDurSec || plan.transitionDurationSec);
        set({
          outgoingTransitionTrack: prevTrack,
          incomingTransitionTrack: nextTrack,
          transitionDurationSec: syncDurSec,
        });
        void hydrateTrackContributorsIfNeeded(nextTrack);
        applyAmbientPaletteForTrack(
          nextTrack,
          Math.round(syncDurSec * 1000)
        );
        if (!isPlainCrossfade) {
          suppressedAutoTransitionTrackId = null;
          lastObservedPlayback = { trackId: nextTrack.id, posSec: plan.cueInSec };
        }
        const handoffDelayMs = Math.max(
          380,
          Math.round(syncDurSec * 500)
        );
        handoffTimer = setTimeout(() => {
          if (!isCancelled()) {
            commitTrackSwap();
          }
        }, handoffDelayMs);
      };

      try {
        const transTimeoutMs = Math.max(7000, Math.round(plan.transitionDurationSec * 1000) + 5500);
        const transitionedOk = await runWithTimeout(
          audioEngine.executeTransition(plan, startVisualFade),
          transTimeoutMs
        );
        if (!visualFadeStarted && transitionedOk && !isCancelled()) {
          startVisualFade(plan.transitionDurationSec);
        }
        if (isCancelled()) {
          if (handoffTimer) {
            clearTimeout(handoffTimer);
            handoffTimer = null;
          }
          audioEngine.cancelActiveTransition();
          djAutoTransitionInFlight = false;
          djAutoTransitionStartedAtMs = 0;
          set({ outgoingTransitionTrack: null, incomingTransitionTrack: null, isTransitioning: false, activeTransitionPlan: null });
          return;
        }
        if (!transitionedOk) {
          if (handoffTimer) {
            clearTimeout(handoffTimer);
            handoffTimer = null;
          }
          audioEngine.cancelActiveTransition();
          djAutoTransitionInFlight = false;
          djAutoTransitionStartedAtMs = 0;
          set({ outgoingTransitionTrack: null, incomingTransitionTrack: null });
          await get().playTrack(nextTrack, get().queue, plan.cueInSec);
          return;
        }
        commitTrackSwap();
        if (!audioEngine.getState().isPlaying) {
          await audioEngine.play();
        }
      } catch {
        if (handoffTimer) {
          clearTimeout(handoffTimer);
          handoffTimer = null;
        }
        audioEngine.cancelActiveTransition();
        djAutoTransitionInFlight = false;
        djAutoTransitionStartedAtMs = 0;
        set({ outgoingTransitionTrack: null, incomingTransitionTrack: null });
        if (isCancelled()) return;
        await get().playTrack(nextTrack, get().queue, plan.cueInSec);
        return;
      }

      const postEngineState = audioEngine.getState();
      const landedDur =
        Number.isFinite(postEngineState.durationSec) && postEngineState.durationSec > 2
          ? postEngineState.durationSec
          : nextTrack.durationSec;
      const landedPos =
        Number.isFinite(postEngineState.positionSec) && postEngineState.positionSec >= 0
          ? Math.min(landedDur > 0 ? landedDur : postEngineState.positionSec, postEngineState.positionSec)
          : plan.cueInSec;

      if (get().currentTrack.id === nextTrack.id) {
        const landedQuality =
          offlineQualityMapCache[nextTrack.id] ??
          resolvedTrackQualityById.get(nextTrack.id) ??
          get().currentAudioQuality;
        set({
          positionSec: landedPos,
          durationSec: landedDur,
          isPlaying: true,
          currentAudioQuality: landedQuality,
          outgoingTransitionTrack: null,
          incomingTransitionTrack: null,
        });
      }

      djPreloadedKey = '';
      if (!isPlainCrossfade && get().djMode.enabled && startDjEpoch === djSessionEpoch) {
        void analyzeTrackAudioInBackground(nextTrack);
        const upcoming = getUpcomingDjTarget(get())?.track;
        if (upcoming && upcoming.id !== nextTrack.id) {
          void analyzeTrackAudioInBackground(upcoming);
        }
        const nextPlan = await recomputeActiveDjPlan();
        if (
          nextPlan &&
          get().djMode.enabled &&
          startDjEpoch === djSessionEpoch &&
          upcoming &&
          upcoming.id !== nextTrack.id
        ) {
          void audioEngine.preloadNextDeck(upcoming, nextPlan.cueInSec);
        }
      }
    } finally {
      if (handoffTimer) {
        clearTimeout(handoffTimer);
        handoffTimer = null;
      }
      djAutoTransitionInFlight = false;
      djAutoTransitionStartedAtMs = 0;
      if (get().incomingTransitionTrack || get().outgoingTransitionTrack) {
        set({ outgoingTransitionTrack: null, incomingTransitionTrack: null });
      }
    }
  }

  function syncDiscordPresenceState(): void {
    const st = get();
    void defaultPlatformBridge.updateDiscordPresence?.({
      track: st.currentTrack,
      isPlaying: st.isPlaying,
      positionSec: st.positionSec,
      durationSec: st.durationSec,
      enabled: st.discordRpcEnabled,
      clientId: st.discordRpcConfig.clientId,
      showTimestamps: st.discordRpcConfig.showTimestamps,
      showArtwork: st.discordRpcConfig.showArtwork,
      showWhenPaused: st.discordRpcConfig.showWhenPaused,
      displayMode: st.discordRpcConfig.displayMode,
    });
    if (st.authState.connected && !st.remoteControlledDeviceId) {
      const artistLabel = st.currentTrack.artists.map((a) => a.name).join(', ');
      void syncEngine.sendRemoteCommand({
        targetDeviceId: '*',
        type: 'state_pulse',
        deviceName: st.deviceName,
        trackTitle: st.currentTrack.title,
        trackArtist: artistLabel,
        thumbnailUrl: st.currentTrack.thumbnailUrl,
        isPlaying: st.isPlaying,
        positionMs: Math.round(st.positionSec * 1000),
        durationMs: Math.round(st.durationSec * 1000),
        volume: st.volume,
      });
    }
  }

  async function hydrateTrackContributorsIfNeeded(track: Track | null | undefined): Promise<void> {
    if (!track || track.artists.length > 1 || !track.id.startsWith('dz:')) return;
    if (hydratedContributorIds.has(track.id) || typeof musicProvider.getTrack !== 'function') return;
    hydratedContributorIds.add(track.id);
    try {
      const enriched = await musicProvider.getTrack(track.id);
      if (!enriched || enriched.artists.length <= 1) return;
      const curJoin = track.artists.map((a) => a.name).join(', ').toLowerCase();
      const newJoin = enriched.artists.map((a) => a.name).join(', ').toLowerCase();
      if (curJoin === newJoin) return;
      const patchArtists = (item: Track): Track =>
        item.id === track.id ? { ...item, artists: enriched.artists } : item;

      let playlistMutated = false;
      for (const pl of libraryStore.getPlaylists()) {
        if (pl.tracks.some((pt) => pt.id === track.id && pt.artists.length <= 1)) {
          playlistMutated = true;
          await libraryStore.updatePlaylist(pl.id, {
            tracks: pl.tracks.map(patchArtists),
          });
        }
      }

      set((prev) => {
        const hasCurrent = prev.currentTrack?.id === track.id;
        const hasOut = prev.outgoingTransitionTrack?.id === track.id;
        const hasIn = prev.incomingTransitionTrack?.id === track.id;
        const hasQ = prev.queue.some((t) => t.id === track.id);
        const hasRec = prev.recommendedQueue.some((t) => t.id === track.id);
        const hasShelf = prev.homeShelves.some((sh) => sh.tracks?.some((t) => t.id === track.id));
        const hasSearch = prev.searchResults.songs.some((t) => t.id === track.id);
        if (!hasCurrent && !hasOut && !hasIn && !hasQ && !hasRec && !hasShelf && !hasSearch && !playlistMutated) {
          return prev;
        }
        return {
          ...(hasCurrent ? { currentTrack: patchArtists(prev.currentTrack) } : {}),
          ...(hasOut && prev.outgoingTransitionTrack
            ? { outgoingTransitionTrack: patchArtists(prev.outgoingTransitionTrack) }
            : {}),
          ...(hasIn && prev.incomingTransitionTrack
            ? { incomingTransitionTrack: patchArtists(prev.incomingTransitionTrack) }
            : {}),
          ...(hasQ ? { queue: prev.queue.map(patchArtists) } : {}),
          ...(hasRec ? { recommendedQueue: prev.recommendedQueue.map(patchArtists) } : {}),
          ...(hasShelf
            ? {
                homeShelves: prev.homeShelves.map((shelf) =>
                  shelf.tracks?.some((t) => t.id === track.id)
                    ? { ...shelf, tracks: shelf.tracks.map(patchArtists) }
                    : shelf
                ),
              }
            : {}),
          ...(hasSearch
            ? {
                searchResults: {
                  ...prev.searchResults,
                  songs: prev.searchResults.songs.map(patchArtists),
                },
              }
            : {}),
          ...(playlistMutated ? { playlists: getOrderedPlaylists() } : {}),
        };
      });
      syncDiscordPresenceState();
    } catch {
      // non-fatal metadata hydration failure
    }
  }

  function syncUserLibraryContextToEngine(): void {
    const pls = libraryStore.getPlaylists();
    const likes = libraryStore.getLikedTracks();
    const shared = get().sharedPlaylists;
    recommendationEngine.setUserLibraryContext({
      libraryTracks: [
        ...pls.flatMap((p) => p.tracks),
        ...shared.flatMap((s) => s.tracks),
      ],
      likedTracks: likes.map((l) => l.track),
    });
  }

  function getOwnAdderIdentity(): TrackAdderIdentity {
    const st = get();
    return {
      userId: st.authState.userId ?? undefined,
      username: st.userProfile?.username,
      displayName:
        st.userProfile?.displayName ||
        st.authState.displayName ||
        (st.userProfile?.username ? `@${st.userProfile.username}` : '') ||
        st.authState.email?.split('@')[0] ||
        'Tú',
      avatarUrl: st.userProfile?.avatarUrl ?? st.authState.avatarUrl ?? null,
    };
  }

  function syncJamIdleClock(playing: boolean, nowMs = Date.now()): void {
    const st = get();
    if (st.activeJamRole !== 'host' || !st.activeJamSession?.active) {
      jamIdleSinceMs = null;
      return;
    }
    if (playing) {
      jamIdleSinceMs = null;
    } else if (jamIdleSinceMs === null) {
      jamIdleSinceMs = nowMs;
    }
  }

  async function runJamIdleAutoEndCheck(nowMs = Date.now()): Promise<boolean> {
    const st = get();
    if (st.activeJamRole !== 'host' || !st.activeJamSession?.active) {
      jamIdleSinceMs = null;
      return false;
    }
    if (st.isPlaying) {
      jamIdleSinceMs = null;
      return false;
    }
    if (isJamSessionIdleExpired(st.activeJamSession, nowMs, JAM_IDLE_TIMEOUT_MS)) {
      jamIdleSinceMs = null;
      await st.leaveOrEndJam('Jam finalizada automáticamente tras 10 min sin música');
      return true;
    }
    if (jamIdleSinceMs === null) {
      jamIdleSinceMs = nowMs;
      return false;
    }
    if (nowMs - jamIdleSinceMs >= JAM_IDLE_TIMEOUT_MS) {
      jamIdleSinceMs = null;
      await st.leaveOrEndJam('Jam finalizada automáticamente tras 10 min sin música');
      return true;
    }
    return false;
  }

  function cleanupJamRealtime(): void {
    if (jamHostPushTimer) {
      clearTimeout(jamHostPushTimer);
      jamHostPushTimer = null;
    }
    if (jamHeartbeatTimer) {
      clearInterval(jamHeartbeatTimer);
      jamHeartbeatTimer = null;
    }
    if (jamClockPingTimer) {
      clearInterval(jamClockPingTimer);
      jamClockPingTimer = null;
    }
    if (jamFallbackPollTimer) {
      clearInterval(jamFallbackPollTimer);
      jamFallbackPollTimer = null;
    }
    if (jamIdleCheckTimer) {
      clearInterval(jamIdleCheckTimer);
      jamIdleCheckTimer = null;
    }
    jamIdleSinceMs = null;
    jamClockOffsetMs = 0;
    jamBroadcastSeq = 0;
    lastAppliedJamSeq = -1;
    guestPendingOpGuard = null;
    if (jamRealtimeChannel) {
      try {
        void jamRealtimeChannel.untrack?.();
        void jamRealtimeChannel.unsubscribe?.();
        getSyncSupabaseClient()?.removeChannel?.(jamRealtimeChannel);
        getAnonSupabaseClient().removeChannel?.(jamRealtimeChannel);
      } catch {
        // ignore channel cleanup
      }
      jamRealtimeChannel = null;
    }
    processedJamRequestIds.clear();
    processedJamCmdIds.clear();
  }

  function syncOwnListeningPresence(): void {
    if (!friendPresenceChannel || !friendPresenceReady) return;
    const cur = get();
    try {
      if (
        !cur.shareListeningActivity ||
        !cur.isPlaying ||
        !cur.currentTrack?.id ||
        !cur.authState.connected ||
        !cur.authState.userId
      ) {
        void friendPresenceChannel.untrack?.();
        return;
      }
      void friendPresenceChannel.track?.({
        userId: cur.authState.userId,
        username: cur.userProfile?.username,
        displayName: cur.userProfile?.displayName ?? cur.authState.displayName,
        avatarUrl: cur.userProfile?.avatarUrl ?? cur.authState.avatarUrl,
        trackId: cur.currentTrack.id,
        trackTitle: cur.currentTrack.title,
        trackArtist: cur.currentTrack.artists.map((a) => a.name).join(', '),
        thumbnailUrl: cur.currentTrack.thumbnailUrl,
        isPlaying: true,
        updatedAt: new Date().toISOString(),
      });
    } catch {
      // ignore realtime presence error
    }
  }
  triggerPresenceSync = syncOwnListeningPresence;

  function cleanupSocialRealtime(): void {
    if (socialRealtimeChannel) {
      try {
        void socialRealtimeChannel.unsubscribe?.();
        getSyncSupabaseClient()?.removeChannel?.(socialRealtimeChannel);
      } catch {
        // ignore
      }
      socialRealtimeChannel = null;
    }
    if (friendPresenceChannel) {
      try {
        void friendPresenceChannel.untrack?.();
        void friendPresenceChannel.unsubscribe?.();
        getSyncSupabaseClient()?.removeChannel?.(friendPresenceChannel);
      } catch {
        // ignore
      }
      friendPresenceChannel = null;
    }
    if (dmRealtimeUnsub) {
      try {
        dmRealtimeUnsub();
      } catch {
        // ignore
      }
      dmRealtimeUnsub = null;
    }
    friendPresenceReady = false;
    friendPresenceUserId = '';
    socialSubscribedUserId = '';
    dmSubscribedUserId = '';
    set({ friendActivities: {} });
  }

  let dmRealtimeUnsub: (() => void) | null = null;
  let dmSubscribedUserId = '';
  let lastHostJamPushAtMs = 0;
  let globalJamsUnsub: (() => void) | null = null;
  let knownGlobalJamCodes = new Set<string>();
  let globalJamsInitialized = false;

  async function syncGuestAudioToHost(
    cleanTrack: Track,
    syncedPos: number,
    hostPlaying: boolean,
    forceTrackReload: boolean,
    forceSeek = false
  ): Promise<void> {
    const cur = get();
    if (cur.activeJamRole !== 'guest' || !cur.activeJamSession?.active) return;
    if (cur.jamGuestAudioMode === 'host_only') {
      try {
        audioEngine.pause();
      } catch {
        // ignore in mock test envs
      }
      return;
    }
    try {
      ensureAudioEngineBindings();
      if (forceTrackReload) {
        if (hostPlaying) {
          const loadStartedAt = Date.now();
          await audioEngine.loadAndPlay(cleanTrack, syncedPos);
          const loadLagSec = (Date.now() - loadStartedAt) / 1000;
          if (loadLagSec > 0.2) {
            const compensated = Math.min(
              cleanTrack.durationSec || 9999,
              syncedPos + loadLagSec
            );
            if (Math.abs((audioEngine.getLivePositionSec() || 0) - compensated) > 0.25) {
              audioEngine.seek(compensated);
            }
          }
        } else {
          audioEngine.pause();
        }
        return;
      }
      if (!hostPlaying) {
        audioEngine.pause();
        return;
      }
      const engineLive = audioEngine.getLivePositionSec();
      const loadedAnyAudio =
        typeof document !== 'undefined' &&
        Array.from(document.querySelectorAll('audio')).some((a) => Boolean(a.src));
      if (!loadedAnyAudio && typeof document !== 'undefined') {
        const loadStartedAt = Date.now();
        await audioEngine.loadAndPlay(cleanTrack, syncedPos);
        const loadLagSec = (Date.now() - loadStartedAt) / 1000;
        if (loadLagSec > 0.2) {
          audioEngine.seek(Math.min(cleanTrack.durationSec || 9999, syncedPos + loadLagSec));
        }
        return;
      }
      if (!audioEngine.getState().isPlaying || !cur.isPlaying) {
        await audioEngine.play();
      }
      const driftSec = Math.abs((engineLive || cur.positionSec) - syncedPos);
      if ((forceSeek && driftSec > 0.12) || driftSec > 0.25) {
        audioEngine.seek(syncedPos);
      }
    } catch {
      // keep UI synced gracefully even if audio autoplay is blocked before interaction
    }
  }

  function startGlobalJamsWatcher(): void {
    if (globalJamsUnsub) return;
    const sb = getSyncSupabaseClient() ?? getAnonSupabaseClient();
    const runRefresh = async () => {
      try {
        const list = await listActiveGlobalJamSessions(sb);
        const cur = get();
        const myUid = cur.authState.userId;
        const myActiveCode = cur.activeJamSession?.code;
        if (globalJamsInitialized) {
          for (const jam of list) {
            if (
              !knownGlobalJamCodes.has(jam.code) &&
              jam.hostUserId !== myUid &&
              jam.code !== myActiveCode
            ) {
              cur.showToast(`Jam en directo · ${jam.hostName} abrió una sala (${jam.code})`);
            }
          }
        }
        knownGlobalJamCodes = new Set(list.map((j) => j.code));
        globalJamsInitialized = true;
        set({ globalActiveJams: list });
      } catch {
        // ignore transient network errors
      }
    };
    void runRefresh();
    globalJamsUnsub = subscribeGlobalActiveJams(sb, () => {
      void runRefresh();
    });
  }

  function buildHostSyncedTrack(cur: PMusicStoreState): Track {
    const cleanBase = { ...cur.currentTrack } as Track & { __jamSync?: unknown };
    delete cleanBase.__jamSync;
    const liveSyncPos = getLivePlaybackPosition();
    return {
      ...cleanBase,
      __jamSync: {
        positionSec: Number(Math.max(0, liveSyncPos.positionSec).toFixed(2)),
        updatedAtMs: Date.now(),
        isPlaying: cur.isPlaying,
        djEnabled: cur.djMode.enabled,
        crossfadeEnabled: cur.safeCrossfade.enabled,
        crossfadeSec: cur.safeCrossfade.durationSec,
        eqEnabled: cur.userEq.enabled,
        eqPreset: cur.userEq.preset,
        allowGuestPlaybackControls: cur.jamAllowGuestPlaybackControls,
      },
    } as Track;
  }

  function broadcastHostJamState(options?: { forceSeek?: boolean; broadcastOnly?: boolean }): void {
    const cur = get();
    if (!cur.activeJamSession?.active || cur.activeJamRole !== 'host') return;
    if (jamRealtimeChannel?.send) {
      const cleanTrack = { ...cur.currentTrack } as Track & { __jamSync?: unknown };
      delete cleanTrack.__jamSync;
      const livePos = getLivePlaybackPosition();
      const liveQueue = cur.queue.slice(Math.max(0, cur.queueIndex));
      try {
        void jamRealtimeChannel.send({
          type: 'broadcast',
          event: 'jam_state',
          payload: {
            seq: ++jamBroadcastSeq,
            code: cur.activeJamSession.code,
            track: cleanTrack,
            queue: liveQueue,
            isPlaying: cur.isPlaying,
            positionSec: Number(Math.max(0, livePos.positionSec).toFixed(3)),
            hostSentAtMs: Date.now(),
            forceSeek: Boolean(options?.forceSeek),
            allowGuestPlaybackControls: cur.jamAllowGuestPlaybackControls,
          },
        });
      } catch {
        // ignore broadcast errors
      }
    }
    if (!options?.broadcastOnly) {
      pushHostJamStateSoon();
    }
  }

  function sendGuestJamBroadcastCmd(
    op: 'play' | 'pause' | 'toggle_play' | 'next' | 'prev' | 'seek',
    seekSec?: number,
    cmdId?: string
  ): string {
    const id = cmdId ?? `${jamClientId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const cur = get();
    if (jamRealtimeChannel?.send && cur.activeJamSession?.active) {
      try {
        void jamRealtimeChannel.send({
          type: 'broadcast',
          event: 'jam_cmd',
          payload: {
            cmdId: id,
            originId: jamClientId,
            guestName: getOwnAdderIdentity().displayName,
            op,
            ...(typeof seekSec === 'number' ? { seekSec } : {}),
            sentAtMs: Date.now(),
          },
        });
      } catch {
        // ignore broadcast send error
      }
    }
    return id;
  }

  function applyHostJamPlaybackCommand(
    cmd: {
      cmdId?: string;
      guestName?: string;
      op: 'play' | 'pause' | 'toggle_play' | 'next' | 'prev' | 'seek';
      seekSec?: number;
    }
  ): void {
    const cur = get();
    if (cur.activeJamRole !== 'host' || !cur.activeJamSession?.active) return;
    if (!cur.jamAllowGuestPlaybackControls) return;
    if (cmd.cmdId) {
      if (processedJamCmdIds.has(cmd.cmdId)) return;
      processedJamCmdIds.add(cmd.cmdId);
      if (processedJamCmdIds.size > 200) {
        const first = processedJamCmdIds.values().next().value;
        if (first) processedJamCmdIds.delete(first);
      }
    }
    const myNameLow = getOwnAdderIdentity().displayName.trim().toLowerCase();
    const guestLabel = cmd.guestName || 'Invitado';
    const isOwnOp = guestLabel.trim().toLowerCase() === myNameLow;

    if (cmd.op === 'play') {
      if (!cur.isPlaying) {
        void cur.togglePlayPause();
        if (!isOwnOp) cur.showToast(`${guestLabel} reanudó la Jam`);
      } else {
        broadcastHostJamState();
      }
    } else if (cmd.op === 'pause') {
      if (cur.isPlaying) {
        void cur.togglePlayPause();
        if (!isOwnOp) cur.showToast(`${guestLabel} pausó la Jam`);
      } else {
        broadcastHostJamState();
      }
    } else if (cmd.op === 'toggle_play') {
      void cur.togglePlayPause();
      if (!isOwnOp) cur.showToast(`${guestLabel} ${cur.isPlaying ? 'pausó' : 'reanudó'} la Jam`);
    } else if (cmd.op === 'next') {
      void cur.nextTrack();
      if (!isOwnOp) cur.showToast(`${guestLabel} pasó a la siguiente canción`);
    } else if (cmd.op === 'prev') {
      void cur.prevTrack();
      if (!isOwnOp) cur.showToast(`${guestLabel} volvió a la canción anterior`);
    } else if (cmd.op === 'seek' && typeof cmd.seekSec === 'number' && Number.isFinite(cmd.seekSec)) {
      cur.seekTo(cmd.seekSec);
    }
  }

  function pushHostJamStateSoon(): void {
    const st = get();
    const sb = getSyncSupabaseClient();
    if (!sb || !st.activeJamSession?.active || st.activeJamRole !== 'host') return;
    if (jamHostPushTimer) clearTimeout(jamHostPushTimer);
    jamHostPushTimer = setTimeout(() => {
      jamHostPushTimer = null;
      const cur = get();
      const sbNow = getSyncSupabaseClient();
      if (!sbNow || !cur.activeJamSession?.active || cur.activeJamRole !== 'host') return;
      lastHostJamPushAtMs = Date.now();
      const liveQueue = cur.queue.slice(Math.max(0, cur.queueIndex));
      void updateJamSessionState(sbNow, cur.activeJamSession.code, {
        currentTrack: buildHostSyncedTrack(cur),
        queue: liveQueue,
        isPlaying: cur.isPlaying,
        allowGuestDirectAdd: cur.activeJamSession.allowGuestDirectAdd,
        allowGuestPlaybackControls: cur.jamAllowGuestPlaybackControls,
        maxRequestsPerGuest: cur.activeJamSession.maxRequestsPerGuest,
      }).catch(() => undefined);
    }, 220);
  }

  async function syncSharedPlaylistsToLocalPlaylists(sharedList: SharedPlaylistRecord[]): Promise<void> {
    if (!sharedList || sharedList.length === 0) return;
    const localPls = libraryStore.getPlaylists();
    let mutated = false;
    for (const sp of sharedList) {
      if (!sp.shareCode) continue;
      const match = localPls.find(
        (lp) => lp.shareCode && lp.shareCode.toUpperCase() === sp.shareCode!.toUpperCase()
      );
      if (match) {
        const diffTracks =
          match.tracks.length !== sp.tracks.length ||
          match.tracks.some(
            (t, idx) =>
              t.id !== sp.tracks[idx]?.id ||
              (t.addedBy?.userId ?? '') !== (sp.tracks[idx]?.addedBy?.userId ?? '')
          );
        const diffCollab = Boolean(match.isCollaborative) !== Boolean(sp.allowLinkEdit);
        if (diffTracks || diffCollab || match.name !== sp.name) {
          mutated = true;
          await libraryStore.updatePlaylist(match.id, {
            tracks: sp.tracks,
            isCollaborative: Boolean(sp.allowLinkEdit),
            name: sp.name,
            coverUrl: sp.coverUrl ?? match.coverUrl,
          });
        }
      }
    }
    if (mutated) {
      set({ playlists: getOrderedPlaylists() });
      syncUserLibraryContextToEngine();
    }
  }

  function processIncomingHostJamRequests(reqs: JamRequestRecord[]): void {
    const st = get();
    if (st.activeJamRole !== 'host' || !st.activeJamSession?.active) return;
    const myNameLow = getOwnAdderIdentity().displayName.trim().toLowerCase();
    for (const req of reqs) {
      if (req.status === 'approved' && !processedJamRequestIds.has(req.id)) {
        processedJamRequestIds.add(req.id);
        if (isJamQueueOpRequest(req)) {
          const op = req.track as unknown as JamQueueOpPayload;
          const cur = get();
          const baseIdx = Math.max(0, cur.queueIndex);
          const upNext = cur.queue.slice(baseIdx + 1);
          const isOwnOp = req.guestName.trim().toLowerCase() === myNameLow;
          if (op.__jamOp === 'move') {
            const fromRel = upNext.findIndex((t) => t.id === op.targetTrackId);
            if (fromRel >= 0) {
              const targetRel = Math.max(
                0,
                Math.min(upNext.length - 1, op.toUpNextIndex ?? Math.max(0, fromRel - 1))
              );
              if (fromRel !== targetRel) {
                const nextUp = [...upNext];
                const [moved] = nextUp.splice(fromRel, 1);
                if (moved) {
                  nextUp.splice(targetRel, 0, moved);
                  set({ queue: [...cur.queue.slice(0, baseIdx + 1), ...nextUp] });
                  if (!isOwnOp) cur.showToast(`${req.guestName} reordenó la cola de la Jam`);
                  pushHostJamStateSoon();
                }
              }
            }
          } else if (op.__jamOp === 'remove') {
            const rmRel = upNext.findIndex((t) => t.id === op.targetTrackId);
            if (rmRel >= 0) {
              const nextUp = [...upNext];
              const [removed] = nextUp.splice(rmRel, 1);
              set({ queue: [...cur.queue.slice(0, baseIdx + 1), ...nextUp] });
              if (!isOwnOp && removed) {
                cur.showToast(`${req.guestName} quitó «${removed.title}» de la cola`);
              }
              pushHostJamStateSoon();
            }
          } else if (op.__jamOp === 'add_next' && op.track?.id) {
            const cleaned = { ...(op.track as Track & { __jamOp?: unknown; targetTrackId?: unknown; toUpNextIndex?: unknown }) };
            delete cleaned.__jamOp;
            delete cleaned.targetTrackId;
            delete cleaned.toUpNextIndex;
            const stamped = cleaned.addedBy?.displayName
              ? cleaned
              : stampTrackAddedBy(cleaned, {
                  displayName: req.guestName || 'Invitado',
                  avatarUrl: cleaned.addedBy?.avatarUrl ?? null,
                });
              if (!upNext.some((t) => t.id === stamped.id)) {
              set({ queue: [...cur.queue.slice(0, baseIdx + 1), stamped, ...upNext] });
              if (!isOwnOp) cur.showToast(`${req.guestName} puso «${stamped.title}» a continuación`);
              pushHostJamStateSoon();
            }
          } else if (
            cur.jamAllowGuestPlaybackControls &&
            (op.__jamOp === 'play' ||
              op.__jamOp === 'pause' ||
              op.__jamOp === 'toggle_play' ||
              op.__jamOp === 'next' ||
              op.__jamOp === 'prev' ||
              op.__jamOp === 'seek')
          ) {
            const extractedCmdId =
              typeof op.targetTrackId === 'string' && op.targetTrackId.startsWith('__cmd__')
                ? op.targetTrackId.slice('__cmd__'.length)
                : req.id;
            applyHostJamPlaybackCommand({
              cmdId: extractedCmdId,
              guestName: req.guestName,
              op: op.__jamOp,
              seekSec: op.seekSec,
            });
          }
          continue;
        }
        if (req.track?.id && !st.queue.some((t) => t.id === req.track.id)) {
          const stamped = req.track.addedBy?.displayName
            ? req.track
            : stampTrackAddedBy(req.track, {
                displayName: req.guestName || 'Invitado',
                avatarUrl: req.track.addedBy?.avatarUrl ?? null,
              });
          set((prev) => ({
            queue: prev.queue.some((t) => t.id === stamped.id)
              ? prev.queue
              : [...prev.queue, stamped],
          }));
          if (req.guestName.trim().toLowerCase() !== myNameLow) {
            get().showToast(`${req.guestName} añadió «${req.track.title}» a la Jam`);
          }
          pushHostJamStateSoon();
        }
      }
    }
  }

  function subscribeJamRealtime(code: string): void {
    cleanupJamRealtime();
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) return;
    const sb = getSyncSupabaseClient() ?? getAnonSupabaseClient();

    const refreshJamSnapshot = async () => {
      let sess: JamSessionRecord | null;
      let reqs: JamRequestRecord[];
      try {
        [sess, reqs] = await Promise.all([
          fetchPublicJamSession(cleanCode),
          fetchPublicJamRequests(cleanCode),
        ]);
      } catch {
        // Ignore transient network errors; never terminate active Jam on temporary fetch glitch
        return;
      }
      const cur = get();
      if (!cur.activeJamSession || cur.activeJamSession.code !== cleanCode) return;
      if (!sess || !sess.active) {
        cleanupJamRealtime();
        set({
          activeJamSession: null,
          activeJamRole: null,
          activeJamCode: null,
          activeJamRequests: [],
          activeJamParticipants: [],
          jamInviteModalOpen: false,
        });
        get().showToast('La sala Jam ha finalizado');
        return;
      }
      if (cur.activeJamRole === 'guest') {
        const syncMeta = extractJamSyncMeta(sess);
        const nowMs = Date.now();
        // Ignore stale DB snapshots if a newer Broadcast state arrived within the last few seconds
        if (lastAppliedJamBroadcastMs > 0) {
          const snapshotTs = syncMeta?.updatedAtMs || Date.parse(sess.updatedAt || '');
          if (Number.isFinite(snapshotTs) && snapshotTs + 1200 < lastAppliedJamBroadcastMs) {
            set({ activeJamRequests: reqs });
            return;
          }
        }
        const activeGuard =
          guestPendingOpGuard && nowMs < guestPendingOpGuard.untilMs ? guestPendingOpGuard : null;
        if (guestPendingOpGuard && nowMs >= guestPendingOpGuard.untilMs) {
          guestPendingOpGuard = null;
        }
        const effectivePlaying =
          activeGuard && typeof activeGuard.expectedPlaying === 'boolean'
            ? activeGuard.expectedPlaying
            : sess.isPlaying;
        const guestPatch: Partial<PMusicStoreState> = {
          activeJamSession: { ...sess, isPlaying: effectivePlaying },
          activeJamRequests: reqs,
        };
        if (sess.currentTrack) {
          const cleanTrack = { ...sess.currentTrack } as Track & { __jamSync?: unknown };
          delete cleanTrack.__jamSync;
          const elapsedSec =
            syncMeta && effectivePlaying
              ? Math.max(0, (nowMs + jamClockOffsetMs - syncMeta.updatedAtMs) / 1000)
              : 0;
          const rawSyncedPos = syncMeta
            ? Math.min(cleanTrack.durationSec || 9999, syncMeta.positionSec + elapsedSec)
            : cur.positionSec;
          const syncedPos =
            activeGuard && typeof activeGuard.expectedSeekSec === 'number'
              ? activeGuard.expectedSeekSec
              : rawSyncedPos;
          const syncedQueue = sess.queue.length > 0 ? sess.queue : [cleanTrack];
          const idx = Math.max(
            0,
            syncedQueue.findIndex((q) => q.id === cleanTrack.id)
          );
          const trackChanged = cleanTrack.id !== cur.currentTrack.id;
          guestPatch.currentTrack = cleanTrack;
          guestPatch.durationSec = cleanTrack.durationSec || cur.durationSec;
          guestPatch.isPlaying = cur.jamGuestAudioMode === 'host_only' ? false : effectivePlaying;
          guestPatch.positionSec = syncedPos;
          guestPatch.queue = syncedQueue;
          guestPatch.queueIndex = idx;
          set(guestPatch);
          if (trackChanged) {
            applyAmbientPaletteForTrack(cleanTrack);
            void get().loadLyricsForTrack(cleanTrack);
          }
          void syncGuestAudioToHost(cleanTrack, syncedPos, effectivePlaying, trackChanged, false);
        } else {
          set(guestPatch);
        }
      } else {
        set({
          activeJamSession: sess,
          activeJamRequests: reqs,
        });
        processIncomingHostJamRequests(reqs);
        if (cur.isPlaying && Date.now() - lastHostJamPushAtMs >= 4800) {
          pushHostJamStateSoon();
        }
      }
    };

    const applyBroadcastJamState = (payload: any) => {
      const cur = get();
      if (cur.activeJamRole !== 'guest' || !cur.activeJamSession?.active) return;
      if (!payload || payload.code !== cleanCode || !payload.track) return;
      const seq = Number(payload.seq ?? 0);
      if (Number.isFinite(seq) && seq > 0 && seq <= lastAppliedJamSeq) return;
      if (Number.isFinite(seq) && seq > 0) lastAppliedJamSeq = seq;

      const nowMs = Date.now();
      lastAppliedJamBroadcastMs = nowMs;
      const activeGuard =
        guestPendingOpGuard && nowMs < guestPendingOpGuard.untilMs ? guestPendingOpGuard : null;
      if (
        activeGuard &&
        typeof activeGuard.expectedPlaying === 'boolean' &&
        payload.isPlaying !== activeGuard.expectedPlaying
      ) {
        // Stale pre-click host frame: ignore until guard settles
        return;
      }
      if (
        activeGuard &&
        typeof activeGuard.expectedPlaying === 'boolean' &&
        payload.isPlaying === activeGuard.expectedPlaying
      ) {
        guestPendingOpGuard = null;
      }

      const cleanTrack = { ...payload.track } as Track & { __jamSync?: unknown };
      delete cleanTrack.__jamSync;
      const hostPlaying = Boolean(payload.isPlaying);
      const elapsedSec = hostPlaying
        ? Math.max(0, (nowMs + jamClockOffsetMs - Number(payload.hostSentAtMs || nowMs)) / 1000)
        : 0;
      const syncedPos = Math.min(
        cleanTrack.durationSec || 9999,
        Math.max(0, Number(payload.positionSec || 0) + elapsedSec)
      );
      const syncedQueue =
        Array.isArray(payload.queue) && payload.queue.length > 0 ? payload.queue : [cleanTrack];
      const idx = Math.max(
        0,
        syncedQueue.findIndex((q: Track) => q.id === cleanTrack.id)
      );
      const trackChanged = cleanTrack.id !== cur.currentTrack.id;
      const nextSession: JamSessionRecord = {
        ...cur.activeJamSession,
        currentTrack: cleanTrack,
        queue: syncedQueue,
        isPlaying: hostPlaying,
        ...(typeof payload.allowGuestPlaybackControls === 'boolean'
          ? { allowGuestPlaybackControls: payload.allowGuestPlaybackControls }
          : {}),
      };
      set({
        activeJamSession: nextSession,
        currentTrack: cleanTrack,
        durationSec: cleanTrack.durationSec || cur.durationSec,
        isPlaying: cur.jamGuestAudioMode === 'host_only' ? false : hostPlaying,
        positionSec: syncedPos,
        queue: syncedQueue,
        queueIndex: idx,
      });
      if (trackChanged) {
        applyAmbientPaletteForTrack(cleanTrack);
        void get().loadLyricsForTrack(cleanTrack);
      }
      void syncGuestAudioToHost(
        cleanTrack,
        syncedPos,
        hostPlaying,
        trackChanged,
        Boolean(payload.forceSeek)
      );
    };

    const sendClockPing = () => {
      if (get().activeJamRole !== 'guest' || !jamRealtimeChannel?.send) return;
      try {
        void jamRealtimeChannel.send({
          type: 'broadcast',
          event: 'jam_ping',
          payload: { toId: jamClientId, t0: Date.now() },
        });
      } catch {
        // ignore
      }
    };

    try {
      const syncJamPresence = () => {
        const st = get();
        if (!st.activeJamSession || st.activeJamSession.code !== cleanCode) return;
        const identity = getOwnAdderIdentity();
        const selfParticipant: JamParticipant = {
          clientId: jamClientId,
          userId: st.authState.userId ?? undefined,
          username: st.userProfile?.username,
          displayName: identity.displayName,
          avatarUrl: identity.avatarUrl ?? null,
          role: st.activeJamRole === 'host' ? 'host' : 'guest',
          joinedAt: Date.now(),
        };
        const rawPresence =
          typeof jamRealtimeChannel?.presenceState === 'function'
            ? (jamRealtimeChannel.presenceState() as Record<string, unknown[]>)
            : null;
        set({
          activeJamParticipants: mergeJamParticipants({
            hostUserId: st.activeJamSession.hostUserId,
            hostName: st.activeJamSession.hostName,
            hostAvatarUrl:
              st.activeJamRole === 'host' ? st.userProfile?.avatarUrl ?? st.authState.avatarUrl ?? null : null,
            presenceState: rawPresence,
            selfParticipant,
          }),
        });
      };

      jamRealtimeChannel = sb
        .channel(`pmusic-jam-room:${cleanCode}`, {
          config: { broadcast: { self: false, ack: true }, presence: { key: jamClientId } },
        })
        .on('presence', { event: 'sync' }, syncJamPresence)
        .on('presence', { event: 'join' }, syncJamPresence)
        .on('presence', { event: 'leave' }, syncJamPresence)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'jam_sessions', filter: `code=eq.${cleanCode}` },
          () => {
            void refreshJamSnapshot();
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'jam_requests', filter: `jam_code=eq.${cleanCode}` },
          () => {
            void refreshJamSnapshot();
          }
        )
        .on('broadcast', { event: 'jam_state' }, ({ payload }: { payload: any }) => {
          applyBroadcastJamState(payload);
        })
        .on('broadcast', { event: 'jam_cmd' }, ({ payload }: { payload: any }) => {
          if (payload && payload.op) {
            applyHostJamPlaybackCommand(payload);
          }
        })
        .on('broadcast', { event: 'jam_ping' }, ({ payload }: { payload: any }) => {
          if (get().activeJamRole !== 'host' || !payload?.t0 || !jamRealtimeChannel?.send) return;
          try {
            void jamRealtimeChannel.send({
              type: 'broadcast',
              event: 'jam_pong',
              payload: { toId: payload.toId, t0: payload.t0, hostNow: Date.now() },
            });
            broadcastHostJamState();
          } catch {
            // ignore
          }
        })
        .on('broadcast', { event: 'jam_pong' }, ({ payload }: { payload: any }) => {
          if (get().activeJamRole !== 'guest' || !payload || payload.toId !== jamClientId) return;
          const t1 = Date.now();
          const t0 = Number(payload.t0 || t1);
          const hostNow = Number(payload.hostNow || t1);
          jamClockOffsetMs = hostNow - (t0 + t1) / 2;
        })
        .subscribe((status: string) => {
          if (status === 'SUBSCRIBED') {
            const st = get();
            const identity = getOwnAdderIdentity();
            try {
              void jamRealtimeChannel?.track?.({
                clientId: jamClientId,
                userId: st.authState.userId ?? undefined,
                username: st.userProfile?.username,
                displayName: identity.displayName,
                avatarUrl: identity.avatarUrl ?? null,
                role: st.activeJamRole === 'host' ? 'host' : 'guest',
                joinedAt: Date.now(),
              });
            } catch {
              // ignore presence track errors
            }
            if (st.activeJamRole === 'host') {
              broadcastHostJamState();
            } else {
              sendClockPing();
            }
          }
        });
    } catch {
      // ignore realtime init error, fallback poll keeps syncing
    }

    jamHeartbeatTimer = setInterval(() => {
      const cur = get();
      if (cur.activeJamRole === 'host' && cur.activeJamSession?.active && cur.isPlaying) {
        broadcastHostJamState({ broadcastOnly: true });
      }
    }, 2500);

    jamClockPingTimer = setInterval(() => {
      sendClockPing();
    }, 15_000);

    jamFallbackPollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void refreshJamSnapshot();
    }, 5500);

    jamIdleSinceMs = get().isPlaying ? null : Date.now();
    jamIdleCheckTimer = setInterval(() => {
      void runJamIdleAutoEndCheck();
    }, 5000);
  }

  function buildLocalTasteSnapshot(): AccountTasteProfile {
    const st = get();
    return buildCompactAccountTasteProfile({
      affinities: recommendationEngine.getAffinityProfile(),
      playHistory: libraryStore.getPlayHistory(),
      seedArtists: recommendationEngine.getSeedArtists(),
      playlistPlayCounts: st.playlistPlayCounts,
    });
  }

  async function hydrateAndMergeCloudTaste(
    cloudPrefs: Record<string, any> | null | undefined,
    options?: { skipShelfRebuild?: boolean }
  ): Promise<void> {
    const remoteTaste = (cloudPrefs?.tasteProfile ?? null) as AccountTasteProfile | null;
    const localTaste = buildLocalTasteSnapshot();
    const merged = mergeAccountTasteProfiles(localTaste, remoteTaste);

    if (merged.affinities.length > 0) {
      await libraryStore.setAffinities(merged.affinities);
    }
    if (merged.playHistory.length > 0) {
      await libraryStore.setPlayHistory(merged.playHistory);
    }
    if (merged.seedArtists.length > 0) {
      await recommendationEngine.updateSeedArtists(merged.seedArtists);
    }
    await recommendationEngine.hydrate();
    syncUserLibraryContextToEngine();

    set({
      playlistPlayCounts: merged.playlistPlayCounts,
      affinityProfile: recommendationEngine.getAffinityProfile(),
      playHistory: libraryStore.getPlayHistory(),
      seedArtists: recommendationEngine.getSeedArtists(),
    });

    if (!options?.skipShelfRebuild) {
      // If today's Daily Mixes are already locked and healthy, preserve them without regenerating mid-day
      const syncedLocked = activeEditorialMixesState ?? readSyncedEditorialMixes(get().authState.connected ? get().authState.userId : null);
      if (isDailyEditorialLockedForToday(syncedLocked)) {
        const applied = applySyncedMixesToShelves(get().homeShelves, syncedLocked);
        set({ homeShelves: applied, homeFeedReady: true });
      } else {
        // Trigger immediate shelf refresh under the latest epoch so merged account taste wins over initial cold shelves
        const myEpoch = ++homeShelvesBuildEpoch;
        try {
          const rawShelves = await recommendationEngine.buildHomeShelves();
          if (myEpoch !== homeShelvesBuildEpoch) return;
          const ownerForMerge = get().authState.connected ? get().authState.userId : null;
          const protectedShelves = mergeProtectedEditorialShelves(
            get().homeShelves,
            rawShelves
          );
          const freshShelves = syncEditorialMixesFromShelves(protectedShelves, ownerForMerge, {
            markDescubreScan: true,
          });
          saveCachedHomeShelves(freshShelves, ownerForMerge);
          const allReal = Array.from(
            new Map(freshShelves.flatMap((s) => s.tracks ?? []).map((t) => [t.id, t])).values()
          );
          set((prev) => {
            const isFallbackNow =
              !hasUserPlayedThisSession &&
              !prev.isPlaying &&
              isFallbackDefaultTrack(prev.currentTrack) &&
              !isRealPlaybackSnapshot(readLastPlaybackSnapshot());
            return {
              homeShelves: freshShelves.length > 0 ? freshShelves : prev.homeShelves,
              ...(allReal.length > 0 && isFallbackNow
                ? {
                    currentTrack: allReal[0]!,
                    queue: allReal.slice(0, 10),
                    recommendedQueue: allReal.slice(10, 20),
                    queueIndex: 0,
                    durationSec: allReal[0]!.durationSec,
                    positionSec: 0,
                  }
                : {}),
            };
          });
          if (isLiveRuntime()) {
            void get().refreshExploreDiscovery(true);
          }
        } catch {
          // keep existing shelves if offline
        }
      }
    }

    if (get().authState.connected && (!remoteTaste || merged.richnessScore > (remoteTaste.richnessScore ?? 0))) {
      persistPrefsFromStore();
    }
  }

  let activeEditorialMixesState: SyncedEditorialMixesState | null = null;

  function collectLibraryArtistNames(): string[] {
    const state = get();
    const seen = new Set<string>();
    const out: string[] = [];
    const pushArtist = (name?: string) => {
      const trimmed = (name ?? '').trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(trimmed);
    };
    for (const fa of state.favoriteArtists) pushArtist(fa.artistName);
    for (const entry of state.likedTracks) {
      for (const a of entry.track.artists) pushArtist(a.name);
    }
    for (const pl of state.playlists) {
      for (const t of pl.tracks) {
        for (const a of t.artists) pushArtist(a.name);
      }
    }
    return out;
  }

  function syncEditorialMixesFromShelves(
    shelves: HomeEditorialShelf[],
    ownerKey: string | null,
    opts?: { forceReset?: boolean; markDescubreScan?: boolean }
  ): HomeEditorialShelf[] {
    const todayKey = getLocalDayKey();
    const favNames = get().favoriteArtists.map((fa) => fa.artistName);
    const libArtistNames = collectLibraryArtistNames();
    const mixes = shelves.flatMap((s) => s.mixes ?? []);
    const dlnMix = mixes.find((m) => m.id === 'mix_descubre_lo_nuevo');
    const dmMix = mixes.find((m) => m.id === 'mix_daily_mix');
    const ddMix = mixes.find((m) => m.id === 'mix_daily_discover');

    const prev = opts?.forceReset ? null : activeEditorialMixesState ?? readSyncedEditorialMixes(ownerKey);
    const prevIsStaleAlgo = (prev?.descubre?.algoVersion ?? 1) < DESCUBRE_ALGO_VERSION;
    const incomingDescubreTracks = dlnMix?.tracks ?? [];
    const baseExistingDescubre =
      prevIsStaleAlgo && incomingDescubreTracks.length > 0 ? [] : prev?.descubre?.tracks ?? [];
    const nextDescubreTracks = mergeIncrementalDescubrePool(
      baseExistingDescubre,
      incomingDescubreTracks,
      new Date(),
      favNames,
      libArtistNames
    );
    const prevDm = prev?.dailyMix;
    const prevDd = prev?.dailyDiscover;
    const rawDmCandidate =
      dmMix && (dmMix.tracks?.length ?? 0) > 0
        ? evolveDailyPlaylistForNewDay(prevDm, dmMix.tracks ?? [], dmMix.subtitle ?? '', todayKey, 0.65)
        : prevDm ?? null;
    const nextDailyMix =
      rawDmCandidate && rawDmCandidate.tracks.length > 0 ? rawDmCandidate : null;
    const rawDdCandidate =
      ddMix && (ddMix.tracks?.length ?? 0) > 0
        ? evolveDailyPlaylistForNewDay(prevDd, ddMix.tracks ?? [], ddMix.subtitle ?? '', todayKey, 0.6)
        : prevDd ?? null;
    const nextDailyDiscover =
      rawDdCandidate && rawDdCandidate.tracks.length > 0 ? rawDdCandidate : null;

    const nowMs = Date.now();
    const nextState: SyncedEditorialMixesState = {
      version: 1,
      ownerUserId: ownerKey,
      updatedAt: nowMs,
      descubre: {
        lastScanAt: opts?.markDescubreScan ? nowMs : prev?.descubre?.lastScanAt ?? nowMs,
        lastScanDay: opts?.markDescubreScan ? todayKey : prev?.descubre?.lastScanDay ?? todayKey,
        algoVersion: DESCUBRE_ALGO_VERSION,
        tracks:
          nextDescubreTracks.length > 0
            ? nextDescubreTracks
            : (dlnMix?.tracks ?? [])
                .filter((t) => {
                  const cutoff15 = getRollingDaysAgoIso(15);
                  return Boolean(t.releaseDate && t.releaseDate >= cutoff15 && t.releaseDate <= todayKey);
                })
                .slice(0, 50)
                .map((t) => toCompactSyncedTrack(t, t.releaseDate ?? todayKey)),
      },
      dailyMix: nextDailyMix,
      dailyDiscover: nextDailyDiscover,
    };
    activeEditorialMixesState = nextState;
    writeSyncedEditorialMixes(nextState);
    return applySyncedMixesToShelves(shelves, nextState);
  }

  function feedPassiveDescubreTracks(candidateTracks: readonly Track[], ownerKey: string | null): void {
    const cutoff15 = getRollingDaysAgoIso(15);
    const freshOnes = candidateTracks.filter((t) => t.releaseDate && t.releaseDate >= cutoff15);
    if (freshOnes.length === 0) return;

    const prev = activeEditorialMixesState ?? readSyncedEditorialMixes(ownerKey);
    if (!prev) return;

    const prevIds = prev.descubre.tracks.map((t) => t.id).join('|');
    const favNames = get().favoriteArtists.map((fa) => fa.artistName);
    const libArtistNames = collectLibraryArtistNames();
    const mergedTracks = mergeIncrementalDescubrePool(
      prev.descubre.tracks,
      freshOnes,
      new Date(),
      favNames,
      libArtistNames
    );
    const nextIds = mergedTracks.map((t) => t.id).join('|');
    if (mergedTracks.length === 0 || prevIds === nextIds) return;

    const nextState: SyncedEditorialMixesState = {
      ...prev,
      updatedAt: Date.now(),
      descubre: {
        ...prev.descubre,
        algoVersion: prev.descubre.algoVersion ?? DESCUBRE_ALGO_VERSION,
        tracks: mergedTracks,
      },
    };
    activeEditorialMixesState = nextState;
    writeSyncedEditorialMixes(nextState);
    const updatedShelves = applySyncedMixesToShelves(get().homeShelves, nextState);
    saveCachedHomeShelves(updatedShelves, ownerKey);
    set({ homeShelves: updatedShelves });
    persistPrefsFromStore();
  }

  function flushCloudPrefsNow(): void {
    if (!pendingCloudPrefsPayload || !get().authState.connected) return;
    if (cloudPrefsSaveTimer) {
      clearTimeout(cloudPrefsSaveTimer);
      cloudPrefsSaveTimer = null;
    }
    const payload = pendingCloudPrefsPayload;
    pendingCloudPrefsPayload = null;
    const savedAt = Number(payload.savedAt ?? Date.now());
    lastLocalPrefsSavedAt = Math.max(lastLocalPrefsSavedAt, savedAt);
    void syncEngine.saveAccountPreferences?.(payload)?.then(() => {
      void syncEngine.sendRemoteCommand({ targetDeviceId: '*', type: 'library_sync' });
    });
  }

  function persistPrefsFromStore(immediate = false): void {
    const st = get();
    const tasteProfile = buildCompactAccountTasteProfile({
      affinities: recommendationEngine.getAffinityProfile(),
      playHistory: libraryStore.getPlayHistory(),
      seedArtists: recommendationEngine.getSeedArtists(),
      playlistPlayCounts: st.playlistPlayCounts,
    });
    const payload = {
      savedAt: Date.now(),
      ownerUserId: st.authState.userId ?? null,
      themeId: st.themeId,
      playerBarStyle: st.playerBarStyle,
      accentPreset: st.accentPreset,
      surfaceStyle: st.surfaceStyle,
      liquidGlassMode: st.liquidGlassMode,
      ambientMotionEnabled: st.ambientMotionEnabled,
      graphicSaverMode: st.graphicSaverMode,
      reducedMotionPref: st.reducedMotionPref,
      visualizerEnabled: st.visualizerEnabled,
      lyricsSize: st.lyricsSize,
      lyricsBlurEnabled: st.lyricsBlurEnabled,
      lyricsStyle: st.lyricsStyle,
      nowPlayingBackdropStyle: st.nowPlayingBackdropStyle,
      nowPlayingForceDark: st.nowPlayingForceDark,
      nowPlayingCleanPrefs: st.nowPlayingCleanPrefs,
      alwaysShuffle: st.alwaysShuffle,
      shuffleEnabled: st.shuffleEnabled,
      skipSameAlbumCoverTransition: st.skipSameAlbumCoverTransition,
      marqueeTextEnabled: st.marqueeTextEnabled,
      showRemainingTime: st.showRemainingTime,
      repeatMode: st.repeatMode,
      volume: st.volume,
      sidebarCollapsed: st.sidebarCollapsed,
      rightPanelOpen: st.rightPanelOpen,
      discordRpcEnabled: st.discordRpcEnabled,
      discordRpcConfig: st.discordRpcConfig,
      playbackRate: st.playbackRate,
      preservesPitch: st.preservesPitch,
      audioNormalization: st.audioNormalization,
      normalizationTarget: st.normalizationTarget,
      stereoBalance: st.stereoBalance,
      monoAudio: st.monoAudio,
      streamQuality: st.streamQuality,
      fastStartMode: st.fastStartMode,
      downloadQuality: st.downloadQuality,
      gdriveFlacEnabled: st.gdriveFlacEnabled,
      gdriveFolderId: st.gdriveFolderId,
      autoplayEnabled: st.autoplayEnabled,
      safeCrossfade: st.safeCrossfade,
      userEq: st.userEq,
      djMode: st.djMode,
      favoriteArtists: st.favoriteArtists,
      publicProfileEnabled: st.publicProfileEnabled,
      dismissedPlaylistRecs: st.dismissedPlaylistRecs,
      playlistAppearances: st.playlistAppearances,
      playlistPlayCounts: st.playlistPlayCounts,
      trackBookmarksById: Object.fromEntries(
        Object.entries(st.trackBookmarksById).slice(0, 150)
      ),
      trackTrimById: Object.fromEntries(
        Object.entries(st.trackTrimById).slice(0, 150)
      ),
      tasteProfile,
      ...(st.currentTrack?.id && (!isFallbackDefaultTrack(st.currentTrack) || hasUserPlayedThisSession)
        ? {
            lastPlayedTrack: st.currentTrack,
            lastPlayedPositionSec: Math.round(st.positionSec || 0),
          }
        : {}),
      ...(activeEditorialMixesState ? { editorialMixes: activeEditorialMixesState } : {}),
    };
    const compactJson = JSON.stringify(payload);
    void defaultPlatformBridge.preferencesStorage
      .setItem(USER_PREFS_STORAGE_KEY, compactJson)
      .catch(() => {});
    if (typeof window !== 'undefined') {
      void writeDesktopPrefsFile(compactJson).catch(() => {});
    }

    if (st.authState.connected) {
      pendingCloudPrefsPayload = payload;
      if (cloudPrefsSaveTimer) {
        clearTimeout(cloudPrefsSaveTimer);
        cloudPrefsSaveTimer = null;
      }
      if (immediate) {
        flushCloudPrefsNow();
      } else {
        cloudPrefsSaveTimer = setTimeout(() => {
          flushCloudPrefsNow();
        }, 450);
      }
    }
  }

  function applyPreferencesPayload(prefs: Record<string, any>): void {
    const resolvedSurfaceStyle: PMusicSurfaceStyle =
      prefs.surfaceStyle === 'liquid-glass' ||
      prefs.surfaceStyle === 'frosted-glass' ||
      prefs.surfaceStyle === 'simple'
        ? prefs.surfaceStyle
        : typeof prefs.liquidGlassMode === 'boolean'
          ? prefs.liquidGlassMode
            ? 'liquid-glass'
            : 'simple'
          : prefs.graphicSaverMode
            ? 'simple'
            : get().surfaceStyle;

    applySurfaceStyleClasses(resolvedSurfaceStyle);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle(
        'pm-reduced-motion',
        Boolean(prefs.reducedMotionPref)
      );
    }

    const resolvedTheme =
      typeof prefs.themeId === 'string'
        ? normalizeThemeId(prefs.themeId)
        : normalizeThemeId(get().themeId);
    if (typeof prefs.themeId === 'string') {
      applyPMusicTheme(resolvedTheme);
    }
    applyAccentOverride('auto', resolvedTheme);
    if (typeof prefs.streamQuality === 'string') {
      const nextPref = prefs.streamQuality as AudioStreamQuality;
      if (nextPref !== currentStreamQualityPref) {
        currentStreamQualityPref = nextPref;
        writeStreamQualityPref(nextPref);
        resolvedTrackQualityById.clear();
        audioEngine.clearPreloadedNextDeck();
      }
      setDataSaverMode(nextPref === 'low');
    }
    if (prefs.userEq) audioEngine.setUserEq(prefs.userEq as UserEqConfig);
    if (prefs.safeCrossfade) {
      audioEngine.setSafeCrossfade(prefs.safeCrossfade as SafeCrossfadeConfig);
    }
    if (prefs.djMode) audioEngine.setDjMode(prefs.djMode as DjModeConfig);
    if (typeof prefs.playbackRate === 'number') {
      audioEngine.setPlaybackRate(prefs.playbackRate, prefs.preservesPitch !== false);
    }
    if (typeof prefs.stereoBalance === 'number') {
      audioEngine.setBalance(prefs.stereoBalance);
    }
    if (typeof prefs.monoAudio === 'boolean') {
      audioEngine.setMonoAudio(prefs.monoAudio);
    }

    set((prev) => ({
      themeId: normalizeThemeId(
        typeof prefs.themeId === 'string' ? prefs.themeId : prev.themeId
      ),
      playerBarStyle:
        prefs.playerBarStyle === 'classic-center' ||
        prefs.playerBarStyle === 'ambient-dock' ||
        prefs.playerBarStyle === 'floating-island' ||
        prefs.playerBarStyle === 'minimal-wave'
          ? prefs.playerBarStyle
          : prev.playerBarStyle,
      accentPreset: 'auto',
      surfaceStyle: resolvedSurfaceStyle,
      liquidGlassMode: resolvedSurfaceStyle === 'liquid-glass',
      ambientMotionEnabled: Boolean(prefs.ambientMotionEnabled ?? prev.ambientMotionEnabled),
      graphicSaverMode: resolvedSurfaceStyle === 'simple',
      reducedMotionPref: Boolean(prefs.reducedMotionPref ?? prev.reducedMotionPref),
      visualizerEnabled: Boolean(prefs.visualizerEnabled ?? prev.visualizerEnabled),
      lyricsSize: prefs.lyricsSize ?? prev.lyricsSize,
      lyricsBlurEnabled: Boolean(prefs.lyricsBlurEnabled ?? prev.lyricsBlurEnabled),
      lyricsStyle:
        prefs.lyricsStyle === 'classic' ||
        prefs.lyricsStyle === 'wordflow' ||
        prefs.lyricsStyle === 'kinetic' ||
        prefs.lyricsStyle === 'neon' ||
        prefs.lyricsStyle === 'typewriter' ||
        prefs.lyricsStyle === 'poster' ||
        prefs.lyricsStyle === 'focus' ||
        prefs.lyricsStyle === 'editorial'
          ? prefs.lyricsStyle
          : prev.lyricsStyle,
      nowPlayingBackdropStyle: parseNowPlayingBackdropStyle(
        prefs.nowPlayingBackdropStyle,
        prev.nowPlayingBackdropStyle
      ),
      nowPlayingForceDark: Boolean(prefs.nowPlayingForceDark ?? prev.nowPlayingForceDark),
      nowPlayingCleanPrefs: parseNowPlayingCleanPrefs(
        prefs.nowPlayingCleanPrefs,
        prev.nowPlayingCleanPrefs
      ),
      alwaysShuffle: Boolean(prefs.alwaysShuffle ?? prev.alwaysShuffle),
      shuffleEnabled:
        typeof prefs.shuffleEnabled === 'boolean'
          ? prefs.shuffleEnabled
          : Boolean(prefs.alwaysShuffle ?? prev.shuffleEnabled),
      skipSameAlbumCoverTransition: Boolean(
        prefs.skipSameAlbumCoverTransition ?? prev.skipSameAlbumCoverTransition
      ),
      marqueeTextEnabled: Boolean(prefs.marqueeTextEnabled ?? prev.marqueeTextEnabled),
      showRemainingTime: Boolean(prefs.showRemainingTime ?? prev.showRemainingTime),
      repeatMode:
        prefs.repeatMode === 'off' ||
        prefs.repeatMode === 'all' ||
        prefs.repeatMode === 'one'
          ? prefs.repeatMode
          : prev.repeatMode,
      ...(typeof prefs.volume === 'number' && !isMobileHardwareVolumeRuntime()
        ? { volume: Math.max(0, Math.min(1, prefs.volume)) }
        : {}),
      ...(typeof prefs.sidebarCollapsed === 'boolean'
        ? { sidebarCollapsed: prefs.sidebarCollapsed }
        : {}),
      ...(typeof prefs.rightPanelOpen === 'boolean'
        ? { rightPanelOpen: prefs.rightPanelOpen }
        : {}),
      ...(Boolean(prefs.alwaysShuffle ?? prev.alwaysShuffle) ? { shuffleEnabled: true } : {}),
      discordRpcEnabled: Boolean(prefs.discordRpcEnabled ?? prev.discordRpcEnabled),
      discordRpcConfig: {
        ...prev.discordRpcConfig,
        ...(prefs.discordRpcConfig ?? {}),
        displayMode:
          prefs.discordRpcConfig?.displayMode === 'app' &&
          !prefs.discordRpcConfig?.displayModeUserSet
            ? 'song'
            : (prefs.discordRpcConfig?.displayMode ?? 'song'),
        clientId:
          prefs.discordRpcConfig?.clientId?.trim() || DEFAULT_DISCORD_CLIENT_ID,
      },
      playbackRate: Number(prefs.playbackRate ?? prev.playbackRate),
      preservesPitch: Boolean(prefs.preservesPitch ?? prev.preservesPitch),
      audioNormalization: Boolean(prefs.audioNormalization ?? prev.audioNormalization),
      normalizationTarget: prefs.normalizationTarget ?? prev.normalizationTarget,
      stereoBalance: Number(prefs.stereoBalance ?? prev.stereoBalance),
      monoAudio: Boolean(prefs.monoAudio ?? prev.monoAudio),
      streamQuality: prefs.streamQuality ?? prev.streamQuality,
      fastStartMode:
        typeof prefs.fastStartMode === 'boolean'
          ? (() => {
              writeFastStartModePref(prefs.fastStartMode);
              return prefs.fastStartMode;
            })()
          : prev.fastStartMode,
      downloadQuality:
        prefs.downloadQuality === 'lossless' ||
        prefs.downloadQuality === 'high' ||
        prefs.downloadQuality === 'medium' ||
        prefs.downloadQuality === 'low'
          ? (() => {
              currentDownloadQualityPref = prefs.downloadQuality;
              writeDownloadQualityPref(prefs.downloadQuality);
              return prefs.downloadQuality as AudioDownloadQuality;
            })()
          : prev.downloadQuality,
      gdriveFlacEnabled:
        typeof prefs.gdriveFlacEnabled === 'boolean'
          ? (() => {
              currentGdriveConfigPref = { ...currentGdriveConfigPref, enabled: prefs.gdriveFlacEnabled };
              writeGdriveConfigPref(currentGdriveConfigPref);
              return prefs.gdriveFlacEnabled as boolean;
            })()
          : prev.gdriveFlacEnabled,
      gdriveFolderId:
        typeof prefs.gdriveFolderId === 'string' && prefs.gdriveFolderId.trim()
          ? (() => {
              const fid = prefs.gdriveFolderId.trim();
              currentGdriveConfigPref = { ...currentGdriveConfigPref, folderId: fid };
              writeGdriveConfigPref(currentGdriveConfigPref);
              return fid;
            })()
          : prev.gdriveFolderId,
      autoplayEnabled: Boolean(prefs.autoplayEnabled ?? prev.autoplayEnabled),
      safeCrossfade: prefs.safeCrossfade ?? prev.safeCrossfade,
      userEq: prefs.userEq ?? prev.userEq,
      djMode: prefs.djMode ?? prev.djMode,
      dismissedPlaylistRecs:
        prefs.dismissedPlaylistRecs && typeof prefs.dismissedPlaylistRecs === 'object'
          ? (prefs.dismissedPlaylistRecs as Record<string, string[]>)
          : prev.dismissedPlaylistRecs,
      playlistAppearances:
        prefs.playlistAppearances && typeof prefs.playlistAppearances === 'object'
          ? (prefs.playlistAppearances as Record<string, PlaylistAppearanceEntry>)
          : prev.playlistAppearances,
      playlistPlayCounts:
        prefs.playlistPlayCounts && typeof prefs.playlistPlayCounts === 'object'
          ? (prefs.playlistPlayCounts as Record<string, PlaylistPlayStat>)
          : prev.playlistPlayCounts,
      favoriteArtists:
        Array.isArray(prefs.favoriteArtists)
          ? (prefs.favoriteArtists as FavoriteArtistRecord[]).filter(
              (a) => Boolean(a?.artistId && a?.artistName)
            )
          : prev.favoriteArtists,
      ...(typeof prefs.publicProfileEnabled === 'boolean'
        ? { publicProfileEnabled: prefs.publicProfileEnabled }
        : {}),
      ...(prefs.trackBookmarksById && typeof prefs.trackBookmarksById === 'object'
        ? {
            trackBookmarksById: Object.fromEntries(
              Object.entries(prefs.trackBookmarksById as Record<string, unknown>)
                .filter(([, arr]) => Array.isArray(arr) && arr.length > 0)
                .map(([tid, arr]) => [
                  tid,
                  (arr as Array<Record<string, unknown>>)
                    .filter(
                      (b) =>
                        b &&
                        typeof b.id === 'string' &&
                        typeof b.timeSec === 'number' &&
                        Number.isFinite(b.timeSec)
                    )
                    .slice(0, 12)
                    .map((b) => ({
                      id: String(b.id),
                      timeSec: Math.max(0, Number(b.timeSec)),
                      label: typeof b.label === 'string' ? b.label.slice(0, 48) : '',
                    })),
                ] as const)
                .filter(([, arr]) => arr.length > 0)
            ),
          }
        : {}),
      ...(prefs.trackTrimById && typeof prefs.trackTrimById === 'object'
        ? {
            trackTrimById: Object.fromEntries(
              Object.entries(prefs.trackTrimById as Record<string, unknown>)
                .filter(([, v]) => v && typeof v === 'object')
                .map(([tid, v]) => {
                  const obj = v as Record<string, unknown>;
                  const entry: TrackTrimRange = {};
                  if (typeof obj.startSec === 'number' && Number.isFinite(obj.startSec) && obj.startSec > 0) {
                    entry.startSec = obj.startSec;
                  }
                  if (typeof obj.endSec === 'number' && Number.isFinite(obj.endSec) && obj.endSec > 1) {
                    entry.endSec = obj.endSec;
                  }
                  return [tid, entry] as const;
                })
                .filter(([, e]) => e.startSec !== undefined || e.endSec !== undefined)
            ),
          }
        : {}),
      ...(() => {
        const lp = prefs.lastPlayedTrack as Track | undefined;
        if (
          hasUserPlayedThisSession ||
          !lp?.id ||
          !lp.title ||
          isFallbackDefaultTrack(lp) ||
          prev.isPlaying ||
          !isFallbackDefaultTrack(prev.currentTrack) ||
          isRealPlaybackSnapshot(readLastPlaybackSnapshot())
        ) {
          return {};
        }
        const cleanLp = canonicalizeTrackArtists(lp);
        const lpPos =
          typeof prefs.lastPlayedPositionSec === 'number' && Number.isFinite(prefs.lastPlayedPositionSec)
            ? Math.max(0, prefs.lastPlayedPositionSec)
            : 0;
        writeLastPlaybackSnapshot(cleanLp, lpPos, [cleanLp], 0, {
          userInitiated: true,
          persistToDisk: true,
        });
        return {
          currentTrack: cleanLp,
          queue: [cleanLp],
          queueIndex: 0,
          positionSec: lpPos,
          durationSec: cleanLp.durationSec,
        };
      })(),
    }));
    if (Array.isArray(prefs.favoriteArtists)) {
      recommendationEngine.setFavoriteArtists(
        (prefs.favoriteArtists as FavoriteArtistRecord[]).filter(
          (a) => Boolean(a?.artistId && a?.artistName)
        )
      );
    }
    if (prefs.editorialMixes && typeof prefs.editorialMixes === 'object') {
      const mergedMixes = mergeCloudEditorialMixes(
        activeEditorialMixesState ?? readSyncedEditorialMixes(get().authState.userId ?? null),
        prefs.editorialMixes,
        new Date(),
        get().favoriteArtists.map((a) => a.artistName),
        collectLibraryArtistNames()
      );
      if (mergedMixes) {
        activeEditorialMixesState = mergedMixes;
        writeSyncedEditorialMixes(mergedMixes);
        set((prev) => ({
          homeShelves: applySyncedMixesToShelves(prev.homeShelves, mergedMixes),
        }));
      }
    }
  }

  function syncAndroidAutoLibrarySnapshot(): void {
    if (typeof window === 'undefined') return;
    const native = (window as unknown as {
      PMusicNative?: { syncCarLibrary?: (json: string) => void };
    }).PMusicNative;
    if (!native?.syncCarLibrary) return;
    try {
      const st = get();
      const mapMiniTrack = (t: Track) => ({
        id: t.id,
        title: t.title,
        artist: t.artists.map((a) => a.name).join(', '),
        art: t.thumbnailUrl ?? '',
        durationSec: t.durationSec,
      });
      const recentTracks: Track[] = [];
      const seen = new Set<string>();
      for (const h of st.playHistory) {
        if (h.track && !seen.has(h.track.id)) {
          seen.add(h.track.id);
          recentTracks.push(h.track);
        }
        if (recentTracks.length >= 16) break;
      }
      for (const s of st.homeShelves) {
        for (const t of s.tracks ?? []) {
          if (!seen.has(t.id)) {
            seen.add(t.id);
            recentTracks.push(t);
          }
          if (recentTracks.length >= 18) break;
        }
        if (recentTracks.length >= 18) break;
      }
      const payload = {
        queue: st.queue.slice(0, 25).map(mapMiniTrack),
        recents: recentTracks.map(mapMiniTrack),
        liked: st.likedTracks.slice(0, 20).map((l) => mapMiniTrack(l.track)),
        playlists: st.playlists.slice(0, 14).map((p) => ({
          id: p.id,
          name: p.name,
          count: p.tracks.length,
          art: p.coverUrl ?? p.tracks[0]?.thumbnailUrl ?? '',
        })),
      };
      native.syncCarLibrary(JSON.stringify(payload));
      const queuedId = (window as any).__pmusicQueuedPlayFromMediaId;
      if (typeof queuedId === 'string' && queuedId && typeof (window as any).__pmusicPlayFromMediaId === 'function') {
        (window as any).__pmusicQueuedPlayFromMediaId = null;
        (window as any).__pmusicPlayFromMediaId(queuedId);
      }
    } catch {
      // ignore Android Auto bridge failures
    }
  }

  function hydrateShelvesWithLiveCovers(shelves: HomeEditorialShelf[]): HomeEditorialShelf[] {
    const st = get();
    const freshCoverMap = new Map<string, { thumb: string; hi?: string }>();
    const addTrackCover = (tr?: Track | null) => {
      if (!tr?.id) return;
      const hi = (tr.thumbnailHighUrl ?? '').trim();
      const th = (tr.thumbnailUrl ?? '').trim();
      if (!th && !hi) return;
      if (!freshCoverMap.has(tr.id)) {
        freshCoverMap.set(tr.id, { thumb: th || hi, ...(hi ? { hi } : {}) });
      }
    };
    addTrackCover(st.currentTrack);
    for (const pl of st.playlists) {
      for (const tr of pl.tracks) addTrackCover(tr);
    }
    for (const spl of st.sharedPlaylists) {
      for (const tr of spl.tracks) addTrackCover(tr);
    }
    for (const l of st.likedTracks) addTrackCover(l.track);
    for (const h of st.playHistory) addTrackCover(h.track);
    if (freshCoverMap.size === 0) return shelves;
    const patchTrack = (tr: Track): Track => {
      const live = freshCoverMap.get(tr.id);
      if (!live) return tr;
      return {
        ...tr,
        thumbnailUrl: live.thumb || tr.thumbnailUrl,
        ...(live.hi ? { thumbnailHighUrl: live.hi } : {}),
      };
    };
    return shelves.map((sh) => ({
      ...sh,
      ...(sh.tracks ? { tracks: sh.tracks.map(patchTrack) } : {}),
      ...(sh.mixes
        ? {
            mixes: sh.mixes.map((mx) => ({
              ...mx,
              tracks: mx.tracks.map(patchTrack),
            })),
          }
        : {}),
    }));
  }

  function syncAndroidWidgetRecents(): void {
    if (typeof window === 'undefined') return;
    const native = (window as unknown as {
      PMusicNative?: { updateWidgetRecents?: (json: string) => void };
    }).PMusicNative;
    if (!native?.updateWidgetRecents) return;
    try {
      const st = get();
      const items: Array<{
        id: string;
        kind: 'playlist' | 'shared_playlist' | 'track';
        title: string;
        artist: string;
        coverUrl: string;
      }> = [];
      const seenKeys = new Set<string>();

      const freqSorted = [...st.playlists]
        .filter((p) => p.tracks.length > 0)
        .sort((a, b) => {
          const ka = a.name.trim().toLowerCase().replace(/\s+/g, ' ');
          const kb = b.name.trim().toLowerCase().replace(/\s+/g, ' ');
          const ca = st.playlistPlayCounts[ka]?.count ?? 0;
          const cb = st.playlistPlayCounts[kb]?.count ?? 0;
          return cb - ca;
        });
      for (const pl of freqSorted.slice(0, 2)) {
        const app = st.playlistAppearances[pl.id];
        const custom = app && 'coverUrl' in app ? app.coverUrl : pl.coverUrl;
        const coverUrl =
          (custom && custom.trim()) ||
          pl.tracks[0]?.thumbnailHighUrl ||
          pl.tracks[0]?.thumbnailUrl ||
          '';
        seenKeys.add(`pl:${pl.id}`);
        items.push({
          id: pl.id,
          kind: 'playlist',
          title: pl.name,
          artist: `${pl.tracks.length} temas`,
          coverUrl: optimizeArtworkUrl(coverUrl, 'thumb'),
        });
      }

      for (const h of st.playHistory) {
        if (items.length >= 4) break;
        const tr = h.track;
        if (!tr?.id || seenKeys.has(`tr:${tr.id}`)) continue;
        seenKeys.add(`tr:${tr.id}`);
        items.push({
          id: tr.id,
          kind: 'track',
          title: tr.title,
          artist: tr.artists.map((a) => a.name).join(', '),
          coverUrl: optimizeArtworkUrl(tr.thumbnailHighUrl ?? tr.thumbnailUrl, 'thumb'),
        });
      }

      const listenShelf = st.homeShelves.find((s) => s.kind === 'listen_again')?.tracks ?? [];
      for (const tr of listenShelf) {
        if (items.length >= 4) break;
        if (!tr?.id || seenKeys.has(`tr:${tr.id}`)) continue;
        seenKeys.add(`tr:${tr.id}`);
        items.push({
          id: tr.id,
          kind: 'track',
          title: tr.title,
          artist: tr.artists.map((a) => a.name).join(', '),
          coverUrl: optimizeArtworkUrl(tr.thumbnailHighUrl ?? tr.thumbnailUrl, 'thumb'),
        });
      }

      native.updateWidgetRecents(JSON.stringify(items.slice(0, 4)));
    } catch {
      // ignore widget bridge errors
    }
  }

  const initialExplore = readExploreCache();

  return {
  activeTab: 'Inicio',
  appReady: false,
  homeFeedReady: isVitestEnv() || !isLiveRuntime(),
  carModeOpen: false,
  sidebarCollapsed: typeof window !== 'undefined' ? window.innerWidth < 1024 : false,
  rightPanelOpen: typeof window !== 'undefined' ? window.innerWidth >= 1280 : false,
  nowPlayingOpen: false,
  nowPlayingTab: 'Portada',
  eqSheetOpen: false,
  djPopoverOpen: false,
  devicesSheetOpen: false,
  importModalOpen: false,
  createPlaylistModalOpen: false,
  settingsOpen: false,
  settingsReturnToMobileHub: false,
  settingsInitialCategory: null,
  mobileHubOpen: false,
  spotlightOpen: false,
  savedAccounts: [],
  activeDetailView: null,
  detailViewHistory: [],
  navHistory: [{ tab: 'Inicio', detailView: null }],
  navHistoryIndex: 0,
  canGoBack: false,
  canGoForward: false,
  selectedTrackIds: [],
  selectedTrackItems: [],
  selectedCollections: [],
  lastSelectedAnchorId: null,
  selectedPlaylistId: null,
  isOfflineNetwork: typeof navigator !== 'undefined' ? !navigator.onLine : false,
  isAppHidden: typeof document !== 'undefined' ? Boolean(document.hidden) : false,
  surfaceStyle: 'liquid-glass',
  liquidGlassMode: true,
  ambientMotionEnabled: true,
  graphicSaverMode: false,
  reducedMotionPref: false,
  themeId: 'obsidian',
  playerBarStyle: 'classic-center',
  accentPreset: 'auto',
  lastTrackDirection: 'none',
  visualizerEnabled: true,
  lyricsSize: 'large',
  lyricsBlurEnabled: true,
  lyricsStyle: 'classic',
  nowPlayingBackdropStyle: 'pulse',
  nowPlayingForceDark: false,
  nowPlayingCleanPrefs: DEFAULT_NOW_PLAYING_CLEAN_PREFS,
  alwaysShuffle: false,
  skipSameAlbumCoverTransition: true,
  marqueeTextEnabled: true,
  showRemainingTime: true,
  discordRpcEnabled: true,
  discordRpcConfig: {
    clientId: DEFAULT_DISCORD_CLIENT_ID,
    showTimestamps: true,
    showArtwork: true,
    showWhenPaused: true,
    displayMode: 'song',
  },
  discordRpcStatus: {
    connected: false,
    status: 'disconnected',
    clientId: DEFAULT_DISCORD_CLIENT_ID,
  },
  playbackRate: 1.0,
  preservesPitch: true,
  audioNormalization: true,
  normalizationTarget: 'normal',
  stereoBalance: 0,
  monoAudio: false,
  streamQuality: readStreamQualityPref(),
  fastStartMode: readFastStartModePref(),
  downloadQuality: currentDownloadQualityPref,
  currentAudioQuality: null,
  offlineTrackQualityMap: offlineQualityMapCache,
  gdriveFlacEnabled: currentGdriveConfigPref.enabled,
  gdriveFolderId: currentGdriveConfigPref.folderId,
  gdriveApiKey: currentGdriveConfigPref.apiKey,
  gdriveConnected: currentGdriveIndex.length > 0,
  gdriveSyncing: false,
  gdriveIndex: currentGdriveIndex,
  gdriveLastError: null,
  sleepTimerMode: 'off',
  sleepTimerRemainingSec: 0,
  trackInfoModalTrack: null,
  addToPlaylistModalTrack: null,
  trackMenu: null,
  toastMessage: null,

  currentTrack: initialTrack,
  queue: initialQueue,
  userQueueCount: 0,
  recommendedQueue: [],
  sessionPrevStack: [],
  isLoadingRecommendedQueue: false,
  unshuffledQueue: [],
  queueIndex: initialQueueIndex,
  shuffleEnabled: false,
  repeatMode: 'off',
  isPlaying: false,
  isBuffering: false,
  positionSec: initialPositionSec,
  durationSec: initialTrack.durationSec,
  volume: 0.85,
  activeDeck: 'A',
  isTransitioning: false,
  activeTransitionType: undefined,
  transitionProgress01: 0,
  transitionDurationSec: 4,
  autoplayEnabled: true,

  djMode: {
    ...DEFAULT_DJ_MODE_CONFIG,
    enabled: false,
    enabledTransitions: {
      eq_swap: true,
      filter_sweep: true,
      echo_out: true,
      vocal_over_beat: true,
      instrumental_bed: true,
      loop_build: true,
    },
    stemSculpting: true,
    vocalClashProtection: true,
  },
  audioPanelTab: 'eq',
  abLoop: null,
  trackBookmarksById: {},
  trackTrimById: {},
  outgoingTransitionTrack: null,
  incomingTransitionTrack: null,
  safeCrossfade: { ...DEFAULT_SAFE_CROSSFADE_CONFIG },
  userEq: {
    ...DEFAULT_USER_EQ_CONFIG,
    bandsDb: [...DEFAULT_USER_EQ_CONFIG.bandsDb] as UserEqBandsDb,
  },
  trackAnalyses: {},
  activeTransitionPlan: null,

  currentLyrics: null,
  activeLyricIndex: -1,
  lyricsUserScrolled: false,

  homeShelves:
    isLiveRuntime() && !isVitestEnv()
      ? []
      : [
        {
          id: 'shelf_listen_again',
          kind: 'listen_again',
          title: 'Escuchar de nuevo',
          subtitle: 'Tus temas recientes y favoritos al instante',
          tracks: canonicalFallbackQueue.slice(0, 8),
        },
        {
          id: 'shelf_mixes_for_you',
          kind: 'mixes_for_you',
          title: 'Mixes para ti',
          subtitle: 'Generados por tu algoritmo con Modo Sesión DJ',
          mixes: [
            {
              id: 'mix_cruz_urbano_es',
              title: 'Mix Cruzzi',
              subtitle: 'Cruzzi, La Pantera, Quevedo y escena urbana ES',
              coverUrl: canonicalFallbackQueue[0]!.thumbnailUrl,
              accentColor: '#BF5AF2',
              tracks: canonicalFallbackQueue.slice(0, 8),
            },
            {
              id: 'mix_trap_canarias',
              title: 'Mix La Pantera & Canarias',
              subtitle: 'La Pantera, Cruzzi, Juseph y trap isleño',
              coverUrl: canonicalFallbackQueue[3]!.thumbnailUrl,
              accentColor: '#0A84FF',
              tracks: [...canonicalFallbackQueue.slice(2), ...canonicalFallbackQueue.slice(0, 2)],
            },
            {
              id: 'mix_sesion_dj_club',
              title: 'Sesión DJ: Bad Bunny & Urbano',
              subtitle: 'Bad Bunny, Saiko, Morad y himnos de club',
              coverUrl: canonicalFallbackQueue[5]!.thumbnailUrl,
              accentColor: '#30D158',
              tracks: [...canonicalFallbackQueue].reverse(),
            },
          ],
        },
        {
          id: 'shelf_because_you_listened',
          kind: 'because_you_listened',
          title: 'Porque escuchaste a Cruzzi',
          subtitle: 'Recomendaciones adaptadas a tu perfil urbano',
          anchorArtist: 'Cruzzi',
          tracks: canonicalFallbackQueue.slice(0, 8),
        },
        {
          id: 'shelf_favorite_new_releases',
          kind: 'favorite_new_releases',
          title: 'Novedades de tus artistas favoritos',
          subtitle: 'Lanzamientos destacados de Bad Bunny, La Pantera y Cruzzi',
          albums: [...FALLBACK_ALBUMS],
          tracks: canonicalFallbackQueue.slice(0, 6),
        },
      ],
  searchQuery: '',
  isSearching: false,
  searchScope: 'Todo',
  searchResults: initialBundle,
  bestResult: initialBundle.topResult,
  autocompleteSuggestions: recommendationEngine.rankAutocomplete('', []),
  recentSearches: ['Cruzzi', 'La Pantera', 'Bad Bunny'],
  recentSearchItems: buildDefaultRecentSearchItems(),
  seedArtists: [...DEFAULT_SPANISH_URBAN_SEEDS],
  affinityProfile: recommendationEngine.getAffinityProfile(),
  exploreSimilarTracks: initialExplore?.similarTracks ?? [],
  exploreEmergingArtists: initialExplore?.emergingArtists ?? [],
  isLoadingExplore: false,

  libraryCategory: 'Todo',
  libraryFilterQuery: '',
  playlists: [],
  playlistPlayCounts: {},
  dismissedPlaylistRecs: {},
  playlistAppearances: {},
  playlistContextMenu: null,
  collectionMenu: null,
  playlistAppearanceModal: null,
  playlistDownloadProgress: null,
  likedTracks: [],
  playHistory: [],
  offlineDownloads: {},
  offlineEntries: [],
  offlineTrackMeta: readOfflineTrackMeta(),
  wifiOnlyDownloads: readWifiOnlyDownloadsPref(),
  offlineAutoPlaylistIds: readOfflineAutoPlaylistIds(),

  importUrlInput: '',
  importProgress: null,
  importResult: null,
  importError: null,
  importActiveName: null,
  importBackgroundDismissed: false,

  syncMode: syncEngine.mode,
  selfDeviceId: syncEngine.deviceId,
  deviceName:
    typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)
      ? 'pMusic Android'
      : 'pMusic Windows PC',
  supabaseUrlInput: resolvedSupabaseUrl,
  supabaseAnonKeyInput: resolvedSupabaseKey,
  authState: syncEngine.getAuthState(),
  onlineDevices: syncEngine.getOnlineDevices(),
  lastTransferBanner: null,
  remoteControlledDeviceId: null,
  remoteDeviceSnapshot: null,
  remoteDeviceSnapshotsById: {},

  authOnboardingOpen: false,
  needsProfileSetup: false,
  userProfile: null,
  authCallbackError: null,
  favoriteArtists: [],
  friends: [],
  sharedPlaylists: [],
  socialSubTab: 'jam',
  shareListeningActivity: readShareListeningPref(),
  publicProfileEnabled: true,
  friendActivities: {},
  friendProfilesCache: {},
  blendGeneratingForUserId: null,
  activeChatFriendId: null,
  directMessagesByFriend: {},
  unreadDmCounts: {},
  personalTopStats: { '7d': null, '30d': null, year: null },
  minimizeToTrayOnClose: true,
  desktopTrackNotifications: false,
  releaseNotificationsEnabled: loadReleaseNotificationsState().enabled,
  releaseNotifications: loadReleaseNotificationsState().items,
  releaseNotificationsChecking: false,
  notificationsPanelOpen: false,
  activeJamCode: null,
  activeJamSession: null,
  activeJamRole: null,
  activeJamRequests: [],
  activeJamParticipants: [],
  jamInviteModalOpen: false,
  jamAllowGuestPlaybackControls: true,
  jamGuestAudioMode: 'local_and_host',
  pendingJamJoinCode: null,
  globalActiveJams: [],
  wrappedModalOpen: false,
  recapLoading: false,
  isRecapPlayback: false,
  recapAudioSilent: false,
  recapMuted: false,
  wrappedSummary: null,
  recapSummary: null,
  recapPeriod: { mode: 'year', year: new Date().getFullYear() },
  wrappedSoundtrackTracks: [],
  wrappedSeasonActive: isWrappedSeason(),
  wrappedLocalCount: loadLocalWrappedEvents().length,
  artistHeroMetaById: {},
  albumTrackCountById: {},

  initApp: async () => {
    ensureAudioEngineBindings();
    if (initialized) return;
    initialized = true;

    const liveStartup = isLiveRuntime();
    const restoreAuthPromise = syncEngine.restoreSession({ deferSync: true });

    // 1. Run FAST local storage, audio init & non-blocking session restore on the critical path.
    // Heavy IDB scans (offline covers / offline blobs) and IPC RPC status run right after first paint in live runtimes.
    const [
      ,
      ,
      ,
      offlineCoversImmediateRes,
      offlineEntriesRes,
      rawRecentRes,
      migratedFlagRes,
      rawPrefsRes,
      diskPrefsRes,
      rawCachedProfileRes,
      rawCachedSharedRes,
      rawCachedFriendsRes,
      rpcStatusRes,
      savedAccountsRes,
      restoredAuthRes,
      diskPlaybackRes,
    ] = await Promise.allSettled([
      libraryStore.hydrate(),
      recommendationEngine.hydrate(),
      audioEngine.init(),
      liveStartup ? Promise.resolve(undefined) : hydrateOfflineCoversMemory(),
      liveStartup ? Promise.resolve([] as OfflineAudioEntry[]) : defaultPlatformBridge.offlineStorage.listOfflineIds(),
      defaultPlatformBridge.preferencesStorage.getItem(RECENT_SEARCH_ITEMS_STORAGE_KEY),
      defaultPlatformBridge.preferencesStorage.getItem(HOME_HISTORY_MIGRATION_KEY),
      defaultPlatformBridge.preferencesStorage.getItem(USER_PREFS_STORAGE_KEY),
      isDesktopRuntime() ? readDesktopPrefsFile() : Promise.resolve(null),
      defaultPlatformBridge.preferencesStorage.getItem(CACHED_PROFILE_STORAGE_KEY),
      defaultPlatformBridge.preferencesStorage.getItem(CACHED_SHARED_PLAYLISTS_KEY),
      defaultPlatformBridge.preferencesStorage.getItem(CACHED_FRIENDS_STORAGE_KEY),
      liveStartup
        ? Promise.resolve(undefined)
        : (defaultPlatformBridge.getDiscordRpcStatus?.() ?? Promise.resolve(undefined)),
      syncEngine.listSavedAccounts(),
      liveStartup
        ? Promise.race<SyncAuthState | null>([
            restoreAuthPromise,
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 180)),
          ])
        : restoreAuthPromise,
      isDesktopRuntime()
        ? readDesktopVaultItem(LAST_PLAYBACK_STORAGE_KEY)
        : defaultPlatformBridge.preferencesStorage.getItem(LAST_PLAYBACK_STORAGE_KEY),
    ]);
    void offlineCoversImmediateRes;

    let restoredAuthDeferred = false;
    let restoredAuth: SyncAuthState = { userId: null, email: null, connected: false };
    if (restoredAuthRes.status === 'fulfilled' && restoredAuthRes.value !== null) {
      restoredAuth = restoredAuthRes.value;
    } else if (restoredAuthRes.status === 'fulfilled' && restoredAuthRes.value === null) {
      restoredAuthDeferred = true;
    }

    let ranV3Migration = false;
    try {
      const migrated = migratedFlagRes.status === 'fulfilled' ? migratedFlagRes.value : null;
      if (migrated !== '1') {
        ranV3Migration = true;
        await recommendationEngine.clearPlayHistory();
        await libraryStore.setPlayHistory([]);
        for (const liked of libraryStore.getLikedTracks()) {
          if (isLegacyOutdatedTrack(liked.track) || isLegacySyntheticTrackId(liked.trackId)) {
            await libraryStore.toggleLikeTrack(liked.track);
          }
        }
        for (const pl of libraryStore.getPlaylists()) {
          const cleaned = pl.tracks.filter((t) => !isLegacyOutdatedTrack(t));
          if (cleaned.length !== pl.tracks.length) {
            await libraryStore.updatePlaylist(pl.id, { tracks: cleaned });
          }
        }
        await defaultPlatformBridge.preferencesStorage.setItem(HOME_HISTORY_MIGRATION_KEY, '1');
      }
    } catch {
      // ignore storage failure
    }
    syncUserLibraryContextToEngine();

    const isMobileUa =
      typeof navigator !== 'undefined' && navigator.userAgent.toLowerCase().includes('android');
    syncEngine.upsertPeerDevice({
      device_id: isMobileUa ? 'pmusic_windows_companion' : 'pmusic_android_companion',
      device_name: isMobileUa ? 'pMusic Windows PC' : 'pMusic Android',
      platform: isMobileUa ? 'windows' : 'android',
      is_active: false,
      is_playing: false,
      track_title: 'Listo para conectar',
      updated_at: Date.now(),
    });

    const offlineEntries: OfflineAudioEntry[] =
      offlineEntriesRes.status === 'fulfilled' ? offlineEntriesRes.value : [];
    const offlineDownloads: Record<string, OfflineDownloadStatus> = {};
    for (const entry of offlineEntries) {
      offlineDownloads[entry.trackId] = 'downloaded';
    }
    const nextOfflineTrackMeta: Record<string, Track> = { ...get().offlineTrackMeta };

    let hydratedRecentItems = get().recentSearchItems;
    try {
      const rawRecent = rawRecentRes.status === 'fulfilled' ? rawRecentRes.value : null;
      if (rawRecent !== null && rawRecent !== undefined) {
        const parsed = JSON.parse(rawRecent) as unknown;
        if (Array.isArray(parsed)) {
          const cast = parsed as RecentSearchItem[];
          const cleaned = cast.filter(
            (item) => item.kind !== 'track' || !isLegacyOutdatedTrack(item.track)
          );
          hydratedRecentItems =
            cleaned.length > 0 ? cleaned : buildDefaultRecentSearchItems();
          if (ranV3Migration || cleaned.length !== cast.length) {
            persistRecentSearchItems(hydratedRecentItems);
          }
        }
      }
    } catch {
      // keep default
    }

    let hydratedPrefs: Record<string, any> | null = null;
    try {
      const rawPrefs = rawPrefsRes.status === 'fulfilled' ? rawPrefsRes.value : null;
      const diskPrefs = diskPrefsRes.status === 'fulfilled' ? diskPrefsRes.value : null;
      let parsedRaw: Record<string, any> | null = null;
      let parsedDisk: Record<string, any> | null = null;
      if (rawPrefs) {
        try {
          parsedRaw = JSON.parse(rawPrefs) as Record<string, any>;
        } catch {
          parsedRaw = null;
        }
      }
      if (typeof diskPrefs === 'string' && diskPrefs && diskPrefs !== '{}') {
        try {
          parsedDisk = JSON.parse(diskPrefs) as Record<string, any>;
        } catch {
          parsedDisk = null;
        }
      }
      if (parsedRaw && parsedDisk) {
        hydratedPrefs =
          Number(parsedDisk.savedAt ?? 0) >= Number(parsedRaw.savedAt ?? 0)
            ? parsedDisk
            : parsedRaw;
      } else {
        hydratedPrefs = parsedDisk ?? parsedRaw;
      }
    } catch {
      hydratedPrefs = null;
    }

    const diskPlaybackRaw =
      diskPlaybackRes.status === 'fulfilled' ? diskPlaybackRes.value : null;
    const diskPlaybackSnap = parseLastPlaybackSnapshotJson(diskPlaybackRaw);
    const localPlaybackSnapNow = readLastPlaybackSnapshot();
    const bestPlaybackSnap =
      diskPlaybackSnap && localPlaybackSnapNow
        ? diskPlaybackSnap.savedAt >= localPlaybackSnapNow.savedAt
          ? diskPlaybackSnap
          : localPlaybackSnapNow
        : diskPlaybackSnap ?? localPlaybackSnapNow;

    if (
      restoredAuth.connected &&
      hydratedPrefs?.ownerUserId &&
      hydratedPrefs.ownerUserId !== restoredAuth.userId
    ) {
      hydratedPrefs = null;
    }

    const cachedProfile = restoredAuth.connected
      ? parseCachedForOwner<UserProfile>(
          rawCachedProfileRes.status === 'fulfilled' ? rawCachedProfileRes.value : null,
          restoredAuth.userId
        )
      : null;
    const cachedSharedPlaylists =
      (restoredAuth.connected
        ? parseCachedForOwner<SharedPlaylistRecord[]>(
            rawCachedSharedRes.status === 'fulfilled' ? rawCachedSharedRes.value : null,
            restoredAuth.userId
          )
        : null) ?? [];
    const cachedFriends =
      (restoredAuth.connected
        ? parseCachedForOwner<FriendRecord[]>(
            rawCachedFriendsRes.status === 'fulfilled' ? rawCachedFriendsRes.value : null,
            restoredAuth.userId
          )
        : null) ?? [];
    const savedAccounts: SavedAccountSlot[] =
      savedAccountsRes.status === 'fulfilled' ? savedAccountsRes.value : [];

    const restoredFavoriteArtists: FavoriteArtistRecord[] = Array.isArray(
      hydratedPrefs?.favoriteArtists
    )
      ? (hydratedPrefs!.favoriteArtists as FavoriteArtistRecord[]).filter(
          (a) => Boolean(a?.artistId && a?.artistName)
        )
      : [];
    if (restoredFavoriteArtists.length > 0) {
      recommendationEngine.setFavoriteArtists(restoredFavoriteArtists);
    }

    const resolvedSurfaceStyle: PMusicSurfaceStyle =
      hydratedPrefs &&
      (hydratedPrefs.surfaceStyle === 'liquid-glass' ||
        hydratedPrefs.surfaceStyle === 'frosted-glass' ||
        hydratedPrefs.surfaceStyle === 'simple')
        ? hydratedPrefs.surfaceStyle
        : hydratedPrefs && typeof hydratedPrefs.liquidGlassMode === 'boolean'
          ? hydratedPrefs.liquidGlassMode
            ? 'liquid-glass'
            : 'simple'
          : hydratedPrefs && hydratedPrefs.graphicSaverMode
            ? 'simple'
            : get().surfaceStyle;

    applySurfaceStyleClasses(resolvedSurfaceStyle);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle(
        'pm-reduced-motion',
        Boolean(hydratedPrefs?.reducedMotionPref)
      );
    }

    if (hydratedPrefs) {
      const resolvedTheme =
        typeof hydratedPrefs.themeId === 'string'
          ? normalizeThemeId(hydratedPrefs.themeId)
          : normalizeThemeId(get().themeId);
      if (typeof hydratedPrefs.themeId === 'string') {
        applyPMusicTheme(resolvedTheme);
      }
      applyAccentOverride('auto', resolvedTheme);
      if (typeof hydratedPrefs.streamQuality === 'string') {
        const nextPref = hydratedPrefs.streamQuality as AudioStreamQuality;
        if (nextPref !== currentStreamQualityPref) {
          currentStreamQualityPref = nextPref;
          writeStreamQualityPref(nextPref);
          resolvedTrackQualityById.clear();
          audioEngine.clearPreloadedNextDeck();
        }
        setDataSaverMode(nextPref === 'low');
      }
      if (hydratedPrefs.userEq) audioEngine.setUserEq(hydratedPrefs.userEq as UserEqConfig);
      if (hydratedPrefs.safeCrossfade) {
        audioEngine.setSafeCrossfade(hydratedPrefs.safeCrossfade as SafeCrossfadeConfig);
      }
      if (hydratedPrefs.djMode) audioEngine.setDjMode(hydratedPrefs.djMode as DjModeConfig);
      if (typeof hydratedPrefs.playbackRate === 'number') {
        audioEngine.setPlaybackRate(
          hydratedPrefs.playbackRate,
          hydratedPrefs.preservesPitch !== false
        );
      }
      if (typeof hydratedPrefs.stereoBalance === 'number') {
        audioEngine.setBalance(hydratedPrefs.stereoBalance);
      }
      if (typeof hydratedPrefs.monoAudio === 'boolean') {
        audioEngine.setMonoAudio(hydratedPrefs.monoAudio);
      }
      if (typeof hydratedPrefs.volume === 'number' && !isMobileHardwareVolumeRuntime()) {
        audioEngine.setVolume(Math.max(0, Math.min(1, hydratedPrefs.volume)));
      }
    }

    if (isMobileHardwareVolumeRuntime()) {
      audioEngine.setVolume(1.0);
    }

    const rpcStatus = rpcStatusRes.status === 'fulfilled' ? rpcStatusRes.value : undefined;
    const canonicalPlaylists = sortPlaylistsWithSavedOrder(
      libraryStore.getPlaylists().map((pl) => ({
        ...pl,
        tracks: pl.tracks.map(canonicalizeTrackArtists),
      }))
    );
    const canonicalLiked = libraryStore.getLikedTracks().map((l) => ({
      ...l,
      track: canonicalizeTrackArtists(l.track),
    }));
    const canonicalHistory = libraryStore.getPlayHistory().map((h) => ({
      ...h,
      track: canonicalizeTrackArtists(h.track),
    }));

    if (offlineEntries.length > 0) {
      const offlineIdSet = new Set(offlineEntries.map((e) => e.trackId));
      let metaChanged = false;
      const collectOfflineMeta = (tr?: Track | null) => {
        if (!tr?.id || !offlineIdSet.has(tr.id)) return;
        const prev = nextOfflineTrackMeta[tr.id];
        if (!prev || (!prev.thumbnailUrl && (tr.thumbnailHighUrl || tr.thumbnailUrl))) {
          nextOfflineTrackMeta[tr.id] = tr;
          metaChanged = true;
        }
      };
      for (const pl of canonicalPlaylists) {
        for (const tr of pl.tracks) collectOfflineMeta(tr);
      }
      for (const spl of cachedSharedPlaylists) {
        for (const tr of spl.tracks) collectOfflineMeta(tr);
      }
      for (const l of canonicalLiked) collectOfflineMeta(l.track);
      for (const h of canonicalHistory) collectOfflineMeta(h.track);
      for (const tr of get().searchResults.songs) collectOfflineMeta(tr);
      if (metaChanged) writeOfflineTrackMeta(nextOfflineTrackMeta);
    }

    // 2. Commit instant local state immediately (auth, cached profile, playlists, likes, prefs)
    set((prev) => ({
      ...(isMobileHardwareVolumeRuntime()
        ? { volume: 1.0 }
        : typeof hydratedPrefs?.volume === 'number'
          ? { volume: Math.max(0, Math.min(1, hydratedPrefs.volume)) }
          : {}),
      authState: restoredAuth,
      userProfile: cachedProfile,
      needsProfileSetup: false,
      savedAccounts,
      sharedPlaylists: cachedSharedPlaylists,
      ...(cachedFriends.length > 0 ? { friends: cachedFriends } : {}),
      favoriteArtists: restoredFavoriteArtists,
      playlists: canonicalPlaylists,
      likedTracks: canonicalLiked,
      playHistory: canonicalHistory,
      ...(() => {
        if (prev.isPlaying || hasUserPlayedThisSession) {
          return {};
        }
        if (bestPlaybackSnap) {
          const shouldApplyBestSnap =
            bestPlaybackSnap.track.id !== prev.currentTrack.id ||
            bestPlaybackSnap.savedAt > (localPlaybackSnapNow?.savedAt ?? 0) ||
            isFallbackDefaultTrack(prev.currentTrack);
          if (!shouldApplyBestSnap) return {};
          if (typeof localStorage !== 'undefined') {
            try {
              localStorage.setItem(LAST_PLAYBACK_STORAGE_KEY, JSON.stringify(bestPlaybackSnap));
            } catch {
              // ignore
            }
          }
          return {
            currentTrack: bestPlaybackSnap.track,
            queue: bestPlaybackSnap.queue,
            queueIndex: bestPlaybackSnap.queueIndex,
            positionSec: bestPlaybackSnap.positionSec,
            durationSec: bestPlaybackSnap.track.durationSec,
          };
        }
        if (!isFallbackDefaultTrack(prev.currentTrack)) {
          return {};
        }
        const prefLastTrack = (hydratedPrefs as Record<string, any> | null)?.lastPlayedTrack as Track | undefined;
        if (prefLastTrack?.id && prefLastTrack.title && !isFallbackDefaultTrack(prefLastTrack)) {
          const cleanPref = canonicalizeTrackArtists(prefLastTrack);
          const prefPos =
            typeof (hydratedPrefs as Record<string, any> | null)?.lastPlayedPositionSec === 'number'
              ? Math.max(0, Number((hydratedPrefs as Record<string, any>).lastPlayedPositionSec))
              : 0;
          const prefQueue =
            canonicalHistory.length > 0
              ? Array.from(
                  new Map(
                    [cleanPref, ...canonicalHistory.slice(0, 19).map((h) => h.track)]
                      .filter((t): t is Track => Boolean(t?.id))
                      .map((t) => [t.id, t])
                  ).values()
                )
              : [cleanPref];
          writeLastPlaybackSnapshot(cleanPref, prefPos, prefQueue, 0, {
            userInitiated: true,
            persistToDisk: true,
          });
          return {
            currentTrack: cleanPref,
            queue: prefQueue,
            queueIndex: 0,
            positionSec: prefPos,
            durationSec: cleanPref.durationSec,
          };
        }
        if (canonicalHistory.length === 0) return {};
        const historyQueue = Array.from(
          new Map(
            canonicalHistory
              .slice(0, 20)
              .map((h) => h.track)
              .filter((t): t is Track => Boolean(t?.id && !isFallbackDefaultTrack(t)))
              .map((t) => [t.id, t])
          ).values()
        );
        const historyTrack = historyQueue[0];
        if (!historyTrack) return {};
        writeLastPlaybackSnapshot(historyTrack, 0, historyQueue, 0, {
          userInitiated: true,
          persistToDisk: true,
        });
        return {
          currentTrack: historyTrack,
          queue: historyQueue,
          queueIndex: 0,
          positionSec: 0,
          durationSec: historyTrack.durationSec,
        };
      })(),
      seedArtists: recommendationEngine.getSeedArtists(),
      affinityProfile: recommendationEngine.getAffinityProfile(),
      recentSearchItems: hydratedRecentItems,
      offlineEntries,
      offlineDownloads,
      offlineTrackMeta: nextOfflineTrackMeta,
      onlineDevices: syncEngine.getOnlineDevices(),
      ...(rpcStatus ? { discordRpcStatus: rpcStatus } : {}),
      ...(hydratedPrefs
        ? {
            themeId: normalizeThemeId(
              typeof hydratedPrefs.themeId === 'string' ? hydratedPrefs.themeId : prev.themeId
            ),
            playerBarStyle:
              hydratedPrefs.playerBarStyle === 'classic-center' ||
              hydratedPrefs.playerBarStyle === 'ambient-dock' ||
              hydratedPrefs.playerBarStyle === 'floating-island' ||
              hydratedPrefs.playerBarStyle === 'minimal-wave'
                ? hydratedPrefs.playerBarStyle
                : prev.playerBarStyle,
            accentPreset: 'auto',
            surfaceStyle: resolvedSurfaceStyle,
            liquidGlassMode: resolvedSurfaceStyle === 'liquid-glass',
            ambientMotionEnabled: Boolean(
              hydratedPrefs.ambientMotionEnabled ?? prev.ambientMotionEnabled
            ),
            graphicSaverMode: resolvedSurfaceStyle === 'simple',
            reducedMotionPref: Boolean(hydratedPrefs.reducedMotionPref ?? prev.reducedMotionPref),
            visualizerEnabled: Boolean(hydratedPrefs.visualizerEnabled ?? prev.visualizerEnabled),
            lyricsSize: hydratedPrefs.lyricsSize ?? prev.lyricsSize,
            lyricsBlurEnabled: Boolean(hydratedPrefs.lyricsBlurEnabled ?? prev.lyricsBlurEnabled),
            lyricsStyle:
              hydratedPrefs.lyricsStyle === 'classic' ||
              hydratedPrefs.lyricsStyle === 'wordflow' ||
              hydratedPrefs.lyricsStyle === 'kinetic' ||
              hydratedPrefs.lyricsStyle === 'neon' ||
              hydratedPrefs.lyricsStyle === 'typewriter' ||
              hydratedPrefs.lyricsStyle === 'poster' ||
              hydratedPrefs.lyricsStyle === 'focus' ||
              hydratedPrefs.lyricsStyle === 'editorial'
                ? hydratedPrefs.lyricsStyle
                : prev.lyricsStyle,
            nowPlayingBackdropStyle: parseNowPlayingBackdropStyle(
              hydratedPrefs.nowPlayingBackdropStyle,
              prev.nowPlayingBackdropStyle
            ),
            nowPlayingForceDark: Boolean(
              hydratedPrefs.nowPlayingForceDark ?? prev.nowPlayingForceDark
            ),
            nowPlayingCleanPrefs: parseNowPlayingCleanPrefs(
              hydratedPrefs.nowPlayingCleanPrefs,
              prev.nowPlayingCleanPrefs
            ),
            alwaysShuffle: Boolean(hydratedPrefs.alwaysShuffle ?? prev.alwaysShuffle),
            skipSameAlbumCoverTransition: Boolean(
              hydratedPrefs.skipSameAlbumCoverTransition ?? prev.skipSameAlbumCoverTransition
            ),
            marqueeTextEnabled: Boolean(
              hydratedPrefs.marqueeTextEnabled ?? prev.marqueeTextEnabled
            ),
            showRemainingTime: Boolean(
              hydratedPrefs.showRemainingTime ?? prev.showRemainingTime
            ),
            repeatMode:
              hydratedPrefs.repeatMode === 'off' ||
              hydratedPrefs.repeatMode === 'all' ||
              hydratedPrefs.repeatMode === 'one'
                ? hydratedPrefs.repeatMode
                : prev.repeatMode,
            ...(typeof hydratedPrefs.sidebarCollapsed === 'boolean'
              ? { sidebarCollapsed: hydratedPrefs.sidebarCollapsed }
              : {}),
            ...(typeof hydratedPrefs.rightPanelOpen === 'boolean'
              ? { rightPanelOpen: hydratedPrefs.rightPanelOpen }
              : {}),
            ...(typeof hydratedPrefs.shuffleEnabled === 'boolean'
              ? { shuffleEnabled: hydratedPrefs.shuffleEnabled }
              : Boolean(hydratedPrefs.alwaysShuffle ?? prev.alwaysShuffle)
                ? { shuffleEnabled: true }
                : {}),
            discordRpcEnabled: Boolean(hydratedPrefs.discordRpcEnabled ?? prev.discordRpcEnabled),
            discordRpcConfig: {
              ...prev.discordRpcConfig,
              ...(hydratedPrefs.discordRpcConfig ?? {}),
              displayMode:
                hydratedPrefs.discordRpcConfig?.displayMode === 'app' &&
                !hydratedPrefs.discordRpcConfig?.displayModeUserSet
                  ? 'song'
                  : (hydratedPrefs.discordRpcConfig?.displayMode ?? 'song'),
              clientId:
                hydratedPrefs.discordRpcConfig?.clientId ||
                rpcStatus?.clientId ||
                prev.discordRpcConfig.clientId,
            },
            playbackRate: Number(hydratedPrefs.playbackRate ?? prev.playbackRate),
            preservesPitch: Boolean(hydratedPrefs.preservesPitch ?? prev.preservesPitch),
            audioNormalization: Boolean(
              hydratedPrefs.audioNormalization ?? prev.audioNormalization
            ),
            normalizationTarget: hydratedPrefs.normalizationTarget ?? prev.normalizationTarget,
            stereoBalance: Number(hydratedPrefs.stereoBalance ?? prev.stereoBalance),
            monoAudio: Boolean(hydratedPrefs.monoAudio ?? prev.monoAudio),
            streamQuality: hydratedPrefs.streamQuality ?? prev.streamQuality,
            fastStartMode:
              typeof hydratedPrefs.fastStartMode === 'boolean'
                ? (() => {
                    writeFastStartModePref(hydratedPrefs.fastStartMode);
                    return hydratedPrefs.fastStartMode;
                  })()
                : prev.fastStartMode,
            downloadQuality:
              hydratedPrefs.downloadQuality === 'lossless' ||
              hydratedPrefs.downloadQuality === 'high' ||
              hydratedPrefs.downloadQuality === 'medium' ||
              hydratedPrefs.downloadQuality === 'low'
                ? (() => {
                    currentDownloadQualityPref = hydratedPrefs.downloadQuality;
                    writeDownloadQualityPref(hydratedPrefs.downloadQuality);
                    return hydratedPrefs.downloadQuality as AudioDownloadQuality;
                  })()
                : prev.downloadQuality,
            gdriveFlacEnabled:
              typeof hydratedPrefs.gdriveFlacEnabled === 'boolean'
                ? (() => {
                    currentGdriveConfigPref = {
                      ...currentGdriveConfigPref,
                      enabled: hydratedPrefs.gdriveFlacEnabled,
                    };
                    writeGdriveConfigPref(currentGdriveConfigPref);
                    return hydratedPrefs.gdriveFlacEnabled as boolean;
                  })()
                : prev.gdriveFlacEnabled,
            gdriveFolderId:
              typeof hydratedPrefs.gdriveFolderId === 'string' &&
              hydratedPrefs.gdriveFolderId.trim()
                ? (() => {
                    const fid = hydratedPrefs.gdriveFolderId.trim();
                    currentGdriveConfigPref = { ...currentGdriveConfigPref, folderId: fid };
                    writeGdriveConfigPref(currentGdriveConfigPref);
                    return fid;
                  })()
                : prev.gdriveFolderId,
            autoplayEnabled: Boolean(hydratedPrefs.autoplayEnabled ?? prev.autoplayEnabled),
            safeCrossfade: hydratedPrefs.safeCrossfade ?? prev.safeCrossfade,
            userEq: hydratedPrefs.userEq ?? prev.userEq,
            djMode: hydratedPrefs.djMode ?? prev.djMode,
            dismissedPlaylistRecs:
              hydratedPrefs.dismissedPlaylistRecs &&
              typeof hydratedPrefs.dismissedPlaylistRecs === 'object'
                ? (hydratedPrefs.dismissedPlaylistRecs as Record<string, string[]>)
                : prev.dismissedPlaylistRecs,
            playlistAppearances:
              hydratedPrefs.playlistAppearances &&
              typeof hydratedPrefs.playlistAppearances === 'object'
                ? (hydratedPrefs.playlistAppearances as Record<string, PlaylistAppearanceEntry>)
                : prev.playlistAppearances,
          }
        : {}),
    }));

    if (!prefsUnloadBound) {
      prefsUnloadBound = true;
      const pullCloudDeltaOnFocus = () => {
        if (!get().authState.connected) return;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
        const now = Date.now();
        if (now - cloudFocusSyncAt < 8000) return;
        cloudFocusSyncAt = now;
        void Promise.all([
          syncEngine.syncNow(),
          syncEngine.loadAccountPreferences?.(),
        ]).then(([, cloudPrefs]) => {
          set((prev) => ({
            playlists: getOrderedPlaylists().map((pl) => ({
              ...pl,
              tracks: pl.tracks.map(canonicalizeTrackArtists),
            })),
            likedTracks: libraryStore.getLikedTracks().map((l) => ({
              ...l,
              track: canonicalizeTrackArtists(l.track),
            })),
            playHistory: libraryStore.getPlayHistory().map((h) => ({
              ...h,
              track: canonicalizeTrackArtists(h.track),
            })),
            ...(cloudPrefs?.playlistAppearances &&
            typeof cloudPrefs.playlistAppearances === 'object' &&
            Number(cloudPrefs.savedAt ?? 0) >= lastLocalPrefsSavedAt
              ? {
                  playlistAppearances: cloudPrefs.playlistAppearances as Record<
                    string,
                    PlaylistAppearanceEntry
                  >,
                }
              : {}),
          }));
        });
      };
      const persistActiveSnapshotNow = () => {
        const cur = get();
        if (!cur.currentTrack?.id) return;
        if (isFallbackDefaultTrack(cur.currentTrack) && !cur.isPlaying && !hasUserPlayedThisSession) {
          return;
        }
        const livePos = audioEngine.getLivePositionSec();
        const pos = Number.isFinite(livePos) && livePos > 0 ? livePos : cur.positionSec;
        writeLastPlaybackSnapshot(cur.currentTrack, pos, cur.queue, cur.queueIndex, {
          userInitiated: hasUserPlayedThisSession || !isFallbackDefaultTrack(cur.currentTrack),
          persistToDisk: true,
        });
      };
      if (typeof window !== 'undefined') {
        window.addEventListener('beforeunload', () => {
          persistActiveSnapshotNow();
          flushCloudPrefsNow();
        });
        window.addEventListener('pagehide', () => {
          persistActiveSnapshotNow();
          flushCloudPrefsNow();
        });
        window.addEventListener('focus', pullCloudDeltaOnFocus);
      }
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) {
            persistActiveSnapshotNow();
            flushCloudPrefsNow();
          } else {
            pullCloudDeltaOnFocus();
          }
        });
      }
      if (liveStartup) {
        // Warm local API resolver + pre-cache current track & first Home recommendations immediately
        void Promise.all([
          defaultPlatformBridge.getApiBaseUrl().catch(() => ''),
          defaultPlatformBridge.getAuthHeaders().catch(() => ({} as Record<string, string>)),
        ]).then(([base, authHeaders]) => {
          if (base && typeof fetch === 'function') {
            void fetch(`${base.replace(/\/+$/, '')}/api/warmup`, {
              method: 'GET',
              headers: authHeaders,
            }).catch(() => {});
          }
        }).catch(() => {});
        const bootTrack = get().currentTrack;
        if (bootTrack?.id && !get().isPlaying) {
          get().prefetchTrackStream(bootTrack, true);
        }
      }
    }

    // 3. Fire single non-blocking Realtime connection & deferred background hydrations in live runtimes
    void syncEngine.connectRealtime().catch(() => {});

    if (liveStartup) {
      void Promise.allSettled([
        hydrateOfflineCoversMemory(),
        defaultPlatformBridge.offlineStorage.listOfflineIds(),
        defaultPlatformBridge.getDiscordRpcStatus?.() ?? Promise.resolve(undefined),
      ]).then(([, bgOfflineRes, bgRpcRes]) => {
        const bgEntries = bgOfflineRes.status === 'fulfilled' ? bgOfflineRes.value : [];
        const bgDownloads: Record<string, OfflineDownloadStatus> = {};
        for (const e of bgEntries) bgDownloads[e.trackId] = 'downloaded';
        const bgRpc = bgRpcRes.status === 'fulfilled' ? bgRpcRes.value : undefined;
        set((prev) => ({
          ...(bgEntries.length > 0
            ? {
                offlineEntries: bgEntries,
                offlineDownloads: { ...prev.offlineDownloads, ...bgDownloads },
              }
            : {}),
          ...(bgRpc ? { discordRpcStatus: bgRpc } : {}),
        }));
      });

      if (restoredAuthDeferred) {
        void restoreAuthPromise
          .then(async (lateAuth) => {
            if (syncEngine.consumeSessionExpiredFlag?.()) {
              set({ authOnboardingOpen: true });
              get().showToast(
                'Tu sesión anterior caducó en este PC. Vuelve a entrar con Google para recuperar tus playlists y amigos.'
              );
            }
            if (!lateAuth?.connected) return;
            const lateProfile = parseCachedForOwner<UserProfile>(
              rawCachedProfileRes.status === 'fulfilled' ? rawCachedProfileRes.value : null,
              lateAuth.userId
            );
            const lateShared =
              parseCachedForOwner<SharedPlaylistRecord[]>(
                rawCachedSharedRes.status === 'fulfilled' ? rawCachedSharedRes.value : null,
                lateAuth.userId
              ) ?? [];
            const lateFriends =
              parseCachedForOwner<FriendRecord[]>(
                rawCachedFriendsRes.status === 'fulfilled' ? rawCachedFriendsRes.value : null,
                lateAuth.userId
              ) ?? [];
            set((prev) => ({
              authState: lateAuth,
              userProfile: prev.userProfile ?? lateProfile,
              needsProfileSetup: false,
              ...(lateShared.length > 0 && prev.sharedPlaylists.length === 0
                ? { sharedPlaylists: lateShared }
                : {}),
              ...(lateFriends.length > 0 && prev.friends.length === 0
                ? { friends: lateFriends }
                : {}),
            }));
            await Promise.allSettled([
              syncEngine.syncNow().then(() => {
                syncUserLibraryContextToEngine();
                const syncedHist = libraryStore.getPlayHistory().map((h) => ({
                  ...h,
                  track: canonicalizeTrackArtists(h.track),
                }));
                set((prev) => {
                  const canUpgradeFromSync =
                    !hasUserPlayedThisSession &&
                    !prev.isPlaying &&
                    isFallbackDefaultTrack(prev.currentTrack) &&
                    !isRealPlaybackSnapshot(readLastPlaybackSnapshot()) &&
                    syncedHist.length > 0;
                  const syncHistTrack = canUpgradeFromSync ? syncedHist[0]?.track : undefined;
                  const syncHistQueue = syncHistTrack
                    ? Array.from(
                        new Map(
                          syncedHist
                            .slice(0, 20)
                            .map((h) => h.track)
                            .filter((t): t is Track => Boolean(t?.id && !isFallbackDefaultTrack(t)))
                            .map((t) => [t.id, t])
                        ).values()
                      )
                    : [];
                  const validSyncTrack =
                    syncHistTrack && !isFallbackDefaultTrack(syncHistTrack)
                      ? syncHistTrack
                      : syncHistQueue[0];
                  if (validSyncTrack) {
                    writeLastPlaybackSnapshot(validSyncTrack, 0, syncHistQueue, 0, {
                      userInitiated: true,
                      persistToDisk: true,
                    });
                  }
                  return {
                    playlists: getOrderedPlaylists().map((pl) => ({
                      ...pl,
                      tracks: pl.tracks.map(canonicalizeTrackArtists),
                    })),
                    likedTracks: libraryStore.getLikedTracks().map((l) => ({
                      ...l,
                      track: canonicalizeTrackArtists(l.track),
                    })),
                    playHistory: syncedHist,
                    ...(validSyncTrack
                      ? {
                          currentTrack: validSyncTrack,
                          queue: syncHistQueue,
                          queueIndex: 0,
                          positionSec: 0,
                          durationSec: validSyncTrack.durationSec,
                        }
                      : {}),
                  };
                });
              }),
              (syncEngine.getProfileStatus
                ? syncEngine.getProfileStatus()
                : syncEngine.getProfile?.().then((prof) =>
                    prof
                      ? ({ status: 'found', profile: prof } as const)
                      : ({ status: 'not_found' } as const)
                  )
              )?.then((res) => {
                if (!res) return;
                if (res.status === 'found') {
                  set({ userProfile: res.profile, needsProfileSetup: false });
                  void writeCachedProfile(res.profile.userId, res.profile);
                } else if (res.status === 'not_found') {
                  set((prev) => ({ needsProfileSetup: !prev.userProfile }));
                } else {
                  set((prev) => ({
                    userProfile: prev.userProfile ?? res.cachedProfile ?? null,
                    needsProfileSetup: false,
                  }));
                }
              }),
              get().hydrateSocialAndSubscribe(),
            ]);
          })
          .catch(() => {});
      }
    }

    const canonicalizeShelves = (rawShelves: HomeEditorialShelf[]) =>
      rawShelves.map((sh) => ({
        ...sh,
        anchorArtist:
          sh.anchorArtist && /cruz\s*cafun[eé]/i.test(sh.anchorArtist)
            ? 'Cruzzi'
            : sh.anchorArtist,
        tracks: sh.tracks?.map(canonicalizeTrackArtists),
        albums: sh.albums?.map((al) => ({
          ...al,
          artists: al.artists.map((ar) => canonicalizeArtistRefName(ar.id, ar.name)),
        })),
      }));

    const commitShelvesAndSeedPlayer = (builtShelves: HomeEditorialShelf[]) => {
      const canonicalShelves = hydrateShelvesWithLiveCovers(canonicalizeShelves(builtShelves));
      const allRealTracks = Array.from(
        new Map(canonicalShelves.flatMap((s) => s.tracks ?? []).map((t) => [t.id, t])).values()
      );
      const listenTracks = canonicalShelves.find((s) => s.kind === 'listen_again')?.tracks ?? [];
      const baseQueue = (listenTracks.length > 0 ? listenTracks : allRealTracks).slice(0, 10);
      const firstReal = baseQueue[0] ?? allRealTracks[0];
      const qIds = new Set(baseQueue.map((t) => t.id));
      const initialRec = allRealTracks.filter((t) => !qIds.has(t.id)).slice(0, 10);
      const keepShuffle = get().alwaysShuffle || get().shuffleEnabled;
      const realQueue =
        firstReal && keepShuffle && baseQueue.length > 1
          ? [firstReal, ...fisherYatesShuffle(baseQueue.filter((t) => t.id !== firstReal.id))]
          : baseQueue;

      const getShelfSignature = (shelves: HomeEditorialShelf[]) =>
        shelves
          .map(
            (s) =>
              `${s.id}:${s.tracks?.length ?? 0}:${s.tracks?.[0]?.id ?? ''}:${s.tracks?.[s.tracks.length - 1]?.id ?? ''}:m:${(s.mixes ?? []).map((m) => `${m.id}:${m.tracks?.length ?? 0}:${m.tracks?.[0]?.id ?? ''}`).join(',')}`
          )
          .join('|');
      const currentShelves = get().homeShelves;
      const shelvesChanged =
        getShelfSignature(currentShelves) !== getShelfSignature(canonicalShelves);
      const hasAnyContent = canonicalShelves.some(
        (s) =>
          (s.tracks?.length ?? 0) > 0 ||
          (s.mixes ?? []).some((m) => (m.tracks?.length ?? 0) > 0)
      );

      set((prev) => ({
        ...(shelvesChanged && hasAnyContent
          ? { homeShelves: canonicalShelves }
          : {}),
        homeFeedReady: true,
        ...(firstReal && !prev.isPlaying && !prev.currentTrack
          ? {
              currentTrack: firstReal,
              queue: realQueue,
              ...(keepShuffle ? { unshuffledQueue: baseQueue, shuffleEnabled: true } : {}),
              recommendedQueue: initialRec,
              queueIndex: 0,
              durationSec: firstReal.durationSec,
              positionSec: 0,
            }
          : {}),
      }));
      if (isLiveRuntime()) {
        void preloadTopHomeCovers(canonicalShelves);
        syncAndroidWidgetRecents();
        if (!isVitestEnv()) {
          const mixesShelf = canonicalShelves.find((s) => s.kind === 'mixes_for_you');
          const nestedMixes = (mixesShelf?.mixes ?? [])
            .filter((m) => (m.tracks?.length ?? 0) > 0)
            .map((m) => ({
              playlistId: m.id,
              coverUrls: canonicalizeBannerCoverUrls(
                m.tracks.map((t) => t.thumbnailUrl || t.thumbnailHighUrl),
                m.coverUrl
              ),
              accentHex: m.accentColor,
            }));
          const flatMixes = canonicalShelves
            .filter((s) => s.id.startsWith('mix_') && (s.tracks?.length ?? 0) > 0)
            .map((s) => ({
              playlistId: s.id,
              coverUrls: canonicalizeBannerCoverUrls(
                (s.tracks ?? []).map((t) => t.thumbnailUrl || t.thumbnailHighUrl)
              ),
            }));
          const seenPrewarmIds = new Set<string>();
          const prewarmList = [...nestedMixes, ...flatMixes].filter((entry) => {
            if (!entry.playlistId || entry.coverUrls.length === 0 || seenPrewarmIds.has(entry.playlistId)) {
              return false;
            }
            seenPrewarmIds.add(entry.playlistId);
            return true;
          });
          if (prewarmList.length > 0) {
            setTimeout(() => {
              prewarmDailyMixBannersInBackground(prewarmList);
            }, 120);
          }
        }
      }
    };

    if (isLiveRuntime() && !isVitestEnv()) {
      void waitForLocalApiReady();
      void hydrateDailyMixBannerCacheFromDb();
      try {
        const needsDriveRefresh =
          currentGdriveIndex.length === 0 ||
          Date.now() - readGdriveIndexSyncedAt() > 15 * 60_000;
        if (
          needsDriveRefresh &&
          currentGdriveConfigPref.enabled &&
          currentGdriveConfigPref.folderId
        ) {
          setTimeout(() => {
            void get().syncGoogleDriveFlacIndex({ silent: true });
          }, 250);
        }
      } catch {
        // ignore
      }
    }
    const ownerKey = restoredAuth.connected ? restoredAuth.userId : null;
    activeEditorialMixesState = readSyncedEditorialMixes(ownerKey);
    if (hydratedPrefs?.editorialMixes && typeof hydratedPrefs.editorialMixes === 'object') {
      const mergedFromPrefs = mergeCloudEditorialMixes(
        activeEditorialMixesState,
        hydratedPrefs.editorialMixes,
        new Date(),
        restoredFavoriteArtists.map((a) => a.artistName),
        collectLibraryArtistNames()
      );
      if (mergedFromPrefs) {
        activeEditorialMixesState = mergedFromPrefs;
        writeSyncedEditorialMixes(mergedFromPrefs);
      }
    }
    const cachedHomeEntry = readCachedHomeShelves(ownerKey);
    const cachedHomeRaw = cachedHomeEntry?.shelves ?? null;
    const cachedHome = cachedHomeRaw
      ? applySyncedMixesToShelves(cachedHomeRaw, activeEditorialMixesState)
      : null;
    const todayLocalIso = getLocalDayKey();
    const cachedDayIso = cachedHomeEntry?.savedAt ? getLocalDayKey(cachedHomeEntry.savedAt) : '';
    const hasWarmHome = Boolean(cachedHome && cachedHome.length > 0);
    const isSameLocalDay = cachedDayIso === todayLocalIso;
    const cachedMixesHealthy = Boolean(cachedHome && hasHealthyDailyMixes(cachedHome));
    const hasFreshHomeCache = Boolean(
      cachedHomeEntry &&
        cachedHomeEntry.shelves.length >= 2 &&
        Date.now() - cachedHomeEntry.savedAt < HOME_SHELVES_CACHE_TTL_MS &&
        isSameLocalDay &&
        cachedMixesHealthy
    );
    const hasWarmAccount =
      !restoredAuth.connected ||
      (Boolean(cachedProfile) &&
        (canonicalPlaylists.length > 0 || cachedSharedPlaylists.length > 0));
    const localSavedAt = Number(hydratedPrefs?.savedAt ?? 0);
    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;

    // Instant first paint: commit cached home shelves synchronously BEFORE any network sync!
    if (hasWarmHome && cachedHome) {
      commitShelvesAndSeedPlayer(cachedHome);
      set({ appReady: true, homeFeedReady: true });
    } else {
      const localSeedTracks = Array.from(
        new Map(
          [
            ...canonicalHistory.map((h) => h.track),
            ...canonicalLiked.map((l) => l.track),
            ...canonicalPlaylists.flatMap((p) => p.tracks),
          ]
            .filter((t): t is Track => Boolean(t?.id))
            .map((t) => [t.id, t])
        ).values()
      );
      const coldWarmShelves = applySyncedMixesToShelves(
        localSeedTracks.length > 0
          ? [
              {
                id: 'listen_again',
                kind: 'listen_again',
                title: 'Volver a escuchar',
                subtitle: 'Tus canciones recientes y favoritas',
                tracks: localSeedTracks.slice(0, 20),
              },
            ]
          : [],
        activeEditorialMixesState
      );
      if (coldWarmShelves.length > 0) {
        commitShelvesAndSeedPlayer(coldWarmShelves);
      }
    }

    if (isOnline && isLiveRuntime() && (offlineEntries.length > 0 || canonicalPlaylists.length > 0)) {
      const downloadedSet = new Set(offlineEntries.map((e) => e.trackId));
      const knownTracks = [
        ...canonicalLiked.map((l) => l.track),
        ...canonicalPlaylists.flatMap((pl) => pl.tracks),
        ...canonicalHistory.map((h) => h.track),
      ];
      const coverBackfill = new Map<string, string>();
      // Downloaded tracks first, then user library tracks up to 100
      for (const tr of knownTracks) {
        if (!tr?.id || !downloadedSet.has(tr.id)) continue;
        const cu = tr.thumbnailHighUrl ?? tr.thumbnailUrl;
        if (cu && !coverBackfill.has(tr.id)) coverBackfill.set(tr.id, cu);
      }
      for (const tr of knownTracks) {
        if (coverBackfill.size >= 100) break;
        if (!tr?.id || coverBackfill.has(tr.id)) continue;
        const cu = tr.thumbnailHighUrl ?? tr.thumbnailUrl;
        if (cu) coverBackfill.set(tr.id, cu);
      }
      if (coverBackfill.size > 0) {
        void (async () => {
          for (const [tid, cu] of coverBackfill) {
            await saveOfflineCover(tid, cu).catch(() => false);
          }
        })();
      }
    }

    const runCloudAndShelfSync = async () => {
      const shelfEpoch = ++homeShelvesBuildEpoch;
      let mergedPrefsFound = false;
      if (restoredAuth.connected && isOnline) {
        await Promise.allSettled([
          syncEngine.syncNow().then(() => {
            syncUserLibraryContextToEngine();
            const syncedHist = libraryStore.getPlayHistory().map((h) => ({
              ...h,
              track: canonicalizeTrackArtists(h.track),
            }));
            set((prev) => {
              const canUpgradeFromSync =
                !hasUserPlayedThisSession &&
                !prev.isPlaying &&
                isFallbackDefaultTrack(prev.currentTrack) &&
                !isRealPlaybackSnapshot(readLastPlaybackSnapshot()) &&
                syncedHist.length > 0;
              const syncHistTrack = canUpgradeFromSync ? syncedHist[0]?.track : undefined;
              const syncHistQueue = syncHistTrack
                ? Array.from(
                    new Map(
                      syncedHist
                        .slice(0, 20)
                        .map((h) => h.track)
                        .filter((t): t is Track => Boolean(t?.id && !isFallbackDefaultTrack(t)))
                        .map((t) => [t.id, t])
                    ).values()
                  )
                : [];
              const validSyncTrack =
                syncHistTrack && !isFallbackDefaultTrack(syncHistTrack)
                  ? syncHistTrack
                  : syncHistQueue[0];
              if (validSyncTrack) {
                writeLastPlaybackSnapshot(validSyncTrack, 0, syncHistQueue, 0, {
                  userInitiated: true,
                  persistToDisk: true,
                });
              }
              const nextPlaylists = getOrderedPlaylists().map((pl) => ({
                ...pl,
                tracks: pl.tracks.map(canonicalizeTrackArtists),
              }));
              const nextLiked = libraryStore.getLikedTracks().map((l) => ({
                ...l,
                track: canonicalizeTrackArtists(l.track),
              }));
              const plSig = (arr: typeof nextPlaylists) =>
                arr.map((p) => `${p.id}:${p.name}:${p.tracks.length}:${p.tracks[0]?.id ?? ''}`).join('|');
              const likedSig = (arr: typeof nextLiked) =>
                `${arr.length}:${arr[0]?.trackId ?? ''}:${arr[arr.length - 1]?.trackId ?? ''}`;
              const histSig = (arr: typeof syncedHist) =>
                `${arr.length}:${arr[0]?.track?.id ?? ''}:${arr[0]?.playedAt ?? ''}`;
              return {
                ...(plSig(prev.playlists) !== plSig(nextPlaylists)
                  ? { playlists: nextPlaylists }
                  : {}),
                ...(likedSig(prev.likedTracks) !== likedSig(nextLiked)
                  ? { likedTracks: nextLiked }
                  : {}),
                ...(histSig(prev.playHistory) !== histSig(syncedHist)
                  ? { playHistory: syncedHist }
                  : {}),
                ...(validSyncTrack
                  ? {
                      currentTrack: validSyncTrack,
                      queue: syncHistQueue,
                      queueIndex: 0,
                      positionSec: 0,
                      durationSec: validSyncTrack.durationSec,
                    }
                  : {}),
              };
            });
            syncAndroidAutoLibrarySnapshot();
          }),
          (syncEngine.getProfileStatus
            ? syncEngine.getProfileStatus()
            : syncEngine.getProfile?.().then((prof) =>
                prof
                  ? ({ status: 'found', profile: prof } as const)
                  : ({ status: 'not_found' } as const)
              )
          )?.then(async (res) => {
            if (!res) return;
            if (res.status === 'found') {
              const prof = res.profile;
              set({ userProfile: prof, needsProfileSetup: false });
              void writeCachedProfile(prof.userId, prof);
              const slots = await syncEngine.rememberCurrentAccountSession({
                username: prof.username,
                displayName: prof.displayName,
                avatarUrl: prof.avatarUrl,
              });
              set({ savedAccounts: slots });
            } else if (res.status === 'not_found') {
              set({ needsProfileSetup: !cachedProfile });
            } else {
              set((prev) => ({
                userProfile: prev.userProfile ?? res.cachedProfile ?? cachedProfile ?? null,
                needsProfileSetup: false,
              }));
            }
          }),
          syncEngine.loadAccountPreferences?.().then(async (cloudPrefs) => {
            if (cloudPrefs) {
              mergedPrefsFound = true;
              const cloudSavedAt = Number(cloudPrefs.savedAt ?? 0);
              if (!hydratedPrefs || cloudSavedAt >= localSavedAt) {
                applyPreferencesPayload(cloudPrefs);
                void defaultPlatformBridge.preferencesStorage
                  .setItem(USER_PREFS_STORAGE_KEY, JSON.stringify(cloudPrefs))
                  .catch(() => {});
              } else {
                persistPrefsFromStore(true);
              }
              await hydrateAndMergeCloudTaste(cloudPrefs, { skipShelfRebuild: true });
            }
          }),
          get().hydrateSocialAndSubscribe(),
          restoredFavoriteArtists.length === 0
            ? syncEngine.listFavoriteArtists?.().then((favs) => {
                if (favs && favs.length > 0) {
                  recommendationEngine.setFavoriteArtists(favs);
                  set({ favoriteArtists: favs });
                }
              })
            : Promise.resolve(),
        ]);

        if (!mergedPrefsFound) {
          await hydrateAndMergeCloudTaste(null, { skipShelfRebuild: true });
          persistPrefsFromStore(true);
        }
      }

      const syncedNow = activeEditorialMixesState;
      const lockedToday = isDailyEditorialLockedForToday(syncedNow, todayLocalIso);
      if (lockedToday) {
        const baseForToday =
          cachedHome && cachedHome.length > 0 ? cachedHome : get().homeShelves;
        const syncedCachedHome = applySyncedMixesToShelves(baseForToday, syncedNow);
        if (hasHealthyDailyMixes(syncedCachedHome)) {
          await commitShelvesAndSeedPlayer(syncedCachedHome);
          saveCachedHomeShelves(syncedCachedHome, ownerKey);
          return;
        }
      }

      if (!isOnline && hasWarmHome) {
        await commitShelvesAndSeedPlayer(cachedHome!);
        return;
      }

      if (hasWarmHome && cachedHome) {
        const syncedCachedHome = applySyncedMixesToShelves(cachedHome, syncedNow);
        const shelfSig = (shelves: HomeEditorialShelf[]) =>
          shelves
            .map(
              (s) =>
                `${s.id}:${s.tracks?.length ?? 0}:${s.tracks?.[0]?.id ?? ''}:m:${(s.mixes ?? []).map((m) => `${m.id}:${m.tracks?.length ?? 0}`).join(',')}`
            )
            .join('|');
        if (shelfSig(get().homeShelves) !== shelfSig(syncedCachedHome)) {
          await commitShelvesAndSeedPlayer(syncedCachedHome);
        }
        const needsDescubreAlgoUpgrade =
          !syncedNow || (syncedNow.descubre.algoVersion ?? 1) < DESCUBRE_ALGO_VERSION;
        if (lockedToday || (!needsDescubreAlgoUpgrade && isSameLocalDay && hasHealthyDailyMixes(syncedCachedHome))) {
          if (!lockedToday) {
            const stamped = syncEditorialMixesFromShelves(syncedCachedHome, ownerKey, {
              markDescubreScan: true,
            });
            saveCachedHomeShelves(stamped, ownerKey);
          }
          return;
        }
        if (isOnline && isLiveRuntime()) {
          // First run of a new calendar day or incomplete pool: generate once and lock for today
          if (!isVitestEnv()) {
            await waitForLocalApiReady(2500);
          }
          void recommendationEngine
            .buildHomeShelves()
            .then((fresh) => {
              const protectedShelves = mergeProtectedEditorialShelves(
                syncedCachedHome,
                canonicalizeShelves(fresh)
              );
              const syncedShelves = syncEditorialMixesFromShelves(protectedShelves, ownerKey, {
                markDescubreScan: true,
              });
              saveCachedHomeShelves(syncedShelves, ownerKey);
              set({ homeShelves: syncedShelves, homeFeedReady: true });
              if (get().authState.connected) persistPrefsFromStore();
            })
            .catch(() => {});
        }
        return;
      }

      if (isLiveRuntime() && !isVitestEnv()) {
        await waitForLocalApiReady(2500);
      }
      const freshShelves = await recommendationEngine
        .buildHomeShelves()
        .then((built) => {
          const protectedShelves = mergeProtectedEditorialShelves(
            cachedHome,
            canonicalizeShelves(built)
          );
          const syncedShelves = syncEditorialMixesFromShelves(protectedShelves, ownerKey, {
            markDescubreScan: true,
          });
          saveCachedHomeShelves(syncedShelves, ownerKey);
          if (get().authState.connected) persistPrefsFromStore();
          return syncedShelves;
        })
        .catch(() => cachedHome ?? get().homeShelves);
      if (shelfEpoch === homeShelvesBuildEpoch) {
        await commitShelvesAndSeedPlayer(freshShelves);
        if (
          isOnline &&
          isLiveRuntime() &&
          !isVitestEnv() &&
          !isDailyEditorialLockedForToday(activeEditorialMixesState, todayLocalIso) &&
          dailyMixRetryScheduledForDay !== todayLocalIso
        ) {
          dailyMixRetryScheduledForDay = todayLocalIso;
          setTimeout(() => {
            if (isDailyEditorialLockedForToday(activeEditorialMixesState, todayLocalIso)) return;
            syncUserLibraryContextToEngine();
            void recommendationEngine
              .buildHomeShelves()
              .then((retryBuilt) => {
                const retryProtected = mergeProtectedEditorialShelves(
                  get().homeShelves,
                  canonicalizeShelves(retryBuilt)
                );
                const retrySynced = syncEditorialMixesFromShelves(retryProtected, ownerKey, {
                  markDescubreScan: true,
                });
                saveCachedHomeShelves(retrySynced, ownerKey);
                void commitShelvesAndSeedPlayer(retrySynced);
                if (get().authState.connected) persistPrefsFromStore();
              })
              .catch(() => {});
          }, 8000);
        }
      }
    };

    const syncWorkPromise = runCloudAndShelfSync();
    if (isLiveRuntime() && isOnline) {
      if (!hasWarmHome) {
        await Promise.race([
          syncWorkPromise,
          new Promise<void>((resolve) => setTimeout(resolve, hasWarmAccount && hasFreshHomeCache ? 180 : 320)),
        ]);
      }
      void syncWorkPromise.then(() => {
        if (!get().homeFeedReady) {
          set({ homeFeedReady: true });
        }
      });
    } else {
      await syncWorkPromise;
    }

    if (isLiveRuntime() && !get().searchQuery && isOnline) {
      const firstFav = get().favoriteArtists[0]?.artistName;
      const firstLibArtist = libraryStore.getPlaylists()[0]?.tracks[0]?.artists[0]?.name;
      const seedQ =
        firstFav || firstLibArtist || recommendationEngine.getAffinityProfile()[0]?.artistName || 'Cruzzi';
      void musicProvider
        .search(seedQ, 'all')
        .then((bundle) => {
          if (!get().searchQuery && bundle.songs.length > 0) {
            const reranked = recommendationEngine.rerankTracks(bundle.songs);
            set({
              searchResults: { ...bundle, songs: reranked },
              bestResult: recommendationEngine.selectBestResult(seedQ, {
                ...bundle,
                songs: reranked,
              }),
            });
          }
        })
        .catch(() => {});
    }

    applyAmbientPaletteForTrack(get().currentTrack);
    void get().loadLyricsForTrack(get().currentTrack);
    set((prev) => ({
      appReady: true,
      homeFeedReady: prev.homeFeedReady || prev.homeShelves.length > 0 || !isOnline,
    }));
    syncAndroidAutoLibrarySnapshot();
    if (isLiveRuntime() && isOnline) {
      setTimeout(() => {
        void get().refreshExploreDiscovery();
        void get().replenishRecommendedQueue();
        startGlobalJamsWatcher();
      }, 450);
    }

    // Expose native car/media callbacks for Android Auto, CarPlay & OS voice search
    if (typeof window !== 'undefined') {
      (window as any).__pmusicOpenReleaseTrack = async (rawJson: string) => {
        try {
          const payload = JSON.parse(rawJson) as {
            trackId?: string;
            albumId?: string;
            title?: string;
            artist?: string;
            coverUrl?: string;
          };
          const stCur = get();
          const tId = (payload.trackId ?? '').trim();
          const aId = (payload.albumId ?? '').trim();
          const title = (payload.title ?? '').trim();
          const artist = (payload.artist ?? '').trim();

          if (aId && /^\d+$/.test(aId.replace(/^dz_al_/, ''))) {
            const cleanAlId = aId.replace(/^dz_al_/, '');
            const detail = await musicProvider.getAlbum(cleanAlId, undefined, {
              title: title || undefined,
              artist: artist || undefined,
            });
            if (detail?.tracks?.length > 0) {
              const chosen =
                (tId && detail.tracks.find((tr) => tr.id === tId)) || detail.tracks[0]!;
              await stCur.playTrack(chosen, detail.tracks);
              stCur.setNowPlayingOpen(true);
              return;
            }
          }

          if (tId) {
            const cleanTitle = title || 'Nuevo lanzamiento';
            const syntheticTrack: Track = {
              id: tId,
              title: cleanTitle,
              artists: artist ? [{ name: artist }] : [{ name: 'pMusic' }],
              durationSec: 180,
              thumbnailUrl: payload.coverUrl || '',
              isExplicit: false,
              source: 'ytmusic',
            };
            await stCur.playTrack(syntheticTrack, [syntheticTrack]);
            stCur.setNowPlayingOpen(true);
            return;
          }

          const query = [artist, title].filter(Boolean).join(' ').trim();
          if (query) {
            const found = await stCur.searchTracksForPlaylist(query);
            if (found.length > 0) {
              await stCur.playTrack(found[0]!, found);
              stCur.setNowPlayingOpen(true);
            }
          }
        } catch {
          // ignore malformed release notification payload
        }
      };

      // Eagerly register native media action listeners (__pmusicNativeMediaAction) at boot
      getMediaController();
      (window as any).__pmusicSetCarMode = (active: boolean) => {
        get().setCarModeOpen(Boolean(active));
      };
      (window as any).__pmusicPlayFromSearch = (q: string) => {
        void get().playFromVoiceQuery(q);
      };
      (window as any).__pmusicPlayFromMediaId = (mediaId: string) => {
        if (!mediaId) return;
        const stCur = get();
        if (mediaId.startsWith('playlist:')) {
          const plId = mediaId.slice('playlist:'.length);
          const pl = stCur.playlists.find((p) => p.id === plId);
          if (pl && pl.tracks[0]) {
            void stCur.playTrack(pl.tracks[0], pl.tracks);
            return;
          }
          if (!pl) {
            (window as any).__pmusicQueuedPlayFromMediaId = mediaId;
          }
          return;
        }
        const trackId = mediaId.startsWith('track:') ? mediaId.slice('track:'.length) : mediaId;
        const inQueue = stCur.queue.find((t) => t.id === trackId);
        if (inQueue) {
          void stCur.playTrack(inQueue, stCur.queue);
          return;
        }
        const pools: Track[] = [
          ...stCur.likedTracks.map((l) => l.track),
          ...stCur.playHistory.map((h) => h.track),
          ...stCur.homeShelves.flatMap((s) => s.tracks ?? []),
          ...stCur.playlists.flatMap((p) => p.tracks),
        ];
        const found = pools.find((t) => t.id === trackId);
        if (found) {
          const matchingPl = stCur.playlists.find((p) => p.tracks.some((t) => t.id === trackId));
          void stCur.playTrack(
            found,
            matchingPl ? matchingPl.tracks : stCur.homeShelves[0]?.tracks ?? pools.slice(0, 15)
          );
        } else {
          (window as any).__pmusicQueuedPlayFromMediaId = mediaId;
        }
      };

      const queuedMedia = (window as any).__pmusicQueuedMediaAction;
      if (queuedMedia && typeof (window as any).__pmusicNativeMediaAction === 'function') {
        (window as any).__pmusicQueuedMediaAction = null;
        (window as any).__pmusicNativeMediaAction(queuedMedia.action, queuedMedia.seek);
      }
      const queuedSearch = (window as any).__pmusicQueuedPlayFromSearch;
      if (typeof queuedSearch === 'string' && queuedSearch) {
        (window as any).__pmusicQueuedPlayFromSearch = null;
        (window as any).__pmusicPlayFromSearch(queuedSearch);
      }
      const queuedMediaId = (window as any).__pmusicQueuedPlayFromMediaId;
      if (typeof queuedMediaId === 'string' && queuedMediaId) {
        (window as any).__pmusicQueuedPlayFromMediaId = null;
        (window as any).__pmusicPlayFromMediaId(queuedMediaId);
      }
    }

    // Check initial URL query for web OAuth redirect (native listeners stay singleton at module scope)
    if (typeof window !== 'undefined') {
      const href = window.location?.href ?? '';
      if (href.includes('code=') || href.includes('access_token=')) {
        const dispatchOnce = (window as any).__pmusicHandleAuthCallback;
        if (typeof dispatchOnce === 'function') {
          dispatchOnce(href);
        } else {
          void get().handleAuthCallbackUrl(href);
        }
      }
    }

    // Show first-launch onboarding if guest (never prompt login when booted offline)
    const bootedOffline =
      typeof navigator !== 'undefined' && navigator.onLine === false;
    const sessionExpiredOnRestore = Boolean(syncEngine.consumeSessionExpiredFlag?.());
    if (!restoredAuth.connected && !bootedOffline) {
      const isTestEnv =
        Boolean((import.meta as any).vitest) ||
        (import.meta as any).env?.MODE === 'test';
      let dismissed = false;
      try {
        dismissed =
          typeof localStorage !== 'undefined' &&
          localStorage.getItem('pmusic.onboarding.dismissed') === '1';
      } catch {
        dismissed = false;
      }
      if (!isTestEnv && (!dismissed || sessionExpiredOnRestore)) {
        set({ authOnboardingOpen: true });
      }
      if (sessionExpiredOnRestore && !isTestEnv) {
        get().showToast(
          'Tu sesión anterior caducó en este PC. Vuelve a entrar con Google para recuperar tus playlists y amigos.'
        );
      }
    }

    if (!bootedOffline) {
      void syncEngine
        .getGoogleProviderToken()
        .then((tok) => {
          if (tok?.accessToken) {
            currentGdriveAccessToken = tok.accessToken;
            set({ gdriveConnected: true });
          }
          const stNow = get();
          if ((stNow.gdriveFlacEnabled || stNow.streamQuality === 'lossless') && stNow.gdriveFolderId) {
            void get().syncGoogleDriveFlacIndex({ silent: true });
          }
        })
        .catch(() => {});
    } else if (get().gdriveFlacEnabled && get().gdriveFolderId) {
      // Fallback: keep UI responsive offline/guest; index loads once network returns
    }

    if (isDesktopRuntime()) {
      void getDesktopTrayPrefs()
        .then((prefs) => {
          if (prefs) {
            set({
              minimizeToTrayOnClose: prefs.minimizeToTrayOnClose,
              desktopTrackNotifications: prefs.notifyOnTrackChange,
            });
          }
        })
        .catch(() => {});
    }

    const isTestEnvRel =
      Boolean((import.meta as any).vitest) ||
      (import.meta as any).env?.MODE === 'test';
    if (!isTestEnvRel && typeof window !== 'undefined') {
      const persistedRel = loadReleaseNotificationsState();
      syncAndroidReleaseArtists({
        enabled: get().releaseNotificationsEnabled,
        artists: extractPriorityArtists(get().likedTracks, get().playHistory, 15).map((a) => ({
          name: a.name,
          artistId: a.artistId,
        })),
        seenIds: persistedRel.seenIds,
      });
      window.setTimeout(() => {
        void get().checkNewArtistReleases(false);
      }, 6000);
      window.setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        void get().checkNewArtistReleases(false);
      }, 60 * 60_000);
    }
  },

  setActiveTab: (tab) => {
    set((s) => ({
      activeTab: tab,
      activeDetailView: null,
      detailViewHistory: [],
      spotlightOpen: false,
      ...buildNavPatch(s, tab, null),
    }));
    trimOfflineCoversMemory(24);
    if (tab === 'Explorar') {
      const stNow = get();
      if (stNow.exploreSimilarTracks.length === 0) {
        void stNow.refreshExploreDiscovery();
      } else {
        const cachedExplore = readExploreCache();
        if (!cachedExplore || Date.now() - cachedExplore.at >= EXPLORE_CACHE_TTL_MS) {
          void stNow.refreshExploreDiscovery(true);
        }
      }
    }
  },
  setSidebarCollapsed: (collapsed) => {
    set({ sidebarCollapsed: collapsed });
    persistPrefsFromStore();
  },
  setRightPanelOpen: (open) => {
    set({ rightPanelOpen: open });
    persistPrefsFromStore();
  },
  setNowPlayingOpen: (open) => set({ nowPlayingOpen: open }),
  setNowPlayingTab: (tab) => set({ nowPlayingTab: tab }),
  setEqSheetOpen: (open) =>
    set({
      eqSheetOpen: open,
      djPopoverOpen: false,
      ...(open ? { audioPanelTab: 'eq' as const, devicesSheetOpen: false } : {}),
    }),
  setDjPopoverOpen: (open) =>
    set({
      djPopoverOpen: open,
      eqSheetOpen: false,
      ...(open ? { audioPanelTab: 'dj' as const, devicesSheetOpen: false } : {}),
    }),
  setAudioPanelTab: (tab) =>
    set((st) => ({
      audioPanelTab: tab,
      ...(st.eqSheetOpen || st.djPopoverOpen
        ? { eqSheetOpen: tab !== 'dj', djPopoverOpen: tab === 'dj', devicesSheetOpen: false }
        : {}),
    })),
  setCarModeOpen: (open) => set({ carModeOpen: open }),
  setAppHidden: (hidden) => {
    set({ isAppHidden: hidden });
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('pm-app-hidden', hidden);
    }
    if (typeof window !== 'undefined') {
      (window as unknown as { __pmusicAppBackgrounded?: boolean }).__pmusicAppBackgrounded =
        hidden;
      window.dispatchEvent(new Event('pmusic-bg-change'));
    }
    if (hiddenCoverTrimTimer) {
      clearTimeout(hiddenCoverTrimTimer);
      hiddenCoverTrimTimer = null;
    }
    if (hidden) {
      trimBackdropMemoryCaches(true);
      if (typeof setTimeout === 'function') {
        hiddenCoverTrimTimer = setTimeout(() => {
          hiddenCoverTrimTimer = null;
          if (get().isAppHidden) {
            const stHide = get();
            performDeepBackgroundMemoryFlush(
              stHide.currentTrack?.id,
              stHide.queue[stHide.queueIndex + 1]?.id
            );
          }
        }, 2600);
        (hiddenCoverTrimTimer as { unref?: () => void }).unref?.();
      }
    } else {
      audioEngine.recoverAfterAppResume();
      const eng = audioEngine.getState();
      const stNow = get();
      if (
        !eng.isTransitioning &&
        (stNow.outgoingTransitionTrack || stNow.incomingTransitionTrack || stNow.isTransitioning)
      ) {
        set({
          isTransitioning: false,
          outgoingTransitionTrack: null,
          incomingTransitionTrack: null,
          transitionProgress01: 0,
        });
      }
      checkLivePlaybackTriggers(eng);
      applyAmbientPaletteFromCover(get().currentTrack, 0);
    }
  },
  playFromVoiceQuery: async (query) => {
    const clean = query.trim();
    if (!clean) {
      const first =
        get().homeShelves[0]?.tracks?.[0] ??
        get().likedTracks[0]?.track ??
        get().currentTrack;
      if (first) await get().playTrack(first);
      return;
    }
    try {
      const bundle = await musicProvider.search(clean, 'all');
      const hit = bundle.songs[0] ?? get().homeShelves[0]?.tracks?.[0];
      if (hit) {
        await get().playTrack(hit, bundle.songs.length > 0 ? bundle.songs.slice(0, 20) : [hit]);
        get().showToast(`Reproduciendo: ${hit.title}`);
        return;
      }
    } catch {
      // fall back to local search across queue/shelves
    }
    const localPool = [
      ...get().playlists.flatMap((p) => p.tracks),
      ...get().likedTracks.map((l) => l.track),
      ...get().homeShelves.flatMap((s) => s.tracks ?? []),
    ];
    const qLow = clean.toLowerCase();
    const localHit = localPool.find(
      (t) =>
        t.title.toLowerCase().includes(qLow) ||
        t.artists.some((a) => a.name.toLowerCase().includes(qLow))
    );
    if (localHit) {
      await get().playTrack(localHit, localPool.slice(0, 15));
      get().showToast(`Reproduciendo: ${localHit.title}`);
    } else {
      get().showToast(`Sin resultados para "${clean}"`);
    }
  },
  setDevicesSheetOpen: (open) =>
    set({
      devicesSheetOpen: open,
      ...(open ? { eqSheetOpen: false, djPopoverOpen: false } : {}),
    }),
  fetchTrackCredits: async (track) => {
    try {
      const fn = (musicProvider as {
        getTrackCredits?: (
          trackId: string,
          hint?: { title?: string; artist?: string }
        ) => Promise<TrackCredits | null>;
      }).getTrackCredits;
      if (typeof fn === 'function') {
        return await fn.call(musicProvider, track.id, {
          title: track.title,
          artist: track.artists.map((a) => a.name).join(', '),
        });
      }
    } catch {
      // ignore fetch error and fall back in modal
    }
    return null;
  },
  setImportModalOpen: (open) => set({ importModalOpen: open, importError: null }),
  setCreatePlaylistModalOpen: (open) => set({ createPlaylistModalOpen: open }),
  setSettingsOpen: (open) =>
    set((prev) => ({
      settingsOpen: open,
      settingsInitialCategory: open ? prev.settingsInitialCategory : null,
      ...(open
        ? {}
        : {
            mobileHubOpen: prev.settingsReturnToMobileHub ? true : prev.mobileHubOpen,
            settingsReturnToMobileHub: false,
          }),
    })),
  setMobileHubOpen: (open) => set({ mobileHubOpen: open }),
  openSettingsCategory: (cat) =>
    set((prev) => ({
      settingsReturnToMobileHub: prev.mobileHubOpen,
      settingsInitialCategory: cat,
      settingsOpen: true,
    })),
  clearPlayHistory: async () => {
    await recommendationEngine.clearPlayHistory();
    await libraryStore.setPlayHistory([]);
    set({ playHistory: [] });
    get().showToast('Historial de reproducción borrado');
  },
  setSpotlightOpen: (open) => set({ spotlightOpen: open }),

  openArtistDetail: async (artistId, hint) => {
    const canonHint = canonicalizeArtistRefName(artistId, hint?.name ?? '');
    const rawTrim = artistId.trim();
    const cleanId =
      canonHint.id && (rawTrim === '10125390' || !/^\d+$/.test(rawTrim) || canonHint.name === 'Cruzzi')
        ? canonHint.id
        : rawTrim;
    const effectiveHintName = canonHint.name || hint?.name;
    const normKey = `artist:${cleanId.toLowerCase()}`;
    const nameKey = effectiveHintName ? `artist:${effectiveHintName.trim().toLowerCase()}` : null;
    const memCached =
      readClientCache(artistClientCache, normKey) ??
      (nameKey ? readClientCache(artistClientCache, nameKey) : null);
    const persistedCached = !memCached
      ? readPersistedArtistCache(normKey) ?? (nameKey ? readPersistedArtistCache(nameKey) : null)
      : null;

    const prev = get().activeDetailView;
    const seq = ++detailRequestSeq;
    const transitionKey = cleanId || effectiveHintName || 'artist';

    const saveArtistBoth = (detail: ArtistDetail) => {
      writeClientCache(artistClientCache, normKey, detail);
      writeClientCache(artistClientCache, `artist:${detail.artist.id.toLowerCase()}`, detail);
      writeClientCache(artistClientCache, `artist:${detail.artist.name.trim().toLowerCase()}`, detail);
      writePersistedArtistCache(normKey, detail);
      writePersistedArtistCache(`artist:${detail.artist.id.toLowerCase()}`, detail);
      writePersistedArtistCache(`artist:${detail.artist.name.trim().toLowerCase()}`, detail);
      const heroMeta = {
        bannerUrl: sanitizeHeroImgUrl(detail.bannerUrl) ?? sanitizeHeroImgUrl(detail.artist.thumbnailUrl),
        avatarUrl: sanitizeHeroImgUrl(detail.artist.thumbnailUrl),
        subscribersText: detail.artist.subscribersText,
        topSong: detail.topSongs[0],
      };
      set((s) => ({
        artistHeroMetaById: {
          ...s.artistHeroMetaById,
          [cleanId]: heroMeta,
          [detail.artist.id]: heroMeta,
          [detail.artist.name.trim().toLowerCase()]: heroMeta,
        },
      }));
    };

    const isFallbackArtist = (detail: ArtistDetail) =>
      (detail.topSongs.length === 0 &&
        detail.albums.length === 0 &&
        (detail.singles?.length ?? 0) === 0) ||
      Boolean(detail.description?.includes('Escena urbana y tendencias en pMusic')) ||
      (detail.topSongs.length > 0 &&
        detail.topSongs.length <= 5 &&
        detail.topSongs.every((t) => !t.id.startsWith('dz:') && !t.id.startsWith('it_')));

    if (memCached) {
      set((s) => {
        const nextView: ActiveDetailView = { kind: 'artist', data: memCached, isLoading: false, transitionKey };
        return {
          detailViewHistory:
            prev && !(prev.kind === 'artist' && prev.data.artist.id === memCached.artist.id)
              ? [...s.detailViewHistory, prev].slice(-6)
              : s.detailViewHistory,
          activeDetailView: nextView,
          spotlightOpen: false,
          nowPlayingOpen: false,
          ...buildNavPatch(s, s.activeTab, nextView),
        };
      });
      return;
    }

    if (persistedCached) {
      const cachedData = persistedCached.data;
      writeClientCache(artistClientCache, normKey, cachedData);
      set((s) => {
        const nextView: ActiveDetailView = { kind: 'artist', data: cachedData, isLoading: false, transitionKey };
        return {
          detailViewHistory:
            prev && !(prev.kind === 'artist' && prev.data.artist.id === cachedData.artist.id)
              ? [...s.detailViewHistory, prev].slice(-6)
              : s.detailViewHistory,
          activeDetailView: nextView,
          spotlightOpen: false,
          nowPlayingOpen: false,
          ...buildNavPatch(s, s.activeTab, nextView),
        };
      });
      if (Date.now() - persistedCached.at >= DETAIL_STALE_REFRESH_MS && !get().isOfflineNetwork) {
        void musicProvider
          .getArtist(cleanId, undefined, effectiveHintName ? { name: effectiveHintName } : undefined)
          .then((freshData) => {
            if (!isFallbackArtist(freshData)) {
              saveArtistBoth(freshData);
              if (seq === detailRequestSeq) {
                set((s) =>
                  s.activeDetailView?.kind === 'artist'
                    ? {
                        activeDetailView: {
                          kind: 'artist',
                          data: freshData,
                          isLoading: false,
                          transitionKey: s.activeDetailView.transitionKey ?? transitionKey,
                        },
                      }
                    : {}
                );
              }
            }
          })
          .catch(() => {});
      }
      return;
    }

    const displayName =
      effectiveHintName?.trim() ||
      (!/^\d+$/.test(cleanId) && !cleanId.startsWith('UC') ? cleanId : 'Cargando artista…');
    const stNow = get();
    const targetNameNorm = (effectiveHintName ?? displayName).trim().toLowerCase();
    const inMemoryMatchesMap = new Map<string, Track>();
    const collectArtistTracks = (tracks: readonly Track[]) => {
      for (let i = 0; i < tracks.length && inMemoryMatchesMap.size < 10; i++) {
        const tr = tracks[i];
        if (!tr?.id || inMemoryMatchesMap.has(tr.id)) continue;
        const matchesArtist = tr.artists.some(
          (ar) =>
            (ar.id && ar.id === cleanId) ||
            (targetNameNorm && ar.name.trim().toLowerCase() === targetNameNorm)
        );
        if (matchesArtist) inMemoryMatchesMap.set(tr.id, tr);
      }
    };
    collectArtistTracks(stNow.queue);
    if (inMemoryMatchesMap.size < 10) {
      for (const l of stNow.likedTracks) {
        if (inMemoryMatchesMap.size >= 10) break;
        const tr = l.track;
        if (!tr?.id || inMemoryMatchesMap.has(tr.id)) continue;
        if (
          tr.artists.some(
            (ar) =>
              (ar.id && ar.id === cleanId) ||
              (targetNameNorm && ar.name.trim().toLowerCase() === targetNameNorm)
          )
        ) {
          inMemoryMatchesMap.set(tr.id, tr);
        }
      }
    }
    if (inMemoryMatchesMap.size < 10) {
      for (const p of stNow.playlists) {
        collectArtistTracks(p.tracks);
        if (inMemoryMatchesMap.size >= 10) break;
      }
    }
    if (inMemoryMatchesMap.size < 10) {
      for (const h of stNow.playHistory) {
        if (inMemoryMatchesMap.size >= 10) break;
        const tr = h.track;
        if (!tr?.id || inMemoryMatchesMap.has(tr.id)) continue;
        if (
          tr.artists.some(
            (ar) =>
              (ar.id && ar.id === cleanId) ||
              (targetNameNorm && ar.name.trim().toLowerCase() === targetNameNorm)
          )
        ) {
          inMemoryMatchesMap.set(tr.id, tr);
        }
      }
    }
    if (inMemoryMatchesMap.size < 10) {
      for (const sh of stNow.homeShelves) {
        if (sh.tracks) collectArtistTracks(sh.tracks);
        if (inMemoryMatchesMap.size >= 10) break;
        if (sh.mixes) {
          for (const m of sh.mixes) {
            if (m.tracks) collectArtistTracks(m.tracks);
            if (inMemoryMatchesMap.size >= 10) break;
          }
        }
      }
    }
    const optimisticTopSongs = Array.from(inMemoryMatchesMap.values());
    const knownThumb =
      hint?.thumbnailUrl?.trim() ||
      stNow.favoriteArtists.find(
        (fa) =>
          fa.artistId === cleanId ||
          (targetNameNorm && fa.artistName.trim().toLowerCase() === targetNameNorm)
      )?.thumbnailUrl ||
      stNow.searchResults.artists.find(
        (ar) =>
          ar.id === cleanId ||
          (targetNameNorm && ar.name.trim().toLowerCase() === targetNameNorm)
      )?.thumbnailUrl ||
      optimisticTopSongs[0]?.thumbnailUrl ||
      '';

    const optimisticData: ArtistDetail = {
      artist: {
        id: cleanId,
        name: displayName,
        thumbnailUrl: knownThumb,
      },
      bannerUrl: knownThumb || undefined,
      topSongs: optimisticTopSongs,
      albums: [],
      singles: [],
      relatedArtists: [],
    };

    set((s) => {
      const nextView: ActiveDetailView = {
        kind: 'artist',
        data: optimisticData,
        isLoading: true,
        transitionKey,
      };
      return {
        detailViewHistory:
          prev && !(prev.kind === 'artist' && prev.data.artist.id === cleanId)
            ? [...s.detailViewHistory, prev].slice(-6)
            : s.detailViewHistory,
        activeDetailView: nextView,
        spotlightOpen: false,
        nowPlayingOpen: false,
        ...buildNavPatch(s, s.activeTab, nextView),
      };
    });

    let data = await musicProvider.getArtist(
      cleanId,
      undefined,
      effectiveHintName ? { name: effectiveHintName } : undefined
    );
    // Strict identity guard: never render a completely unrelated artist when navigating by name/hint
    if (effectiveHintName?.trim() && !/^\d+$/.test(cleanId)) {
      const normHintCheck = effectiveHintName
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const normGotCheck = (data.artist?.name ?? '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const isCruzAliasPair =
        (normHintCheck === 'cruzzi' || normHintCheck === 'cruz cafune') &&
        (normGotCheck === 'cruzzi' || normGotCheck === 'cruz cafune');
      const hintTokens = normHintCheck.split(' ').filter((w) => w.length >= 2);
      const hasTokenOverlap =
        isCruzAliasPair ||
        normGotCheck === normHintCheck ||
        hintTokens.some((tok) => normGotCheck.includes(tok));
      if (normHintCheck && normGotCheck && !hasTokenOverlap) {
        const retried = await musicProvider
          .getArtist(effectiveHintName.trim(), undefined, { name: effectiveHintName.trim() })
          .catch(() => null);
        const normRetry = (retried?.artist?.name ?? '')
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9\s]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (
          retried &&
          (normRetry === normHintCheck || hintTokens.some((tok) => normRetry.includes(tok)))
        ) {
          data = retried;
        } else {
          data = {
            artist: {
              id: cleanId,
              name: effectiveHintName.trim(),
              thumbnailUrl: knownThumb,
            },
            bannerUrl: knownThumb || undefined,
            description: '',
            topSongs: [],
            appearances: [],
            albums: [],
            singles: [],
            relatedArtists: [],
          };
        }
      }
    }
    if (!isFallbackArtist(data)) {
      saveArtistBoth(data);
      const ownerForPassive = get().authState.connected ? get().authState.userId : null;
      feedPassiveDescubreTracks([...(data.appearances ?? []), ...data.topSongs], ownerForPassive);
    }

    if (seq !== detailRequestSeq) return;
    set((s) => {
      if (s.activeDetailView?.kind !== 'artist') return {};
      const nextView: ActiveDetailView = {
        kind: 'artist',
        data,
        isLoading: false,
        transitionKey: s.activeDetailView.transitionKey ?? transitionKey,
      };
      return {
        activeDetailView: nextView,
        ...replaceCurrentNavEntry(s, s.activeTab, nextView),
      };
    });
    if (!get().isOfflineNetwork && resolveEffectiveStreamQuality(get().streamQuality) !== 'low') {
      for (const tr of (data.topSongs ?? []).slice(0, 1)) {
        get().prefetchTrackStream(tr, true);
      }
    }
  },
  prefetchArtistDetail: (artistId, hint) => {
    if (get().isOfflineNetwork) return;
    const canonHint = canonicalizeArtistRefName(artistId, hint?.name ?? '');
    const rawTrim = artistId.trim();
    const cleanId =
      canonHint.id && (rawTrim === '10125390' || !/^\d+$/.test(rawTrim) || canonHint.name === 'Cruzzi')
        ? canonHint.id
        : rawTrim;
    if (!cleanId) return;
    const effectiveHintName = canonHint.name || hint?.name;
    const normKey = `artist:${cleanId.toLowerCase()}`;
    const nameKey = effectiveHintName ? `artist:${effectiveHintName.trim().toLowerCase()}` : null;
    if (readClientCache(artistClientCache, normKey) || (nameKey && readClientCache(artistClientCache, nameKey))) {
      const mem =
        readClientCache(artistClientCache, normKey) ??
        (nameKey ? readClientCache(artistClientCache, nameKey) : null);
      if (mem) {
        const heroMeta = {
          bannerUrl: sanitizeHeroImgUrl(mem.bannerUrl) ?? sanitizeHeroImgUrl(mem.artist.thumbnailUrl),
          avatarUrl: sanitizeHeroImgUrl(mem.artist.thumbnailUrl),
          subscribersText: mem.artist.subscribersText,
          topSong: mem.topSongs[0],
        };
        const existing = get().artistHeroMetaById[cleanId];
        if (!existing || existing.bannerUrl !== heroMeta.bannerUrl || existing.avatarUrl !== heroMeta.avatarUrl) {
          set((s) => ({
            artistHeroMetaById: {
              ...s.artistHeroMetaById,
              [cleanId]: heroMeta,
              [mem.artist.id]: heroMeta,
              [mem.artist.name.trim().toLowerCase()]: heroMeta,
            },
          }));
        }
      }
      return;
    }
    const persisted =
      readPersistedArtistCache(normKey) ?? (nameKey ? readPersistedArtistCache(nameKey) : null);
    if (persisted && Date.now() - persisted.at < DETAIL_STALE_REFRESH_MS) {
      const pData = persisted.data;
      const heroMeta = {
        bannerUrl: sanitizeHeroImgUrl(pData.bannerUrl) ?? sanitizeHeroImgUrl(pData.artist.thumbnailUrl),
        avatarUrl: sanitizeHeroImgUrl(pData.artist.thumbnailUrl),
        subscribersText: pData.artist.subscribersText,
        topSong: pData.topSongs[0],
      };
      set((s) => ({
        artistHeroMetaById: {
          ...s.artistHeroMetaById,
          [cleanId]: heroMeta,
          [pData.artist.id]: heroMeta,
          [pData.artist.name.trim().toLowerCase()]: heroMeta,
        },
      }));
      return;
    }
    if (inFlightArtistPrefetch.has(normKey)) return;
    inFlightArtistPrefetch.add(normKey);
    void musicProvider
      .getArtist(cleanId, undefined, effectiveHintName ? { name: effectiveHintName } : undefined)
      .then((data) => {
        const isFallback =
          Boolean(data.description?.includes('Escena urbana y tendencias en pMusic')) ||
          (data.topSongs.length > 0 &&
            data.topSongs.length <= 5 &&
            data.topSongs.every((t) => !t.id.startsWith('dz:')));
        if (isFallback) return;
        writeClientCache(artistClientCache, normKey, data);
        writeClientCache(artistClientCache, `artist:${data.artist.id.toLowerCase()}`, data);
        writeClientCache(artistClientCache, `artist:${data.artist.name.trim().toLowerCase()}`, data);
        writePersistedArtistCache(normKey, data);
        writePersistedArtistCache(`artist:${data.artist.id.toLowerCase()}`, data);
        writePersistedArtistCache(`artist:${data.artist.name.trim().toLowerCase()}`, data);
        const heroMeta = {
          bannerUrl: sanitizeHeroImgUrl(data.bannerUrl) ?? sanitizeHeroImgUrl(data.artist.thumbnailUrl),
          avatarUrl: sanitizeHeroImgUrl(data.artist.thumbnailUrl),
          subscribersText: data.artist.subscribersText,
          topSong: data.topSongs[0],
        };
        set((s) => ({
          artistHeroMetaById: {
            ...s.artistHeroMetaById,
            [cleanId]: heroMeta,
            [data.artist.id]: heroMeta,
            [data.artist.name.trim().toLowerCase()]: heroMeta,
          },
        }));
        const heroUrl = optimizeArtworkUrl(data.bannerUrl ?? data.artist.thumbnailUrl, 'banner');
        if (heroUrl && typeof Image !== 'undefined') {
          const pre = new Image();
          pre.decoding = 'async';
          pre.src = heroUrl;
        }
      })
      .catch(() => {})
      .finally(() => {
        inFlightArtistPrefetch.delete(normKey);
      });
  },
  openAlbumDetail: async (albumId, hint) => {
    const cleanId = albumId.trim();
    const normKey = `album:${cleanId.toLowerCase()}`;
    const memCached = readClientCache(albumClientCache, normKey);
    const persistedEntry = !memCached ? readPersistedAlbumCache(normKey) : null;
    const cached = memCached ?? persistedEntry?.data ?? null;
    const prev = get().activeDetailView;
    const seq = ++detailRequestSeq;
    const transitionKey = cleanId || hint?.title || 'album';

    if (cached) {
      writeClientCache(albumClientCache, normKey, cached);
      set((s) => {
        const nextView: ActiveDetailView = { kind: 'album', data: cached, isLoading: false, transitionKey };
        const cachedTrackCount = cached.tracks?.length ?? cached.album.trackCount ?? 0;
        const nextAlbumTrackCounts =
          cachedTrackCount > 0
            ? {
                ...s.albumTrackCountById,
                [cleanId]: cachedTrackCount,
                [cached.album.id]: cachedTrackCount,
              }
            : s.albumTrackCountById;
        return {
          detailViewHistory:
            prev && !(prev.kind === 'album' && prev.data.album.id === cached.album.id)
              ? [...s.detailViewHistory, prev].slice(-6)
              : s.detailViewHistory,
          activeDetailView: nextView,
          albumTrackCountById: nextAlbumTrackCounts,
          spotlightOpen: false,
          nowPlayingOpen: false,
          ...buildNavPatch(s, s.activeTab, nextView),
        };
      });
      if (cached.tracks?.length && !get().isOfflineNetwork && resolveEffectiveStreamQuality(get().streamQuality) !== 'low') {
        for (const tr of cached.tracks.slice(0, 1)) {
          get().prefetchTrackStream(tr, true);
        }
      }
      if (
        persistedEntry &&
        Date.now() - persistedEntry.at >= DETAIL_STALE_REFRESH_MS &&
        !get().isOfflineNetwork
      ) {
        void musicProvider
          .getAlbum(albumId, undefined, hint)
          .then((freshData) => {
            writeClientCache(albumClientCache, normKey, freshData);
            writePersistedAlbumCache(normKey, freshData);
            const freshTrackCount = freshData.tracks?.length ?? freshData.album.trackCount ?? 0;
            if (freshTrackCount > 0) {
              set((s) => ({
                albumTrackCountById: {
                  ...s.albumTrackCountById,
                  [cleanId]: freshTrackCount,
                  [freshData.album.id]: freshTrackCount,
                },
              }));
            }
            if (seq === detailRequestSeq) {
              set((s) =>
                s.activeDetailView?.kind === 'album' && s.activeDetailView.data.album.id === freshData.album.id
                  ? {
                      activeDetailView: {
                        kind: 'album',
                        data: freshData,
                        isLoading: false,
                        transitionKey: s.activeDetailView.transitionKey ?? transitionKey,
                      },
                    }
                  : {}
              );
            }
          })
          .catch(() => {});
      }
      return;
    }

    const stNow = get();
    const knownAlbumMeta =
      stNow.searchResults.albums.find((a) => a.id === cleanId) ??
      stNow.homeShelves
        .flatMap((sh) => sh.albums ?? [])
        .find((a) => a.id === cleanId);
    const optimisticThumb =
      hint?.thumbnailUrl?.trim() || knownAlbumMeta?.thumbnailUrl || '';
    const optimisticAlbum: AlbumDetail = {
      album: {
        id: cleanId,
        title: hint?.title?.trim() || knownAlbumMeta?.title || 'Cargando álbum…',
        artists: hint?.artist
          ? [{ name: hint.artist }]
          : (knownAlbumMeta?.artists ?? []),
        year: knownAlbumMeta?.year,
        thumbnailUrl: optimisticThumb,
      },
      tracks: [],
    };
    set((s) => {
      const nextView: ActiveDetailView = {
        kind: 'album',
        data: optimisticAlbum,
        isLoading: true,
        transitionKey,
      };
      return {
        detailViewHistory:
          prev && !(prev.kind === 'album' && prev.data.album.id === cleanId)
            ? [...s.detailViewHistory, prev].slice(-6)
            : s.detailViewHistory,
        activeDetailView: nextView,
        spotlightOpen: false,
        nowPlayingOpen: false,
        ...buildNavPatch(s, s.activeTab, nextView),
      };
    });

    const data = await musicProvider.getAlbum(albumId, undefined, hint);
    writeClientCache(albumClientCache, normKey, data);
    writePersistedAlbumCache(normKey, data);
    const resolvedTrackCount = data.tracks?.length ?? data.album.trackCount ?? 0;
    if (resolvedTrackCount > 0) {
      set((s) => ({
        albumTrackCountById: {
          ...s.albumTrackCountById,
          [cleanId]: resolvedTrackCount,
          [data.album.id]: resolvedTrackCount,
        },
      }));
    }
    if (seq !== detailRequestSeq) return;
    set((s) => {
      if (s.activeDetailView?.kind !== 'album') return {};
      const nextView: ActiveDetailView = {
        kind: 'album',
        data,
        isLoading: false,
        transitionKey: s.activeDetailView.transitionKey ?? transitionKey,
      };
      return {
        activeDetailView: nextView,
        ...buildNavPatch(s, s.activeTab, nextView),
      };
    });
    if (!get().isOfflineNetwork && resolveEffectiveStreamQuality(get().streamQuality) !== 'low') {
      for (const tr of (data.tracks ?? []).slice(0, 1)) {
        get().prefetchTrackStream(tr, true);
      }
    }
  },
  prefetchAlbumDetail: (albumId, hint) => {
    if (get().isOfflineNetwork) return;
    const cleanId = albumId.trim();
    if (!cleanId) return;
    const normKey = `album:${cleanId.toLowerCase()}`;
    if (readClientCache(albumClientCache, normKey)) return;
    const persisted = readPersistedAlbumCache(normKey);
    if (persisted && Date.now() - persisted.at < DETAIL_STALE_REFRESH_MS) return;
    if (inFlightAlbumPrefetch.has(normKey)) return;
    inFlightAlbumPrefetch.add(normKey);
    void musicProvider
      .getAlbum(cleanId, undefined, hint)
      .then((data) => {
        writeClientCache(albumClientCache, normKey, data);
        writePersistedAlbumCache(normKey, data);
        const prefetchedTrackCount = data.tracks?.length ?? data.album.trackCount ?? 0;
        if (prefetchedTrackCount > 0) {
          set((s) => ({
            albumTrackCountById: {
              ...s.albumTrackCountById,
              [cleanId]: prefetchedTrackCount,
              [data.album.id]: prefetchedTrackCount,
            },
          }));
        }
        const cover = optimizeArtworkUrl(
          data.album.thumbnailUrl || data.tracks[0]?.thumbnailHighUrl || data.tracks[0]?.thumbnailUrl,
          'card'
        );
        if (cover && typeof Image !== 'undefined') {
          const pre = new Image();
          pre.decoding = 'async';
          pre.src = cover;
        }
      })
      .catch(() => {})
      .finally(() => {
        inFlightAlbumPrefetch.delete(normKey);
      });
  },
  openPlaylistDetail: async (playlistId, hint) => {
    const cleanId = playlistId.trim();
    const normKey = `playlist:${cleanId.toLowerCase()}`;
    const cached = readClientCache(playlistClientCache, normKey);
    const prev = get().activeDetailView;
    const seq = ++detailRequestSeq;

    if (cached) {
      set((s) => {
        const nextView: ActiveDetailView = { kind: 'playlist', data: cached, isLoading: false };
        return {
          detailViewHistory:
            prev && !(prev.kind === 'playlist' && prev.data.playlist.id === cached.playlist.id)
              ? [...s.detailViewHistory, prev].slice(-6)
              : s.detailViewHistory,
          activeDetailView: nextView,
          spotlightOpen: false,
          nowPlayingOpen: false,
          ...buildNavPatch(s, s.activeTab, nextView),
        };
      });
      return;
    }

    // Navigate FIRST immediately with lightweight placeholder so click feels instant
    const placeholder: PlaylistDetail = {
      playlist: {
        id: cleanId,
        title: hint?.title || 'Playlist',
        author: hint?.author || 'pMusic',
        trackCount: hint?.trackCount ?? 0,
        thumbnailUrl: hint?.thumbnailUrl || '',
        source: 'mix',
      },
      tracks: [],
    };
    set((s) => {
      const nextView: ActiveDetailView = { kind: 'playlist', data: placeholder, isLoading: true };
      return {
        detailViewHistory:
          prev && !(prev.kind === 'playlist' && prev.data.playlist.id === cleanId)
            ? [...s.detailViewHistory, prev].slice(-6)
            : s.detailViewHistory,
        activeDetailView: nextView,
        spotlightOpen: false,
        nowPlayingOpen: false,
        ...buildNavPatch(s, s.activeTab, nextView),
      };
    });

    try {
      const data = await musicProvider.getPlaylist(cleanId);
      writeClientCache(playlistClientCache, normKey, data);
      if (seq !== detailRequestSeq) return;
      set((s) => {
        if (s.activeDetailView?.kind !== 'playlist' || s.activeDetailView.data.playlist.id !== cleanId) {
          return {};
        }
        const nextView: ActiveDetailView = { kind: 'playlist', data, isLoading: false };
        return {
          activeDetailView: nextView,
          ...buildNavPatch(s, s.activeTab, nextView),
        };
      });
    } catch {
      if (seq !== detailRequestSeq) return;
      set((s) => {
        if (s.activeDetailView?.kind !== 'playlist') return {};
        return {
          activeDetailView: { ...s.activeDetailView, isLoading: false },
        };
      });
    }
  },
  prefetchPlaylistDetail: (playlistId) => {
    if (get().isOfflineNetwork) return;
    const cleanId = playlistId.trim();
    if (!cleanId) return;
    const normKey = `playlist:${cleanId.toLowerCase()}`;
    if (readClientCache(playlistClientCache, normKey)) return;
    if (inFlightPlaylistPrefetch.has(normKey)) return;
    inFlightPlaylistPrefetch.add(normKey);
    void musicProvider
      .getPlaylist(cleanId)
      .then((data) => {
        writeClientCache(playlistClientCache, normKey, data);
      })
      .catch(() => {})
      .finally(() => {
        inFlightPlaylistPrefetch.delete(normKey);
      });
  },
  cancelPrefetchTrackStream: (trackId) => {
    if (!hoverStreamPrefetchTimer) return;
    if (!trackId || hoverStreamPrefetchTrackId === trackId) {
      clearTimeout(hoverStreamPrefetchTimer);
      hoverStreamPrefetchTimer = null;
      hoverStreamPrefetchTrackId = null;
    }
  },
  prefetchTrackStream: (track, immediate = false, disk = false) => {
    if (!track?.id || typeof fetch !== 'function') return;
    const pfKey = disk ? `${track.id}#disk` : track.id;
    const st = get();
    const offlineNow =
      st.isOfflineNetwork || (typeof navigator !== 'undefined' && navigator.onLine === false);
    if (offlineNow) return;
    if (
      st.offlineDownloads[track.id] === 'downloaded' ||
      offlineQualityMapCache[track.id]
    ) {
      return;
    }
    const lastPrefetchedAt = prefetchedStreamMap.get(pfKey);
    if (lastPrefetchedAt && Date.now() - lastPrefetchedAt < STREAM_PREFETCH_TTL_MS) {
      return;
    }
    if (inFlightStreamPrefetch.has(pfKey)) return;

    const triggerPrefetch = () => {
      const curState = get();
      const stillOffline =
        curState.isOfflineNetwork ||
        (typeof navigator !== 'undefined' && navigator.onLine === false);
      if (stillOffline) return;
      if (inFlightStreamPrefetch.has(pfKey)) return;
      inFlightStreamPrefetch.add(pfKey);
      const quality = resolveEffectiveStreamQuality(curState.streamQuality);
      const driveMatch = shouldPreferDriveFlacForQuality(
        curState.streamQuality,
        curState.gdriveFlacEnabled,
        curState.gdriveIndex.length > 0
      )
        ? matchTrackToDriveFlac(track, curState.gdriveIndex)
        : null;
      void Promise.all([
        defaultPlatformBridge.getApiBaseUrl().catch(() => ''),
        defaultPlatformBridge.getAuthHeaders().catch(() => ({} as Record<string, string>)),
      ])
        .then(([resolvedBase, authHeaders]) => {
          let apiBase = resolvedBase;
          if (!apiBase && typeof window !== 'undefined') {
            const nativeBridge = (
              window as unknown as { PMusicNative?: { getStreamBaseUrl?: () => string } }
            ).PMusicNative;
            const nativeBase = nativeBridge?.getStreamBaseUrl?.();
            if (typeof nativeBase === 'string' && nativeBase.startsWith('http://127.0.0.1:')) {
              apiBase = nativeBase;
            }
          }
          const cleanBase = apiBase.replace(/\/+$/, '');
          const token = authHeaders['X-PMusic-Token'] ?? authHeaders['x-pmusic-token'];
          let url: string;
          if (driveMatch) {
            const driveParams = new URLSearchParams();
            if (currentGdriveAccessToken?.trim()) {
              driveParams.set('accessToken', currentGdriveAccessToken.trim());
            } else if (curState.gdriveApiKey.trim()) {
              driveParams.set('apiKey', curState.gdriveApiKey.trim());
            }
            if (token) {
              driveParams.set('token', token);
            }
            if (disk) driveParams.set('disk', '1');
            url = `${cleanBase}/api/drive-prefetch/${encodeURIComponent(
              driveMatch.fileId
            )}?${driveParams.toString()}`;
          } else {
            const artist =
              track.artists
                .slice(0, 3)
                .map((a) => a.name)
                .filter(Boolean)
                .join(', ') || '';
            const duration = Math.round(track.durationSec || 200);
            url = `${cleanBase}/api/stream/prefetch/${encodeURIComponent(
              track.id
            )}?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(
              artist
            )}&duration=${duration}&durationSec=${duration}&quality=${encodeURIComponent(quality)}${
              disk ? '&disk=1' : ''
            }${
              token ? `&token=${encodeURIComponent(token)}` : ''
            }`;
          }
          prefetchedStreamMap.set(pfKey, Date.now());
          if (prefetchedStreamMap.size > 200) {
            const oldest = prefetchedStreamMap.keys().next().value;
            if (oldest !== undefined) prefetchedStreamMap.delete(oldest);
          }
          return fetch(url, { method: 'GET', headers: authHeaders }).catch(() => {});
        })
        .catch(() => {})
        .finally(() => {
          inFlightStreamPrefetch.delete(pfKey);
        });
    };

    if (immediate) {
      triggerPrefetch();
      return;
    }

    if (hoverStreamPrefetchTimer) {
      clearTimeout(hoverStreamPrefetchTimer);
      hoverStreamPrefetchTimer = null;
    }
    hoverStreamPrefetchTrackId = track.id;
    hoverStreamPrefetchTimer = setTimeout(() => {
      hoverStreamPrefetchTimer = null;
      hoverStreamPrefetchTrackId = null;
      triggerPrefetch();
    }, 80);
  },
  openEditorialMixDetail: (playlist, tracks) => {
    const prev = get().activeDetailView;
    const data: PlaylistDetail = { playlist, tracks };
    set((s) => {
      const nextView: ActiveDetailView = { kind: 'playlist', data, isLoading: false };
      return {
        detailViewHistory:
          prev && !(prev.kind === 'playlist' && prev.data.playlist.id === playlist.id)
            ? [...s.detailViewHistory, prev].slice(-6)
            : s.detailViewHistory,
        activeDetailView: nextView,
        spotlightOpen: false,
        nowPlayingOpen: false,
        ...buildNavPatch(s, s.activeTab, nextView),
      };
    });
    if (!get().isOfflineNetwork && resolveEffectiveStreamQuality(get().streamQuality) !== 'low') {
      for (const tr of tracks.slice(0, 1)) {
        get().prefetchTrackStream(tr, true);
      }
    }
  },
  openLocalPlaylistDetail: (playlistId) => {
    const prev = get().activeDetailView;
    const targetPl = get().playlists.find((p) => p.id === playlistId);
    set((s) => {
      const nextView: ActiveDetailView = { kind: 'local_playlist', playlistId };
      return {
        detailViewHistory:
          prev && !(prev.kind === 'local_playlist' && prev.playlistId === playlistId)
            ? [...s.detailViewHistory, prev].slice(-6)
            : s.detailViewHistory,
        activeDetailView: nextView,
        spotlightOpen: false,
        nowPlayingOpen: false,
        ...buildNavPatch(s, s.activeTab, nextView),
      };
    });
    if (targetPl) {
      if (!get().isOfflineNetwork && resolveEffectiveStreamQuality(get().streamQuality) !== 'low') {
        for (const tr of targetPl.tracks.slice(0, 1)) {
          get().prefetchTrackStream(tr, true);
        }
      }
      const singleArtistTracks = targetPl.tracks
        .filter((t) => t.artists.length <= 1 && t.id.startsWith('dz:'))
        .slice(0, 8);
      if (singleArtistTracks.length > 0) {
        setTimeout(() => {
          for (const stTrack of singleArtistTracks) {
            void hydrateTrackContributorsIfNeeded(stTrack);
          }
        }, 280);
      }
    }
  },
  openSharedPlaylistDetail: (sharedId) => {
    const prev = get().activeDetailView;
    const targetShared = get().sharedPlaylists.find((sp) => sp.id === sharedId);
    set((s) => {
      const nextView: ActiveDetailView = { kind: 'shared_playlist', sharedId };
      return {
        detailViewHistory:
          prev && !(prev.kind === 'shared_playlist' && prev.sharedId === sharedId)
            ? [...s.detailViewHistory, prev].slice(-6)
            : s.detailViewHistory,
        activeDetailView: nextView,
        spotlightOpen: false,
        nowPlayingOpen: false,
        ...buildNavPatch(s, s.activeTab, nextView),
      };
    });
    if (targetShared?.tracks?.length && !get().isOfflineNetwork && resolveEffectiveStreamQuality(get().streamQuality) !== 'low') {
      for (const tr of targetShared.tracks.slice(0, 1)) {
        get().prefetchTrackStream(tr, true);
      }
    }
  },
  openFriendPlaylistDetail: (playlist, ownerUsername, ownerDisplayName) => {
    const prev = get().activeDetailView;
    set((s) => {
      const nextView: ActiveDetailView = {
        kind: 'friend_playlist',
        playlist,
        ownerUsername,
        ownerDisplayName,
      };
      return {
        detailViewHistory:
          prev && !(prev.kind === 'friend_playlist' && prev.playlist.id === playlist.id)
            ? [...s.detailViewHistory, prev].slice(-6)
            : s.detailViewHistory,
        activeDetailView: nextView,
        spotlightOpen: false,
        nowPlayingOpen: false,
        ...buildNavPatch(s, s.activeTab, nextView),
      };
    });
  },
  closeDetailView: () => {
    trimOfflineCoversMemory(24);
    set((s) => {
      if (s.detailViewHistory.length > 0) {
        const nextHistory = s.detailViewHistory.slice(0, -1);
        const targetView = s.detailViewHistory[s.detailViewHistory.length - 1] ?? null;
        return {
          activeDetailView: targetView,
          detailViewHistory: nextHistory,
          ...buildNavPatch(s, s.activeTab, targetView),
        };
      }
      return {
        activeDetailView: null,
        detailViewHistory: [],
        ...buildNavPatch(s, s.activeTab, null),
      };
    });
  },
  navigateBack: () => {
    const s = get();
    if (s.navHistoryIndex <= 0) {
      if (s.activeDetailView) get().closeDetailView();
      return;
    }
    const nextIdx = s.navHistoryIndex - 1;
    const entry = s.navHistory[nextIdx];
    if (!entry) return;
    set({
      navHistoryIndex: nextIdx,
      activeTab: entry.tab,
      activeDetailView: entry.detailView,
      canGoBack: nextIdx > 0,
      canGoForward: nextIdx < s.navHistory.length - 1,
      spotlightOpen: false,
      nowPlayingOpen: false,
      selectedTrackIds: [],
      selectedTrackItems: [],
      selectedCollections: [],
      lastSelectedAnchorId: null,
      selectedPlaylistId:
        entry.detailView?.kind === 'local_playlist' ? entry.detailView.playlistId : null,
    });
  },
  navigateForward: () => {
    const s = get();
    if (s.navHistoryIndex >= s.navHistory.length - 1) return;
    const nextIdx = s.navHistoryIndex + 1;
    const entry = s.navHistory[nextIdx];
    if (!entry) return;
    set({
      navHistoryIndex: nextIdx,
      activeTab: entry.tab,
      activeDetailView: entry.detailView,
      canGoBack: nextIdx > 0,
      canGoForward: nextIdx < s.navHistory.length - 1,
      spotlightOpen: false,
      nowPlayingOpen: false,
      selectedTrackIds: [],
      selectedTrackItems: [],
      selectedCollections: [],
      lastSelectedAnchorId: null,
      selectedPlaylistId:
        entry.detailView?.kind === 'local_playlist' ? entry.detailView.playlistId : null,
    });
  },
  selectTrackExplorer: (track, pool, opts) => {
    const st = get();
    const safePool = pool.length > 0 ? pool : [track];
    const poolById = new Map(safePool.map((t) => [t.id, t]));
    poolById.set(track.id, track);

    if (opts?.shift && st.lastSelectedAnchorId) {
      const anchorIdx = safePool.findIndex((t) => t.id === st.lastSelectedAnchorId);
      const targetIdx = safePool.findIndex((t) => t.id === track.id);
      if (anchorIdx >= 0 && targetIdx >= 0) {
        const start = Math.min(anchorIdx, targetIdx);
        const end = Math.max(anchorIdx, targetIdx);
        const sliceTracks = safePool.slice(start, end + 1);
        const mergedIds = opts.ctrl
          ? Array.from(new Set([...st.selectedTrackIds, ...sliceTracks.map((t) => t.id)]))
          : sliceTracks.map((t) => t.id);
        set({
          selectedTrackIds: mergedIds,
          selectedTrackItems: mergedIds
            .map((id) => poolById.get(id) ?? st.selectedTrackItems.find((x) => x.id === id))
            .filter((x): x is Track => Boolean(x)),
          selectedPlaylistId: opts.playlistId ?? st.selectedPlaylistId ?? null,
        });
        return;
      }
    }

    const exists = st.selectedTrackIds.includes(track.id);
    let nextIds: string[];
    if (opts?.ctrl || opts?.shift || st.selectedTrackIds.length > 0) {
      nextIds = exists
        ? st.selectedTrackIds.filter((id) => id !== track.id)
        : [...st.selectedTrackIds, track.id];
    } else {
      nextIds = [track.id];
    }
    set({
      selectedTrackIds: nextIds,
      selectedTrackItems: nextIds
        .map((id) => poolById.get(id) ?? st.selectedTrackItems.find((x) => x.id === id))
        .filter((x): x is Track => Boolean(x)),
      lastSelectedAnchorId: nextIds.length > 0 ? track.id : null,
      selectedPlaylistId: opts?.playlistId ?? st.selectedPlaylistId ?? null,
    });
  },
  selectAllTracks: (pool, playlistId) => {
    const seen = new Set<string>();
    const unique: Track[] = [];
    for (const tr of pool) {
      if (!tr?.id || seen.has(tr.id)) continue;
      seen.add(tr.id);
      unique.push(tr);
    }
    set({
      selectedTrackIds: unique.map((t) => t.id),
      selectedTrackItems: unique,
      lastSelectedAnchorId: unique[0]?.id ?? null,
      selectedPlaylistId: playlistId ?? null,
    });
  },
  setTrackSelectionBatch: (tracks, playlistId, collections) => {
    const seen = new Set<string>();
    const unique: Track[] = [];
    for (const tr of tracks) {
      if (!tr?.id || seen.has(tr.id)) continue;
      seen.add(tr.id);
      unique.push(tr);
    }
    const seenCols = new Set<string>();
    const uniqueCols: SelectableCollectionItem[] = [];
    for (const col of collections ?? []) {
      if (!col?.key || seenCols.has(col.key)) continue;
      seenCols.add(col.key);
      uniqueCols.push(col);
    }
    const curIds = get().selectedTrackIds;
    const curColKeys = get().selectedCollections.map((c) => c.key);
    if (
      curIds.length === unique.length &&
      unique.every((t, idx) => curIds[idx] === t.id) &&
      curColKeys.length === uniqueCols.length &&
      uniqueCols.every((c, idx) => curColKeys[idx] === c.key)
    ) {
      return;
    }
    set({
      selectedTrackIds: unique.map((t) => t.id),
      selectedTrackItems: unique,
      selectedCollections: uniqueCols,
      lastSelectedAnchorId: unique[0]?.id ?? null,
      selectedPlaylistId:
        playlistId !== undefined ? playlistId : get().selectedPlaylistId ?? null,
    });
  },
  resolveCollectionTracks: async (col) => {
    const st = get();
    if (col.tracks && col.tracks.length > 0) return col.tracks;
    if (col.kind === 'local_playlist') {
      const found = st.playlists.find((pl) => pl.id === col.id);
      return found?.tracks ?? [];
    }
    if (col.kind === 'album') {
      const normKey = `album:${col.id.trim().toLowerCase()}`;
      const cached =
        readClientCache(albumClientCache, normKey) ?? readPersistedAlbumCache(normKey)?.data;
      if (cached?.tracks?.length) return cached.tracks;
      const detail = await musicProvider.getAlbum(col.id, undefined, {
        title: col.title,
        artist: col.artist,
      });
      writeClientCache(albumClientCache, normKey, detail);
      writePersistedAlbumCache(normKey, detail);
      return detail.tracks ?? [];
    }
    if (col.kind === 'playlist') {
      const cleanId = col.id.trim();
      const normKey = `playlist:${cleanId.toLowerCase()}`;
      const cached = readClientCache(playlistClientCache, normKey);
      if (cached?.tracks?.length) return cached.tracks;
      const detail = await musicProvider.getPlaylist(cleanId);
      writeClientCache(playlistClientCache, normKey, detail);
      return detail.tracks ?? [];
    }
    return [];
  },
  resolveSelectedTracks: async () => {
    const st = get();
    const resolved: Track[] = [];
    const seen = new Set<string>();
    const pushTrack = (tr: Track | undefined | null) => {
      if (!tr?.id || seen.has(tr.id)) return;
      seen.add(tr.id);
      resolved.push(tr);
    };

    for (const tr of st.selectedTrackItems) {
      pushTrack(tr);
    }

    const cols = st.selectedCollections;
    if (cols.length === 0) return resolved;

    const fetched = await Promise.allSettled(
      cols.map((col) => st.resolveCollectionTracks(col))
    );

    for (const res of fetched) {
      if (res.status === 'fulfilled') {
        for (const tr of res.value) {
          pushTrack(tr);
        }
      }
    }
    return resolved;
  },
  clearTrackSelection: () => {
    if (get().selectedTrackIds.length === 0 && get().selectedCollections.length === 0) return;
    set({
      selectedTrackIds: [],
      selectedTrackItems: [],
      selectedCollections: [],
      lastSelectedAnchorId: null,
      selectedPlaylistId: null,
    });
  },

  showToast: (message) => {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    set({ toastMessage: message });
    toastTimer = setTimeout(() => {
      toastTimer = null;
      set({ toastMessage: null });
    }, 2600);
  },

  openTrackMenu: (track, x, y, playlistId) => {
    set({ trackMenu: { track, x, y, playlistId }, collectionMenu: null, playlistContextMenu: null });
  },

  closeTrackMenu: () => set({ trackMenu: null }),

  openCollectionMenu: (collection, x, y) => {
    set({ collectionMenu: { collection, x, y }, trackMenu: null, playlistContextMenu: null });
  },

  closeCollectionMenu: () => set({ collectionMenu: null }),

  playTrack: async (rawTrack, newQueue, startSec, direction = 'next', opts) => {
    recapNeedsTrackReloadOnPlay = false;
    const requestedTrack = canonicalizeTrackArtists(rawTrack);
    ensureAudioEngineBindings();
    cancelPlaybackLoadWatchdog();
    if (queuePrefetchDelayTimer) {
      clearTimeout(queuePrefetchDelayTimer);
      queuePrefetchDelayTimer = null;
    }
    if (seekAutoTriggerTimer) {
      clearTimeout(seekAutoTriggerTimer);
      seekAutoTriggerTimer = null;
    }
    const mySwitchEpoch = ++manualSwitchEpoch;
    const myUpgradeEpoch = ++fastUpgradeEpoch;
    if (!opts?.isAutoErrorSkip) {
      consecutivePlaybackErrors = 0;
      pendingLoadFailureSkipContext = null;
    }
    if (!opts?.isAutoAdvance) {
      ++autoAdvanceEpoch;
      autoAdvanceInFlight = false;
    }
    manualTrackSwitchInFlight = true;
    try {
      const st = get();
      const offlineNow =
        st.isOfflineNetwork || (typeof navigator !== 'undefined' && navigator.onLine === false);
      let track = requestedTrack;
      if (offlineNow) {
        let hasOfflineAudio = st.offlineDownloads[track.id] === 'downloaded';
        if (!hasOfflineAudio) {
          const directUrl = await defaultPlatformBridge.offlineStorage.getAudioUrl(track.id);
          hasOfflineAudio = Boolean(directUrl);
        }
        if (!hasOfflineAudio) {
          const pool = newQueue && newQueue.length > 0 ? newQueue : st.queue;
          const rawAvailable = pool.find((t) => st.offlineDownloads[t.id] === 'downloaded');
          const firstAvailable = rawAvailable ? canonicalizeTrackArtists(rawAvailable) : undefined;
          if (firstAvailable && newQueue && newQueue.length > 1) {
            if (!st.isRecapPlayback) {
              st.showToast(`Sin conexión: saltando a «${firstAvailable.title}»`);
            }
            track = firstAvailable;
          } else {
            if (!st.isRecapPlayback) {
              st.showToast('Sin conexión: esta canción no está descargada');
            }
            return;
          }
        }
      }

      const isAlreadyOffline = Boolean(
        offlineQualityMapCache[track.id] || st.offlineDownloads[track.id] === 'downloaded'
      );
      const useFastStart = Boolean(
        st.fastStartMode && !offlineNow && !isAlreadyOffline && st.streamQuality !== 'low'
      );
      fastUpgradeInFlightTrackId = useFastStart && isLiveRuntime() ? track.id : null;
      fastStartOverrideForTrack = useFastStart
        ? { trackId: track.id, quality: 'low', skipDrive: true }
        : null;
      if (!st.isRecapPlayback) {
        recordSessionPlayedTrack(track);
        const isSuppressedExitTrack =
          Boolean(suppressNextWrappedListenTrackId) &&
          st.currentTrack?.id === suppressNextWrappedListenTrackId;
        suppressNextWrappedListenTrackId = '';
        if (
          !isSuppressedExitTrack &&
          st.currentTrack &&
          st.currentTrack.id !== track.id &&
          st.positionSec >= 30
        ) {
          recordWrappedListenIfEligible(
            st.currentTrack,
            st.positionSec,
            st.activeTab.toLowerCase(),
            false
          );
        }
      } else {
        suppressNextWrappedListenTrackId = '';
      }
      track = canonicalizeTrackArtists(track);
      const hasNewQueue = Boolean(newQueue && newQueue.length > 0);
      const sourceQueue = hasNewQueue ? newQueue! : st.queue;
      const rawQueue =
        sourceQueue.length <= 250
          ? sourceQueue.map(canonicalizeTrackArtists)
          : sourceQueue;
      let queue = rawQueue === st.queue ? st.queue : [...rawQueue];
      let unshuffledQueue = hasNewQueue
        ? rawQueue.length <= 250
          ? [...rawQueue]
          : rawQueue
        : st.unshuffledQueue;
      let nextShuffleEnabled = st.alwaysShuffle ? true : st.shuffleEnabled;

      if (
        !opts?.preserveQueueOrder &&
        nextShuffleEnabled &&
        queue.length > 1 &&
        (hasNewQueue || (st.alwaysShuffle && !st.shuffleEnabled))
      ) {
        const others: Track[] = [];
        for (let i = 0; i < queue.length; i++) {
          const item = queue[i]!;
          if (item.id !== track.id) others.push(item);
        }
        unshuffledQueue = hasNewQueue
          ? rawQueue.length <= 250
            ? [...rawQueue]
            : rawQueue
          : st.unshuffledQueue.length > 0
            ? st.unshuffledQueue
            : [...queue];
        queue = [track, ...diversifyAndShuffleTracks(others)];
      }

      let idx = queue.findIndex((t) => t.id === track.id);
      if (idx === -1) {
        queue = [track, ...queue];
        idx = 0;
      } else if (queue[idx] !== track) {
        if (queue === st.queue) queue = [...queue];
        queue[idx] = track;
      }

      const rawUserQueueCount =
        pendingNextUserQueueCount !== null
          ? pendingNextUserQueueCount
          : hasNewQueue
            ? 0
            : st.userQueueCount;
      pendingNextUserQueueCount = null;
      const nextUserQueueCount = Math.max(
        0,
        Math.min(rawUserQueueCount, Math.max(0, queue.length - idx - 1))
      );

      const analysis = st.trackAnalyses[track.id];
      const savedTrim = st.trackTrimById[track.id];
      const savedStart =
        savedTrim?.startSec &&
        savedTrim.startSec > 0.5 &&
        (track.durationSec <= 0 || savedTrim.startSec < track.durationSec - 2.5)
          ? savedTrim.startSec
          : 0;
      const effectiveStartSec =
        startSec !== undefined && startSec > 0
          ? startSec
          : startSec === 0
            ? savedStart
            : st.djMode.enabled && st.djMode.style === 'quick' && analysis
              ? Math.max(0, analysis.primaryDropSec - 4)
              : savedStart;

      const trackMetaKey = normalizeTrackMetaKey(track);
      set({
        abLoop: st.abLoop?.trackId === track.id ? st.abLoop : null,
        currentTrack: track,
        lastTrackDirection: direction,
        queue,
        userQueueCount: nextUserQueueCount,
        unshuffledQueue,
        shuffleEnabled: nextShuffleEnabled,
        queueIndex: idx,
        recommendedQueue: st.recommendedQueue.filter(
          (t) => t.id !== track.id && normalizeTrackMetaKey(t) !== trackMetaKey
        ),
        positionSec: effectiveStartSec,
        durationSec: track.durationSec,
        isPlaying: true,
        activeTransitionPlan: null,
        currentLyrics: null,
        activeLyricIndex: -1,
        lyricsUserScrolled: false,
        currentAudioQuality: (() => {
          const offlineMeta = offlineQualityMapCache[track.id];
          if (offlineMeta) return offlineMeta;
          if (useFastStart) {
            return standardQualityInfoForPref('low', false);
          }
          const liveIdx = st.gdriveIndex.length > 0 ? st.gdriveIndex : currentGdriveIndex;
          const liveQual = st.streamQuality;
          if (
            !offlineNow &&
            liveIdx.length > 0 &&
            shouldPreferDriveFlacForQuality(liveQual, st.gdriveFlacEnabled, true)
          ) {
            const gMatch = matchTrackToDriveFlac(track, liveIdx);
            if (gMatch) {
              const flacInfo = buildDriveFlacQualityInfo(gMatch, false);
              resolvedTrackQualityById.set(track.id, flacInfo);
              return flacInfo;
            }
          }
          const cachedQual = resolvedTrackQualityById.get(track.id);
          if (cachedQual) return cachedQual;
          return standardQualityInfoForPref(resolveEffectiveStreamQuality(liveQual), false);
        })(),
      });

      hasUserPlayedThisSession = true;
      lastDiskPlaybackSaveAtMs = Date.now();
      djPreloadedKey = '';
      suppressedAutoTransitionTrackId = null;
      lastObservedPlayback = { trackId: track.id, posSec: effectiveStartSec };
      const runNonCriticalPreAudio = () => {
        writeLastPlaybackSnapshot(track, effectiveStartSec, queue, idx, {
          userInitiated: true,
          persistToDisk: true,
        });
        persistPrefsFromStore();
        applyAmbientPaletteForTrack(track);
        const upcomingTrack = queue[idx + 1];
        if (upcomingTrack && upcomingTrack.id !== track.id) {
          prefetchAmbientPaletteFromCover(
            upcomingTrack.thumbnailUrl || upcomingTrack.thumbnailHighUrl
          );
        }
      };
      if (isLiveRuntime() && !isVitestEnv()) {
        setTimeout(runNonCriticalPreAudio, 0);
      } else {
        runNonCriticalPreAudio();
      }
      audioEngine.setPlaybackRate(get().playbackRate, get().preservesPitch);
      if (!st.isRecapPlayback) {
        armPlaybackLoadWatchdog(track, effectiveStartSec, opts?.loadTimeoutMs);
      }
      const loadPlayPromise =
        opts?.loadTimeoutMs !== undefined
          ? audioEngine.loadAndPlay(track, effectiveStartSec, opts.loadTimeoutMs)
          : audioEngine.loadAndPlay(track, effectiveStartSec);
      void get().loadLyricsForTrack(track);
      const isInitFlac = isFlacQualityInfo(get().currentAudioQuality);
      audioEngine.setNormalization(
        get().audioNormalization,
        normTargetToDb(get().normalizationTarget),
        getVerifiedTrackLoudnessDb(analysis),
        { isFlac: isInitFlac }
      );
      if (!analysis) {
        void djPlanner
          .analyzeTrack(track.id, null, track.durationSec)
          .then((ana) => {
            set((prev) => ({
              trackAnalyses: { ...prev.trackAnalyses, [track.id]: ana },
            }));
            const curSt = get();
            const verifiedDb = getVerifiedTrackLoudnessDb(ana);
            if (curSt.currentTrack?.id === track.id && verifiedDb !== undefined) {
              audioEngine.setNormalization(
                curSt.audioNormalization,
                normTargetToDb(curSt.normalizationTarget),
                verifiedDb,
                { isFlac: isFlacQualityInfo(curSt.currentAudioQuality) }
              );
            }
          })
          .catch(() => {});
      }
      await loadPlayPromise;
      if (fastStartOverrideForTrack?.trackId === track.id) {
        fastStartOverrideForTrack = null;
      }
      if (useFastStart && isLiveRuntime()) {
        const runProgressiveQualityUpgrade = async (targetTrack: Track, epoch: number) => {
          const isStillValid = () => {
            const cur = get();
            return (
              epoch === fastUpgradeEpoch &&
              cur.currentTrack?.id === targetTrack.id &&
              cur.isPlaying &&
              cur.fastStartMode
            );
          };
          fastUpgradeInFlightTrackId = targetTrack.id;
          try {
            // Let the fast ECO stream start playing smoothly before upgrading Deck B
            for (let waitStep = 0; waitStep < 6; waitStep++) {
              if (!isStillValid()) return;
              const liveNow = audioEngine.getLivePositionSec();
              if (liveNow > 0.15) break;
              await new Promise((r) => setTimeout(r, 150));
            }
            if (!isStillValid()) return;

            const curSt = get();
            const targetPref = curSt.streamQuality;
            if (targetPref === 'low') return;

            const liveIndex =
              curSt.gdriveIndex.length > 0 ? curSt.gdriveIndex : currentGdriveIndex;
            const shouldTryFlac =
              shouldPreferDriveFlacForQuality(
                targetPref,
                curSt.gdriveFlacEnabled,
                liveIndex.length > 0
              ) &&
              (liveIndex.length > 0 || Boolean(curSt.gdriveFolderId));
            const knownFlacMatch = shouldTryFlac
              ? matchTrackToDriveFlac(targetTrack, liveIndex)
              : null;

            const attemptFlacUpgrade = async (): Promise<boolean> => {
              const flacUrl = await resolveTrackStreamUrl(targetTrack, undefined, {
                skipOffline: true,
                skipDrive: false,
                skipQualityStateUpdate: true,
              });
              if (!isStillValid()) return false;
              if (!flacUrl.includes('/api/drive-stream/')) return false;
              if (isAndroidAppAssetsHost()) {
                try {
                  const probe = await fetch(flacUrl, {
                    method: 'GET',
                    headers: { Range: 'bytes=0-4095' },
                  });
                  const pct = (probe.headers.get('content-type') ?? '').toLowerCase();
                  if (!probe.ok || pct.includes('text/html') || pct.includes('application/json')) {
                    return false;
                  }
                } catch {
                  return false;
                }
                if (!isStillValid()) return false;
              }
              const livePosFlac = audioEngine.getLivePositionSec();
              const swappedFlac = await audioEngine.reloadCurrentTrackSeamless(
                targetTrack,
                livePosFlac,
                true,
                flacUrl
              );
              if (swappedFlac && isStillValid()) {
                const stAfterSwap = get();
                const idxNow =
                  stAfterSwap.gdriveIndex.length > 0
                    ? stAfterSwap.gdriveIndex
                    : currentGdriveIndex;
                const match = matchTrackToDriveFlac(targetTrack, idxNow);
                const flacInfo: AudioPlaybackQualityInfo = match
                  ? buildDriveFlacQualityInfo(match, false)
                  : {
                      tier: 'lossless',
                      codec: 'FLAC',
                      bitrateKbps: 980,
                      sampleRateHz: 44_100,
                      bitDepth: 16,
                      source: 'gdrive_flac',
                      isOffline: false,
                    };
                recordResolvedTrackQuality(targetTrack.id, flacInfo);
                void fetchAndApplyStreamLoudnessMeta(targetTrack, true);
                return true;
              }
              return false;
            };

            // Direct ECO -> Drive FLAC upgrade when match is already indexed
            if (knownFlacMatch) {
              const upgradedDirectFlac = await attemptFlacUpgrade();
              if (upgradedDirectFlac || !isStillValid()) return;
            }

            const stepQuality: ConcreteStreamQuality =
              targetPref === 'medium'
                ? 'medium'
                : targetPref === 'auto'
                  ? resolveEffectiveStreamQuality('auto')
                  : 'high';

            if (stepQuality !== 'low') {
              const stepUrl = await resolveTrackStreamUrl(targetTrack, stepQuality, {
                skipOffline: true,
                skipDrive: true,
                skipQualityStateUpdate: true,
              });
              if (!isStillValid()) return;
              const livePos = audioEngine.getLivePositionSec();
              const swappedStep = await audioEngine.reloadCurrentTrackSeamless(
                targetTrack,
                livePos,
                true,
                stepUrl
              );
              if (swappedStep && isStillValid()) {
                recordResolvedTrackQuality(
                  targetTrack.id,
                  standardQualityInfoForPref(stepQuality, false)
                );
                void fetchAndApplyStreamLoudnessMeta(targetTrack, false);
              }
            }

            if (shouldTryFlac && !knownFlacMatch && isStillValid()) {
              await attemptFlacUpgrade();
            }
          } catch {
            // Keep fast stream active seamlessly if background upgrade fails
          } finally {
            if (fastUpgradeInFlightTrackId === targetTrack.id) {
              fastUpgradeInFlightTrackId = null;
              djPreloadedKey = '';
            }
          }
        };
        void runProgressiveQualityUpgrade(track, myUpgradeEpoch);
      }
      const finalIsFlac = isFlacQualityInfo(get().currentAudioQuality);
      if (!offlineNow && !finalIsFlac) {
        void fetchAndApplyStreamLoudnessMeta(track, finalIsFlac);
      }
      void analyzeTrackAudioInBackground(track);

      const runPostPlaySideEffects = () => {
        if (get().currentTrack?.id !== track.id) return;
        // Lazy full-credits contributor hydration & presence only when online (and not in Recap preview)
        if (!offlineNow && !get().isRecapPlayback) {
          void hydrateTrackContributorsIfNeeded(track);
        }

        if (!offlineNow && !get().isRecapPlayback) {
          void syncEngine.updatePresence({
            is_active: true,
            is_playing: true,
            track_title: `${track.title} — ${track.artists.map((a) => a.name).join(', ')}`,
          });
          persistActivePlaybackSession(true);
        }
        syncDiscordPresenceState();
        syncAndroidWidgetRecents();
        broadcastHostJamState({ forceSeek: true });

        if (
          isLiveRuntime() &&
          !offlineNow &&
          !get().isRecapPlayback &&
          resolveEffectiveStreamQuality(get().streamQuality) !== 'low' &&
          (get().recommendedQueue.length < 5 || (newQueue && newQueue.length === 1))
        ) {
          void get().replenishRecommendedQueue(Boolean(newQueue && newQueue.length === 1));
        }
        const nextCandidate = getUpcomingDjTarget(get())?.track;
        if (
          nextCandidate &&
          nextCandidate.id !== track.id &&
          !useFastStart &&
          fastUpgradeInFlightTrackId !== track.id &&
          resolveEffectiveStreamQuality(get().streamQuality) !== 'low'
        ) {
          preloadTrackCoverArt(nextCandidate);
          void analyzeTrackAudioInBackground(nextCandidate);
          const existingNextAna = get().trackAnalyses[nextCandidate.id];
          if (existingNextAna) {
            const nextCueIn =
              st.djMode.enabled && st.djMode.style === 'quick'
                ? Math.max(1, Math.round(existingNextAna.primaryDropSec - 4))
                : 0;
            void audioEngine.preloadNextDeck(nextCandidate, nextCueIn);
          } else {
            void djPlanner
              .analyzeTrack(nextCandidate.id, null, nextCandidate.durationSec)
              .then((nextAna) => {
                const nextCueIn =
                  st.djMode.enabled && st.djMode.style === 'quick'
                    ? Math.max(1, Math.round(nextAna.primaryDropSec - 4))
                    : 0;
                void audioEngine.preloadNextDeck(nextCandidate, nextCueIn);
              })
              .catch(() => {
                void audioEngine.preloadNextDeck(nextCandidate, 0);
              });
          }
        }
        if (
          !offlineNow &&
          !get().isRecapPlayback &&
          resolveEffectiveStreamQuality(get().streamQuality) !== 'low'
        ) {
          const stAfterPlay = get();
          const upcomingToWarm: Track[] = [];
          for (let offset = 1; offset <= 2; offset++) {
            const qTrack = stAfterPlay.queue[stAfterPlay.queueIndex + offset] ?? null;
            if (qTrack && qTrack.id !== track.id && !upcomingToWarm.some((u) => u.id === qTrack.id)) {
              upcomingToWarm.push(qTrack);
            }
          }
          if (upcomingToWarm.length < 2 && stAfterPlay.recommendedQueue.length > 0) {
            for (const recT of stAfterPlay.recommendedQueue) {
              if (upcomingToWarm.length >= 2) break;
              if (recT.id !== track.id && !upcomingToWarm.some((u) => u.id === recT.id)) {
                upcomingToWarm.push(recT);
              }
            }
          }
          const dispatchUpcomingPrefetch = () => {
            if (get().currentTrack?.id !== track.id) return;
            for (const up of upcomingToWarm) {
              stAfterPlay.prefetchTrackStream(up, true, true);
            }
          };
          if (isLiveRuntime() && !isVitestEnv()) {
            if (queuePrefetchDelayTimer) {
              clearTimeout(queuePrefetchDelayTimer);
            }
            queuePrefetchDelayTimer = setTimeout(() => {
              queuePrefetchDelayTimer = null;
              dispatchUpcomingPrefetch();
            }, 250);
            (queuePrefetchDelayTimer as { unref?: () => void }).unref?.();
          } else {
            dispatchUpcomingPrefetch();
          }
        }
        void recomputeActiveDjPlan();
      };
      if (isLiveRuntime() && !isVitestEnv()) {
        setTimeout(runPostPlaySideEffects, 0);
      } else {
        runPostPlaySideEffects();
      }
    } finally {
      if (mySwitchEpoch === manualSwitchEpoch) {
        manualTrackSwitchInFlight = false;
      }
    }
  },

  playCollection: async (rawTracks, options) => {
    const validRaw = rawTracks.filter((t) => Boolean(t?.id));
    if (validRaw.length === 0) return;
    const tracks = validRaw.length <= 250 ? validRaw.map(canonicalizeTrackArtists) : validRaw;
    if (options?.isPlaylist) {
      activePlaylistExcludedIds.clear();
      activePlaylistExcludedKeys.clear();
      const idCap = Math.min(tracks.length, 20000);
      const keyCap = Math.min(tracks.length, 500);
      for (let i = 0; i < idCap; i++) {
        const t = tracks[i]!;
        activePlaylistExcludedIds.add(t.id);
        if (i < keyCap) {
          const mk = normalizeTrackMetaKey(t);
          if (mk !== '::') activePlaylistExcludedKeys.add(mk);
        }
      }
    }
    const st = get();
    const useShuffle = Boolean(options?.forceShuffle || st.shuffleEnabled || st.alwaysShuffle);
    let chosenIdx = options?.startIndex ?? 0;
    if (useShuffle && options?.startIndex === undefined && tracks.length > 1) {
      chosenIdx = Math.floor(Math.random() * tracks.length);
    }
    chosenIdx = Math.max(0, Math.min(tracks.length - 1, chosenIdx));
    const picked = tracks[chosenIdx]!;
    if (options?.forceShuffle && !st.shuffleEnabled) {
      set({ shuffleEnabled: true });
    }
    await get().playTrack(picked, tracks, undefined, 'next');
    if (options?.forceShuffle || useShuffle) {
      persistPrefsFromStore();
    }
  },

  togglePlayPause: async () => {
    const preSt = get();
    if (preSt.activeJamRole === 'guest' && preSt.activeJamSession?.active) {
      if (preSt.activeJamSession.allowGuestPlaybackControls) {
        const guestNick = getOwnAdderIdentity().displayName;
        const nextPlaying = !preSt.isPlaying;
        const op: 'play' | 'pause' = nextPlaying ? 'play' : 'pause';
        guestPendingOpGuard = { expectedPlaying: nextPlaying, untilMs: Date.now() + 2600 };
        const cmdId = sendGuestJamBroadcastCmd(op);
        void submitPublicJamPlaybackOp(
          preSt.activeJamSession.code,
          guestNick,
          op,
          undefined,
          `__cmd__${cmdId}`
        ).catch(() => {});
        set({
          isPlaying: preSt.jamGuestAudioMode === 'host_only' ? false : nextPlaying,
          activeJamSession: { ...preSt.activeJamSession, isPlaying: nextPlaying },
        });
        if (preSt.jamGuestAudioMode === 'local_and_host') {
          try {
            ensureAudioEngineBindings();
            const hasLoadedSrc =
              typeof document !== 'undefined' &&
              Array.from(document.querySelectorAll('audio')).some((a) => Boolean(a.src));
            if (nextPlaying) {
              if (!hasLoadedSrc && typeof document !== 'undefined') {
                await audioEngine.loadAndPlay(preSt.currentTrack, preSt.positionSec);
              } else {
                await audioEngine.play();
              }
            } else {
              audioEngine.pause();
            }
          } catch {
            // ignore
          }
        }
        return;
      }
      preSt.showToast('Solo el jefe de la Jam controla la reproducción');
      return;
    }
    ensureAudioEngineBindings();
    const st = get();
    if (st.isPlaying) {
      cancelPlaybackLoadWatchdog();
      const livePos = audioEngine.getLivePositionSec();
      const dur = audioEngine.getState().durationSec || st.durationSec;
      const clampedLivePos =
        dur > 0 ? Math.max(0, Math.min(dur, livePos || st.positionSec)) : livePos || st.positionSec;
      const lyrics = st.currentLyrics;
      const liveLyricIdx =
        lyrics && lyrics.status === 'synced'
          ? lrcParser.findActiveLineIndex(lyrics.lines, clampedLivePos * 1000)
          : st.activeLyricIndex;
      audioEngine.pause();
      writeLastPlaybackSnapshot(st.currentTrack, clampedLivePos, st.queue, st.queueIndex, {
        userInitiated: hasUserPlayedThisSession || !isFallbackDefaultTrack(st.currentTrack),
        persistToDisk: true,
      });
      set({
        isPlaying: false,
        isBuffering: false,
        positionSec: clampedLivePos,
        activeLyricIndex: liveLyricIdx,
      });
      void syncEngine.updatePresence({ is_playing: false });
      syncDiscordPresenceState();
      syncAndroidWidgetRecents();
      broadcastHostJamState();
    } else {
      consecutivePlaybackErrors = 0;
      const snapshots =
        typeof document !== 'undefined'
          ? Array.from(document.querySelectorAll('audio'))
          : [];
      const hasLoadedSrc = snapshots.some((a) => Boolean(a.src));
      if (!hasLoadedSrc || recapNeedsTrackReloadOnPlay) {
        recapNeedsTrackReloadOnPlay = false;
        await st.playTrack(st.currentTrack, st.queue, st.positionSec);
      } else {
        if (!audioEngine.isActiveLoadPlaybackConfirmed() && !st.isRecapPlayback) {
          armPlaybackLoadWatchdog(st.currentTrack, st.positionSec);
        }
        await audioEngine.play();
        recordSessionPlayedTrack(st.currentTrack);
        set({ isPlaying: true });
        void syncEngine.updatePresence({ is_playing: true });
        syncDiscordPresenceState();
        broadcastHostJamState();
      }
    }
  },

  nextTrack: async (isAutoAdvance = false) => {
    const failureSkipCtx = isAutoAdvance ? pendingLoadFailureSkipContext : null;
    pendingLoadFailureSkipContext = null;
    const fromLoadFailure = Boolean(failureSkipCtx);
    const preSt = get();
    if (preSt.activeJamRole === 'guest' && preSt.activeJamSession?.active) {
      if (isAutoAdvance) return;
      if (preSt.activeJamSession.allowGuestPlaybackControls) {
        const guestNick = getOwnAdderIdentity().displayName;
        const cmdId = sendGuestJamBroadcastCmd('next');
        void submitPublicJamPlaybackOp(
          preSt.activeJamSession.code,
          guestNick,
          'next',
          undefined,
          `__cmd__${cmdId}`
        ).catch(() => {});
        preSt.showToast('Siguiente canción en la Jam');
        return;
      }
      preSt.showToast('Solo el jefe de la Jam controla la reproducción');
      return;
    }
    if (isAutoAdvance && !fromLoadFailure && (autoAdvanceInFlight || manualTrackSwitchInFlight)) {
      return;
    }
    if (!isAutoAdvance) {
      cancelPlaybackLoadWatchdog();
      consecutivePlaybackErrors = 0;
      ++autoAdvanceEpoch;
      autoAdvanceInFlight = false;
    }
    if (seekAutoTriggerTimer) {
      clearTimeout(seekAutoTriggerTimer);
      seekAutoTriggerTimer = null;
    }
    const myAutoEpoch = isAutoAdvance ? ++autoAdvanceEpoch : autoAdvanceEpoch;
    if (isAutoAdvance) autoAdvanceInFlight = true;
    const mySwitchEpoch = !isAutoAdvance ? ++manualSwitchEpoch : manualSwitchEpoch;
    if (!isAutoAdvance) manualTrackSwitchInFlight = true;
    try {
      const st = get();
      if (!isAutoAdvance) {
        lastAutoAdvanceGuard = { trackId: st.currentTrack.id, atMs: Date.now() };
        if (st.positionSec > 0 && st.positionSec < 20) {
          void recommendationEngine.recordSignal(st.currentTrack, 'skip_early', {
            actualPlayedSec: st.positionSec,
          });
        } else if (st.durationSec > 0 && st.positionSec / st.durationSec >= 0.8) {
          void recommendationEngine.recordSignal(st.currentTrack, 'complete_listen', {
            completionRatio: st.positionSec / st.durationSec,
          });
        }
      }

      if (isAutoAdvance && st.repeatMode === 'one' && !fromLoadFailure) {
        await st.playTrack(st.currentTrack, st.queue, 0);
        return;
      }

      const offlineNow =
        st.isOfflineNetwork || (typeof navigator !== 'undefined' && navigator.onLine === false);
      let target = getUpcomingDjTarget(st);
      if (offlineNow && target && st.offlineDownloads[target.track.id] !== 'downloaded') {
        const offlinePool = st.queue.filter(
          (t, i) => i > st.queueIndex && st.offlineDownloads[t.id] === 'downloaded'
        );
        const fallbackPool =
          offlinePool.length > 0
            ? offlinePool
            : st.queue.filter(
                (t) => t.id !== st.currentTrack?.id && st.offlineDownloads[t.id] === 'downloaded'
              );
        if (fallbackPool.length > 0) {
          const picked = fallbackPool[0]!;
          target = {
            track: picked,
            nextIdx: st.queue.findIndex((t) => t.id === picked.id),
            fromRecommended: false,
          };
        } else {
          target = null;
        }
      }
      if (!target && st.autoplayEnabled && !offlineNow) {
        if (fromLoadFailure) {
          await runWithTimeout(st.replenishRecommendedQueue(true), 2000);
        } else {
          await st.replenishRecommendedQueue(true);
        }
        target = getUpcomingDjTarget(get());
      }

      if (!target) {
        if (isAutoAdvance && (st.repeatMode === 'off' || fromLoadFailure)) {
          audioEngine.pause();
          set({ isPlaying: false, isBuffering: false });
        }
        return;
      }

      const latest = get();
      const next = target.track;

      if (!isAutoAdvance && (djAutoTransitionInFlight || latest.isTransitioning)) {
        djSessionEpoch++;
        audioEngine.cancelActiveTransition();
        djAutoTransitionInFlight = false;
        djAutoTransitionStartedAtMs = 0;
        set({ outgoingTransitionTrack: null, incomingTransitionTrack: null });
      }

      const nextPrevStack = [...latest.sessionPrevStack, latest.currentTrack].slice(-20);
      let nextQueue: Track[];
      let nextRecommended = latest.recommendedQueue;

      if (target.fromRecommended) {
        nextQueue = [next];
        nextRecommended = latest.recommendedQueue.filter((t) => t.id !== next.id);
        pendingNextUserQueueCount = 0;
      } else if (latest.repeatMode === 'all' && target.nextIdx === 0 && latest.queue.length > 1) {
        nextQueue = latest.queue;
        pendingNextUserQueueCount = 0;
      } else {
        // Consumed tracks before nextIdx drop off from active queue automatically
        nextQueue = latest.queue.slice(Math.max(0, target.nextIdx));
        const stepsConsumed = Math.max(1, target.nextIdx - latest.queueIndex);
        pendingNextUserQueueCount = Math.max(0, latest.userQueueCount - stepsConsumed);
      }

      set({
        sessionPrevStack: nextPrevStack,
        recommendedQueue: nextRecommended,
      });
      await get().playTrack(next, nextQueue, undefined, 'next', {
        preserveQueueOrder: true,
        isAutoErrorSkip: fromLoadFailure,
        isAutoAdvance,
      });
      set({
        affinityProfile: recommendationEngine.getAffinityProfile(),
        playHistory: libraryStore.getPlayHistory(),
      });
      if (get().authState.connected) {
        persistPrefsFromStore();
      }
    } finally {
      if (isAutoAdvance && myAutoEpoch === autoAdvanceEpoch) autoAdvanceInFlight = false;
      if (!isAutoAdvance && mySwitchEpoch === manualSwitchEpoch) {
        manualTrackSwitchInFlight = false;
      }
    }
  },

  prevTrack: async () => {
    const st = get();
    if (st.activeJamRole === 'guest' && st.activeJamSession?.active) {
      if (st.activeJamSession.allowGuestPlaybackControls) {
        const guestNick = getOwnAdderIdentity().displayName;
        const cmdId = sendGuestJamBroadcastCmd('prev');
        void submitPublicJamPlaybackOp(
          st.activeJamSession.code,
          guestNick,
          'prev',
          undefined,
          `__cmd__${cmdId}`
        ).catch(() => {});
        st.showToast('Canción anterior en la Jam');
        return;
      }
      st.showToast('Solo el jefe de la Jam controla la reproducción');
      return;
    }
    if (st.positionSec > 5) {
      st.seekTo(0);
      return;
    }
    cancelPlaybackLoadWatchdog();
    consecutivePlaybackErrors = 0;
    ++autoAdvanceEpoch;
    autoAdvanceInFlight = false;
    if (seekAutoTriggerTimer) {
      clearTimeout(seekAutoTriggerTimer);
      seekAutoTriggerTimer = null;
    }
    const mySwitchEpoch = ++manualSwitchEpoch;
    manualTrackSwitchInFlight = true;
    try {
      lastAutoAdvanceGuard = { trackId: st.currentTrack.id, atMs: Date.now() };
      if (st.sessionPrevStack.length > 0) {
        const prev = st.sessionPrevStack[st.sessionPrevStack.length - 1]!;
        const nextStack = st.sessionPrevStack.slice(0, -1);
        const remaining = st.queue.filter((t) => t.id !== prev.id);
        const nextQueue = [prev, ...remaining];
        set({ sessionPrevStack: nextStack });
        await st.playTrack(prev, nextQueue, undefined, 'prev', { preserveQueueOrder: true });
        return;
      }
      const prevIdx = (st.queueIndex - 1 + st.queue.length) % Math.max(1, st.queue.length);
      const prev = st.queue[prevIdx] ?? FALLBACK_TRACKS[0]!;
      await st.playTrack(prev, st.queue, undefined, 'prev', { preserveQueueOrder: true });
    } finally {
      if (mySwitchEpoch === manualSwitchEpoch) {
        manualTrackSwitchInFlight = false;
      }
    }
  },

  toggleShuffle: () => {
    const st = get();
    if (st.activeJamRole === 'guest' && st.activeJamSession?.active) {
      st.showToast('Solo el jefe de la Jam controla la reproducción');
      return;
    }
    djPreloadedKey = '';
    if (!st.shuffleEnabled) {
      const original = [...st.queue];
      const others = original.filter((t) => t.id !== st.currentTrack.id);
      const shuffled = [st.currentTrack, ...diversifyAndShuffleTracks(others)];
      set({
        shuffleEnabled: true,
        unshuffledQueue: original,
        queue: shuffled,
        queueIndex: 0,
      });
    } else {
      const restored = st.unshuffledQueue.length > 0 ? [...st.unshuffledQueue] : [...st.queue];
      const idx = Math.max(
        0,
        restored.findIndex((t) => t.id === st.currentTrack.id)
      );
      set({
        shuffleEnabled: false,
        unshuffledQueue: [],
        queue: restored,
        queueIndex: idx,
      });
    }
    void recomputeActiveDjPlan();
    persistPrefsFromStore();
    const nextShuf = get();
    lastMediaSessionSyncKey = '';
    void getMediaController().updateSession({
      track: nextShuf.currentTrack,
      isPlaying: nextShuf.isPlaying,
      positionSec: nextShuf.positionSec,
      durationSec: nextShuf.durationSec,
      shuffleEnabled: nextShuf.shuffleEnabled,
      repeatMode: nextShuf.repeatMode,
    });
  },

  cycleRepeatMode: () => {
    const preSt = get();
    if (preSt.activeJamRole === 'guest' && preSt.activeJamSession?.active) {
      preSt.showToast('Solo el jefe de la Jam controla la reproducción');
      return;
    }
    const cur = preSt.repeatMode;
    const next: RepeatMode = cur === 'off' ? 'all' : cur === 'all' ? 'one' : 'off';
    set({ repeatMode: next });
    void recomputeActiveDjPlan();
    persistPrefsFromStore();
    const stRep = get();
    lastMediaSessionSyncKey = '';
    void getMediaController().updateSession({
      track: stRep.currentTrack,
      isPlaying: stRep.isPlaying,
      positionSec: stRep.positionSec,
      durationSec: stRep.durationSec,
      shuffleEnabled: stRep.shuffleEnabled,
      repeatMode: stRep.repeatMode,
    });
  },

  seekTo: (positionSec) => {
    const preSt = get();
    if (preSt.activeJamRole === 'guest' && preSt.activeJamSession?.active) {
      if (preSt.activeJamSession.allowGuestPlaybackControls) {
        const guestNick = getOwnAdderIdentity().displayName;
        const clamped = Math.max(0, positionSec);
        guestPendingOpGuard = { expectedSeekSec: clamped, untilMs: Date.now() + 2600 };
        const cmdId = sendGuestJamBroadcastCmd('seek', clamped);
        void submitPublicJamPlaybackOp(
          preSt.activeJamSession.code,
          guestNick,
          'seek',
          clamped,
          `__cmd__${cmdId}`
        ).catch(() => {});
        set({ positionSec: clamped });
        if (preSt.jamGuestAudioMode === 'local_and_host') {
          try {
            audioEngine.seek(clamped);
          } catch {
            // ignore
          }
        }
        return;
      }
      preSt.showToast('Solo el jefe de la Jam controla la reproducción');
      return;
    }
    if (seekAutoTriggerTimer) {
      clearTimeout(seekAutoTriggerTimer);
      seekAutoTriggerTimer = null;
    }
    const st = get();
    const dur = audioEngine.getState().durationSec || st.durationSec || st.currentTrack.durationSec;
    const lyrics = st.currentLyrics;
    const activeIdx =
      lyrics && lyrics.status === 'synced'
        ? lrcParser.findActiveLineIndex(lyrics.lines, positionSec * 1000)
        : -1;

    if (st.isTransitioning || djAutoTransitionInFlight) {
      djSessionEpoch++;
      djAutoTransitionInFlight = false;
      djAutoTransitionStartedAtMs = 0;
      set({
        isTransitioning: false,
        outgoingTransitionTrack: null,
        incomingTransitionTrack: null,
      });
    }

    // 1. If the user drags the scrub bar right to the very end of the track, advance 1 track cleanly
    if (dur > 10 && positionSec >= dur - 0.85) {
      suppressedAutoTransitionTrackId = st.currentTrack.id;
      lastObservedPlayback = { trackId: st.currentTrack.id, posSec: dur };
      set({ positionSec: dur, activeLyricIndex: activeIdx });
      syncDiscordPresenceState();
      seekAutoTriggerTimer = setTimeout(() => {
        seekAutoTriggerTimer = null;
        const cur = get();
        if (cur.isTransitioning || djAutoTransitionInFlight || autoAdvanceInFlight) return;
        const nowMs = Date.now();
        if (
          lastAutoAdvanceGuard.trackId === cur.currentTrack.id &&
          nowMs - lastAutoAdvanceGuard.atMs < 1800
        ) {
          return;
        }
        lastAutoAdvanceGuard = { trackId: cur.currentTrack.id, atMs: nowMs };
        void recommendationEngine.recordSignal(cur.currentTrack, 'complete_listen', {
          completionRatio: 1.0,
        });
        void cur.nextTrack(true);
      }, 140);
      return;
    }

    audioEngine.seek(positionSec);
    if (playbackWatchdogTrackId === st.currentTrack.id && !playbackWatchdogConfirmed) {
      playbackWatchdogStartSec = Math.max(0, positionSec);
    }
    lastObservedPlayback = { trackId: st.currentTrack.id, posSec: positionSec };
    set({ positionSec, activeLyricIndex: activeIdx });

    // 2. Seeking directly inside the active DJ / crossfade window suppresses auto-crossfade
    // for the rest of this track so playback never bugs or skips multiple tracks; seeking
    // back out re-arms it cleanly for when natural playback crosses the threshold.
    const plan = st.activeTransitionPlan;
    if (st.djMode.enabled && st.repeatMode !== 'one') {
      const effectiveCueOut = plan
        ? Math.max(4, Math.min(plan.cueOutSec, Math.floor(dur - Math.min(plan.transitionDurationSec, dur * 0.35) - 0.5)))
        : Math.max(10, Math.floor(dur - 8));
      if (dur > 10 && positionSec >= effectiveCueOut - 0.5) {
        suppressedAutoTransitionTrackId = st.currentTrack.id;
      } else {
        suppressedAutoTransitionTrackId = null;
        if (!plan) {
          void recomputeActiveDjPlan();
        }
      }
    } else if (
      !st.djMode.enabled &&
      st.safeCrossfade.enabled &&
      st.safeCrossfade.durationSec > 0 &&
      st.repeatMode !== 'one' &&
      dur > 10 &&
      positionSec >= dur - st.safeCrossfade.durationSec - 0.5
    ) {
      suppressedAutoTransitionTrackId = st.currentTrack.id;
    } else {
      suppressedAutoTransitionTrackId = null;
    }
    syncDiscordPresenceState();
    broadcastHostJamState({ forceSeek: true });
  },

  setVolume: (volume01) => {
    const clamped = Math.max(0, Math.min(1, volume01));
    if (clamped > 0) previousVolumeBeforeMute = clamped;
    audioEngine.setVolume(clamped);
    set({ volume: clamped });
    persistPrefsFromStore();
  },

  toggleMute: () => {
    const st = get();
    if (st.volume > 0) {
      previousVolumeBeforeMute = st.volume;
      st.setVolume(0);
    } else {
      st.setVolume(previousVolumeBeforeMute || 0.85);
    }
  },

  moveQueueItem: (fromIndex, toIndex) => {
    const st = get();
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= st.queue.length ||
      toIndex >= st.queue.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const oldCurIdx = st.queueIndex;
    const oldUserEnd = oldCurIdx + st.userQueueCount;
    const fromInUserZone = fromIndex > oldCurIdx && fromIndex <= oldUserEnd;
    const toInUserZone = toIndex > oldCurIdx && toIndex <= oldUserEnd;
    let nextUserCount = st.userQueueCount;
    if (fromInUserZone && !toInUserZone && toIndex > oldUserEnd) {
      nextUserCount = Math.max(0, nextUserCount - 1);
    } else if (!fromInUserZone && toInUserZone && fromIndex > oldUserEnd) {
      nextUserCount += 1;
    }

    const copy = [...st.queue];
    const [moved] = copy.splice(fromIndex, 1);
    if (!moved) return;
    copy.splice(toIndex, 0, moved);
    const newCurrentIdx = Math.max(
      0,
      copy.findIndex((t) => t.id === st.currentTrack.id)
    );
    set({
      queue: copy,
      queueIndex: newCurrentIdx,
      userQueueCount: Math.max(0, Math.min(nextUserCount, Math.max(0, copy.length - newCurrentIdx - 1))),
    });
    void recomputeActiveDjPlan();
    persistPrefsFromStore();
    pushHostJamStateSoon();
  },

  removeQueueItem: (index) => {
    const st = get();
    if (st.queue.length <= 1 || index < 0 || index >= st.queue.length) return;
    const removedInUserZone =
      index > st.queueIndex && index <= st.queueIndex + st.userQueueCount;
    const copy = st.queue.filter((_, idx) => idx !== index);
    const newCurrentIdx = Math.max(
      0,
      copy.findIndex((t) => t.id === st.currentTrack.id)
    );
    const nextUserCount = removedInUserZone
      ? Math.max(0, st.userQueueCount - 1)
      : st.userQueueCount;
    set({
      queue: copy,
      queueIndex: newCurrentIdx,
      userQueueCount: Math.max(0, Math.min(nextUserCount, Math.max(0, copy.length - newCurrentIdx - 1))),
    });
    void recomputeActiveDjPlan();
    persistPrefsFromStore();
    pushHostJamStateSoon();
  },

  clearUpNextQueue: () => {
    const st = get();
    const kept = st.currentTrack;
    djPreloadedKey = '';
    set({
      queue: [kept],
      userQueueCount: 0,
      unshuffledQueue: st.shuffleEnabled ? [kept] : st.unshuffledQueue,
      queueIndex: 0,
      activeTransitionPlan: null,
    });
    st.showToast('Cola limpiada');
    pushHostJamStateSoon();
  },

  addToQueue: (rawTrack) => {
    get().addTracksToQueue([rawTrack]);
  },

  addTracksToQueue: (rawTracks, label) => {
    const cleaned = rawTracks
      .filter((t) => Boolean(t?.id))
      .map((t) => canonicalizeTrackArtists(t));
    if (cleaned.length === 0) return;
    const st = get();
    const curId = st.currentTrack?.id;
    const unique: Track[] = [];
    const seen = new Set<string>();
    for (const t of cleaned) {
      if (t.id === curId && st.queue.length <= 1) continue;
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      unique.push(t);
    }
    if (unique.length === 0) {
      st.showToast('Ya está sonando ahora');
      return;
    }

    const userSliceEnd = st.queueIndex + st.userQueueCount;
    let adjustedUserCount = st.userQueueCount;
    const insertIds = new Set(unique.map((t) => t.id));
    const filtered = st.queue.filter((t, i) => {
      if (i > st.queueIndex && insertIds.has(t.id)) {
        if (i <= userSliceEnd) adjustedUserCount = Math.max(0, adjustedUserCount - 1);
        return false;
      }
      return true;
    });
    const curIdx = Math.max(
      0,
      filtered.findIndex((t) => t.id === curId)
    );
    const insertIdx = Math.min(filtered.length, curIdx + 1 + adjustedUserCount);
    filtered.splice(insertIdx, 0, ...unique);
    const nextUserCount = Math.min(
      Math.max(0, filtered.length - curIdx - 1),
      adjustedUserCount + unique.length
    );
    set({
      queue: filtered,
      queueIndex: curIdx,
      userQueueCount: nextUserCount,
      recommendedQueue: st.recommendedQueue.filter((t) => !insertIds.has(t.id)),
    });
    djPreloadedKey = '';
    const cleanLabel = label?.trim();
    if (unique.length === 1) {
      st.showToast(`«${unique[0]!.title}» añadida a la cola`);
    } else if (cleanLabel) {
      st.showToast(`«${cleanLabel}» añadida a la cola (${unique.length} temas)`);
    } else {
      st.showToast(`${unique.length} canciones añadidas a la cola`);
    }
    void recomputeActiveDjPlan();
    persistPrefsFromStore();
    pushHostJamStateSoon();
  },

  enqueueCollectionItem: async (item) => {
    const st = get();
    try {
      const tracks = await st.resolveCollectionTracks(item);
      if (tracks.length === 0) {
        st.showToast(`Sin pistas disponibles en «${item.title}»`);
        return;
      }
      get().addTracksToQueue(tracks, item.title);
    } catch {
      st.showToast(`No se pudo añadir «${item.title}» a la cola`);
    }
  },

  playNextInQueue: (rawTrack) => {
    const track = canonicalizeTrackArtists(rawTrack);
    const st = get();
    if (track.id === st.currentTrack.id) {
      st.showToast('Ya está sonando ahora');
      return;
    }
    const userSliceEnd = st.queueIndex + st.userQueueCount;
    let adjustedUserCount = st.userQueueCount;
    const copy = st.queue.filter((t, i) => {
      if (i > st.queueIndex && t.id === track.id) {
        if (i <= userSliceEnd) adjustedUserCount = Math.max(0, adjustedUserCount - 1);
        return false;
      }
      return true;
    });
    const curIdx = Math.max(
      0,
      copy.findIndex((t) => t.id === st.currentTrack.id)
    );
    copy.splice(curIdx + 1, 0, track);
    set({
      queue: copy,
      queueIndex: curIdx,
      userQueueCount: Math.min(Math.max(0, copy.length - curIdx - 1), adjustedUserCount + 1),
      recommendedQueue: st.recommendedQueue.filter((t) => t.id !== track.id),
    });
    djPreloadedKey = '';
    st.showToast('Sonará a continuación');
    void recomputeActiveDjPlan();
    persistPrefsFromStore();
    pushHostJamStateSoon();
  },

  insertTracksIntoQueueAt: (rawTracks, targetRealIndex) => {
    const cleaned = rawTracks
      .filter((t) => Boolean(t?.id))
      .map((t) => canonicalizeTrackArtists(t));
    if (cleaned.length === 0) return;
    const st = get();
    const curId = st.currentTrack?.id;
    const unique: Track[] = [];
    const seen = new Set<string>();
    for (const t of cleaned) {
      if (t.id === curId && st.queue.length <= 1) continue;
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      unique.push(t);
    }
    if (unique.length === 0) {
      st.showToast('Ya está sonando ahora');
      return;
    }

    const userSliceEnd = st.queueIndex + st.userQueueCount;
    let adjustedUserCount = st.userQueueCount;
    let removedBeforeTarget = 0;
    const insertIds = new Set(unique.map((t) => t.id));
    const filtered = st.queue.filter((t, i) => {
      if (i > st.queueIndex && insertIds.has(t.id)) {
        if (i <= userSliceEnd) adjustedUserCount = Math.max(0, adjustedUserCount - 1);
        if (i < targetRealIndex) removedBeforeTarget++;
        return false;
      }
      return true;
    });
    const curIdx = Math.max(
      0,
      filtered.findIndex((t) => t.id === st.currentTrack?.id)
    );
    const minIdx = curIdx + 1;
    const adjustedTarget = Math.max(
      minIdx,
      Math.min(filtered.length, targetRealIndex - removedBeforeTarget)
    );
    filtered.splice(adjustedTarget, 0, ...unique);
    const nextUserCount = Math.min(
      Math.max(0, filtered.length - curIdx - 1),
      adjustedUserCount + unique.length
    );
    set({
      queue: filtered,
      queueIndex: curIdx,
      userQueueCount: nextUserCount,
      recommendedQueue: st.recommendedQueue.filter((t) => !insertIds.has(t.id)),
    });
    djPreloadedKey = '';
    st.showToast(
      unique.length === 1
        ? adjustedTarget <= curIdx + 1
          ? 'Sonará a continuación'
          : 'Añadida a la cola'
        : `${unique.length} canciones añadidas a la cola`
    );
    persistPrefsFromStore();
    pushHostJamStateSoon();
  },

  playQueueIndex: async (index) => {
    const st = get();
    const t = st.queue[index];
    if (!t) return;
    if (index > st.queueIndex) {
      const steps = index - st.queueIndex;
      pendingNextUserQueueCount = Math.max(0, st.userQueueCount - steps);
    } else {
      pendingNextUserQueueCount = st.userQueueCount;
    }
    await get().playTrack(t, st.queue.slice(index), undefined, 'next', {
      preserveQueueOrder: true,
    });
  },

  loadMoreRecommendedQueue: async () => {
    await get().replenishRecommendedQueue(false, { append: true });
  },

  replenishRecommendedQueue: async (force = false, opts?: { append?: boolean }) => {
    const append = Boolean(opts?.append);
    if (replenishQueueInflightPromise) {
      await replenishQueueInflightPromise;
      if (!force && !append) return;
    }
    const st = get();
    if (st.isLoadingRecommendedQueue) return;
    if (
      !force &&
      !append &&
      (st.streamQuality === 'low' ? st.recommendedQueue.length >= 2 : st.recommendedQueue.length >= 8)
    ) {
      return;
    }
    if (force) {
      // Explicit refresh clears only seed cursor so fresh scenes appear, while keeping sessionPlayedTrackIds intact!
      infiniteSeedUsedIds.clear();
      infiniteSearchUsedQueries.clear();
    }
    set({ isLoadingRecommendedQueue: true });
    const runTask = (async () => {
      try {
      const queueWindowStart = Math.max(0, st.queueIndex - 50);
      const queueWindowEnd = st.queue.length;
      const excludedIds = new Set<string>([st.currentTrack.id]);
      const excludedKeys = new Set<string>([normalizeTrackMetaKey(st.currentTrack)]);
      for (let i = queueWindowStart; i < queueWindowEnd; i++) {
        const t = st.queue[i];
        if (!t) continue;
        excludedIds.add(t.id);
        excludedKeys.add(normalizeTrackMetaKey(t));
      }
      for (let i = 0; i < st.sessionPrevStack.length && i < 200; i++) {
        const t = st.sessionPrevStack[i];
        if (!t) continue;
        excludedIds.add(t.id);
        excludedKeys.add(normalizeTrackMetaKey(t));
      }
      for (const id of sessionPlayedTrackIds) excludedIds.add(id);
      for (const id of activePlaylistExcludedIds) excludedIds.add(id);
      for (const mk of sessionPlayedTrackKeys) excludedKeys.add(mk);
      for (const mk of activePlaylistExcludedKeys) excludedKeys.add(mk);
      const baseExisting = force ? [] : st.recommendedQueue;
      for (const t of baseExisting) {
        excludedIds.add(t.id);
        excludedKeys.add(normalizeTrackMetaKey(t));
      }

      // Multi-hop rotating seeds: walk tail of recommended queue -> queue -> liked -> explore so infinite scroll stays fresh
      const chosenSeeds: Track[] = [];
      const chosenSeedArtists = new Set<string>();
      const tryPickSeed = (cand: Track | undefined | null) => {
        if (!cand?.id || infiniteSeedUsedIds.has(cand.id)) return;
        const primaryArt = (cand.artists?.[0]?.name ?? '').trim().toLowerCase();
        if (chosenSeeds.length > 0 && primaryArt && chosenSeedArtists.has(primaryArt)) return;
        infiniteSeedUsedIds.add(cand.id);
        chosenSeeds.push(cand);
        if (primaryArt) chosenSeedArtists.add(primaryArt);
      };

      if (baseExisting.length === 0) {
        tryPickSeed(st.currentTrack);
      } else {
        for (let i = baseExisting.length - 1; i >= 0 && chosenSeeds.length < 2; i--) {
          tryPickSeed(baseExisting[i]);
        }
        if (chosenSeeds.length === 0) {
          tryPickSeed(st.currentTrack);
        }
      }
      if (chosenSeeds.length < 2) {
        for (let i = st.queueIndex + 1; i < st.queue.length && chosenSeeds.length < 2; i++) {
          tryPickSeed(st.queue[i]);
        }
      }
      if (chosenSeeds.length < 2) {
        for (let i = 0; i < st.likedTracks.length && i < 25 && chosenSeeds.length < 2; i++) {
          tryPickSeed(st.likedTracks[i]?.track);
        }
      }
      if (chosenSeeds.length === 0) {
        chosenSeeds.push(baseExisting[baseExisting.length - 1] ?? st.currentTrack);
      }

      const primaryFetched: Track[] = [];
      try {
        const seedRequests = chosenSeeds.slice(0, 2).flatMap((seed) => [
          musicProvider.getRelated(seed.id),
          musicProvider.getUpNext(seed.id, true),
        ]);
        const settled = await Promise.allSettled(seedRequests);
        for (let i = 0; i < settled.length; i++) {
          const r = settled[i]!;
          if (r.status !== 'fulfilled') continue;
          if (i % 2 === 0) {
            const relVal = r.value as { tracks?: Track[] };
            primaryFetched.push(...(relVal?.tracks ?? []));
          } else {
            primaryFetched.push(...((r.value as Track[]) ?? []));
          }
        }
      } catch {
        // ignore and search artist scene below
      }

      const freshPrimaryCount = primaryFetched.filter(
        (t) =>
          t?.id &&
          !excludedIds.has(t.id) &&
          !excludedKeys.has(normalizeTrackMetaKey(t))
      ).length;

      if (freshPrimaryCount < 10) {
        const tailArtists = baseExisting
          .slice(-8)
          .flatMap((t) => t.artists?.map((a) => a.name) ?? []);
        const favNames = st.favoriteArtists.map((a) => a.artistName);
        const topNames = recommendationEngine
          .getAffinityProfile()
          .slice(0, 12)
          .map((a) => a.artistName);
        const likedArtists = st.likedTracks
          .slice(0, 20)
          .map((l) => l.track.artists?.[0]?.name ?? '');
        const seedArtist = st.currentTrack.artists[0]?.name?.trim();
        const rawCandidates = [
          ...tailArtists,
          ...(seedArtist ? [seedArtist] : []),
          ...favNames,
          ...topNames,
          ...likedArtists,
        ]
          .map((n) => n.trim())
          .filter(Boolean);
        const freshQueries: string[] = [];
        const seenQueryNorm = new Set<string>();
        for (const q of rawCandidates) {
          const normQ = q.toLowerCase();
          if (seenQueryNorm.has(normQ) || infiniteSearchUsedQueries.has(normQ)) continue;
          seenQueryNorm.add(normQ);
          freshQueries.push(q);
          if (freshQueries.length >= 3) break;
        }
        for (const fq of freshQueries) {
          infiniteSearchUsedQueries.add(fq.toLowerCase());
        }
        if (freshQueries.length > 0) {
          const searches = await Promise.allSettled(
            freshQueries.map((q) => musicProvider.search(q, 'song'))
          );
          for (const sRes of searches) {
            if (sRes.status === 'fulfilled') {
              primaryFetched.push(...(sRes.value.songs ?? []));
            }
          }
        }
      }

      const fallbackCushion: Track[] = [
        ...get().exploreSimilarTracks,
        ...get().homeShelves.flatMap((s) => s.tracks ?? []),
        ...st.likedTracks.map((l) => l.track),
        ...st.playlists.flatMap((p) => p.tracks ?? []).slice(0, 60),
        ...(baseExisting.length === 0 ? FALLBACK_TRACKS : []),
      ];

      const uniquePrimary: Track[] = [];
      const uniqueCushion: Track[] = [];
      const seenKeys = new Set<string>(excludedKeys);
      const pushUnique = (list: Track[], target: Track[]) => {
        for (const item of list) {
          if (!item?.id || excludedIds.has(item.id)) continue;
          const normKey = normalizeTrackMetaKey(item);
          if (normKey !== '::' && seenKeys.has(normKey)) continue;
          if (normKey !== '::') seenKeys.add(normKey);
          excludedIds.add(item.id);
          target.push(item);
        }
      };

      pushUnique(primaryFetched, uniquePrimary);
      pushUnique(fallbackCushion, uniqueCushion);

      const rankedPrimary =
        uniquePrimary.length > 0
          ? recommendationEngine.rerankTracks(uniquePrimary, {
              maxPerArtistInWindow: 2,
              limit: 28,
            })
          : [];
      const rankedCushion =
        rankedPrimary.length < 14 && uniqueCushion.length > 0
          ? recommendationEngine.rerankTracks(uniqueCushion, {
              maxPerArtistInWindow: 2,
              limit: 16,
            })
          : [];
      const rankedNew = [...rankedPrimary, ...rankedCushion].slice(0, 34);

      const tailArtistKey = (baseExisting[baseExisting.length - 1]?.artists?.[0]?.name ?? '')
        .trim()
        .toLowerCase();
      const curAlbumKey = (st.currentTrack.album?.name ?? '').trim().toLowerCase();
      const diversified: Track[] = [];
      const overflowSameAlbum: Track[] = [];
      const albumCounts = new Map<string, number>();

      for (const candidate of rankedNew) {
        const albumKey = (candidate.album?.name ?? '').trim().toLowerCase();
        const candArtistKey = (candidate.artists?.[0]?.name ?? '').trim().toLowerCase();
        if (diversified.length === 0 && tailArtistKey && candArtistKey === tailArtistKey) {
          overflowSameAlbum.push(candidate);
          continue;
        }
        if (curAlbumKey && albumKey === curAlbumKey) {
          overflowSameAlbum.push(candidate);
          continue;
        }
        const count = albumKey ? (albumCounts.get(albumKey) ?? 0) : 0;
        if (albumKey && count >= 3) continue;
        if (albumKey) albumCounts.set(albumKey, count + 1);
        diversified.push(candidate);
        if (diversified.length >= 16) break;
      }

      if (overflowSameAlbum.length > 0 && diversified.length < 16) {
        const sameCap = Math.min(3, overflowSameAlbum.length);
        for (let i = 0; i < sameCap && diversified.length < 16; i++) {
          const insertAt = Math.min(diversified.length, i === 0 ? 2 : 6);
          diversified.splice(insertAt, 0, overflowSameAlbum[i]!);
        }
      }

      const merged = [...baseExisting, ...diversified].slice(-360);
      set({
        recommendedQueue: merged,
        isLoadingRecommendedQueue: false,
      });
      if (get().djMode.enabled && !get().activeTransitionPlan) {
        void recomputeActiveDjPlan();
      }
    } catch {
      set({ isLoadingRecommendedQueue: false });
    }
    })();
    replenishQueueInflightPromise = runTask;
    try {
      await runTask;
    } finally {
      if (replenishQueueInflightPromise === runTask) {
        replenishQueueInflightPromise = null;
      }
    }
  },

  promoteRecommendedTrack: (trackId) => {
    const st = get();
    const target = st.recommendedQueue.find((t) => t.id === trackId);
    if (!target) return;
    const nextRec = st.recommendedQueue.filter((t) => t.id !== trackId);
    set({ recommendedQueue: nextRec });
    st.addToQueue(target);
    if (nextRec.length < 10) {
      void get().loadMoreRecommendedQueue();
    }
  },

  dismissRecommendedTrack: (trackId) => {
    const st = get();
    const nextRec = st.recommendedQueue.filter((t) => t.id !== trackId);
    set({ recommendedQueue: nextRec });
    if (nextRec.length < 6) {
      void get().replenishRecommendedQueue();
    }
  },

  moveRecommendedQueueItem: (fromIndex, toIndex) => {
    const st = get();
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= st.recommendedQueue.length ||
      toIndex >= st.recommendedQueue.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const nextRec = [...st.recommendedQueue];
    const [moved] = nextRec.splice(fromIndex, 1);
    if (!moved) return;
    nextRec.splice(toIndex, 0, moved);
    set({ recommendedQueue: nextRec });
  },

  startTrackRadio: async (track, withDj = true) => {
    const st = get();
    let related: Track[] = [];
    try {
      related = await musicProvider.getUpNext(track.id, true);
    } catch {
      related = [];
    }
    if (related.length === 0) {
      try {
        const artistQuery = track.artists[0]?.name ?? track.title;
        const bundle = await musicProvider.search(artistQuery, 'song');
        related = bundle.songs;
      } catch {
        related = [];
      }
    }
    const radioQueue = [track, ...related.filter((t) => t.id !== track.id).slice(0, 20)];
    if (withDj && !st.djMode.enabled) {
      await st.toggleDjMode(true);
    }
    await get().playTrack(track, radioQueue);
    get().showToast(`Radio de «${track.title}» iniciada`);
  },

  playArtistShuffled: async (artist, topSongs, albums = [], singles = []) => {
    const basePool = [...topSongs];
    if (basePool.length === 0) return;

    const token = ++activeArtistShuffleToken;
    const shuffled = diversifyAndShuffleTracks(basePool, get().currentTrack?.id);
    const first = shuffled[0] ?? basePool[0]!;
    set({ shuffleEnabled: true });
    await get().playTrack(first, shuffled);
    set({ unshuffledQueue: [...basePool], shuffleEnabled: true });

    // Background enrichment: mix in tracks from the artist's albums & EPs so older releases
    // get equal representation alongside their newest album.
    const countsByAlbumId = new Map<string, number>();
    for (const t of basePool) {
      if (t.album?.id) {
        countsByAlbumId.set(t.album.id, (countsByAlbumId.get(t.album.id) ?? 0) + 1);
      }
    }
    const candidateReleases = [...albums, ...singles].filter((r) => Boolean(r?.id));
    if (!isLiveRuntime() || candidateReleases.length === 0) return;

    const prioritizedReleases = candidateReleases
      .sort((a, b) => (countsByAlbumId.get(a.id) ?? 0) - (countsByAlbumId.get(b.id) ?? 0))
      .slice(0, 4);

    void Promise.allSettled(
      prioritizedReleases.map((rel) =>
        musicProvider.getAlbum(rel.id, undefined, {
          title: rel.title,
          artist: artist.name,
        })
      )
    ).then((results) => {
      if (token !== activeArtistShuffleToken) return;
      const curState = get();
      if (!curState.shuffleEnabled || curState.currentTrack.id !== first.id) return;

      const artistNorm = artist.name.trim().toLowerCase();
      const extraTracks: Track[] = [];
      for (const r of results) {
        if (r.status !== 'fulfilled' || !r.value?.tracks) continue;
        for (const t of r.value.tracks) {
          const belongs = t.artists.some(
            (ar) => ar.id === artist.id || ar.name.trim().toLowerCase() === artistNorm
          );
          if (belongs) extraTracks.push(t);
        }
      }
      if (extraTracks.length === 0) return;

      const curIdx = Math.max(0, curState.queueIndex);
      const playedOrCurrent = curState.queue.slice(0, curIdx + 1);
      const playedIds = new Set(playedOrCurrent.map((t) => t.id));
      const playedTitles = new Set(
        playedOrCurrent.map((t) => normalizeTrackShuffleTitle(t.title)).filter(Boolean)
      );
      const upcoming = [
        ...curState.queue.slice(curIdx + 1),
        ...extraTracks,
      ].filter((t) => {
        if (playedIds.has(t.id)) return false;
        const nt = normalizeTrackShuffleTitle(t.title);
        return !nt || !playedTitles.has(nt);
      });
      if (upcoming.length === 0) return;

      const diversifiedUpcoming = diversifyAndShuffleTracks(upcoming);
      set({
        queue: [...playedOrCurrent, ...diversifiedUpcoming],
        unshuffledQueue: [...basePool, ...extraTracks],
      });
      void recomputeActiveDjPlan();
    });
  },

  startFullDjRadio: async () => {
    const st = get();
    const candidates: Track[] = [
      ...st.likedTracks.map((l) => l.track),
      ...st.exploreSimilarTracks,
      ...st.homeShelves.flatMap((s) => s.tracks ?? []),
      ...st.playHistory.map((h) => h.track),
      ...FALLBACK_TRACKS,
    ];

    const topAffinity = st.affinityProfile[0]?.artistName ?? st.seedArtists[0]?.displayName;
    if (isLiveRuntime() && topAffinity) {
      try {
        const res = await musicProvider.search(topAffinity, 'song');
        candidates.push(...res.songs);
      } catch {
        // fallback to existing personalized pool
      }
    }

    const deduped: Track[] = [];
    const seen = new Set<string>();
    for (const item of candidates) {
      if (!item?.id || seen.has(item.id)) continue;
      seen.add(item.id);
      deduped.push(item);
    }

    const ranked = recommendationEngine.rerankTracks(deduped, {
      maxPerArtistInWindow: 2,
      limit: 18,
    });
    const sessionPool = ranked.length > 0 ? ranked : [...FALLBACK_TRACKS];
    const analysesMap = new Map<string, TrackAnalysis>();
    for (const t of sessionPool) {
      const ana =
        st.trackAnalyses[t.id] ?? (await djPlanner.analyzeTrack(t.id, null, t.durationSec));
      analysesMap.set(t.id, ana);
    }
    const orderedQueue = djPlanner.reorderQueueForSession(
      sessionPool,
      analysesMap,
      sessionPool[0]?.id
    );

    const nextDjMode: DjModeConfig = {
      ...st.djMode,
      enabled: true,
      autoReorderQueue: true,
      preferredTransition: 'auto',
      enabledTransitions: {
        eq_swap: true,
        filter_sweep: true,
        echo_out: true,
        vocal_over_beat: true,
        instrumental_bed: true,
        loop_build: true,
        ...st.djMode.enabledTransitions,
      },
    };
    audioEngine.setDjMode(nextDjMode);
    audioEngine.setSafeCrossfade({ ...st.safeCrossfade, enabled: false });
    set({
      djMode: nextDjMode,
      safeCrossfade: { ...st.safeCrossfade, enabled: false },
      trackAnalyses: {
        ...st.trackAnalyses,
        ...Object.fromEntries(analysesMap.entries()),
      },
    });
    persistPrefsFromStore();

    const first = orderedQueue[0];
    if (first) {
      await get().playTrack(first, orderedQueue);
    }
    get().showToast('Radio Full DJ activada · sesión ordenada por BPM y armonía');
  },

  setAutoplayEnabled: (enabled) => {
    set({ autoplayEnabled: enabled });
    persistPrefsFromStore();
  },

  setDjStemSculpting: (enabled) => {
    const st = get();
    const nextDjMode: DjModeConfig = { ...st.djMode, stemSculpting: enabled };
    audioEngine.setDjMode(nextDjMode);
    set({ djMode: nextDjMode });
    persistPrefsFromStore();
  },

  setDjVocalClashProtection: (enabled) => {
    const st = get();
    const nextDjMode: DjModeConfig = { ...st.djMode, vocalClashProtection: enabled };
    audioEngine.setDjMode(nextDjMode);
    set({ djMode: nextDjMode });
    persistPrefsFromStore();
  },

  setDjAutoReorder: (enabled) => {
    const st = get();
    const nextDjMode: DjModeConfig = { ...st.djMode, autoReorderQueue: enabled };
    audioEngine.setDjMode(nextDjMode);
    set({ djMode: nextDjMode });
    persistPrefsFromStore();
  },

  toggleDjMode: async (enabled) => {
    const st = get();
    const nextEnabled = enabled !== undefined ? enabled : !st.djMode.enabled;
    const nextDjMode: DjModeConfig = {
      ...st.djMode,
      enabled: nextEnabled,
    };
    const epoch = ++djSessionEpoch;
    djPreloadedKey = '';

    if (!nextEnabled) {
      if (seekAutoTriggerTimer) {
        clearTimeout(seekAutoTriggerTimer);
        seekAutoTriggerTimer = null;
      }
      djAutoTransitionInFlight = false;
      djAutoTransitionStartedAtMs = 0;
      audioEngine.cancelActiveTransition();
      audioEngine.setDjMode(nextDjMode);
      audioEngine.setPlaybackRate(1.0);
      const nextSafeCrossfade: SafeCrossfadeConfig = {
        ...st.safeCrossfade,
        enabled: st.safeCrossfade.durationSec > 0 ? true : st.safeCrossfade.enabled,
      };
      audioEngine.setSafeCrossfade(nextSafeCrossfade);
      set({
        djMode: nextDjMode,
        safeCrossfade: nextSafeCrossfade,
        activeTransitionPlan: null,
        outgoingTransitionTrack: null,
        incomingTransitionTrack: null,
        isTransitioning: false,
        transitionProgress01: 0,
        activeTransitionType: undefined,
      });
      persistPrefsFromStore();
      return;
    }

    audioEngine.setDjMode(nextDjMode);
    const pausedSafeCrossfade: SafeCrossfadeConfig = {
      ...st.safeCrossfade,
      enabled: false,
    };
    audioEngine.setSafeCrossfade(pausedSafeCrossfade);
    set({
      djMode: nextDjMode,
      // Safe crossfade is paused automatically while DJ Mode is active
      safeCrossfade: pausedSafeCrossfade,
    });
    persistPrefsFromStore();

    if (nextDjMode.autoReorderQueue) {
      const baseQueue = [...get().queue];
      const map = new Map<string, TrackAnalysis>();
      for (const t of baseQueue) {
        const ana =
          get().trackAnalyses[t.id] ??
          (await djPlanner.analyzeTrack(t.id, null, t.durationSec));
        map.set(t.id, ana);
      }
      if (!get().djMode.enabled || djSessionEpoch !== epoch) return;
      const latest = get();
      const reordered = djPlanner.reorderQueueForSession(
        [...latest.queue],
        map,
        latest.currentTrack.id
      );
      const nextIdx = Math.max(
        0,
        reordered.findIndex((t) => t.id === latest.currentTrack.id)
      );
      set({
        queue: reordered,
        queueIndex: nextIdx,
      });
      persistPrefsFromStore();
    }

    if (!get().djMode.enabled || djSessionEpoch !== epoch) return;
    const curState = get();
    void analyzeTrackAudioInBackground(curState.currentTrack);
    const upcoming = getUpcomingDjTarget(curState)?.track;
    if (upcoming && upcoming.id !== curState.currentTrack.id) {
      void analyzeTrackAudioInBackground(upcoming);
    }
    const plan = await recomputeActiveDjPlan();
    if (
      plan &&
      get().djMode.enabled &&
      djSessionEpoch === epoch &&
      upcoming &&
      upcoming.id !== get().currentTrack.id
    ) {
      void audioEngine.preloadNextDeck(upcoming, plan.cueInSec);
    }
  },

  setDjSessionStyle: async (style) => {
    const st = get();
    const wasEnabled = st.djMode.enabled;
    const nextDjMode: DjModeConfig = {
      ...st.djMode,
      enabled: true,
      style,
    };
    const epoch = ++djSessionEpoch;
    audioEngine.setDjMode(nextDjMode);
    djPreloadedKey = '';
    set({
      djMode: nextDjMode,
      activeTransitionPlan: null,
      safeCrossfade: { ...st.safeCrossfade, enabled: false },
    });
    persistPrefsFromStore();

    if (!wasEnabled && nextDjMode.autoReorderQueue) {
      const baseQueue = [...get().queue];
      const map = new Map<string, TrackAnalysis>();
      for (const t of baseQueue) {
        const ana =
          get().trackAnalyses[t.id] ??
          (await djPlanner.analyzeTrack(t.id, null, t.durationSec));
        map.set(t.id, ana);
      }
      if (!get().djMode.enabled || djSessionEpoch !== epoch) return;
      const latest = get();
      const reordered = djPlanner.reorderQueueForSession(
        [...latest.queue],
        map,
        latest.currentTrack.id
      );
      const nextIdx = Math.max(
        0,
        reordered.findIndex((t) => t.id === latest.currentTrack.id)
      );
      set({
        queue: reordered,
        queueIndex: nextIdx,
      });
      persistPrefsFromStore();
    }

    if (!get().djMode.enabled || djSessionEpoch !== epoch) return;
    const curState = get();
    void analyzeTrackAudioInBackground(curState.currentTrack);
    const upcoming = getUpcomingDjTarget(curState)?.track;
    if (upcoming && upcoming.id !== curState.currentTrack.id) {
      void analyzeTrackAudioInBackground(upcoming);
    }
    const plan = await recomputeActiveDjPlan();
    if (
      plan &&
      get().djMode.enabled &&
      djSessionEpoch === epoch &&
      upcoming &&
      upcoming.id !== get().currentTrack.id
    ) {
      void audioEngine.preloadNextDeck(upcoming, plan.cueInSec);
    }
  },

  toggleDjFx: (fx) => {
    const st = get();
    const currentToggles: DjFxToggles = {
      eq_swap: st.djMode.enabledTransitions?.eq_swap ?? true,
      filter_sweep: st.djMode.enabledTransitions?.filter_sweep ?? true,
      echo_out: st.djMode.enabledTransitions?.echo_out ?? true,
      vocal_over_beat: st.djMode.enabledTransitions?.vocal_over_beat ?? true,
      instrumental_bed: st.djMode.enabledTransitions?.instrumental_bed ?? true,
      loop_build: st.djMode.enabledTransitions?.loop_build ?? true,
    };
    const updated: DjFxToggles = {
      ...currentToggles,
      [fx]: !currentToggles[fx],
    };
    if (
      !updated.eq_swap &&
      !updated.filter_sweep &&
      !updated.echo_out &&
      !updated.vocal_over_beat &&
      !updated.instrumental_bed &&
      !updated.loop_build
    ) {
      updated.eq_swap = true;
    }
    const nextDjMode: DjModeConfig = {
      ...st.djMode,
      enabledTransitions: updated,
    };
    audioEngine.setDjMode(nextDjMode);
    set({ djMode: nextDjMode });
    void recomputeActiveDjPlan();
    persistPrefsFromStore();
  },

  triggerDjMixNow: async () => {
    const st = get();
    let target = getUpcomingDjTarget(st);
    if (!target && st.autoplayEnabled) {
      await st.replenishRecommendedQueue(true);
      target = getUpcomingDjTarget(get());
    }
    const nextTrack = target?.track;
    const nextIdx = target?.nextIdx ?? 0;
    if (!nextTrack) return;

    const fromAna =
      st.trackAnalyses[st.currentTrack.id] ??
      (await djPlanner.analyzeTrack(st.currentTrack.id, null, st.currentTrack.durationSec));
    const toAna =
      st.trackAnalyses[nextTrack.id] ??
      (await djPlanner.analyzeTrack(nextTrack.id, null, nextTrack.durationSec));

    const basePlan = djPlanner.planTransition(
      fromAna,
      toAna,
      st.djMode.style,
      st.djMode.preferredTransition,
      st.djMode.enabledTransitions
    );

    const interactiveDurationSec = Number(
      Math.max(4.5, Math.min(8.5, basePlan.transitionDurationSec)).toFixed(2)
    );
    await executeDjTransition(
      { ...basePlan, transitionDurationSec: interactiveDurationSec },
      nextTrack,
      nextIdx
    );
  },

  setSafeCrossfade: (patch) => {
    const st = get();
    const nextDuration = Math.max(
      0,
      Math.min(12, patch.durationSec ?? st.safeCrossfade.durationSec)
    );
    const nextEnabled =
      patch.enabled !== undefined
        ? patch.enabled
        : patch.durationSec !== undefined
          ? nextDuration > 0
          : st.safeCrossfade.enabled;
    const next: SafeCrossfadeConfig = {
      enabled: nextEnabled && nextDuration > 0,
      durationSec: nextDuration,
    };
    audioEngine.setSafeCrossfade(next);
    if (next.enabled && st.djMode.enabled) {
      const nextDj: DjModeConfig = { ...st.djMode, enabled: false };
      audioEngine.setDjMode(nextDj);
      set({
        safeCrossfade: next,
        djMode: nextDj,
        activeTransitionPlan: null,
      });
    } else {
      set({ safeCrossfade: next });
    }
    persistPrefsFromStore(true);
  },

  setEqPreset: (presetId) => {
    const preset = USER_EQ_PRESET_MAP[presetId] ?? USER_EQ_PRESET_MAP.flat;
    const nextEq: UserEqConfig = {
      enabled: true,
      preset: preset.id,
      bandsDb: [...preset.bandsDb] as UserEqBandsDb,
    };
    audioEngine.setUserEq(nextEq);
    set({ userEq: nextEq });
    persistPrefsFromStore();
  },

  setEqBandGain: (bandIndex, gainDb) => {
    const st = get();
    const bands = [...st.userEq.bandsDb] as UserEqBandsDb;
    if (bandIndex >= 0 && bandIndex < 5) {
      bands[bandIndex] = Math.max(-12, Math.min(12, gainDb));
    }
    const nextEq: UserEqConfig = {
      enabled: true,
      preset: 'custom',
      bandsDb: bands,
    };
    audioEngine.setUserEq(nextEq);
    set({ userEq: nextEq });
    persistPrefsFromStore();
  },

  setEqEnabled: (enabled) => {
    const st = get();
    const nextEq: UserEqConfig = {
      ...st.userEq,
      enabled,
    };
    audioEngine.setUserEq(nextEq);
    set({ userEq: nextEq });
    persistPrefsFromStore();
  },

  loadLyricsForTrack: async (track) => {
    const ticket = ++lyricsTicket;
    set({ currentLyrics: null, activeLyricIndex: -1, lyricsUserScrolled: false });

    const doc = await lyricsProvider.getLyrics({
      trackId: track.id,
      title: track.title,
      artist: track.artists[0]?.name ?? 'Artista',
      album: track.album?.name,
      durationSec: track.durationSec,
    });

    if (ticket !== lyricsTicket || get().currentTrack.id !== track.id) {
      return;
    }

    if (doc.status === 'not_found') {
      set({ currentLyrics: null, activeLyricIndex: -1, lyricsUserScrolled: false });
      return;
    }

    set({
      currentLyrics: doc,
      activeLyricIndex:
        doc.status === 'synced'
          ? lrcParser.findActiveLineIndex(doc.lines, get().positionSec * 1000)
          : -1,
      lyricsUserScrolled: false,
    });
  },

  setLyricsUserScrolled: (scrolled) => set({ lyricsUserScrolled: scrolled }),

  setSearchQuery: async (query, immediate = false) => {
    const trimmed = query.trim();
    const cacheKey = trimmed.toLowerCase();

    if (activeSearchAbort) {
      activeSearchAbort.abort();
      activeSearchAbort = null;
    }

    const st = get();
    const personalSignals = getMemoizedPersonalSearchSignals({
      likedTracks: st.likedTracks,
      playHistory: st.playHistory,
      recentSearches: st.recentSearches,
      recentSearchItems: st.recentSearchItems,
      favoriteArtists: st.favoriteArtists,
    });

    const cached = clientSearchCache.get(cacheKey);
    if (cached && Date.now() - cached.at < CLIENT_SEARCH_CACHE_TTL_MS) {
      ++searchTicket;
      const rerankedCached = trimmed
        ? recommendationEngine.rerankSearchBundle(query, cached.bundle, personalSignals)
        : cached.bundle;
      const rankedSugs = recommendationEngine.rankAutocomplete(
        query,
        cached.suggestions.map((s) => s.text),
        personalSignals
      );
      set({
        searchQuery: query,
        autocompleteSuggestions: rankedSugs.length > 0 ? rankedSugs : cached.suggestions,
        searchResults: rerankedCached,
        bestResult: preferExactArtistTopResult(
          query,
          rerankedCached,
          rerankedCached.topResult ?? cached.best
        ),
        isSearching: false,
      });
      return;
    }

    // Empty query: instant local recommendations + autocomplete, abort network churn
    if (!trimmed) {
      ++searchTicket;
      const localHomeBundle = buildInstantLocalSearchBundle('', {
        likedTracks: st.likedTracks,
        playHistory: st.playHistory,
        playlists: st.playlists,
        recentSearchItems: st.recentSearchItems,
        recentSearches: st.recentSearches,
        favoriteArtists: st.favoriteArtists,
        homeShelves: st.homeShelves,
        affinityProfile: st.affinityProfile,
      });
      const instantSugs = recommendationEngine.rankAutocomplete('', [], personalSignals);
      set({
        searchQuery: query,
        autocompleteSuggestions: instantSugs,
        ...(localHomeBundle.songs.length > 0 || localHomeBundle.artists.length > 0
          ? {
              searchResults: localHomeBundle,
              bestResult: localHomeBundle.topResult,
            }
          : {}),
        isSearching: false,
      });
      return;
    }

    // Collect cached bundles from prefix queries (e.g. "cru" -> "cruz") for instant 0ms intermediate preview
    const cachedPrefixBundles: SearchResultBundle[] = [];
    for (const [k, v] of clientSearchCache.entries()) {
      if (k && (cacheKey.startsWith(k) || k.startsWith(cacheKey))) {
        cachedPrefixBundles.push(v.bundle);
      }
    }

    const instantLocal = buildInstantLocalSearchBundle(trimmed, {
      likedTracks: st.likedTracks,
      playHistory: st.playHistory,
      playlists: st.playlists,
      recentSearchItems: st.recentSearchItems,
      recentSearches: st.recentSearches,
      favoriteArtists: st.favoriteArtists,
      homeShelves: st.homeShelves,
      affinityProfile: st.affinityProfile,
      cachedBundles: cachedPrefixBundles,
    });
    const hasInstantHits =
      instantLocal.songs.length > 0 ||
      instantLocal.artists.length > 0 ||
      instantLocal.albums.length > 0;
    const instantBest = hasInstantHits
      ? preferExactArtistTopResult(
          query,
          instantLocal,
          instantLocal.topResult ??
            recommendationEngine.selectBestResult(query, instantLocal, personalSignals)
        )
      : undefined;

    const prevQNorm = (st.searchResults.query ?? '').trim().toLowerCase();
    const sharesTwoCharPrefix =
      prevQNorm.length >= 2 &&
      cacheKey.length >= 2 &&
      prevQNorm.slice(0, 2) === cacheKey.slice(0, 2);

    set({
      searchQuery: query,
      autocompleteSuggestions: [],
      ...(hasInstantHits
        ? {
            searchResults: { ...instantLocal, topResult: instantBest },
            bestResult: instantBest,
          }
        : !sharesTwoCharPrefix
          ? {
              searchResults: {
                query,
                songs: [],
                videos: [],
                artists: [],
                albums: [],
                playlists: [],
              },
              bestResult: undefined,
            }
          : {}),
      isSearching: true,
    });

    const ticket = ++searchTicket;
    if (!immediate && cachedPrefixBundles.length === 0) {
      await new Promise((r) => setTimeout(r, 35));
      if (ticket !== searchTicket) return;
    }

    const abortCtrl = new AbortController();
    activeSearchAbort = abortCtrl;
    const searchTimeoutId =
      typeof setTimeout === 'function'
        ? setTimeout(() => {
            if (!abortCtrl.signal.aborted) {
              abortCtrl.abort();
            }
          }, SEARCH_REQUEST_TIMEOUT_MS)
        : null;
    (searchTimeoutId as { unref?: () => void } | null)?.unref?.();

    try {
      const rawBundle = await musicProvider.search(query, 'all', abortCtrl.signal);
      if (ticket !== searchTicket || abortCtrl.signal.aborted) return;

      const latestState = get();
      const latestSignals = getMemoizedPersonalSearchSignals({
        likedTracks: latestState.likedTracks,
        playHistory: latestState.playHistory,
        recentSearches: latestState.recentSearches,
        recentSearchItems: latestState.recentSearchItems,
        favoriteArtists: latestState.favoriteArtists,
      });

      const mergedRaw = mergeSearchBundles(instantLocal, rawBundle);
      const unifiedBundle = recommendationEngine.rerankSearchBundle(
        query,
        mergedRaw,
        latestSignals
      );
      let bundle: SearchResultBundle;
      let best: SearchResultBundle['topResult'];
      if (hasInstantHits && instantLocal.songs.length > 0 && unifiedBundle.songs.length > 0) {
        const topInstantSong = instantLocal.songs[0]!;
        const topUnifiedSong = unifiedBundle.songs[0]!;
        const instantTopQueryScore = scoreLocalTrackQueryOnly(query, topInstantSong);
        const unifiedTopQueryScore = scoreLocalTrackQueryOnly(query, topUnifiedSong);
        const keepInstantAnchored =
          instantTopQueryScore >= 180 && instantTopQueryScore >= unifiedTopQueryScore;

        if (keepInstantAnchored) {
          // Preserve genuinely exact instant hits at top (zero-jump!),
          // while letting stronger remote catalog matches take #1 whenever they outscore local items.
          const anchoredCount = Math.min(mergedRaw.songs.length, instantLocal.songs.length);
          const anchoredSongs = mergedRaw.songs
            .slice(0, anchoredCount)
            .filter((s) => scoreLocalTrackQueryOnly(query, s) >= 160);
          const anchoredIds = new Set(anchoredSongs.map((s) => s.id));
          const tailSongs = unifiedBundle.songs.filter((s) => !anchoredIds.has(s.id));
          const stableSongs = [...anchoredSongs, ...tailSongs];
          const stableBundleBase: SearchResultBundle = {
            ...unifiedBundle,
            songs: stableSongs,
            videos: stableSongs.slice(0, 4),
          };
          const upgradedInstantTop =
            instantBest &&
            instantBest.kind === 'artist' &&
            unifiedBundle.topResult?.kind === 'artist'
              ? {
                  kind: 'artist' as const,
                  item:
                    stableBundleBase.artists.find(
                      (a) =>
                        a.id === instantBest.item.id ||
                        a.name.trim().toLowerCase() === instantBest.item.name.trim().toLowerCase()
                    ) ?? instantBest.item,
                }
              : instantBest &&
                  instantBest.kind === 'song' &&
                  anchoredIds.has(instantBest.item.id) &&
                  unifiedBundle.topResult?.kind !== 'artist'
                ? {
                    kind: 'song' as const,
                    item:
                      stableSongs.find((s) => s.id === instantBest.item.id) ?? instantBest.item,
                  }
                : unifiedBundle.topResult;
          best = preferExactArtistTopResult(
            query,
            stableBundleBase,
            upgradedInstantTop ??
              stableBundleBase.topResult ??
              recommendationEngine.selectBestResult(query, stableBundleBase, latestSignals)
          );
          bundle = { ...stableBundleBase, topResult: best };
        } else {
          // Remote catalog has a better match (e.g. "zapatillas del canto del loco" or exact hit)
          bundle = unifiedBundle;
          best = preferExactArtistTopResult(
            query,
            bundle,
            bundle.topResult ??
              recommendationEngine.selectBestResult(query, bundle, latestSignals)
          );
        }
      } else {
        bundle = unifiedBundle;
        best = preferExactArtistTopResult(
          query,
          bundle,
          bundle.topResult ??
            recommendationEngine.selectBestResult(query, bundle, latestSignals)
        );
      }

      const hasAnyRemoteResult =
        rawBundle.songs.length > 0 ||
        rawBundle.artists.length > 0 ||
        rawBundle.albums.length > 0 ||
        rawBundle.playlists.length > 0;
      if (hasAnyRemoteResult) {
        clientSearchCache.set(cacheKey, {
          at: Date.now(),
          bundle,
          best,
          suggestions: [],
        });
        if (clientSearchCache.size > 30) {
          clientSearchCache.delete(clientSearchCache.keys().next().value as string);
        }
      }
      set({
        autocompleteSuggestions: [],
        searchResults: bundle,
        bestResult: best,
        isSearching: false,
      });
      if (!get().isOfflineNetwork && resolveEffectiveStreamQuality(get().streamQuality) !== 'low') {
        const topPlayableSong = best?.kind === 'song' ? best.item : bundle.songs[0];
        if (topPlayableSong) {
          get().prefetchTrackStream(topPlayableSong, true);
        }
      }
    } catch (err) {
      const isAbort =
        abortCtrl.signal.aborted ||
        (err instanceof Error && err.name === 'AbortError');
      if (ticket === searchTicket && !isAbort) {
        set({ isSearching: false });
      } else if (ticket === searchTicket) {
        set({ isSearching: false });
      }
    } finally {
      if (searchTimeoutId) clearTimeout(searchTimeoutId);
      if (activeSearchAbort === abortCtrl) {
        activeSearchAbort = null;
      }
    }
  },

  submitSearch: async (query) => {
    const q = (query ?? get().searchQuery).trim();
    if (q) {
      recommendationEngine.recordSearchQuery(q);
      set((prev) => ({
        recentSearches: [
          q,
          ...prev.recentSearches.filter((item) => item.toLowerCase() !== q.toLowerCase()),
        ].slice(0, 8),
      }));
    }
    await get().setSearchQuery(q, true);
  },

  setSearchScope: (scope) => set({ searchScope: scope }),

  clearRecentSearches: () => {
    recommendationEngine.clearRecentSearchQueries();
    set({ recentSearches: [] });
  },

  addRecentSearchTrack: (track) => {
    const entry: RecentSearchItem = {
      kind: 'track',
      id: `track:${track.id}`,
      track,
      addedAtMs: Date.now(),
    };
    const next = [
      entry,
      ...get().recentSearchItems.filter((item) => item.id !== entry.id),
    ].slice(0, 10);
    set({ recentSearchItems: next });
    persistRecentSearchItems(next);
  },

  addRecentSearchArtist: (artist) => {
    const entry: RecentSearchItem = {
      kind: 'artist',
      id: `artist:${artist.id}`,
      artistId: artist.id,
      name: artist.name,
      thumbnailUrl: artist.thumbnailUrl,
      addedAtMs: Date.now(),
    };
    const next = [
      entry,
      ...get().recentSearchItems.filter((item) => item.id !== entry.id),
    ].slice(0, 10);
    set({ recentSearchItems: next });
    persistRecentSearchItems(next);
  },

  removeRecentSearchItem: (id) => {
    const next = get().recentSearchItems.filter((item) => item.id !== id);
    set({ recentSearchItems: next });
    persistRecentSearchItems(next);
  },

  clearRecentSearchItems: () => {
    recommendationEngine.clearRecentSearchQueries();
    set({ recentSearches: [], recentSearchItems: [] });
    persistRecentSearchItems([]);
  },

  addSeedArtist: async (name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const current = recommendationEngine.getSeedArtists();
    const updated: SeedArtistConfig[] = [
      {
        artistKey: trimmed.toLowerCase(),
        displayName: trimmed,
        priorWeight: 8.0,
        genres: ['urbano_es'],
      },
      ...current.filter((s) => s.displayName.toLowerCase() !== trimmed.toLowerCase()),
    ];
    await recommendationEngine.updateSeedArtists(updated);
    const seedOwner = get().authState.connected ? get().authState.userId : null;
    const lockedSeedState = activeEditorialMixesState ?? readSyncedEditorialMixes(seedOwner);
    let nextSeedShelves = get().homeShelves;
    if (!isDailyEditorialLockedForToday(lockedSeedState)) {
      const builtShelves = await recommendationEngine.buildHomeShelves();
      nextSeedShelves = syncEditorialMixesFromShelves(
        mergeProtectedEditorialShelves(get().homeShelves, builtShelves),
        seedOwner,
        { markDescubreScan: true }
      );
      saveCachedHomeShelves(nextSeedShelves, seedOwner);
    } else {
      nextSeedShelves = applySyncedMixesToShelves(get().homeShelves, lockedSeedState);
    }
    set({
      seedArtists: recommendationEngine.getSeedArtists(),
      affinityProfile: recommendationEngine.getAffinityProfile(),
      homeShelves: nextSeedShelves,
    });
  },

  toggleFavoriteArtist: async (artist) => {
    const cleanName = artist.name.trim();
    const cleanId = artist.id.trim() || cleanName.toLowerCase();
    const current = get().favoriteArtists;
    const existing = current.find(
      (f) => f.artistId === cleanId || isArtistAliasMatch(f.artistName, cleanName)
    );
    let nextList: FavoriteArtistRecord[];
    let likedNow = false;
    if (existing) {
      nextList = current.filter(
        (f) => f.artistId !== existing.artistId && !isArtistAliasMatch(f.artistName, cleanName)
      );
      void syncEngine.removeFavoriteArtist?.(existing.artistId);
      get().showToast(`${cleanName} quitado de artistas favoritos`);
    } else {
      likedNow = true;
      const entry: FavoriteArtistRecord = {
        artistId: cleanId,
        artistName: cleanName,
        thumbnailUrl: artist.thumbnailUrl,
        likedAt: new Date().toISOString(),
      };
      nextList = [entry, ...current];
      void syncEngine.upsertFavoriteArtist?.(entry);
      get().showToast(`${cleanName} añadido a tus artistas favoritos`);
    }
    recommendationEngine.setFavoriteArtists(nextList);
    set({
      favoriteArtists: nextList,
      affinityProfile: recommendationEngine.getAffinityProfile(),
    });
    persistPrefsFromStore();
    const favOwner = get().authState.connected ? get().authState.userId : null;
    const lockedFavState = activeEditorialMixesState ?? readSyncedEditorialMixes(favOwner);
    if (!isDailyEditorialLockedForToday(lockedFavState)) {
      void recommendationEngine.buildHomeShelves().then((shelves) => {
        const syncedFavShelves = syncEditorialMixesFromShelves(
          mergeProtectedEditorialShelves(get().homeShelves, shelves),
          favOwner,
          { markDescubreScan: true }
        );
        set({ homeShelves: syncedFavShelves });
        saveCachedHomeShelves(syncedFavShelves, favOwner);
      });
    }
    return likedNow;
  },

  isArtistFavorite: (artistIdOrName) => {
    const list = get().favoriteArtists;
    return list.some(
      (f) => f.artistId === artistIdOrName || isArtistAliasMatch(f.artistName, artistIdOrName)
    );
  },

  setPlaylistShareMetadata: async (playlistId, patch) => {
    await libraryStore.updatePlaylist(playlistId, patch);
    set({ playlists: getOrderedPlaylists() });
    scheduleLibraryCloudSync();
  },

  setSocialSubTab: (tab) => set({ socialSubTab: tab }),
  setActiveJamCode: (code) => set({ activeJamCode: code }),
  setJamInviteModalOpen: (open) => set({ jamInviteModalOpen: open }),
  openJamView: () => {
    const st = get();
    if (st.activeJamSession) {
      set({ nowPlayingOpen: true, nowPlayingTab: 'Cola', jamInviteModalOpen: true });
      return;
    }
    if (st.authState.connected) {
      void st.startJam({ openSheet: true }).catch(() => {});
    } else {
      set({ activeTab: 'Social', socialSubTab: 'jam' });
    }
  },

  hydrateSocialAndSubscribe: async () => {
    const st = get();
    const sb = getSyncSupabaseClient();
    const myUserId = st.authState.userId;
    if (!sb || !myUserId || !st.authState.connected) return;

    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      try {
        const { data: sess } = await sb.auth.getSession();
        let hasToken = Boolean(sess?.session?.access_token);
        if (!hasToken) {
          const { data: ref } = await sb.auth.refreshSession();
          hasToken = Boolean(ref?.session?.access_token);
        }
        if (!hasToken) {
          set({ authOnboardingOpen: true });
          get().showToast(
            'Tu sesión de Google caducó en este PC. Vuelve a entrar para ver tus amigos y playlists.'
          );
          return;
        }
      } catch {
        // Proceed with existing cached social state on transient fetch errors
      }
    }

    try {
      if (!st.userProfile) {
        const ensured = await ensureOwnProfileExists(sb, {
          userId: myUserId,
          email: st.authState.email,
          displayName: st.authState.displayName,
          avatarUrl: st.authState.avatarUrl,
        });
        if (ensured) {
          set({ userProfile: ensured, needsProfileSetup: false });
          void writeCachedProfile(myUserId, ensured);
        }
      }
      const [fListRes, spListRes, hostJamRes, recentDmsRes] = await Promise.allSettled([
        listFriendships(sb, myUserId),
        listSharedPlaylists(sb, myUserId),
        fetchActiveHostJamSession(sb, myUserId),
        listAllRecentDirectMessages(sb, myUserId),
      ]);
      const fList = fListRes.status === 'fulfilled' ? fListRes.value : null;
      const spList = spListRes.status === 'fulfilled' ? spListRes.value : null;
      const hostJam = hostJamRes.status === 'fulfilled' ? hostJamRes.value : null;
      const recentDms = recentDmsRes.status === 'fulfilled' ? recentDmsRes.value : ([] as DirectMessageRecord[]);
      const nextDmMap: Record<string, DirectMessageRecord[]> = {};
      const nextUnreadMap: Record<string, number> = {};
      for (const msg of recentDms) {
        const otherId = msg.senderId === myUserId ? msg.recipientId : msg.senderId;
        const list = nextDmMap[otherId] ?? [];
        list.push(msg);
        nextDmMap[otherId] = list;
        if (msg.recipientId === myUserId && !msg.readAt) {
          nextUnreadMap[otherId] = (nextUnreadMap[otherId] ?? 0) + 1;
        }
      }
      set((prev) => ({
        // Keep existing/cached friends if listFriendships failed on transient network/JWT glitch
        ...(fList !== null ? { friends: fList } : { friends: prev.friends }),
        ...(spList !== null ? { sharedPlaylists: spList } : {}),
        ...(recentDms.length > 0 || Object.keys(prev.directMessagesByFriend).length === 0
          ? { directMessagesByFriend: nextDmMap, unreadDmCounts: nextUnreadMap }
          : {}),
      }));
      void get().syncOwnPublicSocialProfile();
      if (fList !== null) void writeCachedFriends(myUserId, fList);
      if (spList !== null) {
        void writeCachedSharedPlaylists(myUserId, spList);
        await syncSharedPlaylistsToLocalPlaylists(spList);
      }
      syncUserLibraryContextToEngine();

      if (hostJam && isJamSessionIdleExpired(hostJam)) {
        void updateJamSessionState(sb, hostJam.code, { active: false, isPlaying: false }).catch(
          () => {}
        );
      } else if (hostJam && (!get().activeJamSession || get().activeJamSession?.code === hostJam.code)) {
        const reqs = await fetchJamRequests(sb, hostJam.code);
        set({
          activeJamSession: hostJam,
          activeJamRole: 'host',
          activeJamCode: hostJam.code,
          activeJamRequests: reqs,
        });
        processIncomingHostJamRequests(reqs);
        subscribeJamRealtime(hostJam.code);
      }

      if (socialSubscribedUserId !== myUserId) {
        cleanupSocialRealtime();
        socialSubscribedUserId = myUserId;
        socialRealtimeChannel = sb
          .channel(`pmusic-social-rt:${myUserId}:${Date.now()}`)
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'friendships' },
            async () => {
              const cur = get();
              const prevList = cur.friends;
              try {
                const nextList = await listFriendships(sb, myUserId);
                for (const nf of nextList) {
                  const old = prevList.find((of) => of.id === nf.id);
                  if (!old && nf.isIncoming && nf.status === 'pending') {
                    cur.showToast(`Nueva solicitud de amistad de @${nf.otherProfile.username}`);
                  } else if (old?.status === 'pending' && nf.status === 'accepted') {
                    cur.showToast(`¡@${nf.otherProfile.username} y tú ahora sois amigos!`);
                  }
                }
                set({ friends: nextList });
                void writeCachedFriends(myUserId, nextList);
              } catch {
                // Keep existing friends if realtime refetch fails
              }
            }
          )
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'shared_playlists' },
            async () => {
              const nextSp = await listSharedPlaylists(sb, myUserId);
              set({ sharedPlaylists: nextSp });
              await syncSharedPlaylistsToLocalPlaylists(nextSp);
            }
          )
          .subscribe();
      }

      if (dmSubscribedUserId !== myUserId) {
        dmSubscribedUserId = myUserId;
        dmRealtimeUnsub?.();
        dmRealtimeUnsub = subscribeDirectMessages(sb, myUserId, (msg, eventType) => {
          const cur = get();
          const otherId = msg.senderId === myUserId ? msg.recipientId : msg.senderId;
          const prevList = cur.directMessagesByFriend[otherId] ?? [];
          const existingIdx = prevList.findIndex((m) => m.id === msg.id);
          const nextList =
            existingIdx >= 0
              ? prevList.map((m, idx) => (idx === existingIdx ? msg : m))
              : [...prevList, msg];
          const isViewingThisChat =
            cur.activeTab === 'Social' &&
            cur.socialSubTab === 'mensajes' &&
            cur.activeChatFriendId === otherId;
          const nextUnread = { ...cur.unreadDmCounts };
          if (msg.recipientId === myUserId) {
            if (isViewingThisChat && !msg.readAt) {
              void markDirectMessagesRead(sb, myUserId, otherId).catch(() => {});
              nextUnread[otherId] = 0;
            } else {
              nextUnread[otherId] = nextList.filter(
                (m) => m.recipientId === myUserId && !m.readAt
              ).length;
              if (eventType === 'INSERT' && existingIdx < 0) {
                const sender = cur.friends.find((f) => f.otherProfile.userId === msg.senderId);
                const senderLabel = sender
                  ? sender.otherProfile.displayName || `@${sender.otherProfile.username}`
                  : 'Nuevo mensaje';
                const preview =
                  msg.messageType === 'image'
                    ? 'te envió una imagen'
                    : msg.messageType === 'playlist'
                      ? 'compartió una playlist contigo'
                      : msg.messageType === 'jam'
                        ? 'te invitó a una Jam'
                        : msg.messageType === 'track'
                          ? 'compartió una canción'
                          : msg.body;
                cur.showToast(`${senderLabel}: ${preview}`);
              }
            }
          }
          set((prev) => ({
            directMessagesByFriend: {
              ...prev.directMessagesByFriend,
              [otherId]: nextList,
            },
            unreadDmCounts: nextUnread,
          }));
        });
      }

      if (friendPresenceUserId !== myUserId) {
        friendPresenceUserId = myUserId;
        friendPresenceReady = false;
        const syncPresenceMap = () => {
          if (!friendPresenceChannel) return;
          const stNow = get();
          const acceptedIds = new Set(
            stNow.friends
              .filter((f) => f.status === 'accepted')
              .map((f) => f.otherProfile.userId)
          );
          const rawState = (friendPresenceChannel.presenceState?.() ?? {}) as Record<
            string,
            Array<Partial<FriendListeningActivity>>
          >;
          const nextActivities: Record<string, FriendListeningActivity> = {};
          for (const entries of Object.values(rawState)) {
            for (const entry of entries ?? []) {
              const uid = entry?.userId;
              if (!uid || uid === myUserId || !acceptedIds.has(uid) || !entry.trackTitle) {
                continue;
              }
              const prev = nextActivities[uid];
              if (!prev || (entry.updatedAt ?? '') >= prev.updatedAt) {
                nextActivities[uid] = {
                  userId: uid,
                  username: entry.username,
                  displayName: entry.displayName,
                  avatarUrl: entry.avatarUrl,
                  trackId: entry.trackId ?? uid,
                  trackTitle: entry.trackTitle,
                  trackArtist: entry.trackArtist ?? '',
                  thumbnailUrl: entry.thumbnailUrl,
                  isPlaying: entry.isPlaying !== false,
                  updatedAt: entry.updatedAt ?? new Date().toISOString(),
                };
              }
            }
          }
          set({ friendActivities: nextActivities });
        };

        friendPresenceChannel = sb
          .channel('pmusic-friends-presence-v1')
          .on('presence', { event: 'sync' }, syncPresenceMap)
          .on('presence', { event: 'join' }, syncPresenceMap)
          .on('presence', { event: 'leave' }, syncPresenceMap)
          .subscribe((status: string) => {
            if (status === 'SUBSCRIBED') {
              friendPresenceReady = true;
              syncOwnListeningPresence();
              syncPresenceMap();
            }
          });
      }
    } catch {
      // ignore offline social sync failure
    }
  },

  startJam: async (opts) => {
    const st = get();
    const sb = getSyncSupabaseClient();
    const myUserId = st.authState.userId;
    if (!sb || !myUserId || !st.authState.connected) {
      st.showToast('Inicia sesión para iniciar una Jam');
      set({ authOnboardingOpen: true });
      return null;
    }
    const allowPlaybackCtrl =
      opts?.allowGuestPlaybackControls ?? st.jamAllowGuestPlaybackControls;

    const runJamOpenAttempt = async () => {
      try {
        const { data: sessionData } = await sb.auth.getSession();
        const expiresAtMs = (sessionData.session?.expires_at ?? 0) * 1000;
        if (!sessionData.session || (expiresAtMs > 0 && expiresAtMs < Date.now() + 45_000)) {
          await sb.auth.refreshSession().catch(() => {});
        }
      } catch {
        // ignore preflight session check errors
      }

      const fetchedHost = await fetchActiveHostJamSession(sb, myUserId).catch(() => null);
      const existing =
        fetchedHost && !isJamSessionIdleExpired(fetchedHost) ? fetchedHost : null;
      if (fetchedHost && !existing) {
        void updateJamSessionState(sb, fetchedHost.code, { active: false, isPlaying: false }).catch(
          () => {}
        );
      }
      if (existing) {
        const reqs = await fetchJamRequests(sb, existing.code).catch(() => []);
        set({
          activeJamSession: { ...existing, allowGuestPlaybackControls: allowPlaybackCtrl },
          activeJamRole: 'host',
          activeJamCode: existing.code,
          activeJamRequests: reqs,
          activeJamParticipants: mergeJamParticipants({
            hostUserId: myUserId,
            hostName: getOwnAdderIdentity().displayName,
            hostAvatarUrl: getOwnAdderIdentity().avatarUrl ?? null,
          }),
          jamAllowGuestPlaybackControls: allowPlaybackCtrl,
          ...(opts?.openSheet !== false
            ? { nowPlayingOpen: true, nowPlayingTab: 'Cola' as const, jamInviteModalOpen: true }
            : {}),
        });
        subscribeJamRealtime(existing.code);
        pushHostJamStateSoon();
        void get().refreshGlobalActiveJams();
        return existing;
      }

      const identity = getOwnAdderIdentity();
      await Promise.race([
        ensureOwnProfileExists(sb, {
          userId: myUserId,
          email: st.authState.email,
          displayName: identity.displayName,
          avatarUrl: identity.avatarUrl,
        }),
        new Promise<null>((res) => setTimeout(() => res(null), 2500)),
      ]).catch(() => null);

      const curTrackNow = get().currentTrack;
      const baseTrack = curTrackNow?.id
        ? curTrackNow.addedBy?.displayName
          ? curTrackNow
          : stampTrackAddedBy(curTrackNow, identity)
        : null;
      const curStateNow = get();
      const stampedQueue = curStateNow.queue
        .slice(Math.max(0, curStateNow.queueIndex))
        .map((t) => (t.addedBy?.displayName ? t : stampTrackAddedBy(t, identity)));
      const created = await createJamSession(sb, {
        hostUserId: myUserId,
        hostName: identity.displayName,
        currentTrack: baseTrack
          ? ({
              ...baseTrack,
              __jamSync: {
                positionSec: Number(Math.max(0, curStateNow.positionSec).toFixed(2)),
                updatedAtMs: Date.now(),
                isPlaying: curStateNow.isPlaying,
                djEnabled: false,
                crossfadeEnabled: curStateNow.safeCrossfade.enabled,
                crossfadeSec: curStateNow.safeCrossfade.durationSec,
                eqEnabled: curStateNow.userEq.enabled,
                eqPreset: curStateNow.userEq.preset,
                allowGuestPlaybackControls: allowPlaybackCtrl,
              },
            } as Track)
          : null,
        queue: stampedQueue,
        isPlaying: curStateNow.isPlaying,
        allowGuestDirectAdd: opts?.allowGuestDirectAdd ?? true,
        allowGuestPlaybackControls: allowPlaybackCtrl,
        maxRequestsPerGuest: opts?.maxRequestsPerGuest ?? 0,
      });
      processedJamRequestIds.clear();
      set({
        activeJamSession: { ...created, allowGuestPlaybackControls: allowPlaybackCtrl },
        activeJamRole: 'host',
        activeJamCode: created.code,
        activeJamRequests: [],
        activeJamParticipants: mergeJamParticipants({
          hostUserId: myUserId,
          hostName: identity.displayName,
          hostAvatarUrl: identity.avatarUrl ?? null,
        }),
        jamAllowGuestPlaybackControls: allowPlaybackCtrl,
        ...(opts?.openSheet !== false
          ? { nowPlayingOpen: true, nowPlayingTab: 'Cola' as const, jamInviteModalOpen: true }
          : {}),
      });
      subscribeJamRealtime(created.code);
      void get().refreshGlobalActiveJams();
      st.showToast(`Jam ${created.code} iniciada`);
      return created;
    };

    const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T> =>
      Promise.race([
        p,
        new Promise<T>((_, rej) =>
          setTimeout(() => rej(new Error('Tiempo de espera agotado al conectar con Jam')), ms)
        ),
      ]);

    try {
      return await withTimeout(runJamOpenAttempt(), 8000);
    } catch (firstErr) {
      const msg1 = firstErr instanceof Error ? firstErr.message : String(firstErr ?? '');
      if (/fetch|network|timeout|agotado/i.test(msg1)) {
        try {
          await sb.auth.refreshSession().catch(() => {});
          return await withTimeout(runJamOpenAttempt(), 8000);
        } catch (retryErr) {
          const finalMsg =
            retryErr instanceof Error && !/Failed to fetch/i.test(retryErr.message)
              ? retryErr.message
              : 'No se pudo conectar con la Jam. Comprueba tu conexión e inténtalo de nuevo.';
          st.showToast(finalMsg);
          throw new Error(finalMsg);
        }
      }
      st.showToast(msg1 || 'No se pudo abrir la Jam');
      throw firstErr;
    }
  },

  joinJamInApp: async (code, audioMode) => {
    const cleanCode = code.trim().toUpperCase().replace(/^.*\/JAM\//i, '').replace(/[^A-Z0-9]/g, '');
    if (cleanCode.length < 4) {
      get().showToast('Introduce un código de Jam válido');
      return null;
    }
    const [sess, reqs] = await Promise.all([
      fetchPublicJamSession(cleanCode),
      fetchPublicJamRequests(cleanCode),
    ]);
    if (!sess || !sess.active) {
      get().showToast(`La Jam ${cleanCode} no existe o ya terminó`);
      return null;
    }
    const st = get();
    const chosenMode = audioMode ?? st.jamGuestAudioMode;
    const isOwnHost = Boolean(st.authState.userId && sess.hostUserId === st.authState.userId);
    const syncMeta = extractJamSyncMeta(sess);
    const cleanTrack = sess.currentTrack
      ? (() => {
          const copy = { ...sess.currentTrack } as Track & { __jamSync?: unknown };
          delete copy.__jamSync;
          return copy;
        })()
      : null;
    const elapsedSec =
      syncMeta && syncMeta.isPlaying
        ? Math.max(0, (Date.now() - syncMeta.updatedAtMs) / 1000)
        : 0;
    const syncedPos = syncMeta
      ? Math.min(cleanTrack?.durationSec || 9999, syncMeta.positionSec + elapsedSec)
      : 0;

    const selfIdentity = getOwnAdderIdentity();
    set({
      activeJamSession: sess,
      activeJamRole: isOwnHost ? 'host' : 'guest',
      activeJamCode: sess.code,
      activeJamRequests: reqs,
      activeJamParticipants: mergeJamParticipants({
        hostUserId: sess.hostUserId,
        hostName: sess.hostName,
        selfParticipant: {
          clientId: jamClientId,
          userId: st.authState.userId ?? undefined,
          username: st.userProfile?.username,
          displayName: selfIdentity.displayName,
          avatarUrl: selfIdentity.avatarUrl ?? null,
          role: isOwnHost ? 'host' : 'guest',
          joinedAt: Date.now(),
        },
      }),
      jamGuestAudioMode: chosenMode,
      pendingJamJoinCode: null,
      nowPlayingOpen: true,
      nowPlayingTab: 'Cola',
      jamInviteModalOpen: false,
      ...(cleanTrack
        ? {
            currentTrack: cleanTrack,
            queue: sess.queue.length > 0 ? sess.queue : [cleanTrack],
            queueIndex: 0,
            durationSec: cleanTrack.durationSec,
            positionSec: syncedPos,
            isPlaying: !isOwnHost && chosenMode === 'host_only' ? false : sess.isPlaying,
          }
        : {}),
    });
    subscribeJamRealtime(sess.code);
    if (!isOwnHost && cleanTrack) {
      void syncGuestAudioToHost(cleanTrack, syncedPos, sess.isPlaying, true);
    }
    get().showToast(
      chosenMode === 'host_only'
        ? `Conectado a la Jam de ${sess.hostName} (solo altavoz del jefe)`
        : `Conectado a la Jam de ${sess.hostName} (${sess.code})`
    );
    return sess;
  },

  setJamAllowGuestPlaybackControls: (enabled) => {
    set((prev) => ({
      jamAllowGuestPlaybackControls: enabled,
      activeJamSession: prev.activeJamSession
        ? { ...prev.activeJamSession, allowGuestPlaybackControls: enabled }
        : prev.activeJamSession,
    }));
    const cur = get();
    if (cur.activeJamRole === 'host' && cur.activeJamSession?.active) {
      pushHostJamStateSoon();
    }
  },

  setJamGuestAudioMode: (mode) => {
    set({ jamGuestAudioMode: mode });
    const cur = get();
    if (cur.activeJamRole === 'guest' && cur.activeJamSession?.active) {
      if (mode === 'host_only') {
        try {
          audioEngine.pause();
        } catch {
          // ignore
        }
        set({ isPlaying: false });
        cur.showToast('Audio local pausado: sonando solo en el altavoz del jefe');
      } else {
        const meta = extractJamSyncMeta(cur.activeJamSession);
        const pos = meta
          ? meta.positionSec + (meta.isPlaying ? Math.max(0, (Date.now() - meta.updatedAtMs) / 1000) : 0)
          : cur.positionSec;
        const playing = Boolean(meta?.isPlaying ?? cur.activeJamSession.isPlaying);
        set({ isPlaying: playing, positionSec: pos });
        void syncGuestAudioToHost(cur.currentTrack, pos, playing, true);
        cur.showToast('Audio sincronizado también en este dispositivo');
      }
    }
  },

  openJamJoinPrompt: (code) => {
    const cleanCode = code.trim().toUpperCase().replace(/^.*\/JAM\//i, '').replace(/[^A-Z0-9]/g, '');
    if (cleanCode.length >= 4) {
      set({ pendingJamJoinCode: cleanCode });
    }
  },

  closeJamJoinPrompt: () => set({ pendingJamJoinCode: null }),

  refreshGlobalActiveJams: async () => {
    try {
      const sb = getSyncSupabaseClient() ?? getAnonSupabaseClient();
      const list = await listActiveGlobalJamSessions(sb);
      knownGlobalJamCodes = new Set(list.map((j) => j.code));
      globalJamsInitialized = true;
      set({ globalActiveJams: list });
    } catch {
      // ignore
    }
  },

  leaveOrEndJam: async (reason) => {
    const st = get();
    const sb = getSyncSupabaseClient();
    const sess = st.activeJamSession;
    const role = st.activeJamRole;
    cleanupJamRealtime();
    if (sb && sess && role === 'host') {
      await updateJamSessionState(sb, sess.code, { active: false }).catch(() => {});
      st.showToast(reason ?? 'Sala Jam finalizada');
    } else if (sess) {
      st.showToast(reason ?? 'Saliste de la Jam');
    }
    set({
      activeJamSession: null,
      activeJamRole: null,
      activeJamCode: null,
      activeJamRequests: [],
      activeJamParticipants: [],
      jamInviteModalOpen: false,
    });
  },

  checkJamIdleAutoEnd: async (nowMs) => runJamIdleAutoEndCheck(nowMs),

  addTrackToActiveJam: async (rawTrack, playNext = false) => {
    const st = get();
    const sess = st.activeJamSession;
    if (!sess) {
      if (playNext) st.playNextInQueue(rawTrack);
      else st.addToQueue(rawTrack);
      return;
    }
    const identity = getOwnAdderIdentity();
    const stamped = stampTrackAddedBy(canonicalizeTrackArtists(rawTrack), identity);
    if (st.activeJamRole === 'host') {
      if (playNext) st.playNextInQueue(stamped);
      else st.addToQueue(stamped);
      pushHostJamStateSoon();
      return;
    }
    if (playNext && sess.allowGuestDirectAdd) {
      await st.modifyJamQueueAsGuest('add_next', stamped.id, 0, stamped);
      return;
    }
    const created = await submitPublicJamRequest(
      sess.code,
      identity.displayName,
      stamped,
      sess.allowGuestDirectAdd,
      identity
    );
    set((prev) => ({
      activeJamRequests: [created, ...prev.activeJamRequests],
      ...(sess.allowGuestDirectAdd && prev.activeJamSession
        ? {
            activeJamSession: {
              ...prev.activeJamSession,
              queue: prev.activeJamSession.queue.some((q) => q.id === stamped.id)
                ? prev.activeJamSession.queue
                : [...prev.activeJamSession.queue, stamped],
            },
          }
        : {}),
    }));
    st.showToast(
      sess.allowGuestDirectAdd
        ? `«${stamped.title}» añadida a la cola de la Jam`
        : `«${stamped.title}» enviada para aprobación`
    );
  },

  modifyJamQueueAsGuest: async (op, targetTrackId, toUpNextIndex, rawTrack) => {
    const st = get();
    const sess = st.activeJamSession;
    if (!sess || !sess.active) return;
    const identity = getOwnAdderIdentity();
    const curTrackId = sess.currentTrack?.id ?? st.currentTrack.id;
    const upNext = sess.queue.filter((t) => t.id !== curTrackId);
    const currentHead = sess.queue.filter((t) => t.id === curTrackId);
    let nextUp = [...upNext];

    if (op === 'move') {
      const fromIdx = nextUp.findIndex((t) => t.id === targetTrackId);
      if (fromIdx >= 0) {
        const destIdx = Math.max(0, Math.min(nextUp.length - 1, toUpNextIndex ?? Math.max(0, fromIdx - 1)));
        const [moved] = nextUp.splice(fromIdx, 1);
        if (moved) nextUp.splice(destIdx, 0, moved);
      }
    } else if (op === 'remove') {
      nextUp = nextUp.filter((t) => t.id !== targetTrackId);
    } else if (op === 'add_next' && rawTrack) {
      const stamped = stampTrackAddedBy(canonicalizeTrackArtists(rawTrack), identity);
      nextUp = [stamped, ...nextUp.filter((t) => t.id !== stamped.id)];
    }

    const updatedQueue = [...currentHead, ...nextUp];
    set((prev) => ({
      activeJamSession: prev.activeJamSession
        ? { ...prev.activeJamSession, queue: updatedQueue }
        : prev.activeJamSession,
      queue: updatedQueue,
    }));

    const payloadTrack = rawTrack ? stampTrackAddedBy(canonicalizeTrackArtists(rawTrack), identity) : undefined;
    try {
      await submitPublicJamQueueOp(sess.code, identity.displayName, {
        __jamOp: op,
        targetTrackId,
        ...(typeof toUpNextIndex === 'number' ? { toUpNextIndex } : {}),
        ...(payloadTrack ? { track: payloadTrack } : {}),
      });
      if (op === 'add_next' && payloadTrack) {
        st.showToast(`«${payloadTrack.title}» sonará a continuación en la Jam`);
      } else if (op === 'remove') {
        st.showToast('Canción quitada de la cola de la Jam');
      }
    } catch {
      // keep optimistic UI if transient network issue
    }
  },

  approveJamRequest: async (req) => {
    const sb = getSyncSupabaseClient();
    if (!sb) return;
    await updateJamRequestStatus(sb, req.id, 'approved');
    processedJamRequestIds.add(req.id);
    if (req.track?.id) {
      const stamped = req.track.addedBy?.displayName
        ? req.track
        : stampTrackAddedBy(req.track, {
            displayName: req.guestName || 'Invitado',
            avatarUrl: req.track.addedBy?.avatarUrl ?? null,
          });
      get().addToQueue(stamped);
    }
    set((prev) => ({
      activeJamRequests: prev.activeJamRequests.map((item) =>
        item.id === req.id ? { ...item, status: 'approved' } : item
      ),
    }));
  },

  rejectJamRequest: async (req) => {
    const sb = getSyncSupabaseClient();
    if (!sb) return;
    await updateJamRequestStatus(sb, req.id, 'rejected');
    set((prev) => ({
      activeJamRequests: prev.activeJamRequests.map((item) =>
        item.id === req.id ? { ...item, status: 'rejected' } : item
      ),
    }));
  },

  updateJamSettings: async (patch) => {
    const st = get();
    const sb = getSyncSupabaseClient();
    if (!sb || !st.activeJamSession || st.activeJamRole !== 'host') return;
    const nextSess: JamSessionRecord = {
      ...st.activeJamSession,
      ...(patch.allowGuestDirectAdd !== undefined
        ? { allowGuestDirectAdd: patch.allowGuestDirectAdd }
        : {}),
      ...(patch.maxRequestsPerGuest !== undefined
        ? { maxRequestsPerGuest: patch.maxRequestsPerGuest }
        : {}),
    };
    set({ activeJamSession: nextSess });
    await updateJamSessionState(sb, nextSess.code, patch);
  },

  sendFriendRequestToUser: async (targetUserId) => {
    const st = get();
    const sb = getSyncSupabaseClient();
    if (!sb || !st.authState.userId) return;
    await sendFriendRequest(sb, st.authState.userId, targetUserId);
    const fList = await listFriendships(sb, st.authState.userId);
    set({ friends: fList });
  },

  respondToFriendRequest: async (friendshipId, status, username) => {
    const st = get();
    const sb = getSyncSupabaseClient();
    if (!sb || !st.authState.userId) return;
    await respondFriendRequest(sb, friendshipId, status);
    const fList = await listFriendships(sb, st.authState.userId);
    set({ friends: fList });
    if (status === 'accepted' && username) {
      st.showToast(`Ahora eres amigo de @${username}`);
    }
  },

  togglePlaylistCollaborative: async (playlistId) => {
    const st = get();
    const pl = st.playlists.find((p) => p.id === playlistId);
    if (!pl) return null;
    const nextCollab = !pl.isCollaborative;
    const sb = getSyncSupabaseClient();
    if (!sb || !st.authState.connected || !st.authState.userId) {
      await st.setPlaylistShareMetadata(playlistId, { isCollaborative: nextCollab });
      st.showToast(nextCollab ? 'Playlist marcada como colaborativa' : 'Modo solo lectura activado');
      return null;
    }
    const synced = await publishOrUpdateSharedPlaylistLink(sb, {
      ownerId: st.authState.userId,
      name: pl.name,
      description: pl.description,
      tracks: pl.tracks,
      isCollaborative: nextCollab,
      existingShareCode: pl.shareCode,
      ownerProfile: st.userProfile,
    });
    await st.setPlaylistShareMetadata(playlistId, {
      shareCode: synced.shareCode ?? pl.shareCode,
      isCollaborative: nextCollab,
      isPublicLink: true,
    });
    const nextShared = [
      synced,
      ...st.sharedPlaylists.filter((s) => s.id !== synced.id),
    ];
    set({ sharedPlaylists: nextShared });
    await syncSharedPlaylistsToLocalPlaylists(nextShared);
    st.showToast(
      nextCollab
        ? 'Playlist colaborativa activada — ¡invita a amigos o comparte el enlace!'
        : 'Playlist cambiada a solo lectura'
    );
    return synced;
  },

  inviteFriendToPlaylist: async (playlistIdOrSharedId, friendUserId) => {
    const st = get();
    const sb = getSyncSupabaseClient();
    if (!sb || !st.authState.connected || !st.authState.userId) {
      st.showToast('Inicia sesión para invitar colaboradores');
      return null;
    }
    let shared =
      st.sharedPlaylists.find((s) => s.id === playlistIdOrSharedId) ?? null;
    if (!shared) {
      const local = st.playlists.find((p) => p.id === playlistIdOrSharedId);
      if (local) {
        if (local.shareCode) {
          shared =
            st.sharedPlaylists.find(
              (s) => s.shareCode?.toUpperCase() === local.shareCode?.toUpperCase()
            ) ?? null;
        }
        if (!shared) {
          shared = await publishOrUpdateSharedPlaylistLink(sb, {
            ownerId: st.authState.userId,
            name: local.name,
            description: local.description,
            tracks: local.tracks,
            isCollaborative: true,
            existingShareCode: local.shareCode,
            ownerProfile: st.userProfile,
          });
          await st.setPlaylistShareMetadata(local.id, {
            shareCode: shared.shareCode ?? local.shareCode,
            isCollaborative: true,
            isPublicLink: true,
          });
        }
      }
    }
    if (!shared) return null;
    const updated = await inviteMemberToSharedPlaylist(sb, shared, friendUserId);
    set((prev) => ({
      sharedPlaylists: [
        updated,
        ...prev.sharedPlaylists.filter((item) => item.id !== updated.id),
      ],
    }));
    const friend = st.friends.find((f) => f.otherProfile.userId === friendUserId);
    st.showToast(
      friend
        ? `@${friend.otherProfile.username} añadido como colaborador`
        : 'Colaborador añadido al instante'
    );
    return updated;
  },

  createCollaborativePlaylist: async (name, friendIds = [], initialTracks = []) => {
    const st = get();
    const sb = getSyncSupabaseClient();
    if (!sb || !st.authState.userId) return null;
    const created = await createSharedPlaylist(sb, {
      ownerId: st.authState.userId,
      name: name.trim(),
      description: 'Playlist colaborativa en pMusic',
      kind: 'collab',
      memberIds: friendIds,
      tracks: initialTracks,
      isPublicLink: true,
      allowLinkEdit: true,
      ownerProfile: st.userProfile,
    });
    set((prev) => ({
      sharedPlaylists: [created, ...prev.sharedPlaylists.filter((s) => s.id !== created.id)],
    }));
    syncUserLibraryContextToEngine();
    st.showToast(`Playlist colaborativa «${created.name}» creada`);
    return created;
  },

  createBlendWithFriend: async (friend) => {
    const st = get();
    const sb = getSyncSupabaseClient();
    if (!sb || !st.authState.userId) return null;
    const friendUserId = friend.otherProfile.userId;
    set({ blendGeneratingForUserId: friendUserId });
    st.showToast(`Creando Blend de 100 canciones con @${friend.otherProfile.username}…`);
    try {
      const friendProfile =
        (await fetchFriendPublicProfile(sb, friendUserId).catch(() => null)) ??
        st.friendProfilesCache[friendUserId] ??
        null;
      if (friendProfile) {
        set((prev) => ({
          friendProfilesCache: { ...prev.friendProfilesCache, [friendUserId]: friendProfile },
        }));
      }

      const myTracks = [
        ...st.likedTracks.slice(0, 60).map((l) => l.track),
        ...st.playHistory.slice(0, 60).map((h) => h.track),
        ...st.playlists.flatMap((p) => p.tracks.slice(0, 20)),
        ...st.queue.slice(0, 20),
      ];
      const myTopArtistsStats = st.personalTopStats['30d']?.topArtists ?? [];
      const myArtists = Array.from(
        new Set([
          ...myTopArtistsStats.map((a) => a.title),
          ...st.favoriteArtists.map((f) => f.artistName),
          ...st.seedArtists.map((s) => s.displayName),
          ...myTracks.flatMap((t) => t.artists.slice(0, 2).map((a) => a.name)),
        ])
      ).slice(0, 10);

      const friendTopTracks = (friendProfile?.topTracks ?? []).map((x) => x.track).filter(Boolean);
      const friendPlaylistTracks = (friendProfile?.publicPlaylists ?? []).flatMap((p) =>
        (p.tracks ?? []).filter(Boolean)
      );
      const sharedWithFriendTracks = st.sharedPlaylists
        .filter((sp) => sp.ownerId === friendUserId || sp.memberIds.includes(friendUserId))
        .flatMap((sp) => sp.tracks);
      const friendLive = st.friendActivities[friendUserId];
      const friendLiveTrack: Track[] = friendLive?.trackId
        ? [
            {
              id: friendLive.trackId,
              title: friendLive.trackTitle,
              artists: [{ name: friendLive.trackArtist || 'Artista' }],
              durationSec: 180,
              thumbnailUrl: friendLive.thumbnailUrl ?? '',
              thumbnailHighUrl: friendLive.thumbnailUrl,
              source: 'youtube',
            },
          ]
        : [];
      const friendTracks = [
        ...friendTopTracks,
        ...friendPlaylistTracks,
        ...sharedWithFriendTracks,
        ...friendLiveTrack,
      ];
      const friendArtists = Array.from(
        new Set([
          ...(friendProfile?.topArtists ?? []).map((a) => a.artistName),
          ...friendTracks.flatMap((t) => t.artists.slice(0, 2).map((a) => a.name)),
          ...(friendLive?.trackArtist ? [friendLive.trackArtist] : []),
        ])
      ).slice(0, 10);

      // Fetch artist catalogs separately for both sides so we can build a symmetric 50/50 + bridge blend
      const mySeedSlice = myArtists.slice(0, 7);
      const friendSeedSlice = friendArtists.slice(0, 7);
      const [myArtistRes, friendArtistRes] = await Promise.all([
        Promise.allSettled(mySeedSlice.map((name) => musicProvider.getArtist(name, undefined, { name }))),
        Promise.allSettled(friendSeedSlice.map((name) => musicProvider.getArtist(name, undefined, { name }))),
      ]);

      const myExpansionPool: Track[] = [];
      const friendExpansionPool: Track[] = [];
      const myRelatedNames = new Set<string>();
      const friendRelatedNames = new Set<string>();

      for (const res of myArtistRes) {
        if (res.status !== 'fulfilled' || !res.value) continue;
        myExpansionPool.push(...res.value.topSongs.slice(0, 8), ...(res.value.appearances ?? []).slice(0, 4));
        for (const rel of res.value.relatedArtists.slice(0, 6)) {
          if (rel.name) myRelatedNames.add(rel.name.trim());
        }
      }
      for (const res of friendArtistRes) {
        if (res.status !== 'fulfilled' || !res.value) continue;
        friendExpansionPool.push(...res.value.topSongs.slice(0, 8), ...(res.value.appearances ?? []).slice(0, 4));
        for (const rel of res.value.relatedArtists.slice(0, 6)) {
          if (rel.name) friendRelatedNames.add(rel.name.trim());
        }
      }

      const myRelatedLow = new Set(Array.from(myRelatedNames).map((n) => n.toLowerCase()));
      const myArtistsLow = new Set(myArtists.map((n) => n.trim().toLowerCase()));
      const friendArtistsLow = new Set(friendArtists.map((n) => n.trim().toLowerCase()));
      const bridgeNames: string[] = [];
      for (const rel of friendRelatedNames) {
        const low = rel.toLowerCase();
        if (myRelatedLow.has(low) || myArtistsLow.has(low)) {
          bridgeNames.push(rel);
        }
      }
      for (const rel of myRelatedNames) {
        if (friendArtistsLow.has(rel.toLowerCase()) && !bridgeNames.includes(rel)) {
          bridgeNames.push(rel);
        }
      }

      const bridgePool: Track[] = [];
      const bridgeSeeds = bridgeNames.slice(0, 6);
      if (bridgeSeeds.length > 0) {
        const bridgeRes = await Promise.allSettled(
          bridgeSeeds.map((name) => musicProvider.getArtist(name, undefined, { name }))
        );
        for (const res of bridgeRes) {
          if (res.status !== 'fulfilled' || !res.value) continue;
          bridgePool.push(...res.value.topSongs.slice(0, 8));
        }
      }

      const extraPool: Track[] = [...st.exploreSimilarTracks];
      if (
        myTracks.length +
          friendTracks.length +
          myExpansionPool.length +
          friendExpansionPool.length +
          bridgePool.length <
        115
      ) {
        const qList = [...friendArtists.slice(0, 3), ...myArtists.slice(0, 3)].filter(Boolean);
        const searchRes = await Promise.allSettled(
          qList.map((q) => musicProvider.search(q, 'song'))
        );
        for (const sr of searchRes) {
          if (sr.status === 'fulfilled') extraPool.push(...sr.value.songs);
        }
      }

      const { score, tracks } = buildCurated100Blend({
        myTracks,
        myArtists,
        friendTracks,
        friendArtists,
        myExpansionPool,
        friendExpansionPool,
        bridgePool,
        extraPool,
        friendLabel: friend.otherProfile.username,
        myProfile: st.userProfile,
        friendProfile: friendProfile ?? friend.otherProfile,
        targetCount: 100,
      });

      const created = await createSharedPlaylist(sb, {
        ownerId: st.authState.userId,
        name: `Blend · ${st.userProfile?.displayName || 'Tú'} + ${friend.otherProfile.displayName}`,
        description: `Blend de ${tracks.length} canciones con @${friend.otherProfile.username} (${score}% de compatibilidad)`,
        kind: 'blend',
        memberIds: [friendUserId],
        tracks,
        compatibilityScore: score,
        ownerProfile: st.userProfile,
      });
      set((prev) => ({
        sharedPlaylists: [created, ...prev.sharedPlaylists.filter((s) => s.id !== created.id)],
      }));
      st.showToast(`Blend de ${created.tracks.length} canciones creado (${score}% match)`);
      return created;
    } finally {
      set({ blendGeneratingForUserId: null });
    }
  },

  setPublicProfileEnabled: (enabled) => {
    set({ publicProfileEnabled: enabled });
    persistPrefsFromStore(true);
    void get().syncOwnPublicSocialProfile();
  },

  openFriendProfile: async (userId) => {
    const cleanId = userId.trim();
    if (!cleanId) return;
    const prev = get().activeDetailView;
    set((s) => {
      const nextView: ActiveDetailView = { kind: 'friend_profile', userId: cleanId };
      return {
        detailViewHistory:
          prev && !(prev.kind === 'friend_profile' && prev.userId === cleanId)
            ? [...s.detailViewHistory, prev].slice(-6)
            : s.detailViewHistory,
        activeDetailView: nextView,
        spotlightOpen: false,
        nowPlayingOpen: false,
        ...buildNavPatch(s, s.activeTab, nextView),
      };
    });
    const sb = getSyncSupabaseClient();
    if (!sb) return;
    const loaded = await fetchFriendPublicProfile(sb, cleanId).catch(() => null);
    if (loaded) {
      set((prev) => ({
        friendProfilesCache: { ...prev.friendProfilesCache, [cleanId]: loaded },
      }));
    }
  },

  syncOwnPublicSocialProfile: async () => {
    const st = get();
    const sb = getSyncSupabaseClient();
    if (!sb || !st.authState.connected || !st.authState.userId) return;
    const events = loadLocalWrappedEvents();
    const stats = st.personalTopStats['30d'] ?? computePeriodTopStats(events, '30d');
    const localTracks = [
      ...st.likedTracks.map((l) => l.track),
      ...st.playHistory.map((h) => h.track),
      ...st.playlists.flatMap((p) => p.tracks),
    ];
    const trackByKey = new Map<string, Track>();
    for (const tr of localTracks) {
      if (!tr?.id) continue;
      trackByKey.set(tr.id, tr);
      trackByKey.set(tr.title.trim().toLowerCase(), tr);
    }

    const topTracks = (stats.topTracks ?? [])
      .slice(0, 10)
      .map((item) => {
        const matched = trackByKey.get(item.key) ?? trackByKey.get(item.title.trim().toLowerCase());
        const fallbackTrack: Track = matched ?? {
          id: item.key,
          title: item.title,
          artists: [{ name: item.subtitle || 'Artista' }],
          durationSec: 180,
          thumbnailUrl: item.thumbnailUrl ?? '',
          thumbnailHighUrl: item.thumbnailUrl,
          source: 'youtube',
        };
        return { track: fallbackTrack, plays: item.plays, minutes: item.minutes };
      });
    if (topTracks.length === 0) {
      for (const tr of st.likedTracks.slice(0, 10).map((l) => l.track)) {
        topTracks.push({ track: tr, plays: 1, minutes: Math.round((tr.durationSec || 180) / 60) });
      }
    }

    const topArtists = (stats.topArtists ?? []).slice(0, 10).map((a) => ({
      artistName: a.title,
      thumbnailUrl: a.thumbnailUrl,
      plays: a.plays,
      minutes: a.minutes,
    }));

    const sharedByCode = new Map<string, SharedPlaylistRecord>();
    for (const sp of st.sharedPlaylists) {
      if (sp.shareCode) sharedByCode.set(sp.shareCode.toUpperCase(), sp);
    }
    const publicPlaylists = st.playlists
      .filter((pl) => pl.tracks.length > 0 && !pl.id.startsWith('descubre_daily_'))
      .slice(0, 12)
      .map((pl) => {
        const matchedShared = pl.shareCode ? sharedByCode.get(pl.shareCode.toUpperCase()) : undefined;
        const app = st.playlistAppearances[pl.id];
        return {
          id: matchedShared?.id ?? pl.id,
          name: pl.name,
          description: pl.description,
          coverUrl:
            app?.coverUrl ||
            pl.coverUrl ||
            pl.tracks[0]?.thumbnailHighUrl ||
            pl.tracks[0]?.thumbnailUrl ||
            null,
          trackCount: pl.tracks.length,
          tracks: pl.tracks.slice(0, 20),
          shareCode: matchedShared?.shareCode ?? pl.shareCode ?? null,
          kind: matchedShared?.kind ?? ('local' as const),
        };
      });

    await syncOwnPublicProfileSnapshot(sb, st.authState.userId, {
      topTracks,
      topArtists,
      publicPlaylists,
      publicProfileEnabled: st.publicProfileEnabled,
    });
  },

  openChatWithFriend: async (friendUserId) => {
    const cleanId = friendUserId.trim();
    if (!cleanId) return;
    set({
      activeDetailView: null,
      activeTab: 'Social',
      socialSubTab: 'mensajes',
      activeChatFriendId: cleanId,
      unreadDmCounts: { ...get().unreadDmCounts, [cleanId]: 0 },
    });
    await get().loadDirectMessagesWithFriend(cleanId);
  },

  loadDirectMessagesWithFriend: async (friendUserId) => {
    const st = get();
    const sb = getSyncSupabaseClient();
    const myUserId = st.authState.userId;
    if (!sb || !myUserId || !friendUserId) return;
    const msgs = await listDirectMessagesWithFriend(sb, myUserId, friendUserId).catch(() => []);
    set((prev) => ({
      directMessagesByFriend: { ...prev.directMessagesByFriend, [friendUserId]: msgs },
      unreadDmCounts: { ...prev.unreadDmCounts, [friendUserId]: 0 },
    }));
    if (msgs.some((m) => m.recipientId === myUserId && !m.readAt)) {
      void markDirectMessagesRead(sb, myUserId, friendUserId).catch(() => {});
    }
  },

  sendFriendChatMessage: async (friendUserId, input) => {
    const st = get();
    const sb = getSyncSupabaseClient();
    const myUserId = st.authState.userId;
    if (!sb || !myUserId || !friendUserId) {
      st.showToast('Inicia sesión para enviar mensajes');
      return null;
    }
    const created = await sendDirectMessage(sb, {
      senderId: myUserId,
      recipientId: friendUserId,
      messageType: input.messageType,
      body: input.body,
      payload: input.payload ?? null,
    });
    set((prev) => {
      const existing = prev.directMessagesByFriend[friendUserId] ?? [];
      if (existing.some((m) => m.id === created.id)) return prev;
      return {
        directMessagesByFriend: {
          ...prev.directMessagesByFriend,
          [friendUserId]: [...existing, created],
        },
      };
    });
    return created;
  },

  sendJamInviteToFriendChat: async (friendUserId) => {
    const st = get();
    let sess = st.activeJamSession;
    if (!sess || !sess.active) {
      sess = await st.startJam({ openSheet: false });
    }
    if (!sess) return null;
    const hostName = sess.hostName || st.userProfile?.displayName || 'Anfitrión';
    const curTrack = sess.currentTrack ?? st.currentTrack;
    const sent = await get().sendFriendChatMessage(friendUserId, {
      messageType: 'jam',
      body: `Únete a la Jam de ${hostName} (${sess.code})`,
      payload: {
        jamCode: sess.code,
        jamHostName: hostName,
        jamTrackTitle: curTrack?.title,
        jamTrackArtist: curTrack?.artists?.map((a) => a.name).join(', '),
        jamTrackCover: curTrack?.thumbnailHighUrl ?? curTrack?.thumbnailUrl,
      },
    });
    if (sent) {
      get().showToast(`Invitación a Jam (${sess.code}) enviada por chat`);
    }
    return sent;
  },

  addTrackToCollaborativePlaylist: async (sharedId, track) => {
    const st = get();
    const sb = getSyncSupabaseClient();
    const target = st.sharedPlaylists.find((s) => s.id === sharedId);
    if (!sb || !target) return;
    const identity = getOwnAdderIdentity();
    const updated = await addTrackToSharedPlaylist(sb, target, canonicalizeTrackArtists(track), identity);
    set((prev) => ({
      sharedPlaylists: prev.sharedPlaylists.map((item) =>
        item.id === updated.id ? updated : item
      ),
    }));
    await syncSharedPlaylistsToLocalPlaylists([updated]);
    st.showToast(`«${track.title}» añadida por ${identity.displayName}`);
  },

  removeTrackFromCollaborativePlaylist: async (sharedId, trackId) => {
    const st = get();
    const sb = getSyncSupabaseClient();
    const target = st.sharedPlaylists.find((s) => s.id === sharedId);
    if (!sb || !target) return;
    const updated = await removeTrackFromSharedPlaylist(sb, target, trackId);
    set((prev) => ({
      sharedPlaylists: prev.sharedPlaylists.map((item) =>
        item.id === updated.id ? updated : item
      ),
    }));
    await syncSharedPlaylistsToLocalPlaylists([updated]);
    st.showToast('Eliminada de la playlist colaborativa');
  },

  joinSharedPlaylistLink: async (shareCode) => {
    const st = get();
    const sb = getSyncSupabaseClient();
    const found = await fetchSharedPlaylistByCode(shareCode, sb);
    if (!found) return null;
    if (sb && st.authState.connected && st.authState.userId && found.allowLinkEdit) {
      const joined = await joinSharedPlaylistByCode(sb, found, st.authState.userId);
      set((prev) => ({
        sharedPlaylists: [joined, ...prev.sharedPlaylists.filter((s) => s.id !== joined.id)],
      }));
      await syncSharedPlaylistsToLocalPlaylists([joined]);
      return joined;
    }
    return found;
  },

  updateUserProfile: async (input) => {
    const st = get();
    const currentUsername =
      input.username?.trim().toLowerCase().replace(/^@+/, '') ||
      st.userProfile?.username ||
      (st.authState.email?.split('@')[0] ?? 'usuario')
        .toLowerCase()
        .replace(/[^a-z0-9._]/g, '_')
        .slice(0, 20) ||
      `user_${Math.random().toString(36).slice(2, 6)}`;
    const safeUsername = /^[a-z0-9._]{3,24}$/.test(currentUsername)
      ? currentUsername
      : `pm_${Math.random().toString(36).slice(2, 8)}`;
    const updated = await syncEngine.upsertProfile!({
      username: safeUsername,
      displayName: input.displayName,
      avatarUrl: input.avatarUrl !== undefined ? input.avatarUrl : (st.userProfile?.avatarUrl ?? null),
    });
    set({
      userProfile: updated,
      authState: syncEngine.getAuthState(),
      needsProfileSetup: false,
    });
    void writeCachedProfile(updated.userId, updated);
    void syncEngine
      .rememberCurrentAccountSession({
        username: updated.username,
        displayName: updated.displayName,
        avatarUrl: updated.avatarUrl,
      })
      .then((slots) => set({ savedAccounts: slots }));
    get().showToast('Perfil actualizado en pMusic');
    return updated;
  },

  removeSeedArtist: async (artistKey) => {
    const current = recommendationEngine.getSeedArtists();
    const updated = current.filter((s) => s.artistKey !== artistKey);
    await recommendationEngine.updateSeedArtists(updated);
    set({
      seedArtists: recommendationEngine.getSeedArtists(),
      affinityProfile: recommendationEngine.getAffinityProfile(),
    });
  },

  resetTasteProfile: async () => {
    await recommendationEngine.resetTastes();
    const resetOwner = get().authState.connected ? get().authState.userId : null;
    const rawResetShelves = await recommendationEngine.buildHomeShelves();
    const shelves = syncEditorialMixesFromShelves(rawResetShelves, resetOwner, {
      forceReset: true,
      markDescubreScan: true,
    });
    saveCachedHomeShelves(shelves, resetOwner);
    set({
      seedArtists: recommendationEngine.getSeedArtists(),
      affinityProfile: recommendationEngine.getAffinityProfile(),
      playHistory: [],
      homeShelves: shelves,
    });
  },

  refreshHomeRecommendations: async (clearHistory = false) => {
    if (clearHistory) {
      await recommendationEngine.clearPlayHistory();
      await libraryStore.setPlayHistory([]);
    }
    syncUserLibraryContextToEngine();
    const rawShelves = await recommendationEngine.buildHomeShelves();
    const ownerForRefresh = get().authState.connected ? get().authState.userId : null;
    const mergedRaw = clearHistory
      ? rawShelves
      : mergeProtectedEditorialShelves(get().homeShelves, rawShelves);
    const shelves = syncEditorialMixesFromShelves(mergedRaw, ownerForRefresh, {
      forceReset: clearHistory,
      markDescubreScan: true,
    });
    saveCachedHomeShelves(shelves, ownerForRefresh);
    if (get().authState.connected) persistPrefsFromStore();
    const allRealTracks = Array.from(
      new Map(shelves.flatMap((s) => s.tracks ?? []).map((t) => [t.id, t])).values()
    );
    set((prev) => {
      const canSeedDefault =
        !hasUserPlayedThisSession &&
        !prev.isPlaying &&
        isFallbackDefaultTrack(prev.currentTrack) &&
        !isRealPlaybackSnapshot(readLastPlaybackSnapshot());
      return {
        playHistory: libraryStore.getPlayHistory(),
        affinityProfile: recommendationEngine.getAffinityProfile(),
        homeShelves: shelves,
        ...(allRealTracks.length > 0 && canSeedDefault
          ? {
              currentTrack: allRealTracks[0]!,
              queue: allRealTracks.slice(0, 10),
              recommendedQueue: allRealTracks.slice(10, 20),
              queueIndex: 0,
              durationSec: allRealTracks[0]!.durationSec,
              positionSec: 0,
            }
          : {}),
      };
    });
    get().showToast(
      clearHistory
        ? 'Historial y recomendaciones de inicio reiniciados'
        : 'Recomendaciones de inicio actualizadas'
    );
    if (isLiveRuntime()) {
      for (const hotTrack of allRealTracks.slice(0, 2)) {
        get().prefetchTrackStream(hotTrack, true);
      }
    }
  },

  setLibraryCategory: (cat) => set({ libraryCategory: cat }),
  setLibraryFilterQuery: (q) => set({ libraryFilterQuery: q }),

  recordPlaylistPlay: (playlist) => {
    const key = normalizePlaylistStatKey(playlist.name);
    if (!key) return;
    set((prev) => {
      const existing = prev.playlistPlayCounts[key];
      return {
        playlistPlayCounts: {
          ...prev.playlistPlayCounts,
          [key]: {
            name: playlist.name,
            count: (existing?.count ?? 0) + 1,
            lastPlayedAt: Date.now(),
          },
        },
      };
    });
    persistPrefsFromStore();
  },

  createPlaylist: async (name, description, tracks) => {
    const initialCollage =
      tracks && tracks.length > 0 ? pickRandomCollageCovers(tracks, 4) : undefined;
    const created = await libraryStore.createPlaylist({
      name,
      description,
      tracks,
      ...(initialCollage && initialCollage.length > 0 ? { collageUrls: initialCollage } : {}),
    });
    set((prev) => ({
      playlists: getOrderedPlaylists(),
      ...(initialCollage && initialCollage.length > 0
        ? {
            playlistAppearances: {
              ...prev.playlistAppearances,
              [created.id]: {
                ...(prev.playlistAppearances[created.id] ?? {}),
                collageUrls: initialCollage,
              },
            },
          }
        : {}),
    }));
    syncUserLibraryContextToEngine();
    scheduleLibraryCloudSync();
    return created;
  },

  renamePlaylist: async (playlistId, name) => {
    await libraryStore.updatePlaylist(playlistId, { name });
    set({ playlists: getOrderedPlaylists() });
    scheduleLibraryCloudSync();
  },

  deletePlaylist: async (playlistId) => {
    const st = get();
    const existing = st.playlists.find((p) => p.id === playlistId);
    const linkedShared = existing?.shareCode
      ? st.sharedPlaylists.find(
          (s) => s.shareCode?.toUpperCase() === existing.shareCode?.toUpperCase()
        )
      : undefined;

    await libraryStore.deletePlaylist(playlistId);

    const sb = getSyncSupabaseClient();
    if (sb && linkedShared && st.authState.connected && st.authState.userId) {
      await deleteOrLeaveSharedPlaylist(sb, linkedShared, st.authState.userId).catch(() => {});
    }

    set((prev) => {
      const nextApps = { ...prev.playlistAppearances };
      delete nextApps[playlistId];
      if (linkedShared) delete nextApps[linkedShared.id];

      const isViewingDeletedLocal =
        prev.activeDetailView?.kind === 'local_playlist' &&
        prev.activeDetailView.playlistId === playlistId;
      const isViewingDeletedShared =
        Boolean(linkedShared) &&
        prev.activeDetailView?.kind === 'shared_playlist' &&
        prev.activeDetailView.sharedId === linkedShared!.id;

      return {
        ...(isMobileHardwareVolumeRuntime() ? { volume: 1.0 } : {}),
        playlists: getOrderedPlaylists(),
        sharedPlaylists: linkedShared
          ? prev.sharedPlaylists.filter((s) => s.id !== linkedShared.id)
          : prev.sharedPlaylists,
        playlistAppearances: nextApps,
        activeDetailView:
          isViewingDeletedLocal || isViewingDeletedShared ? null : prev.activeDetailView,
        detailViewHistory: prev.detailViewHistory.filter(
          (v) =>
            !(v.kind === 'local_playlist' && v.playlistId === playlistId) &&
            !(linkedShared && v.kind === 'shared_playlist' && v.sharedId === linkedShared.id)
        ),
        playlistContextMenu:
          prev.playlistContextMenu?.playlistId === playlistId ? null : prev.playlistContextMenu,
      };
    });
    syncUserLibraryContextToEngine();
    scheduleLibraryCloudSync();
    persistPrefsFromStore();
    get().showToast('Playlist eliminada');
  },

  deleteOrLeaveSharedPlaylistById: async (sharedId) => {
    const st = get();
    const target = st.sharedPlaylists.find((s) => s.id === sharedId);
    if (!target) return;

    const sb = getSyncSupabaseClient();
    let action: 'deleted' | 'left' =
      target.ownerId === st.authState.userId ? 'deleted' : 'left';
    if (sb && st.authState.connected && st.authState.userId) {
      action = await deleteOrLeaveSharedPlaylist(sb, target, st.authState.userId).catch(
        () => action
      );
    }

    const mirroredLocal = target.shareCode
      ? st.playlists.find(
          (p) => p.shareCode?.toUpperCase() === target.shareCode?.toUpperCase()
        )
      : undefined;
    if (mirroredLocal) {
      await libraryStore.deletePlaylist(mirroredLocal.id);
    }

    set((prev) => {
      const nextApps = { ...prev.playlistAppearances };
      delete nextApps[sharedId];
      if (mirroredLocal) delete nextApps[mirroredLocal.id];
      const isViewingDeleted =
        (prev.activeDetailView?.kind === 'shared_playlist' &&
          prev.activeDetailView.sharedId === sharedId) ||
        (Boolean(mirroredLocal) &&
          prev.activeDetailView?.kind === 'local_playlist' &&
          prev.activeDetailView.playlistId === mirroredLocal!.id);
      return {
        sharedPlaylists: prev.sharedPlaylists.filter((s) => s.id !== sharedId),
        playlists: getOrderedPlaylists(),
        playlistAppearances: nextApps,
        activeDetailView: isViewingDeleted ? null : prev.activeDetailView,
        detailViewHistory: prev.detailViewHistory.filter(
          (v) =>
            !(v.kind === 'shared_playlist' && v.sharedId === sharedId) &&
            !(mirroredLocal && v.kind === 'local_playlist' && v.playlistId === mirroredLocal.id)
        ),
        playlistContextMenu:
          prev.playlistContextMenu?.playlistId === sharedId ? null : prev.playlistContextMenu,
      };
    });
    syncUserLibraryContextToEngine();
    scheduleLibraryCloudSync();
    persistPrefsFromStore();
    get().showToast(
      action === 'deleted' ? 'Playlist eliminada' : 'Has salido de la lista colaborativa'
    );
  },

  openPlaylistContextMenu: (kind, playlistId, x, y) => {
    set({ playlistContextMenu: { kind, playlistId, x, y }, trackMenu: null, collectionMenu: null });
  },

  closePlaylistContextMenu: () => set({ playlistContextMenu: null }),

  openPlaylistAppearanceModal: (kind, playlistId) => {
    set({ playlistAppearanceModal: { kind, playlistId }, playlistContextMenu: null });
  },

  closePlaylistAppearanceModal: () => set({ playlistAppearanceModal: null }),

  updatePlaylistAppearance: async (kind, playlistId, patch) => {
    const prevApp = get().playlistAppearances[playlistId] ?? {};
    const nextApp: PlaylistAppearanceEntry = {
      ...prevApp,
      ...(patch.coverUrl !== undefined ? { coverUrl: patch.coverUrl || null } : {}),
      ...(patch.collageUrls !== undefined ? { collageUrls: patch.collageUrls } : {}),
      ...(patch.bannerUrl !== undefined ? { bannerUrl: patch.bannerUrl || null } : {}),
      ...(patch.bannerEnabled !== undefined ? { bannerEnabled: patch.bannerEnabled } : {}),
      ...(patch.coverStyleSeed !== undefined ? { coverStyleSeed: patch.coverStyleSeed } : {}),
    };

    if (kind === 'local') {
      await libraryStore.updatePlaylist(playlistId, {
        ...(patch.coverUrl !== undefined ? { coverUrl: patch.coverUrl ?? '' } : {}),
        ...(patch.collageUrls !== undefined ? { collageUrls: patch.collageUrls } : {}),
        ...(patch.bannerUrl !== undefined ? { bannerUrl: patch.bannerUrl } : {}),
        ...(patch.bannerEnabled !== undefined ? { bannerEnabled: patch.bannerEnabled } : {}),
        ...(patch.coverStyleSeed !== undefined ? { coverStyleSeed: patch.coverStyleSeed } : {}),
      });
      set((prev) => ({
        playlists: getOrderedPlaylists(),
        playlistAppearances: {
          ...prev.playlistAppearances,
          [playlistId]: nextApp,
        },
      }));
    } else {
      set((prev) => ({
        playlistAppearances: {
          ...prev.playlistAppearances,
          [playlistId]: nextApp,
        },
      }));
    }
    scheduleLibraryCloudSync(true);
    persistPrefsFromStore(true);
    syncAndroidWidgetRecents();
  },

  downloadPlaylistOffline: async (playlistId, tracks, playlistName) => {
    const st = get();
    const nextAutoIds = st.offlineAutoPlaylistIds.includes(playlistId)
      ? st.offlineAutoPlaylistIds
      : [...st.offlineAutoPlaylistIds, playlistId];
    if (nextAutoIds !== st.offlineAutoPlaylistIds) {
      writeOfflineAutoPlaylistIds(nextAutoIds);
      set({ offlineAutoPlaylistIds: nextAutoIds });
    }

    const pending = tracks.filter(
      (t) => Boolean(t?.id) && st.offlineDownloads[t.id] !== 'downloaded'
    );
    if (pending.length === 0) {
      st.showToast(
        playlistName
          ? `«${playlistName}» ya está descargada offline`
          : 'Playlist ya descargada offline'
      );
      return;
    }

    if (st.wifiOnlyDownloads && isMeteredOrCellularNetwork()) {
      st.showToast('Descargas pausadas: modo Solo Wi-Fi activo');
      return;
    }

    activePlaylistDownloadCancelled = false;
    set({
      playlistDownloadProgress: { playlistId, completed: 0, total: pending.length },
    });

    let completed = 0;
    let nextIdx = 0;
    const concurrency = 8;

    const worker = async () => {
      while (!activePlaylistDownloadCancelled) {
        const idx = nextIdx++;
        if (idx >= pending.length) break;
        const track = pending[idx]!;
        try {
          await get().downloadTrackOffline(track, { skipPostScan: true, silent: true });
        } catch {
          // downloadTrackOffline records per-track error state safely
        }
        completed++;
        if (!activePlaylistDownloadCancelled) {
          set({
            playlistDownloadProgress: {
              playlistId,
              completed,
              total: pending.length,
            },
          });
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(concurrency, pending.length) }, () => worker())
    );

    // Final batch flush of offline IDs & metadata once after parallel downloads finish
    try {
      const entries = await defaultPlatformBridge.offlineStorage.listOfflineIds();
      const stAfter = get();
      writeOfflineTrackMeta(stAfter.offlineTrackMeta);
      writeOfflineQualityMap(stAfter.offlineTrackQualityMap);
      set({ offlineEntries: entries });
    } catch {
      // ignore batch flush error
    }

    const wasCancelled = activePlaylistDownloadCancelled;
    activePlaylistDownloadCancelled = false;
    set({ playlistDownloadProgress: null });
    if (!wasCancelled) {
      get().showToast(
        playlistName
          ? `Playlist «${playlistName}» descargada offline`
          : 'Playlist descargada offline'
      );
    }
  },

  cancelPlaylistDownload: () => {
    activePlaylistDownloadCancelled = true;
    set({ playlistDownloadProgress: null });
    get().showToast('Descarga de playlist cancelada');
  },

  duplicatePlaylist: async (playlistId) => {
    const src = get().playlists.find((p) => p.id === playlistId);
    if (!src) return null;
    const created = await libraryStore.createPlaylist({
      name: `${src.name} (copia)`,
      description: src.description,
      tracks: [...src.tracks],
    });
    set({ playlists: getOrderedPlaylists() });
    scheduleLibraryCloudSync();
    get().showToast(`Playlist «${created.name}» creada`);
    return created;
  },

  copyPlaylistTracksTo: async (sourcePlaylistId, targetPlaylistId) => {
    const src = get().playlists.find((p) => p.id === sourcePlaylistId);
    const dst = get().playlists.find((p) => p.id === targetPlaylistId);
    if (!src || !dst) return 0;
    let added = 0;
    for (const track of src.tracks) {
      if (!dst.tracks.some((ex) => ex.id === track.id)) {
        await libraryStore.addTrackToPlaylist(dst.id, track);
        added++;
      }
    }
    set({ playlists: getOrderedPlaylists() });
    if (added > 0) scheduleLibraryCloudSync();
    get().showToast(
      added > 0
        ? `${added} ${added === 1 ? 'pista añadida' : 'pistas añadidas'} a «${dst.name}»`
        : `Todas las canciones ya estaban en «${dst.name}»`
    );
    return added;
  },

  addTrackToPlaylist: async (playlistId, track) => {
    const existing = get().playlists.find((p) => p.id === playlistId);
    const stamped = existing?.isCollaborative
      ? stampTrackAddedBy(canonicalizeTrackArtists(track), getOwnAdderIdentity())
      : canonicalizeTrackArtists(track);
    const alreadyIn = Boolean(
      existing?.tracks.some((t) => areTracksDuplicate(t, stamped))
    );
    if (alreadyIn) {
      if (existing) {
        get().showToast(`Ya estaba en «${existing.name}»`);
      }
      return;
    }
    await libraryStore.addTrackToPlaylist(playlistId, stamped);
    await recommendationEngine.recordSignal(stamped, 'add_to_playlist');

    // Freeze collage once built at creation or once initial empty playlist fills its first 4 unique covers.
    const stBeforeCover = get();
    const curApp = stBeforeCover.playlistAppearances[playlistId];
    const hasCustomCover = Boolean(
      (curApp && 'coverUrl' in curApp ? curApp.coverUrl : existing?.coverUrl)?.trim() &&
        !(
          existing &&
          existing.coverUrl &&
          existing.tracks.some(
            (t) =>
              t.thumbnailUrl === existing.coverUrl || t.thumbnailHighUrl === existing.coverUrl
          )
        )
    );
    const existingCollage = (curApp?.collageUrls ?? existing?.collageUrls ?? []).filter(Boolean);
    const addedThumb = (stamped.thumbnailHighUrl ?? stamped.thumbnailUrl ?? '').trim();
    let updatedCollage: string[] | null = null;
    if (
      !hasCustomCover &&
      addedThumb &&
      existing &&
      existing.tracks.length < 4 &&
      existingCollage.length < 4 &&
      !existingCollage.includes(addedThumb)
    ) {
      updatedCollage = [...existingCollage, addedThumb].slice(0, 4);
      await libraryStore.updatePlaylist(playlistId, { collageUrls: updatedCollage });
    }

    scheduleLibraryCloudSync();
    const sb = getSyncSupabaseClient();
    const st = get();
    if (sb && existing?.isCollaborative && existing.shareCode && st.authState.connected) {
      const linked = st.sharedPlaylists.find(
        (s) => s.shareCode?.toUpperCase() === existing.shareCode?.toUpperCase()
      );
      if (linked) {
        void addTrackToSharedPlaylist(sb, linked, stamped, getOwnAdderIdentity()).then((updated) => {
          set((prev) => ({
            sharedPlaylists: prev.sharedPlaylists.map((item) =>
              item.id === updated.id ? updated : item
            ),
          }));
        }).catch(() => {});
      }
    }
    set((prev) => ({
      playlists: getOrderedPlaylists(),
      affinityProfile: recommendationEngine.getAffinityProfile(),
      ...(updatedCollage
        ? {
            playlistAppearances: {
              ...prev.playlistAppearances,
              [playlistId]: {
                ...(prev.playlistAppearances[playlistId] ?? {}),
                collageUrls: updatedCollage,
              },
            },
          }
        : {}),
    }));
    syncUserLibraryContextToEngine();
    if (existing) {
      get().showToast(`Añadida a «${existing.name}»`);
    }
    if (
      st.offlineAutoPlaylistIds.includes(playlistId) &&
      !(st.wifiOnlyDownloads && isMeteredOrCellularNetwork())
    ) {
      void get().downloadTrackOffline(stamped, { silent: true });
    }
  },

  removePlaylistDuplicates: async (playlistId) => {
    const existing = get().playlists.find((p) => p.id === playlistId);
    if (!existing) return 0;
    const { duplicateCount, uniqueTracks } = findPlaylistDuplicates(existing.tracks);
    if (duplicateCount === 0) {
      get().showToast('No hay canciones duplicadas en esta playlist');
      return 0;
    }
    await libraryStore.replacePlaylistTracks(playlistId, uniqueTracks);
    set({ playlists: getOrderedPlaylists() });
    syncUserLibraryContextToEngine();
    scheduleLibraryCloudSync();
    get().showToast(
      duplicateCount === 1
        ? '1 canción duplicada eliminada'
        : `${duplicateCount} canciones duplicadas eliminadas`
    );
    return duplicateCount;
  },

  removePlaylistTrackIndices: async (playlistId, indices) => {
    const existing = get().playlists.find((p) => p.id === playlistId);
    if (!existing || indices.length === 0) return 0;
    const removeSet = new Set(indices.filter((i) => Number.isInteger(i) && i >= 0 && i < existing.tracks.length));
    if (removeSet.size === 0) return 0;
    const nextTracks = existing.tracks.filter((_, idx) => !removeSet.has(idx));
    await libraryStore.replacePlaylistTracks(playlistId, nextTracks);
    set({ playlists: getOrderedPlaylists() });
    syncUserLibraryContextToEngine();
    scheduleLibraryCloudSync();
    get().showToast(
      removeSet.size === 1
        ? '1 canción eliminada de la playlist'
        : `${removeSet.size} canciones eliminadas de la playlist`
    );
    return removeSet.size;
  },

  removeTrackFromPlaylist: async (playlistId, trackId) => {
    const existing = get().playlists.find((p) => p.id === playlistId);
    await libraryStore.removeTrackFromPlaylist(playlistId, trackId);
    set({ playlists: getOrderedPlaylists() });
    syncUserLibraryContextToEngine();
    scheduleLibraryCloudSync();
    const sb = getSyncSupabaseClient();
    const st = get();
    if (sb && existing?.isCollaborative && existing.shareCode && st.authState.connected) {
      const linked = st.sharedPlaylists.find(
        (s) => s.shareCode?.toUpperCase() === existing.shareCode?.toUpperCase()
      );
      if (linked) {
        void removeTrackFromSharedPlaylist(sb, linked, trackId).then((updated) => {
          set((prev) => ({
            sharedPlaylists: prev.sharedPlaylists.map((item) =>
              item.id === updated.id ? updated : item
            ),
          }));
        }).catch(() => {});
      }
    }
    get().showToast('Eliminada de la playlist');
  },

  reorderPlaylistTrack: async (playlistId, fromIndex, toIndex) => {
    const current = get().playlists;
    const plIdx = current.findIndex((p) => p.id === playlistId);
    if (plIdx >= 0) {
      const target = current[plIdx]!;
      if (
        fromIndex >= 0 &&
        fromIndex < target.tracks.length &&
        toIndex >= 0 &&
        toIndex < target.tracks.length &&
        fromIndex !== toIndex
      ) {
        const nextTracks = target.tracks.slice();
        const [moved] = nextTracks.splice(fromIndex, 1);
        if (moved) {
          nextTracks.splice(toIndex, 0, moved);
          const nextPlaylists = current.slice();
          nextPlaylists[plIdx] = {
            ...target,
            tracks: nextTracks,
            updatedAt: new Date().toISOString(),
          };
          set({ playlists: nextPlaylists });
        }
      }
    }
    await libraryStore.reorderPlaylistTrack(playlistId, fromIndex, toIndex);
    const syncedPlaylists = libraryStore.getPlaylists();
    if (syncedPlaylists.some((p) => p.id === playlistId)) {
      set({ playlists: sortPlaylistsWithSavedOrder(syncedPlaylists) });
    }
    scheduleLibraryCloudSync();
  },

  reorderPlaylistTracksBlock: async (playlistId, fromIndices, targetIndex, anchorIndex) => {
    const current = get().playlists;
    const plIdx = current.findIndex((p) => p.id === playlistId);
    if (plIdx >= 0) {
      const target = current[plIdx]!;
      const nextTracks = computeBlockReorderedTracks(
        target.tracks,
        fromIndices,
        targetIndex,
        anchorIndex
      );
      const nextPlaylists = current.slice();
      nextPlaylists[plIdx] = {
        ...target,
        tracks: nextTracks,
        updatedAt: new Date().toISOString(),
      };
      set({ playlists: nextPlaylists });
    }
    await libraryStore.reorderPlaylistTracksBlock(playlistId, fromIndices, targetIndex, anchorIndex);
    const syncedPlaylists = libraryStore.getPlaylists();
    if (syncedPlaylists.some((p) => p.id === playlistId)) {
      set({ playlists: sortPlaylistsWithSavedOrder(syncedPlaylists) });
    }
    scheduleLibraryCloudSync();
  },

  addTracksToPlaylistBatch: async (playlistId, tracks) => {
    const cleanList = tracks.filter((t) => Boolean(t?.id));
    if (cleanList.length === 0) return 0;
    const existing = get().playlists.find((p) => p.id === playlistId);
    if (!existing) return 0;
    const identity = getOwnAdderIdentity();
    const toAppend: Track[] = [];
    for (const raw of cleanList) {
      const canon = canonicalizeTrackArtists(raw);
      const isDup =
        existing.tracks.some((t) => areTracksDuplicate(t, canon)) ||
        toAppend.some((t) => areTracksDuplicate(t, canon));
      if (isDup) continue;
      toAppend.push(canon.addedBy?.displayName ? canon : stampTrackAddedBy(canon, identity));
    }
    if (toAppend.length === 0) {
      get().showToast(`Esas canciones ya estaban en «${existing.name}»`);
      return 0;
    }
    const merged = [...existing.tracks, ...toAppend];
    await libraryStore.replacePlaylistTracks(playlistId, merged);
    set({ playlists: sortPlaylistsWithSavedOrder(libraryStore.getPlaylists()) });
    syncUserLibraryContextToEngine();
    scheduleLibraryCloudSync();
    get().showToast(
      toAppend.length === 1
        ? `1 canción añadida a «${existing.name}»`
        : `${toAppend.length} canciones añadidas a «${existing.name}»`
    );
    return toAppend.length;
  },

  reorderPlaylists: (fromId, toId) => {
    if (!fromId || !toId || fromId === toId) return;
    set((prev) => {
      const next = prev.playlists.slice();
      const fromIdx = next.findIndex((p) => p.id === fromId);
      const toIdx = next.findIndex((p) => p.id === toId);
      if (fromIdx < 0 || toIdx < 0) return {};
      const [moved] = next.splice(fromIdx, 1);
      if (!moved) return {};
      next.splice(toIdx, 0, moved);
      writeSavedPlaylistOrder(next.map((p) => p.id));
      return { playlists: next };
    });
  },

  likeTrackIfNeeded: async (track) => {
    if (libraryStore.isTrackLiked(track.id)) {
      get().showToast('Ya estaba en Canciones que te gustan');
      return;
    }
    await get().toggleLike(track);
    get().showToast('Añadida a Canciones que te gustan');
  },

  searchTracksForPlaylist: async (query) => {
    const q = query.trim();
    if (!q) return get().searchResults.songs.slice(0, 12);
    try {
      const bundle = await musicProvider.search(q, 'song');
      if (bundle.songs.length > 0) return bundle.songs.slice(0, 16);
    } catch {
      // fall back to public catalog
    }
    try {
      return await searchPublicCatalog(q);
    } catch {
      return [];
    }
  },

  dismissPlaylistRecommendation: (playlistId, trackId) => {
    if (!playlistId || !trackId) return;
    set((prev) => {
      const existing = prev.dismissedPlaylistRecs[playlistId] ?? [];
      if (existing.includes(trackId)) return prev;
      return {
        dismissedPlaylistRecs: {
          ...prev.dismissedPlaylistRecs,
          [playlistId]: [...existing, trackId].slice(-250),
        },
      };
    });
    persistPrefsFromStore();
  },

  fetchPlaylistRecommendations: async (playlistId, options) => {
    const st = get();
    const pl = st.playlists.find((p) => p.id === playlistId);
    if (!pl) return [];

    const dismissed = new Set(st.dismissedPlaylistRecs[playlistId] ?? []);
    const excludedIds = new Set<string>([
      ...pl.tracks.map((t) => t.id),
      ...dismissed,
      ...(options?.excludeIds ?? []),
    ]);
    const excludedKeys = new Set<string>(pl.tracks.map((t) => normalizeTrackMetaKey(t)));
    if (options?.seedTrack) {
      excludedIds.add(options.seedTrack.id);
      excludedKeys.add(normalizeTrackMetaKey(options.seedTrack));
    }

    const candidates = new Map<string, Track>();
    const pushCand = (t: Track) => {
      if (!t?.id || excludedIds.has(t.id)) return;
      const key = normalizeTrackMetaKey(t);
      if (excludedKeys.has(key)) return;
      excludedKeys.add(key);
      candidates.set(t.id, t);
    };

    const playlistSeeds = [...pl.tracks];
    // Pick up to 5 distributed seeds across playlist + explicit seedTrack just added
    const seedTracks: Track[] = [];
    if (options?.seedTrack) seedTracks.push(options.seedTrack);
    if (playlistSeeds.length > 0) {
      const step = Math.max(1, Math.floor(playlistSeeds.length / 4));
      for (let i = playlistSeeds.length - 1; i >= 0 && seedTracks.length < 5; i -= step) {
        const cand = playlistSeeds[i]!;
        if (!seedTracks.some((s) => s.id === cand.id)) seedTracks.push(cand);
      }
    }
    if (seedTracks.length === 0) {
      seedTracks.push(st.currentTrack);
    }

    const artistSeeds = Array.from(
      new Set([
        ...(options?.seedTrack?.artists.map((a) => a.name) ?? []),
        ...pl.tracks.flatMap((t) => t.artists.map((a) => a.name)),
      ])
    ).slice(0, 4);

    const [relRes, artRes] = await Promise.all([
      Promise.allSettled(seedTracks.map((t) => musicProvider.getRelated(t.id))),
      Promise.allSettled(artistSeeds.map((name) => musicProvider.getArtist(name))),
    ]);

    const relatedArtistNames: string[] = [];
    const olderAlbumsToSample: AlbumSummary[] = [];

    for (const r of relRes) {
      if (r.status !== 'fulfilled') continue;
      for (const t of r.value.tracks ?? []) pushCand(t);
      for (const ar of r.value.artists ?? []) {
        if (!artistSeeds.some((s) => s.toLowerCase() === ar.name.toLowerCase())) {
          relatedArtistNames.push(ar.name);
        }
      }
    }
    for (const r of artRes) {
      if (r.status !== 'fulfilled') continue;
      for (const t of r.value.topSongs ?? []) pushCand(t);
      for (const relAr of r.value.relatedArtists ?? []) {
        if (!artistSeeds.some((s) => s.toLowerCase() === relAr.name.toLowerCase())) {
          relatedArtistNames.push(relAr.name);
        }
      }
      // Also pick older albums (skip index 0 which is typically the newest album) so older classics & deep cuts appear
      const older = [...(r.value.albums ?? [])]
        .sort((a, b) => (a.year ?? 2020) - (b.year ?? 2020))
        .slice(0, 2);
      olderAlbumsToSample.push(...older);
    }

    // Second wave: fetch related artists & older albums so recommendations span eras & albums, not just this year
    const uniqRelatedArtists = Array.from(new Set(relatedArtistNames)).slice(0, 4);
    const uniqOlderAlbums = olderAlbumsToSample
      .filter((a, i, arr) => arr.findIndex((x) => x.id === a.id) === i)
      .slice(0, 3);
    if (uniqRelatedArtists.length > 0 || uniqOlderAlbums.length > 0) {
      const [relArtDetails, olderAlbDetails] = await Promise.all([
        Promise.allSettled(uniqRelatedArtists.map((n) => musicProvider.getArtist(n))),
        Promise.allSettled(uniqOlderAlbums.map((al) => musicProvider.getAlbum(al.id))),
      ]);
      for (const r of relArtDetails) {
        if (r.status === 'fulfilled') {
          for (const t of r.value.topSongs ?? []) pushCand(t);
        }
      }
      for (const r of olderAlbDetails) {
        if (r.status === 'fulfilled') {
          for (const t of r.value.tracks ?? []) pushCand(t);
        }
      }
    }

    for (const t of [...st.searchResults.songs, ...st.recommendedQueue, ...FALLBACK_TRACKS]) {
      if (candidates.size < 18) pushCand(t);
    }

    const reranked = recommendationEngine.rerankTracks(Array.from(candidates.values()), {
      maxPerArtistInWindow: 2,
      limit: 60,
    });

    // Enforce rich album & era diversity: max 1 track per album in the first pass, mixing older & newer releases
    const albumUsed = new Map<string, number>();
    const playlistAlbumCounts = new Map<string, number>();
    for (const pt of pl.tracks) {
      const ak = (pt.album?.name ?? '').trim().toLowerCase();
      if (ak) playlistAlbumCounts.set(ak, (playlistAlbumCounts.get(ak) ?? 0) + 1);
    }
    const primaryPass: Track[] = [];
    const overflowPass: Track[] = [];
    for (const cand of reranked) {
      const ak = (cand.album?.name ?? '').trim().toLowerCase();
      const inPlAlbum = ak ? (playlistAlbumCounts.get(ak) ?? 0) : 0;
      const usedInOut = ak ? (albumUsed.get(ak) ?? 0) : 0;
      if (ak && (usedInOut >= 1 || inPlAlbum >= 3)) {
        overflowPass.push(cand);
      } else {
        if (ak) albumUsed.set(ak, usedInOut + 1);
        primaryPass.push(cand);
      }
    }

    // When a new seedTrack was just added, prioritize fresh related discoveries near the front so suggestions visibly adapt
    if (options?.seedTrack) {
      const seedRelRes = relRes[0];
      const seedRelIds = new Set<string>(
        seedRelRes && seedRelRes.status === 'fulfilled'
          ? (seedRelRes.value.tracks ?? []).map((t) => t.id)
          : []
      );
      const seedFirst: Track[] = [];
      const restPrimary: Track[] = [];
      for (const cand of primaryPass) {
        if (seedRelIds.has(cand.id)) seedFirst.push(cand);
        else restPrimary.push(cand);
      }
      return [...seedFirst, ...restPrimary, ...overflowPass].slice(0, 24);
    }

    return [...primaryPass, ...overflowPass].slice(0, 24);
  },

  toggleLike: async (track) => {
    const target = track ?? get().currentTrack;
    const likedNow = await libraryStore.toggleLikeTrack(target);
    await recommendationEngine.recordSignal(target, likedNow ? 'like' : 'unlike');
    syncUserLibraryContextToEngine();
    set({
      likedTracks: libraryStore.getLikedTracks(),
      affinityProfile: recommendationEngine.getAffinityProfile(),
    });
    const relStateAfterLike = loadReleaseNotificationsState();
    syncAndroidReleaseArtists({
      enabled: get().releaseNotificationsEnabled,
      artists: extractPriorityArtists(libraryStore.getLikedTracks(), get().playHistory, 15).map((a) => ({
        name: a.name,
        artistId: a.artistId,
      })),
      seenIds: relStateAfterLike.seenIds,
    });
    scheduleLibraryCloudSync();
  },

  downloadTrackOffline: async (track, options) => {
    const st = get();
    if (st.offlineDownloads[track.id] === 'downloaded') return;
    if (st.wifiOnlyDownloads && isMeteredOrCellularNetwork()) {
      if (!options?.silent) {
        st.showToast('Descarga pausada: modo Solo Wi-Fi activo');
      }
      return;
    }
    set((prev) => ({
      offlineDownloads: { ...prev.offlineDownloads, [track.id]: 'downloading' },
    }));

    try {
      const dlPref = st.downloadQuality;
      const fallbackStdQuality: ConcreteStreamQuality = dlPref === 'lossless' ? 'high' : dlPref;
      const hdCoverUrl = upgradeCoverUrlToHd(track.thumbnailHighUrl ?? track.thumbnailUrl);
      const coverPromise = hdCoverUrl
        ? saveOfflineCover(track.id, hdCoverUrl).catch(() => false)
        : Promise.resolve(false);
      let url = await resolveTrackStreamUrl(track, undefined, {
        skipOffline: true,
        forDownload: true,
        overrideDownloadQuality: dlPref,
      });

      let savedQualityInfo: AudioPlaybackQualityInfo = standardQualityInfoForPref(
        fallbackStdQuality,
        true
      );

      if (isAndroidAppAssetsHost()) {
        let nativeSaved = await downloadNativeAndroidOffline(track.id, url);
        let finalNativeUrl = url;
        if (!nativeSaved && url.includes('/api/drive-stream/')) {
          const stdUrl = await resolveTrackStreamUrl(track, fallbackStdQuality, {
            skipOffline: true,
            skipDrive: true,
            forDownload: true,
            overrideDownloadQuality: fallbackStdQuality,
          });
          nativeSaved = await downloadNativeAndroidOffline(track.id, stdUrl);
          finalNativeUrl = stdUrl;
        }
        if (!nativeSaved && finalNativeUrl.includes('/api/stream/') && !finalNativeUrl.includes('fresh=1')) {
          const sep = finalNativeUrl.includes('?') ? '&' : '?';
          nativeSaved = await downloadNativeAndroidOffline(track.id, `${finalNativeUrl}${sep}fresh=1`);
        }
        if (!nativeSaved && fallbackStdQuality === 'high') {
          const medUrl = await resolveTrackStreamUrl(track, 'medium', {
            skipOffline: true,
            skipDrive: true,
            forDownload: true,
            overrideDownloadQuality: 'medium',
          });
          const sep = medUrl.includes('?') ? '&' : '?';
          nativeSaved = await downloadNativeAndroidOffline(track.id, `${medUrl}${sep}fresh=1`);
          finalNativeUrl = medUrl;
        }
        if (!nativeSaved) throw new Error('stream');
        await coverPromise;
        const isFlacNative =
          finalNativeUrl.includes('/api/drive-stream/') ||
          nativeSaved.mimeType.toLowerCase().includes('flac');
        if (isFlacNative) {
          const driveMatch = matchTrackToDriveFlac(track, currentGdriveIndex);
          savedQualityInfo = {
            tier: driveMatch?.audioMeta?.tier ?? 'lossless',
            codec: 'FLAC',
            bitDepth: driveMatch?.audioMeta?.bitDepth ?? 16,
            sampleRateHz: driveMatch?.audioMeta?.sampleRateHz ?? 44_100,
            bitrateKbps: driveMatch?.audioMeta?.bitrateKbps,
            source: 'offline_flac',
            fileName: driveMatch?.fileName,
            isOffline: true,
          };
        }
      } else {
        const headers = await defaultPlatformBridge.getAuthHeaders();
        const fetchValidatedAudio = async (
          targetUrl: string
        ): Promise<{ buf: ArrayBuffer; contentType: string; finalUrl: string } | null> => {
          try {
            const res = await fetch(targetUrl, { headers });
            if (!res.ok || res.status >= 400) return null;
            const ct = (res.headers.get('content-type') ?? 'audio/mp4').toLowerCase();
            if (
              ct.includes('application/json') ||
              ct.includes('text/html') ||
              ct.includes('text/plain')
            ) {
              return null;
            }
            const buf = await res.arrayBuffer();
            if (buf.byteLength < 32_768) return null;
            return { buf, contentType: res.headers.get('content-type') ?? 'audio/mp4', finalUrl: targetUrl };
          } catch {
            return null;
          }
        };

        let fetched = await fetchValidatedAudio(url);
        if (!fetched && url.includes('/api/drive-stream/')) {
          url = await resolveTrackStreamUrl(track, fallbackStdQuality, {
            skipOffline: true,
            skipDrive: true,
            forDownload: true,
            overrideDownloadQuality: fallbackStdQuality,
          });
          fetched = await fetchValidatedAudio(url);
        }
        if (!fetched && url.includes('/api/stream/') && !url.includes('fresh=1')) {
          const sep = url.includes('?') ? '&' : '?';
          fetched = await fetchValidatedAudio(`${url}${sep}fresh=1`);
        }
        if (!fetched && fallbackStdQuality === 'high') {
          const medUrl = await resolveTrackStreamUrl(track, 'medium', {
            skipOffline: true,
            skipDrive: true,
            forDownload: true,
            overrideDownloadQuality: 'medium',
          });
          const sep = medUrl.includes('?') ? '&' : '?';
          fetched = await fetchValidatedAudio(`${medUrl}${sep}fresh=1`);
        }
        if (!fetched) throw new Error('stream');
        const { buf, contentType: rawContentType, finalUrl } = fetched;
        const contentType = rawContentType.toLowerCase();
        const isFlacDownload = finalUrl.includes('/api/drive-stream/') || contentType.includes('flac');
        const mimeToSave = isFlacDownload ? 'audio/flac' : rawContentType;
        await Promise.all([
          defaultPlatformBridge.offlineStorage.saveAudio(track.id, buf, mimeToSave),
          coverPromise,
        ]);
        if (isFlacDownload) {
          const flacMeta = parseFlacStreamInfoHeader(new Uint8Array(buf.slice(0, 64)), buf.byteLength);
          const driveMatch = matchTrackToDriveFlac(track, currentGdriveIndex);
          savedQualityInfo = {
            tier: flacMeta?.tier ?? driveMatch?.audioMeta?.tier ?? 'lossless',
            codec: 'FLAC',
            bitDepth: flacMeta?.bitDepth ?? driveMatch?.audioMeta?.bitDepth ?? 16,
            sampleRateHz: flacMeta?.sampleRateHz ?? driveMatch?.audioMeta?.sampleRateHz ?? 44_100,
            bitrateKbps: flacMeta?.bitrateKbps ?? driveMatch?.audioMeta?.bitrateKbps,
            source: 'offline_flac',
            fileName: driveMatch?.fileName,
            isOffline: true,
          };
        }
      }
      const entries = options?.skipPostScan
        ? null
        : await defaultPlatformBridge.offlineStorage.listOfflineIds();
      if (entries && !entries.some((e) => e.trackId === track.id)) {
        throw new Error('persist_failed');
      }
      set((prev) => {
        const nextMeta = { ...prev.offlineTrackMeta, [track.id]: canonicalizeTrackArtists(track) };
        const nextQualityMap = { ...prev.offlineTrackQualityMap, [track.id]: savedQualityInfo };
        offlineQualityMapCache = nextQualityMap;
        if (!options?.skipPostScan) {
          writeOfflineTrackMeta(nextMeta);
          writeOfflineQualityMap(nextQualityMap);
        }
        return {
          offlineDownloads: { ...prev.offlineDownloads, [track.id]: 'downloaded' },
          ...(entries ? { offlineEntries: entries } : {}),
          offlineTrackMeta: nextMeta,
          offlineTrackQualityMap: nextQualityMap,
        };
      });
    } catch {
      set((prev) => ({
        offlineDownloads: { ...prev.offlineDownloads, [track.id]: 'error' },
      }));
      if (!options?.silent) {
        st.showToast(`No se pudo descargar «${track.title}»`);
      }
    }
  },

  removeOfflineTrack: async (trackId) => {
    // Instant optimistic removal from UI before background storage deletion completes
    set((prev) => {
      const nextMap = { ...prev.offlineDownloads };
      delete nextMap[trackId];
      const nextMeta = { ...prev.offlineTrackMeta };
      delete nextMeta[trackId];
      const nextQualityMap = { ...prev.offlineTrackQualityMap };
      delete nextQualityMap[trackId];
      offlineQualityMapCache = nextQualityMap;
      writeOfflineTrackMeta(nextMeta);
      writeOfflineQualityMap(nextQualityMap);
      return {
        offlineDownloads: nextMap,
        offlineEntries: prev.offlineEntries.filter((e) => e.trackId !== trackId),
        offlineTrackMeta: nextMeta,
        offlineTrackQualityMap: nextQualityMap,
      };
    });
    await Promise.allSettled([
      defaultPlatformBridge.offlineStorage.deleteAudio(trackId),
      deleteOfflineCover(trackId),
    ]);
  },

  clearAllOfflineTracks: async () => {
    const st = get();
    const idSet = new Set<string>([
      ...st.offlineEntries.map((e) => e.trackId),
      ...Object.keys(st.offlineDownloads),
    ]);
    const ids = Array.from(idSet).filter(Boolean);
    if (ids.length === 0) return;

    offlineQualityMapCache = {};
    writeOfflineTrackMeta({});
    writeOfflineQualityMap({});
    writeOfflineAutoPlaylistIds([]);
    set({
      offlineDownloads: {},
      offlineEntries: [],
      offlineTrackMeta: {},
      offlineTrackQualityMap: {},
      offlineAutoPlaylistIds: [],
    });
    get().showToast(
      ids.length === 1
        ? '1 canción descargada eliminada'
        : `${ids.length} canciones descargadas eliminadas`
    );

    let nextIdx = 0;
    const concurrency = Math.min(8, ids.length);
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        while (nextIdx < ids.length) {
          const id = ids[nextIdx++];
          if (!id) continue;
          await Promise.allSettled([
            defaultPlatformBridge.offlineStorage.deleteAudio(id),
            deleteOfflineCover(id),
          ]);
        }
      })
    );
  },

  removePlaylistOffline: async (playlistId) => {
    const st = get();
    const remainingAutoIds = st.offlineAutoPlaylistIds.filter((id) => id !== playlistId);
    writeOfflineAutoPlaylistIds(remainingAutoIds);

    const targetPlaylist =
      st.playlists.find((p) => p.id === playlistId) ??
      st.sharedPlaylists.find((p) => p.id === playlistId);

    const protectedIds = new Set<string>();
    for (const id of remainingAutoIds) {
      const other =
        st.playlists.find((p) => p.id === id) ??
        st.sharedPlaylists.find((p) => p.id === id);
      if (other) {
        for (const t of other.tracks) {
          if (t?.id) protectedIds.add(t.id);
        }
      }
    }

    const removedIds = new Set<string>();
    if (targetPlaylist) {
      for (const track of targetPlaylist.tracks) {
        if (!track?.id || protectedIds.has(track.id)) continue;
        await defaultPlatformBridge.offlineStorage.deleteAudio(track.id);
        await deleteOfflineCover(track.id);
        removedIds.add(track.id);
      }
    }

    const entries = await defaultPlatformBridge.offlineStorage.listOfflineIds();
    set((prev) => {
      const nextMap = { ...prev.offlineDownloads };
      const nextMeta = { ...prev.offlineTrackMeta };
      for (const trackId of removedIds) {
        delete nextMap[trackId];
        delete nextMeta[trackId];
      }
      writeOfflineTrackMeta(nextMeta);
      return {
        offlineAutoPlaylistIds: remainingAutoIds,
        offlineDownloads: nextMap,
        offlineEntries: entries,
        offlineTrackMeta: nextMeta,
      };
    });
    st.showToast(
      targetPlaylist
        ? `Descarga automática quitada de «${targetPlaylist.name}»`
        : 'Descarga automática de playlist quitada'
    );
  },

  setWifiOnlyDownloads: (enabled) => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(WIFI_ONLY_STORAGE_KEY, enabled ? '1' : '0');
      }
    } catch {
      // ignore storage errors
    }
    set({ wifiOnlyDownloads: enabled });
  },

  clearOfflineCache: async () => {
    await defaultPlatformBridge.offlineStorage.clearAll();
    await clearOfflineCovers();
    writeOfflineAutoPlaylistIds([]);
    writeOfflineTrackMeta({});
    set({
      offlineDownloads: {},
      offlineEntries: [],
      offlineTrackMeta: {},
      offlineAutoPlaylistIds: [],
    });
  },

  setImportUrlInput: (url) => set({ importUrlInput: url, importError: null }),

  setImportBackgroundDismissed: (dismissed) =>
    set({ importBackgroundDismissed: dismissed }),

  startPlaylistImport: async (url) => {
    const rawUrl = (url ?? get().importUrlInput).trim();
    importAbortController?.abort();
    importAbortController = new AbortController();

    const fallbackLabel = /spotify\.com/i.test(rawUrl)
      ? 'Playlist de Spotify'
      : /(youtu\.be|youtube\.com)/i.test(rawUrl)
        ? 'Playlist de YouTube'
        : 'Importando playlist';

    set({
      importError: null,
      importResult: null,
      importActiveName: fallbackLabel,
      importBackgroundDismissed: false,
      importProgress: {
        phase: 'resolving_url',
        completed: 0,
        total: 1,
        matchedCount: 0,
        unmatchedCount: 0,
        playlistName: fallbackLabel,
      },
    });

    try {
      const result = await playlistImporter.importFromUrl(
        rawUrl,
        (ev) =>
          set((st) => ({
            importProgress: ev,
            importActiveName: ev.playlistName ?? st.importActiveName,
          })),
        importAbortController.signal
      );
      set({
        importResult: result,
        importActiveName: result.name,
        importProgress: null,
      });
    } catch (err) {
      set({
        importError:
          err instanceof Error
            ? err.message
            : 'No se pudo importar la playlist. Comprueba que el enlace sea público.',
        importProgress: null,
        importActiveName: null,
      });
    }
  },

  startRawTracksPlaylistImport: async (name, tracks) => {
    importAbortController?.abort();
    importAbortController = new AbortController();
    const resolvedName = name.trim() || 'Playlist importada';

    set({
      importError: null,
      importResult: null,
      importActiveName: resolvedName,
      importBackgroundDismissed: false,
      importProgress: {
        phase: 'extracting_source',
        completed: 0,
        total: Math.max(1, tracks.length),
        matchedCount: 0,
        unmatchedCount: 0,
        playlistName: resolvedName,
      },
    });

    try {
      const result = await playlistImporter.importFromSourceTracks(
        {
          name: resolvedName,
          sourcePlatform: 'spotify',
          sourceUrl: 'import://csv',
          tracks,
        },
        (ev) =>
          set((st) => ({
            importProgress: ev,
            importActiveName: ev.playlistName ?? st.importActiveName,
          })),
        importAbortController.signal
      );
      set({
        importResult: result,
        importActiveName: result.name,
        importProgress: null,
      });
    } catch (err) {
      set({
        importError:
          err instanceof Error
            ? err.message
            : 'No se pudo procesar el archivo CSV/lista de canciones.',
        importProgress: null,
        importActiveName: null,
      });
    }
  },

  cancelPlaylistImport: () => {
    importAbortController?.abort();
    importAbortController = null;
    set({
      importProgress: null,
      importResult: null,
      importActiveName: null,
      importBackgroundDismissed: false,
      importError: 'Importación cancelada.',
    });
  },

  saveImportedPlaylistToLibrary: async (selectedIndices) => {
    const res = get().importResult;
    if (!res) return;
    const selectedSet = Array.isArray(selectedIndices) ? new Set(selectedIndices) : null;
    const matchedTracks = res.items
      .filter((_, idx) => (selectedSet ? selectedSet.has(idx) : true))
      .map((item) => item.match)
      .filter((t): t is Track => Boolean(t));

    await libraryStore.createPlaylist({
      name: res.name,
      description: `Importada de ${res.sourcePlatform === 'spotify' ? 'Spotify' : 'YouTube'}`,
      coverUrl: res.coverUrl,
      source: res.sourcePlatform === 'spotify' ? 'imported_spotify' : 'imported_youtube',
      sourceUrl: res.sourceUrl,
      tracks: matchedTracks,
    });

    set({
      playlists: getOrderedPlaylists(),
      importModalOpen: false,
      importResult: null,
      importProgress: null,
      importActiveName: null,
      importBackgroundDismissed: false,
      importUrlInput: '',
      activeTab: 'Biblioteca',
    });
    syncUserLibraryContextToEngine();
    scheduleLibraryCloudSync();
  },

  configureSupabase: async (url, anonKey, deviceName) => {
    await syncEngine.configure({
      supabaseUrl: url,
      supabaseAnonKey: anonKey,
      deviceName,
    });
    set({
      syncMode: syncEngine.mode,
      supabaseUrlInput: url,
      supabaseAnonKeyInput: anonKey,
      ...(deviceName ? { deviceName } : {}),
      onlineDevices: syncEngine.getOnlineDevices(),
    });
  },

  setDeviceName: async (deviceName) => {
    const clean = deviceName.trim();
    if (!clean) return;
    await syncEngine.configure({ deviceName: clean });
    set({
      deviceName: clean,
      onlineDevices: syncEngine.getOnlineDevices(),
    });
    get().showToast(`Dispositivo renombrado a "${clean}"`);
  },

  signInSupabase: async (email, password) => {
    await syncEngine.signIn(email, password);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(HOME_SHELVES_CACHE_KEY);
      }
    } catch {
      // ignore
    }
    const profileRes = await fetchCloudProfileStatus();
    const profile =
      profileRes.status === 'found'
        ? profileRes.profile
        : profileRes.status === 'error'
          ? profileRes.cachedProfile
          : null;
    const confirmedMissingProfile = profileRes.status === 'not_found';
    try {
      const cloudPrefs = await syncEngine.loadAccountPreferences?.();
      if (cloudPrefs) {
        applyPreferencesPayload(cloudPrefs);
        void defaultPlatformBridge.preferencesStorage
          .setItem(USER_PREFS_STORAGE_KEY, JSON.stringify(cloudPrefs))
          .catch(() => {});
      }
      await hydrateAndMergeCloudTaste(cloudPrefs);
    } catch {
      // ignore cloud prefs load error
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('pmusic.onboarding.dismissed', '1');
      }
    } catch {
      // ignore
    }
    set({
      authState: syncEngine.getAuthState(),
      userProfile: profile,
      authOnboardingOpen: false,
      needsProfileSetup: confirmedMissingProfile,
      onlineDevices: syncEngine.getOnlineDevices(),
      likedTracks: libraryStore.getLikedTracks(),
      playlists: getOrderedPlaylists(),
      playHistory: libraryStore.getPlayHistory(),
    });
    if (profile) void writeCachedProfile(profile.userId, profile);
    void syncEngine
      .rememberCurrentAccountSession(
        profile
          ? {
              username: profile.username,
              displayName: profile.displayName,
              avatarUrl: profile.avatarUrl,
            }
          : undefined
      )
      .then((slots) => set({ savedAccounts: slots }));
    void syncEngine.sendRemoteCommand({
      targetDeviceId: '*',
      type: 'request_state',
    });
    void get().hydrateSocialAndSubscribe();
  },

  signUpSupabase: async (email, password) => {
    const res = await syncEngine.signUp(email, password);
    const auth = syncEngine.getAuthState();
    const profileRes = auth.connected ? await fetchCloudProfileStatus() : null;
    const profile = !auth.connected || !profileRes
      ? null
      : profileRes.status === 'found'
        ? profileRes.profile
        : profileRes.status === 'error'
          ? profileRes.cachedProfile
          : null;
    const confirmedMissingProfile = Boolean(
      auth.connected && profileRes?.status === 'not_found'
    );
    if (auth.connected) {
      persistPrefsFromStore();
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('pmusic.onboarding.dismissed', '1');
      }
    } catch {
      // ignore
    }
    set({
      authState: auth,
      userProfile: profile,
      authOnboardingOpen: false,
      needsProfileSetup: confirmedMissingProfile,
      onlineDevices: syncEngine.getOnlineDevices(),
      likedTracks: libraryStore.getLikedTracks(),
      playlists: getOrderedPlaylists(),
      playHistory: libraryStore.getPlayHistory(),
    });
    if (profile) void writeCachedProfile(profile.userId, profile);
    if (auth.connected) {
      void syncEngine
        .rememberCurrentAccountSession(
          profile
            ? {
                username: profile.username,
                displayName: profile.displayName,
                avatarUrl: profile.avatarUrl,
              }
            : undefined
        )
        .then((slots) => set({ savedAccounts: slots }));
    }
    return res;
  },

  signInWithGoogle: async () => {
    const desktopBridge = typeof window !== 'undefined' ? (window as any).pmusicDesktop : null;
    const isAndroidApp =
      typeof window !== 'undefined' && window.location?.hostname === 'appassets.pmusic.local';

    let redirectTo = 'pmusic://auth/callback';
    if (isDesktopRuntime()) {
      const loopbackRedirect = await startDesktopOAuthLoopback();
      if (loopbackRedirect && loopbackRedirect.startsWith('http://127.0.0.1:')) {
        redirectTo = loopbackRedirect;
      }
    } else if (!isAndroidApp && typeof window !== 'undefined' && window.location?.protocol?.startsWith('http')) {
      redirectTo = `${window.location.origin}${window.location.pathname}`;
    }

    const res = await syncEngine.signInWithGoogle?.(redirectTo);
    if (!res?.url) {
      throw new Error('No se pudo obtener la URL de acceso con Google.');
    }
    if (typeof window !== 'undefined') {
      const androidNative = (window as any).PMusicNative;
      if (isTauriDesktopRuntime()) {
        await openExternalUrl(res.url);
        get().showToast('Completa el inicio con Google en tu navegador…');
        return;
      }
      if (desktopBridge?.openExternalUrl) {
        await desktopBridge.openExternalUrl(res.url);
        get().showToast('Completa el inicio con Google en tu navegador…');
        return;
      }
      if (desktopBridge?.openAuthWindow) {
        await desktopBridge.openAuthWindow(res.url);
        get().showToast('Autentícate con Google en la ventana nueva…');
        return;
      }
      if (androidNative?.openExternalUrl) {
        androidNative.openExternalUrl(res.url);
        get().showToast('Completa el inicio con Google en Chrome...');
        return;
      }
      const popup = window.open(
        res.url,
        'pmusic-google-auth',
        'popup=yes,width=520,height=700,menubar=no,toolbar=no,status=no,resizable=yes,scrollbars=yes'
      );
      if (!popup) {
        window.location.href = res.url;
      }
    }
  },

  handleAuthCallbackUrl: async (callbackUrl) => {
    const jamDeepMatch = callbackUrl.match(/^pmusic:\/\/jam\/([A-Za-z0-9]{4,12})/i);
    if (jamDeepMatch?.[1]) {
      get().openJamJoinPrompt(jamDeepMatch[1].toUpperCase());
      return;
    }
    const playlistDeepMatch = callbackUrl.match(/^pmusic:\/\/playlist\/([A-Za-z0-9]{4,16})/i);
    if (playlistDeepMatch?.[1] && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('pmusic:open-shared-playlist', {
          detail: playlistDeepMatch[1].toUpperCase(),
        })
      );
      return;
    }
    const tokenKey = extractOAuthTokenKey(callbackUrl);
    if (tokenKey && handledOAuthTokens.has(tokenKey)) {
      return;
    }
    if (oauthCallbackInFlight) {
      return;
    }
    if (tokenKey) {
      handledOAuthTokens.add(tokenKey);
    }
    oauthCallbackInFlight = true;
    set({ authCallbackError: null });
    try {
      const auth = await syncEngine.completeOAuthCallback?.(callbackUrl);
      if (auth?.connected) {
        try {
          if (typeof localStorage !== 'undefined') {
            localStorage.removeItem(HOME_SHELVES_CACHE_KEY);
            localStorage.setItem('pmusic.onboarding.dismissed', '1');
          }
        } catch {
          // ignore
        }
        syncUserLibraryContextToEngine();
        set({
          authState: auth,
          authOnboardingOpen: false,
          authCallbackError: null,
          onlineDevices: syncEngine.getOnlineDevices(),
          playlists: getOrderedPlaylists().map((pl) => ({
            ...pl,
            tracks: pl.tracks.map(canonicalizeTrackArtists),
          })),
          likedTracks: libraryStore.getLikedTracks().map((l) => ({
            ...l,
            track: canonicalizeTrackArtists(l.track),
          })),
          playHistory: libraryStore.getPlayHistory().map((h) => ({
            ...h,
            track: canonicalizeTrackArtists(h.track),
          })),
        });
        get().showToast('Sesión iniciada con Google');

        void Promise.allSettled([
          (syncEngine.getProfileStatus
            ? syncEngine.getProfileStatus()
            : syncEngine.getProfile?.().then((prof) =>
                prof
                  ? ({ status: 'found', profile: prof } as const)
                  : ({ status: 'not_found' } as const)
              )
          )?.then(async (res) => {
            if (!res) return;
            const profile =
              res.status === 'found'
                ? res.profile
                : res.status === 'error'
                  ? res.cachedProfile
                  : null;
            set({
              userProfile: profile,
              needsProfileSetup: res.status === 'not_found',
            });
            if (profile) {
              void writeCachedProfile(profile.userId, profile);
              get().showToast(`¡Bienvenido, @${profile.username}!`);
            } else if (res.status === 'error') {
              get().showToast(res.error);
            }
            const slots = await syncEngine.rememberCurrentAccountSession(
              profile
                ? {
                    username: profile.username,
                    displayName: profile.displayName,
                    avatarUrl: profile.avatarUrl,
                  }
                : undefined
            );
            set({ savedAccounts: slots });
          }),
          syncEngine.loadAccountPreferences?.().then(async (cloudPrefs) => {
            if (cloudPrefs) {
              applyPreferencesPayload(cloudPrefs);
              void defaultPlatformBridge.preferencesStorage
                .setItem(USER_PREFS_STORAGE_KEY, JSON.stringify(cloudPrefs))
                .catch(() => {});
              await hydrateAndMergeCloudTaste(cloudPrefs);
            } else {
              await hydrateAndMergeCloudTaste(null);
              persistPrefsFromStore(true);
            }
          }),
          get().hydrateSocialAndSubscribe(),
          isLiveRuntime()
            ? isDailyEditorialLockedForToday(
                activeEditorialMixesState ?? readSyncedEditorialMixes(auth.userId)
              )
              ? Promise.resolve()
              : recommendationEngine.buildHomeShelves().then((fresh) => {
                  const protectedOauth = mergeProtectedEditorialShelves(
                    get().homeShelves,
                    fresh
                  );
                  const syncedOauth = syncEditorialMixesFromShelves(protectedOauth, auth.userId, {
                    markDescubreScan: true,
                  });
                  if (syncedOauth.length > 0) {
                    saveCachedHomeShelves(syncedOauth, auth.userId);
                    set({ homeShelves: syncedOauth, homeFeedReady: true });
                  }
                })
            : Promise.resolve(),
        ]).then(() => {
          set({
            likedTracks: libraryStore.getLikedTracks(),
            playlists: getOrderedPlaylists(),
            playHistory: libraryStore.getPlayHistory(),
            homeFeedReady: true,
          });
        });

        void syncEngine.sendRemoteCommand({
          targetDeviceId: '*',
          type: 'request_state',
        });
        void syncEngine
          .getGoogleProviderToken()
          .then((tok) => {
            if (tok?.accessToken) {
              currentGdriveAccessToken = tok.accessToken;
              set({ gdriveConnected: true });
              if (get().gdriveFlacEnabled && get().gdriveFolderId) {
                void get().syncGoogleDriveFlacIndex({ silent: true });
              }
            }
          })
          .catch(() => {});
      } else {
        set({ authCallbackError: 'No se recibió una sesión válida de Google. Inténtalo de nuevo.' });
      }
    } catch (err) {
      if (syncEngine.getAuthState().connected) {
        set({ authCallbackError: null, authOnboardingOpen: false });
        return;
      }
      const msg = err instanceof Error ? err.message : 'No se pudo completar el inicio con Google';
      set({ authCallbackError: msg });
      get().showToast(msg);
    } finally {
      oauthCallbackInFlight = false;
    }
  },

  signOutSupabase: async () => {
    if (cloudPrefsSaveTimer) {
      clearTimeout(cloudPrefsSaveTimer);
      cloudPrefsSaveTimer = null;
    }
    pendingCloudPrefsPayload = null;
    cleanupJamRealtime();
    cleanupSocialRealtime();
    clearSessionTrackMemory();
    recommendationEngine.setFavoriteArtists([]);
    recommendationEngine.setUserLibraryContext({ libraryTracks: [], likedTracks: [] });
    await syncEngine.signOut();
    if (typeof window !== 'undefined') {
      try {
        await clearDesktopAuthState();
      } catch {
        // ignore desktop clearAuthState failure
      }
    }
    try {
      await recommendationEngine.resetTastes();
    } catch {
      // ignore taste reset error
    }
    try {
      await defaultPlatformBridge.preferencesStorage.removeItem(USER_PREFS_STORAGE_KEY);
      await clearCachedAccountArtifacts();
    } catch {
      // ignore storage cleanup error
    }
    const remainingSavedAccounts = await syncEngine.listSavedAccounts().catch(() => []);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(HOME_SHELVES_CACHE_KEY);
        localStorage.removeItem('pmusic.wrapped.events.v1');
      }
    } catch {
      // ignore
    }
    set((prev) => ({
      authState: syncEngine.getAuthState(),
      userProfile: null,
      needsProfileSetup: false,
      mobileHubOpen: false,
      savedAccounts: remainingSavedAccounts,
      favoriteArtists: [],
      friends: [],
      sharedPlaylists: [],
      activeJamCode: null,
      activeJamSession: null,
      activeJamRole: null,
      activeJamRequests: [],
      jamInviteModalOpen: false,
      onlineDevices: syncEngine.getOnlineDevices(),
      remoteControlledDeviceId: null,
      remoteDeviceSnapshot: null,
      playlists: [],
      likedTracks: [],
      playHistory: [],
      playlistPlayCounts: {},
      nowPlayingBackdropStyle: 'pulse',
      nowPlayingForceDark: false,
  nowPlayingCleanPrefs: DEFAULT_NOW_PLAYING_CLEAN_PREFS,
      alwaysShuffle: false,
      shuffleEnabled: false,
      repeatMode: 'off',
      seedArtists: recommendationEngine.getSeedArtists(),
      affinityProfile: recommendationEngine.getAffinityProfile(),
      activeDetailView:
        prev.activeDetailView?.kind === 'local_playlist' ||
        prev.activeDetailView?.kind === 'shared_playlist'
          ? null
          : prev.activeDetailView,
    }));
    void get().refreshHomeRecommendations(false);
  },

  setAuthOnboardingOpen: (open) => set({ authOnboardingOpen: open }),

  prepareAddSecondaryAccount: async () => {
    const st = get();
    if (st.authState.connected) {
      const slots = await syncEngine.rememberCurrentAccountSession(
        st.userProfile
          ? {
              username: st.userProfile.username,
              displayName: st.userProfile.displayName,
              avatarUrl: st.userProfile.avatarUrl,
            }
          : undefined
      );
      set({ savedAccounts: slots });
    }
    set({
      mobileHubOpen: false,
      settingsOpen: false,
      authOnboardingOpen: true,
    });
  },

  switchSavedAccount: async (userId) => {
    const st = get();
    if (st.authState.userId === userId && st.authState.connected) {
      set({ mobileHubOpen: false });
      return;
    }
    if (st.authState.connected) {
      await syncEngine.rememberCurrentAccountSession(
        st.userProfile
          ? {
              username: st.userProfile.username,
              displayName: st.userProfile.displayName,
              avatarUrl: st.userProfile.avatarUrl,
            }
          : undefined
      );
    }
    cleanupJamRealtime();
    cleanupSocialRealtime();
    clearSessionTrackMemory();

    const res = await syncEngine.switchToSavedAccount(userId);
    if (!res.switched) {
      set({
        savedAccounts: await syncEngine.listSavedAccounts().catch(() => st.savedAccounts),
        mobileHubOpen: false,
        authOnboardingOpen: true,
      });
      get().showToast(
        res.needsReloginEmail
          ? `Vuelve a iniciar sesión con ${res.needsReloginEmail} para reactivar esta cuenta`
          : 'No se pudo cambiar a esa cuenta. Inicia sesión de nuevo.'
      );
      return;
    }

    const [profileRes, cloudPrefs, nextSlots] = await Promise.all([
      syncEngine.getProfileStatus
        ? syncEngine.getProfileStatus()
        : syncEngine.getProfile?.().then((p) =>
            p ? ({ status: 'found', profile: p } as const) : ({ status: 'not_found' } as const)
          ) ?? Promise.resolve({ status: 'not_found' } as const),
      syncEngine.loadAccountPreferences?.() ?? Promise.resolve(null),
      syncEngine.listSavedAccounts(),
    ]);
    const profile =
      profileRes.status === 'found'
        ? profileRes.profile
        : profileRes.status === 'error'
          ? profileRes.cachedProfile
          : null;
    if (cloudPrefs) {
      applyPreferencesPayload(cloudPrefs);
      void defaultPlatformBridge.preferencesStorage
        .setItem(USER_PREFS_STORAGE_KEY, JSON.stringify(cloudPrefs))
        .catch(() => {});
    }
    await hydrateAndMergeCloudTaste(cloudPrefs);
    if (profile) void writeCachedProfile(profile.userId, profile);

    set((prev) => ({
      authState: syncEngine.getAuthState(),
      userProfile: profile,
      savedAccounts: nextSlots,
      needsProfileSetup: profileRes.status === 'not_found',
      mobileHubOpen: false,
      onlineDevices: syncEngine.getOnlineDevices(),
      playlists: getOrderedPlaylists().map((pl) => ({
        ...pl,
        tracks: pl.tracks.map(canonicalizeTrackArtists),
      })),
      likedTracks: libraryStore.getLikedTracks().map((l) => ({
        ...l,
        track: canonicalizeTrackArtists(l.track),
      })),
      playHistory: libraryStore.getPlayHistory().map((h) => ({
        ...h,
        track: canonicalizeTrackArtists(h.track),
      })),
      activeDetailView:
        prev.activeDetailView?.kind === 'local_playlist' ||
        prev.activeDetailView?.kind === 'shared_playlist'
          ? null
          : prev.activeDetailView,
    }));
    void get().hydrateSocialAndSubscribe();
    get().showToast(
      profile ? `Cambiado a @${profile.username}` : 'Cuenta cambiada'
    );
  },

  removeSavedAccount: async (userId) => {
    const nextSlots = await syncEngine.removeSavedAccount(userId);
    set({ savedAccounts: nextSlots });
    get().showToast('Cuenta eliminada de este dispositivo');
  },

  continueAsGuest: () => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('pmusic.onboarding.dismissed', '1');
      }
    } catch {
      // ignore
    }
    set({ authOnboardingOpen: false });
  },

  saveUserProfile: async (input) => {
    const profile = await syncEngine.upsertProfile?.(input);
    if (profile) {
      set({
        userProfile: profile,
        needsProfileSetup: false,
        authOnboardingOpen: false,
      });
      get().showToast(`¡Bienvenido, @${profile.username}!`);
    }
  },

  recheckUserProfile: async () => {
    const res = await fetchCloudProfileStatus();
    if (res.status === 'found') {
      set({
        userProfile: res.profile,
        needsProfileSetup: false,
        authOnboardingOpen: false,
      });
      void writeCachedProfile(res.profile.userId, res.profile);
      get().showToast(`¡Bienvenido de nuevo, @${res.profile.username}!`);
      return 'found';
    }
    if (res.status === 'not_found') {
      set({ needsProfileSetup: true });
      return 'not_found';
    }
    set((prev) => ({
      userProfile: prev.userProfile ?? res.cachedProfile ?? null,
    }));
    get().showToast(res.error);
    return 'error';
  },

  checkUsernameAvailable: async (username) => {
    return (await syncEngine.isUsernameAvailable?.(username)) ?? true;
  },

  openRecapModal: async (period) => {
    const now = new Date();
    const targetPeriod: RecapPeriod = period ?? { mode: 'year', year: now.getFullYear() };
    const st = get();
    const reqSeq = ++recapOpenSeq;
    recapNeedsTrackReloadOnPlay = false;

    if (!recapPlaybackSnapshot && !st.wrappedModalOpen && st.currentTrack?.id) {
      const livePos = audioEngine.getLivePositionSec() ?? st.positionSec;
      recapPlaybackSnapshot = {
        track: st.currentTrack,
        positionSec: Math.max(0, Number.isFinite(livePos) ? livePos : 0),
        queue: [...st.queue],
        unshuffledQueue: [...st.unshuffledQueue],
        queueIndex: st.queueIndex,
        userQueueCount: st.userQueueCount,
        isPlaying: st.isPlaying,
        shuffleEnabled: st.shuffleEnabled,
        repeatMode: st.repeatMode,
        volume: st.volume,
      };
    }

    const buildRecapPayload = (remoteEvents: WrappedListenEvent[]) => {
      const currentState = get();
      const offlineNow =
        currentState.isOfflineNetwork ||
        (typeof navigator !== 'undefined' && navigator.onLine === false);
      const localEvents = loadLocalWrappedEvents();
      const mergedWrapped = mergeWrappedEvents(localEvents, remoteEvents);

      const catalogPool = new Map<string, Track>();
      for (const l of currentState.likedTracks) {
        if (l.track?.id) catalogPool.set(l.track.id, canonicalizeTrackArtists(l.track));
      }
      for (const h of currentState.playHistory) {
        if (h.track?.id) catalogPool.set(h.track.id, canonicalizeTrackArtists(h.track));
      }
      for (const t of Object.values(currentState.offlineTrackMeta)) {
        if (t?.id) catalogPool.set(t.id, canonicalizeTrackArtists(t));
      }
      for (const p of currentState.playlists) {
        for (const t of p.tracks) {
          if (t?.id) catalogPool.set(t.id, canonicalizeTrackArtists(t));
        }
      }
      for (const s of currentState.homeShelves) {
        for (const t of s.tracks ?? []) {
          if (t?.id) catalogPool.set(t.id, canonicalizeTrackArtists(t));
        }
      }

      const fused = fuseRecapListenEvents(
        mergedWrapped,
        currentState.playHistory,
        catalogPool.values(),
        detectDevicePlatform()
      );
      for (const ev of fused) {
        if (!ev?.trackId || catalogPool.has(ev.trackId)) continue;
        const artists = splitArtistCreditsForRecap(ev.artist).map((name, idx) => ({
          id: idx === 0 ? ev.artistId : undefined,
          name,
        }));
        catalogPool.set(
          ev.trackId,
          canonicalizeTrackArtists({
            id: ev.trackId,
            title: ev.title || 'Desconocido',
            artists: artists.length > 0 ? artists : [{ name: 'Artista' }],
            album: ev.album ? { name: ev.album } : undefined,
            durationSec: ev.durationSec > 0 ? ev.durationSec : 180,
            thumbnailUrl: ev.thumbnailUrl || '',
            thumbnailHighUrl: ev.thumbnailUrl || undefined,
            source: 'ytmusic',
            ...(ev.genre && ev.genre !== 'Sin género' ? { genres: [ev.genre] } : {}),
          })
        );
      }
      const recapSummary = computeRecapSummary(fused, targetPeriod);
      const summary = computeWrappedSummary(fused, targetPeriod.year);

      const soundtrack: Track[] = [];
      const seenIds = new Set<string>();
      const seenKeys = new Set<string>();
      const isAllowedForNetwork = (t: Track) =>
        !offlineNow || currentState.offlineDownloads[t.id] === 'downloaded';

      const pushDistinctTrack = (raw: Track | undefined) => {
        if (!raw?.id || seenIds.has(raw.id)) return;
        const canonical = canonicalizeTrackArtists(raw);
        if (!isAllowedForNetwork(canonical)) return;
        const key = `${canonical.title.trim().toLowerCase()}::${(canonical.artists[0]?.name ?? '').trim().toLowerCase()}`;
        if (seenKeys.has(key)) return;
        seenIds.add(canonical.id);
        seenKeys.add(key);
        soundtrack.push(canonical);
      };
      const allPool = Array.from(catalogPool.values());

      // 1. Prioritize top Recap tracks (from catalogPool + fused history; downloaded only when offline)
      for (const top of recapSummary.topTracks.slice(0, 10)) {
        const hit =
          catalogPool.get(top.key) ??
          allPool.find(
            (t) =>
              t.id === top.key ||
              (t.title.trim().toLowerCase() === top.title.trim().toLowerCase() &&
                (!top.subtitle ||
                  t.artists.some((a) =>
                    top.subtitle!.toLowerCase().includes(a.name.trim().toLowerCase())
                  )))
          );
        pushDistinctTrack(hit);
      }

      // 2. Supplement with favorite artists & top affinity tracks
      const rankedTasteTracks = recommendationEngine.rerankTracks(allPool, {
        maxPerArtistInWindow: 2,
        limit: 16,
      });
      for (const t of rankedTasteTracks) {
        pushDistinctTrack(t);
        if (soundtrack.length >= 12) break;
      }

      // 3. Offline-safe fallback (include downloaded offline tracks when offline, else canonical fallback)
      if (offlineNow) {
        for (const t of Object.values(currentState.offlineTrackMeta)) {
          pushDistinctTrack(t);
          if (soundtrack.length >= 12) break;
        }
      } else if (soundtrack.length < 7) {
        for (const t of canonicalFallbackQueue) {
          pushDistinctTrack(t);
          if (soundtrack.length >= 10) break;
        }
      }

      return { recapSummary, summary, soundtrack };
    };

    const cachedEntry = recapRemoteEventsCache.get(targetPeriod.year);
    const hasFreshCache =
      Boolean(cachedEntry) && Date.now() - cachedEntry!.fetchedAt < RECAP_REMOTE_CACHE_TTL_MS;
    const canFetchRemote =
      !st.isOfflineNetwork &&
      (typeof navigator === 'undefined' || navigator.onLine !== false) &&
      typeof syncEngine.fetchYearListenEvents === 'function';

    // Instant path: offline or cached year -> 0ms switch between 2026 / Month
    if (hasFreshCache || !canFetchRemote) {
      const { recapSummary, summary, soundtrack } = buildRecapPayload(cachedEntry?.events ?? []);
      set({
        recapSummary,
        recapPeriod: targetPeriod,
        wrappedSummary: summary,
        wrappedSoundtrackTracks: soundtrack,
        recapLoading: false,
        wrappedModalOpen: true,
        isRecapPlayback: true,
        recapAudioSilent: false,
      });
      return;
    }

    // Immediate branded loading screen on first online open so UI responds in 0ms
    const localPayload = buildRecapPayload([]);
    set({
      recapSummary: localPayload.recapSummary,
      recapPeriod: targetPeriod,
      wrappedSummary: localPayload.summary,
      wrappedSoundtrackTracks: localPayload.soundtrack,
      recapLoading: true,
      wrappedModalOpen: true,
      isRecapPlayback: true,
      recapAudioSilent: false,
    });

    const remoteEvents = await Promise.race<WrappedListenEvent[]>([
      syncEngine.fetchYearListenEvents!(targetPeriod.year).catch(() => []),
      new Promise<WrappedListenEvent[]>((resolve) => window.setTimeout(() => resolve([]), 3500)),
    ]);

    recapRemoteEventsCache.set(targetPeriod.year, {
      fetchedAt: Date.now(),
      events: remoteEvents,
    });

    // Guard against stale async completion if user switched periods or closed modal
    if (reqSeq !== recapOpenSeq || !get().wrappedModalOpen) return;

    const hydrated = buildRecapPayload(remoteEvents);
    set({
      recapSummary: hydrated.recapSummary,
      recapPeriod: targetPeriod,
      wrappedSummary: hydrated.summary,
      wrappedSoundtrackTracks: hydrated.soundtrack,
      recapLoading: false,
    });
  },

  enterRecapPreview: async (track, options) => {
    const st = get();
    if (!st.wrappedModalOpen) return 'none';

    const silentOnOfflineMiss = options?.silentOnOfflineMiss ?? true;
    const offlineNow =
      st.isOfflineNetwork || (typeof navigator !== 'undefined' && navigator.onLine === false);

    if (!track?.id) {
      audioEngine.pause();
      set({ isRecapPlayback: true, isPlaying: false, recapAudioSilent: true });
      return 'none';
    }

    if (offlineNow) {
      let hasOfflineAudio = st.offlineDownloads[track.id] === 'downloaded';
      if (!hasOfflineAudio) {
        const directUrl = await defaultPlatformBridge.offlineStorage.getAudioUrl(track.id);
        hasOfflineAudio = Boolean(directUrl);
      }
      if (!hasOfflineAudio) {
        if (silentOnOfflineMiss) {
          audioEngine.pause();
          set({ isRecapPlayback: true, isPlaying: false, recapAudioSilent: true });
          return 'silent_offline';
        }
        return 'none';
      }
    }

    set({ isRecapPlayback: true, recapAudioSilent: false });
    if (st.recapMuted) {
      audioEngine.setVolume(0);
    }

    if (st.currentTrack?.id === track.id) {
      if (!st.isPlaying) {
        try {
          await audioEngine.play();
          set({ isPlaying: true });
        } catch {
          set({ isPlaying: false, recapAudioSilent: offlineNow });
          return offlineNow ? 'silent_offline' : 'none';
        }
      }
      return get().recapMuted ? 'muted' : 'playing';
    }

    try {
      const recapQueue = [
        track,
        ...st.wrappedSoundtrackTracks.filter((t) => t.id !== track.id),
      ];
      if (
        options?.crossfade &&
        st.isRecapPlayback &&
        st.isPlaying &&
        st.currentTrack?.id &&
        st.currentTrack.id !== track.id
      ) {
        const startSec = options?.startSec ?? 0;
        try {
          await audioEngine.preloadNextDeck(track, startSec);
          if (get().wrappedModalOpen && get().isRecapPlayback) {
            const cfPlan: DeckTransitionPlan = {
              fromTrackId: st.currentTrack.id,
              toTrackId: track.id,
              cueInSec: startSec,
              cueOutSec: 0,
              transitionDurationSec: 1.8,
              transitionBars: 2,
              transitionType: 'eq_swap',
              tempoNudgeRate: 1.0,
              echoSubdivision: 0.5,
              compatibilityScore: 0.85,
              isPlainCrossfade: true,
            };
            await audioEngine.executeTransition(cfPlan, () => {
              if (get().wrappedModalOpen) {
                set({
                  currentTrack: track,
                  queue: recapQueue,
                  queueIndex: 0,
                  isPlaying: true,
                  positionSec: startSec,
                });
              }
            });
            if (get().wrappedModalOpen && get().currentTrack?.id !== track.id) {
              set({
                currentTrack: track,
                queue: recapQueue,
                queueIndex: 0,
                isPlaying: true,
                positionSec: startSec,
              });
            }
            return get().recapMuted ? 'muted' : 'playing';
          }
        } catch {
          // Fall back cleanly to direct playback below if deck crossfade cannot run
        }
      }
      await st.playTrack(track, recapQueue, options?.startSec ?? 0);
      return get().recapMuted ? 'muted' : 'playing';
    } catch {
      audioEngine.pause();
      set({ isPlaying: false, recapAudioSilent: offlineNow });
      return offlineNow ? 'silent_offline' : 'none';
    }
  },

  setRecapMuted: (muted) => {
    const st = get();
    const restoreVol =
      recapPlaybackSnapshot && recapPlaybackSnapshot.volume > 0.01
        ? recapPlaybackSnapshot.volume
        : previousVolumeBeforeMute > 0.01
          ? previousVolumeBeforeMute
          : 0.85;
    if (muted) {
      if (st.volume > 0.01) previousVolumeBeforeMute = st.volume;
      audioEngine.setVolume(0);
      set({ recapMuted: true, volume: 0 });
    } else {
      audioEngine.setVolume(restoreVol);
      set({ recapMuted: false, volume: restoreVol });
    }
  },

  restorePlaybackAfterRecap: async () => {
    const snap = recapPlaybackSnapshot;
    recapPlaybackSnapshot = null;

    const currentTrackId = get().currentTrack?.id ?? '';
    set({
      wrappedModalOpen: false,
      recapLoading: false,
      isRecapPlayback: false,
      recapAudioSilent: false,
      recapMuted: false,
    });

    if (!snap) {
      if (get().isPlaying) {
        audioEngine.pause();
        set({ isPlaying: false });
      }
      return;
    }

    const restoredVolume = Number.isFinite(snap.volume) ? snap.volume : get().volume;
    audioEngine.setVolume(restoredVolume);
    set({
      queue: snap.queue,
      unshuffledQueue: snap.unshuffledQueue,
      queueIndex: snap.queueIndex,
      userQueueCount: snap.userQueueCount,
      shuffleEnabled: snap.shuffleEnabled,
      repeatMode: snap.repeatMode,
      volume: restoredVolume,
    });

    if (!snap.track?.id) {
      audioEngine.pause();
      set({ isPlaying: false });
      return;
    }

    if (snap.track.id === currentTrackId) {
      if (Math.abs(get().positionSec - snap.positionSec) > 1.2) {
        get().seekTo(snap.positionSec);
      }
      if (!snap.isPlaying) {
        audioEngine.pause();
        set({ isPlaying: false, positionSec: snap.positionSec });
      } else if (!get().isPlaying) {
        try {
          await audioEngine.play();
          set({ isPlaying: true });
        } catch {
          set({ isPlaying: false });
        }
      }
      return;
    }

    // Track changed during Recap
    if (!snap.isPlaying) {
      // Restore paused state cleanly with zero audible flash or wasted network fetch
      audioEngine.pause();
      recapNeedsTrackReloadOnPlay = true;
      set({
        currentTrack: snap.track,
        positionSec: snap.positionSec,
        durationSec: snap.track.durationSec,
        isPlaying: false,
        isBuffering: false,
      });
      return;
    }

    suppressNextWrappedListenTrackId = currentTrackId;
    await get().playTrack(snap.track, snap.queue, snap.positionSec);
    if (snap.positionSec > 1 && Math.abs(get().positionSec - snap.positionSec) > 2) {
      get().seekTo(snap.positionSec);
    }
  },

  closeRecapModal: () => {
    recapOpenSeq++;
    void get().restorePlaybackAfterRecap();
  },

  openWrappedModal: async (year) => {
    await get().openRecapModal({
      mode: 'year',
      year: year ?? new Date().getFullYear(),
    });
  },

  closeWrappedModal: () => {
    get().closeRecapModal();
  },

  setMinimizeToTrayOnClose: (enabled) => {
    set({ minimizeToTrayOnClose: enabled });
    void setDesktopTrayPrefs({ minimizeToTrayOnClose: enabled });
  },

  setDesktopTrackNotifications: (enabled) => {
    set({ desktopTrackNotifications: enabled });
    void setDesktopTrayPrefs({ notifyOnTrackChange: enabled });
  },

  setReleaseNotificationsEnabled: (enabled) => {
    const cur = loadReleaseNotificationsState();
    saveReleaseNotificationsState({
      ...cur,
      enabled,
      items: get().releaseNotifications,
    });
    syncAndroidReleaseArtists({
      enabled,
      artists: extractPriorityArtists(get().likedTracks, get().playHistory, 15).map((a) => ({
        name: a.name,
        artistId: a.artistId,
      })),
      seenIds: cur.seenIds,
    });
    set({ releaseNotificationsEnabled: enabled });
  },

  setNotificationsPanelOpen: (open) => set({ notificationsPanelOpen: open }),

  checkNewArtistReleases: async (force = false) => {
    const st = get();
    if (!st.releaseNotificationsEnabled && !force) return;
    if (st.releaseNotificationsChecking) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const persisted = loadReleaseNotificationsState();
    if (!force && persisted.lastCheckedAt > 0 && Date.now() - persisted.lastCheckedAt < 30 * 60_000) {
      return;
    }

    const priorityArtists = extractPriorityArtists(st.likedTracks, st.playHistory, 12);
    if (priorityArtists.length === 0) {
      saveReleaseNotificationsState({ ...persisted, lastCheckedAt: Date.now() });
      return;
    }

    set({ releaseNotificationsChecking: true });
    try {
      const incoming = await checkArtistNewReleases(priorityArtists, persisted.seenIds);
      const priorList = dedupeReleaseNotifications(st.releaseNotifications);
      const seenSet = new Set<string>(persisted.seenIds);
      for (const existingItem of priorList) {
        for (const k of buildCanonicalReleaseDedupKeys(existingItem)) {
          seenSet.add(k);
        }
      }
      const newlyDiscovered: ReleaseNotificationItem[] = [];
      for (const item of incoming) {
        const keys = buildCanonicalReleaseDedupKeys(item);
        const alreadyKnown =
          keys.some((k) => seenSet.has(k)) ||
          priorList.some((ex) => areReleaseNotificationsSameRelease(ex, item));
        if (!alreadyKnown) {
          newlyDiscovered.push(item);
          for (const k of keys) seenSet.add(k);
        }
      }
      const mergedList = dedupeReleaseNotifications([...incoming, ...priorList])
        .sort((a, b) => b.releaseDate.localeCompare(a.releaseDate))
        .slice(0, 40);
      const nextSeenIds = Array.from(
        new Set([
          ...Array.from(seenSet),
          ...mergedList.flatMap((x) => buildCanonicalReleaseDedupKeys(x)),
        ])
      );
      saveReleaseNotificationsState({
        enabled: st.releaseNotificationsEnabled,
        lastCheckedAt: Date.now(),
        seenIds: nextSeenIds,
        items: mergedList,
      });
      syncAndroidReleaseArtists({
        enabled: st.releaseNotificationsEnabled,
        artists: priorityArtists.map((a) => ({ name: a.name, artistId: a.artistId })),
        seenIds: nextSeenIds,
      });
      set({ releaseNotifications: mergedList });

      const threeDaysCutoffIso = getRollingDaysAgoIso(3);
      const freshDailyDrops = newlyDiscovered.filter((r) => r.releaseDate >= threeDaysCutoffIso);
      const nativeBatch = freshDailyDrops.length > 0 ? freshDailyDrops : newlyDiscovered.slice(0, 1);

      if (newlyDiscovered.length > 0 && st.releaseNotificationsEnabled) {
        const newest = newlyDiscovered[0]!;
        get().showToast(
          newlyDiscovered.length === 1
            ? `Nuevo lanzamiento de ${newest.artistName}: ${newest.title}`
            : `${newlyDiscovered.length} nuevos lanzamientos de tus artistas favoritos`
        );
        const isForegroundVisible =
          typeof document !== 'undefined' && document.visibilityState === 'visible';
        if (!isForegroundVisible) {
          for (const rel of nativeBatch.slice(0, 2)) {
            showNativeReleaseNotification(
              rel.title,
              rel.artistName,
              rel.trackId ?? '',
              {
                artist: rel.artistName,
                albumId: rel.albumId ?? '',
                coverUrl: rel.coverUrl,
              }
            );
          }
        }
      } else if (force) {
        get().showToast('No hay nuevos lanzamientos recientes de tus artistas');
      }
    } finally {
      set({ releaseNotificationsChecking: false });
    }
  },

  markReleaseNotificationRead: (id) => {
    const cur = get().releaseNotifications;
    const next = cur.map((n) => (n.id === id ? { ...n, read: true } : n));
    const persisted = loadReleaseNotificationsState();
    saveReleaseNotificationsState({
      ...persisted,
      enabled: get().releaseNotificationsEnabled,
      items: next,
    });
    set({ releaseNotifications: next });
  },

  markAllReleaseNotificationsRead: () => {
    const next = get().releaseNotifications.map((n) => ({ ...n, read: true }));
    const persisted = loadReleaseNotificationsState();
    saveReleaseNotificationsState({
      ...persisted,
      enabled: get().releaseNotificationsEnabled,
      items: next,
    });
    set({ releaseNotifications: next });
  },

  playReleaseNotification: async (item) => {
    get().markReleaseNotificationRead(item.id);
    set({ notificationsPanelOpen: false });
    if (item.track) {
      await get().playTrack(item.track, [item.track]);
      return;
    }
    if (item.albumId) {
      await get().openAlbumDetail(item.albumId, {
        title: item.title,
        artist: item.artistName,
        thumbnailUrl: item.coverUrl,
      });
      const dv = get().activeDetailView;
      if (dv?.kind === 'album' && dv.data.tracks.length > 0) {
        await get().playTrack(dv.data.tracks[0]!, dv.data.tracks);
      }
      return;
    }
    const found = await get().searchTracksForPlaylist(`${item.artistName} ${item.title}`);
    if (found.length > 0) {
      await get().playTrack(found[0]!, found);
    } else {
      get().showToast(`No se pudo cargar «${item.title}» ahora mismo`);
    }
  },

  setShareListeningActivity: (enabled) => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SHARE_LISTENING_STORAGE_KEY, enabled ? '1' : '0');
      }
    } catch {
      // ignore storage errors
    }
    set({ shareListeningActivity: enabled });
    syncOwnListeningPresence();
  },

  loadPersonalTopStats: async (window) => {
    const localEvents = loadLocalWrappedEvents();
    let remoteEvents: typeof localEvents = [];
    try {
      remoteEvents =
        (await syncEngine.fetchYearListenEvents?.(new Date().getFullYear())) ?? [];
    } catch {
      remoteEvents = [];
    }
    const merged = mergeWrappedEvents(localEvents, remoteEvents);
    const stats = computePeriodTopStats(merged, window);
    set((prev) => ({
      personalTopStats: { ...prev.personalTopStats, [window]: stats },
    }));
    return stats;
  },

  playFriendActivityTrack: async (activity) => {
    const st = get();
    const candidates: Track[] = [
      ...st.playHistory.map((h) => h.track),
      ...st.likedTracks.map((l) => l.track),
      ...st.playlists.flatMap((p) => p.tracks),
      ...st.homeShelves.flatMap((s) => s.tracks ?? []),
    ];
    const localMatch = candidates.find(
      (t) =>
        t?.id === activity.trackId ||
        (t?.title.trim().toLowerCase() === activity.trackTitle.trim().toLowerCase() &&
          (!activity.trackArtist ||
            t.artists.some((a) =>
              a.name.toLowerCase().includes(activity.trackArtist.toLowerCase())
            )))
    );
    if (localMatch) {
      await st.playTrack(localMatch);
      return;
    }
    const query = [activity.trackTitle, activity.trackArtist].filter(Boolean).join(' ').trim();
    if (query) {
      await st.playFromVoiceQuery(query);
    }
  },

  pairDemoCompanionDevice: () => {
    syncEngine.upsertPeerDevice({
      device_id: 'pmusic_companion_android',
      device_name: 'pMusic Android (Pixel 8)',
      platform: 'android',
      is_active: false,
      is_playing: false,
      track_title: 'Conectado en la misma cuenta',
      updated_at: Date.now(),
    });
    set({ onlineDevices: syncEngine.getOnlineDevices() });
  },

  sendRemoteDeviceCommand: async (targetDeviceId, action, volume01, positionMs) => {
    const patchSnap = (patch: Partial<{ positionMs: number; isPlaying: boolean; volume: number }>) => {
      set((prev) => {
        const existing =
          prev.remoteDeviceSnapshotsById[targetDeviceId] ??
          (prev.remoteDeviceSnapshot?.deviceId === targetDeviceId ? prev.remoteDeviceSnapshot : null);
        if (!existing) return {};
        const nextItem = {
          ...existing,
          ...patch,
          receivedAtMs: Date.now(),
        };
        return {
          ...(prev.remoteDeviceSnapshot?.deviceId === targetDeviceId
            ? { remoteDeviceSnapshot: nextItem }
            : {}),
          remoteDeviceSnapshotsById: {
            ...prev.remoteDeviceSnapshotsById,
            [targetDeviceId]: nextItem,
          },
        };
      });
    };

    if (action === 'volume' || volume01 !== undefined) {
      const vol = Math.max(0, Math.min(1, volume01 ?? 0.85));
      patchSnap({ volume: vol });
      await syncEngine.sendRemoteCommand({
        targetDeviceId,
        type: 'volume',
        volume01: vol,
      });
      return;
    }
    if (action === 'seek') {
      const targetMs = Math.max(0, Math.round(positionMs ?? 0));
      patchSnap({ positionMs: targetMs });
      await syncEngine.sendRemoteCommand({
        targetDeviceId,
        type: 'seek',
        positionMs: targetMs,
      });
      return;
    }
    if (action === 'play' || action === 'pause' || action === 'toggle') {
      const curSnap =
        get().remoteDeviceSnapshotsById[targetDeviceId] ??
        (get().remoteDeviceSnapshot?.deviceId === targetDeviceId ? get().remoteDeviceSnapshot : null);
      if (curSnap) {
        const nextPlaying =
          action === 'play' ? true : action === 'pause' ? false : !curSnap.isPlaying;
        const elapsed =
          curSnap.isPlaying && typeof curSnap.receivedAtMs === 'number'
            ? Math.max(0, Date.now() - curSnap.receivedAtMs)
            : 0;
        patchSnap({
          isPlaying: nextPlaying,
          positionMs: Math.min(curSnap.durationMs || 9999999, curSnap.positionMs + elapsed),
        });
      }
    }
    await syncEngine.sendRemoteCommand({
      targetDeviceId,
      type: action,
    });
  },

  transferPlaybackToDevice: async (targetDeviceId) => {
    const st = get();
    if (!st.currentTrack?.id) return;
    const livePosSec = Math.max(0, getLivePlaybackPosition().positionSec);
    const snapshot: PlaybackTransferSnapshot = {
      track: st.currentTrack,
      queue: st.queue,
      queueIndex: st.queueIndex,
      positionMs: Math.round(livePosSec * 1000),
      isPlaying: st.isPlaying || true,
      volume: st.volume,
      djModeEnabled: st.djMode.enabled,
      djSessionStyle: st.djMode.style,
      sentAtEpochMs: Date.now(),
    };
    await syncEngine.persistDeviceSession(snapshot);
    const res = await syncEngine.transferPlaybackTo(targetDeviceId, snapshot);

    // Spotify Connect handoff: pause local playback and switch to remote-control mode
    if (st.isPlaying) {
      audioEngine.pause();
    }

    const targetDev = st.onlineDevices.find((d) => d.device_id === targetDeviceId);
    const snapItem = {
      deviceId: targetDeviceId,
      deviceName: targetDev?.device_name ?? targetDeviceId,
      trackTitle: st.currentTrack.title,
      trackArtist: st.currentTrack.artists.map((a) => a.name).join(', '),
      thumbnailUrl: st.currentTrack.thumbnailUrl,
      isPlaying: true,
      positionMs: snapshot.positionMs,
      durationMs: Math.round(st.durationSec * 1000),
      volume: st.volume,
      receivedAtMs: Date.now(),
    };
    set((prev) => ({
      isPlaying: false,
      remoteControlledDeviceId: targetDeviceId,
      remoteDeviceSnapshot: snapItem,
      remoteDeviceSnapshotsById: {
        ...prev.remoteDeviceSnapshotsById,
        [targetDeviceId]: snapItem,
      },
      onlineDevices: syncEngine.getOnlineDevices(),
      lastTransferBanner: res.acked
        ? `Transferido a ${targetDev?.device_name ?? targetDeviceId} en ${Math.round(livePosSec)}s`
        : `Enviado a ${targetDev?.device_name ?? targetDeviceId}`,
    }));
  },

  pullPlaybackFromDevice: async (sourceDeviceId) => {
    const startedAt = Date.now();
    set({
      lastTransferBanner: 'Solicitando reproducción al otro dispositivo…',
    });
    await syncEngine.sendRemoteCommand({
      targetDeviceId: sourceDeviceId,
      type: 'pull_transfer',
    });

    // Wait briefly for live transfer reply from peer with exact millisecond position
    for (let i = 0; i < 9; i++) {
      await new Promise((r) => setTimeout(r, 100));
      if (
        lastTransferReceivedAtMs >= startedAt &&
        lastTransferOriginDeviceId === sourceDeviceId
      ) {
        return;
      }
    }

    const latest = await syncEngine.fetchLatestDeviceSession();
    if (
      latest?.track &&
      (latest.activeDeviceId === sourceDeviceId ||
        latest.activeDeviceId !== get().selfDeviceId)
    ) {
      const safeQueue =
        Array.isArray(latest.queue) && latest.queue.length > 0
          ? latest.queue
          : [latest.track];
      const finalQueue = safeQueue.some((t) => t?.id === latest.track!.id)
        ? safeQueue
        : [latest.track, ...safeQueue];
      set({
        remoteControlledDeviceId: null,
        remoteDeviceSnapshot: null,
        lastTransferBanner: `Reproducción traída desde ${latest.activeDeviceName}`,
      });
      await get().playTrack(
        latest.track,
        finalQueue,
        Math.max(0, latest.positionMs / 1000),
        'next',
        { preserveQueueOrder: true }
      );
      get().showToast(`Escuchando aquí: ${latest.track.title}`);
      return;
    }

    set({
      remoteControlledDeviceId: null,
      lastTransferBanner: 'No se pudo traer la canción desde el otro dispositivo',
    });
    get().showToast('No se pudo traer la canción desde el otro dispositivo');
  },

  setRemoteControlledDevice: (deviceId) => {
    set({
      remoteControlledDeviceId: deviceId,
      ...(deviceId === null ? { remoteDeviceSnapshot: null } : {}),
    });
    if (deviceId) {
      void syncEngine.sendRemoteCommand({
        targetDeviceId: deviceId,
        type: 'request_state',
      });
    }
  },

  setSurfaceStyle: (style) => {
    applySurfaceStyleClasses(style);
    const simple = style === 'simple';
    set({
      surfaceStyle: style,
      liquidGlassMode: style === 'liquid-glass',
      graphicSaverMode: simple,
    });
    persistPrefsFromStore(true);
  },

  setLiquidGlassMode: (enabled) => {
    const nextStyle: PMusicSurfaceStyle = enabled ? 'liquid-glass' : 'simple';
    get().setSurfaceStyle(nextStyle);
  },

  setAmbientMotionEnabled: (enabled) => {
    set({ ambientMotionEnabled: enabled });
    persistPrefsFromStore(true);
  },

  setGraphicSaverMode: (enabled) => {
    const nextStyle: PMusicSurfaceStyle = enabled ? 'simple' : 'liquid-glass';
    get().setSurfaceStyle(nextStyle);
  },

  setReducedMotionPref: (enabled) => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle(
        'pm-reduced-motion',
        Boolean(enabled)
      );
    }
    set({ reducedMotionPref: enabled });
    persistPrefsFromStore(true);
  },

  setTheme: (themeId) => {
    const normalized = normalizeThemeId(themeId);
    applyPMusicTheme(normalized);
    applyAccentOverride('auto', normalized);
    set({ themeId: normalized, accentPreset: 'auto' });
    persistPrefsFromStore(true);
  },

  setPlayerBarStyle: (playerBarStyle) => {
    set({ playerBarStyle });
    persistPrefsFromStore(true);
  },

  setAccentPreset: (_accentPreset) => {
    const normalized = normalizeThemeId(get().themeId);
    applyAccentOverride('auto', normalized);
    set({ accentPreset: 'auto' });
    persistPrefsFromStore(true);
  },

  setVisualizerEnabled: (enabled) => {
    set({ visualizerEnabled: enabled });
    persistPrefsFromStore(true);
  },

  setLyricsSize: (size) => {
    set({ lyricsSize: size });
    persistPrefsFromStore(true);
  },

  setLyricsBlurEnabled: (enabled) => {
    set({ lyricsBlurEnabled: enabled });
    persistPrefsFromStore(true);
  },

  setLyricsStyle: (style) => {
    set({ lyricsStyle: style });
    persistPrefsFromStore(true);
  },

  setNowPlayingBackdropStyle: (style) => {
    const valid = parseNowPlayingBackdropStyle(style, get().nowPlayingBackdropStyle);
    set({ nowPlayingBackdropStyle: valid });
    persistPrefsFromStore(true);
  },

  setNowPlayingForceDark: (enabled) => {
    set({ nowPlayingForceDark: Boolean(enabled) });
    persistPrefsFromStore(true);
  },

  setNowPlayingMusicOnlyMode: (enabled) => {
    const clean = Boolean(enabled);
    set({
      nowPlayingCleanPrefs: {
        musicOnlyMode: clean,
        autoHideTopBar: clean,
        autoHidePlaybackGroup: clean,
        autoHideBottomBar: clean,
      },
    });
    persistPrefsFromStore(true);
  },

  setNowPlayingCleanPrefs: (patch) => {
    const prev = get().nowPlayingCleanPrefs;
    const autoHideTopBar =
      typeof patch.autoHideTopBar === 'boolean' ? patch.autoHideTopBar : prev.autoHideTopBar;
    const autoHidePlaybackGroup =
      typeof patch.autoHidePlaybackGroup === 'boolean'
        ? patch.autoHidePlaybackGroup
        : prev.autoHidePlaybackGroup;
    const autoHideBottomBar =
      typeof patch.autoHideBottomBar === 'boolean'
        ? patch.autoHideBottomBar
        : prev.autoHideBottomBar;
    const next: NowPlayingCleanPrefs = {
      musicOnlyMode: autoHideTopBar && autoHidePlaybackGroup && autoHideBottomBar,
      autoHideTopBar,
      autoHidePlaybackGroup,
      autoHideBottomBar,
    };
    set({ nowPlayingCleanPrefs: next });
    persistPrefsFromStore(true);
  },

  setAlwaysShuffle: (enabled) => {
    set({ alwaysShuffle: enabled });
    if (enabled && !get().shuffleEnabled) {
      get().toggleShuffle();
    }
    persistPrefsFromStore(true);
  },

  setSkipSameAlbumCoverTransition: (enabled) => {
    set({ skipSameAlbumCoverTransition: enabled });
    persistPrefsFromStore(true);
  },

  setMarqueeTextEnabled: (enabled) => {
    set({ marqueeTextEnabled: enabled });
    persistPrefsFromStore(true);
  },

  setShowRemainingTime: (enabled) => {
    set({ showRemainingTime: enabled });
    persistPrefsFromStore(true);
  },

  setPlaybackRate: (rate) => {
    const safeRate = Math.max(0.5, Math.min(2.0, rate));
    audioEngine.setPlaybackRate(safeRate, get().preservesPitch);
    set({ playbackRate: safeRate });
    persistPrefsFromStore(true);
  },

  setPreservesPitch: (preserves) => {
    audioEngine.setPlaybackRate(get().playbackRate, preserves);
    set({ preservesPitch: preserves });
    persistPrefsFromStore(true);
  },

  setAudioNormalization: (enabled) => {
    const st = get();
    const curAna = st.trackAnalyses[st.currentTrack.id];
    audioEngine.setNormalization(
      enabled,
      normTargetToDb(st.normalizationTarget),
      getVerifiedTrackLoudnessDb(curAna),
      { isFlac: isFlacQualityInfo(st.currentAudioQuality) }
    );
    set({ audioNormalization: enabled });
    persistPrefsFromStore(true);
  },

  setNormalizationTarget: (target) => {
    const st = get();
    const curAna = st.trackAnalyses[st.currentTrack.id];
    audioEngine.setNormalization(
      st.audioNormalization,
      normTargetToDb(target),
      getVerifiedTrackLoudnessDb(curAna),
      { isFlac: isFlacQualityInfo(st.currentAudioQuality) }
    );
    set({ normalizationTarget: target });
    persistPrefsFromStore(true);
  },

  setStereoBalance: (pan) => {
    const clamped = Math.max(-1, Math.min(1, Number(pan.toFixed(2))));
    audioEngine.setBalance(clamped);
    set({ stereoBalance: clamped });
    persistPrefsFromStore();
  },

  setMonoAudio: (enabled) => {
    audioEngine.setMonoAudio(enabled);
    set({ monoAudio: enabled });
    persistPrefsFromStore(true);
  },

  setStreamQuality: (quality) => {
    ++fastUpgradeEpoch;
    fastUpgradeInFlightTrackId = null;
    fastStartOverrideForTrack = null;
    currentStreamQualityPref = quality;
    writeStreamQualityPref(quality);
    djPreloadedKey = '';
    resolvedTrackQualityById.clear();
    prefetchedStreamMap.clear();
    audioEngine.clearPreloadedNextDeck();
    setDataSaverMode(quality === 'low');
    if (quality === 'lossless' && (!currentGdriveConfigPref.enabled || !get().gdriveFlacEnabled)) {
      const nextCfg: GDriveFlacConfigStored = {
        ...currentGdriveConfigPref,
        enabled: true,
      };
      currentGdriveConfigPref = nextCfg;
      writeGdriveConfigPref(nextCfg);
      set({ gdriveFlacEnabled: true, gdriveLastError: null });
    }
    set({ streamQuality: quality });
    persistPrefsFromStore(true);
    const stNow = get();
    if (quality === 'lossless' && stNow.gdriveIndex.length === 0) {
      void stNow.syncGoogleDriveFlacIndex({ silent: true }).catch(() => 0);
    }
    const curTrack = stNow.currentTrack;
    const isOfflineTrack = curTrack?.id && stNow.offlineDownloads[curTrack.id] === 'downloaded';
    const qualityLabel =
      quality === 'lossless'
        ? 'Máxima (FLAC)'
        : quality === 'auto'
          ? 'Automática'
          : quality === 'high'
            ? 'Alta (YouTube)'
            : quality === 'medium'
              ? 'Media'
              : 'Ahorro';
    if (curTrack?.id && !isOfflineTrack && isLiveRuntime()) {
      const liveSnap = audioEngine.getLivePlaybackSnapshot();
      const posNow = Number.isFinite(liveSnap.positionSec) ? liveSnap.positionSec : stNow.positionSec;
      // Pause immediately on quality switch so WebAudio never glitches or skips back to a previous track
      audioEngine.pause();
      set({ isPlaying: false });
      void audioEngine
        .reloadCurrentTrackSeamless(curTrack, posNow, false)
        .then(() => {
          const updatedQual =
            resolvedTrackQualityById.get(curTrack.id) ??
            standardQualityInfoForPref(resolveEffectiveStreamQuality(quality), false);
          if (get().currentTrack?.id === curTrack.id) {
            set({ currentAudioQuality: updatedQual, isPlaying: false });
            if (!isFlacQualityInfo(updatedQual)) {
              void fetchAndApplyStreamLoudnessMeta(curTrack, false);
            }
          }
        })
        .catch(() => {});
      get().showToast(`Calidad cambiada a ${qualityLabel} · En pausa para aplicar el cambio`);
      return;
    }
    get().showToast(`Calidad de audio: ${qualityLabel}`);
  },

  setFastStartMode: (enabled) => {
    const clean = Boolean(enabled);
    if (!clean) {
      ++fastUpgradeEpoch;
      fastUpgradeInFlightTrackId = null;
      fastStartOverrideForTrack = null;
    }
    writeFastStartModePref(clean);
    set({ fastStartMode: clean });
    persistPrefsFromStore(true);
    get().showToast(
      clean
        ? 'Modo rápido activado · Inicio instantáneo y mejora progresiva'
        : 'Modo rápido desactivado'
    );
  },

  setDownloadQuality: (quality) => {
    currentDownloadQualityPref = quality;
    writeDownloadQualityPref(quality);
    set({ downloadQuality: quality });
    persistPrefsFromStore(true);
    get().showToast(
      `Calidad de descargas: ${
        quality === 'lossless'
          ? 'Sin pérdida (FLAC)'
          : quality === 'high'
            ? 'Alta'
            : quality === 'medium'
              ? 'Equilibrada'
              : 'Ahorro datos'
      }`
    );
  },

  setGdriveConfig: (patch) => {
    const cur = currentGdriveConfigPref;
    let nextFolderId = cur.folderId;
    if (patch.folderUrlOrId !== undefined) {
      const parsed = extractGoogleDriveFolderId(patch.folderUrlOrId);
      nextFolderId = parsed ?? (patch.folderUrlOrId.trim() || DEFAULT_GDRIVE_FLAC_FOLDER_ID);
    }
    const nextCfg: GDriveFlacConfigStored = {
      enabled: patch.enabled !== undefined ? patch.enabled : cur.enabled,
      folderId: nextFolderId,
      apiKey: patch.apiKey !== undefined ? patch.apiKey.trim() : cur.apiKey,
    };
    currentGdriveConfigPref = nextCfg;
    writeGdriveConfigPref(nextCfg);
    set({
      gdriveFlacEnabled: nextCfg.enabled,
      gdriveFolderId: nextCfg.folderId,
      gdriveApiKey: nextCfg.apiKey,
      gdriveLastError: null,
    });
    persistPrefsFromStore(true);
  },

  connectGoogleDriveFlac: async () => {
    const desktopBridge = typeof window !== 'undefined' ? (window as any).pmusicDesktop : null;
    const isAndroidApp =
      typeof window !== 'undefined' && window.location?.hostname === 'appassets.pmusic.local';

    let redirectTo = 'pmusic://auth/callback';
    if (isDesktopRuntime()) {
      const loopbackRedirect = await startDesktopOAuthLoopback();
      if (loopbackRedirect && loopbackRedirect.startsWith('http://127.0.0.1:')) {
        redirectTo = loopbackRedirect;
      }
    } else if (!isAndroidApp && typeof window !== 'undefined' && window.location?.protocol?.startsWith('http')) {
      redirectTo = `${window.location.origin}${window.location.pathname}`;
    }

    const res = await syncEngine.signInWithGoogle?.(redirectTo, {
      includeDriveScope: true,
      promptConsent: true,
    });
    if (!res?.url) {
      throw new Error('No se pudo obtener la URL de autorización de Google Drive.');
    }
    if (typeof window !== 'undefined') {
      const androidNative = (window as any).PMusicNative;
      if (isTauriDesktopRuntime()) {
        await openExternalUrl(res.url);
        get().showToast('Autoriza Google Drive en tu navegador…');
        return;
      }
      if (desktopBridge?.openExternalUrl) {
        await desktopBridge.openExternalUrl(res.url);
        get().showToast('Autoriza Google Drive en tu navegador…');
        return;
      }
      if (desktopBridge?.openAuthWindow) {
        await desktopBridge.openAuthWindow(res.url);
        get().showToast('Autoriza el acceso de lectura a Google Drive…');
        return;
      }
      if (androidNative?.openExternalUrl) {
        androidNative.openExternalUrl(res.url);
        get().showToast('Autoriza Google Drive en Chrome…');
        return;
      }
      const popup = window.open(
        res.url,
        'pmusic-google-drive-auth',
        'popup=yes,width=520,height=700,menubar=no,toolbar=no,status=no,resizable=yes,scrollbars=yes'
      );
      if (!popup) {
        window.location.href = res.url;
      }
    }
  },

  syncGoogleDriveFlacIndex: async (opts) => {
    if (gdriveIndexSyncPromise) return gdriveIndexSyncPromise;
    const runSync = async (): Promise<number> => {
    const st = get();
    const folderId =
      extractGoogleDriveFolderId(st.gdriveFolderId) ?? st.gdriveFolderId.trim();
    if (!folderId) {
      const msg = 'Introduce un enlace o ID de carpeta válido de Google Drive';
      set({ gdriveLastError: msg });
      if (!opts?.silent) st.showToast(msg);
      return 0;
    }

    set({ gdriveSyncing: true, gdriveLastError: null });
    try {
      const apiKey = st.gdriveApiKey.trim() || undefined;
      let accessToken = currentGdriveAccessToken;
      if (!accessToken && folderId !== DEFAULT_GDRIVE_FLAC_FOLDER_ID) {
        const tok = await syncEngine.getGoogleProviderToken().catch(() => null);
        if (tok?.accessToken) {
          accessToken = tok.accessToken;
          currentGdriveAccessToken = tok.accessToken;
        }
      }
      const apiBase = await defaultPlatformBridge.getApiBaseUrl().catch(() => '');
      const authHeaders = await defaultPlatformBridge.getAuthHeaders().catch(() => ({}));

      let entries: DriveFlacEntry[] | null = null;
      if (accessToken || apiKey) {
        try {
          entries = await listGoogleDriveFlacFiles(folderId, {
            accessToken: accessToken ?? undefined,
            apiKey,
          });
        } catch {
          entries = null;
        }
      }
      if (!entries) {
        entries = await listPublicSharedDriveFlacFiles(folderId, apiBase, authHeaders);
      }

      // Preserve previously probed STREAMINFO metadata across re-syncs
      const prevMetaById = new Map(
        currentGdriveIndex
          .filter((e) => e.audioMeta)
          .map((e) => [e.fileId, e.audioMeta!])
      );
      const merged = entries.map((e) => {
        const cachedMeta = prevMetaById.get(e.fileId);
        return cachedMeta ? { ...e, audioMeta: cachedMeta } : e;
      });
      currentGdriveIndex = merged;
      writeGdriveIndexCache(merged);
      if (merged.length > 0) {
        writeGdriveIndexSyncedAt(Date.now());
      }
      resolvedTrackQualityById.clear();
      audioEngine.clearPreloadedNextDeck();

      set({
        gdriveIndex: merged,
        gdriveConnected: true,
        gdriveSyncing: false,
        gdriveLastError: null,
      });

      // Automatically upgrade the currently playing track to FLAC once index lands (no manual toggle needed)
      const stAfterIndex = get();
      const activeTrack = stAfterIndex.currentTrack;
      if (
        activeTrack?.id &&
        merged.length > 0 &&
        stAfterIndex.offlineDownloads[activeTrack.id] !== 'downloaded' &&
        shouldPreferDriveFlacForQuality(
          stAfterIndex.streamQuality,
          stAfterIndex.gdriveFlacEnabled,
          true
        ) &&
        stAfterIndex.currentAudioQuality?.codec !== 'FLAC' &&
        isLiveRuntime()
      ) {
        const directMatch = matchTrackToDriveFlac(activeTrack, merged);
        if (directMatch) {
          const upgradedInfo = buildDriveFlacQualityInfo(directMatch, false);
          resolvedTrackQualityById.set(activeTrack.id, upgradedInfo);
          set({ currentAudioQuality: upgradedInfo });
          const liveSnap = audioEngine.getLivePlaybackSnapshot();
          const posNow = Number.isFinite(liveSnap.positionSec)
            ? liveSnap.positionSec
            : stAfterIndex.positionSec;
          void audioEngine
            .reloadCurrentTrackSeamless(activeTrack, posNow, stAfterIndex.isPlaying)
            .catch(() => {});
        }
      }

      // Eagerly probe header metadata for the first 12 tracks so Hi-Res badges appear instantly
      const toProbe = merged.filter((e) => !e.audioMeta).slice(0, 12);
      if (toProbe.length > 0) {
        void Promise.allSettled(
          toProbe.map(async (item) => {
            const meta = await probeGoogleDriveFlacMetadata(
              item.fileId,
              item.sizeBytes,
              {
                accessToken: accessToken ?? undefined,
                apiKey,
              },
              undefined,
              apiBase
            );
            if (meta) item.audioMeta = meta;
          })
        ).then(() => {
          currentGdriveIndex = [...merged];
          writeGdriveIndexCache(currentGdriveIndex);
          set({ gdriveIndex: currentGdriveIndex });
        });
      }

      if (!opts?.silent) {
        st.showToast(
          merged.length > 0
            ? `${merged.length} canciones FLAC indexadas desde Google Drive`
            : 'Carpeta sincronizada (0 archivos .flac encontrados)'
        );
      }
      return merged.length;
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Error sincronizando Google Drive';
      const friendly =
        rawMsg === 'GDRIVE_HTTP_404'
          ? 'Actualiza la app nativa (.exe / .apk) a v0.24.19 para activar el proxy de Google Drive.'
          : rawMsg === 'GDRIVE_AUTH_EXPIRED' ||
        rawMsg === 'GDRIVE_AUTH_MISSING' ||
        rawMsg === 'GDRIVE_PUBLIC_OR_AUTH_NEEDED'
          ? 'Pon tu carpeta en Google Drive como «Cualquier persona con el enlace (Lector)» y pulsa Sincronizar (o conecta por OAuth).'
          : rawMsg;
      set({ gdriveSyncing: false, gdriveLastError: friendly });
      if (!opts?.silent) st.showToast(friendly);
      return 0;
    }
    };
    gdriveIndexSyncPromise = runSync().finally(() => {
      gdriveIndexSyncPromise = null;
    });
    return gdriveIndexSyncPromise;
  },

  disconnectGoogleDriveFlac: async () => {
    currentGdriveAccessToken = null;
    currentGdriveIndex = [];
    writeGdriveIndexCache([]);
    await syncEngine.clearGoogleProviderToken();
    set({
      gdriveConnected: false,
      gdriveIndex: [],
      gdriveLastError: null,
    });
    get().showToast('Google Drive desconectado');
  },

  setDiscordRpcEnabled: (enabled) => {
    set({ discordRpcEnabled: enabled });
    syncDiscordPresenceState();
    persistPrefsFromStore();
    void get().refreshDiscordRpcStatus();
  },

  setDiscordRpcConfig: async (patch, reconnect = false) => {
    const merged: DiscordRpcConfig = {
      ...get().discordRpcConfig,
      ...patch,
      ...(patch.displayMode !== undefined ? { displayModeUserSet: true } : {}),
    };
    const nextCfg: DiscordRpcConfig = {
      ...merged,
      clientId: merged.clientId.trim() || DEFAULT_DISCORD_CLIENT_ID,
    };
    set({ discordRpcConfig: nextCfg });
    persistPrefsFromStore();
    if (reconnect) {
      const status = await defaultPlatformBridge.configureDiscordRpc?.(
        nextCfg.clientId
      );
      if (status) set({ discordRpcStatus: status });
    }
    syncDiscordPresenceState();
    broadcastHostJamState({ forceSeek: true });
  },

  reconnectDiscordRpc: async () => {
    const cid = get().discordRpcConfig.clientId.trim() || DEFAULT_DISCORD_CLIENT_ID;
    const status = await defaultPlatformBridge.configureDiscordRpc?.(cid);
    if (status) set({ discordRpcStatus: status });
    syncDiscordPresenceState();
    broadcastHostJamState({ forceSeek: true });
  },

  refreshDiscordRpcStatus: async () => {
    const status = await defaultPlatformBridge.getDiscordRpcStatus?.();
    if (status) set({ discordRpcStatus: status });
  },

  setSleepTimer: (minutesOrEnd) => {
    if (sleepTimerInterval) {
      clearInterval(sleepTimerInterval);
      sleepTimerInterval = null;
    }
    if (minutesOrEnd === 'end_of_track') {
      set({ sleepTimerMode: 'end_of_track', sleepTimerRemainingSec: 0 });
      get().showToast('Se pausará al terminar esta canción');
      return;
    }
    const mins = Math.max(1, Math.min(180, Math.round(minutesOrEnd)));
    set({
      sleepTimerMode: 'minutes',
      sleepTimerRemainingSec: mins * 60,
    });
    sleepTimerInterval = setInterval(() => {
      const cur = get();
      if (cur.sleepTimerMode !== 'minutes') {
        if (sleepTimerInterval) clearInterval(sleepTimerInterval);
        sleepTimerInterval = null;
        return;
      }
      if (cur.sleepTimerRemainingSec <= 1) {
        if (sleepTimerInterval) clearInterval(sleepTimerInterval);
        sleepTimerInterval = null;
        audioEngine.pause();
        set({
          isPlaying: false,
          sleepTimerMode: 'off',
          sleepTimerRemainingSec: 0,
        });
        syncDiscordPresenceState();
        cur.showToast('Temporizador de sueño finalizado');
        return;
      }
      set({ sleepTimerRemainingSec: cur.sleepTimerRemainingSec - 1 });
    }, 1000);
    get().showToast(`Temporizador activo: ${mins} min`);
  },

  cancelSleepTimer: () => {
    if (sleepTimerInterval) {
      clearInterval(sleepTimerInterval);
      sleepTimerInterval = null;
    }
    set({ sleepTimerMode: 'off', sleepTimerRemainingSec: 0 });
    get().showToast('Temporizador cancelado');
  },

  setAbLoopPointA: (sec) => {
    const st = get();
    const tid = st.currentTrack?.id;
    if (!tid) return;
    const livePos = sec ?? audioEngine.getLivePositionSec() ?? st.positionSec;
    const dur = Math.max(2, st.durationSec || st.currentTrack.durationSec || 180);
    const pointA = Math.max(0, Math.min(dur - 1.5, Math.round(livePos * 10) / 10));
    const existingB =
      st.abLoop && st.abLoop.trackId === tid && st.abLoop.endSec !== null && st.abLoop.endSec > pointA + 1
        ? st.abLoop.endSec
        : null;
    set({ abLoop: { trackId: tid, startSec: pointA, endSec: existingB } });
    st.showToast(`Punto A fijado en ${Math.floor(pointA / 60)}:${String(Math.floor(pointA % 60)).padStart(2, '0')}`);
  },

  setAbLoopPointB: (sec) => {
    const st = get();
    const tid = st.currentTrack?.id;
    if (!tid) return;
    const livePos = sec ?? audioEngine.getLivePositionSec() ?? st.positionSec;
    const dur = Math.max(2, st.durationSec || st.currentTrack.durationSec || 180);
    const pointA = st.abLoop && st.abLoop.trackId === tid ? st.abLoop.startSec : 0;
    const rawB = Math.max(0, Math.min(dur, Math.round(livePos * 10) / 10));
    const pointB = Math.max(pointA + 1, rawB);
    if (pointB > dur) {
      st.showToast('El punto B debe ir después del punto A');
      return;
    }
    set({ abLoop: { trackId: tid, startSec: pointA, endSec: pointB } });
    st.showToast('Bucle A-B activado');
  },

  clearAbLoop: () => {
    set({ abLoop: null });
    get().showToast('Bucle A-B desactivado');
  },

  addTrackBookmark: (timeSec, label) => {
    const st = get();
    const tid = st.currentTrack?.id;
    if (!tid) return;
    const livePos = timeSec ?? audioEngine.getLivePositionSec() ?? st.positionSec;
    const clampedSec = Math.max(0, Math.round(livePos * 10) / 10);
    const cleanLabel = (label ?? '').trim().slice(0, 48);
    const prevList = st.trackBookmarksById[tid] ?? [];
    const entry: TrackBookmark = {
      id: `bm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      timeSec: clampedSec,
      label:
        cleanLabel ||
        `Parte ${Math.floor(clampedSec / 60)}:${String(Math.floor(clampedSec % 60)).padStart(2, '0')}`,
    };
    const nextList = [...prevList, entry]
      .sort((a, b) => a.timeSec - b.timeSec)
      .slice(0, 12);
    set({
      trackBookmarksById: {
        ...st.trackBookmarksById,
        [tid]: nextList,
      },
    });
    persistPrefsFromStore();
    st.showToast(`Marcador guardado: ${entry.label}`);
  },

  removeTrackBookmark: (trackId, bookmarkId) => {
    const st = get();
    const prevList = st.trackBookmarksById[trackId] ?? [];
    const nextList = prevList.filter((b) => b.id !== bookmarkId);
    const nextMap = { ...st.trackBookmarksById };
    if (nextList.length === 0) {
      delete nextMap[trackId];
    } else {
      nextMap[trackId] = nextList;
    }
    set({ trackBookmarksById: nextMap });
    persistPrefsFromStore();
  },

  setTrackTrim: (trackId, patch) => {
    const st = get();
    if (!trackId) return;
    const cur = st.trackTrimById[trackId] ?? {};
    const next: TrackTrimRange = { ...cur };
    if (patch.startSec !== undefined) {
      if (patch.startSec === null || patch.startSec <= 0.5) {
        delete next.startSec;
      } else {
        next.startSec = Math.round(patch.startSec * 10) / 10;
      }
    }
    if (patch.endSec !== undefined) {
      if (patch.endSec === null || patch.endSec <= 1) {
        delete next.endSec;
      } else {
        next.endSec = Math.round(patch.endSec * 10) / 10;
      }
    }
    if (next.startSec !== undefined && next.endSec !== undefined && next.startSec >= next.endSec - 2) {
      st.showToast('El inicio debe ser al menos 2 s menor que el final');
      return;
    }
    const nextMap = { ...st.trackTrimById };
    if (next.startSec === undefined && next.endSec === undefined) {
      delete nextMap[trackId];
    } else {
      nextMap[trackId] = next;
    }
    set({ trackTrimById: nextMap });
    persistPrefsFromStore();
    st.showToast('Recorte de canción guardado');
  },

  clearTrackTrim: (trackId) => {
    const st = get();
    if (!st.trackTrimById[trackId]) return;
    const nextMap = { ...st.trackTrimById };
    delete nextMap[trackId];
    set({ trackTrimById: nextMap });
    persistPrefsFromStore();
    st.showToast('Recorte restablecido');
  },

  setTrackInfoModalTrack: (track) => set({ trackInfoModalTrack: track }),
  setAddToPlaylistModalTrack: (track) => set({ addToPlaylistModalTrack: track }),

  exportLibraryJson: () => {
    const st = get();
    return JSON.stringify(
      {
        version: 1,
        exportedAt: new Date().toISOString(),
        playlists: st.playlists,
        likedTracks: st.likedTracks,
        seedArtists: st.seedArtists,
      },
      null,
      2
    );
  },

  importLibraryJson: async (rawJson) => {
    const parsed = JSON.parse(rawJson) as {
      playlists?: PlaylistRecord[];
      likedTracks?: LikedTrackRecord[];
    };
    let count = 0;
    for (const pl of parsed.playlists ?? []) {
      if (pl?.name && Array.isArray(pl.tracks)) {
        await libraryStore.createPlaylist({
          name: pl.name,
          description: pl.description ?? 'Importada de copia JSON',
          tracks: pl.tracks,
        });
        count++;
      }
    }
    for (const lk of parsed.likedTracks ?? []) {
      if (lk?.track && !libraryStore.isTrackLiked(lk.track.id)) {
        await libraryStore.toggleLikeTrack(lk.track);
        count++;
      }
    }
    set({
      playlists: getOrderedPlaylists(),
      likedTracks: libraryStore.getLikedTracks(),
    });
    scheduleLibraryCloudSync();
    get().showToast(`Copia restaurada (${count} elementos)`);
    return count;
  },

  refreshExploreDiscovery: async (force = false) => {
    const st = get();
    if (st.isLoadingExplore) return;
    if (!force && st.exploreSimilarTracks.length > 0 && st.exploreEmergingArtists.length > 0) {
      return;
    }
    set({ isLoadingExplore: true });
    try {
      const profile = recommendationEngine.getAffinityProfile();
      const topArtists = profile.slice(0, 3);
      const topKeys = new Set(
        topArtists.map((a) => a.artistName.trim().toLowerCase())
      );

      const recentPlayed = st.playHistory
        .filter((h) => h.signalType !== 'skip_early')
        .slice(0, 6)
        .map((h) => h.track);
      const likedSeedTracks = st.likedTracks.slice(0, 3).map((l) => l.track);
      const fallbackSeeds = st.homeShelves.flatMap((s) => s.tracks ?? []).slice(0, 2);
      const seedTracks = Array.from(
        new Map(
          [
            st.currentTrack,
            ...st.playlists.flatMap((p) => p.tracks.slice(0, 2)),
            ...recentPlayed,
            ...likedSeedTracks,
            ...fallbackSeeds,
          ].map((t) => [t.id, t])
        ).values()
      ).slice(0, 4);

      const [artistResults, relatedResults] = await Promise.all([
        Promise.allSettled(
          topArtists.map((a) => musicProvider.getArtist(a.artistId || a.artistName))
        ),
        Promise.allSettled(
          seedTracks.map((t) => musicProvider.getRelated(t.id))
        ),
      ]);

      const ownedPlaylistTracks = st.playlists.flatMap((p) => p.tracks);
      const ownedLikedTracks = st.likedTracks.map((l) => l.track);
      const ownedTrackIds = new Set<string>([
        st.currentTrack.id,
        ...st.playHistory.slice(0, 12).map((h) => h.trackId),
        ...ownedPlaylistTracks.map((t) => t.id),
        ...ownedLikedTracks.map((t) => t.id),
        ...st.offlineEntries.map((e) => e.trackId),
      ]);
      const ownedNormKeys = new Set<string>([
        ...ownedPlaylistTracks.map((t) => normalizeTrackMetaKey(t)),
        ...ownedLikedTracks.map((t) => normalizeTrackMetaKey(t)),
        normalizeTrackMetaKey(st.currentTrack),
      ]);

      const playlistArtistCount = new Map<string, number>();
      for (const t of ownedPlaylistTracks) {
        for (const a of t.artists) {
          const k = a.name.trim().toLowerCase();
          if (k) playlistArtistCount.set(k, (playlistArtistCount.get(k) ?? 0) + 1);
        }
      }

      const seenTitleKeys = new Set<string>();
      const candidateTrackMap = new Map<string, Track>();
      const pushCandidateTrack = (t: Track) => {
        if (!t?.id || ownedTrackIds.has(t.id)) return;
        const normKey = normalizeTrackMetaKey(t);
        if (ownedNormKeys.has(normKey) || seenTitleKeys.has(normKey)) return;
        seenTitleKeys.add(normKey);
        candidateTrackMap.set(t.id, t);
      };

      const emergingPool = new Map<
        string,
        { artist: ArtistSummary; score: number }
      >();
      const addEmergingCandidate = (artist: ArtistSummary, baseBoost: number) => {
        const cleanName = artist.name.trim();
        const key = cleanName.toLowerCase();
        if (!cleanName || topKeys.has(key)) return;
        if ((playlistArtistCount.get(key) ?? 0) >= 3) return;
        const fans = parseFanCountText(artist.subscribersText);
        // Strictly filter mega-mainstream stars out of "Artistas emergentes para descubrir"
        if (fans >= 3_000_000) return;
        const emergingSweetSpot =
          fans > 20 && fans < 250_000
            ? 50
            : fans >= 250_000 && fans < 1_500_000
              ? 18
              : fans === 0
                ? 24
                : 4;
        const affinityBoost = recommendationEngine.getEffectiveAffinity(cleanName) * 1.5;
        const total = baseBoost + emergingSweetSpot + affinityBoost;
        const existing = emergingPool.get(key);
        if (!existing || total > existing.score) {
          emergingPool.set(key, { artist, score: total });
        }
      };

      const relatedArtistsToFetch: ArtistSummary[] = [];
      for (const r of artistResults) {
        if (r.status !== 'fulfilled') continue;
        for (const rel of r.value.relatedArtists ?? []) {
          addEmergingCandidate(rel, 35);
          relatedArtistsToFetch.push(rel);
        }
        for (const t of r.value.topSongs ?? []) {
          if (t.artists.length > 1) {
            pushCandidateTrack(t);
            for (const co of t.artists) {
              if (!topKeys.has(co.name.trim().toLowerCase())) {
                addEmergingCandidate(
                  {
                    id: co.id ?? co.name,
                    name: co.name,
                    thumbnailUrl: t.thumbnailUrl,
                    subscribersText: 'Colaboración en escena',
                  },
                  28
                );
              }
            }
          }
        }
      }

      for (const relRes of relatedResults) {
        if (relRes.status !== 'fulfilled') continue;
        for (const t of relRes.value.tracks ?? []) {
          pushCandidateTrack(t);
        }
        for (const relAr of relRes.value.artists ?? []) {
          addEmergingCandidate(relAr, 30);
          relatedArtistsToFetch.push(relAr);
        }
      }

      // Fetch top tracks of up to 5 discovered emerging/related artists for fresh discoveries
      const topRelatedPick = Array.from(emergingPool.values())
        .sort((a, b) => b.score - a.score)
        .slice(0, 5)
        .map((x) => x.artist);
      if (topRelatedPick.length > 0) {
        const extraArtistDetails = await Promise.allSettled(
          topRelatedPick.map((a) => musicProvider.getArtist(a.id || a.name))
        );
        for (const res of extraArtistDetails) {
          if (res.status !== 'fulfilled') continue;
          for (const t of res.value.topSongs.slice(0, 4)) {
            pushCandidateTrack(t);
          }
          for (const rel of (res.value.relatedArtists ?? []).slice(0, 4)) {
            addEmergingCandidate(rel, 24);
          }
        }
      }

      const similarPool =
        candidateTrackMap.size > 0
          ? Array.from(candidateTrackMap.values())
          : [...FALLBACK_TRACKS].filter(
              (t) => !ownedTrackIds.has(t.id) && !ownedNormKeys.has(normalizeTrackMetaKey(t))
            );

      const exploreSimilarTracks = recommendationEngine.rerankTracks(similarPool, {
        maxPerArtistInWindow: 2,
        limit: 12,
      });

      const fallbackEmerging = FALLBACK_ARTISTS.filter(
        (a) => !topKeys.has(a.name.trim().toLowerCase())
      );
      const exploreEmergingArtists =
        emergingPool.size > 0
          ? Array.from(emergingPool.values())
              .sort((a, b) => b.score - a.score)
              .map((x) => x.artist)
              .slice(0, 12)
          : fallbackEmerging;

      writeExploreCache(exploreSimilarTracks, exploreEmergingArtists);
      set({
        exploreSimilarTracks,
        exploreEmergingArtists,
        isLoadingExplore: false,
      });
    } catch {
      set({ isLoadingExplore: false });
    }
  },
  };
});

// Attach native Electron & Android OAuth callback listeners immediately on module load
// so Google OAuth callbacks are NEVER missed while initApp() is still hydrating.
if (typeof window !== 'undefined') {
  let lastHandledAuthUrl = '';
  const dispatchOAuthOnce = (cbUrl: string) => {
    if (!cbUrl || cbUrl === lastHandledAuthUrl) return;
    lastHandledAuthUrl = cbUrl;
    void usePMusicStore.getState().handleAuthCallbackUrl(cbUrl);
  };
  (window as any).__pmusicHandleAuthCallback = dispatchOAuthOnce;
  (window as any).__pmusicSetAppBackgrounded = (bg: boolean) => {
    (window as any).__pmusicAppBackgrounded = Boolean(bg);
    try {
      window.dispatchEvent(new CustomEvent('pmusic-bg-change', { detail: Boolean(bg) }));
    } catch {
      // ignore
    }
  };
  const desktopBridge = (window as any).pmusicDesktop;
  if (desktopBridge?.onAuthCallback) {
    desktopBridge.onAuthCallback(dispatchOAuthOnce);
  }
  void consumeDesktopPendingAuthCallback().then((pending) => {
    if (pending) dispatchOAuthOnce(pending);
  });
  const androidNative = (window as any).PMusicNative;
  if (androidNative?.consumePendingAuthCallback) {
    try {
      const pending = androidNative.consumePendingAuthCallback();
      if (pending) dispatchOAuthOnce(pending);
    } catch {
      // ignore
    }
  }

  let prevHome = usePMusicStore.getState().homeShelves;
  let prevPl = usePMusicStore.getState().playlists;
  let prevLiked = usePMusicStore.getState().likedTracks;
  let prevQueue = usePMusicStore.getState().queue;
  let prevPresenceTrackId = usePMusicStore.getState().currentTrack?.id;
  let prevPresencePlaying = usePMusicStore.getState().isPlaying;
  let prevPresenceShare = usePMusicStore.getState().shareListeningActivity;
  let carSyncTimer: ReturnType<typeof setTimeout> | null = null;
  let presenceSyncTimer: ReturnType<typeof setTimeout> | null = null;
  usePMusicStore.subscribe((st) => {
    if (
      st.currentTrack?.id !== prevPresenceTrackId ||
      st.isPlaying !== prevPresencePlaying ||
      st.shareListeningActivity !== prevPresenceShare
    ) {
      prevPresenceTrackId = st.currentTrack?.id;
      prevPresencePlaying = st.isPlaying;
      prevPresenceShare = st.shareListeningActivity;
      if (presenceSyncTimer) clearTimeout(presenceSyncTimer);
      presenceSyncTimer = setTimeout(() => {
        presenceSyncTimer = null;
        triggerPresenceSync?.();
      }, 300);
    }
    if (
      st.homeShelves !== prevHome ||
      st.playlists !== prevPl ||
      st.likedTracks !== prevLiked ||
      st.queue !== prevQueue
    ) {
      prevHome = st.homeShelves;
      prevPl = st.playlists;
      prevLiked = st.likedTracks;
      prevQueue = st.queue;
      if (carSyncTimer) clearTimeout(carSyncTimer);
      carSyncTimer = setTimeout(() => {
        carSyncTimer = null;
        const nativeBridge = (window as unknown as {
          PMusicNative?: { syncCarLibrary?: (json: string) => void };
        }).PMusicNative;
        if (!nativeBridge?.syncCarLibrary) return;
        try {
          const cur = usePMusicStore.getState();
          const mapMini = (t: Track) => ({
            id: t.id,
            title: t.title,
            artist: t.artists.map((a) => a.name).join(', '),
            art: t.thumbnailUrl ?? '',
            durationSec: t.durationSec,
          });
          const seen = new Set<string>();
          const recents: ReturnType<typeof mapMini>[] = [];
          for (const h of cur.playHistory) {
            if (h.track && !seen.has(h.track.id)) {
              seen.add(h.track.id);
              recents.push(mapMini(h.track));
            }
            if (recents.length >= 16) break;
          }
          for (const s of cur.homeShelves) {
            for (const t of s.tracks ?? []) {
              if (!seen.has(t.id)) {
                seen.add(t.id);
                recents.push(mapMini(t));
              }
              if (recents.length >= 18) break;
            }
            if (recents.length >= 18) break;
          }
          nativeBridge.syncCarLibrary(
            JSON.stringify({
              queue: cur.queue.slice(0, 25).map(mapMini),
              recents,
              liked: cur.likedTracks.slice(0, 20).map((l) => mapMini(l.track)),
              playlists: cur.playlists.slice(0, 14).map((p) => ({
                id: p.id,
                name: p.name,
                count: p.tracks.length,
                art: p.coverUrl ?? p.tracks[0]?.thumbnailUrl ?? '',
              })),
            })
          );
        } catch {
          // ignore Android Auto snapshot error
        }
      }, 250);
    }
  });
}
